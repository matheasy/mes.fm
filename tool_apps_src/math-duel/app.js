/* MES Math Duel: the page. Rules, solver and deals are in lib.js (MESDuel). */
(function () {
	'use strict';
	var D = window.MESDuel, $ = function (id) { return document.getElementById(id); }, root = $('md');
	if (!root) return;
	var KEY = 'mes-math-duel:v1', TO = 5, TURN = 45, st, g;
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
	function load() { try { var o = JSON.parse(localStorage.getItem(KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
	function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }
	st = load();
	if (!/^(solo|daily|cpu|two)$/.test(st.mode)) st.mode = 'solo';
	if (!D.LEVELS.some(function (l) { return l.id === st.level; })) st.level = 'easy';
	if (!D.SKILLS.some(function (s) { return s.id === st.skill; })) st.skill = 'slow';
	['best', 'streak', 'solved', 'daily'].forEach(function (k) { if (!st[k] || typeof st[k] !== 'object') st[k] = {}; });
	function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
	function clock(s) { s = Math.max(0, s); var m = Math.floor(s / 60), r = s - m * 60; return m + ':' + (r < 10 ? '0' : '') + (m ? Math.floor(r) : r.toFixed(1)); }

	// ---------- one hand on the board ----------
	// g = {hand, cards: [{v, c, s, made}|null x4], sp: 'sq'|'rt'|'pw'|null (still to be used), sel, op, hist, over, t, hinted, who, ...}
	var match = { p: [0, 0], streak: 0, run: null };
	function setHand(h) {
		g = { hand: h, over: null, t: 0, hinted: false, who: 0, tried: [false, false], left: 0, need: st.mode === 'cpu' ? D.think(st.skill, h) : 0, answer: null };
		fresh(); say(''); draw();
	}
	function fresh() { g.cards = g.hand.cards.map(function (c) { return { v: D.num(c.v), c: c.c, s: String(c.v), made: false }; }); g.sp = g.hand.sp; g.sel = null; g.op = null; g.hist = []; }
	function say(t, cls) { var s = $('md-status'); s.textContent = t || ' '; s.className = 'md-status' + (cls ? ' ' + cls : ''); }
	function locked() { return !!g.over || (st.mode === 'two' && !g.who); }
	function left() { return g.cards.filter(Boolean); }
	function push() { g.hist.push({ cards: g.cards.slice(), sp: g.sp }); }
	function pick(i) {
		if (locked() || !g.cards[i]) return;
		if (g.op === 'sq' || g.op === 'rt') { one(i, g.op); return; }
		if (g.sel == null || !g.op) { g.sel = g.sel === i ? null : i; draw(); return; }
		if (g.sel === i) { g.sel = null; g.op = null; draw(); return; }
		two(g.sel, i, g.op);
	}
	function op(o) {
		if (locked()) return;
		if (o === 'sp') {
			if (!g.sp) return;
			if (g.sp === 'pw') { if (g.sel == null) { say('First tap the number you want to raise.'); return; } g.op = g.op === '^' ? null : '^'; draw(); return; }
			if (g.sel != null) { one(g.sel, g.sp); return; }
			g.op = g.op === g.sp ? null : g.sp; if (g.op) say('Now tap the number to ' + (g.sp === 'sq' ? 'square.' : 'take the root of.')); draw(); return;
		}
		if (g.sel == null) { say('First tap a card.'); return; }
		g.op = g.op === o ? null : o; draw();
	}
	function two(i, j, o) {
		var a = g.cards[i], b = g.cards[j], v = D.apply(o, a.v, b.v);
		if (!v) { say(D.why(o, a.v, b.v), 'is-bad'); g.op = null; draw(); return; }
		push();
		g.cards[j] = { v: v, c: b.c, s: D.text(a.v) + ' ' + D.SIGN[o] + ' ' + D.text(b.v), made: true }; g.cards[i] = null;
		if (o === '^') g.sp = null;
		g.sel = left().length > 1 ? j : null; g.op = null; done();
	}
	function one(i, sp) {
		var a = g.cards[i], v = D.apply1(sp, a.v);
		if (!v) { say(D.why(sp, a.v), 'is-bad'); g.op = null; draw(); return; }
		push();
		g.cards[i] = { v: v, c: a.c, s: sp === 'sq' ? D.text(a.v) + '²' : '√' + D.text(a.v), made: true };
		g.sp = null; g.op = null; g.sel = left().length > 1 ? i : null; done();
	}
	function done() {
		var l = left();
		if (l.length > 1) { say(''); draw(); return; }
		if (!g.sp && D.is24(l[0].v)) { win(); return; }
		if (g.sp && g.sp !== 'pw') { say('One card left. Now use the special card, or undo.'); draw(); return; }
		say(g.sp ? 'The special card was not used. Undo and try again.' : 'That makes ' + D.text(l[0].v) + ', not 24. Undo and try again.', 'is-bad'); draw();
	}
	function undo() { if (locked() || !g.hist.length) return; var h = g.hist.pop(); g.cards = h.cards; g.sp = h.sp; g.sel = g.op = null; say(''); draw(); }
	function again() { if (locked()) return; fresh(); say(''); draw(); }

	// ---------- how a hand ends ----------
	function bestText(h) { var s = D.solve(h.cards.map(function (c) { return c.v; }), h.sp, h.level === 'normal' ? { whole: true } : h.level === 'easy' ? { ops: '+-*' } : {}); return s ? s.text + ' = 24' : ''; }
	function win() {
		var m = st.mode, lv = g.hand.level;
		st.solved[lv] = (st.solved[lv] || 0) + 1;
		if (m === 'two') { match.p[g.who - 1]++; end('p' + g.who, 'Player ' + g.who + ' makes 24!'); return; }
		if (m === 'cpu') { match.p[0]++; end('you', '24! You got there first, in ' + clock(g.t) + '.'); return; }
		if (m === 'daily') { match.run.t += g.t; match.run.i++; end('you', '24! ' + clock(g.t)); return; }
		if (!g.hinted) {
			match.streak++;
			var b = st.best[lv], rec = !b || g.t < b; if (rec) st.best[lv] = Math.round(g.t * 10) / 10;
			if (match.streak > (st.streak[lv] || 0)) st.streak[lv] = match.streak;
			end('you', '24! ' + clock(g.t) + (rec && b ? ', your fastest yet.' : '.'));
		} else end('you', '24, with a hint.');
	}
	function end(who, text) {
		g.over = who; g.sel = g.op = null; save();
		var need = st.mode === 'cpu' || st.mode === 'two' ? Math.max(match.p[0], match.p[1]) >= TO : false;
		g.matchOver = need || (st.mode === 'daily' && match.run.i >= 5);
		if (g.matchOver && st.mode === 'cpu') text += match.p[0] > match.p[1] ? ' You win the match ' + match.p[0] + ' to ' + match.p[1] + '!' : ' The computer wins the match ' + match.p[1] + ' to ' + match.p[0] + '.';
		if (g.matchOver && st.mode === 'two') text += ' Match won ' + Math.max.apply(null, match.p) + ' to ' + Math.min.apply(null, match.p) + '!';
		if (g.matchOver && st.mode === 'daily') {
			var k = today() + ':' + match.run.level, T = Math.round(match.run.t * 10) / 10, r = match.run;
			if (!(st.daily[k] && st.daily[k].t)) { st.daily[k] = { t: T, h: r.h }; var ks = Object.keys(st.daily).sort(); while (ks.length > 60) delete st.daily[ks.shift()]; save(); }
			text += ' All five done in ' + clock(T) + (r.h ? ', with ' + r.h + ' shown or hinted' : '') + '.';
		}
		say(text, who === 'you' || /^p/.test(who) ? 'is-good' : 'is-info'); draw(); best();
		var n = $('md-next'); if (n) n.focus({ preventScroll: true });
	}
	function giveUp() {
		if (g.over) return;
		g.answer = bestText(g.hand);
		if (st.mode === 'two' && g.who) { pass(); return; }
		if (st.mode === 'cpu') { match.p[1]++; end('cpu', 'The computer takes this one.'); return; }
		if (st.mode === 'daily') { match.run.t += 60 + g.t; match.run.h++; match.run.i++; end('none', 'Shown: 60 seconds added.'); return; }
		match.streak = 0; end('none', 'Here is one way.');
	}
	function hint() {
		if (locked() || st.mode === 'two' || st.mode === 'cpu') return;
		var now = left(), s = D.solve(now.map(function (c) { return c.v; }), g.sp, {});
		if (!g.hinted) { g.hinted = true; if (st.mode === 'daily') { g.t += 20; match.run.h++; } else match.streak = 0; }
		say(s ? 'Try ' + s.steps[0] : 'No way to 24 from here. Undo a step.', 'is-info'); draw();
	}
	function next() {
		if (!g.over) { giveUp(); return; }
		if (g.matchOver) { start(); return; }
		if (st.mode === 'daily') setHand(match.run.hands[match.run.i]); else setHand(D.deal(st.level));
	}
	function start(h) {
		match = { p: [0, 0], streak: 0, run: null };
		if (st.mode === 'daily') { match.run = { hands: D.daily(today(), st.level), i: 0, t: 0, h: 0, level: st.level }; setHand(match.run.hands[0]); }
		else setHand(h || D.deal(st.level));
		best();
	}
	// two players: who has the board
	function buzz(p) {
		if (st.mode !== 'two' || g.over || g.who || g.tried[p - 1]) return;
		g.who = p; g.left = TURN; fresh(); say('Player ' + p + ', make 24!'); draw();
	}
	function pass() {
		var p = g.who; g.tried[p - 1] = true; fresh();
		if (g.tried[2 - p]) { g.who = 0; g.answer = bestText(g.hand); end('none', 'Nobody made it. Here is one way.'); return; }
		g.who = 3 - p; g.left = TURN; say('Player ' + g.who + ', your turn!'); draw();
	}

	// ---------- drawing ----------
	function cardHtml(c, i) {
		if (!c) return '<span class="md-card md-card--gone" aria-hidden="true"></span>';
		var t = D.text(c.v), f = c.v.d !== 1, big = t.length > 3;
		return '<button type="button" class="md-card md-c' + (c.c % 4) + (c.made ? ' md-card--made' : '') + (big ? ' md-card--long' : '') + '" data-i="' + i + '" aria-pressed="' + (g.sel === i) + '" aria-label="Card ' + t + (c.made ? ', from ' + esc(c.s) : '') + '"' + (locked() ? ' disabled' : '') + '>' +
			(c.made ? '<small>' + esc(c.s) + '</small>' : '<i>' + t + '</i>') + '<b>' + (f ? '<span class="md-fr"><span>' + (c.v.n < 0 ? '−' : '') + Math.abs(c.v.n) + '</span><span>' + c.v.d + '</span></span>' : t) + '</b>' + (c.made ? '' : '<i class="md-i2">' + t + '</i>') + '</button>';
	}
	function draw() {
		$('md-cards').innerHTML = g.cards.map(cardHtml).join('');
		var lock = locked(), h = ['+', '-', '*', '/'].map(function (o) {
			return '<button type="button" class="md-op" data-op="' + o + '" aria-pressed="' + (g.op === o) + '" aria-label="' + { '+': 'plus', '-': 'minus', '*': 'times', '/': 'divided by' }[o] + '"' + (lock ? ' disabled' : '') + '>' + D.SIGN[o] + '</button>';
		}).join('');
		if (g.hand.sp) h += '<button type="button" class="md-op md-op--sp" data-op="sp" aria-pressed="' + (g.op === '^' || g.op === 'sq' || g.op === 'rt') + '" title="' + D.SPECIALS[g.hand.sp].name + ': ' + D.SPECIALS[g.hand.sp].how + '" aria-label="Special card: ' + D.SPECIALS[g.hand.sp].name + '"' + (lock || !g.sp ? ' disabled' : '') + '>' + D.SPECIALS[g.hand.sp].face + '</button>';
		$('md-ops').innerHTML = h;
		var a = '', m = st.mode, b = function (id, t, extra) { return '<button type="button" class="tu-btn ' + (extra || 'tu-btn--ghost') + '" id="' + id + '">' + t + '</button>'; };
		if (g.over) {
			if (g.answer) a += '<span class="md-ans">' + esc(g.answer) + '</span>';
			a += b('md-next', g.matchOver ? (m === 'daily' ? 'Play the five again' : 'New match') : 'Next hand', 'tu-btn--primary') + (g.matchOver && m === 'daily' ? b('md-share', 'Copy my result') : b('md-link', 'Copy a link to this hand'));
		} else if (!(m === 'two' && !g.who)) {
			a = b('md-undo', '↶ Undo') + b('md-again', '↺ Start again') + (m === 'solo' || m === 'daily' ? b('md-hint', '💡 Hint') : '') + b('md-give', m === 'two' ? 'Pass' : 'Show me');
		} else a = b('md-give', 'Nobody sees it: show one way');
		$('md-act').innerHTML = a;
		var u = $('md-undo'), r = $('md-again'); if (u) u.disabled = !g.hist.length; if (r) r.disabled = !g.hist.length;
		$('md-table').className = 'md-table is-' + m + (g.over ? ' is-over' : '') + (g.over && g.over !== 'none' && g.over !== 'cpu' ? ' is-won' : '') + (m === 'two' && st.face ? ' is-face' : '') + (m === 'two' && g.who ? ' who-' + g.who : '');
		[1, 2].forEach(function (p) {
			var e = $('md-b' + p); e.hidden = m !== 'two'; e.disabled = !!g.over || !!g.who || g.tried[p - 1]; e.classList.toggle('is-on', g.who === p); $('md-s' + p).textContent = match.p[p - 1];
			e.querySelector('.md-bh').innerHTML = g.over ? '' : g.who === p ? 'Your turn' : g.who || g.tried[p - 1] ? '' : 'I have it! <kbd>' + (p === 1 ? 'A' : 'L') + '</kbd>';
		});
		$('md-race').hidden = !(m === 'cpu' || (m === 'two' && g.who && !g.over));
		tickText(); segs();
	}
	function tickText() {
		var m = st.mode, s = '', lv = g.hand.level;
		if (m === 'solo') s = '<span>Time <b>' + clock(g.t) + '</b></span><span>In a row <b>' + match.streak + '</b></span><span>Best <b>' + (st.best[lv] ? clock(st.best[lv]) : '–') + '</b></span>';
		if (m === 'daily') s = '<span>Hand <b>' + Math.min(5, match.run.i + (g.over ? 0 : 1)) + ' / 5</b></span><span>Total <b>' + clock(match.run.t + (g.over ? 0 : g.t)) + '</b></span>';
		if (m === 'cpu') s = '<span>You <b>' + match.p[0] + '</b></span><span>Computer <b>' + match.p[1] + '</b></span><span>First to ' + TO + '</span>';
		if (m === 'two') s = '<span>First to ' + TO + '</span>';
		$('md-score').innerHTML = s;
		var w = m === 'cpu' ? g.t / g.need : 1 - g.left / TURN;
		$('md-racebar').style.width = Math.min(100, Math.max(0, w * 100)) + '%';
		$('md-racetext').textContent = m === 'cpu' ? (g.over ? '' : 'The computer is thinking…') : Math.ceil(g.left) + ' s';
	}
	function segs() {
		var set = function (id, v) { [].forEach.call($(id).children, function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-v') === v); }); };
		set('md-mode', st.mode); set('md-level', st.level); set('md-skill', st.skill);
		$('md-skill').hidden = st.mode !== 'cpu'; $('md-facebox').hidden = st.mode !== 'two'; $('md-face').checked = !!st.face;
		$('md-lnote').textContent = D.level(st.level).note + (st.mode === 'daily' ? ' The same five hands for everyone today.' : '');
	}
	function best() {
		var k = today();
		$('md-best').innerHTML = '<h2 class="md-h">Your results on this device</h2><div class="tu-table-wrap"><table class="tu-table"><thead><tr><th>Level</th><th>Made</th><th>Fastest</th><th>Most in a row</th><th>Today’s five</th></tr></thead><tbody>' + D.LEVELS.map(function (l) {
			var d = st.daily[k + ':' + l.id];
			return '<tr><td>' + l.name + '</td><td>' + (st.solved[l.id] || 0) + '</td><td>' + (st.best[l.id] ? clock(st.best[l.id]) : '–') + '</td><td>' + (st.streak[l.id] || 0) + '</td><td>' + (d ? clock(d.t) + (d.h ? ' *' : '') : '–') + '</td></tr>';
		}).join('') + '</tbody></table></div><p class="tu-note">Fastest and most in a row count hands played alone without a hint. Today’s five keeps your first try; * = with a hint or an answer shown.</p>';
	}
	function copy(text, btn) {
		var ok = function () { btn.textContent = '✓ Copied'; };
		if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, function () { window.prompt('Copy this:', text); }); else window.prompt('Copy this:', text);
	}

	// ---------- the clock: runs while a hand is open and the page is on screen ----------
	var last = Date.now();
	function tick() {
		var now = Date.now(), dt = Math.min(0.5, (now - last) / 1000); last = now;
		if (!g || g.over || document.hidden || $('md-p-play').hidden) return;
		if (st.mode === 'two') { if (!g.who) return; g.left -= dt; if (g.left <= 0) { pass(); return; } tickText(); return; }
		g.t += dt;
		if (st.mode === 'cpu' && g.t >= g.need) { g.answer = bestText(g.hand); match.p[1]++; end('cpu', 'The computer has it, in ' + clock(g.t) + '.'); return; }
		tickText();
	}
	setInterval(tick, 100);

	// ---------- events ----------
	root.addEventListener('click', function (e) {
		var t = e.target.closest('button'); if (!t || !root.contains(t)) return;
		if (t.hasAttribute('data-i')) return pick(+t.getAttribute('data-i'));
		if (t.hasAttribute('data-op')) return op(t.getAttribute('data-op'));
		if (t.hasAttribute('data-t')) return tab(t.getAttribute('data-t'));
		var par = t.parentNode.id, v = t.getAttribute('data-v');
		if (par === 'md-mode') { st.mode = v; save(); return start(); }
		if (par === 'md-level') { st.level = v; save(); return start(); }
		if (par === 'md-skill') { st.skill = v; save(); return start(); }
		if (par === 'md-ssp') { [].forEach.call(t.parentNode.children, function (b) { b.setAttribute('aria-pressed', b === t); }); return solver(); }
		switch (t.id) {
			case 'md-undo': return undo(); case 'md-again': return again(); case 'md-hint': return hint(); case 'md-give': return giveUp(); case 'md-next': return next();
			case 'md-b1': return buzz(1); case 'md-b2': return buzz(2); case 'md-gosolve': return tab('solve');
			case 'md-link': return copy(location.origin + '/math-duel?h=' + D.encode(g.hand), t);
			case 'md-share': var d = st.daily[today() + ':' + match.run.level]; return copy('MES Math Duel, today’s five (' + D.level(match.run.level).name + '): ' + clock(match.run.t) + (match.run.h ? ' with help' : '') + (d && d.t < match.run.t ? ' (first try ' + clock(d.t) + ')' : '') + '\n' + location.origin + '/math-duel?daily=' + match.run.level, t);
		}
	});
	$('md-face').addEventListener('change', function () { st.face = this.checked; save(); draw(); });
	document.addEventListener('keydown', function (e) {
		if (e.ctrlKey || e.metaKey || e.altKey || $('md-p-play').hidden || /^(INPUT|SELECT|TEXTAREA)$/.test((e.target || {}).tagName) && e.target.type !== 'checkbox' || (e.target && e.target.isContentEditable)) return;
		var k = e.key.toLowerCase(), done = true, face = root.contains(e.target) || e.target === document.body;
		if (!face) return;
		if (/^[1-4]$/.test(k)) pick(+k - 1); else if ('+-*/'.indexOf(k) >= 0 && k) op(k); else if (k === 'x') op('*'); else if (k === '^' || k === 'p') op('sp');
		else if (k === 'u' || k === 'backspace') undo(); else if (k === 'r') again(); else if (k === 'h') hint(); else if (k === 'n') next();
		else if (k === 'a') buzz(1); else if (k === 'l') buzz(2); else done = false;
		if (done) { e.preventDefault(); e.stopImmediatePropagation(); }     // "/" would open the site search
	}, true);
	function tab(id) {
		[].forEach.call(root.querySelectorAll('.md-tab'), function (b) { var on = b.getAttribute('data-t') === id; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
		['play', 'solve', 'rules'].forEach(function (x) { $('md-p-' + x).hidden = x !== id; });
		if (id === 'solve') solver();
	}
	root.querySelector('.md-tabs').addEventListener('keydown', function (e) {
		var i = ['ArrowLeft', 'ArrowRight'].indexOf(e.key); if (i < 0) return;
		var l = [].slice.call(root.querySelectorAll('.md-tab')), n = l[(l.indexOf(document.activeElement) + (i ? 1 : l.length - 1)) % l.length]; n.focus(); tab(n.getAttribute('data-t'));
	});

	// ---------- the solver tab ----------
	function solver() {
		var v = [].map.call($('md-srow').children, function (x) { return x.value.trim(); }), sp = $('md-ssp').querySelector('[aria-pressed="true"]').getAttribute('data-v') || null, o = $('md-sout');
		if (v.some(function (x) { return !/^\d{1,2}$/.test(x); })) { o.innerHTML = '<p class="tu-note">Type a whole number in every box.</p>'; return; }
		var a = D.solve(v.map(Number), sp, { all: 60 });
		o.innerHTML = a.length ? '<p class="md-yes">Yes: ' + (a.length >= 60 ? '60 or more ways' : a.length === 1 ? 'one way' : a.length + ' ways') + '</p><ul class="md-sols">' + a.map(function (s) { return '<li><b>' + esc(s.text) + '</b> <span>' + esc(s.steps.join(', ')) + '</span></li>'; }).join('') + '</ul>'
			: '<p class="md-no">No: these cards can’t make 24' + (sp ? ' with this special card' : '') + '.</p>';
	}
	$('md-srow').addEventListener('input', solver);

	// ---------- start ----------
	$('md-level').innerHTML = D.LEVELS.map(function (l) { return '<button type="button" data-v="' + l.id + '">' + l.name + '</button>'; }).join('');
	$('md-skill').innerHTML = D.SKILLS.map(function (l) { return '<button type="button" data-v="' + l.id + '">' + l.name + '</button>'; }).join('');
	if (window.MESPanel) window.MESPanel.add($('md-game'), { bar: $('md-bar'), title: 'Math Duel' });
	var q = new URLSearchParams(location.search), h = D.decode(q.get('h'));
	if (h) { st.mode = 'solo'; st.level = h.level; start(h); }
	else { if (D.LEVELS.some(function (l) { return l.id === q.get('daily'); })) { st.mode = 'daily'; st.level = q.get('daily'); } start(); }
	window.MESDuelApp = { state: function () { return { st: st, g: g, match: match }; }, set: function (f) { f(st, g, match); draw(); } };
})();
