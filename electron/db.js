/* ============================================================
   db.js — قاعدة بيانات SQLite (sql.js / WASM) مع حفظ على القرص
   ============================================================ */
const fs = require('fs');
const path = require('path');
let initSqlJs = require('sql.js');

/* ---------- تحويل الأسماء بين الواجهة وقاعدة البيانات ---------- */
const TABLES = {
  users: { table: 'users', id: 'id', cols: { id: 'id', name: 'name', username: 'username', role: 'role', salt: 'salt', passHash: 'pass_hash', active: 'active', createdAt: 'created_at' } },
  services: { table: 'services', id: 'id', cols: { id: 'id', name: 'name', price: 'price', duration: 'duration', commissionType: 'commission_type', commissionValue: 'commission_value', active: 'active' } },
  barbers: { table: 'barbers', id: 'id', cols: { id: 'id', name: 'name', phone: 'phone', commissionType: 'commission_type', commissionValue: 'commission_value', active: 'active', notes: 'notes' } },
  products: { table: 'products', id: 'id', cols: { id: 'id', name: 'name', costPrice: 'cost_price', salePrice: 'sale_price', qty: 'qty', lowStock: 'low_stock', unit: 'unit', active: 'active' } },
  customers: { table: 'customers', id: 'id', cols: { id: 'id', name: 'name', phone: 'phone', notes: 'notes', createdAt: 'created_at' } },
  invoices: {
    table: 'invoices', id: 'id',
    cols: {
      id: 'id', number: 'number', seq: 'seq', createdAt: 'created_at', token: 'token',
      customerId: 'customer_id', customerName: 'customer_name', subtotal: 'subtotal',
      discountTotal: 'discount_total', total: 'total', payment: 'payment', paid: 'paid',
      change: 'change_amount', userId: 'user_id', userName: 'user_name', status: 'status',
      note: 'note', voidAt: 'void_at', voidBy: 'void_by', voidReason: 'void_reason'
    }
  },
  expenses: { table: 'expenses', id: 'id', cols: { id: 'id', createdAt: 'created_at', kind: 'kind', category: 'category', amount: 'amount', note: 'note', userId: 'user_id', userName: 'user_name' } },
  treasury: { table: 'treasury', id: 'id', cols: { id: 'id', createdAt: 'created_at', kind: 'kind', amount: 'amount', note: 'note', userId: 'user_id', userName: 'user_name' } },
  shifts: { table: 'shifts', id: 'id', cols: { id: 'id', barberId: 'barber_id', checkIn: 'check_in', checkOut: 'check_out' } },
  cashCloses: { table: 'cash_closes', id: 'id', cols: { id: 'id', createdAt: 'created_at', dayKey: 'day_key', expected: 'expected', counted: 'counted', difference: 'difference', note: 'note', userId: 'user_id', userName: 'user_name' } },
  audit: { table: 'audit', id: 'id', cols: { id: 'id', at: 'at', userId: 'user_id', userName: 'user_name', action: 'action', entity: 'entity', entityId: 'entity_id', before: 'before_json', after: 'after_json', note: 'note' }, json: ['before', 'after'] }
};

const LINE_COLS = {
  id: 'id', invoiceId: 'invoice_id', kind: 'kind', refId: 'ref_id', name: 'name', price: 'price',
  qty: 'qty', discount: 'discount', barberId: 'barber_id', barberName: 'barber_name',
  commissionType: 'commission_type', commissionValue: 'commission_value',
  commissionAmount: 'commission_amount', cost: 'cost'
};

