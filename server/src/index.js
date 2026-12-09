import { resolve } from 'path';
import http from 'http';
import https from 'https';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
import cron from 'node-cron';
import staffRoutes from './routes/staff.js';
import menuRoutes from './routes/menu.js';
import ordersRoutes from './routes/orders.js';
import inventoryRoutes from './routes/inventory.js';
import recipesRouter from './routes/recipes.js';
import clockRouter from './routes/clock.js';
import adminRouter from './routes/admin.js';
import payrollRouter from './routes/payroll.js';
import staffSchedulesRouter from './routes/staffSchedules.js';
import supplierInvoiceRoutes from './routes/supplierInvoices.js';
import companySettingsRoutes from './routes/companySettings.js';
import uploadRouter from './routes/upload.js';
import auditRoutes from './routes/audit.js';
import customersRoutes from './routes/customers.js';
import locationsRoutes from './routes/locations.js';
import transfersRoutes from './routes/transfers.js';
import loyaltyRouter from './routes/loyalty.js';
import webhooksRouter from './routes/webhooks.js';
import integrationsRouter from './routes/integrations.js';
import accountingRouter from './routes/accounting.js';
import adminEmailsRouter from './routes/adminEmails.js';
import insightsRouter from './routes/insights.js';
import { googleSheetsClientInit } from './services/googleSheets.js';
import { authMiddleware, adminMiddleware } from './middleware/auth.js';
import { locationScope, scopedLocationCondition } from './middleware/location.js';
import rateLimit from 'express-rate-limit';

const DEFAULT_PRINT_SERVER = null; // must be configured via env or settings

dotenv.config({ path: resolve(process.cwd(), 'server', '.env') });
if (!process.env.JWT_SECRET) dotenv.config(); // fallback to cwd

// Security hardening: ensure JWT secret is set
if (!process.env.JWT_SECRET) {
  console.error('FATAL: JWT_SECRET is not set. Refusing to start with insecure defaults.');
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 3001;

// 3: Restrict CORS origins via env var — MUST be set in production
const rawCors = process.env.CORS_ORIGINS || '';
if (!rawCors) {
  console.warn('WARNING: CORS_ORIGINS not set — defaulting to same-origin only. Set CORS_ORIGINS=https://yourdomain.com in production!');
}
const corsOrigins = rawCors ? rawCors.split(',').map(s => s.trim()).filter(Boolean) : [];
app.use(cors((req, callback) => {
  const origin = req.header('Origin');
  // Allow no-origin requests (curl, Postman, mobile apps)
  if (!origin) return callback(null, { origin: true, credentials: true });
  // If CORS_ORIGINS is explicitly configured, enforce it
  if (corsOrigins.length > 0) {
    // Support wildcard patterns like http://192.168.* or https://*.domain.com
    const allowed = corsOrigins.some(allowed => {
      if (allowed === origin) return true;
      // Convert wildcard pattern to regex: http://*.example.com → /^http:\/\/[^/]+\.example\.com$/
      if (allowed.includes('*')) {
        const escaped = allowed.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]+');
        return new RegExp(`^${escaped}$`).test(origin);
      }
      return false;
    });
    if (allowed) return callback(null, { origin: true, credentials: true });
    return callback(new Error(`CORS not allowed — origin: ${origin}, allowed: ${corsOrigins.join(', ')}`));
  }
  // Only allow dev wildcard when CORS_ORIGINS is NOT set AND not in production
  if (process.env.NODE_ENV !== 'production') return callback(null, { origin: true, credentials: true });
  // Production with no CORS_ORIGINS set — deny by default
  callback(new Error('CORS not allowed — set CORS_ORIGINS in production'));
}));

// 6: Rate limiting for login and general API
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // 10 attempts per IP per window
  message: { error: 'Too many login attempts. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});
// Marketing email sends (campaign/test) — staff-triggered, keep it tight
const emailSendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10, // 10 sends per IP per hour
  message: { error: 'Too many email sends. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});
const apiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 100, // 100 requests per minute per IP
  standardHeaders: true,
  legacyHeaders: false,
});
// NOTE: express.json is registered AFTER the DB pool (below) so the webhook
// router can capture the raw body for HMAC signature verification first.


// Apply login-specific limiter early (before login route handling)
app.use('/api/staff/login', loginLimiter);
app.use('/api/customers/login', loginLimiter);
app.use('/api/customers/register', loginLimiter);
app.use('/api/admin/emails/send', emailSendLimiter);
// Apply a general API rate limiter for all /api/ routes
app.use('/api/', apiLimiter);

// DB pool (single pool for app) — force Asia/Taipei timezone for all queries
// dateStrings: true → returns raw DATETIME strings from MySQL (e.g. '2024-09-12 11:06:00')
// timezone: '+08:00' → sets MySQL session timezone so CURRENT_TIMESTAMP and date comparisons use Manila time
// Frontend parseServerDatetime() handles the timezone conversion explicitly.
const pool = mysql.createPool({
  uri: process.env.DATABASE_URL,
  dateStrings: true,
});
app.locals.pool = pool;

// Force MySQL session timezone to Asia/Manila (UTC+8) for every query.
// TIMESTAMP columns store UTC internally and convert to session timezone on read.
// With dateStrings:true, raw strings are returned as-is — so we need the session
// timezone set to +08:00 so values come back in Manila time.
//
// The pool.on('connection') approach was unreliable with mysql2/promise because the
// event handler's unhandled Promise caused silent failures. Instead, we wrap
// pool.query to acquire a connection, SET the timezone, execute the query, and
// release — guaranteeing every query runs in the +08:00 session.
async function _withTimezone(sql, params) {
  const conn = await pool.getConnection();
  try {
    await conn.query("SET time_zone = '+08:00'");
    return await conn.query(sql, params);
  } finally {
    conn.release();
  }
}

async function _withTimezoneExecute(sql, params) {
  const conn = await pool.getConnection();
  try {
    await conn.query("SET time_zone = '+08:00'");
    return await conn.execute(sql, params);
  } finally {
    conn.release();
  }
}

pool.query = _withTimezone;
pool.execute = _withTimezoneExecute;

// Webhooks: capture the raw body for HMAC verification — must run BEFORE express.json
app.use('/api/webhooks', express.raw({ type: '*/*', limit: '2mb' }));
app.use('/api/webhooks', webhooksRouter(pool, broadcastEvent));

// Global JSON body parser (registered after webhooks so raw body is preserved there)
app.use(express.json({ limit: '10mb' }));

// Surface slow API calls. A stalled handler makes the POS proxy return 504,
// the client treats it as a failed order and retries → duplicate kitchen tickets.
app.use((req, res, next) => {
  const startedAt = Date.now();
  res.on('finish', () => {
    const ms = Date.now() - startedAt;
    if (ms >= 2000) console.warn(`[slow] ${req.method} ${req.originalUrl} ${ms}ms → ${res.statusCode}`);
  });
  next();
});

