/* MES Series -- does an infinite series converge? Pure maths, no DOM. Browser global `MESSeries`; node: require('./tool_apps_src/infinite-series-calculator/lib.js').
 * Used by mes.fm/infinite-series-calculator and mes.fm/alternating-series-calculator. Tests: node tool_apps_src/infinite-series-calculator-tests.js
 *
 * How a verdict is reached (never by looking at partial sums):
 *   1. parse a_n into a tree, 2. expand it for n -> infinity into  c1*M1(n) + c2*M2(n) + ... + O(E(n)),  every M = exp(...) * n^p * (ln n)^q * (ln ln n)^r ...
 *   (transseries; factorials through Stirling's series), one expansion per residue class n = j (mod m), so (-1)^n, cos(n pi/3) ... are plain numbers,
 *   while sin(n), cos(2n) ... stay as waves, 3. decide from the expansion:
 *     terms do not go to 0                          -> diverges
 *     the largest term is summable                  -> converges absolutely (comparison)
 *     every non-summable M averages to 0 (signs)    -> converges conditionally (Leibniz / Dirichlet: such M are monotone from some point on)
 *     some non-summable M has a non-zero average    -> diverges
 *     anything the expansion cannot settle          -> "undecided". Never a guess.
 *   The expansion is also compared with the real terms; a mismatch gives "undecided" too. */
