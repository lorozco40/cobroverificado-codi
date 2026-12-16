# Bitácora de decisiones

## 2026-12-13 · Arranque

**Contexto.** Hackatón: solo proyectos personales o nuevos. Idea elegida: plataforma tipo Mercado Pago que integre CoDi para pequeños negocios sin desarrollador, con un bot de ventas.

**Decisiones**

1. **Alcance = tienda con links (opción 1) + bot vendedor (opción 2).** La tienda sola se parece a lo que ya hacen Pey y Mercado Pago; el bot es lo que se ve en la demo y lo que resuelve "no sé usar la IA".
2. **Telegram antes que WhatsApp.** La API oficial de WhatsApp tarda en aprobarse y las librerías no oficiales pueden bloquear el número en plena demo. El motor de conversación queda separado para portarlo después.
3. **Solo CoDi, sin tarjeta.** En los links de pago con Stripe el dinero parece llegar a la cuenta de la API key (la nuestra), y eso implicaría custodiar fondos de terceros. Con CoDi cada cobro va a la CLABE del comercio vía `bankAccountId`.
4. **Una API key, muchas cuentas.** `POST /bank-account` permite registrar la CLABE de cada comercio y cobrar a su nombre. Como Pey permite un solo webhook por key, ruteamos cada evento con `metadata.orderCode`, con respaldo por id de QR y por `numRef` + cuenta.
5. **Modo demo integrado.** Pey no tiene sandbox; sin API key la app simula los cobros y el webhook. La demo no depende de la red ni de dinero real.
6. **IA opcional.** El LLM (Anthropic u OpenAI) lee fotos de menú y entiende pedidos flexibles; sin llave, un parser de reglas en español cubre los casos de la demo.
7. **Stack mínimo.** Node 22 con `node:sqlite`, Express, grammY, HTML renderizado en servidor. Un solo proceso.

**Hecho**

- Núcleo, webhooks, tienda web, panel, bot completo y 9 pruebas pasando.
- Documentación inicial: README, idea, arquitectura, plan de 20 h, guion de demo.

**Pendiente**

- Conectar API key real, webhook con túnel y pago real de $1 (ver `PLAN-20H.md`, bloque 8).
- Confirmar con Pey los supuestos listados en `ARQUITECTURA.md`.

## 2026-12-13 · Robustecer: experiencia, negocio y seguridad

**Hallazgos de la revisión**

- Un pago menor al total marcaba el pedido como pagado (solo advertía). **Corregido.**
- Un QR CoDi se puede pagar varias veces mientras no vence: riesgo de doble cobro al cliente.
- El panel se abría con un token permanente en la URL (se filtra en historial y capturas).
- Cualquiera podía mandar cobros push al celular de un tercero o saturar la API.
- CLABE y teléfonos en texto plano.

**Decisiones**

1. **Tabla `payments`** con `transaction_id` único: cada pago se registra una vez; estados PARCIAL y PAGADO según lo acumulado; "pago extra" con alerta al comercio.
2. **Vigencia corta (10 min) y expiración automática**; un pago tardío se registra igual porque el banco ya lo aceptó.
3. **QR de mostrador** de monto abierto y sin vencimiento, con cada pago como venta independiente.
4. **Acceso sin tokens en URL**: código de 6 dígitos por Telegram o link mágico de un solo uso; cookie `HttpOnly` + CSRF.
5. **CSP estricta**: se movió todo el JS a `/public` para prohibir scripts en línea.
6. **Antifraude**: nombres reservados, topes para tiendas no verificadas, reportes con suspensión automática, verificación manual.
7. **Cifrado AES-256-GCM** de CLABE y teléfonos; HMAC para límites sin guardar datos en claro.
8. **UX**: confirmar el catálogo antes de publicarlo, corregir precios platicando, estados de entrega con aviso al cliente, abrir/cerrar, temporizador, botón "Ya pagué", guía de CoDi, comprobante.
9. **Caso de negocio**: nicho de entrada (comida para llevar por chat), piloto de 3–5 comercios con métricas y preguntas regulatorias para Pey.

**Hecho**: 21 pruebas pasando; `docs/SEGURIDAD.md` y `docs/CASO-NEGOCIO.md`.

**Pendiente**: conexión real con Pey, piloto y los puntos de "Lo que falta para producción" en `SEGURIDAD.md`.

## 2026-12-14 · WhatsApp, links de pago y alineación con la premisa

**Contexto.** En México casi no se usa Telegram para vender: el canal real es WhatsApp. La premisa del hackatón: "arranca con un solo cobro, algo que hoy se paga por transferencia y alguien confirma a mano". Entrega: 15 de diciembre 23:59 en pey.build.

