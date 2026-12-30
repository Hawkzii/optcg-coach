/* Refreshes the data the site shows. Run by GitHub on a timer (.github/workflows/site.yml), or by hand: node tools/update.mjs [cards]
   - meta.json, lists.json: finished online tournaments from Limitless (standings, pairings, deck lists; no player names)
   - cards.json: the English card list from buhbbl/punk-records
   A step that fails leaves the old file as it was. */
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), need = createRequire(import.meta.url), DAY = 864e5;
const file = n => path.join(ROOT, 'data', n), read = (n, d) => { try { return JSON.parse(fs.readFileSync(file(n), 'utf8')); } catch (e) { return d; } };
const write = (n, o) => { fs.writeFileSync(file(n) + '.tmp', o); fs.renameSync(file(n) + '.tmp', file(n)); };

async function meta() {
  const { create } = need('../src/data.js'), S = { meta: read('meta.json', {}), lists: read('lists.json', {}), settings: {} }; let state = JSON.stringify(read('state.json', {}));
  const API = /^https:\/\/play\.limitlesstcg\.com\/api\/tournaments(?:\?[\w=&]*|\/[0-9a-f]{24}\/(?:standings|pairings))?$/;
  const spawn = (cmd, args) => { const L = {}, out = [], fire = (e, ...v) => (L[e] || []).forEach(f => f(...v)), url = args[args.length - 1], to = args[args.indexOf('--output') + 1]; (async () => { if (!API.test(url)) throw Error('EPERM: ' + url); try { const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'SwingCoach/2 (fan-made One Piece Card Game stats)' }, redirect: 'error', signal: AbortSignal.timeout(40000) }); fs.writeFileSync(to, Buffer.from(await r.arrayBuffer())); out.forEach(f => f(String(r.status))); fire('close', 0); } catch (e) { fire('close', 7); } })().catch(e => fire('error', e)); return { stdout: { on: (_, f) => out.push(f) }, stderr: { on() { } }, on: (e, f) => (L[e] ??= []).push(f), kill: async () => { } }; };
  const p = fs.promises, desktop = { fs: { readFile: async (f, e) => f.endsWith('settings.json') ? state : p.readFile(f, e), writeFile: async (f, d) => { state = d; }, mkdir: async () => { }, exists: async f => fs.existsSync(f), stat: f => p.stat(f), rm: f => p.rm(f, { force: true }), readdir: async () => [] }, childProcess: { spawn }, os: { platform: async () => 'linux', info: async () => ({ homedir: os.homedir(), tmpdir: os.tmpdir() }) }, permissions: { state: async () => 'granted' } };
  const doc = k => { const [c, id] = k.split('/'); return { get: async () => ({ id, exists: !!S[c]?.[id], data: () => S[c]?.[id] }), set: async d => { S[c][id] = d; }, update: async d => { Object.assign(S[c][id], d); } }; }, db = { doc, collection: c => ({ get: async () => ({ docs: Object.entries(S[c] || {}).map(([id, d]) => ({ id, exists: true, data: () => d })) }) }) };
  const P = create({ use: async n => n === 'desktop' ? desktop : null, setInterval: () => 0 }); await P.init(); let added = 0, r;
  for (let i = 0; i < 6; i++) { r = await P.syncMeta(db, { force: true }); added += r.added + r.updated + r.lists; for (const s of r.skipped) console.log('  skipped', s.name, '-', s.why); if (!r.waiting || r.stopped) break; }
  const old = Date.now() - 62 * DAY; for (const c of ['meta', 'lists']) for (const id in S[c]) if (!(Date.parse(S[c][id].date) > old)) delete S[c][id];
  if (!Object.keys(S.meta).length) throw Error('no tournaments left, keeping the old file');
  if (added) { write('meta.json', JSON.stringify(S.meta)); write('lists.json', JSON.stringify(S.lists)); } const { metaBad } = JSON.parse(state); write('state.json', JSON.stringify({ metaBad: metaBad || {} })); write('status.json', JSON.stringify({ ...read('status.json', {}), checkedAt: r.checkedAt }));
  console.log(`meta: ${added} changes, ${Object.keys(S.meta).length} tournaments, ${Object.keys(S.lists).length} with deck lists`);
}

const ID = /^(?:(?:OP|ST|EB|PRB)\d{2}|P)-\d{3}$/, text = t => String(t || '').replace(/<br\s*\/?>/gi, '\n').trim();
export function cardRows(files) {
  const best = new Map(); for (const L of files) for (const c of L) { const b = String(c.id).replace(/_(?:p|r)\d+$/, ''); if (!ID.test(b)) continue; const k = c.id === b ? '' : c.id, o = best.get(b); if (!o || k < o.k) best.set(b, { k, c }); }
  return [...best].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([id, { c }]) => [id, String(c.name), c.category[0], c.colors.join('/'), c.cost || 0, (c.power || 0) / 1000, (c.counter || 0) / 1000, text(c.effect), text(c.trigger), c.types.join('/'), (c.attributes || []).join('/')]);
}
async function cards() {
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'cards-')), git = (...a) => execFileSync('git', a, { cwd: T, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim();
  git('clone', '-q', '--depth', '1', '--filter=blob:none', '--sparse', 'https://github.com/buhbbl/punk-records', 'r'); git('-C', 'r', 'sparse-checkout', 'set', 'english/data'); const when = git('-C', 'r', 'log', '-1', '--format=%cI');
  const dir = path.join(T, 'r/english/data'), rows = cardRows(fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))), old = read('cards.json', []);
  if (rows.length < 2900 || rows.length < old.length - 5 || rows.some(r => !r[1] || !'LCES'.includes(r[2]) || ![r[4], r[5], r[6]].every(Number.isFinite))) throw Error(`the card list looks wrong (${rows.length} cards, had ${old.length}), keeping the old one`);
  const s = '[\n' + rows.map(r => JSON.stringify(r)).join(',\n') + '\n]'; if (s !== '[\n' + old.map(r => JSON.stringify(r)).join(',\n') + '\n]') write('cards.json', s);
  write('status.json', JSON.stringify({ ...read('status.json', {}), cards: new Date(when).toISOString() })); console.log(`cards: ${rows.length}, ${rows.length - old.length} new`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { let bad = 0; for (const [n, f] of [['meta', meta], ...(process.argv.includes('cards') ? [['cards', cards]] : [])]) try { await f(); } catch (e) { bad++; console.log(`::warning::${n} was not updated: ${e.message}`); } if (process.argv.includes('strict') && bad) process.exit(1); }
