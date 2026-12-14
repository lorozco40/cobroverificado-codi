import { getDb } from './db.js';
import * as pey from './pey.js';
import { config } from './config.js';
import { encrypt } from './crypto.js';
import { bus } from './events.js';
import { isValidClabe, cleanClabe, slugify, normalize, round2 } from './utils.js';

export class ValidationError extends Error {}

// Nombres que se prestan a suplantación: requieren verificación manual antes de poder registrarse.
const RESERVED = ['oxxo', 'banxico', 'sat', 'cfe', 'telcel', 'bbva', 'banamex', 'santander', 'banorte', 'mercado pago', 'pey', 'codi', 'cobroverificado', 'gobierno', 'imss', 'walmart', 'liverpool', 'coppel', 'elektra'];

export function looksLikeImpersonation(name) {
  const n = ` ${normalize(name)} `;
  return RESERVED.some((r) => n.includes(` ${r} `));
}

function uniqueSlug(name) {
  const db = getDb();
  const base = slugify(name);
  let slug = base;
  for (let i = 2; db.prepare('SELECT 1 FROM merchants WHERE slug = ?').get(slug); i++) slug = `${base}-${i}`;
  return slug;
}

// useKeyAccount: no registra la CLABE en Pey y deja bankAccountId vacío, así los cobros llegan a la cuenta
// vinculada a la API key en el portal (útil para la tienda demo del dueño de la plataforma). Solo uso interno.
export async function createMerchant({ name, ownerName, clabe, entity = 'PERSON', taxId, chatId, useKeyAccount = false }) {
  name = String(name || '').trim().slice(0, 80);
  ownerName = String(ownerName || name).trim().slice(0, 120);
  clabe = cleanClabe(clabe);
  taxId = taxId ? String(taxId).trim().toUpperCase() : null;
  if (name.length < 3) throw new ValidationError('El nombre del negocio debe tener al menos 3 letras');
  if (looksLikeImpersonation(name)) throw new ValidationError('Ese nombre se parece a una marca o institución conocida. Usa el nombre real de tu negocio.');
  if (!isValidClabe(clabe)) throw new ValidationError('La CLABE no es válida (18 dígitos con dígito verificador)');
  if (taxId && !/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(taxId)) throw new ValidationError('El RFC no tiene un formato válido');
  if (!['PERSON', 'BUSINESS'].includes(entity)) entity = 'PERSON';

  // La cuenta se registra en Pey a nombre del comercio: el dinero cae directo en su CLABE.
  const account = useKeyAccount ? { id: null, codiStatus: 'ACTIVE' } : await pey.registerBankAccount({ alias: name, name: ownerName, clabe, entity, taxId });

  const db = getDb();
  const slug = uniqueSlug(name);
  const info = db.prepare(`INSERT INTO merchants (slug, name, owner_name, clabe_enc, clabe_last4, entity, tax_id, bank_account_id, codi_status, chat_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(slug, name, ownerName, 'pendiente', clabe.slice(-4), entity, taxId, account.id || null, account.codiStatus || 'PENDING', chatId ? String(chatId) : null);
  const id = Number(info.lastInsertRowid);
  // La CLABE se cifra con la llave propia del comercio (necesita su id).
  db.prepare('UPDATE merchants SET clabe_enc = ? WHERE id = ?').run(encrypt(clabe, id), id);
  return getMerchantById(id);
}

export const getMerchantById = (id) => getDb().prepare('SELECT * FROM merchants WHERE id = ?').get(id);
export const getMerchantBySlug = (slug) => getDb().prepare('SELECT * FROM merchants WHERE slug = ?').get(String(slug || ''));
// chatId lleva el canal como prefijo: 'wa:5215512345678' (WhatsApp) o 'tg:123' (Telegram).
export const getMerchantByChat = (chatId) => getDb().prepare('SELECT * FROM merchants WHERE chat_id = ? ORDER BY id DESC').get(String(chatId));

export function linkChat(merchantId, chatId) {
  getDb().prepare('UPDATE merchants SET chat_id = ? WHERE id = ?').run(String(chatId), merchantId);
}

export function setOpen(merchantId, open) {
  getDb().prepare('UPDATE merchants SET is_open = ? WHERE id = ?').run(open ? 1 : 0, merchantId);
}

export function setVerified(merchantId, verified = true) {
  getDb().prepare('UPDATE merchants SET verified = ? WHERE id = ?').run(verified ? 1 : 0, merchantId);
}

/** ¿Puede cobrar este comercio? Devuelve el motivo si no. */
export function cannotSell(m) {
  if (!m) return 'Tienda no encontrada';
  if (m.suspended) return 'Esta tienda está suspendida temporalmente mientras revisamos reportes.';
  if (m.codi_status !== 'ACTIVE') return 'El comercio aún está activando CoDi con Banxico.';
  if (!m.is_open) return 'El negocio está cerrado en este momento.';
  return null;
}

// Consulta en Pey si la cuenta ya quedó activa para CoDi.
export async function refreshCodiStatus(merchant) {
  if (!merchant.bank_account_id || merchant.codi_status === 'ACTIVE') return merchant;
  const acc = await pey.getBankAccount(merchant.bank_account_id);
  if (acc?.codiStatus && acc.codiStatus !== merchant.codi_status) {
    getDb().prepare('UPDATE merchants SET codi_status = ? WHERE id = ?').run(acc.codiStatus, merchant.id);
    if (acc.codiStatus === 'ACTIVE') bus.emit('merchant.activated', { merchant: getMerchantById(merchant.id) });
  }
  return getMerchantById(merchant.id);
}

export function pendingActivation() {
  return getDb().prepare("SELECT * FROM merchants WHERE codi_status IN ('PENDING','PROCESSING') AND bank_account_id IS NOT NULL").all();
}

export function setCodiStatusByAccount(bankAccountId, status) {
  const m = getDb().prepare('SELECT * FROM merchants WHERE bank_account_id = ?').get(bankAccountId);
  if (!m || m.codi_status === status) return;
  getDb().prepare('UPDATE merchants SET codi_status = ? WHERE id = ?').run(status, m.id);
  if (status === 'ACTIVE') bus.emit('merchant.activated', { merchant: getMerchantById(m.id) });
}

// ---------- Reportes de tiendas sospechosas ----------
export function reportMerchant(merchantId, reporterKey, reason) {
  const db = getDb();
  const r = db.prepare('INSERT OR IGNORE INTO reports (merchant_id, reporter_key, reason) VALUES (?, ?, ?)')
    .run(merchantId, reporterKey, String(reason || '').slice(0, 300));
  const { n } = db.prepare('SELECT COUNT(*) n FROM reports WHERE merchant_id = ?').get(merchantId);
  const m = getMerchantById(merchantId);
  // Un comercio verificado no se suspende automáticamente; uno nuevo sí, al juntar varios reportes distintos.
  if (!m.verified && n >= config.limits.reportsToSuspend) db.prepare('UPDATE merchants SET suspended = 1 WHERE id = ?').run(merchantId);
  return { added: r.changes > 0, total: n, suspended: !m.verified && n >= config.limits.reportsToSuspend };
}

// ---------- Productos ----------
export function listProducts(merchantId, { includeInactive = false } = {}) {
  const sql = `SELECT * FROM products WHERE merchant_id = ? ${includeInactive ? '' : 'AND active = 1'} ORDER BY id`;
  return getDb().prepare(sql).all(merchantId);
}

export function sanitizeProducts(products) {
  return (products || [])
    .map((p) => ({ name: String(p.name || '').replace(/[<>]/g, '').trim().slice(0, 80), price: round2(p.price), description: p.description ? String(p.description).slice(0, 200) : null }))
    .filter((p) => p.name && p.price > 0 && p.price <= 1_000_000)
    .slice(0, 100);
}

export function addProducts(merchantId, products) {
  const stmt = getDb().prepare('INSERT INTO products (merchant_id, name, price, description) VALUES (?, ?, ?, ?)');
  return sanitizeProducts(products).map((p) => {
    const info = stmt.run(merchantId, p.name, p.price, p.description);
    return { id: Number(info.lastInsertRowid), name: p.name, price: p.price };
  });
}

export function deactivateProduct(merchantId, productId) {
  getDb().prepare('UPDATE products SET active = 0 WHERE id = ? AND merchant_id = ?').run(productId, merchantId);
}

// Busca un producto por nombre aproximado ("gringa" encuentra "Gringas").
export function findProduct(merchantId, name) {
  const q = normalize(name).replace(/(es|s)\b/g, '');
  if (!q) return null;
  const list = listProducts(merchantId);
  return list.find((p) => normalize(p.name).replace(/(es|s)\b/g, '') === q)
    || list.find((p) => normalize(p.name).replace(/(es|s)\b/g, '').includes(q));
}

export function updatePrice(merchantId, productId, price) {
  price = round2(price);
  if (!(price > 0)) throw new ValidationError('Precio inválido');
  getDb().prepare('UPDATE products SET price = ? WHERE id = ? AND merchant_id = ?').run(price, productId, merchantId);
}

export function salesSummary(merchantId) {
  const db = getDb();
  const today = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(amount),0) total FROM payments
    WHERE merchant_id = ? AND date(date_paid) = date('now')`).get(merchantId);
  const all = db.prepare('SELECT COUNT(*) n, COALESCE(SUM(amount),0) total FROM payments WHERE merchant_id = ?').get(merchantId);
  const pending = db.prepare(`SELECT COUNT(*) n FROM orders WHERE merchant_id = ? AND status IN ('PENDING','PARTIAL') AND kind != 'STATIC'`).get(merchantId);
  const toDeliver = db.prepare(`SELECT COUNT(*) n FROM orders WHERE merchant_id = ? AND kind = 'ORDER' AND status = 'PAID' AND fulfillment != 'DELIVERED'`).get(merchantId);
  return { todayCount: today.n, todayTotal: today.total, allCount: all.n, allTotal: all.total, pending: pending.n, toDeliver: toDeliver.n };
}
