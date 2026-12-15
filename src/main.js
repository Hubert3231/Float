'use strict';
const {
  app, BrowserWindow, WebContentsView, Menu, ipcMain, session, nativeTheme,
  dialog, clipboard, shell, webContents, desktopCapturer, nativeImage,
} = require('electron');
const electronComponents = require('electron').components; // tylko w buildzie castlabs (Widevine)
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const Settings = require('./settings');
const Blocker = require('./blocker');
const Permissions = require('./permissions');
const Features = require('./features');
const Updater = require('./updater');
const Drm = require('./drm');

// ---------- stałe ----------
const TOOLBAR_H = { compact: 46, normal: 52, comfy: 58 };
const TABBAR_H = 38;
const FIND_H = 40;
const BM_H = 34;
const PROMPT_H = 56;
let drmDetail = '';
let drmState = 'none'; // Widevine: 'ok' gdy moduł DRM załadowany
let drmFull = null;
const SIDEBAR_W = 264;
const toolbarH = () => TOOLBAR_H[store && store.get().density] || 52;
const tabBarOn = () => !!store && !store.get().focusMode && (store.get().tabBar === 'always' || tabs.length > 1 || tabs.some((t) => t.pinned));
const V = { sb: 0, tb: 0 }; // wartości animowane: szerokość paska bocznego i wysokość paska kart
const chromeH = () => toolbarH() + Math.round(V.tb);
const INTERNAL_BASE = pathToFileURL(__dirname).href.replace(/\/?$/, '/');
const PAGES = ['newtab', 'settings', 'welcome', 'library'];
const DARK_THEMES = ['float-night', 'glass-dark', 'black', 'dusk', 'ocean', 'forest', 'nord', 'mocha'];
const GLASS_THEMES = ['float', 'float-night', 'crystal', 'glass-light', 'glass-dark', 'frosted', 'dusk', 'ocean', 'forest', 'sakura'];
const THEME_BG = {
  float: '#f1f1f3', 'float-night': '#1c1c1f',
  'glass-light': '#dfe8f5', 'glass-dark': '#1a2030', frosted: '#dde1e8', black: '#000000', white: '#e6e8eb',
  crystal: '#e4ecf9', dusk: '#1e1630', ocean: '#0e2230', forest: '#10241a', sakura: '#fbeaf1', nord: '#2e3440', mocha: '#181210',
};
const PRIVATE_PARTITION = 'gb-private';
const resolveTheme = (t) => (t === 'auto' ? (nativeTheme.shouldUseDarkColors ? 'float-night' : 'float') : t);
const CALL_SITES = [
  'https://www.messenger.com', 'https://www.facebook.com', 'https://web.whatsapp.com',
  'https://discord.com', 'https://meet.google.com', 'https://teams.microsoft.com',
  'https://app.slack.com', 'https://web.telegram.org',
];

const pageURL = (name, hash = '') => INTERNAL_BASE + name + '.html' + hash;
const NEWTAB_URL = pageURL('newtab');

// ---------- stan ----------
let win = null;
let store = null;
let history = null;
let bookmarks = null;
let tabs = [];
let activeId = null;
let nextId = 1;
let closedStack = [];
let htmlFullscreen = false;
let findOpen = false;
let hasMaterial = false;
let F = null; // moduł funkcji dodatkowych (features.js)
const X = { split: null, groups: [], overlayOn: false };
let sessionTick = null;
let pushTimer = null;
const blockedByWc = new Map();
const downloads = [];
let nextDl = 1;
let uid = 1;

// ---------- pliki JSON ----------
function jsonFile(name, fallback) {
  const file = path.join(app.getPath('userData'), name);
  let data = fallback;
  let timer = null;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* brak pliku */ }
  if (!Array.isArray(data)) data = fallback;
  const flush = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    try { fs.writeFileSync(file + '.tmp', JSON.stringify(data)); fs.renameSync(file + '.tmp', file); } catch { /* ignoruj */ }
  };
  return {
    get: () => data,
    set: (v) => { data = v; if (!timer) timer = setTimeout(flush, 500); },
    touch: () => { if (!timer) timer = setTimeout(flush, 500); },
    flush,
  };
}

// ---------- adresy ----------
const isWebURL = (u) => /^https?:/i.test(u);
const hostOf = Blocker.hostOf;

function internalInfo(url) {
  if (typeof url !== 'string' || !url.startsWith(INTERNAL_BASE)) return null;
  const m = url.slice(INTERNAL_BASE.length).match(/^(\w+)\.html(.*)$/);
  return m && PAGES.includes(m[1]) ? { name: m[1], rest: m[2] } : null;
}

function displayURL(url) {
  const i = internalInfo(url);
  if (!i) return url;
  if (i.name === 'newtab') return '';
  return 'float://' + i.name + (i.rest.startsWith('#') ? i.rest : '');
}

// Pliki lokalne (PDF, MP3, obrazy…) – otwierane z menu, z linii poleceń lub po wpisaniu ścieżki.
const OPENABLE = /\.(pdf|mp3|m4a|wav|ogg|oga|flac|aac|opus|mp4|webm|mkv|mov|jpe?g|png|gif|webp|svg|bmp|txt|html?|xhtml)$/i;
function localFileURL(s) {
  s = String(s || '').trim().replace(/^"(.*)"$/, '$1');
  if (/^file:\/\/\//i.test(s)) return OPENABLE.test(s.split(/[?#]/)[0]) ? s : '';
  if (/^[a-zA-Z]:[\\/]/.test(s) || /^\\\\/.test(s)) {
    try { if (OPENABLE.test(s) && fs.existsSync(s)) return require('url').pathToFileURL(s).href; } catch { /* ignoruj */ }
  }
  return '';
}

async function openFileDialog() {
  const r = await dialog.showOpenDialog(win, {
    title: 'Otwórz plik', properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Dokumenty i media', extensions: ['pdf', 'mp3', 'm4a', 'wav', 'ogg', 'flac', 'aac', 'opus', 'mp4', 'webm', 'jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'txt', 'html', 'htm'] },
      { name: 'Wszystkie pliki', extensions: ['*'] },
    ],
  });
  if (r.canceled) return;
  for (const p of r.filePaths) { const u = localFileURL(p); if (u) createTab(u); }
}

