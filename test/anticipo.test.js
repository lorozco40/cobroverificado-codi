// Debilidades atendidas: vigencia elegible y anticipo + resto contra entrega.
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
await import('../src/protection.js');
const { resetLimits } = await import('../src/security.js');

let m;
let n = 0;
beforeEach(async () => { resetDb(); resetLimits(); m = await M.createMerchant({ name: `Mueblería ${++n}`, ownerName: 'Rosa', clabe: config.pey.testClabe }); });
const pay = (o) => W.handleEvent(`wh_${o.code}`, { type: 'codi.qr.payment_received', amount: o.total, codiQrId: o.pey_id, transactionId: `tx_${o.code}`, metadata: { externalMetadata: { orderCode: o.code } } });
const minutesLeft = (o) => Math.round((new Date(o.expires_at) - Date.now()) / 60000);

test('el vendedor elige la vigencia; valores no permitidos caen al default', async () => {
  const day = await O.createOrder({ merchantId: m.id, amount: 500, concept: 'Silla', expirationSeconds: 86400 });
  assert.equal(minutesLeft(day), 24 * 60);
  const odd = await O.createOrder({ merchantId: m.id, amount: 500, concept: 'Silla', expirationSeconds: 5 });
  assert.equal(minutesLeft(odd), config.pey.qrExpirationSeconds / 60);
});

test('anticipo + resto contra entrega: el resto solo se cobra con el anticipo verificado', async () => {
  const dep = await O.createOrder({ merchantId: m.id, amount: 900, concept: 'Anticipo Comedor', balanceAmount: 2100 });
  await assert.rejects(() => O.createBalanceCharge(m.id, dep.code), /anticipo/);
  await pay(O.getOrderById(dep.id));
  assert.equal(O.getOrderById(dep.id).delivery_pin, null, 'el anticipo no lleva código de entrega');
  const rest = await O.createBalanceCharge(m.id, dep.code);
  assert.equal(rest.total, 2100);
  assert.equal(rest.parent_code, dep.code);
  assert.match(rest.concept, /^Resto Comedor/);
  // idempotente: el mismo cobro del resto, no uno nuevo
  assert.equal((await O.createBalanceCharge(m.id, dep.code)).code, rest.code);
  await pay(O.getOrderById(rest.id));
  assert.equal(O.getOrderById(rest.id).status, 'PAID');
  assert.ok(O.getOrderById(rest.id).delivery_pin, 'el código de entrega va en el pago final');
});

test('otro comercio no puede cobrar el resto ajeno', async () => {
  const dep = await O.createOrder({ merchantId: m.id, amount: 100, concept: 'Anticipo Mesa', balanceAmount: 300 });
  await pay(O.getOrderById(dep.id));
  const other = await M.createMerchant({ name: 'Otro', ownerName: 'Ana', clabe: config.pey.testClabe });
  await assert.rejects(() => O.createBalanceCharge(other.id, dep.code), /no encontrado/i);
});