const SCHEMA = `
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT, username TEXT UNIQUE, role TEXT, salt TEXT, pass_hash TEXT, active INTEGER, created_at TEXT);
CREATE TABLE IF NOT EXISTS services (id TEXT PRIMARY KEY, name TEXT, price REAL, duration REAL, commission_type TEXT, commission_value REAL, active INTEGER);
CREATE TABLE IF NOT EXISTS barbers (id TEXT PRIMARY KEY, name TEXT, phone TEXT, commission_type TEXT, commission_value REAL, active INTEGER, notes TEXT);
CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, name TEXT, cost_price REAL, sale_price REAL, qty REAL, low_stock REAL, unit TEXT, active INTEGER);
CREATE TABLE IF NOT EXISTS customers (id TEXT PRIMARY KEY, name TEXT, phone TEXT, notes TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY, number TEXT UNIQUE, seq INTEGER, created_at TEXT, token TEXT UNIQUE,
  customer_id TEXT, customer_name TEXT, subtotal REAL, discount_total REAL, total REAL,
  payment TEXT, paid REAL, change_amount REAL, user_id TEXT, user_name TEXT, status TEXT,
  note TEXT, void_at TEXT, void_by TEXT, void_reason TEXT
);
CREATE TABLE IF NOT EXISTS invoice_lines (
  id TEXT PRIMARY KEY, invoice_id TEXT, kind TEXT, ref_id TEXT, name TEXT, price REAL, qty REAL,
  discount REAL, barber_id TEXT, barber_name TEXT, commission_type TEXT, commission_value REAL,
  commission_amount REAL, cost REAL
);
CREATE INDEX IF NOT EXISTS ix_lines_inv ON invoice_lines(invoice_id);
CREATE INDEX IF NOT EXISTS ix_inv_date ON invoices(created_at);
CREATE TABLE IF NOT EXISTS expenses (id TEXT PRIMARY KEY, created_at TEXT, kind TEXT, category TEXT, amount REAL, note TEXT, user_id TEXT, user_name TEXT);
CREATE TABLE IF NOT EXISTS treasury (id TEXT PRIMARY KEY, created_at TEXT, kind TEXT, amount REAL, note TEXT, user_id TEXT, user_name TEXT);
CREATE TABLE IF NOT EXISTS shifts (id TEXT PRIMARY KEY, barber_id TEXT, check_in TEXT, check_out TEXT);
CREATE TABLE IF NOT EXISTS cash_closes (id TEXT PRIMARY KEY, created_at TEXT, day_key TEXT, expected REAL, counted REAL, difference REAL, note TEXT, user_id TEXT, user_name TEXT);
CREATE TABLE IF NOT EXISTS audit (id TEXT PRIMARY KEY, at TEXT, user_id TEXT, user_name TEXT, action TEXT, entity TEXT, entity_id TEXT, before_json TEXT, after_json TEXT, note TEXT);
CREATE INDEX IF NOT EXISTS ix_audit_at ON audit(at);
`;

class Database {
  constructor(dbPath) {
    this.dbPath = dbPath;
    this.SQL = null;
    this.db = null;
  }

  async init() {
    const wasmDir = path.dirname(require.resolve('sql.js/dist/sql-wasm.wasm'));
    this.SQL = await initSqlJs({ locateFile: (f) => path.join(wasmDir, f) });
    let data = null;
    if (fs.existsSync(this.dbPath)) {
      try { data = new Uint8Array(fs.readFileSync(this.dbPath)); } catch (e) { data = null; }
    }
    try {
      this.db = data ? new this.SQL.Database(data) : new this.SQL.Database();
    } catch (e) {
      // ملف تالف: نحفظ نسخة منه ونبدأ جديد
      const broken = this.dbPath + '.broken-' + Date.now();
      try { fs.copyFileSync(this.dbPath, broken); } catch (_) {}
      this.db = new this.SQL.Database();
    }
    this.db.run(SCHEMA);
    this.flush();
    return this;
  }

  /* حفظ الملف على القرص بشكل آمن (ملف مؤقت ثم استبدال) */
  flush() {
    const data = this.db.export();
    const tmp = this.dbPath + '.tmp';
    fs.writeFileSync(tmp, Buffer.from(data));
    fs.renameSync(tmp, this.dbPath);
    return data.length;
  }

  /* ---------- قراءة كل البيانات ---------- */
  loadAll() {
    const out = {};
    Object.keys(TABLES).forEach((key) => {
      const def = TABLES[key];
      const rows = this.all(`SELECT * FROM ${def.table}`);
      out[key] = rows.map((r) => {
        const o = {};
        Object.keys(def.cols).forEach((k) => {
          const col = def.cols[k];
          let v = r[col];
          if (def.json && def.json.indexOf(k) >= 0) {
            try { v = v ? JSON.parse(v) : null; } catch (e) { v = null; }
          }
          o[k] = v;
        });
        if (key === 'users' || key === 'services' || key === 'barbers' || key === 'products') {
          o.active = !!o.active;
        }
        return o;
      });
    });

    // سطور الفواتير
    const lines = this.all('SELECT * FROM invoice_lines');
    const byInv = {};
    lines.forEach((r) => {
      const o = {};
      Object.keys(LINE_COLS).forEach((k) => { o[k] = r[LINE_COLS[k]]; });
      const invId = o.invoiceId; delete o.invoiceId;
      (byInv[invId] || (byInv[invId] = [])).push(o);
    });
    (out.invoices || []).forEach((inv) => { inv.lines = byInv[inv.id] || []; });

    // الإعدادات والحقول المساعدة
    const s = {};
    this.all('SELECT key, value FROM settings').forEach((r) => { s[r.key] = r.value; });
    out.settings = s.settings ? JSON.parse(s.settings) : null;
    out.counters = s.counters ? JSON.parse(s.counters) : { invoice: 1 };
    out.meta = s.meta ? JSON.parse(s.meta) : { version: 1 };
    return out;
  }

