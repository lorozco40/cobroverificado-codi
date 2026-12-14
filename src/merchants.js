import { getDb } from './db.js';
import * as pey from './pey.js';
import { isValidClabe, cleanClabe, slugify, randomToken, round2 } from './utils.js';

export class ValidationError extends Error {}

function uniqueSlug(name) {
  const db = getDb();
  const base = slugify(name);
  let slug = base;
  for (let i = 2; db.prepare('SELECT 1 FROM merchants WHERE slug = ?').get(slug); i++) slug = `${base}-${i}`;
  return slug;
}

export async function createMerchant({ name, ownerName, clabe, entity = 'PERSON', taxId, telegramChatId }) {
  name = String(name || '').trim();
  ownerName = String(ownerName || name).trim();
  clabe = cleanClabe(clabe);
  if (!name) throw new ValidationError('Falta el nombre del negocio');
  if (!isValidClabe(clabe)) throw new ValidationError('La CLABE no es válida (18 dígitos con dígito verificador)');
  if (!['PERSON', 'BUSINESS'].includes(entity)) entity = 'PERSON';

  // La cuenta se registra en Pey a nombre del comercio: el dinero cae directo en su CLABE.
  const account = await pey.registerBankAccount({ alias: name, name: ownerName, clabe, entity, taxId });

  const db = getDb();
  const slug = uniqueSlug(name);
  const panelToken = randomToken(18);
  const info = db.prepare(`INSERT INTO merchants (slug, name, owner_name, clabe, entity, tax_id, bank_account_id, codi_status, telegram_chat_id, panel_token)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(slug, name, ownerName, clabe, entity, taxId || null, account.id || null, account.codiStatus || 'PENDING', telegramChatId ? String(telegramChatId) : null, panelToken);
  return getMerchantById(Number(info.lastInsertRowid));
}

export const getMerchantById = (id) => getDb().prepare('SELECT * FROM merchants WHERE id = ?').get(id);
export const getMerchantBySlug = (slug) => getDb().prepare('SELECT * FROM merchants WHERE slug = ?').get(slug);
export const getMerchantByToken = (token) => getDb().prepare('SELECT * FROM merchants WHERE panel_token = ?').get(token);
export const getMerchantByChat = (chatId) => getDb().prepare('SELECT * FROM merchants WHERE telegram_chat_id = ? ORDER BY id DESC').get(String(chatId));

export function linkTelegram(merchantId, chatId) {
  getDb().prepare('UPDATE merchants SET telegram_chat_id = ? WHERE id = ?').run(String(chatId), merchantId);
}

// Consulta en Pey si la cuenta ya quedó activa para CoDi.
export async function refreshCodiStatus(merchant) {
  if (!merchant.bank_account_id || merchant.codi_status === 'ACTIVE') return merchant;
  const acc = await pey.getBankAccount(merchant.bank_account_id);
  if (acc?.codiStatus && acc.codiStatus !== merchant.codi_status) {
    getDb().prepare('UPDATE merchants SET codi_status = ? WHERE id = ?').run(acc.codiStatus, merchant.id);
  }
  return getMerchantById(merchant.id);
}

export function setCodiStatusByAccount(bankAccountId, status) {
  getDb().prepare('UPDATE merchants SET codi_status = ? WHERE bank_account_id = ?').run(status, bankAccountId);
}

// ---------- Productos ----------
export function listProducts(merchantId, { includeInactive = false } = {}) {
  const sql = `SELECT * FROM products WHERE merchant_id = ? ${includeInactive ? '' : 'AND active = 1'} ORDER BY id`;
  return getDb().prepare(sql).all(merchantId);
}

export function addProducts(merchantId, products) {
  const stmt = getDb().prepare('INSERT INTO products (merchant_id, name, price, description) VALUES (?, ?, ?, ?)');
  const added = [];
  for (const p of products) {
    const name = String(p.name || '').trim().slice(0, 80);
    const price = round2(p.price);
    if (!name || !(price > 0)) continue;
    const info = stmt.run(merchantId, name, price, p.description ? String(p.description).slice(0, 200) : null);
    added.push({ id: Number(info.lastInsertRowid), name, price });
  }
  return added;
}

export function deactivateProduct(merchantId, productId) {
  getDb().prepare('UPDATE products SET active = 0 WHERE id = ? AND merchant_id = ?').run(productId, merchantId);
}

export function salesSummary(merchantId) {
  const db = getDb();
  const today = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(total),0) total FROM orders
    WHERE merchant_id = ? AND status = 'PAID' AND date(paid_at) = date('now')`).get(merchantId);
  const all = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(total),0) total FROM orders WHERE merchant_id = ? AND status = 'PAID'`).get(merchantId);
  const pending = db.prepare(`SELECT COUNT(*) n FROM orders WHERE merchant_id = ? AND status = 'PENDING'`).get(merchantId);
  return { todayCount: today.n, todayTotal: today.total, allCount: all.n, allTotal: all.total, pending: pending.n };
}
