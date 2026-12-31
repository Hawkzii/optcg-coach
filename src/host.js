/* The web app's doors to the outside: the sim folder the player picked (read only), and the stats that come with the site.
   There is no account. Matches and decks stay in this browser unless the player turns on sync (sync.js). */
(() => {
  /* browsers save data per address, so www must never become a second home for someone's matches */
  if (location.hostname.startsWith('www.')) { window.stop(); location.replace(location.href.replace('//www.', '//')); return; }
  const M = document.querySelector('meta[name="swing"]'), cfg = JSON.parse(M.content), canPick = typeof window.showDirectoryPicker === 'function', ROOT = '/sim', SETTINGS = '/home/.config/SwingCoach/settings.json';
  window.SWING_APP = true; const store = { open: () => new Promise((ok, no) => { const r = indexedDB.open('swingcoach-folder', 1); r.onupgradeneeded = () => r.result.createObjectStore('h'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }), async run(mode, f) { const d = await this.open(); return new Promise((ok, no) => { const r = f(d.transaction('h', mode).objectStore('h')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); } };
  let home = null, mount = ''; /* the picked folder, and where it sits inside the sim folder if the player picked a folder further in */
  const err = c => Object.assign(Error(c + ': '), { code: c }), W = window.SWING_WEB = { canPick, build: cfg.build, base: cfg.base, net: cfg.net, cards: cfg.cards, folder: '', moved: location.hostname === 'optcg-coach.pages.dev' ? 'https://tcgswing.com/' : '' };
  const kids = async h => { const o = []; for await (const [name, x] of h.entries()) o.push({ name, h: x, dir: x.kind === 'directory' }); return o; };
  const has = async (h, re) => (await kids(h)).find(e => e.dir && re.test(e.name));
  /* find the folder that holds CombatLogs: the picked one, one it sits in, or one a few levels down */
  async function settle(h) {
    if (/^AutoSaved$/i.test(h.name)) return { home: h, mount: 'CombatLogs/AutoSaved' }; if (/^CombatLogs$/i.test(h.name)) return { home: h, mount: 'CombatLogs' };
    let Q = [[h, 0]], best = null, bt = -1; for (let i = 0; i < Q.length && i < 300; i++) {
      const [x, n] = Q[i]; let K; try { K = await kids(x); } catch (e) { continue; } const c = K.find(e => e.dir && /^CombatLogs$/i.test(e.name));
      if (c) { let t = 0; try { const a = await has(c.h, /^AutoSaved$/i) || c, F = (await kids(a.h)).filter(e => !e.dir && /\.log$/i.test(e.name)).sort((p, q) => p.name < q.name ? 1 : -1)[0]; if (F) t = (await F.h.getFile()).lastModified; } catch (e) { } if (t > bt) { bt = t; best = x; } continue; }
      if (n < 4) for (const e of K) if (e.dir && !/^(?:node_modules|\..*|.*_Data)$/i.test(e.name)) Q.push([e.h, n + 1]);
    }
    return best && { home: best, mount: '' };
  }
  const ready = store.run('readonly', s => s.get('sim')).then(o => { if (o?.home) { home = o.home; mount = o.mount || ''; W.folder = o.home.name; } }, () => { });
  const state = async () => { await ready; if (!home) return 'prompt'; try { return await home.queryPermission({ mode: 'read' }); } catch (e) { return 'prompt'; } };
  W.pick = async () => {
    let h; try { h = await window.showDirectoryPicker({ id: 'optcgsim', mode: 'read' }); } catch (e) { if (e.name === 'AbortError') return false; throw Error('Your browser would not open that folder. Try the folder with OPTCGSim.exe in it.'); }
    const f = await settle(h); if (!f) throw Error('There are no saved matches in that folder. Pick the one with OPTCGSim.exe and CombatLogs in it, and finish one game first.');
    home = f.home; mount = f.mount; W.folder = home.name; cache.clear(); const S = JSON.parse(localStorage.getItem('swing-coach-web') || '{}'); localStorage.setItem('swing-coach-web', JSON.stringify({ ...S, simFolder: ROOT, simChosen: true }));
    await store.run('readwrite', s => s.put({ home, mount }, 'sim')).catch(() => { }); navigator.storage?.persist?.().catch(() => { }); return true;
  };
  /* "prompt" can only be lifted from a click, which is where this is called from */
  W.connect = async () => { await ready; if (!home) return W.pick(); let s = await state(); if (s === 'prompt') s = await home.requestPermission({ mode: 'read' }).catch(() => 'denied'); if (s !== 'granted') return true; try { await kids(home); } catch (e) { return W.pick(); } return true; };
  W.latest = async () => { try { return (await (await fetch('version.json', { cache: 'no-store' })).json()).build; } catch (e) { return null; } };

  const cache = new Map(), parts = p => { if (typeof p !== 'string' || !(p + '/').startsWith(ROOT + '/')) throw err('ENOENT'); return p.slice(ROOT.length + 1).split('/').filter(Boolean); };
  async function dir(P) { const k = P.join('/').toLowerCase(); if (cache.has(k)) return cache.get(k); let h = home; if (!h) throw err('ENOENT'); for (const n of P) { try { h = await h.getDirectoryHandle(n); } catch (e) { const f = await has(h, new RegExp('^' + n.replace(/[^\w ]/g, '\\$&') + '$', 'i')); if (!f) throw err('ENOENT'); h = f.h; } } cache.set(k, h); return h; }
  /* where a path lands: inside the picked folder, or on one of the folders above it that were not picked */
  function place(p) { const P = parts(p), U = mount ? mount.split('/') : []; for (let i = 0; i < U.length; i++) { if (i >= P.length) return { above: U[i] }; if (P[i].toLowerCase() !== U[i].toLowerCase()) throw err('ENOENT'); } return { P: P.slice(U.length) }; }
  async function file(p) { const x = place(p); if (!x.P?.length) throw err('EISDIR'); try { return await (await (await dir(x.P.slice(0, -1))).getFileHandle(x.P[x.P.length - 1])).getFile(); } catch (e) { throw e.code && /^E/.test(e.code) ? e : err(e.name === 'NotFoundError' ? 'ENOENT' : e.name === 'NotAllowedError' ? 'EPERM' : 'EBUSY'); } }
  const D = (name, isDirectory) => ({ name, isDirectory, isFile: !isDirectory, isSymbolicLink: false });
  const fs = {
    async readdir(p) { const x = place(p); if (x.above) return [D(x.above, true)]; try { return (await kids(await dir(x.P))).map(e => D(e.name, e.dir)); } catch (e) { cache.clear(); throw e.code && /^E/.test(e.code) ? e : err(e.name === 'NotAllowedError' ? 'EPERM' : 'ENOENT'); } },
    async stat(p) { try { const f = await file(p); return { size: f.size, mtimeMs: f.lastModified, isFile: true, isDirectory: false }; } catch (e) { if (e.code !== 'ENOENT' && e.code !== 'EISDIR' && e.code !== 'EBUSY') throw e; await fs.readdir(p); return { size: 0, mtimeMs: 0, isFile: false, isDirectory: true }; } },
    async exists(p) { try { await fs.stat(p); return true; } catch (e) { return false; } },
    async readFile(p, enc) { if (p === SETTINGS) { const s = localStorage.getItem('swing-coach-web'); if (s == null) throw err('ENOENT'); return s; } const f = await file(p); return enc === 'utf8' ? f.text() : new Uint8Array(await f.arrayBuffer()); },
    async writeFile(p, d) { if (p !== SETTINGS) throw err('EPERM'); localStorage.setItem('swing-coach-web', d); },
    async mkdir() { }, async rm() { }
  };
  const desktop = { fs, os: { platform: async () => 'linux', info: async () => ({ homedir: '/home', tmpdir: '/tmp' }) }, permissions: { state: async n => n === 'full-access' ? state() : 'unavailable', request: async () => { }, manage: async () => { } } };
  /* stats: plain files on this site, looked at again each time they are needed */
  const get = async f => { const r = await fetch('data/' + f, { cache: 'no-cache' }); if (!r.ok) throw Error('unavailable'); return r.json(); }, doc = (id, d) => ({ id, exists: !!d, data: () => d });
  const db = { collection: c => ({ get: async () => ({ docs: c === 'meta' || c === 'lists' ? Object.entries(await get(c + '.json')).map(([k, v]) => doc(k, v)) : [] }) }), doc: p => ({ get: async () => doc(p, p === 'settings/meta' ? await get('status.json') : null), set: async () => { }, update: async () => { }, delete: async () => { } }) };
  const all = { ...(canPick ? { desktop } : null), db, user: { isOwner: async () => true, id: async () => null } }; window.claude = { use: async n => all[n] || null };
})();
