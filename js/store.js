/* ============================================================
   store.js — قاعدة البيانات المحلية والحسابات
   البيانات محفوظة على الجهاز (localStorage) + نسخة مرآة تلقائية
   ============================================================ */
const DB_KEY = 'salon_pos_v1';
const DB_MIRROR = 'salon_pos_v1_mirror';
const SESSION_KEY = 'salon_pos_session';

/* ---------- أدوات عامة ---------- */
const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/[^\d.-]/g, '')); return isFinite(n) ? n : 0; };
const uid = (p) => (p || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad2 = (n) => String(n).padStart(2, '0');

function nowISO() { return new Date().toISOString(); }
function dayKey(d) {
  const x = d ? new Date(d) : new Date();
  return x.getFullYear() + '-' + pad2(x.getMonth() + 1) + '-' + pad2(x.getDate());
}
function todayKey() { return dayKey(new Date()); }
function addDaysKey(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  const x = new Date(y, m - 1, d + n);
  return dayKey(x);
}
function weekStartKey(key) {
  // الأسبوع يبدأ السبت (مصر)
  const [y, m, d] = key.split('-').map(Number);
  const x = new Date(y, m - 1, d);
  const diff = (x.getDay() + 1) % 7; // السبت = 0
  return addDaysKey(key, -diff);
}
function monthStartKey(key) { return key.slice(0, 7) + '-01'; }
function timeOf(iso) {
  const d = new Date(iso);
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}
function fmtMoney(n) {
  const v = r2(n || 0);
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return (v < 0 ? '-' : '') + s;
}
function fmtEGP(n) { return fmtMoney(n) + ' ج.م'; }
function fmtDate(key) {
  if (!key) return '';
  const [y, m, d] = key.split('-').map(Number);
  return pad2(d) + '/' + pad2(m) + '/' + y;
}
function fmtDateFull(key) {
  if (!key) return '';
  const [y, m, d] = key.split('-').map(Number);
  const days = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const months = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const dt = new Date(y, m - 1, d);
  return days[dt.getDay()] + ' ' + d + ' ' + months[m - 1] + ' ' + y;
}
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ---------- تشفير كلمة السر ---------- */
async function hashPass(pass, salt) {
  const txt = String(salt || '') + '|' + String(pass || '');
  try {
    if (window.crypto && crypto.subtle && window.isSecureContext) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch (e) { /* fallback */ }
  let h1 = 0x811c9dc5, h2 = 0x1000193;
  for (let i = 0; i < txt.length; i++) {
    const c = txt.charCodeAt(i);
    h1 = (h1 ^ c) * 16777619 >>> 0;
    h2 = (h2 + c * (i + 7)) >>> 0;
  }
  return 'fb' + h1.toString(16) + h2.toString(16);
}

/* ---------- البيانات التجريبية الأولى ---------- */
function seedData(shopName, adminName, adminUser, adminPassHash, adminSalt) {
  const svc = (name, price, duration) => ({ id: uid('svc'), name, price, duration, active: true, commissionType: '', commissionValue: 0 });
  const services = [
    svc('حلاقة شعر', 100, 30),
    svc('حلاقة ذقن', 50, 20),
    svc('شعر وذقن', 140, 45),
    svc('تنظيف بشرة', 80, 25),
    svc('ماسك وجه', 60, 20),
    svc('حمام كريم', 90, 30),
    svc('صبغة شعر', 200, 60),
    svc('خدمة إضافية', 40, 15)
  ];
  const barbers = [
    { id: uid('brb'), name: 'محمد', phone: '', commissionType: 'percent', commissionValue: 40, active: true, notes: '' },
    { id: uid('brb'), name: 'كريم', phone: '', commissionType: 'percent', commissionValue: 40, active: true, notes: '' }
  ];
  const products = [
    { id: uid('prd'), name: 'شامبو', costPrice: 45, salePrice: 80, qty: 12, lowStock: 3, active: true, unit: 'زجاجة' },
    { id: uid('prd'), name: 'واكس شعر', costPrice: 35, salePrice: 70, qty: 10, lowStock: 3, active: true, unit: 'علبة' },
    { id: uid('prd'), name: 'زيت شعر', costPrice: 50, salePrice: 95, qty: 6, lowStock: 2, active: true, unit: 'زجاجة' }
  ];
  return {
    meta: { version: 1, createdAt: nowISO(), seeded: true },
    settings: {
      shopName: shopName || 'صالون الحلاقة',
      phone: '', address: '', currency: 'ج.م',
      openingFloat: 0, receiptFooter: 'شكراً لزيارتكم — نتشرف بخدمتكم',
      invoicePrefix: 'INV'
    },
    users: [{
      id: uid('usr'), name: adminName || 'المدير', username: adminUser || 'admin',
      role: 'admin', salt: adminSalt, passHash: adminPassHash, active: true, createdAt: nowISO()
    }],
    services, barbers, products,
    customers: [],
    invoices: [], expenses: [], treasury: [], shifts: [], cashCloses: [],
    audit: [],
    counters: { invoice: 1 }
  };
}

/* ---------- المخزن ---------- */
const COLLECTIONS = ['users', 'services', 'barbers', 'products', 'customers', 'invoices', 'expenses', 'treasury', 'shifts', 'cashCloses', 'audit'];

const Store = {
  data: null,
  _saving: false,
  _snap: {},
  _snapSettings: '',
  listeners: [],

  on(fn) { this.listeners.push(fn); },
  emit(what) { this.listeners.forEach((f) => { try { f(what); } catch (e) { console.error(e); } }); },

  exists() {
    if (window.api && window.api.loadAll) {
      const res = window.api.loadAll();
      return !!(res && res.ok && res.data && res.data.settings);
    }
    try { return !!localStorage.getItem(DB_KEY); } catch (e) { return false; }
  },

  load() {
    // تطبيق سطح المكتب: البيانات في قاعدة SQLite
    if (window.api && window.api.loadAll) {
      const res = window.api.loadAll();
      if (!res || !res.ok) {
        console.error('فشل قراءة قاعدة البيانات', res && res.error);
        this.data = null;
        return null;
      }
      const d = res.data;
      if (!d || !d.settings || !(d.users || []).length) { this.data = null; return null; }
      this.data = this.migrate(d);
      this.snapshot();
      return this.data;
    }

    let raw = null;
    try { raw = localStorage.getItem(DB_KEY); } catch (e) { raw = null; }
    if (!raw) {
      try {
        const mir = localStorage.getItem(DB_MIRROR);
        if (mir) {
          raw = mir;
          localStorage.setItem(DB_KEY, mir);
          console.warn('تمت الاستعادة من النسخة الاحتياطية التلقائية');
        }
      } catch (e) {}
    }
    if (!raw) { this.data = null; return null; }
    try {
      const d = JSON.parse(raw);
      this.data = this.migrate(d);
      return this.data;
    } catch (e) {
      console.error('الملف المحلي تالف', e);
      this.data = null;
      return null;
    }
  },

  migrate(d) {
    d.meta = d.meta || { version: 1 };
    d.settings = Object.assign({
      shopName: 'صالون الحلاقة', phone: '', address: '', currency: 'ج.م',
      openingFloat: 0, receiptFooter: '', invoicePrefix: 'INV'
    }, d.settings || {});
    ['services', 'barbers', 'products', 'customers', 'invoices', 'expenses', 'treasury', 'shifts', 'cashCloses', 'audit', 'users'].forEach((k) => {
      if (!Array.isArray(d[k])) d[k] = [];
    });
    d.counters = Object.assign({ invoice: 1 }, d.counters || {});
    return d;
  },

  /* ---------- مقارنة الحالة بالنسخة المحفوظة ---------- */
  snapshot() {
    this._snap = {};
    COLLECTIONS.forEach((k) => {
      const json = new Map();
      (this.data[k] || []).forEach((r) => { json.set(r.id, JSON.stringify(r)); });
      this._snap[k] = json;
    });
    this._snapSettings = JSON.stringify({ s: this.data.settings, c: this.data.counters, m: this.data.meta });
  },

  buildDiff() {
    const tables = {};
    COLLECTIONS.forEach((k) => {
      const snap = this._snap[k] || new Map();
      const cur = this.data[k] || [];
      const upsert = [];
      const del = [];
      const seen = new Set();
      cur.forEach((r) => {
        seen.add(r.id);
        if (snap.get(r.id) !== JSON.stringify(r)) upsert.push(r);
      });
      snap.forEach((v, id) => { if (!seen.has(id)) del.push(id); });
      if (upsert.length || del.length) tables[k] = { upsert, delete: del };
    });
    const settings = {};
    const sj = JSON.stringify({ s: this.data.settings, c: this.data.counters, m: this.data.meta });
    if (sj !== this._snapSettings) {
      settings.settings = JSON.stringify(this.data.settings);
      settings.counters = JSON.stringify(this.data.counters);
      settings.meta = JSON.stringify(this.data.meta);
    }
    return { tables, settings, hasChanges: Object.keys(tables).length > 0 || Object.keys(settings).length > 0 };
  },

  save() {
    if (!this.data) return false;
    this.data.meta.lastSaved = nowISO();

    // تطبيق سطح المكتب: حفظ في SQLite
    if (window.api && window.api.sync) {
      try {
        const diff = this.buildDiff();
        if (diff.hasChanges) {
          const res = window.api.sync({ tables: diff.tables, settings: diff.settings });
          if (!res || !res.ok) {
            console.error('فشل الحفظ في قاعدة البيانات', res && res.error);
            if (window.UI && UI.toast) UI.toast('تعذّر الحفظ في قاعدة البيانات: ' + ((res && res.error) || ''), 'bad', 8000);
            return false;
          }
        }
        this.snapshot();
        this.emit('save');
        return true;
      } catch (e) {
        console.error(e);
        if (window.UI && UI.toast) UI.toast('خطأ في الحفظ: ' + e.message, 'bad', 8000);
        return false;
      }
    }

    try {
      const raw = JSON.stringify(this.data);
      localStorage.setItem(DB_KEY, raw);
      try { localStorage.setItem(DB_MIRROR, raw); } catch (e) {}
      this.emit('save');
      return true;
    } catch (e) {
      console.error('فشل الحفظ', e);
      if (window.UI && UI.toast) UI.toast('تعذّر حفظ البيانات على الجهاز. اعمل نسخة احتياطية فوراً.', 'bad', 8000);
      return false;
    }
  },

  create(shopName, adminName, adminUser, adminPass) {
    const salt = uid('salt');
    return hashPass(adminPass, salt).then((hash) => {
      this.data = seedData(shopName, adminName, adminUser, hash, salt);
      this._snap = {};
      this._snapSettings = '';
      this.save();
      return this.data;
    });
  },

  replaceAll(obj) {
    this.data = this.migrate(obj);
    this._snap = {};
    this._snapSettings = '';
    this.save();
  },

  /* ---------- سجل التعديلات ---------- */
  audit(action, entity, entityId, before, after, note) {
    const u = App.currentUser();
    this.data.audit.unshift({
      id: uid('aud'), at: nowISO(),
      userId: u ? u.id : null, userName: u ? u.name : 'النظام',
      action, entity, entityId: entityId || null,
      before: before == null ? null : JSON.parse(JSON.stringify(before)),
      after: after == null ? null : JSON.parse(JSON.stringify(after)),
      note: note || ''
    });
    if (this.data.audit.length > 3000) this.data.audit.length = 3000;
  },

  /* ---------- وصول ---------- */
  service(id) { return this.data.services.find((s) => s.id === id); },
  barber(id) { return this.data.barbers.find((b) => b.id === id); },
  product(id) { return this.data.products.find((p) => p.id === id); },
  customer(id) { return this.data.customers.find((c) => c.id === id); },

  activeServices() { return this.data.services.filter((s) => s.active !== false); },
  activeBarbers() { return this.data.barbers.filter((b) => b.active !== false); },
  activeProducts() { return this.data.products.filter((p) => p.active !== false); },

  /* ---------- رقم الفاتورة (لا تكرار) ---------- */
  nextInvoiceNumber() {
    let n = this.data.counters.invoice || 1;
    const used = new Set(this.data.invoices.map((i) => i.number));
    let guard = 0;
    while (used.has(this.numberString(n)) && guard < 100000) { n++; guard++; }
    return this.numberString(n);
  },
  numberString(n) {
    const pre = this.data.settings.invoicePrefix || 'INV';
    return pre + '-' + String(n).padStart(5, '0');
  },

  /* ---------- حساب سطر الفاتورة ---------- */
  lineNet(line) {
    const gross = r2(num(line.price) * num(line.qty || 1));
    return r2(gross - num(line.discount || 0));
  },
  lineCommission(line) {
    if (!line.barberId) return 0;
    const type = line.commissionType || 'none';
    const val = num(line.commissionValue || 0);
    if (type === 'percent') return r2(this.lineNet(line) * val / 100);
    if (type === 'fixed') return r2(val * num(line.qty || 1));
    return 0;
  },
  lineCost(line) {
    if (line.kind !== 'product') return 0;
    return r2(num(line.cost || 0) * num(line.qty || 1));
  },
  invoiceSubtotal(lines) {
    return r2(lines.reduce((a, l) => a + num(l.price) * num(l.qty || 1), 0));
  },
  invoiceLinesNet(lines) {
    return r2(lines.reduce((a, l) => a + this.lineNet(l), 0));
  },

  /* ---------- الفواتير النشطة ---------- */
  invoicesBetween(fromKey, toKey, includeVoid) {
    return this.data.invoices.filter((i) => {
      const k = dayKey(i.createdAt);
      if (k < fromKey || k > toKey) return false;
      if (!includeVoid && i.status === 'void') return false;
      return true;
    });
  },
  invoicesOn(key, includeVoid) { return this.invoicesBetween(key, key, includeVoid); },

  expensesBetween(fromKey, toKey) {
    return this.data.expenses.filter((e) => { const k = dayKey(e.createdAt); return k >= fromKey && k <= toKey; });
  },
  treasuryBetween(fromKey, toKey) {
    return this.data.treasury.filter((t) => { const k = dayKey(t.createdAt); return k >= fromKey && k <= toKey; });
  },

  /* ---------- إحصاءات فترة ---------- */
  stats(fromKey, toKey) {
    const invs = this.invoicesBetween(fromKey, toKey, false);
    const voided = this.data.invoices.filter((i) => {
      const k = dayKey(i.createdAt); return k >= fromKey && k <= toKey && i.status === 'void';
    });
    let sales = 0, discounts = 0, servicesCount = 0, productsCount = 0, commission = 0, productCost = 0;
    let cash = 0, wallet = 0, card = 0;
    const byBarber = {}, byService = {}, byCashier = {};
    invs.forEach((inv) => {
      sales += num(inv.total);
      discounts += num(inv.discountTotal || 0);
      const pm = inv.payment;
      if (pm === 'cash') cash += num(inv.total);
      else if (pm === 'wallet') wallet += num(inv.total);
      else if (pm === 'card') card += num(inv.total);
      (inv.lines || []).forEach((l) => {
        const net = this.lineNet(l);
        if (l.kind === 'service') servicesCount += num(l.qty || 1);
        else { productsCount += num(l.qty || 1); productCost += this.lineCost(l); }
        const c = num(l.commissionAmount || 0);
        commission += c;
        if (l.barberId) {
          const b = byBarber[l.barberId] || (byBarber[l.barberId] = { barberId: l.barberId, name: l.barberName || '—', count: 0, revenue: 0, commission: 0 });
          if (l.kind === 'service') b.count += num(l.qty || 1);
          b.revenue += net; b.commission += c;
        }
        const sk = l.kind + ':' + (l.refId || l.name);
        const s = byService[sk] || (byService[sk] = { name: l.name, kind: l.kind, count: 0, revenue: 0 });
        s.count += num(l.qty || 1); s.revenue += net;
      });
      const ck = inv.userName || '—';
      const cc = byCashier[ck] || (byCashier[ck] = { name: ck, count: 0, total: 0 });
      cc.count++; cc.total += num(inv.total);
    });
    const exp = this.expensesBetween(fromKey, toKey);
    let expTotal = 0, purchTotal = 0;
    exp.forEach((e) => { if (e.kind === 'purchase') purchTotal += num(e.amount); else expTotal += num(e.amount); });
    const tr = this.treasuryBetween(fromKey, toKey);
    let deposits = 0, withdrawals = 0;
    tr.forEach((t) => { if (t.kind === 'deposit') deposits += num(t.amount); else withdrawals += num(t.amount); });
    const profit = r2(sales - commission - productCost - expTotal);
    return {
      fromKey, toKey, invoiceCount: invs.length, voidCount: voided.length,
      sales: r2(sales), discounts: r2(discounts), servicesCount, productsCount,
      commission: r2(commission), productCost: r2(productCost),
      expenses: r2(expTotal), purchases: r2(purchTotal), deposits: r2(deposits), withdrawals: r2(withdrawals),
      profit, cash: r2(cash), wallet: r2(wallet), card: r2(card),
      customersCount: new Set(invs.map((i) => i.customerId || i.id)).size,
      byBarber: Object.values(byBarber).sort((a, b) => b.revenue - a.revenue),
      byService: Object.values(byService).sort((a, b) => b.count - a.count),
      byCashier: Object.values(byCashier).sort((a, b) => b.total - a.total),
      invoices: invs
    };
  },

  /* ---------- الخزينة: النقدية المتوقعة ---------- */
  cashExpected(toKey) {
    const opening = num(this.data.settings.openingFloat || 0);
    let expected = opening;
    this.data.invoices.forEach((i) => {
      if (i.status === 'void') return;
      if (dayKey(i.createdAt) > toKey) return;
      if (i.payment === 'cash') expected += num(i.total);
    });
    this.data.expenses.forEach((e) => { if (dayKey(e.createdAt) <= toKey) expected -= num(e.amount); });
    this.data.treasury.forEach((t) => {
      if (dayKey(t.createdAt) > toKey) return;
      expected += (t.kind === 'deposit' ? num(t.amount) : -num(t.amount));
    });
    // تقفيلات سابقة: الرصيد المعدود يصبح نقطة البداية
    const closes = this.data.cashCloses.filter((c) => dayKey(c.createdAt) <= toKey).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    if (closes.length) {
      const last = closes[closes.length - 1];
      const lastKey = dayKey(last.createdAt);
      let e2 = num(last.counted);
      this.data.invoices.forEach((i) => {
        if (i.status === 'void') return;
        const k = dayKey(i.createdAt);
        if (k > lastKey && k <= toKey && i.payment === 'cash') e2 += num(i.total);
      });
      this.data.expenses.forEach((e) => { const k = dayKey(e.createdAt); if (k > lastKey && k <= toKey) e2 -= num(e.amount); });
      this.data.treasury.forEach((t) => {
        const k = dayKey(t.createdAt);
        if (k > lastKey && k <= toKey) e2 += (t.kind === 'deposit' ? num(t.amount) : -num(t.amount));
      });
      expected = r2(e2);
    }
    return r2(expected);
  },

  /* ---------- عميل: إجمالي وعدد الزيارات ---------- */
  customerStats(customerId) {
    const invs = this.data.invoices.filter((i) => i.customerId === customerId && i.status !== 'void')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      visits: invs.length,
      total: r2(invs.reduce((a, i) => a + num(i.total), 0)),
      last: invs.length ? invs[0].createdAt : null,
      invoices: invs
    };
  },

  lowStock() {
    return this.data.products.filter((p) => p.active !== false && num(p.qty) <= num(p.lowStock));
  }
};
