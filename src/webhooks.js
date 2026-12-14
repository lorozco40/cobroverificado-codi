// Receptor de webhooks de Pey. Firmados con Standard Webhooks (headers webhook-id, webhook-timestamp, webhook-signature).
import { Webhook } from 'standardwebhooks';
import crypto from 'node:crypto';
import { config, isMock } from './config.js';
import { getDb } from './db.js';
import { findOrderForPayment, markPaid } from './orders.js';
import { setCodiStatusByAccount } from './merchants.js';

export class SignatureError extends Error {}

export function verify(rawBody, headers) {
  if (!config.pey.webhookSecret) {
    if (isMock()) return JSON.parse(rawBody);
    throw new SignatureError('Falta PEY_WEBHOOK_SECRET');
  }
  try {
    return new Webhook(config.pey.webhookSecret).verify(rawBody, headers);
  } catch (e) {
    throw new SignatureError(`Firma inválida: ${e.message}`);
  }
}

/** Procesa un evento ya verificado. Idempotente por webhook-id. */
export function handleEvent(webhookId, evt) {
  const db = getDb();
  if (webhookId && db.prepare('SELECT 1 FROM webhook_events WHERE webhook_id = ?').get(webhookId)) {
    return { duplicate: true };
  }

  let result;
  switch (evt.type) {
    case 'codi.qr.payment_received':
    case 'codi.pn.payment_received': {
      const order = findOrderForPayment(evt);
      if (!order) { result = { ok: false, reason: 'order_not_found' }; break; }
      const r = markPaid(order, { transactionId: evt.transactionId, amount: evt.amount, datePaid: evt.datePaid });
      result = { ok: true, orderCode: order.code, alreadyPaid: r.alreadyPaid, amountMismatch: !!r.amountMismatch };
      break;
    }
    case 'payment_link.status_updated': {
      // Reservado para cobros con tarjeta (links de pago). Hoy solo registramos el evento.
      result = { ok: true, ignored: true, status: evt.status };
      break;
    }
    default: {
      // Cuenta bancaria actualizada: el comercio ya puede cobrar con CoDi.
      if (evt.bankAccountId && evt.codiStatus) {
        setCodiStatusByAccount(evt.bankAccountId, evt.codiStatus);
        result = { ok: true, bankAccount: evt.codiStatus };
      } else {
        result = { ok: true, ignored: true };
      }
    }
  }

  if (webhookId) {
    db.prepare('INSERT OR IGNORE INTO webhook_events (webhook_id, type, payload, result) VALUES (?, ?, ?, ?)')
      .run(webhookId, evt.type || null, JSON.stringify(evt), JSON.stringify(result));
  }
  return result;
}

/** Solo modo demo: genera el mismo evento que mandaría Pey al pagarse el cobro. */
export function simulatePayment(order) {
  if (!isMock()) throw new Error('La simulación solo existe en modo demo');
  return handleEvent(`sim_${crypto.randomUUID()}`, {
    type: order.method === 'PN' ? 'codi.pn.payment_received' : 'codi.qr.payment_received',
    amount: order.total, codiQrId: order.pey_id, numRef: order.num_ref, transactionId: `sim_tx_${order.id}`,
    datePaid: Math.floor(Date.now() / 1000), metadata: { externalMetadata: { orderCode: order.code } },
  });
}
