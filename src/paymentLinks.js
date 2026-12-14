// Links de pago reutilizables (como el "Link de pago" de Mercado Pago, pero con CoDi):
// el comercio crea "Anticipo de reserva $500" una vez y lo comparte; cada persona que lo abre recibe su propio cobro
// y el pago se confirma solo por webhook. Ideal para anticipos, boletos, clases o servicios.
import { getDb } from './db.js';
import { ValidationError, getMerchantById } from './merchants.js';
import { createOrder } from './orders.js';
import { randomToken, round2 } from './utils.js';

export function createLink(merchantId, { title, amount }) {
  amount = round2(amount);
  title = String(title || '').replace(/[<>]/g, '').trim().slice(0, 40);
  if (!(amount >= 1) || amount > 1_000_000) throw new ValidationError('Monto inválido (mínimo $1)');
  if (title.length < 3) throw new ValidationError('Ponle un nombre al link (ej. "Anticipo de reserva")');
  const code = randomToken(7);
  const info = getDb().prepare('INSERT INTO payment_links (code, merchant_id, title, amount) VALUES (?, ?, ?, ?)').run(code, merchantId, title, amount);
  return getDb().prepare('SELECT * FROM payment_links WHERE id = ?').get(Number(info.lastInsertRowid));
}

export const getLinkByCode = (code) => getDb().prepare('SELECT * FROM payment_links WHERE code = ?').get(String(code || ''));

export function listLinks(merchantId) {
  return getDb().prepare(`SELECT l.*,
      (SELECT COUNT(*) FROM orders o WHERE o.link_id = l.id AND o.status = 'PAID') AS paid_count,
      (SELECT COALESCE(SUM(o.amount_paid),0) FROM orders o WHERE o.link_id = l.id) AS collected
    FROM payment_links l WHERE l.merchant_id = ? AND l.active = 1 ORDER BY l.id DESC`).all(merchantId);
}

export function deactivateLink(merchantId, id) {
  getDb().prepare('UPDATE payment_links SET active = 0 WHERE id = ? AND merchant_id = ?').run(id, merchantId);
}

/** Genera el cobro CoDi de un visitante del link. payerName queda en el concepto para que el comercio sepa quién pagó. */
export async function payLink(code, { method = 'QR', phone, payerName, customerId } = {}) {
  const link = getLinkByCode(code);
  if (!link || !link.active) throw new ValidationError('Este link de pago ya no está disponible');
  const name = String(payerName || '').replace(/[<>*_`]/g, '').trim().slice(0, 25);
  const concept = name ? `${link.title} - ${name}` : link.title;
  const order = await createOrder({ merchantId: link.merchant_id, amount: link.amount, concept, method, phone, channel: 'link', customerId });
  getDb().prepare('UPDATE orders SET link_id = ? WHERE id = ?').run(link.id, order.id);
  return { order: { ...order, link_id: link.id }, link, merchant: getMerchantById(link.merchant_id) };
}