// Print server URL resolver: env var › DB company_settings
function normalizePrintServerUrl(url) {
  if (!url) return null;
  // Auto-prepend http:// if no protocol given (handles bare host:port input)
  if (!/^https?:\/\//i.test(url)) url = 'http://' + url;
  return url;
}

async function resolvePrintServer() {
  const fromEnv = process.env.PRINT_SERVER_URL;
  if (fromEnv) {
    console.log(`[print-proxy] Using PRINT_SERVER_URL env: ${fromEnv}`);
    return normalizePrintServerUrl(fromEnv);
  }
  try {
    const [settings] = await pool.execute(
      `SELECT setting_value FROM company_settings WHERE setting_key = 'print_server_url'`
    );
    if (settings.length > 0 && settings[0].setting_value) {
      console.log(`[print-proxy] Using DB company_settings: ${settings[0].setting_value}`);
      return normalizePrintServerUrl(settings[0].setting_value);
    }
    console.warn('[print-proxy] No print_server_url found in DB company_settings');
  } catch (err) {
    console.warn(`[print-proxy] DB lookup failed (table may not exist): ${err.message}`);
  }
  console.warn('[print-proxy] No print server URL configured. Set PRINT_SERVER_URL env var or configure in Admin Settings.');
  return null;
}

const MENU_SEED = [
  ['m1','Smoked Sea Salt Mocha','Signature Brews',6.75,'SIGNATURE','Single-origin dark chocolate, espresso, steamed oat milk, topped with house-smoked Maldon sea salt.','☕',1],
  ['m2','Velvet Matcha Latte','Signature Brews',6.25,'SIGNATURE','Ceremonial grade Uji matcha whisked with Madagascar vanilla bean and creamy macadamia milk.','🍵',1],
  ['m3','Honey Lavender Cortado','Signature Brews',5.50,'SIGNATURE','Local wildflower honey, dried culinary lavender, and a double shot of our house Heritage roast.','🌼',0],
  ['m4','Cold Brew Reserve','Signature Brews',5.75,'HAND-POURED','24-hour slow steeped concentrate. Served over a single clear ice sphere.','🧊',0],
  ['m5','Heritage Double Espresso','Espresso',4.00,'CLASSIC','Two shots of our house Heritage blend. Clean, balanced, with a honey-toned finish.','☕',0],
  ['m6','Flat White','Espresso',4.75,'CLASSIC','Velvety micro-foam poured over a ristretto double shot.','☕',0],
  ['m7','Spiced Americano','Espresso',4.25,'SEASONAL','Cardamom and Ceylon cinnamon infused hot water, finished with a Heritage espresso shot.','🫖',0],
  ['m8','Macchiato Lungo','Espresso',4.50,'CLASSIC','Long pull espresso with a delicate cloud of steamed milk.','☕',0],
  ['m9','Kouign-Amann','Pastries',4.25,'BAKED DAILY','Buttery, caramelized Breton pastry. Crisp outside, tender within.','🥐',1],
  ['m10','Cardamom Knot','Pastries',3.75,'BAKED DAILY','Soft brioche twisted with house-ground cardamom sugar.','🍞',0],
  ['m11','Almond Financier','Pastries',3.50,'BAKED DAILY','Brown butter almond cake with flaked Marcona almonds on top.','🧁',0],
  ['m12','Seasonal Tart','Pastries',5.00,'SEASONAL','Chefs daily selection using locally sourced seasonal produce.','🥧',0],
  ['m13','Hibiscus Fizz','Cold Drinks',5.25,'HOUSE-MADE','Dried hibiscus flowers steeped overnight with citrus zest, topped with sparkling water.','🌺',0],
  ['m14','Cascara Lemonade','Cold Drinks',5.50,'RARE','Coffee cherry husks brewed into sweet tea blended with fresh Meyer lemon.','🍋',0],
  ['m15','Oat Horchata Cold Brew','Cold Drinks',6.00,'SIGNATURE','House oat horchata swirled through our cold brew concentrate.','🥤',1],
  ['m16','Still Water','Cold Drinks',1.50,'','Filtered still water.','💧',0],
];

async function initDb() {
  try {
    await pool.query('SELECT 1');
    console.log('DB connected');

    // Ensure required tables exist
    await pool.query(`
      CREATE TABLE IF NOT EXISTS z_reports (
        id INT AUTO_INCREMENT PRIMARY KEY,
        staff_id INT,
        report_date DATE NOT NULL,
        period_start DATETIME NOT NULL,
        period_end DATETIME NOT NULL,
        total_sales DECIMAL(12,2) DEFAULT 0,
        total_orders INT DEFAULT 0,
        total_cash DECIMAL(12,2) DEFAULT 0,
        total_card DECIMAL(12,2) DEFAULT 0,
        total_ewallet DECIMAL(12,2) DEFAULT 0,
        total_refunds DECIMAL(12,2) DEFAULT 0,
        total_voids INT DEFAULT 0,
        total_cogs DECIMAL(12,2) DEFAULT 0,
        gross_profit DECIMAL(12,2) DEFAULT 0,
        printed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('z_reports table ready');

    await pool.query(`
      CREATE TABLE IF NOT EXISTS cash_drawer (
        id INT AUTO_INCREMENT PRIMARY KEY,
        shift_date DATE NOT NULL,
        status ENUM('open','closed') DEFAULT 'open',
        opening_float DECIMAL(10,2) DEFAULT 0,
        cash_sales DECIMAL(10,2) DEFAULT 0,
        cash_payouts DECIMAL(10,2) DEFAULT 0,
        closing_amount DECIMAL(10,2) DEFAULT 0,
        expected_amount DECIMAL(10,2) DEFAULT 0,
        variance DECIMAL(10,2) DEFAULT 0,
        notes TEXT,
        closed_at DATETIME DEFAULT NULL,
        printed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    // Add missing columns to existing cash_drawer table (one by one for MySQL 5.x compatibility)
    const addCol = (col, def) => pool.query(`ALTER TABLE cash_drawer ADD COLUMN ${col} ${def}`).catch(() => {});
    await addCol('status', "ENUM('open','closed') DEFAULT 'open'");
    await addCol('cash_payouts', 'DECIMAL(10,2) DEFAULT 0');
    await addCol('closed_at', 'DATETIME DEFAULT NULL');
    console.log('cash_drawer table ready');

    // Cash drawer transaction log
    await pool.query(`
      CREATE TABLE IF NOT EXISTS cash_drawer_transactions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        drawer_id INT NOT NULL,
        transaction_type ENUM('cash_in', 'cash_out', 'sale', 'payout') NOT NULL,
        amount DECIMAL(10,2) NOT NULL,
        balance_before DECIMAL(10,2) DEFAULT 0,
        balance_after DECIMAL(10,2) DEFAULT 0,
        reason VARCHAR(256) DEFAULT NULL,
        staff_name VARCHAR(128) DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (drawer_id) REFERENCES cash_drawer(id) ON DELETE CASCADE,
        INDEX idx_drawer (drawer_id),
        INDEX idx_created (created_at)
      )
    `);
    console.log('cash_drawer_transactions table ready');

await pool.query(`
      CREATE TABLE IF NOT EXISTS company_settings (
        id INT AUTO_INCREMENT PRIMARY KEY,
        setting_key VARCHAR(128) UNIQUE NOT NULL,
        setting_value MEDIUMTEXT,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);
    // Ensure setting_value is MEDIUMTEXT (not just TEXT) for large base64 logos
    await pool.query(`ALTER TABLE company_settings MODIFY setting_value MEDIUMTEXT`).catch(() => {});
    console.log('company_settings table ready');

    // KDS late-timer: track when an order actually started preparing (issue #1)
    await pool.query(`ALTER TABLE orders ADD COLUMN preparing_at TIMESTAMP NULL AFTER completed_at`).catch(() => {});

    // Add rfid_alt column for tablet RFID reader compatibility (reversed byte order)
    await pool.query(`ALTER TABLE staff ADD COLUMN rfid_alt VARCHAR(64) DEFAULT NULL AFTER rfid`).catch(() => {});

    // Inventory movement audit log
    await pool.query(`
      CREATE TABLE IF NOT EXISTS inventory_movements (
        id INT AUTO_INCREMENT PRIMARY KEY,
        inventory_item_id VARCHAR(32) NOT NULL,
        movement_type ENUM('sale', 'restock', 'adjustment', 'void') NOT NULL,
        quantity DECIMAL(10,2) NOT NULL,
        stock_before DECIMAL(10,2) NOT NULL,
        stock_after DECIMAL(10,2) NOT NULL,
        reference_type VARCHAR(32) DEFAULT NULL,
        reference_id VARCHAR(64) DEFAULT NULL,
        notes VARCHAR(256) DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_item (inventory_item_id),
        INDEX idx_type (movement_type),
        INDEX idx_created (created_at),
        INDEX idx_reference (reference_type, reference_id)
      )
    `);
    console.log('inventory_movements table ready');

    // Audit log for admin actions
    await pool.query(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        staff_id VARCHAR(32) DEFAULT NULL,
        staff_name VARCHAR(128) DEFAULT NULL,
        action VARCHAR(64) NOT NULL,
        entity_type VARCHAR(32) DEFAULT NULL,
        entity_id VARCHAR(64) DEFAULT NULL,
        details JSON DEFAULT NULL,
        ip_address VARCHAR(45) DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_action (action),
        INDEX idx_entity (entity_type, entity_id),
        INDEX idx_staff (staff_id),
        INDEX idx_created (created_at)
      )
    `);
    console.log('audit_logs table ready');

    // Customer CRM — PII is encrypted at rest (services/piiCrypto.js):
    // phone/email are also hashed with HMAC for UNIQUE/lookup queries.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS customers (
        id INT AUTO_INCREMENT PRIMARY KEY,
        phone_hash VARCHAR(32) UNIQUE NOT NULL,
        phone_enc VARCHAR(255) DEFAULT NULL,
        email_hash VARCHAR(32) DEFAULT NULL,
        email_enc VARCHAR(255) DEFAULT NULL,
        name_enc VARCHAR(511) DEFAULT NULL,
        first_name_enc VARCHAR(255) DEFAULT NULL,
        last_name_enc VARCHAR(255) DEFAULT NULL,
        notes_enc TEXT DEFAULT NULL,
        total_orders INT DEFAULT 0,
        total_spent DECIMAL(12,2) DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_customers_email_hash (email_hash)
      )
    `);
    console.log('customers table ready');

    // ── Loyalty program columns ──────────────────────────────────────────
    await pool.query(`ALTER TABLE customers ADD COLUMN loyalty_points INT DEFAULT 0`).catch(() => {});
    await pool.query(`ALTER TABLE customers ADD COLUMN loyalty_tier ENUM('bronze','silver','gold','platinum') DEFAULT 'bronze'`).catch(() => {});
    await pool.query(`ALTER TABLE customers ADD COLUMN last_points_update TIMESTAMP NULL`).catch(() => {});
    await pool.query(`ALTER TABLE customers ADD COLUMN password_hash VARCHAR(256) DEFAULT NULL`).catch(() => {});
    await pool.query(`ALTER TABLE customers ADD COLUMN first_name_enc VARCHAR(255) DEFAULT NULL`).catch(() => {});
    await pool.query(`ALTER TABLE customers ADD COLUMN last_name_enc VARCHAR(255) DEFAULT NULL`).catch(() => {});
    await pool.query(`ALTER TABLE customers ADD COLUMN username VARCHAR(32) DEFAULT NULL`).catch(() => {});
    await pool.query(`ALTER TABLE customers ADD UNIQUE KEY uniq_customers_username (username)`).catch(() => {});
    console.log('customers loyalty columns ready');

    // ── Loyalty rewards catalog ──────────────────────────────────────────
    await pool.query(`
      CREATE TABLE IF NOT EXISTS loyalty_rewards (
        id INT AUTO_INCREMENT PRIMARY KEY,
        title VARCHAR(128) NOT NULL,
        description TEXT,
        points_cost INT NOT NULL,
        emoji VARCHAR(8) DEFAULT '🎁',
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('loyalty_rewards table ready');

    // Icon picker support: key of the reward's explicitly chosen icon
    // ('latte' | 'matcha' | 'coldbrew' | 'pastry'); NULL = infer from name
    await pool.query(`ALTER TABLE loyalty_rewards ADD COLUMN icon_key VARCHAR(24) DEFAULT NULL AFTER emoji`).catch(() => {});

    // ── Loyalty points log ──────────────────────────────────────────────
    await pool.query(`
      CREATE TABLE IF NOT EXISTS loyalty_points_log (
        id INT AUTO_INCREMENT PRIMARY KEY,
        customer_id INT NOT NULL,
        points INT NOT NULL,
        type ENUM('earned','redeemed','adjusted','expired') NOT NULL,
        reference_type VARCHAR(32) DEFAULT NULL,
        reference_id VARCHAR(64) DEFAULT NULL,
        notes VARCHAR(256) DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_customer (customer_id),
        INDEX idx_type (type),
        INDEX idx_created (created_at)
      )
    `);
    console.log('loyalty_points_log table ready');

    // ── Loyalty redemptions ─────────────────────────────────────────────
    await pool.query(`
      CREATE TABLE IF NOT EXISTS loyalty_redemptions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        customer_id INT NOT NULL,
        reward_id INT NOT NULL,
        points_spent INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_customer (customer_id),
        INDEX idx_reward (reward_id)
      )
    `);
    console.log('loyalty_redemptions table ready');

    // ── Loyalty missions (ZUS-style challenges) ─────────────────────────
    // metric is VARCHAR (not ENUM) so new mission kinds can ship without a
    // migration; 'orders' = complete N orders within the period.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS loyalty_missions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        title VARCHAR(128) NOT NULL,
        description TEXT,
        emoji VARCHAR(8) DEFAULT '🎯',
        icon_key VARCHAR(24) NOT NULL DEFAULT 'auto',
        metric VARCHAR(24) NOT NULL DEFAULT 'orders',
        target INT NOT NULL,
        points_reward INT NOT NULL,
        repeat_interval ENUM('daily','weekly','once') DEFAULT 'daily',
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    try {
      await pool.query(`ALTER TABLE loyalty_missions ADD COLUMN icon_key VARCHAR(24) NOT NULL DEFAULT 'auto' AFTER emoji`);
    } catch (error) {
      if (error.code !== 'ER_DUP_FIELDNAME') throw error;
    }
    console.log('loyalty_missions table ready');

    // One claim per customer per mission per period key
    // (D-2026-11-09 daily / W-2026-W46 weekly / once)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS loyalty_mission_claims (
        id INT AUTO_INCREMENT PRIMARY KEY,
        customer_id INT NOT NULL,
        mission_id INT NOT NULL,
        period_key VARCHAR(32) NOT NULL,
        points_awarded INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_mission_claim (customer_id, mission_id, period_key),
        INDEX idx_claim_customer (customer_id),
        INDEX idx_claim_mission (mission_id)
      )
    `);
    console.log('loyalty_mission_claims table ready');

    // Link orders to customers
    await pool.query(`ALTER TABLE orders ADD COLUMN customer_id INT DEFAULT NULL AFTER customer_name`).catch(() => {});

    // ── Notifications + marketing emails (issue #349) ────────────────────
    // Bridge POS customer rows ↔ Firebase auth: the server writes order
    // notifications to Firestore users/{firebase_uid}/notifications (the app
    // can only read its own subtree per firestore.rules).
    await pool.query(`ALTER TABLE customers ADD COLUMN firebase_uid VARCHAR(128) DEFAULT NULL`).catch(() => {});
    await pool.query(`ALTER TABLE customers ADD INDEX idx_customers_firebase_uid (firebase_uid)`).catch(() => {});

    // Email campaign log — one row per sent advertisement mail blast
    await pool.query(`
      CREATE TABLE IF NOT EXISTS marketing_campaigns (
        id INT AUTO_INCREMENT PRIMARY KEY,
        subject VARCHAR(200) NOT NULL,
        body TEXT NOT NULL,
        recipient_count INT NOT NULL DEFAULT 0,
        delivered_count INT NOT NULL DEFAULT 0,
        failed_count INT NOT NULL DEFAULT 0,
        status VARCHAR(16) NOT NULL DEFAULT 'sending',
        error TEXT,
        created_by INT DEFAULT NULL,
        created_by_name VARCHAR(128) DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        sent_at TIMESTAMP NULL,
        INDEX idx_campaign_created (created_at)
      )
    `);
    console.log('marketing_campaigns table ready');

    // ── Phase 2: Integrations (issue #127) ─────────────────────────────────
    // order_source: where the order originated (pos = created at the till)
    await pool.query(`ALTER TABLE orders ADD COLUMN order_source VARCHAR(16) DEFAULT 'pos' AFTER type`).catch(() => {});
    // external_order_id: platform order id for inbound delivery orders
    await pool.query(`ALTER TABLE orders ADD COLUMN external_order_id VARCHAR(64) DEFAULT NULL AFTER order_source`).catch(() => {});
    // pay_status: pending (awaiting gateway) | paid | failed | expired
    await pool.query(`ALTER TABLE orders ADD COLUMN pay_status VARCHAR(16) DEFAULT 'paid' AFTER reference_number`).catch(() => {});
    await pool.query(`ALTER TABLE orders ADD INDEX idx_orders_ext (order_source, external_order_id)`).catch(() => {});
    // Webhook idempotency: gateways retry, UNIQUE(provider, event_id) dedupes
    await pool.query(`
      CREATE TABLE IF NOT EXISTS payment_events (
        id INT AUTO_INCREMENT PRIMARY KEY,
        provider VARCHAR(32) NOT NULL,
        event_id VARCHAR(128) NOT NULL,
        event_type VARCHAR(64),
        payload MEDIUMTEXT,
        order_id VARCHAR(64),
        status VARCHAR(16) DEFAULT 'received',
        error VARCHAR(512),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_provider_event (provider, event_id),
        INDEX idx_payment_events_order (order_id)
      )
    `);
    console.log('payment_events table ready');

    await pool.query(`ALTER TABLE orders ADD FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL`).catch(() => {});

    // Add image column to menu_items
    await pool.query(`ALTER TABLE menu_items ADD COLUMN image VARCHAR(512) DEFAULT NULL AFTER emoji`).catch(() => {});

    // Add discount_json column to orders for discount persistence
    await pool.query(`ALTER TABLE orders ADD COLUMN discount_json JSON DEFAULT NULL AFTER reference_number`).catch(() => {});
    // Auto-populate rfid_alt with reversed rfid for existing staff
    await pool.query(`UPDATE staff SET rfid_alt = REVERSE(rfid) WHERE rfid IS NOT NULL AND rfid_alt IS NULL`).catch(() => {});
    console.log('staff rfid_alt column ready');

    // ── Multi-location migration ──────────────────────────────────────────
    await pool.query(`
      CREATE TABLE IF NOT EXISTS locations (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(128) NOT NULL,
        address TEXT,
        phone VARCHAR(32),
        email VARCHAR(128),
        timezone VARCHAR(64) DEFAULT 'Asia/Manila',
        is_active BOOLEAN DEFAULT TRUE,
        is_default BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `).catch(() => {});
    console.log('locations table ready');

    // Seed default location if none exist
    const [[locCount]] = await pool.query('SELECT COUNT(*) AS cnt FROM locations').catch(() => [[{ cnt: 0 }]]);
    if (locCount.cnt === 0) {
      await pool.query("INSERT INTO locations (name, address, is_default) VALUES ('Main Store', '', TRUE)").catch(() => {});
    }

    // Add location_id columns to existing tables (non-destructive)
    await pool.query(`ALTER TABLE orders ADD COLUMN location_id INT DEFAULT 1 AFTER id`).catch(() => {});
    await pool.query(`ALTER TABLE orders ADD INDEX idx_orders_location (location_id)`).catch(() => {});
    await pool.query(`ALTER TABLE inventory ADD COLUMN location_id INT DEFAULT 1 AFTER id`).catch(() => {});
    await pool.query(`ALTER TABLE inventory ADD INDEX idx_inventory_location (location_id)`).catch(() => {});
    // Pack conversion for pcs inventory items: 1 pcs = pack_quantity pack_unit
    // (e.g. Emborg 1L → 1000 ml, Doreen → 1 kg) so recipes can use ml/L/g/kg.
    await pool.query(`ALTER TABLE inventory ADD COLUMN pack_quantity DECIMAL(10,3) DEFAULT NULL`).catch(() => {});
    await pool.query(`ALTER TABLE inventory ADD COLUMN pack_unit VARCHAR(32) DEFAULT NULL`).catch(() => {});
    // Change inventory PK from single `id` to composite `(id, location_id)` for multi-location
    // First drop any FKs that reference inventory(id), then alter the PK
    const dropFkOnInventory = async (table) => {
      try {
        const [rows] = await pool.query(`
          SELECT CONSTRAINT_NAME FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_TYPE = 'FOREIGN KEY'
        `, [table]);
        for (const row of rows) {
          const [refs] = await pool.query(`
            SELECT REFERENCED_COLUMN_NAME FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ? AND REFERENCED_TABLE_NAME = 'inventory'
          `, [table, row.CONSTRAINT_NAME]);
          if (refs.length > 0 && refs[0].REFERENCED_COLUMN_NAME === 'id') {
            await pool.query(`ALTER TABLE \`${table}\` DROP FOREIGN KEY \`${row.CONSTRAINT_NAME}\``);
            console.log(`Dropped FK ${row.CONSTRAINT_NAME} on ${table}`);
          }
        }
      } catch (_) { /* table or constraint may not exist */ }
    };
    await dropFkOnInventory('recipes');
    await dropFkOnInventory('inventory_movements');
    await dropFkOnInventory('inventory_transfers');
    await pool.query(`ALTER TABLE inventory DROP PRIMARY KEY, ADD PRIMARY KEY (id, location_id)`).catch(() => {});
    await pool.query(`ALTER TABLE inventory_movements ADD COLUMN location_id INT DEFAULT 1 AFTER inventory_item_id`).catch(() => {});
    await pool.query(`ALTER TABLE inventory_movements ADD INDEX idx_movements_location (location_id)`).catch(() => {});
    await pool.query(`ALTER TABLE cash_drawer ADD COLUMN location_id INT DEFAULT 1 AFTER id`).catch(() => {});
    await pool.query(`ALTER TABLE cash_drawer ADD INDEX idx_drawer_location (location_id)`).catch(() => {});
    await pool.query(`ALTER TABLE z_reports ADD COLUMN location_id INT DEFAULT 1 AFTER id`).catch(() => {});
    await pool.query(`ALTER TABLE z_reports ADD INDEX idx_zreport_location (location_id)`).catch(() => {});
    await pool.query(`ALTER TABLE time_records ADD COLUMN location_id INT DEFAULT 1 AFTER staff_id`).catch(() => {});
    await pool.query(`ALTER TABLE time_records ADD INDEX idx_clock_location (location_id)`).catch(() => {});
    await pool.query(`ALTER TABLE staff ADD COLUMN location_id INT DEFAULT NULL AFTER schedule_id`).catch(() => {});
    await pool.query(`ALTER TABLE staff ADD INDEX idx_staff_location (location_id)`).catch(() => {});
    const [[defaultLocation]] = await pool.query(
      'SELECT id FROM locations WHERE is_default = TRUE ORDER BY id LIMIT 1'
    ).catch(() => [[{ id: 1 }]]);
    if (defaultLocation?.id) {
      await pool.query(
        'UPDATE staff SET location_id = ? WHERE location_id IS NULL AND role <> "Manager"',
        [defaultLocation.id]
      ).catch(() => {});
    }

    // Inventory transfers table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS inventory_transfers (
        id INT AUTO_INCREMENT PRIMARY KEY,
        from_location_id INT NOT NULL,
        to_location_id INT NOT NULL,
        inventory_item_id VARCHAR(32) NOT NULL,
        quantity DECIMAL(10,2) NOT NULL,
        status ENUM('pending','approved','in_transit','received','cancelled') DEFAULT 'pending',
        requested_by INT DEFAULT NULL,
        approved_by INT DEFAULT NULL,
        received_by INT DEFAULT NULL,
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        approved_at TIMESTAMP NULL,
        received_at TIMESTAMP NULL,
        FOREIGN KEY (from_location_id) REFERENCES locations(id),
        FOREIGN KEY (to_location_id) REFERENCES locations(id),
        FOREIGN KEY (requested_by) REFERENCES staff(id) ON DELETE SET NULL,
        FOREIGN KEY (approved_by) REFERENCES staff(id) ON DELETE SET NULL,
        FOREIGN KEY (received_by) REFERENCES staff(id) ON DELETE SET NULL,
        INDEX idx_transfers_from (from_location_id),
        INDEX idx_transfers_to (to_location_id),
        INDEX idx_transfers_status (status)
      )
    `).catch(() => {});
    console.log('multi-location tables ready');

    // ── Menu item sizes migration ──────────────────────────────────────────
    await pool.query(`
      CREATE TABLE IF NOT EXISTS menu_item_sizes (
        id INT AUTO_INCREMENT PRIMARY KEY,
        menu_item_id VARCHAR(64) NOT NULL,
        label VARCHAR(64) NOT NULL,
        price DECIMAL(10,2) NOT NULL,
        sort_order INT DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_sizes_menu_item (menu_item_id)
      )
    `).catch(e => console.error('[migration] menu_item_sizes create failed:', e.message));
    console.log('menu_item_sizes table ready');
    await pool.query('ALTER TABLE recipes ADD COLUMN size_id INT NOT NULL DEFAULT 0 AFTER menu_item_id').catch(() => {});
    await pool.query('ALTER TABLE recipes DROP INDEX unique_recipe').catch(() => {});
    await pool.query('ALTER TABLE recipes ADD UNIQUE KEY unique_recipe (menu_item_id, size_id, inventory_item_id)').catch(() => {});
    await pool.query('ALTER TABLE recipes ADD INDEX idx_recipe_size (menu_item_id, size_id)').catch(() => {});
    await pool.query(`ALTER TABLE order_items ADD COLUMN size VARCHAR(64) DEFAULT NULL AFTER price`).catch(() => {});
    // ── Order item name snapshot (#318) ───────────────────────────────────
    // History/receipts previously resolved item names via a live join on
    // menu_items, so deleting or re-creating a menu item erased the names
    // from every past order. Snapshot the name onto each order item at
    // creation instead (written by POST /api/orders from here on).
    await pool.query(`ALTER TABLE order_items ADD COLUMN item_name VARCHAR(160) DEFAULT NULL AFTER menu_item_id`).catch(() => {});
    await pool.query(
      `UPDATE order_items oi
       LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id
       SET oi.item_name = mi.name
       WHERE oi.item_name IS NULL AND mi.name IS NOT NULL`
    ).catch(() => {});

    // ── Collation self-heal ────────────────────────────────────────────────
    // Tables created before the schema default changed kept utf8mb4_unicode_ci
    // while the rest of the schema is utf8mb4_0900_ai_ci. Joining a column with
    // an implicit unicode_ci collation to one with 0900_ai_ci throws
    // ER_CANT_AGGREGATE_2COLLATIONS (errno 1267) — this broke the COGS report,
    // the inventory deduction on every order, and (indirectly) duplicated
    // kitchen tickets when the POS retried requests that timed out.
    try {
      const [[dbInfo]] = await pool.query('SELECT DATABASE() AS name');
      if (dbInfo && dbInfo.name) {
        await pool.query(
          `ALTER DATABASE \`${dbInfo.name}\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`
        );
      }
      const [mismatched] = await pool.query(
        `SELECT TABLE_NAME, TABLE_ROWS FROM information_schema.TABLES
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_COLLATION <> 'utf8mb4_0900_ai_ci'`
      );
      for (const row of mismatched) {
        const statement = `ALTER TABLE \`${row.TABLE_NAME}\` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`;
        if (Number(row.TABLE_ROWS) > 500000) {
          console.warn(`[migration] ${row.TABLE_NAME} has a mismatched collation and is too large to rebuild on boot — run manually:\n  ${statement}`);
          continue;
        }
        console.warn(`[migration] normalizing collation of ${row.TABLE_NAME}`);
        await pool.query(statement);
      }
    } catch (e) {
      console.error('[migration] collation normalize failed:', e.message);
    }

    // ── Accounting integration (Roadmap → Phase 2) ─────────────────────────
    // Dedupe ledger: one row per (provider, sync_type, period). UNIQUE key is
    // what makes re-running a sync date-range idempotent.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS accounting_sync_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        provider VARCHAR(32) NOT NULL,
        sync_type VARCHAR(32) NOT NULL,
        period_key VARCHAR(64) NOT NULL,
        status VARCHAR(16) NOT NULL DEFAULT 'success',
        external_id VARCHAR(64) DEFAULT NULL,
        summary JSON DEFAULT NULL,
        error VARCHAR(1024) DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_provider_period (provider, sync_type, period_key),
        INDEX idx_sync_logs_created (created_at)
      )
    `).catch(e => console.error('[migration] accounting_sync_logs create failed:', e.message));
    console.log('accounting_sync_logs table ready');

    // Seed menu_items from DB init if they ever existed
    // Auto-seed removed — use init.sql or Fresh Start is the only way to reset
  } catch (e) {
    console.error('DB connection failed', e);
  }
}
async function validateSchema() {
  const required = {
    orders: ['id', 'staff_id', 'status', 'subtotal', 'tax', 'total', 'customer_name', 'customer_id', 'table_name', 'type', 'pay_method', 'reference_number', 'discount_json', 'location_id', 'created_at', 'completed_at', 'void_reason', 'refund_reason'],
    order_items: ['id', 'order_id', 'menu_item_id', 'qty', 'notes', 'price', 'size'],
    order_item_modifiers: ['id', 'order_item_id', 'modifier_name', 'modifier_price'],
    inventory: ['id', 'location_id', 'name', 'category', 'unit', 'stock', 'low_stock_threshold'],
    recipes: ['menu_item_id', 'size_id', 'inventory_item_id', 'quantity'],
    staff: ['id', 'rfid', 'name', 'role', 'initials', 'color', 'location_id'],
  };
  const missing = [];
  const tableStatus = {};
  for (const [table, columns] of Object.entries(required)) {
    try {
      const [rows] = await pool.query(`SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`, [table]);
      const existing = new Set(rows.map((r) => r.COLUMN_NAME));
      const tableMissing = [];
      for (const col of columns) {
        if (!existing.has(col)) {
          const key = `${table}.${col}`;
          missing.push(key);
          tableMissing.push(key);
        }
      }
      tableStatus[table] = tableMissing.length > 0 ? `missing ${tableMissing.join(', ')}` : 'ok';
    } catch (e) {
      tableStatus[table] = `could not validate: ${e.message}`;
      console.error(`[schema] Could not validate ${table}:`, e.message);
    }
  }
  console.log('[schema] Validation results:', tableStatus);
  if (missing.length > 0) {
    console.error('[schema] CRITICAL: missing required columns:', missing.join(', '));
    console.error('[schema] Order creation and other features may fail. Run the latest migrations or restart the server to apply them.');
  } else {
    console.log('[schema] All required columns present');
  }
}

const dbReady = initDb().then(async () => { await validateSchema(); });

// Initialize Google Sheets client (on demand)
const gs = googleSheetsClientInit(pool);

const sseClients = new Set();

function broadcastEvent(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  const eventLocationId = Number(data?.location_id);
  for (const client of sseClients) {
    if (Number.isInteger(eventLocationId) && client.locationId !== null && client.locationId !== eventLocationId) {
      continue;
    }
    try {
      client.res.write(payload);
    } catch (e) {
      sseClients.delete(client);
    }
  }
}

app.get('/api/events', (req, res) => {
  const token = typeof req.query.token === 'string' ? req.query.token : '';
  let user;
  try {
    user = jwt.verify(token, process.env.JWT_SECRET);
  } catch (e) {
    return res.status(401).json({ error: 'Invalid token' });
  }
  const requestedLocationId = req.query.location_id ? Number(req.query.location_id) : null;
  const assignedLocationId = Number(user.location_id);
  const locationId = user.role === 'Manager'
    ? (Number.isInteger(requestedLocationId) && requestedLocationId > 0 ? requestedLocationId : null)
    : (Number.isInteger(assignedLocationId) && assignedLocationId > 0 ? assignedLocationId : null);
  if (user.role !== 'Manager' && locationId === null) {
    return res.status(403).json({ error: 'Staff account is not assigned to a location' });
  }
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  // Send heartbeat every 30s to keep connection alive
  const heartbeat = setInterval(() => {
    try { res.write(': heartbeat\n\n'); } catch (e) { clearInterval(heartbeat); }
  }, 30000);

  const client = { res, locationId };
  sseClients.add(client);
  req.on('close', () => {
    sseClients.delete(client);
    clearInterval(heartbeat);
  });
});

app.get('/api/events/ping', (req, res) => res.json({ ok: true, clients: sseClients.size }));

// Make broadcastEvent available to routes via app.locals
app.locals.broadcastEvent = broadcastEvent;

// Serve uploaded images
app.use('/uploads', express.static(resolve('server/uploads')));

// Routes
app.use('/api/staff', staffRoutes(pool));
// Menu: public reads, admin writes (auth applied inline per route)
app.use('/api/menu', menuRoutes(pool));
// Orders: public creates and reads, admin status updates (auth applied inline)
const ordersExports = ordersRoutes(pool, gs, broadcastEvent);
app.use('/api/orders', ordersExports.router);
// Integrations settings (admin-only except /enabled) — Phase 2 issue #127
app.use('/api/integrations', integrationsRouter(pool));
// Accounting sync (QuickBooks + Xero: OAuth, invoice/bill push, Xero reconcile) — admin, except /callback
app.use('/api/accounting', accountingRouter(pool));
// Phase 3 insights (deterministic analytics + optional Ollama briefing) — admin only
app.use('/api/insights', insightsRouter(pool));
// Inventory + movements: admin only
app.use('/api/inventory', inventoryRoutes(pool, gs));
app.use('/api/recipes', recipesRouter(pool));
app.use('/api/clock', clockRouter(pool, gs));
app.use('/api/payroll', payrollRouter(pool, gs));
app.use('/api/staff-schedules', staffSchedulesRouter(pool));
app.use('/api/supplier-invoices', supplierInvoiceRoutes(pool));
app.use('/api/company-settings', companySettingsRoutes(pool));
app.use('/api', uploadRouter(pool));
app.use('/api/audit-logs', auditRoutes(pool));
app.use('/api/admin/backup', adminRouter(pool));
// Marketing emails (SMTP campaigns) — admin only
app.use('/api/admin/emails', adminEmailsRouter(pool));
app.use('/api/customers', customersRoutes(pool));
app.use('/api/loyalty', loyaltyRouter(pool));
app.use('/api/locations', locationsRoutes(pool));
app.use('/api/transfers', transfersRoutes(pool));

// Google Sheets sync: write Dashboard to Dashboard tab
app.post('/api/sheets/sync-dashboard', authMiddleware, locationScope, async (req, res) => {
  if (!gs) return res.status(503).json({ error: 'Sheets not configured' });
  try {
    // Fetch today's orders (same as GET /orders/today)
    const today = new Date().toISOString().slice(0, 10);
    const orderScope = scopedLocationCondition(req, 'o.location_id');
    const [orderRows] = await pool.query(`
      SELECT o.id, o.status, o.subtotal, o.tax, o.total,
