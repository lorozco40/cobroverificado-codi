# CobraYa 💸

**Cobros CoDi para pequeños negocios, sin terminal, sin comisión de tarjeta y sin saber programar.**

El comercio se da de alta platicando con un bot de Telegram (o en la web): da su CLABE, escribe o fotografía su menú y la IA arma el catálogo. En un minuto tiene:

- 🛒 **Tienda web** con link para compartir y checkout CoDi (QR o cobro directo al celular).
- 🤖 **Bot vendedor**: sus clientes piden en lenguaje natural (_"quiero 3 de pastor y una horchata"_), el bot arma el pedido, cobra con CoDi y avisa al comercio cuando entra el dinero.
- 🧾 **QR de mostrador** y panel de ventas.

El dinero llega **directo a la CLABE del comercio** vía CoDi (Banxico). CobraYa nunca toca los fondos.

Construido para hackatón sobre la [API de Pey](https://docs.pey.mx).

| Tienda | Pago con QR | Pago confirmado |
|---|---|---|
| ![Tienda](docs/img/tienda.png) | ![Pago](docs/img/pago-qr.png) | ![Pagado](docs/img/pagado.png) |

> 📄 Documentación: [Idea y pitch](docs/IDEA.md) · [Arquitectura](docs/ARQUITECTURA.md) · [Plan de 20 h](docs/PLAN-20H.md) · [Guion de demo](docs/DEMO.md) · [Bitácora](docs/BITACORA.md)

---

## Arranque rápido (modo demo, sin llaves)

Requiere Node.js 22.13 o superior (usa `node:sqlite`, sin dependencias nativas).

```bash
npm install
npm run seed     # crea "Tacos Don Luis" con productos de ejemplo e imprime sus links
npm start        # http://localhost:3000
```

Sin `PEY_API_KEY` la app corre en **modo demo**: genera QR simulados y muestra un botón **"Simular pago"** que dispara el mismo evento que mandaría el webhook de Pey. Así puedes presentar el flujo completo sin mover dinero.

![Panel del comercio](docs/img/panel.png)

## Modo real

1. Copia `.env.example` a `.env`.
2. **Pey**: crea tu perfil en [portal.pey.mx](https://portal.pey.mx). En *Desarrollador* crea una API key y ponla en `PEY_API_KEY`. En el engrane de la key crea el webhook apuntando a `BASE_URL/webhooks/pey` y pon el secreto en `PEY_WEBHOOK_SECRET`.
3. **URL pública**: Pey necesita alcanzar tu webhook. En local usa `cloudflared tunnel --url http://localhost:3000` o `ngrok http 3000` y pon esa URL en `BASE_URL`.
4. **Telegram**: crea el bot con [@BotFather](https://t.me/BotFather) (`/newbot`) y pon el token en `TELEGRAM_BOT_TOKEN`.
5. **IA (opcional)**: `ANTHROPIC_API_KEY` u `OPENAI_API_KEY` habilitan la lectura de fotos de menú y pedidos más flexibles. Sin llave funciona un parser de reglas en español.

> Pey no tiene sandbox: prueba con montos de $1. Su CLABE de prueba `012180015826225713` se activa al instante (esos pagos no se devuelven). Una CLABE real tarda unos 5 días hábiles en activarse con Banxico.

## Cómo se usa

| Quién | Dónde | Qué hace |
|---|---|---|
| Comercio | Bot: `/start` → "Tengo un negocio" | Alta guiada: nombre, titular, CLABE, catálogo (texto o foto) |
| Comercio | Bot: `/cobrar 150 Mesa 3` | QR de cobro rápido |
| Comercio | Bot: `/ventas`, `/catalogo`, `/agregar`, `/link` | Operación diaria |
| Comercio | Web: `/alta`, `/panel/<token>` | Alta, catálogo, cobro rápido, ventas |
| Cliente | Bot: `t.me/<bot>?start=t_<tienda>` | Pide en lenguaje natural y paga con QR o push CoDi |
| Cliente | Web: `/t/<tienda>` | Carrito y checkout CoDi |

## API y rutas

| Método | Ruta | Uso |
|---|---|---|
| GET | `/t/:slug` | Tienda pública |
| POST | `/api/orders` | `{ slug, items:[{productId, qty}], method:"QR"\|"PN", phone? }` → crea pedido y cobro CoDi |
| GET | `/api/orders/:code` | Estado del pedido (la página de pago lo consulta cada 2.5 s) |
| GET | `/p/:code` | Página de pago con QR |
| POST | `/webhooks/pey` | Receptor de webhooks de Pey (Standard Webhooks) |
| GET/POST | `/alta` | Alta de comercio |
| GET/POST | `/panel/:token/...` | Panel del comercio |
| POST | `/dev/simulate-payment/:code` | Solo en modo demo |
| GET | `/health` | Salud |

## Estructura

```
src/
  server.js     arranque (HTTP + bot)
  app.js        rutas Express
  bot.js        bot de Telegram (alta, catálogo, pedidos, cobro, avisos)
  pey.js        cliente de la API de Pey (con modo demo)
  orders.js     pedidos, cobros CoDi y conciliación
  merchants.js  comercios, cuentas CoDi y productos
  webhooks.js   verificación de firma e idempotencia
  ai.js         catálogo y pedidos con LLM + parser de reglas
  views.js      HTML renderizado en servidor
  db.js         SQLite (node:sqlite)
test/           pruebas (node --test): flujo de pago, webhooks, parsers y conversación del bot
docs/           idea, arquitectura, plan, demo y bitácora
```

## Pruebas

```bash
npm test
```

Cubren: validación de CLABE, parser de catálogo y pedidos, flujo alta → pedido → webhook → pagado, idempotencia, firma de webhooks y una conversación completa del bot (comercio y comprador) sin red.

## Despliegue rápido (droplet)

```bash
git clone <este repo> && cd cobraya && npm ci --omit=dev
cp .env.example .env   # llena llaves y BASE_URL con tu dominio HTTPS
npx pm2 start src/server.js --name cobraya --node-args="--no-warnings"
```

O con Docker: `docker build -t cobraya . && docker run -p 3000:3000 --env-file .env -v $PWD/data:/app/data cobraya`

---

Autor: Luis Alberto Orozco Arias · Licencia MIT
