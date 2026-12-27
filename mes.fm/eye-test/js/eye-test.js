/* MESEye: the measuring part of mes.fm/eye-test (pure, node tests tool_apps_src/eye-test-tests.js). Lengths in mm, angles in arc minutes unless a name says otherwise. */
(function (root) {
	"use strict";
	var ARC = Math.PI / 180 / 60, CARD = { w: 85.6, h: 53.98 };      // ISO/IEC 7810 ID-1: every bank card
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

	/* ---------- sizes: a 20/20 letter is 5 arc minutes tall, each stroke 1 ---------- */
	function sizeAt(arcmin, dist) { return 2 * dist * Math.tan(arcmin * ARC / 2); }
	function letterMM(logmar, dist) { return sizeAt(5 * Math.pow(10, logmar), dist); }
	function logmarOf(mm, dist) { return Math.log10(2 * Math.atan(mm / 2 / dist) / ARC / 5); }
	/* device pixels per mm from the drawn card width (CSS px) and the pixel ratio; kept in device pixels so browser zoom does not spoil it */
	function dpmm(cssPx, dpr) { return cssPx * dpr / CARD.w; }
	/* the smallest line (logMAR, in steps of 0.1) whose strokes are still at least `px` device pixels wide */
	function floorLevel(dpm, dist, px) { var l = Math.log10((px || 1.5) / (sizeAt(1, dist) * dpm)); return Math.ceil(l * 10 - 1e-6) / 10; }
	/* the biggest line that fits in `mm` */
	function ceilLevel(mm, dist) { return Math.floor(logmarOf(mm, dist) * 10 + 1e-6) / 10; }
	/* how far away you must sit for a line to be drawn properly */
	function distFor(logmar, dpm, px) { return (px || 1.5) / dpm / (2 * Math.tan(Math.pow(10, logmar) * ARC / 2)); }

	/* ---------- names of a result ---------- */
	var FEET = [10, 12.5, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 320, 400, 500, 630, 800];
	function feet(l) { var v = 20 * Math.pow(10, l), b = FEET[0]; FEET.forEach(function (f) { if (Math.abs(Math.log(f / v)) < Math.abs(Math.log(b / v))) b = f; }); return b; }
	function snellen(l) { return "20/" + feet(l); }
	function metric(l) { return "6/" + +(feet(l) * 0.3).toPrecision(2); }
	function decimal(l) { return Math.pow(10, -l).toFixed(2); }
	function grade(l) { return l <= 0.005 ? "Normal or sharper" : l <= 0.105 ? "Close to normal" : l <= 0.305 ? "A bit blurred" : l <= 0.505 ? "Blurred" : l <= 1.005 ? "Very blurred" : "Extremely blurred"; }

	/* ---------- the letter test ----------
	   Quick way down (one letter a line) to the first mistake, back up two lines, then `n` letters a line until fewer than `pass` are right.
	   Result by the letter (like the ETDRS chart): every right letter is worth step / n; lines bigger than the first full line count as all right.
	   opts {top, floor, step, n, pass, choices, rnd}. The same machine runs the contrast test (levels = -log contrast). */
	function Stair(o) {
		var step = o.step || 0.1, n = o.n || 5, pass = o.pass || 3, ch = o.choices || 4, rnd = o.rnd || Math.random;
		var N = Math.max(0, Math.round((o.top - o.floor) / step)), idx = 0, phase = 0, rows = {}, last = -1, S = { done: false, asked: 0 };
		function lv(i) { return +(o.top - i * step).toFixed(6); }
		function row(i) { return rows[i] || (rows[i] = { ok: 0, n: 0 }); }
		S.next = function () { var c; do { c = Math.floor(rnd() * ch); } while (ch > 2 && c === last && rnd() < 0.75); last = c; S.cur = { level: lv(idx), what: c, phase: phase }; return S.cur; };
		function full(i) { return i < 0 || (rows[i] && rows[i].n >= n); }
		function finish() {
			S.done = true; var first = N, k; for (k in rows) if (rows[k].n >= n && +k < first) first = +k;
			var right = 0, tested = 0; for (k = first; k <= N; k++) if (rows[k] && rows[k].n >= n) { right += rows[k].ok; tested += n; }
			var allRight = rows[N] && rows[N].n >= n && rows[N].ok === n, none = right === 0 && first === 0;
			S.result = { value: +(lv(first) + step - step * right / n).toFixed(3), limit: allRight ? "floor" : none ? "top" : "", asked: S.asked, top: lv(0), floor: lv(N) };
		}
		S.answer = function (a) {
			if (S.done) return; var good = a === S.cur.what; S.asked++;
			if (phase === 0) {
				if (good && idx < N) { idx = Math.min(N, idx + (idx + 2 <= N && lv(idx) > 0.55 && !o.fine ? 2 : 1)); return good; }
				phase = 1; idx = good ? Math.max(0, N - (N > 0 ? 1 : 0)) : Math.max(0, idx - 2); return good;
			}
			var r = row(idx); r.n++; if (good) r.ok++;
			if (r.n < n) return good;
			if (r.ok >= pass) { var d = idx + 1; while (d <= N && full(d)) d++; if (d > N || lower(idx)) finish(); else idx = d; }
			else { var u = idx - 1; if (u < 0 || full(u)) finish(); else idx = u; }
			return good;
		};
		function lower(i) { for (var k in rows) if (+k > i && rows[k].n >= n && rows[k].ok < pass) return true; return false; }
		S.progress = function () { return S.done ? 1 : phase === 0 ? 0.3 * idx / Math.max(1, N) : 0.3 + 0.7 * Math.min(0.95, S.asked / (S.asked + n * 1.5)); };
		return S;
	}
	/* two eyes: what a difference means. The same eye tested twice easily differs by one line. */
	function compare(r, l, lineSize) { var d = l - r, a = Math.abs(d); return { diff: a, better: a < lineSize * 0.95 ? "" : d > 0 ? "R" : "L", clear: a >= lineSize * 1.95 }; }

	/* ---------- the ten Sloan letters on a 5 x 5 grid (own drawing): P = polygons, R = rings / stroked lines of width 1 ---------- */
	var LET = "CDHKNORSVZ".split("");
	function glyph(x, ch) {   // draws into the unit square 0..5 with the current fillStyle / strokeStyle
		function poly(p) { x.beginPath(); for (var i = 0; i < p.length; i += 2) { if (i) x.lineTo(p[i], p[i + 1]); else x.moveTo(p[i], p[i + 1]); } x.closePath(); x.fill(); }
		x.lineWidth = 1; x.lineCap = "butt"; x.lineJoin = "miter";
		if (ch === "E") { poly([0, 0, 5, 0, 5, 1, 1, 1, 1, 2, 5, 2, 5, 3, 1, 3, 1, 4, 5, 4, 5, 5, 0, 5]); }
		else if (ch === "O") { x.beginPath(); x.arc(2.5, 2.5, 2, 0, 7); x.stroke(); }
		else if (ch === "C") { var o = Math.asin(0.2), i = Math.asin(1 / 3); x.beginPath(); x.arc(2.5, 2.5, 2.5, o, 2 * Math.PI - o); x.arc(2.5, 2.5, 1.5, 2 * Math.PI - i, i, true); x.closePath(); x.fill(); }
		else if (ch === "D") { x.beginPath(); x.moveTo(0.5, 0.5); x.lineTo(2.5, 0.5); x.arc(2.5, 2.5, 2, -Math.PI / 2, Math.PI / 2); x.lineTo(0.5, 4.5); x.closePath(); x.stroke(); }
		else if (ch === "H") { poly([0, 0, 1, 0, 1, 2, 4, 2, 4, 0, 5, 0, 5, 5, 4, 5, 4, 3, 1, 3, 1, 5, 0, 5]); }
		else if (ch === "N") { poly([0, 0, 1.1, 0, 4, 3.35, 4, 0, 5, 0, 5, 5, 3.9, 5, 1, 1.65, 1, 5, 0, 5]); }
		else if (ch === "Z") { poly([0, 0, 5, 0, 5, 1, 1.45, 4, 5, 4, 5, 5, 0, 5, 0, 4, 3.55, 1, 0, 1]); }
		else if (ch === "V") { poly([0, 0, 1.1, 0, 2.5, 3.7, 3.9, 0, 5, 0, 3.05, 5, 1.95, 5]); }
		else if (ch === "K") { poly([0, 0, 1, 0, 1, 2.3, 3.7, 0, 5, 0, 2.55, 2.1, 5, 5, 3.75, 5, 1.75, 2.75, 1, 3.4, 1, 5, 0, 5]); }
		else if (ch === "R") { x.beginPath(); x.moveTo(0.5, 5); x.lineTo(0.5, 0.5); x.lineTo(3.5, 0.5); x.arc(3.5, 1.5, 1, -Math.PI / 2, Math.PI / 2); x.lineTo(0.5, 2.5); x.stroke(); poly([2.3, 3, 3.55, 3, 5, 5, 3.75, 5]); }
		else if (ch === "S") { x.beginPath(); x.moveTo(4.5, 1.65); x.lineTo(4.5, 1.5); x.arc(3.5, 1.5, 1, 0, -Math.PI / 2, true); x.lineTo(1.5, 0.5); x.arc(1.5, 1.5, 1, -Math.PI / 2, Math.PI / 2, true); x.lineTo(3.5, 2.5); x.arc(3.5, 3.5, 1, -Math.PI / 2, Math.PI / 2); x.lineTo(1.5, 4.5); x.arc(1.5, 3.5, 1, Math.PI / 2, Math.PI); x.lineTo(0.5, 3.35); x.stroke(); }
	}

	/* ---------- light and colour ---------- */
	function lin(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
	function enc(l) { l = clamp(l, 0, 1); return 255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * Math.pow(l, 1 / 2.4) - 0.055); }
	/* the gray for a letter of this contrast on white, and the contrast the screen really gives after rounding to a whole gray step */
	function contrastGray(logCS) { var c = Math.pow(10, -logCS), g = clamp(Math.round(enc(1 - c)), 0, 254); return { gray: g, contrast: 1 - lin(g) }; }
	var CS_MAX = 1.95;     // 1.1 %: about one gray step on a normal 8-bit screen

	/* CIE 1976 u'v' <-> linear sRGB (D65). Colour-blindness plates: colours that differ only along the line a missing cone type cannot see
	   (the idea of the Cambridge Colour Test). The three points are where those lines meet. */
	var M = [[3.2406, -1.5372, -0.4986], [-0.9689, 1.8758, 0.0415], [0.0557, -0.2040, 1.0570]], NEUT = { u: 0.1977, v: 0.4689 };
	var AXES = { protan: { u: 0.678, v: 0.501, dir: 1 }, deutan: { u: -1.217, v: 0.782, dir: -1 }, tritan: { u: 0.257, v: 0.0, dir: -1 } };
	function uvY(u, v, Y) { var X = Y * 9 * u / (4 * v), Z = Y * (12 - 3 * u - 20 * v) / (4 * v); return M.map(function (m) { return m[0] * X + m[1] * Y + m[2] * Z; }); }
	function inGamut(c) { return c.every(function (k) { return k >= -1e-4 && k <= 1.0001; }); }
	function rgb(c) { return c.map(function (k) { return Math.round(enc(k)); }); }
	/* the neutral gray moved by `len` (in 0.0001 u'v') along one axis; + = the side with more room on a normal screen */
	function axisColour(axis, len, Y) { var a = AXES[axis], du = a.u - NEUT.u, dv = a.v - NEUT.v, L = Math.hypot(du, dv), k = a.dir * len / 1e4 / L; return uvY(NEUT.u + du * k, NEUT.v + dv * k, Y); }
	var LUM = [0.12, 0.155, 0.19, 0.225, 0.26];      // the dots' light levels, mixed at random so brightness gives nothing away
	function maxLen(axis) { var l = 0; while (l < 1500 && LUM.every(function (Y) { return inGamut(axisColour(axis, l + 10, Y)); })) l += 10; return l; }
	/* levels of a colour check, strong to weak */
	function colourLevels(axis) { var m = maxLen(axis), top = Math.min(m, axis === "tritan" ? 1100 : 900), out = []; for (var i = 0; i < 6; i++) out.push(Math.round(top * Math.pow(0.62, i))); return out; }
	/* cone responses (Smith & Pokorny / Vos-Walraven from XYZ), used by the tests */
	function cones(lrgb) { var X = 0.4124 * lrgb[0] + 0.3576 * lrgb[1] + 0.1805 * lrgb[2], Y = 0.2126 * lrgb[0] + 0.7152 * lrgb[1] + 0.0722 * lrgb[2], Z = 0.0193 * lrgb[0] + 0.1192 * lrgb[1] + 0.9505 * lrgb[2]; return [0.15514 * X + 0.54312 * Y - 0.03286 * Z, -0.15514 * X + 0.45684 * Y + 0.03286 * Z, 0.01608 * Z]; }
	/* dots that fill a disc of radius 1 without touching; fixed for a seed */
	function rng(s) { return function () { s |= 0; s = s + 0x6D2B79F5 | 0; var t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
	function dots(seed) {
		var R = rng(seed), out = [], G = 24, grid = {}, sizes = [0.05, 0.038, 0.028, 0.02];
		sizes.forEach(function (r0, si) { for (var t = 0; t < [900, 1600, 2600, 3800][si]; t++) {
			var a = R() * 2 * Math.PI, d = Math.sqrt(R()) * (1 - r0), x = d * Math.cos(a), y = d * Math.sin(a), gx = Math.floor((x + 1) * G / 2), gy = Math.floor((y + 1) * G / 2), ok = true;
			for (var i = -2; ok && i <= 2; i++) for (var j = -2; ok && j <= 2; j++) { var c = grid[(gx + i) + "," + (gy + j)]; if (c) for (var k = 0; k < c.length; k++) if (Math.hypot(c[k].x - x, c[k].y - y) < c[k].r + r0 + 0.006) { ok = false; break; } }
			if (ok) { var o = { x: x, y: y, r: r0, l: Math.floor(R() * LUM.length) }; out.push(o); (grid[gx + "," + gy] = grid[gx + "," + gy] || []).push(o); } } });
		return out;
	}
	/* is a dot part of the ring with a gap? dir 0 right, 1 down, 2 left, 3 up */
	function inRing(x, y, dir) { var c = [1, 0, -1, 0][dir], s = [0, 1, 0, -1][dir], u = x * c + y * s, w = -x * s + y * c, d = Math.hypot(x, y); return d > 0.36 && d < 0.74 && !(u > 0 && Math.abs(w) < 0.19); }

	/* ---------- near focus, astigmatism, distance ---------- */
	/* closest clear distance (cm) that is usual for an age, no reading glasses (Hofstetter's average: 18.5 - 0.3 x age dioptres) */
	function nearPoint(age) { var D = 18.5 - 0.3 * age; return D <= 1 ? 100 : Math.round(100 / D); }
	/* reading print: 1 M = letters whose x-height is 5 arc minutes at 1 m */
	function xHeightMM(m) { return m * sizeAt(5, 1000); }
	function readLogmar(m, dist) { return Math.log10(m * 1000 / dist); }
	/* blind spot: its middle is about 15.5 deg to the outside; the edge nearest the centre about 13.5 deg (Li et al. 2020) */
	function distFromSpot(mm) { return mm / Math.tan(13.5 * Math.PI / 180); }
	/* a rough picture of blur: Gaussian sigma in arc minutes for a smallest readable detail of 10^logMAR arc minutes */
	function blurSigma(l) { var m = Math.pow(10, l); return m <= 1 ? 0 : 0.5 * Math.sqrt(m * m - 1); }

	var E = { ARC: ARC, CARD: CARD, LET: LET, LUM: LUM, AXES: AXES, NEUT: NEUT, CS_MAX: CS_MAX, clamp: clamp, sizeAt: sizeAt, letterMM: letterMM, logmarOf: logmarOf, dpmm: dpmm, floorLevel: floorLevel, ceilLevel: ceilLevel, distFor: distFor,
		snellen: snellen, metric: metric, decimal: decimal, grade: grade, Stair: Stair, compare: compare, glyph: glyph, lin: lin, enc: enc, contrastGray: contrastGray, uvY: uvY, inGamut: inGamut, rgb: rgb, axisColour: axisColour, maxLen: maxLen, colourLevels: colourLevels,
		cones: cones, rng: rng, dots: dots, inRing: inRing, nearPoint: nearPoint, xHeightMM: xHeightMM, readLogmar: readLogmar, distFromSpot: distFromSpot, blurSigma: blurSigma };
	if (typeof module !== "undefined" && module.exports) module.exports = E; root.MESEye = E;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Eye Test (mes.fm/eye-test). Measuring = MESEye (lib.js). One box (#ey-view): stage = what you look at, panel = what you press. */
(function () {
	"use strict";
	var E = window.MESEye, root = document.getElementById("ey"); if (!E || !root) return;
	var $ = function (id) { return document.getElementById(id); }, view = $("ey-view"), stage = $("ey-stage"), panel = $("ey-panel"), KEY = "mes-eye-test:v1";
	var SMALL = Math.min(screen.width, screen.height) < 600, touch = window.matchMedia && matchMedia("(pointer: coarse)").matches;
	var S = { cals: {}, far: 1000, near: 400, wear: "none", chart: "E", age: "", res: {}, hist: [] };
	try { var o0 = JSON.parse(localStorage.getItem(KEY)); if (o0) Object.keys(S).forEach(function (k) { if (o0[k] != null && typeof o0[k] === typeof S[k]) S[k] = o0[k]; }); } catch (e) { /* first visit */ }
	S.far = E.clamp(+S.far || 1000, 300, 8000); S.near = E.clamp(+S.near || 400, 200, 800);
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private window */ } }
	function toast(t) { var b = $("ey-toast"), h = view.classList.contains("mes-pfill") ? view : root; if (b.parentNode !== h) h.appendChild(b); b.textContent = t; b.classList.add("tu-toast--show"); clearTimeout(toast.t); toast.t = setTimeout(function () { b.classList.remove("tu-toast--show"); }, 2400); }
	function dist(mm) { var i = mm / 25.4; return (mm >= 1000 ? +(mm / 1000).toFixed(2) + " m" : Math.round(mm / 10) + " cm") + " (" + (i >= 60 ? +(i / 12).toFixed(1) + " ft" : Math.round(i) + " in") + ")"; }

	/* ---------- real size of the screen ---------- */
	function dpr() { return window.devicePixelRatio || 1; }
	function sk() { var a = [screen.width, screen.height].sort(function (p, q) { return p - q; }); return a.join("x"); }
	function cal() { return S.cals[sk()]; }
	function dpm() { return cal() || (SMALL ? 6.1 * dpr() : 4.1 * dpr()); }
	function px(mm) { return mm * dpm() / dpr(); }      // mm -> CSS px

	/* ---------- the canvas on the stage ---------- */
	var cv = null, paint = null, W = 0, H = 0;
	function canvas(draw) { stage.innerHTML = ""; cv = document.createElement("canvas"); stage.appendChild(cv); paint = draw; redraw(); return cv; }
	function redraw() {
		if (!paint || !cv || !cv.isConnected) return; var d = dpr(); W = stage.clientWidth; H = stage.clientHeight; if (!W || !H) return;
		cv.width = Math.round(W * d); cv.height = Math.round(H * d); cv.style.width = W + "px"; cv.style.height = H + "px"; var x = cv.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, cv.width, cv.height); paint(x, d);
	}
	window.addEventListener("resize", function () { redraw(); if (fit) fit(); }); if (window.ResizeObserver) new ResizeObserver(function () { redraw(); }).observe(stage);
	var fit = null, keys = null, cleanup = null, queue = null, bars = null;
	function room() { return Math.min(stage.clientWidth, stage.clientHeight) || 300; }

	/* one screen: {title, eye, cls, stage: html, panel: html, prog, keys: fn(e)} */
	function show(o) {
		if (cleanup) { cleanup(); cleanup = null; } fit = null; paint = null; keys = o.keys || null;
		view.className = view.className.replace(/\bis-\S+/g, "").trim() + (o.cls ? " " + o.cls : "");
		$("ey-title").textContent = o.title; var b = $("ey-eye"); b.hidden = !o.eye; if (o.eye) { b.className = "ey-eye is-" + o.eye; b.textContent = EYE[o.eye]; }
		$("ey-home").hidden = !!o.home; $("ey-prog").hidden = o.prog == null; if (o.prog != null) prog(o.prog);
		stage.innerHTML = o.stage || ""; panel.innerHTML = o.panel || ""; panel.hidden = !o.panel; stage.scrollTop = 0;
	}
	function prog(p) { $("ey-prog").firstChild.style.width = Math.round(p * 100) + "%"; }
	var EYE = { R: "Right eye", L: "Left eye", B: "Both eyes" }, OTHER = { R: "LEFT", L: "RIGHT" };
	function on(sel, f) { [].forEach.call(view.querySelectorAll(sel), function (b) { b.addEventListener("click", function () { f(b); }); }); }
	function up() { var r = view.getBoundingClientRect(); if (!view.classList.contains("mes-pfill") && (r.top < 0 || r.top > innerHeight * 0.4)) view.scrollIntoView({ block: "start" }); }
	document.addEventListener("keydown", function (e) { if (!keys || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName)) return; var r = view.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return; if (keys(e)) e.preventDefault(); });

	/* ---------- drawings ---------- */
	/* a face seen like in a mirror: your left eye is on the left side. cover = "L" / "R" */
	function face(cover) {
		function eye(x, c, id) { return "<ellipse cx='" + x + "' cy='92' rx='19' ry='12' fill='#fff' stroke='#5b4230' stroke-width='2.5'/><circle cx='" + x + "' cy='92' r='8' fill='" + c + "'/><circle cx='" + x + "' cy='92' r='3.5' fill='#111'/><path d='M" + (x - 21) + " 70 Q" + x + " 58 " + (x + 21) + " 70' fill='none' stroke='#5b4230' stroke-width='5' stroke-linecap='round'/>"; }
		var hx = cover === "L" ? 66 : 134, s = cover === "L" ? 1 : -1;
		var hand = cover ? "<g transform='translate(" + hx + " 96) scale(" + s + " 1)'><path d='M-52 78 L-22 26 Q-30 4 -24 -18 Q-20 -30 -13 -20 L-10 -26 Q-4 -38 2 -27 L6 -28 Q13 -36 17 -24 L20 -20 Q28 -24 28 -12 L26 16 Q24 36 4 44 L-20 92 Z' fill='#e2b48c' stroke='#5b4230' stroke-width='2.5' stroke-linejoin='round'/><path d='M-10 -18 L-9 4 M4 -20 L4 4 M17 -15 L15 6' stroke='#5b4230' stroke-width='1.8' fill='none'/></g>" : "";
		return "<svg viewBox='0 0 200 220' role='img' aria-label='" + (cover ? "A face with the " + OTHER[cover === "L" ? "R" : "L"].toLowerCase() + " eye covered by a hand" : "A face with both eyes open") + "'><ellipse cx='100' cy='104' rx='74' ry='88' class='f-skin'/><path d='M26 92 Q24 8 100 10 Q176 8 174 92 Q160 40 100 42 Q40 40 26 92Z' fill='#6b4a35'/>" + eye(66, "#b4480a") + eye(134, "#1d63c4") + "<path d='M100 98 Q92 124 102 126' fill='none' stroke='#5b4230' stroke-width='2.5'/><path d='M78 152 Q100 168 122 152' fill='none' stroke='#5b4230' stroke-width='3' stroke-linecap='round'/>" + hand + "<text x='4' y='215' font-size='13' font-weight='700' fill='currentColor'>your left</text><text x='196' y='215' font-size='13' font-weight='700' text-anchor='end' fill='currentColor'>your right</text></svg>";
	}
	function ic(b) { return "<svg viewBox='0 0 56 56' aria-hidden='true'>" + b + "</svg>"; }
	var EP = "M0 0H5V1H1V2H5V3H1V4H5V5H0Z";
	var ICON = {
		size: ic("<rect x='6' y='14' width='44' height='28' rx='4' fill='#0c6b78'/><rect x='6' y='20' width='44' height='6' fill='#073f47'/><rect x='11' y='32' width='14' height='4' fill='#fff'/>"),
		far: ic("<g fill='#1e2733'><path transform='translate(17 6) scale(4.4)' d='" + EP + "'/><path transform='translate(12 34) scale(1.8)' d='" + EP + "'/><path transform='translate(35 43) rotate(180) scale(1.8)' d='" + EP + "'/><path transform='translate(20 47) scale(0.9)' d='" + EP + "'/><path transform='translate(31 51.5) rotate(180) scale(0.9)' d='" + EP + "'/></g>"),
		near: ic("<path d='M6 14 Q17 9 28 15 Q39 9 50 14 V44 Q39 39 28 45 Q17 39 6 44Z' fill='#fff' stroke='#1e2733' stroke-width='2'/><path d='M28 15V45M11 21Q18 18 24 21M11 27Q18 24 24 27M11 33Q18 30 24 33M32 21Q38 18 45 21M32 27Q38 24 45 27M32 33Q38 30 45 33' stroke='#1e2733' stroke-width='1.8' fill='none'/>"),
		read: ic("<text x='5' y='24' font-size='22' font-weight='700' fill='#1e2733' font-family='Georgia,serif'>Aa</text><text x='31' y='25' font-size='13' fill='#1e2733' font-family='Georgia,serif'>Aa</text><text x='5' y='41' font-size='9' fill='#1e2733' font-family='Georgia,serif'>read this line</text><text x='5' y='50' font-size='5.5' fill='#1e2733' font-family='Georgia,serif'>and then this small one</text>"),
		astig: ic("<g stroke='#1e2733' stroke-width='2.2'>" + [0, 30, 60, 90, 120, 150].map(function (a) { return "<path d='M28 6V20M28 36V50' transform='rotate(" + a + " 28 28)'/>"; }).join("") + "</g>"),
		contrast: ic("<g transform='translate(5 21) scale(2.6)' fill='#1e2733'><path d='" + EP + "'/></g><g transform='translate(22 21) scale(2.6)' fill='#8a93a0'><path d='" + EP + "'/></g><g transform='translate(39 21) scale(2.6)' fill='#d7dce3'><path d='" + EP + "'/></g>"),
		colour: ic(E.dots(3).filter(function (d) { return d.r > 0.03; }).map(function (d) { return "<circle cx='" + (28 + d.x * 25).toFixed(1) + "' cy='" + (28 + d.y * 25).toFixed(1) + "' r='" + (d.r * 25).toFixed(1) + "' fill='" + (E.inRing(d.x, d.y, 0) ? ["#d9663f", "#c4552f", "#e88a5a"] : ["#7d9a4c", "#94ad5e", "#6b8a42"])[d.l % 3] + "'/>"; }).join("")),
		lead: ic("<path d='M28 8 L50 46 H6Z' fill='none' stroke='#1e2733' stroke-width='5' stroke-linejoin='round'/><circle cx='28' cy='34' r='6' fill='#c62828'/>"),
		grid: ic("<path d='" + [8, 16, 24, 32, 40, 48].map(function (v) { return "M" + v + " 8V48M8 " + v + "H48"; }).join("") + "' stroke='#1e2733' stroke-width='1.6'/><circle cx='28' cy='28' r='3.6' fill='#c62828'/>"),
		spot: ic("<path d='M8 28H20M14 22V34' stroke='#1e2733' stroke-width='3'/><circle cx='41' cy='28' r='8' fill='none' stroke='#c62828' stroke-width='2.5' stroke-dasharray='4 3'/>")
	};

	/* ---------- list of tests ---------- */
	var T = {
		far: { n: "Sharp far away", d: "The 20/20 test, one eye at a time", run: function (b) { sharp("far", b); } },
		near: { n: "Sharp up close", d: "The same at reading distance", run: function (b) { sharp("near", b); } },
		read: { n: "Reading and close focus", d: "The smallest text you can read, and how near", run: read },
		astig: { n: "Astigmatism lines", d: "Are some lines darker than others?", run: astig },
		contrast: { n: "Faint gray", d: "How pale can it get before it is gone?", run: contrast },
		colour: { n: "Colour vision", d: "Find the gap in the ring of dots", run: colour },
		lead: { n: "Which eye leads?", d: "Clearer eye, and the eye you aim with", run: lead },
		grid: { n: "Grid (centre of sight)", d: "Look for wavy or missing lines", run: grid },
		spot: { n: "Find your blind spot", d: "Make a dot vanish. Also checks your distance", run: spot }
	}, FULL = ["far", "near", "astig", "contrast", "colour", "lead", "grid", "read"];
	function home() {
		queue = null; var c = cal(), dn = Object.keys(S.res).length;
		show({ title: "Eye tests", home: true, stage: "<div class='ey-start'><button type='button' class='tu-btn tu-btn--primary ey-big' data-go='full'>▶ Do the whole check</button><span class='ey-mut'>8 short tests, about 10 minutes. Or pick one:</span></div><div class='ey-tiles'>" +
			"<button type='button' class='ey-tile' data-go='size'>" + ICON.size + "<b>Screen size and distance</b><span>Hold a bank card on the screen, so letters get their real size</span><em>" + (c ? "✓ Done for this screen" : "<span style='color:var(--ey-no);font-weight:700'>Do this first</span>") + "</em></button>" +
			Object.keys(T).map(function (k) { return "<button type='button' class='ey-tile' data-go='" + k + "'>" + ICON[k] + "<b>" + T[k].n + "</b><span>" + T[k].d + "</span>" + (S.res[k] ? "<em>" + short(k, S.res[k]) + "</em>" : "") + "</button>"; }).join("") + "</div>",
			panel: "<div class='ey-set'><div><span class='ey-lab'>During the test I wear</span><div class='ey-seg' data-k='wear'>" + [["none", "Nothing"], ["glasses", "Glasses"], ["contacts", "Contact lenses"]].map(seg("wear")).join("") + "</div></div><div><span class='ey-lab'>Signs to look at</span><div class='ey-seg' data-k='chart'>" + [["E", "E: which way?"], ["C", "Ring with a gap"], ["L", "Letters"]].map(seg("chart")).join("") + "</div></div></div>" });
		on("[data-go]", function (b) { var k = b.dataset.go; big(); if (k === "size") size(home); else if (k === "full") { queue = FULL.slice(); step(); } else need(function () { T[k].run(end); }); });
		on(".ey-seg button", function (b) { S[b.parentNode.dataset.k] = b.dataset.v; save(); [].forEach.call(b.parentNode.children, function (q) { q.setAttribute("aria-pressed", q === b); }); });
	}
	function seg(k) { return function (o) { return "<button type='button' data-v='" + o[0] + "' aria-pressed='" + (S[k] === o[0]) + "'>" + o[1] + "</button>"; }; }
	/* phones: a test uses the whole window */
	var mp = null;
	function big() { if ((innerWidth < 700 || innerHeight < 500) && !view.classList.contains("mes-pfill")) { var f = view.querySelector(".mes-pbtns .mes-pbtn"); if (f) f.click(); } up(); }
	function need(f) { if (cal()) f(); else size(f); }
	function step() { need(function () { if (!queue) return home(); var k = queue.shift(); if (!k) { queue = null; return finish(); } T[k].run(step); }); }
	function end() { home(); report(); up(); }
	function finish() { report(); show({ title: "All done", stage: "<div class='ey-intro'>" + face("") + "<div><h3>That was the whole check</h3>" + findings() + "</div></div>", panel: "<div class='ey-row'><button type='button' class='tu-btn tu-btn--primary' id='ey-see'>See all my results</button><button type='button' class='tu-btn' id='ey-again'>All tests</button></div>" }); on("#ey-again", home); on("#ey-see", function () { var c = view.classList.contains("mes-pfill") && view.querySelector(".mes-pbtns .mes-pbtn"); if (c) c.click(); home(); $("ey-rep").scrollIntoView({ block: "start" }); }); }
	function put(k, r) { r.t = Date.now(); r.wear = S.wear; S.res[k] = r; S.hist.unshift({ k: k, t: r.t, w: S.wear, s: short(k, r) }); S.hist = S.hist.slice(0, 60); save(); report(); }
	function after(done, extra) { return "<div class='ey-row'><button type='button' class='tu-btn tu-btn--primary ey-next'>" + (queue && queue.length ? "Next test: " + T[queue[0]].n + " →" : queue ? "Finish →" : "Done") + "</button>" + (extra || "") + "</div>"; }

	/* ---------- 0. screen size and distance ---------- */
	function size(done) {
		var up1 = false, w = 0;
		show({ title: "How big is your screen?", cls: "is-size", stage: "<div class='ey-info'><p id='ey-sz1'></p><div id='ey-cardbox' style='position:relative;margin:0.6em 0;min-height:60px;touch-action:none'></div></div>",
			panel: "<div class='ey-row'><button type='button' class='tu-btn' id='ey-m' aria-label='Smaller'>−</button><input type='range' id='ey-cw' min='120' max='1000' step='0.5' style='flex:1 1 10em;width:auto' aria-label='Card width on screen'><button type='button' class='tu-btn' id='ey-p' aria-label='Bigger'>+</button><button type='button' class='tu-btn tu-btn--primary' id='ey-ok'>It fits: go on</button></div><details><summary style='cursor:pointer;min-height:36px'>No card? Use the size of your screen instead</summary><div class='ey-row'><label for='ey-diag'>Screen from corner to corner</label><input id='ey-diag' class='tu-input' type='text' inputmode='decimal' style='width:6em' placeholder='15.6'><span>inches</span><button type='button' class='tu-btn' id='ey-dset'>Use this</button></div></details><p class='ey-mut'>If you change the zoom of the browser later, or move to another screen, do this again.</p>" });
		var box = $("ey-cardbox"), r = $("ey-cw");
		function mm() { return up1 ? E.CARD.h : E.CARD.w; }
		function lay() { var a = stage.clientWidth - 4; up1 = a < px(E.CARD.w) + 10 || a < 330; r.max = Math.max(150, Math.floor(a)); w = E.clamp(w || px(mm()), 100, a); draw(); }
		function draw() {
			var h = up1 ? w * E.CARD.w / E.CARD.h : w * E.CARD.h / E.CARD.w; r.value = w;
			$("ey-sz1").innerHTML = "Hold a <b>bank card</b> (or any card of that size) flat on the screen" + (up1 ? ", <b>standing up</b>," : "") + " with its left edge on the left line. Then <b>drag the blue edge</b> until the drawing is exactly as wide as the card.";
			box.style.height = h + 14 + "px";
			box.innerHTML = "<svg width='" + (w + 14) + "' height='" + (h + 4) + "' style='display:block;overflow:visible' role='img' aria-label='Drawing of a bank card'><rect x='1' y='1' width='" + (w - 1) + "' height='" + h + "' rx='" + w * (up1 ? 0.059 : 0.037) + "' fill='#0c6b78'/>" + (up1 ? "<rect x='" + w * 0.14 + "' y='1' width='" + w * 0.17 + "' height='" + h + "' fill='#073f47'/>" : "<rect x='1' y='" + h * 0.13 + "' width='" + (w - 1) + "' height='" + h * 0.18 + "' fill='#073f47'/>") + "<text x='" + w * 0.5 + "' y='" + h * 0.62 + "' text-anchor='middle' font-size='" + Math.max(13, w * 0.055) + "' font-weight='700' fill='#fff'>" + (up1 ? "card, standing" : "your card goes here") + "</text><path d='M1 0V" + (h + 4) + "' stroke='#c62828' stroke-width='2'/><path d='M" + w + " 0V" + (h + 4) + "' stroke='#1d63c4' stroke-width='4'/><circle cx='" + w + "' cy='" + h / 2 + "' r='13' fill='#1d63c4' stroke='#fff' stroke-width='3'/></svg>";
		}
		lay(); fit = lay; var dr = false;
		box.onpointerdown = function (e) { var x = e.clientX - box.getBoundingClientRect().left; if (Math.abs(x - w) > 60) return; dr = x - w; try { box.setPointerCapture(e.pointerId); } catch (z) { /* ignore */ } e.preventDefault(); };
		box.onpointermove = function (e) { if (dr === false) return; w = E.clamp(e.clientX - box.getBoundingClientRect().left - dr, 100, stage.clientWidth - 4); draw(); }; box.onpointerup = box.onpointercancel = function () { dr = false; };
		r.oninput = function () { w = +r.value; draw(); }; function nud(d) { w = E.clamp(w + d, 100, stage.clientWidth - 4); draw(); } $("ey-m").onclick = function () { nud(-0.5); }; $("ey-p").onclick = function () { nud(0.5); };
		$("ey-ok").onclick = function () { var first = !cal(); S.cals[sk()] = w * dpr() / mm(); if (first && S.far === 1000) S.far = E.clamp(Math.ceil(E.distFor(0, dpm(), 1.5) / 100) * 100, 1000, 2000); save(); distances(done); };
		$("ey-dset").onclick = function () { var d = parseFloat($("ey-diag").value.replace(",", ".")); if (!(d >= 3 && d <= 120)) { toast("Type the size in inches, for example 15.6"); return; } w = Math.hypot(screen.width, screen.height) / (d * 25.4) * mm(); draw(); toast("Set. Check it with a card if you can."); };
	}
	function distances(done) {
		show({ title: "How far away do you sit?", stage: "<div class='ey-info'><p>From your eyes to the screen. A tape measure is best. Your stretched arm is about 60 cm (24 in), a sheet of paper is 28 to 30 cm (11 to 12 in) long.</p><div class='ey-set' style='border:0'><div><label class='ey-lab' for='ey-df'>Far tests: <span id='ey-dfv'></span></label><input type='range' id='ey-df' min='0' max='100'><div id='ey-dfn'></div></div><div><label class='ey-lab' for='ey-dn'>Close tests: <span id='ey-dnv'></span></label><input type='range' id='ey-dn' min='20' max='80'><div id='ey-dnn'></div></div></div></div>",
			panel: "<div class='ey-row'><button type='button' class='tu-btn tu-btn--primary' id='ey-dok'>Save</button><button type='button' class='tu-btn' id='ey-best'></button></div>" });
		var STEPS = []; for (var d = 300; d < 1000; d += 50) STEPS.push(d); for (; d < 3000; d += 100) STEPS.push(d); for (; d <= 8000; d += 250) STEPS.push(d);
		var a = $("ey-df"), b = $("ey-dn"), need20 = E.distFor(0, dpm(), 1.5), best = STEPS.filter(function (s) { return s >= need20; })[0] || 8000; a.max = STEPS.length - 1;
		function pos() { a.value = STEPS.reduce(function (p, s, i) { return Math.abs(s - S.far) < Math.abs(STEPS[p] - S.far) ? i : p; }, 0); b.value = S.near / 10; }
		function note(f) { return "<p class='ey-mut'>" + (f <= 0 ? "✓ This screen can show a 20/20 line at this distance" + (f < 0 ? " and smaller ones, down to " + E.snellen(f) : "") + "." : "The smallest honest line here is <b>" + E.snellen(f) + "</b>. Sit further back to test smaller ones.") + "</p>"; }
		function say() { $("ey-dfv").textContent = dist(S.far); $("ey-dnv").textContent = dist(S.near); $("ey-dfn").innerHTML = note(E.floorLevel(dpm(), S.far, 1.5)); var fn = E.floorLevel(dpm(), S.near, 1.5); $("ey-dnn").innerHTML = fn > 0.25 ? "<p class='ey-mut'>The dots of this screen are too big for the smallest close letters (it ends at " + E.snellen(fn) + "). Do the close tests on a phone if you can.</p>" : note(fn); $("ey-best").textContent = "Best for 20/20 here: " + dist(best); $("ey-best").hidden = Math.abs(best - S.far) < 10; }
		a.oninput = function () { S.far = STEPS[+a.value]; say(); }; b.oninput = function () { S.near = +b.value * 10; say(); }; $("ey-best").onclick = function () { S.far = best; pos(); say(); }; $("ey-dok").onclick = function () { save(); done(); }; pos(); say();
	}

	/* ---------- before each eye ---------- */
	function intro(o, go) {
		show({ title: o.title, eye: o.eye, prog: o.prog, stage: "<div class='ey-intro'>" + (o.pic || face(o.eye === "R" ? "L" : o.eye === "L" ? "R" : "")) + "<div><h3>" + (o.head || (o.eye === "B" ? "Keep both eyes open" : "Cover your " + OTHER[o.eye] + " eye")) + "</h3><ol>" + o.list.map(function (l) { return "<li>" + l + "</li>"; }).join("") + "</ol></div></div>", panel: "<div class='ey-row'><button type='button' class='tu-btn tu-btn--primary ey-big' id='ey-go'>I'm ready</button>" + (o.skip ? "<button type='button' class='tu-btn' id='ey-skip'>" + o.skip + "</button>" : "") + "</div>", keys: function (e) { if (e.key === "Enter" && document.activeElement !== $("ey-go")) { go(); return true; } } });
		$("ey-go").onclick = go; if (o.onskip && $("ey-skip")) $("ey-skip").onclick = o.onskip; up();
	}
	var COVER = "Use the palm of your hand. Don't press, and keep the covered eye open.";

	/* ---------- answers: E / ring = 4 directions, letters = 10 keys; also arrow keys, letter keys and swipes ---------- */
	var DIRS = ["right", "down", "left", "up"], ARW = ["→", "↓", "←", "↑"];
	function pad(kind) { return kind === "L" ? "<div class='ey-keys'>" + E.LET.map(function (l, i) { return "<button type='button' data-a='" + i + "'>" + l + "</button>"; }).join("") + "<button type='button' data-a='-1'>Can't see it</button></div>" : "<div class='ey-pad'>" + ARW.map(function (a, i) { return "<button type='button' data-a='" + i + "' aria-label='" + DIRS[i] + "'>" + a + "</button>"; }).join("") + "<button type='button' data-a='-1'>can't see it</button></div>"; }
	function ask(kind, give) {
		on("[data-a]", function (b) { give(+b.dataset.a); });
		keys = function (e) { var i = { ArrowRight: 0, ArrowDown: 1, ArrowLeft: 2, ArrowUp: 3 }[e.key]; if (kind !== "L" && i != null) { give(i); return true; } if (kind === "L" && E.LET.indexOf(e.key.toUpperCase()) >= 0) { give(E.LET.indexOf(e.key.toUpperCase())); return true; } if (e.key === "0" || e.key === "?") { give(-1); return true; } };
		if (kind !== "L") { var p = null; stage.onpointerdown = function (e) { p = [e.clientX, e.clientY]; }; stage.onpointerup = function (e) { if (!p) return; var dx = e.clientX - p[0], dy = e.clientY - p[1]; p = null; if (Math.hypot(dx, dy) < 34) return; give(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : dy > 0 ? 1 : 3); }; cleanup = function () { stage.onpointerdown = stage.onpointerup = null; }; }
	}
	function sign(x, kind, what, cx, cy, s, col) { x.save(); x.translate(Math.round(cx - s / 2), Math.round(cy - s / 2)); x.fillStyle = x.strokeStyle = col || "#000"; if (kind !== "L") { x.translate(s / 2, s / 2); x.rotate(what * Math.PI / 2); x.translate(-s / 2, -s / 2); } x.scale(s / 5, s / 5); E.glyph(x, kind === "L" ? E.LET[what] : kind); x.restore(); }

	/* ---------- 1 + 2. sharpness ---------- */
	function sharp(id, done) {
		var D = S[id], res = {}, eyes = ["R", "L"], kind = S.chart, name = T[id].n;
		function floor() { return E.floorLevel(dpm(), D, 1.5); }
		(function nextEye() {
			var eye = eyes.shift(); if (!eye) { put(id, { R: res.R, L: res.L, d: D, kind: kind }); return result(); }
			var f = floor(), list = [COVER, "Put your eyes <b>" + dist(D) + "</b> from the screen" + (id === "far" ? "." : ": hold it like a book."), kind === "L" ? "Press the letter you see (or type it)." : kind === "C" ? "Press the arrow that points to the gap." : "Press the arrow that points where the legs of the <b>E</b> point.", "The signs get smaller. If you are not sure, <b>guess</b>. That is part of the test."];
			if (id === "far") list.push(SMALL || touch ? "Stand the screen up. Someone else can press what you say." : "Use the arrow keys. A second person or a wireless keyboard helps if you sit far back.");
			if (f > 0) list.push("On this screen the smallest line at this distance is " + E.snellen(f) + ".");
			intro({ title: name, eye: eye, list: list, prog: res.R ? 0.5 : 0, skip: "Change the distance", onskip: function () { distances(function () { sharp(id, done); }); } }, function () { trial(eye); });
			function trial(eye) {
				show({ title: name, eye: eye, cls: "is-test" + (kind === "L" ? "" : " is-swipe"), prog: 0, panel: pad(kind) + "<p class='ey-hint'>" + (kind === "L" ? "Which letter is in the middle?" : kind === "C" ? "Where is the gap?" : "Which way do the legs of the E point?") + "</p>" });
				var mmRoom = room() / px(1) * 0.52, st = E.Stair({ top: Math.min(1.3, Math.max(floor(), E.ceilLevel(mmRoom, D))), floor: Math.min(1.2, Math.max(-0.3, floor())), choices: kind === "L" ? 10 : 4 }), cur = st.next(), gap = 0;
				canvas(function (x, d) { if (gap) return; var s = E.letterMM(cur.level, D) * dpm(), cx = cv.width / 2, cy = cv.height / 2, b = s / 5, r = s / 2 + s / 2, L = s; sign(x, kind, cur.what, cx, cy, s); x.fillStyle = "#000"; if (r + b < Math.min(cx, cy)) { x.fillRect(cx - L / 2, cy - r - b, L, b); x.fillRect(cx - L / 2, cy + r, L, b); x.fillRect(cx - r - b, cy - L / 2, b, L); x.fillRect(cx + r, cy - L / 2, b, L); } });
				ask(kind, function (a) { if (gap) return; st.answer(a); prog(st.progress()); gap = 1; redraw(); setTimeout(function () { gap = 0; if (st.done) { res[eye] = st.result; nextEye(); } else { cur = st.next(); redraw(); } }, 160); });
				dbg = { st: st, give: function (a) { st.answer(a == null ? cur.what : a); if (st.done) { res[eye] = st.result; nextEye(); } else { cur = st.next(); redraw(); } }, cur: function () { return cur; } };
			}
		})();
		function result() { var r = S.res[id]; show({ title: name, stage: "<div class='ey-info'>" + two(r) + sayDiff(r) + "</div>", panel: after(done, "<button type='button' class='tu-btn' id='ey-re'>Do it again</button>") }); on(".ey-next", done); on("#ey-re", function () { sharp(id, done); }); up(); }
	}
	var dbg = null;
	function vtxt(r) { return (r.limit === "floor" ? "" : r.limit === "top" ? "worse than " : "") + E.snellen(r.limit === "top" ? r.top : r.value); }
	/* a street scene drawn 4 degrees wide, blurred with CSS */
	function scene(l) {
		var a = 300 / 240, rows = [1, 0.7, 0.4, 0.2, 0].map(function (v, i) { var h = 5 * Math.pow(10, v) * a, y = [16, 80, 118, 143, 163][i]; return [0, 1, 2, 3, 4].slice(0, i ? 5 : 2).map(function (k, j, z) { return "<path transform='translate(" + (150 + (j - (z.length - 1) / 2) * h * 1.7) + " " + (y + h / 2) + ") rotate(" + ((k * 3 + i) % 4) * 90 + ") translate(" + -h / 2 + " " + -h / 2 + ") scale(" + h / 5 + ")' d='" + EP + "' fill='#111'/>"; }).join(""); }).join("");
		return "<div class='ey-sim'><svg viewBox='0 0 300 180' style='filter:blur(var(--b))' data-s='" + E.blurSigma(l) * a / 300 + "'><rect width='300' height='180' fill='#fff'/>" + rows + "</svg></div>";
	}
	function blurAll() { [].forEach.call(root.querySelectorAll("svg[data-s]"), function (s) { s.style.setProperty("--b", (+s.dataset.s * s.clientWidth).toFixed(2) + "px"); }); }
	window.addEventListener("resize", blurAll);
	function two(r) {
		var c = E.compare(r.R.value, r.L.value, 0.1); setTimeout(blurAll, 0);
		return "<div class='ey-two'>" + ["L", "R"].map(function (e) { var v = r[e]; return "<div class='is-" + e + (c.better === e ? " is-best" : "") + "'><h4>" + EYE[e] + (c.better === e ? " ✓" : "") + "</h4><span class='ey-val'>" + vtxt(v) + "</span><small>" + (v.limit === "floor" ? "or sharper: this is the smallest line your screen can show here" : E.grade(v.value) + " · " + E.metric(v.value) + " · decimal " + E.decimal(v.value)) + "</small>" + scene(v.limit === "floor" ? 0 : Math.max(0, v.value)) + "</div>"; }).join("") + "</div><p class='ey-mut'>The small charts give a rough idea of how blurred things look with each eye.</p>";
	}
	function sayDiff(r) { var c = E.compare(r.R.value, r.L.value, 0.1), n = Math.max(1, Math.round(c.diff * 10)); return "<p class='ey-sayit'>" + (!c.better ? "Both eyes are about equally sharp" + (r.R.limit === "floor" && r.L.limit === "floor" ? ", as far as this screen can show." : ".") : "Your " + EYE[c.better].toLowerCase() + " is sharper, by about " + n + (n === 1 ? " line. That is a small difference: a second try may show none." : " lines.")) + "</p>"; }

	/* ---------- 3. reading and close focus ---------- */
	var TEXT = [[4, "The kettle is warm."], [3.2, "A brown dog sleeps by the door."], [2.5, "We walked home before the rain came."], [2, "Please bring two apples and some bread."], [1.6, "The old boat was painted blue last spring."], [1.25, "My sister plays the piano on Sunday evenings."], [1, "Our train leaves at half past nine from platform four."], [0.8, "He put the letter in the drawer and forgot about it for a year."], [0.63, "The garden behind the school is full of bees when the clover flowers."], [0.5, "She counted the stars until the clouds came in from the sea and covered them all."], [0.4, "If you can read this line without trouble at this distance, your reading sight is very good."]];
	function read(done) {
		intro({ title: T.read.n, eye: "B", head: "Read with both eyes", list: ["Hold the screen <b>" + dist(S.near) + "</b> from your eyes.", "Wear what you normally wear for reading.", "Tap the <b>smallest</b> line you can read without effort."] }, function () {
			var ch = document.createElement("canvas").getContext("2d"); ch.font = "200px Georgia,'Times New Roman',serif"; var m = ch.measureText("x"), xr = (m.actualBoundingBoxAscent || 96) / 200, pick = null;
			show({ title: T.read.n, eye: "B", cls: "is-test is-read", panel: "<p>Tap the smallest line you can read easily.</p><div class='ey-row'><button type='button' class='tu-btn tu-btn--primary' id='ey-ok' disabled>That's my line</button><button type='button' class='tu-btn' id='ey-none'>I can't read any</button></div>",
				stage: TEXT.map(function (t, i) { return "<button type='button' class='ey-line' data-i='" + i + "' aria-pressed='false' style='font-size:" + (px(E.xHeightMM(t[0])) / xr).toFixed(2) + "px'>" + t[1] + "</button>"; }).join("") });
			on(".ey-line", function (b) { pick = +b.dataset.i; [].forEach.call(stage.children, function (q) { q.setAttribute("aria-pressed", q === b); }); $("ey-ok").disabled = false; });
			$("ey-ok").onclick = function () { close(TEXT[pick][0]); }; $("ey-none").onclick = function () { close(0); };
		});
		function close(M) {
			var v = 250;
			show({ title: "How near can you focus?", eye: "B", stage: "<div class='ey-info'><p>Look at this small word and move the screen slowly towards your face. Stop as soon as it gets <b>blurry</b> and stays blurry.</p><p style='text-align:center;background:var(--ey-paper);border-radius:0.5em;padding:0.8em'><span style='color:var(--ey-pink);font-family:Georgia,serif;font-size:" + px(E.xHeightMM(1)) / 0.48 + "px'>window</span></p><p>How far is it from your eyes now? (A finger is about 7 to 8 cm long, a hand 18 cm.)</p></div>",
				panel: "<label class='ey-lab' for='ey-np'>Nearest sharp distance: <b id='ey-npv'></b></label><input type='range' id='ey-np' min='5' max='100' value='25'><div class='ey-row'><label for='ey-age'>Your age (if you like)</label><input id='ey-age' class='tu-input' style='width:5em' type='text' inputmode='numeric' value='" + (S.age || "") + "'></div><div class='ey-row'><button type='button' class='tu-btn tu-btn--primary' id='ey-ok'>Save</button><button type='button' class='tu-btn' id='ey-sk'>Skip this part</button></div>" });
			var r = $("ey-np"); function say() { v = r.value * 10; $("ey-npv").textContent = dist(v); } r.oninput = say; say();
			function go(np) { var a = parseInt($("ey-age").value, 10); S.age = a >= 4 && a <= 115 ? String(a) : ""; put("read", { M: M, d: S.near, np: np, age: +S.age || 0 }); var q = S.res.read; show({ title: T.read.n, stage: "<div class='ey-info'><p class='ey-sayit'>" + readSay(q) + "</p>" + (np ? "<p>" + nearSay(q) + "</p>" : "") + "</div>", panel: after(done) }); on(".ey-next", done); }
			$("ey-ok").onclick = function () { go(v); }; $("ey-sk").onclick = function () { go(0); };
		}
	}
	function readSay(q) { if (!q.M) return "You could not read the largest line at " + dist(q.d) + ". Please have your eyes checked."; var l = E.readLogmar(q.M, q.d); return "You read print of size " + q.M + " M at " + dist(q.d) + " (about " + E.snellen(l) + "). " + (q.M <= 0.63 ? "That is finer than a newspaper." : q.M <= 1 ? "That is enough for a newspaper." : q.M <= 1.6 ? "Books are fine, but small print on packages will be hard." : "Normal print will be hard. Reading glasses may help."); }
	function nearSay(q) { var s = "Your nearest sharp distance is " + dist(q.np) + "."; if (!q.age) return s + " It moves away with age: about 10 cm at 28, 15 cm at 40, 30 cm at 50."; var n = E.nearPoint(q.age) * 10; return s + (n >= 1000 ? " At your age, nearly everyone needs reading glasses for anything closer than arm's length." : " For age " + q.age + " about " + dist(n) + " is usual without reading glasses." + (q.np > n * 1.5 + 30 ? " Yours is further away than that: worth a check." : " That fits.")); }

	/* ---------- 4. astigmatism ---------- */
	function astig(done) {
		var eyes = ["R", "L"], res = {};
		(function nextEye() {
			var eye = eyes.shift(); if (!eye) { put("astig", { R: res.R, L: res.L }); var r = S.res.astig; show({ title: T.astig.n, stage: "<div class='ey-info'><div class='ey-two'>" + ["L", "R"].map(function (e) { return "<div class='is-" + e + "'><h4>" + EYE[e] + "</h4><span class='ey-val'>" + (r[e] == null || r[e] < 0 ? "Even" : clock(r[e])) + "</span><small>" + (r[e] < 0 ? "all lines looked the same" : "these lines looked darker") + "</small>" + fan(r[e]) + "</div>"; }).join("") + "</div><p class='ey-sayit'>" + astSay(r) + "</p></div>", panel: after(done) }); on(".ey-next", done); return up(); }
			intro({ title: T.astig.n, eye: eye, prog: res.R != null ? 0.5 : 0, list: [COVER, "Sit <b>" + dist(S.far) + "</b> away. Look at the middle of the fan.", "Are some lines <b>darker or sharper</b> than the others? Tap the darkest one. If all look the same, press the button."] }, function () {
				var pick = null, geo;
				show({ title: T.astig.n, eye: eye, cls: "is-test", panel: "<p class='ey-hint' id='ey-ah'>Tap the darkest line, or:</p><div class='ey-row' style='justify-content:center'><button type='button' class='tu-btn tu-btn--primary' id='ey-same'>All lines look the same</button><button type='button' class='tu-btn' id='ey-this' hidden>This one is darkest</button></div>" });
				canvas(function (x, d) { var R = Math.min(cv.width, cv.height) * 0.46, cx = cv.width / 2, cy = cv.height / 2; geo = { cx: cx / d, cy: cy / d, R: R / d }; for (var a = 0; a < 180; a += 15) for (var k = -1; k <= 1; k++) { x.save(); x.translate(cx, cy); x.rotate(-a * Math.PI / 180); var w = Math.max(1, E.sizeAt(2.4, S.far) * dpm()), off = k * w * 2.2; x.fillStyle = "#000"; x.fillRect(R * 0.32, off - w / 2, R * 0.6, w); x.fillRect(-R * 0.92, off - w / 2, R * 0.6, w); x.restore(); }
					if (pick != null) { x.save(); x.translate(cx, cy); x.rotate(-pick * Math.PI / 180); x.fillStyle = "#c62828"; [1, -1].forEach(function (s) { x.beginPath(); x.moveTo(s * R * 0.95, 0); x.lineTo(s * R * 1.04, -R * 0.035); x.lineTo(s * R * 1.04, R * 0.035); x.closePath(); x.fill(); }); x.restore(); } });
				cv.style.cursor = "pointer"; cv.onclick = function (e) { var b = cv.getBoundingClientRect(), a = Math.atan2(-(e.clientY - b.top - geo.cy), e.clientX - b.left - geo.cx) * 180 / Math.PI; pick = ((Math.round(a / 15) * 15) % 180 + 180) % 180; $("ey-this").hidden = false; $("ey-this").className = "tu-btn tu-btn--primary"; $("ey-same").className = "tu-btn"; $("ey-ah").textContent = "Marked in red. Tap another line to change it."; redraw(); };
				$("ey-same").onclick = function () { res[eye] = -1; nextEye(); }; $("ey-this").onclick = function () { confirm(eye, pick, nextEye); };
			});
		})();
		/* the chosen lines against the ones across them: a real difference is still there, a guess is not */
		function confirm(eye, a, nextEye) {
			show({ title: "One more look", eye: eye, cls: "is-test", panel: "<p class='ey-hint'>Which group of lines is darker?</p><div class='ey-row' style='justify-content:center'><button type='button' class='tu-btn' data-g='1'>Group 1</button><button type='button' class='tu-btn' data-g='2'>Group 2</button><button type='button' class='tu-btn' data-g='0'>The same</button></div>" });
			var first = Math.random() < 0.5; canvas(function (x) { var s = Math.min(cv.width * 0.36, cv.height * 0.6), w = Math.max(1, E.sizeAt(2.4, S.far) * dpm()); [0, 1].forEach(function (g) { var ang = (g === 0) === first ? a : a + 90, cx = cv.width * (g ? 0.73 : 0.27), cy = cv.height * 0.46; x.save(); x.translate(cx, cy); x.rotate(-ang * Math.PI / 180); x.fillStyle = "#000"; for (var i = -Math.floor(s / 2 / (w * 2.2)); i <= s / 2 / (w * 2.2); i++) { var y = i * w * 2.2, L = Math.sqrt(Math.max(0, s * s / 4 - y * y)); x.fillRect(-L, y - w / 2, 2 * L, w); } x.restore(); x.fillStyle = "#1e2733"; x.font = "700 " + 16 * dpr() + "px system-ui,sans-serif"; x.textAlign = "center"; x.fillText(g ? "2" : "1", cx, Math.min(cv.height - 6, cy + s / 2 + 26 * dpr())); }); });
			on("[data-g]", function (b) { var g = +b.dataset.g; res[eye] = g && (g === 1) === first ? a : -1; nextEye(); });
		}
	}
	function clock(a) { var h = ((3 - a / 30) % 12 + 12) % 12, f = function (v) { var i = Math.floor(v) || 12, hf = v % 1 > 0.25; return i + (hf ? ":30" : ""); }; return f(h % 6 || 6) + " to " + f((h % 6 || 6) + 6); }
	function fan(p) { return "<svg viewBox='0 0 100 100' style='max-width:120px;margin:0.4em auto 0;display:block;background:#fff;border-radius:0.5em' aria-hidden='true'>" + [0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165].map(function (a) { return "<path d='M64 50H92M36 50H8' transform='rotate(" + -a + " 50 50)' stroke='" + (p === a ? "#c62828" : "#1e2733") + "' stroke-width='" + (p === a ? 4 : 1.6) + "'/>"; }).join("") + "</svg>"; }
	function astSay(r) { var n = ["R", "L"].filter(function (e) { return r[e] >= 0; }); return !n.length ? "No sign of astigmatism in this test." : "Some lines looked darker with your " + n.map(function (e) { return EYE[e].toLowerCase(); }).join(" and ") + ". That often means astigmatism, an eye that is not perfectly round. It is common and glasses correct it. This test can't measure how much."; }

	/* ---------- 5. contrast ---------- */
	function contrast(done) {
		var eyes = ["R", "L"], res = {};
		(function nextEye() {
			var eye = eyes.shift(); if (!eye) { put("contrast", res); var r = S.res.contrast; show({ title: T.contrast.n, stage: "<div class='ey-info'><div class='ey-two'>" + ["L", "R"].map(function (e) { return "<div class='is-" + e + "'><h4>" + EYE[e] + "</h4><span class='ey-val'>" + pct(r[e]) + "</span><small>the faintest gray you saw (log " + r[e].toFixed(2) + ")</small></div>"; }).join("") + "</div><p class='ey-sayit'>" + conSay(r) + "</p></div>", panel: after(done) }); on(".ey-next", done); return up(); }
			intro({ title: T.contrast.n, eye: eye, prog: res.R != null ? 0.5 : 0, list: [COVER, "Turn the screen to <b>full brightness</b> and avoid lamps or windows shining on it.", "Sit <b>" + dist(S.far) + "</b> away. Look straight at the screen, not from the side.", "The E stays big but gets paler. Which way do its legs point? Guess if you must."] }, function () {
				show({ title: T.contrast.n, eye: eye, cls: "is-test is-swipe", prog: 0, panel: pad("E") + "<p class='ey-hint'>Which way do the legs of the E point?</p>" });
				var st = E.Stair({ top: 0, floor: -E.CS_MAX, step: 0.15, n: 3, pass: 2, fine: true }), cur = st.next(), gap = 0;
				canvas(function (x) { if (gap) return; var g = E.contrastGray(-cur.level).gray, s = Math.min(E.sizeAt(168, S.far) * dpm(), Math.min(cv.width, cv.height) * 0.62); sign(x, "E", cur.what, cv.width / 2, cv.height / 2, s, "rgb(" + g + "," + g + "," + g + ")"); });
				function give(a) { st.answer(a); prog(st.progress()); if (st.done) { res[eye] = E.clamp(-st.result.value, 0, E.CS_MAX); nextEye(); } else { cur = st.next(); } }
				ask("E", function (a) { if (gap) return; gap = 1; redraw(); setTimeout(function () { gap = 0; give(a); redraw(); }, 250); }); dbg = { st: st, cur: function () { return cur; }, give: function (a) { give(a == null ? cur.what : a); redraw(); } };
			});
		})();
	}
	function pct(l) { var p = 100 * Math.pow(10, -l); return (p < 10 ? p.toFixed(1) : Math.round(p)) + " %"; }
	function conSay(r) { var c = E.compare(-r.R, -r.L, 0.15), low = Math.min(r.R, r.L); return (!c.better ? "Both eyes see pale things about equally well." : "Your " + EYE[c.better].toLowerCase() + " sees paler things" + (c.clear ? "." : ", but only a little.")) + (low < 1.35 ? " The result is lower than usual. Check the brightness and glare, then try again. If it stays low, tell an optometrist." : " This is in the usual range for a screen test."); }

	/* ---------- 6. colour ---------- */
	function colour(done) {
		var AX = ["protan", "deutan", "tritan"], res = {}, seed = 11;
		function plate(x, look) { var R = Math.min(cv.width, cv.height) * 0.47, cx = cv.width / 2, cy = cv.height / 2; E.dots(look.seed).forEach(function (d) { var inr = E.inRing(d.x, d.y, look.dir), Y = E.LUM[d.l]; if (look.demo) Y = inr ? 0.05 : 0.3 + d.l * 0.03; var c = E.rgb(E.axisColour(look.axis, !look.demo && inr ? look.len : 0, Y)); x.beginPath(); x.arc(cx + d.x * R, cy + d.y * R, d.r * R, 0, 7); x.fillStyle = "rgb(" + c + ")"; x.fill(); }); }
		intro({ title: T.colour.n, eye: "B", pic: "<svg viewBox='0 0 56 56'>" + ICON.colour.replace(/^<svg[^>]*>|<\/svg>$/g, "") + "</svg>", head: "Find the gap in the ring", list: ["Turn off <b>night mode</b>, True Tone and blue light filters first. Set the brightness high.", "Keep both eyes open and sit as you normally do.", "You see a ring made of coloured dots. One side is open. Press the arrow that points to the <b>opening</b>.", "The colour gets weaker each time. Guess if you don't see it."] }, function () {
			show({ title: T.colour.n, eye: "B", cls: "is-test is-swipe", prog: 0, panel: pad("C") + "<p class='ey-hint' id='ey-ch'>Practice: where is the gap in the dark ring?</p>" });
			var look = { demo: true, dir: Math.floor(Math.random() * 4), axis: "protan", len: 0, seed: seed }, k = -1, st = null, lv = null, cur = null, tries = 0; canvas(function (x) { plate(x, look); });
			function draw() { cur = st.next(); look = { axis: AX[k], dir: cur.what, len: lv[Math.round(-cur.level)], seed: ++seed % 40 + 5 }; redraw(); }
			function give(a) {
				if (k < 0) { if (a !== look.dir && ++tries < 3) { toast("Not quite: the gap points " + DIRS[look.dir] + ". Try this one."); look.dir = (look.dir + 1 + Math.floor(Math.random() * 3)) % 4; return redraw(); } k = 0; $("ey-ch").textContent = "Where is the gap in the coloured ring?"; return axis(); }
				st.answer(a); prog((k + st.progress()) / 3); if (st.done) { res[AX[k]] = E.clamp(Math.round((-st.result.value) * 2) / 2, -1, 5); if (++k >= 3) { put("colour", res); return result(); } axis(); } else draw();
			}
			function axis() { lv = E.colourLevels(AX[k]); st = E.Stair({ top: 0, floor: -5, step: 1, n: 2, pass: 2, fine: true }); draw(); }
			ask("C", give); dbg = { cur: function () { return look; }, give: function (a) { give(a == null ? look.dir : a); }, axis: function () { return AX[k]; } };
		});
		function result() { var r = S.res.colour; show({ title: T.colour.n, stage: "<div class='ey-info'>" + bars3(r) + "<p class='ey-sayit'>" + colSay(r) + "</p></div>", panel: after(done) }); on(".ey-next", done); up(); }
	}
	function bars3(r) { return "<div class='ey-bars' style='grid-template-columns:auto minmax(0,1fr) auto'>" + [["protan", "Reds"], ["deutan", "Greens"], ["tritan", "Blue and yellow"]].map(function (a) { var v = (r[a[0]] + 1) / 6; return "<span>" + a[1] + "</span><i><i style='width:" + Math.round(v * 100) + "%;background:var(--ey-main)'></i></i><span>" + (r[a[0]] >= 3 ? "fine" : r[a[0]] >= 1 ? "a bit weak" : "weak") + "</span>"; }).join("") + "</div>"; }
	function colSay(r) { var rg = Math.min(r.protan, r.deutan), b = r.tritan; return rg >= 3 && b >= 3 ? "No sign of a colour vision problem in this test." : (rg < 1 ? "You missed even strong red-green colours. That is typical for red-green colour blindness (about 1 in 12 men and 1 in 200 women)." : rg < 3 ? "You missed the weaker red-green colours. It may be a mild red-green weakness, or the screen." : "Red and green were fine.") + (b < 3 ? " Blue-yellow was weak: check that night mode is off, then try again. If it stays, ask an optometrist, because this kind can come later in life from an eye illness." : "") + (rg < 3 ? " An optometrist can test it properly." : ""); }

	/* ---------- 7. which eye leads ---------- */
	function lead(done) {
		var res = {}, n = 0, yes = 0;
		show({ title: "First: which eye sees clearer?", eye: "B", cls: "is-test", panel: "<p>Sit <b>" + dist(S.far) + "</b> away. Cover one eye, then the other, a few times. With which eye is the picture clearer?</p><div class='ey-row'><button type='button' class='tu-btn' data-q='L'>Left eye</button><button type='button' class='tu-btn' data-q='R'>Right eye</button><button type='button' class='tu-btn' data-q=''>The same</button></div>" });
		canvas(function (x, d) { var s0 = 0.75, y = cv.height * 0.12; for (var i = 0; i < 6; i++) { var s = E.letterMM(s0 - i * 0.15, S.far) * dpm(); if (s < 5) break; if (s * 9 > cv.width) continue; for (var j = 0; j < 5; j++) sign(x, "L", (i * 3 + j * 7) % 10, cv.width / 2 + (j - 2) * s * 1.8, y + s / 2, s); y += s * 1.9; } });
		on("[data-q]", function (b) { res.clear = b.dataset.q; go(); });
		function star(x, d) { var r = Math.max(E.sizeAt(60, S.far) * dpm() / 2, 16 * d), cx = cv.width / 2, cy = cv.height / 2; x.fillStyle = "#c62828"; x.beginPath(); for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.45 : r; x.lineTo(cx + q * Math.cos(a), cy + q * Math.sin(a)); } x.closePath(); x.fill(); }
		var HANDS = "<svg viewBox='0 0 200 170' role='img' aria-label='Two hands making a small triangle with a star in it'><g fill='#f0c9a6' stroke='#5b4230' stroke-width='2.5' stroke-linejoin='round'><path d='M10 168 L30 96 Q34 80 52 66 L88 34 Q99 26 104 36 Q107 44 98 52 L74 78 L78 104 L116 106 Q126 108 124 118 Q122 126 112 126 L82 128 L64 168Z'/><path d='M190 168 L170 96 Q166 80 148 66 L112 34 Q101 26 96 36 L102 52 L126 78 L122 104 L92 106 L98 126 L118 128 L136 168Z'/></g><path d='M100 58 L118 100 H82Z' fill='#fff' stroke='#5b4230' stroke-width='2'/><path transform='translate(100 85) scale(0.8)' fill='#c62828' d='M0 -14 L4 -4 L14 -4 L6 3 L9 13 L0 7 L-9 13 L-6 3 L-14 -4 L-4 -4Z'/></svg>";
		function go() { intro({ title: "Which eye leads?", eye: "B", pic: HANDS, head: "Make a small window with your hands", list: ["Stretch both arms out. Put your hands together so a <b>small triangle</b> stays open between them.", "With <b>both eyes open</b>, look at the red star through the triangle.", "Keep still. The page now asks you to close one eye. Does the star stay in the window, or does it jump out?"] }, round); }
		function round() {
			var close = n % 2 ? "R" : "L"; show({ title: "Which eye leads?", eye: "B", cls: "is-test", prog: n / 4, panel: "<p class='ey-sayit' style='margin-top:0 !important'>Look at the star through your hands. Now close your " + EYE[close].toUpperCase() + ".</p><div class='ey-row'><button type='button' class='tu-btn' data-q='1'>The star is still there</button><button type='button' class='tu-btn' data-q='0'>It is gone</button><span class='ey-mut'>Round " + (n + 1) + " of 4</span></div>" }); canvas(star);
			on("[data-q]", function (b) { var still = b.dataset.q === "1", e = still ? (close === "L" ? "R" : "L") : close; if (e === "R") yes++; if (++n < 4) return round(); res.lead = yes >= 3 ? "R" : yes <= 1 ? "L" : ""; res.votes = yes; put("lead", res); show({ title: T.lead.n, stage: "<div class='ey-info'><p class='ey-sayit'>" + leadSay(res) + "</p><p>The leading eye is the one you aim with: useful to know for a camera, a telescope, darts, archery or billiards. It says nothing about health, and it does not have to be your sharper eye.</p></div>", panel: after(done) }); on(".ey-next", done); up(); });
		}
	}
	function leadSay(r) { return (r.lead ? "Your " + EYE[r.lead].toLowerCase() + " leads (" + (r.lead === "R" ? r.votes : 4 - r.votes) + " of 4 rounds)." : "No clear leading eye: the rounds were split two and two.") + (r.clear ? " You said the " + EYE[r.clear].toLowerCase() + " looks clearer." : r.clear === "" ? " Both eyes looked equally clear to you." : ""); }

	/* ---------- 8. grid ---------- */
	function grid(done) {
		var eyes = ["R", "L"], res = {}, D = 300;
		(function nextEye() {
			var eye = eyes.shift(); if (!eye) { put("grid", res); show({ title: T.grid.n, stage: "<div class='ey-info'><p class='ey-sayit'>" + gridSay(res) + "</p><div class='ey-two'>" + ["L", "R"].map(function (e) { return "<div class='is-" + e + "'><h4>" + EYE[e] + "</h4>" + gridPic(res[e]) + "<small>" + (res[e].c.length ? res[e].c.length + " squares marked" : "nothing marked") + "</small></div>"; }).join("") + "</div></div>", panel: after(done) }); on(".ey-next", done); return up(); }
			intro({ title: T.grid.n, eye: eye, prog: res.R ? 0.5 : 0, list: [COVER, "Hold the screen <b>" + dist(D) + "</b> away. Wear reading glasses if you use them.", "Look only at the <b>red dot</b> in the middle.", "While you look at the dot: are any lines <b>wavy, bent, blurred or missing</b>? Then paint over those places with your finger or the mouse."] }, function () {
				var c = {}, N, g, down = false, add = true;
				show({ title: T.grid.n, eye: eye, cls: "is-test is-paint", panel: "<p class='ey-hint'>Look at the red dot. Paint where lines look wrong.</p><div class='ey-row' style='justify-content:center'><button type='button' class='tu-btn tu-btn--primary' id='ey-ok'>All lines are straight</button><button type='button' class='tu-btn' id='ey-cl' hidden>Clear</button></div><p class='ey-mut' id='ey-gn' style='text-align:center'></p>" });
				canvas(function (x, d) { var sq = E.sizeAt(60, D) * dpm(), m = Math.min(cv.width, cv.height) - 8 * d; N = Math.min(10, Math.floor(m / 2 / sq)); var s = N * sq, cx = cv.width / 2, cy = cv.height / 2; g = { s: sq / d, x: (cx - s) / d, y: (cy - s) / d }; Object.keys(c).forEach(function (k) { var p = k.split(","); x.fillStyle = "rgba(255,150,40,0.55)"; x.fillRect(cx + p[0] * sq, cy + p[1] * sq, sq, sq); }); x.fillStyle = "#000"; var w = Math.max(1, Math.round(d)); for (var i = -N; i <= N; i++) { x.fillRect(Math.round(cx + i * sq), cy - s, w, 2 * s); x.fillRect(cx - s, Math.round(cy + i * sq), 2 * s, w); } x.fillStyle = "#c62828"; x.beginPath(); x.arc(cx, cy, Math.max(4 * d, sq * 0.22), 0, 7); x.fill(); });
				$("ey-gn").textContent = N < 10 ? "This screen shows the middle " + 2 * N + " degrees. A bigger screen shows 20." : "";
				function cell(e) { var b = cv.getBoundingClientRect(), i = Math.floor((e.clientX - b.left - g.x) / g.s) - N, j = Math.floor((e.clientY - b.top - g.y) / g.s) - N; return i >= -N && i < N && j >= -N && j < N ? i + "," + j : null; }
				function mark(k) { if (!k) return; if (add) c[k] = 1; else delete c[k]; var n = Object.keys(c).length; $("ey-cl").hidden = !n; $("ey-ok").textContent = n ? "Done, these places look wrong" : "All lines are straight"; redraw(); }
				cv.onpointerdown = function (e) { var k = cell(e); if (!k) return; down = true; add = !c[k]; try { cv.setPointerCapture(e.pointerId); } catch (z) { /* ignore */ } mark(k); }; cv.onpointermove = function (e) { if (down) mark(cell(e)); }; cv.onpointerup = cv.onpointercancel = function () { down = false; };
				$("ey-cl").onclick = function () { c = {}; add = false; $("ey-cl").hidden = true; $("ey-ok").textContent = "All lines are straight"; redraw(); }; $("ey-ok").onclick = function () { res[eye] = { N: N, c: Object.keys(c) }; nextEye(); };
			});
		})();
	}
	function gridPic(r) { var n = r.N, p = ""; for (var i = -n; i <= n; i++) p += "M" + i + " " + -n + "V" + n + "M" + -n + " " + i + "H" + n; return "<svg viewBox='" + [-n - 0.3, -n - 0.3, 2 * n + 0.6, 2 * n + 0.6].join(" ") + "' style='width:100%;max-width:150px;margin:0.4em auto;display:block;background:#fff' aria-hidden='true'>" + r.c.map(function (k) { k = k.split(","); return "<rect x='" + k[0] + "' y='" + k[1] + "' width='1' height='1' fill='#ff9628'/>"; }).join("") + "<path d='" + p + "' stroke='#333' stroke-width='0.08' fill='none'/><circle r='0.35' fill='#c62828'/></svg>"; }
	function gridBad(r) { return ["R", "L"].filter(function (e) { return r[e] && r[e].c.length; }); }
	function gridSay(r) { var b = gridBad(r); return b.length ? "You marked places with your " + b.map(function (e) { return EYE[e].toLowerCase(); }).join(" and ") + ". Wavy or missing lines can come from the centre of the retina. Have it checked by an optometrist or eye doctor in the next few days. If it is new, call today." : "No wavy or missing lines with either eye."; }

	/* ---------- 9. blind spot ---------- */
	function spot(done) {
		var eye = "R", D = S.near;
		if (stage.clientWidth / px(1) < 95) { show({ title: T.spot.n, stage: "<div class='ey-info'><p class='ey-sayit'>This one needs a wider screen.</p><p>The blind spot is far out to the side: the picture must be at least 10 cm wide. Turn your phone sideways, or use a tablet or computer.</p></div>", panel: "<div class='ey-row'><button type='button' class='tu-btn tu-btn--primary' id='ey-ok'>I turned it: try again</button><button type='button' class='tu-btn ey-next'>Back</button></div>" }); $("ey-ok").onclick = function () { spot(done); }; on(".ey-next", done); return; }
		D = Math.min(1000, Math.round((stage.clientWidth / px(1) - 12) / Math.tan(20 * Math.PI / 180) / 50) * 50); D = Math.max(200, Math.min(D, 500));
		(function start() {
			intro({ title: T.spot.n, eye: eye, list: [COVER, "Sit about <b>" + dist(D) + "</b> from the screen.", "Look at the <b>cross</b> all the time. Don't follow the dot.", "The red dot drifts away to the " + (eye === "R" ? "right" : "left") + ". Press the button the moment it <b>vanishes</b>, and again when it <b>comes back</b>."], skip: "Use the other eye", onskip: function () { eye = eye === "R" ? "L" : "R"; start(); } }, function () {
				var a = 5, gone = null, back = null, sg = eye === "R" ? 1 : -1, t0 = Date.now(), run = true;
				show({ title: T.spot.n, eye: eye, cls: "is-test", panel: "<p class='ey-hint'>Keep looking at the cross.</p><div class='ey-row' style='justify-content:center'><button type='button' class='tu-btn tu-btn--primary ey-big' id='ey-ok'>It's gone!</button><button type='button' class='tu-btn' id='ey-rs'>Start again</button></div>" });
				function X(deg, d) { return (sg > 0 ? 16 * d : cv.width - 16 * d) + sg * D * Math.tan(deg * Math.PI / 180) * dpm(); }
				canvas(function (x, d) { var cx = X(0, d), cy = cv.height / 2; x.fillStyle = "#000"; x.fillRect(cx - 9 * d, cy - 1.5 * d, 18 * d, 3 * d); x.fillRect(cx - 1.5 * d, cy - 9 * d, 3 * d, 18 * d); if (back != null) { x.strokeStyle = "#0c6b78"; x.lineWidth = 2 * d; x.setLineDash([6 * d, 5 * d]); x.beginPath(); x.ellipse(X((gone + back) / 2, d), cy + 0.03 * D * dpm(), Math.abs(X(back, d) - X(gone, d)) / 2, Math.abs(X(back, d) - X(gone, d)) * 0.65, 0, 0, 7); x.stroke(); x.setLineDash([]); return; } x.fillStyle = "#c62828"; x.beginPath(); x.arc(X(a, d), cy + 0.026 * D * dpm(), D * Math.tan(0.45 * Math.PI / 180) * dpm(), 0, 7); x.fill(); });
				function tick(dt) { a += dt * 1.6; if (a > 21) { a = 5; if (gone != null) { gone = null; $("ey-ok").textContent = "It's gone!"; } } redraw(); }
				var iv = setInterval(function () { var t = Date.now(), dt = Math.min(0.1, (t - t0) / 1000); t0 = t; if (run) tick(dt); }, 30); cleanup = function () { clearInterval(iv); };
				function hit() { if (gone == null) { gone = a; $("ey-ok").textContent = "It's back!"; return; } if (a - gone < 0.8) { toast("That was very quick. Keep looking at the cross and press when it comes back."); return; } back = a; run = false; var mid = D * Math.tan((gone + back) / 2 * Math.PI / 180), est = Math.round(mid / Math.tan(15.5 * Math.PI / 180) / 10) * 10; redraw(); put("spot", { eye: eye, a: gone, b: back, est: est, d: D });
					panel.innerHTML = "<p class='ey-sayit'>Found it: the dashed ring is your blind spot.</p><p>It is " + Math.round(back - gone) + "° wide. There are no light cells there, and your brain fills the hole so well that you never notice. For most people its middle is 15.5° out, so your eyes are about <b>" + dist(est) + "</b> from the screen" + (Math.abs(est - D) < D * 0.15 ? ", which fits." : ", not " + dist(D) + ".") + "</p>" + after(done, "<button type='button' class='tu-btn' id='ey-rs2'>Start again</button>"); on(".ey-next", done); $("ey-rs2").onclick = start; }
				$("ey-ok").onclick = hit; $("ey-rs").onclick = function () { a = 5; gone = null; $("ey-ok").textContent = "It's gone!"; }; keys = function (e) { if (e.key === " " && document.activeElement !== $("ey-ok")) { hit(); return true; } }; dbg = { tick: tick, hit: hit };
			});
		})();
	}

	/* ---------- results ---------- */
	function short(k, r) {
		if (k === "far" || k === "near") return "L " + vtxt(r.L) + " · R " + vtxt(r.R); if (k === "contrast") return "L " + pct(r.L) + " · R " + pct(r.R);
		if (k === "read") return r.M ? r.M + " M print" + (r.np ? ", near " + Math.round(r.np / 10) + " cm" : "") : "no line read"; if (k === "astig") return r.R < 0 && r.L < 0 ? "Lines even" : "Some lines darker"; if (k === "colour") return Math.min(r.protan, r.deutan) >= 3 && r.tritan >= 3 ? "No problem found" : "Some colours missed";
		if (k === "lead") return r.lead ? EYE[r.lead] + " leads" : "No clear leader"; if (k === "grid") return gridBad(r).length ? "Places marked" : "All lines straight"; return "Found, " + Math.round(r.b - r.a) + "° wide";
	}
	function findList() {
		var r = S.res, o = [], q = r.far, N = 0; function add(c, t) { o.push([c, t]); }
		if (r.grid) { if (gridBad(r.grid).length) add("red", gridSay(r.grid)); else N++; }
		[["far", "far away"], ["near", "up close"]].forEach(function (a) { var v = r[a[0]]; if (!v) return; var c = E.compare(v.R.value, v.L.value, 0.1), w = Math.max(v.R.limit === "floor" ? -1 : v.R.value, v.L.limit === "floor" ? -1 : v.L.value), end = Math.max(v.R.limit === "floor" ? v.R.value : -1, v.L.limit === "floor" ? v.L.value : -1); if (c.better) add(c.clear ? "warn" : "", "Your <b>" + EYE[c.better].toLowerCase() + "</b> is sharper " + a[1] + ", by about " + Math.max(1, Math.round(c.diff * 10)) + (Math.round(c.diff * 10) > 1 ? " lines." : " line.") + (c.clear ? " Two lines or more is worth an eye exam." : " That can be chance.")); else add("", "Both eyes are about equally sharp " + a[1] + "."); if (end > 0.205) add("", "Your screen could not show anything smaller than " + E.snellen(end) + " " + a[1] + ", so your sight may be sharper than that. " + (a[0] === "far" ? "Sit further back" : "Try a phone") + " to find out."); if (w > 0.305) add("warn", (a[0] === "far" ? "At least one eye is below 20/40 far away" : "At least one eye is below 20/40 up close") + (S.res[a[0]].wear === "none" ? ". Try again with your glasses if you have some. If you have none, see an optometrist." : " even with your " + S.res[a[0]].wear + ". They may need changing: see an optometrist.")); });
		if (r.astig && (r.astig.R >= 0 || r.astig.L >= 0)) add("warn", astSay(r.astig)); else if (r.astig) N++;
		if (r.contrast) { var c = E.compare(-r.contrast.R, -r.contrast.L, 0.15); if (c.clear || Math.min(r.contrast.R, r.contrast.L) < 1.35) add("warn", conSay(r.contrast)); else N++; }
		if (r.colour) { if (Math.min(r.colour.protan, r.colour.deutan, r.colour.tritan) < 3) add("warn", colSay(r.colour)); else N++; } if (r.lead) add("", leadSay(r.lead)); if (r.read) add(r.read.M && r.read.M <= 1.25 ? "" : "warn", readSay(r.read) + (r.read.np ? " " + nearSay(r.read) : "")); if (N) add("", N === 1 ? "One other test found nothing unusual." : N + " other tests found nothing unusual.");
		return o;
	}
	function findings() { return "<ul class='ey-find'>" + findList().map(function (f) { return "<li" + (f[0] ? " class='is-" + f[0] + "'" : "") + ">" + f[1] + "</li>"; }).join("") + "</ul>"; }
	function bar(e, frac, t) { return "<span class='is-" + e + "'>" + (e === "L" ? "Left" : "Right") + "</span><i><i class='is-" + e + "' style='width:" + Math.round(E.clamp(frac, 0.03, 1) * 100) + "%'></i></i><span>" + t + "</span>"; }
	function when(t) { return new Date(t).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }); }
	function report() {
		var r = S.res, box = $("ey-rep"), ks = Object.keys(T).filter(function (k) { return r[k]; }); if (!ks.length) { box.innerHTML = "<h2>Your results</h2><p class='ey-mut'>Nothing yet. Results stay on this device: nothing is sent to us.</p>"; return; }
		box.innerHTML = "<h2>Your results</h2>" + findings() + ks.map(function (k) { var v = r[k], b = ""; if (k === "far" || k === "near") b = "<div class='ey-bars'>" + ["L", "R"].map(function (e) { return bar(e, 1 - (v[e].value + 0.3) / 1.6, vtxt(v[e]) + (v[e].limit === "floor" ? " +" : "")); }).join("") + "</div>"; else if (k === "contrast") b = "<div class='ey-bars'>" + ["L", "R"].map(function (e) { return bar(e, v[e] / E.CS_MAX, pct(v[e])); }).join("") + "</div>"; else if (k === "colour") b = bars3(v); else b = "<b>" + short(k, v) + "</b>"; return "<div class='ey-r1'><div><b>" + T[k].n + "</b><small>" + when(v.t) + (v.d ? " · " + dist(v.d) : "") + " · " + { none: "no glasses", glasses: "with glasses", contacts: "with contact lenses" }[v.wear || "none"] + "</small></div><div>" + b + "</div></div>"; }).join("") +
			"<p class='ey-mut'>A longer bar is better. “+” means the screen could not show anything smaller. These are home checks, not a diagnosis.</p><div class='ey-row'><button type='button' class='tu-btn' id='ey-prt'>Print</button><button type='button' class='tu-btn' id='ey-cpy'>Copy as text</button><button type='button' class='tu-btn' id='ey-del'>Delete all results</button></div>" +
			(S.hist.length > ks.length ? "<details><summary style='cursor:pointer;min-height:36px'>Earlier results (" + S.hist.length + ")</summary><div class='ey-tw'><table class='ey-hist'><tr><th>Day</th><th>Test</th><th>Result</th><th>Wearing</th></tr>" + S.hist.map(function (h) { return "<tr><td>" + when(h.t) + "</td><td>" + (T[h.k] || {}).n + "</td><td>" + h.s + "</td><td>" + (h.w === "none" ? "nothing" : h.w) + "</td></tr>"; }).join("") + "</table></div></details>" : "");
		$("ey-prt").onclick = function () { window.print(); };
		$("ey-cpy").onclick = function () { var t = "Eye check at home, " + when(Date.now()) + " (mes.fm/eye-test, not a diagnosis)\n" + ks.map(function (k) { return "- " + T[k].n + ": " + short(k, r[k]) + (r[k].d ? ", at " + dist(r[k].d) : "") + (r[k].wear !== "none" ? ", with " + r[k].wear : ", without glasses"); }).join("\n"); if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { toast("Copied"); }, function () { toast("Could not copy"); }); };
		var d = $("ey-del"); d.onclick = function () { if (d.dataset.sure) { S.res = {}; S.hist = []; save(); report(); home(); toast("All results deleted"); } else { d.dataset.sure = 1; d.textContent = "Really delete? Press again"; setTimeout(function () { if (d.isConnected) { delete d.dataset.sure; d.textContent = "Delete all results"; } }, 4000); } };
	}

	$("ey-home").addEventListener("click", home); $("ey-urg").addEventListener("click", function () { $("ey-help").scrollIntoView({ block: "center" }); });
	function panels() { if (window.MESPanel && !mp) mp = window.MESPanel.add(view, { bar: $("ey-bar"), stage: stage, step: false, title: "Eye test", onChange: function () { setTimeout(function () { redraw(); if (fit) fit(); blurAll(); }, 40); } }) || true; }
	if (window.MESPanel) panels(); else window.addEventListener("load", panels);
	home(); report();
	window.__ey = { S: S, T: T, run: function (k) { need(function () { T[k].run(end); }); }, d: function () { return dbg; }, home: home, px: px };
})();