o.customer_name, o.table_name, o.type, o.pay_method,
               o.created_at, o.completed_at,
             s.name AS staff_name, s.initials AS staff_initials, s.rfid AS staff_rfid, s.role AS staff_role, s.color AS staff_color
      FROM orders o
      LEFT JOIN staff s ON o.staff_id = s.id
      WHERE DATE(o.created_at) = CURDATE()${orderScope.sql}
      ORDER BY o.created_at DESC
    `, orderScope.params);

    // Fetch order items
    const ids = orderRows.map((r) => r.id);
    let orderItems = [];
    if (ids.length > 0) {
      const [itemRows] = await pool.query(
        `SELECT oi.order_id, oi.menu_item_id, oi.qty, oi.price, oi.notes,
                m.name AS item_name, m.category
         FROM order_items oi
         JOIN menu_items m ON oi.menu_item_id = m.id
         WHERE oi.order_id IN (${ids.map(() => '?').join(',')})`,
        ids
      );
      const itemMap = {};
      (itemRows || []).forEach((it) => {
        if (!itemMap[it.order_id]) itemMap[it.order_id] = [];
        itemMap[it.order_id].push({
          id: it.menu_item_id,
          qty: it.qty,
          price: it.price,
          notes: it.notes,
          item: { name: it.item_name, category: it.category, price: it.price },
        });
      });
      orderItems = itemMap;
    }

    // Attach items + shape like frontend Order type
    const orders = orderRows.map((o) => ({
      id: o.id, status: o.status,
      subtotal: o.subtotal, tax: o.tax, total: o.total,
      type: o.type, payMethod: o.pay_method,
      table: o.customer_name || o.table_name,
      createdAt: o.created_at, completedAt: o.completed_at,
      staff: { name: o.staff_name || '—', initials: o.staff_initials || '?', rfid: o.staff_rfid || '', role: o.staff_role || 'Barista', color: o.staff_color || '#888' },
      items: orderItems[o.id] || [],
    }));

    // Fetch today's COGS
    let cogsData = { cogs: 0, details: [] };
    try {
      const [tot] = await pool.query(`
        SELECT COALESCE(SUM(oi.qty * r.quantity * i.purchase_cost), 0) AS cogs
        FROM orders o
        JOIN order_items oi ON o.id = oi.order_id
        JOIN recipes r ON oi.menu_item_id = r.menu_item_id
        LEFT JOIN menu_item_sizes ms ON ms.menu_item_id = oi.menu_item_id AND ms.label = oi.size
        JOIN inventory i ON r.inventory_item_id = i.id AND i.location_id = o.location_id
        WHERE o.created_at >= ? AND o.created_at < DATE_ADD(?, INTERVAL 1 DAY)${orderScope.sql}
          AND (r.size_id = COALESCE(ms.id, 0) OR (COALESCE(ms.id, 0) > 0 AND r.size_id = 0
            AND NOT EXISTS (SELECT 1 FROM recipes specific WHERE specific.menu_item_id = oi.menu_item_id AND specific.size_id = ms.id)))`,
        [today, today, ...orderScope.params]
      );
      const cogs = Number((tot && tot[0] && tot[0].cogs) || 0);
      const [detailsRows] = await pool.query(`
        SELECT o.id AS order_id, o.total AS total,
          SUM(oi.qty * r.quantity * i.purchase_cost) AS cogs
        FROM orders o
        JOIN order_items oi ON o.id = oi.order_id
        JOIN recipes r ON oi.menu_item_id = r.menu_item_id
        LEFT JOIN menu_item_sizes ms ON ms.menu_item_id = oi.menu_item_id AND ms.label = oi.size
        JOIN inventory i ON r.inventory_item_id = i.id AND i.location_id = o.location_id
        WHERE o.created_at >= ? AND o.created_at < DATE_ADD(?, INTERVAL 1 DAY)${orderScope.sql}
          AND (r.size_id = COALESCE(ms.id, 0) OR (COALESCE(ms.id, 0) > 0 AND r.size_id = 0
            AND NOT EXISTS (SELECT 1 FROM recipes specific WHERE specific.menu_item_id = oi.menu_item_id AND specific.size_id = ms.id)))
        GROUP BY o.id`,
        [today, today, ...orderScope.params]
      );
      cogsData = {
        cogs,
        details: (detailsRows || []).map((r) => ({
          order_id: r.order_id,
          total: Number(r.total) || 0,
          cogs: Number(r.cogs) || 0,
          profit: (Number(r.total) || 0) - (Number(r.cogs) || 0),
        })),
      };
    } catch (_) { /* COGS not available */ }

    await gs.appendDashboard({ orders, cogsData });
    res.json({ ok: true, rowsWritten: orders.length });
  } catch (e) {
    console.error('Sheet sync error:', e);
    res.status(500).json({ error: e.message });
  }
});

// Print proxy: browser → backend → Pi Bluetooth print server
// Attempts HTTPS first, falls back to HTTP on TLS/SSL errors.
// This handles the case where the user points to a new Pi that only speaks HTTP.
function printServerRequest(urlStr, options = {}, attempt = 1) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(urlStr);
    const bodyStr = options.body || '';
    const currentPort = urlObj.port || (urlObj.protocol === 'https:' ? 443 : 80);
    const opts = {
      hostname: urlObj.hostname,
      port: currentPort,
      path: urlObj.pathname + urlObj.search,
      method: options.method || 'GET',
      headers: {
        ...(options.headers || {}),
        'Content-Length': Buffer.byteLength(bodyStr),
      },
      // SECURITY FIX: Enable TLS certificate validation by default
      // Only disable for local print server with self-signed certs
      rejectUnauthorized: process.env.NODE_ENV === 'production' ? true : false,
    };
    // First attempt: try the protocol from the URL
    // On EPROTO/TLS error and first attempt, retry with the other protocol
    const mod = attempt === 1
      ? (urlObj.protocol === 'https:' ? https : http)
      : (urlObj.protocol === 'https:' ? http : https);

    const req = mod.request(opts, (res) => {
      const chunks = [];
      res.on('data', d => chunks.push(d));
      res.on('end', () => {
        const body = Buffer.concat(chunks).toString();
        console.log(`[print-proxy] Response ${res.statusCode}:`, body.slice(0, 500));
        resolve({
          ok: res.statusCode >= 200 && res.statusCode < 300,
          status: res.statusCode,
          json: () => { try { return JSON.parse(body); } catch { return { error: body || 'empty response' }; } },
        });
      });
    });
    req.on('error', (err) => {
      // Fallback logic for attempt 1: try alternative protocol and/or port
      if (attempt === 1 && (
        err.code === 'EPROTO' ||
        err.code === 'ERR_SSL_WRONG_VERSION_NUMBER' ||
        err.code === 'ECONNRESET' ||
        err.code === 'ECONNREFUSED' ||
        err.message.includes('wrong version number')
      )) {
        const newProto = urlObj.protocol === 'https:' ? 'http' : 'https';
        // Also swap port between the common Pi ports (9000 ↔ 9100)
        const altPort = currentPort == 9000 ? '9100' : (currentPort == 9100 ? '9000' : currentPort);
        const fallbackUrl = `${newProto}://${urlObj.hostname}:${altPort}${urlObj.pathname}${urlObj.search}`;
        console.log(`[print-proxy] ${err.code} with ${urlStr}, retrying with ${fallbackUrl}...`);
        return resolve(printServerRequest(fallbackUrl, options, 2));
      }
      reject(err);
    });
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

