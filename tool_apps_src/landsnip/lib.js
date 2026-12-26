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
