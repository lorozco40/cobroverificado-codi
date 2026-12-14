import express from 'express';
import { config, isMock } from './config.js';
import * as M from './merchants.js';
import * as O from './orders.js';
import { parseCatalog } from './ai.js';
import { verify, handleEvent, simulatePayment, SignatureError } from './webhooks.js';
import { PeyError } from './pey.js';
import * as V from './views.js';

export const storeUrl = (m) => `${config.baseUrl}/t/${m.slug}`;
export const panelUrl = (m) => `${config.baseUrl}/panel/${m.panel_token}`;
export const botStoreUrl = (m) => (config.telegram.botUsername ? `https://t.me/${config.telegram.botUsername}?start=t_${m.slug}` : '');

function errMessage(e) {
  if (e instanceof M.ValidationError) return e.message;
  if (e instanceof PeyError) return `Pey: ${e.message}`;
  console.error(e);
  return 'Ocurrió un error, intenta de nuevo';
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  // El webhook necesita el cuerpo sin procesar para validar la firma: va antes de express.json().
  app.post('/webhooks/pey', express.raw({ type: '*/*', limit: '1mb' }), (req, res) => {
    const raw = req.body?.toString('utf8') || '';
    try {
      const evt = verify(raw, req.headers);
      const result = handleEvent(req.headers['webhook-id'], evt);
      res.json({ received: true, ...result });
    } catch (e) {
      if (e instanceof SignatureError) return res.status(401).json({ error: e.message });
      console.error('[webhook]', e);
      res.status(500).json({ error: 'error procesando webhook' });
    }
  });

  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));

  app.get('/health', (_req, res) => res.json({ ok: true, mock: isMock() }));
  app.get('/', (_req, res) => res.send(V.homePage()));

  // ---------- Alta de comercio ----------
  app.get('/alta', (_req, res) => res.send(V.signupPage()));
  app.post('/alta', async (req, res) => {
    try {
      const m = await M.createMerchant(req.body);
      if (req.body.catalog) M.addProducts(m.id, await parseCatalog({ text: req.body.catalog }));
      res.redirect(303, `/panel/${m.panel_token}?nuevo=1`);
    } catch (e) {
      res.status(400).send(V.signupPage({ error: errMessage(e), values: req.body }));
    }
  });

  // ---------- Tienda pública ----------
  app.get('/t/:slug', (req, res) => {
    const m = M.getMerchantBySlug(req.params.slug);
    if (!m) return res.status(404).send(V.messagePage('No encontrada', 'Esta tienda no existe.'));
    res.send(V.storePage(m, M.listProducts(m.id)));
  });

  app.post('/api/orders', async (req, res) => {
    try {
      const m = M.getMerchantBySlug(String(req.body.slug || ''));
      if (!m) return res.status(404).json({ error: 'Tienda no encontrada' });
      if (m.codi_status !== 'ACTIVE') return res.status(409).json({ error: 'El comercio aún no tiene CoDi activo' });
      const o = await O.createOrder({ merchantId: m.id, items: req.body.items, method: req.body.method, phone: req.body.phone, channel: 'web' });
      res.status(201).json(O.publicOrder(o));
    } catch (e) {
      res.status(e instanceof M.ValidationError ? 400 : 502).json({ error: errMessage(e) });
    }
  });

  app.get('/api/orders/:code', (req, res) => {
    const o = O.getOrderByCode(req.params.code);
    if (!o) return res.status(404).json({ error: 'No encontrado' });
    res.json(O.publicOrder(o));
  });

  app.get('/p/:code', (req, res) => {
    const o = O.getOrderByCode(req.params.code);
    if (!o) return res.status(404).send(V.messagePage('No encontrado', 'Este cobro no existe.'));
    res.send(V.payPage(o, M.getMerchantById(o.merchant_id)));
  });

  // ---------- Panel del comercio (acceso por token secreto en el link) ----------
  const withMerchant = (req, res, next) => {
    const m = M.getMerchantByToken(req.params.token);
    if (!m) return res.status(404).send(V.messagePage('Panel no encontrado', 'Revisa tu link de acceso.'));
    req.merchant = m;
    next();
  };

  const renderPanel = (m, flash) => V.panelPage(m, {
    products: M.listProducts(m.id), orders: O.listOrders(m.id), summary: M.salesSummary(m.id),
    storeUrl: storeUrl(m), botUrl: botStoreUrl(m), flash,
  });

  app.get('/panel/:token', withMerchant, (req, res) => {
    res.send(renderPanel(req.merchant, req.query.nuevo ? '¡Tu tienda está lista! Comparte el link con tus clientes.' : req.query.ok));
  });

  app.post('/panel/:token/productos', withMerchant, async (req, res) => {
    const added = M.addProducts(req.merchant.id, await parseCatalog({ text: req.body.catalog }));
    res.redirect(303, `/panel/${req.merchant.panel_token}?ok=${encodeURIComponent(`${added.length} producto(s) agregado(s)`)}`);
  });

  app.post('/panel/:token/productos/:id/borrar', withMerchant, (req, res) => {
    M.deactivateProduct(req.merchant.id, Number(req.params.id));
    res.redirect(303, `/panel/${req.merchant.panel_token}`);
  });

  app.post('/panel/:token/estado', withMerchant, async (req, res) => {
    try {
      const m = await M.refreshCodiStatus(req.merchant);
      res.redirect(303, `/panel/${m.panel_token}?ok=${encodeURIComponent(`Estado CoDi: ${m.codi_status}`)}`);
    } catch (e) {
      res.status(502).send(renderPanel(req.merchant, errMessage(e)));
    }
  });

  app.post('/panel/:token/cobro', withMerchant, async (req, res) => {
    try {
      const o = await O.createOrder({ merchantId: req.merchant.id, amount: req.body.amount, concept: req.body.concept, channel: 'mostrador' });
      res.redirect(303, `/p/${o.code}`);
    } catch (e) {
      res.status(400).send(renderPanel(req.merchant, errMessage(e)));
    }
  });

  // ---------- Solo modo demo: simula el webhook de Pey ----------
  app.post('/dev/simulate-payment/:code', (req, res) => {
    if (!isMock()) return res.status(404).end();
    const o = O.getOrderByCode(req.params.code);
    if (!o) return res.status(404).json({ error: 'No encontrado' });
    const result = simulatePayment(o);
    res.json(result);
  });

  app.use((_req, res) => res.status(404).send(V.messagePage('No encontrado', 'La página no existe.')));
  return app;
}
