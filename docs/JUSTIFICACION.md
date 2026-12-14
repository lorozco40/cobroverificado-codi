# Justificación del proyecto

## La premisa del hackatón

> "Arranca con un solo cobro. Piensa en algo que hoy se paga con una transferencia y que alguien tiene que confirmar a mano."

**Nuestra respuesta: el vendedor que entrega viendo una captura.** Quien vende por WhatsApp, Facebook o Marketplace recibe "ya te transferí" y una imagen del comprobante. Confirmar de verdad exige abrir su banco, buscar el depósito y compararlo, y muchas veces lo hace con el comprador enfrente o con un repartidor esperando. Ahí opera el fraude del **depósito fantasma**: comprobantes editados que el vendedor no alcanza a verificar.

**CobroVerificado ancla todo en un principio: nada se entrega hasta que Pey confirma el pago.**

| Momento | Hoy | Con CobroVerificado |
|---|---|---|
| Cobrar | Pasar la CLABE por chat | Cobro CoDi con monto y concepto, compartido con un botón (WhatsApp, Facebook, Messenger) o QR en persona |
| Confirmar | Revisar la captura o abrir el banco | Webhook de pago recibido de Pey, con firma verificada |
| Entregar | Confiar | La pantalla se pone **verde** solo con pago real |

**Confianza en los dos sentidos.** El vendedor ya no entrega con capturas. El comprador recibe un **código de entrega** que solo él ve, puede **reclamar** si no le entregan (queda ligado al pago verificado por Pey y afecta la reputación del vendedor) y tiene un **comprobante con evidencia** para Profeco. Como CoDi no tiene contracargos y no custodiamos dinero, la protección se construye con evidencia y reputación; la custodia en garantía con un socio regulado queda en el roadmap.

## ¿Dónde se usa más la transferencia? (por qué elegimos este caso)

| Dónde se compra | Transferencia | Fuente |
|---|---|---|
| **Comercio por redes sociales y chat** | **54 %** de los compradores por redes en México prefiere transferencia | Reach Tools |
| Ventas por WhatsApp (otro estudio) | 28 % transferencia + 15 % contra entrega | Aurora Inbox 2026 |
| Tiendas en línea con checkout | 3.9 % de los pagos online | Conekta, vía AMVO |
| Buen Fin y grandes tiendas | 3 % de preferencia | Ipsos (vía Inversor Latam) |
| Compras chicas en persona | 4.4 % (hasta $500) y 7.6 % (más de $500) la usan con mayor frecuencia | ENIF 2024, BBVA Research |

**Conclusión:** la transferencia domina donde la venta se cierra **por chat o redes y se entrega en persona**. Casi no se usa en el mostrador ni en las grandes tiendas, por eso descartamos comedores, cafeterías, tiendas departamentales y casetas.

**El fraude está documentado:**

- La Policía Cibernética de la CDMX alertó sobre el **"depósito fantasma"**, dirigido sobre todo a vendedores en redes y tiendas electrónicas (Uno TV, Expansión).
- El "falso comprador" con comprobante falsificado es de las estafas más frecuentes en Marketplace (N+). Un ejemplo: una vendedora perdió un refrigerador por un comprobante falso de $3,000.
- Mercado Pago y BBVA recomiendan verificar el pago en tu sistema antes de entregar, que es justo lo que CobroVerificado automatiza.

**La tendencia empuja a favor:**

- Uso de transferencias como medio de pago: 23.7 % de quienes tienen cuenta (ENIF 2024), frente a 8.2 % en 2021.
- Banxico prevé que en 2026 las operaciones SPEI superen a las de tarjeta.
- El 94 % de las transferencias es de hasta unos $13,200.
- Desde el 14 de diciembre de 2026, todas las apps bancarias permiten transferir con el celular (ver abajo).

**Aplicaciones del mismo principio:**

| Ejemplo de la convocatoria | En CobroVerificado |
|---|---|
| Un checkout que marque un pedido como pagado | **Modo vendedor** y tienda: verde solo con pago confirmado |
| Confirmar una reserva cuando llega el anticipo | Links de pago para anticipos |
| Habilitar la entrada a un evento al recibir el pago | Boleto que solo se emite con pago verificado y entra una vez |

## El problema, con datos

