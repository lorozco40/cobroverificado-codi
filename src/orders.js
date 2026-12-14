import QRCode from 'qrcode';
import { getDb } from './db.js';
import * as pey from './pey.js';
import { bus } from './events.js';
import { config } from './config.js';
import { listProducts, getMerchantById, ValidationError } from './merchants.js';
import { randomToken, round2, truncateConcept, isValidPhone } from './utils.js';

const MAX_AMOUNT = 1_000_000;

// Convierte [{productId, qty}] en líneas con precio tomado de la BD (nunca del cliente).
export function priceItems(merchantId, items) {
  const catalog = new Map(listProducts(merchantId).map((p) => [p.id, p]));
  const lines = [];
  for (const it of items || []) {
    const p = catalog.get(Number(it.productId));
    const qty = Math.min(99, Math.max(0, Math.floor(Number(it.qty) || 0)));
    if (!p || qty < 1) continue;
    lines.push({ productId: p.id, name: p.name, qty, price: p.price, subtotal: round2(p.price * qty) });
  }
  return { lines, total: round2(lines.reduce((s, l) => s + l.subtotal, 0)) };
}

function conceptFor(merchant, lines, fallback) {
  if (fallback) return truncateConcept(fallback);
  if (lines.length === 1) return truncateConcept(`${lines[0].qty} ${lines[0].name}`);
  return truncateConcept(`${merchant.name} (${lines.reduce((s, l) => s + l.qty, 0)} art.)`);
}

/**
 * Crea un pedido y su cobro CoDi.
 * method: 'QR' (se muestra/escanea) o 'PN' (push al celular del comprador).
 */
export async function createOrder({ merchantId, items, amount, concept, method = 'QR', phone, channel = 'web', customerChatId }) {
  const merchant = getMerchantById(merchantId);
  if (!merchant) throw new ValidationError('Comercio no encontrado');

  let lines = [];
  let total;
  if (items?.length) {
    ({ lines, total } = priceItems(merchantId, items));
    if (!lines.length) throw new ValidationError('El pedido no tiene productos válidos');
  } else {
    total = round2(amount);
  }
  if (!(total > 0) || total > MAX_AMOUNT) throw new ValidationError('Monto inválido (debe ser mayor a 0 y hasta $1,000,000)');

  method = method === 'PN' ? 'PN' : 'QR';
  if (method === 'PN') {
    phone = String(phone || '').replace(/\D/g, '');
    if (!isValidPhone(phone)) throw new ValidationError('El celular debe tener 10 dígitos');
  }

  const db = getDb();
  const code = randomToken(9);
  const finalConcept = conceptFor(merchant, lines, concept);
  const info = db.prepare(`INSERT INTO orders (code, merchant_id, items_json, total, concept, channel, method, customer_chat_id, customer_phone)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(code, merchantId, JSON.stringify(lines), total, finalConcept, channel, method, customerChatId ? String(customerChatId) : null, phone || null);
  const orderId = Number(info.lastInsertRowid);
  const numRef = String(orderId % 10_000_000); // Pey: numRef de 1 a 7 dígitos
  const metadata = { orderCode: code, merchant: merchant.slug, channel };

  try {
    const common = { amount: total, concept: finalConcept, numRef, bankAccountId: merchant.bank_account_id, metadata };
    let peyRes;
    let qrImage = null;
    if (method === 'PN') {
      peyRes = await pey.sendCodiPush({ ...common, phoneNumber: phone });
    } else {
      peyRes = await pey.createCodiQr(common);
      qrImage = peyRes.qrImage
        ? (peyRes.qrImage.startsWith('data:') ? peyRes.qrImage : `data:image/png;base64,${peyRes.qrImage}`)
        : await QRCode.toDataURL(peyRes.qrString || code, { margin: 1, width: 360 });
    }
    const expiresAt = new Date(Date.now() + config.pey.qrExpirationSeconds * 1000).toISOString();
    db.prepare('UPDATE orders SET pey_id = ?, qr_string = ?, qr_image = ?, num_ref = ?, expires_at = ? WHERE id = ?')
      .run(peyRes.id || null, peyRes.qrString || null, qrImage, numRef, expiresAt, orderId);
  } catch (err) {
    db.prepare("UPDATE orders SET status = 'FAILED' WHERE id = ?").run(orderId);
    throw err;
  }
  return getOrderById(orderId);
}

export const getOrderById = (id) => getDb().prepare('SELECT * FROM orders WHERE id = ?').get(id);
export const getOrderByCode = (code) => getDb().prepare('SELECT * FROM orders WHERE code = ?').get(code);

export function listOrders(merchantId, limit = 30) {
  return getDb().prepare('SELECT * FROM orders WHERE merchant_id = ? ORDER BY id DESC LIMIT ?').all(merchantId, limit);
}

export function publicOrder(o) {
  if (!o) return null;
  return {
    code: o.code, status: o.status, total: o.total, concept: o.concept, method: o.method,
    items: JSON.parse(o.items_json || '[]'), qrImage: o.qr_image, expiresAt: o.expires_at, paidAt: o.paid_at,
  };
}

/**
 * Busca el pedido de un evento de pago de Pey y lo marca como pagado.
 * Orden de búsqueda: metadata.orderCode (incluye externalMetadata) → id del QR → numRef + cuenta.
 */
export function findOrderForPayment(evt) {
  const db = getDb();
  const meta = evt.metadata || {};
  const code = meta.orderCode || meta.externalMetadata?.orderCode;
  if (code) {
    const o = getOrderByCode(code);
    if (o) return o;
  }
  if (evt.codiQrId) {
    const o = db.prepare('SELECT * FROM orders WHERE pey_id = ?').get(evt.codiQrId);
    if (o) return o;
  }
  if (evt.numRef) {
    return db.prepare(`SELECT o.* FROM orders o JOIN merchants m ON m.id = o.merchant_id
      WHERE o.num_ref = ? AND o.status = 'PENDING' AND (? IS NULL OR m.bank_account_id = ?)
      ORDER BY o.id DESC`).get(String(evt.numRef), evt.bankAccountId || null, evt.bankAccountId || null);
  }
  return null;
}

export function markPaid(order, { transactionId, amount, datePaid }) {
  if (order.status === 'PAID') return { order, alreadyPaid: true };
  const paidAt = datePaid ? new Date(Number(datePaid) * 1000).toISOString() : new Date().toISOString();
  getDb().prepare("UPDATE orders SET status = 'PAID', transaction_id = ?, paid_at = ? WHERE id = ?")
    .run(transactionId || null, paidAt, order.id);
  const updated = getOrderById(order.id);
  const amountMismatch = amount != null && round2(amount) !== round2(order.total);
  bus.emit('order.paid', { order: updated, merchant: getMerchantById(order.merchant_id), amountMismatch, amount });
  return { order: updated, alreadyPaid: false, amountMismatch };
}
