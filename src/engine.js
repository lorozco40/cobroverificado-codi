// Motor de conversación independiente del canal (WhatsApp o Telegram).
// El comercio se da de alta y opera platicando; el comprador pide en lenguaje natural y paga con CoDi sin salir del chat.
// Los canales entregan eventos { chatId:'wa:…'|'tg:…', type:'text'|'button'|'image', text, buttonId, getImage, phone }.
import { config } from './config.js';
import { getDb } from './db.js';
import { bus } from './events.js';
import * as M from './merchants.js';
import * as O from './orders.js';
import * as L from './paymentLinks.js';
import { parseCatalog, parseOrder } from './ai.js';
import { simulatePayment, canSimulate } from './webhooks.js';
import { storeUrl, storeChatLinks, magicLinkUrl, payUrl, paymentLinkUrl } from './links.js';
import { createLoginCode, consumeLoginCode, hit } from './security.js';
import { money, isValidPhone, round2 } from './utils.js';
import { PeyError } from './pey.js';

// ---------- Canales registrados ----------
const channels = new Map(); // 'wa' | 'tg' -> { send(chatId, msg) }
export const registerChannel = (prefix, impl) => channels.set(prefix, impl);
export const hasChannel = (chatId) => channels.has(String(chatId || '').split(':')[0]);
export const resetChannels = () => channels.clear();

export async function send(chatId, msg) {
  if (!chatId) return null;
  const ch = channels.get(String(chatId).split(':')[0]);
  if (!ch) return null;
  return ch.send(chatId, typeof msg === 'string' ? { text: msg } : msg);
}
const sendSafe = (chatId, msg) => send(chatId, msg).catch((e) => console.error(`[chat] envío a ${String(chatId).slice(0, 6)}… falló:`, e.message));

// ---------- Estado de conversación (SQLite) ----------
function getState(chatId) {
  const row = getDb().prepare('SELECT state FROM chat_state WHERE chat_id = ?').get(String(chatId));
  return row ? JSON.parse(row.state) : {};
}
function setState(chatId, state) {
  getDb().prepare(`INSERT INTO chat_state (chat_id, state, updated_at) VALUES (?, ?, datetime('now'))
    ON CONFLICT(chat_id) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at`).run(String(chatId), JSON.stringify(state));
}

