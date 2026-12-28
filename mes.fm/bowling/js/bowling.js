/* MESBowl: rules, scoring and ball motion of the MES Bowling page. Pure (no page, no random without a seed); tests: node tool_apps_src/bowling-tests.js.
   A game is a flat list of throws in points ("rolls"). Lane coordinates in metres: x = right of the middle, d = distance from the foul line. */
(function (root) {
	"use strict";
	/* pins: value of each pin and its place (x, d from the head pin), numbered from the front row, left to right.
	   ten-pin / candlepin / duckpin: 1 / 2 3 / 4 5 6 / 7 8 9 10.  five-pin in the usual order left to right: 2 3 5 3 2 */
	var S = 0.3048, H = S * Math.sqrt(3) / 2, tri = [[0, 0], [-0.5, 1], [0.5, 1], [-1, 2], [0, 2], [1, 2], [-1.5, 3], [-0.5, 3], [0.5, 3], [1.5, 3]].map(function (p) { return [p[0] * S, p[1] * H]; }), ones = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
	var F = 0.4572, FH = F * Math.sqrt(3) / 2;
	var TYPES = {
		ten: { name: "Ten-pin", total: 10, balls: 2, val: ones, at: tri, ball: { r: 0.1085, m: 6.8 }, pin: { h: 0.381, w: 1, m: 1.53, e: 0.42 }, v: 8.2, dead: false, max: 300 },
		five: { name: "Five-pin", total: 15, balls: 3, val: [2, 3, 5, 3, 2], at: [[-F, 2 * FH], [-F / 2, FH], [0, 0], [F / 2, FH], [F, 2 * FH]], ball: { r: 0.0615, m: 1.6 }, pin: { h: 0.314, w: 1.02, m: 0.95, e: 0.7 }, v: 9, dead: false, max: 450 },
		candle: { name: "Candlepin", total: 10, balls: 3, val: ones, at: tri, ball: { r: 0.0571, m: 1.1 }, pin: { h: 0.4, w: 1, m: 1.07, e: 0.6, candle: true }, v: 9.5, dead: true, max: 300 },
		duck: { name: "Duckpin", total: 10, balls: 3, val: ones, at: tri, ball: { r: 0.0625, m: 1.65 }, pin: { h: 0.239, w: 1.38, m: 0.68, e: 0.55 }, v: 9.5, dead: false, max: 300 }
	};
	var LANE = { len: 18.288, half: 0.527, gutter: 0.235, oil: 12.2, deck: 0.87 };
	function full(t) { return (1 << TYPES[t].val.length) - 1; }
	function pts(t, mask) { var s = 0; TYPES[t].val.forEach(function (v, i) { if (mask & (1 << i)) s += v; }); return s; }

	/* ---------- scoring ---------- */
	/* the frames of a list of throws. mode "std" = strike + next two throws, spare + next one; "now" = current-frame scoring (ten-pin: strike 30, spare 10 + first ball)
	   -> {frames: [{i: first throw, r: [points], done, strike, spare, clear, bonus: [index of the bonus throws], score | null, cum | null}], total (all pins and bonuses known so far),
	       max (best score still possible), cur: {f, b, up: points still standing} | null, over} */
	function analyse(t, rolls, mode) {
		var T = TYPES[t], P = T.total, now = mode === "now" && t === "ten", fr = [], i = 0, f, cum = 0, open = false;
		for (f = 0; f < 10 && i < rolls.length; f++) {
			var q = { i: i, r: [], done: false, strike: false, spare: false, clear: false, bonus: [], score: null, cum: null }, last = f === 9 && !now, up = P;
			fr.push(q);
			while (i < rolls.length && !q.done) {
				var v = rolls[i++]; q.r.push(v); up -= v; var n = q.r.length;
				if (n === 1 && v === P) q.strike = true;
				if (n === 2 && !q.strike && up === 0) q.spare = true;
				if (last) { if (up === 0) { if (n === 3 && !q.strike && !q.spare) q.clear = true; up = P; } q.done = n === 3 || (T.balls === 2 && n === 2 && !q.strike && !q.spare); }
				else { if (n === 3 && up === 0) q.clear = true; q.done = up === 0 || n === T.balls; }
			}
			q.up = up;
			if (!last && q.done) {
				if (now) q.score = q.strike ? 30 : q.spare ? 10 + q.r[0] : sum(q.r);
				else { var nb = q.strike ? 2 : q.spare ? 1 : 0; for (var k = 0; k < nb; k++) if (i + k < rolls.length) q.bonus.push(i + k); if (q.bonus.length === nb) q.score = sum(q.r) + sum(q.bonus.map(function (z) { return rolls[z]; })); }
			} else if (last && q.done) q.score = sum(q.r);
			if (q.score === null) open = true; else if (!open) { cum += q.score; q.cum = cum; }
			if (!q.done) break;
		}
		var L = fr[fr.length - 1], over = fr.length === 10 && L.done, cur = over ? null : !L || L.done ? { f: fr.length, b: 0, up: P } : { f: fr.length - 1, b: L.r.length, up: L.up };
		return { frames: fr, total: sum(fr.map(function (q) { return q.score !== null ? q.score : sum(q.r) + sum(q.bonus.map(function (z) { return rolls[z]; })); })), max: over ? null : best(t, rolls, mode, cur), cur: cur, over: over };
	}
	function sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
	/* the best that can still happen: clear what stands with the next throw, then strikes to the end */
	function best(t, rolls, mode, cur) {
		var r = rolls.slice(), a, up = cur.up, n = 0; r.push(up);
		while (n++ < 40) { a = light(t, r, mode); if (a.over) return a.total; r.push(a.cur.up); }
		return null;
	}
	function light(t, r, mode) { var b = best; best = function () { return 0; }; try { return analyse(t, r, mode); } finally { best = b; } }
	/* may this many points be the next throw? */
	function legal(t, rolls, v, mode) {
		var a = light(t, rolls, mode); if (a.over) return false; if (v < 0 || v > a.cur.up || v % 1) return false;
		if (t !== "five") return true;
		return subsets(t).indexOf(v) >= 0 && subsets(t).indexOf(a.cur.up - v) >= 0;
	}
	var subC = {};
	function subsets(t) { if (subC[t]) return subC[t]; var o = {}; for (var m = 0; m <= full(t); m++) o[pts(t, m)] = 1; return (subC[t] = Object.keys(o).map(Number).sort(function (a, b) { return a - b; })); }
	/* what is written in the boxes of a frame: X strike, / spare, - nothing */
	function marks(t, q, f, mode) {
		var P = TYPES[t].total, up = P, fresh = true, out = [], n = 0, last = f === 9;
		q.r.forEach(function (v, i) {
			up -= v; n++;
			if (fresh && v === P) out.push("X"); else if (up === 0 && n === 2 && (!last || i < 2 || t === "ten" || q.strike)) out.push("/"); else out.push(v === 0 ? "-" : String(v));
			fresh = false; if (up === 0) { up = P; fresh = true; n = 0; }
		});
		return out;
	}
	/* text -> throws: "X 7/ 5 2", "X, 3 / 5 3 4", "9- X". Ten-pin style games may be written without spaces; five-pin numbers need one between them. Returns {rolls, bad} */
	function parse(t, s, mode) {
		var r = [], bad = null, tk = String(s).toUpperCase().replace(/[,;|]/g, " ").replace(/\\/g, "/").match(t === "five" ? /\d+|X|\/|-|\S/g : /10|\d|X|\/|-|F|\S/g) || [];
		tk.some(function (k) {
			var a = light(t, r, mode), v; if (a.over) { bad = k; return true; }
			if (k === "X") v = a.cur.up === TYPES[t].total ? a.cur.up : -1; else if (k === "/") v = a.cur.up; else if (k === "-" || k === "F") v = 0; else v = /^\d+$/.test(k) ? +k : -1;
			if (!legal(t, r, v, mode)) { bad = k; return true; } r.push(v); return false;
		});
		return { rolls: r, bad: bad };
	}
	/* the sum of one frame in words: [{v, own | bonus, i}] */
	function terms(t, rolls, f, mode) {
		var a = light(t, rolls, mode), q = a.frames[f]; if (!q) return [];
		if (mode === "now" && t === "ten" && q.strike) return [{ v: 30, own: true, i: q.i }];
		if (mode === "now" && t === "ten" && q.spare) return [{ v: 10, own: true, i: q.i }, { v: q.r[0], bonus: true, i: q.i }];
		return q.r.map(function (v, i) { return { v: v, own: true, i: q.i + i }; }).concat(q.bonus.map(function (z) { return { v: rolls[z], bonus: true, i: z }; }));
	}
	/* can the target still be reached, and how: fewest strikes from here (the other frames a spare with n on the first ball are left out) */
	function need(t, rolls, target, mode) {
		var a = analyse(t, rolls, mode); if (a.total >= target) return { ok: true, done: true }; if (a.over || a.max < target) return { ok: false, max: a.over ? a.total : a.max };
		var P = TYPES[t].total, r = rolls.slice(), n = 0, x = a;
		// strikes first, then open frames of nothing: the smallest number of strikes in a row that is enough
		for (n = 0; n <= 12; n++) { r = rolls.slice(); x = light(t, r, mode); var k = 0; if (x.cur.up < P) { r.push(n > 0 ? x.cur.up : 0); x = light(t, r, mode); } while (!x.over && k < n) { r.push(x.cur.up); k++; x = light(t, r, mode); } while (!x.over) { r.push(0); x = light(t, r, mode); } if (x.total >= target) return { ok: true, strikes: k, first: a.cur.up < P && n > 0 }; }
		return { ok: true, strikes: 12 };
	}
	/* names bowlers use */
	var FIVE = {}; [["Head pin only", [2]], ["Aces", [1, 2, 3]], ["Split", [1, 2]], ["Split", [2, 3]], ["Chop off", [0, 1, 2]], ["Chop off", [2, 3, 4]], ["Left", [1, 2, 3, 4]], ["Right", [0, 1, 2, 3]]].forEach(function (q) { FIVE[q[1].reduce(function (m, i) { return m | 1 << i; }, 0)] = q[0]; });
	function nameOf(t, down) { return t === "five" ? FIVE[down] || "" : ""; }
	/* a split: the head pin is down and the pins that stand are not all next to each other */
	function isSplit(t, up) {
		if (t === "five" || (up & 1) || !up) return false; var L = [], i; for (i = 0; i < 10; i++) if (up & 1 << i) L.push(i); if (L.length < 2) return false;
		var seen = [L[0]], q = [L[0]]; while (q.length) { var a = q.pop(); L.forEach(function (b) { if (seen.indexOf(b) < 0 && Math.hypot(tri[a][0] - tri[b][0], tri[a][1] - tri[b][1]) < S * 1.05) { seen.push(b); q.push(b); } }); } return seen.length < L.length;
	}
	function list(up) { var o = []; for (var i = 0; i < 10; i++) if (up & 1 << i) o.push(i + 1); return o; }

	/* ---------- the ball on the lane ----------
	   A solid ball slides first and rolls later. v = its speed, r = the speed its surface would roll at (spin times radius); friction acts against the slip v - r:
	   dv = -mu g u dt, dr = +5/2 mu g u dt.  Oil on the first 12 m keeps the friction low, then the dry boards make it hook.
	   throw = {x: where it is laid down, a: angle to the right (rad), v: speed, rpm, ax: side rotation -90..90 degrees (right of forward > 0, so a right-hander's hook to the left is < 0)} */
	var OIL = { house: { mu: 0.036, dry: 0.21, len: 11.9, out: 0.075, name: "House oil" }, dry: { mu: 0.09, dry: 0.23, len: 9, out: 0.12, name: "Dry" }, long: { mu: 0.032, dry: 0.19, len: 13.6, out: 0.036, name: "Long oil" } };
	function muAt(o, x, d) { var q = OIL[o] || OIL.house, m = q.mu + (q.out - q.mu) * clamp((Math.abs(x) - 0.28) / 0.17, 0, 1); return d < q.len ? m : m + (q.dry - m) * clamp((d - q.len) / 0.9, 0, 1); }
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
	function start(t, th) { var R = TYPES[t].ball.r, w = (th.rpm || 0) * Math.PI / 30 * R, ax = (th.ax || 0) * Math.PI / 180; return { x: th.x, d: 0, vx: Math.sin(th.a) * th.v, vd: Math.cos(th.a) * th.v, rx: Math.sin(ax + th.a) * w, rd: Math.cos(ax + th.a) * w, t: 0, gut: 0, roll: false }; }
	function step(t, b, o, dt) {
		var sx = b.vx - b.rx, sd = b.vd - b.rd, s = Math.hypot(sx, sd), L = LANE.half;
		if (!b.gut) {
			if (s > 1e-6) { var k = muAt(o, b.x, b.d) * 9.81 * dt, m = Math.min(k, s / 3.5); sx /= s; sd /= s; b.vx -= m * sx; b.vd -= m * sd; b.rx += 2.5 * m * sx; b.rd += 2.5 * m * sd; b.roll = m < k; }
			if (Math.abs(b.x) > L) { b.gut = b.x > 0 ? 1 : -1; b.vx = 0; b.vd *= 0.92; b.rx = 0; b.rd = b.vd; }
		} else { var tx = b.gut * (L + LANE.gutter / 2); b.x += (tx - b.x) * Math.min(1, dt * 9); }
		b.x += b.vx * dt; b.d += b.vd * dt; b.t += dt; return b;
	}
	/* to distance `to`; path = [[x, d, t], ...] */
	function run(t, th, o, to, path) { var b = start(t, th), n = 0, p = path ? [[b.x, 0, 0]] : null; while (b.d < to && n++ < 6000) { step(t, b, o, 0.004); if (p && n % 12 === 0) p.push([b.x, b.d, b.t]); } if (p) { p.push([b.x, b.d, b.t]); b.path = p; } return b; }
	/* the launch angle that brings the ball to x at distance d (null = cannot without the gutter) */
	function aim(t, th, o, x, d) {
		var lo = -0.09, hi = 0.09, q = { x: th.x, v: th.v, rpm: th.rpm, ax: th.ax, a: 0 }, i, b;
		function at(a) { q.a = a; b = run(t, q, o, d); return b.gut ? b.gut * 9 : b.x; }
		for (i = 0; i < 26; i++) { var m = (lo + hi) / 2; if (at(m) < x) lo = m; else hi = m; }
		var a = (lo + hi) / 2; return Math.abs(at(a) - x) < 0.02 ? a : null;
	}
	/* a whole throw that arrives at x: the usual ball first, then other places to stand and less hook */
	function plan(t, th, o, x, d) {
		var tries = [[th.x, 1], [clamp(x * 0.7 + 0.12 * (th.ax > 0 ? -1 : 1), -0.42, 0.42), 1], [-x * 0.6, 0.35], [-x * 0.6, 0], [x * 0.5, 0], [x, 0]], i, q, a;
		for (i = 0; i < tries.length; i++) { q = { x: tries[i][0], v: th.v, rpm: th.rpm * tries[i][1], ax: th.ax, a: 0 }; a = aim(t, q, o, x, d); if (a !== null) { q.a = a; return q; } }
		q = { x: x, v: th.v, rpm: 0, ax: 0, a: 0 }; return q;
	}
	/* repeatable random numbers */
	function rng(seed) { var h = 2166136261, s = String(seed); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return function () { h = (h + 0x6D2B79F5) | 0; var z = Math.imul(h ^ (h >>> 15), 1 | h); z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z; return ((z ^ (z >>> 14)) >>> 0) / 4294967296; }; }
	function gauss(R) { return Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(6.283185 * R()); }
	/* the computer players: sideways spread at the pins in metres */
	var LEVELS = { easy: { name: "Easy", sd: 0.15, sv: 0.6 }, medium: { name: "Medium", sd: 0.085, sv: 0.4 }, hard: { name: "Hard", sd: 0.045, sv: 0.25 }, pro: { name: "Pro", sd: 0.022, sv: 0.12 } };
	/* what a player normally throws: a hook in ten-pin, straight with the small balls. hand 1 = right, -1 = left */
	function normal(t, hand) { return t === "ten" ? { x: 0.16 * hand, v: 8, rpm: 260, ax: -45 * hand } : { x: 0.1 * hand, v: TYPES[t].v, rpm: 0, ax: 0 }; }
	/* where the ball should be at the head pin (x, on the line of the head pin) for a set of standing pins, best first: strike pocket or the pin(s) that are left */
	function targets(t, up, hand) {
		var T = TYPES[t], o = [], A = T.at, R = T.ball.r + (t === "candle" ? 0.037 : t === "five" ? 0.05 : t === "duck" ? 0.052 : 0.06);
		if (up === full(t)) { var p = t === "ten" ? 0.066 : t === "candle" ? 0.06 : t === "five" ? 0.064 : 0.055; [p, p + 0.012, p - 0.012, p + 0.03].forEach(function (x) { o.push(x * hand); }); return o; }
		var xs = []; A.forEach(function (q, i) { if (up & 1 << i) xs.push(q[0]); });
		xs.forEach(function (x) { [0, 0.55, -0.55, 0.85, -0.85].forEach(function (k) { o.push(x + k * R); }); });
		var mean = sum(xs) / xs.length; o.push(mean); return o.filter(function (x, i) { return Math.abs(x) < LANE.half - 0.02 && o.indexOf(x) === i; });
	}
	/* the pins that a lone target x would touch on a straight way through (without pins hitting pins): a first guess for choosing a spare line */
	function covers(t, up, x) { var T = TYPES[t], R = T.ball.r + (t === "candle" ? 0.034 : t === "five" ? 0.045 : t === "duck" ? 0.05 : 0.057), n = 0; T.at.forEach(function (q, i) { if (up & 1 << i && Math.abs(q[0] - x) < R) n += T.val[i]; }); return n; }
	var api = { TYPES: TYPES, LANE: LANE, OIL: OIL, LEVELS: LEVELS, full: full, pts: pts, analyse: analyse, legal: legal, subsets: subsets, marks: marks, parse: parse, terms: terms, need: need, nameOf: nameOf, isSplit: isSplit, list: list, start: start, step: step, run: run, aim: aim, plan: plan, muAt: muAt, rng: rng, gauss: gauss, normal: normal, targets: targets, covers: covers };
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MESBowl = api;
})(typeof window !== "undefined" ? window : this);

