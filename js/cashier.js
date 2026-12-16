/* ============================================================
   cashier.js — شاشة الكاشير: فاتورة سريعة
   ============================================================ */
const Cashier = {
  state: null,
  _busy: false,
  _token: null,
  _tab: 'service',

  reset() {
    this.state = {
      lines: [],
      barberId: (Store.activeBarbers()[0] || {}).id || null,
      customerId: null,
      discount: 0,
      payment: 'cash',
      paid: '',
      note: ''
    };
    this._token = uid('tok');
  },

  subtotal() { return Store.invoiceSubtotal(this.state.lines); },
  linesNet() { return Store.invoiceLinesNet(this.state.lines); },
  total() { return Math.max(0, r2(this.linesNet() - num(this.state.discount))); },
  change() {
    if (this.state.payment !== 'cash') return 0;
    const paid = this.state.paid === '' ? this.total() : num(this.state.paid);
    return r2(paid - this.total());
  },

  commissionPreview() {
    return r2(this.state.lines.reduce((a, l) => a + Store.lineCommission(l), 0));
  },

  /* ---------- إضافة أصناف ---------- */
  addService(svcId) {
    const s = Store.service(svcId);
    if (!s) return;
    const b = Store.barber(this.state.barberId);
    const cType = s.commissionType || (b ? b.commissionType : '') || 'none';
    const cVal = s.commissionType ? num(s.commissionValue) : (b ? num(b.commissionValue) : 0);
    const existing = this.state.lines.find((l) => l.kind === 'service' && l.refId === s.id && l.barberId === (b ? b.id : null) && !l.discount);
    if (existing) { existing.qty += 1; this.renderPanel(); return; }
    this.state.lines.push({
      id: uid('ln'), kind: 'service', refId: s.id, name: s.name,
      price: num(s.price), qty: 1, discount: 0,
      barberId: b ? b.id : null, barberName: b ? b.name : 'بدون حلاق',
      commissionType: cType, commissionValue: cVal, cost: 0
    });
    this.renderPanel();
  },

  addProduct(prdId) {
    const p = Store.product(prdId);
    if (!p) return;
    const existing = this.state.lines.find((l) => l.kind === 'product' && l.refId === p.id);
    const inCart = existing ? existing.qty : 0;
    if (inCart + 1 > num(p.qty)) { UI.toast('الكمية المتاحة في المخزون: ' + num(p.qty), 'bad'); return; }
    if (existing) { existing.qty += 1; this.renderPanel(); return; }
    this.state.lines.push({
      id: uid('ln'), kind: 'product', refId: p.id, name: p.name,
      price: num(p.salePrice), qty: 1, discount: 0,
      barberId: null, barberName: '—', commissionType: 'none', commissionValue: 0, cost: num(p.costPrice)
    });
    this.renderPanel();
  },

  setQty(lineId, delta) {
    const l = this.state.lines.find((x) => x.id === lineId);
    if (!l) return;
    const next = num(l.qty) + delta;
    if (next <= 0) { this.removeLine(lineId); return; }
    if (l.kind === 'product') {
      const p = Store.product(l.refId);
      if (p && next > num(p.qty)) { UI.toast('الكمية المتاحة في المخزون: ' + num(p.qty), 'bad'); return; }
    }
    l.qty = next;
    this.renderPanel();
  },

  removeLine(lineId) {
    this.state.lines = this.state.lines.filter((l) => l.id !== lineId);
    this.renderPanel();
  },

  setLineBarber(lineId, barberId) {
    const l = this.state.lines.find((x) => x.id === lineId);
    if (!l) return;
    const b = Store.barber(barberId);
    l.barberId = b ? b.id : null;
    l.barberName = b ? b.name : 'بدون حلاق';
    if (b) {
      const s = Store.service(l.refId);
      l.commissionType = (s && s.commissionType) ? s.commissionType : b.commissionType;
      l.commissionValue = (s && s.commissionType) ? num(s.commissionValue) : num(b.commissionValue);
    } else { l.commissionType = 'none'; l.commissionValue = 0; }
    this.renderPanel();
  },

  setLineDiscount(lineId, v) {
    const l = this.state.lines.find((x) => x.id === lineId);
    if (!l) return;
    const d = Math.max(0, Math.min(num(v), num(l.price) * num(l.qty)));
    l.discount = r2(d);
    this.refreshNumbers();
  },

  /* ---------- العميل ---------- */
  pickCustomer() {
    const custs = Store.data.customers;
    const m = UI.modal({
      title: 'اختيار عميل',
      body: `
        <div class="field"><label>بحث بالاسم أو التليفون</label>
          <input id="csSearch" autocomplete="off" placeholder="اكتب أول حروف..."></div>
        <div id="csList" style="max-height:340px;overflow:auto"></div>`,
      footer: `<button class="btn btn-gold" id="csNew" type="button">+ عميل جديد</button>
               <button class="btn" data-close type="button">إلغاء</button>`,
      onMount: (api) => {
        const list = api.el.querySelector('#csList');
        const draw = (q) => {
          q = (q || '').trim();
          const rows = custs.filter((c) => !q || (c.name || '').includes(q) || (c.phone || '').includes(q)).slice(0, 60);
          if (!rows.length) { list.innerHTML = '<div class="empty">لا يوجد عميل بهذا الاسم</div>'; return; }
          list.innerHTML = rows.map((c) => {
            const st = Store.customerStats(c.id);
            return `<button type="button" class="nav-item" data-pick="${c.id}" style="width:100%;justify-content:flex-start;text-align:right">
              <span style="flex:1"><strong>${esc(c.name)}</strong><br><span class="small muted">${esc(c.phone || 'بدون رقم')} · ${st.visits} زيارة</span></span>
              <span class="small muted">${fmtEGP(st.total)}</span></button>`;
          }).join('');
          list.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
            this.state.customerId = b.dataset.pick; api.close(); this.renderPanel();
          }));
        };
        draw('');
        api.el.querySelector('#csSearch').addEventListener('input', (e) => draw(e.target.value));
        api.el.querySelector('#csSearch').focus();
        api.el.querySelector('#csNew').addEventListener('click', () => { api.close(); this.newCustomer(); });
      }
    });
    return m;
  },

  newCustomer() {
    const m = UI.modal({
      title: 'عميل جديد',
      body: `
        <div class="field"><label>الاسم</label><input id="ncName" autocomplete="off"></div>
        <div class="field"><label>رقم التليفون</label><input id="ncPhone" inputmode="tel" autocomplete="off"></div>
        <div class="field"><label>ملاحظات</label><textarea id="ncNotes"></textarea></div>`,
      footer: `<button class="btn btn-gold" id="ncSave" type="button">حفظ واختيار</button>
               <button class="btn" data-close type="button">إلغاء</button>`,
      onMount: (api) => {
        api.el.querySelector('#ncName').focus();
        api.el.querySelector('#ncSave').addEventListener('click', () => {
          const name = api.el.querySelector('#ncName').value.trim();
          const phone = api.el.querySelector('#ncPhone').value.trim();
          if (!name) { UI.toast('اكتب اسم العميل', 'bad'); return; }
          const c = { id: uid('cus'), name, phone, notes: api.el.querySelector('#ncNotes').value.trim(), createdAt: nowISO() };
          Store.data.customers.unshift(c);
          Store.audit('create', 'customer', c.id, null, c);
          Store.save();
          this.state.customerId = c.id;
          api.close();
          this.renderPanel();
          UI.toast('تمت إضافة العميل', 'ok');
        });
      }
    });
    return m;
  },

  /* ---------- العرض ---------- */
  render(el, opts) {
    if (!this.state) this.reset();
    if (!Store.activeServices().length && !Store.data.services.length) {
      el.innerHTML = '<div class="card"><div class="empty">مفيش خدمات متسجلة. أضف الخدمات والأسعار الأول.</div></div>';
      const b = document.createElement('div');
      b.style.textAlign = 'center';
      b.innerHTML = '<button class="btn btn-gold" type="button">الخدمات والأسعار</button>';
      b.querySelector('button').addEventListener('click', () => App.navigate('services'));
      el.querySelector('.empty').appendChild(b);
      return;
    }
    el.innerHTML = `
      <div class="cashier">
        <div class="cashier-left">
          <div class="card">
            <div class="card-head">
              <h3>الحلاق المسؤول عن الخدمة</h3>
              <span class="sub">يتحدد لكل سطر في الفاتورة</span>
            </div>
            <div class="barber-strip" id="barberStrip"></div>
          </div>
          <div class="card">
            <div class="svc-tabs">
              <button class="svc-tab ${this._tab === 'service' ? 'on' : ''}" data-tab="service" type="button">الخدمات</button>
              <button class="svc-tab ${this._tab === 'product' ? 'on' : ''}" data-tab="product" type="button">المنتجات</button>
            </div>
            <div class="svc-grid" id="svcGrid"></div>
          </div>
        </div>
        <div class="cashier-right">
          <div class="card" id="custCard"></div>
          <div class="card">
            <div class="card-head">
              <h3>الفاتورة</h3>
              <span class="sub" id="invNo">رقم مؤقت</span>
            </div>
            <div class="lines" id="invLines"></div>
            <div style="margin-top:14px" id="totalsBox"></div>
            <div class="field" style="margin-top:12px">
              <label>طريقة الدفع</label>
              <div class="pay-methods" id="payMethods"></div>
            </div>
            <div id="paidBox"></div>
            <div style="margin-top:12px" id="changeBox"></div>
            <button class="btn btn-gold btn-lg btn-block" id="saveBtn" type="button" style="margin-top:14px">حفظ الفاتورة</button>
            <button class="btn btn-ghost btn-block" id="clearBtn" type="button" style="margin-top:8px">إلغاء الفاتورة الحالية</button>
          </div>
        </div>
      </div>`;

    el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { this._tab = b.dataset.tab; this.renderPanel(); }));
    el.querySelector('#saveBtn').addEventListener('click', () => this.save());
    el.querySelector('#clearBtn').addEventListener('click', async () => {
      if (!this.state.lines.length) { this.reset(); this.renderPanel(); return; }
      if (await UI.confirm('إلغاء الفاتورة الحالية ومسح كل الأسطر؟', { danger: true, yes: 'مسح' })) { this.reset(); this.renderPanel(); }
    });
    this.renderPanel();
    if (opts && opts.focus) {
      const f = el.querySelector('#paidInput'); if (f) f.focus();
    }
  },

  renderPanel() {
    const root = document.querySelector('.cashier');
    if (!root) return;

    /* شريط الحلاقين */
    const strip = root.querySelector('#barberStrip');
    const barbers = Store.activeBarbers();
    if (!barbers.length) {
      strip.innerHTML = '<span class="chip">مفيش حلاقين. أضف الحلاقين من «الحلاقين والعمولات»</span>';
    } else {
      strip.innerHTML = barbers.map((b) => `
        <button type="button" class="barber-chip ${this.state.barberId === b.id ? 'on' : ''}" data-barber="${b.id}">
          ${esc(b.name)} <span class="small" style="opacity:.7">${b.commissionType === 'percent' ? '<span dir="ltr">' + num(b.commissionValue) + '%</span>' : b.commissionType === 'fixed' ? fmtMoney(b.commissionValue) + ' ج.م' : 'بدون عمولة'}</span>
        </button>`).join('');
      strip.querySelectorAll('[data-barber]').forEach((b) => b.addEventListener('click', () => { this.state.barberId = b.dataset.barber; this.renderPanel(); }));
    }

    /* شبكة الخدمات */
    const grid = root.querySelector('#svcGrid');
    if (this._tab === 'service') {
      const svcs = Store.activeServices();
      grid.innerHTML = svcs.length ? svcs.map((s) => `
        <button type="button" class="svc-btn" data-svc="${s.id}">
          <span class="n">${esc(s.name)}</span>
          <span class="p">${fmtMoney(s.price)}</span>
          <span class="d">${num(s.duration) ? num(s.duration) + ' دقيقة' : ''}</span>
        </button>`).join('') : '<div class="empty">لا توجد خدمات</div>';
      grid.querySelectorAll('[data-svc]').forEach((b) => b.addEventListener('click', () => this.addService(b.dataset.svc)));
    } else {
      const prods = Store.activeProducts();
      grid.innerHTML = prods.length ? prods.map((p) => `
        <button type="button" class="svc-btn prod" data-prd="${p.id}" ${num(p.qty) <= 0 ? 'disabled style="opacity:.45"' : ''}>
          <span class="n">${esc(p.name)}</span>
          <span class="p">${fmtMoney(p.salePrice)}</span>
          <span class="d">متاح: ${num(p.qty)} ${esc(p.unit || '')}</span>
        </button>`).join('') : '<div class="empty">لا توجد منتجات</div>';
      grid.querySelectorAll('[data-prd]').forEach((b) => b.addEventListener('click', () => this.addProduct(b.dataset.prd)));
    }

    /* العميل */
    const cust = root.querySelector('#custCard');
    const c = this.state.customerId ? Store.customer(this.state.customerId) : null;
    if (c) {
      const st = Store.customerStats(c.id);
      cust.innerHTML = `
        <div class="card-head"><h3>العميل</h3>
          <button class="icon-btn" id="custClear" type="button" title="إزالة">✕</button></div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
          <div><strong>${esc(c.name)}</strong><div class="small muted">${esc(c.phone || 'بدون رقم')}</div></div>
          <div class="small muted" style="text-align:left">${st.visits} زيارة<br>${fmtEGP(st.total)}</div>
        </div>`;
      cust.querySelector('#custClear').addEventListener('click', () => { this.state.customerId = null; this.renderPanel(); });
    } else {
      cust.innerHTML = `
        <div class="card-head"><h3>العميل</h3><span class="sub">اختياري</span></div>
        <div style="display:flex;gap:8px">
          <button class="btn btn-block" id="custPick" type="button">اختيار عميل</button>
          <button class="btn btn-ghost" id="custNew" type="button">+ جديد</button>
        </div>`;
      cust.querySelector('#custPick').addEventListener('click', () => this.pickCustomer());
      cust.querySelector('#custNew').addEventListener('click', () => this.newCustomer());
    }

    /* الأسطر */
    const lines = root.querySelector('#invLines');
    if (!this.state.lines.length) {
      lines.innerHTML = '<div class="empty" style="padding:22px 10px">اضغط على خدمة أو منتج لإضافته</div>';
    } else {
      lines.innerHTML = this.state.lines.map((l) => `
        <div class="line">
          <div class="line-main">
            <div class="line-title">
              <span>${esc(l.name)}</span>
              ${l.kind === 'product' ? '<span class="tag tag-info">منتج</span>' : ''}
            </div>
            <div class="line-meta">
              ${l.kind === 'service' ? `
                <select data-linebarber="${l.id}" aria-label="الحلاق">
                  ${Store.activeBarbers().map((b) => `<option value="${b.id}" ${l.barberId === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}
                  <option value="" ${!l.barberId ? 'selected' : ''}>بدون حلاق</option>
                </select>` : ''}
              <span class="qty-ctl">
                <button type="button" data-qminus="${l.id}">−</button>
                <span>${num(l.qty)}</span>
                <button type="button" data-qplus="${l.id}">+</button>
              </span>
              <span class="small">× ${fmtMoney(l.price)}</span>
              <span class="small muted">خصم
                <input data-linedisc="${l.id}" value="${l.discount ? l.discount : ''}" inputmode="decimal"
                  style="width:46px;background:var(--bg-2);border:1px solid var(--line);border-radius:5px;padding:1px 4px;font-size:11px;color:var(--text)">
              </span>
            </div>
          </div>
          <div class="line-right">
            <span class="line-total" data-linetotal="${l.id}">${fmtMoney(Store.lineNet(l))}</span>
            <button class="icon-btn" data-lnremove="${l.id}" type="button" title="حذف">✕</button>
          </div>
        </div>`).join('');
      lines.querySelectorAll('[data-qplus]').forEach((b) => b.addEventListener('click', () => this.setQty(b.dataset.qplus, 1)));
      lines.querySelectorAll('[data-qminus]').forEach((b) => b.addEventListener('click', () => this.setQty(b.dataset.qminus, -1)));
      lines.querySelectorAll('[data-lnremove]').forEach((b) => b.addEventListener('click', () => this.removeLine(b.dataset.lnremove)));
      lines.querySelectorAll('[data-linebarber]').forEach((s) => s.addEventListener('change', () => this.setLineBarber(s.dataset.linebarber, s.value)));
      lines.querySelectorAll('[data-linedisc]').forEach((i) => i.addEventListener('input', () => this.setLineDiscount(i.dataset.linedisc, i.value)));
    }

    /* طريقة الدفع */
    const pay = root.querySelector('#payMethods');
    const methods = [['cash', 'cash', 'نقدي'], ['wallet', 'wallet', 'محفظة'], ['card', 'card', 'بطاقة']];
    pay.innerHTML = methods.map(([k, ico, label]) => `
      <button type="button" class="pay-btn ${this.state.payment === k ? 'on' : ''}" data-pay="${k}">
        <span class="pi">${icon(ico, 20)}</span><span>${label}</span></button>`).join('');
    pay.querySelectorAll('[data-pay]').forEach((b) => b.addEventListener('click', () => {
      this.state.payment = b.dataset.pay;
      this.state.paid = '';
      this.renderPanel();
    }));

    root.querySelector('#invNo').textContent = 'التالي: ' + Store.nextInvoiceNumber();
    this.refreshNumbers();
  },

  refreshNumbers() {
    const root = document.querySelector('.cashier');
    if (!root) return;
    const total = this.total();
    const sub = this.subtotal();
    const net = this.linesNet();

    this.state.lines.forEach((l) => {
      const el = root.querySelector('[data-linetotal="' + l.id + '"]');
      if (el) el.textContent = fmtMoney(Store.lineNet(l));
    });

    const box = root.querySelector('#totalsBox');
    if (box) {
      box.innerHTML = `
        <div class="totals">
          <div class="tot-row"><span>الإجمالي قبل الخصم</span><b>${fmtEGP(sub)}</b></div>
          ${net !== sub ? `<div class="tot-row"><span>خصم على الأسطر</span><b>− ${fmtEGP(sub - net)}</b></div>` : ''}
          <div class="tot-row">
            <span>خصم على الفاتورة</span>
            <span style="display:flex;align-items:center;gap:6px">
              <input id="invDisc" value="${this.state.discount ? this.state.discount : ''}" inputmode="decimal"
                style="width:70px;background:var(--bg-2);border:1px solid var(--line);border-radius:6px;padding:3px 7px;font-size:12px;color:var(--text);text-align:left">
              <b>${this.state.discount ? '− ' + fmtEGP(this.state.discount) : '0'}</b>
            </span>
          </div>
          <div class="tot-row grand"><span>الإجمالي</span><b>${fmtEGP(total)}</b></div>
        </div>`;
      const di = box.querySelector('#invDisc');
      di.addEventListener('input', () => {
        this.state.discount = Math.max(0, Math.min(num(di.value), this.linesNet()));
        this.refreshNumbers();
        const again = document.querySelector('#invDisc');
        if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
      });
    }

    const paidBox = root.querySelector('#paidBox');
    if (paidBox) {
      if (this.state.payment === 'cash') {
        if (!paidBox.querySelector('#paidInput')) {
          paidBox.innerHTML = `<div class="field" style="margin-top:12px">
            <label>المبلغ المدفوع من العميل</label>
            <input id="paidInput" inputmode="decimal" value="${this.state.paid}" placeholder="${fmtMoney(total)}">
          </div>`;
          const pi = paidBox.querySelector('#paidInput');
          pi.addEventListener('input', () => { this.state.paid = pi.value; this.refreshChange(); });
          pi.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.save(); });
        }
      } else if (paidBox.innerHTML !== '') { paidBox.innerHTML = ''; }
    }

    this.refreshChange();
  },

  refreshChange() {
    const root = document.querySelector('.cashier');
    if (!root) return;
    const box = root.querySelector('#changeBox');
    if (!box) return;
    if (this.state.payment !== 'cash') { box.innerHTML = ''; return; }
    const ch = this.change();
    box.innerHTML = `<div class="change-box ${ch < 0 ? 'neg' : ''}">
      <span>${ch < 0 ? 'المبلغ ناقص' : 'الباقي للعميل'}</span><b>${fmtEGP(Math.abs(ch))}</b></div>`;
  },

  /* ---------- الحفظ ---------- */
  save() {
    if (this._busy) return;
    const st = this.state;
    if (!st.lines.length) { UI.toast('أضف خدمة أو منتج الأول', 'warn'); return; }
    const total = this.total();
    if (st.payment === 'cash') {
      const paid = st.paid === '' ? total : num(st.paid);
      if (paid < total) { UI.toast('المبلغ المدفوع أقل من الإجمالي', 'bad'); return; }
    }
    // تحقق من المخزون
    for (const l of st.lines) {
      if (l.kind === 'product') {
        const p = Store.product(l.refId);
        if (!p || num(p.qty) < num(l.qty)) {
          UI.toast('المخزون لا يكفي: ' + l.name, 'bad');
          return;
        }
      }
    }

    this._busy = true;
    const btn = document.querySelector('#saveBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'جاري الحفظ...'; }

    try {
      const u = App.currentUser();
      const c = st.customerId ? Store.customer(st.customerId) : null;
      const lines = st.lines.map((l) => ({
        id: l.id, kind: l.kind, refId: l.refId, name: l.name,
        price: num(l.price), qty: num(l.qty), discount: num(l.discount || 0),
        barberId: l.barberId || null, barberName: l.barberName || '',
        commissionType: l.commissionType || 'none',
        commissionValue: num(l.commissionValue || 0),
        commissionAmount: Store.lineCommission(l),
        cost: num(l.cost || 0)
      }));
      const subtotal = Store.invoiceSubtotal(lines);
      const discountTotal = r2(num(st.discount) + lines.reduce((a, l) => a + num(l.discount || 0), 0));
      const net = r2(lines.reduce((a, l) => a + Store.lineNet(l), 0) - num(st.discount));
      const finalTotal = Math.max(0, net);
      const paid = st.payment === 'cash' ? (st.paid === '' ? finalTotal : num(st.paid)) : finalTotal;
      const change = st.payment === 'cash' ? r2(paid - finalTotal) : 0;

      // منع تكرار الفاتورة: نفس التوكن أو نفس الرقم
      const dup = Store.data.invoices.find((i) => i.token === this._token);
      if (dup) { UI.toast('الفاتورة محفوظة بالفعل: ' + dup.number, 'warn'); this._busy = false; this.renderPanel(); return; }

      const number = Store.nextInvoiceNumber();
      if (Store.data.invoices.some((i) => i.number === number)) {
        UI.toast('رقم الفاتورة مستخدم — جرّب تاني', 'bad');
        this._busy = false; if (btn) { btn.disabled = false; btn.textContent = 'حفظ الفاتورة'; }
        return;
      }

      const invoice = {
        id: uid('inv'), number, seq: Store.data.counters.invoice || 1,
        createdAt: nowISO(), token: this._token,
        customerId: c ? c.id : null, customerName: c ? c.name : 'عميل نقدي',
        lines, subtotal: r2(subtotal), discountTotal: r2(discountTotal), total: r2(finalTotal),
        payment: st.payment, paid: r2(paid), change: r2(change),
        userId: u.id, userName: u.name,
        status: 'paid', note: st.note || ''
      };

      // خصم المخزون
      lines.forEach((l) => {
        if (l.kind === 'product') {
          const p = Store.product(l.refId);
          if (p) p.qty = r2(num(p.qty) - num(l.qty));
        }
      });

      Store.data.invoices.unshift(invoice);
      Store.data.counters.invoice = num(Store.data.counters.invoice) + 1;
      Store.audit('sale', 'invoice', invoice.id, null, { number, total: invoice.total });
      const ok = Store.save();
      if (!ok) { UI.toast('تعذّر الحفظ على الجهاز!', 'bad'); }

      this.reset();
      this.renderPanel();
      this.showSaved(invoice);
    } catch (e) {
      console.error(e);
      UI.toast('حصل خطأ أثناء الحفظ: ' + e.message, 'bad');
    } finally {
      this._busy = false;
      const b2 = document.querySelector('#saveBtn');
      if (b2) { b2.disabled = false; b2.textContent = 'حفظ الفاتورة'; }
    }
  },

  showSaved(invoice) {
    const m = UI.modal({
      title: 'تم حفظ الفاتورة ' + invoice.number,
      body: `
        <div style="text-align:center;padding:6px 0 14px">
          <div style="font-size:40px;line-height:1">✓</div>
          <div style="font-size:13px;color:var(--muted);margin-top:6px">الإجمالي</div>
          <div style="font-size:32px;font-weight:800;color:var(--gold-2)">${fmtEGP(invoice.total)}</div>
          ${invoice.payment === 'cash' ? `<div class="change-box" style="margin-top:14px"><span>الباقي للعميل</span><b>${fmtEGP(invoice.change)}</b></div>` : `<div class="small muted" style="margin-top:8px">${View.payLabel(invoice.payment)}</div>`}
        </div>`,
      footer: `<button class="btn btn-gold" id="prBtn" type="button">طباعة الفاتورة</button>
               <button class="btn" data-close type="button">تم</button>`,
      onMount: (api) => {
        api.el.querySelector('#prBtn').addEventListener('click', () => { this.printInvoice(invoice); });
      }
    });
    return m;
  },

  printInvoice(invoice) {
    return Desk.printReceipt(invoice);
  }

};
