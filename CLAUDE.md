# CobroVerificado — contexto para Claude Code

Proyecto de Luis Alberto Orozco Arias (`lorozco40`) para el **Hackatón México de Pey** (pey.build).
**Fecha límite: 15-dic-2026, 23:59 hora CDMX** (registrar proyecto, vincular equipo, demo abrible por el jurado y video ≤ 3 min).

## Cómo trabajar aquí
- Responde siempre en **español, tuteando**. Respuestas cortas; lo esencial primero.
- Antes de decir que algo está listo: `npm test` debe pasar (hoy 47 pruebas) y, si tocas pantallas, revisarlas en el navegador.
- No presentes como funcional nada que no esté probado contra Pey real (el bot de WhatsApp es la fase 2).
- No uses nada de Assertive Business: solo proyectos personales o nuevos.
- Commits pequeños y descriptivos en español; registra cada sesión en `docs/BITACORA.md`.
- Nunca subas `.env`, `data/*.db*` ni `data/.secret`.

## Comandos
- `npm install` · `npm test` · `npm start` (modo simulado si no hay `PEY_API_KEY`)
- `npm run seed -- --cuenta-de-la-llave` (tienda demo `casa-don-luis`)
- `npm run pey:probe [-- --registrar | --cuenta <id> | --push <10 dígitos>]`
- Demo del jurado: `DEMO_PUBLIC=1 DEMO_SIMULATION=1`

## 1. Mission
- **Goal:** CobroVerificado, plataforma web (Node) que usa la API CoDi de Pey para que vendedores por redes (WhatsApp, Facebook, Marketplace) cobren y **entreguen solo cuando el webhook de Pey confirma el pago** ("Adiós al depósito fantasma"), con protección también para el comprador.
- **Done looks like:** proyecto registrado en pey.build con equipo vinculado, **demo que el jurado pueda abrir** y **video de hasta 3 minutos** con el flujo completo, antes de la fecha límite.
- **Contexto:** premisas del hackatón: (1) "Arranca con un solo cobro: algo que hoy se paga con una transferencia y alguien tiene que confirmar a mano". (2) "Haz funcionar el cobro de principio a fin: crear API key y vincular cuenta → generar cobro CoDi con la API → responder al webhook de pago recibido". Ganadores: 19-dic-2026.

## 2. About the user (as relevant to this work)
- Luis Alberto Orozco Arias, GitHub `lorozco40`. Director de TI y Seguridad de la Información; experiencia con ISO 27001 y controles antifraude bancarios. Desarrolla en Node/React.
- Escribe en español informal con muchos typos (dicta en el celular); interpretar la intención.

## 3. Style & communication
- **Language:** español siempre.
- **Tone:** directo, profesional, cálido; **tutear siempre (nunca "usted")**.
- **Reply length:** corto en móvil; lo esencial primero; detalle solo si lo pide.
- **Formatting:** listas cortas y negritas; tablas para comparar; sin relleno.
- **Working style:** construir y entregar funcionando (código + pruebas + docs + zip), no solo planear. Verificar en navegador sin cabeza. Decir con honestidad lo que no está probado.
- **Avoid:** prometer como funcional algo no probado contra Pey real; afirmar certificaciones o costos no confirmados.

## 4. Hard rules (word for word)
1. "no puedo usar assertive solo mis proyectos personales o uno nuevo" (no usar nada de Assertive Business).
2. "Dejemos git al final" (subir a GitHub solo al final).
3. "el primer alcance tendría que generar el qr y mandarlo por whatsapp o facebook manual, tal vez con opción o después integrarlo automatizado" (bot = fase 2).
4. "evitar las Transferencias fantasmas eso habría que anclarlo y ser el eje del proyecto y venderlo así".
5. Adopción: "si se garantiza estabilidad, seguridad y bajo costo esto se adoptará solo como mercado pago que sería nuestro referente".

