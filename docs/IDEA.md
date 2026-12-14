# CobroVerificado — Idea y pitch

## Una línea

**"Adiós al depósito fantasma: entrega solo cuando tu pantalla se pone verde."** Cobro CoDi con la API de Pey, compartido por WhatsApp o Facebook, y confirmación por webhook. Ninguna captura de transferencia sirve.

El mismo principio aplicado a otras "puertas": boletos de evento, anticipos y checkout.

## El problema

- Millones de pequeños negocios en México (fondas, tienditas, emprendedores de Instagram, servicios a domicilio) cobran en efectivo o por transferencia "mándame captura".
- La transferencia manual es lenta de conciliar, se presta a capturas falsas y el dueño pierde tiempo confirmando pagos en la app del banco.
- Las terminales y links con tarjeta cobran comisión en cada venta y piden alta, papeles o hardware.
- CoDi (de Banxico) resuelve el pago, pero integrarlo exige un desarrollador. La mayoría de estos negocios no tiene uno ni sabe aprovechar la IA.

## La solución

CobroVerificado empaqueta CoDi para que el comercio solo ponga **su CLABE y su menú**:

1. **Alta en un minuto por WhatsApp**: el bot pide nombre, titular y CLABE, y registra la cuenta en CoDi a nombre del comercio.
2. **Catálogo con IA**: el dueño escribe "tacos de pastor a $25, gringas $60" o manda foto del menú y la IA arma los productos.
3. **Tres formas de vender**:
   - Link de tienda web con carrito y checkout CoDi.
   - Bot vendedor: el cliente pide como hablaría con el taquero; el bot arma el pedido, cobra y confirma.
   - QR de mostrador para cobros rápidos (`cobrar 150`).
   - Links de pago para anticipos, reservas y boletos (`liga 500 Anticipo`).
4. **Conciliación automática**: el webhook de Pey confirma cada pago y el bot avisa al comprador y al comercio al instante. Se acabaron las capturas falsas.

## Por qué ahora y por qué así

- **El dinero no pasa por nosotros**: cada comercio tiene su propia cuenta registrada en Pey (`POST /bank-account`) y cada cobro se dirige a ella (`bankAccountId`). No custodiamos fondos, lo que simplifica mucho el tema regulatorio frente a un agregador tradicional.
- **Cero hardware y cero apps nuevas**: todo pasa en WhatsApp, que ya usan el comercio y el cliente.
- **IA útil, no decorativa**: quita la fricción que hoy impide al pequeño negocio digitalizar su venta (capturar catálogo, contestar pedidos, confirmar pagos).

## Usuario objetivo

| Segmento | Dolor | Cómo lo usa |
|---|---|---|
| Fondas, taquerías, cafeterías | Fila en caja, efectivo, capturas | QR de mostrador + bot de pedidos para llevar |
| Emprendedores de redes sociales | Contestan DMs y confirman transferencias a mano | Link de tienda en la bio + bot que vende |
| Servicios (estéticas, plomeros, clases) | Cobrar anticipos sin terminal | `/cobrar` o cobro push al celular del cliente |

## Diferenciadores frente a lo que existe

| | Terminal / link con tarjeta | Transferencia manual | Portal de Pey directo | **CobroVerificado** |
|---|---|---|---|---|
| Comisión por venta con tarjeta | Sí | No | Depende | No (solo CoDi) |
| Requiere desarrollador | No | No | Sí, para integrar | **No** |
| Confirmación automática | Sí | No | Sí | **Sí, por chat** |
| Vende por ti (pedidos) | No | No | No | **Sí, bot con IA** |
| Catálogo desde foto del menú | No | No | No | **Sí** |

## Modelo de negocio (hipótesis a validar)

- **Freemium**: tienda y QR gratis hasta cierto volumen.
- **Plan Pro mensual** (bot vendedor con IA, varios bots, reportes, dominio propio).
- Tarifa por transacción **por definir** una vez conozcamos los costos de Pey por operación CoDi.

## Riesgos y respuestas

| Riesgo | Respuesta |
|---|---|
| La adopción de CoDi en México ha sido baja frente a las transferencias normales | El cobro push y el QR se pagan desde la app del banco que el cliente ya tiene. Roadmap: link con tarjeta (Pey + Stripe) como respaldo, con la cuenta del propio comercio |
| Activar una CLABE tarda ~5 días hábiles | El comercio arma su tienda desde el día 1. El panel muestra el estado y lo actualiza el webhook de Pey |
| Pey no tiene sandbox | Modo demo integrado y pruebas con montos de $1 |
| Un solo webhook por API key | Ruteamos cada pago al comercio con `metadata.orderCode`, el id del QR o `numRef` + cuenta |
| La API oficial de WhatsApp requiere verificación del negocio y plantillas para escribir fuera de 24 h | Para el MVP basta el número de prueba de Meta; respondemos dentro de la ventana de 24 h (gratis) y las plantillas son opcionales |

## Roadmap después del hackatón

1. API v1 y webhooks salientes para comercios con desarrollador.
2. Validación de boletos en la puerta (escanear el comprobante).
3. Inventario y variantes (tamaños, extras).
4. Pagos con tarjeta vía links de Pey usando la cuenta del comercio.
5. Recordatorios de cobro recurrente (cuotas, rentas, colegiaturas).
6. Plugins para Odoo CE, WooCommerce y Shopify.
7. Facturación CFDI desde el pedido.
