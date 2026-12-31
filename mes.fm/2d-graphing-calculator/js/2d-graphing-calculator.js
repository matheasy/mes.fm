/* MES 2D Graphing Calculator -- expression compiler + numerics (no DOM), prepended to app.js by build_tool_apps.py.
 * Also runs in node: require() it to test. User text is tokenised and parsed by our own grammar and only whitelisted
 * tokens ever reach the generated JavaScript (numbers, our own function table, x/y/t, P["a"] sliders) -- no raw user text is executed. */
var GC = (function () {
	'use strict';
	var DEG = Math.PI / 180;

	function makeM() {
		var M = { deg: false };
		function a(x) { return M.deg ? x * DEG : x; }
		function ia(x) { return M.deg ? x / DEG : x; }
		M.sin = function (x) { return Math.sin(a(x)); };
		M.cos = function (x) { return Math.cos(a(x)); };
		M.tan = function (x) { return Math.tan(a(x)); };
		M.sec = function (x) { return 1 / Math.cos(a(x)); };
		M.csc = function (x) { return 1 / Math.sin(a(x)); };
		M.cot = function (x) { return 1 / Math.tan(a(x)); };
		M.asin = function (x) { return ia(Math.asin(x)); };
		M.acos = function (x) { return ia(Math.acos(x)); };
		M.atan = function (x) { return ia(Math.atan(x)); };
		M.sinh = Math.sinh; M.cosh = Math.cosh; M.tanh = Math.tanh;
		M.sqrt = Math.sqrt; M.cbrt = Math.cbrt; M.abs = Math.abs; M.exp = Math.exp; M.ln = Math.log;
		M.log = function (x, b) { return arguments.length > 1 ? Math.log(x) / Math.log(b) : Math.log10(x); };
		M.log2 = Math.log2; M.log10 = Math.log10;
		M.floor = Math.floor; M.ceil = Math.ceil; M.trunc = Math.trunc; M.sign = Math.sign;
		M.round = function (x, d) { var p = Math.pow(10, d || 0); return Math.round(x * p) / p; };
		M.min = Math.min; M.max = Math.max;
		M.mod = function (x, m) { return x - m * Math.floor(x / m); };
		M.pow = function (b, e) {                 // x^(1/3) is the real cube root for negative x, like Desmos
			if (b < 0 && e !== Math.floor(e)) { var r = 1 / e; if (Math.abs(r - Math.round(r)) < 1e-12 && Math.round(r) % 2 !== 0) return -Math.pow(-b, e); return NaN; }
			return Math.pow(b, e);
		};
		M.root = function (n, x) { return M.pow(x, 1 / n); };
		M.fact = function (n) { if (n < 0 || n !== Math.floor(n) || n > 170) return NaN; var r = 1; for (var i = 2; i <= n; i++) r *= i; return r; };
		return M;
	}
	var FNAMES = {
		sin: 'sin', cos: 'cos', tan: 'tan', sec: 'sec', csc: 'csc', cot: 'cot', asin: 'asin', arcsin: 'asin', acos: 'acos', arccos: 'acos', atan: 'atan', arctan: 'atan',
		sinh: 'sinh', cosh: 'cosh', tanh: 'tanh', sqrt: 'sqrt', cbrt: 'cbrt', abs: 'abs', ln: 'ln', log: 'log', log2: 'log2', log10: 'log10', exp: 'exp',
		floor: 'floor', ceil: 'ceil', ceiling: 'ceil', round: 'round', trunc: 'trunc', sign: 'sign', sgn: 'sign', min: 'min', max: 'max', mod: 'mod', root: 'root', nthroot: 'root', fact: 'fact'
	};
	var CONSTS = { pi: Math.PI, 'π': Math.PI, tau: 2 * Math.PI, phi: (1 + Math.sqrt(5)) / 2 };
	var BYLEN = Object.keys(FNAMES).concat(['theta', 'tau', 'phi', 'pi', 'π', 'θ']).sort(function (p, q) { return q.length - p.length; });

	/* ---------- tokenizer ---------- */
	function splitIdent(word, rest, env, out) {
		var i = 0, run = 0;
		while (i < word.length) {
			var hit = null;
			for (var k = 0; k < BYLEN.length; k++) if (word.substr(i, BYLEN[k].length) === BYLEN[k]) { hit = BYLEN[k]; break; }
			var c = word[i];
			if (!hit && env.userFns && env.userFns[c] && i === word.length - 1 && rest[0] === '(') { out.push({ k: 'ufn', v: c }); i++; run = 0; continue; }
			if (hit) {
				run = 0;
				if (hit === 'theta' || hit === 'θ') out.push({ k: 'var', v: 't' });
				else if (CONSTS.hasOwnProperty(hit)) out.push({ k: 'num', v: CONSTS[hit] });
				else out.push({ k: 'fn', v: FNAMES[hit] });
				i += hit.length; continue;
			}
			if (c === 'e') out.push({ k: 'num', v: Math.E });
			else if (c === 'x' || c === 'y' || c === 't') out.push({ k: 'var', v: c });
			else out.push({ k: 'var', v: c, param: true });
			run++; i++;
			if (run >= 4) throw new Error('Unknown name “' + word + '”');
		}
	}
	function tokenize(str, env) {
		var s = String(str).replace(/[×·⋅]/g, '*').replace(/÷/g, '/').replace(/[−–—]/g, '-').replace(/√/g, 'sqrt').replace(/²/g, '^2').replace(/³/g, '^3');
		var out = [], i = 0, m;
		while (i < s.length) {
			var c = s[i];
			if (/\s/.test(c)) { i++; continue; }
			if ((m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(s.slice(i)))) { out.push({ k: 'num', v: parseFloat(m[0]) }); i += m[0].length; continue; }
			if ((m = /^[A-Za-zπθ]+/.exec(s.slice(i)))) {
				var w = m[0], rest = s.slice(i + w.length);
				if (w === 'log' ) { var lm = /^(10|2)(?=\()/.exec(rest); if (lm) { out.push({ k: 'fn', v: 'log' + lm[1] }); i += w.length + lm[1].length; continue; } }
				splitIdent(w, rest, env, out); i += w.length; continue;
			}
			if ('+-*/^(),|⌊⌋⌈⌉!'.indexOf(c) >= 0) { out.push({ k: 'op', v: c }); i++; continue; }
			throw new Error('Unexpected “' + c + '”');
		}
		return out;
	}

	/* ---------- parser -> JS source ---------- */
	function parse(t, env, alias) {
		var i = 0, abs = 0, used = { x: false, y: false, t: false, params: [] };
		function isOp(v) { return t[i] && t[i].k === 'op' && t[i].v === v; }
		function eat(v) { if (isOp(v)) { i++; return true; } return false; }
		function expr() {
			var l = term();
			for (;;) {
				if (eat('+')) l = '(' + l + '+' + term() + ')';
				else if (eat('-')) l = '(' + l + '-' + term() + ')';
				else return l;
			}
		}
		function startsFactor() {
			var x = t[i]; if (!x) return false;
			if (x.k === 'num' || x.k === 'var' || x.k === 'fn' || x.k === 'ufn') return true;
			return x.k === 'op' && (x.v === '(' || x.v === '⌊' || x.v === '⌈' || (x.v === '|' && abs === 0));
		}
		function term() {
			var l = unary();
			for (;;) {
				if (eat('*')) l = '(' + l + '*' + unary() + ')';
				else if (eat('/')) l = '(' + l + '/' + unary() + ')';
				else if (startsFactor()) l = '(' + l + '*' + unary() + ')';
				else return l;
			}
		}
		function unary() { if (eat('-')) return '(-' + unary() + ')'; if (eat('+')) return unary(); return power(); }
		function power() { var b = postfix(); if (eat('^')) return 'M.pow(' + b + ',' + unary() + ')'; return b; }
		function postfix() { var v = primary(); while (eat('!')) v = 'M.fact(' + v + ')'; return v; }
		function args() {
			var a = [];
			if (eat('(')) {
				if (!isOp(')')) { do { a.push(expr()); } while (eat(',')); }
				if (!eat(')') && i < t.length) throw new Error('Missing )');
			} else a.push(unary());
			return a;
		}
		function closer(sym) { if (!eat(sym)) { if (i < t.length) throw new Error('Missing ' + sym); } }
		function primary() {
			var x = t[i];
			if (!x) throw new Error('Unfinished expression');
			if (x.k === 'num') { i++; return '(' + x.v + ')'; }
			if (x.k === 'var') {
				i++;
				if (alias && alias[x.v]) { used.x = true; return alias[x.v]; }
				if (x.param) { if (used.params.indexOf(x.v) < 0) used.params.push(x.v); return 'P["' + x.v + '"]'; }
				used[x.v] = true; return x.v;
			}
			if (x.k === 'fn') {
				i++;
				if (isOp('^')) { i++; var e = primary(); var a1 = args(); return 'M.pow(M.' + x.v + '(' + a1.join(',') + '),' + e + ')'; }   // sin^2(x)
				return 'M.' + x.v + '(' + args().join(',') + ')';
			}
			if (x.k === 'ufn') { i++; return 'F["' + x.v + '"](' + args().join(',') + ')'; }
			if (x.k === 'op') {
				if (x.v === '(') { i++; var v = expr(); closer(')'); return '(' + v + ')'; }
				if (x.v === '|') { i++; abs++; var a = expr(); abs--; closer('|'); return 'Math.abs(' + a + ')'; }
				if (x.v === '⌊') { i++; var f = expr(); closer('⌋'); return 'Math.floor(' + f + ')'; }
				if (x.v === '⌈') { i++; var c = expr(); closer('⌉'); return 'Math.ceil(' + c + ')'; }
			}
			throw new Error('Unexpected “' + x.v + '”');
		}
		var code = expr();
		if (i < t.length) throw new Error(t[i].v === ')' ? 'Extra )' : 'Unexpected “' + t[i].v + '”');
		return { code: code, used: used };
	}
	function build(code, env) { return new Function('P', 'F', 'M', 'return function(x,y,t){return ' + code + ';};')(env.P, env.F, env.M); }
	function compile(src, env, alias) { var p = parse(tokenize(src, env), env, alias); p.fn = build(p.code, env); return p; }

	/* ---------- row analysis ---------- */
	function scan(str, pred) {                  // calls pred(ch, i, depth) for chars outside brackets
		var d = 0;
		for (var i = 0; i < str.length; i++) {
			var c = str[i];
			if (c === '(' || c === '{') d++; else if (c === ')' || c === '}') d--;
			else if (pred(c, i, d) === false) return;
		}
	}
	function splitTop(str, ch) {
		var parts = [], last = 0;
		scan(str, function (c, i, d) { if (d === 0 && c === ch) { parts.push(str.slice(last, i)); last = i + 1; } });
		parts.push(str.slice(last)); return parts;
	}
	function findRel(str) {                     // top-level relation operators
		var ops = [];
		scan(str, function (c, i, d) {
			if (d !== 0) return;
			var two = str.substr(i, 2);
			if (two === '<=' || two === '>=') { ops.push({ pos: i, len: 2, op: two }); }
			else if (c === '≤') ops.push({ pos: i, len: 1, op: '<=' });
			else if (c === '≥') ops.push({ pos: i, len: 1, op: '>=' });
			else if ((c === '<' || c === '>') && str[i + 1] !== '=') ops.push({ pos: i, len: 1, op: c });
			else if (c === '=' && str[i - 1] !== '<' && str[i - 1] !== '>' ) ops.push({ pos: i, len: 1, op: '=' });
		});
		return ops;
	}
	function chainParts(str) {                  // "0<=t<=2π" -> {parts:['0','t','2π'], ops:['<=','<=']}
		var rel = findRel(str), parts = [], last = 0, ops = [];
		rel.forEach(function (r) { parts.push(str.slice(last, r.pos)); ops.push(r.op); last = r.pos + r.len; });
		parts.push(str.slice(last));
		return { parts: parts, ops: ops };
	}
	function cmpCode(a, op, b) { return op === '=' ? '(Math.abs(' + a + '-' + b + ')<1e-9)' : '(' + a + op + b + ')'; }
	function parseCond(str, env) {              // "{x>0, y<5}" / "{0<=t<=2π}" -> {test, tRange}
		var tests = [], tRange = null;
		splitTop(str, ',').forEach(function (piece) {
			var ch = chainParts(piece);
			if (!ch.ops.length) throw new Error('A { } restriction needs a comparison like x>0');
			var codes = ch.parts.map(function (p) { return parse(tokenize(p, env), env).code; });
			var chunks = [];
			for (var k = 0; k < ch.ops.length; k++) chunks.push(cmpCode(codes[k], ch.ops[k], codes[k + 1]));
			tests.push('(' + chunks.join('&&') + ')');
			// t / θ limits: {0<=t<=6.28}
			var isT = function (p) { return /^\s*(t|θ|theta)\s*$/.test(p); }, num = function (p) { var f = compile(p, env).fn; return f(0, 0, 0); };
			try {
				if (ch.ops.length === 2 && isT(ch.parts[1]) && ch.ops[0][0] === '<' && ch.ops[1][0] === '<') tRange = { lo: num(ch.parts[0]), hi: num(ch.parts[2]) };
				else if (ch.ops.length === 1 && isT(ch.parts[0]) && ch.ops[0][0] === '<') tRange = { lo: tRange ? tRange.lo : null, hi: num(ch.parts[1]) };
				else if (ch.ops.length === 1 && isT(ch.parts[0]) && ch.ops[0][0] === '>') tRange = { lo: num(ch.parts[1]), hi: tRange ? tRange.hi : null };
			} catch (e) { /* not constant limits: leave it as a plain condition */ }
		});
		return { test: build(tests.join('&&'), env), tRange: tRange };
	}
	function unwrapParens(s) {
		s = s.trim(); if (s[0] !== '(' || s[s.length - 1] !== ')') return null;
		var d = 0;
		for (var i = 0; i < s.length; i++) { if (s[i] === '(') d++; else if (s[i] === ')') { d--; if (d === 0 && i < s.length - 1) return null; } }
		return s.slice(1, -1);
	}
	function mix(list) { var p = []; list.forEach(function (c) { c.used.params.forEach(function (n) { if (p.indexOf(n) < 0) p.push(n); }); }); return p; }
	function usesAny(c) { return c.used.x || c.used.y || c.used.t; }

	// text -> {kind, ...}. env = {P, F, M, userFns}. Throws Error with a readable message.
	function analyze(text, env) {
		var src = String(text).trim();
		if (!src) return { kind: 'empty', params: [] };
		var cond = null, m = /\{([^{}]*)\}\s*$/.exec(src);
		if (m) { src = src.slice(0, m.index).trim(); cond = parseCond(m[1], env); }
		var rel = findRel(src), d;
		function wrap(d) { d.cond = cond ? cond.test : null; d.tRange = cond ? cond.tRange : null; return d; }

		if (!rel.length) {
			var inner = unwrapParens(src), pair = inner !== null ? splitTop(inner, ',') : null;
			if (pair && pair.length === 2) {
				var cx = compile(pair[0], env), cy = compile(pair[1], env);
				if (cx.used.t || cy.used.t) return wrap({ kind: 'parametric', fx: cx.fn, fy: cy.fn, params: mix([cx, cy]) });
				return { kind: 'point', x: cx.fn(0, 0, 0), y: cy.fn(0, 0, 0), params: mix([cx, cy]) };
			}
			var c = compile(src, env);
			if (c.used.y || c.used.t) throw new Error(c.used.y ? 'Write it as y = …  (or use x and y with = )' : 'Only x can be the variable here');
			if (!c.used.x && !c.used.params.length) { return { kind: 'func', f: (function (v) { return function () { return v; }; })(c.fn(0, 0, 0)), params: [] }; }
			return wrap({ kind: 'func', f: function (x) { return c.fn(x, 0, 0); }, params: mix([c]) });
		}
		if (rel.length === 1 && rel[0].op === '=') {
			var L = src.slice(0, rel[0].pos).trim(), R = src.slice(rel[0].pos + 1).trim();
			if (!L || !R) throw new Error('Finish the equation');
			var fd = /^([A-Za-z])\(\s*([A-Za-z])\s*\)$/.exec(L);
			if (fd) {
				var alias = {}; alias[fd[2]] = 'x';
				var body = compile(R, env, alias);
				env.F[fd[1]] = function (x) { return body.fn(x, 0, 0); };
				return wrap({ kind: 'func', f: function (x) { return body.fn(x, 0, 0); }, params: mix([body]), def: fd[1] });
			}
			if (L === 'y') {
				var cr = compile(R, env);
				if (!cr.used.y && !cr.used.t) return wrap({ kind: 'func', f: function (x) { return cr.fn(x, 0, 0); }, params: mix([cr]) });
				return wrap({ kind: 'implicit', f: function (x, y) { return y - cr.fn(x, y, 0); }, params: mix([cr]) });
			}
			if (L === 'x') {
				var cx2 = compile(R, env);
				if (!cx2.used.x && !cx2.used.t) return wrap({ kind: 'xfunc', f: function (y) { return cx2.fn(0, y, 0); }, params: mix([cx2]) });
				return wrap({ kind: 'implicit', f: function (x, y) { return x - cx2.fn(x, y, 0); }, params: mix([cx2]) });
			}
			if (L === 'r') {
				var cp = compile(R, env);
				if (cp.used.x || cp.used.y) throw new Error('Polar: write r in terms of θ, e.g. r = 2 + cos(θ)');
				return wrap({ kind: 'polar', r: function (t) { return cp.fn(0, 0, t); }, params: mix([cp]) });
			}
			if (/^[A-Za-z]$/.test(L) && !/^[xyteE]$/.test(L)) {
				var cv = compile(R, env);
				if (!usesAny(cv)) return { kind: 'param', name: L, value: cv.fn(0, 0, 0), params: mix([cv]) };
			}
			var a = compile(L, env), b = compile(R, env);
			return wrap({ kind: 'implicit', f: function (x, y) { return a.fn(x, y, 0) - b.fn(x, y, 0); }, params: mix([a, b]) });
		}
		// inequalities (one or a chain like 0<=x<=5)
		if (rel.some(function (r) { return r.op === '='; })) throw new Error('Use either = or inequality signs, not both');
		if (rel.length > 2) throw new Error('At most two inequality signs in a row');
		var ch = chainParts(src), cs = ch.parts.map(function (p) { return compile(p, env); }), tests = [], bounds = [], strict = true;
		for (var k = 0; k < ch.ops.length; k++) {
			var op = ch.ops[k]; if (op.length === 2) strict = false;
			(function (a, b, op) {
				bounds.push(function (x, y) { return a.fn(x, y, 0) - b.fn(x, y, 0); });
				tests.push(function (x, y) { var v = a.fn(x, y, 0) - b.fn(x, y, 0); return op === '<' ? v < 0 : op === '>' ? v > 0 : op === '<=' ? v <= 1e-12 : v >= -1e-12; });
			})(cs[k], cs[k + 1], op);
		}
		if (!cs.some(usesAny)) throw new Error('Use x and/or y in an inequality');
		return wrap({ kind: 'ineq', test: function (x, y) { for (var q = 0; q < tests.length; q++) if (!tests[q](x, y)) return false; return true; }, bounds: bounds, strict: strict, params: mix(cs) });
	}

	/* ---------- numerics ---------- */
	function fmtn(v) {
		if (!isFinite(v)) return v !== v ? 'undefined' : (v > 0 ? '∞' : '-∞');
		if (Math.abs(v) < 1e-10) return '0';
		return parseFloat(v.toPrecision(7)).toString().replace('e+', 'e');
	}
	function niceStep(raw) {
		var p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
		return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
	}
	/** x values of a table: from, from + step, ... up to `to`; at most 501, a bad step falls back to a round one */
	function tableXs(from, to, step) {
		if (!isFinite(from) || !isFinite(to)) return [];
		if (to < from) { var q = from; from = to; to = q; }
		if (!(step > 0) || (to - from) / step > 500) step = niceStep((to - from) / 20 || 1);
		var out = [], n = Math.floor((to - from) / step + 1e-9);
		for (var i = 0; i <= n; i++) out.push(+(from + i * step).toPrecision(12));
		return out;
	}
	function bisect(f, a, b, fa, fb) {
		for (var i = 0; i < 60; i++) { var m = (a + b) / 2, fm = f(m); if (fm === 0 || fm !== fm) return m; if ((fa < 0) === (fm < 0)) { a = m; fa = fm; } else { b = m; fb = fm; } }
		return (a + b) / 2;
	}
	function zeros(f, x0, x1, n) {
		var out = [], px = x0, py = f(px);
		for (var i = 1; i <= n; i++) {
			var x = x0 + (x1 - x0) * i / n, y = f(x);
			if (isFinite(py) && isFinite(y)) {
				if (py === 0) out.push(px);
				else if (py * y < 0) {
					var r = bisect(f, px, x, py, y), fr = f(r);
					if (isFinite(fr) && Math.abs(fr) <= Math.max(Math.abs(py), Math.abs(y)) * 0.5 + 1e-9) out.push(r);   // rejects asymptotes (1/x)
				}
			}
			px = x; py = y;
		}
		if (isFinite(py) && py === 0 && out[out.length - 1] !== px) out.push(px);
		return out.filter(function (r, i, a) { return i === 0 || Math.abs(r - a[i - 1]) > 1e-9 * (1 + Math.abs(r)); });
	}
	function extrema(f, x0, x1, n) {
		var xs = [], ys = [], out = [], i;
		for (i = 0; i <= n; i++) { xs.push(x0 + (x1 - x0) * i / n); ys.push(f(xs[i])); }
		for (i = 1; i < n; i++) {
			var a = ys[i - 1], b = ys[i], c = ys[i + 1];
			if (!isFinite(a) || !isFinite(b) || !isFinite(c)) continue;
			var d1 = b - a, d2 = c - b;
			if (!(d1 * d2 < 0) && !(d1 === 0 && d2 !== 0 && false)) continue;
			var isMax = d1 > 0, lo = xs[i - 1], hi = xs[i + 1];
			for (var k = 0; k < 70; k++) {
				var m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3, f1 = f(m1), f2 = f(m2);
				if (isMax ? f1 < f2 : f1 > f2) lo = m1; else hi = m2;
			}
			var xm = (lo + hi) / 2, ym = f(xm), eps = (x1 - x0) / n * 1e-3;
			if (!isFinite(ym) || Math.abs(ym) > 1e7) continue;
			if (Math.abs(f(xm + eps) - ym) > 1e-3 * (1 + Math.abs(ym)) || Math.abs(f(xm - eps) - ym) > 1e-3 * (1 + Math.abs(ym))) continue;   // jump, not a turning point
			if (out.length && Math.abs(out[out.length - 1].x - xm) < 1e-9) continue;
			out.push({ type: isMax ? 'Maximum' : 'Minimum', x: xm, y: ym });
		}
		return out;
	}
	function keyPoints(f, others, x0, x1, n) {
		var pts = [];
		zeros(f, x0, x1, n).slice(0, 30).forEach(function (x) { pts.push({ type: 'Zero (x-intercept)', x: x, y: 0 }); });
		if (x0 <= 0 && x1 >= 0) { var y0 = f(0); if (isFinite(y0)) pts.push({ type: 'y-intercept', x: 0, y: y0 }); }
		extrema(f, x0, x1, n).slice(0, 30).forEach(function (p) { pts.push(p); });
		others.forEach(function (o) {
			zeros(function (x) { return f(x) - o.f(x); }, x0, x1, n).slice(0, 20).forEach(function (x) { pts.push({ type: 'Intersection' + (o.label ? ' with ' + o.label : ''), x: x, y: f(x) }); });
		});
		return pts;
	}

	/* ---------- short links: ?g=x+y+1!g0~x=1&v=0,0,5,4 (rows joined by ~, spaces as _, awkward characters as ! codes) ----------
	   Row options come after a ":": c<palette number or rrggbb>, w<line width>, d<1 dashed 2 dotted>, f<fill %>, h (hidden),
	   l<x_y> (label on the graph, dragged there) and, always last, t<label text>. Everything read back is checked: a link comes from anyone. */
	var PALETTE = ['#c74440', '#2d70b3', '#388c46', '#6042a6', '#fa7e19', '#1b1b1b', '#e0409a', '#00968a'];
	var CODES = { '≥': 'g', '≤': 'l', '>': 'G', '<': 'L', 'π': 'p', 'θ': 't', '|': 'a', '⌊': 'f', '⌋': 'F', '⌈': 'c', '⌉': 'C', '^': 'u', '{': 'o', '}': 'k', '√': 'r', '!': 'i', '~': 'n', ':': 'd', '_': 's', '&': 'A', '#': 'H', '"': 'q', "'": 'Q' }, BACK = {};
	Object.keys(CODES).forEach(function (k) { BACK[CODES[k]] = k; }); BACK.j = ';';   // only in labels: a plain ; parts the options of a row
	function enc(t) { return String(t).replace(/>=/g, '≥').replace(/<=/g, '≤').replace(/\s+/g, ' ').replace(/[\s\S]/gu, function (c) { return c === ' ' ? '_' : CODES[c] ? '!' + CODES[c] : /[A-Za-z0-9.,;=()*+\-\/$@]/.test(c) ? c : encodeURIComponent(c); }); }
	function dec(t) { return t.replace(/ /g, '+').replace(/_/g, ' ').replace(/!([A-Za-z])/g, function (m, c) { return BACK[c] || ''; }); }
	function n3(v) { return String(+(+v).toPrecision(4)).replace(/^(-?)0\./, '$1.').replace('e+', 'e'); }
	// what the style of the graph may hold: [default, lowest, highest] or [default text]
	var STYLE = { ax: [1.5, 0, 8], fs: [12, 8, 40], b: [0, 0, 1], nu: [1, 0, 1], gr: [2, 0, 2], gw: [1, 0.5, 4], ar: [0, 0, 1], lw: [2.5, 0.5, 12], sh: [27, 0, 100], ls: [15, 8, 48], pi: [0, 0, 1], pa: [0, 0, 2], kp: [1, 0, 1], an: [1, 0, 1], mk: [1, 0, 1], ms: [26, 10, 120], mx: [100, 0, 100], my: [0, 0, 100], mc: [''], mt: [''], xn: [''], yn: [''], ti: [''] };
	function styleOf(o) {
		var r = {};
		Object.keys(STYLE).forEach(function (k) { var d = STYLE[k], v = o && o[k]; if (d.length === 1) r[k] = typeof v === 'string' ? v.slice(0, 120) : ''; else { v = v == null || v === '' ? NaN : +v; r[k] = isFinite(v) ? Math.min(d[2], Math.max(d[1], v)) : d[0]; } });
		return r;
	}
	function num(v, d) { v = v === '' || v == null ? NaN : +v; return isFinite(v) ? v : d; }
	function rowOf(r) {   // a row from a link or from storage, only sane values
		var c = String(r.color || '');
		return { text: String(r.text == null ? '' : r.text).slice(0, 600), color: /^#[0-9a-f]{6}$/i.test(c) ? c : '', show: r.show !== false, w: r.w ? Math.min(12, Math.max(0.5, num(r.w, 0))) : 0, d: r.d === 1 || r.d === 2 ? r.d : 0, f: r.f == null ? null : Math.min(100, Math.max(0, num(r.f, 27))),
			lab: !!r.lab, lt: String(r.lt || '').slice(0, 120), lz: r.lz ? Math.min(96, Math.max(8, num(r.lz, 0))) : 0, lx: r.lx == null ? null : num(r.lx, null), ly: r.ly == null ? null : num(r.ly, null) };
	}
	/** s(t) = ... gives ['t', 's']: the letter it counts in and its own name; null for anything else. Reads the text, so it works while typing */
	function headOf(text) { var m = /^\s*([A-Za-z])\s*\(\s*([A-Za-z])\s*\)\s*=/.exec(text); return m && m[1] !== m[2] ? [m[2], m[1]] : null; }
	/** the axes are called what the first drawn equation calls them; null = the usual x and y, also for f(x). rows: {text, desc, err, show} */
	function axisNames(rows) {
		for (var i = 0; i < rows.length; i++) {
			var r = rows[i], h; if (r.show === false) continue; h = headOf(r.text);
			if (h) return h[0] === 'x' && /[fghy]/.test(h[1]) ? null : h;
			if (!r.err && r.desc && !/^(empty|error|param)$/.test(r.desc.kind)) return null;
		}
		return null;
	}
	function encodeLink(s) {
		var q = 'g=' + s.rows.map(function (r, i) {
			var o = [], pc = PALETTE.indexOf(r.color);
			if (r.color && r.color !== PALETTE[i % PALETTE.length]) o.push('c' + (pc >= 0 ? pc : r.color.slice(1)));
			if (r.w) o.push('w' + n3(r.w)); if (r.d) o.push('d' + r.d); if (r.f != null) o.push('f' + Math.round(r.f)); if (!r.show) o.push('h');
			if (r.lab) o.push('l' + (r.lx != null && r.ly != null ? n3(r.lx) + ',' + n3(r.ly) : '')); if (r.lz) o.push('s' + n3(r.lz)); if (r.lt) o.push('t' + enc(r.lt).replace(/;/g, '!j'));
			return enc(r.text) + (o.length ? ':' + o.join(';') : '');
		}).join('~');
		if (s.p && s.p.length) q += '&p=' + s.p.map(function (a) { return enc(a[0]) + n3(a[1]) + (a[2] === -10 && a[3] === 10 ? '' : ',' + n3(a[2]) + ',' + n3(a[3])); }).join('~');
		if (s.deg) q += '&d=1';
		var st = Object.keys(STYLE).filter(function (k) { return s.st && s.st[k] !== STYLE[k][0]; }).map(function (k) { return k + (STYLE[k].length === 1 ? enc(s.st[k]) : n3(s.st[k])); });
		if (st.length) q += '&y=' + st.join('~');
		if (s.v) q += '&v=' + s.v.map(n3).join(',');
		return /[A-Za-z0-9]$/.test(q) ? q : q + '&e=1';   // chat programs drop a ")" at the end of an address
	}
	// takes the raw search part of the address ("+" stays a plus sign), null when it is not one of ours
	function decodeLink(search) {
		var q = {}; String(search).replace(/^\?/, '').split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) { var v = kv.slice(i + 1); try { v = decodeURIComponent(v); } catch (e) { /* a lone % */ } q[kv.slice(0, i)] = v; } });
		if (q.g == null) return null;
		var out = { rows: [], p: [], deg: q.d === '1', st: null, v: null };
		q.g.split('~').slice(0, 60).forEach(function (t, i) {
			var k = t.indexOf(':'), r = { text: dec(k < 0 ? t : t.slice(0, k)), color: PALETTE[i % PALETTE.length], show: true }, m, rest = k < 0 ? '' : t.slice(k + 1);
			while (rest) {
				if (rest[0] === 't') { r.lt = dec(rest.slice(1)); break; }
				var e = rest.indexOf(';'), o = e < 0 ? rest : rest.slice(0, e); rest = e < 0 ? '' : rest.slice(e + 1);
				if (o[0] === 'c') r.color = /^c\d$/.test(o) ? PALETTE[+o[1]] : '#' + o.slice(1); else if (o[0] === 'w') r.w = +o.slice(1); else if (o[0] === 'd') r.d = +o.slice(1); else if (o[0] === 'f') r.f = +o.slice(1);
				else if (o === 'h') r.show = false; else if (/^s[\d.]+$/.test(o)) r.lz = o.slice(1); else if (o[0] === 'l') { r.lab = true; m = o.slice(1).split(','); if (m.length === 2) { r.lx = m[0]; r.ly = m[1]; } }
			}
			r = rowOf(r); if (!r.color) r.color = PALETTE[i % PALETTE.length]; out.rows.push(r);
		});
		if (q.p) q.p.split('~').forEach(function (t) { var m = /^(!t|[A-Za-z])(.+)$/.exec(t); if (!m) return; var a = m[2].split(',').map(Number); if (isFinite(a[0])) out.p.push([dec(m[1]), a[0], isFinite(a[1]) && a[1] < a[2] ? a[1] : -10, isFinite(a[2]) && a[1] < a[2] ? a[2] : 10]); });
		if (q.y) { var st = {}; q.y.split('~').forEach(function (t) { var k = t.slice(0, 2), one = t[0] === 'b' && /^b[\d.]/.test(t); if (one) k = 'b'; if (STYLE[k]) st[k] = STYLE[k].length === 1 ? dec(t.slice(2)) : t.slice(k.length); }); out.st = styleOf(st); }
		if (q.v) { var v = q.v.split(',').map(Number); if (v.length >= 4 && v.every(isFinite) && v[2] > 0 && v[3] > 0) out.v = v.slice(0, 5); }
		return out;
	}
	/* an expression as it is written by hand: [{t: text, up: raised}] ("x^2" -> x, raised 2) */
	function pretty(src) {
		var s = String(src).replace(/>=/g, '≥').replace(/<=/g, '≤').replace(/!=/g, '≠').replace(/\bsqrt\b/g, '√').replace(/\bpi\b/g, 'π').replace(/\btheta\b/g, 'θ').replace(/\s*\*\s*/g, '·').replace(/-/g, '−').replace(/\s*([=≥≤<>≠])\s*/g, ' $1 ').trim(), out = [], cur = '';
		for (var i = 0; i < s.length; i++) {
			if (s[i] !== '^') { cur += s[i]; continue; }
			if (cur) out.push({ t: cur }); cur = ''; var j = i + 1, up = '';
			if (s[j] === '(') { var n = 0, k = j; for (; k < s.length; k++) { if (s[k] === '(') n++; else if (s[k] === ')' && !--n) break; } up = s.slice(j + 1, k); i = k; }
			else { var m = /^−?(\d+(\.\d+)?|[A-Za-zπθ])/.exec(s.slice(j)); up = m ? m[0] : ''; i = j + up.length - 1; }
			if (up) out.push({ t: up.replace(/\^/g, ''), up: true });
		}
		if (cur) out.push({ t: cur }); return out;
	}
	// the step of an axis counted in π: 1/12, 1/6, 1/4, 1/2, 1, 2, 5, 10 ... ; and the name of i steps
	function piStep(raw) { var L = [1 / 12, 1 / 6, 1 / 4, 1 / 2, 1, 2, 5, 10, 20, 50, 100], r = raw / Math.PI; for (var i = 0; i < L.length; i++) if (L[i] >= r * 0.999) return r < 1 / 60 ? null : L[i]; return null; }
	function piLabel(i, step) {
		var d = step < 1 ? Math.round(1 / step) : 1, n = i * (step < 1 ? 1 : step), g = (function f(a, b) { return b ? f(b, a % b) : a; })(Math.abs(n), d); n /= g; d /= g;
		return (n < 0 ? '−' : '') + (Math.abs(n) === 1 ? '' : Math.abs(n)) + 'π' + (d === 1 ? '' : '/' + d);
	}

	return { encodeLink: encodeLink, decodeLink: decodeLink, styleOf: styleOf, axisNames: axisNames, headOf: headOf, rowOf: rowOf, STYLE: STYLE, PALETTE: PALETTE, pretty: pretty, piStep: piStep, piLabel: piLabel, makeM: makeM, analyze: analyze, compile: compile, fmtn: fmtn, niceStep: niceStep, tableXs: tableXs, keyPoints: keyPoints, zeros: zeros, extrema: extrema };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = GC;

