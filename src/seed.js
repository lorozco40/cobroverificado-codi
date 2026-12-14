// Crea un comercio de ejemplo para la demo (usa la CLABE de prueba de Pey) y te da un link de acceso a su panel.
import { config } from './config.js';
import { getDb } from './db.js';
import { createMerchant, addProducts, getMerchantBySlug, setVerified } from './merchants.js';
import { parseCatalog } from './ai.js';
import { createLoginCode } from './security.js';

getDb();
let m = getMerchantBySlug('tacos-don-luis');
if (!m) {
  m = await createMerchant({ name: 'Tacos Don Luis', ownerName: 'Luis Orozco', clabe: config.pey.testClabe, entity: 'PERSON' });
  addProducts(m.id, await parseCatalog({ text: 'Tacos de pastor a $25\nGringa $60\nQuesadilla 35\nAgua de horchata $20\nCoca cola 25' }));
  setVerified(m.id, true);
}
console.log(`Tienda: ${config.baseUrl}/t/${m.slug}`);
console.log(`Panel (link de un solo uso, 10 min): ${config.baseUrl}/entrar/m/${createLoginCode(m.id, 'MAGIC')}`);