/* MESSport: the small shared page kit of the sports games (curling, bowling, basketball; js_parts "../sport-kit/kit.js").
   var K = MESSport.kit("cu", "mes-curling:v1", defaults)
     K.$(name) = element "cu-<name>",  K.S settings (localStorage) + K.save(),  K.esc / clamp / toast / copy
     K.seg(name, key, fn)     a .tu-seg group bound to S[key];  K.sel(name, key, fn) a <select>;  K.chk(name, key, fn) a checkbox
     K.tabs(fn(tab))          the section tabs (data-t);  K.show(tab)
     K.sound.tone / noise     synthesised sounds, silent when S.snd is false;  K.soundButton(name)
     K.keys(fn(e, key))       key presses while the game is on screen and nobody is typing
     K.panel(onChange)        Fill window + Full screen (panel-view.js) on cu-view / cu-pbar / cu-stage
     K.zoom(fn() -> stage)    + and - buttons on the picture (.sp-zoom; each page says where in its app.css) and the keys + -
     K.banner(html, [{t, fn, main}]) / K.hideBanner()
     K.share(o)               main_js/score-share.js;  K.hiveBackup(el, app, get, put) = save / load settings on Hive */
(function () {
	"use strict";
	if (typeof window === "undefined" || window.MESSport) return;
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	function kit(p, KEY, defs) {
		var root = document.getElementById(p); if (!root) return null;
		var K = { root: root, S: defs, esc: esc, MOCK: /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /[?&]mock=1/.test(location.search), TOUCH: typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches };
		var S = K.S;
		try { var sv = JSON.parse(localStorage.getItem(KEY) || "null"); if (sv) for (var k in sv) S[k] = sv[k]; } catch (e) { /* defaults */ }
		K.save = function () { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode */ } };
		var $ = K.$ = function (id) { return document.getElementById(p + "-" + id); };
		K.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
		K.rnd = function () { return Math.random().toString(36).slice(2, 10); };
		K.ago = function (ms) { var m = Math.round(ms / 60000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " d ago"; };
		K.dark = function () { return document.body.classList.contains("dark-mode"); };
		var tt = 0;
		K.toast = function (msg, html) { var t = $("toast"); var f = document.fullscreenElement || document.querySelector(".mes-pfill"), h = f && f.contains && f !== document.documentElement ? f : t._home || (t._home = t.parentNode); if (!t._home) t._home = t.parentNode; if (t.parentNode !== h) h.appendChild(t); if (html) t.innerHTML = msg; else t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(tt); tt = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 4200); };
		K.copy = function (text, done) { if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { K.toast(done); }, function () { prompt("Copy this:", text); }); else prompt("Copy this:", text); };
		K.seg = function (id, key, fn) {
			var g = $(id);
			function sync() { [].forEach.call(g.querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === String(S[key]))); }); }
			g.addEventListener("click", function (e) { var b = e.target.closest("button[data-v]"); if (!b) return; var v = b.getAttribute("data-v"); S[key] = /^-?\d+(\.\d+)?$/.test(v) ? +v : v; K.save(); sync(); if (fn) fn(S[key]); });
			sync(); return sync;
		};
		K.sel = function (id, key, fn) { var e = $(id); e.value = String(S[key]); if (e.selectedIndex < 0) e.selectedIndex = 0; e.addEventListener("change", function () { S[key] = /^-?\d+(\.\d+)?$/.test(e.value) ? +e.value : e.value; K.save(); if (fn) fn(S[key]); }); };
		K.chk = function (id, key, fn) { var e = $(id); e.checked = !!S[key]; e.addEventListener("change", function () { S[key] = e.checked; K.save(); if (fn) fn(S[key]); }); };
		var tabFn = null;
		K.show = function (t) {
			[].forEach.call($("tabs").querySelectorAll("[data-t]"), function (b) { var on = b.getAttribute("data-t") === t; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; $("p-" + b.getAttribute("data-t")).hidden = !on; });
			K.tab = t; if (tabFn) tabFn(t);
		};
		K.tabs = function (fn) {
			tabFn = fn; K.tab = "play";
			$("tabs").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (b) K.show(b.getAttribute("data-t")); });
			$("tabs").addEventListener("keydown", function (e) { if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return; var l = [].slice.call(this.querySelectorAll("[data-t]")), i = l.indexOf(document.activeElement); if (i < 0) return; i = (i + (e.key === "ArrowRight" ? 1 : l.length - 1)) % l.length; l[i].focus(); K.show(l[i].getAttribute("data-t")); e.preventDefault(); e.stopPropagation(); });
		};
		/* sound */
		var AC = null, nb = null;
		function audio() {
			if (S.snd === false) return null;
			try { if (!AC) { var C = window.AudioContext || window.webkitAudioContext; if (!C) return null; AC = new C(); nb = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate); var d = nb.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } if (AC.state === "suspended") AC.resume(); } catch (e) { return null; }
			return AC;
		}
		K.sound = {
			tone: function (dur, type, f0, f1, vol, delay) { if (!audio()) return; try { var t = AC.currentTime + (delay || 0), o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + dur + 0.05); } catch (e) { /* optional */ } },
			noise: function (dur, type, f0, f1, q, vol, att, delay) { if (!audio()) return; try { var t = AC.currentTime + (delay || 0), n = AC.createBufferSource(), fl = AC.createBiquadFilter(), g = AC.createGain(); n.buffer = nb; n.loop = true; fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (att || 0.01)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); n.connect(fl); fl.connect(g); g.connect(AC.destination); n.start(t); n.stop(t + dur + 0.05); } catch (e) { /* optional */ } },
			/* a sound that keeps going (rumble of a stone, a rolling ball): set(volume 0..1, frequency), 0 = off */
			loop: function (type, q) { var n = null, fl, g; return function (vol, f) { if (!vol || !audio()) { if (g) g.gain.setTargetAtTime(0, AC.currentTime, 0.05); return; } try { if (!n) { n = AC.createBufferSource(); n.buffer = nb; n.loop = true; fl = AC.createBiquadFilter(); fl.type = type; fl.Q.value = q; g = AC.createGain(); g.gain.value = 0; n.connect(fl); fl.connect(g); g.connect(AC.destination); n.start(); } g.gain.setTargetAtTime(vol, AC.currentTime, 0.06); fl.frequency.setTargetAtTime(f, AC.currentTime, 0.06); } catch (e) { /* optional */ } }; },
			cheer: function (v) { K.sound.noise(2.2, "bandpass", 700, 950, 0.6, 0.3 * (v || 1), 0.3); K.sound.noise(2, "bandpass", 1300, 1700, 0.8, 0.13 * (v || 1), 0.3, 0.1); }
		};
		K.soundButton = function (id) { var b = $(id); function sy() { b.textContent = S.snd !== false ? "🔊" : "🔇"; b.setAttribute("aria-pressed", String(S.snd !== false)); } b.addEventListener("click", function () { S.snd = S.snd === false; K.save(); sy(); if (S.snd) K.sound.tone(0.06, "sine", 900, 900, 0.08); }); sy(); };
		K.keys = function (fn) {
			document.addEventListener("keydown", function (e) {
				if (e.target.closest && e.target.closest("input:not([type=range]):not([type=checkbox]), select, textarea, [contenteditable]")) return;
				if (e.ctrlKey || e.metaKey || e.altKey) return;
				if (K.tab && K.tab !== "play") return;
				if (document.querySelector("[aria-modal=true]:not([hidden])")) return;
				fn(e, e.key.length === 1 ? e.key.toLowerCase() : e.key);
			});
		};
		K.panel = function (onChange) {
			function add() { window.MESPanel.add($("view"), { bar: $("pbar"), stage: $("stage"), onChange: function () { setTimeout(onChange, 30); } }); }
			if (window.MESPanel) add(); else window.addEventListener("load", function () { if (window.MESPanel) add(); });
		};
		K.zoom = function (get) {
			var w = document.createElement("div"); w.className = "sp-zoom"; w.id = p + "-zoom"; w.setAttribute("role", "group"); w.setAttribute("aria-label", "Zoom");
			function go(k) { var s = get(); if (s) s.zoom(k); }
			[["−", "Zoom out (-)", 1.25], ["+", "Zoom in (+)", 0.8]].forEach(function (x) { var b = document.createElement("button"); b.type = "button"; b.className = "sp-ob"; b.textContent = x[0]; b.title = x[1]; b.setAttribute("aria-label", x[1].slice(0, -4)); b.addEventListener("click", function () { go(x[2]); }); w.appendChild(b); });
			$("stage").appendChild(w); K.keys(function (e, k) { if (k === "+" || k === "=") go(0.8); else if (k === "-" || k === "_") go(1.25); }); return w;
		};
		K.banner = function (html, btns) {
			var b = $("banner"); b.innerHTML = '<div class="sp-bin">' + html + (btns && btns.length ? '<div class="sp-bbtns"></div>' : "") + "</div>"; b.hidden = false; b.classList.toggle("is-plain", !(btns && btns.length));
			(btns || []).forEach(function (x, i) { var q = document.createElement("button"); q.type = "button"; q.className = "sp-big" + (i ? " sp-big--2" : ""); q.textContent = x.t; q.addEventListener("click", x.fn); b.querySelector(".sp-bbtns").appendChild(q); if (!i) setTimeout(function () { try { q.focus({ preventScroll: true }); } catch (e) { /* old */ } }, 40); });
		};
		/* a small button on a control panel that folds it away (remembered) */
		K.fold = function (id, label) {
			var el = $(id), b = document.createElement("button"), k = "fold_" + id; b.type = "button"; b.className = "sp-ob sp-fold"; el.insertBefore(b, el.firstChild);
			function sy() { el.classList.toggle("is-folded", !!S[k]); b.textContent = S[k] ? "⚙ " + label : "▾"; b.title = S[k] ? "Show the controls" : "Hide the controls"; b.setAttribute("aria-label", b.title); b.setAttribute("aria-expanded", String(!S[k])); }
			b.addEventListener("click", function () { S[k] = !S[k]; K.save(); sy(); }); sy();
		};
		K.hideBanner = function () { $("banner").hidden = true; };
		K.canvas = function (c, w, h) { var d = Math.min(2, window.devicePixelRatio || 1); if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); } c.style.width = w + "px"; c.style.height = h + "px"; var x = c.getContext("2d"); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h); return x; };
		/* save / load the page's settings and statistics on Hive (main_js/hive.js + hive-store.js) */
		K.hiveBackup = function (box, app, what, get, put) {
			function H() { return window.MESHive; } function ST() { return window.MESHiveStore; }
			function draw() {
				var u = H() && H().user(), n = u ? u.name : "";
				if (!H() || !ST()) { box.innerHTML = '<p class="tu-note">The Hive helpers did not load: reload the page to save on Hive.</p>'; return; }
				box.innerHTML = n ? '<p>Signed in as <b>@' + esc(n) + '</b></p><div class="sp-row"><button type="button" class="tu-btn tu-btn--primary" data-h="save">⬢ Save to Hive</button><button type="button" class="tu-btn" data-h="load">Load from Hive</button><button type="button" class="tu-btn" data-h="out">Log out</button></div>' :
					'<div class="sp-row"><input class="tu-input sp-user" placeholder="Your Hive username" autocomplete="username" spellcheck="false" aria-label="Hive username"><button type="button" class="tu-btn tu-btn--primary" data-h="in">Log in with Hive</button></div>';
			}
			box.addEventListener("click", function (e) {
				var b = e.target.closest("[data-h]"); if (!b) return; var a = b.getAttribute("data-h");
				if (a === "in") { H().login(box.querySelector(".sp-user").value).then(function () { draw(); }, function (er) { if (/keychain|signer/i.test((er && er.message) || "")) { var d = document.createElement("div"); d.innerHTML = H().helpHtml(); box.appendChild(d); } else K.toast((er && er.message) || "Could not log in."); }); return; }
				if (a === "out") { H().logout(); draw(); return; }
				b.disabled = true;
				var me = H().user().name, st = ST(), P = a === "save" ? st.save(app, "all", get(), { encrypt: false }) :
					st.list(me, { app: app, name: "all", first: true }).then(function (l) { l = l.filter(function (x) { return x.complete; }); return l.length ? st.load(l[0]) : null; });
				P.then(function (r) { b.disabled = false; if (a === "save") K.toast("Saved on Hive (" + what + ")."); else if (!r) K.toast("Nothing saved on Hive yet."); else { put(typeof r === "string" ? r : r.text !== undefined ? r.text : r); K.toast("Loaded from Hive."); } }, function (er) { b.disabled = false; K.toast((er && er.message) || "That did not work."); });
			});
			if (H()) H().onChange(draw); draw(); K.hiveRedraw = draw;
		};
		return K;
	}
	window.MESSport = { kit: kit, esc: esc };
})();

/* MESBowlPins: the pin deck in the Rapier 0.14 rigid-body engine (window.MESBowlPins, or require() with a RAPIER module in the tests).
   World: x = right, y = up, z = -d (d = metres from the foul line, see lib.js). Only physics, no drawing. */
