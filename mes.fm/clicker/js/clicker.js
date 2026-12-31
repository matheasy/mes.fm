/* MES Clicker rules (window.MESClick, require()-able). Pure: no DOM, no clock of its own, every function gets the time it needs.

   Two games share it:
   1. The long game (create / tap / buy / tick / goals / party), plain floating point, kept in this browser.
   2. The 60 second Rush (rush*), whole numbers only, so a saved Rush replays to the same score in every JavaScript engine.
   mes.fm/api/_clicker-lib.js must stay byte-identical (cp after editing; the tests check). */
(function () {
	"use strict";
	var ID = "mes_clicker", SAVE_V = 1;
	var NAMES = ["", " thousand", " million", " billion", " trillion", " quadrillion", " quintillion", " sextillion", " septillion", " octillion", " nonillion", " decillion", " undecillion", " duodecillion", " tredecillion", " quattuordecillion", " quindecillion", " sexdecillion", " septendecillion", " octodecillion", " novemdecillion", " vigintillion"];
	var SHORT = ["", "K", "M", "B", "T", "Qa", "Qi", "Sx", "Sp", "Oc", "No", "Dc", "Ud", "Dd", "Td", "Qt", "Qd", "Sd", "St", "Od", "Nd", "Vg"];

	/* ---------- the long game ---------- */
	/* id, name, one line, first price, sprinkles a second each */
	var HELPERS = [
		["hand", "Helping Hand", "Taps for you, very politely.", 15, 0.1],
		["puppy", "Puppy Paw", "Taps with its paw, then wants a hug.", 110, 1],
		["robot", "Toy Robot", "Beep. Tap. Beep. Tap.", 1200, 8.5],
		["bubble", "Bubble Machine", "Every bubble pops into sprinkles.", 13500, 50],
		["garden", "Candy Garden", "Water it and sprinkles grow.", 140000, 280],
		["van", "Snack Van", "Plays a song and brings more.", 1.5e6, 1900],
		["slime", "Slime Lab", "Squishy, sparkly and very busy.", 2.1e7, 11000],
		["rainbow", "Rainbow Slide", "Seven colours, all downhill.", 3.4e8, 68000],
		["cave", "Crystal Cave", "The walls are made of sugar.", 5.4e9, 420000],
		["cloud", "Cloud Kitchen", "It rains sprinkles on purpose.", 8e10, 2.7e6],
		["rocket", "Moon Rocket", "Moon dust tastes like vanilla.", 1.1e12, 1.8e7],
		["whale", "Star Whale", "Swims through the Milky Way.", 1.6e13, 1.3e8],
		["teapot", "Time Teapot", "Pours yesterday's sprinkles again.", 2.4e14, 1e9],
		["dream", "Dream Engine", "Whatever you dream, it makes.", 3.8e15, 8e9]
	].map(function (h, i) { return { i: i, id: h[0], name: h[1], desc: h[2], cost: h[3], rate: h[4] }; });
	var GROW = 1.15;
	/* a helper works twice as hard at each of these counts (bought as an upgrade) */
	var TIERS = [[1, 10, "Snack break"], [10, 60, "Comfy shoes"], [25, 900, "Best friends"], [50, 6e4, "Turbo mode"], [100, 6e6, "Golden tools"], [150, 6e9, "Party hats"], [200, 6e12, "Super stars"], [250, 6e15, "Legends"]];

	/* upgrades: {id, name, text, cost, need(s), kind, ...} */
	var UP = [];
	HELPERS.forEach(function (h) {
		TIERS.forEach(function (t, k) { UP.push({ id: "h" + h.i + "_" + k, name: h.name + ": " + t[2], text: h.name + "s make twice as much.", cost: h.cost * t[1], kind: "helper", h: h.i, need: t[0] }); });
	});
	[[100, "Strong finger", 1], [600, "Two fingers", 5], [8000, "Drum roll", 50], [120000, "Thunder thumb", 500], [3e6, "Tap dance", 5000]].forEach(function (u, k) { UP.push({ id: "t" + k, name: u[1], text: "Every tap makes twice as much.", cost: u[0], kind: "tap", need: u[2] * 100 }); });
	[[5e4, 0.01], [5e6, 0.01], [5e8, 0.02], [5e10, 0.02], [5e12, 0.03], [5e14, 0.03], [5e16, 0.04]].forEach(function (u, k) { UP.push({ id: "p" + k, name: ["Sticky fingers", "Magic gloves", "Sparkle rings", "Comet mittens", "Galaxy gloves", "Dream hands", "Hands of everything"][k], text: "Each tap also makes " + Math.round(u[1] * 100) + "% of a second's sprinkles.", cost: u[0], kind: "share", v: u[1], need: u[0] / 5 }); });
	["Vanilla", "Strawberry", "Chocolate", "Mint", "Caramel", "Blueberry", "Lemon", "Bubblegum", "Salted caramel", "Passion fruit", "Cotton candy", "Birthday cake", "Unicorn", "Midnight berry", "Northern lights", "Stardust"].forEach(function (n, k) {
		var p = [2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 10, 10, 12, 15][k];
		UP.push({ id: "f" + k, name: n + " flavour", text: "Everything makes " + p + "% more.", cost: 2.5e4 * Math.pow(12, k), kind: "all", v: p / 100, need: 5e3 * Math.pow(12, k) });
	});
	[[7777, "Lucky charm", "Lucky stars come more often."], [7.7e7, "Clover field", "Lucky stars come more often."], [7.7e11, "Wishing well", "Lucky stars work twice as long."]].forEach(function (u, k) { UP.push({ id: "l" + k, name: u[1], text: u[2], cost: u[0], kind: "luck", need: k + 1 }); });
	var UPI = {}; UP.forEach(function (u) { UPI[u.id] = u; });

	/* the party shop: bought with golden sprinkles, kept for good */
	var PERKS = [
		{ id: "night", name: "Night shift", text: "Helpers work at full speed while you are away (they do half otherwise).", cost: 3 },
		{ id: "long", name: "Big lunch box", text: "Helpers keep going for 24 hours without you (8 otherwise).", cost: 5 },
		{ id: "start", name: "Head start", text: "Every party starts with 10 Helping Hands and 5 Puppy Paws.", cost: 4 },
		{ id: "combo", name: "Bouncy fingers", text: "The combo fills twice as fast and goes up to ×4.", cost: 8 },
		{ id: "cheap", name: "Coupon book", text: "Helpers cost 10% less.", cost: 15 },
		{ id: "star", name: "Star magnet", text: "Lucky stars stay on the screen twice as long.", cost: 20 },
		{ id: "crit", name: "Jackpot taps", text: "One tap in 20 is worth ten.", cost: 35 },
		{ id: "gold", name: "Extra shiny", text: "Golden sprinkles help 3% each, not 2%.", cost: 60 }
	];
	var PKI = {}; PERKS.forEach(function (p) { PKI[p.id] = p; });

	function fresh(now) {
		return { v: SAVE_V, n: 0, run: 0, all: 0, own: HELPERS.map(function () { return 0; }), up: {}, goals: {}, taps: 0, hand: 0, stars: 0, gold: 0, spent: 0, perks: {}, parties: 0, best: 0, combo: 0, buff: [], t0: now || 0, t: now || 0, play: 0, looks: 0, sounds: {}, rush: 0, rushes: 0, rev: 0 };
	}
	function perk(s, k) { return !!s.perks[k]; }
	function count(s) { return s.own.reduce(function (a, b) { return a + b; }, 0); }
	function goalsDone(s) { var n = 0, k; for (k in s.goals) if (GI[k]) n++; return n; }

	function cost(s, i, n) {
		var c = HELPERS[i].cost * Math.pow(GROW, s.own[i]) * (Math.pow(GROW, n || 1) - 1) / (GROW - 1);
		return Math.ceil(c * (perk(s, "cheap") ? 0.9 : 1));
	}
	function canBuy(s, i) {                                          // how many the sprinkles are enough for
		var b = HELPERS[i].cost * Math.pow(GROW, s.own[i]) * (perk(s, "cheap") ? 0.9 : 1), n = Math.max(0, Math.floor(Math.log(s.n * (GROW - 1) / b + 1) / Math.log(GROW)));
		while (n > 0 && cost(s, i, n) > s.n) n--;
		return n;
	}
	function each(s, i) { var r = HELPERS[i].rate; for (var k = 0; k < TIERS.length; k++) if (s.up["h" + i + "_" + k]) r *= 2; return r; }
	function mult(s) {
		var m = 1; UP.forEach(function (u) { if (u.kind === "all" && s.up[u.id]) m *= 1 + u.v; });
		return m * (1 + 0.01 * goalsDone(s)) * (1 + (perk(s, "gold") ? 0.03 : 0.02) * s.gold);
	}
	function buff(s, k) { var m = 1; s.buff.forEach(function (b) { if (b.k === k) m *= b.m; }); return m; }
	function base(s) { var a = 0; for (var i = 0; i < HELPERS.length; i++) a += s.own[i] * each(s, i); return a * mult(s); }
	function rate(s) { return base(s) * buff(s, "all"); }
	function comboMax(s) { return perk(s, "combo") ? 4 : 3; }
	function comboX(s) { return 1 + (comboMax(s) - 1) * s.combo; }
	function tapValue(s) {                                           // without the combo and the jackpot
		var v = 1, share = 0; UP.forEach(function (u) { if (!s.up[u.id]) return; if (u.kind === "tap") v *= 2; else if (u.kind === "share") share += u.v; });
		return (v * mult(s) + share * base(s)) * buff(s, "all") * buff(s, "tap");
	}
	function gain(s, v) { if (!(v > 0)) return; s.n += v; s.run += v; s.all += v; }
	/* r = a random number 0..1 for the jackpot. -> {v, crit} */
	function tap(s, r) {
		s.combo = Math.min(1, s.combo + (perk(s, "combo") ? 0.03 : 0.015));
		var c = perk(s, "crit") && r < 0.05, v = tapValue(s) * comboX(s) * (c ? 10 : 1);
		gain(s, v); s.taps++; s.hand += v;
		return { v: v, crit: c };
	}
	/* dt in seconds; only while the page is open */
	function tick(s, dt) {
		if (!(dt > 0)) return; dt = Math.min(dt, 3600);
		gain(s, rate(s) * dt); s.play += dt; s.combo = Math.max(0, s.combo - dt / 6);
		if (s.buff.length) { s.buff.forEach(function (b) { b.t -= dt; }); s.buff = s.buff.filter(function (b) { return b.t > 0; }); }
	}
	function buy(s, i, n) {
		n = Math.max(1, n | 0); if (!HELPERS[i]) return false; var c = cost(s, i, n);
		if (!(s.n >= c)) return false; s.n -= c; s.own[i] += n; return true;
	}
	function upOpen(s, u) {                                          // may it be shown in the shop?
		if (s.up[u.id]) return false;
		if (u.kind === "helper") return s.own[u.h] >= u.need;
		if (u.kind === "tap") return s.hand >= u.need;
		if (u.kind === "luck") return s.stars >= u.need * 3 && s.run >= u.cost / 20;
		return s.run >= u.need;
	}
	function ups(s) { return UP.filter(function (u) { return upOpen(s, u); }).sort(function (a, b) { return a.cost - b.cost; }); }
	function buyUp(s, id) { var u = UPI[id]; if (!u || !upOpen(s, u) || !(s.n >= u.cost)) return false; s.n -= u.cost; s.up[id] = 1; return true; }

	/* lucky stars: seconds until the next one, how long it stays, what it brings */
	function starWait(s, r) { return (70 + 80 * r) * (s.up.l0 ? 0.75 : 1) * (s.up.l1 ? 0.75 : 1); }
	function starStay(s) { return perk(s, "star") ? 24 : 12; }
	function star(s, r) {
		var long = s.up.l2 ? 2 : 1; s.stars++;
		if (r < 0.45) { s.buff = s.buff.filter(function (b) { return b.k !== "all"; }); s.buff.push({ k: "all", m: 5, t: 30 * long, d: 30 * long }); return { k: "all", text: "Sprinkle storm! Everything ×5 for " + 30 * long + " seconds" }; }
		if (r < 0.7) { s.buff = s.buff.filter(function (b) { return b.k !== "tap"; }); s.buff.push({ k: "tap", m: 20, t: 12 * long, d: 12 * long }); return { k: "tap", text: "Tap frenzy! Every tap ×20 for " + 12 * long + " seconds" }; }
		var v = Math.max(15, Math.min(base(s) * 600, s.n * 0.15) + 13); gain(s, v); return { k: "gift", v: v, text: "A present: " + fmt(v) + " sprinkles" };
	}

	/* away: seconds = what the clock says; a clock set back gives nothing and takes nothing */
	function offline(s, now) {
		var sec = Math.max(0, (now - s.t) / 1000), cap = (perk(s, "long") ? 24 : 8) * 3600, used = Math.min(sec, cap), v = sec < 60 ? 0 : base(s) * used * (perk(s, "night") ? 1 : 0.5);
		if (sec >= 60) { s.buff = []; s.combo = 0; }
		s.t = now; gain(s, v); return { sec: sec, used: used, v: v, capped: sec > cap };
	}

	/* the party (start again, keep golden sprinkles) */
	var GOLD = 2e8;
	function goldFor(all) { return Math.floor(Math.cbrt(all / GOLD)); }
	function partyGain(s) { return Math.max(0, goldFor(s.all) - s.spent - s.gold); }
	function nextGold(s) { return Math.pow(s.gold + s.spent + partyGain(s) + 1, 3) * GOLD; }
	function party(s) {
		var g = partyGain(s); if (g < 1) return 0;
		s.gold += g; s.parties++; s.best = Math.max(s.best, s.run); s.n = 0; s.run = 0; s.hand = 0; s.up = {}; s.combo = 0; s.buff = []; s.own = HELPERS.map(function () { return 0; });
		if (perk(s, "start")) { s.own[0] = 10; s.own[1] = 5; }
		return g;
	}
	function buyPerk(s, id) { var p = PKI[id]; if (!p || s.perks[id] || s.gold < p.cost) return false; s.gold -= p.cost; s.spent += p.cost; s.perks[id] = 1; return true; }

	/* goals: each one finished = everything makes 1% more. [id, name, text, value(s), target] */
	var GOALS = [];
	function G(id, name, text, f, to) { GOALS.push({ id: id, name: name, text: text, f: f, to: to }); }
	[[1, "First tap"], [100, "Warming up"], [1000, "Busy finger"], [5000, "Tap champion"], [20000, "Unstoppable"], [100000, "Finger of steel"]].forEach(function (x) { G("tap" + x[0], x[1], "Tap " + words(x[0]) + (x[0] === 1 ? " time." : " times."), function (s) { return s.taps; }, x[0]); });
	[[1e3, "A handful"], [1e5, "A bowlful"], [1e6, "A bathtub"], [1e8, "A swimming pool"], [1e10, "A lake"], [1e12, "An ocean"], [1e15, "A planet"], [1e18, "A solar system"], [1e21, "A galaxy"], [1e24, "Everything, everywhere"]].forEach(function (x, k) { G("all" + k, x[1], "Make " + words(x[0]) + " sprinkles in all.", function (s) { return s.all; }, x[0]); });
	[[10, "Small team"], [50, "Big team"], [100, "Whole class"], [250, "Whole school"], [500, "Whole town"], [1000, "Whole country"]].forEach(function (x) { G("own" + x[0], x[1], "Have " + words(x[0]) + " helpers.", count, x[0]); });
	HELPERS.forEach(function (h) { G("first" + h.i, "Hello, " + h.name + "!", "Get your first " + h.name + ".", function (s) { return s.own[h.i]; }, 1); G("fifty" + h.i, h.name + " club", "Have 50 of them.", function (s) { return s.own[h.i]; }, 50); });
	[[1, "Make a wish"], [10, "Star catcher"], [50, "Star collector"], [200, "Night sky"]].forEach(function (x) { G("star" + x[0], x[1], "Catch " + words(x[0]) + (x[0] === 1 ? " lucky star." : " lucky stars."), function (s) { return s.stars; }, x[0]); });
	[[5, "Shopping list"], [20, "Improver"], [50, "Inventor"], [100, "Genius"]].forEach(function (x) { G("ups" + x[0], x[1], "Own " + x[0] + " upgrades at once.", function (s) { return Object.keys(s.up).length; }, x[0]); });
	[[1, "Party time"], [5, "Party animal"], [20, "Party planet"]].forEach(function (x) { G("party" + x[0], x[1], "Hold " + words(x[0]) + (x[0] === 1 ? " big party." : " big parties."), function (s) { return s.parties; }, x[0]); });
	G("look1", "My style", "Change how your treat looks.", function (s) { return s.looks; }, 1); G("look25", "Designer", "Change the look 25 times.", function (s) { return s.looks; }, 25);
	G("snd5", "Good ears", "Try 5 different sounds.", function (s) { return Object.keys(s.sounds).length; }, 5); G("snd12", "Sound studio", "Try 12 different sounds.", function (s) { return Object.keys(s.sounds).length; }, 12);
	G("combo", "On fire", "Fill the combo bar.", function (s) { return s.combo >= 0.999 ? 1 : 0; }, 1);
	[[1, "Rush hour"], [10, "Rush regular"]].forEach(function (x) { G("rush" + x[0], x[1], "Finish " + words(x[0]) + (x[0] === 1 ? " Rush." : " Rushes."), function (s) { return s.rushes; }, x[0]); });
	G("rs1", "Quick hands", "Score 5,000 in a Rush.", function (s) { return s.rush; }, 5000); G("rs2", "Rush master", "Score 50,000 in a Rush.", function (s) { return s.rush; }, 50000);
	var GI = {}; GOALS.forEach(function (g) { GI[g.id] = g; });
	function checkGoals(s) { var out = []; GOALS.forEach(function (g) { if (!s.goals[g.id] && g.f(s) >= g.to) { s.goals[g.id] = 1; out.push(g); } }); return out; }

	/* ---------- numbers in words ---------- */
	function comma(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
	function fmt(n, style, small) {
		if (!(n >= 0)) n = 0; if (n === Infinity) return "∞";
		if (small && n < 100 && n !== Math.floor(n)) return (Math.floor(n * 10 + 1e-9) / 10).toFixed(1);
		if (n < 1e6 && !(style === "short" && n >= 1e5)) return comma(Math.floor(n + 1e-9));
		var k = Math.floor(Math.log(n) / Math.LN10 / 3 + 1e-12); if (n >= Math.pow(1000, k + 1)) k++; if (n < Math.pow(1000, k)) k--;
		if (k >= NAMES.length || style === "sci") return n.toExponential(2).replace("e+", " × 10^");
		var v = n / Math.pow(1000, k), d = v >= 100 ? 1 : v >= 10 ? 2 : 3, p = Math.pow(10, d); v = Math.floor(v * p + 1e-9) / p;
		return v.toFixed(d) + (style === "short" ? " " + SHORT[k] : NAMES[k]);
	}
	function words(n) { return fmt(n).replace(/\.0+(?= )/, ""); }

	/* ---------- the save game: JSON + a checksum, so a half-written or edited-by-accident save is noticed ---------- */
	function sum(t) { var h = 2166136261; for (var i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return (h >>> 0).toString(36); }
	function pack(o) { var t = JSON.stringify(o); return "MESCLICK1." + sum(t) + "." + t; }
	function unpack(t) {
		var m = /^\s*MESCLICK1\.([0-9a-z]+)\.(\{[\s\S]*\})\s*$/.exec(String(t || "")); if (!m || sum(m[2]) !== m[1]) return null;
		try { var o = JSON.parse(m[2]); return o && o.s ? o : null; } catch (e) { return null; }
	}
	function fin(v, d, max) { v = +v; return v >= 0 && v < (max || 1e300) ? v : d; }
	/* any object -> a state that cannot break the game */
	function clean(o, now) {
		var s = fresh(now); if (!o || typeof o !== "object") return s;
		["n", "run", "all", "taps", "hand", "stars", "gold", "spent", "parties", "best", "play", "looks", "rush", "rushes", "rev"].forEach(function (k) { s[k] = fin(o[k], 0); });
		s.t0 = fin(o.t0, s.t0); s.t = fin(o.t, s.t);
		if (Array.isArray(o.own)) s.own = HELPERS.map(function (h, i) { return Math.floor(fin(o.own[i], 0, 1e5)); });
		Object.keys(o.up || {}).forEach(function (k) { if (UPI[k]) s.up[k] = 1; }); Object.keys(o.perks || {}).forEach(function (k) { if (PKI[k]) s.perks[k] = 1; }); Object.keys(o.goals || {}).forEach(function (k) { if (GI[k]) s.goals[k] = 1; });
		Object.keys(o.sounds || {}).slice(0, 60).forEach(function (k) { s.sounds[k] = 1; });
		if (Array.isArray(o.buff)) s.buff = o.buff.filter(function (b) { return b && (b.k === "all" || b.k === "tap") && b.t > 0 && b.t < 200 && b.m > 0 && b.m <= 50; }).slice(0, 4).map(function (b) { return { k: b.k, m: +b.m, t: +b.t, d: fin(b.d, b.t) }; });
		s.all = Math.max(s.all, s.run, s.n); s.run = Math.max(s.run, s.n);
		return s;
	}

	/* ---------- the 60 second Rush (ranked): whole numbers only ---------- */
	/* everything is counted in thousandths of a sprinkle, time in milliseconds. Actions: [ms since the last one, code];
	   code 0 = tap, 1-6 = buy helper, 7 = bigger tap, 8 = catch the star. */
	var R_MS = 60000, R_GAP = 1000, R_MAX = 14;                       // at most 14 taps count in any one second (a very fast hand)
	var RH = [["Helping Hand", 15, 1], ["Puppy Paw", 60, 5], ["Toy Robot", 220, 21], ["Bubble Machine", 700, 80], ["Candy Garden", 2100, 280], ["Snack Van", 6000, 950]];
	function hash(str) { var h = 1779033703 ^ str.length; for (var i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); } h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return (h ^ (h >>> 16)) >>> 0; }
	function rng(seed) { var a = hash(seed) | 0; return function (n) { a = (a + 0x6D2B79F5) | 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) % n; }; }
	function rushNew(seed) {
		var r = rng("rush|" + seed), st = [], t = 6000 + r(4000);
		while (t < R_MS - 6000) { st.push([t, t + 2600, r(1000), r(1000), r(2)]); t += 9000 + r(5000); }      // from, to, place x, place y, kind (0 = triple, 1 = gift)
		return { seed: seed, t: 0, m: 0, total: 0, own: RH.map(function () { return 0; }), tap: 1, taps: 0, win: [], stars: st, got: {}, x3: 0, over: false };
	}
	function rushCost(g, c) {                                        // c = 1-6 helper, 7 = bigger tap
		var p, n, k; if (c === 7) { p = 20; n = g.tap - 1; for (k = 0; k < n; k++) p = Math.floor(p * 8 / 5); return p; }
		p = RH[c - 1][1]; n = g.own[c - 1]; for (k = 0; k < n; k++) p = Math.floor((p * 6 + 4) / 5); return p;
	}
	function rushRate(g) { var a = 0; for (var i = 0; i < RH.length; i++) a += g.own[i] * RH[i][2]; return a; }
	function rushStar(g) { for (var i = 0; i < g.stars.length; i++) if (!g.got[i] && g.t >= g.stars[i][0] && g.t < g.stars[i][1]) return i; return -1; }
	function rushTo(g, t) {
		t = Math.min(t, R_MS); var r = rushRate(g), a, b;
		if (t > g.t) { a = Math.max(0, Math.min(t, g.x3) - g.t); b = t - g.t - a; g.m += r * (3 * a + b); g.total += r * (3 * a + b); g.t = t; }
		if (g.t >= R_MS) g.over = true;
	}
	/* -> false (not possible) or {v} */
	function rushAct(g, dt, c) {
		if (g.over || !(dt >= 0) || dt !== Math.floor(dt)) return false; rushTo(g, g.t + dt); if (g.over) return false;
		if (c === 0) {
			while (g.win.length && g.win[0] <= g.t - R_GAP) g.win.shift(); if (g.win.length >= R_MAX) return false;
			g.win.push(g.t); g.taps++; var v = g.tap * 1000 * (g.t < g.x3 ? 3 : 1); g.m += v; g.total += v; return { v: v / 1000 };
		}
		if (c >= 1 && c <= 7) { var p = rushCost(g, c) * 1000; if (g.m < p) return false; g.m -= p; if (c === 7) g.tap++; else g.own[c - 1]++; return { v: 0 }; }
		if (c === 8) { var i = rushStar(g); if (i < 0) return false; g.got[i] = 1; if (g.stars[i][4] === 0) { g.x3 = g.t + 5000; return { k: 0 }; } var w = Math.max(20000, rushRate(g) * 6000); g.m += w; g.total += w; return { k: 1, v: w / 1000 }; }
		return false;
	}
	function rushScore(g) { return Math.floor(g.total / 1000); }
	var ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
	/* one number per action = dt * 9 + code, in groups of 5 bits (6th bit = more follows) */
	function encode(list) { return list.map(function (a) { var n = a[0] * 9 + a[1], s = ""; do { var d = n % 32; n = (n - d) / 32; s += ABC.charAt(d + (n ? 32 : 0)); } while (n); return s; }).join(""); }
	function decode(t) {
		var out = [], n = 0, k = 1, open = false; if (typeof t !== "string") return null;
		for (var i = 0; i < t.length; i++) { var d = ABC.indexOf(t.charAt(i)); if (d < 0) return null; n += (d & 31) * k; if (d & 32) { k *= 32; open = true; if (k > 1048576) return null; } else { out.push([Math.floor(n / 9), n % 9]); n = 0; k = 1; open = false; } }
		return open ? null : out;
	}
	function utcDate(ms) { return new Date(ms).toISOString().slice(0, 10); }
	function dailySeed(d) { return "daily-" + d; }
	function rushRecord(g, list, date) { var r = { v: 1, md: date ? "d" : "r", s: g.seed, sc: rushScore(g), n: g.taps, a: encode(list) }; if (date) r.d = date; return r; }
	var MAX_A = 6000;
	function no(e) { return { ok: false, err: e }; }
	function verify(r) {
		if (!r || typeof r !== "object" || r.v !== 1 || (r.md !== "r" && r.md !== "d")) return no("Unknown record.");
		if (typeof r.s !== "string" || !/^[a-zA-Z0-9_-]{1,40}$/.test(r.s)) return no("Bad seed.");
		if (r.md === "d" ? !/^\d{4}-\d\d-\d\d$/.test(String(r.d)) || r.s !== dailySeed(r.d) : /^daily-/.test(r.s)) return no("That is not the Rush of that day.");
		if (typeof r.a !== "string" || r.a.length > MAX_A) return no("The game is too long to save.");
		var l = decode(r.a); if (!l || !l.length) return no("Bad list of taps.");
		var g = rushNew(r.s); for (var i = 0; i < l.length; i++) if (!rushAct(g, l[i][0], l[i][1])) return no("Action " + (i + 1) + " is not possible.");
		rushTo(g, R_MS); if (rushScore(g) !== r.sc || g.taps !== r.n) return no("The replay gives another score.");
		return { ok: true, board: r.md === "d" ? "d:" + r.d : "r", sc: r.sc, n: r.n, key: r.s + "|" + r.a };
	}
	function boardOk(k) { return /^(r|d:\d{4}-\d\d-\d\d)$/.test(k); }
	function parseHistory(rows, acct) {
		var out = [];
		(rows || []).forEach(function (row) {
			var o = row && row[1], op = o && o.op; if (!op || op[0] !== "custom_json" || op[1].id !== ID || (op[1].required_posting_auths || []).indexOf(acct) < 0) return;
			try { out.push({ trx: o.trx_id, ts: Date.parse(o.timestamp + "Z"), rec: JSON.parse(op[1].json) }); } catch (e) { /* not ours */ }
		});
		return out;
	}

	var X = { ID: ID, LOW: 0, HELPERS: HELPERS, TIERS: TIERS, UP: UP, PERKS: PERKS, GOALS: GOALS, fresh: fresh, count: count, goalsDone: goalsDone, cost: cost, canBuy: canBuy, each: each, mult: mult, base: base, rate: rate, comboX: comboX, comboMax: comboMax, tapValue: tapValue, tap: tap, tick: tick, buy: buy, ups: ups, upOpen: upOpen, buyUp: buyUp, starWait: starWait, starStay: starStay, star: star, offline: offline,
		partyGain: partyGain, nextGold: nextGold, party: party, buyPerk: buyPerk, checkGoals: checkGoals, fmt: fmt, comma: comma, pack: pack, unpack: unpack, clean: clean,
		RH: RH, R_MS: R_MS, rushNew: rushNew, rushCost: rushCost, rushRate: rushRate, rushStar: rushStar, rushTo: rushTo, rushAct: rushAct, rushScore: rushScore, rushRecord: rushRecord, encode: encode, decode: decode, utcDate: utcDate, dailySeed: dailySeed, verify: verify, boardOk: boardOk, parseHistory: parseHistory };
	if (typeof module !== "undefined" && module.exports) module.exports = X; else window.MESClick = X;
})();

