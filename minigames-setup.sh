#!/usr/bin/env bash
# Installs the PartyGames mini-game plugin on the server made by mc-setup.sh.
# Safe to run again (updates the plugin and Paper). Run as root.
set -euo pipefail

REPO_RAW="https://raw.githubusercontent.com/mode1-yml/V1/ccr-8bbc518c-91kh9t"
MC_USER=mc
MC_DIR=/home/$MC_USER/server
PLUG="$MC_DIR/plugins"

[ "$(id -u)" -eq 0 ] || { echo "Run as root"; exit 1; }
[ -d "$MC_DIR" ] || { echo "No server found at $MC_DIR - run mc-setup.sh first."; exit 1; }

echo "==> Installing tools"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y >/dev/null
apt-get install -y curl jq unzip >/dev/null

echo "==> Stopping the server"
systemctl stop minecraft || true

echo "==> Backing up the server (to /home/$MC_USER/backup-<date>.tar.gz)"
tar -czf "/home/$MC_USER/backup-$(date +%Y%m%d-%H%M%S).tar.gz" -C "/home/$MC_USER" server
ls -1t /home/$MC_USER/backup-*.tar.gz | tail -n +4 | xargs -r rm -f   # keep the 3 newest

echo "==> Java 25 (needed by the newest Paper)"
if ! apt-get install -y openjdk-25-jre-headless >/dev/null 2>&1; then
  echo "    openjdk-25 not available from apt - keeping current Java"
fi
JAVA_BIN=$(ls -d /usr/lib/jvm/java-25-openjdk*/bin/java 2>/dev/null | head -1 || true)
[ -n "$JAVA_BIN" ] || JAVA_BIN=$(command -v java)
echo "    using $JAVA_BIN"
"$JAVA_BIN" -version 2>&1 | head -1