// ---------- Utilidades de texto ----------
// Los dos canales entienden *negritas* y _cursivas_; a lo que escribe el usuario le quitamos esos símbolos.
const clean = (s) => String(s ?? '').replace(/[*_`[\]]/g, '');
const dataUrlToBuffer = (d) => Buffer.from(String(d).split(',')[1] || '', 'base64');
const friendlyError = (e) => (e instanceof M.ValidationError ? e.message : e instanceof PeyError ? `Pey no aceptó el cobro: ${e.message}` : 'Algo falló, intenta de nuevo.');
const last10 = (phone) => String(phone || '').replace(/\D/g, '').slice(-10);
const FULFILL_ES = { NEW: 'Nuevo', PREPARING: 'Preparando 👨‍🍳', READY: 'Listo ✅', DELIVERED: 'Entregado 📦' };
const NEXT = { NEW: 'PREPARING', PREPARING: 'READY', READY: 'DELIVERED' };
const NEXT_LABEL = { PREPARING: '→ Preparando', READY: '→ Listo', DELIVERED: '→ Entregado' };
const fulfillButtons = (o) => (NEXT[o.fulfillment] ? [{ id: `ful:${o.code}:${NEXT[o.fulfillment]}`, title: NEXT_LABEL[NEXT[o.fulfillment]] }] : undefined);

function catalogText(products) {
  if (!products.length) return 'Aún no hay productos.';
  return products.map((p) => `• ${clean(p.name)} — ${money(p.price)}`).join('\n');
}

function merchantHelp(m) {
  return [
    `🏪 *${clean(m.name)}* — CoDi: ${m.codi_status} · ${m.is_open ? '🟢 Abierto' : '🔴 Cerrado'}`,
    '',
    'Escríbeme cualquiera de estas palabras:',
    '• *pedidos* — por entregar · *ventas* — resumen',
    '• *cobrar 150 Mesa 3* — QR de cobro rápido',
    '• *liga 350 Clase de yoga* — link de pago para compartir',
    '• *qr* — QR de mostrador (monto abierto)',
    '• *catalogo* · *agregar* · *precio gringa 65* · *quitar gringa*',
    '• *abrir* · *cerrar* — recibir o pausar pedidos',
    '• *links* — para compartir · *panel* — entrar al panel web',
  ].join('\n');
}

function linksText(m) {
  const { wa, tg } = storeChatLinks(m);
  const lines = [`🛒 Tienda web: ${storeUrl(m)}`];
  if (wa) lines.push(`💬 Pedidos por WhatsApp: ${wa}`);
  if (tg) lines.push(`🤖 Pedidos por Telegram: ${tg}`);
  lines.push('🔐 Para entrar a tu panel web escribe *panel* (te mando un link de un solo uso).');
  return lines.join('\n');
}

const WELCOME = '¡Hola! Soy *CobroVerificado* 👋 Cobro con CoDi por tu negocio: tomo pedidos por chat, mando el cobro y te aviso cuando el dinero ya está en tu cuenta. Sin terminal y sin comisión de tarjeta.';

// ---------- Envío de cobros ----------
async function sendCharge(chatId, order, merchant) {
  const mins = Math.round(config.pey.qrExpirationSeconds / 60);
  const head = `*${clean(merchant.name)}*\n${clean(order.concept)}\nTotal: *${money(order.total)}*`;
  const buttons = canSimulate(order) ? [{ id: `sim:${order.code}`, title: '✅ Simular pago' }] : undefined;
  if (order.method === 'PN') {
    return send(chatId, { text: `${head}\n\n📲 Te mandé el cobro CoDi al celular ••••${order.customer_phone_last4}. Ábrelo en la app de tu banco y autorízalo (vence en ${mins} min). Te aviso aquí cuando llegue.`, buttons });
  }
  return send(chatId, {
    image: { buffer: dataUrlToBuffer(order.qr_image), filename: 'codi.png' },
    text: `${head}\n\nEscanea el QR con la app de tu banco (CoDi) · vence en ${mins} min.\nSi pagas desde este mismo celular, abre: ${payUrl(order.code)}\nTe aviso aquí cuando se confirme.`,
    buttons,
  });
}

// ---------- Flujos ----------
async function startOnboarding(chatId) {
  setState(chatId, { mode: 'onboard', step: 'name', data: {} });
  await send(chatId, 'Vamos a darte de alta en 1 minuto. ¿Cómo se llama tu negocio?');
}

async function enterStore(chatId, slug) {
  const m = M.getMerchantBySlug(slug);
  if (!m) return send(chatId, 'No encontré esa tienda. Pídele al negocio su link.');
  setState(chatId, { mode: 'buy', merchantId: m.id });
  const blocked = M.cannotSell(m);
  return send(chatId, `¡Bienvenido a *${clean(m.name)}*!${m.verified ? ' ✔' : ''}\n\n${catalogText(M.listProducts(m.id))}\n\n${blocked ? `⚠️ ${blocked}` : 'Dime qué se te antoja, por ejemplo: _"quiero 3 de pastor y una horchata"_'}`);
}

async function proposeCatalog(chatId, st, products) {
  const list = M.sanitizeProducts(products);
  if (!list.length) return send(chatId, 'No entendí productos con precio. Prueba así: "Torta $55, refresco 25, agua 20".');
  setState(chatId, { ...st, pending: list });
  return send(chatId, {
    text: `Entendí esto:\n${catalogText(list)}\n\n¿Lo publico? Si algo está mal, escríbeme la corrección (ej. "gringa a 65") o mándame la lista otra vez.`,
    buttons: [{ id: 'cat:ok', title: '✅ Publicar' }, { id: 'cat:no', title: '🗑️ Descartar' }],
  });
}

async function editPrice(chatId, m, text) {
  const match = String(text).match(/^(.+?)\s+(?:a\s+)?\$?\s*(\d+(?:[.,]\d{1,2})?)\s*(?:pesos)?$/i);
  if (!match) return send(chatId, 'Escribe así: *precio gringa 65*');
  const p = M.findProduct(m.id, match[1]);
  if (!p) return send(chatId, `No encontré "${clean(match[1])}" en tu catálogo.`);
  const price = round2(match[2].replace(',', '.'));
  M.updatePrice(m.id, p.id, price);
  return send(chatId, `Listo: ${clean(p.name)} ahora cuesta ${money(price)}.`);
}

async function chargeBuyer(chatId, st, method, phone) {
  const m = M.getMerchantById(st.merchantId);
  try {
    const o = await O.createOrder({ merchantId: m.id, items: st.items, method, phone, channel: chatId.split(':')[0] === 'wa' ? 'whatsapp' : 'telegram', customerChatId: chatId });
    setState(chatId, { mode: 'buy', merchantId: m.id, lastOrder: o.code });
    await sendCharge(chatId, o, m);
  } catch (e) { await send(chatId, friendlyError(e)); }
}

// ---------- Comandos del comercio (con o sin "/") ----------
const MERCHANT_COMMANDS = {
  async catalogo(chatId, m) { return send(chatId, catalogText(M.listProducts(m.id))); },
  async menu(chatId, m) { return send(chatId, catalogText(M.listProducts(m.id))); },
  async agregar(chatId, m) {
    setState(chatId, { mode: 'catalog', merchantId: m.id });
    return send(chatId, 'Escríbeme tus productos como quieras (ej. "Torta $55, refresco 25") o mándame una foto de tu menú 📸. Te los muestro para que confirmes antes de publicarlos.');
  },
  async precio(chatId, m, args) { return editPrice(chatId, m, args); },
  async cambia(chatId, m, args) { return editPrice(chatId, m, args.replace(/^(la|el)\s+/i, '')); },
  async quitar(chatId, m, args) {
    const p = M.findProduct(m.id, args);
    if (!p) return send(chatId, 'No encontré ese producto. Escribe: *quitar gringa*');
    M.deactivateProduct(m.id, p.id);
    return send(chatId, `Quité "${clean(p.name)}" del catálogo.`);
  },
  async abrir(chatId, m) { M.setOpen(m.id, true); return send(chatId, '🟢 Abierto: ya recibes pedidos.'); },
  async cerrar(chatId, m) { M.setOpen(m.id, false); return send(chatId, '🔴 Cerrado: no se aceptan pedidos nuevos hasta que escribas *abrir*.'); },
  async links(chatId, m) { return send(chatId, linksText(m)); },
  async link(chatId, m) { return send(chatId, linksText(m)); },
  async panel(chatId, m) {
    const t = createLoginCode(m.id, 'MAGIC');
    return send(chatId, `🔐 Tu link de acceso al panel (un solo uso, vence en 10 min). No lo compartas:\n${magicLinkUrl(t)}`);
  },
  async ventas(chatId, m) {
    const s = M.salesSummary(m.id);
    return send(chatId, `📊 Hoy: ${money(s.todayTotal)} (${s.todayCount} pagos)\nTotal: ${money(s.allTotal)} (${s.allCount} pagos)\nPor entregar: ${s.toDeliver} · Cobros pendientes: ${s.pending}`);
  },
  async pedidos(chatId, m) {
    const list = O.listOrders(m.id, 50).filter((o) => o.kind === 'ORDER' && o.status === 'PAID' && o.fulfillment !== 'DELIVERED').slice(0, 10);
    if (!list.length) return send(chatId, 'No tienes pedidos por entregar 🙌');
    for (const o of list) {
      const items = JSON.parse(o.items_json).map((l) => `${l.qty} × ${clean(l.name)}`).join(', ');
      await send(chatId, { text: `#${o.code} · ${money(o.total)}\n${items}\nEstado: ${FULFILL_ES[o.fulfillment]}`, buttons: fulfillButtons(o) });
    }
  },
  async cobrar(chatId, m, args) {
    const [amountStr, ...rest] = args.split(/\s+/);
    const amount = Number(String(amountStr || '').replace(/[$,]/g, ''));
    if (!(amount > 0)) return send(chatId, 'Escribe así: *cobrar 150 Mesa 3*');
    try {
      const o = await O.createOrder({ merchantId: m.id, amount, concept: rest.join(' ') || undefined, channel: 'chat-mostrador' });
      return sendCharge(chatId, o, m);
    } catch (e) { return send(chatId, friendlyError(e)); }
  },
  async liga(chatId, m, args) {
    const [amountStr, ...rest] = args.split(/\s+/);
    try {
      const l = L.createLink(m.id, { amount: String(amountStr || '').replace(/[$,]/g, ''), title: rest.join(' ') });
      return send(chatId, `🔗 Link de pago de ${money(l.amount)} — ${clean(l.title)}\n${paymentLinkUrl(l.code)}\n\nCompártelo por WhatsApp o redes: cada persona que lo abra recibe su propio QR y te aviso cada pago.`);
    } catch (e) { return send(chatId, friendlyError(e).replace('Monto', 'Escribe así: *liga 350 Clase de yoga*. Monto')); }
  },
  async qr(chatId, m) {
    try {
      const o = await O.getOrCreateStaticQr(m.id);
      return send(chatId, {
        image: { buffer: dataUrlToBuffer(o.qr_image), filename: 'qr-mostrador.png' },
        text: `QR de mostrador de ${clean(m.name)}: el cliente escanea y escribe el monto. No vence y te aviso aquí cada pago.\nVersión para imprimir: escribe *panel* → "QR de mostrador".`,
        buttons: canSimulate(o) ? [{ id: `sim:${o.code}`, title: '✅ Simular $50' }] : undefined,
      });
    } catch (e) { return send(chatId, friendlyError(e)); }
  },
  async ayuda(chatId, m) { return send(chatId, merchantHelp(m)); },
};

