/* ============================================================
   main.js — تطبيق سطح المكتب (Electron)
   ============================================================ */
const { app, BrowserWindow, ipcMain, dialog, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { Database } = require('./db');

app.commandLine.appendSwitch('lang', 'ar-EG');

// مسار بيانات مخصص (للاختبار أو لنقل البيانات)
if (process.env.SALON_DATA_DIR) {
  try { app.setPath('userData', process.env.SALON_DATA_DIR); } catch (e) {}
}

let win = null;
let db = null;
let dbPath = '';
let backupDir = '';

function createWindow() {
  let w = 1440, h = 920;
  if (process.env.SALON_WIN_SIZE) {
    const parts = process.env.SALON_WIN_SIZE.split('x').map(Number);
    if (parts.length === 2 && parts[0] > 300 && parts[1] > 300) { w = parts[0]; h = parts[1]; }
  }
  win = new BrowserWindow({
    width: w, height: h, minWidth: 820, minHeight: 600,
    backgroundColor: '#0a0a0b',
    title: 'صالون — نظام الكاشير والإدارة',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });
  win.loadFile(path.join(__dirname, '..', 'index.html'));
  win.once('ready-to-show', () => { win.show(); });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

/* ---------- أدوات ملفات ---------- */
function stampName(prefix, ext) {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${prefix}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.${ext}`;
}

async function saveDialog(defaultName, filters) {
  // في وضع الاختبار: حفظ مباشر بدون نافذة
  if (process.env.SALON_EXPORT_DIR) {
    const dir = process.env.SALON_EXPORT_DIR;
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, defaultName);
  }
  const res = await dialog.showSaveDialog(win, {
    title: 'حفظ الملف',
    defaultPath: path.join(app.getPath('documents'), defaultName),
    filters
  });
  return res.canceled ? null : res.filePath;
}

/* ---------- XLSX ---------- */
async function writeXlsx(payload) {
  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Salon POS';
  wb.created = new Date();
  (payload.sheets || []).forEach((sheet) => {
    const ws = wb.addWorksheet(sheet.name || 'تقرير', {
      views: [{ rightToLeft: true, state: 'frozen', ySplit: sheet.freeze || 0 }]
    });
    (sheet.rows || []).forEach((row) => {
      const r = ws.addRow(row);
      if (sheet.headerRows && sheet.headerRows.indexOf(r.number) >= 0) {
        r.font = { bold: true, size: 12 };
        r.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2D97A' } };
      }
    });
    const widths = [];
    (sheet.rows || []).forEach((row) => row.forEach((cell, i) => {
      const len = String(cell == null ? '' : cell).length;
      widths[i] = Math.min(42, Math.max(widths[i] || 10, len + 4));
    }));
    ws.columns = widths.map((w) => ({ width: w }));
  });
  const file = await saveDialog(payload.filename || stampName('تقرير', 'xlsx'), [{ name: 'Excel', extensions: ['xlsx'] }]);
  if (!file) return { ok: false, canceled: true };
  await wb.xlsx.writeFile(file);
  return { ok: true, path: file };
}

/* ---------- PDF ---------- */
async function writePdf(payload) {
  const file = await saveDialog(payload.filename || stampName('تقرير', 'pdf'), [{ name: 'PDF', extensions: ['pdf'] }]);
  if (!file) return { ok: false, canceled: true };
  const tmp = path.join(os.tmpdir(), 'salon-report-' + Date.now() + '.html');
  fs.writeFileSync(tmp, wrapHtml(payload.html || ''), 'utf8');
  const hidden = new BrowserWindow({
    show: false,
    webPreferences: { offscreen: true, contextIsolation: true, nodeIntegration: false }
  });
  try {
    await hidden.loadFile(tmp);
    const pdf = await hidden.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      margins: { marginType: 'custom', top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 }
    });
    fs.writeFileSync(file, pdf);
    return { ok: true, path: file };
  } catch (e) {
    return { ok: false, error: e.message };
  } finally {
    hidden.destroy();
    try { fs.unlinkSync(tmp); } catch (e) {}
  }
}

function wrapHtml(body) {
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
  <style>
    @font-face{font-family:Cairo;src:url("file://${path.join(__dirname, '..', 'fonts', 'cairo-400.woff2').replace(/\\/g, '/')}") format('woff2');font-weight:400}
    @font-face{font-family:Cairo;src:url("file://${path.join(__dirname, '..', 'fonts', 'cairo-700.woff2').replace(/\\/g, '/')}") format('woff2');font-weight:700}
    *{box-sizing:border-box}
    body{font-family:Cairo,'Segoe UI',Tahoma,sans-serif;direction:rtl;color:#111;padding:10mm;font-size:11px}
    h1{font-size:19px;margin:0 0 2px} h3{font-size:13px;margin:14px 0 6px;border-bottom:1px solid #d4af37;padding-bottom:3px}
    table{width:100%;border-collapse:collapse;font-size:10px;margin-bottom:8px}
    th,td{border:1px solid #bbb;padding:4px 6px;text-align:right}
    thead th{background:#f3ecc9}
    .r{display:flex;justify-content:space-between}
  </style></head><body>${body}</body></html>`;
}

/* ---------- طباعة الفاتورة 80 مم ---------- */
function printHtml(html, opts) {
  return new Promise(async (resolve) => {
    const tmp = path.join(os.tmpdir(), 'salon-print-' + Date.now() + '.html');
    fs.writeFileSync(tmp, wrapHtml(html), 'utf8');
    const hidden = new BrowserWindow({ show: false, webPreferences: { offscreen: true, contextIsolation: true } });
    try {
      await hidden.loadFile(tmp);
      // انتظار الخطوط
      await new Promise((r) => setTimeout(r, 350));
      const printOpts = {
        silent: !!(opts && opts.silent),
        printBackground: true,
        margins: { marginType: 'none' },
        pageSize: { width: 80000, height: 297000 }, // 80mm × 297mm بالميكرون
        scaleFactor: 100
      };
      hidden.webContents.print(printOpts, (success, failureReason) => {
        hidden.destroy();
        try { fs.unlinkSync(tmp); } catch (e) {}
        if (!success && printOpts.silent) {
          // رجوع لنافذة الطباعة العادية
          resolve({ ok: false, reason: failureReason || 'no printer', fallback: true });
        } else {
          resolve({ ok: success, reason: failureReason || '' });
        }
      });
    } catch (e) {
      hidden.destroy();
      try { fs.unlinkSync(tmp); } catch (err) {}
      resolve({ ok: false, error: e.message });
    }
  });
}

/* ---------- IPC ---------- */
function registerIpc() {
  ipcMain.on('db:loadAll', (event) => {
    try { event.returnValue = { ok: true, data: db.loadAll() }; }
    catch (e) { event.returnValue = { ok: false, error: e.message }; }
  });

  ipcMain.on('db:sync', (event, payload) => {
    try { event.returnValue = db.sync(payload); }
    catch (e) { event.returnValue = { ok: false, error: e.message }; }
  });

  ipcMain.on('db:wipe', (event) => {
    try { event.returnValue = db.wipe(); }
    catch (e) { event.returnValue = { ok: false, error: e.message }; }
  });

  ipcMain.on('app:info', (event) => {
    try {
      event.returnValue = {
        ok: true,
        version: app.getVersion(),
        dbPath,
        backupDir,
        platform: process.platform,
        versions: { electron: process.versions.electron, chrome: process.versions.chrome },
        userData: app.getPath('userData'),
        stats: db.stats()
      };
    } catch (e) { event.returnValue = { ok: false, error: e.message }; }
  });

  ipcMain.handle('file:backup', async (ev, json) => {
    const file = await saveDialog(stampName('نسخة-صالون', 'json'), [{ name: 'JSON', extensions: ['json'] }]);
    if (!file) return { ok: false, canceled: true };
    fs.writeFileSync(file, json, 'utf8');
    return { ok: true, path: file };
  });

  ipcMain.handle('file:restore', async () => {
    if (process.env.SALON_RESTORE_FILE) {
      return { ok: true, json: fs.readFileSync(process.env.SALON_RESTORE_FILE, 'utf8'), path: process.env.SALON_RESTORE_FILE };
    }
    const res = await dialog.showOpenDialog(win, {
      title: 'اختيار ملف النسخة الاحتياطية',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }]
    });
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
    const txt = fs.readFileSync(res.filePaths[0], 'utf8');
    return { ok: true, json: txt, path: res.filePaths[0] };
  });

  ipcMain.handle('file:xlsx', async (ev, payload) => {
    try { return await writeXlsx(payload); }
    catch (e) { return { ok: false, error: e.message }; }
  });

  ipcMain.handle('file:pdf', async (ev, payload) => {
    try { return await writePdf(payload); }
    catch (e) { return { ok: false, error: e.message }; }
  });

  ipcMain.handle('print:receipt', async (ev, payload) => {
    const r = await printHtml(payload.html, { silent: payload.silent !== false });
    if (!r.ok && r.fallback) {
      if (process.env.SALON_TEST_NO_DIALOG) return { ok: false, reason: r.reason || 'no printer' };
      const dlg = await dialog.showMessageBox(win, {
        type: 'warning',
        title: 'الطابعة',
        message: 'مش قادر يطبع صامت على الطابعة الافتراضية.',
        detail: 'السبب: ' + (r.reason || 'غير معروف') + '\nعايز تفتح نافذة الطباعة وتختار الطابعة بنفسك؟',
        buttons: ['افتح نافذة الطباعة', 'إلغاء'],
        defaultId: 0, cancelId: 1
      });
      if (dlg.response === 0) {
        const r2 = await printHtml(payload.html, { silent: false });
        return r2;
      }
      return { ok: false, reason: r.reason };
    }
    return r;
  });

  ipcMain.handle('app:openDataFolder', async () => {
    shell.showItemInFolder(dbPath);
    return { ok: true };
  });

  ipcMain.handle('app:restart', async () => {
    app.relaunch();
    app.exit(0);
  });
}

