// Adaptador de WhatsApp Cloud API: firma del webhook, interpretación del payload y formato de envío.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createWhatsApp } from '../src/channels/whatsapp.js';

const calls = [];
const fakeFetch = async (url, opts) => {
  calls.push({ url, opts, body: typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body });
  if (url.endsWith('/media')) return new Response(JSON.stringify({ id: 'MEDIA1' }), { status: 200 });
  if (typeof opts.body === 'string' && JSON.parse(opts.body).to === 'fuera') return new Response(JSON.stringify({ error: { message: 'Re-engagement message', code: 131047 } }), { status: 400 });
  return new Response(JSON.stringify({ messages: [{ id: 'wamid.X' }] }), { status: 200 });
};
const wa = createWhatsApp({ token: 'T', phoneNumberId: 'PNID', appSecret: 'app-secret', verifyToken: 'verif', fetchImpl: fakeFetch });

test('verifica la suscripción y la firma X-Hub-Signature-256', () => {
  assert.equal(wa.verifySubscription({ 'hub.mode': 'subscribe', 'hub.verify_token': 'verif', 'hub.challenge': '123' }), '123');
  assert.equal(wa.verifySubscription({ 'hub.mode': 'subscribe', 'hub.verify_token': 'otro', 'hub.challenge': '123' }), null);
  const raw = Buffer.from('{"a":1}');
  const sig = 'sha256=' + crypto.createHmac('sha256', 'app-secret').update(raw).digest('hex');
  assert.equal(wa.verifySignature(raw, sig), true);
  assert.equal(wa.verifySignature(Buffer.from('{"a":2}'), sig), false);
  assert.equal(wa.verifySignature(raw, undefined), false);
});

test('convierte mensajes de Meta en eventos (texto, botón, imagen) e ignora estados', () => {
  const body = { entry: [{ changes: [{ value: {
    metadata: { phone_number_id: 'PNID' },
    messages: [
      { id: 'w1', from: '5215512345678', type: 'text', text: { body: 'hola' } },
      { id: 'w2', from: '5215512345678', type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'pay:QR', title: 'QR' } } },
      { id: 'w3', from: '5215512345678', type: 'image', image: { id: 'IMG' } },
    ],
    statuses: [{ id: 'w0', status: 'delivered' }],
  } }] }] };
  const evts = wa.parseWebhook(body);
  assert.deepEqual(evts.map((e) => [e.type, e.chatId]), [['text', 'wa:5215512345678'], ['button', 'wa:5215512345678'], ['image', 'wa:5215512345678']]);
  assert.equal(evts[1].buttonId, 'pay:QR');
  // Otro número de la misma cuenta: se ignora
  body.entry[0].changes[0].value.metadata.phone_number_id = 'OTRO';
  assert.equal(wa.parseWebhook(body).length, 0);
});

test('envía botones (máx. 3, título ≤ 20) e imagen subida como media', async () => {
  calls.length = 0;
  await wa.send('wa:5215512345678', { text: 'Tu pedido', buttons: [{ id: 'a', title: 'Un título demasiado largo para WhatsApp' }, { id: 'b', title: 'B' }, { id: 'c', title: 'C' }, { id: 'd', title: 'D' }] });
  const msg = calls.at(-1).body;
  assert.equal(msg.to, '5215512345678');
  assert.equal(msg.interactive.action.buttons.length, 3);
  assert.ok(msg.interactive.action.buttons[0].reply.title.length <= 20);

  await wa.send('wa:5215512345678', { text: 'QR', image: { buffer: Buffer.from('png'), filename: 'qr.png' } });
  assert.ok(calls.at(-2).url.endsWith('/PNID/media'));
  assert.equal(calls.at(-1).body.image.id, 'MEDIA1');
});

test('detecta envío fuera de la ventana de 24 h', async () => {
  await assert.rejects(() => wa.send('wa:fuera', { text: 'x' }).catch((e) => { assert.equal(e.outsideWindow, true); throw e; }));
});
