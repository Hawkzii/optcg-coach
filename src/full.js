/* Whole-turn lines on the full rules engine (open-optcg, MIT). Every line is played out to the end of the game many
   times with the hidden cards reshuffled. Both sides are played by the engine's rules-based AI. */
(function (root) {
'use strict';
const node = typeof module !== 'undefined' && module.exports, O = node ? {} : (root.OPE || {}), G = node ? require('./games.js') : root.Games, V = node ? require('./value.js') : root.Value;
let id = 0; const nid = p => p + (++id);
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function snapshot(g, T) {
  const f = T.start, stuck = G.lockedSet(g, f[T.owner].chars, T.owner, T.n), side = n => { const s = f[n], own = T.owner === n, fc = c => ({ id: nid('c'), cardNumber: c.code, rested: !!c.rested, don: c.don || 0, ...(c.delta ? { power: (G.card(c.code).power + c.delta + (own ? c.don || 0 : 0)) * 1000 } : {}) });
    const deck = g.seen[n].filter(Boolean).slice(0, 50), b = deck.length; if (b) for (let i = 0; deck.length < 50; i++) deck.push(deck[i % b]);
    return { ...(b ? { deckList: deck } : {}), leader: fc(s.leader), hand: s.hand.every(c => c.code) ? s.hand.map(c => ({ id: nid('h'), cardNumber: c.code })) : s.hand.length, characters: s.chars.map(c => ({ ...fc(c), playedThisTurn: c.turn === T.n, ...(own && stuck.has(c) ? { [stuck.get(c) ? 'cannotRestUntilTurn' : 'cannotAttackUntilTurn']: T.n } : {}) })), stage: s.stage[0] ? { id: nid('s'), cardNumber: s.stage[0].code, rested: !!s.stage[0].rested } : null, trash: s.trash.filter(c => c.code).map(c => ({ id: nid('t'), cardNumber: c.code })), life: s.life.length, deckCount: s.deck, don: { active: s.don.filter(d => !d.rested).length, rested: s.don.filter(d => d.rested).length } }; };
  const seat = 'p' + T.owner; return { version: 1, turn: T.n, turnPlayer: seat, seat, step: { kind: 'main' }, ...(g.first ? { first: 'p' + g.first } : {}), players: { p1: side(1), p2: side(2) } };
}
/* reshuffle what the player at `seat` can't see: their own life and deck, and the other side's hand, life and deck */
function reshuffle(st, seat, R) {
  const s = structuredClone(st), mix = zones => { const all = zones.flat(); for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)), t = all[i].cardNumber; all[i].cardNumber = all[j].cardNumber; all[j].cardNumber = t; } };
  const me = s.players[seat], op = s.players[seat === 'p1' ? 'p2' : 'p1'], hid = z => z.filter(c => !c.faceUp); mix([hid(me.life), me.deck]); mix([op.hand, hid(op.life), op.deck]); return s;
}
/* every plan gets the cards this player really drew that turn, in the same order, so the played line can be repeated and no plan is luckier than another. The ideas themselves are written without knowing them. */
function sameDraws(s, seat, draws) {
  const P = s.players[seat], D = P.deck; (draws || []).forEach((c, i) => { if (!c || i >= D.length) return; let j = D.findIndex((x, k) => k >= i && x.cardNumber === c), Z = D; if (j < 0) { Z = P.life; j = Z.findIndex(x => !x.faceUp && x.cardNumber === c); } if (j < 0) { D[i].cardNumber = c; return; } const t = D[i].cardNumber; D[i].cardNumber = c; Z[j].cardNumber = t; }); return s;
}
const codeOf = (st, i) => { if (/^p[12]-leader$/.test(i)) return 'L'; for (const p of ['p1', 'p2']) { const P = st.players[p]; for (const z of [P.board, P.hand, P.stage ? [P.stage] : []]) { const c = z.find(x => x.instanceId === i); if (c) return c.cardNumber; } } return '?'; };
const sig = (st, a) => a.type === 'play-card' ? 'P:' + codeOf(st, a.cardInstanceId) : a.type === 'attach-don' ? 'D:' + codeOf(st, a.targetInstanceId) : a.type === 'activate-main' ? (G.card(a.sourceCardNumber).cat === 'E' ? 'P:' : 'A:') + (/-leader$/.test(a.sourceInstanceId) ? 'L' : a.sourceCardNumber) : a.type === 'attack' ? 'S:' + codeOf(st, a.attackerInstanceId) + '>' + codeOf(st, a.targetInstanceId) : null;
/* Comprehensive Rules 1-2-1-1-2 and 9-2-1-2: a player with no cards left in the deck loses at once. The engine waits for the next draw, so it is settled here. */
function settle(s) {
  if (s.phase === 'finished' || s.phase === 'mulligan') return s; const out = ['p1', 'p2'].filter(p => { const r = (O.cards.get(s.players[p].leaderCardNumber) || {}).rules || {}; return !s.players[p].deck.length && !r.survivesEmptyDeck && !r.winsOnEmptyDeck; }); if (!out.length) return s;
  return { ...s, phase: 'finished', winner: out.length > 1 ? null : out[0] === 'p1' ? 'p2' : 'p1', resultReason: 'deck-exhaustion' };
}
const act = (s, a) => settle(O.applyAction(s, { ...a, revision: s.revision }).state);
const mine = (s, seat, turn) => s.phase === 'main' && s.activePlayer === seat && s.turnPlayerId === seat && s.turn === turn;
const agents = st => ({ p1: new O.local.RegistryRulesAgent(st.players.p1.leaderCardNumber), p2: new O.local.RegistryRulesAgent(st.players.p2.leaderCardNumber) });
const choose = (ag, s) => ag[s.activePlayer].chooseAction(O.observe(s, s.activePlayer));

