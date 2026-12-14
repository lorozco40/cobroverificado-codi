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

---

_Agrega aquí una entrada por cada sesión de trabajo: qué se decidió, por qué y qué quedó pendiente._
