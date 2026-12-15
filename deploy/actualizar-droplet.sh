#!/usr/bin/env bash
# Publica la versión actual (HEAD) en el droplet de TechConsultSolutions.
# El servidor ya tiene nginx sirviendo otros sitios, así que NO se usa setup-droplet.sh (instala Caddy):
# la app corre en Docker (Node 22) en 127.0.0.1:3200 y nginx + certbot ponen el HTTPS.
# Uso (desde tu equipo, en la raíz del repo): bash deploy/actualizar-droplet.sh
set -euo pipefail
HOST="${HOST:-TechConsultSolutions}"   # alias de ~/.ssh/config (164.92.93.130)
TMP="$(mktemp -d)"
git archive --format=tar.gz -o "$TMP/cv.tar.gz" HEAD
scp -q "$TMP/cv.tar.gz" "$HOST:/tmp/cv.tar.gz"
rm -rf "$TMP"
ssh "$HOST" 'set -e
cd /opt/cobroverificado
rm -rf app && mkdir app && tar -xzf /tmp/cv.tar.gz -C app && rm /tmp/cv.tar.gz
docker build -q -t cobroverificado:latest app >/dev/null
docker rm -f cobroverificado >/dev/null 2>&1 || true
docker run -d --name cobroverificado --restart unless-stopped -p 127.0.0.1:3200:3000 \
  --env-file .env -v /opt/cobroverificado/data:/app/data cobroverificado:latest >/dev/null
sleep 3
docker exec cobroverificado node --no-warnings src/seed.js --cuenta-de-la-llave >/dev/null
curl -s -o /dev/null -w "demo: %{http_code}\n" http://127.0.0.1:3200/demo'
