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
| Respaldo de conciliación | `GET /transaction/codi/qr/{id}` | Botón "Ya pagué": consulta los pagos del QR si el webhook no llegó |
| Webhooks | `codi.qr.payment_received`, `codi.pn.payment_received`, `payment_link.status_updated`, cuenta bancaria actualizada | Firmados con Standard Webhooks; `webhook-id` sirve para deduplicar |

Autenticación: `Authorization: Bearer <PEY_API_KEY>`. Base: `https://api.pey.mx` (no hay sandbox).

**Supuestos a confirmar con Pey** (la documentación pública no los detalla):

- El payload exacto del webhook de "cuenta bancaria actualizada". El código espera `bankAccountId` y `codiStatus`.
- Si la `metadata` que mandamos al crear el QR regresa como `metadata.externalMetadata` en el webhook. El código busca en ambas y, como respaldo, por id del QR y por `numRef` + cuenta.
- Que una sola API key pueda registrar y cobrar a nombre de varias cuentas (`bankAccountId`). Así lo sugiere la API, pero hay que confirmar los términos comerciales para un modelo de plataforma.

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
  PENDING --> FAILED: Pey rechaza el cobro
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
