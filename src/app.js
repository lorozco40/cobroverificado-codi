import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, isMock } from './config.js';
import * as M from './merchants.js';
import * as O from './orders.js';
import { parseCatalog } from './ai.js';
import { verify, handleEvent, simulatePayment, SignatureError } from './webhooks.js';
import { PeyError } from './pey.js';
import { hmac } from './crypto.js';
import { bus } from './events.js';
import * as S from './security.js';
import * as V from './views.js';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

export const storeUrl = (m) => `${config.baseUrl}/t/${m.slug}`;
export const botStoreUrl = (m) => (config.telegram.botUsername ? `https://t.me/${config.telegram.botUsername}?start=t_${m.slug}` : '');
export const magicLinkUrl = (token) => `${config.baseUrl}/entrar/m/${token}`;

function errMessage(e) {
  if (e instanceof M.ValidationError) return e.message;
  if (e instanceof PeyError) return e.status === 429 ? 'Hay mucha demanda, intenta en unos segundos.' : `Pey: ${e.message}`;
  console.error(e);
  return 'Ocurrió un error, intenta de nuevo';
}

const MIN = 60_000;
const HOUR = 60 * MIN;

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);
  app.use(S.securityHeaders);
  app.use('/static', express.static(publicDir, { maxAge: '1h', index: false }));

  // El webhook necesita el cuerpo sin procesar para validar la firma: va antes de express.json().
  app.post('/webhooks/pey', S.rateLimit('webhook', 600, MIN), express.raw({ type: '*/*', limit: '256kb' }), (req, res) => {
    const raw = req.body?.toString('utf8') || '';
    try {
      const evt = verify(raw, req.headers);
      const result = handleEvent(req.headers['webhook-id'], evt);
      res.json({ received: true, ...result });
    } catch (e) {
      if (e instanceof SignatureError) return res.status(401).json({ error: 'firma inválida' });
      console.error('[webhook]', e);
      res.status(500).json({ error: 'error procesando webhook' });
    }
  });

  app.use(express.json({ limit: '50kb' }));
  app.use(express.urlencoded({ extended: false, limit: '50kb' }));

  app.get('/favicon.ico', (_req, res) => res.status(204).end());
  app.get('/health', (_req, res) => res.json({ ok: true, mock: isMock() }));
  app.get('/', (_req, res) => res.send(V.homePage()));
  app.get('/privacidad', (_req, res) => res.send(V.privacyPage()));

  // ---------- Alta de comercio ----------
  app.get('/alta', (_req, res) => res.send(V.signupPage()));
  app.post('/alta', S.rateLimit('signup', 5, HOUR), async (req, res) => {
    try {
      if (!req.body.accept) throw new M.ValidationError('Debes aceptar el aviso de privacidad');
      const m = await M.createMerchant(req.body);
      const { csrf } = S.createSession(res, m.id);
      if (req.body.catalog?.trim()) {
        const raw = String(req.body.catalog).slice(0, 4000);
        return res.send(V.catalogConfirmPage(M.sanitizeProducts(await parseCatalog({ text: raw })), { csrf, raw }));
      }
      res.redirect(303, '/panel?ok=' + encodeURIComponent('¡Tu tienda está lista! Comparte el link con tus clientes.'));
    } catch (e) {
      res.status(400).send(V.signupPage({ error: errMessage(e), values: req.body }));
    }
  });

  // ---------- Acceso al panel: código de 6 dígitos por Telegram o link mágico de un solo uso ----------
  app.get('/entrar', (_req, res) => res.send(V.loginPage()));
  app.post('/entrar', S.rateLimit('login', 5, 10 * MIN), (req, res) => {
    const slug = String(req.body.slug || '').trim().toLowerCase().replace(/^.*\/t\//, '');
    const m = M.getMerchantBySlug(slug);
    if (!m) return res.status(404).send(V.loginPage({ slug, error: 'No encontramos esa tienda.' }));
    const code = S.createLoginCode(m.id, 'OTP');
    if (m.telegram_chat_id && config.telegram.token) {
      bus.emit('login.otp', { merchant: m, code });
      return res.send(V.loginPage({ step: 'code', slug, notice: 'Te enviamos un código a tu Telegram. Vence en 10 minutos.' }));
    }
    // Solo en modo demo sin bot se muestra el código en pantalla. En modo real nunca.
    if (isMock() && !config.telegram.token) return res.send(V.loginPage({ step: 'code', slug, demoCode: code }));
    return res.status(400).send(V.loginPage({ slug, error: 'Esta tienda no tiene Telegram vinculado. Escríbele al bot desde el chat con el que la registraste.' }));
  });
  app.post('/entrar/codigo', S.rateLimit('otp', 10, 10 * MIN), (req, res) => {
    const slug = String(req.body.slug || '');
    const m = M.getMerchantBySlug(slug);
    const id = m && S.consumeLoginCode('OTP', req.body.code, m.id);
    if (!id) return res.status(401).send(V.loginPage({ step: 'code', slug, error: 'Código incorrecto o vencido.' }));
    S.createSession(res, id);
    res.redirect(303, '/panel');
  });
  app.get('/entrar/m/:token', S.rateLimit('magic', 10, 10 * MIN), (req, res) => {
    const id = S.consumeLoginCode('MAGIC', req.params.token);
    if (!id) return res.status(401).send(V.messagePage('Link vencido', 'Este link ya se usó o venció. Pide otro con /panel en el bot.', { link: '/entrar', linkText: 'Entrar con código' }));
    S.createSession(res, id);
    res.redirect(303, '/panel');
  });

  // ---------- Tienda pública ----------
  app.get('/t/:slug', (req, res) => {
    const m = M.getMerchantBySlug(req.params.slug);
    if (!m) return res.status(404).send(V.messagePage('No encontrada', 'Esta tienda no existe.'));
    res.send(V.storePage(m, M.listProducts(m.id), { blocked: M.cannotSell(m) }));
  });

  app.get('/t/:slug/reportar', (req, res) => {
    const m = M.getMerchantBySlug(req.params.slug);
    if (!m) return res.status(404).send(V.messagePage('No encontrada', 'Esta tienda no existe.'));
    res.send(V.reportPage(m));
  });
  app.post('/t/:slug/reportar', S.rateLimit('report', 3, HOUR), (req, res) => {
    const m = M.getMerchantBySlug(req.params.slug);
    if (!m) return res.status(404).send(V.messagePage('No encontrada', 'Esta tienda no existe.'));
    if (!String(req.body.reason || '').trim()) return res.status(400).send(V.reportPage(m, { error: 'Cuéntanos qué pasó' }));
    const r = M.reportMerchant(m.id, hmac(`ip:${req.ip}`), req.body.reason);
    bus.emit('merchant.reported', { merchant: m, ...r });
    res.send(V.reportPage(m, { done: true }));
  });

  app.post('/api/orders', S.rateLimit('orders', 10, MIN), async (req, res) => {
    try {
      const m = M.getMerchantBySlug(String(req.body.slug || ''));
      if (!m) return res.status(404).json({ error: 'Tienda no encontrada' });
      const o = await O.createOrder({ merchantId: m.id, items: req.body.items, method: req.body.method, phone: req.body.phone, channel: 'web', customerId: req.ip });
      res.status(201).json(O.publicOrder(o));
    } catch (e) {
      res.status(e instanceof M.ValidationError ? 400 : 502).json({ error: errMessage(e) });
    }
  });

  app.get('/api/orders/:code', S.rateLimit('order-status', 60, MIN), (req, res) => {
    const o = O.getOrderByCode(req.params.code);
    if (!o) return res.status(404).json({ error: 'No encontrado' });
    res.json(O.publicOrder(o));
  });

  // Botón "Ya pagué": consulta a Pey por si el webhook no llegó.
  app.post('/api/orders/:code/verificar', S.rateLimit('order-check', 6, MIN), async (req, res) => {
    const o = O.getOrderByCode(req.params.code);
    if (!o) return res.status(404).json({ error: 'No encontrado' });
    try {
      const r = await O.reconcileWithPey(o);
      res.json(O.publicOrder(r.order || O.getOrderById(o.id)));
    } catch (e) {
      res.status(502).json({ ...O.publicOrder(o), error: errMessage(e) });
    }
  });

  app.get('/p/:code', (req, res) => {
    const o = O.getOrderByCode(req.params.code);
    if (!o) return res.status(404).send(V.messagePage('No encontrado', 'Este cobro no existe.'));
    res.send(V.payPage(o, M.getMerchantById(o.merchant_id)));
  });

  // ---------- Panel del comercio (sesión con cookie httpOnly + CSRF) ----------
  const auth = S.requireSession(M.getMerchantById);
  const back = (res, msg) => res.redirect(303, `/panel${msg ? `?ok=${encodeURIComponent(msg)}` : ''}`);
  const renderPanel = (req, flash) => V.panelPage(req.merchant, {
    products: M.listProducts(req.merchant.id), orders: O.listOrders(req.merchant.id), payments: O.listPayments(req.merchant.id),
    summary: M.salesSummary(req.merchant.id), storeUrl: storeUrl(req.merchant), botUrl: botStoreUrl(req.merchant),
    linkUrl: config.telegram.botUsername ? '/panel/vincular-telegram' : '', flash, csrf: req.csrf,
  });

  app.get('/panel', auth, (req, res) => res.send(renderPanel(req, req.query.ok)));

  app.get('/panel/vincular-telegram', auth, (req, res) => {
    if (!config.telegram.botUsername) return back(res, 'No hay bot de Telegram configurado');
    const token = S.createLoginCode(req.merchant.id, 'LINK_TELEGRAM');
    res.redirect(303, `https://t.me/${config.telegram.botUsername}?start=v_${token}`);
  });

  app.post('/panel/productos/revisar', auth, async (req, res) => {
    const raw = String(req.body.catalog || '').slice(0, 4000);
    res.send(V.catalogConfirmPage(M.sanitizeProducts(await parseCatalog({ text: raw })), { csrf: req.csrf, raw }));
  });

  app.post('/panel/productos', auth, (req, res) => {
    const count = Math.min(100, Number(req.body.count) || 0);
    const products = [];
    for (let i = 0; i < count; i++) {
      if (req.body[`keep_${i}`]) products.push({ name: req.body[`name_${i}`], price: req.body[`price_${i}`] });
    }
    const added = M.addProducts(req.merchant.id, products);
    back(res, `${added.length} producto(s) publicado(s)`);
  });

  app.post('/panel/productos/:id/precio', auth, (req, res) => {
    try { M.updatePrice(req.merchant.id, Number(req.params.id), req.body.price); back(res, 'Precio actualizado'); } catch (e) { back(res, errMessage(e)); }
  });

  app.post('/panel/productos/:id/borrar', auth, (req, res) => {
    M.deactivateProduct(req.merchant.id, Number(req.params.id));
    back(res, 'Producto quitado');
  });

  app.post('/panel/estado', auth, async (req, res) => {
    try { const m = await M.refreshCodiStatus(req.merchant); back(res, `Estado CoDi: ${m.codi_status}`); } catch (e) { back(res, errMessage(e)); }
  });

  app.post('/panel/abierto', auth, (req, res) => {
    M.setOpen(req.merchant.id, req.body.open === '1');
    back(res, req.body.open === '1' ? 'Tienda abierta: ya puedes recibir pedidos' : 'Tienda cerrada: no se aceptan pedidos nuevos');
  });

  app.post('/panel/cobro', auth, async (req, res) => {
    try {
      const o = await O.createOrder({ merchantId: req.merchant.id, amount: req.body.amount, concept: req.body.concept, channel: 'mostrador' });
      res.redirect(303, `/p/${o.code}`);
    } catch (e) { back(res, errMessage(e)); }
  });

  app.post('/panel/pedidos/:code/estado', auth, (req, res) => {
    try { O.setFulfillment(req.merchant.id, req.params.code, req.body.state); back(res); } catch (e) { back(res, errMessage(e)); }
  });

  app.get('/panel/qr-mostrador', auth, async (req, res) => {
    try { res.send(V.counterQrPage(req.merchant, await O.getOrCreateStaticQr(req.merchant.id))); } catch (e) { back(res, errMessage(e)); }
  });

  app.post('/salir', auth, (req, res) => { S.destroySession(req, res); res.redirect(303, '/'); });

  // ---------- Solo modo demo: simula el webhook de Pey ----------
  app.post('/dev/simulate-payment/:code', S.rateLimit('sim', 30, MIN), (req, res) => {
    if (!isMock()) return res.status(404).end();
    const o = O.getOrderByCode(req.params.code);
    if (!o) return res.status(404).json({ error: 'No encontrado' });
    res.json(simulatePayment(o));
  });

  app.use((_req, res) => res.status(404).send(V.messagePage('No encontrado', 'La página no existe.')));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    console.error('[http]', err);
    res.status(err.status === 400 || err.type === 'entity.too.large' ? 400 : 500).send(V.messagePage('Error', 'No pudimos procesar la solicitud.'));
  });
  return app;
}
