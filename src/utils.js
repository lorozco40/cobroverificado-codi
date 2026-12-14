import crypto from 'node:crypto';

// Dígito verificador de CLABE: pesos 3,7,1 sobre los primeros 17 dígitos.
export function isValidClabe(clabe) {
  const s = String(clabe || '').replace(/\s/g, '');
  if (!/^\d{18}$/.test(s)) return false;
  const weights = [3, 7, 1];
  let sum = 0;
  for (let i = 0; i < 17; i++) sum += ((Number(s[i]) * weights[i % 3]) % 10);
  return (10 - (sum % 10)) % 10 === Number(s[17]);
}

export function cleanClabe(clabe) {
  return String(clabe || '').replace(/\D/g, '');
}

export function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9$.,\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function slugify(text) {
  const base = normalize(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'tienda';
  return base;
}

export function randomToken(bytes = 16) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function money(n) {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(n) || 0);
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}

// Pey limita el concepto a 40 caracteres.
export function truncateConcept(s) {
  const t = String(s || 'Pago').trim();
  return t.length > 40 ? t.slice(0, 39) + '…' : t;
}

export function isValidPhone(phone) {
  return /^\d{10}$/.test(String(phone || '').replace(/\D/g, ''));
}
