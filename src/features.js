'use strict';
// Float — funkcje dodatkowe procesu głównego: nakładka z migawką, miniatury kart, lista czytelnicza,
// tryb czytania, ciemne strony, zrzuty ekranu, PDF, obraz w obrazie, czytanie na głos, grupy kart,
// podział widoku, podpowiedzi, raport prywatności i paleta poleceń.
const { app, clipboard, dialog, nativeImage, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const Inject = require('./inject');
const Suggest = require('./suggest');

const GROUP_COLORS = ['#3b82f6', '#ec4899', '#f59e0b', '#10b981', '#8b5cf6', '#ef4444', '#14b8a6', '#f97316'];
const GROUP_NAMES = ['Praca', 'Dom', 'Zakupy', 'Nauka', 'Podróże', 'Rozrywka', 'Projekt', 'Czytanie'];

function init(ctx) {
  const X = ctx.X; // współdzielony stan: { split, groups, overlayOn }
  const win = () => ctx.getWin();
  const send = (ch, ...a) => { const w = win(); if (w && !w.isDestroyed()) w.webContents.send(ch, ...a); };
  const toast = (text, icon) => send('toast', { text, icon: icon || '' });
  const active = () => ctx.active();
  const siteKey = (url) => ctx.hostOf(url).replace(/^www\./, '');
  const reading = ctx.jsonFile('reading.json', []);
  const sessionGroups = ctx.jsonFile('session-groups.json', []);
  const blockedHosts = new Map(); // wcId -> Map(host -> {n, kind})
  let gid = 0;

  // ---------- miniatury kart ----------
  async function captureThumb(t) {
    try {
      if (!t || t.asleep || !t.view || t.view.webContents.isDestroyed()) return;
      const img = await t.view.webContents.capturePage();
      if (!img || img.isEmpty()) return;
      const small = img.resize({ width: 360, quality: 'good' });
      t.thumb = 'data:image/jpeg;base64,' + small.toJPEG(64).toString('base64');
    } catch { /* ignoruj */ }
  }
  setInterval(() => { const a = active(); if (a && !X.overlayOn && !a.loading) captureThumb(a); }, 8000);

  // ---------- nakładka (migawka strony + interfejs w oknie przeglądarki) ----------
  let overlaySeq = 0;
  async function openOverlay() {
    if (!win() || X.overlayOn) return;
    X.overlayOn = true;
    const seq = ++overlaySeq;
    const shots = [];
    const b = ctx.pageBounds();
    for (const t of ctx.visibleTabs()) {
      try {
        const img = await t.view.webContents.capturePage();
        if (seq !== overlaySeq || !X.overlayOn) return;
        const tb = t.view.getBounds();
        const sized = img.getSize().width > tb.width * 1.5 ? img.resize({ width: Math.round(tb.width * 1.5) }) : img;
        shots.push({ url: 'data:image/jpeg;base64,' + sized.toJPEG(82).toString('base64'), x: tb.x, y: tb.y, w: tb.width, h: tb.height });
        if (t.id === ctx.activeId()) t.thumb = 'data:image/jpeg;base64,' + img.resize({ width: 360, quality: 'good' }).toJPEG(62).toString('base64');
      } catch { /* ignoruj */ }
    }
    if (seq !== overlaySeq || !X.overlayOn) return;
    send('overlay:snap', { shots, bounds: b });
  }
  function overlayShown() { if (X.overlayOn) ctx.applyVisibility(); }
  function closeOverlay() {
    if (!X.overlayOn) return;
    X.overlayOn = false; overlaySeq++;
    ctx.applyVisibility();
    const a = active(); if (a && !ctx.isFindOpen()) { /* fokus wraca do strony po zamknięciu nakładki */ a.view.webContents.focus(); }
  }

  // ---------- lista czytelnicza ----------
  function readingAdd(t) {
    t = t || active();
    if (!t) return;
    const url = t.view.webContents.getURL();
    if (!ctx.isWebURL(url)) { toast('Tej strony nie można dodać do listy', 'info'); return; }
    const list = reading.get();
    const exist = list.find((r) => r.url === url);
    if (exist) { reading.set(list.filter((r) => r !== exist)); toast('Usunięto z listy czytelniczej', 'reading'); ctx.push(); return; }
    list.unshift({ id: 'r' + Date.now(), url, title: t.title || url, favicon: t.favicon || '', added: Date.now(), read: false });
    if (list.length > 300) list.length = 300;
    reading.touch();
    toast('Dodano do listy czytelniczej', 'reading');
    ctx.push();
  }
  const readingList = () => reading.get().map((r) => ({ id: r.id, url: r.url, title: r.title, favicon: r.favicon, added: r.added, read: !!r.read }));
  function readingOpen(id) {
    const r = reading.get().find((x) => x.id === id); if (!r) return;
    r.read = true; reading.touch(); ctx.openUrl(r.url); ctx.push();
  }
  function readingRemove(id) { reading.set(reading.get().filter((r) => r.id !== id)); ctx.push(); }
  function readingToggleRead(id) { const r = reading.get().find((x) => x.id === id); if (r) { r.read = !r.read; reading.touch(); ctx.push(); } }

  // ---------- zoom na witrynę ----------
  const zoomPct = (lvl) => Math.round(Math.pow(1.2, lvl) * 100);
  function applyZoom(t) {
    try {
      const wc = t.view.webContents;
      const url = wc.getURL();
      if (!ctx.isWebURL(url)) return;
      const lvl = ctx.store().zoomSites[siteKey(url)] || 0;
      if (wc.getZoomLevel() !== lvl) wc.setZoomLevel(lvl);
    } catch { /* ignoruj */ }
  }
  function setZoom(t, lvl) {
    t = t || active(); if (!t) return;
    lvl = Math.max(-4, Math.min(5, Math.round(lvl * 2) / 2));
    const wc = t.view.webContents;
    wc.setZoomLevel(lvl);
    const url = wc.getURL();
    if (ctx.isWebURL(url)) {
      const zs = { ...ctx.store().zoomSites };
      if (lvl === 0) delete zs[siteKey(url)]; else zs[siteKey(url)] = lvl;
      ctx.applySettings({ zoomSites: zs });
    }
    ctx.push();
  }

  // ---------- ciemna strona ----------
  async function applyDark(t) {
    try {
      const wc = t.view.webContents;
      const url = wc.getURL();
      const want = ctx.isWebURL(url) && ctx.store().darkSites.includes(siteKey(url));
      if (t.darkKey) { try { await wc.removeInsertedCSS(t.darkKey); } catch { /* ignoruj */ } t.darkKey = null; }
      if (want) t.darkKey = await wc.insertCSS(Inject.DARK_CSS);
      t.dark = !!want;
    } catch { /* ignoruj */ }
  }
  function toggleDark(t) {
    t = t || active(); if (!t) return;
    const url = t.view.webContents.getURL();
    if (!ctx.isWebURL(url)) { toast('Ciemny tryb działa tylko na stronach internetowych', 'info'); return; }
    const key = siteKey(url);
    const list = new Set(ctx.store().darkSites);
    if (list.has(key)) list.delete(key); else list.add(key);
    ctx.applySettings({ darkSites: [...list] });
    applyDark(t).then(() => { toast(t.dark ? 'Ciemna strona włączona dla ' + key : 'Ciemna strona wyłączona', 'moon'); ctx.push(); });
  }

  // ---------- tryb czytania, czytanie na głos, obraz w obrazie ----------
  async function toggleReader(t) {
    t = t || active(); if (!t) return;
    const wc = t.view.webContents;
    if (!ctx.isWebURL(wc.getURL())) { toast('Tryb czytania działa na stronach z artykułami', 'info'); return; }
    try {
      const r = await wc.executeJavaScript(Inject.readerScript(ctx.store().reader), true);
      if (r === 'fail') toast('Nie znaleziono tu artykułu do wyświetlenia', 'info');
    } catch { toast('Nie udało się włączyć trybu czytania', 'info'); }
  }
  async function toggleSpeak(t) {
    t = t || active(); if (!t) return;
    try {
      const r = await t.view.webContents.executeJavaScript(Inject.speakScript(), true);
      if (r === 'none') toast('Brak tekstu do przeczytania', 'info');
      else if (r === 'on') toast('Czytam na głos… (ponownie, aby zatrzymać)', 'speak');
    } catch { toast('Czytanie na głos jest niedostępne na tej stronie', 'info'); }
  }
  async function togglePip(t) {
    t = t || active(); if (!t) return;
    try {
      const r = await t.view.webContents.executeJavaScript(Inject.pipScript(), true);
      if (r === 'none') toast('Nie znaleziono wideo na tej stronie', 'info');
    } catch { toast('Obraz w obrazie jest niedostępny', 'info'); }
  }

  // ---------- zrzuty ekranu i PDF ----------
  async function fullPage(wc) {
    const [w, h] = await wc.executeJavaScript(Inject.PAGE_SIZE);
    const H = Math.min(h, 16000);
    wc.debugger.attach('1.3');
    try {
      const r = await wc.debugger.sendCommand('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.max(1, w), height: Math.max(1, H), scale: 1 } });
      return nativeImage.createFromBuffer(Buffer.from(r.data, 'base64'));
    } finally { try { wc.debugger.detach(); } catch { /* ignoruj */ } }
  }
  async function screenshot(mode, t) {
    t = t || active(); if (!t) return;
    const wc = t.view.webContents;
    try {
      let img;
      if (mode === 'full') { try { img = await fullPage(wc); } catch { img = await wc.capturePage(); } } else img = await wc.capturePage();
      if (!img || img.isEmpty()) throw new Error('empty');
      if (mode === 'clip') { clipboard.writeImage(img); toast('Zrzut skopiowany do schowka', 'camera'); return; }
      const dir = path.join(app.getPath('pictures'), 'Float');
      fs.mkdirSync(dir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
      const file = path.join(dir, `Zrzut ${siteKey(wc.getURL()) || 'strona'} ${stamp}.png`);
      fs.writeFileSync(file, img.toPNG());
      toast('Zapisano zrzut w Obrazy › Float', 'camera');
      lastShot = file;
    } catch { toast('Nie udało się wykonać zrzutu ekranu', 'info'); }
  }
  let lastShot = '';
  async function savePDF(t) {
    t = t || active(); if (!t) return;
    const wc = t.view.webContents;
    const r = await dialog.showSaveDialog(win(), { title: 'Zapisz jako PDF', defaultPath: (t.title || 'strona').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) + '.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (r.canceled || !r.filePath) return;
    try { fs.writeFileSync(r.filePath, await wc.printToPDF({ printBackground: true })); toast('Zapisano PDF', 'file'); } catch { toast('Nie udało się zapisać PDF', 'info'); }
  }

  // ---------- grupy kart ----------
  function newGroup() {
    const used = new Set(X.groups.map((g) => g.name));
    const name = GROUP_NAMES.find((n) => !used.has(n)) || ('Grupa ' + (X.groups.length + 1));
    const g = { id: 'g' + (++gid) + Date.now().toString(36), name, color: GROUP_COLORS[X.groups.length % GROUP_COLORS.length], collapsed: false };
    X.groups.push(g);
    return g;
  }
  function cleanupGroups() {
    const used = new Set(ctx.tabs().map((t) => t.group).filter(Boolean));
    X.groups = X.groups.filter((g) => used.has(g.id));
  }
  function groupAssign(tabId, gId) {
    const t = ctx.byId(tabId); if (!t) return;
    if (gId === 'new') gId = newGroup().id;
    if (gId && !X.groups.some((g) => g.id === gId)) return;
    t.group = gId || null;
    if (t.group) {
      t.pinned = false;
      const tabs = ctx.tabs();
      tabs.splice(tabs.indexOf(t), 1);
      let li = -1;
      tabs.forEach((x, i) => { if (x.group === t.group) li = i; });
      if (li < 0) tabs.push(t); else tabs.splice(li + 1, 0, t);
      const g = X.groups.find((x) => x.id === t.group);
      if (g) g.collapsed = false;
    }
    cleanupGroups();
    ctx.push();
  }
  const groupOf = (id) => X.groups.find((g) => g.id === id);
  function groupRename(id, name) { const g = groupOf(id); name = String(name || '').trim().slice(0, 28); if (g && name) { g.name = name; ctx.push(); } }
  function groupColor(id, color) { const g = groupOf(id); if (g && GROUP_COLORS.includes(color)) { g.color = color; ctx.push(); } }
  function groupCollapse(id) {
    const g = groupOf(id); if (!g) return;
    g.collapsed = !g.collapsed;
    const a = active();
    if (g.collapsed && a && a.group === id) { const other = ctx.tabs().find((t) => t.group !== id); if (other) ctx.activateTab(other.id); else g.collapsed = false; }
    ctx.push();
  }
  function groupUngroup(id) { ctx.tabs().forEach((t) => { if (t.group === id) t.group = null; }); cleanupGroups(); ctx.push(); }
  function groupClose(id) { ctx.tabs().filter((t) => t.group === id).forEach((t) => ctx.closeTab(t.id)); cleanupGroups(); ctx.push(); }
  function saveGroups(urlTabs) {
    cleanupGroups();
    sessionGroups.set([{ groups: X.groups, map: urlTabs.map((t) => t.group || null) }]);
  }
  function restoreGroups(created) {
    const d = (sessionGroups.get()[0]) || null;
    if (!d || !Array.isArray(d.groups) || !Array.isArray(d.map)) return;
    const valid = d.groups.filter((g) => g && typeof g.id === 'string' && typeof g.name === 'string' && GROUP_COLORS.includes(g.color)).slice(0, 20);
    X.groups = valid.map((g) => ({ id: g.id, name: g.name.slice(0, 28), color: g.color, collapsed: false }));
    created.forEach((t, i) => { const id = d.map[i]; if (id && X.groups.some((g) => g.id === id)) t.group = id; });
    cleanupGroups();
  }

  // ---------- podział widoku ----------
  function splitWith(otherId) {
    const a = ctx.activeId();
    if (!ctx.byId(otherId) || otherId === a) return;
    X.split = { a, b: otherId };
    ctx.applyVisibility(); ctx.layout(); ctx.push();
    toast('Podzielony widok — kliknij stronę, aby ją aktywować', 'split');
  }
  function splitNew() {
    const a = ctx.activeId();
    const t = ctx.createTab(ctx.newtabUrl(), { activate: false });
    if (!t) return;
    X.split = { a, b: t.id };
    ctx.applyVisibility(); ctx.layout(); ctx.push();
    toast('Podzielony widok', 'split');
  }
  function unsplit() { if (!X.split) return; X.split = null; ctx.applyVisibility(); ctx.layout(); ctx.push(); }
  function focusSplit(id) {
    if (X.split && (X.split.a === id || X.split.b === id) && ctx.activeId() !== id) { ctx.setActiveId(id); ctx.push(); }
  }

  // ---------- sterowanie multimediami („Teraz odtwarzane”) ----------
  const PAUSE_JS = `(() => { const m = [...document.querySelectorAll('video,audio')].filter((x) => !x.paused && !x.ended); if (m.length) { window.__floatPaused = m; m.forEach((x) => { try { x.pause(); } catch (e) {} }); } return m.length; })()`;
  const TOGGLE_JS = `(() => { const all = [...document.querySelectorAll('video,audio')]; const pl = all.filter((x) => !x.paused && !x.ended); if (pl.length) { window.__floatPaused = pl; pl.forEach((x) => { try { x.pause(); } catch (e) {} }); return 'paused'; } const p = (window.__floatPaused && window.__floatPaused.length) ? window.__floatPaused : all.filter((x) => x.currentTime > 0); p.forEach((x) => { try { x.play(); } catch (e) {} }); window.__floatPaused = null; return 'playing'; })()`;
  const CLICK = (sel) => `(() => { const b = document.querySelector('${sel}'); if (b) { b.click(); return true; } return false; })()`;
  const SITE = {
    spotify: { toggle: '[data-testid="control-button-playpause"]', next: '[data-testid="control-button-skip-forward"]', prev: '[data-testid="control-button-skip-back"]' },
    youtube: { toggle: '.ytp-play-button', next: '.ytp-next-button', prev: '.ytp-prev-button' },
  };
  const siteOf = (url) => { const h = ctx.hostOf(url); return /(^|\.)spotify\.com$/.test(h) ? 'spotify' : /(^|\.)youtube\.com$/.test(h) ? 'youtube' : ''; };
  async function mediaControl(id, action) {
    const t = ctx.byId(Number(id)); if (!t) return;
    const wc = t.view.webContents;
    const site = siteOf(wc.getURL());
    try {
      if (action === 'toggle') {
        if (site && SITE[site]) {
          const was = wc.isCurrentlyAudible();
          const ok = await wc.executeJavaScript(CLICK(SITE[site].toggle), true);
          if (ok) { t.mediaPaused = was; ctx.push(); return; }
        }
        const r = await wc.executeJavaScript(TOGGLE_JS, true);
        t.mediaPaused = r === 'paused';
      } else if ((action === 'next' || action === 'prev') && site && SITE[site]) {
        await wc.executeJavaScript(CLICK(SITE[site][action]), true);
      }
    } catch { /* strona mogła się zmienić */ }
    ctx.push();
  }
  async function pauseOthers(src) {
    for (const o of ctx.tabs()) {
      if (o === src || !o.audible) continue;
      try { const n = await o.view.webContents.executeJavaScript(PAUSE_JS, true); if (n) { o.mediaPaused = true; o.audible = false; } } catch { /* ignoruj */ }
    }
    ctx.push();
  }
  const mediaSite = (id) => { const t = ctx.byId(Number(id)); return t ? siteOf(t.view.webContents.getURL()) : ''; };

  // ---------- zakładki: import i eksport ----------
  const decodeHtml = (s) => String(s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0*39;/g, "'");
  function parseBookmarks(text) {
    const out = [];
    const t = text.trim();
    if (t.startsWith('{')) {
      const j = JSON.parse(t);
      const walk = (n) => {
        if (!n) return;
        if (n.type === 'url' && typeof n.url === 'string') {
          const ms = Math.round(Number(n.date_added) / 1000 - 11644473600000);
          out.push({ title: String(n.name || n.url), url: n.url, added: Number.isFinite(ms) && ms > 0 ? ms : Date.now() });
        }
        if (Array.isArray(n.children)) n.children.forEach(walk);
      };
      Object.values(j.roots || {}).forEach(walk);
    } else {
      const re = /<A\s+[^>]*?HREF="([^"]+)"[^>]*>([\s\S]*?)<\/A>/gi;
      let m;
      while ((m = re.exec(t))) out.push({ title: decodeHtml(m[2].replace(/<[^>]+>/g, '')).trim() || m[1], url: decodeHtml(m[1]), added: Date.now() });
    }
    return out.filter((b) => ctx.isWebURL(b.url));
  }
  async function importBookmarks(kind) {
    const la = process.env.LOCALAPPDATA || ''; const ra = process.env.APPDATA || '';
    const PROFILES = {
      chrome: path.join(la, 'Google', 'Chrome', 'User Data', 'Default', 'Bookmarks'),
      edge: path.join(la, 'Microsoft', 'Edge', 'User Data', 'Default', 'Bookmarks'),
      brave: path.join(la, 'BraveSoftware', 'Brave-Browser', 'User Data', 'Default', 'Bookmarks'),
      vivaldi: path.join(la, 'Vivaldi', 'User Data', 'Default', 'Bookmarks'),
      opera: path.join(ra, 'Opera Software', 'Opera Stable', 'Bookmarks'),
    };
    let file = '';
    if (kind === 'file') {
      const r = await dialog.showOpenDialog(win(), { title: 'Importuj zakładki', properties: ['openFile'], filters: [{ name: 'Zakładki (HTML lub JSON)', extensions: ['html', 'htm', 'json', ''] }, { name: 'Wszystkie pliki', extensions: ['*'] }] });
      if (r.canceled || !r.filePaths[0]) return { added: 0, total: ctx.bookmarks().get().length, canceled: true };
      file = r.filePaths[0];
    } else file = PROFILES[kind] || '';
    try {
      if (!file || !fs.existsSync(file)) return { added: 0, total: ctx.bookmarks().get().length, error: 'Nie znaleziono zakładek tej przeglądarki na tym komputerze.' };
      if (fs.statSync(file).size > 40 * 1024 * 1024) return { added: 0, total: ctx.bookmarks().get().length, error: 'Plik jest zbyt duży.' };
      const found = parseBookmarks(fs.readFileSync(file, 'utf8'));
      const list = ctx.bookmarks().get();
      const have = new Set(list.map((b) => b.url));
      let added = 0;
      for (const b of found) { if (have.has(b.url) || list.length >= 5000) continue; have.add(b.url); list.push({ title: b.title.slice(0, 200), url: b.url, added: b.added }); added++; }
      ctx.bookmarks().touch(); ctx.push();
      if (added) toast(`Zaimportowano zakładki: ${added}`, 'check');
      return { added, total: list.length };
    } catch { return { added: 0, total: ctx.bookmarks().get().length, error: 'Nie udało się odczytać pliku z zakładkami.' }; }
  }
  async function exportBookmarks() {
    const r = await dialog.showSaveDialog(win(), { title: 'Eksportuj zakładki', defaultPath: path.join(app.getPath('documents'), 'zakladki-float.html'), filters: [{ name: 'Zakładki (HTML)', extensions: ['html'] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const items = ctx.bookmarks().get().map((b) => `    <DT><A HREF="${esc(b.url)}" ADD_DATE="${Math.round((b.added || Date.now()) / 1000)}">${esc(b.title)}</A>`).join('\n');
    const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Zakładki Float</TITLE>\n<H1>Zakładki Float</H1>\n<DL><p>\n${items}\n</DL><p>\n`;
    try { fs.writeFileSync(r.filePath, html, 'utf8'); toast('Wyeksportowano zakładki', 'check'); return { ok: true, count: ctx.bookmarks().get().length }; } catch { return { error: 'Nie udało się zapisać pliku.' }; }
  }

  // ---------- hooki kart ----------
  function hookTab(t) {
    const wc = t.view.webContents;
    wc.on('console-message', (e, level, message) => {
      const m = String((e && e.message) || message || '');
      if (!m.startsWith(Inject.MARK)) return;
      const body = m.slice(Inject.MARK.length);
      if (body === 'reader:on') { t.reader = true; ctx.push(); }
      else if (body === 'reader:off') { t.reader = false; ctx.push(); }
      else if (body === 'speak:on') { t.speaking = true; ctx.push(); }
      else if (body === 'speak:off') { t.speaking = false; ctx.push(); }
      else if (body.startsWith('readerprefs:')) {
        try { const p = JSON.parse(body.slice('readerprefs:'.length)); ctx.applySettings({ reader: p }); } catch { /* ignoruj */ }
      }
    });
    wc.on('dom-ready', () => { applyZoom(t); applyDark(t); });
    wc.on('did-start-navigation', (e, u, inPlace, isMain) => {
      const main = e && e.isMainFrame !== undefined ? e.isMainFrame : isMain;
      const same = e && e.isSameDocument !== undefined ? e.isSameDocument : inPlace;
      if (main && !same) { t.reader = false; t.speaking = false; t.dark = false; t.darkKey = null; }
    });
    wc.on('did-stop-loading', () => { if (t.id === ctx.activeId()) setTimeout(() => captureThumb(t), 900); });
    wc.on('focus', () => focusSplit(t.id));
  }

  // ---------- raport prywatności ----------
  function recordBlocked(wcId, kind, host) {
    if (!wcId) return;
    let m = blockedHosts.get(wcId);
    if (!m) { m = new Map(); blockedHosts.set(wcId, m); }
    const e = m.get(host) || { n: 0, kind };
    e.n++; m.set(host, e);
  }
  function resetBlocked(wcId) { blockedHosts.delete(wcId); }
  function privacyData() {
    const s = ctx.store();
    const a = active();
    const wcId = a ? a.view.webContents.id : 0;
    const m = blockedHosts.get(wcId) || new Map();
    const page = [...m.entries()].map(([host, e]) => ({ host, n: e.n, kind: e.kind })).sort((x, y) => y.n - x.n).slice(0, 14);
    const daily = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10);
      daily.push({ d, n: (s.stats.daily && s.stats.daily[d]) || 0 });
    }
    const url = a ? a.view.webContents.getURL() : '';
    const host = ctx.isWebURL(url) ? ctx.hostOf(url) : '';
    return {
      page, pageTotal: page.reduce((x, y) => x + y.n, 0), total: s.stats.blocked, week: daily.reduce((x, y) => x + y.n, 0), daily,
      site: host.replace(/^www\./, ''), siteAllowed: !!host && ctx.isAllowed(host, s.blocker.allow), enabled: s.blocker.enabled,
      httpsOnly: !!s.httpsOnly, secure: /^https:/i.test(url),
    };
  }

  // ---------- podpowiedzi ----------
  function suggest(q) {
    const s = ctx.store();
    return Suggest.build(q, {
      tabs: ctx.tabs().filter((t) => !t.private || true).map((t) => ({ id: t.id, title: t.title, url: ctx.tabUrl(t), favicon: t.favicon })).filter((t) => t.url),
      bookmarks: ctx.bookmarks().get(), history: ctx.history().get(), reading: reading.get(), settings: s, engineName: ctx.searchName(),
    });
  }
  const topSites = (n) => Suggest.topSites(ctx.history().get(), Math.min(24, Number(n) || 12));

  // ---------- dane do przeglądu kart ----------
  async function overviewData() {
    const a = active();
    if (a) await captureThumb(a);
    const out = {};
    ctx.tabs().forEach((t) => { if (t.thumb) out[t.id] = t.thumb; });
    return out;
  }

  // ---------- polecenia (paleta, menu strony, skróty) ----------
  function sitePerm(kind, value) {
    const a = active(); if (!a) return;
    const url = a.view.webContents.getURL();
    if (!ctx.isWebURL(url)) return;
    const origin = new URL(url).origin;
    const sp = { ...ctx.store().sitePerms };
    const cur = { ...(sp[origin] || {}) };
    if (value === 'allow' || value === 'block') cur[kind] = value; else delete cur[kind];
    if (Object.keys(cur).length) sp[origin] = cur; else delete sp[origin];
    ctx.applySettings({ sitePerms: sp });
    a.view.webContents.reload();
  }
  function sortTabs() {
    const tabs = ctx.tabs();
    const pinned = tabs.filter((t) => t.pinned);
    const rest = tabs.filter((t) => !t.pinned).sort((x, y) => (x.group || '').localeCompare(y.group || '') || siteKey(ctx.tabUrl(x) || '').localeCompare(siteKey(ctx.tabUrl(y) || '')));
    tabs.splice(0, tabs.length, ...pinned, ...rest);
    ctx.push(); toast('Posortowano karty według witryn', 'tabs');
  }
  function closeDuplicates() {
    const seen = new Set(); let n = 0;
    for (const t of ctx.tabs().slice()) {
      const u = t.view.webContents.getURL();
      if (!ctx.isWebURL(u) || t.pinned) continue;
      if (seen.has(u)) { ctx.closeTab(t.id); n++; } else seen.add(u);
    }
    toast(n ? `Zamknięto duplikaty kart: ${n}` : 'Brak duplikatów kart', 'tabs');
  }

  function run(id, arg) {
    const a = active();
    const wc = a && a.view.webContents;
    switch (id) {
      case 'new-tab': ctx.createTab(); break;
      case 'new-private': ctx.createTab(ctx.newtabUrl(), { private: true }); break;
      case 'close-tab': if (a) ctx.closeTab(a.id); break;
      case 'reopen': ctx.reopenTab(); break;
      case 'dup-tab': if (a) ctx.createTab(wc.getURL(), { private: a.private }); break;
      case 'pin-tab': if (a) ctx.togglePin(a.id); break;
      case 'mute-tab': if (a) { wc.setAudioMuted(!wc.audioMuted); ctx.push(); } break;
      case 'close-others': ctx.tabs().filter((t) => a && t.id !== a.id && !t.pinned).forEach((t) => ctx.closeTab(t.id)); break;
      case 'close-dups': closeDuplicates(); break;
      case 'sort-tabs': sortTabs(); break;
      case 'goto-tab': if (ctx.byId(Number(arg))) ctx.activateTab(Number(arg)); break;
      case 'sidebar': ctx.applySettings({ sidebar: !ctx.store().sidebar }); break;
      case 'sidebar-tab': ctx.applySettings({ sidebar: true, sidebarTab: String(arg) }); break;
      case 'bmbar': ctx.toggleBmBar(); break;
      case 'reader': toggleReader(a); break;
      case 'dark': toggleDark(a); break;
      case 'translate': if (a) ctx.toggleTranslate(a); break;
      case 'speak': toggleSpeak(a); break;
      case 'pip': togglePip(a); break;
      case 'shot-clip': screenshot('clip', a); break;
      case 'shot-file': screenshot('file', a); break;
      case 'shot-full': screenshot('full', a); break;
      case 'shot-show': if (lastShot) shell.showItemInFolder(lastShot); break;
      case 'pdf': savePDF(a); break;
      case 'print': if (wc) wc.print(); break;
      case 'find': ctx.openFind(); break;
      case 'fullscreen': { const w = win(); if (w) w.setFullScreen(!w.isFullScreen()); break; }
      case 'devtools': if (wc) wc.toggleDevTools(); break;
      case 'settings': ctx.openInternal('settings', arg ? '#' + arg : ''); break;
      case 'history': ctx.openInternal('library', '#history'); break;
      case 'downloads': ctx.openInternal('library', '#downloads'); break;
      case 'bookmark': ctx.toggleBookmark(); break;
      case 'reading-add': readingAdd(a); break;
      case 'zoom-in': if (a) setZoom(a, wc.getZoomLevel() + 0.5); break;
      case 'zoom-out': if (a) setZoom(a, wc.getZoomLevel() - 0.5); break;
      case 'zoom-reset': if (a) setZoom(a, 0); break;
      case 'copy-url': if (a) { clipboard.writeText(wc.getURL()); toast('Skopiowano link', 'link'); } break;
      case 'copy-text': clipboard.writeText(String(arg || '')); toast('Skopiowano', 'copy'); break;
      case 'copy-md': if (a) { clipboard.writeText(`[${(a.title || wc.getURL()).replace(/[[\]]/g, '')}](${wc.getURL()})`); toast('Skopiowano link w formacie Markdown', 'link'); } break;
      case 'mail-url': if (a) shell.openExternal('mailto:?subject=' + encodeURIComponent(a.title || '') + '&body=' + encodeURIComponent(wc.getURL())).catch(() => {}); break;
      case 'split-with': splitWith(Number(arg)); break;
      case 'split-new': splitNew(); break;
      case 'unsplit': unsplit(); break;
      case 'theme': ctx.applySettings({ theme: String(arg) }); break;
      case 'perm': sitePerm(String(arg && arg.kind), String(arg && arg.value)); break;
      case 'block-global': ctx.applySettings({ blocker: { enabled: !ctx.store().blocker.enabled } }); if (wc) wc.reload(); break;
      case 'block-site': {
        if (!a) break;
        const url = wc.getURL(); if (!ctx.isWebURL(url)) break;
        const key = siteKey(url);
        const list = new Set(ctx.store().blocker.allow);
        if (list.has(key)) list.delete(key); else list.add(key);
        ctx.applySettings({ blocker: { allow: [...list] } }); wc.reload(); break;
      }
      case 'https-only': ctx.applySettings({ httpsOnly: !ctx.store().httpsOnly }); break;
      case 'clear-data': ctx.clearData({ history: true, cache: true }).then(() => toast('Wyczyszczono historię i pamięć podręczną', 'trash')); break;
      case 'update-check': ctx.updateCheck(); break;
      case 'focus': ctx.applySettings({ focusMode: !ctx.store().focusMode }); toast(ctx.store().focusMode ? 'Tryb skupienia włączony' : 'Tryb skupienia wyłączony', 'eye'); break;
      case 'media': mediaControl(arg && arg.id, arg && arg.action); break;
      case 'quit': app.quit(); break;
      default: break;
    }
  }

  return {
    toast, openOverlay, overlayShown, closeOverlay, captureThumb, readingAdd, readingList, readingOpen, readingRemove, readingToggleRead, reading,
    applyZoom, setZoom, zoomPct, toggleDark, toggleReader, toggleSpeak, togglePip, screenshot, savePDF,
    newGroup, groupAssign, groupRename, groupColor, groupCollapse, groupUngroup, groupClose, saveGroups, restoreGroups, cleanupGroups,
    pauseOthers, mediaControl, mediaSite, importBookmarks, exportBookmarks,
    splitWith, splitNew, unsplit, hookTab, recordBlocked, resetBlocked, privacyData, suggest, topSites, overviewData, run, closeDuplicates, sortTabs,
    GROUP_COLORS,
  };
}

module.exports = { init, GROUP_COLORS };
