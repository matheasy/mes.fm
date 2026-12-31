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
