/* MESCurl: curling physics, rules and the computer player (pure; also require()-able in node: node tool_apps_src/curling-tests.js).
   Units: metres, seconds. The far house: tee (button) at (0, 0); y grows toward the thrower, x to the thrower's right.
   far hog line y = 6.401, near hog line (release) y = 28.346, near tee y = 34.747, hack y = 38.405, back line y = -1.829.

   Ice: friction slows a stone by a = K / sqrt(v) (pebbled ice grips more as the stone slows). Closed forms for a straight stone:
     stops after s = v^2.5 / (2.5 K),  in t = v^1.5 / (1.5 K).
   Curl: the path turns at dθ/dt = C K v^-1.5, so with no sweeping the stone ends 0.4 C s to the side of the broom.
   Sweeping lowers the friction to SW_F of it and the curl to SW_C of it. */
(function (root) {
	"use strict";
	var B = {};
	var G = B.G = { R: 0.145, M: 19.1, house: 1.829, rings: [1.829, 1.219, 0.610, 0.152], halfW: 2.375, hog: 6.401, near: 28.346, nearTee: 34.747, hack: 38.405, back: -1.829 };
	var K0 = 0.0693, C0 = 0.106, SW_F = 0.8, SW_C = 0.6, DT = 0.01, VSTOP = 0.035, E_HIT = 0.86, MU_HIT = 0.12;
	B.C = { K: K0, C: C0, SW_F: SW_F, SW_C: SW_C };
	B.ICE = { fast: { name: "Fast ice", k: 0.88 }, normal: { name: "Normal ice", k: 1 }, slow: { name: "Slow ice", k: 1.15 } };
	B.rng = function (s) { s = String(s); var h = 1779033703 ^ s.length; for (var i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; } return function () { h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); h ^= h >>> 16; var t = (h += 0x6D2B79F5); t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

	/* ---------- closed forms ---------- */
	/** release speed that stops after `dist` metres without sweeping */
	B.speedFor = function (dist, ice) { return Math.pow(2.5 * K0 * (ice || 1) * Math.max(0.01, dist), 0.4); };
	B.distFor = function (v, ice) { return Math.pow(v, 2.5) / (2.5 * K0 * (ice || 1)); };
	B.timeFor = function (v, ice) { return Math.pow(v, 1.5) / (1.5 * K0 * (ice || 1)); };
	/** weight names for the slider: value = where the stone would stop (y), or beyond the back line for hits */
	B.WEIGHTS = [
		{ id: "guard", name: "Guard", y: 3.6 }, { id: "top", name: "Top of the house", y: 1.5 }, { id: "draw", name: "Draw to the button", y: 0 },
		{ id: "back", name: "Back of the house", y: -1.4 }, { id: "hack", name: "Hack weight", y: -5 }, { id: "take", name: "Takeout", y: -28 }, { id: "peel", name: "Peel (hard)", y: -70 }
	];
	B.weightName = function (y) { return y > 6.4 ? "Too light: hogged" : y > 2.6 ? "Guard" : y > 0.7 ? "Top of the house" : y > -0.7 ? "Button" : y > -1.95 ? "Back of the house" : y > -3.5 ? "Through the house" : y > -12 ? "Hack weight" : y > -45 ? "Takeout" : "Peel"; };

	/* ---------- the simulation ---------- */
	/** a throw: {v release speed, a broom x at the tee line, turn +1 = clockwise (curls right) | -1 = counter-clockwise (left), rot turns} */
	B.newStone = function (id, team, x, y) { return { id: id, team: team, x: x, y: y, vx: 0, vy: 0, w: 0, ang: 0, on: true, hit: false }; };
	B.launch = function (st, thr) {
		var dx = thr.a, dy = -G.near, l = Math.sqrt(dx * dx + dy * dy);
		st.x = 0; st.y = G.near; st.vx = thr.v * dx / l; st.vy = thr.v * dy / l;
		st.w = thr.turn * 2 * Math.PI * (thr.rot || 3) / 26; st.on = true; st.hit = false; st.delivered = true;
		return st;
	};
	/** how well the turn "holds": no turns = no curl, 2-5 = full, very many = straighter */
	function hold(w) { var a = Math.abs(w); return a < 0.02 ? 0 : a < 0.35 ? a / 0.35 : a < 1.3 ? 1 : Math.max(0.35, 1.3 / a); }
	/** one step. sweep = 0..1 (only for the thrown stone). ev = list to add events to */
	B.step = function (S, dt, sweep, ice, ev) {
		var moving = false, i, j, a, b;
		for (i = 0; i < S.length; i++) {
			a = S[i]; if (!a.on) continue;
			var v = Math.sqrt(a.vx * a.vx + a.vy * a.vy);
			if (v <= VSTOP) { a.vx = a.vy = 0; if (v > 0) a.w = 0; continue; }
			moving = true;
			var sw = a.delivered && !a.hit ? sweep || 0 : 0, k = K0 * (ice || 1) * (1 - (1 - SW_F) * sw);
			var nv = v - k / Math.sqrt(v) * dt; if (nv < VSTOP) nv = 0;
			var th = -(a.w < 0 ? -1 : 1) * hold(a.w) * C0 * (1 - (1 - SW_C) * sw) * k * Math.pow(v, -1.5) * dt;
			th = clamp(th, -0.02, 0.02);
			// heading is mostly -y; turning by -th moves it to +x for a clockwise stone
			var c = Math.cos(th), s = Math.sin(th), ux = a.vx / v, uy = a.vy / v;
			a.vx = (ux * c + uy * s) * nv; a.vy = (-ux * s + uy * c) * nv;
			a.x += a.vx * dt; a.y += a.vy * dt; a.ang += a.w * dt; a.w *= 1 - 0.012 * dt;
		}
		for (i = 0; i < S.length; i++) for (j = i + 1; j < S.length; j++) {
			a = S[i]; b = S[j]; if (!a.on || !b.on) continue;
			var dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy, m = 2 * G.R;
			if (d2 >= m * m || d2 === 0) continue;
			var d = Math.sqrt(d2), nx = dx / d, ny = dy / d, pen = (m - d) / 2;
			a.x -= nx * pen; a.y -= ny * pen; b.x += nx * pen; b.y += ny * pen;
			var rv = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
			if (rv <= 0) continue;
			var J = rv * (1 + E_HIT) / 2, tx = -ny, ty = nx, rt = (a.vx - b.vx) * tx + (a.vy - b.vy) * ty + (a.w + b.w) * G.R, F = clamp(rt / 6, -MU_HIT * J, MU_HIT * J);
			a.vx -= J * nx + F * tx; a.vy -= J * ny + F * ty; b.vx += J * nx + F * tx; b.vy += J * ny + F * ty;
			a.w -= 2 * F / G.R * 0.6; b.w -= 2 * F / G.R * 0.6;
			a.hit = b.hit = true; moving = true;
			if (ev) ev.push({ t: "hit", v: rv, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, a: a.id, b: b.id });
		}
		for (i = 0; i < S.length; i++) {
			a = S[i]; if (!a.on) continue;
			if (Math.abs(a.x) + G.R > G.halfW || a.y < G.back - G.R) { a.on = false; a.vx = a.vy = 0; if (ev) ev.push({ t: "out", id: a.id, why: a.y < G.back - G.R ? "back" : "side" }); }
		}
		return moving;
	};
	/** after everything stopped: a thrown stone that did not fully cross the far hog line is taken off (unless it hit a stone) */
	B.settle = function (S, ev) { S.forEach(function (a) { if (a.on && a.delivered) { if (!a.hit && a.y + G.R > G.hog) { a.on = false; if (ev) ev.push({ t: "hog", id: a.id }); } a.delivered = false; } }); };
	B.copy = function (S) { return S.map(function (s) { return { id: s.id, team: s.team, x: s.x, y: s.y, vx: s.vx, vy: s.vy, w: s.w, ang: s.ang, on: s.on, hit: s.hit, delivered: s.delivered }; }); };
	/** play a throw to the end. sweep(t, stone) -> 0..1 or a number. -> {S, path, ev, t} (S is a new list) */
	B.play = function (stones, id, team, thr, opt) {
		opt = opt || {};
		var S = B.copy(stones.filter(function (s) { return s.on; })), st = B.launch(B.newStone(id, team, 0, 0), thr), ev = [], path = [[st.x, st.y]], t = 0, n = 0, dt = opt.dt || DT;
		S.push(st);
		while (B.step(S, dt, typeof opt.sweep === "function" ? opt.sweep(t, st) : opt.sweep || 0, opt.ice, ev) && t < 90) { t += dt; if (opt.path && ++n % 12 === 0) path.push([st.x, st.y]); if (opt.path && !st.on) break; }
		if (opt.path) path.push([st.x, st.y]);
		B.settle(S, ev);
		return { S: S, path: path, ev: ev, t: t, stone: st };
	};
	/** the throw that stops at (x, y) with this turn (no sweeping, no stones in the way) */
	B.drawTo = function (x, y, turn, ice, rot) {
		var v = B.speedFor(G.near - y, ice), a = x;
		for (var i = 0; i < 4; i++) { v = clamp(v, 0.6, 4.5); var r = B.play([], 0, 0, { v: v, a: a, turn: turn, rot: rot || 3 }, { ice: ice, dt: 0.02 }).stone; a += (x - r.x) * G.near / (G.near - Math.min(y, 6)); v = B.speedFor(B.distFor(v, ice) + (r.y - y), ice); }
		return { v: v, a: a, turn: turn, rot: rot || 3 };
	};
	/** the throw that passes through (x, y) at release speed v */
	B.through = function (x, y, v, turn, ice, rot) {
		var a = x;
		for (var i = 0; i < 4; i++) {
			var st = B.launch(B.newStone(0, 0, 0, 0), { v: v, a: a, turn: turn, rot: rot || 3 }), S = [st], px = st.x, py = st.y;
			while (st.y > y && B.step(S, 0.02, 0, ice)) { px = st.x; py = st.y; if (!st.on) break; }
			var u = py === st.y ? 0 : clamp((py - y) / (py - st.y), 0, 1), xx = px + (st.x - px) * u;
			a += (x - xx) * G.near / (G.near - y);
		}
		return { v: v, a: a, turn: turn, rot: rot || 3 };
	};

	/* ---------- scoring ---------- */
	B.dist = function (s) { return Math.sqrt(s.x * s.x + s.y * s.y); };
	/** any part of the stone over the house counts */
	B.inHouse = function (s) { return s.on && B.dist(s) <= G.house + G.R; };
	/** -> {team: -1 | 0 | 1, points, ids: the counting stones, order} */
	B.scoreEnd = function (S) {
		var h = S.filter(B.inHouse).map(function (s) { return { id: s.id, team: s.team, d: B.dist(s) }; }).sort(function (a, b) { return a.d - b.d; });
		if (!h.length) return { team: -1, points: 0, ids: [], order: h };
		var t = h[0].team, ids = [];
		for (var i = 0; i < h.length && h[i].team === t; i++) ids.push(h[i].id);
		return { team: t, points: ids.length, ids: ids, order: h };
	};
	/** a stone in the free guard zone: past the far hog line, in front of the tee line, not in the house */
	B.isGuard = function (s) { return s.on && s.y + G.R < G.hog + 2 * G.R && s.y > 0 && B.dist(s) > G.house + G.R; };

	/* ---------- the game ---------- */
	/** o = {ends, stones (each), hammer (team with the last stone in end 1), fgz (stones protected: 5 | 4 | 0), seed} */
	B.create = function (o) {
		o = o || {};
		return { ends: o.ends || 4, per: o.stones || 4, fgz: o.fgz === undefined ? 5 : o.fgz, ice: o.ice || 1, seed: String(o.seed || "x"), hammer: o.hammer === undefined ? 1 : o.hammer, end: 1, n: 0, S: [], score: [[], []], total: [0, 0], win: null, log: [] };
	};
	/** whose turn: the team without the hammer throws first */
	B.turnOf = function (g) { return g.n % 2 === 0 ? 1 - g.hammer : g.hammer; };
	B.left = function (g, team) { var t = 0; for (var i = g.n; i < g.per * 2; i++) if ((i % 2 === 0 ? 1 - g.hammer : g.hammer) === team) t++; return t; };
	/** the throw is over: S = the stones after it. -> {fgz: true when stones were put back, end: score of a finished end | null} */
	B.finishThrow = function (g, S, team) {
		var out = { fgz: false, end: null }, before = g.S;
		// free guard zone: with 8 stones each the first 5 of the end are protected (scaled for short ends)
		var prot = g.fgz ? Math.min(g.fgz, Math.round(g.fgz * g.per / 8 + 0.49)) : 0;
		if (g.n < prot) {
			var bad = before.some(function (s) { if (s.team === team || !B.isGuard(s)) return false; var now = S.filter(function (q) { return q.id === s.id; })[0]; return !now || !now.on; });
			if (bad) { out.fgz = true; S = B.copy(before); }
		}
		g.S = S.filter(function (s) { return s.on; }).map(function (s) { s.vx = s.vy = s.w = 0; s.hit = false; s.delivered = false; return s; });
		g.n++;
		if (g.n >= g.per * 2) out.end = B.scoreEnd(g.S);
		return out;
	};
	B.nextEnd = function (g) {
		var r = B.scoreEnd(g.S);
		g.score[0].push(r.team === 0 ? r.points : 0); g.score[1].push(r.team === 1 ? r.points : 0);
		if (r.team >= 0) { g.total[r.team] += r.points; g.hammer = 1 - r.team; }   // a blank end keeps the hammer
		g.S = []; g.n = 0;
		var left = g.ends - g.end;
		if (g.end >= g.ends && g.total[0] !== g.total[1]) g.win = { p: g.total[0] > g.total[1] ? 0 : 1, why: g.end > g.ends ? "extra" : "score" };
		else if (left > 0 && Math.abs(g.total[0] - g.total[1]) > left * g.per) g.win = { p: g.total[0] > g.total[1] ? 0 : 1, why: "early" };
		else g.end++;
		return r;
	};

	/* ---------- the computer ---------- */
	B.LEVELS = { easy: { name: "Easy", dv: 0.02, da: 0.17, n: 14, avg: 1 }, medium: { name: "Medium", dv: 0.011, da: 0.09, n: 30, avg: 1 }, hard: { name: "Hard", dv: 0.006, da: 0.05, n: 60, avg: 2 }, expert: { name: "Expert", dv: 0.003, da: 0.025, n: 110, avg: 3 } };
	/** the small human error of a throw */
	B.wobble = function (thr, r, lv) { function gs() { return (r() + r() + r() + r() - 2) * 0.87 * 1.0; } return { v: thr.v * (1 + gs() * lv.dv), a: thr.a + gs() * lv.da, turn: thr.turn, rot: thr.rot }; };
	/** how good a position is for `team` (hammer and stones left matter a little) */
	B.value = function (S, team, left) {
		var e = B.scoreEnd(S), v = 0, last = left <= 0;
		if (e.team >= 0) v += (e.team === team ? 1 : -1) * e.points * (last ? 10 : 6);
		S.forEach(function (s) {
			if (!s.on) return; var sg = s.team === team ? 1 : -1, d = B.dist(s);
			if (B.inHouse(s)) v += sg * (2.6 - d) * (last ? 0.2 : 1.1);
			else if (!last && B.isGuard(s)) v += sg * 0.5 * (Math.abs(s.x) < 0.8 ? 1 : 0.6);
		});
		if (!last && e.order[0]) {   // shot stone hidden behind a guard is safer
			var top = S.filter(function (s) { return s.id === e.order[0].id; })[0];
			if (S.some(function (s) { return s.on && s !== top && s.y > top.y + 0.5 && Math.abs(s.x - top.x) < 0.24; })) v += e.team === team ? 1.6 : -1.2;
		}
		return v;
	};
	B.candidates = function (g, team, r, max) {
		var ice = g.ice, out = [], S = g.S, left = g.per * 2 - g.n, last = left === 1;
		function add(t, why, tgt) { if (t.v < 4.4 && Math.abs(t.a) < 3.4) out.push({ thr: t, why: why, tgt: tgt }); }
		[1, -1].forEach(function (tn) {
			add(B.drawTo(0, 0, tn, ice), "draw", { x: 0, y: 0 });
			add(B.drawTo(0.35 * tn, -0.45, tn, ice), "draw", { x: 0.35 * tn, y: -0.45 });
			add(B.drawTo(-0.5 * tn, 0.5, tn, ice), "draw", { x: -0.5 * tn, y: 0.5 });
			if (!last) { add(B.drawTo(0, 3.3, tn, ice), "guard", { x: 0, y: 3.3 }); add(B.drawTo(tn * 1.1, 3.0, tn, ice), "guard", { x: tn * 1.1, y: 3.0 }); }
			S.forEach(function (s) {
				if (s.team !== team) {
					[2.9, 3.5].forEach(function (v) { [0, 0.1, -0.1].forEach(function (o) { add(B.through(s.x + o, s.y + 0.28, v, tn, ice), "take", null); }); });
					if (B.inHouse(s)) { add(B.drawTo(s.x * 0.8, s.y + 0.32, tn, ice), "freeze", { x: s.x * 0.8, y: s.y + 0.32 }); add(B.through(s.x, s.y + 0.28, B.speedFor(G.near - s.y + 3.2, ice), tn, ice), "tap", null); }
				} else if (s.y > 0.8 && !last) add(B.through(s.x, s.y + 0.28, B.speedFor(G.near - s.y + 2.6, ice), tn, ice), "raise", null);
				else if (B.inHouse(s) && !last) add(B.drawTo(s.x, Math.min(5.4, s.y + 2.6), tn, ice), "guard", { x: s.x, y: Math.min(5.4, s.y + 2.6) });
			});
		});
		// keep the plain draws, thin out the rest at random when there are too many
		while (out.length > max) out.splice(3 + Math.floor(r() * (out.length - 3)), 1);
		return out;
	};
	/** the computer's throw: {thr (with its error), intended, why, tgt} */
	B.ai = function (g, team, level, seed) {
		var lv = B.LEVELS[level] || B.LEVELS.medium, r = B.rng(seed), left = g.per * 2 - g.n - 1, best = null;
		B.candidates(g, team, r, lv.n).forEach(function (c) {
			var v = 0, n = lv.avg;
			for (var k = 0; k < n; k++) {
				var res = B.play(g.S, 999, team, k ? B.wobble(c.thr, r, lv) : c.thr, { ice: g.ice, dt: 0.02 }), S = res.S;
				var gg = { S: g.S, n: g.n, per: g.per, fgz: g.fgz }, f = B.finishThrow(gg, S, team);
				v += B.value(gg.S, team, left) - (f.fgz ? 4 : 0);
			}
			v = v / n + r() * (level === "easy" ? 5 : level === "medium" ? 1.5 : 0.2);
			if (!best || v > best.v) best = { v: v, c: c };
		});
		return { thr: B.wobble(best.c.thr, r, lv), intended: best.c.thr, why: best.c.why, tgt: best.c.tgt };
	};
	/** should the sweepers sweep now? compares where the stone would stop with and without it (draws only) */
	B.aiSweep = function (S, st, tgt, ice) {
		if (!tgt || st.hit || !st.on) return 0;
		var v = Math.sqrt(st.vx * st.vx + st.vy * st.vy), stop = st.y - B.distFor(v, ice);
		return stop > tgt.y + 0.12 ? 1 : 0;
	};

	if (typeof module !== "undefined" && module.exports) module.exports = B;
	root.MESCurl = B;
})(typeof self !== "undefined" ? self : this);