**Decisiones**

1. **Motor de conversación independiente del canal** (`engine.js`) con adaptadores para WhatsApp Cloud API (principal) y Telegram (opcional). Comandos en palabras simples, sin "/".
2. **WhatsApp**: webhook con firma `X-Hub-Signature-256`, deduplicación por id, botones de máximo 3 y 20 caracteres, QR subido como media, cobro push al mismo número del cliente y plantillas opcionales para la ventana de 24 h.
3. **Links de pago reutilizables**: el caso "un solo cobro" (anticipos, reservas, boletos), con el nombre de quien pagó.
4. **Rechazos**: Pey solo documenta eventos de pago recibido. Manejamos de forma defensiva cualquier evento de rechazo, cancelación o vencimiento, y el resto por expiración y el botón "Ya pagué".
5. **Prueba real** con `npm run pey:probe` (QR de $0.01 y CLABE de prueba), porque Pey no tiene sandbox.
6. **Justificación y competencia** documentadas con datos en `JUSTIFICACION.md`.
7. **Fuera de alcance para la entrega**: API v1 para desarrolladores y webhooks salientes (roadmap). Bounties de Shopify y WordPress descartados porque exigen AWS CDK, Lambda en Python y DynamoDB.

**Hecho**: 32 pruebas pasando.

**Pendiente**: conectar Pey y WhatsApp reales, desplegar, grabar video y registrar en pey.build.

## 2026-12-14 · Segunda premisa: el cobro de principio a fin

**Premisa:** API key con la cuenta que recibe los pagos → cobro CoDi con la API → responder al webhook de pago recibido. Entrega: una demo que pueda abrir el jurado y un video de hasta 3 minutos.

**Decisiones**

1. **Página `/demo` para el jurado** con tienda, link de anticipo y panel en **solo lectura** (sesiones `read_only`: se permite cobrar y mover pedidos, no modificar la tienda).
2. **Registro en vivo de webhooks de Pey en el panel**: cada evento se guarda con su comercio y pedido; el panel lo consulta cada 3 s y se actualiza al llegar un pago. Es la prueba visual del paso 3 para el video.
3. **Simulación acotada**: en modo real, "Simular webhook de pago" solo existe para la tienda demo (`DEMO_SIMULATION=1`) y pasa por el mismo `handleEvent` que el webhook firmado.
4. **Tienda demo con la cuenta de la API key** (`seed -- --cuenta-de-la-llave`): sin `bankAccountId`, el pago de $1 del video llega a la cuenta vinculada en el portal.
5. **Cambio del SPEI del 14 de diciembre** (celular, cuatro pasos, pantalla de verificación): la página de pago muestra beneficiario, referencia y concepto para verificar; la justificación se actualizó.
6. **Despliegue reproducible**: `deploy/setup-droplet.sh` con Node 22, Caddy (HTTPS automático) y systemd endurecido.

**Hecho**: 33 pruebas; `PUESTA-EN-MARCHA.md` y `VIDEO.md`.

**Pendiente (Luis)**: API key real, `pey:probe`, desplegar, grabar el video y entregar en pey.build. Git al final.

## 2026-12-14 · Enfoque final: boletos de evento

**Decisión.** Probar WhatsApp exige configurar Meta (app, número, webhook, destinatarios) y no alcanza el tiempo antes de la entrega. Elegimos como caso principal **"la entrada a un evento se habilita al recibir el pago"**, que se prueba solo con web y la API de Pey. WhatsApp queda implementado, con pruebas automáticas, pero sin probar con Meta.

**Implementado**

- Eventos con precio y cupo; compra con cobro CoDi; lugares apartados mientras el cobro está pendiente.
- Emisión de boletos con QR **solo** cuando el webhook confirma el pago (idempotente; los parciales no emiten).
- Escáner de puerta con cámara (BarcodeDetector) o código pegado; validación de un solo uso resistente a lecturas simultáneas.
- Panel del organizador con vendidos, apartados y entradas; `/demo` y guion del video centrados en el evento.

**Hecho**: 38 pruebas.

## 2026-12-14 · Eje del proyecto: adiós al depósito fantasma

**Por qué.** Los datos muestran que la transferencia domina donde la venta se cierra por chat o redes (54 % de compradores por redes en México prefiere transferencia) y casi no se usa en el mostrador (4.4 % en compras de hasta $500) ni en grandes tiendas (3 % en el Buen Fin). En ese canal opera el fraude del "depósito fantasma" con comprobantes falsos, documentado por la Policía Cibernética de la CDMX. Descartamos comedor, cafeterías, tienda departamental y casetas porque ahí casi no se paga por transferencia.

