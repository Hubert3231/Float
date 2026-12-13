'use strict';
(() => {
  let tab = 'history';
  let query = '';
  let pollTimer = null;
  const panel = $('#panel');

  const openTab = (url) => GB.call('openTab', url);
  const siteIcon = (name) => GB.letter(name);

  function empty(text) { return h('div', { class: 'empty', text }); }

  async function renderHistory() {
    const list = await GB.call('history:list', { q: query });
    const search = h('input', { class: 'field', placeholder: 'Szukaj w historii', value: query });
    search.addEventListener('input', () => { query = search.value; clearTimeout(search._t); search._t = setTimeout(() => renderHistory().then(() => { const i = $('.toolrow input'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }), 200); });
    const clear = h('button', { class: 'btn danger', text: 'Wyczyść historię', onclick: async () => { await GB.call('history:clear'); render(); } });
    const out = [h('div', { class: 'toolrow' }, search, clear)];
    if (!list.length) out.push(empty(query ? 'Nic nie znaleziono.' : 'Historia jest pusta.'));
    let day = '';
    const items = h('div', { class: 'list' });
    for (const e of list) {
      const d = new Date(e.time).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
      if (d !== day) { day = d; items.append(h('div', { class: 'day', text: d })); }
      const host = GB.host(e.url);
      items.append(h('div', { class: 'item', onclick: () => openTab(e.url) },
        siteIcon(host),
        h('div', { class: 'grow' }, h('b', { text: e.title || host }), h('span', { text: e.url })),
        h('span', { class: 'when', text: new Date(e.time).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }) }),
        h('button', { class: 'btn small', text: 'Usuń', onclick: async (ev) => { ev.stopPropagation(); await GB.call('history:remove', e.id); renderHistory(); } })));
    }
    out.push(items);
    panel.replaceChildren(...out);
  }

  async function renderBookmarks() {
    const list = await GB.call('bookmarks:list');
    const sources = await GB.call('bookmarks:sources');
    const note = h('span', { class: 'dim small grow', text: '' });
    const report = (n) => { note.textContent = n < 0 ? 'Nie udało się zaimportować.' : n === 0 ? 'Brak nowych zakładek do dodania.' : 'Zaimportowano zakładek: ' + n; if (n > 0) setTimeout(renderBookmarks, 400); };
    const tools = h('div', { class: 'toolrow wrap' },
      h('button', { class: 'btn', text: 'Importuj z pliku…', onclick: async () => { const n = await GB.call('bookmarks:import'); if (n !== -1 || true) report(n); } }),
      ...sources.map((n) => h('button', { class: 'btn', text: 'Importuj z ' + n, onclick: async () => report(await GB.call('bookmarks:import-from', n)) })),
      h('button', { class: 'btn', text: 'Eksportuj do pliku…', onclick: () => GB.call('bookmarks:export') }),
      note);
    const hint = h('div', { class: 'dim small', text: 'Z Firefoksa lub innej przeglądarki: wyeksportuj zakładki do pliku HTML i wybierz „Importuj z pliku”.' });
    if (!list.length) { panel.replaceChildren(tools, hint, empty('Brak zakładek. Dodaj stronę gwiazdką w pasku adresu (Ctrl+D).')); return; }
    panel.replaceChildren(tools, hint, h('div', { class: 'list' }, list.map((b) => {
      const host = GB.host(b.url);
      const title = h('b', { text: b.title || host });
      const row = h('div', { class: 'item', onclick: () => openTab(b.url) },
        siteIcon(host),
        h('div', { class: 'grow' }, title, h('span', { text: b.url })),
        h('button', { class: 'btn small', text: 'Zmień nazwę', onclick: (ev) => {
          ev.stopPropagation();
          const input = h('input', { class: 'field', value: b.title || host, maxlength: '200' });
          title.replaceWith(input); input.focus(); input.select();
          let done = false;
          const save = async () => { if (done) return; done = true; const v = input.value.trim(); if (v && v !== b.title) await GB.call('bookmarks:rename', { url: b.url, title: v }); renderBookmarks(); };
          input.addEventListener('click', (e) => e.stopPropagation());
          input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); else if (e.key === 'Escape') { done = true; renderBookmarks(); } });
          input.addEventListener('blur', save);
        } }),
        h('button', { class: 'btn small danger', text: 'Usuń', onclick: async (ev) => { ev.stopPropagation(); await GB.call('bookmarks:remove', b.url); renderBookmarks(); } }));
      return row;
    })));
  }

  async function renderDownloads() {
    const list = await GB.call('downloads:list');
    const clear = h('button', { class: 'btn', text: 'Wyczyść listę', onclick: async () => { await GB.call('downloads:clear'); renderDownloads(); } });
    const out = [h('div', { class: 'toolrow' }, h('span', { class: 'dim grow', text: 'Pliki zapisują się w folderze Pobrane.' }), clear)];
    if (!list.length) out.push(empty('Nie pobrano jeszcze żadnych plików.'));
    out.push(h('div', { class: 'list' }, list.map((d) => {
      const busy = d.state === 'progressing' || d.state === 'paused';
      const pct = d.total > 0 ? Math.min(100, Math.round((d.received / d.total) * 100)) : 0;
      const status = busy ? `${GB.bytes(d.received)} z ${GB.bytes(d.total)}` : d.state === 'completed' ? GB.bytes(d.total || d.received) : d.state === 'cancelled' ? 'Anulowano' : 'Nie udało się pobrać';
      const bar = h('div', { class: 'progress' }, h('i'));
      bar.firstChild.style.width = pct + '%';
      return h('div', { class: 'item' },
        siteIcon(d.name),
        h('div', { class: 'grow' }, h('b', { text: d.name }), h('span', { text: status + ' · ' + GB.host(d.url) }), busy ? bar : null),
        d.state === 'completed' ? h('button', { class: 'btn small primary', text: 'Otwórz', onclick: () => GB.call('downloads:open', d.id) }) : null,
        d.path ? h('button', { class: 'btn small', text: 'Pokaż w folderze', onclick: () => GB.call('downloads:show', d.id) }) : null);
    })));
    panel.replaceChildren(...out);
    clearTimeout(pollTimer);
    if (list.some((d) => d.state === 'progressing')) pollTimer = setTimeout(() => { if (tab === 'downloads') renderDownloads(); }, 1000);
  }

  function render() {
    clearTimeout(pollTimer);
    document.querySelectorAll('.tabsbar button').forEach((b) => { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    if (tab === 'history') renderHistory();
    else if (tab === 'bookmarks') renderBookmarks();
    else renderDownloads();
  }

  function fromHash() {
    const t = location.hash.slice(1);
    tab = ['history', 'bookmarks', 'downloads'].includes(t) ? t : 'history';
    render();
  }

  document.querySelectorAll('.tabsbar button').forEach((b) => b.addEventListener('click', () => { location.hash = b.dataset.tab; }));
  window.addEventListener('hashchange', fromHash);
  GB.init(() => {}).then(fromHash);
})();
