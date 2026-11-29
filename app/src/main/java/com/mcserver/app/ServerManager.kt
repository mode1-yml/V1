package com.mcserver.app

import android.content.Context
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream
import org.apache.commons.compress.compressors.xz.XZCompressorInputStream
import org.apache.commons.compress.compressors.gzip.GzipCompressorInputStream
import org.json.JSONObject
import java.io.*
import java.net.HttpURLConnection
import java.net.URL

/** Downloads a Java runtime + PaperMC, then runs and manages the server process. */
object ServerManager {
    // Android-built OpenJDK 21 (aarch64). Override in the app's "Advanced" dialog if it moves.
    // "auto" = look up the newest Android arm64 JRE 21 build on GitHub at download time.
    const val DEFAULT_JRE_URL = "auto"
    private const val JRE_REPO = "AngelAuraMC/angelauramc-openjdk-build"
    private const val JRE21_URL = "https://github.com/$JRE_REPO/releases/download/download_jre21/jre21-android-arm64.tar.xz"

    private fun resolveJreUrl(): String {
        return JRE21_URL
    }
    @Suppress("unused") private fun resolveJreUrlFromApi(): String {
        val c = URL("https://api.github.com/repos/$JRE_REPO/releases?per_page=50").openConnection() as HttpURLConnection
        c.setRequestProperty("User-Agent", "PocketServer/1.0")
        c.setRequestProperty("Accept", "application/vnd.github+json")
        if (c.responseCode != 200) throw IOException("GitHub lookup failed (HTTP ${c.responseCode}). Set a runtime URL in Advanced.")
        val releases = org.json.JSONArray(c.inputStream.bufferedReader().readText())
        for (java in listOf("21", "22", "23", "24", "25")) for (i in 0 until releases.length()) {
            val assets = releases.getJSONObject(i).getJSONArray("assets")
            for (j in 0 until assets.length()) {
                val a = assets.getJSONObject(j)
                val n = a.getString("name").lowercase()
                if (n.contains("jre$java") && (n.contains("arm64") || n.contains("aarch64")) &&
                    (n.endsWith(".tar.xz") || n.endsWith(".tar.gz"))) return a.getString("browser_download_url")
            }
        }
        throw IOException("No arm64 Java 21+ runtime found in $JRE_REPO releases. Set one in Advanced.")
    }

    @Volatile var process: Process? = null
    val log = StringBuffer()
    var listener: (() -> Unit)? = null
    var status = "Stopped"; private set

    fun isRunning() = process?.isAlive == true

    fun append(line: String) {
        log.append(line).append('\n')
        if (log.length > 60000) log.delete(0, log.length - 50000)
        listener?.invoke()
    }
    private fun setStatus(s: String) { status = s; listener?.invoke() }

    private fun download(url: String, dest: File) {
        append("Downloading $url")
        var c = URL(url).openConnection() as HttpURLConnection
        c.instanceFollowRedirects = true
        c.setRequestProperty("User-Agent", "PocketServer/1.0")
        // follow cross-protocol/host redirects manually (GitHub releases)
        var hops = 0
        while (c.responseCode in 300..399 && hops++ < 5) {
            val next = c.getHeaderField("Location"); c.disconnect()
            c = URL(URL(url), next).openConnection() as HttpURLConnection
            c.setRequestProperty("User-Agent", "PocketServer/1.0")
        }
        if (c.responseCode != 200) throw IOException("Download failed: HTTP ${c.responseCode}")
        val total = c.contentLengthLong
        val tmp = File(dest.path + ".part")
        c.inputStream.use { inp -> FileOutputStream(tmp).use { out ->
            val buf = ByteArray(64 * 1024); var done = 0L; var lastPct = -1; var n: Int
            while (inp.read(buf).also { n = it } > 0) {
                out.write(buf, 0, n); done += n
                if (total > 0) { val pct = (done * 100 / total).toInt()
                    if (pct / 10 != lastPct / 10) { lastPct = pct; setStatus("Downloading ${dest.name}: $pct%") } }
            }
        } }
        tmp.renameTo(dest)
    }

