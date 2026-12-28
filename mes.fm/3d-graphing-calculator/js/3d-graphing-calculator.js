/* MES 3D Graphing Calculator -- expression compiler + meshing (no DOM, no three.js), prepended to app.js by build_tool_apps.py.
 * Also runs in node: require() it to test. Same design as the 2D page's lib.js: user text is tokenised and parsed by our own
 * grammar and only whitelisted tokens ever reach the generated JavaScript (numbers, our own function table, the variables
 * x/y/z/u/v/t, P["a"] sliders, F["f"] user functions) -- no raw user text is executed.
 * Meshing works in *data* coordinates and returns plain arrays; app.js maps them into the three.js scene. */
var G3 = (function () {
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
		M.atan2 = function (y, x) { return ia(Math.atan2(y, x)); };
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
		// associated Legendre P_l^m(x) (Condon-Shortley phase), and the REAL spherical harmonic Y_lm(theta polar, phi azimuth):
		// m > 0 -> sqrt2 N P_l^m cos(m phi), m < 0 -> sqrt2 N P_l^|m| sin(|m| phi), m = 0 -> N P_l. l and m are rounded, |m| <= l.
		M.legendre = function (l, m, x) {
			l = Math.round(l); m = Math.round(Math.abs(m)); if (l < 0 || m > l || !(Math.abs(x) <= 1)) return NaN;
			var pmm = 1, sx = Math.sqrt((1 - x) * (1 + x)), f = 1;
			for (var i = 1; i <= m; i++) { pmm *= -f * sx; f += 2; }
			if (l === m) return pmm;
			var pm1 = x * (2 * m + 1) * pmm; if (l === m + 1) return pm1;
			var pl = 0; for (var ll = m + 2; ll <= l; ll++) { pl = (x * (2 * ll - 1) * pm1 - (ll + m - 1) * pmm) / (ll - m); pmm = pm1; pm1 = pl; }
			return pl;
		};
		M.ylm = function (l, m, th, ph) {
			l = Math.max(0, Math.min(30, Math.round(l))); m = Math.round(m); if (Math.abs(m) > l) m = m < 0 ? -l : l;
			th = a(th); ph = a(ph); var am = Math.abs(m), r = 1;
			for (var k = l - am + 1; k <= l + am; k++) r *= k;                 // (l+|m|)! / (l-|m|)!
			var N = Math.sqrt((2 * l + 1) / (4 * Math.PI) / r), P0 = M.legendre(l, am, Math.cos(th));
			if (m === 0) return N * P0;
			return Math.SQRT2 * N * P0 * (m > 0 ? Math.cos(m * ph) : Math.sin(am * ph));
		};
		M.fact = function (n) { if (n < 0 || n !== Math.floor(n) || n > 170) return NaN; var r = 1; for (var i = 2; i <= n; i++) r *= i; return r; };
		return M;
	}
	var FNAMES = {
		sin: 'sin', cos: 'cos', tan: 'tan', sec: 'sec', csc: 'csc', cot: 'cot', asin: 'asin', arcsin: 'asin', acos: 'acos', arccos: 'acos', atan: 'atan', arctan: 'atan', atan2: 'atan2',
		sinh: 'sinh', cosh: 'cosh', tanh: 'tanh', sqrt: 'sqrt', cbrt: 'cbrt', abs: 'abs', ln: 'ln', log: 'log', log2: 'log2', log10: 'log10', exp: 'exp',
		floor: 'floor', ceil: 'ceil', ceiling: 'ceil', round: 'round', trunc: 'trunc', sign: 'sign', sgn: 'sign', min: 'min', max: 'max', mod: 'mod', root: 'root', nthroot: 'root', fact: 'fact', ylm: 'ylm', legendre: 'legendre'
	};
	var CONSTS = { pi: Math.PI, 'π': Math.PI, tau: 2 * Math.PI, phi: (1 + Math.sqrt(5)) / 2 };
	var BYLEN = Object.keys(FNAMES).concat(['theta', 'tau', 'phi', 'pi', 'π', 'θ']).sort(function (p, q) { return q.length - p.length; });
	var VARS = { x: 1, y: 1, z: 1, u: 1, v: 1, t: 1 };
	var ARGS = 'x,y,z,u,v,t';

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
			else if (VARS[c]) out.push({ k: 'var', v: c });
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
				if (w === 'log') { var lm = /^(10|2)(?=\()/.exec(rest); if (lm) { out.push({ k: 'fn', v: 'log' + lm[1] }); i += w.length + lm[1].length; continue; } }
				splitIdent(w, rest, env, out); i += w.length; continue;
			}
			if ('+-*/^(),|⌊⌋⌈⌉!'.indexOf(c) >= 0) { out.push({ k: 'op', v: c }); i++; continue; }
			throw new Error('Unexpected “' + c + '”');
		}
		return out;
	}

	/* ---------- parser -> JS source ---------- */
	function parse(t, env, alias) {
		var i = 0, abs = 0, used = { x: false, y: false, z: false, u: false, v: false, t: false, params: [] };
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
				if (alias && alias[x.v]) { used[alias[x.v]] = true; return alias[x.v]; }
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
	// every compiled function takes (x, y, z, u, v, t)
	function build(code, env) { return new Function('P', 'F', 'M', 'return function(' + ARGS + '){return ' + code + ';};')(env.P, env.F, env.M); }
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
			else if (c === '=' && str[i - 1] !== '<' && str[i - 1] !== '>') ops.push({ pos: i, len: 1, op: '=' });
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
	// "{x>0, z<3}" / "{0<=u<=2π, 0<=v<=π}" -> {test, ranges: {t|u|v: {lo, hi}}}
	function parseCond(str, env) {
		var tests = [], ranges = {};
		splitTop(str, ',').forEach(function (piece) {
			var ch = chainParts(piece);
			if (!ch.ops.length) throw new Error('A { } restriction needs a comparison like x>0 or 0<=t<=2π');
			var codes = ch.parts.map(function (p) { return parse(tokenize(p, env), env).code; });
			var chunks = [];
			for (var k = 0; k < ch.ops.length; k++) chunks.push(cmpCode(codes[k], ch.ops[k], codes[k + 1]));
			tests.push('(' + chunks.join('&&') + ')');
			var pv = function (p) { var m = /^\s*(t|u|v|θ|theta)\s*$/.exec(p); return m ? (m[1] === 'θ' || m[1] === 'theta' ? 't' : m[1]) : null; };
			var num = function (p) { var c = compile(p, env); if (c.used.x || c.used.y || c.used.z || c.used.u || c.used.v || c.used.t) throw 0; return c.fn(0, 0, 0, 0, 0, 0); };
			try {
				var n;
				if (ch.ops.length === 2 && (n = pv(ch.parts[1])) && ch.ops[0][0] === '<' && ch.ops[1][0] === '<') ranges[n] = { lo: num(ch.parts[0]), hi: num(ch.parts[2]) };
				else if (ch.ops.length === 2 && (n = pv(ch.parts[1])) && ch.ops[0][0] === '>' && ch.ops[1][0] === '>') ranges[n] = { lo: num(ch.parts[2]), hi: num(ch.parts[0]) };
				else if (ch.ops.length === 1 && (n = pv(ch.parts[0]))) {
					var r = ranges[n] || (ranges[n] = { lo: null, hi: null });
					if (ch.ops[0][0] === '<') r.hi = num(ch.parts[1]); else r.lo = num(ch.parts[1]);
				}
			} catch (e) { /* not constant limits: leave it as a plain condition */ }
		});
		return { test: build(tests.join('&&'), env), ranges: ranges };
	}
	function unwrapParens(s) {
		s = s.trim(); if (s[0] !== '(' || s[s.length - 1] !== ')') return null;
		var d = 0;
		for (var i = 0; i < s.length; i++) { if (s[i] === '(') d++; else if (s[i] === ')') { d--; if (d === 0 && i < s.length - 1) return null; } }
		return s.slice(1, -1);
	}
	function mix(list) { var p = []; list.forEach(function (c) { c.used.params.forEach(function (n) { if (p.indexOf(n) < 0) p.push(n); }); }); return p; }
	function any(list, names) { return list.some(function (c) { return names.split('').some(function (n) { return c.used[n]; }); }); }
	function range(ranges, n, lo, hi) { var r = ranges && ranges[n]; return { lo: r && r.lo != null && isFinite(r.lo) ? r.lo : lo, hi: r && r.hi != null && isFinite(r.hi) ? r.hi : hi }; }
	function constFn(v) { return function () { return v; }; }

	// surface "axis = f(other two)": f gets the two free coordinates in x,y,z order
	function surf(axis, c, cond) {
		var fn = c.fn, f;
		if (axis === 'z') f = function (a, b) { return fn(a, b, 0, 0, 0, 0); };
		else if (axis === 'x') f = function (a, b) { return fn(0, a, b, 0, 0, 0); };
		else f = function (a, b) { return fn(a, 0, b, 0, 0, 0); };
		return { kind: 'surface', axis: axis, f: f, cond: cond ? cond.test : null, params: mix([c]) };
	}

	// text -> {kind, ...}. env = {P, F, M, userFns}. Throws Error with a readable message.
	// kinds: empty | param | def | surface {axis, f(a,b)} | implicit {f(x,y,z)} | curve {fx,fy,fz,(t) range} | psurface {fx,fy,fz,(u,v) ranges} | point
	function analyze(text, env) {
		var src = String(text).trim();
		if (!src) return { kind: 'empty', params: [] };
		var cond = null, m = /\{([^{}]*)\}\s*$/.exec(src);
		if (m) { src = src.slice(0, m.index).trim(); cond = parseCond(m[1], env); if (!src) throw new Error('Put the restriction after an expression'); }
		var rel = findRel(src), rg = cond ? cond.ranges : {};
		var ctest = cond ? cond.test : null;

		if (!rel.length) {
			var inner = unwrapParens(src), parts = inner !== null ? splitTop(inner, ',') : null;
			if (parts && parts.length === 2) throw new Error('A 3D point needs three numbers: (x, y, z)');
			if (parts && parts.length === 3) {
				var cs = parts.map(function (p) { return compile(p, env); });
				if (any(cs, 'xyz')) throw new Error('Use t for a curve (cos t, sin t, t) or u and v for a surface');
				var F3 = cs.map(function (c) { return c.fn; });
				if (any(cs, 'uv')) {
					var ur = range(rg, 'u', 0, 2 * Math.PI), vr = range(rg, 'v', 0, 2 * Math.PI);
					return { kind: 'psurface', fx: F3[0], fy: F3[1], fz: F3[2], u: ur, v: vr, cond: ctest, params: mix(cs) };
				}
				if (any(cs, 't')) return { kind: 'curve', fx: F3[0], fy: F3[1], fz: F3[2], t: range(rg, 't', 0, 2 * Math.PI), cond: ctest, params: mix(cs) };
				return { kind: 'point', x: F3[0](0, 0, 0, 0, 0, 0), y: F3[1](0, 0, 0, 0, 0, 0), z: F3[2](0, 0, 0, 0, 0, 0), params: mix(cs) };
			}
			var c = compile(src, env);
			if (c.used.z) throw new Error('Add “= …” to make it an equation, e.g. x^2 + y^2 + z^2 = 9');
			if (c.used.u || c.used.v || c.used.t) throw new Error('t, u and v go inside ( , , ) for curves and surfaces');
			return surf('z', c, cond);
		}
		if (rel.length === 1 && rel[0].op === '=') {
			var L = src.slice(0, rel[0].pos).trim(), R = src.slice(rel[0].pos + 1).trim();
			if (!L || !R) throw new Error('Finish the equation');
			var fd = /^([A-Za-z])\(\s*([A-Za-z])\s*(?:,\s*([A-Za-z])\s*)?(?:,\s*([A-Za-z])\s*)?\)$/.exec(L);
			if (fd && !VARS[fd[1]] && fd[1] !== 'e') {
				var names = [fd[2], fd[3], fd[4]].filter(Boolean), alias = {}, slots = ['x', 'y', 'z'];
				names.forEach(function (n, k) { alias[n] = slots[k]; });
				var body = compile(R, env, alias), bf = body.fn;
				env.F[fd[1]] = function (a, b, c3) { return bf(a, b, c3, 0, 0, 0); };
				if (names.length === 2) { var d2 = surf('z', body, cond); d2.def = fd[1] + '(' + names.join(', ') + ')'; return d2; }
				return { kind: 'def', def: fd[1] + '(' + names.join(', ') + ')', params: mix([body]) };
			}
			if (L === 'z' || L === 'x' || L === 'y') {
				var cr = compile(R, env);
				if (cr.used.u || cr.used.v || cr.used.t) throw new Error('t, u and v go inside ( , , ) for curves and surfaces');
				if (!cr.used[L]) return surf(L, cr, cond);
				var lf = cr.fn, li = 'xyz'.indexOf(L);
				return { kind: 'implicit', f: function (x, y, z) { return [x, y, z][li] - lf(x, y, z, 0, 0, 0); }, cond: ctest, params: mix([cr]) };
			}
			if (/^[A-Za-z]$/.test(L) && !VARS[L] && L !== 'e') {
				var cv = compile(R, env);
				if (!any([cv], 'xyzuvt')) return { kind: 'param', name: L, value: cv.fn(0, 0, 0, 0, 0, 0), params: mix([cv]) };
			}
			var a = compile(L, env), b = compile(R, env);
			if (any([a, b], 'uvt')) throw new Error('t, u and v go inside ( , , ) for curves and surfaces');
			if (!any([a, b], 'xyz')) throw new Error('Use x, y and/or z in an equation');
			var af = a.fn, bf2 = b.fn;
			return { kind: 'implicit', f: function (x, y, z) { return af(x, y, z, 0, 0, 0) - bf2(x, y, z, 0, 0, 0); }, cond: ctest, params: mix([a, b]) };
		}
		throw new Error('Inequalities are not drawn in 3D. To cut a surface, add a restriction: z = x^2 {z < 3}');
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
	function ticks(lo, hi, count) {             // nice tick values inside [lo, hi]
		var step = niceStep((hi - lo) / (count || 6)), out = [];
		for (var i = Math.ceil(lo / step - 1e-9); i * step <= hi + step * 1e-9; i++) out.push(Math.abs(i * step) < step * 1e-9 ? 0 : i * step);
		return { step: step, values: out };
	}

	/* ---------- meshing ---------- */
	// metric used to decide whether two neighbouring samples are "far apart": max coordinate gap as a fraction of the box
	function gapFn(dom) {
		var rx = dom.x[1] - dom.x[0], ry = dom.y[1] - dom.y[0], rz = dom.z[1] - dom.z[0];
		return function (a, b) { return Math.max(Math.abs(a[0] - b[0]) / rx, Math.abs(a[1] - b[1]) / ry, Math.abs(a[2] - b[2]) / rz); };
	}
	function finite3(p) { return p && isFinite(p[0]) && isFinite(p[1]) && isFinite(p[2]); }
	// Is there a jump / asymptote between parameter s0 and s1 (points a, b)? A continuous piece keeps getting shorter as
	// we bisect towards the bigger half; a jump does not.
	function jumps(at, s0, s1, a, b, gap, thr) {
		for (var k = 0; k < 14; k++) {
			if (gap(a, b) <= thr) return false;
			var sm = (s0 + s1) / 2, m = at(sm);
			if (!finite3(m)) return true;
			if (gap(a, m) > gap(m, b)) { s1 = sm; b = m; } else { s0 = sm; a = m; }
		}
		return true;
	}
	// at(s, t) -> [x, y, z] (or null) for s, t in [0, 1]. Returns positions (data coords), per-vertex ok flags and triangle indices,
	// with quads dropped where a corner is missing or an edge crosses a jump (1/x, tan x).
	function gridMesh(at, nu, nv, dom, cond) {
		var gap = gapFn(dom), N = (nu + 1) * (nv + 1), pos = new Float64Array(N * 3), ok = new Uint8Array(N), i, j, k;
		var span = Math.max(dom.x[1] - dom.x[0], dom.y[1] - dom.y[0], dom.z[1] - dom.z[0]) * 1e4;
		function good(p) { return finite3(p) && Math.abs(p[0]) < span && Math.abs(p[1]) < span && Math.abs(p[2]) < span && (!cond || cond(p)); }
		function sample(s, t) {
			var p = at(s, t);
			if (!good(p)) { p = at(s + 1e-7, t + 1e-7); if (!good(p)) return null; }   // removable holes like sin(r)/r at r = 0
			return p;
		}
		for (j = 0; j <= nv; j++) for (i = 0; i <= nu; i++) {
			var p = sample(i / nu, j / nv), q = j * (nu + 1) + i;
			if (p) { ok[q] = 1; pos[q * 3] = p[0]; pos[q * 3 + 1] = p[1]; pos[q * 3 + 2] = p[2]; }
		}
		function P(q) { return [pos[q * 3], pos[q * 3 + 1], pos[q * 3 + 2]]; }
		var THR = 0.08;
		// broken edges: horizontal (i -> i+1) and vertical (j -> j+1)
		var hb = new Uint8Array(N), vb = new Uint8Array(N);
		for (j = 0; j <= nv; j++) for (i = 0; i <= nu; i++) {
			var q0 = j * (nu + 1) + i;
			if (!ok[q0]) continue;
			if (i < nu && ok[q0 + 1]) { var A = P(q0), B = P(q0 + 1); if (gap(A, B) > THR) { var tj = j / nv; hb[q0] = jumps(function (s) { return at(s, tj); }, i / nu, (i + 1) / nu, A, B, gap, THR) ? 1 : 0; } }
			if (j < nv && ok[q0 + nu + 1]) { var C = P(q0), D = P(q0 + nu + 1); if (gap(C, D) > THR) { var si = i / nu; vb[q0] = jumps(function (t) { return at(si, t); }, j / nv, (j + 1) / nv, C, D, gap, THR) ? 1 : 0; } }
		}
		var idx = [];
		for (j = 0; j < nv; j++) for (i = 0; i < nu; i++) {
			var a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
			if (!ok[a] || !ok[b] || !ok[c] || !ok[d]) continue;
			if (hb[a] || hb[c] || vb[a] || vb[b]) continue;
			idx.push(a, b, d, a, d, c);
		}
		return { pos: pos, ok: ok, idx: idx, nu: nu, nv: nv, hb: hb, vb: vb };
	}
	// z = f(x, y) (or x = f(y, z), y = f(x, z)) over the box
	function surfaceMesh(d, dom, n) {
		var A, B;
		if (d.axis === 'z') { A = dom.x; B = dom.y; } else if (d.axis === 'x') { A = dom.y; B = dom.z; } else { A = dom.x; B = dom.z; }
		var f = d.f, cond = d.cond;
		var at = function (s, t) {
			var a = A[0] + (A[1] - A[0]) * s, b = B[0] + (B[1] - B[0]) * t, w = f(a, b);
			return d.axis === 'z' ? [a, b, w] : d.axis === 'x' ? [w, a, b] : [a, w, b];
		};
		return gridMesh(at, n, n, dom, cond ? function (p) { return cond(p[0], p[1], p[2], 0, 0, 0); } : null);
	}
	function psurfaceMesh(d, dom, n) {
		var u0 = d.u.lo, u1 = d.u.hi, v0 = d.v.lo, v1 = d.v.hi, cond = d.cond;
		var at = function (s, t) { var u = u0 + (u1 - u0) * s, v = v0 + (v1 - v0) * t; return [d.fx(0, 0, 0, u, v, 0), d.fy(0, 0, 0, u, v, 0), d.fz(0, 0, 0, u, v, 0)]; };
		var g = gridMesh(at, n, n, dom, null);
		if (cond) {   // a restriction on a parametric surface can use x, y, z, u and v
			for (var j = 0; j <= n; j++) for (var i = 0; i <= n; i++) {
				var q = j * (n + 1) + i; if (!g.ok[q]) continue;
				if (!cond(g.pos[q * 3], g.pos[q * 3 + 1], g.pos[q * 3 + 2], u0 + (u1 - u0) * i / n, v0 + (v1 - v0) * j / n, 0)) g.ok[q] = 0;
			}
			var keep = [];
			for (var k = 0; k < g.idx.length; k += 3) if (g.ok[g.idx[k]] && g.ok[g.idx[k + 1]] && g.ok[g.idx[k + 2]]) keep.push(g.idx[k], g.idx[k + 1], g.idx[k + 2]);
			g.idx = keep;
		}
		return g;
	}
	// parametric curve -> list of continuous pieces (arrays of [x,y,z])
	function curvePieces(d, dom, n) {
		var t0 = d.t.lo, t1 = d.t.hi, gap = gapFn(dom), out = [], cur = [], prev = null, ps = 0;
		if (!(t1 > t0)) return out;
		var at = function (s) { var t = t0 + (t1 - t0) * s; return [d.fx(0, 0, 0, 0, 0, t), d.fy(0, 0, 0, 0, 0, t), d.fz(0, 0, 0, 0, 0, t)]; };
		var span = Math.max(dom.x[1] - dom.x[0], dom.y[1] - dom.y[0], dom.z[1] - dom.z[0]) * 1e4;
		for (var i = 0; i <= n; i++) {
			var s = i / n, p = at(s), t = t0 + (t1 - t0) * s;
			var good = finite3(p) && Math.abs(p[0]) < span && Math.abs(p[1]) < span && Math.abs(p[2]) < span && (!d.cond || d.cond(p[0], p[1], p[2], 0, 0, t));
			if (!good) { if (cur.length > 1) out.push(cur); cur = []; prev = null; continue; }
			if (prev && gap(prev, p) > 0.08 && jumps(at, ps, s, prev, p, gap, 0.08)) { if (cur.length > 1) out.push(cur); cur = []; }
			cur.push(p); prev = p; ps = s;
		}
		if (cur.length > 1) out.push(cur);
		return out;
	}
	// Implicit surface f(x,y,z) = 0 by naive surface nets: one vertex per sign-changing cell (the average of its edge
	// crossings), one quad per sign-changing grid edge. dom gets padded by a cell so the box clip leaves clean edges.
	var CUBE_EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
	function implicitMesh(d, dom, n) {
		var f = d.f, cond = d.cond, nx = n, ny = n, nz = n;
		var x0 = dom.x[0], y0 = dom.y[0], z0 = dom.z[0];
		var hx = (dom.x[1] - dom.x[0]) / (n - 2), hy = (dom.y[1] - dom.y[0]) / (n - 2), hz = (dom.z[1] - dom.z[0]) / (n - 2);
		x0 -= hx; y0 -= hy; z0 -= hz;
		// tiny offset so symmetric shapes don't put samples exactly on the surface (f = 0 corners make degenerate cells)
		x0 += hx * 1e-3; y0 += hy * 1.3e-3; z0 += hz * 0.7e-3;
		var sx = nx + 1, sxy = (nx + 1) * (ny + 1), val = new Float64Array(sxy * (nz + 1)), i, j, k;
		for (k = 0; k <= nz; k++) { var z = z0 + k * hz; for (j = 0; j <= ny; j++) { var y = y0 + j * hy; for (i = 0; i <= nx; i++) {
			var x = x0 + i * hx, w = f(x, y, z);
			if (cond && !cond(x, y, z, 0, 0, 0)) w = NaN;
			val[k * sxy + j * sx + i] = w;
		} } }
		var cellV = new Int32Array(nx * ny * nz).fill(-1), pos = [], c = new Float64Array(8);
		for (k = 0; k < nz; k++) for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
			var mask = 0, bad = false, base = k * sxy + j * sx + i;
			for (var q = 0; q < 8; q++) {
				var w2 = val[base + (q & 1) + ((q >> 1) & 1) * sx + ((q >> 2) & 1) * sxy];
				if (!(Math.abs(w2) < 1e8)) { bad = true; break; }
				c[q] = w2; if (w2 > 0) mask |= 1 << q;
			}
			if (bad || mask === 0 || mask === 255) continue;
			var ax = 0, ay = 0, az = 0, cnt = 0;
			for (var e = 0; e < 12; e++) {
				var p0 = CUBE_EDGES[e][0], p1 = CUBE_EDGES[e][1], a0 = c[p0], a1 = c[p1];
				if ((a0 > 0) === (a1 > 0)) continue;
				var tt = a0 / (a0 - a1);
				ax += (p0 & 1) + ((p1 & 1) - (p0 & 1)) * tt;
				ay += ((p0 >> 1) & 1) + (((p1 >> 1) & 1) - ((p0 >> 1) & 1)) * tt;
				az += ((p0 >> 2) & 1) + (((p1 >> 2) & 1) - ((p0 >> 2) & 1)) * tt;
				cnt++;
			}
			cellV[(k * ny + j) * nx + i] = pos.length / 3;
			pos.push(x0 + (i + ax / cnt) * hx, y0 + (j + ay / cnt) * hy, z0 + (k + az / cnt) * hz);
		}
		function cv(i2, j2, k2) { return cellV[(k2 * ny + j2) * nx + i2]; }
		var idx = [];
		function quad(a, b, c2, d2, flip) {
			if (a < 0 || b < 0 || c2 < 0 || d2 < 0) return;
			if (flip) idx.push(a, c2, b, a, d2, c2); else idx.push(a, b, c2, a, c2, d2);
		}
		// edges along x: corners (i,j,k)-(i+1,j,k), shared by cells (i, j-1..j, k-1..k)
		for (k = 1; k < nz; k++) for (j = 1; j < ny; j++) for (i = 0; i < nx; i++) {
			var g0 = val[k * sxy + j * sx + i], g1 = val[k * sxy + j * sx + i + 1];
			if ((g0 > 0) === (g1 > 0) || g0 !== g0 || g1 !== g1) continue;
			quad(cv(i, j - 1, k - 1), cv(i, j, k - 1), cv(i, j, k), cv(i, j - 1, k), g0 > 0);
		}
		for (k = 1; k < nz; k++) for (j = 0; j < ny; j++) for (i = 1; i < nx; i++) {
			var h0 = val[k * sxy + j * sx + i], h1 = val[k * sxy + (j + 1) * sx + i];
			if ((h0 > 0) === (h1 > 0) || h0 !== h0 || h1 !== h1) continue;
			quad(cv(i - 1, j, k - 1), cv(i - 1, j, k), cv(i, j, k), cv(i, j, k - 1), h0 > 0);
		}
		for (k = 0; k < nz; k++) for (j = 1; j < ny; j++) for (i = 1; i < nx; i++) {
			var l0 = val[k * sxy + j * sx + i], l1 = val[(k + 1) * sxy + j * sx + i];
			if ((l0 > 0) === (l1 > 0) || l0 !== l0 || l1 !== l1) continue;
			quad(cv(i - 1, j - 1, k), cv(i, j - 1, k), cv(i, j, k), cv(i - 1, j, k), l0 > 0);
		}
		return { pos: pos, idx: idx };
	}

	/** z and the two slopes of a surface z = f(x, y) at a point (central differences); null when it has no value there */
	function probe(d, x, y) {
		if (!d || d.kind !== 'surface' || d.axis !== 'z') return null;
		var at = function (a, b) { var v; try { v = d.f(a, b, 0, 0, 0, 0); } catch (e) { return NaN; } return d.cond && !d.cond(a, b, v) ? NaN : v; };
		var z = at(x, y), h = 1e-4 * Math.max(1, Math.abs(x), Math.abs(y)); if (!isFinite(z)) return null;
		var k = function (a, b) { var s = (a - b) / (2 * h), r = Math.round(s * 1e5) / 1e5; return Math.abs(r - s) < 2e-6 ? r : s; };
		return { z: z, dx: k(at(x + h, y), at(x - h, y)), dy: k(at(x, y + h), at(x, y - h)) };
	}
	return { probe: probe, makeM: makeM, analyze: analyze, compile: compile, tokenize: tokenize, fmtn: fmtn, niceStep: niceStep, ticks: ticks,
		surfaceMesh: surfaceMesh, psurfaceMesh: psurfaceMesh, curvePieces: curvePieces, implicitMesh: implicitMesh, gridMesh: gridMesh };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = G3;

/* MES 3D Graphing Calculator UI (compiler + meshing are in lib.js, prepended above as G3).
 * three.js (core only, pinned) is imported lazily from jsDelivr (unpkg as a fallback) once the page is interactive; the rows,
 * sliders and messages work without it. Camera controls are our own (orbit / pan / zoom / pinch), so no add-on modules are needed. */
(function () {
	'use strict';
	var $ = function (id) { return document.getElementById(id); };
	var KEY = 'mes-graph3d:v1';
	var THREE_URLS = ['https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js', 'https://unpkg.com/three@0.170.0/build/three.module.min.js'];
	var PALETTE = ['#c74440', '#2d70b3', '#388c46', '#6042a6', '#fa7e19', '#1b1b1b', '#e0409a', '#00968a'];
	var DEF_DOM = { x: [-5, 5], y: [-5, 5], z: [-5, 5] };
	// [name, rows (text or [text, style]), optional box [x0,x1,y0,y1,z0,z1]]
	var EXAMPLES = [
		['Paraboloid', [['z = (x^2 + y^2)/4 - 3', 'h']]],
		['Saddle', ['z = (x^2 - y^2)/5']],
		['Ripple (sinc)', [['z = 4 sin(2sqrt(x^2 + y^2))/(2sqrt(x^2 + y^2))', 'h']]],
		['Wave with sliders', ['a = 1', 'b = 0', 'z = 2sin(a x + b) cos(a y)']],
		['Sphere (equation)', ['x^2 + y^2 + z^2 = 9']],
		['Sphere (parametric)', ['(3cos(u)sin(v), 3sin(u)sin(v), 3cos(v)) {0<=u<=2π, 0<=v<=π}']],
		['Torus', ['(sqrt(x^2 + y^2) - 3)^2 + z^2 = 1']],
		['Torus (parametric)', ['((3 + cos(v))cos(u), (3 + cos(v))sin(u), sin(v))']],
		['Helix', ['(3cos(t), 3sin(t), t/3) {-4π<=t<=4π}']],
		['Möbius strip', ['((3 + v cos(u/2))cos(u), (3 + v cos(u/2))sin(u), v sin(u/2)) {0<=u<=2π, -1<=v<=1}']],
		['Cone', ['z^2 = x^2 + y^2']],
		['Hyperboloid', ['x^2 + y^2 - z^2 = 2']],
		['Helicoid', ['(v cos(u), v sin(u), u/2) {-2π<=u<=2π, -4<=v<=4}']],
		['Plane and a point', ['z = 2 - x/2 - y/3', '(2, 3, 0)']],
		['Tangent (breaks at asymptotes)', ['z = tan(x)']],
		['Heart', [['(2.25x^2 + y^2 + z^2 - 1)^3 = y^2 z^3 + 0.1125x^2 z^3', 's']], [-1.5, 1.5, -1.5, 1.5, -1.5, 1.5]],
		['Your own function', ['f(x, y) = sin(x) cos(y)', 'z = f(x/2, y/2) - 3']],
		['Spherical harmonic (sliders l, m)', ['l = 2', 'm = 1', ['(6 abs(ylm(l, m, v, u)) sin(v) cos(u), 6 abs(ylm(l, m, v, u)) sin(v) sin(u), 6 abs(ylm(l, m, v, u)) cos(v)) {0<=u<=2π, 0<=v<=π}', 'h']], [-3, 3, -3, 3, -3, 3], { l: [0, 6, 1], m: [-6, 6, 1] }],
		['Spherical harmonic on a sphere (l = 3, m = 2)', ['l = 3', 'm = 2', ['((2 + 3 ylm(l, m, v, u)) sin(v) cos(u), (2 + 3 ylm(l, m, v, u)) sin(v) sin(u), (2 + 3 ylm(l, m, v, u)) cos(v)) {0<=u<=2π, 0<=v<=π}', 'h']], [-4, 4, -4, 4, -4, 4], { l: [0, 6, 1], m: [-6, 6, 1] }],
		['Orbital shape |Y|² (l = 2, m = 0)', [['((5 ylm(2, 0, v, u))^2 sin(v) cos(u), (5 ylm(2, 0, v, u))^2 sin(v) sin(u), (5 ylm(2, 0, v, u))^2 cos(v)) {0<=u<=2π, 0<=v<=π}', 'h']], [-2, 2, -2, 2, -2, 2]]
	];
	var DEFAULT_ROWS = ['a = 1', 'z = a sin(x) cos(y)'];

	var rows = [], nextId = 1, activeId = null, deg = false, dom = cloneDom(DEF_DOM);
	var opts = { box: true, grid: true, spin: false };
	var cam = { theta: 30, phi: 24, dist: 0, tx: 0, ty: 0, tz: 0 };   // degrees; dist 0 = fit
	var P = {}, pmeta = {}, F = {}, M = G3.makeM(), env = { P: P, F: F, M: M, userFns: {} };
	var toastTimer;
	function cloneDom(d) { return { x: d.x.slice(), y: d.y.slice(), z: d.z.slice() }; }
	function toast(msg) { var t = $('g3-toast'); t.textContent = msg; t.classList.add('tu-toast--show'); clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('tu-toast--show'); }, 1500); }
	function copy(text, msg) {
		function done() { toast(msg || 'Copied'); }
		if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
		function fallback() { var ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { toast('Copy failed'); } document.body.removeChild(ta); }
	}
	function isDark() { return document.body.classList.contains('dark-mode'); }
	function fmt4(v) { return Math.abs(v) < 1e-9 ? '0' : parseFloat(v.toPrecision(4)).toString(); }

	/* ---------- state: rows, URL, localStorage ---------- */
	function pickColor() { var used = rows.map(function (r) { return r.color; }); for (var i = 0; i < PALETTE.length; i++) if (used.indexOf(PALETTE[i]) < 0) return PALETTE[i]; return PALETTE[rows.length % PALETTE.length]; }
	function addRow(text, color, show, style, wire, op) {
		var r = { id: nextId++, text: text || '', color: color || pickColor(), show: show !== false, style: style === 'h' ? 'h' : 's', wire: wire === 0 || wire === 1 ? wire : -1, op: isFinite(op) && op > 0 ? Math.min(1, op) : 1, desc: null, err: '', open: false };
		rows.push(r); return r;
	}
	function snapshot() {
		var pm = {}; Object.keys(pmeta).forEach(function (k) { pm[k] = pmeta[k].step ? [P[k], pmeta[k].min, pmeta[k].max, pmeta[k].step] : [P[k], pmeta[k].min, pmeta[k].max]; });
		return { r: rows.map(function (r) { return [r.text, r.color, r.show ? 1 : 0, r.style, r.wire, r.op]; }), d: deg ? 1 : 0, p: pm,
			b: [dom.x[0], dom.x[1], dom.y[0], dom.y[1], dom.z[0], dom.z[1]], c: [cam.theta, cam.phi, cam.dist, cam.tx, cam.ty, cam.tz].map(function (v) { return +(+v).toFixed(4); }),
			o: [opts.box ? 1 : 0, opts.grid ? 1 : 0] };
	}
	function setDomArr(b) { if (b && b.length === 6 && b.every(isFinite) && b[0] < b[1] && b[2] < b[3] && b[4] < b[5]) { dom = { x: [b[0], b[1]], y: [b[2], b[3]], z: [b[4], b[5]] }; return true; } return false; }
	function restore(s) {
		rows = []; (s.r || []).forEach(function (a) { if (typeof a === 'string') a = [a]; addRow(String(a[0] || '').slice(0, 500), /^#[0-9a-f]{6}$/i.test(a[1]) ? a[1] : null, a[2] !== 0, a[3], a[4], +a[5]); });
		deg = !!s.d; M.deg = deg;
		Object.keys(s.p || {}).forEach(function (k) { if (/^[A-Za-z]$/.test(k) && Array.isArray(s.p[k]) && s.p[k].every(isFinite)) { P[k] = s.p[k][0]; pmeta[k] = { min: s.p[k][1], max: s.p[k][2], step: s.p[k][3] > 0 ? s.p[k][3] : undefined, play: false }; } });
		setDomArr(s.b);
		if (s.c && s.c.length === 6 && s.c.every(isFinite)) cam = { theta: s.c[0], phi: s.c[1], dist: s.c[2], tx: s.c[3], ty: s.c[4], tz: s.c[5] };
		if (s.o) { opts.box = s.o[0] !== 0; opts.grid = s.o[1] !== 0; }
	}
	function encode(s) { try { return btoa(unescape(encodeURIComponent(JSON.stringify(s)))); } catch (e) { return ''; } }
	function decode(t) { try { return JSON.parse(decodeURIComponent(escape(atob(t)))); } catch (e) { return null; } }
	var saveTimer;
	function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(function () { try { localStorage.setItem(KEY, JSON.stringify(snapshot())); } catch (e) {} }, 400); }

	/* ---------- compile every row ---------- */
	var paramOrder = [];
	function compileAll() {
		env.userFns = {};
		Object.keys(F).forEach(function (k) { delete F[k]; });
		rows.forEach(function (r) { var m = /^\s*([A-Za-z])\s*\(\s*[A-Za-z]\s*(,\s*[A-Za-z]\s*){0,2}\)\s*=/.exec(r.text); if (m && !/[xyzuvte]/.test(m[1])) { env.userFns[m[1]] = true; F[m[1]] = function () { return NaN; }; } });
		var defined = {}, used = [];
		rows.forEach(function (r) {
			r.err = ''; r.desc = null;
			try {
				r.desc = G3.analyze(r.text, env);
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
	}
	function piStr(v) {   // 12.566 -> "4π", -1.5708 -> "-π/2"
		var k2 = Math.round(v / Math.PI * 2);
		if (!v || Math.abs(v / Math.PI * 2 - k2) > 1e-9) return G3.fmtn(v);
		var sg = k2 < 0 ? '-' : '', a = Math.abs(k2);
		return a % 2 === 0 ? sg + (a === 2 ? '' : a / 2) + 'π' : sg + (a === 1 ? '' : a) + 'π/2';
	}
	function rng(r) { return '[' + piStr(r.lo) + ', ' + piStr(r.hi) + ']'; }
	function describe(r) {
		if (r.err) return r.err;
		var d = r.desc; if (!d) return '';
		switch (d.kind) {
			case 'surface': return (d.def ? 'function ' + d.def + ', drawn as ' : '') + 'surface ' + d.axis + ' = f(' + (d.axis === 'z' ? 'x, y' : d.axis === 'x' ? 'y, z' : 'x, z') + ')';
			case 'def': return 'function ' + d.def;
			case 'implicit': return 'implicit surface';
			case 'curve': return 'curve, t ∈ ' + rng(d.t);
			case 'psurface': return 'parametric surface, u ∈ ' + rng(d.u) + ', v ∈ ' + rng(d.v);
			case 'point': return '(' + G3.fmtn(d.x) + ', ' + G3.fmtn(d.y) + ', ' + G3.fmtn(d.z) + ')';
			case 'param': return 'slider ' + d.name + ' = ' + G3.fmtn(d.value);
		}
		return '';
	}

	/* ---------- rows UI ---------- */
	var lastInput = null;
	function isSurf(r) { return r.desc && (r.desc.kind === 'surface' || r.desc.kind === 'psurface' || r.desc.kind === 'implicit'); }
	function wireOn(r) { return r.wire === -1 ? !(r.desc && r.desc.kind === 'implicit') : !!r.wire; }
	function autosize(t) { if (!t) return; t.style.height = 'auto'; t.style.height = (t.scrollHeight + 2) + 'px'; }
	function autosizeAll() { Array.prototype.forEach.call(document.querySelectorAll('.g3-in'), autosize); }
	window.addEventListener('resize', autosizeAll);
	if (window.ResizeObserver) { var __rw = 0; new ResizeObserver(function (en) { var w = Math.round(en[0].contentRect.width); if (w !== __rw) { __rw = w; autosizeAll(); } }).observe(document.getElementById('g3-rows')); }
	function renderRows() {
		var box = $('g3-rows'); box.innerHTML = '';
		rows.forEach(function (r) {
			var el = document.createElement('div'); el.className = 'g3-row' + (r.id === activeId ? ' is-active' : ''); el.dataset.id = r.id;
			el.innerHTML = '<input type="color" class="g3-color" aria-label="Colour" value="' + r.color + '">' +
				'<div class="g3-rowmain"><textarea class="g3-in" rows="1" wrap="soft" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" placeholder="z = x^2 - y^2  or: graph a sphere with radius 7" aria-label="Expression"></textarea><div class="g3-msg"></div></div>' +
				'<button type="button" class="g3-ibtn g3-eye" aria-label="Show or hide" aria-pressed="' + r.show + '" title="Show / hide">◉</button>' +
				'<button type="button" class="g3-ibtn g3-gear" aria-label="Style options" aria-expanded="' + r.open + '" title="Colour, grid lines, opacity">⚙</button>' +
				'<button type="button" class="g3-ibtn g3-del" aria-label="Delete" title="Delete">✕</button>' +
				'<div class="g3-opts"' + (r.open ? '' : ' hidden') + '>' +
				'<label>Colour <select class="g3-style"><option value="s">Solid</option><option value="h">By height</option></select></label>' +
				'<label><input type="checkbox" class="g3-wire"> Grid lines</label>' +
				'<label>Opacity <input type="range" class="g3-op" min="0.1" max="1" step="0.05" aria-label="Opacity"></label></div>';
			el.querySelector('.g3-in').value = r.text;
			el.querySelector('.g3-style').value = r.style;
			el.querySelector('.g3-op').value = r.op;
			box.appendChild(el); autosize(el.querySelector('.g3-in')); updateMsg(r);
		});
	}
	function rowEl(r) { return $('g3-rows').querySelector('[data-id="' + r.id + '"]'); }
	function updateMsg(r) {
		var el = rowEl(r); if (!el) return; var m = el.querySelector('.g3-msg'), w = r.err && askRow(r); m.textContent = w ? 'Press Enter to graph: ' + w.said + ' (' + w.rows[w.rows.length - 1] + ')' : describe(r); m.className = 'g3-msg' + (r.err && !w ? ' is-err' : '');
		el.querySelector('.g3-wire').checked = wireOn(r);
	}
	function rowById(id) { for (var i = 0; i < rows.length; i++) if (rows[i].id === +id) return rows[i]; return null; }
	function setActive(id) { activeId = id; Array.prototype.forEach.call($('g3-rows').children, function (el) { el.classList.toggle('is-active', +el.dataset.id === id); }); }
	function askRow(r) { try { return window.MESAsk && /[a-z]{3,}/i.test(r.text) ? MESAsk.graph(/^(graph|plot|draw|sketch|show)\b/i.test(r.text) ? r.text : 'graph ' + r.text, 3) : null; } catch (e) { return null; } }
	var boxRows = $('g3-rows');
	boxRows.addEventListener('input', function (e) {
		var el = e.target.closest('.g3-row'); if (!el) return; var r = rowById(el.dataset.id), c = e.target.classList;
		if (c.contains('g3-in')) { if (/[\r\n]/.test(e.target.value)) e.target.value = e.target.value.replace(/[\r\n]+/g, ' '); autosize(e.target); r.text = e.target.value; changed(); }
		else if (c.contains('g3-color')) { r.color = e.target.value; restyle(r); saveSoon(); }
		else if (c.contains('g3-op')) { r.op = parseFloat(e.target.value); restyle(r); saveSoon(); }
	});
	boxRows.addEventListener('change', function (e) {
		var el = e.target.closest('.g3-row'); if (!el) return; var r = rowById(el.dataset.id), c = e.target.classList;
		if (c.contains('g3-style')) { r.style = e.target.value; restyle(r); saveSoon(); }
		else if (c.contains('g3-wire')) { r.wire = e.target.checked ? 1 : 0; restyle(r); saveSoon(); }
	});
	boxRows.addEventListener('focusin', function (e) { var el = e.target.closest('.g3-row'); if (!el) return; if (e.target.classList.contains('g3-in')) lastInput = e.target; setActive(+el.dataset.id); });
	boxRows.addEventListener('click', function (e) {
		var el = e.target.closest('.g3-row'); if (!el) return; var r = rowById(el.dataset.id), b;
		if ((b = e.target.closest('.g3-eye'))) { r.show = !r.show; b.setAttribute('aria-pressed', String(r.show)); restyle(r); saveSoon(); }
		else if ((b = e.target.closest('.g3-gear'))) { r.open = !r.open; b.setAttribute('aria-expanded', String(r.open)); el.querySelector('.g3-opts').hidden = !r.open; }
		else if (e.target.closest('.g3-del')) {
			rows = rows.filter(function (x) { return x !== r; }); if (!rows.length) addRow('');
			if (activeId === r.id) activeId = rows[rows.length - 1].id;
			renderRows(); changed();
		}
	});
	boxRows.addEventListener('keydown', function (e) {
		if (e.key === 'Enter' && e.target.classList.contains('g3-in')) {
			e.preventDefault(); var el = e.target.closest('.g3-row'), r = rowById(el.dataset.id), idx = rows.indexOf(r);
			var w = r.err && askRow(r);
			if (w) {   // words -> equation rows (main_js/mes-ask.js): "graph a sphere with radius 7"
				r.text = w.rows[w.rows.length - 1];
				w.rows.slice(0, -1).forEach(function (t, k) { var pr = addRow(t); rows.splice(rows.length - 1, 1); rows.splice(idx + k, 0, pr); });
				if (w.meta) { Object.keys(w.meta).forEach(function (n) { var q = w.meta[n]; pmeta[n] = { min: q[0], max: q[1], step: q[2], play: false }; }); shownParams = ''; }
				if (w.dom && setDomArr(w.dom)) { renderDom(); domChanged(); } renderRows(); changed(); toast('Read as: ' + w.said); var ie = rowEl(r) && rowEl(r).querySelector('.g3-in'); if (ie) ie.focus(); return;
			}
			var nr = addRow(''); rows.splice(rows.length - 1, 1); rows.splice(idx + 1, 0, nr); renderRows(); changed();
			rowEl(nr).querySelector('.g3-in').focus();
		}
	});
	function resetParams() { Object.keys(P).forEach(function (k) { delete P[k]; }); pmeta = {}; }
	$('g3-add').addEventListener('click', function () { var r = addRow(''); renderRows(); changed(); rowEl(r).querySelector('.g3-in').focus(); });
	$('g3-clear').addEventListener('click', function () { rows = []; resetParams(); var r = addRow(''); activeId = r.id; renderRows(); changed(); rowEl(r).querySelector('.g3-in').focus(); });
	var ex = $('g3-examples'); ex.innerHTML = '<option value="">Examples…</option>' + EXAMPLES.map(function (e, i) { return '<option value="' + i + '">' + e[0] + '</option>'; }).join('');
	ex.addEventListener('change', function () {
		if (ex.value === '') return; var e = EXAMPLES[+ex.value]; ex.value = '';
		loadExample(e);
	});
	function loadExample(e) {
		rows = []; resetParams();
		e[1].forEach(function (t) { if (Array.isArray(t)) addRow(t[0], null, true, t[1]); else addRow(t); });
		dom = cloneDom(DEF_DOM); if (e[2]) setDomArr(e[2]);
		if (e[3]) Object.keys(e[3]).forEach(function (n) { var q = e[3][n]; pmeta[n] = { min: q[0], max: q[1], step: q[2], play: false }; });
		shownParams = '';
		deg = false; setDeg();   // the examples are written in radians (π ranges)
		activeId = rows[rows.length - 1].id; renderRows(); renderDom(); domChanged(); homeView(); changed();
	}
	$('g3-keys').addEventListener('mousedown', function (e) { if (e.target.closest('button')) e.preventDefault(); });
	$('g3-keys').addEventListener('click', function (e) {
		var b = e.target.closest('button'); if (!b) return;
		var inp = lastInput && document.body.contains(lastInput) ? lastInput : $('g3-rows').querySelector('.g3-in'); if (!inp) return;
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
		shownParams = sig; var box = $('g3-params');
		if (!paramOrder.length) { box.innerHTML = ''; return; }
		box.innerHTML = '<h3>Sliders</h3>' + paramOrder.map(function (n) {
			var m = pmeta[n];
			return '<div class="g3-param" data-n="' + n + '"><b>' + n + '</b><input type="range" min="' + m.min + '" max="' + m.max + '" step="' + (m.step || 'any') + '" value="' + P[n] + '" aria-label="Value of ' + n + '">' +
				'<input class="g3-num" type="text" inputmode="decimal" value="' + G3.fmtn(P[n]) + '" aria-label="' + n + ' value"><button type="button" class="g3-ibtn g3-play" aria-pressed="' + !!m.play + '" title="Animate" aria-label="Animate ' + n + '">' + (m.play ? '❚❚' : '▶') + '</button>' +
				'<div class="g3-lim"><span>min <input class="g3-min" type="text" inputmode="decimal" value="' + m.min + '"></span><span>max <input class="g3-max" type="text" inputmode="decimal" value="' + m.max + '"></span></div></div>';
		}).join('');
	}
	function refreshParamValues() {
		Array.prototype.forEach.call($('g3-params').querySelectorAll('.g3-param'), function (el) {
			var n = el.dataset.n; if (document.activeElement === el.querySelector('.g3-num')) return;
			el.querySelector('input[type=range]').value = P[n]; el.querySelector('.g3-num').value = G3.fmtn(P[n]);
		});
	}
	function setParam(n, v) {
		P[n] = v; var m = pmeta[n];
		if (m && m.row) { var r = rowById(m.row); if (r) { r.text = n + ' = ' + G3.fmtn(v); var inp = rowEl(r) && rowEl(r).querySelector('.g3-in'); if (inp && document.activeElement !== inp) { inp.value = r.text; autosize(inp); } r.desc.value = v; updateMsg(r); } }
		scheduleBuild(true); saveSoon();
	}
	$('g3-params').addEventListener('input', function (e) {
		var el = e.target.closest('.g3-param'); if (!el) return; var n = el.dataset.n, m = pmeta[n];
		if (e.target.type === 'range') { var v = parseFloat(e.target.value); el.querySelector('.g3-num').value = G3.fmtn(v); setParam(n, v); }
		else if (e.target.classList.contains('g3-num')) { var v2 = parseFloat(e.target.value); if (isFinite(v2)) { if (v2 < m.min) m.min = v2; if (v2 > m.max) m.max = v2; var rg = el.querySelector('input[type=range]'); rg.min = m.min; rg.max = m.max; rg.value = v2; setParam(n, v2); } }
		else if (e.target.classList.contains('g3-min') || e.target.classList.contains('g3-max')) {
			var lo = parseFloat(el.querySelector('.g3-min').value), hi = parseFloat(el.querySelector('.g3-max').value);
			if (isFinite(lo) && isFinite(hi) && lo < hi) { m.min = lo; m.max = hi; var rg2 = el.querySelector('input[type=range]'); rg2.min = lo; rg2.max = hi; saveSoon(); }
		}
	});
	$('g3-params').addEventListener('click', function (e) {
		var b = e.target.closest('.g3-play'); if (!b) return; var n = b.closest('.g3-param').dataset.n; pmeta[n].play = !pmeta[n].play; b.setAttribute('aria-pressed', String(pmeta[n].play)); b.textContent = pmeta[n].play ? '❚❚' : '▶'; if (pmeta[n].play) startAnim();
	});
	var animOn = false, lastT = 0, dir = {};
	function startAnim() { if (animOn) return; animOn = true; lastT = performance.now(); requestAnimationFrame(tick); }
	function tick(now) {
		var dt = Math.min(0.1, (now - lastT) / 1000); lastT = now; var anyOn = false;
		paramOrder.forEach(function (n) {
			var m = pmeta[n]; if (!m.play) return; anyOn = true;
			var d = dir[n] || 1, span = m.max - m.min, v = P[n] + d * span / 6 * dt;
			if (v > m.max) { v = m.max; dir[n] = -1; } else if (v < m.min) { v = m.min; dir[n] = 1; }
			setParam(n, v);
		});
		refreshParamValues();
		if (anyOn) requestAnimationFrame(tick); else animOn = false;
	}

	/* ---------- box (domain) inputs ---------- */
	function renderDom() {
		Array.prototype.forEach.call($('g3-domain').querySelectorAll('input[data-ax]'), function (inp) { inp.value = G3.fmtn(dom[inp.dataset.ax][+inp.dataset.i]); inp.classList.remove('is-err'); });
	}
	function evalConst(s) { try { var c = G3.compile(s, { P: {}, F: {}, M: M, userFns: {} }); if (c.used.params.length || c.used.x || c.used.y || c.used.z || c.used.u || c.used.v || c.used.t) return NaN; return c.fn(0, 0, 0, 0, 0, 0); } catch (e) { return NaN; } }
	$('g3-domain').addEventListener('input', function (e) {
		var inp = e.target; if (!inp.dataset.ax) return;
		var ax = inp.dataset.ax, row = inp.parentNode.querySelectorAll('input'), lo = evalConst(row[0].value), hi = evalConst(row[1].value);
		var good = isFinite(lo) && isFinite(hi) && lo < hi && hi - lo < 1e7;
		row[0].classList.toggle('is-err', !good); row[1].classList.toggle('is-err', !good);
		if (!good) return;
		dom[ax] = [lo, hi]; domChanged(); saveSoon();
	});
	$('g3-dom-reset').addEventListener('click', function () { dom = cloneDom(DEF_DOM); renderDom(); domChanged(); saveSoon(); });

	/* ---------- 3D engine ---------- */
	var T = null, renderer = null, scene, camera, plotGroup, helperGroup, clips = [], hoverDot, raycaster;
	var canvas = $('g3-canvas'), stage = $('g3-stage'), overlay = $('g3-overlay'), labelBox = $('g3-labels');
	var W = 0, H = 0, S = 10, L = { cx: 0, cy: 0, cz: 0, kx: 1, ky: 1, kz: 1, hx: 5, hy: 5, hz: 5 }, labels = [];
	function colors() {
		return isDark() ? { bg: '#161618', box: '#6a6a74', axis: '#a6a6ae', grid: '#2c2c32', gridMajor: '#3a3a42', ink: '#e8e8ea' }
			: { bg: '#ffffff', box: '#8a919c', axis: '#4a5160', grid: '#e4e7eb', gridMajor: '#cdd2d9', ink: '#1b1b1b' };
	}
	function inkColor(c) { return isDark() && (c === '#1b1b1b' || c === '#000000') ? '#e8e8ea' : c; }
	function layout() {
		var rx = dom.x[1] - dom.x[0], ry = dom.y[1] - dom.y[0], rz = dom.z[1] - dom.z[0], mx = Math.max(rx, ry, rz), mn = Math.min(rx, ry, rz);
		var uniform = mx / mn <= 4;   // similar ranges: true proportions; very different ranges: stretch every axis to a cube
		L.kx = S / (uniform ? mx : rx); L.ky = S / (uniform ? mx : ry); L.kz = S / (uniform ? mx : rz);
		L.cx = (dom.x[0] + dom.x[1]) / 2; L.cy = (dom.y[0] + dom.y[1]) / 2; L.cz = (dom.z[0] + dom.z[1]) / 2;
		L.hx = rx * L.kx / 2; L.hy = ry * L.ky / 2; L.hz = rz * L.kz / 2;
		if (T) {
			var e = 1e-4 * S;
			clips[0].set(new T.Vector3(-1, 0, 0), L.hx + e); clips[1].set(new T.Vector3(1, 0, 0), L.hx + e);
			clips[2].set(new T.Vector3(0, -1, 0), L.hy + e); clips[3].set(new T.Vector3(0, 1, 0), L.hy + e);
			clips[4].set(new T.Vector3(0, 0, -1), L.hz + e); clips[5].set(new T.Vector3(0, 0, 1), L.hz + e);
		}
	}
	function sx(x) { return (x - L.cx) * L.kx; } function sy(y) { return (y - L.cy) * L.ky; } function sz(z) { return (z - L.cz) * L.kz; }
	function V(x, y, z) { return new T.Vector3(sx(x), sy(y), sz(z)); }

	function webglOK() { try { var c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch (e) { return false; } }
	function fail(msg) { overlay.hidden = false; overlay.innerHTML = msg; }
	function loadThree(i) {
		var imp;
		try { imp = new Function('u', 'return import(u)'); } catch (e) { return Promise.reject(e); }
		return imp(THREE_URLS[i]).catch(function (e) { if (i + 1 < THREE_URLS.length) return loadThree(i + 1); throw e; });
	}
	function boot() {
		if (!webglOK()) { fail('Your browser or device has WebGL turned off, so the 3D graph cannot be drawn.<br>Try another browser, or turn on hardware acceleration in its settings.'); return; }
		loadThree(0).then(function (mod) {
			try { initEngine(mod); } catch (e) { fail('The 3D graph could not start (' + String(e && e.message || e).replace(/</g, '&lt;') + ').'); if (window.console) console.error(e); }
		}, function () {
			fail('The 3D engine (three.js) could not be loaded from the CDN.<br>Check your connection or any script / ad blocker, then reload the page.');
		});
	}
	function initEngine(mod) {
		T = mod;
		renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false });
		renderer.localClippingEnabled = true;
		scene = new T.Scene();
		camera = new T.PerspectiveCamera(32, 1, 0.1, 2000); camera.up.set(0, 0, 1);
		for (var i = 0; i < 6; i++) clips.push(new T.Plane(new T.Vector3(1, 0, 0), 0));
		scene.add(new T.HemisphereLight(0xffffff, 0x8a8f99, 1.4));
		headLight = new T.DirectionalLight(0xffffff, 1.9); scene.add(headLight); scene.add(headLight.target);
		helperGroup = new T.Group(); plotGroup = new T.Group(); scene.add(helperGroup); scene.add(plotGroup);
		hoverDot = new T.Mesh(new T.SphereGeometry(0.11, 16, 12), new T.MeshBasicMaterial({ color: 0x111111, depthTest: false }));
		hoverDot.renderOrder = 10; hoverDot.visible = false; scene.add(hoverDot);
		raycaster = new T.Raycaster();
		overlay.hidden = true;
		layout(); resize(true); buildHelpers(); rebuildAll(false); requestRender();
	}
	var headLight = null;

	/* ----- Value at a point: a pin on every surface z = f(x, y), with its slopes ----- */
	var pin = { x: null, y: null }, pinGroup = null;
	function pinFix() { ['x', 'y'].forEach(function (a) { var d = dom[a]; if (pin[a] == null) pin[a] = +(d[0] + (d[1] - d[0]) * 0.65).toPrecision(3); pin[a] = Math.max(d[0], Math.min(d[1], pin[a])); }); }
	function pinPaint() {
		if (pinGroup) { pinGroup.children.slice().forEach(function (c) { c.geometry.dispose(); c.material.dispose(); }); scene.remove(pinGroup); pinGroup = null; }
		var on = $('g3-probe').open; if (!on) { requestRender(); return; } pinFix();
		['x', 'y'].forEach(function (a) { var d = dom[a], r = $('g3-p' + a), n = $('g3-p' + a + 'n'); if (document.activeElement !== r) r.value = Math.round((pin[a] - d[0]) / (d[1] - d[0]) * 1000); if (document.activeElement !== n) n.value = G3.fmtn(pin[a]); });
		var L2 = rows.filter(function (r) { return r.show && !r.err && r.desc && r.desc.kind === 'surface' && r.desc.axis === 'z'; }), html = '';
		if (T && renderer) { pinGroup = new T.Group(); scene.add(pinGroup); }
		L2.forEach(function (r) {
			var p = G3.probe(r.desc, pin.x, pin.y); html += '<p><i style="background:' + inkColor(r.color) + '"></i>' + (p ? 'z = <b>' + G3.fmtn(+p.z.toPrecision(6)) + '</b><br><span>slope along x ' + (isFinite(p.dx) ? G3.fmtn(+p.dx.toPrecision(5)) : '&ndash;') + ', along y ' + (isFinite(p.dy) ? G3.fmtn(+p.dy.toPrecision(5)) : '&ndash;') + '</span>' : 'no value here') + '</p>';
			if (!p || !pinGroup || p.z < dom.z[0] || p.z > dom.z[1]) return;
			var s = new T.Mesh(new T.SphereGeometry(0.14, 18, 12), new T.MeshBasicMaterial({ color: isDark() ? 0xffffff : 0x111111, depthTest: false })); s.renderOrder = 11; s.position.copy(V(pin.x, pin.y, p.z)); pinGroup.add(s);
		});
		if (pinGroup && L2.length) { var a = V(pin.x, pin.y, dom.z[0]), b = V(pin.x, pin.y, dom.z[1]), g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([a.x, a.y, a.z, b.x, b.y, b.z]), 3)); var ln = new T.Line(g, new T.LineBasicMaterial({ color: isDark() ? 0xffffff : 0x111111, transparent: true, opacity: 0.55, depthTest: false })); ln.renderOrder = 10; pinGroup.add(ln); }
		$('g3-pout').innerHTML = html || '<p>Type a surface such as z = x^2 - y^2 first.</p>'; requestRender();
	}
	$('g3-probe').addEventListener('toggle', pinPaint);
	$('g3-probe').addEventListener('input', function (e) {
		var a = /^g3-px/.test(e.target.id) ? 'x' : 'y', d = dom[a], v;
		if (e.target.type === 'range') v = d[0] + (d[1] - d[0]) * e.target.value / 1000; else { v = evalConst(e.target.value); if (v == null || !isFinite(v)) return; }
		pin[a] = +(+v).toPrecision(4); pinPaint();
	});

	/* ----- meshes ----- */
	var VIRIDIS = ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'];
	var vir = null;
	function heat(s, out) {
		if (!vir) vir = VIRIDIS.map(function (h) { return new T.Color(h); });
		s = Math.max(0, Math.min(1, s)) * (vir.length - 1); var i = Math.min(vir.length - 2, Math.floor(s));
		return out.copy(vir[i]).lerp(vir[i + 1], s - i);
	}
	function heightColors(pos) {
		var n = pos.length / 3, col = new Float32Array(n * 3), c = new T.Color();
		for (var q = 0; q < n; q++) { heat((pos[q * 3 + 2] + L.hz) / (2 * L.hz), c); col[q * 3] = c.r; col[q * 3 + 1] = c.g; col[q * 3 + 2] = c.b; }
		return col;
	}
	function quality(kind, busy) {
		var nSurf = rows.filter(function (r) { return r.show && isSurf(r); }).length;
		if (kind === 'surface') return busy ? 44 : nSurf <= 2 ? 140 : nSurf <= 4 ? 100 : 70;
		if (kind === 'psurface') return busy ? 40 : nSurf <= 2 ? 110 : 80;
		if (kind === 'implicit') return busy ? 28 : nSurf <= 2 ? 60 : 44;
		if (kind === 'curve') return busy ? 500 : 2000;
		return 0;
	}
	function gridGeometry(m) {
		var n = m.pos.length / 3, pos = new Float32Array(n * 3);
		for (var q = 0; q < n; q++) if (m.ok[q]) { pos[q * 3] = sx(m.pos[q * 3]); pos[q * 3 + 1] = sy(m.pos[q * 3 + 1]); pos[q * 3 + 2] = sz(m.pos[q * 3 + 2]); }
		var g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setIndex(m.idx); g.computeVertexNormals();
		g.setAttribute('color', new T.BufferAttribute(heightColors(pos), 3));
		// grid lines: about 20 each way along the sample grid
		var nu = m.nu, nv = m.nv, su = Math.max(1, Math.round(nu / 20)), sv = Math.max(1, Math.round(nv / 20)), seg = [];
		function push(p, r) { seg.push(pos[p * 3], pos[p * 3 + 1], pos[p * 3 + 2], pos[r * 3], pos[r * 3 + 1], pos[r * 3 + 2]); }
		function stops(n, st) { var out = []; for (var k = 0; k < n; k += st) out.push(k); out.push(n); return out; }
		stops(nv, sv).forEach(function (j) { for (var i = 0; i < nu; i++) { var a = j * (nu + 1) + i; if (m.ok[a] && m.ok[a + 1] && !m.hb[a]) push(a, a + 1); } });
		stops(nu, su).forEach(function (i) { for (var j = 0; j < nv; j++) { var a = j * (nu + 1) + i; if (m.ok[a] && m.ok[a + nu + 1] && !m.vb[a]) push(a, a + nu + 1); } });
		var lg = new T.BufferGeometry(); lg.setAttribute('position', new T.BufferAttribute(new Float32Array(seg), 3));
		return { mesh: g, lines: lg };
	}
	function netsGeometry(m) {
		var n = m.pos.length / 3, pos = new Float32Array(n * 3);
		for (var q = 0; q < n; q++) { pos[q * 3] = sx(m.pos[q * 3]); pos[q * 3 + 1] = sy(m.pos[q * 3 + 1]); pos[q * 3 + 2] = sz(m.pos[q * 3 + 2]); }
		var g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setIndex(m.idx); g.computeVertexNormals();
		g.setAttribute('color', new T.BufferAttribute(heightColors(pos), 3));
		return { mesh: g, lines: null };
	}
	function disposeObj(o) {
		if (!o) return;
		o.traverse(function (c) { if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); });
		if (o.parent) o.parent.remove(o);
	}
	function surfMaterial(r) {
		var op = r.op, height = r.style === 'h';
		return new T.MeshPhongMaterial({ color: height ? 0xffffff : new T.Color(r.color), vertexColors: height, side: T.DoubleSide, clippingPlanes: clips,
			transparent: op < 0.99, opacity: op, depthWrite: op >= 0.99, shininess: 35, specular: 0x262626,
			polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
	}
	function lineColor(r) { var c = new T.Color(r.style === 'h' ? '#202020' : r.color); if (r.style !== 'h') c.multiplyScalar(0.45); return c; }
	// geometry key: anything that changes the shape. Colour, opacity, style and grid lines only restyle.
	function geoKey(r, busy) {
		var d = r.desc, vals = d.params.map(function (n) { return n + '=' + P[n]; }).join(',');
		var defs = Object.keys(env.userFns).length ? JSON.stringify(P) + rows.map(function (o) { return o.text; }).join('\n') : '';
		return [r.text, vals, defs, JSON.stringify(dom), deg, quality(d.kind, busy)].join('|');
	}
	function buildRow(r, busy) {
		var d = r.desc;
		if (!T || !d || r.err || !r.show || ['surface', 'psurface', 'implicit', 'curve', 'point'].indexOf(d.kind) < 0) { disposeObj(r.obj); r.obj = null; r.key = null; return; }
		var key = geoKey(r, busy);
		if (r.obj && r.key === key) { restyle(r); return; }
		disposeObj(r.obj); r.obj = null; r.key = key; r.lbl = null;
		var grp = new T.Group(), n = quality(d.kind, busy), geo;
		try {
			if (d.kind === 'surface' || d.kind === 'psurface' || d.kind === 'implicit') {
				geo = d.kind === 'surface' ? gridGeometry(G3.surfaceMesh(d, dom, n)) : d.kind === 'psurface' ? gridGeometry(G3.psurfaceMesh(d, dom, n)) : netsGeometry(G3.implicitMesh(d, dom, n));
				var mesh = new T.Mesh(geo.mesh, surfMaterial(r)); mesh.userData.row = r.id; mesh.userData.pick = true; grp.add(mesh);
				var lines;
				if (geo.lines) lines = new T.LineSegments(geo.lines, new T.LineBasicMaterial({ color: lineColor(r), transparent: true, opacity: 0.5, clippingPlanes: clips }));
				else lines = new T.Mesh(geo.mesh, new T.MeshBasicMaterial({ color: lineColor(r), wireframe: true, transparent: true, opacity: 0.22, clippingPlanes: clips }));
				lines.userData.wire = true; grp.add(lines);
			} else if (d.kind === 'curve') {
				var rad = 0.045 * S / 10;
				G3.curvePieces(d, dom, n).forEach(function (pc) {
					var pts = pc.map(function (p) { return V(p[0], p[1], p[2]); });
					var curve = new T.CatmullRomCurve3(pts, false, 'centripetal'); curve.arcLengthDivisions = Math.max(200, pts.length * 2);
					grp.add(new T.Mesh(new T.TubeGeometry(curve, Math.min(4000, pts.length * 2), rad, 8, false),
						new T.MeshPhongMaterial({ color: new T.Color(inkColor(r.color)), clippingPlanes: clips, shininess: 40 })));
				});
			} else if (d.kind === 'point') {
				if ([d.x, d.y, d.z].every(isFinite) && inBox(d.x, d.y, d.z)) {
					var sp = new T.Mesh(new T.SphereGeometry(0.16, 20, 14), new T.MeshPhongMaterial({ color: new T.Color(inkColor(r.color)) }));
					sp.position.copy(V(d.x, d.y, d.z)); grp.add(sp);
					r.lbl = { p: sp.position.clone(), text: '(' + G3.fmtn(d.x) + ', ' + G3.fmtn(d.y) + ', ' + G3.fmtn(d.z) + ')' };
				}
			}
		} catch (e) { disposeObj(grp); r.obj = null; r.key = null; return; }   // a row that throws while meshing just does not draw
		r.obj = grp; plotGroup.add(grp); restyle(r, true);
	}
	function inBox(x, y, z) { return x >= dom.x[0] && x <= dom.x[1] && y >= dom.y[0] && y <= dom.y[1] && z >= dom.z[0] && z <= dom.z[1]; }
	function restyle(r, quiet) {
		if (!T) return;
		if (!r.obj) { if (r.show && r.desc && !r.err && !quiet) scheduleBuild(false); return; }
		r.obj.visible = r.show;
		r.obj.children.forEach(function (c) {
			if (c.userData.wire) { c.visible = wireOn(r); c.material.color.copy(lineColor(r)); c.material.opacity = (c.isLineSegments ? 0.5 : 0.22) * Math.max(0.35, r.op); return; }
			if (c.userData.pick) {
				var height = r.style === 'h';
				if (c.material.vertexColors !== height) { c.material.vertexColors = height; c.material.needsUpdate = true; }
				c.material.color.set(height ? 0xffffff : r.color);
				var tr = r.op < 0.99; if (c.material.transparent !== tr) { c.material.transparent = tr; c.material.depthWrite = !tr; c.material.needsUpdate = true; }
				c.material.opacity = r.op;
			} else if (c.material) { c.material.color.set(inkColor(r.color)); c.material.transparent = r.op < 0.99; c.material.opacity = r.op; }
		});
		if (!quiet) { syncLabels(); requestRender(); }
	}

	/* ----- rebuild scheduling: coarse while sliders move / animate, fine shortly after ----- */
	var buildPending = false, buildBusy = false, fineTimer = null;
	function scheduleBuild(busy) {
		if (!T) return;
		buildBusy = buildBusy || !!busy;
		if (!buildPending) { buildPending = true; requestAnimationFrame(function () { buildPending = false; var b = buildBusy; buildBusy = false; rebuildAll(b); }); }
		clearTimeout(fineTimer);
		if (busy) fineTimer = setTimeout(function () { scheduleBuild(false); }, 260);
	}
	function rebuildAll(busy) {
		if (!T) return;
		var live = {};
		rows.forEach(function (r) { live[r.id] = 1; buildRow(r, busy); });
		plotGroup.children.slice().forEach(function (g) { var keep = rows.some(function (r) { return r.obj === g; }); if (!keep) disposeObj(g); });
		syncLabels(); if ($('g3-probe').open) pinPaint(); requestRender();
	}

	/* ----- box, grid, axes, labels ----- */
	function lineSeg(pts, color, opacity) {
		var g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pts), 3));
		return new T.LineSegments(g, new T.LineBasicMaterial({ color: new T.Color(color), transparent: opacity < 1, opacity: opacity == null ? 1 : opacity }));
	}
	function buildHelpers() {
		if (!T) return;
		helperGroup.children.slice().forEach(disposeObj);
		var c = colors(), hx = L.hx, hy = L.hy, hz = L.hz, tx = G3.ticks(dom.x[0], dom.x[1], 6), ty = G3.ticks(dom.y[0], dom.y[1], 6), tz = G3.ticks(dom.z[0], dom.z[1], 6);
		renderer.setClearColor(new T.Color(c.bg), 1);
		var floor = opts.box ? -hz : Math.max(-hz, Math.min(hz, sz(0)));
		if (opts.grid) {
			var gp = [], gm = [];
			// minor lines at a fifth of the tick step (when not too dense), major lines at the ticks
			[[tx, 'x'], [ty, 'y']].forEach(function (pair) {
				var t = pair[0], ax = pair[1], minor = t.step / 5, lo = dom[ax][0], hi = dom[ax][1];
				var count = (hi - lo) / minor;
				for (var k = Math.ceil(lo / minor - 1e-9); k * minor <= hi + 1e-9; k++) {
					var v = k * minor, major = Math.abs(Math.round(k / 5) * 5 - k) < 1e-9;
					if (!major && count > 80) continue;
					var arr = major ? gm : gp;
					if (ax === 'x') arr.push(sx(v), -hy, floor, sx(v), hy, floor); else arr.push(-hx, sy(v), floor, hx, sy(v), floor);
				}
			});
			helperGroup.add(lineSeg(gp, c.grid, 1)); helperGroup.add(lineSeg(gm, c.gridMajor, 1));
		}
		if (opts.box) {
			var e = [];
			[[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (p, i, a) {
				var q = a[(i + 1) % 4];
				e.push(p[0] * hx, p[1] * hy, -hz, q[0] * hx, q[1] * hy, -hz, p[0] * hx, p[1] * hy, hz, q[0] * hx, q[1] * hy, hz, p[0] * hx, p[1] * hy, -hz, p[0] * hx, p[1] * hy, hz);
			});
			helperGroup.add(lineSeg(e, c.box, 1));
		} else {
			var ox = Math.max(-hx, Math.min(hx, sx(0))), oy = Math.max(-hy, Math.min(hy, sy(0))), oz = Math.max(-hz, Math.min(hz, sz(0)));
			helperGroup.add(lineSeg([-hx, oy, oz, hx, oy, oz, ox, -hy, oz, ox, hy, oz, ox, oy, -hz, ox, oy, hz], c.axis, 1));
			var cone = new T.ConeGeometry(0.12, 0.42, 14), cm = new T.MeshBasicMaterial({ color: new T.Color(c.axis) });
			[[hx, oy, oz, 0, 0, -Math.PI / 2], [ox, hy, oz, 0, 0, 0], [ox, oy, hz, Math.PI / 2, 0, 0]].forEach(function (a, i) {
				var m = new T.Mesh(i ? cone.clone() : cone, cm.clone()); m.position.set(a[0], a[1], a[2]); m.rotation.set(a[3], a[4], a[5]); helperGroup.add(m);
			});
		}
		// labels
		labels.forEach(function (l) { l.el.remove(); }); labels = [];
		function addLabel(text, cls, fn) { var el = document.createElement('span'); el.className = 'g3-label' + (cls ? ' ' + cls : ''); el.textContent = text; labelBox.appendChild(el); labels.push({ el: el, fn: fn }); }
		var off = 0.55;
		if (opts.box) {
			// x ticks along the bottom edge on the camera's side of y, y ticks along the camera's side of x, z ticks up the leftmost vertical edge
			tx.values.forEach(function (v) { addLabel(G3.fmtn(v), '', function (s) { return [sx(v), s.ys * (hy + off), -hz]; }); });
			ty.values.forEach(function (v) { addLabel(G3.fmtn(v), '', function (s) { return [s.xs * (hx + off), sy(v), -hz]; }); });
			tz.values.forEach(function (v) { addLabel(G3.fmtn(v), '', function (s) { return [s.zc[0] * (hx + off * 0.7), s.zc[1] * (hy + off * 0.7), sz(v)]; }); });
			addLabel('x', 'g3-label--axis', function (s) { return [0, s.ys * (hy + off * 2.6), -hz]; });
			addLabel('y', 'g3-label--axis', function (s) { return [s.xs * (hx + off * 2.6), 0, -hz]; });
			addLabel('z', 'g3-label--axis', function (s) { return [s.zc[0] * (hx + off * 1.6), s.zc[1] * (hy + off * 1.6), 0]; });
		} else {
			var ox2 = Math.max(-hx, Math.min(hx, sx(0))), oy2 = Math.max(-hy, Math.min(hy, sy(0))), oz2 = Math.max(-hz, Math.min(hz, sz(0)));
			tx.values.forEach(function (v) { if (v !== 0) addLabel(G3.fmtn(v), '', function () { return [sx(v), oy2 - off * 0.8, oz2]; }); });
			ty.values.forEach(function (v) { if (v !== 0) addLabel(G3.fmtn(v), '', function () { return [ox2 - off * 0.8, sy(v), oz2]; }); });
			tz.values.forEach(function (v) { if (v !== 0) addLabel(G3.fmtn(v), '', function () { return [ox2 - off * 0.6, oy2 - off * 0.6, sz(v)]; }); });
			addLabel('x', 'g3-label--axis', function () { return [hx + off * 1.4, oy2, oz2]; });
			addLabel('y', 'g3-label--axis', function () { return [ox2, hy + off * 1.4, oz2]; });
			addLabel('z', 'g3-label--axis', function () { return [ox2, oy2, hz + off * 1.4]; });
		}
		syncLabels(); requestRender();
	}
	var pointLabels = [];
	function syncLabels() {
		pointLabels.forEach(function (l) { l.el.remove(); }); pointLabels = [];
		rows.forEach(function (r) {
			if (!r.show || !r.lbl || !r.obj) return;
			var el = document.createElement('span'); el.className = 'g3-label g3-label--pt'; el.textContent = r.lbl.text; labelBox.appendChild(el);
			var p = r.lbl.p; pointLabels.push({ el: el, fn: function () { return [p.x, p.y, p.z]; }, dx: 10, dy: -12, left: true });
		});
	}
	var tmpV = null;
	function placeLabels() {
		if (!tmpV) tmpV = new T.Vector3();
		var cp = camera.position, side = { xs: cp.x < 0 ? -1 : 1, ys: cp.y < 0 ? -1 : 1, zc: [1, 1] }, best = Infinity;
		// z labels: the vertical box edge that is furthest left on screen
		[[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (c) { tmpV.set(c[0] * L.hx, c[1] * L.hy, 0).project(camera); if (tmpV.x < best) { best = tmpV.x; side.zc = c; } });
		labels.concat(pointLabels).forEach(function (l) {
			var p = l.fn(side); tmpV.set(p[0], p[1], p[2]).project(camera);
			if (tmpV.z > 1 || tmpV.z < -1) { l.el.style.visibility = 'hidden'; return; }
			var x = (tmpV.x + 1) / 2 * W, y = (1 - tmpV.y) / 2 * H;
			l.el.style.visibility = '';
			l.el.style.transform = l.left ? 'translate(' + (x + l.dx).toFixed(1) + 'px,' + (y + l.dy).toFixed(1) + 'px) translateY(-50%)' : 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-50%)';
			l.sx = x; l.sy = y;
		});
	}

	/* ----- camera ----- */
	function radius() { return Math.sqrt(L.hx * L.hx + L.hy * L.hy + L.hz * L.hz); }
	function fitDist() {
		var v = camera.fov * Math.PI / 180, h = 2 * Math.atan(Math.tan(v / 2) * camera.aspect);
		return radius() * 1.04 / Math.sin(Math.min(v, h) / 2);
	}
	function updateCamera() {
		var th = cam.theta * Math.PI / 180, ph = cam.phi * Math.PI / 180, d = cam.dist || fitDist();
		camera.position.set(cam.tx + d * Math.cos(ph) * Math.cos(th), cam.ty + d * Math.cos(ph) * Math.sin(th), cam.tz + d * Math.sin(ph));
		camera.lookAt(cam.tx, cam.ty, cam.tz); camera.updateMatrixWorld();
		// head light: above and to the left of the camera, so shading stays readable while rotating
		var right = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
		headLight.position.copy(camera.position).addScaledVector(up, d * 0.6).addScaledVector(right, -d * 0.35);
		headLight.target.position.set(cam.tx, cam.ty, cam.tz);
	}
	var VIEWS = { home: [30, 24], iso: [45, 35.264], top: [-90, 89.9], front: [-90, 0], side: [0, 0] };
	var tween = null;
	function goView(name, keepTarget) {
		var v = VIEWS[name], th0 = cam.theta, dth = ((v[0] - th0) % 360 + 540) % 360 - 180;
		tween = { t0: performance.now(), from: [th0, cam.phi, cam.dist || (T ? fitDist() : 0), cam.tx, cam.ty, cam.tz], to: [th0 + dth, v[1], T ? fitDist() : 0, keepTarget ? cam.tx : 0, keepTarget ? cam.ty : 0, keepTarget ? cam.tz : 0], fit: true };
		if (!T) { cam = { theta: v[0], phi: v[1], dist: 0, tx: 0, ty: 0, tz: 0 }; tween = null; }
		requestRender(); saveSoon();
	}
	function homeView() { if (T && renderer) goView('home'); else cam = { theta: 30, phi: 24, dist: 0, tx: 0, ty: 0, tz: 0 }; }

	/* ----- render loop (on demand; continuous only while spinning / tweening) ----- */
	var needRender = false, lastFrame = 0;
	function requestRender() { if (!T || needRender) return; needRender = true; requestAnimationFrame(frame); }
	function frame(now) {
		needRender = false;
		var dt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : 0; lastFrame = now;
		if (tween) {
			var k = Math.min(1, (now - tween.t0) / 380), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2, f = tween.from, t = tween.to;
			cam.theta = f[0] + (t[0] - f[0]) * e; cam.phi = f[1] + (t[1] - f[1]) * e; cam.dist = f[2] + (t[2] - f[2]) * e;
			cam.tx = f[3] + (t[3] - f[3]) * e; cam.ty = f[4] + (t[4] - f[4]) * e; cam.tz = f[5] + (t[5] - f[5]) * e;
			if (k >= 1) { if (tween.fit) cam.dist = 0; tween = null; cam.theta = ((cam.theta % 360) + 360) % 360; }
		}
		if (opts.spin && !dragging) cam.theta = (cam.theta + dt * 18) % 360;
		draw();
		if (tween || opts.spin) requestRender(); else lastFrame = 0;
	}
	function draw() { updateCamera(); renderer.render(scene, camera); placeLabels(); }

	function resize(force) {
		var r = stage.getBoundingClientRect(), nw = Math.max(50, Math.round(r.width)), nh = Math.max(50, Math.round(r.height));
		if (!renderer || (!force && nw === W && nh === H)) return;
		W = nw; H = nh;
		renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.setSize(W, H, false);
		camera.aspect = W / H; camera.updateProjectionMatrix(); requestRender();
	}

	/* ----- interaction: orbit / pan / zoom / pinch, hover readout ----- */
	var pointers = {}, drag = null, pinch = null, dragging = false;
	function localPos(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
	function zoomBy(f) { if (!T) return; var d = (cam.dist || fitDist()) * f, R = radius(); cam.dist = Math.max(R * 0.15, Math.min(R * 30, d)); tween = null; requestRender(); saveSoon(); }
	function panBy(dx, dy) {
		var d = cam.dist || fitDist(), per = 2 * d * Math.tan(camera.fov * Math.PI / 360) / H;
		var right = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
		cam.tx += (-dx * right.x + dy * up.x) * per; cam.ty += (-dx * right.y + dy * up.y) * per; cam.tz += (-dx * right.z + dy * up.z) * per;
	}
	function rotateBy(dx, dy) { cam.theta -= dx * 0.45; cam.phi = Math.max(-89.9, Math.min(89.9, cam.phi + dy * 0.45)); }
	canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
	canvas.addEventListener('pointerdown', function (e) {
		if (!T) return;
		try { canvas.setPointerCapture(e.pointerId); } catch (err) {} var p = localPos(e); pointers[e.pointerId] = p; canvas.focus({ preventScroll: true });
		tween = null; dragging = true; hideHover();
		var ids = Object.keys(pointers);
		if (ids.length === 1) drag = { x: p.x, y: p.y, pan: e.button === 2 || e.button === 1 || e.shiftKey || e.ctrlKey || e.metaKey };
		else if (ids.length === 2) { var a = pointers[ids[0]], b = pointers[ids[1]]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, dist: cam.dist || fitDist(), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; drag = null; }
	});
	canvas.addEventListener('pointermove', function (e) {
		if (!T) return;
		var p = localPos(e);
		if (pointers[e.pointerId]) {
			var old = pointers[e.pointerId]; pointers[e.pointerId] = p; var ids = Object.keys(pointers);
			if (ids.length === 2 && pinch) {
				var a = pointers[ids[0]], b = pointers[ids[1]], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, R = radius();
				cam.dist = Math.max(R * 0.15, Math.min(R * 30, pinch.dist * pinch.d / (Math.hypot(a.x - b.x, a.y - b.y) || 1)));
				panBy(mx - pinch.mx, my - pinch.my); pinch.mx = mx; pinch.my = my;
			} else if (drag) {
				if (drag.pan) panBy(p.x - old.x, p.y - old.y); else rotateBy(p.x - old.x, p.y - old.y);
			}
			requestRender(); return;
		}
		hoverAt(p);
	});
	function endPointer(e) {
		delete pointers[e.pointerId]; var ids = Object.keys(pointers); pinch = null;
		if (ids.length === 1) drag = { x: pointers[ids[0]].x, y: pointers[ids[0]].y, pan: false }; else { drag = null; dragging = false; saveSoon(); }
	}
	canvas.addEventListener('pointerup', endPointer); canvas.addEventListener('pointercancel', endPointer);
	canvas.addEventListener('pointerleave', function () { hideHover(); });
	canvas.addEventListener('wheel', function (e) { if (!T) return; e.preventDefault(); zoomBy(Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0012))); }, { passive: false });
	canvas.addEventListener('keydown', function (e) {
		if (!T) return;
		var k = e.key;
		if (k === 'ArrowLeft') rotateBy(-12, 0); else if (k === 'ArrowRight') rotateBy(12, 0); else if (k === 'ArrowUp') rotateBy(0, -12); else if (k === 'ArrowDown') rotateBy(0, 12);
		else if (k === '+' || k === '=') { zoomBy(0.85); return; } else if (k === '-' || k === '_') { zoomBy(1 / 0.85); return; }
		else if (k === '0') { homeView(); return; } else return;
		e.preventDefault(); tween = null; requestRender(); saveSoon();
	});
	var hoverPending = null;
	function hideHover() { $('g3-readout').textContent = ''; if (hoverDot && hoverDot.visible) { hoverDot.visible = false; requestRender(); } }
	function hoverAt(p) {
		if (hoverPending) { hoverPending = p; return; }
		hoverPending = p;
		requestAnimationFrame(function () {
			var q = hoverPending; hoverPending = null; if (!q || dragging) return;
			var meshes = []; rows.forEach(function (r) { if (r.show && r.obj) r.obj.children.forEach(function (c) { if (c.userData.pick) meshes.push(c); }); });
			if (!meshes.length) { hideHover(); return; }
			raycaster.setFromCamera(new T.Vector2(q.x / W * 2 - 1, -(q.y / H) * 2 + 1), camera);
			var hits = raycaster.intersectObjects(meshes, false), e = 1e-3 * S, hit = null;
			for (var i = 0; i < hits.length; i++) { var h = hits[i].point; if (Math.abs(h.x) <= L.hx + e && Math.abs(h.y) <= L.hy + e && Math.abs(h.z) <= L.hz + e) { hit = hits[i]; break; } }
			if (!hit) { hideHover(); return; }
			var r = rowById(hit.object.userData.row), X = hit.point.x / L.kx + L.cx, Y = hit.point.y / L.ky + L.cy, Z = hit.point.z / L.kz + L.cz;
			hoverDot.position.copy(hit.point); hoverDot.material.color.set(isDark() ? 0xffffff : 0x111111); hoverDot.visible = true;
			$('g3-readout').textContent = '(' + fmt4(X) + ', ' + fmt4(Y) + ', ' + fmt4(Z) + ')' + (r ? '   row ' + (rows.indexOf(r) + 1) : '');
			requestRender();
		});
	}

	/* ---------- toolbar ---------- */
	$('g3-home').addEventListener('click', function () { homeView(); });
	Array.prototype.forEach.call(document.querySelectorAll('.g3-toolbar [data-view]'), function (b) { b.addEventListener('click', function () { goView(b.dataset.view); }); });
	function paintToggles() {
		$('g3-spin').setAttribute('aria-pressed', String(opts.spin));
		$('g3-grid').setAttribute('aria-pressed', String(opts.grid));
		$('g3-box').textContent = opts.box ? 'Box' : 'Axes';
		$('g3-box').title = opts.box ? 'Showing a box: click for axes through the origin' : 'Showing axes: click for a box';
	}
	$('g3-spin').addEventListener('click', function () { opts.spin = !opts.spin; paintToggles(); requestRender(); });
	$('g3-box').addEventListener('click', function () { opts.box = !opts.box; paintToggles(); buildHelpers(); saveSoon(); });
	$('g3-grid').addEventListener('click', function () { opts.grid = !opts.grid; paintToggles(); buildHelpers(); saveSoon(); });
	function setDeg() { M.deg = deg; $('g3-deg').textContent = deg ? 'Deg' : 'Rad'; $('g3-deg').setAttribute('aria-pressed', String(deg)); }
	$('g3-deg').addEventListener('click', function () { deg = !deg; setDeg(); changed(); });
	$('g3-png').addEventListener('click', function () {
		if (!T) { toast('The 3D graph is not ready yet'); return; }
		draw();   // render and copy in the same task, so the WebGL buffer is still there
		var out = document.createElement('canvas'), pr = renderer.getPixelRatio(); out.width = canvas.width; out.height = canvas.height;
		var ctx = out.getContext('2d'); ctx.drawImage(canvas, 0, 0);
		ctx.scale(pr, pr); ctx.textBaseline = 'middle';
		labels.concat(pointLabels).forEach(function (l) {
			if (l.el.style.visibility === 'hidden' || l.sx == null) return;
			var cs = getComputedStyle(l.el); ctx.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily; ctx.fillStyle = cs.color;
			ctx.textAlign = l.left ? 'left' : 'center'; ctx.fillText(l.el.textContent, l.sx + (l.left ? l.dx : 0), l.sy + (l.left ? l.dy : 0));
		});
		out.toBlob(function (b) { if (!b) return; var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'mes-graph-3d.png'; document.body.appendChild(a); a.click(); document.body.removeChild(a); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000); });
	});
	$('g3-link').addEventListener('click', function () { copy(location.origin + location.pathname + '?s=' + encodeURIComponent(encode(snapshot())), 'Link copied'); });
	/* Fill window: cover the whole browser window (not the Fullscreen API), Esc leaves */
	var layoutEl = document.querySelector('.g3-layout'), sideBefore = false;
	function setSide(hide, keep) {
		if (keep) { try { localStorage.setItem('mes-graph3d:noside', hide ? '1' : '0'); } catch (e) {} }
		layoutEl.classList.toggle('g3-noside', hide);
		setTimeout(function () { setTimeout(function () { resize(); }, 60); }, 40);
	}
	/* Hide sits on top of the list, Show at the same side of the bar over the graph */
	$('g3-sidebtn').addEventListener('click', function () { setSide(false, !document.body.classList.contains('g3-win')); $('g3-hide').focus({ preventScroll: true }); });
	$('g3-hide').addEventListener('click', function () { setSide(true, !document.body.classList.contains('g3-win')); $('g3-sidebtn').focus({ preventScroll: true }); });
	function setRight(on, keep) {
		if (keep) { try { localStorage.setItem('mes-graph3d:right', on ? '1' : '0'); } catch (e) {} }
		layoutEl.classList.toggle('g3-right', on); $('g3-swapt').textContent = on ? 'Move left' : 'Move right'; $('g3-hidea').textContent = on ? '\u203a' : '\u2039';
		setTimeout(function () { setTimeout(function () { resize(); }, 60); }, 40);
	}
	$('g3-swap').addEventListener('click', function () { setRight(!layoutEl.classList.contains('g3-right'), true); });
	try { if (localStorage.getItem('mes-graph3d:right') === '1') setRight(true); } catch (e) {}
	try { if (localStorage.getItem('mes-graph3d:noside') === '1') setSide(true); } catch (e) {}
	/* width grip: --g3-sw on the layout, in em of the layout's font size, saved as mes-graph3d:sw */
	(function () {
		var grip = $('g3-grip'), KEY = 'mes-graph3d:sw';
		function em() { return parseFloat(getComputedStyle(layoutEl).fontSize) || 16; }
		function dir() { return layoutEl.classList.contains('g3-right') ? -1 : 1; }   // on the right the list grows to the left
		function maxEm() { return Math.max(16, Math.min(48, (layoutEl.clientWidth - 340) / em())); }
		function apply(v, save) {
			if (v == null) layoutEl.style.removeProperty('--g3-sw');
			else { v = Math.max(16, Math.min(maxEm(), v)); layoutEl.style.setProperty('--g3-sw', v.toFixed(2) + 'em'); }
			grip.setAttribute('aria-valuenow', String(Math.round(cur())));
			if (save) { try { if (v == null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, v.toFixed(2)); } catch (e) {} }
		}
		function cur() { var s = layoutEl.querySelector('.g3-side'); return s ? s.getBoundingClientRect().width / em() : 27; }
		grip.setAttribute('aria-valuemin', '16'); grip.setAttribute('aria-valuemax', '48');
		try { var sv = parseFloat(localStorage.getItem(KEY)); if (sv > 0) apply(sv); } catch (e) {}
		var drag = null;
		grip.addEventListener('pointerdown', function (e) {
			if (e.target !== grip || e.button > 0) return;
			e.preventDefault(); grip.setPointerCapture(e.pointerId);
			drag = { x: e.clientX, w: cur() }; grip.classList.add('is-drag'); document.body.classList.add('g3-dragw');
		});
		grip.addEventListener('pointermove', function (e) { if (drag) apply(drag.w + dir() * (e.clientX - drag.x) / em()); });
		function end() { if (!drag) return; drag = null; grip.classList.remove('is-drag'); document.body.classList.remove('g3-dragw'); apply(cur(), true); }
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
		function narrow() { layoutEl.classList.toggle('g3-one', layoutEl.clientWidth < 820 && !document.body.classList.contains('g3-win')); }
		narrow();
		if (window.ResizeObserver) new ResizeObserver(narrow).observe(layoutEl); else window.addEventListener('resize', narrow);
	})();
	function setWin(on) {
		document.body.classList.toggle('g3-win', on); $('g3-win').setAttribute('aria-pressed', String(on));
		if (on) { sideBefore = layoutEl.classList.contains('g3-noside'); setSide(true); } else setSide(sideBefore);
		$('g3-win').textContent = on ? 'Exit window' : 'Fill window'; if (on) window.scrollTo(0, 0);
		setTimeout(function () { setTimeout(function () { resize(); }, 60); }, 40);
	}
	$('g3-win').addEventListener('click', function () { setWin(!document.body.classList.contains('g3-win')); });
	document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && document.body.classList.contains('g3-win') && !document.fullscreenElement) setWin(false); });
	$('g3-full').addEventListener('click', function () { if (document.fullscreenElement) document.exitFullscreen(); else if (stage.requestFullscreen) stage.requestFullscreen(); });
	document.addEventListener('fullscreenchange', function () { setTimeout(function () { resize(); }, 50); });
	if (window.ResizeObserver) new ResizeObserver(function () { resize(); }).observe(stage); else window.addEventListener('resize', function () { resize(); });
	// the site's moon button toggles body.dark-mode: recolour the background, grid and labels
	var wasDark = isDark();
	new MutationObserver(function () { if (isDark() === wasDark) return; wasDark = isDark(); if (T) { buildHelpers(); rows.forEach(function (r) { restyle(r, true); }); rebuildAll(false); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

	/* ---------- change pipeline ---------- */
	function changed() { compileAll(); rows.forEach(updateMsg); renderParams(false); scheduleBuild(false); saveSoon(); }
	function domChanged() { layout(); if (T) { buildHelpers(); rows.forEach(function (r) { r.key = null; }); scheduleBuild(false); } }

	/* ---------- start-up ---------- */
	var q = new URLSearchParams(location.search), s = null;
	if (q.get('s')) s = decode(q.get('s'));
	else if (q.getAll('f').length) s = { r: q.getAll('f').map(function (t) { return [t.slice(0, 500)]; }) };
	else { try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; } }
	if (s && s.r && s.r.length) restore(s); else DEFAULT_ROWS.forEach(function (t) { addRow(t); });
	activeId = rows[0].id; setDeg(); paintToggles(); layout(); renderDom();
	renderRows(); compileAll(); rows.forEach(updateMsg); renderParams(true);
	// ?ex=spherical-harmonic opens a built-in example by (part of) its name
	if (q.get('ex')) { var exk = q.get('ex').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(), exm = EXAMPLES.filter(function (e) { return e[0].toLowerCase().replace(/[^a-z0-9]+/g, ' ').indexOf(exk) >= 0; })[0]; if (exm) loadExample(exm); }
	// three.js is only fetched once the page is interactive
	(window.requestIdleCallback || function (f) { return setTimeout(f, 1); })(boot, { timeout: 700 });
})();
