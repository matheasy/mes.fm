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
		moon: { sky: ["#070a1f", "#27305e"], far: "#5b6488", mid: "#7a829f", near: "#989fb6", top: "#d3d7e4", g: "#a3a9bf", deep: "#565c78", wall: "#7f86a2", stone: "#b1b6c6", dark: 1, num: "#ffffff" },
		candy: { sky: ["#ff9ecb", "#fff0d9"], far: "#f7b6dc", mid: "#c9a2ee", near: "#8fd0c6", top: "#ffffff", g: "#f29bbd", deep: "#a24b7d", wall: "#d98ac0", stone: "#b8745a" },
		reef: { sky: ["#0b5f9e", "#37c3cf"], far: "#2b93b0", mid: "#1c7699", near: "#135a80", top: "#f6e3ae", g: "#d9ba7a", deep: "#7a6340", wall: "#2f7f8d", stone: "#7f9c9a" },
		jungle: { sky: ["#f2c14e", "#dff0b4"], far: "#a9c76d", mid: "#5f9d4f", near: "#2f6f3d", top: "#5dae3e", g: "#6d5233", deep: "#37281a", wall: "#6f7f52", stone: "#94947a" },
		clock: { sky: ["#3a2a35", "#d08a4a"], far: "#8d5f46", mid: "#6a4438", near: "#48302d", top: "#d8a24a", g: "#7a5540", deep: "#35231f", wall: "#6d4b3c", stone: "#9b7a5c", dark: 1 },
		sky: { sky: ["#232a55", "#8d8fd0"], far: "#7f86c4", mid: "#6169a9", near: "#474e8b", top: "#e9ecff", g: "#9aa2d2", deep: "#4a5190", wall: "#5b639f", stone: "#8c92ae", dark: 1 },
		star: { sky: ["#0c0620", "#5a1a63"], far: "#53235f", mid: "#3a1850", near: "#26103b", top: "#ffb35c", g: "#4b2452", deep: "#1a0a26", wall: "#3d1c4c", stone: "#74608f", dark: 1 } };
	var SOFT = /quarry|moon|candy|reef|jungle|sky/, FLAT = /canyon|clock/;
	function pal(k, w) { return k === 1 ? "#7fd4f5" : k === 2 ? "#4a3036" : k === 3 ? "#8d9db3" : k === 4 ? "#8a7a6c" : k === 5 ? "#c8473f" : k === 6 ? "#efe2c2" : k === 8 ? "#4f7fd0" : k === 9 ? "#f25fa8" : k === 10 ? "#5d7c43" : k === 11 ? "#3f3a66" : (W[w] || W.quarry).stone; }

	/* ---------- rocks ---------- */
	var kept = new Map();
	function shape(k, s, v) {
		var r = rng(k * 97 + s * 31 + v * 7 + 11), n = s === 0 ? 8 : s < 3 ? 10 : 12, j = k === 3 ? 0.05 : k === 6 ? 0.07 : k === 5 ? 0.04 : k === 1 ? 0.16 : k === 9 ? 0.02 : 0.13, P = { o: [], m: [], i: [], n: n, sp: [], cr: [], t: [] }, i, a;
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
			if (w === "volcano") veins(x, P, pt, R, "#ff7b2e", 0.5, 3); if (w === "star") veins(x, P, pt, R, "#ff6fd8", 0.5, 3); if (w === "jungle") cap(x, O, R, "#6fb043", "#3f7a2c", 0.3); if (w === "candy") cap(x, O, R, "#ffd3e8", "#ff8fc2", 0.4); if (w === "sky") cap(x, O, R, "#ffffff", "#c9d0f5", 0.26);
				if (w === "candy") P.sp.slice(0, 16).forEach(function (p) { z = pt(p, 0.95); x.save(); x.translate(z[0] * R, z[1] * R); x.rotate(p[2] * 6 + rot); x.fillStyle = ["#fff3a0", "#8ee6ff", "#ffffff", "#9dffb0"][Math.floor(p[3] * 4)]; x.fillRect(-R * 0.07, -R * 0.022, R * 0.14, R * 0.044); x.restore(); });
				if (w === "reef") P.sp.slice(0, 7).forEach(function (p) { z = pt(p, 0.9); var q = R * (0.07 + p[2] * 0.07); x.fillStyle = ["#ff8f7a", "#ffd27a", "#f27ab0"][Math.floor(p[3] * 3)]; x.beginPath(); for (var a = 0; a < 10; a++) x.lineTo(z[0] * R + Math.cos(a * PI / 5 + rot) * q * (a % 2 ? 0.45 : 1), z[1] * R + Math.sin(a * PI / 5 + rot) * q * (a % 2 ? 0.45 : 1)); x.closePath(); x.fill(); });
				if (w === "clock") { cog(x, -R * 0.12 * Math.cos(rot), -R * 0.12 * Math.sin(rot), R * 0.55, 10, "#d8a24a", "#7a5222", rot); cog(x, Math.cos(rot + 1) * R * 0.6, Math.sin(rot + 1) * R * 0.6, R * 0.25, 8, "#c98a5a", "#6a3d22", -rot * 2); }
			if (w === "cave") P.sp.slice(0, 4).forEach(function (p) { z = pt(p, 0.8); gem(x, z[0] * R, z[1] * R, R * (0.13 + p[2] * 0.08), p[3] > 0.5 ? "#c58cff" : "#6fd6ff", p[2] * 6); });
		}
		if (k === 1) { x.globalCompositeOperation = "screen"; var g = x.createRadialGradient(-R * 0.3, -R * 0.4, 0, 0, 0, R); g.addColorStop(0, "rgba(255,255,255,0.75)"); g.addColorStop(0.5, "rgba(140,225,255,0.12)"); g.addColorStop(1, "rgba(40,130,220,0.35)"); x.fillStyle = g; x.fillRect(-R, -R, 2 * R, 2 * R); x.globalCompositeOperation = "source-over"; x.strokeStyle = "rgba(255,255,255,0.6)"; x.lineWidth = R * 0.03; P.cr.slice(0, 3).forEach(function (l) { line(x, l, pt, R); }); }
		if (k === 2) { veins(x, P, pt, R, "#ff6a1f", 1, 8); g = x.createRadialGradient(0, 0, 0, 0, 0, R * 0.72); g.addColorStop(0, "rgba(255,170,40,0.62)"); g.addColorStop(1, "rgba(255,90,20,0)"); x.fillStyle = g; x.fillRect(-R, -R, 2 * R, 2 * R); }
		if (k === 3) { x.strokeStyle = "rgba(20,28,48,0.45)"; x.lineWidth = R * 0.05; x.beginPath(); M.forEach(function (p, i) { x[i ? "lineTo" : "moveTo"](p[0] * R * 1.02, p[1] * R * 1.02); }); x.closePath(); x.stroke(); M.forEach(function (p) { var X = p[0] * R * 1.23, Y = p[1] * R * 1.23, r = R * 0.055; x.fillStyle = "#3c465c"; x.beginPath(); x.arc(X + r * 0.25, Y + r * 0.35, r, 0, 7); x.fill(); x.fillStyle = "#dbe5f3"; x.beginPath(); x.arc(X, Y, r * 0.85, 0, 7); x.fill(); }); }
		if (k === 4) { x.fillStyle = "#33204f"; x.beginPath(); for (i = 0; i < 10; i++) { z = pt([i / 10 * 2 * PI, 0.62 + (i % 2) * 0.07]); x[i ? "lineTo" : "moveTo"](z[0] * R, z[1] * R); } x.closePath(); x.fill(); x.strokeStyle = "#e8d9ff"; x.lineWidth = R * 0.06; x.stroke(); for (i = 0; i < 13; i++) { z = pt([i * 2.4, 0.12 + (i / 13) * 0.46]); gem(x, z[0] * R, z[1] * R, R * 0.17, ["#b46bff", "#8a4dff", "#e59bff", "#6e8bff"][i % 4], i * 1.3 + rot); } }
		if (k === 5) { x.strokeStyle = "#ffd34d"; x.lineWidth = R * 0.14; x.beginPath(); x.arc(0, 0, R * 0.8, 0, 7); x.setLineDash([R * 0.3, R * 0.28]); x.lineDashOffset = -rot * R * 0.8; x.stroke(); x.setLineDash([]); }
		if (k === 6) { P.sp.slice(0, 15).forEach(function (p) { z = pt(p, 0.95); var r = R * (0.045 + p[2] * 0.075); x.fillStyle = "rgba(120,92,50,0.42)"; x.beginPath(); x.ellipse(z[0] * R, z[1] * R, r, r * 0.85, 0, 0, 7); x.fill(); x.strokeStyle = "rgba(255,255,255,0.6)"; x.lineWidth = R * 0.02; x.beginPath(); x.arc(z[0] * R, z[1] * R, r, 0.4, 2.6); x.stroke(); }); }
		if (k === 8) { for (i = 0; i < 3; i++) { var A3 = rot + i * 2 * PI / 3; x.strokeStyle = "rgba(10,20,70,0.55)"; x.lineWidth = R * 0.09; x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(A3) * R, Math.sin(A3) * R); x.stroke(); x.strokeStyle = "#bfe0ff"; x.lineWidth = R * 0.03; x.stroke(); z = [Math.cos(A3 + PI / 3) * R * 0.6, Math.sin(A3 + PI / 3) * R * 0.6]; x.fillStyle = ["#ffd34d", "#7df0c0", "#ff9ecb"][i]; x.beginPath(); x.arc(z[0], z[1], R * 0.13, 0, 7); x.fill(); } }
		if (k === 9) { g = x.createRadialGradient(-R * 0.2, -R * 0.3, R * 0.1, 0, 0, R); g.addColorStop(0, "#ffc2e0"); g.addColorStop(0.55, "#f25fa8"); g.addColorStop(1, "#b02a78"); x.fillStyle = g; x.fillRect(-R, -R, 2 * R, 2 * R); P.sp.slice(0, 9).forEach(function (p) { z = pt(p, 0.9); x.fillStyle = "rgba(255,255,255,0.4)"; x.beginPath(); x.arc(z[0] * R, z[1] * R, R * (0.03 + p[2] * 0.06), 0, 7); x.fill(); }); x.fillStyle = "rgba(255,255,255,0.75)"; x.beginPath(); x.ellipse(-R * 0.38, -R * 0.52, R * 0.25, R * 0.12, -0.6, 0, 7); x.fill(); }
		if (k === 10) { cap(x, O, R, "#8fd14c", "#4a8a2c", 0.62); P.sp.slice(0, 12).forEach(function (p, i) { z = pt(p, 0.9); x.fillStyle = i % 3 ? "#9fdc5a" : "#3f7a2c"; x.beginPath(); x.arc(z[0] * R, z[1] * R, R * (0.07 + p[2] * 0.08), 0, 7); x.fill(); }); P.sp.slice(12, 16).forEach(function (p) { z = pt(p, 0.75); x.fillStyle = "#fff"; x.beginPath(); for (var a = 0; a < 5; a++) { x.moveTo(z[0] * R, z[1] * R); x.arc(z[0] * R + Math.cos(a * 1.257) * R * 0.07, z[1] * R + Math.sin(a * 1.257) * R * 0.07, R * 0.05, 0, 7); } x.fill(); x.fillStyle = "#ffcf3a"; x.beginPath(); x.arc(z[0] * R, z[1] * R, R * 0.04, 0, 7); x.fill(); }); }
		if (k === 11) { veins(x, P, pt, R, "#5ad8ff", 1, 6); g = x.createRadialGradient(0, 0, 0, 0, 0, R * 0.6); g.addColorStop(0, "rgba(150,240,255,0.75)"); g.addColorStop(1, "rgba(90,150,255,0)"); x.fillStyle = g; x.fillRect(-R, -R, 2 * R, 2 * R); }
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

	/* and something on its head, by world */
	function hat(x, X, Y, R, w, t) {
		x.save(); x.translate(X, Y - R * 0.86); x.scale(R, R); x.lineJoin = x.lineCap = "round"; x.lineWidth = 0.045; x.strokeStyle = "#1a1020"; var i; function F(c) { x.fillStyle = c; x.fill(); x.stroke(); } function crown(c, j) { x.beginPath(); x.moveTo(-0.46, 0.1); x.lineTo(-0.52, -0.34); x.lineTo(-0.25, -0.12); x.lineTo(0, -0.45); x.lineTo(0.25, -0.12); x.lineTo(0.52, -0.34); x.lineTo(0.46, 0.1); x.closePath(); F(c); for (i = -1; i < 2; i++) { x.beginPath(); x.arc(i * 0.26, -0.02, 0.06, 0, 7); F(j); } }
		if (w === "canyon") { x.beginPath(); x.ellipse(0, 0.06, 0.78, 0.14, 0, 0, 7); F("#8a5a33"); x.beginPath(); x.moveTo(-0.36, 0.05); x.quadraticCurveTo(-0.38, -0.46, -0.14, -0.4); x.quadraticCurveTo(0, -0.3, 0.14, -0.4); x.quadraticCurveTo(0.38, -0.46, 0.36, 0.05); x.closePath(); F("#a56c3e"); x.fillStyle = "#ffd34d"; star(x, 0, -0.1, 0.12); }
		else if (w === "frost") { x.beginPath(); x.arc(0, 0.08, 0.5, PI, 0); x.closePath(); F("#e5304f"); rr(x, -0.58, 0, 1.16, 0.2, 0.1); F("#ffffff"); x.beginPath(); x.arc(0, -0.46, 0.13, 0, 7); F("#ffffff"); }
		else if (w === "volcano") { for (i = -1; i < 2; i += 2) { x.beginPath(); x.moveTo(i * 0.3, 0.1); x.quadraticCurveTo(i * 0.75, 0, i * 0.68, -0.48); x.quadraticCurveTo(i * 0.5, -0.2, i * 0.12, -0.02); x.closePath(); F("#f4e3c4"); } }
		else if (w === "moon") { x.strokeStyle = "#c9d6ff"; for (i = -1; i < 2; i += 2) { x.beginPath(); x.moveTo(i * 0.2, 0.05); x.quadraticCurveTo(i * 0.25, -0.3, i * 0.42, -0.4); x.stroke(); x.beginPath(); x.arc(i * 0.42, -0.42, 0.1, 0, 7); F("#8effc0"); } }
		else if (w === "candy") { rr(x, -0.58, -0.02, 1.16, 0.16, 0.08); F("#3a2030"); rr(x, -0.36, -0.55, 0.72, 0.58, 0.06); F("#3a2030"); rr(x, -0.36, -0.17, 0.72, 0.14, 0.01); F("#ff6fae"); }
		else if (w === "reef") { x.beginPath(); x.moveTo(-0.66, 0.1); x.quadraticCurveTo(-0.5, -0.5, 0, -0.5); x.quadraticCurveTo(0.5, -0.5, 0.66, 0.1); x.quadraticCurveTo(0, -0.14, -0.66, 0.1); x.closePath(); F("#26304f"); x.fillStyle = "#ffd34d"; star(x, 0, -0.26, 0.13); }
		else if (w === "jungle") { for (i = -2; i < 3; i++) { x.save(); x.rotate(i * 0.36); x.beginPath(); x.moveTo(0, 0.1); x.quadraticCurveTo(-0.15, -0.3, 0, -0.62); x.quadraticCurveTo(0.15, -0.3, 0, 0.1); F(["#e5304f", "#ffd34d", "#2f9e6d", "#20a4f3", "#ff8a1f"][i + 2]); x.restore(); } rr(x, -0.52, -0.02, 1.04, 0.17, 0.05); F("#e6ad27"); }
		else if (w === "clock") { x.beginPath(); x.arc(0, 0.1, 0.46, PI, 0); x.closePath(); F("#b07a3a"); x.save(); x.translate(0, -0.16); x.scale(0.2, 0.2); cog(x, 0, 0, 1, 8, "#ffd98a", "#6a3d22", t * 0.02); x.restore(); }
		else if (w === "sky") { [[-0.34, 0.02, 0.2], [0, -0.12, 0.3], [0.36, 0.02, 0.22]].forEach(function (q) { x.beginPath(); x.arc(q[0], q[1], q[2], 0, 7); x.fillStyle = "#f4f6ff"; x.fill(); }); x.beginPath(); x.moveTo(0.1, 0); x.lineTo(-0.1, 0.24); x.lineTo(0.02, 0.24); x.lineTo(-0.06, 0.44); x.lineTo(0.18, 0.16); x.lineTo(0.05, 0.16); x.closePath(); F("#ffd34d"); }
		else if (w === "cave") crown("#c9a4ff", "#6fd6ff"); else if (w === "star") crown("#ffcf3a", "#ff4f8f");
		else { x.beginPath(); x.moveTo(-0.5, 0.1); for (i = -5; i <= 5; i++) x.lineTo(i * 0.1, i % 2 ? -0.36 + Math.abs(i) * 0.03 : -0.08); x.lineTo(0.5, 0.1); x.closePath(); F("#5fa845"); }
		x.restore();
	}
	function star(x, X, Y, r) { x.beginPath(); for (var i = 0; i < 10; i++) { var a = i / 10 * 2 * PI - PI / 2, q = i % 2 ? r * 0.45 : r; x.lineTo(X + Math.cos(a) * q, Y + Math.sin(a) * q); } x.closePath(); x.fill(); }
	function cog(x, X, Y, r, n, c, dk, a) { x.save(); x.translate(X, Y); x.rotate(a || 0); x.beginPath(); for (var i = 0; i < n; i++) { var q = 2 * PI / n; [[0, 0.8], [0.18, 1], [0.5, 1], [0.68, 0.8]].forEach(function (z) { x.lineTo(Math.cos((i + z[0]) * q) * r * z[1], Math.sin((i + z[0]) * q) * r * z[1]); }); } x.closePath(); x.moveTo(r * 0.36, 0); x.arc(0, 0, r * 0.36, 0, 2 * PI, true); var g = x.createLinearGradient(-r, -r, r, r); g.addColorStop(0, lit(c, 0.3)); g.addColorStop(1, lit(c, -0.3)); x.fillStyle = g; x.fill("evenodd"); x.strokeStyle = dk; x.lineWidth = r * 0.07; x.stroke(); x.beginPath(); x.arc(0, 0, r * 0.58, 0, 7); x.strokeStyle = al(dk, 0.5); x.stroke(); x.restore(); }

	/* ---------- a place: drawn once for the size of the picture. m = {w, h, s (pixels a unit), x0, y0, W, gy} ---------- */
	function place(id, m) {
		var p = W[id], c = cvs(m.w, m.h), x = c.getContext("2d"), r = rng(L.hash(id)), gy = m.y0 + m.gy * m.s, g, i, k, u = Math.max(m.s, m.h / 190), X, Y;
		g = x.createLinearGradient(0, 0, 0, gy); g.addColorStop(0, p.sky[0]); g.addColorStop(1, p.sky[1]); x.fillStyle = g; x.fillRect(0, 0, m.w, m.h);
		function glow(X, Y, R, col, a) { var q = x.createRadialGradient(X, Y, 0, X, Y, R); q.addColorStop(0, al(col, a)); q.addColorStop(1, al(col, 0)); x.fillStyle = q; x.fillRect(X - R, Y - R, 2 * R, 2 * R); }
		if (id === "moon" || id === "cave" || id === "star") for (i = 0; i < 150; i++) { x.fillStyle = "rgba(255,255,255," + (0.15 + r() * 0.6) + ")"; k = u * (0.12 + r() * r() * 0.42); if (id === "cave") { k *= 0.8; x.fillStyle = "rgba(200,150,255," + r() * 0.35 + ")"; } x.beginPath(); x.arc(r() * m.w, r() * gy, k, 0, 7); x.fill(); }
		if (id === "quarry" || id === "frost") { glow(m.w * 0.78, gy * 0.2, u * 46, "#fffbe0", 0.95); for (i = 0; i < 6; i++) cloud(x, r() * m.w, gy * (0.08 + r() * 0.4), u * (6 + r() * 8), id === "frost" ? 0.55 : 0.8); }
		if (id === "canyon") { glow(m.w * 0.5, gy * 0.62, u * 70, "#fff3c0", 0.9); x.fillStyle = "#fff6d6"; x.beginPath(); x.arc(m.w * 0.5, gy * 0.62, u * 11, 0, 7); x.fill(); }
		if (id === "volcano") { glow(m.w * 0.5, gy * 0.66, u * 80, "#ff7a2a", 0.8); }
		if (id === "moon") { X = m.w * 0.24; Y = gy * 0.26; k = u * 13; glow(X, Y, k * 2, "#7fc4ff", 0.5); g = x.createRadialGradient(X - k * 0.4, Y - k * 0.4, 0, X, Y, k); g.addColorStop(0, "#a6e2ff"); g.addColorStop(0.55, "#3a86dc"); g.addColorStop(1, "#0f2a66"); x.fillStyle = g; x.beginPath(); x.arc(X, Y, k, 0, 7); x.fill(); x.save(); x.clip(); x.fillStyle = "#58b36d"; [[-0.3, -0.2, 0.42], [0.35, 0.3, 0.35], [0.1, -0.7, 0.3], [-0.5, 0.55, 0.28]].forEach(function (q) { x.beginPath(); x.ellipse(X + q[0] * k, Y + q[1] * k, q[2] * k, q[2] * k * 0.6, q[0] * 2, 0, 7); x.fill(); }); x.fillStyle = "rgba(255,255,255,0.6)"; [[-0.1, 0.1, 0.6], [0.3, -0.35, 0.5]].forEach(function (q) { x.beginPath(); x.ellipse(X + q[0] * k, Y + q[1] * k, q[2] * k, k * 0.06, -0.2, 0, 7); x.fill(); }); x.restore(); }
		if (id === "cave") { for (i = 0; i < 5; i++) glow(r() * m.w, gy * (0.3 + r() * 0.6), u * (20 + r() * 26), i % 2 ? "#9a4dff" : "#39b9ff", 0.34); }
		function at(a, b) { return a + r() * (b - a); }
		if (id === "frost") { x.save(); x.globalCompositeOperation = "screen"; for (i = 0; i < 3; i++) { x.beginPath(); for (X = 0; X <= m.w; X += m.w / 24) x.lineTo(X, gy * (0.16 + i * 0.08) + Math.sin(X / m.w * 7 + i * 2) * u * 7); for (X = m.w; X >= 0; X -= m.w / 24) x.lineTo(X, gy * (0.16 + i * 0.08) + Math.sin(X / m.w * 7 + i * 2) * u * 7 - u * 26); x.closePath(); g = x.createLinearGradient(0, 0, 0, gy * 0.42); g.addColorStop(0, "rgba(90,255,190,0)"); g.addColorStop(1, i % 2 ? "rgba(150,120,255,0.3)" : "rgba(90,255,190,0.3)"); x.fillStyle = g; x.fill(); } x.restore(); }
		if (id === "candy") { glow(m.w * 0.72, gy * 0.24, u * 50, "#fff7c9", 0.95); x.save(); x.globalAlpha = 0.5; x.lineWidth = u * 2.6; ["#ff6f91", "#ffb35c", "#fff08a", "#8fe8a0", "#7cc8ff", "#c29bff"].forEach(function (c, i) { x.strokeStyle = c; x.beginPath(); x.arc(m.w * 0.36, gy * 0.84, u * (74 - i * 2.6), PI, 0); x.stroke(); }); x.restore(); for (i = 0; i < 7; i++) { Y = gy * at(0.06, 0.45); X = r() * m.w; k = u * at(7, 14); x.globalAlpha = 0.5; cloud(x, X, Y + k * 0.12, k, 1); x.globalAlpha = 1; cloud(x, X, Y, k, 0.75); } }
		if (id === "reef") { x.save(); x.globalCompositeOperation = "screen"; for (i = 0; i < 9; i++) { X = (i + r()) / 8 * m.w; k = u * at(4, 14); g = x.createLinearGradient(0, 0, 0, gy); g.addColorStop(0, "rgba(190,255,250,0.34)"); g.addColorStop(1, "rgba(190,255,250,0)"); x.fillStyle = g; x.beginPath(); x.moveTo(X, 0); x.lineTo(X + k, 0); x.lineTo(X + k * 2.6 - u * 30, gy); x.lineTo(X - u * 36, gy); x.closePath(); x.fill(); } x.restore(); x.save(); x.translate(m.w * 0.72, gy * 0.56); x.scale(u, u); x.globalAlpha = 0.42; x.fillStyle = "#0e4a6e"; x.beginPath(); x.ellipse(0, 0, 26, 9, 0, 0, 7); x.fill(); x.beginPath(); x.moveTo(20, 0); x.lineTo(36, -11); x.lineTo(32, 0); x.lineTo(36, 9); x.closePath(); x.fill(); x.restore(); }
		if (id === "jungle") { glow(m.w * 0.62, gy * 0.3, u * 62, "#fff6c0", 0.95); for (i = 0; i < 4; i++) cloud(x, r() * m.w, gy * at(0.08, 0.3), u * at(6, 11), 0.5); }
		if (id === "clock") { glow(m.w * 0.5, gy * 0.6, u * 80, "#ffd08a", 0.7); [[0.14, 0.22, 24, 16], [0.34, 0.42, 14, 12], [0.86, 0.2, 30, 18], [0.66, 0.1, 13, 12], [0.95, 0.52, 18, 12]].forEach(function (q, i) { x.globalAlpha = 0.5; cog(x, m.w * q[0], gy * q[1], u * q[2], q[3], i % 2 ? "#8a5a3c" : "#a8763f", "#3a2420", i); }); x.globalAlpha = 1; X = m.w * 0.5; Y = gy * 0.33; k = u * 21; x.beginPath(); x.arc(X, Y, k * 1.12, 0, 7); x.fillStyle = "#b9842f"; x.fill(); x.beginPath(); x.arc(X, Y, k, 0, 7); x.fillStyle = "#fff3d2"; x.fill(); x.fillStyle = "#4a3026"; for (i = 0; i < 12; i++) { x.save(); x.translate(X, Y); x.rotate(i * PI / 6); x.fillRect(-k * 0.035, -k * 0.9, k * 0.07, k * (i % 3 ? 0.12 : 0.22)); x.restore(); } x.strokeStyle = "#4a3026"; x.lineCap = "round"; x.lineWidth = k * 0.09; x.beginPath(); x.moveTo(X, Y); x.lineTo(X - k * 0.38, Y - k * 0.26); x.stroke(); x.lineWidth = k * 0.055; x.beginPath(); x.moveTo(X, Y); x.lineTo(X + k * 0.34, Y - k * 0.62); x.stroke(); }
		if (id === "sky") { for (i = 0; i < 9; i++) { k = u * at(9, 19); X = r() * m.w; Y = gy * at(-0.02, 0.3); x.fillStyle = "rgba(40,44,92,0.5)"; x.beginPath(); x.ellipse(X, Y, k * 1.9, k * 0.7, 0, 0, 7); x.fill(); cloud(x, X, Y, k, 0.16); } [[0.2, 0.55, 15], [0.8, 0.44, 19], [0.52, 0.3, 10]].forEach(function (q) { var X = m.w * q[0], Y = gy * q[1], k = u * q[2]; x.fillStyle = "#565d9d"; x.beginPath(); x.moveTo(X - k, Y); x.lineTo(X + k, Y); x.lineTo(X + k * 0.35, Y + k * 0.7); x.lineTo(X + k * 0.05, Y + k * 1.25); x.lineTo(X - k * 0.4, Y + k * 0.6); x.closePath(); x.fill(); x.fillStyle = "rgba(20,20,70,0.22)"; x.beginPath(); x.moveTo(X, Y); x.lineTo(X + k, Y); x.lineTo(X + k * 0.35, Y + k * 0.7); x.lineTo(X + k * 0.05, Y + k * 1.25); x.closePath(); x.fill(); x.fillStyle = "#b8e0c0"; x.beginPath(); x.ellipse(X, Y, k * 1.04, k * 0.16, 0, 0, 7); x.fill(); tree(x, X - k * 0.35, Y, k * 0.3, "#4f9a86"); tree(x, X + k * 0.3, Y, k * 0.36, "#5fae90"); x.strokeStyle = "rgba(200,240,255,0.55)"; x.lineWidth = k * 0.07; x.beginPath(); x.moveTo(X + k * 0.7, Y); x.lineTo(X + k * 0.72, Y + k * 1.3); x.stroke(); }); }
		if (id === "star") { X = m.w * 0.74; Y = gy * 0.24; k = u * 17; glow(X, Y, k * 3.4, "#ff9a4a", 0.75); g = x.createRadialGradient(X, Y, 0, X, Y, k); g.addColorStop(0, "#fffbe0"); g.addColorStop(0.6, "#ffc34d"); g.addColorStop(1, "#ff7a3a"); x.fillStyle = g; x.beginPath(); x.arc(X, Y, k, 0, 7); x.fill(); X = m.w * 0.22; Y = gy * 0.34; k = u * 10; g = x.createLinearGradient(X - k, Y - k, X + k, Y + k); g.addColorStop(0, "#9be4ff"); g.addColorStop(1, "#3d3aa0"); x.strokeStyle = "rgba(255,200,240,0.75)"; x.lineWidth = u * 1.3; x.beginPath(); x.ellipse(X, Y, k * 2, k * 0.5, -0.35, PI, 0); x.stroke(); x.fillStyle = g; x.beginPath(); x.arc(X, Y, k, 0, 7); x.fill(); x.beginPath(); x.ellipse(X, Y, k * 2, k * 0.5, -0.35, 0, PI); x.stroke(); glow(m.w * 0.45, gy * 0.5, u * 50, "#b04bff", 0.35); }
		/* things that stand on the hills */
		function props(n, by, amp, col) {
			var i, X, Y, k, q; x.save(); x.lineCap = x.lineJoin = "round"; function each(d, f) { for (var i = 0, c = Math.max(2, Math.round(m.w / u / d)); i < c; i++) f((i + 0.15 + r() * 0.7) / c * m.w, by - amp * 0.35 + u * r() * 4, u * at(0.8, 1.25) * [0.6, 0.85, 1.2][n], i); }
			if (id === "quarry" && n === 1) { X = m.w * 0.2; Y = by - amp * 0.5; k = u * 1.1; x.fillStyle = "#e9dcc3"; x.beginPath(); x.moveTo(X - k * 3.4, Y); x.lineTo(X - k * 2, Y - k * 13); x.lineTo(X + k * 2, Y - k * 13); x.lineTo(X + k * 3.4, Y); x.closePath(); x.fill(); x.fillStyle = "#b5472a"; x.beginPath(); x.arc(X, Y - k * 13, k * 2.3, PI, 0); x.fill(); x.translate(X, Y - k * 13); x.rotate(0.4); for (i = 0; i < 4; i++) { x.rotate(PI / 2); x.fillStyle = "#8a5a33"; x.fillRect(-k * 0.2, 0, k * 0.4, k * 9); x.fillStyle = "rgba(255,255,255,0.85)"; x.fillRect(k * 0.2, k * 2, k * 1.9, k * 6.8); } }
			if (id === "canyon" && n > 0) each(34, function (X, Y, k) { x.strokeStyle = mix("#4d8a4a", col, n === 1 ? 0.5 : 0.15); x.lineWidth = k * 2.3; x.beginPath(); x.moveTo(X, Y + k * 5); x.lineTo(X, Y - k * 7); x.moveTo(X, Y - k); x.lineTo(X - k * 3.3, Y - k); x.lineTo(X - k * 3.3, Y - k * 4.4); x.moveTo(X, Y - k * 2.6); x.lineTo(X + k * 3.1, Y - k * 2.6); x.lineTo(X + k * 3.1, Y - k * 5.6); x.stroke(); });
			if (id === "frost" && n > 0) each(16, function (X, Y, k, i) { tree(x, X, Y + u * 3, k * 4.4, mix("#3d7486", col, n === 1 ? 0.5 : 0.1)); x.fillStyle = "rgba(255,255,255,0.85)"; for (i = 0; i < 3; i++) { x.beginPath(); x.moveTo(X, Y + u * 3 - k * 4.4 * (1.3 + i * 0.55)); x.lineTo(X + k * 1.1, Y + u * 3 - k * 4.4 * (0.95 + i * 0.55)); x.lineTo(X - k * 1.1, Y + u * 3 - k * 4.4 * (0.95 + i * 0.55)); x.closePath(); x.fill(); } });
			if (id === "volcano" && n === 2) each(30, function (X, Y, k, i) { x.strokeStyle = "#1c0b13"; x.lineWidth = k * 1.3; x.beginPath(); x.moveTo(X, Y + k * 5); x.lineTo(X + k * 0.6, Y - k * 6); x.moveTo(X, Y); x.lineTo(X - k * 3.4, Y - k * 4); x.moveTo(X + k * 0.4, Y - k * 3); x.lineTo(X + k * 3.4, Y - k * 7); x.stroke(); });
			if (id === "moon" && n === 1) { X = m.w * 0.7; Y = by - amp * 0.3; k = u * 1.5; x.strokeStyle = "#c9a24a"; x.lineWidth = k * 0.5; [-1, 1].forEach(function (d) { x.beginPath(); x.moveTo(X + d * k * 2, Y - k * 4); x.lineTo(X + d * k * 5, Y + k); x.stroke(); }); x.fillStyle = "#e6c15a"; x.fillRect(X - k * 3, Y - k * 6, k * 6, k * 3); x.fillStyle = "#dfe5f2"; rr(x, X - k * 2.4, Y - k * 10.4, k * 4.8, k * 4.6, k * 1.2); x.fill(); x.fillStyle = "#27305e"; x.beginPath(); x.arc(X, Y - k * 8.2, k * 1.1, 0, 7); x.fill(); X = m.w * 0.42; x.strokeStyle = "#dfe5f2"; x.lineWidth = k * 0.35; x.beginPath(); x.moveTo(X, Y + k); x.lineTo(X, Y - k * 8); x.stroke(); x.fillStyle = "#ff8a3d"; x.beginPath(); x.moveTo(X, Y - k * 8); x.lineTo(X + k * 5, Y - k * 6.6); x.lineTo(X, Y - k * 5); x.closePath(); x.fill(); }
			if (id === "candy" && n > 0) each(20, function (X, Y, k, i) {
				if (i % 3 === 0) { x.strokeStyle = "#ffffff"; x.lineWidth = k * 0.9; x.beginPath(); x.moveTo(X, Y + k * 6); x.lineTo(X, Y - k * 6); x.stroke(); var C = [["#ff5f8f", "#ffe0ea"], ["#39b9d8", "#e2fbff"], ["#9a6bff", "#efe5ff"]][i % 9 / 3]; x.fillStyle = C[1]; x.beginPath(); x.arc(X, Y - k * 9, k * 4.4, 0, 7); x.fill(); x.strokeStyle = C[0]; x.lineWidth = k * 1.1; x.beginPath(); for (q = 0; q < 40; q++) x.lineTo(X + Math.cos(q * 0.4) * q * 0.1 * k, Y - k * 9 + Math.sin(q * 0.4) * q * 0.1 * k); x.stroke(); }
				else if (i % 3 === 1) { x.fillStyle = ["#ffd34d", "#7be0a0", "#ff8f5a"][i % 9 % 3 === 1 ? Math.floor(i / 3) % 3 : 0]; x.beginPath(); x.moveTo(X - k * 4, Y + k * 4); x.quadraticCurveTo(X - k * 3.6, Y - k * 4.5, X, Y - k * 4.5); x.quadraticCurveTo(X + k * 3.6, Y - k * 4.5, X + k * 4, Y + k * 4); x.closePath(); x.fill(); x.fillStyle = "rgba(255,255,255,0.5)"; x.beginPath(); x.ellipse(X - k * 1.3, Y - k * 1.8, k * 0.7, k * 1.5, 0.4, 0, 7); x.fill(); }
				else { x.lineWidth = k * 1.9; x.strokeStyle = "#ffffff"; x.beginPath(); x.moveTo(X, Y + k * 5); x.lineTo(X, Y - k * 6); x.arc(X + k * 2.3, Y - k * 6, k * 2.3, PI, 0.2); x.stroke(); x.strokeStyle = "#e5304f"; x.setLineDash([k * 1.2, k * 1.5]); x.stroke(); x.setLineDash([]); } });
			if (id === "reef" && n > 0) each(13, function (X, Y, k, i) {
				if (i % 3 === 0) { x.strokeStyle = mix(["#ff7a6b", "#ffb04d", "#e86bb5"][Math.floor(i / 3) % 3], col, n === 1 ? 0.45 : 0.1); x.lineWidth = k * 1.5; (function br(X, Y, l, a, d) { var A = X + Math.cos(a) * l, B = Y + Math.sin(a) * l; x.beginPath(); x.moveTo(X, Y); x.lineTo(A, B); x.stroke(); if (d) { br(A, B, l * 0.72, a - 0.5, d - 1); br(A, B, l * 0.72, a + 0.5, d - 1); } })(X, Y + k * 5, k * 5, -PI / 2, 3); }
				else if (i % 3 === 1) { x.strokeStyle = mix("#2fb36a", col, n === 1 ? 0.5 : 0.2); x.lineWidth = k * 1.1; for (q = -1; q < 2; q++) { x.beginPath(); for (var j = 0; j < 9; j++) x.lineTo(X + q * k * 2 + Math.sin(j * 0.9 + q) * k, Y + k * 5 - j * k * 1.8); x.stroke(); } }
				else { x.fillStyle = mix("#b06be0", col, n === 1 ? 0.5 : 0.15); x.beginPath(); x.arc(X, Y + k * 2, k * 3.8, PI, 0); x.fill(); x.strokeStyle = "rgba(255,255,255,0.3)"; x.lineWidth = k * 0.4; for (q = 1; q < 4; q++) { x.beginPath(); x.arc(X, Y + k * 2, k * q, PI, 0); x.stroke(); } } });
			if (id === "jungle") { if (n === 0) { X = m.w * 0.34; Y = by - amp * 0.1; k = u * 1.5; for (i = 0; i < 5; i++) { x.fillStyle = mix(i % 2 ? "#a69f6e" : "#b8b07c", col, 0.15); x.fillRect(X - k * (16 - i * 2.9), Y - k * 4.4 * (i + 1), k * (32 - i * 5.8), k * 4.6); } x.fillStyle = "#4d4a30"; x.fillRect(X - k * 1.4, Y - k * 21, k * 2.8, k * 3.6); x.fillStyle = "rgba(60,54,30,0.3)"; x.fillRect(X - k * 2, Y - k * 17.6, k * 4, k * 18); }
				else each(17, function (X, Y, k, i) { var c = mix("#2f8a3d", col, n === 1 ? 0.35 : 0.05), h = k * at(9, 14); x.strokeStyle = "#6b4a2c"; x.lineWidth = k * 1.2; x.beginPath(); x.moveTo(X, Y + k * 5); x.quadraticCurveTo(X + k, Y - h * 0.4, X + k * 2.4, Y - h); x.stroke(); for (q = 0; q < 7; q++) { var a = PI + q * PI / 6; x.fillStyle = lit(c, q % 2 ? 0.12 : 0); x.beginPath(); x.moveTo(X + k * 2.4, Y - h); x.quadraticCurveTo(X + k * 2.4 + Math.cos(a) * k * 4, Y - h + Math.sin(a) * k * 5, X + k * 2.4 + Math.cos(a) * k * 7.5, Y - h + Math.sin(a) * k * 2 + k * 2.4); x.quadraticCurveTo(X + k * 2.4 + Math.cos(a) * k * 4, Y - h + Math.sin(a) * k * 2.6, X + k * 2.4, Y - h); x.fill(); } }); }
			if (id === "clock" && n > 0) each(26, function (X, Y, k, i) { if (i % 2) { x.fillStyle = lit(col, 0.08); x.fillRect(X - k * 1.7, Y - k * 11, k * 3.4, k * 18); x.fillStyle = "#c98a3a"; x.fillRect(X - k * 2.2, Y - k * 12, k * 4.4, k * 1.6); x.fillStyle = "rgba(255,210,120,0.75)"; x.fillRect(X - k * 0.7, Y - k * 7, k * 1.4, k * 1.8); } else cog(x, X, Y, k * 5, 10, "#b8823f", "#43291f", i); });
			if (id === "sky" && n > 0) for (i = 0; i < 8; i++) cloud(x, r() * m.w, by - amp * 0.1 + u * r() * 5, u * at(7, 13), n === 1 ? 0.3 : 0.5);
			if (id === "star" && n > 0) each(17, function (X, Y, k, i) { for (q = -1; q < 2; q++) { x.save(); x.shadowColor = "#ff8ad8"; x.shadowBlur = k * 3; gem(x, X + q * k * 2.6, Y + k * (1 + Math.abs(q)), k * (6 - Math.abs(q) * 2), ["#ff7ad0", "#ffb35c", "#8f7bff"][i % 3], q * 0.35); x.restore(); } });
			x.restore();
		}
		/* three rows of hills */
		[["far", 0.62, 30], ["mid", 0.76, 22], ["near", 0.9, 13]].forEach(function (q, n) {
			var col = p[q[0]], by = gy * q[1] + gy * 0.02, amp = u * q[2], st = u * (FLAT.test(id) ? 17 : 9), pts = [], X = -st, last = r();
			while (X < m.w + st * 2) { var h = FLAT.test(id) ? (last = r() < 0.45 ? r() : last) : r(); pts.push([X, by - h * amp]); if (FLAT.test(id)) { X += st * (0.5 + r() * 0.7); pts.push([X, by - h * amp + u * 0.6]); X += u * (1 + r() * 2); } else X += st * (0.7 + r() * 0.8); }
			if (id === "volcano" && n === 0) { X = m.w * 0.5; k = u * 44; pts = [[-5, by], [X - k * 1.15, by - u * 4], [X - k * 0.24, by - k * 1.05], [X - k * 0.1, by - k * 0.97], [X + k * 0.12, by - k * 0.99], [X + k * 0.25, by - k * 1.06], [X + k * 1.2, by - u * 3], [m.w + 5, by]]; }
			x.beginPath(); x.moveTo(-9, m.h); pts.forEach(function (t, i) { if (SOFT.test(id)) { if (!i) x.lineTo(t[0], t[1]); else { var o = pts[i - 1]; x.quadraticCurveTo(o[0], o[1], (o[0] + t[0]) / 2, (o[1] + t[1]) / 2); } } else x.lineTo(t[0], t[1]); }); x.lineTo(m.w + 9, m.h); x.closePath();
			g = x.createLinearGradient(0, by - amp, 0, by + amp * 0.8); g.addColorStop(0, lit(col, 0.1)); g.addColorStop(1, mix(col, p.sky[1], 0.35 - n * 0.1)); x.fillStyle = g; x.fill();
			if (!SOFT.test(id)) { x.save(); x.clip(); for (i = 1; i < pts.length - 1; i++) { if (pts[i][1] > pts[i - 1][1] || pts[i][1] > pts[i + 1][1]) continue; x.beginPath(); x.moveTo(pts[i][0], pts[i][1]); x.lineTo(pts[i + 1][0], pts[i + 1][1] + u); x.lineTo(pts[i + 1][0], m.h); x.lineTo(pts[i][0] + u * 3, m.h); x.closePath(); x.fillStyle = "rgba(10,5,40,0.1)"; x.fill(); if (id === "frost") { x.beginPath(); x.moveTo(pts[i][0], pts[i][1]); x.lineTo(pts[i][0] - u * 2.6, pts[i][1] + u * 4.5); x.lineTo(pts[i][0] - u * 0.6, pts[i][1] + u * 3.2); x.lineTo(pts[i][0] + u * 0.6, pts[i][1] + u * 5); x.lineTo(pts[i][0] + u * 2.8, pts[i][1] + u * 4); x.closePath(); x.fillStyle = "rgba(255,255,255,0.88)"; x.fill(); } } x.restore(); }
			if (id === "volcano" && n === 0) { X = m.w * 0.5; k = u * 44; x.save(); x.shadowColor = "#ff8a2a"; x.shadowBlur = u * 5; x.strokeStyle = "#ff7a2a"; x.lineWidth = u * 1.4; [[-0.02, -0.12, -0.3], [0.05, 0.16, 0.2]].forEach(function (q) { x.beginPath(); x.moveTo(X + q[0] * k, by - k * 0.98); x.quadraticCurveTo(X + q[1] * k, by - k * 0.6, X + q[2] * k, by - k * 0.1); x.stroke(); }); x.fillStyle = "#ffd36b"; x.beginPath(); x.ellipse(X, by - k * 0.98, k * 0.13, k * 0.025, 0, 0, 7); x.fill(); x.restore(); }
			props(n, by, amp, col);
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
		if (id === "jungle") { for (i = 0; i < m.w / u / 13; i++) { X = r() * m.w; k = u * at(7, 30); x.strokeStyle = i % 2 ? "#2f6f3d" : "#4b8f3c"; x.lineWidth = u * 0.8; x.beginPath(); x.moveTo(X, -2); x.quadraticCurveTo(X + u * 2, k * 0.5, X, k); x.stroke(); for (j = 1; j < 5; j++) { x.fillStyle = "#5dae3e"; x.beginPath(); x.ellipse(X + (j % 2 ? 1 : -0.4) * u, k * j / 4.6, u * 1.4, u * 0.7, j, 0, 7); x.fill(); } } }
		if (id === "jungle" || id === "candy") for (i = 0; i < m.w / u / 2.6; i++) { X = r() * m.w; if (id === "jungle") { x.strokeStyle = r() < 0.5 ? "#3f8f34" : "#83cc55"; x.lineWidth = u * 0.4; x.beginPath(); x.moveTo(X, gy + u * 0.5); x.quadraticCurveTo(X, gy - u, X + (r() - 0.5) * u * 3, gy - u * at(1, 2.2)); x.stroke(); } else { x.fillStyle = ["#ff6f91", "#ffd34d", "#7cc8ff", "#8fe8a0", "#c29bff"][i % 5]; x.save(); x.translate(X, gy + u * at(0.8, 2)); x.rotate(r() * 6); x.fillRect(-u * 0.6, -u * 0.17, u * 1.2, u * 0.34); x.restore(); } }
		if (id === "reef") for (i = 0; i < m.w / u / 11; i++) { X = r() * m.w; x.fillStyle = ["#ff8f7a", "#ffffff", "#f27ab0"][i % 3]; star(x, X, gy + u * at(3.4, 7), u * at(0.9, 1.7)); }
		if (id === "clock") for (i = 0; i < m.w / u / 24; i++) cog(x, r() * m.w, gy + u * at(8, 17), u * at(3, 6), 10, "#a8763f", "#3a2420", i);
		if (id === "star" || id === "volcano") { x.save(); x.shadowColor = id === "star" ? "#ff6fd8" : "#ff7a2a"; x.shadowBlur = u * 3; x.strokeStyle = id === "star" ? "#ff8ae0" : "#ff8a3a"; x.lineWidth = u * 0.6; for (i = 0; i < m.w / u / 24; i++) { X = r() * m.w; Y = gy + u * at(5, 8); x.beginPath(); x.moveTo(X, Y); for (j = 0; j < 4; j++) { X += u * at(2, 5); Y += u * at(-1.5, 2.5); x.lineTo(X, Y); } x.stroke(); } x.restore(); }
		/* rails for the cart */
		for (X = m.x0; X < m.x0 + m.W * m.s; X += u * 4.4) { x.fillStyle = "#6e4a2c"; x.fillRect(X, gy - u * 0.05, u * 2, u * 1.05); x.fillStyle = "rgba(255,255,255,0.18)"; x.fillRect(X, gy - u * 0.05, u * 2, u * 0.25); }
		x.fillStyle = "#59647a"; x.fillRect(m.x0, gy - u * 0.55, m.W * m.s, u * 0.62); x.fillStyle = "#c8d3e4"; x.fillRect(m.x0, gy - u * 0.55, m.W * m.s, u * 0.2);
		g = x.createRadialGradient(m.w / 2, m.h * 0.46, Math.min(m.w, m.h) * 0.35, m.w / 2, m.h * 0.46, Math.max(m.w, m.h) * 0.75); g.addColorStop(0, "rgba(5,0,30,0)"); g.addColorStop(1, "rgba(5,0,30,0.34)"); x.fillStyle = g; x.fillRect(0, 0, m.w, m.h);
		return c;
	}
	/* what moves in the air of a place; t = steps, drawn over the background every frame (no state: the place follows from t) */
	var AIR = { quarry: [16, "#f3ffe0", 0.5], canyon: [16, "#ffe9c0", 0.45], frost: [44, "#ffffff", 0.9], cave: [22, "#a9e6ff", 0.8], volcano: [34, "#ffb04a", 0.9], moon: [0], candy: [26, "#ffffff", 0.9], reef: [26, "#d8fbff", 0.75], jungle: [20, "#f2ff9a", 0.85], clock: [18, "#ffe2a8", 0.6], sky: [46, "#cfe0ff", 0.5], star: [30, "#ffc4f2", 0.9] };
	function air(x, m, id, t) {
		var q = AIR[id] || [0], n = q[0], i, a, b, X, Y, u = Math.max(m.s, m.h / 190), gy = m.y0 + m.gy * m.s; x.save(); x.fillStyle = x.strokeStyle = q[1]; x.lineWidth = u * 0.25; x.globalAlpha = q[2];
		for (i = 0; i < n; i++) {
			a = (i * 0.6180339) % 1; b = (i * 0.7548777) % 1;
			if (id === "frost" || id === "candy") { X = (a + t * 0.00022 * (1 + b) + Math.sin(t * 0.012 + i) * 0.012) % 1; Y = (b + t * 0.0011 * (0.7 + a)) % 1; x.beginPath(); if (id === "candy") x.fillStyle = ["#ffffff", "#fff08a", "#9be4ff", "#ffb3d4"][i % 4]; x.arc(X * m.w, Y * gy, u * (0.25 + b * 0.4), 0, 7); x.fill(); }
			else if (id === "sky") { X = (a + 1 - t * 0.0022 % 1) % 1; Y = (b + t * 0.016 * (0.8 + a * 0.4)) % 1; x.beginPath(); x.moveTo(X * m.w, Y * gy); x.lineTo(X * m.w - u * 0.7, Y * gy + u * 4); x.stroke(); }
			else if (id === "reef" || id === "volcano" || id === "star") { X = a + Math.sin(t * 0.02 + i * 2) * 0.01; Y = 1 - (b + t * 0.0012 * (0.6 + a)) % 1; x.globalAlpha = q[2] * Math.min(1, Y * 3); x.beginPath(); x.arc(X * m.w, Y * gy, u * (0.25 + b * (id === "reef" ? 0.9 : 0.4)), 0, 7); if (id === "reef") x.stroke(); else x.fill(); }
			else { X = (a + t * 0.00016 * (b - 0.3) + 1 + Math.sin(t * 0.008 + i) * 0.02) % 1; Y = 0.25 + 0.7 * b + Math.sin(t * 0.011 + i * 1.7) * 0.03; x.globalAlpha = q[2] * (0.35 + 0.65 * Math.abs(Math.sin(t * 0.02 + i * 1.3))); x.beginPath(); x.arc(X * m.w, Y * gy, u * (0.28 + a * 0.3), 0, 7); x.fill(); }
		}
		if (id === "reef") for (i = 0; i < 5; i++) { a = i % 2 ? 1 : -1; X = ((i * 0.23 + t * 0.00042 * (1 + i * 0.16)) % 1.2 - 0.1) * m.w; if (a < 0) X = m.w - X; Y = gy * (0.22 + i * 0.13) + Math.sin(t * 0.02 + i) * u * 2; x.save(); x.globalAlpha = 0.8; x.translate(X, Y); x.scale(u * 1.1 * a, u * 1.1); x.fillStyle = ["#ffb04d", "#ff7a6b", "#ffe27a", "#8fe8ff", "#d59bff"][i]; x.beginPath(); x.ellipse(0, 0, 3.4, 1.9, 0, 0, 7); x.fill(); x.beginPath(); x.moveTo(-2.8, 0); x.lineTo(-5.4, -1.9 + Math.sin(t * 0.3 + i) * 0.5); x.lineTo(-5.4, 1.9 + Math.sin(t * 0.3 + i) * 0.5); x.closePath(); x.fill(); x.fillStyle = "#1a1020"; x.beginPath(); x.arc(1.9, -0.4, 0.4, 0, 7); x.fill(); x.restore(); }
		if (id === "quarry" || id === "canyon" || id === "jungle") for (i = 0; i < 3; i++) { X = ((i * 0.37 + t * 0.0005) % 1.2 - 0.1) * m.w; Y = gy * (0.14 + i * 0.09); a = Math.sin(t * 0.16 + i * 2) * u * 1.3; x.globalAlpha = 0.6; x.strokeStyle = "#2b211c"; x.lineWidth = u * 0.45; x.beginPath(); x.moveTo(X - u * 2.4, Y - a); x.quadraticCurveTo(X - u, Y - u * 0.5, X, Y); x.quadraticCurveTo(X + u, Y - u * 0.5, X + u * 2.4, Y - a); x.stroke(); }
		if (id === "moon" || id === "star") { a = t % 420 / 42; if (a < 1) { X = m.w * (0.15 + 0.6 * ((Math.floor(t / 420) * 0.618) % 1)); x.globalAlpha = 1 - a; x.strokeStyle = "#ffffff"; x.lineWidth = u * 0.5; x.beginPath(); x.moveTo(X + a * u * 40, gy * 0.1 + a * u * 18); x.lineTo(X + a * u * 40 - u * 9, gy * 0.1 + a * u * 18 - u * 4); x.stroke(); } }
		x.restore();
	}
	function cloud(x, X, Y, s, a) { x.fillStyle = "rgba(255,255,255," + a + ")"; x.beginPath(); [[0, 0, 1], [-1, 0.25, 0.7], [1, 0.22, 0.75], [-1.7, 0.45, 0.4], [1.8, 0.45, 0.42]].forEach(function (q) { var A = X + q[0] * s * 0.8, B = Y + q[1] * s * 0.7, k = q[2] * s * 0.62; x.moveTo(A + k, B); x.arc(A, B, k, 0, 2 * PI); }); x.fill(); }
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
		{ id: "panda", name: "Panda", c: "#f2f2f5", t: "#2b2b35", need: 50 }, { id: "tiger", name: "Tiger", c: "#f2912b", t: "#3a2418", need: 75, str: 1 }, { id: "night", name: "Night", c: "#33355c", t: "#8ef0ff", need: 105, gl: 1 }, { id: "gold", name: "Gold", c: "#e6ad27", t: "#fff3b0", need: 150, gl: 1 },
		{ id: "candy", name: "Candy", c: "#ff7fb6", t: "#ffffff", need: 180, str: 1 }, { id: "coral", name: "Coral", c: "#ff7a5c", t: "#bff6ff", need: 210 }, { id: "moss", name: "Moss", c: "#4f8a3c", t: "#d9ff9a", need: 240, str: 1 }, { id: "brass", name: "Brass", c: "#a8763f", t: "#ffe2a0", need: 270 }, { id: "storm", name: "Storm", c: "#4a55a8", t: "#aef0ff", need: 300, gl: 1, str: 1 }, { id: "nova", name: "Nova", c: "#7a1f8a", t: "#ffb35c", need: 340, gl: 1 }];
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
	window.MESRockArt = { rock: rock, face: face, hat: hat, air: air, star: star, place: place, cart: cart, CARTS: CARTS, item: item, heart: heart, flame: flame, WORLD: W, pal: pal, mix: mix, lit: lit, al: al, cvs: cvs, rr: rr, forget: function () { kept.clear(); } };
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
	var gap = { fire: 0.09, hit: 0.05, thud: 0.07, coin: 0.035, break: 0.03, clack: 0.06, boing: 0.07, spark: 0.1 };
	var F = {
		fire: function () { hiss("bandpass", 1500, 700, 1.2, 0.1, 0.05); tone("triangle", 420, 190, 0.07, 0.06); },
		hit: function (k) { if (k === 3) tone("square", 1700 + Math.random() * 300, 1500, 0.035, 0.06); else hiss("bandpass", 2600 + Math.random() * 900, 0, 2.5, 0.12, 0.03); },
		thud: function (s) { tone("sine", 105 - s * 14, 42, 0.16 + s * 0.11, 0.17 + s * 0.04); hiss("lowpass", 420, 120, 0.8, 0.12 + s * 0.06, 0.12); },
		break: function (s) { var i; for (i = 0; i < 3 + s; i++) hiss("bandpass", 700 + Math.random() * 1900 - s * 90, 0, 1.4, 0.34 - i * 0.03, 0.05 + Math.random() * 0.06, i * 0.022); tone("sine", 190 - s * 26, 55, 0.4, 0.2); },
		clack: function (s) { var f = 950 - s * 190 + Math.random() * 160; tone("triangle", f, f * 0.7, 0.13 + s * 0.05, 0.05); hiss("bandpass", f * 1.7, 0, 3, 0.13 + s * 0.05, 0.035); },
		boing: function () { var f = 190 + Math.random() * 60; tone("sine", f, f * 2.1, 0.24, 0.1); tone("sine", f * 2.1, f * 1.3, 0.14, 0.12, 0.09); },
		spark: function () { tone("sawtooth", 1500, 260, 0.1, 0.16); hiss("highpass", 4200, 0, 1, 0.2, 0.14); },
		zip: function () { tone("sine", 380, 1700, 0.2, 0.09); tone("triangle", 1700, 900, 0.1, 0.09, 0.07); },
		back: function () { [330, 494, 659].forEach(function (f, i) { tone("triangle", f, 0, 0.2, 0.2, i * 0.07); }); },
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

/* MES Rock Rumble team play (window.MESRockNet): 2 to 4 players, browser to browser (WebRTC). mes.fm/api/car-room.js (the Car Sandbox's
   signalling, unchanged) only swaps the two connection texts; the room is marked with map "rockrumble-<rules version>". On localhost or with
   ?mock=1 a localStorage stand-in does that, so two tabs can play. Star layout: every guest is connected to the host only.
   The game is lockstep: guests send where their finger is, the host writes one "turn" (a letter for each player) every 6 steps, plays it
   and passes it on, and everybody works the same game out from the turns. So nobody can send a wrong score, and the host never waits.
   Everything that comes in is checked here (names by the avatar kit's filter). No chat and no list of rooms: children play this.
     T = MESRockNet.make({hello() -> my card, clean(card) -> card, status(text), lobby(), start(o), turn(text, check), hold(on), gone(seat), end(text)})
     T.host() T.join(code) T.leave() T.me() (my card changed) T.start(o) T.turn(text, check) T.aim(letter) T.hold(on) T.back(); T.room = {code, host, seat, cards, pick, aims} | null */
(function () {
	"use strict";
	var L = window.MESRock, MARK = "rockrumble-" + L.V, MOCK = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) || /[?&]mock=1/.test(location.search), ICE = [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun.cloudflare.com:3478" }], MK = "mes-rockrumble:room:", ABC = "abcdefghjkmnpqrstuvwxyz23456789";
	function rand(n, abc) { var q = new Uint8Array(n), s = ""; crypto.getRandomValues(q); q.forEach(function (b) { s += abc[b % abc.length]; }); return s; }
	function parse(t) { var m = /(?:#team=|^)([a-hj-km-np-z2-9]{6})$/.exec(String(t || "").trim().toLowerCase().replace(/^([a-z0-9]{3})[ -]([a-z0-9]{3})$/, "$1$2")); return m ? m[1] : ""; }
	function mget(k) { try { return JSON.parse(localStorage.getItem(MK + k)); } catch (e) { return null; } }
	function mset(k, v) { try { if (v == null) localStorage.removeItem(MK + k); else localStorage.setItem(MK + k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
	function mock(op, b) {
		var r = b.code ? mget(b.code) : null, no = { ok: false, body: { error: "There is no team with that code." } }, k;
		if (op === "info") return r ? { ok: true, body: r } : no; if (op === "new") { k = rand(6, ABC); mset(k, { host: b.peer, name: b.name, room: b.room }); return { ok: true, body: { code: k } }; }
		if (op === "send") { if (!r) return no; k = b.code + ":" + b.to; var l = mget(k) || []; l.push({ from: b.from, kind: b.kind, sdp: b.sdp, name: b.name }); mset(k, l); return { ok: true, body: {} }; }
		if (op === "recv") { k = b.code + ":" + b.peer; var m = mget(k) || []; mset(k, null); return { ok: true, body: { msgs: m, alive: !!r } }; } if (op === "close" && r && r.host === b.peer) mset(b.code, null); return { ok: true, body: {} };
	}
	function sig(op, b) {
		if (MOCK) return new Promise(function (res) { setTimeout(function () { res(mock(op, b)); }, 30); });
		return (op === "info" ? fetch("/api/car-room?code=" + encodeURIComponent(b.code), { cache: "no-store" }) : fetch("/api/car-room", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.assign({ act: op }, b)), keepalive: op === "close" })).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, body: j }; }); }, function () { return { ok: false, body: { error: "Could not reach mes.fm. Are you connected to the internet?" } }; });
	}
	function gathered(pc) { return new Promise(function (res) { if (pc.iceGatheringState === "complete") return res(); var t = setTimeout(res, 3500); pc.addEventListener("icegatheringstatechange", function () { if (pc.iceGatheringState === "complete") { clearTimeout(t); res(); } }); }); }

	function make(cb) {
		var T = { room: null, mock: MOCK, parse: parse }, R = null;
		function link(peer) { var K = { peer: peer, seat: 0, pc: new RTCPeerConnection({ iceServers: ICE }), dc: null, open: false, card: null }; K.pc.onconnectionstatechange = function () { if (/failed|closed/.test(K.pc.connectionState)) gone(K); }; return K; }
		function wire(K, dc) { if (dc.label !== "r") return; K.dc = dc; dc.onopen = function () { K.open = true; if (!R) return; if (!R.host) send(K, { t: "hello", rk: L.V, card: cb.hello() }); }; dc.onclose = function () { gone(K); }; dc.onmessage = function (e) { if (typeof e.data !== "string" || e.data.length > 30000) return; var o; try { o = JSON.parse(e.data); } catch (x) { return; } if (o && typeof o === "object" && R) (R.host ? fromGuest : fromHost)(K, o); }; }
		function send(K, o) { if (K && K.dc && K.dc.readyState === "open") try { K.dc.send(JSON.stringify(o)); } catch (e) { /* closing */ } }
		function all(o) { if (R && R.host) R.links.forEach(function (K) { if (K.card) send(K, o); }); }
		function drop(K) { K.gone = 1; try { K.pc.close(); } catch (e) { /* closed */ } }
		function gone(K) {
			if (K.gone) return; drop(K); if (!R) return;
			if (R.host) { R.links = R.links.filter(function (q) { return q !== K; }); if (!K.card) return; R.cards[K.seat] = null; R.aims[K.seat] = -1; cb.gone(K.seat); lobby(); }
			else if (R.link === K) end(K.card ? "The team has ended: " + (R.cards[0] ? R.cards[0].name : "the host") + " has left or the connection was lost." : "The direct connection did not open. Some school, work or mobile networks do not allow it. Try the same Wi-Fi.");
		}
		function end(t) { var was = R; if (!R) return; R = T.room = null; clearTimeout(was.poll); if (was.host) { sig("close", { code: was.code, peer: was.peer }); was.links.forEach(drop); } else if (was.link) drop(was.link); if (t != null) cb.end(t); }
		/* seats close up only between games: the cards keep their place while a game runs */
		function lobby() { if (!R) return; if (R.host) { if (!R.on) { var n = 1, c = [R.cards[0]], a = [31]; R.links.forEach(function (K) { if (K.card) { K.seat = n++; c.push(K.card); a.push(31); } }); R.cards = c; R.aims = a; } R.links.forEach(function (K) { if (K.card) send(K, { t: "lobby", cards: R.cards, seat: K.seat, pick: R.pick, on: R.on ? 1 : 0 }); }); } cb.lobby(); }
		function fromGuest(K, o) {
			if (o.t === "hello") { if (K.card) return; if (o.rk !== L.V) { send(K, { t: "no", x: "You two have different versions of the game. Reload the page on both devices." }); setTimeout(gone, 400, K); return; } if (R.on) { send(K, { t: "no", x: "They are in the middle of a game. Try again in a few minutes." }); setTimeout(gone, 400, K); return; } K.card = cb.clean(o.card); K.seat = R.cards.length; R.cards.push(K.card); R.aims.push(31); cb.status(K.card.name + " is here!"); lobby(); return; }
			if (!K.card) return;
			if (o.t === "a") { var c = L.AB.indexOf(String(o.c).charAt(0)); if (c >= 0) R.aims[K.seat] = c; } else if (o.t === "me") { K.card = cb.clean(o.card); if (!R.on) { R.cards[K.seat] = K.card; lobby(); } } else if (o.t === "bye") gone(K);
		}
		function cards(l) { return (Array.isArray(l) ? l : []).slice(0, L.TEAM).map(function (c) { return c ? cb.clean(c) : null; }); }
		function fromHost(K, o) {
			if (o.t === "no") { end(String(o.x).slice(0, 160)); return; }
			if (o.t === "lobby") { if (!K.card) cb.status(""); K.card = {}; R.cards = cards(o.cards); R.seat = o.seat | 0; R.on = o.on ? 1 : 0; R.pick = pick(o.pick); cb.lobby(); return; } if (!K.card) return;
			if (o.t === "start") { var p = cards(o.cards), q = pick(o.pick); if (p.length < 2 || p.indexOf(null) >= 0 || !(o.seat > 0 && o.seat < p.length)) return; R.seat = o.seat | 0; R.cards = p; R.on = 1; cb.start({ mode: q.mode, lv: q.lv, shape: o.shape ? 1 : 0, seed: /^[a-z0-9]{12}$/.test(o.seed) ? o.seed : "aaaaaaaaaaaa", cards: p, seat: R.seat }); }
			else if (o.t === "b") { if (typeof o.c === "string" && o.c.length === R.cards.length) cb.turn(o.c, o.k); } else if (o.t === "p") cb.hold(!!o.on); else if (o.t === "back") { R.on = 0; cb.lobby(1); }
		}
		function pick(p) { p = p || {}; var l = Math.floor(+p.lv); return { mode: p.mode === "l" ? "l" : "t", lv: l >= 1 && l <= L.LEVELS ? l : 1 }; }
		function poll() { var me = R; if (!R || !R.host) return; sig("recv", { code: R.code, peer: R.peer }).then(function (r) { if (R !== me) return; if (r.ok) (r.body.msgs || []).forEach(function (m) { if (m.kind === "offer" && /^[A-Za-z0-9]{12}$/.test(m.from) && typeof m.sdp === "string") accept(m); }); R.poll = setTimeout(poll, R.links.some(function (K) { return !K.open; }) ? 900 : R.on || R.links.length >= L.TEAM - 1 ? 8000 : document.hidden ? 5000 : 1800); }); }
		function accept(m) {
			if (R.links.length >= L.TEAM - 1) { sig("send", { code: R.code, from: R.peer, to: m.from, kind: "bye" }); return; } var me = R, K = link(m.from); R.links.push(K); K.pc.ondatachannel = function (e) { wire(K, e.channel); };
			K.pc.setRemoteDescription({ type: "offer", sdp: m.sdp }).then(function () { return K.pc.createAnswer(); }).then(function (a) { return K.pc.setLocalDescription(a); }).then(function () { return gathered(K.pc); }).then(function () { return sig("send", { code: me.code, from: me.peer, to: m.from, kind: "answer", sdp: K.pc.localDescription.sdp, name: me.cards[0].name }); }).catch(function () { gone(K); }); setTimeout(function () { if (!K.open) gone(K); }, 30000); cb.status("Somebody is connecting…");
		}
		function can() { if (window.RTCPeerConnection) return true; cb.status("This browser cannot connect to other players."); return false; }
		T.host = function () {
			if (R || T.busy || !can()) return; T.busy = 1; var peer = rand(12, ABC), me = cb.hello(); cb.status("Making a team…");
			sig("new", { peer: peer, name: me.name, room: { w: "earth", map: MARK } }).then(function (r) { T.busy = 0; if (!r.ok || !r.body.code) { cb.status(r.body.error || "That did not work. Try again."); return; } R = T.room = { code: r.body.code, peer: peer, host: true, seat: 0, cards: [cb.clean(me)], aims: [31], links: [], pick: pick(cb.pick && cb.pick()), on: 0 }; cb.status(""); cb.lobby(); poll(); });
		};
		T.join = function (t) {
			var code = parse(t); if (R || T.busy || !can()) return; if (!code) { cb.status("A team code has 6 letters and numbers, like k7m2pq."); return; } T.busy = 1; cb.status("Looking for the team…");
			sig("info", { code: code }).then(function (r) {
				T.busy = 0; if (!r.ok) { cb.status(r.body.error && !/room/i.test(r.body.error) ? r.body.error : "There is no team with that code. Ask for a new one."); return; } var mk = r.body.room && r.body.room.map; if (mk !== MARK) { cb.status(/^rockrumble-/.test(mk || "") ? "You two have different versions of the game. Reload the page on both devices." : "That code is for another game."); return; }
				var peer = rand(12, ABC), K = link(r.body.host), me, t0 = Date.now(); me = R = T.room = { code: code, peer: peer, host: false, seat: -1, cards: [], aims: [], link: K, pick: pick(), on: 0 }; wire(K, K.pc.createDataChannel("r", { ordered: true })); cb.status("Connecting…");
				K.pc.createOffer().then(function (o) { return K.pc.setLocalDescription(o); }).then(function () { return gathered(K.pc); }).then(function () { return sig("send", { code: code, from: peer, to: r.body.host, kind: "offer", sdp: K.pc.localDescription.sdp, name: cb.hello().name }); }).then(function (s) { if (!s.ok) throw new Error("send"); ask(); }).catch(function () { if (R === me) end("Could not start the connection. Try again."); });
				function ask() { if (R !== me || K.open) return; if (Date.now() - t0 > 30000) { end("No answer from the team. Is their game still open?"); return; } sig("recv", { code: code, peer: peer }).then(function (q) { if (R !== me) return; var got = 0; if (q.ok) { if (q.body.alive === false) { end("That team has gone."); return; } (q.body.msgs || []).forEach(function (m) { if (m.from !== K.peer || got) return; if (m.kind === "bye") { got = 1; end("That team is full: " + L.TEAM + " players."); } else if (m.kind === "answer") { got = 1; K.pc.setRemoteDescription({ type: "answer", sdp: m.sdp }).catch(function () { if (R === me) end("Could not start the connection. Try again."); }); setTimeout(function () { if (R === me && !K.open) gone(K); }, 15000); } }); } if (!got) setTimeout(ask, 1000); }); }
			});
		};
		T.leave = function () { if (R && !R.host) send(R.link, { t: "bye" }); var r = R; if (r && !r.host) { R = T.room = null; setTimeout(drop, 200, r.link); } else end(null); };
		T.me = function () { if (!R) return; var c = cb.clean(cb.hello()); if (R.host) { if (!R.on) R.cards[0] = c; lobby(); } else send(R.link, { t: "me", card: c }); };
		T.pick = function (p) { if (R && R.host) { R.pick = pick(p); lobby(); } };
		T.start = function (shape) { if (!R || !R.host || R.on) return; R.on = 0; lobby(); if (R.cards.length < 2) return; R.on = 1; R.aims = R.cards.map(function () { return 31; }); var o = { t: "start", seed: rand(12, "abcdefghijklmnopqrstuvwxyz0123456789"), shape: shape, pick: R.pick, cards: R.cards }; R.links.forEach(function (K) { if (K.card) { o.seat = K.seat; send(K, o); } }); cb.start({ mode: R.pick.mode, lv: R.pick.lv, shape: shape, seed: o.seed, cards: R.cards.slice(), seat: 0 }); };
		T.turn = function (c, k) { all(k == null ? { t: "b", c: c } : { t: "b", c: c, k: k }); };
		T.aim = function (c) { if (R && !R.host) send(R.link, { t: "a", c: c }); };
		T.hold = function (on) { all({ t: "p", on: on ? 1 : 0 }); };
		T.back = function () { if (!R || !R.host) return; R.on = 0; all({ t: "back" }); lobby(); };
		window.addEventListener("pagehide", function () { if (R) T.leave(); });
		return T;
	}
	window.MESRockNet = { make: make, parse: parse };
})();

