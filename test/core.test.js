import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Webhook } from 'standardwebhooks';
import { config } from '../src/config.js';

// Modo demo, BD en memoria y secreto fijo para todas las pruebas.
config.pey.apiKey = '';
config.pey.webhookSecret = '';
config.ai.provider = 'none';
config.appSecret = 'secreto-de-pruebas';
const { resetDb, getDb } = await import('../src/db.js');
const { isValidClabe } = await import('../src/utils.js');
const { decrypt } = await import('../src/crypto.js');
const { parseCatalogRules, parseOrderRules } = await import('../src/ai.js');
const M = await import('../src/merchants.js');
const O = await import('../src/orders.js');
const W = await import('../src/webhooks.js');
const S = await import('../src/security.js');
const { bus } = await import('../src/events.js');

const CLABE = config.pey.testClabe;
let n = 0;
const newMerchant = async (extra = {}) => {
  const m = await M.createMerchant({ name: `Fonda ${++n}`, ownerName: 'Ana', clabe: CLABE, ...extra });
  return m;
};
const payEvt = (o, amount, tx) => ({ type: 'codi.qr.payment_received', amount, codiQrId: o.pey_id, numRef: o.num_ref, transactionId: tx, datePaid: Math.floor(Date.now() / 1000), metadata: { externalMetadata: { orderCode: o.code } } });

beforeEach(() => { resetDb(); S.resetLimits(); bus.removeAllListeners(); });

// ---------- Validaciones ----------
test('valida CLABE con dígito verificador', () => {
  assert.equal(isValidClabe(CLABE), true);
  assert.equal(isValidClabe('012180015826225714'), false);
  assert.equal(isValidClabe('123'), false);
});

test('arma catálogo y entiende pedidos en lenguaje natural', () => {
  const c = parseCatalogRules('Vendo tacos de pastor a $25, gringas a $60\nQuesadilla 35 pesos; Coca cola: 25.50');
  assert.deepEqual(c.map((p) => [p.name, p.price]), [['Tacos de pastor', 25], ['Gringas', 60], ['Quesadilla', 35], ['Coca cola', 25.5]]);
  const prods = [{ id: 1, name: 'Tacos de pastor' }, { id: 2, name: 'Gringa' }, { id: 3, name: 'Agua de horchata' }];
  assert.deepEqual(parseOrderRules('quiero 3 de pastor y dos gringas', prods).items, [{ productId: 1, qty: 3 }, { productId: 2, qty: 2 }]);
  assert.deepEqual(parseOrderRules('hola buenas', prods).items, []);
});

test('bloquea nombres que suplantan marcas e instituciones', async () => {
  await assert.rejects(() => M.createMerchant({ name: 'OXXO Pagos', ownerName: 'X', clabe: CLABE }), M.ValidationError);
  await assert.rejects(() => M.createMerchant({ name: 'X', ownerName: 'Y', clabe: '111' }), M.ValidationError);
});

test('la CLABE se guarda cifrada', async () => {
  const m = await newMerchant();
  assert.equal(m.clabe_last4, '5713');
  assert.ok(!JSON.stringify(m).includes(CLABE));
  assert.equal(decrypt(m.clabe_enc), CLABE);
});

// ---------- Pagos ----------
test('flujo completo con precios desde la BD e idempotencia', async () => {
  const m = await newMerchant();
  const [taco, agua] = M.addProducts(m.id, [{ name: 'Taco', price: 25 }, { name: 'Agua', price: 20 }]);
  const o = await O.createOrder({ merchantId: m.id, items: [{ productId: taco.id, qty: 3, price: 1 }, { productId: agua.id, qty: 1 }] });
  assert.equal(o.total, 95);
  assert.match(o.qr_image, /^data:image\/png;base64,/);

  let paid = 0;
  bus.on('order.paid', () => paid++);
  assert.equal(W.handleEvent('wh_1', payEvt(o, 95, 'tx1')).status, 'PAID');
  assert.equal(W.handleEvent('wh_1', payEvt(o, 95, 'tx1')).duplicate, true);   // mismo webhook-id
  assert.equal(W.handleEvent('wh_2', payEvt(o, 95, 'tx1')).duplicate, true);   // reintento con otro id, misma transacción
  assert.equal(paid, 1);
  assert.equal(getDb().prepare('SELECT COUNT(*) n FROM payments').get().n, 1);
});

