// Bitácora de auditoría (ISO/IEC 27001:2022, control 8.15 "Registro"): quién hizo qué, cuándo y sobre qué comercio.
// Cada entrada guarda el hash de la anterior (cadena SHA-256): borrar o alterar una fila rompe la cadena y
// `npm run admin -- bitacora-verificar` lo detecta. No guarda datos personales en claro (la IP va como HMAC).
// No tiene llave foránea a merchants: la evidencia sobrevive aunque el comercio elimine su cuenta.
import crypto from 'node:crypto';
import { getDb } from './db.js';
import { bus } from './events.js';
import { hmac } from './crypto.js';

const db = () => getDb();
const GENESIS = '0'.repeat(64);

const digest = (r) => crypto.createHash('sha256')
  .update([r.prev_hash, r.merchant_id ?? '', r.actor, r.action, r.detail ?? '', r.created_at].join('|')).digest('hex');

/** Registra una acción. actor: 'comercio' | 'comprador' | 'pey' | 'sistema' | 'admin'. */
export function audit(action, { merchantId = null, actor = 'sistema', detail = null, ip = null } = {}) {
  const prev = db().prepare('SELECT hash FROM audit_log ORDER BY id DESC LIMIT 1').get()?.hash || GENESIS;
  const row = {
    prev_hash: prev, merchant_id: merchantId, actor, action,
    detail: detail == null ? null : String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 500),
    created_at: new Date().toISOString(),
  };
  row.hash = digest(row);
  db().prepare(`INSERT INTO audit_log (merchant_id, actor, action, detail, ip_hash, prev_hash, hash, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(row.merchant_id, actor, action, row.detail, ip ? hmac(`ip:${ip}`) : null, prev, row.hash, row.created_at);
}

/** Recorre toda la cadena; devuelve { ok, total, brokenAt }. */
export function verifyChain() {
  let prev = GENESIS;
  let total = 0;
  for (const r of db().prepare('SELECT * FROM audit_log ORDER BY id').iterate()) {
    total++;
    if (r.prev_hash !== prev || digest(r) !== r.hash) return { ok: false, total, brokenAt: r.id };
    prev = r.hash;
  }
  return { ok: true, total, brokenAt: null };
}

/** Solo las entradas del propio comercio (nunca las de otro). */
export const auditFor = (merchantId, limit = 20) =>
  db().prepare('SELECT actor, action, detail, created_at FROM audit_log WHERE merchant_id = ? ORDER BY id DESC LIMIT ?').all(merchantId, limit);

// Eventos del negocio que quedan en la bitácora.
const on = (evt, fn) => bus.on(evt, (p) => { try { fn(p); } catch (e) { console.error('[auditoría]', e.message); } });
on('order.paid', ({ order }) => audit('pago.verificado', { merchantId: order.merchant_id, actor: 'pey', detail: { cobro: order.code, monto: order.total } }));
on('order.partial', ({ order }) => audit('pago.parcial', { merchantId: order.merchant_id, actor: 'pey', detail: { cobro: order.code } }));
on('payment.extra', ({ order }) => audit('pago.extra', { merchantId: order?.merchant_id, actor: 'pey', detail: { cobro: order?.code } }));
on('order.delivered', ({ order, by }) => audit('entrega.confirmada', { merchantId: order.merchant_id, actor: by === 'PIN' ? 'comercio' : 'comprador', detail: { cobro: order.code, via: by } }));
on('order.dispute', ({ order }) => audit('reclamo.abierto', { merchantId: order.merchant_id, actor: 'comprador', detail: { cobro: order.code } }));
on('merchant.reported', ({ merchant }) => audit('comercio.reportado', { merchantId: merchant?.id, actor: 'comprador' }));
on('security.tenant_mismatch', (p) => audit('seguridad.pago_cuenta_ajena', { merchantId: p.merchantId, actor: 'pey', detail: { cobro: p.orderCode } }));
