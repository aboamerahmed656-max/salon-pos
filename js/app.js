/* ============================================================
   app.js — التشغيل، الدخول، الصلاحيات، التنقل
   ============================================================ */
const NAV = [
  { id: 'dashboard', label: 'لوحة التحكم', icon: 'dashboard', perm: 'dashboard' },
  { id: 'cashier', label: 'الكاشير', icon: 'cashier', perm: 'cashier' },
  { id: 'invoices', label: 'الفواتير', icon: 'invoices', perm: 'invoices' },
  { id: 'customers', label: 'العملاء', icon: 'customers', perm: 'customers' },
  { id: 'inventory', label: 'المخزون', icon: 'inventory', perm: 'inventory' },
  { id: 'treasury', label: 'الخزينة والمصروفات', icon: 'treasury', perm: 'treasury' },
  { id: 'services', label: 'الخدمات والأسعار', icon: 'services', perm: 'manage' },
  { id: 'barbers', label: 'الحلاقين والعمولات', icon: 'barbers', perm: 'manage' },
  { id: 'reports', label: 'التقارير', icon: 'reports', perm: 'reports' },
  { id: 'users', label: 'المستخدمون', icon: 'users', perm: 'users' },
  { id: 'audit', label: 'سجل التعديلات', icon: 'audit', perm: 'audit' },
  { id: 'settings', label: 'الإعدادات والنسخ', icon: 'settings', perm: 'settings' }
];

const ROLE_PERMS = {
  admin: ['dashboard', 'cashier', 'invoices', 'customers', 'inventory', 'treasury', 'manage', 'reports', 'users', 'audit', 'settings', 'void', 'profit'],
  cashier: ['cashier', 'invoices', 'customers', 'inventory', 'treasury']
};

