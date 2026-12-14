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
import { storeUrl, botStoreUrl, magicLinkUrl } from './app.js';
import { createLoginCode, consumeLoginCode, hit } from './security.js';
import { money, isValidPhone, round2 } from './utils.js';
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
const md = (s) => String(s ?? '').replace(/([_*`[])/g, '\\$1');
const FULFILL_ES = { NEW: 'Nuevo', PREPARING: 'Preparando 👨‍🍳', READY: 'Listo para entregar ✅', DELIVERED: 'Entregado 📦' };
const NEXT = { NEW: 'PREPARING', PREPARING: 'READY', READY: 'DELIVERED' };

function catalogText(products, markdown = false) {
  if (!products.length) return 'Aún no hay productos.';
  return products.map((p) => `• ${markdown ? md(p.name) : p.name} — ${money(p.price)}`).join('\n');
}

function merchantHelp(m) {
  return [
    `🏪 *${md(m.name)}* — CoDi: ${m.codi_status} · ${m.is_open ? '🟢 Abierto' : '🔴 Cerrado'}`,
    '',
    '/catalogo — ver productos · /agregar — agregar (texto o foto)',
    '/precio gringa 65 — cambiar un precio · /quitar gringa',
    '/cobrar 150 Mesa 3 — QR de cobro rápido',
    '/qr — QR de mostrador (monto abierto) para imprimir',
    '/pedidos — pedidos por entregar · /ventas — resumen',
    '/abrir · /cerrar — recibir o pausar pedidos',
    '/link — links para compartir · /panel — entrar al panel web',
  ].join('\n');
}

function linksText(m) {
  const lines = [`🛒 Tienda web: ${storeUrl(m)}`];
  const b = botStoreUrl(m);
  if (b) lines.push(`🤖 Bot vendedor: ${b}`);
  lines.push('🔐 Para entrar a tu panel web escribe /panel (te mando un link de un solo uso).');
  return lines.join('\n');
}

const fulfillKeyboard = (o) => (NEXT[o.fulfillment] ? new InlineKeyboard().text(`→ ${FULFILL_ES[NEXT[o.fulfillment]]}`, `ful:${o.code}:${NEXT[o.fulfillment]}`) : undefined);

export function buildBot(token = config.telegram.token) {
  const bot = new Bot(token);

  // Límite por chat: 20 mensajes por minuto (evita abuso y gasto de IA).
  bot.use(async (ctx, next) => {
    const id = ctx.chat?.id;
    if (id && !hit('bot', id, 20, 60_000)) {
      if (hit('bot-warn', id, 1, 60_000)) await ctx.reply('Vas muy rápido 🙂 espera un minuto.').catch(() => {});
      return;
    }
    return next();
  });

  async function downloadPhoto(ctx) {
    const file = await ctx.getFile();
    if (file.file_size && file.file_size > 8 * 1024 * 1024) throw new M.ValidationError('La foto es muy pesada');
    const res = await fetch(`https://api.telegram.org/file/bot${token}/${file.file_path}`);
    return Buffer.from(await res.arrayBuffer()).toString('base64');
  }

  async function sendOrderCharge(ctx, order, merchant) {
    const kb = isMock() ? new InlineKeyboard().text('✅ Simular pago (demo)', `sim:${order.code}`) : undefined;
    const mins = Math.round(config.pey.qrExpirationSeconds / 60);
    const caption = `${md(merchant.name)}\n${md(order.concept)}\nTotal: *${money(order.total)}*`;
    if (order.method === 'PN') {
      await ctx.reply(`${caption}\n\n📲 Te mandé el cobro CoDi a tu celular. Ábrelo en la app de tu banco y autorízalo (vence en ${mins} min). Te aviso aquí cuando llegue.`, { parse_mode: 'Markdown', reply_markup: kb });
    } else {
      await ctx.replyWithPhoto(new InputFile(dataUrlToBuffer(order.qr_image), 'codi.png'), {
        caption: `${caption}\n\nEscanea con la app de tu banco (CoDi) · vence en ${mins} min.\nTambién puedes abrirlo aquí: ${config.baseUrl}/p/${order.code}\nTe aviso cuando se confirme.`,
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
      const blocked = M.cannotSell(m);
      setState(ctx.chat.id, { mode: 'buy', merchantId: m.id });
      return ctx.reply(`¡Hola! Bienvenido a *${md(m.name)}* 👋${m.verified ? ' ✔' : ''}\n\n${catalogText(M.listProducts(m.id), true)}\n\n${blocked ? `⚠️ ${md(blocked)}` : 'Dime qué se te antoja, por ejemplo: _"quiero 3 de pastor y una horchata"_'}`, { parse_mode: 'Markdown' });
    }
    if (payload.startsWith('v_')) {
      // Vincula el chat a una tienda creada en la web (token de un solo uso generado desde el panel).
      const id = consumeLoginCode('LINK_TELEGRAM', payload.slice(2));
      if (!id) return ctx.reply('Ese link de vinculación ya se usó o venció. Genera otro desde tu panel.');
      M.linkTelegram(id, ctx.chat.id);
      const m = M.getMerchantById(id);
      return ctx.reply(`✅ Listo, este chat quedó vinculado a *${md(m.name)}*. Aquí te avisaré de cada venta.\n\n${merchantHelp(m)}`, { parse_mode: 'Markdown' });
    }
    const existing = M.getMerchantByChat(ctx.chat.id);
    if (existing && payload !== 'comercio') {
      setState(ctx.chat.id, {});
      return ctx.reply(merchantHelp(existing), { parse_mode: 'Markdown' });
    }
    if (payload === 'comercio') return startOnboarding(ctx);
    return ctx.reply('¡Hola! Soy CobraYa: cobro con CoDi por tu negocio, sin terminal ni comisiones de tarjeta. El dinero llega directo a tu cuenta.', {
      reply_markup: new InlineKeyboard().text('🏪 Tengo un negocio', 'onboard'),
    });
  });

  async function startOnboarding(ctx) {
    setState(ctx.chat.id, { mode: 'onboard', step: 'name', data: {} });
    await ctx.reply('Vamos a darte de alta en 1 minuto. ¿Cómo se llama tu negocio?');
  }
  bot.callbackQuery('onboard', async (ctx) => { await ctx.answerCallbackQuery(); await startOnboarding(ctx); });
  bot.callbackQuery('testclabe', async (ctx) => { await ctx.answerCallbackQuery(); await handleOnboardText(ctx, config.pey.testClabe); });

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
    await ctx.reply('Escríbeme tus productos como quieras (ej. "Torta $55, refresco 25") o mándame una foto de tu menú 📸. Te los muestro para que confirmes antes de publicarlos.');
  });

  bot.command('precio', async (ctx) => {
    const m = await requireMerchant(ctx); if (!m) return;
    await editPrice(ctx, m, ctx.match || '');
  });

  bot.command('quitar', async (ctx) => {
    const m = await requireMerchant(ctx); if (!m) return;
    const p = M.findProduct(m.id, ctx.match || '');
    if (!p) return ctx.reply('No encontré ese producto. Uso: /quitar gringa');
    M.deactivateProduct(m.id, p.id);
    await ctx.reply(`Quité "${p.name}" del catálogo.`);
  });

  bot.command(['abrir', 'cerrar'], async (ctx) => {
    const m = await requireMerchant(ctx); if (!m) return;
    const open = ctx.message.text.startsWith('/abrir');
    M.setOpen(m.id, open);
    await ctx.reply(open ? '🟢 Abierto: ya recibes pedidos.' : '🔴 Cerrado: no se aceptan pedidos nuevos hasta que escribas /abrir.');
  });

  bot.command('link', async (ctx) => {
    const m = await requireMerchant(ctx); if (!m) return;
    await ctx.reply(linksText(m));
  });

  bot.command('panel', async (ctx) => {
    const m = await requireMerchant(ctx); if (!m) return;
    const t = createLoginCode(m.id, 'MAGIC');
    await ctx.reply(`🔐 Tu link de acceso (un solo uso, vence en 10 min). No lo compartas:\n${magicLinkUrl(t)}`);
  });

  bot.command('ventas', async (ctx) => {
    const m = await requireMerchant(ctx); if (!m) return;
    const s = M.salesSummary(m.id);
    await ctx.reply(`📊 Hoy: ${money(s.todayTotal)} (${s.todayCount} pagos)\nTotal: ${money(s.allTotal)} (${s.allCount} pagos)\nPor entregar: ${s.toDeliver} · Cobros pendientes: ${s.pending}`);
  });

  bot.command('pedidos', async (ctx) => {
    const m = await requireMerchant(ctx); if (!m) return;
    const list = O.listOrders(m.id, 50).filter((o) => o.kind === 'ORDER' && o.status === 'PAID' && o.fulfillment !== 'DELIVERED').slice(0, 10);
    if (!list.length) return ctx.reply('No tienes pedidos por entregar 🙌');
    for (const o of list) {
      const items = JSON.parse(o.items_json).map((l) => `${l.qty} × ${l.name}`).join(', ');
      await ctx.reply(`#${o.code} · ${money(o.total)}\n${items}\nEstado: ${FULFILL_ES[o.fulfillment]}`, { reply_markup: fulfillKeyboard(o) });
    }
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

  bot.command('qr', async (ctx) => {
    const m = await requireMerchant(ctx); if (!m) return;
    try {
      const o = await O.getOrCreateStaticQr(m.id);
      await ctx.replyWithPhoto(new InputFile(dataUrlToBuffer(o.qr_image), 'qr-mostrador.png'), {
        caption: `QR de mostrador de ${m.name}: el cliente escanea y escribe el monto. No vence y te aviso aquí cada pago.\nVersión para imprimir: entra con /panel → "QR de mostrador".`,
        reply_markup: isMock() ? new InlineKeyboard().text('✅ Simular pago de $50 (demo)', `sim:${o.code}`) : undefined,
      });
    } catch (e) { await ctx.reply(friendlyError(e)); }
  });

  bot.command('ayuda', async (ctx) => {
    const m = M.getMerchantByChat(ctx.chat.id);
    await ctx.reply(m ? merchantHelp(m) : 'Usa /start para comenzar.', { parse_mode: m ? 'Markdown' : undefined });
  });

  async function editPrice(ctx, m, text) {
    const match = String(text).match(/^(.+?)\s+(?:a\s+)?\$?\s*(\d+(?:[.,]\d{1,2})?)\s*(?:pesos)?$/i);
    if (!match) return ctx.reply('Uso: /precio gringa 65');
    const p = M.findProduct(m.id, match[1]);
    if (!p) return ctx.reply(`No encontré "${match[1]}" en tu catálogo.`);
    M.updatePrice(m.id, p.id, match[2].replace(',', '.'));
    return ctx.reply(`Listo: ${p.name} ahora cuesta ${money(round2(match[2].replace(',', '.')))}.`);
  }

  // ---------- Catálogo: la IA propone, el comercio confirma ----------
  async function proposeCatalog(ctx, st, products) {
    const clean = M.sanitizeProducts(products);
    if (!clean.length) return ctx.reply('No entendí productos con precio. Prueba así: "Torta $55, refresco 25, agua 20".');
    setState(ctx.chat.id, { ...st, pending: clean });
    await ctx.reply(`Entendí esto:\n${catalogText(clean)}\n\n¿Lo publico? Si algo está mal, escríbeme la corrección (ej. "gringa a 65") o mándame la lista otra vez.`, {
      reply_markup: new InlineKeyboard().text('✅ Publicar', 'cat:ok').text('🗑️ Descartar', 'cat:no'),
    });
  }

  bot.callbackQuery('cat:ok', async (ctx) => {
    await ctx.answerCallbackQuery();
    const st = getState(ctx.chat.id);
    if (!st.pending?.length) return ctx.reply('No tengo productos por publicar.');
    const added = M.addProducts(st.merchantId, st.pending);
    const m = M.getMerchantById(st.merchantId);
    setState(ctx.chat.id, {});
    await ctx.reply(`Publiqué ${added.length} producto(s) ✅`);
    if (st.mode === 'onboard') {
      await ctx.reply(`🎉 ¡Listo! Tu tienda ya está en línea.\n\n${linksText(m)}\n\nComparte el link del bot o de la tienda y yo atiendo a tus clientes. Te aviso aquí cada venta.`);
      await ctx.reply(merchantHelp(m), { parse_mode: 'Markdown' });
    }
  });

  bot.callbackQuery('cat:no', async (ctx) => {
    await ctx.answerCallbackQuery();
    const st = getState(ctx.chat.id);
    setState(ctx.chat.id, { ...st, pending: [] });
    await ctx.reply('Descartado. Mándame la lista de nuevo cuando quieras.');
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

  // Estado de entrega: solo el comercio dueño del pedido puede moverlo.
  bot.callbackQuery(/^ful:([\w-]+):(PREPARING|READY|DELIVERED)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const m = M.getMerchantByChat(ctx.chat.id);
    if (!m) return;
    try {
      const o = O.setFulfillment(m.id, ctx.match[1], ctx.match[2]);
      await ctx.reply(`#${o.code}: ${FULFILL_ES[o.fulfillment]}`, { reply_markup: fulfillKeyboard(o) });
    } catch (e) { await ctx.reply(friendlyError(e)); }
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
    try {
      const products = await parseCatalog({ imageBase64: await downloadPhoto(ctx), imageMime: 'image/jpeg' });
      if (!products.length) return ctx.reply('No pude leer productos en la foto. Escríbelos, por ejemplo: "Torta $55, refresco 25".');
      await proposeCatalog(ctx, st, products);
    } catch (e) { await ctx.reply(friendlyError(e)); }
  });

  // ---------- Texto libre: según el modo de la conversación ----------
  async function handleOnboardText(ctx, text) {
    const st = getState(ctx.chat.id);
    const data = st.data || {};
    if (st.step === 'name') {
      if (text.length < 3) return ctx.reply('Escribe el nombre completo de tu negocio.');
      if (M.looksLikeImpersonation(text)) return ctx.reply('Ese nombre se parece a una marca o institución conocida. Usa el nombre real de tu negocio.');
      setState(ctx.chat.id, { ...st, step: 'owner', data: { ...data, name: text.slice(0, 80) } });
      return ctx.reply('¿A nombre de quién está la cuenta bancaria? (como aparece en el banco)');
    }
    if (st.step === 'owner') {
      setState(ctx.chat.id, { ...st, step: 'clabe', data: { ...data, ownerName: text.slice(0, 120) } });
      return ctx.reply('Ahora tu CLABE interbancaria (18 dígitos). Ahí te llega el dinero directo; nosotros nunca lo tocamos.\n\nAl continuar aceptas nuestro aviso de privacidad: ' + `${config.baseUrl}/privacidad`, {
        reply_markup: new InlineKeyboard().text('Usar CLABE de prueba (demo)', 'testclabe'),
      });
    }
    if (st.step === 'clabe') {
      try {
        const m = await M.createMerchant({ ...data, clabe: text, telegramChatId: ctx.chat.id });
        setState(ctx.chat.id, { mode: 'onboard', step: 'catalog', merchantId: m.id });
        await ctx.deleteMessage().catch(() => {}); // no dejar la CLABE visible en el chat
        const status = m.codi_status === 'ACTIVE' ? '✅ CoDi activo.' : `⏳ Banxico está activando tu cuenta (estado ${m.codi_status}, suele tardar ~5 días hábiles). Te aviso cuando quede.`;
        return ctx.reply(`${status}\n\nÚltimo paso: dime qué vendes y a qué precio, como se lo dirías a un cliente (ej. "tacos de pastor a $25, gringas $60"), o mándame foto de tu menú 📸`);
      } catch (e) {
        return ctx.reply(`${friendlyError(e)}. Revísala y mándala de nuevo.`);
      }
    }
    if (st.step === 'catalog') return handleCatalogText(ctx, st, text);
  }

  async function handleCatalogText(ctx, st, text) {
    // Corrección sobre la propuesta pendiente: "gringa a 65"
    const fix = text.match(/^(?:cambia\s+)?(?:la\s+|el\s+)?(.+?)\s+(?:a|en|=)\s*\$?\s*(\d+(?:[.,]\d{1,2})?)$/i);
    if (st.pending?.length && fix) {
      const q = fix[1].toLowerCase();
      const idx = st.pending.findIndex((p) => p.name.toLowerCase().includes(q.replace(/s$/, '')));
      if (idx >= 0) {
        st.pending[idx].price = round2(fix[2].replace(',', '.'));
        return proposeCatalog(ctx, st, st.pending);
      }
    }
    return proposeCatalog(ctx, st, await parseCatalog({ text }));
  }

  async function handleBuyText(ctx, st, text) {
    if (st.step === 'phone') {
      const phone = text.replace(/\D/g, '');
      if (!isValidPhone(phone)) return ctx.reply('Necesito 10 dígitos, por ejemplo 5512345678.');
      await ctx.deleteMessage().catch(() => {});
      return chargeBuyer(ctx, st, 'PN', phone);
    }
    const m = M.getMerchantById(st.merchantId);
    const blocked = M.cannotSell(m);
    if (blocked) return ctx.reply(blocked);
    const products = M.listProducts(st.merchantId);
    if (/\b(menu|menú|carta|que (tienes|venden|hay)|precios?)\b/i.test(text)) return ctx.reply(catalogText(products));
    const { items, note } = await parseOrder(text.slice(0, 500), products);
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
    const text = ctx.message.text.trim().slice(0, 2000);
    if (text.startsWith('/')) return;
    const st = getState(ctx.chat.id);
    try {
      if (st.mode === 'onboard') return await handleOnboardText(ctx, text);
      if (st.mode === 'catalog') return await handleCatalogText(ctx, st, text);
      if (st.mode === 'buy') return await handleBuyText(ctx, st, text);
      const m = M.getMerchantByChat(ctx.chat.id);
      if (m && /^cambia\s+/i.test(text)) return await editPrice(ctx, m, text.replace(/^cambia\s+(la\s+|el\s+)?/i, ''));
      return ctx.reply(m ? merchantHelp(m) : 'Usa /start para comenzar.', { parse_mode: m ? 'Markdown' : undefined });
    } catch (e) {
      console.error('[bot]', e);
      return ctx.reply('Algo falló, intenta de nuevo.');
    }
  });

  bot.catch((err) => console.error('[bot] error:', err.error?.message || err));

  // ---------- Avisos (los disparan el webhook de Pey y el panel) ----------
  const send = (chatId, text, extra) => (chatId ? bot.api.sendMessage(chatId, text, extra).catch((e) => console.error('[bot] aviso falló:', e.message)) : null);

  bus.on('order.paid', async ({ order, merchant, overpaid }) => {
    await send(order.customer_chat_id, `✅ ¡Pago recibido! ${money(order.total)} a ${merchant.name}.\nComprobante #${order.code}. ${order.kind === 'ORDER' ? 'Te aviso cuando tu pedido esté listo.' : '¡Gracias!'}`);
    const items = JSON.parse(order.items_json || '[]');
    const detail = items.length ? items.map((l) => `${l.qty} × ${l.name}`).join(', ') : order.concept;
    const warn = overpaid > 0 ? `\n⚠️ El cliente pagó ${money(overpaid)} de más: devuélveselo.` : '';
    await send(merchant.telegram_chat_id, `💰 Venta cobrada: ${money(order.total)}\n${detail}\nCanal: ${order.channel} · #${order.code}${warn}`,
      order.kind === 'ORDER' ? { reply_markup: fulfillKeyboard(order) } : undefined);
  });
  bus.on('order.partial', async ({ order, merchant, remaining }) => {
    await send(order.customer_chat_id, `Recibimos ${money(order.amount_paid)} de ${money(order.total)}. Faltan ${money(remaining)} para completar tu pedido #${order.code}.`);
    await send(merchant.telegram_chat_id, `🟡 Pago parcial en #${order.code}: ${money(order.amount_paid)} de ${money(order.total)}. No entregues hasta completar.`);
  });
  bus.on('payment.extra', async ({ order, merchant, amount }) => {
    await send(merchant.telegram_chat_id, `⚠️ Pago extra de ${money(amount)} en el pedido #${order.code}, que ya estaba pagado (posible doble pago). Devuélveselo al cliente.`);
  });
  bus.on('payment.static', async ({ merchant, amount }) => {
    await send(merchant.telegram_chat_id, `💰 Pago en mostrador: ${money(amount)}`);
  });
  bus.on('order.expired', async ({ order }) => {
    await send(order.customer_chat_id, `⌛ Tu cobro #${order.code} venció sin pago. Si aún lo quieres, dime tu pedido otra vez.`);
  });
  bus.on('order.fulfillment', async ({ order, merchant }) => {
    const msg = { PREPARING: 'está en preparación 👨‍🍳', READY: '¡ya está listo! ✅', DELIVERED: 'fue entregado. ¡Buen provecho! 📦' }[order.fulfillment];
    if (msg) await send(order.customer_chat_id, `Tu pedido #${order.code} en ${merchant.name} ${msg}`);
  });
  bus.on('login.otp', async ({ merchant, code }) => {
    await send(merchant.telegram_chat_id, `🔐 Tu código para entrar al panel es: ${code}\nVence en 10 minutos. Si no lo pediste, ignora este mensaje.`);
  });
  bus.on('merchant.activated', async ({ merchant }) => {
    await send(merchant.telegram_chat_id, '🎉 Banxico activó tu cuenta: ya puedes cobrar con CoDi.');
  });
  bus.on('merchant.reported', async ({ merchant, suspended }) => {
    if (suspended) await send(merchant.telegram_chat_id, '⚠️ Tu tienda fue suspendida temporalmente por reportes de clientes. Contáctanos para revisarla.');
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
    { command: 'pedidos', description: 'Pedidos por entregar' },
    { command: 'cobrar', description: 'QR de cobro rápido: /cobrar 150 concepto' },
    { command: 'qr', description: 'QR de mostrador (monto abierto)' },
    { command: 'catalogo', description: 'Ver productos' },
    { command: 'agregar', description: 'Agregar productos' },
    { command: 'precio', description: 'Cambiar precio: /precio gringa 65' },
    { command: 'ventas', description: 'Resumen de ventas' },
    { command: 'abrir', description: 'Recibir pedidos' },
    { command: 'cerrar', description: 'Pausar pedidos' },
    { command: 'panel', description: 'Link de acceso al panel web' },
    { command: 'link', description: 'Links para compartir' },
  ]);
  if (!config.telegram.botUsername) config.telegram.botUsername = (await bot.api.getMe()).username;
  bot.start({ drop_pending_updates: true });
  console.log(`  Bot: @${config.telegram.botUsername}`);
  return bot;
}
