'use strict';
// Aktualizacje z GitHuba (Hubert3231/Float): sprawdza najnowsze wydanie, pobiera instalator,
// weryfikuje sumę SHA-256 (jeśli GitHub ją podaje) i uruchamia instalację po zamknięciu przeglądarki.
const { app, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const REPO = 'Hubert3231/Float';
const API = `https://api.github.com/repos/${REPO}/releases/latest`;
const DL_PREFIX = `https://github.com/${REPO}/releases/download/`;
const RELEASES_PAGE = `https://github.com/${REPO}/releases`;

let st = { state: 'idle', version: '', notes: '', progress: 0, error: '', checkedAt: 0, portable: false };
let asset = null;
let file = '';
let listener = () => {};

const isPortable = () => !!process.env.PORTABLE_EXECUTABLE_FILE;
function set(p) { st = { ...st, ...p }; try { listener(get()); } catch { /* ignoruj */ } }
const get = () => ({ ...st, current: app.getVersion() });

function parse(v) { const m = String(v || '').replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)/); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null; }
function newer(a, b) { const x = parse(a), y = parse(b); if (!x || !y) return false; for (let i = 0; i < 3; i++) { if (x[i] !== y[i]) return x[i] > y[i]; } return false; }

async function check(manual) {
  if (st.state === 'checking' || st.state === 'downloading') return get();
  if (st.state === 'ready' && !manual) return get();
  set({ state: 'checking', error: '' });
  try {
    const r = await fetch(API, { headers: { 'user-agent': 'Float-Updater', accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) });
    if (r.status === 404) { set({ state: 'none', checkedAt: Date.now() }); return get(); } // brak wydań
    let rel;
    if (!r.ok) {
      // limit API GitHuba (403/429) — awaryjnie czytamy tag z przekierowania strony „latest”, bez limitów
      const l = await fetch(`https://github.com/${REPO}/releases/latest`, { redirect: 'manual', headers: { 'user-agent': 'Float-Updater' }, signal: AbortSignal.timeout(15000) });
      const loc = l.headers.get('location') || '';
      const m = loc.match(/\/releases\/tag\/(v?\d+\.\d+\.\d+[^/?#]*)$/);
      if (!m) { if (l.status === 404 || l.status === 302 || l.status === 301) { set({ state: 'none', checkedAt: Date.now() }); return get(); } throw new Error('GitHub odpowiedział kodem ' + r.status); }
      const v = m[1].replace(/^v/i, '');
      rel = { tag_name: m[1], body: '', assets: ['setup', 'portable'].map((k) => ({ name: `Float-${v}-${k}.exe`, browser_download_url: `${DL_PREFIX}${m[1]}/Float-${v}-${k}.exe` })) };
    } else rel = await r.json();
    const ver = String(rel.tag_name || '').replace(/^v/i, '');
    if (!newer(ver, app.getVersion())) { set({ state: 'none', version: ver, checkedAt: Date.now() }); return get(); }
    const wantPortable = isPortable();
    const pick = (rel.assets || []).filter((a) => /\.exe$/i.test(a.name) && String(a.browser_download_url || '').startsWith(DL_PREFIX));
    asset = pick.find((a) => (wantPortable ? /portable/i.test(a.name) : /setup/i.test(a.name))) || pick[0] || null;
    set({ state: 'available', version: ver, notes: String(rel.body || '').slice(0, 1500), checkedAt: Date.now(), portable: wantPortable, hasAsset: !!asset });
  } catch (e) {
    set({ state: manual ? 'error' : 'idle', error: e && e.message ? e.message : String(e), checkedAt: Date.now() });
  }
  return get();
}

async function download() {
  if (!asset) { shell.openExternal(RELEASES_PAGE).catch(() => {}); return get(); }
  if (st.state === 'downloading') return get();
  set({ state: 'downloading', progress: 0, error: '' });
  try {
    const dir = path.join(app.getPath('temp'), 'Float-update');
    fs.mkdirSync(dir, { recursive: true });
    file = path.join(dir, path.basename(asset.name));
    const res = await fetch(asset.browser_download_url, { headers: { 'user-agent': 'Float-Updater' }, redirect: 'follow' });
    if (!res.ok || !res.body) throw new Error('Pobieranie nie powiodło się (' + res.status + ')');
    const total = Number(res.headers.get('content-length')) || asset.size || 0;
    const out = fs.createWriteStream(file);
    const hash = crypto.createHash('sha256');
    let got = 0; let last = 0;
    for await (const chunk of res.body) {
      out.write(chunk); hash.update(chunk); got += chunk.length;
      if (total && Date.now() - last > 150) { last = Date.now(); set({ progress: Math.min(0.99, got / total) }); }
    }
    await new Promise((ok, fail) => { out.end((e) => (e ? fail(e) : ok())); });
    const sum = hash.digest('hex');
    const want = String(asset.digest || '').replace(/^sha256:/i, '').toLowerCase();
    if (want && want !== sum) { fs.rmSync(file, { force: true }); throw new Error('Suma SHA-256 pobranego pliku nie zgadza się z wydaniem na GitHubie.'); }
    const head = fs.readFileSync(file).subarray(0, 2).toString('latin1');
    if (head !== 'MZ') throw new Error('Pobrany plik nie jest programem instalacyjnym Windows.');
    set({ state: 'ready', progress: 1 });
  } catch (e) {
    set({ state: 'error', error: e && e.message ? e.message : String(e) });
  }
  return get();
}

function install() {
  if (st.state !== 'ready' || !file || process.platform !== 'win32') { shell.openExternal(RELEASES_PAGE).catch(() => {}); return get(); }
  if (st.portable) { shell.showItemInFolder(file); return get(); } // wersja przenośna: użytkownik podmienia plik sam
  try {
    const child = spawn(file, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore' });
    child.unref();
    setTimeout(() => app.quit(), 400);
  } catch (e) { set({ state: 'error', error: e.message }); }
  return get();
}

module.exports = { check, download, install, get, onChange: (fn) => { listener = fn; }, RELEASES_PAGE, newer };
