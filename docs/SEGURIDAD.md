# Seguridad

Modelo de amenazas y controles de CobroVerificado. Principio guía: **no custodiamos dinero, minimizamos datos y desconfiamos de todo lo que viene de fuera** (clientes, IA y webhooks).

## Activos que protegemos

| Activo | Por qué importa |
|---|---|
| Dinero del comercio | Debe llegar íntegro a su CLABE y cada venta debe confirmarse una sola vez |
| CLABE, RFC y teléfonos | Datos personales y financieros (LFPDPPP) |
| Acceso al panel del comercio | Desde ahí se cambian precios, se cobra y se ve la información de ventas |
| Reputación de la plataforma | Una tienda fraudulenta usando CobroVerificado daña a todos |

## Amenazas y controles

| # | Amenaza | Control implementado | Dónde |
|---|---|---|---|
| 1 | Webhook falso que marca pedidos como pagados | Firma Standard Webhooks con el secreto de Pey; ventana de ±5 min contra repetición; sin secreto en modo real → 401 | `webhooks.js` |
| 2 | Webhook repetido o reintentos que duplican ventas | Idempotencia por `webhook-id` **y** por `transactionId` (tabla `payments` con clave única) | `webhooks.js`, `orders.js` |
| 3 | Pago incompleto aceptado como pagado | El pedido queda **PAGADO** solo si lo acumulado cubre el total; si no, **PARCIAL**, y se avisa al cliente y al comercio | `orders.applyPayment` |
| 4 | Doble pago del mismo QR (CoDi lo permite mientras no vence) | Vigencia corta (10 min por defecto), expiración automática y alerta de "pago extra" al comercio para que lo devuelva | `orders.js`, `server.js` |
| 5 | Manipulación de precios desde el navegador o el chat ("ponme precio 0") | El cliente solo manda `productId` y cantidad; precio y total salen de la BD. La IA solo puede elegir productos que existen en el catálogo | `orders.priceItems`, `ai.parseOrder` |
| 6 | Inyección de instrucciones a la IA (prompt injection) | La IA nunca decide montos ni ejecuta acciones: su salida se valida contra el catálogo. El comercio confirma el catálogo antes de publicarlo | `ai.js`, `bot.js` |
| 7 | Robo de acceso al panel | Sin tokens permanentes en URLs. Acceso con código de 6 dígitos por WhatsApp (10 min, máx. 5 intentos) o link mágico de un solo uso. Sesión con cookie `HttpOnly`, `SameSite=Lax`, `Secure` en HTTPS. Se guarda solo el HMAC del id de sesión | `security.js` |
| 8 | CSRF en el panel | Token por sesión en cada formulario, comparado en tiempo constante | `security.requireSession` |
| 9 | XSS | Todo dato de usuario se escapa al renderizar; CSP estricta (`script-src 'self'`, sin scripts en línea), `frame-ancestors 'none'`, `base-uri 'none'` | `views.js`, `security.securityHeaders` |
| 10 | Spam de cobros push al celular de un tercero | Máx. 3 cobros por celular cada 15 min, máx. 3 cobros pendientes por cliente, límites por IP y por chat | `orders.enforceLimits`, `security.rateLimit` |
| 11 | Abuso de API / gasto de IA / saturar a Pey | Límites por ruta (pedidos 10/min/IP, alta 5/h, login 5/10 min, códigos 10/10 min) y 20 mensajes/min por chat en el bot | `app.js`, `bot.js` |
| 12 | Tienda fraudulenta o suplantación ("OXXO Pagos") | Bloqueo de nombres de marcas e instituciones; tope por cobro y por día para tiendas no verificadas; botón "reportar"; suspensión automática con 3 reportes distintos; insignia "Verificada" asignada manualmente | `merchants.js`, `admin.js` |
| 13 | Fuga de datos personales en BD o respaldos | CLABE y teléfonos cifrados con AES-256-GCM (`APP_SECRET`); en pantalla solo los últimos 4 dígitos; límites por cliente con HMAC, sin guardar el dato en claro | `crypto.js` |
| 14 | Datos sensibles visibles en el chat | El bot borra el mensaje donde el comercio escribió su CLABE y donde el cliente escribió su celular | `bot.js` |
| 15 | Configuración insegura en producción | El servidor no arranca sin `APP_SECRET` con `NODE_ENV=production`; advierte si falta el secreto del webhook | `server.js` |
| 16 | Pérdida de datos | Respaldo en caliente consistente: `npm run admin -- respaldo` | `admin.js` |
| 18 | Mensajes falsos al webhook de WhatsApp | Firma `X-Hub-Signature-256` (HMAC-SHA256 con el App Secret, comparación en tiempo constante); se ignoran mensajes de otros números de la cuenta; deduplicación por id de mensaje | `channels/whatsapp.js`, `app.js` |
| 19 | Cobro falso en un link de pago (manipular el monto) | El monto sale del link guardado, no del formulario; el nombre del pagador se limpia y se recorta | `paymentLinks.js` |
| 20 | Vendedor que cobra y no entrega (riesgo para el comprador) | Código de entrega visible solo para el dispositivo comprador (cookie HttpOnly; el vendedor con sesión no lo reclama); el vendedor lo captura con máx. 5 intentos; reclamo ligado al pago (15 días); reputación pública; suspensión con 3 reclamos; comprobante con evidencia | `protection.js` |
| 17 | Fuga por encabezados | `Referrer-Policy: no-referrer`, sin `X-Powered-By`, HSTS en HTTPS, `nosniff`, `X-Frame-Options: DENY` | `security.js` |

Todas estas reglas tienen pruebas automatizadas en `test/` (47 pruebas).

## Lo que falta para producción

- [ ] **Verificación de identidad (KYC ligero)**: comparar titular y RFC con la cuenta; definir con Pey quién es responsable de KYC y PLD (prevención de lavado).
- [ ] **Límites de uso compartidos** (Redis) si se corre más de una instancia.
- [ ] **Rotación de llaves**: soporte de varias versiones de `APP_SECRET` (el formato cifrado ya lleva prefijo `v1`).
- [ ] **Custodia en garantía (escrow) con un socio regulado**, para retener el pago hasta la entrega. Hoy la protección es por evidencia y reputación porque CobroVerificado no custodia fondos.
- [ ] **Bitácora de auditoría** de acciones del comercio (cambios de precio, cobros manuales).
- [ ] **Monitoreo y alertas** (webhooks rechazados, picos de pagos extra o de reportes).
- [ ] **Pruebas de penetración** y revisión de dependencias en CI (`npm audit`).
- [ ] **Aviso de privacidad y términos** revisados por un abogado (hoy hay un borrador en `/privacidad`).
- [ ] **Verificación del webhook de cuenta bancaria** contra el payload real de Pey.

## Operación

```bash
npm run admin -- verificar casa-don-luis   # quita límites de tienda nueva tras revisarla
npm run admin -- reportes                   # tiendas con reportes
npm run admin -- reactivar casa-don-luis   # quita una suspensión
npm run admin -- respaldo                   # copia de la BD en ./data
```
