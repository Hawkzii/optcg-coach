/* Private sync for the web app. One code per player, no account. Everything is packed and locked here, with a key made from the code,
   before it is sent; the server (functions/api/sync.js) never gets the code. H is how this file reaches the app's saved data. */
self.SwingSync = H => {
  'use strict';
  const KEY = 'sc2:sync', AB = '0123456789ABCDEFGHJKMNPQRSTVWXYZ', enc = new TextEncoder(), W = { cur: null, box: null };
  const load = () => { try { const o = JSON.parse(localStorage.getItem(KEY)); return o && typeof o.code === 'string' ? { since: 0, dirty: {}, logs: {}, ...o } : null; } catch (e) { return null; } };
  const upd = f => { const s = load(); if (!s) return null; f(s); localStorage.setItem(KEY, JSON.stringify(s)); return s; };
  const norm = t => { t = String(t || ''); const m = /[#&]sync=([\w-]+)/.exec(t); t = (m ? m[1] : t).toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, ''); return t.length === 20 && [...t].every(c => AB.includes(c)) ? t.match(/.{4}/g).join('-') : null; };
  const fresh = () => norm([...crypto.getRandomValues(new Uint8Array(20))].map(b => AB[b & 31]).join(''));
  const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }, un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const through = async (u, t) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(t)).arrayBuffer());
  async function keys(code) {
    if (W.cur === code) return W.box; const raw = await crypto.subtle.importKey('raw', enc.encode(code), 'HKDF', false, ['deriveBits', 'deriveKey']), H2 = info => ({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('swing-coach-sync-1'), info: enc.encode(info) });
    const id = [...new Uint8Array(await crypto.subtle.deriveBits(H2('place'), raw, 256))].map(b => b.toString(16).padStart(2, '0')).join(''), key = await crypto.subtle.deriveKey(H2('lock'), raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    W.cur = code; return W.box = { id, key };
  }
  const seal = async (B, q, o) => { const iv = crypto.getRandomValues(new Uint8Array(12)), z = await through(enc.encode(JSON.stringify(o)), new CompressionStream('gzip')), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(q) }, B.key, z)), u = new Uint8Array(12 + c.length); u.set(iv); u.set(c, 12); return b64(u); };
  const open = async (B, q, s) => { const u = un64(s); return JSON.parse(new TextDecoder().decode(await through(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12), additionalData: enc.encode(q) }, B.key, u.subarray(12))), new DecompressionStream('gzip')))); };
  const SAY = { gone: 'There is no saved history under that code. Check it and try again.', full: 'Sync is full for today. Try again tomorrow.', yours: 'Your online copy is full. Delete some old matches to make room.', big: 'That was too big to sync.', off: 'Sync is not available right now.', net: 'No connection. Your matches are safe here and will sync later.', busy: 'Sync did not answer. It will try again by itself.' };
  const fail = k => Object.assign(Error(SAY[k] || SAY.busy), { kind: k });
  async function ask(B, o) {
    let r; try { r = await fetch('api/sync', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + B.id }, body: JSON.stringify(o), cache: 'no-store', signal: AbortSignal.timeout(30000) }); } catch (e) { throw fail('net'); }
    let j = null; try { j = await r.json(); } catch (e) { } if (!r.ok || !j) throw fail(j?.error || (r.status === 404 || r.status === 405 ? 'off' : 'busy')); return j;
  }
  const KIND = { g: 'games', d: 'decks' }, T = { t: 0, err: '', busy: false }, tell = () => { try { H.changed(); } catch (e) { } };

  async function run() {
    let s = load(); if (!s) return; const code = s.code, B = await keys(code), mine = () => load()?.code === code; H.fresh();
    /* the first time on a device: take everything online, then add whatever only this device has */
    const had = s.first ? new Set() : null; if (s.first) s = upd(x => { x.since = 0; });
    for (let more = true; more;) {
      const r = await ask(B, { op: 'pull', since: s.since }); if (!mine()) return; const got = [];
      for (const x of r.items) { const q = x.k + ':' + x.id; let doc = null; if (!x.del && KIND[x.k]) try { doc = await open(B, q, x.b); } catch (e) { continue; } got.push([x, q, doc]); }
      if (!mine()) return; s = load(); const again = [], drop = [];
      for (const [x, q, doc] of got) {
        had?.add(q); if (x.k === 'l') continue; const c = KIND[x.k];
        if (x.del) { H.remove(c, x.id); drop.push(q); if (x.k === 'g') drop.push('l:' + x.id); } else if (H.merge(c, x.id, doc, !!s.dirty[q])) again.push(q);
      }
      H.save(); s = upd(z => { for (const [x] of got) if (x.k === 'l') { if (x.del) delete z.logs[x.id]; else z.logs[x.id] = 1; } for (const q of drop) delete z.dirty[q]; for (const q of again) z.dirty[q] = Date.now(); if (r.items.length) z.since = r.items[r.items.length - 1].rev; }); more = r.more;
    }
    if (had) { const L = await H.logs(); s = upd(z => { for (const k in KIND) for (const id of H.ids(KIND[k])) if (!had.has(k + ':' + id)) z.dirty[k + ':' + id] = 1; const G = new Set(H.ids('games')); for (const id of L) if (G.has(id) && !z.logs[id]) z.dirty['l:' + id] = 1; delete z.first; }); }
    /* results first, match files after */
    const Q = Object.keys(s.dirty).sort((a, b) => (a[0] === 'l') - (b[0] === 'l')); let i = 0;
    while (i < Q.length) {
      const out = [], took = {}; let size = 0; s = load(); if (!mine()) return;
      for (; i < Q.length && out.length < 40 && size < 6e5; i++) {
        const q = Q[i], k = q[0], id = q.slice(2), at = s.dirty[q]; if (at == null) continue; if (at === 'del') { out.push({ k, id, del: 1 }); took[q] = at; continue; }
        const doc = k === 'l' ? await H.log(id) : H.doc(KIND[k], id); if (!doc) { upd(z => { delete z.dirty[q]; }); continue; }
        const b = await seal(B, q, doc); if (b.length > (k === 'l' ? 1.4e6 : 6e4)) { upd(z => { delete z.dirty[q]; }); continue; } if (size && size + b.length > 1.5e6) break; out.push({ k, id, b }); took[q] = at; size += b.length;
      }
      if (!out.length) continue; if (!mine()) return; const r = await ask(B, { op: 'push', since: s.since, items: out }); if (!mine()) return;
      s = upd(z => { for (const x of out) { const q = x.k + ':' + x.id; if (z.dirty[q] === took[q]) delete z.dirty[q]; if (x.k === 'l') { if (x.del) delete z.logs[x.id]; else z.logs[x.id] = 1; } } if (r.rev - out.length === z.since) z.since = r.rev; });
    }
    upd(z => { z.at = Date.now(); });
  }
  let now = null, next = false;
  function sync() {
    if (!load()) return Promise.resolve(); if (now) { next = true; return now; } clearTimeout(T.t); T.t = 0; T.busy = true; tell();
    now = (navigator.locks ? navigator.locks.request('swing-sync', run) : run()).then(() => { T.err = ''; }, e => { T.err = SAY[e.kind] ? e.message : SAY.busy; if (e.kind === 'gone') { localStorage.removeItem(KEY); T.err = 'The online copy was deleted, so sync is off. Your matches are still on this device.'; } else if (!T.t) T.t = setTimeout(() => { T.t = 0; sync(); }, 60000); throw e; })
      .finally(() => { now = null; T.busy = false; tell(); if (next) { next = false; soon(500); } }); now.catch(() => { }); return now;
  }
  const soon = ms => { if (!load()) return; clearTimeout(T.t); T.t = setTimeout(() => { T.t = 0; sync(); }, ms); };
  const begin = code => { localStorage.setItem(KEY, JSON.stringify({ code, first: true, since: 0, dirty: {}, logs: {} })); T.err = ''; };
  const A = {
    norm, get state() { const s = load(); return { on: !!s, code: s?.code || '', at: s?.at || 0, busy: T.busy, err: T.err, left: s ? Object.keys(s.dirty).length : 0 }; },
    has: id => !!load()?.logs[id], sync, soon,
    mark(k, id, del) { if (upd(z => { z.dirty[k + ':' + id] = del ? 'del' : Math.max(Date.now(), (+z.dirty[k + ':' + id] || 0) + 1); })) soon(H.calm() ? 2000 : 20000); },
    async start() { const c = fresh(); await ask(await keys(c), { op: 'make' }); begin(c); await sync(); },
    async join(t) { const c = norm(t); if (!c) throw Error('A sync code is 20 letters and numbers. Check it and try again.'); await ask(await keys(c), { op: 'pull', since: Number.MAX_SAFE_INTEGER }); begin(c); await sync(); },
    leave() { localStorage.removeItem(KEY); clearTimeout(T.t); T.err = ''; tell(); },
    async erase() { const s = load(); if (!s) return; await ask(await keys(s.code), { op: 'drop' }); A.leave(); },
    async log(id) { const s = load(); if (!s) return null; const B = await keys(s.code); try { return await open(B, 'l:' + id, (await ask(B, { op: 'log', id })).b); } catch (e) { if (e.kind === 'net') throw e; return null; } }
  };
  addEventListener('online', () => soon(500)); document.addEventListener('visibilitychange', () => { if (load() && (!document.hidden || Object.keys(load().dirty).length)) sync(); }); setInterval(() => { if (!document.hidden) sync(); }, 120000);
  return A;
};
