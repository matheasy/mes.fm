/* MES Math: reads an expression the way one tool writes it and writes it the way another tool reads it. No page, no storage: tested in node (test-math.mjs).
   Every tool has its own small language: log is base 10 in the calculator and the graphs but natural in the CAS (SymPy), sin counts degrees in a calculator
   set to Deg, "sin 2x" takes the whole 2x in the CAS but only the 2 in the graphs, sin^2(x) is unknown to the calculator, 4.7k = 4700 only in the calculator ...
   MM.convert(text, from, to, opt) -> {rows: ["..."], vars: ["x"], trig: true, note: "", error: ""}.   from / to: "calc" | "cas" | "g2" | "g3" | "fn" (fn = derivative and integral: one function)
   opt.deg / opt.toDeg: does the sender / the receiver count angles in degrees */
var MM = (function () {
	"use strict";
	var FN = { sin: 1, cos: 1, tan: 1, sec: 1, csc: 1, cot: 1, asin: 1, acos: 1, atan: 1, sinh: 1, cosh: 1, tanh: 1, asinh: 1, acosh: 1, atanh: 1, sqrt: 1, cbrt: 1, abs: 1, ln: 1, log: 2, log2: 1, log10: 1, exp: 1, floor: 1, ceil: 1, round: 2, trunc: 1, sign: 1, min: 9, max: 9, mod: 2, root: 2, fact: 1,
		gcd: 9, lcm: 9, ncr: 2, npr: 2, erf: 1, erfc: 1, gamma: 1, lambertw: 2, si: 1, ci: 1, ei: 1, li: 1, fresnels: 1, fresnelc: 1, heaviside: 1, re: 1, im: 1, arg: 1, conjugate: 1, ylm: 4, legendre: 3, atan2: 2 };
	var ALIAS = { arcsin: "asin", arccos: "acos", arctan: "atan", arcsinh: "asinh", arccosh: "acosh", arctanh: "atanh", ceiling: "ceil", sgn: "sign", factorial: "fact", nthroot: "root", integer: "floor" };
	var TRIG = { sin: 1, cos: 1, tan: 1, sec: 1, csc: 1, cot: 1 }, ARC = { asin: 1, acos: 1, atan: 1 };
	var GRAPH = "sin cos tan sec csc cot asin acos atan sinh cosh tanh sqrt cbrt abs ln log log2 log10 exp floor ceil round trunc sign min max mod root fact ylm legendre".split(" ");
	var CALC = "sin cos tan asin acos atan sinh cosh tanh sqrt cbrt abs ln log log2 exp floor ceil trunc round sign min max gcd lcm ncr npr fact".split(" ");
	var CONST = { pi: 1, tau: 1, phi: 1, e: 1, oo: 1, inf: 1, infinity: 1 };
	var GREEK = { "α": "alpha", "β": "beta", "γ": "gamma", "δ": "delta", "ε": "epsilon", "θ": "theta", "λ": "lambda", "μ": "mu", "ρ": "rho", "σ": "sigma", "φ": "phi", "ω": "omega", "ψ": "psi" }, GR = {}; Object.keys(GREEK).forEach(function (k) { GR[GREEK[k]] = k; });
	var PRE = { k: 1e3, K: 1e3, M: 1e6, G: 1e9, T: 1e12, m: 1e-3, u: 1e-6, "µ": 1e-6, "μ": 1e-6, n: 1e-9, p: 1e-12 };
	var NAMES = Object.keys(FN).concat(Object.keys(ALIAS), ["pi", "tau", "infinity", "theta", "alpha", "beta", "lambda", "omega", "sigma"]).filter(function (n) { return n.length > 1; }).sort(function (a, b) { return b.length - a.length; });
	function err(m) { throw new Error(m); }

	/* ---------- words of a formula ---------- */
	function lex(src, from) {
		var s = String(src).replace(/[×·⋅∙]/g, "*").replace(/÷/g, "/").replace(/[−–—]/g, "-").replace(/\*\*/g, "^").replace(/√/g, " sqrt ").replace(/∛/g, " cbrt ").replace(/²/g, "^2").replace(/³/g, "^3").replace(/⁴/g, "^4").replace(/⁻¹/g, "^-1").replace(/π/g, " pi ").replace(/∞/g, " oo ").replace(/[\r\n]+/g, " "), out = [], i = 0, m;
		if (from === "calc") s = s.replace(/\bof\b/gi, "*");
		while (i < s.length) {
			var c = s[i], r = s.slice(i);
			if (/\s/.test(c)) { i++; continue; }
			if (from === "calc" && (m = /^\d{1,3}(?:,\d{3})+(?:\.\d*)?(?![\d,])/.exec(r))) { out.push({ k: "num", v: m[0].replace(/,/g, "") }); i += m[0].length; continue; }
			if ((m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(r))) {
				i += m[0].length; var v = m[0], p = from === "calc" && /^([kKMGTmuµμnp])(?![A-Za-z(])/.exec(s.slice(i));
				if (p) { v = String(+(parseFloat(v) * PRE[p[1]]).toPrecision(12)); i++; } if (/e/i.test(v)) v = plainNum(v); out.push({ k: "num", v: v }); continue;
			}
			if ((m = /^log_\{?(\d+(?:\.\d+)?|[A-Za-z])\}?(?=\s*[(A-Za-z0-9])/.exec(r))) { out.push({ k: "fn", v: "log", base: m[1] }); i += m[0].length; continue; }
			if ((m = /^([A-Za-zα-ωµ][A-Za-zα-ωµ]*)(\d*)/.exec(r))) { i += names(m[1], m[2], s.slice(i + m[0].length), from, out) ? m[0].length : m[1].length; continue; }
			if ("+-*/^(),|!%=<>≤≥°⌊⌋⌈⌉[]".indexOf(c) >= 0) { out.push({ k: "op", v: c }); i++; continue; }
			err("“" + c + "” can't be sent");
		}
		return out;
	}
	/* a run of letters: xsinx = x sin x. true = the digits after it were used too (log10, x1) */
	function names(w, dig, rest, from, out) {
		var low = w.toLowerCase(); if (dig && FN[low + dig]) { out.push({ k: "fn", v: low + dig }); return true; }
		var whole = ALIAS[low] || low;
		if (FN[whole] && w.length > 1 && !(from === "calc" && whole === "mod")) { out.push({ k: "fn", v: whole }); return false; }
		if (from === "calc" && low === "mod") { out.push({ k: "op", v: "mod" }); return false; }
		for (var i = 0; i < w.length;) {
			var hit = null; for (var k = 0; k < NAMES.length && !hit; k++) if (w.substr(i, NAMES[k].length).toLowerCase() === NAMES[k]) hit = NAMES[k];
			if (hit) { i += hit.length; if (FN[ALIAS[hit] || hit] && !(hit === "gamma" && rest.trim()[0] !== "(")) out.push({ k: "fn", v: ALIAS[hit] || hit }); else if (CONST[hit]) out.push({ k: "const", v: hit === "infinity" ? "oo" : hit }); else out.push({ k: "var", v: GR[hit] || hit }); continue; }
			if (w.substr(i, 2) === "oo") { out.push({ k: "const", v: "oo" }); i += 2; continue; }
			if (w.substr(i) === "phi") { out.push({ k: from === "cas" ? "var" : "const", v: from === "cas" ? "φ" : "phi" }); i += 3; continue; }
			var c = w[i++]; if (c === "e" || (c === "E" && from !== "g2" && from !== "g3")) out.push({ k: "const", v: "e" }); else if (c === "i" && from === "cas" && w.length === 1) out.push({ k: "const", v: "i" }); else if (c === "I" && from === "cas") out.push({ k: "const", v: "i" }); else out.push({ k: "var", v: c });
		}
		return false;
	}
	function plainNum(v) { var n = parseFloat(v), a = Math.abs(n); if (a === 0 || (a >= 1e-6 && a < 1e15)) return String(n); var p = n.toExponential().split("e"); return "(" + p[0] + "*10^(" + +p[1] + "))"; }

	/* ---------- the formula as a tree; brackets are kept, so nothing is rearranged ---------- */
	function parse(t, from) {
		var i = 0, bars = 0, casArg = from === "cas";
		function is(v) { return t[i] && t[i].k === "op" && t[i].v === v; }
		function eat(v) { if (is(v)) { i++; return true; } return false; }
		function expr() { var l = term(); for (;;) { if (eat("+")) l = { k: "bin", o: "+", a: l, b: term() }; else if (eat("-")) l = { k: "bin", o: "-", a: l, b: term() }; else return l; } }
		function starts() { var x = t[i]; return !!x && (x.k !== "op" || x.v === "(" || x.v === "⌊" || x.v === "⌈" || (x.v === "|" && !bars)); }
		function term() {
			var l = unary();
			for (;;) {
				if (eat("*")) l = { k: "bin", o: "*", a: l, b: unary() }; else if (eat("/")) l = { k: "bin", o: "/", a: l, b: unary() }; else if (eat("mod")) l = { k: "fn", v: "mod", a: [l, unary()] };
				else if (starts()) l = { k: "bin", o: "", a: l, b: unary() }; else return l;
			}
		}
		function unary() { if (eat("-")) return { k: "neg", a: unary() }; if (eat("+")) return unary(); return power(); }
		function power() { var b = post(); if (eat("^")) return { k: "pow", a: b, b: unary() }; return b; }
		function post() { var v = prim(); for (;;) { if (eat("!")) v = { k: "fact", a: v }; else if (from === "calc" && eat("%")) v = { k: "pct", a: v }; else if (eat("°")) v = { k: "deg", a: v }; else return v; } }
		function args(name) {
			if (eat("(")) { var a = []; if (!is(")")) do a.push(expr()); while (eat(",")); if (!eat(")") && i < t.length) err("A bracket is missing"); return a; }
			if (!casArg) return [unary()];
			/* the CAS: sin 2x = sin(2x), until the next + - * / or function */
			var l = unary(); while (starts() && t[i].k !== "fn") l = { k: "bin", o: "", a: l, b: power() }; return [l];
		}
		function prim() {
			var x = t[i]; if (!x) err("The formula is not finished");
			if (x.k === "num" || x.k === "const" || x.k === "var") { i++; return { k: x.k, v: x.v }; }
			if (x.k === "fn") {
				i++; var e = null;
				if (is("^")) { i++; var neg = eat("-"); e = prim(); if (neg) e = { k: "neg", a: e }; }
				var a = args(x.v), v = x.v; if (x.base) a.push(/^\d/.test(x.base) ? { k: "num", v: x.base } : { k: "var", v: x.base });
				if (e && e.k === "neg" && e.a.k === "num" && e.a.v === "1" && ARC["a" + v]) return { k: "fn", v: "a" + v, a: a };
				if (v === "log" && a.length < 2 && from === "cas") v = "ln"; if (v === "log" && a.length < 2) v = "log10";
				var f = { k: "fn", v: v, a: a }; return e ? { k: "pow", a: f, b: { k: "par", a: e } } : f;
			}
			if (x.v === "(") { i++; var v2 = expr(); if (is(",")) err("Points and curves with a comma stay in the graph"); if (!eat(")") && i < t.length) err("A bracket is missing"); return { k: "par", a: v2 }; }
			if (x.v === "|") { i++; bars++; var b = expr(); bars--; if (!eat("|") && i < t.length) err("A | is missing"); return { k: "fn", v: "abs", a: [b] }; }
			if (x.v === "⌊" || x.v === "⌈") { i++; var c = expr(); eat(x.v === "⌊" ? "⌋" : "⌉"); return { k: "fn", v: x.v === "⌊" ? "floor" : "ceil", a: [c] }; }
			err("“" + x.v + "” is not expected here");
		}
		var r = expr(); if (i < t.length) err(t[i].v === ")" ? "One bracket too many" : "“" + t[i].v + "” is not expected here"); return r;
	}
	function walk(n, f) { if (!n || typeof n !== "object") return; f(n); if (Array.isArray(n.a)) n.a.forEach(function (x) { walk(x, f); }); else walk(n.a, f); walk(n.b, f); }

	/* ---------- writing ---------- */
	var K = { num: 1, const: 1, var: 1, par: 1, fn: 1 };
	function wrap(s) { return "(" + s + ")"; }
	function put(n, to, o) {
		var g = to === "g2" || to === "g3", cas = to === "cas" || to === "fn", calc = to === "calc", P = function (x) { return put(x, to, o); }, inner = function (x) { return P(x.k === "par" ? x.a : x); };
		switch (n.k) {
			case "num": return n.v;
			case "const": if (n.v === "oo" || n.v === "inf") { if (!cas) err("Infinity can't be drawn or calculated"); return "oo"; } if (n.v === "i") { if (!cas) err("Complex numbers stay in the CAS"); return "i"; } if (n.v === "tau" && !g) return "(2pi)"; if (n.v === "phi" && !g) return "((1+sqrt(5))/2)"; return n.v === "pi" ? (calc ? "π" : "pi") : n.v;
			case "var": return o.ren && o.ren[n.v] || n.v;
			case "par": return wrap(P(n.a));
			case "neg": return "-" + P(n.a);
			case "fact": return P(n.a) + "!";
			case "pct": return calc ? P(n.a) + "%" : wrap(P(n.a) + "/100");
			case "deg": return cas ? P(n.a) + "°" : wrap(P(n.a) + "*pi/180");
			case "pow": return (K[n.a.k] || n.a.k === "fact" ? P(n.a) : wrap(P(n.a))) + "^" + (n.b.k === "par" && /^(num|var)$/.test(n.b.a.k) ? P(n.b.a) : P(n.b));
			case "bin": {
				var a = P(n.a), b = P(n.b); if (n.o === "+" || n.o === "-") {
					/* 80 + 10% is 88 on a calculator */
					if (n.b.k === "pct" && !calc) return a.indexOf(" ") >= 0 ? wrap(a) + "*(1 " + n.o + " " + inner(n.b.a) + "/100)" : a + "*(1 " + n.o + " " + inner(n.b.a) + "/100)";
					return a + " " + n.o + " " + b;
				}
				if (n.o) return a + n.o + b;
				/* 2x stays 2x; two numbers, or a number after a letter, get their sign */
				if (/[\d.]$/.test(a) && /^[\d.]/.test(b)) return a + "*" + b;
				if (/[A-Za-zα-ωπ]$/.test(a) && /^\(/.test(b)) return a + "*" + b;   /* x(x+1) would be a function called x */
				if (calc && /[A-Za-zπ]$/.test(a) && /^[A-Za-zπ]/.test(b)) return a + "*" + b;
				if (/[A-Za-zα-ωπ]$/.test(a) && /^[A-Za-zα-ωπ\d]/.test(b)) return a + (/^\d/.test(b) ? "*" : " ") + b;
				if (/\d$/.test(a) && /^e/.test(b)) return a + "*" + b;               /* 2e^x, not 2e... */
				return a + b;
			}
			case "fn": return fn(n, to, o, P, inner);
		}
	}
	function fn(n, to, o, P, inner) {
		var g = to === "g2" || to === "g3", cas = !g && to !== "calc", v = n.v, a = n.a.map(inner), one = a[0];
		var plain = function (s) { return /^[A-Za-zα-ωπ\d.]+$/.test(s) ? s : wrap(s); };
		if (!cas && /^a(sin|cos|tan)h$/.test(v)) { if (v === "asinh") return "ln(" + one + " + sqrt((" + one + ")^2 + 1))"; if (v === "acosh") return "ln(" + one + " + sqrt((" + one + ")^2 - 1))"; if (v === "atanh") return "(ln((1 + " + plain(one) + ")/(1 - " + plain(one) + "))/2)"; }
		if (g && GRAPH.indexOf(v) < 0) err("The graph does not know " + v + "()");
		if (to !== "g3" && (v === "ylm" || v === "legendre")) err("Only the 3D graph knows " + v + "()");
		if (to === "calc" && CALC.indexOf(v) < 0) {
			if (v === "sec" || v === "csc" || v === "cot") return "(1/" + { sec: "cos", csc: "sin", cot: "tan" }[v] + "(" + ang(one) + "))"; if (v === "log10") return "log(" + one + ")"; if (v === "mod") return wrap(wrap(one) + " mod " + wrap(a[1])); if (v === "root") return wrap(a[1]) + "^(1/" + wrap(one) + ")";
			if (v !== "log") err("The calculator does not know " + v + "()");
		}
		if (v === "log" && a.length > 1) { if (cas && /^\d+$/.test(a[1])) return "log_" + a[1] + "(" + one + ")"; return "(ln(" + one + ")/ln(" + a[1] + "))"; }
		if (cas) { if (v === "ln") return "ln(" + one + ")"; if (v === "log2") return "log_2(" + one + ")"; if (v === "root") return wrap(a[1]) + "^(1/" + wrap(one) + ")"; if (v === "ceil") return "ceiling(" + one + ")"; if (v === "fact") return wrap(one) + "!"; if (v === "trunc") err("The CAS does not know trunc()"); if (v === "ncr" || v === "npr") { var nn = wrap(one), rr = wrap(a[1]), nr = "((" + one + ") - (" + a[1] + "))!"; return "(" + nn + "!/(" + (v === "ncr" ? rr + "!*" : "") + nr + "))"; } }
		if (g && v === "log10") return "log(" + one + ")";
		if (v === "fact" && to === "calc") return wrap(one) + "!";
		function ang(s) { return o.deg === o.toDeg ? s : o.deg ? (cas && /^[\d.]+$/.test(s) ? s + "°" : "pi/180*" + (/^[A-Za-zα-ω]$/.test(s) ? s : plainArg(s))) : "180/pi*" + plainArg(s); }
		function plainArg(s) { return /^[\d.]+$|^[A-Za-zα-ω]$/.test(s) ? s : wrap(s); }
		if (TRIG[v]) return v + "(" + ang(one) + ")";
		if (ARC[v] && o.deg !== o.toDeg) return o.deg ? "(180/pi*" + v + "(" + one + "))" : "(pi/180*" + v + "(" + one + "))";
		return v + "(" + a.join(", ") + ")";
	}

	/* ---------- equations, lists, limits in { } ---------- */
	function top(s, seps) { var out = [], d = 0, last = 0; for (var i = 0; i < s.length; i++) { var c = s[i]; if ("([{".indexOf(c) >= 0) d++; else if (")]}".indexOf(c) >= 0) d--; else if (!d && seps.indexOf(c) >= 0) { out.push(s.slice(last, i)); last = i + 1; } } out.push(s.slice(last)); return out.map(function (x) { return x.trim(); }).filter(Boolean); }
	function rel(s) { var p = [], ops = [], d = 0, last = 0; for (var i = 0; i < s.length; i++) { var c = s[i]; if ("([{".indexOf(c) >= 0) d++; else if (")]}".indexOf(c) >= 0) d--; else if (!d && "=<>≤≥".indexOf(c) >= 0) { var two = s.substr(i, 2), o = two === "<=" || two === ">=" ? two : two === "==" ? "=" : c === "≤" ? "<=" : c === "≥" ? ">=" : c; p.push(s.slice(last, i).trim()); ops.push(o); if (two === o && o.length === 2 || two === "==") i++; last = i + 1; } } p.push(s.slice(last).trim()); return { p: p, o: ops }; }
	/* what an answer of the CAS says besides the formula */
	function tidy(s, from) { s = String(s).trim(); if (from === "cas") s = s.replace(/\s*\+\s*C$/, "").replace(/\bAbs\(/g, "abs(").replace(/\bexp\(/g, "exp("); return s; }

	function convert(text, from, to, o) {
		o = Object.assign({ deg: false, toDeg: false }, o); var R = { rows: [], vars: [], trig: false, note: "", error: "" };
		try {
			var src = tidy(text, from); if (!src) err("There is nothing to send yet"); if (src.length > 600) err("That is too long to send");
			if (from === "g2" || from === "g3") { var cut = src.replace(/\{[^{}]*\}\s*$/, "").trim(); if (cut !== src) { src = cut; R.note = "without the limits in { }"; } }
			if (/^\[/.test(src)) err("Matrices and lists can't be sent");
			var lines = from === "cas" ? top(src, ",;\n") : [src], g = to === "g2" || to === "g3";
			if (from !== "cas" && /^\(.*,.*\)$/.test(src)) err("Points and curves with a comma stay in the graph");
			var stm = lines.map(function (l) { var r = rel(l); if (r.p.some(function (x) { return !x; })) err("The equation is not finished"); var f = /^([A-Za-z])\s*\(\s*([A-Za-zθ])(?:\s*,\s*([A-Za-z]))?\s*\)$/.exec(r.p[0]); if (r.o.length === 1 && r.o[0] === "=" && f) r = { p: [r.p[1]], o: [], def: f[1] }; r.t = r.p.map(function (x) { return parse(lex(x, from), from); }); return r; });
			var seen = {}; stm.forEach(function (r) { r.t.forEach(function (n) { walk(n, function (x) { if (x.k === "var") seen[x.v] = 1; if (x.k === "fn" && (TRIG[x.v] || ARC[x.v])) R.trig = true; }); }); });
			var vars = Object.keys(seen); o.ren = {};
			var alone = function (r, v) { return r.o.length === 1 && r.o[0] === "=" && r.t[0].k === "var" && r.t[0].v === v; };
			if (g) {
				/* a formula in t, θ or α alone: the graph's own variable is x */
				var polar = stm.length === 1 && alone(stm[0], "r"), free = vars.filter(function (v) { return v !== "y" && v !== "z" && !(polar && v === "r"); });
				if (vars.indexOf("x") < 0 && vars.indexOf("y") < 0 && !polar && free.length >= 1) { var pick = free.length === 1 ? free[0] : free.filter(function (v) { return /^[tθαuvns]$/.test(v); })[0]; if (pick) { o.ren[pick] = "x"; R.note = pick + " is written as x here"; } }
				if (polar) vars.forEach(function (v) { if (v !== "r" && v.charCodeAt(0) > 900) o.ren[v] = "θ"; });
				var used = {}; Object.keys(GREEK).forEach(function (v) { if (seen[v] && !o.ren[v] && !(polar && v === "θ")) { var c = "abcdkmnpqs".split("").filter(function (x) { return !seen[x] && !used[x]; })[0]; used[c] = 1; o.ren[v] = c; R.note += (R.note ? ", " : "") + v + " is written as " + c; } });
			}
			stm.forEach(function (r) {
				var w = r.t.map(function (n) { return put(n, to, o); }), has = function (v) { return r.t.some(function (n) { var h = false; walk(n, function (x) { if (x.k === "var" && (o.ren[x.v] || x.v) === v) h = true; }); return h; }); }, eq = r.o.length === 1 && r.o[0] === "=";
				if (to === "fn") {
					if (stm.length > 1) err("Only one formula at a time"); if (r.o.length && !eq) err("An inequality has no derivative");
					if (eq) { if (alone(r, "y") || alone(r, "z") || alone(r, "r")) R.rows.push(w[1]); else if (/^0+$/.test(w[1])) R.rows.push(w[0]); else if (/^0+$/.test(w[0])) R.rows.push(w[1]); else if (o.implicit) R.rows.push(w[0] + " = " + w[1]); else R.rows.push(w[0] + " - (" + w[1] + ")"); } else R.rows.push(w[0]); return;
				}
				if (to === "calc") { if (stm.length > 1) err("Only one formula at a time"); if (r.o.length && !eq) err("The calculator can't work with < or >"); if (eq) { if (alone(r, "y") || alone(r, "z") || alone(r, "r")) R.rows.push(w[1]); else err("An equation belongs in the CAS: Solve"); } else R.rows.push(w[0]); return; }
				if (!g) { var line = w[0]; r.o.forEach(function (op, k) { line += " " + op + " " + w[k + 1]; }); R.rows.push(line); return; }
				/* graphs */
				var y = has("y"), z = has("z"), x = has("x");
				if (to === "g2") {
					if (z) { if (alone(r, "z") && !(y && x)) { R.rows.push("y = " + (y ? w[1].replace(/\by\b/g, "x") : w[1])); if (y) R.note = "y is written as x here"; return; } if (alone(r, "z")) { R.rows.push(w[1] + " = c"); R.note = "the line at height c: move c"; return; } err("The 2D graph has no z"); }
					if (eq && !y && x && !alone(r, "x") && !alone(r, "r")) { R.rows.push("y = " + w[0]); R.rows.push("y = " + w[1]); R.note = (R.note ? R.note + ", " : "") + "the answers are where the two lines meet"; return; }
					if (!r.o.length) { if (y && x) { R.rows.push(w[0] + " = c"); R.note = "the line at height c: move c"; return; } R.rows.push(y ? "x = " + w[0] : "y = " + w[0]); return; }
				} else if (!r.o.length) { R.rows.push("z = " + w[0]); return; }
				else { if (!eq) err("The 3D graph draws no inequalities"); if (alone(r, "r")) err("The 3D graph has no r = …"); if (alone(r, "y") && !z && !y.b && from !== "g3") { R.rows.push("z = " + w[1]); R.note = R.note || "y became the height z"; return; } if (x && !y && !z) { R.rows.push("z = " + (/^0+$/.test(w[1]) ? w[0] : w[0] + " - (" + w[1] + ")")); return; } }
				var s = w[0]; r.o.forEach(function (op, k) { s += " " + op + " " + w[k + 1]; }); R.rows.push(s);
			});
			R.vars = vars;
		} catch (e) { R.rows = []; R.error = e.message; }
		return R;
	}

	/* the calculator with letters: "x^2 + 3x" and {x: 2} -> "(2)^2 + 3*(2)". null = no letters in it, or not a formula */
	function letters(text) {
		if (/=|<|>/.test(text) || /\d\s*[xX]\s*\d/.test(text)) return null; var t; try { t = parse(lex(text, "calc"), "calc"); } catch (e) { return null; }
		var v = {}; walk(t, function (n) { if (n.k === "var") v[n.v] = 1; }); v = Object.keys(v).sort(); if (!v.length || v.length > 4 || v.some(function (x) { return !/^[a-zα-ω]$/.test(x); })) return null;
		return { vars: v, fill: function (val) { try { return put(replace(t, val), "calc", { deg: true, toDeg: true }); } catch (e) { return null; } } };
	}
	function replace(n, val) {
		if (!n || typeof n !== "object") return n; if (n.k === "var") return { k: "par", a: { k: "num", v: String(val[n.v]).replace(/^(-?[\d.]+)e([+-]?\d+)$/i, "$1*10^($2)") } };
		var c = Object.assign({}, n); if (Array.isArray(n.a)) c.a = n.a.map(function (x) { return replace(x, val); }); else if (n.a) c.a = replace(n.a, val); if (n.b && typeof n.b === "object") c.b = replace(n.b, val); return c;
	}
	return { convert: convert, letters: letters, _lex: lex, _parse: parse };
})();
if (typeof module !== "undefined") module.exports = MM;