test('un pago menor no marca el pedido como pagado (PARCIAL hasta completar)', async () => {
  const m = await newMerchant();
  const o = await O.createOrder({ merchantId: m.id, amount: 100, concept: 'Prueba' });
  assert.equal(W.handleEvent('a', payEvt(o, 40, 't1')).status, 'PARTIAL');
  assert.equal(O.getOrderByCode(o.code).status, 'PARTIAL');
  assert.equal(W.handleEvent('b', payEvt(o, 60, 't2')).status, 'PAID');
});

test('detecta doble pago sobre un pedido ya pagado', async () => {
  const m = await newMerchant();
  const o = await O.createOrder({ merchantId: m.id, amount: 50 });
  let extra = 0;
  bus.on('payment.extra', () => extra++);
  W.handleEvent('a', payEvt(o, 50, 't1'));
  assert.equal(W.handleEvent('b', payEvt(o, 50, 't2')).extra, true);
  assert.equal(extra, 1);
});

test('QR de mostrador: monto abierto, reutilizable, cada pago cuenta', async () => {
  const m = await newMerchant();
  const q = await O.getOrCreateStaticQr(m.id);
  assert.equal((await O.getOrCreateStaticQr(m.id)).id, q.id);
  W.handleEvent('a', payEvt(q, 30, 't1'));
  W.handleEvent('b', payEvt(q, 70, 't2'));
  assert.equal(M.salesSummary(m.id).allTotal, 100);
  assert.equal(O.getOrderById(q.id).status, 'PENDING');
});

test('vence cobros sin pagar', async () => {
  const m = await newMerchant();
  const o = await O.createOrder({ merchantId: m.id, amount: 10 });
  assert.equal(O.expireOrders(new Date(Date.now() + 3_600_000)), 1);
  assert.equal(O.getOrderByCode(o.code).status, 'EXPIRED');
});

test('encuentra el pedido por id de QR si no viene metadata', async () => {
  const m = await newMerchant();
  const o = await O.createOrder({ merchantId: m.id, amount: 50 });
  const r = W.handleEvent('x', { type: 'codi.qr.payment_received', amount: 50, codiQrId: o.pey_id, transactionId: 'tx' });
  assert.equal(r.orderCode, o.code);
});

// ---------- Límites antifraude ----------
test('tiendas nuevas tienen tope por cobro; verificadas no', async () => {
  const m = await newMerchant();
  await assert.rejects(() => O.createOrder({ merchantId: m.id, amount: config.limits.unverifiedMaxOrder + 1 }), /tiendas nuevas/);
  M.setVerified(m.id, true);
  assert.ok(await O.createOrder({ merchantId: m.id, amount: config.limits.unverifiedMaxOrder + 1 }));
});

test('limita cobros pendientes por cliente y cobros push al mismo celular', async () => {
  const m = await newMerchant();
  for (let i = 0; i < config.limits.maxPendingPerCustomer; i++) await O.createOrder({ merchantId: m.id, amount: 10, customerChatId: 77 });
  await assert.rejects(() => O.createOrder({ merchantId: m.id, amount: 10, customerChatId: 77 }), /cobros pendientes/);

  await assert.rejects(() => O.createOrder({ merchantId: m.id, amount: 10, method: 'PN', phone: '123' }), /10 dígitos/);
  const o = await O.createOrder({ merchantId: m.id, amount: 10, method: 'PN', phone: '55 1234 5678' });
  assert.equal(o.customer_phone_last4, '5678');
  assert.equal(decrypt(o.customer_phone_enc), '5512345678');
  M.setVerified(m.id, true);
  // Mismo celular desde distintos clientes: el límite es por teléfono.
  await O.createOrder({ merchantId: m.id, amount: 10, method: 'PN', phone: '5512345678' }).catch(() => {});
  await O.createOrder({ merchantId: m.id, amount: 10, method: 'PN', phone: '5512345678' }).catch(() => {});
  await assert.rejects(() => O.createOrder({ merchantId: m.id, amount: 10, method: 'PN', phone: '5512345678' }));
});

test('tienda cerrada no cobra; varios reportes suspenden una tienda nueva', async () => {
  const m = await newMerchant();
  M.setOpen(m.id, false);
  await assert.rejects(() => O.createOrder({ merchantId: m.id, amount: 10 }), /cerrado/);
  M.setOpen(m.id, true);
  M.reportMerchant(m.id, 'a', 'fraude');
  M.reportMerchant(m.id, 'a', 'repetido');           // el mismo reportante no cuenta dos veces
  M.reportMerchant(m.id, 'b', 'fraude');
  assert.equal(M.reportMerchant(m.id, 'c', 'fraude').suspended, true);
  await assert.rejects(() => O.createOrder({ merchantId: m.id, amount: 10 }), /suspendida/);
});

