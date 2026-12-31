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
