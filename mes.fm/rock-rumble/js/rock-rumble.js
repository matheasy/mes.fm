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

/* MES Rock Rumble drawings (window.MESRockArt): everything is drawn by code. Rocks are small 3D shapes (rings of points, one light), so
   they can turn and the light stays where it is; each picture is kept (LRU) and only copied while playing. */
(function () {
	"use strict";
	var L = window.MESRock, PI = Math.PI, FR = 12, MAXK = 260;
	function cvs(w, h) { var c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h || w)); return c; }
	function rgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
	function mix(a, b, k) { a = rgb(a); b = rgb(b); return "#" + a.map(function (v, i) { return ("0" + Math.max(0, Math.min(255, Math.round(v + (b[i] - v) * k))).toString(16)).slice(-2); }).join(""); }
	function al(h, a) { var c = rgb(h); return "rgba(" + c + "," + a + ")"; }
	function lit(h, k) { return k >= 0 ? mix(h, "#ffffff", Math.min(1, k)) : mix(h, "#0c0a18", Math.min(1, -k)); }
	function rng(s) { return function () { s |= 0; s = s + 0x6D2B79F5 | 0; var t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

	/* sky top, sky low, far, mid, near, ground top, ground, deep, wall, stone */
	var W = {
		quarry: { sky: ["#5bb8f0", "#d7f2e4"], far: "#9fcfc4", mid: "#74b08d", near: "#4c8f5f", top: "#7cc65a", g: "#9a7650", deep: "#5b4330", wall: "#8b8f86", stone: "#9aa096", moss: "#6fb04c", num: "#ffffff" },
		canyon: { sky: ["#f58a4b", "#ffe2a8"], far: "#e8a06c", mid: "#cd6f46", near: "#a34c33", top: "#e6b070", g: "#bd6f45", deep: "#6e3323", wall: "#b8583a", stone: "#c9764c", num: "#ffffff" },
		frost: { sky: ["#5f8fd6", "#e6f4ff"], far: "#bcd3ee", mid: "#93b2da", near: "#6d8fc2", top: "#ffffff", g: "#b5cfe8", deep: "#5b7ba8", wall: "#8fadd0", stone: "#8698b4", snow: 1, num: "#ffffff" },
		cave: { sky: ["#1b1238", "#54337c"], far: "#3c2766", mid: "#2f1d54", near: "#231541", top: "#8a66c4", g: "#4b3377", deep: "#1c1235", wall: "#3b2763", stone: "#7d6a9e", dark: 1, num: "#ffffff" },
		volcano: { sky: ["#2a0f1c", "#c8452c"], far: "#5c2230", mid: "#421826", near: "#2c111d", top: "#6b4147", g: "#3f2229", deep: "#190c12", wall: "#3b1f28", stone: "#6d5a5f", dark: 1, num: "#ffffff" },
		moon: { sky: ["#070a1f", "#27305e"], far: "#5b6488", mid: "#7a829f", near: "#989fb6", top: "#d3d7e4", g: "#a3a9bf", deep: "#565c78", wall: "#7f86a2", stone: "#b1b6c6", dark: 1, num: "#ffffff" } };
	function pal(k, w) { return k === 1 ? "#7fd4f5" : k === 2 ? "#4a3036" : k === 3 ? "#8d9db3" : k === 4 ? "#8a7a6c" : k === 5 ? "#c8473f" : k === 6 ? "#efe2c2" : (W[w] || W.quarry).stone; }

	/* ---------- rocks ---------- */
	var kept = new Map();
	function shape(k, s, v) {
		var r = rng(k * 97 + s * 31 + v * 7 + 11), n = s === 0 ? 8 : s < 3 ? 10 : 12, j = k === 3 ? 0.05 : k === 6 ? 0.07 : k === 5 ? 0.04 : k === 1 ? 0.16 : 0.13, P = { o: [], m: [], i: [], n: n, sp: [], cr: [], t: [] }, i, a;
		for (i = 0; i < n; i++) { a = (i + (r() - 0.5) * 0.45) / n * 2 * PI; P.o.push([a, 1 - r() * j]); }
		for (i = 0; i < n; i++) { a = (i + 0.5 + (r() - 0.5) * 0.5) / n * 2 * PI; P.m.push([a, 0.68 + (r() - 0.5) * 0.14]); }
		for (i = 0; i < 5; i++) { a = (i + (r() - 0.5) * 0.6) / 5 * 2 * PI; P.i.push([a, 0.3 + (r() - 0.5) * 0.1]); }
		for (i = 0; i < 34; i++) P.sp.push([r() * 2 * PI, Math.sqrt(r()) * 0.86, r(), r()]);
		for (i = 0; i < 9; i++) { var c = [[r() * 2 * PI, 0.12 + r() * 0.2]], q = 0, aa = i * 2.4 + r(); for (q = 0; q < 4; q++) c.push([aa + (r() - 0.5) * 0.7, 0.3 + q * 0.21 + r() * 0.06]); P.cr.push(c); }
		for (i = 0; i < 60; i++) P.t.push((r() - 0.5));
		return P;
	}
	var shapes = {};
	function rock(k, s, v, w, R, ang, dmg) {
		var f = k === 7 ? 0 : ((Math.round(ang / (2 * PI) * FR) % FR) + FR) % FR, px = Math.max(6, Math.round(R)), key = k + "|" + s + "|" + v + "|" + w + "|" + px + "|" + f + "|" + dmg, c = kept.get(key);
		if (c) { kept.delete(key); kept.set(key, c); return c; }
		c = makeRock(k, s, v, w, px, f / FR * 2 * PI, dmg); kept.set(key, c); if (kept.size > MAXK) kept.delete(kept.keys().next().value); return c;
	}
	function makeRock(k, s, v, w, R, rot, dmg) {
		var sk = k + "." + s + "." + v, P = shapes[sk] || (shapes[sk] = shape(k, s, v)), c = cvs(R * 2.3), x = c.getContext("2d"), base = pal(k, w), n = P.n, i, T = [], z;
		x.translate(R * 1.15, R * 1.15); x.lineJoin = x.lineCap = "round";
		function pt(p, d) { var a = p[0] + rot, r = p[1] * (d || 1); return [Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(Math.max(0, 1.04 - r * r))]; }
		var O = P.o.map(function (p) { return pt(p); }), M = P.m.map(function (p) { return pt(p); }), I = P.i.map(function (p) { return pt(p); });
		for (i = 0; i < n; i++) { T.push([O[i], O[(i + 1) % n], M[i]]); T.push([M[i], O[(i + 1) % n], M[(i + 1) % n]]); }
		for (i = 0; i < n; i++) { var qi = Math.floor(i * 5 / n), q2 = Math.floor((i + 1) * 5 / n) % 5; T.push([M[i], M[(i + 1) % n], I[qi]]); if (q2 !== qi) T.push([M[(i + 1) % n], I[q2], I[qi]]); }
		for (i = 1; i < 4; i++) T.push([I[0], I[i], I[i + 1]]);
		function out() { x.beginPath(); O.forEach(function (p, i) { x[i ? "lineTo" : "moveTo"](p[0] * R, p[1] * R); }); x.closePath(); }
		out(); x.fillStyle = base; x.fill(); x.save(); out(); x.clip();
		T.forEach(function (t, i) {
			var a = t[0], b = t[1], d = t[2], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; if (nz < 0) l = -l;
			var h = (nx * -0.5 + ny * -0.68 + nz * 0.54) / l, e = (h - 0.42) * (k === 3 ? 0.95 : 0.78) + P.t[i % 60] * (k === 5 || k === 3 ? 0.05 : 0.1), col = lit(base, e > 0 ? e * 0.95 : e * 1.05);
			x.beginPath(); x.moveTo(a[0] * R, a[1] * R); x.lineTo(b[0] * R, b[1] * R); x.lineTo(d[0] * R, d[1] * R); x.closePath(); x.fillStyle = col; x.strokeStyle = col; x.lineWidth = Math.max(0.7, R * 0.012); x.fill(); x.stroke();
		});
		/* what makes each kind itself */
		if (k === 0 || k === 7) {
			P.sp.forEach(function (p, i) { z = pt(p); if (w === "moon" && i < 7) { var cr = R * (0.09 + p[2] * 0.11); x.beginPath(); x.ellipse(z[0] * R * 0.85, z[1] * R * 0.85, cr, cr * 0.86, 0, 0, 7); x.fillStyle = "rgba(40,44,74,0.24)"; x.fill(); x.beginPath(); x.arc(z[0] * R * 0.85, z[1] * R * 0.85, cr, 0.3, 2.4); x.strokeStyle = "rgba(255,255,255,0.45)"; x.lineWidth = R * 0.025; x.stroke(); } else { x.fillStyle = p[3] > 0.5 ? "rgba(255,255,255,0.18)" : "rgba(20,14,30,0.18)"; x.beginPath(); x.arc(z[0] * R, z[1] * R, R * (0.014 + p[2] * 0.024), 0, 7); x.fill(); } });
			if (w === "canyon") { x.globalAlpha = 0.24; for (i = -3; i < 4; i++) { x.beginPath(); for (var u = -10; u <= 10; u++) { var X = u / 10, Y = i * 0.27 + Math.sin(u * 0.5 + i) * 0.035, cc = Math.cos(rot), ss = Math.sin(rot); x[u > -10 ? "lineTo" : "moveTo"]((X * cc - Y * ss) * R, (X * ss + Y * cc) * R); } x.strokeStyle = i % 2 ? "#7a2f1c" : "#ffd8a2"; x.lineWidth = R * 0.065; x.stroke(); } x.globalAlpha = 1; }
			if (w === "quarry") cap(x, O, R, "#74b94f", "#4d8f35", 0.3);
			if (w === "frost") cap(x, O, R, "#ffffff", "#bcd6f0", 0.36);
			if (w === "volcano") veins(x, P, pt, R, "#ff7b2e", 0.5, 3);
			if (w === "cave") P.sp.slice(0, 4).forEach(function (p) { z = pt(p, 0.8); gem(x, z[0] * R, z[1] * R, R * (0.13 + p[2] * 0.08), p[3] > 0.5 ? "#c58cff" : "#6fd6ff", p[2] * 6); });
		}
		if (k === 1) { x.globalCompositeOperation = "screen"; var g = x.createRadialGradient(-R * 0.3, -R * 0.4, 0, 0, 0, R); g.addColorStop(0, "rgba(255,255,255,0.75)"); g.addColorStop(0.5, "rgba(140,225,255,0.12)"); g.addColorStop(1, "rgba(40,130,220,0.35)"); x.fillStyle = g; x.fillRect(-R, -R, 2 * R, 2 * R); x.globalCompositeOperation = "source-over"; x.strokeStyle = "rgba(255,255,255,0.6)"; x.lineWidth = R * 0.03; P.cr.slice(0, 3).forEach(function (l) { line(x, l, pt, R); }); }
		if (k === 2) { veins(x, P, pt, R, "#ff6a1f", 1, 8); g = x.createRadialGradient(0, 0, 0, 0, 0, R * 0.72); g.addColorStop(0, "rgba(255,170,40,0.62)"); g.addColorStop(1, "rgba(255,90,20,0)"); x.fillStyle = g; x.fillRect(-R, -R, 2 * R, 2 * R); }
		if (k === 3) { x.strokeStyle = "rgba(20,28,48,0.45)"; x.lineWidth = R * 0.05; x.beginPath(); M.forEach(function (p, i) { x[i ? "lineTo" : "moveTo"](p[0] * R * 1.02, p[1] * R * 1.02); }); x.closePath(); x.stroke(); M.forEach(function (p) { var X = p[0] * R * 1.23, Y = p[1] * R * 1.23, r = R * 0.055; x.fillStyle = "#3c465c"; x.beginPath(); x.arc(X + r * 0.25, Y + r * 0.35, r, 0, 7); x.fill(); x.fillStyle = "#dbe5f3"; x.beginPath(); x.arc(X, Y, r * 0.85, 0, 7); x.fill(); }); }
		if (k === 4) { x.fillStyle = "#33204f"; x.beginPath(); for (i = 0; i < 10; i++) { z = pt([i / 10 * 2 * PI, 0.62 + (i % 2) * 0.07]); x[i ? "lineTo" : "moveTo"](z[0] * R, z[1] * R); } x.closePath(); x.fill(); x.strokeStyle = "#e8d9ff"; x.lineWidth = R * 0.06; x.stroke(); for (i = 0; i < 13; i++) { z = pt([i * 2.4, 0.12 + (i / 13) * 0.46]); gem(x, z[0] * R, z[1] * R, R * 0.17, ["#b46bff", "#8a4dff", "#e59bff", "#6e8bff"][i % 4], i * 1.3 + rot); } }
		if (k === 5) { x.strokeStyle = "#ffd34d"; x.lineWidth = R * 0.14; x.beginPath(); x.arc(0, 0, R * 0.8, 0, 7); x.setLineDash([R * 0.3, R * 0.28]); x.lineDashOffset = -rot * R * 0.8; x.stroke(); x.setLineDash([]); }
		if (k === 6) { P.sp.slice(0, 15).forEach(function (p) { z = pt(p, 0.95); var r = R * (0.045 + p[2] * 0.075); x.fillStyle = "rgba(120,92,50,0.42)"; x.beginPath(); x.ellipse(z[0] * R, z[1] * R, r, r * 0.85, 0, 0, 7); x.fill(); x.strokeStyle = "rgba(255,255,255,0.6)"; x.lineWidth = R * 0.02; x.beginPath(); x.arc(z[0] * R, z[1] * R, r, 0.4, 2.6); x.stroke(); }); }
		if (dmg) { x.strokeStyle = k === 2 ? "rgba(255,225,120,0.95)" : k === 1 ? "rgba(20,80,150,0.75)" : "rgba(18,10,26,0.72)"; x.lineWidth = Math.max(1, R * 0.05); P.cr.slice(0, dmg * 3).forEach(function (l) { line(x, l, pt, R); }); }
		var sh = x.createRadialGradient(-R * 0.35, -R * 0.42, R * 0.2, 0, 0, R * 1.05); sh.addColorStop(0, "rgba(255,255,255,0.22)"); sh.addColorStop(0.45, "rgba(255,255,255,0)"); sh.addColorStop(1, "rgba(10,5,30,0.42)"); x.fillStyle = sh; x.fillRect(-R * 1.1, -R * 1.1, R * 2.2, R * 2.2);
		x.restore(); out(); x.strokeStyle = al(mix(base, "#0a0616", 0.72), 0.85); x.lineWidth = Math.max(1.2, R * 0.055); x.stroke();
		if (k === 5) { x.save(); x.rotate(rot); x.fillStyle = "#3a3340"; x.fillRect(-R * 0.13, -R * 1.1, R * 0.26, R * 0.2); x.restore(); }
		return c;
	}
	function line(x, l, pt, R) { x.beginPath(); l.forEach(function (p, i) { var z = pt(p); x[i ? "lineTo" : "moveTo"](z[0] * R, z[1] * R); }); x.stroke(); }
	function veins(x, P, pt, R, col, a, n) { x.save(); x.shadowColor = col; x.shadowBlur = R * 0.22; x.strokeStyle = al(col, a); x.lineWidth = R * 0.085; P.cr.slice(0, n).forEach(function (l) { line(x, l, pt, R); }); x.shadowBlur = 0; x.strokeStyle = al("#ffe27a", a); x.lineWidth = R * 0.032; P.cr.slice(0, n).forEach(function (l) { line(x, l, pt, R); }); x.restore(); }
	function cap(x, O, R, col, dk, h) { var g = x.createLinearGradient(0, -R, 0, -R * (1 - h * 1.7)); g.addColorStop(0, col); g.addColorStop(1, dk); x.fillStyle = g; x.beginPath(); x.moveTo(-R * 1.2, -R * 1.2); x.lineTo(R * 1.2, -R * 1.2); x.lineTo(R * 1.2, -R * 0.62); for (var i = 12; i >= -12; i--) x.lineTo(i / 10 * R, -R * (1 - h) + (i * i / 100) * R * 0.34 + (i % 2 ? R * 0.075 : -R * 0.03)); x.closePath(); x.fill(); }
	function gem(x, X, Y, r, col, a) { x.save(); x.translate(X, Y); x.rotate(a); x.beginPath(); x.moveTo(0, -r); x.lineTo(r * 0.55, -r * 0.2); x.lineTo(r * 0.4, r * 0.8); x.lineTo(-r * 0.4, r * 0.8); x.lineTo(-r * 0.55, -r * 0.2); x.closePath(); x.fillStyle = col; x.fill(); x.beginPath(); x.moveTo(0, -r); x.lineTo(r * 0.55, -r * 0.2); x.lineTo(0, r * 0.1); x.closePath(); x.fillStyle = "rgba(255,255,255,0.6)"; x.fill(); x.beginPath(); x.moveTo(0, r * 0.1); x.lineTo(r * 0.55, -r * 0.2); x.lineTo(r * 0.4, r * 0.8); x.closePath(); x.fillStyle = "rgba(0,0,30,0.25)"; x.fill(); x.restore(); }

	/* a boss has a face that looks at the player; it gets angrier as its number goes down */
	function face(x, X, Y, R, look, mad, hurt, t) {
		x.save(); x.translate(X, Y); x.lineCap = "round"; x.lineJoin = "round"; var i, bl = (t % 210) < 7 ? 0.12 : 1;
		for (i = -1; i < 2; i += 2) {
			x.save(); x.translate(i * R * 0.34, -R * 0.27); x.beginPath(); x.ellipse(0, 0, R * 0.2, R * (hurt ? 0.1 : 0.23) * bl, 0, 0, 7); x.fillStyle = "#fffdf2"; x.fill(); x.lineWidth = R * 0.045; x.strokeStyle = "#1a1020"; x.stroke();
			if (bl > 0.5 && !hurt) { x.beginPath(); x.arc(look * R * 0.09, R * 0.07, R * 0.105, 0, 7); x.fillStyle = mad > 0.5 ? "#d3202a" : "#2b1a2e"; x.fill(); x.beginPath(); x.arc(look * R * 0.09 - R * 0.035, R * 0.03, R * 0.035, 0, 7); x.fillStyle = "#fff"; x.fill(); }
			x.beginPath(); x.moveTo(-i * R * 0.24, -R * (0.17 - mad * 0.05)); x.lineTo(i * R * 0.24, -R * (0.3 + mad * 0.1)); x.lineWidth = R * 0.1; x.strokeStyle = "#1a1020"; x.stroke(); x.restore();
		}
		x.beginPath(); x.moveTo(-R * 0.38, R * 0.44); x.quadraticCurveTo(0, R * (0.3 + 0.36 * (1 - mad)), R * 0.38, R * 0.44); x.quadraticCurveTo(R * 0.1, R * (0.66 + mad * 0.12), -R * 0.38, R * 0.44); x.fillStyle = "#3b1220"; x.fill(); x.lineWidth = R * 0.045; x.strokeStyle = "#1a1020"; x.stroke();
		x.fillStyle = "#fffdf2"; for (i = -1; i < 2; i++) { x.beginPath(); x.moveTo(i * R * 0.19 - R * 0.06, R * (0.435 - 0.03 * Math.abs(i) + 0.05)); x.lineTo(i * R * 0.19 + R * 0.06, R * (0.435 - 0.03 * Math.abs(i) + 0.05)); x.lineTo(i * R * 0.19, R * 0.59); x.closePath(); x.fill(); }
		x.restore();
	}

	/* ---------- a place: drawn once for the size of the picture. m = {w, h, s (pixels a unit), x0, y0, W, gy} ---------- */
	function place(id, m) {
		var p = W[id], c = cvs(m.w, m.h), x = c.getContext("2d"), r = rng(L.hash(id)), gy = m.y0 + m.gy * m.s, g, i, k, u = Math.max(m.s, m.h / 190), X, Y;
		g = x.createLinearGradient(0, 0, 0, gy); g.addColorStop(0, p.sky[0]); g.addColorStop(1, p.sky[1]); x.fillStyle = g; x.fillRect(0, 0, m.w, m.h);
		function glow(X, Y, R, col, a) { var q = x.createRadialGradient(X, Y, 0, X, Y, R); q.addColorStop(0, al(col, a)); q.addColorStop(1, al(col, 0)); x.fillStyle = q; x.fillRect(X - R, Y - R, 2 * R, 2 * R); }
		if (id === "moon" || id === "cave") for (i = 0; i < 150; i++) { x.fillStyle = "rgba(255,255,255," + (0.15 + r() * 0.6) + ")"; k = u * (0.12 + r() * r() * 0.42); if (id === "cave") { k *= 0.8; x.fillStyle = "rgba(200,150,255," + r() * 0.35 + ")"; } x.beginPath(); x.arc(r() * m.w, r() * gy, k, 0, 7); x.fill(); }
		if (id === "quarry" || id === "frost") { glow(m.w * 0.78, gy * 0.2, u * 46, "#fffbe0", 0.95); for (i = 0; i < 6; i++) cloud(x, r() * m.w, gy * (0.08 + r() * 0.4), u * (6 + r() * 8), id === "frost" ? 0.55 : 0.8); }
		if (id === "canyon") { glow(m.w * 0.5, gy * 0.62, u * 70, "#fff3c0", 0.9); x.fillStyle = "#fff6d6"; x.beginPath(); x.arc(m.w * 0.5, gy * 0.62, u * 11, 0, 7); x.fill(); }
		if (id === "volcano") { glow(m.w * 0.5, gy * 0.66, u * 80, "#ff7a2a", 0.8); }
		if (id === "moon") { X = m.w * 0.24; Y = gy * 0.26; k = u * 13; glow(X, Y, k * 2, "#7fc4ff", 0.5); g = x.createRadialGradient(X - k * 0.4, Y - k * 0.4, 0, X, Y, k); g.addColorStop(0, "#a6e2ff"); g.addColorStop(0.55, "#3a86dc"); g.addColorStop(1, "#0f2a66"); x.fillStyle = g; x.beginPath(); x.arc(X, Y, k, 0, 7); x.fill(); x.save(); x.clip(); x.fillStyle = "#58b36d"; [[-0.3, -0.2, 0.42], [0.35, 0.3, 0.35], [0.1, -0.7, 0.3], [-0.5, 0.55, 0.28]].forEach(function (q) { x.beginPath(); x.ellipse(X + q[0] * k, Y + q[1] * k, q[2] * k, q[2] * k * 0.6, q[0] * 2, 0, 7); x.fill(); }); x.fillStyle = "rgba(255,255,255,0.6)"; [[-0.1, 0.1, 0.6], [0.3, -0.35, 0.5]].forEach(function (q) { x.beginPath(); x.ellipse(X + q[0] * k, Y + q[1] * k, q[2] * k, k * 0.06, -0.2, 0, 7); x.fill(); }); x.restore(); }
		if (id === "cave") { for (i = 0; i < 5; i++) glow(r() * m.w, gy * (0.3 + r() * 0.6), u * (20 + r() * 26), i % 2 ? "#9a4dff" : "#39b9ff", 0.34); }
		/* three rows of hills */
		[["far", 0.62, 30], ["mid", 0.76, 22], ["near", 0.9, 13]].forEach(function (q, n) {
			var col = p[q[0]], by = gy * q[1] + gy * 0.02, amp = u * q[2], st = u * (id === "canyon" ? 17 : 9), pts = [], X = -st, last = r();
			while (X < m.w + st * 2) { var h = id === "canyon" ? (last = r() < 0.45 ? r() : last) : r(); pts.push([X, by - h * amp]); if (id === "canyon") { X += st * (0.5 + r() * 0.7); pts.push([X, by - h * amp + u * 0.6]); X += u * (1 + r() * 2); } else X += st * (0.7 + r() * 0.8); }
			if (id === "volcano" && n === 0) { X = m.w * 0.5; k = u * 44; pts = [[-5, by], [X - k * 1.15, by - u * 4], [X - k * 0.24, by - k * 1.05], [X - k * 0.1, by - k * 0.97], [X + k * 0.12, by - k * 0.99], [X + k * 0.25, by - k * 1.06], [X + k * 1.2, by - u * 3], [m.w + 5, by]]; }
			x.beginPath(); x.moveTo(-9, m.h); pts.forEach(function (t, i) { if (id === "quarry" || id === "moon") { if (!i) x.lineTo(t[0], t[1]); else { var o = pts[i - 1]; x.quadraticCurveTo(o[0], o[1], (o[0] + t[0]) / 2, (o[1] + t[1]) / 2); } } else x.lineTo(t[0], t[1]); }); x.lineTo(m.w + 9, m.h); x.closePath();
			g = x.createLinearGradient(0, by - amp, 0, by + amp * 0.8); g.addColorStop(0, lit(col, 0.1)); g.addColorStop(1, mix(col, p.sky[1], 0.35 - n * 0.1)); x.fillStyle = g; x.fill();
			if (!/quarry|moon/.test(id)) { x.save(); x.clip(); for (i = 1; i < pts.length - 1; i++) { if (pts[i][1] > pts[i - 1][1] || pts[i][1] > pts[i + 1][1]) continue; x.beginPath(); x.moveTo(pts[i][0], pts[i][1]); x.lineTo(pts[i + 1][0], pts[i + 1][1] + u); x.lineTo(pts[i + 1][0], m.h); x.lineTo(pts[i][0] + u * 3, m.h); x.closePath(); x.fillStyle = "rgba(10,5,40,0.1)"; x.fill(); if (id === "frost") { x.beginPath(); x.moveTo(pts[i][0], pts[i][1]); x.lineTo(pts[i][0] - u * 2.6, pts[i][1] + u * 4.5); x.lineTo(pts[i][0] - u * 0.6, pts[i][1] + u * 3.2); x.lineTo(pts[i][0] + u * 0.6, pts[i][1] + u * 5); x.lineTo(pts[i][0] + u * 2.8, pts[i][1] + u * 4); x.closePath(); x.fillStyle = "rgba(255,255,255,0.88)"; x.fill(); } } x.restore(); }
			if (id === "volcano" && n === 0) { X = m.w * 0.5; k = u * 44; x.save(); x.shadowColor = "#ff8a2a"; x.shadowBlur = u * 5; x.strokeStyle = "#ff7a2a"; x.lineWidth = u * 1.4; [[-0.02, -0.12, -0.3], [0.05, 0.16, 0.2]].forEach(function (q) { x.beginPath(); x.moveTo(X + q[0] * k, by - k * 0.98); x.quadraticCurveTo(X + q[1] * k, by - k * 0.6, X + q[2] * k, by - k * 0.1); x.stroke(); }); x.fillStyle = "#ffd36b"; x.beginPath(); x.ellipse(X, by - k * 0.98, k * 0.13, k * 0.025, 0, 0, 7); x.fill(); x.restore(); }
			if (id === "quarry" && n > 0) for (i = 0; i < m.w / u / 7; i++) tree(x, r() * m.w, by - amp * 0.42 + u * r() * 5, u * (2.4 + r() * 2.2) * (n === 2 ? 1.3 : 0.8), mix("#2f7a45", col, 0.3));
		});
		if (id === "cave") { for (i = 0; i < 16; i++) { X = r() * m.w; k = u * (5 + r() * 22); x.fillStyle = mix(p.near, "#000000", r() * 0.3); x.beginPath(); x.moveTo(X - k * 0.24, -2); x.lineTo(X + k * 0.24, -2); x.lineTo(X + k * 0.03, k); x.closePath(); x.fill(); } for (i = 0; i < 12; i++) { X = r() * m.w; for (var j = -1; j < 2; j++) gem(x, X + j * u * 2.6, gy - u * 2, u * (3 + r() * 4), ["#b46bff", "#5fc8ff", "#ff7bd0"][i % 3], j * 0.35); } }
		/* the walls at both sides of the arena */
		for (i = 0; i < 2; i++) { var wx = i ? m.x0 + m.W * m.s : m.x0, len = i ? m.w - wx : wx; if (len > 1) cliff(x, wx, i ? 1 : -1, len, gy, p, u, r); }
		/* the ground */
		g = x.createLinearGradient(0, gy, 0, Math.min(m.h, gy + u * 60)); g.addColorStop(0, p.g); g.addColorStop(1, p.deep); x.fillStyle = g; x.fillRect(0, gy, m.w, m.h - gy);
		for (i = 0; i < (m.h - gy) * m.w / (u * u) / 26; i++) { X = r() * m.w; Y = gy + u * 3 + r() * (m.h - gy); k = u * (0.5 + r() * r() * 3.2); x.fillStyle = r() < 0.5 ? al(lit(p.g, 0.22), 0.4) : "rgba(10,5,20,0.17)"; x.beginPath(); for (j = 0; j < 7; j++) { var a = j / 7 * 6.283, q = k * (0.75 + r() * 0.4); x[j ? "lineTo" : "moveTo"](X + Math.cos(a) * q * 1.25, Y + Math.sin(a) * q * 0.8); } x.closePath(); x.fill(); }
		x.fillStyle = "rgba(10,5,20,0.24)"; x.fillRect(0, gy + u * 1.8, m.w, u * 0.9); g = x.createLinearGradient(0, gy - u * 0.5, 0, gy + u * 2.2); g.addColorStop(0, lit(p.top, 0.28)); g.addColorStop(1, mix(p.top, p.g, 0.25)); x.fillStyle = g; x.beginPath(); x.moveTo(-5, gy); for (X = -5; X <= m.w + u * 3; X += u * 1.6) x.lineTo(X, gy + (Math.round(X / u / 1.6) % 2 ? u * 2.5 : u * 1.7)); x.lineTo(m.w + 5, gy); x.closePath(); x.fill();
		if (id === "quarry") for (i = 0; i < m.w / u / 1.7; i++) { X = r() * m.w; x.strokeStyle = r() < 0.5 ? "#5fa845" : "#93d66c"; x.lineWidth = u * 0.3; x.beginPath(); x.moveTo(X, gy + u * 0.5); x.lineTo(X + (r() - 0.5) * u * 1.4, gy - u * (0.7 + r() * 1.3)); x.stroke(); }
		/* rails for the cart */
		for (X = m.x0; X < m.x0 + m.W * m.s; X += u * 4.4) { x.fillStyle = "#6e4a2c"; x.fillRect(X, gy - u * 0.05, u * 2, u * 1.05); x.fillStyle = "rgba(255,255,255,0.18)"; x.fillRect(X, gy - u * 0.05, u * 2, u * 0.25); }
		x.fillStyle = "#59647a"; x.fillRect(m.x0, gy - u * 0.55, m.W * m.s, u * 0.62); x.fillStyle = "#c8d3e4"; x.fillRect(m.x0, gy - u * 0.55, m.W * m.s, u * 0.2);
		g = x.createRadialGradient(m.w / 2, m.h * 0.46, Math.min(m.w, m.h) * 0.35, m.w / 2, m.h * 0.46, Math.max(m.w, m.h) * 0.75); g.addColorStop(0, "rgba(5,0,30,0)"); g.addColorStop(1, "rgba(5,0,30,0.34)"); x.fillStyle = g; x.fillRect(0, 0, m.w, m.h);
		return c;
	}
	function cloud(x, X, Y, s, a) { x.fillStyle = "rgba(255,255,255," + a + ")"; [[0, 0, 1], [-1, 0.25, 0.7], [1, 0.22, 0.75], [-1.7, 0.45, 0.4], [1.8, 0.45, 0.42]].forEach(function (q) { x.beginPath(); x.arc(X + q[0] * s * 0.8, Y + q[1] * s * 0.7, q[2] * s * 0.62, 0, 7); x.fill(); }); }
	function tree(x, X, Y, s, col) { x.fillStyle = "#5a3d28"; x.fillRect(X - s * 0.12, Y - s * 0.4, s * 0.24, s * 0.7); for (var i = 0; i < 3; i++) { x.fillStyle = lit(col, i * 0.07); x.beginPath(); x.moveTo(X, Y - s * (1.3 + i * 0.55)); x.lineTo(X + s * (0.75 - i * 0.16), Y - s * (0.2 + i * 0.52)); x.lineTo(X - s * (0.75 - i * 0.16), Y - s * (0.2 + i * 0.52)); x.closePath(); x.fill(); } }
	function cliff(x, X, d, len, gy, p, u, r) {
		var Y, pts = [], b = p.wall; for (Y = -u * 3; Y < gy + u * 8; Y += u * (7 + r() * 6)) pts.push([X + d * u * r() * 2.4, Y]); pts.push([X, gy + u * 8]);
		x.save(); x.beginPath(); x.moveTo(X + d * (len + 5), -9); pts.forEach(function (q) { x.lineTo(q[0], q[1]); }); x.lineTo(X + d * (len + 5), gy + u * 8); x.closePath(); var g = x.createLinearGradient(X, 0, X + d * Math.max(len, u * 20), 0); g.addColorStop(0, lit(b, 0.12)); g.addColorStop(1, lit(b, -0.5)); x.fillStyle = g; x.fill(); x.clip();
		for (var i = 0; i < pts.length - 1; i++) { var k = d * u * (4 + r() * 7), e = pts[i], f = pts[i + 1], o = 0; for (; o < 5 && Math.abs(k * o) < len + u * 12; o++) { x.fillStyle = r() < 0.5 ? al(lit(b, 0.45), 0.2 - o * 0.025) : "rgba(8,3,26,0.16)"; x.beginPath(); x.moveTo(e[0] + k * o, e[1] + u * r() * 4); x.lineTo(e[0] + k * (o + 1), e[1] + u * (r() * 6 - 2)); x.lineTo(f[0] + k * (o + 0.8), f[1] - u * r() * 2); x.lineTo(f[0] + k * o, f[1]); x.closePath(); x.fill(); } }
		x.restore(); x.strokeStyle = al(lit(b, 0.55), 0.5); x.lineWidth = u * 0.4; x.beginPath(); pts.forEach(function (q, i) { x[i ? "lineTo" : "moveTo"](q[0] + d * u * 0.2, q[1]); }); x.stroke();
	}

	/* ---------- the cart ---------- */
	var CARTS = [
		{ id: "ember", name: "Ember", c: "#e8553d", t: "#ffd166", need: 0 }, { id: "ocean", name: "Ocean", c: "#2b7fd4", t: "#c6f0ff", need: 6 }, { id: "mint", name: "Mint", c: "#22a883", t: "#fdf3c4", need: 15 }, { id: "berry", name: "Berry", c: "#b23a8c", t: "#ffc9ea", need: 30 },
		{ id: "panda", name: "Panda", c: "#f2f2f5", t: "#2b2b35", need: 50 }, { id: "tiger", name: "Tiger", c: "#f2912b", t: "#3a2418", need: 75, str: 1 }, { id: "night", name: "Night", c: "#33355c", t: "#8ef0ff", need: 105, gl: 1 }, { id: "gold", name: "Gold", c: "#e6ad27", t: "#fff3b0", need: 150, gl: 1 }];
	/* x, gy in pixels, s = pixels a unit, o = {cart, bar, rider (picture), roll, kick, tilt, flash} */
	function cart(x, X, gy, s, o) {
		var P = CARTS[o.cart] || CARTS[0], i, g, n = o.bar || 1; x.save(); x.translate(X, gy - s * 0.5); x.scale(s, s); x.lineJoin = x.lineCap = "round";
		x.fillStyle = "rgba(0,0,20,0.28)"; x.beginPath(); x.ellipse(0, 0.5, 8.6, 1, 0, 0, 7); x.fill(); x.rotate(o.tilt || 0);
		if (o.rider) x.drawImage(o.rider, -9.6, -17.7, 12, 12); else robot(x, P);
		/* barrels */
		for (i = 0; i < n; i++) { var bx = (i - (n - 1) / 2) * 2.6, k = o.kick || 0; x.save(); x.translate(bx, k * 0.8); g = x.createLinearGradient(-1.5, 0, 1.5, 0); g.addColorStop(0, "#6d7890"); g.addColorStop(0.35, "#e3eaf5"); g.addColorStop(1, "#434b60"); x.fillStyle = g; x.strokeStyle = "#20263a"; x.lineWidth = 0.35; rr(x, -1.2, -12.6, 2.4, 9, 0.5); x.fill(); x.stroke(); x.fillStyle = P.t; rr(x, -1.55, -13.1, 3.1, 1.7, 0.5); x.fill(); x.stroke(); x.restore(); }
		/* the tub */
		x.beginPath(); x.moveTo(-7.4, -7.2); x.lineTo(7.4, -7.2); x.lineTo(6.2, -1.9); x.lineTo(-6.2, -1.9); x.closePath(); g = x.createLinearGradient(0, -7.2, 0, -1.9); g.addColorStop(0, lit(P.c, 0.26)); g.addColorStop(0.45, P.c); g.addColorStop(1, lit(P.c, -0.36)); x.fillStyle = g; x.fill(); x.save(); x.clip();
		if (P.str) { x.fillStyle = P.t; for (i = -3; i < 4; i++) { x.beginPath(); x.moveTo(i * 2.4 - 0.6, -7.3); x.lineTo(i * 2.4 + 0.7, -7.3); x.lineTo(i * 2.4 + 0.1, -3.6); x.closePath(); x.fill(); } } x.fillStyle = "rgba(255,255,255,0.2)"; x.fillRect(-8, -7.2, 5, 6); x.restore(); x.strokeStyle = "#20152a"; x.lineWidth = 0.42; x.stroke();
		if (P.gl) { x.shadowColor = P.t; x.shadowBlur = s * 1.3; } x.fillStyle = P.t; rr(x, -8, -8, 16, 1.7, 0.7); x.fill(); x.shadowBlur = 0; x.stroke();
		x.beginPath(); for (i = 0; i < 10; i++) { var a = i / 10 * 2 * PI - PI / 2, r = i % 2 ? 0.75 : 1.6; x.lineTo(Math.cos(a) * r, -4.3 + Math.sin(a) * r); } x.closePath(); x.fillStyle = P.t; x.fill();
		for (i = -1; i < 2; i += 2) { x.save(); x.translate(i * 4.1, -1.6); x.rotate((o.roll || 0) / 1.75); x.beginPath(); x.arc(0, 0, 1.95, 0, 7); x.fillStyle = "#2a2f40"; x.fill(); x.lineWidth = 0.4; x.strokeStyle = "#0f121d"; x.stroke(); x.beginPath(); x.arc(0, 0, 1.2, 0, 7); x.fillStyle = "#aab6ca"; x.fill(); x.strokeStyle = "#59647a"; x.lineWidth = 0.42; for (a = 0; a < 3; a++) { x.rotate(PI / 3); x.beginPath(); x.moveTo(-1.2, 0); x.lineTo(1.2, 0); x.stroke(); } x.restore(); }
		x.restore();
	}
	function rr(x, X, Y, w, h, r) { x.beginPath(); if (x.roundRect) x.roundRect(X, Y, w, h, r); else x.rect(X, Y, w, h); }
	function robot(x, P) { x.save(); x.translate(-3.7, -11.4); x.lineWidth = 0.35; x.strokeStyle = "#20263a"; x.fillStyle = "#8896ad"; rr(x, -2.6, 1.6, 5.2, 3.6, 0.9); x.fill(); x.stroke(); var g = x.createLinearGradient(-3, -4, 3, 2); g.addColorStop(0, "#f4f8ff"); g.addColorStop(1, "#9fb0c8"); x.fillStyle = g; rr(x, -3.5, -3.6, 7, 5.6, 1.8); x.fill(); x.stroke(); x.fillStyle = "#18233c"; rr(x, -2.7, -2.6, 5.4, 3.3, 1.2); x.fill(); x.fillStyle = "#6ff3ff"; x.beginPath(); x.arc(-1.2, -1.1, 0.62, 0, 7); x.arc(1.2, -1.1, 0.62, 0, 7); x.fill(); x.beginPath(); x.moveTo(0, -3.6); x.lineTo(0, -5); x.stroke(); x.fillStyle = P.c; x.beginPath(); x.arc(0, -5.3, 0.75, 0, 7); x.fill(); x.restore(); }

	/* ---------- small things, kept as pictures ---------- */
	var small = {};
	function item(k, px) {
		px = Math.max(8, Math.round(px)); var key = k + "|" + px; if (small[key]) return small[key]; var c = cvs(px * 2), x = c.getContext("2d"), g, i, a; x.translate(px, px); x.scale(px / 10, px / 10); x.lineJoin = x.lineCap = "round";
		if (k === "coin") { x.beginPath(); x.arc(0, 0, 8.6, 0, 7); g = x.createLinearGradient(-6, -8, 6, 8); g.addColorStop(0, "#fff0a0"); g.addColorStop(0.5, "#ffc62e"); g.addColorStop(1, "#d98a0c"); x.fillStyle = g; x.fill(); x.lineWidth = 1.2; x.strokeStyle = "#8a5200"; x.stroke(); x.beginPath(); x.arc(0, 0, 5.9, 0, 7); x.strokeStyle = "rgba(150,90,0,0.55)"; x.lineWidth = 0.9; x.stroke(); x.beginPath(); for (i = 0; i < 10; i++) { a = i / 10 * 2 * PI - PI / 2; x.lineTo(Math.cos(a) * (i % 2 ? 1.7 : 4), Math.sin(a) * (i % 2 ? 1.7 : 4)); } x.closePath(); x.fillStyle = "#fff6c8"; x.fill(); }
		else if (k === "shot" || k === "bigshot") { g = x.createRadialGradient(0, 0, 0, 0, 0, 9); var h = k === "shot" ? "#ffcf3a" : "#ff5fa8"; g.addColorStop(0, "#ffffff"); g.addColorStop(0.35, h); g.addColorStop(1, al(h, 0)); x.fillStyle = g; x.fillRect(-9, -9, 18, 18); x.beginPath(); x.ellipse(0, 0, 2.7, 5.2, 0, 0, 7); x.fillStyle = "#fffbe8"; x.fill(); }
		else { var C = { rapid: "#ff8a1f", wide: "#20a4f3", big: "#e23e8c", slow: "#7a6cff", shield: "#1fb8a6", heart: "#e5304f" }[k]; x.beginPath(); x.arc(0, 0, 8.8, 0, 7); g = x.createRadialGradient(-3, -4, 1, 0, 0, 9); g.addColorStop(0, lit(C, 0.5)); g.addColorStop(1, C); x.fillStyle = g; x.fill(); x.lineWidth = 1.3; x.strokeStyle = "#ffffff"; x.stroke(); x.fillStyle = x.strokeStyle = "#ffffff"; x.lineWidth = 1.7;
			if (k === "rapid") { x.beginPath(); x.moveTo(1.4, -6); x.lineTo(-3.8, 1); x.lineTo(-0.4, 1); x.lineTo(-1.6, 6); x.lineTo(4, -1.4); x.lineTo(0.6, -1.4); x.closePath(); x.fill(); }
			if (k === "wide") for (i = -1; i < 2; i++) { x.beginPath(); x.moveTo(i * 0.8, 5); x.lineTo(i * 4.2, -3.6); x.stroke(); x.beginPath(); x.arc(i * 4.2, -3.8, 1.3, 0, 7); x.fill(); }
			if (k === "big") { x.beginPath(); x.arc(0, 0, 4.4, 0, 7); x.fill(); x.fillStyle = C; x.font = "bold 6px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("×2", 0, 0.4); }
			if (k === "slow") { x.beginPath(); x.arc(0, 0, 5, 0, 7); x.stroke(); x.beginPath(); x.moveTo(0, -3); x.lineTo(0, 0); x.lineTo(2.4, 1.4); x.stroke(); }
			if (k === "shield") { x.beginPath(); x.arc(0, 0, 4.9, 0, 7); x.stroke(); x.beginPath(); x.arc(0, 0, 2.9, 3.4, 4.6); x.stroke(); }
			if (k === "heart") heart(x, 0, 0.4, 4.6); }
		return (small[key] = c);
	}
	function heart(x, X, Y, r) { x.beginPath(); x.moveTo(X, Y + r); x.bezierCurveTo(X - r * 1.7, Y - r * 0.15, X - r * 0.75, Y - r * 1.35, X, Y - r * 0.4); x.bezierCurveTo(X + r * 0.75, Y - r * 1.35, X + r * 1.7, Y - r * 0.15, X, Y + r); x.closePath(); x.fill(); }
	function flame(x, X, gy, s, t, k) { for (var i = -2; i < 3; i++) { var h = s * (5 - Math.abs(i) * 1.1) * k * (0.8 + 0.28 * Math.sin(t * 0.31 + i * 1.9)), w = s * 1.5, u = X + i * s * 1.9; [["#ff5a1f", 1], ["#ffb02e", 0.62], ["#fff2a8", 0.3]].forEach(function (q) { x.fillStyle = q[0]; x.beginPath(); x.moveTo(u - w * q[1], gy); x.quadraticCurveTo(u - w * q[1], gy - h * q[1] * 0.5, u + Math.sin(t * 0.2 + i) * s * 0.4, gy - h * q[1]); x.quadraticCurveTo(u + w * q[1], gy - h * q[1] * 0.5, u + w * q[1], gy); x.closePath(); x.fill(); }); } }
	window.MESRockArt = { rock: rock, face: face, place: place, cart: cart, CARTS: CARTS, item: item, heart: heart, flame: flame, WORLD: W, pal: pal, mix: mix, lit: lit, al: al, cvs: cvs, rr: rr, forget: function () { kept.clear(); } };
})();

/* MES Rock Rumble sounds (window.MESRockSound): made with Web Audio, no files. fx(name, x) */
(function () {
	"use strict";
	var ac = null, out = null, noise = null, vol = 0.7, last = {};
	function on() {
		if (!ac) { var A = window.AudioContext || window.webkitAudioContext; if (!A) return null; try { ac = new A({ latencyHint: "interactive" }); } catch (e) { return null; } var c = ac.createDynamicsCompressor(); c.threshold.value = -16; c.ratio.value = 6; out = ac.createGain(); out.gain.value = vol; out.connect(c); c.connect(ac.destination); noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); var d = noise.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
		if (ac.state !== "running") ac.resume(); return ac;
	}
	function tone(ty, f, f2, v, d, w) { var t = ac.currentTime + (w || 0), o = ac.createOscillator(), g = ac.createGain(); o.type = ty; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.03); }
	function hiss(ty, f, f2, q, v, d, w) { var t = ac.currentTime + (w || 0), s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; b.type = ty; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(b); b.connect(g); g.connect(out); s.start(t, Math.random() * 0.8, d + 0.05); }
	var gap = { fire: 0.09, hit: 0.05, thud: 0.07, coin: 0.035, break: 0.03 };
	var F = {
		fire: function () { hiss("bandpass", 1500, 700, 1.2, 0.1, 0.05); tone("triangle", 420, 190, 0.07, 0.06); },
		hit: function (k) { if (k === 3) tone("square", 1700 + Math.random() * 300, 1500, 0.035, 0.06); else hiss("bandpass", 2600 + Math.random() * 900, 0, 2.5, 0.12, 0.03); },
		thud: function (s) { tone("sine", 105 - s * 14, 42, 0.16 + s * 0.11, 0.17 + s * 0.04); hiss("lowpass", 420, 120, 0.8, 0.12 + s * 0.06, 0.12); },
		break: function (s) { var i; for (i = 0; i < 3 + s; i++) hiss("bandpass", 700 + Math.random() * 1900 - s * 90, 0, 1.4, 0.34 - i * 0.03, 0.05 + Math.random() * 0.06, i * 0.022); tone("sine", 190 - s * 26, 55, 0.4, 0.2); },
		ice: function () { [2100, 2650, 3170, 3960].forEach(function (f, i) { tone("sine", f, 0, 0.07, 0.35, i * 0.035); }); hiss("highpass", 5200, 0, 0.7, 0.12, 0.3); },
		boom: function () { tone("sine", 130, 28, 0.95, 0.55); hiss("lowpass", 1900, 90, 0.7, 0.85, 0.5); },
		coin: function () { var c = Math.random() * 60; tone("square", 990 + c, 0, 0.045, 0.05); tone("square", 1480 + c, 0, 0.045, 0.13, 0.045); },
		pow: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone("triangle", f, 0, 0.2, 0.17, i * 0.055); }); },
		grow: function () { [392, 587, 880].forEach(function (f, i) { tone("sawtooth", f, f * 1.04, 0.08, 0.2, i * 0.07); }); },
		ouch: function () { tone("sawtooth", 330, 78, 0.28, 0.35); hiss("lowpass", 1300, 200, 0.7, 0.5, 0.22); },
		pop: function () { tone("sine", 480, 1500, 0.35, 0.1); hiss("highpass", 2600, 0, 0.6, 0.2, 0.09); },
		boss: function () { tone("sawtooth", 82, 55, 0.32, 0.8); tone("sawtooth", 87, 58, 0.26, 0.8); hiss("lowpass", 260, 110, 1, 0.6, 0.9); },
		angry: function () { tone("sawtooth", 150, 62, 0.34, 0.45); hiss("bandpass", 420, 180, 2, 0.4, 0.4); },
		won: function () { [523, 659, 784, 1047, 1319].forEach(function (f, i) { tone("triangle", f, 0, 0.26, 0.42, i * 0.1); tone("sine", f * 2, 0, 0.08, 0.3, i * 0.1); }); },
		over: function () { [440, 370, 311, 233].forEach(function (f, i) { tone("triangle", f, f * 0.96, 0.25, 0.4, i * 0.17); }); },
		star: function (n) { tone("triangle", 660 * (1 + (n || 0) * 0.25), 0, 0.28, 0.4); tone("sine", 1320 * (1 + (n || 0) * 0.25), 0, 0.12, 0.5); },
		buy: function () { tone("square", 330, 660, 0.08, 0.1); [880, 1175].forEach(function (f, i) { tone("triangle", f, 0, 0.18, 0.2, 0.08 + i * 0.07); }); },
		tap: function () { tone("sine", 620, 820, 0.12, 0.05); } };
	window.MESRockSound = { volume: function (v) { vol = v; if (out) out.gain.value = v; }, wake: function () { if (vol) on(); }, fx: function (n, x) { if (!vol || !F[n] || !on() || ac.state !== "running") return; var t = ac.currentTime; if (gap[n] && t - (last[n] || -1) < gap[n]) return; last[n] = t; F[n](x || 0); } };
})();