- **WhatsApp es el canal de venta del pequeño negocio.** Alrededor del 92 % de la población mexicana usa WhatsApp y cerca del 70 % de los negocios usa la herramienta de negocios de la plataforma (Milenio, citando a Meta). México es el segundo mercado más importante de América Latina para WhatsApp Business.
- **Los clientes prefieren comprar platicando.** 69–71 % de los usuarios en México prefiere tratar con empresas por mensajería (Kantar, citado por Forbes y Expansión). NielsenIQ ubica a WhatsApp como la red social más usada para concretar compras.
- **Hoy el cobro en el chat es manual.** Meta lanzó en 2025 una función para que los negocios compartan su **CLABE** en el chat: el cliente transfiere, pero **la confirmación sigue siendo a mano** (captura y revisión en el banco).
- **La tarjeta sale cara.** Un link de pago de Mercado Pago cobra 3.49 % + $4 + IVA por venta con dinero al instante (tarifa publicada en su sitio). CoDi no cobra comisión por operación (Banxico).

## El cambio del SPEI del 14 de diciembre de 2026 lo vuelve más urgente

Desde el 14 de diciembre de 2026 entran en vigor las Circulares 9/2026 y 10/2026 de Banxico (publicadas en el DOF el 17 de junio):

- **Todas las apps bancarias** deben permitir transferir con el **número de celular de 10 dígitos**, además de CLABE o tarjeta.
- El envío se homologa en **máximo cuatro pasos**, con una **pantalla de verificación** obligatoria: monto, nombre del beneficiario, institución, cuenta, referencia y concepto.
- Banxico estima que beneficia a **más de 80 millones de usuarios** de transferencias y **4.4 millones de pequeños comercios** (Milenio, Telediario).

**Qué significa para CobroVerificado**

1. **Más transferencias, más confirmaciones manuales.** Pagar "a mi celular" será más fácil que nunca, pero el comercio sigue sin saber, sin revisar su banco, qué pedido le pagaron. El problema que resolvemos crece justo ahora.
2. **El fraude se mueve con el volumen.** Las capturas falsas son el engaño típico de "ya te transferí". Con CobroVerificado el pedido solo se marca pagado cuando Pey confirma el dinero.
3. **Alineado con la verificación de Banxico.** La página de pago muestra el **beneficiario, la referencia y el concepto** que el cliente verá en su app, con la indicación "si el nombre no coincide, no pagues". Es el mismo hábito que Banxico y la banca están promoviendo.
4. **El celular como identificador ya es la norma.** CobroVerificado manda el cobro CoDi **al mismo número de WhatsApp** del cliente, sin pedirle CLABE ni que capture nada.

## Por qué CoDi (y su riesgo, dicho de frente)

**A favor**

- Sin comisión por transacción, 24×7, el dinero llega en segundos a la cuenta del comercio (Banxico).
- Pago desde la app del banco que el cliente ya tiene: sin tarjeta y sin compartir datos bancarios.
- Confirmación automática por webhook: es exactamente lo que resuelve "alguien tiene que confirmar a mano".

**El riesgo**

- La adopción de CoDi ha sido baja: unos **17.8 millones de operaciones acumuladas** en seis años (a septiembre de 2025), según datos citados por DPL News y El Financiero.
- **Nuestra tesis:** CoDi no falló por la tecnología sino por la **distribución y la experiencia**. El comercio necesitaba la app de su banco, generar el QR a mano y confirmar el pago él mismo. CobroVerificado pone CoDi **donde ya ocurre la venta (WhatsApp)** y lo vuelve automático.
- **El momento es favorable:** Banxico anunció en 2026 una reforma regulatoria para simplificar los pagos digitales y declaró prioritaria la adopción de CoDi y DiMo en comercios (Bloomberg Línea). La ABM evalúa integrar CoDi y DiMo.

## Cómo se gana la adopción: estabilidad, seguridad y bajo costo

Nuestro referente es **Mercado Pago**: se adoptó porque cobrar era fácil, confiable y el vendedor sabía al instante que el dinero era real. CobroVerificado compite en esos tres frentes:

