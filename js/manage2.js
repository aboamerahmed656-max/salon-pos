/* ============================================================
   manage2.js — العملاء والمخزون
   ============================================================ */
Object.assign(Manage, {

  /* ================= العملاء ================= */
  renderCustomers(el) {
    let q = '';
    el.innerHTML = `
      <div class="card">
        <div class="card-head"><h3>العملاء</h3>
          <div style="display:flex;gap:8px;align-items:center">
            <input id="cusQ" placeholder="بحث بالاسم أو التليفون" style="background:var(--bg-2);border:1px solid var(--line);border-radius:8px;padding:8px 11px;font-size:13px;width:200px">
            <button class="btn btn-gold" id="addCus" type="button">+ عميل</button>
          </div></div>
        <div id="cusList"></div>
      </div>`;

    const draw = () => {
      const list = Store.data.customers.filter((c) => !q || (c.name || '').includes(q) || (c.phone || '').includes(q));
      const box = el.querySelector('#cusList');
      if (!list.length) { box.innerHTML = '<div class="empty">مفيش عملاء' + (q ? ' بالبحث ده' : ' — أضف عميل أو اختاره من شاشة الكاشير') + '</div>'; return; }
      box.innerHTML = `<div class="table-wrap"><table>
        <thead><tr><th>الاسم</th><th>التليفون</th><th>الزيارات</th><th>إجمالي الصرف</th><th>آخر زيارة</th><th>ملاحظات</th><th></th></tr></thead>
        <tbody>${list.map((c) => {
          const st = Store.customerStats(c.id);
          return `<tr>
            <td><b>${esc(c.name)}</b></td>
            <td class="num">${esc(c.phone || '—')}</td>
            <td class="num">${st.visits}</td>
            <td class="num">${fmtEGP(st.total)}</td>
            <td class="num">${st.last ? fmtDate(dayKey(st.last)) + ' ' + timeOf(st.last) : '—'}</td>
            <td class="muted small">${esc(c.notes || '')}</td>
            <td style="white-space:nowrap">
              <button class="btn btn-sm" data-view="${c.id}" type="button">السجل</button>
              <button class="btn btn-sm" data-edit="${c.id}" type="button">تعديل</button>
              <button class="btn btn-sm btn-danger" data-del="${c.id}" type="button">حذف</button>
            </td></tr>`;
        }).join('')}</tbody></table></div>`;
      box.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => this.customerDetails(b.dataset.view)));
      box.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => this.customerForm(b.dataset.edit)));
      box.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
        const c = Store.customer(b.dataset.del);
        if (!(await UI.confirm('حذف عميل «' + esc(c.name) + '»؟ الفواتير القديمة تفضل زي ما هي.', { danger: true, yes: 'حذف' }))) return;
        const before = JSON.parse(JSON.stringify(c));
        Store.data.customers = Store.data.customers.filter((x) => x.id !== c.id);
        Store.audit('delete', 'customer', c.id, before, null);
        Store.save(); draw(); UI.toast('تم الحذف', 'ok');
      }));
    };

    el.querySelector('#cusQ').addEventListener('input', (e) => { q = e.target.value.trim(); draw(); });
    el.querySelector('#addCus').addEventListener('click', () => this.customerForm(null));
    draw();
  },

  customerForm(id) {
    const c = id ? Store.customer(id) : { name: '', phone: '', notes: '' };
    formModal({
      title: id ? 'تعديل عميل' : 'عميل جديد',
      fields: [
        { key: 'name', label: 'الاسم', value: c.name, required: true },
        { key: 'phone', label: 'رقم التليفون', value: c.phone },
        { key: 'notes', label: 'ملاحظات', type: 'textarea', value: c.notes }
      ],
      onSave: (v) => {
        if (id) {
          const before = JSON.parse(JSON.stringify(c));
          Object.assign(c, { name: v.name, phone: v.phone, notes: v.notes });
          Store.audit('update', 'customer', c.id, before, c);
        } else {
          const nc = { id: uid('cus'), name: v.name, phone: v.phone, notes: v.notes, createdAt: nowISO() };
          Store.data.customers.unshift(nc);
          Store.audit('create', 'customer', nc.id, null, nc);
        }
        Store.save(); App.renderView(); UI.toast('تم الحفظ', 'ok');
        return true;
      }
    });
  },

  customerDetails(id) {
    const c = Store.customer(id);
    const st = Store.customerStats(id);
    UI.modal({
      title: c.name,
      wide: true,
      body: `
        <div class="grid stat-grid" style="margin-bottom:14px">
          ${View.stat('عدد الزيارات', st.visits, { unit: 'زيارة' })}
          ${View.stat('إجمالي الصرف', fmtMoney(st.total), { unit: 'ج.م' })}
          ${View.stat('آخر زيارة', st.last ? fmtDate(dayKey(st.last)) : '—', { foot: st.last ? timeOf(st.last) : '' })}
        </div>
        <div class="small muted" style="margin-bottom:10px">التليفون: <b style="color:var(--text)">${esc(c.phone || '—')}</b>${c.notes ? ' · ' + esc(c.notes) : ''}</div>
        <div class="table-wrap"><table>
          <thead><tr><th>الفاتورة</th><th>التاريخ</th><th>الخدمات</th><th>الإجمالي</th><th>الدفع</th></tr></thead>
          <tbody>${st.invoices.map((i) => `<tr>
            <td>${esc(i.number)}</td><td class="num">${fmtDate(dayKey(i.createdAt))} ${timeOf(i.createdAt)}</td>
            <td class="muted">${i.lines.map((l) => esc(l.name)).join(' + ')}</td>
            <td class="num"><b>${fmtMoney(i.total)}</b></td><td>${View.payTag(i.payment)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">مفيش زيارات</td></tr>'}</tbody>
        </table></div>`,
      footer: '<button class="btn" data-close type="button">إغلاق</button>'
    });
  },

  /* ================= المخزون ================= */
  renderInventory(el) {
    const canEdit = App.can('manage');
    const rows = Store.data.products;
    const low = Store.lowStock();
    const totalValue = r2(rows.reduce((a, p) => a + num(p.qty) * num(p.costPrice), 0));
    el.innerHTML = `
      <div class="grid stat-grid" style="margin-bottom:16px">
        ${View.stat('عدد المنتجات', rows.length, { unit: 'منتج' })}
        ${View.stat('قيمة المخزون (بسعر التكلفة)', fmtMoney(totalValue), { unit: 'ج.م' })}
        ${View.stat('منتجات تحتاج توريد', low.length, { unit: 'منتج', tone: low.length ? 'red' : 'green' })}
      </div>
      <div class="card">
        <div class="card-head"><h3>المنتجات</h3>
          ${canEdit ? '<button class="btn btn-gold" id="addPrd" type="button">+ منتج</button>' : ''}</div>
        <div class="table-wrap"><table>
          <thead><tr><th>المنتج</th><th>سعر الشراء</th><th>سعر البيع</th><th>المتاح</th><th>حد التنبيه</th><th>الربح/وحدة</th><th>الحالة</th><th></th></tr></thead>
          <tbody>${rows.length ? rows.map((p) => {
            const isLow = num(p.qty) <= num(p.lowStock);
            return `<tr>
              <td><b>${esc(p.name)}</b>${p.unit ? ` <span class="small muted">/ ${esc(p.unit)}</span>` : ''}</td>
              <td class="num">${fmtMoney(p.costPrice)}</td>
              <td class="num">${fmtMoney(p.salePrice)}</td>
              <td class="num"><b style="color:${isLow ? 'var(--bad)' : 'var(--text)'}">${num(p.qty)}</b></td>
              <td class="num muted">${num(p.lowStock)}</td>
              <td class="num">${fmtMoney(num(p.salePrice) - num(p.costPrice))}</td>
              <td>${isLow ? '<span class="tag tag-void">مخزون منخفض</span>' : '<span class="tag tag-ok">متاح</span>'}</td>
              <td style="white-space:nowrap">
                ${canEdit ? `<button class="btn btn-sm btn-ok" data-restock="${p.id}" type="button">توريد</button>
                <button class="btn btn-sm" data-edit="${p.id}" type="button">تعديل</button>
                <button class="btn btn-sm btn-danger" data-del="${p.id}" type="button">حذف</button>` : ''}
              </td></tr>`;
          }).join('') : '<tr><td colspan="8" class="empty">مفيش منتجات</td></tr>'}</tbody>
        </table></div>
        <p class="hint" style="margin-top:10px">المنتجات المباعة بتتخصم من المخزون أوتوماتيك مع كل فاتورة.</p>
      </div>`;

    if (el.querySelector('#addPrd')) el.querySelector('#addPrd').addEventListener('click', () => this.productForm(null));
    el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => this.productForm(b.dataset.edit)));
    el.querySelectorAll('[data-restock]').forEach((b) => b.addEventListener('click', () => this.restock(b.dataset.restock)));
    el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      const p = Store.product(b.dataset.del);
      if (!(await UI.confirm('حذف منتج «' + esc(p.name) + '»؟', { danger: true, yes: 'حذف' }))) return;
      const before = JSON.parse(JSON.stringify(p));
      Store.data.products = Store.data.products.filter((x) => x.id !== p.id);
      Store.audit('delete', 'product', p.id, before, null);
      Store.save(); App.renderView(); UI.toast('تم الحذف', 'ok');
    }));
  },

  productForm(id) {
    const p = id ? Store.product(id) : { name: '', costPrice: '', salePrice: '', qty: 0, lowStock: 3, unit: 'قطعة' };
    formModal({
      title: id ? 'تعديل منتج' : 'منتج جديد',
      fields: [
        { key: 'name', label: 'اسم المنتج', value: p.name, required: true },
        { key: 'costPrice', label: 'سعر الشراء', type: 'number', value: p.costPrice, required: true },
        { key: 'salePrice', label: 'سعر البيع', type: 'number', value: p.salePrice, required: true },
        { key: 'qty', label: 'الكمية المتاحة', type: 'number', value: p.qty },
        { key: 'lowStock', label: 'حد التنبيه', type: 'number', value: p.lowStock },
        { key: 'unit', label: 'الوحدة', value: p.unit }
      ],
      onSave: (v) => {
        if (id) {
          const before = JSON.parse(JSON.stringify(p));
          Object.assign(p, { name: v.name, costPrice: r2(v.costPrice), salePrice: r2(v.salePrice), qty: num(v.qty), lowStock: num(v.lowStock), unit: v.unit });
          Store.audit('update', 'product', p.id, before, p);
        } else {
          const np = { id: uid('prd'), name: v.name, costPrice: r2(v.costPrice), salePrice: r2(v.salePrice), qty: num(v.qty), lowStock: num(v.lowStock), unit: v.unit, active: true };
          Store.data.products.push(np);
          Store.audit('create', 'product', np.id, null, np);
        }
        Store.save(); App.renderView(); UI.toast('تم الحفظ', 'ok');
        return true;
      }
    });
  },

  restock(id) {
    const p = Store.product(id);
    formModal({
      title: 'توريد ' + p.name,
      fields: [
        { key: 'qty', label: 'الكمية المضافة', type: 'number', value: 1, required: true },
        { key: 'cost', label: 'إجمالي تكلفة التوريد (ج.م)', type: 'number', value: r2(num(p.costPrice)), hint: 'يتسجل في الخزينة كمشتريات' },
        { key: 'note', label: 'ملاحظة / المورد', value: '' }
      ],
      saveLabel: 'توريد',
      onSave: (v) => {
        if (v.qty <= 0) { UI.toast('الكمية غلط', 'bad'); return false; }
        const before = { qty: p.qty };
        p.qty = r2(num(p.qty) + num(v.qty));
        if (v.cost > 0) {
          Store.data.expenses.unshift({
            id: uid('exp'), createdAt: nowISO(), kind: 'purchase', category: 'مشتريات مخزون',
            amount: r2(v.cost), note: (v.note ? v.note + ' — ' : '') + p.name + ' × ' + v.qty,
            userId: (App.currentUser() || {}).id, userName: (App.currentUser() || {}).name
          });
        }
        Store.audit('restock', 'product', p.id, before, { qty: p.qty }, 'توريد ' + v.qty);
        Store.save(); App.renderView(); UI.toast('تم التوريد', 'ok');
        return true;
      }
    });
  }
});
