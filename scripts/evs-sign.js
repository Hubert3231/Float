'use strict';
// Podpis produkcyjny Widevine/VMP (usługa EVS castLabs, darmowa po rejestracji).
// Bez niego Spotify w przeglądarce odrzuca licencję i odtwarza tylko reklamy.
// Uruchamiany przez electron-builder (afterSign). Wymaga zmiennych EVS_USER i EVS_PASSWORD
// (w GitHubie: Settings -> Secrets and variables -> Actions) oraz pakietu pip „castlabs-evs”.
const { execFileSync } = require('child_process');

exports.default = async function evsSign(ctx) {
  if (ctx.electronPlatformName !== 'win32') return;
  const user = process.env.EVS_USER;
  const pass = process.env.EVS_PASSWORD;
  if (!user || !pass) {
    console.warn('EVS: brak EVS_USER / EVS_PASSWORD – pomijam podpis Widevine. Spotify w przeglądarce nie zagra muzyki.');
    return;
  }
  const py = process.env.PYTHON || 'python';
  try {
    execFileSync(py, ['-m', 'castlabs_evs.account', '-n', 'refresh', '-A', user, '-P', pass], { stdio: 'inherit' });
    execFileSync(py, ['-m', 'castlabs_evs.vmp', '-n', 'sign-pkg', ctx.appOutDir], { stdio: 'inherit' });
    console.log('EVS: podpis Widevine (VMP) dodany.');
  } catch (e) {
    console.warn('EVS: podpisywanie nie powiodło się (' + e.message + '). Spotify w przeglądarce nie zagra muzyki.');
  }
};
