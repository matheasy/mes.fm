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
			if (/^[xyz]$/.test(R) && !/^[xyz]$/.test(L) && !/^[A-Za-z]\s*\(\s*[A-Za-z]\s*(,\s*[A-Za-z]\s*){0,2}\)$/.test(L)) { var turn = L; L = R; R = turn; }   // sqrt(9 - x^2) = z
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
	// with quads dropped where an edge crosses a jump (1/x, tan x). Where a surface ends inside a quad (the rim of sqrt(9 - x^2 - y^2), a
	// { } restriction) the end is looked for along the quad's edges, so the quad is cut there and the rim is smooth, not steps of the grid:
	// hr / vr = the extra vertex on the edge i -> i+1 / j -> j+1 (or -1), rim = pairs of vertices along the end of the surface.
	function gridMesh(at, nu, nv, dom, cond) {
		var gap = gapFn(dom), N = (nu + 1) * (nv + 1), pos = new Float64Array(N * 3), ok = new Uint8Array(N), i, j, k;
		var span = Math.max(dom.x[1] - dom.x[0], dom.y[1] - dom.y[0], dom.z[1] - dom.z[0]) * 1e4;
		function good(p, s, t) { return finite3(p) && Math.abs(p[0]) < span && Math.abs(p[1]) < span && Math.abs(p[2]) < span && (!cond || cond(p, s, t)); }
		function sample(s, t) {
			var p = at(s, t);
			if (!good(p, s, t)) { p = at(s + 1e-7, t + 1e-7); if (!good(p, s + 1e-7, t + 1e-7)) return null; }   // removable holes like sin(r)/r at r = 0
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
		// where the surface ends between a sample that is there and its neighbour that is not
		var extra = [], hr = new Int32Array(N).fill(-1), vr = new Int32Array(N).fill(-1), rim = [];
		function near(p) { for (var k = 0, ax; k < 3; k++) { ax = dom['xyz'[k]]; var w = ax[1] - ax[0]; if (p[k] < ax[0] - w || p[k] > ax[1] + w) return false; } return true; }
		function end(q, s0, t0, s1, t1) {
			var from = P(q), best = from, lo = 0, hi = 1, tight = near(from), k;   // an asymptote is followed to a little outside the box, no further
			var on = function (k) { return at(s0 + (s1 - s0) * k, t0 + (t1 - t0) * k); };
			for (k = 0; k < 44; k++) { var m = (lo + hi) / 2, p = on(m); if (good(p, s0 + (s1 - s0) * m, t0 + (t1 - t0) * m) && (!tight || near(p))) { lo = m; best = p; } else hi = m; }
			if (gap(from, best) > THR && jumps(on, 0, lo, from, best, gap, THR)) return -1;
			extra.push(best[0], best[1], best[2]); return N + extra.length / 3 - 1;
		}
		for (j = 0; j <= nv; j++) for (i = 0; i <= nu; i++) {
			var e0 = j * (nu + 1) + i, e1 = e0 + 1, e2 = e0 + nu + 1;
			if (i < nu && ok[e0] !== ok[e1]) hr[e0] = ok[e0] ? end(e0, i / nu, j / nv, (i + 1) / nu, j / nv) : end(e1, (i + 1) / nu, j / nv, i / nu, j / nv);
			if (j < nv && ok[e0] !== ok[e2]) vr[e0] = ok[e0] ? end(e0, i / nu, j / nv, i / nu, (j + 1) / nv) : end(e2, i / nu, (j + 1) / nv, i / nu, j / nv);
		}
		var idx = [];
		for (j = 0; j < nv; j++) for (i = 0; i < nu; i++) {
			var a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1, there = ok[a] + ok[b] + ok[c] + ok[d];
			if (!there || hb[a] || hb[c] || vb[a] || vb[b]) continue;
			if (there === 4) { idx.push(a, b, d, a, d, c); continue; }
			// round the quad: its corners that are there and the ends found on its edges
			var ring = [a, b, d, c], cut = [hr[a], vr[b], hr[c], vr[a]], poly = [], whole = true;
			for (k = 0; k < 4; k++) { if (ok[ring[k]]) poly.push(ring[k]); if (ok[ring[k]] !== ok[ring[(k + 1) % 4]]) { if (cut[k] < 0) whole = false; else poly.push(cut[k]); } }
			if (!whole) continue;
			var parts = [poly];
			if (poly.length === 6 && !sample((i + 0.5) / nu, (j + 0.5) / nv)) {   // two opposite corners, nothing between them
				var h = ok[poly[0]] ? 0 : 5; parts = [0, 3].map(function (o) { return [poly[(h + o + 5) % 6], poly[(h + o) % 6], poly[(h + o + 1) % 6]]; });
			}
			parts.forEach(function (g) {
				var f0 = 0; while (g[f0] >= N) f0++;   // fan from a corner that is there
				for (var u = 1; u < g.length - 1; u++) idx.push(g[f0], g[(f0 + u) % g.length], g[(f0 + u + 1) % g.length]);
				for (u = 0; u < g.length; u++) { var w = g[(u + 1) % g.length]; if (g[u] >= N && w >= N) rim.push(g[u], w); }
			});
		}
		var all = new Float64Array(N * 3 + extra.length), okAll = new Uint8Array(N + extra.length / 3).fill(1); all.set(pos); all.set(extra, N * 3); okAll.set(ok);
		return { pos: all, ok: okAll, idx: idx, nu: nu, nv: nv, hb: hb, vb: vb, hr: hr, vr: vr, rim: rim };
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
		// a restriction on a parametric surface can use x, y, z, u and v
		return gridMesh(at, n, n, dom, cond ? function (p, s, t) { return cond(p[0], p[1], p[2], u0 + (u1 - u0) * s, v0 + (v1 - v0) * t, 0); } : null);
	}
	/** samples each way for a grid with N lines: near n and a multiple of N, so the lines are evenly spaced */
	function evenly(n, N) { return N * Math.max(1, Math.round(n / N)); }
	/** round heights between lo and hi for about n level curves (the ends themselves are left out: a peak is a point, not a curve) */
	function levelsOf(lo, hi, n) {
		var w = hi - lo, best = null; if (!(w > 1e-9 * Math.max(1, Math.abs(lo), Math.abs(hi)))) return [];
		var p = Math.pow(10, Math.floor(Math.log10(w / n)) - 1);
		[1, 2, 2.5, 5].forEach(function (m) { [1, 10, 100].forEach(function (q) {
			var st = m * q * p, L = []; if (w / st > 200) return; for (var i = Math.ceil((lo + w * 1e-4) / st); i * st < hi - w * 1e-4; i++) L.push(i ? +(i * st).toPrecision(12) : 0);
			if (!best || Math.abs(L.length - n) < Math.abs(best.length - n)) best = L;
		}); });
		return best;
	}
	/** where a triangle mesh is at the height w: [x, y, x, y, ...], two points a piece */
	function cutAt(pos, idx, w) {
		var out = [];
		for (var t = 0; t < idx.length; t += 3) {
			var A = idx[t] * 3, B = idx[t + 1] * 3, C = idx[t + 2] * 3, a = pos[A + 2] < w, b = pos[B + 2] < w, c = pos[C + 2] < w; if (a === b && b === c) continue;
			var e = [[A, B], [B, C], [C, A]], s = [];
			for (var q = 0; q < 3; q++) { var P = e[q][0], Q = e[q][1], u = pos[P + 2], v = pos[Q + 2]; if ((u < w) === (v < w)) continue; var f = (w - u) / (v - u); s.push(pos[P] + (pos[Q] - pos[P]) * f, pos[P + 1] + (pos[Q + 1] - pos[P + 1]) * f); }
			if (s.length === 4 && s.every(isFinite)) out.push(s[0], s[1], s[2], s[3]);
		}
		return out;
	}
	/** grid lines of any triangle mesh: where it meets the planes that part the region into N slices along x, y and z. Returns [x, y, z, x, y, z, ...], two points a piece */
	function sliceLines(pos, idx, lo, hi, N) {
		var out = [], p = [0, 0, 0];
		for (var a = 0; a < 3; a++) {
			var st = (hi[a] - lo[a]) / N;
			for (var t = 0; t < idx.length; t += 3) {
				var A = idx[t] * 3, B = idx[t + 1] * 3, C = idx[t + 2] * 3, va = pos[A + a], vb = pos[B + a], vc = pos[C + a];
				var k0 = Math.max(0, Math.ceil((Math.min(va, vb, vc) - lo[a]) / st)), k1 = Math.min(N, Math.floor((Math.max(va, vb, vc) - lo[a]) / st));
				for (var k = k0; k <= k1; k++) {
					var w = lo[a] + k * st, n = 0, e = [[A, B], [B, C], [C, A]], seg = [];
					for (var q = 0; q < 3; q++) {
						var P = e[q][0], Q = e[q][1], u = pos[P + a], v = pos[Q + a]; if ((u < w) === (v < w)) continue;
						var s = (w - u) / (v - u); for (var c = 0; c < 3; c++) p[c] = pos[P + c] + (pos[Q + c] - pos[P + c]) * s; seg.push(p[0], p[1], p[2]); n++;
					}
					if (n === 2) out.push.apply(out, seg);
				}
			}
		}
		return out;
	}
	// cuts a triangle mesh where test(x, y, z) stops being true, so the end is a smooth line
	function clipMesh(m, test) {
		var pos = m.pos, idx = [], n = pos.length / 3, ok = new Uint8Array(n), seen = {}, q;
		for (q = 0; q < n; q++) ok[q] = test(pos[q * 3], pos[q * 3 + 1], pos[q * 3 + 2]) ? 1 : 0;
		function cut(a, b) {   // a is there, b is not
			var key = a + ',' + b; if (seen[key] != null) return seen[key];
			var lo = 0, hi = 1, p = function (k, c) { return pos[a * 3 + c] + (pos[b * 3 + c] - pos[a * 3 + c]) * k; };
			for (var k = 0; k < 30; k++) { var mid = (lo + hi) / 2; if (test(p(mid, 0), p(mid, 1), p(mid, 2))) lo = mid; else hi = mid; }
			pos.push(p(lo, 0), p(lo, 1), p(lo, 2)); return (seen[key] = pos.length / 3 - 1);
		}
		for (q = 0; q < m.idx.length; q += 3) {
			var t = [m.idx[q], m.idx[q + 1], m.idx[q + 2]], g = [];
			t.forEach(function (a, k) { var b = t[(k + 1) % 3]; if (ok[a]) g.push(a); if (ok[a] !== ok[b]) g.push(ok[a] ? cut(a, b) : cut(b, a)); });
			if (g.length > 2) idx.push(g[0], g[1], g[2]); if (g.length > 3) idx.push(g[0], g[2], g[3]);
		}
		return { pos: pos, idx: idx };
	}
	// parametric curve -> list of continuous pieces (arrays of [x,y,z])
	function curvePieces(d, dom, n) {
		var t0 = d.t.lo, t1 = d.t.hi, gap = gapFn(dom), out = [], cur = [], prev = null, ps = 0;
		if (!(t1 > t0)) return out;
		var pb = null, edge = function (a, b) { for (var k = 0; k < 40; k++) { var m = (a + b) / 2; if (fine(at(m), t0 + (t1 - t0) * m)) a = m; else b = m; } return at(a); };   // the last place that is there between a (there) and b (not)
		var at = function (s) { var t = t0 + (t1 - t0) * s; return [d.fx(0, 0, 0, 0, 0, t), d.fy(0, 0, 0, 0, 0, t), d.fz(0, 0, 0, 0, 0, t)]; };
		var span = Math.max(dom.x[1] - dom.x[0], dom.y[1] - dom.y[0], dom.z[1] - dom.z[0]) * 1e4;
		function fine(p, t) { return finite3(p) && Math.abs(p[0]) < span && Math.abs(p[1]) < span && Math.abs(p[2]) < span && (!d.cond || d.cond(p[0], p[1], p[2], 0, 0, t)); }
		for (var i = 0; i <= n; i++) {
			var s = i / n, p = at(s), t = t0 + (t1 - t0) * s;
			var good = fine(p, t);
			if (!good) { if (prev) cur.push(edge(ps, s)); if (cur.length > 1) out.push(cur); cur = []; prev = null; pb = s; continue; }
			if (!prev && pb != null) cur.push(edge(s, pb));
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
		var out = { pos: pos, idx: idx };
		return cond ? clipMesh(out, function (x, y, z) { return cond(x, y, z, 0, 0, 0); }) : out;
	}

	/* ---------- short links: ?g=z=x!u2+y!u2&b=...&v=... , the same way of writing as /2d (rows joined by ~, spaces as _, awkward characters as
	   ! codes; chat programs and Vercel's redirect leave these alone). Row options after a ":": c<palette number or rrggbb>, h (hidden),
	   z (coloured by height), g<0|1> (grid lines), o<opacity %>. p = sliders (value, from, to, step), b = the box, v = the camera
	   (turn, tilt, distance as a share of "all in view", target), o = a (axes instead of the box) n (no grid). A link comes from anyone: all is checked. */
	var PALETTE = ['#c74440', '#2d70b3', '#388c46', '#6042a6', '#fa7e19', '#1b1b1b', '#e0409a', '#00968a'];
	var CODES = { '≥': 'g', '≤': 'l', '>': 'G', '<': 'L', 'π': 'p', 'θ': 't', '|': 'a', '⌊': 'f', '⌋': 'F', '⌈': 'c', '⌉': 'C', '^': 'u', '{': 'o', '}': 'k', '√': 'r', '!': 'i', '~': 'n', ':': 'd', '_': 's', '&': 'A', '#': 'H', '"': 'q', "'": 'Q' }, BACK = {};
	Object.keys(CODES).forEach(function (k) { BACK[CODES[k]] = k; }); BACK.j = ';';   // only in labels: a plain ; parts the options of a row
	function enc(t) { return String(t).replace(/>=/g, '≥').replace(/<=/g, '≤').replace(/\s+/g, ' ').replace(/[\s\S]/gu, function (c) { return c === ' ' ? '_' : CODES[c] ? '!' + CODES[c] : /[A-Za-z0-9.,;=()*+\-\/$@]/.test(c) ? c : encodeURIComponent(c); }); }
	function dec(t) { return t.replace(/ /g, '+').replace(/_/g, ' ').replace(/!([A-Za-z])/g, function (m, c) { return BACK[c] || ''; }); }
	function nn(v, d) { return String(+(+v).toPrecision(d || 6)).replace(/^(-?)0\./, '$1.').replace('e+', 'e'); }
	/* how the whole graph looks: [normal, least, most] or [text] */
	var STYLE = { tr: [35, 0, 90], gl: [50, 0, 100], gn: [20, 4, 60], lv: [0, 0, 1], lc: [8, 2, 20], lf: [100, 0, 100], cw: [1, 0.5, 4], ls: [15, 8, 48], ax: [2, 1, 6], ac: [0, 0, 1], ar: [1, 0, 1], al: [1, 0, 1], nm: [1, 0, 1], nu: [1, 0, 1], an: [1, 0, 1], fs: [11, 8, 30], b: [0, 0, 1], fl: [0, 0, 1], pa: [0, 0, 2], mk: [1, 0, 1], ms: [26, 10, 120], mx: [100, 0, 100], my: [0, 0, 100], mc: [''], mt: [''], xn: [''], yn: [''], zn: [''], ti: [''] };
	function styleOf(o) {   // links come from strangers: only sane values
		var r = {};
		Object.keys(STYLE).forEach(function (k) { var d = STYLE[k], v = o && o[k]; if (d.length === 1) r[k] = typeof v === 'string' ? v.slice(0, 120) : ''; else { v = v == null || v === '' ? NaN : +v; r[k] = isFinite(v) ? Math.min(d[2], Math.max(d[1], v)) : d[0]; } });
		return r;
	}
	/** the axes are called what the first drawn equation calls them: P(L, K) = ... gives [L, K, P]; null = the usual x, y, z.
	 *  Reads the text, so the names stay while the rest is still being typed. rows: {text, desc, err, show} */
	function axisNames(rows) {
		for (var i = 0; i < rows.length; i++) {
			var r = rows[i], m = r.show === false ? null : /^\s*([A-Za-z])\s*\(\s*([A-Za-z])\s*,\s*([A-Za-z])\s*\)\s*=/.exec(r.text); if (r.show === false) continue;
			if (m && !VARS[m[1]] && m[1] !== 'e') {
				if (m[2] === m[3] || m[1] === m[2] || m[1] === m[3] || m[2] === 'x' && m[3] === 'y' && /[fgh]/.test(m[1])) return null;   // z = f(x, y) is the usual way
				return [m[2], m[3], m[1]];
			}
			if (!r.err && r.desc && /^(surface|psurface|implicit|curve|point)$/.test(r.desc.kind)) return null;
		}
		return null;
	}
	function encodeLink(s) {
		var q = 'g=' + s.rows.map(function (r, i) {
			var o = [], pc = PALETTE.indexOf(r.color);
			if (r.color && r.color !== PALETTE[i % PALETTE.length]) o.push('c' + (pc >= 0 ? pc : r.color.slice(1)));
			if (r.show === false) o.push('h'); if (r.style === 'h') o.push('z'); if (r.wire === 0 || r.wire === 1) o.push('g' + r.wire); if (r.op != null) o.push('o' + Math.round(r.op * 100));
			if (r.lab === 0) o.push('l0'); else if (r.lab === 1) o.push('l' + (r.lx != null && r.ly != null ? nn(r.lx, 4) + ',' + nn(r.ly, 4) : '')); if (r.lz) o.push('s' + nn(r.lz, 4)); if (r.lt) o.push('t' + enc(r.lt).replace(/;/g, '!j'));
			return enc(r.text) + (o.length ? ':' + o.join(';') : '');
		}).join('~');
		if (s.p && s.p.length) q += '&p=' + s.p.map(function (a) { return enc(a[0]) + nn(a[1]) + (a[2] === -10 && a[3] === 10 && !a[4] ? '' : ',' + nn(a[2]) + ',' + nn(a[3]) + (a[4] ? ',' + nn(a[4]) : '')); }).join('~');
		if (s.deg) q += '&d=1';
		if (s.b) q += '&b=' + s.b.map(function (v) { return nn(v, 8); }).join(',');
		if (s.o) q += '&o=' + s.o;
		var st = Object.keys(STYLE).filter(function (k) { return s.st && s.st[k] !== STYLE[k][0]; }).map(function (k) { return k + (STYLE[k].length === 1 ? enc(s.st[k]) : nn(s.st[k])); }); if (st.length) q += '&y=' + st.join('~');
		if (s.v) q += '&v=' + s.v.map(function (v) { return nn(v, 4); }).join(',');
		return /[A-Za-z0-9]$/.test(q) ? q : q + '&e=1';   // chat programs drop a ")" at the end of an address
	}
	// takes the raw search part of the address ("+" stays a plus sign), null when it is not one of ours
	function decodeLink(search) {
		var q = {}; String(search).replace(/^\?/, '').split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) { var v = kv.slice(i + 1); try { v = decodeURIComponent(v); } catch (e) { /* a lone % */ } q[kv.slice(0, i)] = v; } });
		if (q.g == null) return null;
		var out = { rows: [], p: [], deg: q.d === '1', b: null, v: null, o: String(q.o || ''), st: null }, nums = function (t) { return t.split(',').map(function (x) { return x === '' ? NaN : +x; }); };
		q.g.split('~').slice(0, 60).forEach(function (t, i) {
			var k = t.indexOf(':'), r = { text: dec(k < 0 ? t : t.slice(0, k)).slice(0, 600), color: PALETTE[i % PALETTE.length], show: true, style: 's', wire: -1, op: null, lab: -1, lt: '', lx: null, ly: null, lz: 0 };
			(k < 0 ? '' : t.slice(k + 1)).split(';').forEach(function (o) {
				if (/^c\d$/.test(o)) r.color = PALETTE[+o[1]] || r.color; else if (/^c[0-9a-f]{6}$/i.test(o)) r.color = '#' + o.slice(1).toLowerCase(); else if (o === 'h') r.show = false; else if (o === 'z') r.style = 'h';
				else if (/^g[01]$/.test(o)) r.wire = +o[1]; else if (/^o\d+$/.test(o)) r.op = Math.min(100, Math.max(10, +o.slice(1))) / 100;
				else if (o === 'l0') r.lab = 0; else if (/^s\d+(\.\d+)?$/.test(o)) r.lz = Math.min(96, Math.max(8, +o.slice(1))); else if (/^l(-?[\d.]+,-?[\d.]+)?$/.test(o)) { r.lab = 1; var a = nums(o.slice(1)); if (a.length === 2 && isFinite(a[0]) && isFinite(a[1])) { r.lx = a[0]; r.ly = a[1]; } } else if (o[0] === 't') r.lt = dec(o.slice(1)).slice(0, 120);
			});
			out.rows.push(r);
		});
		if (q.p) q.p.split('~').forEach(function (t) { var m = /^([A-Za-z])(.+)$/.exec(t); if (!m) return; var a = nums(m[2]), own = isFinite(a[1]) && a[1] < a[2]; if (isFinite(a[0])) out.p.push([m[1], a[0], own ? a[1] : -10, own ? a[2] : 10, own && a[3] > 0 ? a[3] : 0]); });
		if (q.y) { var st = {}; q.y.split('~').forEach(function (t) { var k = /^b[\d.]/.test(t) ? 'b' : t.slice(0, 2); if (STYLE[k]) st[k] = STYLE[k].length === 1 ? dec(t.slice(2)) : t.slice(k.length); }); out.st = styleOf(st); }
		if (q.b) { var b = nums(q.b); if (b.length === 6 && b.every(isFinite) && b[0] < b[1] && b[2] < b[3] && b[4] < b[5]) out.b = b; }
		if (q.v) { var v = nums(q.v); if ((v.length === 3 || v.length === 6) && v.every(isFinite) && v[2] > 0) out.v = [v[0], Math.max(-89.9, Math.min(89.9, v[1])), Math.max(0.02, Math.min(40, v[2])), v[3] || 0, v[4] || 0, v[5] || 0]; }
		return out;
	}

	/** z and the two slopes of a surface z = f(x, y) at a point (central differences); null when it has no value there */
	function probe(d, x, y) {
		if (!d || d.kind !== 'surface' || d.axis !== 'z') return null;
		var at = function (a, b) { var v; try { v = d.f(a, b, 0, 0, 0, 0); } catch (e) { return NaN; } return d.cond && !d.cond(a, b, v) ? NaN : v; };
		var z = at(x, y), h = 1e-4 * Math.max(1, Math.abs(x), Math.abs(y)); if (!isFinite(z)) return null;
		var k = function (a, b) { var s = (a - b) / (2 * h), r = Math.round(s * 1e5) / 1e5; return Math.abs(r - s) < 2e-6 ? r : s; };
		return { z: z, dx: k(at(x + h, y), at(x - h, y)), dy: k(at(x, y + h), at(x, y - h)) };
	}
	/* ----- the graphed region (the box) ----- */
	/** v with n significant digits, without the noise of a sum of decimals */
	function sig(v, n) { return v === 0 || !isFinite(v) ? 0 : +v.toPrecision(n || 4); }
	/** the region k times as wide around its own middle; the ratio of its sides stays. Null when it would be too small or too big to draw */
	function scaleDom(d, k) {
		var o = {}, ok = true;
		['x', 'y', 'z'].forEach(function (a) {
			var c = (d[a][0] + d[a][1]) / 2, h = (d[a][1] - d[a][0]) / 2 * k; if (!(h > 5e-5 && h < 5e6)) ok = false;
			if (Math.abs(c) < h * 1e-6) c = 0; var q = Math.pow(10, Math.floor(Math.log10(h)) - 2), R = function (v) { return +(Math.round(v / q) * q).toPrecision(12); };
			o[a] = [R(c - h), R(c + h)]; if (!(o[a][0] < o[a][1])) ok = false;
		});
		return ok ? o : null;
	}
	/** half of the widest side: what the Size slider shows */
	function halfOf(d) { return Math.max(d.x[1] - d.x[0], d.y[1] - d.y[0], d.z[1] - d.z[0]) / 2; }
	/** the ends of an axis' slider: room to grow on both sides, round zero unless the region is far from it */
	function trackOf(lo, hi) {
		var c = (lo + hi) / 2, w = hi - lo, M; if (Math.abs(c) > w * 1.5) return [sig(c - 1.5 * w, 3), sig(c + 1.5 * w, 3)];
		M = Math.max(Math.abs(lo), Math.abs(hi)) * 1.6; var p = Math.pow(10, Math.floor(Math.log10(M))), m = M / p; M = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 3 ? 3 : m <= 5 ? 5 : m <= 8 ? 8 : 10) * p; return [-M, M];
	}
	/** bars of about the same size get one scale, so handles in line have the same number; a much smaller one keeps its own */
	function shareTracks(L) {
		var tops = L.filter(function (t) { return t[0] === -t[1]; }).map(function (t) { return t[1]; }).sort(function (a, b) { return b - a; }), heads = [];
		tops.forEach(function (m) { if (!heads.some(function (h) { return h / m <= 3.4; })) heads.push(m); });
		return L.map(function (t) { if (t[0] !== -t[1]) return t; var h = heads.filter(function (q) { return q >= t[1] && q / t[1] <= 3.4; })[0]; return [-h, h]; });
	}
	/** the number of the list closest to v, when it is nearer than near; otherwise null */
	function snapTo(v, list, near) { var b = null; list.forEach(function (q) { var e = Math.abs(q - v); if (e <= near && (b === null || e < Math.abs(b - v))) b = q; }); return b; }
	/** z from ... to that shows the surfaces z = f(x, y) over the x and y of the region, or null. A few spikes (1/x) don't count. */
	function fitZ(ds, d) {
		var zs = [], N = 48;
		ds.forEach(function (q) {
			if (!q || q.kind !== 'surface' || q.axis !== 'z') return;
			for (var i = 0; i <= N; i++) for (var j = 0; j <= N; j++) { var x = d.x[0] + (d.x[1] - d.x[0]) * i / N, y = d.y[0] + (d.y[1] - d.y[0]) * j / N, v; try { v = q.f(x, y, 0, 0, 0, 0); } catch (e) { v = NaN; } if (isFinite(v) && !(q.cond && !q.cond(x, y, v))) zs.push(v); }
		});
		if (!zs.length) return null; zs.sort(function (a, b) { return a - b; });
		var at = function (t) { return zs[Math.round((zs.length - 1) * t)]; }, lo = zs[0], hi = zs[zs.length - 1], a = at(0.04), b = at(0.96);
		if (hi - lo > 8 * Math.max(b - a, 1e-9) && b > a) { lo = a - (b - a) * 0.1; hi = b + (b - a) * 0.1; }
		if (hi - lo < 1e-9) { var u = Math.max(1, Math.abs(lo) / 2); lo -= u; hi += u; }
		if (lo > 0 && lo < (hi - lo) * 0.5) lo = 0; if (hi < 0 && -hi < (hi - lo) * 0.5) hi = 0;   // the floor z = 0 stays in view when it is near
		var st = niceStep((hi - lo) / 8); return [+(Math.floor(lo / st + 1e-9) * st).toPrecision(12), +(Math.ceil(hi / st - 1e-9) * st).toPrecision(12)];
	}
	return { sig: sig, scaleDom: scaleDom, halfOf: halfOf, trackOf: trackOf, shareTracks: shareTracks, snapTo: snapTo, fitZ: fitZ, STYLE: STYLE, evenly: evenly, sliceLines: sliceLines, levelsOf: levelsOf, cutAt: cutAt, styleOf: styleOf, axisNames: axisNames, PALETTE: PALETTE, encodeLink: encodeLink, decodeLink: decodeLink, clipMesh: clipMesh, probe: probe, makeM: makeM, analyze: analyze, compile: compile, tokenize: tokenize, fmtn: fmtn, niceStep: niceStep, ticks: ticks,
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
	var PALETTE = G3.PALETTE, layoutEl = document.querySelector('.g3-layout');
	layoutEl.appendChild($('g3-toast'));   // inside what fills the window, or nobody sees it
	var DEF_DOM = { x: [-5, 5], y: [-5, 5], z: [-5, 5] };
	// [name, rows (text or [text, style]), optional box [x0,x1,y0,y1,z0,z1]]
	var EXAMPLES = [
		['Paraboloid', [['z = (x^2 + y^2)/4 - 3', 'h']]],
		['Level curves lifted to a hill', ['z = 20 + 28 e^(-(x^2 + y^2)/5)'], [-4, 4, -4, 4, 0, 50], null, { lv: 1, lf: 0, lc: 6 }],
		['Saddle', ['z = (x^2 - y^2)/5']],
		['Ripple (sinc)', [['z = 4 sin(2sqrt(x^2 + y^2))/(2sqrt(x^2 + y^2))', 'h']]],
		['Wave with sliders', ['a = 1', 'b = 0', 'z = 2sin(a x + b) cos(a y)']],
		['Hemisphere', ['z = sqrt(9 - x^2 - y^2)']],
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

	var rows = [], nextId = 1, activeId = null, deg = false, dom = cloneDom(DEF_DOM), homeDom = null;
	var opts = { box: true, grid: true, spin: false }, St = G3.styleOf();   // St = the look (Format)
	var cam = { theta: 30, phi: 24, dist: 0, tx: 0, ty: 0, tz: 0 };   // degrees; dist 0 = fit
	var P = {}, pmeta = {}, F = {}, M = G3.makeM(), env = { P: P, F: F, M: M, userFns: {} };
	var toastTimer;
	function cloneDom(d) { return { x: d.x.slice(), y: d.y.slice(), z: d.z.slice() }; }
	function toast(msg) { var t = $('g3-toast'); t.textContent = msg; t.classList.add('tu-toast--show'); clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('tu-toast--show'); }, 2200); }
	var asDark = null;   // a picture may be light or dark whatever the page is
	function isDark() { return asDark != null ? asDark : St.pa ? St.pa === 2 : document.body.classList.contains('dark-mode'); }
	function fmt4(v) { return Math.abs(v) < 1e-9 ? '0' : parseFloat(v.toPrecision(4)).toString(); }

	/* ---------- state: rows, URL, localStorage ---------- */
	function pickColor() { var used = rows.map(function (r) { return r.color; }); for (var i = 0; i < PALETTE.length; i++) if (used.indexOf(PALETTE[i]) < 0) return PALETTE[i]; return PALETTE[rows.length % PALETTE.length]; }
	function addRow(text, color, show, style, wire, op, lab, lt, lx, ly, lz) {   // op null = as transparent as the slider says; lab -1 = only points have a label
		var r = { id: nextId++, text: text || '', color: color || pickColor(), show: show !== false, style: style === 'h' ? 'h' : 's', wire: wire === 0 || wire === 1 ? wire : -1, op: op != null && isFinite(op) && op > 0 ? Math.max(0.1, Math.min(1, op)) : null, lab: lab === 0 || lab === 1 ? lab : -1, lt: String(lt || '').slice(0, 120), lz: lz > 0 ? Math.min(96, Math.max(8, +lz)) : 0, lx: lx != null && isFinite(lx) ? +lx : null, ly: ly != null && isFinite(ly) ? +ly : null, desc: null, err: '', open: false };
		rows.push(r); return r;
	}
	function snapshot() {
		var pm = {}; Object.keys(pmeta).forEach(function (k) { pm[k] = pmeta[k].step ? [P[k], pmeta[k].min, pmeta[k].max, pmeta[k].step] : [P[k], pmeta[k].min, pmeta[k].max]; });
		return { r: rows.map(function (r) { return [r.text, r.color, r.show ? 1 : 0, r.style, r.wire, r.op, r.lab, r.lt, r.lx, r.ly, r.lz]; }), st: St, d: deg ? 1 : 0, p: pm,
			b: [dom.x[0], dom.x[1], dom.y[0], dom.y[1], dom.z[0], dom.z[1]], c: [cam.theta, cam.phi, cam.dist, cam.tx, cam.ty, cam.tz].map(function (v) { return +(+v).toFixed(4); }),
			o: [opts.box ? 1 : 0, opts.grid ? 1 : 0] };
	}
	function setDomArr(b) { if (b && b.length === 6 && b.every(isFinite) && b[0] < b[1] && b[2] < b[3] && b[4] < b[5]) { homeDom = null; dom = { x: [b[0], b[1]], y: [b[2], b[3]], z: [b[4], b[5]] }; return true; } return false; }
	function restore(s) {
		rows = []; (s.r || []).forEach(function (a) { if (typeof a === 'string') a = [a]; addRow(String(a[0] || '').slice(0, 500), /^#[0-9a-f]{6}$/i.test(a[1]) ? a[1] : null, a[2] !== 0, a[3], a[4], !s.st && a[5] === 1 ? null : a[5], a[6], a[7], a[8], a[9], a[10]); }); St = G3.styleOf(s.st);   // before the look was kept, 1 only meant nobody had touched it
		deg = !!s.d; M.deg = deg; Object.keys(P).forEach(function (k) { delete P[k]; }); pmeta = {};
		Object.keys(s.p || {}).forEach(function (k) { if (/^[A-Za-z]$/.test(k) && Array.isArray(s.p[k]) && s.p[k].every(isFinite)) { P[k] = s.p[k][0]; pmeta[k] = { min: s.p[k][1], max: s.p[k][2], step: s.p[k][3] > 0 ? s.p[k][3] : undefined, play: false }; } });
		setDomArr(s.b);
		if (s.c && s.c.length === 6 && s.c.every(isFinite)) cam = { theta: s.c[0], phi: s.c[1], dist: s.c[2], tx: s.c[3], ty: s.c[4], tz: s.c[5] };
		if (s.o) { opts.box = s.o[0] !== 0; opts.grid = s.o[1] !== 0; }
	}
	/* the short link: what is typed, the sliders, the box and the way it is looked at */
	function link() {
		var p = paramOrder.filter(function (n) { var m = pmeta[n]; return !m.row && P[n] !== 1 || m.min !== -10 || m.max !== 10 || m.step; }).map(function (n) { return [n, P[n], pmeta[n].min, pmeta[n].max, pmeta[n].step || 0]; });
		var b = ['x', 'y', 'z'].reduce(function (l, a) { return l.concat(dom[a]); }, []), t = tween ? tween.to : [cam.theta, cam.phi, cam.dist, cam.tx, cam.ty, cam.tz], th = ((t[0] % 360) + 360) % 360, far = t[2] && T ? t[2] / fitDist() : 1;
		var home = Math.abs(th - 30) < 0.05 && Math.abs(t[1] - 24) < 0.05 && Math.abs(far - 1) < 0.005 && !t[3] && !t[4] && !t[5], v = [+th.toFixed(1), +t[1].toFixed(1), far], list = rows.filter(function (q) { return q.text.trim(); });
		return 'https://mes.fm/3d?' + G3.encodeLink({ rows: list.length ? list : rows, p: p, deg: deg, b: b.join() === '-5,5,-5,5,-5,5' ? null : b, o: (opts.box ? '' : 'a') + (opts.grid ? '' : 'n'), st: St, v: home ? null : t[3] || t[4] || t[5] ? v.concat(t[3], t[4], t[5]) : v });
	}
	var farOf = 0;   // the camera's distance in a link counts in "all in view", which is known when the graph has its size
	function openLink(q) {
		rows = []; q.rows.forEach(function (a) { addRow(a.text, a.color, a.show, a.style, a.wire, a.op, a.lab, a.lt, a.lx, a.ly, a.lz); }); St = G3.styleOf(q.st); deg = q.deg; M.deg = deg;
		q.p.forEach(function (a) { P[a[0]] = a[1]; pmeta[a[0]] = { min: a[2], max: a[3], step: a[4] || undefined, play: false }; });
		if (q.b) setDomArr(q.b); opts.box = q.o.indexOf('a') < 0; opts.grid = q.o.indexOf('n') < 0;
		if (q.v) { cam = { theta: q.v[0], phi: q.v[1], dist: 0, tx: q.v[3], ty: q.v[4], tz: q.v[5] }; if (Math.abs(q.v[2] - 1) > 0.001) farOf = q.v[2]; }
	}
	function decode(t) { try { return JSON.parse(decodeURIComponent(escape(atob(t)))); } catch (e) { return null; } }
	/* saved as you go, and every pause is a step for Undo */
	var CAM = /"c":\[[^\]]*\]/, saveTimer, hist = [], histAt = -1;
	function saveNow() {
		clearTimeout(saveTimer); saveTimer = 0; var t = JSON.stringify(snapshot()); try { localStorage.setItem(KEY, t); } catch (e) {}
		if (histAt >= 0 && hist[histAt] === t) return; var key = t.replace(CAM, ''), was = histAt >= 0 ? hist[histAt].replace(CAM, '') : null;
		if (key === was) hist[histAt] = t; else { hist = hist.slice(Math.max(0, histAt - 80), histAt + 1); hist.push(t); histAt = hist.length - 1; } undoBtns();   // moving the view alone is no step
	}
	function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400); }
	function undoBtns() { $('g3-undo').disabled = histAt < 1; $('g3-redo').disabled = histAt >= hist.length - 1; }
	function undo(d) { if (saveTimer) saveNow(); if (histAt + d < 0 || histAt + d >= hist.length) return; histAt += d; var c = cam; show(JSON.parse(hist[histAt])); cam = c; undoBtns(); requestRender(); }
	/* put a whole graph on the page */
	function show(s) { restore(s); if (!rows.length) addRow(''); activeId = rows[0].id; tween = null; setDeg(); paintToggles(); renderDom(); renderRows(); compileAll(); axPaint(); rows.forEach(updateMsg); renderParams(true); fmtPaint(); layout(); if (T) { buildHelpers(); rebuildAll(false); } }
	$('g3-undo').onclick = function () { undo(-1); }; $('g3-redo').onclick = function () { undo(1); };
	layoutEl.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && !e.altKey && /^[zy]$/i.test(e.key) && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { e.preventDefault(); undo(e.key.toLowerCase() === 'y' || e.shiftKey ? 1 : -1); } });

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
	/* What the axes are called: your own name (Format), else the first equation's letters (St.an), else x, y, z */
	var autoN = null, axSig = '';
	function axName(i) { return St[['xn', 'yn', 'zn'][i]] || (St.an && autoN ? autoN[i] : 'xyz'[i]); }
	function axShort(i) { var n = axName(i); return n.length < 4 ? n : 'xyz'[i]; }   // where there is only room for a letter
	function axPaint() {
		autoN = G3.axisNames(rows); var sig = [0, 1, 2].map(axName).join('|') + '|' + (autoN || ''); if (sig === axSig) return; axSig = sig;
		var b = $('g3-names'), own = autoN && [0, 1, 2].some(function (i) { return !St[['xn', 'yn', 'zn'][i]] && autoN[i] !== 'xyz'[i]; });
		b.hidden = !own; b.setAttribute('aria-pressed', String(!!St.an)); b.textContent = 'Names: ' + (St.an && autoN ? autoN : ['x', 'y', 'z']).join(', '); b.title = St.an ? 'The axes are named after the equation. Click: x, y, z' : 'Click to name the axes after the equation: ' + (autoN || []).join(', ');
		['x', 'y', 'z'].forEach(function (a, i) {
			var n = axShort(i), row = $('g3-domain').querySelector('.g3-dual[data-ax=' + a + ']').parentNode; row.querySelector('b').textContent = n;
			Array.prototype.forEach.call(row.querySelectorAll('[data-i]'), function (el) { el.setAttribute('aria-label', n + (el.dataset.i === '0' ? ' from' : ' to')); });
			if (i < 2) { var p = $('g3-p' + a); p.parentNode.querySelector('b').textContent = n; p.setAttribute('aria-label', n + ' of the point'); $('g3-p' + a + 'n').setAttribute('aria-label', n + ' value'); } else $('g3-dom-fit').textContent = 'Fit ' + n + ' to the surface';
		});
		rows.forEach(updateMsg); fmtPaint(); if (T) { buildHelpers(); pinPaint(); }
	}
	function namesRow() { return autoN && rows.filter(function (r) { return r.show && G3.axisNames([r]); })[0]; }   // the equation the letters come from
	$('g3-names').addEventListener('click', function () { styled(withK('an', St.an ? 0 : 1)); });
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
			case 'surface': if (d.def && St.an && autoN && d.def === autoN[2] + '(' + autoN[0] + ', ' + autoN[1] + ')') return 'function ' + d.def + ', drawn as a surface';
				return (d.def ? 'function ' + d.def + ', drawn as ' : '') + 'surface ' + d.axis + ' = f(' + (d.axis === 'z' ? 'x, y' : d.axis === 'x' ? 'y, z' : 'x, z') + ')';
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
			el.innerHTML = '<input type="color" class="g3-color" aria-label="Colour" aria-haspopup="dialog" title="Colour" value="' + r.color + '">' +
				'<div class="g3-rowmain"><textarea class="g3-in" rows="1" wrap="soft" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" placeholder="z = x^2 - y^2  or: graph a sphere with radius 7" aria-label="Expression"></textarea><div class="g3-msg"></div></div>' +
				'<button type="button" class="g3-ibtn g3-eye" aria-label="Show or hide" aria-pressed="' + r.show + '" title="Show / hide">◉</button>' +
				'<button type="button" class="g3-ibtn g3-gear" aria-label="Settings of this equation" aria-expanded="' + r.open + '" title="Settings: colour, grid lines, transparency, label, axis names"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M10 2h4l.6 2.9 1.7.7L18.8 4l2.8 2.8-1.6 2.5.7 1.7L23 11.5v1l-2.3.6-.7 1.7 1.6 2.4-2.8 2.8-2.5-1.6-1.7.7L14 22h-4l-.6-2.9-1.7-.7L5.2 20l-2.8-2.8L4 14.7l-.7-1.7L1 12.5v-1l2.3-.6.7-1.7L2.4 6.8 5.2 4l2.5 1.6 1.7-.7zM12 8.3a3.7 3.7 0 1 0 0 7.4 3.7 3.7 0 0 0 0-7.4z"/></svg></button>' +
				'<button type="button" class="g3-ibtn g3-del" aria-label="Delete" title="Delete">✕</button>' +
				'<div class="g3-opts"' + (r.open ? '' : ' hidden') + '>' +
				'<label>Colour <select class="g3-style"><option value="s">Solid</option><option value="h">By height</option></select></label>' +
				'<label><input type="checkbox" class="g3-wire"> Grid lines</label>' +
				'<label>Transparency <input type="range" class="g3-op" min="0" max="90" step="5" aria-label="Transparency of this one"><output class="g3-opv"></output></label><button type="button" class="g3-same" title="Follow the slider on the graph again">Same as the others</button>' +
				'<label class="g3-lbl"><input type="checkbox" class="g3-lab"> Label <input type="text" class="g3-ltext" maxlength="120" placeholder="the equation itself" aria-label="Words of the label"></label><label class="g3-an" hidden><input type="checkbox" class="g3-anc"> <span></span></label><span class="g3-lx">LaTeX: <button type="button" class="g3-lxc">Copy</button> <a target="_blank" rel="noopener" href="/latex">Open in LaTeX Render</a></span></div>';
			el.querySelector('.g3-in').value = r.text;
			el.querySelector('.g3-style').value = r.style;
			el.querySelector('.g3-ltext').value = r.lt;
			box.appendChild(el); autosize(el.querySelector('.g3-in')); updateMsg(r);
		});
	}
	/* how see-through a row is: its own value, or the slider's for surfaces (curves and points stay solid) */
	function opOf(r) { return r.op != null ? r.op : isSurf(r) ? 1 - St.tr / 100 : 1; }
	function labOn(r) { return r.lab === -1 ? !!r.desc && r.desc.kind === 'point' : !!r.lab; }
	function paintOpts(r) { var el = rowEl(r); if (!el) return; var t = Math.round((1 - opOf(r)) * 100); el.querySelector('.g3-op').value = t; el.querySelector('.g3-opv').textContent = t + '%'; el.querySelector('.g3-same').hidden = r.op == null; el.querySelector('.g3-lab').checked = labOn(r); var a = el.querySelector('.g3-an'); a.hidden = r !== namesRow(); if (!a.hidden) { a.querySelector('span').textContent = 'Name the axes ' + autoN.join(', ') + ' (off: x, y, z)'; a.querySelector('input').checked = !!St.an; } }
	function rowEl(r) { return $('g3-rows').querySelector('[data-id="' + r.id + '"]'); }
	function updateMsg(r) {
		var el = rowEl(r); if (!el) return; var m = el.querySelector('.g3-msg'), w = r.err && askRow(r); m.textContent = w ? 'Press Enter to graph: ' + w.said + ' (' + w.rows[w.rows.length - 1] + ')' : describe(r); m.className = 'g3-msg' + (r.err && !w ? ' is-err' : '');
		el.querySelector('.g3-wire').checked = wireOn(r); paintOpts(r);
		if (window.MESEq) MESEq.show(el.querySelector('.g3-in'), r.text, { fns: env.userFns, err: !!r.err });
		var x = window.MESEq && !r.err && MESEq.tex(r.text, { fns: env.userFns }), a = el.querySelector('.g3-lx'); a.hidden = !x; if (x) a.querySelector('a').href = '/latex?tex=' + encodeURIComponent(x.one);
	}
	function rowById(id) { for (var i = 0; i < rows.length; i++) if (rows[i].id === +id) return rows[i]; return null; }
	function setActive(id) { activeId = id; Array.prototype.forEach.call($('g3-rows').children, function (el) { el.classList.toggle('is-active', +el.dataset.id === id); }); }
	function askRow(r) { try { return window.MESAsk && /[a-z]{3,}/i.test(r.text) ? MESAsk.graph(/^(graph|plot|draw|sketch|show)\b/i.test(r.text) ? r.text : 'graph ' + r.text, 3) : null; } catch (e) { return null; } }
	var boxRows = $('g3-rows');
	if (window.MESColors) MESColors.attach(boxRows, '.g3-color', { home: layoutEl, first: G3.PALETTE });
	boxRows.addEventListener('input', function (e) {
		var el = e.target.closest('.g3-row'); if (!el) return; var r = rowById(el.dataset.id), c = e.target.classList;
		if (c.contains('g3-in')) { if (/[\r\n]/.test(e.target.value)) e.target.value = e.target.value.replace(/[\r\n]+/g, ' '); autosize(e.target); r.text = e.target.value; changed(); }
		else if (c.contains('g3-color')) { r.color = e.target.value; restyle(r); saveSoon(); }
		else if (c.contains('g3-op')) { r.op = 1 - e.target.value / 100; paintOpts(r); restyle(r); saveSoon(); }
		else if (c.contains('g3-ltext')) { r.lt = e.target.value.trim(); if (r.lt && !labOn(r)) r.lab = 1; paintOpts(r); fmtPaint(); syncLabels(); requestRender(); saveSoon(); }
	});
	boxRows.addEventListener('change', function (e) {
		var el = e.target.closest('.g3-row'); if (!el) return; var r = rowById(el.dataset.id), c = e.target.classList;
		if (c.contains('g3-style')) { r.style = e.target.value; restyle(r); saveSoon(); }
		else if (c.contains('g3-lab')) { r.lab = e.target.checked ? 1 : 0; r.lx = r.ly = null; r.lz = 0; fmtPaint(); syncLabels(); requestRender(); saveSoon(); }
		else if (c.contains('g3-anc')) styled(withK('an', e.target.checked ? 1 : 0));
		else if (c.contains('g3-wire')) { r.wire = e.target.checked ? 1 : 0; restyle(r); saveSoon(); }
	});
	boxRows.addEventListener('focusin', function (e) { var el = e.target.closest('.g3-row'); if (!el) return; if (e.target.classList.contains('g3-in')) lastInput = e.target; setActive(+el.dataset.id); });
	boxRows.addEventListener('click', function (e) {
		var el = e.target.closest('.g3-row'); if (!el) return; var r = rowById(el.dataset.id), b;
		if ((b = e.target.closest('.g3-eye'))) { r.show = !r.show; b.setAttribute('aria-pressed', String(r.show)); restyle(r); axPaint(); saveSoon(); }
		else if ((b = e.target.closest('.g3-gear'))) { r.open = !r.open; b.setAttribute('aria-expanded', String(r.open)); el.querySelector('.g3-opts').hidden = !r.open; }
		else if (e.target.closest('.g3-same')) { r.op = null; paintOpts(r); restyle(r); saveSoon(); }
		else if (e.target.closest('.g3-lxc')) { var lx = MESEq.tex(r.text, { fns: env.userFns }); if (lx) copyText(lx.one).then(function () { toast('LaTeX copied'); }, function () { toast('Copy failed'); }); }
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
		dom = cloneDom(DEF_DOM); homeDom = null; if (e[2]) setDomArr(e[2]);
		if (e[3]) Object.keys(e[3]).forEach(function (n) { var q = e[3][n]; pmeta[n] = { min: q[0], max: q[1], step: q[2], play: false }; });
		lvPlay = !!e[4] && !calm(); if (e[4] || St.lv) St = G3.styleOf(Object.assign({}, St, { lv: 0, lf: 100 }, e[4], lvPlay ? null : { lf: 100 }));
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
		Array.prototype.forEach.call($('g3-domain').querySelectorAll('input[data-ax]'), function (inp) { if (document.activeElement !== inp) inp.value = G3.fmtn(dom[inp.dataset.ax][+inp.dataset.i]); inp.classList.remove('is-err'); });
		domPaint();
	}
	function evalConst(s) { try { var c = G3.compile(s, { P: {}, F: {}, M: M, userFns: {} }); if (c.used.params.length || c.used.x || c.used.y || c.used.z || c.used.u || c.used.v || c.used.t) return NaN; return c.fn(0, 0, 0, 0, 0, 0); } catch (e) { return NaN; } }
	/* The region: a Size slider for all of it, a bar with two ends per axis, boxes to type in, and (rz) the zoom of the graph */
	var RZ = 'mes-graph3d:rz2', rz = false, sizing = null, tracks = {}, held = false, SNAP = 'mes-graph3d:snap', snapOn = true;
	try { snapOn = localStorage.getItem(SNAP) !== '0'; } catch (e) {}
	try { rz = localStorage.getItem(RZ) === '1'; } catch (e) {}
	function setDom(d, busy, zoomed) { dom = d; if (!zoomed) homeDom = null; renderDom(); domChanged(busy); saveSoon(); }
	function sizePos(h) { return Math.round((Math.log10(h) + 2) / 6 * 1000); }   // 0.01 ... 10,000
	function domPaint() {
		var h = G3.halfOf(dom), z = $('g3-size'); if (!sizing) z.value = sizePos(h); $('g3-sizev').textContent = '±' + G3.fmtn(G3.sig(h, 3)); z.setAttribute('aria-valuetext', 'plus or minus ' + G3.sig(h, 3));
		if (!held) G3.shareTracks(['x', 'y', 'z'].map(function (a) { return G3.trackOf(dom[a][0], dom[a][1]); })).forEach(function (t, i) { tracks['xyz'[i]] = t; });   // the scales stay while a handle is held
		Array.prototype.forEach.call($('g3-domain').querySelectorAll('.g3-dual'), function (el) {
			var a = el.dataset.ax, d = dom[a], t = tracks[a], f = function (v) { return Math.max(0, Math.min(100, (v - t[0]) / (t[1] - t[0]) * 100)); };
			var b = el.querySelectorAll('button'), bar = el.querySelector('i'); [0, 1].forEach(function (i) { b[i].style.left = f(d[i]) + '%'; b[i].setAttribute('aria-valuemin', t[0]); b[i].setAttribute('aria-valuemax', t[1]); b[i].setAttribute('aria-valuenow', d[i]); }); bar.style.left = f(d[0]) + '%'; bar.style.width = (f(d[1]) - f(d[0])) + '%';
		});
	}
	function snap(t) { var q = G3.niceStep((t[1] - t[0]) / 160); return function (v) { return +(Math.round(v / q) * q).toPrecision(12); }; }
	/* Handles stop at the numbers of the other bars, and at the opposite of the other end of their own bar */
	function others(a) { var L = []; ['x', 'y', 'z'].forEach(function (b) { if (b !== a) L.push(dom[b][0], dom[b][1]); }); return L; }
	function snapEnd(a, i, v, t, near) {
		var g = G3.niceStep((t[1] - t[0]) / 160), o = dom[a][1 - i], s = G3.snapTo(v, others(a).concat(-o).filter(function (q) { return q >= t[0] && q <= t[1] && (i ? q - o : o - q) >= g; }), near);
		if (s === null) { moveEnd(a, i, v, t); return; } var n = cloneDom(dom); n[a][i] = s; setDom(n, true);
	}
	/* while dragging: the handles that have the same number light up, with a line between them when their bars have one scale */
	function snapMarks(a, ends) {
		var box = $('g3-domain'), line = $('g3-snapline'), B = function (b, i) { return box.querySelector('.g3-dual[data-ax=' + b + '] button[data-i="' + i + '"]'); }, seen = [];
		Array.prototype.forEach.call(box.querySelectorAll('.g3-dual button'), function (b) { b.classList.remove('is-snap'); }); line.hidden = true; if (!a) return;
		ends.forEach(function (i) { ['x', 'y', 'z'].forEach(function (b) { if (b !== a) [0, 1].forEach(function (j) { if (dom[b][j] !== dom[a][i]) return; B(a, i).classList.add('is-snap'); B(b, j).classList.add('is-snap'); if (tracks[b][0] === tracks[a][0] && tracks[b][1] === tracks[a][1] && (!seen.length || seen[0] === B(a, i))) seen.push(B(a, i), B(b, j)); }); }); });
		if (dom[a][0] === -dom[a][1]) { B(a, 0).classList.add('is-snap'); B(a, 1).classList.add('is-snap'); }
		if (!seen.length) return; var o = box.getBoundingClientRect(), R = seen.map(function (b) { return b.getBoundingClientRect(); }), top = Math.min.apply(0, R.map(function (r) { return r.top; })) - 6, end = Math.max.apply(0, R.map(function (r) { return r.bottom; })) + 6;
		line.style.left = R[0].left + R[0].width / 2 - o.left - box.clientLeft - 1 + 'px'; line.style.top = top - o.top - box.clientTop + 'px'; line.style.height = end - top + 'px'; line.hidden = false;
	}
	function moveEnd(a, i, v, t) { var R = snap(t), g = G3.niceStep((t[1] - t[0]) / 160), d = dom[a].slice(); d[i] = R(Math.max(t[0], Math.min(t[1], v))); if (i ? d[1] - d[0] < g : d[1] - d[0] < g) d[i] = R(d[1 - i] + (i ? g : -g)); var n = cloneDom(dom); n[a] = d; setDom(n, true); }
	Array.prototype.forEach.call($('g3-domain').querySelectorAll('.g3-dual'), function (el) {
		var a = el.dataset.ax, d = null;
		el.addEventListener('pointerdown', function (e) {
			if (e.button) return; var w = el.getBoundingClientRect(), t = tracks[a], at = t[0] + (e.clientX - w.left) / w.width * (t[1] - t[0]), px = (t[1] - t[0]) / w.width, i = e.target.dataset.i;
			if (i == null) { if (at > dom[a][0] + 12 * px && at < dom[a][1] - 12 * px) i = 'both'; else i = Math.abs(at - dom[a][0]) < Math.abs(at - dom[a][1]) ? 0 : 1; }
			e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (x) {} d = { i: i, at: at, from: dom[a].slice(), t: t, w: w, near: px * (e.pointerType === 'touch' ? 9 : 7), off: e.target.dataset.i == null ? 0 : dom[a][+i] - at }; held = true; if (i !== 'both') { el.querySelectorAll('button')[+i].focus(); if (e.target.dataset.i == null) { snapEnd(a, +i, at, t, snapOn && !e.altKey ? d.near : -1); snapMarks(a, [+i]); } }   // off: a handle does not jump to the pointer
		});
		el.addEventListener('pointermove', function (e) {
			if (!d) return; var near = snapOn && !e.altKey ? d.near : -1, at = d.t[0] + (e.clientX - d.w.left) / d.w.width * (d.t[1] - d.t[0]);
			if (d.i !== 'both') { snapEnd(a, +d.i, at + d.off, d.t, near); snapMarks(a, [+d.i]); return; }
			var R = snap(d.t), s = R(at - d.at), go = others(a), L = go.map(function (q) { return q - d.from[0]; }).concat(go.map(function (q) { return q - d.from[1]; }), -(d.from[0] + d.from[1]) / 2), hit = G3.snapTo(at - d.at, L, near); if (hit !== null) s = hit; s = Math.max(d.t[0] - d.from[0], Math.min(d.t[1] - d.from[1], s)); var n = cloneDom(dom); n[a] = [+(d.from[0] + s).toPrecision(12), +(d.from[1] + s).toPrecision(12)]; setDom(n, true); snapMarks(a, [0, 1]);
		});
		function end() { if (!d) return; d = null; held = false; snapMarks(); domPaint(); }
		el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
		el.addEventListener('keydown', function (e) {
			var i = e.target.dataset.i, k = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[e.key]; if (i == null || !k) return; e.preventDefault();
			var t = tracks[a]; moveEnd(a, +i, dom[a][i] + k * G3.niceStep((t[1] - t[0]) / 160), [t[0] - (t[1] - t[0]), t[1] + (t[1] - t[0])]);
		});
	});
	$('g3-domain').addEventListener('input', function (e) {
		var inp = e.target;
		if (inp.id === 'g3-size') { if (!sizing) sizing = cloneDom(dom); var h = Math.pow(10, inp.value / 1000 * 6 - 2), n = G3.scaleDom(sizing, G3.sig(h, 2) / G3.halfOf(sizing)); if (n) setDom(n, true); return; }
		if (inp.id === 'g3-rz') { setRz(inp.checked); return; }
		if (inp.id === 'g3-snap') { snapOn = inp.checked; try { localStorage.setItem(SNAP, snapOn ? '1' : '0'); } catch (x) {} return; }
		if (!inp.dataset.ax) return;
		var ax = inp.dataset.ax, row = inp.parentNode.querySelectorAll('input'), lo = evalConst(row[0].value), hi = evalConst(row[1].value);
		var good = isFinite(lo) && isFinite(hi) && lo < hi && hi - lo < 1e7;
		row[0].classList.toggle('is-err', !good); row[1].classList.toggle('is-err', !good);
		if (!good) return;
		dom[ax] = [lo, hi]; homeDom = null; domPaint(); domChanged(); saveSoon();
	});
	$('g3-size').addEventListener('change', function () { sizing = null; domPaint(); });
	function sizeBy(k) { var n = G3.scaleDom(dom, k); if (n) setDom(n, false); }
	$('g3-smaller').addEventListener('click', function () { sizeBy(0.8); }); $('g3-bigger').addEventListener('click', function () { sizeBy(1.25); });
	$('g3-dom-reset').addEventListener('click', function () { setDom(cloneDom(DEF_DOM)); });
	$('g3-dom-fit').addEventListener('click', function () {
		var z = G3.fitZ(rows.filter(function (r) { return r.show && !r.err; }).map(function (r) { return r.desc; }), dom); if (!z) { toast('Type a surface such as z = x^2 - y^2 first.'); return; }
		var n = cloneDom(dom); n.z = z; setDom(n); toast(axShort(2) + ' from ' + G3.fmtn(z[0]) + ' to ' + G3.fmtn(z[1]));
	});
	function setRz(on) { rz = on; try { localStorage.setItem(RZ, on ? '1' : '0'); } catch (e) {} rzPaint(); }
	function rzPaint() { var b = $('g3-rzb'); $('g3-rz').checked = rz; b.textContent = rz ? 'Zoom: region' : 'Zoom: view'; b.setAttribute('aria-pressed', String(rz)); b.title = rz ? 'Scrolling shows more or less of the graph; Shift + scroll moves you closer. Click to swap.' : 'Scrolling moves you closer; Shift + scroll shows more or less of the graph. Click to swap.'; }
	$('g3-rzb').addEventListener('click', function () { setRz(!rz); }); rzPaint(); $('g3-snap').checked = snapOn;

	/* ---------- 3D engine ---------- */
	var T = null, renderer = null, scene, camera, plotGroup, helperGroup, clips = [], hoverDot, raycaster;
	var canvas = $('g3-canvas'), stage = $('g3-stage'), overlay = $('g3-overlay'), labelBox = $('g3-labels');
	var W = 0, H = 0, S = 10, L = { cx: 0, cy: 0, cz: 0, kx: 1, ky: 1, kz: 1, hx: 5, hy: 5, hz: 5 }, labels = [];
	function colors() {
		return isDark() ? { bg: '#161618', box: '#6a6a74', axis: '#a6a6ae', grid: '#2c2c32', gridMajor: '#3a3a42', ink: '#e8e8ea', num: '#b8b8c0', floor: '#c8c8d4', xyz: ['#ff7b72', '#6fd08c', '#79a8ff'] }
			: { bg: '#ffffff', box: '#8a919c', axis: '#4a5160', grid: '#e4e7eb', gridMajor: '#cdd2d9', ink: '#1b1b1b', num: '#4a5160', floor: '#303848', xyz: ['#c62828', '#1f7a34', '#1f45c4'] };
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
		renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });   // alpha: pictures without a background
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
		layout(); resize(true); if (farOf) { cam.dist = fitDist() * farOf; farOf = 0; } buildHelpers(); rebuildAll(false); requestRender();
	}
	var headLight = null;

	/* ----- Value at a point: a pin on every surface z = f(x, y), with its slopes ----- */
	var pin = { x: null, y: null, on: null, row: 0 }, pinGroup = null, pinTop = null, pinClick = true, pinHidden = false;   // on = a point of a surface that is not z = f(x, y)
	try { pinClick = localStorage.getItem('mes-graph3d:pinclick') !== '0'; pinHidden = localStorage.getItem('mes-graph3d:pinhide') === '1'; } catch (e) {}
	function pinPrefs() { try { localStorage.setItem('mes-graph3d:pinclick', pinClick ? '1' : '0'); localStorage.setItem('mes-graph3d:pinhide', pinHidden ? '1' : '0'); } catch (e) {} $('g3-pclick').checked = pinClick; $('g3-probe').hidden = pinHidden; if (pinHidden) $('g3-probe').open = false; }
	function hidePin(on) { pinHidden = on; pinPrefs(); fmtPaint(); }
	$('g3-phide').addEventListener('click', function (e) { e.preventDefault(); hidePin(true); toast('Hidden. Format > Show brings it back.'); });
	$('g3-pclick').addEventListener('change', function () { pinClick = this.checked; pinPrefs(); });
	function pinDot(x, y, z) { var s = new T.Mesh(new T.SphereGeometry(0.14, 18, 12), new T.MeshBasicMaterial({ color: isDark() ? 0xffffff : 0x111111, depthTest: false })); s.renderOrder = 11; s.position.copy(V(x, y, z)); pinGroup.add(s); return s; }
	function pinPlace() {   // the little label beside the point
		var el = $('g3-pinlab'); if (!pinTop) { el.hidden = true; return; } var v = pinTop.at.clone().project(camera), x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * H; el.hidden = v.z > 1 || x < 0 || y < 0 || x > W || y > H;
		if (!el.hidden) { el.textContent = pinTop.t; el.style.transform = 'translate(' + Math.min(x + 12, W - el.offsetWidth - 4).toFixed(1) + 'px,' + Math.max(4, y - 30).toFixed(1) + 'px)'; }
	}
	function pinFix() { ['x', 'y'].forEach(function (a) { var d = dom[a]; if (pin[a] == null) pin[a] = +(d[0] + (d[1] - d[0]) * 0.65).toPrecision(3); pin[a] = Math.max(d[0], Math.min(d[1], pin[a])); }); }
	function pinPaint() {
		if (pinGroup) { pinGroup.children.slice().forEach(function (c) { c.geometry.dispose(); c.material.dispose(); }); scene.remove(pinGroup); pinGroup = null; } pinTop = null;
		var on = $('g3-probe').open; if (!on) { requestRender(); return; } pinFix();
		['x', 'y'].forEach(function (a) { var d = dom[a], r = $('g3-p' + a), n = $('g3-p' + a + 'n'); if (document.activeElement !== r) r.value = Math.round((pin[a] - d[0]) / (d[1] - d[0]) * 1000); if (document.activeElement !== n) n.value = G3.fmtn(pin[a]); });
		var L2 = rows.filter(function (r) { return r.show && !r.err && r.desc && r.desc.kind === 'surface' && r.desc.axis === 'z'; }), html = '';
		if (T && renderer) { pinGroup = new T.Group(); scene.add(pinGroup); }
		L2.forEach(function (r) {
			var p = G3.probe(r.desc, pin.x, pin.y); html += '<p><i style="background:' + inkColor(r.color) + '"></i>' + (p ? esc(axShort(2)) + ' = <b>' + G3.fmtn(+p.z.toPrecision(6)) + '</b><br><span>slope along ' + esc(axShort(0)) + ' ' + (isFinite(p.dx) ? G3.fmtn(+p.dx.toPrecision(5)) : '&ndash;') + ', along ' + esc(axShort(1)) + ' ' + (isFinite(p.dy) ? G3.fmtn(+p.dy.toPrecision(5)) : '&ndash;') + '</span>' : 'no value here') + '</p>';
			if (!p || !pinGroup || p.z < dom.z[0] || p.z > dom.z[1]) return;
			var s = pinDot(pin.x, pin.y, p.z); if (!pinTop || r.id === pin.row) pinTop = { at: s.position, t: '(' + G3.fmtn(pin.x) + ', ' + G3.fmtn(pin.y) + ', ' + G3.fmtn(G3.sig(p.z, 5)) + ')' };
		});
		var o = pin.on && rowById(pin.on.id); if (o && (!o.show || o.err)) o = null;
		if (o) { html += '<p><i style="background:' + inkColor(o.color) + '"></i><b>(' + G3.fmtn(pin.on.x) + ', ' + G3.fmtn(pin.on.y) + ', ' + G3.fmtn(pin.on.z) + ')</b><br><span>the point you clicked</span></p>'; if (pinGroup && inBox(pin.on.x, pin.on.y, pin.on.z)) pinTop = { at: pinDot(pin.on.x, pin.on.y, pin.on.z).position, t: '(' + G3.fmtn(pin.on.x) + ', ' + G3.fmtn(pin.on.y) + ', ' + G3.fmtn(pin.on.z) + ')' }; }
		if (pinGroup && L2.length) { var a = V(pin.x, pin.y, dom.z[0]), b = V(pin.x, pin.y, dom.z[1]), g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([a.x, a.y, a.z, b.x, b.y, b.z]), 3)); var ln = new T.Line(g, new T.LineBasicMaterial({ color: isDark() ? 0xffffff : 0x111111, transparent: true, opacity: 0.55, depthTest: false })); ln.renderOrder = 10; pinGroup.add(ln); }
		$('g3-pout').innerHTML = html || '<p>Type a surface such as z = x^2 - y^2, or click any surface.</p>'; requestRender();
	}
	$('g3-probe').addEventListener('toggle', pinPaint);
	$('g3-probe').addEventListener('input', function (e) {
		if (e.target.id === 'g3-pclick') return;
		var a = /^g3-px/.test(e.target.id) ? 'x' : 'y', d = dom[a], v;
		if (e.target.type === 'range') v = d[0] + (d[1] - d[0]) * e.target.value / 1000; else { v = evalConst(e.target.value); if (v == null || !isFinite(v)) return; }
		pin[a] = +(+v).toPrecision(4); pin.on = null; pinPaint();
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
		// grid lines: St.gn each way along the sample grid (G3.evenly made it fit)
		var nu = m.nu, nv = m.nv, su = Math.max(1, Math.round(nu / St.gn)), sv = Math.max(1, Math.round(nv / St.gn)), seg = [];
		function push(p, r) { seg.push(pos[p * 3], pos[p * 3 + 1], pos[p * 3 + 2], pos[r * 3], pos[r * 3 + 1], pos[r * 3 + 2]); }
		function stops(n, st) { var out = []; for (var k = 0; k < n; k += st) out.push(k); out.push(n); return out; }
		stops(nv, sv).forEach(function (j) { for (var i = 0; i < nu; i++) { var a = j * (nu + 1) + i; if (m.ok[a] && m.ok[a + 1]) { if (!m.hb[a]) push(a, a + 1); } else if (m.hr[a] >= 0) push(m.ok[a] ? a : a + 1, m.hr[a]); } });
		stops(nu, su).forEach(function (i) { for (var j = 0; j < nv; j++) { var a = j * (nu + 1) + i; if (m.ok[a] && m.ok[a + nu + 1]) { if (!m.vb[a]) push(a, a + nu + 1); } else if (m.vr[a] >= 0) push(m.ok[a] ? a : a + nu + 1, m.vr[a]); } });
		for (var e = 0; e < m.rim.length; e += 2) push(m.rim[e], m.rim[e + 1]);
		var lg = new T.BufferGeometry(); lg.setAttribute('position', new T.BufferAttribute(new Float32Array(seg), 3));
		return { mesh: g, lines: lg };
	}
	function netsGeometry(m) {
		var n = m.pos.length / 3, pos = new Float32Array(n * 3);
		for (var q = 0; q < n; q++) { pos[q * 3] = sx(m.pos[q * 3]); pos[q * 3 + 1] = sy(m.pos[q * 3 + 1]); pos[q * 3 + 2] = sz(m.pos[q * 3 + 2]); }
		var g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setIndex(m.idx); g.computeVertexNormals();
		g.setAttribute('color', new T.BufferAttribute(heightColors(pos), 3));
		var lg = new T.BufferGeometry(); lg.setAttribute('position', new T.BufferAttribute(new Float32Array(G3.sliceLines(pos, m.idx, [-L.hx, -L.hy, -L.hz], [L.hx, L.hy, L.hz], St.gn)), 3));
		return { mesh: g, lines: lg };
	}
	function disposeObj(o) {
		if (!o) return;
		o.traverse(function (c) { if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); });
		if (o.parent) o.parent.remove(o);
	}
	function surfMaterial(r) {
		var op = opOf(r), height = r.style === 'h';
		return new T.MeshPhongMaterial({ color: height ? 0xffffff : new T.Color(r.color), vertexColors: height, side: T.DoubleSide, clippingPlanes: clips,
			transparent: op < 0.99, opacity: op, depthWrite: op >= 0.99, shininess: 35, specular: 0x262626,
			polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
	}
	/* grid lines: darker than the surface, but lighter in dark mode, where dark ones drown in it */
	function lineColor(r) { var h = r.style === 'h', c = new T.Color(isDark() ? r.color : h ? '#202020' : r.color); if (isDark()) c.lerp(new T.Color('#ffffff'), h ? 1 : 0.45 + St.gl / 200); else c.multiplyScalar(h ? 1 - St.gl / 100 : 0.4 * (1 - St.gl / 100)); return c; }
	/* 50% (normal) is clear, 100% is solid, also on a see-through surface */
	function lineOp(op) { var g = St.gl / 100; return Math.min(1, g * (isDark() ? 1 : 1.5) * (op + (1 - op) * g)); }
	// geometry key: anything that changes the shape. Colour, opacity, style and grid lines only restyle.
	function geoKey(r, busy) {
		var d = r.desc, vals = d.params.map(function (n) { return n + '=' + P[n]; }).join(',');
		var defs = Object.keys(env.userFns).length ? JSON.stringify(P) + rows.map(function (o) { return o.text; }).join('\n') : '';
		return [r.text, vals, defs, JSON.stringify(dom), deg, quality(d.kind, busy), d.kind === 'curve' ? St.cw : isSurf(r) ? St.gn : ''].join('|');
	}
	function buildRow(r, busy) {
		var d = r.desc;
		if (!T || !d || r.err || !r.show || ['surface', 'psurface', 'implicit', 'curve', 'point'].indexOf(d.kind) < 0) { disposeObj(r.obj); r.obj = null; r.key = null; return; }
		var key = geoKey(r, busy);
		if (r.obj && r.key === key) { restyle(r); return; }
		disposeObj(r.obj); r.obj = null; r.key = key; r.top = null;
		var grp = new T.Group(), n = quality(d.kind, busy), geo;
		try {
			if (d.kind === 'surface' || d.kind === 'psurface' || d.kind === 'implicit') {
				geo = d.kind === 'surface' ? gridGeometry(G3.surfaceMesh(d, dom, G3.evenly(n, St.gn))) : d.kind === 'psurface' ? gridGeometry(G3.psurfaceMesh(d, dom, G3.evenly(n, St.gn))) : netsGeometry(G3.implicitMesh(d, dom, n));
				var mesh = new T.Mesh(geo.mesh, surfMaterial(r)); mesh.userData.row = r.id; mesh.userData.pick = true; grp.add(mesh);
				var lines = new T.LineSegments(geo.lines, new T.LineBasicMaterial({ color: lineColor(r), transparent: true, opacity: 0.5, clippingPlanes: clips }));
				lines.userData.wire = true; lines.renderOrder = 1; grp.add(lines); r.top = topOf(geo.mesh);
			} else if (d.kind === 'curve') {
				r.top = null; var rad = 0.045 * S / 10 * St.cw;
				G3.curvePieces(d, dom, n).forEach(function (pc) {
					var pts = pc.map(function (p) { return V(p[0], p[1], p[2]); });
					pts.forEach(function (p) { if (!r.top || p.z > r.top.z + 1e-6) r.top = p; });
					var curve = new T.CatmullRomCurve3(pts, false, 'centripetal'); curve.arcLengthDivisions = Math.max(200, pts.length * 2);
					grp.add(new T.Mesh(new T.TubeGeometry(curve, Math.min(4000, pts.length * 2), rad, 8, false),
						new T.MeshPhongMaterial({ color: new T.Color(inkColor(r.color)), clippingPlanes: clips, shininess: 40 })));
				});
			} else if (d.kind === 'point') {
				if ([d.x, d.y, d.z].every(isFinite) && inBox(d.x, d.y, d.z)) {
					var sp = new T.Mesh(new T.SphereGeometry(0.16, 20, 14), new T.MeshPhongMaterial({ color: new T.Color(inkColor(r.color)) }));
					sp.position.copy(V(d.x, d.y, d.z)); grp.add(sp);
					r.top = sp.position.clone();
				}
			}
		} catch (e) { disposeObj(grp); r.obj = null; r.key = null; return; }   // a row that throws while meshing just does not draw
		r.obj = grp; plotGroup.add(grp); restyle(r, true);
	}
	/* See-through surfaces have to be painted from the back to the front, also where they cross or fold. So their triangles go into one
	 * mesh, put in order again whenever the camera moves (a counting sort: about 5 ms for 100,000). The rows' own meshes stay for pointing. */
	var blend = null, blendOld = true, sortedAt = '';
	function buildBlend() {
		blendOld = false; sortedAt = ''; if (blend) { disposeObj(blend.mesh); blend = null; }
		var parts = [], nv = 0, ni = 0; rows.forEach(function (r) { if (r.show && r.obj && isSurf(r) && drawOp(r) < 0.99) r.obj.children.forEach(function (c) { if (c.userData.pick && c.geometry.index && c.geometry.index.count) { parts.push([r, c.geometry]); nv += c.geometry.attributes.position.count; ni += c.geometry.index.count; } }); });
		if (!ni) return;
		var ranges = [], pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 4), src = new Uint32Array(ni), mid = new Float32Array(ni), v = 0, k = 0, c = new T.Color();
		parts.forEach(function (a) {
			var r = a[0], g = a[1], n = g.attributes.position.count, h = r.style === 'h' ? g.attributes.color.array : null, ix = g.index.array, op = drawOp(r); c.set(r.color); ranges.push([r, v, n, op]);
			pos.set(g.attributes.position.array, v * 3); nor.set(g.attributes.normal.array, v * 3);
			for (var i = 0; i < n; i++) { var q = (v + i) * 4; col[q] = h ? h[i * 3] : c.r; col[q + 1] = h ? h[i * 3 + 1] : c.g; col[q + 2] = h ? h[i * 3 + 2] : c.b; col[q + 3] = op; }
			for (i = 0; i < ix.length; i++) src[k++] = ix[i] + v; v += n;
		});
		for (var t = 0; t < ni; t += 3) for (var x = 0; x < 3; x++) mid[t + x] = (pos[src[t] * 3 + x] + pos[src[t + 1] * 3 + x] + pos[src[t + 2] * 3 + x]) / 3;
		var geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.BufferAttribute(nor, 3)); geo.setAttribute('color', new T.BufferAttribute(col, 4)); geo.setIndex(new T.BufferAttribute(new Uint32Array(src), 1));
		var m = new T.Mesh(geo, new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide, forceSinglePass: true, transparent: true, depthWrite: false, clippingPlanes: clips, shininess: 35, specular: 0x262626 })); m.frustumCulled = false; scene.add(m);
		blend = { mesh: m, src: src, mid: mid, d: new Float32Array(ni / 3), at: new Uint32Array(65537), ranges: ranges }; fadeSurface();
	}
	function sortBlend() {
		if (blendOld) buildBlend(); if (!blend) return; var p = camera.position, key = p.x.toFixed(3) + p.y.toFixed(3) + p.z.toFixed(3); if (key === sortedAt) return; sortedAt = key;
		var mid = blend.mid, d = blend.d, n = d.length, at = blend.at, lo = Infinity, hi = -Infinity, i, src = blend.src, attr = blend.mesh.geometry.index, out = attr.array;
		for (i = 0; i < n; i++) { var x = mid[i * 3] - p.x, y = mid[i * 3 + 1] - p.y, z = mid[i * 3 + 2] - p.z, q = Math.sqrt(x * x + y * y + z * z); d[i] = q; if (q < lo) lo = q; if (q > hi) hi = q; }
		var f = 65535 / (hi - lo || 1); at.fill(0); for (i = 0; i < n; i++) { d[i] = (hi - d[i]) * f | 0; at[d[i] + 1]++; }
		for (i = 1; i < 65537; i++) at[i] += at[i - 1];
		for (i = 0; i < n; i++) { var o = at[d[i]]++ * 3, s = i * 3; out[o] = src[s]; out[o + 1] = src[s + 1]; out[o + 2] = src[s + 2]; }
		attr.needsUpdate = true;
	}
	/* ----- level curves of the first surface z = f(x, y): on the floor, and lifted to their height (St.lf = 0 to 100). The surface fades in at the end of the way ----- */
	var lvl = null, lvPlay = false, LVDIR = []; for (var li = 0; li < 32; li++) LVDIR.push([Math.cos(li * Math.PI / 16), Math.sin(li * Math.PI / 16)]);
	function lvRow() { return rows.filter(function (r) { return r.show && !r.err && r.desc && r.desc.kind === 'surface' && r.desc.axis === 'z'; })[0]; }
	function fadeOf(r) { return St.lv && St.lf < 100 && r === lvRow() ? Math.max(0, (St.lf - 55) / 45) : 1; }
	function drawOp(r) { return fadeOf(r) < 1 ? Math.min(0.98, opOf(r)) : opOf(r); }   // a fading one is see-through for a moment
	function fadeSurface() {
		if (!blend) return; var a = blend.mesh.geometry.attributes.color, ch = false;
		blend.ranges.forEach(function (g) { var v = g[3] * fadeOf(g[0]), i = g[1]; if (Math.abs(a.array[i * 4 + 3] - v) < 1e-4) return; for (var e = i + g[2]; i < e; i++) a.array[i * 4 + 3] = v; ch = true; }); if (ch) a.needsUpdate = true;
	}
	/* flat curves as thin four-sided rods: lines of WebGL are one pixel wide */
	function rods(seg, rad) {
		var n = seg.length / 4, pos = new Float32Array(n * 24), ix = new Uint32Array(n * 24), p = 0, k = 0;
		for (var i = 0; i < n; i++) {
			var x = seg[i * 4], y = seg[i * 4 + 1], X = seg[i * 4 + 2], Y = seg[i * 4 + 3], l = Math.hypot(X - x, Y - y) || 1, ux = (X - x) / l * rad, uy = (Y - y) / l * rad, b = p / 3; x -= ux * 0.4; y -= uy * 0.4; X += ux * 0.4; Y += uy * 0.4;
			[[x, y], [X, Y]].forEach(function (e) { [[-uy, ux, 0], [0, 0, rad], [uy, -ux, 0], [0, 0, -rad]].forEach(function (o) { pos[p++] = e[0] + o[0]; pos[p++] = e[1] + o[1]; pos[p++] = o[2]; }); });
			for (var s = 0; s < 4; s++) { var t = (s + 1) % 4; ix[k++] = b + s; ix[k++] = b + t; ix[k++] = b + 4 + s; ix[k++] = b + t; ix[k++] = b + 4 + t; ix[k++] = b + 4 + s; }
		}
		var g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setIndex(new T.BufferAttribute(ix, 1)); return g;
	}
	function buildLevels() {
		if (!T) return; if (lvl) { disposeObj(lvl.grp); lvl = null; } labels = labels.filter(function (l) { if (l.lv) l.el.remove(); return !l.lv; }); var r = St.lv ? lvRow() : null, m = r && r.obj && r.obj.children.filter(function (c) { return c.userData.pick; })[0]; lvPaint(); if (!m || !m.geometry.index) return;
		var pos = m.geometry.attributes.position.array, ix = m.geometry.index.array, lo = Infinity, hi = -Infinity, rad = 0.004 * S * (0.6 + 0.4 * St.cw), dk = isDark();
		for (var i = 0; i < ix.length; i++) { var z = pos[ix[i] * 3 + 2]; if (z < lo) lo = z; if (z > hi) hi = z; } if (!(hi >= lo)) return;
		var zl = lo / L.kz + L.cz, zh = hi / L.kz + L.cz, w = dom.z[1] - dom.z[0], onZero = dom.z[0] <= 0 && dom.z[1] >= 0 && zl >= -1e-6 * w;   // the xy plane, or the bottom of the region when the surface goes below it
		lvl = { grp: new T.Group(), row: r, floor: onZero ? sz(0) : -L.hz, items: [], drops: null };
		G3.levelsOf(Math.max(zl, dom.z[0]), Math.min(zh, dom.z[1]), St.lc).forEach(function (k, nr, all) {
			var seg = G3.cutAt(pos, ix, sz(k)); if (!seg.length) return; var g = rods(seg, rad), c = new T.Color(), h = heightColors([0, 0, sz(k)]); c.setRGB(h[0], h[1], h[2]); if (r.style === 'h') c.lerp(new T.Color(dk ? '#ffffff' : '#000000'), 0.45); else if (!dk) c.multiplyScalar(0.72); else c.lerp(new T.Color('#ffffff'), 0.25);
			var low = new T.Mesh(g, new T.MeshBasicMaterial({ color: c, side: T.DoubleSide })), top = new T.Mesh(g, new T.MeshBasicMaterial({ color: c, side: T.DoubleSide })), far = [], a = [Infinity, 0], b = [-Infinity, 0];
			low.position.z = lvl.floor; lvl.grp.add(low); lvl.grp.add(top);
			for (var q = 0; q < seg.length; q += 2) { var x = seg[q], y = seg[q + 1]; if (y < a[0]) a = [y, x]; if (y > b[0]) b = [y, x]; for (var n = 0; n < 32; n++) { var v = LVDIR[n][0] * x + LVDIR[n][1] * y; if (!far[n] || v > far[n][2]) far[n] = [x, y, v]; } }
			lvl.items.push({ k: k, z: sz(k), top: top, ends: [[a[1], a[0]], [b[1], b[0]]] });
			var el = document.createElement('span'), l = { el: el, lv: true, color: '#' + c.getHexString(), font: '700 ' + Math.max(12, St.fs + 1) + 'px ' + SANS, fn: function () {   // on the side of the camera, each a bit further round
				var q = Math.round((Math.atan2(camera.position.y, camera.position.x) + (all.length > 1 ? nr / (all.length - 1) - 0.5 : 0) * 2.4) * 16 / Math.PI), p = far[((q % 32) + 32) % 32]; return [p[0], p[1], lvl ? lvl.floor : 0]; } }; el.className = 'g3-label g3-lvk'; el.textContent = 'k = ' + G3.fmtn(k); dress(l); labelBox.appendChild(el); l.w = el.offsetWidth; l.h = Math.max(12, St.fs + 1); labels.push(l);
		});
		scene.add(lvl.grp); liftTo(); lvPaint();
	}
	/* puts the curves where St.lf says */
	function liftTo() {
		if (!lvl) return; var t = St.lf / 100, d = [], F = lvl.floor; if (lvl.drops) { disposeObj(lvl.drops); lvl.drops = null; }
		lvl.items.forEach(function (o) { var z = F + (o.z - F) * t; o.top.position.z = z; o.top.visible = t > 0; o.ends.forEach(function (e) { d.push(e[0], e[1], F, e[0], e[1], z); }); });
		if (t > 0 && d.length) { var g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(d), 3)); lvl.drops = new T.LineSegments(g, new T.LineDashedMaterial({ color: new T.Color(isDark() ? '#c9ced8' : '#4a5160'), dashSize: 0.02 * S, gapSize: 0.015 * S })); lvl.drops.computeLineDistances(); lvl.grp.add(lvl.drops); }
	}
	function setLift(v) {
		var was = St.lf < 100; St = G3.styleOf(Object.assign({}, St, { lf: v })); liftTo(); var r = lvRow();
		if (was !== St.lf < 100) rows.forEach(function (q) { restyle(q, true); }); else { fadeSurface(); if (r && r.obj) r.obj.children.forEach(function (c) { if (c.userData.wire) c.material.opacity = lineOp(opOf(r)) * fadeOf(r); }); }
		lvPaint(); requestRender();
	}
	function lvPaint() {
		var on = !!St.lv; $('g3-lv').setAttribute('aria-pressed', String(on)); $('g3-lvbar').hidden = !on; $('g3-lf').value = St.lf; $('g3-lfv').textContent = Math.round(St.lf) + '%'; $('g3-lc').value = St.lc; $('g3-lcv').textContent = lvl ? lvl.items.length : 0;
		var b = $('g3-lvplay'); if (b.dataset.on !== String(lvPlay)) { b.dataset.on = String(lvPlay); b.textContent = lvPlay ? '❚❚' : '▶'; b.title = lvPlay ? 'Stop' : 'Lift the curves up to the surface'; b.setAttribute('aria-label', b.title); }
	}
	function calm() { return !!window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; }
	function playLift() { lvPlay = !lvPlay; if (lvPlay && St.lf >= 100) setLift(0); lvPaint(); if (!lvPlay) saveSoon(); requestRender(); }
	function setLv(on) {
		if (on && !lvRow()) { toast('Level curves need a surface such as z = x^2 + y^2.'); return; }
		lvPlay = !!on && !calm(); St = G3.styleOf(Object.assign({}, St, { lv: on ? 1 : 0, lf: lvPlay ? 0 : 100 })); rows.forEach(function (r) { restyle(r, true); }); buildLevels(); fmtPaint(); requestRender(); saveSoon();
	}
	/* where the label of a surface hangs: its highest point inside the box, the one nearest the middle when there are more */
	function topOf(g) {
		var p = g.attributes.position.array, ix = g.index ? g.index.array : [], e = 1e-3 * S, best = null, bd = 0;
		for (var i = 0; i < ix.length; i++) { var a = ix[i] * 3, x = p[a], y = p[a + 1], z = p[a + 2]; if (Math.abs(x) > L.hx + e || Math.abs(y) > L.hy + e || Math.abs(z) > L.hz + e) continue; var d = x * x + y * y; if (!best || z > best.z + 0.02 || z > best.z - 0.02 && d < bd) { best = { x: x, y: y, z: z }; bd = d; } }
		return best && new T.Vector3(best.x, best.y, best.z);
	}
	function inBox(x, y, z) { return x >= dom.x[0] && x <= dom.x[1] && y >= dom.y[0] && y <= dom.y[1] && z >= dom.z[0] && z <= dom.z[1]; }
	function restyle(r, quiet) {
		if (!T) return;
		if (!r.obj) { if (r.show && r.desc && !r.err && !quiet) scheduleBuild(false); return; }
		r.obj.visible = r.show; var op = drawOp(r);
		r.obj.children.forEach(function (c) {
			if (c.userData.wire) { c.visible = wireOn(r); c.material.color.copy(lineColor(r)); c.material.opacity = lineOp(opOf(r)) * fadeOf(r); return; }
			if (c.userData.pick) {
				var height = r.style === 'h';
				if (c.material.vertexColors !== height) { c.material.vertexColors = height; c.material.needsUpdate = true; }
				c.material.color.set(height ? 0xffffff : r.color);
				var tr = op < 0.99; if (c.material.transparent !== tr) { c.material.transparent = tr; c.material.depthWrite = !tr; c.material.needsUpdate = true; }
				c.material.opacity = op; c.visible = !tr;   // see-through ones are drawn by buildBlend
			} else if (c.material) { c.material.color.set(inkColor(r.color)); c.material.transparent = op < 0.99; c.material.opacity = op; }
		});
		blendOld = true; if (!quiet) { syncLabels(); requestRender(); }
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
		buildLevels(); blendOld = true; syncLabels(); trPaint(); if ($('g3-probe').open) pinPaint(); requestRender();
	}

	/* ----- box, grid, axes, labels ----- */
	function lineSeg(pts, color, opacity) {
		var g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pts), 3));
		return new T.LineSegments(g, new T.LineBasicMaterial({ color: new T.Color(color), transparent: opacity < 1, opacity: opacity == null ? 1 : opacity }));
	}
	/* an axis: a plain line, or a thin rod when it should be thicker (WebGL lines are always one pixel) */
	function axis(a, b, color, opacity) {
		if (St.ax <= 1) { helperGroup.add(lineSeg(a.concat(b), color, opacity)); return; }
		var A = new T.Vector3(a[0], a[1], a[2]), B = new T.Vector3(b[0], b[1], b[2]), len = A.distanceTo(B), rad = 0.0125 * St.ax;
		var m = new T.Mesh(new T.CylinderGeometry(rad, rad, len, 10), new T.MeshBasicMaterial({ color: new T.Color(color), transparent: opacity < 1, opacity: opacity }));
		m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), B.sub(A).normalize()); helperGroup.add(m);
	}
	function buildHelpers() {
		if (!T) return;
		helperGroup.children.slice().forEach(disposeObj);
		var c = colors(), hx = L.hx, hy = L.hy, hz = L.hz, tx = G3.ticks(dom.x[0], dom.x[1], 6), ty = G3.ticks(dom.y[0], dom.y[1], 6), tz = G3.ticks(dom.z[0], dom.z[1], 6);
		renderer.setClearColor(new T.Color(c.bg), clear ? 0 : 1);
		var floor = Math.max(-hz, Math.min(hz, sz(0)));
		var ca = St.ac ? c.xyz : null, tips = [];   // tips = the ends of the axis lines in the box, for their names
		function arrows(ends, cols) {
			if (!St.ar) return; var fat = 0.8 + St.ax * 0.12, cone = new T.ConeGeometry(0.12 * fat, 0.42 * fat, 14), turn = [[0, 0, -Math.PI / 2], [0, 0, 0], [Math.PI / 2, 0, 0]];
			ends.forEach(function (a, i) { if (!a) return; var m = new T.Mesh(cone.clone(), new T.MeshBasicMaterial({ color: new T.Color(cols[i]) })); m.position.set(a[0], a[1], a[2]); m.rotation.set(turn[i][0], turn[i][1], turn[i][2]); helperGroup.add(m); });
		}
		if (St.fl) { var fm = new T.Mesh(new T.PlaneGeometry(2 * hx, 2 * hy), new T.MeshBasicMaterial({ color: new T.Color(c.floor), transparent: true, opacity: 0.16, side: T.DoubleSide, depthWrite: false })); fm.position.z = floor; helperGroup.add(fm); }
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
			if (St.al) { var ax0 = sx(0), ay0 = sy(0), inx = Math.abs(ax0) <= hx, iny = Math.abs(ay0) <= hy, cb = ca || [c.box, c.box, c.box]; if (iny) axis([-hx, ay0, floor], [hx, ay0, floor], cb[0], 1); if (inx) axis([ax0, -hy, floor], [ax0, hy, floor], cb[1], 1); if (inx && iny) axis([ax0, ay0, -hz], [ax0, ay0, hz], cb[2], 1); tips = [iny ? [hx, ay0, floor] : null, inx ? [ax0, hy, floor] : null, inx && iny ? [ax0, ay0, hz] : null]; arrows(tips, cb); }
		} else {
			var ox = Math.max(-hx, Math.min(hx, sx(0))), oy = Math.max(-hy, Math.min(hy, sy(0))), oz = Math.max(-hz, Math.min(hz, sz(0)));
			var cx = ca || [c.axis, c.axis, c.axis];
			if (St.al) { axis([-hx, oy, oz], [hx, oy, oz], cx[0], 1); axis([ox, -hy, oz], [ox, hy, oz], cx[1], 1); axis([ox, oy, -hz], [ox, oy, hz], cx[2], 1);
			arrows([[hx, oy, oz], [ox, hy, oz], [ox, oy, hz]], cx); }
		}
		helperGroup.children.forEach(function (o) { o.renderOrder = o.geometry.type === 'PlaneGeometry' ? -3 : -2; });   // before the see-through surfaces, so these cover them
		// labels
		labels.forEach(function (l) { l.el.remove(); }); labels = [];
		function addLabel(text, cls, fn, k, tip) {
			if (cls ? !St.nm : !St.nu) return; var el = document.createElement('span'), col = ca ? ca[k] : cls ? c.ink : c.num; el.className = 'g3-label' + (cls ? ' ' + cls : ''); el.textContent = text;
			var l = { el: el, fn: fn, color: col, font: cls ? 'italic 700 ' + Math.max(14, St.fs + 3) + 'px ' + SANS : (St.b ? '700 ' : '') + St.fs + 'px ' + SANS }; dress(l); labelBox.appendChild(el); labels.push(l); if (tip) { l.tip = k; l.w = el.offsetWidth; l.h = Math.max(14, St.fs + 3) * 0.8; }
		}
		var fatT = 0.8 + St.ax * 0.12, endT = St.ar ? 0.21 * fatT : 0;   // the point of an arrow
		function tipName(i, a, name) { var q = a.slice(); q[i] += endT; addLabel(name, 'g3-label--axis', function () { return q; }, i, true); }
		var off = 0.55 * (1 + (St.fs - 11) * 0.03);
		if (opts.box) {
			// x ticks along the bottom edge on the camera's side of y, y ticks along the camera's side of x, z ticks up the leftmost vertical edge
			tx.values.forEach(function (v) { addLabel(G3.fmtn(v), '', function (s) { return [sx(v), s.ys * (hy + off), -hz]; }, 0); });
			ty.values.forEach(function (v) { addLabel(G3.fmtn(v), '', function (s) { return [s.xs * (hx + off), sy(v), -hz]; }, 1); });
			tz.values.forEach(function (v) { addLabel(G3.fmtn(v), '', function (s) { return [s.zc[0] * (hx + off * 0.7), s.zc[1] * (hy + off * 0.7), sz(v)]; }, 2); });
			addLabel(axName(0), 'g3-label--axis', function (s) { return [0, s.ys * (hy + off * 2.6), -hz]; }, 0);
			addLabel(axName(1), 'g3-label--axis', function (s) { return [s.xs * (hx + off * 2.6), 0, -hz]; }, 1);
			addLabel(axName(2), 'g3-label--axis', function (s) { return [s.zc[0] * (hx + off * 1.6), s.zc[1] * (hy + off * 1.6), 0]; }, 2);
			// and on the lines themselves: the edges are out of the picture when you zoom in. A long name stays at the edge only
			tips.forEach(function (p, i) { if (p) tipName(i, p, axShort(i)); });
		} else if (St.al) {   // no lines: no numbers and names in the air either
			var ox2 = Math.max(-hx, Math.min(hx, sx(0))), oy2 = Math.max(-hy, Math.min(hy, sy(0))), oz2 = Math.max(-hz, Math.min(hz, sz(0)));
			tx.values.forEach(function (v) { if (v !== 0) addLabel(G3.fmtn(v), '', function () { return [sx(v), oy2 - off * 0.8, oz2]; }, 0); });
			ty.values.forEach(function (v) { if (v !== 0) addLabel(G3.fmtn(v), '', function () { return [ox2 - off * 0.8, sy(v), oz2]; }, 1); });
			tz.values.forEach(function (v) { if (v !== 0) addLabel(G3.fmtn(v), '', function () { return [ox2 - off * 0.6, oy2 - off * 0.6, sz(v)]; }, 2); });
			tipName(0, [hx, oy2, oz2], axName(0)); tipName(1, [ox2, hy, oz2], axName(1)); tipName(2, [ox2, oy2, hz], axName(2));
		}
		if (St.ti) { var tl = document.createElement('span'), tf = Math.max(17, St.fs + 7); tl.className = 'g3-label'; tl.textContent = St.ti; var t0 = { el: tl, at: function () { return [W / 2, tf * 0.95]; }, color: c.ink, font: '700 ' + tf + 'px ' + SANS }; dress(t0); labelBox.appendChild(tl); labels.push(t0); }
		syncLabels(); requestRender();
		buildLevels();
	}
	var pointLabels = [];
	var onLabel = null, SANS = 'system-ui, -apple-system, sans-serif', asked = {};
	function dress(l) { l.el.style.setProperty('color', l.color, 'important'); l.el.style.font = l.font; }   // the look decides, not the page's dark mode
	/* the words of a label: the equation without its {limits}, or your own; both typeset when they are math */
	function labText(r) { if (!r.lt && r.desc.kind === 'point') return { t: '(' + G3.fmtn(r.desc.x) + ', ' + G3.fmtn(r.desc.y) + ', ' + G3.fmtn(r.desc.z) + ')', m: false }; var t = r.lt || r.text.replace(/\{[^{}]*\}\s*$/, '').trim(); return { t: t, m: !!window.MESEq && (!r.lt || /[\^=√]/.test(t) && !/[A-Za-z]{3,}/.test(t.replace(/\b(sqrt|sin|cos|tan|exp|abs|log|sec|csc|cot|sinh|cosh|tanh|asin|acos|atan|floor|ceil)\b/g, ''))) }; }
	function labRows() { return rows.filter(function (r) { return r.show && !r.err && r.obj && r.top && labOn(r); }); }
	function syncLabels() {
		pointLabels.forEach(function (l) { l.el.remove(); }); pointLabels = [];
		if (!T) return; var c = colors();
		labRows().forEach(function (r) {
			var el = document.createElement('span'), col = inkColor(r.color), w = labText(r), o = { fns: env.userFns, color: col }, im = w.m ? MESEq.imageOf(w.t, o) : null, key = w.t + col; el.className = 'g3-label g3-label--eq'; el.dataset.id = r.id;
			var l = { el: el, r: r, eq: true, color: col, text: w.t, im: im, size: r.lz || St.ls, font: '700 ' + (r.lz || St.ls) + 'px ' + SANS };
			if (im) { var g = new Image(); g.alt = ''; g.src = im.img.src; g.width = im.w * l.size * 1.12; g.height = im.h * l.size * 1.12; g.style.width = im.w * l.size * 1.12 + 'px'; g.style.height = im.h * l.size * 1.12 + 'px'; el.appendChild(g); } else el.textContent = w.t;
			var hd = document.createElement('i'); hd.className = 'g3-lh'; hd.title = 'Drag to resize this label (double-click: normal size)'; el.appendChild(hd); if (r === onLabel) el.classList.add('is-on');
			if (w.m && !im && !asked[key]) { asked[key] = 1; Promise.resolve(MESEq.image(w.t, o)).then(function (q) { if (q) { syncLabels(); requestRender(); } }, function () {}); }
			dress(l); el.style.background = clear ? 'none' : c.bg + 'd9'; labelBox.appendChild(el); l.w = el.offsetWidth; l.h = el.offsetHeight; pointLabels.push(l);
		});
	}
	var tmpV = null;
	function placeLabels() {
		if (!tmpV) tmpV = new T.Vector3();
		var cp = camera.position, side = { xs: cp.x < 0 ? -1 : 1, ys: cp.y < 0 ? -1 : 1, zc: [1, 1] }, best = Infinity;
		// z labels: the vertical box edge that is furthest left on screen
		[[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (c) { tmpV.set(c[0] * L.hx, c[1] * L.hy, 0).project(camera); if (tmpV.x < best) { best = tmpV.x; side.zc = c; } });
		var put = [], ks = [];
		pointLabels.forEach(function (l) {
			var r = l.r; tmpV.copy(r.top).project(camera); if (tmpV.z > 1 || tmpV.z < -1) { l.el.style.visibility = 'hidden'; return; } l.el.style.visibility = '';
			var x = (tmpV.x + 1) / 2 * W, y = (1 - tmpV.y) / 2 * H, own = r.lx != null, u = Math.min(W, H) / 100; l.ax = x; l.ay = y;
			if (own) { x += r.lx * u; y += r.ly * u; } else { x += l.w / 2 + 10; y -= l.h / 2 + 2; }   // beside it: the z axis often goes straight up from there
			x = Math.max(l.w / 2 + 3, Math.min(W - l.w / 2 - 3, x)); y = Math.max(l.h / 2 + 3, Math.min(H - l.h / 2 - 3, y));
			if (!own) for (var k = 0; k < 12; k++) { var hit = put.filter(function (q) { return Math.abs(q.sx - x) < (q.w + l.w) / 2 && Math.abs(q.sy - y) < (q.h + l.h) / 2; })[0]; if (!hit) break; y = hit.sy + (hit.h + l.h) / 2 + 3; }
			l.sx = x; l.sy = y; put.push(l); l.el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-50%)';
		});
		if (typing) placeType();
		labels.forEach(function (l) {
			if (l.at) { var q = l.at(); l.sx = q[0]; l.sy = q[1]; l.el.style.transform = 'translate(' + q[0].toFixed(1) + 'px,' + q[1].toFixed(1) + 'px) translate(-50%,-50%)'; return; }
			var p = l.fn(side); tmpV.set(p[0], p[1], p[2]).project(camera);
			if (tmpV.z > 1 || tmpV.z < -1) { l.el.style.visibility = 'hidden'; return; }
			var x = (tmpV.x + 1) / 2 * W, y = (1 - tmpV.y) / 2 * H;
			if (l.tip != null) {   // the name of an axis: a few pixels past the arrow on the screen, at any zoom
				var b = p.slice(), fat = St.ar ? 0.8 + St.ax * 0.12 : 0, per = H / 2 / Math.tan(camera.fov * Math.PI / 360) / Math.max(0.1, camera.position.distanceTo(tmpV.set(p[0], p[1], p[2])));
				b[l.tip] -= 0.42; tmpV.set(b[0], b[1], b[2]).project(camera); var dx = x - (tmpV.x + 1) / 2 * W, dy = y - (1 - tmpV.y) / 2 * H, len = Math.hypot(dx, dy), back = len * fat;
				if (len < 1.5) { dx = 0; dy = -1; } else { dx /= len; dy /= len; }   // an axis that points at you: above it
				var reach = Math.min(l.w / 2 / Math.max(0.001, Math.abs(dx)), l.h / 2 / Math.max(0.001, Math.abs(dy))) + 5 + Math.max(0, 0.12 * fat * per - back);
				x += dx * reach; y += dy * reach;
			}
			if (l.lv) { if (ks.some(function (q) { return Math.abs(q.sx - x) < (q.w + l.w) / 2 + 2 && Math.abs(q.sy - y) < (q.h + l.h) / 2; })) { l.el.style.visibility = 'hidden'; return; } ks.push(l); }
			l.el.style.visibility = '';
			l.el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-50%)';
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
		if (lvPlay) { setLift(Math.min(100, St.lf + dt * 26)); if (St.lf >= 100) { lvPlay = false; lvPaint(); fmtPaint(); saveSoon(); } }
		if (opts.spin && !dragging) cam.theta = (cam.theta + dt * 18) % 360;
		draw();
		if (tween || opts.spin || lvPlay) requestRender(); else lastFrame = 0;
	}
	function draw() { updateCamera(); sortBlend(); renderer.render(scene, camera); placeLabels(); pinPlace(); }

	function resize(force) {
		var r = stage.getBoundingClientRect(), nw = Math.max(50, Math.round(r.width)), nh = Math.max(50, Math.round(r.height));
		if (!renderer || (!force && nw === W && nh === H)) return;
		W = nw; H = nh;
		renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.setSize(W, H, false);
		camera.aspect = W / H; camera.updateProjectionMatrix(); requestRender();
	}

	/* ----- interaction: orbit / pan / zoom / pinch, hover readout ----- */
	var press = null, pointers = {}, drag = null, pinch = null, dragging = false;
	function localPos(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
	/* one turn of the wheel or one pinch = one step from where it began, so rounding never adds up */
	var turn = null, turnT = 0;
	function regionBy(k) {   // k = how much wider since the zoom began
		if (!turn) turn = { d: cloneDom(dom), k: 1 }; clearTimeout(turnT); turnT = setTimeout(function () { turn = null; }, 350);
		var n = G3.scaleDom(turn.d, k); if (!n) return; var home = homeDom || cloneDom(dom); turn.k = k; setDom(n, true, true); homeDom = home; hideHover();
	}
	function zoomBy(f, other) {   // other = Shift is held: the zoom that is not chosen
		if (!T) return; if (rz !== !!other) { regionBy((turn ? turn.k : 1) * f); return; } var d = (cam.dist || fitDist()) * f, R = radius(); cam.dist = Math.max(R * 0.15, Math.min(R * 30, d)); tween = null; requestRender(); saveSoon();
	}
	function panBy(dx, dy) {
		var d = cam.dist || fitDist(), per = 2 * d * Math.tan(camera.fov * Math.PI / 360) / H;
		var right = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
		cam.tx += (-dx * right.x + dy * up.x) * per; cam.ty += (-dx * right.y + dy * up.y) * per; cam.tz += (-dx * right.z + dy * up.z) * per;
	}
	/* Shift + the wheel held down (or Alt) and drag: the surface slides through the region with the mouse. Over the floor (x and y), or up and down (z) when seen from the side. */
	function slideStart(p) {
		camera.updateMatrixWorld(); var r = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), u = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 1), side = Math.abs(cam.phi) < 20, f = Math.hypot(u.x, u.y) || 1;
		turn = null; return { x: p.x, y: p.y, from: cloneDom(dom), home: homeDom || cloneDom(dom), k: [L.kx, L.ky, L.kz], per: 2 * (cam.dist || fitDist()) * Math.tan(camera.fov * Math.PI / 360) / H,
			// what a move of 1 to the right and 1 up on the screen is along x, y, z
			r: !side ? [r.x, r.y, 0] : Math.abs(r.x) >= Math.abs(r.y) ? [1 / r.x, 0, 0] : [0, 1 / r.y, 0], u: side ? [0, 0, 1 / (u.z || 1)] : [u.x / f / f, u.y / f / f, 0] };
	}
	function slideTo(s, p) {
		var n = cloneDom(s.from), dx = (p.x - s.x) * s.per, dy = (s.y - p.y) * s.per;
		['x', 'y', 'z'].forEach(function (a, i) { var b = s.from[a], q = G3.niceStep((b[1] - b[0]) / 400), m = Math.round(-(dx * s.r[i] + dy * s.u[i]) / s.k[i] / q) * q; n[a] = [+(b[0] + m).toPrecision(12), +(b[1] + m).toPrecision(12)]; });
		setDom(n, true, true); homeDom = s.home;   // Home goes back to where it was
	}
	function rotateBy(dx, dy) { cam.theta -= dx * 0.45; cam.phi = Math.max(-89.9, Math.min(89.9, cam.phi + dy * 0.45)); }
	canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
	canvas.addEventListener('mousedown', function (e) { if (e.button === 1) e.preventDefault(); });   // no scrolling by itself on Windows
	canvas.addEventListener('pointerdown', function (e) {
		if (!T) return;
		try { canvas.setPointerCapture(e.pointerId); } catch (err) {} var p = localPos(e); pointers[e.pointerId] = p; canvas.focus({ preventScroll: true });
		tween = null; dragging = true; hideHover(); press = { x: p.x, y: p.y, t: Date.now() };
		var ids = Object.keys(pointers);
		if (ids.length === 1) drag = { x: p.x, y: p.y, pan: e.button === 2 || e.button === 1 || e.shiftKey || e.ctrlKey || e.metaKey, slide: (e.button === 1 && e.shiftKey) || (!e.button && e.altKey) ? slideStart(p) : null };
		else if (ids.length === 2) { press = null; turn = null; var a = pointers[ids[0]], b = pointers[ids[1]]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, dist: cam.dist || fitDist(), dom: cloneDom(dom), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; drag = null; }
	});
	canvas.addEventListener('pointermove', function (e) {
		if (!T) return;
		var p = localPos(e);
		if (pointers[e.pointerId]) {
			var old = pointers[e.pointerId]; pointers[e.pointerId] = p; var ids = Object.keys(pointers);
			if (ids.length === 2 && pinch) {
				var a = pointers[ids[0]], b = pointers[ids[1]], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, R = radius();
				var by = pinch.d / (Math.hypot(a.x - b.x, a.y - b.y) || 1);
				if (rz) { turn = turn || { d: pinch.dom, k: 1 }; regionBy(by); } else cam.dist = Math.max(R * 0.15, Math.min(R * 30, pinch.dist * by));
				panBy(mx - pinch.mx, my - pinch.my); pinch.mx = mx; pinch.my = my;
			} else if (drag) {
				if (drag.slide) slideTo(drag.slide, p); else if (drag.pan) panBy(p.x - old.x, p.y - old.y); else rotateBy(p.x - old.x, p.y - old.y);
			}
			requestRender(); return;
		}
		hoverAt(p);
	});
	function endPointer(e) {
		delete pointers[e.pointerId]; var ids = Object.keys(pointers); pinch = null;
		if (ids.length === 1) drag = { x: pointers[ids[0]].x, y: pointers[ids[0]].y, pan: false }; else { drag = null; dragging = false; saveSoon(); }
	}
	canvas.addEventListener('pointerup', function (e) {
		var p = localPos(e), c = press; press = null; endPointer(e);
		if (T && c && !e.button && !e.shiftKey && !e.altKey && Date.now() - c.t < 600 && Math.hypot(p.x - c.x, p.y - c.y) < (e.pointerType === 'touch' ? 10 : 5)) pinAt(p);
	}); canvas.addEventListener('pointercancel', endPointer);
	canvas.addEventListener('pointerleave', function () { hideHover(); });
	canvas.addEventListener('wheel', function (e) { if (!T) return; e.preventDefault(); if (drag && drag.slide) return; var by = e.shiftKey && !e.deltaY ? e.deltaX : e.deltaY;   // a Mac turns Shift + wheel into scrolling sideways
		if (by) zoomBy(Math.exp(by * (e.ctrlKey ? 0.01 : 0.0012)), e.shiftKey); }, { passive: false });
	canvas.addEventListener('keydown', function (e) {
		if (!T) return;
		var k = e.key;
		if (k === 'ArrowLeft') rotateBy(-12, 0); else if (k === 'ArrowRight') rotateBy(12, 0); else if (k === 'ArrowUp') rotateBy(0, -12); else if (k === 'ArrowDown') rotateBy(0, 12); else return;   // the other keys: MESHelp
		e.preventDefault(); tween = null; requestRender(); saveSoon();
	});
	var hoverPending = null;
	function hideHover() { $('g3-readout').textContent = ''; if (hoverDot && hoverDot.visible) { hoverDot.visible = false; requestRender(); } }
	/** the first surface or curve under a spot of the picture, inside the region */
	function pickAt(q) {
		var meshes = []; rows.forEach(function (r) { if (r.show && r.obj) r.obj.children.forEach(function (c) { if (c.userData.pick) meshes.push(c); }); });
		if (!meshes.length) return null;
		raycaster.setFromCamera(new T.Vector2(q.x / W * 2 - 1, -(q.y / H) * 2 + 1), camera);
		var hits = raycaster.intersectObjects(meshes, false), e = 1e-3 * S;
		for (var i = 0; i < hits.length; i++) { var h = hits[i].point; if (Math.abs(h.x) <= L.hx + e && Math.abs(h.y) <= L.hy + e && Math.abs(h.z) <= L.hz + e) return { r: rowById(hits[i].object.userData.row), point: h, x: h.x / L.kx + L.cx, y: h.y / L.ky + L.cy, z: h.z / L.kz + L.cz }; }
		return null;
	}
	function pinAt(p) {
		if (!pinClick || pinHidden) return; var h = pickAt(p); if (!h || !h.r) return;
		var d = function (a) { return Math.pow(10, Math.floor(Math.log10((dom[a][1] - dom[a][0]) / 400))); }, R = function (v, a) { var q = d(a); return +(Math.round(v / q) * q).toPrecision(12); };
		var flat = h.r.desc && h.r.desc.kind === 'surface' && h.r.desc.axis === 'z';
		pin.x = Math.max(dom.x[0], Math.min(dom.x[1], R(h.x, 'x'))); pin.y = Math.max(dom.y[0], Math.min(dom.y[1], R(h.y, 'y')));
		pin.on = flat ? null : { id: h.r.id, x: R(h.x, 'x'), y: R(h.y, 'y'), z: R(h.z, 'z') }; pin.row = h.r.id;
		if (document.activeElement && /^g3-p[xy]/.test(document.activeElement.id)) document.activeElement.blur();
		if (!$('g3-probe').open) $('g3-probe').open = true; else pinPaint();   // opening it paints
	}
	function hoverAt(p) {
		if (hoverPending) { hoverPending = p; return; }
		hoverPending = p;
		requestAnimationFrame(function () {
			var q = hoverPending; hoverPending = null; if (!q || dragging) return;
			var hit = pickAt(q); if (!hit) { hideHover(); return; }
			var r = hit.r, X = hit.x, Y = hit.y, Z = hit.z;
			hoverDot.position.copy(hit.point); hoverDot.material.color.set(isDark() ? 0xffffff : 0x111111); hoverDot.visible = true;
			$('g3-readout').textContent = '(' + fmt4(X) + ', ' + fmt4(Y) + ', ' + fmt4(Z) + ')' + (r ? '   row ' + (rows.indexOf(r) + 1) : '');
			requestRender();
		});
	}

	/* ---------- toolbar ---------- */
	$('g3-home').addEventListener('click', function () { if (homeDom) setDom(homeDom); homeView(); });
	$('g3-zin').addEventListener('click', function (e) { zoomBy(0.8, e.shiftKey); }); $('g3-zout').addEventListener('click', function (e) { zoomBy(1.25, e.shiftKey); });
	Array.prototype.forEach.call(document.querySelectorAll('.g3-toolbar [data-view]'), function (b) { b.addEventListener('click', function () { goView(b.dataset.view); }); });
	function paintToggles() {
		$('g3-spin').setAttribute('aria-pressed', String(opts.spin));
		$('g3-grid').setAttribute('aria-pressed', String(opts.grid));
		fmtPaint(); $('g3-box').textContent = opts.box ? 'Box' : 'Axes';
		$('g3-box').title = opts.box ? 'Showing a box: click for axes through the origin' : 'Showing axes: click for a box';
	}
	$('g3-spin').addEventListener('click', function () { opts.spin = !opts.spin; paintToggles(); requestRender(); });
	$('g3-box').addEventListener('click', function () { opts.box = !opts.box; paintToggles(); buildHelpers(); saveSoon(); });
	$('g3-grid').addEventListener('click', function () { opts.grid = !opts.grid; paintToggles(); buildHelpers(); saveSoon(); });
	$('g3-lv').addEventListener('click', function () { setLv(!St.lv); }); $('g3-lvx').addEventListener('click', function () { setLv(false); }); $('g3-lvplay').addEventListener('click', playLift);
	$('g3-lf').addEventListener('input', function () { lvPlay = false; setLift(+this.value); fmtPaint(); saveSoon(); });
	$('g3-lc').addEventListener('input', function () { St = G3.styleOf(Object.assign({}, St, { lc: +this.value })); buildLevels(); fmtPaint(); requestRender(); saveSoon(); });
	function setDeg() { M.deg = deg; $('g3-deg').textContent = deg ? 'Deg' : 'Rad'; $('g3-deg').setAttribute('aria-pressed', String(deg)); }
	$('g3-deg').addEventListener('click', function () { deg = !deg; setDeg(); changed(); });
	/* ---------- panels over the graph: Picture, Share, My graphs (one at a time, inside what fills the window) ---------- */
	var panel = $('g3-panel'), openP = '';
	function closePanel() { if (!openP) return false; var b = $('g3-' + openP); openP = ''; panel.hidden = true; ['fmt', 'png', 'link', 'mine'].forEach(function (k) { $('g3-' + k).setAttribute('aria-expanded', 'false'); }); if (panel.contains(document.activeElement) && b) b.focus({ preventScroll: true }); return true; }
	function closeTop() { if (typing) { typeEnd(false); return true; } return closePanel(); }
	function openPanel(k, title, html) {
		if (openP === k) { closePanel(); return false; } closePanel(); openP = k; $('g3-' + k).setAttribute('aria-expanded', 'true');
		panel.className = 'g3-panel g3-p-' + k; panel.setAttribute('aria-label', title); panel.innerHTML = '<div class="g3-phead"><b>' + title + '</b><button type="button" class="g3-x" aria-label="Close" title="Close (Esc)">&#10005;</button></div><div class="g3-pbody">' + html + '</div>'; panel.hidden = false;
		panel.querySelector('.g3-x').onclick = closePanel; return true;
	}
	function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

	function seg(k, L) { return '<div class="g3-seg" role="group" data-k="' + k + '">' + L.map(function (a) { return '<button type="button" data-v="' + a[0] + '">' + a[1] + '</button>'; }).join('') + '</div>'; }
	/* the transparency slider on the graph: kept hidden in this browser once closed, Format brings it back */
	var trShown = true; try { trShown = localStorage.getItem('mes-graph3d:trbar') !== '0'; } catch (e) {}
	function trPaint() { $('g3-trbar').hidden = !trShown || !rows.some(function (r) { return r.show && !r.err && isSurf(r); }); $('g3-tr').value = St.tr; $('g3-trv').textContent = St.tr + '%'; $('g3-gl').value = St.gl; $('g3-glv').textContent = St.gl + '%'; $('g3-gn').value = St.gn; $('g3-gnv').textContent = St.gn; }
	function setTrBar(on) { trShown = on; try { localStorage.setItem('mes-graph3d:trbar', on ? '1' : '0'); } catch (e) {} trPaint(); }
	/* rows with a transparency of their own keep it, unless that would leave the slider without anything to do */
	function setTr(v) {
		St = G3.styleOf(Object.assign({}, St, { tr: v })); var L2 = rows.filter(function (r) { return r.show && !r.err && isSurf(r); }); if (L2.length && L2.every(function (r) { return r.op != null; })) L2.forEach(function (r) { r.op = null; });
		rows.forEach(function (r) { paintOpts(r); restyle(r, true); }); trPaint(); fmtPaint(); requestRender(); saveSoon();
	}
	/* the grid lines: how strong (gl) and how many each way (gn); when no surface shows its lines, moving a slider puts them on */
	function setLines(k, v) {
		var o = Object.assign({}, St); o[k] = v; if (k === 'gn' && !o.gl) o.gl = G3.STYLE.gl[0]; St = G3.styleOf(o); var L2 = rows.filter(function (r) { return r.show && !r.err && isSurf(r); }); if (v > 0 && L2.length && !L2.some(wireOn)) L2.forEach(function (r) { r.wire = 1; updateMsg(r); });
		if (k === 'gn') scheduleBuild(true); rows.forEach(function (r) { restyle(r, true); }); fmtPaint(); requestRender(); saveSoon();
	}
	$('g3-gn').addEventListener('input', function () { setLines('gn', +this.value); });
	$('g3-gl').addEventListener('input', function () { setLines('gl', +this.value); });
	$('g3-tr').addEventListener('input', function () { setTr(+this.value); });
	$('g3-trx').addEventListener('click', function () { setTrBar(false); fmtPaint(); toast('Sliders hidden. Format shows them again.'); });

	/* the slider can be dragged by any part that is not the slider itself. Its place = percent of the free room on the graph, so it stays in view at every size */
	(function () {
		var bar = $('g3-trbar'), grip = $('g3-trgrip'), KEY = 'mes-graph3d:trpos', pos = null, d = null;
		try { var q = JSON.parse(localStorage.getItem(KEY) || 'null'); if (q && isFinite(q.x) && isFinite(q.y)) pos = clip(q); } catch (e) {}
		function clip(q) { return { x: Math.max(0, Math.min(100, +q.x)), y: Math.max(0, Math.min(100, +q.y)) }; }
		function paint() {
			bar.classList.toggle('is-moved', !!pos); var s = bar.style; if (!pos) { s.left = s.top = s.bottom = s.transform = ''; return; }
			s.left = 'calc(6px + (100% - 12px) * ' + pos.x / 100 + ')'; s.top = 'calc(6px + (100% - 12px) * ' + pos.y / 100 + ')'; s.bottom = 'auto'; s.transform = 'translate(' + -pos.x + '%,' + -pos.y + '%)';
		}
		function keep() { try { if (pos) localStorage.setItem(KEY, JSON.stringify(pos)); else localStorage.removeItem(KEY); } catch (e) {} }
		function room() { var s = $('g3-stage').getBoundingClientRect(), b = bar.getBoundingClientRect(); return { x: b.left - s.left - 6, y: b.top - s.top - 6, w: Math.max(1, s.width - 12 - b.width), h: Math.max(1, s.height - 12 - b.height) }; }
		function put(r, x, y) { pos = clip({ x: x / r.w * 100, y: y / r.h * 100 }); paint(); }
		bar.addEventListener('pointerdown', function (e) {
			if (e.button > 0 || e.target.closest('input, #g3-trx')) return; e.preventDefault(); d = { r: room(), x: e.clientX, y: e.clientY, on: false }; try { bar.setPointerCapture(e.pointerId); } catch (x) {}
		});
		bar.addEventListener('pointermove', function (e) {
			if (!d) return; var x = e.clientX - d.x, y = e.clientY - d.y; if (!d.on && Math.hypot(x, y) < 4) return; d.on = true; bar.classList.add('is-drag'); put(d.r, d.r.x + x, d.r.y + y);
		});
		function end() { if (!d) return; if (d.on) keep(); d = null; bar.classList.remove('is-drag'); }
		bar.addEventListener('pointerup', end); bar.addEventListener('pointercancel', end);
		bar.addEventListener('dblclick', function (e) { if (e.target.closest('input, #g3-trx')) return; pos = null; paint(); keep(); });
		grip.addEventListener('keydown', function (e) {
			var k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], s = e.shiftKey ? 40 : 10, r; if (e.key === 'Home') { e.preventDefault(); pos = null; paint(); keep(); return; }
			if (!k) return; e.preventDefault(); e.stopPropagation(); r = room(); put(r, r.x + k[0] * s, r.y + k[1] * s); keep();
		});
		paint();
	})();

	/* labels on the graph: drag to move, click to change the words */
	function mark(r) { if (r === onLabel) return; onLabel = r; pointLabels.forEach(function (l) { l.el.classList.toggle('is-on', l.r === r); }); }   // the one whose corner dot stays (a finger cannot hover)
	/* the size after pulling the corner by (x, y): how far it went along the label's diagonal */
	function grown(q, x, y) { return Math.round(Math.max(8, Math.min(96, q.size * (1 + (x * q.w + y * q.h) / (q.w * q.w + q.h * q.h)))) * 2) / 2; }
	canvas.addEventListener('pointerdown', function () { mark(null); });
	labelBox.addEventListener('dblclick', function (e) { var h = e.target.closest('.g3-lh'); if (!h) return; var r = rowById(h.parentNode.dataset.id); r.lz = 0; syncLabels(); requestRender(); saveSoon(); });
	var typing = null, labDrag = null;
	labelBox.addEventListener('pointerdown', function (e) {
		var el = e.target.closest('.g3-label--eq'), l = el && pointLabels.filter(function (q) { return q.el === el; })[0]; if (!l || e.button > 0) return; e.preventDefault(); try { labelBox.setPointerCapture(e.pointerId); } catch (x) {}
		if (l.sx == null) draw(); if (l.sx == null) return;   // touched before it was drawn
		labDrag = { r: l.r, x: e.clientX, y: e.clientY, dx: l.sx - l.ax, dy: l.sy - l.ay, moved: false, size: e.target.closest('.g3-lh') ? l.size : 0, w: l.w, h: l.h }; mark(l.r); hideHover();
	});
	labelBox.addEventListener('pointermove', function (e) {
		var d = labDrag; if (!d) return; var mx = e.clientX - d.x, my = e.clientY - d.y, u = Math.min(W, H) / 100; if (!d.moved && Math.hypot(mx, my) < 4) return; d.moved = true;
		if (d.size) { var z = d.r.lz = grown(d, mx, my); z = z / d.size - 1; mx = d.w * z / 2; my = d.h * z / 2; syncLabels(); }   // its top left corner stays where it is
		d.r.lab = 1; d.r.lx = +((d.dx + mx) / u).toFixed(2); d.r.ly = +((d.dy + my) / u).toFixed(2); requestRender();
	});
	function labUp(e) { var d = labDrag; if (!d) return; labDrag = null; if (d.moved) saveSoon(); else if (e.type === 'pointerup' && !d.size) typeLabel(d.r); }
	labelBox.addEventListener('pointerup', labUp); labelBox.addEventListener('pointercancel', labUp);
	function placeType() { var l = pointLabels.filter(function (q) { return q.r === typing; })[0], t = $('g3-type'); if (!l) return; var w = Math.min(W - 8, 260); t.style.width = w + 'px'; t.style.left = Math.max(4, Math.min(W - w - 4, l.sx - w / 2)) + 'px'; t.style.top = Math.max(4, Math.min(H - 44, l.sy - 20)) + 'px'; }
	function typeLabel(r) { typing = r; var t = $('g3-type'); t.value = r.lt || labText(r).t; t.hidden = false; placeType(); setTimeout(function () { t.focus({ preventScroll: true }); t.select(); }, 0); }
	function typeEnd(keep) {
		var r = typing, t = $('g3-type'); if (!r) return; typing = null; t.hidden = true;
		if (keep) { var v = t.value.trim(), was = r.lt; r.lt = ''; if (!v) r.lab = 0; else if (v !== labText(r).t) r.lt = v; if (r.lt !== was || !v) { var el = rowEl(r); if (el) el.querySelector('.g3-ltext').value = r.lt; paintOpts(r); fmtPaint(); saveSoon(); } }
		syncLabels(); requestRender();
	}
	$('g3-type').addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); typeEnd(true); } else if (e.key === 'Escape') { e.preventDefault(); typeEnd(false); } });
	$('g3-type').addEventListener('blur', function () { typeEnd(true); });

	/* your own words on the picture, mes.fm/3d to begin with (main_js/graph-mark.js) */
	var picText = window.MESMark ? MESMark.make({ stage: $('g3-stage'), text: 'mes.fm/3d', say: toast, get: function () { return St; }, set: setMark }) : null;
	function setMark(o, done) { St = G3.styleOf(Object.assign({}, St, o)); if (done !== false) { fmtPaint(); saveSoon(); } }
	if (window.MESColors) MESColors.attach(panel, 'input[data-k=mc]', { home: layoutEl, first: ['#e11d48'].concat(G3.PALETTE) });
	/* Format: how the whole graph looks */
	var LOOKS = [['Normal', {}], ['Presentation', { ax: 4, fs: 18, b: 1, cw: 2, ls: 24, ac: 1, fl: 1 }], ['Textbook', { tr: 20, ax: 2, fs: 13, gl: 35 }], ['Colourful', { tr: 45, ax: 3, fs: 13, b: 1, ac: 1, fl: 1, gl: 70 }]], WORDS = ['ti', 'xn', 'yn', 'zn', 'pa', 'al', 'nm', 'nu', 'an', 'lv', 'lc', 'lf', 'mk', 'mt', 'ms', 'mx', 'my', 'mc'];   // WORDS: what a look leaves as it is
	function sl(k, name, st) { var d = G3.STYLE[k]; return '<label class="g3-sl">' + name + '<input type="range" data-k="' + k + '" min="' + d[1] + '" max="' + d[2] + '" step="' + st + '"><output></output></label>'; }
	function ck(k, name) { return '<label class="g3-ck"><input type="checkbox" data-k="' + k + '"> ' + name + '</label>'; }
	function tx(k, name, ph) { return '<label class="g3-tx">' + name + '<input type="text" data-k="' + k + '" maxlength="120" placeholder="' + ph + '"></label>'; }
	function sw(k, name) { return '<label class="g3-ck"><input type="checkbox" data-opt="' + k + '"> ' + name + '</label>'; }
	$('g3-fmt').onclick = function () {
		if (!openPanel('fmt', 'Format', '<div class="g3-looks">' + LOOKS.map(function (l, i) { return '<button type="button" data-look="' + i + '">' + l[0] + '</button>'; }).join('') + '</div>' +
			'<h4>Surfaces</h4>' + sl('tr', 'Transparency', 5) + sl('gn', 'Number of lines', 2) + sl('gl', 'Line strength', 5) + '<label class="g3-ck"><input type="checkbox" data-bar="1"> Keep these sliders on the graph</label>' + sl('cw', 'Curves', 0.25) + '<h4>Level curves</h4><label class="g3-ck"><input type="checkbox" data-k="lv"> Show</label>' + sl('lc', 'How many', 1) + sl('lf', 'Lift', 1) + '<p class="g3-small">&#9881; beside an equation changes only that one.</p>' +
			'<h4>Labels</h4><label class="g3-ck"><input type="checkbox" data-all="1"> Label every equation</label>' + sl('ls', 'Label size', 1) + '<p class="g3-small">Drag a label to move it, its corner dot to resize it (double-click the dot: normal size), click it to change the words.</p>' +
			'<h4>Show</h4>' + sw('box', 'Box around the graph') + sw('grid', 'Grid on the xy plane') + ck('al', 'Axis lines') + ck('nm', 'Names of the axes') + ck('nu', 'Numbers') + '<label class="g3-ck"><input type="checkbox" data-pin="1"> &ldquo;Value at a point&rdquo; in the list</label>' +
			'<h4>Axes</h4>' + sl('ax', 'Thickness', 0.5) + ck('ac', 'Colours: x red, y green, z blue') + ck('ar', 'Arrows at the ends') + ck('an', 'Names from the equation: P(L, K) gives L, K, P') + tx('xn', 'Name of x', 'x') + tx('yn', 'Name of y', 'y') + tx('zn', 'Name of z', 'z') +
			'<h4>Numbers</h4>' + sl('fs', 'Size', 1) + ck('b', 'Bold') +
			'<h4>Background</h4>' + seg('pa', [[0, 'Like the page'], [1, 'White'], [2, 'Dark']]) + ck('fl', 'Shade the floor (z = 0)') +
			(picText ? picText.fields(ck, tx, sl) : '') + '<h4>More</h4>' + tx('ti', 'Title', 'over the graph') + '<div class="g3-acts"><button type="button" class="tu-btn tu-btn--ghost g3-reset" data-reset="1">Reset to defaults</button></div><p class="g3-small">Your equations, colours and labels stay.</p>')) return;
		fmtPaint();
	};
	function labelable() { return rows.filter(function (r) { return r.text.trim() && r.desc && /^(surface|psurface|implicit|curve|point)$/.test(r.desc.kind); }); }
	function fmtPaint() {
		if (picText) picText.paint();
		trPaint(); if (openP !== 'fmt') return;
		Array.prototype.forEach.call(panel.querySelectorAll('input[data-k]'), function (i) { var v = St[i.dataset.k]; if (i.type === 'checkbox') i.checked = !!v; else if (i.type === 'color') picText.show(panel); else if (document.activeElement !== i || i.type === 'range') i.value = v; if (i.type === 'range') i.nextElementSibling.textContent = v + (/^(tr|gl|lf)$/.test(i.dataset.k) ? '%' : i.dataset.k === 'cw' ? '×' : ''); });
		Array.prototype.forEach.call(panel.querySelectorAll('.g3-seg'), function (g) { Array.prototype.forEach.call(g.children, function (b) { b.setAttribute('aria-pressed', String(+b.dataset.v === St[g.dataset.k])); }); });
		['xn', 'yn', 'zn'].forEach(function (k, i) { panel.querySelector('[data-k=' + k + ']').placeholder = St.an && autoN ? autoN[i] : 'xyz'[i]; });
		['box', 'grid'].forEach(function (k) { panel.querySelector('[data-opt=' + k + ']').checked = opts[k]; }); panel.querySelector('[data-bar]').checked = trShown; panel.querySelector('[data-pin]').checked = !pinHidden; var l = labelable(), a = panel.querySelector('[data-all]'), n = l.filter(labOn).length; a.checked = n > 0 && n === l.length; a.indeterminate = n > 0 && n < l.length;
		Array.prototype.forEach.call(panel.querySelectorAll('[data-look]'), function (b) { var s = G3.styleOf(LOOKS[+b.dataset.look][1]); b.setAttribute('aria-pressed', String(Object.keys(s).every(function (k) { return WORDS.indexOf(k) >= 0 || s[k] === St[k]; }))); });
	}
	function styled(o) { var cw = St.cw, gn = St.gn; St = G3.styleOf(o); axPaint(); rows.forEach(paintOpts); fmtPaint(); if (T) { buildHelpers(); rows.forEach(function (r) { restyle(r, true); }); if (cw !== St.cw || gn !== St.gn) scheduleBuild(false); } requestRender(); saveSoon(); }
	function withK(k, v) { var o = Object.assign({}, St); o[k] = v; return o; }
	panel.addEventListener('input', function (e) {
		var i = e.target; if (openP !== 'fmt') return; var mv = picText && picText.value(i); if (mv) { setMark(mv); return; }
		if (i.dataset.opt) { opts[i.dataset.opt] = i.checked; paintToggles(); buildHelpers(); saveSoon(); return; }
		if (i.dataset.pin) { hidePin(!i.checked); if (i.checked) $('g3-probe').open = true; return; }
		if (i.dataset.bar) { setTrBar(i.checked); return; }
		if (i.dataset.all) { labelable().forEach(function (r) { r.lab = i.checked ? 1 : 0; if (!r.lab) { r.lx = r.ly = null; r.lz = 0; } }); rows.forEach(paintOpts); fmtPaint(); syncLabels(); requestRender(); saveSoon(); return; }
		if (i.dataset.k === 'lv') setLv(i.checked); else if (i.dataset.k === 'lf') { lvPlay = false; setLift(+i.value); fmtPaint(); saveSoon(); } else if (i.dataset.k === 'tr') setTr(+i.value); else if (/^g[ln]$/.test(i.dataset.k)) setLines(i.dataset.k, +i.value); else if (i.dataset.k) styled(withK(i.dataset.k, i.type === 'checkbox' ? +i.checked : i.value));
	});
	panel.addEventListener('click', function (e) {
		var b = e.target.closest('button'); if (!b || openP !== 'fmt') return;
		if (b.dataset.reset) { if (saveTimer) saveNow(); rows.forEach(function (r) { r.style = 's'; r.wire = -1; r.op = null; r.lz = 0; }); opts.box = opts.grid = true; paintToggles(); if (!trShown) setTrBar(true); styled({ mt: St.mt, mc: St.mc }); toast('Back to the default look. Undo brings yours back.'); return; }
		if (b.dataset.look) { var o = Object.assign({}, LOOKS[+b.dataset.look][1]); WORDS.forEach(function (k) { o[k] = St[k]; }); styled(o); }
		else if (b.dataset.v) styled(withK(b.parentNode.dataset.k, +b.dataset.v));
	});

	/* Picture: what it will look like, before it is saved. The scene is drawn anew at the size asked for (never a stretched copy). */
	var pic = { size: 'as', bg: 'page', eq: false, x: 1 }, picUrl = '', picBlob = null, clear = false; try { pic = Object.assign(pic, JSON.parse(localStorage.getItem('mes-graph3d:pic') || '{}')); } catch (e) {}
	var SIZES = { as: ['As on the screen', 0, 0], wide: ['Slide 16:9', 1920, 1080], square: ['Square', 1080, 1080], page: ['Document 4:3', 1600, 1200], tall: ['Phone 9:16', 1080, 1920] };
	function eqRows() { return rows.filter(function (r) { return r.show && !r.err && r.desc && !/^(empty|error|param|def)$/.test(r.desc.kind); }); }
	function inkOf(o) { return o.bg === 'dark' || o.bg === 'page' && isDark() ? '#e8e8ea' : '#1b1b1b'; }
	/* the typeset equations have to be made before the picture, which is drawn in one go */
	function eqReady(o) {
		if (!window.MESEq) return Promise.resolve(); var ink = inkOf(o), dk = ink === '#e8e8ea', L2 = o.eq ? eqRows().map(function (r) { return MESEq.image(r.text, { fns: env.userFns, color: ink }); }) : [];
		labRows().forEach(function (r) { var w = labText(r); if (w.m) L2.push(MESEq.image(w.t, { fns: env.userFns, color: dk && (r.color === '#1b1b1b' || r.color === '#000000') ? '#e8e8ea' : r.color })); }); return Promise.all(L2);
	}
	function picture(o) {
		var z = SIZES[o.size] || SIZES.as, w = z[1] || W * 2, h = z[2] || H * 2, k = z[1] ? Math.min(w, h) / 620 : 2, gl = renderer.getContext(), most = Math.min(8000, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), gl.getParameter(gl.MAX_TEXTURE_SIZE)), m = Math.min(o.x || 1, most / Math.max(w, h));
		var cv = document.createElement('canvas'), keep = { W: W, H: H, pr: renderer.getPixelRatio(), dist: cam.dist, dot: hoverDot.visible }, ctx = cv.getContext('2d'); cv.width = Math.round(w * m); cv.height = Math.round(h * m);
		var share = cam.dist ? cam.dist / fitDist() : 0;
		function look() { buildHelpers(); rows.forEach(function (r) { restyle(r, true); }); }
		rebuildAll(false);   // what was typed a moment ago is in it
		try {
			asDark = o.bg === 'page' ? null : o.bg === 'dark'; clear = o.bg === 'none'; hoverDot.visible = false; W = w / k; H = h / k;
			renderer.setPixelRatio(1); renderer.setSize(cv.width, cv.height, false); camera.aspect = W / H; camera.updateProjectionMatrix(); if (share) cam.dist = fitDist() * share;
			look(); draw(); ctx.drawImage(canvas, 0, 0, cv.width, cv.height);   // in the same task, so the WebGL buffer is still there
			ctx.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0); ctx.textBaseline = 'middle'; var dk = isDark();
			ctx.textAlign = 'center';
			labels.concat(pointLabels).forEach(function (l) {
				if (l.el.style.visibility === 'hidden' || l.sx == null) return;
				if (l.eq && !clear) { ctx.globalAlpha = 0.85; ctx.fillStyle = colors().bg; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(l.sx - l.w / 2, l.sy - l.h / 2, l.w, l.h, 6); else ctx.rect(l.sx - l.w / 2, l.sy - l.h / 2, l.w, l.h); ctx.fill(); ctx.globalAlpha = 1; }
				if (l.im) { var iw = l.im.w * l.size * 1.12, ih = l.im.h * l.size * 1.12; ctx.drawImage(l.im.img, l.sx - iw / 2, l.sy - ih / 2, iw, ih); return; }
				ctx.font = l.font; ctx.fillStyle = l.color; ctx.fillText(l.el.textContent, l.sx, l.sy);
			});
			if (o.eq) list(dk);
			if (picText) picText.draw(ctx, W, H);
		} finally {
			asDark = null; clear = false; W = keep.W; H = keep.H; cam.dist = keep.dist; hoverDot.visible = keep.dot; renderer.setPixelRatio(keep.pr); renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); look(); draw();
		}
		return cv;
		function list(dk) {   // the equations in a corner, each with its colour
			var sz = 15, y = St.ti ? Math.max(17, St.fs + 7) * 1.7 : 10, L2 = eqRows().map(function (r) { var im = window.MESEq && MESEq.imageOf(r.text, { color: inkOf(o) }); ctx.font = sz + 'px ui-monospace, Menlo, Consolas, monospace'; var s = im ? Math.min(sz * 1.15, (W - 70) / im.w) : sz; return { r: r, im: im, s: s, w: im ? im.w * s : ctx.measureText(r.text).width, h: Math.max(sz * 1.75, im ? im.h * s + 10 : 0) }; }); if (!L2.length) return;
			var bw = Math.max.apply(0, L2.map(function (l) { return l.w; })) + 42, bh = L2.reduce(function (a, l) { return a + l.h; }, 8);
			ctx.globalAlpha = 0.9; ctx.fillStyle = dk ? '#161618' : '#ffffff'; ctx.fillRect(10, y, bw, bh); ctx.globalAlpha = 1; ctx.strokeStyle = dk ? '#4a4a54' : '#cdd2d9'; ctx.lineWidth = 1; ctx.strokeRect(10, y, bw, bh); y += 4; ctx.textAlign = 'left';
			L2.forEach(function (l) { var mid = y + l.h / 2; ctx.fillStyle = inkColor(l.r.color); ctx.beginPath(); ctx.arc(25, mid, 5.5, 0, 7); ctx.fill(); ctx.fillStyle = dk ? '#e8e8ea' : '#1b1b1b'; if (l.im) ctx.drawImage(l.im.img, 40, mid - l.im.h * l.s / 2, l.w, l.im.h * l.s); else ctx.fillText(l.r.text, 40, mid); y += l.h; });
		}
	}
	function fileName(ext) { var r = rows.filter(function (q) { return q.text.trim(); })[0], n = (St.ti || (r && r.text) || 'graph').replace(/[^\p{L}\p{N}=+.\-]+/gu, ' ').trim().slice(0, 50); return 'Graph ' + (n || 'picture') + '.' + ext; }
	function save(b, name) { var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); document.body.removeChild(a); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000); }
	var picNo = 0;
	function picPaint() {
		Array.prototype.forEach.call(panel.querySelectorAll('.g3-seg'), function (g) { Array.prototype.forEach.call(g.children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.v === String(pic[g.dataset.k]))); }); }); panel.querySelector('[data-eq]').checked = pic.eq;
		var im = panel.querySelector('img'), my = ++picNo; try { localStorage.setItem('mes-graph3d:pic', JSON.stringify(pic)); } catch (e) {}
		picBlob = null; eqReady(pic).then(function () {
		if (openP !== 'png' || my !== picNo) return; var cv = picture(pic);
		panel.querySelector('.g3-dim').textContent = cv.width + ' × ' + cv.height + ' pixels'; panel.querySelector('.g3-prev').classList.toggle('is-clear', pic.bg === 'none');
		cv.toBlob(function (b) { if (openP !== 'png' || my !== picNo || !b) return; picBlob = b; if (picUrl) URL.revokeObjectURL(picUrl); im.src = picUrl = URL.createObjectURL(b); panel.querySelector('.g3-dim').textContent = cv.width + ' × ' + cv.height + ' pixels, ' + (b.size > 1e6 ? (b.size / 1048576).toFixed(1) + ' MB' : Math.round(b.size / 1024) + ' KB'); }, 'image/png');
		});
	}
	function canShareFile() { try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['a'], 'a.png', { type: 'image/png' })] })); } catch (e) { return false; } }
	function shareFile() { var f = new File([picBlob], fileName('png'), { type: 'image/png' }); navigator.share({ files: [f] }).catch(function (e) { if (e && e.name !== 'AbortError') toast('Could not open the share menu'); }); }
	$('g3-png').onclick = function () {
		if (!T || !renderer) { toast('The 3D graph is not ready yet'); return; }
		if (!openPanel('png', 'Picture of the graph', '<div class="g3-prev"><img alt="Preview of the picture"></div><p class="g3-small g3-dim"></p>' +
			'<div class="g3-pset"><h4>Shape</h4>' + seg('size', Object.keys(SIZES).map(function (k) { return [k, SIZES[k][0]]; })) + '<h4>Background</h4>' + seg('bg', [['page', 'As shown'], ['white', 'White'], ['dark', 'Dark'], ['none', 'None']]) + '<h4>Sharpness</h4>' + seg('x', [[1, 'Normal'], [2, 'High'], [4, 'For print']]) +
			'<label class="g3-ck"><input type="checkbox" data-eq="1"> List the equations in the corner</label></div>' +
			'<div class="g3-acts"><button type="button" class="tu-btn tu-btn--primary" data-a="save">Download PNG</button><button type="button" class="tu-btn" data-a="copy">Copy picture</button>' + (canShareFile() ? '<button type="button" class="tu-btn" data-a="share">Share&hellip;</button>' : '') + '<button type="button" class="tu-btn" data-a="fmt">Change the look&hellip;</button></div>')) return;
		picPaint();
		panel.querySelector('.g3-pset').onclick = function (e) { var b = e.target.closest('[data-v]'); if (!b) return; var k = b.parentNode.dataset.k; pic[k] = k === 'x' ? +b.dataset.v : b.dataset.v; picPaint(); };
		panel.querySelector('[data-eq]').onchange = function () { pic.eq = this.checked; picPaint(); };
		panel.querySelector('.g3-acts').onclick = function (e) {
			var a = e.target.dataset.a; if (!a) return; if (a === 'fmt') { $('g3-fmt').onclick(); return; } if (!picBlob) { toast('One moment'); return; }
			if (a === 'save') { save(picBlob, fileName('png')); toast('Picture saved'); } else if (a === 'share') shareFile();
			else if (navigator.clipboard && window.ClipboardItem) navigator.clipboard.write([new ClipboardItem({ 'image/png': picBlob })]).then(function () { toast('Picture copied'); }, function () { toast('This browser does not allow it. Use Download.'); }); else toast('This browser cannot copy pictures. Use Download.');
		};
	};

	/* Share: the address is there to see, and already copied */
	$('g3-link').onclick = function () {
		var u = link();
		if (!openPanel('link', 'Share this graph', '<p class="g3-done" role="status"></p><textarea class="g3-url" rows="3" readonly aria-label="Link to this graph" spellcheck="false"></textarea>' +
			'<div class="g3-acts"><button type="button" class="tu-btn tu-btn--primary" data-a="copy">Copy link</button>' + (navigator.share ? '<button type="button" class="tu-btn" data-a="share">Share&hellip;</button>' : '') + '<a class="tu-btn" target="_blank" rel="noopener" href="' + esc(u) + '">Open it</a><button type="button" class="tu-btn" data-a="png">Picture instead&hellip;</button></div>' +
			'<p class="g3-small">The link holds the whole graph: equations, colours, labels, sliders, the box, the look and the way you turned it. Nothing is stored on a server, and whoever opens it can change their own copy.</p>')) return;
		var t = panel.querySelector('.g3-url'), d = panel.querySelector('.g3-done'); t.value = u; t.onclick = function () { t.select(); };
		function cp() { copyText(u).then(function () { d.textContent = '✓ Link copied. Paste it anywhere.'; d.className = 'g3-done is-ok'; }, function () { d.textContent = 'Here is the link. Select it and copy.'; d.className = 'g3-done'; t.focus(); t.select(); }); }
		cp(); panel.querySelector('.g3-acts').onclick = function (e) { var a = e.target.dataset.a; if (a === 'copy') cp(); else if (a === 'png') $('g3-png').onclick(); else if (a === 'share') navigator.share({ title: St.ti || '3D graph', url: u }).catch(function () {}); };
	};
	function copyText(text) {
		function old() { return new Promise(function (ok, no) { var ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0'; layoutEl.appendChild(ta); ta.select(); var y = false; try { y = document.execCommand('copy'); } catch (e) {} layoutEl.removeChild(ta); if (y) ok(); else no(); }); }
		return navigator.clipboard && window.isSecureContext ? navigator.clipboard.writeText(text).catch(old) : old();
	}

	/* My graphs: kept in this browser under a name */
	var MINE = 'mes-graph3d:saved';
	function mine() { try { var l = JSON.parse(localStorage.getItem(MINE) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
	function setMine(l) { try { localStorage.setItem(MINE, JSON.stringify(l)); return true; } catch (e) { toast('The browser has no room left'); return false; } }
	$('g3-mine').onclick = function () {
		if (!openPanel('mine', 'My graphs', '<form class="g3-new"><input type="text" maxlength="80" aria-label="Name" placeholder="Name of this graph"><button class="tu-btn tu-btn--primary">Save</button></form><input type="search" class="g3-find" placeholder="Search" aria-label="Search my graphs" hidden><div class="g3-list"></div><p class="g3-small">Saved in this browser on this device. To have a graph somewhere else, use Share.</p>')) return;
		var inp = panel.querySelector('.g3-new input'), find = panel.querySelector('.g3-find'), box = panel.querySelector('.g3-list'), first = rows.filter(function (r) { return r.text.trim(); })[0];
		inp.value = St.ti || (first ? first.text : ''); find.oninput = list; list();
		function list() {
			var l = mine(), q = find.value.trim().toLowerCase(); find.hidden = l.length < 10;
			box.innerHTML = l.map(function (g, i) { return q && (g.n + ' ' + g.s.r.map(function (r) { return r[0]; }).join(' ')).toLowerCase().indexOf(q) < 0 ? '' : '<div class="g3-item"><button type="button" class="g3-open" data-i="' + i + '">' + (/^data:image\/(webp|png|jpeg);base64,[\w+\/=]+$/.test(g.t || '') ? '<img alt="" src="' + g.t + '">' : '') + '<span><b>' + esc(g.n) + '</b><small>' + esc(g.s.r.map(function (r) { return r[0]; }).filter(Boolean).join(', ').slice(0, 90)) + '</small></span></button><button type="button" class="g3-ibtn" data-rm="' + i + '" aria-label="Delete ' + esc(g.n) + '" title="Delete">&#10005;</button></div>'; }).join('') || '<p class="g3-small">' + (l.length ? 'Nothing found.' : 'Nothing saved yet.') + '</p>';
		}
		panel.querySelector('.g3-new').onsubmit = function (e) {
			e.preventDefault(); var n = inp.value.trim() || 'Graph', l = mine().filter(function (g) { return g.n !== n; }), big = T && renderer ? picture({ size: 'as', bg: 'page', x: 0.5 }) : null, th = document.createElement('canvas'); if (big) { th.width = 160; th.height = Math.round(160 * big.height / big.width); th.getContext('2d').drawImage(big, 0, 0, th.width, th.height); }
			l.unshift({ n: n, t: big ? th.toDataURL('image/jpeg', 0.7) : '', s: snapshot(), d: Date.now() }); if (setMine(l)) { toast('Saved: ' + n); list(); }
		};
		var gone = null;
		box.onclick = function (e) {
			var b = e.target.closest('button'); if (!b) return; var l = mine();
			if (b.dataset.rm) { var g = l.splice(+b.dataset.rm, 1)[0]; gone = [+b.dataset.rm, g]; setMine(l); list(); box.insertAdjacentHTML('afterbegin', '<p class="g3-small">Deleted "' + esc(g.n) + '". <button type="button" class="g3-undel">Undo</button></p>'); }
			else if (b.className === 'g3-undel') { if (gone) { l.splice(gone[0], 0, gone[1]); gone = null; setMine(l); } list(); }
			else if (l[+b.dataset.i]) { show(l[+b.dataset.i].s); saveNow(); closePanel(); }
		};
	};
	/* Fill window: cover the whole browser window (not the Fullscreen API), Esc leaves */
	var sideBefore = false;
	function setSide(hide, keep) {
		if (keep) { try { localStorage.setItem('mes-graph3d:noside', hide ? '1' : '0'); } catch (e) {} }
		layoutEl.classList.toggle('g3-noside', hide);
		setTimeout(function () { setTimeout(function () { resize(); }, 60); }, 40);
	}
	/* Hide sits on top of the list, Show at the same side of the bar over the graph */
	$('g3-sidebtn').addEventListener('click', function () { setSide(false, !document.body.classList.contains('g3-win')); if (!document.body.classList.contains('g3-win') && $('g3-side').getBoundingClientRect().top > window.innerHeight - 160) $('g3-side').scrollIntoView({ behavior: 'smooth', block: 'center' });   // it is under the graph on a narrow page
		$('g3-hide').focus({ preventScroll: true }); });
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
	/* the bar under the graph. Filled window: the part of the height the equations get (--g3-sh, kept as :sh). On the page: the height of the graph (--g3-uh, kept as :uh). */
	(function () {
		var g = $('g3-vgrip'), side = $('g3-side'), stg = $('g3-stage'), KEY = 'mes-graph3d:', d = null;
		function win() { return document.body.classList.contains('g3-win'); }
		function set(w, v, save) {
			if (w) { if (v != null) v = Math.max(15, Math.min(80, v)); layoutEl.classList.toggle('g3-sized', v != null); if (v == null) layoutEl.style.removeProperty('--g3-sh'); else layoutEl.style.setProperty('--g3-sh', v.toFixed(1) + '%'); }
			else { if (v != null) v = Math.max(200, Math.min(2000, v)); if (v == null) layoutEl.style.removeProperty('--g3-uh'); else layoutEl.style.setProperty('--g3-uh', 'min(' + Math.round(v) + 'px,94vh)'); }   // never the whole screen: the page has to stay scrollable
			if (save) { try { if (v == null) localStorage.removeItem(KEY + (w ? 'sh' : 'uh')); else localStorage.setItem(KEY + (w ? 'sh' : 'uh'), v.toFixed(1)); } catch (e) {} }
		}
		function cur(w) { return w ? side.offsetHeight / layoutEl.clientHeight * 100 : stg.offsetHeight; }
		function by(w, from, dy, save) { set(w, w ? from - dy / layoutEl.clientHeight * 100 : from + dy, save); }
		[true, false].forEach(function (w) { try { var v = parseFloat(localStorage.getItem(KEY + (w ? 'sh' : 'uh'))); if (v > 0) set(w, v); } catch (e) {} });
		g.addEventListener('pointerdown', function (e) { if (e.button > 0) return; e.preventDefault(); try { g.setPointerCapture(e.pointerId); } catch (x) {} d = { y: e.clientY + (win() ? 0 : window.scrollY), w: win(), from: cur(win()), moved: false }; g.classList.add('is-drag'); document.body.classList.add('g3-vdrag'); });
		g.addEventListener('pointermove', function (e) { if (!d) return; var dy = e.clientY + (d.w ? 0 : window.scrollY) - d.y; if (!d.moved && Math.abs(dy) < 3) return; d.moved = true; by(d.w, d.from, dy); });
		function end() { if (!d) return; var o = d; d = null; g.classList.remove('is-drag'); document.body.classList.remove('g3-vdrag'); if (o.moved) set(o.w, cur(o.w), true); }
		g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
		g.addEventListener('dblclick', function () { set(win(), null, true); });
		g.addEventListener('keydown', function (e) { var st = e.shiftKey ? 80 : 24; if (e.key === 'ArrowUp') by(win(), cur(win()), -st, true); else if (e.key === 'ArrowDown') by(win(), cur(win()), st, true); else if (e.key === 'Enter') set(win(), null, true); else return; e.preventDefault(); });
	})();
	function setWin(on) {
		document.body.classList.toggle('g3-win', on); $('g3-win').setAttribute('aria-pressed', String(on));
		if (on) { sideBefore = layoutEl.classList.contains('g3-noside'); setSide(true); } else setSide(sideBefore);
		$('g3-win').textContent = on ? 'Exit window' : 'Fill window'; if (on) window.scrollTo(0, 0);
		setTimeout(function () { setTimeout(function () { resize(); }, 60); }, 40);
	}
	$('g3-win').addEventListener('click', function () { setWin(!document.body.classList.contains('g3-win')); });
	document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && closeTop()) return; if (e.key === 'Escape' && document.body.classList.contains('g3-win') && !document.fullscreenElement) setWin(false); });
	$('g3-full').addEventListener('click', function () { if (document.fullscreenElement) document.exitFullscreen(); else if (stage.requestFullscreen) { closePanel(); stage.requestFullscreen(); } });
	document.addEventListener('fullscreenchange', function () { setTimeout(function () { resize(); }, 50); });
	if (window.ResizeObserver) new ResizeObserver(function () { resize(); }).observe(stage); else window.addEventListener('resize', function () { resize(); });
	// the site's moon button toggles body.dark-mode: recolour the background, grid and labels
	var wasDark = isDark();
	new MutationObserver(function () { if (isDark() === wasDark) return; wasDark = isDark(); if (T) { buildHelpers(); rows.forEach(function (r) { restyle(r, true); }); rebuildAll(false); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

	/* ---------- change pipeline ---------- */
	function changed() { compileAll(); axPaint(); rows.forEach(updateMsg); renderParams(false); scheduleBuild(false); saveSoon(); }
	function domChanged(busy) { layout(); if (T) { buildHelpers(); rows.forEach(function (r) { r.key = null; }); scheduleBuild(!!busy); } }

	/* "?": how to use it, the mouse, and keys that can be changed (main_js/graph-help.js) */
	function hit(id) { return function () { $(id).click(); }; }
	function view3(v) { return function () { document.querySelector('.g3-toolbar [data-view=' + v + ']').click(); }; }
	function out(f) { return function () { if (document.fullscreenElement === stage) document.exitFullscreen().then(function () { setTimeout(f, 60); }); else f(); }; }   // full screen is the picture alone: panels need the page
	if (window.MESHelp) MESHelp.make({ store: 'mes-graph3d:keys', name: 'the 3D graph', buttons: [$('g3-help'), $('g3-help2')], home: function () { return document.fullscreenElement || layoutEl; }, onopen: closePanel,
		how: ['<b>Type an equation</b> such as z = x^2 - y^2, or pick one under Examples. <b>+ Add</b> puts another one on the same graph.', '<b>Look around:</b> drag the graph to turn it, scroll to come closer.', '<b>Read a point:</b> click the surface. Its x, y and z show under "Value at a point".', '<b>Show more or less of the surface</b> with the bars under "Graphed region".', '<b>Level curves</b> draws the curves f(x, y) = k on the floor and lifts them up to the surface.', '<b>Change how it looks:</b> the &#9881; beside an equation is for that one, <b>Format</b> is for the whole graph.', '<b>Keep or share it:</b> Picture, Share link and My graphs.'],
		mouse: function () { var a = 'come closer or go further away', b = 'show more or less of the surface'; return [['Drag', 'turn the graph'], ['Right-drag', 'move the picture'], ['Scroll', rz ? b : a], ['Shift + scroll', rz ? a : b], ['Shift + hold wheel, drag', 'slide the surface through the region'], ['Alt + drag', 'the same, without a wheel'], ['Click', 'keep a point of the surface'], ['One finger', 'turn the graph'], ['Two fingers', 'move and zoom']]; },
		swap: { text: function () { return rz ? 'Make scrolling come closer instead' : 'Make scrolling change the region instead'; }, run: function () { setRz(!rz); } },
		acts: [
		['home', 'Back to the normal view', 'View', ['0', 'H'], hit('g3-home')], ['in', 'Zoom in', 'View', ['+'], function () { zoomBy(0.85); }, 1], ['out', 'Zoom out', 'View', ['-'], function () { zoomBy(1 / 0.85); }, 1],
		['top', 'From above', 'View', ['1'], view3('top')], ['front', 'From the front', 'View', ['2'], view3('front')], ['side', 'From the side', 'View', ['3'], view3('side')], ['iso', 'Isometric', 'View', ['4'], view3('iso')], ['spin', 'Spin on or off', 'View', ['R'], hit('g3-spin')],
		['win', 'Fill the window', 'View', ['W'], out(hit('g3-win'))], ['full', 'Full screen', 'View', ['F'], hit('g3-full')],
		['add', 'New equation', 'Equations', ['N'], out(function () { if ($('g3-sidebtn').offsetParent) $('g3-sidebtn').click(); $('g3-add').click(); })], ['list', 'Show or hide the equations list', 'Equations', ['L'], out(function () { $($('g3-sidebtn').offsetParent ? 'g3-sidebtn' : 'g3-hide').click(); })],
		['box', 'Box or axes', 'Graph', ['B'], hit('g3-box')], ['grid', 'Grid on the floor', 'Graph', ['G'], hit('g3-grid')], ['lv', 'Level curves', 'Graph', ['C'], hit('g3-lv')], ['lift', 'Lift the level curves, or stop', 'Graph', ['V'], function () { if (St.lv) playLift(); else setLv(true); }], ['deg', 'Degrees or radians', 'Graph', ['D'], hit('g3-deg')], ['text', 'Show or hide your text on the picture', 'Graph', ['T'], function () { setMark({ mk: St.mk ? 0 : 1 }); }],
		['fmt', 'Format', 'Panels', ['O'], out(hit('g3-fmt'))], ['mine', 'My graphs', 'Panels', ['M'], out(hit('g3-mine'))], ['png', 'Picture', 'Panels', ['P'], out(hit('g3-png'))], ['link', 'Share link', 'Panels', ['K'], out(hit('g3-link'))], ['help', 'This list', 'Panels', ['?'], null]],
		fixed: [['Arrow keys', 'turn the graph (click it first)'], ['Ctrl+Z', 'undo'], ['Ctrl+Y', 'redo'], ['Esc', 'close a panel, then leave the filled window']] });

	/* ---------- start-up ---------- */
	var q = new URLSearchParams(location.search), s = null, own = G3.decodeLink(location.search);
	if (q.get('s')) s = decode(q.get('s'));
	else if (q.getAll('f').length) s = { r: q.getAll('f').map(function (t) { return [t.slice(0, 500)]; }) };
	else { try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; } }
	if (own) openLink(own); else if (s && s.r && s.r.length) restore(s); else DEFAULT_ROWS.forEach(function (t) { addRow(t); });
	activeId = rows[0].id; setDeg(); paintToggles(); layout(); renderDom();
	renderRows(); compileAll(); axPaint(); rows.forEach(updateMsg); renderParams(true);
	// ?ex=spherical-harmonic opens a built-in example by (part of) its name
	if (q.get('ex')) { var exk = q.get('ex').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(), exm = EXAMPLES.filter(function (e) { return e[0].toLowerCase().replace(/[^a-z0-9]+/g, ' ').indexOf(exk) >= 0; })[0]; if (exm) loadExample(exm); }
	trPaint(); pinPrefs(); saveNow();
	window.MESGraph3 = { get rows() { return rows; }, get cam() { return cam; }, get dom() { return dom; }, get pin() { return pin; }, lift: setLift, get levels() { return lvl; }, zoom: zoomBy, pinAt: pinAt, get style() { return St; }, get labels() { return pointLabels; }, get blend() { return blend; }, sort: function () { sortedAt = ''; sortBlend(); }, link: link, picture: picture, eqReady: eqReady, draw: function () { rebuildAll(false); draw(); }, ready: function () { return !!renderer; } };   // tests: requestAnimationFrame sleeps in a hidden pane
	// three.js is only fetched once the page is interactive
	(window.requestIdleCallback || function (f) { return setTimeout(f, 1); })(boot, { timeout: 700 });
})();
