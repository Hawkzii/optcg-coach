/* The read behind the read: who was ahead, why it moved, and how the deck was used.
   The "who is ahead" number comes from value.js, which was taught on full games played by the rules engine. The older,
   simpler model below is only used if those numbers did not load. */
(function (root) {
'use strict';
const node = typeof module !== 'undefined' && module.exports, G = node ? require('./games.js') : root.Games, V = node ? require('./value.js') : root.Value, M = /*MODEL*/{"w": [-0.944, -1.0147, -0.694, -0.5714, -0.4011, 2.1056, 1.2847, 0.7951, 0.6387, 0.5304, 0.2073, 1.5968, -0.0485, -0.0034, 0.029, 0.2319, -0.0664, -0.0541, -0.7207, 1.6213], "b": -0.5567, "games": 11485, "positions": 127101, "auc": 0.791}/*END*/;
const sum = a => a.reduce((x, y) => x + y, 0), pl = (n, a, b) => n + ' ' + (n === 1 ? a : b || a + 's'), pc = p => Math.round(p * 100) + '%', nm = c => G.card(c).name, list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1], sig = z => 1 / (1 + Math.exp(-z));
const alive = z => Array.isArray(z) ? z.length : +z || 0;
/* life, hand, Characters, their power, counters in hand, Blockers, DON!! */
function side(s, hidden) {
  const ch = s.chars, don = s.don.length + (s.leader.don || 0) + sum(ch.map(c => c.don || 0));
  return [alive(s.life), alive(s.hand), ch.length, sum(ch.map(c => Math.max(0, G.card(c.code).power + (c.delta || 0)))), hidden ? 0 : sum(s.hand.map(c => c.code ? G.card(c.code).counter || 0 : .8)), ch.filter(c => G.card(c.code).blocker).length, don];
}
/* the model's inputs for the player whose turn it is, split by what they are about */
function parts(n, m, o, first) {
  const w = M.w, L = l => [0, 1, 2, 3, 4].map(k => l <= k ? 1 : 0), late = Math.min(n, 16) / 16, a = L(m[0]), b = L(o[0]);
  return { life: sum(a.map((v, i) => v * w[i])) + sum(b.map((v, i) => v * w[5 + i])), cards: (m[1] - o[1]) * (w[10] + w[17] * late) + m[4] / 4 * w[14], board: (m[3] - o[3]) / 10 * (w[11] + w[18] * late) + (m[2] - o[2]) * w[12] + (m[5] - o[5]) * w[13], don: (m[6] - o[6]) * w[15], turn: M.b + first * w[16] + late * w[19] };
}
const NAMES = { life: 'life', cards: 'cards in hand', board: 'the board', don: 'DON!!', deck: 'cards left in the deck' };
function curve(game, me) {
  const out = []; if (!M) return out;
  for (const T of game.turns) {
    if (T.n < 2 || !T.start) continue; const mine = T.owner === me, a = side(T.start[me]), b = side(T.start[3 - me], true), J = V && V.ready() && game.leaders[1] && game.leaders[2] ? V.fromLog(T.start, game.leaders, T.owner, T.n, V.burns(game, T.n)) : null, p = J ? V.parts(J) : mine ? parts(T.n, a, b, game.first === me ? 1 : 0) : parts(T.n, b.map((v, i) => i === 4 ? b[1] * .8 : v), a, game.first && game.first !== me ? 1 : 0), z = sum(Object.values(p)), s = mine ? 1 : -1, net = game.ahead && game.ahead[T.n];
    out.push({ n: T.n, mine, p: net > 0 && net < 1 ? (mine ? net : 1 - net) : sig(s * z), parts: Object.fromEntries(Object.entries(p).map(([k, v]) => [k, s * v])), me: a, opp: b });
  }
  // whoever is about to move looks better at that instant, so the line that is shown is the middle of two readings in a row
  const lg = p => Math.log(Math.max(.003, p) / Math.max(.003, 1 - p)); out.forEach((c, i) => { const q = out[i + 1] || null; c.s = q ? sig((lg(c.p) + lg(q.p)) / 2) : c.p; });
  return out;
}
/* The number is always read at the start of a turn. What happens in a turn shows in the next reading of the same player's kind of turn,
   so a full round (your turn and theirs) is compared with the one before it. */
function shifts(C, game, me) {
  const R = []; for (let i = 0; i + 2 < C.length; i++) { const a = C[i], b = C[i + 2]; if (!a.mine || !b.mine || b.n !== a.n + 2) continue; const d = b.p - a.p, why = Object.keys(NAMES).map(k => ({ k, v: b.parts[k] - a.parts[k] })).filter(x => d > 0 ? x.v > .12 : x.v < -.12).sort((x, y) => Math.abs(y.v) - Math.abs(x.v)).slice(0, 2); R.push({ from: a.n, to: a.n + 1, before: a.p, after: b.p, change: d, why, a, b }); }
  return R;
}
const delta = (x, y, one, many) => x === y ? null : `${one} went from ${x} to ${y}`;
function shiftText(s) {
  const up = s.change > 0, A = s.a, B = s.b, ok = (x, y, mine) => x !== y && (y > x) === (up === mine), f = [];
  for (const { k } of s.why) {
    if (k === 'life') { if (ok(A.me[0], B.me[0], true)) f.push(delta(A.me[0], B.me[0], 'your life')); if (ok(A.opp[0], B.opp[0], false)) f.push(delta(A.opp[0], B.opp[0], 'their life')); }
    if (k === 'cards') { if (ok(A.me[1], B.me[1], true)) f.push(delta(A.me[1], B.me[1], 'your hand')); if (ok(A.opp[1], B.opp[1], false)) f.push(delta(A.opp[1], B.opp[1], 'their hand')); }
    if (k === 'board') { if (ok(A.me[3], B.me[3], true)) f.push(`your Characters went from ${A.me[3] * 1000} to ${B.me[3] * 1000} power in all`); if (ok(A.opp[3], B.opp[3], false)) f.push(`their Characters went from ${A.opp[3] * 1000} to ${B.opp[3] * 1000} power in all`); }
  }
  return { title: `Turns ${s.from} and ${s.to}: about ${pc(s.before)} to ${pc(s.after)}`, up, text: `${s.why.length ? `Mostly ${list(s.why.map(w => NAMES[w.k]))}. ` : ''}${f.length ? list(f).replace(/^./, c => c.toUpperCase()) + '.' : ''}`.trim(), turns: [s.from, s.to], change: s.change };
}
const atLeast = (N, K, n) => { let p = 1; for (let i = 0; i < n; i++) p *= Math.max(0, N - K - i) / (N - i); return 1 - p; };
const permanent = c => { const x = G.card(c); return x.cat === 'C' || x.cat === 'S'; };
function opening(game, me) {
  const o = (game.opening || {})[me]; if (!o || !o.before || o.before.length < 5) return null; const h = o.after || o.before, deck = game.seen[me].filter(Boolean), second = game.first && game.first !== me, don = second ? [2, 4] : [1, 3], early = c => permanent(c) && G.card(c).cost <= don[1], good = h.filter(early), bad = o.before.filter(early), heavy = h.filter(c => G.card(c).cost >= 6), ctr = sum(h.map(c => G.card(c).counter || 0)) * 1000, K = deck.length >= 45 ? deck.filter(early).length : null, odds = K == null ? null : atLeast(deck.length, K, 5);
  const names = a => list([...new Set(a.map(nm))]), text = [];
  if (o.after) text.push(`You sent back a hand with ${bad.length ? `${pl(bad.length, 'early play')} (${names(bad)})` : 'no early play'} and drew ${good.length ? `${pl(good.length, 'early play')} (${names(good)})` : 'no early play again'}.`); else text.push(good.length ? `You kept a hand with ${pl(good.length, 'card')} you could play in your first two turns: ${names(good)}.` : 'You kept a hand with no Character or Stage you could play in your first two turns.');
  text.push(`It held ${pl(heavy.length, 'card')} of cost 6 or more and ${ctr} of counter.`); if (!good.length && !o.after && odds != null) text.push(`A new five from your deck has an early play ${pc(odds)} of the time, so a mulligan was worth a look.`);
  return { hand: h, sentBack: o.after ? o.before : null, early: good.length, heavy: heavy.length, ok: good.length > 0 || !!o.after, text: text.join(' ') };
}
function tempo(game, me) {
  const own = game.turns.filter(t => t.owner === me && t.start && t.done && t.end), rows = own.map(t => { const s = t.start[me], cap = s.don.length + (s.leader.don || 0) + sum(s.chars.map(c => c.don || 0)), left = (t.main || t.end)[me].don.filter(d => !d.rested).length, plays = (t.acts || []).filter(a => a[0] === 'P').map(a => a.slice(2)), hand = s.hand.map(c => c.code).filter(Boolean), could = hand.filter(c => permanent(c) && G.card(c).cost <= cap); return { n: t.n, don: cap, left, used: cap - left, plays, could: [...new Set(could)], swings: t.attacks.length }; }), early = rows.filter(r => r.n <= 8), quiet = early.filter(r => !r.plays.length && r.could.length && r.don >= 2 && r.left >= Math.min(...r.could.map(c => G.card(c).cost)));
  const cap = sum(rows.map(r => r.don)), used = sum(rows.map(r => r.used)); return rows.length ? { rows, usedShare: cap ? used / cap : 0, quiet: quiet.map(r => ({ turn: r.n, left: r.left, cards: r.could.filter(c => G.card(c).cost <= r.left).map(nm).slice(0, 3) })) } : null;
}
/* playing a Character that can't attack yet before swinging shows them your turn for free */
function reveals(game, me) {
  const out = []; for (const t of game.turns) { if (t.owner !== me || !t.start) continue; const A = t.acts || [], i = A.findIndex(a => a[0] === 'S'); if (i < 1) continue; const c = A.slice(0, i).filter(a => a[0] === 'P').map(a => a.slice(2)).filter(id => { const x = G.card(id); return !(game.fx || []).some(f => f.turn === t.n && f.by === me && (f.src === id || f.to === id && f.side === me && f.k !== 'freeze')) && x.cat === 'C' && !x.rush && !x.rushChar && !/\[On Play\]|\[Your Turn\]|\[Activate: Main\]|\[Opponent/i.test(x.text) && !/gains? (?:\+\d|\[)/i.test(x.text); }); if (c.length) out.push({ turn: t.n, cards: [...new Set(c.map(nm))] }); } return out;
}
function cards(game, me) {
  const own = game.turns.filter(t => t.owner === me && t.start), W = {}, w = id => W[id] || (W[id] = { id, name: nm(id) + (G.card(id).cat === 'L' ? ' (Leader)' : ''), plays: 0, swings: 0, hits: 0, drew: 0, lead: G.card(id).cat === 'L' });
  for (const t of own) { for (const a of t.acts || []) if (a[0] === 'P') w(a.slice(2)).plays++; for (const a of t.attacks) { const x = w(a.attacker); x.swings++; if (a.result === 'hit' || a.result === 'life' || a.result === 'win' || (a.result === 'ko' && !a.blocked)) x.hits++; x.drew += (a.counters || []).length + (a.blocked ? 1 : 0); } }
  /* effects count too: a frozen Character is a swing they never got */
  const cost = c => G.card(c).cost || 0, fx = (game.fx || []).filter(f => f.by === me), N = ids => list([...new Set(ids.map(nm))].slice(0, 3)), E = {}; for (const f of fx) ((E[f.src] ??= {})[f.k] ??= []).push(f);
  for (const t of game.turns) if (t.owner !== me) for (const a of t.attacks) if (a.blocked) { const e = (E[a.blocked] ??= {}); (e.block ??= []).push(a); }
  for (const id in E) {
    const e = E[id], x = w(id), of = k => e[k] || [], foe = k => of(k).filter(f => f.side !== me), say = (v, t) => { x.pts += v; x.notes.push([v, t]); }; x.pts = 0; x.notes = [];
    const fr = foe('freeze'), ko = foe('ko'), bo = foe('bounce'), re = foe('rest'), dp = of('deploy').filter(f => f.to !== id), dr = sum(of('draw').map(f => f.n)) - of('pay').length, bl = of('block'), wk = of('weaken').filter(f => f.to), dn = sum(of('don').map(f => f.n)), lf = of('life').length;
    if (fr.length) say(sum(fr.map(f => (G.card(f.to).power >= 5 ? 1.3 : 1) + .05 * cost(f.to))), fr.length > 1 && new Set(fr.map(f => f.to)).size === 1 ? `Froze ${nm(fr[0].to)} ${fr.length} times` : `Froze ${fr.length > 1 ? fr.length + ' Characters: ' : ''}${N(fr.map(f => f.to))}`);
    if (ko.length) say(sum(ko.map(f => .8 + .2 * cost(f.to))), `K.O.\u2019d ${N(ko.map(f => f.to))} by effect`);
    if (bo.length) say(sum(bo.map(f => .6 + .2 * cost(f.to))), `Removed ${N(bo.map(f => f.to))}`);
    if (re.length) say(re.length * .6, `Rested ${N(re.map(f => f.to))}`);
    if (dp.length) say(sum(dp.map(f => .4 + .2 * cost(f.to))), `Brought out ${N(dp.map(f => f.to))}`);
    if (dr > 0) say(dr, `Put you up ${pl(dr, 'card')}`);
    if (bl.length) say(sum(bl.map(a => a.result === 'ko' ? .3 : 1)), `Blocked ${pl(bl.length, 'swing')}`);
    if (lf) say(lf * 1.2, `Added ${lf} life`); if (dn) say(dn * .3, `Stood up ${dn} DON!!`); if (wk.length) say(wk.length * .4, `Weakened ${pl(wk.length, 'target')}`);
    /* K.O.ing your own Character so that it does its effect again */
    const own2 = of('ko').filter(f => f.side === me && fx.some(g => g.src === f.to && g.turn === f.turn && fx.indexOf(g) > fx.indexOf(f))); if (own2.length) say(own2.length * .8, `K.O.’d your own ${N(own2.map(f => f.to))} to use ${own2.length === 1 ? 'its effect' : 'their effects'} again${own2.length > 1 ? `, ${own2.length} times in all` : ''}`);
  }
  const score = x => x.hits * 1.2 + x.drew + (x.pts || 0), best = Object.values(W).filter(x => x.swings || x.notes && x.notes.length).sort((a, b) => score(b) - score(a)).slice(0, 4).map(x => ({ ...x, notes: (x.notes || []).sort((a, b) => b[0] - a[0]).slice(0, 3).map(n => n[1]) })), stuck = [], last = own[own.length - 1]; if (last) { const seen = {}; for (const t of own) for (const c of t.start[me].hand) if (c.code && c.id) (seen[c.id] = seen[c.id] || { code: c.code, turns: [] }).turns.push(t.n); const endHand = new Set(last.start[me].hand.map(c => c.id)); for (const id in seen) { const s = seen[id]; if (s.turns.length >= 4 && endHand.has(id) && (G.card(s.code).counter < 2 || G.card(s.code).cost >= 7)) stuck.push({ id: s.code, name: nm(s.code), turns: s.turns.length, cost: G.card(s.code).cost, counter: G.card(s.code).counter * 1000 }); } }
  return { best, stuck: stuck.sort((a, b) => b.turns - a.turns || a.counter - b.counter).slice(0, 4) };
}
function plan(game, me) {
  const a = G.profile(game, me), b = G.profile(game, 3 - me); if (!a || !b || b.n < 20) return null; const d = (a.draw - b.draw) * 1.2 + (a.cost - b.cost) * .18, role = 'even', dr = p => p.sources ? `about ${p.sources} cards in 50 that draw or search${p.lead ? ', plus the Leader' : ''}` : p.lead ? 'draw from its Leader' : 'almost no draw';
  const more = a.draw - b.draw > .2 ? 'Your deck draws more. ' : b.draw - a.draw > .2 ? 'Their deck draws more. ' : 'Neither deck draws much more than the other. ';
  return { role, mine: a.cost, theirs: b.cost, draw: [a.draw, b.draw], text: `Your cards cost ${a.cost.toFixed(1)} on average and theirs ${b.cost.toFixed(1)}. Yours has ${dr(a)}; theirs has ${dr(b)}. ${more}Ask each turn who has to win soon and who can wait. If your board and hand are getting better faster than theirs, defend and trade. If theirs are, you are the one who has to press. This is a read from the cards seen, so trust your own plan if it differs.` };
}
function read(game, me) {
  if (!game || !game.turns || game.turns.length < 2) return null; const C = curve(game, me), S = shifts(C, game, me), big = S.filter(s => Math.abs(s.change) >= .08).sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, 3).sort((a, b) => a.from - b.from).map(shiftText), T = tempo(game, me), R = reveals(game, me), trig = game.triggers || null, won = game.winner == null ? null : game.winner === me, lessons = [];
  const late = C.filter(c => c.n >= 4 && c !== C[C.length - 1]).map(c => c.s), top = late.length ? Math.max(...late) : 0, low = late.length ? Math.min(...late) : 1;
  let story = null; if (C.length >= 4) story = won === true ? (low < .35 ? `You came back from about ${pc(low)}.` : low >= .48 ? 'You were ahead or even the whole way.' : 'It stayed close until you pulled away.') : won === false ? (top > .65 ? `You were ahead at about ${pc(top)} and it slipped.` : top < .5 ? 'You were behind the whole way, so the early turns matter most here.' : 'It was close, and it tipped their way.') : null;
  if (T) for (const q of T.quiet.slice(0, 2)) lessons.push({ id: 'quiet-turn', turns: [q.turn], title: `Nothing played on turn ${q.turn}`, text: `You ended with ${q.left} DON!! and could have played ${list(q.cards)}. Early turns you skip are hard to get back. Holding it as a counter can be right, so ask if you did that on purpose.` });
  if (R.length >= 2) lessons.push({ id: 'play-first', turns: R.map(r => r.turn), title: 'Swing before you play Characters that can\u2019t attack yet', text: `On ${pl(R.length, 'turn')} you played ${list([...new Set(R.flatMap(r => r.cards))].slice(0, 3))} before swinging. ${R[0].cards.length > 1 ? 'They' : 'It'} did nothing for the swings, and it shows them how much DON!! you have left. Swing first when the order makes no other difference.` });
  return { curve: C, story, shifts: big, opening: opening(game, me), tempo: T, reveals: R, cards: cards(game, me), plan: plan(game, me), triggers: trig ? { mine: trig[me], theirs: trig[3 - me] } : null, lessons, model: V && V.ready() ? V.info() : M ? { games: M.games, auc: M.auc } : null };
}
/* the same facts as plain lines for the written review */
function text(I) {
  if (!I) return ''; const L = ['WHO WAS AHEAD (estimate at the start of each turn, from the player\u2019s side; learned from simulated games): ' + I.curve.map(c => `turn ${c.n} ${pc(c.s)}`).join(', ')]; if (I.story) L.push(I.story);
  I.shifts.forEach(s => L.push(`BIG SHIFT ${s.title}. ${s.text}`)); if (I.opening) L.push('OPENING HAND: ' + I.opening.hand.map(nm).join(', ') + '. ' + I.opening.text); if (I.plan) L.push('SPEED: ' + I.plan.text); if (I.tempo) L.push(`DON!! USED: ${pc(I.tempo.usedShare)} of what was available. By turn: ` + I.tempo.rows.map(r => `turn ${r.n} used ${r.used} of ${r.don}, played ${r.plays.map(nm).join(' and ') || 'nothing'}, ${r.swings} swings`).join('; '));
  if (I.cards.best.length) L.push('CARDS THAT DID THE WORK: ' + I.cards.best.map(c => `${c.name}: ${[...c.notes, ...(c.swings ? [`${c.swings} swings, ${c.hits} got through, ${c.drew} cards or Blockers used to stop it`] : [])].join(', ')}`).join('; ')); if (I.cards.stuck.length) L.push('STUCK IN HAND: ' + I.cards.stuck.map(c => `${c.name}, cost ${c.cost}, ${c.turns} of the player\u2019s turns`).join('; ')); if (I.triggers) L.push(`TRIGGERS USED: player ${I.triggers.mine}, opponent ${I.triggers.theirs}`); I.lessons.forEach(l => L.push(`${l.title}. ${l.text}`)); return L.join('\n');
}
const api = { read, credit: cards, text, curve, side, parts, _setModel: m => Object.assign(M || {}, m), has: () => !!M };
if (node) module.exports = api; else root.Insight = api;
})(typeof self !== 'undefined' ? self : globalThis);
