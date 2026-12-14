# Arquitectura

## Vista general

```mermaid
flowchart LR
  subgraph Usuarios
    C1[Cliente en WhatsApp]
    C2[Cliente en la web / link de pago]
    V[Comercio en WhatsApp / panel web]
  end
  subgraph CobroVerificado["CobroVerificado (Node.js, un proceso)"]
    WA[channels/whatsapp.js<br/>Cloud API]
    TG[channels/telegram.js<br/>opcional]
    ENG[engine.js<br/>conversación]
    WEB[app.js<br/>Express + vistas]
    ORD[orders.js · paymentLinks.js<br/>cobros y conciliación]
    MER[merchants.js<br/>comercios y catálogo]
    AI[ai.js<br/>LLM o reglas]
    WH[webhooks.js<br/>firma + idempotencia]
    DB[(SQLite)]
    BUS((bus de eventos))
  end
  META[Meta<br/>WhatsApp Cloud API]
  PEY[API de Pey<br/>CoDi / Banxico]
  BANK[App bancaria del cliente]

  C1 <--> META <--> WA --> ENG
  TG --> ENG
  V <--> META
  C2 <--> WEB
  ENG --> AI
  ENG --> ORD
  WEB --> ORD
  ORD --> PEY
  MER --> PEY
  PEY -- QR / push --> BANK
  PEY -- webhook firmado --> WH --> ORD --> BUS --> ENG
  ORD --- DB
  MER --- DB
```

El motor de conversación (`engine.js`) no sabe de qué canal viene el mensaje: recibe eventos `{chatId: 'wa:…'|'tg:…', type, text, buttonId}` y responde con `{text, buttons, image}`. Cada adaptador traduce al formato de su plataforma. Agregar otro canal (Messenger, Instagram) es escribir otro adaptador.

## Flujo principal: boletos de evento

```mermaid
sequenceDiagram
  participant A as Asistente
  participant C as CobroVerificado
  participant P as Pey / CoDi
  participant D as Puerta
  A->>C: Compra 1 boleto (nombre)
  C->>C: Verifica cupo y aparta el lugar (pedido PENDING)
  C->>P: POST /codi/qr (monto, concepto, metadata.orderCode)
  P-->>C: { id, qrString, qrImage }
  C-->>A: QR CoDi · "tu boleto se emite al confirmarse el pago"
  A->>P: Paga desde su app bancaria
  P->>C: webhook codi.qr.payment_received (firmado)
  C->>C: Verifica firma · registra pago único · PAGADO · emite boleto(s) con token
  C-->>A: Página cambia sola: boleto con QR
  D->>C: Escanea QR → POST /api/puerta/:door/checkin
  C-->>D: ✅ PASA (VALID→USED) · después ⚠️ YA SE USÓ
```

- **Cupo:** vendidos (boletos emitidos) + apartados (cobros pendientes vigentes) ≤ cupo. Al vencer un cobro, el lugar se libera solo.
- **Emisión idempotente:** `onOrderPaid` emite los boletos una sola vez aunque Pey reintente el webhook; un pago parcial no emite nada.
- **Puerta:** link secreto por evento; `UPDATE … WHERE status = 'VALID'` garantiza una sola entrada aunque dos lectores escaneen a la vez.

## Flujo de pago (bot)

```mermaid
sequenceDiagram
  participant Cl as Cliente (WhatsApp)
  participant Bot as CobroVerificado
  participant Pey as Pey / CoDi
  participant Co as Comercio
  Cl->>Bot: "quiero 3 de pastor y una horchata"
  Bot->>Bot: IA → items · precios desde la BD
  Bot-->>Cl: Resumen $95 · [QR] [Cobro a mi celular]
  Cl->>Bot: QR
  Bot->>Pey: POST /codi/qr (amount, concept, numRef, bankAccountId del comercio, metadata.orderCode)
  Pey-->>Bot: { id, qrString, qrImage }
  Bot-->>Cl: Foto del QR
  Cl->>Pey: Paga desde la app de su banco
  Pey->>Bot: webhook codi.qr.payment_received
  Bot->>Bot: verifica firma, deduplica por webhook-id, marca PAGADO
  Bot-->>Cl: ✅ Pago recibido
  Bot-->>Co: 💰 Venta cobrada $95
```

## Integración con Pey

| Uso | Endpoint | Notas |
|---|---|---|
| Registrar CLABE del comercio | `POST /bank-account` | `alias`, `name`, `clabe`, `entity` (PERSON/BUSINESS), `taxId` opcional. Queda `PENDING` hasta que Banxico la active |
| Consultar activación | `GET /bank-account/{id}` | `codiStatus`: PENDING, PROCESSING, ACTIVE, ERROR |
| Cobro con QR | `POST /codi/qr` | `amount`, `concept` (≤40), `expiration` (≥360 s), `numRef` (1–7 dígitos), `generateImage`, `bankAccountId`, `metadata` |
| Cobro push al celular | `POST /codi/pn` | `amount` (≤ $1,000,000), `phoneNumber` (10 dígitos), resto igual |
| Respaldo de conciliación | `GET /transaction/codi/qr/{id}` | Botón "Ya pagué": consulta los pagos del QR si el webhook no llegó |
| Webhooks | `codi.qr.payment_received`, `codi.pn.payment_received`, `payment_link.status_updated`, cuenta bancaria actualizada | Firmados con Standard Webhooks; `webhook-id` sirve para deduplicar. **Pey no documenta eventos de rechazo**: los manejamos de forma defensiva (ver README) y por expiración |