  all(sql, params) {
    const stmt = this.db.prepare(sql);
    try {
      if (params) stmt.bind(params);
      const rows = [];
      while (stmt.step()) rows.push(stmt.getAsObject());
      return rows;
    } finally { stmt.free(); }
  }

  /* ---------- كتابة التغييرات ---------- */
  sync(payload) {
    if (!payload) return { ok: true };
    this.db.run('BEGIN');
    try {
      if (payload.settings) {
        Object.keys(payload.settings).forEach((k) => {
          const v = payload.settings[k];
          this.db.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [k, v]);
        });
      }
      const tables = payload.tables || {};
      Object.keys(tables).forEach((key) => {
        const def = TABLES[key];
        if (!def) return;
        const part = tables[key];
        (part.delete || []).forEach((id) => {
          this.db.run(`DELETE FROM ${def.table} WHERE ${def.id} = ?`, [id]);
          if (key === 'invoices') this.db.run('DELETE FROM invoice_lines WHERE invoice_id = ?', [id]);
        });
        (part.upsert || []).forEach((row) => {
          const cols = [];
          const vals = [];
          Object.keys(def.cols).forEach((k) => {
            if (row[k] === undefined) return;
            cols.push(def.cols[k]);
            let v = row[k];
            if (def.json && def.json.indexOf(k) >= 0) v = v == null ? null : JSON.stringify(v);
            else if (typeof v === 'boolean') v = v ? 1 : 0;
            else if (v === undefined) v = null;
            vals.push(v);
          });
          const ph = cols.map(() => '?').join(',');
          const upd = cols.filter((c) => c !== def.id).map((c) => `${c}=excluded.${c}`).join(',');
          this.db.run(`INSERT INTO ${def.table} (${cols.join(',')}) VALUES (${ph}) ON CONFLICT(${def.id}) DO UPDATE SET ${upd}`, vals);
          if (key === 'invoices') {
            this.db.run('DELETE FROM invoice_lines WHERE invoice_id = ?', [row.id]);
            (row.lines || []).forEach((l) => {
              const lc = Object.keys(LINE_COLS).map((k) => LINE_COLS[k]);
              const lv = [
                l.id, row.id, l.kind, l.refId, l.name, l.price, l.qty, l.discount || 0,
                l.barberId || null, l.barberName || '', l.commissionType || 'none',
                l.commissionValue || 0, l.commissionAmount || 0, l.cost || 0
              ];
              this.db.run(`INSERT OR REPLACE INTO invoice_lines (${lc.join(',')}) VALUES (${lc.map(() => '?').join(',')})`, lv);
            });
          }
        });
      });
      this.db.run('COMMIT');
    } catch (e) {
      try { this.db.run('ROLLBACK'); } catch (_) {}
      throw e;
    }
    this.flush();
    return { ok: true, bytes: fs.statSync(this.dbPath).size };
  }

  wipe() {
    const tables = ['invoice_lines', 'invoices', 'expenses', 'treasury', 'shifts', 'cash_closes', 'audit', 'customers', 'products', 'barbers', 'services', 'users', 'settings'];
    this.db.run('BEGIN');
    try {
      tables.forEach((t) => this.db.run('DELETE FROM ' + t));
      this.db.run('COMMIT');
    } catch (e) { try { this.db.run('ROLLBACK'); } catch (_) {} throw e; }
    this.flush();
    return { ok: true };
  }

  /* نسخة احتياطية يومية */
  backup(dir, keep) {
    try {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const stamp = new Date().toISOString().slice(0, 10);
      const target = path.join(dir, 'salon-' + stamp + '.db');
      if (!fs.existsSync(target)) fs.copyFileSync(this.dbPath, target);
      const files = fs.readdirSync(dir).filter((f) => /^salon-.*\.db$/.test(f)).sort();
      while (files.length > (keep || 10)) {
        const f = files.shift();
        try { fs.unlinkSync(path.join(dir, f)); } catch (e) {}
      }
      return target;
    } catch (e) { return null; }
  }

  stats() {
    const inv = this.all('SELECT COUNT(*) c FROM invoices')[0].c;
    const total = this.all('SELECT COALESCE(SUM(total),0) s FROM invoices WHERE status = "paid"')[0].s;
    return { invoices: inv, revenue: total, bytes: fs.existsSync(this.dbPath) ? fs.statSync(this.dbPath).size : 0 };
  }
}

module.exports = { Database, TABLES, LINE_COLS };
