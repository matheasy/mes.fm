/* MESCirc: DC circuits on a square grid, solved by (modified) nodal analysis. Pure; node tests tool_apps_src/circuit-tests.js.
 * A part = {id, t, x1, y1, x2, y2, ...values}. Terminals are grid points; every wire is one or more grid steps long and connects at every grid point it passes.
 *   wire · batt {V, r} (terminal 2 = +) · res {R} · bulb {V0, P0, hot} · sw {on} · amm · volt · fuse {Imax, blown} · diode · led · ldr {lux} · therm {T} · motor {R}
 * Wires, closed switches and ammeters have no resistance: the grid points they join become one node. The current in each of them is then found from Kirchhoff's current law inside
 * that node (sharing between parallel wires as if they had equal tiny resistances, the physical limit of thin wire), so ammeters and moving charges are right everywhere.
 * Voltmeters are ideal (no current). Bulb with hot = 1: I = I0 (V/V0)^0.55, the usual fit for tungsten lamps. Diode: Shockley, n Vt and Is chosen for 0.7 V (LED 2.0 V) at 10 mA. */
(function (root) {
	"use strict";
	var ZERO = { wire: 1, amm: 1 }, DI = { diode: { Is: 1e-2 / (Math.exp(0.7 / 0.045) - 1), nv: 0.045 }, led: { Is: 1e-2 / (Math.exp(2.0 / 0.075) - 1), nv: 0.075 } };
	function isZero(p) { return p.t === "wire" || p.t === "amm" || (p.t === "sw" && p.on) || (p.t === "fuse" && !p.blown); }
	function isOpen(p) { return p.t === "volt" || (p.t === "sw" && !p.on) || (p.t === "fuse" && p.blown); }
	function ldrR(lux) { return 500000 / Math.pow(Math.max(lux, 0.1) + 1, 0.9) + 100; }                 // about 0.27 MΩ at 1 lx, 8 kΩ at 100 lx, 1.1 kΩ at 1000 lx: a common CdS cell
	function thermR(T) { return 10000 * Math.exp(3950 * (1 / (T + 273.15) - 1 / 298.15)); }             // NTC: 10 kΩ at 25 °C, B = 3950 K
	function bulbHot(p, v) { var a = Math.abs(v), I0 = p.P0 / p.V0, x = a / p.V0, lo = 0.02; if (x < lo) return a * (I0 * Math.pow(lo, 0.55) / (lo * p.V0)); return I0 * Math.pow(x, 0.55); }
	/* resistance of a plain resistor-like part, null for the others */
	function ohms(p) { switch (p.t) { case "res": case "motor": return Math.max(p.R, 1e-6); case "bulb": return p.hot ? null : p.V0 * p.V0 / p.P0; case "ldr": return ldrR(p.lux); case "therm": return thermR(p.T); } return null; }
	/* current through a bent (non-ohmic) part from terminal 1 to 2 at voltage v = V1 - V2, and its slope dI/dV */
	function ivBent(p, v) {
		if (p.t === "bulb") { var a = Math.abs(v), i = bulbHot(p, v), x = a / p.V0, g = x < 0.02 ? (p.P0 / p.V0) * Math.pow(0.02, 0.55) / (0.02 * p.V0) : 0.55 * i / a; return [v < 0 ? -i : i, g]; }
		var d = DI[p.t], e = Math.exp(Math.min(v / d.nv, 200)); return [d.Is * (e - 1) + 1e-9 * v, d.Is * e / d.nv + 1e-9];
	}
	function iv(p, v) { var R = ohms(p); return R ? v / R : ivBent(p, v)[0]; }
	function key(x, y) { return x + "," + y; }
	function UF() { var m = {}; function f(a) { if (!(a in m)) m[a] = a; while (m[a] !== a) { m[a] = m[m[a]]; a = m[a]; } return a; } return { f: f, u: function (a, b) { m[f(a)] = f(b); }, has: function (a) { return a in m; }, keys: function () { return Object.keys(m); } }; }
	/* Gaussian elimination with partial pivoting; null = singular */
	function gauss(A, b) {
		var n = b.length, i, j, k; for (i = 0; i < n; i++) { var s = 0; for (j = 0; j < n; j++) s = Math.max(s, Math.abs(A[i][j])); if (!s) return null; for (j = 0; j < n; j++) A[i][j] /= s; b[i] /= s; }
		for (i = 0; i < n; i++) { var p = i; for (k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k; if (Math.abs(A[p][i]) < 1e-13) return null; var t = A[i]; A[i] = A[p]; A[p] = t; t = b[i]; b[i] = b[p]; b[p] = t;
			for (k = i + 1; k < n; k++) { var f = A[k][i] / A[i][i]; if (!f) continue; for (j = i; j < n; j++) A[k][j] -= f * A[i][j]; b[k] -= f * b[i]; } }
		var x = new Array(n); for (i = n - 1; i >= 0; i--) { var q = b[i]; for (j = i + 1; j < n; j++) q -= A[i][j] * x[j]; x[i] = q / A[i][i]; } return x;
	}
	function solve(parts, opt) {
		opt = opt || {}; var uf = UF(), i;
		parts.forEach(function (p) { uf.f(key(p.x1, p.y1)); uf.f(key(p.x2, p.y2)); if (isZero(p)) uf.u(key(p.x1, p.y1), key(p.x2, p.y2)); });
		var node = {}, cnt = 0; uf.keys().forEach(function (k) { var r = uf.f(k); if (!(r in node)) node[r] = cnt++; }); function N(x, y) { return node[uf.f(key(x, y))]; }
		var act = [], shorted = []; parts.forEach(function (p) { if (isZero(p) || isOpen(p)) return; var a = N(p.x1, p.y1), b = N(p.x2, p.y2); if (a === b) { if (p.t === "batt") shorted.push(p.id); return; } act.push({ p: p, a: a, b: b }); });
		/* islands of parts that carry current; one grounded node (0 V) in each: the - side of its first battery */
		var isl = UF(); for (i = 0; i < cnt; i++) isl.f(String(i)); act.forEach(function (e) { isl.u(String(e.a), String(e.b)); });
		var gnd = {}; act.forEach(function (e) { var r = isl.f(String(e.a)); if (!(r in gnd) && e.p.t === "batt") gnd[r] = e.a; }); for (i = 0; i < cnt; i++) { var r0 = isl.f(String(i)); if (!(r0 in gnd)) gnd[r0] = i; }
		var isG = {}; Object.keys(gnd).forEach(function (k) { isG[gnd[k]] = true; });
		var idx = [], m = 0; for (i = 0; i < cnt; i++) idx[i] = isG[i] ? -1 : m++; 
		function run(rMin) {
			var bat = act.filter(function (e) { return e.p.t === "batt"; }), ideal = bat.filter(function (e) { return Math.max(e.p.r || 0, rMin) <= 0; }), n = m + ideal.length, V = new Array(cnt).fill(0), bent = act.filter(function (e) { return e.p.t !== "batt" && ohms(e.p) === null; }), vb = bent.map(function (e) { return e.p.t === "bulb" ? 0.3 * e.p.V0 : 0; }), x = null, it, conv = !bent.length;
			for (it = 0; it < 400; it++) {
				var A = [], B = new Array(n).fill(0); for (i = 0; i < n; i++) A.push(new Array(n).fill(0));
				var G = function (a, b, g) { a = idx[a]; b = idx[b]; if (a >= 0) A[a][a] += g; if (b >= 0) A[b][b] += g; if (a >= 0 && b >= 0) { A[a][b] -= g; A[b][a] -= g; } }, J = function (a, b, cur) { a = idx[a]; b = idx[b]; if (a >= 0) B[a] -= cur; if (b >= 0) B[b] += cur; };
				act.forEach(function (e) { if (e.p.t === "batt") { var r = Math.max(e.p.r || 0, rMin); if (r > 0) { G(e.a, e.b, 1 / r); J(e.a, e.b, e.p.V / r); } return; } var R = ohms(e.p); if (R) G(e.a, e.b, 1 / R); });
				bent.forEach(function (e, q) { var c = ivBent(e.p, vb[q]); G(e.a, e.b, c[1]); J(e.a, e.b, c[0] - c[1] * vb[q]); });
				ideal.forEach(function (e, q) { var k = m + q, a = idx[e.a], b = idx[e.b]; if (a >= 0) { A[a][k] += 1; A[k][a] -= 1; } if (b >= 0) { A[b][k] -= 1; A[k][b] += 1; } B[k] = e.p.V; });
				x = n ? gauss(A, B) : []; if (!x) return null; for (i = 0; i < cnt; i++) V[i] = idx[i] >= 0 ? x[idx[i]] : 0;
				if (!bent.length) break; var worst = 0;
				bent.forEach(function (e, q) { var nv = V[e.a] - V[e.b], ov = vb[q]; if (e.p.t !== "bulb") { var d = DI[e.p.t], vc = d.nv * Math.log(d.nv / (1.414 * d.Is)); if (nv > vc && Math.abs(nv - ov) > 2 * d.nv) nv = ov > 0 ? (nv > ov ? ov + d.nv * Math.log(1 + (nv - ov) / d.nv) : Math.max(vc, nv)) : vc; } else if (Math.abs(nv - ov) > e.p.V0) nv = ov + (nv > ov ? 1 : -1) * e.p.V0; worst = Math.max(worst, Math.abs(nv - ov)); vb[q] = nv; });
				if (worst < 1e-10) { conv = true; break; }
			}
			return { V: V, ideal: ideal, x: x, conv: conv };
		}
		var forced = false, S = run(0); if (!S) { forced = true; S = run(0.01); } if (!S) S = { V: new Array(cnt).fill(0), ideal: [], x: [], conv: false };
		/* results per part: v = V1 - V2 (battery: V2 - V1 = terminal voltage), i = current from terminal 1 to 2 (battery: out of its + end), p = power */
		var out = {}, inj = {}; function add(k, c) { inj[k] = (inj[k] || 0) + c; }
		act.forEach(function (e) {
			var p = e.p, v = S.V[e.a] - S.V[e.b], cur; if (p.t === "batt") { var r = Math.max(p.r || 0, forced ? 0.01 : 0), q = S.ideal.indexOf(e); cur = q >= 0 ? S.x[m + q] : (p.V + v) / r; out[p.id] = { v: -v, i: cur, p: -v * cur, r: r }; } else { cur = iv(p, v); out[p.id] = { v: v, i: cur, p: v * cur, R: ohms(p) || (Math.abs(cur) > 1e-12 ? v / cur : Infinity) }; }
			add(key(p.x1, p.y1), -cur); add(key(p.x2, p.y2), cur);   // current leaves the grid point at terminal 1 and arrives at terminal 2
		});
		parts.forEach(function (p) { if (out[p.id]) return; if (p.t === "batt") { var rr = Math.max(p.r || 0, 0.02); out[p.id] = { v: 0, i: p.V / rr, p: 0, r: rr, short: true, ideal: !(p.r > 0) }; add(key(p.x1, p.y1), -p.V / rr); add(key(p.x2, p.y2), p.V / rr); } else if (!isZero(p)) { var a = N(p.x1, p.y1), b = N(p.x2, p.y2), same = isl.f(String(a)) === isl.f(String(b)); out[p.id] = { v: same ? S.V[a] - S.V[b] : p.t === "volt" ? 0 : NaN, i: 0, p: 0, open: isOpen(p), floating: !same, R: ohms(p), bypass: a === b && !isOpen(p) }; } });
		/* currents inside each zero-resistance node: Laplacian of its wires (unit conductances) with the injected currents */
		var groups = {}; parts.forEach(function (p) { if (isZero(p)) { var g = uf.f(key(p.x1, p.y1)); (groups[g] = groups[g] || []).push(p); } });
		Object.keys(groups).forEach(function (g) {
			var E = groups[g], pi = {}, c = 0; E.forEach(function (p) { [key(p.x1, p.y1), key(p.x2, p.y2)].forEach(function (k) { if (!(k in pi)) pi[k] = c++; }); });
			var names = Object.keys(pi), n = c - 1, any = names.some(function (k) { return Math.abs(inj[k] || 0) > 1e-15; }), u = null;
			if (any && n > 0) { var A = [], B = new Array(n).fill(0); for (var q = 0; q < n; q++) A.push(new Array(n).fill(0)); E.forEach(function (p) { var a = pi[key(p.x1, p.y1)], b = pi[key(p.x2, p.y2)], G = 1 / Math.max(1, Math.abs(p.x1 - p.x2) + Math.abs(p.y1 - p.y2)); if (a === b) return; if (a < n) A[a][a] += G; if (b < n) A[b][b] += G; if (a < n && b < n) { A[a][b] -= G; A[b][a] -= G; } }); names.forEach(function (k) { if (pi[k] < n) B[pi[k]] = inj[k] || 0; }); u = gauss(A, B); }
			E.forEach(function (p) { var a = pi[key(p.x1, p.y1)], b = pi[key(p.x2, p.y2)], G = 1 / Math.max(1, Math.abs(p.x1 - p.x2) + Math.abs(p.y1 - p.y2)), cur = u ? ((a < n ? u[a] : 0) - (b < n ? u[b] : 0)) * G : 0; if (Math.abs(cur) < 1e-13) cur = 0; out[p.id] = { v: 0, i: cur, p: 0 }; });
		});
		var volts = {}; uf.keys().forEach(function (k) { var i = node[uf.f(k)], r = isl.f(String(i)); volts[k] = { V: S.V[i], node: i, live: act.some(function (e) { return isl.f(String(e.a)) === r && e.p.t === "batt"; }) }; });
		return { parts: out, volts: volts, shorted: shorted, forced: forced, conv: S.conv, nodes: cnt, N: N, act: act };
	}
	/* total resistance seen by the only battery, reduced step by step: series = same current, parallel = same two nodes.
	 * -> {R, steps: [{kind, names, R, name}]} or {bridge: true} when plain series / parallel rules are not enough, or null (no battery, several batteries, bent parts, open circuit) */
	function reduce(parts, sol) {
		var bats = sol.act.filter(function (e) { return e.p.t === "batt"; }); if (bats.length !== 1) return null; var a = bats[0].a, b = bats[0].b, E = [], bad = false;
		sol.act.forEach(function (e) { if (e.p.t === "batt") return; var R = ohms(e.p); if (!R) { if (Math.abs(sol.parts[e.p.id].i) > 1e-9) bad = true; return; } E.push({ a: e.a, b: e.b, R: R, n: e.p.name || e.p.id, one: true }); }); if (bad) return null;
		/* throw away dead ends and loops that hang on one point: no current goes there */
		function prune() { for (;;) { var deg = {}; E = E.filter(function (e) { return e.a !== e.b; }); E.forEach(function (e) { deg[e.a] = (deg[e.a] || 0) + 1; deg[e.b] = (deg[e.b] || 0) + 1; }); var k = E.filter(function (e) { return !((deg[e.a] === 1 && e.a !== a && e.a !== b) || (deg[e.b] === 1 && e.b !== a && e.b !== b)); }); if (k.length === E.length) return; E = k; } }
		var con = UF(); E.forEach(function (e) { con.u(String(e.a), String(e.b)); }); if (con.f(String(a)) !== con.f(String(b))) return null; prune(); if (!E.length) return null;
		var steps = [], c = 0; function nm() { return "R" + String.fromCharCode(65 + c++); }
		for (var guard = 0; guard < 200 && E.length > 1; guard++) {
			var done = false, i, j; prune(); if (E.length <= 1) break;
			for (i = 0; i < E.length && !done; i++) { var gr = E.filter(function (e) { return (e.a === E[i].a && e.b === E[i].b) || (e.a === E[i].b && e.b === E[i].a); }); if (gr.length > 1) { var g = 0; gr.forEach(function (e) { g += 1 / e.R; }); var q = { a: E[i].a, b: E[i].b, R: 1 / g, n: nm() }; steps.push({ kind: "parallel", names: gr.map(function (e) { return e.n; }), Rs: gr.map(function (e) { return e.R; }), R: q.R, name: q.n }); E = E.filter(function (e) { return gr.indexOf(e) < 0; }); E.push(q); done = true; } }
			if (done) continue;
			var at = {}; E.forEach(function (e) { (at[e.a] = at[e.a] || []).push(e); (at[e.b] = at[e.b] || []).push(e); });
			for (var n in at) { if (+n === a || +n === b || at[n].length !== 2) continue; /* walk the whole chain through nodes with exactly two parts */ var chain = [at[n][0], at[n][1]], endA = chain[0].a === +n ? chain[0].b : chain[0].a, endB = chain[1].a === +n ? chain[1].b : chain[1].a;
				while (endA !== a && endA !== b && at[endA].length === 2) { var o = at[endA][0] === chain[0] ? at[endA][1] : at[endA][0]; if (chain.indexOf(o) >= 0) break; chain.unshift(o); endA = o.a === endA ? o.b : o.a; }
				while (endB !== a && endB !== b && at[endB].length === 2) { o = at[endB][0] === chain[chain.length - 1] ? at[endB][1] : at[endB][0]; if (chain.indexOf(o) >= 0) break; chain.push(o); endB = o.a === endB ? o.b : o.a; }
				var s = 0; chain.forEach(function (e) { s += e.R; }); var z = { a: endA, b: endB, R: s, n: nm() }; steps.push({ kind: "series", names: chain.map(function (e) { return e.n; }), Rs: chain.map(function (e) { return e.R; }), R: s, name: z.n }); E = E.filter(function (e) { return chain.indexOf(e) < 0; }); E.push(z); done = true; break; }
			if (!done) return { bridge: true, steps: steps };
		}
		prune(); if (E.length !== 1) return { bridge: true, steps: steps }; return { R: E[0].R, steps: steps, only: E[0].n };
	}
	var C = { solve: solve, reduce: reduce, iv: iv, ohms: ohms, ldrR: ldrR, thermR: thermR, isZero: isZero, isOpen: isOpen, gauss: gauss, key: key };
	if (typeof module !== "undefined" && module.exports) module.exports = C; root.MESCirc = C;
})(typeof window !== "undefined" ? window : globalThis);
