'use strict';
// Skrypty wstrzykiwane do stron (tryb czytania, czytanie na głos, obraz w obrazie, ciemna strona).
// Wyniki zdarzeń wracają do głównego procesu przez console.debug('__aur:<zdarzenie>:<dane>').

const MARK = '__aur:';

// Wspólna funkcja wyciągająca główny tekst artykułu.
const EXTRACT = `
function __aurPick() {
  const len = (n) => (n.textContent || '').trim().length;
  let c = [...document.querySelectorAll('article')].sort((a, b) => len(b) - len(a))[0];
  if (c && len(c) > 400) return c;
  c = document.querySelector('[itemprop=articleBody], .post-content, .entry-content, .article-body, .article__body, #article-body, main');
  if (c && len(c) > 400) return c;
  const scores = new Map();
  document.querySelectorAll('p').forEach((p) => {
    const l = (p.textContent || '').trim().length;
    if (l < 60) return;
    let el = p.parentElement;
    for (let d = 0; el && el !== document.body && d < 3; el = el.parentElement, d++) scores.set(el, (scores.get(el) || 0) + l / (d + 1));
  });
  let best = null, bs = 0;
  scores.forEach((v, k) => { if (v > bs) { bs = v; best = k; } });
  return best && bs > 300 ? best : null;
}
`;