/* ---------- الأخطاء القاتلة ---------- */
function fatalLogPath() {
  try { return path.join(app.getPath('userData'), 'errors.log'); } catch (e) { return 'errors.log'; }
}
function logFatal(e, showDialog) {
  const p = fatalLogPath();
  try { fs.appendFileSync(p, new Date().toISOString() + ' | ' + (e && e.stack || e) + '\n'); } catch (err) {}
  if (showDialog) {
    try {
      dialog.showErrorBox('مشكلة في تشغيل البرنامج',
        'حصل خطأ والبرنامج مش قادر يكمل.\n\n' +
        'ابعت الملف ده للدعم (فيه تفاصيل المشكلة):\n' + p + '\n\n' +
        'رسالة الخطأ:\n' + String((e && e.message) || e || 'غير معروف'));
    } catch (err) {}
  }
}

/* ---------- التشغيل ---------- */
app.whenReady().then(async () => {
  const userData = app.getPath('userData');
  dbPath = path.join(userData, 'salon.db');
  backupDir = path.join(userData, 'backups');
  db = await new Database(dbPath).init();
  db.backup(backupDir, 10);
  registerIpc();
  Menu.setApplicationMenu(null);
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
}).catch((e) => {
  logFatal(e, true);
  app.quit();
});

app.on('window-all-closed', () => {
  try { if (db) db.flush(); } catch (e) {}
  if (process.platform !== 'darwin') app.quit();
});

process.on('uncaughtException', (e) => { logFatal(e, true); });
