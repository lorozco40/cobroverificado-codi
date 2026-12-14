// Pruebas HTTP de punta a punta sobre la app real (puerto efímero).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';

config.pey.apiKey = '';
config.ai.provider = 'none';
config.appSecret = 'secreto-de-pruebas';
config.telegram.token = '';
const { resetDb } = await import('../src/db.js');
const { createApp } = await import('../src/app.js');
const M = await import('../src/merchants.js');

let server;
let base;
before(async () => {
  resetDb();
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const form = (obj) => new URLSearchParams(obj).toString();
const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: form(body) });

test('headers de seguridad presentes', async () => {
  const r = await fetch(base + '/');
  const csp = r.headers.get('content-security-policy');
  assert.match(csp, /script-src 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(r.headers.get('x-powered-by'), null);
  assert.ok(!(await r.text()).includes('<script>'), 'no debe haber scripts en línea');
});

test('alta → sesión → panel; CSRF obligatorio; login con código', async () => {
  const r = await post('/alta', { name: 'Cafe Prueba', ownerName: 'Ana', clabe: config.pey.testClabe, accept: '1', catalog: 'Americano $35, Capuchino 45' });
  assert.equal(r.status, 200);
  const cookie = r.headers.get('set-cookie').split(';')[0];
  assert.match(r.headers.get('set-cookie'), /HttpOnly/);
  assert.match(r.headers.get('set-cookie'), /SameSite=Lax/);
  const html = await r.text();
  assert.match(html, /Revisa antes de publicar/);
  const csrf = html.match(/name="_csrf" value="([^"]+)"/)[1];

  // Sin token CSRF: rechazado
  assert.equal((await post('/panel/productos', { count: '1', keep_0: '1', name_0: 'X', price_0: '10' }, { cookie })).status, 403);
  // Con token: publica
  const ok = await post('/panel/productos', { _csrf: csrf, count: '2', keep_0: '1', name_0: 'Americano', price_0: '35', name_1: 'Capuchino', price_1: '45' }, { cookie });
  assert.equal(ok.status, 303);
  const m = M.getMerchantBySlug('cafe-prueba');
  assert.deepEqual(M.listProducts(m.id).map((p) => p.name), ['Americano']);

  // Panel sin sesión → login
  assert.equal((await fetch(base + '/panel', { redirect: 'manual' })).headers.get('location'), '/entrar');

  // Login con código (modo demo sin bot muestra el código en pantalla)
  const step1 = await (await post('/entrar', { slug: 'cafe-prueba' })).text();
  const code = step1.match(/tu código es <b>(\d{6})<\/b>/)[1];
  assert.equal((await post('/entrar/codigo', { slug: 'cafe-prueba', code: '000000' === code ? '111111' : '000000' })).status, 401);
  const login = await post('/entrar/codigo', { slug: 'cafe-prueba', code });
  assert.equal(login.headers.get('location'), '/panel');
  const panel = await fetch(base + '/panel', { headers: { cookie: login.headers.get('set-cookie').split(';')[0] } });
  assert.match(await panel.text(), /Cafe Prueba/);
});