// ---------- Texto según el modo ----------
async function handleOnboardText(chatId, text) {
  const st = getState(chatId);
  const data = st.data || {};
  if (st.step === 'name') {
    if (text.length < 3) return send(chatId, 'Escribe el nombre completo de tu negocio.');
    if (M.looksLikeImpersonation(text)) return send(chatId, 'Ese nombre se parece a una marca o institución conocida. Usa el nombre real de tu negocio.');
    setState(chatId, { ...st, step: 'owner', data: { ...data, name: text.slice(0, 80) } });
    return send(chatId, '¿A nombre de quién está la cuenta bancaria? (como aparece en el banco)');
  }
  if (st.step === 'owner') {
    setState(chatId, { ...st, step: 'clabe', data: { ...data, ownerName: text.slice(0, 120) } });
    return send(chatId, {
      text: `Ahora tu CLABE interbancaria (18 dígitos). Ahí te llega el dinero directo; nosotros nunca lo tocamos.\n\nAl continuar aceptas el aviso de privacidad: ${config.baseUrl}/privacidad`,
      buttons: [{ id: 'testclabe', title: 'Usar CLABE de prueba' }],
    });
  }
  if (st.step === 'clabe') {
    try {
      const m = await M.createMerchant({ ...data, clabe: text, chatId });
      setState(chatId, { mode: 'onboard', step: 'catalog', merchantId: m.id });
      const status = m.codi_status === 'ACTIVE' ? '✅ CoDi activo.' : `⏳ Banxico está activando tu cuenta (estado ${m.codi_status}, suele tardar ~5 días hábiles). Te aviso cuando quede.`;
      return send(chatId, `${status}\n\nÚltimo paso: dime qué vendes y a qué precio, como se lo dirías a un cliente (ej. "tacos de pastor a $25, gringas $60"), o mándame foto de tu menú 📸`);
    } catch (e) {
      return send(chatId, `${friendlyError(e)}. Revísala y mándala de nuevo.`);
    }
  }
  if (st.step === 'catalog') return handleCatalogText(chatId, st, text);
}

