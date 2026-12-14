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
