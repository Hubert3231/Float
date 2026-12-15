'use strict';
(() => {
  const syncs = [];
  let S = null;
  let toastTimer = null;

  const set = (patch) => GB.call('set', patch);
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
  }

  // ---------- elementy ----------
  function row(title, desc, ctl) {
    return h('div', { class: 'row' },
      h('div', { class: 'row-text' }, h('div', { class: 'row-title', text: title }), desc && h('div', { class: 'row-desc dim small', text: desc })),
      h('div', { class: 'ctl' }, ctl));
  }
  function toggle(get, onChange) {
    const input = h('input', { type: 'checkbox' });
    input.addEventListener('change', () => onChange(input.checked));
    syncs.push((s) => { input.checked = !!get(s); });
    return h('label', { class: 'switch' }, input, h('span'));
  }
  function select(options, get, onChange) {
    const sel = h('select', { class: 'field' }, options.map(([v, l]) => h('option', { value: v, text: l })));
    sel.addEventListener('change', () => onChange(sel.value));
    syncs.push((s) => { sel.value = get(s); });
    return sel;
  }
  function range(min, max, step, get, onChange) {
    const input = h('input', { type: 'range', class: 'range', min: String(min), max: String(max), step: String(step) });
    const val = h('span', { class: 'dim small range-val' });
    input.addEventListener('input', () => { val.textContent = input.value + ' px'; });
    input.addEventListener('change', () => onChange(Number(input.value)));
    syncs.push((s) => { input.value = String(get(s)); val.textContent = input.value + ' px'; });
    return h('span', {}, input, val);
  }
  function section(id, title, sub, ...kids) {
    return h('section', { class: 'card', id }, h('h2', { text: title }), sub && h('p', { class: 'sub', text: sub }), h('div', { class: 'group' }, ...kids));
  }
  function normalizeUrl(v) {
    let s = String(v || '').trim();
    if (!s) return '';
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    try { return new URL(s).toString(); } catch { return ''; }
  }
  function normalizeHost(v) {
    let s = String(v || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
    return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(s) ? s : '';
  }

  const PERM_LABELS = [['ask', 'Pytaj'], ['allow', 'Zezwalaj'], ['block', 'Blokuj']];
  const KIND_LABELS = { geolocation: 'Lokalizacja', camera: 'Kamera', microphone: 'Mikrofon', notifications: 'Powiadomienia' };

  // ---------- sekcje ----------
  function appearance() {
    const cards = GB.themeCards('', (id) => set({ theme: id }));
    syncs.push((s) => GB.markThemeCards(cards, s.theme));
    const sw = GB.swatches('', (c) => set({ accent: c }));
    syncs.push((s) => GB.markSwatches(sw, s.accent));
    const WP = [['default', 'Motyw'], ['aurora', 'Zorza'], ['ocean', 'Ocean'], ['sunset', 'Zachód słońca'], ['forest', 'Las'], ['candy', 'Cukierek'], ['graphite', 'Grafit'], ['paper', 'Papier']];
    const wps = h('div', { class: 'wps', role: 'radiogroup', 'aria-label': 'Tapeta' });
    const card = (id, name) => { const t = h('div', { class: 'wp-thumb', 'data-wp': id }); return h('button', { class: 'wp-card', 'data-id': id, role: 'radio', onclick: () => set({ wallpaper: id }) }, t, h('span', { text: name })); };
    WP.forEach(([id, name]) => wps.append(card(id, name)));
    const own = h('button', { class: 'wp-card', 'data-id': 'custom', role: 'radio', onclick: async () => { const u = await GB.call('wallpaper:pick'); if (u) toast('Ustawiono własną tapetę'); } },
      h('div', { class: 'wp-thumb', 'data-wp': 'graphite' }), h('span', { text: 'Własny obraz…' }));
    wps.append(own);
    syncs.push((s) => wps.querySelectorAll('.wp-card').forEach((c) => c.classList.toggle('selected', c.dataset.id === s.wallpaper)));
    return section('appearance', 'Wygląd', 'Motyw (także automatyczny, zgodny z systemem), kolory, układ paska, tapeta i efekty.',
      h('div', { class: 'stack' }, h('div', { class: 'row-title', text: 'Motyw' }), cards),
      h('div', { class: 'stack' }, h('div', { class: 'row-title', text: 'Tapeta strony startowej' }), wps),
      row('Pasek kart', 'Automatycznie: pasek kart pojawia się, gdy masz więcej niż jedną kartę (jak w Safari).', select([['auto', 'Automatycznie'], ['always', 'Zawsze widoczny']], (s) => s.tabBar, (v) => set({ tabBar: v }))),
      row('Adres w pasku', 'Pokazuj samą domenę (czytelniej) albo pełny adres także poza edycją.', select([['host', 'Tylko domena'], ['full', 'Pełny adres']], (s) => s.urlDisplay, (v) => set({ urlDisplay: v }))),
      row('Kształt kart', 'Okrągły (skośne, zaokrąglone karty) albo kwadratowy (prostokątne).', select([['round', 'Okrągły'], ['square', 'Kwadratowy']], (s) => s.tabStyle, (v) => set({ tabStyle: v }))),
      row('Pasek zakładek', 'Kiedy pokazywać pasek z zakładkami pod paskiem adresu (Ctrl+Shift+B).', select([['always', 'Zawsze'], ['newtab', 'Tylko na nowej karcie'], ['never', 'Nigdy']], (s) => s.bookmarksBar, (v) => set({ bookmarksBar: v }))),
      h('div', { class: 'stack' }, h('div', { class: 'row-title', text: 'Kolor akcentu' }), sw,
        row('Własny kolor', 'Wybierz dowolny kolor akcentu.', (() => {
          const pick = h('input', { type: 'color', class: 'colorpick', 'aria-label': 'Własny kolor akcentu' });
          pick.addEventListener('change', () => set({ accent: pick.value }));
          syncs.push((s) => { pick.value = s.accent; });
          return pick;
        })())),
      row('Gęstość paska', 'Wysokość paska z adresem: kompaktowy daje więcej miejsca na stronę.', select([['compact', 'Kompaktowy'], ['normal', 'Normalny'], ['comfy', 'Przestronny']], (s) => s.density, (v) => set({ density: v }))),
      row('Zaokrąglenie elementów', 'Przyciski, pasek adresu i skróty: okrągłe, lekko zaokrąglone albo ostre.', select([['soft', 'Łagodne (styl Float)'], ['round', 'Okrągłe (pigułki)'], ['sharp', 'Ostre']], (s) => s.corner, (v) => set({ corner: v }))),
      row('Szerokość kart', 'Jak szerokie mają być karty na pasku.', select([['narrow', 'Wąskie'], ['normal', 'Normalne'], ['wide', 'Szerokie']], (s) => s.tabWidth, (v) => set({ tabWidth: v }))),
      row('Strona panelu bocznego', 'Po której stronie okna ma być panel boczny.', select([['left', 'Po lewej'], ['right', 'Po prawej']], (s) => s.sidebarSide, (v) => set({ sidebarSide: v }))),
      row('Siła rozmycia szkła', 'Działa w motywach szklanych, gdy efekty są włączone.', range(0, 60, 2, (s) => s.blurAmount, (v) => set({ blurAmount: v }))),
      row('Zaokrąglona, pływająca strona', 'Strona w zaokrąglonej ramce z odstępem od krawędzi okna.', toggle((s) => s.roundedPage, (v) => set({ roundedPage: v }))),
      row('Efekty i animacje', 'Rozmycie tła, cienie i animacje. Wyłącz, jeśli przeglądarka działa wolno na starszym komputerze.', toggle((s) => s.fx === 'full', (v) => set({ fx: v ? 'full' : 'low' }))));
  }

  function features() {
    const rset = (k) => (v) => set({ reader: { [k]: v } });
    const dark = h('div', { class: 'chips' });
    syncs.push((s) => {
      dark.replaceChildren(...s.darkSites.map((host) => h('span', { class: 'chip' }, host, h('button', { title: 'Usuń', 'aria-label': 'Usuń ' + host, text: '×', onclick: () => set({ darkSites: S.darkSites.filter((x) => x !== host) }) }))));
      if (!s.darkSites.length) dark.append(h('span', { class: 'dim small', text: 'Brak. Włączysz ciemną stronę w menu strony (ikona kłódki) lub Ctrl+Alt+D.' }));
    });
    const zoom = h('div', { class: 'chips' });
    syncs.push((s) => {
      const ent = Object.entries(s.zoomSites);
      zoom.replaceChildren(...ent.map(([host, lvl]) => h('span', { class: 'chip' }, host + ' · ' + Math.round(Math.pow(1.2, lvl) * 100) + '%', h('button', { title: 'Usuń', 'aria-label': 'Usuń ' + host, text: '×', onclick: () => { const n = { ...S.zoomSites }; delete n[host]; set({ zoomSites: n }); } }))));
      if (!ent.length) zoom.append(h('span', { class: 'dim small', text: 'Brak zapamiętanych powiększeń.' }));
    });
    const impMsg = h('div', { class: 'dim small', text: 'Zakładki z Chrome, Edge, Brave, Vivaldi, Opery lub z pliku HTML/JSON. Duplikaty są pomijane.' });
    const doImport = async (kind) => { impMsg.textContent = 'Importuję…'; const r = await GB.call('bookmarks:import-ex', kind); impMsg.textContent = r.canceled ? 'Anulowano.' : r.error ? r.error : `Dodano zakładki: ${r.added} (razem ${r.total}).`; };
    const impBtn = (label, kind) => h('button', { class: 'btn', text: label, onclick: () => doImport(kind) });
    const bmBox = h('div', { class: 'stack' }, h('div', { class: 'row-title', text: 'Import i eksport zakładek' }), impMsg,
      h('div', { class: 'addrow' }, impBtn('Chrome', 'chrome'), impBtn('Edge', 'edge'), impBtn('Brave', 'brave'), impBtn('Vivaldi', 'vivaldi'), impBtn('Opera', 'opera'), impBtn('Z pliku…', 'file'),
        h('button', { class: 'btn', text: 'Eksportuj do HTML…', onclick: async () => { const r = await GB.call('bookmarks:export-ex'); impMsg.textContent = r.canceled ? 'Anulowano.' : r.error ? r.error : `Wyeksportowano zakładki: ${r.count}.`; } })));
    const kwList = h('div', { class: 'chips' });
    syncs.push((s) => {
      kwList.replaceChildren(...s.keywords.map((x) => h('span', { class: 'chip', title: x.u }, h('b', { text: x.k }), ' → ' + x.n, h('button', { title: 'Usuń', 'aria-label': 'Usuń ' + x.k, text: '×', onclick: () => set({ keywords: S.keywords.filter((y) => y.k !== x.k) }) }))));
      if (!s.keywords.length) kwList.append(h('span', { class: 'dim small', text: 'Brak skrótów.' }));
    });
    const kk = h('input', { class: 'field', placeholder: 'skrót', maxlength: '10', style: 'width:86px' });
    const kn = h('input', { class: 'field', placeholder: 'nazwa', maxlength: '40', style: 'width:140px' });
    const ku = h('input', { class: 'field', placeholder: 'https://…?q=%s', style: 'flex:1;min-width:200px' });
    const kwMsg = h('div', { class: 'dim small' });
    const kwBox = h('div', { class: 'stack' }, h('div', { class: 'row-title', text: 'Skróty wyszukiwania w pasku adresu' }),
      h('div', { class: 'dim small', text: 'Wpisz skrót i tekst, np. „yt koty” lub „w Kopernik” — Float otworzy wyszukiwanie w danym serwisie.' }), kwList,
      h('div', { class: 'addrow' }, kk, kn, ku, h('button', { class: 'btn', text: 'Dodaj', onclick: async () => {
        const k = kk.value.trim().toLowerCase();
        if (!/^[a-z0-9]{1,10}$/.test(k)) { kwMsg.textContent = 'Skrót: 1–10 liter lub cyfr.'; return; }
        if (!/^https:\/\/.+%s/.test(ku.value.trim())) { kwMsg.textContent = 'Adres musi zaczynać się od https:// i zawierać %s w miejscu szukanego tekstu.'; return; }
        await set({ keywords: [...S.keywords.filter((y) => y.k !== k), { k, n: kn.value.trim() || k, u: ku.value.trim() }] });
        kk.value = kn.value = ku.value = ''; kwMsg.textContent = '';
      } })), kwMsg);
    return section('features', 'Funkcje', 'Wyszukiwanie, tryb czytania, ciemne strony i bezpieczeństwo połączeń.',
      row('Podpowiedzi wyszukiwarki', 'Podczas pisania w pasku adresu pokazuj podpowiedzi z wybranej wyszukiwarki. Wpisany tekst jest wtedy do niej wysyłany. Podpowiedzi z kart, zakładek i historii działają zawsze lokalnie.', toggle((s) => s.suggestOnline, (v) => set({ suggestOnline: v }))),
      row('Tylko HTTPS', 'Automatycznie zamienia http:// na https://. Gdy strona nie obsługuje HTTPS, zobaczysz propozycję otwarcia jej bez szyfrowania.', toggle((s) => s.httpsOnly, (v) => set({ httpsOnly: v }))),
      row('Autopauza multimediów', 'Gdy zaczyna grać dźwięk w jednej karcie (np. YouTube), Float wstrzymuje muzykę w pozostałych. Przycisk ♪ w pasku pokazuje „Teraz odtwarzane”.', toggle((s) => s.autoPause, (v) => set({ autoPause: v }))),
      row('Tryb skupienia', 'Chowa pasek kart, panel boczny i pasek zakładek, zostawiając samą stronę. Skrót: Ctrl+Alt+F.', toggle((s) => s.focusMode, (v) => set({ focusMode: v }))),
      bmBox,
      kwBox,
      h('div', { class: 'stack' }, h('div', { class: 'row-title', text: 'Tryb czytania (Ctrl+Alt+R)' })),
      row('Czcionka', null, select([['serif', 'Z szeryfami'], ['sans', 'Bez szeryfów']], (s) => s.reader.font, rset('font'))),
      row('Rozmiar tekstu', null, select([14, 16, 18, 19, 20, 22, 24, 28].map((n) => [n, n + ' px']), (s) => s.reader.size, (v) => set({ reader: { size: Number(v) } }))),
      row('Motyw czytnika', null, select([['auto', 'Automatyczny'], ['light', 'Jasny'], ['sepia', 'Sepia'], ['dark', 'Ciemny']], (s) => s.reader.theme, rset('theme'))),
      h('div', { class: 'stack' }, h('div', { class: 'row-title', text: 'Witryny z ciemną stroną' }), dark),
      h('div', { class: 'stack' }, h('div', { class: 'row-title', text: 'Zapamiętane powiększenia witryn' }), zoom));
  }

  function search() {
    const opts = [...Object.entries(S.meta.engines), ['custom', 'Własna…']];
    const custom = h('input', { class: 'field', type: 'text', placeholder: 'https://example.com/search?q=%s', spellcheck: 'false' });
    custom.addEventListener('change', () => {
      const v = custom.value.trim();
      if (v === '' || /^https?:\/\/.+%s/.test(v)) set({ customSearch: v });
      else toast('Adres musi zawierać %s w miejscu zapytania');
    });
    const customRow = row('Własny adres wyszukiwania', 'Użyj %s w miejscu wpisanego tekstu.', custom);
    syncs.push((s) => { custom.value = s.customSearch; customRow.hidden = s.search !== 'custom'; });
    return section('search', 'Wyszukiwarka', 'Używana, gdy w pasku adresu wpiszesz zwykły tekst.',
      row('Wyszukiwarka domyślna', null, select(opts, (s) => s.search, (v) => set({ search: v }))),
      customRow);
  }

  function sidebar() {
    const list = h('div', { class: 'list' });
    syncs.push((s) => {
      list.replaceChildren(...s.pinned.map((p) => {
        const ico = p.icon ? h('img', { class: 'ico', src: p.icon, alt: '' }) : GB.letter(p.name);
        if (ico.tagName === 'IMG') ico.addEventListener('error', () => ico.replaceWith(GB.letter(p.name)));
        return h('div', { class: 'item' }, ico,
          h('div', { class: 'grow' }, h('b', { text: p.name }), h('span', { text: p.url })),
          h('button', { class: 'btn small danger', text: 'Usuń', onclick: () => set({ pinned: S.pinned.filter((x) => x.id !== p.id) }) }));
      }));
      if (!s.pinned.length) list.append(h('div', { class: 'dim small', text: 'Brak skrótów. Dodaj stronę poniżej albo przyciskiem „+” w panelu bocznym.' }));
    });
    const name = h('input', { class: 'field', placeholder: 'Nazwa, np. Messenger', maxlength: '30' });
    const url = h('input', { class: 'field', placeholder: 'Adres, np. messenger.com', spellcheck: 'false' });
    const add = h('button', { class: 'btn primary', text: 'Dodaj', onclick: () => {
      const u = normalizeUrl(url.value);
      if (!u) { toast('Podaj poprawny adres'); return; }
      if (S.pinned.length >= 12) { toast('Maksymalnie 12 skrótów'); return; }
      set({ pinned: [...S.pinned, { id: 'p' + Date.now(), name: name.value.trim() || GB.host(u), url: u, icon: '' }] });
      name.value = ''; url.value = '';
    } });
    return section('sidebar', 'Panel boczny', 'Karty, grupy, zakładki, lista czytelnicza i historia oraz ulubione strony (np. komunikatory).',
      row('Pokaż panel boczny', 'Skrót: Ctrl+B', toggle((s) => s.sidebar, (v) => set({ sidebar: v }))),
      h('div', { class: 'stack' }, h('div', { class: 'row-title', text: 'Ulubione w panelu bocznym' }), list, h('div', { class: 'addrow' }, name, url, add)));
  }

  function privacy() {
    const b = (k) => (s) => s.blocker[k];
    const bset = (k) => (v) => set({ blocker: { [k]: v } });
    const chips = h('div', { class: 'chips' });
    syncs.push((s) => {
      chips.replaceChildren(...s.blocker.allow.map((host) => h('span', { class: 'chip' }, host,
        h('button', { title: 'Usuń', 'aria-label': 'Usuń ' + host, text: '×', onclick: () => set({ blocker: { allow: S.blocker.allow.filter((x) => x !== host) } }) }))));
      if (!s.blocker.allow.length) chips.append(h('span', { class: 'dim small', text: 'Brak wyjątków.' }));
    });
    const host = h('input', { class: 'field', placeholder: 'np. example.com', spellcheck: 'false' });
    const addHost = h('button', { class: 'btn', text: 'Dodaj wyjątek', onclick: () => {
      const v = normalizeHost(host.value);
      if (!v) { toast('Podaj poprawną domenę'); return; }
      set({ blocker: { allow: [...new Set([...S.blocker.allow, v])] } }); host.value = '';
    } });
    const adStat = h('div', { class: 'dim small', text: 'Sprawdzam listy…' });
    const adBtn = h('button', { class: 'btn', text: 'Zaktualizuj listy teraz' });
    const adBox = h('div', { class: 'stack' }, h('div', { class: 'row-title', text: 'Stan list filtrów' }), adStat, h('div', { class: 'addrow' }, adBtn));
    const showAd = (r) => {
      if (!r) { adStat.textContent = 'Brak danych.'; return; }
      if (r.state === 'loading') { adStat.textContent = 'Pobieram i przetwarzam listy…'; return; }
      if (r.state !== 'ready') { adStat.textContent = 'Listy niedostępne — działa wbudowany bloker. Sprawdź internet i spróbuj ponownie.'; return; }
      const when = r.updated ? new Date(r.updated).toLocaleString('pl-PL') : '—';
      adStat.textContent = `Aktywne listy: ${r.ok.length} z ${r.total} · ${r.network.toLocaleString('pl-PL')} reguł sieciowych · ${r.cosmetic.toLocaleString('pl-PL')} reguł ukrywania · aktualizacja: ${when}` + (r.failed.length ? ` · niedostępne: ${r.failed.join(', ')}` : '');
    };
    const adUpdate = async () => { adBtn.disabled = true; adStat.textContent = 'Pobieram i przetwarzam listy… (do minuty)'; try { showAd(await GB.call('blocker:update')); } finally { adBtn.disabled = false; } };
    adBtn.addEventListener('click', adUpdate);
    GB.call('blocker:status').then(showAd);
    const stat = h('div', { class: 'stat' });
    syncs.push((s) => { stat.textContent = (s.stats.blocked || 0).toLocaleString('pl-PL'); });

    const cHistory = h('input', { type: 'checkbox', checked: true });
    const cCookies = h('input', { type: 'checkbox' });
    const cCache = h('input', { type: 'checkbox', checked: true });
    const clear = h('button', { class: 'btn danger', text: 'Wyczyść wybrane', onclick: async () => {
      await GB.call('clearData', { history: cHistory.checked, cookies: cCookies.checked, cache: cCache.checked });
      toast('Dane zostały wyczyszczone');
    } });

    // ---- ciasteczka ----
    const cList = h('div', { class: 'list' });
    const cSearch = h('input', { class: 'field', placeholder: 'Szukaj witryny', spellcheck: 'false' });
    let cAll = [];
    const cShow = () => {
      const q = cSearch.value.trim().toLowerCase();
      const rows = cAll.filter((c) => !q || c.domain.includes(q)).slice(0, 150);
      cList.replaceChildren(...rows.map((c) => h('div', { class: 'item' },
        h('div', { class: 'grow' }, h('b', { text: c.domain }), h('span', { text: c.count + ' ciast.' })),
        h('button', { class: 'btn small danger', text: 'Usuń', onclick: async () => { await GB.call('cookies:remove', c.domain); cAll = cAll.filter((x) => x.domain !== c.domain); cShow(); toast('Usunięto ciasteczka: ' + c.domain); } }))));
      if (!rows.length) cList.append(h('div', { class: 'dim small', text: cAll.length ? 'Brak wyników.' : 'Brak zapisanych ciasteczek.' }));
    };
    cSearch.addEventListener('input', cShow);
    const cLoad = h('button', { class: 'btn', text: 'Pokaż ciasteczka', onclick: async () => { cAll = await GB.call('cookies:list'); cShow(); cLoad.textContent = 'Odśwież listę'; } });
    const cBox = h('div', { class: 'stack' }, h('div', { class: 'row-title', text: 'Ciasteczka witryn' }),
      h('div', { class: 'dim small', text: 'Usunięcie ciasteczek wyloguje Cię z danej witryny (np. Messenger, Spotify).' }),
      h('div', { class: 'addrow' }, cSearch, cLoad), cList);
    return section('privacy', 'Prywatność i blokowanie', 'Wbudowany bloker działa bez rozszerzeń, także w kartach prywatnych.',
      row('Zablokowano łącznie', 'Reklamy i trackery zatrzymane przez Float.', stat),
      row('Blokuj reklamy i trackery', 'Główny przełącznik. Ikona tarczy w pasku adresu pozwala wyłączyć blokowanie na jednej stronie.', toggle(b('enabled'), bset('enabled'))),
      row('Listy uBlock Origin', 'uBlock filters (filters, badware, privacy, quick-fixes, unbreak, resource-abuse), EasyList, EasyPrivacy, Peter Lowe i polskie filtry — z zapasowymi źródłami. Spotify jest zawsze wyłączony z blokowania, żeby muzyka grała bez zacięć.', toggle(b('engine'), bset('engine'))),
      row('Ukrywanie elementów i skryptlety uBO', 'Filtry kosmetyczne chowają puste ramki po reklamach i banery; skryptlety naprawiają strony, które walczą z blokerami.', toggle(b('cosmetic'), bset('cosmetic'))),
      row('Listy uciążliwości (uBO Annoyances)', 'Ukrywa banery cookies, nakładki „zapisz się”, prośby o powiadomienia. Pobiera dodatkowe, duże listy.', toggle(b('annoyances'), (v) => { set({ blocker: { annoyances: v } }).then(() => adUpdate()); })),
      adBox,
      row('Reklamy', 'Sieci reklamowe i serwery wyświetlające banery.', toggle(b('ads'), bset('ads'))),
      row('Trackery i analityka', 'Skrypty śledzące, piksele i narzędzia analityczne firm trzecich.', toggle(b('trackers'), bset('trackers'))),
      row('Usuwaj śledzące parametry z adresów', 'Np. utm_source, fbclid, gclid — strona otworzy się bez nich.', toggle(b('stripParams'), bset('stripParams'))),
      row('Sygnał „nie śledź” (GPC/DNT)', 'Wysyła do witryn żądanie, by nie sprzedawały i nie udostępniały Twoich danych.', toggle(b('gpc'), bset('gpc'))),
      h('div', { class: 'stack' }, h('div', { class: 'row-title', text: 'Witryny bez blokowania' }), chips, h('div', { class: 'addrow' }, host, addHost)),
      h('div', { class: 'stack' }, h('div', { class: 'row-title', text: 'Wyczyść dane przeglądania' }),
        h('div', { class: 'checks' },
          h('label', {}, cHistory, 'Historia'), h('label', {}, cCookies, 'Ciasteczka i dane witryn (wylogowuje ze stron)'), h('label', {}, cCache, 'Pamięć podręczna')),
        clear),
      cBox);
  }

  function permissions() {
    const defaults = Object.keys(KIND_LABELS).map((k) =>
      row(KIND_LABELS[k], null, select(PERM_LABELS, (s) => s.perms[k], (v) => set({ perms: { [k]: v } }))));

    const sites = h('div', { class: 'list' });
    syncs.push((s) => {
      const entries = Object.entries(s.sitePerms);
      sites.replaceChildren(...entries.map(([origin, perms]) => {
        const box = h('div', { class: 'perm-site' }, h('b', { text: origin.replace(/^https?:\/\//, '') }));
        for (const k of ['camera', 'microphone', 'notifications', 'geolocation']) {
          const sel = h('select', { class: 'field' }, [['', 'Domyślnie'], ['allow', 'Zezwalaj'], ['block', 'Blokuj']].map(([v, l]) => h('option', { value: v, text: l })));
          sel.value = perms[k] || '';
          sel.addEventListener('change', () => {
            const next = { ...S.sitePerms, [origin]: { ...S.sitePerms[origin] } };
            if (sel.value) next[origin][k] = sel.value; else delete next[origin][k];
            if (!Object.keys(next[origin]).length) delete next[origin];
            set({ sitePerms: next });
          });
          box.append(h('label', {}, KIND_LABELS[k] + ':', sel));
        }
        box.append(h('button', { class: 'btn small danger', text: 'Usuń', onclick: () => { const next = { ...S.sitePerms }; delete next[origin]; set({ sitePerms: next }); } }));
        return box;
      }));
      if (!entries.length) sites.append(h('div', { class: 'dim small', text: 'Brak wyjątków. Pojawią się, gdy zaznaczysz „Zapamiętaj” przy pytaniu o uprawnienia.' }));
    });
    const site = h('input', { class: 'field', placeholder: 'np. meet.google.com', spellcheck: 'false' });
    const addSite = h('button', { class: 'btn', text: 'Zezwól na rozmowy', onclick: () => {
      const v = normalizeHost(site.value);
      if (!v) { toast('Podaj poprawną domenę'); return; }
      const origin = 'https://' + v;
      set({ sitePerms: { ...S.sitePerms, [origin]: { ...(S.sitePerms[origin] || {}), camera: 'allow', microphone: 'allow', notifications: 'allow' } } });
      site.value = '';
    } });
    const preset = h('button', { class: 'btn primary', text: 'Zezwól komunikatorom', onclick: async () => { await GB.call('allowCalls'); toast('Komunikatory mogą używać kamery, mikrofonu i powiadomień'); } });

    return section('permissions', 'Uprawnienia i rozmowy', 'Co robić, gdy strona prosi o dostęp. Dotyczy np. rozmów wideo w Messengerze.',
      h('div', { class: 'stack' }, h('div', { class: 'row-title', text: 'Domyślnie dla wszystkich stron' })),
      ...defaults,
      row('Komunikatory', 'Zezwala na kamerę, mikrofon i powiadomienia w: Messenger, Facebook, WhatsApp, Discord, Google Meet, Teams, Slack, Telegram.', preset),
      h('div', { class: 'stack' }, h('div', { class: 'row-title', text: 'Wyjątki dla witryn' }), sites, h('div', { class: 'addrow' }, site, addSite)));
  }

  function homeSection() {
    const hset = (k) => (v) => set({ home: { [k]: v } });
    const hget = (k) => (s) => s.home[k];
    const name = h('input', { class: 'field', placeholder: 'Twoje imię (opcjonalnie)', maxlength: '30', spellcheck: 'false' });
    name.addEventListener('change', () => set({ home: { name: name.value } }));
    syncs.push((st) => { if (document.activeElement !== name) name.value = st.home.name; });
    const dim = h('input', { type: 'range', class: 'range', min: '0', max: '70', step: '5' });
    dim.addEventListener('change', () => set({ home: { dim: Number(dim.value) } }));
    syncs.push((st) => { dim.value = String(st.home.dim); });
    return section('home', 'Strona startowa', 'Wybierz, co ma się pokazywać na nowej karcie. Tapetę ustawisz w sekcji „Wygląd”.',
      row('Zegar', null, toggle(hget('clock'), hset('clock'))),
      row('Rozmiar zegara', null, select([['s', 'Mały'], ['m', 'Średni'], ['l', 'Duży']], hget('clockSize'), hset('clockSize'))),
      row('Sekundy w zegarze', null, toggle(hget('seconds'), hset('seconds'))),
      row('Zegar 12-godzinny (AM/PM)', null, toggle(hget('hour12'), hset('hour12'))),
      row('Data', null, toggle(hget('date'), hset('date'))),
      row('Powitanie', 'Np. „Dzień dobry, Ania!”', toggle(hget('greeting'), hset('greeting'))),
      row('Twoje imię w powitaniu', null, name),
      row('Pole wyszukiwania', null, toggle(hget('search'), hset('search'))),
      row('Kafelki z ulubionymi stronami', null, toggle(hget('tiles'), hset('tiles'))),
      row('Co pokazywać w kafelkach', null, select([['mixed', 'Skróty i zakładki'], ['pinned', 'Tylko skróty z paska bocznego'], ['bookmarks', 'Tylko zakładki']], hget('tilesMode'), hset('tilesMode'))),
      row('Liczba kafelków', null, select([[6, '6'], [8, '8'], [12, '12'], [16, '16']], hget('tilesMax'), (v) => set({ home: { tilesMax: Number(v) } }))),
      row('Przyciemnienie tapety', 'Pomaga, gdy jasne zdjęcie utrudnia czytanie.', dim),
      row('Licznik zablokowanych reklam', null, toggle(hget('stat'), hset('stat'))),
      row('Przyciski „Wybierz tapetę” i „Ustawienia”', null, toggle(hget('links'), hset('links'))));
  }

  function extras() {
    const langs = Object.entries(S.meta.langs);
    return section('extras', 'Tłumacz i wydajność', 'Tłumaczenie stron oraz oszczędzanie pamięci RAM.',
      row('Język tłumaczenia stron', 'Przycisk w pasku adresu (Ctrl+Shift+L) tłumaczy stronę na ten język. Teksty są wysyłane do usługi Google Translate.', select(langs, (s) => s.translateTo, (v) => set({ translateTo: v }))),
      row('Usypiaj nieużywane karty', 'Karty w tle, których nie używasz, zwalniają pamięć i odświeżają się po kliknięciu. Karty z dźwiękiem i komunikatory nie są usypiane.', toggle((s) => s.memorySaver, (v) => set({ memorySaver: v }))),
      row('Uśpij po', null, select([[2, '2 minutach'], [5, '5 minutach'], [10, '10 minutach'], [20, '20 minutach'], [30, '30 minutach'], [60, '1 godzinie']], (s) => s.sleepMinutes, (v) => set({ sleepMinutes: Number(v) }))));
  }

  function startup() {
    const home = h('input', { class: 'field', placeholder: 'https://…', spellcheck: 'false' });
    home.addEventListener('change', () => {
      const v = home.value.trim();
      if (!v) { set({ homepage: '' }); return; }
      const u = normalizeUrl(v);
      if (u) set({ homepage: u }); else toast('Podaj poprawny adres');
    });
    const homeRow = row('Strona startowa', 'Otwierana przy starcie (jeśli wybrano wyżej) i przyciskiem domu.', home);
    syncs.push((s) => { if (document.activeElement !== home) home.value = s.homepage; });
    return section('startup', 'Uruchamianie i pobieranie', null,
      row('Po uruchomieniu', null, select([['newtab', 'Nowa karta'], ['restore', 'Przywróć poprzednie karty'], ['home', 'Strona startowa']], (s) => s.startup, (v) => set({ startup: v }))),
      homeRow,
      row('Pytaj, gdzie zapisać pobierane pliki', 'Domyślnie pliki trafiają do folderu Pobrane.', toggle((s) => s.askDownload, (v) => set({ askDownload: v }))));
  }

  function shortcuts() {
    const K = [
      ['Nowa karta', 'Ctrl+T'], ['Karta prywatna', 'Ctrl+Shift+N'], ['Zamknij kartę', 'Ctrl+W'], ['Przywróć kartę', 'Ctrl+Shift+T'],
      ['Przegląd kart', 'Ctrl+Shift+\\'], ['Paleta poleceń', 'Ctrl+K'], ['Następna karta', 'Ctrl+Tab'], ['Karta nr 1–8 / ostatnia', 'Ctrl+1…9'],
      ['Pasek adresu', 'Ctrl+L / Ctrl+E'], ['Znajdź na stronie', 'Ctrl+F'], ['Odśwież', 'F5'], ['Wstecz / Dalej', 'Alt+← / →'],
      ['Zakładka', 'Ctrl+D'], ['Do listy czytelniczej', 'Ctrl+Shift+D'], ['Tryb czytania', 'Ctrl+Alt+R'], ['Ciemna strona', 'Ctrl+Alt+D'],
      ['Czytaj na głos', 'Ctrl+Alt+L'], ['Obraz w obrazie', 'Ctrl+Alt+P'], ['Podziel widok', 'Ctrl+Alt+S'], ['Zrzut ekranu → plik', 'Ctrl+Shift+S'],
      ['Zrzut ekranu → schowek', 'Ctrl+Shift+C'], ['Wycisz kartę', 'Ctrl+Shift+M'], ['Menu strony', 'Ctrl+Shift+U'], ['Historia', 'Ctrl+H'],
      ['Pobrane', 'Ctrl+J'], ['Tłumacz stronę', 'Ctrl+Shift+L'], ['Pasek zakładek', 'Ctrl+Shift+B'], ['Panel boczny', 'Ctrl+B'], ['Powiększenie', 'Ctrl + / − / 0'], ['Ustawienia', 'Ctrl+,'],
    ];

    return section('shortcuts', 'Skróty klawiszowe', null, h('div', { class: 'keys' }, K.map(([a, k]) => h('div', {}, h('span', { text: a }), h('kbd', { text: k })))));
  }

  function about() {
    const reset = h('button', { class: 'btn danger', text: 'Przywróć ustawienia domyślne' });
    let armed = false;
    reset.addEventListener('click', async () => {
      if (!armed) { armed = true; reset.textContent = 'Na pewno? Kliknij ponownie'; setTimeout(() => { armed = false; reset.textContent = 'Przywróć ustawienia domyślne'; }, 4000); return; }
      armed = false; reset.textContent = 'Przywróć ustawienia domyślne';
      await GB.call('reset'); toast('Przywrócono ustawienia domyślne');
    });
    const info = h('div', {});
    syncs.push((s) => info.replaceChildren(h('b', { text: 'Float ' + s.meta.version }), h('div', { class: 'dim', text: 'Przeglądarka jak światło przez szkło' }), h('div', { class: 'dim small', text: 'Widevine (DRM, Spotify): ' + (s.meta.drm === 'ok' ? 'aktywny' : 'niedostępny'), title: s.meta.drmDetail || '' }), h('div', { class: 'dim small', text: `Electron ${s.meta.electron} · Chromium ${s.meta.chrome}` })));
    const drmList = h('div', { class: 'drmlist' });
    const drmMsg = h('div', { class: 'dim small' });
    const drmBtn = h('button', { class: 'btn', text: 'Sprawdź ponownie' });
    const drmInit = h('button', { class: 'btn', text: 'Zainicjuj Widevine' });
    const drmSetup = h('button', { class: 'btn primary', text: 'Skonfiguruj podpis (kreator)' });
    const showDrm = (d) => {
      if (!d) return;
      drmList.replaceChildren(...d.steps.map((st) => h('div', { class: 'drmrow ' + (st.ok ? 'ok' : 'bad') },
        h('span', { class: 'dmark', text: st.ok ? '✓' : '✕' }),
        h('div', {}, h('div', { class: 'row-title', text: st.label }), !st.ok && st.hint ? h('div', { class: 'dim small', text: st.hint }) : null))));
      drmMsg.textContent = d.ready ? 'Wszystko gotowe — Spotify powinien odtwarzać muzykę. Silnik: ' + d.version : (d.keySystem && d.keySystem.error ? 'Szczegóły testu: ' + d.keySystem.error : '');
      drmSetup.hidden = d.packaged || d.signature.signed;
    };
    const runDrm = async (call, label) => { drmMsg.textContent = label; const r = await GB.call(call); if (call === 'drm:init') showDrm(await GB.call('drm:diagnose')); return r; };
    drmBtn.addEventListener('click', async () => { drmBtn.disabled = true; drmMsg.textContent = 'Sprawdzam…'; try { showDrm(await GB.call('drm:diagnose')); } finally { drmBtn.disabled = false; } });
    drmInit.addEventListener('click', async () => { drmInit.disabled = true; try { await runDrm('drm:init', 'Inicjalizuję Widevine… (do minuty)'); } finally { drmInit.disabled = false; } });
    drmSetup.addEventListener('click', async () => { const r = await GB.call('drm:setup'); drmMsg.textContent = r.started ? 'Kreator otworzył się w osobnym oknie konsoli. Po zakończeniu uruchom Float ponownie.' : r.reason; });
    GB.call('drm:diagnose').then(showDrm);
    const drmBox = h('div', { class: 'stack' }, h('div', { class: 'row-title', text: 'Widevine (DRM) i Spotify' }),
      h('div', { class: 'dim small', text: 'Spotify, Netflix i podobne serwisy potrzebują Widevine z podpisem produkcyjnym EVS (darmowym). Poniżej widać, co już działa, a czego brakuje.' }),
      drmList, h('div', { class: 'addrow' }, drmBtn, drmInit, drmSetup, h('button', { class: 'btn', text: 'Instrukcja', onclick: () => GB.call('openUrl', 'https://github.com/Hubert3231/Float#spotify-i-drm-widevine--konfiguracja-jednorazowa') })), drmMsg);
    const upStat = h('div', { class: 'dim small', text: '' });
    const upBar = h('div', { class: 'upbar', hidden: true }, h('i'));
    const upBtn = h('button', { class: 'btn', text: 'Sprawdź aktualizacje' });
    const showUp = (u) => {
      if (!u) return;
      upBar.hidden = u.state !== 'downloading';
      upBar.firstChild.style.width = Math.round((u.progress || 0) * 100) + '%';
      const t = { checking: 'Sprawdzam…', none: `Masz najnowszą wersję (${u.current}).`, available: `Dostępna wersja ${u.version} (masz ${u.current}).`, downloading: `Pobieram wersję ${u.version}… ${Math.round((u.progress || 0) * 100)}%`, ready: `Wersja ${u.version} jest pobrana i gotowa do instalacji.`, error: 'Błąd: ' + (u.error || 'nieznany'), idle: `Wersja ${u.current}.` }[u.state] || '';
      upStat.textContent = t;
      upBtn.textContent = u.state === 'available' ? 'Pobierz aktualizację' : u.state === 'ready' ? (u.portable ? 'Pokaż pobrany plik' : 'Zainstaluj i uruchom ponownie') : 'Sprawdź aktualizacje';
      upBtn.disabled = u.state === 'checking' || u.state === 'downloading';
    };
    let poll = null;
    const track = () => { clearInterval(poll); poll = setInterval(async () => { const u = await GB.call('update:status'); showUp(u); if (u.state !== 'downloading' && u.state !== 'checking') clearInterval(poll); }, 400); };
    upBtn.addEventListener('click', async () => {
      const cur = await GB.call('update:status');
      if (cur.state === 'ready') { await GB.call('update:install'); return; }
      if (cur.state === 'available') { track(); showUp(await GB.call('update:download')); return; }
      track(); showUp(await GB.call('update:check'));
      const u = await GB.call('update:status'); if (u.state === 'available') toast('Dostępna wersja ' + u.version);
    });
    GB.call('update:status').then(showUp);
    return section('about', 'O programie i aktualizacje', null,
      h('div', { class: 'about' }, h('span', { class: 'glogo' }), info),
      row('Aktualizuj automatycznie', 'Float sprawdza wydania na GitHubie (Hubert3231/Float) i pyta, zanim cokolwiek zainstaluje.', toggle((s) => s.autoUpdate, (v) => set({ autoUpdate: v }))),
      h('div', { class: 'stack' }, h('div', { class: 'row-title', text: 'Aktualizacje' }), upStat, upBar, h('div', { class: 'addrow' }, upBtn,
        h('button', { class: 'btn', text: 'Strona wydań', onclick: () => GB.call('openUrl', 'https://github.com/Hubert3231/Float/releases') }))),
      drmBox,
      h('div', { class: 'stack' }, reset));
  }

  // ---------- start ----------
  function build() {
    $('#content').replaceChildren(appearance(), features(), search(), sidebar(), homeSection(), privacy(), permissions(), extras(), startup(), shortcuts(), about());
    const links = [...document.querySelectorAll('nav.side a')];
    const mark = () => links.forEach((a) => a.classList.toggle('on', a.getAttribute('href') === (location.hash || '#appearance')));
    window.addEventListener('hashchange', mark);
    mark();
    const secs = links.map((a) => document.getElementById(a.getAttribute('href').slice(1)));
    window.addEventListener('scroll', () => {
      let cur = secs[0];
      for (const s of secs) if (s.getBoundingClientRect().top < 140) cur = s;
      links.forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + cur.id));
    }, { passive: true });
    if (location.hash) { const t = document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView(); }
  }

  let built = false;
  GB.init((s) => {
    S = s;
    $('#ver').textContent = 'wersja ' + s.meta.version;
    if (!built) { built = true; build(); }
    syncs.forEach((fn) => fn(s));
  });
})();