function readerScript(opts) {
  return `(function (opts) {
  const ID = '__aurelune_reader';
  const old = document.getElementById(ID);
  if (old) { old.remove(); document.documentElement.style.overflow = old.__prev || ''; console.debug('${MARK}reader:off'); return 'off'; }
  ${EXTRACT}
  const src = __aurPick();
  if (!src) return 'fail';
  const BAD = /comment|share|social|promo|advert|sponsor|sidebar|footer|related|newsletter|subscribe|cookie|popup|modal|breadcrumb|toolbar|banner|recommend|widget/i;
  const GOOD = /article|content|body|text|story|post/i;
  const clone = src.cloneNode(true);
  clone.querySelectorAll('script,style,noscript,nav,aside,form,iframe,svg,button,input,select,textarea,footer,header,video,audio,object,embed,canvas,[hidden],[aria-hidden=true]').forEach((e) => e.remove());
  clone.querySelectorAll('*').forEach((e) => {
    const k = (e.id || '') + ' ' + (typeof e.className === 'string' ? e.className : '');
    if (k.trim() && BAD.test(k) && !GOOD.test(k)) e.remove();
  });
  const abs = (u) => { try { const x = new URL(u, location.href); if (x.protocol === 'http:' || x.protocol === 'https:') return x.href; if (x.protocol === 'data:' && u.indexOf('data:image/') === 0) return u; return ''; } catch (e) { return ''; } };
  const KEEP = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE', 'EM', 'STRONG', 'B', 'I', 'A', 'IMG', 'FIGURE', 'FIGCAPTION', 'BR', 'HR', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'SUP', 'SUB']);
  function build(node, out) {
    for (const ch of node.childNodes) {
      if (ch.nodeType === 3) { out.appendChild(document.createTextNode(ch.nodeValue)); continue; }
      if (ch.nodeType !== 1) continue;
      const tag = ch.tagName;
      if (!KEEP.has(tag)) { build(ch, out); continue; }
      const el = document.createElement(tag.toLowerCase());
      if (tag === 'A') { const h = abs(ch.getAttribute('href') || ''); if (h) { el.href = h; el.target = '_blank'; el.rel = 'noreferrer'; } }
      if (tag === 'IMG') {
        const s = abs(ch.currentSrc || ch.getAttribute('src') || ch.getAttribute('data-src') || '');
        if (!s) continue;
        el.src = s; el.alt = ch.getAttribute('alt') || ''; el.loading = 'lazy';
        out.appendChild(el); continue;
      }
      if (tag !== 'BR' && tag !== 'HR') build(ch, el);
      if ((tag === 'P' || tag === 'LI' || tag === 'BLOCKQUOTE') && !el.textContent.trim() && !el.querySelector('img')) continue;
      out.appendChild(el);
    }
  }
  const art = document.createElement('div');
  build(clone, art);
  const words = (art.textContent || '').trim().split(/\\s+/).filter(Boolean).length;
  if (words < 60) return 'fail';
  const meta = (s) => { const m = document.querySelector(s); return m ? (m.content || m.textContent || '').trim() : ''; };
  const title = meta('meta[property="og:title"]') || document.title || location.hostname;
  const author = meta('meta[name="author"]') || meta('[rel=author]') || '';
  const first = art.querySelector('h1');
  let shownTitle = title;
  if (first) { const ft = first.textContent.trim(); if (ft.length > 4 && ft.length < 160) { shownTitle = ft; first.remove(); } }

  const host = document.createElement('div');
  host.id = ID;
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;';
  host.__prev = document.documentElement.style.overflow;
  const root = host.attachShadow({ mode: 'open' });
  const css = document.createElement('style');
  css.textContent = \`
    :host { --bg:#fbfbfd; --fg:#1d1d1f; --dim:#6e6e73; --line:rgba(0,0,0,.1); --link:#3a5bff; --bar:rgba(251,251,253,.82); }
    .dark { --bg:#1b1b1e; --fg:#ececf0; --dim:#9a9aa3; --line:rgba(255,255,255,.12); --link:#8fa5ff; --bar:rgba(27,27,30,.82); }
    .sepia { --bg:#f4ecd8; --fg:#433422; --dim:#8a7860; --line:rgba(67,52,34,.16); --link:#a2561d; --bar:rgba(244,236,216,.85); }
    .wrap { position:fixed; inset:0; overflow:auto; background:var(--bg); color:var(--fg); font-family:system-ui,'Segoe UI',sans-serif; animation:in .35s cubic-bezier(.2,.8,.2,1) both; }
    @keyframes in { from { opacity:0; transform:scale(.985) translateY(8px); } to { opacity:1; transform:none; } }
    .bar { position:sticky; top:0; z-index:2; display:flex; align-items:center; gap:6px; padding:10px 16px; background:var(--bar); backdrop-filter:blur(18px) saturate(1.5); border-bottom:1px solid var(--line); }
    .bar .sp { flex:1; }
    .bar b { font-size:12px; font-weight:600; color:var(--dim); letter-spacing:.3px; margin-right:6px; }
    button { all:unset; box-sizing:border-box; cursor:pointer; min-width:30px; height:30px; padding:0 10px; border-radius:9px; display:inline-grid; place-items:center; font:600 13px system-ui; color:var(--fg); transition:background .15s, transform .15s; }
    button:hover { background:var(--line); } button:active { transform:scale(.93); } button.on { background:var(--line); }
    .seg { display:inline-flex; gap:2px; padding:2px; background:var(--line); border-radius:11px; }
    .seg button { height:26px; border-radius:9px; } .seg button.on { background:var(--bg); box-shadow:0 1px 3px rgba(0,0,0,.18); }
    article { max-width:700px; margin:0 auto; padding:44px 24px 120px; font-size:var(--size,19px); line-height:1.68; }
    article.serif { font-family:Charter,'Iowan Old Style',Georgia,'Times New Roman',serif; }
    h1.t { font:700 2.1em/1.18 system-ui,'Segoe UI',sans-serif; letter-spacing:-.02em; margin:0 0 .35em; }
    .meta { color:var(--dim); font:14px system-ui; margin-bottom:2.2em; padding-bottom:1.2em; border-bottom:1px solid var(--line); }
    article p { margin:0 0 1.1em; } article h1,article h2,article h3,article h4 { font-family:system-ui,'Segoe UI',sans-serif; line-height:1.25; margin:1.7em 0 .5em; letter-spacing:-.01em; }
    article a { color:var(--link); text-decoration-thickness:1px; text-underline-offset:3px; }
    article img { max-width:100%; height:auto; border-radius:12px; display:block; margin:1.4em auto; }
    article figure { margin:1.4em 0; } article figcaption { color:var(--dim); font:13px system-ui; text-align:center; }
    article blockquote { margin:1.4em 0; padding:.1em 1.2em; border-left:3px solid var(--link); color:var(--dim); }
    article pre { overflow:auto; padding:14px 16px; background:var(--line); border-radius:10px; font-size:.82em; line-height:1.5; }
    article code { font-family:ui-monospace,Consolas,monospace; font-size:.88em; background:var(--line); padding:.1em .35em; border-radius:5px; } article pre code { background:none; padding:0; }
    article table { border-collapse:collapse; width:100%; font:15px system-ui; } article td,article th { border:1px solid var(--line); padding:6px 10px; }
    article li { margin:.3em 0; }
    .prog { position:fixed; left:0; top:0; height:3px; background:var(--link); width:0; z-index:3; transition:width .1s; }
  \`;
  const prefs = Object.assign({ font: 'serif', size: 19, theme: 'auto' }, opts || {});
  const wrap = document.createElement('div'); wrap.className = 'wrap';
  const bar = document.createElement('div'); bar.className = 'bar';
  const mk = (txt, title, fn) => { const b = document.createElement('button'); b.textContent = txt; b.title = title; b.addEventListener('click', fn); return b; };
  const lab = document.createElement('b'); lab.textContent = 'TRYB CZYTANIA';
  const sp = document.createElement('div'); sp.className = 'sp';
  const fontSeg = document.createElement('div'); fontSeg.className = 'seg';
  const bSerif = mk('Aa', 'Czcionka szeryfowa', () => set({ font: 'serif' })); bSerif.style.fontFamily = 'Georgia,serif';
  const bSans = mk('Aa', 'Czcionka bezszeryfowa', () => set({ font: 'sans' }));
  fontSeg.append(bSerif, bSans);
  const bMinus = mk('A−', 'Mniejszy tekst', () => set({ size: Math.max(14, prefs.size - 1) }));
  const bPlus = mk('A+', 'Większy tekst', () => set({ size: Math.min(32, prefs.size + 1) }));
  const themeSeg = document.createElement('div'); themeSeg.className = 'seg';
  const tb = {};
  [['auto', '◐', 'Automatyczny'], ['light', '☀', 'Jasny'], ['sepia', '☕', 'Sepia'], ['dark', '☾', 'Ciemny']].forEach(([k, g, t]) => { tb[k] = mk(g, t, () => set({ theme: k })); themeSeg.append(tb[k]); });
  const bClose = mk('✕', 'Zamknij (Esc)', () => close());
  bar.append(lab, sp, fontSeg, bMinus, bPlus, themeSeg, bClose);
  const article = document.createElement('article');
  const h1 = document.createElement('h1'); h1.className = 't'; h1.textContent = shownTitle;
  const m = document.createElement('div'); m.className = 'meta';
  m.textContent = [author, location.hostname.replace(/^www\\./, ''), Math.max(1, Math.round(words / 210)) + ' min czytania'].filter(Boolean).join(' · ');
  article.append(h1, m, art);
  const prog = document.createElement('div'); prog.className = 'prog';
  wrap.append(bar, article);
  root.append(css, prog, wrap);

  function apply() {
    const dark = prefs.theme === 'dark' || (prefs.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    wrap.className = 'wrap' + (prefs.theme === 'sepia' ? ' sepia' : dark ? ' dark' : '');
    prog.style.setProperty('--x', '1');
    host.style.setProperty('--size', prefs.size + 'px');
    wrap.style.setProperty('--size', prefs.size + 'px');
    article.classList.toggle('serif', prefs.font === 'serif');
    bSerif.classList.toggle('on', prefs.font === 'serif'); bSans.classList.toggle('on', prefs.font === 'sans');
    for (const k in tb) tb[k].classList.toggle('on', prefs.theme === k);
  }
  function set(p) { Object.assign(prefs, p); apply(); console.debug('${MARK}readerprefs:' + JSON.stringify(prefs)); }
  function close() { host.remove(); document.documentElement.style.overflow = host.__prev || ''; document.removeEventListener('keydown', onKey, true); console.debug('${MARK}reader:off'); }
  function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } }
  wrap.addEventListener('scroll', () => { const h = wrap.scrollHeight - wrap.clientHeight; prog.style.width = (h > 0 ? (wrap.scrollTop / h) * 100 : 0) + '%'; });
  document.addEventListener('keydown', onKey, true);
  apply();
  document.documentElement.style.overflow = 'hidden';
  document.documentElement.appendChild(host);
  console.debug('${MARK}reader:on');
  return 'on';
})(${JSON.stringify(opts || {})})`;
}

