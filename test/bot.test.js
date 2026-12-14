// Simula una conversación completa con el bot sin red: intercepta las llamadas a la API de Telegram.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';

config.pey.apiKey = '';
config.ai.provider = 'none';
config.telegram.botUsername = 'CobraYaBot';
config.appSecret = 'secreto-de-pruebas';
const { resetDb, getDb } = await import('../src/db.js');
const { buildBot } = await import('../src/bot.js');

test('comercio se da de alta y comprador paga por el bot', async () => {
  resetDb();
  const sent = [];
  const bot = buildBot('123:TEST');
  bot.botInfo = { id: 1, is_bot: true, first_name: 'CobraYa', username: 'CobraYaBot', can_join_groups: false, can_read_all_group_messages: false, supports_inline_queries: false };
  bot.api.config.use(async (_prev, method, payload) => {
    if (method !== 'answerCallbackQuery') sent.push({ chat: payload.chat_id, method, text: payload.text || payload.caption || '' });
    return { ok: true, result: { message_id: 1, date: 0, chat: { id: payload.chat_id, type: 'private' } } };
  });
  let id = 1;
  const from = (chat) => ({ id: chat, is_bot: false, first_name: 'U' });
  const msg = (chat, text) => bot.handleUpdate({ update_id: id++, message: { message_id: id, date: 0, chat: { id: chat, type: 'private' }, from: from(chat), text,
    entities: text.startsWith('/') ? [{ type: 'bot_command', offset: 0, length: text.split(' ')[0].length }] : undefined } });
  const cb = (chat, data) => bot.handleUpdate({ update_id: id++, callback_query: { id: String(id), chat_instance: 'x', data, from: from(chat), message: { message_id: 1, date: 0, chat: { id: chat, type: 'private' } } } });
  const last = (chat) => sent.filter((s) => String(s.chat) === String(chat)).at(-1);

  const SELLER = 100, BUYER = 200;
  await msg(SELLER, '/start');
  await cb(SELLER, 'onboard');
  await msg(SELLER, 'Tacos Don Luis');
  await msg(SELLER, 'Luis Orozco');
  await cb(SELLER, 'testclabe');
  await msg(SELLER, 'tacos de pastor a $25, gringas $60, agua de horchata 20');
  assert.match(last(SELLER).text, /Lo publico/);
  assert.equal(getDb().prepare('SELECT COUNT(*) n FROM products').get().n, 0); // aún no se publica
  await msg(SELLER, 'gringas a 65');                                              // corrección antes de publicar
  assert.match(last(SELLER).text, /Gringas — \$65\.00/);
  await cb(SELLER, 'cat:ok');
  assert.equal(getDb().prepare('SELECT COUNT(*) n FROM products').get().n, 3);

  await msg(BUYER, '/start t_tacos-don-luis');
  await msg(BUYER, 'quiero 3 de pastor y una horchata');
  assert.match(last(BUYER).text, /Total: \$95\.00/);
  await cb(BUYER, 'pay:QR');
  assert.equal(last(BUYER).method, 'sendPhoto');

  const code = getDb().prepare('SELECT code FROM orders ORDER BY id DESC').get().code;
  await cb(BUYER, `sim:${code}`);
  await new Promise((r) => setTimeout(r, 50));
  assert.match(last(BUYER).text, /Pago recibido/);
  assert.match(last(SELLER).text, /Venta cobrada: \$95\.00/);

  // El comercio marca el pedido como listo y el cliente recibe aviso.
  await cb(SELLER, `ful:${code}:READY`);
  await new Promise((r) => setTimeout(r, 50));
  assert.match(last(BUYER).text, /ya está listo/);

  // Cambio de precio platicando y cierre de tienda.
  await msg(SELLER, '/precio pastor 28');
  assert.match(last(SELLER).text, /\$28\.00/);
  await msg(SELLER, '/cerrar');
  await msg(BUYER, 'quiero 2 de pastor');
  assert.match(last(BUYER).text, /cerrado/);

  // Link mágico al panel.
  await msg(SELLER, '/panel');
  assert.match(last(SELLER).text, /\/entrar\/m\//);
});