/* MES 2D Graphing Calculator UI (compiler + numerics are in lib.js, prepended above as GC) */
(function () {
	'use strict';
	var $ = function (id) { return document.getElementById(id); };
	var KEY = 'mes-graph2d:v1';
	var PALETTE = GC.PALETTE, St = GC.styleOf(null), layoutEl = document.querySelector('.gc-layout');
	layoutEl.appendChild($('gc-toast'));   // inside what fills the window, or nobody sees it
	var EXAMPLES = [
		['Parabola', ['y = x^2 - 2']],
		['Sine wave with sliders', ['a = 1', 'b = 1', 'y = a sin(b x)']],
		['Quadratic: vertex form', ['a = 1', 'h = 0', 'k = 0', 'y = a(x - h)^2 + k']],
		['Circle and line', ['x^2 + y^2 = 9', 'y = x + 1']],
		['Ellipse', ['x^2/9 + y^2/4 = 1']],
		['Floor and ceiling', ['y = ⌊x⌋', 'y = ⌈x⌉']],
		['Absolute value', ['y = |x - 2| - 1']],
		['Tangent', ['y = tan(x)']],
		['Cubic with roots', ['y = x^3 - 3x + 1']],
		['Exponential and log', ['y = e^x', 'y = ln(x)', 'y = x']],
		['Normal curve', ['y = e^(-x^2/2)/sqrt(2π)']],
		['Piecewise', ['y = x^2 {x<0}', 'y = x {x>=0}']],
		['Inequality region', ['y > x^2 - 2', 'y < 3']],
		['Heart', ['(x^2 + y^2 - 1)^3 = x^2 y^3']],
		['Parametric: circle', ['(2cos(t), 2sin(t))']],
		['Lissajous figure', ['(sin(3t), sin(2t))']],
		['Polar rose', ['k = 3', 'r = 3cos(kθ)']],
		['Spiral', ['r = θ/2 {0<=θ<=6π}']]
	];
	var DEFAULT_ROWS = ['y = x^2 - 2', 'a = 1', 'y = a sin(x)'];

	var rows = [], nextId = 1, activeId = null, view = { cx: 0, cy: 0, sx: 40, sy: 40 }, deg = false;
	var P = {}, pmeta = {}, F = {}, M = GC.makeM(), env = { P: P, F: F, M: M, userFns: {} };
	var toastTimer;
	function toast(msg) { var t = $('gc-toast'); t.textContent = msg; t.classList.add('tu-toast--show'); clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('tu-toast--show'); }, 2200); }
	function isDark() { return document.body.classList.contains('dark-mode'); }

	/* ---------- state: rows, URL, localStorage ---------- */
	function pickColor() { var used = rows.map(function (r) { return r.color; }); for (var i = 0; i < PALETTE.length; i++) if (used.indexOf(PALETTE[i]) < 0) return PALETTE[i]; return PALETTE[rows.length % PALETTE.length]; }
	function addRow(text, color, show, more) { var r = GC.rowOf(Object.assign({}, more, { text: text || '', color: color, show: show })); r.id = nextId++; r.color = r.color || pickColor(); r.desc = null; r.err = ''; rows.push(r); return r; }
	function rowMore(r) { var o = {}; ['w', 'd', 'lt', 'lz'].forEach(function (k) { if (r[k]) o[k] = r[k]; }); if (r.f != null) o.f = r.f; if (r.lab) { o.lab = true; if (r.lx != null) { o.lx = r.lx; o.ly = r.ly; } } return o; }
	function snapshot() {
		var pm = {}; Object.keys(pmeta).forEach(function (k) { pm[k] = [P[k], pmeta[k].min, pmeta[k].max]; });
		return { r: rows.map(function (r) { var m = rowMore(r), a = [r.text, r.color, r.show ? 1 : 0]; if (Object.keys(m).length) a.push(m); return a; }), v: [view.cx, view.cy, view.sx, view.sy], d: deg ? 1 : 0, p: pm, st: Object.assign({}, St) };
	}
	function restore(s) {
		rows = []; (s.r || []).slice(0, 200).forEach(function (a) { addRow(a[0], a[1], a[2] !== 0, a[3]); }); St = GC.styleOf(s.st);
		if (s.v && s.v.length === 4 && s.v.every(isFinite) && s.v[2] > 0 && s.v[3] > 0) view = { cx: +s.v[0], cy: +s.v[1], sx: +s.v[2], sy: +s.v[3] };
		deg = !!s.d; M.deg = deg;
		Object.keys(P).forEach(function (k) { delete P[k]; }); pmeta = {};
		Object.keys(s.p || {}).forEach(function (k) { var a = [].concat(s.p[k]).map(Number); if (!/^[A-Za-zθ]$/.test(k) || !isFinite(a[0])) return; P[k] = a[0]; pmeta[k] = { min: isFinite(a[1]) ? a[1] : -10, max: isFinite(a[2]) ? a[2] : 10, play: false }; });
	}
	/* the short link: what is typed, the style, the part of the plane in view (as half width and half height, so it fits any screen) */
	function link() {
		var p = paramOrder.filter(function (n) { return !pmeta[n].row || pmeta[n].min !== -10 || pmeta[n].max !== 10; }).map(function (n) { return [n, P[n], pmeta[n].min, pmeta[n].max]; }).filter(function (a) { return pmeta[a[0]].row || a[1] !== 1 || a[2] !== -10 || a[3] !== 10; });
		var hw = W / 2 / view.sx, hh = H / 2 / view.sy, k = view.sy / view.sx, home = Math.abs(view.cx) < hw * 0.004 && Math.abs(view.cy) < hh * 0.004 && k === 1 && Math.abs(view.sx - homeScale()) < 0.01;
		var list = rows.filter(function (r) { return r.text.trim(); });
		return 'https://mes.fm/2d?' + GC.encodeLink({ rows: list.length ? list : rows, p: p, deg: deg, st: St, v: home ? null : [view.cx, view.cy, hw, hh].concat(Math.abs(k - 1) > 0.001 ? [k] : []) });
	}
	function openLink(q) {
		rows = []; q.rows.forEach(function (r) { addRow(r.text, r.color, r.show, r); }); St = GC.styleOf(q.st); deg = q.deg; M.deg = deg;
		q.p.forEach(function (a) { P[a[0]] = a[1]; pmeta[a[0]] = { min: a[2], max: a[3], play: false }; });
		if (q.v) { var k = q.v[4] > 0 ? q.v[4] : 1; view.cx = q.v[0]; view.cy = q.v[1]; view.sx = Math.min(W / 2 / q.v[2], H / 2 / q.v[3] / k); view.sy = view.sx * k; }
	}
	function decode(t) { try { return JSON.parse(decodeURIComponent(escape(atob(t)))); } catch (e) { return null; } }
	/* saved as you go, and every pause is a step for Undo */
	var saveTimer, hist = [], histAt = -1;
	function saveNow() {
		clearTimeout(saveTimer); saveTimer = 0; var t = JSON.stringify(snapshot()); try { localStorage.setItem(KEY, t); } catch (e) {}
		if (histAt >= 0 && hist[histAt] === t) return; var key = t.replace(/"v":\[[^\]]*\]/, ''), was = histAt >= 0 ? hist[histAt].replace(/"v":\[[^\]]*\]/, '') : null;
		if (key === was) hist[histAt] = t; else { hist = hist.slice(Math.max(0, histAt - 80), histAt + 1); hist.push(t); histAt = hist.length - 1; } undoBtns();   // moving the view alone is no step
	}
	function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400); }
	function undoBtns() { $('gc-undo').disabled = histAt < 1; $('gc-redo').disabled = histAt >= hist.length - 1; }
	function undo(d) { if (saveTimer) saveNow(); if (histAt + d < 0 || histAt + d >= hist.length) return; histAt += d; var v = view; show(JSON.parse(hist[histAt])); view = v; undoBtns(); draw(); }
	/* put a whole graph on the page */
	function show(s) { restore(s); if (!rows.length) addRow(''); activeId = rows[0].id; optOpen = 0; setDeg(); renderRows(); compileAll(); rows.forEach(updateMsg); renderParams(true); fmtPaint(); draw(); scheduleKeys(); }
	$('gc-undo').onclick = function () { undo(-1); }; $('gc-redo').onclick = function () { undo(1); };
	layoutEl.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && !e.altKey && /^[zy]$/i.test(e.key) && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { e.preventDefault(); undo(e.key.toLowerCase() === 'y' || e.shiftKey ? 1 : -1); } });

	/* ---------- compile every row ---------- */
	var paramOrder = [];
	function compileAll() {
		env.userFns = {};
		Object.keys(F).forEach(function (k) { delete F[k]; });
		rows.forEach(function (r) { var m = /^\s*([A-Za-z])\s*\(\s*[A-Za-z]\s*\)\s*=/.exec(r.text); if (m) { env.userFns[m[1]] = true; F[m[1]] = function () { return NaN; }; } });
		var defined = {}, used = [];
		rows.forEach(function (r) {
			r.err = ''; r.desc = null;
			try {
				r.desc = GC.analyze(r.text, env);
				if (r.desc.kind === 'param') { defined[r.desc.name] = r.id; if (isFinite(r.desc.value)) P[r.desc.name] = r.desc.value; }
				r.desc.params.forEach(function (n) { if (used.indexOf(n) < 0) used.push(n); });
			} catch (e) { r.err = e.message || 'Cannot read this'; r.desc = { kind: 'error', params: [] }; }
		});
		paramOrder = [];
		Object.keys(defined).forEach(function (n) { if (paramOrder.indexOf(n) < 0) paramOrder.push(n); });
		used.forEach(function (n) { if (paramOrder.indexOf(n) < 0) paramOrder.push(n); });
		paramOrder.forEach(function (n) {
			if (!isFinite(P[n])) P[n] = 1;
			if (!pmeta[n]) pmeta[n] = { min: -10, max: 10, play: false };
			var v = P[n]; if (v < pmeta[n].min) pmeta[n].min = Math.floor(v - 1); if (v > pmeta[n].max) pmeta[n].max = Math.ceil(v + 1);
		});
		paramOrder.forEach(function (n) { pmeta[n].row = defined[n] || 0; });
		Object.keys(pmeta).forEach(function (n) { if (paramOrder.indexOf(n) < 0) { pmeta[n].play = false; } });
		axPaint();
	}
	/* What the axes are called: your own name (Format), else the first equation's letters (St.an), else nothing. The plain x and y of the Textbook look give way too */
	var autoN = null, axSig = '';
	function axOwn(i) { var n = St[i ? 'yn' : 'xn']; return n && n !== 'xy'[i] ? n : ''; }
	function axName(i) { return axOwn(i) || (St.an && autoN ? autoN[i] : St[i ? 'yn' : 'xn']); }
	function axShort(i) { var n = axName(i); return n && n.length < 4 ? n : 'xy'[i]; }   // the head of a table
	function anPaint(el, r) { var a = el.querySelector('.gc-an'); if (!a) return; a.hidden = !autoN || r !== rows.filter(function (q) { return q.show && GC.headOf(q.text); })[0]; if (!a.hidden) { a.querySelector('span').textContent = 'Name the axes ' + autoN.join(', '); a.querySelector('input').checked = !!St.an; } }
	function axPaint() {
		autoN = GC.axisNames(rows); Array.prototype.forEach.call($('gc-rows').children, function (el) { var r = rowById(el.dataset.id); if (r) anPaint(el, r); });
		var sig = [St.an, St.xn, St.yn, autoN].join('|'); if (sig === axSig) return; axSig = sig;
		var b = $('gc-names'); b.hidden = !autoN || !!axOwn(0) && !!axOwn(1); b.setAttribute('aria-pressed', String(!!St.an)); b.textContent = 'Names: ' + (St.an && autoN ? autoN.join(', ') : St.xn || St.yn ? 'x, y' : 'off'); b.title = St.an ? 'The axes are named after the equation. Click to switch that off' : 'Click to name the axes after the equation: ' + (autoN || []).join(', ');
		$('gc-kp-x').textContent = axShort(0); $('gc-kp-y').textContent = axShort(1); if (openP === 'tab') { panel.querySelector('.gc-tabset label').firstChild.data = 'From ' + axShort(0) + ' '; tabPaint(); } fmtPaint();
	}
	function setAn(on) { St = GC.styleOf(Object.assign({}, St, { an: on ? 1 : 0 })); axPaint(); draw(); saveSoon(); }
	$('gc-names').addEventListener('click', function () { setAn(!St.an); });
	function rng(d, v) { var lo = d.tRange && d.tRange.lo != null ? d.tRange.lo : 0, hi = d.tRange && d.tRange.hi != null ? d.tRange.hi : 2 * Math.PI; return '[' + (lo === 0 ? '0' : GC.fmtn(lo)) + ', ' + (hi === 2 * Math.PI ? '2π' : GC.fmtn(hi)) + ']'; }
	function describe(r) {
		if (r.err) return r.err;
		var d = r.desc; if (!d) return '';
		return ({ empty: '', func: d.def ? 'function ' + d.def + '(' + (GC.headOf(r.text) || 'x')[0] + ')' : 'function', xfunc: 'x as a function of y', implicit: 'curve', ineq: 'region', parametric: 'parametric curve, t ∈ ' + rng(d, 't'),
			polar: 'polar curve, θ ∈ ' + rng(d, 'θ'), point: '(' + GC.fmtn(d.x) + ', ' + GC.fmtn(d.y) + ')', param: 'slider ' + d.name + ' = ' + GC.fmtn(d.value) })[d.kind] || '';
	}

	/* ---------- rows UI ---------- */
	var lastInput = null;
	function autosize(t) { if (!t) return; t.style.height = 'auto'; t.style.height = (t.scrollHeight + 2) + 'px'; }
	function autosizeAll() { Array.prototype.forEach.call(document.querySelectorAll('.gc-in'), autosize); }
	window.addEventListener('resize', autosizeAll);
	if (window.ResizeObserver) { var __rw = 0; new ResizeObserver(function (en) { var w = Math.round(en[0].contentRect.width); if (w !== __rw) { __rw = w; autosizeAll(); } }).observe(document.getElementById('gc-rows')); }
	function renderRows() {
		var box = $('gc-rows'); box.innerHTML = '';
		rows.forEach(function (r) {
			var el = document.createElement('div'); el.className = 'gc-row' + (r.id === activeId ? ' is-active' : ''); el.dataset.id = r.id;
			el.innerHTML = '<input type="color" class="gc-color" aria-label="Colour" aria-haspopup="dialog" title="Colour" value="' + r.color + '">' +
				'<div class="gc-rowmain"><textarea class="gc-in" rows="1" wrap="soft" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" placeholder="y = x^2  or: graph a circle with radius 3" aria-label="Expression"></textarea><div class="gc-msg"></div></div>' +
				'<button type="button" class="gc-ibtn gc-opts" aria-label="Settings of this equation" aria-expanded="' + (optOpen === r.id) + '" title="Settings: label on the graph, thickness, dashes, axis names"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M10 2h4l.6 2.9 1.7.7L18.8 4l2.8 2.8-1.6 2.5.7 1.7L23 11.5v1l-2.3.6-.7 1.7 1.6 2.4-2.8 2.8-2.5-1.6-1.7.7L14 22h-4l-.6-2.9-1.7-.7L5.2 20l-2.8-2.8L4 14.7l-.7-1.7L1 12.5v-1l2.3-.6.7-1.7L2.4 6.8 5.2 4l2.5 1.6 1.7-.7zM12 8.3a3.7 3.7 0 1 0 0 7.4 3.7 3.7 0 0 0 0-7.4z"/></svg></button>' +
				'<button type="button" class="gc-ibtn gc-eye" aria-label="Show or hide" aria-pressed="' + r.show + '" title="Show / hide">◉</button>' +
				'<button type="button" class="gc-ibtn gc-del" aria-label="Delete" title="Delete">✕</button>';
			el.querySelector('.gc-in').value = r.text; if (optOpen === r.id) el.appendChild(optBox(r));
			box.appendChild(el); autosize(el.querySelector('.gc-in')); updateMsg(r);
		});
	}
	var optOpen = 0;
	function optBox(r) {
		var d = document.createElement('div'), reg = r.desc && r.desc.kind === 'ineq', pt = r.desc && r.desc.kind === 'point'; d.className = 'gc-ropt';
		d.innerHTML = '<label class="gc-ck"><input type="checkbox" data-o="lab"' + (r.lab ? ' checked' : '') + '> Label on the graph</label>' +
			'<input type="text" class="gc-ltext" data-o="lt" maxlength="120" aria-label="Text of the label" placeholder="the equation itself">' +
			(pt ? '' : '<div class="gc-seg" role="group" aria-label="Kind of line">' + ['Solid', 'Dashed', 'Dotted'].map(function (n, i) { return '<button type="button" data-od="' + i + '" aria-pressed="' + (r.d === i) + '">' + n + '</button>'; }).join('') + '</div>') +
			'<label class="gc-sl">' + (pt ? 'Size' : 'Thickness') + '<input type="range" data-o="w" min="0.5" max="12" step="0.5" value="' + (r.w || St.lw) + '"></label>' +
			(window.MESEq && !r.err && MESEq.tex(r.text, { fns: env.userFns }) ? '<p class="gc-lx">LaTeX: <button type="button" data-lx="1">Copy</button> <a target="_blank" rel="noopener" href="/latex?tex=' + encodeURIComponent(MESEq.tex(r.text, { fns: env.userFns }).one) + '">Open in LaTeX Render</a></p>' : '') +
			(reg ? '<label class="gc-sl">Shading<input type="range" data-o="f" min="0" max="100" step="1" value="' + (r.f == null ? St.sh : r.f) + '"></label>' : '');
		d.insertAdjacentHTML('beforeend', '<label class="gc-ck gc-an" hidden><input type="checkbox" data-o="an"> <span></span></label>'); anPaint(d, r); d.querySelector('.gc-ltext').value = r.lt; return d;
	}
	function rowEl(r) { return $('gc-rows').querySelector('[data-id="' + r.id + '"]'); }
	function updateMsg(r) { var el = rowEl(r); if (!el) return; var m = el.querySelector('.gc-msg'), w = r.err && askRow(r); m.textContent = w ? 'Press Enter to graph: ' + w.said + ' (' + w.rows[w.rows.length - 1] + ')' : describe(r); m.className = 'gc-msg' + (r.err && !w ? ' is-err' : ''); if (window.MESEq) MESEq.show(el.querySelector('.gc-in'), r.text, { fns: env.userFns, err: !!r.err }); }
	function rowById(id) { for (var i = 0; i < rows.length; i++) if (rows[i].id === +id) return rows[i]; return null; }
	function setActive(id) { activeId = id; Array.prototype.forEach.call($('gc-rows').children, function (el) { el.classList.toggle('is-active', +el.dataset.id === id); }); scheduleKeys(); }
	function askRow(r) { try { return window.MESAsk && /[a-z]{3,}/i.test(r.text) ? MESAsk.graph(/^(graph|plot|draw|sketch|show)\b/i.test(r.text) ? r.text : 'graph ' + r.text, 2) : null; } catch (e) { return null; } }
	var boxRows = $('gc-rows');
	if (window.MESColors) MESColors.attach(boxRows, '.gc-color', { home: layoutEl, first: GC.PALETTE });
	boxRows.addEventListener('input', function (e) {
		var el = e.target.closest('.gc-row'); if (!el) return; var r = rowById(el.dataset.id);
		if (e.target.classList.contains('gc-in')) { if (/[\r\n]/.test(e.target.value)) e.target.value = e.target.value.replace(/[\r\n]+/g, ' '); autosize(e.target); r.text = e.target.value; changed(); }
		else if (e.target.classList.contains('gc-color')) { r.color = e.target.value; draw(); saveSoon(); }
		else if (e.target.dataset.o) {
			var k = e.target.dataset.o; if (k === 'an') { setAn(e.target.checked); return; } if (k === 'lab') { r.lab = e.target.checked; r.lx = r.ly = null; r.lz = 0; } else if (k === 'lt') { r.lt = e.target.value; if (r.lt && !r.lab) { r.lab = true; el.querySelector('[data-o=lab]').checked = true; } } else r[k] = +e.target.value;
			draw(); saveSoon();
		}
	});
	boxRows.addEventListener('focusin', function (e) { var el = e.target.closest('.gc-row'); if (!el) return; if (e.target.classList.contains('gc-in')) lastInput = e.target; setActive(+el.dataset.id); });
	boxRows.addEventListener('click', function (e) {
		var el = e.target.closest('.gc-row'); if (!el) return; var r = rowById(el.dataset.id);
		if (e.target.dataset.lx) { var lx = MESEq.tex(r.text, { fns: env.userFns }); if (lx) copyText(lx.one).then(function () { toast('LaTeX copied'); }, function () { toast('Copy failed'); }); return; }
		if (e.target.closest('.gc-opts')) { optOpen = optOpen === r.id ? 0 : r.id; renderRows(); var ob = rowEl(r).querySelector('.gc-opts'); ob.focus({ preventScroll: true }); if (optOpen) rowEl(r).scrollIntoView({ block: 'nearest' }); return; }
		if (e.target.dataset.od) { r.d = +e.target.dataset.od; Array.prototype.forEach.call(el.querySelectorAll('[data-od]'), function (b) { b.setAttribute('aria-pressed', String(b === e.target)); }); draw(); saveSoon(); return; }
		if (e.target.closest('.gc-eye')) { r.show = !r.show; e.target.closest('.gc-eye').setAttribute('aria-pressed', String(r.show)); axPaint(); draw(); scheduleKeys(); saveSoon(); }
		else if (e.target.closest('.gc-del')) {
			rows = rows.filter(function (x) { return x !== r; }); if (!rows.length) addRow('');
			if (activeId === r.id) activeId = rows[rows.length - 1].id;
			renderRows(); changed(true);
		}
	});
	boxRows.addEventListener('keydown', function (e) {
		if (e.key === 'Enter' && e.target.classList.contains('gc-in')) {
			e.preventDefault(); var el = e.target.closest('.gc-row'), r = rowById(el.dataset.id), idx = rows.indexOf(r);
			var w = r.err && askRow(r);
			if (w) {   // words -> equation rows (main_js/mes-ask.js): "graph a sphere with radius 7"
				r.text = w.rows[w.rows.length - 1];
				w.rows.slice(0, -1).forEach(function (t, k) { var pr = addRow(t); rows.splice(rows.length - 1, 1); rows.splice(idx + k, 0, pr); });
				renderRows(); changed(true); toast('Read as: ' + w.said); var ie = rowEl(r) && rowEl(r).querySelector('.gc-in'); if (ie) ie.focus(); return;
			}
			var nr = addRow(''); rows.splice(rows.length - 1, 1); rows.splice(idx + 1, 0, nr); renderRows(); changed(true);
			var inp = rowEl(nr).querySelector('.gc-in'); inp.focus();
		}
	});
	$('gc-add').addEventListener('click', function () { var r = addRow(''); renderRows(); changed(true); rowEl(r).querySelector('.gc-in').focus(); });
	$('gc-clear').addEventListener('click', function () { rows = []; Object.keys(P).forEach(function (k) { delete P[k]; }); pmeta = {}; var r = addRow(''); activeId = r.id; renderRows(); changed(true); rowEl(r).querySelector('.gc-in').focus(); });
	var ex = $('gc-examples'); ex.innerHTML = '<option value="">Examples…</option>' + EXAMPLES.map(function (e, i) { return '<option value="' + i + '">' + e[0] + '</option>'; }).join('');
	ex.addEventListener('change', function () {
		if (ex.value === '') return; var e = EXAMPLES[+ex.value]; ex.value = '';
		rows = []; Object.keys(P).forEach(function (k) { delete P[k]; }); pmeta = {};
		e[1].forEach(function (t) { addRow(t); }); activeId = rows[rows.length - 1].id; renderRows(); homeView(); changed(true);
	});
	$('gc-keys').addEventListener('mousedown', function (e) { if (e.target.closest('button')) e.preventDefault(); });
	$('gc-keys').addEventListener('click', function (e) {
		var b = e.target.closest('button'); if (!b) return;
		var inp = lastInput && document.body.contains(lastInput) ? lastInput : $('gc-rows').querySelector('.gc-in'); if (!inp) return;
		var s = b.dataset.ins, caret = s.indexOf('§'); s = s.replace('§', '');
		var a = inp.selectionStart == null ? inp.value.length : inp.selectionStart, z = inp.selectionEnd == null ? a : inp.selectionEnd;
		inp.value = inp.value.slice(0, a) + s + inp.value.slice(z);
		var p = a + (caret >= 0 ? caret : s.length); inp.focus(); try { inp.setSelectionRange(p, p); } catch (e2) {}
		inp.dispatchEvent(new Event('input', { bubbles: true }));
	});

	/* ---------- sliders ---------- */
	var shownParams = '';
	function renderParams(force) {
		var sig = paramOrder.join(','); if (!force && sig === shownParams) { refreshParamValues(); return; }
		shownParams = sig; var box = $('gc-params');
		if (!paramOrder.length) { box.innerHTML = ''; return; }
		box.innerHTML = '<h3>Sliders</h3>' + paramOrder.map(function (n) {
			var m = pmeta[n];
			return '<div class="gc-param" data-n="' + n + '"><b>' + n + '</b><input type="range" min="' + m.min + '" max="' + m.max + '" step="any" value="' + P[n] + '" aria-label="Value of ' + n + '">' +
				'<input class="gc-num" type="text" inputmode="decimal" value="' + GC.fmtn(P[n]) + '" aria-label="' + n + ' value"><button type="button" class="gc-ibtn gc-play" aria-pressed="' + !!m.play + '" title="Animate" aria-label="Animate ' + n + '">▶</button>' +
				'<div class="gc-lim"><span>min <input class="gc-min" type="text" inputmode="decimal" value="' + m.min + '"></span><span>max <input class="gc-max" type="text" inputmode="decimal" value="' + m.max + '"></span></div></div>';
		}).join('');
	}
	function refreshParamValues() {
		Array.prototype.forEach.call($('gc-params').querySelectorAll('.gc-param'), function (el) {
			var n = el.dataset.n; if (document.activeElement === el.querySelector('.gc-num')) return;
			el.querySelector('input[type=range]').value = P[n]; el.querySelector('.gc-num').value = GC.fmtn(P[n]);
		});
	}
	function setParam(n, v, fromRow) {
		P[n] = v; var m = pmeta[n];
		if (m && m.row && !fromRow) { var r = rowById(m.row); if (r) { r.text = n + ' = ' + GC.fmtn(v); var inp = rowEl(r) && rowEl(r).querySelector('.gc-in'); if (inp && document.activeElement !== inp) { inp.value = r.text; autosize(inp); } r.desc.value = v; updateMsg(r); } }
		draw(); scheduleKeys(); saveSoon();
	}
	$('gc-params').addEventListener('input', function (e) {
		var el = e.target.closest('.gc-param'); if (!el) return; var n = el.dataset.n, m = pmeta[n];
		if (e.target.type === 'range') { var v = parseFloat(e.target.value); el.querySelector('.gc-num').value = GC.fmtn(v); setParam(n, v); }
		else if (e.target.classList.contains('gc-num')) { var v2 = parseFloat(e.target.value); if (isFinite(v2)) { if (v2 < m.min) m.min = v2; if (v2 > m.max) m.max = v2; var rg = el.querySelector('input[type=range]'); rg.min = m.min; rg.max = m.max; rg.value = v2; setParam(n, v2); } }
		else if (e.target.classList.contains('gc-min') || e.target.classList.contains('gc-max')) {
			var lo = parseFloat(el.querySelector('.gc-min').value), hi = parseFloat(el.querySelector('.gc-max').value);
			if (isFinite(lo) && isFinite(hi) && lo < hi) { m.min = lo; m.max = hi; var rg2 = el.querySelector('input[type=range]'); rg2.min = lo; rg2.max = hi; saveSoon(); }
		}
	});
	$('gc-params').addEventListener('click', function (e) {
		var b = e.target.closest('.gc-play'); if (!b) return; var n = b.closest('.gc-param').dataset.n; pmeta[n].play = !pmeta[n].play; b.setAttribute('aria-pressed', String(pmeta[n].play)); b.textContent = pmeta[n].play ? '❚❚' : '▶'; if (pmeta[n].play) startAnim();
	});
	var animOn = false, lastT = 0, dir = {};
	function startAnim() { if (animOn) return; animOn = true; lastT = performance.now(); requestAnimationFrame(tick); }
	function tick(now) {
		var dt = Math.min(0.1, (now - lastT) / 1000); lastT = now; var any = false;
		paramOrder.forEach(function (n) {
			var m = pmeta[n]; if (!m.play) return; any = true;
			var d = dir[n] || 1, span = m.max - m.min, v = P[n] + d * span / 6 * dt;
			if (v > m.max) { v = m.max; dir[n] = -1; } else if (v < m.min) { v = m.min; dir[n] = 1; }
			setParam(n, v);
		});
		refreshParamValues();
		if (any) requestAnimationFrame(tick); else animOn = false;
	}

	/* ---------- canvas / view ---------- */
	var canvas = $('gc-canvas'), stage = $('gc-stage'), ctx = canvas.getContext('2d'), W = 0, H = 0, dpr = 1;
	function resize() {
		var r = stage.getBoundingClientRect(); var nw = Math.max(50, Math.round(r.width)), nh = Math.max(50, Math.round(r.height));
		dpr = Math.min(3, window.devicePixelRatio || 1);
		if (nw === W && nh === H && canvas.width === Math.round(W * dpr)) return;
		if (W && !firstHome) { var f = nw / W; /* keep the scale when the stage is resized */ } W = nw; H = nh;
		canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); draw();
	}
	var firstHome = true;
	function homeScale() { return Math.max(10, Math.min(W || 800, 900) / 20); }
	function homeView() { view = { cx: 0, cy: 0, sx: homeScale(), sy: 0 }; view.sy = view.sx; draw(); saveSoon(); scheduleKeys(); }
	function wx(px) { return view.cx + (px - W / 2) / view.sx; }
	function wy(py) { return view.cy - (py - H / 2) / view.sy; }
	function px(x) { return W / 2 + (x - view.cx) * view.sx; }
	function py(y) { return H / 2 - (y - view.cy) * view.sy; }
	function colors() {
		return (St.pa ? St.pa === 2 : isDark()) ? { dark: 1, bg: '#161618', minor: '#242428', major: St.gw > 1 ? '#4b4b54' : '#37373d', axis: St.b || St.ax > 2 ? '#e8e8ea' : '#9a9aa2', text: St.b ? '#f2f2f4' : '#b8b8c0', ink: '#e8e8ea' } : { bg: '#ffffff', minor: '#eef0f3', major: St.gw > 1 ? '#bcc3cc' : '#d4d8de', axis: St.b || St.ax > 2 ? '#111111' : '#4a5160', text: St.b ? '#111111' : '#4a5160', ink: '#1b1b1b' };
	}
	function inkColor(c) { return colors().dark && (c === '#1b1b1b' || c === '#000000') ? '#e8e8ea' : c; }
	var needDraw = false, moving = false;
	function draw() { if (needDraw) return; needDraw = true; requestAnimationFrame(function () { needDraw = false; render(); }); }
	var markers = [], keyRows = [];

	var FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
	function font(sz, bold) { return (bold ? '700 ' : '') + sz + 'px ' + FONT; }
	/* text with raised powers (GC.pretty); returns its width, draws when x is given */
	function rich(runs, sz, bold, x, y) {
		var w = 0; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
		runs.forEach(function (r) { ctx.font = font(r.up ? sz * 0.7 : sz, bold); if (x != null) ctx.fillText(r.t, x + w, y - (r.up ? sz * 0.38 : 0)); w += ctx.measureText(r.t).width; }); return w;
	}
	function halo(t, x, y, bg) { ctx.lineWidth = Math.max(3, St.fs / 4); ctx.strokeStyle = bg; ctx.lineJoin = 'round'; ctx.strokeText(t, x, y); ctx.fillText(t, x, y); }
	var clear = false;   // a picture without a background
	function drawGrid(c, over) {   // over = the numbers alone, after the curves
		if (!clear && !over) { ctx.fillStyle = c.bg; ctx.fillRect(0, 0, W, H); }
		var room = Math.max(90, St.fs * 5.5), stepX = GC.niceStep(room / view.sx), stepY = GC.niceStep(Math.max(room * 0.8, 70) / view.sy), pi = St.pi ? GC.piStep(Math.max(60, St.fs * 4.5) / view.sx) : null;
		if (pi) stepX = pi * Math.PI;
		function lines(step, scale, horizontal) {
			var lo = horizontal ? wy(H) : wx(0), hi = horizontal ? wy(0) : wx(W);
			var minor = step / 5, i0 = Math.floor(lo / minor), i1 = Math.ceil(hi / minor);
			for (var pass = St.gr > 1 ? 0 : 1; pass < 2; pass++) {
				ctx.beginPath(); ctx.strokeStyle = pass ? c.major : c.minor; ctx.lineWidth = pass ? St.gw : Math.min(1, St.gw);
				for (var i = i0; i <= i1; i++) {
					var isMajor = i % 5 === 0; if ((pass === 1) !== isMajor) continue;
					if (!isMajor && minor * scale < 8) continue;
					var v = i * minor, p = Math.round(horizontal ? py(v) : px(v)) + 0.5;
					if (horizontal) { ctx.moveTo(0, p); ctx.lineTo(W, p); } else { ctx.moveTo(p, 0); ctx.lineTo(p, H); }
				}
				ctx.stroke();
			}
		}
		if (St.gr && !over) { lines(stepX, view.sx, false); lines(stepY, view.sy, true); }
		// axes
		var ax = px(0), ay = py(0), seeX = ay >= 0 && ay <= H, seeY = ax >= 0 && ax <= W, a = St.ax * 2.2 + 5;
		if (St.ax && !over) {
			ctx.strokeStyle = ctx.fillStyle = c.axis; ctx.lineWidth = St.ax; ctx.beginPath();
			if (seeX) { ctx.moveTo(St.ar ? a : 0, ay); ctx.lineTo(W - (St.ar ? a : 0), ay); }
			if (seeY) { ctx.moveTo(ax, St.ar ? a : 0); ctx.lineTo(ax, H - (St.ar ? a : 0)); }
			ctx.stroke();
			if (St.ar) { ctx.beginPath(); [[seeX, W - 1, ay, -1, 0], [seeX, 1, ay, 1, 0], [seeY, ax, 1, 0, 1], [seeY, ax, H - 1, 0, -1]].forEach(function (q) { if (!q[0]) return; var L = a * 1.35, w = a * 0.55; ctx.moveTo(q[1], q[2]); ctx.lineTo(q[1] + q[3] * L + q[4] * w, q[2] + q[4] * L + q[3] * w); ctx.lineTo(q[1] + q[3] * L - q[4] * w, q[2] + q[4] * L - q[3] * w); ctx.closePath(); }); ctx.fill(); }
		}
		// numbers
		if (!St.nu || !over) return; var fs = St.fs, gap = 4 + St.ax / 2, edge = St.ar ? a * 1.6 + fs * 0.5 : 0, topY = St.ti ? titleH() : 0;
		ctx.fillStyle = c.text; ctx.font = font(fs, St.b);
		ctx.textAlign = 'center'; ctx.textBaseline = 'top';
		var ty = Math.min(Math.max(ay + gap, 2), H - fs - 4);
		if (St.ax && seeX) { ctx.strokeStyle = c.axis; ctx.lineWidth = Math.max(1, St.ax * 0.7); }
		for (var i = Math.ceil(wx(0) / stepX); i <= Math.floor(wx(W) / stepX); i++) { if (i === 0) continue; var xx = px(i * stepX); if (edge && (xx < edge || xx > W - edge)) continue; tick(xx, ay, 0, 1, seeX); halo(pi ? GC.piLabel(i, pi) : minus(GC.fmtn(i * stepX)), xx, ty, c.bg); }
		var left = ax < fs * 3.2; ctx.textAlign = left ? 'left' : 'right'; ctx.textBaseline = 'middle';
		var tx = left ? Math.max(ax, 0) + gap + 2 : Math.min(ax, W) - gap - 2;
		for (var j = Math.ceil(wy(H) / stepY); j <= Math.floor(wy(0) / stepY); j++) { if (j === 0) continue; var yy = py(j * stepY); if (yy < Math.max(edge, topY) || yy > H - Math.max(edge, 6)) continue; tick(ax, yy, 1, 0, seeY); halo(minus(GC.fmtn(j * stepY)), tx, yy, c.bg); }
		if (seeX && seeY) { ctx.textAlign = 'right'; ctx.textBaseline = 'top'; halo('0', ax - gap - 1, ay + gap, c.bg); }
		function tick(x, y, dx, dy, on) { if (!on || St.ax < 1 || St.gr > 1 && St.ax < 2) return; var L = 3 + St.ax; ctx.strokeStyle = c.axis; ctx.lineWidth = Math.max(1, St.ax * 0.7); ctx.beginPath(); ctx.moveTo(x - dx * L, y - dy * L); ctx.lineTo(x + dx * L, y + dy * L); ctx.stroke(); }
	}
	function minus(t) { return t.replace(/^-/, '−'); }
	function titleH() { return Math.round(St.fs * 1.45) + 18; }
	/* names of the axes and the title, on top of the curves */
	function drawNames(c) {
		var nx = axName(0), ny = axName(1);
		var fs = St.fs * 1.15, ax = px(0), ay = py(0), off = St.ar ? St.ax * 3 + 10 : 6;
		function box(runs, sz, x, y, al) { var w = rich(runs, sz, true); x = al === 'r' ? x - w : al === 'c' ? x - w / 2 : x; x = Math.max(4, Math.min(W - w - 4, x)); if (!clear) { ctx.globalAlpha = 0.85; ctx.fillStyle = c.bg; ctx.fillRect(x - 3, y - sz * 0.95, w + 6, sz * 1.3); ctx.globalAlpha = 1; } ctx.fillStyle = c.ink; rich(runs, sz, true, x, y); }
		if (nx) { var yb = Math.min(Math.max(ay, 0), H); box(GC.pretty(nx), fs, W - 6, yb - off - fs * 0.3 < fs ? yb + fs * 2.6 : yb - off - fs * 0.3, 'r'); }
		if (ny) { var xl = Math.min(Math.max(ax, 0), W), w = rich(GC.pretty(ny), fs, true); box(GC.pretty(ny), fs, xl + off + 4 + w > W ? xl - off - 4 - w : xl + off + 4, (St.ti ? titleH() : 4) + fs, 'l'); }
		if (St.ti) box([{ t: St.ti }], St.fs * 1.45, W / 2, 8 + St.fs * 1.45, 'c');
	}

	/* labels on the graph: each finds its own free place on the curve, a dragged one stays where it was put */
	var labels = [], spots = {}, cur = null, corner = null;   // corner = the list of equations in a picture
	function note(a, b) { if (cur && a > 0 && a < W && b > 0 && b < H) cur.push(a, b); }
	function drawLabels(c) {
		labels = []; var taken = [];
		function over(b) { var n = 0; taken.forEach(function (t) { var w = Math.min(b.x + b.w, t.x + t.w) - Math.max(b.x, t.x), h = Math.min(b.y + b.h, t.y + t.h) - Math.max(b.y, t.y); if (w > 0 && h > 0) n += w * h; }); return n; }
		if (St.ti) taken.push({ x: 0, y: 0, w: W, h: titleH() }); if (corner) taken.push(corner);
		rows.filter(function (r) { return r.show && r.lab && !r.err && r.desc && !/^(empty|param|error)$/.test(r.desc.kind); }).sort(function (a, b) { return (b.lx != null) - (a.lx != null); }).forEach(function (r) {
			var runs = r.lt ? GC.pretty(r.lt) : GC.pretty(r.text.replace(/\{[^{}]*\}\s*$/, '')), sz = r.lz || St.ls, w = rich(runs, sz, true) + sz * 0.9, h = sz * 1.6, b = { r: r, w: w, h: h }, s = spots[r.id] || [];
			if (r.lx != null) { b.x = px(r.lx) - w / 2; b.y = py(r.ly) - h / 2; if (b.x + w < 0 || b.x > W || b.y + h < 0 || b.y > H) return; }
			else {
				if (r.desc.kind === 'point') s = [px(r.desc.x), py(r.desc.y)]; if (!s.length) return;
				var best = null, bs = Infinity, n = s.length / 2, st = Math.max(1, Math.floor(n / 60)), others = [];
				Object.keys(spots).forEach(function (k) { var q = spots[k], e = Math.max(1, Math.floor(q.length / 2 / 160)); for (var i = 0; i < q.length / 2; i += e) others.push(q[2 * i], q[2 * i + 1]); });
				for (var i = 0; i < n; i += st) [[1, -1], [-1, -1], [1, 1], [-1, 1]].forEach(function (q, k) {
					var t = { x: s[2 * i] + (q[0] > 0 ? 8 : -8 - w), y: s[2 * i + 1] + (q[1] > 0 ? 8 : -8 - h), w: w, h: h }; if (t.x < 4 || t.y < 4 || t.x + w > W - 4 || t.y + h > H - 4) return;
					var sc = over(t) * 5 + k * 2 + Math.abs(t.x + w / 2 - W * 0.72) * 0.05 + Math.abs(t.y + h / 2 - H * 0.35) * 0.05; for (var j = 0; j < others.length; j += 2) if (others[j] > t.x - 3 && others[j] < t.x + w + 3 && others[j + 1] > t.y - 3 && others[j + 1] < t.y + h + 3) sc += 25;
					if (px(0) > t.x && px(0) < t.x + w || py(0) > t.y - St.fs && py(0) < t.y + h) sc += 30; if (sc < bs) { bs = sc; best = t; }
				});
				if (!best) return; b.x = best.x; b.y = best.y;
			}
			taken.push(b); labels.push(b); var col = inkColor(r.color);
			ctx.globalAlpha = 0.9; ctx.fillStyle = c.bg; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(b.x, b.y, w, h, 6); else ctx.rect(b.x, b.y, w, h); if (!clear) ctx.fill(); ctx.globalAlpha = 1;
			if (overLabel === r) { ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.stroke(); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(b.x + w, b.y + h, 5.5, 0, 7); ctx.fill(); ctx.strokeStyle = c.bg; ctx.stroke(); }   // the dot resizes it
			ctx.fillStyle = col; rich(runs, sz, true, b.x + sz * 0.45, b.y + h * 0.7);
		});
	}
	var overLabel = null, lineW = 2.5, lineD = 0;
	function pen(color, dashed) { ctx.strokeStyle = color; ctx.lineWidth = lineW; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; var k = Math.max(1, lineW / 2.5); ctx.setLineDash(lineD === 2 ? [0.1, lineW * 2.4] : lineD === 1 || dashed ? [9 * k, 8 * k] : []); }

	/* the last place that is there between a (there) and b (not): sqrt(9 - x^2) comes down to the axis, instead of stopping a pixel before */
	function edge(there, a, b) { for (var k = 0; k < 40; k++) { var m = (a + b) / 2; if (there(m)) a = m; else b = m; } return a; }
	// y = f(x) with refinement so steep parts stay connected but real jumps (floor, tan) are broken
	function plotFunc(d, color) {
		pen(color); ctx.beginPath();
		var on = false, lastX = 0, lastY = NaN;
		function val(x) { var y = d.f(x); if (d.cond && !d.cond(x, y, 0)) return NaN; return y; }
		function pyOf(y) { var p = py(y); return isFinite(p) && Math.abs(p) < 1e5 ? p : NaN; }
		function seg(x0, p0, x1, p1, depth) {
			if (p0 !== p0 || p1 !== p1) return false;
			if (Math.abs(p1 - p0) <= 2) return true;
			if (depth === 0) return Math.abs(p1 - p0) < 12;
			var xm = (x0 + x1) / 2, pm = pyOf(val(xm));
			if (pm !== pm) return false;
			return seg(x0, p0, xm, pm, depth - 1) && seg(xm, pm, x1, p1, depth - 1);
		}
		function fine(x) { var q = pyOf(val(x)); return q === q; }
		var step = moving ? 2 : 1, gone = null;
		for (var p = 0; p <= W + step; p += step) {
			var x = wx(p), pp = pyOf(val(x));
			if (pp !== pp) { if (on) { var xe = edge(fine, lastX, x), pe = pyOf(val(xe)); if (pe < 0 || pe > H || seg(lastX, lastY, xe, pe, moving ? 0 : 14)) ctx.lineTo(px(xe), pe); } on = false; lastY = NaN; gone = x; continue; }
			if (!on && gone != null) { var xs = edge(fine, x, gone), ps = pyOf(val(xs)); if (ps < 0 || ps > H || seg(xs, ps, x, pp, moving ? 0 : 14)) { ctx.moveTo(px(xs), ps); ctx.lineTo(p, pp); on = true; lastX = x; lastY = pp; gone = null; continue; } }
			gone = null;
			if (on && lastY === lastY) {
				if (seg(lastX, lastY, x, pp, moving ? 0 : 7)) ctx.lineTo(p, pp);
				else { ctx.moveTo(p, pp); }
			} else ctx.moveTo(p, pp);
			on = true; lastX = x; lastY = pp; if (p % 6 === 0) note(p, pp);
		}
		ctx.stroke();
	}
	function plotXFunc(d, color) {
		pen(color); ctx.beginPath(); var on = false, gone = null;
		function at(y) { var x = d.f(y); if (d.cond && !d.cond(x, y, 0)) return NaN; var q = px(x); return isFinite(q) && Math.abs(q) <= 1e5 ? q : NaN; }
		function fine(y) { var q = at(y); return q === q; }
		for (var p = 0; p <= H + 1; p += 1) {
			var y = wy(p), q = at(y); if (q !== q) { if (on) { var ye = edge(fine, wy(p - 1), y); ctx.lineTo(at(ye), py(ye)); } on = false; gone = y; continue; }
			if (!on && gone != null) { var ys = edge(fine, y, gone); ctx.moveTo(at(ys), py(ys)); on = true; } gone = null;
			if (on) ctx.lineTo(q, p); else ctx.moveTo(q, p); on = true; if (p % 6 === 0) note(q, p);
		}
		ctx.stroke();
	}
	function plotParam(d, color, polar) {
		var lo = d.tRange && d.tRange.lo != null ? d.tRange.lo : 0, hi = d.tRange && d.tRange.hi != null ? d.tRange.hi : 2 * Math.PI;
		if (!(hi > lo)) return;
		var n = moving ? 800 : 4000, on = false, gone = null; pen(color); ctx.beginPath();
		function at(t) {
			var X, Y; if (polar) { var r = d.r(t); X = r * Math.cos(t); Y = r * Math.sin(t); } else { X = d.fx(0, 0, t); Y = d.fy(0, 0, t); }
			if (d.cond && !d.cond(X, Y, t)) return null; var a = px(X), b = py(Y); return isFinite(a) && isFinite(b) && Math.abs(a) <= 1e5 && Math.abs(b) <= 1e5 ? [a, b] : null;
		}
		for (var i = 0; i <= n; i++) {
			var t = lo + (hi - lo) * i / n, q = at(t), e;
			if (!q) { if (on) { e = at(edge(at, t - (hi - lo) / n, t)); if (e) ctx.lineTo(e[0], e[1]); } on = false; gone = t; continue; }
			if (!on && gone != null) { e = at(edge(at, t, gone)); if (e) { ctx.moveTo(e[0], e[1]); on = true; } } gone = null;
			if (on) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); on = true; if (i % 12 === 0) note(q[0], q[1]);
		}
		ctx.stroke();
	}
	// implicit curve f(x,y)=0 by marching squares
	function gridValues(fn, cs, cond) {
		var nx = Math.ceil(W / cs) + 1, ny = Math.ceil(H / cs) + 1, v = new Float64Array(nx * ny);
		for (var j = 0; j < ny; j++) { var y = wy(j * cs); for (var i = 0; i < nx; i++) { var x = wx(i * cs), q = fn(x, y); if (cond && !cond(x, y, 0)) q = NaN; v[j * nx + i] = q; } }
		return { v: v, nx: nx, ny: ny };
	}
	function marching(fn, color, cond, dashed) {
		var cs = moving ? 6 : 3, g = gridValues(fn, cs, cond), v = g.v, nx = g.nx, ny = g.ny;
		var path = [];
		function lerp(a, b, fa, fb) { var t = fa / (fa - fb); return a + (b - a) * t; }
		for (var j = 0; j < ny - 1; j++) for (var i = 0; i < nx - 1; i++) {
			var a = v[j * nx + i], b = v[j * nx + i + 1], c = v[(j + 1) * nx + i + 1], d = v[(j + 1) * nx + i];
			if (a !== a || b !== b || c !== c || d !== d) continue;
			var idx = (a > 0 ? 8 : 0) | (b > 0 ? 4 : 0) | (c > 0 ? 2 : 0) | (d > 0 ? 1 : 0);
			if (idx === 0 || idx === 15) continue;
			if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(d)) > 1e8) continue;
			var x0 = i * cs, y0 = j * cs, x1 = x0 + cs, y1 = y0 + cs;
			var T = [lerp(x0, x1, a, b), y0], R = [x1, lerp(y0, y1, b, c)], B = [lerp(x0, x1, d, c), y1], L = [x0, lerp(y0, y1, a, d)];
			var segs;
			switch (idx) {
				case 1: case 14: segs = [[L, B]]; break; case 2: case 13: segs = [[B, R]]; break; case 3: case 12: segs = [[L, R]]; break;
				case 4: case 11: segs = [[T, R]]; break; case 6: case 9: segs = [[T, B]]; break; case 7: case 8: segs = [[L, T]]; break;
				case 5: segs = [[L, T], [B, R]]; break; case 10: segs = [[L, B], [T, R]]; break;
			}
			segs.forEach(function (s) { path.push(s[0][0], s[0][1], s[1][0], s[1][1]); });
		}
		for (var m = 0; m < path.length; m += 20) note(path[m], path[m + 1]);
		pen(color, dashed); ctx.beginPath(); if (lineD || dashed) chain(path); else for (var q = 0; q < path.length; q += 4) { ctx.moveTo(path[q], path[q + 1]); ctx.lineTo(path[q + 2], path[q + 3]); }
		ctx.stroke(); ctx.setLineDash([]);
	}
	/* the little pieces one after the other, or dashes cannot be seen */
	function chain(p) {
		var at = {}, n = p.length / 4, used = new Uint8Array(n), key = function (x, y) { return Math.round(x * 20) + ',' + Math.round(y * 20); };
		for (var i = 0; i < n; i++) for (var e = 0; e < 2; e++) { var k = key(p[4 * i + 2 * e], p[4 * i + 2 * e + 1]); (at[k] = at[k] || []).push(i); }
		function next(x, y) { var l = at[key(x, y)] || []; for (var i = 0; i < l.length; i++) if (!used[l[i]]) return l[i]; return -1; }
		function walk(x, y) { var out = [], i; while ((i = next(x, y)) >= 0) { used[i] = 1; var o = key(p[4 * i], p[4 * i + 1]) === key(x, y) ? 2 : 0; x = p[4 * i + o]; y = p[4 * i + o + 1]; out.push([x, y]); } return out; }
		for (var s = 0; s < n; s++) { if (used[s]) continue; used[s] = 1; var a = walk(p[4 * s], p[4 * s + 1]).reverse(), b = walk(p[4 * s + 2], p[4 * s + 3]); a.concat([[p[4 * s], p[4 * s + 1]], [p[4 * s + 2], p[4 * s + 3]]], b).forEach(function (q, i) { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); }
	}
	var shade = document.createElement('canvas');
	function plotIneq(d, color, fill) {
		var cs = moving ? 4 : 2, al = Math.round(fill * 2.55), inside = [], w = Math.ceil(W / cs), h = Math.ceil(H / cs); shade.width = w; shade.height = h;
		var sctx = shade.getContext('2d'), img = sctx.createImageData(w, h), data = img.data, rgb = parseInt(color.slice(1), 16), R = rgb >> 16 & 255, G = rgb >> 8 & 255, B = rgb & 255;
		for (var j = 0; j < h; j++) { var y = wy(j * cs); for (var i = 0; i < w; i++) { var x = wx(i * cs); var ok = d.test(x, y); if (ok && d.cond && !d.cond(x, y, 0)) ok = false; if (ok) { var k = (j * w + i) * 4; data[k] = R; data[k + 1] = G; data[k + 2] = B; data[k + 3] = al; if (cur && i % 24 === 0 && j % 24 === 0) inside.push(i * cs, j * cs); } } }
		for (var q = 0; q < inside.length; q += 2) note(inside[q], inside[q + 1]);
		sctx.putImageData(img, 0, 0); ctx.imageSmoothingEnabled = false; ctx.drawImage(shade, 0, 0, w * cs, h * cs); ctx.imageSmoothingEnabled = true;
		d.bounds.forEach(function (b) { marching(b, color, null, d.strict); });
	}
	function plotPoint(d, color, c, named) {
		var a = px(d.x), b = py(d.y); if (!isFinite(a) || !isFinite(b)) return;
		ctx.fillStyle = color; ctx.beginPath(); ctx.arc(a, b, lineW * 2.2, 0, 6.2832); ctx.fill(); if (named) return;
		ctx.fillStyle = c.ink; ctx.font = font(St.fs, St.b); ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText('(' + GC.fmtn(d.x) + ', ' + GC.fmtn(d.y) + ')', a + 8, b - 6);
	}

	function render() { if (!W) return; if (typing) placeType(); paint(true); }
	function paint(live) {
		var c = colors(); spots = {};
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); ctx.setLineDash([]); ctx.lineCap = 'butt';
		drawGrid(c);
		rows.forEach(function (r) {
			if (!r.show || !r.desc) return; var d = r.desc, col = inkColor(r.color); cur = spots[r.id] = []; lineW = r.w || St.lw; lineD = r.d;
			try {
				if (d.kind === 'func') plotFunc(d, col); else if (d.kind === 'xfunc') plotXFunc(d, col);
				else if (d.kind === 'parametric') plotParam(d, col, false); else if (d.kind === 'polar') plotParam(d, col, true);
				else if (d.kind === 'implicit') marching(d.f, col, d.cond, false); else if (d.kind === 'ineq') plotIneq(d, col, r.f == null ? St.sh : r.f); else if (d.kind === 'point') plotPoint(d, col, c, r.lab);
			} catch (e) { /* a row that throws at draw time just does not draw */ }
			ctx.setLineDash([]); cur = null;
		});
		// key point markers + trace dot
		if (St.kp) markers.forEach(function (m) { var a = px(m.x), b = py(m.y); if (a < -10 || a > W + 10 || b < -10 || b > H + 10) return; ctx.beginPath(); ctx.arc(a, b, Math.max(5, St.lw * 1.6), 0, 6.2832); ctx.fillStyle = c.bg; ctx.fill(); ctx.lineWidth = Math.max(2.5, St.lw * 0.8); ctx.strokeStyle = inkColor(m.color); ctx.stroke(); });
		drawGrid(c, true); drawNames(c); drawLabels(c);
		if (live && openP === 'tab' && tabAt != null) { ctx.save(); ctx.setLineDash([4, 4]); ctx.lineWidth = 1; ctx.strokeStyle = c.dark ? '#cfd6e2' : '#555'; ctx.beginPath(); ctx.moveTo(px(tabAt), 0); ctx.lineTo(px(tabAt), H); ctx.stroke(); ctx.restore(); tabRows().forEach(function (r) { var y = tabVal(r, tabAt); if (!isFinite(y)) return; ctx.beginPath(); ctx.arc(px(tabAt), py(y), Math.max(6, St.lw * 1.8), 0, 6.2832); ctx.fillStyle = inkColor(r.color); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = c.bg; ctx.stroke(); }); }
		if (live && trace) { ctx.beginPath(); ctx.arc(px(trace.x), py(trace.y), 4.5, 0, 6.2832); ctx.fillStyle = inkColor(trace.color); ctx.fill(); }
	}

	/* ---------- key points ---------- */
	var keyTimer;
	function scheduleKeys() { clearTimeout(keyTimer); keyTimer = setTimeout(computeKeys, 140); }
	function computeKeys() {
		if (openP === 'tab') tabPaint();
		markers = []; var r = rowById(activeId), card = $('gc-kp');
		if (!r || !r.desc || r.desc.kind !== 'func' || !r.show || r.err) { card.hidden = true; draw(); return; }
		var others = rows.filter(function (o) { return o !== r && o.show && o.desc && o.desc.kind === 'func' && !o.err; }).map(function (o) { return { f: o.desc.f, label: 'row ' + (rows.indexOf(o) + 1) }; });
		var f = r.desc.f; if (r.desc.cond) { var raw = f, cd = r.desc.cond; f = function (x) { var y = raw(x); return cd(x, y, 0) ? y : NaN; }; others = others.map(function (o) { return o; }); }
		var pts = [];
		try { pts = GC.keyPoints(f, others, wx(0), wx(W), Math.min(2400, W * 2)); } catch (e) {}
		var ex0 = 1e-7 * W / view.sx, ey0 = 1e-7 * H / view.sy; pts = pts.slice(0, 40); pts.forEach(function (p) { if (Math.abs(p.x) < ex0) p.x = 0; if (Math.abs(p.y) < ey0) p.y = 0; p.color = r.color; markers.push(p); });
		var tb = $('gc-kp-table').querySelector('tbody');
		tb.innerHTML = pts.length ? pts.map(function (p) { return '<tr><td>' + p.type + '</td><td>' + GC.fmtn(p.x) + '</td><td>' + GC.fmtn(p.y) + '</td></tr>'; }).join('') : '<tr><td colspan="3" style="text-align:left;">No zeros, extremes or intersections in view.</td></tr>';
		$('gc-kp-name').textContent = r.text.trim().slice(0, 40); card.hidden = false; draw();
	}

	/* ---------- interaction ---------- */
	var trace = null, pointers = {}, drag = null, pinch = null, movingTimer;
	function setMoving() { moving = true; clearTimeout(movingTimer); movingTimer = setTimeout(function () { moving = false; draw(); scheduleKeys(); saveSoon(); }, 140); }
	function localPos(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
	function zoomAt(f, p, ax, ay) {
		var X = wx(p.x), Y = wy(p.y);
		if (ax !== false) { view.sx = Math.min(1e7, Math.max(1e-5, view.sx * f)); view.cx = X - (p.x - W / 2) / view.sx; }
		if (ay !== false) { view.sy = Math.min(1e7, Math.max(1e-5, view.sy * f)); view.cy = Y + (p.y - H / 2) / view.sy; }
		setMoving(); draw();
	}
	canvas.addEventListener('pointerdown', function (e) {
		canvas.setPointerCapture(e.pointerId); var p = localPos(e); pointers[e.pointerId] = p; canvas.focus({ preventScroll: true });
		var ids = Object.keys(pointers);
		var G = ids.length === 1 ? handleAt(p, e.pointerType) : null; if (G) { labDrag = { r: G.r, size: G.r.lz || St.ls, w: G.w, h: G.h, l: G.x, t: G.y, x: p.x, y: p.y, moved: false }; return; }
		var L = ids.length === 1 ? labelAt(p) : null; if ((L && L.r) !== overLabel && (L || overLabel)) { overLabel = L ? L.r : null; draw(); } if (L) { labDrag = { r: L.r, dx: L.x + L.w / 2 - p.x, dy: L.y + L.h / 2 - p.y, x: p.x, y: p.y, moved: false }; return; }
		if (ids.length === 1) drag = { x: p.x, y: p.y, cx: view.cx, cy: view.cy };
		else if (ids.length === 2) { var a = pointers[ids[0]], b = pointers[ids[1]]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), sx: view.sx, sy: view.sy }; drag = null; }
	});
	canvas.addEventListener('pointermove', function (e) {
		var p = localPos(e);
		if (labDrag && pointers[e.pointerId]) {
			if (!labDrag.moved && Math.hypot(p.x - labDrag.x, p.y - labDrag.y) < 5) return; labDrag.moved = true;
			if (labDrag.size) { var q = labDrag, z = grown(q, p.x - q.x, p.y - q.y); q.r.lz = z; z /= q.size; q.r.lx = wx(q.l + q.w * z / 2); q.r.ly = wy(q.t + q.h * z / 2); overLabel = q.r; draw(); return; }   // its top left corner stays where it is
			labDrag.r.lx = wx(p.x + labDrag.dx); labDrag.r.ly = wy(p.y + labDrag.dy); overLabel = labDrag.r; draw(); return;
		}
		if (pointers[e.pointerId]) {
			pointers[e.pointerId] = p; var ids = Object.keys(pointers);
			if (ids.length === 2 && pinch) {
				var a = pointers[ids[0]], b = pointers[ids[1]], mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, f = Math.hypot(a.x - b.x, a.y - b.y) / pinch.d;
				var X = wx(mid.x), Y = wy(mid.y); view.sx = pinch.sx * f; view.sy = pinch.sy * f; view.cx = X - (mid.x - W / 2) / view.sx; view.cy = Y + (mid.y - H / 2) / view.sy; setMoving(); draw();
			} else if (drag) { view.cx = drag.cx - (p.x - drag.x) / view.sx; view.cy = drag.cy + (p.y - drag.y) / view.sy; setMoving(); draw(); }
			return;
		}
		hover(p);
	});
	function endPointer(e) { if (labDrag) { var l = labDrag; labDrag = null; pointers = {}; if (l.moved) saveSoon(); else if (e.type === 'pointerup' && !l.size) typeLabel(l.r); return; } delete pointers[e.pointerId]; var ids = Object.keys(pointers); pinch = null; if (ids.length === 1) { var q = pointers[ids[0]]; drag = { x: q.x, y: q.y, cx: view.cx, cy: view.cy }; } else drag = null; }
	canvas.addEventListener('pointerup', endPointer); canvas.addEventListener('pointercancel', endPointer);
	canvas.addEventListener('pointerleave', function (e) { trace = null; if (!labDrag && e.pointerType === 'mouse') overLabel = null;   // a finger leaves at once: the dot stays for the next touch
		 $('gc-tip').hidden = true; $('gc-readout').textContent = ''; draw(); });
	canvas.addEventListener('wheel', function (e) {
		e.preventDefault(); var by = e.shiftKey && !e.deltaY ? e.deltaX : e.deltaY, f = Math.exp(-by * (e.ctrlKey ? 0.01 : 0.0016)); if (by) zoomAt(f, localPos(e), e.altKey ? false : true, e.shiftKey ? false : true);
	}, { passive: false });
	canvas.addEventListener('dblclick', function (e) { var G = handleAt(localPos(e), 'mouse'); if (G) { G.r.lz = 0; draw(); saveSoon(); return; } if (labelAt(localPos(e))) return; zoomAt(1.6, localPos(e)); });
	canvas.addEventListener('keydown', function (e) {
		var k = e.key, step = 0.1;
		if (k === 'ArrowLeft') view.cx -= W * step / view.sx; else if (k === 'ArrowRight') view.cx += W * step / view.sx;
		else if (k === 'ArrowUp') view.cy += H * step / view.sy; else if (k === 'ArrowDown') view.cy -= H * step / view.sy; else return;   // the other keys: MESHelp
		e.preventDefault(); setMoving(); draw();
	});
	/* labels: drag to move, click to change the words */
	var labDrag = null, typing = null;
	function handleAt(p, how) { var b = labels.filter(function (q) { return q.r === overLabel; })[0]; return b && Math.hypot(p.x - b.x - b.w, p.y - b.y - b.h) < (how === 'touch' ? 20 : 10) ? b : null; }
	/* the size after pulling the corner by (x, y): how far it went along the label's diagonal */
	function grown(q, x, y) { return Math.round(Math.max(8, Math.min(96, q.size * (1 + (x * q.w + y * q.h) / (q.w * q.w + q.h * q.h)))) * 2) / 2; }
	function labelAt(p) { for (var i = labels.length - 1; i >= 0; i--) { var b = labels[i]; if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return b; } return null; }
	function placeType() { var b = labels.filter(function (q) { return q.r === typing; })[0], t = $('gc-type'); if (!b) return; var w = Math.min(W - 8, 260); t.style.width = w + 'px'; t.style.left = Math.max(4, Math.min(W - w - 4, b.x)) + 'px'; t.style.top = Math.max(4, Math.min(H - 44, b.y - 4)) + 'px'; }
	function typeLabel(r) { typing = r; var t = $('gc-type'); t.value = r.lt || r.text; t.hidden = false; placeType(); setTimeout(function () { t.focus(); t.select(); }, 0); }
	function typeEnd(keep) { var r = typing, t = $('gc-type'); if (!r) return; typing = null; t.hidden = true; if (keep) { var v = t.value.trim(); if (!v) r.lab = false; r.lt = v === r.text.trim() ? '' : v; if (optOpen === r.id) renderRows(); saveSoon(); } draw(); }
	$('gc-type').addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); typeEnd(true); } else if (e.key === 'Escape') { e.preventDefault(); typeEnd(false); } });
	$('gc-type').addEventListener('blur', function () { typeEnd(true); });
	function hover(p) {
		var G = handleAt(p, 'mouse'), L = G || labelAt(p); canvas.style.cursor = G ? 'nwse-resize' : L ? 'move' : ''; if ((L && L.r) !== overLabel) { overLabel = L ? L.r : null; draw(); }
		var x = wx(p.x), y = wy(p.y), txt = '(' + GC.fmtn(x) + ', ' + GC.fmtn(y) + ')';
		var r = rowById(activeId); trace = null;
		if (r && r.show && r.desc && r.desc.kind === 'func' && !r.err) { var fy = r.desc.f(x); if (r.desc.cond && !r.desc.cond(x, fy, 0)) fy = NaN; if (isFinite(fy)) { trace = { x: x, y: fy, color: r.color }; var hd = GC.headOf(r.text); txt += '   ' + (hd ? hd[1] + '(' + hd[0] + ')' : 'f(x)') + ' = ' + GC.fmtn(fy); } }
		$('gc-readout').textContent = txt;
		var best = null, bd = 12;
		markers.forEach(function (m) { var d = Math.hypot(px(m.x) - p.x, py(m.y) - p.y); if (d < bd) { bd = d; best = m; } });
		var tip = $('gc-tip');
		if (best) { tip.hidden = false; tip.style.left = px(best.x) + 'px'; tip.style.top = py(best.y) + 'px'; tip.textContent = best.type + ': (' + GC.fmtn(best.x) + ', ' + GC.fmtn(best.y) + ')'; trace = null; } else tip.hidden = true;
		draw();
	}

	/* ---------- toolbar ---------- */
	$('gc-zin').addEventListener('click', function () { zoomAt(1.4, { x: W / 2, y: H / 2 }); });
	$('gc-zout').addEventListener('click', function () { zoomAt(1 / 1.4, { x: W / 2, y: H / 2 }); });
	$('gc-home').addEventListener('click', homeView);
	$('gc-sq').addEventListener('click', function () { view.sy = view.sx; draw(); saveSoon(); scheduleKeys(); });
	function setDeg() { M.deg = deg; $('gc-deg').textContent = deg ? 'Deg' : 'Rad'; $('gc-deg').setAttribute('aria-pressed', String(deg)); }
	$('gc-deg').addEventListener('click', function () { deg = !deg; setDeg(); draw(); scheduleKeys(); saveSoon(); });
	/* ---------- panels over the graph: Format, Picture, Share, My graphs (one at a time, inside what fills the window) ---------- */
	var panel = $('gc-panel'), openP = '';
	function closePanel() { if (!openP) return false; var b = $('gc-' + openP); openP = ''; panel.hidden = true; ['fmt', 'tab', 'png', 'link', 'mine'].forEach(function (k) { $('gc-' + k).setAttribute('aria-expanded', 'false'); }); if (panel.contains(document.activeElement) && b) b.focus({ preventScroll: true }); return true; }
	function closeTop() { if (typing) { typeEnd(false); return true; } return closePanel(); }
	function openPanel(k, title, html) {
		if (openP === k) { closePanel(); return false; } closePanel(); openP = k; $('gc-' + k).setAttribute('aria-expanded', 'true');
		panel.className = 'gc-panel gc-p-' + k; panel.setAttribute('aria-label', title); panel.innerHTML = '<div class="gc-phead"><b>' + title + '</b><button type="button" class="gc-x" aria-label="Close" title="Close (Esc)">&#10005;</button></div><div class="gc-pbody">' + html + '</div>'; panel.hidden = false;
		panel.querySelector('.gc-x').onclick = closePanel; return true;
	}
	function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

	/* your own words on the picture, mes.fm/2d to begin with (main_js/graph-mark.js) */
	var mark = window.MESMark ? MESMark.make({ stage: $('gc-stage'), text: 'mes.fm/2d', say: toast, get: function () { return St; }, set: setMark }) : null;
	function setMark(o, done) { St = GC.styleOf(Object.assign({}, St, o)); if (done !== false) { fmtPaint(); saveSoon(); } }
	if (window.MESColors) MESColors.attach(panel, 'input[data-k=mc]', { home: layoutEl, first: ['#e11d48'].concat(GC.PALETTE) });
	/* Format: how the whole graph looks */
	var LOOKS = [['Normal', {}], ['Presentation', { ax: 4, fs: 22, b: 1, lw: 6, ls: 26, gw: 1.5, gr: 1, sh: 32, ar: 1 }], ['Textbook', { ax: 2, fs: 15, gr: 0, ar: 1, lw: 2.5, ls: 17, xn: 'x', yn: 'y', kp: 0 }], ['Clean', { ax: 1.5, fs: 14, gr: 0, kp: 0, lw: 3.5 }]];
	function seg(k, L) { return '<div class="gc-seg" role="group" data-k="' + k + '">' + L.map(function (a) { return '<button type="button" data-v="' + a[0] + '">' + a[1] + '</button>'; }).join('') + '</div>'; }
	function sl(k, name, st) { var d = GC.STYLE[k]; return '<label class="gc-sl">' + name + '<input type="range" data-k="' + k + '" min="' + d[1] + '" max="' + d[2] + '" step="' + st + '"><output></output></label>'; }
	function ck(k, name) { return '<label class="gc-ck"><input type="checkbox" data-k="' + k + '"> ' + name + '</label>'; }
	function tx(k, name, ph) { return '<label class="gc-tx">' + name + '<input type="text" data-k="' + k + '" maxlength="120" placeholder="' + ph + '"></label>'; }
	$('gc-fmt').onclick = function () {
		if (!openPanel('fmt', 'Format', '<div class="gc-looks">' + LOOKS.map(function (l, i) { return '<button type="button" data-look="' + i + '">' + l[0] + '</button>'; }).join('') + '</div>' +
			'<h4>Lines and labels</h4>' + sl('lw', 'Thickness', 0.5) + '<label class="gc-ck"><input type="checkbox" data-all="1"> Label every equation</label>' + sl('ls', 'Label size', 1) + '<p class="gc-small">Drag a label to move it, its corner dot to resize it (double-click the dot: normal size), click it to change the words. &#9881; beside an equation changes only that one.</p>' +
			'<h4>Axes</h4>' + sl('ax', 'Thickness', 0.5) + ck('ar', 'Arrows at the ends') + tx('xn', 'Name of x', 'x, time (s) &hellip;') + tx('yn', 'Name of y', 'y, height (m) &hellip;') + ck('an', 'Names from the equation: s(t) gives t and s') +
			'<h4>Numbers</h4>' + ck('nu', 'Show') + sl('fs', 'Size', 1) + ck('b', 'Bold') + ck('pi', 'Count x in &pi; (&pi;/2, &pi;, 2&pi;)') +
			'<h4>Grid and background</h4>' + seg('gr', [[2, 'Fine'], [1, 'Main lines'], [0, 'None']]) + sl('gw', 'Thickness', 0.5) + seg('pa', [[0, 'Like the page'], [1, 'White'], [2, 'Dark']]) +
			(mark ? mark.fields(ck, tx, sl) : '') + '<h4>More</h4>' + tx('ti', 'Title', 'over the graph') + sl('sh', 'Shading', 1) + ck('kp', 'Dots at zeros, tops and crossings') + '<div class="gc-acts"><button type="button" class="tu-btn tu-btn--ghost gc-reset" data-reset="1">Reset to defaults</button></div><p class="gc-small">Your equations, colours and labels stay.</p>')) return;
		fmtPaint();
	};
	function fmtPaint() {
		if (mark) mark.paint();
		if (openP !== 'fmt') return;
		Array.prototype.forEach.call(panel.querySelectorAll('input[data-k]'), function (i) { var v = St[i.dataset.k]; if (i.type === 'checkbox') i.checked = !!v; else if (i.type === 'color') mark.show(panel); else if (document.activeElement !== i || i.type === 'range') i.value = v; if (i.type === 'range') i.nextElementSibling.textContent = v + (i.dataset.k === 'sh' ? '%' : ''); });
		Array.prototype.forEach.call(panel.querySelectorAll('.gc-seg'), function (g) { Array.prototype.forEach.call(g.children, function (b) { b.setAttribute('aria-pressed', String(+b.dataset.v === St[g.dataset.k])); }); });
		var L = rows.filter(function (r) { return r.text.trim() && r.desc && r.desc.kind !== 'param'; }), a = panel.querySelector('[data-all]'), n = L.filter(function (r) { return r.lab; }).length; a.checked = n > 0 && n === L.length; a.indeterminate = n > 0 && n < L.length;
		Array.prototype.forEach.call(panel.querySelectorAll('[data-look]'), function (b) { var s = GC.styleOf(LOOKS[+b.dataset.look][1]); b.setAttribute('aria-pressed', String(Object.keys(s).every(function (k) { return k === 'ti' || k === 'xn' || k === 'yn' || k === 'pi' || k === 'pa' || k === 'an' || /^m[ktsxyc]$/.test(k) || s[k] === St[k]; }))); });
	}
	function styled() { axPaint(); fmtPaint(); draw(); saveSoon(); if (optOpen) renderRows(); }
	panel.addEventListener('input', function (e) {
		var i = e.target; if (openP !== 'fmt') return; var mv = mark && mark.value(i); if (mv) { setMark(mv); return; }
		if (i.dataset.all) { rows.forEach(function (r) { r.lab = i.checked && r.desc && r.desc.kind !== 'param'; if (!r.lab) { r.lx = r.ly = null; r.lz = 0; } }); styled(); return; }
		if (!i.dataset.k) return; var v = {}; Object.keys(St).forEach(function (k) { v[k] = St[k]; }); v[i.dataset.k] = i.type === 'checkbox' ? +i.checked : i.value; St = GC.styleOf(v); styled();
	});
	panel.addEventListener('click', function (e) {
		var b = e.target.closest('button'); if (!b || openP !== 'fmt') return;
		if (b.dataset.reset) { if (saveTimer) saveNow(); rows.forEach(function (r) { r.w = r.d = r.lz = 0; r.f = null; }); St = GC.styleOf({ mt: St.mt, mc: St.mc }); styled(); toast('Back to the default look. Undo brings yours back.'); return; }
		if (b.dataset.look) { var o = Object.assign({}, LOOKS[+b.dataset.look][1]); ['ti', 'xn', 'yn', 'pi', 'pa'].forEach(function (k) { if (St[k]) o[k] = St[k]; }); ['an', 'mk', 'mt', 'ms', 'mx', 'my', 'mc'].forEach(function (k) { o[k] = St[k]; }); St = GC.styleOf(o); styled(); }
		else if (b.dataset.v) { St = GC.styleOf(Object.assign({}, St, (function () { var q = {}; q[b.parentNode.dataset.k] = +b.dataset.v; return q; })())); styled(); }
	});

	/* Picture: what it will look like, before it is saved. The graph is drawn anew at the size asked for (never a stretched copy). */
	var pic = { size: 'as', bg: 'page', eq: false, x: 2 }, picUrl = '', picBlob = null; try { pic = Object.assign(pic, JSON.parse(localStorage.getItem('mes-graph2d:pic') || '{}')); } catch (e) {}
	var SIZES = { as: ['As on the screen', 0, 0], wide: ['Slide 16:9', 1920, 1080], square: ['Square', 1080, 1080], page: ['Document 4:3', 1600, 1200], tall: ['Phone 9:16', 1080, 1920] };
	function picture(o) {
		var z = SIZES[o.size] || SIZES.as, keep = { W: W, H: H, dpr: dpr, ctx: ctx, v: view, st: St, tr: trace, m: moving, o: overLabel, l: labels }, w = z[1] || W * 2, h = z[2] || H * 2;
		var k = z[1] ? Math.min(w / W, h / H) : 2; if (z[1]) k = Math.max(k, Math.min(w, h) / 620);   // text keeps a sensible size on any shape
		var cv = document.createElement('canvas'), m = Math.min(o.x || 1, 8000 / Math.max(w, h)); cv.width = Math.round(w * m); cv.height = Math.round(h * m);
		try {
			ctx = cv.getContext('2d'); W = w / k; H = h / k; dpr = k * m; trace = null; overLabel = null; moving = false; clear = o.bg === 'none';
			var f = Math.min(W / keep.W, H / keep.H); view = { cx: keep.v.cx, cy: keep.v.cy, sx: keep.v.sx * f, sy: keep.v.sy * f };
			if (o.bg !== 'page') St = Object.assign({}, St, { pa: o.bg === 'dark' ? 2 : 1 });
			corner = o.eq ? list(true) : null; paint(false); if (corner) list(); if (mark) mark.draw(ctx, W, H);
		} finally { W = keep.W; H = keep.H; dpr = keep.dpr; ctx = keep.ctx; view = keep.v; St = keep.st; trace = keep.tr; moving = keep.m; overLabel = keep.o; labels = keep.l; clear = false; corner = null; }
		return cv;
		function list(measure) {   // the equations in a corner, each with its colour
			var L = rows.filter(function (r) { return r.show && !r.err && r.desc && !/^(empty|error|param)$/.test(r.desc.kind); }), c = colors(), sz = Math.max(13, St.fs * 1.05), lh = sz * 1.6; if (!L.length) return null;
			var T = L.map(function (r) { var im = !r.lt && window.MESEq && MESEq.imageOf(r.text, { color: c.ink }), t = GC.pretty(r.lt || r.text); return { t: t, im: im, w: im ? im.w * sz * 1.12 : rich(t, sz, St.b), h: Math.max(lh, im ? im.h * sz * 1.12 + sz * 0.6 : 0) }; }), at = 0;
			var bw = Math.max.apply(0, T.map(function (t) { return t.w; })) + sz * 3, bh = T.reduce(function (a, t) { return a + t.h; }, sz * 0.7), x = 10, y = 10 + (St.ti ? titleH() : 0); if (measure) return { x: x, y: y, w: bw, h: bh };
			ctx.globalAlpha = 0.92; ctx.fillStyle = c.bg; ctx.fillRect(x, y, bw, bh); ctx.globalAlpha = 1; ctx.strokeStyle = c.major; ctx.lineWidth = 1; ctx.strokeRect(x, y, bw, bh);
			L.forEach(function (r, i) { var q = T[i], mid = y + sz * 0.35 + at + q.h / 2, yy = mid + sz * 0.35; at += q.h; lineW = Math.min(6, r.w || St.lw); lineD = r.d; pen(inkColor(r.color)); ctx.beginPath(); ctx.moveTo(x + sz * 0.6, yy - sz * 0.35); ctx.lineTo(x + sz * 1.9, yy - sz * 0.35); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = c.ink; if (q.im) ctx.drawImage(q.im.img, x + sz * 2.3, mid - q.im.h * sz * 0.56, q.w, q.im.h * sz * 1.12); else rich(q.t, sz, St.b, x + sz * 2.3, yy); });
		}
	}
	function fileName(ext) { var r = rows.filter(function (q) { return q.text.trim(); })[0], n = (St.ti || (r && r.text) || 'graph').replace(/[^\p{L}\p{N}=+.\-]+/gu, ' ').trim().slice(0, 50); return 'Graph ' + (n || 'picture') + '.' + ext; }
	function save(b, name) { var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); document.body.removeChild(a); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000); }
	/* the typeset equations have to be made before the picture, which is drawn in one go */
	var picNo = 0;
	function eqReady() {
		if (!pic.eq || !window.MESEq) return Promise.resolve(); var keep = St, ink; if (pic.bg !== 'page') St = Object.assign({}, St, { pa: pic.bg === 'dark' ? 2 : 1 }); ink = colors().ink; St = keep;
		return Promise.all(rows.filter(function (r) { return r.show && !r.err && !r.lt && r.text.trim(); }).map(function (r) { return MESEq.image(r.text, { fns: env.userFns, color: ink }); }));
	}
	function picPaint() {
		Array.prototype.forEach.call(panel.querySelectorAll('.gc-seg'), function (g) { Array.prototype.forEach.call(g.children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.v === String(pic[g.dataset.k]))); }); }); panel.querySelector('[data-eq]').checked = pic.eq;
		var im = panel.querySelector('img'), my = ++picNo; try { localStorage.setItem('mes-graph2d:pic', JSON.stringify(pic)); } catch (e) {}
		picBlob = null; eqReady().then(function () {
		if (openP !== 'png' || my !== picNo) return; var cv = picture(pic);
		panel.querySelector('.gc-dim').textContent = cv.width + ' × ' + cv.height + ' pixels'; panel.querySelector('.gc-prev').classList.toggle('is-clear', pic.bg === 'none');
		cv.toBlob(function (b) { if (openP !== 'png' || my !== picNo || !b) return; picBlob = b; if (picUrl) URL.revokeObjectURL(picUrl); im.src = picUrl = URL.createObjectURL(b); panel.querySelector('.gc-dim').textContent = cv.width + ' × ' + cv.height + ' pixels, ' + (b.size > 1e6 ? (b.size / 1048576).toFixed(1) + ' MB' : Math.round(b.size / 1024) + ' KB'); }, 'image/png');
		});
	}
	function canShareFile() { try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['a'], 'a.png', { type: 'image/png' })] })); } catch (e) { return false; } }
	function shareFile() { var f = new File([picBlob], fileName('png'), { type: 'image/png' }); navigator.share({ files: [f] }).catch(function (e) { if (e && e.name !== 'AbortError') toast('Could not open the share menu'); }); }
	$('gc-png').onclick = function () {
		if (!openPanel('png', 'Picture of the graph', '<div class="gc-prev"><img alt="Preview of the picture"></div><p class="gc-small gc-dim"></p>' +
			'<div class="gc-pset"><h4>Shape</h4>' + seg('size', Object.keys(SIZES).map(function (k) { return [k, SIZES[k][0]]; })) + '<h4>Background</h4>' + seg('bg', [['page', 'As shown'], ['white', 'White'], ['dark', 'Dark'], ['none', 'None']]) + '<h4>Sharpness</h4>' + seg('x', [[1, 'Normal'], [2, 'High'], [4, 'For print']]) +
			'<label class="gc-ck"><input type="checkbox" data-eq="1"> List the equations in the corner</label></div>' +
			'<div class="gc-acts"><button type="button" class="tu-btn tu-btn--primary" data-a="save">Download PNG</button><button type="button" class="tu-btn" data-a="copy">Copy picture</button>' + (canShareFile() ? '<button type="button" class="tu-btn" data-a="share">Share&hellip;</button>' : '') + '<button type="button" class="tu-btn" data-a="fmt">Change the look&hellip;</button></div>')) return;
		picPaint();
		panel.querySelector('.gc-pset').onclick = function (e) { var b = e.target.closest('[data-v]'); if (!b) return; var k = b.parentNode.dataset.k; pic[k] = k === 'x' ? +b.dataset.v : b.dataset.v; picPaint(); };
		panel.querySelector('[data-eq]').onchange = function () { pic.eq = this.checked; picPaint(); };
		panel.querySelector('.gc-acts').onclick = function (e) {
			var a = e.target.dataset.a; if (!a) return; if (a === 'fmt') { $('gc-fmt').onclick(); return; } if (!picBlob) { toast('One moment'); return; }
			if (a === 'save') { save(picBlob, fileName('png')); toast('Picture saved'); } else if (a === 'share') shareFile();
			else if (navigator.clipboard && window.ClipboardItem) navigator.clipboard.write([new ClipboardItem({ 'image/png': picBlob })]).then(function () { toast('Picture copied'); }, function () { toast('This browser does not allow it. Use Download.'); }); else toast('This browser cannot copy pictures. Use Download.');
		};
	};

	/* Share: the address is there to see, and already copied */
	$('gc-link').onclick = function () {
		var u = link();
		if (!openPanel('link', 'Share this graph', '<p class="gc-done" role="status"></p><textarea class="gc-url" rows="3" readonly aria-label="Link to this graph" spellcheck="false"></textarea>' +
			'<div class="gc-acts"><button type="button" class="tu-btn tu-btn--primary" data-a="copy">Copy link</button>' + (navigator.share ? '<button type="button" class="tu-btn" data-a="share">Share&hellip;</button>' : '') + '<a class="tu-btn" target="_blank" rel="noopener" href="' + esc(u) + '">Open it</a><button type="button" class="tu-btn" data-a="png">Picture instead&hellip;</button></div>' +
			'<p class="gc-small">The link holds the whole graph: equations, colours, labels, look and the part you see. Nothing is stored on a server, and whoever opens it can change their own copy.</p>')) return;
		var t = panel.querySelector('.gc-url'), d = panel.querySelector('.gc-done'); t.value = u; t.onclick = function () { t.select(); };
		function cp() { copyText(u).then(function () { d.textContent = '✓ Link copied. Paste it anywhere.'; d.className = 'gc-done is-ok'; }, function () { d.textContent = 'Here is the link. Select it and copy.'; d.className = 'gc-done'; t.focus(); t.select(); }); }
		cp(); panel.querySelector('.gc-acts').onclick = function (e) { var a = e.target.dataset.a; if (a === 'copy') cp(); else if (a === 'png') $('gc-png').onclick(); else if (a === 'share') navigator.share({ title: St.ti || 'Graph', url: u }).catch(function () {}); };
	};
	function copyText(text) {
		function old() { return new Promise(function (ok, no) { var ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0'; layoutEl.appendChild(ta); ta.select(); var y = false; try { y = document.execCommand('copy'); } catch (e) {} layoutEl.removeChild(ta); if (y) ok(); else no(); }); }
		return navigator.clipboard && window.isSecureContext ? navigator.clipboard.writeText(text).catch(old) : old();
	}

	/* My graphs: kept in this browser under a name, or as a file */
	/* Table of values: every shown function y = f(x) is a column; click a line to see its points on the graph */
	var tabSet = null, tabAt = null;
	function tabRows() { return rows.filter(function (r) { return r.show && !r.err && r.desc && r.desc.kind === 'func'; }).slice(0, 6); }
	function tabVal(r, x) { var y; try { y = r.desc.f(x); } catch (e) { y = NaN; } return r.desc.cond && !r.desc.cond(x, y, 0) ? NaN : y; }
	function tabCells() { var rs = tabRows(), xs = GC.tableXs(tabSet.a, tabSet.b, tabSet.s); return { rs: rs, L: xs.map(function (x) { return [x].concat(rs.map(function (r) { return tabVal(r, x); })); }) }; }
	function tabPaint() {
		var box = panel.querySelector('.gc-tabbox'); if (!box) return; var t = tabCells(), keep = box.scrollTop;
		box.innerHTML = !t.rs.length ? '<p class="gc-small">Type a function such as y = x^2 first. Circles, inequalities and curves with t have no table.</p>' :
			'<table class="gc-tabt"><thead><tr><th>' + esc(axShort(0)) + '</th>' + t.rs.map(function (r) { return '<th title="' + esc(r.text) + '"><i style="background:' + inkColor(r.color) + '"></i>' + esc(r.text.trim()) + '</th>'; }).join('') + '</tr></thead><tbody>' +
			t.L.map(function (l) { return '<tr tabindex="0" data-x="' + l[0] + '"' + (tabAt === l[0] ? ' class="is-on"' : '') + '>' + l.map(function (v, i) { return '<td>' + (i && !isFinite(v) ? '&ndash;' : esc(GC.fmtn(+v.toPrecision(6)))) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
		box.scrollTop = keep; panel.querySelector('.gc-acts').hidden = !t.rs.length;
	}
	function tabText(sep) {
		var t = tabCells(), q = function (s) { s = String(s); return sep === ',' && /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
		return [[axShort(0)].concat(t.rs.map(function (r) { return r.text.trim(); }))].concat(t.L.map(function (l) { return l.map(function (v) { return isFinite(v) ? +v.toPrecision(10) : ''; }); })).map(function (l) { return l.map(q).join(sep); }).join('\n');
	}
	$('gc-tab').onclick = function () {
		if (!tabSet) { var st = GC.niceStep(W / view.sx / 20), lo = Math.ceil(wx(0) / st) * st; tabSet = { a: +lo.toPrecision(6), b: +(Math.floor(wx(W) / st) * st).toPrecision(6), s: st }; }
		var f = function (k, n) { return '<label>' + n + ' <input type="text" inputmode="text" data-k="' + k + '" value="' + tabSet[k] + '"></label>'; };
		if (!openPanel('tab', 'Table of values', '<div class="gc-tabset">' + f('a', 'From ' + esc(axShort(0))) + f('b', 'to') + f('s', 'step') + '<button type="button" class="tu-btn tu-btn--ghost" data-tv>What I see</button></div><div class="gc-tabbox"></div><div class="gc-acts"><button type="button" class="tu-btn tu-btn--primary" data-tc>Copy for a spreadsheet</button><button type="button" class="tu-btn tu-btn--ghost" data-tf>Save as CSV</button></div><p class="gc-small">Click a line to see it on the graph. Sliders and typing change the table at once.</p>')) { tabAt = null; return; }
		tabPaint();
		panel.querySelector('.gc-tabset').oninput = function (e) { var k = e.target.dataset.k, v; try { v = GC.compile(e.target.value.trim(), { P: P, F: F, M: M, userFns: env.userFns }).fn(0, 0, 0); } catch (x) { v = parseFloat(e.target.value); } var ok = isFinite(v) && (k !== 's' || v > 0); e.target.setAttribute('aria-invalid', String(!ok)); if (ok) { tabSet[k] = v; tabPaint(); } };
		panel.querySelector('[data-tv]').onclick = function () { tabSet = null; closePanel(); $('gc-tab').click(); };
		panel.querySelector('[data-tc]').onclick = function () { copyText(tabText('\t')); toast('Table copied: paste it into Excel or Google Sheets'); };
		panel.querySelector('[data-tf]').onclick = function () { save(new Blob(['\ufeff' + tabText(',')], { type: 'text/csv' }), fileName('csv')); };
		var pick = function (e) {
			var tr = e.target.closest('tr[data-x]'); if (!tr) return; tabAt = +tr.dataset.x;
			[].forEach.call(panel.querySelectorAll('.gc-tabt .is-on'), function (o) { o.classList.remove('is-on'); }); tr.classList.add('is-on');
			var ys = tabRows().map(function (r) { return tabVal(r, tabAt); }).filter(isFinite); if (tabAt < wx(0) || tabAt > wx(W)) view.cx = tabAt; if (ys.length && ys.every(function (y) { return y > wy(0) || y < wy(H); })) view.cy = ys[0]; draw();
		};
		panel.querySelector('.gc-tabbox').onclick = pick; panel.querySelector('.gc-tabbox').onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e); } };
	};

	var MINE = 'mes-graph2d:saved';
	function mine() { try { var l = JSON.parse(localStorage.getItem(MINE) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
	function setMine(l) { try { localStorage.setItem(MINE, JSON.stringify(l)); return true; } catch (e) { toast('The browser has no room left'); return false; } }
	$('gc-mine').onclick = function () {
		if (!openPanel('mine', 'My graphs', '<form class="gc-new"><input type="text" maxlength="80" aria-label="Name" placeholder="Name of this graph"><button class="tu-btn tu-btn--primary">Save</button></form><input type="search" class="gc-find" placeholder="Search" aria-label="Search my graphs" hidden><div class="gc-list"></div><p class="gc-small">Saved in this browser on this device. To have a graph somewhere else, use Share.</p>')) return;
		var inp = panel.querySelector('.gc-new input'), find = panel.querySelector('.gc-find'), box = panel.querySelector('.gc-list'), first = rows.filter(function (r) { return r.text.trim(); })[0];
		inp.value = St.ti || (first ? first.text : ''); find.oninput = list; list();
		function list() {
			var l = mine(), q = find.value.trim().toLowerCase(); find.hidden = l.length < 10;
			box.innerHTML = l.map(function (g, i) { return q && (g.n + ' ' + g.s.r.map(function (r) { return r[0]; }).join(' ')).toLowerCase().indexOf(q) < 0 ? '' : '<div class="gc-item"><button type="button" class="gc-open" data-i="' + i + '">' + (/^data:image\/(webp|png|jpeg);base64,[\w+\/=]+$/.test(g.t || '') ? '<img alt="" src="' + g.t + '">' : '') + '<span><b>' + esc(g.n) + '</b><small>' + esc(g.s.r.map(function (r) { return r[0]; }).filter(Boolean).join(', ').slice(0, 90)) + '</small></span></button><button type="button" class="gc-ibtn" data-rm="' + i + '" aria-label="Delete ' + esc(g.n) + '" title="Delete">&#10005;</button></div>'; }).join('') || '<p class="gc-small">' + (l.length ? 'Nothing found.' : 'Nothing saved yet.') + '</p>';
		}
		panel.querySelector('.gc-new').onsubmit = function (e) {
			e.preventDefault(); var n = inp.value.trim() || 'Graph', l = mine().filter(function (g) { return g.n !== n; }), big = picture({ size: 'as', bg: 'page', x: 0.5 }), th = document.createElement('canvas'); th.width = 160; th.height = Math.round(160 * big.height / big.width); th.getContext('2d').drawImage(big, 0, 0, th.width, th.height);
			l.unshift({ n: n, t: th.toDataURL('image/jpeg', 0.7), s: snapshot(), d: Date.now() }); if (setMine(l)) { toast('Saved: ' + n); list(); }
		};
		var gone = null;
		box.onclick = function (e) {
			var b = e.target.closest('button'); if (!b) return; var l = mine();
			if (b.dataset.rm) { var g = l.splice(+b.dataset.rm, 1)[0]; gone = [+b.dataset.rm, g]; setMine(l); list(); box.insertAdjacentHTML('afterbegin', '<p class="gc-small">Deleted "' + esc(g.n) + '". <button type="button" class="gc-undel">Undo</button></p>'); }
			else if (b.className === 'gc-undel') { if (gone) { l.splice(gone[0], 0, gone[1]); gone = null; setMine(l); } list(); }
			else if (l[+b.dataset.i]) { show(l[+b.dataset.i].s); saveNow(); closePanel(); }
		};
	};
	/* Fill window: cover the whole browser window (not the Fullscreen API), Esc leaves */
	function setSide(hide, keep) {
		if (keep) { try { localStorage.setItem('mes-graph2d:noside', hide ? '1' : '0'); } catch (e) {} }
		layoutEl.classList.toggle('gc-noside', hide);
		setTimeout(function () { setTimeout(resize, 60); }, 40);
	}
	/* Hide sits on top of the list, Show at the same side of the bar over the graph */
	$('gc-sidebtn').addEventListener('click', function () { setSide(false, true); if (!document.body.classList.contains('gc-win') && $('gc-side').getBoundingClientRect().top > window.innerHeight - 160) $('gc-side').scrollIntoView({ behavior: 'smooth', block: 'center' });   // it is under the graph on a narrow page
		$('gc-hide').focus({ preventScroll: true }); });
	$('gc-hide').addEventListener('click', function () { setSide(true, true); $('gc-sidebtn').focus({ preventScroll: true }); });
	function setRight(on, keep) {
		if (keep) { try { localStorage.setItem('mes-graph2d:right', on ? '1' : '0'); } catch (e) {} }
		layoutEl.classList.toggle('gc-right', on); $('gc-swapt').textContent = on ? 'Move left' : 'Move right'; $('gc-hidea').textContent = on ? '\u203a' : '\u2039';
		setTimeout(function () { setTimeout(resize, 60); }, 40);
	}
	$('gc-swap').addEventListener('click', function () { setRight(!layoutEl.classList.contains('gc-right'), true); });
	try { if (localStorage.getItem('mes-graph2d:right') === '1') setRight(true); } catch (e) {}
	try { if (localStorage.getItem('mes-graph2d:noside') === '1') setSide(true); } catch (e) {}
	/* width grip: --gc-sw on the layout, in em of the layout's font size, saved as mes-graph2d:sw */
	(function () {
		var grip = $('gc-grip'), KEY = 'mes-graph2d:sw';
		function em() { return parseFloat(getComputedStyle(layoutEl).fontSize) || 16; }
		function dir() { return layoutEl.classList.contains('gc-right') ? -1 : 1; }   // on the right the list grows to the left
		function maxEm() { return Math.max(16, Math.min(48, (layoutEl.clientWidth - 340) / em())); }
		function apply(v, save) {
			if (v == null) layoutEl.style.removeProperty('--gc-sw');
			else { v = Math.max(16, Math.min(maxEm(), v)); layoutEl.style.setProperty('--gc-sw', v.toFixed(2) + 'em'); }
			grip.setAttribute('aria-valuenow', String(Math.round(cur())));
			if (save) { try { if (v == null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, v.toFixed(2)); } catch (e) {} }
		}
		function cur() { var s = layoutEl.querySelector('.gc-side'); return s ? s.getBoundingClientRect().width / em() : 27; }
		grip.setAttribute('aria-valuemin', '16'); grip.setAttribute('aria-valuemax', '48');
		try { var sv = parseFloat(localStorage.getItem(KEY)); if (sv > 0) apply(sv); } catch (e) {}
		var drag = null;
		grip.addEventListener('pointerdown', function (e) {
			if (e.target !== grip || e.button > 0) return;
			e.preventDefault(); grip.setPointerCapture(e.pointerId);
			drag = { x: e.clientX, w: cur() }; grip.classList.add('is-drag'); document.body.classList.add('gc-dragw');
		});
		grip.addEventListener('pointermove', function (e) { if (drag) apply(drag.w + dir() * (e.clientX - drag.x) / em()); });
		function end() { if (!drag) return; drag = null; grip.classList.remove('is-drag'); document.body.classList.remove('gc-dragw'); apply(cur(), true); }
		grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
		grip.addEventListener('dblclick', function (e) { if (e.target === grip) apply(null, true); });
		grip.addEventListener('keydown', function (e) {
			var st = e.shiftKey ? 4 : 1;
			if (e.key === 'ArrowLeft') apply(cur() - dir() * st, true); else if (e.key === 'ArrowRight') apply(cur() + dir() * st, true);
			else if (e.key === 'Home') apply(16, true); else if (e.key === 'End') apply(48, true);
			else if (e.key === 'Enter') apply(null, true); else return;
			e.preventDefault();
		});
		// one column when the content column is too narrow for list + graph (Standard width beside the sidebar)
		function narrow() { layoutEl.classList.toggle('gc-one', layoutEl.clientWidth < 820 && !document.body.classList.contains('gc-win')); }
		narrow();
		if (window.ResizeObserver) new ResizeObserver(narrow).observe(layoutEl); else window.addEventListener('resize', narrow);
	})();
	/* the bar under the graph. Filled window: the part of the height the equations get (--gc-sh, kept as :sh). On the page: the height of the graph (--gc-uh, kept as :uh). */
	(function () {
		var g = $('gc-vgrip'), side = $('gc-side'), stg = $('gc-stage'), KEY = 'mes-graph2d:', d = null;
		function win() { return document.body.classList.contains('gc-win'); }
		function set(w, v, save) {
			if (w) { if (v != null) v = Math.max(15, Math.min(80, v)); layoutEl.classList.toggle('gc-sized', v != null); if (v == null) layoutEl.style.removeProperty('--gc-sh'); else layoutEl.style.setProperty('--gc-sh', v.toFixed(1) + '%'); }
			else { if (v != null) v = Math.max(200, Math.min(2000, v)); if (v == null) layoutEl.style.removeProperty('--gc-uh'); else layoutEl.style.setProperty('--gc-uh', 'min(' + Math.round(v) + 'px,94vh)'); }   // never the whole screen: the page has to stay scrollable
			if (save) { try { if (v == null) localStorage.removeItem(KEY + (w ? 'sh' : 'uh')); else localStorage.setItem(KEY + (w ? 'sh' : 'uh'), v.toFixed(1)); } catch (e) {} }
		}
		function cur(w) { return w ? side.offsetHeight / layoutEl.clientHeight * 100 : stg.offsetHeight; }
		function by(w, from, dy, save) { set(w, w ? from - dy / layoutEl.clientHeight * 100 : from + dy, save); }
		[true, false].forEach(function (w) { try { var v = parseFloat(localStorage.getItem(KEY + (w ? 'sh' : 'uh'))); if (v > 0) set(w, v); } catch (e) {} });
		g.addEventListener('pointerdown', function (e) { if (e.button > 0) return; e.preventDefault(); try { g.setPointerCapture(e.pointerId); } catch (x) {} d = { y: e.clientY + (win() ? 0 : window.scrollY), w: win(), from: cur(win()), moved: false }; g.classList.add('is-drag'); document.body.classList.add('gc-vdrag'); });
		g.addEventListener('pointermove', function (e) { if (!d) return; var dy = e.clientY + (d.w ? 0 : window.scrollY) - d.y; if (!d.moved && Math.abs(dy) < 3) return; d.moved = true; by(d.w, d.from, dy); });
		function end() { if (!d) return; var o = d; d = null; g.classList.remove('is-drag'); document.body.classList.remove('gc-vdrag'); if (o.moved) set(o.w, cur(o.w), true); }
		g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
		g.addEventListener('dblclick', function () { set(win(), null, true); });
		g.addEventListener('keydown', function (e) { var st = e.shiftKey ? 80 : 24; if (e.key === 'ArrowUp') by(win(), cur(win()), -st, true); else if (e.key === 'ArrowDown') by(win(), cur(win()), st, true); else if (e.key === 'Enter') set(win(), null, true); else return; e.preventDefault(); });
	})();
	function setWin(on) {
		document.body.classList.toggle('gc-win', on); $('gc-win').setAttribute('aria-pressed', String(on));
		layoutEl.classList.toggle('gc-one', !on && layoutEl.clientWidth < 820);   // the equations stay beside the graph
		$('gc-win').textContent = on ? 'Close' : 'Fill window'; if (on) window.scrollTo(0, 0);
		setTimeout(function () { setTimeout(resize, 60); }, 40);
	}
	$('gc-win').addEventListener('click', function () { setWin(!document.body.classList.contains('gc-win')); });
	document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !e.defaultPrevented && !closeTop() && document.body.classList.contains('gc-win') && !document.fullscreenElement) setWin(false); });
	/* full screen = the same layout, equations included, without the browser around it */
	var winBefore = false;
	$('gc-full').addEventListener('click', function () { if (document.fullscreenElement) document.exitFullscreen(); else if (layoutEl.requestFullscreen) { winBefore = document.body.classList.contains('gc-win'); layoutEl.requestFullscreen().then(function () { setWin(true); }, function () { setWin(true); }); } else setWin(!document.body.classList.contains('gc-win')); });
	document.addEventListener('fullscreenchange', function () { if (!document.fullscreenElement && !winBefore) setWin(false); setTimeout(resize, 50); });
	if (window.ResizeObserver) new ResizeObserver(resize).observe(stage); else window.addEventListener('resize', resize);
	new MutationObserver(function () { draw(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

	/* ---------- change pipeline ---------- */
	function changed(structure) {
		compileAll(); rows.forEach(updateMsg); renderParams(false); draw(); scheduleKeys(); saveSoon();
	}

	/* "?": how to use it, the mouse, and keys that can be changed (main_js/graph-help.js) */
	function hit(id) { return function () { $(id).click(); }; }
	function out(f) { return f; }   // full screen has the toolbar and the list
	if (window.MESHelp) MESHelp.make({ store: 'mes-graph2d:keys', name: 'the 2D graph', buttons: [$('gc-help')], home: function () { return document.fullscreenElement || layoutEl; }, onopen: closePanel,
		how: ['<b>Type an equation</b> such as y = x^2, or pick one under Examples. <b>+ Add</b> puts another one on the same graph.', '<b>Look around:</b> drag the graph to move it, scroll to zoom.', '<b>Find key points:</b> click an equation to see where it crosses zero, its tops and where it meets the others.', '<b>Change how it looks:</b> the &#9881; beside an equation is for that one, <b>Format</b> is for the whole graph.', '<b>Table</b> lists x and y, to copy into a spreadsheet.', '<b>Keep or share it:</b> Picture, Share link and My graphs.'],
		mouse: function () { return [['Drag', 'move the graph'], ['Scroll', 'zoom'], ['Shift + scroll', 'zoom x only'], ['Alt + scroll', 'zoom y only'], ['Point at a curve', 'read x and y'], ['One finger', 'move the graph'], ['Two fingers', 'zoom']]; },
		acts: [
		['home', 'Back to the normal view', 'View', ['0', 'H'], homeView], ['in', 'Zoom in', 'View', ['+'], function () { zoomAt(1.25, { x: W / 2, y: H / 2 }); }, 1], ['out', 'Zoom out', 'View', ['-'], function () { zoomAt(0.8, { x: W / 2, y: H / 2 }); }, 1], ['sq', 'Same scale for x and y (1:1)', 'View', ['1'], hit('gc-sq')],
		['win', 'Fill the window', 'View', ['W'], hit('gc-win')], ['full', 'Full screen', 'View', ['F'], hit('gc-full')],
		['add', 'New equation', 'Equations', ['N'], out(function () { if ($('gc-sidebtn').offsetParent) $('gc-sidebtn').click(); $('gc-add').click(); })], ['list', 'Show or hide the equations list', 'Equations', ['L'], out(function () { $($('gc-sidebtn').offsetParent ? 'gc-sidebtn' : 'gc-hide').click(); })],
		['deg', 'Degrees or radians', 'Graph', ['D'], hit('gc-deg')], ['text', 'Show or hide your text on the picture', 'Graph', ['T'], function () { setMark({ mk: St.mk ? 0 : 1 }); }],
		['fmt', 'Format', 'Panels', ['O'], hit('gc-fmt')], ['mine', 'My graphs', 'Panels', ['M'], hit('gc-mine')], ['tab', 'Table of values', 'Panels', ['B'], hit('gc-tab')], ['png', 'Picture', 'Panels', ['P'], hit('gc-png')], ['link', 'Share link', 'Panels', ['K'], hit('gc-link')], ['help', 'This list', 'Panels', ['?'], null]],
		fixed: [['Arrow keys', 'move the graph (click it first)'], ['Ctrl+Z', 'undo'], ['Ctrl+Y', 'redo'], ['Esc', 'close a panel, then leave the filled window']] });

	/* ---------- start-up ---------- */
	var q = new URLSearchParams(location.search), s = null, own = GC.decodeLink(location.search);
	if (q.get('s')) s = decode(q.get('s'));
	else if (q.getAll('f').length) s = { r: q.getAll('f').map(function (t) { return [t.slice(0, 300)]; }) };
	else { try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; } }
	if (own) { resize(); view.sx = view.sy = homeScale(); openLink(own); } else if (s && s.r && s.r.length) restore(s); else DEFAULT_ROWS.forEach(function (t) { addRow(t); });
	activeId = rows[0].id; setDeg();
	resize(); if (!own && !(s && s.v)) homeView();
	firstHome = false; compileAll(); renderRows(); renderParams(true); draw(); scheduleKeys(); saveNow();
	window.MESGraph = { get rows() { return rows; }, get labels() { return labels; }, get St() { return St; }, get view() { return view; }, link: link, render: render, picture: picture };   // tests: requestAnimationFrame sleeps in a hidden pane
})();