Autenticación: `Authorization: Bearer <PEY_API_KEY>`. Base: `https://api.pey.mx` (no hay sandbox).

**Cómo se valida sin sandbox:** pruebas automáticas con el payload documentado, modo demo que genera el mismo evento y `npm run pey:probe`, que hace llamadas reales con un QR de $0.01 e imprime las respuestas crudas para comparar con estos supuestos.

**Supuestos a confirmar con Pey** (la documentación pública no los detalla):

- El payload exacto del webhook de "cuenta bancaria actualizada". El código espera `bankAccountId` y `codiStatus`.
- Si la `metadata` que mandamos al crear el QR regresa como `metadata.externalMetadata` en el webhook. El código busca en ambas y, como respaldo, por id del QR y por `numRef` + cuenta.
- Que una sola API key pueda registrar y cobrar a nombre de varias cuentas (`bankAccountId`). Así lo sugiere la API, pero hay que confirmar los términos comerciales para un modelo de plataforma.

## WhatsApp Cloud API

| Pieza | Implementación |
|---|---|
| Verificación del webhook | `GET /webhooks/whatsapp` responde `hub.challenge` si `hub.verify_token` coincide |
| Autenticidad | `X-Hub-Signature-256` = HMAC-SHA256 del cuerpo crudo con el App Secret; si no coincide → 401 |
| Reintentos de Meta | Se responde 200 de inmediato y se deduplica por id de mensaje (`webhook_events`) |
| Botones | Mensajes interactivos de respuesta: máximo 3, título ≤ 20 caracteres |
| QR | Se sube la imagen a `/{phone-number-id}/media` y se envía por id |
| Cobro push | En WhatsApp ya conocemos el celular del cliente: el cobro CoDi va a ese número (con opción "otro número") |
| Ventana de 24 h | Responder al cliente es gratis dentro de la ventana; para avisar al comercio fuera de ella se usan plantillas aprobadas (opcionales) |

## Links de pago

Un link (`/l/:code`) tiene concepto y monto fijos. Cada visita crea un cobro nuevo (`kind = CHARGE`, `link_id`) con el nombre del pagador en el concepto, así el comercio sabe quién pagó cada anticipo o boleto. El panel muestra cuántos pagos y cuánto se ha cobrado por link.

## Estados de un pedido

```mermaid
stateDiagram-v2
  [*] --> PENDING: se crea el cobro CoDi
  PENDING --> PARTIAL: pago menor al total
  PARTIAL --> PAID: se completa el monto
  PENDING --> PAID: pago completo
  PENDING --> EXPIRED: vence sin pago (10 min)
  EXPIRED --> PAID: llega un pago tardío (el banco ya lo aceptó)
  PAID --> PAID: pago extra → alerta al comercio para devolver
  PENDING --> FAILED: Pey rechaza el cobro o llega un evento de rechazo
```

Entrega (solo pedidos pagados, solo avanza): `NEW → PREPARING → READY → DELIVERED`, con aviso al cliente en cada paso.

El **QR de mostrador** (`kind = STATIC`) es de monto abierto y no vence: cada pago se registra como una venta independiente en `payments`.

## Modelo de datos

```mermaid
erDiagram
  merchants ||--o{ products : tiene
  merchants ||--o{ orders : cobra
  orders ||--o{ payments : recibe
  merchants ||--o{ sessions : abre
  merchants ||--o{ login_codes : solicita
  merchants ||--o{ reports : recibe
  merchants {
    int id
    text slug
    text clabe_enc "AES-256-GCM"
    text clabe_last4
    text bank_account_id
    text codi_status
    int verified
    int suspended
    int is_open
  }
  orders {
    int id
    text code
    text kind "ORDER | CHARGE | STATIC"
    real total
    real amount_paid
    text status "PENDING | PARTIAL | PAID | EXPIRED | FAILED"
    text fulfillment "NEW | PREPARING | READY | DELIVERED"
    text customer_phone_enc
    text customer_key "HMAC"
  }
  payments {
    text transaction_id "único"
    real amount
    int extra
  }
  sessions {
    text id_hash "HMAC"
    text csrf
  }
  login_codes {
    text code_hash
    text purpose "OTP | MAGIC | LINK_TELEGRAM"
    int attempts
  }
```

## Decisiones de seguridad

Resumen; el detalle con el modelo de amenazas está en [SEGURIDAD.md](SEGURIDAD.md).

- Precios siempre desde la BD; la IA solo elige productos que existen.
- Webhooks firmados e idempotentes (por `webhook-id` y por `transactionId`).
- PAGADO solo si se cubre el total; parciales y pagos extra detectados.
- Sin custodia de fondos: cada cobro va a la CLABE del comercio (`bankAccountId`).
- Panel con códigos de un solo uso por Telegram, cookie `HttpOnly` y CSRF.
- CLABE y teléfonos cifrados; límites antifraude para tiendas nuevas; reportes y suspensión.
- CSP estricta sin scripts en línea y límites de uso por IP, chat y teléfono.

## Por qué este stack

- **Un solo proceso Node** (HTTP + bot + bus de eventos): cero infraestructura extra para la demo.
- **`node:sqlite`**: base de datos embebida sin compilar dependencias nativas. Se puede migrar a Postgres si crece.
- **HTML renderizado en servidor** con JS mínimo en `/public`: sin build de frontend, carga rápido en celulares de gama baja y permite una CSP estricta.
- **IA intercambiable**: Anthropic, OpenAI o reglas locales; la demo no depende de una llave.