/* MES Rock Rumble page (mes.fm/rock-rumble). Rules: lib.js (MESRock), drawing: art.js, sound: sound.js, Hive + save copies: main_js/game-kit.js,
   people in the cart: main_js/avatar-kit.js (read only). Kept in localStorage "mes-rockrumble:v1". Debug: window.MESRockDebug. */
(function () {
	"use strict";
	var L = window.MESRock, A = window.MESRockArt, N = window.MESRockSound, GK = window.MESGameKit, root = document.getElementById("rk"); if (!L || !A || !N || !GK || !root) return;
	var $ = function (id) { return document.getElementById(id); }, esc = GK.esc, num = GK.num, view = $("rk-view"), stage = $("rk-stage"), cv = $("rk-cv"), cx = cv.getContext("2d"), ov = $("rk-ov"), KEY = "mes-rockrumble:v1", SITE = "https://mes.fm/rock-rumble";
	function el(t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; }
	function btn(h, fn, c) { var b = el("button", "rk-b" + (c ? " " + c : ""), h); b.type = "button"; b.onclick = function () { N.fx("tap"); fn(b); }; return b; }
	var toastT; function toast(m) { var t = $("rk-toast"); (document.fullscreenElement || (view.classList.contains("mes-pfill") ? view : root)).appendChild(t); t.textContent = m; t.classList.add("tu-toast--show"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 3200); }
	function today() { return new Date().toISOString().slice(0, 10); }

	/* ---------- what is kept ---------- */
	var S, bk = null, bkT = 0;
	function int(v, lo, hi, d) { v = Math.floor(+v); return v >= lo && v <= hi ? v : d; }
	function clean(o) {
		o = o && typeof o === "object" ? o : {}; var q = { v: 1, coins: int(o.coins, 0, 1e9, 0), up: {}, st: [], best: {}, day: {}, cart: int(o.cart, 0, A.CARTS.length - 1, 0), rider: typeof o.rider === "string" ? o.rider.slice(0, 1500) : "", vol: o.vol >= 0 && o.vol <= 1 ? +o.vol : 0.7, snd: o.snd === 0 ? 0 : 1, calm: o.calm ? 1 : 0, speed: o.speed >= 0.6 && o.speed <= 2.5 ? +o.speed : 1.2, seen: int(o.seen, 0, 255, 0), n: int(o.n, 0, 1e9, 0) }, i;
		L.UP.forEach(function (u) { q.up[u.id] = int(o.up && o.up[u.id], 0, u.max, 0); }); for (i = 0; i < L.LEVELS; i++) q.st.push(int(o.st && o.st[i], 0, 3, 0));
		for (i = 1; i < L.LEVELS; i++) if (!q.st[i - 1]) q.st[i] = 0; ["e0", "e1"].forEach(function (k) { q.best[k] = int(o.best && o.best[k], 0, 1e12, 0); });
		if (o.day && o.day.d === today()) q.day = { d: today(), s0: int(o.day.s0, 0, 1e12, 0), s1: int(o.day.s1, 0, 1e12, 0) }; if (q.cart && A.CARTS[q.cart].need > stars(q)) q.cart = 0; return q;
	}
	function stars(q) { return (q || S).st.reduce(function (a, b) { return a + b; }, 0); }
	function next() { for (var i = 0; i < L.LEVELS; i++) if (!S.st[i]) return i + 1; return L.LEVELS; }
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { if (!save.told) { save.told = 1; toast("This browser does not keep the game. Use Save in the menu to put it in a file."); } } if (bk && Date.now() - bkT > 20000) { bkT = Date.now(); bk.changed(); } }
	try { S = clean(JSON.parse(localStorage.getItem(KEY))); } catch (e) { S = clean(null); }
	N.volume(S.snd ? S.vol : 0);

	/* ---------- who rides: people from the avatar page, a pasted code, or one of ours ---------- */
	var OURS = [["juno", "Juno", { g: "f", hair: "pigtails", hairC: "#8a3b1e", skin: "#f0c09a", top: "hoodie", topC: "#ff8a3d", hat: "none", glasses: "round", age: "kid" }], ["milo", "Milo", { g: "m", hair: "short", hairC: "#2b2220", skin: "#8d5a3b", top: "tee", topC: "#2f9e6d", hat: "cap", hatC: "#ffd166", age: "kid" }], ["bea", "Bea", { g: "f", hair: "curly", hairC: "#1f1a1a", skin: "#6b4028", top: "sweater", topC: "#7a5cff", hat: "none", age: "teen" }], ["gus", "Gus", { g: "m", hair: "short", hairC: "#d9d4cc", skin: "#f2c6a4", top: "shirt", topC: "#b5472a", hat: "cowboy", hatC: "#8a5a33", beard: "full", beardC: "#d9d4cc", age: "old" }]];
	var riderPic = null, kitOn = false, pics = {};
	function people() { var l = []; if (!window.MESAvatar) return l; try { var a = MESAvatar.current(), m = MESAvatar.list() || []; if (a && !m.length) m = [a]; m.slice(0, 40).forEach(function (p) { l.push({ id: "c:" + MESAvatar.encode(p), name: p.name || "My person", av: p }); }); } catch (e) { /* the avatar page's data is not readable */ } return l; }
	function ours(id) { var o = OURS.filter(function (q) { return q[0] === id; })[0]; return o && window.MESAvatar ? MESAvatar.normalize(o[2]) : null; }
	function whoIs(id) { if (!window.MESAvatar || id === "robot") return null; try { if (/^c:/.test(id)) return MESAvatar.decode(id.slice(2)); if (id) return ours(id); return MESAvatar.current() || (MESAvatar.list() || [])[0] || ours("juno"); } catch (e) { return null; } }
	function picture(id, av, px) { var k = id + "|" + px; if (pics[k]) return pics[k]; if (!av) return null; var c = A.cvs(px); try { MESAvatar.draw(c.getContext("2d"), av, 0, 0, px, { crop: "bust" }); } catch (e) { return null; } return (pics[k] = c); }
	function setRider() { riderPic = picture(S.rider || "auto", whoIs(S.rider), 256); }
	(function () { function go() { kitOn = !!window.MESAvatar; setTimeout(function () { setRider(); draw(); }, 0); } if (window.MESAvatar) return go(); var s = document.createElement("script"); s.src = "/main_js/avatar-kit.js?v=3"; s.async = true; s.onload = go; document.head.appendChild(s); })();
	window.addEventListener("storage", function (e) { if (e.key === "mes-avatar:v1" && !S.rider) { pics = {}; setRider(); } });

	/* ---------- the picture ---------- */
	var D = 1, m = null, bg = null, bgKey = "", world = L.WORLDS[Math.floor((next() - 1) / 10)].id, shape = 0, g = null, inp = "", paused = false, playing = false, roll = 0, kick = 0, tilt = 0, shake = 0, bits = [], txt = [], alpha = 0, frame = 0, demo = null;

	function layout() {
		var w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; D = Math.min(window.devicePixelRatio || 1, 2.5); if (w * h * D * D > 5.5e6) D = Math.sqrt(5.5e6 / w / h);
		var W = Math.round(w * D), H = Math.round(h * D); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
		stage.classList.toggle("is-low", h < 470); if (!g || !playing) shape = w / h > 1.12 ? 1 : 0; if (!playing) attract();
		var q = L.SHAPES[g ? g.shape : shape], s = Math.min(W / q.W, H * (h > w * 1.25 ? 0.99 : 1) / q.H), under = Math.max((q.H - q.gy) * s, Math.min(H * 0.2, H - q.gy * s)); m = { w: W, h: H, s: s, W: q.W, H: q.H, gy: q.gy, x0: (W - q.W * s) / 2, y0: H - under - q.gy * s }; back(); draw();
	}
	function back() { var k = [world, m.w, m.h, m.W].join(); if (k === bgKey) return; bgKey = k; bg = A.place(world, m); }
	/* behind the menu a computer player plays by itself */
	function attract() { if (g && demo && g.shape === shape && !g.over && !g.won) return; demo = 1; g = L.make({ mode: "l", lv: Math.min(L.LEVELS, L.WORLDS.map(function (w) { return w.id; }).indexOf(world) * 10 + 8), shape: shape, up: { dmg: 4 + 8 * L.WORLDS.map(function (w) { return w.id; }).indexOf(world), rate: 6, hp: 3 } }); bits = []; txt = []; }

	var R = Math.random;
	function chunk(x, y, r, k, n) { if (S.calm) n = Math.ceil(n / 3); var col = A.pal(k, world); for (var i = 0; i < n && bits.length < 260; i++) { var a = R() * 6.283, v = 0.25 + R() * 0.95; bits.push({ x: x + Math.cos(a) * r * 0.5, y: y + Math.sin(a) * r * 0.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.4, r: r * (0.1 + R() * 0.17), a: R() * 6, va: (R() - 0.5) * 0.3, t: 0, T: 38 + R() * 26, c: A.lit(col, (R() - 0.5) * 0.7), k: 0 }); } for (i = 0; i < n / 2; i++) bits.push({ x: x + (R() - 0.5) * r, y: y + (R() - 0.5) * r, vx: (R() - 0.5) * 0.4, vy: -R() * 0.25, r: r * (0.4 + R() * 0.45), t: 0, T: 24 + R() * 20, c: A.lit(col, 0.45), k: 1 }); }
	function pop(x, y, t, c, big) { txt.push({ x: x, y: y, t: 0, s: t, c: c, b: big ? 1 : 0 }); }
	function events() {
		var i, e, f = 0; for (i = 0; i < g.ev.length; i++) { e = g.ev[i]; var q = playing;
			if (e.e === "fire") { kick = 1; f = 1; } else if (e.e === "hit") { if (R() < 0.6) bits.push({ x: e.x, y: e.y, vx: (R() - 0.5) * 0.9, vy: 0.2 + R() * 0.5, r: 0.45 + R() * 0.4, t: 0, T: 12, c: e.k === 3 ? "#fff4c2" : e.k === 1 ? "#d9f6ff" : "#ffe3a1", k: 2 }); if (q) N.fx("hit", e.k); }
			else if (e.e === "break") { chunk(e.x, e.y, e.r, e.k === 7 ? 0 : e.k, e.k === 7 ? 34 : 7 + e.s * 4); if (e.s > 1) shake = Math.max(shake, 0.5 + e.s * 0.35); if (q) N.fx(e.k === 1 ? "ice" : "break", e.s); if (e.k === 1) for (var j = 0; j < 12; j++) bits.push({ x: e.x, y: e.y, vx: (R() - 0.5) * 1.5, vy: (R() - 0.5) * 1.5, r: 2 + R() * 3, t: 0, T: 34, c: "#c9f1ff", k: 1 }); }
			else if (e.e === "boom") { shake = 2.4; bits.push({ x: e.x, y: e.y, vx: 0, vy: 0, r: e.r, t: 0, T: 18, c: "#ffd36b", k: 3 }); if (q) N.fx("boom"); } else if (e.e === "thud") { if (e.s > 1) { shake = Math.max(shake, e.s * 0.16); for (j = 0; j < 4; j++) bits.push({ x: e.x + (R() - 0.5) * 8, y: g.gy - 0.6, vx: (R() - 0.5) * 0.7, vy: -R() * 0.2, r: 0.9 + R() * 1.5, t: 0, T: 20, c: A.lit(A.WORLD[world].g, 0.4), k: 1 }); } if (q) N.fx("thud", e.s); }
			else if (e.e === "coin") { if (q) N.fx("coin"); } else if (e.e === "pow") { pop(g.x, g.gy - 26, L.POW[e.k].name + "!", "#ffffff", 1); if (q) N.fx("pow"); }
			else if (e.e === "grow") { pop(g.x, g.gy - 26, g.gl === 8 || g.gl === 20 ? "One more barrel!" : "Stronger!", "#ffe27a", 1); if (q) N.fx("grow"); } else if (e.e === "ouch") { shake = 2.6; chunk(g.x, g.gy - 6, 6, 5, 8); if (q) { N.fx("ouch"); try { if (navigator.vibrate) navigator.vibrate(60); } catch (x) { /* none */ } } } else if (e.e === "pop") { if (q) N.fx("pop"); }
			else if (e.e === "boss") { if (q) { N.fx("boss"); say(g.mode === "l" ? L.BOSSES[Math.floor((g.lv - 1) / 10)] : "Here comes a big one"); } } else if (e.e === "angry") { shake = 1.5; if (q) N.fx("angry"); }
		} if (f && playing) N.fx("fire"); g.ev.length = 0;
	}
	function fxStep() {
		var i, b; roll += g.vx; kick *= 0.72; tilt += (Math.max(-1, Math.min(1, g.vx / 2)) * 0.07 - tilt) * 0.2; shake *= 0.86; if (g.pow.slow > 0 && frame % 7 === 0 && !S.calm) bits.push({ x: R() * g.W, y: R() * g.gy, vx: 0, vy: 0.05, r: 0.5, t: 0, T: 40, c: "#e6f8ff", k: 2 });
		for (i = bits.length - 1; i >= 0; i--) { b = bits[i]; if (++b.t > b.T) { bits.splice(i, 1); continue; } b.x += b.vx; b.y += b.vy; if (b.k === 0) { b.vy += 0.035; b.a += b.va; if (b.y > g.gy - b.r && b.vy > 0) { b.y = g.gy - b.r; b.vy *= -0.35; b.vx *= 0.7; } } else { b.vx *= 0.94; b.vy *= 0.94; } }
		for (i = txt.length - 1; i >= 0; i--) if (++txt[i].t > 60) txt.splice(i, 1);
	}
	function short(n) { return n < 10000 ? String(n) : n < 1e6 ? (n < 1e5 ? (Math.floor(n / 100) / 10) : Math.floor(n / 1000)) + "K" : (Math.floor(n / 1e5) / 10) + "M"; }
	function draw() {
		if (!m || !g || !bg) return; var s = m.s, i, r, X, Y, q, sx = 0, sy = 0, al = playing && !paused ? alpha : 0, sl = g.pow.slow > 0 ? 0.42 : 1; if (shake > 0.05 && !S.calm) { sx = (R() - 0.5) * shake * s; sy = (R() - 0.5) * shake * s; }
		cx.setTransform(1, 0, 0, 1, 0, 0); cx.globalAlpha = 1; cx.drawImage(bg, 0, 0); cx.translate(sx, sy); function PX(x) { return m.x0 + x * s; } function PY(y) { return m.y0 + y * s; }
		if (g.pow.slow > 0) { cx.fillStyle = "rgba(120,190,255," + Math.min(0.14, g.pow.slow / 200) + ")"; cx.fillRect(0, 0, m.w, PY(g.gy)); }
		q = A.item(g.pow.big > 0 ? "bigshot" : "shot", s * (g.pow.big > 0 ? 3 : 2.3)); for (i = 0; i < g.shots.length; i++) { r = g.shots[i]; cx.drawImage(q, PX(r.x + r.vx * al) - q.width / 2, PY(r.y - 3.1 * al) - q.height / 2); }
		for (i = 0; i < g.rocks.length; i++) { r = g.rocks[i]; if (r.n <= 0) continue; X = r.x; X = PX(X); Y = PY(r.y); var sh = Math.max(0.12, 1 - (g.gy - r.y) / g.H); cx.fillStyle = "rgba(0,0,20," + 0.26 * sh + ")"; cx.beginPath(); cx.ellipse(X, PY(g.gy) + s * 0.1, r.r * s * (0.5 + 0.45 * sh), s * 0.9, 0, 0, 7); cx.fill(); }
		for (i = 0; i < g.rocks.length; i++) {
			r = g.rocks[i]; if (r.n <= 0) continue; X = PX(r.x + r.vx * al * sl); Y = PY(r.y + r.vy * al * sl); var RR = r.r * s, d = r.n / r.n0, z = 1 + (r.hit > 0 ? r.hit * 0.008 : 0); q = A.rock(r.k, r.s, r.v, world, RR, r.ang, r.n0 < 4 ? 0 : d > 0.75 ? 0 : d > 0.5 ? 1 : d > 0.25 ? 2 : 3);
			cx.drawImage(q, X - q.width / 2 * z, Y - q.height / 2 * z, q.width * z, q.height * z); if (r.hit > 3) { cx.globalAlpha = 0.24; cx.globalCompositeOperation = "lighter"; cx.drawImage(q, X - q.width / 2 * z, Y - q.height / 2 * z, q.width * z, q.height * z); cx.globalCompositeOperation = "source-over"; cx.globalAlpha = 1; }
			if (r.k === 7) A.face(cx, X, Y - RR * 0.06, RR, Math.max(-1, Math.min(1, (g.x - r.x) / 30)), 1 - d, r.hit > 3 && frame % 6 < 3, frame);
			q = short(r.n); var fs = Math.max(11 * D, r.k === 7 ? RR * 0.34 : RR * (q.length > 3 ? 0.58 : q.length > 2 ? 0.7 : 0.86)); cx.font = "900 " + Math.round(fs) + "px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"; cx.textAlign = "center"; cx.textBaseline = "middle"; cx.lineJoin = "round"; cx.lineWidth = fs * 0.26; cx.strokeStyle = "rgba(20,8,16,0.88)"; Y += r.k === 7 ? RR * 0.8 : fs * 0.05; cx.strokeText(q, X, Y); cx.fillStyle = "#ffffff"; cx.fillText(q, X, Y);
		}
		for (i = 0; i < g.fires.length; i++) A.flame(cx, PX(g.fires[i].x), PY(g.gy) - s * 0.3, s, frame + i * 9, Math.min(1, g.fires[i].t / 25));
		for (i = 0; i < g.drops.length; i++) { r = g.drops[i]; if (r.t > 440 && r.t % 16 < 7) continue; X = PX(r.x); Y = PY(r.y); if (r.k < 0) { q = A.item("coin", s * 2.5); var w = Math.abs(Math.cos(r.t * 0.09 + r.id)) * 0.75 + 0.25; cx.drawImage(q, X - q.width / 2 * w, Y - q.height / 2, q.width * w, q.height); } else { q = A.item(L.POW[r.k].id, s * 3.9); cx.drawImage(q, X - q.width / 2, Y - q.height / 2 - s - Math.sin(r.t * 0.1) * s * 0.4); } }
		if (!g.over || g.over === 2) { if (!(g.inv > 0 && g.inv % 14 < 6)) A.cart(cx, PX(g.x + g.vx * al), PY(g.gy), s, { cart: S.cart, bar: g.gun.bar, rider: riderPic, roll: roll, kick: kick, tilt: tilt }); if (g.shield) { X = PX(g.x); Y = PY(g.gy) - s * 8; q = cx.createRadialGradient(X - s * 3, Y - s * 4, 0, X, Y, s * 11.5); q.addColorStop(0, "rgba(255,255,255,0.5)"); q.addColorStop(0.7, "rgba(120,240,225,0.14)"); q.addColorStop(1, "rgba(120,240,225,0.5)"); cx.fillStyle = q; cx.beginPath(); cx.arc(X, Y, s * 11.5, 0, 7); cx.fill(); } }
		for (i = 0; i < bits.length; i++) { r = bits[i]; d = r.t / r.T; X = PX(r.x); Y = PY(r.y); if (r.k === 1) { cx.globalAlpha = 0.42 * (1 - d); cx.fillStyle = r.c; cx.beginPath(); cx.arc(X, Y, r.r * s * (0.6 + d), 0, 7); cx.fill(); } else if (r.k === 3) { cx.globalAlpha = 1 - d; cx.fillStyle = r.c; cx.beginPath(); cx.arc(X, Y, r.r * s * (0.3 + d * 0.7), 0, 7); cx.fill(); } else if (r.k === 2) { cx.globalAlpha = 1 - d; cx.fillStyle = r.c; cx.beginPath(); cx.arc(X, Y, r.r * s, 0, 7); cx.fill(); } else { cx.globalAlpha = d > 0.7 ? (1 - d) / 0.3 : 1; cx.save(); cx.translate(X, Y); cx.rotate(r.a); cx.fillStyle = r.c; var k = r.r * s; cx.beginPath(); cx.moveTo(-k, -k * 0.5); cx.lineTo(k * 0.3, -k); cx.lineTo(k, k * 0.2); cx.lineTo(-k * 0.2, k); cx.closePath(); cx.fill(); cx.restore(); } } cx.globalAlpha = 1;
		for (i = 0; i < txt.length; i++) { r = txt[i]; cx.globalAlpha = r.t > 40 ? (60 - r.t) / 20 : 1; q = Math.max(17 * D, s * 5); cx.font = "900 " + Math.round(q) + "px system-ui, sans-serif"; cx.textAlign = "center"; var tw = cx.measureText(r.s).width / 2 + 8 * D; X = Math.max(tw, Math.min(m.w - tw, PX(r.x))); Y = PY(r.y) - r.t * s * 0.12; cx.lineWidth = q * 0.24; cx.strokeStyle = "rgba(30,10,10,0.85)"; cx.strokeText(r.s, X, Y); cx.fillStyle = r.c; cx.fillText(r.s, X, Y); } cx.globalAlpha = 1;
	}

	/* ---------- heads-up display ---------- */
	var hud = {}, sayT;
	function put(k, id, v) { if (hud[k] !== v) { hud[k] = v; $(id).textContent = v; } }
	function say(h, small) { var e = $("rk-say"); e.innerHTML = esc(h) + (small ? "<small>" + esc(small) + "</small>" : ""); e.classList.add("on"); clearTimeout(sayT); sayT = setTimeout(function () { e.classList.remove("on"); }, 1900); }
	function hudDraw() {
		put("sc", "rk-sc", num(g.sc)); put("c", "rk-c", num(g.coins)); var p = g.mode === "l" ? (g.all ? Math.min(1, g.done / g.all) : 0) : g.xp / (8 + g.gl); if (hud.p !== p) { hud.p = p; $("rk-pg").style.transform = "scaleX(" + p.toFixed(3) + ")"; }
		put("w", "rk-what", g.mode === "l" ? "Level " + g.lv : (g.mode === "d" ? "Today" : "Endless") + " · " + Math.floor(g.t / 3600) + ":" + ("0" + Math.floor(g.t / 60) % 60).slice(-2));
		var h = g.hp + "/" + g.max + g.shield; if (hud.h !== h) { hud.h = h; var c = $("rk-hearts"), x, i; c.width = g.max * 44; c.height = 40; c.style.width = g.max * 22 + "px"; c.style.height = "20px"; x = c.getContext("2d"); for (i = 0; i < g.max; i++) { x.fillStyle = i < g.hp ? "#e5304f" : "rgba(128,128,128,0.45)"; A.heart(x, 22 + i * 44, 21, 16); if (i < g.hp) { x.fillStyle = "rgba(255,255,255,0.6)"; x.beginPath(); x.ellipse(14 + i * 44, 14, 4, 3, -0.6, 0, 7); x.fill(); } } c.setAttribute("aria-label", g.hp + " of " + g.max + " hearts"); }
		var box = $("rk-pows"), k = L.POW.filter(function (q) { return g.pow[q.id] > 0; }), key = k.map(function (q) { return q.id; }).join(); if (hud.k !== key) { hud.k = key; box.innerHTML = ""; k.forEach(function (q) { var s = el("span"), im = A.item(q.id, 28), c = A.cvs(im.width, im.height); c.getContext("2d").drawImage(im, 0, 0); s.appendChild(c); s.title = q.name; box.appendChild(s); }); } k.forEach(function (q, i) { box.children[i].style.setProperty("--p", Math.min(1, g.pow[q.id] / q.t).toFixed(2)); });
	}

	/* ---------- the clock: 60 steps a second, whatever the screen does ---------- */
	var raf = 0, prev = 0, acc = 0, aim = 31.5, keys = {}, ended = 0;
	function one() {
		frame++; var c = null; if (!playing) { if (!g.over && !g.won) { if (g.t % 4 === 0) c = L.bot(g, { look: 50 }); L.tick(g, c); } else attract(); g.ev.forEach(function () {}); events(); fxStep(); return; }
		if (g.over || g.won) { events(); fxStep(); if (++ended === 70) finish(); return; }
		var k = (keys.r ? 1 : 0) - (keys.l ? 1 : 0); if (k) aim = Math.max(0, Math.min(63, aim + k * 63 / (g.W - 14) * 1.75));
		if (g.t % L.EVERY === 0) { c = Math.max(0, Math.min(63, Math.round(aim))); if (g.mode !== "l") inp += L.AB[c]; } L.tick(g, c); events(); fxStep();
	}
	function loop(t) { raf = requestAnimationFrame(loop); if (!prev) prev = t; var dt = Math.min(100, t - prev); prev = t; if (paused || $("rk-p-play").hidden) return; acc += dt; var n = 0; while (acc >= 1000 / 60 && n < 6) { acc -= 1000 / 60; one(); n++; } if (n === 6) acc = 0; alpha = acc / (1000 / 60); draw(); if (playing) hudDraw(); }
	raf = requestAnimationFrame(loop);

	/* ---------- moving ---------- */
	var ptr = null;
	function toAim(px) { var b = stage.getBoundingClientRect(), x = ((px - b.left) * D - m.x0) / m.s; return Math.max(0, Math.min(63, (x - 7) / (g.W - 14) * 63)); }
	stage.addEventListener("pointerdown", function (e) { N.wake(); if (!playing || e.target.closest("button, .rk-ov")) return; e.preventDefault(); stage.focus({ preventScroll: true }); if (paused) return; ptr = { id: e.pointerId, x: e.clientX, a: aim, mouse: e.pointerType === "mouse" }; if (ptr.mouse) aim = toAim(e.clientX); try { stage.setPointerCapture(e.pointerId); } catch (x) { /* gone */ } });
	stage.addEventListener("pointermove", function (e) { if (!playing || paused) return; if (e.pointerType === "mouse") { aim = toAim(e.clientX); return; } if (!ptr || ptr.id !== e.pointerId) return; var d = (e.clientX - ptr.x) * D / m.s / (g.W - 14) * 63 * S.speed; ptr.a += d; ptr.x = e.clientX; if (ptr.a < 0) ptr.a = 0; if (ptr.a > 63) ptr.a = 63; aim = ptr.a; });
	["pointerup", "pointercancel"].forEach(function (n) { stage.addEventListener(n, function (e) { if (ptr && ptr.id === e.pointerId) ptr = null; }); });
	["touchstart", "touchmove"].forEach(function (n) { stage.addEventListener(n, function (e) { if (playing && !e.target.closest("button, .rk-ov")) e.preventDefault(); }, { passive: false }); });
	document.addEventListener("keydown", function (e) {
		if (e.ctrlKey || e.metaKey || e.altKey || $("rk-p-play").hidden || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return; var full = view.classList.contains("mes-pfill"); if (!full && !view.contains(e.target)) return; var k = e.key.toLowerCase();
		if (k === "m") { mute(); e.preventDefault(); return; } if (k === "f" && view.__mesPanel) { view.__mesPanel.fill.click(); e.preventDefault(); return; }
		if (!playing) { if (k === "escape" && winOn && !winOn.stay) { closeWin(); e.preventDefault(); e.stopPropagation(); } return; }
		if (k === "arrowleft" || k === "a") { keys.l = 1; e.preventDefault(); } else if (k === "arrowright" || k === "d") { keys.r = 1; e.preventDefault(); } else if (k === "p" || k === "escape") { if (paused) resume(); else pause(); e.preventDefault(); e.stopPropagation(); }
	}, true);
	document.addEventListener("keyup", function (e) { var k = e.key.toLowerCase(); if (k === "arrowleft" || k === "a") keys.l = 0; if (k === "arrowright" || k === "d") keys.r = 0; });
	document.addEventListener("visibilitychange", function () { if (document.hidden) pause(); }); window.addEventListener("blur", function () { keys = {}; pause(); }); $("rk-pause").onclick = function () { pause(); };
	function mute() { S.snd = S.snd ? 0 : 1; if (S.snd && !S.vol) S.vol = 0.7; N.volume(S.snd ? S.vol : 0); save(); toast(S.snd ? "Sound on" : "Sound off"); }

	/* ---------- windows ---------- */
	var winOn = null;
	function win(title, fill, o) { o = o || {}; if (winOn && winOn.done) winOn.done(); ov.innerHTML = ""; ov.className = "rk-ov"; var w = el("div", "rk-win" + (o.wide ? " w" : "")); w.setAttribute("role", "dialog"); w.setAttribute("aria-label", title); w.appendChild(el("h3", "", esc(title))); if (!o.stay) { var x = el("button", "rk-x", "✕"); x.type = "button"; x.setAttribute("aria-label", "Close"); x.onclick = closeWin; w.appendChild(x); } winOn = o; fill(w); ov.appendChild(w); ov.hidden = false; ov.scrollTop = 0; view.classList.add("is-win"); var b = w.querySelector(".rk-b--go") || w.querySelector("button"); if (b) b.focus({ preventScroll: true }); }
	function closeWin() { var w = winOn; winOn = null; if (w && w.done) w.done(); if (w && w.back) return w.back(); menu(); }
	function hide() { if (winOn && winOn.done) winOn.done(); winOn = null; ov.hidden = true; ov.innerHTML = ""; view.classList.remove("is-win"); }
	function menu() {
		playing = false; paused = false; document.documentElement.classList.remove("rk-gaming"); view.classList.remove("is-on", "is-win"); winOn = null; $("rk-hud").hidden = true; $("rk-say").classList.remove("on"); world = L.WORLDS[Math.floor((next() - 1) / 10)].id; if (!demo) g = null; layout();
		ov.innerHTML = ""; ov.className = "rk-ov menu"; ov.hidden = false; var b = el("div", "rk-menu"), n = next(), r, all = S.st[L.LEVELS - 1] > 0; b.appendChild(el("div", "rk-logo", "Rock<span> Rumble</span>")); r = el("div", "rk-pill", '<span class="rk-coin">' + num(S.coins) + '</span><span class="rk-star">' + stars() + " / " + L.LEVELS * 3 + "</span>"); b.appendChild(r);
		b.appendChild(btn(all ? "All levels done. Play one again" : "Play level " + n + "<small>" + L.WORLDS[Math.floor((n - 1) / 10)].name + (n % 10 ? "" : ": " + L.BOSSES[n / 10 - 1]) + "</small>", function () { if (all) levels(); else level(n); }, "rk-b--go big"));
		r = el("div", "rk-two"); r.appendChild(btn("Today's Rumble<small>" + (S.day.d === today() && S.day["s" + shape] ? "Your best: " + num(S.day["s" + shape]) : "Same rocks for everyone") + "</small>", function () { ranked("d"); })); r.appendChild(btn("Endless<small>" + (S.best["e" + shape] ? "Your best: " + num(S.best["e" + shape]) : "How long can you last?") + "</small>", function () { ranked("e"); })); b.appendChild(r);
		r = el("div", "rk-three"); var up = L.UP.some(function (u, i) { var c = L.upCost(i, S.up[u.id]); return c > 0 && c <= S.coins; }); r.appendChild(btn("Levels", levels)); r.appendChild(btn("Workshop" + (up ? ' <span aria-label="you can buy something" style="color:#e5304f">●</span>' : ""), workshop)); r.appendChild(btn("Rider", rider)); b.appendChild(r); r = el("div", "rk-three"); r.appendChild(btn("Leaderboard", function () { page("lb"); })); r.appendChild(btn("Save", keep)); r.appendChild(btn("Settings", settings)); b.appendChild(r); ov.appendChild(b); ov.scrollTop = 0;
	}
	function begin(o) { hide(); demo = null; playing = true; paused = false; ended = 0; inp = ""; aim = 31.5; acc = 0; prev = 0; keys = {}; ptr = null; hud = {}; bits = []; txt = []; o.shape = shape; g = L.make(o); $("rk-hud").hidden = false; view.classList.add("is-on"); document.documentElement.classList.add("rk-gaming"); layout(); stage.focus({ preventScroll: true }); }
	function level(n) { world = L.WORLDS[Math.floor((n - 1) / 10)].id; shape = stage.clientWidth / stage.clientHeight > 1.12 ? 1 : 0; begin({ mode: "l", lv: n, up: S.up }); var k = fresh(n); if (!S.n) say("Level 1", "Slide to move. The cannon fires by itself."); else say("Level " + n, k ? k.name + ": " + k.text : ""); S.n++; }
	function fresh(n) { var q = L.plan(n), i, k; for (i = 0; i < q.length; i++) { k = q[i].k; if (k && k !== 7 && !(S.seen >> k & 1)) { S.seen |= 1 << k; return L.KINDS[k]; } } return null; }
	function ranked(md) { world = md === "d" ? L.WORLDS[L.hash(today()) % 6].id : L.WORLDS[Math.floor(R() * 6)].id; shape = stage.clientWidth / stage.clientHeight > 1.12 ? 1 : 0; var s = today(); if (md === "e") { s = ""; var q = new Uint8Array(12); crypto.getRandomValues(q); q.forEach(function (b) { s += "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]; }); } begin({ mode: md, seed: s }); say(md === "d" ? "Today's Rumble" : "Endless", "Coins make the cannon stronger"); }
	function pause() { if (!playing || paused || g.over || g.won) return; paused = true; keys = {}; ptr = null; win("Paused", function (b) { var l = el("div", "rk-line"); l.appendChild(el("b", "", "Sound")); l.appendChild(volume()); b.appendChild(l); var r = el("div", "rk-bs"); r.appendChild(btn("Go on", resume, "rk-b--go")); r.appendChild(btn("Start again", function () { again(); })); r.appendChild(btn("Menu", function () { if (g.mode === "l") { S.coins += Math.floor(g.coins / 2); save(); } menu(); })); b.appendChild(r); if (g.mode === "l") b.appendChild(el("p", "rk-sub", "If you leave now you keep half of the coins of this level.")); }, { stay: 1 }); }
	function resume() { hide(); paused = false; prev = 0; acc = 0; stage.focus({ preventScroll: true }); }
	function again() { if (g.mode === "l") level(g.lv); else ranked(g.mode); }
	function volume() { var i = el("input"); i.type = "range"; i.min = 0; i.max = 1; i.step = 0.05; i.value = S.snd ? S.vol : 0; i.setAttribute("aria-label", "Sound volume"); i.oninput = function () { S.vol = +i.value; S.snd = S.vol > 0 ? 1 : 0; N.volume(S.vol); }; i.onchange = function () { N.fx("coin"); save(); }; return i; }
	function finish() {
		var q = g, r, h; if (q.mode === "l") {
			var st = L.stars(q), p = L.pay(q), old = S.st[q.lv - 1], before = stars(); S.coins += p; if (st > old) S.st[q.lv - 1] = st; save(); N.fx(q.won ? "won" : "over"); var cart = A.CARTS.filter(function (c) { return c.need > before && c.need <= stars(); })[0];
			win(q.won ? (q.lv === L.LEVELS ? "You beat the whole game!" : "Level " + q.lv + " done!") : "Squashed!", function (b) {
				if (q.won) { h = el("div", "rk-stars"); h.setAttribute("aria-label", st + " of 3 stars"); for (var i = 0; i < 3; i++) { var x = el("span", i < st ? "on" : "", "★"); x.style.animationDelay = i * 0.22 + "s"; h.appendChild(x); if (i < st) setTimeout(N.fx, 260 + i * 220, "star", i); } b.appendChild(h); } else b.appendChild(el("p", "rk-c", "You got through " + Math.floor(100 * Math.min(1, q.done / q.all)) + "% of the rocks. " + (canBuy() ? "You have enough coins for something in the workshop." : "The coins are yours to keep.")));
				b.appendChild(el("p", "rk-c rk-gold", "+" + num(p) + " coins (you have " + num(S.coins) + ")")); if (cart) b.appendChild(el("p", "rk-c", "New cart colour: <b>" + cart.name + "</b>. Look in Rider."));
				r = el("div", "rk-bs"); if (q.won && q.lv < L.LEVELS) r.appendChild(btn("Next level", function () { level(q.lv + 1); }, "rk-b--go")); r.appendChild(btn(q.won ? "Play it again" : "Try again", function () { level(q.lv); }, q.won ? "" : "rk-b--go")); r.appendChild(btn("Workshop", function () { workshop(q.won && q.lv < L.LEVELS ? q.lv + 1 : q.lv); })); r.appendChild(btn("Menu", menu)); b.appendChild(r);
			}, { stay: 1 }); return;
		}
		var rec = L.record(q, inp), key = q.mode === "d" ? "s" + q.shape : "e" + q.shape, was; if (q.mode === "d") { if (S.day.d !== q.seed) S.day = { d: q.seed, s0: 0, s1: 0 }; was = S.day[key]; if (q.sc > was) S.day[key] = q.sc; } else { was = S.best[key]; if (q.sc > was) S.best[key] = q.sc; } save(); N.fx("over"); lastRec = rec;
		win(q.mode === "d" ? "Today's Rumble" : "Endless", function (b) {
			b.appendChild(el("div", "rk-big", num(q.sc))); b.appendChild(el("p", "rk-c", (q.sc > was && was ? "Your new best! " : was > q.sc ? "Your best: " + num(was) + ". " : "") + "You lasted " + Math.floor(q.t / 3600) + ":" + ("0" + Math.floor(q.t / 60) % 60).slice(-2) + " and broke " + q.broke + " rocks." + (q.over === 2 ? " That is the full eight minutes!" : ""))); var h = el("div"); r = el("div", "rk-bs");
			r.appendChild(btn("Again", function () { ranked(q.mode); }, "rk-b--go")); r.appendChild(btn("Save to the Hive leaderboard", function () { kit.saveBox(h, rec); })); if (window.MESScoreShare) r.appendChild(btn(esc(MESScoreShare.label()), function () { share(q); })); r.appendChild(btn("Menu", menu)); b.appendChild(r); b.appendChild(h);
		}, { stay: 1 });
	}
	var lastRec = null;
	function canBuy() { return L.UP.some(function (u, i) { var c = L.upCost(i, S.up[u.id]); return c > 0 && c <= S.coins; }); }
	function share(q) { MESScoreShare.open({ game: "rock-rumble", name: "MES Rock Rumble", accent: "#c94a17", icon: "/img/rock-rumble-logo.png", tag: "rockrumble", url: SITE, title: num(q.sc), sub: q.mode === "d" ? "Today's Rumble, " + q.seed : "Endless", stats: [["Time", Math.floor(q.t / 3600) + ":" + ("0" + Math.floor(q.t / 60) % 60).slice(-2)], ["Rocks", num(q.broke)]], text: "I scored " + num(q.sc) + " in MES Rock Rumble!", board: { w: 480, h: 480, draw: function (c) { var s = 480 / Math.min(cv.width, cv.height); c.drawImage(cv, (480 - cv.width * s) / 2, 480 - cv.height * s, cv.width * s, cv.height * s); } } }); }
	function levels() {
		win("Levels", function (b) { var n = next(); L.WORLDS.forEach(function (w, i) { var a = i * 10 + 1, on = n >= a || S.st[a - 1], c = el("div", "rk-world" + (on ? "" : " off")), h = el("div", "rk-wh"), got = 0, l = el("div", "rk-lvs"), k; h.style.backgroundImage = "url(" + thumb(w.id) + ")"; for (k = a; k < a + 10; k++) got += S.st[k - 1]; h.innerHTML = "<span>" + w.name + "</span><small>★ " + got + " / 30</small>"; c.appendChild(h);
			for (k = a; k < a + 10; k++) (function (k) { var s = S.st[k - 1], x = el("button", "rk-lv" + (k === n && !s ? " next" : "") + (k % 10 ? "" : " boss"), k + "<small>" + (s ? "★★★".slice(0, s) : k === n ? "Play" : k % 10 ? "" : "Boss") + "</small>"); x.type = "button"; x.disabled = !s && k > n; x.setAttribute("aria-label", "Level " + k + (s ? ", " + s + " stars" : x.disabled ? ", locked" : "")); x.onclick = function () { level(k); }; l.appendChild(x); })(k); c.appendChild(l); b.appendChild(c); }); setTimeout(function () { var x = ov.querySelector(".rk-lv.next"); if (x) ov.scrollTop = Math.max(0, x.getBoundingClientRect().top - ov.getBoundingClientRect().top - ov.clientHeight / 2); }, 0); }, { wide: 1 });
	}
	var thumbs = {}; function thumb(id) { if (!thumbs[id]) thumbs[id] = A.place(id, { w: 700, h: 300, s: 2.3, x0: -50, y0: 30, W: 400, gy: 100 }).toDataURL("image/jpeg", 0.8); return thumbs[id]; }
	function upIcon(i) { var c = A.cvs(88), x = c.getContext("2d"), id = ["big", "rapid", "wide", "heart"][i]; if (i < 4) x.drawImage(A.item(id, 44), 0, 0); else if (i === 5) x.drawImage(A.item("coin", 44), 0, 0); else { x.translate(44, 40); x.lineWidth = 17; x.strokeStyle = "#e5304f"; x.beginPath(); x.arc(0, 0, 23, 0, Math.PI, true); x.lineTo(-23, 26); x.moveTo(23, 0); x.lineTo(23, 26); x.stroke(); x.strokeStyle = "#dfe6f2"; x.beginPath(); x.moveTo(-23, 22); x.lineTo(-23, 36); x.moveTo(23, 22); x.lineTo(23, 36); x.stroke(); } return c; }
	function workshop(then) {
		then = typeof then === "number" ? then : 0; win("Workshop", function (b) {
			b.appendChild(el("p", "", '<span class="rk-gold">' + num(S.coins) + " coins</span> to spend. These work in the levels.")); var u = L.gun(S.up), G = el("div", "rk-ups");
			L.UP.forEach(function (q, i) { var lv = S.up[q.id], c = L.upCost(i, lv), n = {}, r = el("div", "rk-up" + (c > 0 && c <= S.coins ? " can" : "")), v, t; for (var k in S.up) n[k] = S.up[k]; n[q.id]++; v = L.gun(n); t = { dmg: u.dmg + " → " + v.dmg + " a shot", rate: u.rate.toFixed(1) + " → " + v.rate.toFixed(1) + " shots a second", bar: u.bar + " → " + v.bar + " barrels", hp: u.hp + " → " + v.hp + " hearts", mag: "Step " + lv + " → " + (lv + 1), gold: "+" + lv * 10 + "% → +" + (lv + 1) * 10 + "%" }[q.id];
				r.appendChild(upIcon(i)); r.appendChild(el("div", "", "<b>" + q.name + "</b><small>" + q.text + "</small><small>" + (c < 0 ? "As good as it gets" : t) + "</small>")); var x = btn(c < 0 ? "Full" : num(c), function () { if (S.coins < c) return; S.coins -= c; S.up[q.id]++; N.fx("buy"); save(); var y = ov.scrollTop; workshop(then); ov.scrollTop = y; }, c > 0 && c <= S.coins ? "rk-b--go" : ""); x.disabled = c < 0 || c > S.coins; x.setAttribute("aria-label", c < 0 ? q.name + " is full" : "Buy " + q.name + " for " + c + " coins"); r.appendChild(x); G.appendChild(r); });
			b.appendChild(G); var r = el("div", "rk-bs"); if (then) r.appendChild(btn("Play level " + then, function () { level(then); }, "rk-b--go")); r.appendChild(btn("Menu", menu)); b.appendChild(r); }, { wide: 1 });
	}
	function rider() {
		win("Who rides in the cart?", function (b) {
			var G = el("div", "rk-grid"), l = people(); function add(id, name, av) { var o = el("button", "rk-o"); o.type = "button"; var c = av ? picture(id || "auto", av, 152) : null, k = A.cvs(152); if (c) k.getContext("2d").drawImage(c, 0, 0); else A.cart(k.getContext("2d"), 90, 170, 11, { cart: S.cart }); o.appendChild(k); o.appendChild(el("span", "", esc(name))); o.setAttribute("aria-pressed", S.rider === id); o.onclick = function () { S.rider = id; setRider(); save(); N.fx("tap"); rider(); }; G.appendChild(o); }
			if (!kitOn) b.appendChild(el("p", "rk-sub", "The people did not load (no internet?). The robot drives until they do.")); else { l.forEach(function (p) { add(p.id, p.name, p.av); }); if (/^c:/.test(S.rider) && !l.some(function (p) { return p.id === S.rider; })) add(S.rider, "From a code", whoIs(S.rider)); OURS.forEach(function (o) { add(o[0], o[1], ours(o[0])); }); } add("robot", "Robot", null); b.appendChild(G);
			if (kitOn) { b.appendChild(el("p", "rk-sub", (l.length ? "Your people come from the Avatar maker. " : "Make yourself in the ") + '<a href="/avatar">' + (l.length ? "Change them there" : "Avatar maker") + "</a>" + (l.length ? "." : ", then you are here too.") + " Or paste an avatar code:")); var r = el("div", "rk-line"), i = el("input", "tu-input"); i.placeholder = "Avatar code"; i.setAttribute("aria-label", "Avatar code"); i.autocomplete = "off"; i.spellcheck = false; r.appendChild(i); r.appendChild(btn("Use it", function () { var t = i.value.trim().replace(/^.*#f=/, ""), a = null; try { a = MESAvatar.decode(t); } catch (e) { /* not a code */ } if (!a) return toast("That is not an avatar code. Copy it on mes.fm/avatar."); S.rider = "c:" + t; setRider(); save(); rider(); })); b.appendChild(r); }
			b.appendChild(el("span", "rk-lab", "Cart colour (you have " + stars() + " stars)")); G = el("div", "rk-grid"); A.CARTS.forEach(function (c, i) { var o = el("button", "rk-o"), k = A.cvs(152), on = stars() >= c.need; o.type = "button"; A.cart(k.getContext("2d"), 76, 132, 8.4, { cart: i, rider: riderPic }); o.appendChild(k); o.appendChild(el("span", "", on ? c.name : "★ " + c.need)); o.disabled = !on; o.setAttribute("aria-pressed", S.cart === i); o.onclick = function () { S.cart = i; save(); N.fx("tap"); rider(); }; G.appendChild(o); }); b.appendChild(G);
		}, { wide: 1 });
	}
	var park = el("div"); park.hidden = true; root.appendChild(park);
	function keep() {
		save(); win("Save your game", function (b) { b.appendChild(el("p", "", "The game is kept in this browser by itself. To keep it if the browser is cleared, or to go on with it on another device, use one of these.")); if (!park.firstChild) { var x = el("div"); park.appendChild(x); bk = GK.backup(x, { app: "rock-rumble", name: "MES Rock Rumble", folder: "Rock Rumble", file: "my-rock-rumble", ext: "mesrock", code: 1, toast: toast, text: function () { return "MESROCK1." + JSON.stringify(S); }, restore: restore }); } b.appendChild(park.firstChild);
			var r = el("div", "rk-bs"); r.appendChild(btn("Start all over", function () { win("Delete this game?", function (d) { d.appendChild(el("p", "", "Your stars, coins and workshop go back to zero. This cannot be undone.")); var q = el("div", "rk-bs"); q.appendChild(btn("Keep my game", menu, "rk-b--go")); q.appendChild(btn("Delete it", function () { S = clean({ rider: S.rider, vol: S.vol, snd: S.snd, calm: S.calm, speed: S.speed }); save(); menu(); })); d.appendChild(q); }); })); b.appendChild(r); }, { done: function () { var q = ov.querySelector(".gk"); if (q) park.appendChild(q); } });
	}
	function restore(t) { var o; t = String(t).trim(); if (t.slice(0, 9) !== "MESROCK1.") return false; try { o = JSON.parse(t.slice(9)); } catch (e) { return false; } if (!o || !Array.isArray(o.st)) return false; o = clean(o); if (stars() > stars(o) && !confirm("The game you have here has " + stars() + " stars, the one you are opening has " + stars(o) + ". Open it anyway?")) return "Your game here was kept."; S = o; N.volume(S.snd ? S.vol : 0); save(); setRider(); return "Your game is back: " + stars() + " stars, " + num(S.coins) + " coins."; }
	function settings() { win("Settings", function (b) { var l = el("div", "rk-line"); l.appendChild(el("b", "", "Sound")); l.appendChild(volume()); b.appendChild(l); l = el("div", "rk-line"); var i = el("input"); i.type = "range"; i.min = 0.6; i.max = 2.5; i.step = 0.1; i.value = S.speed; i.setAttribute("aria-label", "How far the cart goes when you slide"); i.onchange = function () { S.speed = +i.value; save(); }; l.appendChild(el("b", "", "Slide speed (touch)")); l.appendChild(i); b.appendChild(l); l = el("div", "rk-line"); var a = el("label"), c = el("input"); c.type = "checkbox"; c.checked = !!S.calm; c.onchange = function () { S.calm = c.checked ? 1 : 0; save(); }; a.appendChild(c); a.appendChild(document.createTextNode("Less movement (no shaking, fewer pieces)")); l.appendChild(a); b.appendChild(l); b.appendChild(el("p", "rk-sub", "Keys: <kbd>←</kbd> <kbd>→</kbd> or <kbd>A</kbd> <kbd>D</kbd> move, <kbd>P</kbd> pause, <kbd>M</kbd> sound, <kbd>F</kbd> Fill window.")); }); }

	/* ---------- leaderboard ---------- */
	var kit = GK.make({ game: "rock-rumble", name: "MES Rock Rumble", lib: L, toast: toast, desc: function (r) { return "Save a Rock Rumble game (" + num(r.sc) + " points)"; } }), lbK = "d", lbS = 0;
	function lb() { $("rk-lbnote").textContent = (lbK === "d" ? "Today's rocks (" + today() + ", UTC). " : "The best endless games ever. ") + (lbS ? "Wide arena: computers and phones on their side." : "Tall arena: phones held upright."); [["rk-lbk", lbK], ["rk-lbs", lbS]].forEach(function (q) { [].forEach.call($(q[0]).children, function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-v") === String(q[1])); }); }); kit.board($("rk-lb"), L.boardOf(lbK, lbS, today()), [["Points", function (r) { return num(r.sc); }], ["Time", function (r) { return Math.floor(r.n / 60) + ":" + ("0" + r.n % 60).slice(-2); }]], "Nobody yet. Be the first!"); kit.login($("rk-login"), lb); }
	$("rk-lbk").onclick = function (e) { var b = e.target.closest("button"); if (b) { lbK = b.getAttribute("data-v"); lb(); } }; $("rk-lbs").onclick = function (e) { var b = e.target.closest("button"); if (b) { lbS = +b.getAttribute("data-v"); lb(); } }; $("rk-lbref").onclick = lb;
	function page(k) { if (k === "lb") { pause(); lbS = g ? g.shape : shape; if (view.classList.contains("mes-pfill") && view.__mesPanel) view.__mesPanel.fill.click(); } [].forEach.call(root.querySelectorAll(".rk-tab"), function (b) { var on = b.getAttribute("data-t") === k; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; }); $("rk-p-play").hidden = k !== "play"; $("rk-p-lb").hidden = k !== "lb"; if (k === "lb") lb(); else layout(); }
	[].forEach.call(root.querySelectorAll(".rk-tab"), function (b) { b.onclick = function () { page(b.getAttribute("data-t")); }; b.onkeydown = function (e) { if (/^Arrow(Left|Right)$/.test(e.key)) { var o = b.nextElementSibling || b.previousElementSibling; o.focus(); o.click(); } }; });
	$("rk-kinds").innerHTML = L.KINDS.map(function (k) { return "<dt>" + k.name + "</dt><dd>" + k.text + "</dd>"; }).join("");

	(function wait(n) { if (window.MESPanel) { if (!view.__mesPanel) window.MESPanel.add(view, { bar: $("rk-vbar"), title: "MES Rock Rumble", onChange: function () { setTimeout(layout, 40); } }); } else if (n < 200) setTimeout(function () { wait(n + 1); }, 50); })(0);
	if (window.ResizeObserver) new ResizeObserver(function () { layout(); }).observe(stage); window.addEventListener("resize", layout); window.addEventListener("pagehide", save);
	menu(); setRider();
	window.MESRockDebug = { get g() { return g; }, get S() { return S; }, get inp() { return inp; }, get rec() { return lastRec; }, set: function (o) { S = clean(o); save(); menu(); }, level: level, ranked: ranked, menu: menu, levels: levels, workshop: workshop, rider: rider, settings: settings, keep: keep, page: page, pause: pause,
		/* run n ticks with the computer player (requestAnimationFrame does not run in a hidden pane) */
		run: function (n, bot) { for (var i = 0; i < n; i++) { if (bot !== false && playing && g.t % 4 === 0) aim = L.bot(g, { look: 55 }); one(); if (ov.hidden === false && playing) break; } draw(); if (playing) hudDraw(); return [g.t, g.sc, g.hp, g.over, g.won]; } };
})();
