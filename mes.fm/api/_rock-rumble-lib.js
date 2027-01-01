/* MES Rock Rumble rules (mes.fm/rock-rumble). Pure: no page, no clock, no Math.random. Runs in the page, in node (tests) and in
   api/_rock-rumble-lib.js (byte-identical copy, replays ranked games). Only + - * / sqrt floor imul are used, so every browser and
   the server get exactly the same game. A change of any number in the ranked part needs a new V. */
(function (root, make) { if (typeof module === "object" && module.exports) module.exports = make(); else root.MESRock = make(); })(this, function () {
	"use strict";
	var ID = "mes_rockrumble", V = 2, LOW = 0, EVERY = 4, MAXIN = 7200, G = 0.022;
	/* team games: up to 4 carts, everybody's place is read every 6 steps, so 3 minutes of 4 players still fit in one Hive record */
	var TEVERY = 6, TMAX = 1800, TEAM = 4, AWAY = "~";
	var AB = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
	/* the two shapes of the arena: tall for a phone held upright, wide for a computer or a phone on its side */
	var SHAPES = [{ W: 100, H: 140, gy: 126 }, { W: 176, H: 104, gy: 92 }];
	var R = [4.6, 7, 10, 13.5, 19], HOP = [0.42, 0.52, 0.6, 0.66, 0.4];
	var KIND = { stone: 0, ice: 1, lava: 2, iron: 3, geode: 4, bomb: 5, float: 6, boss: 7, triple: 8, jelly: 9, moss: 10, spark: 11 };
	var KINDS = [
		{ name: "Stone", text: "Shoot it until the number is 0. It breaks into two smaller ones." },
		{ name: "Ice", text: "Breaks into a cold puff that slows every rock for a moment." },
		{ name: "Lava", text: "Leaves a small fire where it lands. Do not drive through it." },
		{ name: "Iron", text: "Hard: each shot counts only half." },
		{ name: "Geode", text: "Does not split. Full of coins." },
		{ name: "Boom rock", text: "Blows up when it breaks and hurts all the rocks around it." },
		{ name: "Feather rock", text: "Light as foam: it floats down slowly and jumps high." },
		{ name: "Boss", text: "Huge. It throws small rocks at you when it gets angry." },
		{ name: "Triple rock", text: "Breaks into three, not two." },
		{ name: "Jelly rock", text: "Bounces very high and shoves the other rocks away hard." },
		{ name: "Moss rock", text: "Its number slowly grows back. Do not leave it half done." },
		{ name: "Spark rock", text: "Each landing sends two sparks along the rails. Wait for them to fade." }];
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
		{ id: "moon", name: "Moon Yard", kinds: [0, 6, 6, 3, 2, 1, 5, 4] },
		{ id: "candy", name: "Candy Hills", kinds: [0, 9, 9, 0, 6, 5, 4] },
		{ id: "reef", name: "Sunken Reef", kinds: [0, 6, 1, 9, 8, 0, 4] },
		{ id: "jungle", name: "Jungle Temple", kinds: [0, 10, 10, 8, 2, 5, 4] },
		{ id: "clock", name: "Clockwork Yard", kinds: [0, 3, 3, 8, 11, 5, 4] },
		{ id: "sky", name: "Thunder Peaks", kinds: [0, 11, 11, 6, 1, 9, 4] },
		{ id: "star", name: "Star Forge", kinds: [0, 8, 11, 3, 10, 9, 2, 5, 4] }];
	var BOSSES = ["Old Mossback", "Sheriff Sandstone", "The Big Snowball", "Lady Amethyst", "Hot Potato", "The Dark Side", "Count Caramel", "Captain Coral", "The Mossy Idol", "Grandfather Tock", "Old Thunderhead", "The Star Eater"];
	/* what an angry boss throws, by world */
	var THROWS = [0, 0, 1, 0, 2, 6, 9, 6, 10, 3, 11, 8];
	var LEVELS = WORLDS.length * 10;

	/* ---------- numbers ---------- */
	function rnd(g) { var a = g.rs = (g.rs + 0x6D2B79F5) | 0, t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
	function ri(g, a, b) { return a + Math.floor(rnd(g) * (b - a + 1)); }
	function hash(s) { var h = 2166136261, i; for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
	function pw(b, n) { var r = 1; while (n-- > 0) r *= b; return r; }

	/* ---------- the workshop (levels only) ---------- */
	var UP = [
		{ id: "dmg", name: "Power", text: "Each shot counts more", max: 90, base: 20, grow: 1.17 },
		{ id: "rate", name: "Speed", text: "More shots a second", max: 28, base: 30, grow: 1.32 },
		{ id: "bar", name: "Barrels", text: "One more shot side by side", max: 3, base: 400, grow: 9 },
		{ id: "hp", name: "Hearts", text: "One more heart", max: 3, base: 250, grow: 5 },
		{ id: "mag", name: "Magnet", text: "Pulls coins from further away", max: 6, base: 60, grow: 2.1 },
		{ id: "gold", name: "Lucky coins", text: "Coins are worth 10% more", max: 16, base: 80, grow: 1.75 },
		{ id: "long", name: "Long power-ups", text: "Power-ups last longer", max: 8, base: 150, grow: 2 },
		{ id: "start", name: "Bubble start", text: "Begin every level in a bubble", max: 1, base: 6000, grow: 1 }];
	function upCost(i, lv) { return lv >= UP[i].max ? -1 : Math.round(UP[i].base * pw(UP[i].grow, lv) / 5) * 5; }
	function dmgOf(lv) { return Math.round(5 * pw(1.085, lv) + lv * 0.4); }
	function gun(up) { up = up || {}; return { dmg: dmgOf(up.dmg || 0), rate: 8 + 0.5 * (up.rate || 0), bar: 1 + (up.bar || 0), hp: 3 + (up.hp || 0), mag: 3 * (up.mag || 0), gold: 10 + (up.gold || 0), long: 1 + 0.15 * (up.long || 0), start: up.start ? 1 : 0 }; }
	/* ranked games: everybody starts with the same cannon and it grows with the coins picked up in the game */
	function rankGun(l) { return { dmg: 5 + l, rate: 8 + 0.35 * (l > 24 ? 24 : l), bar: 1 + (l >= 8 ? 1 : 0) + (l >= 20 ? 1 : 0), hp: 3, mag: 5, gold: 10, long: 1, start: 0 }; }

	/* ---------- a level's list of rocks ----------
	   Harder from level to level without falling back: secs() = seconds of steady fire a level takes, dps() = what a cannon can do by
	   then with the coins of the levels before it (fitted to the tests' computer player). A boss is a hill of its own, and the first
	   levels of the next world go on from the level before the boss. */
	var PW = [40, 110, 200, 300, 480, 950, 1220, 1480, 1800, 2150, 2550, 3000, 4700, 5400, 6100, 6900, 8300, 10000, 12100, 14300, 18500, 24000, 29000, 35000, 42000];
	function dps(lv) { var i = (lv - 1) / 5, a = Math.floor(i); return PW[a] + (PW[a + 1] - PW[a]) * (i - a); }
	function secs(lv) { return lv < 4 ? 3 + 1.4 * (lv - 1) : 6 + 0.33 * ((lv > 90 ? 90 : lv) - 4) + (lv > 90 ? 0.2 * (lv - 90) : 0); }
	function plan(lv) {
		var g = { rs: hash("rumble-" + lv) | 0 }, w = Math.floor((lv - 1) / 10), k = (lv - 1) % 10, W = WORLDS[w], boss = k === 9, out = [], n, s, kd, tot, sz = lv < 3 ? 1 : lv < 6 ? 2 : 3;
		var P = dps(lv), sum = P * secs(lv) * (boss ? 1.35 : 1), left = sum, unit = P * (0.085 + 0.0006 * lv), gap = 250 - lv * 0.8;
		if (boss) { n = Math.round(sum * 0.34); out.push({ k: 7, s: 4, n: n, gap: 60 }); left = sum - work(7, 4, n, lv); }
		while (left > P * 0.12 && out.length < 60) {
			s = ri(g, lv < 4 ? 0 : 1, sz); if (boss && s > 2) s = 2;
			kd = lv < 3 ? 0 : W.kinds[ri(g, 0, W.kinds.length - 1)]; if (kd === 4 && s > 1) s = 1; if (kd === 8 && s > 2) s = 2;
			n = Math.round((s + 1.6) * (0.72 + 0.56 * rnd(g)) * unit); tot = work(kd, s, n) * (kd === 3 ? 1.5 : kd === 10 ? 1.15 : 1);
			while (tot > left * 1.25 && s > 0) { s--; n = Math.round(n * 0.7); tot = work(kd, s, n) * (kd === 3 ? 1.5 : kd === 10 ? 1.15 : 1); }
			if (tot > left * 1.25) n = Math.round(n * left / tot); left -= tot; out.push({ k: kd, s: s, n: Math.max(2, n), gap: Math.round(gap * (0.8 + 0.4 * rnd(g))) });
		}
		return out;
	}

	/* ---------- a game ----------
	   o: {mode: "l" level | "d" daily | "e" endless | "t" team rumble (3 minutes), lv, seed, shape, up, tp: 1 = teleport,
	       team: [{up, tp}, ...] two to four carts; levels and team rumble only}
	   g.ps = the carts: each has its own hearts, cannon and counts, and they drive through each other. Power-ups and coins are shared.
	   A squashed cart of a team comes back with one heart after REST steps if somebody else is still going. */
	var REST = 600;
	function make(o) {
		var S = SHAPES[o.shape ? 1 : 0], T = o.team && o.team.length > 1 && (o.mode === "l" || o.mode === "t") ? o.team.slice(0, TEAM) : null, g = { mode: o.mode, lv: o.lv || 0, seed: String(o.seed || ""), shape: o.shape ? 1 : 0, W: S.W, H: S.H, gy: S.gy, t: 0, ps: [], rocks: [], shots: [], drops: [], fires: [], coins: 0, sc: 0, lost: 0, pow: { rapid: 0, wide: 0, big: 0, slow: 0 }, over: 0, won: 0, id: 1, gl: 0, xp: 0, broke: 0, every: T ? TEVERY : EVERY, team: T ? T.length : 1, ev: [] };
		g.rs = hash((o.mode === "l" ? "play-" + o.lv : "rank-" + V + "-" + o.mode + "-" + g.seed)) | 0;
		(T || [{ up: o.up, tp: o.tp }]).forEach(function (q, i, A) { var u = o.mode === "l" ? gun(q.up) : rankGun(0), x = S.W * (i + 1) / (A.length + 1); g.ps.push({ i: i, x: x, tx: x, vx: 0, gun: u, hp: u.hp, max: u.hp, inv: 0, shield: u.start, cd: 0, tp: q.tp ? 1 : 0, out: 0, away: 0, sc: 0, broke: 0, coins: 0, lost: 0 }); });
		/* more carts, bigger numbers */
		g.more = 1 + 0.72 * (g.team - 1);
		g.q = o.mode === "l" ? plan(o.lv).map(function (r) { r.n = Math.round(r.n * g.more); return r; }) : []; g.all = 0; g.q.forEach(function (r) { g.all += work(r.k, r.s, r.n, g.lv); }); g.done = 0; g.next = 40; g.wave = 0;
		return g;
	}
	function parts(k) { return k === 8 ? 3 : 2; }
	function work(k, s, n) { var c = parts(k); return k === 4 || s === 0 ? n : k === 7 ? n + 2 * work(0, 2, Math.ceil(n / 5)) : n + c * work(k, s - 1, Math.ceil(n / c)); }
	function kindAt(g) { var m = g.t / 3600, a = [0, 0, 0, 4]; if (g.mode === "t") m *= 2; if (m > 0.5) a.push(6); if (m > 0.8) a.push(1, 5); if (m > 1.4) a.push(2, 9); if (m > 2) a.push(3, 2, 0); if (m > 2.6) a.push(8, 11); return a[ri(g, 0, a.length - 1)]; }
	function rock(g, k, s, n, x, y, vx, vy, inn) { var r = { id: g.id++, k: k, s: s, n: n, n0: n, r: R[s], x: x, y: y, vx: vx, vy: vy, in: inn, hit: 0, sp: rnd(g) - 0.5, v: ri(g, 0, 2), ang: 0, gh: inn ? 26 : 0 }; r.m = r.r * r.r * (k === 6 ? 0.35 : k === 3 ? 1.7 : k === 7 ? 3 : 1); g.rocks.push(r); return r; }
	function send(g, r) {
		var left = rnd(g) < 0.5, rr = R[r.s]; rock(g, r.k, r.s, r.n, left ? -rr : g.W + rr, g.H * (r.k === 7 ? 0.24 : 0.16 + 0.14 * rnd(g)) + (r.k === 7 ? 4 : 0), (left ? 1 : -1) * (r.k === 7 ? 0.2 : 0.26 + 0.14 * rnd(g)), 0, 0);
		if (r.k === 7) g.ev.push({ e: "boss" });
	}
	function spawn(g) {
		if (--g.next > 0 && !(g.mode === "l" && !g.rocks.length && g.next > 30 && (g.next = 30))) return;
		if (g.mode === "l") { if (!g.q.length) return; var r = g.q.shift(); send(g, r); g.next = g.q.length ? g.q[0].gap : 0; return; }
		var tm = g.mode === "t", m = g.t / 3600 * (tm ? 1.7 : 1), h = (1.7 + 3.4 * m + 3.2 * m * m) * (tm ? 1 + 0.25 * (g.team - 2) : 1), k = kindAt(g), s = ri(g, m < 0.25 ? 0 : 1, m < 0.6 ? 2 : 3); g.wave++;
		if (g.wave % 18 === 0) { send(g, { k: 7, s: 4, n: Math.round(95 * h) }); g.next = 420; return; }
		if (k === 4 && s > 1) s = 1; if (k === 8 && s > 2) s = 2; send(g, { k: k, s: s, n: Math.round((s + 1.6) * (3.4 + 2.4 * rnd(g)) * h) }); g.next = Math.floor((215 - 30 * (m > 4 ? 4 : m)) * (tm ? 0.8 : 1));
	}
	function drop(g, k, x, y, v) { g.drops.push({ id: g.id++, k: k, x: x, y: y, vx: (rnd(g) - 0.5) * 0.7, vy: -0.7 - rnd(g) * 0.4, v: v, t: 0 }); }
	function coins(g, r) { var n = r.k === 7 ? 14 : r.k === 4 ? 5 + r.s * 2 : 1 + (r.s > 1 ? 1 : 0), i; for (i = 0; i < n; i++) drop(g, -1, r.x, r.y, 1); }
	function burst(g, r) {
		var i, c, q, N = parts(r.k), v; g.broke++; if (r.by) r.by.broke++; g.ev.push({ e: "break", x: r.x, y: r.y, r: r.r, k: r.k, s: r.s, v: r.v, p: r.by ? r.by.i : 0 }); coins(g, r);
		if (r.k === 1) g.pow.slow = Math.max(g.pow.slow, 75);
		if (r.k !== 4 && r.s > 0) for (i = 0; i < N; i++) {
			c = r.k === 7 ? 2 : r.s - 1; q = Math.ceil(r.n0 / (r.k === 7 ? 5 : N)); v = 0.26 + 0.12 * rnd(g); if (N === 3 && i === 2) v *= 0.15;
			rock(g, r.k === 7 ? 0 : r.k, c, q, r.x, r.y, (i === 1 ? 1 : -1) * v, N === 3 && i === 2 ? -1.05 : -0.75, 1);
		}
		if (r.k === 5) { g.ev.push({ e: "boom", x: r.x, y: r.y, r: 30 }); g.rocks.forEach(function (b) { var dx = b.x - r.x, dy = b.y - r.y; if (b !== r && b.n > 0 && b.id < g.id - 2 && dx * dx + dy * dy < 900 + b.r * b.r) hurt(g, b, Math.ceil(r.n0 * 0.8), r.by); }); }
		if (rnd(g) < (r.k === 7 ? 1 : 0.085)) { q = ri(g, 0, 5); if (q === 5 && !g.ps.some(function (p) { return p.hp < p.max; })) q = ri(g, 0, 4); drop(g, q, r.x, r.y, 0); }
	}
	function hurt(g, r, d, p) {
		if (r.n <= 0) return; if (d > r.n) d = r.n; var a = r.n, th, q, i, k; r.n -= d; r.hit = 5; g.sc += d; g.done += d; if (p) { p.sc += d; r.by = p; }
		if (r.k === 7 && r.n > 0) { th = r.n0 / 4; if (Math.floor(a / th) !== Math.floor(r.n / th) && a < r.n0) { g.ev.push({ e: "angry", x: r.x, y: r.y }); q = Math.max(2, Math.ceil(r.n0 / 24)); k = g.mode === "l" ? THROWS[Math.floor((g.lv - 1) / 10)] : 0; for (i = 0; i < 2; i++) { rock(g, k, 0, q, r.x, r.y, (i ? 1 : -1) * 0.42, -1, 1); if (g.mode === "l") g.all += q; } } }
	}
	function here(p) { return !p.away && !p.out; }
	function ouch(g, p) {
		if (p.inv > 0 || g.over || !here(p)) return; if (p.shield) { p.shield = 0; p.inv = 90; g.ev.push({ e: "pop", p: p.i }); return; }
		p.hp--; p.lost++; g.lost++; p.inv = 130; g.ev.push({ e: "ouch", p: p.i });
		if (p.hp <= 0) { p.out = REST; if (!g.ps.some(here)) { g.over = 1; g.ev.push({ e: "over" }); } else g.ev.push({ e: "out", p: p.i }); }
	}
	function fire(g, p) {
		var u = p.gun, n = u.bar, i, w = 2.6; p.cd += u.rate * (g.pow.rapid > 0 ? 2 : 1) / 60; if (p.cd < 1) return; p.cd -= 1;
		for (i = 0; i < n; i++) g.shots.push({ x: p.x + (i - (n - 1) / 2) * w, y: g.gy - 13, vx: 0, p: p.i });
		if (g.pow.wide > 0) g.shots.push({ x: p.x - 2, y: g.gy - 12, vx: -0.42, p: p.i }, { x: p.x + 2, y: g.gy - 12, vx: 0.42, p: p.i });
		g.ev.push({ e: "fire", p: p.i });
	}
	function cl(v, a, b) { return v < a ? a : v > b ? b : v; }
	/* rocks bounce off each other: two discs, the heavier one gives way less. Fresh pieces (gh) fly apart first. The sideways speed stays
	   between a slow roll and a fast one, so no rock ever stops over the cart or shoots across the picture. */
	function clash(g) {
		var A = g.rocks, n = A.length, i, j, a, b, dx, dy, d, rr, v, m, e, o;
		for (i = 0; i < n; i++) { a = A[i]; if (a.n <= 0 || !a.in || a.gh > 0) continue; for (j = i + 1; j < n; j++) {
			b = A[j]; if (b.n <= 0 || !b.in || b.gh > 0) continue; dx = b.x - a.x; dy = b.y - a.y; rr = (a.r + b.r) * 0.96; d = dx * dx + dy * dy; if (d >= rr * rr) continue;
			d = Math.sqrt(d); if (d < 0.001) { dx = a.id < b.id ? 1 : -1; dy = 0; d = 1; } else { dx /= d; dy /= d; } m = b.m / (a.m + b.m); o = (rr - d) * 0.35; if (o > 0.8) o = 0.8;
			a.x -= dx * o * m; a.y -= dy * o * m; b.x += dx * o * (1 - m); b.y += dy * o * (1 - m); v = (b.vx - a.vx) * dx + (b.vy - a.vy) * dy; if (v >= 0) continue;
			e = a.k === 9 || b.k === 9 ? 2.5 : 1.92; a.vx += dx * v * e * m; a.vy += dy * v * e * m; b.vx -= dx * v * e * (1 - m); b.vy -= dy * v * e * (1 - m); pace(a); pace(b);
			if (v < -0.25) g.ev.push({ e: "clack", x: a.x + dx * a.r, y: a.y + dy * a.r, v: -v, k: a.k, k2: b.k, s: a.s > b.s ? b.s : a.s });
		} }
	}
	function pace(r) { var lo = r.k === 7 ? 0.12 : 0.18, hi = r.k === 7 ? 0.3 : r.k === 9 ? 0.72 : 0.58, v = r.vx < 0 ? -r.vx : r.vx; v = cl(v, lo, hi); r.vx = r.vx < 0 ? -v : v; r.vy = cl(r.vy, -1.9, 2.3); }
	/* where a place code stands */
	function spot(g, c) { return 7 + (g.W - 14) * c / 63; }
	/* one 60th of a second. c = where the finger is, 0 to 63 (left to right), read every g.every ticks only; in a team a list of them,
	   -1 = that player has left */
	function tick(g, c) {
		if (g.over || g.won) return; var i, j, r, s, d, f, dx, dy, k, p, q, dm; g.t++;
		if (c != null) for (i = 0; i < g.ps.length; i++) { p = g.ps[i]; q = typeof c === "number" ? c : c[i]; if (q === -1) { p.away = 1; continue; } if (q == null) continue; p.away = 0; p.tx = spot(g, q); }
		for (i = 0; i < g.ps.length; i++) {
			p = g.ps[i]; dx = p.tx - p.x; if (p.tp && (dx > 7 || dx < -7)) { g.ev.push({ e: "zip", x: p.x, to: p.tx, p: i }); p.x = p.tx; p.vx = 0; } else { d = p.tp ? 7 : 2.1; dx = cl(dx * 0.34, -d, d); p.x += dx; p.vx = dx; }
			if (p.inv > 0) p.inv--; if (p.out > 0 && g.team > 1 && --p.out === 0) { p.hp = 1; p.inv = 150; g.ev.push({ e: "back", p: i }); }
		}
		for (k in g.pow) if (g.pow[k] > 0) g.pow[k]--;
		if (g.team > 1 && !g.ps.some(here)) { g.over = 1; g.ev.push({ e: "over" }); return; }
		spawn(g); for (i = 0; i < g.ps.length; i++) if (here(g.ps[i])) fire(g, g.ps[i]); f = g.pow.slow > 0 ? 0.42 : 1;
		for (i = g.shots.length - 1; i >= 0; i--) {
			s = g.shots[i]; s.y -= 3.1; s.x += s.vx; if (s.y < -3 || s.x < 0 || s.x > g.W) { g.shots.splice(i, 1); continue; }
			for (j = 0; j < g.rocks.length; j++) { r = g.rocks[j]; if (r.n <= 0) continue; dx = s.x - r.x; dy = s.y - r.y; d = r.r + 1; if (dx * dx + dy * dy < d * d) { p = g.ps[s.p]; dm = p.gun.dmg * (g.pow.big > 0 ? 2 : 1); hurt(g, r, r.k === 3 ? Math.ceil(dm / 2) : dm, p); g.ev.push({ e: "hit", x: s.x, y: s.y, k: r.k, p: s.p }); g.shots.splice(i, 1); break; } }
		}
		for (i = 0; i < g.rocks.length; i++) {
			r = g.rocks[i]; if (r.hit > 0) r.hit--; if (r.gh > 0) r.gh--;
			if (r.n <= 0) continue; if (r.k === 10 && r.n < r.n0 && r.hit === 0 && (g.t + r.id) % 30 === 0) { d = Math.min(r.n0 - r.n, Math.ceil(r.n0 / 40)); r.n += d; if (g.mode === "l") g.done -= d; }
			r.x += r.vx * f; r.ang += (r.vx * 1.6 + r.sp * 0.2) * f / r.r;
			if (!r.in) { if (r.x > r.r && r.x < g.W - r.r) { r.in = 1; r.gh = 8; } continue; }
			if (r.x < r.r) { r.x = r.r; if (r.vx < 0) r.vx = -r.vx; } if (r.x > g.W - r.r) { r.x = g.W - r.r; if (r.vx > 0) r.vx = -r.vx; }
			d = r.k === 6 ? 0.4 : 1; r.vy += G * d * f; r.y += r.vy * f;
			if (r.y > g.gy - r.r) { r.y = g.gy - r.r; r.vy = -Math.sqrt(2 * G * d * (HOP[r.s] + (r.k === 6 || r.k === 9 ? 0.1 : 0)) * g.H); g.ev.push({ e: "thud", x: r.x, s: r.s, k: r.k }); if (r.k === 2 && r.s > 0) g.fires.push({ x: r.x, t: 85, vx: 0 }); if (r.k === 11 && r.s > 0) g.fires.push({ x: r.x, t: 62, vx: -0.62 }, { x: r.x, t: 62, vx: 0.62 }); }
		}
		clash(g);
		for (i = 0; i < g.rocks.length; i++) { r = g.rocks[i]; if (r.n <= 0 || !r.in) continue; if (r.y < r.r * 0.4 && r.vy < 0) r.vy *= 0.8; for (j = 0; j < g.ps.length; j++) { p = g.ps[j]; dx = r.x - p.x; if (dx < 0) dx = -dx; dx -= 6; if (dx < 0) dx = 0; dy = g.gy - 9 - r.y; if (dy < 0) dy = 0; d = r.r * 0.9; if (dx * dx + dy * dy < d * d) ouch(g, p); } }
		for (i = 0; i < g.rocks.length; i++) if (g.rocks[i].n <= 0) { r = g.rocks[i]; g.rocks.splice(i, 1); i--; burst(g, r); }
		for (i = g.fires.length - 1; i >= 0; i--) { s = g.fires[i]; s.x += s.vx * f; d = s.vx ? 7 : 8.5; if (s.t < (s.vx ? 58 : 80)) for (j = 0; j < g.ps.length; j++) { dx = s.x - g.ps[j].x; if (dx < d && dx > -d) ouch(g, g.ps[j]); } if (--s.t <= 0) g.fires.splice(i, 1); }
		for (i = g.drops.length - 1; i >= 0; i--) {
			s = g.drops[i]; s.t++; s.vy += 0.035; s.x += s.vx; s.y += s.vy; if (s.x < 3) { s.x = 3; s.vx = -s.vx; } if (s.x > g.W - 3) { s.x = g.W - 3; s.vx = -s.vx; } if (s.y > g.gy - 3) { s.y = g.gy - 3; s.vy = -s.vy * 0.4; s.vx *= 0.7; }
			for (p = null, q = 1e9, j = 0; j < g.ps.length; j++) { if (!here(g.ps[j])) continue; dx = g.ps[j].x - s.x; if (dx < 0) dx = -dx; if (dx < q) { q = dx; p = g.ps[j]; } }
			if (p) { dx = p.x - s.x; d = 9 + p.gun.mag; if (s.t > 25 && dx < d && dx > -d && s.y > g.gy - 24 - p.gun.mag) { s.x += dx * 0.12; if (dx < 9 && dx > -9 && s.y > g.gy - 17) { g.drops.splice(i, 1); take(g, s, p); continue; } } }
			if (s.t > 540) g.drops.splice(i, 1);
		}
		if (g.mode === "l" && !g.q.length && !g.rocks.length && !g.over) { g.won = 1; for (i = 0; i < g.drops.length; i++) if (g.drops[i].k < 0) g.coins++; g.ev.push({ e: "won" }); }
		if (g.mode !== "l" && g.t >= (g.mode === "t" ? TMAX * TEVERY : MAXIN * EVERY)) { g.over = 2; g.ev.push({ e: "over" }); }
	}
	function take(g, s, p) {
		if (s.k < 0) { g.coins++; p.coins++; g.ev.push({ e: "coin", x: s.x, y: s.y, p: p.i }); if (g.mode !== "l") { g.sc += 5; p.sc += 5; g.xp++; if (g.xp >= (8 + g.gl) * (g.team > 1 ? 1 + 0.3 * (g.team - 1) : 1)) { g.xp = 0; g.gl++; g.ps.forEach(function (q) { q.gun = rankGun(g.gl); }); g.ev.push({ e: "grow" }); } } return; }
		var P = POW[s.k]; g.ev.push({ e: "pow", k: s.k, x: s.x, y: s.y, p: p.i }); if (P.id === "heart") { if (p.hp < p.max) p.hp++; else { g.ps.some(function (q) { if (q !== p && !q.away && q.hp < q.max) { if (q.out) { q.out = 1; } else q.hp++; return true; } return false; }); } } else if (P.id === "shield") p.shield = 1; else g.pow[P.id] = Math.round(P.t * p.gun.long);
	}
	/* three stars without losing a heart; in a team one heart each is allowed on top */
	function stars(g) { var l = g.lost - (g.team - 1); return !g.won ? 0 : l <= 0 ? 3 : l === 1 ? 2 : 1; }
	function pay(g, i) { var m = g.lv > 60 ? pw(1.038, g.lv - 60) : 1; return Math.floor(g.coins * g.ps[i || 0].gun.gold / 10 * (1 + (g.lv - 1) * 0.11) * m) + (g.won ? Math.floor((10 + 4 * g.lv) * m) : 0); }

	/* ---------- a player for the tests and the "watch" button: looks ahead and dodges, else stands under a rock ---------- */
	function bot(g, o) {
		var best = -1e9, bc = 31, c, i, r, k, x, v, dx, T, y, rx, vy, vx, px; o = o || {}; var N = o.look || 60, me = g.ps[o.p || 0];
		for (c = 1; c < 63; c += 2) {
			x = 7 + (g.W - 14) * c / 63; v = -Math.abs(x - me.x) * 0.06 - Math.abs(x - g.W / 2) * 0.02; px = me.x;
			for (i = 0; i < g.ps.length; i++) if (g.ps[i] !== me && Math.abs(g.ps[i].x - x) < 14) v -= 1.5;
			for (i = 0; i < g.rocks.length; i++) {
				r = g.rocks[i]; if (!r.in) { dx = Math.abs(r.x + r.vx * 40 - x); if (dx < r.r) v += 2; continue; }
				rx = r.x; y = r.y; vy = r.vy; vx = r.vx; px = me.x;
				for (T = 0; T < N; T += 3) { rx += vx * 3; y += vy * 3; vy += G * (r.k === 6 ? 0.4 : 1) * 3; if (rx < r.r || rx > g.W - r.r) vx = -vx; if (y > g.gy - r.r) { y = g.gy - r.r; vy = -1.3; } dx = (x - px) * 0.7; if (me.tp) px = x; else px += dx > 6.3 ? 6.3 : dx < -6.3 ? -6.3 : dx; if (Math.abs(rx - px) < r.r + 8.5 && y + r.r > g.gy - 12) { v -= 60 - T * 0.5; break; } }
				dx = Math.abs(r.x + r.vx * 25 - x); if (dx < r.r * 0.8) v += 3 + (r.y / g.H) * 2;
			}
			for (i = 0; i < g.fires.length; i++) if (Math.abs(g.fires[i].x + g.fires[i].vx * 8 - x) < 10 || Math.abs(g.fires[i].x + g.fires[i].vx * 24 - x) < 8) v -= 40; else if ((g.fires[i].x - x) * (g.fires[i].x - me.x) < 0) v -= 25;
			for (i = 0; i < g.drops.length; i++) if (g.drops[i].y > g.gy - 30 && Math.abs(g.drops[i].x - x) < 6) v += g.drops[i].k < 0 ? 0.9 : 4;
			if (v > best) { best = v; bc = c; }
		}
		return bc;
	}

	/* ---------- ranked records ---------- */
	/* alone: i = one character (place 0 to 63) for every 4 steps, tp: 1 when the cart teleports. Team: p = the players, m = "0" slides or
	   "1" teleports for each of them, u = the seat of the one who saves it (each of the team may save the game once), i = p characters for every 6 steps ("~" = that player has left) */
	function record(g, inp, app, seat) { var o = { v: V, md: g.mode, w: g.shape, s: g.seed, sc: g.sc, n: Math.floor(g.t / 60), i: inp }; if (g.team > 1) { o.p = g.team; o.m = g.ps.map(function (p) { return p.tp; }).join(""); o.u = seat || 0; } else if (g.ps[0].tp) o.tp = 1; if (app) o.a = app; return o; }
	function code(c) { return typeof c === "number" ? AB[c] : c.map(function (x) { return x < 0 ? AWAY : AB[x]; }).join(""); }
	function verify(o) {
		var bad = function (e) { return { ok: false, err: e }; }, T, g, i, j, c, n, e;
		if (!o || typeof o !== "object" || o.v !== V) return bad("This game was played with another version of the rules."); if (o.md !== "d" && o.md !== "e" && o.md !== "t") return bad("Unknown kind of game."); T = o.md === "t";
		if (o.w !== 0 && o.w !== 1) return bad("Unknown shape."); if (typeof o.s !== "string" || !(o.md === "d" ? /^\d{4}-\d\d-\d\d$/ : /^[a-z0-9]{6,16}$/).test(o.s)) return bad("Bad seed.");
		if (T ? !(o.p === 2 || o.p === 3 || o.p === 4) || typeof o.m !== "string" || o.m.length !== o.p || !/^[01]+$/.test(o.m) || !(o.u >= 0 && o.u < o.p && Math.floor(o.u) === o.u) : o.tp !== undefined && o.tp !== 1) return bad("Unknown players."); n = T ? o.p : 1; e = T ? TEVERY : EVERY;
		if (typeof o.i !== "string" || o.i.length < 20 || o.i.length > (T ? TMAX * n : MAXIN) || o.i.length % n || !(T ? /^[A-Za-z0-9_~-]+$/ : /^[A-Za-z0-9_-]+$/).test(o.i)) return bad("Bad moves.");
		g = make({ mode: o.md, seed: o.s, shape: o.w, tp: o.tp, team: T ? o.m.split("").map(function (q) { return { tp: q === "1" }; }) : null });
		for (i = 0; i < o.i.length / n * e && !g.over; i++) { c = null; if (i % e === 0) { if (T) { c = []; for (j = 0; j < n; j++) c.push(AB.indexOf(o.i[i / e * n + j])); } else c = AB.indexOf(o.i[i / e]); } tick(g, c); g.ev.length = 0; }
		if (!g.over) return bad("The game does not end where it says."); if (Math.ceil(g.t / e) !== o.i.length / n) return bad("There are moves after the end."); if (g.sc !== o.sc) return bad("The replay gives another score.");
		return { ok: true, board: boardOf(o.md, o.w, o.s, T ? n : o.tp ? 1 : 0), sc: g.sc, n: Math.floor(g.t / 60), key: o.md + o.w + o.s + (T ? o.m + o.u : o.tp ? "t" : "") + o.i };
	}
	/* the two shapes play differently, and so do sliding and teleporting, so each has its own board. Team boards: x = how many players */
	function boardOf(md, w, s, x) { return md === "t" ? "t:" + x + ":" + w : (md === "d" ? "d:" + s + ":" + w : "e:" + w) + (x ? ":t" : ""); }
	function boardOk(k) { return /^((e|d:\d{4}-\d\d-\d\d):[01](:t)?|t:[234]:[01])$/.test(k); }
	function parseHistory(rows, acct) {
		var out = []; (rows || []).forEach(function (r) { var x = r && r[1], op = x && x.op, d; if (!op || op[0] !== "custom_json" || op[1].id !== ID || (op[1].required_posting_auths || [])[0] !== acct) return; try { d = JSON.parse(op[1].json); } catch (e) { return; } out.push({ trx: x.trx_id, ts: Date.parse(x.timestamp + "Z"), rec: d }); });
		return out;
	}
	return { ID: ID, V: V, LOW: LOW, EVERY: EVERY, MAXIN: MAXIN, TEVERY: TEVERY, TMAX: TMAX, TEAM: TEAM, REST: REST, AB: AB, AWAY: AWAY, SHAPES: SHAPES, R: R, KIND: KIND, KINDS: KINDS, POW: POW, WORLDS: WORLDS, BOSSES: BOSSES, LEVELS: LEVELS, UP: UP, upCost: upCost, dmgOf: dmgOf, gun: gun, rankGun: rankGun, plan: plan, make: make, tick: tick, stars: stars, pay: pay, bot: bot, here: here, spot: spot, work: work, dps: dps, secs: secs, code: code, record: record, verify: verify, boardOf: boardOf, boardOk: boardOk, parseHistory: parseHistory, hash: hash };
});