## 5. Corrections log
| # | Claude did | The user wanted |
|---|---|---|
| 1 | Propuso integración con Assertive | Solo proyectos personales o nuevos |
| 2 | Canal Telegram | WhatsApp (en México casi no se usa Telegram) |
| 3 | WhatsApp como canal principal | No da tiempo de probarlo: otro caso implementable; compartir manual por WhatsApp/Facebook |
| 4 | Respuestas que no atendían sus preguntas (WhatsApp, webhooks, prueba, justificación) | Responder explícitamente cada pregunta |
| 5 | Casos sin base en datos | Elegir con estadísticas de hábitos de pago con transferencia en México |
| 6 | Boletos de evento como eje | Eje = depósito fantasma; eventos son un caso más |

## 6. Decisions
| Decision | Why |
|---|---|
| Nombre CobroVerificado; stack Node 22 (`node:sqlite`), Express 5, HTML en servidor con CSP estricta | Rápido, sin dependencias pesadas |
| Modo vendedor: cobro → compartir por WhatsApp/Facebook/Messenger → pantalla ESPERANDO → VERIFICADO por webhook | Premisa 1 y 2 |
| Protección al comprador: PIN de entrega de 4 dígitos, "Ya recibí", reclamo 15 días, reputación visible, comprobante para Profeco | CoDi no tiene contracargo; no custodiamos dinero |
| Anticipo + resto contra entrega; vigencia elegible 10 min / 1 h (default vendedor) / 24 h / 3 días | Atacar debilidades |
| Guía CoDi de 30 s, push al celular, descarga de QR, "pídele a alguien que lo pague" | Baja adopción de CoDi |
| WhatsApp bot = "Fase 2: implementado en código, pendiente de conectar con Meta" | Credibilidad ante el jurado |
| Pitch de costo: "sin porcentaje sobre tus ventas" (no "gratis para siempre") | Pey no publica cifras |

## 7. Changed / rejected
- Telegram → WhatsApp → compartir manual (tiempo de prueba)
- Boletos de evento como eje → caso secundario del mismo principio
- ❌ Bounties de Shopify/WordPress (exigen AWS CDK, Lambda Python, DynamoDB)
- ❌ Colas (comedor IKEA, universidad, Starbucks), estacionamiento, casetas, tienda departamental como eje (poco pago por transferencia)
- ❌ Escrow propio (requiere figura regulada) → roadmap con socio regulado

## 8. Data & facts (exact)
**Pey API:** base `https://api.pey.mx`, solo producción (sin sandbox; probar con $0.01). `Authorization: Bearer <API_KEY>`. CLABE de prueba `012180015826225713` (se activa al instante; pagos no se devuelven). CLABE real tarda ~5 días hábiles.
- `POST /codi/qr` (amount, concept ≤40, expiration ≥360 / 0 sin vencimiento, numRef 1–7 dígitos, generateImage, bankAccountId, metadata ≤50) → `{id, qrString, qrImage?}`
- `POST /codi/pn` (amount ≤1,000,000, phoneNumber 10 dígitos); `POST /bank-account`; `GET /bank-account/{id}` (codiStatus PENDING/PROCESSING/ACTIVE/ERROR); payment-link create/update/get; `GET /transaction/{id}`; `GET /transaction/codi/qr/{id}`
- Webhooks Standard Webhooks (webhook-id, webhook-timestamp, webhook-signature), uno por API key: `codi.qr.payment_received`, `codi.pn.payment_received`, `payment_link.status_updated`. **Pey no documenta eventos de rechazo.**

**Costo de Pey (pey.mx/api-codi):** plan gratuito para pequeños negocios sin cuota de alta ni comisión por transacción; planes de pago por uso del software, nunca porcentaje; sin cifras publicadas. Docs: plan Enterprise sin precio; campos `applicationFee` y `amountBreakdown.fee` sin tarifa documentada.

