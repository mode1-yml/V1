#!/usr/bin/env bash
# ---------------------------------------------------------------------------
#  Mini Mayhem: install (or update) the game server on an Ubuntu / Debian VPS.
#
#  Run ON the VPS, from inside the cloned repository:
#     sudo bash deploy/install-on-server.sh [your-domain.com] [you@email.com]
#
#  What it does (safe to run again for updates):
#    1. installs Node.js 22, nginx and git if they are missing
#    2. installs packages and builds the website
#    3. runs the game server as a background service (restarts on crash / reboot)
#    4. puts nginx in front of it, with live connections (WebSocket) enabled
#    5. with a domain: gets a free HTTPS certificate (needed for voice chat)
#
#  Secrets (e.g. GEMINI_API_KEY) go in /etc/minimayhem.env, never in the code.
# ---------------------------------------------------------------------------
set -euo pipefail

DOMAIN="${1:-}"
EMAIL="${2:-}"
APP="minimayhem"
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="/etc/$APP.env"
SITE="/etc/nginx/sites-available/$APP"

say()  { printf '\033[1;38;5;208m▸\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m! %s\033[0m\n' "$*"; }
fail() { printf '\033[1;31m✖ %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || fail "Please run with sudo."
command -v apt-get >/dev/null || fail "This script supports Ubuntu / Debian (apt). For other systems, see the README."
[ -f "$APP_DIR/package.json" ] || fail "Run this from inside the cloned repository."
if [ -n "$DOMAIN" ] && ! [[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]]; then fail "'$DOMAIN' doesn't look like a domain name."; fi
if systemctl is-active --quiet apache2 2>/dev/null; then
  fail "Apache is running on this server. This script uses nginx; stop Apache first or ask for an Apache setup."
fi

# 1) system packages -------------------------------------------------------
say "Checking system packages…"
export DEBIAN_FRONTEND=noninteractive
NEED=()
command -v curl  >/dev/null || NEED+=(curl)
command -v git   >/dev/null || NEED+=(git)
command -v nginx >/dev/null || NEED+=(nginx)
if [ ${#NEED[@]} -gt 0 ]; then
  apt-get update -y
  apt-get install -y "${NEED[@]}" ca-certificates
fi
NODE_MAJOR=0
command -v node >/dev/null && NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  say "Installing Node.js 22…"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
# Ubuntu's own nodejs package comes without npm
if ! command -v npm >/dev/null; then
  say "Installing npm…"
  apt-get install -y npm
fi
command -v npm >/dev/null || fail "npm is missing and couldn't be installed. Run: apt-get install -y npm"
say "Node $(node -v), npm $(npm -v)"

# 2) build -----------------------------------------------------------------
say "Installing packages and building the website (takes a minute)…"
cd "$APP_DIR"
npm ci --no-audit --no-fund
npm run build
[ -f "$APP_DIR/dist/index.html" ] || fail "Build failed: dist/index.html is missing."

# 3) settings file (never overwritten) -------------------------------------
if [ ! -f "$ENV_FILE" ]; then
  PORT=3000
  while ss -ltn "( sport = :$PORT )" | grep -q LISTEN; do PORT=$((PORT + 1)); done
  cat > "$ENV_FILE" <<EOF
# Mini Mayhem settings. After editing: sudo systemctl restart $APP
PORT=$PORT
NODE_ENV=production
# AI words for Sketch Race (optional). Get a key at https://aistudio.google.com/apikey
# GEMINI_API_KEY=
# Voice relay for strict networks (optional)
# TURN_URL=
# TURN_USER=
# TURN_PASS=
EOF
  chmod 600 "$ENV_FILE"
  say "Created $ENV_FILE (port $PORT)."
fi
PORT="$(grep -E '^PORT=' "$ENV_FILE" | tail -1 | cut -d= -f2)"
PORT="${PORT:-3000}"

# 4) background service ----------------------------------------------------
id "$APP" >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin "$APP"
runuser -u "$APP" -- test -r "$APP_DIR/server/index.js" || fail "The service user can't read $APP_DIR (home folders are private). Clone the repo into /opt/$APP instead."
cat > "/etc/systemd/system/$APP.service" <<EOF
[Unit]
Description=Mini Mayhem game server
After=network.target

[Service]
User=$APP
WorkingDirectory=$APP_DIR
EnvironmentFile=$ENV_FILE
ExecStart=$(command -v node) server/index.js
Restart=always
RestartSec=3
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable "$APP" >/dev/null 2>&1
systemctl restart "$APP"
say "Waiting for the game server…"
for i in $(seq 1 20); do
  curl -fs "http://127.0.0.1:$PORT/api/health" >/dev/null && break
  sleep 1
  [ "$i" = 20 ] && { journalctl -u "$APP" -n 30 --no-pager; fail "The game server didn't start (log above)."; }
done
say "Game server is running on port $PORT."

# 5) nginx -----------------------------------------------------------------
NAME="${DOMAIN:-_}"
LISTEN="listen 80;"
if [ -z "$DOMAIN" ]; then
  LISTEN="listen 80 default_server;"
  if [ -L /etc/nginx/sites-enabled/default ]; then
    rm /etc/nginx/sites-enabled/default
    warn "Disabled nginx's stock 'default' site (its file is still in sites-available)."
  fi
fi
if [ -f "$SITE" ]; then cp "$SITE" "$SITE.bak"; fi
cat > "$SITE" <<EOF
# Mini Mayhem: written by deploy/install-on-server.sh
map \$http_upgrade \$mm_connection { default upgrade; '' close; }
server {
    $LISTEN
    server_name $NAME;
    client_max_body_size 4m;

    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection \$mm_connection;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 1h;
    }
}
EOF
ln -sfn "$SITE" "/etc/nginx/sites-enabled/$APP"
if ! nginx -t 2>/tmp/$APP-nginx.log; then
  cat /tmp/$APP-nginx.log
  if [ -f "$SITE.bak" ]; then mv "$SITE.bak" "$SITE"; else rm -f "$SITE" "/etc/nginx/sites-enabled/$APP"; fi
  fail "nginx rejected the config (shown above). Your previous nginx setup was left as it was."
fi
systemctl enable nginx >/dev/null 2>&1 || true
systemctl reload nginx 2>/dev/null || systemctl restart nginx

# firewall
if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  ufw allow 'Nginx Full' >/dev/null && say "Firewall: opened ports 80 and 443."
fi

# 6) HTTPS -----------------------------------------------------------------
if [ -n "$DOMAIN" ]; then
  if [ ! -d "/etc/letsencrypt/live/$DOMAIN" ]; then
    say "Getting a free HTTPS certificate for $DOMAIN…"
    command -v certbot >/dev/null || apt-get install -y certbot python3-certbot-nginx
    MAIL=(--register-unsafely-without-email)
    [ -n "$EMAIL" ] && MAIL=(-m "$EMAIL")
    if certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --redirect "${MAIL[@]}"; then
      say "HTTPS is on."
    else
      warn "Couldn't get a certificate. Check that $DOMAIN points to this server's IP, then run this script again."
    fi
  else
    certbot install --nginx --cert-name "$DOMAIN" -d "$DOMAIN" --redirect --non-interactive >/dev/null 2>&1 || true
    systemctl reload nginx
  fi
fi

echo
IP="$(hostname -I | awk '{print $1}')"
if [ -n "$DOMAIN" ]; then say "Done! Open https://$DOMAIN"
else
  say "Done! Open http://$IP"
  warn "Voice chat needs HTTPS, which needs a domain. Point a domain at $IP and run: sudo bash deploy/install-on-server.sh your-domain.com"
fi
say "Settings: sudo nano $ENV_FILE   then   sudo systemctl restart $APP"
say "Logs:     sudo journalctl -u $APP -f"
