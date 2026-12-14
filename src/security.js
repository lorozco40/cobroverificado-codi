// Controles de seguridad HTTP: headers, límites de uso, sesiones con cookie, CSRF y códigos de acceso de un solo uso.
import crypto from 'node:crypto';
import { getDb } from './db.js';
import { config } from './config.js';
import { hmac, safeEqual } from './crypto.js';

// ---------- Headers ----------
export function securityHeaders(_req, res, next) {
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
    "connect-src 'self'", "frame-ancestors 'none'", "form-action 'self'", "base-uri 'none'", "object-src 'none'",
  ].join('; '));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  // La cámara solo se usa en el escáner de la puerta (mismo origen).
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (config.baseUrl.startsWith('https://')) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
}

// ---------- Límites de uso (ventana deslizante en memoria; para varias instancias usar Redis) ----------
const buckets = new Map();

export function hit(bucket, key, max, windowMs) {
  const k = `${bucket}:${key}`;
  const now = Date.now();
  const arr = (buckets.get(k) || []).filter((t) => now - t < windowMs);
  arr.push(now);
  buckets.set(k, arr);
  return arr.length <= max;
}

export function resetLimits() { buckets.clear(); }

setInterval(() => {
  const now = Date.now();
  for (const [k, arr] of buckets) if (!arr.some((t) => now - t < 3_600_000)) buckets.delete(k);
}, 600_000).unref();

export function rateLimit(bucket, max, windowMs, keyFn = (req) => req.ip) {
  return (req, res, next) => {
    if (hit(bucket, keyFn(req), max, windowMs)) return next();
    res.setHeader('Retry-After', Math.ceil(windowMs / 1000));
    if (req.accepts(['html', 'json']) === 'json' || req.path.startsWith('/api/')) return res.status(429).json({ error: 'Demasiadas solicitudes, espera un momento.' });
    res.status(429).send('Demasiadas solicitudes, espera un momento.');
  };
}

// ---------- Cookies y sesiones ----------
const COOKIE = 'cy_sess';
const SESSION_DAYS = 7;

export function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function cookieAttrs(maxAgeSec) {
  const secure = config.baseUrl.startsWith('https://') ? '; Secure' : '';
  return `; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
}

export function createSession(res, merchantId, { readOnly = false } = {}) {
  const id = crypto.randomBytes(32).toString('base64url');
  const csrf = crypto.randomBytes(24).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString();
  getDb().prepare('INSERT INTO sessions (id_hash, merchant_id, csrf, read_only, expires_at) VALUES (?, ?, ?, ?, ?)').run(hmac(`sess:${id}`), merchantId, csrf, readOnly ? 1 : 0, expires);
  res.setHeader('Set-Cookie', `${COOKIE}=${id}${cookieAttrs(SESSION_DAYS * 86_400)}`);
  return { csrf };
}

export function destroySession(req, res) {
  const id = parseCookies(req.headers.cookie)[COOKIE];
  if (id) getDb().prepare('DELETE FROM sessions WHERE id_hash = ?').run(hmac(`sess:${id}`));
  res.setHeader('Set-Cookie', `${COOKIE}=${cookieAttrs(0)}`);
}

export function loadSession(req) {
  const id = parseCookies(req.headers.cookie)[COOKIE];
  if (!id) return null;
  const s = getDb().prepare('SELECT * FROM sessions WHERE id_hash = ?').get(hmac(`sess:${id}`));
  if (!s || s.expires_at < new Date().toISOString()) return null;
  return s;
}

// En la demo del jurado (solo lectura) se permite cobrar y mover pedidos, pero no cambiar la tienda.
const READ_ONLY_ALLOWED = [/^\/panel\/cobro$/, /^\/panel\/cobro\/[\w-]+\/(entregar|resto)$/, /^\/panel\/pedidos\/[\w-]+\/estado$/, /^\/salir$/];

/** Exige sesión; en POST valida además el token CSRF del formulario. */
export function requireSession(getMerchant) {
  return (req, res, next) => {
    const s = loadSession(req);
    const m = s && getMerchant(s.merchant_id);
    if (!m) return res.redirect(303, '/entrar');
    if (req.method === 'POST' && !safeEqual(req.body?._csrf || req.get('x-csrf-token') || '', s.csrf)) {
      return res.status(403).send('Sesión inválida, recarga la página e intenta de nuevo.');
    }
    if (req.method === 'POST' && s.read_only && !READ_ONLY_ALLOWED.some((r) => r.test(req.path))) {
      return res.status(403).send('Esta es la demo pública: puedes cobrar y mover pedidos, pero no modificar la tienda.');
    }
    req.merchant = m;
    req.csrf = s.csrf;
    req.readOnly = !!s.read_only;
    next();
  };
}

// ---------- Códigos de un solo uso ----------
const TTL_MIN = { OTP: 10, MAGIC: 10, LINK_TELEGRAM: 60 * 24 };

/** Genera un código. OTP = 6 dígitos; MAGIC/LINK_TELEGRAM = token largo para links. Solo se guarda su hash. */
export function createLoginCode(merchantId, purpose) {
  const code = purpose === 'OTP' ? String(crypto.randomInt(0, 1_000_000)).padStart(6, '0') : crypto.randomBytes(24).toString('base64url');
  const db = getDb();
  if (purpose === 'OTP') db.prepare("UPDATE login_codes SET used = 1 WHERE merchant_id = ? AND purpose = 'OTP' AND used = 0").run(merchantId);
  db.prepare('INSERT INTO login_codes (merchant_id, code_hash, purpose, expires_at) VALUES (?, ?, ?, ?)')
    .run(merchantId, hmac(`code:${purpose}:${code}`), purpose, new Date(Date.now() + TTL_MIN[purpose] * 60_000).toISOString());
  return code;
}

/**
 * Valida y consume un código. Para OTP se exige el comercio (máx. 5 intentos por código).
 * Devuelve el merchant_id o null.
 */
export function consumeLoginCode(purpose, code, merchantId) {
  const db = getDb();
  const now = new Date().toISOString();
  if (purpose === 'OTP') {
    const row = db.prepare("SELECT * FROM login_codes WHERE merchant_id = ? AND purpose = 'OTP' AND used = 0 AND expires_at > ? ORDER BY id DESC").get(merchantId, now);
    if (!row) return null;
    if (row.attempts >= 5) { db.prepare('UPDATE login_codes SET used = 1 WHERE id = ?').run(row.id); return null; }
    if (!safeEqual(row.code_hash, hmac(`code:OTP:${String(code).replace(/\D/g, '')}`))) {
      db.prepare('UPDATE login_codes SET attempts = attempts + 1 WHERE id = ?').run(row.id);
      return null;
    }
    db.prepare('UPDATE login_codes SET used = 1 WHERE id = ?').run(row.id);
    return row.merchant_id;
  }
  const row = db.prepare('SELECT * FROM login_codes WHERE code_hash = ? AND purpose = ? AND used = 0 AND expires_at > ?').get(hmac(`code:${purpose}:${code}`), purpose, now);
  if (!row) return null;
  db.prepare('UPDATE login_codes SET used = 1 WHERE id = ?').run(row.id);
  return row.merchant_id;
}

export function cleanupAuth() {
  const now = new Date().toISOString();
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
  db.prepare('DELETE FROM login_codes WHERE expires_at < ? OR used = 1').run(now);
}
