// Receptor de webhooks de Pey. Firmados con Standard Webhooks (headers webhook-id, webhook-timestamp, webhook-signature).
// La librería rechaza firmas inválidas y marcas de tiempo fuera de ±5 minutos (protección contra repetición).
import crypto from 'node:crypto';
import { Webhook } from 'standardwebhooks';
import { config, isMock } from './config.js';
import { getDb } from './db.js';
import { findOrderForPayment, applyPayment, markFailed } from './orders.js';
import { setCodiStatusByAccount } from './merchants.js';
import { round2 } from './utils.js';

export class SignatureError extends Error {}

export function verify(rawBody, headers) {
  if (!config.pey.webhookSecret) {
    // Sin secreto solo se aceptan eventos en modo demo. En modo real es obligatorio.
    if (isMock()) return JSON.parse(rawBody);
    throw new SignatureError('Falta PEY_WEBHOOK_SECRET');
  }
  try {
    return new Webhook(config.pey.webhookSecret).verify(rawBody, headers);
  } catch (e) {
    throw new SignatureError(`Firma inválida: ${e.message}`);
  }
}

/** Procesa un evento ya verificado. Idempotente por webhook-id y, además, por transactionId. */
export function handleEvent(webhookId, evt) {
  const db = getDb();
  if (webhookId && db.prepare('SELECT 1 FROM webhook_events WHERE webhook_id = ?').get(webhookId)) {
    return { duplicate: true };
  }

  let result;
  let order = null;
  switch (evt.type) {
    case 'codi.qr.payment_received':
    case 'codi.pn.payment_received': {
      order = findOrderForPayment(evt);
      if (!order) { result = { ok: false, reason: 'order_not_found' }; break; }
      result = applyPayment(order, { transactionId: evt.transactionId, amount: evt.amount, datePaid: evt.datePaid });
      break;
    }
    case 'payment_link.status_updated': {
      // Reservado para cobros con tarjeta (links de pago). Hoy solo registramos el evento.
      result = { ok: true, ignored: true, status: evt.status };
      break;
    }
    default: {
      // Pey hoy solo documenta eventos de pago recibido. Si en el futuro manda rechazos, cancelaciones o vencimientos
      // (p. ej. el cliente rechaza el cobro push en su app), los aplicamos de forma defensiva al pedido correspondiente.
      if (/reject|declin|fail|cancel|expir/i.test(String(evt.type || ''))) {
        order = findOrderForPayment(evt);
        result = order ? markFailed(order, evt.type) : { ok: false, reason: 'order_not_found' };
        break;
      }
      // Cuenta bancaria actualizada: el comercio ya puede cobrar con CoDi.
      // Supuesto: el payload trae bankAccountId y codiStatus (confirmar con Pey).
      if (evt.bankAccountId && evt.codiStatus) {
        setCodiStatusByAccount(evt.bankAccountId, evt.codiStatus);
        result = { ok: true, bankAccount: evt.codiStatus };
      } else {
        result = { ok: true, ignored: true };
      }
    }
  }

  if (webhookId) {
    db.prepare('INSERT OR IGNORE INTO webhook_events (webhook_id, type, payload, result, merchant_id, order_code) VALUES (?, ?, ?, ?, ?, ?)')
      .run(webhookId, evt.type || null, JSON.stringify(evt), JSON.stringify(result), order?.merchant_id ?? null, order?.code ?? null);
  }
  return result;
}

/** Solo modo demo: genera el mismo evento que mandaría Pey al pagarse el cobro. */
export function canSimulate(order) {
  if (isMock()) return true;
  // Demo pública con Pey real: solo la tienda demo puede simular el webhook (para el jurado).
  if (!config.demo.enabled || !config.demo.simulation) return false;
  return getDb().prepare('SELECT slug FROM merchants WHERE id = ?').get(order.merchant_id)?.slug === config.demo.slug;
}

/** Eventos de Pey de un comercio, para el registro en vivo del panel. */
export function recentEvents(merchantId, limit = 15) {
  return getDb().prepare(`SELECT webhook_id, type, result, order_code, received_at FROM webhook_events
    WHERE merchant_id = ? ORDER BY received_at DESC, rowid DESC LIMIT ?`).all(merchantId, limit)
    .map((e) => ({ ...e, result: JSON.parse(e.result || '{}'), simulated: String(e.webhook_id).startsWith('sim_') }));
}

export function simulatePayment(order, amount) {
  if (!canSimulate(order)) throw new Error('La simulación no está permitida para este cobro');
  const value = round2(amount ?? (order.kind === 'STATIC' ? 50 : order.total - order.amount_paid));
  return handleEvent(`sim_${crypto.randomUUID()}`, {
    type: order.method === 'PN' ? 'codi.pn.payment_received' : 'codi.qr.payment_received',
    amount: value, codiQrId: order.pey_id, numRef: order.num_ref, transactionId: `sim_tx_${crypto.randomUUID()}`,
    datePaid: Math.floor(Date.now() / 1000), metadata: { externalMetadata: { orderCode: order.code } },
  });
}
