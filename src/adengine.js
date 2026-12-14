'use strict';
// Zaawansowany silnik blokowania: listy filtrów uBlock Origin (filters, badware, privacy, quick-fixes, unbreak,
// resource-abuse), EasyList, EasyPrivacy, Peter Lowe i polskie filtry MajkiIT — silnik Ghostery adblocker.
// Obsługuje też filtry kosmetyczne (ukrywanie elementów) i skryptlety uBO. Każda lista ma zapasowe źródło,
// a awaria jednej listy nie wyłącza pozostałych. Działa obok wbudowanego blokera.
const fs = require('fs');
const path = require('path');

const UBO = 'https://ublockorigin.github.io/uAssets';
const GH = 'https://raw.githubusercontent.com/ghostery/adblocker/master/packages/adblocker/assets'; // lustro list uBO / EasyList
const YEARS = [2020, 2021, 2022, 2023, 2024, 2025];

// Każda lista: nazwa + kolejne źródła (pierwsze, które się w całości pobierze, wygrywa).
const CORE = [
  { id: 'ubo-filters', name: 'uBlock filters', src: [[`${UBO}/filters/filters.min.txt`], [`${GH}/ublock-origin/filters.txt`, ...YEARS.map((y) => `${GH}/ublock-origin/filters-${y}.txt`)]] },
  { id: 'ubo-badware', name: 'uBlock filters — Badware risks', src: [[`${UBO}/filters/badware.min.txt`], [`${GH}/ublock-origin/badware.txt`]] },
  { id: 'ubo-privacy', name: 'uBlock filters — Privacy', src: [[`${UBO}/filters/privacy.min.txt`], [`${GH}/ublock-origin/privacy.txt`]] },
  { id: 'ubo-quick', name: 'uBlock filters — Quick fixes', src: [[`${UBO}/filters/quick-fixes.min.txt`], [`${GH}/ublock-origin/quick-fixes.txt`]] },
  { id: 'ubo-unbreak', name: 'uBlock filters — Unbreak', src: [[`${UBO}/filters/unbreak.min.txt`], [`${GH}/ublock-origin/unbreak.txt`]] },
  { id: 'ubo-abuse', name: 'uBlock filters — Resource abuse', src: [[`${UBO}/filters/resource-abuse.txt`], [`${GH}/ublock-origin/resource-abuse.txt`]] },
  { id: 'easylist', name: 'EasyList', src: [[`${UBO}/thirdparties/easylist.txt`], [`${GH}/easylist/easylist.txt`]] },
  { id: 'easyprivacy', name: 'EasyPrivacy', src: [[`${UBO}/thirdparties/easyprivacy.txt`], [`${GH}/easylist/easyprivacy.txt`]] },
  { id: 'peterlowe', name: 'Peter Lowe’s Ad and tracking server list', src: [['https://pgl.yoyo.org/adservers/serverlist.php?hostformat=adblockplus&showintro=0&mimetype=plaintext'], [`${GH}/peter-lowe/serverlist.txt`]] },
  { id: 'pl', name: 'Polskie filtry (MajkiIT)', src: [['https://raw.githubusercontent.com/MajkiIT/polish-ads-filter/master/polish-adblock-filters/adblock.txt']] },
];
const ANNOY = [
  { id: 'ubo-annoy', name: 'uBlock filters — Annoyances (cookies, nakładki, powiadomienia)', src: [[`${UBO}/filters/annoyances.min.txt`], [`${GH}/ublock-origin/annoyances-cookies.txt`, `${GH}/ublock-origin/annoyances-others.txt`, `${GH}/easylist/easylist-cookie.txt`]] },
];
const RESOURCES = `${GH}/ublock-origin/resources.json`;
const NEVER = ['spotify.com', 'scdn.co', 'spotifycdn.com']; // nigdy nie blokujemy — muzyka ma grać bez zacięć
const MAX_AGE = 3 * 24 * 3600 * 1000;

let engine = null;
let fromElectronDetails = null;
let state = 'idle'; // idle | loading | ready | error
let meta = { updated: 0, ok: [], failed: [], annoyances: false, network: 0, cosmetic: 0 };
let cfg = { getSettings: () => ({ blocker: {} }), isAllowed: () => false };
let ipcDone = false;
let loading = null;

const neverHost = (host) => NEVER.some((h) => host === h || host.endsWith('.' + h));

async function getText(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'Float-Filters' }, signal: AbortSignal.timeout(45000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
}
async function fetchList(l) {
  for (const urls of l.src) {
    try { return (await Promise.all(urls.map(getText))).join('\n'); } catch { /* próbujemy następne źródło */ }
  }
  throw new Error('niedostępna');
}