test('pedido web, simulación de pago y límite de uso', async () => {
  const m = await M.createMerchant({ name: 'Tacos HTTP', ownerName: 'Luis', clabe: config.pey.testClabe });
  const [p] = M.addProducts(m.id, [{ name: 'Taco', price: 25 }]);
  const mk = () => fetch(base + '/api/orders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug: m.slug, items: [{ productId: p.id, qty: 2 }] }) });
  const r = await mk();
  assert.equal(r.status, 201);
  const o = await r.json();
  assert.equal(o.total, 50);
  await fetch(base + `/dev/simulate-payment/${o.code}`, { method: 'POST' });
  assert.equal((await (await fetch(base + `/api/orders/${o.code}`)).json()).status, 'PAID');

  // Límite: 10 pedidos por minuto por IP
  const codes = [];
  for (let i = 0; i < 12; i++) codes.push((await mk()).status);
  assert.ok(codes.includes(429), `esperaba 429, obtuve ${codes}`);
});

test('webhook sin firma se rechaza en modo real', async () => {
  config.pey.apiKey = 'clave-falsa';
  try {
    const r = await fetch(base + '/webhooks/pey', { method: 'POST', body: '{"type":"codi.qr.payment_received"}' });
    assert.equal(r.status, 401);
  } finally {
    config.pey.apiKey = '';
  }
});

test('link de pago por HTTP: página pública y cobro con nombre del pagador', async () => {
  const L = await import('../src/paymentLinks.js');
  (await import('../src/orders.js')).expireOrders(new Date(Date.now() + 3_600_000)); // limpia pendientes de pruebas anteriores
  const m = await M.createMerchant({ name: 'Salon Fiestas', ownerName: 'Eva', clabe: config.pey.testClabe });
  const link = L.createLink(m.id, { title: 'Anticipo boda', amount: 1500 });
  const page = await fetch(base + `/l/${link.code}`);
  assert.match(await page.text(), /Anticipo boda/);
  const r = await post(`/l/${link.code}`, { payerName: 'Ana López', method: 'QR' });
  assert.equal(r.status, 303);
  const code = r.headers.get('location').split('/p/')[1];
  const o = await (await fetch(base + `/api/orders/${code}`)).json();
  assert.equal(o.total, 1500);
  assert.equal(o.concept, 'Anticipo boda - Ana López');
});

test('webhook de WhatsApp: verificación, firma y deduplicación', async () => {
  const crypto = await import('node:crypto');
  const { createWhatsApp } = await import('../src/channels/whatsapp.js');
  const wa = createWhatsApp({ token: 'T', phoneNumberId: 'PNID', appSecret: 'sec', verifyToken: 'vt', fetchImpl: async () => new Response('{}') });
  const srv = createApp({ whatsapp: wa }).listen(0);
  await new Promise((r) => srv.once('listening', r));
  const b = `http://127.0.0.1:${srv.address().port}`;
  try {
    assert.equal(await (await fetch(`${b}/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=vt&hub.challenge=42`)).text(), '42');
    assert.equal((await fetch(`${b}/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=no&hub.challenge=42`)).status, 403);
    const body = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: 'PNID' }, messages: [{ id: 'dup1', from: '5215500000001', type: 'text', text: { body: 'hola' } }] } }] }] });
    const sig = 'sha256=' + crypto.createHmac('sha256', 'sec').update(body).digest('hex');
    assert.equal((await fetch(`${b}/webhooks/whatsapp`, { method: 'POST', body, headers: { 'x-hub-signature-256': 'sha256=00' } })).status, 401);
    assert.equal((await fetch(`${b}/webhooks/whatsapp`, { method: 'POST', body, headers: { 'x-hub-signature-256': sig } })).status, 200);
    await fetch(`${b}/webhooks/whatsapp`, { method: 'POST', body, headers: { 'x-hub-signature-256': sig } });
    const { getDb } = await import('../src/db.js');
    assert.equal(getDb().prepare("SELECT COUNT(*) n FROM webhook_events WHERE webhook_id = 'wa:dup1'").get().n, 1);
  } finally { srv.close(); }
});

