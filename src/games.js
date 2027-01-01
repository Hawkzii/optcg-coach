/* Turns a finished game into board snapshots, then reviews it with the swing engine. */
(function (root) {
'use strict';
const E = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.Engine;
const DB = {};
const own = (t, k) => new RegExp('(^|\\n|[.)\\]]\\s?/?\\s?)\\[' + k + '\\](?!\\s*(Character|card))').test(t.replace(/\[DON!! x\d\]\s*\[/g, '#['));
/* "Monkey.D.Luffy" reads better as "Monkey D. Luffy" */
const tidy = n => String(n).replace(/\.D\./g, ' D. ').replace(/(\w)\.(?=[A-Z])/g, (m, a, i, t) => /\b(Mr|Dr|Ms|St)$/.test(t.slice(0, i + 1)) ? m : a + ' ').replace(/(\w)"([^"]+)"(\w)/g, '$1 "$2" $3').replace(/([^.])\.$/, '$1');
function loadCards(rows) {
  for (const r of rows) {
    const t = r[7] || '', c = DB[r[0]] = { id: r[0], name: tidy(r[1]), cat: r[2], color: r[3], cost: r[4], power: r[5], counter: r[6], text: t, trigger: r[8], types: r[9], attr: r[10] || '', blocker: own(t, 'Blocker'), da: own(t, 'Double Attack'), ub: own(t, 'Unblockable'), rush: own(t, 'Rush'), rushChar: own(t, 'Rush: Character') };
    const m = r[2] === 'E' && /\[Counter\][\s\S]*?\+(\d)000/.exec(t); if (m) c.ev = +m[1];
  } return DB;
}
const card = id => DB[id] || { id, name: id || 'Unknown', cat: '?', cost: 0, power: 0, counter: 0, text: '' };
// only the sim's own rich-text tags: a player's name may hold angle brackets too
const strip = s => s.replace(/<\/?(?:nobr|link|mark|color|alpha|b|i|u|s|size|sprite|font|material|align|style|sup|sub|lowercase|uppercase|smallcaps|allcaps|space|voffset|indent|cspace|mspace|line-height|line-indent|margin|width|gradient|rotate|noparse|br)(?:[=\s][^<>]*)?\/?>|<#[0-9a-f]{3,8}>/gi, '').replace(/\u200b/g, '');
const LINE = /^\[(.+?#\d+)\] (.*)$/, LINE2 = /^\[([^\]]+)\] (.*)$/;

/* Can this board be trusted? Returns null, or the reason it can't. */
function health(G) {
  const T = G.turns, sw = T.flatMap(t => t.attacks), full = T.filter(t => t.start);
  for (const o of [1, 2]) if (card(G.leaders[o]).cat !== 'L') return 'leader';
  if (G.checks && G.misses > Math.max(4, G.checks * .1)) return 'checks';
  if (G.strange > 3) return 'names'; if ((G.lost || 0) > Math.max(1, sw.length * .1)) return 'attackers';
  if (T.some((t, i) => i && t.owner === T[i - 1].owner)) return 'turns';
  if (sw.some(x => !x.by || !x.before) || T.some(t => t.attacks.some(x => x.by !== t.owner))) return 'players';
  if (T.some(t => t.n > 2 && !t.start && (t.attacks.length || t.done))) return 'boards';
  for (const t of full) for (const f of [t.start, t.end]) if (f) for (const o of [1, 2]) { const s = f[o]; if (s.life.length > 10 || s.chars.length > 6 || s.don.length > 10 || s.hand.length > 40 || s.deck < 0 || s.leader.don + s.don.length + s.chars.reduce((a, c) => a + c.don, 0) > 10) return 'board'; }
  return null;
}

/* What a readable line of the log means for someone watching: k is the kind of play, c the card it is about. Lines that say nothing new are skipped. */
function frameOf(b, who) {
  const say = b.replace(/\s*\[[A-Z0-9]+-\d+\]/g, ''), code = (/\[([A-Z0-9]+-\d+)\]/.exec(b) || [])[1] || null; let m;
  if (!who) { if (/ hit for \d+ damage/i.test(b)) return { k: 'hit', t: say, c: code }; if (/^Attack Fails/.test(b)) return { k: 'fail', t: 'The attack is stopped', c: null }; if (/\]\[-?\d+\] vs .*\]\[-?\d+\]/.test(b)) return { k: 'clash', t: b.replace(/ \[[A-Z0-9-]+\]\[(-?\d+)\]/g, ' ($1)'), c: code }; if (/Destroyed/.test(b)) return { k: 'ko', t: say, c: code }; return null; }
  if (/^(?:Hand|Board|Trash|Life): |^Leader is |^Chose to go |^Mulligan$|^Hand before|^Draw \d+ Card$|^Forcing opponent|^Placing Cards|^Version|is no longer blocked|: Draw \d+ Card$/i.test(b)) return null;
  if (/^Hand after Mulligan/i.test(b)) return { k: 'open', t: 'Opening hand', c: null }; if (b === 'End Turn') return { k: 'end', t: 'Ends the turn', c: null };
  if (m = /^Draw (\d+) Don$/.exec(b)) return { k: 'don', t: `Takes ${m[1]} DON!!`, c: null }; if (/^Drew card from deck: /.test(b)) return { k: 'draw', t: 'Draws ' + say.slice(21), c: code };
  if (/^Deploy /.test(b)) return { k: 'play', t: 'Plays ' + say.slice(7), c: code }; if (m = /^Attach (\d+)( Rested)? Don to (.*?)(?: \(\d+ Total\))?$/.exec(say)) return { k: 'give', t: `Gives ${m[1]} DON!! to ${m[3]}`, c: code };
  if (/ attacking /.test(b)) return { k: 'attack', t: say.replace(' attacking ', ' attacks '), c: code }; if (/ Blocks/.test(b)) return { k: 'block', t: say.replace(/ Blocks.*/, ' blocks'), c: code }; if (m = /^Discard (.*?) for Counter (\d+)/.exec(say)) return { k: 'counter', t: `Counters with ${m[1]}, +${m[2]}`, c: code };
  if (/Activate Trigger\s*$/.test(b)) return { k: 'trigger', t: say.replace(/:? Activate Trigger\s*$/, '') + ': Trigger', c: code }; if (/Activate Counter/.test(b)) return { k: 'counter', t: 'Counters with ' + say.replace(/:? Activate Counter.*/, ''), c: code }; if (/Destroyed/.test(b)) return { k: 'ko', t: say.replace('Destroyed', 'is K.O.\u2019d'), c: code };
  if (/Concedes!/.test(b)) return { k: 'concede', t: 'Concedes', c: null }; return code ? { k: 'effect', t: say.replace(/\bDon\b/g, 'DON!!'), c: code } : null;
}

/* ---------- OPTCG Sim combat log ---------- */
function parseSim(text, opt) {
  const mkSide = () => ({ leader: { code: '', don: 0, rested: false, delta: 0 }, chars: [], hand: [], life: [], don: [], donDeck: 10, trash: [], stage: [], deck: 50 });
  const S = { 1: mkSide(), 2: mkSide() }, G = { source: 'OPTCG Sim', names: { 1: 'You', 2: 'Opponent' }, leaders: {}, turns: [], seen: { 1: [], 2: [] }, checks: 0, misses: 0, winner: null, locks: [], strange: 0, lost: 0 };
  let headers = 0, turn = null, tn = 0, atk = null, combat = null, active = null, entered = 0; const seenIds = { 1: new Map(), 2: new Map() };
  /* for the replay: one picture of the whole table after every readable line, once the moves that belong to it are done */
  const rec = opt && opt.frames ? (G.frames = [], { w: null, combat: null }) : null;
  const fight = () => { const x = atk; if (!x || x.shown) return null; const d = S[3 - x.by], b = x.blocked && [...d.chars].reverse().find(c => c.code === x.blocked); if (x.result) x.shown = true; return { by: x.by, a: x.attacker === S[x.by].leader.code && !x.aid ? 'L' : x.aid || x.attacker, t: b ? b.id || b.code : x.leader ? 'L' : x.tid || x.target, p: x.power, d: x.defPower, add: x.counters.reduce((q, c) => q + c.v, 0), r: x.result || null }; };
  /* most moves are written just before their line and a few just after: which ones still belong to the line that was read last */
  const owns = (w, f) => { if (w.q <= 0) return false; const don = f[3] === 'Don', fz = +f[4], tz = +f[6], b = w.b, ok = /Attach \d/.test(b) ? don && tz === 9 : /Rest \d+ Don/.test(b) ? don && fz === tz : /Remaining Cards/.test(b) ? fz === 0 : /top of Life/.test(b) ? tz === 3 : /Life to Hand|hit for \d/.test(b) ? fz === 3 : !don && f[3] === w.c2; if (ok) w.q--; return ok; };
  const shot = () => {
    if (!rec || !rec.w) return; const w = rec.w, F = G.frames, prev = F[F.length - 1], n = w.at ? w.at.n : 0; rec.w = null; if (!n && w.k !== 'open') return; const x = { n, o: w.at ? w.at.owner : 0, who: w.who, k: w.k, t: w.t, c: w.c, x: fight(), s: w.s || snap() };
    if (prev && (prev.k === 'clash' && /^(?:hit|fail|ko)$/.test(w.k))) { x.t = prev.t + '. ' + x.t; F.pop(); } else if (prev && w.k === 'open' && prev.k === 'open') F.pop(); F.push(x);
  };
  const lines = text.split(/\r?\n/);
  const starts = lines.map((l, i) => l.startsWith('RZ1|HDR') ? i : -1).filter(i => i >= 0); let from = 0; if (starts.length > 1) { from = starts[starts.length - 1]; G.multi = starts.length; }
  const list = (s, z) => z === 1 ? s.hand : z === 2 ? s.chars : z === 3 ? s.life : z === 6 ? s.trash : z === 7 ? s.stage : null;
  const snap = () => JSON.parse(JSON.stringify({ 1: S[1], 2: S[2] }));
  // who is who: the PLY lines say it; older logs are matched by the card moves that follow each readable draw
  const clean = lines.map(l => l.includes('RZ1|') ? null : strip(l).trim()), ply = {}, vote = {}, leadOf = {}; let sem = 0;
  for (let i = from; i < lines.length; i++) {
    const L = lines[i]; let m;
    if (L.includes('RZ1|PLY|')) { const f = L.slice(L.indexOf('RZ1|')).split('|'); if (f[3] && S[f[2]]) ply[f[2]] = { name: strip(f[3]), leader: f[4] }; continue; }
    if (!clean[i]) continue;
    if (m = /^\[(.+?#\d+)\] Leader is .*\[([A-Z0-9-]+)\]/.exec(clean[i])) { (leadOf[m[1]] = leadOf[m[1]] || []).push(m[2]); vote[m[1]] = vote[m[1]] || { 1: 0, 2: 0 }; }
    else if ((m = /^\[(.+?#\d+)\] (?:Drew card from deck: |Deploy ).*\[([A-Z0-9]+-\d+)\]$/.exec(clean[i])) && lines[i + 1] && lines[i + 1].includes('RZ1|')) { const f = lines[i + 1].slice(lines[i + 1].indexOf('RZ1|')).split('|'); if (f[3] === m[2] && S[f[2]]) { const v = vote[m[1]] = vote[m[1]] || { 1: 0, 2: 0 }; v[f[2]]++; } }
  }
  { const ns = Object.keys(vote); for (const o of [1, 2]) if (ply[o]) { G.names[o] = ply[o].name; if (ply[o].leader) G.leaders[o] = S[o].leader.code = ply[o].leader; }
    if (!ply[1] || !ply[2]) { const left = ns.filter(n => !(ply[1] && ply[1].name === n) && !(ply[2] && ply[2].name === n)).sort((a, b) => Math.abs(vote[b][1] - vote[b][2]) - Math.abs(vote[a][1] - vote[a][2])), taken = { 1: !!ply[1], 2: !!ply[2] };
      for (const n of left) { let o = vote[n][1] === vote[n][2] ? (taken[1] ? 2 : 1) : vote[n][1] > vote[n][2] ? 1 : 2; if (taken[o]) o = 3 - o; if (taken[o]) continue; taken[o] = true; G.names[o] = n; } }
    for (const o of [1, 2]) if (!G.leaders[o] && leadOf[G.names[o]]) G.leaders[o] = S[o].leader.code = leadOf[G.names[o]][0]; }
  // 1.45 logs carry every power change in the move lines; older ones only say it in words
  const inWords = !lines.some(l => /RZ1\|HDR\|.*\|IID1/.test(l) || (/RZ1\|\d+\|/.test(l) && !/\|Don\|/.test(l) && +(l.slice(l.indexOf('RZ1|')).split('|')[11] || 0))), power = (s, code, d, until) => { const x = s.leader.code === code ? s.leader : s.chars.filter(c => c.code === code).pop(); if (x && d) { x.mods = [...(x.mods || []), { d, until }]; x.delta += d; } };
  const lifeMoves = lines.some(l => /RZ1\|\d+\|[12]\|[^|]*\|3\|\d+\|/.test(l)), twin = G.names[1] === G.names[2]; if (twin) G.sameName = true;
  // two players with one name: the machine line just before each readable line says who acted
  const nameOwner = n => { if (twin && n === G.names[1]) return sem || active || 1; for (const o of [1, 2]) if (G.names[o] && n === G.names[o]) return o; return null; };
  const begin = o => { tn++; for (const s of [S[1], S[2]]) for (const x of [s.leader, ...s.chars]) if (x.mods) { x.mods.filter(m => m.until < tn).forEach(m => { x.delta -= m.d; }); x.mods = x.mods.filter(m => m.until >= tn); } if (S[o]) { S[o].leader.rested = false; S[o].chars.forEach(c => { c.rested = false; }); S[o].don.forEach(d => { d.rested = false; }); } turn = { n: tn, owner: o, start: null, attacks: [], end: null, log: [], acts: [] }; active = o; G.turns.push(turn); };
  for (let i = from; i < lines.length; i++) {
    const L = lines[i]; let m;
    if (L.includes('RZ1|')) {
      const f = L.slice(L.indexOf('RZ1|')).split('|');
      if (f[1] === 'HDR') { headers++; G.version = f[2]; continue; }
      if (f[1] === 'PLY') continue;
      if (f[1] === 'SEM') { if (S[f[3]]) sem = +f[3]; continue; }
      if (f[1] === 'END') { G.winner = +f[3] || null; G.reason = f[4]; continue; }
      if (f[1] === 'CHK') { const s = S[f[3]]; if (!s) continue; G.checks++; const d = s.leader.don + s.chars.reduce((a, c) => a + c.don, 0); if (s.hand.length !== +f[5] || s.chars.length !== +f[6] || s.life.length !== +f[7] || s.don.length !== +f[9] || d !== +f[13]) G.misses++; continue; }
      if (f[1] === 'COMBAT') { combat = { a: f[4], t: f[5] }; continue; }
      if (!/^\d+$/.test(f[1])) continue;
      const o = +f[2], s = S[o], code = f[3], fz = +f[4], fs = +f[5], tz = +f[6], ts = +f[7]; if (rec && rec.w && !rec.w.s && s && !owns(rec.w, f)) rec.w.s = snap(); const rested = f[10] === '1', delta = (+f[11] || 0) / 1000, id = f[13]; if (!s) continue;
      if (id && code && code !== 'Don' && fz !== 8) seenIds[o].set(id, code);
      if (code === 'Don') {
        const holder = z => { const k = Math.floor(z / 100); return z >= 9900 ? s.leader : s.chars[k]; };
        if (fz === tz && fz === 5) { if (turn && !turn.end && o === turn.owner && s.don[fs] && s.don[fs].rested && !rested) turn.pre = turn.pre || snap(); if (s.don[fs]) s.don[fs].rested = rested; continue; }
        if (fz === tz) continue;
        if (fz === 4) s.donDeck--; else if (fz === 5) s.don.splice(Math.min(fs, s.don.length - 1), 1); else if (fz === 9) { const h = holder(fs); if (h && h.don) h.don--; }
        if (tz === 4) s.donDeck++; else if (tz === 5) s.don.splice(ts, 0, { rested }); else if (tz === 9) { const h = holder(ts); if (h) h.don++; }
        continue;
      }
      if (fz === 8 || tz === 8) { s.leader.code = code || s.leader.code; s.leader.rested = rested; if (!inWords) s.leader.delta = delta; continue; }
      const A = list(s, fz), B = list(s, tz); let it = null; if (fz === 1 && tz === 6 && turn && !turn.end && turn.owner === o) { turn.used = turn.used || {}; turn.used[code] = (turn.used[code] || 0) + 1; }
      if (fz === tz && fz !== 0 && fs === ts) { if (A && A[fs]) { if (id) { const k = A.findIndex(x => x.id === id); if (k >= 0 && k !== fs && A[fs].id !== id) { const q = A[k]; A[k] = A[fs]; A[fs] = q; } } A[fs].rested = rested; if (!inWords) A[fs].delta = delta; if (code) A[fs].code = code; } continue; }
      if (A) { let k = id ? A.findIndex(x => x.id === id) : -1; if (k < 0) k = A[fs] && A[fs].code === code ? fs : A.findIndex(x => x.code === code); if (k < 0) k = Math.min(fs, A.length - 1); it = A.splice(k, 1)[0]; } else s.deck--;
      if (B) { const n = { code, ...(id ? { id } : {}), rested, delta, don: 0, ...(inWords && it && it.mods && fz === 2 && tz === 2 ? { mods: it.mods, delta: it.delta } : {}), ...(it && it.held && fz === 2 && tz === 2 ? { held: it.held } : {}), turn: fz === 2 && tz === 2 && it ? it.turn : tn }; if (fz === tz && it) n.don = it.don; B.splice(Math.min(ts, B.length), 0, n); } else s.deck++;
      continue;
    }
    const t = strip(L).trim(); if (!t) continue; m = LINE.exec(t) || LINE2.exec(t); const who = m ? nameOwner(m[1]) : null, body = m && who ? m[2] : t;
    if (m && !who && /#\d+$/.test(m[1])) { G.strange++; continue; }
    if (rec) {
      const e = frameOf(body, who); if (e) { shot(); const all = body.match(/\[([A-Z0-9]+-\d+)\]/g) || []; rec.w = { ...e, b: body, c2: all.length ? all[all.length - 1].slice(1, -1) : null, q: +(/(?:Attach|Rest|Trash|hit for) (\d+)/.exec(body) || [0, 1])[1], who: who || (atk ? atk.by : turn ? turn.owner : 1), at: turn }; }
    }
    if (who) { m = /^Hand (before|after) Mulligan: \[(.*?)\]/i.exec(body); if (m) { const h = m[2].split(',').map(x => x.trim()).filter(x => DB[x]); (G.opening ??= {})[who] = { ...(G.opening[who] || {}), [m[1].toLowerCase()]: h }; continue; } if (/\bActivate Trigger\s*$/.test(body)) { (G.triggers ??= { 1: 0, 2: 0 })[who]++; } }
    if (who) { m = /^Chose to go (First|Second)/.exec(body); if (m) { G.first = m[1] === 'First' ? who : 3 - who; continue; } }
    if (who && /^Draw \d+ (Don|Card)$/.test(body) && (!turn || (turn.end && who !== turn.owner))) { begin(who); if (rec && rec.w && (/Don$/.test(body) || rec.w.k === 'draw' && rec.w.who === who)) rec.w.at = turn; }
    if (who && turn && who === turn.owner && /^Draw \d+ Card$/.test(body) && !turn.start && !turn.acts.length) turn.start0 = snap();
    if (who && turn && who === turn.owner && /^Draw \d+ Don$/.test(body) && !turn.start) { turn.start = snap(); continue; }
    if (who && turn && who === turn.owner && !turn.end) { if (m = /^Deploy .*\[([A-Z0-9]+-\d+)\]$/.exec(body)) turn.acts.push('P:' + m[1]); else if (m = /^Attach (\d+)(?: Rested)? Don to .*\[([A-Z0-9]+-\d+)\]$/.exec(body)) for (let q = 0; q < +m[1]; q++) turn.acts.push('D:' + (m[2] === S[who].leader.code ? 'L' : m[2])); else if ((m = /^[^:\[]*\[([A-Z0-9]+-\d+)\]: /.exec(body)) && card(m[1]).cat !== 'E' && /\[Activate: Main\]/.test(card(m[1]).text) && !(atk && !atk.result && /When Attacking/.test(card(m[1]).text))) {
        // a line from a card's own effect: an activation, unless it is the On Play of the card just played
        const ld = m[1] === S[who].leader.code, k = 'A:' + (ld ? 'L' : m[1]), last = turn.acts[turn.acts.length - 1], own1 = ld || S[who].chars.some(c => c.code === m[1]) || S[who].stage.some(c => c.code === m[1]) || S[who].trash.some(c => c.code === m[1]), copies = ld ? 1 : Math.max(1, S[who].chars.filter(c => c.code === m[1]).length);
        if (own1 && last !== k && !(last === 'P:' + m[1] && /\[On Play\]/.test(card(m[1]).text)) && turn.acts.filter(x => x === k).length < copies) turn.acts.push(k);
      } else if ((m = /^[^:\[]*\[([A-Z0-9]+-\d+)\]: /.exec(body)) && card(m[1]).cat === 'E' && turn.acts.filter(x => x === 'P:' + m[1]).length < (turn.used && turn.used[m[1]] || 0)) turn.acts.push('P:' + m[1]); }
    // effects that stand cards or DON!! back up at the end of the turn: keep the board from just before them
    if (who && turn && !turn.end && who === turn.owner && body !== 'End Turn' && !/^(Hand|Board|Trash|Life): /.test(body)) { const z = /^[^\[]*\[([A-Z0-9]+-\d+)\]: (?:Activate \d+ Don|Set .* to Active)/.exec(body); if (z && /\[End of Your Turn\]|at the end of this turn/.test(card(z[1]).text || '')) turn.main = turn.main || turn.pre || snap(); else turn.main = turn.pre = null; }
    if (turn && who && (m = /\]: Grant (Unblockable|Blocker|Rush|Double Attack|Banish) to .*\[([A-Z0-9]+-\d+)\]( until .*)?$/.exec(body))) { const z = [S[who].leader, ...S[who].chars].filter(q => q.code === m[2]).pop(); if (z) { z.gr = { ...z.gr, [m[1]]: turn.n + (m[3] || m[1] === 'Blocker' && who === turn.owner ? 1 : 0) }; if (m[1] === 'Unblockable') z.ub = turn.n; } }
    if (turn && who && (m = /^[^\[]*\[([A-Z0-9]+-\d+)\]: Set (.*)\[([A-Z0-9]+-\d+)\] *to Active/.exec(body))) { for (const q of [S[who].leader, ...S[who].chars, ...S[who].stage]) if (q.code === m[1]) { q.used = turn.n; break; } if (atk && !atk.result && atk.by === who && m[3] === atk.attacker) atk.again = true; }
    if (body === 'End Turn') { if (!turn || turn.end) { begin(who); if (rec && rec.w) rec.w.at = turn; } if (!turn.start) turn.start = turn.start0 || null; turn.end = snap(); if (!turn.main) turn.main = turn.end; turn.done = true; atk = null; continue; }
    if (who && !G.checks && (m = /^Life: (\d+)/.exec(body))) { const lf = S[who].life; while (lf.length > +m[1]) lf.shift(); while (lf.length < +m[1]) lf.push({ code: '' }); G.lifeRead = true; continue; }
    if (who && !lifeMoves && (m = /^Hand: \[(.*)\]/.exec(body))) { S[who].hand = m[1].split(',').map(c => c.trim()).filter(Boolean).map(code => ({ code })); continue; }
    if (/^(Hand|Board|Trash|Life): /.test(body)) continue;
    if (inWords && turn && who && (m = /\]: (?:Grant|Buff) .*\[([A-Z0-9]+-\d+)\] ([+-]?\d+)( until .*)?$/.exec(body))) { const d = +m[2] / 1000, a = S[d < 0 ? 3 - who : who], b = S[d < 0 ? who : 3 - who]; power([a.leader, ...a.chars].some(c => c.code === m[1]) ? a : b, m[1], d, m[3] ? turn.n + 1 : turn.n); }
    if (inWords && turn && who && (m = /\]: Set .*\[([A-Z0-9]+-\d+)\] Base Power to (\d+)$/.exec(body))) { const a = [S[who], S[3 - who]].find(z => [z.leader, ...z.chars].some(c => c.code === m[1])); if (a) power(a, m[1], +m[2] / 1000 - card(m[1]).power, turn.n); }
    if (turn && who && (m = /\[([A-Z0-9]+-\d+)\] can't (attack|be rested)/.exec(body))) { if (m[2] !== 'attack') { const c = S[3 - who].chars.filter(x => x.code === m[1] && !x.rested && x.held !== turn.n).pop(); if (c) c.held = turn.n; } G.locks.push({ turn: turn.n, side: 3 - who, code: m[1], rest: m[2] !== 'attack' }); }
    if (turn && who && !/^(?:Hand|Board|Trash|Life|Deploy|Attach|Discard)\b/.test(body)) { effect(G, S, who, turn.n, body); if (atk && !atk.result && who !== atk.by) answerFx(atk, body, S[who]); }
    if (turn && who && /^(Deploy|Attach|Discard|Draw|Drew|Trash|.*: )/.test(body) && turn.log.length < 200) turn.log.push((who === 1 ? 'You: ' : 'Opp: ') + body.replace(/\s*\[([A-Z0-9]+-\d+)\]/g, ' ($1)'));
    /* what came off the top of the deck during the main phase, in order; a search is followed by the cards it passed over (null) */
    if (turn && who === turn.owner && turn.start && !turn.end) { if (m = /(?:^Drew card from deck|: Reveal and Draw):? .*\[([A-Z0-9]+-\d+)\]$/.exec(body)) (turn.draws ??= []).push(m[1]); else if (m = /: Trash (\d+) Remaining Cards?$/.exec(body)) for (let q = 0; q < +m[1]; q++) (turn.draws ??= []).push(null); }
    if (atk && !atk.result && who === atk.by && (m = /: Rest .*?\[([A-Z0-9]+-\d+)\]$/.exec(body)) && S[3 - who].chars.some(x => x.code === m[1])) (atk.held = atk.held || []).push(m[1]);
    if (turn && (m = /: Rest .*?\[([A-Z0-9]+-\d+)\]$/.exec(body))) for (const o of [3 - who, who]) { const c = S[o] && S[o].chars.find(x => x.code === m[1] && !x.rested); if (c) { c.rested = true; break; } }
    m = /^(.*?) \[([A-Z0-9-]+)\] attacking (.*?) \[([A-Z0-9-]+)\]/.exec(body);
    if (m && who && turn) { const s = S[who], d = S[3 - who], cid = combat && combat.a, a = m[2] === s.leader.code ? s.leader : cid && s.chars.find(c => c.id === cid && c.code === m[2]) || s.chars.find(c => c.code === m[2] && c.rested) || s.chars.find(c => c.code === m[2]); const f = snap(); atk = { by: who, id: a && a.id, attacker: m[2], target: m[4], leader: m[4] === d.leader.code, don: a ? a.don : 0, before: f, counters: [], blocked: null, result: null, ...(rec ? { aid: a && a !== s.leader ? a.id || a.code : null } : null) }; if (a === s.leader) f[who].leader.rested = false; else if (a) { f[who].chars[s.chars.indexOf(a)].rested = false; } if (!atk.leader) { const z = combat ? d.chars.findIndex(c => c.id === combat.t && c.code === m[4]) : -1, i = z >= 0 ? z : d.chars.findIndex(c => c.code === m[4] && c.rested), j = i < 0 ? d.chars.findIndex(c => c.code === m[4]) : i; if (j >= 0) { if (rec) atk.tid = d.chars[j].id; d.chars[j].rested = true; f[3 - who].chars[j].rested = true; } } if (a) a.rested = true; else G.lost++; if (who === turn.owner) turn.acts.push('S:' + (a === s.leader ? 'L' : m[2]) + '>' + (atk.leader ? 'L' : m[4])); turn.attacks.push(atk); combat = null; continue; }
    if (atk) {
      if (m = /^Discard (.*?) \[([A-Z0-9-]+)\] for Counter (\d+)/.exec(body)) { atk.counters.push({ code: m[2], v: +m[3] / 1000 }); continue; }
      if (m = /\[([A-Z0-9-]+)\]:? Activate Counter/.exec(body)) { atk.counters.push({ code: m[1], v: card(m[1]).ev || 0, event: true }); continue; }
      if (m = /^(.*?) \[([A-Z0-9-]+)\] Blocks/.exec(body)) { atk.blocked = m[2]; continue; }
      if (m = /^(.*?) \[([A-Z0-9-]+)\]\[(-?\d+)\] vs (.*?) \[([A-Z0-9-]+)\]\[(-?\d+)\]/.exec(body)) { atk.power = +m[3] / 1000; atk.defPower = +m[6] / 1000; if (m[5] !== atk.target && !atk.blocked) atk.blocked = m[5]; continue; }
      if (/^Attack Fails/.test(body)) { atk.result = 'stopped'; continue; }
      if (/hit for \d+ damage/i.test(body)) { atk.result = 'hit'; if (!lifeMoves) { const v = S[3 - atk.by], n = +/hit for (\d+)/i.exec(body)[1]; for (let q = 0; q < n && v.life.length; q++) { v.life.shift(); v.hand.push({ code: '' }); } } continue; }
      if (/Destroyed/.test(body) && !atk.result) { atk.result = 'ko'; continue; }
    }
    if (/Concedes!/.test(body) && who) { G.winner = G.winner || 3 - who; G.reason = G.reason || 'concede'; }
  }
  if (rec) { shot(); if (G.frames.length) G.frames.push({ ...G.frames[G.frames.length - 1], k: 'over', t: '', c: null, x: null, who: G.winner || 1 }); }
  for (const t of G.turns) if (!t.start) t.start = t.start0 || null;
  for (const o of [1, 2]) { G.seen[o] = [...seenIds[o].values()]; if (!G.seen[o].length) { const s = S[o]; G.seen[o] = [...s.hand, ...s.chars, ...s.trash, ...s.life].map(x => x.code).filter(Boolean); } if (!G.leaders[o]) G.leaders[o] = S[o].leader.code; }
  { const lt = G.turns[G.turns.length - 1], la = lt && lt.attacks[lt.attacks.length - 1]; if (G.winner == null && la && la.leader && la.result === 'hit' && la.before[3 - la.by].life.length === 0) { G.winner = la.by; G.reason = 'win'; } }
  if (!G.checks) G.warn = 'This log is from an older sim version without board checks, so treat the numbers as a rough guide.'; else if (G.misses > G.checks * .05) G.warn = 'Some of the board could not be rebuilt from this log, so treat the numbers as a rough guide.'; G.cut = G.winner == null; G.unread = health(G); return G;
}

/* ---------- OPlayTCG replay file (oplay-replays/1) ---------- */
function parseOplay(j, opt) {
  if (!j || !Array.isArray(j.states) || !j.states.length) throw new Error('That file has no board states in it.');
  const me = j.viewSeat === 1 ? 1 : 0, key = seat => seat === me ? 1 : 2, last = j.states[j.states.length - 1];
  const G = { source: 'OPlayTCG', names: { 1: (j.playerNames || [])[me] || 'You', 2: (j.playerNames || [])[1 - me] || 'Opponent' }, leaders: {}, turns: [], seen: { 1: [], 2: [] }, checks: 0, misses: 0, winner: null, id: j.matchId };
  if (j.versions && j.versions.compatible === false) G.warn = 'OPlayTCG replayed this game on a newer version of its rules, so some boards may differ from the real game.';
  const mods = i => (i && i.powerModifiers || []).reduce((a, m) => m.baseOverride ? a : a + (m.amount || 0), 0) / 1000;
  const conv = st => { const out = {}; for (const seat of [0, 1]) {
    const p = st.players[seat], I = st.instances || {}, g = id => I[id] || {}, code = id => { const c = g(id).code; return c && c !== 'hidden' ? c : ''; };
    const L = g(p.leaderInstanceId), one = id => ({ id, code: code(id), rested: g(id).orientation === 'rested', delta: mods(g(id)), don: (g(id).attachedDon || []).length, turn: g(id).enteredTurn ?? -9, kw: g(id).grantedKeywords || [] });
    out[key(seat)] = { leader: { code: code(p.leaderInstanceId) || ((j.record || {}).decks || {})[seat]?.leader || '', don: (L.attachedDon || []).length, rested: L.orientation === 'rested', delta: mods(L), id: p.leaderInstanceId }, chars: (p.characters || []).map(one), hand: (p.hand || []).map(one), life: (p.life || []).map(one), don: (p.costArea || []).map(id => ({ rested: g(id).orientation === 'rested' })), donDeck: (p.donDeck || []).length, trash: (p.trash || []).map(one), stage: p.stage ? [one(p.stage)] : [], deck: (p.deck || []).length };
  } return out; };
  let turn = null, atk = null, prev = null, prevAct = [], acts = 0, fought = null; if (opt && opt.frames) G.frames = [];
  /* for the replay: every state that changed something, named after what changed */
  const film = (f, o, was) => {
    const F = G.frames; if (!F || !turn) return; const nm = c => card(c).name, x = turn.attacks[turn.attacks.length - 1], live = x && fought !== x ? { by: x.by, a: x.id === f[x.by].leader.id ? 'L' : x.id, t: x.leader && !x.blocked ? 'L' : (x.blocked && (f[3 - x.by].chars.find(c => c.code === x.blocked) || {}).id) || x.tid, p: x.result ? x.power : null, d: x.result ? x.defPower : null, add: x.counters.reduce((a, c) => a + c.v, 0), r: x.result } : null; if (x && x.result) fought = x;
    const N = turn.acts.slice(acts), push = (k, t, c, who) => F.push({ n: turn.n, o, who: who || o, k, t, c: c || null, x: live, s: f }); acts = turn.acts.length;
    if (!was || was.turn !== turn) { push('draw', turn.n === 1 && !F.length ? 'The match starts' : 'Starts the turn'); return; } if (x && x.result && live) { push(x.result === 'hit' ? 'hit' : x.result === 'ko' ? 'ko' : 'fail', `${nm(x.attacker)} (${Math.round((x.power || 0) * 1000)}) against ${nm(x.blocked || x.target)} (${Math.round((x.defPower || 0) * 1000)}): ${x.result === 'hit' ? 'it hits' : x.result === 'ko' ? 'K.O.' : 'stopped'}`, x.attacker); return; }
    if (N.length) { const a = N[N.length - 1], k = a[0], [p, q] = a.slice(2).split('>'), w = c => nm(c === 'L' ? f[k === 'S' && c === q && p !== c ? 3 - o : o].leader.code : c); push({ P: 'play', D: 'give', A: 'effect', S: 'attack' }[k] || 'effect', k === 'P' ? 'Plays ' + w(p) : k === 'D' ? 'Gives DON!! to ' + w(p) : k === 'A' ? 'Uses ' + w(p) : `${w(p)} attacks ${q === 'L' ? nm(f[3 - o].leader.code) : nm(q)}`, p === 'L' ? f[o].leader.code : p); return; }
    const A = was.f, sig = z => JSON.stringify([1, 2].map(s => [z[s].leader, z[s].chars, z[s].stage, z[s].hand.map(c => c.id), z[s].life.length, z[s].don, z[s].trash.length])); if (sig(A) === sig(f)) return;
    for (const s of [o, 3 - o]) { const got = f[s].hand.filter(c => !A[s].hand.some(h => h.id === c.id)), lost = f[s].trash.filter(c => A[s].hand.some(h => h.id === c.id)); if (lost.length && live && s !== live.by) return push('counter', 'Counters with ' + lost.map(c => nm(c.code)).join(' and '), lost[0].code, s); if (got.length) return push('draw', got.every(c => c.code) ? 'Draws ' + got.map(c => nm(c.code)).join(' and ') : 'Draws ' + (got.length > 1 ? got.length + ' cards' : 'a card'), got[0].code, s); if (f[s].don.length + f[s].donDeck !== A[s].don.length + A[s].donDeck || f[s].don.length > A[s].don.length) return push('don', 'Takes DON!!', null, s); } push('effect', 'The board changes', null);
  };
  const pw = (f, side, id) => { const s = f[side], x = s.leader.id === id ? s.leader : s.chars.find(c => c.id === id); return x ? { x, p: card(x.code).power + x.delta } : null; };
  j.states.forEach(st => {
    if (!st || !st.players) return; const f = conv(st), o = key(st.turnPlayer);
    if (st.setup && (st.setup.pendingFirstChoice || (st.setup.pendingMulligan || []).length)) { prev = f; return; }
    if (!turn || turn.n !== st.turnNumber) { if (turn) { turn.end = prev; turn.done = true; } turn = { n: st.turnNumber, owner: o, start: null, attacks: [], end: null, log: [], acts: [] }; G.turns.push(turn); atk = null; }
    if (!turn.start && /main/i.test(st.phase || '')) turn.start = f;
    if (turn.start && prev && prev !== f && turn.start !== f) { const A = prev[o], B = f[o], inH = new Set(A.hand.map(c => c.id));
      for (const c of [...B.chars, ...B.stage]) if (inH.has(c.id)) turn.acts.push('P:' + c.code);
      for (const c of B.trash) if (inH.has(c.id) && card(c.code).cat === 'E' && !A.trash.some(x => x.id === c.id)) turn.acts.push('P:' + c.code);
      const was = new Set(prevAct), now = st.activatedThisTurn || []; for (const w of now) if (!was.has(w)) { const c = [B.leader, ...B.chars, ...B.stage, ...A.chars].find(x => x.id && String(w).includes(x.id)); if (c) turn.acts.push('A:' + (c.id === B.leader.id ? 'L' : c.code)); }
      for (let q = A.leader.don; q < B.leader.don; q++) turn.acts.push('D:L'); for (const c of B.chars) { const w = A.chars.find(x => x.id === c.id); for (let q = w ? w.don : 0; q < c.don; q++) turn.acts.push('D:' + c.code); } }
    const b = st.battle;
    if (b && (!atk || atk.id !== b.attackerInstanceId)) {
      const src = prev && turn.start ? prev : f, a = pw(f, o, b.attackerInstanceId), d = pw(f, 3 - o, b.targetInstanceId);
      if (a && d) { const bf = JSON.parse(JSON.stringify(src)), u = pw(bf, o, b.attackerInstanceId); if (u) u.x.rested = false;
        atk = { id: b.attackerInstanceId, tid: b.targetInstanceId, by: o, attacker: a.x.code, target: d.x.code, leader: d.x.id === f[3 - o].leader.id, don: a.x.don, before: bf, counters: [], blocked: null, result: null, hand0: f[3 - o].hand.map(c => c.id), life0: f[3 - o].life.length }; turn.acts.push('S:' + (a.x.id === f[o].leader.id ? 'L' : a.x.code) + '>' + (atk.leader ? 'L' : d.x.code)); turn.attacks.push(atk); }
    }
    if (atk) {
      if (b) { const a = pw(f, o, atk.id), d = pw(f, 3 - o, b.targetInstanceId); if (a) atk.power = a.p + a.x.don; if (d) atk.defPower = d.p; if (b.targetInstanceId !== atk.tid) atk.blocked = d && d.x.code; }
      const D = f[3 - o]; for (const id of atk.hand0.slice()) { const c = D.trash.find(x => x.id === id); if (c) { atk.hand0 = atk.hand0.filter(x => x !== id); const k = card(c.code); atk.counters.push({ code: c.code, v: k.cat === 'E' ? k.ev || 0 : k.counter, event: k.cat === 'E' }); } }
      if (!b) { atk.result = D.life.length < atk.life0 ? 'hit' : !atk.leader && !D.chars.some(c => c.id === atk.tid) ? 'ko' : 'stopped'; if (st.result && st.result.kind === 'win' && key(st.result.winner) === o && atk.leader) atk.result = 'hit'; atk = null; }
    }
    if (G.frames) { film(f, o, film.was); film.was = { f, turn }; } prev = f; prevAct = st.activatedThisTurn || [];
  });
  if (G.frames && G.frames.length) { const l = G.frames[G.frames.length - 1]; G.frames.push({ ...l, k: 'over', t: '', c: null, x: null }); }
  if (turn) turn.end = prev; const fin = conv(last); G.leaders = { 1: fin[1].leader.code, 2: fin[2].leader.code }; G.first = last.firstPlayer == null ? null : key(last.firstPlayer);
  if (last.result && last.result.kind === 'win') { G.winner = key(last.result.winner); G.reason = last.result.reason || ''; } G.cut = G.winner == null;
  for (const seat of [0, 1]) { const d = ((j.record || {}).decks || {})[seat]; G.seen[key(seat)] = d && d.deck && d.deck.length ? d.deck.map(x => typeof x === 'string' ? x : x.code).filter(Boolean) : Object.values(last.instances || {}).filter(i => i.owner === seat && i.code && i.code !== 'DON' && i.code !== 'hidden' && i.instanceId !== last.players[seat].leaderInstanceId).map(i => i.code); }
  G.unread = health(G); return G;
}

function parseAny(text, opt) {
  const t = text.trim(); if (t[0] === '{') { const j = JSON.parse(t); if (j.states) return parseOplay(j, opt); throw new Error('This JSON is not an OPlayTCG replay export.'); }
  if (/RZ1\|/.test(t)) return parseSim(text, opt); return null;
}

/* ---------- positions ---------- */
/* ---------- card text: keywords a card only has while something is true, and effects that stand a card back up ----------
   Read from the printed text, so new sets work without new code. A condition that can't be read counts as not met. */
const TAG = "(?:On Play|Activate: Main|When Attacking|End of Your Turn|On K\\.O\\.|On Your Opponent's Attack|Counter|Main|On Block|DON!! x\\d+|Your Turn|Opponent's Turn|Once Per Turn|Trigger)", KW = ['Blocker', 'Rush', 'Double Attack', 'Unblockable', 'Banish'], plainT = t => String(t || '').replace(/\((?:You may|After|This|When|If)[^()]*\)/g, ' ').replace(/[\u2212\u2013]/g, '-').replace(/\s+/g, ' ').trim(), flatN = n => String(n).replace(/[^A-Za-z0-9]/g, '').toLowerCase(), FXC = {};
const uniq = a => [...new Set(a)], inside = (t, a, b) => [...t.matchAll(new RegExp('\\' + a + '([^' + '\\' + b + ']+)\\' + b, 'g'))].map(m => m[1]);
/* does card z on the board fit words such as: yellow {Supernovas} type Character with a cost of 5 or less */
function fits(z, d, s, o, self) {
  const k = card(z.code); if (!k.name) return false; if (/other than this|other Character/i.test(d) && z === self) return false;
  const w = d.replace(/ other than .*$/, ''), out = / other than ((?:(?!this)[^,])*)/.exec(d), col = /\b(red|green|blue|purple|black|yellow)\b/i.exec(w), ty = inside(w, '{', '}'), inc = [...w.matchAll(/type including "([^"]+)"/g)].map(m => m[1]), nam = inside(w, '[', ']').filter(n => !KW.includes(n) && !/^(?:On Play|When Attacking)$/.test(n)), at = inside(w, '<', '>');
  if (out && inside(out[1], '[', ']').some(n => flatN(n) === flatN(k.name))) return false; if (col && !String(k.color).toLowerCase().includes(col[1].toLowerCase())) return false; const T = String(k.types || '').split('/');
  if (ty.length && !(/both the/.test(w) ? ty.every(x => T.includes(x)) : ty.some(x => T.includes(x)))) return false; if (inc.length && !inc.some(x => T.some(y => y.includes(x)))) return false; if (nam.length && !nam.some(n => flatN(n) === flatN(k.name))) return false; if (at.length && !at.some(a => k.attr.split('/').includes(a))) return false;
  let m; if ((m = /(base )?cost of (\d+)(?: to (\d+))?( or (?:less|more))?/.exec(w))) { const v = m[1] ? k.cost : costOf(z, s, o); if (m[3] ? v < +m[2] || v > +m[3] : /less/.test(m[4] || '') ? v > +m[2] : /more/.test(m[4] || '') ? v < +m[2] : v !== +m[2]) return false; }
  if ((m = /(\d{4,5}) (base )?(?:or (more|less) )?power(?: or (more|less))?/.exec(w))) { const v = Math.round((m[2] ? k.power : pow(z)) * 1000), q = m[3] || m[4]; if (q === 'less' ? v > +m[1] : q === 'more' ? v < +m[1] : v !== +m[1]) return false; }
  if (/\brested\b/.test(w) && !z.rested) return false; if (/without an? \[(On Play|When Attacking)\]/.test(w) && String(k.text).includes('[' + /without an? \[([^\]]+)\]/.exec(w)[1] + ']')) return false; return true;
}
let deep = 0; function costOf(z, s, o) { const k = card(z.code); if (!s || deep > 2) return k.cost; deep++; try { return k.cost + statics(z.code).filter(c => c.cost && c.self && holds(c, z, s, o, false)).reduce((a, c) => a + c.cost, 0); } finally { deep--; } }
const num = (v, n, w) => /less/.test(w || '') ? v <= n : /more/.test(w || '') ? v >= n : v === n, donAll = s => s.don.length + (s.leader.don || 0) + s.chars.reduce((a, c) => a + (c.don || 0), 0), donGiven = s => (s.leader.don || 0) + s.chars.reduce((a, c) => a + (c.don || 0), 0);
/* one condition: true, false, or null when the words are new to it */
function cond(q, c, s, o) {
  q = q.trim().replace(/^if /i, ''); let m; const L = card(s.leader.code), LT = String(L.types || '').split('/'), all = [...s.chars, ...s.stage];
  if (/^(?:it|this Character) has (\d+) power or (more|less)/.test(q)) { m = /(\d+) power or (more|less)/.exec(q); return num(Math.round(pow(c) * 1000), +m[1], m[2]); }
  if (/^your Leader is multicolored/.test(q)) return /\//.test(L.color); if ((m = /^your Leader is [\[{]([^\]}]+)[\]}]/.exec(q))) return flatN(m[1]) === flatN(L.name) || LT.includes(m[1]);
  if (/^your Leader(?:'s type includes| has)/.test(q)) { const t = inside(q, '{', '}'), i = /type includes "([^"]+)"/.exec(q), p = /(\d+) power or (more|less)/.exec(q); return (!t.length || t.some(x => LT.includes(x))) && (!i || LT.some(x => x.includes(i[1]))) && (!p || num(Math.round(pow(s.leader) * 1000), +p[1], p[2])) && (t.length || i || p ? true : null); }
  if ((m = /^your opponent's Leader has (\d+) power or (more|less)/.exec(q))) return num(Math.round(pow(o.leader) * 1000), +m[1], m[2]);
  if (/^you have less Life cards than your opponent/.test(q)) return s.life.length < o.life.length; if ((m = /^you have (\d+)(?: or (less|more))? Life cards?/.exec(q))) return num(s.life.length, +m[1], m[2]); if ((m = /^your opponent has (\d+) or (less|more) Life/.exec(q))) return num(o.life.length, +m[1], m[2]);
  if ((m = /^(?:you have )?(?:a total of )?(\d+) or (less|more) given DON!!/.exec(q)) || (m = /^you have a total of (\d+) or (more|less) given DON!!/.exec(q))) return num(donGiven(s), +m[1], m[2]);
  if ((m = /^(you|your opponent) (?:have|has) (\d+)(?: or (less|more))? DON!! cards/.exec(q))) return num(donAll(m[1] === 'you' ? s : o), +m[2], m[3]);
  if ((m = /^the number of DON!! cards on your field is (?:at least (\d+) less than|equal to or less than) the number on your opponent's field/.exec(q))) return m[1] ? donAll(s) <= donAll(o) - m[1] : donAll(s) <= donAll(o);
  if ((m = /^you have (\d+) or (less|more) cards? in your hand/.exec(q))) return num(s.hand.length, +m[1], m[2]); if ((m = /^you have (\d+) or (less|more) (cards?|Events?) in your trash/.exec(q))) return num(/Event/.test(m[3]) ? s.trash.filter(z => card(z.code).cat === 'E').length : s.trash.length, +m[1], m[2]); if ((m = /^your deck has (\d+) cards/.exec(q))) return s.deck === +m[1];
  if ((m = /^(?:you only have|the only Characters on your field are) (.+?) Characters/.exec(q))) return s.chars.every(z => fits(z, m[1], s, o)); if ((m = /^you have no other (.+)/.exec(q))) return !s.chars.some(z => z !== c && fits(z, m[1], s, o));
  if ((m = /^there is a (Character.*)/.exec(q))) return s.chars.some(z => fits(z, m[1], s, o)) || o.chars.some(z => fits(z, m[1], o, s));
  if ((m = /^your opponent has (\d+) or (more|less) Characters/.exec(q))) return num(o.chars.length, +m[1], m[2]); if ((m = /^your opponent has an? (Character.*)/.exec(q))) return o.chars.some(z => fits(z, m[1], o, s));
  if ((m = /^you have (\d+) or more (.*Characters.*)/.exec(q))) return s.chars.filter(z => fits(z, m[2], s, o, c)).length >= +m[1]; if (/^this Character was played on this turn/.test(q)) return null;
  if ((m = /^you have (\d+) or (more|less) rested DON!!/.exec(q))) return num(s.don.filter(d => d.rested).length, +m[1], m[2]); if ((m = /^there are (\d+) or (more|less) cards/.exec(q))) return num(s.trash.length, +m[1], m[2]); if ((m = /^you have (\[[^\]]+\](?: on your field)?)$/.exec(q))) return [s.leader, ...all].some(z => z !== c && fits(z, m[1], s, o));
  if ((m = /^you have an? (.*(?:Character|\]|on your field).*)/.exec(q))) return (/Character/.test(m[1]) ? s.chars : [s.leader, ...all]).some(z => fits(z, m[1], s, o, c)); return null;
}
const conds = (q, c, s, o) => { const r = q.split(/ and (?=(?:you|your|the number|there|it)\b)/).map(x => cond(x, c, s, o)); return r.includes(false) ? false : r.includes(null) ? null : true; };
/* the always-on lines of a card: who gets which keyword or cost, and when. Lines with an end time are one-off effects, which the match log reports */
function statics(code) {
  if (FXC[code]) return FXC[code].st; const t = plainT(card(code).text), st = [], tagsRe = new RegExp('^(?:\\u2022 )?((?:\\[' + TAG + '\\]\\s*/?\\s*)*)');
  for (const raw of t.replace(/([.)]|\[(?:Blocker|Rush|Double Attack|Unblockable|Banish)\])\s+(?=(?:\u2022 )?(?:\[(?:DON|Opp|Your|On|Act|When|End|Once|Main|Counter|Trig)|If |All |This |Your |Then|Up |That |Apply))/g, '$1\n').replace(/: (?=\u2022)/g, ':\n').split('\n')) {
    if (!/\bgains? /.test(raw) || /during this|until|up to \d|^Then/i.test(raw)) continue; const tg = tagsRe.exec(raw), tags = tg[1], b = raw.slice(tg[0].length).trim(); if (/On Play|Activate|When Att|End of|On K|On Your|Counter|\[Main|On Block|Trigger/.test(tags) || /^When /.test(b)) continue;
    const g = b.search(/\bgains? /), kws = KW.filter(k => b.slice(g).includes('[' + k + ']')), cost = +(/gains? .*?\+(\d+) cost(?! for every)/.exec(b) || [])[1] || 0; if (!kws.length && !cost) continue;
    const head = b.slice(0, g), im = /^If (.+?), (?=(?:this|these|that|all|your|up)\b)/i.exec(head), tail = / if (.+?)\.?$/.exec(b.slice(g)), sub = (im ? head.slice(im[0].length) : head).trim();
    st.push({ kws, cost, don: +(/DON!! x(\d+)/.exec(tags) || [])[1] || 0, turn: /Opponent's Turn/.test(tags) ? 'opp' : /Your Turn/.test(tags) ? 'own' : '', if: im ? im[1] : tail && !/and if /.test(b.slice(g)) ? tail[1] : '', self: /this Characters?\b|this Leader|cannot be/i.test(sub) && !/^(?:all )?.*other than this Character *$/i.test(sub), lead: /^your Leader\b/i.test(sub), team: /^(?:all of )?your (?!Leader)(.+?)(?: and this Character| cards?)? *$/i.test(sub) ? sub.replace(/^(?:all of )?your /i, '').replace(/ and this Character.*$/, '') : '' });
  }
  FXC[code] = { st }; return st;
}
const holds = (c, z, s, o, own) => (!c.turn || c.turn === (own ? 'own' : 'opp')) && (z.don || 0) >= c.don && (!c.if || conds(c.if, z, s, o) === true);
/* does this card have the keyword right now? s is its own side, o the other side, own: is it its owner's turn, n: the turn number */
function HAS(z, kw, s, o, own, n) {
  const k = card(z.code); if (kw === 'Blocker' ? k.blocker : kw === 'Rush' ? k.rush : kw === 'Double Attack' ? k.da : kw === 'Unblockable' ? k.ub : false) return true; if ((z.kw || []).some(x => flatN(x) === flatN(kw))) return true; if (z.gr && z.gr[kw] >= (n || 0)) return true; if (!s || !o) return false;
  if (statics(z.code).some(c => c.self && c.kws.includes(kw) && holds(c, z, s, o, own))) return true;
  for (const q of [s.leader, ...s.chars, ...s.stage]) for (const c of statics(q.code)) if (c.kws.includes(kw) && (c.lead && z === s.leader || c.team && z !== s.leader && fits(z, c.team, s, o, q)) && holds(c, q, s, o, own)) return true; return false;
}
const BLOCK = (z, s, o, n) => HAS(z, 'Blocker', s, o, false, n);
/* effects a player can use in the middle of their turn to stand a card back up */
function stands(code) {
  statics(code); const F = FXC[code]; if (F.up) return F.up; const t = plainT(card(code).text), up = [], re = new RegExp('((?:\\[' + TAG + '\\]\\s*/?\\s*)+)((?:(?!\\[' + TAG + '\\]).)*)', 'g');
  for (const m of t.matchAll(re)) {
    const tags = m[1], b = m[2], q = /(?:^|: |, |\. Then, | and |\. |may )set (?!up to \d+ of your (?:DON|purple Stages)|it |them )(.+?) as active(?! at the end)/i.exec(b); if (!q || /End of|On Play|On K|On Your|Counter|\[Main|On Block|Trigger/.test(tags) || !/Activate|When Att|Your Turn|Once|DON!! x/.test(tags)) continue;
    const pre = b.slice(0, q.index) + ', ', c = { act: /Activate/.test(tags), hit: /When Att/.test(tags), don: +(/DON!! x(\d+)/.exec(tags) || [])[1] || 0, rest: 0, back: 0, hand: 0, life: /add 1 card from (?:the top|your Life)/i.test(pre) ? 1 : 0, trash: +(/return (\d+) cards from your trash/.exec(pre) || [])[1] || 0, chars: /(?:rest|return|trash) (\d+) of your (?!DON|active)[^:]*Characters/.test(pre) ? +RegExp.$1 : 0, gone: /trash this Character/.test(pre), battle: /battles? (?:and|your)/i.test(b) && !/K\.O\./.test(b), never: /K\.O\.'d|and K\.O\./.test(b), if: '', to: q[1] };
    const o9 = /[\u2460-\u2468\u2780-\u2788]/.exec(pre); if (o9) { const u = o9[0].charCodeAt(0); c.rest = u < 0x2500 ? u - 0x245f : u - 0x277f; } c.rest = Math.max(c.rest, +(/rest (\d+) of your DON!!/.exec(pre) || [])[1] || 0); c.back = Math.max(+(/DON!! -(\d+)/.exec(pre) || [])[1] || 0, +(/return (\d+) of your (?:active )?DON!!/.exec(pre) || [])[1] || 0); c.hand = +(/trash (\d+) (?:\{[^}]+\} type )?(?:cards?|Events?) from your hand/.exec(pre) || [])[1] || 0;
    const im = /(?:^|: |\. Then, |\. )If ((?:(?!battles).)+?), $/i.exec(pre); if (im) c.if = im[1]; if (!c.never) up.push(c);
  }
  return F.up = up;
}
/* extra swings those effects can still give this turn: [{ by, name, power, da, ub }]. don: how much active DON!! there is */
function restand(s, o, n, don, opt = {}) {
  const out = [], canGo = z => z === s.leader || z.turn !== n || HAS(z, 'Rush', s, o, true, n), lead = 'their Leader';
  for (const q of [s.leader, ...s.chars, ...s.stage]) for (const c of stands(q.code)) {
    if (q.used === n || !c.act && !c.hit && !c.battle || c.battle && !c.act && !opt.battle || c.rest > don || c.back > donAll(s) || c.hand > s.hand.length || c.life > s.life.length || c.trash > s.trash.length || c.chars && s.chars.filter(z => z !== q).length < c.chars || (q.don || 0) + don < c.don) continue; if (c.if && conds(c.if, q, s, o) !== true) continue; if (c.battle && !opt.battle) continue; if (c.gone && s.chars.length < 2) continue;
    const self = /^this/i.test(c.to), L = self ? [q] : [...(/Leader/.test(c.to) ? [s.leader] : []), ...(/Character|cards?\b|\]/.test(c.to) && !/^your [^C]*Leader$/.test(c.to) ? s.chars : [])].filter(z => (z !== q || !c.gone) && fits(z, c.to.replace(/ or Characters?/, ''), s, o, q)), ok = L.filter(z => canGo(z) && !(opt.no && opt.no.has(z)) && !(c.hit && self && q.rested && !opt.fresh) && !out.some(e => e.z === z)); if (!ok.length) continue;
    const z = ok.sort((a, b) => pow(b) - pow(a))[0], k = card(z.code); out.push({ z, by: card(q.code).name, self: z === q, rest: c.rest, name: z === s.leader ? lead : k.name, power: pow(z), da: HAS(z, 'Double Attack', s, o, true, n), ub: HAS(z, 'Unblockable', s, o, true, n) }); don -= c.rest; break;
  }
  return out;
}
/* what is still unseen from one side's deck: counts per counter type, estimated from every card that player showed all game */
function poolFor(G, f, side) {
  const s = f[side], seen = [...s.chars, ...s.trash, ...s.stage].map(x => x.code), unseen = Math.max(s.deck + s.hand.length + s.life.length, 1), all = G.seen[side], n = all.length;
  let one = 0, two = 0, ev = 0, evV = [], evC = [], ex = all.length >= 50; const left = all.slice(); for (const c of seen) { const i = left.indexOf(c); if (i >= 0) left.splice(i, 1); }
  const base = left.length >= 8 ? left : null;
  if (!base) return { unseen, types: [[1, 0, Math.round(unseen * .44)], [2, 0, Math.round(unseen * .22)], [3, 1, Math.round(unseen * .06)]], guess: true };
  for (const c of base) { const k = card(c); if (k.ev && k.cost > 0) { ev++; evV.push(k.ev); evC.push(k.cost); } else if (k.counter === 1 || k.ev === 1) one++; else if (k.counter === 2 || k.ev) two++; }
  const sc = unseen / base.length, med = a => a.slice().sort((x, y) => x - y)[a.length >> 1]; const types = [[1, 0, Math.round(one * sc)], [2, 0, Math.round(two * sc)]]; if (ev) types.push([med(evV), med(evC), Math.round(ev * sc)]);
  let over = types.reduce((a, t) => a + t[2], 0) - unseen; while (over-- > 0) types.sort((a, b) => b[2] - a[2])[0][2]--; types.sort((a, b) => a[1] - b[1] || a[0] - b[0]); return { unseen, types, exact: ex, trig: Math.round(base.filter(c => card(c).trigger).length * sc) };
}
/* which counter type a card in hand counts as (index into types, -1 = no use as a counter) */
const typeOf = (code, types) => { const c = card(code), v = c.ev ? Math.min(c.ev, 2) : c.counter; return c.ev && c.cost > 0 ? types.findIndex(t => t[1] > 0) : v ? types.findIndex(t => t[0] === v && !t[1]) : -1; };
/* why this side may want DON!! left active for the other player's turn: a card on the field that uses it, or a Counter Event in hand */
function reserve(f, side) {
  const s = f[side]; for (const c of [s.leader, ...s.chars, ...s.stage]) { const t = card(c.code).text || '', i = t.search(/\[(On Your Opponent's Attack|Opponent's Turn)\]/); if (i >= 0 && /DON!!/.test(t.slice(i)) && /rest|active|return/i.test(t.slice(i))) return { don: 10, why: c === s.leader ? 'your Leader\u2019s effect' : card(c.code).name }; }
  const ev = s.hand.map(c => card(c.code)).filter(c => c.ev && c.cost > 0); return ev.length ? { don: ev.reduce((a, c) => a + c.cost, 0), why: ev[0].name } : null;
}
/* what kind of deck this is, from every card it showed: how much it draws, how expensive it is, how well it defends */
function profile(G, side) {
  const C = (G.seen[side] || []).filter(Boolean).map(card).filter(c => c.cat !== 'L' && c.name), n = C.length, L = card(G.leaders[side]), draws = t => { let v = 0; for (const m of String(t || '').matchAll(/draw (\d+) cards?/gi)) v = Math.max(v, +m[1]); if (/add up to \d+ [^.]*to your hand|add (?:it|them|that card) to your hand/i.test(t || '')) v = Math.max(v, 1); return v; }; if (n < 15) return null;
  const av = f => C.reduce((a, c) => a + f(c), 0) / n, src = av(c => draws(c.text) > 0 ? 1 : 0), draw = av(c => draws(c.text)), lt = L.text || '', ld = /draw (\d+)/i.exec(lt), lose = /trash (\d+) cards? from your hand/i.exec(lt), lead = ld ? Math.max(.08, .15 * (+ld[1] - (lose ? +lose[1] : 0))) : 0, d = draw + lead;
  return { n, draw: d, sources: Math.round(src * 50), lead: !!ld, cost: av(c => c.cost), high: av(c => c.cost >= 7 ? 1 : 0), counter: av(c => c.ev ? 0 : c.counter) * 1000, blockers: Math.round(av(c => c.blocker ? 1 : 0) * 50) };
}
/* DON!! the defender may rest for +2000 a time while being attacked (Luffy OP13-001) */
const shieldOf = s => s.leader.code === 'OP13-001' && s.leader.don > 0 && s.don.filter(d => !d.rested).length <= 5 ? { v: 2, cost: 1 } : null;
/* cards on the defender's side whose text can change a swing in a way the swing maths does not count */
const tricks = s => [...new Set([s.leader, ...s.chars, ...s.stage].map(c => card(c.code)).filter(c => c.id !== 'OP13-001' && /\[On Your Opponent's Attack\]|when your opponent attacks|when your opponent's (Leader or )?Character attacks/i.test(c.text || '')).map(c => c.name))];
const evOK = (c, s, t) => { const x = card(c).text || '', q = x.slice(Math.max(0, x.indexOf('[Counter]'))), a = /If you have no Characters with a cost of (\d+) or more/.exec(q), b = /If you have (\d+) or more cards in your trash/.exec(q); return !(a && s.chars.some(z => card(z.code).cost >= +a[1]) || b && s.trash.length < +b[1] || t === 'L' && card(c).cat === 'E' && /^\[Counter\] Up to 1 of your Characters or /.test(q) && !q.includes('[' + card(s.leader.code).name + ']')); };
const classify = (hand, types) => { const k = types.map(() => 0); let blank = 0; for (const h of hand) { const c = card(h.code); let i = -1; const v = c.ev ? Math.min(c.ev, 2) : c.counter; if (c.ev && c.cost > 0) i = types.findIndex(t => t[1] > 0); else if (v) i = types.findIndex(t => t[0] === v && !t[1]); if (i < 0) blank++; else k[i]++; } return [...k, blank]; };
const pow = c => card(c.code).power + (c.delta || 0);
/* Characters an effect stops from attacking (or from being rested) this turn. Copies that did attack are clearly not the ones. */
/* cards on the board that answer a swing with their effect: which one, what was trashed for it, how much DON!! was rested, what it was aimed at */
const ANSWERS = c => /\[On Your Opponent's Attack\]/.test(card(c).text || '') && card(c).cat !== 'E';
function answerFx(atk, body, s) {
  const m = /^[^\[]*\[([A-Z0-9]+-\d+)\]: (.+)$/.exec(body); if (!m || !ANSWERS(m[1]) || ![s.leader, ...s.chars, ...s.stage].some(c => c.code === m[1])) return; const b = m[2], L = atk.fx ??= [], last = L[L.length - 1], to = ((b.match(/\[([A-Z0-9]+-\d+)\]/g) || []).pop() || '').slice(1, -1); let q;
  const at = k => { const e = L[L.length - 1]; if (e && e.src === m[1] && !(k && e[k])) return e; const n = { src: m[1] }; L.push(n); return n; };
  if (/^Trash /.test(b) && to) at('trash').trash = to; else if (q = /^Rest (?:(\d+) )?Don/.exec(b)) { const e = last && last.src === m[1] && !last.done ? last : at('don'); e.don = (e.don || 0) + +(q[1] || 1); } else if (q = /^Buff .* (-?\d+)(?: |$)/.exec(b)) { const e = at('done'); e.done = true; if (+q[1] < 0) e.aim = to; } else at();
}
/* what one card's effect did: freeze, K.O., bounce, draw and so on, with the card that caused it */
function effect(G, S, who, n, body) {
  const m = /^[^\[]*\[([A-Z0-9]+-\d+)\]: (.+)$/.exec(body); if (!m) return; const src = m[1], b = m[2], last = (b.match(/\[([A-Z0-9]+-\d+)\]/g) || []).pop(), to = last && last.slice(1, -1), F = G.fx ??= [], put = (k, x) => F.push({ turn: n, by: who, src, k, ...x }); let q;
  if (/^Prevent Effect To/.test(b)) { const i = F.map(f => f.turn === n && f.by !== who && f.to === to && /ko|bounce/.test(f.k)).lastIndexOf(true); if (i >= 0) F.splice(i, 1); return; }
  const has = (o, zs) => zs.some(z => S[o][z].some(c => c.code === to)), side = () => { if ((to === S[who].leader.code) !== (to === S[3 - who].leader.code)) return to === S[who].leader.code ? who : 3 - who; const me = has(who, ['chars']), op = has(3 - who, ['chars']); if (me !== op) return me ? who : 3 - who; const me2 = S[who].trash.slice(-2).some(c => c.code === to), op2 = S[3 - who].trash.slice(-2).some(c => c.code === to); if (me2 !== op2) return me2 ? who : 3 - who; const t = card(src).text || ''; return /K\.O\. \d+ of your/.test(t) && !/K\.O\. up to \d+ of your opponent/.test(t) ? who : 3 - who; };
  if (to && /can't attack|can't be rested/.test(b)) put('freeze', { to, side: 3 - who }); else if (to && /^Destroy /.test(b)) put('ko', { to, side: side() }); else if (to && /^(?:Send|Return) .* to (?:Deck Bottom|Hand|Deck)/.test(b)) put('bounce', { to, side: side() });
  else if (to && /^Deploy(?:ed)? /.test(b)) put('deploy', { to }); else if (q = /^Draw (\d+) Card/.exec(b)) put('draw', { n: +q[1] }); else if (/^Reveal and Draw /.test(b)) put('draw', { n: 1 }); else if (to && /^Trash /.test(b)) put('pay', { to, n: 1 });
  else if (q = /^(?:Buff|Grant) .* (-\d+)(?: |$)/.exec(b)) put('weaken', { to, n: -q[1] / 1000 }); else if (q = /^Activate (\d+) Don/.exec(b)) put('don', { n: +q[1] }); else if (/^Add(?:ed)? .*to top of Life/.test(b)) put('life', { n: 1 }); else if (to && /^Rest /.test(b)) put('rest', { to, side: side() });
}
function lockedSet(G, chars, side, turnN) {
  const out = new Map(), T = G.turns.find(t => t.n === turnN); if (!G.locks || !T) return out;
  if (T.owner !== side) { for (const c of chars) if (c.held === turnN) out.set(c, true); return out; } // marked on the board at the moment it happened
  for (const l of G.locks) { if (l.side !== side || l.turn !== turnN - 1) continue;
    const c = chars.filter(x => x.code === l.code && !x.rested && !out.has(x) && !(x.id && T.attacks.some(a => a.id === x.id))), left = chars.filter(x => x.code === l.code).length - T.attacks.filter(a => a.attacker === l.code).length;
    if (c.length && (left > 0 || c[0].id)) out.set(c[c.length - 1], l.rest); }
  return out;
}
function attackPos(G, f, side, turnN, fresh) {
  const s = f[side], d = f[3 - side], attackers = []; const L = card(s.leader.code);
  if (!s.leader.rested) attackers.push({ name: L.name + ' (Leader)', code: s.leader.code, power: pow(s.leader), da: HAS(s.leader, 'Double Attack', s, d, true, turnN), ub: L.ub || s.leader.ub === turnN || HAS(s.leader, 'Unblockable', s, d, true, turnN), leader: true });
  const no = lockedSet(G, s.chars, side, turnN), stuck = lockedSet(G, d.chars, 3 - side, turnN), count = {}; for (const c of s.chars) { if (no.has(c)) continue; const k = card(c.code), sick = c.turn === turnN && !HAS(c, 'Rush', s, d, true, turnN); if (c.rested || sick) continue; count[k.name] = (count[k.name] || 0) + 1; attackers.push({ name: k.name + (count[k.name] > 1 ? ' #' + count[k.name] : ''), code: c.code, ...(c.id ? { id: c.id } : {}), power: pow(c), da: HAS(c, 'Double Attack', s, d, true, turnN), ub: c.ub === turnN || HAS(c, 'Unblockable', s, d, true, turnN), blocker: BLOCK(c, s, d, turnN + 1) }); }
  const don = s.don.filter(x => !x.rested).length + (s.leader.rested ? 0 : s.leader.don) + s.chars.filter(c => !c.rested && !no.has(c)).reduce((a, c) => a + c.don, 0);
  const bl = d.chars.filter(c => !c.rested && BLOCK(c, d, s, turnN) && !stuck.has(c)), pool = poolFor(G, f, 3 - side);
  const targets = d.chars.map((c, i) => ({ id: i, name: card(c.code).name, code: c.code, power: pow(c), worth: 1 + card(c.code).cost * .25, rested: c.rested })).filter(c => c.rested);
  return { attackers: attackers.sort((a, b) => b.power - a.power).slice(0, 6), don, leader: pow(d.leader), life: d.life.length, blockers: bl.length, blockerPower: bl.length ? Math.max(...bl.map(pow)) : 0, hand: d.hand.length, defDon: d.don.filter(x => !x.rested).length, ...(shieldOf(d) ? { shield: shieldOf(d) } : {}), tricks: tricks(d), again: restand(s, d, turnN, s.don.filter(x => !x.rested).length, { no }).filter(e => !e.self).map(e => ({ by: e.by, name: e.name === 'their Leader' ? 'your Leader' : e.name, power: e.power })), unseen: pool.unseen, types: pool.types, guess: !!pool.guess, trig: pool.trig, targets, trueKnown: d.hand.every(h => h.code) ? classify(d.hand, pool.types) : null };
}
const pct = v => v >= .995 && v < 1 ? '>99%' : v > 0 && v < .005 ? '<1%' : Math.round(v * 100) + '%';

/* ---------- review ---------- */
/* Who could still swing when the main phase ended. T.main is the board before end-of-turn effects, so anything active there is a real
   attacker, even if it swung before and was stood up. Only a source without T.main needs the ones that swung taken out. */
function fresh(attackers, T) { if (T.main) return attackers; const c = {}; T.attacks.forEach(a => { c[a.attacker] = (c[a.attacker] || 0) + 1; }); return attackers.filter(a => !(a.id ? T.attacks.some(x => x.id === a.id) : c[a.code]-- > 0)); }
/* The played swings, checked one at a time: at each swing, the best lethal plan from there against the best plan that starts
   with the swing that was made. So a change of plan after the other side's reply is never held against the player. */
function trace(G, T, me, ms) {
  const steps = []; let exact = true; const t0 = Date.now();
  for (let i = 0; i <= T.attacks.length; i++) {
    if (Date.now() - t0 > ms) { exact = false; break; }
    const x = T.attacks[i], f = x ? x.before : T.done ? T.main || T.end : null; if (!f || (x && x.by !== me)) break;
    const o = attackPos(G, f, me, T.n); if (!x) o.attackers = fresh(o.attackers, T); if (!o.attackers.length || E.hopeless(o, o.attackers)) continue;
    const w = E.solveAttack({ ...o, targets: [], ms: 1500, lethalOnly: true }); exact = exact && w.exact; if (w.floor < .02) continue;
    let mine = 0, why = 'stop', used = null;
    if (x) {
      const s = f[me], ch = x.attacker === s.leader.code ? s.leader : s.chars.find(c => x.id && c.id === x.id) || s.chars.find(c => c.code === x.attacker && !c.rested), at = ch && o.attackers.find(a => a.code === x.attacker && a.power === pow(ch)); if (!at) return null;
      used = { name: at.name, power: at.power + x.don, target: x.leader ? 'Leader' : card(x.target).name };
      if (x.leader) { const z = E.solveAttack({ ...o, targets: [], ms: 1500, lethalOnly: true, first: { base: at.power, da: at.da, ub: at.ub, power: at.power + x.don } }); mine = z.floor; exact = exact && z.exact; why = w.plan[0] && w.plan[0].base === at.power ? 'size' : 'order'; }
      else { const rest = o.attackers.filter(a => a !== at); mine = rest.length ? E.solveAttack({ ...o, attackers: rest, don: Math.max(0, o.don - x.don), targets: [], ms: 1500, lethalOnly: true }).floor : 0; why = 'target'; }
    }
    steps.push({ i, ok: w.exact && exact, from: w.floor, to: Math.min(mine, w.floor), gap: Math.max(0, w.floor - mine), why, plan: w.plan, pos: o, used, exact: w.exact });
  }
  const top = steps.slice().sort((a, b) => b.gap - a.gap)[0]; return { steps, exact, top: top || null };
}

/* opt.budget: milliseconds for the swing maths of the whole game (default 16000) */
function review(G, me, progress, opt = {}) {
  const t0 = Date.now(), budget = opt.budget || 16000, prof = { me: profile(G, me), opp: profile(G, 3 - me) }, out = { me, prof, moments: [], turns: [], leaks: { don: 0, donTurns: 0, short: [], over: 0, overN: 0, attacks: 0, swingTurns: 0, optimal: 0 } }, N = G.turns.length;
  let toGo = G.turns.filter((T, i) => T.owner === me && i >= 2).length;
  G.turns.forEach((T, ti) => {
    if (progress) progress(ti / N); const mine = T.owner === me, first = T.attacks.length ? T.attacks[0].before : T.done ? T.end || null : null, R = { n: T.n, mine, attacks: T.attacks.length, items: [] }; out.turns.push(R);
    const life = T.end || (T.attacks.length ? T.attacks[T.attacks.length - 1].before : T.start); if (life) { R.life = { me: life[me].life.length, opp: life[3 - me].life.length }; R.hand = { me: life[me].hand.length, opp: life[3 - me].hand.length }; }
    const last = ti === N - 1, won = G.winner === me && last; R.done = !!T.done; if (mine) { const c = h => h.map(x => x.code).filter(Boolean); R.acts = T.acts || []; if (T.start) { R.handStart = c(T.start[me].hand); R.donStart = T.start[me].don.filter(x => !x.rested).length; } if (T.done && T.end) { R.handEnd = c(T.end[me].hand); R.boardEnd = T.end[me].chars.length; } } if (won) R.won = true; if (!first) { if (mine && ti >= 2) toGo--; return; }
    if (mine && ti >= 2 && (G.checks || G.lifeRead || G.source === 'OPlayTCG')) {
      const share = Math.max(500, Math.min(2600, (budget - (Date.now() - t0)) / Math.max(1, toGo--) * .8)), o = attackPos(G, first, me, T.n);
      const left = T.done ? (T.main || T.end)[me].don.filter(x => !x.rested).length : 0, keep = T.done ? reserve(T.end, me) : null; if (left) { out.leaks.don += left; out.leaks.donTurns++; } R.donLeft = left; R.keep = keep; R.took = first[3 - me].life.length - (life || first)[3 - me].life.length; R.forced = T.attacks.reduce((a, x) => a + x.counters.length, 0);
      for (const x of T.attacks) { out.leaks.attacks++; const a = [x.before[me].leader, ...x.before[me].chars].find(z => z.code === x.attacker), said = a ? pow(a) + x.don : x.power, tg = x.leader ? x.before[3 - me].leader : x.before[3 - me].chars.find(z => z.code === x.target); if (x.power != null && tg && !x.blocked && x.power < pow(tg) && said < pow(tg)) out.leaks.short.push({ turn: T.n, name: card(x.attacker).name, code: x.attacker, power: said, target: x.leader ? 'Leader' : card(x.target).name, need: pow(tg), trick: /\[When Attacking\]/.test(card(x.attacker).text) }); }
      if (!o.attackers.length) return;
      // DON!! for the value ranking: what went on swings, plus what was left over unless it had a job on the other player's turn
      const spent = T.attacks.reduce((a, x) => a + x.don, 0), vd = Math.min(o.don, spent + (keep ? Math.max(0, left - keep.don) : left)), swung = T.attacks.map(x => x.attacker), left2 = swung.slice();
      const usable = o.attackers.filter(a => { const i = left2.indexOf(a.code); if (i >= 0) { left2.splice(i, 1); return true; } return !a.blocker; }).map(a => a.name);
      let a, sc = null; try { a = E.solveAttack({ ...o, valueDon: vd, valueAttackers: usable, ms: share }); } catch (e) { R.items.push({ kind: 'note', text: e.message }); return; }
      // the line that was really played, using the powers the game showed
      let odd = false; const plan = T.attacks.filter(x => x.power != null || x.leader).map(x => { const c = card(x.attacker), t = first[3 - me].chars.find(z => z.code === x.target), src = [x.before[me].leader, ...x.before[me].chars].find(z => z.code === x.attacker), said = src ? pow(src) + x.don : c.power + x.don, p = x.power != null ? x.power : said; if (p !== said) odd = true; return { power: p, don: x.don, da: src ? HAS(src, 'Double Attack', x.before[me], x.before[3 - me], true, T.n) : c.da, ub: c.ub || !!src && (src.ub === T.n || HAS(src, 'Unblockable', x.before[me], x.before[3 - me], true, T.n)), name: c.name, lead: c.cat === 'L', target: x.leader ? 'Leader' : card(x.target).name, ...(x.leader ? {} : { tp: t ? pow(t) : card(x.target).power, worth: 1 + card(x.target).cost * .25 }) }; });
      try { sc = E.scoreLine(o, plan); } catch (e) { sc = null; }
      const boosted = odd || plan.length > o.attackers.length || T.attacks.some(x => { const w = o.attackers.find(z => z.code === x.attacker); return !w || (x.power != null && x.power > w.power + o.don); });
      // an extra Character that swings ends up rested, so it can be attacked: take that off the value
      const played = plan.map(p => p.name), extra = l => { const h = played.slice(); return l.plan.filter(p => { const n = p.name.replace(/ #\d$/, ''), i = h.indexOf(n); if (/\(Leader\)$/.test(p.name)) return false; if (i >= 0) { h.splice(i, 1); return false; } return true; }).length; };
      a.lines.forEach(l => { l.exposed = extra(l); l.net = l.value - .6 * l.exposed; }); const top = a.lines.slice().sort((x, y) => y.net - x.net)[0];
      const m = { turn: T.n, type: 'attack', pos: o, best: a, played: plan, score: sc, boosted, gapW: sc ? a.floor - sc.win : 0, gapV: sc && top ? Math.max(0, top.net - sc.value) : 0, top, valueDon: vd, wonHere: won, open: !T.done && !won };
      if (T.done && T.end && !won) try { const q = attackPos(G, T.main || T.end, me, T.n), ready = fresh(q.attackers, T).filter(x => !x.blocker), free = keep ? Math.max(0, left - keep.don) : left; if (ready.length) { const z = E.solveAttack({ ...q, attackers: ready, don: free, valueDon: free, ms: 400 }); const t = z.lines.map(l => ({ ...l, net: l.value - .6 * l.plan.filter(p => !/\(Leader\)$/.test(p.name)).length })).sort((x, y) => y.net - x.net)[0]; if (t && t.net >= 1.5) m.home = { net: t.net, plan: t.plan, pos: { ...q, attackers: ready, don: free } }; } } catch (e) { }
      { const L0 = pow(first[3 - me].leader); let up = L0, at = 0; T.attacks.forEach((x, i) => { const v = Math.max(pow(x.before[3 - me].leader), x.leader && x.defPower != null ? x.defPower - x.counters.reduce((a, z) => a + z.v, 0) : 0); if (i && v > up && pow(x.before[3 - me].leader) > L0) { up = v; at = i; } }); const z = T.done && (T.main || T.end); if (z && pow(z[3 - me].leader) > up) { up = pow(z[3 - me].leader); at = T.attacks.length; } if (up > L0) m.raised = { from: L0, to: up, at }; }
      m.flat = !!top && top.net < .25 && m.gapV < .25 && a.floor < .05;
      if (!m.open && a.floor >= .05 && m.gapW >= .04) { try { const z = trace(G, T, me, 5000); if (z) { m.trace = z; m.gapW = z.top ? z.top.gap : 0; } } catch (e) { } }
      if (m.gapW >= .04 && o.trueKnown) try { const q = m.trace && m.trace.top ? m.trace.top.pos : o, k = { ...q, known: q.trueKnown }; if (q.trueKnown) m.truth = { played: m.trace ? null : E.scoreLine(k, plan).win, best: E.solveAttack({ ...k, targets: [], lethalOnly: true, ms: 700 }).floor }; } catch (e) { }
      // all-in check: what if no DON!! had been spent on cards this turn?
      if (T.start && !won && !m.open) { const p = attackPos(G, T.start, me, T.n); if (p.don > o.don && !E.hopeless(p, p.attackers)) try { const z = E.solveAttack({ ...p, targets: [], lethalOnly: true, ms: 1500 }); if (z.floor > a.floor + .1 && z.floor >= .25) m.allin = { win: z.floor, plan: z.plan, don: p.don, pos: p, exact: z.exact, was: Math.max(a.floor, sc ? sc.win : 0) }; } catch (e) { } }
      out.leaks.swingTurns++; if (m.wonHere) m.grade = 'win'; else if (m.open) m.grade = 'open'; else if (m.gapW >= .08) m.grade = 'lethal'; else if (m.allin) m.grade = 'allin'; else if (boosted) m.grade = 'effects'; else if (m.gapV >= 1 && !m.trace) m.grade = 'better'; else m.grade = 'good'; if (m.grade === 'good' || m.grade === 'win') out.leaks.optimal++;
      m.weight = m.grade === 'lethal' ? 10 + m.gapW * 10 : m.grade === 'allin' ? 6 + m.allin.win * 5 : m.grade === 'better' ? m.gapV : 0; R.items.push(m); out.moments.push(m);
    }
    if (!mine && ti >= 2) T.attacks.forEach((x, xi) => {
      const f = x.before, s = f[me], c = card(x.attacker), src = [f[T.owner].leader, ...f[T.owner].chars].find(z => z.code === x.attacker), power = x.power != null ? x.power : src && last && G.winner && G.winner !== me ? pow(src) + x.don : null; if (power == null) return;
      const used = x.counters.reduce((a, z) => a + z.v, 0), tc = s.chars.find(z => z.code === x.target), tgt0 = x.leader ? pow(s.leader) : tc ? pow(tc) : card(x.target).power, tgt = x.defPower != null && !x.blocked ? Math.min(tgt0, x.defPower - used) : tgt0, need = power - tgt + 1;
      if (need <= 0) return; const pool = poolFor(G, f, me), usable = s.hand.map(z => evOK(z.code, s, x.leader ? 'L' : 'C') ? z : { ...z, code: '' }), known = classify(usable, pool.types), bl = s.chars.filter(z => !z.rested && BLOCK(z, s, f[T.owner], T.n) && z.code !== x.target && !(x.held || []).includes(z.code));
      const nogo = lockedSet(G, f[T.owner].chars, T.owner, T.n), later = f[T.owner].chars.filter(z => !z.rested && !nogo.has(z) && (z.id == null || z.id !== x.id) && (z.id != null || z.code !== x.attacker) && (z.turn !== T.n || HAS(z, 'Rush', f[T.owner], s, true, T.n))).map(z => ({ name: card(z.code).name, power: pow(z), da: HAS(z, 'Double Attack', f[T.owner], s, true, T.n), ub: z.ub === T.n || HAS(z, 'Unblockable', f[T.owner], s, true, T.n) })); if (!f[T.owner].leader.rested && x.attacker !== f[T.owner].leader.code) later.push({ name: 'their Leader', power: pow(f[T.owner].leader) });
      let d = Math.max(0, f[T.owner].don.filter(z => !z.rested).length); // swings that an effect on their side can still add
      const again = restand(f[T.owner], s, T.n, d, { no: nogo, battle: !x.leader && x.attacker }).filter(e => !e.self || e.z.id != null && e.z.id === x.id || e.z.code === x.attacker || !e.z.rested); if (x.again && src && !again.some(e => e.z === src)) again.push({ by: c.name, self: true, name: c.name, power: pow(src), da: HAS(src, 'Double Attack', f[T.owner], s, true, T.n), ub: false, rest: 0 });
      for (const e of again) { later.push({ name: e.name, power: e.power, da: e.da, ub: e.ub, again: e.by }); d = Math.max(0, d - e.rest); } later.sort((a, b) => a.power - b.power); const bare = later.map(z => ({ ...z })), aim = pow(s.leader); for (const z of later.slice().reverse()) { const q = Math.max(0, aim - z.power); if (q && q <= d) { z.power += q; d -= q; } } const up = later.filter(z => z.power >= aim); for (let i = 0; d > 0 && up.length; i++, d--) up[i % up.length].power++;
      const cur = { power, da: src ? HAS(src, 'Double Attack', f[T.owner], s, true, T.n) : c.da, ub: c.ub || !!src && (src.ub === T.n || HAS(src, 'Unblockable', f[T.owner], s, true, T.n)), ...(x.leader ? {} : { tp: tgt, worth: 1 + card(x.target).cost * .25 }) };
      const o = { leader: x.leader ? tgt : pow(s.leader), life: s.life.length, blockers: bl.length, blockerPower: bl.length ? Math.max(...bl.map(pow)) : 0, known, unseen: pool.unseen - s.hand.length, types: pool.types.map((t, i) => [t[0], t[1], Math.max(0, t[2] - known[i])]), defDon: s.don.filter(z => !z.rested).length, ...(shieldOf(s) && (x.leader || /Straw Hat Crew/.test(card(x.target).types || '')) ? { shield: shieldOf(s) } : {}), tricks: tricks(s) };
      let opt, flat = null; try { opt = E.solveDefense(o, [cur, ...later.filter(z => z.power >= o.leader).slice(0, 5)]); flat = E.solveDefense(o, [cur, ...bare.filter(z => z.power >= o.leader).slice(0, 5)]); } catch (e) { if (!opt) return; }
      // with the swings that really came after this one (hindsight, used only as labelled extra evidence)
      let hind = null; const real = T.attacks.slice(xi + 1).filter(z => z.leader && z.power != null).map(z => ({ power: z.power, da: card(z.attacker).da, ub: card(z.attacker).ub })); try { hind = E.solveDefense(o, [cur, ...real]); } catch (e) { }
      /* every answer judged on the whole position it leaves: both Leaders, both boards, both hands, Life and DON!! */
      const V = typeof module !== 'undefined' && module.exports ? require('./value.js') : root.Value; if (V && V.ready() && G.leaders[1] && G.leaders[2]) {
        const P0 = V.fromLog(f, G.leaders, me, T.n + 1, V.burns(G, T.n)), gone = new Set(), many = later.filter(z => z.power >= o.leader).length, cheap = (t, n) => usable.map((z, i) => [s.hand[i].code, typeOf(z.code, pool.types)]).filter(z => z[0] && z[1] === t).sort((a, b) => V.weigh('h', a[0], G.leaders[me], T.n) - V.weigh('h', b[0], G.leaders[me], T.n)).slice(0, n).map(z => z[0]);
        const score = z => {
          const q = structuredClone(P0), H = q.me; z.cards = [];
          if (z.k === 'counter') { z.use.forEach((n, t) => { z.cards.push(...cheap(t, n)); }); for (const c of z.cards) { const i = H.hand.indexOf(c); if (i >= 0) H.hand.splice(i, 1); } }
          else if (z.k === 'block') { const b = bl.slice().sort((a, b) => pow(b) - pow(a))[0], i = H.board.findIndex(c => c[0] === b.code); if (i >= 0) { if (power >= pow(b)) H.board.splice(i, 1); else H.board[i][1] = true; } }
          else if (x.leader) for (let i = 0; i < (cur.da ? 2 : 1); i++) { if (H.life) { H.life--; H.hand.push(null); } } else { const i = H.board.findIndex(c => c[0] === x.target); if (i >= 0) H.board.splice(i, 1); }
          // the swings still to come: about half are taken, half cost a card
          let w = 0, tot = 0; const N = Math.min(4, many); for (let j = 0; j <= N; j++) { const c = [1, N, N * (N - 1) / 2, N * (N - 1) * (N - 2) / 6, 1][j] || 1, u = structuredClone(q), hits = Math.min(j, u.me.life), d = hits - (N - hits); u.me.life -= hits; if (d > 0) for (let e = 0; e < d; e++) u.me.hand.push(null); else u.me.hand.splice(Math.max(0, u.me.hand.length + d)); w += c * V.fair(u); tot += c; } z.win = z.survive * w / tot;
        };
        for (const L of [opt, flat]) { if (L) { L.forEach(score); L.sort((a, b) => b.win - a.win); } }
      }
      // stopped with nothing spent, or with more defence than the counters explain: a card effect did the work
      const helped = (x.result === 'stopped' && !x.blocked && used < need) || !!(x.blocked && !card(x.blocked).blocker && !s.chars.some(z => z.code === x.blocked && BLOCK(z, s, f[T.owner], T.n))), shieldOK = !!o.shield, did = x.counters.length ? 'counter' : x.blocked ? 'block' : helped ? 'effect' : 'take';
      const pick = L => did === 'counter' ? L.filter(z => z.k === 'counter').map(z => ({ z, v: z.use.reduce((a, u, i) => a + u * pool.types[i][0], 0), n: z.use.reduce((a, u) => a + u, 0) })).sort((a, b) => Math.abs(a.v - used) + Math.abs(a.n - x.counters.length) - Math.abs(b.v - used) - Math.abs(b.n - x.counters.length))[0]?.z : L.find(z => z.k === did), mineOpt = pick(opt) || (helped && shieldOK ? opt.find(z => z.k === 'counter' && z.use.every(u => !u)) : undefined);
      const best = opt[0]; if (!best) return; const over = did === 'counter' && !x.blocked && x.result === 'stopped' && x.defPower != null ? Math.max(0, x.defPower - power - 1) : 0; if (over && used > need) { out.leaks.over += Math.min(over, used - need); out.leaks.overN++; }
      // the recommended answer is held to the same test in each view: their DON!! on the swings, no DON!! on them, and what really came
      const same = L => L && L.find(z => z.k === best.k && String(z.use) === String(best.use)), diff = (L, f) => { if (!L) return null; const a = same(L), b = pick(L) || (helped && shieldOK ? L.find(z => z.k === 'counter' && z.use.every(u => !u)) : null); return a && b ? f(a, b) : null; }, dS = (a, b) => b.survive - a.survive, dC = (a, b) => a.win != null && b.win != null ? (a.win - b.win) * 60 : a.cost == null ? -9 : b.cost == null ? 9 : b.cost - a.cost;
      const s1 = mineOpt ? best.survive - mineOpt.survive : 0, s2 = diff(flat, (a, b) => a.survive - b.survive), gapS = s2 == null ? s1 : (s1 + Math.max(0, s2)) / 2, c1 = mineOpt && best.win != null ? (best.win - mineOpt.win) * 60 : mineOpt && best.cost != null && mineOpt.cost != null ? mineOpt.cost - best.cost : 0, c2 = diff(flat, dC), gapC = Math.max(0, c2 == null ? c1 : Math.min(c1, c2)), spareCard = x.counters.filter(z => z.v > 0 && z.v <= over && !x.blocked).sort((a, b) => b.v - a.v)[0];
      const hm = hind && pick(hind), hindC = best.win != null ? null : diff(hind, dC), hindS = diff(hind, (a, b) => a.survive - b.survive), hindBest = same(hind);
      const m = { turn: T.n, type: 'defense', swing: { name: c.name, power, target: x.leader ? 'your Leader' : card(x.target).name, need, char: !x.leader, tcost: x.leader ? 0 : card(x.target).cost }, at: xi, final: last && G.winner && G.winner !== me, pos: o, later, options: opt, hind, hindMine: hm, hindBest, hindC, hindS, did, mineOpt, used, over, counters: x.counters.map(z => card(z.code).name), counterCards: x.counters, hand: s.hand.map(z => z.code), handType: usable.map(z => typeOf(z.code, pool.types)), blk: x.blocked || null, blkLost: !!x.blocked && x.result === 'ko', blockers: bl.map(z => card(z.code).name), result: x.result || (last && G.winner && G.winner !== me ? 'hit' : null), gapS, gapC, spare: !!spareCard, spareCard: spareCard && card(spareCard.code).name, helped };
      m.shield = shieldOK && helped; m.grade = !m.shield && (did === 'effect' || (helped && !m.spare)) ? 'good' : best.survive < .02 ? 'lost' : gapS >= .1 && !(best.win != null && mineOpt && best.win - mineOpt.win < .02) ? 'risky' : m.spare ? 'spare' : gapC >= 1.8 && !(hindC != null && hindC < 1.3) ? 'cheaper' : 'good'; m.weight = m.grade === 'lost' ? 0 : m.grade === 'risky' ? 8 + gapS * 10 : m.grade === 'spare' ? 3 : m.grade === 'cheaper' ? gapC : 0; R.items.push(m); out.moments.push(m);
    });
  });
  out.key = out.moments.filter(m => m.weight > 0).sort((a, b) => b.weight - a.weight).slice(0, 3); out.ms = Date.now() - t0; return out;
}
const api = { ANSWERS, effect, loadCards, card, DB, parseSim, parseOplay, parseAny, attackPos, lockedSet, poolFor, reserve, profile, typeOf, BLOCK, HAS, statics, stands, restand, conds, trace, health, review, pct, pow };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Games = api;
})(typeof self !== 'undefined' ? self : this);