- **Bajo costo.** Ejemplo: una venta de $3,000 con link de Mercado Pago (3.49 % + $4 + IVA) le cuesta al vendedor unos **$126**. CoDi no cobra comisión al comprador ni al vendedor por parte de Banxico; el costo de CobroVerificado depende de la tarifa por operación de Pey (por confirmar) y del plan del vendedor.
- **Seguridad para ambos.** El vendedor no entrega con capturas (webhook firmado de Pey). El comprador ve al titular real, la reputación del vendedor y, con **anticipo + resto contra entrega**, solo arriesga una parte hasta tener el producto.
- **Estabilidad.** Pagos idempotentes, conciliación con "Ya pagué", manejo de pagos parciales, vencidos y fallidos, respaldo cuando el push falla y 47 pruebas automáticas.
- **Fricción mínima para quien no conoce CoDi.** Guía de 30 segundos, cobro directo a su app, QR descargable y la opción de que alguien de confianza pague por él.

**Diferenciador frente a otros proyectos del hackatón.** Los ejemplos de la convocatoria (checkout, reservas, eventos) llevarán a muchos equipos a lo mismo. Nosotros anclamos en un **fraude documentado que afecta a millones de vendedores por redes**, el depósito fantasma, y protegemos también al comprador. Los boletos de evento quedan como un caso más del mismo principio.

## ¿Existe algo similar?

| Solución | Qué hace | Qué le falta frente a CobroVerificado |
|---|---|---|
| **Mercado Pago, link de pago** | Link para cobrar por WhatsApp o redes con tarjeta, SPEI, efectivo | Comisión de 3.49 % + $4 + IVA con dinero al instante; no toma pedidos ni conversa |
| **Función CLABE de WhatsApp Business** (Meta, 2025) | Compartir la CLABE en el chat | No genera cobro ni confirma el pago: sigue la captura manual |
| **Apps bancarias con CoDi** (BBVA y otras) | El comercio genera un QR CoDi desde su app | Manual, un banco a la vez, sin pedidos ni avisos al cliente |
| **Pey** (API CoDi) | Infraestructura CoDi para integrarla en tu negocio; software para restaurantes | Es infraestructura para quien programa; CobroVerificado es el producto listo para quien no programa (y usa Pey por dentro) |
| **Chatbots de pedidos por WhatsApp** (Chat2Order, Aurora Inbox, Whatbot, Chakra y otros) | Toman pedidos y comparten un link de pago | Cobran con link de tarjeta o confirman a mano; no usan CoDi con confirmación automática y sin comisión |
| **Boleteras** (grandes plataformas de boletos) | Venta de boletos con tarjeta y control de acceso | Cobran cargo por servicio y comisión de tarjeta; están pensadas para eventos grandes, no para la posada de 50 personas que hoy se cobra por transferencia |

**Diferenciador:** somos los únicos de esta lista que juntan **las tres piezas** en un solo flujo:

1. **Cobro sin comisión de tarjeta:** CoDi vía Pey, directo a la cuenta del organizador.
2. **Confirmación automática:** webhook → pagado → boleto emitido, sin capturas.
3. **Acceso controlado:** el boleto solo existe si se pagó y entra una sola vez.

Todo sin que el comercio programe nada.

## ¿Qué lo hace "tipo Mercado Pago"?

| Mercado Pago | CobroVerificado | Estado |
|---|---|---|
| Link de pago para compartir | Links de pago CoDi reutilizables con registro de quién pagó | ✅ |
| QR en el mostrador | QR de mostrador de monto abierto, imprimible | ✅ |
| Checkout para sitio web | Tienda web con carrito y checkout CoDi | ✅ |
| Notificaciones de venta | Aviso por WhatsApp al comercio y al cliente | ✅ |
| Panel de ventas | Panel con pagos, pedidos, estados de entrega y links | ✅ |
| API y webhooks para desarrolladores | API v1 con llave por comercio y webhooks salientes firmados | 🔜 roadmap |
| Tarjeta, meses sin intereses | Fuera de alcance: nuestro diferenciador es CoDi sin comisión | — |

## Fuentes

