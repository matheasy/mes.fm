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
