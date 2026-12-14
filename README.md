# CobroVerificado 💸

**Adiós al depósito fantasma.** Si vendes por WhatsApp, Facebook o Marketplace, hoy entregas viendo una captura de transferencia que puede ser falsa. Con CobroVerificado generas un cobro CoDi con la API de Pey, lo mandas por WhatsApp o Facebook, y **entregas solo cuando tu pantalla se pone verde**: el webhook de Pey confirma que el dinero ya está en tu cuenta.

Proyecto para el **Hackatón México de Pey** · CoDi® vía la [API de Pey](https://docs.pey.mx).

**Cómo funciona:**

1. 💸 El vendedor escribe monto y producto → CobroVerificado crea un **cobro CoDi** (`POST /codi/qr`).
2. 📲 Lo comparte **por WhatsApp, Facebook o Messenger** con un botón (o muestra el QR en persona). Si el comprador abrió el link en su celular, pide el cobro **directo a su app bancaria** (`POST /codi/pn`).
3. 📡 El comprador paga → Pey manda el **webhook de pago recibido**, con firma verificada.
4. ✅ La pantalla del vendedor cambia de **"⏳ Esperando pago: no entregues con una captura"** a **"✅ Pago verificado: ya puedes entregar"**, con vibración y sonido.

| Vendedor: esperando | Comprador: paga con CoDi | Vendedor: verificado |
|---|---|---|
| ![Esperando](docs/img/vendedor-esperando.png) | ![Comprador](docs/img/comprador-pago.png) | ![Verificado](docs/img/vendedor-verificado.png) |

**Y el comprador también queda protegido** (los pagos CoDi no tienen contracargo y CobroVerificado no custodia dinero, así que la protección se construye con evidencia):

- Al pagar, **solo el comprador** ve un **código de entrega de 4 dígitos**. Lo da al recibir su producto y el vendedor lo captura: es la prueba de entrega para ambos.
- Si no le entregan, el comprador abre un **reclamo** desde su comprobante. Queda ligado al pago verificado por Pey, se le avisa al vendedor y afecta su **reputación**, que todos ven antes de pagar. Con 3 reclamos, una tienda nueva se suspende.
- El **comprobante** incluye el titular registrado ante Banxico, la transacción de Pey y las fechas de pago y entrega, útil para reclamar ante Profeco.

| Comprador: código de entrega y reclamo | Vendedor: captura el código al entregar |
|---|---|
| ![Código](docs/img/comprador-codigo.png) | ![Captura](docs/img/vendedor-codigo.png) |

**Y atacamos de frente sus puntos débiles:**

| Debilidad | Qué hace CobroVerificado |
|---|---|
| El comprador arriesga todo su dinero por adelantado y CoDi no tiene contracargo | **Anticipo + resto contra entrega:** el vendedor cobra un anticipo, y el resto lo genera frente al cliente, que paga con el producto en la mano. El código de entrega va en el pago final. |
| El cobro vencía en 10 minutos y en redes el cliente no siempre paga al instante | **Vigencia elegible:** 10 minutos, 1 hora (por defecto), 24 horas o 3 días. |
| Mucha gente nunca ha usado CoDi | **Guía de 30 segundos** en la página de pago, **cobro directo a su app** por celular, **descarga del QR** para abrirlo desde la galería, y **"pídele a alguien que lo pague"** con un botón de compartir. |
| El cobro push al celular no se ha probado contra Pey real | `npm run pey:probe -- --push <celular>` lo prueba con $0.01, y si Pey falla al enviarlo, la página ofrece el QR y compartir en vez de dejar atorado al comprador. |

| Vendedor: anticipo y vigencia | Anticipo verificado: cobrar el resto al entregar | Comprador: guía CoDi y aviso de anticipo |
|---|---|---|
| ![Anticipo](docs/img/vender-anticipo.png) | ![Resto](docs/img/anticipo-verificado.png) | ![Comprador](docs/img/comprador-anticipo.png) |

**Por qué importa (datos en [JUSTIFICACION.md](docs/JUSTIFICACION.md)):** el 54 % de quienes compran por redes en México prefiere pagar con transferencia; la Policía Cibernética de la CDMX alertó sobre el fraude del "depósito fantasma" contra vendedores; y desde el 14 de diciembre de 2026 todas las apps bancarias permiten transferir con el celular, así que habrá más transferencias que verificar.

**El mismo principio, otras puertas:** boletos de evento que solo se emiten con pago verificado y se validan una vez en la entrada, links de pago para anticipos y una tienda con checkout. El bot de WhatsApp para automatizar todo está implementado y queda como siguiente fase.

> 📄 [Puesta en marcha (cobro de principio a fin)](docs/PUESTA-EN-MARCHA.md) · [Guion del video](docs/VIDEO.md) · [Justificación y competencia](docs/JUSTIFICACION.md) · [Idea y pitch](docs/IDEA.md) · [Caso de negocio](docs/CASO-NEGOCIO.md) · [Arquitectura](docs/ARQUITECTURA.md) · [Seguridad](docs/SEGURIDAD.md) · [Plan y entrega](docs/PLAN-20H.md) · [Guion de demo](docs/DEMO.md) · [Bitácora](docs/BITACORA.md)

---

## Para el jurado

- **Demo pública:** `https://<dominio>/demo`.
- **Cómo probar el cobro completo (antifraude):**
  1. En `/demo` toca **Cobrar como vendedor** → monto $1 → "Generar cobro CoDi". Es un cobro real, creado con `POST /codi/qr`.
  2. Mándate el link por WhatsApp (botón verde) y ábrelo en tu celular: paga con el QR o con "Recibir cobro" en tu app bancaria. Si no quieres pagar, usa "Simular webhook de pago".
  3. La pantalla del vendedor pasa de **⏳ Esperando pago** a **✅ Pago verificado** cuando llega `codi.qr.payment_received`. Ninguna captura la pone en verde.
  4. **Extra:** compra un boleto del evento demo y valídalo en el escáner de puerta (✅ la primera vez, ⚠️ la segunda).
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
| 1. Pruebas automáticas | `npm test` (47 pruebas) | Boletos que solo se emiten al pagar, puerta de un solo uso, cupo, webhooks firmados, parciales, dobles, rechazos, expiración, links, WhatsApp, seguridad HTTP |
| 2. Modo demo | `npm start` sin `PEY_API_KEY` | Flujo completo de punta a punta con pagos simulados |
| 3. Prueba real | `npm run pey:probe` con `PEY_API_KEY` | Llamadas reales a `api.pey.mx` con un QR de **$0.01** (como recomienda Pey) y la CLABE de prueba `012180015826225713`, que se activa al instante |

### Webhooks de Pey: pagos y rechazos

| Evento de Pey | Qué hace CobroVerificado |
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
| GET · POST | `/panel/vender` · `/panel/cobro/:code` | Modo vendedor: crear cobro, compartir por WhatsApp/Facebook, pantalla verde al confirmarse |
| POST | `/api/orders/:code/push` | El comprador en celular recibe el cobro en su app bancaria (`POST /codi/pn`) |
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
  protection.js      protección al comprador: código de entrega, reclamos, reputación
  paymentLinks.js    links de pago reutilizables
  webhooks.js        verificación Standard Webhooks e idempotencia
  merchants.js       comercios, cuentas CoDi, catálogo, antifraude
  security.js        headers, límites, sesiones, CSRF, códigos de un solo uso
  crypto.js          AES-256-GCM para CLABE y teléfonos
  ai.js              catálogo y pedidos con LLM o reglas en español
  app.js · views.js  rutas y HTML (CSP estricta, JS en /public)
test/                47 pruebas (node --test)
deploy/              droplet: Node 22 + Caddy (HTTPS) + systemd
docs/                justificación, arquitectura, seguridad, negocio, demo, bitácora
```

## Administración y despliegue

```bash
npm run admin -- verificar <tienda>   # quita límites de tienda nueva
npm run admin -- reportes | reactivar <tienda> | respaldo
```

Droplet con HTTPS automático (Caddy + systemd): `DOMAIN=cobroverificado.tudominio.mx REPO=<url del repo> bash deploy/setup-droplet.sh`. También con Docker: `docker build -t cobroverificado . && docker run -p 3000:3000 --env-file .env -v $PWD/data:/app/data cobroverificado`

---

Autor: Luis Alberto Orozco Arias · Licencia MIT