(function (root) {
	"use strict";
	var B = typeof module !== "undefined" && module.exports ? require("./lib.js") : root.MESBowl, HEAD = B.LANE.len;
	/* outline [height, radius] of a ten-pin pin in metres (published dimensions), the others are scaled; candlepins are thin at both ends */
	var TEN = [[0, 0.0258], [0.019, 0.0359], [0.0572, 0.0496], [0.0857, 0.0573], [0.1143, 0.0605], [0.1492, 0.058], [0.1842, 0.047], [0.2191, 0.0314], [0.2381, 0.025], [0.254, 0.0228], [0.2762, 0.0238], [0.2985, 0.0266], [0.3207, 0.0306], [0.3429, 0.0323], [0.362, 0.0285], [0.374, 0.019], [0.381, 0]];
	var CAN = [[0, 0.0225], [0.04, 0.026], [0.1, 0.0325], [0.15, 0.036], [0.2, 0.0373], [0.25, 0.036], [0.3, 0.0325], [0.36, 0.026], [0.4, 0.0225], [0.4, 0]];
	function outline(t) { var p = B.TYPES[t].pin; if (p.candle) return CAN; var k = p.h / 0.381, w = k * p.w; return TEN.map(function (q) { return [q[0] * k, q[1] * w]; }); }
	function hull(prof, a, b) { var o = []; prof.forEach(function (q) { if (q[0] < a - 1e-9 || q[0] > b + 1e-9) return; if (q[1] < 1e-6) { o.push(0, q[0], 0); return; } for (var i = 0; i < 14; i++) { var g = i / 14 * Math.PI * 2; o.push(Math.cos(g) * q[1], q[0], Math.sin(g) * q[1]); } }); return new Float32Array(o); }

	function Deck(R, t) {
		var T = B.TYPES[t], L = B.LANE, w = this.w = new R.World({ x: 0, y: -9.81, z: 0 }), fix = w.createRigidBody(R.RigidBodyDesc.fixed());
		this.R = R; this.t = t; w.timestep = 1 / 240; try { w.integrationParameters.numSolverIterations = 6; } catch (e) { /* older build */ }
		function box(hx, hy, hz, x, y, z, fr, e, rot) { var c = R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(fr).setRestitution(e); if (rot) c.setRotation(rot); w.createCollider(c, fix); }
		var end = HEAD + L.deck, g = L.half + L.gutter, a = 9;
		box(L.half, 0.1, (end - a) / 2, 0, -0.1, -(a + end) / 2, 0.28, 0.35);                                       // lane and pin deck
		[-1, 1].forEach(function (s) {
			box(L.gutter / 2, 0.05, (end - a) / 2, s * (L.half + L.gutter / 2), -0.1 - 0.05 + 0.012, -(a + end) / 2, 0.3, 0.2);   // gutter floor
			box(0.05, 0.5, 1.5, s * (g + 0.05), 0.35, -(HEAD + 0.75), 0.35, 0.45);                                   // kickback walls beside the pins
		});
		box(g + 0.1, 0.05, 0.6, 0, -0.3, -(end + 0.6), 0.6, 0.1);                                                    // pit floor
		box(g + 0.1, 0.6, 0.05, 0, 0.3, -(end + 0.95), 0.6, 0.08);                                                   // pit cushion
		this.prof = outline(t); this.pins = []; this.ball = null; this.time = 0; this.hits = []; this.ev = new R.EventQueue(true);
		var p = T.pin, cut = p.candle ? 0.2 : 0.254 * p.h / 0.381, self = this; this.cut = cut;
		this.shapes = [hull(this.prof, 0, cut), hull(this.prof, cut, p.h)];
		this.make = function (x, d) {
			var b = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, 0.0005, -d).setLinearDamping(0.05).setAngularDamping(0.25).setCcdEnabled(true));
			self.shapes.forEach(function (h, i) { w.createCollider(R.ColliderDesc.convexHull(h).setMass(p.m * (i ? (p.candle ? 0.5 : 0.2) : (p.candle ? 0.5 : 0.8))).setFriction(0.32).setRestitution(p.e).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), b); });
			return b;
		};
	}
	/* stand the pins of a mask up (all others are taken away); spots = [[x, d]...] keeps pins where they slid to */
	Deck.prototype.rack = function (mask, spots) {
		var self = this, A = B.TYPES[this.t].at; this.pins.forEach(function (p) { if (p.b) self.w.removeRigidBody(p.b); }); this.dropBall(); this.pins = [];
		A.forEach(function (q, i) { var s = spots && spots[i] || [q[0], HEAD + q[1]]; self.pins.push({ i: i, b: mask & 1 << i ? self.make(s[0], s[1]) : null, x0: s[0], d0: s[1], up: !!(mask & 1 << i), out: false }); });
		for (var k = 0; k < 30; k++) this.w.step(); this.time = 0; this.hits = []; return this;
	};
	Deck.prototype.dropBall = function () { if (this.ball) { this.w.removeRigidBody(this.ball); this.ball = null; } };
	/* hand the ball over from the lane formula: s = state of lib.step (x, d, vx, vd, rx, rd, gut) */
	Deck.prototype.throwBall = function (s) {
		var R = this.R, q = B.TYPES[this.t].ball, y = s.gut ? q.r - 0.086 : q.r; this.dropBall();
		this.ball = this.w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(s.x, y + 0.0005, -s.d).setLinvel(s.vx, 0, -s.vd).setAngvel({ x: -s.rd / q.r, y: 0, z: -s.rx / q.r }).setCcdEnabled(true));
		this.w.createCollider(R.ColliderDesc.ball(q.r).setMass(q.m).setFriction(0.2).setRestitution(0.35).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), this.ball); this.time = 0;
	};
	Deck.prototype.step = function () {
		var self = this; this.w.step(this.ev); this.time += this.w.timestep; this.ev.drainCollisionEvents(function (a, b, on) { if (on) self.hits.push(self.time); });
	};
	function upright(b) { var q = b.rotation(); return 1 - 2 * (q.x * q.x + q.z * q.z); }
	Deck.prototype.isUp = function (p) { if (!p.b) return false; var c = p.b.translation(); return upright(p.b) > 0.86 && c.y > -0.03 && -c.z < HEAD + B.LANE.deck && Math.abs(c.x) < B.LANE.half + 0.02; };
	/* everything at rest (or out of play)? */
	Deck.prototype.quiet = function () {
		var self = this; return this.pins.every(function (p) { if (!p.b) return true; var c = p.b.translation(), v = p.b.linvel(), a = p.b.angvel(); if (c.y < -0.2) return true; var s = Math.hypot(v.x, v.y, v.z) + 0.05 * Math.hypot(a.x, a.y, a.z); return s < (self.isUp(p) ? 0.03 : 0.25); });
	};
	/* bit mask of the pins that stand, and where */
	Deck.prototype.standing = function () { var self = this, m = 0; this.pins.forEach(function (p) { if (self.isUp(p)) m |= 1 << p.i; }); return m; };
	Deck.prototype.spots = function () { return this.pins.map(function (p) { if (!p.b) return null; var c = p.b.translation(); return [c.x, -c.z]; }); };
	/* after a throw: clear the ball and the fallen pins, except the lying wood of candlepins that is still on the lane */
	Deck.prototype.sweep = function (keepWood) {
		var self = this; this.dropBall(); this.pins.forEach(function (p) { if (!p.b) return; var up = self.isUp(p), c = p.b.translation(); if (up || (keepWood && c.y > -0.02 && Math.abs(c.x) < B.LANE.half && -c.z < HEAD + B.LANE.deck)) { p.b.setLinvel({ x: 0, y: 0, z: 0 }, true); p.b.setAngvel({ x: 0, y: 0, z: 0 }, true); p.up = up; } else { self.w.removeRigidBody(p.b); p.b = null; p.up = false; } });
	};
	/* a whole throw without drawing: returns the mask that still stands */
	Deck.prototype.sim = function (th, oil) {
		var s = B.run(this.t, th, oil, HEAD - 0.75), n = 0; this.throwBall(s); while (n++ < 240 * 6) { this.step(); if (n > 300 && n % 24 === 0 && this.quiet()) break; } return this.standing();
	};
	Deck.prototype.free = function () { this.w.free(); this.ev.free(); };
	var api = { create: function (R, t) { return new Deck(R, t); }, outline: outline, HEAD: HEAD };
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MESBowlPins = api;
})(typeof window !== "undefined" ? window : this);

/* MES Bowling: the 3D alley (window.BW3D; three.js through main_js/sport3d.js). Only drawing; bodies come from pins.js.
   three x = right, y = up, z = -d (d = metres from the foul line; the player stands at +z). */
