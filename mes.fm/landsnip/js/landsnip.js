/* MES Landsnip rules (mes.fm/landsnip): pure and deterministic (seeded, fixed 1/60 s steps). No DOM. window.MESSnip / module.exports.
   World = W x W cells. own[] = which land a cell belongs to (0 nobody), solid[] = water / rock, tg[] = whose trail lies on a cell, ts[] = when it was laid.
   A player has an id (1..n) and a land (its own id, or the team's id in "teams"). create(opt) -> game, step(g, [angle or null per human]) -> g.ev (events of that step). */
(function (root, make) { var m = make(); if (typeof module === "object" && module.exports) module.exports = m; else root.MESSnip = m; })(typeof self !== "undefined" ? self : this, function () {
	"use strict";
	var HZ = 60, SPEED = 13, TURN = 7.5, HEAD = 0.6, LAY = 0.95, SELF = 34, WALL = 45, HOME_R = 4.6, PI = Math.PI, TAU = PI * 2;

	/* ---------- random numbers from a text seed ---------- */
	function hash(s) { var h = 2166136261, i; s = String(s); for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
	function rnd(g) { var t = (g.rs = (g.rs + 0x6D2B79F5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
	function wrap(a) { while (a > PI) a -= TAU; while (a < -PI) a += TAU; return a; }

	/* ---------- modes, levels, maps, characters ---------- */
	var MODES = {
		classic: { name: "Classic", size: 160, bots: 9, goal: 60, respawn: 1, text: "Own 60% of the map. If your trail is cut, the game is over." },
		timed: { name: "Two minutes", size: 136, bots: 7, secs: 120, respawn: 2, text: "Most land after two minutes wins. If you are cut, you start again." },
		arena: { name: "Small arena", size: 84, bots: 3, respawn: 0, goal: 80, text: "Four players, little room, no second chances. Last one standing." },
		teams: { name: "Teams", size: 150, teams: 3, per: 4, secs: 180, respawn: 2, text: "Three teams of four share their land. Biggest team after three minutes wins." },
		party: { name: "Party", size: 136, bots: 7, secs: 150, respawn: 2, power: 1, text: "Two and a half minutes with speed, shields and coin magnets." },
		relax: { name: "Relaxed", size: 120, bots: 3, relax: 1, respawn: 1, text: "Nobody can cut you, and there is no clock. Just colour in the map." }
	};
	var LEVELS = [
		{ name: "Easy", sight: 15, agg: 0.12, care: 2.0, noise: 0.34, think: 14, speed: 0.92, greed: 0.75, grace: 25 },
		{ name: "Normal", sight: 21, agg: 0.45, care: 1.55, noise: 0.18, think: 10, speed: 0.97, greed: 0.95, grace: 15 },
		{ name: "Hard", sight: 30, agg: 0.85, care: 1.25, noise: 0.08, think: 7, speed: 1, greed: 1.1, grace: 9 },
		{ name: "Expert", sight: 40, agg: 1.15, care: 1.12, noise: 0.03, think: 5, speed: 1.02, greed: 1.25, grace: 6 }
	];
	/* the computer players: greed = how big their loops are, agg = how much they hunt, care = how early they run home */
	var CHARS = [
		{ name: "Pebble", kind: "Careful", greed: 0.6, agg: 0.3, care: 1.6 }, { name: "Sprocket", kind: "Hunter", greed: 0.8, agg: 1.9, care: 0.9 },
		{ name: "Waffles", kind: "Greedy", greed: 1.7, agg: 0.4, care: 0.75 }, { name: "Juno", kind: "Explorer", greed: 1.3, agg: 0.6, care: 1.0 },
		{ name: "Biscuit", kind: "Careful", greed: 0.7, agg: 0.2, care: 1.5 }, { name: "Vex", kind: "Hunter", greed: 0.9, agg: 1.7, care: 1.0 },
		{ name: "Noodle", kind: "Wobbly", greed: 1.0, agg: 0.7, care: 1.0, wob: 0.5 }, { name: "Comet", kind: "Explorer", greed: 1.4, agg: 0.5, care: 0.95 },
		{ name: "Marrow", kind: "Guard", greed: 0.75, agg: 1.0, care: 1.3, guard: 1 }, { name: "Tofu", kind: "Greedy", greed: 1.6, agg: 0.3, care: 0.8 },
		{ name: "Zuzu", kind: "Wobbly", greed: 1.1, agg: 0.8, care: 1.0, wob: 0.5 }, { name: "Bramble", kind: "Guard", greed: 0.8, agg: 0.9, care: 1.4, guard: 1 }
	];
	var MAPS = {
		meadow: { name: "Meadow", shape: function (u, v) { return Math.pow(Math.abs(u), 6) + Math.pow(Math.abs(v), 6) < 0.94; }, rocks: 0 },
		island: { name: "Island", shape: function (u, v) { var a = Math.atan2(v, u), r = Math.sqrt(u * u + v * v); return r < 0.87 + 0.07 * Math.sin(3 * a + 0.6) + 0.04 * Math.sin(5 * a + 2); }, rocks: 3 },
		desert: { name: "Desert", shape: function (u, v) { return Math.pow(Math.abs(u), 5) + Math.pow(Math.abs(v), 5) < 0.92; }, rocks: 9 },
		snow: { name: "Frozen lake", shape: function (u, v) { return u * u + v * v < 0.93; }, rocks: 6 },
		candy: { name: "Candy ring", shape: function (u, v) { var q = u * u + v * v; return q < 0.95 && q > 0.05; }, rocks: 4 },
		moon: { name: "Moon", shape: function (u, v) { return u * u + v * v < 0.95; }, rocks: 10 },
		twins: { name: "Twin isles", shape: function (u, v) { var a = u + 0.42, b = u - 0.42; return a * a * 1.05 + v * v * 0.62 < 0.3 || b * b * 1.05 + v * v * 0.62 < 0.3 || (Math.abs(u) < 0.3 && Math.abs(Math.abs(v) - 0.28) < 0.11); }, rocks: 2 },
		night: { name: "Night city", shape: function (u, v) { return (Math.abs(u) < 0.96 && Math.abs(v) < 0.6) || (Math.abs(v) < 0.96 && Math.abs(u) < 0.6); }, rocks: 5 }
	};

	/* ---------- a new game ---------- */
	function makeMap(g, key, W) {
		var M = MAPS[key], solid = new Uint8Array(W * W), h = W / 2, x, y, i, n = 0, rocks = [], tries = 0;
		for (y = 0; y < W; y++) for (x = 0; x < W; x++) if (x < 2 || y < 2 || x >= W - 2 || y >= W - 2 || !M.shape((x + 0.5 - h) / (h - 2), (y + 0.5 - h) / (h - 2))) solid[y * W + x] = 1;
		var want = Math.round(M.rocks * W * W / 25600);
		while (rocks.length < want && tries++ < 900) {
			var r = 1.8 + rnd(g) * 2, px = 8 + rnd(g) * (W - 16), py = 8 + rnd(g) * (W - 16), good = true, a;
			for (a = 0; a < 16 && good; a++) if (solid[((py + Math.sin(a / 16 * TAU) * (r + 7)) | 0) * W + ((px + Math.cos(a / 16 * TAU) * (r + 7)) | 0)]) good = false;
			for (i = 0; i < rocks.length && good; i++) if (Math.hypot(rocks[i].x - px, rocks[i].y - py) < 22) good = false;
			if (good) rocks.push({ x: px, y: py, r: r, k: (rnd(g) * 4) | 0 });
		}
		rocks.forEach(function (o) { for (y = Math.floor(o.y - o.r); y <= o.y + o.r; y++) for (x = Math.floor(o.x - o.r); x <= o.x + o.r; x++) if (Math.hypot(x + 0.5 - o.x, y + 0.5 - o.y) < o.r) solid[y * W + x] = 1; });
		for (i = 0; i < solid.length; i++) if (!solid[i]) n++;
		g.solid = solid; g.free = n; g.rocks = rocks;
	}
	var SPEEDS = [{ name: "Slow", k: 0.72 }, { name: "Normal", k: 1 }, { name: "Fast", k: 1.35 }, { name: "Turbo", k: 1.7 }];
	function create(o) {
		o = o || {};
		var md = MODES[o.mode] ? o.mode : "classic", M = MODES[md], mp = MAPS[o.map] ? o.map : "meadow", W = o.size || M.size, humans = o.humans === 2 ? 2 : 1, i;
		var g = { mode: md, M: M, map: mp, W: W, lv: Math.max(0, Math.min(3, o.level == null ? 1 : o.level | 0)), seed: String(o.seed == null ? 1 : o.seed), rs: hash(o.seed == null ? 1 : o.seed), t: 0, ev: [], over: "", humans: humans, auto: !!o.auto, safeSelf: !!o.safeSelf || !!M.relax };
		setSpeed(g, o.speed); g.L = LEVELS[g.lv]; g.secs = o.secs || M.secs || 0; g.goal = o.goal || M.goal || 0;
		makeMap(g, mp, W);
		g.own = new Uint8Array(W * W); g.tg = new Uint8Array(W * W); g.ts = new Int32Array(W * W); g.mk = new Uint8Array(W * W); g.st = new Int32Array(W * W);
		var total = M.teams ? M.teams * M.per : humans + (o.bots == null ? M.bots : o.bots);
		g.cnt = new Int32Array(total + 1); g.ver = new Int32Array(total + 1); g.p = [];
		var order = CHARS.map(function (c, k) { return k; });
		for (i = order.length - 1; i > 0; i--) { var j = (rnd(g) * (i + 1)) | 0, q = order[i]; order[i] = order[j]; order[j] = q; }
		for (i = 1; i <= total; i++) {
			var hum = i <= humans, land = M.teams ? ((i - 1) % M.teams) + 1 : i;
			if (M.teams && humans === 2 && i === 2) land = 1; else if (M.teams && humans === 2 && i === M.teams + 1) land = 2;   // two people = one team
			g.p.push({ id: i, land: land, human: hum, ch: order[i % order.length], name: hum ? "" : CHARS[order[i % order.length]].name, x: 0, y: 0, a: 0, ta: 0, alive: false, out: false, tr: [], cells: [], kills: 0, deaths: 0, cap: 0, best: 0, top: 0, coins: 0, born: 0, wall: -999, back: 0, sh: 0, sp: 0, mg: 0, bot: null });
		}
		g.items = []; g.nid = 1;
		g.p.forEach(function (p) { spawn(g, p); });
		for (i = 0; i < Math.round(g.free / 500); i++) drop(g);
		g.ev = [];
		return g;
	}
	/* how fast everybody runs (people and computer players alike): 0 slow, 1 normal, 2 fast, 3 turbo. Turning gets quicker too, so the curves stay the same. */
	function setSpeed(g, i) { g.pace = SPEEDS[i] ? +i : 1; g.k = SPEEDS[g.pace].k; g.self = Math.round(SELF / g.k); }
	function at(g, x, y) { return (y | 0) * g.W + (x | 0); }
	function isSolid(g, x, y) { return x < 0 || y < 0 || x >= g.W || y >= g.W || g.solid[(y | 0) * g.W + (x | 0)] === 1; }

	/* a new start: far from everybody, never on somebody's trail, a small round home around it */
	function spawn(g, p) {
		var W = g.W, best = null, bs = -1e9, k, i, x, y, team = null;
		if (g.M.teams && g.cnt[p.land] > 40) {   // back into the team's land
			for (k = 0; k < 400; k++) { x = 3 + rnd(g) * (W - 6); y = 3 + rnd(g) * (W - 6); if (g.own[at(g, x, y)] === p.land) { team = [x, y]; break; } }
			if (!team) for (i = 0; i < g.own.length && !team; i++) if (g.own[i] === p.land) team = [i % W + 0.5, ((i / W) | 0) + 0.5];
		}
		if (team) best = team;
		else for (k = 0; k < 160; k++) {
			x = 8 + rnd(g) * (W - 16); y = 8 + rnd(g) * (W - 16); var s = 0, bad = 0, a, near = 60;
			for (a = 0; a < 12; a++) if (isSolid(g, x + Math.cos(a / 12 * TAU) * (HOME_R + 1), y + Math.sin(a / 12 * TAU) * (HOME_R + 1))) bad++;
			if (isSolid(g, x, y)) bad += 12;
			for (a = 0; a < 24; a++) { var rr = a % 2 ? HOME_R : HOME_R * 0.5, c = at(g, x + Math.cos(a / 24 * TAU) * rr, y + Math.sin(a / 24 * TAU) * rr); if (g.own[c]) s -= 4; if (g.tg[c]) s -= 6; }
			for (i = 0; i < g.p.length; i++) { var e = g.p[i]; if (e !== p && e.alive) near = Math.min(near, Math.hypot(e.x - x, e.y - y) + (e.land === p.land ? 18 : 0)); }
			s += near - bad * 30;
			if (s > bs) { bs = s; best = [x, y]; }
		}
		p.x = best[0]; p.y = best[1]; p.a = p.ta = Math.atan2(W / 2 - p.y, W / 2 - p.x); p.alive = true; p.out = false; p.tr = []; p.cells = []; p.born = g.t; p.wall = -999; p.back = 0; p.sh = p.sp = p.mg = 0;
		p.bot = { st: "home", goal: null, next: g.t + 1 + ((rnd(g) * 12) | 0), wait: 0, R: 9, edge: 5, side: rnd(g) < 0.5 ? 1 : -1, hunt: 0, leg: 0 };
		if (!team) {
			var y0, x0;
			for (y0 = Math.floor(p.y - HOME_R - 1); y0 <= p.y + HOME_R + 1; y0++) for (x0 = Math.floor(p.x - HOME_R - 1); x0 <= p.x + HOME_R + 1; x0++) if (!isSolid(g, x0, y0) && Math.hypot(x0 + 0.5 - p.x, y0 + 0.5 - p.y) <= HOME_R) setOwn(g, y0 * W + x0, p.land);
			g.lost = null;
		}
		g.ev.push({ k: "spawn", p: p.id });
	}
	function setOwn(g, c, land) { var o = g.own[c]; if (o === land) return; if (o) { g.cnt[o]--; g.ver[o]++; } if (land) { g.cnt[land]++; g.ver[land]++; } g.own[c] = land; }
	function drop(g, x, y, kind) {
		var k; if (x == null) for (k = 0; k < 40; k++) { x = 4 + rnd(g) * (g.W - 8); y = 4 + rnd(g) * (g.W - 8); if (!isSolid(g, x, y) && !isSolid(g, x + 1, y) && !isSolid(g, x - 1, y)) break; if (k === 39) return; }
		if (isSolid(g, x, y)) return;
		g.items.push({ id: g.nid++, x: x, y: y, k: kind || "coin" });
	}
	function clearTrail(g, p) { p.cells.forEach(function (c) { if (g.tg[c] === p.id) g.tg[c] = 0; }); p.cells = []; p.tr = []; p.out = false; }

	/* ---------- closing a loop: everything that cannot be reached from outside becomes mine ---------- */
	function capture(g, p) {
		var W = g.W, own = g.own, L = p.land, mk = g.mk, st = g.st, n = 0, i, c, x, y, x0 = W, y0 = W, x1 = 0, y1 = 0, got = [], took = {};
		function claim(c) {
			var o = own[c]; if (o === L || g.solid[c]) return;
			if (o && g.M.relax && g.p[o - 1].human) return;
			if (o) took[o] = (took[o] || 0) + 1;
			setOwn(g, c, L); got.push(c);
		}
		for (i = 0; i < p.cells.length; i++) claim(p.cells[i]);
		clearTrail(g, p);
		for (y = 0; y < W; y++) for (x = 0; x < W; x++) if (own[y * W + x] === L) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
		x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(W - 1, x1 + 1); y1 = Math.min(W - 1, y1 + 1);
		for (y = y0; y <= y1; y++) mk.fill(0, y * W + x0, y * W + x1 + 1);
		function put(c) { if (!mk[c] && own[c] !== L) { mk[c] = 1; st[n++] = c; } }
		for (x = x0; x <= x1; x++) { put(y0 * W + x); put(y1 * W + x); }
		for (y = y0; y <= y1; y++) { put(y * W + x0); put(y * W + x1); }
		while (n) { c = st[--n]; x = c % W; y = (c / W) | 0; if (x > x0) put(c - 1); if (x < x1) put(c + 1); if (y > y0) put(c - W); if (y < y1) put(c + W); }
		for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) { c = y * W + x; if (!mk[c] && own[c] !== L) claim(c); }
		if (got.length) {
			p.cap += got.length; p.best = Math.max(p.best, got.length);
			var sx = 0, sy = 0; got.forEach(function (c) { mk[c] = 2; sx += c % W; sy += (c / W) | 0; });
			g.items = g.items.filter(function (it) { var c = at(g, it.x, it.y); if (mk[c] !== 2 || own[c] !== L) return true; take(g, p, it); return false; });
			got.forEach(function (c) { mk[c] = 0; });
			g.ev.push({ k: "cap", p: p.id, cells: got, x: sx / got.length + 0.5, y: sy / got.length + 0.5, took: took });
		}
		/* somebody without any land left is out */
		if (Object.keys(took).length) g.p.forEach(function (e) { if (e.alive && e.land !== L && g.cnt[e.land] === 0) kill(g, e, p, "land"); });
	}
	function take(g, p, it) {
		if (it.k === "coin") p.coins++; else if (it.k === "speed") p.sp = g.t + 5 * HZ; else if (it.k === "shield") p.sh = g.t + 7 * HZ; else p.mg = g.t + 8 * HZ;
		g.ev.push({ k: "item", p: p.id, i: it.k, x: it.x, y: it.y });
	}
	function kill(g, p, by, why) {
		if (!p.alive) return;
		var i, c, tr = p.tr.slice(), n = Math.min(6, 2 + Math.floor(g.cnt[p.land] / g.free * 40)), x = p.x, y = p.y;
		p.alive = false; p.deaths++; p.top = Math.max(p.top, g.cnt[p.land]); p.last = g.cnt[p.land]; clearTrail(g, p);
		if (by && by !== p) by.kills++;
		/* whoever cut the trail keeps the land; without a living winner it is free again. Teams keep theirs. */
		var heir = by && by !== p && by.alive && by.land !== p.land ? by : null, won = 0;
		if (!g.M.teams) for (i = 0; i < g.own.length; i++) if (g.own[i] === p.land) { setOwn(g, i, heir ? heir.land : 0); if (heir) won++; }
		if (won) heir.cap += won;
		for (i = 0; i < n; i++) { c = tr.length ? ((rnd(g) * tr.length / 2) | 0) * 2 : -1; drop(g, c < 0 ? x + rnd(g) * 4 - 2 : tr[c], c < 0 ? y + rnd(g) * 4 - 2 : tr[c + 1]); }
		if (g.M.respawn === 2 || (g.M.respawn === 1 && !p.human) || g.M.relax) p.back = g.t + (p.human ? 2.2 : 3 + rnd(g) * 4) * HZ;
		g.ev.push({ k: "kill", p: p.id, by: by ? by.id : 0, why: why, x: x, y: y, won: won });
	}
	var BORN = 3 * HZ;   // nobody can be cut in the first three seconds
	function safe(g, p) { return p.sh > g.t || g.t - p.born < BORN || (g.M.relax && p.human); }

	/* ---------- one step ---------- */
	function step(g, input) {
		var i, p, k; g.ev = []; if (g.over) return g.ev; g.t++;
		for (i = 0; i < g.p.length; i++) {
			p = g.p[i];
			if (!p.alive) { if (p.back && g.t >= p.back) spawn(g, p); else continue; }
			if (p.human && !g.auto) { var a = input && input[i]; if (a != null && isFinite(a)) p.ta = wrap(a); }
			else if (g.t >= p.bot.next) think(g, p);
			var d = wrap(p.ta - p.a), m = TURN * g.k / HZ; p.a = wrap(p.a + Math.max(-m, Math.min(m, d)));
			var v = SPEED * g.k / HZ * (p.human && !g.auto ? 1 : g.L.speed) * (p.sp > g.t ? 1.45 : 1), nx = p.x + Math.cos(p.a) * v, ny = p.y + Math.sin(p.a) * v;
			if (isSolid(g, nx, ny)) {   // slide along the shore; for a moment the own trail cannot hurt (step() used to end every straight run at the edge)
				p.wall = g.t;
				if (!isSolid(g, nx, p.y) && Math.abs(nx - p.x) > v * 0.05) ny = p.y; else if (!isSolid(g, p.x, ny) && Math.abs(ny - p.y) > v * 0.05) nx = p.x;
				else { nx = p.x; ny = p.y; p.a = wrap(p.a + (wrap(p.ta - p.a) >= 0 ? 1 : -1) * m); }
			}
			p.x = nx; p.y = ny;
		}
		/* home again? */
		for (i = 0; i < g.p.length; i++) { p = g.p[i]; if (p.alive && p.out && g.own[at(g, p.x, p.y)] === p.land) capture(g, p); }
		/* who crossed whose trail */
		var hits = [];
		for (i = 0; i < g.p.length; i++) {
			p = g.p[i]; if (!p.alive) continue;
			for (k = 0; k < 5; k++) {
				var c = at(g, p.x + (k === 1 ? HEAD : k === 2 ? -HEAD : 0), p.y + (k === 3 ? HEAD : k === 4 ? -HEAD : 0)), j = g.tg[c]; if (!j) continue;
				var e = g.p[j - 1];
				if (e === p) { if (!g.safeSelf && g.t - g.ts[c] > g.self && g.t - p.wall > WALL) { if (!safe(g, p)) hits.push([p, p, "self"]); else if (p.human && !(g.t - p.warn < 90)) { p.warn = g.t; g.ev.push({ k: "warn", p: p.id }); } } }   // crossed while protected: the page says why nothing happened
				else if (e.land !== p.land && e.alive && !safe(g, e) && !(g.M.relax && p.human && !e.human && false)) hits.push([e, p, "cut"]);
			}
		}
		hits.forEach(function (h) { kill(g, h[0], h[1], h[2]); });
		/* lay the trail */
		for (i = 0; i < g.p.length; i++) {
			p = g.p[i]; if (!p.alive || g.own[at(g, p.x, p.y)] === p.land) continue;
			if (!p.out) { p.out = true; p.tr = [p.x - Math.cos(p.a) * 0.8, p.y - Math.sin(p.a) * 0.8]; }
			lay(g, p);
		}
		/* coins and power-ups */
		for (i = 0; i < g.p.length; i++) {
			p = g.p[i]; if (!p.alive) continue; var R = p.mg > g.t ? 9 : 1.9;
			for (k = g.items.length - 1; k >= 0; k--) {
				var it = g.items[k], dx = p.x - it.x, dy = p.y - it.y, q = dx * dx + dy * dy; if (q > R * R) continue;
				if (q < 3.6) { g.items.splice(k, 1); take(g, p, it); } else { q = Math.sqrt(q); it.x += dx / q * 0.45; it.y += dy / q * 0.45; }
			}
		}
		if (g.t % 45 === 0) { var coins = 0, pw = 0; g.items.forEach(function (it) { if (it.k === "coin") coins++; else pw++; }); if (coins < g.free / 450) drop(g); if (g.M.power && pw < 7 && g.t % 90 === 0) drop(g, null, null, ["speed", "shield", "magnet"][(rnd(g) * 3) | 0]); }
		for (i = 0; i < g.p.length; i++) { p = g.p[i]; if (p.alive) p.top = Math.max(p.top, g.cnt[p.land]); }
		finish(g);
		return g.ev;
	}
	function lay(g, p) {
		var W = g.W, x, y, n = p.tr.length, c;
		if (n < 2 || Math.hypot(p.tr[n - 2] - p.x, p.tr[n - 1] - p.y) > 0.6) p.tr.push(p.x, p.y);
		for (y = Math.floor(p.y - LAY); y <= p.y + LAY; y++) for (x = Math.floor(p.x - LAY); x <= p.x + LAY; x++) {
			c = y * W + x; if (x < 0 || y < 0 || x >= W || y >= W || g.solid[c] || g.tg[c] || g.own[c] === p.land || Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) > LAY) continue;
			g.tg[c] = p.id; g.ts[c] = g.t; p.cells.push(c);
		}
		c = at(g, p.x, p.y); if (!g.tg[c]) { g.tg[c] = p.id; g.ts[c] = g.t; p.cells.push(c); }
	}
	function end(g, how) { if (!g.over) { g.over = how; g.ev.push({ k: "over", how: how }); } }
	function finish(g) {
		var hs = g.p.slice(0, g.humans), anyone = hs.some(function (p) { return p.alive || p.back; }), i;
		if (g.goal) for (i = 0; i < g.p.length; i++) if (g.cnt[g.p[i].land] >= g.goal / 100 * g.free) return end(g, g.p[i].human ? "win" : "lost");
		if (!anyone) return end(g, "out");
		if (g.M.respawn === 0 && g.p.filter(function (p) { return p.alive; }).length <= 1) return end(g, "win");
		if (g.secs && g.t >= g.secs * HZ) { var r = ranking(g); return end(g, r[0].human ? "win" : "time"); }
	}
	/* lands by size: [{land, n, pct, name, human, alive, kills, ids}] */
	function ranking(g) {
		var by = {}, out = [];
		g.p.forEach(function (p) { var r = by[p.land]; if (!r) { r = by[p.land] = { land: p.land, n: g.cnt[p.land], pct: g.cnt[p.land] / g.free * 100, name: p.name, human: false, alive: false, kills: 0, ids: [], top: 0 }; out.push(r); } r.ids.push(p.id); r.human = r.human || p.human; r.alive = r.alive || p.alive; r.kills += p.kills; r.top = Math.max(r.top, p.top); });
		return out.sort(function (a, b) { return b.n - a.n || (b.alive - a.alive) || b.top - a.top || a.land - b.land; });
	}
	/* what a finished game pays. 1 coin per percent captured, 4 per cut, the coins picked up, a little for time, and a place bonus */
	function pay(g, p) {
		var r = ranking(g), pl = 1, i; for (i = 0; i < r.length; i++) if (r[i].land === p.land) pl = i + 1;
		if (g.over === "win") pl = 1; else if (g.over === "out") { pl = 1; r.forEach(function (x) { if (x.land !== p.land && x.n > (p.last || 0)) pl++; }); }
		var o = { land: Math.min(120, Math.round(p.cap / g.free * 100)), cuts: Math.min(80, p.kills * 4), found: p.coins, time: Math.min(20, Math.floor(g.t / HZ / 10)), place: g.M.relax || (g.t < 40 * HZ && g.over !== "win") ? 0 : g.over === "win" ? 25 : [0, 15, 10, 6][pl] || 0, pl: pl };
		o.sum = o.land + o.cuts + o.found + o.time + o.place; return o;
	}

	/* ---------- the computer players ---------- */
	/* nearest own land seen along 24 rays: {d, x, y}; free = 1 skips rays that run over my own trail */
	function home(g, p, free) {
		var best = { d: 1e9, x: p.x, y: p.y }, a, d, x, y, c, dx, dy;
		for (a = 0; a < 24; a++) {
			dx = Math.cos(a / 24 * TAU); dy = Math.sin(a / 24 * TAU);
			for (d = 1; d < g.W && d < best.d; d += 1) {
				x = p.x + dx * d; y = p.y + dy * d; if (isSolid(g, x, y)) break; c = at(g, x, y);
				if (g.own[c] === p.land) { best = { d: d, x: x + dx * 1.5, y: y + dy * 1.5 }; break; }
				if (free && d > 2 && g.tg[c] === p.id && g.t - g.ts[c] > g.self) break;
			}
		}
		return best;
	}
	function think(g, p) {
		var L = g.L, C = CHARS[p.ch], b = p.bot, i, e, d, k, me = p.human ? { greed: 1, agg: 1, care: 1.2 } : C;
		b.next = g.t + L.think + ((rnd(g) * 4) | 0);
		var hunt = null, hd = 1e9, danger = 1e9, sight = L.sight * (me.guard ? 0.8 : 1);
		for (i = 0; i < g.p.length; i++) {
			e = g.p[i]; if (!e.alive || e.land === p.land) continue;
			/* can they reach my trail? */
			if (p.out) for (k = 0; k < p.tr.length; k += 10) { d = Math.hypot(p.tr[k] - e.x, p.tr[k + 1] - e.y); if (d < danger) danger = d; }
			/* can I reach theirs? People get time to settle in, and in Relaxed nobody hunts them. */
			if (e.out && !safe(g, e) && !(e.human && (g.M.relax || g.t - e.born < L.grace * HZ))) {
				var bx = 0, by = 0, bd = 1e9;
				for (k = 0; k < e.tr.length; k += 8) { d = Math.hypot(e.tr[k] - p.x, e.tr[k + 1] - p.y); if (d < bd) { bd = d; bx = e.tr[k]; by = e.tr[k + 1]; } }
				if (bd < sight && bd < hd) {
					var inside = g.own[at(g, bx, by)] === p.land, eh = home(g, e, 0).d;
					if (bd < eh * 1.15 || inside) { hd = bd; hunt = [bx, by, inside]; }
				}
			}
		}
		var hm = p.out ? home(g, p, 1) : null, want = null;
		if (p.out && hm.d > 1e8) hm = home(g, p, 0);
		if (hunt && (b.hunt > g.t || rnd(g) < L.agg * me.agg * (hunt[2] ? 1.1 : 0.3)) && (!p.out || danger > hm.d * 0.7)) { b.hunt = g.t + 40; want = [hunt[0], hunt[1]]; if (!p.out) b.st = "home"; }
		else if (p.out) {
			var long = p.cells.length > (60 + 5 * Math.sqrt(g.cnt[p.land])) * me.greed * L.greed * 1.6;
			if (danger < hm.d * L.care * me.care * 0.62 + 2 || long) b.st = "back";
			if (b.st !== "back") {
				if (!b.goal || Math.hypot(b.goal[0] - p.x, b.goal[1] - p.y) < 3 || g.t > b.wait) {
					b.leg++;
					if (b.leg > 2 || (b.leg === 2 && rnd(g) < 0.35)) b.st = "back";
					else leg(g, p, b, p.a + b.side * (1.35 + rnd(g) * 0.5), b.R * (0.8 + rnd(g) * 0.7));
				}
				want = b.goal;
			}
			if (b.st === "back") want = [hm.x, hm.y];
		} else {
			if (b.st !== "go" || !b.goal || Math.hypot(b.goal[0] - p.x, b.goal[1] - p.y) < 3 || g.t > b.wait) plan(g, p, me);
			want = b.goal;
		}
		var a = want ? Math.atan2(want[1] - p.y, want[0] - p.x) : p.a + 0.4;
		a += (rnd(g) - 0.5) * 2 * (L.noise * 0.6 + (me.wob || 0) * 0.5) * (b.st === "back" ? 0.3 : 1);
		p.ta = wrap(steer(g, p, a));
	}
	function leg(g, p, b, a, R) { var W = g.W, k, x, y; for (k = 0; k < 6; k++) { x = p.x + Math.cos(a) * R; y = p.y + Math.sin(a) * R; if (!isSolid(g, x, y)) break; R *= 0.7; } b.goal = [Math.max(3, Math.min(W - 3, x)), Math.max(3, Math.min(W - 3, y))]; b.wait = g.t + (R / SPEED / g.k + 1.2) * HZ; }
	/* from home: look in 10 directions and go where there is the most to win and the fewest people */
	function plan(g, p, me) {
		var b = p.bot, best = -1e9, ba = p.a, k, d, x, y, i, base = (6 + Math.sqrt(g.cnt[p.land]) * 0.3) * me.greed * g.L.greed; base = Math.min(base, 26);
		for (k = 0; k < 10; k++) {
			var a = p.a + k / 10 * TAU + rnd(g) * 0.3, s = rnd(g) * 5 - Math.abs(wrap(a - p.a)) * 1.2, edge = 0;
			for (d = 2; d < 60; d += 2) { x = p.x + Math.cos(a) * d; y = p.y + Math.sin(a) * d; if (isSolid(g, x, y)) { if (!edge) s -= 25; else if (d < edge + base) s -= 6; break; } var o = g.own[at(g, x, y)]; if (o !== p.land) { if (!edge) edge = d; s += o ? 1.3 : 1; if (d > edge + base) break; } else if (!edge) s -= 0.55; }
			if (!edge) s -= 20;
			for (i = 0; i < g.p.length; i++) { var e = g.p[i]; if (e.alive && e.land !== p.land && Math.hypot(e.x - (p.x + Math.cos(a) * (edge + base * 0.6)), e.y - (p.y + Math.sin(a) * (edge + base * 0.6))) < 13) s -= 9 * me.care; }
			if (s > best) { best = s; ba = a; b.edge = edge || 6; }
		}
		b.R = base * (0.8 + rnd(g) * 0.5); b.side = rnd(g) < 0.5 ? 1 : -1; b.leg = 0; b.st = "go"; leg(g, p, b, ba, b.edge + b.R);
	}
	/* bend the wish around rocks, the shore and my own trail */
	var BEND = [0, 0.3, -0.3, 0.6, -0.6, 0.95, -0.95, 1.35, -1.35, 1.8, -1.8, 2.4, -2.4, PI];
	function steer(g, p, a) {   // tries the wish first, then ever bigger bends, by driving each one ahead for most of a second
		var i, k, bestA = a, bd = -1, W = g.W, dt = 4, m = TURN * g.k / HZ * dt, v = SPEED * g.k / HZ * g.L.speed * (p.sp > g.t ? 1.45 : 1) * dt, N = 13 + (g.lv > 1 ? 5 : 0);
		for (i = 0; i < BEND.length; i++) {
			var t = a + BEND[i] * p.bot.side, h = p.a, x = p.x, y = p.y, ok = N;
			for (k = 1; k <= N; k++) {
				var q = wrap(t - h); h += Math.max(-m, Math.min(m, q)); x += Math.cos(h) * v; y += Math.sin(h) * v;
				if (isSolid(g, x, y)) { ok = k + 2; break; }
				if (g.own[(y | 0) * W + (x | 0)] === p.land) break;
				if (!g.safeSelf && (mine(g, p, x + 0.8, y, k * dt) || mine(g, p, x - 0.8, y, k * dt) || mine(g, p, x, y + 0.8, k * dt) || mine(g, p, x, y - 0.8, k * dt))) { ok = k - 1; break; }
			}
			if (ok >= N) return t;
			if (ok > bd) { bd = ok; bestA = t; }
		}
		return bestA;
	}
	function mine(g, p, x, y, later) { if (isSolid(g, x, y)) return false; var c = (y | 0) * g.W + (x | 0); return g.tg[c] === p.id && g.t + later - g.ts[c] > g.self - 3; }

	/* ---------- smooth outlines ----------
	   outline(test, W, box) = closed loops around the cells where test(cell) is true, as flat [x, y, ...] lists; corners are rounded by averaging
	   along the line, so two neighbours share the same curve. box = [x0, y0, x1, y1] limits the search. */
	function outline(test, W, box) {
		var x0 = box ? Math.max(0, box[0]) : 0, y0 = box ? Math.max(0, box[1]) : 0, x1 = box ? Math.min(W - 1, box[2]) : W - 1, y1 = box ? Math.min(W - 1, box[3]) : W - 1;
		var V = W + 1, E = new Map(), x, y, loops = [];
		function add(a, b) { var q = E.get(a); if (q === undefined) E.set(a, b); else E.set(a, Array.isArray(q) ? q.concat(b) : [q, b]); }
		for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
			if (!test(y * W + x)) continue; var v = y * V + x;
			if (y === 0 || !test((y - 1) * W + x)) add(v, v + 1);
			if (x === W - 1 || !test(y * W + x + 1)) add(v + 1, v + 1 + V);
			if (y === W - 1 || !test((y + 1) * W + x)) add(v + 1 + V, v + V);
			if (x === 0 || !test(y * W + x - 1)) add(v + V, v);
		}
		while (E.size) {
			var s = E.keys().next().value, cur = s, prev = -1, pts = [], guard = 0;
			do {
				var nx = E.get(cur), to;
				if (Array.isArray(nx)) { var dr = cur - prev, right = dr === 1 ? V : dr === V ? -1 : dr === -1 ? -V : 1, ix = nx.indexOf(cur + right); if (ix < 0) ix = 0; to = nx[ix]; nx.splice(ix, 1); E.set(cur, nx.length === 1 ? nx[0] : nx); }
				else { to = nx; E.delete(cur); }
				pts.push((cur % V + to % V) / 2, (((cur / V) | 0) + ((to / V) | 0)) / 2); prev = cur; cur = to;
			} while (cur !== s && ++guard < 4e5);
			loops.push(soften(pts));
		}
		return loops;
	}
	function soften(p) {
		var n = p.length / 2, k = n > 24 ? 3 : n > 10 ? 1 : 0, out = [], i, j, q; if (!k) return p;
		for (i = 0; i < n; i += n > 60 ? 2 : 1) { var x = 0, y = 0, w = 0; for (j = -k; j <= k; j++) { q = ((i + j + n) % n) * 2; var f = k + 1 - Math.abs(j); x += p[q] * f; y += p[q + 1] * f; w += f; } out.push(x / w, y / w); }
		return out;
	}
	function box(g, land) { var W = g.W, own = g.own, x0 = W, y0 = W, x1 = -1, y1 = -1, x, y; for (y = 0; y < W; y++) for (x = 0; x < W; x++) if (own[y * W + x] === land) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; } return [x0, y0, x1, y1]; }

	return { HZ: HZ, BORN: BORN, SPEED: SPEED, SPEEDS: SPEEDS, setSpeed: setSpeed, MODES: MODES, LEVELS: LEVELS, MAPS: MAPS, CHARS: CHARS, create: create, step: step, ranking: ranking, pay: pay, outline: outline, box: box, safe: safe, isSolid: isSolid, home: home, hash: hash, _: { capture: capture, kill: kill, setOwn: setOwn, spawn: spawn, take: take } };
});

