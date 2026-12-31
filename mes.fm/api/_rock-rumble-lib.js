/* MES Rock Rumble rules (mes.fm/rock-rumble). Pure: no page, no clock, no Math.random. Runs in the page, in node (tests) and in
   api/_rock-rumble-lib.js (byte-identical copy, replays ranked games). Only + - * / sqrt floor imul are used, so every browser and
   the server get exactly the same game. A change of any number in the ranked part needs a new V. */
(function (root, make) { if (typeof module === "object" && module.exports) module.exports = make(); else root.MESRock = make(); })(this, function () {
	"use strict";
	var ID = "mes_rockrumble", V = 1, LOW = 0, EVERY = 4, MAXIN = 7200, G = 0.022;
	var AB = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
	/* the two shapes of the arena: tall for a phone held upright, wide for a computer or a phone on its side */
	var SHAPES = [{ W: 100, H: 140, gy: 126 }, { W: 176, H: 104, gy: 92 }];
	var R = [4.6, 7, 10, 13.5, 19], HOP = [0.42, 0.52, 0.6, 0.66, 0.4];
	var KIND = { stone: 0, ice: 1, lava: 2, iron: 3, geode: 4, bomb: 5, float: 6, boss: 7 };
	var KINDS = [
		{ name: "Stone", text: "Shoot it until the number is 0. It breaks into two smaller ones." },
		{ name: "Ice", text: "Breaks into a cold puff that slows every rock for a moment." },
		{ name: "Lava", text: "Leaves a small fire where it lands. Do not drive through it." },
		{ name: "Iron", text: "Hard: each shot counts only half." },
		{ name: "Geode", text: "Does not split. Full of coins." },
		{ name: "Boom rock", text: "Blows up when it breaks and hurts all the rocks around it." },
		{ name: "Feather rock", text: "Light as foam: it floats down slowly and jumps high." },
		{ name: "Boss", text: "Huge. It throws small rocks at you when it gets angry." }];
	var POW = [
		{ id: "rapid", name: "Quick fire", text: "Twice as many shots", t: 480 },
		{ id: "wide", name: "Fan", text: "Two more shots, to the sides", t: 480 },
		{ id: "big", name: "Big shots", text: "Each shot counts double", t: 480 },
		{ id: "slow", name: "Slow time", text: "The rocks move slowly", t: 300 },
		{ id: "shield", name: "Bubble", text: "The next hit costs nothing", t: 0 },
		{ id: "heart", name: "Heart", text: "One heart back", t: 0 }];
	var WORLDS = [
		{ id: "quarry", name: "Green Quarry", kinds: [0, 0, 0, 0, 4] },
		{ id: "canyon", name: "Red Canyon", kinds: [0, 0, 0, 6, 5, 4] },
		{ id: "frost", name: "Frosty Pass", kinds: [0, 0, 1, 1, 6, 4] },
		{ id: "cave", name: "Crystal Cave", kinds: [0, 0, 3, 5, 1, 4] },
		{ id: "volcano", name: "Grumble Volcano", kinds: [0, 2, 2, 3, 5, 4] },
		{ id: "moon", name: "Moon Yard", kinds: [0, 6, 6, 3, 2, 1, 5, 4] }];
	var BOSSES = ["Old Mossback", "Sheriff Sandstone", "The Big Snowball", "Lady Amethyst", "Hot Potato", "The Dark Side"];
	var LEVELS = 60;

	/* ---------- numbers ---------- */
	function rnd(g) { var a = g.rs = (g.rs + 0x6D2B79F5) | 0, t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
	function ri(g, a, b) { return a + Math.floor(rnd(g) * (b - a + 1)); }
	function hash(s) { var h = 2166136261, i; for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
	function pw(b, n) { var r = 1; while (n-- > 0) r *= b; return r; }

	/* ---------- the workshop (levels only) ---------- */
	var UP = [
		{ id: "dmg", name: "Power", text: "Each shot counts more", max: 40, base: 20, grow: 1.17 },
		{ id: "rate", name: "Speed", text: "More shots a second", max: 20, base: 30, grow: 1.32 },
		{ id: "bar", name: "Barrels", text: "One more shot side by side", max: 3, base: 400, grow: 9 },
		{ id: "hp", name: "Hearts", text: "One more heart", max: 3, base: 250, grow: 5 },
		{ id: "mag", name: "Magnet", text: "Pulls coins from further away", max: 6, base: 60, grow: 2.1 },
		{ id: "gold", name: "Lucky coins", text: "Coins are worth 10% more", max: 10, base: 80, grow: 1.75 }];
	function upCost(i, lv) { return lv >= UP[i].max ? -1 : Math.round(UP[i].base * pw(UP[i].grow, lv) / 5) * 5; }
	function dmgOf(lv) { return Math.round(5 * pw(1.085, lv) + lv * 0.4); }
	function gun(up) { up = up || {}; return { dmg: dmgOf(up.dmg || 0), rate: 8 + 0.5 * (up.rate || 0), bar: 1 + (up.bar || 0), hp: 3 + (up.hp || 0), mag: 3 * (up.mag || 0), gold: 10 + (up.gold || 0) }; }
	/* ranked games: everybody starts with the same cannon and it grows with the coins picked up in the game */
	function rankGun(l) { return { dmg: 5 + l, rate: 8 + 0.35 * (l > 24 ? 24 : l), bar: 1 + (l >= 8 ? 1 : 0) + (l >= 20 ? 1 : 0), hp: 3, mag: 5, gold: 10 }; }

	/* ---------- a level's list of rocks ---------- */
	function plan(lv) {
		var g = { rs: hash("rumble-" + lv) | 0 }, w = Math.floor((lv - 1) / 10), k = (lv - 1) % 10, W = WORLDS[w], boss = k === 9, out = [], i, n, s, kd;
		var hard = pw(1.074, lv - 1) * [1, 1.35, 1.45, 1.4, 1.15, 0.92][w], sum = (boss ? 1150 : lv === 1 ? 170 : 380 + 62 * k + 60 * w) * hard, left = sum;
		if (boss) { n = Math.round(sum * 0.36); out.push({ k: 7, s: 4, n: n, gap: 60 }); left = sum * 0.42; }
		while (left > 4) {
			s = k < 1 && w === 0 ? ri(g, 0, 1) : ri(g, k < 3 && w === 0 ? 0 : 1, 3); if (boss && s > 2) s = 2;
			kd = W.kinds[ri(g, 0, W.kinds.length - 1)]; if (k < 2 && w === 0) kd = 0; if (kd === 4 && s > 1) s = 1;
			n = Math.round((s + 1.6) * (6.5 + 5 * rnd(g)) * hard * (lv < 4 ? 0.7 : 1.3)); var tot = n * (kd === 4 ? 1 : s + 1) * (kd === 3 ? 1.5 : 1);
			if (tot > left * 1.5 && s > 0) { s--; n = Math.max(2, Math.round(n * 0.6)); tot = n * (s + 1); }
			left -= tot; out.push({ k: kd, s: s, n: Math.max(2, n), gap: ri(g, 150, 270) - 9 * k - 5 * w });
			if (out.length > 40) break;
		}
		return out;
	}

	/* ---------- a game ----------
	   o: {mode: "l" level | "d" daily | "e" endless, lv, seed, shape, up} */
	function make(o) {
		var S = SHAPES[o.shape ? 1 : 0], g = { mode: o.mode, lv: o.lv || 0, seed: String(o.seed || ""), shape: o.shape ? 1 : 0, W: S.W, H: S.H, gy: S.gy, t: 0, x: S.W / 2, tx: S.W / 2, vx: 0, rocks: [], shots: [], drops: [], fires: [], coins: 0, sc: 0, lost: 0, inv: 0, pow: { rapid: 0, wide: 0, big: 0, slow: 0 }, shield: 0, cd: 0, over: 0, won: 0, id: 1, gl: 0, xp: 0, broke: 0, ev: [] };
		g.rs = hash((o.mode === "l" ? "play-" + o.lv : "rank-" + V + "-" + o.mode + "-" + g.seed)) | 0;
		g.gun = o.mode === "l" ? gun(o.up) : rankGun(0); g.hp = g.max = g.gun.hp;
		g.q = o.mode === "l" ? plan(o.lv) : []; g.all = 0; g.q.forEach(function (r) { g.all += work(r.k, r.s, r.n); }); g.done = 0; g.next = 40; g.wave = 0;
		return g;
	}
	function work(k, s, n) { return k === 4 || s === 0 ? n : k === 7 ? n + 2 * work(0, 2, Math.ceil(n / 5)) : n + 2 * work(k, s - 1, Math.ceil(n / 2)); }
	function kindAt(g) { var m = g.t / 3600, a = [0, 0, 0, 4]; if (m > 0.5) a.push(6); if (m > 0.8) a.push(1, 5); if (m > 1.4) a.push(2); if (m > 2) a.push(3, 2, 0); return a[ri(g, 0, a.length - 1)]; }
	function send(g, r) {
		var left = rnd(g) < 0.5, rr = R[r.s];
		g.rocks.push({ id: g.id++, k: r.k, s: r.s, n: r.n, n0: r.n, r: rr, x: left ? -rr : g.W + rr, y: g.H * (r.k === 7 ? 0.24 : 0.16 + 0.14 * rnd(g)) + (r.k === 7 ? 4 : 0), vx: (left ? 1 : -1) * (r.k === 7 ? 0.2 : 0.26 + 0.14 * rnd(g)), vy: 0, in: 0, hit: 0, sp: rnd(g) - 0.5, v: ri(g, 0, 2), ang: 0 });
		if (r.k === 7) g.ev.push({ e: "boss" });
	}
	function spawn(g) {
		if (--g.next > 0 && !(g.mode === "l" && !g.rocks.length && g.next > 30 && (g.next = 30))) return;
		if (g.mode === "l") { if (!g.q.length) return; var r = g.q.shift(); send(g, r); g.next = g.q.length ? g.q[0].gap : 0; return; }
		var m = g.t / 3600, h = 1.7 + 3.4 * m + 3.2 * m * m, k = kindAt(g), s = ri(g, m < 0.25 ? 0 : 1, m < 0.6 ? 2 : 3); g.wave++;
		if (g.wave % 18 === 0) { send(g, { k: 7, s: 4, n: Math.round(95 * h) }); g.next = 420; return; }
		if (k === 4 && s > 1) s = 1; send(g, { k: k, s: s, n: Math.round((s + 1.6) * (3.4 + 2.4 * rnd(g)) * h) }); g.next = Math.floor(215 - 30 * (m > 4 ? 4 : m));
	}
	function drop(g, k, x, y, v) { g.drops.push({ id: g.id++, k: k, x: x, y: y, vx: (rnd(g) - 0.5) * 0.7, vy: -0.7 - rnd(g) * 0.4, v: v, t: 0 }); }
	function coins(g, r, m) { var n = r.k === 7 ? 14 : r.k === 4 ? 5 + r.s * 2 : 1 + (r.s > 1 ? 1 : 0), i; for (i = 0; i < n; i++) drop(g, -1, r.x, r.y, 1); }
	function burst(g, r) {
		var i, c, q; g.broke++; g.ev.push({ e: "break", x: r.x, y: r.y, r: r.r, k: r.k, s: r.s, v: r.v }); coins(g, r);
		if (r.k === 1) g.pow.slow = Math.max(g.pow.slow, 75);
		if (r.k !== 4 && r.s > 0) for (i = 0; i < 2; i++) {
			c = r.k === 7 ? 2 : r.s - 1; q = Math.ceil(r.n0 / (r.k === 7 ? 5 : 2));
			g.rocks.push({ id: g.id++, k: r.k === 7 ? 0 : r.k, s: c, n: q, n0: q, r: R[c], x: r.x, y: r.y, vx: (i ? 1 : -1) * (0.26 + 0.12 * rnd(g)), vy: -0.75, in: 1, hit: 0, sp: rnd(g) - 0.5, v: ri(g, 0, 2), ang: 0 });
		}
		if (r.k === 5) { g.ev.push({ e: "boom", x: r.x, y: r.y, r: 30 }); g.rocks.forEach(function (b) { var dx = b.x - r.x, dy = b.y - r.y; if (b !== r && b.n > 0 && b.id < g.id - 2 && dx * dx + dy * dy < 900 + b.r * b.r) hurt(g, b, Math.ceil(r.n0 * 0.8)); }); }
		if (rnd(g) < (r.k === 7 ? 1 : 0.085)) { q = ri(g, 0, 5); if (q === 5 && g.hp >= g.max) q = ri(g, 0, 4); drop(g, q, r.x, r.y, 0); }
	}
	function hurt(g, r, d) { if (r.n <= 0) return; if (d > r.n) d = r.n; var a = r.n; r.n -= d; r.hit = 5; g.sc += d; g.done += d; if (r.k === 7 && r.n > 0) { var th = r.n0 / 4; if (Math.floor(a / th) !== Math.floor(r.n / th) && a < r.n0) { g.ev.push({ e: "angry", x: r.x, y: r.y }); var q = Math.max(2, Math.ceil(r.n0 / 24)), i; for (i = 0; i < 2; i++) { g.rocks.push({ id: g.id++, k: 0, s: 0, n: q, n0: q, r: R[0], x: r.x, y: r.y, vx: (i ? 1 : -1) * 0.42, vy: -1, in: 1, hit: 0, sp: 0.4, v: i, ang: 0 }); if (g.mode === "l") g.all += q; } } } }
	function ouch(g) {
		if (g.inv > 0 || g.over) return; if (g.shield) { g.shield = 0; g.inv = 90; g.ev.push({ e: "pop" }); return; }
		g.hp--; g.lost++; g.inv = 130; g.ev.push({ e: "ouch" }); if (g.hp <= 0) { g.over = 1; g.ev.push({ e: "over" }); }
	}
	function fire(g) {
		var u = g.gun, n = u.bar, i, w = 2.6; g.cd += u.rate * (g.pow.rapid > 0 ? 2 : 1) / 60; if (g.cd < 1) return; g.cd -= 1;
		for (i = 0; i < n; i++) g.shots.push({ x: g.x + (i - (n - 1) / 2) * w, y: g.gy - 13, vx: 0 });
		if (g.pow.wide > 0) g.shots.push({ x: g.x - 2, y: g.gy - 12, vx: -0.42 }, { x: g.x + 2, y: g.gy - 12, vx: 0.42 });
		g.ev.push({ e: "fire" });
	}
	/* one 60th of a second. c = where the finger is, 0 to 63 (left to right), read every EVERY ticks only */
	function tick(g, c) {
		if (g.over || g.won) return; var i, j, r, s, d, f, dx, dy, k; g.t++;
		if (c != null) g.tx = 7 + (g.W - 14) * c / 63;
		dx = g.tx - g.x; d = 2.1; dx *= 0.34; if (dx > d) dx = d; if (dx < -d) dx = -d; g.x += dx; g.vx = dx;
		if (g.inv > 0) g.inv--; for (k in g.pow) if (g.pow[k] > 0) g.pow[k]--;
		spawn(g); fire(g); f = g.pow.slow > 0 ? 0.42 : 1;
		var dm = g.gun.dmg * (g.pow.big > 0 ? 2 : 1);
		for (i = g.shots.length - 1; i >= 0; i--) {
			s = g.shots[i]; s.y -= 3.1; s.x += s.vx; if (s.y < -3 || s.x < 0 || s.x > g.W) { g.shots.splice(i, 1); continue; }
			for (j = 0; j < g.rocks.length; j++) { r = g.rocks[j]; if (r.n <= 0) continue; dx = s.x - r.x; dy = s.y - r.y; d = r.r + 1; if (dx * dx + dy * dy < d * d) { hurt(g, r, r.k === 3 ? Math.ceil(dm / 2) : dm); g.ev.push({ e: "hit", x: s.x, y: s.y, k: r.k }); g.shots.splice(i, 1); break; } }
		}
		for (i = 0; i < g.rocks.length; i++) {
			r = g.rocks[i]; if (r.hit > 0) r.hit--;
			if (r.n <= 0) continue;
			r.x += r.vx * f; r.ang += (r.vx * 1.6 + r.sp * 0.2) * f / r.r;
			if (!r.in) { if (r.x > r.r && r.x < g.W - r.r) r.in = 1; continue; }
			if (r.x < r.r) { r.x = r.r; if (r.vx < 0) r.vx = -r.vx; } if (r.x > g.W - r.r) { r.x = g.W - r.r; if (r.vx > 0) r.vx = -r.vx; }
			d = r.k === 6 ? 0.4 : 1; r.vy += G * d * f; r.y += r.vy * f;
			if (r.y > g.gy - r.r) { r.y = g.gy - r.r; r.vy = -Math.sqrt(2 * G * d * (HOP[r.s] + (r.k === 6 ? 0.1 : 0)) * g.H); g.ev.push({ e: "thud", x: r.x, s: r.s, k: r.k }); if (r.k === 2 && r.s > 0) g.fires.push({ x: r.x, t: 85 }); }
			dx = r.x - g.x; if (dx < 0) dx = -dx; dx -= 6; if (dx < 0) dx = 0; dy = g.gy - 9 - r.y; if (dy < 0) dy = 0; d = r.r * 0.9; if (dx * dx + dy * dy < d * d) ouch(g);
		}
		for (i = 0; i < g.rocks.length; i++) if (g.rocks[i].n <= 0) { r = g.rocks[i]; g.rocks.splice(i, 1); i--; burst(g, r); }
		for (i = g.fires.length - 1; i >= 0; i--) { d = g.fires[i]; dx = d.x - g.x; if (dx < 8.5 && dx > -8.5 && d.t < 80) ouch(g); if (--d.t <= 0) g.fires.splice(i, 1); }
		for (i = g.drops.length - 1; i >= 0; i--) {
			s = g.drops[i]; s.t++; s.vy += 0.035; s.x += s.vx; s.y += s.vy; if (s.x < 3) { s.x = 3; s.vx = -s.vx; } if (s.x > g.W - 3) { s.x = g.W - 3; s.vx = -s.vx; } if (s.y > g.gy - 3) { s.y = g.gy - 3; s.vy = -s.vy * 0.4; s.vx *= 0.7; }
			dx = g.x - s.x; d = 9 + g.gun.mag; if (s.t > 25 && dx < d && dx > -d && s.y > g.gy - 24 - g.gun.mag) { s.x += dx * 0.12; if (dx < 9 && dx > -9 && s.y > g.gy - 17) { g.drops.splice(i, 1); take(g, s); continue; } }
			if (s.t > 540) g.drops.splice(i, 1);
		}
		if (g.mode === "l" && !g.q.length && !g.rocks.length && !g.over) { g.won = 1; for (i = 0; i < g.drops.length; i++) if (g.drops[i].k < 0) g.coins++; g.ev.push({ e: "won" }); }
		if (g.mode !== "l" && g.t >= MAXIN * EVERY) { g.over = 2; g.ev.push({ e: "over" }); }
	}
	function take(g, s) {
		if (s.k < 0) { g.coins++; g.ev.push({ e: "coin", x: s.x, y: s.y }); if (g.mode !== "l") { g.sc += 5; g.xp++; if (g.xp >= 8 + g.gl) { g.xp = 0; g.gl++; g.gun = rankGun(g.gl); g.ev.push({ e: "grow" }); } } return; }
		var p = POW[s.k]; g.ev.push({ e: "pow", k: s.k, x: s.x, y: s.y }); if (p.id === "heart") { if (g.hp < g.max) g.hp++; } else if (p.id === "shield") g.shield = 1; else g.pow[p.id] = p.t;
	}
	function stars(g) { return !g.won ? 0 : g.lost === 0 ? 3 : g.lost === 1 ? 2 : 1; }
	function pay(g) { return Math.floor(g.coins * g.gun.gold / 10 * (1 + (g.lv - 1) * 0.11)) + (g.won ? 10 + 4 * g.lv : 0); }

	/* ---------- a player for the tests and the "watch" button: looks ahead and dodges, else stands under a rock ---------- */
	function bot(g, o) {
		var best = -1e9, bc = 31, c, i, r, k, x, v, dx, T, y, rx, vy, vx, px; o = o || {}; var N = o.look || 60;
		for (c = 1; c < 63; c += 2) {
			x = 7 + (g.W - 14) * c / 63; v = -Math.abs(x - g.x) * 0.06 - Math.abs(x - g.W / 2) * 0.02; px = g.x;
			for (i = 0; i < g.rocks.length; i++) {
				r = g.rocks[i]; if (!r.in) { dx = Math.abs(r.x + r.vx * 40 - x); if (dx < r.r) v += 2; continue; }
				rx = r.x; y = r.y; vy = r.vy; vx = r.vx; px = g.x;
				for (T = 0; T < N; T += 3) { rx += vx * 3; y += vy * 3; vy += G * (r.k === 6 ? 0.4 : 1) * 3; if (rx < r.r || rx > g.W - r.r) vx = -vx; if (y > g.gy - r.r) { y = g.gy - r.r; vy = -1.3; } dx = (x - px) * 0.7; px += dx > 6.3 ? 6.3 : dx < -6.3 ? -6.3 : dx; if (Math.abs(rx - px) < r.r + 8.5 && y + r.r > g.gy - 12) { v -= 60 - T * 0.5; break; } }
				dx = Math.abs(r.x + r.vx * 25 - x); if (dx < r.r * 0.8) v += 3 + (r.y / g.H) * 2;
			}
			for (i = 0; i < g.fires.length; i++) if (Math.abs(g.fires[i].x - x) < 10) v -= 40; else if ((g.fires[i].x - x) * (g.fires[i].x - g.x) < 0) v -= 25;
			for (i = 0; i < g.drops.length; i++) if (g.drops[i].y > g.gy - 30 && Math.abs(g.drops[i].x - x) < 6) v += g.drops[i].k < 0 ? 0.9 : 4;
			if (v > best) { best = v; bc = c; }
		}
		return bc;
	}

	/* ---------- ranked records ---------- */
	function record(g, inp, app) { var o = { v: V, md: g.mode, w: g.shape, s: g.seed, sc: g.sc, n: Math.floor(g.t / 60), i: inp }; if (app) o.a = app; return o; }
	function verify(o) {
		var bad = function (e) { return { ok: false, err: e }; };
		if (!o || typeof o !== "object" || o.v !== V) return bad("This game was played with another version of the rules."); if (o.md !== "d" && o.md !== "e") return bad("Unknown kind of game.");
		if (o.w !== 0 && o.w !== 1) return bad("Unknown shape."); if (typeof o.s !== "string" || !(o.md === "d" ? /^\d{4}-\d\d-\d\d$/ : /^[a-z0-9]{6,16}$/).test(o.s)) return bad("Bad seed.");
		if (typeof o.i !== "string" || o.i.length < 20 || o.i.length > MAXIN || !/^[A-Za-z0-9_-]+$/.test(o.i)) return bad("Bad moves.");
		var g = make({ mode: o.md, seed: o.s, shape: o.w }), i; for (i = 0; i < o.i.length * EVERY && !g.over; i++) { tick(g, i % EVERY ? null : AB.indexOf(o.i[i / EVERY])); g.ev.length = 0; }
		if (!g.over) return bad("The game does not end where it says."); if (Math.ceil(g.t / EVERY) !== o.i.length) return bad("There are moves after the end."); if (g.sc !== o.sc) return bad("The replay gives another score.");
		return { ok: true, board: boardOf(o.md, o.w, o.s), sc: g.sc, n: Math.floor(g.t / 60), key: o.md + o.w + o.s + o.i };
	}
	/* the two shapes play differently, so each has its own board */
	function boardOf(md, w, s) { return md === "d" ? "d:" + s + ":" + w : "e:" + w; }
	function boardOk(k) { return /^(e|d:\d{4}-\d\d-\d\d):[01]$/.test(k); }
	function parseHistory(rows, acct) {
		var out = []; (rows || []).forEach(function (r) { var x = r && r[1], op = x && x.op, d; if (!op || op[0] !== "custom_json" || op[1].id !== ID || (op[1].required_posting_auths || [])[0] !== acct) return; try { d = JSON.parse(op[1].json); } catch (e) { return; } out.push({ trx: x.trx_id, ts: Date.parse(x.timestamp + "Z"), rec: d }); });
		return out;
	}
	return { ID: ID, V: V, LOW: LOW, EVERY: EVERY, MAXIN: MAXIN, AB: AB, SHAPES: SHAPES, R: R, KIND: KIND, KINDS: KINDS, POW: POW, WORLDS: WORLDS, BOSSES: BOSSES, LEVELS: LEVELS, UP: UP, upCost: upCost, dmgOf: dmgOf, gun: gun, rankGun: rankGun, plan: plan, make: make, tick: tick, stars: stars, pay: pay, bot: bot, record: record, verify: verify, boardOf: boardOf, boardOk: boardOk, parseHistory: parseHistory, hash: hash };
});
