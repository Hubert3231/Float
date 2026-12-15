'use strict';
// Float — nakładki w oknie przeglądarki: podpowiedzi (Smart Search), paleta poleceń, przegląd kart,
// menu strony, udostępnianie i raport prywatności. Strona jest na czas nakładki zastąpiona migawką.
(() => {
  const A = window.AUR;
  const { $, send } = A;
  const IC = window.IC;
  const veil = $('veil'), snaps = $('snaps'), scrim = $('scrim'), urlEl = $('url'), urlbar = $('urlbar');
  const P = { suggest: $('ov-suggest'), palette: $('ov-palette'), overview: $('ov-overview'), pagemenu: $('ov-pagemenu'), share: $('ov-share'), privacy: $('ov-privacy'), mainmenu: $('ov-mainmenu'), nowplaying: $('ov-nowplaying') };
  const O = { kind: null, ready: false, wantKind: null };
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const txt = (tag, cls, t) => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = t; return e; };

  // ---------- cykl życia nakładki ----------
  function open(kind) {
    if (O.kind === kind) { if (kind !== 'suggest') close(); return; }
    if (O.kind && O.ready) { switchTo(kind); return; }
    if (O.kind) { O.wantKind = kind; return; }
    O.kind = kind; O.ready = false; O.wantKind = null;
    send('overlay:open');
  }
  function mainRect() { return $('main').getBoundingClientRect(); }
  function vtop() { return mainRect().top + $('toolbar').getBoundingClientRect().height; }
  window.api.onOverlaySnap(async ({ shots }) => {
    if (!O.kind) return;
    const mr = mainRect(); const top = vtop();
    veil.style.top = (top - mr.top) + 'px';
    snaps.replaceChildren(...shots.map((s) => {
      const i = new Image(); i.src = s.url; i.className = 'snap';
      i.style.left = (s.x - mr.left) + 'px'; i.style.top = (s.y - top) + 'px'; i.style.width = s.w + 'px'; i.style.height = s.h + 'px';
      return i;
    }));
    veil.hidden = false;
    try { await Promise.all([...snaps.children].map((i) => i.decode())); } catch { /* ignoruj */ }
    send('overlay:shown');
    O.ready = true;
    veil.classList.add('on');
    switchTo(O.wantKind || O.kind);
  });
  function switchTo(kind) {
    O.kind = kind; O.wantKind = null;
    for (const k in P) { P[k].hidden = k !== kind; P[k].classList.remove('in'); }
    const p = P[kind]; void p.offsetWidth; p.classList.add('in');
    veil.dataset.kind = kind;
    if (kind === 'suggest') renderSuggest(true);
    else if (kind === 'palette') buildPalette();
    else if (kind === 'overview') buildOverview();
    else if (kind === 'pagemenu') buildPageMenu();
    else if (kind === 'share') buildShare();
    else if (kind === 'privacy') buildPrivacy();
    else if (kind === 'mainmenu') buildMainMenu();
    else if (kind === 'nowplaying') buildNowPlaying();
  }
  function close(opts) {
    if (!O.kind) return;
    const wasUrl = O.kind === 'suggest';
    O.kind = null; O.ready = false; O.wantKind = null;
    veil.classList.remove('on'); veil.hidden = true; snaps.replaceChildren();
    for (const k in P) P[k].hidden = true;
    send('overlay:close');
    if (wasUrl && urlEl === document.activeElement && !(opts && opts.keepFocus)) urlEl.blur();
  }
  window.AUR.closeOverlay = close;
  scrim.addEventListener('mousedown', () => close());
  window.api.onOverlayResized(() => close());
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && O.kind && O.kind !== 'suggest') { e.preventDefault(); close(); }
    if (e.key === 'Escape' && O.kind === 'suggest') { urlEl.value = A.state.url; close(); send('ui:focus-page'); }
  }, true);
  window.api.onUiOpen((k) => { if (k === 'palette') open('palette'); else if (k === 'overview') open('overview'); else if (k === 'pagemenu') { open('pagemenu'); } else if (k === 'share') open('share'); else if (k === 'privacy') open('privacy'); else if (k === 'mainmenu') open('mainmenu'); else if (k === 'nowplaying') open('nowplaying'); });

  // pozycjonowanie dymków pod przyciskiem
  function anchor(panel, btn, align) {
    const r = btn.getBoundingClientRect(); const mr = mainRect(); const top = vtop();
    panel.style.top = Math.max(10, r.bottom - top + 8) + 'px';
    const w = panel.offsetWidth || 320;
    let left = align === 'right' ? r.right - mr.left - w : r.left - mr.left;
    left = Math.max(10, Math.min(mr.width - w - 10, left));
    panel.style.left = left + 'px'; panel.style.right = 'auto';
    panel.style.setProperty('--ox', (r.left + r.width / 2 - mr.left - left) + 'px');
  }

  // ---------- Smart Search ----------
  let sugList = [], sugSel = -1, sugSeq = 0, sugTimer = null, sugTop = null;
  const KIND_IC = { tab: 'tabs2', bookmark: 'star', history: 'history', reading: 'glasses', url: 'globe', search: 'search', suggest: 'search', calc: 'calc', keyword: 'sparkle' };
  const KIND_LABEL = { tab: 'Karta', bookmark: 'Zakładka', history: 'Historia', reading: 'Czytanie' };

  let selectOnUp = false;
  urlEl.addEventListener('focus', () => { urlEl.value = A.state.url; urlEl.select(); selectOnUp = true; open('suggest'); });
  urlEl.addEventListener('mouseup', (e) => { if (selectOnUp) { e.preventDefault(); selectOnUp = false; } });
  urlEl.addEventListener('keydown', () => { selectOnUp = false; }, true);
  urlEl.addEventListener('blur', () => { setTimeout(() => { if (document.activeElement !== urlEl) { urlEl.value = A.state.url ? displayText() : ''; if (O.kind === 'suggest') close({ keepFocus: true }); } }, 120); });
  function displayText() { const u = A.state.url; if (!u) return ''; if (A.state.ui.urlDisplay === 'full' || !/^https?:/i.test(u)) return u; return A.hostOf(u) || u; }
  urlEl.addEventListener('input', () => {
    clearTimeout(sugTimer);
    sugTimer = setTimeout(async () => {
      const q = urlEl.value.trim(); const seq = ++sugSeq;
      if (!q) { sugList = []; sugSel = -1; if (O.kind === 'suggest') renderSuggest(); return; }
      const list = await window.api.invoke('suggest', q);
      if (seq !== sugSeq) return;
      sugList = list || []; sugSel = -1;
      if (O.kind === 'suggest') renderSuggest();
    }, 60);
  });
  urlEl.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!sugList.length) return;
      e.preventDefault();
      sugSel = (sugSel + (e.key === 'ArrowDown' ? 1 : -1) + sugList.length + 1) % (sugList.length + 1) - 0;
      if (sugSel === sugList.length) sugSel = -1;
      markSel();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const it = sugSel >= 0 ? sugList[sugSel] : null;
      if (it) { choose(it); return; }
      const v = urlEl.value.trim();
      if (v.startsWith('>')) { open('palette'); return; }
      if (v) send('nav:go', v);
      close(); urlEl.blur();
    }
  });
  function choose(it) {
    if (it.kind === 'tab') send('cmd:run', 'goto-tab', it.id);
    else if (it.kind === 'calc') send('cmd:run', 'copy-text', it.text);
    else if (it.url) send('nav:go', it.url);
    else send('nav:go', it.text || it.title);
    close(); urlEl.blur();
  }
  function markSel() {
    P.suggest.querySelectorAll('.srow').forEach((r, i) => r.classList.toggle('sel', i === sugSel));
    const s = P.suggest.querySelector('.srow.sel'); if (s) s.scrollIntoView({ block: 'nearest' });
  }
  async function renderSuggest(first) {
    const p = P.suggest;
    const wrap = $('urlbar').getBoundingClientRect(); const mr = mainRect(); const top = vtop();
    p.style.left = (wrap.left - mr.left) + 'px'; p.style.width = wrap.width + 'px'; p.style.top = (wrap.bottom - top + 6) + 'px';
    const q = urlEl.value.trim();
    if (!q || q === A.state.url) {
      if (!sugTop) sugTop = await window.api.invoke('top', 8) || [];
      const pins = A.state.ui.pinned || [];
      const kids = [];
      const favs = [...pins.map((x) => ({ name: x.name, url: x.url, icon: x.icon })), ...sugTop.filter((s) => !pins.some((x) => A.hostOf(x.url) === s.host)).map((s) => ({ name: s.title || s.host, url: s.url, icon: '' }))].slice(0, 8);
      if (favs.length) {
        kids.push(txt('div', 'shead', pins.length ? 'Ulubione i często odwiedzane' : 'Często odwiedzane'));
        const grid = el('div', 'sgrid');
        favs.forEach((f, i) => {
          const b = el('button', 'stile'); b.style.setProperty('--i', String(i));
          b.append(A.favEl(f.icon, f.name), txt('span', null, f.name.length > 14 ? f.name.slice(0, 13) + '…' : f.name));
          b.addEventListener('click', () => { send('nav:go', f.url); close(); urlEl.blur(); });
          grid.append(b);
        });
        kids.push(grid);
      }
      const hint = el('div', 'shint', `<span>${IC('search', 14)} Wpisz, aby szukać w ${A.state.ui.searchName}</span><span><kbd>Ctrl</kbd>+<kbd>K</kbd> paleta poleceń</span>`);
      kids.push(hint);
      p.replaceChildren(...kids);
      return;
    }
    p.replaceChildren();
    const list = el('div', 'slist');
    sugList.forEach((it, i) => {
      const r = el('div', 'srow' + (it.kind === 'calc' ? ' calc' : '')); r.style.setProperty('--i', String(Math.min(i, 10)));
      const ic = el('span', 'sic');
      if (it.kind === 'tab' || it.kind === 'bookmark' || it.kind === 'history' || it.kind === 'reading') ic.append(A.favEl(it.favicon, A.hostOf(it.url) || it.title));
      else ic.innerHTML = IC(KIND_IC[it.kind] || 'search', 16);
      const body = el('div', 'sbody');
      body.append(txt('div', 'st', it.title));
      if (it.sub) body.append(txt('div', 'ss', it.sub));
      r.append(ic, body);
      if (KIND_LABEL[it.kind]) r.append(txt('span', 'sbadge', KIND_LABEL[it.kind]));
      if (it.kind === 'calc') r.append(txt('span', 'sbadge', 'Kopiuj'));
      r.addEventListener('mousemove', () => { if (sugSel !== i) { sugSel = i; markSel(); } });
      r.addEventListener('mousedown', (e) => { e.preventDefault(); choose(it); });
      list.append(r);
    });
    if (!sugList.length) list.append(txt('div', 'shint', 'Szukam…'));
    p.append(list);
    markSel();
  }

  // ---------- paleta poleceń ----------
  const CMDS = [
    ['Nowa karta', 'plus', 'new-tab', 'Ctrl+T'], ['Nowa karta prywatna', 'private', 'new-private', 'Ctrl+Shift+N'], ['Zamknij kartę', 'close', 'close-tab', 'Ctrl+W'],
    ['Przywróć zamkniętą kartę', 'reload', 'reopen', 'Ctrl+Shift+T'], ['Duplikuj kartę', 'copy', 'dup-tab'], ['Przypnij / odepnij kartę', 'pin', 'pin-tab'], ['Wycisz / włącz dźwięk karty', 'mute', 'mute-tab', 'Ctrl+Shift+M'],
    ['Zamknij pozostałe karty', 'trash', 'close-others'], ['Zamknij duplikaty kart', 'tabs', 'close-dups'], ['Posortuj karty według witryn', 'sort', 'sort-tabs'],
    ['Przegląd kart', 'tabs', '#overview', 'Ctrl+Shift+\\'], ['Panel boczny', 'sidebar', 'sidebar', 'Ctrl+B'], ['Panel: zakładki', 'bookmark', 'sidebar-tab:bookmarks'], ['Panel: lista czytelnicza', 'glasses', 'sidebar-tab:reading'], ['Panel: historia', 'history', 'sidebar-tab:history'],
    ['Pasek zakładek', 'bookmark', 'bmbar', 'Ctrl+Shift+B'], ['Dodaj / usuń zakładkę', 'star', 'bookmark', 'Ctrl+D'], ['Dodaj do listy czytelniczej', 'glasses', 'reading-add', 'Ctrl+Shift+D'],
    ['Tryb czytania', 'reader', 'reader', 'Ctrl+Alt+R'], ['Ciemna strona', 'moon', 'dark', 'Ctrl+Alt+D'], ['Przetłumacz stronę', 'translate', 'translate', 'Ctrl+Shift+L'], ['Czytaj na głos', 'speak', 'speak', 'Ctrl+Alt+L'], ['Obraz w obrazie', 'pip', 'pip', 'Ctrl+Alt+P'],
    ['Podziel widok z nową kartą', 'split', 'split-new', 'Ctrl+Alt+S'], ['Zamknij podział widoku', 'split', 'unsplit'],
    ['Zrzut ekranu: widoczna część → plik', 'camera', 'shot-file', 'Ctrl+Shift+S'], ['Zrzut ekranu: widoczna część → schowek', 'camera', 'shot-clip', 'Ctrl+Shift+C'], ['Zrzut ekranu: cała strona', 'camera', 'shot-full'], ['Zapisz stronę jako PDF', 'file', 'pdf'], ['Drukuj', 'file', 'print', 'Ctrl+P'],
    ['Znajdź na stronie', 'search', 'find', 'Ctrl+F'], ['Powiększ', 'plus', 'zoom-in', 'Ctrl +'], ['Pomniejsz', 'back', 'zoom-out', 'Ctrl −'], ['Rozmiar domyślny', 'reload', 'zoom-reset', 'Ctrl+0'],
    ['Kopiuj link', 'link', 'copy-url'], ['Kopiuj link jako Markdown', 'link', 'copy-md'], ['Wyślij link e-mailem', 'mail', 'mail-url'],
    ['Tryb skupienia (ukryj panele)', 'eye', 'focus', 'Ctrl+Alt+F'], ['Teraz odtwarzane', 'music', '#nowplaying'], ['Importuj zakładki…', 'bookmark', 'settings:features'],
    ['Raport prywatności', 'shield', '#privacy'], ['Blokowanie reklam: włącz / wyłącz', 'shield', 'block-global'], ['Blokowanie na tej witrynie: przełącz', 'shield', 'block-site'], ['Tryb „tylko HTTPS”: przełącz', 'lock', 'https-only'],
    ['Motyw: automatyczny', 'sparkle', 'theme:auto'], ['Motyw: Float jasny', 'sun', 'theme:float'], ['Motyw: Float nocny', 'moon', 'theme:float-night'],
    ['Historia', 'history', 'history', 'Ctrl+H'], ['Pobrane', 'download', 'downloads', 'Ctrl+J'], ['Ustawienia', 'gear', 'settings', 'Ctrl+,'], ['Wyczyść historię i pamięć podręczną', 'trash', 'clear-data'],
    ['Pełny ekran', 'sidebar', 'fullscreen', 'F11'], ['Narzędzia deweloperskie', 'cmd', 'devtools', 'F12'], ['Zakończ Float', 'close', 'quit'],
  ];
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');
  let palSel = 0, palItems = [], palQ = '';
  function fuzzy(q, t) {
    q = norm(q); t = norm(t);
    if (!q) return 1;
    const i = t.indexOf(q); if (i >= 0) return 100 - i;
    let ti = 0, sc = 0;
    for (const c of q) { const k = t.indexOf(c, ti); if (k < 0) return 0; sc += 2 - Math.min(1, (k - ti) / 4); ti = k + 1; }
    return sc;
  }
  async function buildPalette() {
    const p = P.palette; p.replaceChildren();
    const box = el('div', 'pbox', IC('search', 18));
    const inp = el('input', 'pin'); inp.placeholder = 'Wpisz polecenie, kartę albo zakładkę…'; inp.spellcheck = false;
    box.append(inp);
    const list = el('div', 'plist');
    p.append(box, list, el('div', 'shint', `<span><kbd>↑</kbd><kbd>↓</kbd> wybierz</span><span><kbd>Enter</kbd> uruchom</span><span><kbd>Esc</kbd> zamknij</span>`));
    const bms = (await window.api.invoke('bookmarks') || []).slice(0, 300);
    const draw = () => {
      palQ = inp.value.trim();
      const items = [];
      const calc = palQ.match(/^[0-9(][0-9+\-*/%^(). ,]*$/) ? palQ : null;
      CMDS.forEach(([name, ic, id, key]) => { const s = fuzzy(palQ, name); if (s) items.push({ s, name, ic, id, key, group: 'Polecenia' }); });
      A.state.tabs.forEach((t) => { const s = Math.max(fuzzy(palQ, t.title), fuzzy(palQ, t.url || '') * .8); if (palQ && s) items.push({ s: s + 20, name: t.title || t.url, ic: 'tabs2', id: 'goto-tab', arg: t.id, group: 'Karty', fav: t.favicon, sub: A.hostOf(t.url) }); });
      if (palQ) bms.forEach((b) => { const s = Math.max(fuzzy(palQ, b.title), fuzzy(palQ, b.url) * .7); if (s > 3) items.push({ s, name: b.title || b.url, ic: 'star', id: '#nav', arg: b.url, group: 'Zakładki', sub: A.hostOf(b.url) }); });
      if (palQ) items.push({ s: 0.5, name: `Szukaj „${palQ}”`, ic: 'search', id: '#nav', arg: palQ, group: 'Sieć' });
      items.sort((a, b) => b.s - a.s);
      palItems = items.slice(0, 14); palSel = 0;
      list.replaceChildren();
      let lastG = '';
      palItems.forEach((it, i) => {
        if (it.group !== lastG && palQ) { lastG = it.group; list.append(txt('div', 'shead', it.group)); }
        const r = el('div', 'srow' + (i === 0 ? ' sel' : '')); r.style.setProperty('--i', String(Math.min(i, 10)));
        const ic = el('span', 'sic'); if (it.fav) ic.append(A.favEl(it.fav, it.name)); else ic.innerHTML = IC(it.ic, 16);
        const body = el('div', 'sbody'); body.append(txt('div', 'st', it.name)); if (it.sub) body.append(txt('div', 'ss', it.sub));
        r.append(ic, body); if (it.key) r.append(el('kbd', 'sk', it.key));
        r.addEventListener('mousemove', () => { palSel = i; list.querySelectorAll('.srow').forEach((x, j) => x.classList.toggle('sel', x === r)); });
        r.addEventListener('mousedown', (e) => { e.preventDefault(); run(it); });
        list.append(r);
      });
      if (calc) window.api.invoke('suggest', calc).then((res) => { const c = (res || []).find((x) => x.kind === 'calc'); if (c) { const r = el('div', 'srow calc sel'); r.innerHTML = `<span class="sic">${IC('calc', 16)}</span><div class="sbody"><div class="st">${c.title}</div><div class="ss">${c.sub}</div></div><span class="sbadge">Kopiuj</span>`; r.addEventListener('mousedown', (e) => { e.preventDefault(); send('cmd:run', 'copy-text', c.text); close(); }); list.prepend(r); } });
    };
    const run = (it) => {
      close();
      if (it.id === '#overview') { setTimeout(() => open('overview'), 30); return; }
      if (it.id === '#privacy') { setTimeout(() => open('privacy'), 30); return; }
      if (it.id === '#nowplaying') { setTimeout(() => open('nowplaying'), 30); return; }
      if (it.id === 'settings:features') { send('cmd:run', 'settings', 'features'); return; }
      if (it.id === '#nav') { send('nav:go', it.arg); return; }
      if (it.id.startsWith('sidebar-tab:') || it.id.startsWith('theme:')) { const [a, b] = it.id.split(':'); send('cmd:run', a === 'sidebar-tab' ? 'sidebar-tab' : 'theme', b); return; }
      send('cmd:run', it.id, it.arg);
    };
    inp.addEventListener('input', draw);
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        palSel = (palSel + (e.key === 'ArrowDown' ? 1 : -1) + palItems.length) % Math.max(1, palItems.length);
        const rows = list.querySelectorAll('.srow:not(.calc)');
        rows.forEach((r, i) => r.classList.toggle('sel', i === palSel));
        const s = list.querySelector('.srow.sel'); if (s) s.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') { e.preventDefault(); if (palItems[palSel]) run(palItems[palSel]); }
    });
    draw(); inp.focus();
  }

  // ---------- przegląd kart ----------
  async function buildOverview() {
    const p = P.overview; p.replaceChildren();
    const head = el('div', 'ohead');
    const s = el('input', 'osearch'); s.placeholder = 'Szukaj w kartach'; s.spellcheck = false;
    const nb = el('button', 'obtn', IC('plus', 16) + '<span>Nowa karta</span>');
    nb.addEventListener('click', () => { close(); send('tab:new'); });
    head.append(el('div', 'otitle', 'Przegląd kart'), s, nb);
    const grid = el('div', 'ogrid');
    p.append(head, grid);
    const thumbs = await window.api.invoke('overview') || {};
    const draw = () => {
      const q = norm(s.value);
      grid.replaceChildren();
      const st = A.state;
      const order = [...st.tabs.filter((t) => t.pinned), ...st.groups.flatMap((g) => st.tabs.filter((t) => t.group === g.id)), ...st.tabs.filter((t) => !t.pinned && !t.group)];
      let i = 0;
      order.filter((t) => !q || norm(t.title).includes(q) || norm(t.url).includes(q)).forEach((t) => {
        const g = t.group && st.groups.find((x) => x.id === t.group);
        const c = el('div', 'ocard' + (t.id === st.activeId ? ' cur' : '')); c.style.setProperty('--i', String(Math.min(i++, 18)));
        if (g) c.style.setProperty('--gc', g.color);
        const th = el('div', 'othumb');
        if (thumbs[t.id]) { const im = new Image(); im.src = thumbs[t.id]; im.draggable = false; th.append(im); }
        else { th.append(A.letter(A.hostOf(t.url) || t.title)); th.classList.add('nothumb'); }
        const bar = el('div', 'obar');
        bar.append(A.favEl(t.favicon, t.title), txt('span', 'ot', t.title));
        const x = el('button', 'ox', IC('close', 12)); x.title = 'Zamknij kartę';
        x.addEventListener('click', (e) => { e.stopPropagation(); send('tab:close', t.id); c.classList.add('gone'); setTimeout(() => c.remove(), 250); });
        c.append(th, bar, x);
        if (g) c.append(txt('div', 'og', g.name));
        c.addEventListener('click', () => { send('tab:activate', t.id); close(); });
        c.addEventListener('contextmenu', (e) => { e.preventDefault(); send('tab:menu', t.id); });
        grid.append(c);
      });
      if (!grid.children.length) grid.append(txt('div', 'sb-empty', 'Brak pasujących kart'));
    };
    s.addEventListener('input', draw);
    s.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const f = grid.querySelector('.ocard'); if (f) f.click(); } });
    draw(); s.focus();
  }

  // ---------- menu strony ----------
  function buildPageMenu() {
    const p = P.pagemenu; p.replaceChildren();
    const st = A.state, pg = st.page;
    anchor(p, $('pagebtn'), 'left');
    const web = pg.web;
    const head = el('div', 'phead');
    head.append(A.favEl((st.tabs.find((t) => t.id === st.activeId) || {}).favicon, pg.host || 'A'));
    const hb = el('div', 'phb'); hb.append(txt('b', null, pg.host || (st.url ? st.url : 'Nowa karta')), txt('span', null, web ? (pg.secure ? 'Połączenie szyfrowane' : 'Połączenie niezabezpieczone') : 'Strona wewnętrzna'));
    head.append(hb); p.append(head);
    if (web) {
      const z = el('div', 'pzoom');
      const minus = el('button', null, '−'); const plus = el('button', null, '+'); const pct = el('button', 'pct', pg.zoom + '%');
      minus.addEventListener('click', () => { send('cmd:run', 'zoom-out'); bump(-0.5); });
      plus.addEventListener('click', () => { send('cmd:run', 'zoom-in'); bump(0.5); });
      pct.addEventListener('click', () => { send('cmd:run', 'zoom-reset'); lvl = 0; pct.textContent = '100%'; });
      let lvl = pg.zoomLevel || 0;
      const bump = (d) => { lvl = Math.max(-4, Math.min(5, lvl + d)); pct.textContent = Math.round(Math.pow(1.2, lvl) * 100) + '%'; };
      z.append(minus, pct, plus); p.append(z);
    }
    const grid = el('div', 'pgrid');
    const tile = (ic, label, on, fn) => { const b = el('button', 'ptile' + (on ? ' on' : ''), `<span class="pti">${IC(ic, 20)}</span><span>${label}</span>`); b.addEventListener('click', () => { close(); fn(); }); grid.append(b); };
    tile('reader', 'Tryb czytania', pg.reader, () => send('cmd:run', 'reader'));
    tile('moon', 'Ciemna strona', pg.dark, () => send('cmd:run', 'dark'));
    tile('translate', 'Tłumacz', st.translate.on, () => send('translate:toggle'));
    tile('speak', 'Czytaj na głos', pg.speaking, () => send('cmd:run', 'speak'));
    tile('pip', 'Obraz w obrazie', false, () => send('cmd:run', 'pip'));
    tile('split', st.split ? 'Zamknij podział' : 'Podziel widok', !!st.split, () => send('cmd:run', st.split ? 'unsplit' : 'split-new'));
    tile('camera', 'Zrzut ekranu', false, () => send('cmd:run', 'shot-file'));
    tile('file', 'Zapisz jako PDF', false, () => send('cmd:run', 'pdf'));
    tile('glasses', st.inReading ? 'Usuń z listy' : 'Do listy czytelniczej', st.inReading, () => send('cmd:run', 'reading-add'));
    p.append(grid);
    if (pg.web) {
      p.append(txt('div', 'shead', 'Uprawnienia tej witryny'));
      const perms = el('div', 'pperms');
      [['camera', 'Kamera', 'camera'], ['microphone', 'Mikrofon', 'mic'], ['geolocation', 'Lokalizacja', 'pinpoint'], ['notifications', 'Powiadomienia', 'bell']].forEach(([k, label, ic]) => {
        const r = el('div', 'prow'); r.innerHTML = `<span class="pti">${IC(ic, 16)}</span><span class="pl">${label}</span>`;
        const sel = el('select', 'psel'); [['ask', 'Pytaj'], ['allow', 'Zezwalaj'], ['block', 'Blokuj']].forEach(([v, l]) => { const o = el('option'); o.value = v; o.textContent = l; sel.append(o); });
        sel.value = pg.perms[k] || 'ask';
        sel.addEventListener('change', () => { send('cmd:run', 'perm', { kind: k, value: sel.value }); close(); });
        r.append(sel); perms.append(r);
      });
      p.append(perms);
    }
    const foot = el('div', 'pfoot');
    const b1 = el('button', null, 'Ustawienia witryn i prywatności…'); b1.addEventListener('click', () => { close(); send('cmd:run', 'settings', 'permissions'); });
    foot.append(b1); p.append(foot);
  }

  // ---------- udostępnianie ----------
  function buildShare() {
    const p = P.share; p.replaceChildren();
    anchor(p, $('share'), 'right');
    const st = A.state; const web = st.page.web;
    p.append(txt('div', 'shead', 'Udostępnij stronę'));
    const items = [['link', 'Kopiuj link', 'copy-url'], ['copy', 'Kopiuj jako Markdown', 'copy-md'], ['mail', 'Wyślij e-mailem', 'mail-url'], ['glasses', st.inReading ? 'Usuń z listy czytelniczej' : 'Dodaj do listy czytelniczej', 'reading-add'], ['camera', 'Zrzut ekranu → schowek', 'shot-clip'], ['camera', 'Zrzut całej strony → plik', 'shot-full'], ['file', 'Zapisz jako PDF…', 'pdf']];
    items.forEach(([ic, label, id], i) => {
      const b = el('button', 'mrow', `<span class="pti">${IC(ic, 17)}</span><span>${label}</span>`); b.style.setProperty('--i', String(i)); b.disabled = !web;
      b.addEventListener('click', () => { close(); send('cmd:run', id); }); p.append(b);
    });
  }

  // ---------- raport prywatności ----------
  async function buildPrivacy() {
    const p = P.privacy; p.replaceChildren();
    anchor(p, $('shield'), 'right');
    const d = await window.api.invoke('privacy'); if (!d || O.kind !== 'privacy') return;
    const top = el('div', 'rhero');
    top.innerHTML = `<div class="rring"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${'<path d="M12 3 5 5.800v5.700c0 4.300 3 7.600 7 9.500 4-1.900 7-5.200 7-9.500V5.800z"/><path d="m9 12 2.200 2.200L15.500 10"/>'}</svg></div><div><b>${d.pageTotal}</b><span>zablokowanych na tej stronie</span></div>`;
    p.append(top);
    const max = Math.max(1, ...d.daily.map((x) => x.n));
    const chart = el('div', 'rchart');
    d.daily.forEach((x, i) => { const col = el('div', 'rcol'); col.style.setProperty('--h', Math.round((x.n / max) * 100) + '%'); col.style.setProperty('--i', String(i)); col.title = x.d + ': ' + x.n; col.append(el('i'), txt('span', null, new Date(x.d).toLocaleDateString('pl-PL', { weekday: 'narrow' }))); chart.append(col); });
    p.append(txt('div', 'shead', `Ostatnie 7 dni: ${d.week.toLocaleString('pl-PL')} · łącznie ${d.total.toLocaleString('pl-PL')}`), chart);
    p.append(txt('div', 'shead', 'Zablokowane na tej stronie'));
    const list = el('div', 'rlist');
    d.page.forEach((x, i) => { const r = el('div', 'rrow'); r.style.setProperty('--i', String(i)); r.append(txt('span', 'rh', x.host), txt('span', 'rk', x.kind === 'ads' ? 'reklama' : 'tracker'), txt('span', 'rn', String(x.n))); list.append(r); });
    if (!d.page.length) list.append(txt('div', 'rempty', d.enabled ? 'Nic nie zablokowano — ta strona jest czysta.' : 'Blokowanie jest wyłączone.'));
    p.append(list);
    const sw = (label, on, fn) => { const r = el('label', 'rsw'); const i = el('input'); i.type = 'checkbox'; i.checked = on; const s = el('span', 'sl'); r.append(txt('span', null, label), i, s); i.addEventListener('change', () => { fn(); setTimeout(close, 180); }); return r; };
    const sws = el('div', 'rsws');
    sws.append(sw('Blokowanie reklam i trackerów', d.enabled, () => send('cmd:run', 'block-global')));
    if (d.site) sws.append(sw('Blokuj na ' + d.site, !d.siteAllowed, () => send('cmd:run', 'block-site')));
    sws.append(sw('Tylko HTTPS', d.httpsOnly, () => send('cmd:run', 'https-only')));
    p.append(sws);
  }

  // ---------- menu główne (zamiast natywnych „trzech kresek”) ----------
  function buildMainMenu() {
    const p = P.mainmenu; p.replaceChildren();
    anchor(p, $('menu'), 'right');
    const st = A.state; const web = st.page.web;
    const tiles = el('div', 'mtiles');
    [['plus', 'Nowa karta', () => send('tab:new')], ['private', 'Prywatna', () => send('cmd:run', 'new-private')], ['tabs', 'Przegląd', () => setTimeout(() => open('overview'), 30)], ['sidebar', 'Panel', () => send('cmd:run', 'sidebar')]].forEach(([ic, label, fn], i) => {
      const b = el('button', 'mtile', `<span class="pti">${IC(ic, 22)}</span><span>${label}</span>`); b.style.setProperty('--i', String(i));
      b.addEventListener('click', () => { close(); fn(); }); tiles.append(b);
    });
    p.append(tiles);
    let n = 0;
    const list = el('div', 'mlist');
    const sep = () => list.append(el('div', 'msep'));
    const item = (ic, label, key, fn, opts) => {
      const b = el('button', 'mrow'); b.style.setProperty('--i', String(n++));
      b.innerHTML = `<span class="pti">${IC(ic, 17)}</span><span class="ml">${label}</span>` + (opts && opts.badge ? '<i class="mdot"></i>' : '') + (key ? `<kbd class="sk">${key}</kbd>` : '');
      if (opts && opts.disabled) b.disabled = true;
      b.addEventListener('click', () => { if (!(opts && opts.keep)) close(); fn(); });
      list.append(b);
      return b;
    };
    item('bookmark', 'Zakładki', '', () => send('cmd:run', 'sidebar-tab', 'bookmarks'));
    item('glasses', 'Lista czytelnicza', 'Ctrl+Shift+D', () => send('cmd:run', 'sidebar-tab', 'reading'));
    item('history', 'Historia', 'Ctrl+H', () => send('cmd:run', 'history'));
    item('download', 'Pobrane', 'Ctrl+J', () => send('cmd:run', 'downloads'));
    sep();
    item('search', 'Znajdź na stronie', 'Ctrl+F', () => send('cmd:run', 'find'), { disabled: !web });
    item('split', st.split ? 'Zamknij podział widoku' : 'Podziel widok', 'Ctrl+Alt+S', () => send('cmd:run', st.split ? 'unsplit' : 'split-new'));
    item('camera', 'Zrzut ekranu', 'Ctrl+Shift+S', () => send('cmd:run', 'shot-file'), { disabled: !web });
    item('file', 'Zapisz jako PDF…', '', () => send('cmd:run', 'pdf'), { disabled: !web });
    item('copy', 'Drukuj…', 'Ctrl+P', () => send('cmd:run', 'print'), { disabled: !web });
    const z = el('div', 'mzoom');
    let lvl = st.page.zoomLevel || 0;
    const pct = el('button', 'pct', st.page.zoom + '%');
    const bump = (d) => { lvl = Math.max(-4, Math.min(5, lvl + d)); pct.textContent = Math.round(Math.pow(1.2, lvl) * 100) + '%'; };
    const mi = el('button', null, '−'), pl = el('button', null, '+');
    mi.addEventListener('click', () => { send('cmd:run', 'zoom-out'); bump(-0.5); });
    pl.addEventListener('click', () => { send('cmd:run', 'zoom-in'); bump(0.5); });
    pct.addEventListener('click', () => { send('cmd:run', 'zoom-reset'); lvl = 0; pct.textContent = '100%'; });
    z.append(el('span', 'pti', IC('zoom', 17)), txt('span', 'ml', 'Powiększenie'), mi, pct, pl);
    if (web) list.append(z);
    sep();
    item('cmd', 'Paleta poleceń', 'Ctrl+K', () => setTimeout(() => open('palette'), 30));
    item('bookmark', st.bmBar ? 'Ukryj pasek zakładek' : 'Pokaż pasek zakładek', 'Ctrl+Shift+B', () => send('cmd:run', 'bmbar'));
    item('eye', st.ui.focusMode ? 'Wyłącz tryb skupienia' : 'Tryb skupienia', 'Ctrl+Alt+F', () => send('cmd:run', 'focus'));
    item('sidebar', 'Pełny ekran', 'F11', () => send('cmd:run', 'fullscreen'));
    item('layers', 'Narzędzia deweloperskie', 'F12', () => send('cmd:run', 'devtools'), { disabled: !web });
    sep();
    item('gear', 'Ustawienia', 'Ctrl+,', () => send('cmd:run', 'settings'));
    const u = st.update || {};
    const hasUpd = u.state === 'available' || u.state === 'ready';
    item('update', hasUpd ? `Zainstaluj aktualizację ${u.version}` : 'Sprawdź aktualizacje', '', () => send('cmd:run', 'update-check'), { badge: hasUpd });
    item('close', 'Zakończ Float', '', () => send('cmd:run', 'quit'));
    p.append(list);
    p.append(txt('div', 'mver', 'Float ' + (u.current || '')));
  }

  // ---------- teraz odtwarzane ----------
  function buildNowPlaying() {
    const p = P.nowplaying; p.replaceChildren();
    anchor(p, $('nowplaying'), 'right');
    p.append(txt('div', 'shead', 'Teraz odtwarzane'));
    const list = A.state.tabs.filter((t) => t.media);
    if (!list.length) { p.append(txt('div', 'rempty', 'Nic nie gra.')); return; }
    list.forEach((t, i) => {
      const host = A.hostOf(t.url);
      const rich = /(^|\.)(spotify\.com|youtube\.com)$/.test(host);
      const card = el('div', 'npcard' + (t.media === 'playing' ? ' live' : '')); card.style.setProperty('--i', String(i));
      const head = el('div', 'nphead');
      head.append(A.favEl(t.favicon, host || t.title));
      const info = el('div', 'npinfo'); info.append(txt('b', null, t.title), txt('span', null, host + (t.media === 'paused' ? ' · wstrzymano' : '')));
      head.append(info);
      const bars = el('div', 'npbars', '<i></i><i></i><i></i><i></i>'); head.append(bars);
      const ctrl = el('div', 'npctrl');
      const btn = (ic, title, fn, big) => { const b = el('button', big ? 'big' : '', IC(ic, big ? 22 : 18)); b.title = title; b.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); return b; };
      if (rich) ctrl.append(btn('back', 'Poprzedni', () => send('cmd:run', 'media', { id: t.id, action: 'prev' })));
      ctrl.append(btn(t.media === 'playing' ? 'pause' : 'play', t.media === 'playing' ? 'Wstrzymaj' : 'Wznów', () => send('cmd:run', 'media', { id: t.id, action: 'toggle' }), true));
      if (rich) ctrl.append(btn('forward', 'Następny', () => send('cmd:run', 'media', { id: t.id, action: 'next' })));
      ctrl.append(btn(t.muted ? 'mute' : 'speak', t.muted ? 'Włącz dźwięk' : 'Wycisz', () => send('tab:mute', t.id)));
      ctrl.append(btn('tabs2', 'Przejdź do karty', () => { send('tab:activate', t.id); close(); }));
      card.append(head, ctrl); p.append(card);
    });
  }
  A.onState.push(() => { if (O.kind === 'nowplaying' && O.ready) { clearTimeout(A._npT); A._npT = setTimeout(() => { if (O.kind === 'nowplaying') buildNowPlaying(); }, 120); } });

  // ---------- przyciski w pasku ----------
  $('pagebtn').addEventListener('click', () => open('pagemenu'));
  $('share').addEventListener('click', () => open('share'));
  $('shield').addEventListener('click', () => open('privacy'));
  $('overview').addEventListener('click', () => open('overview'));
  $('menu').addEventListener('click', () => open('mainmenu'));
  $('nowplaying').addEventListener('click', () => open('nowplaying'));
  A.open = open;
})();