async function handleCatalogText(chatId, st, text) {
  const fix = text.match(/^(?:cambia\s+)?(?:la\s+|el\s+)?(.+?)\s+(?:a|en|=)\s*\$?\s*(\d+(?:[.,]\d{1,2})?)$/i);
  if (st.pending?.length && fix) {
    const q = fix[1].toLowerCase().replace(/s$/, '');
    const idx = st.pending.findIndex((p) => p.name.toLowerCase().includes(q));
    if (idx >= 0) {
      st.pending[idx].price = round2(fix[2].replace(',', '.'));
      return proposeCatalog(chatId, st, st.pending);
    }
  }
  return proposeCatalog(chatId, st, await parseCatalog({ text }));
}

async function handleBuyText(chatId, st, text) {
  if (st.step === 'phone') {
    const phone = text.replace(/\D/g, '');
    if (!isValidPhone(phone)) return send(chatId, 'Necesito 10 dígitos, por ejemplo 5512345678.');
    return chargeBuyer(chatId, st, 'PN', phone);
  }
  if (/^otro (numero|número|celular)/i.test(text) && st.items?.length) {
    setState(chatId, { ...st, step: 'phone' });
    return send(chatId, 'Escribe el celular a 10 dígitos ligado a tu app bancaria:');
  }
  const m = M.getMerchantById(st.merchantId);
  const blocked = M.cannotSell(m);
  if (blocked) return send(chatId, blocked);
  const products = M.listProducts(st.merchantId);
  if (/\b(menu|menú|carta|que (tienes|venden|hay)|precios?)\b/i.test(text)) return send(chatId, catalogText(products));
  const { items, note } = await parseOrder(text.slice(0, 500), products);
  if (!items.length) return send(chatId, `${note ? clean(note) + '\n\n' : ''}No ubiqué productos en tu mensaje. Esto es lo que hay:\n${catalogText(products)}`);
  const { lines, total } = O.priceItems(st.merchantId, items);
  setState(chatId, { ...st, step: 'confirm', items });
  const summary = lines.map((l) => `${l.qty} × ${clean(l.name)} — ${money(l.subtotal)}`).join('\n');
  const pushTitle = chatId.startsWith('wa:') ? '📲 Cobro a este cel' : '📲 Cobro a mi celular';
  return send(chatId, {
    text: `Tu pedido:\n${summary}\n\n*Total: ${money(total)}*${note ? `\n_${clean(note)}_` : ''}\n\n¿Cómo pagas?`,
    buttons: [{ id: 'pay:QR', title: '📷 QR CoDi' }, { id: 'pay:PN', title: pushTitle }, { id: 'pay:cancel', title: '✏️ Cambiar pedido' }],
  });
}

