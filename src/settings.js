'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULT_KEYWORDS = [
  { k: 'yt', n: 'YouTube', u: 'https://www.youtube.com/results?search_query=%s' },
  { k: 'sp', n: 'Spotify', u: 'https://open.spotify.com/search/%s' },
  { k: 'w', n: 'Wikipedia', u: 'https://pl.wikipedia.org/w/index.php?search=%s' },
  { k: 'gh', n: 'GitHub', u: 'https://github.com/search?q=%s' },
  { k: 'maps', n: 'Mapy Google', u: 'https://www.google.com/maps/search/%s' },
  { k: 'tr', n: 'Tłumacz Google', u: 'https://translate.google.com/?sl=auto&tl=pl&text=%s' },
  { k: 'al', n: 'Allegro', u: 'https://allegro.pl/listing?string=%s' },
  { k: 'mdn', n: 'MDN Web Docs', u: 'https://developer.mozilla.org/pl/search?q=%s' },
];
const THEMES = ['auto', 'float', 'float-night', 'crystal', 'glass-light', 'glass-dark', 'frosted', 'black', 'white', 'dusk', 'ocean', 'forest', 'sakura', 'nord', 'mocha'];
const PERM_KINDS = ['geolocation', 'camera', 'microphone', 'notifications'];
const WALLPAPERS = ['default', 'aurora', 'ocean', 'sunset', 'forest', 'candy', 'graphite', 'paper', 'custom'];
const LANGS = { pl: 'polski', en: 'angielski', de: 'niemiecki', fr: 'francuski', es: 'hiszpański', it: 'włoski', uk: 'ukraiński', cs: 'czeski', ru: 'rosyjski' };
const PERM_VALUES = ['ask', 'allow', 'block'];

const ENGINES = {
  duckduckgo: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s' },
  google: { name: 'Google', url: 'https://www.google.com/search?q=%s' },
  bing: { name: 'Bing', url: 'https://www.bing.com/search?q=%s' },
  brave: { name: 'Brave Search', url: 'https://search.brave.com/search?q=%s' },
  ecosia: { name: 'Ecosia', url: 'https://www.ecosia.org/search?q=%s' },
  startpage: { name: 'Startpage', url: 'https://www.startpage.com/do/search?q=%s' },
};

const DEFAULTS = () => ({
  welcomed: false,
  uiVersion: 4,
  roundedPage: false,
  theme: 'auto',
  accent: '#5a67f2',
  fx: 'full',
  search: 'duckduckgo',
  customSearch: '',
  sidebar: false,
  sidebarTab: 'tabs',
  pinned: [],
  home: { clock: true, seconds: false, hour12: false, clockSize: 'm', date: true, greeting: true, name: '', search: true, tiles: true, tilesMode: 'mixed', tilesMax: 12, stat: true, links: true, dim: 0, privacyCard: true, readingCard: true, frequent: true },
  tabBar: 'auto',
  urlDisplay: 'host',
  suggestOnline: true,
  httpsOnly: false,
  autoUpdate: true,
  autoPause: true,
  focusMode: false,
  keywords: DEFAULT_KEYWORDS,
  darkSites: [],
  zoomSites: {},
  reader: { font: 'serif', size: 19, theme: 'auto' },
  tabStyle: 'round',
  density: 'normal',
  corner: 'soft',
  tabWidth: 'normal',
  sidebarSide: 'left',
  blurAmount: 24,
  bookmarksBar: 'newtab',
  wallpaper: 'default',
  translateTo: 'pl',
  memorySaver: true,
  sleepMinutes: 10,
  startup: 'newtab',
  homepage: '',
  askDownload: false,
  blocker: { enabled: true, ads: true, trackers: true, stripParams: true, gpc: true, engine: true, annoyances: false, cosmetic: true, allow: [] },
  perms: { geolocation: 'ask', camera: 'ask', microphone: 'ask', notifications: 'ask' },
  sitePerms: {},
  stats: { blocked: 0, daily: {} },
  lastSession: [],
});