function toURL(input) {
  const s = String(input || '').trim();
  if (!s) return NEWTAB_URL;
  const g = s.match(/^(?:float|aurelune|glass):\/\/(\w+)\/?(#.*)?$/i);
  if (g) return PAGES.includes(g[1].toLowerCase()) ? pageURL(g[1].toLowerCase(), g[2] || '') : NEWTAB_URL;
  if (/^https?:\/\//i.test(s) || s === 'about:blank') return s;
  const fileUrl = localFileURL(s);
  if (fileUrl) return fileUrl;
  if (/^localhost(:\d+)?([/?#].*)?$/i.test(s) || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?([/?#].*)?$/.test(s)) return 'http://' + s;
  if (/^[^\s/?#]+\.[^\s/?#.]{2,}(:\d+)?([/?#]\S*)?$/.test(s)) return 'https://' + s;
  const km = s.match(/^(\S{1,10})\s+(.+)$/);
  if (km) { const kw = store.get().keywords.find((x) => x.k === km[1].toLowerCase()); if (kw) return kw.u.replace('%s', encodeURIComponent(km[2].trim())); }
  return Settings.searchURL(store.get(), s);
}

// ---------- pomocnicze ----------
const active = () => tabs.find((t) => t.id === activeId);
const byId = (id) => tabs.find((t) => t.id === id);

function canBack(wc) { const h = wc.navigationHistory; return h ? h.canGoBack() : wc.canGoBack(); }
function canForward(wc) { const h = wc.navigationHistory; return h ? h.canGoForward() : wc.canGoForward(); }
function goBack(wc) { const h = wc.navigationHistory; if (h) h.goBack(); else wc.goBack(); }
function goForward(wc) { const h = wc.navigationHistory; if (h) h.goForward(); else wc.goForward(); }

function tabUrl(t) {
  const u = t.failedUrl || t.view.webContents.getURL();
  return displayURL(u);
}

function topHostFor(id) {
  const wc = id ? webContents.fromId(id) : null;
  if (!wc || wc.isDestroyed()) return '';
  return hostOf(wc.getURL());
}

function siteKey(url) { return hostOf(url).replace(/^www\./, ''); }

function snapshot() {
  const a = active();
  const wc = a && a.view.webContents;
  const url = a ? tabUrl(a) : '';
  const s = store.get();
  const host = a ? hostOf(url) : '';
  const blockerOn = s.blocker.enabled && !Blocker.isAllowed(host, s.blocker.allow);
  const dlActive = downloads.filter((d) => d.state === 'progressing' || d.state === 'paused').length;
  const used = new Set(tabs.map((t) => t.group).filter(Boolean));
  X.groups = X.groups.filter((g) => used.has(g.id));
  const origin = (() => { try { return isWebURL(url) ? new URL(url).origin : ''; } catch { return ''; } })();
  const zl = wc ? wc.getZoomLevel() : 0;
  const rl = F ? F.readingList() : [];
  return {
    tabs: tabs.map((t) => ({
      id: t.id,
      title: t.title || (tabUrl(t) || 'Nowa karta'),
      url: tabUrl(t),
      favicon: t.favicon,
      loading: t.loading,
      pinned: t.pinned,
      audible: t.audible,
      muted: t.view.webContents.audioMuted,
      private: t.private,
      asleep: !!t.asleep,
      group: t.group || null,
      reader: !!t.reader,
      media: t.audible ? 'playing' : (t.mediaPaused ? 'paused' : ''),
    })),
    groups: X.groups.map((g) => ({ ...g })),
    split: X.split ? { a: X.split.a, b: X.split.b } : null,
    activeId,
    url,
    canBack: wc ? canBack(wc) : false,
    canForward: wc ? canForward(wc) : false,
    loading: a ? a.loading : false,
    bookmarked: !!url && bookmarks.get().some((b) => b.url === url),
    inReading: !!url && rl.some((r) => r.url === (wc ? wc.getURL() : url)),
    reading: rl.slice(0, 80),
    isPrivate: a ? a.private : false,
    blocked: wc ? blockedByWc.get(wc.id) || 0 : 0,
    blockerOn,
    downloads: { total: downloads.length, active: dlActive },
    findOpen,
    prompt: promptCur ? { id: promptCur.id, icon: promptCur.icon, text: promptCur.text, detail: promptCur.detail || '', checkbox: promptCur.checkbox || null, buttons: promptCur.buttons } : null,
    bmBar: bmVisible(),
    bookmarks: bookmarks.get().slice(0, 80).map((b) => ({ title: b.title || b.url, url: b.url })),
    translate: a ? { can: !!url && isWebURL(url), on: !!a.translated, busy: !!a.translating } : { can: false, on: false, busy: false },
    page: {
      web: !!origin, secure: /^https:/i.test(url), zoom: Math.round(Math.pow(1.2, zl) * 100), zoomLevel: zl,
      dark: !!(a && a.dark), reader: !!(a && a.reader), speaking: !!(a && a.speaking), origin, host: host.replace(/^www\./, ''),
      perms: (origin && s.sitePerms[origin]) || {},
    },
    httpsOnly: !!s.httpsOnly,
    update: (() => { const u = Updater.get(); return { state: u.state, version: u.version, progress: u.progress, current: u.current }; })(),
    tabBar: tabBarOn(),
    sbW: SIDEBAR_W,
    ui: { theme: resolveTheme(s.theme), themeSetting: s.theme, accent: s.accent, fx: s.fx, tabStyle: s.tabStyle, density: s.density, corner: s.corner, tabWidth: s.tabWidth, sidebarSide: s.sidebarSide, blurAmount: s.blurAmount, glass: GLASS_THEMES.includes(resolveTheme(s.theme)), sidebar: s.sidebar && !s.focusMode, focusMode: !!s.focusMode, sidebarTab: s.sidebarTab, pinned: s.pinned, searchName: Settings.searchName(s), urlDisplay: s.urlDisplay, tabBarMode: s.tabBar, roundedPage: s.roundedPage },
  };
}

function push() {
  if (pushTimer) return;
  pushTimer = setTimeout(() => {
    pushTimer = null;
    if (win && !win.isDestroyed()) win.webContents.send('state', snapshot());
  }, 16);
}

// ---------- powiadomienia w oknie przeglądarki (pasek zgodny z motywem) ----------
let promptQueue = [];
let promptCur = null;
let promptSeq = 0;

function askUI(o) {
  return new Promise((resolve) => {
    if (!win || win.isDestroyed()) return resolve({ button: 'cancel', checked: false });
    promptQueue.push({ ...o, id: ++promptSeq, resolve });
    nextPrompt();
  });
}
function nextPrompt() {
  if (promptCur || !promptQueue.length) return;
  promptCur = promptQueue.shift();
  layout(); push();
}
function answerPrompt(id, button, checked) {
  if (!promptCur || promptCur.id !== id) return;
  const c = promptCur;
  promptCur = null;
  c.resolve({ button: String(button), checked: !!checked });
  layout(); push();
  nextPrompt();
}
const notice = (text, detail) => askUI({ icon: 'info', text, detail, buttons: [{ id: 'ok', label: 'OK', primary: true }] });

function bmVisible() {
  if (store.get().focusMode) return false;
  const mode = store.get().bookmarksBar;
  if (mode === 'never') return false;
  if (mode === 'always') return true;
  const a = active();
  const i = a && internalInfo(a.view.webContents.getURL());
  return !!i && i.name === 'newtab' && bookmarks.get().length > 0;
}

const isRounded = () => !!store.get().roundedPage && !htmlFullscreen;

function pageBounds() {
  const [w, h] = win.getContentSize();
  const sbw = Math.round(V.sb);
  const left = store.get().sidebarSide === 'right' ? 0 : sbw;
  const top = chromeH() + (promptCur ? PROMPT_H : 0) + (bmVisible() ? BM_H : 0) + (findOpen ? FIND_H : 0);
  const gap = isRounded() ? 8 : 0; // opcjonalna „pływająca” strona z odstępem od krawędzi okna
  return htmlFullscreen
    ? { x: 0, y: 0, width: w, height: h }
    : { x: left + gap, y: top, width: Math.max(0, w - sbw - gap * 2), height: Math.max(0, h - top - gap) };
}

function visibleTabs() {
  const a = active();
  if (!a) return [];
  if (X.split && (X.split.a === a.id || X.split.b === a.id)) {
    const pair = [byId(X.split.a), byId(X.split.b)].filter(Boolean);
    if (pair.length === 2) return pair;
  }
  return [a];
}

function applyVisibility() {
  const vis = X.overlayOn ? [] : visibleTabs().map((t) => t.id);
  tabs.forEach((t) => t.view.setVisible(vis.includes(t.id)));
}

function layout() {
  if (!win || win.isDestroyed()) return;
  const b = pageBounds();
  const vt = visibleTabs();
  const split = vt.length === 2 && !htmlFullscreen;
  tabs.forEach((t) => { t.view.setBounds(b); });
  if (split) {
    const g = 6;
    const w1 = Math.floor((b.width - g) / 2);
    vt[0].view.setBounds({ ...b, width: w1 });
    vt[1].view.setBounds({ ...b, x: b.x + w1 + g, width: b.width - w1 - g });
  }
  const r = htmlFullscreen ? 0 : (isRounded() ? 14 : (split ? 10 : 0));
  tabs.forEach((t) => { try { t.view.setBorderRadius(r); } catch { /* starsza wersja Electrona */ } });
}

// Płynna animacja szerokości paska bocznego i wysokości paska kart (wspólna z animacją CSS w oknie).
const tw = {};
function tweenTo(key, target, ms = 220) {
  clearInterval(tw[key]);
  if (!win || win.isDestroyed() || Math.abs(V[key] - target) < 0.5 || ms <= 0) { V[key] = target; return; }
  const from = V[key];
  const t0 = Date.now();
  tw[key] = setInterval(() => {
    const p = Math.min(1, (Date.now() - t0) / ms);
    V[key] = from + (target - from) * (1 - Math.pow(1 - p, 3));
    if (p >= 1) { V[key] = target; clearInterval(tw[key]); }
    layout();
  }, 16);
}
function syncChrome(instant) {
  if (!store) return;
  tweenTo('sb', store.get().sidebar && !store.get().focusMode ? SIDEBAR_W : 0, instant ? 0 : 220);
  tweenTo('tb', tabBarOn() ? TABBAR_H : 0, instant ? 0 : 200);
  layout();
}

// ---------- historia ----------
function addHistory(url, title) {
  const h = history.get();
  const last = h[0];
  if (last && last.url === url && Date.now() - last.time < 60000) return;
  h.unshift({ id: Date.now() * 1000 + (uid++ % 1000), url, title: title || '', time: Date.now() });
  if (h.length > 3000) h.length = 3000;
  history.touch();
}
function updateHistoryTitle(url, title) {
  const e = history.get().find((x, i) => i < 5 && x.url === url);
  if (e) { e.title = title; history.touch(); }
}

// ---------- karty ----------
function errorPage(url, desc, httpLink) {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const link = httpLink ? `<p><a href="${esc(httpLink)}">Otwórz niezabezpieczoną wersję (HTTP)</a></p>` : '';
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(`<!doctype html><meta charset=utf-8>
<title>Nie można otworzyć strony</title>
<style>:root{color-scheme:light dark}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;font:15px system-ui,"Segoe UI",sans-serif;
background:radial-gradient(900px 500px at 15% 10%,#e4e7ff 0,transparent 60%),radial-gradient(800px 500px at 90% 90%,#d9f6f1 0,transparent 60%),#f4f5fa;color:#1d1d1f}
@media(prefers-color-scheme:dark){body{background:radial-gradient(900px 500px at 15% 10%,#272a5c 0,transparent 60%),radial-gradient(800px 500px at 90% 90%,#123c3f 0,transparent 60%),#17171b;color:#f2f2f5}.c{background:rgba(255,255,255,.07)!important;border-color:rgba(255,255,255,.14)!important}p{color:#a9a9b5!important}a{color:#9aa7ff!important}}
.c{max-width:540px;padding:36px 40px;border-radius:26px;background:rgba(255,255,255,.7);border:1px solid rgba(255,255,255,.9);box-shadow:0 24px 60px -24px rgba(40,50,120,.35);animation:in .5s cubic-bezier(.2,.8,.2,1) both}
@keyframes in{from{opacity:0;transform:translateY(14px) scale(.98)}}
.o{width:54px;height:54px;border-radius:50%;margin-bottom:18px;background:conic-gradient(from 200deg,#6f63ff,#2ad1c4,#ffd27a,#6f63ff);filter:saturate(1.1);position:relative}
.o:after{content:"";position:absolute;inset:7px;border-radius:50%;background:inherit;filter:brightness(.15)}
h1{margin:0 0 8px;font-size:22px;letter-spacing:-.02em}p{margin:6px 0;color:#555a66}code{word-break:break-all;font-size:13px}a{color:#3a4bd8}</style>
<div class=c><div class=o></div><h1>Nie można otworzyć strony</h1><p><code>${esc(url)}</code></p><p>${esc(desc)}</p>
<p>Sprawdź połączenie z internetem i adres, potem odśwież stronę (F5).</p>${link}</div>`);
}

function updatePinnedIcon(t, favicon) {
  if (t.private || !favicon || !isWebURL(favicon)) return;
  const origin = (() => { try { return new URL(t.view.webContents.getURL()).origin; } catch { return ''; } })();
  if (!origin) return;
  const s = store.get();
  let changed = false;
  const pinned = s.pinned.map((p) => {
    try {
      if (new URL(p.url).origin === origin && p.icon !== favicon) { changed = true; return { ...p, icon: favicon }; }
    } catch { /* ignoruj */ }
    return p;
  });
  if (changed) store.set({ pinned });
}

function createTab(url = NEWTAB_URL, opts = {}) {
  if (!win || win.isDestroyed()) return null;
  const { activate = true, private: isPrivate = false, pinned = false } = opts;
  const view = new WebContentsView({
    webPreferences: {
      sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: true,
      preload: path.join(__dirname, 'page-preload.js'),
      additionalArguments: ['--gb-base=' + INTERNAL_BASE],
      ...(isPrivate ? { partition: PRIVATE_PARTITION } : {}),
    },
  });
  const t = { id: nextId++, view, title: '', favicon: '', loading: false, failedUrl: '', pinned, audible: false, private: isPrivate, asleep: false, lastActive: Date.now(), translated: false, translating: false, group: null, thumb: '', reader: false, speaking: false, dark: false, darkKey: null };
  const wc = view.webContents;
  if (F) F.hookTab(t);
  if (pinned) tabs.splice(tabs.filter((x) => x.pinned).length, 0, t); else tabs.push(t);
  win.contentView.addChildView(view);
  view.setVisible(false);
  syncChrome();

  wc.setWindowOpenHandler(({ url: u, disposition }) => {
    // Okna „popup” (np. rozmowa w Messengerze, logowanie Google/Facebook, płatności) muszą zostać
    // prawdziwymi oknami połączonymi ze stroną (window.opener) – inaczej przestają działać.
    if (disposition === 'new-window' || u === 'about:blank' || u === '') {
      return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, width: 900, height: 700, backgroundColor: '#ffffff', icon: path.join(__dirname, '..', 'build', 'icon.png') } };
    }
    if (isWebURL(u)) createTab(u, { private: t.private });
    return { action: 'deny' };
  });
  wc.on('did-create-window', (child) => {
    child.removeMenu && child.removeMenu();
    child.webContents.setWindowOpenHandler(({ url: u }) => { if (isWebURL(u)) createTab(u, { private: t.private }); return { action: 'deny' }; });
  });
  wc.on('page-title-updated', (_e, title) => { t.title = title; updateHistoryTitle(wc.getURL(), title); push(); });
  wc.on('page-favicon-updated', (_e, favs) => { t.favicon = favs[0] || ''; updatePinnedIcon(t, t.favicon); push(); });
  wc.on('did-start-loading', () => { t.loading = true; push(); });
  wc.on('did-stop-loading', () => { t.loading = false; push(); });
  wc.on('did-start-navigation', (e, u, inPlace, isMain) => {
    const main = e && e.isMainFrame !== undefined ? e.isMainFrame : isMain;
    const same = e && e.isSameDocument !== undefined ? e.isSameDocument : inPlace;
    if (main && !same) { blockedByWc.set(wc.id, 0); if (F) F.resetBlocked(wc.id); t.translated = false; push(); }
  });
  wc.on('did-navigate', (_e, u) => {
    if (!u.startsWith('data:')) t.failedUrl = '';
    t.favicon = '';
    if (!t.private && isWebURL(u)) addHistory(u, '');
    layout();
    push();
  });
  wc.on('did-navigate-in-page', push);
  wc.on('did-finish-load', () => { if (/^https:\/\/open\.spotify\.com\//.test(wc.getURL())) checkDrm(wc); });
  wc.on('did-fail-load', (_e, code, desc, validatedURL, isMain) => {
    if (!isMain || code === -3) return;
    t.failedUrl = validatedURL;
    t.title = 'Nie można otworzyć strony';
    let httpLink = '';
    if (store.get().httpsOnly && validatedURL.startsWith('https://') && code <= -100 && code >= -299 && code !== -105 && code !== -106) {
      Blocker.httpFallback.add(hostOf(validatedURL));
      httpLink = 'http://' + validatedURL.slice(8);
    }
    wc.loadURL(errorPage(validatedURL, desc, httpLink)).catch(() => {});
  });
  wc.on('audio-state-changed', (e) => {
    const was = t.audible; t.audible = !!(e && e.audible);
    if (t.audible) { t.mediaPaused = false; if (!was && store.get().autoPause && F) F.pauseOthers(t); }
    push();
  });
  wc.on('media-started-playing', () => { t.audible = wc.isCurrentlyAudible(); if (t.audible) t.mediaPaused = false; push(); });
  wc.on('media-paused', () => { t.audible = wc.isCurrentlyAudible(); push(); });
  wc.on('found-in-page', (_e, r) => {
    if (t.id === activeId && win && !win.isDestroyed()) win.webContents.send('find:result', { active: r.activeMatchOrdinal, matches: r.matches });
  });
  wc.on('enter-html-full-screen', () => { htmlFullscreen = true; win.setFullScreen(true); layout(); });
  wc.on('leave-html-full-screen', () => { htmlFullscreen = false; win.setFullScreen(false); layout(); });
  wc.on('context-menu', (_e, p) => showPageMenu(t, p));

  wc.loadURL(url).catch(() => {});
  if (activate) activateTab(t.id);
  push();
  return t;
}

function activateTab(id) {
  const t = byId(id);
  if (!t) return;
  if (findOpen && id !== activeId) closeFind(false);
  const prev = byId(activeId);
  if (prev) prev.lastActive = Date.now();
  if (prev && prev !== t && F) F.captureThumb(prev);
  activeId = id;
  applyVisibility();
  t.lastActive = Date.now();
  if (t.asleep) { t.asleep = false; try { t.view.webContents.reload(); } catch { /* ignoruj */ } }
  syncChrome(true);
  t.view.webContents.focus();
  push();
}

function closeTab(id) {
  const idx = tabs.findIndex((x) => x.id === id);
  if (idx < 0) return;
  const t = tabs[idx];
  const u = t.failedUrl || t.view.webContents.getURL();
  if (!t.private && u && isWebURL(u)) closedStack.push(u);
  tabs.splice(idx, 1);
  if (X.split && (X.split.a === id || X.split.b === id)) X.split = null;
  if (F) F.resetBlocked(t.view.webContents.id);
  blockedByWc.delete(t.view.webContents.id);
  try { win.contentView.removeChildView(t.view); } catch { /* ignoruj */ }
  try { t.view.webContents.close(); } catch { /* ignoruj */ }
  if (tabs.length === 0) { win.close(); return; }
  if (id === activeId) activateTab(tabs[Math.min(idx, tabs.length - 1)].id);
  else { applyVisibility(); push(); }
  syncChrome();
}

function cycleTab(delta) {
  if (tabs.length < 2) return;
  const i = tabs.findIndex((t) => t.id === activeId);
  activateTab(tabs[(i + delta + tabs.length) % tabs.length].id);
}

function togglePin(id) {
  const t = byId(id); if (!t) return;
  t.pinned = !t.pinned;
  if (t.pinned) t.group = null;
  tabs.splice(tabs.indexOf(t), 1);
  tabs.splice(tabs.filter((x) => x.pinned).length, 0, t);
  syncChrome();
  push();
}

function openInternal(name, hash = '') {
  const url = pageURL(name, hash);
  const existing = tabs.find((t) => { const i = internalInfo(t.view.webContents.getURL()); return i && i.name === name; });
  if (existing) {
    if (existing.view.webContents.getURL() !== url) existing.view.webContents.loadURL(url).catch(() => {});
    activateTab(existing.id);
  } else createTab(url);
}

function openUrlInTab(url) {
  const u = toURL(url);
  const i = internalInfo(u);
  if (i && i.name !== 'newtab') openInternal(i.name, i.rest);
  else createTab(u);
}

function reopenTab() {
  const u = closedStack.pop();
  if (u) createTab(u);
}

function zoom(delta) {
  const a = active(); if (!a) return;
  F.setZoom(a, delta === 0 ? 0 : a.view.webContents.getZoomLevel() + delta);
}

function toggleBookmark() {
  const a = active(); if (!a) return;
  const url = tabUrl(a);
  if (!url || !isWebURL(url)) return;
  const list = bookmarks.get();
  const i = list.findIndex((b) => b.url === url);
  if (i >= 0) list.splice(i, 1);
  else list.unshift({ title: a.title || url, url, added: Date.now() });
  bookmarks.touch();
  push();
}

function navigate(input) {
  const a = active(); if (!a) return;
  a.failedUrl = '';
  const u = toURL(input);
  const i = internalInfo(u);
  if (i && i.name !== 'newtab' && !internalInfo(a.view.webContents.getURL())) { openInternal(i.name, i.rest); return; }
  a.view.webContents.loadURL(u).catch(() => {});
  a.view.webContents.focus();
}

// ---------- szukanie na stronie ----------
function openFind() {
  if (!active()) return;
  findOpen = true;
  layout();
  win.webContents.focus();
  win.webContents.send('find:open');
  push();
}
function closeFind(refocus = true) {
  if (!findOpen) return;
  findOpen = false;
  const a = active();
  if (a) { try { a.view.webContents.stopFindInPage('clearSelection'); } catch { /* ignoruj */ } }
  layout();
  push();
  if (refocus && a) a.view.webContents.focus();
}

// ---------- ustawienia ----------
function publicSettings() {
  const s = store.get();
  const { lastSession, ...rest } = s; // eslint-disable-line no-unused-vars
  return {
    ...rest,
    themeResolved: resolveTheme(s.theme),
    meta: {
      version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome,
      engines: Object.fromEntries(Object.entries(Settings.ENGINES).map(([k, v]) => [k, v.name])),
      searchName: Settings.searchName(s),
      langs: Settings.LANGS,
      drm: drmState,
      drmDetail,
    },
  };
}

function broadcastSettings() {
  const pub = publicSettings();
  tabs.forEach((t) => {
    if (internalInfo(t.view.webContents.getURL())) t.view.webContents.send('gb:settings', pub);
  });
}

function applyTheme() {
  const s = store.get();
  const theme = resolveTheme(s.theme);
  const dark = DARK_THEMES.includes(theme);
  nativeTheme.themeSource = s.theme === 'auto' ? 'system' : (dark ? 'dark' : 'light');
  if (!win || win.isDestroyed()) return;
  try { win.setTitleBarOverlay({ color: '#00000000', symbolColor: dark ? '#f2f6fc' : '#1b2430', height: toolbarH() }); } catch { /* ignoruj */ }
  const glass = GLASS_THEMES.includes(theme);
  try { win.setBackgroundColor(hasMaterial && glass ? '#00000000' : THEME_BG[theme]); } catch { /* ignoruj */ }
}

function afterSettings() {
  applyTheme();
  syncChrome();
  push();
  broadcastSettings();
}

function applySettings(patch) {
  store.set(patch);
  afterSettings();
}

function toggleBmBar() { applySettings({ bookmarksBar: store.get().bookmarksBar === 'always' ? 'newtab' : 'always' }); }

function setBlocker(part) { applySettings({ blocker: part }); }

function allowCalls() {
  const sp = { ...store.get().sitePerms };
  for (const origin of CALL_SITES) sp[origin] = { ...(sp[origin] || {}), camera: 'allow', microphone: 'allow', notifications: 'allow' };
  applySettings({ sitePerms: sp });
}

async function clearData(o) {
  const sessions = [session.defaultSession, session.fromPartition(PRIVATE_PARTITION)];
  if (o && o.history) { history.set([]); }
  if (o && o.cache) for (const s of sessions) await s.clearCache();
  if (o && o.cookies) for (const s of sessions) await s.clearStorageData();
  push();
  return true;
}

// ---------- zakładki: zmiana nazwy, import, eksport ----------
function renameBookmark(url, title) {
  title = String(title || '').trim().slice(0, 200);
  const b = bookmarks.get().find((x) => x.url === String(url));
  if (!b || !title) return false;
  b.title = title; bookmarks.touch(); push();
  return true;
}

function parseBookmarks(text, isJson) {
  const out = [];
  const add = (title, url) => { if (isWebURL(String(url || ''))) out.push({ title: String(title || url).trim().slice(0, 200) || String(url), url: String(url) }); };
  if (isJson) {
    const walk = (n) => {
      if (!n || typeof n !== 'object') return;
      if (n.type === 'url' && n.url) add(n.name, n.url);
      else if (n.uri) add(n.title, n.uri); // kopia zapasowa Firefoksa
      for (const k of ['children', 'roots', 'bookmark_bar', 'other', 'synced']) { const c = n[k]; if (Array.isArray(c)) c.forEach(walk); else if (c && typeof c === 'object') walk(c); }
    };
    walk(JSON.parse(text));
  } else {
    const re = /<a\s[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    const decode = (t) => t.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    while ((m = re.exec(text))) add(decode(m[2]), m[1].replace(/&amp;/g, '&'));
  }
  return out;
}

function mergeBookmarks(items) {
  const list = bookmarks.get();
  const have = new Set(list.map((b) => b.url));
  let n = 0;
  for (const it of items) {
    if (have.has(it.url)) continue;
    have.add(it.url); list.push({ title: it.title, url: it.url, added: Date.now() }); n++;
  }
  bookmarks.touch(); push();
  return n;
}

const BROWSER_BOOKMARKS = () => {
  const L = process.env.LOCALAPPDATA || '';
  return [
    ['Chrome', path.join(L, 'Google', 'Chrome', 'User Data', 'Default', 'Bookmarks')],
    ['Edge', path.join(L, 'Microsoft', 'Edge', 'User Data', 'Default', 'Bookmarks')],
    ['Brave', path.join(L, 'BraveSoftware', 'Brave-Browser', 'User Data', 'Default', 'Bookmarks')],
    ['Vivaldi', path.join(L, 'Vivaldi', 'User Data', 'Default', 'Bookmarks')],
  ].filter(([, p]) => { try { return fs.existsSync(p); } catch { return false; } });
};

async function importBookmarksFile() {
  const r = await dialog.showOpenDialog(win, {
    title: 'Importuj zakładki', properties: ['openFile'],
    filters: [{ name: 'Zakładki (HTML lub JSON)', extensions: ['html', 'htm', 'json'] }],
  });
  if (r.canceled || !r.filePaths[0]) return -1;
  const file = r.filePaths[0];
  if (fs.statSync(file).size > 30 * 1024 * 1024) return -1;
  const text = fs.readFileSync(file, 'utf8');
  return mergeBookmarks(parseBookmarks(text, /\.json$/i.test(file)));
}

function importBookmarksFrom(name) {
  const src = BROWSER_BOOKMARKS().find(([n]) => n === name);
  if (!src) return -1;
  return mergeBookmarks(parseBookmarks(fs.readFileSync(src[1], 'utf8'), true));
}

async function exportBookmarks() {
  const r = await dialog.showSaveDialog(win, { title: 'Eksportuj zakładki', defaultPath: 'zakladki.html', filters: [{ name: 'HTML', extensions: ['html'] }] });
  if (r.canceled || !r.filePath) return false;
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const body = bookmarks.get().map((b) => `    <DT><A HREF="${esc(b.url)}" ADD_DATE="${Math.floor((b.added || Date.now()) / 1000)}">${esc(b.title || b.url)}</A>`).join('\n');
  fs.writeFileSync(r.filePath, `<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Zakładki</TITLE>\n<H1>Zakładki</H1>\n<DL><p>\n${body}\n</DL><p>\n`);
  return true;
}

// ---------- ciasteczka ----------
async function listCookies() {
  const all = await session.defaultSession.cookies.get({});
  const map = new Map();
  for (const c of all) { const d = String(c.domain || '').replace(/^\./, ''); map.set(d, (map.get(d) || 0) + 1); }
  return [...map.entries()].map(([domain, count]) => ({ domain, count })).sort((a, b) => a.domain.localeCompare(b.domain));
}

async function removeCookies(domain) {
  domain = String(domain || '').replace(/^\./, '');
  if (!domain) return 0;
  const ses = session.defaultSession;
  const all = await ses.cookies.get({});
  let n = 0;
  for (const c of all) {
    if (String(c.domain || '').replace(/^\./, '') !== domain) continue;
    const url = (c.secure ? 'https://' : 'http://') + domain + (c.path || '/');
    try { await ses.cookies.remove(url, c.name); n++; } catch { /* ignoruj */ }
  }
  try { await ses.cookies.flushStore(); } catch { /* ignoruj */ }
  return n;
}

// ---------- Widevine: ręczna inicjalizacja / aktualizacja modułu DRM ----------
async function initWidevine() {
  if (!electronComponents || !electronComponents.whenReady) { const d = await refreshDrm(); return { state: d.state, detail: d.steps.find((x) => !x.ok).hint }; }
  try {
    if (typeof electronComponents.start === 'function') { try { electronComponents.start(); } catch { /* starsze wersje */ } }
    if (typeof electronComponents.updateAll === 'function') await Promise.race([electronComponents.updateAll(), new Promise((r) => setTimeout(r, 60000))]);
    await Promise.race([electronComponents.whenReady(), new Promise((r) => setTimeout(r, 60000))]);
  } catch (e) { drmDetail = String((e && e.message) || e).slice(0, 300); }
  const d = await refreshDrm();
  return { state: d.state === 'ok' || d.state === 'partial' ? 'ok' : 'none', detail: d.ready ? 'Wszystko gotowe — Spotify powinien grać.' : (d.steps.find((x) => !x.ok) || {}).hint || '' };
}

// Pełna diagnostyka DRM (silnik, CDM, podpis) — zapamiętuje wynik dla ustawień.
async function refreshDrm() {
  const d = await Drm.diagnose(electronComponents);
  drmState = d.state === 'none' ? 'none' : 'ok';
  drmDetail = d.ready ? 'Widevine i podpis VMP aktywne.' : ((d.steps.find((x) => !x.ok) || {}).hint || '');
  drmFull = d;
  return d;
}

// Uruchamia kreator podpisu (setup-drm.bat) — tylko przy uruchomieniu z folderu projektu (npm start).
function launchDrmSetup() {
  if (app.isPackaged || process.platform !== 'win32') return { started: false, reason: 'Kreator działa tylko po uruchomieniu z folderu projektu (npm start). W wersji instalacyjnej podpis dodaje się przy budowaniu.' };
  const bat = path.join(app.getAppPath(), 'setup-drm.bat');
  if (!fs.existsSync(bat)) return { started: false, reason: 'Nie znaleziono setup-drm.bat w folderze projektu.' };
  try { spawn('cmd.exe', ['/c', 'start', '"Float — konfiguracja DRM"', 'cmd', '/k', `"${bat}"`], { cwd: app.getAppPath(), detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref(); return { started: true }; }
  catch (e) { return { started: false, reason: String(e.message || e) }; }
}

// ---------- tapeta strony startowej ----------
async function pickWallpaper() {
  const r = await dialog.showOpenDialog(win, {
    title: 'Wybierz tapetę', properties: ['openFile'],
    filters: [{ name: 'Obrazy', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] }],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const src = r.filePaths[0];
  if (fs.statSync(src).size > 12 * 1024 * 1024) { notice('Obraz jest za duży', 'Wybierz plik mniejszy niż 12 MB.'); return null; }
  const ext = path.extname(src).toLowerCase().replace('.', '') || 'jpg';
  const dir = app.getPath('userData');
  for (const f of fs.readdirSync(dir)) if (f.startsWith('wallpaper.')) { try { fs.unlinkSync(path.join(dir, f)); } catch { /* ignoruj */ } }
  fs.copyFileSync(src, path.join(dir, 'wallpaper.' + ext));
  applySettings({ wallpaper: 'custom' });
  return readWallpaper();
}

function readWallpaper() {
  try {
    const dir = app.getPath('userData');
    const f = fs.readdirSync(dir).find((x) => x.startsWith('wallpaper.'));
    if (!f) return null;
    const ext = path.extname(f).slice(1).toLowerCase();
    const mime = ext === 'jpg' ? 'jpeg' : ext;
    return `data:image/${mime};base64,` + fs.readFileSync(path.join(dir, f)).toString('base64');
  } catch { return null; }
}

// ---------- tłumacz stron ----------
// Teksty ze strony są wysyłane do usługi Google Translate (nieoficjalny, darmowy punkt dostępu).
const COLLECT_JS = `(() => {
  const w = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT, { acceptNode(n) {
    const p = n.parentElement;
    if (!p || /^(SCRIPT|STYLE|NOSCRIPT|CODE|PRE|TEXTAREA|SVG)$/i.test(p.tagName) || p.isContentEditable) return NodeFilter.FILTER_REJECT;
    return /\\p{L}/u.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
  } });
  const nodes = []; let n;
  while ((n = w.nextNode()) && nodes.length < 3000) nodes.push(n);
  window.__gbNodes = nodes; window.__gbOrig = nodes.map((x) => x.nodeValue);
  return window.__gbOrig;
})()`;

async function gtranslate(texts, to) {
  const body = new URLSearchParams();
  body.set('client', 'gtx'); body.set('sl', 'auto'); body.set('tl', to); body.set('dt', 't');
  texts.forEach((x) => body.append('q', x.trim()));
  const r = await fetch('https://translate.googleapis.com/translate_a/t', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body,
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  const out = (Array.isArray(j) ? j : [j]).map((x) => (Array.isArray(x) ? x[0] : x));
  if (out.length !== texts.length || out.some((x) => typeof x !== 'string')) throw new Error('format');
  return out;
}

async function toggleTranslate(t) {
  if (!t || t.translating) return;
  const wc = t.view.webContents;
  if (!isWebURL(wc.getURL())) return;
  if (t.translated) {
    try { await wc.executeJavaScript('(()=>{const n=window.__gbNodes,o=window.__gbOrig;if(n)n.forEach((x,i)=>{x.nodeValue=o[i]})})()'); } catch { /* ignoruj */ }
    t.translated = false; push(); return;
  }
  t.translating = true; push();
  try {
    const to = store.get().translateTo || 'pl';
    const texts = await wc.executeJavaScript(COLLECT_JS);
    let i = 0;
    while (i < texts.length) {
      let size = 0; const idx = [];
      while (i < texts.length && idx.length < 40 && size + texts[i].length < 3500) { size += texts[i].length; idx.push(i++); }
      if (!idx.length) { idx.push(i++); }
      const part = idx.map((k) => texts[k]);
      let tr;
      try { tr = await gtranslate(part, to); } catch { tr = await Promise.all(part.map((x) => gtranslate([x], to).then((a) => a[0]).catch(() => x))); }
      const pairs = idx.map((k, j) => [k, texts[k].match(/^\s*/)[0] + tr[j] + texts[k].match(/\s*$/)[0]]);
      await wc.executeJavaScript('(p=>{const n=window.__gbNodes;p.forEach(([k,v])=>{if(n[k])n[k].nodeValue=v})})(' + JSON.stringify(pairs) + ')');
      t.translated = true; push();
    }
    t.translated = true;
  } catch (e) {
    notice('Nie udało się przetłumaczyć strony', 'Sprawdź połączenie z internetem i spróbuj ponownie.');
  }
  t.translating = false; push();
}

// ---------- oszczędzanie pamięci: usypianie nieużywanych kart ----------
function sleepTabs() {
  const s = store.get();
  if (!s.memorySaver) return;
  const limit = Math.max(2, s.sleepMinutes) * 60000;
  const pids = new Map();
  tabs.forEach((x) => { try { const p = x.view.webContents.getOSProcessId(); pids.set(p, (pids.get(p) || 0) + 1); } catch { /* ignoruj */ } });
  for (const t of tabs) {
    if (t.id === activeId || t.asleep || t.loading || t.audible || t.translated) continue;
    if (Date.now() - t.lastActive < limit) continue;
    const wc = t.view.webContents;
    const url = wc.getURL();
    if (!isWebURL(url) || t.failedUrl) continue;
    if (CALL_SITES.some((c) => url.startsWith(c))) continue; // komunikatory i rozmowy zostają aktywne
    try {
      if (wc.isCurrentlyAudible() || pids.get(wc.getOSProcessId()) > 1) continue;
      t.asleep = true;
      wc.forcefullyCrashRenderer();
    } catch { t.asleep = false; }
  }
  push();
}

// ---------- menu ----------
function uiOpen(kind) {
  if (win && !win.isDestroyed()) { win.webContents.focus(); win.webContents.send('ui:open', kind); }
}

function bookmarkItems() {
  const a = active();
  const url = a ? tabUrl(a) : '';
  const list = bookmarks.get();
  const has = list.some((b) => b.url === url);
  const items = [
    { label: has ? 'Usuń zakładkę z tej strony' : 'Dodaj zakładkę do tej strony', enabled: !!url && isWebURL(url), accelerator: 'CmdOrCtrl+D', click: toggleBookmark },
    { label: 'Wszystkie zakładki…', click: () => openInternal('library', '#bookmarks') },
    { type: 'separator' },
  ];
  if (!list.length) items.push({ label: '(brak zakładek)', enabled: false });
  list.slice(0, 40).forEach((b) => items.push({ label: (b.title || b.url).slice(0, 60), click: () => createTab(b.url) }));
  return items;
}

function showMainMenu(x, y) {
  const a = active();
  const st = store.get();
  const m = Menu.buildFromTemplate([
    { label: 'Nowa karta', accelerator: 'CmdOrCtrl+T', click: () => createTab() },
    { label: 'Nowa karta prywatna', accelerator: 'CmdOrCtrl+Shift+N', click: () => createTab(NEWTAB_URL, { private: true }) },
    { label: 'Przywróć zamkniętą kartę', accelerator: 'CmdOrCtrl+Shift+T', click: reopenTab },
    { label: 'Przegląd kart', accelerator: 'CmdOrCtrl+Shift+\\', click: () => uiOpen('overview') },
    { label: 'Paleta poleceń', accelerator: 'CmdOrCtrl+K', click: () => uiOpen('palette') },
    { type: 'separator' },
    { label: 'Zakładki', submenu: bookmarkItems() },
    { label: 'Lista czytelnicza', submenu: [
      { label: a && a.view && F && F.readingList().some((r) => r.url === a.view.webContents.getURL()) ? 'Usuń bieżącą stronę z listy' : 'Dodaj bieżącą stronę', accelerator: 'CmdOrCtrl+Shift+D', click: () => F.readingAdd(a) },
      { label: 'Pokaż listę w panelu bocznym', click: () => F.run('sidebar-tab', 'reading') },
    ] },
    { label: 'Historia', accelerator: 'CmdOrCtrl+H', click: () => openInternal('library', '#history') },
    { label: 'Pobrane', accelerator: 'CmdOrCtrl+J', click: () => openInternal('library', '#downloads') },
    { type: 'separator' },
    { label: 'Znajdź na stronie', accelerator: 'CmdOrCtrl+F', click: openFind },
    { label: 'Tryb czytania', accelerator: 'CmdOrCtrl+Alt+R', click: () => F.toggleReader(a) },
    { label: 'Ciemna strona', accelerator: 'CmdOrCtrl+Alt+D', click: () => F.toggleDark(a) },
    { label: 'Przetłumacz stronę / pokaż oryginał', accelerator: 'CmdOrCtrl+Shift+L', click: () => a && toggleTranslate(a) },
    { label: 'Podziel widok', submenu: [
      { label: 'Z nową kartą', click: () => F.splitNew() },
      ...tabs.filter((t) => t.id !== activeId).slice(0, 12).map((t) => ({ label: (t.title || tabUrl(t) || 'Karta').slice(0, 50), click: () => F.splitWith(t.id) })),
      { type: 'separator' },
      { label: 'Zamknij podział', enabled: !!X.split, click: () => F.unsplit() },
    ] },
    { label: 'Zrzut ekranu', submenu: [
      { label: 'Widoczna część → schowek', click: () => F.screenshot('clip', a) },
      { label: 'Widoczna część → plik', click: () => F.screenshot('file', a) },
      { label: 'Cała strona → plik', click: () => F.screenshot('full', a) },
    ] },
    { label: 'Zapisz jako PDF…', click: () => F.savePDF(a) },
    {
      label: 'Powiększenie',
      submenu: [
        { label: 'Powiększ', accelerator: 'CmdOrCtrl+Plus', click: () => zoom(0.5) },
        { label: 'Pomniejsz', accelerator: 'CmdOrCtrl+-', click: () => zoom(-0.5) },
        { label: 'Rozmiar domyślny', accelerator: 'CmdOrCtrl+0', click: () => zoom(0) },
      ],
    },
    { label: 'Otwórz plik… (PDF, MP3…)', accelerator: 'CmdOrCtrl+O', click: openFileDialog },
    { label: 'Drukuj…', accelerator: 'CmdOrCtrl+P', click: () => a && a.view.webContents.print() },
    { type: 'separator' },
    { label: 'Pasek zakładek', type: 'checkbox', checked: st.bookmarksBar === 'always', accelerator: 'CmdOrCtrl+Shift+B', click: toggleBmBar },
    { label: 'Panel boczny', type: 'checkbox', checked: st.sidebar, accelerator: 'CmdOrCtrl+B', click: () => applySettings({ sidebar: !st.sidebar }) },
    { label: 'Pełny ekran', accelerator: 'F11', click: () => win.setFullScreen(!win.isFullScreen()) },
    { label: 'Narzędzia deweloperskie', accelerator: 'F12', click: () => a && a.view.webContents.toggleDevTools() },
    { type: 'separator' },
    { label: 'Ustawienia', accelerator: 'CmdOrCtrl+,', click: () => openInternal('settings') },
    {
      label: 'Float — przeglądarka jak światło przez szkło', icon: logoIcon(),
      click: () => openInternal('settings', '#about'),
    },
    { label: 'Zakończ', click: () => app.quit() },
  ]);
  m.popup({ window: win, x: Math.round(x), y: Math.round(y) });
}

function logoIcon() {
  try { return nativeImage.createFromPath(path.join(__dirname, '..', 'build', 'icon.png')).resize({ width: 22, height: 22, quality: 'best' }); } catch { return undefined; }
}

function showShieldMenu(x, y) {
  const a = active();
  const s = store.get();
  const b = s.blocker;
  const url = a ? a.view.webContents.getURL() : '';
  const site = a && isWebURL(url) ? siteKey(url) : '';
  const allowed = site ? Blocker.isAllowed(hostOf(url), b.allow) : false;
  const count = a ? blockedByWc.get(a.view.webContents.id) || 0 : 0;
  const m = Menu.buildFromTemplate([
    { label: `Zablokowano na tej stronie: ${count}`, enabled: false },
    { label: `Zablokowano łącznie: ${s.stats.blocked}`, enabled: false },
    { type: 'separator' },
    { label: 'Blokowanie reklam i trackerów', type: 'checkbox', checked: b.enabled, click: () => { setBlocker({ enabled: !b.enabled }); if (a) a.view.webContents.reload(); } },
    {
      label: allowed ? `Włącz blokowanie na ${site}` : `Wyłącz blokowanie na ${site || 'tej stronie'}`,
      enabled: !!site && b.enabled,
      click: () => {
        const list = new Set(b.allow);
        if (allowed) list.delete(site); else list.add(site);
        setBlocker({ allow: [...list] });
        if (a) a.view.webContents.reload();
      },
    },
    { type: 'separator' },
    { label: 'Ustawienia prywatności…', click: () => openInternal('settings', '#privacy') },
  ]);
  m.popup({ window: win, x: Math.round(x), y: Math.round(y) });
}

function showTabMenu(id) {
  const t = byId(id); if (!t) return;
  const i = tabs.indexOf(t);
  const wc = t.view.webContents;
  const groupItems = [
    { label: 'Nowa grupa', click: () => F.groupAssign(id, 'new') },
    ...X.groups.map((g) => ({ label: g.name, type: 'radio', checked: t.group === g.id, click: () => F.groupAssign(id, g.id) })),
  ];
  if (t.group) groupItems.push({ type: 'separator' }, { label: 'Usuń z grupy', click: () => F.groupAssign(id, null) });
  Menu.buildFromTemplate([
    { label: 'Nowa karta', click: () => createTab() },
    { type: 'separator' },
    { label: 'Odśwież', click: () => wc.reload() },
    { label: 'Duplikuj kartę', click: () => createTab(wc.getURL(), { private: t.private }) },
    { label: t.pinned ? 'Odepnij kartę' : 'Przypnij kartę', click: () => togglePin(id) },
    { label: wc.audioMuted ? 'Włącz dźwięk' : 'Wycisz kartę', click: () => { wc.setAudioMuted(!wc.audioMuted); push(); } },
    { type: 'separator' },
    { label: 'Dodaj do grupy', enabled: !t.pinned, submenu: groupItems },
    { label: 'Podziel widok z aktywną kartą', enabled: id !== activeId, click: () => { const cur = activeId; activateTab(cur); X.split = { a: cur, b: id }; applyVisibility(); layout(); push(); } },
    { label: 'Dodaj do listy czytelniczej', enabled: isWebURL(wc.getURL()), click: () => F.readingAdd(t) },
    { type: 'separator' },
    { label: 'Zamknij kartę', click: () => closeTab(id) },
    { label: 'Zamknij pozostałe karty', enabled: tabs.length > 1, click: () => tabs.filter((x) => x.id !== id && !x.pinned).forEach((x) => closeTab(x.id)) },
    { label: 'Zamknij karty po prawej', enabled: i < tabs.length - 1, click: () => tabs.slice(i + 1).filter((x) => !x.pinned).forEach((x) => closeTab(x.id)) },
    { label: 'Zamknij duplikaty kart', click: () => F.closeDuplicates() },
    { label: 'Posortuj karty według witryn', click: () => F.sortTabs() },
  ]).popup({ window: win });
}

function showGroupMenu(id) {
  const g = X.groups.find((x) => x.id === id); if (!g) return;
  const NAMES = ['Niebieski', 'Różowy', 'Bursztynowy', 'Zielony', 'Fioletowy', 'Czerwony', 'Turkusowy', 'Pomarańczowy'];
  Menu.buildFromTemplate([
    { label: g.collapsed ? 'Rozwiń grupę' : 'Zwiń grupę', click: () => F.groupCollapse(id) },
    { label: 'Nowa karta w grupie', click: () => { const t = createTab(); if (t) F.groupAssign(t.id, id); } },
    { label: 'Kolor grupy', submenu: Features.GROUP_COLORS.map((c, i) => ({ label: NAMES[i], type: 'radio', checked: g.color === c, click: () => F.groupColor(id, c) })) },
    { type: 'separator' },
    { label: 'Rozgrupuj', click: () => F.groupUngroup(id) },
    { label: 'Zamknij grupę', click: () => F.groupClose(id) },
  ]).popup({ window: win });
}

function showPinnedMenu(id) {
  const p = store.get().pinned.find((x) => x.id === id); if (!p) return;
  Menu.buildFromTemplate([
    { label: 'Otwórz', click: () => openPinned(id) },
    { label: 'Otwórz w nowej karcie', click: () => createTab(p.url) },
    { type: 'separator' },
    { label: 'Usuń z paska bocznego', click: () => applySettings({ pinned: store.get().pinned.filter((x) => x.id !== id) }) },
  ]).popup({ window: win });
}

function openPinned(id) {
  const p = store.get().pinned.find((x) => x.id === id); if (!p) return;
  let origin = '';
  try { origin = new URL(p.url).origin; } catch { return; }
  const existing = tabs.find((t) => { try { return !t.private && new URL(t.view.webContents.getURL()).origin === origin; } catch { return false; } });
  if (existing) activateTab(existing.id); else createTab(p.url);
}

function pinCurrent() {
  const a = active(); if (!a) return;
  const url = a.view.webContents.getURL();
  if (!isWebURL(url)) return;
  const s = store.get();
  const origin = new URL(url).origin;
  if (s.pinned.some((p) => { try { return new URL(p.url).origin === origin; } catch { return false; } })) return;
  if (s.pinned.length >= 12) { notice('Pasek boczny może mieć najwyżej 12 skrótów.'); return; }
  const name = (a.title || hostOf(url).replace(/^www\./, '')).slice(0, 30);
  applySettings({ pinned: [...s.pinned, { id: 'p' + Date.now(), name, url: origin + '/', icon: a.favicon || '' }] });
}

function showPageMenu(t, p) {
  const wc = t.view.webContents;
  const items = [];
  if (p.linkURL) {
    items.push(
      { label: 'Otwórz link w nowej karcie', click: () => isWebURL(p.linkURL) && createTab(p.linkURL, { activate: false, private: t.private }) },
      { label: 'Otwórz link w karcie prywatnej', click: () => isWebURL(p.linkURL) && createTab(p.linkURL, { private: true }) },
      { label: 'Kopiuj adres linku', click: () => clipboard.writeText(p.linkURL) },
      { label: 'Dodaj link do listy czytelniczej', click: () => { if (isWebURL(p.linkURL)) { F.reading.get().unshift({ id: 'r' + Date.now(), url: p.linkURL, title: (p.linkText || p.linkURL).slice(0, 120), favicon: '', added: Date.now(), read: false }); F.reading.touch(); push(); F.toast('Dodano do listy czytelniczej', 'reading'); } } },
      { type: 'separator' },
    );
  }
  if (p.mediaType === 'image' && p.srcURL) {
    items.push(
      { label: 'Otwórz obraz w nowej karcie', click: () => isWebURL(p.srcURL) && createTab(p.srcURL) },
      { label: 'Kopiuj adres obrazu', click: () => clipboard.writeText(p.srcURL) },
      { label: 'Zapisz obraz jako…', click: () => wc.downloadURL(p.srcURL) },
      { type: 'separator' },
    );
  }
  if (p.isEditable) {
    items.push(
      { label: 'Wytnij', role: 'cut', enabled: p.editFlags.canCut },
      { label: 'Kopiuj', role: 'copy', enabled: p.editFlags.canCopy },
      { label: 'Wklej', role: 'paste', enabled: p.editFlags.canPaste },
      { label: 'Zaznacz wszystko', role: 'selectAll' },
    );
  } else if (p.selectionText) {
    const q = p.selectionText.trim();
    items.push(
      { label: 'Kopiuj', role: 'copy' },
      { label: `Szukaj „${q.slice(0, 40)}”`, click: () => createTab(Settings.searchURL(store.get(), q), { private: t.private }) },
    );
  } else {
    items.push(
      { label: 'Wstecz', enabled: canBack(wc), click: () => goBack(wc) },
      { label: 'Dalej', enabled: canForward(wc), click: () => goForward(wc) },
      { label: 'Odśwież', click: () => wc.reload() },
      { label: 'Drukuj…', click: () => wc.print() },
      { label: t.translated ? 'Pokaż oryginał' : 'Przetłumacz stronę', enabled: isWebURL(wc.getURL()), click: () => toggleTranslate(t) },
      { type: 'separator' },
      { label: 'Tryb czytania', enabled: isWebURL(wc.getURL()), click: () => F.toggleReader(t) },
      { label: 'Dodaj do listy czytelniczej', enabled: isWebURL(wc.getURL()), click: () => F.readingAdd(t) },
      { label: 'Ciemna strona', enabled: isWebURL(wc.getURL()), click: () => F.toggleDark(t) },
      { label: 'Zrzut ekranu', submenu: [
        { label: 'Widoczna część → schowek', click: () => F.screenshot('clip', t) },
        { label: 'Widoczna część → plik', click: () => F.screenshot('file', t) },
        { label: 'Cała strona → plik', click: () => F.screenshot('full', t) },
      ] },
    );
  }
  items.push({ type: 'separator' }, { label: 'Zbadaj element', click: () => wc.inspectElement(p.x, p.y) });
  Menu.buildFromTemplate(items).popup({ window: win });
}

function buildAppMenu() {
  const a = () => active();
  const hidden = (label, accelerator, click) => ({ label, accelerator, click, visible: false, acceleratorWorksWhenHidden: true });
  const num = (n) => hidden(`Karta ${n}`, `CmdOrCtrl+${n}`, () => { if (tabs[n - 1]) activateTab(tabs[n - 1].id); });
  const focusUrl = () => { win.webContents.focus(); win.webContents.send('focus-url'); };
  Menu.setApplicationMenu(Menu.buildFromTemplate([{
    label: 'Przeglądarka',
    submenu: [
      hidden('Nowa karta', 'CmdOrCtrl+T', () => createTab()),
      hidden('Nowa karta prywatna', 'CmdOrCtrl+Shift+N', () => createTab(NEWTAB_URL, { private: true })),
      hidden('Zamknij kartę', 'CmdOrCtrl+W', () => activeId && closeTab(activeId)),
      hidden('Zamknij kartę (F4)', 'CmdOrCtrl+F4', () => activeId && closeTab(activeId)),
      hidden('Przywróć kartę', 'CmdOrCtrl+Shift+T', reopenTab),
      hidden('Następna karta', 'Ctrl+Tab', () => cycleTab(1)),
      hidden('Poprzednia karta', 'Ctrl+Shift+Tab', () => cycleTab(-1)),
      hidden('Pasek adresu', 'CmdOrCtrl+L', focusUrl),
      hidden('Pasek adresu (Ctrl+E)', 'CmdOrCtrl+E', focusUrl),
      hidden('Pasek adresu (F6)', 'F6', focusUrl),
      hidden('Pasek adresu (Alt+D)', 'Alt+D', focusUrl),
      hidden('Odśwież', 'CmdOrCtrl+R', () => a() && a().view.webContents.reload()),
      hidden('Odśwież (F5)', 'F5', () => a() && a().view.webContents.reload()),
      hidden('Odśwież bez cache', 'CmdOrCtrl+Shift+R', () => a() && a().view.webContents.reloadIgnoringCache()),
      hidden('Wstecz', 'Alt+Left', () => a() && goBack(a().view.webContents)),
      hidden('Dalej', 'Alt+Right', () => a() && goForward(a().view.webContents)),
      hidden('Strona startowa', 'Alt+Home', () => navigate(store.get().homepage || NEWTAB_URL)),
      hidden('Zakładka', 'CmdOrCtrl+D', toggleBookmark),
      hidden('Znajdź na stronie', 'CmdOrCtrl+F', openFind),
      hidden('Historia', 'CmdOrCtrl+H', () => openInternal('library', '#history')),
      hidden('Pobrane', 'CmdOrCtrl+J', () => openInternal('library', '#downloads')),
      hidden('Ustawienia', 'CmdOrCtrl+,', () => openInternal('settings')),
      hidden('Otwórz plik', 'CmdOrCtrl+O', openFileDialog),
      hidden('Tłumacz', 'CmdOrCtrl+Shift+L', () => active() && toggleTranslate(active())),
      hidden('Pasek zakładek', 'CmdOrCtrl+Shift+B', toggleBmBar),
      hidden('Panel boczny', 'CmdOrCtrl+B', () => applySettings({ sidebar: !store.get().sidebar })),
      hidden('Paleta poleceń', 'CmdOrCtrl+K', () => uiOpen('palette')),
      hidden('Przegląd kart', 'CmdOrCtrl+Shift+\\', () => uiOpen('overview')),
      hidden('Przegląd kart (alt)', 'CmdOrCtrl+Shift+O', () => uiOpen('overview')),
      hidden('Tryb czytania', 'CmdOrCtrl+Alt+R', () => F.toggleReader(a())),
      hidden('Do listy czytelniczej', 'CmdOrCtrl+Shift+D', () => F.readingAdd(a())),
      hidden('Ciemna strona', 'CmdOrCtrl+Alt+D', () => F.toggleDark(a())),
      hidden('Czytaj na głos', 'CmdOrCtrl+Alt+L', () => F.toggleSpeak(a())),
      hidden('Obraz w obrazie', 'CmdOrCtrl+Alt+P', () => F.togglePip(a())),
      hidden('Podziel widok', 'CmdOrCtrl+Alt+S', () => (X.split ? F.unsplit() : F.splitNew())),
      hidden('Zrzut ekranu', 'CmdOrCtrl+Shift+S', () => F.screenshot('file', a())),
      hidden('Zrzut do schowka', 'CmdOrCtrl+Shift+C', () => F.screenshot('clip', a())),
      hidden('Wycisz kartę', 'CmdOrCtrl+Shift+M', () => { const t = a(); if (t) { t.view.webContents.setAudioMuted(!t.view.webContents.audioMuted); push(); } }),
      hidden('Menu strony', 'CmdOrCtrl+Shift+U', () => uiOpen('pagemenu')),
      hidden('Tryb skupienia', 'CmdOrCtrl+Alt+F', () => F.run('focus')),
      hidden('Teraz odtwarzane', 'CmdOrCtrl+Alt+M', () => uiOpen('nowplaying')),
      hidden('Powiększ', 'CmdOrCtrl+Plus', () => zoom(0.5)),
      hidden('Powiększ (=)', 'CmdOrCtrl+=', () => zoom(0.5)),
      hidden('Pomniejsz', 'CmdOrCtrl+-', () => zoom(-0.5)),
      hidden('Zoom 100%', 'CmdOrCtrl+0', () => zoom(0)),
      hidden('Drukuj', 'CmdOrCtrl+P', () => a() && a().view.webContents.print()),
      hidden('Pełny ekran', 'F11', () => win.setFullScreen(!win.isFullScreen())),
      hidden('DevTools', 'F12', () => a() && a().view.webContents.toggleDevTools()),
      hidden('DevTools 2', 'CmdOrCtrl+Shift+I', () => a() && a().view.webContents.toggleDevTools()),
      ...[1, 2, 3, 4, 5, 6, 7, 8].map(num),
      hidden('Ostatnia karta', 'CmdOrCtrl+9', () => tabs.length && activateTab(tabs[tabs.length - 1].id)),
    ],
  }]));
}

// ---------- pobieranie ----------
function uniquePath(dir, name) {
  const ext = path.extname(name);
  const base = path.basename(name, ext);
  let p = path.join(dir, name);
  for (let i = 1; fs.existsSync(p) && i < 1000; i++) p = path.join(dir, `${base} (${i})${ext}`);
  return p;
}

function onDownload(item) {
  const d = {
    id: nextDl++, name: item.getFilename(), path: '', state: 'progressing',
    received: 0, total: item.getTotalBytes(), url: item.getURL(), time: Date.now(),
  };
  downloads.unshift(d);
  if (downloads.length > 100) downloads.length = 100;
  if (!store.get().askDownload) {
    d.path = uniquePath(app.getPath('downloads'), d.name);
    item.setSavePath(d.path);
  }
  item.on('updated', () => {
    d.received = item.getReceivedBytes(); d.total = item.getTotalBytes();
    d.state = item.isPaused() ? 'paused' : 'progressing';
    if (!d.path) d.path = item.getSavePath();
    push();
  });
  item.once('done', (_e, state) => {
    d.state = state; d.received = item.getReceivedBytes();
    d.path = item.getSavePath() || d.path;
    push();
  });
  push();
}

// ---------- sesje ----------
function installSession(ses) {
  const ua = ses.getUserAgent()
    .replace(/\sElectron\/\S+/, '')
    .replace(new RegExp('\\s' + app.getName().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\/\\S+'), '');
  ses.setUserAgent(ua);
  Permissions.install(ses, {
    getSettings: () => store.get(),
    setSettings: (p) => applySettings(p),
    getWindow: () => (win && !win.isDestroyed() ? win : null),
    prompt: askUI,
  });
  Blocker.install(ses, {
    getSettings: () => store.get(),
    topHostFor,
    onBlocked: (id, kind, host) => {
      if (id) blockedByWc.set(id, (blockedByWc.get(id) || 0) + 1);
      if (F && id) F.recordBlocked(id, kind, host);
      store.addBlocked(1);
      push();
    },
  });
  ses.on('will-download', (_e, item) => onDownload(item));
  ses.webRequest.onCompleted({ urls: ['https://api.spotify.com/v1/widevine-license/*'] }, (d) => {
    if (d.statusCode >= 400) spotifyLicenseFailed();
  });
  installScreenShare(ses);
}

// Udostępnianie ekranu / okna (Messenger, Meet, Discord…) razem z dźwiękiem systemu.
function installScreenShare(ses) {
  ses.setDisplayMediaRequestHandler((request, callback) => {
    desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 0, height: 0 }, fetchWindowIcons: false })
      .then((sources) => {
        if (!sources.length) return callback({});
        let done = false;
        const pick = (src) => { if (done) return; done = true; const r = { video: src }; if (process.platform === 'win32') r.audio = 'loopback'; callback(r); };
        const items = sources.slice(0, 20).map((src) => ({
          label: (src.id.startsWith('screen') ? '🖥  ' : '🗔  ') + (src.name || 'Okno').slice(0, 60),
          click: () => pick(src),
        }));
        const menu = Menu.buildFromTemplate([{ label: 'Co udostępnić? (dźwięk komputera zostanie dołączony)', enabled: false }, { type: 'separator' }, ...items]);
        menu.popup({ window: win, callback: () => setTimeout(() => { if (!done) { done = true; callback({}); } }, 150) });
      })
      .catch(() => callback({}));
  });
}

// Spotify odrzuca licencję (HTTP 500), gdy Widevine nie ma podpisu produkcyjnego (EVS) – wtedy utwory „przeskakują”.
let spotifyLicFails = 0;
let spotifyLicWarned = false;
async function spotifyLicenseFailed() {
  spotifyLicFails++;
  if (spotifyLicFails < 3 || spotifyLicWarned) return;
  spotifyLicWarned = true;
  const r = await askUI({
    icon: 'info', text: 'Spotify odrzuca licencję DRM tej przeglądarki',
    detail: 'Ta kopia przeglądarki nie ma podpisu produkcyjnego Widevine (EVS), więc Spotify w przeglądarce odtwarza tylko reklamy. Otwórz utwór w aplikacji Spotify albo zbuduj przeglądarkę z podpisem EVS (opis w README).',
    buttons: [{ id: 'app', label: 'Otwórz w aplikacji Spotify', primary: true }, { id: 'close', label: 'Zamknij' }],
  });
  if (r && r.button === 'app') shell.openExternal('spotify:').catch(() => {});
}

// Spotify i inne serwisy z DRM: sprawdzamy, czy Widevine działa, i pomagamy, gdy nie.
let drmWarned = false;
async function checkDrm(wc) {
  if (drmWarned) return;
  try {
    const ok = await wc.executeJavaScript(`navigator.requestMediaKeySystemAccess('com.widevine.alpha', [{initDataTypes:['cenc'],audioCapabilities:[{contentType:'audio/mp4;codecs="mp4a.40.2"'}]}]).then(()=>true,()=>false)`);
    if (ok) return;
  } catch { return; }
  drmWarned = true;
  const r = await askUI({
    icon: 'info', text: 'Spotify w przeglądarce nie może teraz odtwarzać muzyki',
    detail: 'Moduł DRM (Widevine) nie jest aktywny. Możesz otworzyć utwór w aplikacji Spotify.',
    buttons: [{ id: 'app', label: 'Otwórz w aplikacji Spotify', primary: true }, { id: 'close', label: 'Zamknij' }],
  });
  if (r.button === 'app') shell.openExternal('spotify:').catch(() => {});
}

// ---------- okno ----------
function createWindow() {
  const build = parseInt(String(os.release()).split('.')[2], 10) || 0;
  hasMaterial = process.platform === 'win32' && build >= 22621;
  const s = store.get();
  const rt = resolveTheme(s.theme);
  const dark = DARK_THEMES.includes(rt);
  const glass = GLASS_THEMES.includes(rt);
  nativeTheme.themeSource = s.theme === 'auto' ? 'system' : (dark ? 'dark' : 'light');
  syncChrome(true);

  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 720, minHeight: 440,
    show: false,
    title: 'Float',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: dark ? '#f2f6fc' : '#1b2430', height: toolbarH() },
    ...(hasMaterial ? { backgroundMaterial: 'acrylic' } : {}),
    backgroundColor: hasMaterial && glass ? '#00000000' : THEME_BG[rt],
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false,
    },
  });
  win.hasMaterial = hasMaterial;

  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.on('resize', () => { layout(); if (X.overlayOn) win.webContents.send('overlay:resized'); });
  win.on('maximize', layout);
  win.on('unmaximize', layout);
  win.on('enter-full-screen', layout);
  win.on('leave-full-screen', layout);
  win.on('close', saveSession);
  win.on('closed', () => { win = null; tabs = []; if (promptCur) { promptCur.resolve({ button: 'cancel', checked: false }); promptCur = null; } promptQueue.splice(0).forEach((p) => p.resolve({ button: 'cancel', checked: false })); });

  win.webContents.once('did-finish-load', () => {
    const st = store.get();
    const arg = process.argv.slice(app.isPackaged ? 1 : 2).map(argURL).find(Boolean);
    if (!st.welcomed) createTab(pageURL('welcome'));
    else if (st.startup === 'restore' && st.lastSession.length) {
      const made = st.lastSession.map((u) => createTab(u, { activate: false })).filter(Boolean);
      F.restoreGroups(made);
      activateTab(tabs[0].id);
    } else if (st.startup === 'home' && st.homepage) createTab(st.homepage);
    else createTab(NEWTAB_URL);
    if (arg) createTab(arg);
  });
}

const argURL = (x) => (/^https?:\/\//i.test(x) ? x : localFileURL(x));

function saveSession() {
  if (!store) return;
  const keep = tabs.filter((t) => !t.private && isWebURL(t.view.webContents.getURL()));
  store.setSession(keep.map((t) => t.view.webContents.getURL()));
  if (F) { F.saveGroups(keep); F.reading.flush(); }
  store.flush(); history.flush(); bookmarks.flush();
}

// ---------- IPC: pasek przeglądarki ----------
function trusted(e) { return win && !win.isDestroyed() && e.sender === win.webContents; }
function on(ch, fn) { ipcMain.on(ch, (e, ...a) => { if (trusted(e)) fn(...a); }); }

on('tab:new', () => createTab());
on('tab:close', (id) => closeTab(id));
on('tab:activate', (id) => activateTab(id));
on('tab:menu', (id) => showTabMenu(id));
on('tab:mute', (id) => { const t = byId(id); if (t) { t.view.webContents.setAudioMuted(!t.view.webContents.audioMuted); push(); } });
on('tab:open', (url) => openUrlInTab(url));
on('tab:move', (id, to) => {
  const from = tabs.findIndex((t) => t.id === id);
  if (from < 0 || !Number.isInteger(to)) return;
  const pinnedCount = tabs.filter((t) => t.pinned).length;
  const t = tabs[from];
  const target = t.pinned ? Math.min(to, pinnedCount - 1) : Math.max(to, pinnedCount);
  tabs.splice(from, 1);
  tabs.splice(Math.max(0, Math.min(target, tabs.length)), 0, t);
  push();
});
on('nav:go', (text) => navigate(text));
on('nav:back', () => active() && goBack(active().view.webContents));
on('nav:forward', () => active() && goForward(active().view.webContents));
on('nav:reload', () => active() && active().view.webContents.reload());
on('nav:stop', () => active() && active().view.webContents.stop());
on('nav:home', () => navigate(store.get().homepage || NEWTAB_URL));
on('bookmark:toggle', toggleBookmark);
on('menu:open', (x, y) => showMainMenu(Number(x) || 0, Number(y) || 0));
on('shield:open', (x, y) => showShieldMenu(Number(x) || 0, Number(y) || 0));
on('pinned:open', (id) => openPinned(String(id)));
on('pinned:menu', (id) => showPinnedMenu(String(id)));
on('pinned:add', pinCurrent);
on('settings:open', () => openInternal('settings'));
on('prompt:answer', (id, button, checked) => answerPrompt(id, button, checked));
on('translate:toggle', () => active() && toggleTranslate(active()));
on('bm:open', (url, inNew) => { if (isWebURL(url)) { if (inNew || !active()) createTab(url, { private: !!(active() && active().private) }); else active().view.webContents.loadURL(url).catch(() => {}); } });
on('bm:rename', (url, title) => renameBookmark(url, title));
on('bm:remove', (url) => { bookmarks.set(bookmarks.get().filter((b) => b.url !== String(url))); push(); });
on('bm:menu', (url) => {
  url = String(url);
  if (!isWebURL(url)) return;
  Menu.buildFromTemplate([
    { label: 'Otwórz w nowej karcie', click: () => createTab(url) },
    { label: 'Otwórz w karcie prywatnej', click: () => createTab(url, { private: true }) },
    { label: 'Kopiuj adres', click: () => clipboard.writeText(url) },
    { label: 'Zmień nazwę', click: () => { if (win && !win.isDestroyed()) win.webContents.send('gb:bm-edit', url); } },
    { type: 'separator' },
    { label: 'Usuń zakładkę', click: () => { bookmarks.set(bookmarks.get().filter((b) => b.url !== url)); push(); } },
  ]).popup({ window: win });
});
on('ui:focus-page', () => active() && active().view.webContents.focus());
on('find:query', (text, next) => {
  const a = active(); if (!a) return;
  const wc = a.view.webContents;
  const q = String(text || '').slice(0, 200);
  if (!q) { wc.stopFindInPage('clearSelection'); win.webContents.send('find:result', { active: 0, matches: 0 }); return; }
  wc.findInPage(q, { forward: next !== 'back', findNext: !!next });
});
on('find:close', () => closeFind(true));
on('overlay:open', () => F.openOverlay());
on('overlay:shown', () => F.overlayShown());
on('overlay:close', () => F.closeOverlay());
on('cmd:run', (id, arg) => F.run(String(id), arg));
on('group:assign', (tab, g) => F.groupAssign(Number(tab), g == null ? null : String(g)));
on('group:rename', (id, name) => F.groupRename(String(id), name));
on('group:color', (id, c) => F.groupColor(String(id), String(c)));
on('group:menu', (id) => showGroupMenu(String(id)));
on('group:collapse', (id) => F.groupCollapse(String(id)));
on('group:ungroup', (id) => F.groupUngroup(String(id)));
on('group:close', (id) => F.groupClose(String(id)));
on('reading:open', (id) => F.readingOpen(String(id)));
on('reading:remove', (id) => F.readingRemove(String(id)));
on('reading:toggle', (id) => F.readingToggleRead(String(id)));
on('sidebar:tab', (t) => applySettings({ sidebarTab: String(t) }));
on('zoom:set', (lvl) => F.setZoom(active(), Number(lvl) || 0));
ipcMain.handle('ui:invoke', async (e, name, arg) => {
  if (!trusted(e)) return null;
  switch (name) {
    case 'suggest': return F.suggest(String(arg || ''));
    case 'overview': return F.overviewData();
    case 'privacy': return F.privacyData();
    case 'top': return F.topSites(arg);
    case 'reading': return F.readingList();
    case 'bookmarks': return bookmarks.get().slice(0, 500);
    case 'history': {
      const q = String(arg || '').toLowerCase();
      return history.get().filter((h) => !q || h.url.toLowerCase().includes(q) || (h.title || '').toLowerCase().includes(q)).slice(0, 120);
    }
    default: return null;
  }
});
ipcMain.handle('info', (e) => (trusted(e) ? { material: !!win.hasMaterial, platform: process.platform, version: app.getVersion() } : null));

// ---------- IPC: strony wewnętrzne (float://) ----------
function isInternal(e) {
  const url = e.senderFrame ? e.senderFrame.url : e.sender.getURL();
  return !!internalInfo(url) && tabs.some((t) => t.view.webContents === e.sender);
}

ipcMain.handle('gb:call', async (e, name, arg) => {
  if (!isInternal(e)) return null;
  const sender = tabs.find((t) => t.view.webContents === e.sender);
  switch (name) {
    case 'get': return publicSettings();
    case 'set': applySettings(arg); return publicSettings();
    case 'reset': store.reset(); afterSettings(); return publicSettings();
    case 'finishWelcome':
      applySettings({ ...(arg && typeof arg === 'object' ? arg : {}), welcomed: true });
      if (sender) sender.view.webContents.loadURL(NEWTAB_URL).catch(() => {});
      return publicSettings();
    case 'open': if (sender) { sender.view.webContents.loadURL(toURL(arg)).catch(() => {}); } return true;
    case 'openTab': createTab(toURL(arg)); return true;
    case 'clearData': return clearData(arg || {});
    case 'bookmarks:rename': return renameBookmark(arg && arg.url, arg && arg.title);
    case 'bookmarks:import': return importBookmarksFile();
    case 'bookmarks:import-from': return importBookmarksFrom(String(arg));
    case 'bookmarks:sources': return BROWSER_BOOKMARKS().map(([n]) => n);
    case 'bookmarks:export': return exportBookmarks();
    case 'cookies:list': return listCookies();
    case 'cookies:remove': return removeCookies(arg);
    case 'closed:list': return closedStack.slice(-6).reverse().map((u, i) => ({ i, url: u, host: hostOf(u).replace(/^www\./, '') }));
    case 'closed:open': { const idx = closedStack.length - 1 - Number(arg); if (idx >= 0 && idx < closedStack.length) { const u = closedStack.splice(idx, 1)[0]; createTab(u); } return true; }
    case 'bookmarks:import-ex': return F.importBookmarks(String(arg || 'file'));
    case 'bookmarks:export-ex': return F.exportBookmarks();
    case 'drm:init': return initWidevine();
    case 'drm:diagnose': return refreshDrm();
    case 'drm:setup': return launchDrmSetup();
    case 'uiOpen': if (['palette', 'overview', 'mainmenu'].includes(String(arg))) uiOpen(String(arg)); return true;
    case 'run': if (['new-private', 'history', 'downloads', 'settings'].includes(String(arg))) F.run(String(arg)); return true;
    case 'openUrl': if (/^https:\/\/github\.com\/Hubert3231\/Float(\/|$)/.test(String(arg))) createTab(String(arg)); return true;
    case 'blocker:status': return require('./adengine').status();
    case 'blocker:update': return require('./adengine').load(app.getPath('userData'), null, true);
    case 'update:status': return Updater.get();
    case 'update:check': return Updater.check(true);
    case 'update:download': return Updater.download();
    case 'update:install': return Updater.install();
    case 'wallpaper:pick': return pickWallpaper();
    case 'wallpaper:get': return readWallpaper();
    case 'allowCalls': allowCalls(); return publicSettings();
    case 'history:list': {
      const q = String((arg && arg.q) || '').toLowerCase();
      return history.get()
        .filter((h) => !q || h.url.toLowerCase().includes(q) || (h.title || '').toLowerCase().includes(q))
        .slice(0, 500);
    }
    case 'history:remove': history.set(history.get().filter((h) => h.id !== arg)); return true;
    case 'history:clear': history.set([]); return true;
    case 'history:top': return F.topSites(arg);
    case 'reading:list': return F.readingList();
    case 'reading:open': F.readingOpen(String(arg)); return true;
    case 'privacy:summary': return F.privacyData();
    case 'bookmarks:list': return bookmarks.get();
    case 'bookmarks:remove': bookmarks.set(bookmarks.get().filter((b) => b.url !== arg)); push(); return true;
    case 'downloads:list': return downloads;
    case 'downloads:open': { const d = downloads.find((x) => x.id === arg); if (d && d.path && d.state === 'completed') shell.openPath(d.path); return true; }
    case 'downloads:show': { const d = downloads.find((x) => x.id === arg); if (d && d.path) shell.showItemInFolder(d.path); return true; }
    case 'downloads:clear': downloads.splice(0, downloads.length); push(); return true;
    default: return null;
  }
});

// Przeniesienie danych ze starych nazw („Aurelune”, „Glass Browser”) (jednorazowo, bez nadpisywania).
function migrateOldData() {
  try {
    const dir = app.getPath('userData');
    if (fs.existsSync(path.join(dir, 'settings.json'))) return;
    const old = ['Aurelune', 'Glass Browser'].map((n) => path.join(app.getPath('appData'), n)).find((d) => d !== dir && fs.existsSync(d));
    if (!old) return;
    fs.mkdirSync(dir, { recursive: true });
    for (const f of fs.readdirSync(old)) {
      if (/^(settings|history|bookmarks|reading|session-groups)\.json$|^wallpaper\./.test(f)) fs.copyFileSync(path.join(old, f), path.join(dir, f));
    }
  } catch { /* ignoruj */ }
}

// ---------- aktualizacje z GitHuba ----------
let notifiedVersion = '';
async function autoCheckUpdate() {
  if (!store.get().autoUpdate) return;
  const u = await Updater.check(false);
  if (u.state === 'available' && u.version !== notifiedVersion) {
    notifiedVersion = u.version;
    const r = await askUI({ icon: 'info', text: `Dostępna aktualizacja: Float ${u.version}`, detail: `Masz wersję ${u.current}. Pobranie trwa chwilę, a instalacja nie usuwa Twoich danych.`, buttons: [{ id: 'later', label: 'Później' }, { id: 'go', label: 'Pobierz i zainstaluj', primary: true }] });
    if (r.button === 'go') downloadAndInstallUpdate();
  }
}
async function downloadAndInstallUpdate() {
  let u = Updater.get();
  if (u.state !== 'ready') u = await Updater.download();
  if (u.state === 'ready') {
    const r = await askUI({ icon: 'info', text: `Float ${u.version} jest gotowy do instalacji`, detail: u.portable ? 'To wersja przenośna — pokażę pobrany plik, podmień nim obecny.' : 'Przeglądarka zamknie się, zainstaluje aktualizację i uruchomi ponownie.', buttons: [{ id: 'later', label: 'Później' }, { id: 'go', label: u.portable ? 'Pokaż plik' : 'Zainstaluj teraz', primary: true }] });
    if (r.button === 'go') Updater.install();
  } else if (u.state === 'error') notice('Nie udało się pobrać aktualizacji', u.error);
}
async function manualUpdateCheck() {
  const u = await Updater.check(true);
  if (u.state === 'available') downloadAndInstallUpdate();
  else if (u.state === 'ready') downloadAndInstallUpdate();
  else if (u.state === 'error') F.toast('Nie udało się sprawdzić aktualizacji', 'info');
  else F.toast('Masz najnowszą wersję Float ' + u.current, 'check');
}
function scheduleUpdates() {
  setTimeout(() => autoCheckUpdate().catch(() => {}), 10000);
  setInterval(() => autoCheckUpdate().catch(() => {}), 6 * 3600 * 1000);
}

// ---------- start ----------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId('com.hubert3231.float');
  app.on('second-instance', (_e, argv) => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    const u = argv.slice(1).map(argURL).find(Boolean);
    if (u) createTab(u);
  });
  // Widevine (DRM) – potrzebny np. dla Spotify. Działa tylko w Electronie castlabs.
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
  app.commandLine.appendSwitch('enable-features', 'HardwareMediaKeyHandling,MediaSessionService'); // klawisze multimedialne sterują Spotify/YouTube
  app.whenReady().then(async () => {
    try {
      if (electronComponents && electronComponents.whenReady) {
        if (typeof electronComponents.start === 'function') { try { electronComponents.start(); } catch { /* starsze wersje */ } }
        await Promise.race([electronComponents.whenReady(), new Promise((r) => setTimeout(r, 25000))]);
      }
    } catch { /* bez DRM przeglądarka nadal działa */ }
    migrateOldData();
    store = Settings.createStore(app.getPath('userData'));
    history = jsonFile('history.json', []);
    bookmarks = jsonFile('bookmarks.json', []);
    F = Features.init({
      X, jsonFile, hostOf, isWebURL, tabUrl, pageBounds, visibleTabs, applyVisibility, layout, push,
      getWin: () => win, active, byId, tabs: () => tabs, activeId: () => activeId, setActiveId: (id) => { activeId = id; },
      isFindOpen: () => findOpen, openFind, openInternal, openUrl: (u) => createTab(u), createTab, newtabUrl: () => NEWTAB_URL,
      activateTab, closeTab, togglePin, reopenTab, toggleBmBar, toggleTranslate, toggleBookmark, clearData,
      store: () => store.get(), applySettings, bookmarks: () => bookmarks, history: () => history, searchName: () => Settings.searchName(store.get()),
      isAllowed: Blocker.isAllowed,
      updateCheck: manualUpdateCheck,
    });
    nativeTheme.on('updated', () => { if (store.get().theme === 'auto') afterSettings(); });
    installSession(session.defaultSession);
    installSession(session.fromPartition(PRIVATE_PARTITION));
    require('./adengine').load(app.getPath('userData'), { getSettings: () => store.get(), isAllowed: Blocker.isAllowed, sessions: [session.defaultSession, session.fromPartition(PRIVATE_PARTITION)] });
    Updater.onChange(() => { push(); broadcastSettings(); });
    setTimeout(() => refreshDrm().then(() => { push(); broadcastSettings(); }).catch(() => {}), 5000);
    scheduleUpdates();
    buildAppMenu();
    createWindow();
    setInterval(sleepTabs, 60000);
  });
  app.on('before-quit', () => { if (store) { store.flush(); history.flush(); bookmarks.flush(); } });
  app.on('window-all-closed', () => app.quit());
}