/* MES Clicker artwork (window.MESClickArt): everything is drawn by code, so every colour can be chosen.
   Units: the thing you tap sits in a square from -120 to 120 (sheets are 280 wide, for the shadow). make(look, px) paints it once onto its own sheets (base = the part that
   stays, cap = the part that moves when pressed); faces are drawn live on top (they blink and look around). */
(function () {
	"use strict";
	var TAU = Math.PI * 2;
	function rgb(h) { h = String(h || "#888888").replace("#", ""); if (h.length === 3) h = h.replace(/(.)/g, "$1$1"); var n = parseInt(h, 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
	function hex(a) { return "#" + a.map(function (v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? "0" : "") + v.toString(16); }).join(""); }
	function mix(a, b, t) { a = rgb(a); b = rgb(b); return hex(a.map(function (v, i) { return v + (b[i] - v) * t; })); }
	function lt(c, t) { return mix(c, "#ffffff", t); }
	/* darker but still colourful: towards a deep version of itself, not towards grey */
	function dk(c, t) { var a = rgb(c), m = (a[0] + a[1] + a[2]) / 3; return hex(a.map(function (v) { return (v + (v - m) * t * 0.7) * (1 - t); })); }
	function al(c, t) { var a = rgb(c); return "rgba(" + a[0] + "," + a[1] + "," + a[2] + "," + t + ")"; }
	function lum(c) { var a = rgb(c); return (a[0] * 0.3 + a[1] * 0.59 + a[2] * 0.11) / 255; }
	function rand(s) { var a = s | 0; return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

	/* ---------- outlines ---------- */
	function P(fn) { var p = new Path2D(); fn(p); return p; }
	function smooth(p, pts) {                                       // closed soft curve through points
		var n = pts.length; for (var i = 0; i < n; i++) { var a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n], d = pts[(i + 2) % n]; if (!i) p.moveTo(b[0], b[1]); p.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]); } p.closePath();
	}
	function ring(n, f, x, y) { var o = []; for (var i = 0; i < n; i++) { var a = i / n * TAU - Math.PI / 2, r = f(a, i); o.push([(x || 0) + Math.cos(a) * r, (y || 0) + Math.sin(a) * r]); } return o; }
	function circle(x, y, r, ry) { return P(function (p) { p.ellipse(x, y, r, ry || r, 0, 0, TAU); }); }
	function rrect(x, y, w, h, r) { return P(function (p) { p.roundRect(x, y, w, h, r); }); }
	function heart(x, y, s) { return P(function (p) { p.moveTo(x, y + s * 0.92); p.bezierCurveTo(x - s * 0.35, y + s * 0.62, x - s * 1.12, y + s * 0.2, x - s * 1.05, y - s * 0.34); p.bezierCurveTo(x - s * 0.98, y - s * 0.88, x - s * 0.3, y - s * 1.02, x, y - s * 0.46); p.bezierCurveTo(x + s * 0.3, y - s * 1.02, x + s * 0.98, y - s * 0.88, x + s * 1.05, y - s * 0.34); p.bezierCurveTo(x + s * 1.12, y + s * 0.2, x + s * 0.35, y + s * 0.62, x, y + s * 0.92); p.closePath(); }); }
	function star(x, y, r, k, n) { n = n || 5; return P(function (p) { var o = []; for (var i = 0; i < n * 2; i++) { var a = i / n * Math.PI - Math.PI / 2, q = i % 2 ? r * (k || 0.55) : r; o.push([x + Math.cos(a) * q, y + Math.sin(a) * q]); } round(p, o, r * 0.2); }); }
	function round(p, o, r) { var n = o.length; for (var i = 0; i < n; i++) { var a = o[(i + n - 1) % n], b = o[i], c = o[(i + 1) % n]; if (!i) p.moveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); p.arcTo(b[0], b[1], c[0], c[1], r); } p.closePath(); }
	function tri(x, y, r) { return P(function (p) { round(p, [[x, y - r], [x + r * 0.95, y + r * 0.75], [x - r * 0.95, y + r * 0.75]], r * 0.25); }); }
	function join() { var a = arguments; return P(function (p) { for (var i = 0; i < a.length; i++) p.addPath(a[i]); }); }
	function shift(q, x, y) { return P(function (p) { p.addPath(q, new DOMMatrix([1, 0, 0, 1, x, y])); }); }

	/* ---------- one solid thing: side wall, face, soft light from the upper left, dark lower edge, finish ---------- */
	var K = 1;                                                       // pixels a unit, for the shadows (they ignore the transform)
	var FI = { soft: [0.2, 0.32, 0.12], gloss: [0.32, 0.34, 0.75], jelly: [0.42, 0.2, 0.85], metal: [0.6, 0.55, 0.6], sugar: [0.3, 0.26, 0.15], matte: [0.08, 0.2, 0] };
	function inner(c, path, col, ox, oy, blur, rule) {
		c.save(); c.clip(path, rule || "nonzero"); c.shadowColor = col; c.shadowBlur = blur * K; c.shadowOffsetX = ox * K; c.shadowOffsetY = oy * K; c.fillStyle = "#000";
		var inv = P(function (p) { p.rect(-400, -400, 800, 800); p.addPath(path); }); c.fill(inv, "evenodd"); c.restore();
	}
	function solid(c, path, col, o) {
		o = o || {}; var f = FI[o.fi || "soft"] || FI.soft, d = o.d == null ? 12 : o.d, i, g, rule = o.rule || "nonzero", b = o.b || [-100, -100, 100, 100], jelly = o.fi === "jelly";
		if (o.sh !== 0) { c.save(); c.shadowColor = "rgba(30,10,40,.28)"; c.shadowBlur = 14 * K; c.shadowOffsetY = (d + 7) * K; c.fillStyle = dk(col, 0.4); c.fill(path, rule); c.restore(); }
		for (i = d; i > 0; i -= 1) { c.save(); c.translate(0, i); c.fillStyle = mix(dk(col, 0.42), dk(col, 0.24), 1 - i / d); c.fill(path, rule); c.restore(); }
		var x0 = b[0] + (b[2] - b[0]) * 0.32, y0 = b[1] + (b[3] - b[1]) * 0.24, R = Math.max(b[2] - b[0], b[3] - b[1]) * 0.86;
		if (o.fi === "metal") { g = c.createLinearGradient(b[0], b[1], b[2], b[3]); g.addColorStop(0, lt(col, 0.75)); g.addColorStop(0.22, lt(col, 0.15)); g.addColorStop(0.4, dk(col, 0.22)); g.addColorStop(0.52, lt(col, 0.55)); g.addColorStop(0.7, col); g.addColorStop(1, dk(col, 0.4)); }
		else { g = c.createRadialGradient(x0, y0, 0, x0, y0, R); g.addColorStop(0, lt(col, f[0])); g.addColorStop(0.5, col); g.addColorStop(1, dk(col, f[1])); }
		c.fillStyle = g; if (jelly) c.globalAlpha = 0.93; c.fill(path, rule); c.globalAlpha = 1;
		inner(c, path, al(dk(col, 0.6), jelly ? 0.5 : 0.55), -5, -7, 13, rule); inner(c, path, "rgba(255,255,255," + (0.28 + f[2] * 0.5) + ")", 3.5, 5, 6, rule);
		if (jelly) { c.save(); c.clip(path, rule); g = c.createRadialGradient(b[0] * 0.2 + b[2] * 0.8, b[3], 0, b[0] * 0.2 + b[2] * 0.8, b[3], R * 0.7); g.addColorStop(0, al(lt(col, 0.75), 0.75)); g.addColorStop(1, al(lt(col, 0.7), 0)); c.fillStyle = g; c.fillRect(-130, -130, 260, 260); c.restore(); }
		if (o.fi === "sugar") { c.save(); c.clip(path, rule); var r = rand(77); for (i = 0; i < 520; i++) { c.fillStyle = r() < 0.6 ? "rgba(255,255,255," + (0.35 + r() * 0.6) + ")" : al(dk(col, 0.45), 0.35); c.beginPath(); c.arc(b[0] + r() * (b[2] - b[0]), b[1] + r() * (b[3] - b[1]), 0.5 + r() * 1.1, 0, TAU); c.fill(); } c.restore(); }
	}
	/* the shiny spots of glossy things */
	function shine(c, x, y, w, h, rot, a) { c.save(); c.translate(x, y); c.rotate(rot || 0); var g = c.createLinearGradient(0, -h, 0, h); g.addColorStop(0, "rgba(255,255,255," + a + ")"); g.addColorStop(1, "rgba(255,255,255," + a * 0.12 + ")"); c.fillStyle = g; c.beginPath(); c.ellipse(0, 0, w, h, 0, 0, TAU); c.fill(); c.restore(); }
	function gloss(L) { return (FI[L.fi] || FI.soft)[2]; }

	/* ---------- toppings, scattered evenly inside a region ---------- */
	var T0 = null;
	function spots(region, n, gap, seed, rule) {
		if (!T0) { T0 = document.createElement("canvas").getContext("2d"); }
		var r = rand(seed), out = [], k = 0; while (out.length < n && k++ < 2600) { var x = -110 + r() * 220, y = -110 + r() * 220, ok = T0.isPointInPath(region, x, y, rule || "nonzero"); for (var i = 0; ok && i < out.length; i++) { var a = x - out[i][0], b = y - out[i][1]; if (a * a + b * b < gap * gap) ok = false; } if (ok) out.push([x, y, r(), r()]); } return out;
	}
	var RAIN = ["#ff5d8f", "#ffd23f", "#3bceac", "#4d9de0", "#a06cd5", "#ff8c42"];
	function bit(c, path, col, d) { c.fillStyle = "rgba(40,15,10,.28)"; c.save(); c.translate(1.2, (d || 2) + 1.6); c.fill(path); c.restore(); c.fillStyle = dk(col, 0.3); c.save(); c.translate(0, d || 2); c.fill(path); c.restore(); c.fillStyle = col; c.fill(path); }
	function pick(L, r) { return L.c3 === "rain" ? RAIN[Math.floor(r * 6) % 6] : r < 0.7 ? L.c3 : r < 0.85 ? lt(L.c3, 0.45) : dk(L.c3, 0.18); }
	function toppings(c, L, region, o) {
		o = o || {}; var t = L.top, rule = o.rule; if (!t || t === "none") return; c.save(); c.clip(region, rule || "nonzero");
		if (t === "chips") spots(region, o.chips || 13, 27, 5, rule).forEach(function (s) { c.save(); c.translate(s[0], s[1]); c.rotate(s[2] * 6); var k = 7.5 + s[3] * 4.5, q = P(function (p) { smooth(p, ring(7, function (a, i) { return k * (0.86 + ((i * 37 + s[2] * 90) % 10) / 34); })); }), col = pick(L, s[3] * 0.69); bit(c, q, col, 2.4); c.fillStyle = al(lt(col, 0.7), 0.55); c.beginPath(); c.ellipse(-k * 0.28, -k * 0.36, k * 0.34, k * 0.18, -0.5, 0, TAU); c.fill(); c.restore(); });
		else if (t === "sprinkles") spots(region, o.n || 46, 13, 9, rule).forEach(function (s) { c.save(); c.translate(s[0], s[1]); c.rotate(s[2] * Math.PI); var col = pick(L, s[3]); bit(c, rrect(-6.6, -2.3, 13.2, 4.6, 2.3), col, 1.4); c.fillStyle = "rgba(255,255,255,.55)"; c.fillRect(-4.4, -1.5, 7, 1); c.restore(); });
		else if (t === "dots") spots(region, 26, 19, 3, rule).forEach(function (s) { var k = 4 + s[2] * 2.5, col = pick(L, s[3]); c.save(); c.translate(s[0], s[1]); bit(c, circle(0, 0, k), col, 1.8); c.fillStyle = "rgba(255,255,255,.7)"; c.beginPath(); c.arc(-k * 0.32, -k * 0.35, k * 0.24, 0, TAU); c.fill(); c.restore(); });
		else if (t === "stars" || t === "hearts") spots(region, 17, 25, 4, rule).forEach(function (s) { c.save(); c.translate(s[0], s[1]); c.rotate((s[2] - 0.5) * 1.1); bit(c, t === "stars" ? star(0, 0, 9.5, 0.52) : heart(0, 0, 7), pick(L, s[3]), 1.8); c.restore(); });
		else if (t === "stripes") { c.globalAlpha = 0.88; c.rotate(0.5); for (var i = -8; i < 9; i++) { c.fillStyle = L.c3 === "rain" ? RAIN[(i + 12) % 6] : L.c3; c.fillRect(i * 24 - 5.5, -170, 11, 340); } }
		else if (t === "drizzle") { c.lineCap = "round"; c.lineJoin = "round"; [[dk(L.c3 === "rain" ? "#ff5d8f" : L.c3, 0.3), 2.4], [L.c3 === "rain" ? "#ff5d8f" : L.c3, 0], [al("#ffffff", 0.4), -1.6]].forEach(function (q, k) { c.strokeStyle = q[0]; c.lineWidth = k === 2 ? 1.6 : 6.5; c.beginPath(); for (var x = -120; x <= 120; x += 4) { var y = Math.sin((x + 120) / 240 * Math.PI * 9) * 96 * (1 - 0.0 * x) + q[1] + x * 0.12; if (x === -120) c.moveTo(x, y); else c.lineTo(x, y); } c.stroke(); }); }
		else if (t === "glitter") { var r = rand(12); for (i = 0; i < 240; i++) { c.fillStyle = al(lt(pick(L, r()), r() * 0.8), 0.5 + r() * 0.5); var k = 0.8 + r() * 1.9; c.save(); c.translate(-110 + r() * 220, -110 + r() * 220); c.rotate(r() * 3); c.fillRect(-k, -k, k * 2, k * 2); c.restore(); } }
		else if (t === "swirl") { c.lineCap = "round"; c.strokeStyle = L.c3 === "rain" ? "#ff5d8f" : L.c3; c.lineWidth = 9; c.beginPath(); for (var a = 0; a < TAU * 4; a += 0.1) { var q = 4 + a * 4.4; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.stroke(); }
		c.restore();
	}
	function speck(c, region, col, n, seed) { c.save(); c.clip(region); var r = rand(seed); for (var i = 0; i < n; i++) { c.fillStyle = r() < 0.5 ? al(dk(col, 0.35), 0.35) : al(lt(col, 0.4), 0.4); c.beginPath(); c.ellipse(-100 + r() * 200, -100 + r() * 200, 1 + r() * 2.4, 0.8 + r() * 1.4, r() * 3, 0, TAU); c.fill(); } c.restore(); }

	/* ---------- the things ---------- */
	/* each: name, group, c = standard colours, top, draw(ctx, look) -> paints; f = [x, y, size] of the face; key: 1 = has a base that stays */
	var S = {};
	function def(id, name, grp, c, top, f, draw, base) { S[id] = { id: id, name: name, grp: grp, c: c, top: top, f: f, draw: draw, base: base || null }; }
	var B0 = [-95, -95, 95, 95];
	var cookieP = P2(function (p) { smooth(p, ring(39, function (a, i) { return 92 + [0.5, -0.3, 0.6, 0, -0.5, 0.4, 0.1, -0.4, 0.5, -0.2, 0.3, -0.5, 0.2][i % 13]; })); });
	function P2(fn) { var q = null; return function () { return q || (q = P(fn)); }; }
	def("cookie", "Cookie", "treat", ["#d99a55", "#e9b877", "#5a3018"], "chips", [0, 6, 1], function (c, L) {
		var p = cookieP(); solid(c, p, L.c1, { fi: L.fi, d: 13, b: B0 });
		c.save(); c.clip(p); var g = c.createRadialGradient(-6, -8, 30, 0, 0, 96); g.addColorStop(0, al(L.c2, 0.75)); g.addColorStop(0.62, al(L.c2, 0.25)); g.addColorStop(0.85, al(L.c2, 0)); g.addColorStop(1, al(dk(L.c1, 0.4), 0.45)); c.fillStyle = g; c.fillRect(-120, -120, 240, 240); c.restore();
		speck(c, p, L.c1, 150, 4); c.save(); c.strokeStyle = al(dk(L.c1, 0.45), 0.28); c.lineWidth = 1.6; c.lineCap = "round"; [[-58, -30, -40, -44, -26, -40], [34, 52, 48, 42, 60, 44], [-20, 66, -6, 58, 8, 64], [46, -46, 58, -34, 56, -20]].forEach(function (q) { c.beginPath(); c.moveTo(q[0], q[1]); c.quadraticCurveTo(q[2], q[3], q[4], q[5]); c.stroke(); }); c.restore();
		toppings(c, L, circle(0, 0, 80)); if (gloss(L) > 0.5) shine(c, -34, -58, 34, 13, -0.5, 0.5);
	});
	var ringP = P2(function (p) { p.addPath(P(function (q) { smooth(q, ring(20, function (a, i) { return 92 + (i % 3 - 1); })); })); p.addPath(circle(0, 2, 27, 24)); });
	var iceP = P2(function (p) { smooth(p, ring(22, function (a, i) { return 78 + [4, -3, 5, 0, -5, 4, 1, -4, 6, -2, 3, -4, 2, 5, -4, 0, 4, -2, 3, -5, 2, 0][i]; }, 0, -3)); p.addPath(circle(0, 1, 35, 31)); });
	def("donut", "Donut", "treat", ["#e0a35e", "#ff8fb8", "rain"], "sprinkles", [0, 50, 0.6], function (c, L) {
		solid(c, ringP(), L.c1, { d: 15, b: B0, rule: "evenodd", fi: "soft" }); solid(c, iceP(), L.c2, { d: 5, b: B0, rule: "evenodd", fi: L.fi === "soft" ? "gloss" : L.fi, sh: 0 });
		toppings(c, L, P(function (p) { p.addPath(circle(0, -3, 70)); p.addPath(circle(0, 1, 42, 38)); }), { rule: "evenodd", chips: 11, n: 40 });
		shine(c, -46, -50, 24, 8, -0.75, 0.6); shine(c, 30, -66, 10, 4, 0.4, 0.45);
	});
	def("cupcake", "Cupcake", "treat", ["#7ad3e0", "#ffc1dc", "rain"], "sprinkles", [0, 58, 0.55], function (c, L) {
		var w = P(function (p) { round(p, [[-66, 18], [66, 18], [50, 92], [-50, 92]], 9); }); solid(c, w, L.c1, { d: 7, b: [-66, 18, 66, 92], fi: "soft" });
		c.save(); c.clip(w); for (var i = -6; i < 7; i++) { c.fillStyle = i % 2 ? al(lt(L.c1, 0.6), 0.5) : al(dk(L.c1, 0.4), 0.22); c.beginPath(); c.moveTo(i * 11 - 5, 14); c.lineTo(i * 11 + 5, 14); c.lineTo(i * 8.4 + 4, 100); c.lineTo(i * 8.4 - 4, 100); c.fill(); } c.restore();
		[[0, 10, 82, 26], [0, -20, 66, 24], [0, -48, 47, 21], [2, -72, 27, 17]].forEach(function (q, k) { var b = P(function (p) { smooth(p, ring(16, function (a, i) { return 1; }).map(function (v, i) { return [q[0] + v[0] * q[2] * (1 + (i % 2 ? 0.035 : -0.02)), q[1] + v[1] * q[3] * (1 + (i % 2 ? 0.05 : -0.03))]; })); }); solid(c, b, k % 2 ? lt(L.c2, 0.1) : L.c2, { d: 5, b: [q[0] - q[2], q[1] - q[3], q[0] + q[2], q[1] + q[3]], fi: L.fi, sh: k ? 0 : 1 }); });
		toppings(c, L, P(function (p) { round(p, [[0, -84], [84, 22], [-84, 22]], 20); }), { chips: 9, n: 30 });
		solid(c, circle(4, -93, 13), L.c3 === "rain" ? "#e5383b" : L.c3, { d: 3, b: [-9, -106, 17, -80], fi: "gloss", sh: 0 }); shine(c, 0, -98, 4, 2.4, -0.5, 0.9); shine(c, -36, -54, 14, 5, -0.6, 0.5);
	});
	def("macaron", "Macaron", "treat", ["#c5a3ff", "#fff3c4", "#8f6be0"], "none", [0, -34, 0.8], function (c, L) {
		var top = P(function (p) { p.moveTo(-92, -8); p.bezierCurveTo(-96, -66, -52, -84, 0, -84); p.bezierCurveTo(52, -84, 96, -66, 92, -8); p.quadraticCurveTo(0, 12, -92, -8); }), bot = P(function (p) { p.moveTo(-92, 34); p.quadraticCurveTo(0, 50, 92, 34); p.bezierCurveTo(94, 72, 54, 84, 0, 84); p.bezierCurveTo(-54, 84, -94, 72, -92, 34); });
		function feet(y, s) { return P(function (p) { var o = [], i; for (i = 0; i <= 24; i++) { var x = -93 + i * 7.75; o.push([x, y + (1 - x * x / 8700) * 12 - 8 + (i % 2) * 4 * s]); } for (i = 24; i >= 0; i--) { x = -90 + i * 7.5; o.push([x, y + (1 - x * x / 8700) * 12 + 5 + (i % 3) * 1.6]); } smooth(p, o); }); }
		solid(c, bot, L.c1, { d: 8, b: [-92, 30, 92, 84], fi: L.fi }); solid(c, feet(32, 1), lt(L.c1, 0.14), { d: 2, b: B0, sh: 0 });
		solid(c, P(function (p) { round(p, [[-84, 8], [84, 8], [86, 38], [-86, 38]], 13); }), L.c2, { d: 2, b: [-84, 6, 84, 38], fi: "soft", sh: 0 }); solid(c, feet(1, 1), lt(L.c1, 0.14), { d: 2, b: B0, sh: 0 });
		solid(c, top, L.c1, { d: 0, b: [-92, -84, 92, 4], fi: L.fi, sh: 0 }); toppings(c, L, P(function (p) { p.ellipse(0, -40, 76, 36, 0, 0, TAU); }), { chips: 8, n: 26 }); shine(c, -40, -62, 26, 9, -0.42, 0.35 + gloss(L) * 0.4);
	});
	def("icecream", "Ice cream", "treat", ["#e8b36a", "#9be8c8", "#5a3018"], "chips", [0, -26, 0.85], function (c, L) {
		var cone = P(function (p) { round(p, [[-52, 14], [52, 14], [0, 112]], 7); }); solid(c, cone, L.c1, { d: 4, b: [-52, 14, 52, 112] });
		c.save(); c.clip(cone); c.strokeStyle = al(dk(L.c1, 0.4), 0.5); c.lineWidth = 3; for (var i = -8; i < 12; i++) { c.beginPath(); c.moveTo(i * 17 - 60, 0); c.lineTo(i * 17 + 20, 120); c.moveTo(i * 17 + 20, 0); c.lineTo(i * 17 - 60, 120); c.stroke(); } c.restore();
		var s = P(function (p) { smooth(p, [[-70, -30], [-52, -76], [0, -98], [52, -76], [70, -30], [74, 2], [60, 22], [44, 14], [32, 34], [16, 16], [0, 24], [-16, 14], [-30, 28], [-46, 14], [-62, 24], [-74, 2]]); }); solid(c, s, L.c2, { d: 5, b: [-72, -98, 72, 30], fi: L.fi });
		toppings(c, L, P(function (p) { p.ellipse(0, -36, 60, 52, 0, 0, TAU); }), { chips: 9, n: 32 }); shine(c, -30, -70, 22, 9, -0.6, 0.35 + gloss(L) * 0.4);
	});
	def("lolly", "Lollipop", "treat", ["#ff5d8f", "#ffffff", "#ffd23f"], "none", [0, -20, 0.95], function (c, L) {
		solid(c, rrect(-6, 40, 12, 78, 6), "#f6f1ea", { d: 2, b: [-6, 40, 6, 118] }); var p = circle(0, -20, 84); solid(c, p, L.c1, { d: 9, b: [-84, -104, 84, 64], fi: L.fi === "soft" ? "gloss" : L.fi });
		c.save(); c.clip(p); c.translate(0, -20); for (var k = 0; k < 6; k++) { c.fillStyle = k % 2 ? al(L.c2, 0.92) : al(L.c3 === "rain" ? RAIN[k] : mix(L.c1, L.c3, 0.5), 0.55); c.beginPath(); for (var r = 0; r <= 90; r += 3) { var a = k / 6 * TAU + r * 0.032; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } for (r = 90; r >= 0; r -= 3) { a = (k + 0.55) / 6 * TAU + r * 0.032; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.fill(); } c.restore();
		inner(c, p, "rgba(60,0,40,.4)", -5, -8, 14); inner(c, p, "rgba(255,255,255,.7)", 3, 5, 5); toppings(c, L, circle(0, -20, 72), { chips: 9, n: 30 }); shine(c, -34, -66, 28, 12, -0.6, 0.75);
	});
	def("heart", "Candy heart", "treat", ["#ff6b9d", "#ffd1e3", "#ffffff"], "none", [0, -8, 1], function (c, L) { var p = heart(0, 4, 88); solid(c, p, L.c1, { d: 14, b: B0, fi: L.fi === "soft" ? "gloss" : L.fi }); c.save(); c.strokeStyle = al(L.c2, 0.75); c.lineWidth = 4; c.stroke(heart(0, 3, 74)); c.restore(); toppings(c, L, heart(0, 2, 68), { chips: 10, n: 36 }); shine(c, -46, -44, 24, 12, -0.7, 0.75); shine(c, -66, -14, 5, 9, 0.2, 0.5); });
	def("gummy", "Gummy bear", "treat", ["#39d98a", "#b8ffd9", "#ffffff"], "none", [0, -48, 0.72], function (c, L) {
		var fi = L.fi === "soft" ? "jelly" : L.fi, o = { d: 5, fi: fi }; function q(p, b, s) { o.b = b; o.sh = s ? 1 : 0; solid(c, p, L.c1, o); }
		q(circle(-40, -88, 17), [-57, -105, -23, -71]); q(circle(40, -88, 17), [23, -105, 57, -71]); q(circle(-40, 80, 27, 23), [-67, 57, -13, 103], 1); q(circle(40, 80, 27, 23), [13, 57, 67, 103], 1);
		q(circle(0, 34, 56, 60), [-56, -26, 56, 94], 1); q(circle(-52, 20, 21, 27), [-73, -7, -31, 47]); q(circle(52, 20, 21, 27), [31, -7, 73, 47]); q(circle(0, -50, 53, 46), [-53, -96, 53, -4]);
		c.fillStyle = al(L.c2, 0.35); c.beginPath(); c.ellipse(0, 44, 32, 34, 0, 0, TAU); c.fill(); toppings(c, L, circle(0, 40, 40), { chips: 5, n: 18 }); shine(c, -24, -76, 16, 7, -0.5, 0.85); shine(c, -26, 8, 9, 16, 0.3, 0.55);
	});
	def("star", "Star biscuit", "treat", ["#f0b860", "#fff1b8", "#ff8c42"], "dots", [0, 6, 0.85], function (c, L) { var p = star(0, 6, 104, 0.58); solid(c, p, L.c1, { d: 13, b: B0, fi: "soft" }); speck(c, p, L.c1, 90, 2); var q = star(0, 5, 84, 0.58); solid(c, q, L.c2, { d: 4, b: B0, fi: L.fi, sh: 0 }); toppings(c, L, star(0, 5, 74, 0.6), { chips: 9, n: 30 }); shine(c, -20, -44, 14, 6, -0.9, 0.35 + gloss(L) * 0.4); });
	def("pancake", "Pancakes", "treat", ["#e2a04e", "#a8501a", "#ffe28a"], "none", [0, -26, 0.8], function (c, L) {
		c.save(); [[0, 66, 96], [3, 40, 92], [-2, 14, 94], [0, -14, 90]].forEach(function (q, k) { var p = P(function (r) { r.roundRect(q[0] - q[2], q[1] - 14, q[2] * 2, 32, 16); }); solid(c, p, mix(L.c1, k % 2 ? "#fff0d0" : L.c1, 0.16), { d: 4, b: [-96, q[1] - 14, 96, q[1] + 18], sh: k ? 0 : 1 }); }); c.restore();
		solid(c, circle(0, -34, 88, 42), L.c1, { d: 0, b: [-88, -76, 88, 8], sh: 0 }); var s = P(function (p) { smooth(p, [[-66, -40], [-40, -64], [0, -68], [44, -62], [68, -38], [72, -8], [66, 28], [56, 30], [52, 2], [36, -4], [26, 14], [18, 52], [8, 50], [6, 6], [-14, 0], [-28, 12], [-34, 34], [-44, 32], [-46, -4], [-64, -16]]); });
		solid(c, s, L.c2, { d: 3, b: [-72, -68, 72, 52], fi: "gloss", sh: 0 }); solid(c, P(function (p) { round(p, [[-22, -74], [12, -80], [26, -66], [-8, -58]], 4); }), L.c3 === "rain" ? "#ffe28a" : L.c3, { d: 9, b: [-22, -80, 26, -58], sh: 0 }); toppings(c, L, P(function (p) { p.ellipse(0, -36, 70, 28, 0, 0, TAU); }), { chips: 7, n: 24 }); shine(c, -38, -50, 16, 5, -0.4, 0.7);
	});
	def("duck", "Rubber duck", "treat", ["#ffd52e", "#ff8a1f", "#ffffff"], "none", [6, -50, 0.62], function (c, L) {
		var fi = L.fi === "soft" ? "gloss" : L.fi; solid(c, P(function (p) { smooth(p, [[-104, 0], [-84, 14], [-52, 4], [-10, -2], [40, 2], [84, 18], [94, 50], [66, 84], [0, 94], [-62, 84], [-94, 46]]); }), L.c1, { d: 7, b: [-104, -4, 94, 94], fi: fi }); solid(c, circle(6, -48, 54, 51), L.c1, { d: 0, b: [-48, -99, 60, 3], fi: fi, sh: 0 });
		solid(c, P(function (p) { smooth(p, [[-62, 34], [-20, 26], [18, 38], [8, 64], [-28, 72], [-58, 58]]); }), lt(L.c1, 0.1), { d: 3, b: [-62, 26, 18, 72], fi: fi, sh: 0 }); solid(c, P(function (p) { smooth(p, [[-16, -36], [6, -42], [28, -36], [36, -28], [26, -17], [6, -13], [-14, -17], [-24, -28]]); }), L.c2, { d: 3, b: [-24, -42, 36, -13], fi: "gloss", sh: 0 });
		toppings(c, L, P(function (p) { p.ellipse(30, 44, 42, 32, 0, 0, TAU); }), { chips: 5, n: 16 }); shine(c, -12, -82, 18, 7, -0.4, 0.75);
	});
	def("kitty", "Kitty bun", "treat", ["#ffe3c2", "#ff9fb5", "#ffb85c"], "none", [0, 12, 1.05], function (c, L) {
		var p = P(function (q) { smooth(q, [[-84, -84], [-62, -84], [-34, -62], [0, -66], [34, -62], [62, -84], [84, -84], [86, -40], [94, 14], [70, 66], [0, 86], [-70, 66], [-94, 14], [-86, -40]]); }); solid(c, p, L.c1, { d: 12, b: B0, fi: L.fi });
		c.fillStyle = al(L.c2, 0.85); c.fill(P(function (q) { round(q, [[-76, -72], [-48, -56], [-72, -36]], 6); round(q, [[76, -72], [48, -56], [72, -36]], 6); })); c.save(); c.clip(p); c.fillStyle = al(L.c3 === "rain" ? "#ffb85c" : L.c3, 0.75);[[-14, -70, 8, 24], [0, -72, 8, 30], [14, -70, 8, 24], [-94, 6, 22, 6], [-94, 22, 20, 6], [94, 6, 22, 6], [94, 22, 20, 6]].forEach(function (q) { c.beginPath(); c.ellipse(q[0], q[1], q[2] * (q[2] < 10 ? 0.55 : 1), q[3], 0, 0, TAU); c.fill(); }); c.restore();
		toppings(c, L, P(function (q) { q.ellipse(0, 14, 74, 50, 0, 0, TAU); }), { chips: 9, n: 30 }); shine(c, -46, -46, 22, 8, -0.5, 0.3 + gloss(L) * 0.4);
	});
	/* ---- clickers: a base that stays and a cap that goes down ---- */
	function capText(c, L, y, s) { if (!L.tx) return; c.save(); c.fillStyle = L.c3 === "rain" ? "#ffffff" : L.c3; c.textAlign = "center"; c.textBaseline = "middle"; var n = Array.from(L.tx).length; c.font = "800 " + (n > 2 ? s * 0.55 : n > 1 ? s * 0.78 : s) + "px system-ui, -apple-system, 'Segoe UI', sans-serif"; c.fillText(L.tx, 0, y); c.restore(); }
	function keyBase(c, L, path) { solid(c, path, L.c2, { d: 16, b: [-104, -90, 104, 104], fi: "gloss" }); }
	function well(c, path, L) { c.fillStyle = dk(L.c2, 0.62); c.fill(path); inner(c, path, "rgba(0,0,0,.6)", 0, 9, 10); }
	def("key", "Key cap", "clicker", ["#ffffff", "#8f7bff", "#6a4dff"], "none", [0, -18, 0.95], function (c, L) {
		var skirt = P(function (p) { round(p, [[-66, -72], [66, -72], [84, 58], [-84, 58]], 20); }); solid(c, skirt, dk(L.c1, 0.1), { d: 9, b: [-84, -72, 84, 58], fi: L.fi === "jelly" ? "jelly" : "soft" }); var t = rrect(-60, -76, 120, 108, 24); solid(c, t, lt(L.c1, 0.05), { d: 0, b: [-60, -76, 60, 32], fi: L.fi, sh: 0 }); inner(c, t, al(dk(L.c1, 0.5), 0.35), 0, 7, 12); toppings(c, L, rrect(-52, -68, 104, 92, 18), { chips: 7, n: 26 }); capText(c, L, -20, 62);
	}, function (c, L) { keyBase(c, L, rrect(-104, -86, 208, 184, 38)); well(c, rrect(-90, -72, 180, 154, 28), L); });
	def("kheart", "Heart clicker", "clicker", ["#ff7eb6", "#fff0f6", "#ffffff"], "none", [0, -22, 0.9], function (c, L) { var p = heart(0, -10, 66); solid(c, p, L.c1, { d: 18, b: [-70, -78, 70, 52], fi: L.fi === "soft" ? "gloss" : L.fi }); toppings(c, L, heart(0, -12, 54), { chips: 7, n: 24 }); capText(c, L, -18, 48); shine(c, -34, -48, 17, 8, -0.7, 0.7); }, function (c, L) { keyBase(c, L, heart(0, 4, 100)); well(c, heart(0, 3, 82), L); });
	def("kpaw", "Paw clicker", "clicker", ["#fff3e6", "#c78f5e", "#ff9fb5"], "none", [0, 14, 0.7], function (c, L) {
		var p = P(function (q) { smooth(q, ring(20, function (a) { return 74 + 1.2 * Math.sin(a * 5); }, 0, -12)); }); solid(c, p, L.c1, { d: 18, b: [-76, -88, 76, 64], fi: L.fi }); var t = L.c3 === "rain" ? "#ff9fb5" : L.c3; [[-40, -34, 13, 17, -0.5], [-14, -56, 13, 18, -0.12], [14, -56, 13, 18, 0.12], [40, -34, 13, 17, 0.5]].forEach(function (q) { c.save(); c.translate(q[0], q[1]); c.rotate(q[4]); solid(c, circle(0, 0, q[2], q[3]), t, { d: 1, b: [-13, -18, 13, 18], fi: "gloss", sh: 0 }); c.restore(); });
		solid(c, P(function (q) { smooth(q, [[0, -22], [24, -8], [38, 14], [26, 34], [0, 28], [-26, 34], [-38, 14], [-24, -8]]); }), t, { d: 1, b: [-38, -22, 38, 34], fi: "gloss", sh: 0 }); toppings(c, L, circle(0, -12, 62), { chips: 7, n: 22 });
	}, function (c, L) { keyBase(c, L, circle(0, 2, 101)); well(c, circle(0, 0, 86), L); });
	def("arcade", "Arcade button", "clicker", ["#ff3b3b", "#2b2f45", "#ffffff"], "none", [0, -30, 0.95], function (c, L) { var p = circle(0, -16, 72, 62); solid(c, p, L.c1, { d: 26, b: [-72, -78, 72, 46], fi: L.fi === "soft" ? "gloss" : L.fi }); inner(c, circle(0, -20, 56, 46), "rgba(255,255,255,.35)", 0, 5, 7); toppings(c, L, circle(0, -20, 54, 44), { chips: 7, n: 24 }); capText(c, L, -22, 46); shine(c, -26, -52, 22, 9, -0.4, 0.8); }, function (c, L) { solid(c, circle(0, 26, 104, 78), L.c2, { d: 15, b: [-104, -52, 104, 104], fi: "gloss" }); solid(c, circle(0, 20, 88, 66), "#c9cfdb", { d: 3, b: [-88, -46, 88, 86], fi: "metal", sh: 0 }); well(c, circle(0, 20, 78, 60), L); });
	def("popit", "Bubble pop", "clicker", ["#5fd4ff", "#ffe066", "#ffffff"], "none", [0, -8, 0.9], function (c, L) { var p = circle(0, -4, 66); solid(c, p, L.c1, { d: 10, b: [-66, -70, 66, 62], fi: L.fi === "soft" ? "jelly" : L.fi }); toppings(c, L, circle(0, -6, 52), { chips: 7, n: 24 }); capText(c, L, -4, 48); shine(c, -26, -38, 20, 11, -0.6, 0.9); shine(c, 28, 28, 12, 6, -0.7, 0.35); }, function (c, L) { var b = P(function (p) { smooth(p, ring(32, function (a) { return 97 + 7 * Math.cos(a * 8); })); }); solid(c, b, L.c2, { d: 11, b: B0, fi: "soft" }); well(c, circle(0, 0, 73), { c2: lt(L.c2, 0.1) }); });
	def("gem", "Gem", "clicker", ["#6ee7ff", "#c4b5fd", "#ffffff"], "none", [0, 0, 0.8], function (c, L) {
		var o = [[-54, -78], [54, -78], [98, -28], [0, 98], [-98, -28]], p = P(function (q) { round(q, o, 8); }); solid(c, p, L.c1, { d: 7, b: B0, fi: "jelly" }); c.save(); c.clip(p);
		[[[-54, -78], [-32, -28], [-98, -28], 0.55, 1], [[-54, -78], [0, -78], [-32, -28], 0.25, 1], [[0, -78], [32, -28], [-32, -28], 0.7, 1], [[0, -78], [54, -78], [32, -28], 0.12, 1], [[54, -78], [98, -28], [32, -28], 0.2, 0], [[-98, -28], [-32, -28], [0, 98], 0.3, 1], [[-32, -28], [32, -28], [0, 98], 0.1, 1], [[32, -28], [98, -28], [0, 98], 0.32, 0]].forEach(function (q) { c.fillStyle = q[4] ? "rgba(255,255,255," + q[3] + ")" : al(dk(L.c2, 0.35), q[3]); c.beginPath(); c.moveTo(q[0][0], q[0][1]); c.lineTo(q[1][0], q[1][1]); c.lineTo(q[2][0], q[2][1]); c.fill(); });
		c.fillStyle = al(L.c2, 0.4); c.beginPath(); c.moveTo(-32, -28); c.lineTo(32, -28); c.lineTo(0, 98); c.fill(); c.strokeStyle = "rgba(255,255,255,.75)"; c.lineWidth = 2; c.beginPath(); [[-98, -28, 98, -28], [-54, -78, -32, -28], [-32, -28, 0, -78], [0, -78, 32, -28], [32, -28, 54, -78], [-32, -28, 0, 98], [32, -28, 0, 98]].forEach(function (q) { c.moveTo(q[0], q[1]); c.lineTo(q[2], q[3]); }); c.stroke(); c.restore(); toppings(c, L, P(function (q) { round(q, [[-50, -66], [50, -66], [82, -26], [0, 80], [-82, -26]], 8); }), { chips: 7, n: 26 }); shine(c, -44, -60, 18, 6, -0.3, 0.85);
	});

	/* ---------- faces, drawn live: o = {t seconds, p pressed 0-1, lx, ly where it looks -1..1} ---------- */
	var FACES = { none: "No face", happy: "Happy", joy: "Joy", sleepy: "Sleepy", wink: "Wink", wow: "Wow", cool: "Cool", cat: "Kitty", love: "In love", silly: "Silly", shy: "Shy" };
	function face(c, id, x, y, s, o) {
		if (!id || id === "none") return; o = o || {}; var t = o.t || 0, bl = (t % 4.3) < 0.13 && !o.still, sq = o.p > 0.35, ink = "#3b2230"; c.save(); c.translate(x, y); c.scale(s, s); c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = ink; c.fillStyle = ink; c.lineWidth = 5; var ex = 27, ey = -7, lx = (o.lx || 0) * 3, ly = (o.ly || 0) * 2.4;
		function arc(x, y, r, a, b) { c.beginPath(); c.arc(x, y, r, a, b); c.stroke(); }
		function eye(x, k) { c.fillStyle = ink; c.beginPath(); c.ellipse(x + lx, ey + ly, 8.2 * (k || 1), 10.4 * (k || 1), 0, 0, TAU); c.fill(); c.fillStyle = "#fff"; c.beginPath(); c.arc(x - 2.6 + lx, ey - 4 + ly, 3.3 * (k || 1), 0, TAU); c.arc(x + 3 + lx, ey + 3.6 + ly, 1.6, 0, TAU); c.fill(); }
		function shut(x) { c.beginPath(); c.moveTo(x - 9, ey); c.quadraticCurveTo(x, ey + 6, x + 9, ey); c.stroke(); }
		function squeeze(x, d) { c.beginPath(); c.moveTo(x - 8 * d, ey - 8); c.lineTo(x + 6 * d, ey); c.lineTo(x - 8 * d, ey + 8); c.stroke(); }
		function mouth(w, h) { c.fillStyle = "#8c2f45"; c.beginPath(); c.moveTo(-w, 12); c.quadraticCurveTo(0, 7, w, 12); c.bezierCurveTo(w, 12 + h, -w, 12 + h, -w, 12); c.fill(); c.save(); c.clip(); c.fillStyle = "#ff8fa3"; c.beginPath(); c.ellipse(0, 12 + h * 0.85, w * 0.7, h * 0.45, 0, 0, TAU); c.fill(); c.restore(); }
		c.fillStyle = "rgba(255,95,125," + (id === "shy" ? 0.62 : 0.38) + ")"; c.beginPath(); c.ellipse(-46, 9, 11, 7, 0, 0, TAU); c.ellipse(46, 9, 11, 7, 0, 0, TAU); c.fill();
		if (sq && id !== "cool") { squeeze(-ex, 1); squeeze(ex, -1); mouth(11, 17); c.restore(); return; }
		if (id === "happy" || id === "shy" || id === "cat" || id === "silly") { if (bl) { shut(-ex); shut(ex); } else { eye(-ex); eye(ex); } }
		if (id === "happy") { c.beginPath(); c.moveTo(-11, 12); c.quadraticCurveTo(0, 23, 11, 12); c.stroke(); }
		else if (id === "joy") { arc(-ex, ey + 4, 9, Math.PI * 1.08, Math.PI * 1.92); arc(ex, ey + 4, 9, Math.PI * 1.08, Math.PI * 1.92); mouth(15, 20); }
		else if (id === "sleepy") { shut(-ex); shut(ex); c.fillStyle = ink; c.beginPath(); c.ellipse(0, 16, 4.5, 3.6 + Math.sin(t * 1.6) * 1.6, 0, 0, TAU); c.fill(); if (!o.still) { c.font = "800 15px system-ui,sans-serif"; var z = (t * 0.45) % 1; c.globalAlpha = Math.sin(z * Math.PI); c.fillText("z", 50 + z * 12, -22 - z * 26); c.globalAlpha = 1; } }
		else if (id === "wink") { eye(-ex); c.beginPath(); c.moveTo(ex - 9, ey + 1); c.quadraticCurveTo(ex, ey - 7, ex + 9, ey + 1); c.stroke(); c.beginPath(); c.moveTo(-10, 12); c.quadraticCurveTo(2, 23, 13, 9); c.stroke(); }
		else if (id === "wow") { eye(-ex, 1.18); eye(ex, 1.18); c.fillStyle = "#8c2f45"; c.beginPath(); c.ellipse(0, 19, 6.5, 8.5, 0, 0, TAU); c.fill(); }
		else if (id === "cool") { c.fillStyle = "#1b1b26"; c.beginPath(); c.roundRect(-47, -19, 40, 25, [5, 5, 13, 13]); c.roundRect(7, -19, 40, 25, [5, 5, 13, 13]); c.rect(-10, -17, 20, 5); c.fill(); c.strokeStyle = "rgba(255,255,255,.6)"; c.lineWidth = 3; c.beginPath(); c.moveTo(-39, -3); c.lineTo(-29, -14); c.moveTo(15, -3); c.lineTo(25, -14); c.stroke(); c.strokeStyle = ink; c.lineWidth = 5; c.beginPath(); c.moveTo(-8, 17); c.quadraticCurveTo(5, 22, 14, 12); c.stroke(); }
		else if (id === "cat") { c.lineWidth = 4; c.beginPath(); c.moveTo(-13, 10); c.quadraticCurveTo(-7, 19, 0, 10); c.quadraticCurveTo(7, 19, 13, 10); c.stroke(); c.fillStyle = "#ff8fa3"; c.beginPath(); c.moveTo(-5, 4); c.lineTo(5, 4); c.lineTo(0, 10); c.fill(); c.lineWidth = 2.6; c.beginPath(); [[-40, 4, -64, 0], [-40, 12, -64, 15], [40, 4, 64, 0], [40, 12, 64, 15]].forEach(function (q) { c.moveTo(q[0], q[1]); c.lineTo(q[2], q[3]); }); c.stroke(); }
		else if (id === "love") { var k = 1 + 0.08 * Math.sin(t * 6); c.fillStyle = "#ff2e63"; c.fill(heart(-ex, ey, 12 * k)); c.fill(heart(ex, ey, 12 * k)); mouth(12, 16); }
		else if (id === "silly") { c.beginPath(); c.moveTo(-12, 11); c.quadraticCurveTo(0, 17, 12, 11); c.stroke(); c.fillStyle = "#ff7d95"; c.beginPath(); c.roundRect(-1, 13, 12, 14, [0, 0, 6, 6]); c.fill(); }
		else if (id === "shy") { c.lineWidth = 4; c.beginPath(); c.moveTo(-6, 14); c.quadraticCurveTo(-3, 18, 0, 14); c.quadraticCurveTo(3, 18, 6, 14); c.stroke(); }
		c.restore();
	}

	/* ---------- the pointer you tap with (its hot spot is 0,0) ---------- */
	var PTR = { none: "Plain", hand: "Hand", paw: "Paw", wand: "Wand", star: "Star", heart: "Heart", spoon: "Spoon", rocket: "Rocket", fish: "Fish" };
	function pointer(c, id, x, y, s, col, a, down) {
		if (!id || id === "none") return; c.save(); c.translate(x, y); c.scale(s, s); c.globalAlpha = a == null ? 1 : a; if (down) c.scale(0.9, 0.9); var k0 = K; K = 1; var o = { d: 2, fi: "gloss", b: [-20, -10, 40, 60] };
		if (id === "hand") { c.rotate(-0.25); [[-22, 31, 28, 14, 7], [-8, 26, 46, 34, 14], [-8, 0, 15, 46, 7.5], [25, 24, 12, 22, 6], [15.5, 21, 12, 24, 6], [5.5, 19, 12.5, 25, 6.2]].forEach(function (q, k) { var y = rrect(q[0], q[1], q[2], q[3], q[4]); solid(c, y, col, { d: k ? 0 : 2, fi: "soft", b: [q[0] - 4, q[1] - 4, q[0] + q[2] + 4, q[1] + q[3] + 6], sh: k < 3 ? 1 : 0 }); if (k > 2) { c.strokeStyle = al(dk(col, 0.45), 0.35); c.lineWidth = 1; c.stroke(y); } }); solid(c, rrect(-6, 56, 42, 13, 5), "#ffffff", { d: 1, b: [-6, 56, 36, 69], sh: 0 }); c.fillStyle = "rgba(255,255,255,.75)"; c.beginPath(); c.roundRect(-5, 3, 9, 10, 4.5); c.fill(); }
		else if (id === "paw") { c.translate(2, 24); solid(c, circle(0, 6, 25, 26), col, { d: 3, fi: "soft", b: [-25, -20, 25, 32] }); c.fillStyle = "#ff9fb5"; [[-14, -6, 5, 7], [-5, -13, 5, 7], [6, -13, 5, 7], [15, -6, 5, 7]].forEach(function (q) { c.beginPath(); c.ellipse(q[0], q[1], q[2], q[3], 0, 0, TAU); c.fill(); }); c.beginPath(); c.ellipse(0, 10, 12, 9.5, 0, 0, TAU); c.fill(); }
		else if (id === "wand") { c.rotate(-0.5); solid(c, rrect(-3.5, 14, 7, 54, 3.5), "#f5e6ff", { d: 1, b: [-4, 14, 4, 68] }); solid(c, star(0, 4, 19, 0.5), col, o); }
		else if (id === "star") solid(c, star(0, 12, 24, 0.52), col, { d: 3, fi: "gloss", b: [-24, -12, 24, 36] });
		else if (id === "heart") solid(c, heart(0, 13, 19), col, { d: 3, fi: "gloss", b: [-20, -8, 20, 32] });
		else if (id === "spoon") { c.rotate(-0.55); solid(c, rrect(-3.5, 22, 7, 50, 3.5), col, { d: 1, fi: "metal", b: [-4, 22, 4, 72] }); solid(c, circle(0, 13, 13, 17), col, { d: 2, fi: "metal", b: [-13, -4, 13, 30] }); }
		else if (id === "rocket") { c.rotate(-0.5); c.fillStyle = "#ffb703"; c.beginPath(); c.moveTo(-7, 44); c.quadraticCurveTo(0, 66 + (down ? 10 : 0), 7, 44); c.fill(); solid(c, P(function (p) { round(p, [[-20, 46], [-9, 26], [9, 26], [20, 46]], 3); }), dk(col, 0.25), { d: 1, b: [-20, 26, 20, 46] }); solid(c, P(function (p) { p.moveTo(0, -2); p.bezierCurveTo(16, 12, 13, 34, 9, 46); p.lineTo(-9, 46); p.bezierCurveTo(-13, 34, -16, 12, 0, -2); }), col, { d: 1, fi: "gloss", b: [-14, -2, 14, 46], sh: 0 }); solid(c, circle(0, 20, 5), "#cdeffd", { d: 0, b: [-5, 15, 5, 25], sh: 0 }); }
		else if (id === "fish") { c.rotate(0.6); c.translate(30, 0); solid(c, P(function (p) { round(p, [[22, 0], [42, -15], [38, 0], [42, 15]], 3); }), dk(col, 0.15), { d: 1, b: [22, -15, 42, 15] }); solid(c, circle(0, 0, 27, 16), col, { d: 2, fi: "gloss", b: [-27, -16, 27, 16], sh: 0 }); c.fillStyle = "#fff"; c.beginPath(); c.arc(-14, -3, 5, 0, TAU); c.fill(); c.fillStyle = "#222"; c.beginPath(); c.arc(-15, -3, 2.6, 0, TAU); c.fill(); }
		K = k0; c.restore();
	}

	/* ---------- backgrounds: two colours + a pattern ---------- */
	var BGS = { rays: "Sun rays", dots: "Dots", hearts: "Hearts", stars: "Stars", clouds: "Clouds", checks: "Checks", bubbles: "Bubbles", hills: "Hills", space: "Space", plain: "Plain" };
	function background(c, L, w, h, t, px, py) {
		var a = L.b1, b = L.b2, g = c.createLinearGradient(0, 0, 0, h), i, j, r, k = Math.max(w, h), u = Math.max(26, k / 22); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(0, 0, w, h); c.save(); var li = lum(a) + lum(b) > 1.1 ? 0.42 : 0.13, ink = "rgba(255,255,255," + li + ")"; c.fillStyle = ink;
		if (L.bg === "rays") { c.translate(px, py); c.rotate(t * 0.05); for (i = 0; i < 14; i++) { c.rotate(TAU / 14); c.beginPath(); c.moveTo(0, 0); c.lineTo(k * 1.5, -k * 0.17); c.lineTo(k * 1.5, k * 0.17); c.fill(); } c.setTransform(c.getTransform()); }
		else if (L.bg === "dots" || L.bg === "hearts" || L.bg === "stars") { var gap = u * 2.6, off = (t * 9) % (gap * 2), q = L.bg === "hearts" ? heart(0, 0, u * 0.42) : L.bg === "stars" ? star(0, 0, u * 0.6, 0.5) : circle(0, 0, u * 0.42); for (i = -2; i < w / gap + 2; i++) for (j = -3; j < h / gap + 2; j++) { c.save(); c.translate(i * gap + (j % 2 ? gap / 2 : 0), j * gap + off); c.fill(q); c.restore(); } }
		else if (L.bg === "checks") { var s = u * 2; for (i = 0; i < w / s + 1; i++) for (j = 0; j < h / s + 1; j++) if ((i + j) % 2) c.fillRect(i * s, j * s, s, s); }
		else if (L.bg === "bubbles") { r = rand(8); for (i = 0; i < 34; i++) { var z = r(), x = r() * w, y = (r() * h * 1.3 - t * (12 + z * 26)) % (h * 1.3); if (y < 0) y += h * 1.3; y -= h * 0.15; s = u * (0.3 + z * 1.1); c.strokeStyle = "rgba(255,255,255," + (li + 0.12) + ")"; c.lineWidth = 2; c.beginPath(); c.arc(x + Math.sin(t + i) * 8, y, s, 0, TAU); c.globalAlpha = 0.5; c.fill(); c.globalAlpha = 1; c.stroke(); c.beginPath(); c.arc(x + Math.sin(t + i) * 8, y, s * 0.68, 3.5, 4.3); c.stroke(); } }
		else if (L.bg === "clouds" || L.bg === "hills") { r = rand(5); c.fillStyle = "rgba(255,255,255," + (li + 0.25) + ")"; for (i = 0; i < 7; i++) { s = u * (1 + r() * 1.3); x = (r() * (w + s * 8) + t * (3 + r() * 6)) % (w + s * 8) - s * 4; y = h * (0.06 + (L.bg === "hills" ? 0.4 : 0.8) * r()); c.beginPath(); c.arc(x, y, s, 0, TAU); c.arc(x + s * 1.1, y - s * 0.35, s * 1.15, 0, TAU); c.arc(x + s * 2.2, y, s * 0.9, 0, TAU); c.rect(x, y, s * 2.2, s * 0.9); c.fill("nonzero"); } if (L.bg === "hills") [[0.7, 0.12, 0.05], [0.8, 0.26, 0.9], [0.9, 0.42, 2]].forEach(function (q) { c.fillStyle = dk(b, q[1]); c.beginPath(); c.moveTo(0, h); for (var x = 0; x <= w + 20; x += 20) c.lineTo(x, h * q[0] + Math.sin(x / w * 5 + q[2]) * h * 0.05); c.lineTo(w, h); c.fill(); }); }
		else if (L.bg === "space") { r = rand(3); for (i = 0; i < 130; i++) { z = r(); c.fillStyle = "rgba(255,255,255," + (0.25 + 0.75 * Math.abs(Math.sin(t * (0.4 + z) + i))) + ")"; c.beginPath(); c.arc(r() * w, r() * h, 0.6 + z * 1.7, 0, TAU); c.fill(); } var k0 = K; K = 1; c.save(); c.translate(w * 0.84, h * 0.2); c.scale(k / 900, k / 900); solid(c, circle(0, 0, 46), mix(b, "#ff9fd0", 0.6), { d: 0, b: [-46, -46, 46, 46], sh: 0 }); c.strokeStyle = "rgba(255,240,200,.75)"; c.lineWidth = 7; c.beginPath(); c.ellipse(0, 4, 78, 17, -0.3, 0.1, Math.PI - 0.1); c.stroke(); c.restore(); K = k0; }
		c.restore();
	}

	/* paint a look once: {base, cap, f} (canvases of px x px device pixels) */
	function sheet(px, fn) { var v = document.createElement("canvas"); v.width = v.height = Math.max(8, Math.round(px)); var c = v.getContext("2d"); K = v.width / 280; c.setTransform(K, 0, 0, K, v.width / 2, v.width / 2); fn(c); K = 1; return v; }
	function make(L, px) { var s = S[L.sh] || S.cookie; return { base: s.base ? sheet(px, function (c) { s.base(c, L); }) : null, cap: sheet(px, function (c) { s.draw(c, L); }), f: s.f, key: !!s.base }; }
	/* a small picture of a look, for buttons */
	function thumb(L, px, noface) { var m = make(L, px * 1.14), v = document.createElement("canvas"); v.width = v.height = m.cap.width; var c = v.getContext("2d"); if (m.base) c.drawImage(m.base, 0, 0); c.drawImage(m.cap, 0, 0); if (!noface && L.face !== "none") { var k = v.width / 280; c.setTransform(k, 0, 0, k, v.width / 2, v.width / 2); face(c, L.face, m.f[0], m.f[1], m.f[2], { still: 1 }); } var o = document.createElement("canvas"), e = (v.width - px) / 2; o.width = o.height = Math.round(px); o.getContext("2d").drawImage(v, -e, -e); return o; }

	/* ---------- the helpers (64 x 64) ---------- */
	function svg(s) { return '<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">' + s + "</svg>"; }
	var HI = {
		hand: '<path d="M25 6a5 5 0 0 1 10 0v20l3-1 13 4c4 1 6 4 5 8l-3 14c-1 5-5 8-10 8H31c-4 0-7-2-9-5L11 39c-3-5 3-9 7-5l7 6z" fill="#ffc9a3"/><path d="M35 26v9m7-7v8m7-6v7" stroke="#e39a6d" stroke-width="2.6" stroke-linecap="round" fill="none"/><path d="M27 7a3 3 0 0 1 6 0v5h-6z" fill="#fff" opacity=".75"/><path d="M29 59h15c5 0 9-3 10-8l1-5c-6 7-16 8-27 4z" fill="#e39a6d" opacity=".5"/>',
		puppy: '<path d="M10 14C4 18 5 34 11 36l7-14zM54 14c6 4 5 20-1 22l-7-14z" fill="#8b5a33"/><ellipse cx="32" cy="32" rx="22" ry="23" fill="#d9a066"/><path d="M32 9c-6 0-9 8-8 16s4 9 8 9 7-1 8-9-2-16-8-16z" fill="#f7e3c8"/><ellipse cx="32" cy="42" rx="13" ry="10.5" fill="#f7e3c8"/><circle cx="23" cy="29" r="3.8" fill="#2c1b14"/><circle cx="41" cy="29" r="3.8" fill="#2c1b14"/><circle cx="21.8" cy="27.6" r="1.4" fill="#fff"/><circle cx="39.8" cy="27.6" r="1.4" fill="#fff"/><ellipse cx="32" cy="37" rx="5" ry="3.6" fill="#2c1b14"/><path d="M28 46h8v5a4 4 0 0 1-8 0z" fill="#ff7d95"/><path d="M32 40v4m-7 0q7 5 14 0" stroke="#2c1b14" stroke-width="2.2" fill="none" stroke-linecap="round"/>',
		robot: '<path d="M32 4v8" stroke="#7c8aa5" stroke-width="3"/><circle cx="32" cy="5" r="4" fill="#ff5d5d"/><rect x="5" y="25" width="9" height="14" rx="4" fill="#7c8aa5"/><rect x="50" y="25" width="9" height="14" rx="4" fill="#7c8aa5"/><rect x="11" y="12" width="42" height="36" rx="10" fill="#aebbd3"/><path d="M11 38v0c0 6 4 10 10 10h22c6 0 10-4 10-10v-4c-12 8-30 8-42 4z" fill="#7c8aa5" opacity=".55"/><rect x="16" y="18" width="32" height="20" rx="7" fill="#1f2a44"/><circle cx="25" cy="27" r="4" fill="#5ef2ff"/><circle cx="39" cy="27" r="4" fill="#5ef2ff"/><path d="M27 34h10" stroke="#5ef2ff" stroke-width="2.4" stroke-linecap="round"/><rect x="19" y="49" width="26" height="11" rx="5" fill="#8c9ab8"/><circle cx="27" cy="54.5" r="2.4" fill="#ffd23f"/><circle cx="37" cy="54.5" r="2.4" fill="#ff5d8f"/>',
		bubble: '<rect x="13" y="38" width="38" height="21" rx="8" fill="#b388ff"/><rect x="13" y="50" width="38" height="9" rx="4.5" fill="#8a5fe0"/><path d="M22 38a10 8 0 0 1 20 0z" fill="#6d47c4"/><circle cx="32" cy="49" r="4" fill="#ffd23f"/><g fill="#9fe8ff" fill-opacity=".6" stroke="#fff" stroke-width="2"><circle cx="30" cy="23" r="11"/><circle cx="48" cy="15" r="7.5"/><circle cx="14" cy="13" r="6"/></g><path d="M24 20a7 7 0 0 1 5-4M44 13a4 4 0 0 1 3-2" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/>',
		garden: '<path d="M6 50q26-9 52 0v5a5 5 0 0 1-5 5H11a5 5 0 0 1-5-5z" fill="#8b5a33"/><path d="M6 50q26-9 52 0-26 6-52 0z" fill="#a97142"/><path d="M19 49V27m26 22V31M32 48V20" stroke="#3aa655" stroke-width="4" stroke-linecap="round"/><path d="M32 37q9-1 10-8-9 0-10 8zM19 41q-8-1-9-7 8 0 9 7z" fill="#5cc873"/><circle cx="19" cy="20" r="9" fill="#ff7eb6"/><path d="M19 11a9 9 0 0 1 0 9 9 9 0 0 0 0 9" fill="none" stroke="#fff" stroke-width="3"/><circle cx="45" cy="25" r="8" fill="#ffd23f"/><path d="M45 17a8 8 0 0 1 0 8 8 8 0 0 0 0 8" fill="none" stroke="#fff" stroke-width="3"/><circle cx="32" cy="12" r="9" fill="#4dc3ff"/><path d="M32 3a9 9 0 0 1 0 9 9 9 0 0 0 0 9" fill="none" stroke="#fff" stroke-width="3"/>',
		van: '<path d="M5 20a5 5 0 0 1 5-5h29v33H5z" fill="#fff3e0"/><path d="M39 22h9c3 0 5 2 6 4l5 10v12H39z" fill="#ff7eb6"/><path d="M43 26h5c2 0 3 1 4 3l3 7H43z" fill="#bfeaff"/><rect x="5" y="40" width="54" height="9" rx="2" fill="#ff5d8f"/><rect x="11" y="23" width="22" height="13" rx="2" fill="#7fd6ff"/><path d="M8 14h28l2 7a4 4 0 0 1-7 1 4 4 0 0 1-7 0 4 4 0 0 1-7 0 4 4 0 0 1-6 0 4 4 0 0 1-5-2z" fill="#ffd23f"/><circle cx="17" cy="50" r="7.5" fill="#3b3f55"/><circle cx="17" cy="50" r="3" fill="#cfd6e6"/><circle cx="47" cy="50" r="7.5" fill="#3b3f55"/><circle cx="47" cy="50" r="3" fill="#cfd6e6"/><path d="M19 8a5 5 0 1 1 9 0l-4.500 7z" fill="#9be8c8"/>',
		slime: '<path d="M24 6h16v14l12 27c3 7-1 13-8 13H20c-7 0-11-6-8-13l12-27z" fill="#e2f6ff"/><path d="M19 33q7-5 13 0t13-1l7 16c2 6-1 10-7 10H19c-6 0-9-4-7-10z" fill="#56e39f"/><circle cx="26" cy="45" r="4" fill="#fff"/><circle cx="39" cy="45" r="4" fill="#fff"/><circle cx="26.600" cy="45.600" r="2.200" fill="#14463a"/><circle cx="38.400" cy="45.600" r="2.200" fill="#14463a"/><path d="M28 52q4.500 4 9 0" stroke="#14463a" stroke-width="2.400" fill="none" stroke-linecap="round"/><rect x="20" y="4" width="24" height="6" rx="3" fill="#7c8aa5"/><circle cx="35" cy="25" r="3" fill="#56e39f"/><circle cx="29" cy="17" r="2.200" fill="#56e39f"/>',
		rainbow: '<g fill="none" stroke-width="5.500"><path d="M8 50a24 24 0 0 1 48 0" stroke="#ff5d5d"/><path d="M13.500 50a18.500 18.500 0 0 1 37 0" stroke="#ffb03f"/><path d="M19 50a13 13 0 0 1 26 0" stroke="#ffe14d"/><path d="M24.500 50a7.500 7.500 0 0 1 15 0" stroke="#4fd18b"/></g><g fill="#fff"><circle cx="9" cy="51" r="7"/><circle cx="17" cy="53" r="6"/><circle cx="55" cy="51" r="7"/><circle cx="47" cy="53" r="6"/></g><g fill="#dbe6f7"><path d="M3 54q10 7 20 0-2 5-10 5t-10-5zM41 54q10 7 20 0-2 5-10 5t-10-5z"/></g><path d="M32 8l2 5 5 .4-4 3.300 1.300 5-4.300-2.700-4.300 2.700 1.300-5-4-3.300 5-.4z" fill="#ffd23f"/>',
		cave: '<path d="M4 58C4 28 16 8 32 8s28 20 28 50z" fill="#6b6f8f"/><path d="M14 58c0-18 7-32 18-32s18 14 18 32z" fill="#2a2647"/><path d="M4 58C4 36 11 17 21 11c-7 12-9 28-9 47z" fill="#8a8fb5"/><path d="M22 58l-4-13 6-8 5 9-2 12z" fill="#ff8fd8"/><path d="M24 37l5 9-2 12h-4z" fill="#ffc4ec"/><path d="M34 58l-3-17 6-11 6 12-3 16z" fill="#7af0ff"/><path d="M37 30l6 12-3 16h-4z" fill="#d2fbff"/><path d="M27 26l2 6 2-6zM36 27l1.500 5 2-4z" fill="#8a8fb5"/>',
		cloud: '<path d="M16 40a11 11 0 0 1 1-22 15 15 0 0 1 28-1 12 12 0 0 1 3 23z" fill="#fff"/><path d="M6 31a11 11 0 0 0 10 9h32a12 12 0 0 0 11-9c-14 6-39 6-53 0z" fill="#cfe0f5"/><circle cx="26" cy="26" r="2.600" fill="#3b3f55"/><circle cx="38" cy="26" r="2.600" fill="#3b3f55"/><path d="M28.500 31q3.500 3 7 0" stroke="#3b3f55" stroke-width="2.200" fill="none" stroke-linecap="round"/><g stroke-width="4" stroke-linecap="round"><path d="M18 46l-2 5" stroke="#ff5d8f"/><path d="M28 47l-2 5" stroke="#ffd23f"/><path d="M38 46l-2 5" stroke="#3bceac"/><path d="M48 47l-2 5" stroke="#4d9de0"/><path d="M23 55l-1.500 4" stroke="#a06cd5"/><path d="M43 55l-1.500 4" stroke="#ff8c42"/></g><path d="M22 9q10-9 20 0l-3 5H25z" fill="#ff7eb6"/>',
		rocket: '<path d="M24 48h16l-3 8q-5 9-10 0z" fill="#ffb703"/><path d="M28 48h8l-2 6q-2 4-4 0z" fill="#fff3b0"/><path d="M18 34L8 47l11 1zM46 34l10 13-11 1z" fill="#ff5d5d"/><path d="M32 2c12 10 15 26 12 46H20C17 28 20 12 32 2z" fill="#eef2fb"/><path d="M32 2c12 10 15 26 12 46h-9c3-20 2-34-3-46z" fill="#c5cfe4"/><path d="M32 2c5 4 8 9 10 14H22c2-5 5-10 10-14z" fill="#ff5d5d"/><circle cx="32" cy="27" r="7.500" fill="#33415c"/><circle cx="32" cy="27" r="5" fill="#7fd6ff"/><path d="M29 25a4 4 0 0 1 3-2" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none"/>',
		whale: '<path d="M50 22c-3-6 0-10 4-13 1 4 4 5 8 4-1 7-5 11-10 12z" fill="#4757c7"/><path d="M4 36c0-13 10-21 23-21 12 0 18 8 23 8 4 0 5-3 6-6 3 20-7 37-29 37C12 54 4 47 4 36z" fill="#5f74ff"/><path d="M5 40c2 9 10 14 22 14 9 0 16-3 21-8-13 4-31 3-43-6z" fill="#e8ecff"/><path d="M12 47c3 3 6 4 9 5M20 46q5 4 11 4" stroke="#b9c3f5" stroke-width="2" fill="none"/><circle cx="17" cy="34" r="3" fill="#1a1f4a"/><circle cx="16" cy="33" r="1.100" fill="#fff"/><path d="M24 13q-1-8-7-8m7 8q1-8 8-7" stroke="#9fe8ff" stroke-width="3" fill="none" stroke-linecap="round"/><g fill="#ffe066"><path d="M30 24l1 2.600 2.600 1-2.600 1-1 2.600-1-2.600-2.600-1 2.600-1zM40 32l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/></g>',
		teapot: '<path d="M46 27c11-5 16 14 1 19" fill="none" stroke="#1f9d8f" stroke-width="5"/><path d="M14 33L4 22l4-3 12 10z" fill="#1f9d8f"/><ellipse cx="31" cy="38" rx="20" ry="18" fill="#3bceac"/><path d="M12 43c3 8 10 13 19 13s17-5 19-13c-10 7-28 7-38 0z" fill="#1f9d8f"/><path d="M18 22a13 6 0 0 1 26 0z" fill="#ffd23f"/><circle cx="31" cy="13" r="4" fill="#ff5d8f"/><circle cx="31" cy="38" r="10.500" fill="#fffbe9"/><path d="M31 31v7l5 3" stroke="#3b3f55" stroke-width="2.800" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 15q3-4 0-8m6 7q3-4 0-8" stroke="#b9c9dd" stroke-width="2.600" fill="none" stroke-linecap="round"/>',
		dream: '<circle cx="32" cy="29" r="22" fill="#2b2157"/><circle cx="32" cy="29" r="22" fill="none" stroke="#c4b5fd" stroke-width="4"/><path d="M37 14a14 14 0 1 0 9 22 12 12 0 0 1-9-22z" fill="#ffe28a"/><g fill="#fff"><circle cx="44" cy="20" r="1.800"/><circle cx="47" cy="29" r="1.400"/><circle cx="20" cy="15" r="1.400"/></g><path d="M41 25l1.200 3 3 1.200-3 1.200-1.200 3-1.200-3-3-1.200 3-1.200z" fill="#ff9fd0"/><path d="M14 51h36l4 9H10z" fill="#8f7bff"/><path d="M14 51h36l1.500 3h-39z" fill="#c4b5fd"/>'
	};
	Object.keys(HI).forEach(function (k) { HI[k] = svg(HI[k]); });
	var STAR = svg('<path d="M32 3l8.500 18.500 20 2.500-14.800 13.700L49.600 58 32 48 14.400 58l3.900-20.300L3.500 24l20-2.500z" fill="#ffd23f" stroke="#ff9f1c" stroke-width="3" stroke-linejoin="round"/><path d="M31 11l-6 13-14 2 10 9" fill="none" stroke="#fff" stroke-width="3" opacity=".8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="26" cy="32" r="3" fill="#7a4a00"/><circle cx="38" cy="32" r="3" fill="#7a4a00"/><path d="M27 38q5 5 10 0" stroke="#7a4a00" stroke-width="2.600" fill="none" stroke-linecap="round"/>');
	var GOLD = svg('<g stroke-linecap="round" stroke-width="13"><path d="M20 44L44 20" stroke="#d98e04"/><path d="M19 42L43 18" stroke="#ffcf3f"/></g><path d="M19 38L37 20" stroke="#fff5c9" stroke-width="3.500" stroke-linecap="round"/><path d="M50 40l1.700 4.300L56 46l-4.300 1.700L50 52l-1.700-4.300L44 46l4.300-1.700zM15 10l1.400 3.600L20 15l-3.600 1.400L15 20l-1.400-3.600L10 15l3.600-1.400z" fill="#ffe28a"/>');

	/* ---------- ready-made looks ---------- */
	var COLS = ["#ffffff", "#ffe3c2", "#ffd23f", "#ff8c42", "#ff3b3b", "#ff5d8f", "#ff9fd0", "#c5a3ff", "#8f5cff", "#4d6bff", "#4dc3ff", "#9be8f5", "#3bceac", "#39d98a", "#a8e05f", "#d99a55", "#8b5a33", "#5a3018", "#8a94a8", "#2b2f45"];
	function look(n, sh, c1, c2, c3, top, fc, fi, bg, b1, b2, ptr, pc, snd, tx) { return { n: n, sh: sh, c1: c1, c2: c2, c3: c3, top: top, face: fc, fi: fi, bg: bg, b1: b1, b2: b2, ptr: ptr, pc: pc, snd: snd, tx: tx || "" }; }
	var LOOKS = [
		look("Warm cookie", "cookie", "#d99a55", "#f0c78c", "#5a3018", "chips", "happy", "soft", "rays", "#ffe6b8", "#ffb27a", "hand", "#ffffff", "crunch"),
		look("Pink donut", "donut", "#e0a35e", "#ff8fb8", "rain", "sprinkles", "none", "gloss", "dots", "#ffd6ea", "#c9b6ff", "hand", "#ff9fd0", "pop"),
		look("Clicky key", "key", "#ffffff", "#8f7bff", "#6a4dff", "none", "none", "soft", "plain", "#dcd4ff", "#a99bff", "hand", "#ffffff", "thock", "A"),
		look("Kitty bun", "kitty", "#ffe3c2", "#ff9fb5", "#ffb85c", "none", "cat", "soft", "hearts", "#fff0d9", "#ffc2d4", "paw", "#ffb85c", "meow"),
		look("Heart clicker", "kheart", "#ff7eb6", "#fff0f6", "#ffffff", "none", "love", "gloss", "hearts", "#ffd1e6", "#ff9fc4", "heart", "#ff3b6b", "click"),
		look("Party cupcake", "cupcake", "#7ad3e0", "#ffc1dc", "rain", "sprinkles", "joy", "soft", "stars", "#c9f4ff", "#ffc9ec", "wand", "#ffd23f", "bell"),
		look("Green gummy", "gummy", "#39d98a", "#b8ffd9", "#ffffff", "none", "happy", "jelly", "bubbles", "#d8ffe9", "#7be0c3", "hand", "#a8e05f", "squish"),
		look("Paw clicker", "kpaw", "#fff3e6", "#c78f5e", "#ff9fb5", "none", "none", "soft", "hills", "#bfeaff", "#a6e08a", "paw", "#d9a066", "clack"),
		look("Space gem", "gem", "#6ee7ff", "#c4b5fd", "#ffffff", "none", "none", "gloss", "space", "#1b1642", "#4b2f8f", "rocket", "#ff5d5d", "laser"),
		look("Bath duck", "duck", "#ffd52e", "#ff8a1f", "#ffffff", "none", "happy", "gloss", "bubbles", "#cdf3ff", "#6cc7f2", "fish", "#ff8c42", "quack"),
		look("Mint scoop", "icecream", "#e8b36a", "#9be8c8", "#5a3018", "chips", "wink", "soft", "clouds", "#bfe9ff", "#e8fbff", "spoon", "#cfd6e6", "drop"),
		look("Big red button", "arcade", "#ff3b3b", "#2b2f45", "#ffffff", "none", "wow", "gloss", "checks", "#ffe28a", "#ffb347", "hand", "#4dc3ff", "arcade"),
		look("Lilac macaron", "macaron", "#c5a3ff", "#fff3c4", "#8f6be0", "none", "sleepy", "soft", "clouds", "#efe2ff", "#cdb8ff", "star", "#ffd23f", "harp"),
		look("Pop bubble", "popit", "#5fd4ff", "#ffe066", "#ffffff", "none", "silly", "jelly", "rays", "#fff2b0", "#8fe3ff", "hand", "#ff9fd0", "bubble"),
		look("Swirl lolly", "lolly", "#ff5d8f", "#ffffff", "#ffd23f", "none", "none", "gloss", "dots", "#fff1c9", "#ffb8d6", "star", "#ff5d8f", "marimba"),
		look("Golden star", "star", "#f0b860", "#ffe680", "rain", "dots", "cool", "metal", "space", "#241a4d", "#7a3b8f", "wand", "#ffd23f", "coin")
	];
	function fix(o) {                                                // any object -> a look that can be drawn
		var d = LOOKS[0], r = {}; o = o || d; function col(k) { return /^#[0-9a-f]{6}$/i.test(o[k]) || (k === "c3" && o[k] === "rain") ? o[k] : d[k]; }
		r.n = String(o.n || "").slice(0, 24); r.sh = S[o.sh] ? o.sh : d.sh; ["c1", "c2", "c3", "b1", "b2", "pc"].forEach(function (k) { r[k] = col(k); }); r.top = TOPS[o.top] ? o.top : "none"; r.face = FACES[o.face] ? o.face : "none"; r.fi = FI[o.fi] ? o.fi : "soft"; r.bg = BGS[o.bg] ? o.bg : "plain"; r.ptr = PTR[o.ptr] ? o.ptr : "none"; r.snd = /^[a-z0-9]{1,12}$/.test(o.snd || "") ? o.snd : "pop"; r.tx = Array.from(String(o.tx || "")).slice(0, 4).join(""); return r;
	}
	var TOPS = { none: "Nothing", chips: "Chips", sprinkles: "Sprinkles", dots: "Pearls", stars: "Stars", hearts: "Hearts", stripes: "Stripes", drizzle: "Drizzle", glitter: "Glitter", swirl: "Swirl" };
	var FIN = { soft: "Baked", gloss: "Shiny", jelly: "Jelly", metal: "Metal", sugar: "Sugar", matte: "Matte" };
	window.MESClickArt = { S: S, FACES: FACES, PTR: PTR, BGS: BGS, TOPS: TOPS, FIN: FIN, COLS: COLS, LOOKS: LOOKS, RAIN: RAIN, HI: HI, STAR: STAR, GOLD: GOLD, make: make, thumb: thumb, face: face, pointer: pointer, background: background, fix: fix, mix: mix, lt: lt, dk: dk, al: al, lum: lum, heart: heart, star: star };
})();

/* MES Clicker sounds (window.MESClickSound): every tap sound is made on the spot with Web Audio, no files. play(id, semitones). */
(function () {
	"use strict";
	var ac = null, out = null, noise = null, vol = 0.8, mine = null, live = 0;
	function on() {
		if (!ac) { var A = window.AudioContext || window.webkitAudioContext; if (!A) return null; try { ac = new A({ latencyHint: "interactive" }); } catch (e) { return null; } out = ac.createGain(); var c = ac.createDynamicsCompressor(); c.threshold.value = -14; c.ratio.value = 5; c.attack.value = 0.002; c.release.value = 0.12; out.connect(c); c.connect(ac.destination); out.gain.value = vol; noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); var d = noise.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
		if (ac.state === "suspended" || ac.state === "interrupted") ac.resume(); return ac;
	}
	function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
	/* tone: type, start Hz, end Hz, volume, length, delay, glide time */
	function tone(ty, f, f2, v, d, w, gl) { var t = ac.currentTime + (w || 0), o = ac.createOscillator(), g = ac.createGain(); o.type = ty; o.frequency.setValueAtTime(f, t); if (f2 && f2 !== f) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + (gl || d)); env(g, t, 0.002, v, d); o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.05); track(o); return o; }
	/* noise through a filter: type, Hz, end Hz, Q, volume, length, delay */
	function hiss(ty, f, f2, q, v, d, w) { var t = ac.currentTime + (w || 0), s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; b.type = ty; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + d); env(g, t, 0.001, v, d); s.connect(b); b.connect(g); g.connect(out); s.start(t, Math.random() * 0.5); s.stop(t + d + 0.03); track(s); }
	function track(n) { live++; n.onended = function () { live--; }; }
	function pluck(f, v, d) { [[1, 1], [2, 0.5], [3, 0.28], [4.01, 0.14], [5.02, 0.07]].forEach(function (h) { tone("sine", f * h[0], 0, v * h[1], d / (0.6 + h[0] * 0.4)); }); }
	function voice(f0, f1, f2, form, v, d) {                         // a small sung vowel: saw through two moving formants
		var t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = "sawtooth"; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + d * 0.35); o.frequency.linearRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + d * 0.18); g.gain.setValueAtTime(v, t + d * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
		form.forEach(function (q) { var b = ac.createBiquadFilter(), k = ac.createGain(); b.type = "bandpass"; b.Q.value = q[3] || 6; b.frequency.setValueAtTime(q[0], t); b.frequency.linearRampToValueAtTime(q[1], t + d * 0.4); b.frequency.linearRampToValueAtTime(q[2], t + d); o.connect(b); k.gain.value = q[4] || 1; b.connect(k); k.connect(g); }); g.connect(out); o.start(t); o.stop(t + d + 0.02); track(o);
	}
	/* p = pitch factor, r = a little randomness so taps do not sound like a machine */
	var S = {
		pop: ["Pop", function (p) { tone("sine", 320 * p, 980 * p, 0.55, 0.07, 0, 0.05); hiss("highpass", 3000, 0, 0.5, 0.08, 0.015); }],
		crunch: ["Crunch", function (p) { for (var i = 0; i < 5; i++) hiss("bandpass", (900 + Math.random() * 2600) * p, 0, 1.4, 0.5 - i * 0.06, 0.022 + Math.random() * 0.02, i * 0.017 + Math.random() * 0.01); tone("triangle", 150 * p, 90 * p, 0.35, 0.06); }],
		thock: ["Thock", function (p) { tone("sine", 210 * p, 130 * p, 0.7, 0.09); tone("triangle", 460 * p, 330 * p, 0.2, 0.04); hiss("lowpass", 1700 * p, 600, 0.8, 0.5, 0.03); }],
		click: ["Clicky key", function (p) { hiss("bandpass", 4200 * p, 0, 3, 0.7, 0.012); hiss("bandpass", 2500 * p, 0, 2, 0.45, 0.02, 0.018); tone("square", 1900 * p, 1500 * p, 0.05, 0.012); tone("sine", 280 * p, 200 * p, 0.3, 0.05, 0.015); }],
		clack: ["Clack", function (p) { tone("triangle", 720 * p, 520 * p, 0.45, 0.035); hiss("bandpass", 1900 * p, 0, 1.6, 0.6, 0.025); tone("sine", 330 * p, 260 * p, 0.3, 0.06); }],
		tick: ["Tick", function (p) { hiss("bandpass", 5200 * p, 0, 6, 0.8, 0.01); tone("sine", 2200 * p, 1800 * p, 0.18, 0.018); }],
		bubble: ["Bubble", function (p) { tone("sine", 260 * p, 760 * p, 0.5, 0.11, 0, 0.1); tone("sine", 420 * p, 1250 * p, 0.25, 0.08, 0.05, 0.07); }],
		drop: ["Water drop", function (p) { tone("sine", 1500 * p, 560 * p, 0.12, 0.03); tone("sine", 540 * p, 1350 * p, 0.45, 0.13, 0.025, 0.09); }],
		squish: ["Squish", function (p) { hiss("bandpass", 520 * p, 1500 * p, 3, 0.9, 0.09); hiss("bandpass", 1300 * p, 420 * p, 4, 0.7, 0.1, 0.05); tone("sine", 170 * p, 90 * p, 0.35, 0.12); }],
		boing: ["Boing", function (p) { var t = ac.currentTime, o = tone("triangle", 170 * p, 330 * p, 0.45, 0.38, 0, 0.3), l = ac.createOscillator(), g = ac.createGain(); l.frequency.setValueAtTime(26, t); l.frequency.linearRampToValueAtTime(11, t + 0.4); g.gain.setValueAtTime(70 * p, t); g.gain.linearRampToValueAtTime(5, t + 0.4); l.connect(g); g.connect(o.frequency); l.start(t); l.stop(t + 0.45); }],
		bell: ["Little bell", function (p) { [[1, 0.35, 0.7], [2.76, 0.18, 0.4], [5.4, 0.08, 0.2]].forEach(function (h) { tone("sine", 1046 * p * h[0], 0, h[1], h[2]); }); }],
		marimba: ["Marimba", function (p) { tone("sine", 523 * p, 0, 0.6, 0.28); tone("sine", 2093 * p, 0, 0.16, 0.06); hiss("lowpass", 900, 0, 0.7, 0.18, 0.015); }],
		harp: ["Harp", function (p) { pluck(523 * p, 0.36, 0.85); }],
		piano: ["Toy piano", function (p) { pluck(1046 * p, 0.2, 0.4); tone("triangle", 1046 * p, 0, 0.22, 0.4); hiss("bandpass", 3000, 0, 2, 0.12, 0.012); }],
		flute: ["Whistle", function (p) { tone("sine", 940 * p, 1050 * p, 0.34, 0.15, 0, 0.04); hiss("bandpass", 1050 * p, 0, 9, 0.14, 0.12); }],
		coin: ["Coin", function (p) { tone("square", 988 * p, 0, 0.13, 0.06); tone("square", 1319 * p, 0, 0.13, 0.26, 0.06); }],
		arcade: ["Arcade", function (p) { tone("square", 330 * p, 880 * p, 0.17, 0.09, 0, 0.07); tone("sine", 160 * p, 90 * p, 0.4, 0.07); }],
		laser: ["Laser", function (p) { tone("sawtooth", 1700 * p, 190 * p, 0.16, 0.17); tone("sine", 1700 * p, 190 * p, 0.24, 0.17); }],
		drum: ["Drum", function (p) { tone("sine", 175 * p, 58 * p, 0.95, 0.2, 0, 0.09); hiss("lowpass", 1400, 0, 0.6, 0.35, 0.02); }],
		snare: ["Snare", function (p) { hiss("highpass", 1500 * p, 0, 0.6, 0.5, 0.12); tone("triangle", 230 * p, 150 * p, 0.4, 0.08); }],
		clap: ["Clap", function (p) { [0, 0.011, 0.023].forEach(function (w) { hiss("bandpass", 1500 * p, 0, 1.6, 0.7, 0.012, w); }); hiss("bandpass", 1300 * p, 0, 1.2, 0.6, 0.12, 0.034); }],
		meow: ["Meow", function (p) { voice(520 * p, 720 * p, 430 * p, [[700, 1500, 900, 5], [1700, 2600, 1500, 7, 0.7]], 0.75, 0.32); }],
		quack: ["Quack", function (p) { voice(330 * p, 300 * p, 220 * p, [[900, 1250, 800, 5, 1.3], [2100, 2300, 1700, 8, 0.9]], 0.8, 0.15); }],
		woof: ["Woof", function (p) { voice(230 * p, 290 * p, 130 * p, [[450, 850, 420, 4, 1.4], [1300, 1500, 900, 6, 0.6]], 0.95, 0.15); hiss("bandpass", 700 * p, 300, 1, 0.3, 0.08); }],
		kiss: ["Kiss", function (p) { hiss("bandpass", 1300 * p, 3600 * p, 7, 0.9, 0.06); tone("sine", 700 * p, 1700 * p, 0.3, 0.035, 0.055); hiss("highpass", 3000, 0, 1, 0.35, 0.012, 0.06); }],
		zip: ["Zip", function (p) { for (var i = 0; i < 7; i++) hiss("bandpass", (1500 + i * 420) * p, 0, 5, 0.55, 0.01, i * 0.013); }]
	};
	/* tunes: each tap plays the next note (semitones above the sound's own pitch). Old songs that belong to everybody. */
	var TUNES = {
		off: ["No tune", null], up: ["Up the stairs", [0, 2, 4, 5, 7, 9, 11, 12, 11, 9, 7, 5, 4, 2]], dream: ["Dreamy", [0, 4, 7, 11, 12, 11, 7, 4, -3, 0, 4, 7, 9, 7, 4, 0]], pent: ["Sparkles", [0, 7, 4, 9, 2, 12, 7, 14, 4, 16, 9, 2]],
		twinkle: ["Twinkle Twinkle", [0, 0, 7, 7, 9, 9, 7, 5, 5, 4, 4, 2, 2, 0, 7, 7, 5, 5, 4, 4, 2, 7, 7, 5, 5, 4, 4, 2, 0, 0, 7, 7, 9, 9, 7, 5, 5, 4, 4, 2, 2, 0]],
		ode: ["Ode to Joy", [4, 4, 5, 7, 7, 5, 4, 2, 0, 0, 2, 4, 4, 2, 2, 4, 4, 5, 7, 7, 5, 4, 2, 0, 0, 2, 4, 2, 0, 0]],
		bells: ["Jingle Bells", [4, 4, 4, 4, 4, 4, 4, 7, 0, 2, 4, 5, 5, 5, 5, 5, 4, 4, 4, 4, 2, 2, 4, 2, 7, 4, 4, 4, 4, 4, 4, 4, 7, 0, 2, 4, 5, 5, 5, 5, 5, 4, 4, 4, 7, 7, 5, 2, 0]],
		frere: ["Are you sleeping", [0, 2, 4, 0, 0, 2, 4, 0, 4, 5, 7, 4, 5, 7, 7, 9, 7, 5, 4, 0, 7, 9, 7, 5, 4, 0, 0, -5, 0, 0, -5, 0]],
		elise: ["For Elise", [16, 15, 16, 15, 16, 11, 14, 12, 9, 0, 4, 9, 11, 4, 8, 11, 12, 4, 16, 15, 16, 15, 16, 11, 14, 12, 9]]
	};
	function play(id, semi, quiet) {
		if (!vol || !on() || live > 90) return; var p = Math.pow(2, (semi || 0) / 12) * (1 + (Math.random() - 0.5) * 0.012);
		if (id === "mine") { if (!mine) id = "pop"; else { var s = ac.createBufferSource(); s.buffer = mine; s.playbackRate.value = p; s.connect(out); s.start(); track(s); return; } }
		try { (S[id] || S.pop)[1](p); } catch (e) { /* a sound never stops the game */ }
	}
	var FX = {
		buy: function () { tone("triangle", 660, 0, 0.22, 0.09); tone("triangle", 990, 0, 0.22, 0.16, 0.07); }, up: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone("triangle", f, 0, 0.2, 0.18, i * 0.06); }); }, no: function () { tone("sine", 210, 150, 0.25, 0.12); },
		goal: function () { [784, 988, 1175, 1568].forEach(function (f, i) { tone("sine", f, 0, 0.2, 0.32, i * 0.08); }); }, star: function () { for (var i = 0; i < 9; i++) tone("sine", 900 + i * 190, 0, 0.13, 0.22, i * 0.035); }, party: function () { [523, 523, 523, 698, 880, 1047].forEach(function (f, i) { tone("square", f, 0, 0.08, 0.2, i * 0.11); tone("triangle", f, 0, 0.2, 0.24, i * 0.11); }); },
		count: function () { tone("triangle", 440, 0, 0.3, 0.12); }, go: function () { tone("triangle", 880, 0, 0.35, 0.35); }, end: function () { [784, 659, 523].forEach(function (f, i) { tone("triangle", f, 0, 0.25, 0.3, i * 0.13); }); }
	};
	window.MESClickSound = { list: S, tunes: TUNES, play: play, fx: function (k) { if (!vol || !on()) return; try { FX[k](); } catch (e) { /* silent */ } }, wake: on, volume: function (v) { vol = v; if (out) out.gain.value = v; },
		/* the player's own sound: raw bytes of a recording -> Promise(bool). Kept to 1.5 seconds, silence at the start cut off. */
		setMine: function (buf) { if (!buf) { mine = null; return Promise.resolve(true); } if (!on()) return Promise.resolve(false); return ac.decodeAudioData(buf.slice(0)).then(function (a) { var d = a.getChannelData(0), i = 0, top = 0, k; for (k = 0; k < d.length; k++) top = Math.max(top, Math.abs(d[k])); if (top < 0.01) return false; while (i < d.length && Math.abs(d[i]) < top * 0.12) i++; i = Math.max(0, i - 200); var n = Math.min(d.length - i, Math.floor(a.sampleRate * 1.5)), b = ac.createBuffer(1, n, a.sampleRate), o = b.getChannelData(0); for (k = 0; k < n; k++) o[k] = d[i + k] / top * 0.8 * Math.min(1, (n - k) / 800); mine = b; return true; }, function () { return false; }); }, hasMine: function () { return !!mine; } };
})();

