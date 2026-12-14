import { config, isMock } from './config.js';
import { getDb } from './db.js';
import { createApp } from './app.js';
import { startBot } from './bot.js';
import { aiEnabled } from './ai.js';

getDb();
const app = createApp();

app.listen(config.port, () => {
  console.log(`CobraYa en ${config.baseUrl}`);
  console.log(`  Pey: ${isMock() ? 'MODO DEMO (pagos simulados)' : 'producción'}`);
  console.log(`  IA: ${aiEnabled() ? config.ai.provider : 'reglas (sin LLM)'}`);
  console.log(`  Webhook: ${config.baseUrl}/webhooks/pey`);
});

startBot().catch((e) => console.error('[bot] no arrancó:', e.message));
