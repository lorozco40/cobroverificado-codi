# Guion del video (máximo 3:00)

**Objetivo:** que se vea el cobro completo con la API real de Pey: **cobro CoDi generado → pago desde la app bancaria → webhook de pago recibido → pedido pagado**, sin que nadie confirme a mano.

## Preparación

- Servidor desplegado con HTTPS, Pey en **modo real**, `seed -- --cuenta-de-la-llave` y `DEMO_PUBLIC=1`.
- WhatsApp conectado (número de prueba de Meta) con dos celulares: **comercio** y **cliente**.
- Pantallas para grabar:
  - **A:** celular del cliente, reflejado en la computadora con `scrcpy` (Android) o QuickTime (iPhone).
  - **B:** panel del comercio en el navegador.
  - **C:** portal de Pey → Desarrollador → Webhook Logs.
- Graba con OBS en 1080p y escenas A/B lado a lado. Ensaya dos veces y graba de corrido; corta en edición si hace falta.
- Ten $1 en la cuenta bancaria del celular cliente.

## Guion

| Tiempo | Pantalla | Qué se ve | Qué dices |
|---|---|---|---|
| 0:00–0:20 | Cámara o texto | Captura de una transferencia y "¿ya te llegó?" | "Hoy, quien vende por WhatsApp cobra con transferencia y tiene que revisar su banco para confirmar cada pago. Desde este 14 de diciembre transferir con el celular será todavía más común, y ese trabajo manual crece." |
| 0:20–0:35 | Portal de Pey | API key creada, cuenta CoDi vinculada, webhook configurado | "CobraYa usa la API de Pey: una API key con la cuenta que recibe los pagos y un webhook que nos avisa cuando llega el dinero." |
| 0:35–1:20 | A (cliente en WhatsApp) | Abre el link del negocio, escribe "quiero un taco de prueba", el bot responde con el total y los botones; toca "📷 QR CoDi" y llega la imagen del QR | "El cliente pide como platica. El bot arma el pedido y genera un cobro CoDi real con `POST /codi/qr` de Pey." |
| 1:20–1:55 | A (app bancaria) | Escanea, verifica el beneficiario (lo mostramos en la pantalla de pago) y autoriza $1 | "Paga desde la app de su banco. Sin tarjeta, sin comisión, y verifica a quién le paga." |
| 1:55–2:25 | B + A | En el panel aparece `codi.qr.payment_received · firma verificada ✔ · Pagado`; en WhatsApp llegan "✅ Pago recibido" (cliente) y "💰 Venta cobrada" (comercio) | "Pey manda el webhook de pago recibido. Verificamos la firma, marcamos el pedido como pagado y avisamos a los dos. Nadie revisó una captura." |
| 2:25–2:40 | C | Webhook Logs de Pey con la entrega y nuestra respuesta 200 | "Aquí está la entrega del webhook en el portal de Pey." |
| 2:40–2:55 | B | Botón "→ Listo"; al cliente le llega "Tu pedido ya está listo"; vistazo al link de anticipo | "El comercio sigue el pedido y también puede cobrar anticipos con un link que se confirma solo." |
| 2:55–3:00 | Texto | Logo, URL de la demo y "CoDi vía Pey" | "CobraYa: el cobro que se confirma solo. Pruébalo en /demo." |

## Si algo falla al grabar

- **El webhook tarda:** muestra el botón "Ya pagué", que consulta `GET /transaction/codi/qr/{id}`.
- **Sin WhatsApp:** usa la tienda web (`/t/tacos-don-luis`); el flujo y el panel son iguales.
- **Sin acceso a Pey real:** graba en modo demo con "Simular webhook de pago" y dilo claramente en el video. La premisa pide el cobro real, así que es solo el plan de respaldo.
