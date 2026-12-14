#!/usr/bin/env bash
# Despliegue de CobroVerificado en un droplet Ubuntu 22.04/24.04 con HTTPS automático (Caddy).
# Uso (como root):  DOMAIN=cobroverificado.tudominio.mx REPO=https://github.com/lorozco40/cobroverificado-codi.git bash setup-droplet.sh
# Antes: apunta un registro A de DOMAIN a la IP del droplet.
set -euo pipefail
: "${DOMAIN:?Define DOMAIN}"
: "${REPO:?Define REPO}"
APP_DIR=/opt/cobroverificado

apt-get update -y
apt-get install -y curl git debian-keyring debian-archive-keyring apt-transport-https gnupg

# Node.js 22 (node:sqlite requiere >= 22.13)
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt-get install -y nodejs

# Caddy (certificado HTTPS automático)
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
apt-get update -y && apt-get install -y caddy

id cobroverificado >/dev/null 2>&1 || useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin cobroverificado
if [ -d "$APP_DIR/.git" ]; then git -C "$APP_DIR" pull; else git clone "$REPO" "$APP_DIR"; fi
cd "$APP_DIR" && npm ci --omit=dev
mkdir -p "$APP_DIR/data"
if [ ! -f "$APP_DIR/.env" ]; then
  cp .env.example .env
  sed -i "s|^BASE_URL=.*|BASE_URL=https://$DOMAIN|; s|^NODE_ENV=.*|NODE_ENV=production|; s|^TRUST_PROXY=.*|TRUST_PROXY=1|" .env
  sed -i "s|^APP_SECRET=.*|APP_SECRET=$(openssl rand -base64 32)|" .env
  echo ">> Edita $APP_DIR/.env con tus llaves de Pey y WhatsApp, y RESPALDA APP_SECRET."
fi
chown -R cobroverificado:cobroverificado "$APP_DIR"
chmod 600 "$APP_DIR/.env"

cp "$APP_DIR/deploy/cobroverificado.service" /etc/systemd/system/cobroverificado.service
sed "s|{{DOMAIN}}|$DOMAIN|" "$APP_DIR/deploy/Caddyfile" > /etc/caddy/Caddyfile
systemctl daemon-reload && systemctl enable --now cobroverificado && systemctl reload caddy
echo ">> Listo: https://$DOMAIN  (logs: journalctl -u cobroverificado -f)"
echo ">> Webhooks: https://$DOMAIN/webhooks/pey  y  https://$DOMAIN/webhooks/whatsapp"
