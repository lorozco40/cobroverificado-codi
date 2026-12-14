# Plan y entrega

**Fecha límite:** 15 de diciembre de 2026, 23:59 (hora de CDMX), en [pey.build](https://pey.build): registrar el proyecto, vincular al equipo y entregarlo terminado. Ganadores: 19 de diciembre.

## Checklist de entrega en pey.build

- [x] Proyecto registrado en pey.build
- [ ] **Cobro de principio a fin con Pey real** (ver `docs/PUESTA-EN-MARCHA.md`): API key + cuenta vinculada → `npm run pey:probe` → compra de boleto de $1 en el evento demo → webhook → Pagado → boleto emitido → puerta
- [ ] **Demo que pueda abrir el jurado**: desplegar con `deploy/setup-droplet.sh`, `DEMO_PUBLIC=1`, `DEMO_SIMULATION=1`, `npm run seed -- --cuenta-de-la-llave`; probar `/demo` desde otro celular
- [ ] **Video de hasta 3 minutos** con el flujo completo (guion en `docs/VIDEO.md`)
- [ ] Registrar en pey.build con nombre, descripción corta (usar la línea de `docs/IDEA.md`) y link al repositorio
- [ ] Vincular a los integrantes del equipo
- [ ] URL pública desplegada (droplet con HTTPS) y número de WhatsApp de demo
- [ ] Evidencia de un pago real con Pey (`npm run pey:probe` o pedido de $1) y captura de "Webhook Logs" del portal
- [ ] README y `docs/JUSTIFICACION.md` al día

## Bloques de trabajo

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
| 7c. WhatsApp y links de pago | 16–17 | Motor multicanal, WhatsApp Cloud API, links de pago, rechazos, `pey:probe`, justificación y competencia, 32 pruebas | ✅ |
| 7b. Robustecer | 14–16 | Pagos parciales/extra, expiración, QR de mostrador, login con código, CSRF, CSP, límites, cifrado, antifraude, estados de entrega, confirmar catálogo, 21 pruebas, docs de seguridad y negocio | ✅ |
| 8. Conexión real (Pey + WhatsApp) | 17–18 | API key de Pey, webhooks con túnel, número de WhatsApp, pago real de $1 | 🔜 |
| 9. Despliegue | 18–19 | Droplet con HTTPS (o Railway/Render), dominio, pm2 | 🔜 |
| 10. Piloto, video y registro en pey.build | 19–20 | 1–3 comercios reales (ver CASO-NEGOCIO.md), ensayo del guion, video de respaldo | 🔜 |
| 11. Extras | — | Ver lista de abajo | 💡 |

## Checklist del bloque 8 (conexión real)

- [ ] Crear perfil en portal.pey.mx y cuenta de pago tipo `codi`
- [ ] Crear API key → `PEY_API_KEY`
- [ ] Levantar túnel (`cloudflared tunnel --url http://localhost:3000`) → `BASE_URL`
- [ ] Crear webhook en el portal apuntando a `BASE_URL/webhooks/pey` → `PEY_WEBHOOK_SECRET`
- [ ] Generar `APP_SECRET` y respaldarlo (sin él no se pueden leer las CLABE cifradas)
- [ ] App de Meta con WhatsApp: token, Phone number ID, App Secret, número; webhook a `BASE_URL/webhooks/whatsapp` suscrito a `messages`
- [ ] Agregar los celulares de la demo como destinatarios del número de prueba
- [ ] `npm run pey:probe -- --registrar` y pagar el QR de $0.01
- [ ] Alta por WhatsApp con la CLABE de prueba `012180015826225713`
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
