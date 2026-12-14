# Guion del video (máximo 3:00)

**Eje:** *adiós al depósito fantasma*: nada se entrega hasta que Pey confirma el pago.
**Debe verse:** cobro CoDi creado con la API de Pey → compartido por WhatsApp → pago desde la app bancaria → webhook de pago recibido → pantalla del vendedor en verde.

## Preparación

- Servidor desplegado con HTTPS, **Pey en modo real** y la API key con tu cuenta vinculada. Corre `npm run seed -- --cuenta-de-la-llave` y arranca con `DEMO_PUBLIC=1`.
- Dos celulares:
  - **Vendedor:** con el modo vendedor abierto.
  - **Comprador:** con WhatsApp y su app bancaria, con $1 de saldo.
- Pantallas para OBS:
  - **A:** celular del vendedor.
  - **B:** celular del comprador (refléjalos con `scrcpy` o QuickTime).
  - **C:** portal de Pey → Webhook Logs.
  - **D:** panel del comercio, sección "Webhooks de Pey en vivo".
- Prepara de antemano una captura de transferencia falsa para la escena 1. Hazla obviamente marcada como "EJEMPLO".

## Guion

| Tiempo | Pantalla | Qué se ve | Qué dices |
|---|---|---|---|
| 0:00–0:25 | Texto + captura "EJEMPLO" | Chat de Marketplace: "ya te transferí 😉" + comprobante | "Si vendes por WhatsApp o Marketplace, conoces esto: te mandan una captura y tienes que decidir si entregas. La Policía Cibernética lo llama depósito fantasma, y el 54 % de quienes compran por redes paga con transferencia." |
| 0:25–0:40 | C | Portal de Pey: API key, cuenta CoDi vinculada, webhook | "CobroVerificado usa la API de Pey: una API key con la cuenta que recibe el dinero y un webhook que nos avisa cuando el pago es real." |
| 0:40–1:05 | A | Modo vendedor: $1, "Refrigerador", cliente "Juan" → "Generar cobro CoDi" → pantalla **⏳ Esperando pago** → botón **Enviar por WhatsApp** | "El vendedor escribe el monto y genera un cobro CoDi real con `POST /codi/qr`. Lo manda por WhatsApp con un botón. Su pantalla le dice: no entregues con una captura." |
| 1:05–1:40 | B | Llega el mensaje → abre el link → verifica el beneficiario → "Recibir cobro" con su número → la app bancaria muestra el cobro → autoriza | "El comprador abre el link en su celular y recibe el cobro directo en su app bancaria. Ve a quién le paga, autoriza, y listo." |
| 1:40–2:10 | A + D | La pantalla del vendedor cambia a **✅ PAGO VERIFICADO** (vibra y suena); en el panel aparece `codi.qr.payment_received · firma verificada ✔ · Pagado` | "Pey manda el webhook de pago recibido. Verificamos la firma y la pantalla se pone verde. Ahora sí: entrega. Ninguna captura, por buena que sea, pone esta pantalla en verde." |
| 2:10–2:20 | C | Webhook Logs con la entrega y nuestra respuesta 200 | "Aquí está la entrega del webhook en el portal de Pey." |
| 2:20–2:45 | B + A | El comprador ve su **código de entrega 7136**; al recibir, se lo dice al vendedor y este lo captura → "📦 Entregado" | "Y el comprador también queda protegido: solo él tiene el código de entrega. Si no le entregan, reclama desde su comprobante y queda ligado al pago." |
| 2:45–3:00 | Texto | "CobroVerificado · adiós al depósito fantasma · CoDi vía Pey" + URL /demo | "CobroVerificado: entrega solo cuando el pago es real. Pruébalo en /demo." |

## Si algo falla al grabar

- **El webhook tarda:** usa "Ya pagué" en la página del comprador, que consulta `GET /transaction/codi/qr/{id}`.
- **El cobro push no llega:** paga escaneando el QR desde el celular del vendedor.
- **Sin Pey real:** "Simular webhook de pago", dicho claramente en el video. Es solo el plan de respaldo.
