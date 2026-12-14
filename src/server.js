import { config, isMock } from './config.js';
import { getDb } from './db.js';
import { createApp } from './app.js';
import { startBot } from './bot.js';
import { aiEnabled } from './ai.js';
import { expireOrders } from './orders.js';
import { pendingActivation, refreshCodiStatus } from './merchants.js';
import { cleanupAuth } from './security.js';

if (config.isProduction && !config.appSecret) {
  console.error('APP_SECRET es obligatorio en producción (cifra datos personales y sesiones).');
  process.exit(1);
}
if (!isMock() && !config.pey.webhookSecret) {
  console.warn('[seguridad] PEY_WEBHOOK_SECRET vacío: los webhooks serán rechazados hasta configurarlo.');
}

getDb();
const app = createApp();

app.listen(config.port, () => {
  console.log(`CobraYa en ${config.baseUrl}`);
  console.log(`  Pey: ${isMock() ? 'MODO DEMO (pagos simulados)' : 'producción'}`);
  console.log(`  IA: ${aiEnabled() ? config.ai.provider : 'reglas (sin LLM)'}`);
  console.log(`  Webhook: ${config.baseUrl}/webhooks/pey`);
});

startBot().catch((e) => console.error('[bot] no arrancó:', e.message));

// ---------- Tareas en segundo plano ----------
const every = (ms, fn) => setInterval(() => Promise.resolve().then(fn).catch((e) => console.error('[job]', e.message)), ms).unref();
every(60_000, () => expireOrders());                       // vence cobros sin pagar
every(30 * 60_000, async () => {                           // revisa activaciones de CoDi pendientes
  for (const m of pendingActivation()) await refreshCodiStatus(m);
});
every(60 * 60_000, () => cleanupAuth());                   // limpia sesiones y códigos vencidos
