'use strict';
const { dialog } = require('electron');

const AUTO_ALLOW = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock', 'keyboardLock', 'speaker-selection', 'display-capture', 'protected-media-identifier', 'mediaKeySystem']);
const LABEL = {
  geolocation: 'poznać Twoją lokalizację',
  camera: 'używać kamery',
  microphone: 'używać mikrofonu',
  notifications: 'wyświetlać powiadomienia',
};

function kindsFor(permission, details) {
  if (permission === 'geolocation') return ['geolocation'];
  if (permission === 'notifications') return ['notifications'];
  if (permission === 'media') {
    const types = (details && (details.mediaTypes || (details.mediaType ? [details.mediaType] : []))) || [];
    const kinds = [];
    if (types.includes('video')) kinds.push('camera');
    if (types.includes('audio')) kinds.push('microphone');
    return kinds.length ? kinds : ['camera', 'microphone'];
  }
  return null;
}

function effective(settings, origin, kind) {
  const site = settings.sitePerms[origin];
  return (site && site[kind]) || settings.perms[kind] || 'ask';
}

function originOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    return u.origin;
  } catch { return ''; }
}

function install(ses, { getSettings, setSettings, getWindow, prompt }) {
  const pending = new Map();

  function ask(origin, kinds) {
    const key = origin + '|' + kinds.join(',');
    if (pending.has(key)) return pending.get(key);
    const host = new URL(origin).host;
    const what = kinds.map((k) => LABEL[k]).join(' i ');
    const apply = (allow, checked) => {
      if (checked) {
        const sp = { ...getSettings().sitePerms };
        sp[origin] = { ...(sp[origin] || {}) };
        for (const k of kinds) sp[origin][k] = allow ? 'allow' : 'block';
        setSettings({ sitePerms: sp });
      }
      return allow;
    };
    let p;
    if (prompt) {
      p = prompt({
        icon: 'permission', text: `${host} chce ${what}.`, detail: 'Możesz to później zmienić w Ustawienia → Uprawnienia.',
        checkbox: { label: 'Zapamiętaj mój wybór dla tej witryny', checked: true },
        buttons: [{ id: 'allow', label: 'Zezwól', primary: true }, { id: 'block', label: 'Blokuj' }],
      }).then((r) => apply(r.button === 'allow', r.checked && r.button !== 'cancel'))
        .catch(() => false)
        .finally(() => pending.delete(key));
    } else {
      const win = getWindow();
      const opts = {
        type: 'question', buttons: ['Zezwól', 'Blokuj'], defaultId: 0, cancelId: 1,
        title: 'Uprawnienia witryny', message: `${host} chce ${what}.`,
        checkboxLabel: 'Zapamiętaj mój wybór dla tej witryny', checkboxChecked: true,
      };
      p = (win ? dialog.showMessageBox(win, opts) : dialog.showMessageBox(opts))
        .then(({ response, checkboxChecked }) => apply(response === 0, checkboxChecked))
        .catch(() => false)
        .finally(() => pending.delete(key));
    }
    pending.set(key, p);
    return p;
  }

  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    if (AUTO_ALLOW.has(permission)) return callback(true);
    const kinds = kindsFor(permission, details);
    if (!kinds) return callback(false);
    const origin = originOf(details.requestingUrl || (wc && wc.getURL()));
    if (!origin) return callback(false);
    const s = getSettings();
    const states = kinds.map((k) => effective(s, origin, k));
    if (states.includes('block')) return callback(false);
    if (states.every((x) => x === 'allow')) return callback(true);
    return ask(origin, kinds.filter((k, i) => states[i] === 'ask')).then((ok) => callback(ok));
  });

  // Sprawdzanie stanu uprawnień (navigator.permissions, Notification.permission).
  ses.setPermissionCheckHandler((wc, permission, requestingOrigin, details) => {
    if (AUTO_ALLOW.has(permission)) return true;
    const kinds = kindsFor(permission, details);
    if (!kinds) return false;
    const origin = originOf(requestingOrigin);
    if (!origin) return false;
    const s = getSettings();
    const states = kinds.map((k) => effective(s, origin, k));
    if (permission === 'notifications') return states[0] === 'allow';
    return !states.includes('block');
  });
}

module.exports = { install, kindsFor, effective, originOf };