(function (root) {
	"use strict";
	function Und(msg) { this.und = 1; this.message = msg || "undecided"; }        // cannot be settled (perhaps with more terms)
	function Undef(msg) { this.undef = 1; this.message = msg || "undefined"; }    // a_n is not a real number for large n
	function NeedM(m) { this.needM = m; }                                         // split n into more residue classes
	function Bad(msg, extra) { this.bad = 1; this.message = msg; if (extra) for (var k in extra) this[k] = extra[k]; }

	/* ================= numbers: exact q * pi^k, or a double with an error bound u ================= */
	var B0 = BigInt(0), B1 = BigInt(1);
	function babs(a) { return a < B0 ? -a : a; }
	function bgcd(a, b) { a = babs(a); b = babs(b); while (b) { var t = a % b; a = b; b = t; } return a; }
	function bdiv(n, d) {      // BigInt ratio -> double, also when both are far beyond 1e308
		var s = (n < B0) !== (d < B0) ? -1 : 1; n = babs(n); d = babs(d); if (n === B0) return 0;
		var ln = n.toString(2).length, ld = d.toString(2).length, sh = 64 - (ln - ld);
		var q = sh >= 0 ? (n << BigInt(sh)) / d : n / (d << BigInt(-sh));
		var v = Number(q); return s * (Math.abs(sh) < 1000 ? v * Math.pow(2, -sh) : v * Math.pow(2, -sh / 2) * Math.pow(2, -sh / 2));
	}
	var PIP = {}; function pip(k) { return PIP[k] || (PIP[k] = Math.pow(Math.PI, k)); }
	function Q(n, d, k) {
		n = BigInt(n); d = d === undefined ? B1 : BigInt(d); if (d === B0) throw new Undef("division by zero");
		if (d < B0) { n = -n; d = -d; }
		var g = bgcd(n, d); if (g > B1) { n /= g; d /= g; }
		k = n === B0 ? 0 : k || 0;
		var big = n.toString().length > 60 || d.toString().length > 60, v = bdiv(n, d) * (k ? pip(k) : 1);
		if (big) return F(v, Math.abs(v) * 4e-16);
		return { v: v, n: n, d: d, k: k, u: 0, q: true };
	}
	function F(v, u) { if (!isFinite(v)) throw new Und("number too large"); return { v: v, q: false, u: Math.max(u || 0, Math.abs(v) * 4e-16) }; }
	var ZERO = Q(0), ONE = Q(1), PI = Q(1, 1, 1), HALF = Q(1, 2);
	var strict = false;          // set when the formula itself holds numbers so fine that "0 to 14 digits" is not proof of 0
	function z(a) { return a.v === 0 && a.q; }
	function add(a, b) {
		if (z(a)) return b; if (z(b)) return a;
		if (a.q && b.q && a.k === b.k) return Q(a.n * b.d + b.n * a.d, a.d * b.d, a.k);
		var v = a.v + b.v, u = a.u + b.u + 4e-16 * (Math.abs(a.v) + Math.abs(b.v));
		if (Math.abs(v) <= 80 * u) { if (strict) throw new Und("numbers too close to call"); return ZERO; }
		return F(v, u);
	}
	function neg(a) { return a.q ? Q(-a.n, a.d, a.k) : F(-a.v, a.u); }
	function sub(a, b) { return add(a, neg(b)); }
	function mul(a, b) {
		if (z(a) || z(b)) return ZERO;
		if (a.q && b.q) return Q(a.n * b.n, a.d * b.d, a.k + b.k);
		return F(a.v * b.v, a.u * Math.abs(b.v) + b.u * Math.abs(a.v) + 4e-16 * Math.abs(a.v * b.v));
	}
	function inv(a) { if (z(a)) throw new Undef("division by zero"); return a.q ? Q(a.d, a.n, -a.k) : F(1 / a.v, a.u / (a.v * a.v)); }
	function sg(a) { return a.v > 0 ? 1 : a.v < 0 ? -1 : 0; }
	function same(a, b) { return z(sub(a, b)); }
	function isInt(a) { return a.q && a.k === 0 && a.d === B1; }
	function broot(n, r) { // exact integer r-th root or null
		if (n < B0) return null; if (n < BigInt(2)) return n;
		var x = BigInt(Math.max(1, Math.round(Math.exp(Math.log(Number(n)) / r)))); for (var i = -1; i <= 1; i++) { var y = x + BigInt(i); if (y > B0 && y ** BigInt(r) === n) return y; } return null;
	}
	function npow(a, e) {      // a^e for numbers, a > 0 or e an integer
		if (a.q && a.k === 0 && a.n === a.d) return ONE;
		if (z(e)) return ONE; if (z(a)) { if (e.v > 0) return ZERO; throw new Undef("division by zero"); }
		if (a.q && isInt(e) && babs(e.n) <= BigInt(400)) { var m = babs(e.n), r = Q(a.n ** m, a.d ** m, a.k * Number(m)); return e.n < B0 ? inv(r) : r; }
		if (a.q && a.k === 0 && e.q && e.k === 0 && a.v > 0 && e.d <= BigInt(12) && babs(e.n) <= BigInt(60)) {
			var rt = Number(e.d), p = broot(a.n, rt), q = broot(a.d, rt); if (p !== null && q !== null) return npow(Q(p, q), Q(e.n));
		}
		if (a.v < 0 && !isInt(e)) throw new Undef("a root of a negative number");
		var v = Math.pow(a.v, e.v); return F(v, Math.abs(v) * ((a.u / Math.abs(a.v)) * Math.abs(e.v) + e.u * Math.abs(Math.log(Math.abs(a.v))) + 4e-16 * (1 + Math.abs(e.v * Math.log(Math.abs(a.v))))));
	}
	function nexp(a) { if (z(a)) return ONE; var v = Math.exp(a.v); return F(v, v * (a.u + 4e-16 * (1 + Math.abs(a.v)))); }
	function nln(a) { if (a.v <= 0) throw new Undef("ln of a number that is not positive"); if (a.q && a.k === 0 && a.n === a.d) return ZERO; return F(Math.log(a.v), a.u / a.v + 4e-16); }
	function mod2(a) { var p = a.n, q = a.d * BigInt(2), r = p % q; if (r < B0) r += q; return Q(r, a.d); }  // rational mod 2
	function ntrig(a) {        // {s, c} = sin a, cos a, exact where they are 0, 1/2 or 1
		if (z(a)) return { s: ZERO, c: ONE };
		if (a.q && a.k === 1) {
			var r = mod2(Q(a.n, a.d)), S = function (r) { // sin(pi r), r in [0,2)
				if (r.v >= 1) return neg(S(sub(r, ONE))); if (r.v > 0.5) r = sub(ONE, r);
				if (z(r)) return ZERO; if (r.n === B1 && r.d === BigInt(6)) return HALF; if (r.n === B1 && r.d === BigInt(2)) return ONE;
				return F(Math.sin(Math.PI * r.v), 4e-16);
			};
			return { s: S(r), c: S(mod2(add(r, HALF))) };
		}
		return { s: F(Math.sin(a.v), a.u + 4e-16), c: F(Math.cos(a.v), a.u + 4e-16) };
	}

	/* ================= monomials exp(sum c*m) * n^p0 * L1^p1 * L2^p2 * L3^p3,  L1 = ln n, L2 = ln ln n ... ================= */
	function mono(p, E) { return { E: E || [], p: [p[0] || ZERO, p[1] || ZERO, p[2] || ZERO, p[3] || ZERO] }; }
	var M1 = mono([]), Mn = mono([ONE]);
	var LG = [mono([ZERO, ONE]), mono([ZERO, ZERO, ONE]), mono([ZERO, ZERO, ZERO, ONE])];   // ln n, ln ln n, ln ln ln n
	function minv(a) { return { E: a.E.map(function (x) { return { c: neg(x.c), m: x.m }; }), p: a.p.map(neg) }; }
	function mpow(a, e) { return z(e) ? M1 : { E: a.E.map(function (x) { return { c: mul(x.c, e), m: x.m }; }), p: a.p.map(function (x) { return mul(x, e); }) }; }
	function mmul(a, b) {
		var E = a.E.slice();
		b.E.forEach(function (y) {
			for (var i = 0; i < E.length; i++) if (meq(E[i].m, y.m)) { var c = add(E[i].c, y.c); if (z(c)) E.splice(i, 1); else E[i] = { c: c, m: y.m }; return; }
			E.push(y);
		});
		return { E: E, p: a.p.map(function (x, i) { return add(x, b.p[i]); }) };
	}
	function isOne(a) { return !a.E.length && a.p.every(z); }
	function meq(a, b) { return a === b || (a.E.length === b.E.length && a.p.every(function (x, i) { return same(x, b.p[i]); }) && (!a.E.length || isOne(mmul(a, minv(b))))); }
	// the dominant entry of ln(M): {c, m (null for L4), lev}
	function top(a) {
		var best = null, i;
		a.E.forEach(function (x) { if (!best || cmp(x.m, best.m) > 0) best = x; });
		for (i = 0; i < 4; i++) if (!z(a.p[i])) {
			if (i === 3) return best || { c: a.p[3], m: null };
			if (!best || cmp(LG[i], best.m) > 0) best = { c: a.p[i], m: LG[i] };
			break;
		}
		return best;
	}
	function msign(a) { if (isOne(a)) return 0; return sg(top(a).c); }           // 1: -> infinity, -1: -> 0
	function cmp(a, b) { return msign(mmul(a, minv(b))); }
	// does sum M(n) converge? (Bertrand / Cauchy condensation, level by level)
	function summable(m) {
		var r = mmul(m, Mn), i, t;
		for (i = 0; i < 3; i++) {
			if (!isOne(r)) { t = top(r); if (t.m && cmp(t.m, LG[i]) >= 0) return sg(t.c) < 0; }
			r = mmul(r, LG[i]);
		}
		return sg(r.p[3]) < 0;
	}

	/* ================= expansions {t: [{c, m, th, ph}], e}: sum of c*M (times cos(th*n + ph) when th is set), error O(e) or exact (e = null) ================= */
	var K = 8, CM = 1, CJ = 0;       // terms kept, residue class n = CJ (mod CM)
	function mx(a, b) { return !a ? b : !b ? a : cmp(a, b) >= 0 ? a : b; }
	function wave(c, m, th, ph) { // normalise th to (0, pi) as a double; near-rational multiples of pi are not safe to call
		var T = 2 * Math.PI, w = th % T; if (w < 0) w += T; if (w > Math.PI) { w = T - w; ph = -ph; }
		for (var d = 1; d <= 24; d++) { var x = w / Math.PI * d; if (Math.abs(x - Math.round(x)) < 1e-9) throw new Und("wave too close to a repeating pattern"); }
		if (sg(c) < 0) { c = neg(c); ph += Math.PI; }
		return { c: c, m: m, th: w, ph: ph };
	}
	function norm(t, e) {
		var out = [];
		t.forEach(function (x) {
			if (z(x.c)) return;
			for (var i = 0; i < out.length; i++) {
				var y = out[i];
				if (!!y.th !== !!x.th || (y.th && Math.abs(y.th - x.th) > 1e-12) || !meq(y.m, x.m)) continue;
				if (!x.th) { var c = add(y.c, x.c); if (z(c)) out.splice(i, 1); else out[i] = { c: c, m: y.m }; }
				else {
					var re = y.c.v * Math.cos(y.ph) + x.c.v * Math.cos(x.ph), im = y.c.v * Math.sin(y.ph) + x.c.v * Math.sin(x.ph), A = Math.hypot(re, im);
					if (A < 1e-11 * (Math.abs(x.c.v) + Math.abs(y.c.v))) { if (strict) throw new Und(); out.splice(i, 1); } else out[i] = { c: F(A), m: y.m, th: y.th, ph: Math.atan2(im, re) };
				}
				return;
			}
			out.push(x);
		});
		if (e) out = out.filter(function (x) { return cmp(x.m, e) > 0; });
		out.sort(function (a, b) { return cmp(b.m, a.m) || (a.th || 0) - (b.th || 0); });
		if (out.length > K) {
			var cut = K; while (cut < out.length && meq(out[cut].m, out[cut - 1].m)) cut++;
			if (cut < out.length) { e = mx(e, out[cut].m); out = out.slice(0, cut); }
		}
		return { t: out, e: e || null };
	}
	function X(c, m) { return z(c) ? { t: [], e: null } : { t: [{ c: c, m: m || M1 }], e: null }; }
	function isZeroX(a) { return !a.t.length && !a.e; }
	function lead(a) { return a.t.length ? a.t[0].m : a.e; }
	function xadd(a, b) { return norm(a.t.concat(b.t), mx(a.e, b.e)); }
	function xneg(a) { return { t: a.t.map(function (x) { return { c: neg(x.c), m: x.m, th: x.th, ph: x.ph }; }), e: a.e }; }
	function xsub(a, b) { return xadd(a, xneg(b)); }
	function scale(a, c, m) { return z(c) ? { t: [], e: null } : { t: a.t.map(function (x) { return { c: mul(x.c, c), m: m ? mmul(x.m, m) : x.m, th: x.th, ph: x.ph }; }), e: a.e ? (m ? mmul(a.e, m) : a.e) : null }; }
	function xmul(a, b) {
		if (isZeroX(a) || isZeroX(b)) return { t: [], e: null };
		var t = [], e = null;
		a.t.forEach(function (x) {
			b.t.forEach(function (y) {
				var c = mul(x.c, y.c), m = mmul(x.m, y.m);
				if (!x.th && !y.th) t.push({ c: c, m: m });
				else if (!x.th || !y.th) t.push({ c: c, m: m, th: x.th || y.th, ph: x.th ? x.ph : y.ph });
				else {
					c = mul(c, HALF);
					[[x.th + y.th, x.ph + y.ph], [x.th - y.th, x.ph - y.ph]].forEach(function (w) {
						if (Math.abs(w[0]) < 1e-12) { var cc = Math.cos(w[1]); if (Math.abs(cc) > 1e-13) t.push({ c: Math.abs(Math.abs(cc) - 1) < 1e-14 ? (cc > 0 ? c : neg(c)) : mul(c, F(cc, 1e-15)), m: m }); }
						else t.push(wave(c, m, w[0], w[1]));
					});
				}
			});
		});
		if (b.e) e = mx(e, mmul(lead(a), b.e));
		if (a.e) e = mx(e, mmul(lead(b), a.e));
		return norm(t, e);
	}
	// first term when it is a plain number times M and nothing of the same size swings with it
	function plainLead(a) { return a.t.length && !a.t[0].th && !(a.t[1] && a.t[1].th && meq(a.t[0].m, a.t[1].m)) ? a.t[0] : null; }
	// leading size with waves in it: {c0, amp} -- safe to bound when |c0| > amp
	function swing(a) { var c0 = 0, amp = 0; if (!a.t.length) return null; a.t.forEach(function (x) { if (meq(x.m, a.t[0].m)) { if (x.th) amp += Math.abs(x.c.v); else c0 += x.c.v; } }); return { c0: c0, amp: amp }; }
	function small(d) { return isZeroX(d) || msign(lead(d)) < 0; }
	// sum of co(k) d^k, d -> 0
	function series(d, co, first) {
		var c0 = co(0), out = X(c0); if (isZeroX(d)) return out;
		if (!small(d)) throw new Und("argument is not small");
		var p = d, k, maxk = K + 3, e = null, last = lead(d);
		for (k = 1; k <= maxk; k++) {
			var c = co(k); if (c === null) return out;      // polynomial: series ends
			if (!z(c)) out = xadd(out, scale(p, c));
			p = xmul(p, d);
			if (isZeroX(p)) return out;
			e = mpow(last, Q(k + 1)); if (out.e) e = mx(e, out.e);
			if (out.e && cmp(mpow(last, Q(k + 1)), out.e) <= 0) return out;
		}
		return norm(out.t, mx(out.e, mpow(last, Q(maxk + 1))));
	}
	function delta(a, L) { return scale({ t: a.t.filter(function (x) { return x !== L; }), e: a.e }, inv(L.c), minv(L.m)); }   // a = c M (1 + delta)
	function xpowc(a, e) {
		if (z(e)) return X(ONE);
		if (isZeroX(a)) { if (e.v > 0) return a; throw new Undef("division by zero"); }
		if (isInt(e) && e.v > 0 && e.v <= 8 && (a.t.length > 1 || a.e || a.t[0].th)) { var r = a, i; for (i = 1; i < e.v; i++) r = xmul(r, a); if (r.t.length || !plainLead(a)) return r; }
		var L = plainLead(a);
		if (!L) {
			var s = swing(a); if (s && Math.abs(s.c0) > s.amp * (1 + 1e-9) && (s.c0 > 0 || isInt(e))) return { t: [], e: mpow(lead(a), e) };
			if (e.v > 0 && isInt(e)) return { t: [], e: mpow(lead(a), e) };
			throw new Und("the size of an expression could not be found");
		}
		var c;
		if (L.c.v < 0 && !isInt(e)) { if (e.q && e.k === 0 && e.d % BigInt(2) === B1) { c = npow(neg(L.c), e); if (e.n % BigInt(2) !== B0) c = neg(c); } else throw new Undef("a root of a negative number"); }
		else c = npow(L.c, e);
		var cur = ONE, kk = 0;
		return scale(series(delta(a, L), function (k) { while (kk < k) { cur = mul(cur, mul(sub(e, Q(kk)), Q(1, kk + 1))); kk++; } return z(cur) ? null : k === kk ? cur : ONE; }), c, mpow(L.m, e));
	}
	function xinv(a) { return xpowc(a, Q(-1)); }
	function xdiv(a, b) { return xmul(a, xinv(b)); }
	function split(a) { // large, constant, small parts
		var o = { L: [], c: ZERO, w: [], s: [], e: a.e };
		a.t.forEach(function (x) { var s = msign(x.m); if (s > 0) o.L.push(x); else if (s === 0) { if (x.th) o.w.push(x); else o.c = add(o.c, x.c); } else o.s.push(x); });
		o.bounded = o.w.length > 0 || (a.e && msign(a.e) === 0); o.lost = a.e && msign(a.e) > 0;
		return o;
	}
	function fact(k) { var r = B1; for (var i = 2; i <= k; i++) r *= BigInt(i); return r; }
	function xexp(a) {
		var o = split(a), m = M1; if (o.lost) throw new Und("exponent not known well enough");
		o.L.forEach(function (x) {
			if (x.th) throw new Und("a growing wave in an exponent");
			for (var i = 0; i < 3; i++) if (meq(x.m, LG[i])) { var p = [ZERO, ZERO, ZERO, ZERO]; p[i] = x.c; m = mmul(m, mono(p)); return; }
			m = mmul(m, { E: [{ c: x.c, m: x.m }], p: [ZERO, ZERO, ZERO, ZERO] });
		});
		if (o.bounded) return { t: [], e: m };
		return scale(series({ t: o.s, e: o.e }, function (k) { return Q(1, fact(k)); }), nexp(o.c), m);
	}
	function lnMono(m) {
		var t = m.E.map(function (x) { return { c: x.c, m: x.m }; });
		m.p.forEach(function (p, i) { if (!z(p)) { if (i > 2) throw new Und("too many nested logarithms"); t.push({ c: p, m: LG[i] }); } });
		return norm(t, null);
	}
	function xln(a) {
		if (isZeroX(a)) throw new Undef("ln of 0");
		var L = plainLead(a);
		if (!L) { var s = swing(a); if (s && s.c0 > s.amp * (1 + 1e-9) && isOne(lead(a))) return { t: [], e: M1 }; throw new Und("ln of an expression whose size is unknown"); }
		if (L.c.v < 0) throw new Undef("ln of a negative number");
		return xadd(xadd(X(nln(L.c)), lnMono(L.m)), series(delta(a, L), function (k) { return k ? Q(k % 2 ? 1 : -1, k) : ZERO; }));
	}
	function sinSeries(d) { return series(d, function (k) { return k % 2 ? Q((k - 1) / 2 % 2 ? -1 : 1, fact(k)) : ZERO; }); }
	function cosSeries(d) { return series(d, function (k) { return k % 2 ? ZERO : Q(k / 2 % 2 ? -1 : 1, fact(k)); }); }
	function lcm(a, b) { a = Number(a); b = Number(b); var g = Number(bgcd(BigInt(a), BigInt(b))); return a / g * b; }
	function needClass(per) { if (CM % per) throw new NeedM(lcm(CM, per)); }
	function ipow(m) { return !m.E.length && isInt(m.p[0]) && m.p[0].v > 0 && z(m.p[1]) && z(m.p[2]) && z(m.p[3]) ? Number(m.p[0].n) : 0; }
	function xsincos(a) { // {s, c}
		var o = split(a), bound = { s: { t: [], e: M1 }, c: { t: [], e: M1 } }; if (o.lost || o.bounded) return bound;
		var cst = o.c, th = 0, i;
		if (o.L.length) {
			var allPi = o.L.every(function (x) { return !x.th && x.c.q && x.c.k === 1 && ipow(x.m); });
			if (allPi) {
				var per = 1; o.L.forEach(function (x) { per = lcm(per, x.c.d * BigInt(2)); }); if (per > 48) throw new Und("the repeating pattern is too long"); needClass(per);
				for (i = 0; i < o.L.length; i++) { var x = o.L[i], q = mod2(mul(Q(x.c.n, x.c.d), Q(BigInt(CJ) ** BigInt(ipow(x.m))))); cst = add(cst, Q(q.n, q.d, 1)); }
				if (cst.q && cst.k === 1) { var r = mod2(Q(cst.n, cst.d)); cst = Q(r.n, r.d, 1); }
			} else if (o.L.length === 1 && !o.L[0].th && meq(o.L[0].m, Mn)) th = o.L[0].c.v;
			else return bound;
		}
		var d = { t: o.s, e: o.e }, sd = sinSeries(d), cd = cosSeries(d), S, C;
		if (th) { S = { t: [wave(ONE, M1, th, cst.v - Math.PI / 2)], e: null }; C = { t: [wave(ONE, M1, th, cst.v)], e: null }; }
		else { var T = ntrig(cst); S = X(T.s); C = X(T.c); }
		return { s: xadd(xmul(S, cd), xmul(C, sd)), c: xsub(xmul(C, cd), xmul(S, sd)) };
	}
	function xatan(a) {
		if (isZeroX(a)) return a;
		if (!plainLead(a) || (a.e && msign(a.e) >= 0 && msign(lead(a)) <= 0)) return { t: [], e: msign(lead(a)) < 0 ? lead(a) : M1 };
		var s = msign(lead(a)), ser = function (d) { return series(d, function (k) { return k % 2 ? Q((k - 1) / 2 % 2 ? -1 : 1, k) : ZERO; }); };
		if (s < 0) return ser(a);
		if (s > 0) return xsub(X(Q(sg(a.t[0].c), 2, 1)), ser(xinv(a)));
		var c = a.t[0].c, one = c.q && c.k === 0 && c.d === B1 && babs(c.n) === B1, d = xsub(a, X(c));
		return xadd(X(one ? Q(c.n, 4, 1) : F(Math.atan(c.v), c.u)), ser(xdiv(d, xadd(X(ONE), scale(a, c)))));
	}
	function xasin(a) {
		if (isZeroX(a)) return a; var L = plainLead(a); if (!L) { if (msign(lead(a)) < 0) return { t: [], e: lead(a) }; throw new Und(); }
		var s = msign(L.m); if (s > 0) throw new Undef("arcsin of a number beyond 1");
		if (s === 0) {
			var av = sub(L.c.v < 0 ? neg(L.c) : L.c, ONE); if (av.v > 0) throw new Undef("arcsin of a number beyond 1");
			if (z(av)) { var pos = L.c.v > 0, u = xsub(X(ONE), pos ? a : xneg(a)); if (!isZeroX(u) && plainLead(u) && u.t[0].c.v < 0) throw new Undef("arcsin of a number beyond 1"); var r = xsub(X(Q(1, 2, 1)), scale(xasin(xpowc(scale(u, HALF), HALF)), Q(2))); return pos ? r : xneg(r); }
		}
		return xatan(xmul(a, xpowc(xsub(X(ONE), xmul(a, a)), Q(-1, 2))));
	}
	var BERN = [[1, 12], [-1, 360], [1, 1260], [-1, 1680], [1, 1188], [-691, 360360], [1, 156]];
	function xlnGamma1(a) { // ln Gamma(a + 1), a -> infinity
		var l = xln(a), r = xsub(xmul(a, l), a), iv = xinv(a), i2 = xmul(iv, iv), p = iv;
		r = xadd(xadd(r, scale(l, HALF)), X(F(0.5 * Math.log(2 * Math.PI))));
		for (var i = 0; i < BERN.length; i++) { r = xadd(r, scale(p, Q(BERN[i][0], BERN[i][1]))); p = xmul(p, i2); }
		return norm(r.t, mx(r.e, lead(p)));
	}
	function constOf(a) { return a.e ? null : !a.t.length ? ZERO : a.t.length === 1 && !a.t[0].th && isOne(a.t[0].m) ? a.t[0].c : null; }
	function xfact(a) {
		var c = constOf(a);
		if (c) { if (isInt(c)) { if (c.v < 0) throw new Undef("factorial of a negative number"); if (c.v <= 40) return X(Q(fact(Number(c.n)))); } var g = gamma(c.v + 1); return X(F(g, Math.abs(g) * 1e-14)); }
		var L = plainLead(a); if (!L || msign(L.m) <= 0) throw new Und("factorial of an expression that does not grow"); if (L.c.v < 0) throw new Undef("factorial of a negative number");
		return xexp(xlnGamma1(a));
	}
	// value of an exact polynomial in n on this residue class: {per, val} with val exact at n = CJ
	function polyAt(a, what) {
		if (a.e) throw new Und(what); var den = 1, v = ZERO;
		a.t.forEach(function (x) { if (x.th || !(isOne(x.m) || ipow(x.m)) || !x.c.q || x.c.k) throw new Und(what); den = lcm(den, x.c.d); v = add(v, mul(x.c, Q(BigInt(CJ) ** BigInt(ipow(x.m))))); });
		return { den: den, val: v };
	}
	function parity(a) { // +1 / -1 for an integer-valued exponent
		var p = polyAt(a, "the sign pattern could not be read"); if (2 * p.den > 48) throw new Und("the sign pattern is too long"); needClass(2 * p.den);
		if (!isInt(p.val)) throw new Undef("a root of a negative number"); return p.val.n % BigInt(2) === B0 ? 1 : -1;
	}
	function xpow(a, b) {
		var c = constOf(b); if (c) return xpowc(a, c);
		if (isZeroX(a)) { if (plainLead(b) && b.t[0].c.v > 0) return a; throw new Undef("division by zero"); }
		var L = plainLead(a), s = 1; if (!L) throw new Und("the base of a power could not be sized");
		if (L.c.v < 0) { s = parity(b); a = xneg(a); }
		var r = xexp(xmul(b, xln(a))); return s < 0 ? xneg(r) : r;
	}
	function xabs(a) { var L = plainLead(a); if (L) return L.c.v < 0 ? xneg(a) : a; if (isZeroX(a)) return a; return { t: [], e: lead(a) }; }
	function xfloor(a, up) {
		var c = constOf(a); if (c && c.q && !c.k) { var f = c.n / c.d; if (c.n % c.d !== B0 && c.n < B0) f -= B1; if (up && f * c.d !== c.n) f += B1; return X(Q(f)); }
		var p = polyAt(a, "floor of an expression that is not a polynomial"); if (p.den > 48) throw new Und(); needClass(p.den);
		var v = p.val, fl = v.n / v.d; if (v.n % v.d !== B0 && v.n < B0) fl -= B1; if (up && fl * v.d !== v.n) fl += B1; return xadd(a, X(sub(Q(fl), v)));
	}
	function half(a) { return scale(a, HALF); }
	// tree -> expansion
	function expand(n) {
		if (n._x && n._xk === K + "/" + CM + "/" + CJ) return n._x;
		var r = ex(n); n._x = r; n._xk = K + "/" + CM + "/" + CJ; return r;
	}
	function ex(n) {
		var a, b, i;
		switch (n.t) {
			case "num": return X(n.v);
			case "const": return X(n.name === "pi" ? PI : F(Math.E, 4e-16));
			case "var": return X(ONE, Mn);
			case "+": a = X(ZERO); for (i = 0; i < n.a.length; i++) a = xadd(a, expand(n.a[i])); return a;
			case "*": a = X(ONE); for (i = 0; i < n.a.length; i++) a = xmul(a, expand(n.a[i])); return a;
			case "neg": return xneg(expand(n.a));
			case "/": return xdiv(expand(n.a), expand(n.b));
			case "^": if (n.a.t === "const" && n.a.name === "e") return xexp(expand(n.b)); return xpow(expand(n.a), expand(n.b));
			case "fact": return xfact(expand(n.a));
			case "dfact":
				a = expand(n.a); var s; b = constOf(a); if (b) { var dv = 1; for (i = b.v; i > 1; i -= 2) dv *= i; return X(F(dv)); }
				s = parity(a); b = xmul(xexp(scale(s > 0 ? half(a) : half(xadd(a, X(ONE))), nln(Q(2)))), xfact(half(a))); return s > 0 ? b : scale(b, F(1 / Math.sqrt(Math.PI)));
			case "binom": a = expand(n.a); b = expand(n.b); return xdiv(xfact(a), xmul(xfact(b), xfact(xsub(a, b))));
			case "fn":
				a = expand(n.a);
				switch (n.f) {
					case "ln": return xln(a);
					case "log10": return scale(xln(a), inv(nln(Q(10))));
					case "logb": return xdiv(xln(a), xln(expand(n.b)));
					case "exp": return xexp(a);
					case "sqrt": return xpowc(a, HALF);
					case "cbrt": return xpowc(a, Q(1, 3));
					case "abs": return xabs(a);
					case "sin": return xsincos(a).s;
					case "cos": return xsincos(a).c;
					case "tan": b = xsincos(a); return xdiv(b.s, b.c);
					case "cot": b = xsincos(a); return xdiv(b.c, b.s);
					case "sec": return xinv(xsincos(a).c);
					case "csc": return xinv(xsincos(a).s);
					case "arctan": return xatan(a);
					case "arcsin": return xasin(a);
					case "arccos": return xsub(X(Q(1, 2, 1)), xasin(a));
					case "arccot": return xsub(X(Q(1, 2, 1)), xatan(a));
					case "sinh": return half(xsub(xexp(a), xexp(xneg(a))));
					case "cosh": return half(xadd(xexp(a), xexp(xneg(a))));
					case "tanh": b = xexp(scale(a, Q(-2))); if (plainLead(a) && msign(lead(a)) > 0 && a.t[0].c.v < 0) { b = xexp(scale(a, Q(2))); return xneg(xdiv(xsub(X(ONE), b), xadd(X(ONE), b))); } return xdiv(xsub(X(ONE), b), xadd(X(ONE), b));
					case "coth": return xinv(ex({ t: "fn", f: "tanh", a: n.a }));
					case "sech": return xinv(half(xadd(xexp(a), xexp(xneg(a)))));
					case "csch": return xinv(half(xsub(xexp(a), xexp(xneg(a)))));
					case "floor": return xfloor(a); case "ceil": return xfloor(a, true);
				}
		}
		throw new Und("this function is not supported");
	}

	/* ================= parser ================= */
	var FNS = { arcsinh: 0, arcsin: "arcsin", arccos: "arccos", arctan: "arctan", arccot: "arccot", asin: "arcsin", acos: "arccos", atan: "arctan", sinh: "sinh", cosh: "cosh", tanh: "tanh", coth: "coth", sech: "sech", csch: "csch", sin: "sin", cos: "cos", tan: "tan", tg: "tan", cot: "cot", sec: "sec", csc: "csc", log: "ln", ln: "ln", exp: "exp", sqrt: "sqrt", cbrt: "cbrt", abs: "abs", floor: "floor", ceil: "ceil", binom: "binom", choose: "binom", root: "root" };
	var FN_NAMES = Object.keys(FNS).sort(function (a, b) { return b.length - a.length; });
	var SUP = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁻": "-", "⁺": "+", "ⁿ": "n", "ᵏ": "k", "⁽": "(", "⁾": ")" };
	function clean(s) {
		s = String(s || "").replace(/[−–—]/g, "-").replace(/[×·⋅∙]/g, "*").replace(/÷/g, "/").replace(/π/g, " pi ").replace(/∞/g, "oo").replace(/√/g, " sqrt ").replace(/∛/g, " cbrt ").replace(/\*\*/g, "^").replace(/[\u00a0\u2009\u202f]/g, " ");
		s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺ⁿᵏ⁽⁾]+/g, function (m) { return "^(" + m.split("").map(function (c) { return SUP[c]; }).join("") + ")"; });
		s = s.replace(/^\s*\$+|\$+\s*$/g, "").replace(/\\[,;:! ]|\\q?quad\b|\\displaystyle|\\limits/g, " ").replace(/\\left\s*|\\right\s*|\\[bB]igg?[lr]?\s*/g, "").replace(/\\(cdot|times)/g, "*").replace(/\\div/g, "/").replace(/\\infty/g, "oo").replace(/\\pi/g, " pi ").replace(/\\lvert|\\rvert|\\vert/g, "|");
		// \frac{a}{b}, \binom{a}{b}, \sqrt[3]{x}
		for (var g = 0; g < 40; g++) {
			var m = /\\[dt]?(frac|binom)\s*/.exec(s); if (!m) break;
			var A = arg(s, m.index + m[0].length), B = A && arg(s, A.end); if (!B) throw new Bad("That LaTeX fraction is not complete.");
			s = s.slice(0, m.index) + (m[1] === "frac" ? "((" + A.s + ")/(" + B.s + "))" : " binom(" + A.s + "," + B.s + ")") + s.slice(B.end);
		}
		s = s.replace(/\\sqrt\s*\[([^\]]*)\]\s*\{/g, " root($1){").replace(/\\operatorname\s*\{([a-z]+)\}/gi, " $1 ").replace(/\\([a-zA-Z]+)/g, " $1 ").replace(/\{/g, "(").replace(/\}/g, ")").replace(/\[/g, "(").replace(/\]/g, ")");
		return s;
		function arg(s, i) { while (s[i] === " ") i++; if (s[i] !== "{") return s[i] ? { s: s[i], end: i + 1 } : null; for (var d = 0, j = i; j < s.length; j++) { if (s[j] === "{") d++; else if (s[j] === "}" && !--d) return { s: s.slice(i + 1, j), end: j + 1 }; } return null; }
	}
	// "sum from n=0 to oo of ...", "\sum_{n=1}^{\infty} ...", "a_n = ..." -> {expr, start, v}
	function strip(raw) {
		var s = String(raw || "").trim(), o = {}, m;
		m = /^\s*(?:\\sum|sum|series|Σ|∑)\s*(?:from\b)?\s*(?:_|\()?\s*[{(]?\s*([a-z])\s*=\s*(-?\d+)\s*[})]?\s*(?:,|\^|to|\.\.)?\s*[{(]?\s*(?:\\infty|∞|oo|inf(?:inity|ty)?)\s*[})]?\s*(?:of\b|\))?/i.exec(s);
		if (m) { o.v = m[1]; o.start = +m[2]; s = s.slice(m[0].length); } else s = s.replace(/^\s*(?:\\sum|sum of|sum|Σ|∑)\s+/i, "");
		m = /^\s*[ab]\s*(?:_\s*[{(]?\s*[a-z]\s*[})]?|\(\s*[a-z]\s*\)|ₙ|[a-z])\s*=/i.exec(s); if (m) s = s.slice(m[0].length);
		o.expr = s.trim(); return o;
	}
	function num(str) { var p = str.split("."), d = p[1] || ""; return { t: "num", v: Q(BigInt((p[0] || "0") + d), BigInt(10) ** BigInt(d.length)), s: str }; }
	function I(k) { return { t: "num", v: Q(k) }; }
	function parse(raw, wantVar) {
		var st = strip(raw), s = clean(st.expr), i = 0, vars = {}, toks = [], m;
		if (!s.trim()) throw new Bad("Type a formula for the terms, for example 1/n^2.");
		if (s.length > 400) throw new Bad("That formula is too long.");
		if (/\.\.\.|…/.test(s)) throw new Bad("Type the formula of the nth term, not the list of numbers. For 1 - 1/2 + 1/3 - ... that is (-1)^(n+1)/n.");
		while (i < s.length) {
			var r = s.slice(i), c = s[i];
			if (/\s/.test(c)) { i++; continue; }
			if ((m = /^(\d+\.?\d*|\.\d+)/.exec(r))) { toks.push({ k: "n", s: m[1] }); i += m[1].length; continue; }
			if (/^!!/.test(r)) { toks.push({ k: "!!" }); i += 2; continue; }
			if ("+-*/^()|!,_=".indexOf(c) >= 0) { toks.push({ k: c }); i++; continue; }
			if (/[A-Za-z]/.test(c)) {
				var lo = r.toLowerCase(), f = null, j;
				if (/^oo(?![a-z])|^infinity|^infty/.test(lo) && !/[a-z]/i.test(s[i - 1] || "")) throw new Bad("Infinity belongs above the Σ, not inside the formula.");
				if (/^log_?10(?![0-9])/.test(lo)) { m = /^log_?10/.exec(lo); toks.push({ k: "f", f: "log10" }); i += m[0].length; continue; }
				if (/^log_?2(?![0-9])\s*[(a-z]/.test(lo) && /^log_?2/.test(lo)) { m = /^log_?2/.exec(lo); toks.push({ k: "f", f: "log2" }); i += m[0].length; continue; }
				if (/^c\s*\(/.test(lo) && /^c\s*\([^()]*,/.test(lo)) { toks.push({ k: "f", f: "binom" }); i++; continue; }
				for (j = 0; j < FN_NAMES.length; j++) if (lo.indexOf(FN_NAMES[j]) === 0) { f = FN_NAMES[j]; break; }
				if (f) { if (!FNS[f]) throw new Bad(f + " is not supported."); toks.push({ k: "f", f: FNS[f] }); i += f.length; continue; }
				if (/^pi/.test(lo)) { toks.push({ k: "c", s: "pi" }); i += 2; continue; }
				if (c === "e") { toks.push({ k: "c", s: "e" }); i++; continue; }
				toks.push({ k: "v", s: c }); vars[c] = 1; i++; continue;
			}
			throw new Bad("I can't read the character “" + c + "”.");
		}
		var names = Object.keys(vars), v = wantVar || st.v || null;
		if (names.length > 1) {
			if (vars.x) throw new Bad("There is an x in the formula. Put a number in its place: this page tests series of numbers, and a power series is one series for each x.", { vars: names });
			throw new Bad("The formula has more than one letter (" + names.join(", ") + "). Use one letter, such as n.", { vars: names });
		}
		if (names.length) v = names[0];
		var p = 0;
		function pk() { return toks[p] ? toks[p].k : null; }
		function need(k, msg) { if (pk() !== k) throw new Bad(msg); p++; }
		function sum() {
			var a = [], s = 1; if (pk() === "+") p++; else if (pk() === "-") { p++; s = -1; }
			var x = prod(); a.push(s < 0 ? negT(x) : x);
			while (pk() === "+" || pk() === "-") { var o = toks[p++].k; x = prod(); a.push(o === "-" ? negT(x) : x); }
			return a.length === 1 ? a[0] : { t: "+", a: a };
		}
		function negT(x) { return x.t === "num" ? { t: "num", v: neg(x.v) } : { t: "neg", a: x }; }
		function starts(k) { return k === "n" || k === "v" || k === "c" || k === "f" || k === "("; }
		function prod() {
			var x = unary();
			for (;;) {
				if (pk() === "*") { p++; x = times(x, unary()); }
				else if (pk() === "/") { p++; x = { t: "/", a: x, b: unary() }; }
				else if (starts(pk()) || (pk() === "|" && !bar)) x = times(x, power());
				else return x;
			}
		}
		function times(a, b) { return a.t === "*" ? { t: "*", a: a.a.concat([b]) } : { t: "*", a: [a, b] }; }
		function unary() { if (pk() === "-") { p++; return negT(unary()); } if (pk() === "+") { p++; return unary(); } return power(); }
		var bar = 0;
		function power() {
			var a = post(); if (pk() !== "^") return a; p++;
			var b = pk() === "-" ? (p++, negT(power())) : pk() === "+" ? (p++, power()) : power(); return { t: "^", a: a, b: b };
		}
		function post() { var a = atom(); while (pk() === "!" || pk() === "!!") a = { t: toks[p++].k === "!" ? "fact" : "dfact", a: a }; return a; }
		function atom() {
			var t = toks[p]; if (!t) throw new Bad("The formula stops too early.");
			if (t.k === "n") { p++; return num(t.s); }
			if (t.k === "v") { p++; return { t: "var" }; }
			if (t.k === "c") { p++; return { t: "const", name: t.s }; }
			if (t.k === "(") { p++; var sb = bar; bar = 0; var x = sum(); bar = sb; need(")", "A closing bracket is missing."); return x.t === "+" || x.t === "neg" ? x : x; }
			if (t.k === "|") { p++; var sb2 = bar; bar = 1; var y = sum(); bar = sb2; need("|", "A closing | is missing."); return { t: "fn", f: "abs", a: y }; }
			if (t.k === "f") return func();
			if (t.k === ")") throw new Bad("There is a closing bracket too many, or an empty pair.");
			if (t.k === "=") throw new Bad("Type only the formula of the nth term, without an equals sign.");
			throw new Bad("Something is missing before “" + t.k + "”.");
		}
		function func() {
			var f = toks[p++].f, pw = null, base = null, a, b;
			if (f === "ln" && pk() === "_") { p++; base = atom(); }
			if (f === "root") { need("(", "Write root(3)(x)."); b = sum(); if (pk() === ",") { p++; a = sum(); need(")", "A closing bracket is missing."); return { t: "^", a: a, b: { t: "/", a: I(1), b: b } }; } need(")", "A closing bracket is missing."); a = atom(); return { t: "^", a: a, b: { t: "/", a: I(1), b: b } }; }
			if (f === "binom") { need("(", "Write binom(2n, n)."); a = sum(); need(",", "Write binom(2n, n), with a comma."); b = sum(); need(")", "A closing bracket is missing."); return { t: "binom", a: a, b: b }; }
			if (pk() === "^") { p++; pw = pk() === "-" ? (p++, negT(post())) : post(); }
			if (pk() === "(") { p++; var sb = bar; bar = 0; a = sum(); bar = sb; need(")", "A closing bracket is missing."); while (pk() === "!" && f !== "sqrt") { p++; a = { t: "fact", a: a }; } }
			else { // ln n, sin 2n, ln n^2, sin n pi
				if (pk() === "-") { p++; a = negT(chain()); } else a = chain();
			}
			var y;
			if (f === "log2") y = { t: "fn", f: "logb", a: a, b: I(2) }; else y = base ? { t: "fn", f: "logb", a: a, b: base } : { t: "fn", f: f, a: a };
			if (pw) {
				if (pw.t === "num" && pw.v.v === -1 && /^(sin|cos|tan|cot)$/.test(f)) return { t: "fn", f: "arc" + f, a: a };
				y = { t: "^", a: y, b: pw };
			}
			return y;
			function chain() {
				if (pk() === null || (!starts(pk()) && !(pk() === "|" && !bar))) throw new Bad("What is the " + f + " of? Write for example " + f + "(n).");
				if (pk() === "f") return power();
				var x = power(); while (pk() === "n" || pk() === "v" || pk() === "c") x = times(x, power()); return x;
			}
		}
		var tree = sum(); if (p < toks.length) throw new Bad(toks[p].k === ")" ? "There is a closing bracket too many." : toks[p].k === "=" ? "Type only the formula of the nth term, without an equals sign." : "I can't read the part after position " + p + ".");
		return { tree: tree, v: v || "n", start: st.start, expr: st.expr, hints: hints(st.expr, v || "n") };
	}
	// frequent slips: what was typed is legal but probably not what was meant
	function hints(s, v) {
		var out = [], t = s.replace(/\s+/g, ""), m;
		if ((m = new RegExp("\\(-1\\)\\^" + v + "([+-])1(?![0-9])").exec(t))) out.push({ msg: "I read this as (-1)^" + v + " " + m[1] + " 1.", fix: t.replace(m[0], "(-1)^(" + v + m[1] + "1)") });
		else if ((m = new RegExp("(\\d|[a-z)])\\^" + v + "([+-])(\\d+)(?=[*/)]|$)").exec(t)) && !/\(/.test(t.slice(0, m.index))) out.push({ msg: "I read the power as " + v + " only, then " + m[2] + " " + m[3] + ".", fix: t.replace(m[0], m[1] + "^(" + v + m[2] + m[3] + ")") });
		if (/^-1\^/.test(t)) out.push({ msg: "Without brackets, -1^" + v + " is always -1.", fix: t.replace(/^-1\^/, "(-1)^") });
		if ((m = new RegExp("/(\\d+(?:\\.\\d+)?|" + v + "(?:\\^\\d+)?|sqrt\\(?" + v + "\\)?)((?:" + v + "|ln|log|\\(|sqrt|\\d)[^+\\-/]*)$").exec(t)) && !/^\)/.test(m[2]) && bal(m[2])) out.push({ msg: "I read this as (" + t.slice(0, m.index) + "/" + m[1] + ") × " + m[2] + ".", fix: t.slice(0, m.index) + "/(" + m[1] + (/^\d/.test(m[2]) ? "*" : "") + m[2] + ")" });
		return out;
		function bal(x) { var d = 0; for (var i = 0; i < x.length; i++) { if (x[i] === "(") d++; if (x[i] === ")" && --d < 0) return false; } return d === 0; }
	}

	/* ================= the value of one term (doubles, with a wide-exponent fallback) ================= */
	var over = false, lost = false, noise = 0;   // lost: sin of a number too large to know; noise: relative digits lost by subtraction
	function gamma(x) {
		if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x));
		if (x === Math.floor(x) && x <= 171) { var r = 1; for (var i = 2; i < x; i++) r *= i; return r; }
		return Math.exp(lgam(x));
	}
	function lgam(x) { var s = 0; while (x < 12) { s -= Math.log(x); x++; } var i, r = (x - 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * Math.PI), p = 1 / x; for (i = 0; i < 6; i++) { r += BERN[i][0] / BERN[i][1] * p; p /= x * x; } return r + s; }
	function hasPi(n) { if (!n || typeof n !== "object") return false; if (n._pi === undefined) n._pi = n.t === "const" ? n.name === "pi" : Array.isArray(n.a) ? n.a.some(hasPi) : hasPi(n.a) || hasPi(n.b); return n._pi; }
	var S12 = [0, Math.sin(Math.PI / 12), 0.5, Math.SQRT1_2, Math.sqrt(3) / 2, Math.sin(5 * Math.PI / 12), 1];
	function snapSin(x, shift) { // sin(x + shift*pi/2), exact at multiples of pi/12
		var q = x / Math.PI * 12, r = Math.round(q); if (Math.abs(q - r) > 1e-9 * Math.max(1, Math.abs(q) * 1e-3)) return shift ? Math.cos(x) : Math.sin(x);
		r = (((r + 6 * shift) % 24) + 24) % 24; var s = 1; if (r >= 12) { s = -1; r -= 12; } if (r > 6) r = 12 - r; return s * S12[r];
	}
	function trigD(n, x, f) { var pi = hasPi(n), s = function () { return pi ? snapSin(x, 0) : Math.sin(x); }, c = function () { return pi ? snapSin(x, 1) : Math.cos(x); };
		return f === "sin" ? s() : f === "cos" ? c() : f === "tan" ? s() / c() : f === "cot" ? c() / s() : f === "sec" ? 1 / c() : 1 / s(); }
	function powD(a, b, nb) {
		if (a < 0 && b !== Math.round(b)) { var q = nb && constQ(nb); if (q && q.d % BigInt(2) === B1) { var r = Math.pow(-a, b); return q.n % BigInt(2) === B0 ? r : -r; } return NaN; }
		if (a === 0 && b < 0) return NaN; return Math.pow(a, b);
	}
	function constQ(n) { if (n._cq === undefined) { n._cq = null; if (!hasVar(n)) try { var c = constOf(expand(n)); if (c && c.q && !c.k) n._cq = c; } catch (e) { /* not a rational */ } } return n._cq; }
	function hasVar(n) { if (!n || typeof n !== "object") return false; if (n._hv === undefined) n._hv = n.t === "var" || (Array.isArray(n.a) ? n.a.some(hasVar) : hasVar(n.a) || hasVar(n.b)); return n._hv; }
	function evD(n, x) {
		var a, b, i, r;
		switch (n.t) {
			case "num": return n.v.v;
			case "const": return n.name === "pi" ? Math.PI : Math.E;
			case "var": return x;
			case "+": r = 0; b = 0; for (i = 0; i < n.a.length; i++) { a = evD(n.a[i], x); r += a; b = Math.max(b, Math.abs(a)); } if (Math.abs(r) < b * 0.1) noise += b * 4e-16 / Math.max(Math.abs(r), 1e-300); break;
			case "*": r = 1; for (i = 0; i < n.a.length; i++) r *= evD(n.a[i], x); break;
			case "neg": return -evD(n.a, x);
			case "/": a = evD(n.a, x); b = evD(n.b, x); if (b === 0) return NaN; r = a / b; break;
			case "^": r = powD(evD(n.a, x), evD(n.b, x), n.b); break;
			case "fact": a = evD(n.a, x); if (a < 0) return NaN; r = gamma(a + 1); break;
			case "dfact": a = evD(n.a, x); if (a < -1 || a !== Math.round(a)) return NaN; r = 1; for (i = a; i > 1; i -= 2) r *= i; break;
			case "binom": a = evD(n.a, x); b = evD(n.b, x); if (a === Math.round(a) && b === Math.round(b)) { if (b < 0 || b > a) return a < 0 ? NaN : 0; b = Math.min(b, a - b); r = 1; for (i = 1; i <= b; i++) r = r * (a - b + i) / i; } else r = gamma(a + 1) / gamma(b + 1) / gamma(a - b + 1); break;
			case "fn":
				a = evD(n.a, x);
				switch (n.f) {
					case "ln": r = a > 0 ? Math.log(a) : NaN; break; case "log10": r = a > 0 ? Math.log10(a) : NaN; break; case "logb": r = a > 0 ? Math.log(a) / Math.log(evD(n.b, x)) : NaN; break;
					case "exp": r = Math.exp(a); break; case "sqrt": r = Math.sqrt(a); break; case "cbrt": r = Math.cbrt(a); break; case "abs": r = Math.abs(a); break;
					case "sin": case "cos": case "tan": case "cot": case "sec": case "csc": if (Math.abs(a) > 1e15) { lost = true; return NaN; } r = trigD(n.a, a, n.f); if (!isFinite(r)) return NaN; break;
					case "arctan": r = Math.atan(a); break; case "arcsin": r = Math.asin(a); break; case "arccos": r = Math.acos(a); break; case "arccot": r = Math.PI / 2 - Math.atan(a); break;
					case "sinh": r = Math.sinh(a); break; case "cosh": r = Math.cosh(a); break; case "tanh": r = Math.tanh(a); break; case "coth": r = 1 / Math.tanh(a); break; case "sech": r = 1 / Math.cosh(a); break; case "csch": r = 1 / Math.sinh(a); break;
					case "floor": r = Math.floor(a + 1e-12); break; case "ceil": r = Math.ceil(a - 1e-12); break;
				}
		}
		if (r === Infinity || r === -Infinity) over = true;
		return r;
	}
	// wide numbers [m, e] = m * 2^e
	function W(m, e) { if (!m || !isFinite(m)) return [m, 0]; var k = Math.floor(Math.log2(Math.abs(m))); return [m / Math.pow(2, k), e + k]; }
	function wv(a) { return a[1] > 1023 ? a[0] * Infinity : a[1] < -1070 ? 0 : a[0] * Math.pow(2, a[1]); }
	function wmul(a, b) { return W(a[0] * b[0], a[1] + b[1]); }
	function wdiv(a, b) { return Math.abs(b[0]) === Infinity ? [isFinite(a[0]) ? 0 : NaN, 0] : b[0] === 0 ? [NaN, 0] : W(a[0] / b[0], a[1] - b[1]); }
	function wadd(a, b) { if (!a[0]) return b; if (!b[0]) return a; if (a[1] < b[1]) { var t = a; a = b; b = t; } var d = a[1] - b[1]; return d > 1070 ? a : W(a[0] + b[0] * Math.pow(2, -d), a[1]); }
	function wln(a) { return a[0] > 0 ? Math.log(a[0]) + a[1] * Math.LN2 : NaN; }
	function wexp(x) { if (x === Infinity) return [Infinity, 0]; if (x === -Infinity) return [0, 0]; var k = Math.floor(x / Math.LN2); return isFinite(x) ? W(Math.exp(x - k * Math.LN2), k) : [NaN, 0]; }
	function wpow(a, b, nb) {
		if (b === Infinity) { var l = wln([Math.abs(a[0]), a[1]]); return [l > 0 ? Infinity : l < 0 ? 0 : NaN, 0]; } if (b === -Infinity) return wdiv([1, 0], wpow(a, Infinity));
		if (b === Math.round(b) && Math.abs(b) < 1e9) { var r = [1, 0], p = a, k = Math.abs(b); while (k) { if (k % 2) r = wmul(r, p); k = Math.floor(k / 2); if (k) p = wmul(p, p); } return b < 0 ? wdiv([1, 0], r) : r; }
		if (a[0] < 0) { var q = nb && constQ(nb); if (q && q.d % BigInt(2) === B1) { var t = wpow([-a[0], a[1]], b); return q.n % BigInt(2) === B0 ? t : [-t[0], t[1]]; } return [NaN, 0]; }
		return a[0] === 0 ? (b > 0 ? a : [NaN, 0]) : wexp(b * wln(a));
	}
	var FT = [[1, 0]];
	function wfact(x) { if (x < 0) return [NaN, 0]; if (x === Math.round(x) && x < 60000) { while (FT.length <= x) FT.push(wmul(FT[FT.length - 1], W(FT.length, 0))); return FT[x]; } return wexp(lgam(x + 1)); }
	function evW(n, x) {
		var a, b, i, r;
		switch (n.t) {
			case "+": r = [0, 0]; for (i = 0; i < n.a.length; i++) r = wadd(r, evW(n.a[i], x)); return r;
			case "*": r = [1, 0]; for (i = 0; i < n.a.length; i++) r = wmul(r, evW(n.a[i], x)); return r;
			case "neg": a = evW(n.a, x); return [-a[0], a[1]];
			case "/": return wdiv(evW(n.a, x), evW(n.b, x));
			case "^": return n.a.t === "const" && n.a.name === "e" ? wexp(wv(evW(n.b, x))) : wpow(evW(n.a, x), wv(evW(n.b, x)), n.b);
			case "fact": return wfact(wv(evW(n.a, x)));
			case "dfact": a = wv(evW(n.a, x)); if (a < -1 || a !== Math.round(a)) return [NaN, 0]; return a % 2 ? wdiv(wfact(a + 1), wmul(wpow([1, 1], (a + 1) / 2), wfact((a + 1) / 2))) : wmul(wpow([1, 1], a / 2), wfact(a / 2));
			case "binom": a = wv(evW(n.a, x)); b = wv(evW(n.b, x)); return b < 0 || b > a ? [0, 0] : wdiv(wfact(a), wmul(wfact(b), wfact(a - b)));
			case "fn":
				a = evW(n.a, x);
				if (n.f === "ln") return W(wln(a), 0); if (n.f === "log10") return W(wln(a) / Math.LN10, 0); if (n.f === "logb") return W(wln(a) / wln(evW(n.b, x)), 0);
				if (n.f === "exp") return wexp(wv(a)); if (n.f === "sqrt") return wpow(a, 0.5); if (n.f === "cbrt") return a[0] < 0 ? [-wpow([-a[0], a[1]], 1 / 3)[0], wpow([-a[0], a[1]], 1 / 3)[1]] : wpow(a, 1 / 3); if (n.f === "abs") return [Math.abs(a[0]), a[1]];
				if (/^(sinh|cosh|sech|csch)$/.test(n.f)) { b = wv(a); r = /sinh|csch/.test(n.f) ? wadd(wexp(b), [-wexp(-b)[0], wexp(-b)[1]]) : wadd(wexp(b), wexp(-b)); r = wmul(r, [0.5, 0]); return /^s?.?sech|csch/.test(n.f) ? wdiv([1, 0], r) : r; }
				b = wv(a); return W(evD({ t: "fn", f: n.f, a: { t: "num", v: { v: b }, _pi: hasPi(n.a), _hv: false } }, 0), 0);
			default: return W(evD(n, x), 0);
		}
	}
	function term(tree, n) { over = false; lost = false; noise = 0; var r = evD(tree, n); if (!over) return r; return wv(evW(tree, n)); }
	function termW(tree, n) { over = false; lost = false; noise = 0; var r = evD(tree, n); return over || r === 0 ? evW(tree, n) : W(r, 0); }

	/* ================= verdict ================= */
	function clone(n, f) { // copy with n -> f(n) replaced
		if (n.t === "var") return f || { t: "var" }; var o = { t: n.t }; ["name", "v", "f", "s"].forEach(function (k) { if (n[k] !== undefined) o[k] = n[k]; });
		if (Array.isArray(n.a)) o.a = n.a.map(function (x) { return clone(x, f); }); else if (n.a) o.a = clone(n.a, f); if (n.b) o.b = clone(n.b, f); return o;
	}
	function fine(n) { // numbers so fine that a float cancellation proves nothing
		var bad = false; (function w(x) { if (!x || typeof x !== "object") return; if (!hasVar(x) && x.t !== "const") { var q = x.t === "num" ? x.v : constQ(x); if (q && q.q && (q.d > BigInt(100000) || (q.n % BigInt(10) !== B0 && babs(q.n) > BigInt(10000000)))) bad = true; } if (Array.isArray(x.a)) x.a.forEach(w); else w(x.a); w(x.b); })(n); return bad;
	}
	function withClasses(fn) { // run fn(m) with enough residue classes
		var m = 1; for (var g = 0; g < 8; g++) { try { CM = m; return fn(m); } catch (e) { if (e && e.needM) { m = e.needM; if (m > 48) throw new Und("the sign pattern is too long"); } else throw e; } } throw new Und();
	}
	function expansions(tree, k) { K = k; return withClasses(function (m) { var out = []; for (CJ = 0; CJ < m; CJ++) out.push(expand(tree)); return out; }); }
	function monoVal(m, x) { return Math.exp(monoLn(m, x)); }
	function monoLn(m, x) { // ln M(x)
		var L = Math.log(x), s = 0, i; for (i = 0; i < 4; i++) { var p = m.p[i].v; if (p) s += p * Math.log(i === 0 ? x : i === 1 ? L : i === 2 ? Math.log(L) : Math.log(Math.log(L))); } m.E.forEach(function (e) { s += e.c.v * monoVal(e.m, x); }); return s;
	}
	// the expansion must agree with real terms, or it is not used
	function agrees(tree, cls) {
		var m = cls.length, pts = [400, 3000, 20000], bad = 0, seen = 0;
		pts.forEach(function (N) {
			for (var j = 0; j < Math.min(m, 6); j++) {
				var n = N + (((j - N) % m) + m) % m, c = cls[j], w = termW(tree, n); if (!isFinite(w[0]) || noise > 1e-8) continue;
				if (isZeroX(c)) { if (Math.abs(wv(w)) > 1e-6) bad++; seen++; continue; }
				var L = monoLn(lead(c), n); if (!isFinite(L)) continue;
				var got = w[0] === 0 ? 0 : Math.sign(w[0]) * Math.exp(Math.max(-700, Math.min(700, wln([Math.abs(w[0]), w[1]]) - L))), want = 0;
				c.t.forEach(function (t) { want += t.c.v * (t.th ? Math.cos(t.th * n + t.ph) : 1) * Math.exp(monoLn(t.m, n) - L); });
				var er = c.e ? Math.exp(Math.min(700, monoLn(c.e, n) - L)) : 0, scaleC = c.t.reduce(function (a, t) { return Math.max(a, Math.abs(t.c.v)); }, 1);
				if (!isFinite(want) || !isFinite(er)) continue; seen++;
				if (Math.abs(got - want) > 1e-5 * scaleC * Math.max(1, Math.abs(L) * 1e-6) + 1e4 * er * scaleC && er < 1e-2) {
					// terms that nearly cancel lose digits in doubles: compare only when the term itself is not tiny next to its parts
					if (Math.exp(Math.min(0, L)) > 1e-9 || Math.abs(got) > 1e3 * (Math.abs(want) + 1)) bad++;
				}
			}
		});
		return !bad;
	}
	function decide(cls) { // -> {v: abs|cond|div|zero, why, ...} or throws Und
		var m = cls.length, i, all0 = cls.every(isZeroX); if (all0) return { v: "zero" };
		var big = null;
		cls.forEach(function (c, j) { if (isZeroX(c)) return; var s = msign(lead(c)); if (s >= 0) { if (!c.t.length) throw new Und("the size of the terms is not known"); if (!big) big = { j: j, s: s, c: c }; } });
		if (big) return { v: "div", why: "terms", cls: cls, big: big };
		if (cls.every(function (c) { return isZeroX(c) || summable(lead(c)); })) return { v: "abs", bound: cls.some(function (c) { return !isZeroX(c) && !c.t.length; }) };
		// not absolutely convergent as long as a class has a true non-summable leading term
		var trueLead = cls.some(function (c) { return c.t.length && !summable(c.t[0].m); });
		var grp = [], worst = null, waves = false;
		cls.forEach(function (c) {
			if (c.e && !summable(c.e)) worst = mx(worst, c.e);
			c.t.forEach(function (t) { if (summable(t.m)) return; if (t.th) { waves = true; return; } for (i = 0; i < grp.length; i++) if (meq(grp[i].m, t.m)) { grp[i].c = add(grp[i].c, t.c); grp[i].k++; return; } grp.push({ m: t.m, c: t.c, k: 1 }); });
		});
		grp.sort(function (a, b) { return cmp(b.m, a.m); });
		for (i = 0; i < grp.length; i++) {
			if (z(grp[i].c)) continue; if (worst && cmp(grp[i].m, worst) <= 0) throw new Und("error term too large");
			return { v: "div", why: "mean", m: grp[i].m, c: mul(grp[i].c, Q(1, m)), first: i === 0 && !waves, waves: waves, grp: grp };
		}
		if (worst) throw new Und("error term too large"); if (!trueLead) throw new Und();
		return { v: "cond", waves: waves, grp: grp };
	}
	// |g(n)| * positive: handled through g itself
	function outerAbs(n) { var hit = false; function w(x) { if (x.t === "fn" && x.f === "abs") { hit = true; return x.a; } if (x.t === "*") return { t: "*", a: x.a.map(w) }; if (x.t === "/") return { t: "/", a: w(x.a), b: w(x.b) }; if (x.t === "neg") return { t: "neg", a: w(x.a) }; return x; } var g = w(n); return hit ? g : null; }

	function analyze(tree, start) {
		var res = { start: start, tree: tree }, i, n, firstBad = null, lastBad = null, nBad = 0, scan = 3000;
		strict = false; CM = 1; CJ = 0; K = 8; strict = fine(tree);
		for (n = start; n < start + scan; n++) { var w = termW(tree, n); if (isNaN(w[0]) && !lost) { if (firstBad === null) firstBad = n; lastBad = n; nBad++; } }
		res.from = start;
		if (nBad) { res.badAt = firstBad; res.nBad = nBad; if (lastBad > start + scan - 200) { res.v = "undef"; res.msg = "a real number"; return res; } res.from = lastBad + 1; }
		var ks = [7, 11, 16], err = null, d = null, cls = null;
		for (i = 0; i < ks.length && !d; i++) {
			try { cls = expansions(tree, ks[i]); if (!agrees(tree, cls)) { err = new Und("the check against real terms failed"); cls = null; break; } d = decide(cls); }
			catch (e) { if (e && e.undef) { res.v = "undef"; res.msg = e.message; return res; } if (e && (e.und || e.needM || e instanceof RangeError)) { err = e; continue; } throw e; }
		}
		if (!d) { // |sin n|/n and friends
			var g = outerAbs(tree);
			if (g) try {
				var gc = expansions(g, 11); if (agrees(g, gc) && gc.every(function (c) { return isZeroX(c) || c.t.length; })) {
					var sgn = 0; for (n = 500; n < 560; n++) { var tv = Math.sign(term(tree, n)); if (tv && !sgn) sgn = tv; if (tv && tv !== sgn) sgn = 2; }
					if (sgn !== 2) d = gc.every(function (c) { return isZeroX(c) || summable(lead(c)); }) ? { v: "abs", bound: true } : { v: "div", why: "abswave", m: mostOf(gc) };
					cls = gc.map(function (c) { return { t: [], e: isZeroX(c) ? null : lead(c) }; });
				}
			} catch (e) { if (!(e && (e.und || e.undef || e.needM))) throw e; }
		}
		if (!d) { res.v = "none"; res.msg = (err && err.message) || ""; return res; }
		res.v = d.v; res.d = d; res.cls = cls; res.m = cls.length;
		if (d.v === "zero") { res.sum = { x: 0, exact: "0", how: "zero", digits: 15 }; return res; }
		res.lim = limitOf(cls); res.root = rootLimit(cls); res.ratio = ratioLimit(tree);
		res.alt = alternating(tree, res);
		res.shape = shape(tree, res);
		if (d.v !== "div") res.sum = findSum(tree, res); else res.tele = teleDiff(tree, res);
		return res;
	}
	function mostOf(cls) { var m = null; cls.forEach(function (c) { if (!isZeroX(c)) m = mx(m, lead(c)); }); return m; }
	function limitOf(cls) { // {k: 'zero'|'num'|'inf'|'none', c}
		var out = null; for (var i = 0; i < cls.length; i++) {
			var c = cls[i], r; if (isZeroX(c)) r = { k: "zero" }; else { var s = msign(lead(c)); if (s < 0) r = { k: "zero" }; else if (!plainLead(c)) return { k: "none" }; else r = s > 0 ? { k: "inf", s: sg(c.t[0].c) } : { k: "num", c: c.t[0].c }; }
			if (!out) out = r; else if (out.k !== r.k || (r.k === "num" && !same(r.c, out.c)) || (r.k === "inf" && r.s !== out.s)) return { k: "none", grows: out.k === "inf" && r.k === "inf" };
		} return out;
	}
	// lim |a_n|^(1/n): from the leading sizes. {x, tex} (0, a number, or Infinity)
	function rootLimit(cls) {
		var best = null; for (var i = 0; i < cls.length; i++) { if (isZeroX(cls[i])) continue; if (!cls[i].t.length) return null; best = mx(best, lead(cls[i])); } if (!best) return null;
		var r = ONE, x = null; best.E.forEach(function (e) { var s = cmp(e.m, Mn); if (s > 0 && (!x || cmp(e.m, x.m) > 0)) x = e; if (s === 0) r = nexp(e.c); });
		// n ln n style growth
		if (x) return { x: sg(x.c) < 0 ? 0 : Infinity }; return { x: r.v, c: r, one: r === ONE || Math.abs(r.v - 1) < 1e-13 };
	}
	function ratioLimit(tree) { // lim |a(n+1)/a(n)|
		try {
			var q = { t: "/", a: clone(tree, { t: "+", a: [{ t: "var" }, I(1)] }), b: clone(tree) }, c = expansions(q, 7), out = null;
			for (var i = 0; i < c.length; i++) { var x = c[i], L = plainLead(x), r; if (!L) return null; var s = msign(L.m); r = s < 0 ? { x: 0 } : s > 0 ? { x: Infinity } : { x: Math.abs(L.c.v), c: L.c.v < 0 ? neg(L.c) : L.c }; if (out && Math.abs(out.x - r.x) > 1e-12 && out.x !== r.x) return null; out = r; }
			if (out && out.c) out.one = Math.abs(out.x - 1) < 1e-13; return out;
		} catch (e) { if (e && (e.und || e.undef || e.needM)) return null; throw e; }
	}

	/* ---------- alternating: a_n = sign * b_n ---------- */
	function factors(n, up, out) { if (n.t === "*") n.a.forEach(function (x) { factors(x, up, out); }); else if (n.t === "/") { factors(n.a, up, out); factors(n.b, !up, out); } else if (n.t === "neg") { out.push({ x: I(-1), up: up }); factors(n.a, up, out); } else out.push({ x: n, up: up }); return out; }
	function rebuild(fs) { var a = [], b = []; fs.forEach(function (f) { (f.up ? a : b).push(f.x); }); var A = !a.length ? I(1) : a.length === 1 ? a[0] : { t: "*", a: a }; return b.length ? { t: "/", a: A, b: b.length === 1 ? b[0] : { t: "*", a: b } } : A; }
	function isM1(x) { return x.t === "num" && x.v.q && x.v.n === -B1 && x.v.d === B1; }
	function linPi(x) { // is x = pi * (odd integer * n + integer)?
		return hasPi(x);
	}
	function alternating(tree, res) {
		if (res.m % 2) return null;
		var fs = factors(tree, true, []), signs = 0, out = [], i;
		fs.forEach(function (f) {
			var x = f.x;
			if (x.t === "^" && hasVar(x.b) && !hasVar(x.a)) {
				var c = constQ(x.a);
				if (c && c.n < B0) { signs++; if (c.n === -B1 && c.d === B1) return; out.push({ x: { t: "^", a: qTree(neg(c)), b: x.b }, up: f.up }); return; }
			}
			if (x.t === "fn" && x.f === "cos" && linPi(x.a)) { var ok = true; for (var n = 1; n < 30; n++) if (Math.abs(Math.abs(evD(x, n)) - 1) > 1e-9) ok = false; if (ok) { signs++; return; } }
			if (x.t === "num" && x.v.v < 0) { if (!isM1(x)) out.push({ x: { t: "num", v: neg(x.v) }, up: f.up }); return; }
			out.push(f);
		});
		if (!signs) return null;
		var b = rebuild(out), s0 = 0, s, N0 = null, inc = false, eq = true, prev = null, n, last = res.from + 4000;
		// from where on: b_n >= 0, signs flip every step
		var flipFrom = res.from, posFrom = res.from, decFrom = res.from;
		for (n = res.from; n < last; n++) {
			var bw = termW(b, n), aw = termW(tree, n), sb = Math.sign(bw[0]), sa = Math.sign(aw[0]); if (!isFinite(bw[0])) return null;
			if (sb < 0) posFrom = n + 1; if (prev) { if (sa * prev.sa >= 0) flipFrom = n; var dl = bw[0] === 0 ? -Infinity : wln([Math.abs(bw[0]), bw[1]]); if (dl > prev.l + 1e-12 * Math.max(1, Math.abs(dl))) decFrom = n; prev = { sa: sa, l: dl }; } else prev = { sa: sa, l: bw[0] === 0 ? -Infinity : wln([Math.abs(bw[0]), bw[1]]) };
		}
		if (flipFrom > last - 2000 || posFrom > last - 2000) return null;
		var bc; try { bc = expansions(b, 7); } catch (e) { return null; }
		if (bc.length !== 1) return null;                 // b_n itself still jumps between patterns
		return { b: b, bx: bc[0], from: Math.max(flipFrom, posFrom, res.from), dec: decFrom > last - 1000 ? null : Math.max(decFrom, flipFrom, posFrom), sign: term(tree, Math.max(flipFrom, posFrom) + (Math.max(flipFrom, posFrom) % 2 ? 1 : 0)) < 0 ? -1 : 1, lim: limitOf(bc), summable: isZeroX(bc[0]) || summable(lead(bc[0])) };
	}
	function qTree(q) { return q.d === B1 ? { t: "num", v: q } : { t: "/", a: I(q.n), b: I(q.d) }; }

	/* ---------- what kind of series is it ---------- */
	function poly1(cls) { return cls.length && cls.every(function (c) { return !c.e && c.t.length === 1 && !c.t[0].th; }); }
	function rate(c) { return c.m.E.length === 1 && meq(c.m.E[0].m, Mn) ? c.m.E[0].c : null; }
	function shape(tree, res) {
		var cls = res.cls, o = {}, t0;
		if (poly1(cls)) {
			t0 = cls[0].t[0]; var sameM = cls.every(function (c) { return meq(c.t[0].m, t0.m); });
			if (sameM) {
				var noPow = t0.m.p.every(z), r = rate(t0), signsFlip = cls.length === 1 || (cls.length === 2 && same(cls[0].t[0].c, neg(cls[1].t[0].c)));
				if (signsFlip && noPow && (r || !t0.m.E.length)) { o.kind = "geometric"; var rv = Math.exp(r ? r.v : 0) * (cls.length === 2 ? -1 : 1); o.r = exactRatio(tree, res.from, rv); o.a = term(tree, res.from); return o; }
				if (!t0.m.E.length && z(t0.m.p[1]) && z(t0.m.p[2]) && z(t0.m.p[3]) && !z(t0.m.p[0]) && cls.length === 1) { o.kind = "p"; o.p = neg(t0.m.p[0]); o.c = t0.c; return o; }
			}
		}
		var has = { fact: false, nn: false, npow: false, trig: false, ln: false };
		(function w(x) { if (!x || typeof x !== "object") return; if (/^(fact|dfact|binom)$/.test(x.t) && hasVar(x)) has.fact = true; if (x.t === "^" && hasVar(x.b)) { if (hasVar(x.a)) has.nn = true; else has.npow = true; } if (x.t === "fn" && x.f === "exp") has.npow = true; if (x.t === "fn" && /^(sin|cos)$/.test(x.f)) has.trig = true; if (x.t === "fn" && /^(ln|log10|logb)$/.test(x.f)) has.ln = true; if (Array.isArray(x.a)) x.a.forEach(w); else w(x.a); w(x.b); })(tree);
		o.has = has;
		var fs = factors(tree, true, []).filter(function (f) { return hasVar(f.x) && !(f.x.t === "^" && !hasVar(f.x.a) && Math.abs(evD(f.x.a, 1)) === 1); });
		o.nthPower = fs.length > 0 && fs.every(function (f) { return f.x.t === "^" && hasVar(f.x.b); }) && !has.fact;
		var L = null; cls.forEach(function (c) { if (!isZeroX(c)) L = mx(L, lead(c)); });
		if (res.root && res.root.x !== 1 && !res.root.one) o.kind = o.nthPower && (has.nn || !res.ratio) ? "root" : res.ratio ? "ratio" : "root";
		else if (L && L.E.length === 0 && same(L.p[0], Q(-1)) && (!z(L.p[1]) || !z(L.p[2]))) o.kind = "integral";
		else if (L && L.E.length === 0 && !z(L.p[1])) o.kind = "logcompare";
		else o.kind = "compare";
		o.lead = L; return o;
	}
	// geometric ratio as an exact fraction when it is one
	function exactRatio(tree, s, rv) { try { var a = evQ(tree, s), b = evQ(tree, s + 1); if (a && b && a.n !== B0) { var r = mul(b, inv(a)); if (r.q && Math.abs(r.v - rv) < 1e-9 * Math.abs(rv)) return r; } } catch (e) { /* not rational */ } return F(rv); }
	// exact rational value of the term, or null
	function evQ(n, x) {
		var a, b, r, i;
		switch (n.t) {
			case "num": return n.v.k ? null : n.v; case "var": return Q(x); case "const": return null;
			case "+": r = ZERO; for (i = 0; i < n.a.length; i++) { a = evQ(n.a[i], x); if (!a) return null; r = add(r, a); } return r.q ? r : null;
			case "*": r = ONE; for (i = 0; i < n.a.length; i++) { a = evQ(n.a[i], x); if (!a) return null; r = mul(r, a); } return r.q ? r : null;
			case "neg": a = evQ(n.a, x); return a && neg(a);
			case "/": a = evQ(n.a, x); b = evQ(n.b, x); if (!a || !b) return null; r = mul(a, inv(b)); return r.q ? r : null;
			case "^": a = evQ(n.a, x); b = evQ(n.b, x); if (!a || !b || !isInt(b)) return null; r = npow(a, b); return r.q ? r : null;
			case "fact": a = evQ(n.a, x); return a && isInt(a) && a.v >= 0 && a.v <= 40 ? Q(fact(a.v)) : null;
			case "fn": if (/^(sin|cos)$/.test(n.f) && hasPi(n.a)) { var v = evD(n, x); if (Math.abs(v * 2 - Math.round(v * 2)) < 1e-12) return Q(Math.round(v * 2), 2); return null; } if (n.f === "sqrt") { a = evQ(n.a, x); if (!a || a.v < 0) return null; r = npow(a, HALF); return r.q ? r : null; } if (n.f === "abs") { a = evQ(n.a, x); return a && (a.v < 0 ? neg(a) : a); } return null;
		}
		return null;
	}

	/* ================= sums ================= */
	function findSum(tree, res) {
		var s = res.from, num = numericSum(tree, res), ex = null;
		[geoSum, teleSum, ratSum, lnSum].forEach(function (f) { if (!ex) try { ex = f(tree, res); } catch (e) { if (!(e && (e.und || e.undef || e.needM || e.bad))) throw e; } });
		if (ex && num && num.digits >= 5 && Math.abs(ex.x - num.x) > Math.pow(10, -num.digits + 2) * Math.max(1, Math.abs(num.x))) ex = null;     // an exact form that disagrees with the numbers is not shown
		if (ex) { ex.digits = 15; return ex; }
		if (num && num.digits >= 11) { var g = recognise(num.x, num.digits); if (g) { num.exact = g.tex; num.exactText = g.text; num.how = "match"; } }
		return num;
	}
	// P(n) r^n, exact
	function geoSum(tree, res) {
		var cls = res.cls, m = cls.length, dmax = 0, R = null, ok = cls.every(function (c) { return !c.e && c.t.every(function (t) { var r = rate(t); if (t.th || !r || !isPolyPow(t.m)) return false; if (R === null) R = r; if (!same(R, r)) return false; dmax = Math.max(dmax, t.m.p[0].v); return true; }); });
		if (!ok || R === null || m > 2) return null;
		var s = res.from, a = [], i, q; for (i = 0; i < 2 * dmax + 6; i++) { q = evQ(tree, s + i); if (!q) { a = null; break; } a.push(q); }
		var rv = Math.exp(R.v), sgn = m === 2 ? -1 : 1;
		if (!a) { if (dmax) return null; var a0 = term(tree, s), r = rv * sgn; if (Math.abs(term(tree, s + 1) / a0 - r) > 1e-9) return null; return { x: a0 / (1 - r), how: "geo", r: r, a: a0 }; }
		var rq = toQ(rv * sgn); if (!rq) return null;
		var list = [a], d; for (d = 0; d <= dmax; d++) { var b = []; for (i = 0; i + 1 < list[d].length; i++) b.push(sub(list[d][i + 1], mul(rq, list[d][i]))); list.push(b); }
		if (!list[dmax + 1].length || !list[dmax + 1].every(z)) return null;
		var S = ZERO; for (d = dmax; d >= 0; d--) S = mul(add(list[d][0], S), inv(sub(ONE, rq)));
		return S.q ? { x: S.v, exact: qtex(S), exactText: qtext(S), how: dmax ? "polygeo" : "geo", r: rq, a: a[0], deg: dmax } : null;
	}
	function isPolyPow(m) { return isInt(m.p[0]) && m.p[0].v >= 0 && z(m.p[1]) && z(m.p[2]) && z(m.p[3]); }
	function toQ(v) { var a = Math.abs(v), h0 = 0, h1 = 1, k0 = 1, k1 = 0, x = a; for (var i = 0; i < 12; i++) { var f = Math.floor(x), h = f * h1 + h0, k = f * k1 + k0; h0 = h1; h1 = h; k0 = k1; k1 = k; if (k > 1e6) return null; if (Math.abs(h / k - a) < 1e-14 * Math.max(1, a)) return Q(v < 0 ? -h : h, k); x = 1 / (x - f); } return null; }
	// g(n) - g(n+1) written out as two terms (or one ln / arctan difference)
	function teleDiff(tree, res) {
		var parts = tree.t === "+" ? tree.a : null, i, j, s = res.from; if (!parts || parts.length !== 2) return null;
		for (i = 0; i < 2; i++) for (j = 0; j < 2; j++) {
			var g = parts[i], sh = clone(g, { t: "+", a: [{ t: "var" }, I(j ? -1 : 1)] }), ok = true;
			for (var n = s + 1; n < s + 8 && ok; n++) { var A = term(parts[1 - i], n), B = -term(sh, n); if (!(Math.abs(A - B) <= 1e-13 * Math.max(Math.abs(A), Math.abs(B), 1e-300))) ok = false; }
			if (!ok) continue;
			// a_n = g(n) - g(n+1) (j = 0) or g(n) - g(n-1) (j = 1)
			var gg = j ? { t: "neg", a: clone(g, { t: "+", a: [{ t: "var" }, I(-1)] }) } : g;     // a_n = gg(n) - gg(n+1)
			if (j) { gg = { t: "neg", a: clone(parts[1 - i].t === "neg" ? parts[1 - i].a : { t: "neg", a: parts[1 - i] }) }; }
			var lim; try { lim = limitOf(expansions(gg, 7)); } catch (e) { return null; }
			return { g: gg, first: term(gg, s), lim: lim };
		}
		return null;
	}
	function teleSum(tree, res) {
		var t = teleDiff(tree, res); if (!t || !isFinite(t.first) || (t.lim.k !== "zero" && t.lim.k !== "num")) return null; var L = t.lim.k === "zero" ? ZERO : t.lim.c;
		var f = null; try { f = constOf(ex0(clone(t.g, I(res.from)))); } catch (e) { /* number only */ } var S = f ? sub(f, L) : F(t.first - L.v);
		return { x: S.v, exact: pretty(S, true), how: "tele", g: t.g, first: f || F(t.first), lim: L };
	}
	function ex0(n) { K = 7; CM = 1; CJ = 0; return expand(n); }
	/* rational functions of n (with (-1)^n, cos(n pi/2) ... per residue class): partial fractions + digamma values */
	function pAdd(a, b) { var r = [], i; for (i = 0; i < Math.max(a.length, b.length); i++) r.push(add(a[i] || ZERO, b[i] || ZERO)); return trim(r); }
	function pMul(a, b) { if (!a.length || !b.length) return []; var r = [], i, j; for (i = 0; i < a.length + b.length - 1; i++) r.push(ZERO); for (i = 0; i < a.length; i++) for (j = 0; j < b.length; j++) r[i + j] = add(r[i + j], mul(a[i], b[j])); return trim(r); }
	function trim(a) { while (a.length && z(a[a.length - 1])) a.pop(); if (a.length > 26 || a.some(function (c) { return !c.q; })) throw new Und(); return a; }
	function pEval(a, x) { var r = ZERO; for (var i = a.length - 1; i >= 0; i--) r = add(mul(r, x), a[i]); return r; }
	function pDivLin(a, r) { var b = [], c = ZERO; for (var i = a.length - 1; i > 0; i--) { c = add(a[i], mul(c, r)); b[i - 1] = c; } return b; }
	function rat(n, m, j) { // tree with n -> m k + j, as [P, Q] in k
		var a, b, i, r;
		switch (n.t) {
			case "num": if (n.v.k) throw new Und(); return [z(n.v) ? [] : [n.v], [ONE]]; case "var": return [trim([Q(j), Q(m)]), [ONE]]; case "neg": a = rat(n.a, m, j); return [a[0].map(neg), a[1]];
			case "+": r = [[], [ONE]]; n.a.forEach(function (x) { a = rat(x, m, j); r = [pAdd(pMul(r[0], a[1]), pMul(a[0], r[1])), pMul(r[1], a[1])]; }); return r;
			case "*": r = [[ONE], [ONE]]; n.a.forEach(function (x) { a = rat(x, m, j); r = [pMul(r[0], a[0]), pMul(r[1], a[1])]; }); return r;
			case "/": a = rat(n.a, m, j); b = rat(n.b, m, j); if (!b[0].length) throw new Undef(); return [pMul(a[0], b[1]), pMul(a[1], b[0])];
			case "^":
				if (hasVar(n.b)) { a = constQ(n.a); if (a && a.d === B1 && babs(a.n) === B1) { b = evQ(n.b, j + (j < 0 ? 4 * m : 0)); if (b && isInt(b)) return [[a.n > B0 || b.n % BigInt(2) === B0 ? ONE : Q(-1)], [ONE]]; } throw new Und(); }
				b = constQ(n.b); if (!b || !isInt(b) || Math.abs(b.v) > 8) throw new Und(); a = rat(n.a, m, j); if (b.v < 0) a = [a[1], a[0]]; r = [[ONE], [ONE]]; for (i = 0; i < Math.abs(b.v); i++) r = [pMul(r[0], a[0]), pMul(r[1], a[1])]; return r;
			case "fn": if (/^(sin|cos)$/.test(n.f) && hasPi(n.a)) { a = evQ(n, j); b = evQ(n, j + m); if (a && b && same(a, b)) return [z(a) ? [] : [a], [ONE]]; }
		}
		throw new Und();
	}
	function ratRoots(p) { // all roots rational? [{r, k}]
		var out = [], g = 0;
		while (p.length > 1 && g++ < 30) {
			var L = B1; p.forEach(function (c) { L = L * c.d / bgcd(L, c.d); }); var c = p.map(function (x) { return x.n * (L / x.d); }), root = null;
			if (c[0] === B0) root = ZERO; else {
				var A = babs(c[0]), C = babs(c[c.length - 1]); if (A > BigInt(4000000) || C > BigInt(400000)) { var gg = c.reduce(function (x, y) { return bgcd(x, y); }, B0); A /= gg; C /= gg; if (A > BigInt(4000000) || C > BigInt(400000)) return null; }
				var da = divs(Number(A)), dc = divs(Number(C)); outer: for (var i = 0; i < da.length; i++) for (var j = 0; j < dc.length; j++) for (var s = -1; s < 2; s += 2) { var q = Q(s * da[i], dc[j]); if (z(pEval(p, q))) { root = q; break outer; } }
			}
			if (!root) return null; var hit = out.filter(function (o) { return same(o.r, root); })[0]; if (hit) hit.k++; else out.push({ r: root, k: 1 }); p = pDivLin(p, root);
		} return out;
	}
	function divs(n) { var r = []; for (var i = 1; i * i <= n; i++) if (n % i === 0) { r.push(i); if (i * i !== n) r.push(n / i); } return r; }
	function ratSum(tree, res) {
		if (res.from < 0) return null; var m = res.m, s = res.from, tot = {}, lin = {}, j, pf = null, pfr = null, addTo = function (o, k, v) { o[k] = add(o[k] || ZERO, v); if (z(o[k])) delete o[k]; };
		if (m > 6) return null;
		for (j = 0; j < m; j++) { // n = m k + (s + j), k >= 0
			var R = rat(tree, m, s + j), P = R[0], Qq = R[1]; if (!P.length) continue;
			var roots = ratRoots(Qq); if (!roots) return null; var lc = Qq[Qq.length - 1]; if (P.length >= Qq.length) return null;
			// partial fractions A/(k - r)^i through the Taylor series of P / (Q/(k-r)^mult) at r
			for (var i = 0; i < roots.length; i++) {
				var r = roots[i].r, mult = roots[i].k, D = [lc], q2; roots.forEach(function (o, x) { if (x !== i) for (var y = 0; y < o.k; y++) D = pMul(D, [neg(o.r), ONE]); });
				var Ps = shiftP(P, r), Ds = shiftP(D, r), T = []; for (q2 = 0; q2 < mult; q2++) { var v = Ps[q2] || ZERO; for (var y = 1; y <= q2; y++) v = sub(v, mul(Ds[y] || ZERO, T[q2 - y])); T.push(mul(v, inv(Ds[0]))); }
				for (q2 = 0; q2 < mult; q2++) if (!z(T[q2])) { var kk = mult - q2, h = neg(r); if (h.v <= 0 && isInt(h)) return null; polyg(kk, h, T[q2], tot, lin, addTo); }
			}
			if (m === 1) { pf = roots; if (roots.every(function (o) { return o.k === 1; })) pfr = roots.map(function (o) { var D = [lc]; roots.forEach(function (x) { if (x !== o) D = pMul(D, [neg(x.r), ONE]); }); return { h: sub(neg(o.r), Q(s)), c: mul(pEval(P, o.r), inv(pEval(D, o.r))) }; }); }
		}
		if (tot.gamma || lin.bad) return null; delete tot.gamma;
		var S = constForm(tot); if (!S) return null; S.how = Object.keys(tot).every(function (k) { return k === "1"; }) && pf && pf.every(function (o) { return o.k === 1; }) ? "telerat" : "rat"; if (pfr) S.pf = pfr; return S;
	}
	function shiftP(p, r) { var a = p.slice(), n = a.length, i, j; for (i = 0; i < n; i++) for (j = n - 2; j >= i; j--) a[j] = add(a[j], mul(a[j + 1], r)); return a; }
	// adds c * sum_{k>=0} 1/(k+h)^i to the totals in the basis 1, pi, ln2, ln3, pi*sqrt3, pi^2 ...; the divergent part goes to 'gamma' and must cancel
	function polyg(i, h, c, tot, lin, addTo) {
		var fl = h.n / h.d; if (h.n < B0 && h.n % h.d !== B0) fl -= B1; var f = sub(h, Q(fl)), steps = Number(fl), base = f; if (z(f)) { base = ONE; steps -= 1; }
		if (Math.abs(steps) > 200) { lin.bad = 1; return; }
		var k; if (steps > 0) for (k = 0; k < steps; k++) addTo(tot, "1", neg(mul(c, npow(add(base, Q(k)), Q(-i))))); else for (k = steps; k < 0; k++) addTo(tot, "1", mul(c, npow(add(base, Q(k)), Q(-i))));
		var key = base.n + "/" + base.d;
		if (i === 1) { // -psi(base)
			addTo(tot, "gamma", c); var T = { "1/1": {}, "1/2": { ln2: [2, 1] }, "1/4": { pi: [1, 2], ln2: [3, 1] }, "3/4": { pi: [-1, 2], ln2: [3, 1] }, "1/3": { pi3: [1, 6], ln3: [3, 2] }, "2/3": { pi3: [-1, 6], ln3: [3, 2] }, "1/6": { pi3: [1, 2], ln2: [2, 1], ln3: [3, 2] }, "5/6": { pi3: [-1, 2], ln2: [2, 1], ln3: [3, 2] } }[key]; if (!T) { lin.bad = 1; return; }
			Object.keys(T).forEach(function (b) { addTo(tot, b, mul(c, Q(T[b][0], T[b][1]))); }); return;
		}
		var Z = { 2: ["pi2", 1, 6], 4: ["pi4", 1, 90], 6: ["pi6", 1, 945], 8: ["pi8", 1, 9450], 3: ["z3", 1, 1], 5: ["z5", 1, 1], 7: ["z7", 1, 1] }[i]; if (!Z) { lin.bad = 1; return; }
		if (key === "1/1") addTo(tot, Z[0], mul(c, Q(Z[1], Z[2]))); else if (key === "1/2") addTo(tot, Z[0], mul(c, Q(Z[1] * (Math.pow(2, i) - 1), Z[2])));
		else if ((key === "1/4" || key === "3/4") && i === 2) { addTo(tot, "pi2", c); addTo(tot, "cat", mul(c, Q(key === "1/4" ? 8 : -8))); }
		else if ((key === "1/4" || key === "3/4") && i === 3) { addTo(tot, "z3", mul(c, Q(28))); addTo(tot, "pi3p", mul(c, Q(key === "1/4" ? 1 : -1))); }
		else lin.bad = 1;
	}
	var CST = { "1": [1, "", ""], pi: [Math.PI, "\\pi", "π"], ln2: [Math.LN2, "\\ln 2", "ln 2"], ln3: [Math.log(3), "\\ln 3", "ln 3"], pi3: [Math.PI * Math.sqrt(3), "\\sqrt{3}\\,\\pi", "√3 π"], pi2: [Math.PI * Math.PI, "\\pi^{2}", "π²"], pi3p: [Math.pow(Math.PI, 3), "\\pi^{3}", "π³"], pi4: [Math.pow(Math.PI, 4), "\\pi^{4}", "π⁴"], pi6: [Math.pow(Math.PI, 6), "\\pi^{6}", "π⁶"], pi8: [Math.pow(Math.PI, 8), "\\pi^{8}", "π⁸"], z3: [1.2020569031595942, "\\zeta(3)", "ζ(3)"], z5: [1.03692775514337, "\\zeta(5)", "ζ(5)"], z7: [1.008349277381923, "\\zeta(7)", "ζ(7)"], cat: [0.915965594177219, "G", "G (Catalan's constant)"] };
	function constForm(tot) {
		var ks = ["pi8", "pi6", "pi4", "pi3p", "pi2", "pi", "pi3", "z7", "z5", "z3", "cat", "ln2", "ln3", "1"].filter(function (k) { return tot[k]; }), v = 0, tx = "", tt = ""; if (ks.length > 5) return null;
		if (!ks.length) return { x: 0, exact: "0", exactText: "0" };
		ks.forEach(function (k, i) {
			var c = tot[k], a = c.v < 0 ? neg(c) : c, C = CST[k]; if (!c.q || c.d > BigInt(1e6) || babs(c.n) > BigInt(1e8)) throw new Und(); v += c.v * C[0]; var sgn = c.v < 0 ? "-" : i ? "+" : "";
			tx += (i ? " " : "") + sgn + (i ? " " : "") + (k === "1" ? qtex(a) : a.n === B1 && a.d === B1 ? C[1] : a.d === B1 ? a.n + (/^\\ln|^G|^\\zeta/.test(C[1]) ? "\\," : "") + C[1] : /^\\ln|^\\zeta/.test(C[1]) ? qtex(a) + C[1] : "\\frac{" + (a.n === B1 ? "" : a.n) + C[1] + "}{" + a.d + "}");
			tt += (i ? " " : "") + (sgn ? (sgn === "-" ? "−" : "+") + (i ? " " : "") : "") + (k === "1" ? qtext(a) : (a.n === B1 ? "" : a.n + (/^ln/.test(C[2]) ? " " : "")) + C[2] + (a.d === B1 ? "" : "/" + a.d));
		});
		return { x: v, exact: tx, exactText: tt };
	}
	// sum of ln(R(n)), R rational with integer roots: the product telescopes
	function lnSum(tree, res) {
		if (tree.t !== "fn" || tree.f !== "ln" || res.m !== 1) return null; var R = rat(tree.a, 1, res.from), a = ratRoots(R[0]), b = ratRoots(R[1]); if (!a || !b || !same(R[0][R[0].length - 1], R[1][R[1].length - 1])) return null;
		var top = B1, bot = B1, ok = true; [[a, 1], [b, -1]].forEach(function (g) { g[0].forEach(function (o) { var h = neg(o.r); if (!isInt(h) || h.v < 1 || h.v > 60) { ok = false; return; } var f = fact(h.v - 1) ** BigInt(o.k); if (g[1] > 0) bot *= f; else top *= f; }); }); if (!ok) return null;
		var q = Q(top, bot); return { x: Math.log(q.v), exact: q.d === B1 ? "\\ln " + q.n : q.n === B1 ? "-\\ln " + q.d : "\\ln " + qtex(q), exactText: q.d === B1 ? "ln " + q.n : q.n === B1 ? "−ln " + q.d : "ln(" + qtext(q) + ")", how: "lnprod", q: q };
	}
	/* ---------- the number itself: add N terms, then the tail from the expansion ---------- */
	function numericSum(tree, res) {
		var s = res.from, cls = null, slow, S = 0, c = 0, n, t, y, tt, L = res.root;
		slow = !L || L.one || (L.x > 0.995); var big = null; try { big = mostOf(res.cls); } catch (e) { /* keep null */ }
		if (big && big.E.length && cmp(top(big).m || M1, LG[0]) > 0 && msign(big) < 0) { // faster than any power: just add
			var quiet = 0; for (n = s; n < s + 400000; n++) { t = term(tree, n); if (!isFinite(t)) return null; y = t - c; tt = S + y; c = tt - S - y; S = tt; if (Math.abs(t) <= 1e-18 * Math.max(Math.abs(S), 1e-280)) { if (++quiet > 8 * res.m) return { x: S, digits: 14, how: "add", N: n }; } else quiet = 0; }
			return { x: S, digits: 4, how: "add", N: n };
		}
		if (!slow && !big) return null;
		var k = [14, 10, 8], i; for (i = 0; i < k.length && !cls; i++) try { cls = expansions(tree, k[i]); } catch (e) { if (!(e && (e.und || e.undef || e.needM || e instanceof RangeError))) throw e; }
		if (!cls) cls = res.cls;
		var m = cls.length, vals = [], Ns = [240, 480, 960, 1920]; if (cls.some(function (x) { return x.t.some(function (q) { return q.th; }); })) Ns = [600, 1200, 2400, 4800];
		var at = s; for (i = 0; i < Ns.length; i++) { var N = Math.max(s, 0) + Ns[i] - (Math.max(s, 0) + Ns[i]) % m; for (; at < N; at++) { t = term(tree, at); if (!isFinite(t)) return null; y = t - c; tt = S + y; c = tt - S - y; S = tt; } var T; try { T = tail(cls, N); } catch (e) { if (e && e.und) return null; throw e; } vals.push(S + T); }
		var last = vals[3], d1 = Math.abs(vals[2] - vals[1]), d2 = Math.abs(vals[3] - vals[2]), er = Math.max(d2, d1 / 4, 3e-15 * Math.abs(last)), dg = Math.floor(-Math.log10(er / Math.max(Math.abs(last), 1e-3))) - 0;
		if (!isFinite(last) || dg < 2) return null; return { x: last, digits: Math.min(14, dg), how: "tail" };
	}
	function diffs(f, A, k) { var a = [], i, j, out = []; for (i = 0; i <= k; i++) a.push(f(A + i)); for (i = 0; i <= k; i++) { out.push(a[0]); for (j = 0; j + 1 < a.length; j++) a[j] = a[j + 1] - a[j]; a.pop(); } return out; }
	var GREG = [0.5, -1 / 12, 1 / 24, -19 / 720, 3 / 160, -863 / 60480, 275 / 24192];
	function tail(cls, A) { // sum over n >= A of the expansion, A divisible by the number of classes
		var m = cls.length, g = [], tot = 0; cls.forEach(function (c, j) { c.t.forEach(function (t) { var o = null, i; for (i = 0; i < g.length; i++) if (g[i].th === (t.th || 0) && meq(g[i].m, t.m)) o = g[i]; if (!o) { o = { m: t.m, th: t.th || 0, re: [], im: [] }; g.push(o); } o.re[j] = t.c.v * (t.th ? Math.cos(t.ph) : 1); o.im[j] = t.th ? t.c.v * Math.sin(t.ph) : 0; }); });
		g.forEach(function (o) {
			var f = function (x) { return monoVal(o.m, x); }, D = diffs(f, A, 8);
			for (var l = 0; l < m; l++) {
				var cr = 0, ci = 0, j; for (j = 0; j < m; j++) { var re = o.re[j] || 0, im = o.im[j] || 0, a = -2 * Math.PI * j * l / m; cr += re * Math.cos(a) - im * Math.sin(a); ci += re * Math.sin(a) + im * Math.cos(a); } cr /= m; ci /= m;
				var big = 0; for (j = 0; j < m; j++) big = Math.max(big, Math.abs(o.re[j] || 0) + Math.abs(o.im[j] || 0)); if (Math.hypot(cr, ci) < 1e-13 * big) continue;
				var w = o.th + 2 * Math.PI * l / m;
				if (!o.th && l === 0) { var v = integral(o.m, A); for (j = 0; j < GREG.length; j++) v += GREG[j] * D[j]; tot += cr * v; continue; }
				// sum_{n>=A} e^{iwn} f(n) = e^{iwA} sum_k (e^{iw k} / (1-e^{iw})^{k+1}) D^k f(A)
				var dr = 1 - Math.cos(w), di = -Math.sin(w), dd = dr * dr + di * di, ir = dr / dd, ii = -di / dd, pr = ir, pi_ = ii, sr = 0, si = 0, qr = Math.cos(w), qi = Math.sin(w), fr = qr * ir - qi * ii, fi = qr * ii + qi * ir, lastT = Infinity;
				for (j = 0; j < D.length; j++) { var mag = Math.hypot(pr, pi_) * Math.abs(D[j]); if (mag > lastT) break; lastT = mag; sr += pr * D[j]; si += pi_ * D[j]; var np = pr * fr - pi_ * fi; pi_ = pr * fi + pi_ * fr; pr = np; }
				var ca = Math.cos(w * A), sa = Math.sin(w * A), tr = sr * ca - si * sa, ti = sr * sa + si * ca; tot += cr * tr - ci * ti;
			}
		});
		return tot;
	}
	var GX = [0.1488743389816312, 0.4333953941292472, 0.6794095682990244, 0.8650633666889845, 0.9739065285171717], GW = [0.2955242247147529, 0.2692667193099963, 0.219086362515982, 0.1494513491505806, 0.0666713443086881];
	function integral(m, A) { // of M from A to infinity
		if (m.E.length) { if (monoVal(m, A) * A * A < 1e-17) return 0; throw new Und("tail"); } return intP(m.p.map(function (x) { return x.v; }), A);
	}
	function intP(p, A) { // x^p0 (ln x)^p1 (ln ln x)^p2 ...
		var a = p[0] + 1; if (Math.abs(a) < 1e-14) { if (p.length < 2) throw new Und("tail"); return intP(p.slice(1), Math.log(A)); } if (a > 0) throw new Und("tail");
		if (!p.slice(1).some(Boolean)) return -Math.pow(A, a) / a;
		var L = Math.log(A), lam = -a, f = function (s) { var t = L + s / lam, r = -s, q = t, i; r = Math.exp(-s); for (i = 1; i < p.length; i++) { if (p[i]) r *= Math.pow(q, p[i]); q = Math.log(q); } return r; }, tot = 0, h = 1.5;
		for (var x = 0; x < 60; x += h) for (var i = 0; i < 5; i++) tot += GW[i] * h / 2 * (f(x + h / 2 * (1 + GX[i])) + f(x + h / 2 * (1 - GX[i]))); return tot * Math.pow(A, a) / lam;
	}
	// known constants, to the digits we have: "matches", never "is"
	var BASE = [["\\pi", "π", Math.PI], ["\\pi^{2}", "π²", Math.PI * Math.PI], ["\\pi^{3}", "π³", Math.pow(Math.PI, 3)], ["\\pi^{4}", "π⁴", Math.pow(Math.PI, 4)], ["\\sqrt{3}\\,\\pi", "√3 π", Math.sqrt(3) * Math.PI], ["\\sqrt{2}\\,\\pi", "√2 π", Math.SQRT2 * Math.PI], ["\\ln 2", "ln 2", Math.LN2], ["\\ln 3", "ln 3", Math.log(3)], ["(\\ln 2)^{2}", "(ln 2)²", Math.LN2 * Math.LN2], ["e", "e", Math.E], ["e^{-1}", "1/e", 1 / Math.E], ["e^{2}", "e²", Math.E * Math.E], ["e^{-2}", "e⁻²", Math.exp(-2)], ["e^{3}", "e³", Math.exp(3)], ["\\sqrt{e}", "√e", Math.sqrt(Math.E)], ["e^{-1/2}", "1/√e", 1 / Math.sqrt(Math.E)], ["\\cos 1", "cos 1", Math.cos(1)], ["\\sin 1", "sin 1", Math.sin(1)], ["\\cosh 1", "cosh 1", Math.cosh(1)], ["\\sinh 1", "sinh 1", Math.sinh(1)], ["\\zeta(3)", "ζ(3)", 1.2020569031595942], ["G", "G (Catalan's constant)", 0.915965594177219], ["\\gamma", "γ (Euler's constant)", 0.5772156649015329], ["\\sqrt{2}", "√2", Math.SQRT2], ["\\sqrt{3}", "√3", Math.sqrt(3)], ["\\zeta(3/2)", "ζ(3/2)", 2.612375348685488], ["\\ln\\frac{3}{2}", "ln(3/2)", Math.log(1.5)], ["\\pi\\coth\\pi", "π coth π", Math.PI / Math.tanh(Math.PI)], ["\\frac{\\pi}{\\sinh\\pi}", "π/sinh π", Math.PI / Math.sinh(Math.PI)]];
	function recognise(x, dg) {
		var tol = Math.max(2e-14, 3 * Math.pow(10, -dg)) * Math.max(1, Math.abs(x)), offs = [0, 1, -1, 0.5, -0.5, 2, -2], i, j, d;
		for (i = 0; i < offs.length; i++) for (j = 0; j < BASE.length; j++) for (d = 1; d <= (i ? 12 : 96); d++) {
			var q = (x - offs[i]) / BASE[j][2] * d, r = Math.round(q); if (!r || Math.abs(r) > (i ? 8 : 40) || Math.abs(q - r) * BASE[j][2] / d > tol) continue;
			var a = Q(r, d), A = a.v < 0 ? neg(a) : a, tx = (A.n === B1 && A.d === B1 ? "" : A.d === B1 ? A.n + "\\," : /^\\(ln|cos|sin|zeta)|^\(|frac|\^/.test(BASE[j][0]) ? qtex(A) + "\\," : "") + (A.d !== B1 && !/^\\(ln|cos|sin|zeta)|^\(|frac|\^/.test(BASE[j][0]) ? "\\frac{" + (A.n === B1 ? "" : A.n + "\\,") + BASE[j][0] + "}{" + A.d + "}" : BASE[j][0]), tt = (A.n === B1 ? "" : A.n + " ") + BASE[j][1] + (A.d === B1 ? "" : "/" + A.d), o = offs[i], os = o === 0.5 || o === -0.5 ? "\\frac{1}{2}" : String(Math.abs(o)), ot = Math.abs(o) === 0.5 ? "1/2" : String(Math.abs(o));
			return { tex: (a.v < 0 ? "-" : "") + tx + (o ? (o < 0 ? " - " : " + ") + os : ""), text: (a.v < 0 ? "−" : "") + tt + (o ? (o < 0 ? " − " : " + ") + ot : "") };
		} return null;
	}

	/* ================= LaTeX ================= */
	function qtex(q) { return q.d === B1 ? String(q.n) : (q.n < B0 ? "-" : "") + "\\frac{" + babs(q.n) + "}{" + q.d + "}"; }
	function qtext(q) { return (q.n < B0 ? "−" : "") + babs(q.n) + (q.d === B1 ? "" : "/" + q.d); }
	function dec(v, k) { if (v === 0) return "0"; var a = Math.abs(v); if (a >= 1e9 || a < 1e-5) { var s = v.toExponential(Math.min(4, (k || 6) - 1)).split("e"); return s[0].replace(/\.?0+$/, "") + " \\times 10^{" + (+s[1]) + "}"; } return String(+v.toPrecision(k || 6)); }
	function pretty(c, eq) { // a number as LaTeX; with eq the "≈" is included when it is rounded
		if (c.q) { if (!c.k) return babs(c.n) > BigInt(1e9) || c.d > BigInt(1e6) ? (eq ? "\\approx " : "") + dec(c.v) : qtex(c); var P = Math.abs(c.k) === 1 ? "\\pi" : "\\pi^{" + Math.abs(c.k) + "}", n = babs(c.n), s = c.n < B0 ? "-" : ""; if (c.k > 0) return c.d === B1 ? s + (n === B1 ? "" : n) + P : s + "\\frac{" + (n === B1 ? "" : n) + P + "}{" + c.d + "}"; return s + "\\frac{" + n + "}{" + (c.d === B1 ? "" : c.d) + P + "}"; }
		var g = nice(c.v); return g || (eq ? "\\approx " : "") + dec(c.v);
	}
	function nice(v) {
		var fr = toQ(v); if (fr && fr.d <= BigInt(100) && babs(fr.n) <= BigInt(1000)) return qtex(fr);
		var L = [["e", Math.E], ["\\sqrt{2}", Math.SQRT2], ["\\sqrt{3}", Math.sqrt(3)], ["\\sqrt{\\pi}", Math.sqrt(Math.PI)], ["\\ln 2", Math.LN2], ["\\ln 3", Math.log(3)], ["\\sqrt{2\\pi}", Math.sqrt(2 * Math.PI)], ["e^{2}", Math.exp(2)], ["\\sqrt{e}", Math.sqrt(Math.E)], ["\\sqrt{5}", Math.sqrt(5)]], s = v < 0 ? "-" : "", a = Math.abs(v), i, d;
		for (i = 0; i < L.length; i++) for (d = 1; d <= 12; d++) { var q = a / L[i][1] * d, r = Math.round(q); if (r && r <= 12 && Math.abs(q - r) < 1e-12 * d) return s + (d === 1 ? (r === 1 ? "" : r) + L[i][0] : "\\frac{" + (r === 1 ? "" : r) + L[i][0] + "}{" + d + "}"); q = a * L[i][1] * d; r = Math.round(q); if (r && r <= 12 && Math.abs(q - r) < 1e-12 * d) return s + "\\frac{" + r + "}{" + (d === 1 ? "" : d) + L[i][0] + "}"; } return null;
	}
	var FT_ = { arcsin: "\\arcsin", arccos: "\\arccos", arctan: "\\arctan", arccot: "\\operatorname{arccot}", sech: "\\operatorname{sech}", csch: "\\operatorname{csch}" };
	function tex(n, v) {
		v = v || "n"; return go(n, 0);
		function wrap(s) { return "\\left(" + s + "\\right)"; }
		// prec: 0 sum, 1 product, 2 power base / factor needing brackets around sums, 3 atom
		function go(n, pr) {
			var s, i;
			switch (n.t) {
				case "num": if (n.v.q && !n.v.k) { if (n.s && /\./.test(n.s)) return n.v.v < 0 && pr > 1 ? wrap(n.s) : n.s; s = qtex(n.v); return (n.v.n < B0 && pr > 0) || (n.v.d !== B1 && pr > 1) ? wrap(s) : s; } return pretty(n.v);
				case "const": return n.name === "pi" ? "\\pi" : "e"; case "var": return v;
				case "+": s = ""; n.a.forEach(function (x, i) { var t; if (x.t === "neg") { t = go(x.a, 1); s += (i ? " - " : "-") + t; } else if (x.t === "num" && x.v.v < 0) { s += (i ? " - " : "-") + go({ t: "num", v: neg(x.v) }, 0); } else s += (i ? " + " : "") + go(x, 0); }); return pr > 0 ? wrap(s) : s;
				case "neg": s = "-" + go(n.a, 1); return pr > 0 ? wrap(s) : s;
				case "*": s = ""; n.a.forEach(function (x, i) { var t = go(x, x.t === "num" && x.v.v >= 0 ? 0 : 1), num = /^\s*(\d|\\frac\{\d+\}\{\d+\}$)/.test(t); s += (i ? (num || /\d$/.test(s) && /^\d/.test(t) ? " \\cdot " : /[a-zA-Z]$/.test(s) && /^[a-zA-Z]/.test(t) ? " " : "\\,") : "") + t; }); return pr > 1 ? wrap(s) : s;
				case "/": s = "\\frac{" + go(n.a, 0) + "}{" + go(n.b, 0) + "}"; return pr > 1 ? wrap(s) : s;
				case "^":
					if (n.a.t === "fn" && /^(sin|cos|tan|cot|sec|csc|ln)$/.test(n.a.f) && n.b.t === "num" && isInt(n.b.v) && n.b.v.v > 0) return "\\" + n.a.f + "^{" + go(n.b, 0) + "}" + arg(n.a.a);
					if (n.b.t === "/" && n.b.a.t === "num" && n.b.a.v.v === 1 && n.b.b.t === "var") return "\\sqrt[" + v + "]{" + go(n.a, 0) + "}";
					return go(n.a, 3).replace(/^\\frac/, "\\frac") + "^{" + go(n.b, 0) + "}";
				case "fact": return (n.a.t === "var" || (n.a.t === "num" && n.a.v.v >= 0) ? go(n.a, 0) : wrap(go(n.a, 0))) + "!"; case "dfact": return (n.a.t === "var" ? go(n.a, 0) : wrap(go(n.a, 0))) + "!!";
				case "binom": return "\\binom{" + go(n.a, 0) + "}{" + go(n.b, 0) + "}";
				case "fn":
					if (n.f === "sqrt") return "\\sqrt{" + go(n.a, 0) + "}"; if (n.f === "cbrt") return "\\sqrt[3]{" + go(n.a, 0) + "}"; if (n.f === "abs") return "\\left|" + go(n.a, 0) + "\\right|"; if (n.f === "exp") return "e^{" + go(n.a, 0) + "}";
					if (n.f === "floor") return "\\left\\lfloor " + go(n.a, 0) + "\\right\\rfloor"; if (n.f === "ceil") return "\\left\\lceil " + go(n.a, 0) + "\\right\\rceil";
					s = n.f === "log10" ? "\\log_{10}" : n.f === "logb" ? "\\log_{" + go(n.b, 0) + "}" : FT_[n.f] || "\\" + n.f; s += arg(n.a); return pr > 2 ? wrap(s) : s;
			}
			return "?";
		}
		function arg(a) { return a.t === "var" || (a.t === "num" && a.v.v >= 0) ? " " + go(a, 0) : wrap(go(a, 0)); }
	}
	function monoTex(m, v, noOne) { // M(n) as LaTeX: numerator / denominator
		v = v || "n"; var up = [], dn = [], nm = [v, "\\ln " + v, "\\ln\\ln " + v, "\\ln\\ln\\ln " + v];
		m.E.forEach(function (e) {
			var lin = meq(e.m, Mn); if (lin) { var b = Math.exp(Math.abs(e.c.v)), q = toQ(b); var bt = q && q.d <= BigInt(1000) && q.n < BigInt(100000) ? q : null, inner = bt ? (bt.d === B1 ? String(bt.n) : wrapq(bt)) : null; (e.c.v > 0 ? up : dn).push(inner ? inner + "^{" + v + "}" : "e^{" + (Math.abs(e.c.v) === 1 ? "" : pretty(e.c.v < 0 ? neg(e.c) : e.c)) + v + "}"); return; }
			var c = e.c.v < 0 ? neg(e.c) : e.c; (e.c.v > 0 ? up : dn).push("e^{" + (same(c, ONE) ? "" : pretty(c) + "\\,") + monoTex(e.m, v) + "}");
		});
		m.p.forEach(function (p, i) { if (z(p)) return; var a = p.v < 0 ? neg(p) : p, s; if (same(a, ONE)) s = nm[i]; else if (i === 0 && a.q && same(a, HALF)) s = "\\sqrt{" + v + "}"; else s = (i ? "(" + nm[i] + ")" : v) + "^{" + (a.q && a.d !== B1 ? a.n + "/" + a.d : pretty(a)) + "}"; (p.v > 0 ? up : dn).push(s); });
		var U = up.join("\\,"), D = dn.join("\\,"); return D ? "\\frac{" + (U || "1") + "}{" + D + "}" : U || (noOne ? "" : "1");
		function wrapq(q) { return "\\left(" + qtex(q) + "\\right)"; }
	}
	function termTex(t, v) { // c * M
		var c = t.c, m = monoTex(t.m, v), a = c.v < 0 ? neg(c) : c, s = c.v < 0 ? "-" : ""; if (m === "1") return s + pretty(a); if (same(a, ONE)) return s + m;
		var f = /^\\frac\{1\}\{(.*)\}$/.exec(m); if (f && a.q && !a.k) return s + "\\frac{" + a.n + "}{" + (a.d === B1 ? "" : a.d + "\\,") + f[1] + "}"; return s + pretty(a) + "\\," + m;
	}

	var api = { parse: parse, analyze: analyze, term: term, termW: termW, tex: tex, monoTex: monoTex, termTex: termTex, pretty: pretty, dec: dec, clone: clone, isZeroX: isZeroX, qtex: qtex, qtext: qtext, toQ: toQ, evQ: evQ, hasVar: hasVar,
		num: { Q: Q, F: F, ONE: ONE, ZERO: ZERO, add: add, sub: sub, mul: mul, neg: neg, inv: inv, same: same, z: z }, summable: summable, cmp: cmp, meq: meq, msign: msign, monoVal: monoVal, expansions: expansions, rebuild: rebuild, factors: factors, Bad: Bad,
		run: function (text, start) { var p = parse(text); var s = start === undefined || start === null ? (p.start === undefined ? 1 : p.start) : start; var r = analyze(p.tree, s); r.p = p; return r; } };
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MESSeries = api;
})(typeof window !== "undefined" ? window : globalThis);
