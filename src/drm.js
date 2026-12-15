'use strict';
// Diagnostyka Widevine (DRM): silnik castLabs, moduł CDM, test licencji w przeglądarce i podpis VMP (EVS).
const { BrowserWindow, app } = require('electron');
const path = require('path');
const fs = require('fs');

const TEST = `(async () => {
  const tries = [
    { audio: 'SW_SECURE_CRYPTO', video: 'SW_SECURE_DECODE' },
    { audio: '', video: '' },
  ];
  let last = '';
  for (const t of tries) {
    try {
      const cfg = [{ initDataTypes: ['cenc'], audioCapabilities: [{ contentType: 'audio/mp4; codecs="mp4a.40.2"', robustness: t.audio }], videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.42E01E"', robustness: t.video }], distinctiveIdentifier: 'optional', persistentState: 'optional', sessionTypes: ['temporary'] }];
      const a = await navigator.requestMediaKeySystemAccess('com.widevine.alpha', cfg);
      return { ok: true, robustness: t.audio || 'domyślna', keySystem: a.keySystem };
    } catch (e) { last = String((e && e.message) || e); }
  }
  return { ok: false, error: last };
})()`;

async function keySystemTest() {
  let w = null;
  try {
    w = new BrowserWindow({ show: false, width: 200, height: 120, webPreferences: { sandbox: true, contextIsolation: true } });
    await w.loadFile(path.join(__dirname, 'drmcheck.html'));
    return await Promise.race([w.webContents.executeJavaScript(TEST), new Promise((r) => setTimeout(() => r({ ok: false, error: 'przekroczono czas testu' }), 15000))]);
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; } finally { try { if (w && !w.isDestroyed()) w.destroy(); } catch { /* ignoruj */ } }
}

// Podpis VMP (EVS) to pliki *.sig obok pliku wykonywalnego.
function signature() {
  try {
    const dir = path.dirname(process.execPath);
    const base = path.basename(process.execPath);
    const sigs = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.sig'));
    const own = sigs.filter((f) => f.toLowerCase().startsWith(base.toLowerCase()));
    return { signed: own.length > 0, files: sigs.slice(0, 6) };
  } catch { return { signed: false, files: [] }; }
}

async function diagnose(components) {
  const castlabs = !!(components && typeof components.whenReady === 'function');
  let cdm = {};
  try { cdm = (components && components.status && components.status()) || {}; } catch { /* ignoruj */ }
  const ks = castlabs ? await keySystemTest() : { ok: false, error: 'brak silnika castLabs' };
  const sig = signature();
  const steps = [
    { id: 'engine', ok: castlabs, label: 'Silnik przeglądarki z Widevine (castLabs Electron)', hint: 'Uruchomiono zwykły Electron bez Widevine. Użyj npm start (pobierze wersję castLabs) albo zainstaluj Float z wydania na GitHubie.' },
    { id: 'cdm', ok: !!ks.ok, label: 'Moduł Widevine CDM i licencje (test w przeglądarce)', hint: castlabs ? 'Moduł Widevine nie jest jeszcze aktywny. Połącz się z internetem, kliknij „Zainicjuj Widevine” i poczekaj do minuty.' : '' },
    { id: 'sig', ok: sig.signed, label: 'Podpis produkcyjny VMP (EVS) — wymagany przez Spotify', hint: 'Brak podpisu: Spotify odtwarza tylko reklamy. Uruchom setup-drm.bat (opis w README) i zrestartuj Float.' },
  ];
  const ready = steps.every((s) => s.ok);
  return { state: ready ? 'ok' : (ks.ok ? 'partial' : 'none'), ready, castlabs, version: process.versions.electron, steps, keySystem: ks, signature: sig, cdm: JSON.stringify(cdm).slice(0, 400), packaged: app.isPackaged };
}

module.exports = { diagnose, keySystemTest, signature };
