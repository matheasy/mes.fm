/* MES Infinite Series Calculator + MES Alternating Series Calculator: one script, two pages (data-page on #sr). Maths: lib.js, words: steps.js. */
(function () {
	"use strict";
	var S = window.MESSeries, E = window.MESSeriesSteps, U = window.CASUI, $ = function (id) { return document.getElementById(id); }, root = $("sr"); if (!root) return;
	var ALT = root.getAttribute("data-page") === "alt", MATH = "(-1)^(n+1)/n", R = null, X = null, P = null, A = [], Sm = [], cur = 10, N = 20, view = ALT ? "hops" : "sums", timer = 0, playT = 0, tok = 0;
	var EX = [
		["Famous", [["Harmonic series", "1/n"], ["Alternating harmonic series", "(-1)^(n+1)/n"], ["Basel problem", "1/n^2"], ["Leibniz series for π", "(-1)^n/(2n+1)", 0], ["Series for e", "1/n!", 0], ["Halving for ever", "1/2^n"], ["Apéry's constant", "1/n^3"]]],
		["Geometric & p-series", [["Ratio 2/3", "3(2/3)^n", 0], ["Negative ratio", "(-3)^(n-1)/4^n"], ["Two geometric series", "(2^n+3^n)/6^n"], ["p = 1/2", "1/sqrt(n)"], ["p = 1.01, just enough", "1/n^1.01"]]],
		["Ratio & root test", [["Powers against factorial", "2^n/n!", 0], ["Factorial against nⁿ", "n!/n^n"], ["n over 2ⁿ", "n/2^n"], ["Factorial wins", "n!/100^n"], ["Root test", "(2n/(3n+1))^n"], ["Central binomials", "1/binom(2n,n)"]]],
		["Alternating", [["Slowest of the slow", "(-1)^n/ln(n)", 2], ["Square root", "(-1)^(n+1)/sqrt(n)"], ["Sizes rise first, then fall", "(-1)^(n+1) n^2/(n^3+4)"], ["ln n over n", "(-1)^n ln(n)/n"], ["Terms do not go to 0", "(-1)^n n/(n+1)"], ["Hidden in a cosine", "cos(n pi)/n^2"], ["A trap: alternates but diverges", "(-1)^n/(sqrt(n)+(-1)^n)", 2]]],
		["Comparison & integral test", [["1 / (n ln n)", "1/(n ln(n))", 2], ["1 / (n (ln n)²)", "1/(n (ln n)^2)", 2], ["Fraction of polynomials", "(n^2+1)/(n^4-n+5)"], ["1 − cos(1/n)", "1-cos(1/n)"], ["sin(1/n)", "sin(1/n)"], ["(1 + 1/n)ⁿ", "(1+1/n)^n"]]],
		["Telescoping", [["1 / (n(n+1))", "1/(n(n+1))"], ["Roots", "1/sqrt(n) - 1/sqrt(n+1)"], ["Logarithm", "ln(1-1/n^2)", 2], ["Arctangent", "arctan(n+1) - arctan(n)"]]],
		["Waves", [["sin n over n", "sin(n)/n"], ["sin² n over n", "sin(n)^2/n"], ["cos n over n²", "cos(n)/n^2"], ["Nobody knows (Flint Hills)", "1/(n^3 sin(n)^2)"]]]
	];
	if (ALT) EX = [EX[3], ["Famous", [["Alternating harmonic series", "(-1)^(n+1)/n"], ["Leibniz series for π", "(-1)^n/(2n+1)", 0], ["Alternating squares", "(-1)^(n+1)/n^2"], ["Series for 1/e", "(-1)^n/n!", 0], ["Series for sin 1", "(-1)^n/(2n+1)!", 0], ["Catalan's constant", "(-1)^n/(2n+1)^2", 0]]], ["More", [["Negative ratio", "(-1/3)^n", 0], ["sin(1/n)", "(-1)^n sin(1/n)"], ["Pattern + + − −", "(-1)^(n(n-1)/2)/n"], ["Difference of roots", "(-1)^n (sqrt(n+1)-sqrt(n))"]]]];

	function esc(s) { return U.esc(s); }
	function f(x, k) { // plain number for the page
		if (x === null || x === undefined || isNaN(x)) return "–"; if (!isFinite(x)) return x > 0 ? "∞" : "−∞"; if (x === 0) return "0"; var a = Math.abs(x), s;
		if (a >= 1e9 || a < 1e-5) { s = x.toExponential(3).split("e"); return s[0].replace(/\.?0+$/, "").replace("-", "−") + "×10" + String(+s[1]).split("").map(function (c) { return "⁰¹²³⁴⁵⁶⁷⁸⁹"[c] || "⁻"; }).join(""); }
		s = String(+x.toPrecision(k || 7)).replace("-", "−"); return a >= 1e4 ? Number(+x.toPrecision(k || 7)).toLocaleString("en-US", { maximumFractionDigits: 6 }).replace("-", "−") : s;
	}
	function txt(s) { return esc(s).replace(/\\\(([\s\S]*?)\\\)/g, function (m) { return m; }); }    // inline \( \) stays for MathJax
	/* MathJax after the page itself is up, and only for the newest result */
	var mjReady = false, queue = [];
	function typeset(el) { if (!mjReady) { if (queue.indexOf(el) < 0) queue.push(el); return; } U.typeset(el); }
	function startMath() { if (mjReady) return; mjReady = true; queue.forEach(function (e) { U.typeset(e); }); queue = []; }
	if (document.readyState === "complete") setTimeout(startMath, 60); else window.addEventListener("load", function () { setTimeout(startMath, 60); });

	/* ---------- input ---------- */
	var inp = $("sr-in"), st = $("sr-start"), exSel = $("sr-ex");
	exSel.innerHTML = '<option value="">Choose an example…</option>' + EX.map(function (g) { return '<optgroup label="' + esc(g[0]) + '">' + g[1].map(function (e) { return '<option value="' + esc(e[1] + "@" + (e[2] === undefined ? 1 : e[2])) + '">' + esc(e[0]) + "</option>"; }).join("") + "</optgroup>"; }).join("");
	exSel.addEventListener("change", function () { if (exSel.value) load(exSel.value); });
	function load(v) { var p = v.split("@"); inp.value = p[0]; st.value = p[1]; run(true); }
	root.querySelectorAll("[data-ex]").forEach(function (b) { b.addEventListener("click", function (e) { e.preventDefault(); load(b.getAttribute("data-ex")); if (b.closest(".tu-seo")) root.scrollIntoView({ behavior: "smooth" }); }); });
	$("sr-rand").addEventListener("click", function () { var all = [].concat.apply([], EX.map(function (g) { return g[1]; })), e; do { e = all[Math.floor(Math.random() * all.length)]; } while (e[1] === inp.value); load(e[1] + "@" + (e[2] === undefined ? 1 : e[2])); });
	$("sr-chips").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return; var t = b.getAttribute("data-ins"), a = inp.selectionStart, z = inp.selectionEnd, v = inp.value; if (b.getAttribute("data-wrap")) { inp.value = t + (/[+\-]/.test(v.replace(/^\s*-/, "")) && !/^\([^()]*\)$/.test(v) ? "(" + v + ")" : v); } else { inp.value = v.slice(0, a) + t + v.slice(z); inp.selectionStart = inp.selectionEnd = a + t.length; }
		inp.focus({ preventScroll: true }); changed();
	});
	function changed() { clearTimeout(timer); timer = setTimeout(function () { run(); }, 280); }
	inp.addEventListener("input", function () { var m = /^\s*(?:\\sum|sum|Σ|∑)/i.test(inp.value); if (m) try { var p = S.parse(inp.value); if (p.start !== undefined) st.value = p.start; } catch (e) { /* still typing */ } changed(); });
	inp.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); clearTimeout(timer); run(); } });
	st.addEventListener("input", changed); st.addEventListener("change", changed);

	function run(ex) {
		clearTimeout(timer); stop(); if (!ex) exSel.value = "";
		var s = Math.round(+st.value), hint = $("sr-hint"), r; if (!isFinite(s) || st.value === "") s = 1; s = Math.max(0, Math.min(1000, s)); hint.innerHTML = ""; hint.hidden = true;
		try { r = S.run(inp.value, s); } catch (e) {
			if (!e.bad) { if (window.console) console.error(e); e = { message: "I can't work with this formula." }; }
			hint.hidden = false; hint.className = "sr-hint sr-hint--err"; hint.textContent = e.message; root.classList.add("sr-stale"); return;
		}
		root.classList.remove("sr-stale"); R = r; X = E.explain(r); window.MESSeriesDebug = { R: R, X: X };
		var hs = r.p.hints.map(function (h) { return "<div>" + esc(h.msg) + ' <button type="button" class="tu-chip" data-fix="' + esc(h.fix) + '">Did you mean ' + esc(h.fix) + "?</button></div>"; });
		if (ALT && r.v !== "undef" && !r.alt && r.m === 1 && !hasWaves(r)) hs.push('<div>The signs of this series do not alternate. <button type="button" class="tu-chip" data-fix="' + esc("(-1)^(" + r.p.v + "+1) (" + r.p.expr + ")") + '">Make it alternate</button></div>');
		if (hs.length) { hint.hidden = false; hint.className = "sr-hint"; hint.innerHTML = hs.join(""); }
		show(); link();
	}
	function hasWaves(r) { return (r.cls || []).some(function (c) { return c.t.some(function (t) { return t.th; }); }); }
	$("sr-hint").addEventListener("click", function (e) { var b = e.target.closest("[data-fix]"); if (b) { inp.value = b.getAttribute("data-fix"); run(); } });
	function link() { try { history.replaceState(null, "", location.pathname + "?a=" + encodeURIComponent(inp.value.trim()) + "&n=" + R.start + location.hash); } catch (e) { /* file: */ } }
	var first = true;

	/* ---------- result ---------- */
	function show() {
		var h = $("sr-hero"), s = R.sum, k = { abs: "abs", cond: "cond", div: "div", zero: "abs" }[R.v] || "none", big = "";
		h.className = "tu-card sr-hero sr-" + k; $("sr-verdict").textContent = X.verdict; $("sr-icon").textContent = { abs: "✓", cond: "±", div: "✕", none: "?" }[k];
		$("sr-eq").innerHTML = "\\[" + esc(X.head || S.tex(R.tree, R.p.v)) + (s && s.exact && !/^\\approx/.test(s.exact) ? " " + (s.how === "match" ? "\\approx " : "= ") + esc(s.exact) : R.v === "div" && R.d.why !== "terms" && R.m === 1 && !hasWaves(R) ? " = " + (S.term(R.tree, R.from + 50) < 0 ? "-" : "") + "\\infty" : "") + "\\]";
		if (s) { var dg = Math.min(12, s.digits); big = "<b>Sum " + (s.exact === "0" || (s.exactText && /^−?\d+$/.test(s.exactText)) ? "= " : "≈ ") + f(s.x, dg) + "</b>" + (s.exactText && !/^−?\d+$/.test(s.exactText) ? " " + (s.how === "match" ? "(matches " + esc(s.exactText) + ")" : "= " + esc(s.exactText)) : "") + (s.digits < 9 && !s.exact ? " (about " + s.digits + " digits are certain)" : ""); }
		$("sr-sum").innerHTML = big; $("sr-sum").hidden = !big; $("sr-short").textContent = X.short || ""; $("sr-note").textContent = X.note || ""; $("sr-note").hidden = !X.note;
		typeset($("sr-eq"));
		var dead = R.v === "undef"; ["sr-chart-card", "sr-table-card"].forEach(function (id) { $(id).hidden = dead; });
		$("sr-steps-card").hidden = !X.steps.length; $("sr-tests-card").hidden = !X.tests.length;
		$("sr-steps").innerHTML = '<ol class="cs-steps">' + X.steps.map(function (q) { return '<li class="cs-step"><div class="cs-step__h">' + txt(q.title) + "</div>" + (q.text ? '<p class="cs-step__t">' + txt(q.text) + "</p>" : "") + (q.tex || []).map(U.m).join("") + "</li>"; }).join("") + "</ol>"; typeset($("sr-steps"));
		$("sr-tests").innerHTML = X.tests.map(function (t) { var w = { yes: "Decides", no: "No answer", na: "Does not fit" }[t.s]; return '<li class="sr-t sr-t--' + t.s + (t.used ? " sr-t--used" : "") + '"><span class="sr-t__s">' + w + '</span><div class="sr-t__m"><b>' + esc(t.name) + "</b>" + (t.used ? ' <span class="sr-t__u">used above</span>' : "") + "<br><span>" + esc(t.say) + '</span></div><a href="' + t.page + '" aria-label="' + esc(t.name) + ': lesson with video">Lesson</a></li>'; }).join("");
		if (!dead) { A = []; Sm = []; cur = Math.min(R.from + (first ? 9 : Math.max(0, cur - (P || 0))), R.from + N - 1); P = R.from; fill(N); chart(); table(); accuracy(); if (first && !matchMedia("(prefers-reduced-motion: reduce)").matches) intro(); } else { $("sr-acc-card").hidden = true; }
		first = false;
	}
	function fill(n) { var i = A.length, s = i ? Sm[i - 1] : 0; for (; i < n; i++) { var t = S.term(R.tree, R.from + i); A.push(t); s += t; Sm.push(s); } }

	/* ---------- chart ---------- */
	var cv = $("sr-cv"), g = cv.getContext("2d"), rng = $("sr-n"), sel = $("sr-range");
	function css(v) { return getComputedStyle(root).getPropertyValue(v).trim(); }
	function setN(n) { cur = Math.max(R.from, Math.min(R.from + N - 1, Math.round(n))); chart(); }
	rng.addEventListener("input", function () { stop(); setN(+rng.value); });
	sel.addEventListener("change", function () { stop(); N = +sel.value; fill(N); setN(cur); });
	$("sr-view").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; view = b.getAttribute("data-v"); chart(); });
	$("sr-prev").addEventListener("click", function () { stop(); setN(cur - 1); }); $("sr-next").addEventListener("click", function () { stop(); setN(cur + 1); });
	$("sr-play").addEventListener("click", function () { if (playT) { stop(); return; } if (cur >= R.from + N - 1) cur = R.from; play(Math.max(30, Math.min(450, 9000 / N))); });
	function play(ms, end) { $("sr-play").textContent = "❚❚ Pause"; playT = setInterval(function () { if (cur >= (end || R.from + N - 1)) { stop(); return; } setN(cur + 1); }, ms); }
	function stop() { clearInterval(playT); playT = 0; $("sr-play").textContent = "▶ Play"; }
	function intro() { var e = cur; cur = R.from; chart(); play(160, e); }
	function drag(e) { var b = cv.getBoundingClientRect(), x = (e.clientX - b.left - PL) / (b.width - PL - PR); stop(); setN(R.from + x * (N - 1)); }
	cv.addEventListener("pointerdown", function (e) { cv.setPointerCapture(e.pointerId); drag(e); }); cv.addEventListener("pointermove", function (e) { if (e.buttons || (e.pointerType !== "mouse" && e.pressure > 0)) drag(e); });
	cv.addEventListener("keydown", function (e) { var d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key]; if (d) { e.preventDefault(); stop(); setN(cur + d); } else if (e.key === "Home") { e.preventDefault(); setN(R.from); } else if (e.key === "End") { e.preventDefault(); setN(R.from + N - 1); } });
	var PL = 52, PR = 14;
	function step(sp, n) { var r = sp / n, p = Math.pow(10, Math.floor(Math.log10(r))), q = r / p; return (q < 1.5 ? 1 : q < 3.5 ? 2 : q < 7.5 ? 5 : 10) * p; }
	function tick(v, s) { if (Math.abs(v) < s * 1e-6) return "0"; var a = Math.abs(v); return a >= 1e6 || (a < 1e-4) ? v.toExponential(1).replace("e+", "e") : v.toFixed(Math.max(0, Math.min(8, -Math.floor(Math.log10(s) + 1e-9)))).replace("-", "−"); }
	function chart() {
		if (!R || R.v === "undef") return; var i = cur - R.from, s = R.sum, sums = Sm.slice(0, N), W = cv.clientWidth, H = cv.clientHeight; if (!W) return;
		rng.min = R.from; rng.max = R.from + N - 1; rng.value = cur; cv.setAttribute("aria-valuenow", cur); cv.setAttribute("aria-valuemin", R.from); cv.setAttribute("aria-valuemax", R.from + N - 1); cv.setAttribute("aria-valuetext", "n = " + cur + ", partial sum " + f(Sm[i]));
		$("sr-view").querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === view)); });
		var dpr = window.devicePixelRatio || 1; if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); } g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
		var C = { grid: css("--sr-grid"), ax: css("--sr-axis"), tx: css("--sr-text"), line: css("--sr-line"), up: css("--sr-up"), dn: css("--sr-down"), sum: css("--sr-sum"), band: css("--sr-band"), bg: css("--sr-bg") }; g.font = "12px system-ui, sans-serif"; g.lineJoin = "round";
		var bound = errBound(i); if (view === "hops") hops(W, H, C, i); else if (view === "terms") bars(W, H, C, i); else lines(W, H, C, i, bound);
		var v = R.p.v, T = [["n", cur], ["Term a" + sub(cur), f(A[i])], ["Partial sum S" + sub(cur), f(Sm[i])]]; if (s) T.push(["Still to go to the sum", f(Math.abs(s.x - Sm[i]) < 1e-15 ? 0 : s.x - Sm[i], 4)]); if (bound !== null) T.push(["Promised: error at most", f(bound, 4)]);
		$("sr-read").innerHTML = T.map(function (t) { return "<div><span>" + (t[0] === "n" ? v : t[0]) + "</span><b>" + t[1] + "</b></div>"; }).join("");
		$("sr-cap").textContent = caption(i, bound); $("sr-key").innerHTML = legend(bound);
	}
	function sub(n) { return "<sub>" + n + "</sub>"; }
	// alternating series estimation: |S - S_n| <= b_{n+1} once the sizes decrease from n+1 on
	function errBound(i) { var a = R.alt; return a && a.dec !== null && a.lim && a.lim.k === "zero" && R.v !== "div" && cur + 1 >= a.dec && cur + 1 >= a.from ? Math.abs(S.term(a.b, cur + 1)) : null; }
	function caption(i, b) {
		if (view === "hops") return b !== null ? "Each hop is shorter than the one before and goes the other way, so the sum is trapped between the last two landing points. The picture zooms in as you add terms." : R.v === "div" ? "Each hop is one term. The landing points never settle on one spot." : "Each hop is one term: right for plus, left for minus.";
		if (view === "terms") return "One bar per term. " + (R.lim && R.lim.k === "zero" ? "They fade to 0" + (R.v === "div" ? ", but not fast enough." : ".") : R.v === "none" ? "" : "They do not fade to 0, so the series cannot converge.");
		if (b !== null) return "The shaded band is the promise of the alternating series test: from here on the true sum is never further away than the next term.";
		if (R.v === "div") return R.d.why === "terms" ? "The partial sums never settle." : "It may look as if the curve flattens out, but it never stops climbing. That is why a picture alone is no proof."; return R.v === "none" ? "Partial sums can hint, but never prove." : "The partial sums close in on the dashed line, the sum of the series.";
	}
	function legend(b) { var k = view === "terms" ? [["sr-k-up", "plus"], ["sr-k-dn", "minus"]] : view === "hops" ? [["sr-k-up", "plus"], ["sr-k-dn", "minus"]] : [["sr-k-line", "partial sums"]]; if (view !== "terms" && R.sum) k.push(["sr-k-sum", "sum of the series"]); if (view === "sums" && b !== null) k.push(["sr-k-band", "where the sum must be"]); return k.map(function (x) { return '<span><i class="' + x[0] + '"></i>' + x[1] + "</span>"; }).join(""); }
	function frame(W, H, C, lo, hi, xs) {
		var T = 12, B = H - 26, Y = function (y) { return B - (y - lo) / (hi - lo) * (B - T); }, X2 = function (k) { return PL + (N > 1 ? k / (N - 1) : 0.5) * (W - PL - PR); }, sy = step(hi - lo, Math.max(3, H / 62)), y, k;
		g.lineWidth = 1; g.textAlign = "right"; g.textBaseline = "middle"; for (y = Math.ceil(lo / sy) * sy; y <= hi + sy * 1e-6; y += sy) { g.strokeStyle = Math.abs(y) < sy * 1e-6 ? C.ax : C.grid; g.beginPath(); g.moveTo(PL, Y(y)); g.lineTo(W - PR, Y(y)); g.stroke(); g.fillStyle = C.tx; g.fillText(tick(y, sy), PL - 6, Y(y)); }
		var sx = Math.max(1, Math.round(step(N, Math.max(3, W / 90)))); g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillStyle = C.tx; for (k = Math.ceil(R.from / sx) * sx; k < R.from + N; k += sx) g.fillText(k, X2(k - R.from), H - 8);
		return { X: X2, Y: Y, T: T, B: B };
	}
	function span(a) { var lo = Infinity, hi = -Infinity; a.forEach(function (y) { if (isFinite(y)) { if (y < lo) lo = y; if (y > hi) hi = y; } }); if (!(hi > lo)) { lo = (isFinite(lo) ? lo : 0) - 1; hi = lo + 2; } var p = (hi - lo) * 0.08; return [lo - p, hi + p]; }
	function lines(W, H, C, i, b) {
		var a = Sm.slice(0, N), s = R.sum, r = span(a.concat(s ? [s.x] : [])), F = frame(W, H, C, r[0], r[1]), k;
		if (b !== null) { g.fillStyle = C.band; var y1 = Math.max(F.T, F.Y(Sm[i] + b)), y2 = Math.min(F.B, F.Y(Sm[i] - b)); g.fillRect(F.X(i), y1, W - PR - F.X(i), Math.max(2, y2 - y1)); }
		if (s) { g.strokeStyle = C.sum; g.lineWidth = 2; g.setLineDash([7, 5]); g.beginPath(); g.moveTo(PL, F.Y(s.x)); g.lineTo(W - PR, F.Y(s.x)); g.stroke(); g.setLineDash([]); }
		g.strokeStyle = C.line; g.lineWidth = 2; g.globalAlpha = 0.3; path(0, N); g.globalAlpha = 1; path(0, i + 1);
		if (N <= 100) for (k = 0; k < N; k++) if (isFinite(Sm[k])) { g.globalAlpha = k <= i ? 1 : 0.3; g.fillStyle = C.line; g.beginPath(); g.arc(F.X(k), F.Y(Sm[k]), N <= 50 ? 3.4 : 2.2, 0, 7); g.fill(); } g.globalAlpha = 1;
		g.strokeStyle = C.ax; g.lineWidth = 1; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(F.X(i), F.T); g.lineTo(F.X(i), F.B); g.stroke(); g.setLineDash([]); dot(F.X(i), F.Y(Sm[i]), C.line, C.bg);
		function path(p, q) { g.beginPath(); for (var k = p, pen = false; k < q; k++) { if (!isFinite(Sm[k])) { pen = false; continue; } if (pen) g.lineTo(F.X(k), F.Y(Sm[k])); else g.moveTo(F.X(k), F.Y(Sm[k])); pen = true; } g.stroke(); }
	}
	function dot(x, y, c, bg) { if (!isFinite(y)) return; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = 2.5; g.strokeStyle = bg; g.stroke(); }
	function bars(W, H, C, i) {
		var r = span(A.slice(0, N).concat([0])), F = frame(W, H, C, r[0], r[1]), w = Math.max(1, Math.min(26, (W - PL - PR) / N * 0.62)), k;
		for (k = 0; k < N; k++) { if (!isFinite(A[k])) continue; g.globalAlpha = k === i ? 1 : k < i ? 0.75 : 0.28; g.fillStyle = A[k] >= 0 ? C.up : C.dn; var y0 = F.Y(0), y = F.Y(A[k]); g.fillRect(F.X(k) - w / 2, Math.min(y, y0), w, Math.max(1, Math.abs(y - y0))); } g.globalAlpha = 1;
		g.strokeStyle = C.ax; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(F.X(i), F.T); g.lineTo(F.X(i), F.B); g.stroke(); g.setLineDash([]);
	}
	function hops(W, H, C, i) {
		var L = 16, Rr = W - 16, a = [0].concat(Sm.slice(0, i + 1)), k0 = Math.max(0, a.length - 7), near = a.slice(k0), s = R.sum, r = span(near.concat(s ? [s.x] : [])), Bx = H - 46, Xx = function (x) { return L + (x - r[0]) / (r[1] - r[0]) * (Rr - L); }, sx = step(r[1] - r[0], Math.max(3, W / 110)), x, k;
		g.strokeStyle = C.ax; g.lineWidth = 1.5; g.beginPath(); g.moveTo(L, Bx); g.lineTo(Rr, Bx); g.stroke(); g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillStyle = C.tx;
		for (x = Math.ceil(r[0] / sx) * sx; x <= r[1]; x += sx) { g.beginPath(); g.moveTo(Xx(x), Bx - 4); g.lineTo(Xx(x), Bx + 4); g.stroke(); g.fillText(tick(x, sx), Math.max(24, Math.min(W - 24, Xx(x))), Bx + 19); }
		var b = errBound(i); if (b !== null) { g.fillStyle = C.band; var p = Xx(a[a.length - 1]), q = Xx(a[a.length - 1] + (A[i] > 0 ? -b : b)); g.fillRect(Math.min(p, q), 10, Math.abs(p - q), Bx - 10); }
		if (s) { g.strokeStyle = C.sum; g.lineWidth = 2; g.setLineDash([7, 5]); g.beginPath(); g.moveTo(Xx(s.x), 10); g.lineTo(Xx(s.x), Bx); g.stroke(); g.setLineDash([]); g.fillStyle = C.sum; g.font = "bold 12px system-ui, sans-serif"; g.fillText("sum " + f(s.x, 6), Math.max(50, Math.min(W - 50, Xx(s.x))), H - 8); g.font = "12px system-ui, sans-serif"; }
		var mh = Bx - 30, mw = 1, ly = -99; for (k = Math.max(1, k0 + 1); k < a.length; k++) mw = Math.max(mw, Math.abs(Xx(a[k]) - Xx(a[k - 1]))); var sc = Math.min(0.62, mh / mw); g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip();
		for (k = Math.max(1, k0 + 1); k < a.length; k++) { var x1 = Xx(a[k - 1]), x2 = Xx(a[k]), h = Math.max(6, Math.min(mh, Math.abs(x2 - x1) * sc)), last = k === a.length - 1; g.strokeStyle = x2 >= x1 ? C.up : C.dn; g.lineWidth = last ? 3.5 : 2; g.globalAlpha = last ? 1 : 0.35 + 0.5 * (k - k0) / (a.length - k0); g.beginPath(); g.ellipse((x1 + x2) / 2, Bx, Math.max(0.5, Math.abs(x2 - x1) / 2), h, 0, Math.PI, 0); g.stroke();
			g.fillStyle = C.line; g.beginPath(); g.arc(x2, Bx, last ? 7 : 3.5, 0, 7); g.fill(); if (last) { g.globalAlpha = 1; g.lineWidth = 2.5; g.strokeStyle = C.bg; g.stroke(); } }
		// size labels: newest hop first, skipping any that would sit on one already written
		for (k = a.length - 1, ly = []; k > k0 && k > 0 && ly.length < 4; k--) { var u1 = Xx(a[k - 1]), u2 = Xx(a[k]), mx = (u1 + u2) / 2, my = Math.max(14, Bx - Math.max(6, Math.abs(u2 - u1) * sc) - 7); if (Math.abs(u2 - u1) < 46 || ly.some(function (q) { return Math.abs(q[1] - my) < 15 && Math.abs(q[0] - mx) < 60; })) continue; ly.push([mx, my]); var tl = (A[k - 1] >= 0 ? "+" : "−") + f(Math.abs(A[k - 1]), 3), tw = g.measureText(tl).width / 2 + 3; g.fillStyle = C.bg; g.globalAlpha = 0.85; g.fillRect(mx - tw, my - 11, tw * 2, 14); g.globalAlpha = 1; g.fillStyle = u2 >= u1 ? C.up : C.dn; g.fillText(tl, mx, my); }
		g.restore(); g.globalAlpha = 1;
	}
	window.addEventListener("resize", chart); if (window.ResizeObserver) new ResizeObserver(chart).observe(cv);
	new MutationObserver(chart).observe(document.body, { attributes: true, attributeFilter: ["class"] });
	if (window.MESPanel) window.MESPanel.add($("sr-chart-card"), { bar: $("sr-chart-btns"), title: "Chart", onChange: chart, step: false });

	/* ---------- how many terms for a wanted accuracy ---------- */
	function accuracy() {
		var a = R.alt, c = $("sr-acc-card"), ok = a && a.dec !== null && a.lim && a.lim.k === "zero" && R.v !== "div"; c.hidden = !ok && !(ALT && R.v !== "undef"); if (c.hidden) return; $("sr-acc-in").hidden = !ok; var o = $("sr-acc-out");
		if (!ok) { o.innerHTML = "<p>The error promise only holds for an alternating series whose sizes shrink to 0. This is not one.</p>"; return; }
		var e = parseFloat(String($("sr-eps").value).replace(",", ".").replace(/×10\^?|x10\^?/, "e")); if (!(e > 0)) { o.innerHTML = "<p>Type a number greater than 0, such as 0.001.</p>"; return; }
		var lo = Math.max(a.dec, a.from), b = function (n) { var w = S.termW(a.b, n); return w[1] > 1000 ? Infinity : Math.abs(w[0]) * Math.pow(2, w[1]); }, hi, m, n1; if (b(lo) <= e) n1 = lo; else { hi = lo + 1; while (b(hi) > e && hi < 1e15) hi = lo + (hi - lo) * 2; if (hi >= 1e15) { o.innerHTML = "<p>That would take more than a million billion terms: this series closes in extremely slowly.</p>"; return; } var l = lo; while (hi - l > 1) { m = Math.floor((hi + l) / 2); if (b(m) <= e) hi = m; else l = m; } n1 = hi; }
		var last = Math.max(R.from, n1 - 1), cnt = last - R.from + 1, h = "<p><b>" + cnt.toLocaleString("en-US") + (cnt === 1 ? " term is" : " terms are") + " enough</b> (up to " + R.p.v + " = " + last.toLocaleString("en-US") + "). The first term left out is " + f(b(last + 1), 4) + ", and the error is never larger than that.</p>";
		if (cnt <= 200000) { var s = 0; for (n1 = R.from; n1 <= last; n1++) s += S.term(R.tree, n1); h += "<p>S" + sub(last) + " = " + f(s, 10) + (R.sum ? ". The real error is " + f(Math.abs(R.sum.x - s), 3) + "." : "") + "</p>"; if (cnt <= 2000) h += '<button type="button" class="tu-btn tu-btn--ghost" id="sr-acc-show">Show it in the chart</button>'; }
		o.innerHTML = h; var bt = $("sr-acc-show"); if (bt) bt.addEventListener("click", function () { stop(); var need = [].map.call(sel.options, function (x) { return +x.value; }).filter(function (x) { return x >= cnt; })[0] || 2000; if (N < cnt) { N = need; sel.value = String(N); fill(N); } setN(last); $("sr-chart-card").scrollIntoView({ block: "nearest", behavior: "smooth" }); });
	}
	$("sr-eps").addEventListener("input", accuracy); root.querySelectorAll("[data-eps]").forEach(function (b) { b.addEventListener("click", function () { $("sr-eps").value = b.getAttribute("data-eps"); accuracy(); }); });

	/* ---------- table: small n, then powers of ten (the far ones a little later) ---------- */
	function table() {
		var t = ++tok, body = $("sr-tab"), o = R.from, small = [0, 1, 2, 3, 4], rows = [], s = 0, i = 0, marks = [10, 100, 1000, 10000, 100000], mi = 0; body.innerHTML = ""; $("sr-tab-d").hidden = !R.sum;
		function row(n, a, sum) { var fr = ""; if (n - o < 5) try { var q = S.evQ(R.tree, n); if (q && q.d > 1n && q.d < 100000n) fr = " <small>= " + S.qtext(q) + "</small>"; } catch (e) { /* no fraction */ } rows.push("<tr><td>" + n.toLocaleString("en-US") + "</td><td>" + f(a, 6) + fr + "</td><td>" + f(sum, 9) + "</td>" + (R.sum ? "<td>" + f(Math.abs(R.sum.x - sum) < 1e-15 ? 0 : Math.abs(R.sum.x - sum), 3) + "</td>" : "") + "</tr>"); }
		(function part() { if (t !== tok) return; var end = Date.now() + 12; while (Date.now() < end && mi < marks.length) for (var k = 0; k < 200 && mi < marks.length; k++) { var n = o + i, a = S.term(R.tree, n); s += a; if (small.indexOf(i) >= 0) row(n, a, s); else if (n >= marks[mi]) { row(n, a, s); mi++; } if (!isFinite(s)) mi = marks.length; i++; } body.innerHTML = rows.join(""); if (mi < marks.length) setTimeout(part, 10); })();
	}

	/* ---------- buttons ---------- */
	$("sr-copy").addEventListener("click", function () { U.copy(location.origin + "/" + root.getAttribute("data-slug") + "?a=" + encodeURIComponent(inp.value.trim()) + "&n=" + (R ? R.start : 1), "Link copied"); });
	$("sr-copys").addEventListener("click", function () { if (!X) return; U.copy((X.head || "") + "\n" + X.verdict + ". " + (X.short || "") + "\n\n" + X.steps.map(function (q, i) { return (i + 1) + ". " + q.title + "\n" + (q.text ? q.text.replace(/\\\(|\\\)/g, "$") + "\n" : "") + (q.tex || []).map(function (t) { return "$$" + t + "$$"; }).join("\n"); }).join("\n\n"), "Solution copied, with LaTeX"); });
	$("sr-latex").addEventListener("click", function () { if (X) window.open("/latex?tex=" + encodeURIComponent([X.head].concat([].concat.apply([], X.steps.map(function (q) { return q.tex || []; }))).map(function (t) { return "$$" + t + "$$"; }).join("\n\n")), "_blank", "noopener"); });

	var q = new URLSearchParams(location.search.replace(/\+/g, "%2B")); /* a + typed by hand in the address is a plus, not a space */ inp.value = (q.get("a") || inp.value || MATH).slice(0, 400); if (/^\d{1,4}$/.test(q.get("n") || "")) st.value = q.get("n"); N = +sel.value; run(true); if (!q.get("a")) try { history.replaceState(null, "", location.pathname + location.hash); } catch (e) { /* file: */ }
})();
