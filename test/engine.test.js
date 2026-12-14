// Conversación completa por WhatsApp (canal simulado): alta del comercio, pedido, cobro, pago y entrega.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';

config.pey.apiKey = '';
config.ai.provider = 'none';
config.appSecret = 'secreto-de-pruebas';
config.whatsapp.number = '5215500000000';
const { resetDb, getDb } = await import('../src/db.js');
const E = await import('../src/engine.js');
const { resetLimits } = await import('../src/security.js');
const { bus } = await import('../src/events.js');

let sent;
let n = 0;
beforeEach(() => {
  resetDb(); resetLimits(); bus.removeAllListeners(); E.resetChannels();
  sent = [];
  const fake = { send: async (chatId, msg) => { sent.push({ chatId, ...msg }); return { ok: true }; } };
  E.registerChannel('wa', fake);
  E.registerChannel('tg', fake);
  E.wireNotifications();
});

const SELLER = 'wa:5215511111111';
const BUYER = 'wa:5215522223333';
const say = (chatId, text) => E.handle({ id: `m${++n}`, chatId, channel: 'wa', type: 'text', text, phone: chatId.slice(3) });
const tap = (chatId, buttonId) => E.handle({ id: `m${++n}`, chatId, channel: 'wa', type: 'button', buttonId, phone: chatId.slice(3) });
const last = (chatId) => sent.filter((s) => s.chatId === chatId).at(-1);
const tick = () => new Promise((r) => setTimeout(r, 30));

async function onboard() {
  await say(SELLER, 'Hola');
  assert.equal(last(SELLER).buttons[0].id, 'onboard');
  await tap(SELLER, 'onboard');
  await say(SELLER, 'Tacos Don Luis');
  await say(SELLER, 'Luis Orozco');
  await tap(SELLER, 'testclabe');
  await say(SELLER, 'tacos de pastor a $25, gringas $60, agua de horchata 20');
  await say(SELLER, 'gringas a 65');
  await tap(SELLER, 'cat:ok');
}

test('alta del comercio por WhatsApp con confirmación de catálogo', async () => {
  await onboard();
  const prods = getDb().prepare('SELECT name, price FROM products ORDER BY id').all();
  assert.deepEqual(prods.map((p) => [p.name, p.price]), [['Tacos de pastor', 25], ['Gringas', 65], ['Agua de horchata', 20]]);
  assert.match(sent.find((s) => /Tu tienda ya está en línea/.test(s.text)).text, /wa\.me\/5215500000000/);
  // todos los botones respetan el límite de WhatsApp (3 por mensaje, 20 caracteres)
  for (const s of sent) if (s.buttons) { assert.ok(s.buttons.length <= 3); s.buttons.forEach((b) => assert.ok(b.title.length <= 20, b.title)); }
});

test('el cliente pide, paga con QR, y ambos reciben aviso; el comercio marca listo', async () => {
  await onboard();
  await say(BUYER, 'Hola, quiero pedir en Tacos Don Luis (t_tacos-don-luis)');
  assert.match(last(BUYER).text, /Bienvenido a \*Tacos Don Luis\*/);
  await say(BUYER, 'quiero 3 de pastor y una horchata');
  assert.match(last(BUYER).text, /Total: \$95\.00/);
  await tap(BUYER, 'pay:QR');
  assert.ok(last(BUYER).image, 'debe mandar la imagen del QR');
  const code = getDb().prepare('SELECT code FROM orders ORDER BY id DESC').get().code;
  await tap(BUYER, `sim:${code}`);
  await tick();
  assert.match(last(BUYER).text, /Pago recibido/);
  assert.match(last(SELLER).text, /Venta cobrada: \$95\.00/);
  await tap(SELLER, `ful:${code}:READY`);
  await tick();
  assert.match(last(BUYER).text, /ya está listo/);
});

test('en WhatsApp el cobro push va al mismo número del cliente', async () => {
  await onboard();
  await say(BUYER, 't_tacos-don-luis');
  await say(BUYER, '2 gringas');
  await tap(BUYER, 'pay:PN');
  const o = getDb().prepare('SELECT method, customer_phone_last4 FROM orders ORDER BY id DESC').get();
  assert.equal(o.method, 'PN');
  assert.equal(o.customer_phone_last4, '3333');
});

test('comandos del comercio sin diagonal: precio, liga, cerrar, panel', async () => {
  await onboard();
  await say(SELLER, 'precio pastor 28');
  assert.match(last(SELLER).text, /\$28\.00/);
  await say(SELLER, 'liga 500 Anticipo de reserva');
  assert.match(last(SELLER).text, /\/l\/[\w-]+/);
  await say(SELLER, 'cerrar');
  await say(BUYER, 't_tacos-don-luis');
  await say(BUYER, 'quiero 2 de pastor');
  assert.match(last(BUYER).text, /cerrado/);
  await say(SELLER, 'panel');
  assert.match(last(SELLER).text, /\/entrar\/m\//);
});
