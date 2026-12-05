#!/usr/bin/env bash
# One-command Minecraft server setup for Ubuntu (4 GB VPS).
# Paper (Java Edition) + Geyser/Floodgate so Bedrock players can join too.
set -euo pipefail

MC_USER=mc
MC_DIR=/home/$MC_USER/server
RAM_MAX=3G
RAM_MIN=2G

[ "$(id -u)" -eq 0 ] || { echo "Run as root"; exit 1; }

echo "==> Installing packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl jq ufw ca-certificates
apt-get install -y openjdk-21-jre-headless || apt-get install -y openjdk-25-jre-headless || apt-get install -y default-jre-headless
java -version

echo "==> Creating user and folders"
id $MC_USER &>/dev/null || useradd -m -s /bin/bash $MC_USER
mkdir -p "$MC_DIR/plugins"

echo "==> Downloading latest Paper"
URL=""
VER=$(curl -fsSL https://fill.papermc.io/v3/projects/paper 2>/dev/null | jq -r '.versions | to_entries[0].value[0]' 2>/dev/null || true)
if [ -n "$VER" ] && [ "$VER" != "null" ]; then
  URL=$(curl -fsSL "https://fill.papermc.io/v3/projects/paper/versions/$VER/builds/latest" | jq -r '.downloads["server:default"].url' || true)
fi
if [ -z "$URL" ] || [ "$URL" = "null" ]; then
  VER=$(curl -fsSL https://api.papermc.io/v2/projects/paper | jq -r '.versions[-1]')
  BUILD=$(curl -fsSL "https://api.papermc.io/v2/projects/paper/versions/$VER/builds" | jq -r '.builds[-1].build')
  URL="https://api.papermc.io/v2/projects/paper/versions/$VER/builds/$BUILD/downloads/paper-$VER-$BUILD.jar"
fi
echo "    Paper $VER"
curl -fL -o "$MC_DIR/paper.jar" "$URL"

echo "==> Downloading Geyser + Floodgate (Bedrock support)"
curl -fL -o "$MC_DIR/plugins/Geyser-Spigot.jar" https://download.geysermc.org/v2/projects/geyser/versions/latest/builds/latest/downloads/spigot
curl -fL -o "$MC_DIR/plugins/floodgate-spigot.jar" https://download.geysermc.org/v2/projects/floodgate/versions/latest/builds/latest/downloads/spigot

echo "eula=true" > "$MC_DIR/eula.txt"
[ -f "$MC_DIR/server.properties" ] || cat > "$MC_DIR/server.properties" <<EOF
motd=My Minecraft Server
max-players=10
view-distance=8
simulation-distance=6
difficulty=normal
online-mode=true
EOF
chown -R $MC_USER:$MC_USER /home/$MC_USER

echo "==> Creating auto-start service"
cat > /etc/systemd/system/minecraft.service <<EOF
[Unit]
Description=Minecraft Server
After=network.target

[Service]
User=$MC_USER
WorkingDirectory=$MC_DIR
ExecStart=/usr/bin/java -Xms$RAM_MIN -Xmx$RAM_MAX -XX:+UseG1GC -jar paper.jar nogui
Restart=on-failure
RestartSec=10

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now minecraft

echo "==> Firewall"
ufw allow OpenSSH
ufw allow 25565/tcp
ufw allow 19132/udp
ufw --force enable

IP=$(curl -fsSL -4 https://ifconfig.me || hostname -I | awk '{print $1}')
cat <<EOF

=====================================================
 DONE! Server is starting (first start takes 1-3 min)
 Java players:    $IP  (port 25565)
 Bedrock players: $IP  port 19132
 Status:  systemctl status minecraft
 Logs:    journalctl -u minecraft -f
 Restart: systemctl restart minecraft
=====================================================
EOF
