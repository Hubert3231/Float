'use strict';
// Pomocnicze funkcje stron wewnętrznych: tworzenie elementów, motyw, komunikacja z aplikacją.
(function () {
  window.$ = (sel, root) => (root || document).querySelector(sel);

  window.h = function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) {
      if (c == null || c === false) continue;
      el.append(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return el;
  };

  function apply(s) {
    const r = document.documentElement;
    r.dataset.theme = s.themeResolved || s.theme;
    r.dataset.fx = s.fx;
    r.style.setProperty('--accent', s.accent);
  }

  window.GB = {
    apply,
    call: (name, arg) => window.gb.call(name, arg),
    // Pobiera ustawienia, stosuje motyw i wywołuje onChange(s) przy każdej zmianie.
    async init(onChange) {
      const s = await window.gb.call('get');
      apply(s);
      onChange(s);
      window.gb.onSettings((n) => { apply(n); onChange(n); });
      return s;
    },
    host(url) { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } },
    when(ts) { return new Date(ts).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' }); },
    bytes(n) {
      if (!n || n < 0) return '—';
      const u = ['B', 'KB', 'MB', 'GB']; let i = 0; let v = n;
      while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
      return (i ? v.toFixed(1) : v) + ' ' + u[i];
    },
    letter(name) {
      const HUES = [8, 28, 48, 150, 175, 200, 225, 255, 285, 320];
      let hsh = 0; for (const c of name) hsh = (hsh * 31 + c.charCodeAt(0)) >>> 0;
      const hue = HUES[hsh % HUES.length];
      const el = h('span', { class: 'letter', text: (name || '?').trim().charAt(0).toUpperCase() });
      el.style.background = `linear-gradient(135deg, hsl(${hue} 80% 66%), hsl(${(hue + 30) % 360} 70% 48%))`;
      return el;
    },
    THEMES: [
      { id: 'auto', name: 'Automatyczny', sub: 'Jasny lub nocny — jak system' },
      { id: 'aurelune', name: 'Aurelune jasny', sub: 'Mleczne szkło, miękkie cienie' },
      { id: 'aurelune-night', name: 'Aurelune nocny', sub: 'Głęboki grafit i poświata' },
      { id: 'crystal', name: 'Kryształ', sub: 'Zaokrąglony, lekko przezroczysty' },
      { id: 'glass-light', name: 'Szkło jasne', sub: 'Przezroczyste, jasne' },
      { id: 'glass-dark', name: 'Szkło ciemne', sub: 'Przezroczyste, ciemne' },
      { id: 'frosted', name: 'Matowe szkło', sub: 'Mleczne, stonowane' },
      { id: 'black', name: 'Czarny', sub: 'Zwykły, bez efektów' },
      { id: 'white', name: 'Biały', sub: 'Zwykły, bez efektów' },
      { id: 'dusk', name: 'Zmierzch', sub: 'Szkło, fiolet i róż' },
      { id: 'ocean', name: 'Ocean', sub: 'Szkło, turkus i błękit' },
      { id: 'forest', name: 'Las', sub: 'Szkło, głęboka zieleń' },
      { id: 'sakura', name: 'Sakura', sub: 'Jasne szkło, róż' },
      { id: 'nord', name: 'Nord', sub: 'Zwykły, chłodny granat' },
      { id: 'mocha', name: 'Mocha', sub: 'Zwykły, ciepły brąz' },
    ],
    ACCENTS: ['#5a67f2', '#2f7cf6', '#9b5cf6', '#e0479e', '#1fa971', '#f08a24', '#e5484d'],
    themeCards(current, onPick) {
      return h('div', { class: 'themes', role: 'radiogroup', 'aria-label': 'Motyw' }, window.GB.THEMES.map((t) => {
        const card = h('button', { class: 'theme-card' + (t.id === current ? ' selected' : ''), 'data-id': t.id, role: 'radio', 'aria-checked': String(t.id === current), onclick: () => onPick(t.id) },
          h('div', { class: 'mini t-' + t.id }, h('div', { class: 'strip' }, h('i'), h('i'), h('i')), h('div', { class: 'bar' }, h('b')), h('div', { class: 'body' })),
          h('span', { class: 'name', text: t.name }),
          h('span', { class: 'sub', text: t.sub }));
        return card;
      }));
    },
    markThemeCards(root, current) {
      root.querySelectorAll('.theme-card').forEach((c) => {
        const on = c.dataset.id === current;
        c.classList.toggle('selected', on);
        c.setAttribute('aria-checked', String(on));
      });
    },
    swatches(current, onPick) {
      return h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Kolor akcentu' }, window.GB.ACCENTS.map((c) => {
        const b = h('button', { class: 'swatch' + (c === current ? ' selected' : ''), 'data-c': c, title: c, 'aria-label': 'Akcent ' + c, onclick: () => onPick(c) });
        b.style.background = c;
        return b;
      }));
    },
    markSwatches(root, current) {
      root.querySelectorAll('.swatch').forEach((b) => b.classList.toggle('selected', b.dataset.c === current));
    },
  };
})();