// ---------- Botones ----------
async function handleButton(evt) {
  const { chatId, buttonId } = evt;
  const st = getState(chatId);
  if (buttonId === 'onboard') return startOnboarding(chatId);
  if (buttonId === 'testclabe') return handleOnboardText(chatId, config.pey.testClabe);

  if (buttonId === 'cat:ok') {
    if (!st.pending?.length) return send(chatId, 'No tengo productos por publicar.');
    const added = M.addProducts(st.merchantId, st.pending);
    const m = M.getMerchantById(st.merchantId);
    setState(chatId, {});
    await send(chatId, `Publiqué ${added.length} producto(s) ✅`);
    if (st.mode === 'onboard') {
      await send(chatId, `🎉 ¡Listo! Tu tienda ya está en línea.\n\n${linksText(m)}\n\nComparte el link y yo atiendo a tus clientes. Te aviso aquí cada venta.`);
      await send(chatId, merchantHelp(m));
    }
    return;
  }
  if (buttonId === 'cat:no') { setState(chatId, { ...st, pending: [] }); return send(chatId, 'Descartado. Mándame la lista de nuevo cuando quieras.'); }

  if (buttonId === 'pay:cancel') { setState(chatId, { mode: 'buy', merchantId: st.merchantId }); return send(chatId, 'Listo, pedido borrado. ¿Qué te sirvo?'); }
  if (buttonId === 'pay:QR' || buttonId === 'pay:PN') {
    if (st.mode !== 'buy' || !st.items?.length) return send(chatId, 'No tengo un pedido pendiente. Dime qué quieres pedir.');
    if (buttonId === 'pay:QR') return chargeBuyer(chatId, st, 'QR');
    // En WhatsApp ya conocemos el celular del cliente: el cobro llega a ese mismo número.
    if (chatId.startsWith('wa:') && isValidPhone(last10(evt.phone || chatId))) {
      await chargeBuyer(chatId, st, 'PN', last10(evt.phone || chatId));
      return send(chatId, '¿Tu app bancaria está en otro número? Escribe *otro número*.');
    }
    setState(chatId, { ...st, step: 'phone' });
    return send(chatId, 'Escribe tu celular a 10 dígitos (el que tienes ligado a la app de tu banco):');
  }

  let match = buttonId.match(/^sim:(.+)$/);
  if (match) { const o = O.getOrderByCode(match[1]); if (o && canSimulate(o)) simulatePayment(o); return; }

  match = buttonId.match(/^ful:([\w-]+):(PREPARING|READY|DELIVERED)$/);
  if (match) {
    const m = M.getMerchantByChat(chatId);
    if (!m) return;
    try {
      const o = O.setFulfillment(m.id, match[1], match[2]);
      return send(chatId, { text: `#${o.code}: ${FULFILL_ES[o.fulfillment]}`, buttons: fulfillButtons(o) });
    } catch (e) { return send(chatId, friendlyError(e)); }
  }
}