(function () {
	"use strict";
	if (typeof window === "undefined") return;
	var T = null, S3 = null, B = null, L = null, HEAD = 18.288;
	var BALLS = ["#c4232b", "#1f6fd6", "#1f9d55", "#8b3fd1", "#e8590c", "#0b7f8c"];
	var ROOMS = {
		classic: { name: "Classic", bg: "#1b130d", fog: [26, 60], hemi: ["#fff3df", "#6b4a2c", 0.95], sun: ["#ffe9c4", 1.25], wood: ["#d8a765", "#c9924e", "#e2b87c"], deck: "#e3bd86", wall: "#6d4427", carpet: ["#5b2430", "#7a3340", "#d9a441"], mask: ["#7c1f27", "#f4d58a"], neon: null, ceil: "#d9cbb4" },
		cosmic: { name: "Cosmic", bg: "#070414", fog: [26, 64], hemi: ["#8f86ff", "#2a0f4d", 0.75], sun: ["#cfd2ff", 0.65], wood: ["#4c3d86", "#40347a", "#584794"], deck: "#6a58ab", wall: "#160c33", carpet: ["#100726", "#26e0ff", "#ff3fb4"], mask: ["#12062e", "#ff4fc3"], neon: ["#ff3fb4", "#22e0ff"], ceil: "#0c0620" },
		retro: { name: "Retro 60s", bg: "#123236", fog: [26, 62], hemi: ["#f3fff9", "#4c7a74", 1.05], sun: ["#fff6de", 1.15], wood: ["#e0b174", "#d39c59", "#ebc490"], deck: "#ecca97", wall: "#1f8a86", carpet: ["#1c5d63", "#f08a24", "#f6e7c1"], mask: ["#f08a24", "#fff4d6"], neon: ["#7be3d6", "#ffd166"], ceil: "#f1e6cc" }
	};
	function create(el, o) { S3 = window.MESSport3D; B = window.MESBowl; L = B.LANE; return S3.load().then(function (m) { T = m; return new View(el, o); }); }
	function std(c, r, o) { var p = { color: c, roughness: r === undefined ? 0.8 : r }; for (var k in o || {}) p[k] = o[k]; return new T.MeshStandardMaterial(p); }
	function View(el, o) {
		var self = this; this.o = o; this.info = null; this.pins = {}; this.q = null; this.drop = 0;
		this.st = S3.stage(el, { bg: "#1b130d", fog: [26, 60], fov: 32, ease: 4, canOrbit: o.canOrbit, onFree: o.onFree, onFrame: function (dt, now) { o.onFrame(dt, now); self.update(dt, now); } });
		var sc = this.st.scene; this.hemi = new T.HemisphereLight("#fff", "#888", 1); sc.add(this.hemi);
		var s = this.sun = new T.DirectionalLight("#fff", 1.2); s.castShadow = true; s.shadow.mapSize.set(1536, 1536); s.shadow.bias = -0.0006; s.shadow.normalBias = 0.015; var c = s.shadow.camera; c.left = -2.4; c.right = 2.4; c.top = 3.4; c.bottom = -3.4; c.near = 0.5; c.far = 16; sc.add(s); sc.add(s.target);
		this.spot = new T.SpotLight("#ffffff", 34, 9, 0.62, 0.6, 1.6); this.spot.position.set(0, 2.7, -(HEAD - 2.6)); this.spot.target.position.set(0, 0, -(HEAD + 0.5)); sc.add(this.spot); sc.add(this.spot.target);
		this.mirror = new T.Group(); this.mirror.scale.y = -1; sc.add(this.mirror);
		this.setRoom(o.room); this.ballMesh();
	}
	View.prototype.setType = function (t) {
		var self = this; this.t = t; Object.keys(this.pins).forEach(function (k) { self.st.scene.remove(self.pins[k][0]); self.mirror.remove(self.pins[k][1]); }); this.pins = {};
		var prof = window.MESBowlPins.outline(t), fine = new T.CatmullRomCurve3(prof.map(function (p) { return new T.Vector3(p[1], p[0], 0); }), false, "centripetal").getPoints(60).map(function (p) { return new T.Vector2(Math.max(0, p.x), p.y); });
		if (this.pg) this.pg.dispose(); this.pg = new T.LatheGeometry(fine, 28);
		var h = B.TYPES[t].pin.h, bands = t === "candle" ? [[0.36, 0.4], [0.6, 0.64]] : t === "five" ? [[0.3, 0.47]] : [[0.635, 0.66], [0.69, 0.715]];
		var tex = S3.canvasTex(8, 256, function (c) { c.fillStyle = "#fbfaf4"; c.fillRect(0, 0, 8, 256); c.fillStyle = t === "five" ? "#1d1d1f" : "#c9202b"; bands.forEach(function (b) { c.fillRect(0, 256 * (1 - b[1]), 8, 256 * (b[1] - b[0])); }); });
		var pos = this.pg.attributes.position, uv = this.pg.attributes.uv; for (var i = 0; i < pos.count; i++) uv.setXY(i, 0.5, pos.getY(i) / h);
		if (this.pm) this.pm.dispose(); this.pm = new T.MeshStandardMaterial({ map: tex, roughness: 0.22, metalness: 0 }); this.glowPins(); this.ballMesh(); this.sides();
	};
	View.prototype.glowPins = function () { if (!this.pm) return; var g = this.roomId === "cosmic"; this.pm.emissive = new T.Color(g ? "#5a7dff" : "#000000"); this.pm.emissiveIntensity = g ? 0.5 : 0; this.pm.needsUpdate = true; };
	/* pins standing on the neighbour lanes */
	View.prototype.sides = function () {
		if (this.near) this.st.scene.remove(this.near); var A = B.TYPES[this.t].at, m = this.near = new T.InstancedMesh(this.pg, this.pm, A.length * 4), M = new T.Matrix4(), n = 0;
		[-2, -1, 1, 2].forEach(function (k) { A.forEach(function (q) { M.makeTranslation(k * PITCH + q[0], 0, -(HEAD + q[1])); m.setMatrixAt(n++, M); }); }); m.frustumCulled = false; this.st.scene.add(m);
	};
	var PITCH = 1.92;
	View.prototype.ballMesh = function (col) {
		col = col || this.bcol || BALLS[0]; if (this.ball && this.bcol === col && this.bt === this.t) return; this.bcol = col; this.bt = this.t;
		var r = this.t ? B.TYPES[this.t].ball.r : 0.1085, self = this, tex = S3.canvasTex(512, 256, function (c, w, h) {
			c.fillStyle = col; c.fillRect(0, 0, w, h); for (var i = 0; i < 46; i++) { c.strokeStyle = i % 3 ? "rgba(255,255,255,.18)" : "rgba(0,0,0,.28)"; c.lineWidth = 3 + (i * 7) % 15; c.beginPath(); var x = (i * 97) % w, y = (i * 53) % h; c.moveTo(x, y); c.bezierCurveTo(x + 70, y - 60, x + 120, y + 70, x + 210, y + (i % 2 ? 30 : -30)); c.stroke(); }
			if (r > 0.09) { c.fillStyle = "#0a0a0c"; [[250, 96], [274, 96], [262, 128]].forEach(function (p) { c.beginPath(); c.ellipse(p[0], p[1], 6.5, 7.5, 0, 0, 7); c.fill(); }); }
		});
		[this.st.scene, this.mirror].forEach(function (g, i) { var k = i ? "ballM" : "ball"; if (self[k]) g.remove(self[k]); var m = self[k] = new T.Mesh(new T.SphereGeometry(r, 40, 28), new T.MeshStandardMaterial({ map: tex, roughness: 0.12, metalness: 0.05 })); m.castShadow = !i; g.add(m); });
	};
	View.prototype.setRoom = function (id) {
		var R = ROOMS[id] || ROOMS.classic, sc = this.st.scene, g = new T.Group(), i, k; if (!ROOMS[id]) id = "classic";
		if (this.room) { sc.remove(this.room); this.room.traverse(function (m) { if (m.geometry) m.geometry.dispose(); }); } this.room = g; this.roomId = id; sc.add(g); this.glowPins();
		sc.background = new T.Color(R.bg); sc.fog = new T.Fog(R.bg, R.fog[0], R.fog[1]); this.hemi.color.set(R.hemi[0]); this.hemi.groundColor.set(R.hemi[1]); this.hemi.intensity = R.hemi[2]; this.sun.color.set(R.sun[0]); this.sun.intensity = R.sun[1];
		var len = HEAD + L.deck, W = L.half * 2;
		function box(w, h, d, m, x, y, z, sh) { var b = new T.Mesh(new T.BoxGeometry(w, h, d), typeof m === "string" ? std(m) : m); b.position.set(x, y, z); b.receiveShadow = true; b.castShadow = !!sh; g.add(b); return b; }
		function plane(w, h, m, x, y, z, rx) { var p = new T.Mesh(new T.PlaneGeometry(w, h), m); p.position.set(x, y, z); if (rx !== undefined) p.rotation.x = rx; p.receiveShadow = true; g.add(p); return p; }
		function wood(rep) { var t = S3.canvasTex(1024, 1024, function (c, w, h) { var n = 39, bw = w / n; for (var i = 0; i < n; i++) { c.fillStyle = R.wood[(i * 7 + (i >> 1)) % 3]; c.fillRect(i * bw, 0, bw + 1, h); c.globalAlpha = 0.16; for (var q = 0; q < 9; q++) { c.strokeStyle = q % 2 ? "#5b3411" : "#fff4dc"; c.lineWidth = 0.8; c.beginPath(); var x = i * bw + (q * 13 + i * 5) % bw; c.moveTo(x, 0); c.bezierCurveTo(x + 2, h * 0.3, x - 2, h * 0.7, x, h); c.stroke(); } c.globalAlpha = 0.45; c.fillStyle = "rgba(40,20,5,.55)"; c.fillRect(i * bw, 0, 1.2, h); c.globalAlpha = 1; } }); t.wrapT = T.RepeatWrapping; t.repeat.set(1, rep); t.anisotropy = 8; return t; }
		var wt = wood(6), lane = new T.MeshStandardMaterial({ map: wt, roughness: 0.16, metalness: 0.02, transparent: true, opacity: 0.84 }), other = new T.MeshStandardMaterial({ map: wt, roughness: 0.25 });
		var ln = plane(W, len, lane, 0, 0, -len / 2, -Math.PI / 2); ln.renderOrder = 1; plane(W, len, new T.MeshBasicMaterial({ color: R.wood[1] }), 0, -0.75, -len / 2, -Math.PI / 2);
		var gm = std(id === "cosmic" ? "#1a1236" : "#2b2e35", 0.45, { metalness: 0.3 }), dv = std(id === "cosmic" ? "#1c1040" : id === "retro" ? "#e9dcc0" : "#4d2f1a", 0.6);
		for (k = -2; k <= 2; k++) {
			var x0 = k * PITCH; if (k) plane(W, len, other, x0, 0, -len / 2, -Math.PI / 2);
			[-1, 1].forEach(function (s) { box(L.gutter, 0.02, len, gm, x0 + s * (L.half + L.gutter / 2), -0.1, -len / 2); box(0.012, 0.1, len, gm, x0 + s * (L.half + 0.006), -0.052, -len / 2); });
		}
		for (k = -3; k <= 2; k++) { box(PITCH - W - 2 * L.gutter, 0.16, len, dv, (k + 0.5) * PITCH, -0.02, -len / 2); box(PITCH - W - 2 * L.gutter, 1.1, 1.7, dv, (k + 0.5) * PITCH, 0.5, -(HEAD + 0.75)); if (R.neon) { var nb = box(0.03, 0.03, len, new T.MeshBasicMaterial({ color: R.neon[k & 1] }), (k + 0.5) * PITCH, 0.075, -len / 2); nb.castShadow = false; } }
		// marks on the lane: foul line, dots, arrows
		function dec(geo, col, x, d, op) { var m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: col, transparent: true, opacity: op || 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.001, -d); m.renderOrder = 2; g.add(m); }
		var bd = W / 39, ink = id === "cosmic" ? "#7df3ff" : "#3a1d08"; dec(new T.PlaneGeometry(PITCH * 5, 0.03), id === "cosmic" ? "#ff4fc3" : "#111111", 0, 0.0, 1);
		var ar = new T.Shape(); ar.moveTo(-0.017, 0); ar.lineTo(0.017, 0); ar.lineTo(0, 0.15); for (i = -3; i <= 3; i++) dec(new T.ShapeGeometry(ar), ink, i * 5 * bd, 4.75 - Math.abs(i) * 0.3); [-14, -11, -8, -5, -3, 3, 5, 8, 11, 14].forEach(function (b) { dec(new T.CircleGeometry(0.011, 14), ink, b * bd, 2.1); });
		// approach and floor
		var ap = new T.MeshStandardMaterial({ map: wood(1.4), roughness: 0.35 }); ap.map.repeat.set(5, 1.4); ap.map.wrapS = T.RepeatWrapping; plane(PITCH * 5, 4.8, ap, 0, -0.001, 2.4, -Math.PI / 2); for (i = -3; i <= 3; i++) dec(new T.CircleGeometry(0.013, 14), "#2b1505", i * 5 * bd, -0.15), dec(new T.CircleGeometry(0.013, 14), "#2b1505", i * 5 * bd, -3.6);
		var ct = S3.canvasTex(512, 512, function (c, w, h) { c.fillStyle = R.carpet[0]; c.fillRect(0, 0, w, h); for (var i = 0; i < 90; i++) { c.strokeStyle = c.fillStyle = R.carpet[1 + i % 2]; c.lineWidth = 5; var x = (i * 137) % w, y = (i * 211) % h; c.beginPath(); if (i % 3 === 0) { c.arc(x, y, 9 + i % 13, 0, 7); c.stroke(); } else if (i % 3 === 1) { c.moveTo(x, y); c.quadraticCurveTo(x + 25, y - 25, x + 45, y + 8); c.stroke(); } else { c.moveTo(x, y - 9); c.lineTo(x + 9, y + 8); c.lineTo(x - 9, y + 8); c.fill(); } } }); ct.wrapS = ct.wrapT = T.RepeatWrapping; ct.repeat.set(8, 5);
		plane(24, 12, new T.MeshStandardMaterial({ map: ct, roughness: 1, emissive: id === "cosmic" ? "#ffffff" : "#000000", emissiveMap: id === "cosmic" ? ct : null, emissiveIntensity: id === "cosmic" ? 0.4 : 0 }), 0, -0.02, 10.6, -Math.PI / 2);
		// walls, ceiling, lamps
		[-1, 1].forEach(function (s) { var x = s * PITCH * 2.55; box(0.2, 3.6, 34, R.wall, x, 1.7, -3); for (i = 0; i < 7; i++) { if (R.neon) box(0.05, 0.05, 2.3, new T.MeshBasicMaterial({ color: R.neon[i & 1] }), x - s * 0.13, 1.15 + (i & 1) * 0.5, 4 - i * 3.5); else { box(0.06, 1.2, 2.4, "#8a5a35", x - s * 0.12, 1.4, 4 - i * 3.5); } } });
		var ceil = plane(PITCH * 5.2, 34, std(R.ceil, 0.95), 0, 3.5, -3, Math.PI / 2); ceil.receiveShadow = false; for (i = 0; i < 6; i++) for (k = -1; k <= 1; k++) box(id === "cosmic" ? 0.1 : 1.1, 0.05, id === "cosmic" ? 2.6 : 0.3, new T.MeshBasicMaterial({ color: id === "cosmic" ? R.neon[(i + k + 2) & 1] : "#fff7e2" }), k * PITCH * 1.4, 3.45, 2 - i * 3.6);
		// pit and masking unit
		box(PITCH * 5, 1.7, 0.1, "#0b0b0e", 0, 0.5, -(HEAD + 1.95)); box(PITCH * 5, 0.05, 1.3, "#141417", 0, -0.32, -(HEAD + 1.4));
		var mk = S3.canvasTex(2048, 384, function (c, w, h) {
			var gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, R.mask[0]); gr.addColorStop(1, id === "cosmic" ? "#2a0b5e" : R.mask[0]); c.fillStyle = gr; c.fillRect(0, 0, w, h);
			for (var i = 0; i < 9; i++) { c.globalAlpha = 0.2; c.fillStyle = R.mask[1]; c.beginPath(); var cx = w / 2, cy = h * 1.4, a = Math.PI + i * Math.PI / 9; c.moveTo(cx, cy); c.arc(cx, cy, w, a, a + Math.PI / 18); c.fill(); } c.globalAlpha = 1;
			for (i = 0; i < 40; i++) { c.fillStyle = R.mask[1]; c.globalAlpha = 0.65; c.beginPath(); c.arc((i * 389) % w, (i * 151) % h, 2 + i % 4, 0, 7); c.fill(); } c.globalAlpha = 1; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = R.mask[1]; c.font = "italic 800 104px Georgia, serif"; c.fillText("MES Bowl", 440, h / 2 + 6, 420); c.fillText("MES Bowl", w - 440, h / 2 + 6, 420);
		});
		plane(PITCH * 5, 1.75, new T.MeshBasicMaterial({ map: mk }), 0, 1.56, -(HEAD - 0.62)); box(PITCH * 5, 0.06, 0.08, id === "cosmic" ? new T.MeshBasicMaterial({ color: "#22e0ff" }) : "#d9d9de", 0, 0.68, -(HEAD - 0.6));
		this.board = plane(3.3, 1.35, new T.MeshBasicMaterial({ color: "#ffffff" }), 0, 1.58, -(HEAD - 0.66)); this.boardKey = "";
		// ball return with balls
		var rx = PITCH / 2; box(0.42, 0.42, 1.7, dv, rx, 0.2, 1.7, true); box(0.36, 0.05, 1.5, "#202228", rx, 0.43, 1.7); [0, 1, 2, 3].forEach(function (i) { var b = new T.Mesh(new T.SphereGeometry(0.108, 26, 18), std(BALLS[(i + 1) % 6], 0.15)); b.position.set(rx + (i % 2 ? 0.07 : -0.07), 0.55, 1.15 + i * 0.27); b.castShadow = true; g.add(b); });
		// bumpers and the sweep bar
		this.bump = new T.Group(); g.add(this.bump); var self = this; [-1, 1].forEach(function (s) { var b = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, HEAD - 0.6, 14), std(id === "cosmic" ? "#22e0ff" : "#3a8fe0", 0.5)); b.rotation.x = Math.PI / 2; b.position.set(s * (L.half + 0.05), 0.06, -(HEAD - 0.6) / 2); self.bump.add(b); }); this.bump.visible = !!this.bumpOn;
		this.bar = new T.Group(); g.add(this.bar); var bm = std("#d8dbe0", 0.35, { metalness: 0.5 }), br = new T.Mesh(new T.BoxGeometry(W + 0.3, 0.2, 0.05), bm); br.position.y = 0.14; br.castShadow = true; this.bar.add(br); [-1, 1].forEach(function (s) { var a = new T.Mesh(new T.BoxGeometry(0.04, 0.6, 0.04), bm); a.position.set(s * (L.half + 0.14), 0.4, 0); self.bar.add(a); }); this.bar.visible = false;
		this.st.kick();
	};
	View.prototype.setBumpers = function (on) { this.bumpOn = on; this.bump.visible = on; };
	View.prototype.scoreboard = function (b) {
		if (!b || this.boardKey === b.key) return; this.boardKey = b.key; var m = this.board.material; if (m.map) m.map.dispose(); m.map = S3.canvasTex(1024, 418, function (c, w, h) {
			c.fillStyle = "#050a14"; c.fillRect(0, 0, w, h); c.strokeStyle = "#3d5b86"; c.lineWidth = 10; c.strokeRect(5, 5, w - 10, h - 10); c.textBaseline = "middle"; c.textAlign = "center";
			if (b.big) { c.fillStyle = "#ffd43b"; c.font = "800 150px system-ui"; c.fillText(b.big, w / 2, h / 2 - 26, w - 80); if (b.sub) { c.fillStyle = "#cfe0f7"; c.font = "600 54px system-ui"; c.fillText(b.sub, w / 2, h - 70, w - 80); } return; }
			var n = Math.max(2, b.rows.length), rh = Math.min(130, (h - 96) / n); b.rows.forEach(function (r, i) { var y = 30 + rh * (i + 0.5); c.fillStyle = r[2] ? "#fff" : "#9fb3cd"; if (r[2]) { c.fillStyle = "rgba(60,120,220,.35)"; c.fillRect(20, y - rh / 2 + 4, w - 40, rh - 8); c.fillStyle = "#fff"; } c.textAlign = "left"; c.font = "700 " + Math.round(rh * 0.5) + "px system-ui"; c.fillText(r[0], 50, y, w - 330); c.textAlign = "right"; c.font = "800 " + Math.round(rh * 0.7) + "px system-ui"; c.fillText(r[1], w - 50, y); });
			c.textAlign = "center"; c.fillStyle = "#8fc1ff"; c.font = "600 44px system-ui"; c.fillText(b.foot, w / 2, h - 42);
		}); m.needsUpdate = true;
	};
	function ribbon(old, pts, w, mat) {
		var pos = [], idx = []; for (var i = 0; i < pts.length; i++) { var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = -(b[1] - a[1]), l = Math.hypot(dx, dz) || 1, k = w * (0.55 + pts[i][1] / 26); pos.push(pts[i][0] - dz / l * k, 0, -pts[i][1] + dx / l * k, pts[i][0] + dz / l * k, 0, -pts[i][1] - dx / l * k); if (i) idx.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1); }
		var g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); if (old) { old.geometry.dispose(); old.geometry = g; return old; } var m = new T.Mesh(g, mat); m.position.y = 0.002; m.renderOrder = 4; m.frustumCulled = false; return m;
	}
	/* {deck, ball: {x, y, z, q: [x,y,z,w]}, color, path, trail, ph, cam, d (ball distance), bar: 0..1 | null, drop: 0..1 (the new rack comes down), board} */
	View.prototype.show = function (I) { this.info = I; };
	View.prototype.update = function (dt, now) {
		var I = this.info, self = this, sc = this.st.scene; if (!I || !I.deck || !this.pg) return; if (I.color) this.ballMesh(I.color);
		I.deck.pins.forEach(function (p) {
			var m = self.pins[p.i]; if (!m) { m = self.pins[p.i] = [new T.Mesh(self.pg, self.pm), new T.Mesh(self.pg, self.pm)]; m[0].castShadow = true; sc.add(m[0]); self.mirror.add(m[1]); }
			m[0].visible = m[1].visible = !!p.b; if (!p.b) return; var c = p.b.translation(), q = p.b.rotation(), y = c.y + (I.drop ? (1 - Math.pow(1 - I.drop, 2)) * 0.75 : 0); m[0].position.set(c.x, y, c.z); m[1].position.set(c.x, y, c.z); m[0].quaternion.set(q.x, q.y, q.z, q.w); m[1].quaternion.copy(m[0].quaternion); m[1].visible = y > -0.02 && -c.z < HEAD + L.deck;
		});
		var b = I.ball; this.ball.visible = this.ballM.visible = !!b; if (b) { [this.ball, this.ballM].forEach(function (m) { m.position.set(b.x, b.y, b.z); m.quaternion.set(b.q[0], b.q[1], b.q[2], b.q[3]); }); this.ballM.visible = b.z < 0.1 && b.y > 0; }
		function rib(k, pts, w, col, op) { var r = self[k]; if (!pts || pts.length < 2) { if (r) r.visible = false; return; } var key = pts.length + "|" + pts[pts.length - 1].join() + pts[pts.length >> 1].join(); if (!r || r.key !== key) { r = ribbon(r, pts, w, new T.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -8 })); r.key = key; if (!self[k]) { sc.add(r); self[k] = r; } } r.visible = true; }
		rib("rg", I.path, 0.03, "#12b886", 0.75); rib("rt", I.trail, 0.022, "#ffd43b", 0.7);
		this.bar.visible = I.bar !== null && I.bar !== undefined; if (this.bar.visible) { var k = I.bar, z = k < 0.15 ? HEAD - 0.5 : HEAD - 0.5 + (Math.sin(clamp((k - 0.15) / 0.85, 0, 1) * Math.PI)) * 1.5; this.bar.position.set(0, k < 0.15 ? 0.9 * (1 - k / 0.15) : k > 0.9 ? 0.9 * (k - 0.9) / 0.1 : 0, -z); }
		if (I.board) this.scoreboard(I.board);
		var fz = b && b.z > -HEAD + 1 && I.ph === "roll" ? b.z : I.ph === "aim" || I.ph === "swing" ? 0 : -(HEAD + 0.2); this.sun.position.set(-1.6, 5, fz + 2.4); this.sun.target.position.set(0, 0, fz - 0.4); this.camera(I, b);
	};
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
	View.prototype.camera = function (I, b) {
		var v = this.st, c = I.cam, x = b ? b.x : 0, z = b ? b.z : 0, tall = v.w < v.h;
		if (c === "auto") c = I.ph === "aim" || I.ph === "swing" ? "aim" : I.ph === "roll" && z > -(HEAD - 5.5) ? "follow" : "pins";
		if (c === "aim") return v.view([x * 0.55, 1.5, 4.5], [x * 0.15, 0.1, -9], tall ? 27 : 31);
		if (c === "player") return v.view([x * 0.5, 1.62, 3.6], [0, 0.3, -12], 30);
		if (c === "follow") return v.view([x * 0.7, 0.95, z + 2.7], [x * 0.6, -0.05, Math.max(z - 5, -HEAD - 0.3)], 42);
		if (c === "ball") return v.view([x, 0.42, z + 0.75], [x * 0.7, 0.2, z - 5], 58);
		if (c === "pins") return v.view([0.42, 0.98, -(HEAD - 2.75)], [0, 0.06, -(HEAD + 0.35)], tall ? 27 : 33);
		if (c === "top") return v.view([0, I.ph === "aim" || I.ph === "swing" || (I.ph === "roll" && z > -14) ? 3.2 : 2.9, I.ph === "roll" && z > -14 ? z + 0.4 : -(HEAD - 0.5)], [0, 0, I.ph === "roll" && z > -14 ? z - 1.2 : -(HEAD + 0.42)], 44);
		if (c === "side") return v.view([-2.3, 0.75, -(HEAD - 1.9)], [0.1, 0.12, -(HEAD + 0.4)], 34);
	};
	window.BW3D = { create: create, ROOMS: ROOMS, BALLS: BALLS };
})();

