package com.mcserver.app

import android.app.*
import android.content.Intent
import android.os.IBinder
import android.os.PowerManager
import android.net.wifi.WifiManager

/** Foreground service keeps the server alive with the screen off. */
class ServerService : Service() {
    private var wake: PowerManager.WakeLock? = null
    private var wifi: WifiManager.WifiLock? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel("srv", "Server", NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        startForeground(1, Notification.Builder(this, "srv").setContentTitle("Minecraft server running")
            .setSmallIcon(android.R.drawable.ic_media_play).setContentIntent(open).setOngoing(true).build())
        wake = (getSystemService(POWER_SERVICE) as PowerManager).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "pocket:srv").apply { acquire() }
        @Suppress("DEPRECATION")
        wifi = (applicationContext.getSystemService(WIFI_SERVICE) as WifiManager).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "pocket:wifi").apply { acquire() }

        val ram = intent?.getIntExtra("ram", 1024) ?: 1024
        val port = intent?.getIntExtra("port", 25565) ?: 25565
        val ver = intent?.getStringExtra("version") ?: ""
        val jre = intent?.getStringExtra("jre") ?: ServerManager.DEFAULT_JRE_URL
        Thread {
            ServerManager.start(this, ram, port, ver, jre)
            ServerManager.process?.waitFor()
            stopSelf()
        }.start()
        return START_NOT_STICKY
    }

    override fun onDestroy() { wake?.release(); wifi?.release(); super.onDestroy() }
    override fun onBind(i: Intent?): IBinder? = null
}