// ---------- Entrada principal ----------
export async function handle(evt) {
  const { chatId } = evt;
  if (!hit('chat', chatId, 20, 60_000)) {
    if (hit('chat-warn', chatId, 1, 60_000)) await sendSafe(chatId, 'Vas muy rápido 🙂 espera un minuto.');
    return;
  }
  try {
    if (evt.type === 'button') return await handleButton(evt);
    const st = getState(chatId);

    if (evt.type === 'image') {
      const isCatalog = (st.mode === 'onboard' && st.step === 'catalog') || st.mode === 'catalog';
      if (!isCatalog) return send(chatId, 'Si es tu menú, primero escribe *agregar*.');
      await send(chatId, 'Leyendo tu menú… 🧐');
      const img = await evt.getImage();
      const products = await parseCatalog({ imageBase64: img.base64, imageMime: img.mime });
      if (!products.length) return send(chatId, 'No pude leer productos en la foto. Escríbelos, por ejemplo: "Torta $55, refresco 25".');
      return proposeCatalog(chatId, st, products);
    }
    if (evt.type !== 'text') return send(chatId, 'Por ahora entiendo texto, botones y fotos de menú 🙂');

    const text = String(evt.text || '').trim().slice(0, 2000);

    // Links de entrada: tienda (t_slug) o vinculación de chat (v_token), vengan de /start o de un wa.me prellenado.
    const store = text.match(/\bt_([a-z0-9-]{2,60})\b/);
    if (store) return enterStore(chatId, store[1]);
    const link = text.match(/\bv_([A-Za-z0-9_-]{20,})\b/);
    if (link) {
      const id = consumeLoginCode('LINK_TELEGRAM', link[1]);
      if (!id) return send(chatId, 'Ese link de vinculación ya se usó o venció. Genera otro desde tu panel.');
      M.linkChat(id, chatId);
      const m = M.getMerchantById(id);
      return send(chatId, `✅ Este chat quedó vinculado a *${clean(m.name)}*. Aquí te avisaré de cada venta.\n\n${merchantHelp(m)}`);
    }

    const [rawCmd, ...rest] = text.replace(/^\//, '').split(/\s+/);
    const cmd = rawCmd.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const args = rest.join(' ').trim();
    if (cmd === 'start' && /comercio/.test(args)) return startOnboarding(chatId);
    if (/^(quiero vender|tengo un negocio|alta|vender)\b/i.test(text) && st.mode !== 'onboard') return startOnboarding(chatId);

    if (st.mode === 'onboard') return await handleOnboardText(chatId, text);
    if (st.mode === 'catalog') return await handleCatalogText(chatId, st, text);

    const merchant = M.getMerchantByChat(chatId);
    if (merchant && MERCHANT_COMMANDS[cmd] && st.mode !== 'buy') return await MERCHANT_COMMANDS[cmd](chatId, merchant, args);
    if (st.mode === 'buy') {
      if (/^(salir|cancelar)$/i.test(text)) { setState(chatId, {}); return send(chatId, 'Listo, salí de la tienda.'); }
      return await handleBuyText(chatId, st, text);
    }
    if (merchant) return send(chatId, merchantHelp(merchant));
    return send(chatId, { text: `${WELCOME}\n\n¿Quieres comprar? Abre el link que te compartió el negocio.`, buttons: [{ id: 'onboard', title: '🏪 Tengo un negocio' }] });
  } catch (e) {
    console.error('[chat]', e);
    return sendSafe(chatId, 'Algo falló, intenta de nuevo.');
  }
}

// ---------- Avisos (webhook de Pey y panel) ----------
// Fuera de la ventana de 24 h WhatsApp exige plantilla aprobada; si está configurada se usa como respaldo.
async function notifyMerchant(merchant, text, extra = {}, template) {
  if (!merchant?.chat_id) return;
  try {
    await send(merchant.chat_id, { text, ...extra });
  } catch (e) {
    if (e.outsideWindow && template?.name) await sendSafe(merchant.chat_id, { template });
    else console.error('[chat] aviso al comercio falló:', e.message);
  }
}

export function wireNotifications() {
  bus.on('order.paid', async ({ order, merchant, overpaid }) => {
    await sendSafe(order.customer_chat_id, `✅ ¡Pago recibido! ${money(order.total)} a ${clean(merchant.name)}.\nComprobante #${order.code}. ${order.kind === 'ORDER' ? 'Te aviso cuando tu pedido esté listo.' : '¡Gracias!'}`);
    const items = JSON.parse(order.items_json || '[]');
    const detail = items.length ? items.map((l) => `${l.qty} × ${clean(l.name)}`).join(', ') : clean(order.concept);
    const warn = overpaid > 0 ? `\n⚠️ El cliente pagó ${money(overpaid)} de más: devuélveselo.` : '';
    await notifyMerchant(merchant, `💰 Venta cobrada: ${money(order.total)}\n${detail}\nCanal: ${order.channel} · #${order.code}${warn}`,
      order.kind === 'ORDER' ? { buttons: fulfillButtons(order) } : {},
      config.whatsapp.templateSale ? { name: config.whatsapp.templateSale, lang: config.whatsapp.templateLang, params: [money(order.total), detail.slice(0, 200), order.code] } : null);
  });
  bus.on('order.partial', async ({ order, merchant, remaining }) => {
    await sendSafe(order.customer_chat_id, `Recibimos ${money(order.amount_paid)} de ${money(order.total)}. Faltan ${money(remaining)} para completar tu pedido #${order.code}.`);
    await notifyMerchant(merchant, `🟡 Pago parcial en #${order.code}: ${money(order.amount_paid)} de ${money(order.total)}. No entregues hasta completar.`);
  });
  bus.on('payment.extra', ({ order, merchant, amount }) => notifyMerchant(merchant, `⚠️ Pago extra de ${money(amount)} en el pedido #${order.code}, que ya estaba pagado (posible doble pago). Devuélveselo al cliente.`));
  bus.on('payment.static', ({ merchant, amount }) => notifyMerchant(merchant, `💰 Pago en mostrador: ${money(amount)}`));
  bus.on('order.expired', ({ order }) => sendSafe(order.customer_chat_id, `⌛ Tu cobro #${order.code} venció sin pago. Si aún lo quieres, dime tu pedido otra vez.`));
  bus.on('order.failed', ({ order, reason }) => sendSafe(order.customer_chat_id, `❌ Tu cobro #${order.code} no se completó${reason ? ` (${reason})` : ''}. Puedes intentarlo de nuevo.`));
  bus.on('order.fulfillment', ({ order, merchant }) => {
    const msg = { PREPARING: 'está en preparación 👨‍🍳', READY: '¡ya está listo! ✅', DELIVERED: 'fue entregado. ¡Buen provecho! 📦' }[order.fulfillment];
    if (msg) return sendSafe(order.customer_chat_id, `Tu pedido #${order.code} en ${clean(merchant.name)} ${msg}`);
  });
  bus.on('login.otp', ({ merchant, code }) => notifyMerchant(merchant, `🔐 Tu código para entrar al panel es: *${code}*\nVence en 10 minutos. Si no lo pediste, ignora este mensaje.`, {},
    config.whatsapp.templateOtp ? { name: config.whatsapp.templateOtp, lang: config.whatsapp.templateLang, params: [code], buttonParam: code } : null));
  bus.on('order.dispute', ({ order, merchant }) => notifyMerchant(merchant, `⚠️ Reclamo del comprador en #${order.code} (${money(order.total)}): "${clean(order.dispute_reason)}". Resuélvelo desde tu panel.`));
  bus.on('merchant.activated', ({ merchant }) => notifyMerchant(merchant, '🎉 Banxico activó tu cuenta: ya puedes cobrar con CoDi.'));
  bus.on('merchant.reported', ({ merchant, suspended }) => (suspended ? notifyMerchant(merchant, '⚠️ Tu tienda fue suspendida temporalmente por reportes de clientes. Contáctanos para revisarla.') : null));
}
