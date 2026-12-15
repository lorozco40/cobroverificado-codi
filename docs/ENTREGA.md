# Entrega en pey.build — textos listos y lista de cumplimiento

Basado en las Reglas del Hackatón México (versión del 4-nov-2026, hackatonmexico.com/reglas) y la FAQ de pey.build.
Cierre: **15-dic-2026, 23:59 hora CDMX** (postulación y entrega cierran juntas; sin entregas tardías).

## Lista de cumplimiento

| Regla | Qué pide | Estado |
|---|---|---|
| 6.2 Integración funcional | Generar al menos un cobro CoDi con la API y **reaccionar a su resultado** (webhook). "Simulada o solo prometida no cumple". | Con llave real la demo pública no permite simular (`DEMO_SIMULATION=0`). Código listo (`POST /codi/qr`, `POST /codi/pn`, webhook firmado). **Falta conectar la API key y probar con pago real.** |
| 6.3 Ambiente productivo | Funcionar en producción. | Se cumple con la API key de producción + CLABE de prueba de Pey (la FAQ lo permite). |
| 6.8 Nombre | Sin "pey" ni "CoDi" que parezca oficial. | "CobroVerificado": cumple. |
| 7.1 Concentración de pagos | Prohibido concentrar pagos de terceros en una cuenta propia; sí se permite la dispersión directa. | Cada comercio registra **su** CLABE (`POST /bank-account`) y el cobro va directo a ella. La tienda demo usa la cuenta de la API key. |
| 7.3(a) No engañar al pagador | Claro quién cobra, cuánto y por qué. | La pantalla de pago muestra beneficiario, monto y concepto, y pide verificarlos. |
| 8.6 Credenciales | Nunca en repositorio ni en el cliente. | La llave vive solo en `/opt/cobroverificado/.env` (600) del servidor; `deploy/conectar-pey.sh` la pide sin mostrarla. |
| 10.1.1 Descripción | ≤ 500 palabras, explícita sobre cómo usa la API. | Borrador abajo. |
| 10.1.2 Demo pública | Enlace sin invitación; si pide sesión, credenciales de prueba. | https://cobroverificado.164-92-93-130.sslip.io/demo (sin login). |
| 10.1.3 Video ≤ 3 min | Flujo completo: desde que se genera el cobro hasta que el proyecto reacciona al resultado. | **Grabar con pago real** (el de la portada es simulado y no basta). Guion en `docs/VIDEO.md`. |
| 10.1.4 Repositorio | Opcional (privado está bien para premios generales). | No compartir, o dar lectura a `pey-review` si se quiere. |
| 10.1.5 Componentes previos | Declarar o decir que no hay. | Borrador abajo. |
| 10.1.6 Instrucciones de prueba | ≤ 1000 palabras. | Borrador abajo. |
| 10.1.7 Integrantes | Coincidir con el Portal. | Solo Luis (equipo de una persona). |
| 10.4–10.5 Congelamiento | Sin cambios sustanciales después del cierre; demo y video en línea al menos hasta el 19-dic (ideal 31-ene-2027). | Mantener el droplet encendido. |

## Descripción (≈ 300 palabras)

**CobroVerificado: adiós al depósito fantasma.**

En México, quien vende por WhatsApp, Facebook o Marketplace cobra por transferencia y entrega viendo una captura de pantalla. Esa captura se puede falsificar en segundos: es el "fraude del depósito fantasma". El vendedor pierde el producto o pierde tiempo revisando su banca en línea.

CobroVerificado cambia la regla: **se entrega solo cuando Pey confirma que el dinero llegó**. El vendedor escribe el monto y qué vende, y la plataforma genera un cobro CoDi con la API de Pey. Lo comparte con un botón por WhatsApp, Facebook o Messenger, o muestra el QR en persona. Su pantalla queda en "Esperando pago" y solo cambia a "PAGO VERIFICADO" (en verde, con vibración y sonido) cuando llega el webhook firmado de Pey. Ninguna captura puede ponerla en verde.

El comprador también queda protegido. Antes de pagar ve el nombre del beneficiario registrado y la reputación del vendedor. Al pagar recibe un código de entrega de 4 dígitos que solo da cuando tiene su producto. Además puede abrir un reclamo durante 15 días y conserva un comprobante. Para ventas grandes existe el modo anticipo más resto contra entrega.

**Cómo usamos la API de Pey:**
- `POST /codi/qr`: genera el cobro CoDi (QR y cadena) con referencia y vigencia elegible.
- `POST /codi/pn`: si el comprador abrió el link en su celular, le mandamos el cobro directo a su app bancaria.
- `POST /bank-account` y `GET /bank-account/{id}`: cada comercio registra su propia CLABE, así que el dinero va directo a él, sin concentrar pagos.
- Webhooks `codi.qr.payment_received` y `codi.pn.payment_received`, verificados con Standard Webhooks (firma y ventana de tiempo), idempotentes por `webhook-id` y por `transactionId`. Comprobamos el monto y que la cuenta destino sea la del comercio. Solo entonces el pedido pasa a pagado.

El mismo principio funciona para tiendas en línea, links de anticipo y boletos de eventos: el boleto solo existe cuando Pey confirma el pago y en la puerta sirve una sola vez.

Sin terminal, sin comisión por venta y con el dinero directo a la cuenta del vendedor.

## Componentes previos y de terceros

Todo el proyecto se construyó durante el Periodo de Construcción (primer commit: 13-dic-2026). No hay código previo propio.

Usamos estas librerías y recursos de terceros, con sus licencias:
- Express (MIT)
- standardwebhooks (MIT)
- qrcode (MIT)
- dotenv (BSD-2)
- grammy (MIT, solo en el canal opcional del bot)
- La tipografía Bricolage Grotesque (SIL OFL 1.1)

El desarrollo se apoyó en herramientas de IA.

## Instrucciones para probar

1. Abre https://cobroverificado.164-92-93-130.sslip.io/demo (no requiere cuenta).
2. Pulsa **Cobrar como vendedor**. Escribe un monto (por ejemplo $1) y qué vendes, y pulsa **Generar cobro CoDi**. La API de Pey crea el cobro y la pantalla dice **Esperando pago**.
3. Comparte el cobro con **Enviar por WhatsApp**, o abre "Está contigo en persona" para ver el QR.
4. Paga desde la app de tu banco: escanea el QR, o abre el link en tu celular y pulsa **Recibir cobro** para que te llegue directo a tu app.
   - Los pagos van a la cuenta de prueba de Pey y no se devuelven. Usa montos pequeños.
5. En segundos la pantalla del vendedor cambia a **PAGO VERIFICADO**: es la reacción al webhook firmado de Pey.
   - En la página del comprador aparece su **código de entrega**.
   - El vendedor lo captura en **Confirmar entrega**.
6. Opcional:
   - **Tienda**: `/t/casa-don-luis`.
   - **Evento con boleto y escáner de puerta**: enlaces en `/demo`.
   - **Panel del organizador, con los webhooks en vivo**: botón "Abrir panel" en `/demo`.