- Reach Tools (54 % de compradores por redes en México prefiere transferencia): https://reach.tools/es/por-que-el-55-de-tus-clientes-de-whatsapp-abandonan-su-compra/
- Aurora Inbox, estadísticas de ecommerce por WhatsApp 2026: https://www.aurorainbox.com/2026/03/04/estadisticas-ecommerce-whatsapp-latam/
- AMVO, libro blanco de medios de pago (Conekta): https://amvo.org.mx/libro-blanco/medios-de-pago
- Inversor Latam (Ipsos, Buen Fin 2026): https://inversorlatam.com/las-transferencias-crecen-mas-del-doble-que-las-tarjetas/
- BBVA Research, inclusión financiera digital (ENIF 2024): https://www.bbvaresearch.com/wp-content/uploads/2025/06/2025-06-23-Resultados-Inclusion-Financiera-Digital.pdf
- ENIF 2024, 23.7 % usa transferencias: https://americaretail-malls.com/paises/mexico/incremento-en-el-uso-de-transferencias-electronicas-en-mexico/
- Uno TV, "depósito fantasma": https://www.unotv.com/tecnologia/compras-o-vendes-en-linea-policia-cibernetica-alerta-por-fraude-conocido-como-deposito-fantasma/
- Expansión, depósito fantasma: https://expansion.mx/tendencias/2026/11/03/asi-funciona-la-estafa-del-deposito-fantasma
- N+, falso comprador: https://www.nmas.com.mx/ciudad-de-mexico/seguridad/sandra-perdio-su-refrigerador-por-una-transferencia-falsa-de-3-mil-pesos/
- Mercado Pago, comprobantes falsos: https://www.mercadopago.com.mx/blog/reconocer-comprobantes-pago-falsos-fraudes
- Expansión, Banxico prevé que SPEI supere a tarjetas: https://expansion.mx/economia/2026/03/19/banxico-preve-que-transferencias-con-spei-superen-pagos-con-tarjetas-en-2026
- Quadratín, 94 % de transferencias de bajo monto: https://mexico.quadratin.com.mx/transferencias-por-spei-crecieron-36-8-durante-2025-registra-banxico/

- Milenio, "Entran en vigor cambios del SPEI el 14 de diciembre": https://www.milenio.com/negocios/cambios-spei-banxico-14-de-diciembre-cuatro-pasos-numero-celular
- Telediario (80 millones de usuarios, 4.4 millones de comercios): https://www.telediario.mx/economia/cuando-entra-nuevo-spei-de-cuatro-pasos-verificacion-2026
- Capital México (pantalla de verificación): https://www.capitalmexico.com.mx/economia/fraude-en-transferencias-spei-4-habitos-para-proteger-tu-dinero-en-diciembre/

- Milenio, "México, segundo mercado más importante de AL para WhatsApp Business": https://www.milenio.com/negocios/mexico-segundo-mercado-mas-importante-de-al-para-whatsapp-business-m
- Forbes México (Kantar, 69 % prefiere mensajería): https://forbes.com.mx/?p=1339657
- Expansión (Kantar, 71 %): https://expansion.mx/tecnologia/2025/03/11/mexicanos-confia-whatsapp-comunicarse-empresas
- Merca2.0 (NielsenIQ, WhatsApp red social de compra): https://www.merca20.com/?p=12538884
- Emprendedor.com (función CLABE en WhatsApp): https://emprendedor.com/whatsapp-nueva-funcion-clabe-negocios-mexico/
- Mercado Pago, link de pago (comisiones): https://www.mercadopago.com.mx/herramientas-para-vender/link-de-pago
- Banxico, CoDi: https://www.banxico.org.mx/sistemas-de-pago/codi-cobro-digital-banco-me.html
- DPL News, "¿Por qué fracasó CoDi?": https://dplnews.com/por-que-fracaso-codi-pagos-qr-mexico/
- El Financiero (CoDi a junio 2024): https://www.elfinanciero.com.mx/opinion/colaborador-invitado/2026/04/28/pagos-digitales-en-mexico-mas-alla-del-anuncio-hacia-la-ejecucion/
- Bloomberg Línea (reforma de Banxico 2026): https://www.bloomberglinea.com/latinoamerica/mexico/banxico-pisa-el-acelerador-en-pagos-digitales-y-anuncia-reforma-regulatoria-para-simplificar-uso/
- Pey: https://pey.mx · Documentación: https://docs.pey.mx
- Chat2Order (App Store): https://apps.apple.com/mx/app/chat2order/id6748036773
