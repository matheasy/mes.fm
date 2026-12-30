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
