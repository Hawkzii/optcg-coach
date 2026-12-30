/* What the bot can look up: which cards real tournament lists play, how those lists did, and card search.
   Everything here is counting. Nothing is made up, and every answer carries how many lists it rests on. */
(function (root) {
'use strict';
const node = typeof module !== 'undefined' && module.exports, G = node ? require('./games.js') : root.Games, DAY = 864e5;
const nm = c => (G.DB[c] || {}).name || c, r2 = x => Math.round(x * 100) / 100, pc = x => Math.round(x * 1000) / 10;
/* win rate with a 95% Wilson margin, in percent */
function rate(w, l) { const n = w + l; if (!n) return null; const p = w / n, z = 1.96, d = 1 + z * z / n, m = (p + z * z / (2 * n)) / d, e = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d; return { games: n, winRate: pc(p), from: pc(Math.max(0, m - e)), to: pc(Math.min(1, m + e)) }; }
/* add the saved events together. `part` marks an event where only the top lists are saved so far */
function pool(docs, days) {
  const D = (docs || []).filter(d => d && d.L && d.C && isFinite(Date.parse(d.date))), end = Math.max(0, ...D.map(d => Date.parse(d.date))), use = D.filter(d => Date.parse(d.date) >= end - (days || 30) * DAY), L = {}, C = {}, T = [];
  for (const d of use) {
    for (const c in d.L) { const a = L[c] || (L[c] = [0, 0, 0]); d.L[c].forEach((v, i) => { a[i] += v; }); }
    for (const c in d.C) { const m = C[c] || (C[c] = {}); for (const id in d.C[c]) { const a = m[id] || (m[id] = [0, 0, 0, 0]); d.C[c][id].forEach((v, i) => { a[i] += v; }); } }
    for (const t of d.T || []) T.push({ place: t[0], leader: t[1], wins: t[2], losses: t[3], cards: Object.fromEntries(String(t[4]).split(' ').map(x => { const i = x.lastIndexOf(':'); return [x.slice(0, i), +x.slice(i + 1)]; })), event: d.name, date: d.date, players: d.players });
  }
  return { L, C, T, events: use.length, partial: use.filter(d => d.part).length, lists: Object.values(L).reduce((a, x) => a + x[0], 0), from: use.length ? new Date(Math.min(...use.map(d => Date.parse(d.date)))).toISOString().slice(0, 10) : null, to: end ? new Date(end).toISOString().slice(0, 10) : null };
}
const source = P => ({ lists: P.lists, events: P.events, from: P.from, to: P.to, ...(P.partial ? { note: `${P.partial} of these events only have their top finishing lists saved so far, so win rates run high. Compare cards with each other, not with 50%.` } : null) });
/* one card inside one Leader's lists, with the lists that leave it out next to it */
function useIn(P, id, leader) {
  const l = P.L[leader], v = ((P.C[leader] || {})[id]) || [0, 0, 0, 0]; if (!l) return null; const out = l[0] - v[0], a = rate(v[2], v[3]), b = rate(l[1] - v[2], l[2] - v[3]);
  let read = 'Too few lists to compare.'; if (v[0] && out && a && b && v[0] >= 8 && out >= 8) read = a.from > b.to ? 'Lists with it did clearly better.' : a.to < b.from ? 'Lists with it did clearly worse.' : 'No clear difference between lists with and without it.'; else if (v[0] && !out) read = 'Every saved list plays it.'; else if (!v[0]) read = 'No saved list plays it.';
  return { leader: `${nm(leader)} (${leader})`, listsWithIt: v[0], listsInAll: l[0], share: pc(v[0] / l[0]), averageCopies: v[0] ? r2(v[1] / v[0]) : 0, with: a, without: b, read };
}
function cardUse(P, id, leader) {
  const all = Object.keys(P.L).map(l => useIn(P, id, l)).filter(x => x && x.listsWithIt).sort((a, b) => b.listsWithIt - a.listsWithIt), n = all.reduce((a, x) => a + x.listsWithIt, 0);
  return { card: `${nm(id)} (${id})`, listsWithIt: n, share: P.lists ? pc(n / P.lists) : 0, byLeader: all.slice(0, 8), ...(leader && P.L[leader] ? { inThisLeader: useIn(P, id, leader) } : null), source: source(P) };
}
/* what a Leader's lists agree on, and where they differ */
function build(P, leader, deck) {
  const l = P.L[leader]; if (!l) return { leader: `${nm(leader)} (${leader})`, lists: 0, note: 'No saved lists for this Leader yet.', source: source(P) };
  const R = Object.entries(P.C[leader] || {}).map(([id, v]) => ({ id, name: nm(id), share: pc(v[0] / l[0]), averageCopies: r2(v[1] / v[0]), lists: v[0], ...(deck ? { inYourDeck: deck[id] || 0 } : null) })).sort((a, b) => b.lists - a.lists || b.averageCopies - a.averageCopies);
  const o = { leader: `${nm(leader)} (${leader})`, lists: l[0], record: rate(l[1], l[2]), core: R.filter(x => x.share >= 80), flex: R.filter(x => x.share < 80 && x.share >= 15).slice(0, 24), rare: R.filter(x => x.share < 15).slice(0, 16), source: source(P) };
  if (deck) { const by = Object.fromEntries(R.map(x => [x.id, x])); o.missingCore = o.core.filter(x => !deck[x.id]).map(x => x.id); o.unusualInYours = Object.keys(deck).filter(id => id !== leader && (!by[id] || by[id].share < 15)).map(id => ({ id, name: nm(id), copies: deck[id], share: by[id] ? by[id].share : 0 })); }
  return o;
}
/* a would-be tech card: can it go in, who plays it, what it does to the deck's counters, and which slots are loosest */
function tech(P, id, leader, deck) {
  const c = G.DB[id], L = G.DB[leader]; if (!c) return { error: 'That card is not in the card list.' }; const o = { card: { id, name: c.name, color: c.color, cost: c.cost, power: c.power * 1000, counter: (c.counter || 0) * 1000, type: c.cat, text: c.text, trigger: c.trigger || '' } };
  if (L) { o.leader = `${L.name} (${leader}), ${L.color}`; o.colorFits = c.color.split('/').some(x => L.color.split('/').includes(x)); if (!o.colorFits) o.verdictLimit = 'Its color does not match the Leader, so it cannot go in the deck.'; o.usage = P.L[leader] ? useIn(P, id, leader) : 'No saved lists for this Leader yet.'; }
  o.everywhere = cardUse(P, id).byLeader.slice(0, 5); o.topLists = P.T.filter(t => t.cards[id] && (!leader || t.leader === leader)).slice(0, 4).map(t => ({ place: t.place, record: `${t.wins}-${t.losses}`, copies: t.cards[id], event: t.event, date: t.date.slice(0, 10) }));
  if (deck) {
    const D = Object.entries(deck).filter(([k]) => k !== leader && G.DB[k]), cnt = D.reduce((a, [k, n]) => a + n * (G.DB[k].counter || 0), 0), size = D.reduce((a, [, n]) => a + n, 0) || 1, U = P.L[leader] ? P.C[leader] : null, l = P.L[leader];
    o.yourDeck = { copiesNow: deck[id] || 0, averageCounterPerCard: Math.round(cnt * 1000 / size), sameCost: D.filter(([k]) => G.DB[k].cost === c.cost).map(([k, n]) => `${n}x ${nm(k)} (${k})`).slice(0, 8) };
    o.loosestSlots = D.filter(([k]) => k !== id).map(([k, n]) => ({ id: k, name: nm(k), copies: n, share: U && l ? pc((U[k] || [0])[0] / l[0]) : null, usualCopies: U && U[k] ? r2(U[k][1] / U[k][0]) : 0, counter: (G.DB[k].counter || 0) * 1000 })).sort((a, b) => (a.share ?? 101) - (b.share ?? 101) || (b.copies - b.usualCopies) - (a.copies - a.usualCopies)).slice(0, 6);
  }
  o.source = source(P); return o;
}
const flat = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9+]+/g, ' ').trim();
/* card by number or name: exact first, then the best partial name */
function lookup(q, prefer) {
  const s = String(q || '').trim(), id = (/(?:(?:OP|ST|EB|PRB)\d{2}|P)-\d{3}/i.exec(s) || [])[0]; if (id && G.DB[id.toUpperCase()]) return [G.DB[id.toUpperCase()]];
  const f = flat(s.replace(/\(.*?\)/g, '')); if (!f) return []; const A = Object.values(G.DB), hit = A.filter(c => flat(c.name) === f), some = hit.length ? hit : A.filter(c => (' ' + flat(c.name) + ' ').includes(' ' + f + ' ')), all = some.length ? some : A.filter(c => f.split(' ').every(w => flat(c.name).includes(w)));
  return all.sort((a, b) => ((prefer && prefer[b.id]) || 0) - ((prefer && prefer[a.id]) || 0) || (a.id < b.id ? 1 : -1));
}
function find(o, P) {
  o = o || {}; const T = flat(o.text), col = String(o.color || '').toLowerCase(), cat = { leader: 'L', character: 'C', event: 'E', stage: 'S' }[String(o.kind || '').toLowerCase()], pop = {}; if (P) for (const l in P.C) for (const id in P.C[l]) pop[id] = (pop[id] || 0) + P.C[l][id][0];
  const R = Object.values(G.DB).filter(c => (!col || c.color.toLowerCase().split('/').some(x => col.includes(x))) && (!cat || c.cat === cat) && (o.minCost == null || c.cost >= o.minCost) && (o.maxCost == null || c.cost <= o.maxCost) && (o.minCounter == null || (c.counter || 0) * 1000 >= o.minCounter) && (o.minPower == null || c.power * 1000 >= o.minPower) && (!o.trait || flat(c.types || '').includes(flat(o.trait))) && (!T || T.split(' ').every(w => (flat(c.text) + ' ' + flat(c.trigger) + ' ' + flat(c.name)).includes(w))));
  return { found: R.length, cards: R.sort((a, b) => (pop[b.id] || 0) - (pop[a.id] || 0) || (a.id < b.id ? 1 : -1)).slice(0, 15).map(c => ({ id: c.id, name: c.name, color: c.color, cost: c.cost, power: c.power * 1000, counter: (c.counter || 0) * 1000, text: String(c.text || '').slice(0, 260), trigger: c.trigger || '', listsPlayingIt: pop[c.id] || 0 })) };
}
/* a deck the player pasted or saved, or the list a match log showed */
function deckOf(text) { const o = {}; for (const m of String(text || '').matchAll(/(?:(\d{1,2})\s*x?\s*)?((?:OP|ST|EB|PRB)\d{2}-\d{3}|P-\d{3})(?:\s*x\s*(\d{1,2}))?/gi)) { const id = m[2].toUpperCase(); o[id] = (o[id] || 0) + (+(m[1] || m[3] || 1)); } return o; }
/* answers without Claude: a card's text and who plays it */
function plain(P, q) {
  const words = String(q || '').replace(/[?!.,]/g, ' '), id = (/(?:(?:OP|ST|EB|PRB)\d{2}|P)-\d{3}/i.exec(words) || [])[0]; let c = id && G.DB[id.toUpperCase()];
  if (!c) { const f = ' ' + flat(words) + ' ', pop = {}; for (const l in P.C) for (const x in P.C[l]) pop[x] = (pop[x] || 0) + P.C[l][x][0]; c = Object.values(G.DB).filter(x => flat(x.name).length > 3 && f.includes(' ' + flat(x.name) + ' ')).sort((a, b) => flat(b.name).length - flat(a.name).length || (pop[b.id] || 0) - (pop[a.id] || 0))[0]; }
  if (!c) return null; const u = cardUse(P, c.id), L = [`${c.name} (${c.id}): ${c.color}, cost ${c.cost}, ${c.power * 1000} power${c.counter ? `, ${c.counter * 1000} counter` : ''}. ${c.text || 'No effect.'}${c.trigger ? ' ' + c.trigger : ''}`];
  L.push(!P.lists ? 'No tournament lists are saved yet.' : !u.listsWithIt ? `None of the ${P.lists} saved lists play it.` : `${u.listsWithIt} of ${P.lists} saved lists play it. ${u.byLeader.slice(0, 3).map(x => `${x.leader}: ${x.listsWithIt} of ${x.listsInAll}, about ${x.averageCopies} copies`).join('. ')}.`); return { id: c.id, text: L.join('\n\n') };
}
const api = { pool, rate, cardUse, build, tech, find, lookup, deckOf, plain, useIn };
if (node) module.exports = api; else root.Know = api;
})(typeof self !== 'undefined' ? self : globalThis);
