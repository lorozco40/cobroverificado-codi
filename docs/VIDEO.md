# Guion del video (máximo 3:00)

**Caso:** *la entrada a un evento se habilita al recibir el pago.*
**Debe verse:** cobro CoDi generado con la API de Pey → pago desde la app bancaria → webhook de pago recibido → boleto emitido → validación única en la puerta.

## Preparación (una vez)

- Servidor desplegado con HTTPS, **Pey en modo real** y la API key con tu cuenta vinculada. Corre `npm run seed -- --cuenta-de-la-llave` y arranca con `DEMO_PUBLIC=1`. El evento demo "Posada Tech CDMX" cuesta **$1**.
- Dos celulares:
  - **Asistente:** con tu app bancaria y $1 de saldo.
  - **Puerta:** Android con Chrome, para que lea el QR con la cámara.
- Pantallas para OBS:
  - **A:** celular del asistente, reflejado con `scrcpy` (Android) o QuickTime (iPhone).
  - **B:** panel del organizador (sección Eventos y "Webhooks de Pey en vivo").
  - **C:** portal de Pey → Desarrollador → Webhook Logs.
  - **D:** celular de la puerta (reflejado o grabado con cámara).
- Ensaya dos veces. Graba de corrido y recorta en edición.

## Guion

| Tiempo | Pantalla | Qué se ve | Qué dices |
|---|---|---|---|
| 0:00–0:20 | Texto o cámara | Chat de "ya te transferí, aquí está la captura" y una lista en papel en la puerta | "Hoy, quien organiza un evento chico cobra por transferencia, revisa capturas una por una y en la puerta compara nombres en una lista. Con el SPEI por celular desde este 14 de diciembre, ese trabajo manual solo crece." |
| 0:20–0:35 | C | Portal de Pey: API key, cuenta CoDi vinculada, webhook configurado | "CobraYa usa la API de Pey: una API key con la cuenta que recibe el dinero y un webhook que nos avisa cuando llega el pago." |
| 0:35–1:05 | A | Página del evento → nombre "Ana López" → "Comprar con CoDi" → aparece el QR y el aviso "tu boleto se emite en cuanto Pey confirme el pago" | "El asistente compra su boleto. Generamos un cobro CoDi real con `POST /codi/qr`. Todavía no existe ningún boleto." |
| 1:05–1:35 | A (app bancaria) | Escanea, verifica el beneficiario y autoriza $1 | "Paga desde la app de su banco: sin tarjeta, sin comisión, verificando a quién le paga." |
| 1:35–2:05 | A + B | La página cambia sola a "Pago recibido" y aparece el boleto con su QR; en el panel llega `codi.qr.payment_received · firma verificada ✔ · Pagado` y "Vendidos 1" | "Pey manda el webhook de pago recibido. Verificamos la firma, marcamos el pedido como pagado y emitimos el boleto. Nadie revisó una captura." |
| 2:05–2:15 | C | Webhook Logs con la entrega y nuestra respuesta 200 | "Aquí está la entrega del webhook en Pey." |
| 2:15–2:45 | D | Escáner de puerta: lee el QR → "✅ PASA · Ana López"; lo vuelve a leer → "⚠️ YA SE USÓ · entró a las 19:02" | "En la puerta solo pasa un boleto pagado y una sola vez. Si alguien comparte la captura del boleto, no entra dos veces." |
| 2:45–3:00 | B y texto | Panel con "Entraron 1"; URL de la demo | "CobraYa: la entrada que se habilita sola cuando llega el pago. Pruébalo en /demo." |

## Si algo falla al grabar

- **El webhook tarda:** usa el botón "Ya pagué", que consulta `GET /transaction/codi/qr/{id}`.
- **La cámara no lee:** pega en el escáner el link del boleto ("Abrir boleto"); valida igual.
- **Sin Pey real:** graba con "Simular webhook de pago" y dilo en el video. Es solo el plan de respaldo, porque la premisa pide el cobro real.
