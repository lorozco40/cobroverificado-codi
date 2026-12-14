// Bot vendedor de Telegram: el comercio se da de alta y arma su catálogo platicando,
// y el comprador pide en lenguaje natural y paga con CoDi sin salir del chat.
import { Bot, InlineKeyboard, InputFile } from 'grammy';
import { config, isMock } from './config.js';
import { getDb } from './db.js';
import { bus } from './events.js';
import * as M from './merchants.js';
import * as O from './orders.js';
import { parseCatalog, parseOrder } from './ai.js';
import { simulatePayment } from './webhooks.js';
import { storeUrl, panelUrl, botStoreUrl } from './app.js';
import { money, isValidPhone } from './utils.js';
import { PeyError } from './pey.js';

// ---------- Estado de conversación (persistido en SQLite) ----------
function getState(chatId) {
  const row = getDb().prepare('SELECT state FROM chat_state WHERE chat_id = ?').get(String(chatId));
  return row ? JSON.parse(row.state) : {};
}
function setState(chatId, state) {
  getDb().prepare(`INSERT INTO chat_state (chat_id, state, updated_at) VALUES (?, ?, datetime('now'))
    ON CONFLICT(chat_id) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at`).run(String(chatId), JSON.stringify(state));
}

const dataUrlToBuffer = (d) => Buffer.from(String(d).split(',')[1] || '', 'base64');
const friendlyError = (e) => (e instanceof M.ValidationError ? e.message : e instanceof PeyError ? `Pey no aceptó el cobro: ${e.message}` : 'Algo falló, intenta de nuevo.');

