'use strict';
// Podpowiedzi w pasku adresu: karty, zakładki, historia, lista czytelnicza, kalkulator, podpowiedzi wyszukiwarki.

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');

// ---------- kalkulator (bez eval) ----------
function calc(input) {
  const src = String(input || '').trim().replace(/^=/, '').replace(/,/g, '.').replace(/×/g, '*').replace(/÷/g, '/').replace(/\s+/g, '');
  if (!src || src.length > 80) return null;
  if (!/^[0-9a-z+\-*/%^().]+$/i.test(src)) return null;
  if (!/[+\-*/%^]|[a-z]\(/i.test(src)) return null;
  let i = 0;
  const FN = { sqrt: Math.sqrt, sin: (x) => Math.sin(x), cos: (x) => Math.cos(x), tan: (x) => Math.tan(x), log: Math.log10, ln: Math.log, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil };
  const peek = () => src[i];
  function num() {
    const m = /^(\d+\.?\d*|\.\d+)/.exec(src.slice(i));
    if (!m) throw new Error('num');
    i += m[0].length;
    return parseFloat(m[0]);
  }
  function primary() {
    const c = peek();
    if (c === '(') { i++; const v = expr(); if (peek() !== ')') throw new Error('paren'); i++; return v; }
    if (/[a-z]/i.test(c || '')) {
      const m = /^[a-z]+/i.exec(src.slice(i));
      const name = m[0].toLowerCase();
      i += name.length;
      if (name === 'pi') return Math.PI;
      if (name === 'e') return Math.E;
      if (!FN[name] || peek() !== '(') throw new Error('fn');
      i++; const v = expr(); if (peek() !== ')') throw new Error('paren'); i++;
      return FN[name](v);
    }
    const v = num();
    if (peek() === '%' && !/[0-9(a-z.]/i.test(src[i + 1] || '')) { i++; return v / 100; }
    return v;
  }
  function unary() { if (peek() === '-') { i++; return -unary(); } if (peek() === '+') { i++; return unary(); } return primary(); }
  function pow() { const b = unary(); if (peek() === '^') { i++; return Math.pow(b, pow()); } return b; }
  function term() {
    let v = pow();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = src[i++];
      const r = pow();
      v = op === '*' ? v * r : op === '/' ? v / r : v % r;
    }
    return v;
  }
  function expr() {
    let v = term();
    while (peek() === '+' || peek() === '-') { const op = src[i++]; const r = term(); v = op === '+' ? v + r : v - r; }
    return v;
  }
  try {
    const v = expr();
    if (i !== src.length || !Number.isFinite(v)) return null;
    return Math.abs(v) >= 1e15 || (Math.abs(v) < 1e-9 && v !== 0) ? v.toExponential(6) : String(parseFloat(v.toPrecision(12)));
  } catch { return null; }
}

// ---------- ocena dopasowania ----------
function score(q, text) {
  const t = norm(text);
  if (!t) return 0;
  const i = t.indexOf(q);
  if (i < 0) return 0;
  if (t === q) return 100;
  if (i === 0) return 70;
  if (/[\s./:_-]/.test(t[i - 1] || '')) return 50;
  return 30;
}

function hostOf(url) { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } }
function pretty(url) { return String(url).replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''); }

// Najczęściej odwiedzane witryny (dla strony startowej i podpowiedzi).
function topSites(history, limit = 12) {
  const map = new Map();
  for (const h of history) {
    const host = hostOf(h.url);
    if (!host) continue;
    let e = map.get(host);
    if (!e) { e = { host, count: 0, last: 0, url: '', title: '' }; map.set(host, e); }
    e.count++;
    if (h.time > e.last) { e.last = h.time; }
    if (!e.url || (h.url.length < e.url.length && /^https?:\/\/[^/]+\/?$/.test(h.url))) e.url = h.url;
    if (h.title && (!e.title || h.title.length < e.title.length)) e.title = h.title;
  }
  const now = Date.now();
  return [...map.values()]
    .map((e) => ({ ...e, rank: e.count * (1 + 1 / (1 + (now - e.last) / 864e5)) }))
    .sort((a, b) => b.rank - a.rank)
    .slice(0, limit)
    .map((e) => {
      let origin = e.url; try { origin = new URL(e.url).origin + '/'; } catch { /* ignoruj */ }
      return { host: e.host, count: e.count, url: origin, title: e.title || e.host, last: e.last };
    });
}

const ENDPOINTS = {
  duckduckgo: 'https://duckduckgo.com/ac/?type=list&q=%s',
  google: 'https://suggestqueries.google.com/complete/search?client=firefox&q=%s',
  bing: 'https://api.bing.com/osjson.aspx?query=%s',
  brave: 'https://search.brave.com/api/suggest?q=%s',
  ecosia: 'https://ac.ecosia.org/autocomplete?type=list&q=%s',
};