/* write one possible turn: mostly the AI's choice, sometimes a different legal move */
async function draft(st, seat, ag, R, wild, prefix = []) {
  let s = st, plan = [], n = 0, i = 0; const turn = st.turn;
  while (s.phase !== 'finished' && s.turn === turn && s.turnPlayerId === seat && n++ < 220) {
    let a = await choose(ag, s);
    const la = mine(s, seat, turn) ? O.getLegalActions(s, seat) : null; if (la && la.some(x => x.type === 'pass') && !la.some(x => x.type === 'resolve-effect')) { let w = null; while (i < prefix.length && !w) w = la.find(x => sig(s, x) === prefix[i++]); if (w) a = w; else if (R() < wild) { const alt = la.filter(x => x.type !== 'pass' || R() < .15); if (alt.length) a = alt[Math.floor(R() * alt.length)]; } if (a.type === 'pass') break; const g = sig(s, a); if (g) plan.push(g); if (plan.length > 40) break; }
    s = act(s, a);
  } return plan;
}
/* play the written turn, then let the AI finish the game */
async function playout(st, seat, plan, ag, info, stop, burns, level) {
  let s = st, i = 0, n = 0, gap = false; const turn = st.turn;
  while (s.phase !== 'finished' && n++ < 2500) {
    if (stop) { const q = stop(s); if (q === true) return (level ? V.fair : V.win)(V.fromEngine(s, seat, burns)); if (q) return q; }
    let a;
    const la = mine(s, seat, turn) ? O.getLegalActions(s, seat) : null;
    if (la && la.some(x => x.type === 'pass') && !la.some(x => x.type === 'resolve-effect')) {
      a = null;
      while (i < plan.length && !a) { const w = la.filter(x => sig(s, x) === plan[i]); if (w.length > 1) { const c = await choose(ag, s); a = w.find(x => x.actionId === c.actionId) || w[0]; } else a = w[0]; i++; if (!a) { gap = true; if (info) info.skipped++; } }
      // a step this shuffle did not allow (a card drawn mid-turn, say): let the AI finish the turn instead of wasting it
      if (!a && gap) a = await choose(ag, s);
      if (!a) a = la.find(x => x.type === 'pass') || la[0];
    } else a = await choose(ag, s);
    s = act(s, a); if (info && s.turn !== turn && !info.done) { info.done = true; info.life = s.players[seat === 'p1' ? 'p2' : 'p1'].life.length; }
  }
  if (info && s.turn === turn && s.winner === seat) info.now = true; return s.phase === 'finished' && s.winner ? (s.winner === seat ? 1 : 0) : .5;
}
/* the short look: play the turn and their answer, then judge the position at the start of the next turn instead of playing on.
   Far more shuffles fit in the same time, and a finished game still counts as won or lost. */