test('demo del jurado: panel solo lectura, eventos en vivo y simulación solo en la tienda demo', async () => {
  (await import('../src/orders.js')).expireOrders(new Date(Date.now() + 3_600_000));
  const O = await import('../src/orders.js');
  const demo = await M.createMerchant({ name: 'Tienda Demo Jurado', ownerName: 'Luis Orozco', clabe: config.pey.testClabe, useKeyAccount: true });
  const other = await M.createMerchant({ name: 'Otra Tienda Real', ownerName: 'Eva', clabe: config.pey.testClabe });
  assert.equal(demo.bank_account_id, null); // cobra a la cuenta vinculada a la API key
  Object.assign(config.demo, { enabled: true, slug: demo.slug, simulation: true });
  config.pey.apiKey = 'clave-real-ficticia'; // simula modo real: Pey no se llama porque solo usamos órdenes ya creadas
  try {
    assert.equal((await fetch(base + '/demo')).status, 200);
    const r = await post('/demo/panel', {});
    const cookie = r.headers.get('set-cookie').split(';')[0];
    const html = await (await fetch(base + '/panel', { headers: { cookie } })).text();
    assert.match(html, /Demo pública/);
    const csrf = html.match(/name="_csrf" value="([^"]+)"/)[1];
    // Solo lectura: no puede cambiar la tienda
    assert.equal((await post('/panel/abierto', { _csrf: csrf, open: '0' }, { cookie })).status, 403);

    config.pey.apiKey = '';
    const od = await O.createOrder({ merchantId: demo.id, amount: 1 });
    const oo = await O.createOrder({ merchantId: other.id, amount: 1 });
    config.pey.apiKey = 'clave-real-ficticia';
    // En modo real solo la tienda demo puede simular
    assert.equal((await fetch(base + `/dev/simulate-payment/${oo.code}`, { method: 'POST' })).status, 404);
    assert.equal((await fetch(base + `/dev/simulate-payment/${od.code}`, { method: 'POST' })).status, 200);
    const { events } = await (await fetch(base + '/panel/eventos', { headers: { cookie } })).json();
    assert.equal(events[0].type, 'codi.qr.payment_received');
    assert.equal(events[0].order_code, od.code);
    assert.equal(events[0].result.status, 'PAID');
    // La página de pago muestra el beneficiario para verificar (SPEI, 14 de diciembre)
    assert.match(await (await fetch(base + `/p/${oo.code}`)).text(), /Beneficiario: <b>Eva<\/b>/);
  } finally {
    config.pey.apiKey = '';
    Object.assign(config.demo, { enabled: false, simulation: false });
  }
});

test('evento por HTTP: compra → pago → boleto en la página de pago → puerta valida una vez', async () => {
  const T = await import('../src/tickets.js');
  (await import('../src/orders.js')).expireOrders(new Date(Date.now() + 3_600_000));
  const m = await M.createMerchant({ name: 'Foro Musical', ownerName: 'Iván', clabe: config.pey.testClabe });
  const ev = T.createEvent(m.id, { title: 'Concierto de prueba', price: 1, capacity: 10 });
  assert.match(await (await fetch(base + `/e/${ev.code}`)).text(), /Concierto de prueba/);
  const r = await post(`/e/${ev.code}`, { holderName: 'Lucía Mar', qty: '1', method: 'QR' });
  assert.equal(r.status, 303);
  const code = r.headers.get('location').split('/p/')[1];
  assert.match(await (await fetch(base + `/p/${code}`)).text(), /se emite <b>en cuanto Pey confirme el pago/);
  await fetch(base + `/dev/simulate-payment/${code}`, { method: 'POST' });
  const html = await (await fetch(base + `/p/${code}`)).text();
  const token = html.match(/\/boleto\/([\w-]+)/)[1];
  assert.match(await (await fetch(base + `/boleto/${token}`)).text(), /Lucía Mar/);
  const check = (c) => fetch(base + `/api/puerta/${ev.door_token}/checkin`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: c }) }).then((x) => x.json());
  assert.equal((await check(`${config.baseUrl}/boleto/${token}`)).result, 'VALID');
  assert.equal((await check(token)).result, 'USED');
  assert.equal((await fetch(base + '/api/puerta/falso/checkin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401);
  assert.match(await (await fetch(base + `/puerta/${ev.door_token}`)).text(), /Activar cámara/);
});

test('modo vendedor: genera cobro, comparte por WhatsApp, comprador pide push y la pantalla se pone verde', async () => {
  (await import('../src/orders.js')).expireOrders(new Date(Date.now() + 3_600_000));
  const m = await M.createMerchant({ name: 'Vendedor Marketplace', ownerName: 'Rosa', clabe: config.pey.testClabe });
  const S = await import('../src/security.js');
  // sesión del vendedor
  const fakeRes = { headers: {}, setHeader(k, v) { this.headers[k] = v; } };
  const { csrf } = S.createSession(fakeRes, m.id);
  const cookie = fakeRes.headers['Set-Cookie'].split(';')[0];
  assert.match(await (await fetch(base + '/panel/vender', { headers: { cookie } })).text(), /Nuevo cobro/);
  const r = await post('/panel/cobro', { _csrf: csrf, amount: '3000', concept: 'Refrigerador', customer: 'Juan' }, { cookie });
  assert.equal(r.status, 303);
  const code = r.headers.get('location').split('/panel/cobro/')[1];
  const seller = await (await fetch(base + `/panel/cobro/${code}`, { headers: { cookie } })).text();
  assert.match(seller, /ESPERANDO PAGO/);
  assert.match(seller, /wa\.me\/\?text=/);
  // otro comercio no puede ver el cobro
  const other = await M.createMerchant({ name: 'Otro Vendedor', ownerName: 'X', clabe: config.pey.testClabe });
  const r2 = { headers: {}, setHeader(k, v) { this.headers[k] = v; } };
  S.createSession(r2, other.id);
  assert.equal((await fetch(base + `/panel/cobro/${code}`, { headers: { cookie: r2.headers['Set-Cookie'].split(';')[0] }, redirect: 'manual' })).status, 303);
  // comprador en celular: pide el cobro a su app bancaria y descarga el QR
  const push = await fetch(base + `/api/orders/${code}/push`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: '5511112222' }) });
  assert.deepEqual(await push.json(), { ok: true, last4: '2222' });
  assert.equal((await fetch(base + `/p/${code}/qr.png`)).headers.get('content-type'), 'image/png');
  // pago confirmado → verde
  await fetch(base + `/dev/simulate-payment/${code}`, { method: 'POST' });
  assert.match(await (await fetch(base + `/panel/cobro/${code}`, { headers: { cookie } })).text(), /PAGO VERIFICADO/);
  assert.equal((await fetch(base + `/api/orders/${code}/push`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: '5511112222' }) })).status, 400);
});

