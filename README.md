# CobraYa 💸

**Cobros CoDi para pequeños negocios, sin terminal, sin comisión de tarjeta y sin saber programar.**

El comercio se da de alta platicando con un bot de Telegram (o en la web): da su CLABE, escribe o fotografía su menú y la IA arma el catálogo. En un minuto tiene:

- 🛒 **Tienda web** con link para compartir y checkout CoDi (QR o cobro directo al celular).
- 🤖 **Bot vendedor**: sus clientes piden en lenguaje natural (_"quiero 3 de pastor y una horchata"_), el bot arma el pedido, cobra con CoDi y avisa al comercio cuando entra el dinero.
- 🧾 **QR de mostrador imprimible** (monto abierto, no vence) y panel de ventas con estados de entrega.
- 🔒 **Seguro por diseño**: webhooks firmados, pagos parciales y dobles detectados, acceso con códigos de un solo uso, datos cifrados y límites antifraude ([detalle](docs/SEGURIDAD.md)).

El dinero llega **directo a la CLABE del comercio** vía CoDi (Banxico). CobraYa nunca toca los fondos.

Construido para hackatón sobre la [API de Pey](https://docs.pey.mx).

| Tienda | Pago con QR | Pago confirmado |
|---|---|---|
| ![Tienda](docs/img/tienda.png) | ![Pago](docs/img/pago-qr.png) | ![Pagado](docs/img/pagado.png) |

> 📄 Documentación: [Idea y pitch](docs/IDEA.md) · [Caso de negocio](docs/CASO-NEGOCIO.md) · [Seguridad](docs/SEGURIDAD.md) · [Arquitectura](docs/ARQUITECTURA.md) · [Plan de 20 h](docs/PLAN-20H.md) · [Guion de demo](docs/DEMO.md) · [Bitácora](docs/BITACORA.md)

---

## Arranque rápido (modo demo, sin llaves)

Requiere Node.js 22.13 o superior (usa `node:sqlite`, sin dependencias nativas).

```bash
npm install
npm run seed     # crea "Tacos Don Luis" y te da un link de acceso a su panel (un solo uso, 10 min)
npm start        # http://localhost:3000
```

Sin `PEY_API_KEY` la app corre en **modo demo**: genera QR simulados y muestra un botón **"Simular pago"** que dispara el mismo evento que mandaría el webhook de Pey. Así puedes presentar el flujo completo sin mover dinero.

| Panel del comercio | Revisar catálogo antes de publicar | QR de mostrador |
|---|---|---|
| ![Panel](docs/img/panel.png) | ![Catálogo](docs/img/revisar-catalogo.png) | ![QR](docs/img/qr-mostrador.png) |

## Modo real

1. Copia `.env.example` a `.env`.
2. **Pey**: crea tu perfil en [portal.pey.mx](https://portal.pey.mx). En *Desarrollador* crea una API key y ponla en `PEY_API_KEY`. En el engrane de la key crea el webhook apuntando a `BASE_URL/webhooks/pey` y pon el secreto en `PEY_WEBHOOK_SECRET`.
3. **URL pública**: Pey necesita alcanzar tu webhook. En local usa `cloudflared tunnel --url http://localhost:3000` o `ngrok http 3000` y pon esa URL en `BASE_URL`.
4. **Telegram**: crea el bot con [@BotFather](https://t.me/BotFather) (`/newbot`) y pon el token en `TELEGRAM_BOT_TOKEN`.
5. **Seguridad**: define `APP_SECRET` (`openssl rand -base64 32`), `NODE_ENV=production` y, detrás de un proxy, `TRUST_PROXY=1`.
6. **IA (opcional)**: `ANTHROPIC_API_KEY` u `OPENAI_API_KEY` habilitan la lectura de fotos de menú y pedidos más flexibles. Sin llave funciona un parser de reglas en español.

> Pey no tiene sandbox: prueba con montos de $1. Su CLABE de prueba `012180015826225713` se activa al instante (esos pagos no se devuelven). Una CLABE real tarda unos 5 días hábiles en activarse con Banxico.

## Cómo se usa

| Quién | Dónde | Qué hace |
|---|---|---|
| Comercio | Bot: `/start` → "Tengo un negocio" | Alta guiada: nombre, titular, CLABE, catálogo (texto o foto) |
| Comercio | Bot: `/cobrar 150 Mesa 3`, `/qr` | Cobro rápido y QR de mostrador (monto abierto) |
| Comercio | Bot: `/pedidos` y botones | Preparando → Listo → Entregado (el cliente recibe aviso) |
| Comercio | Bot: `/precio gringa 65`, `/quitar`, `/abrir`, `/cerrar`, `/ventas` | Operación diaria |
| Comercio | Bot: `/panel` | Link de acceso de un solo uso al panel web |
| Comercio | Web: `/alta`, `/entrar`, `/panel` | Alta, acceso con código por Telegram, catálogo, ventas, QR imprimible |
| Cliente | Bot: `t.me/<bot>?start=t_<tienda>` | Pide en lenguaje natural y paga con QR o push CoDi |
| Cliente | Web: `/t/<tienda>` | Carrito y checkout CoDi |

## API y rutas

| Método | Ruta | Uso |
|---|---|---|
| GET | `/t/:slug` | Tienda pública |
| POST | `/api/orders` | `{ slug, items:[{productId, qty}], method:"QR"\|"PN", phone? }` → crea pedido y cobro CoDi |
| GET | `/api/orders/:code` | Estado del pedido (la página de pago lo consulta cada 2.5 s) |
| POST | `/api/orders/:code/verificar` | Botón "Ya pagué": consulta a Pey por si el webhook no llegó |
| GET/POST | `/entrar`, `/entrar/codigo`, `/entrar/m/:token` | Acceso al panel con código o link de un solo uso |
| GET/POST | `/t/:slug/reportar` | Reportar una tienda |
| GET | `/p/:code` | Página de pago con QR |
| POST | `/webhooks/pey` | Receptor de webhooks de Pey (Standard Webhooks) |
| GET/POST | `/alta` | Alta de comercio |
| GET/POST | `/panel/...` | Panel del comercio (sesión + CSRF) |
| POST | `/dev/simulate-payment/:code` | Solo en modo demo |
| GET | `/health` | Salud |

## Estructura

```
src/
  server.js     arranque (HTTP + bot)
  app.js        rutas Express
  bot.js        bot de Telegram (alta, catálogo, pedidos, cobro, entregas, avisos)
  security.js   headers, límites de uso, sesiones, CSRF, códigos de un solo uso
  crypto.js     cifrado AES-256-GCM de CLABE y teléfonos
  admin.js      verificar/reactivar tiendas, reportes, respaldos
  pey.js        cliente de la API de Pey (con modo demo)
  orders.js     pedidos, cobros CoDi, pagos parciales/extra, expiración y entregas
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

21 pruebas: pagos completos, parciales, dobles y de mostrador; expiración; idempotencia; firma de webhooks; límites antifraude; suspensión por reportes; cifrado; códigos de acceso; CSRF y headers de seguridad por HTTP; y una conversación completa del bot (comercio y comprador) sin red.

## Administración

```bash
npm run admin -- verificar <tienda>   # quita límites de tienda nueva
npm run admin -- reportes             # tiendas reportadas
npm run admin -- reactivar <tienda>   # quita suspensión
npm run admin -- respaldo             # respaldo de la BD
```

## Despliegue rápido (droplet)

```bash
git clone <este repo> && cd cobraya && npm ci --omit=dev
cp .env.example .env   # llena llaves, APP_SECRET, NODE_ENV=production y BASE_URL con tu dominio HTTPS
npx pm2 start src/server.js --name cobraya --node-args="--no-warnings"
```

O con Docker: `docker build -t cobraya . && docker run -p 3000:3000 --env-file .env -v $PWD/data:/app/data cobraya`

---

Autor: Luis Alberto Orozco Arias · Licencia MIT
