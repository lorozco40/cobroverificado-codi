// Crea la tienda demo y te da un link de acceso a su panel.
//   npm run seed                              → modo demo o CLABE de prueba de Pey
//   npm run seed -- --cuenta-de-la-llave      → sin registrar CLABE: los pagos llegan a la cuenta vinculada a tu API key
//                                               en el portal de Pey (ideal para el video con pagos reales de $1)
import { config } from './config.js';
import { getDb } from './db.js';
import { createMerchant, addProducts, getMerchantBySlug, setVerified } from './merchants.js';
import { createLink, listLinks } from './paymentLinks.js';
import { createEvent, listEvents } from './tickets.js';
import { parseCatalog } from './ai.js';
import { createLoginCode } from './security.js';

getDb();
const useKeyAccount = process.argv.includes('--cuenta-de-la-llave');
const slug = config.demo.slug;
let m = getMerchantBySlug(slug);
if (!m) {
  m = await createMerchant({ name: 'Casa Don Luis', ownerName: process.env.DEMO_OWNER_NAME || 'Luis Alberto Orozco Arias', clabe: config.pey.testClabe, useKeyAccount });
  if (m.slug !== slug) getDb().prepare('UPDATE merchants SET slug = ? WHERE id = ?').run(slug, m.id);
  addProducts(m.id, await parseCatalog({ text: 'Taco de prueba $1\nTacos de pastor a $25\nGringa $60\nQuesadilla 35\nAgua de horchata $20' }));
  setVerified(m.id, true);
  m = getMerchantBySlug(slug);
}
// Si la tienda se creó en modo demo y ahora hay API key real, su cuenta "mock_" no existe en Pey:
// se deja vacía para que los cobros lleguen a la cuenta vinculada a la API key.
if (config.pey.apiKey && String(m.bank_account_id || '').startsWith('mock_')) {
  getDb().prepare("UPDATE merchants SET bank_account_id = NULL, codi_status = 'ACTIVE' WHERE bank_account_id LIKE 'mock_%'").run();
  m = getMerchantBySlug(slug);
  console.log('Cuenta simulada reemplazada por la cuenta vinculada a la API key.');
}
// El beneficiario que ve el comprador debe ser el titular real de la cuenta que recibe el dinero (regla 7.3).
if (process.env.DEMO_OWNER_NAME && m.owner_name !== process.env.DEMO_OWNER_NAME) {
  getDb().prepare('UPDATE merchants SET owner_name = ? WHERE id = ?').run(process.env.DEMO_OWNER_NAME, m.id);
  m = getMerchantBySlug(slug);
  console.log('Beneficiario de la tienda demo:', m.owner_name);
}
if (!listLinks(m.id).length) createLink(m.id, { title: 'Anticipo de reserva (prueba)', amount: 1 });
if (!listEvents(m.id).length) createEvent(m.id, { title: 'Posada Tech CDMX', venue: 'Roma Norte, CDMX', startsAt: '2026-12-19T19:00:00-06:00', price: 1, capacity: 50 });
const ev = listEvents(m.id)[0];
console.log(`Evento: ${config.baseUrl}/e/${ev.code}  ·  Puerta: ${config.baseUrl}/puerta/${ev.door_token}`);
console.log(`Tienda: ${config.baseUrl}/t/${m.slug}`);
console.log(`Demo del jurado: ${config.baseUrl}/demo  (requiere DEMO_PUBLIC=1)`);
console.log(`Cobros a: ${m.bank_account_id ? `cuenta registrada ${m.bank_account_id}` : 'cuenta vinculada a la API key (o simulada en modo demo)'}`);
console.log(`Panel (link de un solo uso, 10 min): ${config.baseUrl}/entrar/m/${createLoginCode(m.id, 'MAGIC')}`);
