import 'dotenv/config';

const env = process.env;

export const config = {
  port: Number(env.PORT || 3000),
  baseUrl: (env.BASE_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/$/, ''),
  dbPath: env.DB_PATH || './data/cobraya.db',

  pey: {
    apiKey: env.PEY_API_KEY || '',
    baseUrl: env.PEY_BASE_URL || 'https://api.pey.mx',
    webhookSecret: env.PEY_WEBHOOK_SECRET || '',
    // CLABE de prueba documentada por Pey: se activa al instante (los pagos no se devuelven).
    testClabe: '012180015826225713',
    qrExpirationSeconds: Number(env.QR_EXPIRATION_SECONDS || 1800),
  },

  telegram: {
    token: env.TELEGRAM_BOT_TOKEN || '',
    botUsername: env.TELEGRAM_BOT_USERNAME || '',
  },

  ai: {
    provider: env.AI_PROVIDER || (env.ANTHROPIC_API_KEY ? 'anthropic' : env.OPENAI_API_KEY ? 'openai' : 'none'),
    anthropicKey: env.ANTHROPIC_API_KEY || '',
    openaiKey: env.OPENAI_API_KEY || '',
    openaiBaseUrl: (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
    model: env.AI_MODEL || '',
  },
};

// Sin API key de Pey corremos en modo demo: QR simulados y botón "Simular pago".
export const isMock = () => !config.pey.apiKey;
