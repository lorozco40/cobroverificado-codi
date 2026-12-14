# CobraYa 💸

**La entrada a tu evento se habilita sola cuando llega el pago.** Cobro CoDi con la API de Pey, webhook de pago recibido, boleto con QR y validación única en la puerta. Sin revisar capturas ni listas en papel.

Proyecto para el **Hackatón México de Pey** · CoDi® vía la [API de Pey](https://docs.pey.mx).

**El caso:** organizar una posada, un taller, una clase o un concierto chico hoy significa cobrar por transferencia, pedir la captura, revisar el banco una por una y comparar nombres en una lista en la puerta. Con CobraYa:

1. 🎟️ El organizador crea el evento (precio y cupo) y comparte su página.
2. 💳 El asistente compra: CobraYa genera un **cobro CoDi con la API de Pey** (QR o cobro a su celular). Todavía **no hay boleto**.
3. 📡 Pey manda el **webhook de pago recibido** → el pedido queda **pagado** → se **emite el boleto con QR**.
4. 🚪 En la puerta, el personal escanea con su celular: **✅ pasa una vez**, **⚠️ ya se usó** si lo intentan de nuevo.

| Evento | Boleto emitido al pagar | Puerta: pasa | Puerta: ya usado |
|---|---|---|---|
| ![Evento](docs/img/evento.png) | ![Boleto](docs/img/boleto-emitido.png) | ![Pasa](docs/img/puerta-pasa.png) | ![Usado](docs/img/puerta-usado.png) |

El mismo motor de cobro también resuelve los otros dos ejemplos de la convocatoria: **un checkout que marca el pedido como pagado** (tienda) y **un anticipo que confirma una reserva** (links de pago). Incluye además un panel del organizador con los webhooks de Pey en vivo, seguridad completa ([detalle](docs/SEGURIDAD.md)) y un bot de WhatsApp implementado y pendiente de probar con Meta.

> 📄 [Puesta en marcha (cobro de principio a fin)](docs/PUESTA-EN-MARCHA.md) · [Guion del video](docs/VIDEO.md) · [Justificación y competencia](docs/JUSTIFICACION.md) · [Idea y pitch](docs/IDEA.md) · [Caso de negocio](docs/CASO-NEGOCIO.md) · [Arquitectura](docs/ARQUITECTURA.md) · [Seguridad](docs/SEGURIDAD.md) · [Plan y entrega](docs/PLAN-20H.md) · [Guion de demo](docs/DEMO.md) · [Bitácora](docs/BITACORA.md)

---

## Para el jurado

- **Demo pública:** `https://<dominio>/demo`. Incluye el evento, el escáner de puerta y el panel del organizador en solo lectura con los **webhooks de Pey en vivo**.
- **Cómo probar el cobro completo:**
  1. En `/demo` toca **Comprar boleto** ($1, evento "Posada Tech CDMX"). Verás el QR CoDi real, creado con `POST /codi/qr`, y aún no hay boleto.
  2. Paga desde tu app bancaria. Si no quieres pagar, usa "Simular webhook de pago".
  3. Llega `codi.qr.payment_received`: el pedido pasa a **Pagado** y aparece tu boleto con QR.
  4. Abre el **escáner de puerta** en otro celular y escanea el boleto (o pega su link): ✅ la primera vez, ⚠️ la segunda.
- **Video (≤ 3 min):** guion en [docs/VIDEO.md](docs/VIDEO.md).
- **Cómo se cumple la premisa** (API key → cobro → webhook): [docs/PUESTA-EN-MARCHA.md](docs/PUESTA-EN-MARCHA.md).

![Demo para el jurado](docs/img/demo-jurado.png)

## Arranque rápido (modo demo, sin llaves)

Requiere Node.js 22.13 o superior.

```bash
npm install
npm run seed     # crea "Tacos Don Luis" y te da un link de acceso a su panel
npm start        # http://localhost:3000
```

Sin `PEY_API_KEY` la app corre en **modo demo**: QR simulados y un botón **"Simular pago"** que dispara el mismo evento que mandaría el webhook de Pey. Sirve para presentar sin mover dinero.

## Cómo se prueba la integración con Pey

Pey **no tiene sandbox** todavía (lo indica su documentación), así que hay tres niveles:

| Nivel | Cómo | Qué valida |
|---|---|---|
| 1. Pruebas automáticas | `npm test` (38 pruebas) | Boletos que solo se emiten al pagar, puerta de un solo uso, cupo, webhooks firmados, parciales, dobles, rechazos, expiración, links, WhatsApp, seguridad HTTP |
| 2. Modo demo | `npm start` sin `PEY_API_KEY` | Flujo completo de punta a punta con pagos simulados |
| 3. Prueba real | `npm run pey:probe` con `PEY_API_KEY` | Llamadas reales a `api.pey.mx` con un QR de **$0.01** (como recomienda Pey) y la CLABE de prueba `012180015826225713`, que se activa al instante |

### Webhooks de Pey: pagos y rechazos

| Evento de Pey | Qué hace CobraYa |
|---|---|
| `codi.qr.payment_received` | Registra el pago (una sola vez por `transactionId`) y marca el pedido **PAGADO** o **PARCIAL** |
| `codi.pn.payment_received` | Igual, para cobros enviados al celular |
| `payment_link.status_updated` | Se registra (reservado para tarjeta) |
| Cuenta bancaria actualizada | Activa al comercio para cobrar y le avisa |
| _Rechazo / cancelación_ | Pey **no documenta** hoy eventos de rechazo. Si un evento trae `reject`, `cancel`, `fail` o `expir`, el cobro pendiente pasa a **FALLIDO** y se avisa al cliente |
| _Sin respuesta_ | Si el cliente no paga, el cobro **vence** (10 min) y se le avisa. El botón **"Ya pagué"** consulta `GET /transaction/codi/qr/{id}` por si el webhook no llegó |

Todos los webhooks se verifican con **Standard Webhooks** (`webhook-id`, `webhook-timestamp`, `webhook-signature`) y se deduplican.

## Modo real

1. `cp .env.example .env`
2. **Pey**: en [portal.pey.mx](https://portal.pey.mx) → *Finanzas* agrega una cuenta `codi`; en *Desarrollador* crea la API key (`PEY_API_KEY`); en el engrane de la key crea el webhook a `BASE_URL/webhooks/pey` (`PEY_WEBHOOK_SECRET`).
3. **URL pública**: `cloudflared tunnel --url http://localhost:3000` (o un droplet con HTTPS) → `BASE_URL`.
4. **WhatsApp** (canal principal) en [developers.facebook.com](https://developers.facebook.com):
   - Crea una app de tipo *Business* y agrega el producto **WhatsApp**. El número de prueba de Meta sirve para el hackatón.
   - Copia el *token de acceso* (`WHATSAPP_TOKEN`), el *Phone number ID* (`WHATSAPP_PHONE_NUMBER_ID`), el *App Secret* de Configuración básica (`WHATSAPP_APP_SECRET`) y el número en formato `5215512345678` (`WHATSAPP_NUMBER`).
   - En *Webhooks* pon la URL `BASE_URL/webhooks/whatsapp`, inventa un `WHATSAPP_VERIFY_TOKEN` y suscríbete al campo **messages**.
   - Con el número de prueba, agrega los celulares de tu demo como destinatarios permitidos.
5. **Seguridad**: `APP_SECRET` (`openssl rand -base64 32`), `NODE_ENV=production` y `TRUST_PROXY=1` detrás de proxy.
6. **Opcionales**: Telegram (`TELEGRAM_BOT_TOKEN`) como canal extra; IA (`ANTHROPIC_API_KEY` u `OPENAI_API_KEY`) para leer fotos de menú.

> **Ventana de 24 h de WhatsApp:** responder a un cliente que escribió en las últimas 24 h es gratis y no requiere plantilla. Para avisar al comercio fuera de esa ventana, configura plantillas aprobadas (`WHATSAPP_TEMPLATE_SALE`, `WHATSAPP_TEMPLATE_OTP`).

## Cómo se usa

**Comercio (por WhatsApp, sin comandos raros):**

| Escribe | Qué pasa |
|---|---|
| "Quiero vender" | Alta guiada: nombre, titular, CLABE y catálogo (texto o foto); confirma antes de publicar |
| `pedidos` | Pedidos pagados por entregar, con botón → Preparando → Listo → Entregado |
| `cobrar 150 Mesa 3` | QR de cobro rápido |
| `liga 500 Anticipo de reserva` | Link de pago para compartir |
| `qr` | QR de mostrador (monto abierto) |
| `precio gringa 65` · `quitar gringa` · `abrir` · `cerrar` · `ventas` | Operación diaria |
| `panel` | Link de un solo uso al panel web |

**Cliente:** abre el link `wa.me/...` del negocio (o la tienda web), pide en lenguaje natural y paga con QR o con un cobro CoDi a su mismo número de WhatsApp.

## Rutas principales

| Método | Ruta | Uso |
|---|---|---|
| POST | `/webhooks/pey` | Webhooks de Pey (Standard Webhooks) |
| GET/POST | `/webhooks/whatsapp` | Verificación y mensajes de WhatsApp (`X-Hub-Signature-256`) |
| GET/POST | `/e/:code` | Página del evento y compra de boletos |
| GET | `/boleto/:token` | Boleto con QR (se emite al confirmarse el pago) |
| GET · POST | `/puerta/:door` · `/api/puerta/:door/checkin` | Escáner de puerta (link secreto) y validación de un solo uso |
| GET/POST | `/l/:code` | Link de pago público |
| GET | `/t/:slug` · `/p/:code` | Tienda y página de pago (QR, temporizador, "Ya pagué", comprobante) |
| POST | `/api/orders` · `/api/orders/:code/verificar` | Crear pedido web · conciliar con Pey |
| GET/POST | `/alta` · `/entrar` · `/panel/...` | Alta, acceso con código y panel (sesión + CSRF) |

## Estructura

```
src/
  engine.js          motor de conversación (independiente del canal)
  channels/
    whatsapp.js      WhatsApp Cloud API: webhook firmado, botones, imágenes, plantillas
    telegram.js      Telegram (opcional)
  pey.js             cliente de Pey (con modo demo) · probe.js prueba real
  orders.js          cobros, pagos parciales/extra, rechazos, expiración, entregas
  tickets.js         eventos, boletos emitidos al pagar y check-in de un solo uso
  paymentLinks.js    links de pago reutilizables
  webhooks.js        verificación Standard Webhooks e idempotencia
  merchants.js       comercios, cuentas CoDi, catálogo, antifraude
  security.js        headers, límites, sesiones, CSRF, códigos de un solo uso
  crypto.js          AES-256-GCM para CLABE y teléfonos
  ai.js              catálogo y pedidos con LLM o reglas en español
  app.js · views.js  rutas y HTML (CSP estricta, JS en /public)
test/                38 pruebas (node --test)
deploy/              droplet: Node 22 + Caddy (HTTPS) + systemd
docs/                justificación, arquitectura, seguridad, negocio, demo, bitácora
```

## Administración y despliegue

```bash
npm run admin -- verificar <tienda>   # quita límites de tienda nueva
npm run admin -- reportes | reactivar <tienda> | respaldo
```

Droplet con HTTPS automático (Caddy + systemd): `DOMAIN=cobraya.tudominio.mx REPO=<url del repo> bash deploy/setup-droplet.sh`. También con Docker: `docker build -t cobraya . && docker run -p 3000:3000 --env-file .env -v $PWD/data:/app/data cobraya`

---

Autor: Luis Alberto Orozco Arias · Licencia MIT