const isStr = (v, max = 2000) => typeof v === 'string' && v.length <= max;
const isBool = (v) => typeof v === 'boolean';
const isHttp = (v) => { try { const u = new URL(v); return u.protocol === 'http:' || u.protocol === 'https:'; } catch { return false; } };
const isHost = (v) => isStr(v, 120) && /^[a-z0-9.-]+$/i.test(v) && v.includes('.');

function searchURL(settings, query) {
  let tpl = ENGINES.duckduckgo.url;
  if (settings.search === 'custom' && /^https?:\/\/.+%s/.test(settings.customSearch)) tpl = settings.customSearch;
  else if (ENGINES[settings.search]) tpl = ENGINES[settings.search].url;
  return tpl.replace('%s', encodeURIComponent(query));
}

function searchName(settings) {
  if (settings.search === 'custom') return 'własnej wyszukiwarki';
  return (ENGINES[settings.search] || ENGINES.duckduckgo).name;
}

// Waliduje fragment ustawień i zwraca tylko dozwolone, poprawne pola.
function sanitize(patch, current) {
  const out = {};
  if (!patch || typeof patch !== 'object') return out;
  const p = patch;
  if (isBool(p.welcomed)) out.welcomed = p.welcomed;
  const OLD_THEME = { aurelune: 'float', 'aurelune-night': 'float-night' };
  const themeIn = OLD_THEME[p.theme] || p.theme;
  if (THEMES.includes(themeIn)) out.theme = themeIn;
  if (isStr(p.accent, 7) && /^#[0-9a-f]{6}$/i.test(p.accent)) out.accent = p.accent.toLowerCase();
  if (p.fx === 'full' || p.fx === 'low') out.fx = p.fx;
  if (p.search === 'custom' || ENGINES[p.search]) out.search = p.search;
  if (isStr(p.customSearch, 500) && (p.customSearch === '' || /^https?:\/\/.+%s/.test(p.customSearch))) out.customSearch = p.customSearch;
  if (isBool(p.sidebar)) out.sidebar = p.sidebar;
  if (['newtab', 'restore', 'home'].includes(p.startup)) out.startup = p.startup;
  if (isStr(p.homepage, 500) && (p.homepage === '' || isHttp(p.homepage))) out.homepage = p.homepage;
  if (p.home && typeof p.home === 'object') {
    const h = {};
    for (const k of ['clock', 'seconds', 'hour12', 'date', 'greeting', 'search', 'tiles', 'stat', 'links', 'privacyCard', 'readingCard', 'frequent']) if (isBool(p.home[k])) h[k] = p.home[k];
    if (['s', 'm', 'l'].includes(p.home.clockSize)) h.clockSize = p.home.clockSize;
    if (['mixed', 'pinned', 'bookmarks'].includes(p.home.tilesMode)) h.tilesMode = p.home.tilesMode;
    if ([6, 8, 12, 16].includes(p.home.tilesMax)) h.tilesMax = p.home.tilesMax;
    if (isStr(p.home.name, 30)) h.name = p.home.name.trim();
    if (Number.isInteger(p.home.dim) && p.home.dim >= 0 && p.home.dim <= 70) h.dim = p.home.dim;
    out.home = { ...current.home, ...h };
  }
  if (isBool(p.roundedPage)) out.roundedPage = p.roundedPage;
  if (p.tabBar === 'auto' || p.tabBar === 'always') out.tabBar = p.tabBar;
  if (p.urlDisplay === 'host' || p.urlDisplay === 'full') out.urlDisplay = p.urlDisplay;
  if (['tabs', 'bookmarks', 'reading', 'history'].includes(p.sidebarTab)) out.sidebarTab = p.sidebarTab;
  if (isBool(p.suggestOnline)) out.suggestOnline = p.suggestOnline;
  if (isBool(p.httpsOnly)) out.httpsOnly = p.httpsOnly;
  if (isBool(p.autoUpdate)) out.autoUpdate = p.autoUpdate;
  if (isBool(p.autoPause)) out.autoPause = p.autoPause;
  if (isBool(p.focusMode)) out.focusMode = p.focusMode;
  if (Array.isArray(p.keywords)) {
    const seen = new Set(); const kws = [];
    for (const x of p.keywords.slice(0, 60)) {
      if (!x || typeof x.k !== 'string' || typeof x.u !== 'string') continue;
      const k = x.k.trim().toLowerCase();
      if (!/^[a-z0-9]{1,10}$/.test(k) || seen.has(k) || x.u.length > 300 || !x.u.startsWith('https://') || !x.u.includes('%s')) continue;
      try { new URL(x.u.replace('%s', 'x')); } catch { continue; }
      seen.add(k); kws.push({ k, n: String(x.n || k).slice(0, 40), u: x.u });
    }
    out.keywords = kws;
  }
  if (Array.isArray(p.darkSites)) out.darkSites = [...new Set(p.darkSites.filter(isHost).map((x) => x.toLowerCase()))].slice(0, 500);
  if (p.zoomSites && typeof p.zoomSites === 'object' && !Array.isArray(p.zoomSites)) {
    const z = {};
    for (const [host, lvl] of Object.entries(p.zoomSites).slice(0, 400)) {
      if (isHost(host) && Number.isFinite(lvl) && lvl >= -4 && lvl <= 5 && lvl !== 0) z[host.toLowerCase()] = Math.round(lvl * 2) / 2;
    }
    out.zoomSites = z;
  }
  if (p.reader && typeof p.reader === 'object') {
    const r = {};
    if (p.reader.font === 'serif' || p.reader.font === 'sans') r.font = p.reader.font;
    if (Number.isInteger(p.reader.size) && p.reader.size >= 14 && p.reader.size <= 32) r.size = p.reader.size;
    if (['auto', 'light', 'sepia', 'dark'].includes(p.reader.theme)) r.theme = p.reader.theme;
    out.reader = { ...current.reader, ...r };
  }
  if (p.tabStyle === 'round' || p.tabStyle === 'square') out.tabStyle = p.tabStyle;
  if (['compact', 'normal', 'comfy'].includes(p.density)) out.density = p.density;
  if (['round', 'soft', 'sharp'].includes(p.corner)) out.corner = p.corner;
  if (['narrow', 'normal', 'wide'].includes(p.tabWidth)) out.tabWidth = p.tabWidth;
  if (p.sidebarSide === 'left' || p.sidebarSide === 'right') out.sidebarSide = p.sidebarSide;
  if (Number.isInteger(p.blurAmount) && p.blurAmount >= 0 && p.blurAmount <= 60) out.blurAmount = p.blurAmount;
  if (['always', 'newtab', 'never'].includes(p.bookmarksBar)) out.bookmarksBar = p.bookmarksBar;
  if (WALLPAPERS.includes(p.wallpaper)) out.wallpaper = p.wallpaper;
  if (LANGS[p.translateTo]) out.translateTo = p.translateTo;
  if (isBool(p.memorySaver)) out.memorySaver = p.memorySaver;
  if ([2, 5, 10, 20, 30, 60].includes(p.sleepMinutes)) out.sleepMinutes = p.sleepMinutes;
  if (isBool(p.askDownload)) out.askDownload = p.askDownload;

  if (Array.isArray(p.pinned)) {
    out.pinned = p.pinned.slice(0, 12)
      .filter((x) => x && isStr(x.id, 40) && isStr(x.name, 40) && isHttp(x.url))
      .map((x) => ({
        id: x.id, name: x.name.trim() || x.url, url: x.url,
        icon: isStr(x.icon, 500) && /^https?:\/\//.test(x.icon) ? x.icon : '',
      }));
  }

  if (p.blocker && typeof p.blocker === 'object') {
    const b = {};
    for (const k of ['enabled', 'ads', 'trackers', 'stripParams', 'gpc', 'engine', 'annoyances', 'cosmetic']) if (isBool(p.blocker[k])) b[k] = p.blocker[k];
    if (Array.isArray(p.blocker.allow)) {
      b.allow = [...new Set(p.blocker.allow.filter(isHost).map((h) => h.toLowerCase()))].slice(0, 500);
    }
    out.blocker = { ...current.blocker, ...b };
  }

  if (p.perms && typeof p.perms === 'object') {
    const perms = { ...current.perms };
    for (const k of PERM_KINDS) if (PERM_VALUES.includes(p.perms[k])) perms[k] = p.perms[k];
    out.perms = perms;
  }

  if (p.sitePerms && typeof p.sitePerms === 'object' && !Array.isArray(p.sitePerms)) {
    const sp = {};
    for (const [origin, val] of Object.entries(p.sitePerms).slice(0, 500)) {
      if (!isStr(origin, 200) || !isHttp(origin) || !val || typeof val !== 'object') continue;
      const entry = {};
      for (const k of PERM_KINDS) if (val[k] === 'allow' || val[k] === 'block') entry[k] = val[k];
      if (Object.keys(entry).length) sp[new URL(origin).origin] = entry;
    }
    out.sitePerms = sp;
  }
  return out;
}

function createStore(dir) {
  const file = path.join(dir, 'settings.json');
  let data = DEFAULTS();
  let timer = null;
  let migrated = false;

  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const clean = sanitize(raw, data);
    data = { ...data, ...clean };
    const ver = raw && Number.isInteger(raw.uiVersion) ? raw.uiVersion : 0;
    if (ver < 2) { // 1.0.7: brak domyślnych skrótów w pasku bocznym
      data.pinned = (data.pinned || []).filter((x) => !['messenger', 'whatsapp', 'discord', 'youtube'].includes(x.id));
    }
    if (ver < 4) { // 2.1: nazwa Float — stare identyfikatory motywów Aurelune
      if (data.theme === 'aurelune') data.theme = 'float';
      if (data.theme === 'aurelune-night') data.theme = 'float-night';
      migrated = true;
    }
    if (ver < 3) { // 2.0: nowy wygląd (Float) — jednorazowo wymuszamy nowe domyślne ustawienia wyglądu
      data.theme = 'auto'; data.roundedPage = false; data.accent = '#5a67f2'; data.sidebar = false; data.tabBar = 'auto';
      data.tabStyle = 'round'; data.corner = 'soft'; data.density = 'normal'; data.tabWidth = 'normal'; data.bookmarksBar = 'newtab'; migrated = true;
    }
    if (raw && Array.isArray(raw.lastSession)) data.lastSession = raw.lastSession.filter((u) => isHttp(u)).slice(0, 40);
    if (raw && raw.stats && Number.isFinite(raw.stats.blocked)) {
      const daily = {};
      if (raw.stats.daily && typeof raw.stats.daily === 'object') {
        for (const [d, n] of Object.entries(raw.stats.daily)) if (/^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(n) && n > 0) daily[d] = Math.floor(n);
      }
      data.stats = { blocked: Math.max(0, Math.floor(raw.stats.blocked)), daily };
    }
  } catch { /* pierwszy start */ }

  function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    try {
      fs.mkdirSync(dir, { recursive: true });
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
      fs.renameSync(tmp, file);
    } catch { /* ignoruj */ }
  }
  function schedule() { if (!timer) timer = setTimeout(flush, 400); }
  if (migrated) schedule();

  return {
    get: () => data,
    set(patch) { Object.assign(data, sanitize(patch, data)); schedule(); return data; },
    reset() {
      const keep = { stats: data.stats, lastSession: data.lastSession };
      data = { ...DEFAULTS(), ...keep, welcomed: true };
      schedule();
      return data;
    },
    setSession(urls) { data.lastSession = urls.filter((u) => isHttp(u)).slice(0, 40); schedule(); },
    addBlocked(n) {
      data.stats.blocked += n;
      const d = new Date().toISOString().slice(0, 10);
      const daily = data.stats.daily || (data.stats.daily = {});
      daily[d] = (daily[d] || 0) + n;
      const keys = Object.keys(daily).sort();
      while (keys.length > 14) delete daily[keys.shift()];
      schedule();
    },
    flush,
  };
}

module.exports = { DEFAULT_KEYWORDS, WALLPAPERS, LANGS, THEMES, PERM_KINDS, ENGINES, DEFAULTS, sanitize, createStore, searchURL, searchName };
