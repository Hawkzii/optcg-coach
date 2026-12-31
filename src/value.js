/* Who is ahead, and what each card is worth. The numbers in data/value.json were learned from full games on the rules
   engine: leaders, both boards, both hands, Life, DON!! and turn, against who went on to win. */
(function (root) {
'use strict';
const node = typeof module !== 'undefined' && module.exports, G = node ? require('./games.js') : root.Games;
const has = (t, r) => r.test(t) ? 1 : 0, memo = new Map(); let W = null, info = {}, ROLE = null;
/* what a card says, as numbers */
function says(id) {
  let f = memo.get(id); if (f) return f; const c = G.card(id), t = (c.text || '').replace(/−/g, '-'), g = c.trigger || '';
  f = { cost: c.cost / 10, cost2: Math.max(0, c.cost - 6) / 4, power: c.power / 10, p7: c.power >= 7 ? 1 : 0, c1: c.counter === 1 ? 1 : 0, c2: c.counter >= 2 ? 1 : 0, ev: c.cat === 'E' ? 1 : 0, stage: c.cat === 'S' ? 1 : 0, vanilla: !t ? 1 : 0,
    blocker: has(t, /^\s*\[Blocker\]|\] ?\[Blocker\]|\) ?\[Blocker\]/), rush: c.rush || /\[Rush/.test(t) ? 1 : 0, da: c.da ? 1 : 0, ub: c.ub ? 1 : 0,
    onplay: has(t, /\[On Play\]/), atk: has(t, /\[When Attacking\]/), main: has(t, /\[Activate: Main\]/), onko: has(t, /\[On K\.O\.\]/), oppt: has(t, /\[Opponent's Turn\]|\[On Your Opponent's Attack\]/), ctr: has(t, /\[Counter\]/), trig: g || /\[Trigger\]/.test(t) ? 1 : 0,
    draw: has(t, /\bdraw \d|draw a card/i), search: has(t, /look at \d+ cards? from the top of your deck/i), ko: has(t, /K\.O\. (?:up to|all|\d)/), bounce: has(t, /(?:return|place) up to \d+ (?:of your opponent's )?Characters?[^.]*(?:owner's hand|bottom of the owner)/i),
    lifeup: has(t, /to the top (?:or bottom )?of your Life|add up to \d+ cards? from the top of your deck to the top of your Life/i), disc: has(t, /your opponent (?:trashes|places|chooses|returns)[^.]*hand/i), minus: has(t, /opponent's[^.]*-\d000 power|-\d000 power/), rest: has(t, /rest up to|will not become active/i), cheat: has(t, /play up to \d/i), donup: has(t, /DON!! cards? from your DON!! deck/), cost_: has(t, /you may (?:trash|rest|return|add|place|turn)/i), selfcost: has(t, /DON!! -\d/), gain: has(t, /gains? \+\d000/i), len: Math.min(1, t.length / 400) };
  memo.set(id, f); return f;
}
const phase = n => { const d = n < 20 ? (n >> 1) + 1 : 10; return d <= 4 ? 0 : d <= 7 ? 1 : 2; };
/* p: { n, me:{ leader, life, deck, don, hand:[codes], board:[[code, rested]], stage }, op:{…} }, `me` is about to move */
/* turns of cards left at the pace this player has been going. A player with an empty deck loses at once, so this is a clock */
const KN = [0, 1, 2, 3, 4.5, 6.5, 9], turnsLeft = Z => Z.deck / Math.max(1, Z.burn || 1.6);
function clock(Z) { const t = Math.min(9, turnsLeft(Z)), o = []; for (let i = 0; i < KN.length - 1; i++) { const a = KN[i], b = KN[i + 1]; if (t >= a && t <= b) { const f = (t - a) / (b - a); o.push([i, 1 - f]); if (i + 1 < KN.length - 1) o.push([i + 1, f]); break; } } return o; }
/* how many cards a player goes through per round, from the deck sizes at the start of their own turns */
const burn = a => a.length > 1 ? (a[0] - a[a.length - 1]) / (a.length - 1) : null;
function score(p, put, even) {
  let z = 0; const w = (k, v) => { const x = (W[k] || 0) * v; z += x; if (put) put(k, x); }, ph = phase(p.n); w('one', 1); w('ph' + ph, 1); w('n', p.n / 10);
  for (const [s, Z, O, q] of [['m', p.me, p.op, 1], ['o', p.op, p.me, -1]]) {
    const l = Math.min(6, Z.life), h = Math.min(12, Z.hand.length), B = Z.board, pw = B.map(b => G.card(b[0]).power), big = x => pw.filter(v => v >= x).length, lf = Math.min(4, Z.life);
    w(s + 'life' + l, 1); w(s + 'hand' + h, 1); w(s + 'bd' + Math.min(5, B.length), 1); w(s + 'life*' + ph, l / 5); w(s + 'hand*' + ph, h / 7); if (W['mclk0'] != null) for (const [i, v] of clock(Z)) w(s + 'clk' + i, v); else w(s + 'deck', Math.max(0, 12 - Z.deck) / 12); w(s + 'don', Z.don / 10);
    w(s + 'reach*' + ph, big(5) / 3); w(s + 'big*' + ph, big(7) / 3); w(s + 'rest', B.filter(b => b[1]).length / 3); w(s + 'press', (big(5) + 1) / (1 + O.life)); w(s + 'ctr/' + lf, Z.hand.reduce((a, c) => a + (c ? G.card(c).counter || 0 : .9), 0) / 6); w(s + 'blk/' + lf, B.filter(b => says(b[0]).blocker).length / 2);
    if (!even) w('L:' + Z.leader, q); const own = even && Z.bs ? (info.avg || [0, 0, 0])[ph] - Z.bs[ph] : 0; for (const c of Z.hand) if (c) { one('h', c, Z.leader, ph, q, w, even); if (own) { z += q * own; if (put) put('h:?', q * own); } } else { const v = q * ((info.avg || [0, 0, 0])[ph]); z += v; if (put) put('h:?', v); } for (const b of B) one('b', b[0], Z.leader, ph, q, w, even); if (Z.stage) one('s', Z.stage, Z.leader, ph, q, w, even);
  } return z;
}
function one(z, c, L, ph, q, w, even) { const f = says(c); for (const k in f) if (f[k]) w(z + ph + '.' + k, q * f[k]); w(z + ':' + c, q); if (!even) w(z + ':' + L + '|' + c, q); }
const chance = z => 1 / (1 + Math.exp(-z));
const load = d => { W = d.w; info = d.info || {}; ROLE = d.role || null; };
const api = { says, score, chance, phase, load, ready: () => !!W, info: () => info, win: p => chance(score(p)),
  /* for numbers that are shown: the two decks start level, because the computer that played the games does not play every deck equally well.
     A hand is measured against the average card of its own deck */
  fair: p => chance(score(p, null, true)) };
/* what one card is worth right now: the chance to win with it, less the chance without it (a hand card is swapped for an average one) */
api.worth = (p, side, zone, i) => { const q = structuredClone(p), Z = q[side], now = api.fair(p); Z[zone].splice(i, 1); return (now - api.fair(q)) * (side === 'me' ? 1 : -1); };
/* a board from a match file. `mover` is the player about to move on turn n */
api.fromLog = (s, leaders, mover, n, burns) => { const f = o => { const S = s[o], don = S.don.length + (S.leader.don || 0) + S.chars.reduce((a, c) => a + (c.don || 0), 0); return { leader: leaders[o], life: Array.isArray(S.life) ? S.life.length : +S.life || 0, deck: typeof S.deck === 'number' ? S.deck : S.deck ? S.deck.length : 30, burn: burns && burns[o], bs: burns && burns.bs && burns.bs[o], don: Math.min(10, don), hand: S.hand.map(c => c.code || null), board: S.chars.map(c => [c.code, !!c.rested]), stage: S.stage && S.stage[0] ? S.stage[0].code : null }; }; return { n, me: f(mover), op: f(3 - mover) }; };
api.burns = (game, n) => { const o = {}; for (const w of [1, 2]) { const d = game.turns.filter(t => t.owner === w && t.start && t.n <= n).map(t => t.start[w].deck).filter(x => typeof x === 'number'); o[w] = burn(d.slice(-5)); } const L = game.seen || {}; o.bs = {}; for (const w of [1, 2]) { const C = (L[w] || []).filter(c => c && G.card(c).cat !== 'L'); if (W && C.length >= 12) o.bs[w] = [0, 1, 2].map(ph => C.reduce((a, c) => { one('h', c, '', ph, 1, (k, v) => { a += (W[k] || 0) * v; }, true); return a; }, 0) / C.length); } return o; };
/* the deck as a clock: turns left, and what one card put back would add against what an average card in hand is worth */
api.deck = (p, side) => { const at = d => clock({ deck: d, burn: p[side].burn }).reduce((a, [i, v]) => a + v * (W['mclk' + i] || 0), 0), n = p[side].deck; return { cards: n, burn: Math.max(1, p[side].burn || 1.6), turns: turnsLeft(p[side]), back: (at(n + 3) - at(n)) / 3, card: (info.avg || [.17, .17, .17])[phase(p.n)] }; };
/* one match as a lesson: Leaders, the cards in every zone at the start of each turn, what was played and swung, and who won.
   Built field by field from card codes and numbers, so no name, date or text from the match file can come along */
const okCode = c => typeof c === 'string' && /^(?:[A-Z]{1,4}\d{0,3})-\d{3}$/.test(c) ? c : 0, int = v => Math.max(0, Math.min(99, Math.round(+v || 0)));
api.lesson = g => {
  if (!g || !g.winner || !okCode(g.leaders[1]) || !okCode(g.leaders[2])) return null;
  const zone = S => ({ l: Array.isArray(S.life) ? S.life.map(c => okCode(c && c.code)) : new Array(int(S.life)).fill(0), h: S.hand.map(c => okCode(c.code)), b: S.chars.map(c => okCode(c.code) + (c.rested ? '-' : '')), s: S.stage && S.stage[0] ? okCode(S.stage[0].code) : 0, a: int(S.don.filter(d => !d.rested).length + (S.leader.don || 0) + S.chars.reduce((a, c) => a + (c.don || 0), 0)), r: int(S.don.filter(d => d.rested).length), d: int(S.deck), t: int((S.trash || []).length) });
  const acts = t => (t.acts || []).map(a => { const k = /^[PDAS]$/.test(a[0]) ? a[0] : ''; return k && k + ':' + a.slice(2).split('>').map(c => c === 'L' ? 'L' : okCode(c)).join('>'); }).filter(Boolean).slice(0, 60);
  const T = g.turns.filter(t => t.start).map(t => [int(t.n), t.owner === 1 ? 1 : 2, zone(t.start[1]), zone(t.start[2]), acts(t)]); return T.length >= 4 ? { w: g.winner === 1 ? 1 : 2, f: g.first === 1 ? 1 : g.first === 2 ? 2 : 0, how: g.reason === 'concede' ? 1 : 0, A: [-3, g.leaders[1]], B: [-3, g.leaders[2]], T } : null;
};
/* who is helped by time. Above 0 the player about to move does better the longer the game goes; below 0 they have to win soon.
   Learned from who won the short games and who won the long ones out of positions the judge calls equal */
api.role = p => { if (!ROLE) return null; const keep = W; W = ROLE.w; let z; try { z = score(p, null, true) + ROLE.b; } finally { W = keep; } const [a, b, c, d] = ROLE.q; return { z, k: z <= a ? -2 : z <= b ? -1 : z < c ? 0 : z < d ? 1 : 2 }; };
/* the same total, split by what it is about */
api.parts = p => { const o = { life: 0, cards: 0, board: 0, don: 0, deck: 0, turn: 0 }; score(p, (k, x) => { const q = k.slice(1); o[/^life/.test(q) ? 'life' : /^(?:hand|ctr)/.test(q) || /^h[:\d]/.test(k) ? 'cards' : /^(?:bd|reach|big|rest|press|blk)/.test(q) || /^[bs][:\d]/.test(k) ? 'board' : q === 'don' ? 'don' : /^(?:clk|deck)/.test(q) ? 'deck' : 'turn'] += x; }, true); return o; };
/* every card on the table and in both hands, from one player's side: how many points of win chance it is adding right now */
api.table = (p, me) => { const A = me ? 'me' : 'op', B = me ? 'op' : 'me', L = (s, z) => p[s][z].map((c, i) => ({ code: z === 'board' ? c[0] : c, v: (api.fair(p) - (() => { const q = structuredClone(p); q[s][z].splice(i, 1); return api.fair(q); })()) * (me ? 1 : -1) })).filter(x => x.code); return { hand: L(A, 'hand'), board: L(A, 'board'), theirHand: L(B, 'hand'), theirBoard: L(B, 'board') }; };
/* a card's weight on its own, for ranking cards in one hand */
api.weigh = (zone, c, leader, n) => { let z = 0; if (c && W) one(zone, c, leader, phase(n), 1, (k, v) => { z += (W[k] || 0) * v; }); return z; };
/* an engine state, seen by the player about to move */
api.fromEngine = (s, seat, burns) => { const f = P => ({ leader: P.leaderCardNumber, life: P.life.length, deck: P.deck.length, burn: burns && burns[P === s.players.p1 ? 1 : 2], don: P.activeDon.length + P.restedDon.length, hand: P.hand.map(c => c.cardNumber), board: P.board.map(c => [c.cardNumber, !!c.rested]), stage: P.stage ? P.stage.cardNumber : null }), o = seat === 'p1' ? 'p2' : 'p1'; return { n: s.turn, me: f(s.players[seat]), op: f(s.players[o]) }; };
if (node) module.exports = api; else root.Value = api;
})(typeof self !== 'undefined' ? self : this);
