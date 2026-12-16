/* ============================================================
   manage.js — الفواتير، الخدمات، الحلاقين
   ============================================================ */
const Manage = {

  /* ================= الفواتير ================= */
  renderInvoices(el) {
    const t = todayKey();
    let from = t, to = t, q = '', pay = '';
    el.innerHTML = `
      <div class="toolbar">
        <div class="field"><label>من</label><input type="date" id="invFrom" value="${from}"></div>
        <div class="field"><label>إلى</label><input type="date" id="invTo" value="${to}"></div>
        <div class="field"><label>بحث (رقم/عميل/تليفون)</label><input id="invQ" placeholder="اختياري"></div>
        <div class="field"><label>الدفع</label><select id="invPay">
          <option value="">الكل</option><option value="cash">نقدي</option>
          <option value="wallet">محفظة</option><option value="card">بطاقة</option></select></div>
        <div class="range-btns">
          <button class="btn btn-sm" data-r="today" type="button">اليوم</button>
          <button class="btn btn-sm" data-r="week" type="button">الأسبوع</button>
          <button class="btn btn-sm" data-r="month" type="button">الشهر</button>
          <button class="btn btn-sm" data-r="all" type="button">الكل</button>
        </div>
      </div>
      <div id="invList"></div>`;

    const draw = () => {
      let rows = Store.invoicesBetween(from, to, true);
      if (pay) rows = rows.filter((i) => i.payment === pay);
      if (q) {
        const s = q.toLowerCase();
        rows = rows.filter((i) => (i.number || '').toLowerCase().includes(s) || (i.customerName || '').toLowerCase().includes(s) ||
          (i.customerPhone || '').includes(s));
      }
      rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const total = r2(rows.filter((i) => i.status !== 'void').reduce((a, i) => a + num(i.total), 0));
      const box = el.querySelector('#invList');
      if (!rows.length) { box.innerHTML = '<div class="card"><div class="empty">مفيش فواتير في الفترة دي</div></div>'; return; }
      box.innerHTML = `<div class="card">
        <div class="card-head"><h3>${rows.length} فاتورة</h3><span class="sub">إجمالي: <b style="color:var(--gold-2)">${fmtEGP(total)}</b></span></div>
        <div class="table-wrap"><table>
        <thead><tr><th>الفاتورة</th><th>التاريخ</th><th>الوقت</th><th>العميل</th><th>الخدمات</th><th>الإجمالي</th><th>الدفع</th><th>الكاشير</th><th></th></tr></thead>
        <tbody>${rows.map((i) => `<tr>
          <td><b>${esc(i.number)}</b> ${i.status === 'void' ? '<span class="tag tag-void">ملغاة</span>' : ''}</td>
          <td class="num">${fmtDate(dayKey(i.createdAt))}</td>
          <td class="num">${timeOf(i.createdAt)}</td>
          <td>${esc(i.customerName || '—')}</td>
          <td class="muted">${(i.lines || []).map((l) => esc(l.name)).join(' + ')}</td>
          <td class="num"><b>${fmtMoney(i.total)}</b></td>
          <td>${View.payTag(i.payment)}</td>
          <td class="muted">${esc(i.userName)}</td>
          <td><button class="btn btn-sm" data-view="${i.id}" type="button">تفاصيل</button></td>
        </tr>`).join('')}</tbody></table></div></div>`;
      box.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => Manage.invoiceDetails(b.dataset.view)));
    };

    el.querySelector('#invFrom').addEventListener('change', (e) => { from = e.target.value; draw(); });
    el.querySelector('#invTo').addEventListener('change', (e) => { to = e.target.value; draw(); });
    el.querySelector('#invQ').addEventListener('input', (e) => { q = e.target.value; draw(); });
    el.querySelector('#invPay').addEventListener('change', (e) => { pay = e.target.value; draw(); });
    el.querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', () => {
      const r = b.dataset.r;
      if (r === 'today') { from = to = todayKey(); }
      if (r === 'week') { from = weekStartKey(todayKey()); to = todayKey(); }
      if (r === 'month') { from = monthStartKey(todayKey()); to = todayKey(); }
      if (r === 'all') { from = '2000-01-01'; to = todayKey(); }
      el.querySelector('#invFrom').value = from; el.querySelector('#invTo').value = to;
      draw();
    }));
    draw();
  },

  invoiceDetails(id) {
    const inv = Store.data.invoices.find((i) => i.id === id);
    if (!inv) return;
    const u = App.currentUser();
    const canVoid = App.can('void');
    const m = UI.modal({
      title: 'فاتورة ' + inv.number,
      wide: true,
      body: `
        <div class="grid" style="grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px">
          <div class="small muted">التاريخ: <b style="color:var(--text)">${fmtDate(dayKey(inv.createdAt))} ${timeOf(inv.createdAt)}</b></div>
          <div class="small muted">الكاشير: <b style="color:var(--text)">${esc(inv.userName)}</b></div>
          <div class="small muted">العميل: <b style="color:var(--text)">${esc(inv.customerName || 'عميل نقدي')}</b></div>
          <div class="small muted">الدفع: ${View.payTag(inv.payment)} ${inv.status === 'void' ? '<span class="tag tag-void">ملغاة</span>' : ''}</div>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>الصنف</th><th>الحلاق</th><th>السعر</th><th>عدد</th><th>خصم</th><th>الإجمالي</th><th>عمولة</th></tr></thead>
          <tbody>${inv.lines.map((l) => `<tr>
            <td>${esc(l.name)}${l.kind === 'product' ? ' <span class="tag tag-info">منتج</span>' : ''}</td>
            <td class="muted">${esc(l.barberName || '—')}</td>
            <td class="num">${fmtMoney(l.price)}</td>
            <td class="num">${num(l.qty)}</td>
            <td class="num">${l.discount ? fmtMoney(l.discount) : '—'}</td>
            <td class="num"><b>${fmtMoney(Store.lineNet(l))}</b></td>
            <td class="num">${l.commissionAmount ? fmtMoney(l.commissionAmount) : '—'}</td>
          </tr>`).join('')}</tbody>
          <tfoot>
            <tr><td colspan="5">الإجمالي قبل الخصم</td><td colspan="2" class="num">${fmtEGP(inv.subtotal)}</td></tr>
            ${inv.discountTotal ? `<tr><td colspan="5">الخصم</td><td colspan="2" class="num">− ${fmtEGP(inv.discountTotal)}</td></tr>` : ''}
            <tr><td colspan="5">المطلوب</td><td colspan="2" class="num" style="color:var(--gold-2)">${fmtEGP(inv.total)}</td></tr>
            ${inv.payment === 'cash' ? `<tr><td colspan="5">المدفوع / الباقي</td><td colspan="2" class="num">${fmtEGP(inv.paid)} / ${fmtEGP(inv.change)}</td></tr>` : ''}
          </tfoot>
        </table></div>
        ${inv.status === 'void' ? `<div class="auth-error" style="margin-top:12px">أُلغيت الفاتورة: ${esc(inv.voidReason || '')} — بواسطة ${esc(inv.voidBy || '')}</div>` : ''}`,
      footer: `<button class="btn btn-gold" id="ivPrint" type="button">طباعة</button>
        ${canVoid && inv.status !== 'void' ? '<button class="btn btn-danger" id="ivVoid" type="button">إلغاء الفاتورة (مرتجع)</button>' : ''}
        <button class="btn" data-close type="button">إغلاق</button>`,
      onMount: (api) => {
        api.el.querySelector('#ivPrint').addEventListener('click', () => Cashier.printInvoice(inv));
        const vb = api.el.querySelector('#ivVoid');
        if (vb) vb.addEventListener('click', async () => {
          const reason = await this.askVoidReason();
          if (!reason) return;
          const before = JSON.parse(JSON.stringify(inv));
          inv.status = 'void';
          inv.voidAt = nowISO(); inv.voidBy = u.name; inv.voidReason = reason;
          // إرجاع المخزون
          inv.lines.forEach((l) => {
            if (l.kind === 'product') { const p = Store.product(l.refId); if (p) p.qty = r2(num(p.qty) + num(l.qty)); }
          });
          Store.audit('void', 'invoice', inv.id, before, inv, reason);
          Store.save();
          api.close();
          UI.toast('تم إلغاء الفاتورة وتسجيلها في سجل التعديلات', 'ok');
          App.renderView();
        });
      }
    });
    return m;
  },

  askVoidReason() {
    return new Promise((resolve) => {
      let done = false;
      const m = UI.modal({
        title: 'سبب إلغاء الفاتورة',
        body: `<div class="field"><label>السبب (مطلوب — يتسجل في سجل التعديلات)</label>
          <input id="voidReason" autocomplete="off" placeholder="مثال: العميل غيّر رأيه"></div>`,
        footer: `<button class="btn btn-danger" id="vrOk" type="button">تأكيد الإلغاء</button>
                 <button class="btn" data-close type="button">رجوع</button>`,
        onMount: (api) => {
          api.el.querySelector('#voidReason').focus();
          api.el.querySelector('#vrOk').addEventListener('click', () => {
            const v = api.el.querySelector('#voidReason').value.trim();
            if (!v) { UI.toast('اكتب السبب', 'bad'); return; }
            done = true; api.close(); resolve(v);
          });
        },
        onClose: () => { if (!done) resolve(null); }
      });
      return m;
    });
  },

  /* ================= الخدمات ================= */
  renderServices(el) {
    const rows = Store.data.services;
    el.innerHTML = `
      <div class="card">
        <div class="card-head">
          <h3>الخدمات والأسعار</h3>
          <button class="btn btn-gold" id="addSvc" type="button">+ خدمة جديدة</button>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>الخدمة</th><th>السعر</th><th>المدة</th><th>العمولة</th><th>الحالة</th><th></th></tr></thead>
          <tbody>${rows.length ? rows.map((s) => `<tr>
            <td><b>${esc(s.name)}</b></td>
            <td class="num">${fmtEGP(s.price)}</td>
            <td class="num">${num(s.duration) ? num(s.duration) + ' د' : '—'}</td>
            <td class="muted">${s.commissionType === 'percent' ? '<span dir="ltr">' + num(s.commissionValue) + '%</span>' : s.commissionType === 'fixed' ? fmtMoney(s.commissionValue) + ' ج.م' : 'حسب الحلاق'}</td>
            <td>${s.active === false ? '<span class="tag tag-void">موقوفة</span>' : '<span class="tag tag-ok">متاحة</span>'}</td>
            <td style="white-space:nowrap">
              <button class="btn btn-sm" data-edit="${s.id}" type="button">تعديل</button>
              <button class="btn btn-sm" data-toggle="${s.id}" type="button">${s.active === false ? 'تشغيل' : 'إيقاف'}</button>
              <button class="btn btn-sm btn-danger" data-del="${s.id}" type="button">حذف</button>
            </td></tr>`).join('') : '<tr><td colspan="6" class="empty">مفيش خدمات</td></tr>'}</tbody>
        </table></div>
        <p class="hint" style="margin-top:10px">العمولة هنا تخص الخدمة نفسها؛ لو سبتها «حسب الحلاق» بيتم حساب عمولة الحلاق المسجل في بياناته.</p>
      </div>`;

    el.querySelector('#addSvc').addEventListener('click', () => this.serviceForm(null));
    el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => this.serviceForm(b.dataset.edit)));
    el.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', () => {
      const s = Store.service(b.dataset.toggle);
      const before = { active: s.active };
      s.active = s.active === false;
      Store.audit('toggle', 'service', s.id, before, { active: s.active });
      Store.save(); App.renderView();
    }));
    el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      const s = Store.service(b.dataset.del);
      const used = Store.data.invoices.some((i) => i.lines.some((l) => l.refId === s.id));
      if (used) { UI.toast('الخدمة مستخدمة في فواتير قديمة — أوقفها بدل حذفها', 'warn', 5000); return; }
      if (!(await UI.confirm('حذف خدمة «' + esc(s.name) + '»؟', { danger: true, yes: 'حذف' }))) return;
      const before = JSON.parse(JSON.stringify(s));
      Store.data.services = Store.data.services.filter((x) => x.id !== s.id);
      Store.audit('delete', 'service', s.id, before, null);
      Store.save(); App.renderView(); UI.toast('تم الحذف', 'ok');
    }));
  },

  serviceForm(id) {
    const s = id ? Store.service(id) : { name: '', price: '', duration: '', commissionType: '', commissionValue: 0, active: true };
    formModal({
      title: id ? 'تعديل خدمة' : 'خدمة جديدة',
      fields: [
        { key: 'name', label: 'اسم الخدمة', value: s.name, required: true },
        { key: 'price', label: 'السعر (ج.م)', type: 'number', value: s.price, required: true },
        { key: 'duration', label: 'المدة بالدقايق', type: 'number', value: s.duration },
        { key: 'commissionType', label: 'نوع العمولة', type: 'select', value: s.commissionType || '',
          options: [{ v: '', l: 'حسب الحلاق' }, { v: 'percent', l: 'نسبة %' }, { v: 'fixed', l: 'مبلغ ثابت لكل خدمة' }] },
        { key: 'commissionValue', label: 'قيمة العمولة', type: 'number', value: s.commissionValue, hint: 'النسبة % أو المبلغ بالجنيه' }
      ],
      onSave: (v) => {
        if (v.price < 0) { UI.toast('السعر غلط', 'bad'); return false; }
        if (id) {
          const before = JSON.parse(JSON.stringify(s));
          Object.assign(s, { name: v.name, price: r2(v.price), duration: num(v.duration), commissionType: v.commissionType, commissionValue: num(v.commissionValue) });
          Store.audit('update', 'service', s.id, before, s);
        } else {
          const ns = { id: uid('svc'), name: v.name, price: r2(v.price), duration: num(v.duration), commissionType: v.commissionType, commissionValue: num(v.commissionValue), active: true };
          Store.data.services.push(ns);
          Store.audit('create', 'service', ns.id, null, ns);
        }
        Store.save(); App.renderView(); UI.toast('تم الحفظ', 'ok');
        return true;
      }
    });
  },

  /* ================= الحلاقين ================= */
  renderBarbers(el) {
    const t = todayKey();
    const rows = Store.data.barbers;
    el.innerHTML = `
      <div class="card">
        <div class="card-head"><h3>الحلاقون والموظفون</h3>
          <button class="btn btn-gold" id="addBrb" type="button">+ حلاق جديد</button></div>
        <div class="table-wrap"><table>
          <thead><tr><th>الاسم</th><th>التليفون</th><th>العمولة</th><th>خدمات اليوم</th><th>إيراد اليوم</th><th>عمولة اليوم</th><th>الحضور</th><th></th></tr></thead>
          <tbody>${rows.length ? rows.map((b) => {
            const st = Store.stats(t, t);
            const bb = st.byBarber.find((x) => x.barberId === b.id) || { count: 0, revenue: 0, commission: 0 };
            const open = Store.data.shifts.find((s) => s.barberId === b.id && !s.checkOut);
            return `<tr>
              <td><b>${esc(b.name)}</b>${b.active === false ? ' <span class="tag tag-void">موقوف</span>' : ''}</td>
              <td class="muted">${esc(b.phone || '—')}</td>
              <td>${b.commissionType === 'percent' ? '<span dir="ltr">' + num(b.commissionValue) + '%</span>' : b.commissionType === 'fixed' ? fmtMoney(b.commissionValue) + ' ج.م / خدمة' : '<span class="muted">بدون</span>'}</td>
              <td class="num">${bb.count}</td>
              <td class="num">${fmtMoney(bb.revenue)}</td>
              <td class="num" style="color:var(--gold-2)"><b>${fmtMoney(bb.commission)}</b></td>
              <td>${open ? `<span class="tag tag-ok">حاضر ${timeOf(open.checkIn)}</span>` : '<span class="tag tag-warn">غير حاضر</span>'}</td>
              <td style="white-space:nowrap">
                <button class="btn btn-sm" data-edit="${b.id}" type="button">تعديل</button>
                <button class="btn btn-sm ${open ? 'btn-danger' : 'btn-ok'}" data-shift="${b.id}" type="button">${open ? 'انصراف' : 'حضور'}</button>
                <button class="btn btn-sm" data-report="${b.id}" type="button">تقريره</button>
              </td></tr>`;
          }).join('') : '<tr><td colspan="8" class="empty">مفيش حلاقين — أضف حلاقين الأول</td></tr>'}</tbody>
        </table></div>
      </div>

      <div class="card" style="margin-top:14px">
        <div class="card-head"><h3>سجل الحضور والانصراف</h3><span class="sub">آخر ٣٠ يوم</span></div>
        <div id="shiftLog"></div>
      </div>`;

    const from = addDaysKey(t, -30);
    const shifts = Store.data.shifts.filter((s) => dayKey(s.checkIn) >= from).sort((a, b) => b.checkIn.localeCompare(a.checkIn)).slice(0, 60);
    const log = el.querySelector('#shiftLog');
    log.innerHTML = shifts.length ? `<div class="table-wrap"><table>
      <thead><tr><th>الحلاق</th><th>اليوم</th><th>حضور</th><th>انصراف</th><th>المدة</th></tr></thead>
      <tbody>${shifts.map((s) => {
        const b = Store.barber(s.barberId);
        let dur = '—';
        if (s.checkOut) {
          const mins = Math.round((new Date(s.checkOut) - new Date(s.checkIn)) / 60000);
          dur = Math.floor(mins / 60) + ' س ' + (mins % 60) + ' د';
        }
        return `<tr><td>${esc(b ? b.name : '—')}</td><td class="num">${fmtDate(dayKey(s.checkIn))}</td>
          <td class="num">${timeOf(s.checkIn)}</td><td class="num">${s.checkOut ? timeOf(s.checkOut) : '—'}</td><td class="num">${dur}</td></tr>`;
      }).join('')}</tbody></table></div>` : '<div class="empty">مفيش سجل حضور لسه</div>';

    el.querySelector('#addBrb').addEventListener('click', () => this.barberForm(null));
    el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => this.barberForm(b.dataset.edit)));
    el.querySelectorAll('[data-shift]').forEach((b) => b.addEventListener('click', () => {
      const id2 = b.dataset.shift;
      const open = Store.data.shifts.find((s) => s.barberId === id2 && !s.checkOut);
      if (open) { open.checkOut = nowISO(); Store.audit('shift-out', 'barber', id2, null, { at: open.checkOut }); }
      else {
        const sh = { id: uid('shf'), barberId: id2, checkIn: nowISO(), checkOut: null };
        Store.data.shifts.unshift(sh);
        Store.audit('shift-in', 'barber', id2, null, { at: sh.checkIn });
      }
      Store.save(); App.renderView(); UI.toast('تم التسجيل', 'ok');
    }));
    el.querySelectorAll('[data-report]').forEach((b) => b.addEventListener('click', () => this.barberReport(b.dataset.report)));
  },

  barberForm(id) {
    const b = id ? Store.barber(id) : { name: '', phone: '', commissionType: 'percent', commissionValue: 40, notes: '', active: true };
    formModal({
      title: id ? 'تعديل حلاق' : 'حلاق جديد',
      fields: [
        { key: 'name', label: 'الاسم', value: b.name, required: true },
        { key: 'phone', label: 'التليفون', value: b.phone },
        { key: 'commissionType', label: 'نوع العمولة', type: 'select', value: b.commissionType,
          options: [{ v: 'percent', l: 'نسبة من الخدمة %' }, { v: 'fixed', l: 'مبلغ ثابت لكل خدمة' }, { v: 'none', l: 'بدون عمولة (مرتب)' }] },
        { key: 'commissionValue', label: 'قيمة العمولة', type: 'number', value: b.commissionValue, hint: 'النسبة % أو المبلغ بالجنيه' },
        { key: 'notes', label: 'ملاحظات', type: 'textarea', value: b.notes }
      ],
      onSave: (v) => {
        if (id) {
          const before = JSON.parse(JSON.stringify(b));
          Object.assign(b, { name: v.name, phone: v.phone, commissionType: v.commissionType, commissionValue: num(v.commissionValue), notes: v.notes });
          Store.audit('update', 'barber', b.id, before, b);
        } else {
          const nb = { id: uid('brb'), name: v.name, phone: v.phone, commissionType: v.commissionType, commissionValue: num(v.commissionValue), notes: v.notes, active: true };
          Store.data.barbers.push(nb);
          Store.audit('create', 'barber', nb.id, null, nb);
        }
        Store.save(); App.renderView(); UI.toast('تم الحفظ', 'ok');
        return true;
      }
    });
  },

  barberReport(id) {
    const b = Store.barber(id);
    const t = todayKey();
    const month = Store.stats(monthStartKey(t), t);
    const mine = Store.data.invoices.filter((i) => i.status !== 'void' && dayKey(i.createdAt) >= monthStartKey(t) && i.lines.some((l) => l.barberId === id));
    let count = 0, revenue = 0, commission = 0;
    const svcMap = {};
    mine.forEach((i) => i.lines.filter((l) => l.barberId === id).forEach((l) => {
      count += num(l.qty); revenue += Store.lineNet(l); commission += num(l.commissionAmount || 0);
      const k = l.name; svcMap[k] = (svcMap[k] || 0) + num(l.qty);
    }));
    const days = {};
    mine.forEach((i) => {
      const k = dayKey(i.createdAt);
      days[k] = days[k] || { count: 0, revenue: 0, commission: 0 };
      i.lines.filter((l) => l.barberId === id).forEach((l) => {
        days[k].count += num(l.qty); days[k].revenue += Store.lineNet(l); days[k].commission += num(l.commissionAmount || 0);
      });
    });
    UI.modal({
      title: 'تقرير ' + b.name + ' — هذا الشهر',
      wide: true,
      body: `
        <div class="grid stat-grid" style="margin-bottom:14px">
          ${View.stat('عدد الخدمات', count, { unit: 'خدمة' })}
          ${View.stat('الإيراد', fmtMoney(revenue), { unit: 'ج.م' })}
          ${View.stat('العمولة المستحقة', fmtMoney(commission), { unit: 'ج.م', tone: 'green' })}
        </div>
        <div class="section-title">يوم بيوم</div>
        <div class="table-wrap"><table>
          <thead><tr><th>اليوم</th><th>خدمات</th><th>إيراد</th><th>عمولة</th></tr></thead>
          <tbody>${Object.keys(days).sort().reverse().map((k) => `<tr>
            <td class="num">${fmtDate(k)}</td><td class="num">${days[k].count}</td>
            <td class="num">${fmtMoney(days[k].revenue)}</td><td class="num">${fmtMoney(days[k].commission)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">لا يوجد</td></tr>'}</tbody>
          <tfoot><tr><td>الإجمالي</td><td class="num">${count}</td><td class="num">${fmtMoney(revenue)}</td><td class="num">${fmtMoney(commission)}</td></tr></tfoot>
        </table></div>
        <div class="section-title">الخدمات</div>
        <div>${Object.keys(svcMap).map((k) => `<span class="chip" style="margin:0 0 6px 6px">${esc(k)}: ${svcMap[k]}</span>`).join('') || '<span class="muted small">—</span>'}</div>`,
      footer: `<button class="btn btn-gold" id="brPrint" type="button">طباعة / PDF</button><button class="btn" data-close type="button">إغلاق</button>`,
      onMount: (api) => {
        api.el.querySelector('#brPrint').addEventListener('click', () => {
          UI.printHTML(`<div class="report-print"><h1>تقرير الحلاق: ${esc(b.name)}</h1>
            <p>${fmtDate(monthStartKey(t))} — ${fmtDate(t)}</p>
            <table><thead><tr><th>اليوم</th><th>خدمات</th><th>إيراد</th><th>عمولة</th></tr></thead>
            <tbody>${Object.keys(days).sort().map((k) => `<tr><td>${fmtDate(k)}</td><td>${days[k].count}</td><td>${fmtMoney(days[k].revenue)}</td><td>${fmtMoney(days[k].commission)}</td></tr>`).join('')}</tbody>
            <tfoot><tr><td>الإجمالي</td><td>${count}</td><td>${fmtMoney(revenue)}</td><td>${fmtMoney(commission)}</td></tr></tfoot></table></div>`);
        });
      }
    });
  }
};