function speakScript() {
  return `(function () {
  const synth = window.speechSynthesis;
  if (!synth) return 'none';
  if (synth.speaking || synth.pending) { synth.cancel(); console.debug('${MARK}speak:off'); return 'off'; }
  ${EXTRACT}
  let text = String(window.getSelection() || '').trim();
  if (!text) {
    const rd = document.getElementById('__aurelune_reader');
    const a = rd && rd.shadowRoot && rd.shadowRoot.querySelector('article');
    if (a) text = a.innerText;
    else { const el = __aurPick(); text = el ? el.innerText : (document.body ? document.body.innerText : ''); }
  }
  text = (text || '').replace(/\\s+/g, ' ').trim().slice(0, 60000);
  if (!text) return 'none';
  const parts = text.match(/[^.!?…]+[.!?…]*\\s*/g) || [text];
  const chunks = []; let cur = '';
  for (const p of parts) { if ((cur + p).length > 220 && cur) { chunks.push(cur); cur = p; } else cur += p; }
  if (cur) chunks.push(cur);
  const lang = document.documentElement.lang || navigator.language || 'pl-PL';
  chunks.forEach((c, i) => {
    const u = new SpeechSynthesisUtterance(c.trim());
    u.lang = lang; u.rate = 1;
    if (i === chunks.length - 1) { u.onend = () => console.debug('${MARK}speak:off'); u.onerror = () => console.debug('${MARK}speak:off'); }
    synth.speak(u);
  });
  console.debug('${MARK}speak:on');
  return 'on';
})()`;
}

function pipScript() {
  return `(async function () {
  if (document.pictureInPictureElement) { await document.exitPictureInPicture(); return 'off'; }
  const vids = [...document.querySelectorAll('video')].filter((v) => v.readyState > 0 && !v.disablePictureInPicture && v.videoWidth > 0);
  if (!vids.length) return 'none';
  vids.sort((a, b) => (Number(!a.paused) - Number(!b.paused)) * -1 || (b.clientWidth * b.clientHeight) - (a.clientWidth * a.clientHeight));
  try { await vids[0].requestPictureInPicture(); return 'on'; } catch (e) { return 'none'; }
})()`;
}

const DARK_CSS = `
html { filter: invert(1) hue-rotate(180deg) !important; background: #fff !important; }
img, picture, video, canvas, svg image, iframe, embed, object, [style*="background-image"], [style*="background: url"] { filter: invert(1) hue-rotate(180deg) !important; }
`;

const PAGE_SIZE = `[Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0), Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)]`;

module.exports = { MARK, readerScript, speakScript, pipScript, DARK_CSS, PAGE_SIZE };
