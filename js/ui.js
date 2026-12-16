/* ============================================================
   ui.js — أدوات الواجهة: تنبيهات، نوافذ، تنزيل، طباعة
   ============================================================ */
const UI = {
  toastRoot: null,
  toast(msg, type, ms) {
    if (!this.toastRoot) this.toastRoot = document.getElementById('toastRoot');
    const el = document.createElement('div');
    el.className = 'toast ' + (type || '');
    el.textContent = msg;
    this.toastRoot.appendChild(el);
    const t = ms || (type === 'bad' ? 5200 : 2800);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .25s'; setTimeout(() => el.remove(), 260); }, t);
  },

  modal(opts) {
    const root = document.getElementById('modalRoot');
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `
      <div class="modal ${opts.wide ? 'wide' : ''}" role="dialog" aria-modal="true">
        <div class="modal-head">
          <h3>${esc(opts.title || '')}</h3>
          <button class="icon-btn" data-close type="button" aria-label="إغلاق">✕</button>
        </div>
        <div class="modal-body">${opts.body || ''}</div>
        ${opts.footer === null ? '' : `<div class="modal-foot">${opts.footer || '<button class="btn" data-close type="button">إغلاق</button>'}</div>`}
      </div>`;
    root.appendChild(back);
    const close = () => { back.remove(); document.removeEventListener('keydown', onKey); if (opts.onClose) opts.onClose(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    back.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
    back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
    const api = { el: back, modal: back.querySelector('.modal'), body: back.querySelector('.modal-body'), close };
    if (opts.onMount) opts.onMount(api);
    return api;
  },

  confirm(msg, opts) {
    opts = opts || {};
    return new Promise((resolve) => {
      let done = false;
      const m = this.modal({
        title: opts.title || 'تأكيد',
        body: `<p style="margin:0 0 6px;font-size:14px;line-height:1.8">${msg}</p>`,
        footer: `<button class="btn ${opts.danger ? 'btn-danger' : 'btn-gold'}" data-yes type="button">${esc(opts.yes || 'تأكيد')}</button>
                 <button class="btn" data-close type="button">${esc(opts.no || 'إلغاء')}</button>`,
        onMount: (api) => {
          api.el.querySelector('[data-yes]').addEventListener('click', () => { done = true; api.close(); resolve(true); });
        },
        onClose: () => { if (!done) resolve(false); }
      });
      return m;
    });
  },

  empty(msg, actionLabel, actionFn) {
    const div = document.createElement('div');
    div.className = 'empty';
    div.innerHTML = esc(msg) + (actionLabel ? `<div style="margin-top:14px"><button class="btn btn-gold btn-sm" type="button">${esc(actionLabel)}</button></div>` : '');
    if (actionLabel && actionFn) div.querySelector('button').addEventListener('click', actionFn);
    return div;
  },

  download(filename, content, mime) {
    try {
      const blob = new Blob([content], { type: (mime || 'text/plain') + ';charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
      return true;
    } catch (e) {
      console.error(e);
      this.toast('تعذّر التنزيل على هذا المتصفح', 'bad');
      return false;
    }
  },

  /* CSV يفتح في Excel مع دعم العربية */
  csv(rows) {
    const esc2 = (v) => {
      const s = String(v == null ? '' : v);
      return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return '\ufeff' + rows.map((r) => r.map(esc2).join(',')).join('\r\n');
  },

  printHTML(html) {
    const area = document.getElementById('printArea');
    area.innerHTML = html;
    const cleanup = () => { area.innerHTML = ''; window.removeEventListener('afterprint', cleanup); };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => { window.print(); }, 60);
    setTimeout(cleanup, 60000);
  },

  /* زر مع تأكيد مزدوج للعمليات الخطيرة */
  async confirmType(title, msg, word) {
    return new Promise((resolve) => {
      let done = false;
      const m = this.modal({
        title,
        body: `<p style="margin:0 0 12px;font-size:14px;line-height:1.8">${msg}</p>
               <div class="field"><label>اكتب «${esc(word)}» للتأكيد</label><input id="ctInput" autocomplete="off"></div>`,
        footer: `<button class="btn btn-danger" data-yes type="button">تنفيذ</button>
                 <button class="btn" data-close type="button">إلغاء</button>`,
        onMount: (api) => {
          api.el.querySelector('[data-yes]').addEventListener('click', () => {
            const v = api.el.querySelector('#ctInput').value.trim();
            if (v !== word) { UI.toast('الكلمة غير مطابقة', 'bad'); return; }
            done = true; api.close(); resolve(true);
          });
          api.el.querySelector('#ctInput').focus();
        },
        onClose: () => { if (!done) resolve(false); }
      });
      return m;
    });
  }
};

/* ---------- نموذج عام (إضافة/تعديل) ---------- */
function formModal(opts) {
  const fields = opts.fields || [];
  const body = fields.map((f) => {
    const id = 'fm_' + f.key;
    const v = f.value == null ? '' : f.value;
    if (f.type === 'select') {
      return `<div class="field"><label>${esc(f.label)}</label>
        <select id="${id}">${(f.options || []).map((o) => `<option value="${esc(o.v)}" ${String(o.v) === String(v) ? 'selected' : ''}>${esc(o.l)}</option>`).join('')}</select>
        ${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}</div>`;
    }
    if (f.type === 'textarea') {
      return `<div class="field"><label>${esc(f.label)}</label><textarea id="${id}">${esc(v)}</textarea>
        ${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}</div>`;
    }
    const type = f.type === 'number' ? 'text' : (f.type || 'text');
    const mode = f.type === 'number' ? 'inputmode="decimal"' : '';
    return `<div class="field"><label>${esc(f.label)}</label>
      <input id="${id}" type="${type}" value="${esc(v)}" ${mode} ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''} autocomplete="off">
      ${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}</div>`;
  }).join('');
  const api = UI.modal({
    title: opts.title,
    wide: opts.wide,
    body,
    footer: `<button class="btn btn-gold" id="fmSave" type="button">${esc(opts.saveLabel || 'حفظ')}</button>
             <button class="btn" data-close type="button">إلغاء</button>`,
    onMount: (a) => {
      const first = a.el.querySelector('input,select,textarea');
      if (first) first.focus();
      a.el.querySelector('#fmSave').addEventListener('click', async () => {
        const vals = {};
        for (const f of fields) {
          const inp = a.el.querySelector('#fm_' + f.key);
          vals[f.key] = f.type === 'number' ? num(inp.value) : inp.value.trim();
          if (f.required && (vals[f.key] === '' || vals[f.key] == null)) {
            UI.toast('اكتب ' + f.label, 'bad'); inp.focus(); return;
          }
        }
        const res = await opts.onSave(vals, a);
        if (res !== false) a.close();
      });
    }
  });
  return api;
}


/* ---------- أيقونات SVG ---------- */
const ICON_PATHS = {
  dashboard: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/>',
  cashier: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h4"/>',
  invoices: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/>',
  customers: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M17 5.6a3 3 0 0 1 0 5.4M18.5 20c0-2.2-.8-4-2.2-5.2"/>',
  inventory: '<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  treasury: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10.5h18"/><circle cx="17" cy="15" r="1.3"/>',
  services: '<circle cx="7" cy="18" r="2.6"/><circle cx="17" cy="18" r="2.6"/><path d="M9 16L18 3M15 16L6 3"/>',
  barbers: '<rect x="8" y="3" width="8" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h8"/>',
  reports: '<path d="M4 20V11M10 20V4M16 20v-6M22 20H2"/>',
  users: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  audit: '<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4" cy="6" r="1.4"/><circle cx="4" cy="12" r="1.4"/><circle cx="4" cy="18" r="1.4"/>',
  settings: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.2 5.2l2.1 2.1M16.7 16.7l2.1 2.1M18.8 5.2l-2.1 2.1M7.3 16.7l-2.1 2.1"/>',
  cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.8"/>',
  wallet: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M10 18.5h4"/>',
  card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  print: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 17h12v4H6z"/>',
  check: '<path d="M4 12.5l5 5L20 6.5"/>',
  warn: '<path d="M12 3l9 17H3z"/><path d="M12 9v5M12 17v.5"/>'
};
function icon(name, size) {
  const p = ICON_PATHS[name];
  if (!p) return '';
  const s = size || 18;
  return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}

/* ---------- أشياء مشتركة للعرض ---------- */
const View = {
  payLabel(p) { return p === 'cash' ? 'نقدي' : p === 'wallet' ? 'محفظة إلكترونية' : p === 'card' ? 'بطاقة' : p; },
  payTag(p) { return `<span class="tag tag-${p}">${this.payLabel(p)}</span>`; },
  stat(label, value, opts) {
    opts = opts || {};
    return `<div class="stat ${opts.tone || ''}">
      <div class="label">${esc(label)}</div>
      <div class="value">${value}${opts.unit ? `<small>${esc(opts.unit)}</small>` : ''}</div>
      ${opts.foot ? `<div class="foot">${opts.foot}</div>` : ''}
    </div>`;
  },
  bars(rows, max) {
    const m = max || Math.max(1, ...rows.map((r) => r.value));
    return `<div class="bars">${rows.map((r) => `
      <div class="bar-row">
        <span class="muted" title="${esc(r.label)}">${esc(r.label)}</span>
        <span class="bar-track"><span class="bar-fill" style="width:${Math.max(2, Math.round(r.value / m * 100))}%"></span></span>
        <span class="bar-val">${esc(r.text || fmtMoney(r.value))}</span>
      </div>`).join('')}</div>`;
  }
};