/* MES Bowling: the score sheet, the scoring calculator, the step-by-step lessons and the quiz (window.BWCalc; needs MESBowl, no 3D) */
(function () {
	"use strict";
	if (typeof window === "undefined" || typeof document === "undefined" || !window.MESBowl) return;
	var B = window.MESBowl, C = window.BWCalc = {}, K, S, $, esc;
	/* ---------- the score sheet as a table ----------
	   players [{name, rolls}], o: {type, mode, turn, edit: {p, i}, pick: {p, f}, hot: [throw numbers with a bonus], tap: true} */
	C.sheet = function (players, o) {
		var h = '<table class="bw-sh"><thead><tr><th class="bw-nm">Player</th>', f; for (f = 1; f <= 10; f++) h += "<th" + (o.pick && o.pick.f === f - 1 ? ' class="is-pick"' : "") + ">" + f + "</th>"; h += '<th>Total</th></tr></thead><tbody>';
		players.forEach(function (P, pi) {
			var a = B.analyse(o.type, P.rolls, o.mode), nb = o.type === "ten" ? 2 : 3; h += "<tr" + (o.turn === pi ? ' class="is-turn"' : "") + '><th class="bw-nm" scope="row">' + (P.color ? '<i style="background:' + P.color + '"></i>' : "") + esc(P.name) + "</th>";
			for (f = 0; f < 10; f++) {
				var q = a.frames[f], m = q ? B.marks(o.type, q, f, o.mode) : [], n = f === 9 && o.mode !== "now" ? 3 : nb, on = o.turn === pi && a.cur && a.cur.f === f, bx = "";
				for (var b = 0; b < n; b++) {
					var k = b, txt = m[b] === undefined ? "" : m[b], id = q && m[b] !== undefined ? q.i + b : -1; if (f < 9 && q && q.strike && nb === 2) { txt = b === 1 ? "X" : ""; id = b === 1 ? q.i : -1; }
					var cl = (txt === "X" ? "is-x " : txt === "/" ? "is-s " : "") + (o.hot && id >= 0 && o.hot.indexOf(id) >= 0 ? "is-hot " : "") + (o.edit && o.edit.p === pi && o.edit.i === id && id >= 0 ? "is-edit " : "") + (on && a.cur.b === k ? "is-next" : "");
					bx += o.tap && id >= 0 ? '<button type="button" class="' + cl + '" data-p="' + pi + '" data-i="' + id + '" title="Change this throw">' + txt + "</button>" : '<span class="' + cl + '" data-r="' + id + '">' + txt + "</span>";
				}
				h += '<td class="' + (on ? "is-on " : "") + (o.pick && o.pick.p === pi && o.pick.f === f ? "is-pick" : "") + '" data-p="' + pi + '" data-f="' + f + '"><div class="bw-bx">' + bx + '</div><div class="bw-cum">' + (q && q.cum !== null ? q.cum : q && q.done ? "…" : "&nbsp;") + "</div></td>";
			}
			h += '<td class="bw-tot">' + a.total + "</td></tr>";
		});
		return h + "</tbody></table>";
	};
	/* the pins from above as SVG; down = mask of fallen pins */
	C.rack = function (t, down, o) {
		o = o || {}; var A = B.TYPES[t].at, k = 78, ys = A.map(function (p) { return p[1]; }), my = Math.max.apply(null, ys), r = t === "five" ? 17 : 13, W = 120, Ht = my * k * 1.05 + 2 * r + 10, F = B.TYPES[t].val, h = '<svg class="bw-rack" viewBox="0 0 ' + W + " " + Ht.toFixed(0) + '" role="group" aria-label="Pins">';
		A.forEach(function (p, i) { var x = 60 + p[0] * (t === "five" ? 92 : 102), y = r + 5 + (my - p[1]) * k * 1.05, d = !!(down & 1 << i), g = !!((o.gone || 0) & 1 << i); h += '<g class="bw-pin' + (d ? " is-down" : "") + (g ? " is-gone" : "") + '"' + (o.tap && !g ? ' role="button" tabindex="0" aria-pressed="' + d + '" aria-label="Pin ' + (t === "five" ? "worth " + F[i] : i + 1) + '"' : "") + ' data-pin="' + i + '"><circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + r + '"/><text x="' + x.toFixed(1) + '" y="' + (y + 4.4).toFixed(1) + '">' + (t === "five" ? F[i] : i + 1) + "</text></g>"; });
		return h + "</svg>";
	};
	/* typeset one equation (falls back to plain text until MathJax is there) */
	C.tex = function (el, src, n) {
		el.setAttribute("data-src", src); el.textContent = "\\(" + src + "\\)"; var M = window.MathJax;
		if (M && M.typesetPromise && M.startup && M.startup.promise) M.startup.promise.then(function () { if (el.getAttribute("data-src") !== src) return; try { M.typesetClear([el]); } catch (e) { /* first time */ } el.textContent = "\\(" + src + "\\)"; return M.typesetPromise([el]); }).catch(function () { /* plain text stays */ });
		else { el.textContent = src.replace(/\\underbrace\{([^}]*)\}_\{\\text\{([^}]*)\}\}/g, "$1").replace(/\\(?:text|mathbf|boxed)\{([^}]*)\}/g, "$1").replace(/\\qquad|\\quad|\\,|\\;/g, "  ").replace(/\\times/g, "×").replace(/\\Rightarrow/g, "⇒").replace(/[{}\\]/g, ""); if ((n || 0) < 40) setTimeout(function () { if (el.isConnected && el.getAttribute("data-src") === src) C.tex(el, src, (n || 0) + 1); }, 400); }
	};
	function frameTex(t, rolls, f, mode) {
		var tm = B.terms(t, rolls, f, mode), a = B.analyse(t, rolls, mode), q = a.frames[f]; if (!q) return ""; var own = tm.filter(function (x) { return x.own; }).map(function (x) { return x.v; }), bon = tm.filter(function (x) { return x.bonus; }).map(function (x) { return x.v; }), P = B.TYPES[t].total;
		if (mode === "now" && (q.strike || q.spare)) return "\\text{Frame " + (f + 1) + "} = " + (q.strike ? "\\mathbf{30}\\quad\\text{(a strike is always 30)}" : "10 + " + q.r[0] + " = \\mathbf{" + q.score + "}");
		if (f === 9) return "\\text{Frame 10} = " + own.join(" + ") + (q.score !== null ? " = \\mathbf{" + q.score + "}" : " + \\text{?}");
		var left = (q.strike || q.spare) ? "\\underbrace{" + P + "}_{\\text{" + (q.strike ? "strike" : "spare") + "}}" : "\\underbrace{" + own.join(" + ") + "}_{\\text{pins}}", need = q.strike ? 2 : q.spare ? 1 : 0; while (bon.length < need) bon.push("\\text{?}");
		return "\\text{Frame " + (f + 1) + "} = " + left + (need ? " + \\underbrace{" + bon.join(" + ") + "}_{\\text{next " + (need === 2 ? "two throws" : "throw") + "}}" : "") + (q.score !== null ? " = \\mathbf{" + q.score + "}" : "");
	}
	function words(t, rolls, f, mode) {
		var a = B.analyse(t, rolls, mode), q = a.frames[f], P = B.TYPES[t].total; if (!q) return "Nothing thrown in this frame yet.";
		if (f === 9 && mode !== "now") return "The tenth frame: just add its throws. The extra throws after a strike or spare count once, they give no bonus again.";
		if (q.strike) return mode === "now" ? "A strike is worth 30, whatever comes next." : "A strike: " + P + " plus the points of the next two throws" + (q.score === null ? ". Those are not thrown yet, so the frame has to wait." : ".");
		if (q.spare) return mode === "now" ? "A spare: 10 plus the first throw of this same frame." : "A spare: " + P + " plus the points of the next throw" + (q.score === null ? ", which is still to come." : ".");
		if (q.clear) return "All pins are down, but it took three throws: " + P + " points without a bonus."; return q.done ? "An open frame: only the pins that fell." : "This frame is not finished.";
	}
	C.frameTex = frameTex; C.words = words;

	/* ---------- the calculator ---------- */
	C.init = function (kit) {
		K = kit; S = K.S; $ = K.$; esc = K.esc; var c = S.calc; if (!c || !c.pl || !c.pl.length) c = S.calc = { type: "ten", mode: "std", pl: [{ name: "Player 1", rolls: [] }], cur: 0, foul: {} };
		var down = 0, edit = null, pick = null, undo = [];
		// a game that came with the link: #g=ten.std.10-7-3_10-10
		function fromHash() { var m = /[#&]g=([a-z]+)\.(std|now)\.([0-9_-]*)(?:\.([^&]*))?/.exec(location.hash); if (!m || !B.TYPES[m[1]]) return false; var nm = (m[4] ? decodeURIComponent(m[4]).split("|") : []); c.type = m[1]; c.mode = m[1] === "ten" ? m[2] : "std"; c.pl = m[3].split("_").slice(0, 8).map(function (s, i) { var r = []; s.split("-").forEach(function (v) { if (v !== "" && B.legal(c.type, r, +v, c.mode)) r.push(+v); }); return { name: (nm[i] || "Player " + (i + 1)).slice(0, 20), rolls: r }; }); c.cur = 0; return true; }
		function link() { return "https://mes.fm/bowling#g=" + c.type + "." + c.mode + "." + c.pl.map(function (p) { return p.rolls.join("-"); }).join("_") + "." + encodeURIComponent(c.pl.map(function (p) { return p.name.replace(/[|.]/g, " "); }).join("|")).replace(/\./g, "%2E"); }
		function snap() { undo.push(JSON.stringify([c.pl, c.cur])); if (undo.length > 60) undo.shift(); }
		function A(p) { return B.analyse(c.type, c.pl[p === undefined ? c.cur : p].rolls, c.mode); }
		/* what stood before throw i of the current player */
		function before() { var r = c.pl[c.cur].rolls; return B.analyse(c.type, edit ? r.slice(0, edit.i) : r, c.mode).cur; }
		function put(v) {
			var P = c.pl[c.cur], r = P.rolls; if (edit) { var tail = r.slice(edit.i + 1), nr = r.slice(0, edit.i); if (!B.legal(c.type, nr, v, c.mode)) return; snap(); nr.push(v); var cut = 0; tail.forEach(function (x) { if (!cut && B.legal(c.type, nr, x, c.mode)) nr.push(x); else cut++; }); P.rolls = nr; edit = null; if (cut) K.toast(cut + (cut === 1 ? " later throw no longer fits and was" : " later throws no longer fit and were") + " removed."); }
			else {
				if (!B.legal(c.type, r, v, c.mode)) return; snap(); var f0 = A().cur.f; r.push(v); var a = A(); pick = { p: c.cur, f: f0 };
				if (c.pl.length > 1 && (a.over || a.cur.f > f0)) for (var i = 1; i <= c.pl.length; i++) { var n = (c.cur + i) % c.pl.length; if (!A(n).over) { c.cur = n; break; } }
			}
			down = 0; K.save(); draw();
		}
		function draw() {
			var P = c.pl[c.cur], a = A(), cur = before(), T = B.TYPES[c.type], up = cur ? cur.up : 0; $("ctype").querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === c.type)); }); $("cmode").querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === c.mode)); }); $("cmodew").hidden = c.type !== "ten";
			$("csheet").innerHTML = C.sheet(c.pl, { type: c.type, mode: c.mode, turn: c.cur, edit: edit && { p: c.cur, i: edit.i }, pick: pick, hot: pick && c.pl[pick.p] ? B.terms(c.type, c.pl[pick.p].rolls, pick.f, c.mode).filter(function (x) { return x.bonus; }).map(function (x) { return x.i; }) : null, tap: true }); C.follow($("csheet"));
			$("cwho").textContent = edit ? "Change throw " + (edit.b + 1) + " of frame " + (edit.f + 1) + ", " + P.name : cur ? P.name + ": frame " + (cur.f + 1) + ", throw " + (cur.b + 1) : P.name + ": the game is finished";
			// pins that fell earlier in this frame are only known when they were tapped; otherwise the numbers are enough
			var gone = goneMask(cur); $("crack").innerHTML = cur ? C.rack(c.type, down | (gone || 0), { tap: gone !== null, gone: gone || 0 }) : ""; $("crackn").textContent = !cur ? "" : gone === null ? "Use the numbers for this throw: the page does not know which pins fell before." : down ? B.pts(c.type, down) + (c.type === "five" ? " points" + (B.nameOf(c.type, down) ? " (" + B.nameOf(c.type, down) + ")" : "") : " pins") + ". Press Enter." : "Tap the pins that fell, or press a number.";
			var bt = "", vals = B.subsets(c.type).filter(function (v) { return cur && B.legal(c.type, edit ? P.rolls.slice(0, edit.i) : P.rolls, v, c.mode); }), first = cur && up === T.total; vals.forEach(function (v) { var x = v === up; bt += '<button type="button" class="bw-n' + (x ? " bw-n--all" : "") + '" data-v="' + v + '">' + (x ? (first ? "X" : cur.b === 1 || cur.f === 9 ? "/" : v) + "<small>" + (first ? "strike" : cur.b === 1 || (cur.f === 9 && T.balls === 2) ? "spare" : "all") + "</small>" : v === 0 ? "–<small>miss</small>" : v) + "</button>"; }); $("cnums").innerHTML = bt; $("center").hidden = !down; $("center").textContent = "Enter " + B.pts(c.type, down);
			$("cundo").disabled = !undo.length; $("ctotal").innerHTML = '<div class="tu-stat"><b>' + a.total + "</b><span>" + (a.over ? "final score" : "score so far") + '</span></div>' + (a.over ? "" : '<div class="tu-stat"><b>' + a.max + "</b><span>best still possible</span></div>") + stat(a);
			target(); var pk = pick && c.pl[pick.p] && B.analyse(c.type, c.pl[pick.p].rolls, c.mode).frames[pick.f]; $("cexp").hidden = !pk; if (pk) { $("cexpt").textContent = words(c.type, c.pl[pick.p].rolls, pick.f, c.mode); C.tex($("cexpm"), frameTex(c.type, c.pl[pick.p].rolls, pick.f, c.mode)); }
			$("cplayers").innerHTML = c.pl.map(function (p, i) { return '<span class="bw-pl' + (i === c.cur ? " is-on" : "") + '"><button type="button" class="bw-sel" data-sel="' + i + '" aria-pressed="' + (i === c.cur) + '" title="Enter throws for this player">' + (i + 1) + '</button><input class="tu-input" data-name="' + i + '" value="' + esc(p.name) + '" maxlength="20" aria-label="Name of player ' + (i + 1) + '">' + (c.pl.length > 1 ? '<button type="button" class="bw-x" data-del="' + i + '" aria-label="Remove ' + esc(p.name) + '">✕</button>' : "") + "</span>"; }).join("") + (c.pl.length < 8 ? '<button type="button" class="sp-vb" id="bw-cadd">+ Player</button>' : "");
			if (document.activeElement !== $("ctext")) $("ctext").value = text(P.rolls);
		}
		function stat(a) { var x = 0, s = 0, o = 0; a.frames.forEach(function (q) { if (q.strike) x++; else if (q.spare) s++; else if (q.done) o++; }); return '<div class="tu-stat"><b>' + x + "</b><span>strikes</span></div><div class=\"tu-stat\"><b>" + s + "</b><span>spares</span></div><div class=\"tu-stat\"><b>" + o + "</b><span>open frames</span></div>"; }
		function text(r) { var a = B.analyse(c.type, r, c.mode); return a.frames.map(function (q, i) { return B.marks(c.type, q, i, c.mode).join(c.type === "five" ? " " : ""); }).join(c.type === "five" ? " | " : " "); }
		var masks = {};
		function goneMask(cur) { if (!cur || cur.b === 0 || cur.up === B.TYPES[c.type].total) return 0; var P = c.pl[c.cur], n = edit ? edit.i : P.rolls.length, m = 0, k = n - 1, left = B.TYPES[c.type].total - cur.up; while (left > 0 && k >= 0) { var q = masks[key(c.cur, k)]; if (!q || q.v !== P.rolls[k]) return null; m |= q.m; left -= q.v; k--; } return m; }
		function key(p, i) { return p + ":" + i; }
		function target() { var t = parseInt($("cgoal").value, 10), el = $("cneed"); if (!(t > 0)) { el.textContent = ""; return; } var r = c.pl[c.cur].rolls, n = B.need(c.type, r, t, c.mode), nm = c.pl[c.cur].name; el.textContent = n.done ? nm + " already has " + t + "." : !n.ok ? t + " is out of reach: the best possible is " + n.max + "." : n.strikes === 0 && n.first ? "A clear with the next throw is enough." : n.strikes === 0 ? t + " is nearly there: any few pins will do." : (n.first ? "Clear the pins that stand, then " : "") + n.strikes + (n.strikes === 1 ? " strike" : " strikes in a row") + " would be enough, even with nothing after that."; }
		$("ctype").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (!b || b.getAttribute("data-v") === c.type) return; var any = c.pl.some(function (p) { return p.rolls.length; }); if (any && !confirm("Change the game? The scores on this sheet will be cleared.")) return; c.type = b.getAttribute("data-v"); if (c.type !== "ten") c.mode = "std"; c.pl.forEach(function (p) { p.rolls = []; }); clear(); });
		$("cmode").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (!b || b.getAttribute("data-v") === c.mode) return; c.mode = b.getAttribute("data-v"); c.pl.forEach(function (p) { var r = []; p.rolls.forEach(function (v) { if (B.legal(c.type, r, v, c.mode)) r.push(v); }); p.rolls = r; }); edit = null; pick = null; undo = []; K.save(); draw(); });
		function clear() { c.cur = 0; edit = null; pick = null; down = 0; undo = []; masks = {}; K.save(); draw(); }
		$("cnums").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (b) put(+b.getAttribute("data-v")); });
		function tap(e) { var g = e.target.closest("[data-pin]"); if (!g || g.classList.contains("is-gone") || !g.hasAttribute("tabindex")) return; if (e.type === "keydown") { if (e.key !== "Enter" && e.key !== " ") return; e.preventDefault(); } var i = +g.getAttribute("data-pin"); down ^= 1 << i; draw(); var n = $("crack").querySelector('[data-pin="' + i + '"]'); if (n && e.type === "keydown") n.focus(); }
		$("crack").addEventListener("click", tap); $("crack").addEventListener("keydown", tap);
		$("center").addEventListener("click", function () { var v = B.pts(c.type, down), i = edit ? edit.i : c.pl[c.cur].rolls.length; masks[key(c.cur, i)] = { v: v, m: down }; put(v); });
		$("cundo").addEventListener("click", function () { if (edit) { edit = null; draw(); return; } var u = undo.pop(); if (!u) return; u = JSON.parse(u); c.pl = u[0]; c.cur = u[1]; down = 0; pick = null; K.save(); draw(); });
		$("cclear").addEventListener("click", function () { if (c.pl.some(function (p) { return p.rolls.length; })) { snap(); var u = undo; c.pl.forEach(function (p) { p.rolls = []; }); clear(); undo = u; draw(); K.toast("Sheet cleared. Undo brings it back."); } });
		$("csheet").addEventListener("click", function (e) { var b = e.target.closest("button[data-i]"), td = e.target.closest("td[data-f]"); if (b) { var p = +b.getAttribute("data-p"), i = +b.getAttribute("data-i"), a = A(p), f = 0; a.frames.forEach(function (q, n) { if (q.i <= i) f = n; }); c.cur = p; edit = { i: i, f: f, b: i - a.frames[f].i }; pick = { p: p, f: f }; down = 0; draw(); } else if (td) { pick = { p: +td.getAttribute("data-p"), f: +td.getAttribute("data-f") }; draw(); } });
		$("cplayers").addEventListener("click", function (e) { var b; if (e.target.id === "bw-cadd") { c.pl.push({ name: "Player " + (c.pl.length + 1), rolls: [] }); K.save(); draw(); } else if ((b = e.target.closest("[data-sel]"))) { c.cur = +b.getAttribute("data-sel"); edit = null; down = 0; K.save(); draw(); } else if ((b = e.target.closest("[data-del]"))) { var i = +b.getAttribute("data-del"); if (c.pl[i].rolls.length && !confirm("Remove " + c.pl[i].name + " and the score?")) return; snap(); c.pl.splice(i, 1); c.cur = Math.min(c.cur, c.pl.length - 1); masks = {}; edit = null; pick = null; K.save(); draw(); } });
		$("cplayers").addEventListener("change", function (e) { var i = e.target.getAttribute("data-name"); if (i !== null) { c.pl[+i].name = e.target.value.trim() || "Player " + (+i + 1); K.save(); draw(); } });
		$("ctext").addEventListener("change", function () { var p = B.parse(c.type, this.value, c.mode); snap(); c.pl[c.cur].rolls = p.rolls; edit = null; pick = null; down = 0; K.save(); $("ctextm").textContent = p.bad === null ? "" : 'Stopped at "' + p.bad + '": that does not fit there.'; this.blur(); draw(); });
		$("cgoal").addEventListener("input", target); $("clink").addEventListener("click", function () { K.copy(link(), "Link to this score sheet copied."); });
		$("cshare").addEventListener("click", function () { C.share(c.type, c.pl[c.cur].name, c.pl[c.cur].rolls, c.mode, link()); });
		var hs = fromHash(); if (hs) K.save(); draw(); lesson(); quiz(); window.addEventListener("hashchange", function () { if (fromHash()) { clear(); K.show("calc"); } }); C.reload = function () { if (S.calc !== c) { c = S.calc; masks = {}; undo = []; edit = null; pick = null; down = 0; } draw(); }; return hs;
	};
	/* keep the frame that is played in sight (phones: the sheet scrolls sideways) */
	C.follow = function (box) { var t = box.querySelector(".is-turn .is-on") || null; if (t && box.scrollWidth > box.clientWidth + 4) box.scrollLeft = Math.max(0, t.offsetLeft - box.clientWidth / 2); };
	C.share = function (t, name, rolls, mode, nl) {
		var a = B.analyse(t, rolls, mode), x = a.frames.filter(function (q) { return q.strike; }).length, s = a.frames.filter(function (q) { return q.spare; }).length, T = B.TYPES[t]; if (!window.MESScoreShare) { K.copy(a.total + " in " + T.name + " bowling: https://mes.fm/bowling", "Score copied."); return; }
		MESScoreShare.open({ game: "bowling", name: "MES Bowling", accent: "#b0232f", icon: "/bowling/img/logo.png", tag: "bowling", url: "https://mes.fm/bowling", title: String(a.total), sub: T.name + (a.over ? ", full game" : ", so far") + (nl ? ", no path line" : ""), stats: [["Strikes", x], ["Spares", s], ["Best possible", T.max]], text: "🎳 " + a.total + " in " + T.name + " bowling with " + x + (x === 1 ? " strike" : " strikes") + " and " + s + (s === 1 ? " spare" : " spares") + (nl ? ", without the path line!" : "!"),
			board: { w: 5, h: 5, draw: function (g) { g.fillStyle = "#d8a765"; g.fillRect(0, 0, 5, 5); for (var i = 0; i < 13; i++) { g.fillStyle = i % 2 ? "#c9924e" : "#e2b87c"; g.fillRect(i * 0.385, 0, 0.385, 5); } T.at.forEach(function (p) { var X = 2.5 + p[0] * 3.6, Y = 2.7 - p[1] * 2.6; g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.ellipse(X + 0.07, Y + 0.05, 0.3, 0.3, 0, 0, 7); g.fill(); g.fillStyle = "#fffdf6"; g.beginPath(); g.arc(X, Y, 0.29, 0, 7); g.fill(); g.strokeStyle = "#c9202b"; g.lineWidth = 0.07; g.beginPath(); g.arc(X, Y, 0.17, 0, 7); g.stroke(); }); g.fillStyle = "#b0232f"; g.beginPath(); g.arc(2.95, 4.05, 0.52, 0, 7); g.fill(); g.fillStyle = "#111"; [[2.85, 3.85], [3.05, 3.85], [2.95, 4.07]].forEach(function (p) { g.beginPath(); g.arc(p[0], p[1], 0.06, 0, 7); g.fill(); }); } } });
	};

	/* ---------- lessons: every step = the throws so far, the frame it is about and what to say ---------- */
	var L = {
		ten: { name: "Ten-pin", intro: "The game most people know. The example is the one from the MES video.", s: [
			["", 0, "The game", "Ten pins, ten frames. In every frame you have <b>two throws</b> to knock down all ten pins. Your score is the sum of the ten frames."],
			["X", 0, "Frame 1: a strike", "All ten pins fall with the first throw. That is a <b>strike</b>, written <b>X</b>. The frame is over at once. A strike is worth 10 <b>plus your next two throws</b>, so its score has to wait."],
			["X X", 0, "Frame 2: another strike", "The first of the two bonus throws is another 10. One more throw is needed before frame 1 can be written down."],
			["X X 7", 0, "Frame 3, first throw: 7", "Now frame 1 is complete: 10 for the strike, plus the next two throws, 10 and 7."],
			["X X 7/", 1, "Frame 3, second throw: the other 3", "All ten pins in two throws is a <b>spare</b>, written <b>/</b>. It also completes frame 2: 10 plus the next two throws, 7 and 3. Add it to frame 1: 27 + 20 = 47."],
			["X X 7/ 5", 2, "Frame 4, first throw: 5", "A spare is worth 10 <b>plus your next one throw</b>. So frame 3 is 10 + 5 = 15, and the running total is 62."],
			["X X 7/ 52", 3, "Frame 4, second throw: 2", "Three pins are left standing: an <b>open frame</b>. No bonus, only the 7 pins that fell. Total 69."],
			["X X 7/ 52 9- 8/ X 71 X XX7", 9, "Frame 10 is special", "A strike in the tenth frame gives <b>two extra throws</b>, a spare gives <b>one</b>. They only complete the tenth frame and are counted once: 10 + 10 + 7 = 27. The most you can get here is 30."],
			["XXXXXXXXXXXX", 9, "The perfect game", "Twelve strikes in a row: every frame is worth 10 + 10 + 10 = 30, and ten frames make <b>300</b>."] ] },
		five: { name: "Five-pin", intro: "The Canadian game with a small ball without holes, three throws a frame, and pins with different values.", s: [
			["", 0, "The game", "Five pins stand in a V. The head pin is worth <b>5</b>, the next two <b>3</b> each, the outside pins <b>2</b> each: together <b>15</b>. You have up to <b>three throws</b> in each of the ten frames."],
			["X", 0, "Frame 1: a strike", "All five pins with the first throw. A strike is worth 15 <b>plus your next two throws</b>."],
			["X 3", 0, "Frame 2, first throw: 3", "One of the 3-pins falls. That is the first bonus throw for frame 1."],
			["X 3 /", 0, "Frame 2, second throw: a spare", "The other pins, worth 12, fall with the second throw: a <b>spare</b>. Frame 1 is complete now: 15 + 3 + 12 = 30."],
			["X 3 / 5", 1, "Frame 3, first throw: 5", "Only the head pin falls. A spare is worth 15 <b>plus the next one throw</b>: 15 + 5 = 20, total 50."],
			["X 3 / 5 3 4", 2, "Frame 3: three throws", "5, 3 and then 4 (both 2-pins). A 3-pin is still standing, so the frame is worth just its points: 12. Total 62."],
			["X 3 / 5 3 4 8 5 2", 3, "Clearing with the third ball is no spare", "8, 5 and 2 make 15, but it took three throws. You get the <b>15 points and no bonus</b>."],
			["X 3 / 5 3 4 8 5 2 X 13 / 10 3 2 X 8 / X 5 /", 9, "Frame 10", "Always three throws. After a strike or spare the pins are set up again. The throws are simply added: 15 + 5 + 10 = 30."],
			["X X X X X X X X X X X X", 9, "The perfect game", "Every frame is worth 15 + 15 + 15 = 45. Ten frames: <b>450</b>."] ] },
		candle: { name: "Candlepin and duckpin", intro: "Small balls, three throws a frame, ten pins. Strikes and spares work as in ten-pin.", s: [
			["", 0, "The game", "Both games use a small ball you hold in your palm and give you <b>three throws</b> a frame. <b>Candlepins</b> are tall and thin, and the fallen ones <b>stay on the lane</b>: you may use them. <b>Duckpins</b> are short and fat, and fallen pins are cleared away."],
			["4", 0, "First throw: 4", "Four pins down, six to go."],
			["4 3", 0, "Second throw: 3", "Seven down. A spare is no longer possible: that needs all ten in two throws."],
			["4 3 3", 0, "Third throw: the last 3", "All ten, but with three throws: worth <b>10, without a bonus</b>. It is called a ten."],
			["4 3 3 5/", 1, "Frame 2: a spare", "All ten with two throws. It is worth 10 plus the next throw."],
			["4 3 3 5/ X", 1, "Frame 3: a strike", "Rare with these small balls. Frame 2 gets the bonus: 10 + 10 = 20. The strike itself waits for two throws."],
			["4 3 3 5/ X 423", 2, "Frame 4", "4 and 2 are the two bonus throws: 10 + 6 = 16."] ] },
		now: { name: "Current-frame", intro: "The simple ten-pin scoring used in some international events: no waiting for later throws.", s: [
			["", 0, "No bonus throws", "Every frame is complete on its own, so everybody can follow the score."],
			["X", 0, "A strike is 30", "Always, whatever you throw next."],
			["X 7/", 1, "A spare is 10 plus its first throw", "7 and then a spare: 10 + 7 = 17. The harder you hit with the first ball, the more the spare is worth."],
			["X 7/ 52", 2, "An open frame is just the pins", "5 + 2 = 7."],
			["X 7/ 52 XXXXXXX", 9, "No extra throws", "The tenth frame is a frame like all others. Ten strikes make 300."] ] }
	};
	function lesson() {
		var g = S.les && L[S.les] ? S.les : "ten", n = 0;
		function T0() { return g === "now" ? "ten" : g; } function M() { return g === "now" ? "now" : "std"; }
		function draw() {
			var l = L[g], s = l.s[n], r = B.parse(T0(), s[0], M()).rolls, a = B.analyse(T0(), r, M()); $("ltype").querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === g)); }); $("lintro").textContent = l.intro;
			$("lt").textContent = s[2]; $("lx").innerHTML = s[3]; $("lsheet").innerHTML = C.sheet([{ name: "You", rolls: r }], { type: T0(), mode: M(), pick: r.length ? { p: 0, f: s[1] } : null, hot: r.length ? B.terms(T0(), r, s[1], M()).filter(function (x) { return x.bonus; }).map(function (x) { return x.i; }) : null });
			var v = r.length ? r[r.length - 1] : 0, eq = $("leq"); eq.hidden = !r.length; if (r.length) { var tx = frameTex(T0(), r, s[1], M()), q = a.frames[s[1]], pv = s[1] && a.frames[s[1] - 1].cum; if (q && q.cum !== null && s[1]) tx += "\\qquad \\text{total } " + pv + " + " + q.score + " = \\mathbf{" + q.cum + "}"; C.tex(eq, tx); }
			$("lpins").innerHTML = C.rack(T0(), pinsOf(T0(), r, a, M())); $("lcount").textContent = "Step " + (n + 1) + " of " + l.s.length; $("lprev").disabled = n === 0; $("lnext").disabled = n === l.s.length - 1; $("lnext").textContent = n === l.s.length - 1 ? "That is all!" : "Next ▶"; arrows(a.frames[s[1]], s[1]);
		}
		/* arrows from the bonus throws to the frame that gets them */
		function arrows(q, f) {
			var sv = $("larr"), box = $("lsheet"), h = ""; sv.innerHTML = ""; if (!q || !q.bonus.length) return; var o = box.getBoundingClientRect(), cell = box.querySelector('td[data-f="' + f + '"] .bw-cum'); if (!cell || !o.width) return; var c = cell.getBoundingClientRect(), W = box.scrollWidth; sv.setAttribute("viewBox", "0 0 " + W + " 34"); sv.style.width = W + "px"; $("larw").scrollLeft = box.scrollLeft; var x0 = c.left - o.left + c.width / 2 + box.scrollLeft;
			q.bonus.forEach(function (i, k) { var el = box.querySelector('[data-r="' + i + '"]'); if (!el) return; var r = el.getBoundingClientRect(), x = r.left - o.left + r.width / 2 + box.scrollLeft; h += '<path d="M' + x.toFixed(0) + " 2 C " + x.toFixed(0) + " " + (24 + k * 8) + ", " + (x0 + k * 5).toFixed(0) + " " + (24 + k * 8) + ", " + (x0 + k * 5).toFixed(0) + ' 7"/><path class="bw-ah" d="M' + (x0 + k * 5 - 5).toFixed(0) + " 10 l5 -8 l5 8z\"/>"; }); sv.innerHTML = h;
		}
		$("lsheet").addEventListener("scroll", function () { $("larw").scrollLeft = this.scrollLeft; });
		$("ltype").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (b) { g = S.les = b.getAttribute("data-v"); n = 0; K.save(); draw(); } }); $("lprev").addEventListener("click", function () { if (n) { n--; draw(); } }); $("lnext").addEventListener("click", function () { if (n < L[g].s.length - 1) { n++; draw(); } }); window.addEventListener("resize", function () { if (!$("p-learn").hidden) draw(); });
		C.lesson = draw; C.lessons = L; C.goto = function (t, i) { g = t; n = i; draw(); }; draw();
	}
	/* a likely picture of the pins after the last throw: fill the wanted points with pins from the front */
	function pinsOf(t, r, a, mode) { if (!r.length) return 0; var T = B.TYPES[t], q = a.frames[a.frames.length - 1], up = T.total, pt = T.total; q.r.forEach(function (v) { up -= v; pt = up; if (up === 0) up = T.total; }); if (pt === 0) return B.full(t); var want = T.total - pt, m; for (m = 1; m < B.full(t); m++) if (B.pts(t, m) === want && (t !== "five" ? true : want !== 5 || m === 4)) return m; return 0; }

	/* ---------- quiz: score a random game ---------- */
	function quiz() {
		var g = "ten", rolls, f, ans, right = 0, asked = 0;
		function next() {
			g = S.les === "five" || S.les === "candle" ? S.les : "ten"; var a, n = 2 + Math.floor(Math.random() * 4); rolls = []; do { a = B.analyse(g, rolls); if (!a.over && a.frames.length >= n && a.frames[n - 1].cum !== null) break; if (a.over) break; var c = B.subsets(g).filter(function (v) { return v !== 0 && B.legal(g, rolls, v); }); rolls.push(Math.random() < 0.42 ? a.cur.up : c[Math.floor(Math.random() * c.length)]); } while (true); f = n - 1; ans = a.frames[f].cum; asked++;
			$("qsheet").innerHTML = C.sheet([{ name: "?", rolls: rolls }], { type: g, pick: { p: 0, f: f } }).replace(/<div class="bw-cum">[^<]*<\/div>/g, '<div class="bw-cum">?</div>').replace(/<td class="bw-tot">\d+/, '<td class="bw-tot">?'); $("qt").textContent = B.TYPES[g].name + ": what is the running total after frame " + (f + 1) + "?"; $("qin").value = ""; $("qm").textContent = ""; $("qeq").hidden = true;
		}
		function check() { var v = parseInt($("qin").value, 10); if (isNaN(v)) return; var good = v === ans, a = B.analyse(g, rolls); if (good) right++; $("qm").textContent = good ? "Right! ⭐ " + right + " so far." : "Not quite. It is " + ans + "."; $("qsheet").innerHTML = C.sheet([{ name: "", rolls: rolls }], { type: g, pick: { p: 0, f: f } }); $("qeq").hidden = false; C.tex($("qeq"), a.frames.slice(0, f + 1).map(function (q) { return q.score; }).join(" + ") + " = \\mathbf{" + ans + "}"); }
		$("qgo").addEventListener("click", check); $("qin").addEventListener("keydown", function (e) { if (e.key === "Enter") check(); }); $("qnext").addEventListener("click", next); next(); C.quiz = function () { return { ans: ans, rolls: rolls, f: f }; }; C.quizNext = next;
	}
})();

