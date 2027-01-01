importScripts('engine.js', 'games.js', 'value.js', 'rules.js', 'fast.js', 'pro.js', 'full.js');
let G = null, key = '';
onmessage = async e => { const { id, fn, args } = e.data; try { let r;
  if (fn === 'cards') { Games.loadCards(args[0]); if (args[1]) Value.load(args[1]); r = true; }
  else if (fn === 'pro') r = await Pro.load(...args);
  else if (fn === 'ahead') r = await Full.proAhead(G);
  else if (fn === 'load') { G = Games.parseAny(args[0]); r = true; }
  else { const T = G.turns.find(t => t.n === args[0]); if (!T) throw new Error('That turn is missing.'); if (fn === 'prep' || fn === 'proPrep' || fn === 'defPrep') { const bad = [...new Set([...G.seen[1], ...G.seen[2], G.leaders[1], G.leaders[2]].filter(c => c && !Full.known(c)))]; if (bad.length) throw new Error('The full engine does not know ' + bad.slice(0, 4).map(c => Games.card(c).name + ' (' + c + ')').join(', ') + (bad.length > 4 ? ' and ' + (bad.length - 4) + ' more' : '') + '. It leaves out OP01 to OP04 and ST01 to ST09.'); } r = await Full[fn](G, T, ...args.slice(1)); }
  postMessage({ id, ok: r }); } catch (x) { postMessage({ id, err: x.message || String(x) }); } };