const App = {
  session: null,
  currentView: 'cashier',
  _clockTimer: null,

  currentUser() {
    if (!this.session) return null;
    return (Store.data.users || []).find((u) => u.id === this.session.userId) || null;
  },
  can(perm) {
    const u = this.currentUser();
    if (!u) return false;
    return (ROLE_PERMS[u.role] || []).includes(perm);
  },

  /* ---------- الجلسة ---------- */
  saveSession(userId) {
    this.session = { userId, at: nowISO() };
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(this.session)); } catch (e) {}
  },
  loadSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      const u = (Store.data.users || []).find((x) => x.id === s.userId && x.active !== false);
      if (!u) return null;
      this.session = s;
      return s;
    } catch (e) { return null; }
  },
  logout() {
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
    this.session = null;
    document.getElementById('shell').classList.add('hidden');
    document.getElementById('authScreen').classList.remove('hidden');
    document.getElementById('loginPass').value = '';
    if (this._clockTimer) clearInterval(this._clockTimer);
  },

  /* ---------- التنقل ---------- */
  navigate(view, opts) {
    if (!view) view = 'cashier';
    const allowed = NAV.filter((n) => this.can(n.perm)).map((n) => n.id);
    if (!allowed.includes(view)) view = allowed[0] || 'cashier';
    this.currentView = view;
    if (location.hash !== '#/' + view) {
      history.replaceState(null, '', '#/' + view);
    }
    this.renderView(opts);
  },

  renderView(opts) {
    const el = document.getElementById('view');
    if (!el) return;
    el.innerHTML = '';
    const navItem = NAV.find((n) => n.id === this.currentView);
    document.getElementById('viewTitle').textContent = navItem ? navItem.label : '';
    this.buildNav();
    const map = {
      dashboard: () => Dashboard.render(el),
      cashier: () => Cashier.render(el, opts),
      invoices: () => Manage.renderInvoices(el),
      customers: () => Manage.renderCustomers(el),
      inventory: () => Manage.renderInventory(el),
      treasury: () => Manage.renderTreasury(el),
      services: () => Manage.renderServices(el),
      barbers: () => Manage.renderBarbers(el),
      reports: () => Reports.render(el),
      users: () => Manage.renderUsers(el),
      audit: () => Manage.renderAudit(el),
      settings: () => Manage.renderSettings(el)
    };
    const fn = map[this.currentView];
    if (fn) {
      try { fn(); } catch (e) {
        console.error(e);
        el.innerHTML = '<div class="empty">حصل خطأ في عرض الشاشة. حدّث الصفحة.</div>';
      }
    }
    document.getElementById('viewSub').textContent = this.subFor(this.currentView);
    const side = document.querySelector('.sidebar');
    if (side) side.classList.remove('open');
    const scrim = document.querySelector('.scrim');
    if (scrim) scrim.remove();
    el.scrollIntoView({ block: 'start' });
    window.scrollTo(0, 0);
  },

  subFor(v) {
    const u = this.currentUser();
    const map = {
      dashboard: 'نظرة سريعة على النهارده',
      cashier: 'فاتورة جديدة — اختار الحلاق والخدمة',
      invoices: 'كل الفواتير — اضغط على فاتورة للتفاصيل',
      customers: 'بيانات العملاء وسجل زياراتهم',
      inventory: 'المنتجات والكميات وتنبيه المخزون',
      treasury: 'المصروفات والمشتريات والإيداعات وتقفيل الخزنة',
      services: 'الخدمات والأسعار والمدة والعمولة',
      barbers: 'الحلاقين والعمولات والحضور',
      reports: 'تقارير المبيعات والأرباح والعمولات',
      users: 'حسابات المدير والكاشير',
      audit: 'كل تعديل قام به المدير',
      settings: 'بيانات الصالون والنسخ الاحتياطي'
    };
    return (map[v] || '') + (u && u.role === 'cashier' ? ' · ' + u.name : '');
  },

  buildNav() {
    const nav = document.getElementById('nav');
    if (!nav) return;
    nav.innerHTML = NAV.filter((n) => this.can(n.perm)).map((n) => {
      let badge = '';
      if (n.id === 'inventory') {
        const low = Store.lowStock().length;
        if (low) badge = `<span class="badge">${low}</span>`;
      }
      return `<button type="button" class="nav-item ${this.currentView === n.id ? 'active' : ''}" data-nav="${n.id}">
        <span class="ico">${icon(n.icon)}</span><span>${n.label}</span>${badge}</button>`;
    }).join('');
    nav.querySelectorAll('[data-nav]').forEach((b) => {
      b.addEventListener('click', () => this.navigate(b.dataset.nav));
    });
  },

  /* ---------- الدخول ---------- */
  async doLogin(user, pass) {
    const u = (Store.data.users || []).find((x) => x.username.toLowerCase() === String(user).trim().toLowerCase());
    if (!u) return { ok: false, msg: 'اسم المستخدم غير موجود' };
    if (u.active === false) return { ok: false, msg: 'الحساب موقوف. كلّم المدير.' };
    const h = await hashPass(pass, u.salt);
    if (h !== u.passHash) return { ok: false, msg: 'كلمة السر غلط' };
    this.saveSession(u.id);
    return { ok: true, user: u };
  },

  enterApp() {
    const u = this.currentUser();
    if (!u) { this.logout(); return; }
    document.getElementById('authScreen').classList.add('hidden');
    document.getElementById('setupScreen').classList.add('hidden');
    document.getElementById('shell').classList.remove('hidden');
    document.getElementById('brandShop').textContent = Store.data.settings.shopName || 'صالون';
    document.getElementById('brandRole').textContent = (u.role === 'admin' ? 'مدير' : 'كاشير') + ' · ' + u.name;
    document.title = (Store.data.settings.shopName || 'صالون') + ' — نظام الكاشير والإدارة';
    this.wireShell();
    const hash = (location.hash || '').replace('#/', '');
    const start = hash && NAV.some((n) => n.id === hash) ? hash : (u.role === 'cashier' ? 'cashier' : 'dashboard');
    this.navigate(start);
    this.startClock();
    this.updateNet();
  },

  startClock() {
    const el = document.getElementById('clock');
    const tick = () => {
      const d = new Date();
      el.textContent = fmtDateFull(dayKey(d)) + ' · ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    };
    tick();
    if (this._clockTimer) clearInterval(this._clockTimer);
    this._clockTimer = setInterval(tick, 30000);
  },

  updateNet() {
    const el = document.getElementById('netState');
    if (!el) return;
    if (window.api && window.api.isDesktop) {
      el.className = 'net-state';
      el.innerHTML = '<span class="net-dot"></span>البيانات محفوظة على الجهاز';
      return;
    }
    const on = navigator.onLine;
    el.className = 'net-state' + (on ? '' : ' offline');
    el.innerHTML = `<span class="net-dot"></span>${on ? 'متصل' : 'بدون إنترنت — البرنامج شغال عادي'}`;
  },

  wireShell() {
    if (this._wired) return;
    this._wired = true;
    document.getElementById('logoutBtn').addEventListener('click', async () => {
      const ok = await UI.confirm('تسجيل الخروج؟', { yes: 'خروج' });
      if (ok) App.logout();
    });
    document.getElementById('quickSaleBtn').addEventListener('click', () => App.navigate('cashier'));

    const topbar = document.querySelector('.topbar');
    const menu = document.createElement('button');
    menu.type = 'button';
    menu.className = 'btn btn-ghost btn-sm menu-btn';
    menu.innerHTML = icon('audit', 16);
    menu.setAttribute('aria-label', 'القائمة');
    menu.addEventListener('click', () => {
      const side = document.querySelector('.sidebar');
      side.classList.add('open');
      let scrim = document.querySelector('.scrim');
      if (!scrim) {
        scrim = document.createElement('div');
        scrim.className = 'scrim';
        document.body.appendChild(scrim);
      }
      scrim.addEventListener('click', () => { side.classList.remove('open'); scrim.remove(); });
    });
    topbar.prepend(menu);

    window.addEventListener('online', () => this.updateNet());
    window.addEventListener('offline', () => this.updateNet());
    window.addEventListener('hashchange', () => {
      const v = (location.hash || '').replace('#/', '');
      if (v && v !== this.currentView) this.navigate(v);
    });
  },

  registerSW() {
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW', e));
      });
    }
  },

  /* ---------- التشغيل ---------- */
  boot() {
    this.registerSW();
    const has = Store.load();
    if (!has || !Store.data.users.length) {
      document.getElementById('setupScreen').classList.remove('hidden');
      document.getElementById('setupForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const shop = document.getElementById('setupShop').value.trim();
        const name = document.getElementById('setupName').value.trim();
        const user = document.getElementById('setupUser').value.trim();
        const p1 = document.getElementById('setupPass').value;
        const p2 = document.getElementById('setupPass2').value;
        const err = document.getElementById('setupError');
        const fail = (m) => { err.textContent = m; err.classList.remove('hidden'); };
        if (!shop || !name || !user) return fail('كمّل كل البيانات');
        if (p1.length < 4) return fail('كلمة السر ٤ حروف على الأقل');
        if (p1 !== p2) return fail('كلمتا السر غير متطابقتين');
        await Store.create(shop, name, user, p1);
        App.saveSession(Store.data.users[0].id);
        App.enterApp();
        UI.toast('تمام، البرنامج جاهز. فيه بيانات تجريبية تعدّلها من الخدمات والحلاقين.', 'ok', 7000);
      });
      return;
    }

    document.getElementById('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = document.getElementById('loginError');
      const u = document.getElementById('loginUser').value;
      const p = document.getElementById('loginPass').value;
      const res = await App.doLogin(u, p);
      if (!res.ok) { err.textContent = res.msg; err.classList.remove('hidden'); return; }
      err.classList.add('hidden');
      document.getElementById('loginPass').value = '';
      App.enterApp();
    });

    if (this.loadSession()) {
      this.enterApp();
    } else {
      document.getElementById('authScreen').classList.remove('hidden');
      const first = Store.data.users.find((u) => u.role === 'admin');
      document.getElementById('loginHint').textContent = first
        ? 'اسم مستخدم المدير: ' + first.username
        : '';
      document.getElementById('loginUser').focus();
    }
  }
};

document.addEventListener('DOMContentLoaded', () => App.boot());
