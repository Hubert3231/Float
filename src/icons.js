'use strict';
// Zestaw ikon Aurelune (kreska 1.8, zaokrąglone zakończenia). window.IC(nazwa, rozmiar) zwraca SVG jako tekst.
(() => {
  const P = {
    sidebar: '<rect x="3.5" y="4.5" width="17" height="15" rx="3.5"/><path d="M9.5 4.5v15"/>',
    back: '<path d="m14.5 5-7 7 7 7"/>',
    forward: '<path d="m9.5 5 7 7-7 7"/>',
    up: '<path d="m6 14.5 6-6 6 6"/>',
    down: '<path d="m6 9.5 6 6 6-6"/>',
    reload: '<path d="M19.5 12a7.5 7.5 0 1 1-2.4-5.5"/><path d="M19.5 4.5v4h-4"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    tabs: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
    share: '<path d="M12 15V3.5M8 7.5l4-4 4 4"/><path d="M6.5 11H6a2 2 0 0 0-2 2v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5a2 2 0 0 0-2-2h-.5"/>',
    menu: '<path d="M4.5 7h15M4.5 12h15M4.5 17h15"/>',
    lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
    warn: '<path d="M12 4 3 19.5h18z"/><path d="M12 10v4.5M12 17.2v.1"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.4-4.4"/>',
    private: '<path d="M3.5 11c1.3-3.6 3-5 4.6-5 1.2 0 1.8.7 3.9.7S14.700 6 15.900 6c1.600 0 3.300 1.400 4.600 5M2.500 11h19"/><circle cx="7.500" cy="16" r="2.600"/><circle cx="16.500" cy="16" r="2.600"/>',
    star: '<path d="m12 3.500 2.600 5.400 5.900.8-4.300 4.100 1 5.900L12 17l-5.200 2.700 1-5.900-4.300-4.100 5.900-.8z"/>',
    shield: '<path d="M12 3 5 5.800v5.700c0 4.300 3 7.600 7 9.500 4-1.900 7-5.200 7-9.500V5.800z"/><path d="m9 12 2.200 2.200L15.500 10"/>',
    translate: '<path d="M4 5.500h9M8.500 3.500v2M6 5.500c.6 3.500 3 6.400 6.500 8M12 5.500c-.8 4-3.600 7-8 8.500M13.500 20.500l4-9 4 9M15 17.500h5"/>',
    reader: '<path d="M4.500 5.500h15M4.500 10h9M4.500 14.500h15M4.500 19h9"/>',
    glasses: '<circle cx="7" cy="14.500" r="3.200"/><circle cx="17" cy="14.500" r="3.200"/><path d="M10.200 14.500h3.600M3.800 14.500 5 8M20.200 14.500 19 8"/>',
    moon: '<path d="M20 14.500A8 8 0 0 1 9.500 4a8 8 0 1 0 10.500 10.500z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M5.600 18.400 7 17M17 7l1.400-1.400"/>',
    camera: '<path d="M4 8h3l1.500-2.500h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.500"/>',
    file: '<path d="M7 3.500h7l4.500 4.500v11a1.500 1.500 0 0 1-1.500 1.500H7A1.500 1.500 0 0 1 5.500 19V5A1.500 1.500 0 0 1 7 3.500z"/><path d="M14 3.500V8h4.500"/>',
    pip: '<rect x="3.500" y="5" width="17" height="14" rx="3"/><rect x="11.500" y="11.500" width="7" height="5" rx="1.500"/>',
    speak: '<path d="M4 9.500v5h3.500l5 4v-13l-5 4z"/><path d="M16 9a4 4 0 0 1 0 6M18.500 6.500a7.500 7.500 0 0 1 0 11"/>',
    split: '<rect x="3.500" y="5" width="17" height="14" rx="3"/><path d="M12 5v14"/>',
    trash: '<path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.8 12.500h9.400L17.500 7"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1"/><path d="M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1"/>',
    mail: '<rect x="3.500" y="5.500" width="17" height="13" rx="2.500"/><path d="m4 7.500 8 6 8-6"/>',
    check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
    info: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5M12 7.800v.1"/>',
    folder: '<path d="M3.500 7.500a2 2 0 0 1 2-2H10l2 2.500h6.500a2 2 0 0 1 2 2V17.500a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    history: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>',
    download: '<path d="M12 4v11M7.500 10.500 12 15l4.500-4.500M5 19.500h14"/>',
    gear: '<path d="M10.500 3.500h3l.5 2.400a6.500 6.500 0 0 1 1.700 1l2.300-.8 1.500 2.600-1.800 1.600a6.500 6.500 0 0 1 0 2l1.800 1.600-1.500 2.600-2.300-.8a6.500 6.500 0 0 1-1.700 1l-.5 2.400h-3l-.5-2.400a6.500 6.500 0 0 1-1.700-1l-2.300.8-1.500-2.600 1.800-1.600a6.500 6.500 0 0 1 0-2L5 9.700l1.500-2.600 2.300.8a6.500 6.500 0 0 1 1.700-1z"/><circle cx="12" cy="12" r="2.700"/>',
    home: '<path d="m4 11 8-6.500 8 6.500M6.500 9.500v9.500h4v-5h3v5h4V9.500"/>',
    bookmark: '<path d="M7 4.500h10v15l-5-3.500-5 3.500z"/>',
    pin: '<path d="m14.500 4.500 5 5-2.500 1-3 3 .5 4-1.500 1.500-3.500-3.500-4.500 4.500M9.500 9.500l5-5"/>',
    mute: '<path d="M4 9.500v5h3.500l5 4v-13l-5 4zM16 9.500l5 5m0-5-5 5"/>',
    copy: '<rect x="8.500" y="8.500" width="11" height="11" rx="2.500"/><path d="M15.500 8.500V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.500a2 2 0 0 0 2 2h2.500"/>',
    group: '<circle cx="7.500" cy="8" r="2.500"/><circle cx="16.500" cy="8" r="2.500"/><rect x="4" y="13.500" width="16" height="6" rx="2.500"/>',
    sort: '<path d="M4.500 7h10M4.500 12h7M4.500 17h4M17.500 6v12M14.500 15l3 3 3-3"/>',
    cmd: '<path d="M9 9V6.500A2.500 2.500 0 1 0 6.500 9H9zm0 0h6m-6 0v6m6-6V6.500A2.500 2.500 0 1 1 17.500 9H15zm0 0v6m0 0h-6m6 0h2.500A2.500 2.500 0 1 1 15 17.500V15zM9 15H6.500A2.500 2.500 0 1 0 9 17.500V15z"/>',
    sparkle: '<path d="M12 3.500c.8 4.500 2.500 6.200 7 7-4.500.8-6.200 2.500-7 7-.8-4.500-2.500-6.200-7-7 4.500-.8 6.200-2.500 7-7z"/>',
    calc: '<rect x="5" y="3.500" width="14" height="17" rx="3"/><path d="M8.500 8h7M9 12.500v.1M12 12.500v.1M15 12.500v.1M9 16v.1M12 16v.1M15 16v.1"/>',
    globe: '<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c2.500 2.500 3.500 5.500 3.500 8.500s-1 6-3.500 8.500C9.500 18 8.500 15 8.500 12s1-6 3.500-8.500z"/>',
    tabs2: '<rect x="3.500" y="7" width="13" height="12" rx="2.500"/><path d="M7.500 7V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-1"/>',
    eye: '<path d="M2.500 12s3.500-6.500 9.500-6.500S21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>',
    mic: '<rect x="9" y="3.500" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v2.500"/>',
    pinpoint: '<path d="M12 21s6.500-5.700 6.500-11A6.500 6.500 0 0 0 5.500 10c0 5.300 6.500 11 6.500 11z"/><circle cx="12" cy="10" r="2.300"/>',
    bell: '<path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2h-15zM10 20.500a2 2 0 0 0 4 0"/>',
    dot: '<circle cx="12" cy="12" r="2.200"/>',
  };
  window.IC = (name, size) => {
    const s = size || 20;
    return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
  };
  window.IC_NAMES = Object.keys(P);
  window.fillIcons = (root) => {
    (root || document).querySelectorAll('.ico[data-i]').forEach((el) => {
      if (el.dataset.done) return;
      el.dataset.done = '1';
      el.innerHTML = window.IC(el.dataset.i, Number(el.dataset.s) || 0 || 20);
    });
  };
  window.fillIcons();
})();
