# Guion de demo (3 minutos)

## Preparación

- Laptop con el panel abierto y la pantalla proyectada.
- Dos celulares: uno es el **taquero** y otro el **cliente**, ambos con Telegram.
- Modo real con pago de $1, o modo demo con el botón "Simular pago" como respaldo.
- Video grabado del flujo completo por si falla la red.

## Guion

**0:00 — El problema (30 s)**
"Don Luis vende tacos. Le pagan en efectivo o con transferencia y una captura que puede ser falsa. Una terminal le cobra comisión en cada venta. CoDi resolvería todo, pero necesita un programador que no tiene."

**0:30 — Alta en un minuto (45 s)** · celular del taquero
1. `/start` → "Tengo un negocio".
2. Nombre, titular y CLABE.
3. Escribe: _"tacos de pastor a $25, gringas $60, horchata 20"_ (o manda foto del menú).
4. El bot responde con el catálogo, el link de su tienda y el link de su bot vendedor.

**1:15 — El bot vende por él (60 s)** · celular del cliente
1. Abre el link del bot y escribe _"quiero 3 de pastor y una horchata"_.
2. El bot arma el pedido: $95 → "QR CoDi" o "Cobro a mi celular".
3. Paga desde la app del banco (o "Simular pago").
4. **Momento clave**: suenan los dos celulares al mismo tiempo. El cliente recibe "✅ Pago recibido" y el taquero "💰 Venta cobrada $95".

**2:15 — Panel y mostrador (25 s)** · laptop
- Ventas del día ya actualizadas.
- Cobro rápido: QR de $150 para una mesa.

**2:40 — Cierre (20 s)**
"Sin terminal, sin comisión de tarjeta, sin programador. El dinero llega directo a la cuenta del comercio por CoDi. El siguiente paso es WhatsApp, el canal donde ya vende el pequeño comercio en México."

## Preguntas probables

- **¿Y si el cliente no usa CoDi?** Se paga desde la app de su banco, la misma de las transferencias. En el roadmap está el link con tarjeta como respaldo.
- **¿Ustedes tocan el dinero?** No. Cada comercio tiene su cuenta registrada en Pey y el cobro va directo a su CLABE.
- **¿Cómo ganan dinero?** Freemium más plan Pro con el bot vendedor; la tarifa por transacción depende de los costos de Pey.
- **¿Qué tan rápido se activa un comercio?** Arma su tienda al instante; la activación de su CLABE en CoDi tarda unos 5 días hábiles con Banxico.
