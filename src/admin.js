// Tareas de administración: npm run admin -- <comando> [tienda]
//   verificar <slug>     marca la tienda como verificada (quita límites de tienda nueva)
//   desverificar <slug>
//   reactivar <slug>     quita la suspensión por reportes
//   reportes             lista tiendas con reportes
//   respaldo [archivo]   copia consistente de la base de datos
import { getDb, backup } from './db.js';
import { getMerchantBySlug, setVerified } from './merchants.js';

const [cmd, arg] = process.argv.slice(2);
const db = getDb();
const need = () => {
  const m = getMerchantBySlug(arg);
  if (!m) { console.error(`No existe la tienda "${arg}"`); process.exit(1); }
  return m;
};

switch (cmd) {
  case 'verificar': setVerified(need().id, true); console.log('Verificada'); break;
  case 'desverificar': setVerified(need().id, false); console.log('Ya no está verificada'); break;
  case 'reactivar': db.prepare('UPDATE merchants SET suspended = 0 WHERE id = ?').run(need().id); console.log('Reactivada'); break;
  case 'reportes':
    console.table(db.prepare(`SELECT m.slug, m.name, m.verified, m.suspended, COUNT(r.id) reportes FROM merchants m
      JOIN reports r ON r.merchant_id = m.id GROUP BY m.id ORDER BY reportes DESC`).all());
    break;
  case 'respaldo': {
    const file = arg || `./data/respaldo-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.db`;
    backup(file); console.log(`Respaldo en ${file}`); break;
  }
  default:
    console.log('Comandos: verificar <slug> | desverificar <slug> | reactivar <slug> | reportes | respaldo [archivo]');
}
