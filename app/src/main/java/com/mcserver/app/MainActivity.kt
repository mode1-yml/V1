package com.mcserver.app

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.os.*
import android.view.inputmethod.EditorInfo
import android.widget.*
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity

class MainActivity : AppCompatActivity() {
    private val prefs by lazy { getSharedPreferences("cfg", Context.MODE_PRIVATE) }
    private val ui = Handler(Looper.getMainLooper())
    private lateinit var log: TextView
    private lateinit var status: TextView
    private lateinit var address: TextView
    private var ramMb = 1024

    override fun onCreate(s: Bundle?) {
        super.onCreate(s)
        setContentView(R.layout.activity_main)
        log = findViewById(R.id.log); status = findViewById(R.id.status); address = findViewById(R.id.address)
        val ramBar = findViewById<SeekBar>(R.id.ram); val ramLabel = findViewById<TextView>(R.id.ramLabel)
        val port = findViewById<EditText>(R.id.port); val version = findViewById<EditText>(R.id.version)
        val upnp = findViewById<CheckBox>(R.id.upnp)

        // RAM slider: 512 MB up to ~75% of device RAM, in 256 MB steps
        val mi = ActivityManager.MemoryInfo().also { (getSystemService(ACTIVITY_SERVICE) as ActivityManager).getMemoryInfo(it) }
        val maxMb = maxOf(1024, (mi.totalMem / 1048576 * 3 / 4).toInt())
        ramBar.max = (maxMb - 512) / 256
        ramMb = prefs.getInt("ram", 1024).coerceIn(512, maxMb)
        ramBar.progress = (ramMb - 512) / 256
        val showRam = { ramLabel.text = "RAM: $ramMb MB  (device total: ${mi.totalMem / 1048576} MB)" }
        showRam()
        ramBar.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(b: SeekBar?, p: Int, u: Boolean) { ramMb = 512 + p * 256; showRam() }
            override fun onStartTrackingTouch(b: SeekBar?) {}
            override fun onStopTrackingTouch(b: SeekBar?) { prefs.edit().putInt("ram", ramMb).apply() }
        })
        port.setText(prefs.getInt("port", 25565).toString())
        version.setText(prefs.getString("version", ""))
        upnp.isChecked = prefs.getBoolean("upnp", true)
        if (prefs.getString("jre", "")!!.contains("jre21-ca01427")) prefs.edit().remove("jre").apply()

        fun portNum() = port.text.toString().toIntOrNull()?.takeIf { it in 1024..65535 } ?: 25565

        findViewById<Button>(R.id.start).setOnClickListener {
            if (ServerManager.isRunning()) return@setOnClickListener
            prefs.edit().putInt("port", portNum()).putString("version", version.text.toString().trim())
                .putBoolean("upnp", upnp.isChecked).apply()
            val go = {
                prefs.edit().putBoolean("eula", true).apply()
                if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf("android.permission.POST_NOTIFICATIONS"), 1)
                startForegroundService(Intent(this, ServerService::class.java)
                    .putExtra("ram", ramMb).putExtra("port", portNum())
                    .putExtra("version", version.text.toString().trim())
                    .putExtra("jre", prefs.getString("jre", ServerManager.DEFAULT_JRE_URL)))
                if (upnp.isChecked) forward(portNum())
            }
            if (prefs.getBoolean("eula", false)) go() else AlertDialog.Builder(this)
                .setTitle("Minecraft EULA")
                .setMessage("To run a server you must agree to the Minecraft EULA:\nhttps://aka.ms/MinecraftEULA")
                .setPositiveButton("I agree") { _, _ -> go() }.setNegativeButton("Cancel", null).show()
        }
        findViewById<Button>(R.id.stop).setOnClickListener {
            ServerManager.stop()
            Thread { Upnp.remove(portNum()) }.start()
        }
        findViewById<Button>(R.id.forward).setOnClickListener { forward(portNum()) }
        findViewById<Button>(R.id.eula).setOnClickListener {
            val input = EditText(this).apply { setText(prefs.getString("jre", ServerManager.DEFAULT_JRE_URL)) }
            AlertDialog.Builder(this).setTitle("Java runtime URL (\"auto\" = find latest automatically)").setView(input)
                .setPositiveButton("Save") { _, _ -> prefs.edit().putString("jre", input.text.toString().trim()).apply()
                    java.io.File(filesDir, "jre").deleteRecursively() }
                .setNeutralButton("Reset") { _, _ -> prefs.edit().remove("jre").apply(); java.io.File(filesDir, "jre").deleteRecursively() }
                .show()
        }
        val cmd = findViewById<EditText>(R.id.cmd)
        val send = { val t = cmd.text.toString(); if (t.isNotBlank()) { ServerManager.append("> $t"); ServerManager.command(t); cmd.setText("") } }
        findViewById<Button>(R.id.send).setOnClickListener { send() }
        cmd.setOnEditorActionListener { _, id, _ -> if (id == EditorInfo.IME_ACTION_SEND) { send(); true } else false }

        updateAddress(portNum(), null)
    }

    private fun forward(port: Int) {
        val ip = Upnp.localIp() ?: run { ServerManager.append("Not on Wi-Fi/LAN – can't port-forward."); return }
        ServerManager.append("Port-forwarding $port via UPnP…")
        Thread {
            try {
                val ext = Upnp.forward(port, ip)
                ServerManager.append("✔ Port $port forwarded. Friends join: $ext:$port")
                ui.post { updateAddress(port, ext) }
            } catch (e: Exception) {
                ServerManager.append("✘ ${e.message}\nTip: if your ISP uses CGNAT, UPnP can't help — use a tunnel like playit.gg instead.")
            }
        }.start()
    }

    private fun updateAddress(port: Int, ext: String?) {
        address.text = "LAN: ${Upnp.localIp() ?: "?"}:$port" + (ext?.let { "\nInternet: $it:$port" } ?: "")
    }

    private val refresh = Runnable { render() }
    private fun render() {
        status.text = ServerManager.status
        log.text = ServerManager.log
        (log.parent as ScrollView).post { (log.parent as ScrollView).fullScroll(ScrollView.FOCUS_DOWN) }
    }
    override fun onResume() { super.onResume(); ServerManager.listener = { ui.removeCallbacks(refresh); ui.postDelayed(refresh, 150) }; render() }
    override fun onPause() { ServerManager.listener = null; super.onPause() }
}
