// Protección al comprador sin custodiar fondos (CoDi no tiene contracargos):
//  - Código de entrega: al confirmarse el pago, solo el dispositivo del comprador ve un PIN; el vendedor lo captura al entregar.
//  - Confirmación "ya recibí" o reclamo "no me entregaron", ligados al pago verificado por Pey.
//  - Reputación del vendedor visible antes de pagar y suspensión automática por reclamos.
//  - Comprobante con evidencia (titular, transacción de Pey, fechas, estado de entrega) para reclamar ante Profeco o el banco.
import crypto from 'node:crypto';
import { getDb } from './db.js';
import { bus } from './events.js';
import { hmac, safeEqual } from './crypto.js';
import { onOrderPaid, getOrderById } from './orders.js';
import { ValidationError, getMerchantById, reportMerchant } from './merchants.js';

const db = () => getDb();
const PROTECTED_KINDS = ['CHARGE', 'ORDER'];
export const DISPUTE_WINDOW_DAYS = 15;

// Al confirmarse el pago se genera el código de entrega (solo cobros con entrega; no QR de mostrador ni boletos).
onOrderPaid((order) => {
  // En un anticipo no hay entrega todavía: el código va en el cobro del resto.
  if (!PROTECTED_KINDS.includes(order.kind) || order.event_id || order.delivery_pin || order.balance_amount > 0) return;
  const pin = String(crypto.randomInt(0, 10_000)).padStart(4, '0');
  const tx = db().prepare('SELECT transaction_id FROM payments WHERE order_id = ? ORDER BY id DESC').get(order.id)?.transaction_id || null;
  db().prepare('UPDATE orders SET delivery_pin = ?, transaction_ref = ? WHERE id = ?').run(pin, tx, order.id);
});

// ---------- Identificar el dispositivo del comprador ----------
export const buyerCookieName = (code) => `cyb_${code}`;

/**
 * El primer dispositivo que abre el cobro (y que no es el vendedor con sesión) queda como "comprador".
 * Devuelve { isBuyer, setCookie?, claimedElsewhere }.
 */
export function resolveBuyer(order, cookies, { isMerchantSession }) {
  if (!PROTECTED_KINDS.includes(order.kind) || order.event_id) return { isBuyer: false };
  const token = cookies[buyerCookieName(order.code)];
  if (order.buyer_token_hash) {
    if (token && safeEqual(hmac(`buyer:${token}`), order.buyer_token_hash)) return { isBuyer: true };
    return { isBuyer: false, claimedElsewhere: !isMerchantSession };
  }
  if (isMerchantSession) return { isBuyer: false };
  const fresh = crypto.randomBytes(18).toString('base64url');
  const r = db().prepare('UPDATE orders SET buyer_token_hash = ? WHERE id = ? AND buyer_token_hash IS NULL').run(hmac(`buyer:${fresh}`), order.id);
  if (!r.changes) return { isBuyer: false, claimedElsewhere: true };
  return { isBuyer: true, setCookie: fresh };
}

function requireBuyer(order, cookies) {
  const token = cookies[buyerCookieName(order.code)];
  if (!order.buyer_token_hash || !token || !safeEqual(hmac(`buyer:${token}`), order.buyer_token_hash)) {
    throw new ValidationError('Solo el dispositivo con el que se pagó puede hacer esto');
  }
}

// ---------- Entrega ----------
/** El vendedor captura el código que le da el comprador. Máximo 5 intentos. */
export function confirmDeliveryWithPin(merchantId, code, pin) {
  const o = db().prepare('SELECT * FROM orders WHERE code = ?').get(String(code));
  if (!o || o.merchant_id !== merchantId) throw new ValidationError('Cobro no encontrado');
  if (o.status !== 'PAID') throw new ValidationError('El cobro aún no está pagado');
  if (o.delivered_at) return getOrderById(o.id);
  if (o.pin_attempts >= 5) throw new ValidationError('Demasiados intentos. Pide al comprador que confirme con "Ya recibí".');
  if (!safeEqual(String(pin || '').replace(/\D/g, ''), o.delivery_pin || '')) {
    db().prepare('UPDATE orders SET pin_attempts = pin_attempts + 1 WHERE id = ?').run(o.id);
    throw new ValidationError('Código incorrecto');
  }
  return markDelivered(o, 'PIN');
}

