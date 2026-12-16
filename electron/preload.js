/* ============================================================
   preload.js — الجسر بين الواجهة والنظام
   ============================================================ */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  isDesktop: true,
  loadAll() { return ipcRenderer.sendSync('db:loadAll'); },
  sync(payload) { return ipcRenderer.sendSync('db:sync', payload); },
  wipe() { return ipcRenderer.sendSync('db:wipe'); },
  info() { return ipcRenderer.sendSync('app:info'); },
  backup(json) { return ipcRenderer.invoke('file:backup', json); },
  restore() { return ipcRenderer.invoke('file:restore'); },
  exportXlsx(payload) { return ipcRenderer.invoke('file:xlsx', payload); },
  exportPdf(payload) { return ipcRenderer.invoke('file:pdf', payload); },
  printReceipt(payload) { return ipcRenderer.invoke('print:receipt', payload); },
  openDataFolder() { return ipcRenderer.invoke('app:openDataFolder'); }
});