/* MES Bowling (mes.fm/bowling): the game. lib.js = rules + ball motion, pins.js = pin physics (Rapier), view3d.js = drawing, calc.js = calculator, lessons, quiz. */
(function () {
	"use strict";
	if (typeof document === "undefined" || !document.getElementById("bw") || !window.MESSport) return;
	var B = window.MESBowl, P3 = window.MESBowlPins, HEAD = B.LANE.len, clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
	var K = window.MESSport.kit("bw", "mes-bowling:v1", { type: "ten", mode: "game", opp: "cpu", lv: "medium", score: "std", hand: 1, rel: "time", guide: "full", noline: false, oil: "house", bump: false, room: "classic", cam: "auto", speed: 1, friends: ["Player 1", "Player 2"], stats: {}, thr: {} }), S = K.S, $ = K.$, esc = K.esc;
	var COL = ["#c4232b", "#1f6fd6", "#1f9d55", "#8b3fd1"], R = null, deck = null, brain = null, v3 = null, ph = "load", tm = 0;
	var G = null, cur = 0, up = 0, thr = null, tx = 0, path = null, trail = null, ball = null, q = [0, 0, 0, 1], acc = 0, swing = 0, off = 0, before = 0, spots = null, bar = null, drop = 0, msg = null, leave = 0, spare = null, prac = null, rollS = null, hitN = 0;

	/* ---------- a game ---------- */
	function newGame() {
		clearTimeout(tm); K.hideBanner(); msg = null; bar = null; trail = null; ball = null;
		if (S.mode === "game") {
			var n = S.opp === "solo" ? ["You"] : S.opp === "cpu" ? ["You", "Computer"] : S.friends.slice(0, 4); G = { t: S.type, mode: S.type === "ten" ? S.score : "std", pl: n.map(function (x, i) { return { name: x, rolls: [], cpu: S.opp === "cpu" && i === 1, color: COL[i] }; }), over: false, nl: !!S.noline }; cur = 0; spare = null;
		} else if (S.mode === "spares") { spare = { n: 0, ok: 0, list: leaves(S.type), res: [] }; G = null; } else { G = null; prac = prac && prac.t === S.type ? prac : { t: S.type, mask: B.full(S.type), last: "" }; }
		sync(); if (!deck || deck.t !== S.type) { if (!R) return render(); if (deck) deck.free(); if (brain) brain.free(); deck = P3.create(R, S.type); brain = P3.create(R, S.type); if (v3) v3.setType(S.type); }
		turn(true);
	}
	/* the ten leaves of the spare challenge, easy to hard */
	function leaves(t) { var m = function (l) { return l.reduce(function (a, i) { return a | 1 << (i - 1); }, 0); }; return (t === "five" ? [[3], [2], [4], [1], [5], [4, 5], [1, 2], [2, 3], [1, 5], [2, 4]] : [[5], [3], [10], [7], [2, 4, 5], [3, 6, 10], [1, 2, 4], [2, 8], [3, 10], t === "ten" ? [5, 7] : [2, 7]]).map(m); }
	function an(i) { return B.analyse(G.t, G.pl[i].rolls, G.mode); }
	/* the path line (before the throw) and the trail (behind the ball); a game can be played without them (G.nl) */
	function locked() { return !!(G && G.nl); }
	function lineOn() { return !locked() && S.guide !== "off"; }
	function toggleLine() { if (locked()) { K.toast("This game is played without the path line."); return; } if (S.guide === "off") S.guide = S.guide0 || "full"; else { S.guide0 = S.guide; S.guide = "off"; } K.save(); $("guide").value = S.guide; render(); }
	function finished(i) { return an(i).over; }
	/* get ready for the next throw; fresh = new rack */
	function turn(fresh) {
		var full = B.full(S.type), mask = full; ball = null; trail = null; msg = null; K.hideBanner();
		if (spare) mask = spare.list[spare.n]; if (S.mode === "practice") mask = prac.mask;
		if (fresh) { deck.rack(mask, B.TYPES[S.type].at.map(function (p) { return [p[0] + (Math.random() - 0.5) * 0.005, HEAD + p[1] + (Math.random() - 0.5) * 0.005]; })); drop = 1; spots = null; } up = fresh ? mask : deck.standing(); before = up; bar = null; off = 0; swing = 0;
		thr = Object.assign(B.normal(S.type, S.hand), S.thr[S.type] || {}); if (thr.hand !== S.hand) { thr = B.normal(S.type, S.hand); }
		tx = up === full ? B.targets(S.type, up, S.hand)[0] : bestCover(up); solve(); ph = "aim"; render();
		if (isCpu()) { ph = "think"; render(); think(); }
	}
	function isCpu() { return !!(G && G.pl[cur].cpu); }
	function bestCover(m) { var b = 0, bn = -1; B.targets(S.type, m, S.hand).forEach(function (x) { var n = B.covers(S.type, m, x) - Math.abs(x) * 0.01; if (n > bn) { bn = n; b = x; } }); return b; }
	/* find the angle for the wanted arrival point */
	function solve() { var a = B.aim(S.type, thr, S.oil, tx, HEAD); if (a === null) { var p = B.plan(S.type, thr, S.oil, tx, HEAD); thr.x = p.x; thr.rpm = p.rpm; thr.a = p.a; } else thr.a = a; path = B.run(S.type, thr, S.oil, HEAD, true).path; }
	function keep() { S.thr[S.type] = { x: thr.x, v: thr.v, rpm: thr.rpm, ax: thr.ax, hand: S.hand }; K.save(); }

	/* the computer: the pocket on a full rack; for spares it tries a few lines in its head (a second pin deck) */
	function think() {
		var lv = B.LEVELS[S.lv], g = G.pl[cur].rolls.length, rnd = B.rng(Math.random()), full = B.full(S.type), hand = 1, base = B.normal(S.type, hand), t0 = deck.spots(), L = B.targets(S.type, up, hand), best = L[0], bn = -1, i = 0;
		if (up !== full) L = L.filter(function (x) { return B.covers(S.type, up, x) > 0; }).sort(function (a, b) { return B.covers(S.type, up, b) - B.covers(S.type, up, a); }).slice(0, S.lv === "easy" ? 2 : S.lv === "medium" ? 4 : 7);
		function done() { if (ph !== "think") return; thr = B.plan(S.type, base, S.oil, clamp(best + B.gauss(rnd) * lv.sd, -0.5, 0.5), HEAD); thr.v += B.gauss(rnd) * lv.sv; thr.a += 0; tx = best; path = null; ph = "wind"; render(); tm = setTimeout(function () { if (ph === "wind") launch(); }, 500); }
		if (up === full || L.length < 2) { best = L[0]; tm = setTimeout(done, 700); return; }
		(function one() { if (ph !== "think") return; if (i >= L.length) return done(); var x = L[i++], p = B.plan(S.type, base, S.oil, x, HEAD); brain.rack(up, t0); var left = brain.sim(p, S.oil), n = B.pts(S.type, up) - B.pts(S.type, left & up); if (n > bn) { bn = n; best = x; } tm = setTimeout(one, 20); })();
	}

	/* ---------- throwing ---------- */
	function press() { if (ph === "aim") { if (S.rel === "time") { ph = "swing"; swing = 0; render(); } else { off = 0; launch(); } } else if (ph === "swing") { off = needle(); launch(); } }
	function needle() { return Math.sin(swing * 3.4 + Math.PI * 1.5) ; }
	function launch() {
		var t = Object.assign({}, thr); if (!isCpu()) { keep(); t.a += off * (Math.abs(off) < 0.06 ? 0 : 1) * 0.0125 + B.gauss(Math.random) * (S.rel === "time" ? 0.001 : 0.0007); t.v += B.gauss(Math.random) * 0.05; /* nobody throws the same ball twice */ }
		rollS = B.start(S.type, t); ball = { x: t.x, y: B.TYPES[S.type].ball.r, z: 0, q: [0, 0, 0, 1] }; q = [0, 0, 0, 1]; trail = [[t.x, 0]]; acc = 0; hitN = 0; ph = "roll"; K.sound.noise(0.18, "lowpass", 220, 70, 1, 0.5, 0.005); render();
	}
	var rumble = K.sound.loop("lowpass", 0.7);
	function turnBy(wx, wy, wz, dt) { var w = Math.hypot(wx, wy, wz); if (w < 1e-6) return; var h = w * dt / 2, s = Math.sin(h) / w, a = [wx * s, wy * s, wz * s, Math.cos(h)], b = q; q = [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
	/* a few seconds of the pin deck */
	function deckSteps(dt) { acc += dt; var n = 0; while (acc >= 1 / 240 && n++ < 60) { acc -= 1 / 240; deck.step(); } if (n >= 60) acc = 0; }
	function advance(dt) {
		if (ph === "roll") {
			var r = B.TYPES[S.type].ball.r, t = dt; while (t > 0 && rollS.d < HEAD - 0.75) { var h = Math.min(0.004, t); if (S.bump && !rollS.gut && Math.abs(rollS.x) > B.LANE.half - r * 0.4 && rollS.x * rollS.vx > 0) { rollS.vx *= -0.75; rollS.rx *= -0.4; K.sound.noise(0.09, "lowpass", 500, 200, 1, 0.25, 0.004); } var g0 = rollS.gut; B.step(S.type, rollS, S.oil, h); if (rollS.gut && !g0) K.sound.noise(0.3, "lowpass", 300, 90, 1, 0.5, 0.01); turnBy(-rollS.rd / r, 0, -rollS.rx / r, h); t -= h; }
			ball = { x: rollS.x, y: rollS.gut ? Math.max(r - 0.086, r - Math.max(0, Math.abs(rollS.x) - B.LANE.half) * 0.9) : r, z: -rollS.d, q: q }; if (trail && rollS.d - trail[trail.length - 1][1] > 0.35) trail.push([rollS.x, rollS.d]);
			rumble(0.07 + Math.min(0.12, rollS.vd * 0.012), 90 + rollS.vd * 14); if (rollS.d >= HEAD - 0.75) { deck.throwBall(rollS); ph = "hit"; acc = 0; deck.hits = []; render(); }
		} else if (ph === "hit" || ph === "after") {
			deckSteps(dt); if (deck.ball) { var c = deck.ball.translation(), o = deck.ball.rotation(); ball = { x: c.x, y: c.y, z: c.z, q: [o.x, o.y, o.z, o.w] }; if (c.y < -0.12) rumble(0); }
			var nh = deck.hits.length; if (nh > hitN) { var k = Math.min(6, nh - hitN); if (deck.time < 2.2) for (var i = 0; i < k; i++) { K.sound.noise(0.07, "bandpass", 1500 + Math.random() * 1200, 700, 2.2, 0.3, 0.001, i * 0.012); K.sound.tone(0.06, "triangle", 900 + Math.random() * 700, 420, 0.05, i * 0.012); } hitN = nh; }
			if (ph === "hit" && deck.time > 1.7 && (deck.quiet() || deck.time > 6)) result();
		}
	}
	function result() {
		rumble(0); var left = deck.standing() & before, fell = before & ~left, pt = B.pts(S.type, fell), full = B.full(S.type), txt, sub = "", good = false; ph = "after"; up = left;
		if (spare) {
			var ok = left === 0; spare.res.push(ok); if (ok) spare.ok++; txt = ok ? "Spare!" : "Missed"; good = ok;
		} else if (S.mode === "practice") { txt = left === 0 ? (before === full ? "Strike!" : "Cleared!") : name(fell, pt, left); good = left === 0; prac.last = txt; }
		else {
			var P = G.pl[cur], a0 = an(cur), f = a0.cur.f, b = a0.cur.b, fresh = a0.cur.up === B.TYPES[S.type].total; P.rolls.push(pt); var a = an(cur), Q = a.frames[f];
			if (left === 0) { txt = fresh ? "Strike!" : b === 1 || (f === 9 && Q.r.length === 3 && Q.strike) ? "Spare!" : "All down"; good = true; var row = streak(P.rolls, a); if (fresh && row > 1) sub = ["", "", "Double", "Turkey", "Four in a row", "Five in a row", "Six in a row"][row] || row + " in a row"; } else txt = name(fell, pt, left);
			if (!P.cpu && good) stat(fresh ? "x" : "s");
		}
		if (pt === 0) { txt = rollS && rollS.gut ? "Gutter ball" : "Miss"; K.sound.tone(0.5, "sawtooth", 220, 110, 0.05); }
		if (good && !isCpu()) { K.sound.cheer(before === full ? 1.1 : 0.6); }
		msg = { big: txt, sub: sub }; K.banner('<span class="sp-bigt">' + esc(txt) + "</span>" + (sub ? "<br>" + esc(sub) : "")); render(); bar = 0; tm = setTimeout(next, 1500 / Math.max(1, S.speed));
	}
	function name(fell, pt, left) { var s = B.nameOf(S.type, fell); if (S.type === "five") return pt + (s ? ": " + s : ""); if (before === B.full(S.type) && B.isSplit(S.type, left)) return pt + ", split " + B.list(left).join("-"); return pt === 0 ? "Miss" : pt === 1 ? "1 pin" : pt + " pins"; }
	function streak(r, a) { var n = 0, t = B.TYPES[S.type].total; a.frames.forEach(function (Q) { var u = t; Q.r.forEach(function (v) { if (u === t && v === t) n++; else { n = 0; } u -= v; if (u === 0) u = t; }); }); return n; }
	function next() {
		if (ph !== "after") return; K.hideBanner(); msg = null; ball = null; trail = null;
		if (spare) { deck.sweep(false); spare.n++; if (spare.n >= spare.list.length) return overSpares(); return turn(true); }
		if (S.mode === "practice") return turn(true);
		var a = an(cur), fresh = a.over || a.cur.b === 0 || a.cur.up === B.TYPES[S.type].total; deck.sweep(!fresh && B.TYPES[S.type].dead);
		if (finished(cur) || a.cur.b === 0) { var n = G.pl.length, i; for (i = 1; i <= n; i++) { var k = (cur + i) % n; if (!finished(k)) { cur = k; break; } } if (i > n) return over(); fresh = true; }
		turn(fresh);
	}
	function stat(k) { var s = S.stats[S.type] = S.stats[S.type] || { n: 0, best: 0, sum: 0, x: 0, s: 0, last: [] }; s[k]++; K.save(); }
	function over() {
		ph = "over"; G.over = true; var tot = G.pl.map(function (p, i) { return an(i).total; }), mx = Math.max.apply(null, tot), w = G.pl.filter(function (p, i) { return tot[i] === mx; }), me = !G.pl[0].cpu && S.opp !== "local", txt; before = 0;
		if (me) { var s = S.stats[S.type] = S.stats[S.type] || { n: 0, best: 0, sum: 0, x: 0, s: 0, last: [] }, rec = tot[0] > s.best; s.n++; s.sum += tot[0]; s.best = Math.max(s.best, tot[0]); s.last = s.last.concat([tot[0]]).slice(-30); if (G.nl) { s.hn = (s.hn || 0) + 1; s.hb = Math.max(s.hb || 0, tot[0]); } if (S.opp === "cpu") { s.w = s.w || {}; var z = s.w[S.lv] = s.w[S.lv] || [0, 0]; if (tot[0] !== tot[1]) z[tot[0] > tot[1] ? 0 : 1]++; } K.save(); }
		txt = S.opp === "solo" ? tot[0] : w.length > 1 ? "A draw: " + mx : (w[0].name === "You" ? "You win " : w[0].name + (w[0].cpu ? " wins " : " wins ")) + tot.slice().sort(function (a, b) { return b - a; }).join(" – ");
		msg = { big: String(S.opp === "solo" ? mx : txt), sub: G.nl ? "without the path line" : "" }; if (S.opp !== "cpu" || w[0] === G.pl[0]) K.sound.cheer(1.2); render();
		K.banner('<span class="sp-bigt">' + esc(txt) + "</span>" + (rec && s.n > 1 ? "<br><b>Your best " + B.TYPES[S.type].name.toLowerCase() + " game!</b>" : "") + (G.nl ? "<br>Played without the path line (harder)" : ""), [{ t: "Play again ↺", fn: newGame }, { t: "Look at the sheet", fn: toCalc }].concat(window.MESScoreShare ? [{ t: window.MESScoreShare.label(), fn: function () { BWCalc.share(G.t, G.pl[0].name, G.pl[0].rolls, G.mode, G.nl); } }] : []));
	}
	function toCalc() { S.calc = { type: G.t, mode: G.mode, cur: 0, pl: G.pl.map(function (p) { return { name: p.name, rolls: p.rolls.slice() }; }) }; K.save(); K.show("calc"); }
	function overSpares() { ph = "over"; var k = S.type, b = S.stats["sp" + k], rec = b === undefined || spare.ok > b; if (rec) { S.stats["sp" + k] = spare.ok; K.save(); } msg = { big: spare.ok + " of " + spare.list.length, sub: "spares" }; if (spare.ok > 4) K.sound.cheer(1); render(); K.banner('<span class="sp-bigt">' + spare.ok + " of " + spare.list.length + " spares</span>" + (rec ? "<br><b>A new best!</b>" : "<br>Your best: " + b), [{ t: "Play again ↺", fn: newGame }]); }
	function skip() { if (ph === "think" || ph === "wind") { return; } var n = 0; if (ph === "roll") while (ph === "roll" && n++ < 900) advance(0.01); n = 0; while (ph === "hit" && n++ < 900) advance(0.01); if (ph === "after") { clearTimeout(tm); next(); } }

	/* ---------- every frame ---------- */
	function frame(dt) {
		if (!deck) return; var sp = isCpu() ? Math.max(S.speed, 1.5) : S.speed; if (ph === "swing") { swing += dt; $("nd").style.left = 50 + needle() * 48 + "%"; } if (drop > 0) drop = Math.max(0, drop - dt * 2.4); if (ph === "after" && bar !== null) bar = Math.min(1, bar + dt / 1.5 * Math.max(1, S.speed));
		if (ph === "roll" || ph === "hit" || ph === "after") advance(dt * (ph === "roll" ? sp : Math.min(sp, 1.5)));
		if (!v3) return; var aiming = ph === "aim" || ph === "swing" || ph === "think" || ph === "wind", r = B.TYPES[S.type].ball.r, a = aiming ? { x: thr.x, y: r, z: -0.02, q: [0, 0, 0, 1] } : ball, col = G ? G.pl[cur].color : COL[0];
		v3.show({ deck: deck, ball: a, color: col, path: aiming && !isCpu() && lineOn() ? (S.guide === "half" ? path && path.filter(function (p) { return p[1] < 5; }) : path) : null, trail: lineOn() && (ph === "roll" || ph === "hit") ? trail : null, ph: aiming ? "aim" : ph === "over" ? "over" : ph, cam: S.cam, bar: ph === "after" && deck.time > 1.7 && bar > 0.25 ? (bar - 0.25) / 0.75 : null, drop: drop, board: board() });
	}
	function board() {
		if (msg) return { key: "m" + msg.big + msg.sub, big: msg.big, sub: msg.sub }; if (spare) return { key: "s" + spare.n + spare.ok, rows: [["Spares made", spare.ok], ["Spare", Math.min(spare.list.length, spare.n + 1) + " / " + spare.list.length]], foot: "SPARE CHALLENGE" }; if (!G) return { key: "p", big: "Practice", sub: B.TYPES[S.type].name };
		var t = G.pl.map(function (p, i) { return an(i).total; }), a = an(cur); return { key: t.join() + cur + (a.cur ? a.cur.f : "x"), rows: G.pl.map(function (p, i) { return [p.name.toUpperCase(), t[i], i === cur]; }), foot: a.cur ? "FRAME " + (a.cur.f + 1) : "FINAL" };
	}

	/* ---------- the page around it ---------- */
	function render() {
		var can = ph === "aim" || ph === "swing", mine = can && !isCpu(), T = B.TYPES[S.type], st; $("left").hidden = !mine || ph === "swing"; $("go").hidden = !mine; $("meter").hidden = ph !== "swing"; $("go").textContent = ph === "swing" ? "Let go!" : "Throw"; $("go").classList.toggle("is-on", ph === "swing"); $("line").setAttribute("aria-pressed", String(lineOn())); $("line").classList.toggle("is-off", !lineOn()); $("line").disabled = $("guide").disabled = locked(); $("zoom").classList.toggle("is-up", !!S.mapHide); $("camreset").classList.toggle("is-up", !!S.mapHide); $("fast").hidden = !(ph === "roll" || ph === "hit");
		if (G) { $("sheet").innerHTML = BWCalc.sheet(G.pl, { type: G.t, mode: G.mode, turn: G.over ? -1 : cur }); BWCalc.follow($("sheet")); } $("sheet").hidden = !G; $("pr").hidden = S.mode !== "practice";
		if (!R) st = "Loading the pins…"; else if (spare) st = ph === "over" ? "Spare challenge finished" : "Spare " + (Math.min(spare.n, 9) + 1) + " of 10: pick up " + leaveName(spare.list[Math.min(spare.n, 9)]) + " · " + spare.ok + " made"; else if (!G) st = "Practice: " + (prac && prac.last ? "last throw: " + prac.last : "tap the pins below the picture to choose which stand"); else if (G.over) st = "Game over" + (G.nl ? " · played without the path line" : ""); else { var a = an(cur); st = "Frame " + (a.cur ? a.cur.f + 1 : 10) + ", " + (G.pl[cur].name === "You" ? "your" : G.pl[cur].name + "'s") + " throw " + (a.cur ? a.cur.b + 1 : ""); if (G.nl) st += " · no path line"; }
		$("status").textContent = st; if (mine || !R) { $("x").value = Math.round(thr ? thr.x * 100 : 0); if (thr) { $("xv").textContent = side(thr.x); $("t").value = Math.round(tx * 100); $("tv").textContent = side(tx); $("v").value = Math.round(thr.v * 10); $("vv").textContent = (thr.v * 3.6).toFixed(0) + " km/h · " + (thr.v * 2.237).toFixed(0) + " mph"; var hk = hookOf(); $("h").value = hk; $("hv").textContent = hk === 0 ? "straight" : Math.abs(hk) + "% " + (hk < 0 ? "left" : "right"); } }
		$("hint").textContent = mine ? (ph === "swing" ? "Press again when the needle is in the green" : S.type === "ten" && up === B.full(S.type) ? "Aim just beside the head pin: the pocket" : "Tap a pin on the small picture to aim at it") : ph === "think" || ph === "wind" ? "The computer is aiming…" : "";
		$("map").innerHTML = deck ? BWCalc.rack(S.type, 0, { gone: B.full(S.type) & ~up }) + '<i class="bw-aim" style="left:' + aimPos() + '%"></i>' : ""; $("map").hidden = !!S.mapHide; $("mapshow").hidden = !S.mapHide; if (S.mode === "practice" && prac) $("prack").innerHTML = BWCalc.rack(S.type, B.full(S.type) & ~prac.mask, { tap: true });
		if (v3) v3.setBumpers(S.bump); $("camreset").hidden = !(v3 && v3.st.moved());
	}
	function mapK() { return S.type === "five" ? 92 : 102; } function aimPos() { return clamp((60 + tx * mapK()) / 120 * 100, 2, 98); }
	function leaveName(m) { var l = B.list(m); return S.type === "five" ? "the " + l.map(function (i) { return ["left 2", "left 3", "head pin (5)", "right 3", "right 2"][i - 1]; }).join(" and the ") : l.length === 1 ? "the " + l[0] + "-pin" : "the " + l.join("-"); }
	function side(x) { var c = Math.round(x * 100); return c === 0 ? "middle" : Math.abs(c) + " cm " + (c < 0 ? "left" : "right"); }
	/* the hook slider: -100 .. 100, up to 420 turns a minute at 60 degrees */
	function hookOf() { return Math.round(clamp(Math.sin(thr.ax * Math.PI / 180) * thr.rpm / 364 * 100, -100, 100) / 5) * 5; }
	function setHook(h) { var a = Math.abs(h) / 100; thr.ax = (h < 0 ? -1 : 1) * (a ? 30 + 30 * a : 0); thr.rpm = a ? 364 * a / Math.sin(Math.abs(thr.ax) * Math.PI / 180) : 0; }
	function canAim() { return ph === "aim" && !isCpu(); }
	function change(fn) { if (!canAim()) return; fn(); solve(); keep(); render(); }
	function sync() { var g = S.mode === "game"; document.querySelectorAll("#bw .bw-m").forEach(function (e) { e.hidden = !g; }); document.querySelectorAll("#bw .bw-c").forEach(function (e) { e.hidden = !g || S.opp !== "cpu"; }); $("names").hidden = !g || S.opp !== "local"; $("scorew").hidden = !g || S.type !== "ten"; if (S.opp === "local") names(); }
	function names() { $("names").innerHTML = S.friends.map(function (n, i) { return '<span class="bw-pl"><i style="background:' + COL[i] + '"></i><input class="tu-input" data-n="' + i + '" maxlength="14" value="' + esc(n) + '" aria-label="Name of player ' + (i + 1) + '">' + (S.friends.length > 2 ? '<button type="button" class="bw-x" data-d="' + i + '" aria-label="Remove player">✕</button>' : "") + "</span>"; }).join("") + (S.friends.length < 4 ? '<button type="button" class="sp-vb" data-add="1">+ Player</button>' : ""); }
	$("names").addEventListener("click", function (e) { var d = e.target.getAttribute("data-d"); if (e.target.hasAttribute("data-add")) S.friends.push("Player " + (S.friends.length + 1)); else if (d !== null) S.friends.splice(+d, 1); else return; K.save(); newGame(); });
	$("names").addEventListener("change", function (e) { var i = e.target.getAttribute("data-n"); if (i === null) return; S.friends[+i] = e.target.value.trim() || "Player " + (+i + 1); K.save(); if (G) { G.pl[+i].name = S.friends[+i]; render(); } });

	["x", "t", "v", "h"].forEach(function (k) { $(k).addEventListener("input", function () { var v = +this.value; change(function () { if (k === "x") thr.x = v / 100; else if (k === "t") tx = v / 100; else if (k === "v") thr.v = v / 10; else setHook(v); }); }); });
	$("usual").addEventListener("click", function () { delete S.thr[S.type]; thr = B.normal(S.type, S.hand); tx = up === B.full(S.type) ? B.targets(S.type, up, S.hand)[0] : bestCover(up); solve(); K.save(); render(); });
	$("map").addEventListener("pointerdown", function (e) { if (!canAim()) return; e.preventDefault(); var me = this, mv = function (ev) { var r = me.getBoundingClientRect(); change(function () { tx = clamp(((ev.clientX - r.left) / r.width * 120 - 60) / mapK(), -0.5, 0.5); }); }, end = function () { me.removeEventListener("pointermove", mv); }; try { me.setPointerCapture(e.pointerId); } catch (x) { /* ok */ } mv(e); me.addEventListener("pointermove", mv); me.addEventListener("pointerup", end, { once: true }); me.addEventListener("pointercancel", end, { once: true }); });
	$("maphide").addEventListener("click", function () { S.mapHide = true; K.save(); render(); }); $("mapshow").addEventListener("click", function () { S.mapHide = false; K.save(); render(); });
	$("prack").addEventListener("click", function (e) { var g = e.target.closest("[data-pin]"); if (!g || (ph !== "aim" && ph !== "swing")) return; prac.mask ^= 1 << +g.getAttribute("data-pin"); if (!prac.mask) prac.mask = B.full(S.type); turn(true); }); $("pall").addEventListener("click", function () { prac.mask = B.full(S.type); if (ph === "aim") turn(true); });
	$("psplit").addEventListener("click", function () { var l = S.type === "five" ? [[1, 5], [2, 4], [1, 2]] : [[7, 10], [4, 6, 7, 10], [5, 7], [6, 7], [4, 10], [3, 10], [2, 7]], m = l[Math.floor(Math.random() * l.length)]; prac.mask = m.reduce(function (a, i) { return a | 1 << (i - 1); }, 0); if (ph === "aim") turn(true); });
	$("go").addEventListener("pointerdown", function (e) { e.preventDefault(); press(); }); $("go").addEventListener("click", function (e) { if (e.detail === 0) press(); }); $("fast").addEventListener("click", skip);
	/* a flick on the ball: direction, speed and the bend of the finger's way */
	var fl = null;
	function onBall(e) { if (!canAim() || !v3) return false; var r = B.TYPES[S.type].ball.r, p = v3.st.toScreen(thr.x, r, 0), b = $("3d").getBoundingClientRect(); return Math.hypot(e.clientX - b.left - p.x, e.clientY - b.top - p.y) < 74; }
	$("3d").addEventListener("pointerdown", function (e) { if (fl) { fl = null; return; } /* a second finger = zoom, not a throw */ if (onBall(e)) fl = { p: [[e.clientX, e.clientY, performance.now()]] }; });
	window.addEventListener("pointercancel", function () { fl = null; });
	window.addEventListener("pointermove", function (e) { if (fl) fl.p.push([e.clientX, e.clientY, performance.now()]); });
	window.addEventListener("pointerup", function (e) {
		if (!fl) return; var p = fl.p, a = p[0], z = [e.clientX, e.clientY, performance.now()], dy = a[1] - z[1], dx = z[0] - a[0]; fl = null; if (!canAim()) return; if (Math.abs(dx) + Math.abs(dy) < 12) return; if (dy < 45) { change(function () { thr.x = clamp(thr.x + dx / 260, -0.42, 0.42); }); return; }
		var t = Math.max(60, z[2] - Math.max(a[2], z[2] - 260)), k = p.filter(function (s) { return s[2] > z[2] - 260; })[0] || a, sp = Math.hypot(z[0] - k[0], z[1] - k[1]) / t, m = p[Math.floor(p.length / 2)], bend = (m[0] - (a[0] + z[0]) / 2) / Math.max(60, dy), T = B.TYPES[S.type]; thr.v = clamp(T.v * (0.72 + sp * 0.22), 4.5, 12); if (Math.abs(bend) > 0.05) setHook(clamp(-bend * 260, -100, 100)); thr.a = clamp(Math.atan2(dx, dy) * 0.16, -0.07, 0.07); off = 0; launch();
	});
	K.keys(function (e, k) {
		var st = e.shiftKey;
		if (k === " " || k === "Enter") { if (e.target.closest && e.target.closest("button, a") && !$("stage").contains(e.target)) return; if (e.target.closest && e.target.closest(".sp-banner")) return; e.preventDefault(); if (!e.repeat) { if (ph === "roll" || ph === "hit") skip(); else press(); } return; }
		if (/^Arrow/.test(k)) { if (e.target.type === "range" || !canAim()) return; e.preventDefault(); change(function () { if (k === "ArrowLeft") { if (st) thr.x = clamp(thr.x - 0.02, -0.42, 0.42); else tx = clamp(tx - 0.01, -0.5, 0.5); } if (k === "ArrowRight") { if (st) thr.x = clamp(thr.x + 0.02, -0.42, 0.42); else tx = clamp(tx + 0.01, -0.5, 0.5); } if (k === "ArrowUp") thr.v = clamp(thr.v + 0.1, 4.5, 12); if (k === "ArrowDown") thr.v = clamp(thr.v - 0.1, 4.5, 12); }); return; }
		if (k === "q" || k === "e") change(function () { setHook(clamp(hookOf() + (k === "q" ? -5 : 5), -100, 100)); }); else if (k === "l") toggleLine(); else if (k === "s") skip(); else if (k === "n") newGame(); else if (k === "m") $("snd").click(); else if (k === "0" && v3) v3.st.resetView(); else if (k === "c") { var o = [].map.call($("cam").options, function (x) { return x.value; }); $("cam").value = o[(o.indexOf(S.cam) + 1) % o.length]; $("cam").dispatchEvent(new Event("change")); }
	});
	["type", "mode", "opp", "lv"].forEach(function (k) { K.seg(k, k, newGame); }); K.sel("score", "score", newGame); K.sel("hand", "hand", function () { S.thr = {}; K.save(); if (ph === "aim") turn(false); }); K.sel("rel", "rel"); K.sel("guide", "guide", render); $("line").addEventListener("click", toggleLine);
	K.chk("noline", "noline", function (on) { if (!G || G.over || G.pl.every(function (p) { return !p.rolls.length; }) && ph !== "roll" && ph !== "hit") newGame(); else if (on !== G.nl) K.toast("This counts from the next game."); }); K.sel("oil", "oil", function () { if (canAim()) { solve(); render(); } }); K.chk("bump", "bump", render); K.sel("speed", "speed");
	K.sel("cam", "cam", function () { if (v3) v3.st.resetView(); }); K.sel("room", "room", function (r) { if (v3) { v3.setRoom(r); v3.setBumpers(S.bump); v3.boardKey = ""; } }); $("new").addEventListener("click", newGame); $("camreset").addEventListener("click", function () { v3.st.resetView(); }); K.soundButton("snd"); K.fold("left", "Ball"); K.zoom(function () { return v3 && v3.st; });
	window.addEventListener("resize", function () { if (v3) v3.st.size(); });

	/* ---------- tabs ---------- */
	K.tabs(function (t) { if (t === "calc") BWCalc.reload(); if (t === "learn") BWCalc.lesson(); if (t === "stats") stats(); if (t === "play" && v3) { v3.st.size(); v3.st.kick(); } });
	function stats() {
		var h = Object.keys(B.TYPES).map(function (t) { var s = S.stats[t], sp = S.stats["sp" + t]; if (!s && sp === undefined) return ""; s = s || { n: 0, last: [], x: 0, s: 0 }; var l = s.last || [], mx = B.TYPES[t].max, w = s.w || {}, r = Object.keys(w).map(function (k) { return B.LEVELS[k].name + " " + w[k][0] + "–" + w[k][1]; }).join(", "); return "<h3>" + B.TYPES[t].name + '</h3><div class="bw-stats"><div class="tu-stat"><b>' + s.n + '</b><span>full games</span></div><div class="tu-stat"><b>' + (s.n ? s.best : "–") + '</b><span>best</span></div><div class="tu-stat"><b>' + (s.n ? Math.round(s.sum / s.n) : "–") + '</b><span>average</span></div><div class="tu-stat"><b>' + s.x + '</b><span>strikes</span></div><div class="tu-stat"><b>' + s.s + '</b><span>spares</span></div><div class="tu-stat"><b>' + (sp === undefined ? "–" : sp + "/10") + "</b><span>spare challenge</span></div>" + (s.hn ? '<div class="tu-stat"><b>' + s.hb + "</b><span>best without the line (" + s.hn + (s.hn === 1 ? " game" : " games") + ")</span></div>" : "") + "</div>" + (l.length > 1 ? '<svg class="bw-hist" viewBox="0 0 300 70" role="img" aria-label="Last games: ' + l.join(", ") + '">' + l.map(function (v, i) { var bw = 300 / Math.max(12, l.length), hh = v / mx * 58; return '<rect x="' + (i * bw + 1).toFixed(1) + '" y="' + (64 - hh).toFixed(1) + '" width="' + (bw - 2).toFixed(1) + '" height="' + hh.toFixed(1) + '" rx="1.5"><title>' + v + "</title></rect>"; }).join("") + "</svg>" : "") + (r ? "<p>Against the computer: " + r + "</p>" : ""); }).join("");
		$("statsb").innerHTML = (h || "<p>No games finished yet.</p>") + '<p style="margin-top:0.8em"><button type="button" class="tu-btn" id="bw-sreset">Reset statistics</button></p>'; $("sreset").addEventListener("click", function () { if (confirm("Reset all bowling statistics?")) { S.stats = {}; K.save(); stats(); } });
	}
	K.hiveBackup($("hive"), "bowling", "score sheet and statistics", function () { return { stats: S.stats, calc: S.calc }; }, function (d) { if (d && d.stats && confirm("Replace the statistics and the score sheet on this device with the ones from Hive?")) { S.stats = d.stats; if (d.calc) S.calc = d.calc; K.save(); BWCalc.reload(); stats(); } });

	/* ---------- start ---------- */
	function imp(u) { return new Function("u", "return import(u)")(u); }
	var hs = window.BWCalc.init(K);
	K.panel(function () { if (v3) v3.st.size(); render(); });
	var qs = new URLSearchParams(location.search), qt = qs.get("type"), tab = qs.get("tab"); if (B.TYPES[qt]) { S.type = qt; [].forEach.call($("type").children, function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === qt)); }); }
	sync(); newGame(); if (hs) K.show("calc"); else if (/^(calc|learn|stats)$/.test(tab || "")) K.show(tab);
	Promise.all([imp("https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.14.0/rapier.es.js").catch(function () { return imp("https://unpkg.com/@dimforge/rapier3d-compat@0.14.0/rapier.es.js"); }).then(function (m) { R = m.default && m.default.init ? m.default : m; return R.init(); }), window.BW3D.create($("3d"), { room: S.room, canOrbit: function (e) { return !onBall(e); }, onFrame: frame, onFree: function (f) { $("camreset").hidden = !f; } }).then(function (v) { v3 = v; })]).then(function () { $("load").hidden = true; newGame(); }, function (e) { $("load").innerHTML = "The 3D alley could not load (" + esc((e && e.message) || "no connection") + ").<br>The score calculator and the lessons work without it."; });
	window.MESBowlingDebug = { B: B, S: S, state: function () { return { ph: ph, G: G, cur: cur, up: up, thr: thr, tx: tx, spare: spare }; }, aimAt: function (x) { change(function () { tx = x; }); }, press: press, launch: function (o) { off = o || 0; if (ph === "aim") launch(); }, skip: skip, newGame: newGame, view: function () { return v3; }, deck: function () { return deck; } };
})();