**Decisiones**

1. **Primer alcance manual**: el vendedor genera el cobro y lo comparte por WhatsApp (link `wa.me`), por Facebook o Messenger (Web Share API, o el diálogo de Facebook en escritorio) o con QR en persona. El bot de WhatsApp queda como fase 2.
2. **Pantalla del vendedor**: "⏳ Esperando pago: no entregues con una captura" → "✅ Pago verificado" con vibración y sonido, solo cuando llega el webhook.
3. **El comprador en celular no puede escanear su propia pantalla**: botón "Recibir cobro" que manda el mismo cobro con `POST /codi/pn` a su número, más la opción de descargar el QR.
4. Boletos, anticipos y tienda quedan como "el mismo principio en otras puertas".

**Hecho**: 39 pruebas; README, justificación, `/demo` y video reenfocados.

## 2026-12-14 · Protección al comprador

**Por qué.** El eje antifraude protege al vendedor; al comprador, una vez que paga, no le quedaba recurso. CoDi no tiene contracargos y custodiar el dinero en garantía exigiría una figura regulada.

**Decisiones**

1. **Código de entrega** de 4 dígitos generado al confirmarse el pago y visible solo para el primer dispositivo que abrió el cobro (cookie HttpOnly). El vendedor con sesión no lo reclama; si otro dispositivo ya lo reclamó, se avisa al comprador antes de pagar.
2. El vendedor captura el código al entregar (máx. 5 intentos); el comprador también puede confirmar "ya recibí".
3. **Reclamo** del comprador ligado al pago, con 15 días de plazo; cuenta como reporte y suspende tiendas nuevas al llegar a 3.
4. **Reputación visible antes de pagar** (ventas verificadas, entregas confirmadas, reclamos abiertos) y comprobante con evidencia para Profeco.
5. La custodia en garantía (escrow) con un socio regulado queda en el roadmap.

**Hecho**: 44 pruebas.

## Sesión: atacar las debilidades del eje antifraude

**Por qué.** Al analizar ventajas y desventajas quedaron cuatro debilidades: el comprador arriesga todo por adelantado, el cobro vencía en 10 minutos, mucha gente no conoce CoDi y el push al celular no está probado contra Pey real. La adopción depende de estabilidad, seguridad y bajo costo (referente: Mercado Pago).

**Decisiones**

1. **Anticipo + resto contra entrega:** el cobro del resto solo se genera con el anticipo verificado, es idempotente y lleva el código de entrega; el anticipo no lo lleva.
2. **Vigencia elegible** (10 min, 1 h por defecto en el modo vendedor, 24 h, 3 días); el push usa el tiempo que le queda al cobro.
3. **Guía CoDi de 30 segundos** unificada en la página de pago y botón para que otra persona pague.
4. **Respaldo si el push falla:** mensaje con QR descargable y compartir. `pey:probe --push` para probarlo con $0.01.

**Hecho**: 47 pruebas.

## Sesión: nuevo nombre, CobroVerificado

**Por qué.** El nombre anterior (CobraYa) no transmitía la propuesta de valor. El usuario quería algo de "pago seguro" que sonara bien y fuera comercial.

**Decisiones**

1. Se descartó **CobroSeguro**: ya existe en GitHub una plataforma Android de alertas de pago para pequeños negocios de Perú con ese nombre (dic-2026). Por el mismo choque se descartó **CobroSeguroMX**.
2. Se descartaron **PagoBlindado** (no es pegajoso; además Mercado Pago tiene una función llamada "Modo Blindado"), **CobroAvalado** ("aval" suena a deuda) y **CobrosMX** (genérico; suena a despacho de cobranza).
3. Se eligió **CobroVerificado**: no aparece en GitHub, tiendas de apps ni la web, y describe el momento clave del producto (la pantalla dice VERIFICADO solo con el pago real). Falta confirmar los dominios en un registrador.
4. Renombrado en código, pantallas, documentación, despliegue (`deploy/cobroverificado.service`, `/opt/cobroverificado`) y paquete. Repo sugerido: `cobroverificado-codi`.
5. La portada ya no presenta el bot de WhatsApp como funcional (es la fase 2).

**Hecho**: 47 pruebas.

## 2026-12-15 · Repo privado y demo publicada

**Decisiones**