/* MES Rock Rumble page (mes.fm/rock-rumble). Rules: lib.js (MESRock), drawing: art.js, sound: sound.js, Hive + save copies: main_js/game-kit.js,
   people in the cart: main_js/avatar-kit.js (read only), team play: net.js, the leaderboard with names: main_js/arcade-names.js. Kept in localStorage "mes-rockrumble:v1". Debug: window.MESRockDebug. */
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
		o = o && typeof o === "object" ? o : {}; var q = { v: 1, coins: int(o.coins, 0, 1e9, 0), up: {}, st: [], best: {}, day: {}, cart: int(o.cart, 0, A.CARTS.length - 1, 0), rider: typeof o.rider === "string" ? o.rider.slice(0, 1500) : "", vol: o.vol >= 0 && o.vol <= 1 ? +o.vol : 0.7, snd: o.snd === 0 ? 0 : 1, calm: o.calm ? 1 : 0, tp: o.tp ? 1 : 0, tph: o.tph ? 1 : 0, tm: int(o.tm, 0, 1e9, 0), speed: o.speed >= 0.6 && o.speed <= 2.5 ? +o.speed : 1.2, seen: int(o.seen, 0, 4095, 0), n: int(o.n, 0, 1e9, 0) }, i;
		L.UP.forEach(function (u) { q.up[u.id] = int(o.up && o.up[u.id], 0, u.max, 0); }); for (i = 0; i < L.LEVELS; i++) q.st.push(int(o.st && o.st[i], 0, 3, 0));
		for (i = 1; i < L.LEVELS; i++) if (!q.st[i - 1]) q.st[i] = 0; ["e0", "e1", "e0t", "e1t"].forEach(function (k) { q.best[k] = int(o.best && o.best[k], 0, 1e12, 0); });
		if (o.day && o.day.d === today()) q.day = { d: today(), s0: int(o.day.s0, 0, 1e12, 0), s1: int(o.day.s1, 0, 1e12, 0), s0t: int(o.day.s0t, 0, 1e12, 0), s1t: int(o.day.s1t, 0, 1e12, 0) }; if (q.cart && A.CARTS[q.cart].need > stars(q)) q.cart = 0; return q;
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
	function myCode() { var a = null; if (!S.rider || S.rider !== "robot") { a = whoIs(S.rider); } if (!a) return ""; try { a = MESAvatar.normalize(a); a.name = ""; return MESAvatar.encode(a); } catch (e) { return ""; } }
	function setRider() { riderPic = picture(S.rider || "auto", whoIs(S.rider), 256); }
	(function () { function go() { kitOn = !!window.MESAvatar; setTimeout(function () { setRider(); draw(); }, 0); } if (window.MESAvatar) return go(); var s = document.createElement("script"); s.src = "/main_js/avatar-kit.js?v=3"; s.async = true; s.onload = go; document.head.appendChild(s); })();
	window.addEventListener("storage", function (e) { if (e.key === "mes-avatar:v1" && !S.rider) { pics = {}; setRider(); } });

	/* ---------- the picture ---------- */
	var D = 1, m = null, bg = null, bgKey = "", world = L.WORLDS[Math.floor((next() - 1) / 10)].id, shape = 0, g = null, inp = "", paused = false, playing = false, shake = 0, bits = [], txt = [], alpha = 0, frame = 0, demo = null, me = 0, team = null, queue = [], wait = 0, heldBy = 0, pred = 0, kicks = [0, 0, 0, 0], rolls = [0, 0, 0, 0], tilts = [0, 0, 0, 0], poofs = [];
	function mine() { return g.ps[me]; }

	function layout() {
		var w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; D = Math.min(window.devicePixelRatio || 1, 2.5); if (w * h * D * D > 5.5e6) D = Math.sqrt(5.5e6 / w / h);
		var W = Math.round(w * D), H = Math.round(h * D); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
		stage.classList.toggle("is-low", h < 470); if (!g || !playing) shape = w / h > 1.12 ? 1 : 0; if (!playing) attract();
		var q = L.SHAPES[g ? g.shape : shape], s = Math.min(W / q.W, H * (h > w * 1.25 ? 0.99 : 1) / q.H), under = Math.max((q.H - q.gy) * s, Math.min(H * 0.2, H - q.gy * s)); m = { w: W, h: H, s: s, W: q.W, H: q.H, gy: q.gy, x0: (W - q.W * s) / 2, y0: H - under - q.gy * s }; back(); draw();
	}
	function back() { var k = [world, m.w, m.h, m.W].join(); if (k === bgKey) return; bgKey = k; bg = A.place(world, m); }
	/* behind the menu a computer player plays by itself */
	var demoUp = {};
	function strong(i) { if (demoUp[i]) return demoUp[i]; var lv = i * 10 + 8, u = { dmg: 0, rate: Math.min(28, 3 + i * 3), bar: i < 2 ? 0 : i < 5 ? 1 : i < 10 ? 2 : 3, hp: 3 }, q; do { u.dmg++; q = L.gun(u); } while (q.dmg * q.rate * q.bar < L.dps(lv) && u.dmg < 90); return (demoUp[i] = u); }
	function attract() { if (g && demo && g.shape === shape && !g.over && !g.won) return; var i = L.WORLDS.map(function (w) { return w.id; }).indexOf(world); demo = 1; me = 0; team = null; g = L.make({ mode: "l", lv: i * 10 + 8, shape: shape, up: strong(i) }); pred = g.ps[0].x; bits = []; txt = []; poofs = []; }

	var R = Math.random;
	function chunk(x, y, r, k, n) { if (S.calm) n = Math.ceil(n / 3); var col = A.pal(k, world); for (var i = 0; i < n && bits.length < 260; i++) { var a = R() * 6.283, v = 0.25 + R() * 0.95; bits.push({ x: x + Math.cos(a) * r * 0.5, y: y + Math.sin(a) * r * 0.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.4, r: r * (0.1 + R() * 0.17), a: R() * 6, va: (R() - 0.5) * 0.3, t: 0, T: 38 + R() * 26, c: A.lit(col, (R() - 0.5) * 0.7), k: 0 }); } for (i = 0; i < n / 2; i++) bits.push({ x: x + (R() - 0.5) * r, y: y + (R() - 0.5) * r, vx: (R() - 0.5) * 0.4, vy: -R() * 0.25, r: r * (0.4 + R() * 0.45), t: 0, T: 24 + R() * 20, c: A.lit(col, 0.45), k: 1 }); }
	function pop(x, y, t, c, big) { txt.push({ x: x, y: y, t: 0, s: t, c: c, b: big ? 1 : 0 }); }
	function events() {
		var i, e, f = 0; for (i = 0; i < g.ev.length; i++) { e = g.ev[i]; var q = playing;
			if (e.e === "fire") { kicks[e.p] = 1; if (e.p === me) f = 1; } else if (e.e === "hit") { if (R() < 0.6) bits.push({ x: e.x, y: e.y, vx: (R() - 0.5) * 0.9, vy: 0.2 + R() * 0.5, r: 0.45 + R() * 0.4, t: 0, T: 12, c: e.k === 3 ? "#fff4c2" : e.k === 1 ? "#d9f6ff" : "#ffe3a1", k: 2 }); if (q) N.fx("hit", e.k); }
			else if (e.e === "clack") { if (e.s > 0 || R() < 0.4) { for (j = 0; j < (S.calm ? 2 : 3 + e.s * 2); j++) bits.push({ x: e.x, y: e.y, vx: (R() - 0.5) * 1.3, vy: (R() - 0.5) * 1.3, r: 0.3 + R() * 0.35, t: 0, T: 13, c: e.k === 9 || e.k2 === 9 ? "#ff9ccb" : "#fff1c4", k: 2 }); if (q) N.fx(e.k === 9 || e.k2 === 9 ? "boing" : "clack", e.s); } }
			else if (e.e === "zip") { var X2 = g.gy - 6; poofs.push({ x: e.x, y: X2, t: 0 }, { x: e.to, y: X2, t: 0, in: 1 }); for (j = 0; j < (S.calm ? 3 : 9); j++) bits.push({ x: e.x + (e.to - e.x) * j / 9, y: X2 + (R() - 0.5) * 7, vx: (e.to - e.x) * 0.006, vy: (R() - 0.5) * 0.2, r: 0.5 + R() * 0.5, t: 0, T: 18, c: j % 2 ? "#aef4ff" : "#ffffff", k: 2 }); if (q && e.p === me) N.fx("zip"); }
			else if (e.e === "out") { pop(g.ps[e.p].x, g.gy - 20, e.p === me ? "Squashed! Back in 10" : who(e.p) + " is squashed", "#ffb0b0", 1); chunk(g.ps[e.p].x, g.gy - 6, 8, 3, 16); if (q) N.fx("ouch"); } else if (e.e === "back") { pop(g.ps[e.p].x, g.gy - 20, e.p === me ? "You are back!" : who(e.p) + " is back!", "#c9ffd0", 1); poofs.push({ x: g.ps[e.p].x, y: g.gy - 6, t: 0, in: 1 }); if (q) N.fx("back"); }
			else if (e.e === "break") { if (!S.calm) bits.push({ x: e.x, y: e.y, vx: 0, vy: 0, r: e.r * 1.7, t: 0, T: 16, c: A.lit(A.pal(e.k === 7 ? 0 : e.k, world), 0.6), k: 4 }); chunk(e.x, e.y, e.r, e.k === 7 ? 0 : e.k, e.k === 7 ? 34 : 7 + e.s * 4); if (e.s > 1) shake = Math.max(shake, 0.5 + e.s * 0.35); if (q) N.fx(e.k === 1 ? "ice" : e.k === 9 ? "boing" : "break", e.s); if (e.k === 1) for (var j = 0; j < 12; j++) bits.push({ x: e.x, y: e.y, vx: (R() - 0.5) * 1.5, vy: (R() - 0.5) * 1.5, r: 2 + R() * 3, t: 0, T: 34, c: "#c9f1ff", k: 1 }); }
			else if (e.e === "boom") { shake = 2.4; bits.push({ x: e.x, y: e.y, vx: 0, vy: 0, r: e.r, t: 0, T: 18, c: "#ffd36b", k: 3 }); if (q) N.fx("boom"); } else if (e.e === "thud") { if (e.s > 1) { shake = Math.max(shake, e.s * 0.16); for (j = 0; j < 4; j++) bits.push({ x: e.x + (R() - 0.5) * 8, y: g.gy - 0.6, vx: (R() - 0.5) * 0.7, vy: -R() * 0.2, r: 0.9 + R() * 1.5, t: 0, T: 20, c: A.lit(A.WORLD[world].g, 0.4), k: 1 }); } if (q) N.fx(e.k === 11 && e.s ? "spark" : e.k === 9 ? "boing" : "thud", e.s); }
			else if (e.e === "coin") { if (q) N.fx("coin"); } else if (e.e === "pow") { pop(g.ps[e.p].x, g.gy - 26, L.POW[e.k].name + "!", "#ffffff", 1); if (q) N.fx("pow"); }
			else if (e.e === "grow") { pop(mine().x, g.gy - 26, g.gl === 8 || g.gl === 20 ? "One more barrel!" : "Stronger!", "#ffe27a", 1); if (q) N.fx("grow"); } else if (e.e === "ouch") { chunk(g.ps[e.p].x, g.gy - 6, 6, 5, 8); if (e.p === me) shake = 2.6; if (q && e.p === me) { N.fx("ouch"); try { if (navigator.vibrate) navigator.vibrate(60); } catch (x) { /* none */ } } } else if (e.e === "pop") { if (q) N.fx("pop"); }
			else if (e.e === "boss") { if (q) { N.fx("boss"); say(g.mode === "l" ? L.BOSSES[Math.floor((g.lv - 1) / 10)] : "Here comes a big one"); } } else if (e.e === "angry") { shake = 1.5; if (q) N.fx("angry"); }
		} if (f && playing) N.fx("fire"); g.ev.length = 0;
	}
	function fxStep() {
		var i, b, p, x0 = pred; if (team) { p = mine(); b = L.spot(g, Math.round(aim)) - pred; if (p.tp && Math.abs(b) > 7) pred += b; else pred += Math.max(-2.1, Math.min(2.1, b * 0.34)); if (!L.here(p)) pred = p.x; } else pred = mine().x;
		for (i = 0; i < g.ps.length; i++) { p = g.ps[i]; b = i === me ? Math.max(-3, Math.min(3, pred - x0)) : p.vx; rolls[i] += b; kicks[i] *= 0.72; tilts[i] += (Math.max(-1, Math.min(1, b / 2)) * 0.07 - tilts[i]) * 0.2; } shake *= 0.86; for (i = poofs.length - 1; i >= 0; i--) if (++poofs[i].t > 18) poofs.splice(i, 1); if (g.pow.slow > 0 && frame % 7 === 0 && !S.calm) bits.push({ x: R() * g.W, y: R() * g.gy, vx: 0, vy: 0.05, r: 0.5, t: 0, T: 40, c: "#e6f8ff", k: 2 });
		for (i = bits.length - 1; i >= 0; i--) { b = bits[i]; if (++b.t > b.T) { bits.splice(i, 1); continue; } b.x += b.vx; b.y += b.vy; if (b.k === 0) { b.vy += 0.035; b.a += b.va; if (b.y > g.gy - b.r && b.vy > 0) { b.y = g.gy - b.r; b.vy *= -0.35; b.vx *= 0.7; } } else { b.vx *= 0.94; b.vy *= 0.94; } }
		for (i = txt.length - 1; i >= 0; i--) if (++txt[i].t > 60) txt.splice(i, 1);
	}
	function short(n) { return n < 10000 ? String(n) : n < 1e6 ? (n < 1e5 ? (Math.floor(n / 100) / 10) : Math.floor(n / 1000)) + "K" : (Math.floor(n / 1e5) / 10) + "M"; }
	function draw() {
		if (!m || !g || !bg) return; var s = m.s, i, r, X, Y, q, sx = 0, sy = 0, al = playing && !paused ? alpha : 0, sl = g.pow.slow > 0 ? 0.42 : 1; if (shake > 0.05 && !S.calm) { sx = (R() - 0.5) * shake * s; sy = (R() - 0.5) * shake * s; }
		cx.setTransform(1, 0, 0, 1, 0, 0); cx.globalAlpha = 1; cx.drawImage(bg, 0, 0); if (!S.calm) A.air(cx, m, world, frame); cx.translate(sx, sy); function PX(x) { return m.x0 + x * s; } function PY(y) { return m.y0 + y * s; }
		if (g.pow.slow > 0) { cx.fillStyle = "rgba(120,190,255," + Math.min(0.14, g.pow.slow / 200) + ")"; cx.fillRect(0, 0, m.w, PY(g.gy)); }
		q = A.item(g.pow.big > 0 ? "bigshot" : "shot", s * (g.pow.big > 0 ? 3 : 2.3)); for (i = 0; i < g.shots.length; i++) { r = g.shots[i]; if (!S.calm) { cx.globalAlpha = 0.35; cx.strokeStyle = g.pow.big > 0 ? "#ff8ac0" : "#ffe08a"; cx.lineWidth = s * 0.9; cx.beginPath(); cx.moveTo(PX(r.x - r.vx * 2), PY(r.y + 6.4 - 3.1 * al)); cx.lineTo(PX(r.x), PY(r.y + 1 - 3.1 * al)); cx.stroke(); cx.globalAlpha = 1; } cx.drawImage(q, PX(r.x + r.vx * al) - q.width / 2, PY(r.y - 3.1 * al) - q.height / 2); }
		for (i = 0; i < g.rocks.length; i++) { r = g.rocks[i]; if (r.n <= 0) continue; X = r.x; X = PX(X); Y = PY(r.y); var sh = Math.max(0.12, 1 - (g.gy - r.y) / g.H); cx.fillStyle = "rgba(0,0,20," + 0.26 * sh + ")"; cx.beginPath(); cx.ellipse(X, PY(g.gy) + s * 0.1, r.r * s * (0.5 + 0.45 * sh), s * 0.9, 0, 0, 7); cx.fill(); }
		for (i = 0; i < g.rocks.length; i++) {
			r = g.rocks[i]; if (r.n <= 0) continue; X = PX(r.x + r.vx * al * sl); Y = PY(r.y + r.vy * al * sl); var RR = r.r * s, d = r.n / r.n0, z = 1 + (r.hit > 0 ? r.hit * 0.008 : 0); q = A.rock(r.k, r.s, r.v, world, RR, r.ang, r.n0 < 4 ? 0 : d > 0.75 ? 0 : d > 0.5 ? 1 : d > 0.25 ? 2 : 3);
			cx.drawImage(q, X - q.width / 2 * z, Y - q.height / 2 * z, q.width * z, q.height * z); if (r.hit > 3) { cx.globalAlpha = 0.24; cx.globalCompositeOperation = "lighter"; cx.drawImage(q, X - q.width / 2 * z, Y - q.height / 2 * z, q.width * z, q.height * z); cx.globalCompositeOperation = "source-over"; cx.globalAlpha = 1; }
			if (r.k === 7) { q = Math.min(m.w * 0.5, RR * 2.4); cx.fillStyle = "rgba(20,8,16,0.75)"; A.rr(cx, X - q / 2, Y - RR * 1.72, q, s * 2.1, s); cx.fill(); cx.fillStyle = d > 0.5 ? "#5fe07a" : d > 0.25 ? "#ffcf3a" : "#ff5a4a"; A.rr(cx, X - q / 2 + s * 0.35, Y - RR * 1.72 + s * 0.35, Math.max(s, (q - s * 0.7) * d), s * 1.4, s * 0.7); cx.fill(); }
			if (r.k === 7) A.face(cx, X, Y - RR * 0.06, RR, Math.max(-1, Math.min(1, (mine().x - r.x) / 30)), 1 - d, r.hit > 3 && frame % 6 < 3, frame), A.hat(cx, X, Y, RR, world, frame);
			q = short(r.n); var fs = Math.max(11 * D, r.k === 7 ? RR * 0.34 : RR * (q.length > 3 ? 0.58 : q.length > 2 ? 0.7 : 0.86)); cx.font = "900 " + Math.round(fs) + "px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"; cx.textAlign = "center"; cx.textBaseline = "middle"; cx.lineJoin = "round"; cx.lineWidth = fs * 0.26; cx.strokeStyle = "rgba(20,8,16,0.88)"; Y += r.k === 7 ? RR * 0.8 : fs * 0.05; cx.strokeText(q, X, Y); cx.fillStyle = "#ffffff"; cx.fillText(q, X, Y);
		}
		for (i = 0; i < g.fires.length; i++) if (g.fires[i].vx) { X = PX(g.fires[i].x); Y = PY(g.gy) - s * 1.6; cx.globalAlpha = Math.min(1, g.fires[i].t / 18); cx.strokeStyle = "#dff8ff"; cx.lineWidth = s * 0.55; for (var z1 = 0; z1 < 5; z1++) { d = z1 * 1.257 + frame * 0.5; cx.beginPath(); cx.moveTo(X, Y); cx.lineTo(X + Math.cos(d) * s * 1.5 + Math.sin(frame + z1) * s * 0.5, Y + Math.sin(d) * s * 1.5); cx.lineTo(X + Math.cos(d + 0.3) * s * 3.2, Y + Math.sin(d + 0.3) * s * 2.6); cx.stroke(); } cx.fillStyle = "rgba(90,200,255,0.4)"; cx.beginPath(); cx.arc(X, Y, s * 3.2, 0, 7); cx.fill(); cx.fillStyle = "#ffffff"; cx.beginPath(); cx.arc(X, Y, s * 0.9, 0, 7); cx.fill(); cx.globalAlpha = 1; } else A.flame(cx, PX(g.fires[i].x), PY(g.gy) - s * 0.3, s, frame + i * 9, Math.min(1, g.fires[i].t / 25));
		for (i = 0; i < g.drops.length; i++) { r = g.drops[i]; if (r.t > 440 && r.t % 16 < 7) continue; X = PX(r.x); Y = PY(r.y); if (r.k < 0) { q = A.item("coin", s * 2.5); var w = Math.abs(Math.cos(r.t * 0.09 + r.id)) * 0.75 + 0.25; cx.drawImage(q, X - q.width / 2 * w, Y - q.height / 2, q.width * w, q.height); } else { q = A.item(L.POW[r.k].id, s * 3.9); cx.drawImage(q, X - q.width / 2, Y - q.height / 2 - s - Math.sin(r.t * 0.1) * s * 0.4); } }
		for (i = 0; i < poofs.length; i++) { r = poofs[i]; d = r.t / 18; cx.globalAlpha = 1 - d; cx.strokeStyle = "#bff6ff"; cx.lineWidth = s * 1.1 * (1 - d); cx.beginPath(); cx.ellipse(PX(r.x), PY(r.y), s * (r.in ? 11 - 6 * d : 4 + 9 * d), s * (r.in ? 11 - 6 * d : 4 + 9 * d), 0, 0, 7); cx.stroke(); } cx.globalAlpha = 1;
		for (i = 0; i < g.ps.length; i++) if (i !== me) ride(i); ride(me);
		function ride(i) {
			var p = g.ps[i], my = i === me, x = my ? pred + (team ? 0 : p.vx * al) : p.x + p.vx * al, c = team ? team.cards[i] : null, q, X = PX(x), Y; if (!L.here(p) || (g.over && g.over !== 2)) return;
			if (!my) cx.globalAlpha = 0.8; if (kicks[i] > 0.45 && !S.calm) for (q = 0; q < p.gun.bar; q++) { Y = PX(x + (q - (p.gun.bar - 1) / 2) * 2.6); cx.fillStyle = "rgba(255,236,150," + 0.75 * kicks[i] + ")"; cx.beginPath(); cx.arc(Y, PY(g.gy - 14.2), s * 2 * kicks[i], 0, 7); cx.fill(); }
			if (!(p.inv > 0 && p.inv % 14 < 6)) A.cart(cx, X, PY(g.gy), s, { cart: c ? c.cart : S.cart, bar: p.gun.bar, rider: c && !my ? c.pic : riderPic, roll: rolls[i], kick: kicks[i], tilt: tilts[i] }); cx.globalAlpha = 1;
			if (p.shield) { Y = PY(g.gy) - s * 8; q = cx.createRadialGradient(X - s * 3, Y - s * 4, 0, X, Y, s * 11.5); q.addColorStop(0, "rgba(255,255,255,0.5)"); q.addColorStop(0.7, "rgba(120,240,225,0.14)"); q.addColorStop(1, "rgba(120,240,225,0.5)"); cx.fillStyle = q; cx.beginPath(); cx.arc(X, Y, s * 11.5, 0, 7); cx.fill(); }
			if (c) { q = Math.max(12 * D, s * 3.4); cx.font = "800 " + Math.round(q) + "px system-ui, sans-serif"; cx.textAlign = "center"; cx.textBaseline = "top"; cx.lineJoin = "round"; cx.lineWidth = q * 0.28; cx.strokeStyle = "rgba(20,8,16,0.85)"; Y = PY(g.gy) + s * 1.4 + (my ? 0 : q * 1.1 * (1 + (i > me ? i - 1 : i) % 2)); cx.strokeText(my ? "You" : c.name, X, Y); cx.fillStyle = TEAMC[i]; cx.fillText(my ? "You" : c.name, X, Y); cx.textBaseline = "middle"; }
		}
		for (i = 0; i < bits.length; i++) { r = bits[i]; d = r.t / r.T; X = PX(r.x); Y = PY(r.y); if (r.k === 1) { cx.globalAlpha = 0.42 * (1 - d); cx.fillStyle = r.c; cx.beginPath(); cx.arc(X, Y, r.r * s * (0.6 + d), 0, 7); cx.fill(); } else if (r.k === 4) { cx.globalAlpha = 0.7 * (1 - d); cx.strokeStyle = r.c; cx.lineWidth = s * 1.3 * (1 - d) + 1; cx.beginPath(); cx.arc(X, Y, r.r * s * (0.5 + d * 0.6), 0, 7); cx.stroke(); } else if (r.k === 3) { cx.globalAlpha = 1 - d; cx.fillStyle = r.c; cx.beginPath(); cx.arc(X, Y, r.r * s * (0.3 + d * 0.7), 0, 7); cx.fill(); } else if (r.k === 2) { cx.globalAlpha = 1 - d; cx.fillStyle = r.c; cx.beginPath(); cx.arc(X, Y, r.r * s, 0, 7); cx.fill(); } else { cx.globalAlpha = d > 0.7 ? (1 - d) / 0.3 : 1; cx.save(); cx.translate(X, Y); cx.rotate(r.a); cx.fillStyle = r.c; var k = r.r * s; cx.beginPath(); cx.moveTo(-k, -k * 0.5); cx.lineTo(k * 0.3, -k); cx.lineTo(k, k * 0.2); cx.lineTo(-k * 0.2, k); cx.closePath(); cx.fill(); cx.restore(); } } cx.globalAlpha = 1;
		for (i = 0; i < txt.length; i++) { r = txt[i]; cx.globalAlpha = r.t > 40 ? (60 - r.t) / 20 : 1; q = Math.max(17 * D, s * 5); cx.font = "900 " + Math.round(q) + "px system-ui, sans-serif"; cx.textAlign = "center"; var tw = cx.measureText(r.s).width / 2 + 8 * D; X = Math.max(tw, Math.min(m.w - tw, PX(r.x))); Y = PY(r.y) - r.t * s * 0.12; cx.lineWidth = q * 0.24; cx.strokeStyle = "rgba(30,10,10,0.85)"; cx.strokeText(r.s, X, Y); cx.fillStyle = r.c; cx.fillText(r.s, X, Y); } cx.globalAlpha = 1;
	}

	/* ---------- heads-up display ---------- */
	var hud = {}, sayT, TEAMC = ["#ffe27a", "#8fe8ff", "#ffb0dc", "#b6f59a"];
	function who(i) { return team && team.cards[i] ? team.cards[i].name : "You"; }
	function put(k, id, v) { if (hud[k] !== v) { hud[k] = v; $(id).textContent = v; } }
	function say(h, small) { var e = $("rk-say"); e.innerHTML = esc(h) + (small ? "<small>" + esc(small) + "</small>" : ""); e.classList.add("on"); clearTimeout(sayT); sayT = setTimeout(function () { e.classList.remove("on"); }, 1900); }
	function clock(t) { t = Math.ceil(Math.max(0, t) / 60); return Math.floor(t / 60) + ":" + ("0" + t % 60).slice(-2); }
	function hudDraw() {
		var P = mine(), T = $("rk-mates"), k2; if (hud.team !== (team ? team.cards.length : 0)) { hud.team = team ? team.cards.length : 0; T.innerHTML = ""; T.hidden = !team; if (team) team.cards.forEach(function (c, i) { var b = el("span", "", '<i style="background:' + TEAMC[i] + '"></i><em></em><b>0</b>'); b.children[1].textContent = i === me ? "You" : c.name; T.appendChild(b); }); }
		if (team) { k2 = g.ps.map(function (p) { return p.broke + (p.away ? "a" : p.out ? "o" : ""); }).join(); if (hud.k2 !== k2) { hud.k2 = k2; var top = Math.max.apply(null, g.ps.map(function (p) { return p.broke; })); g.ps.forEach(function (p, i) { var b = T.children[i]; b.children[2].textContent = (p.broke && p.broke === top ? "👑 " : "") + p.broke; b.style.opacity = p.away ? 0.4 : p.out ? 0.65 : 1; }); } }
		put("sc", "rk-sc", num(g.sc)); put("c", "rk-c", num(g.coins)); var p = g.mode === "l" ? (g.all ? Math.min(1, g.done / g.all) : 0) : g.xp / ((8 + g.gl) * (g.team > 1 ? 1 + 0.3 * (g.team - 1) : 1)); if (hud.p !== p) { hud.p = p; $("rk-pg").style.transform = "scaleX(" + p.toFixed(3) + ")"; }
		put("w", "rk-what", g.mode === "l" ? "Level " + g.lv : (g.mode === "t" ? clock(L.TMAX * L.TEVERY - g.t) + " left" : (g.mode === "d" ? "Today" : "Endless") + " · " + clock(g.t)));
		var h = P.hp + "/" + P.max; if (hud.h !== h) { hud.h = h; var c = $("rk-hearts"), x, i; c.width = P.max * 44; c.height = 40; c.style.width = P.max * 22 + "px"; c.style.height = "20px"; x = c.getContext("2d"); for (i = 0; i < P.max; i++) { x.fillStyle = i < P.hp ? "#e5304f" : "rgba(128,128,128,0.45)"; A.heart(x, 22 + i * 44, 21, 16); if (i < P.hp) { x.fillStyle = "rgba(255,255,255,0.6)"; x.beginPath(); x.ellipse(14 + i * 44, 14, 4, 3, -0.6, 0, 7); x.fill(); } } c.setAttribute("aria-label", P.hp + " of " + P.max + " hearts"); }
		var box = $("rk-pows"), k = L.POW.filter(function (q) { return g.pow[q.id] > 0; }), key = k.map(function (q) { return q.id; }).join(); if (hud.k !== key) { hud.k = key; box.innerHTML = ""; k.forEach(function (q) { var s = el("span"), im = A.item(q.id, 28), c = A.cvs(im.width, im.height); c.getContext("2d").drawImage(im, 0, 0); s.appendChild(c); s.title = q.name; box.appendChild(s); }); } k.forEach(function (q, i) { box.children[i].style.setProperty("--p", Math.min(1, g.pow[q.id] / (q.t * P.gun.long)).toFixed(2)); });
	}

	/* ---------- the clock: 60 steps a second, whatever the screen does ---------- */
	var raf = 0, prev = 0, acc = 0, aim = 31.5, keys = {}, ended = 0;
	/* returns true when a guest has to wait for the host's next turn */
	function one() {
		var c = null, k; if (playing && team && !team.host && !(g.over || g.won) && g.t % g.every === 0 && !queue.length) { if (++wait === 120 && !heldBy) say("Waiting for " + who(0) + "…"); fxStep(); frame++; return true; }
		frame++; if (!playing) { if (!g.over && !g.won) { if (g.t % 4 === 0) c = L.bot(g, { look: 50 }); L.tick(g, c); } else attract(); events(); fxStep(); return; }
		if (g.over || g.won) { events(); fxStep(); if (++ended === 70) finish(); return; }
		k = (keys.r ? 1 : 0) - (keys.l ? 1 : 0); if (k) aim = Math.max(0, Math.min(63, aim + k * 63 / (g.W - 14) * 1.75));
		if (team && !team.host && frame % 3 === 0) { c = L.AB[Math.max(0, Math.min(63, Math.round(aim)))]; if (c !== team.sent) { team.sent = c; T.aim(c); } c = null; }
		if (g.t % g.every === 0) {
			c = Math.max(0, Math.min(63, Math.round(aim)));
			if (!team) { if (g.mode !== "l") inp += L.AB[c]; }
			else if (team.host) { var a = T.room ? T.room.aims : []; c = g.ps.map(function (p, i) { return i === 0 ? c : a[i] == null ? -1 : a[i]; }); k = L.code(c); T.turn(k, g.t % 600 === 0 ? g.sc : null); inp += k; }
			else { wait = 0; k = queue.shift(); if (k.k != null && k.k !== g.sc) { T.leave(); teamEnd("The games no longer matched. Please start a new one."); return true; } inp += k.c; c = k.c.split("").map(function (x) { return L.AB.indexOf(x); }); }
		}
		L.tick(g, c); events(); fxStep();
	}
	function loop(t) {
		raf = requestAnimationFrame(loop); if (!prev) prev = t; var dt = Math.min(100, t - prev), n = 0, more; prev = t; if (paused || $("rk-p-play").hidden && !team) return; acc += dt;
		while (acc >= 1000 / 60 && n < 6) { acc -= 1000 / 60; if (one()) { acc = 0; break; } n++; } if (n === 6) acc = 0;
		/* a guest who has fallen behind (slow moment, other tab) catches up */
		if (team && !team.host && playing) for (more = queue.length > 20 ? 150 : queue.length > 2 ? 2 : 0; more > 0 && playing && !g.over && !g.won; more--) if (one()) break;
		alpha = acc / (1000 / 60); draw(); if (playing) hudDraw();
	}
	raf = requestAnimationFrame(loop);

	/* ---------- moving ---------- */
	var ptr = null;
	function tpOn() { return g && mine().tp; }
	function toAim(px) { var b = stage.getBoundingClientRect(), x = ((px - b.left) * D - m.x0) / m.s; return Math.max(0, Math.min(63, (x - 7) / (g.W - 14) * 63)); }
	stage.addEventListener("pointerdown", function (e) { N.wake(); if (!playing || e.target.closest("button, .rk-ov")) return; e.preventDefault(); stage.focus({ preventScroll: true }); if (paused) return; ptr = { id: e.pointerId, x: e.clientX, a: aim, mouse: e.pointerType === "mouse" }; if (ptr.mouse || tpOn()) aim = toAim(e.clientX); try { stage.setPointerCapture(e.pointerId); } catch (x) { /* gone */ } });
	stage.addEventListener("pointermove", function (e) { if (!playing || paused) return; if (tpOn()) { if (ptr && ptr.id === e.pointerId) aim = toAim(e.clientX); return; } if (e.pointerType === "mouse") { aim = toAim(e.clientX); return; } if (!ptr || ptr.id !== e.pointerId) return; var d = (e.clientX - ptr.x) * D / m.s / (g.W - 14) * 63 * S.speed; ptr.a += d; ptr.x = e.clientX; if (ptr.a < 0) ptr.a = 0; if (ptr.a > 63) ptr.a = 63; aim = ptr.a; });
	["pointerup", "pointercancel"].forEach(function (n) { stage.addEventListener(n, function (e) { if (ptr && ptr.id === e.pointerId) ptr = null; }); });
	["touchstart", "touchmove"].forEach(function (n) { stage.addEventListener(n, function (e) { if (playing && !e.target.closest("button, .rk-ov")) e.preventDefault(); }, { passive: false }); });
	document.addEventListener("keydown", function (e) {
		if (e.ctrlKey || e.metaKey || e.altKey || $("rk-p-play").hidden || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return; var full = view.classList.contains("mes-pfill"); if (!full && !view.contains(e.target)) return; var k = e.key.toLowerCase();
		if (k === "m") { mute(); e.preventDefault(); return; } if (k === "f" && view.__mesPanel) { view.__mesPanel.fill.click(); e.preventDefault(); return; }
		if (!playing) { if (k === "escape" && winOn && !winOn.stay) { closeWin(); e.preventDefault(); e.stopPropagation(); } return; }
		if (k === "arrowleft" || k === "a") { keys.l = 1; e.preventDefault(); } else if (k === "arrowright" || k === "d") { keys.r = 1; e.preventDefault(); } else if (k === "p" || k === "escape") { if (paused || winOn && winOn.go) resume(); else pause(); e.preventDefault(); e.stopPropagation(); }
	}, true);
	document.addEventListener("keyup", function (e) { var k = e.key.toLowerCase(); if (k === "arrowleft" || k === "a") keys.l = 0; if (k === "arrowright" || k === "d") keys.r = 0; });
	document.addEventListener("visibilitychange", function () { if (document.hidden && !(team && !team.host)) pause(); }); window.addEventListener("blur", function () { keys = {}; if (!team) pause(); }); $("rk-pause").onclick = function () { pause(); };
	function mute() { S.snd = S.snd ? 0 : 1; if (S.snd && !S.vol) S.vol = 0.7; N.volume(S.snd ? S.vol : 0); save(); toast(S.snd ? "Sound on" : "Sound off"); }

	/* ---------- windows ---------- */
	var winOn = null;
	function win(title, fill, o) { o = o || {}; if (winOn && winOn.done) winOn.done(); ov.innerHTML = ""; ov.className = "rk-ov"; var w = el("div", "rk-win" + (o.wide ? " w" : "")); w.setAttribute("role", "dialog"); w.setAttribute("aria-label", title); w.appendChild(el("h3", "", esc(title))); if (!o.stay) { var x = el("button", "rk-x", "✕"); x.type = "button"; x.setAttribute("aria-label", "Close"); x.onclick = closeWin; w.appendChild(x); } winOn = o; fill(w); ov.appendChild(w); ov.hidden = false; ov.scrollTop = 0; view.classList.add("is-win"); var b = w.querySelector(".rk-b--go") || w.querySelector("button"); if (b) b.focus({ preventScroll: true }); }
	function closeWin() { var w = winOn; winOn = null; if (w && w.done) w.done(); if (w && w.back) return w.back(); menu(); }
	function hide() { if (winOn && winOn.done) winOn.done(); winOn = null; ov.hidden = true; ov.innerHTML = ""; view.classList.remove("is-win"); }
	/* how to move: both ways play by the same rules, but each has its own leaderboard */
	function moves(o) {
		o = o || {}; var b = el("div", "rk-move" + (o.card ? " card" : "")), t = el("div", "rk-mh", "<b>How do you want to move?</b>"), x, seg = el("div", "rk-two"), q = function (v, n, d) { var z = btn(n + "<small>" + d + "</small>", function () { S.tp = v; save(); if (T.room) T.me(); [].forEach.call(seg.children, function (k, i) { k.setAttribute("aria-pressed", i === v); }); if (o.then) o.then(); }); z.setAttribute("aria-pressed", S.tp === v); seg.appendChild(z); };
		b.setAttribute("role", "group"); b.setAttribute("aria-label", "How do you want to move?"); if (o.hide) { x = btn("Hide", function () { S.tph = 1; save(); b.remove(); toast("Hidden. You find this choice in Settings."); }, "rk-sm"); t.appendChild(x); } b.appendChild(t); q(0, "👆 Slide", "The cart follows your finger"); q(1, "✨ Teleport", "Press anywhere: you are there"); b.appendChild(seg); return b;
	}
	function menu() {
		if (T.room) return lobby(); playing = false; paused = false; team = null; me = 0; document.documentElement.classList.remove("rk-gaming"); view.classList.remove("is-on", "is-win"); winOn = null; $("rk-hud").hidden = true; $("rk-say").classList.remove("on"); world = L.WORLDS[Math.floor((next() - 1) / 10)].id; if (!demo) g = null; layout();
		ov.innerHTML = ""; ov.className = "rk-ov menu"; ov.hidden = false; var b = el("div", "rk-menu"), n = next(), r, all = S.st[L.LEVELS - 1] > 0, sf = S.tp ? "t" : "", x; r = el("div", "rk-top"); r.appendChild(el("div", "rk-logo", "Rock<span> Rumble</span>")); x = el("div", "rk-pill", '<span class="rk-coin">' + num(S.coins) + '</span><span class="rk-star">' + stars() + " / " + L.LEVELS * 3 + "</span>"); r.appendChild(x); x = btn("👋 " + esc(names.ask()) + " ✎", nameWin, "rk-name"); x.setAttribute("aria-label", "Your name is " + names.ask() + ". Change it"); r.appendChild(x); b.appendChild(r);
		b.appendChild(btn(all ? "All levels done. Play one again" : "Play level " + n + "<small>" + L.WORLDS[Math.floor((n - 1) / 10)].name + (n % 10 ? "" : ": " + L.BOSSES[n / 10 - 1]) + "</small>", function () { if (all) levels(); else level(n); }, "rk-b--go big"));
		if (!S.tph) b.appendChild(moves({ hide: 1, card: 1, then: menu }));
		r = el("div", "rk-two"); r.appendChild(btn("Play as a team<small>2 to 4 players online</small>", function () { teamWin(); }, "rk-b--team")); r.appendChild(btn("Today's Rumble<small>" + (S.day.d === today() && S.day["s" + shape + sf] ? "Your best: " + num(S.day["s" + shape + sf]) : "Same rocks for everyone") + "</small>", function () { ranked("d"); })); r.appendChild(btn("Endless<small>" + (S.best["e" + shape + sf] ? "Your best: " + num(S.best["e" + shape + sf]) : "How long can you last?") + "</small>", function () { ranked("e"); })); r.appendChild(btn("Levels<small>" + L.LEVELS + " levels, " + L.BOSSES.length + " bosses</small>", levels)); b.appendChild(r);
		r = el("div", "rk-three"); r.appendChild(btn("Workshop" + (canBuy() ? ' <span aria-label="you can buy something" style="color:#e5304f">●</span>' : ""), workshop)); r.appendChild(btn("Rider", rider)); r.appendChild(btn("Leaderboard", function () { page("lb"); })); r.appendChild(btn("Save", keep)); r.appendChild(btn("Settings", settings)); r.appendChild(btn("Name", nameWin)); b.appendChild(r); ov.appendChild(b); ov.scrollTop = 0;
	}
	function nameWin() { win("Your player name", function (b) { b.appendChild(el("p", "", "This name is on the leaderboard and over your cart when you play as a team.")); var d = el("div"); b.appendChild(d); names.nameBox(d); var r = el("div", "rk-bs"); r.appendChild(btn("Done", closeWin, "rk-b--go")); b.appendChild(r); }); }
	function begin(o) { hide(); if (!o.team) { team = null; me = 0; } demo = null; playing = true; paused = false; ended = 0; wait = 0; heldBy = 0; poofs = []; rolls = [0, 0, 0, 0]; if (!o.team) o.tp = S.tp; inp = ""; aim = 31.5; acc = 0; prev = 0; keys = {}; ptr = null; hud = {}; bits = []; txt = []; o.shape = o.team ? o.shape : shape; g = L.make(o); pred = mine().x; $("rk-hud").hidden = false; view.classList.add("is-on"); document.documentElement.classList.add("rk-gaming"); layout(); stage.focus({ preventScroll: true }); }
	function level(n) { world = L.WORLDS[Math.floor((n - 1) / 10)].id; shape = stage.clientWidth / stage.clientHeight > 1.12 ? 1 : 0; begin({ mode: "l", lv: n, up: S.up }); var k = fresh(n); if (!S.n) say("Level 1", S.tp ? "Press where you want to be. The cannon fires by itself." : "Slide to move. The cannon fires by itself."); else say("Level " + n, k ? k.name + ": " + k.text : ""); S.n++; }
	function fresh(n) { var q = L.plan(n), i, k; for (i = 0; i < q.length; i++) { k = q[i].k; if (k && k !== 7 && !(S.seen >> k & 1)) { S.seen |= 1 << k; return L.KINDS[k]; } } return null; }
	function ranked(md) { world = md === "d" ? L.WORLDS[L.hash(today()) % 12].id : L.WORLDS[Math.floor(R() * 12)].id; shape = stage.clientWidth / stage.clientHeight > 1.12 ? 1 : 0; var s = today(); if (md === "e") { s = ""; var q = new Uint8Array(12); crypto.getRandomValues(q); q.forEach(function (b) { s += "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]; }); } begin({ mode: md, seed: s }); say(md === "d" ? "Today's Rumble" : "Endless", "Coins make the cannon stronger"); }
	function pause() {
		if (!playing || paused || g.over || g.won) return; if (team) return teamMenu(); paused = true; keys = {}; ptr = null; win("Paused", function (b) { var l = el("div", "rk-line"); l.appendChild(el("b", "", "Sound")); l.appendChild(volume()); b.appendChild(l); var r = el("div", "rk-bs"); r.appendChild(btn("Go on", resume, "rk-b--go")); r.appendChild(btn("Start again", function () { again(); })); r.appendChild(btn("Menu", function () { if (g.mode === "l") { S.coins += Math.floor(g.coins / 2); save(); } menu(); })); b.appendChild(r); if (g.mode === "l") b.appendChild(el("p", "rk-sub", "If you leave now you keep half of the coins of this level.")); }, { stay: 1 }); }
	function resume() { hide(); if (team && team.host && paused) T.hold(false); paused = false; prev = 0; acc = 0; stage.focus({ preventScroll: true }); }
	function again() { if (team) return; if (g.mode === "l") level(g.lv); else ranked(g.mode); }
	function volume() { var i = el("input"); i.type = "range"; i.min = 0; i.max = 1; i.step = 0.05; i.value = S.snd ? S.vol : 0; i.setAttribute("aria-label", "Sound volume"); i.oninput = function () { S.vol = +i.value; S.snd = S.vol > 0 ? 1 : 0; N.volume(S.vol); }; i.onchange = function () { N.fx("coin"); save(); }; return i; }
	function finish() {
		if (team) return teamDone(); var q = g, r, h; if (q.mode === "l") {
			var st = L.stars(q), p = L.pay(q), old = S.st[q.lv - 1], before = stars(); S.coins += p; if (st > old) S.st[q.lv - 1] = st; save(); N.fx(q.won ? "won" : "over"); var cart = A.CARTS.filter(function (c) { return c.need > before && c.need <= stars(); })[0];
			win(q.won ? (q.lv === L.LEVELS ? "You beat the whole game!" : "Level " + q.lv + " done!") : "Squashed!", function (b) {
				if (q.won) { h = el("div", "rk-stars"); h.setAttribute("aria-label", st + " of 3 stars"); for (var i = 0; i < 3; i++) { var x = el("span", i < st ? "on" : "", "★"); x.style.animationDelay = i * 0.22 + "s"; h.appendChild(x); if (i < st) setTimeout(N.fx, 260 + i * 220, "star", i); } b.appendChild(h); } else b.appendChild(el("p", "rk-c", "You got through " + Math.floor(100 * Math.min(1, q.done / q.all)) + "% of the rocks. " + (canBuy() ? "You have enough coins for something in the workshop." : "The coins are yours to keep.")));
				b.appendChild(el("p", "rk-c rk-gold", "+" + num(p) + " coins (you have " + num(S.coins) + ")")); if (cart) b.appendChild(el("p", "rk-c", "New cart colour: <b>" + cart.name + "</b>. Look in Rider."));
				r = el("div", "rk-bs"); if (q.won && q.lv < L.LEVELS) r.appendChild(btn("Next level", function () { level(q.lv + 1); }, "rk-b--go")); r.appendChild(btn(q.won ? "Play it again" : "Try again", function () { level(q.lv); }, q.won ? "" : "rk-b--go")); r.appendChild(btn("Workshop", function () { workshop(q.won && q.lv < L.LEVELS ? q.lv + 1 : q.lv); })); r.appendChild(btn("Menu", menu)); b.appendChild(r);
			}, { stay: 1 }); return;
		}
		var rec = L.record(q, inp), key = (q.mode === "d" ? "s" : "e") + q.shape + (mine().tp ? "t" : ""), was; if (q.mode === "d") { if (S.day.d !== q.seed) S.day = { d: q.seed, s0: 0, s1: 0, s0t: 0, s1t: 0 }; was = S.day[key]; if (q.sc > was) S.day[key] = q.sc; } else { was = S.best[key]; if (q.sc > was) S.best[key] = q.sc; } save(); N.fx("over"); lastRec = rec;
		win(q.mode === "d" ? "Today's Rumble" : "Endless", function (b) {
			b.appendChild(el("div", "rk-big", num(q.sc))); b.appendChild(el("p", "rk-c", (q.sc > was && was ? "Your new best! " : was > q.sc ? "Your best: " + num(was) + ". " : "") + "You lasted " + Math.floor(q.t / 3600) + ":" + ("0" + Math.floor(q.t / 60) % 60).slice(-2) + " and broke " + q.broke + " rocks." + (q.over === 2 ? " That is the full eight minutes!" : ""))); var h = el("div"); r = el("div", "rk-bs");
			r.appendChild(btn("Again", function () { ranked(q.mode); }, "rk-b--go")); r.appendChild(btn("Save to Hive", function () { kit.saveBox(h, rec); })); if (window.MESScoreShare) r.appendChild(btn(esc(MESScoreShare.label()), function () { share(q); })); r.appendChild(btn("Menu", menu)); var nb = el("div", "rk-post"); names.postBox(nb, rec); b.appendChild(nb); b.appendChild(r); b.appendChild(h);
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
	function upIcon(i) { var c = A.cvs(88), x = c.getContext("2d"), id = ["big", "rapid", "wide", "heart", "", "", "slow", "shield"][i]; if (id) x.drawImage(A.item(id, 44), 0, 0); else if (i === 5) x.drawImage(A.item("coin", 44), 0, 0); else { x.translate(44, 40); x.lineWidth = 17; x.strokeStyle = "#e5304f"; x.beginPath(); x.arc(0, 0, 23, 0, Math.PI, true); x.lineTo(-23, 26); x.moveTo(23, 0); x.lineTo(23, 26); x.stroke(); x.strokeStyle = "#dfe6f2"; x.beginPath(); x.moveTo(-23, 22); x.lineTo(-23, 36); x.moveTo(23, 22); x.lineTo(23, 36); x.stroke(); } return c; }
	function workshop(then) {
		then = typeof then === "number" ? then : 0; win("Workshop", function (b) {
			b.appendChild(el("p", "", '<span class="rk-gold">' + num(S.coins) + " coins</span> to spend. These work in the levels.")); var u = L.gun(S.up), G = el("div", "rk-ups");
			L.UP.forEach(function (q, i) { var lv = S.up[q.id], c = L.upCost(i, lv), n = {}, r = el("div", "rk-up" + (c > 0 && c <= S.coins ? " can" : "")), v, t; for (var k in S.up) n[k] = S.up[k]; n[q.id]++; v = L.gun(n); t = { dmg: u.dmg + " → " + v.dmg + " a shot", rate: u.rate.toFixed(1) + " → " + v.rate.toFixed(1) + " shots a second", bar: u.bar + " → " + v.bar + " barrels", hp: u.hp + " → " + v.hp + " hearts", mag: "Step " + lv + " → " + (lv + 1), long: "+" + lv * 15 + "% → +" + (lv + 1) * 15 + "% time", start: "A hit that costs nothing, every level", gold: "+" + lv * 10 + "% → +" + (lv + 1) * 10 + "%" }[q.id];
				r.appendChild(upIcon(i)); r.appendChild(el("div", "", "<b>" + q.name + "</b><small>" + q.text + "</small><small>" + (c < 0 ? "As good as it gets" : t) + "</small>")); var x = btn(c < 0 ? "Full" : num(c), function () { if (S.coins < c) return; S.coins -= c; S.up[q.id]++; N.fx("buy"); save(); T.me(); var y = ov.scrollTop; workshop(then); ov.scrollTop = y; }, c > 0 && c <= S.coins ? "rk-b--go" : ""); x.disabled = c < 0 || c > S.coins; x.setAttribute("aria-label", c < 0 ? q.name + " is full" : "Buy " + q.name + " for " + c + " coins"); r.appendChild(x); G.appendChild(r); });
			b.appendChild(G); var r = el("div", "rk-bs"); if (then) r.appendChild(btn("Play level " + then, function () { level(then); }, "rk-b--go")); r.appendChild(btn("Menu", menu)); b.appendChild(r); }, { wide: 1 });
	}
	function rider() {
		win("Who rides in the cart?", function (b) {
			var G = el("div", "rk-grid"), l = people(); function add(id, name, av) { var o = el("button", "rk-o"); o.type = "button"; var c = av ? picture(id || "auto", av, 152) : null, k = A.cvs(152); if (c) k.getContext("2d").drawImage(c, 0, 0); else A.cart(k.getContext("2d"), 90, 170, 11, { cart: S.cart }); o.appendChild(k); o.appendChild(el("span", "", esc(name))); o.setAttribute("aria-pressed", S.rider === id); o.onclick = function () { S.rider = id; setRider(); save(); T.me(); N.fx("tap"); rider(); }; G.appendChild(o); }
			if (!kitOn) b.appendChild(el("p", "rk-sub", "The people did not load (no internet?). The robot drives until they do.")); else { l.forEach(function (p) { add(p.id, p.name, p.av); }); if (/^c:/.test(S.rider) && !l.some(function (p) { return p.id === S.rider; })) add(S.rider, "From a code", whoIs(S.rider)); OURS.forEach(function (o) { add(o[0], o[1], ours(o[0])); }); } add("robot", "Robot", null); b.appendChild(G);
			if (kitOn) { b.appendChild(el("p", "rk-sub", (l.length ? "Your people come from the Avatar maker. " : "Make yourself in the ") + '<a href="/avatar">' + (l.length ? "Change them there" : "Avatar maker") + "</a>" + (l.length ? "." : ", then you are here too.") + " Or paste an avatar code:")); var r = el("div", "rk-line"), i = el("input", "tu-input"); i.placeholder = "Avatar code"; i.setAttribute("aria-label", "Avatar code"); i.autocomplete = "off"; i.spellcheck = false; r.appendChild(i); r.appendChild(btn("Use it", function () { var t = i.value.trim().replace(/^.*#f=/, ""), a = null; try { a = MESAvatar.decode(t); } catch (e) { /* not a code */ } if (!a) return toast("That is not an avatar code. Copy it on mes.fm/avatar."); S.rider = "c:" + t; setRider(); save(); T.me(); rider(); })); b.appendChild(r); }
			b.appendChild(el("span", "rk-lab", "Cart colour (you have " + stars() + " stars)")); G = el("div", "rk-grid"); A.CARTS.forEach(function (c, i) { var o = el("button", "rk-o"), k = A.cvs(152), on = stars() >= c.need; o.type = "button"; A.cart(k.getContext("2d"), 76, 132, 8.4, { cart: i, rider: riderPic }); o.appendChild(k); o.appendChild(el("span", "", on ? c.name : "★ " + c.need)); o.disabled = !on; o.setAttribute("aria-pressed", S.cart === i); o.onclick = function () { S.cart = i; save(); T.me(); N.fx("tap"); rider(); }; G.appendChild(o); }); b.appendChild(G);
		}, { wide: 1 });
	}
	var park = el("div"); park.hidden = true; root.appendChild(park);
	function keep() {
		save(); win("Save your game", function (b) { b.appendChild(el("p", "", "The game is kept in this browser by itself. To keep it if the browser is cleared, or to go on with it on another device, use one of these.")); if (!park.firstChild) { var x = el("div"); park.appendChild(x); bk = GK.backup(x, { app: "rock-rumble", name: "MES Rock Rumble", folder: "Rock Rumble", file: "my-rock-rumble", ext: "mesrock", code: 1, toast: toast, text: function () { return "MESROCK1." + JSON.stringify(S); }, restore: restore }); } b.appendChild(park.firstChild);
			var r = el("div", "rk-bs"); r.appendChild(btn("Start all over", function () { win("Delete this game?", function (d) { d.appendChild(el("p", "", "Your stars, coins and workshop go back to zero. This cannot be undone.")); var q = el("div", "rk-bs"); q.appendChild(btn("Keep my game", menu, "rk-b--go")); q.appendChild(btn("Delete it", function () { S = clean({ rider: S.rider, vol: S.vol, snd: S.snd, calm: S.calm, speed: S.speed, tp: S.tp, tph: S.tph }); save(); menu(); })); d.appendChild(q); }); })); b.appendChild(r); }, { done: function () { var q = ov.querySelector(".gk"); if (q) park.appendChild(q); } });
	}
	function restore(t) { var o; t = String(t).trim(); if (t.slice(0, 9) !== "MESROCK1.") return false; try { o = JSON.parse(t.slice(9)); } catch (e) { return false; } if (!o || !Array.isArray(o.st)) return false; o = clean(o); if (stars() > stars(o) && !confirm("The game you have here has " + stars() + " stars, the one you are opening has " + stars(o) + ". Open it anyway?")) return "Your game here was kept."; S = o; N.volume(S.snd ? S.vol : 0); save(); setRider(); return "Your game is back: " + stars() + " stars, " + num(S.coins) + " coins."; }
	function settings() { win("Settings", function (b) { b.appendChild(moves()); var l = el("div", "rk-line"), a2 = el("label"), c2 = el("input"); c2.type = "checkbox"; c2.checked = !S.tph; c2.onchange = function () { S.tph = c2.checked ? 0 : 1; save(); }; a2.appendChild(c2); a2.appendChild(document.createTextNode("Show this choice on the start screen")); l.appendChild(a2); b.appendChild(l); b.appendChild(el("span", "rk-lab", "Your name")); var nb = el("div"); b.appendChild(nb); names.nameBox(nb); l = el("div", "rk-line"); l.appendChild(el("b", "", "Sound")); l.appendChild(volume()); b.appendChild(l); l = el("div", "rk-line"); var i = el("input"); i.type = "range"; i.min = 0.6; i.max = 2.5; i.step = 0.1; i.value = S.speed; i.setAttribute("aria-label", "How far the cart goes when you slide"); i.onchange = function () { S.speed = +i.value; save(); }; l.appendChild(el("b", "", "Slide speed (touch)")); l.appendChild(i); b.appendChild(l); l = el("div", "rk-line"); var a = el("label"), c = el("input"); c.type = "checkbox"; c.checked = !!S.calm; c.onchange = function () { S.calm = c.checked ? 1 : 0; save(); }; a.appendChild(c); a.appendChild(document.createTextNode("Less movement (no shaking, fewer pieces)")); l.appendChild(a); b.appendChild(l); b.appendChild(el("p", "rk-sub", "Keys: <kbd>←</kbd> <kbd>→</kbd> or <kbd>A</kbd> <kbd>D</kbd> move, <kbd>P</kbd> pause, <kbd>M</kbd> sound, <kbd>F</kbd> Fill window.")); }); }

	/* ---------- team play (net.js) ---------- */
	var NOTE = "", T = window.MESRockNet.make({
		hello: function () { return { name: names.ask(), av: myCode(), cart: S.cart, tp: S.tp, up: S.up }; }, clean: card, pick: function () { return { mode: "t", lv: next() }; },
		status: function (t) { NOTE = t; var e = ov.querySelector(".rk-tnote"); if (e) e.textContent = t; else if (t && T.room && !playing) toast(t); },
		lobby: function () { if (playing && team && !(g.over || g.won)) return; if (winOn && !winOn.lob && !winOn.tm) return; lobby(); },
		start: teamStart, turn: function (c, k) { if (team && !team.host) queue.push({ c: c, k: typeof k === "number" ? k : null }); },
		hold: function (on) { heldBy = on; if (playing) say(on ? who(0) + " has paused the game" : "Go on!"); }, gone: function (i) { if (playing && team && team.cards[i]) toast(team.cards[i].name + " has left."); }, end: teamEnd });
	function card(c) { c = c && typeof c === "object" ? c : {}; var q = { name: MESArcadeNames.clean(c.name) || "Player", av: typeof c.av === "string" && c.av.length <= 2000 ? c.av : "", cart: int(c.cart, 0, A.CARTS.length - 1, 0), tp: c.tp ? 1 : 0, up: {} }; L.UP.forEach(function (u) { q.up[u.id] = int(c.up && c.up[u.id], 0, u.max, 0); }); return q; }
	function face(c) { if (!c.av || !window.MESAvatar) return null; var a = null; try { a = MESAvatar.decode(c.av); } catch (e) { /* not a person */ } return a ? picture("t:" + c.av, a, 256) : null; }
	function link() { return SITE + "#team=" + T.room.code; }
	function teamWin(code) {
		if (T.room) return lobby(); win("Play as a team", function (b) {
			b.appendChild(el("p", "", "Two to four players, each on their own phone or computer, blast the same rocks together. You drive through each other, and the game counts who breaks the most.")); b.appendChild(el("span", "rk-lab", "Your name")); var n = el("div"); b.appendChild(n); names.nameBox(n);
			var r = el("div", "rk-bs"); r.appendChild(btn("Make a team<small>You get a code to send to your friends</small>", function () { T.host(); }, code ? "" : "rk-b--go")); b.appendChild(r); b.appendChild(el("span", "rk-lab", "Or join a friend's team")); r = el("div", "rk-line"); var i = el("input", "tu-input"); i.placeholder = "Code, like k7m2pq"; i.setAttribute("aria-label", "Team code"); i.autocomplete = "off"; i.autocapitalize = "none"; i.spellcheck = false; i.value = code || ""; i.addEventListener("keydown", function (e) { if (e.key === "Enter") T.join(i.value); }); r.appendChild(i); r.appendChild(btn("Join", function () { T.join(i.value); }, code ? "rk-b--go" : "")); b.appendChild(r);
			b.appendChild(el("p", "rk-tnote")).textContent = NOTE; b.lastChild.setAttribute("role", "status"); b.appendChild(el("p", "rk-sub", "Only people with the code can come in, and there is no chat. Your devices connect to each other directly, so the others' devices can see your internet address, as in a video call. Play with people you know."));
		}, { tm: 1 }); NOTE = "";
	}
	function lobby() {
		var K = T.room; if (!K) return menu(); if (team || playing) { playing = false; team = null; me = 0; g = null; document.documentElement.classList.remove("rk-gaming"); view.classList.remove("is-on"); $("rk-hud").hidden = true; layout(); }
		win("Your team", function (b) {
			if (K.host) { b.appendChild(el("p", "", "Send this code to your friends. They open mes.fm/rock-rumble, press <b>Play as a team</b> and type it in, or just open the link.")); var l = el("div", "rk-line"); l.appendChild(el("span", "rk-code", esc(K.code))); l.appendChild(btn("Copy the link", function () { GKcopy(link()); })); if (navigator.share) l.appendChild(btn("Send…", function () { navigator.share({ title: "MES Rock Rumble", text: "Play Rock Rumble with me. Team code: " + K.code, url: link() }).catch(function () { /* closed */ }); })); b.appendChild(l); }
			var G = el("div", "rk-team"); K.cards.forEach(function (c, i) { if (!c) return; var o = el("div", "rk-mate"), k = A.cvs(152); A.cart(k.getContext("2d"), 80, 140, 8.6, { cart: c.cart, rider: face(c) }); o.appendChild(k); o.appendChild(el("b", "", esc(c.name))); o.appendChild(el("small", "", (i === K.seat ? "You" : i ? "Here" : "Team leader") + " · " + (c.tp ? "teleport" : "slide"))); G.appendChild(o); }); if (K.host && K.cards.length < L.TEAM) G.appendChild(el("div", "rk-mate wait", "<span>…</span><b>Waiting</b><small>" + (L.TEAM - K.cards.length) + " more can join</small>")); b.appendChild(G); b.appendChild(el("p", "rk-tnote")).textContent = NOTE; b.lastChild.setAttribute("role", "status");
			var r, p = K.pick; if (K.host) { r = el("div", "rk-two"); [["t", "Team Rumble", "3 minutes, for the leaderboard"], ["l", "Level " + p.lv, L.WORLDS[Math.floor((p.lv - 1) / 10)].name + ", your workshop counts"]].forEach(function (q) { var x = btn(q[1] + "<small>" + q[2] + "</small>", function () { T.pick({ mode: q[0], lv: p.lv }); }); x.setAttribute("aria-pressed", p.mode === q[0]); r.appendChild(x); }); b.appendChild(r);
				if (p.mode === "l") { r = el("div", "rk-line rk-step"); var go = function (d) { T.pick({ mode: "l", lv: Math.max(1, Math.min(top, p.lv + d)) }); }, top = Math.min(L.LEVELS, next()); [["−10", -10], ["−1", -1], ["+1", 1], ["+10", 10]].forEach(function (q) { var x = btn(q[0], function () { go(q[1]); }); x.disabled = q[1] < 0 ? p.lv <= 1 : p.lv >= top; r.appendChild(x); if (q[1] === -1) r.appendChild(el("b", "", "Level " + p.lv)); }); b.appendChild(r); }
				r = el("div", "rk-bs"); var s = btn(K.cards.length < 2 ? "Waiting for a friend…" : "Start with " + K.cards.length + " players", function () { shape = stage.clientWidth / stage.clientHeight > 1.12 ? 1 : 0; T.start(shape); }, "rk-b--go"); s.disabled = K.cards.length < 2; r.appendChild(s); }
			else { b.appendChild(el("p", "rk-c", K.cards.length ? "Next: <b>" + (p.mode === "t" ? "Team Rumble, 3 minutes" : "Level " + p.lv) + "</b>. " + esc(K.cards[0] ? K.cards[0].name : "The team leader") + " starts the game." : "Connecting…")); r = el("div", "rk-bs"); }
			r.appendChild(btn("Rider", function () { rider(); })); r.appendChild(btn("Leave the team", function () { T.leave(); menu(); })); b.appendChild(r); b.appendChild(moves());
		}, { wide: 1, stay: 1, lob: 1 }); NOTE = "";
	}
	function GKcopy(t) { var ok = function () { toast("Link copied. Send it to your friends."); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, function () { prompt("Copy this link", t); }); else prompt("Copy this link", t); }
	function teamStart(o) {
		if ($("rk-p-play").hidden) page("play"); team = { host: o.seat === 0, cards: o.cards, sent: "" }; me = o.seat; queue = []; team.cards.forEach(function (c) { c.pic = face(c); }); world = o.mode === "l" ? L.WORLDS[Math.floor((o.lv - 1) / 10)].id : L.WORLDS[L.hash(o.seed) % 12].id; S.tm++; save();
		begin({ mode: o.mode, lv: o.mode === "l" ? o.lv : 0, seed: o.seed, shape: o.shape, team: o.cards.map(function (c) { return { up: c.up, tp: c.tp }; }) }); aim = (mine().x - 7) / (g.W - 14) * 63; say(o.mode === "l" ? "Level " + o.lv : "Team Rumble", o.mode === "l" ? "Break them all together" : "Three minutes. Go for it together!");
	}
	function teamMenu() {
		if (team.host) { paused = true; T.hold(true); } keys = {}; ptr = null; win(team.host ? "Paused" : "Menu", function (b) { var l = el("div", "rk-line"); l.appendChild(el("b", "", "Sound")); l.appendChild(volume()); b.appendChild(l); b.appendChild(el("p", "rk-sub", team.host ? "The game waits for everybody in your team." : "The game goes on while this is open.")); var r = el("div", "rk-bs"); r.appendChild(btn("Go on", resume, "rk-b--go")); if (team.host) r.appendChild(btn("Stop this game", function () { T.back(); lobby(); })); r.appendChild(btn("Leave the team", function () { T.leave(); menu(); })); b.appendChild(r); }, { stay: 1, go: 1 });
	}
	function teamEnd(t) { T.room = null; if (playing && g.mode === "l" && !g.over && !g.won) { S.coins += Math.floor(g.coins / 2); save(); } team = null; playing = false; hide(); menu(); win("Team", function (b) { b.appendChild(el("p", "", esc(t))); var r = el("div", "rk-bs"); r.appendChild(btn("Make or join a team", function () { teamWin(); }, "rk-b--go")); r.appendChild(btn("Menu", menu)); b.appendChild(r); }); }
	function teamDone() {
		var q = g, tm = team, my = me, hi = function (k) { return Math.max.apply(null, q.ps.map(function (p) { return p[k]; })); }, rec = q.mode === "t" ? L.record(q, inp, null, my) : null, st = 0, p = 0, h = el("div"), nb = el("div", "rk-post"), fits; lastRec = rec;
		if (q.mode === "l") { st = L.stars(q); p = L.pay(q, my); S.coins += p; fits = q.lv <= next(); if (fits && st > S.st[q.lv - 1]) S.st[q.lv - 1] = st; save(); } N.fx(q.won || q.over === 2 ? "won" : "over"); if (rec) names.postBox(nb, rec);
		function show() {
			win(q.mode === "t" ? (q.over === 2 ? "Time! Well played" : "All squashed!") : q.won ? "Level " + q.lv + " done together!" : "All squashed!", function (b) {
				b.appendChild(el("div", "rk-big", num(q.sc))); b.appendChild(el("p", "rk-c", "points together, and " + q.broke + " rocks broken" + (st ? " · " + "★★★".slice(0, st) : "") + "."));
				var o = q.ps.map(function (p, i) { return i; }).sort(function (a, b) { return q.ps[b].broke - q.ps[a].broke || q.ps[b].sc - q.ps[a].sc; }), t = "<table class=\"rk-tbl\"><thead><tr><th>Player</th><th>Rocks</th><th>Points</th><th>Coins</th><th>Hits</th></tr></thead><tbody>"; o.forEach(function (i) { var z = q.ps[i]; t += "<tr" + (i === my ? ' class="me"' : "") + "><td>" + (z.broke === hi("broke") && z.broke ? "👑 " : "") + esc(tm.cards[i].name) + (i === my ? " (you)" : "") + "</td><td>" + z.broke + "</td><td>" + num(z.sc) + "</td><td>" + z.coins + "</td><td>" + z.lost + "</td></tr>"; }); b.appendChild(el("div", "rk-scr", t + "</tbody></table>"));
				if (q.mode === "l") b.appendChild(el("p", "rk-c rk-gold", "+" + num(p) + " coins for you (you have " + num(S.coins) + ")" + (q.won && !fits ? ". Your own map goes on at level " + next() + "." : ""))); else b.appendChild(nb);
				var r = el("div", "rk-bs"), K = T.room; if (K && K.host) { r.appendChild(btn(q.mode === "l" && q.won && q.lv < L.LEVELS ? "Next level" : "Again", function () { if (q.mode === "l" && q.won && q.lv < L.LEVELS) K.pick = { mode: "l", lv: q.lv + 1 }; T.back(); if (T.room && T.room.cards.length > 1) T.start(shape); else lobby(); }, "rk-b--go")); r.appendChild(btn("Back to the team", function () { T.back(); lobby(); })); } else if (K) { r.appendChild(btn("Back to the team", function () { lobby(); }, "rk-b--go")); b.appendChild(el("p", "rk-sub rk-c", esc(tm.cards[0].name) + " can start the next game.")); } else r.appendChild(btn("Menu", menu, "rk-b--go"));
				if (rec) r.appendChild(btn("Save to Hive", function () { kit.saveBox(h, rec); })); if (q.mode === "l") r.appendChild(btn("Workshop", function () { workshop(0); })); r.appendChild(btn("Leave the team", function () { T.leave(); menu(); })); b.appendChild(r); b.appendChild(h);
			}, { stay: 1, wide: 1 });
		}
		show();
	}

	/* ---------- leaderboard ---------- */
	var kit = GK.make({ game: "rock-rumble", name: "MES Rock Rumble", lib: L, toast: toast, desc: function (r) { return "Save a Rock Rumble game (" + num(r.sc) + " points)"; } }), lbB = "n", lbK = "d", lbS = 0, lbM = 0, lbP = 2, names = window.MESArcadeNames.make({ game: "rock-rumble", lib: L, toast: toast, onName: function () { T.me(); } });
	function lb() {
		var t = lbK === "t", key = t ? L.boardOf("t", lbS, "", lbP) : L.boardOf(lbK, lbS, today(), lbM), cols = [["Points", function (r) { return num(r.sc); }], ["Time", function (r) { return Math.floor(r.n / 60) + ":" + ("0" + r.n % 60).slice(-2); }]];
		$("rk-lbnote").textContent = (lbK === "d" ? "Today's rocks (" + today() + ", UTC). " : t ? "Team Rumble: three minutes together, " + lbP + " players. " : "The best endless games ever. ") + (lbS ? "Wide arena: computers and phones on their side." : "Tall arena: phones held upright.");
		[["rk-lbb", lbB], ["rk-lbk", lbK], ["rk-lbs", lbS], ["rk-lbm", lbM], ["rk-lbp", lbP]].forEach(function (q) { [].forEach.call($(q[0]).children, function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-v") === String(q[1])); }); }); $("rk-lbm").hidden = t; $("rk-lbp").hidden = !t; $("rk-hivecard").hidden = lbB !== "h"; $("rk-namecard").hidden = lbB === "h";
		if (lbB === "h") { kit.board($("rk-lb"), key, cols, "Nobody yet. Be the first!"); kit.login($("rk-login"), lb); } else { names.board($("rk-lb"), key, cols, "Nobody yet. Be the first!"); names.nameBox($("rk-namebox"), lb); }
	}
	[["rk-lbb", function (v) { lbB = v; }], ["rk-lbk", function (v) { lbK = v; }], ["rk-lbs", function (v) { lbS = +v; }], ["rk-lbm", function (v) { lbM = +v; }], ["rk-lbp", function (v) { lbP = +v; }]].forEach(function (q) { $(q[0]).onclick = function (e) { var b = e.target.closest("button"); if (b) { q[1](b.getAttribute("data-v")); lb(); } }; }); $("rk-lbref").onclick = lb;
	function page(k) { if (k === "lb") { if (!team) pause(); lbS = g ? g.shape : shape; lbM = S.tp; if (view.classList.contains("mes-pfill") && view.__mesPanel) view.__mesPanel.fill.click(); } [].forEach.call(root.querySelectorAll(".rk-tab"), function (b) { var on = b.getAttribute("data-t") === k; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; }); $("rk-p-play").hidden = k !== "play"; $("rk-p-lb").hidden = k !== "lb"; if (k === "lb") lb(); else layout(); }
	[].forEach.call(root.querySelectorAll(".rk-tab"), function (b) { b.onclick = function () { page(b.getAttribute("data-t")); }; b.onkeydown = function (e) { if (/^Arrow(Left|Right)$/.test(e.key)) { var o = b.nextElementSibling || b.previousElementSibling; o.focus(); o.click(); } }; });
	$("rk-kinds").innerHTML = L.KINDS.map(function (k) { return "<dt>" + k.name + "</dt><dd>" + k.text + "</dd>"; }).join("");

	(function wait(n) { if (window.MESPanel) { if (!view.__mesPanel) window.MESPanel.add(view, { bar: $("rk-vbar"), title: "MES Rock Rumble", onChange: function () { setTimeout(layout, 40); } }); } else if (n < 200) setTimeout(function () { wait(n + 1); }, 50); })(0);
	if (window.ResizeObserver) new ResizeObserver(function () { layout(); }).observe(stage); window.addEventListener("resize", layout); window.addEventListener("pagehide", save);
	menu(); setRider(); (function () { var c = MESRockNet.parse(location.hash); if (c) { history.replaceState(null, "", location.pathname + location.search); teamWin(c); } })();
	window.MESRockDebug = { get g() { return g; }, get S() { return S; }, get inp() { return inp; }, get rec() { return lastRec; }, set: function (o) { S = clean(o); save(); menu(); }, level: level, ranked: ranked, menu: menu, levels: levels, workshop: workshop, rider: rider, settings: settings, keep: keep, page: page, pause: pause, T: T, teamWin: teamWin, lobby: lobby, get team() { return team; }, get queue() { return queue.length; }, aim: function (v) { aim = v; },
		/* run n ticks with the computer player (requestAnimationFrame does not run in a hidden pane) */
		run: function (n, bot) { for (var i = 0; i < n; i++) { if (bot !== false && playing && g.t % 4 === 0) aim = L.bot(g, { look: 55, p: me }); if (one()) break; if (ov.hidden === false && playing && !team) break; } draw(); if (playing) hudDraw(); return [g.t, g.sc, mine().hp, g.over, g.won]; } };
})();
