// Cifrado en reposo de datos personales (CLABE, teléfonos) con AES-256-GCM.
// La llave sale de APP_SECRET; si no existe se genera una y se guarda en data/.secret (solo para desarrollo).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

let key;

function loadSecret() {
  if (config.appSecret) return config.appSecret;
  if (config.dbPath === ':memory:') return 'memoria-solo-pruebas';
  const file = path.join(path.dirname(config.dbPath), '.secret');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const s = crypto.randomBytes(32).toString('base64url');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, s, { mode: 0o600 });
  console.warn(`[seguridad] APP_SECRET no definido: se generó uno en ${file}. En producción defínelo en .env y respáldalo.`);
  return s;
}

function getKey() {
  if (!key) key = crypto.createHash('sha256').update(loadSecret()).digest();
  return key;
}

// Llave por comercio (multiempresa): HKDF a partir de la llave maestra. El texto cifrado queda ligado
// al comercio también como dato autenticado (AAD): un dato de un comercio no se descifra con la llave de otro,
// aunque alguien copie la columna de una fila a otra.
const tenantKeys = new Map();
function tenantKey(tenantId) {
  const id = String(tenantId);
  if (!tenantKeys.has(id)) tenantKeys.set(id, Buffer.from(crypto.hkdfSync('sha256', getKey(), 'cobroverificado-tenant-v2', `tenant:${id}`, 32)));
  return tenantKeys.get(id);
}

/** Cifra con AES-256-GCM. Con tenantId usa la llave propia de ese comercio (formato v2). */
export function encrypt(plain, tenantId) {
  if (plain == null || plain === '') return null;
  const iv = crypto.randomBytes(12);
  if (tenantId != null) {
    const c = crypto.createCipheriv('aes-256-gcm', tenantKey(tenantId), iv);
    c.setAAD(Buffer.from(`tenant:${tenantId}`));
    const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
    return `v2:${tenantId}:${iv.toString('base64url')}:${c.getAuthTag().toString('base64url')}:${enc.toString('base64url')}`;
  }
  const c = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
  const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return `v1:${iv.toString('base64url')}:${c.getAuthTag().toString('base64url')}:${enc.toString('base64url')}`;
}

/** Descifra v1 (llave maestra) o v2 (llave del comercio). Si se indica expectedTenant, exige que coincida. */
export function decrypt(blob, expectedTenant) {
  if (!blob) return null;
  const parts = String(blob).split(':');
  if (parts[0] === 'v2') {
    const [, tenantId, iv, tag, data] = parts;
    if (expectedTenant != null && String(expectedTenant) !== tenantId) throw new Error('El dato cifrado pertenece a otro comercio');
    const d = crypto.createDecipheriv('aes-256-gcm', tenantKey(tenantId), Buffer.from(iv, 'base64url'));
    d.setAAD(Buffer.from(`tenant:${tenantId}`));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
  }
  const [v, iv, tag, data] = parts;
  if (v !== 'v1') throw new Error('Formato de cifrado desconocido');
  const d = crypto.createDecipheriv('aes-256-gcm', getKey(), Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
}

// HMAC para firmar cookies y para buscar por teléfono sin guardarlo en claro.
export function hmac(value) {
  return crypto.createHmac('sha256', getKey()).update(String(value)).digest('base64url');
}

export function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// Solo pruebas.
export function _resetKey() { key = undefined; tenantKeys.clear(); }
