import QRCode from 'qrcode';
import { getDb } from './db.js';
import * as pey from './pey.js';
import { bus } from './events.js';
import { config } from './config.js';
import { encrypt, hmac } from './crypto.js';
import { listProducts, getMerchantById, cannotSell, ValidationError } from './merchants.js';
import { randomToken, round2, truncateConcept, isValidPhone } from './utils.js';

const MAX_AMOUNT = 1_000_000;

// Acciones de negocio que deben ocurrir en el mismo momento en que un pedido queda PAGADO
// (p. ej. emitir boletos). Se ejecutan antes de los avisos.
const paidHooks = [];
export const onOrderPaid = (fn) => paidHooks.push(fn);
const EPS = 0.005;
export const FULFILLMENT = ['NEW', 'PREPARING', 'READY', 'DELIVERED'];

// Convierte [{productId, qty}] en líneas con precio tomado de la BD (nunca del cliente).
export function priceItems(merchantId, items) {
  const catalog = new Map(listProducts(merchantId).map((p) => [p.id, p]));
  const merged = new Map();
  for (const it of (items || []).slice(0, 50)) {
    const p = catalog.get(Number(it.productId));
    const qty = Math.floor(Number(it.qty) || 0);
    if (!p || qty < 1) continue;
    merged.set(p.id, Math.min(99, (merged.get(p.id) || 0) + qty));
  }
  const lines = [...merged].map(([id, qty]) => {
    const p = catalog.get(id);
    return { productId: id, name: p.name, qty, price: p.price, subtotal: round2(p.price * qty) };
  });
  return { lines, total: round2(lines.reduce((s, l) => s + l.subtotal, 0)) };
}

function conceptFor(merchant, lines, fallback) {
  if (fallback) return truncateConcept(fallback);
  if (lines.length === 1) return truncateConcept(`${lines[0].qty} ${lines[0].name}`);
  return truncateConcept(`${merchant.name} (${lines.reduce((s, l) => s + l.qty, 0)} art.)`);
}

const db = () => getDb();

// ---------- Límites antiabuso ----------
function enforceLimits(merchant, total, { customerKey, phoneKey, byIpOnly }) {
  const L = config.limits;
  if (!merchant.verified) {
    if (total > L.unverifiedMaxOrder) throw new ValidationError(`Por seguridad, las tiendas nuevas pueden cobrar hasta ${L.unverifiedMaxOrder} pesos por pedido.`);
    const { s } = db().prepare("SELECT COALESCE(SUM(amount),0) s FROM payments WHERE merchant_id = ? AND date(date_paid) = date('now')").get(merchant.id);
    if (s + total > L.unverifiedMaxDaily) throw new ValidationError('Esta tienda alcanzó su límite diario de cobros como tienda nueva.');
  }
  if (customerKey) {
    const { n } = db().prepare("SELECT COUNT(*) n FROM orders WHERE customer_key = ? AND status = 'PENDING' AND expires_at > ?").get(customerKey, new Date().toISOString());
    // Por IP el tope es más alto: en un evento o una oficina muchos compradores comparten la misma red.
    if (n >= L.maxPendingPerCustomer * (byIpOnly ? 5 : 1)) throw new ValidationError('Tienes varios cobros pendientes. Págalos o espera a que venzan antes de pedir otro.');
  }
  if (phoneKey) {
    // Evita usar CobroVerificado para mandar cobros push en masa al celular de alguien.
    const since = new Date(Date.now() - 15 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19);
    const { n } = db().prepare("SELECT COUNT(*) n FROM orders WHERE method = 'PN' AND customer_key = ? AND created_at > ?").get(phoneKey, since);
    if (n >= 3) throw new ValidationError('Ya se enviaron varios cobros a ese celular. Intenta en unos minutos.');
  }
}

async function qrDataUrl(peyRes, fallback) {
  if (peyRes.qrImage) return peyRes.qrImage.startsWith('data:') ? peyRes.qrImage : `data:image/png;base64,${peyRes.qrImage}`;
  return QRCode.toDataURL(peyRes.qrString || fallback, { margin: 1, width: 480 });
}

/**
 * Crea un pedido (kind ORDER con items, o CHARGE con monto) y su cobro CoDi.
 * method: 'QR' (se escanea) o 'PN' (push al celular). customerId: chat o IP para límites (se guarda como HMAC).
 */