/* MES Clicker page (mes.fm/clicker). Rules: lib.js (MESClick), drawing: art.js (MESClickArt), sounds: sound.js (MESClickSound),
   leaderboard + copies of the save: main_js/game-kit.js.
   Kept in this browser: "mes-clicker:v1" and "mes-clicker:v1b" (two save slots written in turn, each with a checksum; the newer good one
   is loaded), a third copy in IndexedDB "mes-clicker", "mes-clicker:mine" (the recorded sound). Debug: window.MESClickDebug. */
(function () {
	"use strict";
	var C = window.MESClick, A = window.MESClickArt, N = window.MESClickSound, GK = window.MESGameKit, root = document.getElementById("ck");
	if (!C || !A || !N || !GK || !root) return;
	var $ = function (id) { return document.getElementById(id); }, esc = GK.esc;
	var view = $("ck-view"), stage = $("ck-stage"), play = $("ck-play"), cv = $("ck-cv"), cx = cv.getContext("2d"), body = $("ck-body"), ov = $("ck-ov");
	var SITE = "https://mes.fm/clicker", SL = ["mes-clicker:v1", "mes-clicker:v1b"], IC = {
		on: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor"/><path d="M15.500 9a4.500 4.500 0 0 1 0 6M18.200 6.200a8.500 8.500 0 0 1 0 11.600"/></svg>',
		off: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor"/><path d="M16 9.500l5 5m0-5l-5 5"/></svg>',
		save: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linejoin="round"><path d="M4 4h12.500L20 7.500V20H4z"/><path d="M8 4v5h7V4M7.500 20v-6.500h9V20"/></svg>',
		set: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"><path d="M4 7h9m5 0h2M4 17h2m5 0h9"/><circle cx="15.500" cy="7" r="2.500"/><circle cx="8.500" cy="17" r="2.500"/></svg>' };
	var toastT; function toast(m) { var t = $("ck-toast"); (document.fullscreenElement || (view.classList.contains("mes-pfill") ? view : root)).appendChild(t); t.textContent = m; t.classList.add("tu-toast--show"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 3400); }
	function el(t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; }
	function chip(t, fn, cls) { var b = el("button", "ck-c" + (cls ? " " + cls : "")); b.type = "button"; b.innerHTML = t; b.onclick = fn; return b; }
	function plural(n, w) { return C.comma(n) + " " + w + (n === 1 ? "" : "s"); }
	function span(sec) { var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60); return h >= 48 ? plural(Math.floor(h / 24), "day") : (h ? plural(h, "hour") + (m ? " " : "") : "") + (m || !h ? plural(Math.max(1, m), "minute") : ""); }
	function setText(e, t) { if (e.__t !== t) { e.__t = t; e.textContent = t; } }

	/* ---------- the save ---------- */
	var s, look, my = [], set = { vol: 0.8, snd: 1, tune: "off", pitch: 0, calm: 0, fmt: "", amt: 1, tips: {} }, slot = 0, kept = null, lost = false, TAB = Math.random().toString(36).slice(2), idle = false;
	function text() { return C.pack({ s: s, look: look, my: my, set: set }); }
	function open(o, now) {
		s = C.clean(o && o.s, now); look = A.fix(o && o.look); my = (o && Array.isArray(o.my) ? o.my : []).slice(0, 24).map(A.fix); var q = (o && o.set) || {};
		set.vol = q.vol >= 0 && q.vol <= 1 ? +q.vol : 0.8; set.snd = q.snd === 0 ? 0 : 1; set.tune = N.tunes[q.tune] ? q.tune : "off"; set.pitch = q.pitch >= -12 && q.pitch <= 12 ? Math.round(q.pitch) : 0; set.calm = q.calm ? 1 : 0; set.fmt = /^(short|sci)$/.test(q.fmt) ? q.fmt : ""; set.amt = [1, 10, 100, -1].indexOf(q.amt) >= 0 ? q.amt : 1; set.tips = q.tips && typeof q.tips === "object" ? q.tips : {};
		N.volume(set.snd ? set.vol : 0);
	}
	function idb(fn) { try { var r = indexedDB.open("mes-clicker", 1); r.onupgradeneeded = function () { r.result.createObjectStore("k"); }; r.onsuccess = function () { try { fn(r.result); } catch (e) { /* no database */ } }; } catch (e) { /* no database */ } }
	var idbT = 0, bkT = 0, bk = null;
	function save() {
		if (!s || idle) return; s.rev++; s.t = Date.now(); var t = text(), ok = false;
		try { localStorage.setItem(SL[slot], t); ok = localStorage.getItem(SL[slot]) === t; } catch (e) { /* full or switched off */ }
		if (ok) slot = 1 - slot; else if (!lost) { lost = true; toast("This browser does not let the page keep your game. Save it to a file with the disk button."); }
		if (bk && Date.now() - bkT > 60000) { bkT = Date.now(); bk.changed(); }
		if (Date.now() - idbT > 30000) { idbT = Date.now(); idb(function (d) { d.transaction("k", "readwrite").objectStore("k").put(t, "save"); }); }
	}
	(function () {
		var now = Date.now(), best = null; SL.forEach(function (k, i) { var o = null; try { o = C.unpack(localStorage.getItem(k)); } catch (e) { /* off */ } if (o && (!best || (o.s.rev || 0) > (best.s.rev || 0))) { best = o; slot = 1 - i; } });
		open(best, now);
		if (!best) idb(function (d) { var q = d.transaction("k").objectStore("k").get("save"); q.onsuccess = function () { var o = C.unpack(q.result); if (o && s.taps < 60 && (o.s.all || 0) > s.all) { open(o, Date.now()); away(); fresh(); toast("Your game was found in the second copy and is back."); } }; });
	})();
	window.addEventListener("pagehide", save);
	/* two tabs of the game would overwrite each other: the newest one plays, the other one waits */
	try { localStorage.setItem("mes-clicker:tab", TAB); } catch (e) { /* off */ }
	window.addEventListener("storage", function (e) { if (e.key !== "mes-clicker:tab" || !e.newValue || e.newValue === TAB || idle) return; save(); idle = true; win("Your game is open in another tab", function (b) { b.appendChild(el("p", "", "It goes on there, so nothing is counted twice.")); var r = el("div", "ck-bs"); r.appendChild(chip("Play here", function () { location.reload(); }, "ck-c--go")); b.appendChild(r); }, true); });

	/* ---------- the clock ---------- */
	var last = Date.now();
	function step() {
		var now = Date.now(), dt = (now - last) / 1000; last = now; if (idle) return;
		if (dt > 95 || dt < 0) { s.t = now - Math.max(0, dt) * 1000; away(); } else { C.tick(s, dt); s.t = now; }
		starStep(dt); var g = C.checkGoals(s); if (g.length) { if (g.length > 2) news(A.STAR, g.length + " goals done!", g.map(function (x) { return x.name; }).join(", ") + ". Everything +" + g.length + "%."); else g.forEach(function (x) { news(A.STAR, x.name, x.text + " Everything +1%."); }); N.fx("goal"); if (tabNow === "goals") paint(); }
	}
	function away() { var r = C.offline(s, Date.now()); if (r.v >= 1 && C.count(s) > 0) { win("Welcome back!", function (b) { b.appendChild(el("p", "", "You were away for " + span(r.sec) + ". Your helpers made")); b.appendChild(el("div", "ck-score", esc(fmt(r.v)))); b.appendChild(el("p", "", "sprinkles" + (r.capped ? ", then they stopped for lunch after " + span(r.used) + "." : ".") + (s.perks.night ? "" : " They work at half speed while you are away."))); var q = el("div", "ck-bs"); q.appendChild(chip("Lovely", close, "ck-c--go")); b.appendChild(q); }); } last = Date.now(); }
	setInterval(function () { step(); }, 250);
	setInterval(save, 8000);
	document.addEventListener("visibilitychange", function () { if (document.hidden) save(); else { last = Math.max(last, s.t); step(); } });
	function fmt(n, small) { return C.fmt(n, set.fmt, small); }

	/* ---------- tapping ---------- */
	var W = 0, H = 0, D = 1, cxp = 0, cyp = 0, R = 100, sprites = null, sq = 0, sv = 0, down = 0, bits = [], floats = [], rings = [], rain = [], ptr = { x: 0, y: 0, a: 0, in: false, d: 0, touch: false }, note = 0, clock = 0, held = {};
	function newArt() { sprites = null; }
	function rebuild() { sprites = A.make(look, Math.min(1600, R * 2.8 * D)); play.classList.toggle("has-ptr", look.ptr !== "none"); }
	function layout() {
		var b = stage.getBoundingClientRect(), tall = b.width < 700 && b.height > b.width * 0.9; stage.classList.toggle("is-tall", tall); stage.classList.toggle("is-low", b.height < 430 || (tall && b.height < 620)); stage.classList.toggle("calm", !!set.calm);
		var w = play.clientWidth, h = play.clientHeight; if (!w || !h) return; W = w; H = h; D = Math.min(3, window.devicePixelRatio || 1); cv.width = Math.round(W * D); cv.height = Math.round(H * D);
		var top = $("ck-hud").offsetHeight + 14, bot = stage.classList.contains("is-low") ? 56 : 112; if (tall) bot = 92; R = Math.max(54, Math.min(W * 0.36, (H - top - bot) * 0.5, 270)); cxp = W / 2; cyp = top + (H - top - bot) / 2; newArt();
	}
	if (window.ResizeObserver) new ResizeObserver(function () { layout(); }).observe(play); window.addEventListener("resize", layout);
	function sound() { var t = N.tunes[set.tune][1], semi = set.pitch; if (t) { semi += t[note % t.length]; note++; } N.play(look.snd, semi); if (!s.sounds[look.snd]) s.sounds[look.snd] = 1; }
	function cols() { return look.c3 === "rain" ? A.RAIN : [look.c1, look.c2, look.c3]; }
	function burst(x, y, n, big) { if (set.calm) n = Math.min(n, 2); var c = cols(); for (var i = 0; i < n && bits.length < 260; i++) { var a = Math.random() * Math.PI * 2, v = (120 + Math.random() * 260) * (big || 1); bits.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 190, r: Math.random() * 6, vr: (Math.random() - 0.5) * 14, c: c[Math.floor(Math.random() * c.length)], k: Math.random() < 0.6 ? 0 : 1, s: 0.7 + Math.random() * 0.7, t: 0, life: 0.7 + Math.random() * 0.5 }); } }
	function floaty(x, y, t, big) { if (floats.length > 26) floats.shift(); floats.push({ x: x + (Math.random() - 0.5) * 34, y: y - 12, t: 0, s: t, b: big }); }
	function tapAt(x, y) {
		if (idle || (rush && rush.wait)) return; N.wake(); note++; note--;
		var v, txt, big = false;
		if (rush) { if (rush.g.over) return; var r = act(0); if (!r) { sv += 3; return; } v = r.v; txt = "+" + v; big = rush.g.t < rush.g.x3; }
		else { var q = C.tap(s, Math.random()); txt = "+" + fmt(q.v, true); big = q.crit; if (q.crit) { N.fx("star"); txt += "!"; } }
		sound(); sv += 9; burst(x, y, big ? 16 : 6); floaty(x, y, txt, big); if (!set.calm) rings.push({ x: x, y: y, t: 0 }); if (navigator.vibrate && ptr.touch) try { navigator.vibrate(6); } catch (e) { /* not allowed */ }
		if (!set.tips.tap && s.taps > 12) { set.tips.tap = 1; tip(); }
	}
	function onThing(x, y) { var a = x - cxp, b = y - cyp; return a * a + b * b < R * R * 1.32; }
	function pos(e) { var b = cv.getBoundingClientRect(), k = b.width / (W || 1) || 1; return [(e.clientX - b.left) / k, (e.clientY - b.top) / k]; }
	play.addEventListener("pointerdown", function (e) { if (e.target.closest("button")) return; if (e.pointerType === "mouse" && e.button !== 0) return; e.preventDefault(); play.focus({ preventScroll: true }); var p = pos(e); ptr.x = p[0]; ptr.y = p[1]; ptr.d = 1; ptr.a = 1; ptr.touch = e.pointerType !== "mouse"; if (onThing(p[0], p[1])) { held[e.pointerId] = 1; down = 1; tapAt(p[0], p[1]); } });
	function up(e) { delete held[e.pointerId]; ptr.d = 0; if (!Object.keys(held).length) down = 0; }
	window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
	play.addEventListener("pointermove", function (e) { var p = pos(e); ptr.x = p[0]; ptr.y = p[1]; if (e.pointerType === "mouse") { ptr.in = !e.target.closest("button"); ptr.touch = false; ptr.a = 1; } });
	play.addEventListener("pointerleave", function () { ptr.in = false; }); play.addEventListener("contextmenu", function (e) { e.preventDefault(); });
	["touchstart", "touchmove"].forEach(function (k) { play.addEventListener(k, function (e) { if (!e.target.closest("button")) e.preventDefault(); }, { passive: false }); });
	play.addEventListener("dblclick", function (e) { e.preventDefault(); });

	/* ---------- drawing ---------- */
	var shownN = 0, before = 0;
	function draw(dt) {
		if (!W) layout(); if (!W) return; if (!sprites) rebuild(); clock += dt; var c = cx, i, b; c.setTransform(D, 0, 0, D, 0, 0); A.background(c, look, W, H, set.calm ? 0 : clock, cxp, cyp);
		/* sprinkles made by the helpers rain down behind */
		var rt = rush ? C.rushRate(rush.g) : C.rate(s), want = set.calm || !rt ? 0 : Math.min(38, 4 + Math.log(rt + 1) * 1.9); if (rain.length < want && Math.random() < 0.4) { var q = cols(); rain.push({ x: Math.random() * W, y: -12, v: 60 + Math.random() * 90, r: Math.random() * 6, w: (Math.random() - 0.5) * 3, c: q[Math.floor(Math.random() * q.length)] }); }
		for (i = rain.length - 1; i >= 0; i--) { b = rain[i]; b.y += b.v * dt; b.r += b.w * dt; if (b.y > H + 14) { rain.splice(i, 1); continue; } sprinkle(c, b.x, b.y, b.r, b.c, 0.95, 0.75); }
		/* the thing itself: a spring, so it squashes and wobbles */
		sv += (-420 * sq - 17 * sv) * dt + (down && !sprites.key ? 26 * dt : 0); sq += sv * dt * 3.2; sq = Math.max(-0.5, Math.min(1.3, sq)); var idleK = set.calm ? 0 : Math.sin(clock * 1.7) * 0.012, k = R / 100, press = sprites.key ? Math.min(1, Math.max(0, down * 0.85 + sq * 0.5)) : Math.max(0, sq), S = R * 2.8;
		if (press === 0 && sprites.key) press = 0;
		var bu = rush ? rush.g.t < rush.g.x3 : s.buff.length > 0; if (bu) { var g = c.createRadialGradient(cxp, cyp, R * 0.7, cxp, cyp, R * 1.75); g.addColorStop(0, "rgba(255,230,120," + (0.75 + 0.2 * Math.sin(clock * 7)) + ")"); g.addColorStop(1, "rgba(255,230,120,0)"); c.fillStyle = g; c.beginPath(); c.arc(cxp, cyp, R * 1.75, 0, 7); c.fill(); }
		c.save(); c.translate(cxp, cyp); if (sprites.base) { c.save(); c.scale(1 + idleK * 0.5 + sq * 0.015, 1 + idleK * 0.5 - sq * 0.015); c.drawImage(sprites.base, -S / 2, -S / 2, S, S); c.restore(); c.translate(0, press * 13 * k); c.scale(1 - press * 0.012, 1 - press * 0.02); } else { c.rotate(set.calm ? 0 : Math.sin(clock * 0.9) * 0.02); c.scale(1 + sq * 0.07 + idleK, 1 - sq * 0.1 + idleK); }
		c.drawImage(sprites.cap, -S / 2, -S / 2, S, S); var dx = ptr.x - cxp, dy = ptr.y - cyp, l = Math.sqrt(dx * dx + dy * dy) || 1, f = sprites.f, lk = ptr.a > 0.1 ? Math.min(1, l / 140) : 0; c.scale(k, k); A.face(c, look.face, f[0], f[1], f[2], { t: clock, p: Math.max(down * 0.6, sq), lx: dx / l * lk, ly: dy / l * lk }); c.restore();
		for (i = rings.length - 1; i >= 0; i--) { b = rings[i]; b.t += dt * 2.6; if (b.t > 1) { rings.splice(i, 1); continue; } c.strokeStyle = "rgba(255,255,255," + (0.85 * (1 - b.t)) + ")"; c.lineWidth = 5 * (1 - b.t) + 0.5; c.beginPath(); c.arc(b.x, b.y, 12 + 58 * b.t, 0, 7); c.stroke(); }
		for (i = bits.length - 1; i >= 0; i--) { b = bits[i]; b.t += dt; if (b.t > b.life) { bits.splice(i, 1); continue; } b.vy += 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt; var al = Math.min(1, (b.life - b.t) * 4); if (b.k) { c.globalAlpha = al; c.fillStyle = b.c; c.beginPath(); c.arc(b.x, b.y, 3.6 * b.s, 0, 7); c.fill(); c.globalAlpha = 1; } else sprinkle(c, b.x, b.y, b.r, b.c, b.s * 1.1, al); }
		c.textAlign = "center"; c.lineJoin = "round"; for (i = floats.length - 1; i >= 0; i--) { b = floats[i]; b.t += dt; if (b.t > 1.05) { floats.splice(i, 1); continue; } var y = b.y - 92 * (1 - Math.pow(1 - b.t / 1.05, 2)); c.globalAlpha = Math.min(1, (1.05 - b.t) * 3); c.font = "800 " + (b.b ? 34 : 23) * (0.8 + Math.min(0.2, b.t * 2)) + "px system-ui,-apple-system,'Segoe UI',sans-serif"; c.lineWidth = 5; c.strokeStyle = "rgba(45,15,55,.82)"; c.strokeText(b.s, b.x, y); c.fillStyle = b.b ? "#ffe066" : "#ffffff"; c.fillText(b.s, b.x, y); c.globalAlpha = 1; }
		if (ptr.touch || !ptr.in) ptr.a = Math.max(0, ptr.a - dt * (ptr.d ? 0 : 2.8)); if (ptr.a > 0) A.pointer(c, look.ptr, ptr.x, ptr.y, Math.max(0.85, Math.min(1.25, R / 130)), look.pc, Math.min(1, ptr.a * 1.6), ptr.d);
	}
	function sprinkle(c, x, y, r, col, k, a) { c.save(); c.globalAlpha = a; c.translate(x, y); c.rotate(r); c.scale(k, k); c.fillStyle = A.dk(col, 0.25); c.beginPath(); c.roundRect(-7, -1.6, 14, 5, 2.5); c.fill(); c.fillStyle = col; c.beginPath(); c.roundRect(-7, -2.8, 14, 5, 2.5); c.fill(); c.restore(); }
	var lastF = 0, slowT = 0;
	function loop(t) { requestAnimationFrame(loop); var dt = Math.min(0.05, (t - lastF) / 1000 || 0); lastF = t; if (root.offsetParent === null || $("ck-p-play").hidden) return; frame(dt); }
	function frame(dt) { if (rush) rushStep(); draw(dt); hud(dt); slowT += dt; if (slowT > 0.2) { slowT = 0; slow(); } }
	function hud(dt) {
		if (rush) { setText($("ck-n"), C.fmt(C.rushScore(rush.g))); setText($("ck-u"), "made so far"); setText($("ck-r"), C.fmt(Math.floor(rush.g.m / 1000)) + " to spend · " + C.fmt(C.rushRate(rush.g)) + " a second"); return; }
		if (Math.abs(s.n - shownN) > Math.max(1, s.n) * 0.5) shownN = s.n; shownN += (s.n - shownN) * Math.min(1, dt * 14); setText($("ck-n"), fmt(shownN + 0.001)); setText($("ck-u"), Math.floor(shownN) === 1 ? "sprinkle" : "sprinkles"); setText($("ck-r"), fmt(C.rate(s), true) + " a second");
		var co = $("ck-combo"); co.classList.toggle("on", s.combo > 0.04); co.style.setProperty("--v", s.combo.toFixed(3)); setText(co.lastChild, "×" + C.comboX(s).toFixed(1));
	}

	/* ---------- lucky stars ---------- */
	var star = { wait: 25 + Math.random() * 20, on: 0, x: 0, y: 0, vx: 0 };
	$("ck-star").innerHTML = A.STAR;
	function starStep(dt) {
		if (rush) return; if (star.on > 0) { star.on -= dt; star.x += star.vx * dt; if (star.x < 0.12 || star.x > 0.88) star.vx *= -1; place(star.x, star.y + Math.sin(star.on * 1.4) * 0.03); if (star.on <= 0) starHide(); return; }
		if (s.taps < 20) return; star.wait -= Math.min(dt, 5); if (star.wait <= 0 && !document.hidden) { star.on = C.starStay(s); star.x = 0.18 + Math.random() * 0.64; star.y = 0.36 + Math.random() * 0.3; star.vx = (Math.random() < 0.5 ? -1 : 1) * (0.02 + Math.random() * 0.02); place(star.x, star.y); $("ck-star").hidden = false; }
	}
	function place(x, y) { var e = $("ck-star"); e.style.left = x * 100 + "%"; e.style.top = y * 100 + "%"; }
	function starHide() { star.on = 0; star.wait = C.starWait(s, Math.random()); $("ck-star").hidden = true; }
	function catchStar() {
		if ($("ck-star").hidden) return; var x = parseFloat($("ck-star").style.left) / 100 * W, y = parseFloat($("ck-star").style.top) / 100 * H; burst(x, y, 34, 1.4); N.fx("star");
		if (rush) { var r = act(8); $("ck-star").hidden = true; if (r) floaty(x, y, r.k === 0 ? "×3 for 5 seconds!" : "+" + C.fmt(r.v), true); return; }
		var q = C.star(s, Math.random()); starHide(); news(A.STAR, q.text.split(/[!:]/)[0] + "!", q.text.replace(/^[^!:]*[!:]\s*/, "")); if (q.v) floaty(x, y, "+" + fmt(q.v), true); slow();
	}
	$("ck-star").addEventListener("pointerdown", function (e) { e.preventDefault(); e.stopPropagation(); catchStar(); }); $("ck-star").addEventListener("click", function (e) { e.stopPropagation(); catchStar(); });

	/* ---------- messages ---------- */
	function news(ic, a, b) { var d = el("div", "", ic + "<span><b>" + esc(a) + "</b>" + esc(b || "") + "</span>"), n = $("ck-news"); n.appendChild(d); while (n.children.length > 3) n.firstChild.remove(); setTimeout(function () { d.remove(); }, 4600); }
	function tip() { var t = $("ck-tip"), m = ""; if (!rush && !set.tips.tap) m = s.taps ? "" : "Tap it!"; else if (!rush && !set.tips.buy && s.own[0] === 0 && s.n >= C.cost(s, 0, 1)) m = "Hire a Helping Hand in the shop"; t.hidden = !m; setText(t, m); }

	/* ---------- windows on the stage ---------- */
	var onClose = null, stuck = false;
	function win(title, fill, noX, done) { if (onClose) { var f = onClose; onClose = null; f(); } ov.innerHTML = ""; var w = el("div", "ck-win"); w.setAttribute("role", "dialog"); w.setAttribute("aria-label", title); w.appendChild(el("h3", "", esc(title))); if (!noX) { var x = el("button", "ck-x", "✕"); x.type = "button"; x.setAttribute("aria-label", "Close"); x.onclick = close; w.appendChild(x); } fill(w); ov.appendChild(w); ov.hidden = false; ov.scrollTop = 0; stuck = !!noX; onClose = done || null; var b = w.querySelector(".ck-c--go") || w.querySelector("button"); if (b) b.focus({ preventScroll: true }); }
	function close() { if (stuck && idle) return; var f = onClose; onClose = null; if (f) f(); ov.hidden = true; ov.innerHTML = ""; play.focus({ preventScroll: true }); }
	ov.addEventListener("pointerdown", function (e) { if (e.target === ov && !stuck) close(); });

	/* ---------- the panel ---------- */
	var TABS = [["shop", "Helpers"], ["style", "Style"], ["goals", "Goals"], ["party", "Party"]], tabNow = "shop", sub = "looks", paintCol = "c1", rows = {};
	(function () { var b = $("ck-ptabs"); TABS.forEach(function (t) { var e = el("button", "ck-pt", esc(t[1])); e.type = "button"; e.setAttribute("role", "tab"); e.__k = t[0]; e.onclick = function () { tab(t[0]); }; b.appendChild(e); }); b.addEventListener("keydown", function (e) { var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!d) return; e.preventDefault(); e.stopPropagation(); var i = TABS.map(function (t) { return t[0]; }).indexOf(tabNow); tab(TABS[(i + d + TABS.length) % TABS.length][0]); b.children[(i + d + TABS.length) % TABS.length].focus(); }); })();
	function tab(k) { if (rush) return; tabNow = k; body.scrollTop = 0; paint(); }
	function badge(e, n) { var b = e.querySelector("em"); if (!n) { if (b) b.remove(); return; } if (!b) { b = el("em"); e.appendChild(b); } setText(b, n > 99 ? "99+" : String(n)); }
	function paint() { [].forEach.call($("ck-ptabs").children, function (e) { e.setAttribute("aria-selected", e.__k === tabNow); e.tabIndex = e.__k === tabNow ? 0 : -1; }); $("ck-ptabs").hidden = !!rush; var y = body.scrollTop; body.innerHTML = ""; rows = {}; if (rush) rushShop(); else ({ shop: shop, style: style, goals: goals, party: partyTab })[tabNow](); body.scrollTop = y; slow(); }
	function fresh() { layout(); newArt(); paint(); quick(); tip(); }

	function amount(i) { return set.amt < 0 ? Math.max(1, C.canBuy(s, i)) : set.amt; }
	function shown() { var m = -1; s.own.forEach(function (n, i) { if (n) m = i; }); return Math.min(C.HELPERS.length, Math.max(2, m + 3)); }
	function shop() {
		var a = el("div", "ck-amt"); a.appendChild(el("span", "", "Buy at a time")); [1, 10, 100, -1].forEach(function (n) { var b = chip(n < 0 ? "Max" : String(n), function () { set.amt = n; [].forEach.call(a.querySelectorAll("button"), function (x) { x.setAttribute("aria-pressed", x === b); }); slow(); }); b.setAttribute("aria-pressed", set.amt === n); a.appendChild(b); }); body.appendChild(a);
		rows.ups = el("div", "ck-ups"); rows.upKey = ""; body.appendChild(rows.ups); rows.list = el("div"); rows.h = []; body.appendChild(rows.list);
	}
	function upIcon(u) { return u.kind === "helper" ? A.HI[C.HELPERS[u.h].id] : u.kind === "luck" ? A.STAR : u.kind === "all" ? A.GOLD : A.HI.hand; }
	function shopSlow() {
		var u = C.ups(s).slice(0, 6), key = u.map(function (x) { return x.id; }).join(); if (key !== rows.upKey) { rows.upKey = key; rows.ups.innerHTML = ""; rows.u = u.map(function (x) { var b = el("button", "ck-up", upIcon(x) + "<b>" + esc(x.name) + "</b><small>" + esc(x.text) + " <strong></strong></small>"); b.type = "button"; b.onclick = function () { if (C.buyUp(s, x.id)) { N.fx("up"); burst(cxp, cyp - R * 0.4, 20); slow(); } else { N.fx("no"); toast("That costs " + fmt(x.cost) + " sprinkles. You have " + fmt(s.n) + "."); } }; rows.ups.appendChild(b); return [b, x, b.querySelector("strong")]; }); }
		(rows.u || []).forEach(function (r) { r[0].classList.toggle("can", s.n >= r[1].cost); setText(r[2], fmt(r[1].cost)); });
		var n = shown(); while (rows.h.length < n) (function (i) { var h = C.HELPERS[i], b = el("button", "ck-row", "<span>" + A.HI[h.id] + "</span><span><b></b><small></small><strong></strong></span><i class=\"own\"></i>"); b.type = "button"; b.onclick = function () { hire(i); }; rows.list.appendChild(b); rows.h.push({ b: b, n: b.querySelector("b"), d: b.querySelector("small"), p: b.querySelector("strong"), o: b.querySelector(".own") }); })(rows.h.length);
		rows.h.forEach(function (r, i) { var h = C.HELPERS[i], q = amount(i), c = C.cost(s, i, q), known = s.own[i] > 0 || i < 2 || s.own[i - 1] > 0 || s.all >= h.cost / 3; r.b.classList.toggle("dark", !known); r.b.classList.toggle("can", s.n >= c); r.b.style.setProperty("--p", Math.min(1, s.n / c).toFixed(3)); setText(r.n, known ? h.name : "???"); setText(r.d, !known ? "Keep going to meet this one." : s.own[i] ? "Each makes " + fmt(C.each(s, i) * C.mult(s), true) + " a second" : h.desc); setText(r.p, fmt(c) + (q > 1 ? " for " + C.comma(q) : "")); setText(r.o, s.own[i] ? C.comma(s.own[i]) : ""); });
	}
	function hire(i) { if (i >= shown()) return; var q = amount(i); if (C.buy(s, i, q)) { N.fx("buy"); set.tips.buy = 1; tip(); team(); slow(); if (rows.h && rows.h[i] && !set.calm && rows.h[i].b.animate) rows.h[i].b.animate([{ transform: "scale(1)" }, { transform: "scale(1.02)" }, { transform: "scale(1)" }], 160); } else { N.fx("no"); toast("That costs " + fmt(C.cost(s, i, q)) + " sprinkles. You have " + fmt(s.n) + "."); } }
	function team() { var t = $("ck-team"), k = s.own.map(function (n) { return n ? 1 : 0; }).join(""); if (t.__k === k) return; t.__k = k; t.innerHTML = ""; C.HELPERS.forEach(function (h, i) { if (s.own[i]) { var e = el("span", "", A.HI[h.id]); e.style.animationDelay = (i * 0.37 % 1.6) + "s"; t.appendChild(e); } }); }
	function slow() {
		if (rush) { if (rows.r) rushSlow(); return; } team(); tip(); if (tabNow === "shop" && rows.h) shopSlow(); else if (tabNow === "party" && rows.party) rows.party(); else if (tabNow === "goals" && rows.goals) rows.goals();
		var p = $("ck-ptabs").children, up = C.ups(s).filter(function (u) { return u.cost <= s.n; }).length; badge(p[0], tabNow === "shop" ? 0 : up); badge(p[3], C.partyGain(s) > Math.max(2, s.gold * 0.3) || C.PERKS.some(function (q) { return !s.perks[q.id] && s.gold >= q.cost; }) ? "!" : 0);
		var bf = s.buff.map(function (b) { return '<i class="' + (b.k === "tap" ? "t" : "") + '">' + (b.k === "tap" ? "Taps ×20" : "Everything ×5") + " · " + Math.ceil(b.t) + "s</i>"; }).join(""), e = $("ck-buffs"); if (e.__h !== bf) { e.__h = bf; e.innerHTML = bf; }
	}

	/* ---- style: the look and the sound ---- */
	var SUBS = [["looks", "Ready-made"], ["shape", "Shape"], ["color", "Colours"], ["top", "Topping"], ["face", "Face"], ["sound", "Sound"], ["ptr", "Pointer"], ["bg", "Background"]];
	function change(fn, quiet) { fn(look); look = A.fix(look); s.looks++; newArt(); if (!quiet) paint(); }
	function opt(cls, name, on, fn, cv) { var b = el("button", "ck-o" + (cls ? " " + cls : "")); b.type = "button"; if (cv) b.appendChild(cv); b.appendChild(document.createTextNode(name)); b.setAttribute("aria-pressed", !!on); b.onclick = fn; return b; }
	function w(o) { return Object.assign({}, look, o); }
	function style() {
		var t = el("div", "ck-subt"); SUBS.forEach(function (q) { var b = chip(q[1], function () { sub = q[0]; body.scrollTop = 0; paint(); }); b.setAttribute("aria-pressed", sub === q[0]); t.appendChild(b); }); body.appendChild(t); var P = 62 * Math.min(2, D), g = el("div", "ck-grid"), l;
		if (sub === "looks") {
			l = el("div", "ck-line"); l.appendChild(chip("🎲 Surprise me", surprise, "ck-c--go")); l.appendChild(chip("♡ Keep this look", function () { if (my.length >= 24) return toast("You can keep 24 looks. Remove one first."); my.unshift(A.fix(w({ n: "Mine " + (my.length + 1) }))); save(); paint(); toast("Kept."); })); body.appendChild(l);
			if (my.length) { body.appendChild(el("span", "ck-lab", "My looks")); my.forEach(function (o, i) { g.appendChild(opt("", o.n, same(o), function () { change(function () { look = A.fix(o); }); }, A.thumb(o, P))); g.lastChild.oncontextmenu = null; }); body.appendChild(g); if (my.some(same)) { l = el("div", "ck-line"); l.appendChild(chip("Remove this one from My looks", function () { my = my.filter(function (o) { return !same(o); }); save(); paint(); })); body.appendChild(l); } g = el("div", "ck-grid"); body.appendChild(el("span", "ck-lab", "Ready-made")); }
			A.LOOKS.forEach(function (o) { g.appendChild(opt("", o.n, same(o), function () { change(function () { look = A.fix(o); }); try1(); }, A.thumb(o, P))); }); body.appendChild(g);
		} else if (sub === "shape") {
			[["treat", "Treats"], ["clicker", "Clickers"]].forEach(function (k) { body.appendChild(el("span", "ck-lab", k[1])); g = el("div", "ck-grid"); Object.keys(A.S).forEach(function (id) { var d = A.S[id]; if (d.grp !== k[0]) return; g.appendChild(opt("", d.name, look.sh === id, function () { change(function (L) { L.sh = id; }); }, A.thumb(w({ sh: id }), P))); }); body.appendChild(g); });
			body.appendChild(el("span", "ck-lab", "Made of")); g = el("div", "ck-grid"); Object.keys(A.FIN).forEach(function (id) { g.appendChild(opt("", A.FIN[id], look.fi === id, function () { change(function (L) { L.fi = id; }); }, A.thumb(w({ fi: id }), P))); }); body.appendChild(g);
			if (/^(key|kheart|arcade|popit)$/.test(look.sh)) { body.appendChild(el("span", "ck-lab", "Letters on it (up to 4)")); l = el("div", "ck-line"); var i = el("input", "tu-input"); i.value = look.tx; i.maxLength = 8; i.placeholder = "A, HI, ♥ …"; i.setAttribute("aria-label", "Letters on the clicker"); i.oninput = function () { change(function (L) { L.tx = i.value; if (i.value) L.face = "none"; }, true); }; l.appendChild(i); body.appendChild(l); }
		} else if (sub === "color") {
			var names = [["c1", "Main colour"], ["c2", A.S[look.sh].grp === "clicker" ? "Base" : "Second colour"], ["c3", "Topping and letters"]]; l = el("div", "ck-subt"); names.forEach(function (q) { var b = chip('<span style="display:inline-block;width:16px;height:16px;border-radius:5px;vertical-align:-3px;margin-right:6px;border:1px solid rgba(128,128,128,.6);background:' + (look[q[0]] === "rain" ? "conic-gradient(#ff5d8f,#ffd23f,#3bceac,#4d9de0,#ff5d8f)" : look[q[0]]) + '"></span>' + q[1], function () { paintCol = q[0]; paint(); }); b.setAttribute("aria-pressed", paintCol === q[0]); l.appendChild(b); }); body.appendChild(l); swatches(paintCol, paintCol === "c3");
			l = el("div", "ck-line"); l.appendChild(chip("🎲 Mix the colours", function () { change(function (L) { var a = pal(); L.c1 = a[0]; L.c2 = a[1]; L.c3 = Math.random() < 0.35 ? "rain" : a[2]; }); })); l.appendChild(chip("Standard colours", function () { change(function (L) { var c = A.S[L.sh].c; L.c1 = c[0]; L.c2 = c[1]; L.c3 = c[2]; }); })); body.appendChild(l);
		} else if (sub === "top") { Object.keys(A.TOPS).forEach(function (id) { g.appendChild(opt("", A.TOPS[id], look.top === id, function () { change(function (L) { L.top = id; }); }, A.thumb(w({ top: id }), P))); }); body.appendChild(g); body.appendChild(el("span", "ck-lab", "Topping colour")); swatches("c3", true); }
		else if (sub === "face") { Object.keys(A.FACES).forEach(function (id) { g.appendChild(opt("", A.FACES[id], look.face === id, function () { change(function (L) { L.face = id; }); }, A.thumb(w({ face: id }), P))); }); body.appendChild(g); }
		else if (sub === "ptr") { Object.keys(A.PTR).forEach(function (id) { var v = document.createElement("canvas"); v.width = v.height = P; var c = v.getContext("2d"); c.scale(P / 62, P / 62); A.pointer(c, id, id === "hand" ? 24 : id === "fish" ? 12 : 31, id === "paw" ? 5 : 8, 0.72, look.pc, 1, 0); g.appendChild(opt("", A.PTR[id], look.ptr === id, function () { change(function (L) { L.ptr = id; }); }, v)); }); body.appendChild(g); body.appendChild(el("span", "ck-lab", "Pointer colour")); swatches("pc"); }
		else if (sub === "bg") { g.className = "ck-grid w"; Object.keys(A.BGS).forEach(function (id) { var v = document.createElement("canvas"); v.width = 232; v.height = 116; A.background(v.getContext("2d"), w({ bg: id }), 232, 116, 3, 116, 62); g.appendChild(opt("bg", A.BGS[id], look.bg === id, function () { change(function (L) { L.bg = id; }); }, v)); }); body.appendChild(g); body.appendChild(el("span", "ck-lab", "Top colour")); swatches("b1"); body.appendChild(el("span", "ck-lab", "Bottom colour")); swatches("b2"); }
		else sounds(g);
	}
	function same(o) { return ["sh", "c1", "c2", "c3", "top", "face", "fi", "tx", "bg", "b1", "b2"].every(function (k) { return o[k] === look[k]; }); }
	function pal() { function hsl(h, sa, l) { h = (h % 360 + 360) % 360; var a = sa * Math.min(l, 1 - l), f = function (n) { var k = (n + h / 30) % 12, v = Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); return (v < 16 ? "0" : "") + v.toString(16); }; return "#" + f(0) + f(8) + f(4); } var h = Math.random() * 360, d = [30, 60, 120, 180, 210][Math.floor(Math.random() * 5)]; return [hsl(h, 0.85, 0.66), hsl(h + d, 0.85, 0.8), hsl(h + d * 2, 0.8, 0.52), hsl(h + 180, 0.75, 0.88), hsl(h + 150, 0.7, 0.72), hsl(h + 60, 0.85, 0.6)]; }
	function any(o) { var k = Object.keys(o); return k[Math.floor(Math.random() * k.length)]; }
	function surprise() { change(function (L) { var a = pal(); L.sh = any(A.S); L.top = Math.random() < 0.3 ? "none" : any(A.TOPS); L.face = Math.random() < 0.25 ? "none" : any(A.FACES); L.fi = any(A.FIN); L.bg = any(A.BGS); L.ptr = any(A.PTR); L.snd = any(N.list); L.tx = ""; L.c1 = a[0]; L.c2 = a[1]; L.c3 = Math.random() < 0.4 ? "rain" : a[2]; L.b1 = a[3]; L.b2 = a[4]; L.pc = a[5]; }); burst(cxp, cyp, 30, 1.3); try1(); }
	function try1() { note = 0; N.play(look.snd, set.pitch); }
	function swatches(k, rain) { var g = el("div", "ck-sws"); function one(c) { var b = el("button", "ck-sw" + (c === "rain" ? " rain" : "")); b.type = "button"; if (c !== "rain") b.style.background = c; b.setAttribute("aria-label", c === "rain" ? "Rainbow" : "Colour " + c); b.title = c === "rain" ? "Rainbow" : c; b.setAttribute("aria-pressed", look[k] === c); b.onclick = function () { change(function (L) { L[k] = c; }); }; g.appendChild(b); } if (rain) one("rain"); A.COLS.forEach(one); var p = el("label", "ck-pick", "+"); p.title = "Any colour"; var i = el("input"); i.type = "color"; i.setAttribute("aria-label", "Any colour"); i.value = look[k] === "rain" ? "#ff5d8f" : look[k]; i.oninput = function () { change(function (L) { L[k] = i.value; }, true); }; i.onchange = function () { paint(); }; p.appendChild(i); g.appendChild(p); body.appendChild(g); }
	var rec = null;
	function sounds(g) {
		g.className = "ck-grid"; Object.keys(N.list).concat(N.hasMine() ? ["mine"] : []).forEach(function (id) { g.appendChild(opt("", id === "mine" ? "★ Mine" : N.list[id][0], look.snd === id, function () { change(function (L) { L.snd = id; }); s.sounds[id] = 1; try1(); })); }); body.appendChild(g);
		body.appendChild(el("span", "ck-lab", "Play a tune while you tap")); g = el("div", "ck-subt"); Object.keys(N.tunes).forEach(function (id) { var b = chip(N.tunes[id][0], function () { set.tune = id; note = 0; paint(); if (id !== "off" && !/^(bell|marimba|harp|piano|flute|bubble|pop|drop|meow|coin|mine)$/.test(look.snd)) toast("Tunes sound best with a musical sound, such as Harp, Marimba or Little bell."); }); b.setAttribute("aria-pressed", set.tune === id); g.appendChild(b); }); body.appendChild(g);
		var l = el("div", "ck-line", "<span class=\"ck-lab\" style=\"flex:0 0 5em;margin:0\">Pitch</span>"), i = el("input"); i.type = "range"; i.min = -12; i.max = 12; i.step = 1; i.value = set.pitch; i.setAttribute("aria-label", "Pitch"); i.oninput = function () { set.pitch = +i.value; try1(); }; l.appendChild(i); body.appendChild(l);
		l = el("div", "ck-line", "<span class=\"ck-lab\" style=\"flex:0 0 5em;margin:0\">Volume</span>"); var v = el("input"); v.type = "range"; v.min = 0; v.max = 1; v.step = 0.05; v.value = set.snd ? set.vol : 0; v.setAttribute("aria-label", "Volume"); v.oninput = function () { set.vol = +v.value; set.snd = set.vol > 0 ? 1 : 0; N.volume(set.vol); quick(); }; v.onchange = try1; l.appendChild(v); body.appendChild(l);
		if (navigator.mediaDevices && window.MediaRecorder) { body.appendChild(el("span", "ck-lab", "Your own sound")); l = el("div", "ck-line"); var b = chip(rec ? "■ Stop" : "● Record (1.5 seconds)", record, rec ? "ck-c--go" : ""); l.appendChild(b); if (N.hasMine()) l.appendChild(chip("Delete it", function () { N.setMine(null); try { localStorage.removeItem("mes-clicker:mine"); } catch (e) { /* off */ } if (look.snd === "mine") look.snd = "pop"; paint(); })); body.appendChild(l); body.appendChild(el("p", "ck-sub", "Pop your lips, click a pen, say \"boop\". The recording stays in this browser and is never sent anywhere.")); }
	}
	function record() {
		if (rec) { try { rec.stop(); } catch (e) { /* stopped */ } return; }
		navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } }).then(function (st) { var ch = []; rec = new MediaRecorder(st); rec.ondataavailable = function (e) { if (e.data.size) ch.push(e.data); }; rec.onstop = function () { var b = new Blob(ch, { type: rec.mimeType }); rec = null; st.getTracks().forEach(function (t) { t.stop(); }); b.arrayBuffer().then(function (buf) { return N.setMine(buf).then(function (ok) { if (!ok) { toast("Nothing was heard. Try again, a little louder."); paint(); return; } var f = new FileReader(); f.onload = function () { try { localStorage.setItem("mes-clicker:mine", f.result); } catch (e) { /* full: works until the page closes */ } }; f.readAsDataURL(b); change(function (L) { L.snd = "mine"; }); try1(); }); }); }; rec.start(); paint(); setTimeout(function () { if (rec) try { rec.stop(); } catch (e) { /* stopped */ } }, 1900); }, function () { toast("The microphone is not allowed here."); });
	}

	/* ---- goals and party ---- */
	function goals() {
		var head = el("p", "ck-sub"); body.appendChild(head); var L = C.GOALS.slice(), n = C.goalsDone(s); L.sort(function (a, b) { var x = s.goals[a.id] ? 2 : 0, y = s.goals[b.id] ? 2 : 0; return x !== y ? x - y : x ? 0 : b.f(s) / b.to - a.f(s) / a.to; });
		var it = L.map(function (g) { var d = !!s.goals[g.id], e = el("div", "ck-goal" + (d ? " done" : ""), A.STAR + "<div><b>" + esc(g.name) + "</b><small>" + esc(g.text) + "</small></div><span></span>" + (d ? "" : "<u></u>")); body.appendChild(e); return [e, g, e.querySelector("span"), d]; }); setText(head, n + " of " + C.GOALS.length + " done: everything makes " + n + "% more.");
		rows.goals = function () { it.forEach(function (r) { if (r[3]) return setText(r[2], "Done"); var v = r[1].f(s); setText(r[2], r[1].to > 1 ? fmt(Math.min(v, r[1].to)) + " / " + fmt(r[1].to) : ""); r[0].style.setProperty("--p", Math.min(1, v / r[1].to).toFixed(3)); }); };
	}
	function partyTab() {
		var b = el("div", "ck-big", A.GOLD + '<h3>Big party</h3><p>Everybody celebrates, and you start again with no sprinkles, helpers or upgrades. You keep your goals and your style, and you get golden sprinkles: each one makes everything ' + (s.perks.gold ? 3 : 2) + '% better for good.</p><p>You have <b class="ck-goldn" data-g></b>.</p><p data-w></p>'), go = chip("", function () { ask(); }, "ck-c--go"); b.appendChild(go); body.appendChild(b); body.appendChild(el("span", "ck-lab", "Party shop: yours for good"));
		var ps = C.PERKS.map(function (p) { var e = el("button", "ck-row", "<span>" + A.GOLD + "</span><span><b>" + esc(p.name) + "</b><small>" + esc(p.text) + "</small><strong></strong></span>"); e.type = "button"; e.onclick = function () { if (s.perks[p.id]) return; if (C.buyPerk(s, p.id)) { N.fx("up"); paint(); save(); } else { N.fx("no"); toast("That costs " + p.cost + " golden sprinkles. You have " + C.comma(s.gold) + "."); } }; body.appendChild(e); return [e, p, e.querySelector("strong")]; });
		body.appendChild(el("span", "ck-lab", "Your numbers")); var st = el("div", "ck-stat"); body.appendChild(st);
		rows.party = function () {
			var g = C.partyGain(s); setText(b.querySelector("[data-g]"), plural(s.gold, "golden sprinkle")); setText(b.querySelector("[data-w]"), g ? "A party now gives " + plural(g, "golden sprinkle") + ". The next one comes at " + fmt(C.nextGold(s)) + " sprinkles made in all." : "The first one comes at " + fmt(C.nextGold(s)) + " sprinkles made in all. You are at " + fmt(s.all) + "."); setText(go, g ? "Throw a party: +" + C.comma(g) : "Not yet"); go.disabled = !g;
			ps.forEach(function (r) { var own = !!s.perks[r[1].id]; r[0].classList.toggle("can", own || s.gold >= r[1].cost); setText(r[2], own ? "✓ Yours" : plural(r[1].cost, "golden sprinkle")); });
			var h = [["Sprinkles in all", fmt(s.all)], ["Since the last party", fmt(s.run)], ["Taps", C.comma(s.taps)], ["One tap makes", fmt(C.tapValue(s), true)], ["Helpers", C.comma(C.count(s))], ["Lucky stars", C.comma(s.stars)], ["Parties", C.comma(s.parties)], ["Best Rush", C.comma(s.rush)], ["Time played", span(s.play)]].map(function (r) { return "<span>" + r[0] + "</span><b>" + esc(r[1]) + "</b>"; }).join(""); if (st.__h !== h) { st.__h = h; st.innerHTML = h; }
		};
	}
	function ask() { var g = C.partyGain(s); if (!g) return; win("Throw the party?", function (b) { b.appendChild(el("p", "", "You get <b>" + plural(g, "golden sprinkle") + "</b>. Your " + fmt(s.n) + " sprinkles, " + plural(C.count(s), "helper") + " and all upgrades start again from nothing.")); var r = el("div", "ck-bs"); r.appendChild(chip("Party!", function () { C.party(s); close(); N.fx("party"); for (var i = 0; i < 5; i++) burst(W * (0.2 + 0.15 * i), H * 0.4, 30, 1.7); news(A.GOLD, "What a party!", "+" + plural(g, "golden sprinkle")); shownN = 0; save(); tab("party"); }, "ck-c--go")); r.appendChild(chip("Not now", close)); b.appendChild(r); }); }

	/* ---------- buttons on the picture ---------- */
	function quick() { $("ck-snd").innerHTML = set.snd ? IC.on : IC.off; $("ck-snd").setAttribute("aria-pressed", !!set.snd); $("ck-safe").innerHTML = IC.save; $("ck-set").innerHTML = IC.set; }
	function mute() { set.snd = set.snd ? 0 : 1; if (set.snd && !set.vol) set.vol = 0.8; N.volume(set.snd ? set.vol : 0); quick(); if (set.snd) try1(); }
	$("ck-snd").onclick = mute; $("ck-rushb").onclick = function () { rushMenu(); };
	var park = el("div"); park.hidden = true; root.appendChild(park);
	$("ck-safe").onclick = function () {
		save(); win("Keep your game safe", function (b) {
			b.appendChild(el("p", "", lost ? "This browser is not keeping the game by itself, so please use one of these." : "The game is saved in this browser by itself. To keep it if the browser is cleared, or to go on with it on another device, use one of these.")); if (!park.firstChild) { var box = el("div"); park.appendChild(box); bk = GK.backup(box, { app: "clicker", name: "MES Clicker", folder: "Clicker", file: "my-clicker", ext: "mesclick", code: 1, toast: toast, text: function () { save(); return text(); }, restore: restore }); } b.appendChild(park.firstChild);
			b.appendChild(el("p", "", "")); var r = el("div", "ck-bs"); r.appendChild(chip("Start all over", function () { win("Delete this game?", function (d) { d.appendChild(el("p", "", "Everything goes back to zero, your golden sprinkles and goals too. Your looks stay. This cannot be undone.")); var q = el("div", "ck-bs"); q.appendChild(chip("Keep my game", close, "ck-c--go")); q.appendChild(chip("Delete it", function () { var rv = s.rev; s = C.fresh(Date.now()); s.rev = rv; set.tips = {}; shownN = 0; save(); close(); fresh(); })); d.appendChild(q); }); })); b.appendChild(r);
		}, false, function () { var g = ov.querySelector(".gk") || document.querySelector("#ck .ck-win .gk"); if (g) park.appendChild(g); });
	};
	function restore(t) { var o = C.unpack(t); if (!o) return false; var a = C.clean(o.s, Date.now()); if (s.all > a.all && s.all > 1000 && !confirm("The game you have here is further along (" + C.fmt(s.all) + " sprinkles in all) than the one you are opening (" + C.fmt(a.all) + "). Open it anyway?")) return "Your game here was kept."; var rv = Math.max(s.rev, a.rev); open(o, Date.now()); s.rev = rv; shownN = s.n; setTimeout(function () { away(); fresh(); save(); }, 0); return "Your game is back: " + C.fmt(a.all) + " sprinkles in all."; }
	/* the window with the save parts is emptied by close(): move the parts out first */
	$("ck-set").onclick = function () { win("Settings", function (b) { var l = el("div", "ck-line"); [["calm", "Less movement"]].forEach(function (q) { var a = el("label"), i = el("input"); i.type = "checkbox"; i.checked = !!set[q[0]]; i.onchange = function () { set[q[0]] = i.checked ? 1 : 0; bits = []; rain = []; layout(); }; a.appendChild(i); a.appendChild(document.createTextNode(q[1])); l.appendChild(a); }); b.appendChild(l); b.appendChild(el("span", "ck-lab", "Big numbers")); l = el("div", "ck-subt"); [["", "1.23 million"], ["short", "1.23 M"], ["sci", "1.23 × 10^6"]].forEach(function (q) { var x = chip(q[1], function () { set.fmt = q[0]; [].forEach.call(l.children, function (y) { y.setAttribute("aria-pressed", y === x); }); paint(); }); x.setAttribute("aria-pressed", set.fmt === q[0]); l.appendChild(x); }); b.appendChild(l); b.appendChild(el("p", "ck-sub", "Keys: <kbd>Space</kbd> tap, <kbd>1</kbd>-<kbd>9</kbd> hire, <kbd>S</kbd> star, <kbd>R</kbd> Rush, <kbd>M</kbd> sound, <kbd>F</kbd> Fill window.")); }); };

	/* ---------- the 60 second Rush ---------- */
	var rush = null, last60 = null;
	function rushMenu() {
		if (rush) return; var d = C.utcDate(Date.now()); win("60 second Rush", function (b) { b.appendChild(el("p", "", "Start with nothing and make as many sprinkles as you can in one minute. Tap, then hire helpers early: they pay back all the way to the end. Your long game waits meanwhile and is not touched.")); var m = el("div", "ck-modes"); [["Today's Rush", "Same stars for everybody today. Has its own leaderboard.", d], ["Free Rush", "A new one each time, for the all-time leaderboard.", ""]].forEach(function (q) { var x = el("button", "", "<b>" + esc(q[0]) + "</b>" + esc(q[1])); x.type = "button"; x.onclick = function () { close(); rushGo(q[2]); }; m.appendChild(x); }); b.appendChild(m); if (s.rush) b.appendChild(el("p", "ck-sub", "Your best so far: <b>" + C.comma(s.rush) + "</b>")); });
	}
	function rushGo(date) { save(); starHide(); $("ck-star").hidden = true; bits = []; floats = []; rain = []; rush = { g: C.rushNew(date ? C.dailySeed(date) : "f" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)), date: date, list: [], t0: performance.now() + 3000, wait: 3, seen: -1 }; stage.classList.add("is-rush"); layout(); paint(); N.fx("count"); }
	function rnow() { return Math.floor(performance.now() - rush.t0); }
	function act(c) { var g = rush.g, t = Math.min(C.R_MS - 1, rnow()), d = Math.max(0, t - g.t), r = C.rushAct(g, d, c); if (r) { var i = rush.list, o = rush.lastT || 0; i.push([g.t - o, c]); rush.lastT = g.t; } return r; }
	function rushStep() {
		var t = rnow(), g = rush.g; if (t < 0) { var n = Math.ceil(-t / 1000); if (n !== rush.wait) { rush.wait = n; N.fx("count"); } return; } if (rush.wait) { rush.wait = 0; N.fx("go"); floaty(cxp, cyp - R, "Go!", true); }
		C.rushTo(g, t); var i = C.rushStar(g), e = $("ck-star"); if (i >= 0 && i !== rush.seen) { rush.seen = i; place(0.16 + g.stars[i][2] / 1000 * 0.68, 0.36 + g.stars[i][3] / 1000 * 0.38); e.hidden = false; } else if (i < 0 && !e.hidden) e.hidden = true; if (g.over) rushEnd();
	}
	function rushShop() {
		var t = el("div", "ck-time", "<i></i>"); body.appendChild(t); rows.bar = t.firstChild; rows.left = el("div", "ck-amt"); rows.left.appendChild(el("span", "")); rows.left.appendChild(chip("Stop", function () { rush = null; done60(); })); body.appendChild(rows.left);
		rows.r = [7, 1, 2, 3, 4, 5, 6].map(function (c) { var h = c < 7 ? C.HELPERS[c - 1] : null, b = el("button", "ck-row", "<span>" + (h ? A.HI[h.id] : A.GOLD) + "</span><span><b>" + (h ? h.name : "Bigger tap") + "</b><small>" + (h ? C.comma(C.RH[c - 1][2]) + " a second" : "Each tap makes 1 more") + "</small><strong></strong></span><i class=\"own\"></i>"); b.type = "button"; b.addEventListener("pointerdown", function (e) { if (e.pointerType !== "mouse") { e.preventDefault(); b.__t = 1; rbuy(c); } }); b.onclick = function () { if (b.__t) { b.__t = 0; return; } rbuy(c); }; body.appendChild(b); return [b, c, b.querySelector("strong"), b.querySelector(".own")]; });
	}
	function rbuy(c) { if (!rush || rush.wait || rush.g.over) return; if (act(c)) { N.fx("buy"); rushSlow(); } else N.fx("no"); }
	function rushSlow() { var g = rush.g; rows.bar.style.transform = "scaleX(" + (1 - g.t / C.R_MS).toFixed(4) + ")"; setText(rows.left.firstChild, rush.wait ? "Starts in " + rush.wait + "…" : Math.ceil((C.R_MS - g.t) / 1000) + " seconds left"); rows.r.forEach(function (r) { var p = C.rushCost(g, r[1]); r[0].classList.toggle("can", g.m >= p * 1000); r[0].style.setProperty("--p", Math.min(1, g.m / p / 1000).toFixed(3)); setText(r[2], C.fmt(p)); setText(r[3], String(r[1] === 7 ? g.tap : g.own[r[1] - 1] || "")); }); }
	function done60() { stage.classList.remove("is-rush"); $("ck-star").hidden = true; last = Date.now(); layout(); paint(); }
	function rushEnd() {
		var R0 = rush, g = R0.g, sc = C.rushScore(g), best = sc > s.rush, recd = C.rushRecord(g, R0.list, R0.date); rush = null; last60 = recd; s.rush = Math.max(s.rush, sc); s.rushes++; N.fx("end"); done60(); save();
		win(best ? "A new best!" : "Time is up!", function (b) {
			b.appendChild(el("div", "ck-score", C.comma(sc))); b.appendChild(el("p", "", "sprinkles with " + plural(g.taps, "tap") + (R0.date ? " in today's Rush." : ".") + (best ? "" : " Your best is " + C.comma(s.rush) + "."))); var r = el("div", "ck-bs"), h = el("div");
			r.appendChild(chip("↻ Again", function () { close(); rushGo(R0.date); }, "ck-c--go")); r.appendChild(chip("Save to the Hive leaderboard", function () { kit.saveBox(h, recd); })); if (window.MESScoreShare) r.appendChild(chip(esc(MESScoreShare.label()), function () { share(recd); })); r.appendChild(chip("Leaderboard", function () { close(); lbKey = R0.date ? "d" : "r"; page("lb"); })); b.appendChild(r); b.appendChild(h);
		});
	}
	function share(r) { var im = A.make(look, 480), v = A.thumb(look, 480); im = null; MESScoreShare.open({ game: "clicker", name: "MES Clicker", accent: "#d6246a", icon: "/img/clicker-logo.png", tag: "clicker", url: SITE, title: C.comma(r.sc), sub: "60 second Rush" + (r.d ? ", " + r.d : ""), stats: [["Taps", C.comma(r.n)], ["Taps a second", (r.n / 60).toFixed(1)]], text: "I made " + C.comma(r.sc) + " sprinkles in 60 seconds in MES Clicker!", board: { w: 480, h: 480, draw: function (c) { A.background(c, look, 480, 480, 2, 240, 240); c.drawImage(v, 30, 30, 420, 420); } } }); }

	/* ---------- keyboard ---------- */
	document.addEventListener("keydown", function (e) {
		if (e.ctrlKey || e.metaKey || e.altKey || $("ck-p-play").hidden || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return; var full = view.classList.contains("mes-pfill"), inside = view.contains(e.target); if (!full && !inside) return;
		if (e.key === "Escape" && !ov.hidden) { e.preventDefault(); e.stopPropagation(); close(); return; } if (!ov.hidden) return; var bt = e.target.closest("button"), k = e.key.toLowerCase();
		if ((k === " " || k === "enter") && !bt) { e.preventDefault(); if (e.repeat) return; down = 1; ptr.touch = true; tapAt(cxp + (Math.random() - 0.5) * R * 0.7, cyp - R * 0.2 + (Math.random() - 0.5) * R * 0.5); return; }
		if (e.repeat) return; if (/^[1-9]$/.test(k)) { if (rush) { if (k <= "7") rbuy(+k === 1 ? 7 : +k - 1); } else hire(+k - 1); } else if (k === "s") catchStar(); else if (k === "m") mute(); else if (k === "r") rushMenu(); else return; e.preventDefault();
	}, true);
	document.addEventListener("keyup", function (e) { if (e.key === " " || e.key === "Enter") down = Object.keys(held).length ? 1 : 0; });

	/* ---------- page tabs, leaderboard ---------- */
	var kit = GK.make({ game: "clicker", name: "MES Clicker", lib: C, toast: toast, desc: function (r) { return "Save a Clicker Rush (" + C.comma(r.sc) + " sprinkles)"; } }), lbKey = "d";
	function page(k) { [].forEach.call(root.querySelectorAll(".ck-tab"), function (b) { var on = b.getAttribute("data-t") === k; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; }); if (k === "lb" && view.classList.contains("mes-pfill") && view.__mesPanel) view.__mesPanel.fill.click(); $("ck-p-play").hidden = k !== "play"; $("ck-p-lb").hidden = k !== "lb"; if (k === "lb") lb(); else layout(); }
	root.querySelector(".ck-tabs").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (b) page(b.getAttribute("data-t")); }); root.querySelector(".ck-tabs").addEventListener("keydown", function (e) { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { var k = $("ck-p-play").hidden ? "play" : "lb"; page(k); root.querySelector('.ck-tab[data-t="' + k + '"]').focus(); } });
	function lb() { [].forEach.call($("ck-lbk").children, function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-v") === lbKey); }); var d = C.utcDate(Date.now()); setText($("ck-lbnote"), lbKey === "d" ? "Most sprinkles in today's Rush (" + d + ", UTC)." : "Most sprinkles in any free Rush."); kit.login($("ck-login"), lb); kit.board($("ck-lb"), lbKey === "d" ? "d:" + d : "r", [["Sprinkles", function (x) { return "<b>" + C.comma(x.sc) + "</b>"; }], ["Taps", function (x) { return C.comma(x.n | 0); }]], "Nobody yet. Play a 60 second Rush, save it to Hive, and be the first."); }
	$("ck-lbk").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (b) { lbKey = b.getAttribute("data-v"); lb(); } }); $("ck-lbref").onclick = lb;

	/* ---------- start ---------- */
	try { var mn = localStorage.getItem("mes-clicker:mine"); if (mn) window.addEventListener("pointerdown", function f() { window.removeEventListener("pointerdown", f, true); fetch(mn).then(function (r) { return r.arrayBuffer(); }).then(function (b) { return N.setMine(b); }).catch(function () { /* the recording is gone: the pop sound plays instead */ }); }, true); } catch (e) { /* off */ }
	document.documentElement.classList.add("ck-gaming"); if (s.t && C.count(s)) away(); shownN = s.n; fresh();
	(function wait(n) { if (window.MESPanel) { if (!view.__mesPanel) window.MESPanel.add(view, { bar: $("ck-vbar"), title: "MES Clicker", onChange: function () { setTimeout(layout, 40); } }); } else if (n < 200) setTimeout(function () { wait(n + 1); }, 50); })(0);
	if (/[?&]rush=1/.test(location.search)) rushMenu();
	requestAnimationFrame(loop);
	window.MESClickDebug = { C: C, A: A, get s() { return s; }, set s(v) { s = v; shownN = s.n; fresh(); }, get look() { return look; }, set look(v) { look = A.fix(v); newArt(); paint(); }, set: set, get rush() { return rush; }, tab: tab, sub: function (k) { sub = k; tab("style"); }, tap: function () { tapAt(cxp, cyp); }, frame: frame, run: function (sec) { for (var i = 0; i < sec * 60; i++) frame(1 / 60); }, save: save, away: away, slow: slow, rushGo: rushGo, layout: layout, star: function () { star.wait = 0; starStep(0.01); }, close: close, page: page };
})();
