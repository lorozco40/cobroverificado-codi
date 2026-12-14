// Crea un comercio de ejemplo para la demo (usa la CLABE de prueba de Pey).
import { config } from './config.js';
import { getDb } from './db.js';
import { createMerchant, addProducts, getMerchantBySlug } from './merchants.js';
import { parseCatalog } from './ai.js';

getDb();
let m = getMerchantBySlug('tacos-don-luis');
if (!m) {
  m = await createMerchant({ name: 'Tacos Don Luis', ownerName: 'Luis Orozco', clabe: config.pey.testClabe, entity: 'PERSON' });
  addProducts(m.id, await parseCatalog({ text: 'Tacos de pastor a $25\nGringa $60\nQuesadilla 35\nAgua de horchata $20\nCoca cola 25' }));
}
console.log(`Tienda: ${config.baseUrl}/t/${m.slug}`);
console.log(`Panel:  ${config.baseUrl}/panel/${m.panel_token}`);
