// Cliente de la API de Pey (https://docs.pey.mx). Autenticación: Authorization: Bearer <API_KEY>.
// Sin PEY_API_KEY responde con datos simulados para poder hacer la demo sin dinero real.
import crypto from 'node:crypto';
import { config, isMock } from './config.js';

export class PeyError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

export async function request(method, path, body) {
  const res = await fetch(`${config.pey.baseUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${config.pey.apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (!res.ok) {
    const msg = data?.message || data?.error || `Pey respondió ${res.status}`;
    throw new PeyError(msg, res.status, data);
  }
  return data;
}

const mockId = () => crypto.randomBytes(5).toString('hex');

// POST /bank-account — registra la CLABE del comercio. Queda PENDING hasta que Banxico la active (~5 días hábiles).
export async function registerBankAccount({ alias, name, clabe, entity = 'PERSON', taxId }) {
  if (isMock()) return { id: `mock_ba_${mockId()}`, codiStatus: 'ACTIVE' };
  const body = { alias: alias.slice(0, 255), name: name.slice(0, 255), clabe, entity };
  if (taxId) body.taxId = taxId;
  return request('POST', '/bank-account', body);
}

// GET /bank-account/{id} — codiStatus: PENDING | PROCESSING | ACTIVE | ERROR
export async function getBankAccount(id) {
  if (isMock()) return { id, codiStatus: 'ACTIVE' };
  return request('GET', `/bank-account/${encodeURIComponent(id)}`);
}

// POST /codi/qr — devuelve { id, qrString, qrImage? }
export async function createCodiQr({ amount, concept, numRef, bankAccountId, metadata, expiration }) {
  const body = {
    amount,
    concept,
    expiration: expiration ?? config.pey.qrExpirationSeconds,
    numRef: String(numRef ?? '0'),
    generateImage: true,
    metadata,
  };
  if (bankAccountId) body.bankAccountId = bankAccountId;
  if (isMock()) {
    const id = `mock_qr_${mockId()}`;
    return { id, qrString: JSON.stringify({ TYP: 20, demo: true, id, amount, concept }) };
  }
  return request('POST', '/codi/qr', body);
}

// POST /codi/pn — manda el cobro directo a la app bancaria del celular (10 dígitos).
export async function sendCodiPush({ amount, phoneNumber, concept, numRef, bankAccountId, metadata, expiration }) {
  const body = {
    amount,
    phoneNumber,
    concept,
    expiration: Math.max(360, expiration ?? config.pey.qrExpirationSeconds),
    numRef: String(numRef ?? '0'),
    metadata,
  };
  if (bankAccountId) body.bankAccountId = bankAccountId;
  if (isMock()) return { id: `mock_pn_${mockId()}` };
  return request('POST', '/codi/pn', body);
}

// GET /transaction/codi/qr/{id} — respaldo por si un webhook no llega.
export async function getCodiQrTransactions(id) {
  if (isMock()) return { items: [] };
  return request('GET', `/transaction/codi/qr/${encodeURIComponent(id)}`);
}
