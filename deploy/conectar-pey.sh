#!/usr/bin/env bash
# Conecta la API key de Pey en el droplet (lo corres tú; la llave no se escribe en pantalla ni en el historial).
# Uso (desde la raíz del repo): bash deploy/conectar-pey.sh
#   1) Pide PEY_API_KEY y el secreto del webhook (whsec_...) sin mostrarlos.
#   2) Los guarda en /opt/cobroverificado/.env del servidor (permisos 600), nunca en el repo.
#   3) Apaga el botón de simular pago (DEMO_SIMULATION=0: el jurado solo ve pagos reales),
#      recrea el contenedor para que lea el .env y ajusta la tienda demo a la cuenta de tu API key.
#   4) Corre la prueba real: crea un QR de $0.01 con POST /codi/qr y lo baja a data/probe-qr.png en tu equipo.
set -euo pipefail
HOST="${HOST:-TechConsultSolutions}"

read -rsp "API key de Pey (no se muestra): " KEY; echo
read -rsp "Secreto del webhook whsec_... (no se muestra): " SECRET; echo
[ -n "$KEY" ] && [ -n "$SECRET" ] || { echo "Faltan datos."; exit 1; }

printf '%s\n%s\n' "$KEY" "$SECRET" | ssh "$HOST" 'set -e
read -r K; read -r S
cd /opt/cobroverificado
umask 077
grep -v "^PEY_API_KEY=\|^PEY_WEBHOOK_SECRET=\|^DEMO_SIMULATION=" .env > .env.tmp
printf "PEY_API_KEY=%s\nPEY_WEBHOOK_SECRET=%s\nDEMO_SIMULATION=0\n" "$K" "$S" >> .env.tmp
mv .env.tmp .env && chmod 600 .env
docker rm -f cobroverificado >/dev/null 2>&1 || true
docker run -d --name cobroverificado --restart unless-stopped -p 127.0.0.1:3200:3000 \
  --env-file .env -v /opt/cobroverificado/data:/app/data cobroverificado:latest >/dev/null
sleep 3
docker exec cobroverificado node --no-warnings src/seed.js --cuenta-de-la-llave | grep -E "Cobros a|reemplazada" || true
docker logs cobroverificado 2>&1 | grep -E "Pey:" | tail -1'
unset KEY SECRET

echo
echo "Prueba real con Pey: se crea un cobro CoDi de \$0.01. Paga el QR desde tu app bancaria en los próximos 3 minutos."
ssh -t "$HOST" 'docker exec cobroverificado node --no-warnings src/probe.js' &
PROBE=$!
sleep 8
mkdir -p data
scp -q "$HOST:/opt/cobroverificado/data/probe-qr.png" data/probe-qr.png && echo "QR guardado en data/probe-qr.png: ábrelo y escanéalo con la app de tu banco." || echo "Aún no está el QR; revisa la salida de arriba."
wait $PROBE