// Receipt printing is a cashier flow — any logged-in staff token is allowed
app.post('/api/print', authMiddleware, async (req, res) => {
  const { lines, paperSize, qrCodeUrl, wifiQrData } = req.body || {};
  if (!lines || !Array.isArray(lines)) {
    return res.status(400).json({ error: 'lines array required' });
  }
  const serverUrl = await resolvePrintServer();
  if (!serverUrl) {
    return res.status(502).json({ error: 'Print server not configured. Set PRINT_SERVER_URL env or configure in Admin Settings.' });
  }
  try {
    const br = await printServerRequest(`${serverUrl}/print`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lines,
        paperSize: paperSize || '80mm',
        qrCodeUrl: qrCodeUrl || null,
        // Wi-Fi join QR (WIFI:T:WPA;S:...;P:...;;) — must reach the Pi or no QR is printed
        wifiQrData: typeof wifiQrData === 'string' && wifiQrData.length > 0 ? wifiQrData : null,
      }),
    });
    const data = await br.json();
    res.status(br.ok ? 200 : 502).json(data);
  } catch (e) {
    console.error(`[print-proxy] Error:`, e);
    res.status(502).json({ error: `Print server unreachable: ${e.message}` });
  }
});

// Cash drawer opening is also a cashier flow — staff token required
app.post('/api/open-drawer', authMiddleware, async (req, res) => {
  const serverUrl = await resolvePrintServer();
  if (!serverUrl) {
    return res.status(502).json({ error: 'Print server not configured. Set PRINT_SERVER_URL env or configure in Admin Settings.' });
  }
  try {
    const br = await printServerRequest(`${serverUrl}/open-drawer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const data = await br.json();
    res.status(br.ok ? 200 : 502).json(data);
  } catch (e) {
    console.error(`[drawer-proxy] Error:`, e);
    res.status(502).json({ error: `Print server unreachable: ${e.message}` });
  }
});

// ── One-time data migration: fix completed_at 8h offset ──────────────────────
// Previously, completed_at was set via `new Date()` which mysql2 serialized using
// the local machine timezone (Asia/Manila), but the MySQL session was UTC. This
// stored Manila time as if it were UTC — an 8-hour offset. created_at was set by
// MySQL's CURRENT_TIMESTAMP (UTC session), so it's correctly stored as UTC.
// Fix: subtract 8h from completed_at WHERE the gap is >12h (idempotent guard).
(async () => {
  try {
    const conn = await pool.getConnection();
    try {
      await conn.query("SET time_zone = '+08:00'");
      // Guard: only fix values where gap between created_at and completed_at is
      // between 4 and 12 hours — the characteristic pattern of the 8h offset bug.
      // This prevents double-fixing on server restarts and avoids touching
      // legitimately long orders (>12h) or already-correct values (<4h).
      const [[{ cnt }]] = await conn.query(
        "SELECT COUNT(*) AS cnt FROM orders WHERE completed_at IS NOT NULL AND TIMESTAMPDIFF(MINUTE, created_at, completed_at) BETWEEN 240 AND 720"
      );
      if (cnt > 0) {
        console.log(`[migration] Fixing ${cnt} completed_at values (subtracting 8h offset)...`);
        await conn.query(
          "UPDATE orders SET completed_at = DATE_SUB(completed_at, INTERVAL 8 HOUR) WHERE completed_at IS NOT NULL AND TIMESTAMPDIFF(MINUTE, created_at, completed_at) BETWEEN 240 AND 720"
        );
        console.log('[migration] completed_at fix applied successfully.');
      } else {
        console.log('[migration] No completed_at values to fix (already correct or none exist).');
      }
    } finally {
      conn.release();
    }
  } catch (e) {
    console.error('[migration] completed_at fix failed (non-fatal):', e.message);
  }
})();

dbReady.then(() => {
  const server = app.listen(PORT, () => {
    console.log(`API server listening on port ${PORT}`);
  });

// Midnight Z-Report cron job — runs at 00:00:00 every day
cron.schedule('0 0 0 * * *', async () => {
  // Calculate yesterday's date string
  const yd = new Date(Date.now() - 86400000);
  const pad = n => String(n).padStart(2, '0');
  const yesterdayStr = `${yd.getFullYear()}-${pad(yd.getMonth()+1)}-${pad(yd.getDate())}`;

  console.log(`[cron] Generating Z-Report for ${yesterdayStr}...`);
  try {
    const [locations] = await pool.query('SELECT id FROM locations WHERE is_active = TRUE ORDER BY id');
    for (const location of locations) {
      const report = await ordersExports.buildZReportData(pool, yesterdayStr, location.id);
      const [ins] = await pool.query(`
        INSERT INTO z_reports (staff_id, report_date, period_start, period_end, total_sales, total_orders,
          total_cash, total_card, total_ewallet, total_refunds, total_voids, total_cogs, gross_profit, location_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [report.staff_id, report.report_date, report.period_start, report.period_end,
          report.total_sales, report.total_orders, report.total_cash, report.total_card,
          report.total_ewallet, report.total_refunds, report.total_voids, report.total_cogs, report.gross_profit, location.id]);
      console.log(`[cron] Z-Report #${ins.insertId} for ${yesterdayStr} location ${location.id} saved.`);
    }
  } catch (e) {
    console.error(`[cron] Z-Report generation failed: ${e.message}`);
  }
});

