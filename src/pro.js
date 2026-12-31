/* The trained player: a neural network from open-optcg (MIT), about 9.6 million numbers, that learned the game by playing itself.
   It only sees what its own seat may see. It plays both sides when a turn is tried out, and says who is ahead afterwards. */
(function (root) {
'use strict';
const O = (typeof module !== 'undefined' && module.exports) ? {} : (root.OPE || {}); let packs = null, own = [], models = new Map(), device = null, gpu = false, given = null;
const get = async u => { const r = await fetch(u); if (!r.ok) throw Error('The trained player did not load.'); return r.json(); };
/* base: folder of the files; extra: Leaders with their own tuned version */
async function load(base, extra) { if (packs) return { gpu }; const S = O.scorer; device = await S.requestGpuDevice(); packs = await get(base + 'scorer-model.json'); own = extra || []; load.base = base; const m = await model(null); gpu = m.onGpu; return { gpu }; }
async function model(leader) {
  if (given) return given; const key = leader && own.includes(leader) ? leader : ''; if (models.has(key)) return models.get(key);
  const p = (async () => { const S = O.scorer, ad = key ? await get(load.base + 'scorer-adapter-' + key.toLowerCase() + '.json') : undefined, m = S.loadCompact(packs, ad); let g = null; try { if (device) g = new S.CompactGpu(device, m); } catch (e) { g = null; }
    if (!g && root.Fast) try { const run = await root.Fast.make(m); return { model: m, onGpu: false, score: async q => { try { return (await m.scoreMany([q], run))[0]; } catch (e) { return m.score(q); } } }; } catch (e) { console.warn('fast maths', e.message); }
    return new S.CompactBatcher(m, g); })(); models.set(key, p); return p;
}
const count = a => a.reduce((o, c) => (o[c] = (o[c] || 0) + 1, o), {});
/* the player for one seat. temp 0 always takes its favorite move; above 0 it sometimes tries its second or third idea */
async function seat(leader, cards) {
  const S = O.scorer, b = await model(leader), ctx = { ownDeck: count(cards) }, rows = b.model.rows;
  const rate = (o, L) => b.score(S.compactDecision(o, L, rows, ctx));
  return {
    player: (temp = 0, R = Math.random) => ({ async chooseAction(o) { if (o.legalActions.length === 1) return o.legalActions[0]; const cut = S.prunedActions(o), L = o.legalActions.filter((_, i) => !cut.has(i)); if (L.length === 1) return L[0]; const { probs } = await rate(o, L); let k = 0; if (temp) { const w = probs.map(p => Math.pow(p, 1 / temp)); let r = R() * w.reduce((x, y) => x + y, 0); while (k < w.length - 1 && (r -= w[k]) > 0) k++; } else for (let i = 1; i < probs.length; i++) if (probs[i] > probs[k]) k = i; return L[k]; } }),
    async win(o) { const { value } = await rate(o, o.legalActions); return (value + 1) / 2; }
  };
}
const api = { load, seat, ready: () => !!(packs || given), use: b => { given = b; }, onGpu: () => gpu }; root.Pro = api;
})(typeof self !== 'undefined' ? self : this);
