/* ============================================================
   dashboard.js — لوحة التحكم
   ============================================================ */
const Dashboard = {
  render(el) {
    const t = todayKey();
    const today = Store.stats(t, t);
    const yest = Store.stats(addDaysKey(t, -1), addDaysKey(t, -1));
    const week = Store.stats(weekStartKey(t), t);
    const month = Store.stats(monthStartKey(t), t);
    const low = Store.lowStock();
    const canProfit = App.can('profit');
    const diff = today.sales - yest.sales;
    const diffPct = yest.sales > 0 ? Math.round(diff / yest.sales * 100) : null;

    el.innerHTML = `
      <div class="grid stat-grid" style="margin-bottom:16px">
        ${View.stat('مبيعات اليوم', fmtMoney(today.sales), {
          unit: 'ج.م', tone: '',
          foot: diffPct === null ? 'أول يوم مبيعات' : (diff >= 0 ? '▲ ' + diffPct + '% عن أمس' : '▼ ' + Math.abs(diffPct) + '% عن أمس')
        })}
        ${View.stat('عدد العملاء اليوم', today.customersCount, { unit: 'عميل', foot: today.invoiceCount + ' فاتورة' })}
        ${View.stat('الخدمات المنفذة', today.servicesCount, { unit: 'خدمة', foot: today.productsCount ? today.productsCount + ' منتج مباع' : 'النهارده' })}
        ${canProfit ? View.stat('المصروفات', fmtMoney(today.expenses + today.purchases), { unit: 'ج.م', tone: 'red', foot: 'مصروفات + مشتريات' }) : ''}
        ${canProfit ? View.stat('صافي ربح اليوم', fmtMoney(today.profit), { unit: 'ج.م', tone: today.profit >= 0 ? 'green' : 'red', foot: 'بعد العمولات والتكلفة والمصروفات' }) : ''}
        ${canProfit ? View.stat('عمولات الحلاقين اليوم', fmtMoney(today.commission), { unit: 'ج.م', tone: 'blue', foot: 'مستحقة عن اليوم' }) : ''}
      </div>

      <div class="grid" style="grid-template-columns:1.15fr .85fr;gap:14px" id="dashRow">
        <div class="card">
          <div class="card-head"><h3>أكثر الحلاقين تحقيقًا اليوم</h3><span class="sub">بعد الخصم</span></div>
          ${today.byBarber.length ? View.bars(today.byBarber.slice(0, 6).map((b) => ({ label: b.name, value: b.revenue, text: fmtMoney(b.revenue) + ' ج.م' }))) : '<div class="empty">مفيش مبيعات النهارده لسه</div>'}
          <div class="card-head" style="margin:18px 0 10px"><h3>الخدمات الأكثر طلبًا</h3><span class="sub">اليوم</span></div>
          ${today.byService.length ? View.bars(today.byService.slice(0, 5).map((s) => ({ label: s.name, value: s.count, text: s.count + ' ×' }))) : '<div class="empty">—</div>'}
        </div>

        <div class="card">
          <div class="card-head"><h3>المقارنة</h3><span class="sub">مبيعات</span></div>
          ${View.bars([
            { label: 'اليوم', value: today.sales, text: fmtMoney(today.sales) },
            { label: 'أمس', value: yest.sales, text: fmtMoney(yest.sales) },
            { label: 'هذا الأسبوع', value: week.sales, text: fmtMoney(week.sales) },
            { label: 'هذا الشهر', value: month.sales, text: fmtMoney(month.sales) }
          ])}
          <div style="margin-top:16px;display:flex;flex-direction:column;gap:8px">
            <div class="tot-row"><span>فواتير الأسبوع</span><b>${week.invoiceCount}</b></div>
            <div class="tot-row"><span>فواتير الشهر</span><b>${month.invoiceCount}</b></div>
            <div class="tot-row"><span>متوسط الفاتورة (الشهر)</span><b>${fmtEGP(month.invoiceCount ? month.sales / month.invoiceCount : 0)}</b></div>
            ${canProfit ? `<div class="tot-row"><span>صافي ربح الشهر</span><b style="color:var(--ok)">${fmtEGP(month.profit)}</b></div>` : ''}
            ${canProfit ? `<div class="tot-row"><span>نقدية الخزنة المتوقعة</span><b>${fmtEGP(Store.cashExpected(t))}</b></div>` : ''}
          </div>
          <button class="btn btn-block" id="goTreasury" type="button" style="margin-top:14px">تقفيل الخزنة</button>
        </div>
      </div>

      ${low.length ? `<div class="card" style="margin-top:14px;border-color:rgba(240,160,32,.45)">
        <div class="card-head"><h3 style="color:#ffd08a">تنبيه مخزون منخفض</h3><span class="sub">${low.length} منتج</span></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${low.map((p) => `<span class="chip" style="border-color:rgba(240,160,32,.45)">${esc(p.name)} — متاح ${num(p.qty)}</span>`).join('')}
        </div>
        <button class="btn btn-sm" id="goInv" type="button" style="margin-top:12px">فتح المخزون</button>
      </div>` : ''}

      <div class="card" style="margin-top:14px">
        <div class="card-head"><h3>آخر الفواتير</h3>
          <button class="btn btn-sm" id="goInv2" type="button">كل الفواتير</button></div>
        <div id="recentInv"></div>
      </div>`;

    const recent = Store.data.invoices.slice(0, 8);
    const box = el.querySelector('#recentInv');
    if (!recent.length) box.innerHTML = '<div class="empty">لسه مفيش فواتير. اضغط «بيع جديد».</div>';
    else {
      box.innerHTML = `<div class="table-wrap"><table>
        <thead><tr><th>الفاتورة</th><th>الوقت</th><th>العميل</th><th>الإجمالي</th><th>الدفع</th><th>الكاشير</th></tr></thead>
        <tbody>${recent.map((i) => `<tr data-inv="${i.id}" style="cursor:pointer">
          <td><b>${esc(i.number)}</b>${i.status === 'void' ? ' <span class="tag tag-void">ملغاة</span>' : ''}</td>
          <td class="num">${timeOf(i.createdAt)}</td>
          <td>${esc(i.customerName || '—')}</td>
          <td class="num"><b>${fmtMoney(i.total)}</b></td>
          <td>${View.payTag(i.payment)}</td>
          <td class="muted">${esc(i.userName)}</td></tr>`).join('')}</tbody>
      </table></div>`;
      box.querySelectorAll('[data-inv]').forEach((tr) => tr.addEventListener('click', () => Manage.invoiceDetails(tr.dataset.inv)));
    }

    el.querySelector('#goTreasury').addEventListener('click', () => App.navigate('treasury'));
    if (el.querySelector('#goInv')) el.querySelector('#goInv').addEventListener('click', () => App.navigate('inventory'));
    el.querySelector('#goInv2').addEventListener('click', () => App.navigate('invoices'));

    // على الموبايل: عمود واحد
    const row = el.querySelector('#dashRow');
    const fix = () => { row.style.gridTemplateColumns = window.innerWidth < 900 ? '1fr' : '1.15fr .85fr'; };
    fix();
    window.addEventListener('resize', fix, { once: true });
  }
};
