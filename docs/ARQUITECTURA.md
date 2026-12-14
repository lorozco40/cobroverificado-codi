# Arquitectura

## Vista general

```mermaid
flowchart LR
  subgraph Clientes
    C1[Comprador en Telegram]
    C2[Comprador en la web]
    V[Comercio en Telegram / panel web]
  end
  subgraph CobraYa["CobraYa (Node.js, un proceso)"]
    BOT[bot.js<br/>grammY]
    WEB[app.js<br/>Express + vistas]
    ORD[orders.js<br/>pedidos y conciliación]
    MER[merchants.js<br/>comercios y catálogo]
    AI[ai.js<br/>LLM o reglas]
    WH[webhooks.js<br/>firma + idempotencia]
    DB[(SQLite)]
    BUS((bus de eventos))
  end
  PEY[API de Pey<br/>CoDi / Banxico]
  BANK[App bancaria del comprador]
  LLM[Anthropic / OpenAI<br/>opcional]

  C1 <--> BOT
  C2 <--> WEB
  V <--> BOT
  V <--> WEB
  BOT --> AI --> LLM
  BOT --> ORD
  WEB --> ORD
  ORD --> PEY
  MER --> PEY
  PEY -- QR / push --> BANK
  PEY -- webhook firmado --> WH --> ORD --> BUS --> BOT
  ORD --- DB
  MER --- DB
```

## Flujo de pago (bot)

```mermaid
sequenceDiagram
  participant Cl as Comprador
  participant Bot as Bot CobraYa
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
| Respaldo de conciliación | `GET /transaction/codi/qr/{id}` | Por si un webhook no llega (pendiente de usar) |
| Webhooks | `codi.qr.payment_received`, `codi.pn.payment_received`, `payment_link.status_updated`, cuenta bancaria actualizada | Firmados con Standard Webhooks; `webhook-id` sirve para deduplicar |

Autenticación: `Authorization: Bearer <PEY_API_KEY>`. Base: `https://api.pey.mx` (no hay sandbox).

**Supuestos a confirmar con Pey** (la documentación pública no los detalla):

- El payload exacto del webhook de "cuenta bancaria actualizada". El código espera `bankAccountId` y `codiStatus`.
- Si la `metadata` que mandamos al crear el QR regresa como `metadata.externalMetadata` en el webhook. El código busca en ambas y, como respaldo, por id del QR y por `numRef` + cuenta.
- Que una sola API key pueda registrar y cobrar a nombre de varias cuentas (`bankAccountId`). Así lo sugiere la API, pero hay que confirmar los términos comerciales para un modelo de plataforma.

## Modelo de datos

```mermaid
erDiagram
  merchants ||--o{ products : tiene
  merchants ||--o{ orders : cobra
  merchants {
    int id
    text slug
    text name
    text clabe
    text bank_account_id
    text codi_status
    text telegram_chat_id
    text panel_token
  }
  products {
    int id
    int merchant_id
    text name
    real price
    int active
  }
  orders {
    int id
    text code
    int merchant_id
    text items_json
    real total
    text method "QR | PN"
    text channel "web | telegram | mostrador"
    text status "PENDING | PAID | FAILED"
    text pey_id
    text num_ref
    text transaction_id
  }
  webhook_events {
    text webhook_id
    text type
    text payload
    text result
  }
  chat_state {
    text chat_id
    text state
  }
```

## Decisiones de seguridad

- **Precios siempre desde la BD**: el cliente manda `productId` y cantidad; el total se calcula en el servidor.
- **Firma de webhooks** (Standard Webhooks) con el secreto de Pey; sin secreto solo se aceptan eventos en modo demo.
- **Idempotencia** por `webhook-id`, y un pedido pagado no se vuelve a notificar aunque llegue un reintento con otro id.
- **Sin custodia de fondos**: cada cobro va a la CLABE del comercio (`bankAccountId`).
- **Panel por token secreto** (18 bytes aleatorios) en la URL. Suficiente para el hackatón; en producción iría login con OTP por Telegram o WhatsApp.
- **Códigos de pedido aleatorios** en las URLs públicas, para que no se puedan enumerar.
- **Validación** de CLABE (dígito verificador), celular (10 dígitos), montos (> 0 y ≤ $1,000,000) y concepto (≤ 40 caracteres).

## Por qué este stack

- **Un solo proceso Node** (HTTP + bot + bus de eventos): cero infraestructura extra para la demo.
- **`node:sqlite`**: base de datos embebida sin compilar dependencias nativas. Se puede migrar a Postgres si crece.
- **HTML renderizado en servidor**: sin build de frontend, carga rápido en celulares de gama baja.
- **IA intercambiable**: Anthropic, OpenAI o reglas locales; la demo no depende de una llave.