/* MES Landsnip shop: 16 colours, 16 patterns, 48 characters, 16 invented teams, 14 trails, 10 capture effects. Coins only come from playing.
   A skin: id, n name, g group, p price (0 = everybody has it), c main colour, d second colour, m = pattern motif, s = place in a picture sheet (img/<sheet>.webp, 4 x 4). window.MESSnipShop / module.exports. */
(function (root, make) { var m = make(); if (typeof module === "object" && module.exports) module.exports = m; else root.MESSnipShop = m; })(typeof self !== "undefined" ? self : this, function () {
	"use strict";
	var S = [];
	function add(g, list, f) { list.forEach(function (r, i) { var o = f(r, i); o.g = g; S.push(o); }); }
	add("Colours", [["Tomato", "#e5483b"], ["Ocean", "#2f7fe0"], ["Leaf", "#35a853"], ["Sunny", "#f2b01e"], ["Grape", "#8a4fd8"], ["Bubblegum", "#ee6fb0"], ["Lagoon", "#17a9a5"], ["Tangerine", "#f2792b"], ["Slate", "#5b6b80"], ["Cocoa", "#96603a"],
		["Lime", "#8cc220"], ["Coral", "#ff7f6b"], ["Midnight", "#2c3a78"], ["Mint", "#5fcfa0"], ["Rose gold", "#cf8c7c"], ["Ink", "#33323f"]], function (r, i) { return { id: "c-" + r[0].toLowerCase().replace(/ /g, ""), n: r[0], p: i < 10 ? 0 : 20, c: r[1], d: r[1], m: "" }; });
	add("Patterns", [["Zebra", "#f4f4f4", "#2b2b33", "zebra"], ["Polka", "#e8427c", "#ffd9e6", "dots"], ["Checkers", "#f5c22b", "#3a3230", "check"], ["Sailor", "#2d6fc9", "#eaf3ff", "stripe"], ["Bricks", "#c4573f", "#efc3a7", "brick"], ["Honeycomb", "#f0a51c", "#8f5206", "hex"], ["Waves", "#1c9bc7", "#bdeefa", "wave"], ["Leopard", "#e3a650", "#5b3513", "spots"],
		["Camo", "#6f8b46", "#3d5230", "camo"], ["Zigzag", "#7a4be0", "#ffd34d", "zig"], ["Hearts", "#f0567a", "#ffe1e8", "heart"], ["Starry", "#263b8f", "#ffe27a", "star"], ["Tartan", "#b3323a", "#f2d9a5", "plaid"], ["Confetti", "#fafafa", "#e8427c", "confetti"], ["Circuit", "#0f6b52", "#8ef0b8", "circuit"], ["Lava", "#d6331f", "#ffc23c", "lava"]], function (r) { return { id: "p-" + r[3], n: r[0], p: 30, c: r[1], d: r[2], m: r[3] }; });
	add("Animals", [["Fox", "#ee7b30"], ["Panda", "#8d99a6"], ["Tiger", "#f39a24"], ["Bunny", "#e79ac0"], ["Frog", "#5bb83f"], ["Penguin", "#3f6fb5"], ["Owl", "#9a6b42"], ["Koala", "#8b98ad"], ["Lion", "#e0a02f"], ["Unicorn", "#b98cf0"], ["Dragon", "#2fa572"], ["Shark", "#4c8fb8"], ["Octopus", "#c0509a"], ["Kitten", "#f0a765"], ["Puppy", "#b98352"], ["Axolotl", "#f58cab"]], function (r, i) { return { id: "a-" + r[0].toLowerCase(), n: r[0], p: i < 8 ? 40 : 50, c: r[1], d: "#ffffff", m: "pic", s: ["animals", i] }; });
	add("Food", [["Pizza", "#e8963a"], ["Donut", "#ea6fa4"], ["Burger", "#c98238"], ["Sushi", "#f07f63"], ["Watermelon", "#3fae5a"], ["Strawberry", "#e2394f"], ["Avocado", "#7fa83c"], ["Cupcake", "#d977c4"], ["Ice cream", "#f0b98a"], ["Cookie", "#b9814a"], ["Taco", "#e6b03a"], ["Pineapple", "#edc02e"], ["Bubble tea", "#b88a6a"], ["Pancakes", "#dda14c"], ["Popcorn", "#dc4a42"], ["Cheese", "#f3c43c"]], function (r, i) { return { id: "f-" + r[0].toLowerCase().replace(/ /g, ""), n: r[0], p: i < 8 ? 35 : 45, c: r[1], d: "#ffffff", m: "pic", s: ["food", i] }; });
	add("Space and magic", [["Rocket", "#d9483b"], ["Saucer", "#4fb06d"], ["Ringed planet", "#d99a4a"], ["Crescent", "#6f77c9"], ["Sunshine", "#f5b125"], ["Astronaut", "#7f96b5"], ["Robot", "#4c9db0"], ["Alien", "#76c043"], ["Shooting star", "#3f58b8"], ["Crystal", "#35b8d8"], ["Ghost", "#9a8fd0"], ["Wizard", "#6a3fc0"], ["Crown", "#d8a21c"], ["Treasure", "#a8692f"], ["Toadstool", "#d83d3d"], ["Phoenix", "#ee5a24"]], function (r, i) { return { id: "s-" + r[0].toLowerCase().replace(/ /g, ""), n: r[0], p: i < 8 ? 45 : 60, c: r[1], d: "#ffffff", m: "pic", s: ["space", i] }; });
	/* invented clubs: no real team has these names together with these colours; k = shirt pattern */
	add("Teams", [["Maple Moles", "#b3262e", "#ffffff", "sash"], ["Harbour Herons", "#12477f", "#8fd3f4", "hoops"], ["Copper Comets", "#c46a28", "#1f2a3a", "vert"], ["Lantern Lynx", "#f0c330", "#20242e", "half"], ["Glacier Goats", "#7fc7e8", "#ffffff", "hoops"], ["Thistle Thunder", "#6b3fa0", "#c9f24b", "bolt"], ["Pepper Pilots", "#1f8a4c", "#e23b3b", "vert"], ["Velvet Vipers", "#7a1f52", "#f4c6dd", "sash"], ["Biscuit Bears", "#8a5a33", "#f7e2bd", "half"], ["Neon Newts", "#1b1d2b", "#39ff9e", "bolt"], ["Marble Marlins", "#dfe6ee", "#1e6fb8", "vert"], ["Saffron Storks", "#ff9d1c", "#7a1b1b", "hoops"], ["Quartz Quails", "#f2a7c0", "#4a4f63", "half"], ["Tundra Turtles", "#2f6f6b", "#f3f0dd", "sash"], ["Plum Puffins", "#5a2a6e", "#ffb347", "hoops"], ["Orbit Otters", "#22335f", "#ff6f59", "bolt"]], function (r) { return { id: "t-" + r[0].toLowerCase().replace(/ /g, ""), n: r[0], p: 40, c: r[1], d: r[2], m: "team", k: r[3] }; });

	var TRAILS = [["plain", "Smooth", 0], ["dash", "Dashes", 15], ["dots", "Bubbles", 15], ["rainbow", "Rainbow", 40], ["stars", "Stars", 30], ["hearts", "Hearts", 30], ["paws", "Paw prints", 25], ["candy", "Candy cane", 30], ["fire", "Fire", 40], ["ice", "Ice", 40], ["neon", "Neon", 35], ["rail", "Railway", 25], ["leaves", "Leaves", 25], ["notes", "Music", 30]].map(function (r) { return { id: r[0], n: r[1], p: r[2] }; });
	var FX = [["ripple", "Ripple", 0], ["sparkle", "Sparkles", 20], ["confetti", "Confetti", 25], ["hearts", "Hearts", 25], ["stars", "Stars", 25], ["splash", "Paint splash", 30], ["bubbles", "Bubbles", 20], ["leaves", "Leaves", 20], ["fireworks", "Fireworks", 45], ["snow", "Snowflakes", 25]].map(function (r) { return { id: r[0], n: r[1], p: r[2] }; });
	/* three goals a day, the same for everybody: k = what is counted over the whole day (or in one game / one loop) */
	var GOALS = [["cap", 60, "Capture 60% of a map in total today", 20], ["cap", 120, "Capture 120% of a map in total today", 30], ["loop", 6, "Capture 6% with a single loop", 15], ["loop", 10, "Capture 10% with a single loop", 25], ["cuts", 5, "Cut 5 trails", 15], ["cuts", 12, "Cut 12 trails", 25], ["found", 15, "Pick up 15 coins", 15], ["games", 3, "Finish 3 games", 15], ["podium", 2, "Finish in the first three twice", 20], ["own", 25, "Own 25% of a map", 20], ["maps", 2, "Finish games on 2 different maps", 15], ["modes", 2, "Finish games in 2 different modes", 15]].map(function (r, i) { return { i: i, k: r[0], n: r[1], t: r[2], p: r[3] }; });
	function goals(day) { var h = 2166136261, i, out = [], ks = {}; day = String(day); for (i = 0; i < day.length; i++) { h ^= day.charCodeAt(i); h = Math.imul(h, 16777619); } h >>>= 0; while (out.length < 3) { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; var g = GOALS[(h >>> 8) % GOALS.length]; if (!ks[g.k]) { ks[g.k] = 1; out.push(g); } } return out; }
	var by = {}; S.forEach(function (s) { by[s.id] = s; });
	return { SKINS: S, TRAILS: TRAILS, FX: FX, GOALS: GOALS, goals: goals, skin: function (id) { return by[id] || S[0]; }, START: 25 };
});

