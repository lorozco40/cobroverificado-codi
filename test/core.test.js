import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { Webhook } from 'standardwebhooks';
import { config } from '../src/config.js';

// Modo demo y BD en memoria para todas las pruebas.
config.pey.apiKey = '';
config.ai.provider = 'none';
const { resetDb } = await import('../src/db.js');
const { isValidClabe } = await import('../src/utils.js');
const { parseCatalogRules, parseOrderRules } = await import('../src/ai.js');
const M = await import('../src/merchants.js');
const O = await import('../src/orders.js');
const W = await import('../src/webhooks.js');
const { bus } = await import('../src/events.js');

before(() => resetDb());

test('valida CLABE con dígito verificador', () => {
  assert.equal(isValidClabe('012180015826225713'), true);
  assert.equal(isValidClabe('012180015826225714'), false);
  assert.equal(isValidClabe('123'), false);
});

test('arma catálogo desde texto libre', () => {
  const c = parseCatalogRules('Vendo tacos de pastor a $25, gringas a $60\nQuesadilla 35 pesos; Coca cola: 25.50');
  assert.deepEqual(c.map((p) => [p.name, p.price]), [['Tacos de pastor', 25], ['Gringas', 60], ['Quesadilla', 35], ['Coca cola', 25.5]]);
});

test('entiende pedidos en lenguaje natural', () => {
  const prods = [{ id: 1, name: 'Tacos de pastor' }, { id: 2, name: 'Gringa' }, { id: 3, name: 'Agua de horchata' }];
  assert.deepEqual(parseOrderRules('quiero 3 de pastor y dos gringas', prods).items, [{ productId: 1, qty: 3 }, { productId: 2, qty: 2 }]);
  assert.deepEqual(parseOrderRules('una horchata porfa', prods).items, [{ productId: 3, qty: 1 }]);
  assert.deepEqual(parseOrderRules('hola buenas', prods).items, []);
});

test('rechaza CLABE inválida al dar de alta', async () => {
  await assert.rejects(() => M.createMerchant({ name: 'X', ownerName: 'Y', clabe: '111' }), M.ValidationError);
});

test('flujo completo: alta → pedido → webhook → pagado (idempotente)', async () => {
  const m = await M.createMerchant({ name: 'Fonda Prueba', ownerName: 'Ana', clabe: config.pey.testClabe });
  assert.equal(m.codi_status, 'ACTIVE');
  const [taco, agua] = M.addProducts(m.id, [{ name: 'Taco', price: 25 }, { name: 'Agua', price: 20 }]);

  // El precio sale de la BD aunque el cliente mande otro.
  const order = await O.createOrder({ merchantId: m.id, items: [{ productId: taco.id, qty: 3, price: 1 }, { productId: agua.id, qty: 1 }] });
  assert.equal(order.total, 95);
  assert.equal(order.status, 'PENDING');
  assert.match(order.qr_image, /^data:image\/png;base64,/);

  let paidEvents = 0;
  bus.on('order.paid', () => paidEvents++);
  const evt = { type: 'codi.qr.payment_received', amount: 95, codiQrId: order.pey_id, numRef: order.num_ref, transactionId: 'tx1', datePaid: 1765000000, metadata: { externalMetadata: { orderCode: order.code } } };
  const r1 = W.handleEvent('wh_1', evt);
  assert.equal(r1.ok, true);
  assert.equal(O.getOrderByCode(order.code).status, 'PAID');
  assert.equal(W.handleEvent('wh_1', evt).duplicate, true); // mismo webhook-id
  W.handleEvent('wh_2', evt); // reintento con otro id: no vuelve a notificar
  assert.equal(paidEvents, 1);
});

test('encuentra el pedido por id de QR si no viene metadata', async () => {
  const m = await M.createMerchant({ name: 'Tienda QR', ownerName: 'Beto', clabe: config.pey.testClabe });
  const o = await O.createOrder({ merchantId: m.id, amount: 50, concept: 'Cobro mostrador' });
  const r = W.handleEvent('wh_qr', { type: 'codi.qr.payment_received', amount: 50, codiQrId: o.pey_id, transactionId: 'tx2' });
  assert.equal(r.orderCode, o.code);
});

test('cobro push exige celular de 10 dígitos', async () => {
  const m = await M.createMerchant({ name: 'Tienda PN', ownerName: 'Caro', clabe: config.pey.testClabe });
  await assert.rejects(() => O.createOrder({ merchantId: m.id, amount: 10, method: 'PN', phone: '123' }), M.ValidationError);
  const o = await O.createOrder({ merchantId: m.id, amount: 10, method: 'PN', phone: '55 1234 5678' });
  assert.equal(o.customer_phone, '5512345678');
});

test('verifica firma Standard Webhooks y rechaza firmas falsas', () => {
  const secret = 'whsec_' + Buffer.from('secreto-de-prueba-123456789012').toString('base64');
  config.pey.webhookSecret = secret;
  const payload = JSON.stringify({ type: 'codi.qr.payment_received', amount: 1 });
  const id = 'msg_1';
  const ts = new Date();
  const signature = new Webhook(secret).sign(id, ts, payload);
  const headers = { 'webhook-id': id, 'webhook-timestamp': String(Math.floor(ts / 1000)), 'webhook-signature': signature };
  assert.equal(W.verify(payload, headers).amount, 1);
  assert.throws(() => W.verify(payload.replace('1', '9'), headers), W.SignatureError);
  config.pey.webhookSecret = '';
});
