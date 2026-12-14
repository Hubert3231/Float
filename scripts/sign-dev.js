'use strict';
// Przy każdym `npm start` odświeża podpis VMP (Widevine), jeśli masz skonfigurowane konto EVS (setup-drm.bat).
// Cicho pomija, gdy czegoś brakuje — przeglądarka i tak się uruchomi (tylko bez muzyki w Spotify).
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const dist = path.join(__dirname, '..', 'node_modules', 'electron', 'dist');
if (!fs.existsSync(path.join(dist, 'electron.exe'))) process.exit(0);
let py = null;
for (const c of [['python', []], ['py', ['-3']], ['python3', []]]) { if (spawnSync(c[0], [...c[1], '--version']).status === 0) { py = c; break; } }
if (!py) { console.log('DRM: brak Pythona — pomijam podpis Widevine (Spotify nie zagra). Zobacz setup-drm.bat.'); process.exit(0); }
const P = (args) => spawnSync(py[0], [...py[1], '-m', ...args], { encoding: 'utf8', timeout: 180000 });
if (P(['castlabs_evs.vmp', '-n', 'verify-pkg', '-M', '3', dist]).status === 0) { console.log('DRM: podpis Widevine (VMP) jest ważny.'); process.exit(0); }
const r = P(['castlabs_evs.vmp', '-n', 'sign-pkg', '-M', '7', dist]);
console.log(r.status === 0 ? 'DRM: odświeżono podpis Widevine (VMP).' : 'DRM: brak ważnego podpisu Widevine — uruchom setup-drm.bat, aby Spotify odtwarzał muzykę.');
