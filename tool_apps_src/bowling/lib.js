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
