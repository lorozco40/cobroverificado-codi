import { config, isMock } from './config.js';
import { getDb } from './db.js';
import { createApp } from './app.js';
import { aiEnabled } from './ai.js';
import { expireOrders } from './orders.js';
import { pendingActivation, refreshCodiStatus } from './merchants.js';
import { cleanupAuth } from './security.js';
import { handle, registerChannel, wireNotifications } from './engine.js';
import { createWhatsApp } from './channels/whatsapp.js';
import { createTelegram } from './channels/telegram.js';

if (config.isProduction && !config.appSecret) {
  console.error('APP_SECRET es obligatorio en producción (cifra datos personales y sesiones).');
  process.exit(1);
}
if (!isMock() && !config.pey.webhookSecret) {
  console.warn('[seguridad] PEY_WEBHOOK_SECRET vacío: los webhooks de Pey serán rechazados hasta configurarlo.');
}

getDb();
wireNotifications();

// ---------- Canales de chat ----------
let whatsapp = null;
const wa = config.whatsapp;
if (wa.token && wa.phoneNumberId) {
  if (!wa.appSecret) console.warn('[seguridad] WHATSAPP_APP_SECRET vacío: se rechazarán todos los webhooks de WhatsApp.');
  whatsapp = createWhatsApp(wa);
  registerChannel('wa', whatsapp);
}

const app = createApp({ whatsapp });
app.listen(config.port, () => {
  console.log(`CobroVerificado en ${config.baseUrl}`);
  console.log(`  Pey: ${isMock() ? 'MODO DEMO (pagos simulados)' : 'producción'} · webhook ${config.baseUrl}/webhooks/pey`);
  console.log(`  WhatsApp: ${whatsapp ? `activo · webhook ${config.baseUrl}/webhooks/whatsapp` : 'desactivado (faltan WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID)'}`);
  console.log(`  IA: ${aiEnabled() ? config.ai.provider : 'reglas (sin LLM)'}`);
});

if (config.telegram.token) {
  const tg = createTelegram({ token: config.telegram.token, onEvent: handle });
  registerChannel('tg', tg);
  tg.start([
    { command: 'start', description: 'Comenzar' }, { command: 'pedidos', description: 'Pedidos por entregar' },
    { command: 'cobrar', description: 'QR de cobro: /cobrar 150 concepto' }, { command: 'liga', description: 'Link de pago: /liga 350 concepto' },
    { command: 'qr', description: 'QR de mostrador' }, { command: 'ventas', description: 'Resumen de ventas' },
    { command: 'panel', description: 'Link de acceso al panel web' },
  ]).then((u) => { if (!config.telegram.botUsername) config.telegram.botUsername = u; console.log(`  Telegram: @${u}`); })
    .catch((e) => console.error('[telegram] no arrancó:', e.message));
}

// ---------- Tareas en segundo plano ----------
const every = (ms, fn) => setInterval(() => Promise.resolve().then(fn).catch((e) => console.error('[job]', e.message)), ms).unref();
every(60_000, () => expireOrders());
every(30 * 60_000, async () => { for (const m of pendingActivation()) await refreshCodiStatus(m); });
every(60 * 60_000, () => cleanupAuth());