/** Vigencias que el vendedor puede elegir (segundos). Pey exige mínimo 360. */
export const EXPIRATIONS = { 600: '10 minutos', 3600: '1 hora', 86400: '24 horas', 259200: '3 días' };
export function pickExpiration(v) {
  const n = Number(v);
  return EXPIRATIONS[n] ? n : config.pey.qrExpirationSeconds;
}

export async function createOrder({ merchantId, items, amount, concept, method = 'QR', phone, channel = 'web', customerChatId, customerId, expirationSeconds, balanceAmount, parentCode }) {
  const merchant = getMerchantById(merchantId);
  const blocked = cannotSell(merchant);
  if (blocked) throw new ValidationError(blocked);

  let lines = [];
  let total;
  const kind = items?.length ? 'ORDER' : 'CHARGE';
  if (kind === 'ORDER') {
    ({ lines, total } = priceItems(merchantId, items));
    if (!lines.length) throw new ValidationError('El pedido no tiene productos válidos');
  } else {
    total = round2(amount);
  }
  if (!(total >= 1) || total > MAX_AMOUNT) throw new ValidationError('Monto inválido (mínimo $1 y hasta $1,000,000)');

  method = method === 'PN' ? 'PN' : 'QR';
  let phoneKey = null;
  if (method === 'PN') {
    phone = String(phone || '').replace(/\D/g, '');
    if (!isValidPhone(phone)) throw new ValidationError('El celular debe tener 10 dígitos');
    phoneKey = hmac(`phone:${phone}`);
  }
  const customerKey = phoneKey || (customerChatId ? hmac(`chat:${customerChatId}`) : customerId ? hmac(`id:${customerId}`) : null);
  enforceLimits(merchant, total, { customerKey, phoneKey, byIpOnly: !phoneKey && !customerChatId && !!customerId });

  const code = randomToken(9);
  const finalConcept = conceptFor(merchant, lines, concept);
  const expiration = pickExpiration(expirationSeconds);
  const expiresAt = new Date(Date.now() + expiration * 1000).toISOString();
  const balance = balanceAmount ? round2(balanceAmount) : null;
  if (balance !== null && !(balance >= 1)) throw new ValidationError('El resto contra entrega debe ser de al menos $1');
  const info = db().prepare(`INSERT INTO orders (code, merchant_id, kind, items_json, total, concept, channel, method, customer_chat_id,
      customer_phone_enc, customer_phone_last4, customer_key, expires_at, balance_amount, parent_code)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(code, merchantId, kind, JSON.stringify(lines), total, finalConcept, channel, method, customerChatId ? String(customerChatId) : null,
      phone ? encrypt(phone, merchantId) : null, phone ? phone.slice(-4) : null, customerKey, expiresAt, balance, parentCode || null);
  const orderId = Number(info.lastInsertRowid);
  const numRef = String(orderId % 10_000_000); // Pey: numRef de 1 a 7 dígitos

  try {
    const common = { amount: total, concept: finalConcept, numRef, expiration, bankAccountId: merchant.bank_account_id, metadata: { orderCode: code, merchant: merchant.slug, channel } };
    let peyRes;
    let qrImage = null;
    if (method === 'PN') {
      peyRes = await pey.sendCodiPush({ ...common, phoneNumber: phone });
    } else {
      peyRes = await pey.createCodiQr(common);
      qrImage = await qrDataUrl(peyRes, code);
    }
    db().prepare('UPDATE orders SET pey_id = ?, qr_string = ?, qr_image = ?, num_ref = ? WHERE id = ?')
      .run(peyRes.id || null, peyRes.qrString || null, qrImage, numRef, orderId);
  } catch (err) {
    db().prepare("UPDATE orders SET status = 'FAILED' WHERE id = ?").run(orderId);
    throw err;
  }
  return getOrderById(orderId);
}

/**
 * QR de mostrador: monto abierto (el cliente escribe la cantidad), sin vencimiento y reutilizable.
 * Cada pago se registra aparte. Uno por comercio.
 */
export async function getOrCreateStaticQr(merchantId) {
  const existing = db().prepare("SELECT * FROM orders WHERE merchant_id = ? AND kind = 'STATIC' AND status = 'PENDING' ORDER BY id DESC").get(merchantId);
  if (existing) return existing;
  const merchant = getMerchantById(merchantId);
  if (merchant.codi_status !== 'ACTIVE') throw new ValidationError('Tu cuenta aún está activando CoDi con Banxico.');
  const code = randomToken(9);
  const concept = truncateConcept(`Pago a ${merchant.name}`);
  const info = db().prepare("INSERT INTO orders (code, merchant_id, kind, total, concept, channel, method) VALUES (?, ?, 'STATIC', 0, ?, 'mostrador', 'QR')")
    .run(code, merchantId, concept);
  const orderId = Number(info.lastInsertRowid);
  const numRef = String(orderId % 10_000_000);
  const peyRes = await pey.createCodiQr({ amount: 0, concept, numRef, expiration: 0, bankAccountId: merchant.bank_account_id, metadata: { orderCode: code, merchant: merchant.slug, channel: 'mostrador' } });
  db().prepare('UPDATE orders SET pey_id = ?, qr_string = ?, qr_image = ?, num_ref = ? WHERE id = ?')
    .run(peyRes.id || null, peyRes.qrString || null, await qrDataUrl(peyRes, code), numRef, orderId);
  return getOrderById(orderId);
}

/**
 * El comprador abrió el link en su celular y no puede escanear su propia pantalla:
 * le mandamos el mismo cobro como notificación CoDi a su app bancaria.
 */
export async function sendPushForOrder(order, phone) {
  const o = getOrderById(order.id);
  if (!o || o.status !== 'PENDING' || o.kind === 'STATIC') throw new ValidationError('Este cobro ya no está pendiente');
  if (o.expires_at && o.expires_at < new Date().toISOString()) throw new ValidationError('Este cobro venció; pide uno nuevo');
  phone = String(phone || '').replace(/\D/g, '');
  if (!isValidPhone(phone)) throw new ValidationError('El celular debe tener 10 dígitos');
  const phoneKey = hmac(`phone:${phone}`);
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19);
  const { n } = db().prepare("SELECT COUNT(*) n FROM orders WHERE method = 'PN' AND customer_key = ? AND created_at > ?").get(phoneKey, since);
  if (n >= 3) throw new ValidationError('Ya se enviaron varios cobros a ese celular. Intenta en unos minutos.');
  const merchant = getMerchantById(o.merchant_id);
  const res = await pey.sendCodiPush({
    amount: o.total - o.amount_paid, concept: o.concept, numRef: o.num_ref, bankAccountId: merchant.bank_account_id, phoneNumber: phone,
    expiration: Math.max(360, Math.floor((new Date(o.expires_at).getTime() - Date.now()) / 1000)),
    metadata: { orderCode: o.code, merchant: merchant.slug, channel: o.channel },
  });
  // Conservamos el QR por si el comprador prefiere escanearlo; el webhook se concilia por orderCode o numRef.
  db().prepare("UPDATE orders SET method = 'PN', customer_phone_enc = ?, customer_phone_last4 = ?, customer_key = COALESCE(customer_key, ?) WHERE id = ?")
    .run(encrypt(phone, o.merchant_id), phone.slice(-4), phoneKey, o.id);
  return { pushId: res.id, order: getOrderById(o.id) };
}

/**
 * Anticipo + resto contra entrega: cuando el anticipo ya está verificado, genera el cobro del resto
 * para que el comprador lo pague con el producto en la mano (y el vendedor entregue al verlo en verde).
 */
export async function createBalanceCharge(merchantId, parentCode) {
  const p = getOrderByCode(parentCode);
  if (!p || p.merchant_id !== merchantId) throw new ValidationError('Cobro no encontrado');
  if (!(p.balance_amount > 0)) throw new ValidationError('Este cobro no tiene resto pendiente');
  if (p.status !== 'PAID') throw new ValidationError('Primero debe confirmarse el anticipo');
  if (p.balance_code) {
    const b = getOrderByCode(p.balance_code);
    if (b && ['PENDING', 'PARTIAL', 'PAID'].includes(b.status) && !(b.status === 'PENDING' && b.expires_at < new Date().toISOString())) return b;
  }
  const base = p.concept.replace(/^Anticipo\s+/i, '');
  const b = await createOrder({ merchantId, amount: p.balance_amount, concept: truncateConcept(`Resto ${base}`), channel: p.channel, parentCode: p.code, expirationSeconds: 600 });
  db().prepare('UPDATE orders SET balance_code = ? WHERE id = ?').run(b.code, p.id);
  return b;
}

export const getOrderById = (id) => db().prepare('SELECT * FROM orders WHERE id = ?').get(id);
export const getOrderByCode = (code) => db().prepare('SELECT * FROM orders WHERE code = ?').get(String(code || ''));

export function listOrders(merchantId, limit = 30) {
  return db().prepare("SELECT * FROM orders WHERE merchant_id = ? AND kind != 'STATIC' ORDER BY id DESC LIMIT ?").all(merchantId, limit);
}

export function listPayments(merchantId, limit = 30) {
  return db().prepare(`SELECT p.*, o.concept, o.channel, o.kind, o.code FROM payments p JOIN orders o ON o.id = p.order_id
    WHERE p.merchant_id = ? ORDER BY p.id DESC LIMIT ?`).all(merchantId, limit);
}

export function publicOrder(o) {
  if (!o) return null;
  return {
    code: o.code, kind: o.kind, status: o.status, total: o.total, amountPaid: o.amount_paid,
    remaining: o.kind === 'STATIC' ? null : Math.max(0, round2(o.total - o.amount_paid)),
    concept: o.concept, method: o.method, fulfillment: o.fulfillment, isTicket: !!o.event_id,
    protected: ['CHARGE', 'ORDER'].includes(o.kind) && !o.event_id, deliveredAt: o.delivered_at, deliveredBy: o.delivered_by, disputeStatus: o.dispute_status,
    items: JSON.parse(o.items_json || '[]'), qrImage: o.qr_image, expiresAt: o.expires_at, paidAt: o.paid_at,
  };
}

/**
 * Aislamiento entre comercios: un pago que Pey depositó en la cuenta de un comercio nunca marca
 * como pagado el pedido de otro (aunque el metadata traiga su código). Si el pedido usa la cuenta
 * de la propia API key (sin bankAccountId), no hay con qué comparar y se acepta.
 */
export function belongsToAccount(order, evt) {
  if (!evt.bankAccountId) return true;
  const m = getMerchantById(order.merchant_id);
  if (!m?.bank_account_id) return true;
  if (m.bank_account_id === evt.bankAccountId) return true;
  bus.emit('security.tenant_mismatch', { orderCode: order.code, merchantId: order.merchant_id, bankAccountId: evt.bankAccountId });
  return false;
}

/**
 * Busca el pedido de un evento de pago de Pey.
 * Orden: metadata.orderCode (incluye externalMetadata) → id del QR → numRef + cuenta.
 */
export function findOrderForPayment(evt) {
  const meta = evt.metadata || {};
  const code = meta.orderCode || meta.externalMetadata?.orderCode;
  if (code) {
    const o = getOrderByCode(code);
    if (o) return belongsToAccount(o, evt) ? o : null;
  }
  if (evt.codiQrId) {
    const o = db().prepare('SELECT * FROM orders WHERE pey_id = ?').get(evt.codiQrId);
    if (o) return belongsToAccount(o, evt) ? o : null;
  }
  if (evt.numRef) {
    return db().prepare(`SELECT o.* FROM orders o JOIN merchants m ON m.id = o.merchant_id
      WHERE o.num_ref = ? AND o.status IN ('PENDING','PARTIAL','EXPIRED') AND (? IS NULL OR m.bank_account_id = ?)
      ORDER BY o.id DESC`).get(String(evt.numRef), evt.bankAccountId || null, evt.bankAccountId || null);
  }
  return null;
}

/**
 * Registra un pago (idempotente por transactionId) y actualiza el pedido.
 * - Solo queda PAGADO si lo acumulado cubre el total; si no, PARCIAL.
 * - Un pago sobre un pedido ya pagado se marca como "extra" y se avisa al comercio para que lo devuelva.
 * - En el QR de mostrador cada pago es una venta independiente.
 */
export function applyPayment(order, { transactionId, amount, datePaid }) {
  amount = round2(amount);
  if (!(amount > 0)) return { ok: false, reason: 'invalid_amount' };
  const txId = transactionId || `${order.pey_id || order.code}:${datePaid || ''}:${amount}`;
  if (db().prepare('SELECT 1 FROM payments WHERE transaction_id = ?').get(txId)) return { ok: true, duplicate: true, orderCode: order.code };

  const paidAt = datePaid ? new Date(Number(datePaid) * 1000).toISOString() : new Date().toISOString();
  const current = getOrderById(order.id);
  const merchant = getMerchantById(current.merchant_id);
  const extra = current.kind !== 'STATIC' && current.status === 'PAID';
  db().prepare('INSERT INTO payments (transaction_id, order_id, merchant_id, amount, extra, date_paid) VALUES (?, ?, ?, ?, ?, ?)')
    .run(txId, current.id, current.merchant_id, amount, extra ? 1 : 0, paidAt);

  if (current.kind === 'STATIC') {
    db().prepare('UPDATE orders SET amount_paid = amount_paid + ? WHERE id = ?').run(amount, current.id);
    bus.emit('payment.static', { order: getOrderById(current.id), merchant, amount });
    return { ok: true, orderCode: current.code, kind: 'STATIC' };
  }
  if (extra) {
    bus.emit('payment.extra', { order: current, merchant, amount });
    return { ok: true, orderCode: current.code, extra: true };
  }

  const paid = round2(current.amount_paid + amount);
  const complete = paid + EPS >= current.total;
  db().prepare('UPDATE orders SET amount_paid = ?, status = ?, paid_at = COALESCE(paid_at, ?) WHERE id = ?')
    .run(paid, complete ? 'PAID' : 'PARTIAL', complete ? paidAt : null, current.id);
  const updated = getOrderById(current.id);
  if (complete) {
    for (const fn of paidHooks) fn(updated);
    bus.emit('order.paid', { order: updated, merchant, overpaid: round2(paid - current.total) });
  } else {
    bus.emit('order.partial', { order: updated, merchant, remaining: round2(current.total - paid) });
  }
  return { ok: true, orderCode: current.code, status: updated.status, amountPaid: paid };
}

// Vence cobros pendientes. Si después llega un pago (el banco ya lo aceptó), applyPayment lo registra igual.
export function expireOrders(now = new Date()) {
  const rows = db().prepare("SELECT * FROM orders WHERE status = 'PENDING' AND kind != 'STATIC' AND expires_at < ?").all(now.toISOString());
  const upd = db().prepare("UPDATE orders SET status = 'EXPIRED' WHERE id = ? AND status = 'PENDING'");
  for (const o of rows) {
    upd.run(o.id);
    bus.emit('order.expired', { order: { ...o, status: 'EXPIRED' } });
  }
  return rows.length;
}

/** Botón "ya pagué": consulta a Pey las transacciones del QR por si el webhook no llegó. */
export async function reconcileWithPey(order) {
  if (order.method !== 'QR' || !order.pey_id || order.status === 'PAID') return { checked: false };
  const res = await pey.getCodiQrTransactions(order.pey_id);
  const list = res?.items || res?.transactions || res?.data || (Array.isArray(res) ? res : []);
  let applied = 0;
  for (const t of list) {
    const status = String(t.status || 'PAID').toUpperCase();
    if (status !== 'PAID' && status !== 'COMPLETED') continue;
    const r = applyPayment(order, { transactionId: t.transactionId || t.id, amount: t.amount, datePaid: t.datePaid });
    if (r.ok && !r.duplicate) applied++;
  }
  return { checked: true, applied, order: getOrderById(order.id) };
}

/** Rechazo o cancelación reportada por Pey: solo afecta cobros que aún no se pagan. */
export function markFailed(order, reason) {
  const current = getOrderById(order.id);
  if (!['PENDING', 'EXPIRED'].includes(current.status) || current.kind === 'STATIC') return { ok: true, ignored: true, status: current.status };
  db().prepare("UPDATE orders SET status = 'FAILED' WHERE id = ?").run(current.id);
  const updated = getOrderById(current.id);
  bus.emit('order.failed', { order: updated, merchant: getMerchantById(current.merchant_id), reason: /reject|declin/i.test(reason) ? 'rechazado en tu app bancaria' : '' });
  return { ok: true, orderCode: current.code, status: 'FAILED' };
}

// ---------- Estado de entrega ----------
export function setFulfillment(merchantId, code, state) {
  if (!FULFILLMENT.includes(state)) throw new ValidationError('Estado inválido');
  const o = getOrderByCode(code);
  if (!o || o.merchant_id !== merchantId) throw new ValidationError('Pedido no encontrado');
  if (o.status !== 'PAID') throw new ValidationError('Solo se pueden preparar pedidos pagados');
  if (FULFILLMENT.indexOf(state) < FULFILLMENT.indexOf(o.fulfillment)) throw new ValidationError('El pedido ya avanzó a otro estado');
  db().prepare('UPDATE orders SET fulfillment = ? WHERE id = ?').run(state, o.id);
  const updated = getOrderById(o.id);
  bus.emit('order.fulfillment', { order: updated, merchant: getMerchantById(merchantId) });
  return updated;
}
