/* MESNHL: numbers behind mes.fm/nhl-stats (pure logic; tests: node tool_apps_src/nhl-stats-tests.js).
   load(databank, wikipedia, assists) -> DB. Season = starting year (1992 = 1992-93).
   DB.S[y] = skater rows {p, y, tm, gp, g, a, pts, pim, pm, ppg, sog, a1, a2, near}, DB.G[y] = goalie rows {p, y, tm, gp, min, w, l, ot, so, ga, sa}, DB.T[y] = team rows,
   DB.L[y] = league averages. null = not counted in that season. a1 / a2 = first and second assists (2009-10 on; near = 1: their sum is a little off the real assists).
   factors(DB, row, rules) gives one multiplier per stat; adjust(DB, row, rules) the adjusted row. Everything the page shows comes from here. */
(function (root) {
	"use strict";
	function n(s) { return s === "" || s == null ? null : +s; }
	function label(y) { return y + "-" + ("0" + (y + 1) % 100).slice(-2); }
	function norm(s) { return String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, ""); }
	/* what a schedule looked like: most games by any team */
	function load(a, b, c) {
		var DB = { P: [], S: {}, G: {}, T: {}, L: {}, ys: [], by: {}, byG: {} };
		DB.base = b ? b.base : a.P.length;
		[a, b].forEach(function (f, fi) { if (!f) return; f.P.forEach(function (p, i) { DB.P[(fi ? f.base : 0) + i] = { id: (fi ? f.base : 0) + i, n: p[0], pos: p[1] || "?", born: p[2] || 0, key: norm(p[0]) }; });
			Object.keys(f.T).forEach(function (ys) { var y = +ys; DB.ys.push(y);
				DB.T[y] = f.T[ys].map(function (t) { return { tm: t[0], n: t[1], y: y, gp: t[2], w: t[3], l: t[4], t: t[5] || 0, ot: t[6] || 0, pts: t[7], gf: t[8], ga: t[9], po: t[10] ? 1 : 0 }; });
				DB.S[y] = !f.S[ys] ? [] : f.S[ys].split("\n").map(function (l) { var c = l.split(","); return { p: +c[0], y: y, tm: c[1], gp: +c[2], g: +c[3] || 0, a: +c[4] || 0, pts: (+c[3] || 0) + (+c[4] || 0), pim: n(c[5]), pm: n(c[6]), ppg: n(c[7]), sog: n(c[8]), a1: null, a2: null }; });
				DB.G[y] = !f.G[ys] ? [] : f.G[ys].split("\n").map(function (l) { var c = l.split(","); return { p: +c[0], y: y, tm: c[1], gp: +c[2], min: +c[3] || 0, w: n(c[4]) || 0, l: n(c[5]) || 0, ot: n(c[6]) || 0, so: n(c[7]) || 0, ga: n(c[8]) || 0, sa: n(c[9]) || null }; }); }); });
		splits(DB, c); DB.ys.sort(function (x, y) { return x - y; }); DB.first = DB.ys[0]; DB.last = DB.ys[DB.ys.length - 1];
		DB.ys.forEach(function (y) { DB.L[y] = league(DB, y); DB.S[y].forEach(function (r) { (DB.by[r.p] = DB.by[r.p] || []).push(r); }); DB.G[y].forEach(function (r) { (DB.byG[r.p] = DB.byG[r.p] || []).push(r); }); });
		return DB;
	}
	/* newer players stand in the file by name and year of birth: their numbers change when the data is built again */
	function splits(DB, c) {
		DB.a1 = c ? c.first : Infinity; if (!c) return; var id = {}; DB.P.forEach(function (p) { if (p && p.id >= DB.base) id[p.key.replace(/ /g, "-") + "-" + p.born] = p.id; });
		Object.keys(c.A).forEach(function (y) { if (!DB.S[y]) return; var m = {}; c.A[y].split("\n").forEach(function (l) { var x = l.split(","); m[/^\d+$/.test(x[0]) ? +x[0] : id[x[0]]] = x; }); DB.S[y].forEach(function (r) { var x = m[r.p]; if (x) { r.a1 = +x[1]; r.a2 = +x[2]; if (r.a1 + r.a2 !== r.a) r.near = 1; } else if (!r.a) r.a1 = r.a2 = 0; }); });
	}
	function sum(l, k) { var s = 0; l.forEach(function (r) { s += r[k] || 0; }); return s; }
	/* how many skaters a team could dress: NHL rule changes, rounded to one number a season */
	function dressed(y) { return y < 1925 ? 10 : y < 1937 ? 13 : y < 1949 ? 14 : y < 1953 ? 16 : y < 1970 ? 16 : y < 1982 ? 17 : 18; }
	function league(DB, y) {
		var T = DB.T[y], S = DB.S[y], G = DB.G[y], tg = sum(T, "gp"), g = sum(S, "g") + 0, a = sum(S, "a"), L = { y: y, teams: T.length, tg: tg, sched: Math.max.apply(null, T.map(function (t) { return t.gp; })) };
		L.g = g / tg; L.a = a / tg; L.ag = a / g; L.pts = (g + a) / tg; L.gf = sum(T, "gf") / tg; L.pim = sum(S, "pim") / tg; L.size = dressed(y);
		L.sog = S.some(function (r) { return r.sog != null; }) ? sum(S, "sog") / tg : null; L.ppg = S.some(function (r) { return r.ppg != null; }) ? sum(S, "ppg") / tg : null; L.sh = L.sog ? L.g / L.sog : null;
		var gm = sum(G, "min"), gg = G.filter(function (r) { return r.sa; }); L.gaa = sum(G, "ga") * 60 / gm; L.sv = gg.length > 10 ? 1 - sum(gg, "ga") / sum(gg, "sa") : null; L.so = sum(G, "so") / tg;
		/* the best scorers: average points a game of the top N, N = one a team; and every regular's rate, for "same place" */
		var reg = S.filter(function (r) { return r.gp >= L.sched * 0.5; }); L.rate = {};
		["g", "a", "pts", "sog"].forEach(function (k) { if (k === "sog" && L.sog == null) return; L.rate[k] = reg.map(function (r) { return (r[k] || 0) / r.gp; }).sort(function (x, y) { return y - x; }); });
		L.top = {}; ["g", "a", "pts", "sog"].forEach(function (k) { if (!L.rate[k]) return; var l = L.rate[k].slice(0, T.length); L.top[k] = l.reduce(function (s, v) { return s + v; }, 0) / l.length; });
		return L;
	}
	/* the league's average over all seasons, one season one vote */
	function allTime(DB, k) { var v = DB.ys.map(function (y) { return DB.L[y][k]; }).filter(function (x) { return x != null && isFinite(x); }); return v.reduce(function (s, x) { return s + x; }, 0) / v.length; }

	/* ---------- rules ----------
	   how: "raw" | "league" (goals a game) | "top" (best scorers) | "place" (same place among regulars) | "team" (own team's scoring) | "fixed" (typed numbers)
	   to: season (year) or "avg"; team: "" or a team code in season `to` (how = "team"); games: 0 = leave, else schedule length; full: 1 = rate over every game of that schedule
	   roster: 1 = skaters a team could dress; assists: 1 = own factor for assists; str: 0..1.5 strength; fg / fa / fs: fixed goals, assists, shots a game
	   wg / wa: weight of a goal and an assist in points; mg / ma / ms: your own multipliers */
	var DEF = { how: "league", to: 2025, team: "", games: 82, full: 0, roster: 0, own: 1, assists: 1, str: 1, fg: 3, fa: 5, fs: 30, wg: 1, wa: 1, mg: 1, ma: 1, ms: 1 };
	var LIM = { games: [0, 100], str: [0, 1.5], fg: [0.5, 10], fa: [0.5, 15], fs: [5, 60], wg: [0, 5], wa: [0, 5], mg: [0.1, 5], ma: [0.1, 5], ms: [0.1, 5] };
	var HOW = { raw: "No scoring correction", league: "League scoring", top: "Best scorers of the season", place: "Same place in the league", team: "Another team", fixed: "My own league average" };
	function clean(DB, r) { r = Object.assign({}, DEF, r || {}); if (!HOW[r.how]) r.how = DEF.how; if (r.to !== "avg") { r.to = Math.round(+r.to); if (!DB.L[r.to]) r.to = DB.last; } if (r.how === "team" && r.to === "avg") r.to = DB.last; if (r.how === "place" && r.to === "avg") r.to = DB.last; Object.keys(LIM).forEach(function (k) { var v = +r[k]; r[k] = isFinite(v) ? Math.min(LIM[k][1], Math.max(LIM[k][0], v)) : DEF[k]; }); r.games = Math.round(r.games); ["full", "roster", "assists", "own"].forEach(function (k) { r[k] = +r[k] ? 1 : 0; }); if (r.how === "team") { if (!DB.T[r.to].some(function (t) { return t.tm === r.team; })) r.team = DB.T[r.to].slice().sort(function (a, b) { return b.gf / b.gp - a.gf / a.gp; })[0].tm; } else r.team = ""; return r; }
	function target(DB, r, k) { return r.to === "avg" ? allTime(DB, k) : DB.L[r.to][k]; }
	function teamRate(DB, y, tm) { var f = tm.split("/"), l = DB.T[y].filter(function (t) { return f.indexOf(t.tm) >= 0; }); return l.length ? sum(l, "gf") / sum(l, "gp") : null; }
	/* same place: rate of the regular who stands at the same share of the list in the other season (between two players: in between). Above the best: the best times the lead */
	function place(from, to, v) {
		if (!v) return 0; var i = 0; while (i < from.length && from[i] > v) i++; if (i === 0) return to[0] * v / from[0];
		if (i === from.length) return to[to.length - 1] * (from[from.length - 1] ? v / from[from.length - 1] : 1);
		var hi = from[i - 1], lo = from[i], at = (i - 1 + (hi === lo ? 1 : (hi - v) / (hi - lo))) / (from.length - 1) * (to.length - 1), j = Math.floor(at), f = at - j; return to[j] + ((to[Math.min(to.length - 1, j + 1)] - to[j]) * f);
	}
	/* one multiplier per stat, before games and strength. row = a skater season */
	function base(DB, row, r) {
		var L = DB.L[row.y], f = { g: 1, a: 1, sog: 1, pim: 1 }, x, T;
		if (r.to === row.y && /^(league|top|place)$/.test(r.how)) r = Object.assign({}, r, { how: "raw" });   // its own season: nothing to correct
		if (r.how === "league" || r.how === "fixed") {
			/* own: the player's own goals are left out of the season's average, so a star is not measured against themself */
			var tms = L.tg, og = r.own && row.gp ? (L.g * tms - row.g) / tms : L.g, oa = r.own && row.gp ? (L.a * tms - row.a) / tms : L.a;
			x = r.how === "fixed" ? { g: r.fg, a: r.fa, sog: r.fs } : { g: target(DB, r, "g"), a: target(DB, r, "a"), sog: target(DB, r, "sog") };
			f.g = x.g / og; f.a = r.assists ? x.a / oa : f.g; f.sog = L.sog && x.sog ? x.sog / L.sog : 1;
		} else if (r.how === "top") { T = r.to === "avg" ? { g: mean(DB, "g"), a: mean(DB, "a"), pts: mean(DB, "pts"), sog: mean(DB, "sog") } : DB.L[r.to].top; f.g = T.g / L.top.g; f.a = r.assists ? T.a / L.top.a : f.g; f.sog = L.top.sog && T.sog ? T.sog / L.top.sog : 1; }
		else if (r.how === "place") { T = DB.L[r.to].rate; ["g", "a", "sog"].forEach(function (k) { if (!L.rate[k] || !T[k] || !row[k]) return; f[k] = place(L.rate[k], T[k], row[k] / row.gp) / (row[k] / row.gp); }); }
		else if (r.how === "team") { x = teamRate(DB, row.y, row.tm); T = teamRate(DB, r.to, r.team); if (x && T) { f.g = T / x; f.a = r.assists ? f.g * DB.L[r.to].ag / L.ag : f.g; } f.sog = L.sog && DB.L[r.to].sog ? DB.L[r.to].sog / L.sog : 1; }
		if (r.how !== "raw") { x = r.to === "avg" ? allTime(DB, "pim") : DB.L[r.to].pim; f.pim = r.how === "fixed" ? 1 : x / L.pim; }
		if (r.roster) { x = (r.to === "avg" || r.how === "fixed" ? 18 : DB.L[r.to].size) / L.size; f.g /= x; f.a /= x; f.sog /= x; f.pim /= x; }
		return f;
	}
	function mean(DB, k) { var v = DB.ys.map(function (y) { return DB.L[y].top[k]; }).filter(function (x) { return x != null; }); return v.reduce(function (s, x) { return s + x; }, 0) / v.length; }
	function games(DB, row, r) { if (!r.games) return 1; var s = DB.L[row.y].sched; return r.full ? r.games / row.gp : r.games / Math.max(s, row.gp); }
	function factors(DB, row, r) { var f = base(DB, row, r), k; for (k in f) f[k] = Math.pow(f[k], r.str); f.g *= r.mg; f.a *= r.ma; f.sog *= r.ms; f.gp = games(DB, row, r); return f; }
	function adjust(DB, row, r) {
		var f = factors(DB, row, r), o = { p: row.p, y: row.y, tm: row.tm, gp: row.gp * f.gp }, m = f.gp; o.g = row.g * f.g * m; o.a = row.a * f.a * m; o.pts = o.g * r.wg + o.a * r.wa;
		o.pim = row.pim == null ? null : row.pim * f.pim * m; o.pm = row.pm == null ? null : row.pm * m * f.g; o.ppg = row.ppg == null ? null : row.ppg * f.g * m; o.sog = row.sog == null ? null : row.sog * f.sog * m; o.a1 = row.a1 == null ? null : row.a1 * f.a * m; o.a2 = row.a2 == null ? null : row.a2 * f.a * m; o.f = f; return o;
	}
	/* goalies: goals against and the share of shots that go in are scaled the same way */
	function gStats(r) { return { gaa: r.min ? r.ga * 60 / r.min : null, sv: r.sa ? 1 - r.ga / r.sa : null }; }
	function adjustG(DB, row, r) {
		var L = DB.L[row.y], m = games(DB, row, r), raw = gStats(row), o = { p: row.p, y: row.y, tm: row.tm, gp: row.gp * m, min: row.min * m, w: row.w * m, l: row.l * m, ot: row.ot * m, so: row.so * m }, tg = r.how === "raw" ? L.gaa : r.how === "fixed" ? r.fg : r.to === "avg" ? allTime(DB, "gaa") : DB.L[r.to].gaa, f = Math.pow(tg / L.gaa, r.str);
		o.gaa = raw.gaa == null ? null : raw.gaa * f; o.ga = o.gaa == null ? null : o.gaa * o.min / 60; o.sv = null; o.sa = row.sa ? row.sa * m : null;
		var sv = r.how === "raw" ? L.sv : r.how === "fixed" ? (L.sv ? 1 - (1 - L.sv) * f : null) : r.to === "avg" ? allTime(DB, "sv") : DB.L[r.to].sv; if (raw.sv != null && L.sv && sv) o.sv = 1 - (1 - raw.sv) * Math.pow((1 - sv) / (1 - L.sv), r.str);
		/* goals saved compared with an average goalie of the same season; it needs no other season */
		o.gsaa = row.sa && L.sv ? (row.sa * (1 - L.sv) - row.ga) * m : null; o.minus = 100 * raw.gaa / L.gaa; o.f = f; return o;
	}
	function adjustT(DB, t, r) { var L = DB.L[t.y], m = r.games ? r.games / t.gp : 1, x = r.how === "raw" ? L.gf : r.how === "fixed" ? r.fg : r.to === "avg" ? allTime(DB, "gf") : DB.L[r.to].gf, f = Math.pow(x / L.gf, r.str), pct = t.w + t.t * 0.5 + t.ot * 0.5; return { y: t.y, tm: t.tm, n: t.n, gp: t.gp * m, gf: t.gf * f * m, ga: t.ga * f * m, w: t.w * m, l: t.l * m, tt: (t.t + t.ot) * m, pts: t.pts * m, pct: pct / t.gp, diff: (t.gf - t.ga) / t.gp * f, f: f }; }

	/* careers: seasons from..to added up, raw and adjusted */
	function career(DB, id, r, from, to, goalie) {
		var l = ((goalie ? DB.byG : DB.by)[id] || []).filter(function (x) { return x.y >= from && x.y <= to; }), k = goalie ? ["gp", "min", "w", "l", "ot", "so", "ga", "sa", "gsaa"] : ["gp", "g", "a", "pts", "pim", "pm", "ppg", "sog", "a1", "a2"], R = {}, A = {}, tm = []; k.forEach(function (c) { R[c] = A[c] = null; });
		l.forEach(function (x) { var a = goalie ? adjustG(DB, x, r) : adjust(DB, x, r); k.forEach(function (c) { if (x[c] != null) R[c] = (R[c] || 0) + x[c]; if (a[c] != null) A[c] = (A[c] || 0) + a[c]; }); x.tm.split("/").forEach(function (t) { if (tm.indexOf(t) < 0) tm.push(t); }); });
		/* the split counts for a career only when every season of it has one: a part would look like a small total */
		if (!goalie) { if (l.some(function (x) { return x.a1 == null; })) R.a1 = A.a1 = R.a2 = A.a2 = null; else if (l.some(function (x) { return x.near; })) R.near = 1; }
		if (goalie) { R.gsaa = l.some(function (x) { return x.sa && DB.L[x.y].sv; }) ? sum(l.map(function (x) { return adjustG(DB, x, Object.assign({}, r, { games: 0 })); }), "gsaa") : null; [R, A].forEach(function (o) { o.gaa = o.min ? o.ga * 60 / o.min : null; }); var ok = l.filter(function (x) { return x.sa; }); R.sv = ok.length ? 1 - sum(ok, "ga") / sum(ok, "sa") : null; var w = 0, s = 0; ok.forEach(function (x) { var a = adjustG(DB, x, r); if (a.sv != null) { w += x.sa; s += a.sv * x.sa; } }); A.sv = w ? s / w : null; }
		R.p = A.p = id; R.tm = tm.join("/"); return { raw: R, adj: A, n: l.length, from: l.length ? l[0].y : 0, to: l.length ? l[l.length - 1].y : 0 };
	}

	/* ---------- the visitor's own formula: + - * / ^ ( ) numbers, names, min max sqrt round abs. No eval. ---------- */
	function compile(src, names) {
		var s = String(src).toLowerCase(), t = [], m, re = /\s*(?:(\d+(?:\.\d+)?|\.\d+)|([a-z_][a-z0-9_]*)|(.))/g, i = 0, FN = { min: Math.min, max: Math.max, sqrt: Math.sqrt, round: Math.round, abs: Math.abs };
		if (s.length > 200) throw new Error("The formula is too long."); s = s.replace(/\s+$/, ""); while (re.lastIndex < s.length && (m = re.exec(s))) t.push(m[1] ? { n: +m[1] } : m[2] ? { v: m[2] } : { o: m[3] }); if (!t.length) throw new Error("Type a formula first.");
		function op(c) { return t[i] && t[i].o === c ? (i++, true) : false; }
		function add() { var a = mul(), b; for (;;) { if (op("+")) { b = mul(); a = bin(a, b, function (x, y) { return x + y; }); } else if (op("-")) { b = mul(); a = bin(a, b, function (x, y) { return x - y; }); } else return a; } }
		function mul() { var a = un(), b; for (;;) { if (op("*") || op("×")) { b = un(); a = bin(a, b, function (x, y) { return x * y; }); } else if (op("/") || op("÷")) { b = un(); a = bin(a, b, function (x, y) { return x / y; }); } else return a; } }
		function bin(a, b, f) { return function (v) { return f(a(v), b(v)); }; }
		function un() { if (op("-")) { var a = un(); return function (v) { return -a(v); }; } return pow(); }
		function pow() { var a = atom(); if (op("^")) { var b = un(); return bin(a, b, Math.pow); } return a; }
		function atom() {
			var k = t[i++], a; if (!k) throw new Error("The formula stops too early."); if (k.n != null) return function () { return k.n; };
			if (k.v) { if (Object.prototype.hasOwnProperty.call(FN, k.v)) { if (!op("(")) throw new Error("Put ( after " + k.v + "."); a = [add()]; while (op(",")) a.push(add()); if (!op(")")) throw new Error("A ) is missing."); return function (v) { return FN[k.v].apply(null, a.map(function (f) { return f(v); })); }; } if (names.indexOf(k.v) < 0) throw new Error("“" + k.v + "” is not one of the words you can use."); return function (v) { return v[k.v] == null ? NaN : v[k.v]; }; }
			if (k.o === "(") { a = add(); if (!op(")")) throw new Error("A ) is missing."); return a; } throw new Error("“" + k.o + "” does not fit there.");
		}
		var f = add(); if (i < t.length) throw new Error("“" + (t[i].o || t[i].v || t[i].n) + "” does not fit there."); return f;
	}
	var NAMES = ["g", "a", "pts", "gp", "pim", "pm", "ppg", "shots", "a1", "a2", "rawg", "rawa", "rawgp", "lgg", "lga", "teams", "schedule", "year"];
	function vars(DB, row, adj) { var L = DB.L[row.y]; return { g: adj.g, a: adj.a, pts: adj.pts, gp: adj.gp, pim: adj.pim, pm: adj.pm, ppg: adj.ppg, shots: adj.sog, a1: adj.a1, a2: adj.a2, rawg: row.g, rawa: row.a, rawgp: row.gp, lgg: L.g, lga: L.a, teams: L.teams, schedule: L.sched, year: row.y }; }

	var PRE = [
		["today", "In today's NHL", "Scoring of the newest season, 82 games.", { how: "league", to: "last", games: 82 }],
		["classic", "The usual method", "82 games, 3 goals a team per game, 18 skaters.", { how: "fixed", fg: 3, fa: 5, fs: 30, games: 82, roster: 1 }],
		["eighties", "Wild 1980s", "As if everyone played in 1981-82.", { how: "league", to: 1981, games: 80 }],
		["six", "Original Six", "As if everyone played in 1955-56, 70 games.", { how: "league", to: 1955, games: 70 }],
		["trap", "Dead puck years", "As if everyone played in 2003-04.", { how: "league", to: 2003, games: 82 }],
		["place", "Same place in the league", "The 5th best scorer stays the 5th best.", { how: "place", to: "last", games: 82 }],
		["stars", "Measured by the stars", "Compared with the best scorers of each season.", { how: "top", to: "last", games: 82 }],
		["oilers", "On the 1983-84 Oilers", "Scaled from the own team's goals to the team that scored most.", { how: "team", to: 1983, team: "EDM", games: 80 }],
		["health", "Never injured", "The rate of every player over 82 full games.", { how: "league", to: "last", games: 82, full: 1 }],
		["raw", "Real numbers", "Nothing is changed.", { how: "raw", games: 0, own: 0 }]
	];
	function preset(DB, id) { var p = PRE.filter(function (x) { return x[0] === id; })[0]; if (!p) return null; var r = Object.assign({}, DEF, p[3]); if (r.to === "last") r.to = DB.last; return clean(DB, r); }
	/* rules in a link: only what differs from the default */
	var KEYS = Object.keys(DEF);
	function encRules(DB, r) { return KEYS.filter(function (k) { return String(r[k]) !== String(k === "to" ? DB.last : DEF[k]); }).map(function (k) { return k + "-" + r[k]; }).join("_"); }
	function decRules(DB, s) { var r = { to: DB.last }; String(s || "").split("_").forEach(function (x) { var i = x.indexOf("-"), k = x.slice(0, i), v = x.slice(i + 1); if (KEYS.indexOf(k) < 0) return; r[k] = k === "how" || k === "team" || v === "avg" ? v : +v; }); return clean(DB, r); }
	function ordinal(k) { var t = k % 100; return k + (t > 10 && t < 14 ? "th" : ["th", "st", "nd", "rd"][k % 10] || "th"); }
	var API = { load: load, label: label, norm: norm, league: league, allTime: allTime, DEF: DEF, HOW: HOW, LIM: LIM, PRE: PRE, preset: preset, clean: clean, factors: factors, adjust: adjust, adjustG: adjustG, adjustT: adjustT, gStats: gStats, career: career, place: place, teamRate: teamRate, compile: compile, NAMES: NAMES, vars: vars, encRules: encRules, decRules: decRules, ordinal: ordinal, dressed: dressed, sum: sum };
	root.MESNHL = API; if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);

