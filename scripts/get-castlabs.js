'use strict';
// Podmienia pliki Electrona w node_modules/electron/dist na wersję castLabs z Widevine (DRM),
// potrzebną m.in. dla Spotify. Próbuje kolejnych wydań (od najnowszego); gdy się nie uda, budowanie trwa dalej
// (bez DRM) – z wyraźnym ostrzeżeniem.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const TAGS = ['v44.11.6+wvcus', 'v44.10.1+wvcus', 'v44.9.3+wvcus'];
const dist = path.join(__dirname, '..', 'node_modules', 'electron', 'dist');
const marker = path.join(dist, '.castlabs-tag');
const urlFor = (tag) => `https://github.com/castlabs/electron-releases/releases/download/${encodeURIComponent(tag)}/electron-${tag}-win32-x64.zip`;

async function download(tag) {
  const url = urlFor(tag);
  console.log('Pobieranie Electrona z Widevine:', tag);
  const res = await fetch(url, { headers: { 'user-agent': 'float-build' }, redirect: 'follow' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const total = Number(res.headers.get('content-length')) || 0;
  const zip = path.join(os.tmpdir(), 'castlabs-electron.zip');
  const out = fs.createWriteStream(zip);
  let got = 0; let shown = -1;
  for await (const chunk of res.body) {
    out.write(chunk); got += chunk.length;
    if (total) { const pct = Math.floor((got / total) * 10) * 10; if (pct !== shown) { shown = pct; process.stdout.write(`  ${pct}%\r`); } }
  }
  await new Promise((ok, fail) => out.end((e) => (e ? fail(e) : ok())));
  fs.mkdirSync(dist, { recursive: true });
  execFileSync('tar', ['-xf', zip, '-C', dist], { stdio: 'inherit' });
  fs.rmSync(zip, { force: true });
  if (!fs.existsSync(path.join(dist, 'electron.exe'))) throw new Error('po rozpakowaniu brak electron.exe');
}

(async () => {
  if (process.platform !== 'win32') { console.log('Widevine (castLabs): pomijam — skrypt dotyczy Windows.'); return; }
  try {
    try {
      const have = fs.readFileSync(marker, 'utf8').trim();
      if (TAGS.includes(have) && fs.existsSync(path.join(dist, 'electron.exe'))) { console.log('Electron z Widevine jest już zainstalowany (' + have + ').'); return; }
    } catch { /* brak znacznika – pobieramy */ }
    let lastErr = null;
    for (const tag of TAGS) {
      try { await download(tag); fs.writeFileSync(marker, tag); console.log('Gotowe: Electron z Widevine zainstalowany (' + tag + ').'); return; }
      catch (e) { lastErr = e; console.warn('Nie udało się pobrać ' + tag + ' (' + e.message + '), próbuję starszego…'); }
    }
    throw lastErr || new Error('nieznany błąd');
  } catch (e) {
    console.warn('\nUWAGA: nie udało się pobrać Electrona z Widevine (' + e.message + '). Spotify nie zagra w tej wersji.\nSprawdź internet i uruchom ponownie: node scripts/get-castlabs.js\n');
  }
})();
