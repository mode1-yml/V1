# Pocket Server: a Minecraft Java server on your Android phone

## Features
- **One-tap server.** Downloads a Java runtime and the latest PaperMC (or the version you type), then starts it.
- **RAM slider.** Goes from 512 MB up to 75% of the phone's RAM, in 256 MB steps.
- **Easy port forwarding.** Uses UPnP to open the port (TCP and UDP) on your router and shows your public `IP:port`. The port is closed again when you press Stop.
- **Live console.** Shows the server log and lets you send commands like `op <name>` or `whitelist add <name>`.
- **Keeps running.** A foreground service with wake and Wi-Fi locks keeps the server up while the screen is off.

## Get the APK
Every push runs **Actions → Build APK**. Download the `PocketServer-apk` artifact and install it (you need to allow "Install unknown apps").
To build it yourself: `gradle assembleRelease` with the Android SDK installed.

## Notes
- You need an **arm64** phone. 4 GB+ of RAM is recommended. Give the server 1.5–3 GB.
- The app targets SDK 28 on purpose. Newer targets block running the Java binary from app storage, so it can't go on the Play Store as-is. Sideloading works fine.
- The Java runtime is an Android build of OpenJDK 21. If the default download URL stops working, open **Advanced: Java runtime URL** and paste a current `.tar.xz` link from
  https://github.com/PojavLauncherTeam/android-openjdk-build-multiarch/releases (pick the `jre21-arm64` file).
- **If UPnP fails**, your router may have UPnP turned off, or your ISP may use CGNAT (common on mobile data). Turn UPnP on in the router, forward the port by hand, or use a tunnel like [playit.gg](https://playit.gg).
- Server files are stored in `Android/data/com.mcserver.app/files/server/`.
