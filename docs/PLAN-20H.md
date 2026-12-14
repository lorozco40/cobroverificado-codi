# Plan de 20 horas

Estado al subir el repo: ✅ hecho · 🔜 siguiente · 💡 si sobra tiempo

| Bloque | Horas | Entregable | Estado |
|---|---|---|---|
| 1. Diseño | 0–1 | Alcance, flujos, modelo de datos, revisión de la API de Pey | ✅ |
| 2. Núcleo | 1–4 | Cliente Pey (QR, push, cuentas), pedidos, SQLite, modo demo | ✅ |
| 3. Webhooks | 4–5 | Verificación Standard Webhooks, idempotencia, conciliación | ✅ |
| 4. Web | 5–8 | Alta, tienda con carrito, página de pago con QR y polling, panel | ✅ |
| 5. Bot | 8–12 | Alta por chat, catálogo con IA, pedidos en lenguaje natural, cobro, avisos | ✅ |
| 6. Pruebas | 12–13 | 9 pruebas: flujo de pago, firma, parsers, conversación del bot | ✅ |
| 7. Documentación | 13–14 | README, idea, arquitectura, demo, bitácora | ✅ |
| 8. Conexión real | 14–16 | API key de Pey, webhook con túnel, bot en Telegram, pago real de $1 | 🔜 |
| 9. Despliegue | 16–17 | Droplet con HTTPS (o Railway/Render), dominio, pm2 | 🔜 |
| 10. Pulido de demo | 17–19 | Comercio de ejemplo con fotos, ensayo del guion, video de respaldo | 🔜 |
| 11. Extras | 19–20 | Ver lista de abajo | 💡 |

## Checklist del bloque 8 (conexión real)

- [ ] Crear perfil en portal.pey.mx y cuenta de pago tipo `codi`
- [ ] Crear API key → `PEY_API_KEY`
- [ ] Levantar túnel (`cloudflared tunnel --url http://localhost:3000`) → `BASE_URL`
- [ ] Crear webhook en el portal apuntando a `BASE_URL/webhooks/pey` → `PEY_WEBHOOK_SECRET`
- [ ] Crear bot con @BotFather → `TELEGRAM_BOT_TOKEN`
- [ ] Alta por el bot con la CLABE de prueba `012180015826225713`
- [ ] Pedido real de $1 y confirmar en el portal ("Webhook Logs") que el evento llegó con `200`
- [ ] Revisar que el payload real coincida con los supuestos de `docs/ARQUITECTURA.md` y ajustar si hace falta

## Extras si sobra tiempo

- 💡 Respaldo de conciliación: consultar `GET /transaction/codi/qr/{id}` cuando un pedido lleve minutos sin confirmar.
- 💡 Expirar pedidos vencidos (estado `EXPIRED`).
- 💡 Comando `/qr` que genere un QR de mostrador **sin monto** (monto 0: el cliente escribe la cantidad).
- 💡 Mensaje de voz → pedido (transcripción).
- 💡 Página de "mis pedidos" para el comercio con marcar como entregado.
