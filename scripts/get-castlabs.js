'use strict';
// Podmienia pliki Electrona w node_modules/electron/dist na wersję castlabs z Widevine (DRM),
// potrzebną m.in. dla Spotify. Gdy się nie uda, budowanie trwa dalej (bez DRM) – z ostrzeżeniem.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const TAG = 'v44.9.3+wvcus';
const dist = path.join(__dirname, '..', 'node_modules', 'electron', 'dist');

const marker = path.join(dist, '.castlabs-tag');

(async () => {
  try {
    try {
      if (fs.readFileSync(marker, 'utf8').trim() === TAG && fs.existsSync(path.join(dist, 'electron.exe'))) { console.log('Electron z Widevine jest już zainstalowany.'); return; }
    } catch { /* brak znacznika – pobieramy */ }
    const headers = { 'user-agent': 'aurelune-build', accept: 'application/vnd.github+json' };
    if (process.env.GITHUB_TOKEN) headers.authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
    let url = '';
    try {
      const rel = await (await fetch('https://api.github.com/repos/castlabs/electron-releases/releases/tags/' + encodeURIComponent(TAG), { headers })).json();
      const asset = (rel.assets || []).find((a) => /win32-x64\.zip$/.test(a.name) && !/symbols|pdb|ffmpeg|chromedriver|mksnapshot|hunspell|devtools/i.test(a.name));
      if (asset) url = asset.browser_download_url;
    } catch { /* spróbujemy bezpośredniego adresu */ }
    if (!url) url = 'https://github.com/castlabs/electron-releases/releases/download/' + encodeURIComponent(TAG) + '/electron-' + TAG + '-win32-x64.zip';
    console.log('Pobieranie Electrona z Widevine:', url);
    const res = await fetch(url, { headers: { 'user-agent': 'aurelune-build' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const zip = path.join(os.tmpdir(), 'castlabs-electron.zip');
    fs.writeFileSync(zip, Buffer.from(await res.arrayBuffer()));
    fs.mkdirSync(dist, { recursive: true });
    execFileSync('tar', ['-xf', zip, '-C', dist], { stdio: 'inherit' });
    if (!fs.existsSync(path.join(dist, 'electron.exe'))) throw new Error('po rozpakowaniu brak electron.exe');
    try { fs.writeFileSync(marker, TAG); } catch { /* nieważne */ }
    console.log('Gotowe: Electron z Widevine zainstalowany.');
  } catch (e) {
    console.warn('UWAGA: nie udało się pobrać Electrona z Widevine (' + e.message + '). Spotify nie zagra w tej wersji.');
  }
})();
