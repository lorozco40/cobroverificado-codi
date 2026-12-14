import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, isMock } from './config.js';
import * as M from './merchants.js';
import * as O from './orders.js';
import { parseCatalog } from './ai.js';
import { verify, handleEvent, simulatePayment, canSimulate, recentEvents, SignatureError } from './webhooks.js';
import { PeyError } from './pey.js';
import { hmac } from './crypto.js';
import { bus } from './events.js';
import * as S from './security.js';
import * as V from './views.js';
import * as L from './paymentLinks.js';
import * as T from './tickets.js';
import * as P from './protection.js';
import { getDb } from './db.js';
import { storeUrl, storeChatLinks, linkChatUrls, onboardingLinks } from './links.js';
import { handle as handleChat, hasChannel } from './engine.js';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');


function errMessage(e) {
  if (e instanceof M.ValidationError) return e.message;
  if (e instanceof PeyError) return e.status === 429 ? 'Hay mucha demanda, intenta en unos segundos.' : `Pey: ${e.message}`;
  console.error(e);
  return 'Ocurrió un error, intenta de nuevo';
}

const MIN = 60_000;
const HOUR = 60 * MIN;

/** whatsapp: adaptador de WhatsApp Cloud API (opcional). */
export function createApp({ whatsapp } = {}) {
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

  // ---------- WhatsApp Cloud API ----------
  app.get('/webhooks/whatsapp', (req, res) => {
    const challenge = whatsapp?.verifySubscription(req.query);
    return challenge != null ? res.type('text/plain').send(challenge) : res.sendStatus(403);
  });
  app.post('/webhooks/whatsapp', S.rateLimit('wa-webhook', 1200, MIN), express.raw({ type: '*/*', limit: '512kb' }), (req, res) => {
    if (!whatsapp) return res.sendStatus(404);
    if (!whatsapp.verifySignature(req.body, req.get('x-hub-signature-256'))) return res.sendStatus(401);
    let body;
    try { body = JSON.parse(req.body.toString('utf8')); } catch { return res.sendStatus(400); }
    res.sendStatus(200); // Meta reintenta si no respondemos rápido; procesamos después.
    const db = getDb();
    for (const evt of whatsapp.parseWebhook(body)) {
      // Meta puede entregar el mismo mensaje más de una vez: deduplicamos por id.
      const r = db.prepare('INSERT OR IGNORE INTO webhook_events (webhook_id, type, payload) VALUES (?, ?, ?)').run(evt.id, `wa.${evt.type}`, '{}');
      if (r.changes) handleChat(evt).catch((e) => console.error('[wa]', e));
    }
  });

  app.use(express.json({ limit: '50kb' }));
  app.use(express.urlencoded({ extended: false, limit: '50kb' }));

  app.get('/favicon.ico', (_req, res) => res.status(204).end());
  app.get('/health', (_req, res) => res.json({ ok: true, mock: isMock() }));
  app.get('/', (_req, res) => res.send(V.homePage(onboardingLinks())));
  app.get('/privacidad', (_req, res) => res.send(V.privacyPage()));

  // ---------- Demo pública para el jurado ----------
  app.get('/demo', (_req, res) => {
    const m = config.demo.enabled && M.getMerchantBySlug(config.demo.slug);
    if (!m) return res.status(404).send(V.messagePage('Demo no disponible', 'La demo pública no está activa en este servidor.'));
    res.send(V.demoPage(m, { links: L.listLinks(m.id), shows: T.listEvents(m.id), chat: storeChatLinks(m), mock: isMock(), simulation: config.demo.simulation }));
  });
  app.post('/demo/panel', S.rateLimit('demo-panel', 20, 10 * MIN), (_req, res) => {
    const m = config.demo.enabled && M.getMerchantBySlug(config.demo.slug);
    if (!m) return res.status(404).end();
    S.createSession(res, m.id, { readOnly: true });
    res.redirect(303, _req.body?.to === 'vender' ? '/panel/vender' : '/panel');
  });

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
    if (m.chat_id && hasChannel(m.chat_id)) {
      bus.emit('login.otp', { merchant: m, code });
      const canal = m.chat_id.startsWith('wa:') ? 'WhatsApp' : 'Telegram';
      return res.send(V.loginPage({ step: 'code', slug, notice: `Te enviamos un código a tu ${canal}. Vence en 10 minutos. Si no llega, escribe "panel" al bot y te mando un link de acceso.` }));
    }
    // Solo en modo demo sin canales de chat se muestra el código en pantalla. En modo real nunca.
    if (isMock() && !whatsapp && !config.telegram.token) return res.send(V.loginPage({ step: 'code', slug, demoCode: code }));
    return res.status(400).send(V.loginPage({ slug, error: 'Esta tienda no tiene un chat vinculado. Escríbele al bot desde el número con el que la registraste.' }));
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
    res.send(V.storePage(m, M.listProducts(m.id), { blocked: M.cannotSell(m), chat: storeChatLinks(m) }));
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

  // ---------- Eventos: la entrada se habilita al recibir el pago ----------
  app.get('/e/:code', (req, res) => {
    const ev = T.getEventByCode(req.params.code);
    if (!ev || !ev.active) return res.status(404).send(V.messagePage('Evento no disponible', 'Este evento ya no está a la venta.'));
    const m = M.getMerchantById(ev.merchant_id);
    res.send(V.eventPage(ev, m, { stats: T.eventStats(ev.id), blocked: M.cannotSell(m) }));
  });
  app.post('/e/:code', S.rateLimit('tickets-buy', 10, MIN), async (req, res) => {
    const ev = T.getEventByCode(req.params.code);
    if (!ev) return res.status(404).send(V.messagePage('Evento no disponible', 'Este evento ya no está a la venta.'));
    const m = M.getMerchantById(ev.merchant_id);
    try {
      const order = await T.buyTickets(req.params.code, { qty: req.body.qty, holderName: req.body.holderName, method: req.body.method, phone: req.body.phone, customerId: req.ip });
      res.redirect(303, `/p/${order.code}`);
    } catch (e) {
      res.status(400).send(V.eventPage(ev, m, { stats: T.eventStats(ev.id), error: errMessage(e), values: req.body }));
    }
  });

  // Boleto: público con su token secreto (va dentro del QR).
  app.get('/boleto/:token', async (req, res) => {
    const t = T.getTicket(req.params.token);
    if (!t) return res.status(404).send(V.messagePage('Boleto no encontrado', 'Revisa el link de tu boleto.'));
    const ev = T.getEventById(t.event_id);
    res.send(V.ticketPage(t, ev, M.getMerchantById(ev.merchant_id), { qr: await T.ticketQr(t.token), of: O.getOrderById(t.order_id).qty }));
  });

  // Puerta: link secreto por evento para el personal; escanea con la cámara del celular.
  app.get('/puerta/:door', (req, res) => {
    const ev = T.getEventByDoorToken(req.params.door);
    if (!ev) return res.status(404).send(V.messagePage('Puerta no encontrada', 'Pide al organizador el link de la puerta.'));
    res.send(V.doorPage(ev, { stats: T.eventStats(ev.id), door: req.params.door }));
  });
  app.post('/api/puerta/:door/checkin', S.rateLimit('checkin', 120, MIN), (req, res) => {
    const ev = T.getEventByDoorToken(req.params.door);
    if (!ev) return res.status(401).json({ error: 'Puerta inválida' });
    res.json({ ...T.checkIn(ev.id, req.body.code), stats: T.eventStats(ev.id) });
  });

  // ---------- Links de pago (un solo cobro, reutilizable) ----------
  app.get('/l/:code', (req, res) => {
    const link = L.getLinkByCode(req.params.code);
    if (!link || !link.active) return res.status(404).send(V.messagePage('Link no disponible', 'Este link de pago ya no está activo.'));
    const m = M.getMerchantById(link.merchant_id);
    res.send(V.paymentLinkPage(link, m, { blocked: M.cannotSell(m) }));
  });
  app.post('/l/:code', S.rateLimit('link-pay', 10, MIN), async (req, res) => {
    const link = L.getLinkByCode(req.params.code);
    if (!link) return res.status(404).send(V.messagePage('Link no disponible', 'Este link de pago ya no está activo.'));
    const m = M.getMerchantById(link.merchant_id);
    try {
      const { order } = await L.payLink(req.params.code, { method: req.body.method, phone: req.body.phone, payerName: req.body.payerName, customerId: req.ip });
      res.redirect(303, `/p/${order.code}`);
    } catch (e) {
      res.status(400).send(V.paymentLinkPage(link, m, { error: errMessage(e), values: req.body }));
    }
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

  // Comprador en celular: recibir el mismo cobro como notificación CoDi en su app bancaria.
  app.post('/api/orders/:code/push', S.rateLimit('order-push', 5, MIN), async (req, res) => {
    const o = O.getOrderByCode(req.params.code);
    if (!o) return res.status(404).json({ error: 'No encontrado' });
    try {
      const r = await O.sendPushForOrder(o, req.body.phone);
      res.json({ ok: true, last4: r.order.customer_phone_last4 });
    } catch (e) {
      if (e instanceof M.ValidationError) return res.status(400).json({ error: errMessage(e) });
      // Respaldo: si Pey no pudo enviar el push, el comprador no se queda atorado.
      res.status(502).json({ error: 'No pudimos enviar el cobro a tu celular. Descarga el QR y ábrelo desde tu app bancaria, o comparte este link con quien vaya a pagar.' });
    }
  });

  // ---------- Protección al comprador ----------
  app.post('/api/orders/:code/recibido', S.rateLimit('buyer-action', 10, MIN), (req, res) => {
    try { res.json(O.publicOrder(P.buyerConfirmReceived(req.params.code, S.parseCookies(req.headers.cookie)))); } catch (e) { res.status(400).json({ error: errMessage(e) }); }
  });
  app.post('/api/orders/:code/reclamo', S.rateLimit('buyer-action', 10, MIN), (req, res) => {
    try { res.json(O.publicOrder(P.openDispute(req.params.code, S.parseCookies(req.headers.cookie), req.body.reason))); } catch (e) { res.status(400).json({ error: errMessage(e) }); }
  });

  // Imagen del QR para descargar o compartir (algunas apps bancarias leen QR desde la galería).
  app.get('/p/:code/qr.png', (req, res) => {
    const o = O.getOrderByCode(req.params.code);
    if (!o?.qr_image) return res.status(404).end();
    res.type('png').set('Content-Disposition', `inline; filename="cobro-${o.code}.png"`).send(Buffer.from(o.qr_image.split(',')[1], 'base64'));
  });

  app.get('/p/:code', async (req, res) => {
    const o = O.getOrderByCode(req.params.code);
    if (!o) return res.status(404).send(V.messagePage('No encontrado', 'Este cobro no existe.'));
    const tickets = o.event_id ? await Promise.all(T.ticketsForOrder(o.id).map(async (t) => ({ ...t, qr: await T.ticketQr(t.token) }))) : [];
    const sess = S.loadSession(req);
    const buyer = P.resolveBuyer(o, S.parseCookies(req.headers.cookie), { isMerchantSession: sess?.merchant_id === o.merchant_id });
    if (buyer.setCookie) {
      const secure = config.baseUrl.startsWith('https://') ? '; Secure' : '';
      res.setHeader('Set-Cookie', `${P.buyerCookieName(o.code)}=${buyer.setCookie}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 86400}${secure}`);
    }
    res.send(V.payPage(O.getOrderById(o.id), M.getMerchantById(o.merchant_id), {
      simulate: canSimulate(o), tickets, event: o.event_id ? T.getEventById(o.event_id) : null,
      isBuyer: buyer.isBuyer, claimedElsewhere: buyer.claimedElsewhere, rep: P.reputation(o.merchant_id),
    }));
  });

  // ---------- Panel del comercio (sesión con cookie httpOnly + CSRF) ----------
  const auth = S.requireSession(M.getMerchantById);
  const back = (res, msg) => res.redirect(303, `/panel${msg ? `?ok=${encodeURIComponent(msg)}` : ''}`);
  const renderPanel = (req, flash) => V.panelPage(req.merchant, {
    products: M.listProducts(req.merchant.id), orders: O.listOrders(req.merchant.id), payments: O.listPayments(req.merchant.id),
    summary: M.salesSummary(req.merchant.id), storeUrl: storeUrl(req.merchant), chat: storeChatLinks(req.merchant),
    canLink: { wa: !!config.whatsapp.number, tg: !!config.telegram.botUsername }, links: L.listLinks(req.merchant.id), flash, csrf: req.csrf,
    readOnly: req.readOnly, events: recentEvents(req.merchant.id), shows: T.listEvents(req.merchant.id),
  });

  app.get('/panel', auth, (req, res) => res.send(renderPanel(req, req.query.ok)));

  // Registro en vivo de los webhooks de Pey de este comercio (el panel lo consulta cada 3 s).
  app.get('/panel/eventos', auth, (req, res) => res.json({ events: recentEvents(req.merchant.id) }));

  // Vincula el chat (WhatsApp o Telegram) del comercio con un token de un solo uso.
  app.get('/panel/vincular/:canal', auth, (req, res) => {
    const url = linkChatUrls(S.createLoginCode(req.merchant.id, 'LINK_TELEGRAM'))[req.params.canal === 'tg' ? 'tg' : 'wa'];
    if (!url) return back(res, 'Ese canal no está configurado');
    res.redirect(303, url);
  });

  app.post('/panel/eventos', auth, (req, res) => {
    try { T.createEvent(req.merchant.id, req.body); back(res, 'Evento creado: comparte su página y el link de la puerta con tu personal'); } catch (e) { back(res, errMessage(e)); }
  });
  app.post('/panel/eventos/:id/borrar', auth, (req, res) => { T.deactivateEvent(req.merchant.id, Number(req.params.id)); back(res, 'Evento cerrado'); });

  app.post('/panel/links', auth, (req, res) => {
    try { L.createLink(req.merchant.id, { title: req.body.title, amount: req.body.amount }); back(res, 'Link de pago creado: compártelo por WhatsApp o redes'); } catch (e) { back(res, errMessage(e)); }
  });
  app.post('/panel/links/:id/borrar', auth, (req, res) => { L.deactivateLink(req.merchant.id, Number(req.params.id)); back(res, 'Link desactivado'); });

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

  // ---------- Modo vendedor: cobrar, compartir el link y entregar cuando se pone verde ----------
  app.get('/panel/vender', auth, (req, res) => res.send(V.sellPage(req.merchant, { csrf: req.csrf, recent: O.listOrders(req.merchant.id, 8).filter((o) => o.kind === 'CHARGE') })));

  app.post('/panel/cobro', auth, async (req, res) => {
    try {
      const what = String(req.body.concept || '').trim();
      const total = Number(req.body.amount);
      const opts = { merchantId: req.merchant.id, channel: 'vendedor', expirationSeconds: req.body.vigencia };
      let o;
      if (req.body.modo === 'anticipo') {
        const dep = Number(req.body.anticipo);
        if (!(dep >= 1) || !(dep < total)) throw new M.ValidationError('El anticipo debe ser de al menos $1 y menor que el total');
        const concept = [`Anticipo ${what}`, req.body.customer].map((x) => String(x || '').trim()).filter(Boolean).join(' - ');
        o = await O.createOrder({ ...opts, amount: dep, concept, balanceAmount: total - dep });
      } else {
        const concept = [what, req.body.customer].map((x) => String(x || '').trim()).filter(Boolean).join(' - ') || undefined;
        o = await O.createOrder({ ...opts, amount: total, concept });
      }
      res.redirect(303, `/panel/cobro/${o.code}`);
    } catch (e) {
      if (req.get('referer')?.includes('/panel/vender')) return res.status(400).send(V.sellPage(req.merchant, { csrf: req.csrf, error: errMessage(e), values: req.body, recent: [] }));
      back(res, errMessage(e));
    }
  });

  app.get('/panel/cobro/:code', auth, (req, res) => {
    const o = O.getOrderByCode(req.params.code);
    if (!o || o.merchant_id !== req.merchant.id) return back(res, 'Cobro no encontrado');
    res.send(V.sellerChargePage(o, req.merchant, { simulate: canSimulate(o), csrf: req.csrf, flash: req.query.ok }));
  });
  app.post('/panel/cobro/:code/entregar', auth, (req, res) => {
    try { P.confirmDeliveryWithPin(req.merchant.id, req.params.code, req.body.pin); res.redirect(303, `/panel/cobro/${req.params.code}?ok=${encodeURIComponent('Entrega confirmada con el código del comprador')}`); } catch (e) { res.redirect(303, `/panel/cobro/${req.params.code}?ok=${encodeURIComponent(errMessage(e))}`); }
  });
  app.post('/panel/cobro/:code/resto', auth, async (req, res) => {
    try { const b = await O.createBalanceCharge(req.merchant.id, req.params.code); res.redirect(303, `/panel/cobro/${b.code}`); } catch (e) { res.redirect(303, `/panel/cobro/${req.params.code}?ok=${encodeURIComponent(errMessage(e))}`); }
  });
  app.post('/panel/cobro/:code/resolver', auth, (req, res) => {
    try { P.resolveDispute(req.merchant.id, req.params.code); res.redirect(303, `/panel/cobro/${req.params.code}?ok=${encodeURIComponent('Reclamo marcado como resuelto')}`); } catch (e) { back(res, errMessage(e)); }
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
    const o = O.getOrderByCode(req.params.code);
    if (!o || !canSimulate(o)) return res.status(404).json({ error: 'No encontrado' });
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
