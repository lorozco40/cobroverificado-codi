# Puesta en marcha: el cobro de principio a fin

Segunda premisa del hackatón: **crear la API key y vincular la cuenta → generar un cobro CoDi con la API → que el proyecto responda al resultado (webhook de pago recibido → pedido pagado)**. Esta guía la cubre paso a paso y dice en qué parte del código ocurre cada cosa.

## Paso 1 · API key y cuenta que recibe los pagos

En [portal.pey.mx](https://portal.pey.mx):

1. **Finanzas → agregar cuenta de pago tipo `codi`** con tu CLABE. Una CLABE real tarda unos 5 días hábiles en activarse con Banxico. Mientras tanto puedes usar la CLABE de prueba `012180015826225713`, que se activa al instante, pero **lo que se pague a ella no se devuelve**.
2. **Desarrollador → Crear API Key**, ponle nombre y vincúlale la cuenta `codi`.
3. **Engrane de la API key → Crear Webhook** con la URL `https://TU_DOMINIO/webhooks/pey`. Guarda el **secreto** que muestra.
4. En `.env`:

```bash
PEY_API_KEY=...            # Authorization: Bearer <API_KEY>
PEY_WEBHOOK_SECRET=whsec_... # verificación Standard Webhooks
BASE_URL=https://TU_DOMINIO
```

**Dos formas de recibir el dinero en CobroVerificado:**

| Modo | Cómo | Para qué |
|---|---|---|
| Cuenta de la API key | `npm run seed -- --cuenta-de-la-llave`: la tienda demo no manda `bankAccountId` y Pey deposita en la cuenta vinculada a tu key | **Demo y video**: pagas $1 y te llega a ti |
| Cuenta de cada comercio | Al darse de alta, CobroVerificado registra su CLABE con `POST /bank-account` y cada cobro lleva su `bankAccountId` | Producción: el dinero de cada negocio va directo a su cuenta |

## Paso 2 · Generar un cobro CoDi con la API

| Cómo lo dispara el usuario | Llamada a Pey | Código |
|---|---|---|
| **Modo vendedor** (`/panel/vender`) — caso principal | `POST /codi/qr` con monto y concepto; si el comprador abre el link en su celular, `POST /codi/pn` a su número | `src/app.js` → `createOrder()` · `sendPushForOrder()` en `src/orders.js` |
| **Compra de boletos** (`/e/:code`) | `POST /codi/qr` (o `/codi/pn`) por precio × cantidad | `src/tickets.js` → `buyTickets()` → `createOrder()` |
| Pedido en la tienda web o por WhatsApp (QR) | `POST /codi/qr` con `amount`, `concept`, `numRef`, `expiration`, `generateImage`, `bankAccountId`, `metadata.orderCode` | `src/orders.js` → `createOrder()` → `src/pey.js` → `createCodiQr()` |
| "Cobro a mi celular" | `POST /codi/pn` con `phoneNumber` | `src/pey.js` → `sendCodiPush()` |
| Link de pago / cobro rápido | `POST /codi/qr` | `src/paymentLinks.js`, `src/orders.js` |
| Verificación manual ("Ya pagué") | `GET /transaction/codi/qr/{id}` | `src/orders.js` → `reconcileWithPey()` |

Prueba aislada, sin la app: `npm run pey:probe` crea un QR real de **$0.01**, lo guarda en `data/probe-qr.png` y espera tu pago para mostrar la transacción.

## Paso 3 · Responder al resultado del cobro

```
Pey ──POST /webhooks/pey──► verificar firma (Standard Webhooks: webhook-id, webhook-timestamp, webhook-signature)
                           ├─ ¿webhook-id ya visto? → responder sin repetir nada
                           ├─ buscar el pedido: metadata.orderCode → id del QR → numRef + cuenta
                           ├─ registrar el pago (único por transactionId)
                           ├─ ¿cubre el total? → PAGADO · si no → PARCIAL · si ya estaba pagado → PAGO EXTRA
                           └─ avisar: cliente (WhatsApp/web) y comercio (WhatsApp + panel en vivo)
```

| Evento | Resultado | Código |
|---|---|---|
| `codi.qr.payment_received` / `codi.pn.payment_received` | Pedido **PAGADO** (o PARCIAL), aviso a cliente y comercio | `src/webhooks.js` → `src/orders.js` `applyPayment()` |
| … si es compra de boletos | Se **emiten los boletos** con QR, una sola vez aunque el webhook se repita | `src/tickets.js` `issueTicketsForOrder()` (hook `onOrderPaid`) |
| Escaneo en la puerta | **VALID** la primera vez, **USED** después (un UPDATE condicional evita que dos lectores dejen pasar el mismo boleto) | `src/tickets.js` `checkIn()` |
| Sin pago | El cobro **vence** a los 10 min y se avisa al cliente | `src/orders.js` `expireOrders()` |
| Rechazo (si Pey llega a enviarlo) | **FALLIDO** y aviso | `src/orders.js` `markFailed()` |

**Dónde se ve:** la página de pago del cliente cambia sola a "✅ ¡Pago recibido!"; el panel del comercio muestra el evento en **"📡 Webhooks de Pey en vivo"** y el pedido en **Pagado**; por WhatsApp llegan "Pago recibido" (cliente) y "💰 Venta cobrada" (comercio). En el portal de Pey: engrane de la key → **Webhook Logs** muestra el intento y nuestra respuesta `200`.

## Verificación rápida (10 minutos)

```bash
cp .env.example .env              # llena PEY_API_KEY, PEY_WEBHOOK_SECRET, BASE_URL, APP_SECRET
npm install
npm run pey:probe                 # 1) la API key funciona y el QR se genera
npm run seed -- --cuenta-de-la-llave
DEMO_PUBLIC=1 npm start           # 2) abre BASE_URL/demo
```

1. Abre `BASE_URL/demo` → **Cobrar como vendedor** → monto **$1** → "Generar cobro CoDi". La pantalla dice **⏳ Esperando pago**.
2. Toca **Enviar por WhatsApp** y mándatelo. Abre el link en tu celular y paga: escanea el QR desde otro dispositivo, o usa "Recibir cobro" para que llegue a tu app bancaria.
3. En segundos la pantalla del vendedor pasa a **✅ Pago verificado**. El panel muestra `codi.qr.payment_received · firma verificada ✔ · Pagado`, y en **Webhook Logs** de Pey aparece la entrega con `200`.
4. **Extra:** compra un boleto del evento demo y valídalo en el escáner de puerta (✅ y luego ⚠️ ya usado).

Si el webhook no llega: revisa que `BASE_URL` sea HTTPS público, que el secreto sea el de esa key (cada key tiene un solo webhook) y la consola del servidor (`[webhook]`). El botón "Ya pagué" concilia consultando a Pey.

## Para el jurado

Con `DEMO_PUBLIC=1` el servidor publica **`/demo`**, que tiene:

- El evento demo, para que el jurado compre un boleto.
- El escáner de puerta.
- El panel del organizador en **solo lectura**, con los webhooks en vivo.
- La tienda y el link de anticipo como casos extra.

Con `DEMO_SIMULATION=1`, solo en la tienda demo, aparece "Simular webhook de pago". Dispara exactamente el mismo flujo que el webhook real, para quien no quiera pagar $1. Los cobros reales con Pey siguen funcionando igual en la misma demo.