async function build(dir, annoyances) {
  const { ElectronBlocker } = require('@ghostery/adblocker-electron');
  const lists = annoyances ? [...CORE, ...ANNOY] : CORE;
  const res = await Promise.allSettled(lists.map(fetchList));
  const ok = [], failed = [], texts = [];
  res.forEach((r, i) => { if (r.status === 'fulfilled') { ok.push(lists[i].name); texts.push(r.value); } else failed.push(lists[i].name); });
  if (!texts.length) throw new Error('żadna lista nie została pobrana');
  const e = ElectronBlocker.parse(texts.join('\n'), { enableCompression: true });
  try { const rs = await getText(RESOURCES); e.updateResources(rs, '' + rs.length); } catch { /* skryptlety będą niedostępne */ }
  const f = e.getFilters ? e.getFilters() : { networkFilters: [], cosmeticFilters: [] };
  meta = { updated: Date.now(), ok, failed, annoyances: !!annoyances, network: (f.networkFilters || []).length, cosmetic: (f.cosmeticFilters || []).length };
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'adengine.bin'), Buffer.from(e.serialize()));
  fs.writeFileSync(path.join(dir, 'adengine.json'), JSON.stringify(meta));
  return e;
}

// opts: { getSettings, isAllowed, sessions: [Session...] }
async function load(dir, opts, force) {
  if (opts) cfg = { ...cfg, ...opts };
  if (loading) return loading;
  loading = (async () => {
    state = 'loading';
    try {
      const mod = require('@ghostery/adblocker-electron');
      fromElectronDetails = mod.fromElectronDetails;
      const want = !!(cfg.getSettings().blocker || {}).annoyances;
      let cached = null; let cachedMeta = null;
      try { cachedMeta = JSON.parse(fs.readFileSync(path.join(dir, 'adengine.json'), 'utf8')); } catch { /* brak */ }
      const fresh = !force && cachedMeta && Date.now() - cachedMeta.updated < MAX_AGE && cachedMeta.annoyances === want;
      if (fresh) {
        try { cached = mod.ElectronBlocker.deserialize(new Uint8Array(fs.readFileSync(path.join(dir, 'adengine.bin')))); meta = cachedMeta; } catch { cached = null; }
      }
      if (cached) engine = cached;
      else {
        try { engine = await build(dir, want); }
        catch (e) {
          try { engine = mod.ElectronBlocker.deserialize(new Uint8Array(fs.readFileSync(path.join(dir, 'adengine.bin')))); if (cachedMeta) meta = cachedMeta; } catch { throw e; }
        }
      }
      state = 'ready';
      setupCosmetics(opts && opts.sessions);
    } catch { engine = null; state = 'error'; }
  })();
  try { await loading; } finally { loading = null; }
  return status();
}

// Filtry kosmetyczne i skryptlety: skrypt ładowany w każdej ramce pyta proces główny o reguły dla adresu.
function setupCosmetics(sessions) {
  try {
    const { ipcMain } = require('electron');
    if (!ipcDone) {
      ipcDone = true;
      ipcMain.handle('@ghostery/adblocker/inject-cosmetic-filters', async (event, url, msg) => {
        try {
          const s = cfg.getSettings().blocker || {};
          if (!engine || !s.enabled || s.cosmetic === false || s.engine === false) return;
          const host = new URL(url).hostname;
          if (neverHost(host) || cfg.isAllowed(host, s.allow || [])) return;
          return engine.onInjectCosmeticFilters(event, url, msg);
        } catch { /* ignoruj */ }
      });
      ipcMain.handle('@ghostery/adblocker/is-mutation-observer-enabled', async () => true);
    }
    const pre = require.resolve('@ghostery/adblocker-electron-preload');
    for (const ses of sessions || []) {
      if (ses.__floatCosmetics) continue;
      ses.__floatCosmetics = true;
      ses.registerPreloadScript({ type: 'frame', filePath: pre });
    }
  } catch { /* kosmetyka jest dodatkiem — blokowanie sieciowe działa dalej */ }
}

// Zwraca true, gdy żądanie powinno zostać zablokowane.
function shouldBlock(details) {
  if (state !== 'ready' || !engine || !fromElectronDetails) return false;
  try {
    const host = new URL(details.url).hostname;
    if (neverHost(host)) return false;
    const r = engine.match(fromElectronDetails(details));
    return !!(r && r.match && !r.exception);
  } catch { return false; }
}

const status = () => ({ state, ...meta, total: CORE.length + (meta.annoyances ? ANNOY.length : 0) });
module.exports = { load, shouldBlock, status, CORE, ANNOY };
