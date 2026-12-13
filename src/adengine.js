'use strict';
// Zaawansowany silnik blokowania: listy filtrów uBlock Origin / EasyList / EasyPrivacy
// (silnik Ghostery adblocker). Działa obok wbudowanego blokera i jest od niego niezależny:
// gdy się nie załaduje (brak internetu itp.), działa sama wbudowana lista.
const fs = require('fs');
const path = require('path');

const LISTS = [
  'https://ublockorigin.github.io/uAssets/filters/filters.min.txt',
  'https://ublockorigin.github.io/uAssets/filters/badware.min.txt',
  'https://ublockorigin.github.io/uAssets/filters/privacy.min.txt',
  'https://ublockorigin.github.io/uAssets/filters/quick-fixes.min.txt',
  'https://ublockorigin.github.io/uAssets/thirdparties/easylist.txt',
  'https://ublockorigin.github.io/uAssets/thirdparties/easyprivacy.txt',
  'https://pgl.yoyo.org/adservers/serverlist.php?hostformat=adblockplus&showintro=0&mimetype=plaintext',
  'https://raw.githubusercontent.com/MajkiIT/polish-ads-filter/master/polish-adblock-filters/adblock.txt',
];
const NEVER = ['spotify.com', 'scdn.co', 'spotifycdn.com'];
const MAX_AGE = 3 * 24 * 3600 * 1000;

let engine = null;
let fromElectronDetails = null;
let state = 'idle'; // idle | loading | ready | error

async function load(dir) {
  if (state !== 'idle') return;
  state = 'loading';
  try {
    const mod = require('@ghostery/adblocker-electron');
    const { ElectronBlocker } = mod;
    fromElectronDetails = mod.fromElectronDetails;
    const cache = path.join(dir, 'adengine.bin');
    let fresh = false;
    try { fresh = Date.now() - fs.statSync(cache).mtimeMs < MAX_AGE; } catch { /* brak cache */ }
    if (fresh) {
      try { engine = ElectronBlocker.deserialize(new Uint8Array(fs.readFileSync(cache))); } catch { engine = null; }
    }
    if (!engine) {
      try {
        engine = await ElectronBlocker.fromLists(fetch, LISTS, { enableCompression: true });
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(cache, Buffer.from(engine.serialize()));
      } catch (e) {
        // stary cache lepszy niż nic
        try { engine = ElectronBlocker.deserialize(new Uint8Array(fs.readFileSync(cache))); } catch { throw e; }
      }
    }
    state = 'ready';
  } catch {
    engine = null;
    state = 'error';
  }
}

// Zwraca true, gdy żądanie powinno zostać zablokowane.
function shouldBlock(details) {
  if (state !== 'ready' || !engine || !fromElectronDetails) return false;
  try {
    const host = new URL(details.url).hostname;
    if (NEVER.some((h) => host === h || host.endsWith('.' + h))) return false;
    const r = engine.match(fromElectronDetails(details));
    return !!(r && r.match && !r.exception);
  } catch { return false; }
}

const status = () => state;
module.exports = { load, shouldBlock, status, LISTS };