echo "==> Updating Paper to the latest version"
URL=""
VER=$(curl -fsSL https://fill.papermc.io/v3/projects/paper 2>/dev/null | jq -r '.versions | to_entries[0].value[0]' 2>/dev/null || true)
if [ -n "$VER" ] && [ "$VER" != "null" ]; then
  URL=$(curl -fsSL "https://fill.papermc.io/v3/projects/paper/versions/$VER/builds/latest" | jq -r '.downloads["server:default"].url' || true)
fi
if [ -n "$URL" ] && [ "$URL" != "null" ]; then
  curl -fL -o "$MC_DIR/paper.jar.new" "$URL" && mv "$MC_DIR/paper.jar.new" "$MC_DIR/paper.jar"
  echo "    Paper $VER"
else
  echo "    Could not reach PaperMC - keeping the current paper.jar"
fi

echo "==> Updating Geyser + Floodgate"
mkdir -p "$PLUG"
curl -fsL -o "$PLUG/Geyser-Spigot.jar" https://download.geysermc.org/v2/projects/geyser/versions/latest/builds/latest/downloads/spigot || echo "    (Geyser download failed - kept old one)"
curl -fsL -o "$PLUG/floodgate-spigot.jar" https://download.geysermc.org/v2/projects/floodgate/versions/latest/builds/latest/downloads/spigot || echo "    (Floodgate download failed - kept old one)"

echo "==> Old-version support (ViaVersion, ViaBackwards, ViaRewind) + spark profiler"
UA="PartyGames-installer"
# plugin_dl <modrinth-slug> <github owner/repo or ""> <file name>
plugin_dl() {
  local slug="$1" gh="$2" out="$PLUG/$3" url=""
  url=$(curl -fsSL -A "$UA" "https://api.modrinth.com/v2/project/$slug/version?loaders=%5B%22paper%22,%22spigot%22,%22bukkit%22%5D" 2>/dev/null \
        | jq -r '[.[] | select(.version_type=="release")][0].files | (map(select(.primary))[0] // .[0]).url' 2>/dev/null || true)
  if { [ -z "$url" ] || [ "$url" = "null" ]; } && [ -n "$gh" ]; then
    url=$(curl -fsSL -A "$UA" "https://api.github.com/repos/$gh/releases/latest" 2>/dev/null \
          | jq -r '[.assets[] | select(.name | endswith(".jar"))][0].browser_download_url' 2>/dev/null || true)
  fi
  if [ -n "$url" ] && [ "$url" != "null" ] && curl -fsSL -A "$UA" -o "$out.new" "$url"; then
    mv "$out.new" "$out"; echo "    $3 updated"
  else
    rm -f "$out.new"; echo "    ($3 download failed - kept old one if any)"
  fi
}
plugin_dl viaversion   ViaVersion/ViaVersion     ViaVersion.jar
plugin_dl viabackwards ViaVersion/ViaBackwards   ViaBackwards.jar
plugin_dl viarewind    ViaVersion/ViaRewind      ViaRewind.jar
plugin_dl spark        ""                        spark.jar

echo "==> Installing PartyGames"
curl -fL -o "$PLUG/PartyGames.jar" "$REPO_RAW/dist/PartyGames.jar"
mkdir -p "$PLUG/PartyGames"
CFG="$PLUG/PartyGames/config.yml"
[ -f "$CFG" ] || unzip -p "$PLUG/PartyGames.jar" config.yml > "$CFG"

CUR_KEY=$(grep -E '^\s*api-key:' "$CFG" | head -1 | sed -E 's/.*api-key:\s*"?([^"]*)"?.*/\1/')
if [ -z "$CUR_KEY" ] && [ -r /dev/tty ]; then
  echo
  echo "  Trivia and Minemillion use Google Gemini for AI questions."
  echo "  Get a free key at https://aistudio.google.com/apikey"
  printf "  Paste your Gemini API key (or press Enter to skip): "
  read -r KEY < /dev/tty || KEY=""
  KEY=$(echo "$KEY" | tr -d '[:space:]"')
  if [ -n "$KEY" ]; then
    sed -i -E "s|^(\s*api-key:).*|\1 \"$KEY\"|" "$CFG"
    echo "  Key saved."
  else
    echo "  Skipped - the games will use the built-in offline questions. Add a key later with: /pg setkey <key>"
  fi
fi

echo "==> Resource packs (Java: custom items, Bedrock: lucky blocks)"
PACK_URL="$REPO_RAW/dist/PartyGames-pack.zip"
PACK_SHA1=$(curl -fsSL "$PACK_URL" | sha1sum | awk '{print $1}' || true)
mkdir -p "$PLUG/Geyser-Spigot/packs"
curl -fsSL -o "$PLUG/Geyser-Spigot/packs/PartyGames-bedrock.mcpack" "$REPO_RAW/dist/PartyGames-bedrock.mcpack" || echo "    (Bedrock pack download failed)"

echo "==> Bedrock support (Geyser + Floodgate)"
GCFG="$PLUG/Geyser-Spigot/config.yml"
if [ -f "$GCFG" ]; then
  sed -i -E 's/^(\s*)auth-type:.*/\1auth-type: floodgate/' "$GCFG"
  echo "    Geyser set to use Floodgate (Bedrock players join without a Java account)"
fi
if command -v ufw >/dev/null; then ufw allow 19132/udp >/dev/null || true; ufw allow 25565/tcp >/dev/null || true; fi

echo "==> Server settings for mini-games"
PROPS="$MC_DIR/server.properties"
setprop() { if grep -q "^$1=" "$PROPS"; then sed -i "s|^$1=.*|$1=$2|" "$PROPS"; else echo "$1=$2" >> "$PROPS"; fi; }
setprop allow-flight true
setprop spawn-protection 0
setprop max-players 20
# performance
setprop view-distance 8
setprop simulation-distance 6
setprop sync-chunk-writes false
setprop network-compression-threshold 256
if [ -n "${PACK_SHA1:-}" ]; then
  setprop resource-pack "$PACK_URL"
  setprop resource-pack-sha1 "$PACK_SHA1"
  setprop require-resource-pack false
  setprop resource-pack-prompt '{"text":"PartyGames custom items - press Yes!","color":"gold"}'
fi

echo "==> Updating the service (Java 25 + tuned memory flags)"
# Aikar's flags - the standard G1 tuning for Minecraft servers (3 GB heap on a 4 GB VPS)
JVM_FLAGS="-Xms3G -Xmx3G -XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:+AlwaysPreTouch -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20 -XX:G1HeapWastePercent=5 -XX:G1MixedGCCountTarget=4 -XX:InitiatingHeapOccupancyPercent=15 -XX:G1MixedGCLiveThresholdPercent=90 -XX:G1RSetUpdatingPauseTimePercent=5 -XX:SurvivorRatio=32 -XX:+PerfDisableSharedMem -XX:MaxTenuringThreshold=1 -Daikars.new.flags=true"
sed -i -E "s|^ExecStart=.*|ExecStart=$JAVA_BIN $JVM_FLAGS -jar paper.jar nogui|" /etc/systemd/system/minecraft.service
chown -R $MC_USER:$MC_USER /home/$MC_USER
systemctl daemon-reload
systemctl start minecraft

# helper to op players without an attached console
cat > /home/$MC_USER/op.sh <<'EOS'
#!/usr/bin/env bash
# usage: op.sh <player>   - makes the player an admin and restarts the server
# Works for online-mode=true (Mojang UUID) and online-mode=false (offline UUID).
[ -n "$1" ] || { echo "usage: $0 <player>"; exit 1; }
cd /home/mc/server
if grep -q '^online-mode=false' server.properties; then
  UUID=$(python3 -c 'import hashlib,sys,uuid; h=bytearray(hashlib.md5(("OfflinePlayer:"+sys.argv[1]).encode()).digest()); h[6]=(h[6]&0x0f)|0x30; h[8]=(h[8]&0x3f)|0x80; print(uuid.UUID(bytes=bytes(h)))' "$1")
else
  UUID=$(curl -fsSL "https://api.mojang.com/users/profiles/minecraft/$1" | jq -r '.id // empty')
  [ -n "$UUID" ] || { echo "Player not found (Java name needed)"; exit 1; }
  UUID=$(echo "$UUID" | sed -E 's/(.{8})(.{4})(.{4})(.{4})(.{12})/\1-\2-\3-\4-\5/')
fi
[ -f ops.json ] || echo "[]" > ops.json
jq --arg u "$UUID" --arg n "$1" 'map(select(.name != $n)) + [{"uuid":$u,"name":$n,"level":4,"bypassesPlayerLimit":false}]' ops.json > ops.tmp && mv ops.tmp ops.json
chown mc:mc ops.json
systemctl restart minecraft
echo "$1 is now an admin (server restarting)."
EOS
chmod +x /home/$MC_USER/op.sh

echo "==> Waiting for the server to start (up to 3 minutes)..."
OK=0
for i in $(seq 1 90); do
  sleep 2
  if journalctl -u minecraft --since "-5min" --no-pager 2>/dev/null | grep -q "PartyGames ready"; then OK=1; break; fi
  if journalctl -u minecraft --since "-5min" --no-pager 2>/dev/null | grep -q "Error occurred while enabling PartyGames"; then break; fi
done

IP=$(curl -fsSL -4 https://ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')
GEYSER_OK=0
journalctl -u minecraft --since "-5min" --no-pager 2>/dev/null | grep -qi "Started Geyser" && GEYSER_OK=1
if [ "$OK" = 1 ]; then
cat <<EOF

=====================================================
 PartyGames is installed and running!
 Java:    $IP
 Bedrock: $IP  port 19132  $( [ "$GEYSER_OK" = 1 ] && echo "(Geyser running)" || echo "(Geyser not confirmed yet - check the log)" )
 If Bedrock can't connect: Hostinger panel -> VPS -> Security -> Firewall
 -> allow UDP 19132.
 You spawn in the lobby - click an NPC or use the compass.

 Make yourself admin (Java name):  /home/$MC_USER/op.sh YourName
 Admin commands in game: /pg start <game>, /pg stop, /pg setkey <key>
=====================================================
EOF
else
  echo
  echo "!! The server didn't report 'PartyGames ready' yet. Last log lines:"
  journalctl -u minecraft -n 40 --no-pager || true
  echo
  echo "Send a screenshot of the lines above if something looks wrong."
fi

