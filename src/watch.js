/* The match replay: the whole table, one play at a time. It draws the pictures that Games.parseAny(text, { frames: true }) records.
   H is the app: esc, art (a card picture), card (card facts), peek (open a card), pile (list a trash), coach (the coach panel for a turn). */
self.MatchReplay = H => {
  'use strict';
  const SPEED = [.5, 1, 2, 4], WAIT = { draw: 650, don: 600, end: 800, give: 900, attack: 1200, clash: 1300, hit: 1600, fail: 1500, ko: 1600, trigger: 1300, counter: 1100, block: 1100, play: 1150, open: 1400, over: 0 };
  let G = null, F = [], T = [], me = 1, at = 0, el = null, timer = 0, playing = false, shown = null, W = { speed: 1, open: true, stop: true, tab: 'coach' }, label = '';
  try { W = { ...W, ...JSON.parse(localStorage.getItem('sc2:watch')) }; } catch (e) { }
  const keep = () => { try { localStorage.setItem('sc2:watch', JSON.stringify(W)); } catch (e) { } }, $ = s => el.querySelector(s), esc = H.esc, els = new Map(), quiet = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
  const k = v => Math.round(v * 1000), nameOf = o => o === me ? 'You' : 'They';

  function open(game, side, o = {}) {
    stop(); G = game; F = game.frames || []; me = side || 1; label = o.label || ''; at = 0; shown = null; els.clear(); el = null;
    T = []; F.forEach((f, i) => { const l = T[T.length - 1]; if (!l || l.n !== f.n && f.k !== 'over') T.push({ n: f.n, o: f.o || f.who, from: i, to: i }); else l.to = i; }); if (o.turn != null) at = Math.max(0, (T.find(t => t.n === o.turn) || T[0] || { from: 0 }).from);
  }
  const turnAt = i => T.find(t => i >= t.from && i <= t.to) || T[0];
  function mount(box) {
    if (el === box && $('.wb')) return draw(false); el = box; els.clear(); shown = null;
    const half = q => `<div class="ws" data-q="${q}"><div class="wz whand" data-z="hand"></div><div class="wmid"><div class="wlife"><div class="wz wlz" data-z="life"></div><span class="wl"></span></div><div class="wz" data-z="leader"></div><div class="wrt"><div class="wz" data-z="stage"></div><div class="wdon"><span class="wpips"></span><span class="wl"></span></div><div class="wdeck"><i></i><span class="wl"></span></div><div class="wtr"><div class="wz" data-z="trash"></div><button class="wl link" data-w="trash"></button></div></div></div><div class="wz wchars" data-z="chars"></div></div>`;
    el.innerHTML = `<div class="wh"><div><h1>Match replay</h1><p class="dim wsub"></p></div><div class="row"><button data-a="watchlist"><span class="wom">Other </span>matches</button><label class="wck"><input type="checkbox" data-w="open"> Show hidden cards</label><button data-w="flip">Switch<span class="wsw"> sides</span></button></div></div>
    <div class="wt" role="group" aria-label="Turns"></div>
    <div class="wg"><div class="wb"><svg class="wx" aria-hidden="true"><defs><marker id="wa" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z"/></marker></defs><path class="wp" marker-end="url(#wa)"/></svg>${half(2)}<div class="wc0" aria-live="polite"></div>${half(1)}</div>
    <aside class="pn wside"><div class="wtabs seg" role="group" aria-label="Side panel"><button data-w="tab" data-v="coach">Coach</button><button data-w="tab" data-v="log">Every play</button></div><label class="wck wst"><input type="checkbox" data-w="stop"> Stop after each turn so I can read</label><div class="wcoach"></div><ol class="wlog"></ol></aside></div>
    <div class="wctl pn"><input type="range" min="0" step="1" aria-label="Place in the match" data-w="seek"><div class="row wbt"><span class="row"><button class="icon ghost" data-w="t-" aria-label="Previous turn" title="Previous turn (Page up)">${H.ic('first')}</button><button class="icon ghost" data-w="-" aria-label="One play back" title="One play back (Left arrow)">${H.ic('left')}</button><button class="go wplay" data-w="play"></button><button class="icon ghost" data-w="+" aria-label="One play forward" title="One play forward (Right arrow)">${H.ic('right')}</button><button class="icon ghost" data-w="t+" aria-label="Next turn" title="Next turn (Page down)">${H.ic('last')}</button></span><span class="wpick"><select data-w="pick" aria-label="Go to a turn"></select><span class="dim sm wpos"></span></span><div class="seg" role="group" aria-label="Speed">${SPEED.map(s => `<button data-w="speed" data-v="${s}">${s === .5 ? '½' : s}×</button>`).join('')}</div><button class="wsp" data-w="cycle" aria-label="Speed"></button></div></div>`;
    $('[data-w=open]').checked = W.open; $('[data-w=stop]').checked = W.stop; $('[data-w=seek]').max = F.length - 1; $('.wsub').textContent = label;
    el.onclick = e => { const b = e.target.closest('[data-w]'); if (b && !/^(?:seek|open|stop|pick)$/.test(b.dataset.w)) return act(b.dataset.w, b.dataset.v); const c = e.target.closest('.wk'); if (c && !c.classList.contains('back')) H.peek(c.dataset.c); };
    el.oninput = e => { const w = e.target.dataset.w; if (w === 'seek') { stop(); go(+e.target.value, false); } if (w === 'open') { W.open = e.target.checked; keep(); draw(false); } if (w === 'stop') { W.stop = e.target.checked; keep(); bar(); } if (w === 'pick') { stop(); go(+e.target.value, false); } if (w !== 'seek') e.target.blur(); };
    turns(); log(); draw(false);
  }
  function act(w, v) {
    if (w === 'play') return playing ? stop() : play(); if (w === 'speed') { W.speed = +v; keep(); if (playing) { clearTimeout(timer); next(); } return bar(); }
    if (w === 'cycle') return act('speed', SPEED[(SPEED.indexOf(W.speed) + 1) % SPEED.length]); if (w === 'flip') { me = 3 - me; els.clear(); shown = null; el.querySelectorAll('.wz').forEach(z => z.replaceChildren()); turns(); log(); H.side?.(me); return draw(false); }
    if (w === 'trash') return H.pile(v === '1' ? 'Your trash' : 'Their trash', F[at].s[v === '1' ? me : 3 - me].trash.map(c => c.code).reverse()); if (w === 'review') return H.review(+v); if (w === 'tab') { W.tab = v; keep(); return bar(); }
    stop(); if (w === '-') return go(at - 1); if (w === '+') return go(at + 1); const i = T.indexOf(turnAt(at)); if (w === 't-') return go(at > T[i].from ? T[i].from : (T[i - 1] || T[0]).from); if (w === 't+') return go((T[i + 1] || { from: F.length - 1 }).from); if (w === 'at') { go(+v); if (!quiet()) $('.wb').animate([{ opacity: .25 }, { opacity: 1 }], { duration: 320 }); const b = $('.wb'); if (b.getBoundingClientRect().bottom < 200) b.scrollIntoView({ block: 'start' }); return; }
  }
  const go = (i, move = true) => { i = Math.max(0, Math.min(F.length - 1, i)); if (i === at) return; const near = Math.abs(i - at) === 1; at = i; draw(move && near); };
  function next() { timer = setTimeout(() => { if (!el || !el.isConnected || el.hidden) return stop(); if (at >= F.length - 1) return stop(); go(at + 1); if (at >= F.length - 1 || W.stop && atEnd()) return stop(); next(); }, (WAIT[F[at].k] ?? 1100) / W.speed); }
  const atEnd = () => { const t = turnAt(at); return !!t && t.n > 0 && at === t.to; }, after = () => T[T.indexOf(turnAt(at)) + 1];
  function play() { if (at >= F.length - 1) { at = 0; draw(false); } playing = true; if (W.stop && atEnd()) go(at + 1); bar(); next(); }
  function stop() { clearTimeout(timer); if (!playing) return; playing = false; if (el) bar(); }

  /* ---------- cards: one element per card for the whole match, so it can travel from the hand to the board ---------- */
  function cardEl(key) { let e = els.get(key); if (!e) { e = document.createElement('button'); e.className = 'wk'; e.innerHTML = '<span class="wi"></span><span class="wn"></span><em class="wc"></em><b class="wp"></b><i class="wd"></i>'; els.set(key, e); } return e; }
  function dress(e, x, o) {
    if (e.dataset.c !== (x.code || '') || !e.firstChild.firstChild) { e.dataset.c = x.code || ''; e.firstChild.innerHTML = H.art(x.code || ''); e.children[1].textContent = x.code ? H.name(x.code) : ''; }
    const c = H.card(x.code), back = !!o.back || !x.code, d = o.don || 0; e.classList.toggle('back', back); e.classList.toggle('rest', !!o.rest); e.classList.toggle('new', !!o.lit); e.disabled = back; e.dataset.k = o.k || '';
    e.children[2].textContent = !back && o.k !== 'leader' && c.cost != null ? c.cost : ''; const p = o.p; e.children[3].textContent = !back && p != null ? k(p) : !back && c.counter && o.k === 'hand' ? '+' + k(c.counter) : ''; e.children[3].className = 'wp' + (p == null ? ' ct' : p > c.power ? ' up' : p < c.power ? ' down' : ''); e.children[4].textContent = d ? '+' + d : ''; e.children[4].title = d ? `${d} DON!! attached` : '';
    e.setAttribute('aria-label', back ? 'Face-down card' : `${H.name(x.code)}${p != null ? `, ${k(p)} power` : ''}${o.rest ? ', rested' : ''}${d ? `, ${d} DON!!` : ''}`);
  }
  const mid = r => [r.left + r.width / 2, r.top + r.height / 2];
  function draw(move) {
    if (!el || !F.length) return; const f = F[at], S = f.s, was = new Map(), slow = move && !quiet() ? Math.min(420, 460 / (playing ? W.speed : 1)) : 0;
    if (slow) for (const [key, e] of els) if (e.isConnected) was.set(key, mid(e.getBoundingClientRect()));
    const now = new Set();
    for (const q of [1, 2]) {
      const o = q === 1 ? me : 3 - me, s = S[o], box = $(`.ws[data-q="${q}"]`), mine = f.o === o, put = (z, L, opt) => { const n = {}, E = L.map((x, i) => { let key = o + ':' + (x.id || z + (n[x.code] = (n[x.code] || 0) + 1) + x.code); while (now.has(key)) key += '_'; now.add(key); const e = cardEl(key); dress(e, x, { k: z, ...opt(x, i) }); return e; }), b = box.querySelector(`[data-z="${z}"]`); if (E.length !== b.children.length || E.some((e, i) => b.children[i] !== e)) b.replaceChildren(...E); b.style.setProperty('--n', E.length); };
      const lit = x => f.who === o && f.c && x.code === f.c, pw = x => H.card(x.code).power + (x.delta || 0) + (mine ? x.don || 0 : 0);
      put('leader', [{ ...s.leader, id: 'L' }], x => ({ rest: x.rested, don: x.don, p: pw(x), lit: lit(x) })); put('chars', s.chars, x => ({ rest: x.rested, don: x.don, p: pw(x), lit: lit(x) })); put('stage', s.stage.slice(-1), x => ({ rest: x.rested, lit: lit(x) }));
      const fresh = f.k === 'draw' ? s.hand.filter(lit).pop() : null; put('hand', s.hand, x => ({ back: q === 2 && !W.open, lit: x === fresh })); put('life', s.life.slice().reverse(), () => ({ back: !W.open })); put('trash', s.trash.slice(-1), x => ({ lit: lit(x) && !/^(?:draw|play|give|attack|hit|fail)$/.test(f.k) }));
      const L = box.querySelectorAll('.wl'), up = s.don.filter(d => !d.rested).length, t = (e, v) => { if (e.textContent !== v) e.textContent = v; }; t(L[0], `Life ${s.life.length}`); t(L[1], s.don.length ? `${up} of ${s.don.length} DON!!` : 'No DON!!'); t(L[2], `Deck ${s.deck}`); t(L[3], `Trash ${s.trash.length}`); L[3].dataset.v = q; L[3].disabled = !s.trash.length;
      const pips = s.don.map(d => d.rested ? 0 : 1).sort((a, b) => b - a).join(''), P = box.querySelector('.wpips'); if (P.dataset.v !== pips) { P.dataset.v = pips; P.innerHTML = [...pips].map(x => `<i class="${x === '1' ? '' : 'r'}"></i>`).join(''); } box.classList.toggle('on', mine && f.k !== 'over');
    }
    if (slow) for (const key of now) { const e = els.get(key), r = e.getBoundingClientRect(), [x, y] = mid(r), a = was.get(key) || (e.dataset.k === 'hand' || e.dataset.k === 'life' ? mid(e.closest('.ws').querySelector('.wdeck').getBoundingClientRect()) : null); if (a && (Math.abs(a[0] - x) > 2 || Math.abs(a[1] - y) > 2)) e.animate([{ translate: `${a[0] - x}px ${a[1] - y}px`, zIndex: 5 }, { translate: '0 0', zIndex: 5 }], { duration: slow, easing: 'cubic-bezier(.2,.8,.2,1)' }); else if (!a) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: slow }); }
    for (const [key, e] of els) if (!now.has(key) && !e.isConnected) els.delete(key);
    words(f); shown = at; bar(); arrow(); if (slow) { clearTimeout(arrow.t); arrow.t = setTimeout(arrow, slow + 30); }
  }
  function words(f) {
    const b = $('.wc0'), over = f.k === 'over', won = G.winner === me, x = f.x, t = over ? (G.winner ? (won ? 'You win' : 'They win') + (/concede/i.test(G.reason || '') ? ' by concession' : '') : 'The file ends here') : f.t; b.dataset.k = f.k; b.dataset.who = f.who === me ? 'me' : 'op';
    const T0 = turnAt(at), first = T0 && T0.n > 0 && at === T0.from; b.dataset.first = first ? 1 : ''; b.innerHTML = `${first ? `<strong>Turn ${T0.n}, ${T0.o === me ? 'yours' : 'theirs'}</strong>` : ''}${over || f.k === 'open' ? '' : `<b>${nameOf(f.who)}</b>`}<span>${esc(t)}</span>${x && x.p == null && x.add ? `<em>+${k(x.add)} so far</em>` : ''}`;
  }
  /* the swing on the table right now */
  function arrow() {
    if (!el || !el.isConnected) return; const p = $('.wp[marker-end]'), f = F[at], x = f && f.x, B = $('.wb'), hit = []; el.querySelectorAll('.wk.at,.wk.df').forEach(e => e.classList.remove('at', 'df')); if (!x) { p.setAttribute('d', ''); return; }
    const find = (o, id) => { const s = $(`.ws[data-q="${o === me ? 1 : 2}"]`); if (id === 'L') return s.querySelector('[data-z=leader] .wk'); return els.get(o + ':' + id)?.isConnected && els.get(o + ':' + id).dataset.k === 'chars' ? els.get(o + ':' + id) : [...s.querySelectorAll('.wchars .wk')].find(e => e.dataset.c === id); };
    const a = find(x.by, x.a), d = find(3 - x.by, x.t); if (a) a.classList.add('at'); if (d) d.classList.add('df'); if (!a || !d) { p.setAttribute('d', ''); return; }
    const o = B.getBoundingClientRect(), [ax, ay] = mid(a.getBoundingClientRect()), [bx, by] = mid(d.getBoundingClientRect()), h = d.getBoundingClientRect().height / 2 + 4, y2 = by - o.top + (ay > by ? h : -h), x1 = ax - o.left, y1 = ay - o.top, x2 = bx - o.left; p.setAttribute('d', `M${x1} ${y1}Q${(x1 + x2) / 2 + (Math.abs(x1 - x2) < 30 ? 46 : 0)} ${(y1 + y2) / 2} ${x2} ${y2}`); p.dataset.r = x.r || '';
  }
  function bar() {
    if (!el) return; const t = turnAt(at), b = $('.wplay'); b.innerHTML = `${H.ic(playing ? 'pause' : 'play')}${playing ? 'Pause' : at >= F.length - 1 ? 'Watch again' : W.stop && atEnd() && after() ? `Play turn ${after().n}` : 'Play'}`; $('[data-w=seek]').value = at; $('.wpos').textContent = `play ${at + 1} of ${F.length}`; if (t) $('[data-w=pick]').value = t.from;
    $('.wsp').textContent = (W.speed === .5 ? '½' : W.speed) + '×'; el.querySelectorAll('.seg button').forEach(x => x.setAttribute('aria-pressed', +x.dataset.v === W.speed)); el.querySelectorAll('.wt button').forEach(x => +x.dataset.v === (t || {}).from ? x.setAttribute('aria-current', 'true') : x.removeAttribute('aria-current'));
    el.querySelectorAll('.wtabs button').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === W.tab)); $('.wside').dataset.tab = W.tab;
    const L = $('.wlog'), c = L.querySelector('[aria-current]'), n = L.querySelector(`[data-v="${at}"]`); if (c !== n || W.tab === 'log' && L.dataset.s !== String(at)) { L.dataset.s = W.tab === 'log' ? at : ''; c?.removeAttribute('aria-current'); if (n) { n.setAttribute('aria-current', 'true'); const r = n.offsetTop - L.clientHeight / 2; if (L.scrollHeight > L.clientHeight) L.scrollTop = r; } }
    const tab = $('.wt button[aria-current]'), row = $('.wt'); if (tab && row.scrollWidth > row.clientWidth) row.scrollLeft = tab.offsetLeft - row.clientWidth / 2;
    if (t) coach(t); if (t && el.dataset.n !== t.n + '|' + me) { el.dataset.n = t.n + '|' + me; H.turned?.(); }
  }
  /* the coach's read of the turn on the table, with the swing that is being played marked */
  function coach(t) {
    const swings = []; for (let i = t.from; i <= t.to; i++) if (F[i].k === 'attack') swings.push(i); const box = $('.wcoach'), html = H.coach(t.n, me, swings), key = t.n + '|' + me; if (box.dataset.v !== html) { const top = box.dataset.t === key ? box.scrollTop : 0; box.dataset.v = html; box.dataset.t = key; box.innerHTML = html; box.scrollTop = top; }
    let on = -1; if (F[at].x) swings.forEach((f, i) => { if (f <= at) on = i; }); const L = [...box.querySelectorAll('.csw')], c = L[on]; if (L.some((e, i) => (e.getAttribute('aria-current') === 'true') !== (i === on))) { L.forEach((e, i) => i === on ? e.setAttribute('aria-current', 'true') : e.removeAttribute('aria-current')); if (c && box.scrollHeight > box.clientHeight + 4) box.scrollTop = c.offsetTop - 70; }
  }
  function turns() { $('[data-w=pick]').innerHTML = T.map(t => { const q = t.n ? H.turnQ(t.n, me, true) : ''; return `<option value="${t.from}">${t.n ? `Turn ${t.n}, ${t.o === me ? 'yours' : 'theirs'}${q ? ': ' + esc(q) : ''}` : 'Opening hands'}</option>`; }).join(''); $('.wt').innerHTML = T.map(t => `<button data-w="at" data-v="${t.from}" data-q="${esc(H.turnQ(t.n, me) || '')}" class="${t.o === me ? 'mine' : ''}" title="${t.n ? `Turn ${t.n}, ${t.o === me ? 'yours' : 'theirs'}` : 'Opening hands'}">${t.n || 'Start'}</button>`).join(''); }
  function log() { $('.wlog').innerHTML = T.map(t => `<li class="wtn">${t.n ? `Turn ${t.n}, ${t.o === me ? 'yours' : 'theirs'}` : 'Start'}</li>` + F.slice(t.from, t.to + 1).map((f, i) => f.k === 'over' ? '' : `<li><button data-w="at" data-v="${t.from + i}" data-k="${f.k}"><i class="${f.who === me ? 'm' : 'o'}"></i>${esc(f.t)}</button></li>`).join('')).join(''); }
  function key(e) { const m = { ' ': 'play', ArrowLeft: '-', ArrowRight: '+', PageUp: 't-', PageDown: 't+' }[e.key]; if (!m || !F.length) return false; e.preventDefault(); act(m); return true; }
  addEventListener('resize', () => { if (el && el.isConnected && !el.hidden) arrow(); });
  return { open, mount, stop, key, turn: n => { const t = T.find(x => x.n === n); if (t) { stop(); go(t.from, false); } }, get ready() { return F.length > 0; }, get id() { return G; }, get side() { return me; }, get now() { const t = turnAt(at); return t ? t.n : 0; }, refresh() { if (el) { turns(); bar(); } } };
};
