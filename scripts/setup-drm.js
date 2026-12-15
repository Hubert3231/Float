'use strict';
// Jednorazowa konfiguracja DRM (Widevine) dla Spotify: Python + narzędzie castlabs-evs, konto EVS (darmowe)
// i podpis VMP Electrona. Uruchom: setup-drm.bat. Skrypt prowadzi krok po kroku.
const { spawnSync } = require('child_process');
const readline = require('readline');
const path = require('path');
const fs = require('fs');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'node_modules', 'electron', 'dist');
const run = (cmd, args, opts) => spawnSync(cmd, args, { stdio: 'inherit', shell: false, ...opts });
const ask = (q) => new Promise((ok) => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, (a) => { rl.close(); ok(a.trim().toLowerCase()); }); });
const ok = (c, a) => { const r = spawnSync(c, [...a, '--version'], { encoding: 'utf8' }); return r.status === 0 && /Python 3/.test(String(r.stdout) + String(r.stderr)); };

function pythonCandidates() {
  const list = [['python', []], ['py', ['-3']], ['python3', []]];
  const la = process.env.LOCALAPPDATA; const pf = process.env.ProgramFiles;
  for (const base of [la && path.join(la, 'Programs', 'Python'), pf, 'C:\\']) {
    try { for (const d of fs.readdirSync(base)) if (/^Python3\d+/i.test(d)) list.push([path.join(base, d, 'python.exe'), []]); } catch { /* brak */ }
  }
  return list;
}
const findPython = () => pythonCandidates().find(([c, a]) => (c.includes(path.sep) ? fs.existsSync(c) : true) && ok(c, a)) || null;

(async () => {
  console.log('\n=== Float: konfiguracja DRM (Widevine) dla Spotify ===\n');
  if (!fs.existsSync(path.join(dist, 'electron.exe'))) { console.log('Brak node_modules\\electron\\dist\\electron.exe — uruchom najpierw npm install.'); process.exit(1); }
  let verFile = ''; try { verFile = fs.readFileSync(path.join(dist, 'version'), 'utf8'); } catch { /* ignoruj */ }
  if (!/wvcus/i.test(verFile) && !fs.existsSync(path.join(dist, '.castlabs-tag'))) { console.log('Electron nie jest wersją castLabs (Widevine). Uruchamiam pobieranie…'); run('node', [path.join(__dirname, 'get-castlabs.js')]); }

  let py = findPython();
  if (!py) {
    console.log('Nie znaleziono Pythona (3.x).');
    const w = spawnSync('winget', ['--version'], { encoding: 'utf8' });
    if (w.status === 0 && (await ask('Zainstalować Pythona automatycznie przez winget? (t/n): ')).startsWith('t')) {
      run('winget', ['install', '-e', '--id', 'Python.Python.3.12', '--silent', '--accept-package-agreements', '--accept-source-agreements']);
      py = findPython();
    }
    if (!py) { console.log('\nZainstaluj Pythona z https://www.python.org/downloads/ (zaznacz „Add Python to PATH”) i uruchom ten skrypt ponownie.'); process.exit(1); }
  }
  const P = (args, o) => run(py[0], [...py[1], ...args], o);

  console.log('\n1/3  Instaluję narzędzie castlabs-evs…');
  if (P(['-m', 'pip', 'install', '--upgrade', 'castlabs-evs']).status !== 0) { console.log('Nie udało się zainstalować castlabs-evs.'); process.exit(1); }

  console.log('\n2/3  Konto EVS castLabs (darmowe)');
  console.log('    Podasz nazwę konta, e-mail i hasło; na e-mail przyjdzie kod potwierdzający — wpisz go tutaj.');
  const has = await ask('Masz już konto EVS? (t/n): ');
  if (has.startsWith('t')) P(['-m', 'castlabs_evs.account', 'reauth']);
  else P(['-m', 'castlabs_evs.account', 'signup']);

  console.log('\n3/3  Podpisuję Electrona (VMP)…');
  const r = P(['-m', 'castlabs_evs.vmp', 'sign-pkg', dist]);
  if (r.status !== 0) { console.log('\nPodpisywanie nie powiodło się. Sprawdź dane konta (python -m castlabs_evs.account reauth) i spróbuj ponownie.'); process.exit(1); }
  P(['-m', 'castlabs_evs.vmp', 'verify-pkg', dist]);
  console.log('\nGotowe! Uruchom Float (npm start) — w Ustawienia → O programie sprawdź status DRM.');
  console.log('Budowanie instalatora: ustaw EVS_USER i EVS_PASSWORD, wtedy podpis dodaje się automatycznie (npm run dist).');
})();
