/* MES Bubble Burst page (mes.fm/bubble-burst; mes.fm/dyeburst until 2026-12-30, called MES Dyeburst until 2026-12-23; the API, the ids, storage keys and Hive id keep that name). Rules: lib.js (window.MESDye). Levels: levels.js (window.MESDyeLevels, written by make-levels.js).
   State in localStorage "mes-dyeburst:v1" (purse, stars, settings, statistics, the running game of each mode).
   Hive: main_js/hive.js signs one custom_json (id "mes_dyeburst") per saved game, /api/dyeburst replays it. On localhost (no /api) an
   in-browser stand-in (localStorage "mes-dyeburst:mock") does that. Debug: window.MESDyeDebug (step(ms) for a hidden pane). */
(function () {
	"use strict";
	var D = window.MESDye, LV = window.MESDyeLevels, A = D && D.A;
	var root = document.getElementById("db");
	if (!D || !LV || !root) return;
	var $ = function (id) { return document.getElementById(id); };
	var MOCK = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /[?&]mock=1/.test(location.search);
	var API = "/api/dyeburst", IMG = "/bubble-burst/img/", SITE = "https://mes.fm/bubble-burst";
	var LS = "mes-dyeburst:v1", COARSE = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
	var view = $("db-view"), stage = $("db-stage"), cv = $("db-cv"), cx = cv.getContext("2d");
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	function num(n) { return Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
	function plural(n, w) { return num(n) + " " + w + (n === 1 ? "" : "s"); }
	var toastT;
	function toast(m) { var t = $("db-toast"); t.textContent = m; t.classList.add("tu-toast--show"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 3200); }

	/* ---------- what is kept ---------- */
	var S = { purse: 60, stars: {}, best: {}, lvl: 1, md: "l", snd: true, sym: true, calm: false, any: false, lbk: "d", g: {}, tips: {}, look: { sh: "round", fi: "ink", bg: "paper" }, rules: 1, art: 0, full: false,
		st: { games: 0, shots: 0, pop: 0, drop: 0, coins: 0, spent: 0, big: 0, streak: 0 }, top: [], days: {} };
	try { var old = JSON.parse(localStorage.getItem(LS) || "{}"); Object.keys(S).forEach(function (k) { if (old[k] !== undefined && typeof old[k] === typeof S[k]) S[k] = old[k]; }); } catch (e) { /* first visit */ }
	if (!(S.purse >= 0 && S.purse < 1e9)) S.purse = 60;
	if (S.rules !== 2) { S.rules = 2; S.g = {}; S.best = {}; S.top = []; }      // 2026-12-23: fuller boards and new levels; stars and coins stay
	if (S.art !== 1) { S.art = 1; if (S.look.sh === "round" && S.look.fi === "glossy" && S.look.bg === "night") S.look = { sh: "round", fi: "ink", bg: "paper" }; }      // 2026-12-26: the drawn look is the new standard; a look somebody chose stays
	S.lvl = Math.max(1, Math.min(LV.length, S.lvl | 0 || 1));
	var saveT;
	function saveNow() { clearTimeout(saveT); saveT = 0; keepGame(); try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) { /* storage full or off */ } }
	function save() { if (!saveT) saveT = setTimeout(saveNow, 400); }
	window.addEventListener("pagehide", saveNow);
	document.addEventListener("visibilitychange", function () { if (document.hidden) saveNow(); });

	/* ---------- the running game ---------- */
	var run = { g: null, md: "l", level: 1, seed: "", date: "", list: [], aim: D.MID, demo: null, paid: null, tool: null, col: 0, cursor: -1, hint: null, busy: false, ended: false };
	var V = { b: new Int8Array(D.N), off: 0 };                         // the board as drawn (behind the rules while a shot flies)
	var fly = null, dying = [], falling = [], bits = [], texts = [], coins = [], slide = 0, shake = 0, dirty = true;
	function today() { return D.utcDate(Date.now()); }
	function show() { V.b = run.g.b.slice(); V.off = run.g.off; }
	function keepGame() {
		var g = run.g; if (!g || run.demo) return;
		if (g.over) { delete S.g[run.md]; return; }
		if (run.md === "e" || run.md === "d") { S.g[run.md] = run.list.length ? { s: run.seed, d: run.date, a: D.encode(run.list) } : undefined; return; }
		var o = {}; Object.keys(g).forEach(function (k) { if (k !== "b" && k !== "hist") o[k] = g[k]; });
		S.g[run.md] = g.n ? { lv: run.level, g: o, b: Array.prototype.join.call(g.b, ",") } : undefined;
	}
	function start(md, opt) {
		opt = opt || {};
		if (run.g && !opt.keep) keepGame();
		run.md = md; run.list = []; run.demo = null; run.paid = null; run.tool = null; run.hint = null; run.aim = D.MID; run.ended = false; run.date = ""; run.cursor = -1;
		fly = null; dying = []; falling = []; bits = []; texts = []; coins = []; slide = 0;
		var old = opt.fresh || opt.demo ? null : S.g[md];
		run.g = null;
		if (md === "l") {
			run.level = Math.max(1, Math.min(LV.length, opt.level || S.lvl)); run.seed = "level-" + run.level;
			if (old && old.lv === run.level) thaw(old);
			if (!run.g) run.g = D.create("l", run.seed, { level: LV[run.level - 1], coins: opt.demo ? 0 : S.purse });
			if (!opt.demo) S.lvl = run.level;
		} else if (md === "z") {
			run.seed = seed(); if (old) thaw(old);
			if (!run.g) run.g = D.create("z", run.seed, { coins: S.purse });
		} else {
			run.date = md === "d" ? today() : ""; run.seed = md === "d" ? D.dailySeed(run.date) : opt.seed || seed();
			if (old && (md === "e" || old.d === run.date)) { var l = D.decode(old.a), x = l && D.replay(md, old.s, l); if (x && !x.err && !x.g.over) { run.g = x.g; run.seed = old.s; run.list = l; } }
			if (!run.g) run.g = D.create(md, run.seed);
		}
		if (opt.demo) { run.demo = { list: D.decode(LV[run.level - 1].sol), i: 0, t: 0.9 }; }
		else { S.md = md; if (!run.g.n) S.st.games++; }
		document.documentElement.classList.add("db-gaming");
		show(); closeOv(); hud(); tools(); pal(); save(); dirty = true;
		if (!opt.demo) coach();
	}
	function thaw(o) {
		try {
			var g = o.g; g.b = Int8Array.from(o.b.split(",").map(Number)); g.hist = [];
			if (g.b.length !== D.N || g.over) return;
			g.coins = S.purse; run.g = g; run.seed = g.seed;
		} catch (e) { /* start afresh */ }
	}
	function seed() { var s = "", abc = "abcdefghjkmnpqrstuvwxyz23456789"; for (var i = 0; i < 10; i++) s += abc.charAt(Math.floor(Math.random() * abc.length)); return s; }

	/* play one action of the rules and set the pictures going */
	function doAct(code) {
		if (fly) return null;
		var g = run.g, was = { coins: g.coins, over: g.over };
		var ev = D.act(g, code);
		if (!ev) return null;
		if (!run.demo) { run.list.push(code); if (run.md === "l" || run.md === "z") S.purse = g.coins; var paid = was.coins - g.coins; if (code > D.AMAX && paid > 0) S.st.spent += paid; }
		run.hint = null;
		if (code <= D.AMAX) launch(ev);
		else if (ev.undo) { if (run.paid != null) unpay(); run.ended = false; closeOv(); dying = []; falling = []; show(); snd("undo"); say("Your last shot is back."); }
		else if (ev.more) { run.ended = false; closeOv(); snd("buy"); say("Five more bubbles."); }
		else if (ev.paint) {
			ev.paint.forEach(function (c, i) { V.b[c] = g.b[c]; splash(c, V.off, ev.col, i * 0.03); });
			snd("paint"); say(ev.paint.length === 1 ? "Painted one bubble " + NAMES[ev.col] + "." : "Painted " + ev.paint.length + " bubbles " + NAMES[ev.col] + ".");
		} else if (ev.dye) { snd("paint"); burstAt(D.SX, D.SY, ev.dye, 10); say("Your bubble is now " + NAMES[ev.dye] + "."); }
		else if (ev.special) { snd("buy"); say({ 20: "Rainbow loaded.", 21: "Bomb loaded.", 22: "Fireball loaded." }[ev.special]); }
		else if (ev.aim) { snd("buy"); say("Long aim for the next " + D.AIM_SHOTS + " shots."); }
		else if (ev.swap) snd("swap");
		else if (ev.cancel) snd("undo");
		hud(); tools(); pal(); save(); dirty = true;
		return ev;
	}

	/* ---------- a shot on the screen ---------- */
	function launch(ev) {
		var L = [0], p = ev.pts;
		for (var i = 1; i < p.length; i++) L.push(L[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
		fly = { ev: ev, L: L, d: 0, i: 1, burn: [] };
		if (ev.kind === D.FIRE) fly.burn = ev.pop.map(function (x) {     // when does the fireball pass each bubble?
			var r = (x[0] / D.COLS) | 0, X = D.cx(V.off, r, x[0] % D.COLS), Y = D.cy(r), best = 1e9, at = 0;
			for (var k = 1; k < p.length; k++) for (var s = 0; s <= 1.0001; s += 0.05) { var d = Math.hypot(p[k - 1][0] + (p[k][0] - p[k - 1][0]) * s - X, p[k - 1][1] + (p[k][1] - p[k - 1][1]) * s - Y); if (d < best) { best = d; at = L[k - 1] + (L[k] - L[k - 1]) * s; } }
			return [at, x[0], x[1]];
		}).sort(function (a, b) { return a[0] - b[0]; });
		snd("shoot"); hideTip();
	}
	function flyAt() { var f = fly, p = f.ev.pts, i = f.i, k = (f.d - f.L[i - 1]) / Math.max(1e-6, f.L[i] - f.L[i - 1]); k = Math.max(0, Math.min(1, k)); return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k]; }
	function stepFly(dt) {
		var f = fly; f.d += dt * 70;
		while (f.i < f.L.length - 1 && f.d >= f.L[f.i]) { f.i++; snd("wall"); }
		while (f.burn.length && f.burn[0][0] <= f.d) { var b = f.burn.shift(); V.b[b[1]] = 0; splash(b[1], V.off, D.colOf(b[2]), 0); snd("pop", bits.length); }
		if (f.d >= f.L[f.L.length - 1]) { fly = null; land(f.ev); }
	}
	function land(ev) {
		var g = run.g, off = V.off, at = ev.pts[ev.pts.length - 1], C = D.COLS;
		var X = at[0], Y = at[1];
		if (ev.cell >= 0) { X = D.cx(off, (ev.cell / C) | 0, ev.cell % C); Y = D.cy((ev.cell / C) | 0); }
		if (ev.kind !== D.FIRE) ev.pop.map(function (x) { var r = (x[0] / C) | 0; return [Math.hypot(D.cx(off, r, x[0] % C) - X, D.cy(r) - Y), x]; }).sort(function (a, b) { return a[0] - b[0]; }).forEach(function (o, i) {
			var x = o[1], r = (x[0] / C) | 0;
			dying.push({ x: D.cx(off, r, x[0] % C), y: D.cy(r), k: x[1], t: -Math.min(0.45, o[0] * 0.035 + i * 0.012), i: i });
		});
		ev.drop.forEach(function (x) { var r = (x[0] / C) | 0; falling.push({ x: D.cx(off, r, x[0] % C), y: D.cy(r), vx: (Math.random() - 0.5) * 9, vy: -4 - Math.random() * 5, k: x[1] }); });
		if (ev.kind === D.BOMB) { shake = S.calm ? 0 : 0.35; snd("bomb"); burstAt(X, Y, 8, 26); }
		else if (!ev.pop.length) snd("stick");
		if (ev.ice && ev.ice.length) snd("ice");
		show();
		if (ev.rows) { slide = -ev.rows * D.H; if (ev.steel) snd("steel"); }
		if (ev.coins) {
			texts.push({ x: X, y: Y, t: 0, s: "+" + num(ev.pts10) + (ev.streak > 1 ? "  ×" + ev.streak : "") });
			for (var i = 0; i < Math.min(9, ev.coins); i++) coins.push({ x: X + (Math.random() - 0.5) * 4, y: Y + (Math.random() - 0.5) * 3, t: -i * 0.05 });
			if (!run.demo) { S.st.pop += ev.pop.length; S.st.drop += ev.drop.length; S.st.coins += ev.coins; S.st.big = Math.max(S.st.big, ev.pop.length + ev.drop.length); S.st.streak = Math.max(S.st.streak, ev.streak); if (run.md === "l" || run.md === "z") S.purse = g.coins; }
		}
		if (!run.demo) S.st.shots++;
		if (ev.clear) { texts.push({ x: 11, y: 9, t: 0, s: "Board clear! +1,000", big: 1 }); snd("win"); }
		var parts = [];
		if (ev.pop.length) parts.push(ev.pop.length + " burst"); if (ev.drop.length) parts.push(ev.drop.length + " fell"); if (ev.purses) parts.push(plural(ev.purses, "purse") + " opened");
		if (ev.coins) parts.push("+" + plural(ev.coins, "coin")); if (ev.rows && !ev.clear) parts.push(ev.steel ? "the ceiling came down" : "a new row came in");
		say(parts.length ? parts.join(", ") + "." : "No match: it sticks.");
		hud(); tools(); pal(); save();
		if (wish) { var w = wish; wish = ""; if (!g.over && !run.demo) useTool(w); }
		if (g.over) { run.ended = true; setTimeout(function () { if (run.g === g && g.over) finish(ev); }, S.calm ? 250 : 900); }
	}

	/* ---------- the end of a game ---------- */
	function btn(o, label, go) { return '<button type="button" class="db-b' + (go ? " db-b--go" : "") + '" data-o="' + o + '">' + label + "</button>"; }
	function finish(ev) {
		var g = run.g, L = LV[run.level - 1], undo = g.over !== "win" && g.hist.length && g.hist[g.hist.length - 1].coins >= D.COST.undo;
		if (run.demo) { run.demo = null; ov('<h3>That is one way to do it</h3><p>' + g.n + " shots, and not one coin spent.</p><div class=\"db-bs\">" + btn("retry", "▶︎ Now you", 1) + btn("menu", "☰ Levels") + "</div>"); return; }
		if (run.md === "l" && g.over === "win") {
			var s = g.n <= L.s3 ? 3 : g.n <= L.s2 ? 2 : 1, was = S.stars[run.level] || 0, more = run.level < LV.length, gift = STAR * Math.max(0, s - was) + (!was && run.level % 10 === 0 ? TENTH : 0);
			if (gift) { S.purse += gift; g.coins = S.purse; S.st.coins += gift; }
			S.stars[run.level] = Math.max(was, s); if (!S.best[run.level] || g.n < S.best[run.level]) S.best[run.level] = g.n;
			if (more) S.lvl = run.level + 1;
			snd("win"); if (!S.calm) for (var i = 0; i < 5; i++) burstAt(4 + i * 3.5, 6 + (i % 2) * 4, 1 + i, 16);
			ov('<div class="db-stars" role="img" aria-label="' + plural(s, "star") + '">' + "★★★".slice(0, s) + "<i>" + "★★★".slice(s) + "</i></div><h3>Level " + run.level + ' done</h3><div class="db-res"><span><b>' + num(g.sc) + "</b> points</span><span><b>" + g.n + "</b> of " + g.lim + " shots</span></div>" +
				(gift ? '<p class="db-gift">＋' + gift + " coins" + " for " + (s > was ? plural(s - was, "new star") : "") + (!was && run.level % 10 === 0 ? " and level " + run.level : "") + "</p>" : "") + (s < 3 ? '<p class="s">Three stars: ' + L.s3 + " shots or fewer.</p>" : "") + (more ? "" : "<p>You have cleared the last level. Well played!</p>") + '<div class="db-bs">' + (more ? btn("next", "Next level ▶︎", 1) : "") + btn("retry", "↺ Again", !more) + btn("menu", "☰ Levels") + shareBtn() + "</div>");
		} else if (run.md === "l") {
			snd("lose");
			ov("<h3>" + (g.over === "shots" ? "Out of bubbles" : "The bubbles reached the line") + "</h3><p>" + plural(D.left(g), "coloured bubble") + " left. You have " + plural(g.coins, "coin") + '.</p><div class="db-bs">' +
				(g.over === "shots" && g.coins >= D.COST.more ? btn("more", "＋5 bubbles (" + D.COST.more + " coins)", 1) : "") + (g.over === "shots" && g.coins >= D.COST.more10 ? btn("more10", "＋10 bubbles (" + D.COST.more10 + " coins)", 1) : "") + (undo ? btn("undo", "Undo (" + D.COST.undo + " coins)") : "") + btn("retry", "↺ Try again", !(g.over === "shots" && g.coins >= D.COST.more)) + btn("demo", "Show me") + btn("menu", "☰ Levels") + "</div>");
		} else {
			pay(); snd(g.over === "done" ? "win" : "lose");
			ov("<h3>" + (run.md === "d" ? "Daily board " + esc(run.date) : "Endless") + (run.paid.rec ? " · new best!" : "") + '</h3><p style="font-size:1.8em;font-weight:700;margin:.1em 0">' + num(g.sc) + ' <small style="font-size:.55em">points</small></p><p class="s">' + plural(g.n, "shot") + ", " + num(g.popped) + " burst, " + num(g.dropped) + " fell, biggest shot " + g.best + "." +
				(g.over === "line" ? " The bubbles reached the line." : "") + (run.md === "d" && ev && ev.left ? " Coins left were worth " + num(5 * ev.left) + " points." : "") + " " + plural(run.paid.coins, "coin") + " went into your purse.</p>" +
				'<div class="db-bs">' + btn("hive", "Save to Hive leaderboard", 1) + btn("fresh", "↺ Play again") + (undo ? btn("undo", "Undo (" + D.COST.undo + " coins)") : "") + btn("copy", "Copy my result") + shareBtn() + btn("menu", "☰ Menu") + '</div><div id="db-hbox"></div>');
		}
		hud(); tools(); saveNow();
	}
	function shareBtn() { return window.MESScoreShare ? btn("share", MESScoreShare.label()) : ""; }
	/* the picture + text for "Share my score" (main_js/score-share.js) */
	function shareScore() {
		var g = run.g, lv = run.md === "l", L = LV[run.level - 1], s = lv ? (g.n <= L.s3 ? 3 : g.n <= L.s2 ? 2 : 1) : 0, b = lv ? D.create("l", run.seed, { level: L, coins: 0 }) : g, rows = Math.max(9, D.lowest(b) + 2), H1 = D.cy(rows - 1) + 1.2;
		MESScoreShare.open({
			game: "dyeburst", name: "MES Bubble Burst", accent: "#7a3df0", icon: "/bubble-burst/img/logo.png", tag: "bubbleburst",
			url: "https://mes.fm/bubble-burst?" + (lv ? "level=" + run.level : "m=" + run.md),
			title: lv ? "Level " + run.level + " " + "★★★".slice(0, s) : num(g.sc), sub: lv ? "Cleared with " + plural(g.n, "shot") : run.md === "d" ? "points, daily board " + run.date : "points, endless",
			stats: [["Points", num(g.sc)], ["Shots", lv ? g.n + " of " + g.lim : g.n], ["Burst", num(g.popped)], ["Fell", num(g.dropped)], ["Biggest shot", g.best]],
			text: "🫧 " + (lv ? "I cleared level " + run.level + " with " + plural(g.n, "shot") + " and " + plural(s, "star") : "I scored " + num(g.sc) + " points " + (run.md === "d" ? "on today's daily board" : "in endless mode") + " with " + plural(g.n, "shot")) + " in MES Bubble Burst!",
			board: { w: D.W, h: H1, draw: function (c) {   // a cleared level is empty, so its starting board is shown
				c.fillStyle = S.look.bg === "paper" ? "#f7efdc" : "#170c33"; c.fillRect(0, 0, D.W, H1);
				for (var i = 0; i < D.N; i++) if (b.b[i]) { var r = (i / D.COLS) | 0; if (r < rows) c.drawImage(sprite(b.b[i], 56), D.cx(b.off, r, i % D.COLS) - 1, D.cy(r) - 1, 2, 2); }
			} }
		});
	}
	/* end of a ranked game: the left-over coins go into the purse, the score into the lists (undo takes both back) */
	function pay() {
		var g = run.g, best = run.md === "d" ? S.days[run.date] || 0 : S.top.length ? S.top[0].sc : 0;
		run.paid = { coins: g.coins, rec: g.sc > best && best > 0, top: JSON.stringify(S.top), day: S.days[run.date] };
		S.purse += g.coins;
		if (run.md === "d") { if (g.sc > best) S.days[run.date] = g.sc; }
		else { S.top.push({ sc: g.sc, n: g.n, d: today() }); S.top.sort(function (a, b) { return b.sc - a.sc; }); S.top = S.top.slice(0, 10); }
	}
	function unpay() { S.purse = Math.max(0, S.purse - run.paid.coins); S.top = JSON.parse(run.paid.top); if (run.md === "d") { if (run.paid.day) S.days[run.date] = run.paid.day; else delete S.days[run.date]; } run.paid = null; }

	/* ---------- menus on the stage ---------- */
	var ovEl = $("db-ov"), lastFocus = null;
	function ov(html, x) {
		ovEl.innerHTML = '<div class="db-panel" role="dialog" aria-label="Bubble Burst menu">' + (x ? '<button type="button" class="db-x" data-o="close" aria-label="Close">✕</button>' : "") + html + "</div>";
		if (ovEl.hidden) lastFocus = document.activeElement;
		ovEl.hidden = false; ovEl.scrollTop = 0; hideTip(); run.tool = null; pal(); tools();
		var f = ovEl.querySelector(".db-b--go") || ovEl.querySelector(".db-lv.now") || ovEl.querySelector("button"); if (f) try { f.focus({ preventScroll: true }); } catch (e) { /* old browser */ }
		dirty = true;
	}
	function closeOv() { if (ovEl.hidden) return; ovEl.hidden = true; ovEl.innerHTML = ""; try { (lastFocus && document.contains(lastFocus) && stage.contains(lastFocus) ? lastFocus : stage).focus({ preventScroll: true }); } catch (e) { /* fine */ } dirty = true; }
	function open(i) { return S.any || i === 1 || (run.md === "l" && i === run.level) || !!S.stars[i - 1] || !!S.stars[i]; }
	/* 250 levels are shown fifty at a time; "s" = the finished ones that still miss a star */
	var CH = 50, chap = 0, STAR = 5, TENTH = 30;
	function firstOpen() { for (var i = 1; i <= LV.length; i++) if (!S.stars[i]) return i; return LV.length; }
	function menu(keep) {
		keep = keep === 1; if (!keep) chap = Math.floor(((run.md === "l" ? run.level : firstOpen()) - 1) / CH);
		var go = firstOpen(), list = [], n = 0, i; for (i = 1; i <= LV.length; i++) n += S.stars[i] || 0;
		var h = "<h3>MES Bubble Burst</h3><div class=\"db-modes\">" +
			'<button type="button" data-o="d">Daily board<small>' + (S.days[today()] ? "Your best today: " + num(S.days[today()]) : "50 shots, same for everyone") + "</small></button>" +
			'<button type="button" data-o="e">∞ Endless<small>' + (S.top[0] ? "Best: " + num(S.top[0].sc) : "How long can you last?") + "</small></button>" +
			'<button type="button" data-o="z">Relax<small>No limits</small></button><button type="button" data-o="look">Bubble look<small>Paper, hearts, blocks, neon...</small></button></div>' +
			'<p style="display:flex;justify-content:space-between;margin:.2em 0 .5em"><b>Levels</b><span>★ ' + n + " / " + LV.length * 3 + "</span></p>" + (S.stars[go] || run.md === "l" && run.level === go ? "" : '<div class="db-bs">' + btn("goon", "▶︎ Go on with level " + go, 1) + "</div>") + '<div class="db-chs" role="group" aria-label="Which levels">';
		for (i = 0; i * CH < LV.length; i++) h += '<button type="button" class="db-ch" data-o="ch:' + i + '" aria-pressed="' + (chap === i) + '">' + (i * CH + 1) + "–" + Math.min(LV.length, (i + 1) * CH) + "</button>";
		h += '<button type="button" class="db-ch" data-o="ch:s" aria-pressed="' + (chap === "s") + '">Stars to win</button></div><div class="db-lvs">';
		for (i = 1; i <= LV.length; i++) if (chap === "s" ? S.stars[i] && S.stars[i] < 3 : Math.floor((i - 1) / CH) === chap) list.push(i);
		if (!list.length) h += '<p style="grid-column:1/-1;margin:.3em 0">' + (n ? "Three stars on every level you have finished. Well played!" : "Finish a level first.") + "</p>";
		list.forEach(function (i) { h += '<button type="button" class="db-lv' + (run.md === "l" && i === run.level ? " now" : "") + '" data-l="' + i + '"' + (open(i) ? "" : ' aria-disabled="true"') + ' aria-label="Level ' + i + (S.stars[i] ? ", " + plural(S.stars[i], "star") : open(i) ? "" : ", locked") + '">' + i + "<i>" + (S.stars[i] ? "★★★".slice(0, S.stars[i]) : open(i) ? "" : "🔒") + "</i></button>"; });
		h += '</div><div class="db-bs">' + btn("retry", "↺ Restart") + (run.md === "l" ? btn("demo", "Show me level " + run.level) : "") + btn("snd", S.snd ? "Sound: on" : "Sound: off") + btn("sym", S.sym ? "◆ Signs on" : "◇ Signs off") + btn("look", "Bubble look") + btn("any", S.any ? "Any level: on" : "Any level: off") + btn("full", S.full ? "Whole aim line: on" : "Whole aim line: off") + btn("calm", S.calm ? "Less movement: on" : "Less movement: off") + btn("lb", "Leaderboard") + btn("stats", "Statistics") + btn("how", "How to play") + (window.MESDyeAbout ? btn("about", "About") : "") + "</div>";
		ov(h, 1); if (keep) { var pr = ovEl.querySelector('.db-ch[aria-pressed="true"]'); if (pr) pr.focus({ preventScroll: true }); ovEl.scrollTop = Math.max(0, ovEl.querySelector(".db-chs").offsetTop - 60); return; }
		var cur = ovEl.querySelector(".db-lv.now"); if (cur && cur.scrollIntoView && ovEl.scrollHeight > ovEl.clientHeight) ovEl.scrollTop = Math.max(0, cur.offsetTop - ovEl.clientHeight / 2);
	}
	function how() {
		ov("<h3>How to play</h3><p><b>Aim and shoot.</b> " + (COARSE ? "Drag to aim, let go to shoot. The dotted line shows the start of the path; a wall sends the bubble back at the same angle. Slide back down to the shooter to cancel." : "Move the mouse to aim, click to shoot. Or use ← → and Space. The dotted line shows the start of the path; a wall sends the bubble back at the same angle.") + " Three or more touching bubbles of one colour burst, and whatever hung on them falls.</p><p><b>Earn coins.</b> 1 for each burst bubble, 2 for each that falls, 10 for a purse, more for a streak.</p><p><b>Spend them.</b> Dye changes the bubble in the shooter. Brush paints one bubble on the board, Bucket a whole group. There are also a rainbow, a bomb, a fireball, the whole aim line, undo and hints.</p><p><b>Swap.</b> " + (COARSE ? "Tap" : "Click") + " the shooter to use the small bubble next to it first.</p><p><b>Ice</b> melts when something bursts beside it. <b>Stones</b> never match: make them fall, or bomb them.</p><div class=\"db-bs\">" + btn("close", "Got it", 1) + "</div>", 1);
	}
	ovEl.addEventListener("click", function (e) {
		if (e.target === ovEl && ovEl.querySelector(".db-x")) return closeOv();
		var l = e.target.closest("[data-l]"), b = e.target.closest("[data-o]");
		if (l) { var i = +l.getAttribute("data-l"); if (open(i)) start("l", { level: i }); else toast("Finish level " + (i - 1) + " first, or switch on \"Any level\" below."); return; }
		if (!b) return;
		var o = b.getAttribute("data-o");
		if (o === "close") closeOv();
		else if (o === "menu") menu();
		else if (o === "how") how();
		else if (o === "look") look();
		else if (/^(th|sh|fi|bg):/.test(o)) setLook(o);
		else if (o === "next") start("l", { level: run.level + 1, fresh: 1 });
		else if (o === "retry" || o === "fresh") again();
		else if (o === "demo") start("l", { level: run.level, demo: 1 });
		else if (o === "more") doAct(A.more);
		else if (o === "more10") doAct(A.more10);
		else if (o === "goon") start("l", { level: firstOpen() });
		else if (/^ch:/.test(o)) { chap = o.slice(3) === "s" ? "s" : +o.slice(3); menu(1); }
		else if (o === "undo") doAct(A.undo);
		else if (o === "d" || o === "e" || o === "z") start(o);
		else if (o === "snd") { sound(); menu(); }
		else if (o === "sym") { var lk = !!ovEl.querySelector(".db-lks"); shapes(); if (lk) look("sym"); else menu(); }
		else if (o === "any") { S.any = !S.any; btns(); save(); menu(); }
		else if (o === "full") { S.full = !S.full; btns(); save(); menu(); }
		else if (o === "calm") { S.calm = !S.calm; btns(); save(); menu(); }
		else if (o === "lb" || o === "stats") { closeOv(); if (window.MESDyeAbout) tab(o); else { var cl = view.classList.contains("mes-pfill") && view.querySelector(".mes-pbtn"); if (cl) cl.click(); tab(o, 1); } }
		else if (o === "about") ov(window.MESDyeAbout, 1);
		else if (o === "hive") hiveBox();
		else if (o === "share") shareScore();
		else if (o === "copy") copy("MES Bubble Burst, " + (run.md === "d" ? "daily board " + run.date : "endless") + ": " + num(run.g.sc) + " points in " + run.g.n + " shots. " + SITE + "?m=" + run.md);
	});
	function again() { if (run.md === "l") start("l", { level: run.level, fresh: 1 }); else start(run.md, { fresh: 1 }); }
	function copy(t) { var done = function () { toast("Copied."); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { prompt("Copy this:", t); }); else prompt("Copy this:", t); }

	/* ---------- HUD, power-ups, colour chooser ---------- */
	var NAMES = ["", "red", "yellow", "green", "blue", "violet", "turquoise", "pink"];
	var TOOLS = [["dye", "Dye", "", "Change the colour of the bubble in the shooter"], ["brush", "Brush", "", "Paint one bubble on the board"], ["bucket", "Bucket", "", "Paint a whole group on the board"],
		["rainbow", "Rainbow", "", "Matches every group it touches"], ["bomb", "Bomb", "", "Bursts everything within two bubbles"], ["fire", "Fireball", "", "Burns a straight path to the top"],
		["aim", "Long aim", "", "See the whole path, every bounce and where it sticks, for " + D.AIM_SHOTS + " shots"], ["undo", "Undo", "", "Take back your last shot"], ["hint", "Hint", "", "Show a good shot"]];
	var INK = window.MESDyeInk;
	$("db-coin").innerHTML = INK.ICON.coin;
	$("db-tools").innerHTML = TOOLS.map(function (t, i) {
		return '<button type="button" class="db-tool" data-tool="' + t[0] + '" title="' + t[3] + " (" + (i + 1) + ')" aria-label="' + t[1] + ", " + D.COST[t[0]] + " coins: " + t[3] + '">' + '<span class="db-ti" aria-hidden="true">' + INK.ICON[t[0]] + "</span>" + '<span class="db-tn">' + t[1] + "</span><small>" + D.COST[t[0]] + "</small></button>";
	}).join("") + '<button type="button" class="db-tool db-tool--look" title="Change the shape, the material and the background (B)" aria-label="Bubble look"><span class="db-ti" aria-hidden="true">' + INK.ICON.look + '</span><span class="db-tn">Look</span><small>free</small></button>';
	function say(t) { $("db-status").textContent = t; }
	function hud() {
		var g = run.g; if (!g) return;
		var name = run.md === "l" ? "Level " + run.level : run.md === "d" ? "Daily board" : run.md === "e" ? "Endless" : "Relax";
		var sub = run.demo ? "Showing a solution" : g.lim ? plural(Math.max(0, g.lim - g.n), "shot") + " left" : plural(g.n, "shot");
		if (g.press && !run.demo) sub += " · ceiling in " + (g.press - g.n % g.press);
		$("db-hname").textContent = name; $("db-hsub").textContent = sub; $("db-hsub").classList.toggle("low", !!(g.lim && !run.demo && !g.over && g.lim - g.n <= 5)); $("db-hscore").textContent = num(g.sc);
		$("db-hst").textContent = g.streak > 1 ? "streak ×" + g.streak : "points";
		var c = $("db-hcoins"), t = num(g.coins); if (c.textContent !== t) { c.textContent = t; var box = $("db-hcoin"); box.classList.remove("bump"); void box.offsetWidth; box.classList.add("bump"); }
	}
	function canTool(t) {
		var g = run.g; if (!g || run.demo) return false;
		if (t === "undo") return !!(g.over !== "win" && g.hist.length && g.hist[g.hist.length - 1].coins >= D.COST.undo);
		if (g.over) return false;
		if (g.sp && t === ["rainbow", "bomb", "fire"][g.sp - D.RAINBOW]) return true;
		if (g.coins < D.COST[t]) return false;
		if (t === "hint") return run.md === "l" || run.md === "z";
		if (t === "aim") return !g.aim;
		if (t === "dye" || t === "rainbow" || t === "bomb" || t === "fire") return !g.sp;
		return true;
	}
	function tools() {
		var g = run.g;
		[].forEach.call($("db-tools").children, function (b) {
			var t = b.getAttribute("data-tool"); if (!t) return; var on = run.tool === t || (t === "aim" && g && g.aim > 0) || (g && g.sp && t === ["rainbow", "bomb", "fire"][g.sp - D.RAINBOW]);
			b.setAttribute("aria-disabled", canTool(t) || on ? "false" : "true"); b.setAttribute("aria-pressed", on ? "true" : "false");
			b.querySelector("small").textContent = t === "aim" && g && g.aim ? "×" + g.aim : D.COST[t];
		});
	}
	var wish = "";
	function useTool(t) {
		var g = run.g; if (!g) return;
		if (fly) { wish = t; return; }                                  // pressed while a shot is in the air: do it when it lands
		if (run.demo) return toast("This is the computer playing. Press ☰ to stop it.");
		if (run.tool === t) { run.tool = null; pal(); tools(); dirty = true; return; }
		if (g.sp && t === ["rainbow", "bomb", "fire"][g.sp - D.RAINBOW]) { doAct(A.cancel); return; }
		if (!canTool(t)) {
			if (g.over && t !== "undo") return;
			if (t === "undo" && !g.hist.length) return toast("Nothing to undo yet.");
			if (t === "hint" && run.md !== "l" && run.md !== "z") return toast("No hints in ranked games: it would not be fair.");
			if (g.sp) return toast("Shoot what is loaded first, or press it again to hand it back.");
			if (t === "aim" && g.aim) return toast("Long aim is already on.");
			snd("no"); return toast("That costs " + D.COST[t] + " coins and you have " + num(g.coins) + ". Burst some bubbles first.");
		}
		if (t === "dye" || t === "brush" || t === "bucket") {
			run.tool = t; var c = D.colours(g); run.col = t === "dye" ? 0 : c.indexOf(g.load) >= 0 ? g.load : c[0] || 1; run.cursor = -1; pal(); tools(); dirty = true; return;
		}
		if (t === "hint") return hint();
		doAct(A[t]);
	}
	$("db-tools").addEventListener("click", function (e) { var b = e.target.closest("button"), t = b && b.getAttribute("data-tool"); if (t) useTool(t); else if (b) look(); });
	function pal() {
		var p = $("db-pal"), t = run.tool, g = run.g;
		if (!t || !g || g.over) { p.hidden = true; run.tool = g && g.over ? null : t; return; }
		var cols = D.colours(g).filter(function (c) { return t !== "dye" || c !== g.load; });
		p.innerHTML = "<p>" + (t === "dye" ? "Which colour do you want to shoot?" : t === "brush" ? "Pick a colour, then the bubble to paint" : "Pick a colour, then the group to paint") + "</p><div>" + cols.map(function (c) { return '<button type="button" data-c="' + c + '" aria-pressed="' + (c === run.col) + '" aria-label="' + NAMES[c] + '" title="' + NAMES[c] + '"></button>'; }).join("") + '<button type="button" class="x" data-c="0" aria-label="Cancel" title="Cancel (Esc)">✕</button></div>';
		[].forEach.call(p.querySelectorAll("[data-c]"), function (b) { var c = +b.getAttribute("data-c"); if (c) { var k = document.createElement("canvas"), px = 80; k.width = k.height = px; k.getContext("2d").drawImage(sprite(c, px), 0, 0, px, px); b.appendChild(k); } });
		p.hidden = false;
	}
	$("db-pal").addEventListener("click", function (e) {
		var b = e.target.closest("[data-c]"); if (!b) return; var c = +b.getAttribute("data-c");
		pickCol(c);
	});
	function pickCol(c) {
		if (!c) { run.tool = null; pal(); tools(); dirty = true; return; }
		if (run.tool === "dye") { run.tool = null; doAct(A.dye + c); pal(); return; }
		run.col = c; pal(); dirty = true;
	}
	function paint(cell) {
		var g = run.g, t = run.tool, k = cell >= 0 ? g.b[cell] : 0;
		if (!k) return;
		if (!D.isCol(k)) return toast(k === D.STONE ? "A stone will not take any colour." : k === D.PURSE ? "That is a purse: burst something next to it." : k === D.STEEL ? "That is the ceiling." : "It is frozen: burst something next to it first.");
		if (k === run.col) return toast("That one is " + NAMES[k] + " already.");
		run.tool = null;
		if (t === "bucket" && !doAct(A.bucket)) return;
		doAct(D.paintCode(cell, run.col)); pal(); tools();
	}
	function hint() {
		if (!doAct(A.hint)) return;
		var g = run.g, best = null;
		D.moves(g, 10).slice(0, 8).forEach(function (m) { var v = m.val; if (!m.g.over) { var n = D.moves(m.g, 40)[0]; if (n) v = n.val; } if (!best || v > best.v) best = { v: v, m: m }; });
		if (!best) return;
		var c = best.m.codes, a = c[c.length - 1], sw = c.length > 1;
		run.hint = { a: a, swap: sw, tr: D.trace(g, a) }; run.aim = a; dirty = true;
		say(sw ? "Swap your two bubbles first, then shoot along the gold line." : "Shoot along the gold line."); tip(sw ? "Swap your two bubbles first, then shoot along the gold line" : "Shoot along the gold line", 5);
	}

	/* short tips on the stage, each shown once */
	var tipT = 0;
	function tip(t, s) { var e = $("db-tip"); e.textContent = t; e.hidden = false; tipT = s || 6; }
	function hideTip() { $("db-tip").hidden = true; tipT = 0; }
	var COACH = { 1: COARSE ? "Drag to aim, let go to shoot. Match three of a colour!" : "Move to aim, click to shoot. Match three of a colour!", 2: "Every burst pays coins. Wrong colour? Press the dye bottle and change it.", 3: "From here on the line is short: guess the rest. " + (COARSE ? "Tap" : "Click") + " the shooter to swap your two bubbles", 5: "Gold purses hold 10 coins: burst something next to one", 6: "The brush paints a bubble on the board. Make your own matches!", 14: "Frozen bubbles melt when something bursts beside them", 19: "Stones never match: make them fall", 21: "The ceiling comes down as you shoot. Watch the counter!" };
	function coach() { var k = run.md === "l" ? run.level : run.md, t = run.md === "l" ? COACH[run.level] : run.md === "d" ? "50 shots. Every coin left at the end is worth 5 points" : ""; if (t && !S.tips[k] && !run.g.n) { S.tips[k] = 1; tip(t, 7); } else hideTip(); }

	/* ---------- size ---------- */
	var G = { w: 0, h: 0, u: 20, x: 0, y: 0, dpr: 1, wide: false };
	var UH = D.SY + 2.1;
	function layout() {
		var w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
		var wide = w - Math.min(h / UH, 60) * D.W >= 260 && w > h, T = $("db-tools"), H = $("db-hud"), st = stage.style;
		G.w = w; G.h = h; G.wide = wide; stage.classList.toggle("is-wide", wide); view.classList.toggle("db-wide", wide);
		if (wide) {
			G.u = h / UH; G.x = (w - G.u * D.W) / 2; G.y = 0;
			var side = Math.min(G.x - 14, 210), cols = h < 560 ? 3 : 2, tw = Math.min(G.x - 14, cols === 3 ? 230 : 190);
			st.setProperty("--db-hw", side + "px"); st.setProperty("--db-hx", Math.max(6, G.x - side - 10) + "px");
			T.style.cssText = "grid-template-columns:repeat(" + cols + ",1fr);left:" + (G.x + G.u * D.W + 8) + "px;top:6px;width:" + tw + "px;";
			$("db-pal").style.cssText = "bottom:8px;"; 
		} else {
			var top = view.classList.contains("mes-pfill") && $("db-vbar").offsetHeight ? 98 : 58, two = h - top - 60 - UH * w / D.W >= 76, tb = two ? 138 : 60;
			G.u = Math.min(w / D.W, (h - top - tb) / UH); G.x = (w - G.u * D.W) / 2;
			G.y = top + Math.max(0, (h - top - tb - G.u * UH) / 2);
			st.setProperty("--db-hw", (w - 12) + "px"); st.setProperty("--db-hx", "6px");
			T.style.cssText = "grid-template-columns:repeat(" + (two ? 5 : 9) + ",1fr);left:4px;right:4px;bottom:4px;";
			T.classList.toggle("two", two);
			$("db-pal").style.cssText = "bottom:" + (tb + 4) + "px;"; 
		}
		$("db-tip").style.bottom = Math.round(h - G.y - (D.SY - 2.6) * G.u) + "px";
		G.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
		cv.width = Math.round(w * G.dpr); cv.height = Math.round(h * G.dpr); dirty = true;
	}
	if (window.ResizeObserver) new ResizeObserver(layout).observe(stage);
	window.addEventListener("resize", layout);

	/* ---------- pictures ---------- */
	var VIVID = ["#fff", "#f2354a", "#ffc21a", "#2fb84f", "#2e6bf6", "#a04be8", "#1fd0dc", "#ff7fc4"];
	var VDARK = ["#999", "#8e0f22", "#b46a00", "#0f6a2a", "#12328f", "#561c97", "#07707c", "#b72a78"];
	/* the drawn look has print colours of its own */
	var PRINT = ["#fff", "#d8493c", "#ecb53f", "#5aa566", "#3f78b8", "#8a62a8", "#6cc3bd", "#ee9bb4"], PDARK = ["#999", "#8f2a20", "#a8761a", "#2f6a3b", "#244a78", "#553a6c", "#357a75", "#b05a76"];
	var COL = VIVID, DARK = VDARK;
	function inks(fi) { COL = fi === "ink" ? PRINT : VIVID; DARK = fi === "ink" ? PDARK : VDARK; }
	function isDark() { return document.body.classList.contains("dark-mode"); }
	/* paper is a light page in the light theme and a dark one in the dark theme; every other background is dark */
	function pen() { return S.look.bg === "paper" && !isDark() ? "#2b2622" : "#f6eedd"; }
	function dress() { inks(S.look.fi); stage.classList.toggle("is-paper", S.look.bg === "paper"); cache = {}; dirty = true; }
	if (window.MutationObserver) new MutationObserver(function () { dirty = true; if (ovEl.querySelector(".db-lks")) drawLooks(); }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
	var pics = {}, bgs = {};
	["dye", "brush", "bucket", "rainbow", "bomb", "fire", "coin", "purse", "stone"].forEach(function (n) { var i = new Image(); i.onload = function () { pics[n] = i; cache = {}; dirty = true; if (run.tool) pal(); }; i.src = INK.uri(n); });
	var cache = {};
	function shape(c, x, y, r, k) {                                     // one shape per colour, for people who cannot tell the colours apart
		var i, a; c.beginPath();
		if (k === 1) { c.moveTo(x, y + r); c.bezierCurveTo(x - r * 1.7, y - r * 0.2, x - r * 0.7, y - r * 1.3, x, y - r * 0.4); c.bezierCurveTo(x + r * 0.7, y - r * 1.3, x + r * 1.7, y - r * 0.2, x, y + r); }
		else if (k === 2) for (i = 0; i < 10; i++) { a = -Math.PI / 2 + i * Math.PI / 5; c.lineTo(x + Math.cos(a) * (i % 2 ? r * 0.48 : r * 1.1), y + Math.sin(a) * (i % 2 ? r * 0.48 : r * 1.1)); }
		else if (k === 3) { c.moveTo(x, y - r); c.lineTo(x + r, y + r * 0.8); c.lineTo(x - r, y + r * 0.8); }
		else if (k === 4) c.rect(x - r * 0.78, y - r * 0.78, r * 1.56, r * 1.56);
		else if (k === 5) { c.moveTo(x, y - r * 1.1); c.lineTo(x + r * 0.95, y); c.lineTo(x, y + r * 1.1); c.lineTo(x - r * 0.95, y); }
		else if (k === 6) { c.moveTo(x, y - r * 1.15); c.bezierCurveTo(x + r * 0.5, y - r * 0.3, x + r * 0.9, y, x + r * 0.8, y + r * 0.4); c.arc(x, y + r * 0.3, r * 0.8, 0, Math.PI); c.bezierCurveTo(x - r * 0.9, y, x - r * 0.5, y - r * 0.3, x, y - r * 1.15); }
		else { var t = r * 0.34; [[-t, -r], [t, -r], [t, -t], [r, -t], [r, t], [t, t], [t, r], [-t, r], [-t, t], [-r, t], [-r, -t], [-t, -t]].forEach(function (p) { c.lineTo(x + p[0], y + p[1]); }); }
		c.closePath();
	}
	var SHAPES = { round: "Round", square: "Square", block: "Block", heart: "Heart", star: "Star", tri: "Triangle", diamond: "Diamond", gem: "Gem", hex: "Hexagon", flower: "Flower" };
	var FINISH = { ink: "Ink", glossy: "Glossy", clear: "Clear", matte: "Plain", pixel: "Pixels", metal: "Metal", neon: "Neon", candy: "Candy", face: "Faces" };
	var BACKS = { paper: "Paper", night: "Workshop", blocks: "Block world", candy: "Candy land", space: "Space", sea: "Under the sea", plain: "Dark" };
	/* name, shape, finish, background */
	var THEMES = { ink: ["Ink on paper", "round", "ink", "paper"], classic: ["Glossy", "round", "glossy", "night"], blocks: ["Block world", "block", "pixel", "blocks"], glass: ["Clear bubbles", "round", "clear", "sea"], hearts: ["Hearts", "heart", "glossy", "candy"], jewels: ["Jewels", "gem", "metal", "space"], neon: ["Neon", "round", "neon", "plain"], sweets: ["Sweets", "round", "candy", "candy"], faces: ["Funny faces", "round", "face", "sea"], stars: ["Stars", "star", "glossy", "space"], toys: ["Toy shapes", "tri", "matte", "candy"] };
	if (!SHAPES[S.look.sh]) S.look.sh = "round"; if (!FINISH[S.look.fi]) S.look.fi = "ink"; if (!BACKS[S.look.bg]) S.look.bg = "paper";
	dress();
	function poly(c, m, R, n, a0, inner) { var i, a, q, k = inner ? n * 2 : n; for (i = 0; i < k; i++) { a = a0 + i * 2 * Math.PI / k; q = inner && i % 2 ? R * inner : R; c.lineTo(m + Math.cos(a) * q, m + Math.sin(a) * q); } }
	/* the outline of a bubble, about as big as the round one so that neighbours still touch */
	function outline(c, m, R, sh) {
		var q = R * 0.88, i;
		c.beginPath();
		if (sh === "block") c.rect(m - q, m - q, q * 2, q * 2);
		else if (sh === "square") { var z = q * 0.36; c.moveTo(m - q + z, m - q); c.arcTo(m + q, m - q, m + q, m + q, z); c.arcTo(m + q, m + q, m - q, m + q, z); c.arcTo(m - q, m + q, m - q, m - q, z); c.arcTo(m - q, m - q, m + q, m - q, z); }
		else if (sh === "heart") { c.moveTo(m, m + R * 0.98); c.bezierCurveTo(m - R * 1.75, m - R * 0.12, m - R * 0.78, m - R * 1.45, m, m - R * 0.5); c.bezierCurveTo(m + R * 0.78, m - R * 1.45, m + R * 1.75, m - R * 0.12, m, m + R * 0.98); }
		else if (sh === "star") poly(c, m, R * 1.02, 5, -Math.PI / 2, 0.56);
		else if (sh === "tri") { c.moveTo(m, m - R * 0.98); c.lineTo(m + R, m + R * 0.82); c.lineTo(m - R, m + R * 0.82); }
		else if (sh === "diamond") { c.moveTo(m, m - R); c.lineTo(m + R * 0.86, m); c.lineTo(m, m + R); c.lineTo(m - R * 0.86, m); }
		else if (sh === "gem") { c.moveTo(m - R * 0.58, m - R * 0.78); c.lineTo(m + R * 0.58, m - R * 0.78); c.lineTo(m + R, m - R * 0.22); c.lineTo(m, m + R * 0.96); c.lineTo(m - R, m - R * 0.22); }
		else if (sh === "hex") poly(c, m, R, 6, -Math.PI / 2);
		else if (sh === "flower") for (i = 0; i < 6; i++) { var a = i * Math.PI / 3; c.moveTo(m + Math.cos(a) * R * 0.58 + R * 0.41, m + Math.sin(a) * R * 0.58); c.arc(m + Math.cos(a) * R * 0.58, m + Math.sin(a) * R * 0.58, R * 0.41, 0, 7); }
		else c.arc(m, m, R, 0, 7);
		if (sh === "flower") { c.moveTo(m + R * 0.6, m); c.arc(m, m, R * 0.6, 0, 7); } else c.closePath();
	}
	var FLOOR = { heart: 0.02, tri: 0.2, gem: -0.12, star: 0.05 };      // where the middle of each shape looks to be
	function sprite(k, px) { px = Math.max(8, Math.round(px)); var id = k + "|" + px; return cache[id] || (cache[id] = paintSprite(k, px, S.look)); }
	function paintSprite(k, px, L) { inks(L.fi); var e = paintOne(k, px, L); inks(S.look.fi); return e; }
	function paintOne(k, px, L) {
		var e = document.createElement("canvas"); e.width = e.height = px; var c = e.getContext("2d"), m = px / 2, R = px * 0.485, col = D.colOf(k), g, i, j;
		var pic = { 8: "stone", 9: "purse", 20: "rainbow", 21: "bomb", 22: "fire" }[k];
		if (pic && pics[pic]) { c.drawImage(pics[pic], 0, 0, px, px); return e; }
		if (k === D.STEEL) { g = c.createLinearGradient(0, 0, 0, px); g.addColorStop(0, "#8d86a8"); g.addColorStop(0.5, "#5b5478"); g.addColorStop(1, "#38325a"); c.fillStyle = g; c.fillRect(0, px * 0.06, px, px * 0.88); c.fillStyle = "#c9c3e0"; c.beginPath(); c.arc(m, m, px * 0.1, 0, 7); c.fill(); return e; }
		var A1 = COL[col] || "#8b93a5", A2 = DARK[col] || "#3a4050", fi = L.fi, round = L.sh === "round", my = m + R * (FLOOR[L.sh] || 0);
		function edge(w, style) { c.save(); outline(c, m, R, L.sh); c.clip(); outline(c, m, R, L.sh); c.lineWidth = w * 2; c.lineJoin = "round"; c.strokeStyle = style; c.stroke(); c.restore(); }
		if (fi === "ink") {
			/* flat colour printed a hair off the pen line, a few shading strokes, one mark of light */
			var lw = Math.max(1.1, px * 0.05), ro = R - lw * 0.75; R = ro;
			c.save(); if (round) INK.wobble(c, m, m, R, col + 2); else outline(c, m, R, L.sh); c.fillStyle = A1; c.fill(); c.clip();
			c.globalAlpha = 0.5; c.strokeStyle = A2; c.lineWidth = px * 0.035; c.lineCap = "round";
			for (i = 0; i < 4; i++) { c.beginPath(); c.moveTo(m + R * (0.98 - i * 0.02), my + R * (0.08 + i * 0.24)); c.lineTo(m + R * (0.52 - i * 0.18), my + R * (0.5 + i * 0.2)); c.stroke(); }
			c.globalAlpha = 1; c.restore();
			c.lineJoin = "round"; c.lineCap = "round"; c.strokeStyle = INK.K; c.lineWidth = lw; if (round) INK.wobble(c, m, m, R, col + 2); else outline(c, m, R, L.sh); c.stroke();
			if (round) { c.strokeStyle = "rgba(255,252,240,0.9)"; c.lineWidth = px * 0.055; c.beginPath(); c.arc(m, m, R * 0.72, 3.55, 4.35); c.stroke(); }
			if (S.sym && col) { shape(c, m, my + R * 0.06, R * (round ? 0.42 : 0.36), col); c.fillStyle = "#fdf7ea"; c.fill(); c.strokeStyle = INK.K; c.lineWidth = Math.max(0.8, px * 0.028); c.stroke(); }
			if (k > D.ICE) { c.save(); outline(c, m, R, L.sh); c.clip(); c.fillStyle = "rgba(226,240,244,0.62)"; c.fillRect(0, 0, px, px); c.strokeStyle = INK.K; c.globalAlpha = 0.75; c.lineWidth = Math.max(1, px * 0.03); [[0.1, 0.35, 0.5, 0.2], [0.5, 0.2, 0.62, 0.55], [0.62, 0.55, 0.95, 0.62], [0.62, 0.55, 0.4, 0.95]].forEach(function (l) { c.beginPath(); c.moveTo(l[0] * px, l[1] * px); c.lineTo(l[2] * px, l[3] * px); c.stroke(); }); c.restore(); }
			return e;
		}
		c.save(); outline(c, m, R, L.sh); c.clip();
		if (fi === "clear") {
			c.globalAlpha = 0.3; c.fillStyle = A1; c.fillRect(0, 0, px, px); c.globalAlpha = 1;
			g = c.createRadialGradient(m, my, R * 0.35, m, my, R); g.addColorStop(0, "rgba(255,255,255,0.06)"); g.addColorStop(1, A1); c.globalAlpha = 0.75; c.fillStyle = g; c.fillRect(0, 0, px, px); c.globalAlpha = 1;
		} else if (fi === "neon") { c.fillStyle = "#0b0718"; c.fillRect(0, 0, px, px); c.globalAlpha = 0.28; c.fillStyle = A1; c.fillRect(0, 0, px, px); c.globalAlpha = 1; }
		else if (fi === "metal") { g = c.createLinearGradient(0, 0, px, px); [[0, "#fff"], [0.16, A1], [0.42, A2], [0.55, A1], [0.68, "#fff"], [0.8, A1], [1, A2]].forEach(function (z) { g.addColorStop(z[0], z[1]); }); c.fillStyle = g; c.fillRect(0, 0, px, px); c.globalAlpha = 0.35; c.fillStyle = A1; c.fillRect(0, 0, px, px); c.globalAlpha = 1; }
		else if (fi === "candy") {
			c.fillStyle = A1; c.fillRect(0, 0, px, px); c.fillStyle = "rgba(255,255,255,0.72)";
			for (i = 0; i < 6; i++) { c.beginPath(); c.moveTo(m, my); for (j = 0; j <= 8; j++) { var t = i * Math.PI / 3 + j * 0.11; c.lineTo(m + Math.cos(t) * px * j / 9, my + Math.sin(t) * px * j / 9); } for (j = 8; j >= 0; j--) { t = i * Math.PI / 3 + 0.42 + j * 0.11; c.lineTo(m + Math.cos(t) * px * j / 9, my + Math.sin(t) * px * j / 9); } c.fill(); }
		} else if (fi === "pixel") {
			/* 8 x 8 squares, a pattern of its own for each colour (bricks, sand, grass, water, crystal, ore, blossom) */
			var q = px / 8, seed = col * 7919 + 13;
			for (i = 0; i < 8; i++) for (j = 0; j < 8; j++) {
				seed = (seed * 48271) % 2147483647; var u = seed % 100, tone = u < 30 ? 1 : u < 44 ? 2 : 0;
				if (col === 1) tone = i % 4 === 3 || (j + (i >> 2) * 4) % 8 === 3 ? 3 : u < 30 ? 1 : 0;
				else if (col === 3) tone = i < 2 + (seed >> 7) % 2 ? 2 : u < 35 ? 1 : 0;
				else if (col === 4) tone = (i + (j >> 1)) % 4 === 0 ? 2 : u < 25 ? 1 : 0;
				else if (col === 5) tone = (i + j) % 5 === 0 ? 2 : (i - j + 8) % 5 === 0 ? 3 : 0;
				else if (col === 6) tone = u < 22 ? 2 : u < 40 ? 3 : 0;
				c.fillStyle = A1; c.fillRect(j * q, i * q, q + 0.6, q + 0.6);
				if (tone) { c.globalAlpha = tone === 1 ? 0.28 : tone === 2 ? 0.4 : 0.6; c.fillStyle = tone === 2 ? "#fff" : A2; c.fillRect(j * q, i * q, q + 0.6, q + 0.6); c.globalAlpha = 1; }
			}
		} else {
			g = c.createRadialGradient(m, my, R * 0.1, m, my, R * 1.05); g.addColorStop(0, A1); g.addColorStop(fi === "matte" ? 0.9 : 0.68, A1); g.addColorStop(1, A2); c.fillStyle = g; c.fillRect(0, 0, px, px);
			if (fi !== "matte") { g = c.createRadialGradient(m, px * 0.92, 0, m, px * 0.92, R * 0.95); g.addColorStop(0, "rgba(255,255,255,0.42)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(0, 0, px, px); }   // light through the glass
		}
		c.restore();
		if (fi === "pixel") { edge(px * 0.045, A2); }
		else if (fi === "neon") { c.save(); outline(c, m, R * 0.86, L.sh); c.lineJoin = "round"; c.shadowColor = A1; c.shadowBlur = px * 0.12; c.strokeStyle = A1; c.lineWidth = px * 0.085; c.stroke(); c.shadowBlur = 0; c.strokeStyle = "rgba(255,255,255,0.8)"; c.lineWidth = px * 0.025; c.stroke(); c.restore(); }
		else { edge(px * (fi === "clear" ? 0.05 : 0.03), fi === "clear" ? A1 : round ? "rgba(255,255,255,0.35)" : A2); if (!round) { c.globalAlpha = 0.5; edge(px * 0.012, "#fff"); c.globalAlpha = 1; } }
		if (fi === "face" && col) {
			var ey = my - R * 0.12, ex = R * 0.32; c.fillStyle = "#fff"; [-1, 1].forEach(function (s) { c.beginPath(); c.ellipse(m + s * ex, ey, R * 0.24, R * 0.29, 0, 0, 7); c.fill(); });
			c.fillStyle = "#1b1430"; [-1, 1].forEach(function (s) { c.beginPath(); c.arc(m + s * ex + R * 0.05 * (col % 3 - 1), ey + R * 0.05, R * 0.13, 0, 7); c.fill(); });
			c.strokeStyle = c.fillStyle; c.lineCap = "round"; c.lineWidth = Math.max(1, R * 0.09); c.beginPath();
			if (col === 2) { c.arc(m, my + R * 0.36, R * 0.13, 0, 7); c.fill(); } else if (col === 4) { c.moveTo(m - R * 0.22, my + R * 0.42); c.lineTo(m + R * 0.22, my + R * 0.36); c.stroke(); } else if (col === 6) { c.arc(m, my + R * 0.56, R * 0.24, Math.PI * 1.15, Math.PI * 1.85); c.stroke(); } else { c.arc(m, my + R * 0.22, R * 0.3, Math.PI * 0.12, Math.PI * 0.88); if (col === 1 || col === 7) { c.closePath(); c.fill(); } else c.stroke(); }
			if (col === 5) { c.lineWidth = R * 0.08; c.beginPath(); c.moveTo(m - ex * 1.6, ey - R * 0.42); c.lineTo(m - ex * 0.4, ey - R * 0.28); c.moveTo(m + ex * 1.6, ey - R * 0.42); c.lineTo(m + ex * 0.4, ey - R * 0.28); c.stroke(); }
		}
		if (S.sym && col && fi !== "face") { shape(c, m, my + R * 0.06, R * (round ? 0.44 : 0.34), col); c.fillStyle = "rgba(255,255,255,0.9)"; c.fill(); c.strokeStyle = A2; c.globalAlpha = 0.7; c.lineWidth = Math.max(0.7, px * 0.025); c.stroke(); c.globalAlpha = 1; }
		if (/^(glossy|clear|face|candy)$/.test(fi)) { c.save(); outline(c, m, R, L.sh); c.clip(); g = c.createLinearGradient(0, px * 0.06, 0, px * 0.42); g.addColorStop(0, "rgba(255,255,255,0.85)"); g.addColorStop(1, "rgba(255,255,255,0.05)"); c.fillStyle = g; c.beginPath(); c.ellipse(m * 0.86, px * 0.2, R * (round ? 0.55 : 0.4), R * (round ? 0.27 : 0.16), -0.25, 0, 7); c.fill(); c.restore(); }
		if (k > D.ICE) {
			c.save(); outline(c, m, R, L.sh); c.clip(); c.fillStyle = "rgba(214,240,255,0.5)"; c.fillRect(0, 0, px, px); c.strokeStyle = "rgba(255,255,255,0.95)"; c.lineWidth = Math.max(1, px * 0.045);
			[[0.1, 0.35, 0.5, 0.2], [0.5, 0.2, 0.62, 0.55], [0.62, 0.55, 0.95, 0.62], [0.62, 0.55, 0.4, 0.95], [0.5, 0.2, 0.8, 0.05]].forEach(function (l) { c.beginPath(); c.moveTo(l[0] * px, l[1] * px); c.lineTo(l[2] * px, l[3] * px); c.stroke(); }); c.restore();
			edge(Math.max(1.5, px * 0.06), "#e6f7ff");
		}
		return e;
	}
	/* the picture behind the board, filling w x h */
	function backdrop(c, id, w, h) {
		if (id === "paper") {
			/* drawn once per size and theme */
			var key = "paper" + Math.round(w) + "x" + Math.round(h) + isDark(), q = G.dpr || 1, sheet = bgs[key];
			if (!sheet) { if (w > 200) Object.keys(bgs).forEach(function (z) { if (/^paper/.test(z) && !/^paper(72|180)x/.test(z)) delete bgs[z]; }); sheet = bgs[key] = document.createElement("canvas"); sheet.width = Math.round(w * q); sheet.height = Math.round(h * q); var sc = sheet.getContext("2d"); sc.scale(q, q); INK.paper(sc, w, h, isDark()); }
			c.drawImage(sheet, 0, 0, w, h); return;
		}
		var i = bgs[id]; c.fillStyle = "#120c26"; c.fillRect(0, 0, w, h);
		if (id === "plain") return;
		if (!i) { i = bgs[id] = new Image(); i.onload = function () { i.ok = 1; dirty = true; if (ovEl.querySelector(".db-lks")) drawLooks(); }; i.src = IMG + (id === "night" ? "bg.jpg" : "bg-" + id + ".jpg"); }
		if (i.ok) { var s = Math.max(w / i.width, h / i.height); c.drawImage(i, (w - i.width * s) / 2, (h - i.height * s) / 2, i.width * s, i.height * s); }
	}
	function put(k, x, y, s, al) { var d = 2 * G.u * (s || 1), im = sprite(k, 2 * G.u * G.dpr); if (al != null) cx.globalAlpha = al; cx.drawImage(im, G.x + x * G.u - d / 2, G.y + y * G.u - d / 2, d, d); if (al != null) cx.globalAlpha = 1; }
	function burstAt(x, y, col, n) { if (S.calm) n = Math.min(n, 3); for (var i = 0; i < n; i++) { var a = Math.random() * 6.28, v = 4 + Math.random() * 13; bits.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4, c: COL[col] || "#aeb4c4", r: 0.12 + Math.random() * 0.24, t: 0, l: 0.45 + Math.random() * 0.35 }); } }
	function splash(cell, off, col, wait) { var r = (cell / D.COLS) | 0; burstAt(D.cx(off, r, cell % D.COLS), D.cy(r), col, 7); }

	function draw() {
		var g = run.g, d = G.dpr, u = G.u, i, x, y; if (!G.w) return;
		cx.setTransform(d, 0, 0, d, 0, 0); cx.clearRect(0, 0, G.w, G.h);
		backdrop(cx, S.look.bg, G.w, G.h);
		if (shake > 0) cx.translate((Math.random() - 0.5) * shake * 26, (Math.random() - 0.5) * shake * 26);
		/* the board */
		var ppr = S.look.bg === "paper", ink = pen(); cx.fillStyle = ppr ? (isDark() ? "rgba(12,18,23,0.45)" : "rgba(255,252,243,0.72)") : "rgba(14,8,34,0.62)"; cx.fillRect(G.x, G.y, u * D.W, u * UH);
		cx.strokeStyle = ppr ? ink : "rgba(190,170,255,0.4)"; cx.lineWidth = ppr ? 2 : 1.5; cx.beginPath(); cx.moveTo(G.x, G.y); cx.lineTo(G.x, G.y + u * UH); cx.moveTo(G.x + u * D.W, G.y); cx.lineTo(G.x + u * D.W, G.y + u * UH); cx.stroke();
		var low = -1; for (i = D.N - 1; i >= 0; i--) if (V.b[i]) { low = (i / D.COLS) | 0; break; }
		var ly = G.y + (D.cy(D.DEAD) - 1) * u, near = low >= D.DEAD - 3;
		cx.setLineDash([u * 0.5, u * 0.5]); cx.strokeStyle = near ? (ppr ? "#d8493c" : "rgba(255,95,110,0.95)") : ppr ? ink : "rgba(255,255,255,0.28)"; cx.lineWidth = near ? 2.5 : 1.5; cx.globalAlpha = ppr && !near ? 0.4 : 1; cx.beginPath(); cx.moveTo(G.x, ly); cx.lineTo(G.x + u * D.W, ly); cx.stroke(); cx.setLineDash([]); cx.globalAlpha = 1;
		cx.save(); cx.beginPath(); cx.rect(G.x, G.y, u * D.W, u * UH); cx.clip();
		for (i = 0; i < D.N; i++) if (V.b[i]) { var r = (i / D.COLS) | 0; put(V.b[i], D.cx(V.off, r, i % D.COLS), D.cy(r) + slide); }
		dying.forEach(function (o) { if (o.t < 0) put(o.k, o.x, o.y); else put(o.k, o.x, o.y, 1 + o.t * 3.4, Math.max(0, 1 - o.t * 7)); });
		falling.forEach(function (o) { put(o.k, o.x, o.y); });
		cx.restore();
		if (g) {
			if (run.tool && run.tool !== "dye" && !g.over) aimPaint(g);
			else if (!fly && !g.over && !run.demo && ovEl.hidden && !(ptr && ptr.off)) guide(g);
			shooter(g);
		}
		if (fly) { var p = flyAt(); if (fly.ev.kind === D.FIRE) burstAt(p[0], p[1] + 0.6, 2, 1); put(fly.ev.kind, p[0], p[1], fly.ev.kind === D.FIRE ? 1.25 : 1); }
		bits.forEach(function (b) { cx.globalAlpha = Math.max(0, 1 - b.t / b.l); cx.fillStyle = b.c; if (S.look.fi === "pixel") { cx.fillRect(G.x + (b.x - b.r) * u, G.y + (b.y - b.r) * u, b.r * u * 2, b.r * u * 2); return; } cx.beginPath(); cx.arc(G.x + b.x * u, G.y + b.y * u, b.r * u, 0, 7); cx.fill(); }); cx.globalAlpha = 1;
		var hc = $("db-hcoin"), tx = hc.offsetLeft + $("db-hud").offsetLeft + 20, ty = hc.offsetTop + $("db-hud").offsetTop + hc.offsetHeight / 2;
		coins.forEach(function (c) { if (c.t < 0) return; var k = c.t / 0.6, e = k * k; x = (G.x + c.x * u) * (1 - e) + tx * e; y = (G.y + c.y * u) * (1 - e) + ty * e - Math.sin(k * 3.14) * 30; var z = 22; if (pics.coin) cx.drawImage(pics.coin, x - z / 2, y - z / 2, z, z); else { cx.fillStyle = "#ffd34d"; cx.beginPath(); cx.arc(x, y, 9, 0, 7); cx.fill(); } });
		cx.textAlign = "center"; cx.lineJoin = "round";
		texts.forEach(function (t) { var fs = Math.max(16, u * (t.big ? 1.9 : 1.25)); cx.font = "800 " + fs + "px system-ui, sans-serif"; cx.globalAlpha = Math.min(1, (1.2 - t.t) * 3); y = G.y + t.y * u - t.t * u * 2; x = Math.max(G.x + fs * 2.2, Math.min(G.x + u * D.W - fs * 2.2, G.x + t.x * u)); if (t.big) x = G.x + u * 11; cx.strokeStyle = "rgba(10,5,25,0.85)"; cx.lineWidth = fs * 0.22; cx.strokeText(t.s, x, y); cx.fillStyle = "#fff"; cx.fillText(t.s, x, y); cx.globalAlpha = 1; });
	}
	/* the dotted aim line. Normal: a short stretch from the shooter that fades out, so judging the rest is the game (the first two levels, a shown
	   hint, Relax and the "whole line" switch show more). Whole line: to where the bubble sticks, over one bounce. Long aim: every bounce. */
	var SHORT = 7.5;
	function guide(g) {
		var h = run.hint && !run.hint.swap && run.hint.a === run.aim || run.hint && run.hint.swap, all = g.aim > 0 || !!h, whole = all || S.full || run.md === "z" || run.md === "l" && run.level <= 2;
		var tr = D.trace(g, run.aim, g.sp === D.FIRE), p = tr.pts, full = all || whole && p.length <= 3, i, u = G.u, col = h ? (S.look.bg === "paper" && !isDark() ? "#c98a14" : "#ffd34d") : g.sp ? pen() : COL[g.load];
		var max = full ? 1e9 : whole ? Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) + Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]) + 3 : SHORT;
		var len = 0, next = 2.1, rim = S.look.bg === "paper" ? pen() : "rgba(255,255,255,0.7)"; cx.fillStyle = col;
		for (i = 1; i < p.length; i++) {
			var dx = p[i][0] - p[i - 1][0], dy = p[i][1] - p[i - 1][1], L = Math.hypot(dx, dy);
			while (next < len + L && next < max) { var k = (next - len) / L, X = G.x + (p[i - 1][0] + dx * k) * u, Y = G.y + (p[i - 1][1] + dy * k) * u; cx.globalAlpha = whole ? 0.95 : Math.max(0.25, 1.1 - next / SHORT); cx.beginPath(); cx.arc(X, Y, Math.max(2, u * 0.17), 0, 7); cx.fill(); cx.strokeStyle = rim; cx.lineWidth = 0.8; cx.stroke(); next += 1.15; }
			len += L;
		}
		cx.globalAlpha = 1;
		if (full && tr.cell >= 0) { var r = (tr.cell / D.COLS) | 0; put(g.sp || g.load, D.cx(g.off, r, tr.cell % D.COLS), D.cy(r), 0.96, 0.5); }
	}
	function aimPaint(g) {
		if (run.cursor < 0) return;
		var k = g.b[run.cursor]; if (!D.isCol(k)) return;
		(run.tool === "bucket" ? D.group(g, run.cursor) : [run.cursor]).forEach(function (c) { var r = (c / D.COLS) | 0, x = D.cx(g.off, r, c % D.COLS), y = D.cy(r); if (k !== run.col) put(run.col, x, y, 0.96, 0.85); cx.strokeStyle = "#ffd34d"; cx.lineWidth = Math.max(2, G.u * 0.16); cx.beginPath(); cx.arc(G.x + x * G.u, G.y + y * G.u, G.u * 0.95, 0, 7); cx.stroke(); });
	}
	function shooter(g) {
		var u = G.u, x = G.x + D.SX * u, y = G.y + D.SY * u, d = D.dir(run.aim);
		var ppr = S.look.bg === "paper", ink = pen(); cx.fillStyle = ppr ? (isDark() ? "rgba(246,238,221,0.14)" : "rgba(43,38,34,0.10)") : "rgba(120,90,220,0.35)"; if (ppr) INK.wobble(cx, x, y, u * 1.55, 4); else { cx.beginPath(); cx.arc(x, y, u * 1.55, 0, 7); } cx.fill(); cx.strokeStyle = ppr ? ink : "rgba(220,205,255,0.7)"; cx.lineWidth = 2; cx.stroke();
		if (!g.over && !run.tool) { cx.fillStyle = ink; cx.beginPath(); var tx = x + d[0] * u * 2.0, ty = y - d[1] * u * 2.0; cx.moveTo(tx, ty); cx.lineTo(x + d[0] * u * 1.6 - d[1] * u * 0.32, y - d[1] * u * 1.6 - d[0] * u * 0.32); cx.lineTo(x + d[0] * u * 1.6 + d[1] * u * 0.32, y - d[1] * u * 1.6 + d[0] * u * 0.32); cx.fill(); }
		if (g.over && !fly) return;
		var last = g.lim && g.n >= g.lim, hold = fly ? g.next : 0;
		if (!last || fly) { if (!fly) put(g.sp || g.load, D.SX, D.SY); }
		if (!(g.lim && g.lim - g.n < (fly ? 1 : 2)) || g.sp) put(fly ? g.load : g.sp ? g.load : g.next, D.SX - 3.7, D.SY + 0.45, 0.72);
		cx.fillStyle = ink; cx.font = "700 " + Math.max(12, u * 0.95) + "px system-ui, sans-serif"; cx.textAlign = "center"; cx.fillText("⇄", x - u * 2.2, y + u * 0.8);
		if (g.lim) { cx.font = "800 " + Math.max(13, u * 1.05) + "px system-ui, sans-serif"; cx.fillStyle = g.lim - g.n <= 5 ? (ink === "#2b2622" ? "#b3261a" : "#ff9aa5") : ink; cx.textAlign = "left"; cx.fillText("× " + Math.max(0, g.lim - g.n), x + u * 2.3, y + u * 0.8); }
	}

	/* ---------- the clock ---------- */
	var lastT = 0;
	function tick(dt) {
		if (tipT > 0) { tipT -= dt; if (tipT <= 0) hideTip(); }
		var busy = fly || dying.length || falling.length || bits.length || texts.length || coins.length || slide || shake > 0;
		if (fly) stepFly(dt);
		if (slide) { slide += dt * D.H * 6; if (slide > 0) slide = 0; }
		if (shake > 0) shake -= dt;
		dying = dying.filter(function (o) { var b = o.t < 0; o.t += dt; if (b && o.t >= 0) { burstAt(o.x, o.y, D.colOf(o.k), 7); snd("pop", o.i); } return o.t < 0.15; });
		falling = falling.filter(function (o) { o.vy += 62 * dt; o.x += o.vx * dt; o.y += o.vy * dt; if (o.x < 1 && o.vx < 0 || o.x > 21 && o.vx > 0) o.vx = -o.vx; if (o.y > UH - 0.8) { burstAt(o.x, UH - 1, D.colOf(o.k), 5); snd("pop", 6); return false; } return true; });
		bits = bits.filter(function (o) { o.t += dt; o.vy += 26 * dt; o.x += o.vx * dt; o.y += o.vy * dt; return o.t < o.l; });
		if (bits.length > 420) bits.splice(0, bits.length - 420);
		texts = texts.filter(function (o) { o.t += dt; return o.t < 1.2; });
		coins = coins.filter(function (o) { o.t += dt; if (o.t >= 0.6) { snd("coin"); return false; } return true; });
		if (run.demo && !fly && ovEl.hidden && !run.g.over) { run.demo.t -= dt; var nx = run.demo.list[run.demo.i]; if (nx <= D.AMAX) { var df = nx - run.aim; run.aim += Math.sign(df) * Math.min(Math.abs(df), Math.ceil(dt * 1500)); dirty = true; } if (run.demo.t <= 0 && nx != null) { if (nx <= D.AMAX) run.aim = nx; run.demo.i++; run.demo.t = 0.75; doAct(nx); } }
		keysHeld(dt); pad(dt);
		if (busy || dirty) { dirty = false; draw(); }
	}
	function loop(t) { var dt = Math.min(0.05, (t - lastT) / 1000 || 0.016); lastT = t; if (stage.offsetParent !== null) tick(dt); requestAnimationFrame(loop); }

	/* ---------- mouse and touch ---------- */
	var ptr = null;
	function pos(e) { var r = cv.getBoundingClientRect(), z = r.width ? G.w / r.width : 1; return [((e.clientX - r.left) * z - G.x) / G.u, ((e.clientY - r.top) * z - G.y) / G.u]; }
	function aimAt(p) { var dx = p[0] - D.SX, dy = D.SY - p[1]; if (dy < 0.35) dy = 0.35; var a = Math.round(Math.atan2(dx, dy) * 1800 / Math.PI) + D.MID; run.aim = Math.max(D.LOW, Math.min(D.HIGH, a)); dirty = true; }
	/* a finger or mouse this low cannot be a shot: nothing is fired and the line is hidden */
	function tooLow(p) { return p[1] > D.SY - 0.6; }
	function cellAt(p) { var best = -1, bd = 1.35, g = run.g; for (var i = 0; i < D.N; i++) if (g.b[i]) { var r = (i / D.COLS) | 0, d = Math.hypot(D.cx(g.off, r, i % D.COLS) - p[0], D.cy(r) - p[1]); if (d < bd) { bd = d; best = i; } } return best; }
	function onShooter(p) { return Math.hypot(p[0] - D.SX, p[1] - D.SY) < 1.7 || Math.hypot(p[0] - D.SX + 3.7, p[1] - D.SY - 0.45) < 1.6; }
	function shootNow() { if (fly || !run.g || run.g.over || run.demo || !ovEl.hidden) return; doAct(run.aim); }
	function swap() { if (run.demo || fly || run.g.over) return; if (run.g.sp) return toast("Shoot what is loaded first, or press it again to hand it back."); var h = run.hint; if (doAct(A.swap) && h && h.swap) { run.hint = { a: h.a, swap: false, tr: h.tr }; run.aim = h.a; } }
	function track(p) {
		var low = tooLow(p); if (low !== ptr.off) { ptr.off = low; dirty = true; }
		if (low) return;
		aimAt(p); var t = performance.now(); ptr.log.push([t, run.aim, p[0], p[1]]); while (ptr.log.length > 2 && ptr.log[1][0] < t - 90) ptr.log.shift();
	}
	/* lifting a finger rolls it a little: when it only moved slightly in the last moment, shoot where it was before that */
	function steady(q) {
		var l = q.log, t = performance.now(), i = 0; if (!q.touch || l.length < 2) return;
		while (i < l.length - 1 && l[i + 1][0] <= t - 80) i++;
		var a = l[i], b = l[l.length - 1]; if (Math.hypot(a[2] - b[2], a[3] - b[3]) < 1.1) run.aim = a[1];
	}
	cv.addEventListener("pointerdown", function (e) {
		if (e.button) return; e.preventDefault(); wake(); stage.focus({ preventScroll: true });
		if (run.demo) return toast("This is the computer playing. Press ☰ to stop it.");
		var p = pos(e); ptr = { id: e.pointerId, touch: e.pointerType !== "mouse", sh: onShooter(p), off: false, log: [] };
		try { cv.setPointerCapture(e.pointerId); } catch (x) { /* fine */ }
		if (run.tool && run.tool !== "dye") { run.cursor = cellAt(p); dirty = true; return; }
		if (!ptr.sh) { run.hint = null; track(p); }
	});
	cv.addEventListener("pointermove", function (e) {
		var p = pos(e);
		if (run.demo) return;
		if (run.tool && run.tool !== "dye") { var c = cellAt(p); if (c !== run.cursor) { run.cursor = c; dirty = true; } return; }
		if (ptr && ptr.id === e.pointerId) { if (ptr.sh && !onShooter(p) && p[1] < D.SY - 2) ptr.sh = false; if (!ptr.sh) track(p); }
		else if (!ptr && e.pointerType === "mouse" && !run.hint && !tooLow(p)) aimAt(p);
	});
	cv.addEventListener("pointerup", function (e) {
		if (!ptr || ptr.id !== e.pointerId) return; var p = pos(e), was = ptr; ptr = null;
		if (run.tool && run.tool !== "dye") { paint(cellAt(p)); return; }
		if (was.sh) { if (onShooter(p)) swap(); return; }
		dirty = true; if (was.off || tooLow(p) || !was.log.length) { say("Shot cancelled."); return; }
		steady(was);
		shootNow();
	});
	cv.addEventListener("pointercancel", function () { ptr = null; dirty = true; });
	cv.addEventListener("contextmenu", function (e) { e.preventDefault(); });

	/* ---------- keyboard and gamepad ---------- */
	var held = {}, heldT = 0, hover = false;
	stage.addEventListener("pointerenter", function () { hover = true; }); stage.addEventListener("pointerleave", function () { hover = false; });
	function mine(e) {
		if ($("db-p-play").hidden || e.ctrlKey || e.metaKey || e.altKey) return false;
		var t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t && t.isContentEditable) return false;
		return view.classList.contains("mes-pfill") || view.contains(document.activeElement) || (hover && (document.activeElement === document.body || !document.activeElement));
	}
	document.addEventListener("keydown", function (e) {
		if (!mine(e)) return;
		var k = e.key, l = k.toLowerCase();
		if (!ovEl.hidden) { if (k === "Escape" && ovEl.querySelector(".db-x")) { e.preventDefault(); e.stopPropagation(); closeOv(); } else if (/^Arrow/.test(k)) { var bs = [].slice.call(ovEl.querySelectorAll("button")), i = bs.indexOf(document.activeElement); i = Math.max(0, Math.min(bs.length - 1, i + (k === "ArrowRight" || k === "ArrowDown" ? 1 : -1))); bs[i].focus(); e.preventDefault(); } return; }
		var onBtn = document.activeElement && document.activeElement.tagName === "BUTTON" && view.contains(document.activeElement);
		if (onBtn && (k === " " || k === "Enter")) return;
		if (k === "Escape") { if (run.tool || run.g.sp) { e.preventDefault(); e.stopPropagation(); if (run.tool) pickCol(0); else doAct(A.cancel); } return; }
		if (run.tool) {
			if (/^[1-7]$/.test(k)) { var cs = [].slice.call($("db-pal").querySelectorAll("[data-c]")); var b = cs[+k - 1]; if (b) pickCol(+b.getAttribute("data-c")); e.preventDefault(); return; }
			if (run.tool !== "dye" && /^Arrow/.test(k)) { moveCursor(k); e.preventDefault(); return; }
			if (run.tool !== "dye" && (k === " " || k === "Enter")) { if (!e.repeat) paint(run.cursor); e.preventDefault(); return; }
		}
		if (k === "ArrowLeft" || k === "ArrowRight") { held[k] = 1; held.fine = e.shiftKey; if (!e.repeat) { heldT = 0; run.hint = null; run.aim = Math.max(D.LOW, Math.min(D.HIGH, run.aim + (k === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 2 : 10))); dirty = true; } }
		else if (k === " " || k === "ArrowUp" || k === "Enter") { if (!e.repeat) { wake(); shootNow(); } }
		else if (k === "ArrowDown" || l === "x") { if (!e.repeat) swap(); }
		else if (/^[1-9]$/.test(k)) useTool(TOOLS[+k - 1][0]);
		else if (l === "z" || l === "u") useTool("undo");
		else if (l === "h") useTool("hint");
		else if (l === "r") again();
		else if (l === "l") menu();
		else if (l === "m") sound();
		else if (l === "c") shapes();
		else if (l === "b") look();
		else if (l === "f") { var f = [].filter.call(view.querySelectorAll(".mes-pbtn"), function (b) { return /window/i.test(b.textContent); })[0]; if (f) f.click(); else return; }
		else return;
		e.preventDefault();
	}, true);
	document.addEventListener("keyup", function (e) { delete held[e.key]; });
	window.addEventListener("blur", function () { held = {}; });
	function keysHeld(dt) {
		var s = (held.ArrowRight ? 1 : 0) - (held.ArrowLeft ? 1 : 0); if (!s || run.demo || !ovEl.hidden || run.tool) return;
		heldT += dt; if (heldT < 0.18) return;
		run.aim = Math.max(D.LOW, Math.min(D.HIGH, run.aim + Math.round(s * Math.max(1, dt * (held.fine ? 60 : Math.min(900, 160 + heldT * 700)))))); dirty = true;
	}
	function moveCursor(k) {
		var g = run.g, d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k], best = -1, bd = 1e9, i;
		var r0 = run.cursor < 0 ? D.lowest(g) + 1 : (run.cursor / D.COLS) | 0, x0 = run.cursor < 0 ? 11 : D.cx(g.off, r0, run.cursor % D.COLS), y0 = D.cy(r0);
		if (run.cursor < 0) d = [0, -1];
		for (i = 0; i < D.N; i++) if (D.isCol(g.b[i]) && i !== run.cursor) { var r = (i / D.COLS) | 0, x = D.cx(g.off, r, i % D.COLS) - x0, y = D.cy(r) - y0, f = x * d[0] + y * d[1], s = Math.abs(x * d[1]) + Math.abs(y * d[0]); if (f < 0.5) continue; f += s * 2.2; if (f < bd) { bd = f; best = i; } }
		if (best >= 0) { run.cursor = best; dirty = true; say(NAMES[g.b[best]] + ", row " + (((best / D.COLS) | 0) + 1)); }
	}
	var padWas = {};
	function pad(dt) {
		var ps = navigator.getGamepads ? navigator.getGamepads() : [], p = null, i; for (i = 0; i < ps.length; i++) if (ps[i] && ps[i].connected) { p = ps[i]; break; }
		if (!p || $("db-p-play").hidden) return;
		function hit(n) { var d = p.buttons[n] && p.buttons[n].pressed, r = d && !padWas[n]; padWas[n] = d; return r; }
		var x = Math.abs(p.axes[0] || 0) > 0.18 ? p.axes[0] : 0; if (p.buttons[14] && p.buttons[14].pressed) x = -0.5; if (p.buttons[15] && p.buttons[15].pressed) x = 0.5;
		if (x && ovEl.hidden && !run.demo) { run.aim = Math.max(D.LOW, Math.min(D.HIGH, Math.round(run.aim + x * Math.abs(x) * 900 * dt + Math.sign(x)))); dirty = true; }
		if (hit(0)) { wake(); if (ovEl.hidden) shootNow(); else if (ovEl.contains(document.activeElement)) document.activeElement.click(); }
		if (hit(2) && ovEl.hidden) swap(); if (hit(9)) { if (ovEl.hidden) menu(); else if (ovEl.querySelector(".db-x")) closeOv(); }
	}

	/* ---------- how the bubbles look (only a picture: the rules and the bounces are the same for every look) ---------- */
	function lookBtn(k, id, name) { var on = k === "th" ? THEMES[id][1] === S.look.sh && THEMES[id][2] === S.look.fi && THEMES[id][3] === S.look.bg : S.look[k] === id; return '<button type="button" class="db-lk" data-o="' + k + ":" + id + '" aria-pressed="' + on + '"><canvas data-k="' + k + '" data-i="' + id + '" width="' + (k === "th" ? 180 : 72) + '" height="72"></canvas><span>' + name + "</span></button>"; }
	function look(keep) {
		var top = keep ? ovEl.scrollTop : 0;
		function row(k, set) { return '<div class="db-lks' + (k === "th" ? " big" : "") + '">' + Object.keys(set).map(function (id) { return lookBtn(k, id, typeof set[id] === "string" ? set[id] : set[id][0]); }).join("") + "</div>"; }
		ov("<h3>Bubble look</h3><p><b>Ready-made</b></p>" + row("th", THEMES) + "<p><b>Shape</b></p>" + row("sh", SHAPES) + "<p><b>Made of</b></p>" + row("fi", FINISH) + "<p><b>Background</b></p>" + row("bg", BACKS) + '<div class="db-bs">' + btn("sym", S.sym ? "◆ Signs on the bubbles: on" : "◇ Signs on the bubbles: off") + btn("close", "Play", 1) + "</div>", 1);
		drawLooks();
		if (keep) { ovEl.scrollTop = top; var f = ovEl.querySelector('[data-o="' + keep + '"]'); if (f) try { f.focus({ preventScroll: true }); } catch (e) { /* fine */ } }
	}
	function drawLooks() {
		var now = S.look;
		[].forEach.call(ovEl.querySelectorAll("canvas[data-k]"), function (c) {
			var k = c.getAttribute("data-k"), id = c.getAttribute("data-i"), x = c.getContext("2d");
			if (k === "bg") { backdrop(x, id, 72, 72); return; }
			var l = k === "th" ? { sh: THEMES[id][1], fi: THEMES[id][2], bg: THEMES[id][3] } : { sh: k === "sh" ? id : now.sh, fi: k === "fi" ? id : now.fi, bg: now.bg };
			if (k === "th") { backdrop(x, l.bg, 180, 72); if (l.bg !== "paper") { x.fillStyle = "rgba(14,8,34,0.45)"; x.fillRect(0, 0, 180, 72); } }
			(k === "th" ? [1, 2, 4] : [1]).forEach(function (col, i) { x.drawImage(paintSprite(k === "th" ? col : { round: 4, square: 3, block: 3, heart: 1, star: 2, tri: 3, diamond: 5, gem: 6, hex: 2, flower: 7 }[l.sh] || 4, 112, l), k === "th" ? 5 + i * 58 : 8, 8, 56, 56); });
		});
	}
	function setLook(o) {
		var k = o.slice(0, 2), id = o.slice(3), t = THEMES[id];
		if (k === "th" && t) S.look = { sh: t[1], fi: t[2], bg: t[3] }; else if (k !== "th") S.look[k] = id;
		dress(); save(); look(o);
	}

	/* ---------- sound (made in the browser) ---------- */
	var ac = null, popAt = 0;
	function wake() { if (!S.snd) return; try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); } catch (e) { ac = null; } }
	function tone(f, f2, len, vol, type, wait) { var t = ac.currentTime + (wait || 0), o = ac.createOscillator(), g = ac.createGain(); o.type = type || "sine"; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + len); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + len + 0.02); }
	function noise(len, vol, f) { var n = Math.floor(ac.sampleRate * len), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0), s = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain(); for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2); s.buffer = b; q.type = "lowpass"; q.frequency.value = f; g.gain.value = vol; s.connect(q); q.connect(g); g.connect(ac.destination); s.start(); }
	function snd(n, i) {
		if (!S.snd || !ac || ac.state !== "running" || document.hidden) return;
		try {
			if (n === "pop") { if (ac.currentTime - popAt < 0.022) return; popAt = ac.currentTime; var f = 420 * Math.pow(1.0595, Math.min(24, (i || 0) * 2)); tone(f, f * 1.7, 0.09, 0.16); }
			else if (n === "coin") { tone(1320, 0, 0.05, 0.05, "square"); tone(1760, 0, 0.09, 0.05, "square", 0.045); }
			else if (n === "shoot") tone(240, 620, 0.1, 0.12, "triangle");
			else if (n === "wall") tone(300, 220, 0.05, 0.07, "triangle");
			else if (n === "stick") tone(190, 120, 0.09, 0.15);
			else if (n === "swap") tone(520, 700, 0.07, 0.08, "triangle");
			else if (n === "paint") { noise(0.22, 0.16, 1500); tone(330, 880, 0.2, 0.09, "triangle"); }
			else if (n === "buy") { tone(660, 0, 0.08, 0.09, "triangle"); tone(990, 0, 0.12, 0.09, "triangle", 0.07); }
			else if (n === "undo") tone(700, 320, 0.16, 0.09, "triangle");
			else if (n === "no") tone(170, 130, 0.16, 0.12, "square");
			else if (n === "ice") { tone(2100, 2600, 0.12, 0.05); tone(2800, 0, 0.1, 0.04, "sine", 0.06); }
			else if (n === "steel") { noise(0.25, 0.2, 500); tone(110, 70, 0.25, 0.2, "triangle"); }
			else if (n === "bomb") { noise(0.5, 0.5, 700); tone(130, 40, 0.45, 0.35); }
			else if (n === "win") [523, 659, 784, 1047].forEach(function (f, k) { tone(f, 0, 0.22, 0.12, "triangle", k * 0.11); });
			else if (n === "lose") [440, 370, 294].forEach(function (f, k) { tone(f, 0, 0.25, 0.1, "triangle", k * 0.16); });
		} catch (e) { /* no sound */ }
	}
	function sound() { S.snd = !S.snd; if (S.snd) wake(); btns(); save(); }
	function shapes() { S.sym = !S.sym; cache = {}; btns(); pal(); save(); dirty = true; }
	function btns() { $("db-snd").setAttribute("aria-pressed", S.snd); $("db-snd").textContent = S.snd ? "Sound: on" : "Sound: off"; $("db-sym").setAttribute("aria-pressed", S.sym); $("db-any").checked = S.any; $("db-calm").checked = S.calm; $("db-full").checked = S.full; }
	$("db-look").addEventListener("click", function () { look(); }); $("db-snd").addEventListener("click", sound); $("db-sym").addEventListener("click", shapes);
	$("db-menu").addEventListener("click", menu); $("db-hmenu").addEventListener("click", menu); $("db-again").addEventListener("click", again);
	$("db-any").addEventListener("change", function () { S.any = this.checked; save(); }); $("db-full").addEventListener("change", function () { S.full = this.checked; dirty = true; save(); }); $("db-calm").addEventListener("change", function () { S.calm = this.checked; save(); });

	/* ---------- tabs ---------- */
	var tabs = [].slice.call($("db-tabs").children);
	function tab(t, focus) { tabs.forEach(function (b) { var on = b.getAttribute("data-t") === t; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; $("db-p-" + b.getAttribute("data-t")).hidden = !on; if (on && focus) b.focus(); }); if (t === "lb") loadLb(); if (t === "stats") stats(); if (t === "play") layout(); }
	$("db-tabs").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (b) tab(b.getAttribute("data-t")); });
	$("db-tabs").addEventListener("keydown", function (e) { var i = tabs.indexOf(document.activeElement), d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (d && i >= 0) { e.preventDefault(); tab(tabs[(i + d + tabs.length) % tabs.length].getAttribute("data-t"), 1); } });

	/* ---------- statistics ---------- */
	function stats() {
		var s = S.st, n = 0, w = 0, i; for (i = 1; i <= LV.length; i++) { n += S.stars[i] || 0; if (S.stars[i]) w++; }
		var days = Object.keys(S.days).sort().reverse().slice(0, 14);
		$("db-stats").innerHTML = '<div class="db-scards"><div class="db-scard"><h3>Levels</h3><p>Finished: <b>' + w + "</b> of " + LV.length + "</p><p>Stars: <b>" + n + "</b> of " + LV.length * 3 + '</p></div><div class="db-scard"><h3>Coins</h3><p>In your purse: <b>' + num(S.purse) + "</b></p><p>Earned: <b>" + num(s.coins) + "</b></p><p>Spent: <b>" + num(s.spent) + '</b></p></div><div class="db-scard"><h3>All games</h3><p>Games started: <b>' + num(s.games) + "</b></p><p>Shots: <b>" + num(s.shots) + "</b></p><p>Burst: <b>" + num(s.pop) + "</b>, fell: <b>" + num(s.drop) + "</b></p><p>Biggest shot: <b>" + plural(s.big, "bubble") + "</b></p><p>Longest streak: <b>" + s.streak + "</b></p></div>" +
			'<div class="db-scard"><h3>Endless: best scores</h3>' + (S.top.length ? "<ol>" + S.top.map(function (x) { return "<li><b>" + num(x.sc) + "</b> <small>" + x.n + " shots, " + esc(x.d) + "</small></li>"; }).join("") + "</ol>" : '<p class="db-sub">None yet.</p>') + '</div><div class="db-scard"><h3>Daily boards</h3>' + (days.length ? days.map(function (d) { return "<p>" + esc(d) + ": <b>" + num(S.days[d]) + "</b></p>"; }).join("") : '<p class="db-sub">None yet.</p>') + "</div></div>";
	}
	$("db-sreset").addEventListener("click", function () { if (!confirm("Clear your statistics, stars, coins and best scores in this browser?")) return; S.st = { games: 0, shots: 0, pop: 0, drop: 0, coins: 0, spent: 0, big: 0, streak: 0 }; S.top = []; S.days = {}; S.stars = {}; S.best = {}; S.purse = 60; S.lvl = 1; S.g = {}; S.tips = {}; run.g = null; start("l", { level: 1, fresh: 1 }); saveNow(); stats(); });

	/* ---------- Hive ---------- */
	var HV = window.MESHive || null;
	function me() { var u = HV && HV.user && HV.user(); return u ? u.name : MOCK ? sessionStorage.getItem("mes-dyeburst:mockacct") || "" : ""; }
	function avatar(n) { return "https://images.hive.blog/u/" + encodeURIComponent(n) + "/avatar/small"; }
	function face(n) { return (MOCK ? "" : '<img alt="" loading="lazy" src="' + esc(avatar(n)) + '">') + "@" + esc(n); }
	function login(box, done) {
		var u = me();
		if (u) { box.innerHTML = '<p class="db-who">Signed in as <b>' + face(u) + '</b> <button type="button" class="tu-btn" data-h="out">Log out</button></p>'; box.querySelector("button").onclick = function () { sessionStorage.removeItem("mes-dyeburst:mockacct"); if (HV && HV.user && HV.user()) HV.logout(); login(box, done); }; return; }
		box.innerHTML = '<div class="db-hrow"><input class="tu-input" placeholder="Your Hive username" autocomplete="username" autocapitalize="none" spellcheck="false" aria-label="Hive username"><button type="button" class="tu-btn tu-btn--primary">Log in with Hive</button></div><p class="tu-note">' + (MOCK ? "Test copy: any username works here and nothing is signed." : "Hive Keychain (the extension or the phone app) proves you own the account by signing with your posting key. Your keys never leave Keychain.") + "</p>";
		var b = box.querySelector("button"), i = box.querySelector("input");
		function go() {
			var n = i.value.trim().replace(/^@/, "").toLowerCase();
			if (!/^[a-z][a-z0-9.-]{2,15}$/.test(n)) return toast("That is not a Hive username.");
			if (MOCK) { sessionStorage.setItem("mes-dyeburst:mockacct", n); login(box, done); if (done) done(); return; }
			if (!HV) return toast("The Hive helpers did not load: reload the page.");
			b.disabled = true; b.textContent = "Check Keychain…";
			HV.login(n).then(function () { login(box, done); if (done) done(); }, function (e) { b.disabled = false; b.textContent = "Log in with Hive"; if (e && /keychain|signer/i.test((e.message || "") + (e.code || "")) && HV.helpHtml) { var d = document.createElement("div"); d.innerHTML = HV.helpHtml(); box.appendChild(d); } else toast((e && e.message) || "Could not log in."); });
		}
		b.onclick = go; i.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
	}
	function hiveBox() {
		var box = $("db-hbox"); if (!box) return;
		var rec = D.record(run.g, run.list, run.date), v = D.verify(rec), u = me();
		if (!v.ok) { box.innerHTML = '<p class="s">This game cannot be saved: ' + esc(v.err) + "</p>"; return; }
		box.innerHTML = '<p class="s">Saves one public, permanent message (custom_json id mes_dyeburst) from your Hive account with the seed and every shot. It uses only your posting key, through Keychain, and costs no HIVE.</p><div data-h="in"></div>';
		var inn = box.querySelector('[data-h="in"]');
		if (!u) return login(inn, hiveBox);
		inn.innerHTML = '<p class="db-who"><b>' + face(u) + '</b></p><button type="button" class="db-b db-b--go">Sign and save this game</button><p class="s" data-h="msg" role="status"></p>';
		var msg = inn.querySelector('[data-h="msg"]'), b = inn.querySelector("button");
		b.onclick = function () {
			b.disabled = true; msg.textContent = "Waiting for Keychain…";
			var p = MOCK && !(HV && HV.user && HV.user()) ? Promise.resolve("mock" + Date.now().toString(16)) : (HV ? HV.keychain() : Promise.resolve(null)).then(function (kc) {
				if (!kc) throw new Error("Hive Keychain is not available here.");
				return new Promise(function (ok, no) { kc.requestCustomJson(u, D.ID, "Posting", JSON.stringify(rec), "Save a Bubble Burst game (" + num(rec.sc) + " points)", function (r) { if (r && r.success) { var x = r.result || {}; ok(x.id || x.tx_id || x.trx_id || ""); } else no(new Error((r && (r.message || (r.error && (r.error.message || r.error)))) || "Cancelled in Keychain")); }); });
			});
			p.then(function (trx) { msg.innerHTML = "Saved on Hive" + (/^mock/.test(trx) || !trx ? "" : ' (<a href="https://hivehub.dev/tx/' + esc(trx) + '" target="_blank" rel="noopener">transaction</a>)') + ". Checking it for the leaderboard…"; submit(u, trx, rec, msg, 0); }, function (e) { b.disabled = false; msg.textContent = (e && e.message) || "Not saved."; });
		};
	}
	function submit(u, trx, rec, msg, n) {
		api("POST", { act: "submit", acct: u, trx: trx }, null, rec).then(function (r) {
			if (r.ok) msg.innerHTML = "On the leaderboard: <b>#" + r.rank + "</b> of " + r.count + "." + (r.best === false ? " Your earlier score there was better, so it stays." : "");
			else if (r.code === 404 && n < 8) { msg.textContent = "Waiting for the next Hive block… (" + (n + 1) + ")"; setTimeout(function () { submit(u, trx, rec, msg, n + 1); }, 3500); }
			else msg.textContent = "Saved on Hive, but not added to the leaderboard: " + String(r.error || "unknown problem").replace(/\.$/, "") + ".";
		});
	}
	if (HV && HV.onChange) HV.onChange(function () { if (!$("db-p-lb").hidden) login($("db-hlogin")); });
	function loadLb() {
		login($("db-hlogin"));
		[].forEach.call($("db-lbk").children, function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-v") === S.lbk); });
		var key = S.lbk === "d" ? "d:" + today() : "e", box = $("db-lb");
		$("db-lbnote").textContent = S.lbk === "d" ? "Today's board (" + today() + " UTC): most points with 50 shots." : "Endless: most points on any board.";
		box.innerHTML = '<p class="db-sub">Loading…</p>';
		api("GET", null, { board: key, n: 50 }).then(function (r) {
			if (!r.ok) { box.innerHTML = '<p class="db-sub">' + esc(r.error || "Could not load the leaderboard.") + "</p>"; return; }
			if (!r.top.length) { box.innerHTML = '<p class="db-sub">Nobody yet. Finish a game, press "Save to Hive leaderboard", and be the first.</p>'; return; }
			var u = me();
			box.innerHTML = '<table class="db-tbl"><thead><tr><th>#</th><th>Player</th><th>Points</th><th>Shots</th><th>Proof</th></tr></thead><tbody>' + r.top.map(function (x, i) { return "<tr" + (x.acct === u ? ' class="me"' : "") + "><td>" + (i + 1) + "</td><td>" + face(x.acct) + "</td><td><b>" + num(x.sc) + "</b></td><td>" + (x.n | 0) + "</td><td>" + (x.trx && !/^mock/.test(x.trx) ? '<a href="https://hivehub.dev/tx/' + esc(x.trx) + '" target="_blank" rel="noopener">on Hive</a>' : "—") + "</td></tr>"; }).join("") + "</tbody></table>" + (r.count > r.top.length ? '<p class="db-sub">' + plural(r.count, "player") + " in all.</p>" : "");
		});
	}
	$("db-lbk").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (b) { S.lbk = b.getAttribute("data-v"); save(); loadLb(); } });
	$("db-lbref").addEventListener("click", loadLb);
	function api(method, body, query, rec) {
		if (MOCK) return Promise.resolve(mockApi(method, body, query || {}, rec));
		return fetch(API + (query ? "?" + new URLSearchParams(query).toString() : ""), method === "POST" ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}).then(function (r) {
			return r.json().catch(function () { return {}; }).then(function (j) { j.code = r.status; if (!r.ok && !j.error) j.error = "HTTP " + r.status; j.ok = r.ok; return j; });
		}, function () { return { ok: false, code: 0, error: "Could not reach mes.fm. The game itself works without a connection." }; });
	}
	function mockApi(method, b, q, rec) {
		var K = "mes-dyeburst:mock", db = {}; try { db = JSON.parse(localStorage.getItem(K) || "{}"); } catch (e) { /* empty */ }
		if (method === "GET") { var l = db[q.board] || []; return { ok: true, top: l.slice(0, 50), count: l.length }; }
		var v = D.verify(rec); if (!v.ok) return { ok: false, code: 422, error: v.err };
		var L = db[v.board] = db[v.board] || [], old = L.filter(function (x) { return x.acct === b.acct; })[0], best = !old || v.sc > old.sc;
		if (best) { L = db[v.board] = L.filter(function (x) { return x.acct !== b.acct; }); L.push({ acct: b.acct, sc: v.sc, n: v.n, trx: b.trx }); L.sort(function (x, y) { return y.sc - x.sc; }); }
		localStorage.setItem(K, JSON.stringify(db));
		return { ok: true, board: v.board, rank: 1 + L.map(function (x) { return x.acct; }).indexOf(b.acct), count: L.length, best: best };
	}

	/* ---------- start ---------- */
	btns();
	function panel() { if (window.MESPanel && !view.__mesPanel) { window.MESPanel.add(view, { bar: $("db-vbar"), title: "MES Bubble Burst", noTheme: true, onChange: function () { setTimeout(layout, 40); } }); } }
	(function wait(n) { if (window.MESPanel) panel(); else if (n < 200) setTimeout(function () { wait(n + 1); }, 50); })(0);   // panel-view.js loads after this file
	layout();
	(function () {
		var q = new URLSearchParams(location.search), m = q.get("m"), l = +q.get("level");
		if (l >= 1 && l <= LV.length) start("l", { level: l | 0 }); else start(m === "d" || m === "e" || m === "z" ? m : S.md === "e" || S.md === "d" || S.md === "z" ? S.md : "l");
	})();
	requestAnimationFrame(loop);
	window.MESDyeDebug = { run: run, S: S, G: G, V: V, closeOv: closeOv, cancel: function () { if (run.tool) { pickCol(0); return true; } return false; }, start: start, act: doAct, menu: menu, tab: tab, layout: layout, fly: function () { return fly; }, step: function (ms) { for (var t = 0; t < (ms || 16); t += 16) tick(0.016); draw(); } };
})();
