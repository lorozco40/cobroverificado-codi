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
| 7b. Robustecer | 14–16 | Pagos parciales/extra, expiración, QR de mostrador, login con código, CSRF, CSP, límites, cifrado, antifraude, estados de entrega, confirmar catálogo, 21 pruebas, docs de seguridad y negocio | ✅ |
| 8. Conexión real | 16–17 | API key de Pey, webhook con túnel, bot en Telegram, pago real de $1 | 🔜 |
| 9. Despliegue | 17–18 | Droplet con HTTPS (o Railway/Render), dominio, pm2 | 🔜 |
| 10. Piloto y demo | 18–20 | 1–3 comercios reales (ver CASO-NEGOCIO.md), ensayo del guion, video de respaldo | 🔜 |
| 11. Extras | — | Ver lista de abajo | 💡 |

## Checklist del bloque 8 (conexión real)

- [ ] Crear perfil en portal.pey.mx y cuenta de pago tipo `codi`
- [ ] Crear API key → `PEY_API_KEY`
- [ ] Levantar túnel (`cloudflared tunnel --url http://localhost:3000`) → `BASE_URL`
- [ ] Crear webhook en el portal apuntando a `BASE_URL/webhooks/pey` → `PEY_WEBHOOK_SECRET`
- [ ] Generar `APP_SECRET` y respaldarlo (sin él no se pueden leer las CLABE cifradas)
- [ ] Crear bot con @BotFather → `TELEGRAM_BOT_TOKEN`
- [ ] Alta por el bot con la CLABE de prueba `012180015826225713`
- [ ] Pedido real de $1 y confirmar en el portal ("Webhook Logs") que el evento llegó con `200`
- [ ] Revisar que el payload real coincida con los supuestos de `docs/ARQUITECTURA.md` y ajustar si hace falta

## Extras si sobra tiempo

- ✅ ~~Respaldo de conciliación~~ (botón "Ya pagué").
- ✅ ~~Expirar pedidos vencidos~~.
- ✅ ~~QR de mostrador sin monto~~ (`/qr` y versión imprimible).
- 💡 Mensaje de voz → pedido (transcripción).
- ✅ ~~Marcar pedidos como preparando/listo/entregado~~.
- 💡 Bitácora de auditoría de acciones del comercio.
- 💡 Exportar ventas a CSV para la contadora.
