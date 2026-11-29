package com.mcserver.app

import java.net.*

/** Minimal UPnP IGD client: discovers the router and adds/removes TCP+UDP port mappings. */
object Upnp {
    private data class Gateway(val controlUrl: String, val serviceType: String)

    private fun discover(): Gateway? {
        val targets = listOf(
            "urn:schemas-upnp-org:service:WANIPConnection:1",
            "urn:schemas-upnp-org:service:WANIPConnection:2",
            "urn:schemas-upnp-org:service:WANPPPConnection:1"
        )
        DatagramSocket().use { sock ->
            sock.soTimeout = 3000
            for (st in targets) {
                val msg = "M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: $st\r\n\r\n".toByteArray()
                sock.send(DatagramPacket(msg, msg.size, InetAddress.getByName("239.255.255.250"), 1900))
                try {
                    val buf = ByteArray(2048)
                    val p = DatagramPacket(buf, buf.size)
                    sock.receive(p)
                    val resp = String(p.data, 0, p.length)
                    val loc = Regex("(?im)^location:\\s*(\\S+)").find(resp)?.groupValues?.get(1) ?: continue
                    val xml = URL(loc).readText()
                    // find the <service> block with our serviceType and read its controlURL
                    val idx = xml.indexOf(st)
                    if (idx < 0) continue
                    val ctrl = Regex("<controlURL>([^<]+)</controlURL>").find(xml, idx)?.groupValues?.get(1) ?: continue
                    return Gateway(URL(URL(loc), ctrl).toString(), st)
                } catch (_: SocketTimeoutException) { }
            }
        }
        return null
    }

    private fun soap(gw: Gateway, action: String, args: String): String {
        val body = """<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:$action xmlns:u="${gw.serviceType}">$args</u:$action></s:Body></s:Envelope>"""
        val c = URL(gw.controlUrl).openConnection() as HttpURLConnection
        c.requestMethod = "POST"; c.doOutput = true; c.connectTimeout = 4000; c.readTimeout = 4000
        c.setRequestProperty("Content-Type", "text/xml; charset=\"utf-8\"")
        c.setRequestProperty("SOAPAction", "\"${gw.serviceType}#$action\"")
        c.outputStream.use { it.write(body.toByteArray()) }
        val code = c.responseCode
        val text = (if (code < 400) c.inputStream else c.errorStream)?.bufferedReader()?.readText() ?: ""
        if (code >= 400) throw Exception("Router refused $action (HTTP $code)")
        return text
    }

    /** Returns external IP on success; throws with a readable message otherwise. */
    fun forward(port: Int, localIp: String): String {
        val gw = discover() ?: throw Exception("No UPnP router found. Enable UPnP in your router settings, or forward port $port to $localIp manually.")
        for (proto in listOf("TCP", "UDP")) {
            soap(gw, "AddPortMapping",
                "<NewRemoteHost></NewRemoteHost><NewExternalPort>$port</NewExternalPort><NewProtocol>$proto</NewProtocol>" +
                "<NewInternalPort>$port</NewInternalPort><NewInternalClient>$localIp</NewInternalClient><NewEnabled>1</NewEnabled>" +
                "<NewPortMappingDescription>PocketServer</NewPortMappingDescription><NewLeaseDuration>0</NewLeaseDuration>")
        }
        val r = soap(gw, "GetExternalIPAddress", "")
        return Regex("<NewExternalIPAddress>([^<]*)<").find(r)?.groupValues?.get(1) ?: "?"
    }

    fun remove(port: Int) {
        val gw = discover() ?: return
        for (proto in listOf("TCP", "UDP")) runCatching {
            soap(gw, "DeletePortMapping", "<NewRemoteHost></NewRemoteHost><NewExternalPort>$port</NewExternalPort><NewProtocol>$proto</NewProtocol>")
        }
    }

    fun localIp(): String? = NetworkInterface.getNetworkInterfaces().toList()
        .filter { it.isUp && !it.isLoopback }
        .sortedBy { if (it.name.startsWith("wlan")) 0 else 1 }
        .flatMap { it.inetAddresses.toList() }
        .firstOrNull { it is Inet4Address && it.isSiteLocalAddress }?.hostAddress
}