async function online(q, engine) {
  const tpl = ENDPOINTS[engine];
  if (!tpl) return [];
  try {
    const r = await fetch(tpl.replace('%s', encodeURIComponent(q)), { signal: AbortSignal.timeout(900), headers: { 'accept-language': 'pl,en;q=0.8' } });
    if (!r.ok) return [];
    const j = await r.json();
    const list = Array.isArray(j) && Array.isArray(j[1]) ? j[1] : [];
    return list.filter((x) => typeof x === 'string').slice(0, 6);
  } catch { return []; }
}

// ctx: { tabs:[{id,title,url,favicon}], bookmarks, history, reading, settings }
async function build(q, ctx) {
  q = String(q || '').trim().slice(0, 200);
  if (!q) return [];
  const nq = norm(q);
  const out = [];
  const seen = new Set();
  const add = (it) => { const k = it.kind + '|' + (it.url || it.text || ''); if (seen.has(k)) return; seen.add(k); out.push(it); };

  const c = calc(q);
  if (c !== null) add({ kind: 'calc', title: c, sub: q.replace(/^=/, '') + ' =', text: c, score: 1000 });

  const km = q.match(/^(\S{1,10})\s+(.+)$/);
  const kw = km && (ctx.settings.keywords || []).find((x) => x.k === km[1].toLowerCase());
  if (kw) add({ kind: 'keyword', title: `${kw.n}: ${km[2]}`, sub: 'Skrót wyszukiwania „' + kw.k + '”', text: q, score: 900 });

  const hits = [];
  for (const t of ctx.tabs) {
    const sc = Math.max(score(nq, t.title), score(nq, t.url) * 0.8);
    if (sc) hits.push({ kind: 'tab', id: t.id, title: t.title || pretty(t.url), url: t.url, sub: 'Przełącz na kartę', favicon: t.favicon, score: sc + 40 });
  }
  for (const b of ctx.bookmarks) {
    const sc = Math.max(score(nq, b.title), score(nq, b.url) * 0.8);
    if (sc) hits.push({ kind: 'bookmark', title: b.title || pretty(b.url), url: b.url, sub: pretty(b.url), score: sc + 25 });
  }
  for (const r of ctx.reading) {
    const sc = Math.max(score(nq, r.title), score(nq, r.url) * 0.8);
    if (sc) hits.push({ kind: 'reading', title: r.title || pretty(r.url), url: r.url, sub: 'Lista czytelnicza', score: sc + 15 });
  }
  const visits = new Map();
  for (const h of ctx.history.slice(0, 3000)) visits.set(h.url, (visits.get(h.url) || 0) + 1);
  const seenH = new Set();
  for (const h of ctx.history.slice(0, 3000)) {
    if (seenH.has(h.url)) continue;
    seenH.add(h.url);
    const sc = Math.max(score(nq, h.title), score(nq, h.url) * 0.8);
    if (sc) hits.push({ kind: 'history', title: h.title || pretty(h.url), url: h.url, sub: pretty(h.url), score: sc + Math.min(20, Math.log2(1 + visits.get(h.url)) * 4) });
  }
  hits.sort((a, b) => b.score - a.score);
  let n = 0;
  for (const h of hits) { if (n >= 7) break; const before = out.length; add(h); if (out.length > before) n++; }

  // autouzupełnienie domeny z historii
  const top = topSites(ctx.history, 60).find((s) => s.host.startsWith(nq) && !/\s/.test(q));
  const looksUrl = /^[^\s/]+\.[a-z]{2,}([/:?#]\S*)?$/i.test(q) || /^https?:\/\//i.test(q);

  add({ kind: 'search', title: q, sub: 'Szukaj w ' + ctx.engineName, text: q, score: 0 });
  if (looksUrl) out.unshift({ kind: 'url', title: q, sub: 'Otwórz adres', url: /^https?:\/\//i.test(q) ? q : 'https://' + q });
  if (top && !out.some((x) => x.url && hostOf(x.url) === top.host)) out.splice(c !== null ? 1 : 0, 0, { kind: 'history', title: top.title, url: top.url, sub: top.host, score: 0 });

  if (ctx.settings.suggestOnline && !looksUrl && q.length >= 2 && c === null) {
    const list = await online(q, ctx.settings.search);
    for (const s of list) if (norm(s) !== nq) add({ kind: 'suggest', title: s, sub: 'Podpowiedź', text: s });
  }
  return out.slice(0, 11);
}

module.exports = { build, calc, topSites, norm };