/* MES Landsnip drawing kit: map themes, land patterns, player heads, trails. Pictures = 4 x 4 sheets in img/ (animals, food, space by Gemini, props by Grok).
   window.MESSnipArt.make(imgPath, ready) -> {theme, tile, head, trail, prop, sheet, coin} */
window.MESSnipArt = (function () {
	"use strict";
	var TAU = Math.PI * 2, SHEETS = ["animals", "food", "space", "props"];
	/* sea = around the map, side = the cliff under the ground, g1 / g2 = ground, dot = marks on it, rocks / trees = places in the props sheet */
	var THEMES = {
		meadow: { sea: "#2b7fb8", sea2: "#3b92ca", side: "#7a5a35", g1: "#cfe8a8", g2: "#c2df98", dot: "#a9cc7c", rock: [8, 4], out: [4, 5] },
		island: { sea: "#1489b5", sea2: "#2aa3cc", side: "#c79a55", g1: "#f4e3b2", g2: "#eedaa2", dot: "#dcc485", rock: [6, 8], out: [6] },
		desert: { sea: "#b5633a", sea2: "#c47448", side: "#8a4424", g1: "#f3cf95", g2: "#ebc484", dot: "#d9ad69", rock: [15, 7], out: [7, 15] },
		snow: { sea: "#356a9c", sea2: "#4479ab", side: "#8db7d8", g1: "#eef6fc", g2: "#e2eef8", dot: "#c6dcee", rock: [10, 9], out: [9] },
		candy: { sea: "#8f4fb0", sea2: "#a060c0", side: "#c5578f", g1: "#fde3ef", g2: "#fad6e7", dot: "#f3b9d3", rock: [12, 13], out: [13, 12] },
		moon: { sea: "#161a33", sea2: "#20254a", side: "#6d7286", g1: "#d3d6e0", g2: "#c7cbd8", dot: "#afb4c4", rock: [11], out: [], stars: 1 },
		twins: { sea: "#0f8f8a", sea2: "#24a59f", side: "#8c6a3c", g1: "#d9ecb5", g2: "#cfe5a5", dot: "#b2d083", rock: [4, 8], out: [6, 4] },
		night: { sea: "#0d1226", sea2: "#151c38", side: "#2a3560", g1: "#3a4776", g2: "#33406d", dot: "#50609a", rock: [14], out: [14], dark: 1 }
	};
	function mk(w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h || w; return c; }
	function mix(a, b, t) { var i, o = "#"; for (i = 1; i < 7; i += 2) { var x = parseInt(a.substr(i, 2), 16), y = parseInt(b.substr(i, 2), 16); o += ("0" + Math.round(x + (y - x) * t).toString(16)).slice(-2); } return o; }
	function lum(a) { return (parseInt(a.substr(1, 2), 16) * 0.3 + parseInt(a.substr(3, 2), 16) * 0.59 + parseInt(a.substr(5, 2), 16) * 0.11) / 255; }
	function far(a, b) { var s = 0, i; for (i = 1; i < 7; i += 2) s += Math.abs(parseInt(a.substr(i, 2), 16) - parseInt(b.substr(i, 2), 16)); return s; }
	function star(c, x, y, r, n) { c.beginPath(); n = n || 5; for (var i = 0; i < n * 2; i++) { var a = i / n * Math.PI - Math.PI / 2, q = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); }
	function heart(c, x, y, r) { c.beginPath(); c.moveTo(x, y + r * 0.9); c.bezierCurveTo(x - r * 1.5, y - r * 0.2, x - r * 0.7, y - r * 1.2, x, y - r * 0.35); c.bezierCurveTo(x + r * 0.7, y - r * 1.2, x + r * 1.5, y - r * 0.2, x, y + r * 0.9); c.closePath(); }
	function leaf(c, x, y, r, a) { c.beginPath(); c.save(); c.translate(x, y); c.rotate(a || 0); c.moveTo(-r, 0); c.quadraticCurveTo(0, -r * 0.9, r, 0); c.quadraticCurveTo(0, r * 0.9, -r, 0); c.restore(); c.closePath(); }
	function bolt(c, x, y, r) { c.beginPath(); [[0.25, -1], [-0.55, 0.15], [-0.05, 0.15], [-0.25, 1], [0.55, -0.2], [0.05, -0.2]].forEach(function (p) { c.lineTo(x + p[0] * r, y + p[1] * r); }); c.closePath(); }
	/* one square of a pattern that repeats without a seam (N px) */
	function motif(c, m, N, a, b) {
		var i, j, q = N / 4; c.fillStyle = b; c.strokeStyle = b; c.lineCap = "round"; c.lineJoin = "round";
		function nine(f) { for (var u = -1; u < 2; u++) for (var v = -1; v < 2; v++) { c.save(); c.translate(u * N, v * N); f(); c.restore(); } }
		if (m === "dots") for (i = 0; i < 4; i++) for (j = 0; j < 4; j++) { c.beginPath(); c.arc((i + (j % 2 ? 0.75 : 0.25)) * q, (j + 0.5) * q, q * 0.22, 0, TAU); c.fill(); }
		else if (m === "check") for (i = 0; i < 4; i++) for (j = 0; j < 4; j++) { if ((i + j) % 2) c.fillRect(i * q, j * q, q, q); }
		else if (m === "stripe") for (i = 0; i < 4; i++) c.fillRect(0, i * q, N, q / 2);
		else if (m === "zebra") { c.lineWidth = q * 0.42; for (j = -1; j < 5; j++) { c.beginPath(); for (i = -1; i <= 17; i++) c.lineTo(i * N / 16, (j + 0.5) * q + Math.sin(i / 16 * TAU) * q * 0.42 + Math.sin(i / 8 * TAU + j * Math.PI) * q * 0.14); c.stroke(); } }
		else if (m === "brick") { c.lineWidth = N * 0.018; for (j = 0; j < 8; j++) { c.beginPath(); c.moveTo(0, j * N / 8); c.lineTo(N, j * N / 8); c.stroke(); for (i = 0; i < 4; i++) { var x = (i + (j % 2 ? 0.5 : 0)) * q; c.beginPath(); c.moveTo(x, j * N / 8); c.lineTo(x, (j + 1) * N / 8); c.stroke(); } } }
		else if (m === "hex") { c.lineWidth = N * 0.022; var hx = N / 4, hy = N / 6; nine(function () { for (j = 0; j < 4; j++) for (i = 0; i < 4; i++) { var X = (i + (j % 2 ? 0.5 : 0)) * hx, Y = j * N / 4; c.beginPath(); c.moveTo(X, Y); c.lineTo(X, Y + hy); c.lineTo(X + hx / 2, Y + N / 4); c.moveTo(X, Y + hy); c.lineTo(X - hx / 2, Y + N / 4); c.stroke(); } }); }
		else if (m === "wave") { c.lineWidth = N * 0.035; for (j = 0; j < 5; j++) { c.beginPath(); for (i = 0; i <= 32; i++) c.lineTo(i * N / 32, (j + 0.5) * N / 5 + Math.sin(i / 32 * TAU * 2 + j * TAU / 5 * 2) * N * 0.045); c.stroke(); } }
		else if (m === "zig") { c.lineWidth = N * 0.045; nine(function () { for (j = 0; j < 4; j++) { c.beginPath(); for (i = 0; i <= 8; i++) c.lineTo(i * N / 8, (j + 0.5) * q + (i % 2 ? q * 0.3 : -q * 0.3)); c.stroke(); } }); }
		else if (m === "spots") { var S = [[0.12, 0.15, 1], [0.45, 0.08, 0.8], [0.8, 0.2, 1.1], [0.28, 0.4, 1.1], [0.62, 0.42, 0.9], [0.95, 0.5, 0.9], [0.1, 0.68, 0.9], [0.42, 0.72, 1.1], [0.76, 0.76, 1], [0.24, 0.95, 0.8], [0.6, 0.97, 0.8]]; nine(function () { S.forEach(function (s, k) { var r = N * 0.05 * s[2]; c.lineWidth = r * 0.75; c.beginPath(); c.arc(s[0] * N, s[1] * N, r, k, k + 2.2); c.stroke(); c.beginPath(); c.arc(s[0] * N, s[1] * N, r, k + 3, k + 5); c.stroke(); }); }); }
		else if (m === "camo") { var B = [[0.15, 0.2, 0.16, 0.09], [0.6, 0.12, 0.2, 0.1], [0.9, 0.42, 0.13, 0.12], [0.38, 0.5, 0.2, 0.1], [0.12, 0.75, 0.15, 0.11], [0.7, 0.72, 0.18, 0.1], [0.45, 0.9, 0.14, 0.07]]; nine(function () { B.forEach(function (s, k) { c.fillStyle = k % 3 === 1 ? mix(a, "#000000", 0.12) : k % 3 === 2 ? mix(a, "#ffffff", 0.2) : b; c.beginPath(); c.ellipse(s[0] * N, s[1] * N, s[2] * N, s[3] * N, k, 0, TAU); c.fill(); c.beginPath(); c.ellipse((s[0] + 0.07) * N, (s[1] + 0.05) * N, s[2] * N * 0.6, s[3] * N, k + 1, 0, TAU); c.fill(); }); }); }
		else if (m === "heart") for (i = 0; i < 3; i++) for (j = 0; j < 4; j++) { heart(c, (i + (j % 2 ? 0.72 : 0.25)) * N / 3, (j + 0.5) * q, q * 0.24); c.fill(); }
		else if (m === "star") nine(function () { [[0.15, 0.2, 1], [0.55, 0.1, 0.6], [0.85, 0.32, 0.9], [0.38, 0.45, 0.7], [0.1, 0.62, 0.6], [0.66, 0.62, 1.1], [0.3, 0.85, 1], [0.9, 0.86, 0.6]].forEach(function (s) { star(c, s[0] * N, s[1] * N, N * 0.055 * s[2]); c.fill(); }); });
		else if (m === "plaid") { c.globalAlpha = 0.45; for (i = 0; i < 2; i++) { c.fillRect(i * N / 2 + N * 0.08, 0, N * 0.09, N); c.fillRect(0, i * N / 2 + N * 0.08, N, N * 0.09); c.fillRect(i * N / 2 + N * 0.32, 0, N * 0.025, N); c.fillRect(0, i * N / 2 + N * 0.32, N, N * 0.025); } c.globalAlpha = 1; }
		else if (m === "confetti") nine(function () { var C = [b, "#2f9be0", "#f7b500", "#34b36b", "#8a4fd8"]; for (i = 0; i < 26; i++) { c.save(); c.translate(((i * 0.381) % 1) * N, ((i * 0.617 + 0.1) % 1) * N); c.rotate(i * 1.7); c.fillStyle = C[i % 5]; c.fillRect(-N * 0.03, -N * 0.012, N * 0.06, N * 0.026); c.restore(); } });
		else if (m === "circuit") { c.lineWidth = N * 0.016; nine(function () { [[0.05, 0.2, 0.4, 0.2, 0.55, 0.35], [0.55, 0.1, 0.95, 0.1], [0.75, 0.3, 0.75, 0.55, 0.95, 0.75], [0.1, 0.45, 0.3, 0.45, 0.45, 0.6, 0.45, 0.85], [0.1, 0.7, 0.25, 0.85], [0.62, 0.9, 0.85, 0.9]].forEach(function (p) { c.beginPath(); for (var k = 0; k < p.length; k += 2) c.lineTo(p[k] * N, p[k + 1] * N); c.stroke(); [0, p.length - 2].forEach(function (k) { c.beginPath(); c.arc(p[k] * N, p[k + 1] * N, N * 0.022, 0, TAU); c.fill(); }); }); }); }
		else if (m === "lava") { c.lineWidth = N * 0.03; nine(function () { [[0, 0.3, 0.2, 0.22, 0.4, 0.35, 0.62, 0.2, 0.8, 0.32, 1, 0.3], [0.4, 0.35, 0.36, 0.6, 0.5, 0.78, 0.42, 1], [0.42, 0, 0.5, 0.14, 0.62, 0.2], [0.8, 0.32, 0.86, 0.6, 0.7, 0.8, 0.5, 0.78], [0, 0.72, 0.2, 0.66, 0.36, 0.6], [0.86, 0.6, 1, 0.72]].forEach(function (p) { c.beginPath(); for (var k = 0; k < p.length; k += 2) c.lineTo(p[k] * N, p[k + 1] * N); c.stroke(); }); }); }
	}
	function shirt(c, k, N, b) {
		var i; c.fillStyle = b;
		if (k === "vert") for (i = 0; i < 4; i++) c.fillRect(i * N / 4, 0, N / 8, N);
		else if (k === "hoops") for (i = 0; i < 4; i++) c.fillRect(0, i * N / 4, N, N / 8);
		else if (k === "half") for (i = 0; i < 2; i++) c.fillRect(i * N / 2, 0, N / 4, N);
		else if (k === "sash") for (i = -2; i < 3; i++) { c.beginPath(); c.moveTo(i * N / 2, 0); c.lineTo(i * N / 2 + N / 6, 0); c.lineTo(i * N / 2 + N / 6 + N, N); c.lineTo(i * N / 2 + N, N); c.fill(); }
		else [[0.25, 0.25], [0.75, 0.25], [0, 0.75], [0.5, 0.75], [1, 0.75]].forEach(function (p) { bolt(c, p[0] * N, p[1] * N, N * 0.17); c.fill(); });
	}
	function make(path, ready) {
		var im = {}, tiles = {}, heads = {}, left = SHEETS.length;
		SHEETS.forEach(function (k) { var i = new Image(); i.onload = function () { im[k] = i; tiles = {}; heads = {}; if (ready) ready(--left === 0); }; i.src = path + k + ".webp"; });
		function pic(c, sh, k, x, y, s) { var i = im[sh]; if (!i) return false; var q = i.width / 4; c.drawImage(i, k % 4 * q, (k >> 2) * q, q, q, x - s / 2, y - s / 2, s, s); return true; }
		/* the repeating square of a land */
		function tile(sk) {
			if (tiles[sk.id]) return tiles[sk.id]; var N = 256, t = mk(N), c = t.getContext("2d");
			c.fillStyle = sk.c; c.fillRect(0, 0, N, N);
			if (sk.m === "team") shirt(c, sk.k, N, mix(sk.c, sk.d, 0.82));
			else if (sk.m === "pic") { c.fillStyle = mix(sk.c, "#ffffff", 0.14); c.beginPath(); c.arc(N / 4, N / 4, N * 0.19, 0, TAU); c.arc(N * 0.75, N * 0.75, N * 0.19, 0, TAU); c.fill(); c.globalAlpha = 0.62; pic(c, sk.s[0], sk.s[1], N / 4, N / 4, N * 0.36); pic(c, sk.s[0], sk.s[1], N * 0.75, N * 0.75, N * 0.36); c.globalAlpha = 1; }
			else if (sk.m) motif(c, sk.m, N, sk.c, mix(sk.c, sk.d, 0.8));
			else { c.fillStyle = mix(sk.c, "#ffffff", 0.09); c.fillRect(0, 0, N / 2, N / 2); c.fillRect(N / 2, N / 2, N / 2, N / 2); }
			return (tiles[sk.id] = t);
		}
		/* the player: a cube seen from above and a little from the front (with eyes, or an avatar's face on it), or a sticker. key + px are cached. EYE = where the middle of the top is */
		function box(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
		function head(sk, px, face) {
			var id = (face ? "av" + face.__n : sk.id) + ":" + (px = Math.max(16, Math.round(px / 8) * 8)); if (heads[id]) return heads[id];
			var t = mk(px), c = t.getContext("2d"), pics = sk.m === "pic" && !face, g, X = px * 0.13, Y = px * 0.08, w = px * 0.74, h = px * 0.68;
			if (pics && pic(c, sk.s[0], sk.s[1], px / 2, px / 2, px)) return (heads[id] = t);
			c.fillStyle = "#fff"; box(c, px * 0.08, px * 0.03, px * 0.84, px * 0.94, px * 0.17); c.fill();
			g = c.createLinearGradient(0, Y + h, 0, px * 0.92); g.addColorStop(0, mix(sk.c, "#000000", 0.24)); g.addColorStop(1, mix(sk.c, "#000000", 0.48)); c.fillStyle = g; box(c, X, Y, w, px * 0.84, px * 0.13); c.fill();
			c.save(); box(c, X, Y, w, h, px * 0.13); c.clip();
			if (face) { c.fillStyle = mix(sk.c, "#ffffff", 0.55); c.fillRect(0, 0, px, px); c.drawImage(face, px / 2 - h / 2, Y, h, h); }
			else { c.drawImage(tile(sk), 0, 0, 256, 256, X, Y, w, w); g = c.createLinearGradient(X, Y, X + w * 0.6, Y + h); g.addColorStop(0, "rgba(255,255,255,0.42)"); g.addColorStop(0.55, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(0,0,0,0.12)"); c.fillStyle = g; c.fillRect(0, 0, px, px); }
			c.restore(); c.strokeStyle = "rgba(255,255,255,0.55)"; c.lineWidth = px * 0.022; box(c, X, Y, w, h, px * 0.13); c.stroke();
			return pics ? t : (heads[id] = t);
		}
		function eyes(c, x, y, r, a, blink) {
			var dx = Math.cos(a) * r, dy = Math.sin(a) * r, k; for (k = -1; k < 2; k += 2) {
				var ex = x + dx * 0.22 + k * r * 0.33, ey = y + dy * 0.2 - r * 0.08; c.fillStyle = "#fff"; c.beginPath(); c.ellipse(ex, ey, r * 0.25, r * (blink ? 0.05 : 0.3), 0, 0, TAU); c.fill();
				if (!blink) { c.fillStyle = "#17202c"; c.beginPath(); c.arc(ex + dx * 0.1, ey + dy * 0.13, r * 0.14, 0, TAU); c.fill(); }
			}
		}
		/* a trail along the flat point list p (x, y, ...): w = width, tm = seconds, for moving kinds */
		function trail(c, kind, sk, p, w, tm) {
			var n = p.length, i, col = sk.c, lite = mix(col, "#ffffff", 0.35); if (n < 4) return;
			function line() { c.beginPath(); c.moveTo(p[0], p[1]); for (var k = 2; k < n - 2; k += 2) c.quadraticCurveTo(p[k], p[k + 1], (p[k] + p[k + 2]) / 2, (p[k + 1] + p[k + 3]) / 2); c.lineTo(p[n - 2], p[n - 1]); }
			function every(step, f) { var L = 0, next = step * 0.5, q = 0; for (var k = 2; k < n; k += 2) { var dx = p[k] - p[k - 2], dy = p[k + 1] - p[k - 1], d = Math.sqrt(dx * dx + dy * dy); while (d > 0 && next < L + d) { var t = (next - L) / d; f(p[k - 2] + dx * t, p[k - 1] + dy * t, q++, Math.atan2(dy, dx)); next += step; } L += d; } }
			function stroke(s, l, a) { c.strokeStyle = s; c.lineWidth = l; c.globalAlpha = a == null ? 1 : a; c.stroke(); c.globalAlpha = 1; }
			c.lineCap = "round"; c.lineJoin = "round"; line();
			if (kind === "dash") { stroke(lite, w, 0.45); c.setLineDash([w * 1.1, w * 1.3]); c.lineCap = "butt"; line(); stroke(col, w); c.setLineDash([]); }
			else if (kind === "dots") { stroke(lite, w, 0.35); every(w * 0.95, function (x, y, q) { c.fillStyle = q % 2 ? lite : col; c.beginPath(); c.arc(x, y, w * (q % 2 ? 0.34 : 0.5), 0, TAU); c.fill(); c.fillStyle = "rgba(255,255,255,0.6)"; c.beginPath(); c.arc(x - w * 0.14, y - w * 0.16, w * 0.12, 0, TAU); c.fill(); }); }
			else if (kind === "rainbow") { stroke("#ffffff", w * 1.12, 0.6); every(w * 0.4, function (x, y, q) { c.fillStyle = "hsl(" + ((q * 11 - tm * 90) % 360) + ",85%,60%)"; c.beginPath(); c.arc(x, y, w * 0.5, 0, TAU); c.fill(); }); }
			else if (kind === "candy") { stroke("#ffffff", w); every(w * 0.95, function (x, y, q, a) { c.strokeStyle = col; c.lineWidth = w * 0.34; c.lineCap = "butt"; c.beginPath(); c.moveTo(x + Math.cos(a + 2) * w * 0.52, y + Math.sin(a + 2) * w * 0.52); c.lineTo(x - Math.cos(a + 2) * w * 0.52, y - Math.sin(a + 2) * w * 0.52); c.stroke(); }); }
			else if (kind === "neon") { stroke(col, w * 1.5, 0.28); stroke(lite, w * 0.85, 0.9); stroke("#ffffff", w * 0.32); }
			else if (kind === "rail") { stroke(mix(col, "#ffffff", 0.6), w, 0.55); every(w * 0.7, function (x, y, q, a) { c.strokeStyle = "#7b5330"; c.lineWidth = w * 0.22; c.lineCap = "butt"; c.beginPath(); c.moveTo(x - Math.sin(a) * w * 0.55, y + Math.cos(a) * w * 0.55); c.lineTo(x + Math.sin(a) * w * 0.55, y - Math.cos(a) * w * 0.55); c.stroke(); }); [-1, 1].forEach(function (s) { c.fillStyle = col; every(w * 0.13, function (x, y, q, a) { c.beginPath(); c.arc(x - Math.sin(a) * w * 0.33 * s, y + Math.cos(a) * w * 0.33 * s, w * 0.09, 0, TAU); c.fill(); }); }); }
			else if (kind === "fire" || kind === "ice") { var F = kind === "fire" ? ["#ff5a1f", "#ffa62b", "#ffe66b"] : ["#3aa8ea", "#9fe0ff", "#ffffff"]; stroke(F[0], w); every(w * 0.62, function (x, y, q) { var k = 0.62 + 0.22 * Math.sin(tm * 9 + q * 2.1); c.fillStyle = F[1]; if (kind === "fire") { c.beginPath(); c.arc(x, y, w * 0.5 * k, 0, TAU); } else star(c, x, y, w * 0.62 * k, 6); c.fill(); c.fillStyle = F[2]; c.beginPath(); c.arc(x, y, w * 0.24 * k, 0, TAU); c.fill(); }); stroke(col, w * 0.16, 0.9); }
			else {
				stroke(lite, w); if (kind === "plain") { stroke(mix(col, "#ffffff", 0.12), w * 0.62); return; }
				every(w * 1.15, function (x, y, q, a) {
					c.fillStyle = "#fff"; if (kind === "stars") star(c, x, y, w * 0.46); else if (kind === "hearts") heart(c, x, y, w * 0.36); else if (kind === "leaves") { c.fillStyle = q % 2 ? "#4f9e3a" : "#8cc152"; leaf(c, x, y, w * 0.55, a + 0.6); }
					else if (kind === "notes") { c.fillStyle = "#22313f"; c.beginPath(); c.ellipse(x - w * 0.1, y + w * 0.2, w * 0.2, w * 0.15, -0.3, 0, TAU); c.rect(x + w * 0.03, y - w * 0.42, w * 0.08, w * 0.6); c.rect(x + w * 0.03, y - w * 0.42, w * 0.28, w * 0.12); }
					else { var s = q % 2 ? 1 : -1, X = x - Math.sin(a) * w * 0.2 * s, Y = y + Math.cos(a) * w * 0.2 * s; c.beginPath(); c.arc(X, Y, w * 0.17, 0, TAU); [-0.7, 0, 0.7].forEach(function (b) { c.moveTo(X + Math.cos(a + b) * w * 0.28 + w * 0.08, Y + Math.sin(a + b) * w * 0.28); c.arc(X + Math.cos(a + b) * w * 0.28, Y + Math.sin(a + b) * w * 0.28, w * 0.08, 0, TAU); }); }
					c.fill();
				});
			}
		}
		return { theme: function (k) { return THEMES[k]; }, tile: tile, head: head, eyes: eyes, trail: trail, pic: pic, has: function (k) { return !!im[k]; }, forget: function () { heads = {}; } };
	}
	return { make: make, mix: mix, lum: lum, far: far, star: star, heart: heart, leaf: leaf, bolt: bolt, canvas: mk, THEMES: THEMES };
})();

/* MES Landsnip page (mes.fm/landsnip). Rules: lib.js (MESSnip). Shop: skins.js (MESSnipShop). Drawing: art.js (MESSnipArt).
   State in localStorage "mes-landsnip:v1" (coins, what is owned, settings, statistics, today's goals). Avatars: /main_js/avatar-kit.js (MESAvatar), loaded
   if it exists. In the phone app window.MESSnipApp = {about: html}. Debug: window.MESSnipDebug (step(ms) for a hidden pane). */
(function () {
	"use strict";
	var L = window.MESSnip, SH = window.MESSnipShop, AR = window.MESSnipArt, root = document.getElementById("ls"); if (!L || !SH || !AR || !root) return;
	var $ = function (id) { return document.getElementById(id); }, APP = window.MESSnipApp || null;
	var IMG = "/landsnip/img/", KIT = "/main_js/avatar-kit.js?v=3", SITE = "https://mes.fm/landsnip", LS = "mes-landsnip:v1", TAU = Math.PI * 2;
	var view = $("ls-view"), stage = $("ls-stage"), cv = $("ls-cv"), cx = cv.getContext("2d"), ovEl = $("ls-ov"), mini = $("ls-mini"), COARSE = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	function num(n) { return Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
	function plural(n, w) { return num(n) + " " + w + (n === 1 ? "" : "s"); }
	function pc(x) { return x < 10 ? (Math.floor(x * 10) / 10).toFixed(1) + "%" : Math.floor(x) + "%"; }
	var toastT; function toast(m) { var t = $("ls-toast"); t.textContent = m; t.classList.add("tu-toast--show"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 3000); }

	/* ---------- what is kept ---------- */
	var S = { coins: SH.START, own: {}, skin: "c-tangerine", skin2: "c-ocean", trail: "plain", fx: "ripple", mode: "classic", map: "random", lv: 0, speed: 1, two: false, snd: true, calm: false, self: false, av: 0, avc: "", games: 0, tips: 0,
		st: { games: 0, wins: 0, cuts: 0, coins: 0, spent: 0, loop: 0, secs: 0 }, best: {}, day: null };
	try { var old = JSON.parse(localStorage.getItem(LS) || "null"); if (old) Object.keys(old).forEach(function (k) { if (k === "st") Object.assign(S.st, old.st); else if (k in S) S[k] = old[k]; }); } catch (e) {}
	function save() { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {} }
	function owns(kind, o) { return !o.p || !!S.own[kind + ":" + o.id]; }
	["skin", "skin2"].forEach(function (k) { if (!owns("skin", SH.skin(S[k]))) S[k] = k === "skin" ? "c-tangerine" : "c-ocean"; });
	if (!SH.TRAILS.some(function (t) { return t.id === S.trail && owns("trail", t); })) S.trail = "plain"; if (!SH.FX.some(function (t) { return t.id === S.fx && owns("fx", t); })) S.fx = "ripple";
	if (!L.MODES[S.mode]) S.mode = "classic"; if (S.map !== "random" && !L.MAPS[S.map]) S.map = "random"; S.lv = Math.max(0, Math.min(3, S.lv | 0)); if (!L.SPEEDS[S.speed]) S.speed = 1;
	function today() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
	function day() { if (!S.day || S.day.d !== today()) S.day = { d: today(), n: {}, done: {}, maps: {}, modes: {} }; return S.day; }
	(function () { var q = new URLSearchParams(location.search); if (L.MODES[q.get("m")]) S.mode = q.get("m"); if (L.MAPS[q.get("map")]) S.map = q.get("map"); if (q.get("avatar") === "1") { S.av = 1; try { if (localStorage.getItem("mes-avatar:v1")) S.avc = ""; } catch (e) {} } })();   // "Play as this avatar" on mes.fm/avatar: the person chosen there beats an older pasted code

	var art = AR.make(IMG, function () { patt = {}; if (menuOn) refreshPics(); });

	/* ---------- avatars (another MES tool; everything here works without it) ---------- */
	var face = null, faceN = 0, kit = false;
	(function () { if (window.MESAvatar) { kit = true; setTimeout(loadFace, 0); return; } var s = document.createElement("script"); s.src = KIT; s.async = true; s.onload = function () { kit = !!window.MESAvatar; loadFace(); if (menuOn === "shop") shop(); }; document.head.appendChild(s); })();
	function avatar() {
		if (!window.MESAvatar) return null;
		try { if (S.avc) { var a = MESAvatar.decode(S.avc); if (a) return a; } } catch (e) {}
		try { return MESAvatar.current() || (MESAvatar.list() || [])[0] || null; } catch (e) { return null; }
	}
	function loadFace(again) {
		var a = avatar(); if (!a) { face = null; return; }
		var c = AR.canvas(192); try { MESAvatar.draw(c.getContext("2d"), a, 0, 0, 192, { crop: "face" }); } catch (e) { face = null; return; }
		c.__n = ++faceN; face = c; art.forget(); if (menuOn) refreshPics();
		if (!again) { setTimeout(function () { loadFace(1); }, 700); setTimeout(function () { loadFace(1); }, 2600); }   // pictures inside an avatar may still be loading
	}
	window.addEventListener("storage", function (e) { if (e.key === "mes-avatar:v1") loadFace(); });
	window.addEventListener("focus", function () { if (S.av && kit) loadFace(1); });

	/* ---------- the running game ---------- */
	var run = null, menuOn = "home", paused = true, slow = 0, patt = {}, parts = [], flashes = [], ghosts = [], texts = [], cams = [], tm = 0, overAt = 0, lastMini = null, dirtyMini = true;
	function pickSkin(n, used, r) { var i, s, k; for (i = 0; i < 60; i++) { s = SH.SKINS[Math.floor(r() * SH.SKINS.length)]; for (k = 0; k < used.length; k++) if (AR.far(used[k].c, s.c) < 105 || used[k].id === s.id) break; if (k === used.length || i > 50) return s; } return s; }
	function begin(o) {
		o = o || {}; var demo = !!o.demo, keys = Object.keys(L.MAPS), map = o.map || (S.map === "random" ? keys[Math.floor(Math.random() * keys.length)] : S.map), seed = o.seed || Math.floor(Math.random() * 1e9);
		var g = L.create({ mode: demo ? "party" : S.mode, map: demo ? "island" : map, level: demo ? 2 : S.lv, speed: demo ? 1 : S.speed, seed: seed, humans: !demo && S.two ? 2 : 1, auto: demo, safeSelf: S.self && !demo, secs: demo ? 9e4 : 0 });
		var r = (function (x) { return function () { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; })(L.hash(seed)), used = [], sk = {}, lands = {};
		g.p.forEach(function (p) { if (p.human && !demo) { sk[p.id] = SH.skin(p.id === 1 ? S.skin : S.skin2); if (p.id === 2 && AR.far(sk[2].c, sk[1].c) < 60) sk[2] = pickSkin(2, [sk[1]], r); used.push(sk[p.id]); if (!lands[p.land]) lands[p.land] = sk[p.id]; } });
		g.p.forEach(function (p) { if (!sk[p.id]) { sk[p.id] = pickSkin(p.id, used, r); used.push(sk[p.id]); if (!lands[p.land]) lands[p.land] = sk[p.id]; } });
		run = { g: g, demo: demo, sk: sk, land: lands, path: {}, ver: {}, paths: {}, input: [null, null], paid: false, hint: 0, map: map, start: tm, shake: 0 };
		var solid = g.solid; run.ground = toPath(L.outline(function (c) { return !solid[c]; }, g.W)); run.th = art.theme(g.map); run.tile = groundTile(run.th); run.trees = scenery(g, run.th);
		parts = []; flashes = []; ghosts = []; texts = []; cams = []; overAt = 0; slow = 0; lastMini = null; joy = [null, null]; mouse = null;
		g.p.slice(0, g.humans).forEach(function (p, i) { cams[i] = { x: p.x, y: p.y, z: 0 }; });
		dirtyMini = true; drawMini(); hud(true);
		if (!demo) { document.documentElement.classList.add("ls-gaming"); say(g.M.name + " on " + L.MAPS[g.map].name + ". Go!"); if (newbie()) tip(COARSE ? "Drag anywhere to steer. Go out of your coloured land..." : "Move the mouse or use the arrow keys. Go out of your coloured land...", 6); else tip("", 0); }
	}
	function toPath(loops) { var P = new Path2D(); loops.forEach(function (p) { var n = p.length; if (n < 6) return; P.moveTo((p[n - 2] + p[0]) / 2, (p[n - 1] + p[1]) / 2); for (var i = 0; i < n; i += 2) { var j = (i + 2) % n; P.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[j]) / 2, (p[i + 1] + p[j + 1]) / 2); } P.closePath(); }); return P; }
	function groundTile(t) {
		var c = AR.canvas(256), k = c.getContext("2d"), i, r = 7; function q() { r = (r * 48271) % 2147483647; return r / 2147483647; }
		k.fillStyle = t.g1; k.fillRect(0, 0, 256, 256); k.fillStyle = t.g2; k.fillRect(0, 0, 128, 128); k.fillRect(128, 128, 128, 128); k.fillStyle = t.dot;
		for (i = 0; i < 26; i++) { var x = 12 + q() * 232, y = 12 + q() * 232, s = 2 + q() * 3.4; k.globalAlpha = 0.75; k.beginPath(); if (t.dark) k.rect(x, y, s * 1.4, s * 1.4); else if (t.stars) { k.arc(x, y, s * 2, 0, TAU); } else k.ellipse(x, y, s * 1.7, s * 0.8, 0, 0, TAU); k.fill(); } return c;
	}
	/* props on the rocks, and around the map in the water */
	function scenery(g, t) {
		var out = [], i, a, r = L.hash(g.seed + "t"); function q() { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return r / 4294967296; }
		g.rocks.forEach(function (o) { out.push({ x: o.x, y: o.y, s: o.r * 2.75, k: t.rock[o.k % t.rock.length] }); });
		if (t.out.length) for (i = 0; i < 70 && out.length < g.rocks.length + 26; i++) { a = q() * TAU; var R = g.W * (0.5 + q() * 0.14), x = g.W / 2 + Math.cos(a) * R * 1.1, y = g.W / 2 + Math.sin(a) * R * 1.1, ok = true, b; for (b = 0; b < 12 && ok; b++) if (!L.isSolid(g, x + Math.cos(b) * 5, y + Math.sin(b) * 5)) ok = false; if (ok && !out.some(function (e) { return Math.hypot(e.x - x, e.y - y) < 9; })) out.push({ x: x, y: y, s: 6 + q() * 3, k: t.out[Math.floor(q() * t.out.length)], isle: 1 }); }
		return out.sort(function (a, b) { return a.y - b.y; });
	}
	function pattern(sk) { if (patt[sk.id]) return patt[sk.id]; var p = cx.createPattern(art.tile(sk), "repeat"); p.setTransform(new DOMMatrix([9 / 256, 0, 0, 9 / 256, 0, 0])); return (patt[sk.id] = p); }

	/* ---------- events of a step: sounds, sparks, words ---------- */
	function me(id) { return run.g.p[id - 1].human && !run.demo; }
	function seen(x, y) { return cams.some(function (c) { return Math.abs(c.x - x) < 45 && Math.abs(c.y - y) < 45; }); }
	function events(ev) {
		var g = run.g; ev.forEach(function (e) {
			var p = e.p && g.p[e.p - 1], sk = p && run.sk[p.id], mine = p && me(p.id);
			if (e.k === "cap") {
				dirtyMini = true; if (!seen(e.x, e.y) && !mine) return;
				var set = {}, i, x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0; e.cells.forEach(function (c) { set[c] = 1; var x = c % g.W, y = (c / g.W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; });
				flashes.push({ P: toPath(L.outline(function (c) { return set[c] === 1; }, g.W, [x0, y0, x1, y1])), t: 0, x: e.x, y: e.y, big: Math.max(x1 - x0, y1 - y0) });
				var n = S.calm ? 0 : Math.min(mine ? 70 : 18, 6 + e.cells.length / 6); for (i = 0; i < n; i++) { var c = e.cells[Math.floor(Math.random() * e.cells.length)]; spark(mine ? S.fx : "ripple", c % g.W + 0.5, ((c / g.W) | 0) + 0.5, sk); }
				if (mine) { var k = e.cells.length / g.free * 100; S.st.loop = Math.max(S.st.loop, k); if (k >= 0.4) texts.push({ s: "+" + pc(k), x: p.x, y: p.y - 3, t: 0, big: k > 5 }); goal("loop", k, 1); goal("cap", k); sfx("cap", Math.min(1, k / 8)); buzz(15); if (run.hint < 2 && e.cells.length > 12) { if (newbie()) tip("Yes! Everything inside your loop is now your land. Do it again, bigger.", 5); run.hint = 2; } }
			}
			else if (e.k === "kill") {
				dirtyMini = true; if (mine) lastMini = snap(); if (seen(e.x, e.y) && !S.calm) for (var j = 0; j < 26; j++) spark("burst", e.x, e.y, sk); if (run.paths[p.land] && !g.M.teams) ghosts.push({ P: run.paths[p.land], sk: run.land[p.land], t: 0 });
				if (mine) { sfx("dead"); buzz([30, 40, 60]); run.shake = S.calm ? 0 : 1; var by = e.by && g.p[e.by - 1]; run.why = e.why === "self" ? "You ran into your own trail." + (run.g.humans === 1 ? " Go around it, or make it safe in the menu." : "") : e.why === "land" ? who(by) + " took your last piece of land." : who(by) + " snipped your trail."; say(run.why); if (p.back) tip(run.why + " Back in a moment.", 2.4); }
				else if (e.by && me(e.by)) { S.st.cuts++; goal("cuts", 1); sfx("cut"); buzz(25); texts.push({ s: "✂ " + p.name + (e.won / g.free >= 0.004 ? " +" + pc(e.won / g.free * 100) : ""), x: e.x, y: e.y - 2, t: 0, big: true }); if (e.won) goal("cap", e.won / g.free * 100); tip("You snipped " + p.name + "! " + (e.won ? "Their land is yours. " : "") + "+4 coins", 2.2); }
				else if (seen(e.x, e.y)) sfx("pop");
			}
			else if (e.k === "item") { if (mine) { if (e.i === "coin") { goal("found", 1); sfx("coin"); } else { sfx("power"); tip({ speed: "Speed! Five seconds.", shield: "Shield: nobody can cut your trail for seven seconds.", magnet: "Magnet: coins come to you." }[e.i], 2.4); } } if (seen(e.x, e.y) && !S.calm) for (var m = 0; m < 5; m++) spark("sparkle", e.x, e.y, { c: "#ffd34d", d: "#ffffff" }); }
			else if (e.k === "spawn") { dirtyMini = true; if (mine) cams[p.id - 1].jump = 1; }
			else if (e.k === "warn") { if (mine) { tip("Careful! You crossed your own trail: that snips you too. This time " + (p.sh > g.t ? "your shield saved you." : "you were still protected (the first 3 seconds)."), 5); sfx("no"); buzz(20); } }
			else if (e.k === "over") overAt = tm + (e.how === "win" ? 1.1 : 0.9);
		});
	}
	/* the first games: a dashed arrow leads home, because "how do I get land?" was the first question of a new player */
	function newbie() { return !run.demo && run.g.humans === 1 && (S.tips < 3 || S.st.loop < 1); }
	function homeOf(g, p) { var x = 0, y = 0, n = 0, W = g.W, i; if (run.hv === g.ver[p.land]) return run.home; for (i = 0; i < g.own.length; i++) if (g.own[i] === p.land) { x += i % W + 0.5; y += ((i / W) | 0) + 0.5; n++; } run.hv = g.ver[p.land]; return (run.home = n ? [x / n, y / n] : null); }
	function guide(p) {
		var g = run.g; if (!newbie() || p.id !== 1 || !p.alive || !p.out || run.hint > 1 || p.tr.length < 24) return; var h = homeOf(g, p); if (!h) return; var a = Math.atan2(h[1] - p.y, h[0] - p.x), d = Math.hypot(h[0] - p.x, h[1] - p.y); if (d < 5) return;
		if (run.hint === 0) { run.hint = 1; tip("...now draw a loop back to your " + run.land[p.land].n.toLowerCase() + " land. All of the loop becomes yours. Do not touch your own trail!", 8); }
		var k = S.calm ? 0 : tm * 6, e = Math.min(d - 3, 16); cx.save(); cx.translate(p.x, p.y - 0.4); cx.rotate(a); cx.lineCap = cx.lineJoin = "round"; [["rgba(8,24,44,0.75)", 1.25], ["#ffe066", 0.7]].forEach(function (q) { cx.strokeStyle = q[0]; cx.lineWidth = q[1]; cx.setLineDash([1.1, 1.5]); cx.lineDashOffset = -k; cx.beginPath(); cx.moveTo(3, 0); cx.lineTo(e, 0); cx.stroke(); cx.setLineDash([]); cx.beginPath(); cx.moveTo(e - 1.2, -1.5); cx.lineTo(e + 0.6, 0); cx.lineTo(e - 1.2, 1.5); cx.stroke(); }); cx.restore();
	}
	function who(p) { return !p ? "Somebody" : me(p.id) ? (p.id === 1 ? "Player 1" : "Player 2") : p.name; }
	function spark(kind, x, y, sk) { if (parts.length > 420) return; var a = Math.random() * TAU, v = kind === "burst" ? 6 + Math.random() * 12 : kind === "fireworks" ? 5 + Math.random() * 9 : 1 + Math.random() * 4; parts.push({ k: kind, x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (kind === "bubbles" ? 3 : 0), t: 0, l: 0.5 + Math.random() * 0.7, r: 0.3 + Math.random() * 0.45, a: a, c: kind === "confetti" || kind === "fireworks" ? ["#ff5a5f", "#ffd34d", "#4dd2ff", "#7ce38b", "#c792ff"][Math.floor(Math.random() * 5)] : kind === "leaves" ? ["#5fae45", "#9ccc50", "#e0a030"][Math.floor(Math.random() * 3)] : kind === "snow" ? "#ffffff" : Math.random() < 0.4 ? "#ffffff" : sk.c }); }
	/* today's goals: how = 1 keeps the best value, otherwise it adds up */
	function goal(k, v, best) {
		if (!run || run.demo) return; var d = day(), before = d.n[k] || 0; d.n[k] = best ? Math.max(before, v) : before + v;
		SH.goals(d.d).forEach(function (q) { if (q.k === k && !d.done[q.i] && d.n[k] >= q.n) { d.done[q.i] = 1; S.coins += q.p; S.st.coins += q.p; run.goals = (run.goals || 0) + q.p; toast("Goal reached: " + q.t + ". +" + q.p + " coins"); sfx("power"); save(); } });
	}

	/* ---------- words on the stage ---------- */
	var tipT = 0; function tip(s, secs) { var t = $("ls-tip"); t.textContent = s; t.hidden = !s; tipT = s ? secs : 0; }
	function say(s) { $("ls-status").textContent = s; }
	var hudT = 0, H = {};
	function set(id, v) { if (H[id] !== v) { H[id] = v; $(id).textContent = v; } }
	function hud(now) {
		if (!run || run.demo) return; if (!now && tm - hudT < 0.2 && tm >= hudT) return; hudT = tm; var g = run.g, r = L.ranking(g), p = g.p[0], mineR = r.filter(function (x) { return x.land === p.land; })[0];
		set("ls-pct", pc(mineR.pct)); set("ls-time", g.secs ? clock(g.secs - g.t / L.HZ) : ""); set("ls-coins", num(S.coins + g.p.slice(0, g.humans).reduce(function (s, x) { return s + x.coins; }, 0)));
		var goalP = g.goal || Math.max(20, r[0].pct); $("ls-fill").style.width = Math.min(100, mineR.pct / goalP * 100) + "%"; $("ls-bar").title = g.goal ? "Own " + g.goal + "% to win" : "";
		var top = r.filter(function (x) { return x.n > 0; }).slice(0, stage.classList.contains("is-low") ? 3 : 5), h = ""; if (top.indexOf(mineR) < 0) top.push(mineR);
		top.forEach(function (x) { h += '<div class="' + (x.human ? "me" : "") + '"><i style="background:' + run.land[x.land].c + '"></i><span>' + (r.indexOf(x) + 1) + ". " + esc(landName(x)) + "</span><b>" + pc(x.pct) + "</b></div>"; });
		if (H.rank !== h) { H.rank = h; $("ls-rank").innerHTML = h; }
		var w = ""; [["shield", g.M.relax ? 0 : Math.max(p.sh, p.born + L.BORN), 2], ["speed", p.sp, 1], ["magnet", p.mg, 3]].forEach(function (x) { if (p.alive && x[1] > g.t) w += "<span>" + prop(x[2]) + Math.ceil((x[1] - g.t) / L.HZ) + "</span>"; }); if (H.pw !== w) { H.pw = w; $("ls-pw").innerHTML = w; paintProps($("ls-pw")); }
	}
	function prop(k) { return '<canvas data-prop="' + k + '" width="40" height="40" style="width:20px;height:20px"></canvas>'; }
	function paintProps(el) { el.querySelectorAll("canvas[data-prop]").forEach(function (c) { art.pic(c.getContext("2d"), "props", +c.getAttribute("data-prop"), 20, 20, 40); }); }
	function clock(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
	function landName(x) { var g = run.g; if (g.M.teams) return x.human ? "Your team" : "Team " + run.land[x.land].n; return x.human ? (g.humans === 2 ? "Player " + x.land : "You") : x.name; }

	/* ---------- the small map ---------- */
	var mc = null, miniT = 0;
	function drawMini() {
		var g = run.g, W = g.W; if (!mc || mc.width !== W) mc = AR.canvas(W); var k = mc.getContext("2d"), im = k.createImageData(W, W), d = im.data, i, col = {}, gr = hex(run.th.g1);
		Object.keys(run.land).forEach(function (l) { col[l] = hex(run.land[l].c); }); for (i = 0; i < W * W; i++) if (!g.solid[i]) { var c = g.own[i] ? col[g.own[i]] : gr, q = i * 4; d[q] = c[0]; d[q + 1] = c[1]; d[q + 2] = c[2]; d[q + 3] = g.own[i] ? 255 : 150; } k.putImageData(im, 0, 0); dirtyMini = false; miniT = tm;
	}
	function hex(c) { return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)]; }
	function showMini() {
		var s = mini.clientWidth, d = G.dpr; if (!s || !mc) return; if (mini.width !== Math.round(s * d)) mini.width = mini.height = Math.round(s * d); var k = mini.getContext("2d"), g = run.g, z = mini.width / g.W; k.clearRect(0, 0, mini.width, mini.height); k.imageSmoothingEnabled = true; k.drawImage(mc, 0, 0, mini.width, mini.height);
		g.p.forEach(function (p) { if (!p.alive) return; var h = me(p.id); if (p.out && p.tr.length > 3) { k.strokeStyle = run.land[p.land].c; k.lineWidth = Math.max(1.5, z * 1.8); k.beginPath(); for (var i = 0; i < p.tr.length; i += 6) k.lineTo(p.tr[i] * z, p.tr[i + 1] * z); k.lineTo(p.x * z, p.y * z); k.stroke(); } k.fillStyle = "#fff"; k.beginPath(); k.arc(p.x * z, p.y * z, (h ? 4.6 : 2.6) * d, 0, TAU); k.fill(); k.fillStyle = run.land[p.land].c; k.beginPath(); k.arc(p.x * z, p.y * z, (h ? 3 : 1.6) * d, 0, TAU); k.fill(); });
	}
	function snap() { var c = AR.canvas(300), k = c.getContext("2d"); if (mc) k.drawImage(mc, 0, 0, 300, 300); return c; }

	/* ---------- drawing ---------- */
	var G = { w: 0, h: 0, dpr: 1 };
	function layout() { var w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; G.w = w; G.h = h; G.dpr = Math.min(window.devicePixelRatio || 1, COARSE ? 2 : 2); cv.width = Math.round(w * G.dpr); cv.height = Math.round(h * G.dpr); stage.classList.toggle("is-low", h < 460); draw(); }
	function lands() {   // the outlines, redone only for lands that changed
		var g = run.g, l, n = 0; for (l = 1; l < g.cnt.length; l++) { if (!run.land[l] || run.ver[l] === g.ver[l]) continue; run.ver[l] = g.ver[l]; if (!g.cnt[l]) { run.paths[l] = null; continue; } var own = g.own, k = l; run.paths[l] = toPath(L.outline(function (c) { return own[c] === k; }, g.W, L.box(g, l))); n++; } return n;
	}
	function views() { var two = run.g.humans === 2 && !run.demo; if (!two) return [[0, 0, G.w, G.h]]; return G.w > G.h ? [[0, 0, G.w / 2 - 1, G.h], [G.w / 2 + 1, 0, G.w / 2 - 1, G.h]] : [[0, 0, G.w, G.h / 2 - 1], [0, G.h / 2 + 1, G.w, G.h / 2 - 1]]; }
	function draw() { if (!run || !G.w) return; lands(); var d = G.dpr; views().forEach(function (v, i) { cx.save(); cx.setTransform(d, 0, 0, d, 0, 0); cx.beginPath(); cx.rect(v[0], v[1], v[2], v[3]); cx.clip(); cx.translate(v[0], v[1]); scene(cams[i], v[2], v[3], i); cx.restore(); }); showMini(); }
	function scene(cam, w, h, who) {
		var g = run.g, th = run.th, p = g.p[who], i, big = Math.min(1, Math.sqrt(g.cnt[p.land] / g.free) * 1.3), want = Math.max(Math.min(w, h) / (43 + big * 16), Math.max(w, h) / (86 + big * 26)); if (run.demo) want = Math.max(w, h) / 90;
		if (!cam.z) cam.z = want; cam.z += (want - cam.z) * 0.03; var z = cam.z, vx = w / z / 2, vy = h / z / 2, sx = run.shake && !run.demo ? (Math.random() - 0.5) * run.shake : 0, X = cam.x + sx, Y = cam.y + sx;
		cx.fillStyle = th.sea; cx.fillRect(0, 0, w, h); cx.save(); cx.translate(w / 2, h / 2); cx.scale(z, z); cx.translate(-X, -Y);
		/* waves or stars */
		var st = 7, a, b; cx.strokeStyle = cx.fillStyle = th.sea2; cx.lineWidth = 0.35; cx.lineCap = "round"; for (a = Math.floor((Y - vy) / st); a <= (Y + vy) / st; a++) for (b = Math.floor((X - vx) / st); b <= (X + vx) / st; b++) { var hx = b * st + ((a * 37 + b * 17) % 5 + 5) % 5, hy = a * st + ((b * 29 + a * 13) % 5 + 5) % 5; if (th.stars || th.dark) { cx.fillStyle = "rgba(255,255,255,0.4)"; cx.beginPath(); cx.arc(hx, hy, 0.12 + ((a * b) & 3) * 0.05, 0, TAU); cx.fill(); } else { var o = Math.sin(tm * 0.8 + a + b) * 0.5; cx.beginPath(); cx.moveTo(hx - 1.2 + o, hy); cx.quadraticCurveTo(hx - 0.6 + o, hy - 0.6, hx + o, hy); cx.quadraticCurveTo(hx + 0.6 + o, hy + 0.6, hx + 1.2 + o, hy); cx.stroke(); } }
		cx.save(); cx.translate(0, 2.1); cx.fillStyle = "rgba(0,0,0,0.22)"; cx.fill(run.ground, "evenodd"); cx.restore();
		cx.save(); cx.translate(0, 1.3); cx.fillStyle = th.side; cx.fill(run.ground, "evenodd"); cx.restore();
		if (!run.gp) { run.gp = cx.createPattern(run.tile, "repeat"); run.gp.setTransform(new DOMMatrix([16 / 256, 0, 0, 16 / 256, 0, 0])); } cx.fillStyle = run.gp; cx.fill(run.ground, "evenodd");
		/* lands: a shadow, a side, a top */
		var ids = Object.keys(run.paths).filter(function (l) { return run.paths[l]; }), UP = 0.75;
		ghosts.forEach(function (o) { cx.globalAlpha = Math.max(0, 1 - o.t / 0.5); cx.fillStyle = o.sk.c; cx.fill(o.P, "evenodd"); cx.globalAlpha = 1; });
		cx.save(); cx.translate(0.25, 0.75); cx.fillStyle = "rgba(0,0,0,0.16)"; ids.forEach(function (l) { cx.fill(run.paths[l], "evenodd"); }); cx.restore();
		ids.forEach(function (l) { cx.fillStyle = AR.mix(run.land[l].c, "#000000", 0.34); cx.fill(run.paths[l], "evenodd"); });
		/* trails lie on the ground, under the raised land */
		g.items.forEach(function (it) { if (Math.abs(it.x - X) < vx + 2 && Math.abs(it.y - Y) < vy + 2 && !g.own[(it.y | 0) * g.W + (it.x | 0)]) item(it); });
		g.p.forEach(function (q) { if (!q.alive || !q.out || q.tr.length < 2) return; var pts = q.tr.concat([q.x, q.y]), sk = run.land[q.land], kind = me(q.id) ? S.trail : "plain"; if (q.id === 2 && me(2)) kind = "plain"; if (L.safe(g, q) && !g.M.relax) { cx.strokeStyle = "rgba(255,255,255,0.75)"; cx.lineWidth = 2.6; cx.lineCap = cx.lineJoin = "round"; cx.beginPath(); for (var k = 0; k < pts.length; k += 2) cx.lineTo(pts[k], pts[k + 1]); cx.stroke(); } art.trail(cx, kind, sk, pts, 1.75, S.calm ? 0 : tm); });
		cx.save(); cx.translate(0, -UP); ids.forEach(function (l) { cx.fillStyle = pattern(run.land[l]); cx.fill(run.paths[l], "evenodd"); cx.strokeStyle = "rgba(255,255,255,0.35)"; cx.lineWidth = 0.22; cx.stroke(run.paths[l]); });
		flashes.forEach(function (f) { var k = f.t / 0.6; cx.save(); cx.clip(f.P, "evenodd"); cx.globalAlpha = (1 - k) * 0.75; cx.fillStyle = "#fff"; if (S.calm) cx.fillRect(f.x - 99, f.y - 99, 198, 198); else { var R = f.big * 1.1 * k + 1; cx.beginPath(); cx.arc(f.x, f.y, R, 0, TAU); cx.arc(f.x, f.y, Math.max(0, R - f.big * 0.55), 0, TAU, true); cx.fill(); } cx.restore(); });
		cx.restore();
		g.items.forEach(function (it) { if (Math.abs(it.x - X) < vx + 2 && Math.abs(it.y - Y) < vy + 2 && g.own[(it.y | 0) * g.W + (it.x | 0)]) item(it); });
		run.trees.forEach(function (o) { if (Math.abs(o.x - X) > vx + o.s || Math.abs(o.y - Y) > vy + o.s) return; if (o.isle) { cx.fillStyle = "rgba(0,0,0,0.18)"; cx.beginPath(); cx.ellipse(o.x, o.y + o.s * 0.4, o.s * 0.55, o.s * 0.22, 0, 0, TAU); cx.fill(); cx.fillStyle = th.g2; cx.beginPath(); cx.ellipse(o.x, o.y + o.s * 0.34, o.s * 0.5, o.s * 0.19, 0, 0, TAU); cx.fill(); } if (!art.pic(cx, "props", o.k, o.x, o.y - (o.isle ? o.s * 0.08 : o.s * 0.1), o.s)) { cx.fillStyle = th.side; cx.beginPath(); cx.arc(o.x, o.y, o.s * 0.36, 0, TAU); cx.fill(); } });
		/* players */
		var lead = L.ranking(g)[0]; g.p.slice().sort(function (m, n) { return m.y - n.y; }).forEach(function (q) { if (q.alive && Math.abs(q.x - X) < vx + 4 && Math.abs(q.y - Y) < vy + 4) player(q, z, lead); });
		guide(p); sparks(); cx.restore();
		texts.forEach(function (t) { var fs = t.big ? 30 : 22; cx.font = "800 " + fs + "px system-ui, sans-serif"; cx.textAlign = "center"; cx.globalAlpha = Math.min(1, (1.3 - t.t) * 2.5); cx.lineJoin = "round"; cx.strokeStyle = "rgba(8,24,44,0.85)"; cx.lineWidth = 6; var tx = w / 2 + (t.x - X) * z, ty = h / 2 + (t.y - Y) * z - t.t * 40; cx.strokeText(t.s, tx, ty); cx.fillStyle = "#fff"; cx.fillText(t.s, tx, ty); cx.globalAlpha = 1; });
		if (joy[who] && joy[who].on && !run.demo && !paused) { var J = joy[who], v = views()[who]; cx.globalAlpha = 0.32; cx.fillStyle = "#fff"; cx.beginPath(); cx.arc(J.x - v[0], J.y - v[1], 44, 0, TAU); cx.fill(); cx.globalAlpha = 0.65; cx.beginPath(); cx.arc(J.x - v[0] + Math.cos(J.a) * 26, J.y - v[1] + Math.sin(J.a) * 26, 19, 0, TAU); cx.fill(); cx.globalAlpha = 1; }
	}
	function item(it) { var k = { coin: 0, speed: 1, shield: 2, magnet: 3 }[it.k], b = S.calm ? 0 : Math.sin(tm * 3 + it.id) * 0.18, s = it.k === "coin" ? 2.5 : 3.6; cx.fillStyle = "rgba(0,0,0,0.2)"; cx.beginPath(); cx.ellipse(it.x, it.y + s * 0.42, s * 0.34, s * 0.12, 0, 0, TAU); cx.fill(); if (!art.pic(cx, "props", k, it.x, it.y - 0.3 + b, s)) { cx.fillStyle = ["#ffd34d", "#ffe45c", "#4d9bff", "#ff5a5f"][k]; cx.beginPath(); cx.arc(it.x, it.y + b, s * 0.36, 0, TAU); cx.fill(); } }
	function player(q, z, lead) {
		var g = run.g, sk = run.sk[q.id], R = 1.75, up = q.out ? 0.2 : 0.95, y = q.y - up, hum = me(q.id), f = hum && q.id === 1 && S.av && face ? face : null, s = R * 2.55, born = Math.min(1, (g.t - q.born) / 18); s *= 0.4 + 0.6 * born;
		cx.fillStyle = "rgba(0,0,0,0.25)"; cx.beginPath(); cx.ellipse(q.x + 0.2, q.y + R * 0.75, R * 0.95, R * 0.42, 0, 0, TAU); cx.fill();
		if (L.safe(g, q) && !g.M.relax) { cx.strokeStyle = "rgba(255,255,255,0.9)"; cx.lineWidth = 0.28; cx.setLineDash([1, 0.7]); cx.lineDashOffset = -tm * 3; cx.beginPath(); cx.arc(q.x, y, R * 1.6, 0, TAU); cx.stroke(); cx.setLineDash([]); }
		if (q.sp > g.t) { cx.strokeStyle = "rgba(255,240,140,0.8)"; cx.lineWidth = 0.35; for (var i = -1; i < 2; i++) { var a = q.a + Math.PI + i * 0.45; cx.beginPath(); cx.moveTo(q.x + Math.cos(a) * R * 1.3, y + Math.sin(a) * R * 1.3); cx.lineTo(q.x + Math.cos(a) * R * 2.2, y + Math.sin(a) * R * 2.2); cx.stroke(); } }
		var wob = S.calm ? 0 : Math.sin(tm * 11 + q.id) * 0.05; cx.save(); cx.translate(q.x, y); cx.rotate(wob + Math.cos(q.a) * 0.1); cx.drawImage(art.head(sk, s * z * G.dpr, f), -s / 2, -s / 2, s, s); if (sk.m !== "pic" && !f) art.eyes(cx, 0, -s * 0.08, R * 0.92, q.a, (tm * 1.1 + q.id * 0.7) % 3.4 < 0.1); cx.restore();
		if (lead.land === q.land && lead.n > 0 && !g.M.teams) crown(q.x, y - R * 1.32);
		cx.font = "700 " + Math.max(1.05, 12.5 / z) + "px system-ui, sans-serif"; cx.textAlign = "center"; cx.lineWidth = 0.4; cx.lineJoin = "round"; cx.strokeStyle = "rgba(10,25,45,0.7)"; var nm = hum ? (g.humans === 2 ? "P" + q.id : "") : run.demo ? "" : q.name; if (nm) { cx.strokeText(nm, q.x, y + R * 1.3 + Math.max(1.05, 12.5 / z)); cx.fillStyle = "#fff"; cx.fillText(nm, q.x, y + R * 1.3 + Math.max(1.05, 12.5 / z)); }
	}
	function crown(x, y) { cx.fillStyle = "#ffd034"; cx.strokeStyle = "#a86e00"; cx.lineWidth = 0.13; cx.lineJoin = "round"; cx.beginPath(); [[-0.95, 0.3], [-1.1, -0.65], [-0.45, -0.2], [0, -0.95], [0.45, -0.2], [1.1, -0.65], [0.95, 0.3]].forEach(function (p) { cx.lineTo(x + p[0], y + p[1]); }); cx.closePath(); cx.fill(); cx.stroke(); }
	function sparks() {
		parts.forEach(function (o) {
			var k = o.t / o.l, r = o.r * (1 - k * 0.6); cx.globalAlpha = Math.max(0, 1 - k * k); cx.fillStyle = o.c;
			if (o.k === "ripple" || o.k === "bubbles") { cx.strokeStyle = o.c; cx.lineWidth = 0.16; cx.beginPath(); cx.arc(o.x, o.y, o.r * (0.4 + k * 1.6), 0, TAU); cx.stroke(); }
			else { if (o.k === "sparkle") AR.star(cx, o.x, o.y, r * 1.5, 4); else if (o.k === "stars") AR.star(cx, o.x, o.y, r * 1.7); else if (o.k === "hearts") AR.heart(cx, o.x, o.y, r * 1.3); else if (o.k === "leaves") AR.leaf(cx, o.x, o.y, r * 1.8, o.a + k * 3); else if (o.k === "snow") AR.star(cx, o.x, o.y, r * 1.4, 6); else if (o.k === "confetti") { cx.save(); cx.translate(o.x, o.y); cx.rotate(o.a + k * 8); cx.beginPath(); cx.rect(-r, -r * 0.45, r * 2, r * 0.9); cx.restore(); } else { cx.beginPath(); cx.arc(o.x, o.y, o.k === "splash" ? r * 1.7 : r, 0, TAU); } cx.fill(); }
		}); cx.globalAlpha = 1;
	}

	/* ---------- the clock ---------- */
	var acc = 0, lastT = 0;
	function tick(dt) {
		tm += dt; if (!run) return; var g = run.g; var live = run.demo ? menuOn && !S.calm : !paused;
		if (live) {
			if (!run.demo) steer(); acc = Math.min(0.12, acc + dt * (slow > 0 ? 0.35 : 1)); if (slow > 0) slow -= dt;
			while (acc >= 1 / L.HZ) { acc -= 1 / L.HZ; var ev = L.step(g, run.input); if (ev.length) events(ev); if (g.over) break; }
			parts.forEach(function (o) { o.t += dt; o.x += o.vx * dt; o.y += o.vy * dt; o.vx *= 0.94; o.vy *= 0.94; }); parts = parts.filter(function (o) { return o.t < o.l; });
			flashes.forEach(function (o) { o.t += dt; }); flashes = flashes.filter(function (o) { return o.t < 0.6; }); ghosts.forEach(function (o) { o.t += dt; }); ghosts = ghosts.filter(function (o) { return o.t < 0.5; }); texts.forEach(function (o) { o.t += dt; }); texts = texts.filter(function (o) { return o.t < 1.3; });
			run.shake = Math.max(0, run.shake - dt * 2.5); if (tipT > 0 && (tipT -= dt) <= 0) tip("", 0);
			cams.forEach(function (c, i) { var p = g.p[i], k = c.jump ? 1 : 1 - Math.pow(0.0004, dt); if (!p.alive && !c.jump) return; var ax = p.x + Math.cos(p.a) * 2.5, ay = p.y + Math.sin(p.a) * 2.5; if (c.jump && Math.hypot(c.x - ax, c.y - ay) > 1) { k = 1 - Math.pow(0.00002, dt); if (Math.hypot(c.x - ax, c.y - ay) < 3) c.jump = 0; } c.x += (ax - c.x) * k; c.y += (ay - c.y) * k; });
			if (dirtyMini || tm - miniT > 0.5) drawMini(); hud();
			if (g.over && !run.demo && overAt && tm >= overAt) { overAt = 0; finish(); }
			if (run.demo && g.over) begin({ demo: true });
		}
		if (live || menuOn === "") draw();
	}
	function loop(t) { var dt = Math.min(0.05, (t - lastT) / 1000 || 0.016); lastT = t; if (stage.offsetParent !== null) tick(dt); requestAnimationFrame(loop); }

	/* ---------- steering: fingers, mouse, keys, gamepads ---------- */
	var joy = [null, null], mouse = null, keys = {}, KA = { ArrowUp: [1, 0, -1], ArrowDown: [1, 0, 1], ArrowLeft: [1, -1, 0], ArrowRight: [1, 1, 0], KeyW: [0, 0, -1], KeyS: [0, 0, 1], KeyA: [0, -1, 0], KeyD: [0, 1, 0] };
	function steer() {
		var two = run.g.humans === 2, v = [[0, 0], [0, 0]], i, k; for (k in keys) if (keys[k] && KA[k]) { i = two ? KA[k][0] : 0; v[i][0] += KA[k][1]; v[i][1] += KA[k][2]; }
		var ps = navigator.getGamepads ? navigator.getGamepads() : [], n = 0; for (i = 0; i < ps.length && n < 2; i++) { var p = ps[i]; if (!p || !p.connected) continue; var x = p.axes[0] || 0, y = p.axes[1] || 0, b = p.buttons; if (Math.hypot(x, y) < 0.3) { x = (b[15] && b[15].pressed ? 1 : 0) - (b[14] && b[14].pressed ? 1 : 0); y = (b[13] && b[13].pressed ? 1 : 0) - (b[12] && b[12].pressed ? 1 : 0); } if (x || y) v[two ? n : 0] = [x, y]; n++; }
		for (i = 0; i < 2; i++) { if (v[i][0] || v[i][1]) { run.input[i] = Math.atan2(v[i][1], v[i][0]); if (!i) mouse = null; } else if (joy[i] && joy[i].on) run.input[i] = joy[i].a; }
		if (mouse && !two && !joy[0]) { var c = cams[0], q = run.g.p[0], dx = mouse[0] - (G.w / 2 + (q.x - c.x) * c.z), dy = mouse[1] - (G.h / 2 + (q.y - c.y) * c.z); if (Math.hypot(dx, dy) > 14) run.input[0] = Math.atan2(dy, dx); }
	}
	function pos(e) { var r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
	function side(p) { if (!run || run.g.humans < 2) return 0; return G.w > G.h ? (p[0] > G.w / 2 ? 1 : 0) : p[1] > G.h / 2 ? 1 : 0; }
	stage.addEventListener("pointerdown", function (e) { if (menuOn || paused || e.target.closest("button")) return; stage.focus({ preventScroll: true }); wake(); if (e.pointerType === "mouse" && run.g.humans < 2) { mouse = pos(e); return; } var p = pos(e), i = side(p); joy[i] = { id: e.pointerId, x: p[0], y: p[1], a: run.g.p[i].a, on: false }; mouse = null; try { stage.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); });
	stage.addEventListener("pointermove", function (e) {
		if (menuOn || paused) return; var p = pos(e), i; if (e.pointerType === "mouse" && run.g.humans < 2) { mouse = p; return; }
		for (i = 0; i < 2; i++) { var j = joy[i]; if (!j || j.id !== e.pointerId) continue; var dx = p[0] - j.x, dy = p[1] - j.y, d = Math.hypot(dx, dy); if (d > 9) { j.a = Math.atan2(dy, dx); j.on = true; } if (d > 46) { j.x = p[0] - dx / d * 46; j.y = p[1] - dy / d * 46; } }
	});
	function lift(e) { for (var i = 0; i < 2; i++) if (joy[i] && joy[i].id === e.pointerId) joy[i] = null; } stage.addEventListener("pointerup", lift); stage.addEventListener("pointercancel", lift);
	stage.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") mouse = null; }); stage.addEventListener("contextmenu", function (e) { if (!menuOn) e.preventDefault(); });
	function active() { var a = document.activeElement; if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return false; return !paused || view.classList.contains("mes-pfill") || view.contains(a); }
	document.addEventListener("keydown", function (e) {
		if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector(".mes-ss-open, .ss-win") || !active()) return; var c = e.code;
		if (KA[c] && !paused) { keys[c] = 1; e.preventDefault(); return; }
		if (c === "Escape" || c === "KeyP") { if (menuOn === "" || !menuOn) { pause(); e.preventDefault(); e.stopPropagation(); } else if (run && !run.demo && !run.paid && (menuOn === "pause" || c === "Escape")) { resume(); e.preventDefault(); e.stopPropagation(); } else if (menuOn !== "home" && c === "Escape") { home(); e.preventDefault(); e.stopPropagation(); } return; }
		if ((c === "Space" || c === "Enter") && menuOn && !(document.activeElement && document.activeElement.closest(".ls-ov button, a, .ls-vbar"))) { if (menuOn === "pause") resume(); else if (menuOn === "home" || menuOn === "over") play(); e.preventDefault(); return; }
		if (c === "KeyM") sound(); else if (c === "KeyF") { var b = view.querySelector(".mes-pbtn"); if (b) b.click(); }
	}, true);
	document.addEventListener("keyup", function (e) { if (KA[e.code]) keys[e.code] = 0; }, true);
	var padA = false, padS = false; setInterval(function () { var ps = navigator.getGamepads ? navigator.getGamepads() : [], a = false, s = false, i; for (i = 0; i < ps.length; i++) if (ps[i] && ps[i].connected) { a = a || !!(ps[i].buttons[0] && ps[i].buttons[0].pressed); s = s || !!(ps[i].buttons[9] && ps[i].buttons[9].pressed); } if (a && !padA && menuOn && stage.offsetParent !== null) { if (menuOn === "pause") resume(); else if (menuOn === "home" || menuOn === "over") play(); } if (s && !padS) { if (!menuOn) pause(); else if (menuOn === "pause") resume(); } padA = a; padS = s; }, 60);

	/* ---------- menus ---------- */
	var COIN = '<img class="co" src="' + IMG + 'coin.webp" alt="coins">';
	function btn(o, t, cls, more) { return '<button type="button" class="ls-b ' + (cls || "") + '" data-o="' + o + '"' + (more || "") + ">" + t + "</button>"; }
	function open(id, html, x) {
		menuOn = id; paused = true; stage.classList.toggle("is-menu", id !== "pause"); document.documentElement.classList.toggle("ls-gaming", id === "pause"); var old = ovEl.scrollTop, same = ovEl.getAttribute("data-m") === id; ovEl.setAttribute("data-m", id);
		ovEl.innerHTML = '<div class="ls-panel" role="dialog" aria-label="Landsnip menu">' + (x ? '<button type="button" class="ls-x" data-o="' + x + '" aria-label="Close">✕</button>' : "") + html + "</div>"; ovEl.hidden = false; ovEl.scrollTop = same ? old : 0; refreshPics(); tip("", 0); keys = {}; joy = [null, null];
	}
	function close() { ovEl.hidden = true; ovEl.innerHTML = ""; ovEl.removeAttribute("data-m"); menuOn = ""; paused = false; stage.classList.remove("is-menu"); document.documentElement.classList.add("ls-gaming"); try { stage.focus({ preventScroll: true }); } catch (e) {} }
	function opt(k, v, on, h) { return '<button type="button" class="ls-opt" data-s="' + k + '" data-v="' + v + '" aria-pressed="' + !!on + '">' + h + "</button>"; }
	function home() {
		if (!run || !run.demo) begin({ demo: true });
		var h = '<div class="ls-top"><canvas data-head="me" width="128" height="128"></canvas><div><h3>MES Landsnip</h3><span class="ls-purse">' + COIN + " " + plural(S.coins, "coin") + '</span></div></div>' + btn("play", "▶ Play", "ls-b--go ls-b--big");
		h += '<div class="ls-bs">' + btn("shop", "🎨 Skins") + btn("goals", "⭐ Goals" + goalsLeft()) + btn("stats", "📊 Statistics") + btn("how", "How to play") + "</div>";
		h += '<h4>Mode</h4><div class="ls-opts">'; Object.keys(L.MODES).forEach(function (k) { h += opt("mode", k, S.mode === k, esc(L.MODES[k].name)); }); h += '</div><p class="s">' + esc(L.MODES[S.mode].text) + "</p>";
		h += '<h4>Level</h4><div class="ls-opts lv">'; L.LEVELS.forEach(function (v, i) { h += opt("lv", i, S.lv === i, v.name); }); h += '</div><h4>Speed</h4><div class="ls-opts lv">' + speeds(S.speed) + '</div><h4>Map</h4><div class="ls-opts maps">' + opt("map", "random", S.map === "random", '<canvas data-map="random" width="100" height="100"></canvas>Surprise'); Object.keys(L.MAPS).forEach(function (k) { h += opt("map", k, S.map === k, '<canvas data-map="' + k + '" width="100" height="100"></canvas>' + esc(L.MAPS[k].name)); }); h += "</div>";
		h += '<div class="ls-bs">' + sw("two", "👥 Two players", S.two) + sw("self", "My own trail is safe", S.self) + sw("snd", "🔊 Sound", S.snd) + sw("calm", "Less movement", S.calm) + (APP ? btn("about", "About") : "") + "</div>"; open("home", h);
	}
	function sw(k, t, on) { return btn("sw", t + ": " + (on ? "on" : "off"), "", ' data-k="' + k + '" aria-pressed="' + !!on + '"'); }
	function goalsLeft() { var d = day(), n = SH.goals(d.d).filter(function (q) { return !d.done[q.i]; }).length; return n ? " (" + n + ")" : " ✓"; }
	function pause() { if (!run || run.demo || run.g.over) return; open("pause", '<h3>Paused</h3><p class="s">' + esc(run.g.M.name) + ", " + esc(L.MAPS[run.g.map].name) + ", " + L.LEVELS[run.g.lv].name + '</p><div class="ls-bs">' + btn("resume", "▶ Go on", "ls-b--go") + btn("again", "↺ Start again") + btn("end", run.g.M.relax ? "Finish and count coins" : "End this game") + "</div><h4>Speed</h4><div class=\"ls-opts lv\">" + speeds(run.g.pace) + "</div><div class=\"ls-bs\">" + sw("snd", "🔊 Sound", S.snd) + sw("calm", "Less movement", S.calm) + "</div>", "resume"); }
	function speeds(on) { return L.SPEEDS.map(function (v, i) { return opt("speed", i, on === i, v.name); }).join(""); }
	function resume() { close(); say("Go on!"); }
	function play() { wake(); begin(); close(); draw(); }
	/* a finished game: coins, goals, best results */
	function finish() {
		var g = run.g, p = g.p[0], pay = L.pay(g, p), r = L.ranking(g), sum = pay.sum, i; if (run.paid) return; run.paid = true; if (!lastMini || g.over !== "out") { drawMini(); lastMini = snap(); }
		for (i = 1; i < g.humans; i++) { var q = L.pay(g, g.p[i]); sum += q.found + q.cuts; pay.cuts += q.cuts; pay.found += q.found; } S.coins += sum; S.st.coins += sum; S.st.games++; S.games++; S.tips++; S.st.secs += g.t / L.HZ; if (g.over === "win") S.st.wins++;
		var pct = Math.max(p.top, p.last || 0) / g.free * 100, now = g.over === "out" ? (p.last || 0) / g.free * 100 : g.cnt[p.land] / g.free * 100, key = g.mode, rec = !S.best[key] || pct > S.best[key]; if (rec) S.best[key] = Math.round(pct * 10) / 10;
		var d = day(); d.maps[g.map] = 1; d.modes[g.mode] = 1; goal("games", 1); goal("own", pct, 1); goal("maps", Object.keys(d.maps).length, 1); goal("modes", Object.keys(d.modes).length, 1); if (pay.pl <= 3 && !g.M.relax) goal("podium", 1); save(); sfx(g.over === "win" ? "win" : "end");
		var two = g.humans === 2 && !g.M.teams, w2 = two && r.filter(function (x) { return x.human; })[0], t = two ? (L.ranking(g)[0].human || g.over === "win" ? "Player " + w2.land + " wins!" : "Game over") : g.over === "win" ? (g.M.teams ? "Your team wins!" : "You win!") : g.M.relax ? "Nicely coloured!" : g.over === "time" || g.over === "lost" ? (g.M.teams ? "Your team came " + ["", "first", "second", "third"][pay.pl] : "You came number " + pay.pl) : "Snipped!";
		var cheapest = SH.SKINS.filter(function (s) { return !owns("skin", s) && s.p <= S.coins; }).length;
		run.res = { t: t, pct: Math.max(now, pct), pay: pay, sum: sum };
		var h = '<div class="ls-res"><canvas data-shot width="300" height="300"></canvas><div><h3 style="margin-right:0">' + esc(t) + '</h3><div class="n">' + pc(pct) + '</div><p class="s">' + (rec && S.st.games > 1 ? "Your best in " + esc(g.M.name) + "!" : "most land you had; best in " + esc(g.M.name) + ": " + pc(S.best[key])) + (g.over === "out" && run.why ? "<br>" + esc(run.why) : "") + "</p></div></div>";
		h += '<div class="ls-pay"><span class="t">+' + sum + " coins</span>" + bit("land", pay.land) + bit("trails cut", pay.cuts) + bit("found", pay.found) + bit("time", pay.time) + bit("place " + pay.pl, pay.place) + (run.goals ? bit("goals", run.goals) : "") + '</div><p class="ls-purse">' + COIN + " " + plural(S.coins, "coin") + (cheapest ? ': enough for any of ' + cheapest + " skins" : "") + "</p>";
		h += '<div class="ls-bs">' + btn("play", "▶ Play again", "ls-b--go") + btn("shop", "🎨 Skins") + (window.MESScoreShare ? btn("share", MESScoreShare.label()) : "") + btn("home", "Menu") + "</div>"; open("over", h); say(t + " " + pc(pct) + ", " + plural(sum, "coin") + " earned.");
	}
	function bit(n, v) { return v ? "<span>" + n + " +" + v + "</span>" : ""; }
	function share() {
		var g = run.g, R = run.res, shot = lastMini; MESScoreShare.open({ game: "landsnip", name: "MES Landsnip", accent: "#e8590c", icon: (APP ? "" : "/landsnip/") + "img/logo.png", tag: "landsnip", url: SITE + "?m=" + g.mode + "&map=" + g.map, title: pc(R.pct), sub: g.M.name + ", " + L.MAPS[g.map].name, stats: [["Level", L.LEVELS[g.lv].name], ["Trails cut", String(g.p[0].kills)], ["Time", clock(g.t / L.HZ)]],
			text: "✂️ I captured " + pc(R.pct) + " of the " + L.MAPS[g.map].name.toLowerCase() + " map in MES Landsnip (" + g.M.name + ", " + L.LEVELS[g.lv].name + ")!", board: { w: 300, h: 300, draw: function (c) { c.fillStyle = run.th.sea; c.fillRect(0, 0, 300, 300); c.drawImage(shot, 0, 0, 300, 300); } } });
	}
	/* the shop */
	var tab = "Colours", find = "", slot = "skin", back = "home";
	function price(kind, o, on) { return on ? '<b class="ok">✓ in use</b>' : owns(kind, o) ? '<b class="ok">yours</b>' : '<b class="' + (o.p > S.coins ? "no" : "") + '">' + COIN + o.p + "</b>"; }
	function shop() {
		var h = '<h3>Skins</h3><p class="ls-purse">' + COIN + " " + plural(S.coins, "coin") + "</p>", tabs = ["Colours", "Patterns", "Animals", "Food", "Space and magic", "Teams", "Trails", "Capture effects"], q = find.trim().toLowerCase();
		if (kit || S.avc) h += '<div class="ls-av"><canvas data-head="av" width="120" height="120"></canvas><div>' + (face ? sw("av", "Play as my avatar", S.av) : '<b>Play as your own avatar</b><p class="s">Make one first' + (APP ? " on mes.fm/avatar, then paste its code here." : ", or paste an avatar code.") + "</p>") + '<div class="row"><input class="ls-find" id="ls-avc" placeholder="Avatar code" aria-label="Avatar code" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(S.avc) + '">' + btn("avc", "Use") + '</div><p class="s"><a href="' + (APP ? "https://mes.fm" : "") + '/avatar" target="_blank" rel="noopener">' + (face ? "Change my avatar" : "Make my avatar") + "</a></p></div></div>";
		if (S.two) h += '<div class="ls-opts" style="margin-bottom:10px">' + opt("slot", "skin", slot === "skin", "Player 1") + opt("slot", "skin2", slot === "skin2", "Player 2") + "</div>"; else slot = "skin";
		h += '<input class="ls-find" id="ls-find" type="search" placeholder="Search ' + (SH.SKINS.length + SH.TRAILS.length + SH.FX.length) + ' things" aria-label="Search skins" value="' + esc(find) + '"><div class="ls-tabs" role="group" aria-label="Kinds">'; tabs.forEach(function (t) { h += '<button type="button" data-tab="' + t + '" aria-pressed="' + (t === tab && !q) + '">' + t + "</button>"; }); h += '</div><div class="ls-shop" id="ls-list">' + list(q) + "</div>"; open("shop", h, back === "over" ? "over" : "home");
	}
	function list(q) {
		var h = ""; SH.SKINS.forEach(function (s) { if (q ? (s.n + " " + s.g).toLowerCase().indexOf(q) < 0 : s.g !== tab) return; h += it("skin", s, S[slot] === s.id, '<canvas data-skin="' + s.id + '" width="128" height="128"></canvas>'); });
		SH.TRAILS.forEach(function (s) { if (q ? (s.n + " trail").toLowerCase().indexOf(q) < 0 : tab !== "Trails") return; h += it("trail", s, S.trail === s.id, '<canvas data-trail="' + s.id + '" width="128" height="128"></canvas>'); });
		SH.FX.forEach(function (s) { if (q ? (s.n + " capture effect").toLowerCase().indexOf(q) < 0 : tab !== "Capture effects") return; h += it("fx", s, S.fx === s.id, '<canvas data-fx="' + s.id + '" width="128" height="128"></canvas>'); });
		return h || '<p class="s">Nothing with that name.</p>';
	}
	function it(kind, s, on, c) { return '<button type="button" class="ls-it' + (on ? " on" : "") + '" data-buy="' + kind + '" data-id="' + s.id + '" aria-pressed="' + on + '">' + c + "<span>" + esc(s.n) + "</span>" + price(kind, s, on) + "</button>"; }
	function buy(kind, id) {
		var o = (kind === "skin" ? SH.SKINS : kind === "trail" ? SH.TRAILS : SH.FX).filter(function (x) { return x.id === id; })[0]; if (!o) return;
		if (!owns(kind, o)) { if (S.coins < o.p) { toast("You need " + plural(o.p - S.coins, "more coin") + " for " + o.n + ". Play a game!"); sfx("no"); return; } S.coins -= o.p; S.st.spent += o.p; S.own[kind + ":" + id] = 1; toast(o.n + " is yours."); sfx("power"); } else sfx("coin");
		S[kind === "skin" ? slot : kind] = id; if (kind === "skin" && slot === "skin" && S.av && !face) S.av = 0; save(); patt = {}; shopKeep();
	}
	function shopKeep() { var f = document.activeElement && document.activeElement.getAttribute("data-id"), t = ovEl.querySelector(".ls-tabs"), x = t ? t.scrollLeft : 0; shop(); t = ovEl.querySelector(".ls-tabs"); if (t) t.scrollLeft = x; if (f) { var b = ovEl.querySelector('[data-id="' + f + '"]'); if (b) b.focus({ preventScroll: true }); } }
	function goals() { var d = day(), h = '<h3>Goals for today</h3><p class="s">Three new ones every day.</p>'; SH.goals(d.d).forEach(function (q) { var v = d.n[q.k] || 0, ok = d.done[q.i]; h += '<div class="ls-goal"><span>' + esc(q.t) + "</span><b>" + (ok ? "✓ done" : "+" + q.p + " " + COIN) + '</b><div class="g"><i style="width:' + Math.min(100, v / q.n * 100) + '%"></i></div><small class="s">' + (Math.min(q.n, Math.floor(v * 10) / 10)) + " of " + q.n + "</small></div>"; }); open("goals", h + '<div class="ls-bs">' + btn("play", "▶ Play", "ls-b--go") + "</div>", "home"); }
	function stats() { var s = S.st, h = '<h3>Statistics</h3><p class="s">Kept on this device only.</p><div class="ls-st">'; [["Games", num(s.games)], ["Wins", num(s.wins)], ["Trails cut", num(s.cuts)], ["Biggest loop", pc(s.loop)], ["Coins earned", num(s.coins)], ["Coins spent", num(s.spent)], ["Time played", Math.floor(s.secs / 60) + " min"], ["Skins owned", num(SH.SKINS.filter(function (x) { return owns("skin", x); }).length) + " / " + SH.SKINS.length]].forEach(function (x) { h += "<div><small>" + x[0] + "</small><b>" + x[1] + "</b></div>"; }); h += '</div><h4>Most land</h4><div class="ls-st">'; Object.keys(L.MODES).forEach(function (k) { h += "<div><small>" + esc(L.MODES[k].name) + "</small><b>" + (S.best[k] ? pc(S.best[k]) : "–") + "</b></div>"; }); open("stats", h + '</div><div class="ls-bs">' + btn("clear", "Clear everything") + "</div>", "home"); }
	function how() { open("how", '<h3>How to play</h3><p><b>Leave your land</b> and you draw a trail. <b>Come back home</b> and everything inside the loop is yours.</p><p><b>Never let anybody cross your trail</b> while you are out, and do not cross it yourself. Cross a rival\'s trail and they are out, and you keep their land. The edge of the map never hurts you.</p><p>On your own land you are safe. Coins on the map count when you touch them, or when your loop goes around them.</p><p>' + (COARSE ? "Put a finger anywhere and drag to steer." : "Steer with the mouse, the arrow keys or W A S D, or a gamepad. Esc pauses.") + '</p><p class="s">Coins only come from playing. Nothing is sold for real money.</p><div class="ls-bs">' + btn("play", "▶ Play", "ls-b--go") + "</div>", "home"); }
	/* small pictures inside the menus */
	function refreshPics() {
		if (ovEl.hidden) return; paintProps(ovEl);
		ovEl.querySelectorAll("canvas[data-head]").forEach(function (c) { var k = c.getContext("2d"), n = c.width, f = c.getAttribute("data-head") === "av" ? face : S.av && face; k.clearRect(0, 0, n, n); drawHead(k, SH.skin(S.skin), n, f); });
		ovEl.querySelectorAll("canvas[data-skin]").forEach(function (c) { var k = c.getContext("2d"), s = SH.skin(c.getAttribute("data-skin")); k.clearRect(0, 0, 128, 128); k.save(); k.beginPath(); rr(k, 4, 58, 120, 64, 22); k.fillStyle = AR.mix(s.c, "#000000", 0.35); k.fill(); k.beginPath(); rr(k, 4, 50, 120, 62, 22); k.clip(); k.drawImage(art.tile(s), 4, 30, 120, 120); k.restore(); k.save(); k.translate(20, 0); drawHead(k, s, 88); k.restore(); });
		ovEl.querySelectorAll("canvas[data-trail]").forEach(function (c) { var k = c.getContext("2d"), p = [], i; k.clearRect(0, 0, 128, 128); for (i = 0; i <= 40; i++) p.push(18 + i * 2.3, 64 + Math.sin(i / 40 * TAU) * 34); art.trail(k, c.getAttribute("data-trail"), SH.skin(S.skin), p, 22, 1); });
		ovEl.querySelectorAll("canvas[data-fx]").forEach(function (c) { var k = c.getContext("2d"), hold = [cx, parts], i, r = 5; parts = []; function q() { r = (r * 48271) % 2147483647; return r / 2147483647; } for (i = 0; i < 15; i++) { spark(c.getAttribute("data-fx"), 1 + q() * 8, 1 + q() * 8, SH.skin(S.skin)); parts[i].t = parts[i].l * q() * 0.5; parts[i].r = 0.5 + q() * 0.4; } k.setTransform(1, 0, 0, 1, 0, 0); k.clearRect(0, 0, 128, 128); k.setTransform(12.8, 0, 0, 12.8, 0, 0); cx = k; sparks(); cx = hold[0]; parts = hold[1]; k.setTransform(1, 0, 0, 1, 0, 0); });
		ovEl.querySelectorAll("canvas[data-map]").forEach(function (c) { mapPic(c, c.getAttribute("data-map")); });
		var sh = ovEl.querySelector("canvas[data-shot]"); if (sh && lastMini) { var k = sh.getContext("2d"); k.fillStyle = run.th.sea; k.fillRect(0, 0, 300, 300); k.drawImage(lastMini, 0, 0, 300, 300); }
	}
	function rr(k, x, y, w, h, r) { k.moveTo(x + r, y); k.arcTo(x + w, y, x + w, y + h, r); k.arcTo(x + w, y + h, x, y + h, r); k.arcTo(x, y + h, x, y, r); k.arcTo(x, y, x + w, y, r); k.closePath(); }
	function drawHead(k, s, n, f) { k.drawImage(art.head(s, n, f || null), 0, 0, n, n); if (s.m !== "pic" && !f) art.eyes(k, n / 2, n * 0.42, n * 0.36, 0.6, false); }
	function mapPic(c, id) { var k = c.getContext("2d"), n = 100, x, y; if (id === "random") { k.clearRect(0, 0, n, n); k.fillStyle = "#ffd34d"; k.font = "800 74px system-ui, sans-serif"; k.textAlign = "center"; k.fillText("?", 50, 76); return; } var t = art.theme(id), M = L.MAPS[id]; k.fillStyle = t.sea; k.beginPath(); rr(k, 2, 2, 96, 96, 18); k.fill(); [[t.side, 5], [t.g1, 0]].forEach(function (q) { k.fillStyle = q[0]; for (y = 0; y < 42; y++) for (x = 0; x < 42; x++) if (M.shape((x - 20.5) / 21, (y - 20.5) / 21)) k.fillRect(8 + x * 2, 6 + y * 2 + q[1], 2.2, 2.2); }); if (t.rock.length && M.rocks) { art.pic(k, "props", t.rock[0], 34, 40, 24); if (M.rocks > 3) art.pic(k, "props", t.rock[t.rock.length - 1], 66, 62, 24); } }

	ovEl.addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return; wake(); var o = b.getAttribute("data-o"), s = b.getAttribute("data-s"), v = b.getAttribute("data-v");
		if (b.hasAttribute("data-buy")) return buy(b.getAttribute("data-buy"), b.getAttribute("data-id")); if (b.hasAttribute("data-tab")) { tab = b.getAttribute("data-tab"); find = ""; return shopKeep(); }
		if (s) { if (s === "slot") { slot = v; return shopKeep(); } S[s] = s === "lv" || s === "speed" ? +v : v; save(); sfx("coin"); if (menuOn === "pause") { L.setSpeed(run.g, S.speed); pause(); } else home(); var f = ovEl.querySelector('[data-s="' + s + '"][data-v="' + v + '"]'); if (f) f.focus({ preventScroll: true }); return; }
		if (o === "sw") { var k = b.getAttribute("data-k"); S[k] = k === "av" ? (S.av ? 0 : 1) : !S[k]; save(); if (k === "snd") sndBtn(); var m = menuOn; if (m === "home") home(); else if (m === "pause") pause(); else shop(); return; }
		if (o === "play" || o === "again") play(); else if (o === "resume") resume(); else if (o === "home") { back = "home"; home(); } else if (o === "shop") { back = menuOn === "over" ? "over" : "home"; find = ""; shop(); } else if (o === "goals") goals(); else if (o === "stats") stats(); else if (o === "how") how(); else if (o === "share") share(); else if (o === "over") { back = "home"; home(); }
		else if (o === "about") open("about", APP.about, "home");
		else if (o === "end") { var g = run.g; g.over = "time"; finish(); }
		else if (o === "avc") { var t = $("ls-avc").value.trim(), a = null; if (!t) { S.avc = ""; save(); loadFace(); return shop(); } try { a = window.MESAvatar && MESAvatar.decode(t); } catch (x) {} if (!a) return toast("That is not an avatar code. Copy it on mes.fm/avatar."); S.avc = t; S.av = 1; save(); loadFace(); toast("Hello! You now play as your avatar."); shop(); }
		else if (o === "clear") { if (confirm("Clear your coins, skins, best results and statistics on this device?")) { S.coins = SH.START; S.own = {}; S.skin = "c-tangerine"; S.skin2 = "c-ocean"; S.trail = "plain"; S.fx = "ripple"; S.best = {}; S.day = null; S.st = { games: 0, wins: 0, cuts: 0, coins: 0, spent: 0, loop: 0, secs: 0 }; save(); stats(); } }
	});
	ovEl.addEventListener("input", function (e) { if (e.target.id === "ls-find") { find = e.target.value; $("ls-list").innerHTML = list(find.trim().toLowerCase()); ovEl.querySelectorAll("[data-tab]").forEach(function (b) { b.setAttribute("aria-pressed", String(!find.trim() && b.getAttribute("data-tab") === tab)); }); refreshPics(); } });
	function menu() { if (menuOn) { if (menuOn === "pause") resume(); else home(); } else pause(); }
	$("ls-menu").addEventListener("click", menu); $("ls-hmenu").addEventListener("click", menu); $("ls-shop").addEventListener("click", function () { if (!menuOn) pause(); if (!menuOn || menuOn === "pause") return toast("Finish or end this game first."); back = "home"; find = ""; shop(); });
	function sound() { S.snd = !S.snd; save(); sndBtn(); if (S.snd) { wake(); sfx("coin"); } } function sndBtn() { $("ls-snd").setAttribute("aria-pressed", String(S.snd)); $("ls-snd").textContent = S.snd ? "🔊 Sound" : "🔇 Sound"; } $("ls-snd").addEventListener("click", sound); sndBtn();
	document.addEventListener("visibilitychange", function () { if (document.hidden) { if (!paused) pause(); save(); } }); window.addEventListener("blur", function () { keys = {}; });

	/* ---------- sounds ---------- */
	var ac = null; function wake() { if (!S.snd) return; try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); } catch (e) { ac = null; } }
	function tone(f, t, l, v, type, to) { var o = ac.createOscillator(), g = ac.createGain(), n = ac.currentTime + t; o.type = type || "sine"; o.frequency.setValueAtTime(f, n); if (to) o.frequency.exponentialRampToValueAtTime(to, n + l); g.gain.setValueAtTime(0.0001, n); g.gain.exponentialRampToValueAtTime(v, n + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, n + l); o.connect(g); g.connect(ac.destination); o.start(n); o.stop(n + l + 0.02); }
	function sfx(k, v) {
		if (!S.snd || !ac || ac.state !== "running") return;
		if (k === "cap") { var n = 2 + Math.round(v * 5); for (var i = 0; i < n; i++) tone(392 * Math.pow(2, [0, 4, 7, 12, 16, 19, 24][i] / 12), i * 0.055, 0.2, 0.09, "triangle"); }
		else if (k === "cut") { tone(1800, 0, 0.06, 0.08, "square", 700); tone(2100, 0.08, 0.07, 0.08, "square", 800); tone(660, 0.17, 0.2, 0.1, "triangle"); } else if (k === "dead") { tone(420, 0, 0.5, 0.14, "sawtooth", 70); } else if (k === "pop") tone(500, 0, 0.12, 0.05, "triangle", 160);
		else if (k === "coin") { tone(988, 0, 0.07, 0.07, "square"); tone(1319, 0.06, 0.16, 0.06, "square"); } else if (k === "power") [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.06, 0.16, 0.08, "triangle"); }); else if (k === "win") [523, 659, 784, 1047, 784, 1047, 1319].forEach(function (f, i) { tone(f, i * 0.12, 0.26, 0.1, "triangle"); }); else if (k === "end") [523, 440, 392].forEach(function (f, i) { tone(f, i * 0.13, 0.25, 0.08, "triangle"); }); else if (k === "no") tone(180, 0, 0.16, 0.08, "square");
	}
	function buzz(p) { if (S.snd && navigator.vibrate && COARSE) try { navigator.vibrate(p); } catch (e) {} }

	/* ---------- start ---------- */
	function panel() { if (window.MESPanel && !view.__mesPanel) window.MESPanel.add(view, { bar: $("ls-vbar"), title: "MES Landsnip", noTheme: true, onChange: function () { setTimeout(layout, 40); } }); }
	(function wait(n) { if (window.MESPanel) panel(); else if (n < 200) setTimeout(function () { wait(n + 1); }, 50); })(0);
	if (window.ResizeObserver) new ResizeObserver(layout).observe(stage); window.addEventListener("resize", layout);
	begin({ demo: true }); home(); layout(); requestAnimationFrame(loop);
	window.MESSnipDebug = { S: S, run: function () { return run; }, step: function (ms) { for (var t = 0; t < ms; t += 16) tick(0.016); }, begin: begin, play: play, home: home, shop: shop, pause: pause, menu: function () { return menuOn; }, save: save, input: function (a) { run.input[0] = a; }, face: loadFace,
		back: function () { if (!menuOn) { pause(); return true; } if (menuOn === "pause") { resume(); return true; } if (menuOn !== "home") { back = "home"; home(); return true; } return false; } };
})();
