/* ============================================================
   treasury.js — الخزينة، المستخدمون، الإعدادات، سجل التعديلات
   ============================================================ */
Object.assign(Manage, {

  /* ================= الخزينة والمصروفات ================= */
  renderTreasury(el) {
    const t = todayKey();
    const st = Store.stats(t, t);
    const expected = Store.cashExpected(t);
    const closes = Store.data.cashCloses.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 10);

    el.innerHTML = `
      <div class="grid stat-grid" style="margin-bottom:16px">
        ${View.stat('النقدية المتوقعة في الخزنة', fmtMoney(expected), { unit: 'ج.م', tone: 'blue', foot: 'نقدي + إيداعات − مصروفات' })}
        ${View.stat('إيراد اليوم', fmtMoney(st.sales), { unit: 'ج.م', foot: 'نقدي ' + fmtMoney(st.cash) + ' · محفظة ' + fmtMoney(st.wallet) + ' · بطاقة ' + fmtMoney(st.card) })}
        ${View.stat('مصروفات اليوم', fmtMoney(st.expenses), { unit: 'ج.م', tone: 'red' })}
        ${View.stat('مشتريات اليوم', fmtMoney(st.purchases), { unit: 'ج.م', tone: 'red' })}
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px">
        <button class="btn btn-gold" id="btnExpense" type="button">+ مصروف</button>
        <button class="btn" id="btnMove" type="button">+ إيداع / سحب</button>
        <button class="btn btn-ok" id="btnClose" type="button">تقفيل الخزنة</button>
      </div>

      <div class="card">
        <div class="card-head"><h3>حركات اليوم</h3><span class="sub">${fmtDateFull(t)}</span></div>
        <div id="txList"></div>
      </div>

      <div class="card" style="margin-top:14px">
        <div class="card-head"><h3>تقفيلات سابقة</h3><span class="sub">آخر ١٠</span></div>
        <div class="table-wrap"><table>
          <thead><tr><th>التاريخ</th><th>الوقت</th><th>المتوقع</th><th>المعدود</th><th>الفرق</th><th>بواسطة</th><th>ملاحظة</th></tr></thead>
          <tbody>${closes.length ? closes.map((c) => {
            const d = r2(num(c.counted) - num(c.expected));
            return `<tr><td class="num">${fmtDate(dayKey(c.createdAt))}</td><td class="num">${timeOf(c.createdAt)}</td>
              <td class="num">${fmtMoney(c.expected)}</td><td class="num"><b>${fmtMoney(c.counted)}</b></td>
              <td class="num" style="color:${Math.abs(d) < 0.01 ? 'var(--ok)' : (d < 0 ? 'var(--bad)' : 'var(--warn)')}"><b>${d > 0 ? '+' : ''}${fmtMoney(d)}</b></td>
              <td class="muted">${esc(c.userName || '—')}</td><td class="muted small">${esc(c.note || '')}</td></tr>`;
          }).join('') : '<tr><td colspan="7" class="empty">مفيش تقفيلات لسه</td></tr>'}</tbody>
        </table></div>
      </div>`;

    /* حركات اليوم */
    const tx = [
      ...Store.expensesBetween(t, t).map((e) => ({ ...e, dir: 'out', label: e.kind === 'purchase' ? 'مشتريات' : 'مصروف' })),
      ...Store.treasuryBetween(t, t).map((x) => ({ ...x, dir: x.kind === 'deposit' ? 'in' : 'out', label: x.kind === 'deposit' ? 'إيداع' : 'سحب' })),
      ...Store.invoicesOn(t, false).filter((i) => i.payment === 'cash').map((i) => ({ id: i.id, createdAt: i.createdAt, amount: i.total, dir: 'in', label: 'فاتورة ' + i.number, category: 'مبيعات نقدية', userName: i.userName }))
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const list = el.querySelector('#txList');
    list.innerHTML = tx.length ? `<div class="table-wrap"><table>
      <thead><tr><th>الوقت</th><th>النوع</th><th>التفاصيل</th><th>داخل</th><th>خارج</th><th>بواسطة</th></tr></thead>
      <tbody>${tx.map((x) => `<tr>
        <td class="num">${timeOf(x.createdAt)}</td>
        <td><span class="tag ${x.dir === 'in' ? 'tag-ok' : 'tag-void'}">${esc(x.label)}</span></td>
        <td class="muted small">${esc(x.category || '')} ${x.note ? '— ' + esc(x.note) : ''}</td>
        <td class="num" style="color:var(--ok)">${x.dir === 'in' ? fmtMoney(x.amount) : '—'}</td>
        <td class="num" style="color:var(--bad)">${x.dir === 'out' ? fmtMoney(x.amount) : '—'}</td>
        <td class="muted small">${esc(x.userName || '—')}</td></tr>`).join('')}</tbody>
    </table></div>` : '<div class="empty">مفيش حركات النهارده</div>';

    el.querySelector('#btnExpense').addEventListener('click', () => this.expenseForm());
    el.querySelector('#btnMove').addEventListener('click', () => this.moveForm());
    el.querySelector('#btnClose').addEventListener('click', () => this.closeDrawer());
  },

  expenseForm() {
    const cats = ['إيجار', 'كهرباء ومياه', 'مستلزمات', 'مرتبات', 'صيانة', 'مشتريات مخزون', 'أخرى'];
    formModal({
      title: 'مصروف جديد',
      fields: [
        { key: 'kind', label: 'النوع', type: 'select', value: 'expense',
          options: [{ v: 'expense', l: 'مصروف' }, { v: 'purchase', l: 'مشتريات (بضاعة)' }] },
        { key: 'category', label: 'البند', type: 'select', value: 'مستلزمات', options: cats.map((c) => ({ v: c, l: c })) },
        { key: 'amount', label: 'المبلغ (ج.م)', type: 'number', value: '', required: true },
        { key: 'note', label: 'تفاصيل', value: '' }
      ],
      saveLabel: 'تسجيل',
      onSave: (v) => {
        if (v.amount <= 0) { UI.toast('المبلغ غلط', 'bad'); return false; }
        const u = App.currentUser();
        const e = { id: uid('exp'), createdAt: nowISO(), kind: v.kind, category: v.category, amount: r2(v.amount), note: v.note, userId: u.id, userName: u.name };
        Store.data.expenses.unshift(e);
        Store.audit('create', 'expense', e.id, null, e);
        Store.save(); App.renderView(); UI.toast('تم تسجيل ' + fmtEGP(e.amount), 'ok');
        return true;
      }
    });
  },

  moveForm() {
    formModal({
      title: 'إيداع أو سحب من الخزنة',
      fields: [
        { key: 'kind', label: 'العملية', type: 'select', value: 'deposit',
          options: [{ v: 'deposit', l: 'إيداع (داخل)' }, { v: 'withdraw', l: 'سحب (خارج)' }] },
        { key: 'amount', label: 'المبلغ (ج.م)', type: 'number', value: '', required: true },
        { key: 'note', label: 'السبب', value: '' }
      ],
      saveLabel: 'تسجيل',
      onSave: (v) => {
        if (v.amount <= 0) { UI.toast('المبلغ غلط', 'bad'); return false; }
        const u = App.currentUser();
        const x = { id: uid('trs'), createdAt: nowISO(), kind: v.kind, amount: r2(v.amount), note: v.note, userId: u.id, userName: u.name };
        Store.data.treasury.unshift(x);
        Store.audit('create', 'treasury', x.id, null, x);
        Store.save(); App.renderView(); UI.toast('تم التسجيل', 'ok');
        return true;
      }
    });
  },

  closeDrawer() {
    const t = todayKey();
    const expected = Store.cashExpected(t);
    formModal({
      title: 'تقفيل الخزنة — ' + fmtDateFull(t),
      fields: [
        { key: 'counted', label: 'النقدية المعدودة فعليًا (ج.م)', type: 'number', value: r2(expected), required: true },
        { key: 'note', label: 'ملاحظة (اختياري)', value: '' }
      ],
      saveLabel: 'تأكيد التقفيل',
      onSave: (v) => {
        const u = App.currentUser();
        const diff = r2(num(v.counted) - expected);
        const c = {
          id: uid('cls'), createdAt: nowISO(), dayKey: t,
          expected: r2(expected), counted: r2(v.counted), difference: diff,
          note: v.note, userId: u.id, userName: u.name
        };
        Store.data.cashCloses.unshift(c);
        Store.audit('cash-close', 'treasury', c.id, { expected }, { counted: c.counted, difference: diff });
        Store.save(); App.renderView();
        UI.modal({
          title: 'تم التقفيل',
          body: `<div class="grid" style="gap:8px">
            <div class="tot-row"><span>المتوقع</span><b>${fmtEGP(expected)}</b></div>
            <div class="tot-row"><span>المعدود</span><b>${fmtEGP(v.counted)}</b></div>
            <div class="tot-row grand"><span>الفرق</span><b style="color:${Math.abs(diff) < 0.01 ? 'var(--ok)' : (diff < 0 ? 'var(--bad)' : 'var(--warn)')}">${diff > 0 ? '+' : ''}${fmtEGP(diff)}</b></div>
          </div>
          <p class="hint" style="margin-top:12px">${Math.abs(diff) < 0.01 ? 'الخزنة مظبوطة.' : diff < 0 ? 'في عجز في الخزنة — راجع المصروفات والسحب.' : 'في زيادة في الخزنة — راجع الفواتير.'}</p>`,
          footer: '<button class="btn" data-close type="button">تم</button>'
        });
        return true;
      }
    });
  },

  /* ================= المستخدمون ================= */
  renderUsers(el) {
    const users = Store.data.users;
    el.innerHTML = `
      <div class="card">
        <div class="card-head"><h3>المستخدمون والصلاحيات</h3>
          <button class="btn btn-gold" id="addUsr" type="button">+ مستخدم</button></div>
        <div class="table-wrap"><table>
          <thead><tr><th>الاسم</th><th>اسم المستخدم</th><th>الصلاحية</th><th>الحالة</th><th>تاريخ الإنشاء</th><th></th></tr></thead>
          <tbody>${users.map((u) => `<tr>
            <td><b>${esc(u.name)}</b></td>
            <td class="num">${esc(u.username)}</td>
            <td>${u.role === 'admin' ? '<span class="tag tag-warn">مدير — كل الصلاحيات</span>' : '<span class="tag tag-info">كاشير</span>'}</td>
            <td>${u.active === false ? '<span class="tag tag-void">موقوف</span>' : '<span class="tag tag-ok">نشط</span>'}</td>
            <td class="muted small">${fmtDate(dayKey(u.createdAt))}</td>
            <td style="white-space:nowrap">
              <button class="btn btn-sm" data-pw="${u.id}" type="button">تغيير كلمة السر</button>
              <button class="btn btn-sm" data-edit="${u.id}" type="button">تعديل</button>
              ${u.id !== App.currentUser().id ? `<button class="btn btn-sm" data-tog="${u.id}" type="button">${u.active === false ? 'تشغيل' : 'إيقاف'}</button>` : ''}
            </td></tr>`).join('')}</tbody>
        </table></div>
        <p class="hint" style="margin-top:10px">الكاشير: بيع، عملاء، مخزون (عرض)، خزينة ومصروفات، وفواتير. المدير: كل حاجة + التقارير + الأرباح + إلغاء الفواتير + الإعدادات.</p>
      </div>`;

    el.querySelector('#addUsr').addEventListener('click', () => this.userForm(null));
    el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => this.userForm(b.dataset.edit)));
    el.querySelectorAll('[data-pw]').forEach((b) => b.addEventListener('click', () => this.passwordForm(b.dataset.pw)));
    el.querySelectorAll('[data-tog]').forEach((b) => b.addEventListener('click', () => {
      const u = Store.data.users.find((x) => x.id === b.dataset.tog);
      u.active = u.active === false;
      Store.audit('toggle', 'user', u.id, null, { active: u.active });
      Store.save(); App.renderView();
    }));
  },

  userForm(id) {
    const u = id ? Store.data.users.find((x) => x.id === id) : { name: '', username: '', role: 'cashier' };
    const fields = [
      { key: 'name', label: 'الاسم', value: u.name, required: true },
      { key: 'username', label: 'اسم المستخدم', value: u.username, required: true },
      { key: 'role', label: 'الصلاحية', type: 'select', value: u.role, options: [{ v: 'admin', l: 'مدير' }, { v: 'cashier', l: 'كاشير' }] }
    ];
    if (!id) fields.push({ key: 'pass', label: 'كلمة السر', type: 'password', required: true });
    formModal({
      title: id ? 'تعديل مستخدم' : 'مستخدم جديد',
      fields,
      onSave: async (v) => {
        const dup = Store.data.users.find((x) => x.username.toLowerCase() === v.username.toLowerCase() && x.id !== id);
        if (dup) { UI.toast('اسم المستخدم مستعمل', 'bad'); return false; }
        if (id) {
          const before = JSON.parse(JSON.stringify(u));
          Object.assign(u, { name: v.name, username: v.username, role: v.role });
          Store.audit('update', 'user', u.id, before, u);
        } else {
          const salt = uid('salt');
          const nu = { id: uid('usr'), name: v.name, username: v.username, role: v.role, salt, passHash: await hashPass(v.pass, salt), active: true, createdAt: nowISO() };
          Store.data.users.push(nu);
          Store.audit('create', 'user', nu.id, null, { name: nu.name, username: nu.username, role: nu.role });
        }
        Store.save(); App.renderView(); UI.toast('تم الحفظ', 'ok');
        return true;
      }
    });
  },

  passwordForm(id) {
    const u = Store.data.users.find((x) => x.id === id);
    formModal({
      title: 'كلمة سر جديدة — ' + u.name,
      fields: [{ key: 'pass', label: 'كلمة السر الجديدة', type: 'password', required: true }],
      onSave: async (v) => {
        if (String(v.pass).length < 4) { UI.toast('٤ حروف على الأقل', 'bad'); return false; }
        u.salt = uid('salt');
        u.passHash = await hashPass(v.pass, u.salt);
        Store.audit('password', 'user', u.id, null, null, 'تغيير كلمة السر');
        Store.save(); UI.toast('تم تغيير كلمة السر', 'ok');
        return true;
      }
    });
  },

  /* ================= الإعدادات والنسخ ================= */
  renderSettings(el) {
    const s = Store.data.settings;
    const info = Desk.info();
    const kb = info && info.stats ? Math.round(info.stats.bytes / 1024) : 0;
    const count = info && info.stats ? info.stats.invoices : Store.data.invoices.length;
    el.innerHTML = `
      <div class="card">
        <div class="card-head"><h3>بيانات الصالون</h3><span class="sub">تظهر على الفاتورة</span></div>
        <div class="field-row">
          <div class="field"><label>اسم الصالون</label><input id="stShop" value="${esc(s.shopName)}"></div>
          <div class="field"><label>التليفون</label><input id="stPhone" value="${esc(s.phone || '')}"></div>
        </div>
        <div class="field"><label>العنوان</label><input id="stAddr" value="${esc(s.address || '')}"></div>
        <div class="field-row">
          <div class="field"><label>بداية الخزنة (النقدية الافتتاحية)</label><input id="stFloat" inputmode="decimal" value="${num(s.openingFloat)}"></div>
          <div class="field"><label>بادئة رقم الفاتورة</label><input id="stPrefix" value="${esc(s.invoicePrefix || 'INV')}"></div>
        </div>
        <div class="field"><label>عبارة أسفل الفاتورة</label><input id="stFooter" value="${esc(s.receiptFooter || '')}"></div>
        <button class="btn btn-gold" id="stSave" type="button">حفظ الإعدادات</button>
      </div>

      <div class="card" style="margin-top:14px">
        <div class="card-head"><h3>النسخ الاحتياطي والبيانات</h3>
          <span class="sub">${count} فاتورة · ${kb} كيلوبايت</span></div>
        <p class="hint" style="margin-bottom:12px">كل البيانات محفوظة في قاعدة بيانات SQLite على الجهاز. البرنامج بيعمل نسخة يومية تلقائية في مجلد النسخ، وانت تقدر تنزّل نسخة كاملة في أي وقت.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-gold" id="bkExport" type="button">نسخة احتياطية (ملف)</button>
          <button class="btn" id="bkImport" type="button">استعادة من ملف</button>
          <button class="btn" id="bkFolder" type="button">فتح مجلد البيانات</button>
          <button class="btn btn-danger" id="bkReset" type="button">مسح كل البيانات</button>
        </div>
        ${info ? `<div class="field" style="margin-top:14px"><label>مكان قاعدة البيانات</label>
          <div class="hint" style="direction:ltr;text-align:left;word-break:break-all">${esc(info.dbPath)}</div></div>
          <div class="hint">نسخ يومية: <span style="direction:ltr;display:inline-block">${esc(info.backupDir)}</span></div>` : ''}
      </div>

      <div class="card" style="margin-top:14px">
        <div class="card-head"><h3>عن البرنامج</h3></div>
        <div class="hint" style="line-height:2">
          ${info ? 'نسخة ' + esc(info.version) + ' — تطبيق سطح المكتب (Electron ' + esc(info.versions.electron) + ')' : 'نسخة ويب 1.0'}<br>
          ${info ? 'قاعدة البيانات: SQLite محفوظة على الجهاز' : 'البيانات محفوظة في متصفح الجهاز'}<br>
          يشتغل بدون إنترنت بالكامل.<br>
          آخر حفظ: <span id="lastSave">${Store.data.meta.lastSaved ? fmtDate(dayKey(Store.data.meta.lastSaved)) + ' ' + timeOf(Store.data.meta.lastSaved) : '—'}</span>
        </div>
      </div>`;

    el.querySelector('#stSave').addEventListener('click', () => {
      const before = JSON.parse(JSON.stringify(s));
      s.shopName = el.querySelector('#stShop').value.trim() || 'صالون';
      s.phone = el.querySelector('#stPhone').value.trim();
      s.address = el.querySelector('#stAddr').value.trim();
      s.openingFloat = r2(num(el.querySelector('#stFloat').value));
      s.invoicePrefix = el.querySelector('#stPrefix').value.trim() || 'INV';
      s.receiptFooter = el.querySelector('#stFooter').value.trim();
      Store.audit('update', 'settings', 'settings', before, s);
      Store.save();
      document.getElementById('brandShop').textContent = s.shopName;
      UI.toast('تم حفظ الإعدادات', 'ok');
    });

    el.querySelector('#bkExport').addEventListener('click', async () => { await Desk.backup(); });
    el.querySelector('#bkFolder').addEventListener('click', () => Desk.openDataFolder());

    el.querySelector('#bkImport').addEventListener('click', async () => {
      const txt = await Desk.restore();
      if (!txt) return;
      try {
        const obj = JSON.parse(txt);
        const data = obj.data || obj;
        if (!data.settings || !Array.isArray(data.invoices)) throw new Error('ملف غير صالح');
        if (!(await UI.confirm('استعادة نسخة فيها ' + data.invoices.length + ' فاتورة؟ البيانات الحالية هتتستبدل.', { danger: true, yes: 'استعادة' }))) return;
        Store.replaceAll(data);
        Store.audit('restore', 'settings', 'settings', null, null, 'استعادة من ملف');
        Store.save();
        UI.toast('تمت الاستعادة', 'ok');
        setTimeout(() => App.navigate('dashboard'), 500);
      } catch (err) {
        UI.toast('الملف غير صالح: ' + err.message, 'bad', 6000);
      }
    });

    el.querySelector('#bkReset').addEventListener('click', async () => {
      if (!(await UI.confirmType('مسح كل البيانات', 'ده هيمسح كل الفواتير والعملاء والحلاقين والخدمات نهائيًا من الجهاز. اعمل نسخة احتياطية الأول!', 'مسح'))) return;
      if (window.api && window.api.wipe) {
        const r = window.api.wipe();
        if (!r || !r.ok) { UI.toast('تعذّر المسح', 'bad'); return; }
      }
      try { localStorage.clear(); } catch (e) {}
      location.reload();
    });
  },


  /* ================= سجل التعديلات ================= */
  renderAudit(el) {
    const rows = Store.data.audit;
    const labels = {
      create: 'إضافة', update: 'تعديل', delete: 'حذف', toggle: 'تشغيل/إيقاف', sale: 'بيع',
      void: 'إلغاء فاتورة', restore: 'استعادة', 'cash-close': 'تقفيل خزنة', restock: 'توريد',
      password: 'كلمة سر', 'shift-in': 'حضور', 'shift-out': 'انصراف'
    };
    const ents = { invoice: 'فاتورة', service: 'خدمة', barber: 'حلاق', product: 'منتج', customer: 'عميل', user: 'مستخدم', settings: 'إعدادات', expense: 'مصروف', treasury: 'خزنة' };
    el.innerHTML = `
      <div class="card">
        <div class="card-head"><h3>سجل التعديلات</h3><span class="sub">${rows.length} حركة — الأحدث الأول</span></div>
        <div class="table-wrap"><table>
          <thead><tr><th>التاريخ</th><th>الوقت</th><th>المستخدم</th><th>العملية</th><th>على</th><th>تفاصيل</th></tr></thead>
          <tbody>${rows.length ? rows.slice(0, 300).map((a) => `<tr>
            <td class="num">${fmtDate(dayKey(a.at))}</td><td class="num">${timeOf(a.at)}</td>
            <td>${esc(a.userName)}</td>
            <td><span class="tag ${a.action === 'void' || a.action === 'delete' ? 'tag-void' : a.action === 'create' || a.action === 'sale' ? 'tag-ok' : 'tag-info'}">${esc(labels[a.action] || a.action)}</span></td>
            <td class="muted">${esc(ents[a.entity] || a.entity)}</td>
            <td class="muted small">${esc(this.auditDetail(a))}</td></tr>`).join('') : '<tr><td colspan="6" class="empty">مفيش تعديلات مسجلة</td></tr>'}</tbody>
        </table></div>
      </div>`;
  },

  auditDetail(a) {
    if (a.note) return a.note;
    if (a.action === 'sale') return a.after ? ('فاتورة ' + (a.after.number || '') + ' بمبلغ ' + fmtEGP(a.after.total || 0)) : '';
    if (a.action === 'void') return a.note || 'إلغاء فاتورة';
    if (a.action === 'update' && a.before && a.after) {
      const keys = Object.keys(a.after).filter((k) => JSON.stringify(a.before[k]) !== JSON.stringify(a.after[k]) && ['id', 'salt', 'passHash'].indexOf(k) < 0);
      return keys.slice(0, 4).map((k) => k + ': ' + String(a.before[k]) + ' ← ' + String(a.after[k])).join(' · ');
    }
    if (a.after && a.after.name) return a.after.name;
    if (a.before && a.before.name) return a.before.name;
    if (a.action === 'cash-close') return 'متوقع ' + fmtEGP(a.before ? a.before.expected : 0) + ' / معدود ' + fmtEGP(a.after ? a.after.counted : 0);
    return '';
  }
});
