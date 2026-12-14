import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

let db;

export function getDb() {
  if (db) return db;
  if (config.dbPath !== ':memory:') fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  db = new DatabaseSync(config.dbPath);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  migrate(db);
  return db;
}

// Solo para pruebas: abre una BD nueva en memoria.
export function resetDb() {
  db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  migrate(db);
  return db;
}

// Respaldo consistente en caliente (VACUUM INTO).
export function backup(dest) {
  getDb().exec(`VACUUM INTO '${String(dest).replace(/'/g, "''")}'`);
}

function migrate(d) {
  d.exec(`
    CREATE TABLE IF NOT EXISTS merchants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      clabe_enc TEXT NOT NULL,          -- CLABE cifrada (AES-256-GCM)
      clabe_last4 TEXT NOT NULL,
      entity TEXT NOT NULL DEFAULT 'PERSON',
      tax_id TEXT,
      bank_account_id TEXT,
      codi_status TEXT NOT NULL DEFAULT 'PENDING',
      chat_id TEXT,                     -- canal + id: 'wa:5215512345678' o 'tg:123456'
      api_key_hash TEXT,                -- API para desarrolladores del comercio (solo hash)
      api_key_prefix TEXT,
      webhook_url TEXT,                 -- webhook saliente del comercio
      webhook_secret_enc TEXT,
      verified INTEGER NOT NULL DEFAULT 0,
      suspended INTEGER NOT NULL DEFAULT 0,
      is_open INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      merchant_id INTEGER NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      price REAL NOT NULL CHECK (price > 0),
      description TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- kind: ORDER (pedido con productos), CHARGE (cobro rápido con monto), STATIC (QR de mostrador, monto abierto, reutilizable)
    -- status: PENDING, PARTIAL, PAID, EXPIRED, FAILED   ·   fulfillment: NEW, PREPARING, READY, DELIVERED
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      merchant_id INTEGER NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
      kind TEXT NOT NULL DEFAULT 'ORDER',
      items_json TEXT NOT NULL DEFAULT '[]',
      total REAL NOT NULL,
      amount_paid REAL NOT NULL DEFAULT 0,
      concept TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'web',
      method TEXT NOT NULL DEFAULT 'QR',
      status TEXT NOT NULL DEFAULT 'PENDING',
      fulfillment TEXT NOT NULL DEFAULT 'NEW',
      customer_chat_id TEXT,
      customer_phone_enc TEXT,
      customer_phone_last4 TEXT,
      customer_key TEXT,               -- HMAC de chat/teléfono/IP para límites sin guardar el dato en claro
      reference TEXT,                  -- referencia externa del comercio (API)
      buyer_token_hash TEXT,           -- dispositivo del comprador (cookie); solo él ve el código de entrega
      delivery_pin TEXT,               -- se genera al confirmarse el pago
      pin_attempts INTEGER NOT NULL DEFAULT 0,
      delivered_at TEXT,
      delivered_by TEXT,               -- PIN (vendedor capturó el código) | BUYER (comprador confirmó)
      dispute_status TEXT,             -- OPEN | RESOLVED
      dispute_reason TEXT,
      dispute_at TEXT,
      transaction_ref TEXT,            -- transactionId de Pey del pago que liquidó el cobro
      event_id INTEGER,                -- compra de boletos
      qty INTEGER NOT NULL DEFAULT 1,
      holder_name TEXT,
      link_id INTEGER,                 -- link de pago que originó el cobro
      num_ref TEXT,
      pey_id TEXT,
      qr_string TEXT,
      qr_image TEXT,
      paid_at TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_orders_pey ON orders(pey_id);
    CREATE INDEX IF NOT EXISTS idx_orders_merchant ON orders(merchant_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, expires_at);

    -- Cada transacción de Pey se registra una sola vez (un QR puede recibir varios pagos).
    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_id TEXT UNIQUE NOT NULL,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      merchant_id INTEGER NOT NULL,
      amount REAL NOT NULL,
      extra INTEGER NOT NULL DEFAULT 0,  -- pago adicional sobre un pedido ya liquidado
      date_paid TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS webhook_events (
      webhook_id TEXT PRIMARY KEY,
      type TEXT,
      payload TEXT NOT NULL,
      result TEXT,
      merchant_id INTEGER,              -- para mostrar al comercio sus eventos en vivo
      order_code TEXT,
      received_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS chat_state (
      chat_id TEXT PRIMARY KEY,
      state TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Acceso al panel: códigos de un solo uso y sesiones (se guarda el hash, nunca el valor).
    CREATE TABLE IF NOT EXISTS login_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      merchant_id INTEGER NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL,
      purpose TEXT NOT NULL,           -- OTP | MAGIC | LINK_TELEGRAM
      attempts INTEGER NOT NULL DEFAULT 0,
      used INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id_hash TEXT PRIMARY KEY,
      merchant_id INTEGER NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
      csrf TEXT NOT NULL,
      read_only INTEGER NOT NULL DEFAULT 0, -- sesiones de la demo pública del jurado
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Links de pago reutilizables (tipo Mercado Pago): cada visita genera su propio cobro CoDi.
    CREATE TABLE IF NOT EXISTS payment_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      merchant_id INTEGER NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      amount REAL NOT NULL CHECK (amount > 0),
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Eventos con boletos: la entrada se emite solo cuando Pey confirma el pago.
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      merchant_id INTEGER NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      venue TEXT,
      starts_at TEXT,
      price REAL NOT NULL CHECK (price > 0),
      capacity INTEGER NOT NULL CHECK (capacity > 0),
      door_token TEXT UNIQUE NOT NULL,  -- link secreto para el personal de la puerta
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token TEXT UNIQUE NOT NULL,       -- va dentro del QR del boleto
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      holder_name TEXT,
      seq INTEGER NOT NULL,             -- boleto 1 de N dentro de la compra
      status TEXT NOT NULL DEFAULT 'VALID', -- VALID | USED
      checked_in_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_tickets_order ON tickets(order_id);

    -- Entregas de webhooks salientes a sistemas de los comercios (con reintentos).
    CREATE TABLE IF NOT EXISTS outbound_events (
      id TEXT PRIMARY KEY,
      merchant_id INTEGER NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      payload TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      delivered INTEGER NOT NULL DEFAULT 0,
      last_status INTEGER,
      next_attempt_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      merchant_id INTEGER NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
      reporter_key TEXT NOT NULL,
      reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (merchant_id, reporter_key)
    );
  `);
  d.exec(`CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      merchant_id INTEGER,            -- sin llave foránea: la evidencia sobrevive a la baja del comercio
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      detail TEXT,
      ip_hash TEXT,
      prev_hash TEXT NOT NULL,
      hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_merchant ON audit_log(merchant_id, id);`);
  // Columnas agregadas después del MVP (idempotente en bases existentes).
  const have = new Set(d.prepare('PRAGMA table_info(orders)').all().map((c) => c.name));
  for (const [col, type] of [['balance_amount', 'REAL'], ['balance_code', 'TEXT'], ['parent_code', 'TEXT']]) {
    if (!have.has(col)) d.exec(`ALTER TABLE orders ADD COLUMN ${col} ${type}`);
  }
}
