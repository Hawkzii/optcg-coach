/* Swing engine. Powers are in THOUSANDS. Works in the page, in a Worker and in Node.
   floor   = best plan you can commit to, even if the defender knew the whole plan (they know their hand, you do not)
   ceiling = the chance if you could see their hand and re-plan after every swing
   A life card that is taken joins the defender's hand at once. Triggers and card effects are NOT modelled. */
(function (root) {
'use strict';
const comb = (n, k) => { if (k < 0 || k > n) return 0; let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return r; };
// How much each life card is worth, in "cards". The last ones matter most. A judgement, not a fact.
// o.cw: what one card is worth to the player who is defending. A deck that draws a lot misses a card less.
const LIFE = [0, 3, 5, 6.5, 7.7, 8.7, 9.6, 10.4, 11.2, 12, 12.8];
const WIN = 20;
class Budget extends Error {}

class Solver {
  /* o: leader, life, blockers, blockerPower, hand, unseen, types:[[counter,cost,copies]], defDon, known:[counts...,blank], shield:{v,cost} (active DON!! the defender may rest for v power each), mode:'lethal'|'value' */
  constructor(o) {
    this.o = o; this.L = o.leader; this.life = o.life; this.blk = o.blockers || 0; this.bp = o.blockerPower || 0;
    this.ddon = o.defDon || 0; this.sh = o.shield || null; this.val = o.types.map(t => t[0]); this.cost = o.types.map(t => t[1]);
    this.T = o.types.length; this.lethal = o.mode !== 'value'; this.deadline = o.deadline || Infinity; this.ticks = 0;
    const counters = o.types.reduce((a, t) => a + t[2], 0), unseen = Math.max(o.unseen, counters);
    const pool = [...o.types.map(t => t[2]), unseen - counters];
    const known = o.known || pool.map(() => 0), k = Math.max(0, o.hand - known.reduce((a, b) => a + b, 0));
    if (unseen < k + o.life) throw new Error('Not enough unseen cards left for that hand and life.');
    this.hands = []; const tot = comb(unseen, k);
    const rec = (i, left, h, w) => {
      if (i === pool.length - 1) { if (left <= pool[i]) { const hh = [...h, left]; this.hands.push({ w: w * comb(pool[i], left) / tot, h: hh.map((x, j) => x + known[j]), p: pool.map((x, j) => x - hh[j]) }); } return; }
      for (let x = 0; x <= Math.min(left, pool[i]); x++) rec(i + 1, left - x, [...h, x], w * comb(pool[i], x));
    };
    rec(0, k, [], 1); this.hands = this.hands.filter(x => x.w > 0).sort((a, b) => b.w - a.w);
    this.nodes = new Map(); this.subs = new Map(); this.openMemo = new Map();
  }
  tick() { if ((++this.ticks & 1023) === 0 && Date.now() > this.deadline) throw new Budget('time'); }
  key(life, h, p, blk, don) { let k = life; k = k * 8 + blk; k = k * 16 + don; for (const x of h) k = k * 20 + x; for (const x of p) k = k * 51 + x; return k > 9e15 ? [life, h, p, blk, don].join() : k; }
  leaf(win, life, cards, blk) { return this.lethal ? (win ? 1 : 0) : (win ? WIN : -(LIFE[Math.min(life, 10)] + cards * (this.o.cw || 1) + 1.5 * blk * 0)); }
  subsets(h, need, don) {
    const k = h.join() + '|' + need + '|' + don; let r = this.subs.get(k); if (r) return r; r = [];
    const use = new Array(this.T).fill(0);
    const rec = (i, tot, c) => {
      if (c > don) return;
      if (i === this.T && this.sh) { // DON!! that can be rested for power during a swing (Luffy OP13-001)
        const s = Math.max(0, Math.ceil((need - tot) / this.sh.v)), cc = c + s * this.sh.cost; if (cc <= don && use.every((u, j) => !u || tot - this.val[j] + s * this.sh.v < need)) r.push([use.slice(), cc]); return; }
      if (i === this.T) { if (tot >= need && use.every((u, j) => !u || tot - this.val[j] < need)) r.push([use.slice(), c]); return; }
      for (let u = 0; u <= h[i]; u++) { use[i] = u; rec(i + 1, tot + u * this.val[i], c + u * this.cost[i]); } use[i] = 0;
    };
    rec(0, 0, 0); this.subs.set(k, r); return r;
  }
  take(d, life, h, p, nxt) {
    if (d === 0 || life === 0) return nxt(life, h, p);
    let n = 0; for (const x of p) n += x; if (!n) return nxt(life - d < 0 ? 0 : life - d, h, p);
    let v = 0;
    for (let i = 0; i < p.length; i++) if (p[i]) { const hh = h.slice(), pp = p.slice(); hh[i]++; pp[i]--; v += p[i] / n * this.take(d - 1, life - 1, hh, pp, nxt); }
    return v;
  }
  /* every defender reply with its value; a = {power,da,ub,tp?,worth?} (tp = target character's power) */
  replies(a, life, h, p, blk, don, nxt) {
    const T = a.tp == null ? this.L : a.tp, out = [], cards = h.reduce((x, y) => x + y, 0);
    if (a.power < T) return [{ k: 'none', v: nxt(life, h, p, blk, don) }];
    if (a.tp == null) out.push({ k: 'take', v: life === 0 ? this.leaf(true, 0, cards) : this.take(a.da ? 2 : 1, life, h, p, (l, hh, pp) => nxt(l, hh, pp, blk, don)) });
    else out.push({ k: 'take', v: (this.lethal ? 0 : a.worth || 0) + nxt(life, h, p, blk, don) });
    if (blk && !a.ub) out.push({ k: 'block', v: (this.lethal || a.power < this.bp ? 0 : 1.5) + nxt(life, h, p, blk - 1, don) });
    for (const [use, c] of this.subsets(h, a.power - T + 1, don)) {
      const hh = h.slice(); for (let i = 0; i < use.length; i++) hh[i] -= use[i];
      out.push({ k: 'counter', use, v: nxt(life, hh, p, blk, don - c) });
    }
    return out;
  }
  node(plan) {
    if (!plan.length) return null;
    const k = plan.map(a => [a.power, a.da ? 1 : 0, a.ub ? 1 : 0, a.tp == null ? 'L' : a.tp + '/' + (a.worth || 0)].join(':')).join('>');
    let n = this.nodes.get(k); if (!n) { n = { a: plan[0], next: this.node(plan.slice(1)), memo: new Map() }; this.nodes.set(k, n); } return n;
  }
  fixed(n, life, h, p, blk, don) {
    if (!n) return this.leaf(false, life, h.reduce((x, y) => x + y, 0), blk);
    const k = this.key(life, h, p, blk, don); let v = n.memo.get(k); if (v !== undefined) return v; this.tick();
    v = Infinity; for (const r of this.replies(n.a, life, h, p, blk, don, (...s) => this.fixed(n.next, ...s))) if (r.v < v) v = r.v;
    n.memo.set(k, v); return v;
  }
  valueOf(plan, hands = this.hands) { const n = this.node(plan); let v = 0, w = 0; for (const x of hands) { v += x.w * this.fixed(n, this.life, x.h, x.p, this.blk, this.ddon); w += x.w; } return v / w; }
  open(atks, don, life, h, p, blk, dd) {
    const id = atks.map(a => a.power + (a.da ? 'd' : '') + (a.ub ? 'u' : '')).join() + '|' + don; let m = this.openMemo.get(id); if (!m) this.openMemo.set(id, m = new Map());
    const k = this.key(life, h, p, blk, dd); let best = m.get(k); if (best !== undefined) return best; this.tick();
    best = 0; let tot = 0; for (let i = 0; i < this.T; i++) tot += h[i] * this.val[i];
    for (let i = 0; i < atks.length && best < 1; i++) {
      const a = atks[i]; if (i && atks[i - 1].power === a.power && !!atks[i - 1].da === !!a.da && !!atks[i - 1].ub === !!a.ub) continue;
      const lo = Math.max(0, this.L - a.power), hi = Math.min(don, Math.max(lo, this.L + tot - a.power)), rest = atks.filter((_, j) => j !== i);
      for (let g = lo; g <= hi && best < 1; g++) { let v = Infinity; for (const r of this.replies({ power: a.power + g, da: a.da, ub: a.ub }, life, h, p, blk, dd, (...s) => this.open(rest, don - g, ...s))) v = Math.min(v, r.v); best = Math.max(best, v); }
    }
    m.set(k, best); return best;
  }
}

function* splits(d, n) { if (n === 0) { yield []; return; } if (n === 1) { yield [d]; return; } for (let k = d; k >= 0; k--) for (const r of splits(d - k, n - 1)) yield [k, ...r]; }
function perms(a) { if (a.length < 2) return [a]; const out = [], seen = new Set(); a.forEach((x, i) => { const k = [x.power, x.da, x.ub, x.t ? x.t.id : ''].join(); if (seen.has(k)) return; seen.add(k); for (const r of perms(a.filter((_, j) => j !== i))) out.push([x, ...r]); }); return out; }
const eff = (order, split) => order.map((a, i) => ({ power: a.power + split[i], da: a.da, ub: a.ub, tp: a.t ? a.t.power : undefined, worth: a.t ? a.t.worth : undefined }));
const planKey = e => e.map(a => [a.power, a.da ? 1 : 0, a.ub ? 1 : 0, a.tp == null ? 'L' : a.tp + '/' + a.worth].join(':')).join('>');

function* candidates(atks, don, targets, first) {
  const assign = targets && targets.length ? (function rec(i) { if (i === atks.length) return [[]]; const r = rec(i + 1), out = []; for (const t of [null, ...targets]) for (const x of r) if (!t || !x.includes(t)) out.push([t, ...x]); return out; })(0) : [atks.map(() => null)];
  const seen = new Set();
  for (const as of assign) for (const order of perms(atks.map((a, i) => ({ ...a, t: as[i] })))) for (const sp of splits(don, order.length)) {
    if (first && !(isFirst(order[0], first) && order[0].power + sp[0] === first.power && !order[0].t)) continue;
    const e = eff(order, sp); if (as.some(Boolean) && e.some(a => a.tp != null && a.power < a.tp)) continue;
    const good = e.filter(a => a.power >= (a.tp == null ? targets.L : a.tp)); const k = planKey(good); if (seen.has(k)) continue; seen.add(k); yield { order, sp, e: good };
  }
}

const isFirst = (a, f) => a.power === f.base && !!a.da === !!f.da && !!a.ub === !!f.ub;
/* how many plans a full listing would walk through */
function planCount(n, don, targets) { let as = 0, f = 1; for (let i = 2; i <= n; i++) f *= i; for (let k = 0; k <= Math.min(n, targets); k++) as += comb(n, k) * comb(targets, k) * [1, 1, 2, 6, 24][k]; return as * f * comb(don + n - 1, n - 1); }

/* Big boards: improve good starting plans step by step instead of listing every plan. */
function climb(atks, don, targets, score, dl, first) {
  const seen = new Map(), T = [null, ...targets], n = atks.length;
  const ok = c => (!first || (isFirst(c.order[0], first) && c.order[0].power + c.sp[0] === first.power));
  const test = c => { if (!ok(c)) return null; const e = eff(c.order, c.sp); if (e.some(a => a.tp != null && a.power < a.tp)) return null; const good = e.filter(a => a.power >= (a.tp == null ? targets.L : a.tp)), k = planKey(good); if (seen.has(k)) return seen.get(k); const x = { ...c, e: good }; x.q = score(good); seen.set(k, x); return x; };
  const spread = o => { const sp = o.map((a, i) => i || !first ? Math.max(0, (a.t ? a.t.power : targets.L) - a.power) : first.power - a.power); let left = don - sp.reduce((a, b) => a + b, 0); for (let i = n - 1; left < 0 && i >= 0; i--) { const c = Math.min(sp[i], -left); sp[i] -= c; left += c; } while (left > 0) { let j = -1; for (let i = first ? 1 : 0; i < n; i++) if (j < 0 || o[i].power + sp[i] < o[j].power + sp[j]) j = i; if (j < 0) break; sp[j]++; left--; } return sp; };
  const seeds = [], front = o => { if (!first) return o; const i = o.findIndex(a => isFirst(a, first)); return i < 0 ? o : [o[i], ...o.filter((_, j) => j !== i)]; };
  const up = front(atks.slice().sort((a, b) => a.power - b.power).map(a => ({ ...a, t: null })));
  seeds.push({ order: up, sp: spread(up) }); { const sp = up.map(() => 0); sp[n - 1] = don; if (!first) seeds.push({ order: up, sp }); }
  for (const t of targets) for (let i = 0; i < n; i++) { const o = up.map((a, j) => j === i ? { ...a, t } : a), q = first ? o : [o[i], ...o.filter((_, j) => j !== i)]; seeds.push({ order: q, sp: spread(q) }); }
  try {
  const starts = seeds.map(test).filter(Boolean).sort((a, b) => b.q - a.q).slice(0, 4);
  for (let cur of starts) for (let step = 0; step < 40; step++) {
    let best = cur; const go = c => { const x = test(c); if (x && x.q > best.q + 1e-9) best = x; };
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) { for (const d of [1, 2]) if (cur.sp[i] >= d) { const sp = cur.sp.slice(); sp[i] -= d; sp[j] += d; go({ order: cur.order, sp }); } const o = cur.order.slice(), s = cur.sp.slice(), a = o.splice(i, 1)[0], b = s.splice(i, 1)[0]; o.splice(j, 0, a); s.splice(j, 0, b); go({ order: o, sp: s }); }
    for (let i = 0; i < n; i++) for (const t of T) if (t !== cur.order[i].t && (!t || !cur.order.some(a => a.t === t))) { const o = cur.order.map((a, j) => j === i ? { ...a, t } : a); go({ order: o, sp: cur.sp }); go({ order: o, sp: spread(o) }); }
    if (best === cur || Date.now() > dl) break; cur = best;
  }
  } catch (x) { if (!(x instanceof Budget)) throw x; }
  return [...seen.values()];
}

/* true when the swings could never add up: the defender blocks what they can and still has life left */
function hopeless(o, atks) {
  const dmg = atks.filter(a => a.power + o.don >= o.leader).map(a => ({ d: a.da ? 2 : 1, ub: a.ub })), free = dmg.filter(a => a.ub), rest = dmg.filter(a => !a.ub).sort((a, b) => b.d - a.d).slice(o.blockers || 0);
  return [...free, ...rest].reduce((s, a) => s + a.d, 0) < o.life + 1;
}

/* Best swings. Extra options: valueDon (DON!! the value ranking may use), valueAttackers (names it may use),
   first {base, da, ub, power} (the first swing is fixed: attackers with the same numbers count as the same), lethalOnly. Returns the win chance, the best committed plan, the value ranking and whether every plan was checked. */
function solveAttack(o) {
  const t0 = Date.now(), ms = o.ms || 6000, atks = o.attackers.slice(0, 6).sort((a, b) => a.power - b.power), res = { exact: true, lines: [] };
  const mk = (mode, dl) => new Solver({ ...o, mode, deadline: dl });
  const describe = c => c.order.map((a, i) => ({ name: a.name, base: a.power, don: c.sp[i], power: a.power + c.sp[i], da: !!a.da, ub: !!a.ub, target: a.t ? a.t.name : 'Leader', tp: a.t ? a.t.power : o.leader, need: a.power + c.sp[i] - (a.t ? a.t.power : o.leader) + 1 })).filter(a => a.need > 0);
  // cheap screen on a handful of representative hands, then exact on the best, then branch and bound over the rest while time allows
  const search = (mode, targets, dl, keep) => {
    const val = mode === 'value', pick = val && o.valueAttackers ? atks.filter(a => o.valueAttackers.includes(a.name)) : atks, s = mk(mode, dl), tg = Object.assign(targets.slice(), { L: o.leader }); const dn = val && o.valueDon != null ? o.valueDon : o.don, big = planCount(pick.length, dn, targets.length) > (val ? 12000 : 400000); if (!pick.length) return { s, done: [], plans: 0 }; let all = [], timed = false; const rep = s.hands.slice(0, 6);
    if (big) { if (!val) res.exact = false; try { all = climb(pick, dn, tg, e => s.valueOf(e, rep), dl, o.first); } catch (x) { if (!(x instanceof Budget)) throw x; timed = true; } if (val) res.valueExact = false; } else all = [...candidates(pick, dn, tg, o.first)];
    try { for (const c of all) if (c.q == null) c.q = s.valueOf(c.e, rep); } catch (x) { if (!(x instanceof Budget)) throw x; timed = true; }
    all.sort((a, b) => (b.q ?? -1e9) - (a.q ?? -1e9)); const max = mode === 'value' ? WIN : 1;
    s.deadline = dl + 700; let best = -1e9; const done = [];
    try {
      for (const c of all) {
        let v = 0, left = 1, cut = false; const n = s.node(c.e);
        const need = done.length < keep ? -1e9 : best - (mode === 'value' ? .5 : .0);
        for (const x of s.hands) { v += x.w * s.fixed(n, s.life, x.h, x.p, s.blk, s.ddon); left -= x.w; if (v + left * max < need - 1e-12) { cut = true; break; } }
        if (!cut) { c.v = v; done.push(c); if (v > best) best = v; if (mode === 'lethal' && best > 1 - 1e-12) break; }
      }
    } catch (x) { if (!(x instanceof Budget)) throw x; timed = true; }
    if (timed && all.length > done.length) res.exact = false;
    done.sort((a, b) => b.v - a.v); return { s, done, plans: all.length };
  };
  if (!atks.length) return { ...res, floor: 0, ceiling: 0, plan: [], ms: 0, plans: 0 };
  const none = hopeless(o, atks), L = none ? { done: [], plans: 0 } : search('lethal', [], t0 + ms * .4, 12);
  res.floor = L.done.length ? L.done[0].v : 0; res.plan = L.done.length ? describe(L.done[0]) : []; res.plans = L.plans;
  if (none) res.ceiling = 0; else if (o.lethalOnly) res.ceiling = null; else try { const s = mk('lethal', Date.now() + ms * .25); let v = 0; for (const x of s.hands) v += x.w * s.open(atks, o.don, s.life, x.h, x.p, s.blk, s.ddon); res.ceiling = Math.max(v, res.floor); } catch (x) { if (!(x instanceof Budget)) throw x; res.ceiling = null; }
  if (o.lethalOnly) { res.ms = Date.now() - t0; return res; }
  const start = -mk('value', Infinity).leaf(false, o.life, o.hand, 0);
  const V = search('value', (o.targets || []).slice(0, 3), Date.now() + ms * .35, 40), lt = mk('lethal', Date.now() + 1500), shapes = new Set();
  for (const c of V.done) {
    const sh = c.order.map(a => a.name + '>' + (a.t ? a.t.name : 'L')).sort().join(); if (shapes.has(sh) && res.lines.length > 1 && res.lines.filter(l => l.sh === sh).length > 1) continue; shapes.add(sh);
    let w = null; try { w = lt.valueOf(c.e.filter(a => a.tp == null)); } catch (x) { if (!(x instanceof Budget)) throw x; }
    res.lines.push({ sh, plan: describe(c), value: start + c.v + 0, win: w }); if (res.lines.length >= 5) break;
  }
  if (none && res.lines[0]) { res.plan = res.lines[0].plan; res.plans = V.plans; }
  res.ms = Date.now() - t0; return res;
}

/* Score a line that was actually played: plan = [{power,da,ub,tp?,worth?}] with final powers. */
function scoreLine(o, plan) {
  const dl = Date.now() + 4000, e = plan.filter(a => a.power >= (a.tp == null ? o.leader : a.tp));
  const l = new Solver({ ...o, mode: 'lethal', deadline: dl }), v = new Solver({ ...o, mode: 'value', deadline: dl });
  return { win: l.valueOf(e.filter(a => a.tp == null)), value: -v.leaf(false, o.life, o.hand, 0) + v.valueOf(e) };
}

/* Defending with a hand you know. o.known = your counts per type + blanks. attacks = the swings still coming, in order. */
function solveDefense(o, attacks) {
  const dl = Date.now() + 5000, mk = mode => new Solver({ ...o, hand: o.known.reduce((a, b) => a + b, 0), mode, deadline: dl });
  const run = s => { const n = s.node(attacks.map(a => ({ ...a }))), x = s.hands[0]; return s.replies(n.a, s.life, x.h, x.p, s.blk, s.ddon, (...z) => s.fixed(n.next, ...z)); };
  if (!attacks.length) return [];
  const a = run(mk('lethal')), sv = mk('value'), b = run(sv), start = -sv.leaf(false, o.life, o.known.reduce((x, y) => x + y, 0), 0);
  return a.map((r, i) => ({ k: r.k, use: r.use, survive: 1 - r.v, cost: b[i].v >= WIN - 1e-9 ? null : start + b[i].v })).sort((x, y) => Math.abs(y.survive - x.survive) > .01 ? y.survive - x.survive : (x.cost ?? 99) - (y.cost ?? 99));
}

/* Chance a hidden hand can stop one swing that needs `need` thousand of counter. */
function stopChance(o, need) { const s = new Solver({ ...o, life: 0, mode: 'lethal' }); return s.hands.reduce((v, x) => v + (s.subsets(x.h, need, s.ddon).length ? x.w : 0), 0); }

/* At least `min` of `copies` cards in the first `seen` cards of a `deck`-card deck. */
function atLeast(deck, copies, seen, min) { let v = 0; for (let k = min; k <= Math.min(copies, seen); k++) v += comb(copies, k) * comb(deck - copies, seen - k) / comb(deck, seen); return v; }

const api = { Solver, solveAttack, scoreLine, solveDefense, stopChance, atLeast, hopeless, comb, LIFE, WIN };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(typeof self !== 'undefined' ? self : this);
