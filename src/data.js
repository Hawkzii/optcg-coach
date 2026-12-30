/* Pipes: live meta stats, OPTCG Sim matches, and settings. See CONTRACT.md.
   Text from websites and files is only ever data here: nothing from it reaches a command, a path or markup. */
(function (root) {
'use strict';
const API = 'https://play.limitlesstcg.com/api/tournaments', SOURCE = 'https://play.limitlesstcg.com';
const HOUR = 36e5, DAY = 864e5;
const RULE = { every: 3 * HOUR, perSync: 10, minPlayers: 40, windowDays: 30, settle: 8 * HOUR, pause: 1500, maxBytes: 8e6, retryBad: DAY, poll: 15000, quiet: 60000, stale: 9e5, maxLog: 5e6 };
const ID = /^[0-9a-f]{24}$/, CARD = /^(?:(?:OP|ST|EB|PRB)\d{2}|P)-\d{3}$/;
const TEAM = /\b(?:\d\s?v\s?\d|\d\s?vs\s?\d|teams?|equipos?|[ée]quipes?|squadre|duos?|trios?)\b/i, OTHER = /\b(?:gundam|digimon|pok[eé]mon|lorcana|dragon ?ball|yu-?gi-?oh|magic|riftbound|star wars|union arena)\b/i;

/* ---------- small helpers ---------- */
class Plain extends Error { constructor(m, kind) { super(m); this.kind = kind || 'error'; } }
const code = e => (/^([A-Z][A-Z0-9_]+)\b/.exec(String(e && e.message || '')) || [])[1] || (e && e.code) || '';
function plain(e, doing) {
  if (e instanceof Plain) return e;
  const why = {
    EPERM: 'The app does not have permission. Press Connect and choose Allow.', EACCES: 'Windows or macOS would not let the app open it.', ENOENT: 'It is not there any more.',
    ENOTSUP: 'The app window has to be on screen first.', ENOSYS: 'This is turned off on this computer.', EFBIG: 'The file is too big.', EAGAIN: 'The app is doing too much at once. Try again in a minute.', EBUSY: 'It is busy. Try again in a moment.',
    quota_exceeded: 'The storage for this page is full.', resource_exhausted: 'Too many requests at once. Try again in a minute.', invalid_argument: 'You may not be allowed to save on this page.', revoked: 'The page lost its connection to storage. Reopen it.', unavailable: 'Storage is not answering. Try again in a minute.', not_granted: 'Storage is not available in this view.'
  }[code(e)] || 'Try again in a moment.';
  return new Plain(doing + ' ' + why, code(e) || 'error');
}
const num = (v, d) => typeof v === 'number' && isFinite(v) ? v : d;
const count = v => Number.isInteger(v) && v >= 0 && v < 1e5;
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const leaderOf = d => { const c = String(d && d.deck && d.deck.id || '').toUpperCase().replace(/_P\d+$/, ''); return CARD.test(c) ? c : null; };

/* ---------- pure: statistics ---------- */
/* Wilson 95% interval. err is the longer side, so rate +/- err never looks surer than the interval. */
function wilson(w, n) {
  if (!n) return { rate: null, err: null, lo: null, hi: null };
  const z = 1.96, p = w / n, q = 1 + z * z / n, mid = (p + z * z / (2 * n)) / q, half = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / q, lo = Math.max(0, mid - half), hi = Math.min(1, mid + half);
  return { rate: p, err: Math.max(p - lo, hi - p), lo, hi };
}
function inWindow(events, days) {
  const E = (events || []).filter(e => e && e.rows && isFinite(Date.parse(e.date))).map(e => ({ e, t: Date.parse(e.date) })).sort((a, b) => b.t - a.t);
  if (!E.length) return { list: [], cut: 0, end: 0 };
  const end = E[0].t, cut = end - (days || 14) * DAY; return { list: E.filter(x => x.t >= cut), cut, end };
}
const entriesOf = e => Math.max(num(e.players, 0), Object.values(e.rows).reduce((a, r) => a + num(r && r[0], 0), 0));
/* The window is counted back from the newest event. trend = share in its newer half minus share in its older half. */
function metaTable(events, opt) {
  const { list } = inWindow(events, opt && opt.days), M = new Map(); let total = 0, N = [0, 0];
  if (!list.length) return { events: 0, entries: 0, from: null, to: null, rows: [] };
  const first = list[list.length - 1].t, last = list[0].t, mid = (first + last) / 2;
  for (const { e, t } of list) {
    const n = entriesOf(e), h = t > mid ? 1 : 0; total += n; N[h] += n;
    for (const [c, r] of Object.entries(e.rows)) {
      if (!CARD.test(c) || !Array.isArray(r)) continue;
      let m = M.get(c); if (!m) M.set(c, m = { n: 0, w: 0, l: 0, t: 0, h: [0, 0] });
      m.n += num(r[0], 0); m.w += num(r[1], 0); m.l += num(r[2], 0); m.t += num(r[3], 0); m.h[h] += num(r[0], 0);
    }
  }
  const rows = [...M].map(([c, m]) => {
    const s = wilson(m.w, m.w + m.l), two = N[0] && N[1], a = two ? m.h[0] / N[0] : 0, b = two ? m.h[1] / N[1] : 0;
    const p = two ? (m.h[0] + m.h[1] + 1) / (N[0] + N[1] + 2) : 0;
    return { code: c, entries: m.n, share: total ? m.n / total : 0, wins: m.w, losses: m.l, rate: s.rate, err: s.err, lo: s.lo, hi: s.hi, top8: m.t, trend: two ? b - a : null, trendErr: two ? 1.96 * Math.sqrt(p * (1 - p) * (1 / N[0] + 1 / N[1])) : null };
  }).sort((a, b) => b.entries - a.entries || (a.code < b.code ? -1 : 1));
  return { events: list.length, entries: total, from: new Date(first).toISOString(), to: new Date(last).toISOString(), rows };
}
function matchups(events, opt) {
  const { list } = inWindow(events, opt && opt.days), out = {};
  const add = (a, b, w, l) => { const o = out[a] || (out[a] = {}), m = o[b] || (o[b] = { wins: 0, losses: 0 }); m.wins += w; m.losses += l; };
  for (const { e } of list) for (const [k, v] of Object.entries(e.mu || {})) {
    const [a, b, x] = k.split('|'); if (x !== undefined || !CARD.test(a) || !CARD.test(b) || a === b || !Array.isArray(v) || !count(v[0]) || !count(v[1])) continue;
    add(a, b, v[0], v[1]); add(b, a, v[1], v[0]);
  }
  for (const o of Object.values(out)) for (const m of Object.values(o)) { const s = wilson(m.wins, m.wins + m.losses); m.rate = s.rate; m.err = s.err; }
  return out;
}

/* ---------- pure: Limitless responses to a meta document ---------- */
function pickEvents(list, now) {
  if (!Array.isArray(list)) throw new Plain('Limitless sent something that is not a list of tournaments.', 'shape');
  const seen = new Set();
  return list.filter(t => {
    if (!t || t.game !== 'OP' || !ID.test(t.id) || seen.has(t.id) || !(t.players >= RULE.minPlayers)) return false;
    const at = Date.parse(t.date), n = String(t.name || ''); if (!isFinite(at) || at > now - RULE.settle || at < now - RULE.windowDays * DAY || TEAM.test(n) || OTHER.test(n)) return false;
    return seen.add(t.id);
  }).sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}
const bad = (m, kind) => { throw new Plain(m, kind || 'bad'); };
function readStandings(S, players) {
  if (!Array.isArray(S)) bad('The standings were not a list.');
  if (!S.length) bad('No standings yet.', 'unfinished');
  if (S.length > 5000 || (players && Math.abs(S.length - players) > Math.max(4, players * .15))) bad('The standings do not match the number of players.');
  const rows = {}, who = new Map(); let W = 0, L = 0, T = 0, unknown = 0, top = 0, firsts = 0;
  for (const s of S) {
    const r = s && s.record; if (!r || !count(r.wins) || !count(r.losses)) bad('A player has no win and loss record.');
    if (!Number.isInteger(s.placing) || s.placing < 1 || s.placing > S.length) { if (s.placing == null || s.placing === -1) bad('Placings are not final yet.', 'unfinished'); bad('A placing makes no sense.'); }
    if (typeof s.player !== 'string' || !s.player || who.has(s.player)) bad('A player is missing or listed twice.');
    const c = leaderOf(s); who.set(s.player, c); W += r.wins; L += r.losses; T += count(r.ties) ? r.ties : 0; if (s.placing <= 8) top++; if (s.placing === 1) firsts++;
    if (!c) { unknown++; continue; }
    const m = rows[c] || (rows[c] = [0, 0, 0, 0]); m[0]++; m[1] += r.wins; m[2] += r.losses; if (s.placing <= 8) m[3]++;
  }
  if (!(W + L + T)) bad('No results yet.', 'unfinished');
  if (firsts !== 1 || top !== Math.min(8, S.length)) bad('The placings do not add up.');
  if (unknown > S.length * .2) bad('Too many players have no Leader listed.');
  if (Math.abs(W - L) > Math.max(6, (W + L) * .04)) bad('Wins and losses do not balance.');
  return { rows, who, players: S.length };
}
/* Every player's deck list, boiled down per Leader: how many lists play a card, how many copies, and how those lists did. */
function readLists(S) {
  const L = {}, C = {}, T = []; let lists = 0;
  for (const s of S) {
    const c = leaderOf(s), d = s && s.decklist, r = s && s.record; if (!c || !d || typeof d !== 'object' || !r || !count(r.wins) || !count(r.losses)) continue;
    const n = {}; let sum = 0;
    for (const k of ['character', 'event', 'stage']) for (const x of Array.isArray(d[k]) ? d[k] : []) { const id = `${x && x.set}-${String(x && x.number).padStart(3, '0')}`.toUpperCase(), q = x && x.count; if (!CARD.test(id) || !Number.isInteger(q) || q < 1 || q > 50) continue; n[id] = (n[id] || 0) + q; sum += q; }
    if (sum < 45 || sum > 55) continue; lists++;
    const l = L[c] || (L[c] = [0, 0, 0]), m = C[c] || (C[c] = {}); l[0]++; l[1] += r.wins; l[2] += r.losses;
    for (const id in n) { const v = m[id] || (m[id] = [0, 0, 0, 0]); v[0]++; v[1] += n[id]; v[2] += r.wins; v[3] += r.losses; }
    if (s.placing >= 1 && s.placing <= 8) T.push([s.placing, c, r.wins, r.losses, Object.entries(n).map(([a, b]) => a + ':' + b).join(' ')]);
  }
  return lists ? { lists, L, C, T: T.sort((a, b) => a[0] - b[0]) } : null;
}
/* winner is a player id, or 0 for a tie, or -1 for a double loss. A bye has no player2. Mirrors say nothing about a matchup. */
function readPairings(P, who, age) {
  if (!Array.isArray(P)) bad('The match list was not a list.');
  const mu = {}; let open = 0, odd = 0, real = 0;
  for (const p of P) {
    if (!p || typeof p !== 'object') { odd++; continue; }
    if (p.player2 == null || p.player2 === '') continue;
    real++;
    if (p.winner == null || p.winner === '') { open++; continue; }
    if (String(p.winner) === '0' || String(p.winner) === '-1') continue;
    if ((p.winner !== p.player1 && p.winner !== p.player2) || p.player1 === p.player2 || !who.has(p.player1) || !who.has(p.player2)) { odd++; continue; }
    const a = who.get(p.player1), b = who.get(p.player2); if (!a || !b || a === b) continue;
    const k = a < b ? a + '|' + b : b + '|' + a, m = mu[k] || (mu[k] = [0, 0]); m[(p.winner === p.player1 ? a : b) === k.split('|')[0] ? 0 : 1]++;
  }
  if (open && (age < 2 * DAY || open > real * .02)) bad('Some matches are still being played.', 'unfinished');
  if (odd > real * .05) bad('Too many matches do not line up with the standings.');
  return mu;
}

/* ---------- pure: is this sim log a finished game? ---------- */
/* One file can hold several games, so only the text after the last header counts, and moves after an ending mean a rematch is running. */
function finishState(text) {
  const heads = [...text.matchAll(/^(?:\[ReplaySync\] )?RZ1\|HDR\|/gm)], t = heads.length ? text.slice(heads[heads.length - 1].index) : text;
  const after = re => { const all = [...t.matchAll(re)]; if (!all.length) return false; const m = all[all.length - 1]; return !/^(?:\[ReplaySync\] )?RZ1\|\d+\|/m.test(t.slice(m.index + m[0].length)); };
  return { games: Math.max(1, heads.length), end: after(/^(?:\[ReplaySync\] )?RZ1\|END\|.*$/gm), marker: after(/^\[[^\]\r\n]+\] (?:Concedes!|.*Is Out of Cards, Loses the Game!)\s*$/gm) };
}

/* the sim ships a small and a full picture per card, and a player's own replacement wins over both */
const artNames = (id, big) => big ? [id + '_OVERRIDE.jpg', id + '_OVERRIDE.png', id + '.jpg', id + '.png', id + '_small.jpg'] : [id + '_small_OVERRIDE.jpg', id + '_small.jpg', id + '_OVERRIDE.jpg', id + '.jpg', id + '.png'];
function create(env) {
  env = env || {};
  const now = env.now || (() => Date.now()), sleep = env.sleep || (ms => new Promise(r => setTimeout(r, ms)));
  const use = env.use || (n => root.claude && root.claude.use ? root.claude.use(n) : Promise.resolve(null));
  const every = (f, ms) => { const t = (env.setInterval || setInterval)(f, ms); if (t && t.unref) t.unref(); return () => (env.clearInterval || clearInterval)(t); };
  let D = null, asked = null, plat = null, info = null, mem = null, running = null, autoStop = null, lastTry = 0; const listeners = new Set(), doneCache = new Map();
  const later = (p, ms, v) => { let t; return Promise.race([p, new Promise(r => { t = setTimeout(() => r(v), ms); if (t.unref) t.unref(); })]).finally(() => clearTimeout(t)); };

  /* ---------- desktop ---------- */
  async function desk() {
    if (D) return D;
    asked = asked || Promise.resolve().then(() => use('desktop')).catch(() => null).then(d => { if (d) D = d; else asked = null; return d; });
    return later(asked, 10000, null);
  }
  async function platform() { if (plat) return plat; const d = await desk(); try { plat = d && d.os ? await d.os.platform() : null; } catch (e) { } return plat; }
  async function access() {
    const d = await desk(); if (!d || !d.fs || !d.permissions) return 'unavailable';
    try { return await d.permissions.state('full-access'); } catch (e) { return 'unavailable'; }
  }
  async function app(doing) {
    const d = await desk(); if (!d || !d.fs) throw new Plain(doing + ' This works in the desktop app. Install it from the Claude desktop app.', 'browser');
    const a = await access(); if (a !== 'granted') throw new Plain(doing + (a === 'unavailable' ? ' This computer or account does not allow it right now.' : ' Press Connect and choose Allow first.'), 'access');
    return d;
  }
  const system = async d => info || (info = await d.os.info());
  const sep = () => plat === 'win32' ? '\\' : '/', join = (...p) => p.map((x, i) => i ? String(x).replace(/^[\\/]+/, '') : String(x)).map((x, i, a) => i < a.length - 1 ? x.replace(/[\\/]+$/, '') : x).join(sep());

  async function init() {
    const d = await desk(); let state = 'unavailable';
    try { if (d && d.install) state = await d.install.state(); } catch (e) { }
    const mode = d && d.fs ? 'app' : 'browser'; await platform(); if (mode === 'app') auto();
    return { mode, installState: state, platform: plat };
  }
  async function install() { const d = D || await desk(); if (!d || !d.install) throw new Plain('This page can be installed from the Claude desktop app.', 'browser'); try { return await d.install.request(); } catch (e) { throw plain(e, 'The app could not be installed.'); } }
  async function openApp() { const d = D || await desk(); if (!d || !d.install || !d.install.open) throw new Plain('Open Swing Coach from your apps.', 'browser'); try { return await d.install.open(); } catch (e) { throw plain(e, 'The app could not be opened.'); } }
  async function connect() {
    const d = D || await desk(); if (!d || !d.fs) return { ok: false, reason: 'This works in the desktop app. Install it from the Claude desktop app.' };
    try {
      if (await access() === 'denied') await d.permissions.manage(); else await d.permissions.request(['full-access']);
      const a = await access(); if (a === 'granted') { auto(); return { ok: true }; }
      return { ok: false, reason: a === 'unavailable' ? 'Full access is not allowed for this app on this account or computer.' : 'You chose not to allow it. Everything else still works, and you can drop game files in by hand.' };
    } catch (e) { return { ok: false, reason: plain(e, 'The app could not ask for access.').message }; }
  }
  async function notify(text) { try { const d = await desk(); if (!d || !d.notification) return false; await d.notification.show({ body: clean(text, 300) }); return true; } catch (e) { return false; } }

  /* ---------- settings: a small file on this computer in the app, browser storage elsewhere ---------- */
  async function settingsFile() {
    if (await access() !== 'granted') return null; const h = (await system(D)).homedir; await platform();
    return plat === 'win32' ? join(h, 'AppData', 'Local', 'SwingCoach') : plat === 'darwin' ? join(h, 'Library', 'Application Support', 'SwingCoach') : join(h, '.config', 'SwingCoach');
  }
  const obj = s => { try { const o = JSON.parse(s); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } };
  let memFrom = null;
  async function settings() {
    const dir = await settingsFile().catch(() => null), from = dir ? 'file' : 'local'; if (mem && memFrom === from) return { ...mem };
    let o = {};
    if (dir) {
      try { o = obj(await D.fs.readFile(join(dir, 'settings.json'), 'utf8')); }
      catch (e) { if (code(e) !== 'ENOENT') throw plain(e, 'Your settings could not be read.'); }
    } else try { o = obj(root.localStorage.getItem('swing-coach')); } catch (e) { }
    mem = { ...o, ...(memFrom === 'local' ? mem : null) }; memFrom = from; return { ...mem };
  }
  let saving = Promise.resolve();
  function saveSettings(patch) {
    const p = saving.then(async () => {
      const o = { ...await settings(), ...patch }; for (const k in o) if (o[k] === undefined) delete o[k]; mem = o; const dir = await settingsFile().catch(() => null);
      if (dir) { try { await D.fs.mkdir(dir, { recursive: true }); await D.fs.writeFile(join(dir, 'settings.json'), JSON.stringify(o), 'utf8'); } catch (e) { throw plain(e, 'Your settings could not be saved.'); } }
      else try { root.localStorage.setItem('swing-coach', JSON.stringify(o)); } catch (e) { }
      return { ...o };
    });
    saving = p.catch(() => { }); return p;
  }

  /* ---------- the web, through the system's own curl ---------- */
  function run(d, cmd, args, ms) {
    return new Promise((ok, no) => {
      let out = '', done = false, t; const end = (f, v) => { if (done) return; done = true; clearTimeout(t); f(v); };
      const p = d.childProcess.spawn(cmd, args); t = setTimeout(() => { Promise.resolve(p.kill()).catch(() => { }); end(no, new Plain('Limitless took too long to answer.', 'network')); }, ms);
      p.stdout.on('data', c => { if (out.length < 1000) out += c; }); p.on('error', e => end(no, e)); p.on('close', c => end(ok, { code: c, out })); p.on('exit', c => setTimeout(() => end(ok, { code: c, out }), 500));
    });
  }
  async function getJSON(d, url) {
    const s = await system(d); await platform(); let cmd = 'curl';
    if (plat === 'win32') { const c = s.homedir.slice(0, 2) + '\\Windows\\System32\\curl.exe', c2 = 'C:\\Windows\\System32\\curl.exe'; cmd = await d.fs.exists(c) ? c : await d.fs.exists(c2) ? c2 : null; if (!cmd) throw new Plain('This computer is missing curl, which Windows 10 and later include. Live updates need it.', 'network'); }
    const file = join(s.tmpdir, 'swing-coach-' + now().toString(36) + Math.random().toString(36).slice(2, 10) + '.json');
    try {
      let r; try { r = await run(d, cmd, ['--disable', '--silent', '--show-error', '--proto', '=https', '--connect-timeout', '10', '--max-time', '40', '--max-filesize', String(RULE.maxBytes), '--user-agent', 'SwingCoach/2 (personal One Piece Card Game stats)', '--header', 'Accept: application/json', '--output', file, '--write-out', '%{http_code}', url], 50000); }
      catch (e) { if (e instanceof Plain) throw e; throw code(e) === 'ENOENT' ? new Plain('This computer is missing curl, which live updates need.', 'network') : plain(e, 'Limitless could not be reached.'); }
      if (r.code === 63) bad('Limitless sent more data than expected.');
      if (r.code !== 0) throw new Plain(r.code === 28 ? 'Limitless took too long to answer.' : r.code === 6 || r.code === 7 ? 'Limitless could not be reached. Check your internet connection.' : r.code === 35 || r.code === 60 ? 'A secure connection to Limitless could not be made.' : 'The download from Limitless stopped early.', 'network');
      const h = +r.out.trim().slice(-3); if (h === 429) throw new Plain('Limitless asked us to slow down. It will try again later.', 'slow');
      if (h !== 200) throw new Plain(h >= 500 ? 'Limitless is having trouble right now.' : h === 401 || h === 403 ? 'Limitless refused the request.' : 'Limitless does not have that page.', h === 404 ? 'bad' : 'network');
      let text; try { if ((await d.fs.stat(file)).size > RULE.maxBytes) bad('Limitless sent more data than expected.'); text = await d.fs.readFile(file, 'utf8'); } catch (e) { throw plain(e, 'The download could not be read.'); }
      try { return JSON.parse(text); } catch (e) { throw new Plain('Limitless sent an incomplete or broken answer.', 'broken'); }
    } finally { try { await d.fs.rm(file, { force: true }); } catch (e) { } }
  }

  /* ---------- meta ---------- */
  const write = async f => { try { return await f(); } catch (e) { if (!e || e.code !== 'unavailable') throw e; await sleep(1000 + Math.random() * 1500); return f(); } };
  function syncMeta(db, opt) { return running || (running = doSync(db, opt || {}).finally(() => { running = null; })); }
  async function doSync(db, { force, onProgress }) {
    if (root.SWING_WEB) return { added: 0, updated: 0, waiting: 0, skipped: [], checkedAt: await lastCheck(db), source: SOURCE }; /* the web app's stats come with the site */
    const tell = (text, done, of) => { try { onProgress && onProgress({ text, done, of }); } catch (e) { } };
    if (!db) throw new Plain('Sign in to Claude to save the meta stats.', 'browser');
    const d = await app('Live stats could not be updated.'), S = await settings(), t0 = now();
    if (!force && S.metaCheckedAt && !S.metaWaiting && t0 - Date.parse(S.metaCheckedAt) < RULE.every && Date.parse(S.metaCheckedAt) <= t0) return { added: 0, updated: 0, waiting: 0, skipped: [], checkedAt: S.metaCheckedAt, source: SOURCE, fresh: true };
    tell('Looking for new tournaments', 0, 0);
    let have; try { have = new Map((await db.collection('meta').get()).docs.map(x => [x.id, x.data() || {}])); } catch (e) { throw plain(e, 'The saved stats could not be read.'); }
    let list = [], page = 1, asks = 0; const ask = async u => { if (asks++) await sleep(RULE.pause); return getJSON(d, u); };
    for (; page <= 3; page++) {
      const got = await ask(API + '?game=OP&limit=50' + (page > 1 ? '&page=' + page : '')); if (!Array.isArray(got)) throw new Plain('Limitless sent something that is not a list of tournaments.', 'shape');
      list = list.concat(got); const last = got.length && Date.parse(got[got.length - 1] && got[got.length - 1].date); if (got.length < 50 || !(last > t0 - RULE.windowDays * DAY)) break;
    }
    const badOnes = Object.fromEntries(Object.entries(S.metaBad && typeof S.metaBad === 'object' ? S.metaBad : {}).filter(([, v]) => t0 - v < RULE.retryBad && t0 >= v)), skipped = [];
    const todo = pickEvents(list, t0).filter(t => !have.has(t.id)).map(t => ({ id: t.id, name: clean(t.name, 100) || 'Unnamed tournament', at: Date.parse(t.date), players: t.players }));
    for (const [id, e] of have) if (ID.test(id) && !e.mu && e.source === 'limitless' && t0 - Date.parse(e.date) < 60 * DAY) todo.push({ id, name: clean(e.name, 100) || 'Unnamed tournament', at: Date.parse(e.date), players: num(e.players, 0), old: true });
      else if (ID.test(id) && !e.li && e.source === 'limitless' && t0 - Date.parse(e.date) < 45 * DAY) todo.push({ id, name: clean(e.name, 100) || 'Unnamed tournament', at: Date.parse(e.date), players: num(e.players, 0), only: true });
    const queue = todo.filter(t => !badOnes[t.id]); let added = 0, updated = 0, lists = 0, fails = 0, i = 0, stop = null;
    for (; i < queue.length && i < RULE.perSync; i++) {
      const t = queue[i]; tell('Reading ' + t.name, i, Math.min(queue.length, RULE.perSync));
      try {
        const raw = await ask(`${API}/${t.id}/standings`), s = readStandings(raw, t.players), li = readLists(raw), when = new Date(t.at).toISOString();
        const keep = async () => { if (li) await write(() => db.doc('lists/' + t.id).set({ name: t.name, date: when, players: s.players, source: 'limitless', ...li })); };
        if (t.only) { try { await keep(); await write(() => db.doc('meta/' + t.id).update({ li: 1 })); } catch (e) { throw Object.assign(plain(e, 'The deck lists could not be saved.'), { stop: true }); } lists++; fails = 0; continue; }
        const mu = readPairings(await ask(`${API}/${t.id}/pairings`), s.who, t0 - t.at);
        try { await keep(); await write(() => t.old ? db.doc('meta/' + t.id).update({ mu, li: 1 }) : db.doc('meta/' + t.id).set({ name: t.name, date: when, players: s.players, source: 'limitless', rows: s.rows, mu, li: 1 })); }
        catch (e) { throw Object.assign(plain(e, 'The new stats could not be saved.'), { stop: true }); }
        t.old ? updated++ : added++; fails = 0;
      } catch (e) {
        const p = plain(e, 'This event could not be read.'); skipped.push({ name: t.name, why: p.message });
        if (p.kind === 'bad') badOnes[t.id] = t0;
        if (p.stop || p.kind === 'slow' || (p.kind !== 'bad' && p.kind !== 'unfinished' && ++fails >= 2)) { stop = p; i++; break; }
      }
    }
    if (stop && !added && !updated && !lists) throw stop;
    const waiting = queue.length - i, checkedAt = new Date(t0).toISOString();
    await saveSettings({ metaCheckedAt: checkedAt, metaWaiting: waiting && !stop ? waiting : undefined, metaBad: badOnes }).catch(() => { });
    try { await write(() => db.doc('settings/meta').set({ checkedAt, source: SOURCE })); } catch (e) { }
    tell('Up to date', 1, 1); const r = { added, updated, lists, waiting, skipped, checkedAt, source: SOURCE, ...(stop ? { stopped: stop.message } : null) };
    for (const f of listeners) try { f(r); } catch (e) { }
    return r;
  }
  /* The app keeps itself current: on opening, then whenever 3 hours have passed (looked at every 7 minutes, so sleep does not break it). */
  function auto() {
    if (autoStop) return; let tries = 0, db = null;
    const tick = async () => {
      const a = await access(); if (a !== 'granted') { if (a === 'unavailable' && tries++ < 12) { await sleep(5000); return tick(); } return; }
      if (now() - lastTry < 6 * 60000) return; lastTry = now();
      try { db = db || await use('db'); if (db) await syncMeta(db, {}); } catch (e) { lastTry = now() + 24 * 60000; for (const f of listeners) try { f({ error: e.message }); } catch (x) { } }
    };
    autoStop = every(tick, 7 * 60000); tick();
  }
  const onMeta = f => { listeners.add(f); return () => listeners.delete(f); };
  async function loadMeta(db) {
    if (!db) throw new Plain('Open this page signed in to Claude to see the meta.', 'browser');
    let q; try { q = await db.collection('meta').get(); } catch (e) { throw plain(e, 'The meta stats could not be loaded.'); }
    return q.docs.map(x => ({ id: x.id, ...x.data() })).filter(e => e.rows && typeof e.rows === 'object' && isFinite(Date.parse(e.date))).sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  }
  async function loadLists(db) {
    if (!db) return []; let q; try { q = await db.collection('lists').get(); } catch (e) { throw plain(e, 'The deck lists could not be loaded.'); }
    return q.docs.map(x => ({ id: x.id, ...x.data() })).filter(e => e.L && e.C && isFinite(Date.parse(e.date))).sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  }
  async function lastCheck(db) { try { const s = await db.doc('settings/meta').get(); return s.exists && isFinite(Date.parse(s.data().checkedAt)) ? s.data().checkedAt : null; } catch (e) { return null; } }

  /* ---------- OPTCG Sim: read only ---------- */
  const SIM = /optcg\s*_?-?sim|^\d\.\d+[a-z]?[_ -]?(?:windows|win|mac|osx)|^builds?(?:$|[_ -])/i, HOT = /^(?:games?|my games|one ?piece.*|sims?|simulator.*|tcg.*|optcg.*)$/i, SKIPIN = /^(?:\$|\.|node_modules$)/i, SKIPROOT = /^(?:windows$|winnt$|programdata$|system volume information$|recovery$|perflogs$|msocache$)/i, SKIP = { test: (n, at) => SKIPIN.test(n) || /^[a-z]:\\?$/i.test(at || '') && SKIPROOT.test(n) };
  const simBase = p => p.replace(/[\\/]+$/, '').replace(/[\\/]CombatLogs(?:[\\/]AutoSaved)?$/i, '');
  async function logDir(d, folder) {
    const c = join(folder, 'CombatLogs'), a = join(c, 'AutoSaved'); if (await d.fs.exists(a)) return a; return await d.fs.exists(c) ? c : null;
  }
  const part = n => /\.partial\b/i.test(n), isLog = e => e.isFile && /\.log$/i.test(e.name);
  /* AutoSaved holds every match, the folder above holds the ones saved by hand. A .partial copy counts only when no full one sits next to it. */
  async function logFiles(d, folder) {
    const c = join(folder, 'CombatLogs'), out = []; for (const dir of [join(c, 'AutoSaved'), c]) { let E; try { if (!await d.fs.exists(dir)) continue; E = (await d.fs.readdir(dir)).filter(isLog); } catch (e) { if (dir === c && !out.length) throw e; continue; } const full = new Set(E.filter(e => !part(e.name)).map(e => e.name.toLowerCase())); for (const e of E) if (!part(e.name) || !full.has(e.name.toLowerCase().replace('.partial', ''))) out.push({ name: e.name, dir, part: part(e.name) }); }
    return out;
  }
  async function newest(d, folder) {
    const n = (await logFiles(d, folder)).sort((a, b) => a.name < b.name ? -1 : 1).slice(-4); let t = 0; for (const x of n) try { t = Math.max(t, (await d.fs.stat(join(x.dir, x.name))).mtimeMs); } catch (e) { } return t;
  }
  async function findSim() {
    const d = await app('Your sim folder could not be looked for.'), s = await system(d), S = await settings(); await platform(); const h = s.homedir, tried = [], hot = [], cold = [], found = new Set(), seen = new Set(), t0 = now();
    const root = (p, deep, only) => { tried.push(p); cold.push({ p, deep, only }); };
    if (S.simFolder) hot.push({ p: S.simFolder, deep: 0 });
    if (plat === 'win32') {
      const sys = h.slice(0, 2); for (const p of ['Program Files', 'Program Files (x86)']) root(join(sys, p), 1, true); root(join(h, 'AppData', 'Local'), 1, true);
      for (const p of ['Downloads', 'Desktop', 'Documents', 'Games', 'OneDrive\\Desktop', 'OneDrive\\Documents']) root(join(h, p), 2);
      const letters = await Promise.all([...'CDEFGHIJK'].map(async l => await later(Promise.resolve(d.fs.exists(l + ':\\')).catch(() => false), 1500, false) ? l : null)); for (const l of letters) if (l) root(l + ':\\', 2);
    } else { root('/Applications', 1, true); for (const p of ['Downloads', 'Desktop', 'Documents', 'Games', 'Applications']) root(join(h, p), 2); root(join(h, 'Library', 'Application Support'), 1, true); }
    for (let n = 0; (hot.length || cold.length) && n < 600 && now() - t0 < 12000; n++) {
      const x = hot.shift() || cold.shift(), key = x.p.toLowerCase().replace(/[\\/]+$/, ''); if (seen.has(key)) continue; seen.add(key);
      const E = await later(Promise.resolve(d.fs.readdir(x.p)).catch(() => []), 3000, []);
      if (E.some(e => e.isDirectory && /^CombatLogs$/i.test(e.name))) { found.add(x.p); continue; }
      for (const e of E) if (e.isDirectory && !e.isSymbolicLink && !SKIP.test(e.name, x.p)) {
        const sim = SIM.test(e.name), p = join(x.p, e.name); if (sim) hot.push({ p, deep: 3 }); else if (HOT.test(e.name) && !x.only) hot.push({ p, deep: Math.max(2, x.deep - 1) }); else if (x.deep > 0 && !x.only) cold.push({ p, deep: x.deep - 1 });
      }
    }
    let best = null, bt = -1; for (const f of found) try { const l = await logDir(d, f), t = l ? await newest(d, f) : 0; if (t > bt) { bt = t; best = f; } } catch (e) { }
    if (best && best !== S.simFolder && !S.simChosen) await saveSettings({ simFolder: best });
    return { folder: S.simChosen && found.has(S.simFolder) ? S.simFolder : best, tried };
  }
  async function setSimFolder(path) {
    const d = await app('The sim folder could not be set.'); await platform(); let p = String(path == null ? '' : path).trim().replace(/^"(.*)"$/, '$1');
    if (plat === 'win32') p = p.replace(/\//g, '\\'); p = p.replace(/[\\/][^\\/]+\.exe$/i, '');
    if (!(plat === 'win32' ? /^[a-z]:\\/i : /^(?:\/|~\/)/).test(p) || /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(p)) throw new Plain('Paste the full folder path, such as C:\\Games\\OPTCGSim.', 'input');
    p = simBase(p); let l; try { l = await logDir(d, p); } catch (e) { throw plain(e, 'That folder could not be opened.'); }
    if (!l) { /* a folder above the sim is fine too: look a few levels down and take the copy played last */
      let Q = [{ p, n: 0 }], bt = -1, best = null; for (let i = 0; i < Q.length && i < 250; i++) { const E = await later(Promise.resolve(d.fs.readdir(Q[i].p)).catch(() => []), 3000, []); if (i && E.some(e => e.isDirectory && /^CombatLogs$/i.test(e.name))) { const t = await newest(d, Q[i].p).catch(() => 0); if (t > bt) { bt = t; best = Q[i].p; } continue; } if (Q[i].n < 4) for (const e of E) if (e.isDirectory && !e.isSymbolicLink && !SKIP.test(e.name, Q[i].p) && !/_Data$/i.test(e.name)) Q.push({ p: join(Q[i].p, e.name), n: Q[i].n + 1 }); }
      if (!best) throw new Plain('There is no CombatLogs folder in there. Choose the folder that holds the sim, and finish one game first.', 'input'); p = best;
    }
    await saveSettings({ simFolder: p, simChosen: true }); doneCache.clear(); return p;
  }
  async function simFolder() { return (await settings()).simFolder || null; }
  async function logs(d) {
    const f = await simFolder(); if (!f) throw new Plain('Your sim folder has not been found yet.', 'nofolder'); await platform();
    let l; try { l = await logDir(d, f); } catch (e) { throw plain(e, 'Your sim folder could not be opened.'); }
    if (!l) throw new Plain('The sim has no saved games right now. Updating the sim clears them. Play a game, or find the folder again.', 'nologs');
    let E; try { E = await logFiles(d, f); } catch (e) { throw plain(e, 'Your saved games could not be opened.'); }
    return { dir: l, E };
  }
  const info1 = async (d, dir, e) => { try { const path = join(e.dir || dir, e.name), s = await d.fs.stat(path); return s.isFile ? { path, name: e.name, part: e.part, mtime: s.mtimeMs, size: s.size } : null; } catch (x) { return null; } };
  async function infos(d, dir, E) { const out = []; for (let i = 0; i < E.length; i += 8) out.push(...await Promise.all(E.slice(i, i + 8).map(e => info1(d, dir, e)))); return out.filter(Boolean).sort((a, b) => b.mtime - a.mtime); }
  /* A file that changed in the last few seconds is left alone; an unfinished one is looked at only for an ending and then dropped. */
  async function finished(d, f) {
    const age = now() - f.mtime; if (age >= 0 && age < 5000 || f.size > RULE.maxLog || !f.size) return null;
    const k = f.path + '|' + f.mtime + '|' + f.size; let s = doneCache.get(k);
    const old = age >= RULE.stale; /* nothing written for a quarter of an hour: that match is over, however it ended */ if (f.part && (!old || f.size < 4000)) return null; /* the sim leaves tiny .partial stubs behind */
    if (!s) { try { s = finishState(await d.fs.readFile(f.path, 'utf8')); } catch (e) { return null; } if (doneCache.size > 2000) doneCache.clear(); doneCache.set(k, s); }
    return (s.end || (s.marker && Math.abs(age) >= RULE.quiet)) && !f.part ? s : old ? { ...s, old } : null;
  }
  const show = f => ({ path: f.path, name: f.name, mtime: f.mtime, size: f.size });
  async function listMatches(opt) {
    const limit = Math.max(1, Math.min(500, opt && opt.limit || 20)), d = await app('Your sim games could not be listed.'), { dir, E } = await logs(d), out = [];
    E.sort((a, b) => a.name < b.name ? 1 : -1); for (const f of await infos(d, dir, E.slice(0, 1500))) { if (await finished(d, f)) out.push(show(f)); if (out.length >= limit) break; }
    return out;
  }
  async function readMatch(path) {
    const d = await app('That game could not be read.'), { dir, E } = await logs(d), e = E.find(x => join(x.dir, x.name) === path); if (!e) throw new Plain('That file is not one of the sim\'s saved games.', 'input');
    const f = await info1(d, dir, e); if (f && f.size > RULE.maxLog) throw new Plain('That game file is too big to be a normal game.', 'input');
    const fin = f && await finished(d, f); if (!fin) throw new Plain('That game has not finished yet, so it stays closed.', 'unfinished');
    let text; try { text = await d.fs.readFile(f.path, 'utf8'); } catch (x) { throw plain(x, 'That game could not be read.'); }
    const s = finishState(text); if (!s.end && !s.marker && !fin.old) throw new Plain('That game has not finished yet, so it stays closed.', 'unfinished'); return text;
  }
  /* what the app can see, in plain facts, for when a match does not show up */
  async function simStatus() {
    const d = await app(''), folder = await simFolder(); if (!folder) return { folder: null }; let E = []; try { E = (await logs(d)).E; } catch (e) { return { folder, files: 0, why: e.message }; }
    const F = (await infos(d, '', E.sort((a, b) => a.name < b.name ? 1 : -1).slice(0, 200))).filter(x => !x.part || x.size >= 4000), f = F[0]; return { folder, files: F.length, newest: f ? { name: f.name, mtime: f.mtime, ready: !!await finished(d, f) } : null };
  }
  function watchMatches(cb) {
    let on = true, busy = false, base = null; const began = now(), sig = new Map(), told = new Set();
    const poll = async () => {
      if (!on || busy) return; busy = true;
      try {
        const d = await app(''), { dir, E } = await logs(d), first = base !== dir, F = await infos(d, dir, E.sort((a, b) => a.name < b.name ? 1 : -1).slice(0, 1500)); if (first) { sig.clear(); base = dir; }
        for (const f of F.reverse()) {
          const k = f.mtime + '|' + f.size; if (sig.get(f.path) === k) continue; if (first && now() - f.mtime > RULE.stale) { sig.set(f.path, k); continue; }
          const s = await finished(d, f); if (!s) { if (now() - f.mtime > 2 * RULE.stale) sig.set(f.path, k); continue; } sig.set(f.path, k); const id = f.path + '#' + s.games; if (told.has(id)) continue; told.add(id);
          if ((!first || f.mtime >= began) && on) try { cb({ path: f.path, name: f.name, mtime: f.mtime }); } catch (e) { }
        }
      } catch (e) { } busy = false;
    };
    const stop = every(poll, RULE.poll); poll(); const w = () => { on = false; stop(); }; w.poll = poll; return w;
  }

  /* ---------- card pictures: read from the player's own copy of the sim, shown here and never sent anywhere ---------- */
  const mime = u => u[0] === 0xff && u[1] === 0xd8 ? 'image/jpeg' : u[0] === 0x89 && u[1] === 0x50 ? 'image/png' : null, artDirs = new Map(); let artRoot = null;
  async function artFolder() {
    const d = await app('Card pictures could not be read.'), f = await simFolder(); if (!f) return null; if (artRoot && artRoot.f === f) return artRoot.p; await platform();
    for (const p of [join(f, 'OPTCGSim_Data', 'StreamingAssets', 'Cards'), join(f, 'Contents', 'Resources', 'Data', 'StreamingAssets', 'Cards'), join(f, 'OPTCGSim.app', 'Contents', 'Resources', 'Data', 'StreamingAssets', 'Cards')]) if (await d.fs.exists(p)) { artRoot = { f, p }; artDirs.clear(); return p; }
    for (const e of await d.fs.readdir(f).catch(() => [])) if (e.isDirectory && /_Data$/i.test(e.name)) { const p = join(f, e.name, 'StreamingAssets', 'Cards'); if (await d.fs.exists(p)) { artRoot = { f, p }; artDirs.clear(); return p; } }
    return null;
  }
  async function cardArt(id, big) {
    if (!CARD.test(id)) return null; const p = await artFolder(); if (!p) return null; const d = D, set = id.split('-')[0], dir = join(p, set);
    let names = artDirs.get(set); if (!names) { names = d.fs.readdir(dir).then(E => new Map(E.filter(e => e.isFile).map(e => [e.name.toLowerCase(), e.name])), () => new Map()); artDirs.set(set, names); } names = await names;
    for (const n of artNames(id, big)) { const real = names.get(n.toLowerCase()); if (!real) continue; try { const u = await d.fs.readFile(join(dir, real)), m = u && u.length < 2e7 && mime(u); if (m) return new Blob([u], { type: m }); } catch (e) { } }
    return null;
  }

  /* the same rule for a file handed over by the player: over, or untouched for a quarter of an hour */
  const gameOver = (text, f) => { const s = finishState(text), age = now() - f.mtime; return !!(s.end || s.marker || age >= RULE.stale) && !(/\.partial\./i.test(f.name) && (text.length < 4000 || age < RULE.stale)); };
  return { gameOver, init, install, openApp, connect, access, syncMeta, loadMeta, lastCheck, onMeta, metaTable, matchups, findSim, setSimFolder, simFolder, listMatches, readMatch, simStatus, watchMatches, loadLists, cardArt, artFolder, artNames, notify, settings, saveSettings, create, _: { wilson, pickEvents, readStandings, readLists, readPairings, finishState, RULE, idle: () => running, stop: () => { if (autoStop) autoStop(); autoStop = null; } } };
}
const Pipes = create();
if (typeof module !== 'undefined' && module.exports) module.exports = Object.assign(Pipes, { create }); else root.Pipes = Pipes;
})(typeof self !== 'undefined' ? self : globalThis);
