/* The whole job in one go, for Cloudflare Pages (build command: npm run cloud, output folder: dist).
   1. start from the stats that are live now   2. add new tournaments and cards   3. take the rules engine as it was on Monday   4. test   5. build
   Anything that fails falls back to the last good version. */
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const R = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), at = f => path.join(R, f), run = (...a) => execFileSync(process.execPath, a, { cwd: R, stdio: 'inherit' });
/* https://1a2b3c.name.pages.dev is one build, https://name.pages.dev is the site */
const site = process.env.SITE_URL || (/^https:\/\/[\w-]+\.([\w-]+\.pages\.dev)$/.exec(process.env.CF_PAGES_URL || '') || [])[1]?.replace(/^/, 'https://');
if (site) for (const f of ['meta.json', 'lists.json']) try {
  const r = await fetch(new URL('data/' + f, site.replace(/\/?$/, '/')), { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw Error(r.status); const live = await r.json(), here = JSON.parse(fs.readFileSync(at('data/' + f)));
  let n = 0; for (const id in live) if (/^[0-9a-f]{24}$/.test(id) && live[id]?.source === 'limitless' && Number.isFinite(Date.parse(live[id].date)) && !(here[id]?.li && !live[id].li)) { here[id] = live[id]; n++; } fs.writeFileSync(at('data/' + f), JSON.stringify(here)); console.log(`${f}: ${n} tournaments carried over from the live site`);
} catch (e) { console.log(`${f}: starting from the saved copy (${e.message})`); }
run('tools/update.mjs', 'cards');
const rules = at('rules/rules.js'), good = fs.readFileSync(rules);
try {
  const d = new Date(), T = fs.mkdtempSync(path.join(os.tmpdir(), 'rules-')), git = (...a) => execFileSync('git', a, { cwd: T, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim(); d.setUTCHours(8, 0, 0, 0); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); if (d > new Date()) d.setUTCDate(d.getUTCDate() - 7);
  git('clone', '-q', '--filter=blob:none', '--no-checkout', 'https://github.com/daavoo/open-optcg', 'up'); const c = git('-C', 'up', 'rev-list', '-1', '--first-parent', '--before=' + d.toISOString(), 'HEAD'); if (!/^[0-9a-f]{40}$/.test(c)) throw Error('no version from before Monday'); git('-C', 'up', 'checkout', '-q', c);
  // never step back to an engine older than the saved one: the trained player needs at least that version
  const have = fs.readFileSync(at('rules/COMMIT'), 'utf8').trim(); try { git('-C', 'up', 'merge-base', '--is-ancestor', have, c); } catch (e) { throw Error('Monday\u2019s version is older than the saved ' + have.slice(0, 7)); }
  run('rules/build.mjs', path.join(T, 'up')); run('tools/test.mjs'); console.log('rules engine: ' + c.slice(0, 7));
} catch (e) { console.log('rules engine: keeping the saved one (' + String(e.message).split('\n')[0] + ')'); fs.writeFileSync(rules, good); run('tools/test.mjs'); }
execFileSync(process.execPath, ['tools/build.mjs'], { cwd: R, stdio: 'inherit', env: { ...process.env, SITE_URL: site === 'https://optcg-coach.pages.dev' ? 'https://tcgswing.com' : site || '' } });