/* MES NHL Stats page (tool_apps_src/nhl-stats). Numbers: lib.js (MESNHL); data files: build_data.py. window.__nh = debug object. */
(function () {
	"use strict";
	var N = window.MESNHL, root = document.getElementById("nh"), DATA_V = 2; if (!N || !root) return;
	function $(id) { return document.getElementById("nh-" + id); }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	var toastT; function toast(t) { var x = $("toast"); x.textContent = t; x.classList.add("is-on", "show"); clearTimeout(toastT); toastT = setTimeout(function () { x.classList.remove("is-on", "show"); }, 2600); }
	var DB = null, R = null, F = { t: "", f: null, err: "" }, Q = new URLSearchParams(location.search);
	var S = { tab: "over", om: "tot", by: "", dir: 1, p: null, y: 0, kind: "s", sort: "g", pos: "", from: 1942, to: 0, tm: "", min: 50, n: 50, ps: [], st: "all", sy: 0, hm: "g" };
	var lab = N.label, TABS = [["over", "📊 Overview"], ["time", "🕰 Time machine"], ["lead", "🏆 Leaders"], ["play", "👤 Players"], ["seas", "📅 Seasons"], ["hist", "📈 League history"]];
	function f1(v) { return v == null || !isFinite(v) ? "–" : Math.abs(v) >= 1000 ? Math.round(v).toLocaleString("en-US") : (Math.round(v * 10) / 10).toFixed(1); }
	function f0(v) { return v == null || !isFinite(v) ? "–" : Math.round(v).toLocaleString("en-US"); }
	function f2(v) { return v == null || !isFinite(v) ? "–" : v.toFixed(2); }
	function sv(v) { return v == null || !isFinite(v) ? "–" : v.toFixed(3).replace(/^0/, ""); }
	function name(id) { return DB.P[id].n; }
	function opt(v, t, cur) { return '<option value="' + esc(v) + '"' + (String(v) === String(cur) ? " selected" : "") + ">" + esc(t) + "</option>"; }
	function years(cur) { return DB.ys.slice().reverse().map(function (y) { return opt(y, lab(y), cur); }).join(""); }
	function long() { if (window.MESSelect) window.MESSelect.auto(root, 10); }
	function teamName(tm, y) { var t = (DB.T[y] || []).filter(function (x) { return x.tm === tm; })[0]; return t ? t.n : tm; }
	function teamsOf(y) { return DB.T[y].slice().sort(function (a, b) { return a.n < b.n ? -1 : 1; }); }
	var lastName = {}; function allTeams() { if (!lastName.l) { var m = {}; DB.ys.forEach(function (y) { DB.T[y].forEach(function (t) { m[t.tm] = t.n; }); }); lastName.l = Object.keys(m).map(function (k) { return [k, m[k]]; }).sort(function (a, b) { return a[1] < b[1] ? -1 : 1; }); } return lastName.l; }

	/* ---------- rules ---------- */
	function ruleSay(r) {
		var w = r.to === "avg" ? "the average of all seasons" : lab(r.to), s = { raw: "Scoring is not corrected", league: "League scoring of " + w, top: "Best scorers compared with " + (r.to === "avg" ? w : "those of " + w), place: "Same place in the league as in " + w, team: "As if on the " + (r.team ? teamName(r.team, r.to) + " of " + lab(r.to) : "team"), fixed: r.fg + " goals and " + r.fa + " assists a team per game" }[r.how];
		if (r.how !== "raw" && r.str !== 1) s += " at " + Math.round(r.str * 100) + "% strength"; s += r.games ? (r.full ? ", every player plays all " + r.games + " games" : ", " + r.games + "-game season") : ", season length as it was"; if (r.roster) s += ", corrected for roster size";
		if (r.wg !== 1 || r.wa !== 1) s += ", a goal is worth " + r.wg + " and an assist " + r.wa; if (r.mg !== 1 || r.ma !== 1 || r.ms !== 1) s += ", with your multipliers"; return s + ".";
	}
	function same(a, b) { return N.encRules(DB, a) === N.encRules(DB, b); }
	function paintRules() {
		var cur = N.PRE.filter(function (p) { return same(N.preset(DB, p[0]), R); })[0]; $("pre").innerHTML = N.PRE.map(function (p) { return opt(p[0], p[1] + ": " + p[2], cur && cur[0]); }).join("") + (cur ? "" : opt("own", "Your own rules", "own")); $("say").textContent = ruleSay(R); if (window.MESSelect && window.MESSelect.refresh) try { window.MESSelect.refresh($("pre")); } catch (e) { /* plain select */ }
	}
	function num(k, t, step) { var l = N.LIM[k]; return '<label class="nh-f"><span>' + t + '</span><input class="tu-input" type="number" inputmode="decimal" data-r="' + k + '" min="' + l[0] + '" max="' + l[1] + '" step="' + step + '" value="' + R[k] + '"></label>'; }
	function chk(k, t) { return '<label class="nh-c"><input type="checkbox" data-r="' + k + '"' + (R[k] ? " checked" : "") + "> <span>" + t + "</span></label>"; }
	function rng(k, t, max) { return '<label class="nh-f"><span>' + t + ' <output data-o="' + k + '">' + pc(R[k]) + '</output></span><input type="range" data-r="' + k + '" min="' + (k === "str" ? 0 : 50) + '" max="' + max + '" step="5" value="' + Math.round(R[k] * 100) + '"></label>'; }
	function pc(v) { return Math.round(v * 100) + "%"; }
	function paintForm() {
		var to = R.how !== "raw" && R.how !== "fixed"; $("form").innerHTML = '<div class="nh-form"><label class="nh-f"><span>Correct the scoring by</span><select class="tu-select" data-r="how">' + Object.keys(N.HOW).map(function (k) { return opt(k, N.HOW[k], R.how); }).join("") + "</select></label>" +
			(to ? '<label class="nh-f"><span>As if it were</span><select class="tu-select" data-r="to">' + (R.how === "team" || R.how === "place" ? "" : opt("avg", "Average of all seasons", R.to)) + years(R.to) + "</select></label>" : "") +
			(R.how === "team" ? '<label class="nh-f"><span>On this team</span><select class="tu-select" data-r="team">' + teamsOf(R.to).map(function (t) { return opt(t.tm, t.n, R.team); }).join("") + "</select></label>" : "") +
			(R.how === "fixed" ? num("fg", "Goals a team per game", 0.1) + num("fa", "Assists a team per game", 0.1) + num("fs", "Shots a team per game", 1) : "") + num("games", "Games in a season (0 = as it was)", 1) + (R.how === "raw" ? "" : rng("str", "Strength", 150)) +
			num("wg", "A goal is worth (points)", 0.5) + num("wa", "An assist is worth (points)", 0.5) + rng("mg", "Your extra for goals", 200) + rng("ma", "Your extra for assists", 200) + rng("ms", "Your extra for shots", 200) +
			'<div class="nh-f is-wide">' + chk("full", "Every player plays all games (nobody is ever injured)") + chk("roster", "Correct for the number of skaters a team could dress") + (R.how === "raw" ? "" : chk("assists", "Assists get their own factor")) + (R.how === "league" || R.how === "fixed" ? chk("own", "Leave the player's own goals out of the league average") : "") + "</div>" +
			'<label class="nh-f is-wide"><span>Your own stat (a formula, shown as “My stat” for the seasons of skaters)</span><input class="tu-input" type="text" id="nh-fx" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="for example: 2*g + a + 0.1*shots" value="' + esc(F.t) + '"></label><p class="nh-f is-wide nh-mut">Words you can use: ' + N.NAMES.map(function (n) { return "<code>" + n + "</code>"; }).join(" ") + ', and <code>min max sqrt round abs</code>. g, a, a1, a2 (first and second assists, from 2009-10 on), pts, gp, pim, pm, ppg and shots are adjusted; the ones with raw are real; lgg and lga are the league\'s goals and assists a team per game.</p><p class="nh-f is-wide nh-err" id="nh-fxe" role="status">' + esc(F.err) + "</p></div>"; long();
	}
	function setFormula(t) { F.t = t.trim(); F.err = ""; F.f = null; if (F.t) try { F.f = N.compile(F.t, N.NAMES); } catch (e) { F.err = e.message; } if ($("fxe")) $("fxe").textContent = F.err; }
	function my(row, adj) { if (!F.f || !row) return null; var v = F.f(N.vars(DB, row, adj)); return isFinite(v) ? v : null; }
	function setRule(k, v, light) { var r = Object.assign({}, R); r[k] = v; R = N.clean(DB, r); cache = {}; paintRules(); if (!light) paintForm(); draw(); }

	/* ---------- charts ---------- */
	function ticks(lo, hi) { var st = Math.pow(10, Math.floor(Math.log10((hi - lo) / 4 || 1))), s = [1, 2, 2.5, 5, 10].map(function (m) { return m * st; }).filter(function (x) { return (hi - lo) / x <= 5.5; })[0] || st * 10, o = []; for (var v = Math.ceil(lo / s - 1e-9) * s; v <= hi + 1e-9; v += s) o.push(+v.toFixed(6)); return o; }
	/* lines: [{c, pts: [[x, y]], name, dash}]; o: {zero, x (label of x), y, mark, h} */
	function chartW() { var w = $("stage").clientWidth; return w && w < 560 ? 400 : 760; }   // a phone: fewer units, so the letters stay readable
	function chart(lines, o) {
		var W = chartW(), H = W < 760 ? 240 : o.h || 270, L = 46, Rr = 14, T = 16, B = 28, xs = [], ys = []; lines.forEach(function (l) { l.pts.forEach(function (p) { if (p[1] != null && isFinite(p[1])) { xs.push(p[0]); ys.push(p[1]); } }); }); if (!xs.length) return "";
		var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = o.zero ? 0 : Math.min.apply(null, ys), y1 = Math.max.apply(null, ys); if (x0 === x1) { x0 -= 1; x1 += 1; } if (o.bars) { x0 -= 0.6; x1 += 0.6; } if (!o.zero) { var pad = (y1 - y0) * 0.08 || 0.1; y0 -= pad; y1 += pad; } else y1 *= 1.08; if (y1 === y0) y1 = y0 + 1;
		var X = function (v) { return L + (v - x0) / (x1 - x0) * (W - L - Rr); }, Y = function (v) { return H - B - (v - y0) / (y1 - y0) * (H - T - B); }, s = "";
		ticks(y0, y1).forEach(function (v) { s += '<path d="M' + L + " " + Y(v).toFixed(1) + "H" + (W - Rr) + '" stroke="var(--nh-grid)"/><text x="' + (L - 7) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end">' + (o.y ? o.y(v) : +v.toFixed(3)) + "</text>"; });
		(o.xt || ticks(x0, x1)).forEach(function (v) { if (v < x0 || v > x1) return; s += '<text x="' + X(v).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + (o.x ? o.x(v) : v) + "</text>"; });
		if (o.bars) { var bw = Math.max(3, Math.min(26, (W - L - Rr) / (x1 - x0 + 1) * 0.38)); lines.forEach(function (l, k) { l.pts.forEach(function (p) { if (p[1] == null) return; var yy = Y(Math.max(0, p[1])); s += '<rect x="' + (X(p[0]) + (k - 1) * bw + (k ? 1 : -1)).toFixed(1) + '" y="' + yy.toFixed(1) + '" width="' + (bw - 1).toFixed(1) + '" height="' + Math.max(0, Y(y0) - yy).toFixed(1) + '" rx="2" fill="' + l.c + '"/>'; }); }); }
		else lines.forEach(function (l) { var d = "", pen = false, px = null; l.pts.forEach(function (p) { if (p[1] == null || !isFinite(p[1]) || (o.gap && px != null && p[0] - px > o.gap)) pen = false; if (p[1] == null || !isFinite(p[1])) return; d += (pen ? "L" : "M") + X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1); pen = true; px = p[0]; }); s += '<path d="' + d + '" fill="none" stroke="' + l.c + '" stroke-width="' + (l.w || 2.5) + '" stroke-linejoin="round"' + (l.dash ? ' stroke-dasharray="6 5"' : "") + "/>"; });
		if (o.mark) o.mark.forEach(function (m) { if (m[1] == null) return; s += '<path d="M' + X(m[0]).toFixed(1) + " " + T + "V" + (H - B) + '" stroke="var(--nh-ink)" stroke-width="1.2" stroke-dasharray="3 3"/><circle cx="' + X(m[0]).toFixed(1) + '" cy="' + Y(m[1]).toFixed(1) + '" r="6" fill="' + (m[2] || "var(--nh-adj)") + '" stroke="var(--nh-card)" stroke-width="2"/>' + (m[3] ? '<text class="is-lab" text-anchor="' + (X(m[0]) > W - 130 ? "end" : "start") + '" x="' + (X(m[0]) + (X(m[0]) > W - 130 ? -10 : 10)).toFixed(1) + '" y="' + Math.max(14, Y(m[1]) - 10).toFixed(1) + '">' + esc(m[3]) + "</text>" : ""); });
		return '<div class="nh-chart"' + (o.id ? ' id="nh-' + o.id + '"' : "") + ' data-x0="' + x0 + '" data-x1="' + x1 + '"><svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(o.t || "Chart") + '">' + s + "</svg></div>";
	}
	function xAt(box, e) { var q = box.querySelector("svg"), r = q.getBoundingClientRect(), W = q.viewBox.baseVal.width, v = ((e.clientX - r.left) / r.width * W - 46) / (W - 60), a = +box.dataset.x0, b = +box.dataset.x1; return a + Math.max(0, Math.min(1, v)) * (b - a); }
	function near(v) { return DB.ys.reduce(function (a, y) { return Math.abs(y - v) < Math.abs(a - v) ? y : a; }, DB.ys[0]); }
	var DECADES = [1920, 1930, 1940, 1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];

	/* ---------- player search ---------- */
	function find(q, goalies) {
		var k = N.norm(q).split(" ").filter(Boolean); if (!k.length) return []; var o = [];
		DB.P.forEach(function (p) { if (!p || (!DB.by[p.id] && !DB.byG[p.id])) return; var w = p.key.split(" "); if (!k.every(function (x) { return w.some(function (y) { return y.indexOf(x) === 0; }) || (x.length > 2 && p.key.indexOf(x) >= 0); })) return; var g = isG(p.id), l = g ? DB.byG[p.id] : DB.by[p.id]; if (goalies === false && g) return; o.push({ id: p.id, s: g ? N.sum(l, "gp") * 1.2 : N.sum(l, "pts") + 0.2 * N.sum(l, "gp"), g: g, a: l[0].y, b: l[l.length - 1].y }); });
		return o.sort(function (a, b) { return b.s - a.s; }).slice(0, 12);
	}
	function isG(id) { return DB.P[id].pos === "G" && !!DB.byG[id]; }
	function finder(id, ph) { return '<div class="nh-f nh-find"><span>' + ph + '</span><input class="tu-input" type="text" id="nh-' + id + '" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="nh-' + id + 'l" autocomplete="off" spellcheck="false" placeholder="Type a name" aria-label="' + ph + '"><ul class="nh-sug" id="nh-' + id + 'l" role="listbox" hidden></ul></div>'; }
	function wireFinder(id, done, goalies) {
		var i = $(id), l = $(id + "l"), rows = [], at = 0; function paint() { rows = find(i.value, goalies); at = 0; l.hidden = !rows.length; i.setAttribute("aria-expanded", String(!!rows.length)); show(); } function show() { l.innerHTML = rows.map(function (r, k) { return '<li role="option" data-k="' + k + '" aria-selected="' + (k === at) + '"><b>' + esc(name(r.id)) + "</b> <small>" + (r.g ? "goalie, " : DB.P[r.id].pos === "D" ? "defense, " : "") + lab(r.a) + (r.b > r.a ? " to " + lab(r.b) : "") + "</small></li>"; }).join(""); }
		function take(k) { var r = rows[k]; if (!r) return; l.hidden = true; i.value = ""; done(r.id); }
		i.addEventListener("input", paint); i.addEventListener("focus", function () { if (i.value) paint(); }); i.addEventListener("blur", function () { setTimeout(function () { l.hidden = true; }, 150); });
		i.addEventListener("keydown", function (e) { if (l.hidden) return; if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); at = (at + (e.key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length; show(); l.children[at].scrollIntoView({ block: "nearest" }); } else if (e.key === "Enter") { e.preventDefault(); take(at); } else if (e.key === "Escape") l.hidden = true; });
		l.addEventListener("mousedown", function (e) { var b = e.target.closest("li"); if (b) { e.preventDefault(); take(+b.dataset.k); } });
	}

	/* two bars for each line: real above, adjusted below. rows: {n, r, a, id, c} */
	function bars(t, rows, whole) {
		var m = Math.max.apply(null, rows.map(function (o) { return Math.max(o.r || 0, o.a || 0); })) || 1, bar = function (v, cls, txt) { return '<span class="nh-bl"><i class="' + cls + '" style="width:' + (v == null || !isFinite(v) ? 0 : Math.max(0.5, 78 * v / m)).toFixed(1) + '%"></i><b>' + txt + "</b></span>"; };
		return '<figure class="nh-bars' + (whole ? " is-wide" : "") + '">' + (t ? "<figcaption>" + t + "</figcaption>" : "") + '<div class="nh-leg"><span><i style="background:var(--nh-raw)"></i>Real</span><span><i style="background:var(--nh-adj)"></i>Adjusted</span></div>' + rows.map(function (o) { return '<div class="nh-br"><span class="nh-bn">' + (o.id != null ? '<button type="button" class="nh-link" data-pl="' + o.id + '">' + esc(o.n) + "</button>" : esc(o.n)) + "</span><span>" + bar(o.r, "is-r", o.f ? o.f(o.r) : f0(o.r)) + bar(o.a, "is-a", o.f ? o.f(o.a) : f1(o.a)) + "</span></div>"; }).join("") + "</figure>";
	}

	/* ---------- overview: goals, assists and points of the chosen players, real next to adjusted ---------- */
	var OM = [["tot", "Career totals"], ["gp", "Per 82 games"], ["best", "Best season"]], topC = {};
	function overOf(p, k, g) {
		var c = N.career(DB, p, R, DB.first, DB.last, g); if (g && (k === "sv" || k === "gaa")) return { r: c.raw[k], a: c.adj[k] }; if (S.om === "tot") return { r: c.raw[k], a: c.adj[k] }; if (S.om === "gp") return { r: c.raw[k] / c.raw.gp * 82, a: c.adj[k] / c.adj.gp * 82 };
		var l = rowsOf(p), mx = function (v) { return Math.max.apply(null, v.filter(function (x) { return x != null && isFinite(x); })); }; return { r: mx(l.map(function (r) { return k === "gsaa" ? N.adjustG(DB, r, Object.assign({}, R, { games: 0 })).gsaa : r[k]; })), a: mx(l.map(function (r) { return (g ? N.adjustG(DB, r, R) : N.adjust(DB, r, R))[k]; })) };
	}
	function tops() { var key = N.encRules(DB, R); if (topC.k === key) return topC.v; var l = Object.keys(DB.by).filter(function (id) { return N.sum(DB.by[id], "gp") >= 200 && DB.by[id][0].y >= 1942; }).map(function (id) { return N.career(DB, +id, R, 1942, DB.last); }), o = {}; ["g", "a", "pts"].forEach(function (k) { o[k] = l.slice().sort(function (x, y) { return y.adj[k] - x.adj[k]; }).slice(0, 10); }); topC = { k: key, v: o }; return o; }
	/* goals across, assists up: a ring = real, a dot = adjusted */
	function mapGA(ps) {
		var D = ps.map(function (p, i) { var g = overOf(p, "g"), a = overOf(p, "a"); return { p: p, c: CC[i], x0: g.r, y0: a.r, x1: g.a, y1: a.a }; }), W = chartW(), H = W < 760 ? 330 : 380, L = 52, B = 42, T = 18, Rr = 20, mx = Math.max.apply(null, D.map(function (d) { return Math.max(d.x0, d.x1); })) * 1.12, my = Math.max.apply(null, D.map(function (d) { return Math.max(d.y0, d.y1); })) * 1.12, X = function (v) { return L + v / mx * (W - L - Rr); }, Y = function (v) { return H - B - v / my * (H - T - B); }, s = "", put = [];
		ticks(0, my).forEach(function (v) { s += '<path d="M' + L + " " + Y(v).toFixed(1) + "H" + (W - Rr) + '" stroke="var(--nh-grid)"/><text x="' + (L - 7) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end">' + f0(v) + "</text>"; }); ticks(0, mx).forEach(function (v) { s += '<path d="M' + X(v).toFixed(1) + " " + T + "V" + (H - B) + '" stroke="var(--nh-grid)"/><text x="' + X(v).toFixed(1) + '" y="' + (H - B + 16) + '" text-anchor="middle">' + f0(v) + "</text>"; });
		s += '<text x="' + (W - Rr) + '" y="' + (H - 6) + '" text-anchor="end">Goals →</text><text x="' + (L + 4) + '" y="' + (T + 2) + '">↑ Assists</text>';
		D.forEach(function (d) { s += '<path d="M' + X(d.x0).toFixed(1) + " " + Y(d.y0).toFixed(1) + "L" + X(d.x1).toFixed(1) + " " + Y(d.y1).toFixed(1) + '" stroke="' + d.c + '" stroke-width="2" stroke-dasharray="4 4"/><circle cx="' + X(d.x0).toFixed(1) + '" cy="' + Y(d.y0).toFixed(1) + '" r="6" fill="var(--nh-card)" stroke="' + d.c + '" stroke-width="2.5"/><circle cx="' + X(d.x1).toFixed(1) + '" cy="' + Y(d.y1).toFixed(1) + '" r="8" fill="' + d.c + '"><title>' + esc(name(d.p)) + ": " + f1(d.x1) + " goals, " + f1(d.y1) + " assists adjusted (real " + f0(d.x0) + " and " + f0(d.y0) + ")</title></circle>"; });
		D.slice().sort(function (a, b) { return Y(a.y1) - Y(b.y1); }).forEach(function (d) { var x = X(d.x1), end = x > W - 130, y = Y(d.y1) - 12, w = 105; put.forEach(function (q) { if (Math.abs(q[0] - x) < w && Math.abs(q[1] - y) < 16) y = q[1] + 17; }); put.push([x, y]); s += '<text class="is-lab" text-anchor="' + (end ? "end" : "start") + '" x="' + (x + (end ? -11 : 11)).toFixed(1) + '" y="' + y.toFixed(1) + '">' + esc(name(d.p).split(" ").slice(1).join(" ")) + "</text>"; });
		return '<div class="nh-chart"><svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Goals and assists of the chosen players">' + s + "</svg></div>";
	}
	function overView() {
		var ps = S.ps, g = ps.length && isG(ps[0]), K = g ? [["w", "Wins", f1], ["so", "Shutouts", f1], ["gsaa", "Goals saved above average", f1], ["sv", "Save percentage", sv]] : [["g", "Goals"], ["a", "Assists"], ["pts", "Points"]], om = OM.filter(function (x) { return x[0] === S.om; })[0][1];
		var h = '<div class="nh-row">' + (ps.length < MAXP ? finder("pp", ps.length ? "Add a player" : "Find a player") : "") + '</div><div class="nh-picked">' + ps.map(function (p, i) { return '<span style="border-color:' + CC[i] + '">' + esc(name(p)) + ' <button type="button" data-rm="' + i + '" aria-label="Remove ' + esc(name(p)) + '">✕</button></span>'; }).join("") + '</div><div class="tu-chips">' + OM.map(function (x) { return '<button type="button" class="tu-chip" data-om="' + x[0] + '" aria-pressed="' + (x[0] === S.om) + '">' + x[1] + "</button>"; }).join("") + "</div>";
		if (ps.length) {
			h += '<div class="nh-trio">' + K.map(function (k) { return bars(k[1] + ", " + (g && k[0] === "sv" ? "career" : om.toLowerCase()), ps.map(function (p) { var o = overOf(p, k[0], g); return { n: name(p), id: p, r: o.r, a: o.a, f: k[2] || (S.om === "gp" ? f1 : null) }; }).sort(function (a, b) { return b.a - a.a; })); }).join("") + "</div>";
			if (!g) h += '<h3 class="nh-h">Scorers and passers: ' + om.toLowerCase() + '</h3><p class="nh-mut">Further right: more goals. Further up: more assists. Ring: real. Dot: adjusted.</p>' + mapGA(ps) + '<div class="nh-scroll"><table class="nh-tab" data-t="ov"><thead><tr><th class="l">' + om + "</th><th>Goals</th><th>Assists</th><th>Points</th><th>Goals, share of points</th></tr></thead><tbody>" + ps.map(function (p) { var G = overOf(p, "g"), A = overOf(p, "a"), P = overOf(p, "pts"), c = N.career(DB, p, R, DB.first, DB.last), td = function (o) { return "<td><b>" + f1(o.a) + "</b><small>" + (S.om === "gp" ? f1 : f0)(o.r) + "</small></td>"; }; return '<tr><td class="l"><button type="button" class="nh-link" data-pl="' + p + '">' + esc(name(p)) + "</button><small>" + lab(c.from) + " to " + lab(c.to) + "</small></td>" + td(G) + td(A) + td(P) + "<td><b>" + f0(100 * c.adj.g / (c.adj.g + c.adj.a)) + "%</b><small>" + f0(100 * c.raw.g / (c.raw.g + c.raw.a)) + "%</small></td></tr>"; }).join("") + '</tbody></table></div><p class="nh-mut">Bold: adjusted. Small: real. Press a heading to sort.</p>';
		} else h += "<p>Pick a player to begin.</p>";
		if (!g) { var t = tops(); h += '<h3 class="nh-h">The top ten of all time, adjusted</h3><p class="nh-mut">Careers that began in 1942-43 or later, at least 200 games. First and second assists are in Leaders and Players, from 2009-10 on.</p><div class="nh-trio">' + K.map(function (k) { return bars("Career " + k[1].toLowerCase(), t[k[0]].map(function (c) { return { n: name(c.raw.p), id: c.raw.p, r: c.raw[k[0]], a: c.adj[k[0]] }; })); }).join("") + "</div>"; }
		$("stage").innerHTML = h + tail(); long(); if ($("pp")) wireFinder("pp", addP);
	}
	function addP(id) { if (S.ps.indexOf(id) >= 0) return; if (S.ps.length && isG(S.ps[0]) !== isG(id)) { toast("Goalies and skaters cannot share a chart, so the list starts again."); S.ps = []; } S.ps.push(id); draw(); }

	/* ---------- every table sorts by any column (Leaders has its own, over the whole list) ---------- */
	var SORT = {};
	function cellV(td) { var b = td.querySelector("b"), t = (b || td).childNodes[0], s = String(t ? t.textContent : "").trim(); if (!td.classList.contains("l")) { var v = parseFloat(s.replace(/[,%+]/g, "")); return s === "–" || !isFinite(v) ? null : v; } return s; }
	function sortTab(t, i, d) {
		var body = t.tBodies[0], rows = [].slice.call(body.rows), sum = rows.filter(function (r) { return r.classList.contains("is-sum"); }), l = rows.filter(function (r) { return sum.indexOf(r) < 0; }).map(function (r, n) { return [cellV(r.cells[i]), n, r]; });
		l.sort(function (a, b) { if (a[0] == null || b[0] == null) return (a[0] == null) - (b[0] == null) || a[1] - b[1]; return (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0) * d || a[1] - b[1]; }); l.forEach(function (x) { body.appendChild(x[2]); }); sum.forEach(function (r) { body.appendChild(r); });
		[].forEach.call(t.tHead.rows[0].cells, function (h, n) { if (n === i) h.setAttribute("aria-sort", d > 0 ? "ascending" : "descending"); else h.removeAttribute("aria-sort"); });
	}
	function sortable() { [].forEach.call($("stage").querySelectorAll("table.nh-tab"), function (t, n) { var hs = t.tHead.rows[0].cells; if (t.querySelector("th button")) return; t.dataset.t = S.tab + (t.dataset.t || n); [].forEach.call(hs, function (h, i) { h.innerHTML = '<button type="button" data-col="' + i + '">' + h.innerHTML + "</button>"; }); var o = SORT[t.dataset.t]; if (o && hs[o[0]] && hs.length === o[2]) sortTab(t, o[0], o[1]); }); }

	/* ---------- time machine ---------- */
	var STAR = [["Wayne Gretzky", 1981], ["Mario Lemieux", 1988], ["Connor McDavid", 2022], ["Bobby Orr", 1970], ["Gordie Howe", 1952], ["Maurice Richard", 1944], ["Auston Matthews", 2023], ["Alex Ovechkin", 2007], ["Brett Hull", 1990], ["Jaromir Jagr", 1998], ["Dominik Hasek", 1998], ["Teemu Selanne", 1992]];
	// in links: players of the Databank by number, newer ones by name and year of birth (their numbers change when the data is built again)
	function toUrl(i) { return i < DB.base ? String(i) : DB.P[i].key.replace(/ /g, "-") + "-" + DB.P[i].born; }
	function fromUrl(s) { if (/^\d+$/.test(s)) return DB.P[+s] && +s < DB.base ? +s : -1; for (var i = DB.base; i < DB.P.length; i++) if (DB.P[i] && toUrl(i) === s) return i; return -1; }
	function idOf(n) { var k = N.norm(n), l = DB.P.filter(function (p) { return p && p.key === k; }); return l.length ? l.sort(function (a, b) { return size(b.id) - size(a.id); })[0].id : null; } function size(id) { return (DB.by[id] || []).length + (DB.byG[id] || []).length; }
	function rowsOf(id) { return isG(id) ? DB.byG[id] : DB.by[id] || []; }
	function numsS(o, d) { return '<div class="nh-nums"><span><b>' + d(o.g) + "</b><small>goals</small></span><span><b>" + d(o.a) + "</b><small>assists</small></span><span><b>" + d(o.pts) + "</b><small>points</small></span><span><b>" + f0(o.gp) + "</b><small>games</small></span></div>"; }
	function numsG(o, d, s) { s = s || N.gStats(o); return '<div class="nh-nums"><span><b>' + sv(s.sv) + "</b><small>save %</small></span><span><b>" + f2(s.gaa) + "</b><small>goals against</small></span><span><b>" + d(o.w) + "</b><small>wins</small></span><span><b>" + d(o.so) + "</b><small>shutouts</small></span></div>"; }
	var useTo = function () { return /^(league|top|place)$/.test(R.how); };
	function timeView() {
		var g = isG(S.p), l = rowsOf(S.p), row = l.filter(function (r) { return r.y === S.y; })[0] || l[l.length - 1]; S.y = row.y; var a = g ? N.adjustG(DB, row, R) : N.adjust(DB, row, R), to = R.to === "avg" ? DB.last : R.to, L = DB.L[row.y];
		var line = DB.ys.map(function (y) { var r = N.clean(DB, Object.assign({}, R, { how: useTo() ? R.how : "league", to: y })); if (g) { var q = N.adjustG(DB, row, r); return [y, row.sa && DB.L[y].sv ? q.sv : row.sa ? null : q.gaa]; } var j = N.adjust(DB, row, r); return [y, j.pts, j.g, j.a]; }), at = useTo() && R.to !== "avg" ? line.filter(function (p) { return p[0] === R.to; })[0] : null, unit = g ? (row.sa ? "save percentage" : "goals-against average") : "goals, assists and points"; var GAP = [["g", "Goals", 2, "var(--nh-c2)"], ["a", "Assists", 3, "var(--nh-c3)"], ["pts", "Points", 1, "var(--nh-c1)"]];
		$("stage").innerHTML = '<div class="nh-row">' + finder("tp", "Find a player") + '<label class="nh-f"><span>Season</span><select class="tu-select" id="nh-ty">' + l.slice().reverse().map(function (r) { return opt(r.y, lab(r.y) + " " + r.tm, row.y); }).join("") + '</select></label><button type="button" class="tu-btn" id="nh-dice">🎲 Surprise me</button></div>' +
			'<div class="tu-chips nh-swipe">' + STAR.map(function (s, i) { return '<button type="button" class="tu-chip" data-star="' + i + '">' + esc(s[0]) + " " + lab(s[1]) + "</button>"; }).join("") + "</div>" +
			'<div class="nh-duo"><div class="nh-box"><h3>' + esc(name(S.p)) + ", " + lab(row.y) + " (real)</h3>" + (g ? numsG(row, f0) : numsS(row, f0)) + '</div><div class="nh-box is-adj"><h3>' + (useTo() ? "The same season in " + (R.to === "avg" ? "an average year" : lab(R.to)) : R.how === "team" ? "On the " + lab(R.to) + " " + esc(teamName(R.team, R.to)) : "Adjusted") + "</h3>" + (g ? numsG(a, f1, a) : numsS(a, f1)) + "</div></div>" +
			(g ? "" : bars("", GAP.map(function (x) { return { n: x[1], r: row[x[0]], a: a[x[0]] }; }))) + (useTo() ? '<label class="nh-f"><span>Drag through history: <output id="nh-tout">' + (R.to === "avg" ? "average of all seasons" : lab(R.to)) + '</output></span><input type="range" id="nh-tsl" min="0" max="' + (DB.ys.length - 1) + '" value="' + DB.ys.indexOf(to) + '" aria-label="Season to move to"></label>' : '<p class="nh-mut">With these rules the season you move to makes no difference. Choose “In today\'s NHL” to drag the season through history.</p>') +
			'<h3 class="nh-h">' + esc(name(S.p)) + "'s " + lab(row.y) + " in every season: " + unit + "</h3>" + (g ? "" : '<div class="nh-leg">' + GAP.map(function (x) { return '<span><i style="background:' + x[3] + '"></i>' + x[1] + "</span>"; }).join("") + "</div>") + chart(g ? [{ c: "var(--nh-adj)", pts: line }] : GAP.map(function (x) { return { c: x[3], pts: line.map(function (p) { return [p[0], p[x[2]]]; }) }; }), { id: "tch", zero: !g, mark: at && !g ? GAP.map(function (x) { return [at[0], at[x[2]], x[3], f1(at[x[2]]) + " " + x[1].toLowerCase()]; }) : at ? [[at[0], at[1], "", lab(at[0]) + ": " + (g ? (row.sa ? sv(at[1]) : f2(at[1])) : f1(at[1]))]] : null, xt: DECADES, y: g && row.sa ? sv : null, gap: 2, t: "Adjusted " + unit + " by season" }) +
			(g ? '<p class="nh-mut">The league saved ' + sv(L.sv) + " of the shots and let in " + f2(L.gaa) + " goals a game in " + lab(row.y) + "." + (row.sa ? "" : " Shots against goalies were not counted before 1982-83, so there is no save percentage.") + (a.gsaa != null ? " " + esc(name(S.p)) + " saved <b>" + f1(N.adjustG(DB, row, Object.assign({}, R, { games: 0 })).gsaa) + "</b> goals more than an average goalie would have." : "") + "</p>" :
				'<h3 class="nh-h">How it is worked out</h3><div class="nh-how">Goals: ' + row.g + " × " + a.f.g.toFixed(3) + " (scoring) × " + a.f.gp.toFixed(3) + " (games) = <b>" + f1(a.g) + "</b><br>Assists: " + row.a + " × " + a.f.a.toFixed(3) + " (scoring) × " + a.f.gp.toFixed(3) + " (games) = <b>" + f1(a.a) + "</b>" + (row.sog != null ? "<br>Shots: " + row.sog + " × " + a.f.sog.toFixed(3) + " × " + a.f.gp.toFixed(3) + " = <b>" + f1(a.sog) + "</b>" : "") + (F.f ? "<br>My stat: <b>" + f1(my(row, a)) + "</b>" : "") + '</div><p class="nh-mut">In ' + lab(row.y) + " a team scored " + f2(L.g) + " goals and had " + f2(L.a) + " assists a game" + (R.to !== "avg" && useTo() ? "; in " + lab(R.to) + " it was " + f2(DB.L[R.to].g) + " and " + f2(DB.L[R.to].a) : "") + ".</p>") + tail();
		wireFinder("tp", function (id) { S.p = id; S.y = best(id); draw(); }); long();
		$("ty").onchange = function () { S.y = +this.value; draw(); }; $("dice").onclick = function () { var c; do { var y = DB.ys[Math.floor(Math.random() * DB.ys.length)], t = DB.S[y].slice().sort(function (a, b) { return b.pts - a.pts; }).slice(0, 25); c = t[Math.floor(Math.random() * t.length)]; } while (!c); S.p = c.p; S.y = c.y; if (isG(c.p)) return this.onclick(); draw(); };
		if ($("tsl")) $("tsl").oninput = function () { var v = +this.value; setRule("to", DB.ys[v], !$("form").hidden ? 0 : 1); var s = $("tsl"); if (s) s.focus({ preventScroll: true }); };
		var ch = $("tch"); if (ch && useTo()) { ch.onclick = function (e) { setRule("to", near(xAt(ch, e))); }; }
	}
	function best(id) { var g = isG(id); return rowsOf(id).slice().sort(function (a, b) { return g ? b.w - a.w : b.pts - a.pts; })[0].y; }
	function tail() { return '<div class="nh-row"><button type="button" class="tu-btn" data-act="link">🔗 Copy link to this view</button></div>'; }

	/* ---------- leaders ---------- */
	var KINDS = { s: "Single seasons", c: "Careers", g: "Goalie seasons", gc: "Goalie careers", t: "Teams" };
	var COL = { s: [["gp", "GP"], ["g", "G"], ["a", "A"], ["a1", "A1", 1], ["a2", "A2", 1], ["pts", "P"], ["sog", "Shots", 1], ["ppg", "PPG", 1], ["pim", "PIM", 1]], g: [["gp", "GP"], ["sv", "SV%"], ["gaa", "GAA"], ["gsaa", "GSAA"], ["w", "W"], ["so", "SO", 1]], t: [["gf", "GF"], ["ga", "GA"], ["diff", "+/− a game"], ["pct", "Win %"], ["pts", "Pts", 1]] };
	var cache = {};
	function cols() { var k = S.kind, c = (k === "t" ? COL.t : k[0] === "g" ? COL.g : COL.s).slice(); if (F.f && k === "s") c.push(["my", "My stat"]); return c; }
	var LOW = { gaa: 1 }; function low(k) { return LOW[k] || (k === "ga" && S.kind === "t"); }
	function fmt(k, v, adj) { return k === "sv" ? sv(v) : k === "gaa" ? f2(v) : k === "diff" ? (v > 0 ? "+" : "") + f2(v) : k === "pct" ? (v * 100).toFixed(1) + "%" : v == null || !isFinite(v) ? "–" : k === "gp" || !adj && k !== "gsaa" ? f0(v) : f1(v); }
	/* left out on phones; ranked by A1 or A2 the games and goals make room */
	function xc(c) { return c[0] !== S.sort && (c[2] || (/^a[12]$/.test(S.sort) && /^gp?$/.test(c[0]))); }
	function rw(k, r) { return fmt(k, r[k]) + (r.near && r[k] != null && /^a[12]$/.test(k) ? '<sup title="The list of goals is a little off here">*</sup>' : ""); }
	var A12 = '<b>A1</b> = first assists (the last pass before a goal), <b>A2</b> = second assists. They are counted from 2009-10 on; – means that they are not known, not zero. * The list of goals does not quite add up to the official assists.';
	function leaders() {
		var key = JSON.stringify([S.kind, S.pos, S.from, S.to, S.tm, S.min, S.sort, F.t]); if (cache.k === key) return order(cache.v);
		var out = [], sh = S.min / 100, ys = DB.ys.filter(function (y) { return y >= S.from && y <= S.to; }), pos = function (r) { return !S.pos || DB.P[r.p].pos === S.pos; }, on = function (r) { return !S.tm || r.tm.split("/").indexOf(S.tm) >= 0; };
		if (S.kind === "s") ys.forEach(function (y) { DB.S[y].forEach(function (r) { if (r.gp < DB.L[y].sched * sh || !on(r) || !pos(r)) return; var a = N.adjust(DB, r, R); a.my = my(r, a); out.push({ r: r, a: a }); }); });
		else if (S.kind === "g") ys.forEach(function (y) { DB.G[y].forEach(function (r) { if (r.gp < DB.L[y].sched * sh || !on(r)) return; var a = N.adjustG(DB, r, R), s = N.gStats(r); out.push({ r: Object.assign({}, r, s, { gsaa: r.sa && DB.L[y].sv ? r.sa * (1 - DB.L[y].sv) - r.ga : null }), a: a }); }); });
		else if (S.kind === "t") ys.forEach(function (y) { DB.T[y].forEach(function (t) { if (S.tm && t.tm !== S.tm) return; out.push({ t: t, r: Object.assign({}, t, { diff: (t.gf - t.ga) / t.gp, pct: (t.w + t.t * 0.5 + t.ot * 0.5) / t.gp }), a: N.adjustT(DB, t, R) }); }); });
		else { var by = S.kind === "gc" ? DB.byG : DB.by, minGp = Math.max(1, S.min * 4); Object.keys(by).forEach(function (id) { var l = by[id].filter(function (r) { return r.y >= S.from && r.y <= S.to; }); if (!l.length || N.sum(l, "gp") < minGp || (S.tm && !l.some(on)) || (S.kind === "c" && !pos(l[0]))) return; var c = N.career(DB, +id, R, S.from, S.to, S.kind === "gc"); if (S.kind === "gc" && !c.raw.min) return; out.push({ r: c.raw, a: c.adj, c: c }); }); }
		var k = S.sort, sg = low(k) ? 1 : -1; out = out.filter(function (o) { return o.a[k] != null && isFinite(o.a[k]); }); var real = out.filter(function (o) { return k === "my" ? 1 : o.r[k] != null; }).sort(function (x, y) { return k === "my" ? 0 : (x.r[k] - y.r[k]) * sg; }); real.forEach(function (o, i) { o.real = i && k !== "my" && real[i - 1].r[k] === o.r[k] ? real[i - 1].real : i + 1; }); out.sort(function (x, y) { return (x.a[k] - y.a[k]) * sg; });
		out.forEach(function (o, i) { o.at = i + 1; }); cache = { k: key, v: out }; return order(out);
	}
	/* what is on show: by place (the chosen stat), by name or by the real place; dir -1 = turned round */
	function order(l) {
		var nm = function (o) { return o.t ? o.t.n : name(o.r.p).split(" ").slice(1).join(" ") + " " + name(o.r.p); }; if (!S.by && S.dir > 0) return l; l = l.slice();
		if (S.by === "name") l = l.map(function (o) { return [nm(o), o]; }).sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1].at - b[1].at; }).map(function (x) { return x[1]; }); else if (S.by === "real") l.sort(function (a, b) { return (a.real || 1e9) - (b.real || 1e9) || a.at - b.at; });
		return S.dir < 0 ? l.reverse() : l;
	}
	function hd(k, t, cls, on, low) { return "<th" + (cls ? ' class="' + cls + '"' : "") + (on ? ' aria-sort="' + ((S.dir > 0) === !!low ? "ascending" : "descending") + '"' : "") + '><button type="button" data-' + (k[0] === "@" ? "by" : "sort") + '="' + k.replace("@", "") + '">' + t + "</button></th>"; }
	function leadView() {
		if (!cols().some(function (c) { return c[0] === S.sort; })) S.sort = S.kind === "t" ? "diff" : S.kind[0] === "g" ? (S.kind === "gc" ? "gsaa" : "sv") : "g"; var l = leaders(), C = cols(), sk = S.kind === "s" || S.kind === "c", season = S.kind === "s" || S.kind === "g", shown = l.slice(0, S.n);
		$("stage").innerHTML = '<div class="tu-chips">' + Object.keys(KINDS).map(function (k) { return '<button type="button" class="tu-chip" data-kind="' + k + '" aria-pressed="' + (k === S.kind) + '">' + KINDS[k] + "</button>"; }).join("") + "</div>" + (sk ? '<div class="tu-chips"><span class="nh-rl">Ranked by</span>' + [["g", "Goals"], ["a", "Assists"], ["a1", "First assists"], ["a2", "Second assists"], ["pts", "Points"]].map(function (x) { return '<button type="button" class="tu-chip" data-sort="' + x[0] + '" aria-pressed="' + (S.sort === x[0] && !S.by) + '">' + x[1] + "</button>"; }).join("") + "</div>" : "") + '<div class="nh-row"><label class="nh-f"><span>From</span><select class="tu-select" data-s="from">' + years(S.from) + '</select></label><label class="nh-f"><span>To</span><select class="tu-select" data-s="to">' + years(S.to) + '</select></label><label class="nh-f"><span>Team</span><select class="tu-select" data-s="tm">' + opt("", "All teams", S.tm) + allTeams().map(function (t) { return opt(t[0], t[1], S.tm); }).join("") + "</select></label>" + (sk ? '<label class="nh-f"><span>Position</span><select class="tu-select" data-s="pos">' + opt("", "All skaters", S.pos) + opt("F", "Forwards", S.pos) + opt("D", "Defense", S.pos) + "</select></label>" : "") + (S.kind === "t" ? "" : '<label class="nh-f"><span>' + (season ? "Played at least" : "Career games") + '</span><select class="tu-select" data-s="min">' + (season ? [0, 25, 50, 75].map(function (v) { return opt(v, v ? v + "% of the season" : "Any number", S.min); }) : [0, 25, 50, 100].map(function (v) { return opt(v, v ? "at least " + v * 4 : "Any number", S.min); })).join("") + "</select></label>") + "</div>" +
			'<p class="nh-mut">Bold: adjusted. Small: real. Press any heading to sort, press it again to turn the list round. ' + f0(l.length) + " in this list" + (S.from < 1942 && sk ? ". Before the 1940s seasons were short and assists were rare, so adjusted numbers there get very large" : "") + "." + (sk ? " " + A12 + (S.kind === "c" && S.from < DB.a1 ? " Careers that began earlier have none: choose From 2009-10 to count the seasons since then." : "") : "") + "</p>" +
			(shown.length && sk && /^(g|a1?|a2|pts)$/.test(S.sort) && !S.by && S.dir > 0 ? bars("The first ten", shown.slice(0, 10).map(function (o) { return { n: name(o.r.p) + (season ? " " + lab(o.r.y) : ""), r: o.r[S.sort], a: o.a[S.sort] }; }), 1) : "") + (shown.length ? '<div class="nh-scroll"><table class="nh-tab"><thead><tr>' + hd("@place", "#", "", false) + hd("@name", S.kind === "t" ? "Team" : "Player", "l", S.by === "name", 1) + C.map(function (c) { return hd(c[0], c[1], xc(c) ? "x" : "", c[0] === S.sort && !S.by, low(c[0])); }).join("") + (S.sort === "my" ? "" : hd("@real", "Real place", "", S.by === "real", 1)) + "</tr></thead><tbody>" + shown.map(function (o, i) { var mv = o.real - o.at, id = o.r.p; return "<tr><td>" + o.at + '</td><td class="l">' + (o.t ? '<button type="button" class="nh-link" data-sy="' + o.t.y + '">' + esc(o.t.n) + "</button><small>" + lab(o.t.y) + "</small>" : '<button type="button" class="nh-link" data-pl="' + id + '"' + (season ? ' data-y="' + o.r.y + '"' : "") + ">" + esc(name(id)) + "</button><small>" + (season ? lab(o.r.y) + " " + o.r.tm : lab(o.c.from) + " to " + lab(o.c.to)) + "</small>") + "</td>" + C.map(function (c) { var k = c[0]; return '<td class="' + (xc(c) ? "x" : "") + (k === S.sort ? " is-sort" : "") + '"><b>' + fmt(k, o.a[k], 1) + "</b>" + (k === "my" ? "" : "<small>" + rw(k, o.r) + "</small>") + "</td>"; }).join("") + (S.sort === "my" ? "" : "<td>" + (o.real || "–") + (mv ? '<small class="' + (mv > 0 ? "nh-up" : "nh-dn") + '">' + (mv > 0 ? "▲ " : "▼ ") + Math.abs(mv) + "</small>" : "<small>same</small>") + "</td>") + "</tr>"; }).join("") + "</tbody></table></div>" : "<p>Nobody fits these choices.</p>") +
			'<div class="nh-row">' + (l.length > S.n ? '<button type="button" class="tu-btn" data-act="more">Show 50 more</button>' : "") + '<button type="button" class="tu-btn" data-act="csv">💾 Save as CSV</button><button type="button" class="tu-btn" data-act="link">🔗 Copy link to this view</button></div>'; long();
	}
	function csv() {
		var C = cols(), l = leaders().slice(0, 1000), q = function (v) { v = v == null || (typeof v === "number" && !isFinite(v)) ? "" : typeof v === "number" ? +v.toFixed(4) : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }, rows = [["place", "name", "season", "team"].concat(C.map(function (c) { return "adjusted_" + c[0]; }), C.filter(function (c) { return c[0] !== "my"; }).map(function (c) { return "real_" + c[0]; }), ["real_place"])];
		l.forEach(function (o, i) { rows.push([o.at, o.t ? o.t.n : name(o.r.p), o.c ? lab(o.c.from) + " to " + lab(o.c.to) : lab(o.r.y), o.r.tm].concat(C.map(function (c) { return o.a[c[0]]; }), C.filter(function (c) { return c[0] !== "my"; }).map(function (c) { return o.r[c[0]]; }), [o.real])); });
		rows.push([], ["Rules: " + ruleSay(R)], ["Source to 2017-18: The information used herein was obtained free of charge from and is copyrighted by the Hockey Databank project. For more information about the Hockey Databank project please visit http://sports.groups.yahoo.com/group/hockey-databank"], ["Source from 2018-19: Wikipedia contributors, CC BY-SA 4.0. Adjusted by mes.fm/nhl-stats"], ["First and second assists (a1, a2) from 2009-10: fastRhockey-nhl-data by SportsDataverse, CC BY 4.0"]);
		var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map(function (r) { return r.map(q).join(","); }).join("\r\n")], { type: "text/csv" })); a.download = "nhl-" + KINDS[S.kind].toLowerCase().replace(/ /g, "-") + ".csv"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
	}

	/* ---------- players ---------- */
	var CC = ["var(--nh-c1)", "var(--nh-c2)", "var(--nh-c3)", "var(--nh-c4)", "var(--nh-c5)", "var(--nh-c6)"], MAXP = 6;
	function playView() {
		var ps = S.ps, g = ps.length && isG(ps[0]), stats = g ? [["sv", "Save %"], ["gaa", "Goals against"], ["w", "Wins"], ["so", "Shutouts"], ["gsaa", "GSAA"]] : [["all", "Goals, assists and points"], ["g", "Goals"], ["a", "Assists"], ["a1", "First assists"], ["a2", "Second assists"], ["pts", "Points"], ["sog", "Shots"], ["pim", "Penalty minutes"]]; if (!stats.some(function (s) { return s[0] === S.st; })) S.st = stats[0][0]; var k = S.st, sn = stats.filter(function (s) { return s[0] === k; })[0][1], rate = k === "sv" || k === "gaa";
		var adj = function (r) { return g ? N.adjustG(DB, r, R) : N.adjust(DB, r, R); }, rawk = function (r, k) { return g && (rate || k === "gsaa") ? (k === "gsaa" ? N.adjustG(DB, r, Object.assign({}, R, { games: 0 })).gsaa : N.gStats(r)[k]) : r[k]; }, h = "";
		h += '<div class="nh-row">' + (ps.length < MAXP ? finder("pp", ps.length ? "Add a player to compare" : "Find a player") : "") + '<label class="nh-f"><span>Show</span><select class="tu-select" id="nh-pst">' + stats.map(function (s) { return opt(s[0], s[1], k); }).join("") + '</select></label></div><div class="nh-picked">' + ps.map(function (p, i) { return '<span style="border-color:' + CC[i] + '">' + esc(name(p)) + ' <button type="button" data-rm="' + i + '" aria-label="Remove ' + esc(name(p)) + '">✕</button></span>'; }).join("") + "</div>";
		(k === "all" ? ["g", "a", "pts"] : [k]).forEach(function (k) { var sn = stats.filter(function (s) { return s[0] === k; })[0][1], rawv = function (r) { return rawk(r, k); };
		if (ps.length === 1) { var l = rowsOf(ps[0]), few = rate && l.filter(function (r) { return r.gp >= 5; }); if (few && few.length > 1) l = few; h += '<h3 class="nh-h">' + sn + ' by season</h3><div class="nh-leg"><span><i style="background:var(--nh-raw)"></i>Real</span><span><i style="background:var(--nh-adj)"></i>Adjusted</span></div>' + chart([{ c: "var(--nh-raw)", pts: l.map(function (r) { return [r.y, rawv(r)]; }) }, { c: "var(--nh-adj)", pts: l.map(function (r) { return [r.y, adj(r)[k]]; }) }], { bars: !rate && k !== "gsaa", zero: !rate && k !== "gsaa", x: function (v) { return v === Math.round(v) ? lab(v) : ""; }, y: k === "sv" ? sv : null, xt: l.length > 9 ? l.filter(function (r, i) { return i % Math.ceil(l.length / 8) === 0; }).map(function (r) { return r.y; }) : l.map(function (r) { return r.y; }), t: sn + " by season" }); }
		if (ps.length > 1) { h += '<h3 class="nh-h">' + (rate ? sn + ", adjusted, by season of the career" : "Career " + sn.toLowerCase() + ", adjusted, after so many games") + '</h3><div class="nh-leg">' + ps.map(function (p, i) { return '<span><i style="background:' + CC[i] + '"></i>' + esc(name(p)) + "</span>"; }).join("") + "</div>" + chart(ps.map(function (p, i) { var s = 0, q = 0, o = rate ? [] : [[0, 0]]; rowsOf(p).forEach(function (r, j) { var a = adj(r); if (rate) return o.push([j + 1, a[k]]); if (a[k] == null) return; s += a[k]; q += a.gp; o.push([q, s]); }); return { c: CC[i], pts: o }; }), { zero: !rate, y: k === "sv" ? sv : null, t: "Comparison" }); }
		});
		if (ps.length > 1) h += '<div class="nh-scroll"><table class="nh-tab"><thead><tr><th class="l">Career</th>' + (g ? "<th>GP</th><th>SV%</th><th>GAA</th><th>GSAA</th><th>W</th><th>SO</th>" : "<th>GP</th><th>G</th><th>A</th><th>A1</th><th>A2</th><th>P</th><th>P a game</th>") + "</tr></thead><tbody>" + ps.map(function (p) { var c = N.career(DB, p, R, DB.first, DB.last, g), a = c.adj, r = c.raw, cell = function (k) { return "<td><b>" + fmt(k, a[k], 1) + "</b><small>" + rw(k, r) + "</small></td>"; }; return '<tr><td class="l"><b>' + esc(name(p)) + "</b><small>" + lab(c.from) + " to " + lab(c.to) + "</small></td>" + (g ? ["gp", "sv", "gaa", "gsaa", "w", "so"].map(cell).join("") : ["gp", "g", "a", "a1", "a2", "pts"].map(cell).join("") + "<td><b>" + f2(a.pts / a.gp) + "</b><small>" + f2(r.pts / r.gp) + "</small></td>") + "</tr>"; }).join("") + "</tbody></table></div>";
		if (ps.length) h += '<p class="nh-mut">Bold: adjusted. Small: real.' + (g ? "" : " " + A12) + "</p>"; ps.forEach(function (p) { h += (ps.length > 1 ? '<h3 class="nh-h">' + esc(name(p)) + "</h3>" : "") + seasons(p, g); }); if (!ps.length) h += '<p>Pick a player, or up to six to compare: <button type="button" class="nh-link" data-cmp="Alex Ovechkin|Wayne Gretzky|Mario Lemieux|Connor McDavid|Sidney Crosby">Ovechkin, Gretzky, Lemieux, McDavid, Crosby</button>, <button type="button" class="nh-link" data-cmp="Alex Ovechkin|Wayne Gretzky|Gordie Howe|Brett Hull">the goal scorers</button>, <button type="button" class="nh-link" data-cmp="Patrick Roy|Dominik Hasek|Martin Brodeur|Henrik Lundqvist">the goalies</button>.</p>';
		$("stage").innerHTML = h + tail(); long(); if ($("pp")) wireFinder("pp", addP); $("pst").onchange = function () { S.st = this.value; draw(); };
	}
	function seasons(p, g) {
		var C = g ? COL.g : COL.s.map(function (q) { return /^a[12]$/.test(q[0]) ? q.slice(0, 2) : q; }).concat([["pm", "+/−", 1]]).concat(F.f ? [["my", "My stat"]] : []), c = N.career(DB, p, R, DB.first, DB.last, g), line = function (h, a, r, cls) { return "<tr" + (cls ? ' class="is-sum"' : "") + '><td class="l">' + h + "</td>" + C.map(function (q) { return "<td" + (q[2] ? ' class="x"' : "") + "><b>" + fmt(q[0], a[q[0]], 1) + "</b>" + (q[0] === "my" ? "" : "<small>" + rw(q[0], r) + "</small>") + "</td>"; }).join("") + "</tr>"; };
		return '<div class="nh-scroll"><table class="nh-tab"><thead><tr><th class="l">Season</th>' + C.map(function (q) { return "<th" + (q[2] ? ' class="x"' : "") + ">" + q[1] + "</th>"; }).join("") + "</tr></thead><tbody>" + rowsOf(p).map(function (r) { var a = g ? N.adjustG(DB, r, R) : N.adjust(DB, r, R), rr = g ? Object.assign({}, r, N.gStats(r), { gsaa: r.sa && DB.L[r.y].sv ? r.sa * (1 - DB.L[r.y].sv) - r.ga : null }) : r; if (!g) a.my = my(r, a); return line('<button type="button" class="nh-link" data-tm="' + p + '" data-y="' + r.y + '">' + lab(r.y) + "</button><small>" + r.tm + "</small>", a, rr); }).join("") + line("Career", Object.assign({ my: null }, c.adj), c.raw, 1) + "</tbody></table></div>";
	}

	/* ---------- one season ---------- */
	function seasView() {
		var y = S.sy, L = DB.L[y], Z = DB.L[DB.last], i = DB.ys.indexOf(y), T = DB.T[y].map(function (t) { return { t: t, a: N.adjustT(DB, t, R) }; }).sort(function (a, b) { return b.t.pts - a.t.pts || b.t.w - a.t.w; }), pl = DB.S[y].map(function (r) { return { r: r, a: N.adjust(DB, r, R) }; }), top = function (k) { return pl.slice().sort(function (a, b) { return b.r[k] - a.r[k] || a.r.gp - b.r.gp; }).slice(0, 10); }, G = DB.G[y].filter(function (r) { return r.gp >= L.sched * 0.4; }).map(function (r) { return { r: r, s: N.gStats(r), a: N.adjustG(DB, r, R) }; }).sort(function (a, b) { return L.sv ? b.s.sv - a.s.sv : a.s.gaa - b.s.gaa; }).slice(0, 10);
		var card = function (t, v, w) { return '<div class="nh-card"><small>' + t + "</small><b>" + v + "</b><small>" + (y === DB.last ? "&nbsp;" : lab(DB.last) + ": " + w) + "</small></div>"; }, who = function (r) { return '<td class="l"><button type="button" class="nh-link" data-tm="' + r.p + '" data-y="' + y + '">' + esc(name(r.p)) + "</button><small>" + r.tm + "</small></td>"; }, tb = function (h, rows) { return '<div class="nh-scroll"><table class="nh-tab"><thead><tr>' + h + "</tr></thead><tbody>" + rows + "</tbody></table></div>"; };
		var list = function (k, t) { return '<div><h3 class="nh-h">' + t + "</h3>" + tb('<th class="l">Player</th><th>GP</th><th>G</th><th>A</th><th>P</th>', top(k).map(function (o) { return "<tr>" + who(o.r) + ["gp", "g", "a", "pts"].map(function (c) { return "<td" + (c === k ? ' class="is-sort"' : "") + "><b>" + fmt(c, o.a[c], 1) + "</b><small>" + fmt(c, o.r[c]) + "</small></td>"; }).join("") + "</tr>"; }).join("")) + "</div>"; };
		$("stage").innerHTML = '<div class="nh-row"><button type="button" class="tu-btn" data-go="' + (DB.ys[i - 1] || "") + '"' + (i ? "" : " disabled") + '>← Earlier</button><label class="nh-f"><span>Season</span><select class="tu-select" id="nh-ssy">' + years(y) + '</select></label><button type="button" class="tu-btn" data-go="' + (DB.ys[i + 1] || "") + '"' + (i < DB.ys.length - 1 ? "" : " disabled") + ">Later →</button></div>" +
			'<div class="nh-cards">' + card("Goals a team per game", f2(L.g), f2(Z.g)) + card("Assists per goal", f2(L.ag), f2(Z.ag)) + card("Save percentage", sv(L.sv), sv(Z.sv)) + (L.sog ? card("Shots a team per game", f1(L.sog), "not in our source") : "") + card("Penalty minutes a team per game", f1(L.pim), f1(Z.pim)) + card("Teams", L.teams, Z.teams) + card("Games", L.sched, Z.sched) + "</div>" +
			'<p class="nh-mut">Bold: adjusted. Small: real. The lists start in the real order; press a heading to sort by the adjusted numbers.</p><div class="nh-two is-three">' + list("g", "Most goals") + list("a", "Most assists") + list("pts", "Most points") + "</div>" +
			'<h3 class="nh-h">Best goalies</h3>' + tb('<th class="l">Goalie</th><th>GP</th><th>SV%</th><th>GAA</th><th>W</th><th>SO</th>', G.map(function (o) { return "<tr>" + who(o.r) + "<td><b>" + f0(o.a.gp) + "</b><small>" + o.r.gp + "</small></td><td><b>" + sv(o.a.sv) + "</b><small>" + sv(o.s.sv) + "</small></td><td><b>" + f2(o.a.gaa) + "</b><small>" + f2(o.s.gaa) + "</small></td><td><b>" + f1(o.a.w) + "</b><small>" + o.r.w + "</small></td><td><b>" + f1(o.a.so) + "</b><small>" + o.r.so + "</small></td></tr>"; }).join("")) +
			'<h3 class="nh-h">Teams</h3>' + tb('<th class="l">Team</th><th>W</th><th>L</th><th>' + (y < 1999 ? "T" : y < 2005 ? "T + OTL" : "OTL") + "</th><th>Pts</th><th>GF</th><th>GA</th>", T.map(function (o) { var t = o.t; return '<tr><td class="l"><b>' + esc(t.n) + "</b>" + (t.po ? "<small>in the playoffs</small>" : "") + "</td><td>" + t.w + "</td><td>" + t.l + "</td><td>" + (t.t + t.ot) + "</td><td>" + t.pts + "</td><td><b>" + f1(o.a.gf) + "</b><small>" + t.gf + "</small></td><td><b>" + f1(o.a.ga) + "</b><small>" + t.ga + "</small></td></tr>"; }).join("")) + tail(); long(); $("ssy").onchange = function () { S.sy = +this.value; draw(); };
	}

	/* ---------- league history ---------- */
	var MET = [["g", "Goals a team per game", f2, "Scoring moved with the rules, the goalie equipment and the number of teams. It was high in the first years, in the war years and in the early 1980s, and low around 1928-29 and 2003-04."], ["ag", "Assists per goal", f2, "In the first seasons fewer than one assist was given for each goal. Today it is about 1.7. That is why assists get their own factor."], ["sv", "Save percentage", sv, "The share of shots that goalies stopped, counted since 1982-83."], ["gaa", "Goals-against average", f2, "Goals let in by goalies in 60 minutes."], ["sog", "Shots a team per game", f1, "Counted since 1967-68. Our source for 2018-19 and later does not have them."], ["ppg", "Power-play goals a team per game", f2, "Counted since 1963-64. Our source for 2018-19 and later does not have them."], ["pim", "Penalty minutes a team per game", f1, "Penalties peaked in the late 1980s and are now lower than at almost any time."], ["so", "Shutouts a team per game", f2, "How often a goalie let in nothing."], ["star", "Best scorers: points a game", f2, "The average of the best scorers of each season, one for each team in the league."], ["teams", "Teams", f0, "From 3 or 4 teams to 32. The league doubled in 1967."], ["sched", "Games in a season", f0, "The longest schedule of any team in that season."]];
	function mv(L, k) { return k === "star" ? L.top.pts : L[k]; }
	function histView() {
		var m = MET.filter(function (x) { return x[0] === S.hm; })[0] || MET[0], pts = DB.ys.map(function (y) { return [y, mv(DB.L[y], m[0])]; }), ok = pts.filter(function (p) { return p[1] != null; }), hi = ok.reduce(function (a, b) { return b[1] > a[1] ? b : a; }), lo = ok.reduce(function (a, b) { return b[1] < a[1] ? b : a; }), at = pts.filter(function (p) { return p[0] === S.sy; })[0];
		$("stage").innerHTML = '<div class="nh-row"><label class="nh-f"><span>Show</span><select class="tu-select" id="nh-hms">' + MET.map(function (x) { return opt(x[0], x[1], m[0]); }).join("") + "</select></label></div>" + '<h3 class="nh-h">' + m[1] + " since 1917</h3>" + chart([{ c: "var(--nh-adj)", pts: pts }], { id: "hch", h: 330, xt: DECADES, y: m[2] === sv ? sv : null, gap: 2, mark: at && at[1] != null ? [[at[0], at[1], "", lab(at[0]) + ": " + m[2](at[1])]] : null, t: m[1] }) + '<p class="nh-read" id="nh-hr">Highest: ' + m[2](hi[1]) + " in " + lab(hi[0]) + ". Lowest: " + m[2](lo[1]) + " in " + lab(lo[0]) + ".</p><p>" + m[3] + '</p><p class="nh-mut">Press the chart to choose a season.</p><div class="nh-row"><button type="button" class="tu-btn tu-btn--primary" data-sy="' + S.sy + '">Open ' + lab(S.sy) + '</button><button type="button" class="tu-btn" data-to="' + S.sy + '">Adjust everything to ' + lab(S.sy) + "</button></div>" + tail(); long();
		$("hms").onchange = function () { S.hm = this.value; draw(); }; var c = $("hch"); c.onclick = function (e) { S.sy = near(xAt(c, e)); draw(); }; c.onpointermove = function (e) { var y = near(xAt(c, e)); $("hr").textContent = lab(y) + ": " + m[2](mv(DB.L[y], m[0])); };
	}

	/* ---------- frame ---------- */
	function state() { var q = { v: S.tab }; var e = N.encRules(DB, R); if (e) q.r = e; if (F.t && F.f) q.f = F.t; if (S.tab === "time") { q.p = toUrl(S.p); q.y = S.y; } if (S.tab === "lead") { q.k = S.kind; q.s = S.sort; q.from = S.from; q.to = S.to; if (S.tm) q.tm = S.tm; if (S.pos) q.pos = S.pos; q.min = S.min; } if (S.tab === "over") { q.ps = S.ps.map(toUrl).join("."); q.m = S.om; } if (S.tab === "play") { q.ps = S.ps.map(toUrl).join("."); q.st = S.st; } if (S.tab === "seas") q.y = S.sy; if (S.tab === "hist") { q.m = S.hm; q.y = S.sy; } return new URLSearchParams(q).toString(); }
	var urlT; function remember() { clearTimeout(urlT); urlT = setTimeout(function () { try { history.replaceState(null, "", location.pathname + "?" + state()); } catch (e) { /* too often */ } }, 350); }
	function draw() { $("tabs").innerHTML = TABS.map(function (t) { return '<button type="button" role="tab" data-tab="' + t[0] + '" aria-selected="' + (t[0] === S.tab) + '">' + t[1] + "</button>"; }).join(""); ({ over: overView, time: timeView, lead: leadView, play: playView, seas: seasView, hist: histView })[S.tab](); sortable(); remember(); }
	function go(tab) { S.tab = tab; draw(); var m = $("main"), sg = $("stage"); sg.scrollTop = 0; if (m.classList.contains("mes-pfill")) m.scrollTop = 0; else if (m.getBoundingClientRect().top < 0) m.scrollIntoView({ block: "start" }); }
	root.addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b || b.disabled || !DB) return; var d = b.dataset;
		if (d.tab) return go(d.tab); if (d.om) { S.om = d.om; return draw(); } if (d.col) { var tb = b.closest("table"), ci = +d.col, was = tb.tHead.rows[0].cells[ci].getAttribute("aria-sort"), dir = was ? (was === "ascending" ? -1 : 1) : b.parentNode.classList.contains("l") || /GAA/.test(b.textContent) ? 1 : -1; SORT[tb.dataset.t] = [ci, dir, tb.tHead.rows[0].cells.length]; return sortTab(tb, ci, dir); } if (b.id === "nh-more") { var o = $("form").hidden; $("form").hidden = !o; b.setAttribute("aria-expanded", String(o)); if (o) paintForm(); return; }
		if (d.star) { var s = STAR[+d.star]; S.p = idOf(s[0]); S.y = s[1]; return draw(); } if (d.kind) { S.kind = d.kind; S.n = 50; S.by = ""; S.dir = 1; return draw(); } if (d.sort) { S.dir = S.sort === d.sort && !S.by && b.closest("th") ? -S.dir : 1; S.by = ""; S.sort = d.sort; S.n = 50; if (/^a[12]$/.test(d.sort) && S.kind === "c" && S.from < DB.a1) { S.from = DB.a1; if (S.to < S.from) S.to = DB.last; toast("First and second assists are counted from 2009-10 on, so the list now starts there."); } return draw(); } if (d.by) { var nb = d.by === "place" ? "" : d.by; S.dir = S.by === nb ? -S.dir : 1; S.by = nb; S.n = 50; return draw(); }
		if (d.pl) { if (d.y) { S.p = +d.pl; S.y = +d.y; return go("time"); } S.ps = [+d.pl]; return go("play"); } if (d.tm) { S.p = +d.tm; S.y = +d.y; return go("time"); } if (d.sy) { S.sy = +d.sy; return go("seas"); } if (d.go) { S.sy = +d.go; return draw(); } if (d.rm) { S.ps.splice(+d.rm, 1); return draw(); } if (d.cmp) { S.ps = d.cmp.split("|").map(idOf).filter(function (x) { return x != null; }); return draw(); }
		if (d.to) { var r = Object.assign({}, R, { to: +d.to }); if (!useTo()) r.how = "league"; R = N.clean(DB, r); cache = {}; paintRules(); if (!$("form").hidden) paintForm(); toast("Everything is now adjusted to " + lab(+d.to)); return draw(); }
		if (d.act === "more") { S.n += 50; return draw(); } if (d.act === "csv") return csv(); if (d.act === "link") { var u = "https://mes.fm/nhl-stats?" + state(), f = function () { window.prompt("Copy this link:", u); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u).then(function () { toast("Link copied"); }, f); else f(); }
	});
	root.addEventListener("change", function (e) {
		var t = e.target, k = t.dataset.r; if (!DB) return; if (t.id === "nh-pre") { var p = N.preset(DB, t.value); if (p) { R = p; cache = {}; paintRules(); if (!$("form").hidden) paintForm(); draw(); } return; }
		if (t.id === "nh-fx") { setFormula(t.value); cache = {}; if (F.f && S.tab === "lead" && S.kind === "s") S.sort = "my"; return draw(); }
		if (t.dataset.s) { S[t.dataset.s] = /^(tm|pos)$/.test(t.dataset.s) ? t.value : +t.value; if (S.from > S.to) { if (t.dataset.s === "from") S.to = S.from; else S.from = S.to; } S.n = 50; return draw(); }
		if (k) setRule(k, t.type === "checkbox" ? (t.checked ? 1 : 0) : t.type === "range" ? t.value / 100 : k === "how" || k === "team" || t.value === "avg" ? t.value : +t.value, t.type !== "select-one");
	});
	root.addEventListener("input", function (e) { var k = e.target.dataset.r, o = k && e.target.type === "range" && root.querySelector('[data-o="' + k + '"]'); if (o) o.textContent = e.target.value + "%"; });
	function panel() { if (window.MESPanel) window.MESPanel.add($("main"), { bar: $("bar"), stage: $("stage"), title: "NHL Stats" }); }
	if (window.MESPanel) panel(); else window.addEventListener("load", panel);

	function get(f) { return fetch("/nhl-stats/data/" + f + ".json?v=" + DATA_V).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
	Promise.all([get("databank"), get("wikipedia"), get("assists").catch(function () { return null; })]).then(function (d) {
		DB = N.load(d[0], d[1], d[2]); R = Q.get("r") ? N.decRules(DB, Q.get("r")) : N.preset(DB, "today"); S.to = DB.last; S.sy = DB.last; S.p = idOf("Wayne Gretzky"); S.y = 1981; S.ps = ["Alex Ovechkin", "Wayne Gretzky", "Mario Lemieux", "Connor McDavid", "Sidney Crosby"].map(idOf);
		var y = +Q.get("y"), t = Q.get("v"), id = fromUrl(Q.get("p") || ""); if (TABS.some(function (x) { return x[0] === t; })) S.tab = t; if (Q.get("f")) { setFormula(Q.get("f")); if (!F.f) { F.t = ""; F.err = ""; } }
		if (S.tab === "time" && Q.get("p") && DB.P[id] && rowsOf(id).length) { S.p = id; S.y = rowsOf(id).some(function (r) { return r.y === y; }) ? y : best(id); } if (/seas|hist/.test(S.tab) && DB.L[y]) S.sy = y;
		if (S.tab === "lead") { if (KINDS[Q.get("k")]) S.kind = Q.get("k"); if (Q.get("s")) S.sort = Q.get("s"); if (DB.L[+Q.get("from")]) S.from = +Q.get("from"); if (DB.L[+Q.get("to")]) S.to = +Q.get("to"); if (/^[A-Z0-9]{2,4}$/.test(Q.get("tm") || "")) S.tm = Q.get("tm"); if (/^[FD]$/.test(Q.get("pos") || "")) S.pos = Q.get("pos"); if ([0, 25, 50, 75, 100].indexOf(+Q.get("min")) >= 0 && Q.get("min") !== null) S.min = +Q.get("min"); }
		if (S.tab === "over" && OM.some(function (x) { return x[0] === Q.get("m"); })) S.om = Q.get("m"); if (/play|over/.test(S.tab) && Q.get("ps")) { S.ps = (Q.get("ps") || "").split(".").filter(Boolean).map(fromUrl).filter(function (i) { return DB.P[i] && rowsOf(i).length; }).slice(0, MAXP); if (Q.get("st")) S.st = Q.get("st"); if (S.ps.length) S.ps = S.ps.filter(function (i) { return isG(i) === isG(S.ps[0]); }); } if (S.tab === "hist" && MET.some(function (m) { return m[0] === Q.get("m"); })) S.hm = Q.get("m");
		paintRules(); draw(); window.__nh = { N: N, DB: DB, S: S, R: function () { return R; }, go: go, draw: draw, idOf: idOf, setRule: setRule, leaders: leaders, setFormula: setFormula };
	}).catch(function (e) { $("stage").innerHTML = '<p class="nh-err">The numbers could not be loaded. Check your connection and reload the page.</p>'; if (window.console) console.error(e); });
})();