export function buyerConfirmReceived(code, cookies) {
  const o = db().prepare('SELECT * FROM orders WHERE code = ?').get(String(code));
  if (!o) throw new ValidationError('Cobro no encontrado');
  requireBuyer(o, cookies);
  if (o.status !== 'PAID') throw new ValidationError('El cobro aún no está pagado');
  if (o.delivered_at) return getOrderById(o.id);
  return markDelivered(o, 'BUYER');
}

function markDelivered(o, by) {
  db().prepare("UPDATE orders SET delivered_at = ?, delivered_by = ?, fulfillment = 'DELIVERED' WHERE id = ?").run(new Date().toISOString(), by, o.id);
  const updated = getOrderById(o.id);
  bus.emit('order.delivered', { order: updated, merchant: getMerchantById(o.merchant_id), by });
  return updated;
}

// ---------- Reclamos ----------
export function openDispute(code, cookies, reason) {
  const o = db().prepare('SELECT * FROM orders WHERE code = ?').get(String(code));
  if (!o) throw new ValidationError('Cobro no encontrado');
  requireBuyer(o, cookies);
  if (o.status !== 'PAID') throw new ValidationError('Solo se puede reclamar un cobro pagado');
  if (o.dispute_status === 'OPEN') return getOrderById(o.id);
  const paidAt = new Date(o.paid_at || o.created_at);
  if (Date.now() - paidAt.getTime() > DISPUTE_WINDOW_DAYS * 86_400_000) throw new ValidationError(`El plazo para reclamar es de ${DISPUTE_WINDOW_DAYS} días`);
  reason = String(reason || '').replace(/[<>]/g, '').trim().slice(0, 500);
  if (reason.length < 5) throw new ValidationError('Cuéntanos qué pasó');
  db().prepare("UPDATE orders SET dispute_status = 'OPEN', dispute_reason = ?, dispute_at = ? WHERE id = ?").run(reason, new Date().toISOString(), o.id);
  // Cada reclamo cuenta como un reporte distinto contra la tienda (suspensión automática si no está verificada).
  const report = reportMerchant(o.merchant_id, `order:${o.code}`, `Reclamo: ${reason}`);
  const updated = getOrderById(o.id);
  bus.emit('order.dispute', { order: updated, merchant: getMerchantById(o.merchant_id), suspended: report.suspended });
  return updated;
}

export function resolveDispute(merchantId, code) {
  const o = db().prepare('SELECT * FROM orders WHERE code = ?').get(String(code));
  if (!o || o.merchant_id !== merchantId || o.dispute_status !== 'OPEN') throw new ValidationError('Reclamo no encontrado');
  db().prepare("UPDATE orders SET dispute_status = 'RESOLVED' WHERE id = ?").run(o.id);
  return getOrderById(o.id);
}

// ---------- Reputación ----------
export function reputation(merchantId) {
  const r = db().prepare(`SELECT
      COUNT(*) FILTER (WHERE status = 'PAID') AS sales,
      COUNT(*) FILTER (WHERE delivered_at IS NOT NULL) AS delivered,
      COUNT(*) FILTER (WHERE dispute_status = 'OPEN') AS open_disputes,
      COUNT(*) FILTER (WHERE dispute_status IS NOT NULL) AS disputes
    FROM orders WHERE merchant_id = ? AND kind IN ('CHARGE','ORDER')`).get(merchantId);
  const m = getMerchantById(merchantId);
  return { ...r, verified: !!m.verified, since: m.created_at };
}