const look = (st, seat, plan, ag, info, burns, level) => playout(st, seat, plan, ag, info, s => s.turn >= st.turn + 2 && s.phase === 'main' && s.turnPlayerId === seat && s.activePlayer === seat, burns, level);
const nm = c => c === 'L' ? 'Leader' : G.card(c).name;
function words(plan) { const out = []; let don = {}; for (const p of plan) { const t = p[0], v = p.slice(2); if (t === 'D') { const l = out[out.length - 1]; if (l && l.t === 'D' && l.v === v) l.n++; else out.push({ t, v, n: 1 }); } else out.push({ t, v }); }
  return out.map(x => x.t === 'P' ? 'Play ' + nm(x.v) : x.t === 'D' ? `Give ${x.n} DON!! to ${nm(x.v)}` : x.t === 'A' ? `Use ${x.v === 'L' ? 'your Leader' : nm(x.v)}'s effect` : (([a, b]) => `${nm(a)} swings at ${b === 'L' ? 'their Leader' : nm(b)}`)(x.v.split('>'))); }

/* step 1: ideas for the turn, including the one that was really played */
async function prep(g, T, o = {}) {
  if (!T.start) throw new Error('This turn has no starting board to work from.');
  const P = O.importPosition(snapshot(g, T)), seat = 'p' + T.owner, ag = agents(P.state), R = rng(o.seed || 12345), t0 = Date.now(), L = new Map();
  const played = (T.acts || []).slice(); L.set(played.join('|'), { plan: played, played: true });
  for (let i = 0; i < 90 && L.size < (o.drafts || 28) && Date.now() - t0 < (o.ms || 6000); i++) { const pre = i % 3 === 1 && played.length ? played.slice(0, i % 2 ? played.length : Math.ceil(played.length * R())) : [], p = await draft(reshuffle(P.state, seat, R), seat, ag, R, i > 1 ? .1 + .3 * R() : 0, pre), k = p.join('|'); if (!L.has(k)) L.set(k, { plan: p, ai: !i }); }
  return [...L.values()].map(l => ({ ...l, steps: words(l.plan) }));
}
/* step 2: play each plan out on the same shuffles */
async function run(g, T, plans, seeds, ms, short) {
  const P = O.importPosition(snapshot(g, T)), seat = 'p' + T.owner, ag = agents(P.state), t0 = Date.now(), out = plans.map(() => ({ r: [], now: 0, skipped: 0 })), quick = short && V && V.ready(), B = quick ? V.burns(g, T.n) : null;
  for (const sd of seeds) { if (Date.now() - t0 > ms) break; for (let i = 0; i < plans.length; i++) { const info = { skipped: 0 }; out[i].r.push(await (quick ? look : playout)(sameDraws(reshuffle(P.state, seat, rng(sd)), seat, T.draws), seat, plans[i], ag, info, ...(quick ? [B, short === 'level'] : []))); out[i].now += info.now ? 1 : 0; out[i].skipped += info.skipped; } } return out;
}
/* --- the same two steps with the trained player on both sides --- */
const deckOf = (st, p) => { const P = st.players[p]; return [...P.deck, ...P.hand, ...P.life, ...P.board, ...P.trash, ...(P.stage ? [P.stage] : [])].map(c => c.cardNumber); };
const seats = async st => ({ p1: await root.Pro.seat(st.players.p1.leaderCardNumber, deckOf(st, 'p1')), p2: await root.Pro.seat(st.players.p2.leaderCardNumber, deckOf(st, 'p2')) });
const pair = (S, temp, R, me) => ({ p1: S.p1.player(me === 'p1' ? temp : 0, R), p2: S.p2.player(me === 'p2' ? temp : 0, R) });
async function proPrep(g, T, o = {}) {
  if (!T.start) throw new Error('This turn has no starting board to work from.');
  const st = O.importPosition(snapshot(g, T)).state, seat = 'p' + T.owner, S = await seats(st), R = rng(o.seed || 4242), L = new Map(), played = (T.acts || []).slice(); L.set(played.join('|'), { plan: played, played: true });
  const one = async i => { const r = rng(77 + i * 131), pre = i % 4 === 3 && played.length ? played.slice(0, Math.ceil(played.length * r())) : []; return { i, p: await draft(reshuffle(st, seat, r), seat, pair(S, i ? .8 + .25 * (i % 4) : 0, r, seat), r, 0, pre) }; };
  const N = o.drafts || 16, t0 = Date.now(); for (let i = 0; i < N && L.size < 14 && (i < 2 || Date.now() - t0 < (o.ms || 9000)); i += o.wide || 1) for (const x of await Promise.all(Array.from({ length: Math.min(o.wide || 1, N - i) }, (_, k) => one(i + k)))) { const k = x.p.join('|'); if (!L.has(k)) L.set(k, { plan: x.p, ai: !x.i }); else if (!x.i) L.get(k).ai = true; }
  return [...L.values()].map(l => ({ ...l, steps: words(l.plan) }));
}
/* play the written turn, let the trained player answer for the other side, and ask it who is ahead the next time this seat has a choice to make */
async function proRun(g, T, plans, seeds, ms, wide, need = 1) {
  const st = O.importPosition(snapshot(g, T)).state, seat = 'p' + T.owner, S = await seats(st), ag = pair(S, 0), t0 = Date.now(), out = plans.map(() => ({ r: [], now: 0, skipped: 0 }));
  const stop = s => s.turn > st.turn && s.activePlayer === seat && s.phase !== 'finished' && O.getLegalActions(s, seat).length > 1 ? S[seat].win(O.observe(s, seat)) : null;
  for (let j = 0; j < seeds.length; j += wide || 1) { if (j && Date.now() - t0 > (j < need ? ms * 3 : ms)) break; const set = seeds.slice(j, j + (wide || 1)), R = await Promise.all(set.flatMap(sd => plans.map(async p => { const info = { skipped: 0 }; return { v: await playout(sameDraws(reshuffle(st, seat, rng(sd)), seat, T.draws), seat, p, ag, info, stop), info }; }))); R.forEach((x, k) => { const o = out[k % plans.length]; o.r.push(x.v); o.now += x.info.now ? 1 : 0; o.skipped += x.info.skipped; }); } return out;
}
/* who the trained player thinks is ahead at the start of every turn, from the seat about to move */
async function proAhead(g) { const p = {}; for (const T of g.turns) { if (!T.start || T.n < 2) continue; try { const st = O.importPosition(snapshot(g, T)).state, s = 'p' + T.owner; p[T.n] = Math.round((await (await root.Pro.seat(st.players[s].leaderCardNumber, deckOf(st, s))).win(O.observe(st, s))) * 1000) / 1000; } catch (e) { } } return p; }
/* --- their swing, my answer: the same idea for blocks and counters. Steps: B:card blocks, C:card counters, from a card or an event, X:card:choices uses a card's effect (t=trashed card, m=rest-n DON!!, a=target) --- */
const dsig = (st, a) => a.type === 'block' ? 'B:' + codeOf(st, a.blockerInstanceId) : a.type === 'counter' ? (a.targetInstanceId ? null : 'C:' + codeOf(st, a.cardInstanceId)) : a.type === 'activate-counter-event' ? 'C:' + a.sourceCardNumber : null;
const asked = (s, seat) => (s.phase === 'block' || s.phase === 'counter') && s.activePlayer === seat && !s.pendingEffect;
function swingAt(g, T, i) {
  const x = T.attacks[i]; if (!x || !x.before) throw Error('no board for this swing'); const st = O.importPosition(snapshot(g, { ...T, start: x.before })).state, want = 'S:' + (x.attacker === g.leaders[x.by] ? 'L' : x.attacker) + '>' + (x.leader ? 'L' : x.target);
  if (!O.getLegalActions(st, st.activePlayer).some(a => a.type === 'attack' && sig(st, a) === want)) throw Error('this swing can not be set up'); const spent = []; for (const y of T.attacks.slice(0, i)) for (const f of y.fx || []) if (/\[Once Per Turn\]/.test(G.card(f.src).text || '')) spent.push(f.src);
  return { x, st, want, seat: 'p' + (3 - T.owner), spent };
}
/* an attacker's own [When Attacking] effect is settled in the main phase too, so the phase alone does not say that a swing is over */
const done = s => s.phase === 'finished' || s.phase === 'main' && !s.activeAttack && !s.pendingEffect;
const swing = (st, want) => act(st, O.getLegalActions(st, st.activePlayer).find(a => a.type === 'attack' && sig(st, a) === want));
/* a yes or no question about using a card's effect on this swing */
const offer = (s, seat) => { const e = s.pendingEffect; if (!e || s.activePlayer !== seat || s.turnPlayerId === seat || !G.ANSWERS(e.sourceCardNumber)) return null; const la = O.getLegalActions(s, seat), no = la.find(z => z.option && z.option.kind === 'skip'), yes = la.find(z => z.option && z.option.kind === 'confirm'); return no && yes ? { yes, no, src: e.sourceCardNumber, id: e.sourceInstanceId } : null; };
const pick = z => z.option && z.option.kind === 'mode' ? 'm=' + z.option.mode : z.optionCardNumber ? (z.destination && z.destination.zone === 'trash' || z.option && z.option.zone === 'hand' ? 't=' : 'a=') + z.optionCardNumber : null;
async function answerOut(st, want, seat, plan, ag, info, stop, spent = []) {
  let s = swing(st, want), left = plan ? plan.slice() : null, made = [], over = false, n = 0, using = null; const used = spent.slice(), gone = new Set(); const turn = st.turn;
  while (s.phase !== 'finished' && n++ < 1200) {
    if (!over && done(s)) { over = true; if (!plan) return made; if (left.length) info.skipped += left.length; } const v = over && stop ? stop(s) : null; if (v) return v; let a;
    const q = s.turn === turn ? offer(s, seat) : null; if (q) { using = null; if (gone.has(q.id) || used.includes(q.src)) { if (!gone.has(q.id)) { used.splice(used.indexOf(q.src), 1); gone.add(q.id); } s = act(s, q.no); continue; }
      if (!over && s.phase === 'block') { if (left) { const i = left.findIndex(z => z.startsWith('X:' + q.src)); if (i < 0) { s = act(s, q.no); continue; } using = { want: (left.splice(i, 1)[0].split(':')[2] || '').split('+').filter(Boolean) }; s = act(s, q.yes); continue; } a = await choose(ag, s); if (a.actionId === q.yes.actionId) { using = { i: made.length }; made.push('X:' + q.src + ':'); } s = act(s, a); continue; } }
    /* effects the engine does not ask a yes or no for happen by themselves */
    if (left && !q && !using && s.pendingEffect && s.activePlayer === seat) { const i = left.findIndex(z => z.startsWith('X:' + s.pendingEffect.sourceCardNumber)); if (i >= 0) left.splice(i, 1); }
    if (using && s.pendingEffect && s.activePlayer === seat && !over) { const la = O.getLegalActions(s, seat); a = using.want && la.find(z => using.want.includes(pick(z))); if (a) using.want.splice(using.want.indexOf(pick(a)), 1); else a = await choose(ag, s); const k = pick(a); if (using.i != null && k) made[using.i] += (made[using.i].endsWith(':') ? '' : '+') + k; s = act(s, a); continue; } using = null;
    if (!over && asked(s, seat)) { const la = O.getLegalActions(s, seat); if (left) { a = la.filter(z => left.includes(dsig(s, z))); if (a.length > 1 && a.some(z => z.type !== 'counter' && z.type !== 'block')) { const c = await choose(ag, s); a = a.find(z => z.actionId === c.actionId) || a[0]; } else a = a[0]; if (a) left.splice(left.indexOf(dsig(s, a)), 1); else a = la.find(z => z.type === 'pass') || la[0]; } else { a = await choose(ag, s); const k = dsig(s, a); if (k) made.push(k); else if (a.type === 'counter') return null; } } else a = await choose(ag, s);
    s = act(s, a); if (info && s.phase === 'finished' && s.turn === turn && s.winner !== seat) info.now = true;
  } return plan ? (s.winner ? (s.winner === seat ? 1 : 0) : .5) : made;
}
const dwords = p => { const fx = p.filter(x => x[0] === 'X').map(x => { const [, src, d] = x.split(':'), o = (d || '').split('+'), t = o.filter(z => z[0] === 't').map(z => nm(z.slice(2))), m = o.find(z => z[0] === 'm'), a = o.filter(z => z[0] === 'a').map(z => nm(z.slice(2))), w = G.card(src).cat === 'L' ? 'your Leader' : nm(src), k = m && /\d+/.exec(m); return k ? `Rest ${k[0]} DON!! for ${w}\u2019s effect` : `Use ${w}\u2019s effect${a.length ? ' on ' + a.join(' and ') : ''}${t.length ? ', trashing ' + t.join(' and ') : ''}`; }), b = p.filter(x => x[0] === 'B'), c = p.filter(x => x[0] === 'C').map(x => nm(x.slice(2))), q = [...new Set(c)].map(n => { const k = c.filter(y => y === n).length; return k > 1 ? `${k} ${n}` : n; }); return [...fx, ...b.map(x => 'Block with ' + nm(x.slice(2))), ...(q.length ? ['Counter with ' + q.join(' and ')] : []), ...(p.length ? [] : ['Take it'])]; };
/* ideas for the answer: what was done, taking it, every blocker, the cheapest ways to counter, and what the trained player would do */
async function defPrep(g, T, i, o = {}) {
  const { x, st, want, seat, spent } = swingAt(g, T, i), S = await seats(st), L = new Map(), key = p => p.slice().sort().join('|'), add = (p, f) => { const k = key(p); if (L.has(k)) Object.assign(L.get(k), f); else L.set(k, { plan: p, ...f }); };
  const xs = []; add([...(x.fx || []).map(f => `X:${f.src}:${[f.aim && 'a=' + f.aim, f.trash && 't=' + f.trash, f.don && 'm=rest-' + f.don].filter(Boolean).join('+')}`), ...(x.blocked ? ['B:' + x.blocked] : []), ...x.counters.map(c => 'C:' + c.code)], { played: true }); add([], {});
  let s = swing(st, want), n = 0; const ag0 = pair(S, 0), need = []; const late = spent.slice(); while (n++ < 30 && !done(s)) { const la = O.getLegalActions(s, s.activePlayer), q = offer(s, seat);
    if (q) { const j = late.indexOf(q.src); if (j >= 0) late.splice(j, 1); else if (!xs.some(z => z.startsWith('X:' + q.src))) { let y = act(s, q.yes), got = []; for (let d = 0; d < 4 && y.pendingEffect && y.activePlayer === seat && !offer(y, seat); d++) { const l = O.getLegalActions(y, seat), k = [...new Set(l.map(pick).filter(z => z && z[0] !== 'a'))]; if (k.length) { got = k; break; } y = act(y, await choose(ag0, y)); } const val = z => z[0] === 't' ? (G.card(z.slice(2)).counter || 0) * 3 + G.card(z.slice(2)).cost : 0; for (const k of got.length ? got.sort((a, b) => val(a) - val(b)).slice(0, 4) : ['']) xs.push(`X:${q.src}:${k}`); } s = act(s, q.no); continue; }
    if (asked(s, seat)) { for (const a of la) if (a.type === 'block') add([dsig(s, a)], {}); if (s.phase === 'counter') { const P = la.find(a => a.type === 'pass'), m = P && /([0-9]+) more Counter/.exec(P.summary || ''), gap = m ? Math.ceil(+m[1] / 1000) : 0, C = la.filter(a => a.type === 'counter' && !a.targetInstanceId).map(a => [dsig(s, a), a.counterPower / 1000]); if (gap) { const go = (k, left, p, lo) => { if (left <= 0) { if (lo + left > 0) need.push(p); return; } if (p.length > 3) return; for (let j = k; j < C.length; j++) go(j + 1, left - C[j][1], [...p, C[j][0]], Math.min(lo, C[j][1])); }; go(0, gap, [], 9); } break; } s = act(s, la.find(a => a.type === 'pass') || la[0]); } else s = act(s, await choose(ag0, s)); }
  for (const z of xs) if (L.size < 8) add([z], {});
  const few = Math.min(...need.map(p => p.length)); for (const p of need.filter(p => p.length <= few + 1).sort((a, b) => a.length - b.length)) if (L.size < 11) add(p, {});
  for (const [k, temp] of [[0, 0], [1, .8], [2, 1.1], [3, 1.3], ...(xs.length ? [[4, 1], [5, 1.2], [6, 1.5]] : [])]) { const R = rng(90 + k * 17), p = await answerOut(reshuffle(st, seat, R), want, seat, null, pair(S, temp, R, seat), {}, null, spent); if (p) add(p, k ? {} : { ai: true }); }
  return [...L.values()].map(l => ({ ...l, steps: dwords(l.plan) }));
}
async function defRun(g, T, i, plans, seeds, ms, wide, need = 1) {
  const { st, want, seat, spent } = swingAt(g, T, i), S = await seats(st), ag = pair(S, 0), t0 = Date.now(), out = plans.map(() => ({ r: [], now: 0, skipped: 0 }));
  const stop = s => s.turn > st.turn && s.activePlayer === seat && O.getLegalActions(s, seat).length > 1 ? S[seat].win(O.observe(s, seat)) : null;
  for (let j = 0; j < seeds.length; j += wide || 1) { if (j && Date.now() - t0 > (j < need ? ms * 3 : ms)) break; const set = seeds.slice(j, j + (wide || 1)), R = await Promise.all(set.flatMap(sd => plans.map(async p => { const info = { skipped: 0 }; return { v: await answerOut(reshuffle(st, seat, rng(sd)), want, seat, p, ag, info, stop, spent), info }; }))); R.forEach((z, k) => { const o = out[k % plans.length]; o.r.push(z.v); o.now += z.info.now ? 1 : 0; o.skipped += z.info.skipped; }); } return out;
}
const sdev = a => { const m = a.reduce((x, y) => x + y, 0) / Math.max(1, a.length); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(1, a.length - 1)); };
async function comparePro(ex, K, o = {}, progress = () => {}) {
  const at = o.at == null ? [] : [o.at], [fP, fR] = at.length ? ['defPrep', 'defRun'] : ['proPrep', 'proRun'];
  const t0 = Date.now(), W = o.gpu ? 6 : 1, ms = o.ms || 40000, all = await ex(0, fP, ...at, { wide: W, drafts: o.gpu ? 24 : 16, ms: ms * .25 }), mean = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length); let live = all.slice(), sd = 1 + (o.from || 0); const pl = all.find(l => l.played);
  const round = async (n, budget, need) => { const parts = await Promise.all(Array.from({ length: K }, (_, k) => ex(k, fR, ...at, live.map(l => l.plan), Array.from({ length: Math.ceil(n / K) }, () => sd++ * 7919), budget, W, Math.ceil(need / K)))); live.forEach((l, i) => { l.r = (l.r || []).concat(parts.flatMap(p => p[i].r)); l.now = parts.reduce((a, p) => a + p[i].now, 0); l.skipped = parts.reduce((a, p) => a + p[i].skipped, 0) / Math.max(1, l.r.length); }); };
  const cut = n => { const s = live.slice().sort((a, b) => mean(b.r) - mean(a.r)); live = s.slice(0, n); if (!live.includes(pl)) live.push(pl); };
  progress(.2); await round(o.gpu ? 12 : 6, ms * .3, 4); progress(.5); cut(4); for (const l of live) l.r = []; await round(o.gpu ? 64 : 48, ms * .45, at.length ? 16 : 9); progress(1); if (pl.r.length < 8) throw Error('too slow'); if (at.length && pl.skipped > .1) throw Error('your answer could not be repeated');
  const score = () => live.map(l => { const n = Math.min(l.r.length, pl.r.length), d = Array.from({ length: n }, (_, j) => l.r[j] - pl.r[j]), av = mean(d), se = Math.sqrt(d.reduce((x, y) => x + (y - av) ** 2, 0) / Math.max(1, n - 1) / Math.max(1, n)), w = mean(l.r); return { played: !!l.played, ai: !!l.ai, steps: l.steps, plan: l.plan, win: w, games: l.r.length, judged: true, pro: true, err: Math.max(.02, 2 * sdev(l.r) / Math.sqrt(Math.max(1, l.r.length))), now: l.now / Math.max(1, l.r.length), skipped: l.skipped, gain: av, sure: !l.played && n >= (at.length ? 16 : 8) && av > 2.4 * se && av > .03 }; }).sort((a, b) => b.win - a.win);
  let lines = score(); const best = () => lines.filter(l => l.sure).sort((a, b) => b.gain - a.gain)[0], near = best();
  /* a close call gets a second look on fresh shuffles only: just the better idea against what was played */
  if (near && near.gain < .09) { const keep = live, c = live.find(l => l.plan === near.plan), old = [c.r, pl.r, c.now, pl.now, c.skipped, pl.skipped]; live = [c, pl]; c.r = []; pl.r = []; await round(36, ms * .5, 18); const few = pl.r.length < 18; if (few) [c.r, pl.r, c.now, pl.now, c.skipped, pl.skipped] = old; else { const two = score(), T = two.find(l => !l.played), P = two.find(l => l.played); lines = lines.map(l => l.plan === near.plan ? T : l.played ? P : { ...l, win: P.win + l.gain, sure: l.sure && l.gain < T.gain && T.sure }).sort((a, b) => b.win - a.win); } live = keep; }
  return { v: 2, lines, tried: all.length, ms: Date.now() - t0, pro: true };
}
const known = c => !!O.cards.get(c);
/* ex(k, fn, ...args) runs a step on helper k. Rounds: a wide look and a closer look, both judged after one round of turns, then a final count of whole games on fresh shuffles only. */
async function compare(ex, K, o = {}, progress = () => {}) {
  const ms = o.ms || 40000, t0 = Date.now(), all = await ex(0, 'prep', { ms: ms * .15 }); let live = all.slice(), sd = 1; const mean = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  const round = async (n, budget, short) => { const parts = await Promise.all(Array.from({ length: K }, (_, k) => ex(k, 'run', live.map(l => l.plan), Array.from({ length: Math.ceil(n / K) }, () => sd++ * 7919), budget, short))); live.forEach((l, i) => { l.r = parts.flatMap(p => p[i].r); l.now = parts.reduce((a, p) => a + p[i].now, 0) / Math.max(1, l.r.length); l.skipped = parts.reduce((a, p) => a + p[i].skipped, 0) / Math.max(1, l.r.length); }); };
  const cut = n => { const s = live.slice().sort((a, b) => mean(b.r) - mean(a.r)); live = s.slice(0, n); const p = all.find(l => l.played); if (!live.includes(p)) live.push(p); };
  progress(.15); await round(24, ms * .28, true); progress(.45); cut(8); await round(90, ms * .22, true); progress(.7); cut(3); await round(600, ms * .32);
  /* the computer cannot play some decks at all, and then every line wins (or loses) nearly every game. Whole games say nothing there, so the positions are judged instead */
  const w3 = live.map(l => mean(l.r)); let judged = false; if (V && V.ready() && (Math.max(...w3) < .08 || Math.min(...w3) > .92)) { judged = true; live = all.slice().sort((a, b) => (b.r ? mean(b.r) : 0) - (a.r ? mean(a.r) : 0)).slice(0, 12); const p = all.find(l => l.played); if (!live.includes(p)) live.push(p); await round(24, ms * .12, 'level'); cut(4); await round(160, ms * .2, 'level'); }
  progress(1);
  const pl = live.find(l => l.played);
  const lines = live.map(l => { const n = Math.min(l.r.length, pl.r.length), d = Array.from({ length: n }, (_, j) => l.r[j] - pl.r[j]), av = mean(d), se = Math.sqrt(d.reduce((x, y) => x + (y - av) ** 2, 0) / Math.max(1, n - 1) / Math.max(1, n)), w = mean(l.r); return { played: !!l.played, ai: !!l.ai, steps: l.steps, plan: l.plan, win: w, games: l.r.length, ...(judged ? { judged } : {}), err: 2 * Math.sqrt(Math.max(.005, w * (1 - w)) / Math.max(1, l.r.length)), now: l.now, skipped: l.skipped, gain: av, sure: !l.played && n >= 30 && av > 2.2 * se && av > .02 }; }).sort((a, b) => b.win - a.win);
  return { lines, tried: all.length, ms: Date.now() - t0 };
}
const api = { x: { rng, reshuffle, draft, playout, look, agents, sig }, prep, run, compare, proAhead, proPrep, proRun, defPrep, defRun, comparePro, snapshot, words, known, act, settle, O }; if (node) module.exports = api; else root.Full = api;
})(typeof self !== 'undefined' ? self : this);