1. Repo **privado** `lorozco40/cobroverificado-codi` en GitHub (se agregó `data/.secret` al `.gitignore`).
2. Despliegue en el droplet propio (TechConsultSolutions, 164.92.93.130). Ese servidor ya tiene nginx en 80/443 con otros sitios, así que **no se usó `setup-droplet.sh`** (instala Caddy): la app corre en Docker con Node 22 en `127.0.0.1:3200`, con un sitio nuevo de nginx y certificado de certbot. El código se sube con `git archive` por SSH, sin credenciales de GitHub en el servidor (`deploy/actualizar-droplet.sh`).
3. Sin dominio por ahora: `https://cobroverificado.164-92-93-130.sslip.io` (`/demo`). Datos en `/opt/cobroverificado/data`; `.env` con permisos 600.

**Hecho**: demo pública en modo demo (sin API key de Pey), `DEMO_PUBLIC=1`, `DEMO_SIMULATION=1`, tienda demo sembrada. Probado en navegador: cobro → simular webhook → ✅ PAGO VERIFICADO. Los demás sitios del droplet siguen respondiendo.

**Pendiente**: API key y webhook de Pey (`PEY_API_KEY`, `PEY_WEBHOOK_SECRET` en `/opt/cobroverificado/.env`, webhook a `/webhooks/pey`), pago real de $1, video y registro en pey.build.

---

_Agrega aquí una entrada por cada sesión de trabajo: qué se decidió, por qué y qué quedó pendiente._

## 2026-12-14 · Rediseño de experiencia de usuario
- Sistema visual "sello de verificación": tinta verde profundo `#0F2A22`, papel `#EEF3F0`; el verde `#12B76A` solo aparece cuando Pey confirma dinero. Tipografía Bricolage Grotesque (OFL, servida desde `/static/fonts`, sin CDN para respetar la CSP).
- Portada nueva: titular, teléfono animado (espera → sello verificado), comparativo hoy vs. con CobroVerificado, datos y pasos.
- Demo del jurado como recorrido guiado; formulario de cobro con monto grande y selector de modo; pantalla del vendedor con radar de espera, sello que "estampa" al pagar, línea de tiempo y captura del código de entrega.
- Página del comprador con jerarquía clara (a quién pagas, monto, QR, verificación del beneficiario, protección).
- Respeta `prefers-reduced-motion` y foco visible. 47 pruebas pasan; revisado en navegador (escritorio y celular).

## 2026-12-14 · Video de demostración en la portada
- Video de 67 s grabado con Playwright sobre las pantallas reales (modo demo), con subtítulos: problema de la captura falsa → cobro → compartir → pago del comprador → webhook → sello verificado → código de entrega → cierre.
- Insertado en la portada (`#video`) con imagen de portada; botón "Ver video de 1 minuto" en el hero. Fuente principal MP4 H.264 (2.1 MB, todos los navegadores) y WebM (6.4 MB) de respaldo.
- Grabador y guion en `deploy/video/`.

## 2026-12-14 · Preparar conexión real con Pey
- Leídas las reglas (v. 4-nov-2026) y la FAQ: la integración debe ser real y en producción (6.2–6.3); vale la CLABE de prueba de Pey. Lista de cumplimiento y textos de entrega en `docs/ENTREGA.md`.
- `deploy/conectar-pey.sh`: pide la API key y el secreto del webhook sin mostrarlos, los guarda solo en el `.env` del servidor, recrea el contenedor y corre la prueba de $0.01.
- La tienda demo del servidor tenía una cuenta simulada (`mock_ba_…`); el seed ahora la cambia por la cuenta vinculada a la API key cuando hay llave real, y el despliegue siembra con `--cuenta-de-la-llave`.
- Decisión: sin botón "Simular webhook de pago" en la demo pública con Pey real (regla 6.2: lo simulado no cumple). `DEMO_SIMULATION=0` en el `.env` del servidor y `conectar-pey.sh` lo fuerza. Mientras no haya llave, el modo demo sigue simulando.

## 2026-12-15 · Entrega en pey.build y video
- Proyecto registrado y **enviado** en pey.build (título, descripción, sitio, video provisional, instrucciones con enlace al código). GitHub en el perfil; repo público hasta el 21-dic (tarea programada para volverlo privado). `CLAUDE.md` fuera del repo.
- Beneficiario de la tienda demo = titular real de la CLABE de prueba de Pey (`DEMO_OWNER_NAME`), para no engañar al comprador.
- Video de entrega grabado sobre el sitio en vivo con Pey real: cobro CoDi real (`POST /codi/qr`), push al celular (`POST /codi/pn`, la notificación llegó). El pago no se pudo completar: la cuenta Santander del autor tiene un bloqueo y no hubo otra persona con CoDi. El cierre del video lo dice tal cual y explica la reacción al webhook sin fingirla. Grabadores en `deploy/video/` (parte 1, parte 2 con pago real, cierre).
