import 'dotenv/config';

const env = process.env;

export const config = {
  port: Number(env.PORT || 3000),
  baseUrl: (env.BASE_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/$/, ''),
  dbPath: env.DB_PATH || './data/cobroverificado.db',
  // Llave para cifrar datos personales y firmar sesiones. Obligatoria en producción.
  appSecret: env.APP_SECRET || '',
  isProduction: env.NODE_ENV === 'production',
  trustProxy: env.TRUST_PROXY === '1',

  // Demo pública para el jurado: /demo abre la tienda demo y su panel en solo lectura.
  // DEMO_SIMULATION=1 permite "simular el webhook de pago" SOLO para la tienda demo (aunque Pey esté en modo real).
  demo: {
    enabled: env.DEMO_PUBLIC === '1',
    slug: env.DEMO_STORE_SLUG || 'casa-don-luis',
    simulation: env.DEMO_SIMULATION === '1',
  },

  limits: {
    // Comercios no verificados: tope por cobro y por día (mitiga tiendas fraudulentas).
    unverifiedMaxOrder: Number(env.UNVERIFIED_MAX_ORDER || 5000),
    unverifiedMaxDaily: Number(env.UNVERIFIED_MAX_DAILY || 20000),
    maxPendingPerCustomer: Number(env.MAX_PENDING_PER_CUSTOMER || 3),
    reportsToSuspend: Number(env.REPORTS_TO_SUSPEND || 3),
  },

  pey: {
    apiKey: env.PEY_API_KEY || '',
    baseUrl: env.PEY_BASE_URL || 'https://api.pey.mx',
    webhookSecret: env.PEY_WEBHOOK_SECRET || '',
    // CLABE de prueba documentada por Pey: se activa al instante (los pagos no se devuelven).
    testClabe: '012180015826225713',
    // Vigencia corta: un QR CoDi se puede pagar varias veces mientras no expire.
    qrExpirationSeconds: Math.max(360, Number(env.QR_EXPIRATION_SECONDS || 600)),
  },

  // WhatsApp Cloud API (Meta). Canal principal en México.
  whatsapp: {
    token: env.WHATSAPP_TOKEN || '',
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID || '',
    appSecret: env.WHATSAPP_APP_SECRET || '',
    verifyToken: env.WHATSAPP_VERIFY_TOKEN || '',
    // Número público del bot en formato internacional sin "+", para links wa.me (ej. 5215512345678)
    number: (env.WHATSAPP_NUMBER || '').replace(/\D/g, ''),
    apiVersion: env.WHATSAPP_API_VERSION || 'v21.0',
    // Plantillas aprobadas por Meta para escribir fuera de la ventana de 24 h (opcionales)
    templateSale: env.WHATSAPP_TEMPLATE_SALE || '',
    templateOtp: env.WHATSAPP_TEMPLATE_OTP || '',
    templateLang: env.WHATSAPP_TEMPLATE_LANG || 'es_MX',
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
