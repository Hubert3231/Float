'use strict';
(() => {
  const STEPS = ['hello', 'theme', 'search', 'calls', 'done'];
  let step = 0;
  let S = null;
  let callsDone = false;
  const set = (patch) => GB.call('set', patch);

  function toggle(checked, onChange) {
    const input = h('input', { type: 'checkbox', checked });
    input.addEventListener('change', () => onChange(input.checked));
    return h('label', { class: 'switch' }, input, h('span'));
  }
  function select(options, value, onChange) {
    const sel = h('select', { class: 'field' }, options.map(([v, l]) => h('option', { value: v, text: l })));
    sel.value = value;
    sel.addEventListener('change', () => onChange(sel.value));
    return sel;
  }
  const opt = (title, desc, ctl) => h('div', { class: 'opt' }, h('div', {}, h('div', { class: 't', text: title }), desc && h('div', { class: 'dim small', text: desc })), ctl);

  function body() {
    switch (STEPS[step]) {
      case 'hello':
        return h('div', { class: 'step hero' },
          h('span', { class: 'glogo' }),
          h('h1', { text: 'Witaj w Aurelune' }),
          h('div', { class: 'tagline', text: 'Przeglądarka jak światło przez szkło' }),
          h('p', { class: 'lead', text: 'Lekka, elegancka przeglądarka z blokowaniem reklam i trackerów, trybem czytania, podziałem widoku i paletą poleceń. Ustawimy kilka rzeczy — zajmie to minutę.' }));
      case 'theme': {
        const wrap = h('div', { class: 'step' },
          h('h2', { text: 'Wybierz motyw' }),
          h('p', { class: 'dim', text: 'Zmiana działa od razu — zobaczysz ją w oknie przeglądarki. Później zmienisz ją w Ustawieniach.' }),
          GB.themeCards(S.theme, (id) => { S.theme = id; set({ theme: id }); GB.markThemeCards(wrap, id); }),
          h('div', { class: 'section' }, h('div', { class: 'dim small', text: 'Kolor akcentu' }), GB.swatches(S.accent, (c) => { S.accent = c; set({ accent: c }); GB.markSwatches(wrap, c); })));
        return wrap;
      }
      case 'search':
        return h('div', { class: 'step' },
          h('h2', { text: 'Wyszukiwarka i prywatność' }),
          h('p', { class: 'dim', text: 'Wybierz, gdzie wyszukiwać z paska adresu, i zdecyduj o blokowaniu.' }),
          h('div', { class: 'section' },
            opt('Wyszukiwarka', 'Używana, gdy wpiszesz w pasku adresu zwykły tekst.', select(Object.entries(S.meta.engines), S.search, (v) => { S.search = v; set({ search: v }); })),
            opt('Blokuj reklamy i trackery', 'Działa na wszystkich stronach, możesz wyłączyć je dla wybranej witryny.', toggle(S.blocker.enabled, (v) => { S.blocker.enabled = v; set({ blocker: { enabled: v } }); })),
            opt('Usuwaj śledzące parametry z adresów', 'Np. utm_source, fbclid, gclid.', toggle(S.blocker.stripParams, (v) => { S.blocker.stripParams = v; set({ blocker: { stripParams: v } }); }))));
      case 'calls': {
        const btn = h('button', { class: 'btn' + (callsDone ? '' : ' primary'), text: callsDone ? '✓ Zezwolono' : 'Zezwól', onclick: async () => {
          await GB.call('allowCalls'); callsDone = true; btn.textContent = '✓ Zezwolono'; btn.classList.remove('primary');
        } });
        return h('div', { class: 'step' },
          h('h2', { text: 'Rozmowy i pasek boczny' }),
          h('p', { class: 'dim', text: 'Dzięki temu rozmowy wideo i połączenia w komunikatorach będą działać bez ciągłych pytań.' }),
          h('div', { class: 'section' },
            opt('Kamera, mikrofon i powiadomienia dla komunikatorów', 'Messenger, WhatsApp, Discord, Meet, Teams, Slack, Telegram. Resztę stron nadal zapytamy o zgodę.', btn),
            opt('Lokalizacja na stronach', 'Co robić, gdy strona chce poznać Twoją lokalizację.', select([['ask', 'Pytaj'], ['block', 'Blokuj'], ['allow', 'Zezwalaj']], S.perms.geolocation, (v) => { S.perms.geolocation = v; set({ perms: { geolocation: v } }); })),
            opt('Panel boczny', 'Karty, grupy, zakładki, lista czytelnicza i historia pod ręką (Ctrl+B).', toggle(S.sidebar, (v) => { S.sidebar = v; set({ sidebar: v }); }))));
      }
      default:
        return h('div', { class: 'step hero' },
          h('span', { class: 'glogo' }),
          h('h1', { text: 'Wszystko gotowe' }),
          h('p', { class: 'lead', text: 'Wszystkie ustawienia zmienisz w dowolnej chwili: menu → Ustawienia albo Ctrl+,. Wskazówka: Ctrl+K otwiera paletę poleceń.' }));
    }
  }

  function render() {
    const last = step === STEPS.length - 1;
    const card = $('#card');
    card.replaceChildren(
      body(),
      h('div', { class: 'nav' },
        h('button', { class: 'btn' + (step === 0 ? ' invisible' : ''), text: 'Wstecz', onclick: () => { step--; render(); } }),
        h('div', { class: 'dots' }, STEPS.map((_, i) => h('i', { class: i === step ? 'on' : '' }))),
        h('button', { class: 'btn primary', text: last ? 'Zacznij przeglądać' : (step === 0 ? 'Zaczynamy' : 'Dalej'), onclick: () => { if (last) GB.call('finishWelcome', {}); else { step++; render(); } } })));
  }

  let first = true;
  GB.init((s) => {
    if (first) { first = false; S = s; render(); } else { S.theme = s.theme; S.accent = s.accent; }
  });
})();
