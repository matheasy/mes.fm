/* MES Series -- the worked solution in words: MESSeriesSteps.explain(result) -> {verdict, short, by, steps: [{title, text, tex: []}], tests: [...]}.
 * Pure (no DOM). Text may hold \( inline \) maths. Every sentence is built from what lib.js worked out; nothing here decides anything. */
(function (root) {
	"use strict";
	var S = root.MESSeries || (typeof require !== "undefined" ? require("./lib.js") : null), N = S.num;
	var PG = { div: ["/infinite-series-divergence-test", "Divergence test"], geo: ["/infinite-series-geometric-series-sum", "Geometric series"], p: ["/integral-test-p-series", "p-series"], int: ["/integral-test", "Integral test"], cmp: ["/comparison-tests", "Comparison tests"],
		ratio: ["/ratio-root-tests", "Ratio and root tests"], alt: ["/alternating-series", "Alternating series test"], abs: ["/review-6-absolute-conditional", "Absolute and conditional convergence"], est: ["/review-7-estimating-sums", "Estimating sums"], tele: ["/infinite-series-telescoping-sum", "Telescoping sums"], strat: ["/testing-series", "Which test to use"] };
	function i(t) { return "\\(" + t + "\\)"; }
	function numT(x) { return x === Infinity ? "\\infty" : S.dec(x, 6); }
	function limT(l, v) { return "\\lim_{" + v + "\\to\\infty} "; }
	function absTree(t) { return { t: "fn", f: "abs", a: t }; }
	function sumT(from, v, body) { return "\\sum_{" + v + "=" + from + "}^{\\infty} " + body; }
	function eqx(c) { var s = S.pretty(c, true); return /^\\approx/.test(s) ? s : "= " + s; }

	// Which known series settles sum M(n)?  -> {conv, by, steps}
	function known(m, v, r) {
		var p = N.neg(m.p[0]), q = N.neg(m.p[1]), w = N.neg(m.p[2]), conv = S.summable(m), T = S.monoTex(m, v), steps = [], by;
		if (!m.E.length && N.z(q) && N.z(w) && N.z(m.p[3])) {
			by = "p"; var pt = S.pretty(p);
			if (p.v === 1) steps.push({ title: "This is the harmonic series", text: "The harmonic series is the best known series that diverges even though its terms go to 0: group the terms as 1/2, then 1/3 + 1/4, then 1/5 to 1/8 and so on, and every group adds at least another half.", tex: [sumT("1", v, "\\frac{1}{" + v + "}") + " = \\infty \\qquad (p = 1)"] });
			else steps.push({ title: "Compare with a p-series", text: "A p-series " + i("\\sum \\frac{1}{" + v + "^{p}}") + " converges when p is greater than 1 and diverges when p is 1 or less.", tex: [sumT("1", v, T) + "\\quad\\text{has } p = " + pt + (Math.abs(p.v - 1) < 1e-9 && p.v !== 1 ? "" : conv ? " > 1" : " \\le 1") + "\\ \\Rightarrow\\ \\text{" + (conv ? "converges" : "diverges") + "}"] });
		} else if (!m.E.length && p.v === 1) {
			by = "int"; var lv = N.z(q) || N.same(q, N.ONE) && !N.z(w) ? 1 : 0, qq = lv ? w : q, u = lv ? "\\ln\\ln x" : "\\ln x", f = lv && !N.z(q) ? "\\frac{1}{x\\,\\ln x\\,(\\ln\\ln x)^{" + S.pretty(w) + "}}" : S.monoTex(m, "x");
			steps.push({ title: "Use the integral test", text: "The terms are positive and decreasing for large " + v + ", so the series does the same as the area under the curve. Substitute " + i("u = " + u) + ", " + i("du = " + (lv ? "\\frac{dx}{x\\ln x}" : "\\frac{dx}{x}")) + ":", tex: ["\\int^{\\infty} " + f + "\\,dx = \\int^{\\infty} " + (qq.v === 0 ? "1" : qq.v < 0 ? "u" + (qq.v === -1 ? "" : "^{" + S.pretty(N.neg(qq)) + "}") : qq.v === 1 ? "\\frac{1}{u}" : "\\frac{1}{u^{" + S.pretty(qq) + "}}") + "\\,du" + (conv ? " < \\infty" : " = \\infty")] });
			steps.push({ title: conv ? "The area is finite" : "The area is infinite", text: conv ? "The power of u is greater than 1, so the integral is finite and " + i("\\sum " + T) + " converges." : "The power of u is 1 or less, so the integral grows without end and " + i("\\sum " + T) + " diverges. It does so extremely slowly, which is why adding terms on a computer can fool you.", tex: [] });
		} else if (!m.E.length) {
			by = "cmp"; if (conv) { var mid = (p.v + 1) / 2, md = S.dec(Math.round(mid * 1e4) / 1e4 > 1 ? Math.round(mid * 1e4) / 1e4 : mid); steps.push({ title: "The logarithm is too weak to matter", text: "Any power of a logarithm grows more slowly than any positive power of " + v + ". So these terms end up below " + i("\\frac{1}{" + v + "^{" + md + "}}") + ", a p-series with p greater than 1.", tex: [T + " < \\frac{1}{" + v + "^{" + md + "}}\\ \\text{for large } " + v + "\\ \\Rightarrow\\ \\text{converges}"] }); }
			else steps.push({ title: "Compare with the harmonic series", text: "These terms end up bigger than " + i("\\frac{1}{" + v + "}") + ", and already the harmonic series diverges.", tex: [T + " > \\frac{1}{" + v + "}\\ \\text{for large } " + v + "\\ \\Rightarrow\\ \\text{diverges}"] });
		} else {
			by = "cmp"; if (conv) steps.push({ title: "Compare with a series that converges", text: "These terms shrink faster than " + i(S.cmp(m, { E: [], p: [N.Q(-2), N.ZERO, N.ZERO, N.ZERO] }) < 0 ? "\\frac{1}{" + v + "^{2}}" : "\\frac{1}{" + v + "(\\ln " + v + ")^{2}}") + ", which adds up to a finite number.", tex: [sumT("", v, T).replace(v + "=", v) + "\\ \\text{converges}"] });
			else steps.push({ title: "Compare with the harmonic series", text: "These terms are bigger than " + i("\\frac{1}{" + v + "}") + " for large " + v + ", and the harmonic series diverges.", tex: ["\\sum " + T + "\\ \\text{diverges}"] });
		}
		return { conv: conv, by: by, steps: steps };
	}

	function explain(r) {
		var v = r.p ? r.p.v : "n", A = S.tex(r.tree, v), Ab = r.tree.t === "+" ? "\\left(" + A + "\\right)" : A, aN = "a_{" + v + "}", st = [], out = { steps: st, tests: [], v: v }, d = r.d || {}, SH = r.shape || {}, by = null, L = S.dec;
		out.head = sumT(r.from, v, /[+\-]/.test(A.replace(/\{[^{}]*\}/g, "").replace(/\\left\(.*?\\right\)/g, "").replace(/^-/, "")) && r.tree.t === "+" ? "\\left(" + A + "\\right)" : A);
		if (r.v === "undef") { out.verdict = "The terms are not real numbers"; out.short = r.badAt !== undefined ? "For example, the term at " + v + " = " + r.badAt + " is not defined" + (r.nBad > 100 ? ", and this keeps happening" : "") + ". A series needs a real number for every " + v + "." : "This formula has no real value for large " + v + " (" + r.msg + ")."; return out; }
		if (r.v === "none") { out.verdict = "Not decided"; out.short = "None of the tests here settles this series, so there is no verdict. The numbers and the chart below are correct, but partial sums alone never prove convergence: a series can creep upwards for millions of terms."; }
		if (r.v === "zero") { out.verdict = "Every term is 0"; out.short = "All terms are exactly 0, so the sum is 0."; out.by = "Every term is 0"; return out; }
		if (r.badAt !== undefined && r.from > r.start) out.note = "The term at " + v + " = " + r.badAt + " is not defined" + (r.nBad > 1 ? " (" + r.nBad + " terms are not)" : "") + ", so I start at " + v + " = " + r.from + ". Leaving out a few terms at the start never changes whether a series converges, only its sum.";
		if (r.v === "none") { tests(r, out, null); return out; }

		var conv = r.v !== "div", alt = r.alt, bT = alt ? S.tex(alt.b, v) : null, lead = SH.lead;
		out.verdict = r.v === "abs" ? "Converges absolutely" : r.v === "cond" ? "Converges conditionally" : "Diverges";
		// 1. the terms
		if (r.v === "div" && d.why === "terms") {
			by = "div"; var lm = alt && alt.lim && alt.lim.k !== "none" ? alt.lim : r.lim, big = null; r.cls.forEach(function (c) { if (c.t.length && (!big || S.cmp(c.t[0].m, big.m) > 0)) big = c.t[0]; });
			var what = r.lim.k === "num" ? limT(0, v) + Ab + " " + eqx(r.lim.c) + " \\neq 0" : r.lim.k === "inf" ? limT(0, v) + Ab + " = " + (r.lim.s < 0 ? "-" : "") + "\\infty" : null;
			st.push({ title: "Check first: do the terms go to 0?", text: "A series can only settle on a number if the pieces being added fade away to nothing.", tex: what ? [what] : alt && (lm.k === "num" || lm.k === "inf") ? ["\\left|" + aN + "\\right| = " + bT, limT(0, v) + bT + " " + (lm.k === "inf" ? "= \\infty" : eqx(lm.c))] : [limT(0, v) + Ab + "\\ \\text{does not exist}"] });
			st.push({ title: "They do not, so the series diverges", text: r.lim.k === "num" ? "Far out, every step adds about " + i(S.pretty(r.lim.c)) + ", so the partial sums march off without end. This is the divergence test." : r.lim.k === "inf" ? "The terms even grow, so the partial sums run away." : "The terms keep jumping between different values instead of fading, so the partial sums never settle. This is the divergence test.", tex: [] });
			out.short = "The terms do not go to 0."; out.by = "Divergence test";
			tests(r, out, "div"); return out;
		}
		st.push({ title: "Check first: do the terms go to 0?", text: "Yes. That is necessary, but it is not enough: the harmonic series passes this check and still diverges. So a real test is needed.", tex: [limT(0, v) + Ab + " = 0"] });

		if (r.v === "abs") {
			if (SH.kind === "geometric") {
				by = "geo"; var rt = SH.r.q ? S.qtex(SH.r) : S.pretty(SH.r);
				st.push({ title: "Recognise a geometric series", text: "Every term is the one before it times the same number r.", tex: ["r = \\frac{a_{" + v + "+1}}{" + aN + "} " + (SH.r.q || !/^\\approx/.test(S.pretty(SH.r, true)) ? "= " + rt : "\\approx " + S.dec(SH.r.v))] });
				st.push({ title: "The ratio is small enough", text: "A geometric series converges exactly when r is between -1 and 1.", tex: ["|r| " + (SH.r.q ? "= " + S.qtex(SH.r.v < 0 ? N.neg(SH.r) : SH.r) : "\\approx " + S.dec(Math.abs(SH.r.v))) + " < 1\\ \\Rightarrow\\ \\text{converges}"] }); out.by = "Geometric series";
			} else if ((r.sum && (r.sum.how === "tele" || r.sum.how === "telerat")) && !alt) {
				by = "tele"; out.by = "Telescoping sum"; teleSteps(r, st, v);
			} else if (SH.kind === "ratio" && r.ratio) { by = "ratio"; out.by = "Ratio test"; ratioStep(r, st, v, true); }
			else if (SH.kind === "root" && r.root) { by = "root"; out.by = "Root test"; rootStep(r, st, v, true); }
			else {
				if (d.bound || !leadTerm(r)) {
					var B = null; r.cls.forEach(function (c) { var m = c.t.length ? c.t[0].m : c.e; if (m && (!B || S.cmp(m, B) > 0)) B = m; });
					st.push({ title: "Put a lid on the terms", text: "The swinging part (sine, cosine or a changing sign) stays between fixed limits, so the size of each term is at most some constant C times a simpler term.", tex: ["\\left|" + aN + "\\right| \\le C\\cdot " + S.monoTex(B, v)] });
					var k0 = known(B, v, r); add(st, k0.steps); st.push({ title: "Finish with the comparison test", text: "The sizes of the terms stay below a multiple of a convergent series, so the series converges absolutely.", tex: [] }); by = "cmp"; out.by = "Comparison test";
				} else {
					by = compareSteps(r, st, v, alt || r.m > 1 || hasWave(r)); out.by = by === "p" ? "p-series" : by === "int" ? "Integral test" : "Limit comparison test";
				}
			}
			if (alt || r.m > 1 || SH.r && SH.r.v < 0) st.push({ title: "So it converges absolutely", text: "The series converges even when every minus sign is dropped. That is the strongest kind of convergence: the terms can be added in any order.", tex: ["\\sum \\left|" + aN + "\\right| < \\infty"] });
			out.short = "Decided by: " + out.by + (alt || r.m > 1 ? ". It converges even without its minus signs." : ".");
		} else if (r.v === "cond") {
			if (alt && alt.dec !== null && alt.lim && alt.lim.k === "zero") {
				by = "alt"; out.by = "Alternating series test";
				st.push({ title: "Split off the sign", text: "The terms switch between plus and minus. Call the size of each term " + i("b_{" + v + "}") + ".", tex: [aN + " = \\pm\\, b_{" + v + "},\\qquad b_{" + v + "} = " + bT] });
				st.push({ title: "Condition 1: the sizes go to 0", tex: [limT(0, v) + bT + " = 0"] });
				var ex = []; for (var n = alt.dec, k = 0; k < 4; k++, n++) { var bq = null; try { bq = S.evQ(alt.b, n); } catch (e) { /* not a fraction */ } ex.push("b_{" + n + "} " + (bq && bq.d < BigInt(10000) ? "= " + S.qtex(bq) : "\\approx " + S.dec(S.term(alt.b, n), 5))); }
				st.push({ title: "Condition 2: the sizes keep shrinking", text: alt.dec > r.from ? "Here " + i("b_{" + v + "+1} \\le b_{" + v + "}") + " holds from " + v + " = " + alt.dec + " on. The first few terms may do as they like: only the long run counts." : "Each size is smaller than the one before, " + i("b_{" + v + "+1} \\le b_{" + v + "}") + ", from the first term on.", tex: [ex.join(",\\quad ")] });
				st.push({ title: "Both hold, so it converges", text: "This is the alternating series test (Leibniz). Each step overshoots the answer by less than the step before, so the partial sums are squeezed onto one number.", tex: [] });
			} else if (r.d.waves) {
				by = "dir"; out.by = "Dirichlet's test";
				st.push({ title: "A wave times a shrinking factor", text: "The sine or cosine part swings up and down for ever. Added up on its own it stays between fixed limits, because the ups and downs cancel out. The factor in front of it shrinks steadily to 0.", tex: [aN + " = (\\text{wave}) \\times (\\text{size about } " + S.monoTex(topM(r), v) + ")"] });
				st.push({ title: "So it converges (Dirichlet's test)", text: "A bounded sum times a factor that shrinks steadily to 0 gives a convergent series. The alternating series test is the special case where the wave is +1, -1, +1, -1.", tex: [] });
			} else {
				by = "dir"; out.by = r.m === 2 ? "Alternating series test, term by term" : "Dirichlet's test"; splitStep(r, st, v, true);
				st.push({ title: "Every part converges", text: "The parts with a balanced sign pattern converge because the pluses and minuses cancel while the sizes shrink steadily (Dirichlet's test, or for +1, -1 the alternating series test). What is left over is small enough to converge on its own.", tex: [] });
			}
			// absolute?
			var kk = known(topM(r), v, r);
			st.push({ title: "Now without the signs: absolute convergence?", text: "Drop the minus signs and look at the sizes only. " + (alt && S.monoTex(topM(r), v) === bT ? "That gives:" : "For large " + v + " they behave like this:"), tex: [alt && S.monoTex(topM(r), v) === bT ? "\\sum \\left|" + aN + "\\right| = \\sum " + bT : alt && !SH.isSelf ? "\\sum \\left|" + aN + "\\right| = \\sum " + bT + "\\quad\\text{behaves like}\\quad \\sum " + S.monoTex(topM(r), v) : "\\sum\\left|" + aN + "\\right|\\quad\\text{behaves like}\\quad \\sum " + S.monoTex(topM(r), v)] });
			add(st, kk.steps);
			st.push({ title: "So the convergence is conditional", text: "The series converges only thanks to its changing signs. Without them it would grow without end.", tex: [] });
			out.short = out.by + " says it converges, but without its minus signs it would diverge.";
		} else { // div, terms go to 0
			if (d.why === "abswave") { by = "cmp"; out.by = "Comparison test"; var ka = known(d.m, v, r);
				st.push({ title: "The wave cannot save it", text: "The absolute value makes every term positive, so nothing cancels. The size of a sine or cosine is not small on average, so in the long run the terms add up like a constant times this series:", tex: ["\\sum " + S.monoTex(d.m, v)] }); add(st, ka.steps);
			} else if (r.root && !r.root.one && r.root.x !== 1) { by = "ratio"; out.by = "Ratio test"; ratioStep(r, st, v, false); }
			else if (d.first && r.m === 1 && !hasWave(r)) { by = compareSteps(r, st, v, false); out.by = by === "p" ? "p-series" : by === "int" ? "Integral test" : "Limit comparison test"; if (r.tele) st.push({ title: "You can also see it by telescoping", text: "The partial sums collapse to the first piece minus the last one, and the last one runs away.", tex: ["S_{" + v + "} = " + S.pretty(N.F(r.tele.first)) + " - g(" + v + "+1),\\qquad g(" + v + ") = " + S.tex(r.tele.g, v)] }); }
			else {
				by = "split"; out.by = "Splitting into parts"; splitStep(r, st, v, false); var km = known(d.m, v, r);
				if (alt || /\^\{?\(?-1|\\left\(-1/.test(A) || r.m === 2) st.push({ title: "The alternating series test does not apply here", text: "The signs change and the terms go to 0, but the sizes do not shrink steadily: they jump up and down. That is exactly the case the test's second condition rules out.", tex: [] });
				st.push({ title: "One part always pulls the same way", text: "The balanced parts cancel out in the long run. This part does not change sign:", tex: ["\\sum " + S.termTex({ c: d.c, m: d.m }, v)] }); add(st, km.steps);
				st.push({ title: "So the whole series diverges", text: "Convergent plus divergent is divergent.", tex: [] });
			}
			out.short = "The terms go to 0, but not fast enough.";
		}
		if (conv) sumStep(r, st, v, out);
		tests(r, out, by); return out;
	}
	function add(a, b) { b.forEach(function (x) { a.push(x); }); }
	function hasWave(r) { return (r.cls || []).some(function (c) { return c.t.some(function (t) { return t.th; }); }); }
	function topM(r) { var m = null; r.cls.forEach(function (c) { if (c.t.length && (!m || S.cmp(c.t[0].m, m) > 0)) m = c.t[0].m; }); return m; }
	function leadTerm(r) { return r.cls.every(function (c) { return S.isZeroX(c) || (c.t.length && !c.t[0].th); }); }
	function compareSteps(r, st, v, abs) {
		var SH = r.shape, A = S.tex(abs && r.alt ? r.alt.b : r.tree, v), M = topM(r), T = S.monoTex(M, v), c = null, same = true, exact = SH.kind === "p" || r.cls.every(function (x) { return !x.e && x.t.length === 1; });
		r.cls.forEach(function (x) { if (!x.t.length || !S.meq(x.t[0].m, M)) { same = false; return; } var q = x.t[0].c.v < 0 ? N.neg(x.t[0].c) : x.t[0].c; if (c === null) c = q; else if (!N.same(c, q)) same = false; });
		if (abs) st.push({ title: "Look at the sizes only", text: "Drop the signs. If even the sizes add up to something finite, the series converges absolutely.", tex: r.alt ? ["\\left|a_{" + v + "}\\right| = " + A] : [] });
		if (!exact) {
			if (same && c) st.push({ title: "What do the terms look like for large " + v + "?", text: "Keep only the strongest part of the formula. The limit comparison test says: if the quotient goes to a positive number, both series do the same.", tex: ["\\lim_{" + v + "\\to\\infty} \\frac{" + (abs && !r.alt ? "\\left|a_{" + v + "}\\right|" : cleanNeg(r, A, abs)) + "}{" + T.replace(/^\\frac/, "\\;\\frac") + "} " + eqx(abs ? c : c) + (c.v > 0 ? " > 0" : "")] });
			else st.push({ title: "What do the terms look like for large " + v + "?", text: "Their size stays at or below a constant times this one:", tex: [T] });
		}
		var k = known(M, v, r); add(st, k.steps);
		if (!exact) st.push({ title: k.conv ? "So this series converges too" : "So this series diverges too", text: "Both do the same, by the limit comparison test.", tex: [] });
		return exact ? k.by : k.by === "int" ? "int" : "cmp";
	}
	function cleanNeg(r, A) { return r.cls[0].t[0].c.v < 0 ? "-\\left(" + A + "\\right)" : A; }
	function ratioStep(r, st, v, conv) {
		var q = r.ratio || r.root, n1 = S.tex(S.clone(r.tree, { t: "+", a: [{ t: "var" }, { t: "num", v: N.ONE }] }), v), A = S.tex(r.tree, v), L = q.c ? S.pretty(q.c, true) : numT(q.x);
		st.push({ title: "Use the ratio test", text: "Divide the next term by this one. The limit tells how fast the terms shrink in the long run, like the r of a geometric series.", tex: ["L = \\lim_{" + v + "\\to\\infty}\\left|\\frac{a_{" + v + "+1}}{a_{" + v + "}}\\right|" + (n1.length < 90 ? " = \\lim_{" + v + "\\to\\infty}\\left|\\frac{" + n1 + "}{" + A + "}\\right|" : ""), "L " + (/^\\approx/.test(L) ? L : "= " + L)] });
		st.push({ title: conv ? "L is less than 1" : "L is greater than 1", text: conv ? "In the long run each term is about L times the one before, so the series converges like a geometric series." : "In the long run the terms grow.", tex: ["L < 1\\ \\Rightarrow\\ \\text{converges}"].map(function (x) { return conv ? x : "L > 1\\ \\Rightarrow\\ \\text{diverges}"; }) });
	}
	function rootStep(r, st, v, conv) {
		var L = r.root.c && r.root.x ? S.pretty(r.root.c, true) : numT(r.root.x);
		st.push({ title: "Use the root test", text: "The " + v + " sits in the exponent, so take the " + v + "-th root. The exponent disappears.", tex: ["L = \\lim_{" + v + "\\to\\infty}\\sqrt[" + v + "]{\\left|" + S.tex(r.alt ? r.alt.b : r.tree, v) + "\\right|} " + (/^\\approx/.test(L) ? L : "= " + L)] });
		st.push({ title: "L is less than 1", text: "In the long run the terms shrink like the powers of L, a geometric series.", tex: ["L < 1\\ \\Rightarrow\\ \\text{converges}"] });
	}
	function teleSteps(r, st, v) {
		var s = r.sum, n0 = r.from;
		if (s.how === "telerat" && s.pf) {
			var pf = s.pf.slice().sort(function (a, b) { return a.h.v - b.h.v; }), T = "", neg = N.neg;
			pf.forEach(function (o, k) { var c = o.c.v < 0 ? neg(o.c) : o.c, den = v + (o.h.v ? (o.h.v < 0 ? " - " + S.qtex(neg(o.h)) : " + " + S.qtex(o.h)) : ""), d = N.Q(c.d); T += (k ? (o.c.v < 0 ? " - " : " + ") : o.c.v < 0 ? "-" : "") + "\\frac{" + c.n + "}{" + (d.v === 1 ? den : c.d + (o.h.v ? "\\left(" + den + "\\right)" : "\\," + den)) + "}"; });
			st.push({ title: "Split into partial fractions", text: "Write each term as a sum of simple fractions.", tex: [S.tex(r.tree, v) + " = " + T] });
			st.push({ title: "Almost everything cancels", text: "Write out the first few terms: each piece with a minus sign meets the same piece with a plus sign a little later. Only a few pieces at the start survive, and the ones at the end go to 0. That is a telescoping sum, and it converges.", tex: [] });
		} else {
			st.push({ title: "Spot the telescope", text: "Each term is one piece minus the next piece: " + i("a_{" + v + "} = g(" + v + ") - g(" + v + "+1)") + ".", tex: ["g(" + v + ") = " + S.tex(s.g, v)] });
			st.push({ title: "Everything in the middle cancels", text: "Adding up, every piece appears once with plus and once with minus. Only the first piece and the last piece are left.", tex: ["S = g(" + n0 + ") - \\lim_{" + v + "\\to\\infty} g(" + v + ") = " + S.pretty(s.first) + " - " + (s.lim.v < 0 ? "\\left(" + S.pretty(s.lim) + "\\right)" : S.pretty(s.lim))] });
		}
	}
	// a_n = balanced part + steady part, for sign patterns of length 2; words for longer ones
	function splitStep(r, st, v, conv) {
		var T = [], i2, seen = [];
		if (r.m === 2 && !hasWave(r)) {
			r.cls.forEach(function (c) { c.t.forEach(function (t) { if (!seen.some(function (o) { return S.meq(o.m, t.m); })) seen.push(t); }); });
			seen.sort(function (a, b) { return S.cmp(b.m, a.m); });
			seen.slice(0, 5).forEach(function (o) {
				var c = r.cls.map(function (x) { var h = x.t.filter(function (t) { return S.meq(t.m, o.m); })[0]; return h ? h.c : N.ZERO; }), H = N.Q(1, 2), mean = N.mul(N.add(c[0], c[1]), H), osc = N.mul(N.sub(c[0], c[1]), H);
				[[osc, 1], [mean, 0]].forEach(function (p) { if (N.z(p[0])) return; var t = S.termTex({ c: p[0], m: o.m }, v), g = t[0] === "-"; if (g) t = t.slice(1); T.push((T.length ? (g ? " - " : " + ") : g ? "-" : "") + (p[1] ? "(-1)^{" + v + "}" : "") + t); });
			});
			T = T.slice(0, 4);
			st.push({ title: "Split the term into simple parts", text: "For large " + v + ", expand the formula. The parts with " + i("(-1)^{" + v + "}") + " keep switching sign, the others do not.", tex: ["a_{" + v + "} = " + T.join("") + " + \\cdots"] });
		} else st.push({ title: "Split the term into simple parts", text: r.m > 1 ? "The signs and sizes follow a pattern that repeats every " + r.m + " terms. In each part of the formula, add the pattern over one round: " + (conv ? "every part that matters adds up to 0." : "one part does not add up to 0.") : "Separate the waves, which go up and down and cancel in the long run, from the steady part (the average).", tex: conv ? [] : ["a_{" + v + "} = \\text{(waves that cancel)} + " + S.termTex({ c: r.d.c, m: r.d.m }, v) + " + \\cdots"] });
	}
	function sumStep(r, st, v, out) {
		var s = r.sum, t; if (!s) { return; }
		if (s.how === "geo") { t = "S = \\frac{\\text{first term}}{1-r}"; if (s.a.v !== undefined && s.r.v !== undefined) t += " = \\frac{" + S.qtex(s.a) + "}{1-" + (s.r.v < 0 ? "\\left(" + S.qtex(s.r) + "\\right)" : S.qtex(s.r)) + "} = " + s.exact; else t += " \\approx \\frac{" + S.dec(s.a) + "}{1-" + (s.r < 0 ? "\\left(" + S.dec(s.r) + "\\right)" : S.dec(s.r)) + "} \\approx " + S.dec(s.x, 12); st.push({ title: "Find the sum", text: "A geometric series has a formula for its sum.", tex: [t] }); return; }
		if (s.how === "polygeo") { st.push({ title: "Find the sum", text: "Shift trick: write S, write r times S below it with the terms moved one place, and subtract. What is left is a simpler series of the same kind. Repeat until it is a plain geometric series.", tex: ["r = " + S.qtex(s.r) + "\\quad\\Rightarrow\\quad S = " + s.exact] }); return; }
		if (s.how === "tele" || s.how === "telerat") { st.push({ title: "Find the sum", tex: ["S = " + s.exact.replace(/^\\approx /, "") + (/^\\approx/.test(s.exact) ? "\\ \\text{(rounded)}" : "")] }); return; }
		if (s.how === "rat") { st.push({ title: "Find the sum", text: "Split into partial fractions, the pieces are well-known sums. Put together exactly they give:", tex: ["S = " + s.exact + " \\approx " + S.dec(s.x, 10)] }); return; }
		if (s.how === "lnprod") { st.push({ title: "Find the sum", text: "A sum of logarithms is the logarithm of a product, and in this product almost everything cancels.", tex: ["S = \\ln\\prod_{" + v + "} (\\cdots) = " + s.exact] }); return; }
		if (s.how === "match") { st.push({ title: "The sum", text: "Adding the terms (with an exact estimate for the infinite tail) gives " + S.dec(s.x, Math.min(s.digits, 12)) + ". That agrees with a known constant in every digit I can check. A match of digits is strong evidence, not a proof.", tex: ["S = " + s.exact] }); return; }
		st.push({ title: "The sum as a number", text: "I know no short formula for this sum. Adding the terms and estimating the infinite tail gives about " + Math.max(2, Math.min(s.digits, 12)) + " reliable digits:", tex: ["S \\approx " + S.dec(s.x, Math.max(2, Math.min(s.digits, 12)))] });
	}

	/* what every classic test says about this series. s: "yes" (decides), "no" (no answer), "na" (cannot be used) */
	function tests(r, out, by) {
		var T = out.tests, d = r.v, v = out.v, SH = r.shape || {}, alt = r.alt, q;
		function t(key, name, s, say) { T.push({ key: key, name: name, s: s, say: say, page: PG[key][0], used: false }); }
		if (d === "none") { t("div", "Divergence test", "no", "No answer: it could not be settled what the terms do."); return; }
		var toZero = r.lim && r.lim.k === "zero", pos = r.m === 1 && !hasWave(r) && r.cls[0].t.length > 0;
		t("div", "Divergence test", toZero ? "no" : "yes", toZero ? "The terms go to 0, so it gives no answer." : "The terms do not go to 0, so the series diverges.");
		t("geo", "Geometric series", SH.kind === "geometric" ? "yes" : "na", SH.kind === "geometric" ? "Yes, with r = " + (SH.r.q ? S.qtext(SH.r) : plain(SH.r.v)) + ": " + (Math.abs(SH.r.v) < 1 ? "converges." : "diverges.") : "The quotient of two neighbours is not constant.");
		t("p", "p-series", SH.kind === "p" ? "yes" : "na", SH.kind === "p" ? "Yes, with p = " + (SH.p.q && !SH.p.k ? S.qtext(SH.p) : plain(SH.p.v)) + (SH.p.v > 1 ? ": greater than 1, converges." : ": not greater than 1, diverges.") : "Not of the form 1/" + v + "ᵖ.");
		q = r.ratio; t("ratio", "Ratio test", !q ? "no" : q.one || q.x === 1 ? "no" : "yes", !q ? "The limit of the quotient does not exist, so it gives no answer." : q.one || q.x === 1 ? "L = 1, so it gives no answer." : "L = " + lt(q) + (q.x < 1 ? ", less than 1: converges absolutely." : ", greater than 1: diverges."));
		q = r.root; t("ratio", "Root test", !q ? "no" : q.one || q.x === 1 ? "no" : "yes", !q ? "The limit could not be found." : q.one || q.x === 1 ? "L = 1, so it gives no answer." : "L = " + lt(q) + (q.x < 1 ? ", less than 1: converges absolutely." : ", greater than 1: diverges."));
		var by1 = d !== "div" || r.d.why !== "terms";
		t("cmp", "Comparison tests", !by1 ? "na" : d === "abs" || (d === "div" && (pos || r.d.why === "abswave")) ? "yes" : "no", !by1 ? "Not needed: the terms do not even go to 0." : d === "abs" ? "The sizes stay below a multiple of a convergent series: converges absolutely." : d === "div" && (pos || r.d.why === "abswave") ? "The terms are like those of a divergent series: diverges." : "They compare sizes, so they only show that the series does not converge absolutely.");
		t("int", "Integral test", by === "int" ? "yes" : pos && toZero && SH.kind === "p" ? "yes" : "na", by === "int" && pos ? "The matching area is " + (d === "abs" ? "finite: converges." : "infinite: diverges.") : pos && toZero && SH.kind === "p" ? "The area under 1/xᵖ is " + (d === "abs" ? "finite: converges." : "infinite: diverges.") : pos && toZero ? "Would work, but there is an easier way here." : toZero ? "Only for positive, decreasing terms." : "Not needed.");
		if (by === "int" && !pos) T[T.length - 1].s = "na", T[T.length - 1].say = "Only for positive terms. Here it settles the series of sizes.";
		var good = alt && alt.dec !== null && alt.lim && alt.lim.k === "zero";
		t("alt", "Alternating series test", good ? "yes" : "na", good ? "Signs alternate and the sizes shrink to 0" + (alt.dec > r.from ? " (from " + v + " = " + alt.dec + " on)" : "") + ": converges." : alt && !toZero ? "Signs alternate, but the sizes do not go to 0, so it does not apply." : alt ? "Signs alternate, but the sizes do not keep shrinking, so it does not apply." : r.m === 2 ? "The signs change, but the sizes do not shrink steadily." : "The signs do not simply alternate.");
		var map = { div: "Divergence test", geo: "Geometric series", p: "p-series", ratio: "Ratio test", root: "Root test", cmp: "Comparison tests", int: "Integral test", alt: "Alternating series test" };
		T.forEach(function (x) { if (map[by] === x.name) { x.used = true; if (x.s === "na" && by !== "int") { x.s = "yes"; if (by === "p") x.say = "The sizes of the terms form a p-series: " + (d === "div" ? "diverges." : "converges absolutely."); } } });
	}
	function plain(x) { return x === Infinity ? "∞" : String(+x.toPrecision(5)); }
	function lt(q) { if (q.c && q.c.q && !q.c.k) return S.qtext(q.c); var fr = q.x && isFinite(q.x) ? S.toQ(q.x) : null; if (fr && fr.d <= BigInt(100)) return S.qtext(fr); return (q.x === 0 || q.x === Infinity ? "" : "≈ ").replace("≈ ", "") + plain(q.x); }

	var api = { explain: explain, known: known, pages: PG };
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MESSeriesSteps = api;
})(typeof window !== "undefined" ? window : globalThis);
