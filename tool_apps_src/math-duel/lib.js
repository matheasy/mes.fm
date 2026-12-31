/* MES Math Duel: rules, solver and deals (no DOM). window.MESDuel / require. Tests: node tool_apps_src/math-duel-tests.js
   A hand = four number cards and, on the Powers level, one special card. Use every card exactly once to make 24.
   Numbers are exact fractions {n, d}; every operation below returns null when it is not allowed, so the board and the solver share one rule book. */
(function (root) {
	'use strict';
	var D = {}, MAX = 1e9;
	D.TARGET = 24;

	function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a || 1; }
	function mk(n, d) {
		if (!d || !isFinite(n) || !isFinite(d)) return null;
		if (d < 0) { n = -n; d = -d; }
		var g = gcd(n, d); n /= g; d /= g;
		return Math.abs(n) > MAX || d > MAX ? null : { n: n === 0 ? 0 : n, d: d };
	}
	D.num = function (n) { return mk(n, 1); };
	D.is24 = function (a) { return !!a && a.d === 1 && a.n === D.TARGET; };
	D.text = function (a) { return (a.n < 0 ? '−' : '') + Math.abs(a.n) + (a.d === 1 ? '' : '/' + a.d); };
	D.value = function (a) { return a.n / a.d; };

	// ---------- the operations ----------
	D.SIGN = { '+': '+', '-': '−', '*': '×', '/': '÷', '^': '^' };
	D.apply = function (op, a, b) {
		if (!a || !b) return null;
		if (op === '+') return mk(a.n * b.d + b.n * a.d, a.d * b.d);
		if (op === '-') return mk(a.n * b.d - b.n * a.d, a.d * b.d);
		if (op === '*') return mk(a.n * b.n, a.d * b.d);
		if (op === '/') return b.n === 0 ? null : mk(a.n * b.d, a.d * b.n);
		if (op === '^') {                                   // the exponent must be a whole number; 0 to the 0 or below is not allowed
			if (b.d !== 1 || Math.abs(b.n) > 30 || (a.n === 0 && b.n <= 0)) return null;
			var e = Math.abs(b.n), n = Math.pow(a.n, e), d = Math.pow(a.d, e);
			if (Math.abs(n) > MAX || d > MAX) return null;
			return b.n < 0 ? mk(d, n) : mk(n, d);
		}
		return null;
	};
	function root2(x) { var r = Math.round(Math.sqrt(x)); return r * r === x ? r : null; }
	// special cards on one number: 'sq' = square it, 'rt' = its square root (only when that comes out exactly)
	D.apply1 = function (sp, a) {
		if (!a) return null;
		if (sp === 'sq') return D.apply('*', a, a);
		if (sp === 'rt') { if (a.n < 0) return null; var n = root2(a.n), d = root2(a.d); return n == null || d == null ? null : mk(n, d); }
		return null;
	};
	D.SPECIALS = {
		sq: { face: 'x²', name: 'Square', how: 'multiplies one number by itself: 5 becomes 25' },
		rt: { face: '√x', name: 'Root', how: 'takes the square root of one number: 9 becomes 3' },
		pw: { face: 'xʸ', name: 'Power', how: 'raises one number to another: 2 and 5 become 2⁵ = 32' }
	};
	D.why = function (op, a, b) {
		if (op === '/' && b && b.n === 0) return 'You can’t divide by zero.';
		if (op === '^') return b && b.d !== 1 ? 'The power has to be a whole number.' : 'That power is too big or not allowed.';
		if (op === 'rt') return a && a.n < 0 ? 'A negative number has no square root here.' : 'The root of ' + D.text(a) + ' is not exact, so it is not allowed.';
		return 'That number is too big.';
	};

	// ---------- the solver ----------
	// node = {v, s: text, p: precedence (0 = a number, 1 = power, 2 = times / divide, 3 = plus / minus), st: steps}
	function wrap(x, on) { return on ? '(' + x.s + ')' : x.s; }
	function join(op, a, b, v) {
		var s, p;
		if (op === '+') { s = a.s + ' + ' + b.s; p = 3; }
		else if (op === '-') { s = a.s + ' − ' + wrap(b, b.p === 3); p = 3; }
		else if (op === '*') { s = wrap(a, a.p === 3) + ' × ' + wrap(b, b.p === 3); p = 2; }
		else if (op === '/') { s = wrap(a, a.p === 3) + ' ÷ ' + wrap(b, b.p >= 2); p = 2; }
		else { s = wrap(a, a.p > 0 || a.v.d !== 1) + '^' + wrap(b, b.p > 0); p = 1; }
		return { v: v, s: s, p: p, st: a.st.concat(b.st, [D.text(a.v) + ' ' + D.SIGN[op] + ' ' + D.text(b.v) + ' = ' + D.text(v)]) };
	}
	function join1(sp, a, v) {
		return sp === 'sq' ? { v: v, s: wrap(a, a.p > 0) + '²', p: 1, st: a.st.concat([D.text(a.v) + '² = ' + D.text(v)]) }
			: { v: v, s: '√' + wrap(a, a.p > 0), p: 1, st: a.st.concat(['√' + D.text(a.v) + ' = ' + D.text(v)]) };
	}
	// Search every way to combine the cards. opt.ops = '+-*/' by default; opt.whole = every step must be a whole number;
	// opt.all = up to that many different solutions (else the first one). Steps below zero are skipped: they only repeat other solutions.
	D.solve = function (vals, sp, opt) {
		opt = opt || {};
		var ops = opt.ops || '+-*/', max = opt.all || 1, out = [], seenS = {}, dead = {}, start = vals.map(function (v) { var f = typeof v === 'number' ? D.num(v) : v; return { v: f, s: D.text(f), p: f.d === 1 ? 0 : 2, st: [] }; });
		function ok(v) { return v && v.n >= 0 && (!opt.whole || v.d === 1); }
		function go(list, sp) {
			if (out.length >= max) return true;
			if (list.length === 1 && !sp) {
				if (!D.is24(list[0].v)) return false;
				if (!seenS[list[0].s]) { seenS[list[0].s] = 1; out.push({ text: list[0].s, steps: list[0].st }); }
				return true;
			}
			var key = list.map(function (x) { return x.v.n + '/' + x.v.d; }).sort().join() + (sp || '');
			if (dead[key]) return false;
			var hit = false, i, j, v, rest;
			for (i = 0; i < list.length; i++) for (j = i + 1; j < list.length; j++) {
				rest = list.filter(function (x, k) { return k !== i && k !== j; });
				var a = list[i], b = list[j];
				if (D.value(a.v) < D.value(b.v) || (D.value(a.v) === D.value(b.v) && a.s < b.s)) { var t = a; a = b; b = t; }
				for (var o = 0; o < ops.length; o++) {
					var op = ops[o];
					v = D.apply(op, a.v, b.v);
					if (ok(v) && go(rest.concat([join(op, a, b, v)]), sp)) hit = true;
					if (op === '/' && D.value(a.v) !== D.value(b.v)) { v = D.apply(op, b.v, a.v); if (ok(v) && go(rest.concat([join(op, b, a, v)]), sp)) hit = true; }
					if (out.length >= max) return true;
				}
				if (sp === 'pw') {
					v = D.apply('^', a.v, b.v); if (ok(v) && go(rest.concat([join('^', a, b, v)]), null)) hit = true;
					if (D.value(a.v) !== D.value(b.v)) { v = D.apply('^', b.v, a.v); if (ok(v) && go(rest.concat([join('^', b, a, v)]), null)) hit = true; }
				}
			}
			if (sp === 'sq' || sp === 'rt') for (i = 0; i < list.length; i++) {
				v = D.apply1(sp, list[i].v);
				if (ok(v) && go(list.filter(function (x, k) { return k !== i; }).concat([join1(sp, list[i], v)]), null)) hit = true;
			}
			if (!hit) dead[key] = 1;
			return hit;
		}
		go(start, sp || null);
		return opt.all ? out : out[0] || null;
	};
	D.can = function (vals, sp, opt) { return !!D.solve(vals, sp, opt); };

	// ---------- levels ----------
	D.LEVELS = [
		{ id: 'easy', name: 'Easy', top: 10, note: 'Plus, minus and times are enough for every hand.' },
		{ id: 'normal', name: 'Normal', top: 10, note: 'All four operations. Every hand works without fractions.' },
		{ id: 'hard', name: 'Hard', top: 13, note: 'Numbers up to 13, and every hand needs a division. Some need a fraction on the way.' },
		{ id: 'power', name: 'Powers', top: 10, note: 'Four numbers and one special card: square, root or power. You must use it once.' }
	];
	D.level = function (id) { return D.LEVELS.filter(function (l) { return l.id === id; })[0] || D.LEVELS[0]; };
	var memo = {};
	D.fits = function (id, vals, sp) {                     // does this hand belong on the level (which includes: can it be solved)
		var L = D.level(id), v = vals.slice().sort(function (a, b) { return a - b; }), key = L.id + v.join() + (sp || '');
		if (memo[key] != null) return memo[key];
		var y = false;
		if (v[0] >= 1 && v[3] <= L.top && !!sp === (L.id === 'power')) {
			if (L.id === 'easy') y = D.can(v, null, { ops: '+-*' });
			else if (L.id === 'normal') y = D.can(v, null, { whole: true });
			else if (L.id === 'hard') y = !D.can(v, null, { ops: '+-*' }) && D.can(v, null);
			else y = D.can(v, sp);
		}
		return (memo[key] = y);
	};

	// ---------- deals ----------
	D.rng = function (seed) {                              // mulberry32 on a hash of the text
		var x = 2166136261, s = String(seed); for (var i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619) >>> 0;
		return function () { x = (x + 0x6D2B79F5) >>> 0; var t = Math.imul(x ^ x >>> 15, 1 | x); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
	};
	// four cards from a pack with four colours of every number (and a special card), dealt again until the hand can be solved on this level
	D.deal = function (id, rnd) {
		var L = D.level(id); rnd = rnd || Math.random;
		for (var t = 0; t < 5000; t++) {
			var pack = [], c = [], i;
			for (i = 0; i < L.top * 4; i++) pack.push(i);
			for (i = 0; i < 4; i++) c.push(pack.splice(Math.floor(rnd() * pack.length), 1)[0]);
			var cards = c.map(function (k) { return { v: k % L.top + 1, c: Math.floor(k / L.top) }; });
			var sp = L.id === 'power' ? ['sq', 'rt', 'pw'][Math.floor(rnd() * 3)] : null;
			if (D.fits(L.id, cards.map(function (x) { return x.v; }), sp)) return { level: L.id, cards: cards, sp: sp };
		}
		throw new Error('no hand');
	};
	D.daily = function (date, id) { var r = D.rng('duel ' + date + ' ' + id), a = []; for (var i = 0; i < 5; i++) a.push(D.deal(id, r)); return a; };
	// a hand in an address: "3-3-8-8" or "2-3-4-9-rt"
	D.encode = function (h) { return h.cards.map(function (c) { return c.v; }).join('-') + (h.sp ? '-' + h.sp : ''); };
	D.decode = function (str) {
		var m = /^(\d{1,2})-(\d{1,2})-(\d{1,2})-(\d{1,2})(?:-(sq|rt|pw))?$/.exec(String(str || '')); if (!m) return null;
		var v = m.slice(1, 5).map(Number); if (v.some(function (x) { return x < 1 || x > 13; })) return null;
		var sp = m[5] || null; if (!D.can(v, sp)) return null;
		var id = sp ? 'power' : ['easy', 'normal', 'hard'].filter(function (l) { return D.fits(l, v, null); })[0] || 'hard';
		return { level: id, cards: v.map(function (x, i) { return { v: x, c: i }; }), sp: sp };
	};

	// ---------- the computer player: how many seconds it takes on a hand (fewer solutions = longer) ----------
	D.SKILLS = [{ id: 'slow', name: 'Relaxed', s: 75 }, { id: 'mid', name: 'Quick', s: 38 }, { id: 'fast', name: 'Very fast', s: 16 }];
	D.think = function (skill, hand, rnd) {
		var S = D.SKILLS.filter(function (x) { return x.id === skill; })[0] || D.SKILLS[0];
		var n = D.solve(hand.cards.map(function (c) { return c.v; }), hand.sp, { all: 12 }).length;
		return S.s * (n >= 12 ? 0.8 : n >= 4 ? 1 : 1.3) * (0.65 + 0.7 * (rnd || Math.random)());
	};

	if (typeof module !== 'undefined' && module.exports) module.exports = D; else root.MESDuel = D;
})(typeof window !== 'undefined' ? window : this);
