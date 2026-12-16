/* ============================================================
   reports.js — التقارير والإحصائيات والتصدير
   ============================================================ */
const Reports = {
  state: null,

  ensure() {
    if (!this.state) {
      const t = todayKey();
      this.state = { from: monthStartKey(t), to: t };
    }
  },

  render(el) {
    this.ensure();
    const { from, to } = this.state;
    const s = Store.stats(from, to);
    const days = [];
    let k = from;
    let guard = 0;
    while (k <= to && guard < 400) { days.push(k); k = addDaysKey(k, 1); guard++; }
    const dayRows = days.map((d) => {
      const st = Store.stats(d, d);
      return { day: d, invoices: st.invoiceCount, services: st.servicesCount, sales: st.sales, commission: st.commission, expenses: st.expenses + st.purchases, profit: st.profit };
    }).filter((r) => r.invoices || r.expenses);
    const expCats = {};
    Store.expensesBetween(from, to).forEach((e) => {
      const c = expCats[e.category || 'أخرى'] || (expCats[e.category || 'أخرى'] = { amount: 0, count: 0 });
      c.amount += num(e.amount); c.count++;
    });

    el.innerHTML = `
      <div class="toolbar">
        <div class="field"><label>من</label><input type="date" id="rFrom" value="${from}"></div>
        <div class="field"><label>إلى</label><input type="date" id="rTo" value="${to}"></div>
        <div class="range-btns">
          <button class="btn btn-sm" data-r="today" type="button">اليوم</button>
          <button class="btn btn-sm" data-r="yest" type="button">أمس</button>
          <button class="btn btn-sm" data-r="week" type="button">هذا الأسبوع</button>
          <button class="btn btn-sm" data-r="month" type="button">هذا الشهر</button>
          <button class="btn btn-sm" data-r="prev" type="button">الشهر اللي فات</button>
        </div>
        <div style="margin-inline-start:auto;display:flex;gap:8px">
          <button class="btn btn-gold" id="expXls" type="button">تصدير Excel</button>
          <button class="btn" id="expPdf" type="button">طباعة / PDF</button>
        </div>
      </div>

      <div class="grid stat-grid" style="margin-bottom:16px">
        ${View.stat('إجمالي المبيعات', fmtMoney(s.sales), { unit: 'ج.م', foot: s.invoiceCount + ' فاتورة' + (s.voidCount ? ' · ' + s.voidCount + ' ملغاة' : '') })}
        ${View.stat('عدد الخدمات', s.servicesCount, { unit: 'خدمة', foot: s.productsCount + ' منتج مباع' })}
        ${View.stat('الخصومات', fmtMoney(s.discounts), { unit: 'ج.م', tone: 'red' })}
        ${View.stat('عمولات الحلاقين', fmtMoney(s.commission), { unit: 'ج.م', tone: 'blue' })}
        ${View.stat('المصروفات', fmtMoney(s.expenses), { unit: 'ج.م', tone: 'red', foot: 'مشتريات: ' + fmtEGP(s.purchases) })}
        ${View.stat('صافي الربح', fmtMoney(s.profit), { unit: 'ج.م', tone: s.profit >= 0 ? 'green' : 'red', foot: 'مبيعات − عمولات − تكلفة بضاعة − مصروفات' })}
      </div>

      <div class="card" style="margin-bottom:14px">
        <div class="card-head"><h3>طرق الدفع</h3><span class="sub">${fmtDate(from)} — ${fmtDate(to)}</span></div>
        ${View.bars([
          { label: 'نقدي', value: s.cash, text: fmtMoney(s.cash) + ' ج.م' },
          { label: 'محفظة', value: s.wallet, text: fmtMoney(s.wallet) + ' ج.م' },
          { label: 'بطاقة', value: s.card, text: fmtMoney(s.card) + ' ج.م' }
        ])}
      </div>

      <div class="card" style="margin-bottom:14px">
        <div class="card-head"><h3>المبيعات يوم بيوم</h3><span class="sub">${dayRows.length} يوم فيه حركة</span></div>
        ${dayRows.length ? `<div class="table-wrap"><table>
          <thead><tr><th>اليوم</th><th>فواتير</th><th>خدمات</th><th>المبيعات</th><th>عمولات</th><th>مصروفات</th><th>صافي الربح</th></tr></thead>
          <tbody>${dayRows.map((r) => `<tr>
            <td class="num">${fmtDate(r.day)}</td><td class="num">${r.invoices}</td><td class="num">${r.services}</td>
            <td class="num"><b>${fmtMoney(r.sales)}</b></td><td class="num">${fmtMoney(r.commission)}</td>
            <td class="num">${fmtMoney(r.expenses)}</td>
            <td class="num" style="color:${r.profit >= 0 ? 'var(--ok)' : 'var(--bad)'}">${fmtMoney(r.profit)}</td></tr>`).join('')}</tbody>
          <tfoot><tr><td>الإجمالي</td><td class="num">${s.invoiceCount}</td><td class="num">${s.servicesCount}</td>
            <td class="num">${fmtMoney(s.sales)}</td><td class="num">${fmtMoney(s.commission)}</td>
            <td class="num">${fmtMoney(s.expenses + s.purchases)}</td><td class="num">${fmtMoney(s.profit)}</td></tr></tfoot>
        </table></div>` : '<div class="empty">مفيش حركة في الفترة دي</div>'}
      </div>

      <div class="grid" style="grid-template-columns:1fr 1fr;gap:14px" id="repRow">
        <div class="card">
          <div class="card-head"><h3>الخدمات الأكثر طلبًا</h3><span class="sub">${s.byService.length} صنف</span></div>
          ${s.byService.length ? `<div class="table-wrap"><table>
            <thead><tr><th>الصنف</th><th>النوع</th><th>العدد</th><th>الإيراد</th></tr></thead>
            <tbody>${s.byService.slice(0, 15).map((x) => `<tr>
              <td>${esc(x.name)}</td><td class="muted small">${x.kind === 'service' ? 'خدمة' : 'منتج'}</td>
              <td class="num">${x.count}</td><td class="num">${fmtMoney(x.revenue)}</td></tr>`).join('')}</tbody>
          </table></div>` : '<div class="empty">—</div>'}
        </div>
        <div class="card">
          <div class="card-head"><h3>أداء الحلاقين والعمولات</h3><span class="sub">الفترة كلها</span></div>
          ${s.byBarber.length ? `<div class="table-wrap"><table>
            <thead><tr><th>الحلاق</th><th>خدمات</th><th>إيراد</th><th>عمولة مستحقة</th></tr></thead>
            <tbody>${s.byBarber.map((b) => `<tr>
              <td><b>${esc(b.name)}</b></td><td class="num">${b.count}</td>
              <td class="num">${fmtMoney(b.revenue)}</td>
              <td class="num" style="color:var(--gold-2)"><b>${fmtMoney(b.commission)}</b></td></tr>`).join('')}</tbody>
            <tfoot><tr><td>الإجمالي</td><td class="num">${s.servicesCount}</td><td class="num">${fmtMoney(s.byBarber.reduce((a, b) => a + b.revenue, 0))}</td><td class="num">${fmtMoney(s.commission)}</td></tr></tfoot>
          </table></div>` : '<div class="empty">—</div>'}
        </div>
      </div>

      <div class="grid" style="grid-template-columns:1fr 1fr;gap:14px;margin-top:14px" id="repRow2">
        <div class="card">
          <div class="card-head"><h3>المصروفات بالبند</h3><span class="sub">${fmtMoney(s.expenses + s.purchases)}</span></div>
          ${Object.keys(expCats).length ? `<div class="table-wrap"><table>
            <thead><tr><th>البند</th><th>عدد</th><th>المبلغ</th></tr></thead>
            <tbody>${Object.keys(expCats).map((c) => `<tr><td>${esc(c)}</td><td class="num">${expCats[c].count}</td><td class="num">${fmtMoney(expCats[c].amount)}</td></tr>`).join('')}</tbody>
          </table></div>` : '<div class="empty">مفيش مصروفات</div>'}
        </div>
        <div class="card">
          <div class="card-head"><h3>حساب الربح</h3><span class="sub">كيف طلع الرقم</span></div>
          <div class="totals">
            <div class="tot-row"><span>إجمالي المبيعات</span><b>${fmtEGP(s.sales)}</b></div>
            <div class="tot-row"><span>− عمولات الحلاقين</span><b>− ${fmtEGP(s.commission)}</b></div>
            <div class="tot-row"><span>− تكلفة المنتجات المباعة</span><b>− ${fmtEGP(s.productCost)}</b></div>
            <div class="tot-row"><span>− المصروفات</span><b>− ${fmtEGP(s.expenses)}</b></div>
            <div class="tot-row grand"><span>صافي الربح</span><b>${fmtEGP(s.profit)}</b></div>
          </div>
          <p class="hint" style="margin-top:10px">المشتريات (${fmtEGP(s.purchases)}) مش بتتخصم من الربح هنا لأنها بتتحول لمخزون، وتكلفتها بتتحسب وقت البيع.</p>
        </div>
      </div>`;

    el.querySelector('#rFrom').addEventListener('change', (e) => { this.state.from = e.target.value; this.render(el); });
    el.querySelector('#rTo').addEventListener('change', (e) => { this.state.to = e.target.value; this.render(el); });
    el.querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', () => {
      const t = todayKey();
      const r = b.dataset.r;
      if (r === 'today') this.state = { from: t, to: t };
      if (r === 'yest') this.state = { from: addDaysKey(t, -1), to: addDaysKey(t, -1) };
      if (r === 'week') this.state = { from: weekStartKey(t), to: t };
      if (r === 'month') this.state = { from: monthStartKey(t), to: t };
      if (r === 'prev') {
        const prevEnd = addDaysKey(monthStartKey(t), -1);
        this.state = { from: monthStartKey(prevEnd), to: prevEnd };
      }
      this.render(el);
    }));
    el.querySelector('#expXls').addEventListener('click', () => this.exportExcel(s, dayRows, expCats));
    el.querySelector('#expPdf').addEventListener('click', () => this.exportPdfReport(s, dayRows, expCats));

    const fix = () => {
      const one = window.innerWidth < 900 ? '1fr' : '1fr 1fr';
      el.querySelector('#repRow').style.gridTemplateColumns = one;
      el.querySelector('#repRow2').style.gridTemplateColumns = one;
    };
    fix();
    window.addEventListener('resize', fix, { once: true });
  },

  reportHtml(s, dayRows, expCats) {
    const shop = Store.data.settings.shopName || 'صالون';
    const from = this.state.from, to = this.state.to;
    return `<style>
      body{font-family:Cairo,'Segoe UI',Tahoma,sans-serif;direction:rtl;color:#111;font-size:11px}
      h1{font-size:19px;margin:0 0 2px} h2{font-size:13px;margin:16px 0 6px;border-bottom:2px solid #d4af37;padding-bottom:3px}
      .meta{font-size:10px;color:#555;margin-bottom:8px}
      table{width:100%;border-collapse:collapse;font-size:10px;margin-bottom:6px}
      th,td{border:1px solid #bbb;padding:4px 6px;text-align:right}
      thead th{background:#f3ecc9;font-weight:700}
      .k{display:flex;justify-content:space-between;border-bottom:1px dotted #ccc;padding:2px 0}
      .tot{font-weight:700;font-size:12px;border-top:2px solid #000;padding-top:4px;margin-top:4px}
      .sum{display:grid;grid-template-columns:1fr 1fr;gap:2px 18px}
    </style>
    <h1>${esc(shop)} — تقرير</h1>
    <div class="meta">من ${fmtDate(from)} إلى ${fmtDate(to)} · طُبع ${fmtDate(todayKey())} ${timeOf(nowISO())}</div>
    <h2>الملخص</h2>
    <div class="sum">
      <div class="k"><span>إجمالي المبيعات</span><b>${fmtEGP(s.sales)}</b></div>
      <div class="k"><span>عدد الفواتير</span><b>${s.invoiceCount}</b></div>
      <div class="k"><span>عدد الخدمات</span><b>${s.servicesCount}</b></div>
      <div class="k"><span>منتجات مباعة</span><b>${s.productsCount}</b></div>
      <div class="k"><span>الخصومات</span><b>${fmtEGP(s.discounts)}</b></div>
      <div class="k"><span>عمولات الحلاقين</span><b>${fmtEGP(s.commission)}</b></div>
      <div class="k"><span>تكلفة المنتجات المباعة</span><b>${fmtEGP(s.productCost)}</b></div>
      <div class="k"><span>المصروفات</span><b>${fmtEGP(s.expenses)}</b></div>
      <div class="k"><span>المشتريات</span><b>${fmtEGP(s.purchases)}</b></div>
      <div class="k"><span>نقدي / محفظة / بطاقة</span><b>${fmtMoney(s.cash)} / ${fmtMoney(s.wallet)} / ${fmtMoney(s.card)}</b></div>
    </div>
    <div class="tot">صافي الربح: ${fmtEGP(s.profit)}</div>
    <h2>المبيعات يوم بيوم</h2>
    <table><thead><tr><th>اليوم</th><th>فواتير</th><th>خدمات</th><th>مبيعات</th><th>عمولات</th><th>مصروفات</th><th>ربح</th></tr></thead>
    <tbody>${dayRows.map((r) => `<tr><td>${fmtDate(r.day)}</td><td>${r.invoices}</td><td>${r.services}</td><td>${fmtMoney(r.sales)}</td><td>${fmtMoney(r.commission)}</td><td>${fmtMoney(r.expenses)}</td><td>${fmtMoney(r.profit)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><th>الإجمالي</th><th>${s.invoiceCount}</th><th>${s.servicesCount}</th><th>${fmtMoney(s.sales)}</th><th>${fmtMoney(s.commission)}</th><th>${fmtMoney(s.expenses + s.purchases)}</th><th>${fmtMoney(s.profit)}</th></tr></tfoot></table>
    <h2>أداء الحلاقين والعمولات</h2>
    <table><thead><tr><th>الحلاق</th><th>خدمات</th><th>إيراد</th><th>عمولة مستحقة</th></tr></thead>
    <tbody>${s.byBarber.map((b) => `<tr><td>${esc(b.name)}</td><td>${b.count}</td><td>${fmtMoney(b.revenue)}</td><td>${fmtMoney(b.commission)}</td></tr>`).join('') || '<tr><td colspan="4">لا يوجد</td></tr>'}</tbody>
    <tfoot><tr><th>الإجمالي</th><th>${s.servicesCount}</th><th>${fmtMoney(s.byBarber.reduce((a, b) => a + b.revenue, 0))}</th><th>${fmtMoney(s.commission)}</th></tr></tfoot></table>
    <h2>الخدمات الأكثر طلبًا</h2>
    <table><thead><tr><th>الصنف</th><th>النوع</th><th>عدد</th><th>إيراد</th></tr></thead>
    <tbody>${s.byService.slice(0, 20).map((x) => `<tr><td>${esc(x.name)}</td><td>${x.kind === 'service' ? 'خدمة' : 'منتج'}</td><td>${x.count}</td><td>${fmtMoney(x.revenue)}</td></tr>`).join('')}</tbody></table>
    <h2>المصروفات</h2>
    <table><thead><tr><th>البند</th><th>عدد</th><th>المبلغ</th></tr></thead>
    <tbody>${Object.keys(expCats).map((c) => `<tr><td>${esc(c)}</td><td>${expCats[c].count}</td><td>${fmtMoney(expCats[c].amount)}</td></tr>`).join('') || '<tr><td colspan="3">لا يوجد</td></tr>'}</tbody></table>`;
  },

  async exportExcel(s, dayRows, expCats) {
    const from = this.state.from, to = this.state.to;
    const sheets = [
      {
        name: 'الملخص', freeze: 1, headerRows: [1],
        rows: [
          ['البند', 'القيمة'],
          ['إجمالي المبيعات', s.sales], ['عدد الفواتير', s.invoiceCount],
          ['عدد الخدمات', s.servicesCount], ['منتجات مباعة', s.productsCount],
          ['الخصومات', s.discounts], ['عمولات الحلاقين', s.commission],
          ['تكلفة المنتجات المباعة', s.productCost], ['المصروفات', s.expenses],
          ['المشتريات', s.purchases], ['صافي الربح', s.profit],
          ['مبيعات نقدي', s.cash], ['مبيعات محفظة', s.wallet], ['مبيعات بطاقة', s.card],
          ['من', fmtDate(from)], ['إلى', fmtDate(to)]
        ]
      },
      {
        name: 'المبيعات يوم بيوم', freeze: 1, headerRows: [1],
        rows: [['اليوم', 'فواتير', 'خدمات', 'المبيعات', 'عمولات', 'مصروفات', 'صافي الربح']]
          .concat(dayRows.map((r) => [fmtDate(r.day), r.invoices, r.services, r.sales, r.commission, r.expenses, r.profit]))
          .concat([['الإجمالي', s.invoiceCount, s.servicesCount, s.sales, s.commission, s.expenses + s.purchases, s.profit]])
      },
      {
        name: 'الحلاقين', freeze: 1, headerRows: [1],
        rows: [['الحلاق', 'خدمات', 'إيراد', 'عمولة مستحقة']]
          .concat(s.byBarber.map((b) => [b.name, b.count, b.revenue, b.commission]))
          .concat([['الإجمالي', s.servicesCount, s.byBarber.reduce((a, b) => a + b.revenue, 0), s.commission]])
      },
      {
        name: 'الخدمات', freeze: 1, headerRows: [1],
        rows: [['الصنف', 'النوع', 'العدد', 'الإيراد']]
          .concat(s.byService.map((x) => [x.name, x.kind === 'service' ? 'خدمة' : 'منتج', x.count, x.revenue]))
      },
      {
        name: 'المصروفات', freeze: 1, headerRows: [1],
        rows: [['البند', 'عدد', 'المبلغ']].concat(Object.keys(expCats).map((c) => [c, expCats[c].count, expCats[c].amount]))
      },
      {
        name: 'الفواتير', freeze: 1, headerRows: [1],
        rows: [['الفاتورة', 'التاريخ', 'الوقت', 'العميل', 'الخدمات', 'الإجمالي', 'الدفع', 'الكاشير', 'الحالة']]
          .concat(s.invoices.slice().sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((i) => [
            i.number, fmtDate(dayKey(i.createdAt)), timeOf(i.createdAt), i.customerName || '',
            i.lines.map((l) => l.name).join(' + '), i.total, View.payLabel(i.payment), i.userName,
            i.status === 'void' ? 'ملغاة' : 'مدفوعة'
          ]))
      }
    ];
    const fallbackCsv = sheets.reduce((acc, sh) => acc.concat([['== ' + sh.name + ' ==']], sh.rows, [[]]), []);
    await Desk.exportXlsx({ filename: 'تقرير-صالون-' + from + '-الى-' + to + '.xlsx', sheets, fallbackCsv });
  },

  async exportPdfReport(s, dayRows, expCats) {
    const html = this.reportHtml(s, dayRows, expCats);
    await Desk.exportPdf({ filename: 'تقرير-صالون-' + this.state.from + '-الى-' + this.state.to + '.pdf', html });
  }
};