test('comprador por HTTP: recibe cookie, ve su código tras pagar; el vendedor con sesión no lo ve', async () => {
  (await import('../src/orders.js')).expireOrders(new Date(Date.now() + 3_600_000));
  const O = await import('../src/orders.js');
  const S = await import('../src/security.js');
  const m = await M.createMerchant({ name: 'Venta Segura', ownerName: 'Ana', clabe: config.pey.testClabe });
  const o = await O.createOrder({ merchantId: m.id, amount: 200, concept: 'Bici' });
  const fake = { headers: {}, setHeader(k, v) { this.headers[k] = v; } };
  S.createSession(fake, m.id);
  const sellerCookie = fake.headers['Set-Cookie'].split(';')[0];
  const sv = await fetch(base + `/p/${o.code}`, { headers: { cookie: sellerCookie } });
  assert.equal(sv.headers.get('set-cookie'), null); // el vendedor no reclama el cobro
  const bv = await fetch(base + `/p/${o.code}`);
  const buyerCookie = bv.headers.get('set-cookie').split(';')[0];
  assert.match(await bv.text(), /Tu protección como comprador/);
  await fetch(base + `/dev/simulate-payment/${o.code}`, { method: 'POST' });
  const pin = O.getOrderById(o.id).delivery_pin;
  assert.match(await (await fetch(base + `/p/${o.code}`, { headers: { cookie: buyerCookie } })).text(), new RegExp(`>${pin}<`));
  assert.doesNotMatch(await (await fetch(base + `/p/${o.code}`, { headers: { cookie: sellerCookie } })).text(), new RegExp(`>${pin}<`));
  const r = await fetch(base + `/api/orders/${o.code}/reclamo`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: buyerCookie }, body: JSON.stringify({ reason: 'No me entregó la bici' }) });
  assert.equal((await r.json()).disputeStatus, 'OPEN');
});
