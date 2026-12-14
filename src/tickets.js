// Boletos para eventos: "la entrada se habilita al recibir el pago".
// 1) El asistente compra → se crea un cobro CoDi (aún no hay boleto).
// 2) Pey manda el webhook de pago recibido → el pedido queda PAGADO → se emiten los boletos con su QR.
// 3) En la puerta se escanea el QR → válido una sola vez (VALID → USED).
import QRCode from 'qrcode';
import { getDb } from './db.js';
import { bus } from './events.js';
import { config } from './config.js';
import { ValidationError, getMerchantById, cannotSell } from './merchants.js';
import { createOrder, getOrderById, onOrderPaid } from './orders.js';
import { randomToken, round2 } from './utils.js';

const db = () => getDb();
export const MAX_PER_PURCHASE = 5;

export const ticketUrl = (token) => `${config.baseUrl}/boleto/${token}`;

// ---------- Eventos ----------
export function createEvent(merchantId, { title, venue, startsAt, price, capacity }) {
  title = String(title || '').replace(/[<>]/g, '').trim().slice(0, 60);
  venue = String(venue || '').replace(/[<>]/g, '').trim().slice(0, 80);
  price = round2(price);
  capacity = Math.floor(Number(capacity));
  if (title.length < 3) throw new ValidationError('Ponle nombre al evento');
  if (!(price >= 1) || price > 1_000_000) throw new ValidationError('Precio inválido (mínimo $1)');
  if (!(capacity >= 1) || capacity > 100_000) throw new ValidationError('Cupo inválido');
  const startsIso = startsAt ? new Date(startsAt) : null;
  const info = db().prepare('INSERT INTO events (code, merchant_id, title, venue, starts_at, price, capacity, door_token) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(randomToken(6), merchantId, title, venue || null, startsIso && !isNaN(startsIso) ? startsIso.toISOString() : null, price, capacity, randomToken(18));
  return getEventById(Number(info.lastInsertRowid));
}

export const getEventById = (id) => db().prepare('SELECT * FROM events WHERE id = ?').get(id);
export const getEventByCode = (code) => db().prepare('SELECT * FROM events WHERE code = ?').get(String(code || ''));
export const getEventByDoorToken = (token) => db().prepare('SELECT * FROM events WHERE door_token = ? AND active = 1').get(String(token || ''));

/** Vendidos (boletos emitidos), apartados (cobros pendientes vigentes), entradas registradas y disponibles. */
export function eventStats(eventId) {
  const ev = getEventById(eventId);
  const sold = db().prepare('SELECT COUNT(*) n FROM tickets WHERE event_id = ?').get(eventId).n;
  const used = db().prepare("SELECT COUNT(*) n FROM tickets WHERE event_id = ? AND status = 'USED'").get(eventId).n;
  const held = db().prepare("SELECT COALESCE(SUM(qty),0) n FROM orders WHERE event_id = ? AND status IN ('PENDING','PARTIAL') AND expires_at > ?")
    .get(eventId, new Date().toISOString()).n;
  return { sold, used, held, available: Math.max(0, ev.capacity - sold - held), capacity: ev.capacity };
}

export function listEvents(merchantId) {
  return db().prepare('SELECT * FROM events WHERE merchant_id = ? AND active = 1 ORDER BY id DESC').all(merchantId)
    .map((e) => ({ ...e, stats: eventStats(e.id) }));
}

export function deactivateEvent(merchantId, id) {
  db().prepare('UPDATE events SET active = 0 WHERE id = ? AND merchant_id = ?').run(id, merchantId);
}

// ---------- Compra ----------
/** Aparta lugares y genera el cobro CoDi. Los boletos NO existen hasta que llegue el pago. */
export async function buyTickets(eventCode, { qty = 1, holderName, method = 'QR', phone, customerId } = {}) {
  const ev = getEventByCode(eventCode);
  if (!ev || !ev.active) throw new ValidationError('Este evento ya no está disponible');
  const m = getMerchantById(ev.merchant_id);
  const blocked = cannotSell(m);
  if (blocked) throw new ValidationError(blocked);
  qty = Math.floor(Number(qty) || 1);
  if (qty < 1 || qty > MAX_PER_PURCHASE) throw new ValidationError(`Puedes comprar de 1 a ${MAX_PER_PURCHASE} boletos por compra`);
  holderName = String(holderName || '').replace(/[<>*_`]/g, '').trim().slice(0, 40);
  if (holderName.length < 3) throw new ValidationError('Escribe el nombre de quien asistirá');
  if (eventStats(ev.id).available < qty) throw new ValidationError('Ya no hay lugares suficientes para este evento');

  const concept = `${qty} boleto${qty > 1 ? 's' : ''} ${ev.title}`;
  const order = await createOrder({ merchantId: ev.merchant_id, amount: round2(ev.price * qty), concept, method, phone, channel: 'evento', customerId });
  db().prepare('UPDATE orders SET event_id = ?, qty = ?, holder_name = ? WHERE id = ?').run(ev.id, qty, holderName, order.id);
  return getOrderById(order.id);
}

/** Se llama cuando el pedido queda PAGADO (webhook de Pey). Idempotente: nunca emite dos veces. */
export function issueTicketsForOrder(order) {
  const o = getOrderById(order.id);
  if (!o?.event_id || o.status !== 'PAID') return [];
  const existing = db().prepare('SELECT * FROM tickets WHERE order_id = ? ORDER BY seq').all(o.id);
  if (existing.length) return existing;
  const ins = db().prepare('INSERT INTO tickets (token, event_id, order_id, holder_name, seq) VALUES (?, ?, ?, ?, ?)');
  for (let i = 1; i <= o.qty; i++) ins.run(randomToken(16), o.event_id, o.id, o.holder_name, i);
  const tickets = db().prepare('SELECT * FROM tickets WHERE order_id = ? ORDER BY seq').all(o.id);
  bus.emit('tickets.issued', { order: o, event: getEventById(o.event_id), tickets });
  return tickets;
}

export const ticketsForOrder = (orderId) => db().prepare('SELECT * FROM tickets WHERE order_id = ? ORDER BY seq').all(orderId);
export const getTicket = (token) => db().prepare('SELECT * FROM tickets WHERE token = ?').get(String(token || ''));

export function ticketQr(token) {
  return QRCode.toDataURL(ticketUrl(token), { margin: 1, width: 420, errorCorrectionLevel: 'M' });
}

// ---------- Puerta ----------
/** Acepta el token o la URL completa del QR. */
export function extractToken(scanned) {
  const s = String(scanned || '').trim();
  const m = s.match(/\/boleto\/([A-Za-z0-9_-]{10,})/);
  return m ? m[1] : s.replace(/[^A-Za-z0-9_-]/g, '');
}

/**
 * Registra una entrada. Resultado: VALID (pasa), USED (ya entró), WRONG_EVENT o NOT_FOUND.
 * El UPDATE condicional evita que dos lectores dejen pasar el mismo boleto al mismo tiempo.
 */
export function checkIn(eventId, scanned) {
  const t = getTicket(extractToken(scanned));
  if (!t) return { result: 'NOT_FOUND' };
  if (t.event_id !== eventId) return { result: 'WRONG_EVENT' };
  const now = new Date().toISOString();
  const r = db().prepare("UPDATE tickets SET status = 'USED', checked_in_at = ? WHERE id = ? AND status = 'VALID'").run(now, t.id);
  const order = getOrderById(t.order_id);
  const info = { holder: t.holder_name, seq: t.seq, of: order.qty };
  if (r.changes === 1) return { result: 'VALID', ...info, checkedInAt: now };
  return { result: 'USED', ...info, checkedInAt: t.checked_in_at };
}

// Emisión automática en cuanto el pedido queda PAGADO por el webhook de Pey.
onOrderPaid((order) => { if (order.event_id) issueTicketsForOrder(order); });
