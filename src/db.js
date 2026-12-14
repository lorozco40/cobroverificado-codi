import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

let db;

export function getDb() {
  if (db) return db;
  if (config.dbPath !== ':memory:') fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  db = new DatabaseSync(config.dbPath);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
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

function migrate(d) {
  d.exec(`
    CREATE TABLE IF NOT EXISTS merchants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      clabe TEXT NOT NULL,
      entity TEXT NOT NULL DEFAULT 'PERSON',
      tax_id TEXT,
      bank_account_id TEXT,
      codi_status TEXT NOT NULL DEFAULT 'PENDING',
      telegram_chat_id TEXT,
      panel_token TEXT UNIQUE NOT NULL,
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

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      merchant_id INTEGER NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
      items_json TEXT NOT NULL DEFAULT '[]',
      total REAL NOT NULL,
      concept TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'web',
      method TEXT NOT NULL DEFAULT 'QR',
      status TEXT NOT NULL DEFAULT 'PENDING',
      customer_chat_id TEXT,
      customer_phone TEXT,
      num_ref TEXT,
      pey_id TEXT,
      qr_string TEXT,
      qr_image TEXT,
      transaction_id TEXT,
      paid_at TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_orders_pey ON orders(pey_id);
    CREATE INDEX IF NOT EXISTS idx_orders_merchant ON orders(merchant_id, created_at);

    CREATE TABLE IF NOT EXISTS webhook_events (
      webhook_id TEXT PRIMARY KEY,
      type TEXT,
      payload TEXT NOT NULL,
      result TEXT,
      received_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS chat_state (
      chat_id TEXT PRIMARY KEY,
      state TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}