// Phase 2: expire stale pending_payment orders (customers abandoned checkout).
// >30 min: pay_status = 'expired' (session unusable, stops POS polling).
// >24 h: status = 'voided' (removes from active views; stock was never deducted
// for unpaid gateway orders, so no inventory restore needed).
cron.schedule('*/5 * * * *', async () => {
  try {
    const [exp] = await pool.query(
      `UPDATE orders SET pay_status = 'expired'
       WHERE status = 'pending_payment' AND pay_status = 'pending'
         AND created_at < DATE_SUB(NOW(), INTERVAL 30 MINUTE)`
    );
    const [vo] = await pool.query(
      `UPDATE orders SET status = 'voided', void_reason = 'Payment session expired'
       WHERE status = 'pending_payment'
         AND created_at < DATE_SUB(NOW(), INTERVAL 24 HOUR)`
    );
    if (exp.affectedRows || vo.affectedRows) {
      console.log(`[cron] pending_payment expiry: ${exp.affectedRows} pay_status, ${vo.affectedRows} voided`);
      if (broadcastEvent && vo.affectedRows) broadcastEvent('order:updated', { ids: 'bulk-expired' });
    }
  } catch (e) {
    console.error(`[cron] pending_payment expiry failed: ${e.message}`);
  }
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Kill the old process or change PORT in .env`);
    process.exit(1);
  } else {
    throw e;
  }
});
}); // end dbReady.then
