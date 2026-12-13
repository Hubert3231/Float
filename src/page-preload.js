'use strict';
// Dołączany do każdej karty. Udostępnia API tylko wewnętrznym stronom aplikacji (aurelune://...).
// Główny proces dodatkowo sprawdza adres nadawcy przy każdym wywołaniu.
const { contextBridge, ipcRenderer } = require('electron');

const arg = (process.argv || []).find((a) => a.startsWith('--gb-base='));
const base = arg ? arg.slice('--gb-base='.length) : '';
const looksInternal = base
  ? location.href.startsWith(base)
  : location.protocol === 'file:' && /\/(newtab|settings|welcome|library)\.html$/.test(location.pathname);

if (looksInternal) {
  contextBridge.exposeInMainWorld('gb', {
    call: (name, payload) => ipcRenderer.invoke('gb:call', String(name), payload),
    onSettings: (cb) => ipcRenderer.on('gb:settings', (_e, s) => cb(s)),
  });
}
