/* ============================================================
   desktop.js — تكامل سطح المكتب (Electron): طباعة، Excel، PDF، نسخ
   ============================================================ */
const Desk = {
  get isDesktop() { return !!(window.api && window.api.isDesktop); },

  info() {
    if (!this.isDesktop) return null;
    const r = window.api.info();
    return r && r.ok ? r : null;
  },

  /* ---------- إيصال 80 مم ---------- */
  receiptHtml(inv) {
    const s = Store.data.settings;
    const rows = inv.lines.map((l) => `
      <tr>
        <td class="n">${esc(l.name)}${l.kind === 'service' && l.barberName ? `<span class="b">${esc(l.barberName)}</span>` : ''}</td>
        <td class="c">${num(l.qty)}</td>
        <td class="l">${fmtMoney(Store.lineNet(l))}</td>
      </tr>`).join('');
    return `<style>
      @page{size:80mm auto;margin:0}
      body{margin:0;padding:0}
      .rc{width:72mm;margin:0 auto;font-family:Cairo,'Segoe UI',Tahoma,sans-serif;direction:rtl;color:#000;font-size:11.5px;line-height:1.5;padding:2mm 0}
      .rc h1{font-size:16px;text-align:center;margin:0 0 1px;font-weight:700}
      .rc .sub{text-align:center;font-size:9.5px;margin-bottom:5px}
      .rc .hr{border-top:1px dashed #000;margin:4px 0}
      .rc .row{display:flex;justify-content:space-between;font-size:11px;padding:1px 0}
      .rc .row b{font-weight:700}
      .rc table{width:100%;border-collapse:collapse;font-size:11px;table-layout:fixed}
      .rc th{font-size:9.5px;border-bottom:1px solid #000;padding:2px 0;text-align:right}
      .rc td{padding:2px 0;vertical-align:top}
      .rc td.c{text-align:center;width:12mm}
      .rc td.l{text-align:left;width:18mm;font-variant-numeric:tabular-nums}
      .rc .n .b{display:block;font-size:9px;color:#333}
      .rc .tot{display:flex;justify-content:space-between;font-size:12px;padding:1px 0}
      .rc .grand{display:flex;justify-content:space-between;font-size:15px;font-weight:700;border-top:2px solid #000;border-bottom:2px solid #000;padding:3px 0;margin:4px 0}
      .rc .foot{text-align:center;font-size:9.5px;margin-top:6px}
    </style>
    <div class="rc">
      <h1>${esc(s.shopName || 'صالون')}</h1>
      <div class="sub">${esc(s.phone || '')}${s.address ? ' — ' + esc(s.address) : ''}</div>
      <div class="hr"></div>
      <div class="row"><span>فاتورة</span><b>${esc(inv.number)}</b></div>
      <div class="row"><span>${fmtDate(dayKey(inv.createdAt))}</span><span>${timeOf(inv.createdAt)}</span></div>
      <div class="row"><span>العميل</span><span>${esc(inv.customerName || 'عميل نقدي')}</span></div>
      <div class="row"><span>الكاشير</span><span>${esc(inv.userName)}</span></div>
      <div class="hr"></div>
      <table>
        <thead><tr><th>الخدمة</th><th class="c">عدد</th><th class="l">القيمة</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="hr"></div>
      <div class="tot"><span>الإجمالي</span><span>${fmtMoney(inv.subtotal)}</span></div>
      ${inv.discountTotal ? `<div class="tot"><span>الخصم</span><span dir="ltr">-${fmtMoney(inv.discountTotal)}</span></div>` : ''}
      <div class="grand"><span>المطلوب</span><span>${fmtMoney(inv.total)} ج.م</span></div>
      <div class="tot"><span>طريقة الدفع</span><span>${View.payLabel(inv.payment)}</span></div>
      ${inv.payment === 'cash' ? `<div class="tot"><span>المدفوع</span><span>${fmtMoney(inv.paid)}</span></div>
      <div class="tot"><span>الباقي</span><b>${fmtMoney(inv.change)}</b></div>` : ''}
      <div class="foot">${esc(s.receiptFooter || '')}</div>
      <div class="foot">${esc(inv.number)}</div>
    </div>`;
  },

  async printReceipt(inv) {
    const html = this.receiptHtml(inv);
    if (!this.isDesktop) { UI.printHTML(html); return; }
    UI.toast('جاري الإرسال للطابعة...', '', 1500);
    const r = await window.api.printReceipt({ html, silent: true });
    if (r && r.ok) UI.toast('تمت الطباعة', 'ok');
    else if (r && r.canceled) { /* المستخدم أغلق النافذة */ }
    else UI.toast('الطباعة لم تكتمل: ' + ((r && (r.reason || r.error)) || 'راجع الطابعة'), 'warn', 6000);
  },

  /* ---------- Excel ---------- */
  async exportXlsx(payload) {
    if (this.isDesktop) {
      const r = await window.api.exportXlsx(payload);
      if (r && r.ok) { UI.toast('تم حفظ ملف Excel: ' + r.path, 'ok', 6000); return r; }
      if (r && r.canceled) return r;
      UI.toast('فشل تصدير Excel: ' + ((r && r.error) || ''), 'bad', 6000);
      return r;
    }
    // متصفح: CSV يفتح في Excel
    UI.download((payload.filename || 'تقرير').replace(/\.xlsx$/, '.csv'), UI.csv(payload.fallbackCsv || []), 'text/csv');
    UI.toast('تم تنزيل التقرير كـ CSV (يفتح في Excel)', 'ok');
    return { ok: true };
  },

  /* ---------- PDF ---------- */
  async exportPdf(payload) {
    if (this.isDesktop) {
      const r = await window.api.exportPdf(payload);
      if (r && r.ok) { UI.toast('تم حفظ PDF: ' + r.path, 'ok', 6000); return r; }
      if (r && r.canceled) return r;
      UI.toast('فشل إنشاء PDF: ' + ((r && r.error) || ''), 'bad', 6000);
      return r;
    }
    UI.printHTML(payload.html);
    return { ok: true };
  },

  /* ---------- النسخ الاحتياطي ---------- */
  async backup() {
    const payload = { app: 'salon-pos', version: 1, exportedAt: nowISO(), data: Store.data };
    const json = JSON.stringify(payload);
    if (this.isDesktop) {
      const r = await window.api.backup(json);
      if (r && r.ok) UI.toast('تم حفظ النسخة: ' + r.path, 'ok', 6000);
      else if (r && !r.canceled) UI.toast('فشل الحفظ', 'bad');
      return r;
    }
    UI.download('نسخة-صالون-' + todayKey() + '.json', json, 'application/json');
    return { ok: true };
  },

  async restore() {
    if (this.isDesktop) {
      const r = await window.api.restore();
      if (!r || !r.ok) return null;
      return r.json;
    }
    return new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.json';
      inp.onchange = () => {
        const f = inp.files[0];
        if (!f) return resolve(null);
        const rd = new FileReader();
        rd.onload = () => resolve(rd.result);
        rd.readAsText(f);
      };
      inp.click();
    });
  },

  openDataFolder() {
    if (this.isDesktop) window.api.openDataFolder();
    else UI.toast('المجلد متاح في نسخة سطح المكتب فقط', 'warn');
  }
};