**Comparativo:** Mercado Pago link 3.49 % al instante / 3.19 % 7 días / 2.95 % 30 días + $4 + IVA → venta de $3,000 ≈ **$126**.

**Datos de justificación:** 54 % de compradores por redes prefiere transferencia (Reach Tools); Aurora Inbox 28 % transferencia + 15 % contra entrega en WhatsApp; Conekta 3.9 % online; Ipsos Buen Fin 3 %; ENIF 2024: 4.4 % (≤$500) y 7.6 % (>$500); 23.7 % de cuentahabientes usan transferencias (8.2 % en 2021); 94 % de SPEI ≤ ~$13,200; 75 % adultos hicieron un SPEI en 2025; CoDi ~17.8 M operaciones acumuladas a sep-2025; SPEI desde 14-dic-2026 (Circulares 9/2026 y 10/2026): 4 pasos, pantalla de verificación, envío por celular; WhatsApp ~92 % uso en México. Premio 1.er lugar $60k.

**Regulación (investigado):** nueva LFPDPPP publicada DOF 20-03-2025, vigente 21-03-2025, última reforma 14-11-2025; autoridad: Secretaría de Anticorrupción y Buen Gobierno (sustituye INAI). PCI DSS v4.0.1; SAQ A = comercio que no almacena/procesa/transmite datos de tarjeta (redirección a proveedor validado).

**Límites en código:** unverifiedMaxOrder 5000, unverifiedMaxDaily 20000, maxPendingPerCustomer 3, reportsToSuspend 3; push máx. 3 por teléfono cada 15 min; PIN máx. 5 intentos.

## 9. People, terms & names
- **People:** Luis (único integrante conocido; equipo por vincular en pey.build).
- **Terms:** "depósito fantasma" / "transferencia fantasma" = captura falsa de transferencia; "modo vendedor" = `/panel/vender`; tienda demo "Casa Don Luis" slug `casa-don-luis`; evento demo "Posada Tech CDMX" $1 cupo 50.
- **Nombre del producto:** CobroVerificado (antes CobraYa). Descartados: CobroSeguro y CobroSeguroMX (ya existe CobroSeguro en Perú, dic-2026), PagoBlindado (no pegajoso; Mercado Pago tiene un "Modo Blindado"), CobroAvalado ("aval" suena a deuda), CobrosMX (genérico). Falta verificar dominios.
- **Names in use:** repo por crear `lorozco40/cobroverificado-codi`; scripts `npm test`, `npm run seed -- --cuenta-de-la-llave`, `npm run pey:probe [-- --registrar | --cuenta <id> | --push <10 dígitos>]`, `npm run admin`; env `DEMO_PUBLIC=1`, `DEMO_SIMULATION=1`, `DEMO_STORE_SLUG`, `APP_SECRET`, `PEY_API_KEY`, `PEY_WEBHOOK_SECRET`; webhook en `/webhooks/pey`.

## 10. Work state
| Item | Status | Version / location | Notes |
|---|---|---|---|
| Código CobroVerificado | funcional, 47 pruebas pasan | `cobroverificado.zip` (git local; el commit del renombrado va después del 32c8cdb) | Ver estructura abajo |
| Multiempresa/cumplimiento | **WIP** | commit 32c8cdb | Ver detalle abajo |
| Docs | completas | `docs/` + `README.md` | Falta `docs/CUMPLIMIENTO.md` |
| GitHub | subido, **privado** | `lorozco40/cobroverificado-codi` | — |
| Despliegue | **en línea (modo demo)** | `https://cobroverificado.164-92-93-130.sslip.io/demo` · droplet TechConsultSolutions, Docker en 127.0.0.1:3200 + nginx/certbot, `/opt/cobroverificado` | Actualizar con `bash deploy/actualizar-droplet.sh`. No usar `setup-droplet.sh` ahí (Caddy choca con nginx) |
| Prueba real con Pey | no | `npm run pey:probe` | Requiere API key del usuario |
| Video | guion listo | `docs/VIDEO.md` | Grabar |

