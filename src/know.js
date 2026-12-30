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
  if (!c) { const f = ' ' + flat(words) + ' ', pop = {}; for (const l in P.C) for (const x in P.C[l]) pop[x] = (pop[x] || 0) + P.C[l][x][0]; c = Object.values(G.DB).filter(x => flat(x.name).length > 2 && f.includes(' ' + flat(x.name) + ' ')).sort((a, b) => flat(b.name).length - flat(a.name).length || (pop[b.id] || 0) - (pop[a.id] || 0))[0]; }
  if (!c) return null; const u = cardUse(P, c.id), L = [`${c.name} (${c.id}): ${c.color}, cost ${c.cost}, ${c.power * 1000} power${c.counter ? `, ${c.counter * 1000} counter` : ''}. ${c.text || 'No effect.'}${c.trigger ? ' ' + c.trigger : ''}`];
  if (c.cat === 'L') { const l = P.L[c.id], r = l && rate(l[1], l[2]); L[0] = `${c.name} (${c.id}): ${c.color} Leader, ${c.cost} life, ${c.power * 1000} power. ${c.text || ''}`; L.push(l ? `${l[0]} of ${P.lists} saved lists are this Leader${r ? `, winning ${r.winRate}% of ${r.games} games` : ''}.` : 'No saved list plays this Leader.'); return { id: c.id, text: L.join('\n\n') }; }
  L.push(!P.lists ? 'No tournament lists are saved yet.' : !u.listsWithIt ? `None of the ${P.lists} saved lists play it.` : `${u.listsWithIt} of ${P.lists} saved lists play it. ${u.byLeader.slice(0, 3).map(x => `${x.leader}: ${x.listsWithIt} of ${x.listsInAll}, about ${x.averageCopies} copies`).join('. ')}.`); return { id: c.id, text: L.join('\n\n') };
}
/* rules, words and how this site works: checked first, so a plain question gets a plain answer */
const ASKS = /\b(?:what|whats|mean|means|explain|how|define|difference|can|does|do|rule|rules|who)\b/, GLOSS = [
  [/\brush\b/, 'Rush: the Character can attack on the turn you play it. Without it, a new Character has to wait until your next turn. Rush: Character is a smaller version that may only attack Characters that turn.'],
  [/\bdouble attack\b/, 'Double Attack: when this card hits their Leader it takes 2 life instead of 1. One exception from the official rulings: at 1 life it takes that life but does not win the game, so you still need another hit. Stop it before smaller swings when you defend.'],
  [/\bunblockable\b/, 'Unblockable: they can\u2019t use a Blocker on this attack. They can still counter it from hand.'],
  [/\bbanish\b/, 'Banish: a life card this attack takes goes to the trash. They don\u2019t get the card and can\u2019t use its Trigger.'],
  [/\bblockers?\b(?! (?:do|should))/, 'Blocker: when they attack, you can rest this Character to make the attack hit it instead. It has to be active, and only one Blocker can be used per attack. When you count for a win, add one swing for each active Blocker they have.'],
  [/\btriggers?\b/, 'Trigger: some cards have a Trigger effect. When you take damage and that card comes off your life, you may use the Trigger instead of adding the card to your hand.'],
  [/\bcounter (?:step|event|card|value|number)s?\b|\bwhat (?:is|are|does) (?:a )?counters?\b|\bhow (?:do|does) counter(?:s|ing)? work\b/, 'Counter: when they attack, you can trash Characters from your hand to add their counter number (+1000 or +2000) to the card being attacked, for that battle. Counter Events do the same with an effect, and most cost DON!!. You need to end up above the attack, so stopping a 7000 swing on a 5000 Leader takes 3000.'],
  [/\bdon\b.*\b(?:work|mean|get|many|limit|max)|\bwhat (?:is|are) don\b/, 'DON!! is what you pay with. You add 2 each turn, or 1 if it is the first turn of the player going first, up to 10. Rest it to play cards, or give it to your Leader or a Character for +1000 each on your turn. It all comes back active at the start of your next turn.'],
  [/\btie[sd]?\b|\b(?:same|equal) power\b/, 'The attacker wins ties. An attack hits when its power is equal to or higher than the target, so to stop it you have to go above it.'],
  [/\battack (?:on )?(?:the )?(?:turn (?:i|you|it)|first turn|turn (?:one|1)\b)|\bsummoning sick/, 'A Character can\u2019t attack on the turn you play it unless it has Rush. Neither player can attack on their own first turn.'],
  [/\b(?:go|going|play|better) first\b|\bfirst or second\b/, 'Going first: you start with 1 DON!! and don\u2019t draw on turn 1, but you reach each DON!! number first. Going second: you start with 2 DON!! and draw a card. Which one is better depends on your deck\u2019s curve: check which turns your best plays land on (1, 3, 5, 7, 9 DON!! going first, 2, 4, 6, 8, 10 going second).'],
  [/\bmulligan\b|\bopening hand\b|\bkeep (?:this|my) hand\b/, 'You may send back all five cards once and draw five new ones. Keep a hand that has something to play in your first two turns, and a card your deck wants early. A hand of only expensive cards is worth a mulligan even if the cards are good. On the Decks screen you can see how often your list opens with an early play.'],
  [/\bhow (?:do|does) (?:i|you|a player) win\b|\bwin condition\b/, 'You win by hitting their Leader when they have no life left. You also win if their deck runs out. So a win takes their life plus one hits, plus one more attacker for each active Blocker.'],
  [/\b(?:how many|deck size|deck rules?|copies)\b.*\b(?:cards? in (?:a|my) deck|deck|copies)\b/, 'A deck is 1 Leader and exactly 50 cards in your Leader\u2019s colors, with at most 4 copies of a card number. You also have 10 DON!! cards.'],
  [/\b(?:character|board) (?:limit|area)\b|\bhow many characters\b/, 'You can have up to 5 Characters and 1 Stage on the board. If you play a sixth Character, you trash one first.'],
  [/\bagainst (?:an? )?(?:aggro|fast)\b|\bbeat (?:an? )?(?:aggro|fast)\b/, 'Against a fast deck: keep a hand with early plays and counters. Take hits while you are at 3 or more life, because each one gives you a card. Trade with their rested Characters when it is cheap. Then save your counters for the last two life. If you get to your big turns with a hand, you are usually the favorite.', 1],
  [/\bagainst (?:an? )?(?:control|slow)\b|\bbeat (?:an? )?(?:control|slow)\b/, 'Against a slow deck: swing every turn you can, starting early. Make them spend cards on every attack, and don\u2019t play more Characters than you need, so one big removal turn doesn\u2019t undo you. Plan which turn you want to finish before their biggest cards land.', 1],
  [/\bsurviv\w* (?:number|percent|%|chance)|\bwhat (?:is|does) (?:the )?survive\b/, 'Survive is your chance to live through the rest of that turn if you give that answer and then defend well. It counts the swings still on their board and assumes their spare DON!! goes on them. Life and Hand show what each answer does right away: taking a hit costs a life and gives you a card.', 1],
  [/\b(?:score|of 100)\b.*\b(?:mean|work|calculated)|\bwhat (?:is|does) (?:the|my) score\b/, 'The score covers your swings and your defence only: how close they came to the best line I can find, turn by turn. It does not grade which cards you played. It is for comparing yourself from game to game. A few points either way mean nothing, and you can lose with a high score.', 1],
], SITE = [
  [/\bphotos?\b|\bpictures?\b|\bcard (?:art|images?)\b/, m => m ? 'Card photos come from your own sim. In Finder, right-click the OPTCGSim app and choose Show Package Contents. Open Contents, Resources, Data, StreamingAssets, then drag the Cards folder onto this page. If you can\u2019t find the app, Settings has a command that opens the right folder for you.' : 'Card photos come from your own sim. Connect or upload your whole sim folder and they are added by themselves. You can also open Settings and pick the Cards folder (OPTCGSim_Data, StreamingAssets, Cards), or drag that folder onto the page. They stay on this device.'],
  [/\b(?:import|upload|add|load|connect)\b.*\b(?:match|matches|game|games|logs?|folder)\b|\bwhere (?:are|is|do i find)\b.*\b(?:match|log|file|folder)/, m => m ? 'On a Mac the sim keeps matches in ~/Library/Application Support/Batsu. On the Home screen press Copy the folder\u2019s path, then Choose the folder. In the window that opens press Command + Shift + G, paste, press Return, then Upload.' : 'Matches are in your sim folder under CombatLogs, AutoSaved. On the Home screen connect the folder that holds OPTCGSim.exe, or drag it onto the page. New matches are picked up while the site is open. On a Mac the sim keeps them in ~/Library/Application Support/Batsu.'],
  [/\b(?:watch|replay|rewatch|playback)\b/, () => 'Open Match replay and press Watch next to a match. The coach explains each turn beside the board. Play stops after every turn so you can read, and you can jump to any turn with the numbers on top or the list by the play button.'],
  [/\b(?:sync|other device|my phone|another computer|two devices)\b/, () => 'Open Settings and turn on sync on the device that has your matches. It gives you a private code. On your other device open Settings and type that code in. Your matches are locked with the code before they leave your device, so keep it to yourself.'],
  [/\b(?:is (?:this|it) free|cost anything|how much (?:is|does) (?:this|the) (?:site|app))\b/, () => 'Yes, it is free, and there is no account.'],
  [/\b(?:private|privacy|who can see|my data)\b/, () => 'Your matches stay in this browser. Nobody else sees them. If you turn on sync, they are locked with your private code before they are sent.']
];
function gloss(q, mac) {
  const s = ' ' + String(q || '').toLowerCase().replace(/[\u2019']/g, '').replace(/don!+/g, 'don').replace(/[?!.,]/g, ' ').replace(/\s+/g, ' ') + ' '; if (/\b(?:best|decks?|black|blue|red|green|purple|yellow|teach)\b/.test(s) && !/\b(?:deck size|deck rules?|in (?:a|my) deck)\b/.test(s) && !/against|beat/.test(s)) return null;
  const site = /\b(?:how|where|cant|can|not|get|show|showing|work|free|cost|see|add|import|upload|help)\b/.test(s) && SITE.find(x => x[0].test(s)); if (site && !/\bmy (?:last|hand)\b/.test(s)) return site[1](mac);
  const h = GLOSS.find(x => x[0].test(s) && (x[2] || ASKS.test(s) || s.trim().split(' ').length < 3 || /mulligan|first|keep/.test(s))); return h ? h[1] : null;
}
const api = { pool, rate, cardUse, build, tech, find, lookup, deckOf, plain, gloss, useIn };
if (node) module.exports = api; else root.Know = api;
})(typeof self !== 'undefined' ? self : globalThis);
