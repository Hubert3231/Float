'use strict';
(() => {
  const pad = (n) => String(n).padStart(2, '0');
  let H = { clock: true, seconds: false, hour12: false, date: true, greeting: false, name: '' };
  function tick() {
    const d = new Date();
    let hh = d.getHours();
    let suffix = '';
    if (H.hour12) { suffix = hh >= 12 ? ' PM' : ' AM'; hh = hh % 12 || 12; }
    $('#clock').textContent = (H.hour12 ? String(hh) : pad(hh)) + ':' + pad(d.getMinutes()) + (H.seconds ? ':' + pad(d.getSeconds()) : '') + suffix;
    $('#date').textContent = d.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
    const g = d.getHours();
    const hi = g < 5 ? 'Dobranoc' : g < 12 ? 'Dzień dobry' : g < 18 ? 'Miłego popołudnia' : 'Dobry wieczór';
    $('#greet').textContent = hi + (H.name ? ', ' + H.name : '') + '!';
  }
  let timer = null;
  function schedule() { clearInterval(timer); tick(); timer = setInterval(tick, H.seconds ? 1000 : 10000); }
  schedule();

  let bookmarks = [];

  $('#f').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#q').value.trim();
    if (v) GB.call('open', v);
  });
  $('#wp-pick').addEventListener('click', async () => { const u = await GB.call('wallpaper:pick'); if (u) { wpLoaded = true; document.documentElement.style.setProperty('--wp-img', 'url("' + u + '")'); document.documentElement.dataset.wp = 'custom'; } });
  $('#settings').addEventListener('click', () => GB.call('openTab', 'float://settings'));

  function tile(name, url, icon) {
    const visual = icon
      ? h('img', { src: icon, alt: '', draggable: 'false' })
      : GB.letter(name);
    const t = h('button', { class: 'tile', title: url, onclick: () => GB.call('open', url) }, visual, h('span', { class: 'n', text: name }));
    const img = t.querySelector('img');
    if (img) img.addEventListener('error', () => img.replaceWith(GB.letter(name)));
    return t;
  }

  const QA = [['search', 'Paleta poleceń', 'Ctrl+K', ['ui', 'palette']], ['tabs', 'Przegląd kart', 'Ctrl+Shift+\\', ['ui', 'overview']], ['private', 'Karta prywatna', 'Ctrl+Shift+N', ['run', 'new-private']], ['history', 'Historia', 'Ctrl+H', ['run', 'history']], ['download', 'Pobrane', 'Ctrl+J', ['run', 'downloads']], ['gear', 'Ustawienia', 'Ctrl+,', ['run', 'settings']]];
  $('#qa').replaceChildren(...QA.map(([ic, label, key, act], i) => {
    const b = h('button', { class: 'qb', onclick: () => GB.call(act[0] === 'ui' ? 'uiOpen' : 'run', act[1]) }, h('span', { class: 'ico', 'data-i': ic, 'data-s': '17' }), h('span', { class: 'ql', text: label }), h('kbd', { text: key }));
    b.style.setProperty('--i', String(i));
    return b;
  }));
  if (window.fillIcons) window.fillIcons();
  document.querySelectorAll('.nc-ico[data-i]').forEach((e) => { e.classList.add('ico'); e.dataset.s = '16'; });
  if (window.fillIcons) window.fillIcons();
  document.addEventListener('pointermove', (e) => {
    const t = e.target.closest && e.target.closest('.tile');
    if (!t) return;
    const r = t.getBoundingClientRect();
    t.style.setProperty('--rx', (((e.clientY - r.top) / r.height - 0.5) * -10).toFixed(1) + 'deg');
    t.style.setProperty('--ry', (((e.clientX - r.left) / r.width - 0.5) * 10).toFixed(1) + 'deg');
  }, { passive: true });
  document.addEventListener('pointerout', (e) => { const t = e.target.closest && e.target.closest('.tile'); if (t) { t.style.removeProperty('--rx'); t.style.removeProperty('--ry'); } });
  $('#f').addEventListener('keydown', (e) => { if (e.ctrlKey && e.key.toLowerCase() === 'k') { e.preventDefault(); GB.call('uiOpen', 'palette'); } });

  const hour = new Date().getHours();
  document.documentElement.dataset.tod = hour < 6 ? 'night' : hour < 11 ? 'morning' : hour < 17 ? 'day' : hour < 21 ? 'evening' : 'night';
  const TIPS = ['Ctrl+K otwiera paletę poleceń: karty, zakładki i polecenia w jednym miejscu.', 'Wpisz „yt koty” w pasku adresu, aby szukać od razu na YouTube. Własne skróty dodasz w Ustawieniach.', 'Ctrl+Alt+R włącza tryb czytania: czysty tekst bez reklam i rozpraszaczy.', 'Przycisk ♪ w pasku pokazuje „Teraz odtwarzane” — wstrzymasz muzykę bez szukania karty.', 'Ctrl+Alt+S dzieli okno na dwie strony obok siebie.', 'Ctrl+Shift+\\ pokazuje miniatury wszystkich kart; można je przeszukiwać.', 'Ctrl+Alt+F to tryb skupienia: znikają panele, zostaje sama strona.', 'Ctrl+Shift+D zapisuje stronę na liście czytelniczej na później.', 'Kliknij tarczę w pasku adresu, aby zobaczyć, co Float zablokował na tej stronie.', 'Wpisz działanie, np. 12*(3+4), a wynik pojawi się w podpowiedziach.', 'Ctrl+Alt+D włącza ciemną stronę, zapamiętywaną osobno dla każdej witryny.'];
  $('#tip').textContent = 'Wskazówka: ' + TIPS[Math.floor(Date.now() / 86400000) % TIPS.length];
  const RECO = [['Spotify', 'https://open.spotify.com/'], ['YouTube', 'https://www.youtube.com/'], ['Wikipedia', 'https://pl.wikipedia.org/'], ['GitHub', 'https://github.com/'], ['Allegro', 'https://allegro.pl/'], ['Google Mapy', 'https://www.google.com/maps']];
  $('#eng').addEventListener('change', () => GB.call('set', { search: $('#eng').value }));
  let wpLoaded = false;
  let cardsDone = false;
  async function wallpaper(s) {
    const root = document.documentElement;
    root.dataset.wp = s.wallpaper;
    if (s.wallpaper === 'custom' && !wpLoaded) {
      wpLoaded = true;
      const url = await GB.call('wallpaper:get');
      if (url) root.style.setProperty('--wp-img', 'url("' + url + '")'); else root.dataset.wp = 'default';
    }
  }

  function render(s) {
    wallpaper(s);
    const home = s.home;
    const redo = home.seconds !== H.seconds || home.hour12 !== H.hour12 || home.name !== H.name;
    H = home;
    if (redo) schedule();
    const root = document.documentElement;
    $('#clock').hidden = !home.clock;
    $('#date').hidden = !home.date;
    $('#greet').hidden = !home.greeting;
    $('#f').hidden = !home.search;
    $('#tiles').hidden = !home.tiles;
    $('#stat').dataset.off = home.stat ? '' : '1';
    $('#wp-pick').hidden = !home.links;
    $('#settings').hidden = !home.links;
    document.body.dataset.clockSize = home.clockSize;
    root.style.setProperty('--wp-dim', String(home.dim / 100));
    root.classList.toggle('dimmed', home.dim > 0);
    $('#q').placeholder = `Szukaj w ${s.meta.searchName} lub wpisz adres`;
    const eng = $('#eng');
    if (eng.options.length !== Object.keys(s.meta.engines).length) eng.replaceChildren(...Object.entries(s.meta.engines).map(([k, n]) => h('option', { value: k, text: n })));
    eng.value = s.search;
    const seen = new Set();
    const items = [];
    for (const p of (home.tilesMode === 'bookmarks' ? [] : s.pinned)) {
      const key = GB.host(p.url);
      if (!seen.has(key)) { seen.add(key); items.push([p.name, p.url, p.icon]); }
    }
    for (const b of (home.tilesMode === 'pinned' ? [] : bookmarks)) {
      const key = GB.host(b.url);
      if (items.length >= home.tilesMax) break;
      if (!seen.has(key)) { seen.add(key); items.push([b.title || key, b.url, '']); }
    }
    const reco = !items.length;
    if (reco) RECO.forEach((r) => items.push([r[0], r[1], '']));
    $('#h-fav').textContent = reco ? 'Polecane' : 'Ulubione';
    $('#tiles').replaceChildren(...items.map((i, n) => { const t = tile(...i); t.style.setProperty('--i', String(n)); return t; }));
    $('#h-fav').hidden = !home.tiles;
    if (!cardsDone) { cardsDone = true; cards(s); }
    const st = $('#stat');
    const n = s.stats && s.stats.blocked;
    st.hidden = !(s.blocker.enabled && n > 0 && home.stat);
    st.textContent = `Float zablokował ${n.toLocaleString('pl-PL')} reklam i trackerów`;
  }

  async function cards(s) {
    const home = s.home;
    $('#c-privacy').hidden = !(home.privacyCard && s.blocker.enabled);
    $('#c-reading').hidden = true;
    $('#h-freq').hidden = true; $('#frequent').hidden = true;
    $('#cards').hidden = true;
    try {
      if (home.privacyCard) {
        const d = await GB.call('privacy:summary');
        if (d) {
          $('#pv-week').textContent = (d.week || 0).toLocaleString('pl-PL');
          const max = Math.max(1, ...d.daily.map((x) => x.n));
          $('#pv-chart').replaceChildren(...d.daily.map((x, i) => { const c = h('i'); c.style.setProperty('--h', Math.round((x.n / max) * 100) + '%'); c.style.setProperty('--i', String(i)); c.title = x.d + ': ' + x.n; return c; }));
        }
      }
      const closed = (await GB.call('closed:list')) || [];
      $('#c-closed').hidden = !closed.length;
      if (closed.length) $('#cl-list').replaceChildren(...closed.slice(0, 4).map((c) => h('button', { class: 'rd', title: c.url, onclick: () => GB.call('closed:open', c.i) }, h('span', { class: 'rd-t', text: c.host || c.url }), h('span', { class: 'rd-h', text: c.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60) }))));
      let any = !$('#c-privacy').hidden;
      if (home.readingCard) {
        const list = (await GB.call('reading:list')) || [];
        if (list.length) {
          $('#c-reading').hidden = false; any = true;
          $('#rd-list').replaceChildren(...list.slice(0, 4).map((r) => h('button', { class: 'rd' + (r.read ? '' : ' unread'), title: r.url, onclick: () => GB.call('reading:open', r.id) },
            h('span', { class: 'rd-t', text: r.title || r.url }), h('span', { class: 'rd-h', text: GB.host(r.url) }))));
        }
      }
      $('#cards').hidden = false;
      if (home.frequent) {
        const top = (await GB.call('history:top', 8)) || [];
        if (top.length) {
          $('#h-freq').hidden = false; $('#frequent').hidden = false;
          $('#frequent').replaceChildren(...top.map((t, n) => { const el = tile(t.title.length > 22 ? t.host : t.title, t.url, ''); el.style.setProperty('--i', String(n)); return el; }));
        }
      }
    } catch { /* ignoruj */ }
  }

  (async () => {
    try { bookmarks = await GB.call('bookmarks:list'); } catch { bookmarks = []; }
    await GB.init(render);
    $('#q').focus();
  })();
})();
