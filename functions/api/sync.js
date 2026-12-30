/* Private sync: the only part of Swing Coach that runs on a server. It keeps sealed boxes and hands them back.
   Matches are locked in the browser with a key made from the player's sync code (src/sync.js). The code and the key never come here,
   so nobody who can open this database can read a match, a deck or a code. Needs a D1 database bound as DB; it sets up its own tables. */
const LIMIT = { body: 1.7e6, items: 60, box: { g: 60e3, d: 60e3, l: 1.4e6 }, space: 25e6, count: 9000, total: 430e6, perDay: 300, page: 250 };
const TABLES = ['CREATE TABLE IF NOT EXISTS spaces(id TEXT PRIMARY KEY, rev INTEGER NOT NULL DEFAULT 0, size INTEGER NOT NULL DEFAULT 0, items INTEGER NOT NULL DEFAULT 0, made TEXT NOT NULL) WITHOUT ROWID',
  'CREATE TABLE IF NOT EXISTS items(space TEXT NOT NULL, k TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL, del INTEGER NOT NULL DEFAULT 0, n INTEGER NOT NULL DEFAULT 0, b TEXT, PRIMARY KEY(space, k, id))',
  'CREATE INDEX IF NOT EXISTS by_rev ON items(space, rev)', 'CREATE TABLE IF NOT EXISTS made(day TEXT PRIMARY KEY, n INTEGER NOT NULL)'];
const say = (status, o) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } }), no = (status, error) => say(status, { error });
const whole = v => Number.isSafeInteger(v) && v >= 0;

export async function onRequestPost({ request, env }) {
  if (!env.DB) return no(503, 'off');
  if (!/^application\/json\b/.test(request.headers.get('content-type') || '')) return no(415, 'bad'); /* also keeps other websites from sending here */
  if (+request.headers.get('content-length') > LIMIT.body) return no(413, 'big');
  const key = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('authorization') || ''); if (!key) return no(401, 'bad');
  let m; try { const t = await request.text(); if (t.length > LIMIT.body) return no(413, 'big'); m = JSON.parse(t); } catch (e) { return no(400, 'bad'); }
  const id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key[1])))].map(b => b.toString(16).padStart(2, '0')).join('');
  const go = () => typeof m?.op === 'string' && Object.hasOwn(OPS, m.op) ? OPS[m.op](env.DB, id, m) : no(400, 'bad');
  try { return await go(); } catch (e) {
    if (/no such table/i.test(e.message)) try { await env.DB.batch(TABLES.map(t => env.DB.prepare(t))); return await go(); } catch (x) { e = x; }
    console.log('sync failed', m?.op, e.message); return no(/full|limit|exceed/i.test(e.message) ? 507 : 500, 'busy');
  }
}

const space = (db, id) => db.prepare('SELECT rev, size, items FROM spaces WHERE id = ?1').bind(id).first();
const OPS = {
  async make(db, id) {
    const day = new Date().toISOString().slice(0, 10), t = await db.prepare('SELECT (SELECT coalesce(sum(size), 0) FROM spaces) size, coalesce((SELECT n FROM made WHERE day = ?1), 0) n').bind(day).first();
    if (t.size > LIMIT.total || t.n >= LIMIT.perDay) return no(507, 'full');
    await db.batch([db.prepare('INSERT INTO spaces(id, made) VALUES(?1, ?2)').bind(id, day), db.prepare('INSERT INTO made(day, n) VALUES(?1, 1) ON CONFLICT(day) DO UPDATE SET n = n + 1').bind(day), db.prepare('DELETE FROM made WHERE day < ?1').bind(day)]);
    return say(200, { rev: 0 });
  },
  /* everything that changed after `since`. Match files are only named; each is fetched when it is opened. */
  async pull(db, id, m) {
    if (!whole(m.since)) return no(400, 'bad'); const s = await space(db, id); if (!s) return no(404, 'gone');
    const { results } = await db.prepare("SELECT k, id, rev, del, CASE WHEN k = 'l' THEN NULL ELSE b END b FROM items WHERE space = ?1 AND rev > ?2 ORDER BY rev LIMIT ?3").bind(id, m.since, LIMIT.page).all();
    return say(200, { items: results, rev: s.rev, more: results.length === LIMIT.page });
  },
  /* One transaction, so two devices saving at once get different numbers. A deleted item only comes back if the sender knew it was deleted. */
  async push(db, id, m) {
    const L = m.items, seen = new Set(); if (!Array.isArray(L) || !L.length || L.length > LIMIT.items || !whole(m.since)) return no(400, 'bad');
    for (const x of L) { const q = x?.k + ':' + x?.id; if (!Object.hasOwn(LIMIT.box, x?.k) || !/^[\w-]{1,40}$/.test(x.id) || seen.has(q) || (x.del ? x.del !== 1 || x.b != null : typeof x.b !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(x.b))) return no(400, 'bad'); if (x.b?.length > LIMIT.box[x.k]) return no(413, 'big'); seen.add(q); }
    const s = await space(db, id); if (!s) return no(404, 'gone'); if (L.some(x => !x.del) && (s.size > LIMIT.space || s.items > LIMIT.count)) return no(507, 'yours');
    const r = await db.batch([
      db.prepare('UPDATE spaces SET rev = rev + ?2 WHERE id = ?1').bind(id, L.length),
      db.prepare(`INSERT INTO items(space, k, id, rev, del, n, b) SELECT ?1, j.value ->> 'k', j.value ->> 'id', (SELECT rev FROM spaces WHERE id = ?1) - ?3 + 1 + j.key, coalesce(j.value ->> 'del', 0), length(coalesce(j.value ->> 'b', '')), j.value ->> 'b' FROM json_each(?2) j WHERE EXISTS (SELECT 1 FROM spaces WHERE id = ?1)
        ON CONFLICT(space, k, id) DO UPDATE SET rev = excluded.rev, del = excluded.del, n = excluded.n, b = excluded.b WHERE items.del = 0 OR excluded.del = 1 OR items.rev <= ?4`).bind(id, JSON.stringify(L), L.length, m.since),
      db.prepare('UPDATE spaces SET (size, items) = (SELECT coalesce(sum(n), 0), count(*) FROM items WHERE space = ?1) WHERE id = ?1').bind(id),
      db.prepare('SELECT rev FROM spaces WHERE id = ?1').bind(id)]);
    const rev = r[3].results[0]?.rev; return rev == null ? no(404, 'gone') : say(200, { rev });
  },
  async log(db, id, m) { if (!/^[\w-]{1,40}$/.test(m.id)) return no(400, 'bad'); const r = await db.prepare("SELECT b FROM items WHERE space = ?1 AND k = 'l' AND id = ?2 AND del = 0").bind(id, m.id).first(); return r ? say(200, r) : no(404, 'none'); },
  async drop(db, id) { await db.batch([db.prepare('DELETE FROM items WHERE space = ?1').bind(id), db.prepare('DELETE FROM spaces WHERE id = ?1').bind(id)]); return say(200, {}); }
};
