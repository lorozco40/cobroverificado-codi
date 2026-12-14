// Protección al comprador: código de entrega, confirmación, reclamos y reputación.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';

config.pey.apiKey = '';
config.ai.provider = 'none';
config.appSecret = 'secreto-de-pruebas';
const { resetDb } = await import('../src/db.js');
const M = await import('../src/merchants.js');
const O = await import('../src/orders.js');
const W = await import('../src/webhooks.js');
const P = await import('../src/protection.js');
const { resetLimits } = await import('../src/security.js');

let m;
let n = 0;
beforeEach(async () => { resetDb(); resetLimits(); m = await M.createMerchant({ name: `Vendedor ${++n}`, ownerName: 'Rosa', clabe: config.pey.testClabe }); });
const pay = (o) => W.handleEvent(`wh_${o.code}`, { type: 'codi.qr.payment_received', amount: o.total, codiQrId: o.pey_id, transactionId: `tx_${o.code}`, metadata: { externalMetadata: { orderCode: o.code } } });

test('el primer dispositivo (no el vendedor) queda como comprador; los demás no ven el código', async () => {
  const o = await O.createOrder({ merchantId: m.id, amount: 3000, concept: 'Refrigerador' });
  assert.equal(P.resolveBuyer(o, {}, { isMerchantSession: true }).isBuyer, false); // el vendedor no reclama
  const first = P.resolveBuyer(O.getOrderById(o.id), {}, { isMerchantSession: false });
  assert.equal(first.isBuyer, true);
  const cookies = { [P.buyerCookieName(o.code)]: first.setCookie };
  assert.equal(P.resolveBuyer(O.getOrderById(o.id), cookies, { isMerchantSession: false }).isBuyer, true);
  const other = P.resolveBuyer(O.getOrderById(o.id), {}, { isMerchantSession: false });
  assert.deepEqual([other.isBuyer, other.claimedElsewhere], [false, true]);
});

test('código de entrega: se genera al pagar, el vendedor lo captura (máx. 5 intentos)', async () => {
  const o = await O.createOrder({ merchantId: m.id, amount: 500 });
  assert.equal(O.getOrderById(o.id).delivery_pin, null);
  pay(o);
  const paid = O.getOrderById(o.id);
  assert.match(paid.delivery_pin, /^\d{4}$/);
  assert.equal(paid.transaction_ref, `tx_${o.code}`);
  const wrong = paid.delivery_pin === '0000' ? '1111' : '0000';
  assert.throws(() => P.confirmDeliveryWithPin(m.id, o.code, wrong), /incorrecto/);
  const other = await M.createMerchant({ name: 'Otro Vendedor', ownerName: 'X', clabe: config.pey.testClabe });
  assert.throws(() => P.confirmDeliveryWithPin(other.id, o.code, paid.delivery_pin), /no encontrado/);
  const d = P.confirmDeliveryWithPin(m.id, o.code, paid.delivery_pin);
  assert.equal(d.delivered_by, 'PIN');
  assert.equal(P.reputation(m.id).delivered, 1);
});

test('reclamo: solo el comprador, ligado al pago, y suspende tiendas nuevas al acumular 3', async () => {
  for (let i = 0; i < 3; i++) {
    const o = await O.createOrder({ merchantId: m.id, amount: 100, customerId: `c${i}` });
    const { setCookie } = P.resolveBuyer(o, {}, { isMerchantSession: false });
    const cookies = { [P.buyerCookieName(o.code)]: setCookie };
    assert.throws(() => P.openDispute(o.code, cookies, 'No llegó'), /pagado/);
    pay(o);
    assert.throws(() => P.openDispute(o.code, {}, 'No llegó nada'), /dispositivo/);
    assert.equal(P.openDispute(o.code, cookies, 'Nunca me entregó').dispute_status, 'OPEN');
  }
  assert.equal(P.reputation(m.id).open_disputes, 3);
  assert.equal(M.getMerchantById(m.id).suspended, 1);
});

test('el comprador puede confirmar que recibió', async () => {
  const o = await O.createOrder({ merchantId: m.id, amount: 100 });
  const { setCookie } = P.resolveBuyer(o, {}, { isMerchantSession: false });
  pay(o);
  const d = P.buyerConfirmReceived(o.code, { [P.buyerCookieName(o.code)]: setCookie });
  assert.equal(d.delivered_by, 'BUYER');
});