**Estructura:** `src/` (config, db, crypto, utils, pey, merchants, orders, webhooks, security, ai, engine, channels/whatsapp+telegram, links, paymentLinks, tickets, protection, audit, app, views, server, seed, admin, probe), `public/` (store, pay, panel, print, link, door, seller, sell .js), `test/` (core, engine, whatsapp, http, tickets, protection, anticipo), `docs/` (IDEA, CASO-NEGOCIO, SEGURIDAD, ARQUITECTURA, PLAN-20H, DEMO, VIDEO, PUESTA-EN-MARCHA, JUSTIFICACION, BITACORA, img/).

**WIP multiempresa (hecho en 32c8cdb):**
- `src/crypto.js`: `encrypt(plain, tenantId)` formato `v2:<tenantId>:iv:tag:data`, llave HKDF por comercio + AAD `tenant:<id>`; `decrypt(blob, expectedTenant)` rechaza otro comercio; v1 sigue funcionando.
- CLABE (`merchants.js`) y teléfonos (`orders.js`) ya se cifran con la llave del comercio.
- `orders.belongsToAccount(order, evt)`: un webhook cuyo `bankAccountId` no coincide con la cuenta del comercio del pedido se rechaza y emite `security.tenant_mismatch`.
- `src/audit.js`: tabla `audit_log` (sin FK, cadena SHA-256 prev_hash/hash, IP como HMAC), `audit()`, `verifyChain()`, `auditFor(merchantId)`, escucha eventos del bus. **Aún no se importa en `app.js`/`server.js`.**
- Auditoría de rutas: el panel ya valida `merchant_id` en todas las acciones.

## 11. Next steps
1. **Next action:** terminar multiempresa: importar `./audit.js` en `server.js`/`app.js`; auditar alta, inicio de sesión, cobro creado, exportación y baja; agregar `GET /panel/mis-datos` (exportar JSON del propio comercio, sin secretos) y `POST /panel/eliminar-cuenta` (confirmar escribiendo el slug; cascada); tarjeta "Seguridad y privacidad" en el panel con `auditFor`; comando `npm run admin -- bitacora-verificar`; pruebas (cifrado cruzado falla, pago a cuenta ajena se rechaza, cadena detecta alteración, export solo propio, baja borra todo).
2. Escribir `docs/CUMPLIMIENTO.md`: modelo multiempresa; mapeo a controles ISO/IEC 27001:2022 Anexo A (5.15, 5.34, 8.3, 8.5, 8.12, 8.13, 8.15, 8.16, 8.24, 8.25–8.28); PCI DSS v4.0.1 fuera de alcance (no tocamos datos de tarjeta; links con tarjeta los aloja Pey → SAQ A + AOC de Pey); LFPDPPP 2025 (aviso, ARCO); Ley Fintech/Banxico/PLD **requieren opinión legal**. Decir "alineado, no certificado".
3. Commit, zip, enviar.
4. Usuario: API key Pey + webhook; `pey:probe` (QR y `--push`) con $0.01; preguntar a Pey límites del plan gratuito, si una plataforma multi-cuenta califica y costo de links con tarjeta.
5. El usuario sube el código a GitHub y lo publica en su propio hosting contratado. Repo `cobroverificado-codi` → subir (add_repo con push) → desplegar → `DEMO_PUBLIC=1 DEMO_SIMULATION=1`, seed → pago real de $1 → grabar video → registrar en pey.build.

## 12. Open questions ⚠️
- ¿La baja de cuenta debe borrar de inmediato o conservar pagos por obligación fiscal/legal (p. ej., 5 años)? Candidatos: borrar todo / anonimizar y conservar pagos.
- ¿Equipo a vincular en pey.build? (no mencionado)

