#!/usr/bin/env bash
# Yetkazib berish xizmatini Ubuntu 22.04 / 24.04 serverga o'rnatish.
# Foydalanish (serverda, root sifatida):
#   bash setup.sh olotcity.uz
# Nima qiladi: Node.js 24, Caddy (avtomatik HTTPS), git, firewall;
#   kodni /opt/olotcity ga yuklaydi, botni systemd xizmati qilib qo'yadi.
set -euo pipefail

DOMAIN="${1:-}"
if [ -z "$DOMAIN" ]; then
  echo "Domen kerak. Masalan: bash setup.sh olotcity.uz" >&2
  exit 1
fi
REPO="${REPO:-https://github.com/Element211221112/olotcity-delivery.git}"
APP=/opt/olotcity
SVC=olotcity

if [ "$(id -u)" -ne 0 ]; then
  echo "root sifatida ishga tushiring (sudo bash setup.sh $DOMAIN)" >&2
  exit 1
fi

echo "==> 1/6 Paketlar"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl git ca-certificates gnupg ufw debian-keyring debian-archive-keyring apt-transport-https

echo "==> 2/6 Node.js 24"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 24 ]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi
node -v

echo "==> 3/6 Caddy (HTTPS)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

echo "==> 4/6 Kod: $APP"
id "$SVC" >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin "$SVC"
if [ -d "$APP/.git" ]; then
  git -C "$APP" pull --ff-only
else
  git clone --depth 1 "$REPO" "$APP"
fi
cd "$APP"
npm ci --omit=dev
mkdir -p data
if [ ! -f .env ]; then
  cp .env.example .env
  sed -i "s#^PUBLIC_URL=.*#PUBLIC_URL=https://$DOMAIN#" .env
  printf '\n# Serverda faqat Caddy orqali ochiladi\nHOST=127.0.0.1\n' >> .env
  NEW_ENV=1
fi
chmod 600 .env
chown -R "$SVC:$SVC" "$APP"

echo "==> 5/6 Xizmat (systemd)"
cat > /etc/systemd/system/$SVC.service <<UNIT
[Unit]
Description=Olot yetkazib berish: bot + panel + haydovchi API
After=network-online.target
Wants=network-online.target

[Service]
User=$SVC
WorkingDirectory=$APP
ExecStart=/usr/bin/node src/index.js
Restart=always
RestartSec=5
Environment=NODE_ENV=production
NoNewPrivileges=true
ProtectSystem=full
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable $SVC >/dev/null

cat > /etc/caddy/Caddyfile <<CADDY
$DOMAIN {
	encode gzip
	reverse_proxy 127.0.0.1:3000
}
CADDY
systemctl reload caddy || systemctl restart caddy

echo "==> 6/6 Firewall"
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw --force enable >/dev/null

echo
if [ "${NEW_ENV:-0}" = "1" ]; then
  echo "TAYYOR. Endi sozlamalarni yozing:"
  echo "  nano $APP/.env      (BOT_TOKEN, ADMIN_IDS, PANEL_PASSWORD)"
  echo "  systemctl start $SVC"
else
  systemctl restart $SVC
  echo "TAYYOR. Xizmat qayta ishga tushdi."
fi
echo "Holat:     systemctl status $SVC"
echo "Loglar:    journalctl -u $SVC -f"
echo "Panel:     https://$DOMAIN"
echo "Haydovchi: https://$DOMAIN/driver/"
