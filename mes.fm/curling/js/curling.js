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

/* MES Curling Simulator: the 3D rink (window.CU3D; three.js through main_js/sport3d.js). Only drawing.
   three x = sheet x, three z = sheet y (the thrower stands at +z), three y = up. */
(function () {
	"use strict";
	if (typeof window === "undefined") return;
	var T = null, S3 = null, G = null;
	var TEAM = [{ main: "#d92f2f", dark: "#8f1414", name: "Red" }, { main: "#f2c40f", dark: "#a87f00", name: "Yellow" }];
	function create(el, o) { S3 = window.MESSport3D; G = window.MESCurl.G; return S3.load().then(function (m) { T = m; return new View(el, o); }); }
	function View(el, o) {
		var self = this;
		this.info = null; this.stones = {}; this.o = o;
		this.st = S3.stage(el, { bg: "#0d1522", fog: [45, 120], fov: 30, ease: 3.4, canOrbit: o.canOrbit, onFree: o.onFree, onFrame: function (dt, now) { o.onFrame(dt, now); self.update(dt, now); } });
		var sc = this.st.scene;
		this.hemi = new T.HemisphereLight("#f3f8ff", "#8ea4bd", 1.25); sc.add(this.hemi);
		var sun = this.sun = new T.DirectionalLight("#ffffff", 1.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
		var c = sun.shadow.camera; c.left = -7; c.right = 7; c.top = 9; c.bottom = -9; c.near = 1; c.far = 40; sc.add(sun); sc.add(sun.target);
		this.sheet(); this.people(); this.room = null; this.setRoom(o.room || "arena");
		this.line = {}; this.bad = 0;
	}
	/* flat paint on the ice: never fights with the ice surface because it writes no depth */
	function decal(geo, color, order, op) { var m = new T.Mesh(geo, new T.MeshStandardMaterial({ color: color, roughness: 0.5, transparent: true, opacity: op || 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -order })); m.rotation.x = -Math.PI / 2; m.renderOrder = order; m.receiveShadow = true; m.position.y = 0.0015; return m; }
	View.prototype.sheet = function () {
		var sc = this.st.scene, len = 45.72, mid = (G.nearTee) / 2, g = new T.Group(); sc.add(g);
		var tex = S3.canvasTex(512, 512, function (c, w, h) { c.fillStyle = "#edf4fa"; c.fillRect(0, 0, w, h); for (var i = 0; i < 5200; i++) { var a = Math.random(); c.fillStyle = a < 0.5 ? "rgba(255,255,255,.55)" : "rgba(150,180,205,.22)"; c.beginPath(); c.arc(Math.random() * w, Math.random() * h, 0.6 + Math.random() * 1.6, 0, 7); c.fill(); } });
		tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(4, 36);
		this.ice = new T.Mesh(new T.PlaneGeometry(G.halfW * 2, len), new T.MeshStandardMaterial({ map: tex, roughness: 0.18, metalness: 0.02, transparent: true, opacity: 0.86 }));
		this.ice.rotation.x = -Math.PI / 2; this.ice.position.set(0, 0, mid); this.ice.receiveShadow = true; this.ice.renderOrder = 0; g.add(this.ice);
		var under = new T.Mesh(new T.PlaneGeometry(G.halfW * 2, len), new T.MeshBasicMaterial({ color: "#cfe0ee" })); under.rotation.x = -Math.PI / 2; under.position.set(0, -0.5, mid); g.add(under);
		[0, G.nearTee].forEach(function (ty) {
			[["#1c5fb8", G.rings[0], G.rings[1]], ["#f7fafc", G.rings[1], G.rings[2]], ["#cf2f35", G.rings[2], G.rings[3]], ["#f7fafc", G.rings[3], 0]].forEach(function (q, i) { var d = decal(q[2] ? new T.RingGeometry(q[2], q[1], 96) : new T.CircleGeometry(q[1], 48), q[0], 1 + i, 0.93); d.position.z = ty; g.add(d); });
			var tl = decal(new T.PlaneGeometry(G.halfW * 2, 0.02), "#27364a", 6); tl.position.z = ty; g.add(tl);
			var bl = decal(new T.PlaneGeometry(G.halfW * 2, 0.02), "#27364a", 6); bl.position.z = ty + (ty ? 1.829 : -1.829); g.add(bl);
			var hg = decal(new T.PlaneGeometry(G.halfW * 2, 0.102), "#c22329", 6); hg.position.z = ty ? G.near : G.hog; g.add(hg);
			var hk = new T.Mesh(new T.BoxGeometry(0.42, 0.05, 0.2), new T.MeshStandardMaterial({ color: "#1b1f27", roughness: 0.9 })); hk.position.set(0, 0.025, ty ? G.hack : -3.658); g.add(hk);
		});
		var cl = decal(new T.PlaneGeometry(0.014, len - 4), "#27364a", 6); cl.position.z = mid; g.add(cl);
		var logo = decal(new T.PlaneGeometry(3.2, 0.9), "#ffffff", 3, 0.5); logo.material.map = S3.canvasTex(640, 180, function (c) { c.fillStyle = "#1c5fb8"; c.font = "800 150px system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("MES.FM", 320, 95); }); logo.position.z = mid; g.add(logo);
		// side boards
		var bm = new T.MeshStandardMaterial({ color: "#2256a5", roughness: 0.6 });
		[-1, 1].forEach(function (s) { var b = new T.Mesh(new T.BoxGeometry(0.07, 0.11, len), bm); b.position.set(s * (G.halfW + 0.035), 0.055, mid); b.castShadow = true; g.add(b); });
		[-5.49, G.nearTee + 5.49].forEach(function (z) { var b = new T.Mesh(new T.BoxGeometry(G.halfW * 2 + 0.14, 0.2, 0.07), bm); b.position.set(0, 0.1, z); g.add(b); });
	};
	/* one curling stone (R 14.5 cm, 11.4 cm high) with its mirror image under the ice */
	View.prototype.stone = function (team) {
		if (!this.sg) {
			var p = [[0, 0.003], [0.06, 0.0], [0.065, 0.003], [0.1, 0.012], [0.132, 0.032], [0.143, 0.05], [0.145, 0.057], [0.143, 0.064], [0.132, 0.082], [0.1, 0.103], [0.07, 0.111], [0, 0.114]].map(function (q) { return new T.Vector2(q[0], q[1]); });
			this.sg = new T.LatheGeometry(p, 48);
			var sp = S3.canvasTex(256, 256, function (c, w, h) { c.fillStyle = "#8b9096"; c.fillRect(0, 0, w, h); for (var i = 0; i < 5000; i++) { c.fillStyle = ["#5e6369", "#b9bdc2", "#777c83", "#a1a5ab", "#44484e"][i % 5]; c.fillRect(Math.random() * w, Math.random() * h, 1.6, 1.6); } });
			sp.wrapS = sp.wrapT = T.RepeatWrapping; sp.repeat.set(4, 1);
			this.sm = new T.MeshStandardMaterial({ map: sp, roughness: 0.28, metalness: 0.05 });
			this.band = new T.MeshStandardMaterial({ color: "#6d7278", roughness: 0.75 });
			this.tm = TEAM.map(function (t) { return new T.MeshStandardMaterial({ color: t.main, roughness: 0.35 }); });
			this.bandG = new T.CylinderGeometry(0.1458, 0.1458, 0.026, 48, 1, true);
			this.capG = new T.CylinderGeometry(0.082, 0.092, 0.012, 36);
			var cv = new T.CatmullRomCurve3([new T.Vector3(-0.055, 0.118, 0), new T.Vector3(-0.055, 0.15, 0), new T.Vector3(-0.035, 0.168, 0), new T.Vector3(0.03, 0.172, 0), new T.Vector3(0.085, 0.178, 0)]);
			this.hanG = new T.TubeGeometry(cv, 20, 0.0125, 10); this.knobG = new T.SphereGeometry(0.0135, 10, 8);
		}
		var self = this, g = new T.Group();
		function one() {
			var a = new T.Group(), b = new T.Mesh(self.sg, self.sm), bd = new T.Mesh(self.bandG, self.band), cp = new T.Mesh(self.capG, self.tm[team]), hn = new T.Mesh(self.hanG, self.tm[team]), kn = new T.Mesh(self.knobG, self.tm[team]);
			bd.position.y = 0.057; cp.position.y = 0.116; kn.position.set(0.085, 0.178, 0); [b, bd, cp, hn, kn].forEach(function (m) { m.castShadow = true; a.add(m); }); return a;
		}
		var top = one(), mir = one(); mir.scale.y = -1; mir.traverse(function (m) { m.castShadow = false; }); g.add(top); g.add(mir); return g;
	};
	View.prototype.people = function () {
		var self = this, sc = this.st.scene; this.crew = [];
		[0, 1].forEach(function (t) {
			var set = { sw: [], thrower: null, skip: null };
			for (var i = 0; i < 2; i++) { var p = S3.person({ shirt: TEAM[t].main, pants: "#161b24", hair: i ? "#6b3f1d" : "#20160f", skin: i ? "#f1c9a5" : "#c68863" }); p.brush = brush(TEAM[t].main); sc.add(p.root); sc.add(p.brush); set.sw.push(p); }
			set.thrower = S3.person({ shirt: TEAM[t].main, pants: "#161b24", hair: "#3b2a20" }); sc.add(set.thrower.root);
			set.skip = S3.person({ shirt: TEAM[t].main, pants: "#161b24", hair: "#8a6b3d", skin: "#e0ac86" }); set.skip.brush = brush(TEAM[t].main); sc.add(set.skip.root); sc.add(set.skip.brush);
			self.crew.push(set);
		});
		function brush(col) {
			var g = new T.Group(), st = new T.Mesh(new T.CylinderGeometry(0.013, 0.013, 1.25, 8), new T.MeshStandardMaterial({ color: "#15181d", roughness: 0.4 })); st.position.y = 0.66; g.add(st);
			var hd = new T.Mesh(new T.BoxGeometry(0.2, 0.035, 0.065), new T.MeshStandardMaterial({ color: col, roughness: 0.7 })); hd.position.y = 0.022; g.add(hd); g.traverse(function (m) { m.castShadow = true; }); return g;
		}
	};
	var ROOMS = {
		arena: { bg: "#0b1220", fog: [40, 110], hemi: 1.15, sun: 1.5, sunc: "#ffffff" },
		club: { bg: "#d8cdbb", fog: [60, 150], hemi: 1.3, sun: 1.2, sunc: "#fff1d6" },
		pond: { bg: "#a9d2ee", fog: [60, 230], hemi: 1.35, sun: 2.0, sunc: "#fff3d2" }
	};
	View.prototype.setRoom = function (id) {
		var R = ROOMS[id] || ROOMS.arena, sc = this.st.scene, g = new T.Group(), mid = G.nearTee / 2, self = this;
		if (this.room) { sc.remove(this.room); this.room.traverse(function (m) { if (m.geometry) m.geometry.dispose(); }); }
		this.room = g; this.roomId = id; sc.add(g); this.crowd = null; this.snow = null;
		sc.background = new T.Color(R.bg); sc.fog = new T.Fog(R.bg, R.fog[0], R.fog[1]); this.hemi.intensity = R.hemi; this.sun.intensity = R.sun; this.sun.color.set(R.sunc);
		function box(w, h, d, col, x, y, z, em) { var m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshStandardMaterial({ color: col, roughness: 0.85, emissive: em ? col : "#000000", emissiveIntensity: em || 0 })); m.position.set(x, y, z); m.receiveShadow = true; g.add(m); return m; }
		function floor(col, w, l) { var f = new T.Mesh(new T.PlaneGeometry(w, l), new T.MeshStandardMaterial({ color: col, roughness: 0.95 })); f.rotation.x = -Math.PI / 2; f.position.set(0, -0.03, mid); f.receiveShadow = true;
			// leave a hole for the see-through ice
			var s = new T.Shape(); s.moveTo(-w / 2, -l / 2); s.lineTo(w / 2, -l / 2); s.lineTo(w / 2, l / 2); s.lineTo(-w / 2, l / 2); var h = new T.Path(); h.moveTo(-G.halfW, -22.86); h.lineTo(-G.halfW, 22.86); h.lineTo(G.halfW, 22.86); h.lineTo(G.halfW, -22.86); s.holes.push(h); f.geometry = new T.ShapeGeometry(s); g.add(f); }
		if (id === "pond") {
			floor("#f4f8fc", 260, 260);
			var hill = new T.MeshStandardMaterial({ color: "#eef4fa", roughness: 1 }), rock = new T.MeshStandardMaterial({ color: "#8fa3b8", roughness: 1 });
			for (var i = 0; i < 16; i++) { var a = i / 16 * 6.283, r = 95 + (i * 37 % 30), h = 26 + (i * 53 % 30), m = new T.Mesh(new T.ConeGeometry(h * 1.1, h, 5 + i % 3), rock); m.position.set(Math.cos(a) * r, h / 2 - 4, mid + Math.sin(a) * r); m.rotation.y = i; g.add(m); var c = new T.Mesh(new T.ConeGeometry(h * 0.5, h * 0.455, 5 + i % 3), hill); c.position.set(m.position.x, h - h * 0.455 / 2 - 3.9, m.position.z); c.rotation.y = i; g.add(c); }
			var tr = new T.MeshStandardMaterial({ color: "#2e5a43", roughness: 1 }), sn = new T.MeshStandardMaterial({ color: "#f2f7fb", roughness: 1 }), cone = new T.ConeGeometry(1, 1, 8);
			for (i = 0; i < 90; i++) { var sd = i % 2 ? 1 : -1, x = sd * (7 + (i * 7919 % 260) / 10), z = -14 + (i * 104729 % 660) / 10, s = 1.6 + (i * 31 % 17) / 9; for (var k = 0; k < 3; k++) { var t = new T.Mesh(cone, k === 2 ? sn : tr); t.scale.set(s * (0.85 - k * 0.22), s * 1.3, s * (0.85 - k * 0.22)); t.position.set(x, s * (0.8 + k * 0.72), z); t.castShadow = k === 0 && Math.abs(x) < 9; g.add(t); } }
			box(3.4, 2.2, 3, "#7a4a2a", 9, 1.1, -6); var rf = new T.Mesh(new T.ConeGeometry(3.1, 1.6, 4), sn); rf.position.set(9, 3, -6); rf.rotation.y = 0.785; g.add(rf); box(0.7, 0.7, 0.05, "#ffd27a", 9, 1.3, -4.48, 0.9);
			var pg = new T.BufferGeometry(), n = 700, pa = new Float32Array(n * 3); for (i = 0; i < n; i++) { pa[i * 3] = (Math.random() - 0.5) * 34; pa[i * 3 + 1] = Math.random() * 12; pa[i * 3 + 2] = -10 + Math.random() * 54; } pg.setAttribute("position", new T.BufferAttribute(pa, 3)); this.snow = new T.Points(pg, new T.PointsMaterial({ color: "#ffffff", size: 0.07, transparent: true, opacity: 0.85 })); g.add(this.snow);
		} else if (id === "club") {
			floor("#7c6a55", 26, 60);
			[-1, 1].forEach(function (s) { box(0.3, 5, 60, "#e9e0d0", s * 13, 2.5, mid); for (var q = 0; q < 2; q++) { var ice = new T.Mesh(new T.PlaneGeometry(4.6, 45), new T.MeshStandardMaterial({ color: "#e4eef6", roughness: 0.3 })); ice.rotation.x = -Math.PI / 2; ice.position.set(s * (5.4 + q * 4.9), -0.01, mid); if (q === 0) g.add(ice); [0, G.nearTee].forEach(function (tz) { if (q) return; [["#1f7a4c", 1.829, 1.219], ["#cf2f35", 0.61, 0.15]].forEach(function (c) { var d = decal(new T.RingGeometry(c[2], c[1], 48), c[0], 1); d.position.set(s * 5.4, 0, tz); g.add(d); }); }); } });
			box(26, 5, 0.3, "#5a4634", 0, 2.5, -9); box(26, 5, 0.3, "#5a4634", 0, 2.5, 46);
			for (var w = -3; w <= 3; w++) { box(2.6, 1.5, 0.1, "#ffe6b0", w * 3.4, 2.5, -8.8, 0.55); }
			for (var b = 0; b < 9; b++) box(26, 0.25, 0.3, "#6b5138", 0, 4.9, -6 + b * 6);
			for (b = 0; b < 8; b++) [-3, 3].forEach(function (x) { box(0.25, 0.08, 3.4, "#fffbe8", x, 4.6, -3 + b * 6, 1); });
			var sg = new T.Mesh(new T.PlaneGeometry(6, 0.9), new T.MeshBasicMaterial({ map: S3.canvasTex(900, 135, function (c) { c.fillStyle = "#1e2d42"; c.fillRect(0, 0, 900, 135); c.fillStyle = "#f6d98a"; c.font = "800 84px Georgia, serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("MES CURLING CLUB", 450, 72); }) })); sg.position.set(0, 4.05, -8.75); g.add(sg);
		} else {
			floor("#18222f", 60, 90);
			[-1, 1].forEach(function (s) {
				var sd = new T.Mesh(new T.PlaneGeometry(45, 0.85), new T.MeshBasicMaterial({ map: S3.canvasTex(2048, 40, function (c, w, h) { c.fillStyle = "#12356b"; c.fillRect(0, 0, w, h); c.fillStyle = "#fff"; c.font = "700 27px system-ui"; c.textBaseline = "middle"; for (var i = 0; i < 6; i++) c.fillText(["MES.FM", "HURRY HARD!", "GOOD CURLING"][i % 3], 40 + i * 340, 21); }) })); sd.position.set(s * 4.4, 0.42, mid); sd.rotation.y = -s * Math.PI / 2; g.add(sd);
				for (var r = 0; r < 9; r++) box(1.0, 0.45, 52, r % 2 ? "#223043" : "#1d2939", s * (6.2 + r), 0.55 + r * 0.55, mid);
			});
			for (var e = 0; e < 8; e++) box(24, 0.45, 1, e % 2 ? "#223043" : "#1d2939", 0, 0.55 + e * 0.55, -9.5 - e);
			this.crowd = S3.crowd(1100, function (i) { if (i < 900) { var s = i % 2 ? 1 : -1, r = (i >> 1) % 9; return [s * (6.2 + r), 0.8 + r * 0.55, -7 + ((i >> 1) / 450 * 50 + (r * 0.37)) % 50]; } var q = i - 900, rr = q % 8; return [-11.5 + (q >> 3) * 0.93 + rr * 0.1, 0.8 + rr * 0.55, -9.5 - rr]; }); g.add(this.crowd);
			for (var l = 0; l < 7; l++) [-2.2, 2.2].forEach(function (x) { box(0.9, 0.1, 2.6, "#f4f9ff", x, 9.5, -3 + l * 7, 1.2); var mr = box(0.9, 0.02, 2.6, "#f4f9ff", x, -9.5, -3 + l * 7, 0.9); mr.receiveShadow = false; });
			for (l = 0; l < 14; l++) box(40, 0.18, 0.18, "#2b394c", 0, 10.4, -10 + l * 4);
			var sb = new T.Mesh(new T.PlaneGeometry(6.4, 1.9), new T.MeshBasicMaterial()); sb.position.set(0, 6.4, -13); g.add(sb); this.board = sb;
		}
		if (id !== "arena") this.board = null;
		this.boardKey = ""; this.st.kick();
	};
	View.prototype.scoreboard = function (txt) {
		if (!this.board || this.boardKey === txt.key) return; this.boardKey = txt.key;
		if (this.board.material.map) this.board.material.map.dispose();
		this.board.material.map = S3.canvasTex(1024, 304, function (c, w, h) {
			c.fillStyle = "#070b12"; c.fillRect(0, 0, w, h); c.strokeStyle = "#31415a"; c.lineWidth = 8; c.strokeRect(4, 4, w - 8, h - 8); c.textBaseline = "middle";
			txt.rows.forEach(function (r, i) { var y = 80 + i * 105; c.fillStyle = TEAM[i].main; c.fillRect(30, y - 38, 24, 76); c.fillStyle = "#fff"; c.font = "700 58px system-ui"; c.textAlign = "left"; c.fillText(r[0], 80, y); c.textAlign = "right"; c.font = "800 84px system-ui"; c.fillText(r[1], w - 50, y); });
			c.textAlign = "center"; c.fillStyle = "#9fb3cd"; c.font = "600 38px system-ui"; c.fillText(txt.foot, w / 2, 268);
		}); this.board.material.needsUpdate = true;
	};
	function ribbon(old, pts, w, mat) {
		var pos = [], idx = [];
		for (var i = 0; i < pts.length; i++) { var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, k = w * (1 + Math.max(0, pts[i][1]) * 0.0); pos.push(pts[i][0] - dy / l * k, 0, pts[i][1] + dx / l * k, pts[i][0] + dy / l * k, 0, pts[i][1] - dx / l * k); if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2); }
		var g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
		if (old) { old.geometry.dispose(); old.geometry = g; return old; }
		var m = new T.Mesh(g, mat); m.position.y = 0.002; m.renderOrder = 8; m.frustumCulled = false; return m;
	}
	function flat(col, op) { return new T.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -9 }); }
	/* what to show: {stones, live, thrower, team, ph, slide (0..1), guide, guideS, ghosts, aim, sweep, tgt, count, cam, board} */
	View.prototype.show = function (I) { this.info = I; };
	View.prototype.update = function (dt, now) {
		var I = this.info; if (!I) return;
		var self = this, sc = this.st.scene, seen = {}, t = now / 1000;
		I.stones.forEach(function (s) {
			var k = s.id + "|" + s.team, m = self.stones[k]; if (!m) { m = self.stones[k] = self.stone(s.team); sc.add(m); }
			seen[k] = 1; m.visible = s.on; m.position.set(s.x, 0, s.y); m.rotation.y = -s.ang; if (s.ang === 0 && !s.hit) m.rotation.y = 0.6 + s.id;
		});
		Object.keys(this.stones).forEach(function (k) { if (!seen[k]) { sc.remove(self.stones[k]); delete self.stones[k]; } });
		// lines on the ice
		function rib(name, pts, w, col, op) { var L = self.line[name]; if (!pts || pts.length < 2) { if (L) L.visible = false; return; } var key = pts.length + "|" + pts[pts.length - 1].join() + "|" + pts[Math.floor(pts.length / 2)].join(); if (!L || L.key !== key) { L = ribbon(L, pts, w, flat(col, op)); L.key = key; if (!self.line[name]) { sc.add(L); self.line[name] = L; } } L.visible = true; }
		rib("g", I.guide, 0.035, "#0f9d58", 0.75); rib("s", I.guideS, 0.022, "#1c7ed6", 0.5);
		if (!this.rings) { this.rings = []; for (var i = 0; i < 18; i++) { var r = new T.Mesh(new T.RingGeometry(0.115, 0.145, 40), flat("#0f9d58", 0.8)); r.rotation.x = -Math.PI / 2; r.position.y = 0.002; r.renderOrder = 9; r.visible = false; sc.add(r); this.rings.push(r); } this.halo = []; for (i = 0; i < 8; i++) { var q = new T.Mesh(new T.RingGeometry(0.17, 0.215, 40), flat("#2f9e44", 0.95)); q.rotation.x = -Math.PI / 2; q.position.y = 0.003; q.renderOrder = 9; q.visible = false; sc.add(q); this.halo.push(q); } }
		this.rings.forEach(function (r, i) { var g = I.ghosts && I.ghosts[i]; r.visible = !!g; if (g) { r.position.x = g.x; r.position.z = g.y; r.material.color.set(g.me ? "#0f9d58" : TEAM[g.team].dark); } });
		this.halo.forEach(function (r, i) { var g = I.count && I.count[i]; r.visible = !!g; if (g) { r.position.x = g.x; r.position.z = g.y; } });
		// people
		var live = I.live && I.live.on ? I.live : null, sp = live ? Math.hypot(live.vx, live.vy) : 0;
		this.crew.forEach(function (c, tm) {
			var on = tm === I.team && I.ph !== "off";
			c.skip.root.visible = c.skip.brush.visible = on && I.showCrew;
			if (on) { var bx = I.aim, hide = I.ph === "run" || I.ph === "result"; c.skip.root.position.set(hide ? 2.0 : bx + 0.3, 0, hide ? -2.6 : -0.55); c.skip.root.rotation.y = hide ? -0.35 : 0; c.skip.pose({ crouch: hide ? 0 : 0.26, lean: hide ? 0.05 : 0.35, legL: hide ? 0 : -0.95, kneeL: hide ? 0 : 1.35, legR: hide ? 0 : -0.95, kneeR: hide ? 0 : 1.35, armR: -0.75, elbowR: -0.35, armL: hide ? -0.3 : -0.5, elbowL: -0.5 }); c.skip.brush.position.set(hide ? 1.7 : bx, 0, hide ? -2.3 : 0); c.skip.brush.rotation.set(hide ? 0 : -0.12, 0, hide ? 0 : -0.1); }
			// the thrower slides out of the hack with the stone
			var tv = on && (I.ph === "aim" || I.ph === "slide" || (I.ph === "run" && live && live.y > 17)); c.thrower.root.visible = !!tv && I.showCrew;
			if (tv) {
				var y = I.ph === "aim" ? G.hack - 0.05 : I.ph === "slide" ? I.slideY + 0.72 : Math.max(G.near - 2.2, G.near + 0.75 - 2.95 * (1 - Math.exp(-(G.near - live.y) / 5)));
				var low = I.ph !== "aim"; c.thrower.root.position.set(-0.05, 0, y); c.thrower.root.rotation.y = Math.PI;
				c.thrower.pose(low ? { crouch: 0.55, lean: 1.05, nod: -0.8, legL: -1.9, kneeL: 1.75, legR: 1.15, kneeR: 0.25, armR: I.ph === "slide" ? -1.9 : -2.1, outR: 0, armL: -1.2, outL: 0.5, elbowR: 0 } : { crouch: 0.42, lean: 0.75, nod: -0.55, legL: -1.6, kneeL: 1.9, legR: -1.3, kneeR: 2.0, armR: -1.25, armL: -1.1, outL: 0.35 });
			}
			// sweepers walk beside the running stone and brush in front of it
			c.sw.forEach(function (p, i) {
				var sd = i ? 1 : -1, vis = on && I.showCrew && (I.ph === "aim" || I.ph === "slide" || I.ph === "run"); p.root.visible = p.brush.visible = vis; if (!vis) return;
				var sy = I.ph === "run" && live ? Math.max(live.y, 0.3) : I.ph === "slide" ? I.slideY : G.near + 2.6, sx = I.ph === "run" && live ? live.x : 0, sw = I.ph === "run" && live && live.y > 0 ? I.sweep : 0, w = t * 5.5 + i * 3.1, walk = I.ph === "run" && sp > 0.15 ? Math.sin(w) * Math.min(0.5, sp * 0.25) : 0;
				var bx2 = sx + (sw ? Math.sin(t * 26 + i * 2) * 0.13 : sd * 0.42), bz = sy - (sw ? 0.3 + i * 0.13 : 0.35);
				p.root.position.set(sx + sd * 0.78, 0, sy - 0.45 + i * 0.3); p.root.rotation.y = -sd * 1.45 + (sw ? 0 : sd * -0.5);
				p.pose({ lean: sw ? 0.78 : 0.2, nod: sw ? -0.2 : 0.1, crouch: sw ? 0.1 : 0.02, legL: walk - (sw ? 0.35 : 0), legR: -walk + (sw ? 0.25 : 0), kneeL: sw ? 0.45 : Math.max(0, -walk), kneeR: Math.max(0, walk), armL: -0.95, armR: -0.7, elbowL: -0.35, elbowR: -0.6 });
				p.brush.position.set(bx2, 0, bz); var hx = sx + sd * 0.62, hz = p.root.position.z; p.brush.rotation.set(Math.atan2(hz - bz, 1.05), 0, -Math.atan2(hx - bx2, sw ? 0.95 : 1.1));
			});
		});
		if (this.crowd) { this.cheer = Math.max(0, (this.cheer || 0) - dt * 0.35); if (this.cheer > 0 || this.wasCheer) this.crowd.userData.cheer(Math.min(1, this.cheer * 1.6), t); this.wasCheer = this.cheer > 0; }
		if (this.snow) { var pa = this.snow.geometry.attributes.position; for (i = 0; i < pa.count; i++) { var yy = pa.getY(i) - dt * (0.5 + (i % 7) * 0.07); pa.setY(i, yy < 0 ? 12 : yy); } pa.needsUpdate = true; }
		if (I.board) this.scoreboard(I.board);
		// light follows the action so shadows stay sharp
		var f = live ? live.y : I.ph === "aim" || I.ph === "slide" ? (I.cam === "house" || I.cam === "skip" ? 1 : 26) : 1; this.sun.position.set(-5, 13, f + 6); this.sun.target.position.set(0, 0, f);
		this.camera(I, live);
	};
	View.prototype.camera = function (I, live) {
		var v = this.st, c = I.cam, narrow = v.w < v.h * 1.1;
		if (c === "auto") c = I.ph === "aim" ? "aim" : I.ph === "slide" ? "back" : I.ph === "run" && live ? (live.y > 7.5 ? "follow" : "near") : "near";
		if (c === "aim") return v.view([0.0, 2.7, 33.2], [0, 0.1, 9.5], 17);
		if (c === "back") return v.view([0.75, 1.5, (I.ph === "slide" ? I.slideY : 31) + 4.6], [0, 0.3, 20], 34);
		if (c === "follow") { var y = live ? live.y : I.ph === "slide" ? I.slideY : 30, x = live ? live.x : 0; return v.view([x * 0.6 + 0.35, 1.75, y + 4.4], [x * 0.75, 0.05, y - 3.5], 42); }
		if (c === "near") return v.view([0.3, 4.6, 6.6], [0, 0, 0.7], narrow ? 40 : 44);
		if (c === "skip") return v.view([-0.7, 1.55, -5.2], [0, 0.35, 9], 40);
		if (c === "house") return v.view([0, 9.8, 1.7], [0, 0, 1.69], 48);
		if (c === "tv") { var ty = live ? live.y : I.ph === "slide" ? I.slideY : I.ph === "aim" ? 28 : 1; return v.view([-5.6, 3.6, ty + 1.8], [0.4, 0, ty - 1.6], 40); }
	};
	window.CU3D = { create: create, TEAM: TEAM, ROOMS: ROOMS };
})();

/* MES Curling Simulator: the page (aiming, sweeping, match flow, 2D view, map). Physics, rules and the computer: lib.js (MESCurl);
   3D rink: view3d.js (CU3D); shared page parts: ../sport-kit/kit.js (MESSport). Debug: window.MESCurlingDebug. */
(function () {
	"use strict";
	var B = window.MESCurl, G = B.G;
	var K = window.MESSport && MESSport.kit("cu", "mes-curling:v1", { mode: "match", opp: "cpu", lv: "medium", ends: 4, per: 4, ham: "rnd", fgz: 5, hand: "normal", rel: "auto", guide: "full", ice: "normal", dim: "3d", cam: "auto", room: "arena", speed: 2, snd: true, mapBig: false, mapHide: false, pz: 0, stats: {} });
	if (!K) return;
	var S = K.S, $ = K.$, esc = K.esc, clamp = K.clamp, root = K.root;
	var NAMES = ["Red", "Yellow"], COL = ["#d92f2f", "#f2c40f"];
	var HAND = { steady: { dv: 0, da: 0 }, normal: { dv: 0.0045, da: 0.035 }, club: { dv: 0.011, da: 0.09 } };
	var g = null, ph = "aim", team = 0, id = 1, live = null, stones = [], thr = { v: 1.9, a: 0, turn: 1, rot: 3 }, sweeping = false, energy = 1, acc = 0, ev = [], slide = 0, prevS = null, cpu = null, last = null, v3 = null, seed = K.rnd(), drawN = 0, drawSum = 0, drawLog = [], result = null, coin = 0;
	var rumble = K.sound.loop("lowpass", 0.7), brush = K.sound.loop("bandpass", 0.8);
	function ice() { return B.ICE[S.ice].k; }

	/* ---------- shot puzzles: stones [team, x, y], n = tries, ok(S after, thrown stone, before) ---------- */
	function on(S2, i) { var q = S2.filter(function (s) { return s.id === i; })[0]; return !!(q && q.on); }
	var PUZ = window.MESCurlPuzzles = [
		{ name: "Draw to the four-foot", tip: "Stop your stone inside the red ring.", st: [], ok: function (A, me) { return me.on && B.dist(me) <= G.rings[2] + G.R; } },
		{ name: "Hit and stay", tip: "Knock the yellow stone out and keep yours in the house.", st: [[1, 0.1, 0.2]], ok: function (A, me) { return !on(A, 101) && B.inHouse(me); } },
		{ name: "Come around", tip: "A guard covers the middle. Curl behind it and be closest to the button.", st: [[1, 0, 3.4], [1, 0.9, -0.7]], ok: function (A) { return B.scoreEnd(A).team === 0; } },
		{ name: "Freeze", tip: "Stop touching (within 8 cm of) the yellow stone, in front of it.", st: [[1, 0, -0.3]], ok: function (A, me) { var y = A.filter(function (s) { return s.id === 101; })[0]; return me.on && y && y.on && me.y > y.y && Math.hypot(me.x - y.x, me.y - y.y) < 2 * G.R + 0.08 && Math.hypot(y.x, y.y + 0.3) < 0.35; } },
		{ name: "Raise for the win", tip: "Push your own front stone into the house so it becomes the closest.", st: [[0, 0.1, 2.9], [1, 0.75, 0.25]], ok: function (A) { return B.scoreEnd(A).team === 0 && B.scoreEnd(A).ids.indexOf(101) >= 0; } },
		{ name: "Double takeout", tip: "Remove both yellow stones with one throw.", st: [[1, -0.35, 0.5], [1, 0.3, 0.0]], ok: function (A) { return !on(A, 101) && !on(A, 102); } },
		{ name: "Peel the guard", tip: "Clear the guard away and leave your own stone in the house alone.", st: [[1, 0.1, 3.8], [0, 0.1, 0.1]], ok: function (A) { return !on(A, 101) && on(A, 102) && B.inHouse(A.filter(function (s) { return s.id === 102; })[0]); } },
		{ name: "Count three", tip: "You have two stones counting. Add a third.", st: [[0, -0.5, 0.2], [0, 0.4, -0.5], [1, 1.2, 0.9], [1, -0.1, 3.2]], ok: function (A) { var r = B.scoreEnd(A); return r.team === 0 && r.points >= 3; } }
	];

	/* ---------- flow ---------- */
	function mkStone(t, x, y) { var s = B.newStone(id++, t, x, y); s.ang = (s.id * 1.3) % 6; return s; }
	function newGame() {
		clearTimeout(tm); K.hideBanner(); live = null; result = null; last = null; ev = []; stones = []; seed = K.rnd(); id = 1; prevS = null; sweeping = false; $("load").hidden = !!v3 || S.dim === "2d";
		coin = S.ham === "rnd" ? (Math.random() < 0.5 ? 0 : 1) : S.ham === "me" ? 0 : 1;
		g = B.create({ ends: S.ends, stones: S.per, fgz: S.fgz, hammer: coin, ice: ice(), seed: seed }); drawN = 0; drawSum = 0; drawLog = [];
		if (S.mode === "puzzle") loadPuz();
		if (S.mode === "practice" && S.pos) stones = S.pos.map(function (p) { return mkStone(p[0], p[1], p[2]); });
		sync(); next();
	}
	function loadPuz() { stones = PUZ[S.pz].st.map(function (p, i) { var s = B.newStone(101 + i, p[0], p[1], p[2]); s.ang = i * 2 + 0.5; return s; }); id = 1; }
	function isCpu(t) { return S.mode === "match" && S.opp === "cpu" && t === 1; }
	var tm = 0;
	function next() {
		live = null; result = null; energy = 1; sweeping = false; prevS = null; count = null;
		if (S.mode === "match") { stones = g.S; if (g.win) return over(); team = B.turnOf(g); } else team = 0;
		ph = "aim"; keepAim();
		if (isCpu(team)) { ph = "think"; render(); tm = setTimeout(function () { cpu = B.ai(g, team, S.lv, seed + "|" + g.end + "|" + g.n); thr = { v: cpu.thr.v, a: cpu.thr.a, turn: cpu.thr.turn, rot: cpu.thr.rot }; tm = setTimeout(function () { startThrow(true); }, 650); }, 380); return; }
		cpu = null; render();
	}
	/* a sensible first aim: draw to the button (in a puzzle: at the first yellow stone) */
	var aimed = null;
	function keepAim() { if (isCpu(team)) return; if (S.mode === "puzzle" && aimed !== "p" + S.pz) { aimed = "p" + S.pz; thr = B.drawTo(0, 0.1, thr.turn, ice()); } else if (aimed === null || S.mode === "match" || S.mode === "draw") { aimed = "x"; thr = B.drawTo(0, 0, thr.turn, ice()); } }
	function startThrow(auto) {
		if (ph !== "aim" && ph !== "think") return;
		K.hideBanner();
		var t = { v: thr.v, a: thr.a, turn: thr.turn, rot: thr.rot };
		if (!auto) { var h = HAND[S.hand], r = Math.random; t.v *= 1 + (r() + r() + r() - 1.5) * 1.6 * h.dv; t.a += (r() + r() + r() - 1.5) * 1.6 * h.da; }
		last = { thr: t, S: B.copy(stones), team: team };
		live = B.newStone(id++, team, 0.02, G.hack - 0.45); live.ang = 0; slide = 0; ph = "slide"; relErr = null; ev = []; acc = 0;
		K.sound.noise(1.6, "lowpass", 260, 420, 0.7, 0.16, 0.6); render(); kick();
	}
	/* the slide from the hack to the hog line; with "time it yourself" the bar shows when to let go */
	var SLIDE = 2.4, relErr = null;
	function slideY(u) { var e = u * u * (3 - 2 * u) * 0.45 + u * 0.55; return G.hack - 0.45 + (G.near - (G.hack - 0.45)) * e; }
	function release() { if (ph === "slide" && S.rel === "time" && !cpu && relErr === null && slide > 0.35) { relErr = clamp((slide - 0.86) / 0.14, -3, 1); K.sound.tone(0.07, "sine", 700, 900, 0.12); toastRel(); } }
	function toastRel() { var e = Math.abs(relErr); hint(e < 0.16 ? "Perfect release!" : relErr < 0 ? "A bit early: lighter" : "A bit late: heavier"); }
	function launch() {
		var t = last.thr; if (S.rel === "time" && !cpu) { if (relErr === null) relErr = 1; t.v *= 1 + clamp(relErr, -1.6, 1.2) * 0.022; }
		B.launch(live, t); stones = stones.concat([live]); ph = "run"; render();
	}
	var tSweep = 0;
	function stepRun(dt) {
		acc += dt; var moving = true;
		while (acc >= 0.01 && moving) {
			acc -= 0.01;
			var can = live.on && !live.hit && live.y > 0 && live.vy < 0;
			if (cpu) { tSweep -= 0.01; if (tSweep <= 0) { tSweep = 0.3; cpu.sw = can && energy > 0.05 ? B.aiSweep(stones, live, cpu.tgt, ice()) : 0; } }
			var want = can && (cpu ? cpu.sw : sweeping) ? 1 : 0;
			energy = clamp(energy + (want ? -0.01 / 15 : 0.01 / 30), 0, 1);
			swNow = want ? 0.4 + 0.6 * energy : 0;
			moving = B.step(stones, 0.01, swNow, ice(), ev);
		}
		while (ev.length) { var e = ev.shift(); if (e.t === "hit") { var v = clamp(e.v / 3, 0.05, 1); K.sound.tone(0.18, "triangle", 420, 180, 0.5 * v); K.sound.noise(0.09, "bandpass", 1500, 500, 1, 0.5 * v); if (v > 0.5 && v3) v3.cheer = 0.6; } else if (e.t === "out") K.sound.noise(0.12, "lowpass", 300, 150, 0.8, 0.2); }
		if (!moving) finish();
	}
	var swNow = 0, count = null;
	function finish() {
		ev = []; B.settle(stones, ev); var hog = ev.some(function (e) { return e.t === "hog"; }); ev = []; rumble(0); brush(0); swNow = 0; ph = "result"; sweeping = false;
		var me = live, txt = "", wait = 1500;
		if (S.mode === "match") {
			prevS = null; var f = B.finishThrow(g, stones, team); stones = g.S;
			if (f.fgz) { txt = "Free guard zone: the guard goes back"; wait = 2600; } else txt = hog ? "Hogged: it did not cross the hog line" : !me.on ? "Out of play" : B.inHouse(me) ? (B.scoreEnd(stones).ids[0] === me.id ? "Shot stone! " : "In the house, ") + Math.round(B.dist(me) * 100) + " cm from the button" : B.isGuard(me) ? "A guard" : "";
			if (f.end) { live = null; render(); tm = setTimeout(function () { endCard(f.end); }, 1300 / (S.speed > 2 ? 2 : 1)); if (txt) K.banner('<span class="sp-bigt">' + esc(txt) + "</span>"); return; }
		} else if (S.mode === "draw") {
			var d = me.on && B.inHouse(me) ? Math.max(0, B.dist(me) * 100) : 199.6; drawN++; drawSum += d; drawLog.push(d); txt = me.on && B.inHouse(me) ? d.toFixed(1) + " cm" : "Not in the house: 199.6 cm"; if (d < 20) K.sound.cheer(0.8);
		} else if (S.mode === "puzzle") {
			var ok = PUZ[S.pz].ok(stones, me); txt = ok ? "Solved! ⭐" : "Not yet"; if (ok) { S.stats.pz = S.stats.pz || {}; S.stats.pz[S.pz] = 1; K.save(); K.sound.cheer(1); if (v3) v3.cheer = 1; paintPuz(); render(); return K.banner('<span class="sp-bigt">Solved! ⭐</span><br>' + esc(PUZ[S.pz].name), [{ t: S.pz < PUZ.length - 1 ? "Next puzzle ▶" : "First puzzle", fn: function () { S.pz = (S.pz + 1) % PUZ.length; K.save(); paintPuz(); newGame(); } }, { t: "Again", fn: newGame }]); }
		} else { stones = stones.filter(function (s) { return s.on; }); savePos(); txt = me.on ? (B.inHouse(me) ? Math.round(B.dist(me) * 100) + " cm from the button" : "") : hog ? "Hogged" : "Out of play"; }
		if (txt) K.banner('<span class="sp-bigt">' + esc(txt) + "</span>"); render();
		clearTimeout(tm); tm = setTimeout(function () {
			K.hideBanner();
			if (S.mode === "puzzle") { loadPuz(); next(); }
			else if (S.mode === "draw") { stones = []; if (drawN >= 6) drawOver(); else next(); }
			else next();
		}, wait);
	}
	function savePos() { S.pos = stones.filter(function (s) { return s.on; }).slice(0, 16).map(function (s) { return [s.team, +s.x.toFixed(3), +s.y.toFixed(3)]; }); K.save(); }
	function who(t) { return S.opp === "cpu" ? (t === 0 ? "You" : "The computer") : NAMES[t]; }
	function endCard(e) {
		var r = B.scoreEnd(stones); count = stones.filter(function (s) { return r.ids.indexOf(s.id) >= 0; }); ph = "endcard";
		var h = r.team < 0 ? '<span class="sp-bigt">Blank end</span><br>Nobody scores. ' + esc(who(g.hammer)) + (g.hammer === 0 && S.opp === "cpu" ? " keep" : " keeps") + " the hammer." : '<span class="sp-bigt">' + esc(who(r.team)) + (S.opp === "cpu" && r.team === 0 ? " score " : " scores ") + r.points + "</span><br>" + (r.points > 1 ? r.points + " stones are" : "One stone is") + " closer to the button than the other team's best.";
		if (r.team === 0 || S.opp === "local") { K.sound.cheer(r.points / 3); if (v3) v3.cheer = Math.min(1.2, 0.5 + r.points * 0.2); }
		var en = g.end; B.nextEnd(g); stones = stones.slice(); render();
		K.banner(h + "<br><b>" + g.total[0] + " – " + g.total[1] + "</b>", [{ t: g.win ? "See the result" : g.end > g.ends ? "Extra end ▶" : "End " + g.end + " ▶", fn: function () { K.hideBanner(); if (g.win) return over(); count = null; next(); } }]);
	}
	function over() {
		ph = "over"; live = null; var w = g.win.p, a = g.total;
		if (S.opp === "cpu") { var st = S.stats.m = S.stats.m || {}, q = st[S.lv] = st[S.lv] || { w: 0, l: 0, pf: 0, pa: 0 }; q[w === 0 ? "w" : "l"]++; q.pf += a[0]; q.pa += a[1]; K.save(); }
		if (w === 0 || S.opp === "local") K.sound.cheer(1.2); if (v3) v3.cheer = 1.4; render();
		overBanner('<span class="sp-bigt">' + (S.opp === "cpu" ? (w === 0 ? "You win " : "The computer wins ") : NAMES[w] + " wins ") + Math.max(a[0], a[1]) + "–" + Math.min(a[0], a[1]) + "</span>" + (g.win.why === "extra" ? "<br>in an extra end" : g.win.why === "early" ? "<br>The other team can no longer catch up." : ""));
	}
	function drawOver() {
		ph = "over"; var avg = drawSum / 6, best = S.stats.draw, rec = best === undefined || drawSum < best; if (rec) { S.stats.draw = +drawSum.toFixed(1); K.save(); K.sound.cheer(1); } render();
		overBanner('<span class="sp-bigt">' + drawSum.toFixed(1) + " cm</span><br>in total for six draws, " + avg.toFixed(1) + " cm on average." + (rec ? "<br><b>A new best!</b>" : "<br>Your best: " + best.toFixed(1) + " cm"));
	}
	function overBanner(h) { var b = [{ t: "Play again ↺", fn: newGame }]; if (window.MESScoreShare) b.push({ t: MESScoreShare.label(), fn: share }); K.banner(h, b); }
	function share() {
		var o = { game: "curling", name: "MES Curling Simulator", accent: "#1c5fb8", icon: "/curling/img/logo.png", tag: "curling", url: "https://mes.fm/curling" };
		if (S.mode === "draw") { o.title = drawSum.toFixed(1) + " cm"; o.sub = "Draw contest, six stones"; o.stats = [["Average", (drawSum / 6).toFixed(1) + " cm"], ["Best stone", Math.min.apply(null, drawLog).toFixed(1) + " cm"]]; o.text = "🥌 Six draws to the button, " + (drawSum / 6).toFixed(1) + " cm away on average in MES Curling!"; }
		else { var w = g.win.p === 0, a = g.total, lv = B.LEVELS[S.lv].name; o.title = a[0] + "–" + a[1]; o.sub = g.ends + (g.ends === 1 ? " end, " : " ends, ") + (S.opp === "cpu" ? "against the " + lv + " computer" : "red against yellow"); o.stats = [["Ends", g.score[0].length], ["Stones each", g.per], ["Best end", Math.max.apply(null, g.score[w ? 0 : 1])]]; o.text = "🥌 " + (S.opp === "cpu" ? (w ? "I beat the " + lv + " computer " : "I lost to the " + lv + " computer ") + a[0] + "–" + a[1] : NAMES[g.win.p] + " won " + Math.max(a[0], a[1]) + "–" + Math.min(a[0], a[1])) + " in MES Curling!"; }
		o.board = { w: 5, h: 5, draw: function (c) { c.fillStyle = "#e9f1f8"; c.fillRect(0, 0, 5, 5); [["#1c5fb8", 1.829], ["#f7fafc", 1.219], ["#cf2f35", 0.61], ["#f7fafc", 0.152]].forEach(function (q) { c.fillStyle = q[0]; c.beginPath(); c.arc(2.5, 2.5, q[1] * 1.2, 0, 7); c.fill(); }); [[0, 0.3, 0.2], [1, -0.9, 0.5], [0, 0.9, -0.8], [1, -0.4, -1.3]].forEach(function (s) { c.fillStyle = "#777c83"; c.beginPath(); c.arc(2.5 + s[1], 2.5 + s[2], 0.26, 0, 7); c.fill(); c.fillStyle = COL[s[0]]; c.beginPath(); c.arc(2.5 + s[1], 2.5 + s[2], 0.17, 0, 7); c.fill(); }); } };
		MESScoreShare.open(o);
	}

	/* ---------- aiming ---------- */
	// the weight slider: the first 62% = stopping points from the hog line to just behind the house, the rest = hits up to 4 m/s
	function wOf(v) { var y = G.near - B.distFor(v, ice()), vb = B.speedFor(G.near + 3, ice()); return y > -3 ? clamp((6 - y) / 9, 0, 1) * 620 : 620 + clamp((v - vb) / (4 - vb), 0, 1) * 380; }
	function vOf(w) { var vb = B.speedFor(G.near + 3, ice()); return w <= 620 ? B.speedFor(G.near - (6 - w / 620 * 9), ice()) : vb + (4 - vb) * (w - 620) / 380; }
	function canAim() { return ph === "aim" && !isCpu(team); }
	function aimAt(x, y) {
		if (!canAim()) return;
		var hit = stones.filter(function (s) { return s.on && Math.hypot(s.x - x, s.y - y) < 0.2; })[0];
		if (hit) { thr = B.through(hit.x, hit.y + 0.2, Math.max(3.0, thr.v > 2.6 ? thr.v : 3.1), thr.turn, ice()); hint("Hit weight at the " + NAMES[hit.team].toLowerCase() + " stone"); }
		else thr = B.drawTo(clamp(x, -1.9, 1.9), clamp(y, -2, 6), thr.turn, ice());
		thr.a = clamp(thr.a, -2.6, 2.6); tgt = { x: x, y: y, hit: !!hit }; render();
	}
	var tgt = null;
	function setTurn(t) { if (!canAim() || thr.turn === t) return; var e = B.play([], 0, 0, thr, { ice: ice(), dt: 0.02 }).stone, y = G.near - B.distFor(thr.v, ice()); if (tgt && !tgt.hit) { thr.turn = t; aimAt(tgt.x, tgt.y); return; } if (tgt && tgt.hit) { thr.turn = t; aimAt(tgt.x, tgt.y); return; } thr.turn = t; if (y > -2) thr = B.drawTo(e.x, y, t, ice()); render(); }
	var gKey = "", gv = null;
	function guide() {
		if (S.guide === "off" || !canAim()) return null;
		var k = [thr.v.toFixed(4), thr.a.toFixed(3), thr.turn, S.ice, stones.map(function (s) { return s.x.toFixed(3) + s.y.toFixed(3) + s.on; }).join()].join("|");
		if (k === gKey) return gv; gKey = k;
		var a = B.play(stones, -1, team, thr, { ice: ice(), path: true }), b = B.play([], -1, team, thr, { ice: ice(), path: true, sweep: function (t, s) { return s.y > 0 ? 0.8 : 0; } });
		var full = B.play(stones, -1, team, thr, { ice: ice() });
		gv = { path: a.path, sweep: b.path, S: full.S }; return gv;
	}
	function ghosts() { var q = guide(); if (!q || S.guide !== "full") return null; var by = {}; stones.forEach(function (s) { by[s.id] = s; }); return q.S.filter(function (s) { var o = by[s.id]; return s.on && (!o || Math.hypot(o.x - s.x, o.y - s.y) > 0.03); }).map(function (s) { return { x: s.x, y: s.y, team: s.team, me: s.id === -1 }; }); }

	/* ---------- drawing ---------- */
	var dark = K.dark;
	/* a piece of the sheet from above into a canvas: box = {x, y, w, h} px, y0..y1 = sheet metres from top to bottom */
	function sheet2D(c, X, Y, k, y0, y1, x0) {
		x0 = x0 === undefined ? -G.halfW : x0;
		c.save(); c.fillStyle = "#e9f1f8"; c.fillRect(X(-G.halfW), Y(y0), G.halfW * 2 * k, (y1 - y0) * k); c.beginPath(); c.rect(X(-G.halfW), Y(y0), G.halfW * 2 * k, (y1 - y0) * k); c.clip();
		[0, G.nearTee].forEach(function (ty) { [["#2a6cc2", 1.829], ["#f9fbfd", 1.219], ["#d23a40", 0.61], ["#f9fbfd", 0.152]].forEach(function (q) { c.fillStyle = q[0]; c.beginPath(); c.arc(X(0), Y(ty), q[1] * k, 0, 7); c.fill(); }); ln(ty, "#33445a", 1); ln(ty ? ty + 1.829 : -1.829, "#33445a", 1); });
		ln(G.hog, "#c22329", Math.max(2, 0.1 * k)); ln(G.near, "#c22329", Math.max(2, 0.1 * k));
		c.strokeStyle = "#33445a"; c.lineWidth = 0.8; c.beginPath(); c.moveTo(X(0), Y(y0)); c.lineTo(X(0), Y(y1)); c.stroke();
		function ln(y, col, w) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(X(-G.halfW), Y(y)); c.lineTo(X(G.halfW), Y(y)); c.stroke(); }
		var q = guide();
		if (q) { path(q.sweep, "rgba(28,95,184,.75)", 1.6, [4, 4]); path(q.path, "#0b7a3e", 2.4); }
		function path(p, col, w, dash) { c.strokeStyle = col; c.lineWidth = w; c.setLineDash(dash || []); c.beginPath(); p.forEach(function (z, i) { if (i) c.lineTo(X(z[0]), Y(z[1])); else c.moveTo(X(z[0]), Y(z[1])); }); c.stroke(); c.setLineDash([]); }
		var r = Math.max(3, G.R * k);
		(ghosts() || []).forEach(function (s) { c.strokeStyle = s.me ? "#0b7a3e" : "#5a4a10"; c.lineWidth = 1.8; c.setLineDash([3, 3]); c.beginPath(); c.arc(X(s.x), Y(s.y), r, 0, 7); c.stroke(); c.setLineDash([]); });
		if (canAim()) { c.strokeStyle = "#111"; c.lineWidth = 2; c.beginPath(); c.moveTo(X(thr.a) - 5, Y(0) - 5); c.lineTo(X(thr.a) + 5, Y(0) + 5); c.moveTo(X(thr.a) + 5, Y(0) - 5); c.lineTo(X(thr.a) - 5, Y(0) + 5); c.stroke(); }
		var all = ph === "slide" ? stones.concat([live]) : stones, cn = count ? count.map(function (s) { return s.id; }) : [];
		all.forEach(function (s) { if (!s || !s.on) return; drawStone(c, X(s.x), Y(s.y), r, s.team, s.ang, cn.indexOf(s.id) >= 0); });
		c.restore();
	}
	function drawStone(c, x, y, r, t, ang, mark) { if (mark) { c.strokeStyle = "#2f9e44"; c.lineWidth = Math.max(3, r * 0.35); c.beginPath(); c.arc(x, y, r * 1.35, 0, 7); c.stroke(); } c.fillStyle = "#70757c"; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.strokeStyle = "rgba(0,0,0,.55)"; c.lineWidth = 1; c.stroke(); c.fillStyle = COL[t]; c.beginPath(); c.arc(x, y, r * 0.68, 0, 7); c.fill(); if (r > 5) { c.strokeStyle = "rgba(0,0,0,.6)"; c.lineWidth = Math.max(1.5, r * 0.18); c.lineCap = "round"; c.beginPath(); c.moveTo(x - Math.cos(ang) * r * 0.4, y - Math.sin(ang) * r * 0.4); c.lineTo(x + Math.cos(ang) * r * 0.5, y + Math.sin(ang) * r * 0.5); c.stroke(); } }
	var MP = null;
	function drawMap() {
		var cv = $("map"), st = $("stage"), hide = S.mapHide || S.dim === "2d"; cv.hidden = $("maptools").hidden = hide; $("mapshow").hidden = !S.mapHide || S.dim === "2d"; if (hide) { $("zoom").style.top = "60px"; $("zoom").style.right = "10px"; $("camreset").style.setProperty("--rt", "106px"); return; }
		var short = st.clientHeight, w = Math.round(Math.min(st.clientWidth * (S.mapBig ? 0.44 : 0.29), (short - 150) * (S.mapBig ? 0.62 : 0.5), S.mapBig ? 330 : 210)); w = Math.max(86, w); var k = w / (G.halfW * 2), h = Math.round(k * 8.9);
		var c = K.canvas(cv, w, h), X = function (x) { return w / 2 + x * k; }, Y = function (y) { return (y + 2.2) * k; }; MP = { k: k, w: w };
		sheet2D(c, X, Y, k, -2.2, 6.7); $("maptools").style.top = $("zoom").style.top = h + 18 + "px"; $("zoom").style.right = "96px"; $("camreset").style.setProperty("--rt", h + 64 + "px");
	}
	var FP = null;
	function draw2D() {
		$("map").hidden = $("maptools").hidden = $("mapshow").hidden = true; var st = $("stage"), w = st.clientWidth, h = st.clientHeight; if (w < 60 || h < 60) return; var c = K.canvas($("cv"), w, h); c.fillStyle = dark() ? "#10161f" : "#26323f"; c.fillRect(0, 0, w, h);
		// big house plus, on the right, the whole sheet
		var lw = Math.min(64, w * 0.13), k2 = Math.min(lw / (G.halfW * 2), (h - 20) / 45), k = Math.min((w - lw - 24) / (G.halfW * 2), (h - 16) / 8.9), ox = 8 + (w - lw - 24) / 2; FP = { k: k, ox: ox, oy: 8 };
		sheet2D(c, function (x) { return ox + x * k; }, function (y) { return 8 + (y + 2.2) * k; }, k, -2.2, 6.7);
		sheet2D(c, function (x) { return w - 8 - lw / 2 + x * k2; }, function (y) { return 10 + (y + 5) * k2; }, k2, -5, 40);
	}
	function showCam() { return ph === "aim" || ph === "think" ? "aim" : ph === "endcard" || ph === "over" || ph === "result" ? "result" : ph; }
	function frame(dt) {
		if (ph === "slide") { slide += dt / SLIDE * (cpu ? 1.4 : 1); live.x = 0.02 * (1 - slide); live.y = slideY(Math.min(1, slide)); live.ang = last.thr.turn * Math.max(0, slide - 0.75) * 0.5; if (S.rel === "time" && !cpu) $("tm").style.top = clamp(slide / 1 * 58 - (0.86 * 58 - 50), 0, 97) + "%"; if (slide >= 1) launch(); }
		else if (ph === "run") { stepRun(dt * S.speed); if (ph === "run") { var v = Math.hypot(live.vx, live.vy), any = stones.some(function (s) { return s.on && Math.abs(s.vx) + Math.abs(s.vy) > 0.1; }); rumble(any ? 0.05 + Math.min(0.12, v * 0.045) : 0, 130 + v * 90); brush(swNow ? 0.12 + 0.1 * Math.abs(Math.sin(performance.now() / 60)) : 0, 2600); $("en").style.width = energy * 100 + "%"; $("en").style.background = energy > 0.5 ? "#40c057" : energy > 0.2 ? "#fab005" : "#fa5252"; } }
		if (S.dim === "2d") draw2D(); else drawMap();
		if (v3) v3.show({ stones: ph === "slide" ? stones.concat([live]) : stones, live: ph === "run" || ph === "result" ? live : ph === "slide" ? live : null, team: team, ph: showCam(), slideY: live ? live.y : 0, guide: canAim() && guide() ? guide().path : null, guideS: canAim() && guide() ? guide().sweep : null, ghosts: canAim() ? ghosts() : null, aim: thr.a, sweep: swNow, count: count, cam: S.cam, showCrew: true, board: board() });
	}
	function board() { var m = S.mode === "match"; return m ? { key: [g.total, g.end, S.opp].join(), rows: [[S.opp === "cpu" ? "YOU" : "RED", g.total[0]], [S.opp === "cpu" ? "COMPUTER" : "YELLOW", g.total[1]]], foot: g.win ? "FINAL" : g.end > g.ends ? "EXTRA END" : "END " + g.end + " OF " + g.ends } : { key: S.mode + drawN, rows: [["MES CURLING", ""], [{ draw: "DRAW CONTEST", puzzle: "SHOT PUZZLES", practice: "PRACTICE" }[S.mode], S.mode === "draw" ? drawN + "/6" : ""]], foot: "mes.fm/curling" }; }
	/* one loop: the 3D stage drives it; in 2D (or without WebGL) our own */
	var loopOn = false, lt = 0;
	function kick() {
		if (S.dim === "3d" && v3) { v3.st.kick(); return; }
		if (loopOn) return; loopOn = true; lt = 0;
		requestAnimationFrame(function lp(now) { var dt = lt ? Math.min(0.1, (now - lt) / 1000) : 0; lt = now; frame(dt); if (document.hidden || (S.dim === "3d" && v3) || !(ph === "slide" || ph === "run")) { loopOn = false; return; } requestAnimationFrame(lp); });
	}
	function hint(t) { $("hint").textContent = t; }
	function render() {
		var m = S.mode === "match", mine = canAim();
		[].forEach.call(root.querySelectorAll(".cu-m"), function (e) { e.hidden = !m; }); [].forEach.call(root.querySelectorAll(".cu-c"), function (e) { e.hidden = !m || S.opp !== "cpu"; });
		$("puz").hidden = S.mode !== "puzzle"; $("prac").hidden = S.mode !== "practice";
		var st = "";
		if (m && g) st = ph === "over" ? "Game over" : (g.end > g.ends ? "Extra end" : "End " + g.end + " of " + g.ends) + " · " + (ph === "think" ? "the computer is thinking" : (S.opp === "cpu" ? (team === 0 ? "your stone" : "the computer's stone") : NAMES[team] + "'s stone") + " (" + B.left(g, team) + " left)" + (g.hammer === team ? " · has the hammer" : ""));
		else if (S.mode === "draw") st = ph === "over" ? "Finished: " + drawSum.toFixed(1) + " cm" : "Draw contest · stone " + Math.min(6, drawN + 1) + " of 6 · " + drawSum.toFixed(1) + " cm so far";
		else if (S.mode === "puzzle") st = "Puzzle " + (S.pz + 1) + ": " + PUZ[S.pz].tip; else st = "Practice: throw as often as you like";
		$("status").textContent = st;
		$("score").hidden = !m;
		if (m && g) { var n = Math.max(g.ends, g.score[0].length), h = '<table class="cu-stbl"><tr><th class="cu-nm">End</th>'; for (var i = 0; i < n; i++) h += "<th>" + (i < g.ends ? i + 1 : "+") + "</th>"; h += '<th class="cu-tot">Total</th></tr>'; [0, 1].forEach(function (t) { h += '<tr class="' + (t === team && ph !== "over" ? "is-turn" : "") + '"><td class="cu-nm"><span class="' + (t ? "cu-doty" : "cu-dotr") + '"></span>' + (S.opp === "cpu" ? ["You", "Computer"][t] : NAMES[t]) + (g.hammer === t && !g.win ? ' <span title="Has the last stone (hammer)">🔨</span>' : "") + "</td>"; for (var j = 0; j < n; j++) h += "<td>" + (g.score[t][j] === undefined ? "" : g.score[t][j]) + "</td>"; h += '<td class="cu-tot">' + g.total[t] + "</td></tr>"; }); $("score").innerHTML = h + "</table>"; }
		$("left").hidden = !mine; var go = $("go"), run = ph === "run" && !cpu, tim = ph === "slide" && S.rel === "time" && !cpu;
		go.hidden = !(mine || run || tim); go.textContent = mine ? "Throw" : tim ? "Let go" : "Sweep"; $("energy").hidden = !run; $("time").hidden = !tim;
		$("w").value = Math.round(wOf(thr.v)); $("a").value = Math.round(thr.a * 100); var yy = G.near - B.distFor(thr.v, ice());
		$("wv").textContent = B.weightName(yy) + " · " + thr.v.toFixed(2) + " m/s"; $("av").textContent = Math.abs(thr.a) < 0.02 ? "centre" : Math.round(Math.abs(thr.a) * 100) + " cm " + (thr.a > 0 ? "right" : "left");
		$("tl").setAttribute("aria-pressed", String(thr.turn < 0)); $("tr").setAttribute("aria-pressed", String(thr.turn > 0));
		if (mine) hint(S.mode === "puzzle" ? PUZ[S.pz].name : S.dim === "2d" || !S.mapHide ? (K.TOUCH ? "Tap" : "Click") + " the house where the stone should stop" : ""); else if (run) hint("Hold Sweep: further and straighter"); else if (tim) hint("Tap when the line is in the green"); else hint(ph === "think" ? "The computer is thinking…" : "");
		$("camreset").hidden = !(v3 && v3.st.moved() && S.dim === "3d"); $("zoom").hidden = S.dim !== "3d";
		if (S.dim === "2d" || !v3) frame(0); kick();
	}
	function sync() { $("dim").textContent = S.dim === "3d" ? "2D" : "3D"; $("3d").hidden = S.dim !== "3d"; $("cv").hidden = S.dim !== "2d"; $("cam").hidden = $("room").hidden = S.dim !== "3d"; if (S.dim === "2d") $("load").hidden = true; }
	function paintPuz() { var d = S.stats.pz || {}; $("puz").innerHTML = PUZ.map(function (p, i) { return '<button type="button" data-i="' + i + '" aria-pressed="' + (i === S.pz) + '"><b>' + (i + 1) + ". " + esc(p.name) + (d[i] ? " ⭐" : "") + "</b><small>" + esc(p.tip) + "</small></button>"; }).join(""); }

	/* ---------- controls ---------- */
	function mapXY(e, cv) { var r = cv.getBoundingClientRect(); if (cv === $("map")) return { x: (e.clientX - r.left - r.width / 2) / MP.k, y: (e.clientY - r.top) / MP.k - 2.2 }; return { x: (e.clientX - r.left - FP.ox) / FP.k, y: (e.clientY - r.top - FP.oy) / FP.k - 2.2 }; }
	[$("map"), $("cv")].forEach(function (cv) {
		var drag = null;
		cv.addEventListener("pointerdown", function (e) { if (!canAim()) return; e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (x) { /* ok */ } var p = mapXY(e, cv); if (S.mode === "practice") { drag = stones.filter(function (s) { return s.on && Math.hypot(s.x - p.x, s.y - p.y) < 0.24; })[0] || null; if (drag) { cv._m = 0; return; } } cv._d = 1; aimAt(p.x, p.y); });
		cv.addEventListener("pointermove", function (e) { if (drag) { var p = mapXY(e, cv); cv._m++; drag.x = clamp(p.x, -2.22, 2.22); drag.y = clamp(p.y, -1.95, 6.2); stones.forEach(function (s) { if (s !== drag && s.on) { var dx = drag.x - s.x, dy = drag.y - s.y, d = Math.hypot(dx, dy); if (d < 0.291 && d > 0) { drag.x = s.x + dx / d * 0.291; drag.y = s.y + dy / d * 0.291; } } }); render(); } else if (cv._d) { var q = mapXY(e, cv); aimAt(q.x, q.y); } });
		function up(e) { if (drag) { var moved = cv._m > 2, s = drag; drag = null; if (!moved) aimAt(s.x, s.y); else savePos(); } cv._d = 0; }
		cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
	});
	$("w").addEventListener("input", function () { tgt = null; thr.v = vOf(+this.value); render(); });
	$("a").addEventListener("input", function () { tgt = null; thr.a = +this.value / 100; render(); });
	$("tl").addEventListener("click", function () { setTurn(-1); }); $("tr").addEventListener("click", function () { setTurn(1); });
	function goDown() { if (canAim()) startThrow(false); else if (ph === "slide") release(); else if (ph === "run" && !cpu) { sweeping = true; $("go").classList.add("is-on"); } }
	function goUp() { sweeping = false; $("go").classList.remove("is-on"); }
	$("go").addEventListener("pointerdown", function (e) { e.preventDefault(); goDown(); }); ["pointerup", "pointercancel", "pointerleave"].forEach(function (n) { $("go").addEventListener(n, goUp); });
	$("go").addEventListener("click", function (e) { if (e.detail === 0 && canAim()) goDown(); });
	window.addEventListener("blur", goUp);
	K.keys(function (e, k) {
		var st = e.shiftKey ? 5 : 1;
		if (k === " ") { if (e.target.closest && e.target.closest("button") && !root.querySelector("#cu-stage").contains(e.target) && ph !== "run") return; e.preventDefault(); if (!e.repeat) goDown(); return; }
		if (canAim() && /^Arrow/.test(k)) { if (e.target.type === "range") return; e.preventDefault(); tgt = null; if (k === "ArrowLeft") thr.a = clamp(thr.a - 0.02 * st, -2.6, 2.6); if (k === "ArrowRight") thr.a = clamp(thr.a + 0.02 * st, -2.6, 2.6); if (k === "ArrowUp") thr.v = vOf(clamp(wOf(thr.v) + 4 * st, 0, 1000)); if (k === "ArrowDown") thr.v = vOf(clamp(wOf(thr.v) - 4 * st, 0, 1000)); render(); return; }
		if (k === "t") setTurn(-thr.turn); else if (k === "s") skip(); else if (k === "n") newGame(); else if (k === "m") $("snd").click(); else if (k === "v") $("dim").click(); else if (k === "c" && S.dim === "3d") { var o = [].map.call($("cam").options, function (x) { return x.value; }); $("cam").value = o[(o.indexOf(S.cam) + 1) % o.length]; $("cam").dispatchEvent(new Event("change")); }
		else if (k === "0" && v3) v3.st.resetView();
	});
	document.addEventListener("keyup", function (e) { if (e.key === " ") goUp(); });
	function skip() { if (ph === "slide") { slide = 1; frame(0); } var n = 0; while (ph === "run" && n++ < 9000) stepRun(0.01); if (S.dim === "2d") frame(0); }
	function restart() { newGame(); }
	K.seg("mode", "mode", function () { aimed = null; tgt = null; paintPuz(); restart(); }); K.seg("opp", "opp", restart); K.seg("lv", "lv", restart);
	K.sel("ends", "ends", restart); K.sel("per", "per", restart); K.sel("ham", "ham", restart); K.sel("fgz", "fgz", restart); K.sel("ice", "ice", restart);
	K.sel("hand", "hand"); K.sel("rel", "rel", render); K.sel("guide", "guide", function () { gKey = ""; render(); }); K.sel("speed", "speed");
	K.sel("cam", "cam", function () { if (v3) v3.st.resetView(); render(); }); K.sel("room", "room", function (r) { if (v3) v3.setRoom(r); });
	$("new").addEventListener("click", newGame); $("dim").addEventListener("click", function () { S.dim = S.dim === "3d" ? "2d" : "3d"; K.save(); sync(); start3d(); render(); });
	$("camreset").addEventListener("click", function () { v3.st.resetView(); }); K.soundButton("snd"); K.fold("left", "Aim"); K.zoom(function () { return S.dim === "3d" && v3 && v3.st; });
	$("mapsize").addEventListener("click", function () { S.mapBig = !S.mapBig; K.save(); drawMap(); }); $("maphide").addEventListener("click", function () { S.mapHide = true; K.save(); render(); }); $("mapshow").addEventListener("click", function () { S.mapHide = false; K.save(); render(); });
	$("puz").addEventListener("click", function (e) { var b = e.target.closest("[data-i]"); if (b) { S.pz = +b.getAttribute("data-i"); K.save(); paintPuz(); newGame(); } });
	function add(t) { if (ph !== "aim" || stones.length >= 16) return; for (var i = 0; i < 60; i++) { var x = (Math.random() - 0.5) * 2.6, y = Math.random() * 3 - 1; if (!stones.some(function (s) { return Math.hypot(s.x - x, s.y - y) < 0.32; })) { stones = stones.concat([mkStone(t, x, y)]); break; } } savePos(); render(); }
	$("addr").addEventListener("click", function () { add(0); }); $("addy").addEventListener("click", function () { add(1); });
	$("clear").addEventListener("click", function () { if (ph !== "aim") return; stones = []; savePos(); render(); }); $("undo").addEventListener("click", function () { if (ph === "aim" && last) { stones = B.copy(last.S); savePos(); render(); } });
	window.addEventListener("resize", function () { if (v3) v3.st.size(); render(); });
	new MutationObserver(function () { render(); }).observe(document.body, { attributes: true, attributeFilter: ["class"] });

	/* ---------- the other tabs ---------- */
	K.tabs(function (t) { if (t === "stats") stats(); if (t === "how") demo(); if (t === "play") render(); });
	function stats() {
		var m = S.stats.m || {}, rows = Object.keys(B.LEVELS).filter(function (k) { return m[k]; }).map(function (k) { var q = m[k]; return "<tr><td>" + B.LEVELS[k].name + "</td><td>" + q.w + "</td><td>" + q.l + "</td><td>" + q.pf + " – " + q.pa + "</td></tr>"; }).join("");
		$("stats").innerHTML = (rows ? '<div class="sp-tblw"><table class="sp-tbl"><tr><th>Computer</th><th>Won</th><th>Lost</th><th>Points</th></tr>' + rows + "</table></div>" : "<p>No matches finished yet.</p>") + "<p><b>Best draw contest:</b> " + (S.stats.draw === undefined ? "none yet" : S.stats.draw.toFixed(1) + " cm in total") + "</p><p><b>Puzzles solved:</b> " + Object.keys(S.stats.pz || {}).length + " of " + PUZ.length + '</p><p><button type="button" class="tu-btn" id="cu-sreset">Reset statistics</button></p>';
		$("sreset").addEventListener("click", function () { if (confirm("Reset all curling statistics?")) { S.stats = {}; K.save(); stats(); paintPuz(); } });
	}
	K.hiveBackup($("hive"), "curling", "settings and statistics", function () { return { stats: S.stats }; }, function (d) { if (d && d.stats && confirm("Replace the statistics on this device with the ones from Hive?")) { S.stats = d.stats; K.save(); stats(); paintPuz(); } });
	var dm = null;
	function demo() {
		var cv = $("demo"); if (dm) return paintDemo(); dm = [[0, 0.3, 0.3], [0, -0.75, 0.2], [1, 0.9, -0.7], [1, -1.3, -1.0], [0, 1.5, 0.6]].map(function (p, i) { var s = B.newStone(i + 1, p[0], p[1], p[2]); return s; });
		var d = null, at = function (e) { var r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width * 640 - 320) / 90, y: ((e.clientY - r.top) / r.height * 400 - 200) / 90 }; };
		cv.style.touchAction = "none"; cv.style.cursor = "grab";
		cv.addEventListener("pointerdown", function (e) { var p = at(e); d = dm.filter(function (s) { return Math.hypot(s.x - p.x, s.y - p.y) < 0.3; })[0]; if (d) try { cv.setPointerCapture(e.pointerId); } catch (x) { /* ok */ } });
		cv.addEventListener("pointermove", function (e) { if (!d) return; var p = at(e); d.x = clamp(p.x, -3.3, 3.3); d.y = clamp(p.y, -2, 2); paintDemo(); }); cv.addEventListener("pointerup", function () { d = null; }); paintDemo();
	}
	function paintDemo() {
		var c = $("demo").getContext("2d"), k = 90, X = function (x) { return 320 + x * k; }, Y = function (y) { return 200 + y * k; }, r = B.scoreEnd(dm); c.fillStyle = "#e9f1f8"; c.fillRect(0, 0, 640, 400);
		[["#2a6cc2", 1.829], ["#f9fbfd", 1.219], ["#d23a40", 0.61], ["#f9fbfd", 0.152]].forEach(function (q) { c.fillStyle = q[0]; c.beginPath(); c.arc(320, 200, q[1] * k, 0, 7); c.fill(); });
		var o = r.order.filter(function (q) { return q.team !== r.team; })[0]; if (o) { c.strokeStyle = "#111"; c.setLineDash([6, 5]); c.lineWidth = 2; c.beginPath(); c.arc(320, 200, o.d * k, 0, 7); c.stroke(); c.setLineDash([]); }
		dm.forEach(function (s) { drawStone(c, X(s.x), Y(s.y), G.R * k * 1.25, s.team, s.id, r.ids.indexOf(s.id) >= 0); });
		$("demot").textContent = r.team < 0 ? "No stone in the house: a blank end" : NAMES[r.team] + " scores " + r.points + (o ? ". The dashed circle is the other team's best stone: only stones inside it count." : ".");
	}

	/* ---------- start ---------- */
	var starting = false;
	function start3d() {
		if (v3 || starting || S.dim !== "3d") return; starting = true; $("load").hidden = false;
		window.CU3D.create($("3d"), { room: S.room, canOrbit: function () { return true; }, onFrame: frame, onFree: function (f) { $("camreset").hidden = !f; } }).then(function (v) { v3 = v; starting = false; $("load").hidden = true; render(); }, function (e) { starting = false; S.dim = "2d"; sync(); K.toast("3D is not available here (" + ((e && e.message) || "no connection") + "): showing the 2D view."); render(); });
	}
	K.panel(function () { if (v3) v3.st.size(); render(); });
	var qs = new URLSearchParams(location.search), qm = qs.get("mode"); if (/^(match|draw|puzzle|practice)$/.test(qm || "")) { S.mode = qm; [].forEach.call($("mode").children, function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === qm)); }); }
	paintPuz(); sync(); newGame(); start3d();
	window.MESCurlingDebug = { B: B, S: S, state: function () { return { ph: ph, g: g, stones: stones, live: live, thr: thr, team: team, energy: energy }; }, aimAt: aimAt, throwNow: function () { startThrow(false); }, sweep: function (b) { sweeping = b; }, step: function (s) { for (var t = 0; t < s; t += 0.05) { frame(0.05); } if (v3) v3.st.draw(performance.now(), 0.05); }, skip: skip, next: next, view: function () { return v3; }, puzzles: PUZ };
})();
