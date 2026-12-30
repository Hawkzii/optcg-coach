/* Bundles the open-optcg rules engine (MIT) for the browser: node rules/build.mjs <folder with a copy of open-optcg>
   Its code is only bundled here, never run, and none of its own install steps are used. */
import { build } from 'esbuild'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), UP = fs.realpathSync(process.argv[2]), PK = path.join(UP, 'packages'), al = {}, inside = p => { p = path.resolve(p); if (!p.startsWith(UP + path.sep)) throw Error('outside: ' + p); return p; };
for (const p of ['protocol', 'cards', 'decks', 'engine-core', 'agents']) al[p] = JSON.parse(fs.readFileSync(path.join(PK, p, 'package.json')));
const plug = { name: 'ws', setup(b) {
  b.onResolve({ filter: /^UPSTREAM\// }, a => ({ path: inside(path.join(UP, a.path.slice(9).replace(/\.js$/, '.ts'))) }));
  b.onResolve({ filter: /^@one-piece-sim\// }, a => { const m = a.path.match(/^@one-piece-sim\/([^/]+)(\/.*)?$/), e = al[m[1]].exports; let t = typeof e === 'string' ? e : e['.' + (m[2] || '')]; if (t && typeof t === 'object') t = t.default; if (!t) throw Error('no export ' + a.path); return { path: inside(path.join(PK, m[1], t)) }; });
  b.onResolve({ filter: /^(zod|@noble)/ }, a => a.importer.startsWith(UP) ? b.resolve(a.path, { kind: a.kind, resolveDir: HERE }) : null);
} };
await build({ entryPoints: [path.join(HERE, 'entry.ts')], bundle: true, outfile: path.join(HERE, 'rules.js'), format: 'iife', globalName: 'OPE', platform: 'browser', minify: true, plugins: [plug], target: 'es2022', logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' } });
console.log('rules.js', fs.statSync(path.join(HERE, 'rules.js')).size);