    private fun ensureJava(ctx: Context, configured: String): File {
        val jreDir = File(ctx.filesDir, "jre")
        jreDir.walk().firstOrNull { it.path.endsWith("/bin/java") }?.let { return it }
        val jreUrl = if (configured.isBlank() || configured == "auto") resolveJreUrl() else configured
        val archive = File(ctx.cacheDir, "jre.tar")
        download(jreUrl, archive)
        setStatus("Extracting Java runtime…")
        jreDir.deleteRecursively(); jreDir.mkdirs()
        val raw = BufferedInputStream(FileInputStream(archive))
        val decomp: InputStream = if (jreUrl.endsWith(".xz")) XZCompressorInputStream(raw) else GzipCompressorInputStream(raw)
        TarArchiveInputStream(decomp).use { tar ->
            while (true) {
                val e = tar.nextEntry ?: break
                // strip a single top-level folder if present
                val name = e.name.removePrefix("./")
                val out = File(jreDir, name)
                if (!out.canonicalPath.startsWith(jreDir.canonicalPath)) continue
                when {
                    e.isDirectory -> out.mkdirs()
                    e.isSymbolicLink -> runCatching {
                        out.parentFile?.mkdirs()
                        android.system.Os.symlink(e.linkName, out.path)
                    }
                    else -> { out.parentFile?.mkdirs(); FileOutputStream(out).use { tar.copyTo(it) }
                        if (e.mode and "100".toInt(8) != 0) out.setExecutable(true, false) }
                }
            }
        }
        archive.delete()
        // If archive had a top-level folder, find bin/java anywhere
        val found = jreDir.walk().firstOrNull { it.path.endsWith("/bin/java") } ?: throw IOException("bin/java not found in runtime archive")
        found.setExecutable(true, false)
        return found
    }

    private fun ensurePaper(dir: File, wanted: String): File {
        val api = "https://api.papermc.io/v2/projects/paper"
        val version = wanted.ifBlank {
            JSONObject(URL(api).readText()).getJSONArray("versions").let { it.getString(it.length() - 1) }
        }
        val jar = File(dir, "paper-$version.jar")
        if (jar.exists()) return jar
        val builds = JSONObject(URL("$api/versions/$version/builds").readText()).getJSONArray("builds")
        val b = builds.getJSONObject(builds.length() - 1)
        val build = b.getInt("build")
        val file = b.getJSONObject("downloads").getJSONObject("application").getString("name")
        download("$api/versions/$version/builds/$build/downloads/$file", jar)
        return jar
    }

    fun start(ctx: Context, ramMb: Int, port: Int, version: String, jreUrl: String) {
        if (isRunning()) return
        try {
            setStatus("Preparing…")
            val dir = File(ctx.getExternalFilesDir(null) ?: ctx.filesDir, "server").apply { mkdirs() }
            val java = ensureJava(ctx, jreUrl)
            val jar = ensurePaper(dir, version)
            File(dir, "eula.txt").writeText("eula=true\n") // user accepts the Minecraft EULA in the app UI
            val props = File(dir, "server.properties")
            val lines = if (props.exists()) props.readLines().filterNot { it.startsWith("server-port=") } else listOf("motd=Pocket Server on Android", "view-distance=6", "simulation-distance=4")
            props.writeText((lines + "server-port=$port").joinToString("\n") + "\n")

            val home = java.parentFile!!.parentFile!!
            val libDirs = home.walk().filter { it.isFile && it.name == "libjvm.so" }.map { it.parentFile!!.path }.toList() +
                    listOf(File(home, "lib").path)
            val pb = ProcessBuilder(java.path, "-Xms${minOf(512, ramMb)}M", "-Xmx${ramMb}M",
                "-XX:+UseSerialGC", "-Djava.io.tmpdir=${ctx.cacheDir.path}",
                "-jar", jar.path, "--nogui")
                .directory(dir).redirectErrorStream(true)
            pb.environment()["LD_LIBRARY_PATH"] = libDirs.joinToString(":")
            pb.environment()["JAVA_HOME"] = home.path
            pb.environment()["HOME"] = dir.path
            append("Starting Paper with ${ramMb}MB RAM on port $port…")
            val p = pb.start(); process = p
            setStatus("Running")
            Thread {
                p.inputStream.bufferedReader().forEachLine { append(it) }
                val code = p.waitFor()
                append("Server exited (code $code)")
                setStatus("Stopped")
            }.start()
        } catch (e: Exception) {
            append("ERROR: ${e.message}")
            setStatus("Error – see log")
        }
    }

    fun command(cmd: String) {
        val p = process ?: return
        runCatching { p.outputStream.write((cmd + "\n").toByteArray()); p.outputStream.flush() }
    }

    fun stop() {
        val p = process ?: return
        command("stop")
        Thread { if (!p.waitFor(30, java.util.concurrent.TimeUnit.SECONDS)) p.destroyForcibly() }.start()
    }
}
