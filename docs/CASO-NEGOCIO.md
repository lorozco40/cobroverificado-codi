# Caso de negocio

## Nicho de entrada

**Comida para llevar pedida por chat** (fondas, taquerías, cocinas económicas, postres caseros) en CDMX.

Por qué este nicho primero:

- Ya venden por WhatsApp y confirman transferencias a mano: el dolor es diario y visible.
- Ticket bajo y frecuente: la comisión de tarjeta pesa más que en otros giros.
- El flujo "pedido → pago → preparando → listo" es exactamente lo que hace el bot.
- Se recomiendan entre ellos (mismo mercado, misma colonia): crecimiento de boca en boca.

Después: emprendedores de redes sociales y servicios a domicilio (anticipos).

## Propuesta de valor por actor

| Actor | Antes | Con CobroVerificado |
|---|---|---|
| Dueño | Contesta mensajes, revisa capturas, concilia en la app del banco, paga comisión de tarjeta | El bot toma el pedido y cobra; el pago se confirma solo; sin comisión de tarjeta |
| Cliente | Pide la CLABE, transfiere, manda captura y espera | Pide como platica, paga con su app y recibe comprobante y aviso de "listo" |

## Piloto antes del pitch (3 a 5 comercios)

| Paso | Detalle |
|---|---|
| Reclutar | 3–5 negocios conocidos que ya vendan por chat |
| Alta asistida | 10 minutos con cada uno; medir el tiempo |
| Operar 1 semana | Con la CLABE real activada (pedir la activación cuanto antes: ~5 días hábiles) |
| Entrevista de salida | ¿Lo seguirías usando? ¿Cuánto pagarías? ¿Qué falta? |

**Métricas del piloto**

| Métrica | Meta |
|---|---|
| Tiempo de alta (de `/start` a tienda publicada) | < 3 min |
| % de pedidos del bot que terminan pagados | > 60 % |
| Tiempo de confirmación del pago | segundos (vs. minutos revisando el banco) |
| Pedidos atendidos sin que el dueño escriba | > 80 % |
| Comercios que siguen usándolo al terminar la semana | ≥ 3 de 5 |

Con esos datos el pitch deja de ser "creemos que" y pasa a "medimos que".

## Números a completar

| Concepto | Valor | Fuente |
|---|---|---|
| Costo de Pey por operación CoDi | _por confirmar_ | Cotización con Pey |
| Costo de IA por pedido | centavos por pedido (se puede operar sin LLM con el parser de reglas) | Proveedor elegido |
| Infraestructura | un droplet pequeño para el MVP | DigitalOcean |
| Ahorro del comercio | comisión de tarjeta que deja de pagar en cada venta | Tarifas del adquirente que usa hoy |

## Modelo de ingresos (hipótesis)

1. **Gratis**: tienda, QR de mostrador y bot con límite mensual de pedidos.
2. **Pro mensual**: bot ilimitado con IA (fotos de menú), varios usuarios, reportes, dominio propio y verificación prioritaria.
3. **Por transacción**: solo si el costo de Pey lo permite y sigue siendo más barato que la tarjeta para el comercio.

Validar el precio en el piloto con la pregunta "¿cuánto pagarías al mes?".

## Regulación: preguntas para Pey antes de escalar

1. ¿El contrato permite un modelo de **plataforma con submerchants** (una API key registrando cuentas de terceros)?
2. ¿Quién hace la **verificación de identidad (KYC)** de cada comercio y quién responde por **PLD/antilavado**?
3. ¿Hay límites de monto o volumen por cuenta registrada?
4. ¿Qué pasa con un pago extra o un cobro que el cliente desconoce: hay mecanismo de devolución?
5. ¿El webhook de cuenta bancaria trae `bankAccountId` y `codiStatus`? ¿La `metadata` del QR regresa en el webhook?
6. ¿Cuándo habrá sandbox?

Puntos a favor ya resueltos en el diseño: CobroVerificado **no custodia fondos** (cada pago va directo a la CLABE del comercio), cifra los datos personales y limita a las tiendas nuevas.

## Competencia y posicionamiento

| | Mercado Pago / Clip | Portal de Pey | Transferencia + captura | **CobroVerificado** |
|---|---|---|---|---|
| Comisión de tarjeta por venta | Sí | Depende | No | No (CoDi) |
| Toma el pedido por chat | No | No | No | **Sí** |
| Confirma el pago solo | Sí | Sí | No | **Sí, y avisa al cliente** |
| Requiere técnico | No | Sí, para integrar | No | **No** |
| Catálogo desde foto | No | No | No | **Sí** |

**Frase de posicionamiento:** _"El empleado que toma pedidos y cobra por chat, sin comisión de tarjeta."_
