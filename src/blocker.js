'use strict';
const AdEngine = require('./adengine');
const { ADS, TRACKERS, URL_PATTERNS, TRACKING_PARAMS } = require('./blocklist');

const adSet = new Set(ADS);
const trackerSet = new Set(TRACKERS);
const paramSet = new Set(TRACKING_PARAMS);

function inSet(set, host) {
  let h = host;
  for (;;) {
    if (set.has(h)) return true;
    const i = h.indexOf('.');
    if (i < 0) return false;
    h = h.slice(i + 1);
  }
}

const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'gov', 'edu', 'ac']);
function baseDomain(host) {
  const parts = host.split('.');
  if (parts.length <= 2) return host;
  const tld = parts[parts.length - 1];
  const sld = parts[parts.length - 2];
  return tld.length === 2 && SECOND_LEVEL.has(sld) ? parts.slice(-3).join('.') : parts.slice(-2).join('.');
}

function hostOf(url) {
  try { return new URL(url).hostname.toLowerCase(); } catch { return ''; }
}

function stripParams(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (!u.search) return null;
  let changed = false;
  for (const key of [...u.searchParams.keys()]) {
    if (paramSet.has(key.toLowerCase())) { u.searchParams.delete(key); changed = true; }
  }
  return changed ? u.toString() : null;
}

// Decyzja dla jednego żądania. Zwraca 'ads' | 'trackers' | null.
function classify(url, topHost, opts) {
  const host = hostOf(url);
  if (!host) return null;
  if (topHost && baseDomain(host) === baseDomain(topHost)) return null; // własne zasoby strony zostają
  if (opts.ads && inSet(adSet, host)) return 'ads';
  if (opts.trackers && inSet(trackerSet, host)) return 'trackers';
  if (opts.ads || opts.trackers) {
    for (const re of URL_PATTERNS) if (re.test(url)) return opts.trackers ? 'trackers' : 'ads';
  }
  return null;
}

function isAllowed(topHost, allow) {
  if (!topHost) return false;
  return allow.some((h) => topHost === h || topHost.endsWith('.' + h));
}

// Podłącza blokowanie do sesji Electrona.
// Serwisy, w których blokowanie psuje odtwarzanie (Spotify wymaga swoich próśb o reklamy/telemetrię).
const BYPASS = ['spotify.com', 'scdn.co', 'spotifycdn.com', 'spotify.net'];
const isBypass = (h) => !!h && BYPASS.some((x) => h === x || h.endsWith('.' + x));

// Tryb „tylko HTTPS”: adresy http:// są podmieniane na https://. Host, dla którego HTTPS zawiódł, trafia na listę wyjątków.
const httpFallback = new Set();
function isLocalHost(h) {
  return !h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.lan') || !h.includes('.') || h.includes(':') || /^\d{1,3}(\.\d{1,3}){3}$/.test(h);
}

function install(ses, { getSettings, topHostFor, onBlocked }) {
  ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (details, cb) => {
    try {
      const all = getSettings();
      if (all.httpsOnly && details.resourceType === 'mainFrame' && details.url.startsWith('http://')) {
        const hh = hostOf(details.url);
        if (!isLocalHost(hh) && !httpFallback.has(hh)) return cb({ redirectURL: 'https://' + details.url.slice(7) });
      }
      const b = all.blocker;
      if (!b.enabled) return cb({});
      const top = topHostFor(details.webContentsId);
      if (isAllowed(top, b.allow) || isBypass(top) || isBypass(hostOf(details.url))) return cb({});

      if (details.resourceType === 'mainFrame') {
        if (b.stripParams && details.method === 'GET') {
          const clean = stripParams(details.url);
          if (clean) return cb({ redirectURL: clean });
        }
        return cb({});
      }

      const kind = classify(details.url, top, b) || (b.engine !== false && (b.ads || b.trackers) && AdEngine.shouldBlock(details) ? 'ads' : null);
      if (kind) {
        onBlocked(details.webContentsId, kind, hostOf(details.url));
        return cb({ cancel: true });
      }
    } catch { /* w razie błędu nie blokuj */ }
    return cb({});
  });

  ses.webRequest.onBeforeSendHeaders({ urls: ['http://*/*', 'https://*/*'] }, (details, cb) => {
    const s = getSettings();
    if (s.blocker.enabled && s.blocker.gpc && !isBypass(hostOf(details.url))) {
      const headers = { ...details.requestHeaders, 'Sec-GPC': '1', DNT: '1' };
      return cb({ requestHeaders: headers });
    }
    return cb({ requestHeaders: details.requestHeaders });
  });
}

module.exports = { install, classify, stripParams, isAllowed, baseDomain, hostOf, httpFallback, isLocalHost };