// ---------- Estado de entrega ----------
test('estado de entrega solo avanza y solo en pedidos pagados', async () => {
  const m = await newMerchant();
  const [p] = M.addProducts(m.id, [{ name: 'Taco', price: 25 }]);
  const o = await O.createOrder({ merchantId: m.id, items: [{ productId: p.id, qty: 1 }] });
  assert.throws(() => O.setFulfillment(m.id, o.code, 'READY'), /pagados/);
  W.handleEvent('a', payEvt(o, 25, 't'));
  O.setFulfillment(m.id, o.code, 'READY');
  assert.throws(() => O.setFulfillment(m.id, o.code, 'PREPARING'), /avanzó/);
  const other = await newMerchant();
  assert.throws(() => O.setFulfillment(other.id, o.code, 'DELIVERED'), /no encontrado/i);
});

// ---------- Acceso ----------
test('código OTP: sirve una vez y se bloquea tras 5 intentos fallidos', async () => {
  const m = await newMerchant();
  const code = S.createLoginCode(m.id, 'OTP');
  assert.equal(S.consumeLoginCode('OTP', code, m.id), m.id);
  assert.equal(S.consumeLoginCode('OTP', code, m.id), null);

  const c2 = S.createLoginCode(m.id, 'OTP');
  for (let i = 0; i < 5; i++) S.consumeLoginCode('OTP', '000000' === c2 ? '111111' : '000000', m.id);
  assert.equal(S.consumeLoginCode('OTP', c2, m.id), null);

  const magic = S.createLoginCode(m.id, 'MAGIC');
  assert.equal(S.consumeLoginCode('MAGIC', magic), m.id);
  assert.equal(S.consumeLoginCode('MAGIC', magic), null);
});

test('verifica firma Standard Webhooks y rechaza firmas falsas', () => {
  const secret = 'whsec_' + Buffer.from('secreto-de-prueba-123456789012').toString('base64');
  config.pey.webhookSecret = secret;
  try {
    const payload = JSON.stringify({ type: 'codi.qr.payment_received', amount: 1 });
    const ts = new Date();
    const headers = { 'webhook-id': 'msg_1', 'webhook-timestamp': String(Math.floor(ts / 1000)), 'webhook-signature': new Webhook(secret).sign('msg_1', ts, payload) };
    assert.equal(W.verify(payload, headers).amount, 1);
    assert.throws(() => W.verify(payload.replace('1', '9'), headers), W.SignatureError);
  } finally {
    config.pey.webhookSecret = '';
  }
});

// ---------- Links de pago y rechazos ----------
test('link de pago: cada visitante genera su propio cobro y se confirma solo', async () => {
  const L = await import('../src/paymentLinks.js');
  const m = await newMerchant();
  const link = L.createLink(m.id, { title: 'Anticipo de reserva', amount: 500 });
  const a = (await L.payLink(link.code, { payerName: 'Ana' })).order;
  const b = (await L.payLink(link.code, { payerName: 'Beto' })).order;
  assert.notEqual(a.code, b.code);
  assert.equal(a.concept, 'Anticipo de reserva - Ana');
  W.handleEvent('l1', payEvt(a, 500, 'tl1'));
  const [row] = L.listLinks(m.id);
  assert.equal(row.paid_count, 1);
  assert.equal(row.collected, 500);
  L.deactivateLink(m.id, link.id);
  await assert.rejects(() => L.payLink(link.code), /ya no está disponible/);
});

test('un evento de rechazo marca el cobro como fallido, pero no afecta uno ya pagado', async () => {
  const m = await newMerchant();
  const o = await O.createOrder({ merchantId: m.id, amount: 80, method: 'PN', phone: '5512345678' });
  let failed = 0;
  bus.on('order.failed', () => failed++);
  assert.equal(W.handleEvent('r1', { type: 'codi.pn.payment_rejected', metadata: { externalMetadata: { orderCode: o.code } } }).status, 'FAILED');
  assert.equal(failed, 1);
  const p = await O.createOrder({ merchantId: m.id, amount: 80 });
  W.handleEvent('r2', payEvt(p, 80, 'tp'));
  assert.equal(W.handleEvent('r3', { type: 'codi.qr.payment_rejected', codiQrId: p.pey_id }).ignored, true);
  assert.equal(O.getOrderByCode(p.code).status, 'PAID');
});
