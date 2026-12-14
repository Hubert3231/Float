'use strict';
// Jednorazowa konfiguracja DRM (Widevine) dla Spotify: konto EVS castLabs (darmowe) + podpis VMP Electrona.
// Uruchom: setup-drm.bat (Windows). Skrypt prowadzi krok po kroku i niczego nie zapisuje poza kontem EVS na Twoim komputerze.
const { spawnSync } = require('child_process');
const readline = require('readline');
const path = require('path');
const fs = require('fs');

const dist = path.join(__dirname, '..', 'node_modules', 'electron', 'dist');
const run = (cmd, args, opts) => spawnSync(cmd, args, { stdio: 'inherit', shell: false, ...opts });
const ask = (q) => new Promise((ok) => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, (a) => { rl.close(); ok(a.trim().toLowerCase()); }); });

function findPython() {
  for (const c of [['python', []], ['py', ['-3']], ['python3', []]]) {
    const r = spawnSync(c[0], [...c[1], '--version'], { encoding: 'utf8' });
    if (r.status === 0) return c;
  }
  return null;
}

(async () => {
  console.log('\n=== Float: konfiguracja DRM (Widevine) dla Spotify ===\n');
  if (!fs.existsSync(path.join(dist, 'electron.exe'))) { console.log('Brak node_modules\\electron\\dist\\electron.exe — uruchom najpierw npm install i npm start.'); process.exit(1); }
  const py = findPython();
  if (!py) { console.log('Nie znaleziono Pythona. Zainstaluj go z https://www.python.org/downloads/ (zaznacz „Add to PATH”) i uruchom ten skrypt ponownie.'); process.exit(1); }
  const P = (args, o) => run(py[0], [...py[1], ...args], o);

  console.log('1/3  Instaluję narzędzie castlabs-evs…');
  if (P(['-m', 'pip', 'install', '--upgrade', 'castlabs-evs']).status !== 0) { console.log('Nie udało się zainstalować castlabs-evs.'); process.exit(1); }

  console.log('\n2/3  Konto EVS (darmowe, https://github.com/castlabs/electron-releases/wiki/EVS)');
  const has = await ask('Masz już konto EVS? (t/n): ');
  if (has.startsWith('t')) P(['-m', 'castlabs_evs.account', 'reauth']);
  else {
    console.log('Utworzę konto. Podaj nazwę konta, e-mail i hasło — na e-mail przyjdzie kod potwierdzający.');
    P(['-m', 'castlabs_evs.account', 'signup']);
  }

  console.log('\n3/3  Podpisuję Electrona (VMP)…');
  const r = P(['-m', 'castlabs_evs.vmp', 'sign-pkg', dist]);
  if (r.status !== 0) { console.log('\nPodpisywanie nie powiodło się. Sprawdź dane konta (python -m castlabs_evs.account reauth) i spróbuj ponownie.'); process.exit(1); }
  P(['-m', 'castlabs_evs.vmp', 'verify-pkg', dist]);
  console.log('\nGotowe! Uruchom Float (npm start). Przy budowaniu instalatora (npm run dist) ustaw zmienne EVS_USER i EVS_PASSWORD — wtedy podpis dodaje się automatycznie.');
})();
