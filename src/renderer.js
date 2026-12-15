'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const tabsEl = $('tabs'), urlEl = $('url'), urlbar = $('urlbar'), findInput = $('find-input');
  const send = (...a) => window.api.send(...a);
  const IC = window.IC;

  let state = {
    tabs: [], groups: [], split: null, activeId: null, url: '', canBack: false, canForward: false, loading: false, bookmarked: false, inReading: false, reading: [],
    isPrivate: false, blocked: 0, blockerOn: true, downloads: { total: 0, active: 0 }, findOpen: false, prompt: null, bmBar: false, bookmarks: [],
    translate: { can: false, on: false, busy: false }, page: { web: false, secure: false, zoom: 100, dark: false, reader: false, speaking: false, perms: {} }, tabBar: false,
    ui: { theme: 'float', accent: '#5a67f2', fx: 'full', sidebar: false, sidebarTab: 'tabs', pinned: [], searchName: 'DuckDuckGo', urlDisplay: 'host' },
  };
  window.AUR = { get state() { return state; }, send, $, onState: [] };

  const els = new Map();
  const chips = new Map();
  let pinSig = '';

  // ---------- pomocnicze ----------
  const HUES = [8, 28, 48, 150, 175, 200, 225, 255, 285, 320];
  function hueFor(name) { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; return HUES[h % HUES.length]; }
  const originOf = (u) => { try { return new URL(u).origin; } catch { return ''; } };
  const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  function letter(name) {
    const s = document.createElement('span');
    s.className = 'letter';
    s.textContent = (name || '?').trim().charAt(0).toUpperCase();
    const h = hueFor(name || '');
    s.style.background = `linear-gradient(135deg, hsl(${h} 80% 66%), hsl(${(h + 30) % 360} 70% 48%))`;
    return s;
  }
  function favEl(src, name, cls) {
    if (src) {
      const img = Object.assign(document.createElement('img'), { src, alt: '', draggable: false });
      if (cls) img.className = cls;
      img.onerror = () => img.replaceWith(letter(name));
      return img;
    }
    return letter(name);
  }
  window.AUR.letter = letter; window.AUR.favEl = favEl; window.AUR.hostOf = hostOf;
  const fillIcons = (r) => window.fillIcons(r);
  const icon = (name, size) => { const s = document.createElement('span'); s.className = 'ico'; s.innerHTML = IC(name, size); return s; };
  window.AUR.icon = icon;

  // ---------- karty ----------
  let noClickUntil = 0;
  function attachDrag(el, id) {
    let d = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      d = { x: e.clientX, on: false, pid: e.pointerId };
    });
    el.addEventListener('pointermove', (e) => {
      if (!d) return;
      const dx = e.clientX - d.x;
      if (!d.on) {
        if (Math.abs(dx) < 6) return;
        const list = [...tabsEl.querySelectorAll('.tab:not(.leaving):not(.hidden-by-group)')];
        d.list = list;
        d.from = list.indexOf(el);
        d.rects = list.map((t) => { const r = t.getBoundingClientRect(); return { l: r.left, w: r.width }; });
        d.pinned = state.tabs.filter((t) => t.pinned).length;
        d.own = state.tabs.find((t) => t.id === id);
        d.on = true;
        try { el.setPointerCapture(d.pid); } catch { /* ignoruj */ }
        el.classList.add('dragging');
        tabsEl.classList.add('reordering');
      }
      const first = d.rects[0].l, last = d.rects[d.rects.length - 1];
      const mine = d.rects[d.from];
      const mv = Math.max(first - mine.l, Math.min(last.l + last.w - mine.w - mine.l, dx));
      el.style.transform = 'translateX(' + mv + 'px)';
      const center = mine.l + mine.w / 2 + mv;
      let target = 0;
      d.rects.forEach((r, i) => { if (i !== d.from && r.l + r.w / 2 < center) target++; });
      const lo = d.own && d.own.pinned ? 0 : d.pinned;
      const hi = d.own && d.own.pinned ? d.pinned - 1 : d.list.length - 1;
      target = Math.max(lo, Math.min(hi, target));
      d.target = target;
      const shift = mine.w + 4;
      d.list.forEach((t, i) => {
        if (i === d.from) return;
        let x = 0;
        if (d.from < target && i > d.from && i <= target) x = -shift;
        else if (d.from > target && i >= target && i < d.from) x = shift;
        t.style.transform = x ? 'translateX(' + x + 'px)' : '';
      });
    });
    const end = () => {
      if (!d) return;
      const cur = d; d = null;
      if (!cur.on) return;
      noClickUntil = Date.now() + 250;
      tabsEl.classList.add('notrans');
      cur.list.forEach((t) => { t.style.transform = ''; });
      el.classList.remove('dragging');
      if (cur.target !== cur.from) send('tab:move', id, cur.target);
      requestAnimationFrame(() => requestAnimationFrame(() => { tabsEl.classList.remove('notrans', 'reordering'); }));
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  function createTabEl(id) {
    const el = document.createElement('div');
    el.className = 'tab enter';
    el.dataset.id = String(id);
    el.addEventListener('animationend', () => el.classList.remove('enter'), { once: true });
    el.setAttribute('role', 'tab');
    const spin = Object.assign(document.createElement('span'), { className: 'spin' });
    const img = Object.assign(document.createElement('img'), { className: 'fav', alt: '', draggable: false });
    const ph = Object.assign(document.createElement('span'), { className: 'fav ph' });
    const title = Object.assign(document.createElement('span'), { className: 'title' });
    const audio = Object.assign(document.createElement('button'), { className: 'audio', title: 'Wycisz / włącz dźwięk' });
    const close = Object.assign(document.createElement('button'), { className: 'close', title: 'Zamknij kartę' });
    close.setAttribute('aria-label', 'Zamknij kartę');
    close.innerHTML = IC('close', 11);
    el.append(spin, img, ph, title, audio, close);
    el._r = { spin, img, ph, title, audio, favSrc: '', bad: false };
    img.onerror = () => { el._r.bad = true; img.hidden = true; ph.hidden = false; };
    close.addEventListener('click', (e) => { e.stopPropagation(); send('tab:close', id); });
    audio.addEventListener('click', (e) => { e.stopPropagation(); send('tab:mute', id); });
    el.addEventListener('click', () => { if (Date.now() < noClickUntil) return; send('tab:activate', id); });
    el.addEventListener('auxclick', (e) => { if (e.button === 1) { e.preventDefault(); send('tab:close', id); } });
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); send('tab:menu', id); });
    attachDrag(el, id);
    return el;
  }

  function updateTabEl(el, t) {
    const r = el._r;
    const isActive = t.id === state.activeId;
    el.classList.toggle('active', isActive);
    el.classList.toggle('pinned', !!t.pinned);
    el.classList.toggle('private', !!t.private);
    el.classList.toggle('asleep', !!t.asleep);
    el.setAttribute('aria-selected', String(isActive));
    const g = t.group && state.groups.find((x) => x.id === t.group);
    el.classList.toggle('ingroup', !!g);
    if (g) el.style.setProperty('--gc', g.color); else el.style.removeProperty('--gc');
    el.classList.toggle('hidden-by-group', !!(g && g.collapsed && !isActive));
    if (el.title !== t.title) el.title = t.title;
    if (r.title.textContent !== t.title) r.title.textContent = t.title;
    r.spin.hidden = !t.loading;
    if (t.favicon !== r.favSrc) { r.favSrc = t.favicon; r.bad = false; if (t.favicon) r.img.src = t.favicon; else r.img.removeAttribute('src'); }
    const showImg = !t.loading && !!t.favicon && !r.bad;
    r.img.hidden = !showImg;
    r.ph.hidden = t.loading || showImg;
    const showAudio = !!(t.audible || t.muted);
    r.audio.hidden = !showAudio;
    if (showAudio) r.audio.innerHTML = IC(t.muted ? 'mute' : 'speak', 11);
  }

  function chipEl(g) {
    let c = chips.get(g.id);
    if (!c) {
      c = document.createElement('div');
      c.className = 'gchip'; c.dataset.gid = g.id;
      c.innerHTML = '<i>▾</i><span></span>';
      c.addEventListener('click', () => send('group:collapse', g.id));
      c.addEventListener('contextmenu', (e) => { e.preventDefault(); send('group:menu', g.id); });
      c.addEventListener('dblclick', () => renameGroup(c, g.id));
      chips.set(g.id, c);
    }
    c.style.setProperty('--gc', g.color);
    c.classList.toggle('collapsed', !!g.collapsed);
    const sp = c.querySelector('span');
    if (sp && sp.textContent !== g.name) sp.textContent = g.name;
    return c;
  }
  function renameGroup(chip, id) {
    const g = state.groups.find((x) => x.id === id); if (!g) return;
    const sp = chip.querySelector('span'); if (!sp) return;
    const input = document.createElement('input');
    input.className = 'bm-edit'; input.value = g.name; input.maxLength = 28; input.style.width = '96px';
    sp.replaceWith(input); input.focus(); input.select();
    let done = false;
    const fin = (save) => {
      if (done) return; done = true;
      const v = input.value.trim();
      if (save && v && v !== g.name) send('group:rename', id, v);
      const s2 = document.createElement('span'); s2.textContent = v && save ? v : g.name; input.replaceWith(s2);
    };
    input.addEventListener('click', (e) => e.stopPropagation());
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') fin(true); else if (e.key === 'Escape') fin(false); e.stopPropagation(); });
    input.addEventListener('blur', () => fin(true));
  }

  function syncTabs() {
    const ids = new Set(state.tabs.map((t) => t.id));
    for (const [id, el] of els) {
      if (!ids.has(id)) {
        els.delete(id);
        el.classList.add('leaving');
        setTimeout(() => el.remove(), 300);
      }
    }
    const gids = new Set(state.groups.map((g) => g.id));
    for (const [id, c] of chips) if (!gids.has(id)) { c.remove(); chips.delete(id); }
    const desired = [];
    const seenGroup = new Set();
    state.tabs.forEach((t) => {
      let el = els.get(t.id);
      if (!el) { el = createTabEl(t.id); els.set(t.id, el); }
      updateTabEl(el, t);
      if (t.group && !seenGroup.has(t.group)) {
        seenGroup.add(t.group);
        const g = state.groups.find((x) => x.id === t.group);
        if (g) desired.push(chipEl(g));
      }
      desired.push(el);
    });
    let cursor = tabsEl.firstChild;
    for (const n of desired) {
      while (cursor && cursor !== n && cursor.classList && cursor.classList.contains('leaving')) cursor = cursor.nextSibling;
      if (cursor === n) { cursor = cursor.nextSibling; continue; }
      tabsEl.insertBefore(n, cursor);
    }
    requestAnimationFrame(markNarrow);
  }
  function markNarrow() {
    tabsEl.querySelectorAll('.tab').forEach((el) => el.classList.toggle('tiny', el.getBoundingClientRect().width < 92));
  }

  // ---------- panel boczny ----------
  const SB_TABS = [['tabs', 'tabs2'], ['bookmarks', 'bookmark'], ['reading', 'glasses'], ['history', 'history']];
  let sbSig = '';
  let sbSearch = '';
  let sbData = { bookmarks: [], history: [] };
  let sbFetchSig = '';

  function buildSegs() {
    document.querySelectorAll('.sbseg').forEach((b) => {
      const pair = SB_TABS.find((x) => x[0] === b.dataset.sb);
      b.innerHTML = IC(pair[1], 17);
      b.addEventListener('click', () => { sbSearch = ''; sbSig = ''; send('sidebar:tab', b.dataset.sb); });
    });
  }

  function row(opts) {
    const b = document.createElement('div');
    b.className = 'sb-row' + (opts.cls ? ' ' + opts.cls : '');
    b.style.setProperty('--i', String(opts.i || 0));
    b.tabIndex = 0;
    if (opts.dot) { const d = document.createElement('span'); d.className = 'gd'; d.style.setProperty('--gc', opts.dot); b.append(d); }
    b.append(favEl(opts.favicon, opts.title || opts.sub || '?'));
    const t = document.createElement('span'); t.className = 't'; t.textContent = opts.title; b.append(t);
    if (opts.sub) { const s = document.createElement('span'); s.className = 'sub'; s.textContent = opts.sub; b.append(s); }
    if (opts.onX) {
      const x = document.createElement('button'); x.className = 'x'; x.innerHTML = IC('close', 11); x.title = 'Usuń';
      x.addEventListener('click', (e) => { e.stopPropagation(); opts.onX(); });
      b.append(x);
    }
    b.addEventListener('click', opts.onClick);
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter') opts.onClick(e); });
    if (opts.onMenu) b.addEventListener('contextmenu', (e) => { e.preventDefault(); opts.onMenu(); });
    if (opts.title2) b.title = opts.title2;
    return b;
  }
  const empty = (iconName, text) => {
    const d = document.createElement('div'); d.className = 'sb-empty';
    d.innerHTML = `<div class="big">${IC(iconName, 26)}</div>`;
    const p = document.createElement('div'); p.textContent = text; d.append(p);
    return d;
  };
  const section = (title, btn) => {
    const d = document.createElement('div'); d.className = 'sb-sec';
    const s = document.createElement('span'); s.textContent = title; d.append(s);
    if (btn) { const b = document.createElement('button'); b.innerHTML = IC(btn.icon, 14); b.title = btn.title; b.addEventListener('click', btn.fn); d.append(b); }
    return d;
  };

  function searchBox(ph, onInput) {
    const i = document.createElement('input');
    i.className = 'sb-search'; i.placeholder = ph; i.value = sbSearch; i.spellcheck = false;
    i.addEventListener('input', () => { sbSearch = i.value; onInput(); });
    return i;
  }

  async function renderSidebar() {
    const u = state.ui;
    document.querySelectorAll('.sbseg').forEach((b) => b.classList.toggle('on', b.dataset.sb === u.sidebarTab));
    if (!u.sidebar) return;
    const body = $('sb-body');
    const tab = u.sidebarTab;
    const cur = originOf(state.url);
    let sig;
    if (tab === 'tabs') sig = JSON.stringify([state.tabs.map((t) => [t.id, t.title, t.favicon, t.group, t.pinned]), state.groups, state.activeId, u.pinned, cur]);
    else if (tab === 'bookmarks') sig = JSON.stringify([state.bookmarks, sbSearch]);
    else if (tab === 'reading') sig = JSON.stringify([state.reading, state.inReading]);
    else sig = JSON.stringify([state.url, sbSearch, tab]);
    sig = tab + sig;
    if (sig === sbSig) return;
    sbSig = sig;
    const scroll = body.scrollTop;
    const kids = [];
    if (tab === 'tabs') {
      kids.push(section('Ulubione', { icon: 'plus', title: 'Przypnij bieżącą stronę', fn: () => send('pinned:add') }));
      const grid = document.createElement('div'); grid.className = 'sb-fav';
      u.pinned.forEach((p, i) => {
        const b = document.createElement('button'); b.className = 'fav-tile' + (originOf(p.url) === cur ? ' current' : ''); b.title = p.name; b.style.setProperty('--i', String(i));
        b.append(favEl(p.icon, p.name));
        b.addEventListener('click', () => send('pinned:open', p.id));
        b.addEventListener('contextmenu', (e) => { e.preventDefault(); send('pinned:menu', p.id); });
        grid.append(b);
      });
      if (!u.pinned.length) { const d = document.createElement('div'); d.className = 'sb-empty'; d.style.gridColumn = '1/-1'; d.style.padding = '10px'; d.textContent = 'Przypnij ulubione strony przyciskiem „+”.'; grid.append(d); }
      kids.push(grid);
      kids.push(section('Karty', { icon: 'group', title: 'Nowa grupa z bieżącej karty', fn: () => send('group:assign', state.activeId, 'new') }));
      let i = 0;
      const mk = (t) => row({
        title: t.title, favicon: t.favicon, i: i++, cls: t.id === state.activeId ? 'active' : '', dot: t.group ? (state.groups.find((g) => g.id === t.group) || {}).color : null,
        onClick: () => send('tab:activate', t.id), onX: () => send('tab:close', t.id), onMenu: () => send('tab:menu', t.id),
      });
      const loose = state.tabs.filter((t) => !t.group);
      loose.forEach((t) => kids.push(mk(t)));
      state.groups.forEach((g) => {
        const wrap = document.createElement('div'); wrap.className = 'sb-group';
        const h = document.createElement('div'); h.className = 'sb-group-h'; h.style.setProperty('--gc', g.color);
        h.innerHTML = `<span class="gd"></span><span class="n"></span><span class="sub"></span>`;
        h.querySelector('.n').textContent = g.name;
        const cnt = state.tabs.filter((t) => t.group === g.id).length;
        h.querySelector('.sub').textContent = String(cnt);
        h.addEventListener('click', () => send('group:collapse', g.id));
        h.addEventListener('contextmenu', (e) => { e.preventDefault(); send('group:menu', g.id); });
        h.addEventListener('dblclick', () => {
          const n = h.querySelector('.n'); const input = document.createElement('input'); input.value = g.name; input.maxLength = 28; n.replaceWith(input); input.focus(); input.select();
          let done = false; const fin = (s) => { if (done) return; done = true; if (s && input.value.trim()) send('group:rename', g.id, input.value.trim()); };
          input.addEventListener('click', (e) => e.stopPropagation()); input.addEventListener('keydown', (e) => { if (e.key === 'Enter') fin(true); else if (e.key === 'Escape') fin(false); e.stopPropagation(); }); input.addEventListener('blur', () => fin(true));
        });
        wrap.append(h);
        if (!g.collapsed) state.tabs.filter((t) => t.group === g.id).forEach((t) => wrap.append(mk(t)));
        kids.push(wrap);
      });
      if (!state.tabs.length) kids.push(empty('tabs2', 'Brak otwartych kart'));
    } else if (tab === 'bookmarks') {
      kids.push(searchBox('Szukaj w zakładkach', () => { sbSig = ''; renderSidebar(); }));
      const q = sbSearch.toLowerCase();
      const list = (sbData.bookmarks.length ? sbData.bookmarks : state.bookmarks).filter((b) => !q || (b.title || '').toLowerCase().includes(q) || b.url.toLowerCase().includes(q));
      list.slice(0, 200).forEach((b, i) => kids.push(row({ title: b.title || b.url, sub: hostOf(b.url), i: Math.min(i, 14), favicon: '', onClick: (e) => send('bm:open', b.url, e && (e.ctrlKey || e.metaKey)), onX: () => send('bm:remove', b.url), onMenu: () => send('bm:menu', b.url), title2: b.url })));
      if (!list.length) kids.push(empty('bookmark', q ? 'Brak wyników' : 'Zakładki pojawią się tutaj. Dodasz je gwiazdką w pasku adresu (Ctrl+D).'));
    } else if (tab === 'reading') {
      const add = document.createElement('button'); add.className = 'sb-btn';
      add.innerHTML = IC('plus', 16) + `<span>${state.inReading ? 'Usuń bieżącą stronę z listy' : 'Dodaj bieżącą stronę'}</span>`;
      add.addEventListener('click', () => send('cmd:run', 'reading-add'));
      kids.push(add);
      state.reading.forEach((r, i) => kids.push(row({ title: r.title || r.url, sub: hostOf(r.url), favicon: r.favicon, i: Math.min(i, 14), cls: r.read ? '' : 'unread', onClick: () => send('reading:open', r.id), onX: () => send('reading:remove', r.id), onMenu: () => send('reading:toggle', r.id), title2: r.url + '\nPrawy przycisk: oznacz jako przeczytane / nieprzeczytane' })));
      if (!state.reading.length) kids.push(empty('glasses', 'Zapisuj artykuły na później: Ctrl+Shift+D. Przeczytasz je, kiedy będziesz miał chwilę.'));
    } else {
      kids.push(searchBox('Szukaj w historii', () => { sbSig = ''; renderSidebar(); }));
      const items = await window.api.invoke('history', sbSearch) || [];
      if (sbSig !== tab + sig.slice(tab.length)) return;
      let lastDay = '';
      items.slice(0, 120).forEach((h, i) => {
        const day = new Date(h.time).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
        if (day !== lastDay) { lastDay = day; kids.push(section(day)); }
        kids.push(row({ title: h.title || h.url, sub: hostOf(h.url), favicon: '', i: Math.min(i, 12), onClick: (e) => send('bm:open', h.url, e && (e.ctrlKey || e.metaKey)), title2: h.url }));
      });
      if (!items.length) kids.push(empty('history', sbSearch ? 'Brak wyników' : 'Historia jest pusta'));
    }
    const hadFocus = document.activeElement && document.activeElement.classList.contains('sb-search');
    body.replaceChildren(...kids);
    body.scrollTop = scroll;
    if (hadFocus) { const si = body.querySelector('.sb-search'); if (si) { si.focus(); si.setSelectionRange(si.value.length, si.value.length); } }
    if (tab === 'bookmarks' && sbFetchSig !== JSON.stringify(state.bookmarks)) {
      sbFetchSig = JSON.stringify(state.bookmarks);
      window.api.invoke('bookmarks').then((all) => { if (all) { sbData.bookmarks = all; if (state.ui.sidebarTab === 'bookmarks') { sbSig = ''; renderSidebar(); } } });
    }
  }

  // ---------- powiadomienia i pytania o uprawnienia ----------
  let promptId = 0;
  function renderPrompt() {
    const bar = $('promptbar');
    const p = state.prompt;
    if (!p) { bar.hidden = true; promptId = 0; return; }
    if (p.id === promptId) return;
    promptId = p.id;
    bar.hidden = false;
    const ico = document.createElement('span'); ico.className = 'pb-ico'; ico.innerHTML = IC(p.icon === 'permission' ? 'shield' : 'info', 20);
    const text = document.createElement('div'); text.className = 'pb-text';
    const b = document.createElement('b'); b.textContent = p.text; text.append(b);
    if (p.detail) { const d = document.createElement('span'); d.textContent = p.detail; text.append(d); }
    const kids = [ico, text];
    let box = null;
    if (p.checkbox) {
      const lab = document.createElement('label'); lab.className = 'pb-check';
      box = document.createElement('input'); box.type = 'checkbox'; box.checked = !!p.checkbox.checked;
      lab.append(box, document.createTextNode(p.checkbox.label)); kids.push(lab);
    }
    const btns = document.createElement('div'); btns.className = 'pb-btns';
    p.buttons.forEach((bt) => {
      const el = document.createElement('button'); el.className = 'pb-btn' + (bt.primary ? ' primary' : ''); el.textContent = bt.label;
      el.addEventListener('click', () => send('prompt:answer', p.id, bt.id, box ? box.checked : false));
      btns.append(el);
    });
    kids.push(btns);
    bar.replaceChildren(...kids);
    bar.classList.remove('in'); void bar.offsetWidth; bar.classList.add('in');
    const first = btns.querySelector('.primary') || btns.firstChild;
    if (first) first.focus();
  }

  // ---------- pasek zakładek ----------
  function editBookmark(el, b) {
    const input = document.createElement('input');
    input.className = 'bm-edit'; input.value = b.title; input.maxLength = 200;
    const t = el.querySelector('.bm-t'); if (!t) return;
    t.replaceWith(input); input.focus(); input.select();
    let done = false;
    const finish = (save) => {
      if (done) return; done = true;
      const v = input.value.trim();
      if (save && v && v !== b.title) send('bm:rename', b.url, v);
      bmSig = ''; renderBookmarks();
    };
    input.addEventListener('click', (e) => e.stopPropagation());
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); e.stopPropagation(); });
    input.addEventListener('blur', () => finish(true));
  }
  if (window.api.onBmEdit) window.api.onBmEdit((url) => { const el = [...document.querySelectorAll('#bmbar .bm')].find((x) => x.dataset.url === url); const b = state.bookmarks.find((x) => x.url === url); if (el && b) editBookmark(el, b); });
  let bmSig = '';
  function renderBookmarks() {
    const bar = $('bmbar');
    bar.hidden = !state.bmBar;
    const sig = state.bmBar + JSON.stringify(state.bookmarks);
    if (sig === bmSig) return;
    bmSig = sig;
    if (!state.bmBar) return;
    if (!state.bookmarks.length) {
      const hint = document.createElement('span'); hint.className = 'bm-hint';
      hint.textContent = 'Zakładki pojawią się tutaj — dodaj stronę gwiazdką w pasku adresu (Ctrl+D).';
      bar.replaceChildren(hint); return;
    }
    bar.replaceChildren(...state.bookmarks.map((b) => {
      const el = document.createElement('button'); el.className = 'bm no-drag'; el.title = b.title + '\n' + b.url;
      const ico = letter(hostOf(b.url) || b.title); ico.classList.add('bm-ico');
      const t = document.createElement('span'); t.className = 'bm-t'; t.textContent = b.title;
      el.append(ico, t);
      el.addEventListener('click', (e) => send('bm:open', b.url, e.ctrlKey || e.metaKey));
      el.addEventListener('auxclick', (e) => { if (e.button === 1) { e.preventDefault(); send('bm:open', b.url, true); } });
      el.addEventListener('contextmenu', (e) => { e.preventDefault(); send('bm:menu', b.url); });
      el.dataset.url = b.url;
      el.addEventListener('dblclick', () => editBookmark(el, b));
      return el;
    }));
  }

  // ---------- pasek adresu ----------
  function displayText() {
    const u = state.url;
    if (!u) return '';
    if (state.ui.urlDisplay === 'full' || !/^https?:/i.test(u)) return u;
    return hostOf(u) || u;
  }
  let progTimer = null, progKey = '';
  function updateProgress() {
    const key = state.activeId + ':' + state.loading;
    if (key === progKey) return;
    progKey = key;
    clearInterval(progTimer);
    const prog = $('prog');
    if (state.loading) {
      urlbar.classList.add('loading');
      let p = 0.08; prog.style.setProperty('--p', String(p));
      progTimer = setInterval(() => { p += (0.9 - p) * 0.1; prog.style.setProperty('--p', p.toFixed(3)); }, 280);
    } else if (urlbar.classList.contains('loading')) {
      prog.style.setProperty('--p', '1');
      setTimeout(() => { if (!state.loading) { urlbar.classList.remove('loading'); prog.style.setProperty('--p', '0'); } }, 420);
    }
  }

  let toastTimer = null;
  function showToast(text, ic) {
    const t = $('utoast');
    $('ut-tx').textContent = text;
    const map = { reading: 'glasses', moon: 'moon', camera: 'camera', file: 'file', link: 'link', speak: 'speak', split: 'split', trash: 'trash', tabs: 'tabs', info: 'info', copy: 'copy' };
    $('ut-ic').innerHTML = IC(map[ic] || 'check', 17);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }
  window.AUR.toast = showToast;

  // ---------- render ----------
  function applyUi() {
    const u = state.ui;
    root.dataset.theme = u.theme;
    root.dataset.fx = u.fx;
    document.body.dataset.tabstyle = u.tabStyle || 'round';
    root.style.setProperty('--accent', u.accent);
    document.body.dataset.sidebar = u.sidebar ? 'on' : 'off';
    document.body.dataset.tabbar = state.tabBar ? 'on' : 'off';
    document.body.dataset.density = u.density || 'normal';
    document.body.dataset.corner = u.corner || 'soft';
    document.body.dataset.tabw = u.tabWidth || 'normal';
    document.body.dataset.side = u.sidebarSide || 'left';
    root.style.setProperty('--toolbar-h', ({ compact: 46, normal: 52, comfy: 58 }[u.density] || 52) + 'px');
    if (u.glass && u.fx === 'full' && Number.isFinite(u.blurAmount)) root.style.setProperty('--blur', u.blurAmount + 'px');
    else root.style.removeProperty('--blur');
  }

  let lastBlocked = 0;
  function render() {
    applyUi();
    document.body.dataset.private = state.isPrivate ? '1' : '0';
    syncTabs();
    renderSidebar();
    renderPrompt();
    renderBookmarks();
    $('back').disabled = !state.canBack;
    $('forward').disabled = !state.canForward;
    $('ic-reload').hidden = state.loading;
    $('ic-stop').hidden = !state.loading;
    $('reload').title = state.loading ? 'Zatrzymaj' : 'Odśwież (F5)';
    updateProgress();
    $('star').classList.toggle('on', state.bookmarked);
    $('star').disabled = !/^https?:/i.test(state.url);
    $('star').title = state.bookmarked ? 'Usuń zakładkę (Ctrl+D)' : 'Dodaj zakładkę (Ctrl+D)';

    const tr = $('translate');
    tr.hidden = !state.translate.can;
    tr.classList.toggle('on', state.translate.on);
    tr.classList.toggle('busy', state.translate.busy);
    const rd = $('reader');
    rd.hidden = !state.page.web;
    rd.classList.toggle('on', !!state.page.reader);
    const sh = $('shield');
    sh.classList.toggle('on', state.blockerOn);
    sh.classList.toggle('off', !state.blockerOn);
    sh.title = state.blockerOn ? `Raport prywatności — zablokowano ${state.blocked}` : 'Blokowanie reklam i trackerów jest wyłączone';
    const showBadge = state.blockerOn && state.blocked > 0;
    $('badge').hidden = !showBadge;
    $('badge').textContent = state.blocked > 99 ? '99+' : String(state.blocked);
    if (state.blocked > lastBlocked && showBadge) { sh.classList.remove('bump'); void sh.offsetWidth; sh.classList.add('bump'); }
    lastBlocked = state.blocked;

    const np = $('nowplaying');
    np.hidden = !state.tabs.some((t) => t.media);
    np.classList.toggle('live', state.tabs.some((t) => t.media === 'playing'));
    const dl = $('dl');
    dl.hidden = state.downloads.total === 0;
    dl.classList.toggle('busy', state.downloads.active > 0);

    const web = /^https?:/i.test(state.url);
    const secure = /^https:/i.test(state.url);
    $('ic-lock').hidden = !(web && secure) || state.isPrivate;
    $('ic-warn').hidden = !(web && !secure) || state.isPrivate;
    $('ic-search').hidden = web || state.isPrivate;
    $('ic-private').hidden = !state.isPrivate;
    $('split-x').hidden = !(state.split && (state.split.a === state.activeId || state.split.b === state.activeId));
    urlEl.placeholder = state.isPrivate ? 'Karta prywatna — szukaj lub wpisz adres' : `Szukaj w ${state.ui.searchName} lub wpisz adres`;
    if (document.activeElement !== urlEl) urlEl.value = displayText();

    const fb = $('findbar');
    if (fb.hidden === state.findOpen) { fb.hidden = !state.findOpen; if (!state.findOpen) $('find-count').textContent = ''; }
    window.AUR.onState.forEach((fn) => fn(state));
  }

  // ---------- zdarzenia ----------
  $('back').addEventListener('click', () => send('nav:back'));
  $('forward').addEventListener('click', () => send('nav:forward'));
  $('reload').addEventListener('click', () => send(state.loading ? 'nav:stop' : 'nav:reload'));
  $('translate').addEventListener('click', () => send('translate:toggle'));
  $('reader').addEventListener('click', () => send('cmd:run', 'reader'));
  $('star').addEventListener('click', () => send('bookmark:toggle'));
  $('newtab').addEventListener('click', () => send('tab:new'));
  $('newtab-top').addEventListener('click', () => send('tab:new'));
  $('sb-new').addEventListener('click', () => send('tab:new'));
  $('dl').addEventListener('click', () => send('tab:open', 'float://library#downloads'));
  $('sb-toggle').addEventListener('click', () => send('cmd:run', 'sidebar'));
  $('sb-settings').addEventListener('click', () => send('settings:open'));
  $('split-x').addEventListener('click', () => send('cmd:run', 'unsplit'));

  tabsEl.addEventListener('wheel', (e) => {
    const n = state.tabs.length; if (n < 2) return;
    const i = state.tabs.findIndex((t) => t.id === state.activeId);
    send('tab:activate', state.tabs[(i + (e.deltaY > 0 ? 1 : -1) + n) % n].id);
  }, { passive: true });

  // szukanie na stronie
  let lastQuery = '';
  findInput.addEventListener('input', () => { lastQuery = findInput.value; send('find:query', lastQuery, ''); if (!lastQuery) $('find-count').textContent = ''; });
  findInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); send('find:query', findInput.value, e.shiftKey ? 'back' : 'fwd'); }
    else if (e.key === 'Escape') send('find:close');
  });
  $('find-next').addEventListener('click', () => send('find:query', findInput.value, 'fwd'));
  $('find-prev').addEventListener('click', () => send('find:query', findInput.value, 'back'));
  $('find-close').addEventListener('click', () => send('find:close'));
  window.api.onFindOpen(() => { findInput.focus(); findInput.select(); });
  window.api.onFindResult((r) => {
    $('find-count').textContent = findInput.value ? (r.matches ? `${r.active} z ${r.matches}` : 'Brak wyników') : '';
    findInput.classList.toggle('none', !!findInput.value && !r.matches);
  });

  // podświetlenie śledzące kursor
  document.addEventListener('pointermove', (e) => {
    const g = e.target.closest && e.target.closest('.glow');
    if (!g) return;
    const r = g.getBoundingClientRect();
    g.style.setProperty('--mx', (e.clientX - r.left) + 'px');
    g.style.setProperty('--my', (e.clientY - r.top) + 'px');
  }, { passive: true });

  window.addEventListener('resize', () => requestAnimationFrame(markNarrow));
  window.api.onState((s) => { state = s; render(); });
  window.api.onToast((t) => showToast(t.text, t.icon));
  window.api.onFocusUrl(() => { urlEl.focus(); urlEl.select(); });
  window.api.getInfo().then((info) => { if (!info || !info.material) document.body.classList.add('no-material'); });
  buildSegs();
  fillIcons();
  render();
})();
