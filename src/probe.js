// Prueba real contra la API de Pey (producción; Pey aún no tiene sandbox).
// Valida autenticación, formato de respuestas y conciliación con un cobro de $0.01, como recomienda su documentación.
//
//   PEY_API_KEY=... npm run pey:probe                 → crea un QR de $0.01 y lo guarda en data/probe-qr.png
//   PEY_API_KEY=... npm run pey:probe -- --registrar  → además registra la CLABE de prueba de Pey (se activa al instante)
//   PEY_API_KEY=... npm run pey:probe -- --cuenta <id>→ usa una cuenta registrada (bankAccountId)
//
// Escanea el QR con tu app bancaria y paga $0.01: el script consulta las transacciones cada 10 s durante 3 min.
// Revisa también en portal.pey.mx → Desarrollador → engrane → "Webhook Logs" el payload real que mandó Pey.
import fs from 'node:fs';
import QRCode from 'qrcode';
import { config } from './config.js';
import { request } from './pey.js';

const args = process.argv.slice(2);
const show = (title, data) => console.log(`\n=== ${title} ===\n${JSON.stringify(data, (k, v) => (k === 'qrImage' && v ? `<${String(v).length} caracteres base64>` : v), 2)}`);

if (!config.pey.apiKey) {
  console.error('Falta PEY_API_KEY en .env (portal.pey.mx → Desarrollador → Crear API Key).');
  process.exit(1);
}

try {
  let bankAccountId = args.includes('--cuenta') ? args[args.indexOf('--cuenta') + 1] : undefined;
  if (args.includes('--registrar')) {
    const acc = await request('POST', '/bank-account', { alias: 'Prueba CobraYa', name: 'Prueba CobraYa', clabe: config.pey.testClabe, entity: 'PERSON' });
    show('POST /bank-account', acc);
    bankAccountId = acc.id;
  }
  if (bankAccountId) show('GET /bank-account/{id}', await request('GET', `/bank-account/${bankAccountId}`));

  const body = { amount: 0.01, concept: 'Prueba CobraYa', expiration: 600, numRef: '1', generateImage: true, metadata: { orderCode: 'probe', origen: 'pey-probe' } };
  if (bankAccountId) body.bankAccountId = bankAccountId;
  const qr = await request('POST', '/codi/qr', body);
  show('POST /codi/qr', qr);
  console.log('\nCampos recibidos:', Object.keys(qr).join(', '));

  fs.mkdirSync('./data', { recursive: true });
  if (qr.qrImage) fs.writeFileSync('./data/probe-qr.png', Buffer.from(String(qr.qrImage).replace(/^data:image\/\w+;base64,/, ''), 'base64'));
  else await QRCode.toFile('./data/probe-qr.png', qr.qrString || 'sin-qr', { width: 480 });
  console.log('\nQR guardado en data/probe-qr.png → escanéalo y paga $0.01 desde tu app bancaria.');

  for (let i = 0; i < 18; i++) {
    await new Promise((r) => setTimeout(r, 10_000));
    const tx = await request('GET', `/transaction/codi/qr/${qr.id}`);
    const list = tx?.items || tx?.transactions || tx?.data || (Array.isArray(tx) ? tx : []);
    process.stdout.write(`\r[${(i + 1) * 10}s] transacciones: ${list.length}   `);
    if (list.length) { show('GET /transaction/codi/qr/{id}', tx); break; }
  }
  console.log('\nListo. Compara estos campos con los supuestos de docs/ARQUITECTURA.md.');
} catch (e) {
  show(`ERROR ${e.status || ''}`, e.body || e.message);
  process.exit(1);
}
