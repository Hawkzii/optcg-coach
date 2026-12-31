importScripts('engine.js', 'games.js', 'value.js');
onmessage = e => { const { id, fn, args } = e.data; try { let r;
  if (fn === 'cards') { Games.loadCards(args[0]); if (args[1]) Value.load(args[1]); r = true; }
  else if (fn === 'review') { const g = Games.parseAny(args[0]); if (!g) throw new Error('NOT_A_LOG'); if (!g.turns.length) throw new Error('No turns were found in that file.'); const me = args[1] || 1; r = { game: { source: g.source, names: g.names, leaders: g.leaders, first: g.first, winner: g.winner, reason: g.reason, warn: g.warn, multi: g.multi, cut: g.cut, sameName: g.sameName, unread: g.unread, checks: g.checks, turns: g.turns.map(t => ({ n: t.n, owner: t.owner, log: t.log, acts: t.acts, done: t.done, hand: ((t.start || t.attacks[0]?.before || t.end || {})[me]?.hand || []).map(c => c.code) })) }, review: Games.review(g, me, p => postMessage({ id, progress: p })) }; }
  else r = Engine[fn](...args);
  postMessage({ id, ok: r }); } catch (x) { postMessage({ id, err: x.message || String(x) }); } };