// Escapa caracteres de Markdown (legacy) de Telegram en textos que vienen del usuario.
const md = (s) => String(s ?? '').replace(/([_*`\[])/g, '\\$1');

function catalogText(products, markdown = false) {
  if (!products.length) return 'Aún no hay productos.';
  return products.map((p) => `• ${markdown ? md(p.name) : p.name} — ${money(p.price)}`).join('\n');
}

function merchantHelp(m) {
  return [
    `🏪 *${md(m.name)}* — CoDi: ${m.codi_status}`,
    '',
    '/catalogo — ver tus productos',
    '/agregar — agregar productos (texto o foto del menú)',
    '/cobrar 150 Mesa 3 — QR de cobro rápido',
    '/ventas — resumen de ventas',
    '/link — links para compartir',
  ].join('\n');
}

function linksText(m) {
  const lines = [`🛒 Tienda web: ${storeUrl(m)}`];
  const b = botStoreUrl(m);
  if (b) lines.push(`🤖 Bot vendedor: ${b}`);
  lines.push(`🔐 Tu panel (no lo compartas): ${panelUrl(m)}`);
  return lines.join('\n');
}

export function buildBot(token = config.telegram.token) {
  const bot = new Bot(token);

  async function downloadPhoto(ctx) {
    const file = await ctx.getFile();
    const res = await fetch(`https://api.telegram.org/file/bot${token}/${file.file_path}`);
    return Buffer.from(await res.arrayBuffer()).toString('base64');
  }

  async function sendOrderCharge(ctx, order, merchant) {
    const kb = isMock() ? new InlineKeyboard().text('✅ Simular pago (demo)', `sim:${order.code}`) : undefined;
    const caption = `${md(merchant.name)}\n${md(order.concept)}\nTotal: *${money(order.total)}*`;
    if (order.method === 'PN') {
      await ctx.reply(`${caption}\n\n📲 Te mandé el cobro CoDi a tu celular. Ábrelo en la app de tu banco y autorízalo. Te aviso aquí cuando llegue.`, { parse_mode: 'Markdown', reply_markup: kb });
    } else {
      await ctx.replyWithPhoto(new InputFile(dataUrlToBuffer(order.qr_image), 'codi.png'), {
        caption: `${caption}\n\nEscanea con la app de tu banco (CoDi) o abre: ${config.baseUrl}/p/${order.code}\nTe aviso aquí cuando se confirme.`,
        parse_mode: 'Markdown', reply_markup: kb,
      });
    }
  }

  // ---------- /start ----------
  bot.command('start', async (ctx) => {
    const payload = ctx.match?.trim() || '';
    if (payload.startsWith('t_')) {
      const m = M.getMerchantBySlug(payload.slice(2));
      if (!m) return ctx.reply('No encontré esa tienda.');
      setState(ctx.chat.id, { mode: 'buy', merchantId: m.id });
      return ctx.reply(`¡Hola! Bienvenido a *${md(m.name)}* 👋\n\n${catalogText(M.listProducts(m.id), true)}\n\nDime qué se te antoja, por ejemplo: _"quiero 3 de pastor y una horchata"_`, { parse_mode: 'Markdown' });
    }
    const existing = M.getMerchantByChat(ctx.chat.id);
    if (existing && payload !== 'comercio') {
      setState(ctx.chat.id, {});
      return ctx.reply(merchantHelp(existing), { parse_mode: 'Markdown' });
    }
    if (payload === 'comercio') return startOnboarding(ctx);
    return ctx.reply('¡Hola! Soy CobraYa: cobro con CoDi por tu negocio, sin terminal ni comisiones de tarjeta.', {
      reply_markup: new InlineKeyboard().text('🏪 Tengo un negocio', 'onboard'),
    });
  });

  async function startOnboarding(ctx) {
    setState(ctx.chat.id, { mode: 'onboard', step: 'name', data: {} });
    await ctx.reply('Vamos a darte de alta en 1 minuto. ¿Cómo se llama tu negocio?');
  }
  bot.callbackQuery('onboard', async (ctx) => { await ctx.answerCallbackQuery(); await startOnboarding(ctx); });

  bot.callbackQuery('testclabe', async (ctx) => {
    await ctx.answerCallbackQuery();
    await handleOnboardText(ctx, config.pey.testClabe);
  });

  // ---------- Comandos del comercio ----------
  const requireMerchant = async (ctx) => {
    const m = M.getMerchantByChat(ctx.chat.id);
    if (!m) await ctx.reply('Primero da de alta tu negocio con /start');
    return m;
  };

  bot.command('catalogo', async (ctx) => {
    const m = await requireMerchant(ctx); if (!m) return;
    await ctx.reply(catalogText(M.listProducts(m.id)));
  });

  bot.command('agregar', async (ctx) => {
    const m = await requireMerchant(ctx); if (!m) return;
    setState(ctx.chat.id, { mode: 'catalog', merchantId: m.id });
    await ctx.reply('Escríbeme tus productos como quieras (ej. "Torta $55, refresco 25") o mándame una foto de tu menú 📸');
  });

  bot.command('link', async (ctx) => {
    const m = await requireMerchant(ctx); if (!m) return;
    await ctx.reply(linksText(m));
  });

  bot.command('ventas', async (ctx) => {
    const m = await requireMerchant(ctx); if (!m) return;
    const s = M.salesSummary(m.id);
    await ctx.reply(`📊 Hoy: ${money(s.todayTotal)} (${s.todayCount} pagos)\nTotal: ${money(s.allTotal)} (${s.allCount} pagos)\nPendientes: ${s.pending}`);
  });

  bot.command('cobrar', async (ctx) => {
    const m = await requireMerchant(ctx); if (!m) return;
    const [amountStr, ...rest] = (ctx.match || '').trim().split(/\s+/);
    const amount = Number(String(amountStr || '').replace(/[$,]/g, ''));
    if (!(amount > 0)) return ctx.reply('Uso: /cobrar 150 Mesa 3');
    try {
      const o = await O.createOrder({ merchantId: m.id, amount, concept: rest.join(' ') || undefined, channel: 'telegram-mostrador' });
      await sendOrderCharge(ctx, o, m);
    } catch (e) { await ctx.reply(friendlyError(e)); }
  });

  bot.command('ayuda', async (ctx) => {
    const m = M.getMerchantByChat(ctx.chat.id);
    await ctx.reply(m ? merchantHelp(m) : 'Usa /start para comenzar.', { parse_mode: 'Markdown' });
  });

  // ---------- Pago desde el chat del comprador ----------
  bot.callbackQuery(/^pay:(QR|PN)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const st = getState(ctx.chat.id);
    if (st.mode !== 'buy' || !st.items?.length) return ctx.reply('No tengo un pedido pendiente. Dime qué quieres pedir.');
    if (ctx.match[1] === 'PN') {
      setState(ctx.chat.id, { ...st, step: 'phone' });
      return ctx.reply('Escribe tu celular a 10 dígitos (el que tienes ligado a la app de tu banco):');
    }
    await chargeBuyer(ctx, st, 'QR');
  });

  bot.callbackQuery('pay:cancel', async (ctx) => {
    await ctx.answerCallbackQuery();
    const st = getState(ctx.chat.id);
    setState(ctx.chat.id, { mode: 'buy', merchantId: st.merchantId });
    await ctx.reply('Listo, pedido borrado. ¿Qué te sirvo?');
  });

  bot.callbackQuery(/^sim:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const o = O.getOrderByCode(ctx.match[1]);
    if (o && isMock()) simulatePayment(o);
  });

  async function chargeBuyer(ctx, st, method, phone) {
    const m = M.getMerchantById(st.merchantId);
    try {
      const o = await O.createOrder({ merchantId: m.id, items: st.items, method, phone, channel: 'telegram', customerChatId: ctx.chat.id });
      setState(ctx.chat.id, { mode: 'buy', merchantId: m.id, lastOrder: o.code });
      await sendOrderCharge(ctx, o, m);
    } catch (e) { await ctx.reply(friendlyError(e)); }
  }

  // ---------- Fotos (menú) ----------
  bot.on('message:photo', async (ctx) => {
    const st = getState(ctx.chat.id);
    const isCatalog = (st.mode === 'onboard' && st.step === 'catalog') || st.mode === 'catalog';
    if (!isCatalog) return ctx.reply('Si es tu menú, primero usa /agregar.');
    await ctx.reply('Leyendo tu menú… 🧐');
    const products = await parseCatalog({ imageBase64: await downloadPhoto(ctx), imageMime: 'image/jpeg' });
    if (!products.length) return ctx.reply('No pude leer productos en la foto. Escríbelos, por ejemplo: "Torta $55, refresco 25".');
    await saveCatalog(ctx, st, products);
  });

  async function saveCatalog(ctx, st, products) {
    const merchantId = st.merchantId;
    const added = M.addProducts(merchantId, products);
    const m = M.getMerchantById(merchantId);
    setState(ctx.chat.id, {});
    await ctx.reply(`Agregué ${added.length} producto(s):\n${catalogText(added)}`);
    if (st.mode === 'onboard') {
      await ctx.reply(`🎉 ¡Listo! Tu tienda ya cobra con CoDi.\n\n${linksText(m)}\n\nComparte el link del bot o de la tienda y yo atiendo a tus clientes. Te aviso aquí cada venta.`);
      await ctx.reply(merchantHelp(m), { parse_mode: 'Markdown' });
    }
  }

  // ---------- Texto libre: según el modo de la conversación ----------
  async function handleOnboardText(ctx, text) {
    const st = getState(ctx.chat.id);
    const data = st.data || {};
    if (st.step === 'name') {
      setState(ctx.chat.id, { ...st, step: 'owner', data: { ...data, name: text.slice(0, 80) } });
      return ctx.reply('¿A nombre de quién está la cuenta bancaria? (como aparece en el banco)');
    }
    if (st.step === 'owner') {
      setState(ctx.chat.id, { ...st, step: 'clabe', data: { ...data, ownerName: text.slice(0, 120) } });
      return ctx.reply('Ahora tu CLABE interbancaria (18 dígitos). Ahí te llega el dinero directo.', {
        reply_markup: new InlineKeyboard().text('Usar CLABE de prueba (demo)', 'testclabe'),
      });
    }
    if (st.step === 'clabe') {
      try {
        const m = await M.createMerchant({ ...data, clabe: text, telegramChatId: ctx.chat.id });
        setState(ctx.chat.id, { mode: 'onboard', step: 'catalog', merchantId: m.id });
        const status = m.codi_status === 'ACTIVE' ? '✅ CoDi activo.' : `⏳ Banxico está activando tu cuenta (estado ${m.codi_status}, suele tardar ~5 días hábiles).`;
        return ctx.reply(`${status}\n\nÚltimo paso: dime qué vendes y a qué precio, como se lo dirías a un cliente (ej. "tacos de pastor a $25, gringas $60"), o mándame foto de tu menú 📸`);
      } catch (e) {
        return ctx.reply(`${friendlyError(e)}. Revísala y mándala de nuevo.`);
      }
    }
    if (st.step === 'catalog') return handleCatalogText(ctx, st, text);
  }

  async function handleCatalogText(ctx, st, text) {
    const products = await parseCatalog({ text });
    if (!products.length) return ctx.reply('No entendí precios. Prueba así: "Torta $55, refresco 25, agua 20".');
    await saveCatalog(ctx, st, products);
  }

  async function handleBuyText(ctx, st, text) {
    if (st.step === 'phone') {
      const phone = text.replace(/\D/g, '');
      if (!isValidPhone(phone)) return ctx.reply('Necesito 10 dígitos, por ejemplo 5512345678.');
      return chargeBuyer(ctx, st, 'PN', phone);
    }
    const products = M.listProducts(st.merchantId);
    if (/\b(menu|menú|carta|que (tienes|venden|hay)|precios?)\b/i.test(text)) return ctx.reply(catalogText(products));
    const { items, note } = await parseOrder(text, products);
    if (!items.length) return ctx.reply(`${note ? note + '\n\n' : ''}No ubiqué productos en tu mensaje. Esto es lo que hay:\n${catalogText(products)}`);
    const { lines, total } = O.priceItems(st.merchantId, items);
    setState(ctx.chat.id, { ...st, step: 'confirm', items });
    const summary = lines.map((l) => `${l.qty} × ${md(l.name)} — ${money(l.subtotal)}`).join('\n');
    await ctx.reply(`Tu pedido:\n${summary}\n\n*Total: ${money(total)}*${note ? `\n_${md(note)}_` : ''}\n\n¿Cómo pagas?`, {
      parse_mode: 'Markdown',
      reply_markup: new InlineKeyboard().text('📷 QR CoDi', 'pay:QR').text('📲 Cobro a mi celular', 'pay:PN').row().text('✏️ Cambiar pedido', 'pay:cancel'),
    });
  }

  bot.on('message:text', async (ctx) => {
    const text = ctx.message.text.trim();
    if (text.startsWith('/')) return;
    const st = getState(ctx.chat.id);
    try {
      if (st.mode === 'onboard') return await handleOnboardText(ctx, text);
      if (st.mode === 'catalog') return await handleCatalogText(ctx, st, text);
      if (st.mode === 'buy') return await handleBuyText(ctx, st, text);
      const m = M.getMerchantByChat(ctx.chat.id);
      return ctx.reply(m ? merchantHelp(m) : 'Usa /start para comenzar.', { parse_mode: m ? 'Markdown' : undefined });
    } catch (e) {
      console.error('[bot]', e);
      return ctx.reply('Algo falló, intenta de nuevo.');
    }
  });

  bot.catch((err) => console.error('[bot] error:', err.error?.message || err));

  // ---------- Avisos de pago (los dispara el webhook de Pey) ----------
  bus.on('order.paid', async ({ order, merchant, amountMismatch, amount }) => {
    try {
      if (order.customer_chat_id) {
        await bot.api.sendMessage(order.customer_chat_id, `✅ ¡Pago recibido! ${money(order.total)} a ${merchant.name}.\nPedido #${order.code}. ¡Gracias!`);
      }
      if (merchant.telegram_chat_id) {
        const items = JSON.parse(order.items_json || '[]');
        const detail = items.length ? items.map((l) => `${l.qty} × ${l.name}`).join(', ') : order.concept;
        const warn = amountMismatch ? `\n⚠️ Se recibió ${money(amount)}, distinto al total del pedido.` : '';
        await bot.api.sendMessage(merchant.telegram_chat_id, `💰 Venta cobrada: ${money(order.total)}\n${detail}\nCanal: ${order.channel} · #${order.code}${warn}`);
      }
    } catch (e) {
      console.error('[bot] aviso de pago falló:', e.message);
    }
  });

  return bot;
}

export async function startBot() {
  if (!config.telegram.token) {
    console.log('  Bot: desactivado (falta TELEGRAM_BOT_TOKEN)');
    return null;
  }
  const bot = buildBot();
  await bot.api.setMyCommands([
    { command: 'start', description: 'Comenzar' },
    { command: 'catalogo', description: 'Ver productos' },
    { command: 'agregar', description: 'Agregar productos' },
    { command: 'cobrar', description: 'QR de cobro rápido: /cobrar 150 concepto' },
    { command: 'ventas', description: 'Resumen de ventas' },
    { command: 'link', description: 'Links para compartir' },
  ]);
  if (!config.telegram.botUsername) config.telegram.botUsername = (await bot.api.getMe()).username;
  bot.start({ drop_pending_updates: true });
  console.log(`  Bot: @${config.telegram.botUsername}`);
  return bot;
}
