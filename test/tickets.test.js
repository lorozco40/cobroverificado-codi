// Caso de uso del hackatón: la entrada a un evento se habilita al recibir el pago.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';

config.pey.apiKey = '';
config.ai.provider = 'none';
config.appSecret = 'secreto-de-pruebas';
const { resetDb } = await import('../src/db.js');
const M = await import('../src/merchants.js');
const O = await import('../src/orders.js');
const T = await import('../src/tickets.js');
const W = await import('../src/webhooks.js');
const { resetLimits } = await import('../src/security.js');

const pay = (o, amount = o.total, tx = `tx_${o.code}`) => W.handleEvent(`wh_${tx}`, {
  type: 'codi.qr.payment_received', amount, codiQrId: o.pey_id, transactionId: tx, datePaid: Math.floor(Date.now() / 1000),
  metadata: { externalMetadata: { orderCode: o.code } },
});

let ev;
let n = 0;
beforeEach(async () => {
  resetDb(); resetLimits();
  const m = await M.createMerchant({ name: `Organizador ${++n}`, ownerName: 'Luis', clabe: config.pey.testClabe });
  ev = T.createEvent(m.id, { title: 'Posada Tech', venue: 'CDMX', price: 150, capacity: 3 });
});

test('el boleto NO existe hasta que Pey confirma el pago; luego se emite con QR', async () => {
  const o = await T.buyTickets(ev.code, { qty: 2, holderName: 'Ana López' });
  assert.equal(o.total, 300);
  assert.equal(T.ticketsForOrder(o.id).length, 0);
  assert.equal(T.eventStats(ev.id).held, 2);

  pay(o);
  const tickets = T.ticketsForOrder(o.id);
  assert.equal(tickets.length, 2);
  assert.deepEqual(tickets.map((t) => [t.holder_name, t.seq, t.status]), [['Ana López', 1, 'VALID'], ['Ana López', 2, 'VALID']]);
  assert.match(await T.ticketQr(tickets[0].token), /^data:image\/png;base64,/);
  // Un webhook repetido no emite boletos de más
  pay(o, o.total, `tx_${o.code}`);
  W.handleEvent('otro-id', { type: 'codi.qr.payment_received', amount: 300, codiQrId: o.pey_id, transactionId: `tx_${o.code}` });
  assert.equal(T.ticketsForOrder(o.id).length, 2);
});

test('pago parcial no emite boletos; al completar sí', async () => {
  const o = await T.buyTickets(ev.code, { qty: 1, holderName: 'Beto Ruiz' });
  pay(o, 100, 't1');
  assert.equal(T.ticketsForOrder(o.id).length, 0);
  pay(o, 50, 't2');
  assert.equal(T.ticketsForOrder(o.id).length, 1);
});

test('puerta: entra una sola vez; QR de otro evento o inventado no pasa', async () => {
  const o = await T.buyTickets(ev.code, { qty: 1, holderName: 'Caro Díaz' });
  pay(o);
  const [t] = T.ticketsForOrder(o.id);
  const first = T.checkIn(ev.id, T.ticketUrl(t.token)); // el QR trae la URL completa
  assert.equal(first.result, 'VALID');
  assert.equal(first.holder, 'Caro Díaz');
  const second = T.checkIn(ev.id, t.token);
  assert.equal(second.result, 'USED');
  assert.ok(second.checkedInAt);
  assert.equal(T.checkIn(ev.id, 'inventado123456').result, 'NOT_FOUND');
  const ev2 = T.createEvent(ev.merchant_id, { title: 'Otro evento', price: 10, capacity: 5 });
  assert.equal(T.checkIn(ev2.id, t.token).result, 'WRONG_EVENT');
  assert.equal(T.eventStats(ev.id).used, 1);
});

test('cupo: los cobros pendientes apartan lugar y al vencer lo liberan', async () => {
  await T.buyTickets(ev.code, { qty: 2, holderName: 'Dani Paz', customerId: 'a' });
  await assert.rejects(() => T.buyTickets(ev.code, { qty: 2, holderName: 'Eva Sol', customerId: 'b' }), /lugares/);
  O.expireOrders(new Date(Date.now() + 3_600_000));
  assert.equal(T.eventStats(ev.id).available, 3);
  await assert.rejects(() => T.buyTickets(ev.code, { qty: 9, holderName: 'Eva Sol' }), /de 1 a 5/);
  await assert.rejects(() => T.buyTickets(ev.code, { qty: 1, holderName: 'E' }), /nombre/);
});
