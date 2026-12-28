/* MES Curling Simulator: the page (aiming, sweeping, match flow, 2D view, map). Physics, rules and the computer: lib.js (MESCurl);
   3D rink: view3d.js (CU3D); shared page parts: ../sport-kit/kit.js (MESSport). Debug: window.MESCurlingDebug. */
(function () {
	"use strict";
	var B = window.MESCurl, G = B.G;
	var K = window.MESSport && MESSport.kit("cu", "mes-curling:v1", { mode: "match", opp: "cpu", lv: "medium", ends: 4, per: 4, ham: "rnd", fgz: 5, hand: "normal", rel: "auto", guide: "full", ice: "normal", dim: "3d", cam: "auto", room: "arena", speed: 2, snd: true, mapBig: false, mapHide: false, pz: 0, stats: {} });
	if (!K) return;
	var S = K.S, $ = K.$, esc = K.esc, clamp = K.clamp, root = K.root;
	var NAMES = ["Red", "Yellow"], COL = ["#d92f2f", "#f2c40f"];
	var HAND = { steady: { dv: 0, da: 0 }, normal: { dv: 0.0045, da: 0.035 }, club: { dv: 0.011, da: 0.09 } };
	var g = null, ph = "aim", team = 0, id = 1, live = null, stones = [], thr = { v: 1.9, a: 0, turn: 1, rot: 3 }, sweeping = false, energy = 1, acc = 0, ev = [], slide = 0, prevS = null, cpu = null, last = null, v3 = null, seed = K.rnd(), drawN = 0, drawSum = 0, drawLog = [], result = null, coin = 0;
	var rumble = K.sound.loop("lowpass", 0.7), brush = K.sound.loop("bandpass", 0.8);
	function ice() { return B.ICE[S.ice].k; }

	/* ---------- shot puzzles: stones [team, x, y], n = tries, ok(S after, thrown stone, before) ---------- */
	function on(S2, i) { var q = S2.filter(function (s) { return s.id === i; })[0]; return !!(q && q.on); }
	var PUZ = window.MESCurlPuzzles = [
		{ name: "Draw to the four-foot", tip: "Stop your stone inside the red ring.", st: [], ok: function (A, me) { return me.on && B.dist(me) <= G.rings[2] + G.R; } },
		{ name: "Hit and stay", tip: "Knock the yellow stone out and keep yours in the house.", st: [[1, 0.1, 0.2]], ok: function (A, me) { return !on(A, 101) && B.inHouse(me); } },
		{ name: "Come around", tip: "A guard covers the middle. Curl behind it and be closest to the button.", st: [[1, 0, 3.4], [1, 0.9, -0.7]], ok: function (A) { return B.scoreEnd(A).team === 0; } },
		{ name: "Freeze", tip: "Stop touching (within 8 cm of) the yellow stone, in front of it.", st: [[1, 0, -0.3]], ok: function (A, me) { var y = A.filter(function (s) { return s.id === 101; })[0]; return me.on && y && y.on && me.y > y.y && Math.hypot(me.x - y.x, me.y - y.y) < 2 * G.R + 0.08 && Math.hypot(y.x, y.y + 0.3) < 0.35; } },
		{ name: "Raise for the win", tip: "Push your own front stone into the house so it becomes the closest.", st: [[0, 0.1, 2.9], [1, 0.75, 0.25]], ok: function (A) { return B.scoreEnd(A).team === 0 && B.scoreEnd(A).ids.indexOf(101) >= 0; } },
		{ name: "Double takeout", tip: "Remove both yellow stones with one throw.", st: [[1, -0.35, 0.5], [1, 0.3, 0.0]], ok: function (A) { return !on(A, 101) && !on(A, 102); } },
		{ name: "Peel the guard", tip: "Clear the guard away and leave your own stone in the house alone.", st: [[1, 0.1, 3.8], [0, 0.1, 0.1]], ok: function (A) { return !on(A, 101) && on(A, 102) && B.inHouse(A.filter(function (s) { return s.id === 102; })[0]); } },
		{ name: "Count three", tip: "You have two stones counting. Add a third.", st: [[0, -0.5, 0.2], [0, 0.4, -0.5], [1, 1.2, 0.9], [1, -0.1, 3.2]], ok: function (A) { var r = B.scoreEnd(A); return r.team === 0 && r.points >= 3; } }
	];

	/* ---------- flow ---------- */
	function mkStone(t, x, y) { var s = B.newStone(id++, t, x, y); s.ang = (s.id * 1.3) % 6; return s; }
	function newGame() {
		clearTimeout(tm); K.hideBanner(); live = null; result = null; last = null; ev = []; stones = []; seed = K.rnd(); id = 1; prevS = null; sweeping = false; $("load").hidden = !!v3 || S.dim === "2d";
		coin = S.ham === "rnd" ? (Math.random() < 0.5 ? 0 : 1) : S.ham === "me" ? 0 : 1;
		g = B.create({ ends: S.ends, stones: S.per, fgz: S.fgz, hammer: coin, ice: ice(), seed: seed }); drawN = 0; drawSum = 0; drawLog = [];
		if (S.mode === "puzzle") loadPuz();
		if (S.mode === "practice" && S.pos) stones = S.pos.map(function (p) { return mkStone(p[0], p[1], p[2]); });
		sync(); next();
	}
	function loadPuz() { stones = PUZ[S.pz].st.map(function (p, i) { var s = B.newStone(101 + i, p[0], p[1], p[2]); s.ang = i * 2 + 0.5; return s; }); id = 1; }
	function isCpu(t) { return S.mode === "match" && S.opp === "cpu" && t === 1; }
	var tm = 0;
	function next() {
		live = null; result = null; energy = 1; sweeping = false; prevS = null; count = null;
		if (S.mode === "match") { stones = g.S; if (g.win) return over(); team = B.turnOf(g); } else team = 0;
		ph = "aim"; keepAim();
		if (isCpu(team)) { ph = "think"; render(); tm = setTimeout(function () { cpu = B.ai(g, team, S.lv, seed + "|" + g.end + "|" + g.n); thr = { v: cpu.thr.v, a: cpu.thr.a, turn: cpu.thr.turn, rot: cpu.thr.rot }; tm = setTimeout(function () { startThrow(true); }, 650); }, 380); return; }
		cpu = null; render();
	}
	/* a sensible first aim: draw to the button (in a puzzle: at the first yellow stone) */
	var aimed = null;
	function keepAim() { if (isCpu(team)) return; if (S.mode === "puzzle" && aimed !== "p" + S.pz) { aimed = "p" + S.pz; thr = B.drawTo(0, 0.1, thr.turn, ice()); } else if (aimed === null || S.mode === "match" || S.mode === "draw") { aimed = "x"; thr = B.drawTo(0, 0, thr.turn, ice()); } }
	function startThrow(auto) {
		if (ph !== "aim" && ph !== "think") return;
		K.hideBanner();
		var t = { v: thr.v, a: thr.a, turn: thr.turn, rot: thr.rot };
		if (!auto) { var h = HAND[S.hand], r = Math.random; t.v *= 1 + (r() + r() + r() - 1.5) * 1.6 * h.dv; t.a += (r() + r() + r() - 1.5) * 1.6 * h.da; }
		last = { thr: t, S: B.copy(stones), team: team };
		live = B.newStone(id++, team, 0.02, G.hack - 0.45); live.ang = 0; slide = 0; ph = "slide"; relErr = null; ev = []; acc = 0;
		K.sound.noise(1.6, "lowpass", 260, 420, 0.7, 0.16, 0.6); render(); kick();
	}
	/* the slide from the hack to the hog line; with "time it yourself" the bar shows when to let go */
	var SLIDE = 2.4, relErr = null;
	function slideY(u) { var e = u * u * (3 - 2 * u) * 0.45 + u * 0.55; return G.hack - 0.45 + (G.near - (G.hack - 0.45)) * e; }
	function release() { if (ph === "slide" && S.rel === "time" && !cpu && relErr === null && slide > 0.35) { relErr = clamp((slide - 0.86) / 0.14, -3, 1); K.sound.tone(0.07, "sine", 700, 900, 0.12); toastRel(); } }
	function toastRel() { var e = Math.abs(relErr); hint(e < 0.16 ? "Perfect release!" : relErr < 0 ? "A bit early: lighter" : "A bit late: heavier"); }
	function launch() {
		var t = last.thr; if (S.rel === "time" && !cpu) { if (relErr === null) relErr = 1; t.v *= 1 + clamp(relErr, -1.6, 1.2) * 0.022; }
		B.launch(live, t); stones = stones.concat([live]); ph = "run"; render();
	}
	var tSweep = 0;
	function stepRun(dt) {
		acc += dt; var moving = true;
		while (acc >= 0.01 && moving) {
			acc -= 0.01;
			var can = live.on && !live.hit && live.y > 0 && live.vy < 0;
			if (cpu) { tSweep -= 0.01; if (tSweep <= 0) { tSweep = 0.3; cpu.sw = can && energy > 0.05 ? B.aiSweep(stones, live, cpu.tgt, ice()) : 0; } }
			var want = can && (cpu ? cpu.sw : sweeping) ? 1 : 0;
			energy = clamp(energy + (want ? -0.01 / 15 : 0.01 / 30), 0, 1);
			swNow = want ? 0.4 + 0.6 * energy : 0;
			moving = B.step(stones, 0.01, swNow, ice(), ev);
		}
		while (ev.length) { var e = ev.shift(); if (e.t === "hit") { var v = clamp(e.v / 3, 0.05, 1); K.sound.tone(0.18, "triangle", 420, 180, 0.5 * v); K.sound.noise(0.09, "bandpass", 1500, 500, 1, 0.5 * v); if (v > 0.5 && v3) v3.cheer = 0.6; } else if (e.t === "out") K.sound.noise(0.12, "lowpass", 300, 150, 0.8, 0.2); }
		if (!moving) finish();
	}
	var swNow = 0, count = null;
	function finish() {
		ev = []; B.settle(stones, ev); var hog = ev.some(function (e) { return e.t === "hog"; }); ev = []; rumble(0); brush(0); swNow = 0; ph = "result"; sweeping = false;
		var me = live, txt = "", wait = 1500;
		if (S.mode === "match") {
			prevS = null; var f = B.finishThrow(g, stones, team); stones = g.S;
			if (f.fgz) { txt = "Free guard zone: the guard goes back"; wait = 2600; } else txt = hog ? "Hogged: it did not cross the hog line" : !me.on ? "Out of play" : B.inHouse(me) ? (B.scoreEnd(stones).ids[0] === me.id ? "Shot stone! " : "In the house, ") + Math.round(B.dist(me) * 100) + " cm from the button" : B.isGuard(me) ? "A guard" : "";
			if (f.end) { live = null; render(); tm = setTimeout(function () { endCard(f.end); }, 1300 / (S.speed > 2 ? 2 : 1)); if (txt) K.banner('<span class="sp-bigt">' + esc(txt) + "</span>"); return; }
		} else if (S.mode === "draw") {
			var d = me.on && B.inHouse(me) ? Math.max(0, B.dist(me) * 100) : 199.6; drawN++; drawSum += d; drawLog.push(d); txt = me.on && B.inHouse(me) ? d.toFixed(1) + " cm" : "Not in the house: 199.6 cm"; if (d < 20) K.sound.cheer(0.8);
		} else if (S.mode === "puzzle") {
			var ok = PUZ[S.pz].ok(stones, me); txt = ok ? "Solved! ⭐" : "Not yet"; if (ok) { S.stats.pz = S.stats.pz || {}; S.stats.pz[S.pz] = 1; K.save(); K.sound.cheer(1); if (v3) v3.cheer = 1; paintPuz(); render(); return K.banner('<span class="sp-bigt">Solved! ⭐</span><br>' + esc(PUZ[S.pz].name), [{ t: S.pz < PUZ.length - 1 ? "Next puzzle ▶" : "First puzzle", fn: function () { S.pz = (S.pz + 1) % PUZ.length; K.save(); paintPuz(); newGame(); } }, { t: "Again", fn: newGame }]); }
		} else { stones = stones.filter(function (s) { return s.on; }); savePos(); txt = me.on ? (B.inHouse(me) ? Math.round(B.dist(me) * 100) + " cm from the button" : "") : hog ? "Hogged" : "Out of play"; }
		if (txt) K.banner('<span class="sp-bigt">' + esc(txt) + "</span>"); render();
		clearTimeout(tm); tm = setTimeout(function () {
			K.hideBanner();
			if (S.mode === "puzzle") { loadPuz(); next(); }
			else if (S.mode === "draw") { stones = []; if (drawN >= 6) drawOver(); else next(); }
			else next();
		}, wait);
	}
	function savePos() { S.pos = stones.filter(function (s) { return s.on; }).slice(0, 16).map(function (s) { return [s.team, +s.x.toFixed(3), +s.y.toFixed(3)]; }); K.save(); }
	function who(t) { return S.opp === "cpu" ? (t === 0 ? "You" : "The computer") : NAMES[t]; }
	function endCard(e) {
		var r = B.scoreEnd(stones); count = stones.filter(function (s) { return r.ids.indexOf(s.id) >= 0; }); ph = "endcard";
		var h = r.team < 0 ? '<span class="sp-bigt">Blank end</span><br>Nobody scores. ' + esc(who(g.hammer)) + (g.hammer === 0 && S.opp === "cpu" ? " keep" : " keeps") + " the hammer." : '<span class="sp-bigt">' + esc(who(r.team)) + (S.opp === "cpu" && r.team === 0 ? " score " : " scores ") + r.points + "</span><br>" + (r.points > 1 ? r.points + " stones are" : "One stone is") + " closer to the button than the other team's best.";
		if (r.team === 0 || S.opp === "local") { K.sound.cheer(r.points / 3); if (v3) v3.cheer = Math.min(1.2, 0.5 + r.points * 0.2); }
		var en = g.end; B.nextEnd(g); stones = stones.slice(); render();
		K.banner(h + "<br><b>" + g.total[0] + " – " + g.total[1] + "</b>", [{ t: g.win ? "See the result" : g.end > g.ends ? "Extra end ▶" : "End " + g.end + " ▶", fn: function () { K.hideBanner(); if (g.win) return over(); count = null; next(); } }]);
	}
	function over() {
		ph = "over"; live = null; var w = g.win.p, a = g.total;
		if (S.opp === "cpu") { var st = S.stats.m = S.stats.m || {}, q = st[S.lv] = st[S.lv] || { w: 0, l: 0, pf: 0, pa: 0 }; q[w === 0 ? "w" : "l"]++; q.pf += a[0]; q.pa += a[1]; K.save(); }
		if (w === 0 || S.opp === "local") K.sound.cheer(1.2); if (v3) v3.cheer = 1.4; render();
		overBanner('<span class="sp-bigt">' + (S.opp === "cpu" ? (w === 0 ? "You win " : "The computer wins ") : NAMES[w] + " wins ") + Math.max(a[0], a[1]) + "–" + Math.min(a[0], a[1]) + "</span>" + (g.win.why === "extra" ? "<br>in an extra end" : g.win.why === "early" ? "<br>The other team can no longer catch up." : ""));
	}
	function drawOver() {
		ph = "over"; var avg = drawSum / 6, best = S.stats.draw, rec = best === undefined || drawSum < best; if (rec) { S.stats.draw = +drawSum.toFixed(1); K.save(); K.sound.cheer(1); } render();
		overBanner('<span class="sp-bigt">' + drawSum.toFixed(1) + " cm</span><br>in total for six draws, " + avg.toFixed(1) + " cm on average." + (rec ? "<br><b>A new best!</b>" : "<br>Your best: " + best.toFixed(1) + " cm"));
	}
	function overBanner(h) { var b = [{ t: "Play again ↺", fn: newGame }]; if (window.MESScoreShare) b.push({ t: MESScoreShare.label(), fn: share }); K.banner(h, b); }
	function share() {
		var o = { game: "curling", name: "MES Curling Simulator", accent: "#1c5fb8", icon: "/curling/img/logo.png", tag: "curling", url: "https://mes.fm/curling" };
		if (S.mode === "draw") { o.title = drawSum.toFixed(1) + " cm"; o.sub = "Draw contest, six stones"; o.stats = [["Average", (drawSum / 6).toFixed(1) + " cm"], ["Best stone", Math.min.apply(null, drawLog).toFixed(1) + " cm"]]; o.text = "🥌 Six draws to the button, " + (drawSum / 6).toFixed(1) + " cm away on average in MES Curling!"; }
		else { var w = g.win.p === 0, a = g.total, lv = B.LEVELS[S.lv].name; o.title = a[0] + "–" + a[1]; o.sub = g.ends + (g.ends === 1 ? " end, " : " ends, ") + (S.opp === "cpu" ? "against the " + lv + " computer" : "red against yellow"); o.stats = [["Ends", g.score[0].length], ["Stones each", g.per], ["Best end", Math.max.apply(null, g.score[w ? 0 : 1])]]; o.text = "🥌 " + (S.opp === "cpu" ? (w ? "I beat the " + lv + " computer " : "I lost to the " + lv + " computer ") + a[0] + "–" + a[1] : NAMES[g.win.p] + " won " + Math.max(a[0], a[1]) + "–" + Math.min(a[0], a[1])) + " in MES Curling!"; }
		o.board = { w: 5, h: 5, draw: function (c) { c.fillStyle = "#e9f1f8"; c.fillRect(0, 0, 5, 5); [["#1c5fb8", 1.829], ["#f7fafc", 1.219], ["#cf2f35", 0.61], ["#f7fafc", 0.152]].forEach(function (q) { c.fillStyle = q[0]; c.beginPath(); c.arc(2.5, 2.5, q[1] * 1.2, 0, 7); c.fill(); }); [[0, 0.3, 0.2], [1, -0.9, 0.5], [0, 0.9, -0.8], [1, -0.4, -1.3]].forEach(function (s) { c.fillStyle = "#777c83"; c.beginPath(); c.arc(2.5 + s[1], 2.5 + s[2], 0.26, 0, 7); c.fill(); c.fillStyle = COL[s[0]]; c.beginPath(); c.arc(2.5 + s[1], 2.5 + s[2], 0.17, 0, 7); c.fill(); }); } };
		MESScoreShare.open(o);
	}

	/* ---------- aiming ---------- */
	// the weight slider: the first 62% = stopping points from the hog line to just behind the house, the rest = hits up to 4 m/s
	function wOf(v) { var y = G.near - B.distFor(v, ice()), vb = B.speedFor(G.near + 3, ice()); return y > -3 ? clamp((6 - y) / 9, 0, 1) * 620 : 620 + clamp((v - vb) / (4 - vb), 0, 1) * 380; }
	function vOf(w) { var vb = B.speedFor(G.near + 3, ice()); return w <= 620 ? B.speedFor(G.near - (6 - w / 620 * 9), ice()) : vb + (4 - vb) * (w - 620) / 380; }
	function canAim() { return ph === "aim" && !isCpu(team); }
	function aimAt(x, y) {
		if (!canAim()) return;
		var hit = stones.filter(function (s) { return s.on && Math.hypot(s.x - x, s.y - y) < 0.2; })[0];
		if (hit) { thr = B.through(hit.x, hit.y + 0.2, Math.max(3.0, thr.v > 2.6 ? thr.v : 3.1), thr.turn, ice()); hint("Hit weight at the " + NAMES[hit.team].toLowerCase() + " stone"); }
		else thr = B.drawTo(clamp(x, -1.9, 1.9), clamp(y, -2, 6), thr.turn, ice());
		thr.a = clamp(thr.a, -2.6, 2.6); tgt = { x: x, y: y, hit: !!hit }; render();
	}
	var tgt = null;
	function setTurn(t) { if (!canAim() || thr.turn === t) return; var e = B.play([], 0, 0, thr, { ice: ice(), dt: 0.02 }).stone, y = G.near - B.distFor(thr.v, ice()); if (tgt && !tgt.hit) { thr.turn = t; aimAt(tgt.x, tgt.y); return; } if (tgt && tgt.hit) { thr.turn = t; aimAt(tgt.x, tgt.y); return; } thr.turn = t; if (y > -2) thr = B.drawTo(e.x, y, t, ice()); render(); }
	var gKey = "", gv = null;
	function guide() {
		if (S.guide === "off" || !canAim()) return null;
		var k = [thr.v.toFixed(4), thr.a.toFixed(3), thr.turn, S.ice, stones.map(function (s) { return s.x.toFixed(3) + s.y.toFixed(3) + s.on; }).join()].join("|");
		if (k === gKey) return gv; gKey = k;
		var a = B.play(stones, -1, team, thr, { ice: ice(), path: true }), b = B.play([], -1, team, thr, { ice: ice(), path: true, sweep: function (t, s) { return s.y > 0 ? 0.8 : 0; } });
		var full = B.play(stones, -1, team, thr, { ice: ice() });
		gv = { path: a.path, sweep: b.path, S: full.S }; return gv;
	}
	function ghosts() { var q = guide(); if (!q || S.guide !== "full") return null; var by = {}; stones.forEach(function (s) { by[s.id] = s; }); return q.S.filter(function (s) { var o = by[s.id]; return s.on && (!o || Math.hypot(o.x - s.x, o.y - s.y) > 0.03); }).map(function (s) { return { x: s.x, y: s.y, team: s.team, me: s.id === -1 }; }); }

	/* ---------- drawing ---------- */
	var dark = K.dark;
	/* a piece of the sheet from above into a canvas: box = {x, y, w, h} px, y0..y1 = sheet metres from top to bottom */
	function sheet2D(c, X, Y, k, y0, y1, x0) {
		x0 = x0 === undefined ? -G.halfW : x0;
		c.save(); c.fillStyle = "#e9f1f8"; c.fillRect(X(-G.halfW), Y(y0), G.halfW * 2 * k, (y1 - y0) * k); c.beginPath(); c.rect(X(-G.halfW), Y(y0), G.halfW * 2 * k, (y1 - y0) * k); c.clip();
		[0, G.nearTee].forEach(function (ty) { [["#2a6cc2", 1.829], ["#f9fbfd", 1.219], ["#d23a40", 0.61], ["#f9fbfd", 0.152]].forEach(function (q) { c.fillStyle = q[0]; c.beginPath(); c.arc(X(0), Y(ty), q[1] * k, 0, 7); c.fill(); }); ln(ty, "#33445a", 1); ln(ty ? ty + 1.829 : -1.829, "#33445a", 1); });
		ln(G.hog, "#c22329", Math.max(2, 0.1 * k)); ln(G.near, "#c22329", Math.max(2, 0.1 * k));
		c.strokeStyle = "#33445a"; c.lineWidth = 0.8; c.beginPath(); c.moveTo(X(0), Y(y0)); c.lineTo(X(0), Y(y1)); c.stroke();
		function ln(y, col, w) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(X(-G.halfW), Y(y)); c.lineTo(X(G.halfW), Y(y)); c.stroke(); }
		var q = guide();
		if (q) { path(q.sweep, "rgba(28,95,184,.75)", 1.6, [4, 4]); path(q.path, "#0b7a3e", 2.4); }
		function path(p, col, w, dash) { c.strokeStyle = col; c.lineWidth = w; c.setLineDash(dash || []); c.beginPath(); p.forEach(function (z, i) { if (i) c.lineTo(X(z[0]), Y(z[1])); else c.moveTo(X(z[0]), Y(z[1])); }); c.stroke(); c.setLineDash([]); }
		var r = Math.max(3, G.R * k);
		(ghosts() || []).forEach(function (s) { c.strokeStyle = s.me ? "#0b7a3e" : "#5a4a10"; c.lineWidth = 1.8; c.setLineDash([3, 3]); c.beginPath(); c.arc(X(s.x), Y(s.y), r, 0, 7); c.stroke(); c.setLineDash([]); });
		if (canAim()) { c.strokeStyle = "#111"; c.lineWidth = 2; c.beginPath(); c.moveTo(X(thr.a) - 5, Y(0) - 5); c.lineTo(X(thr.a) + 5, Y(0) + 5); c.moveTo(X(thr.a) + 5, Y(0) - 5); c.lineTo(X(thr.a) - 5, Y(0) + 5); c.stroke(); }
		var all = ph === "slide" ? stones.concat([live]) : stones, cn = count ? count.map(function (s) { return s.id; }) : [];
		all.forEach(function (s) { if (!s || !s.on) return; drawStone(c, X(s.x), Y(s.y), r, s.team, s.ang, cn.indexOf(s.id) >= 0); });
		c.restore();
	}
	function drawStone(c, x, y, r, t, ang, mark) { if (mark) { c.strokeStyle = "#2f9e44"; c.lineWidth = Math.max(3, r * 0.35); c.beginPath(); c.arc(x, y, r * 1.35, 0, 7); c.stroke(); } c.fillStyle = "#70757c"; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.strokeStyle = "rgba(0,0,0,.55)"; c.lineWidth = 1; c.stroke(); c.fillStyle = COL[t]; c.beginPath(); c.arc(x, y, r * 0.68, 0, 7); c.fill(); if (r > 5) { c.strokeStyle = "rgba(0,0,0,.6)"; c.lineWidth = Math.max(1.5, r * 0.18); c.lineCap = "round"; c.beginPath(); c.moveTo(x - Math.cos(ang) * r * 0.4, y - Math.sin(ang) * r * 0.4); c.lineTo(x + Math.cos(ang) * r * 0.5, y + Math.sin(ang) * r * 0.5); c.stroke(); } }
	var MP = null;
	function drawMap() {
		var cv = $("map"), st = $("stage"), hide = S.mapHide || S.dim === "2d"; cv.hidden = $("maptools").hidden = hide; $("mapshow").hidden = !S.mapHide || S.dim === "2d"; if (hide) { $("zoom").style.top = "60px"; $("zoom").style.right = "10px"; $("camreset").style.setProperty("--rt", "106px"); return; }
		var short = st.clientHeight, w = Math.round(Math.min(st.clientWidth * (S.mapBig ? 0.44 : 0.29), (short - 150) * (S.mapBig ? 0.62 : 0.5), S.mapBig ? 330 : 210)); w = Math.max(86, w); var k = w / (G.halfW * 2), h = Math.round(k * 8.9);
		var c = K.canvas(cv, w, h), X = function (x) { return w / 2 + x * k; }, Y = function (y) { return (y + 2.2) * k; }; MP = { k: k, w: w };
		sheet2D(c, X, Y, k, -2.2, 6.7); $("maptools").style.top = $("zoom").style.top = h + 18 + "px"; $("zoom").style.right = "96px"; $("camreset").style.setProperty("--rt", h + 64 + "px");
	}
	var FP = null;
	function draw2D() {
		$("map").hidden = $("maptools").hidden = $("mapshow").hidden = true; var st = $("stage"), w = st.clientWidth, h = st.clientHeight; if (w < 60 || h < 60) return; var c = K.canvas($("cv"), w, h); c.fillStyle = dark() ? "#10161f" : "#26323f"; c.fillRect(0, 0, w, h);
		// big house plus, on the right, the whole sheet
		var lw = Math.min(64, w * 0.13), k2 = Math.min(lw / (G.halfW * 2), (h - 20) / 45), k = Math.min((w - lw - 24) / (G.halfW * 2), (h - 16) / 8.9), ox = 8 + (w - lw - 24) / 2; FP = { k: k, ox: ox, oy: 8 };
		sheet2D(c, function (x) { return ox + x * k; }, function (y) { return 8 + (y + 2.2) * k; }, k, -2.2, 6.7);
		sheet2D(c, function (x) { return w - 8 - lw / 2 + x * k2; }, function (y) { return 10 + (y + 5) * k2; }, k2, -5, 40);
	}
	function showCam() { return ph === "aim" || ph === "think" ? "aim" : ph === "endcard" || ph === "over" || ph === "result" ? "result" : ph; }
	function frame(dt) {
		if (ph === "slide") { slide += dt / SLIDE * (cpu ? 1.4 : 1); live.x = 0.02 * (1 - slide); live.y = slideY(Math.min(1, slide)); live.ang = last.thr.turn * Math.max(0, slide - 0.75) * 0.5; if (S.rel === "time" && !cpu) $("tm").style.top = clamp(slide / 1 * 58 - (0.86 * 58 - 50), 0, 97) + "%"; if (slide >= 1) launch(); }
		else if (ph === "run") { stepRun(dt * S.speed); if (ph === "run") { var v = Math.hypot(live.vx, live.vy), any = stones.some(function (s) { return s.on && Math.abs(s.vx) + Math.abs(s.vy) > 0.1; }); rumble(any ? 0.05 + Math.min(0.12, v * 0.045) : 0, 130 + v * 90); brush(swNow ? 0.12 + 0.1 * Math.abs(Math.sin(performance.now() / 60)) : 0, 2600); $("en").style.width = energy * 100 + "%"; $("en").style.background = energy > 0.5 ? "#40c057" : energy > 0.2 ? "#fab005" : "#fa5252"; } }
		if (S.dim === "2d") draw2D(); else drawMap();
		if (v3) v3.show({ stones: ph === "slide" ? stones.concat([live]) : stones, live: ph === "run" || ph === "result" ? live : ph === "slide" ? live : null, team: team, ph: showCam(), slideY: live ? live.y : 0, guide: canAim() && guide() ? guide().path : null, guideS: canAim() && guide() ? guide().sweep : null, ghosts: canAim() ? ghosts() : null, aim: thr.a, sweep: swNow, count: count, cam: S.cam, showCrew: true, board: board() });
	}
	function board() { var m = S.mode === "match"; return m ? { key: [g.total, g.end, S.opp].join(), rows: [[S.opp === "cpu" ? "YOU" : "RED", g.total[0]], [S.opp === "cpu" ? "COMPUTER" : "YELLOW", g.total[1]]], foot: g.win ? "FINAL" : g.end > g.ends ? "EXTRA END" : "END " + g.end + " OF " + g.ends } : { key: S.mode + drawN, rows: [["MES CURLING", ""], [{ draw: "DRAW CONTEST", puzzle: "SHOT PUZZLES", practice: "PRACTICE" }[S.mode], S.mode === "draw" ? drawN + "/6" : ""]], foot: "mes.fm/curling" }; }
	/* one loop: the 3D stage drives it; in 2D (or without WebGL) our own */
	var loopOn = false, lt = 0;
	function kick() {
		if (S.dim === "3d" && v3) { v3.st.kick(); return; }
		if (loopOn) return; loopOn = true; lt = 0;
		requestAnimationFrame(function lp(now) { var dt = lt ? Math.min(0.1, (now - lt) / 1000) : 0; lt = now; frame(dt); if (document.hidden || (S.dim === "3d" && v3) || !(ph === "slide" || ph === "run")) { loopOn = false; return; } requestAnimationFrame(lp); });
	}
	function hint(t) { $("hint").textContent = t; }
	function render() {
		var m = S.mode === "match", mine = canAim();
		[].forEach.call(root.querySelectorAll(".cu-m"), function (e) { e.hidden = !m; }); [].forEach.call(root.querySelectorAll(".cu-c"), function (e) { e.hidden = !m || S.opp !== "cpu"; });
		$("puz").hidden = S.mode !== "puzzle"; $("prac").hidden = S.mode !== "practice";
		var st = "";
		if (m && g) st = ph === "over" ? "Game over" : (g.end > g.ends ? "Extra end" : "End " + g.end + " of " + g.ends) + " · " + (ph === "think" ? "the computer is thinking" : (S.opp === "cpu" ? (team === 0 ? "your stone" : "the computer's stone") : NAMES[team] + "'s stone") + " (" + B.left(g, team) + " left)" + (g.hammer === team ? " · has the hammer" : ""));
		else if (S.mode === "draw") st = ph === "over" ? "Finished: " + drawSum.toFixed(1) + " cm" : "Draw contest · stone " + Math.min(6, drawN + 1) + " of 6 · " + drawSum.toFixed(1) + " cm so far";
		else if (S.mode === "puzzle") st = "Puzzle " + (S.pz + 1) + ": " + PUZ[S.pz].tip; else st = "Practice: throw as often as you like";
		$("status").textContent = st;
		$("score").hidden = !m;
		if (m && g) { var n = Math.max(g.ends, g.score[0].length), h = '<table class="cu-stbl"><tr><th class="cu-nm">End</th>'; for (var i = 0; i < n; i++) h += "<th>" + (i < g.ends ? i + 1 : "+") + "</th>"; h += '<th class="cu-tot">Total</th></tr>'; [0, 1].forEach(function (t) { h += '<tr class="' + (t === team && ph !== "over" ? "is-turn" : "") + '"><td class="cu-nm"><span class="' + (t ? "cu-doty" : "cu-dotr") + '"></span>' + (S.opp === "cpu" ? ["You", "Computer"][t] : NAMES[t]) + (g.hammer === t && !g.win ? ' <span title="Has the last stone (hammer)">🔨</span>' : "") + "</td>"; for (var j = 0; j < n; j++) h += "<td>" + (g.score[t][j] === undefined ? "" : g.score[t][j]) + "</td>"; h += '<td class="cu-tot">' + g.total[t] + "</td></tr>"; }); $("score").innerHTML = h + "</table>"; }
		$("left").hidden = !mine; var go = $("go"), run = ph === "run" && !cpu, tim = ph === "slide" && S.rel === "time" && !cpu;
		go.hidden = !(mine || run || tim); go.textContent = mine ? "Throw" : tim ? "Let go" : "Sweep"; $("energy").hidden = !run; $("time").hidden = !tim;
		$("w").value = Math.round(wOf(thr.v)); $("a").value = Math.round(thr.a * 100); var yy = G.near - B.distFor(thr.v, ice());
		$("wv").textContent = B.weightName(yy) + " · " + thr.v.toFixed(2) + " m/s"; $("av").textContent = Math.abs(thr.a) < 0.02 ? "centre" : Math.round(Math.abs(thr.a) * 100) + " cm " + (thr.a > 0 ? "right" : "left");
		$("tl").setAttribute("aria-pressed", String(thr.turn < 0)); $("tr").setAttribute("aria-pressed", String(thr.turn > 0));
		if (mine) hint(S.mode === "puzzle" ? PUZ[S.pz].name : S.dim === "2d" || !S.mapHide ? (K.TOUCH ? "Tap" : "Click") + " the house where the stone should stop" : ""); else if (run) hint("Hold Sweep: further and straighter"); else if (tim) hint("Tap when the line is in the green"); else hint(ph === "think" ? "The computer is thinking…" : "");
		$("camreset").hidden = !(v3 && v3.st.moved() && S.dim === "3d"); $("zoom").hidden = S.dim !== "3d";
		if (S.dim === "2d" || !v3) frame(0); kick();
	}
	function sync() { $("dim").textContent = S.dim === "3d" ? "2D" : "3D"; $("3d").hidden = S.dim !== "3d"; $("cv").hidden = S.dim !== "2d"; $("cam").hidden = $("room").hidden = S.dim !== "3d"; if (S.dim === "2d") $("load").hidden = true; }
	function paintPuz() { var d = S.stats.pz || {}; $("puz").innerHTML = PUZ.map(function (p, i) { return '<button type="button" data-i="' + i + '" aria-pressed="' + (i === S.pz) + '"><b>' + (i + 1) + ". " + esc(p.name) + (d[i] ? " ⭐" : "") + "</b><small>" + esc(p.tip) + "</small></button>"; }).join(""); }

	/* ---------- controls ---------- */
	function mapXY(e, cv) { var r = cv.getBoundingClientRect(); if (cv === $("map")) return { x: (e.clientX - r.left - r.width / 2) / MP.k, y: (e.clientY - r.top) / MP.k - 2.2 }; return { x: (e.clientX - r.left - FP.ox) / FP.k, y: (e.clientY - r.top - FP.oy) / FP.k - 2.2 }; }
	[$("map"), $("cv")].forEach(function (cv) {
		var drag = null;
		cv.addEventListener("pointerdown", function (e) { if (!canAim()) return; e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (x) { /* ok */ } var p = mapXY(e, cv); if (S.mode === "practice") { drag = stones.filter(function (s) { return s.on && Math.hypot(s.x - p.x, s.y - p.y) < 0.24; })[0] || null; if (drag) { cv._m = 0; return; } } cv._d = 1; aimAt(p.x, p.y); });
		cv.addEventListener("pointermove", function (e) { if (drag) { var p = mapXY(e, cv); cv._m++; drag.x = clamp(p.x, -2.22, 2.22); drag.y = clamp(p.y, -1.95, 6.2); stones.forEach(function (s) { if (s !== drag && s.on) { var dx = drag.x - s.x, dy = drag.y - s.y, d = Math.hypot(dx, dy); if (d < 0.291 && d > 0) { drag.x = s.x + dx / d * 0.291; drag.y = s.y + dy / d * 0.291; } } }); render(); } else if (cv._d) { var q = mapXY(e, cv); aimAt(q.x, q.y); } });
		function up(e) { if (drag) { var moved = cv._m > 2, s = drag; drag = null; if (!moved) aimAt(s.x, s.y); else savePos(); } cv._d = 0; }
		cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
	});
	$("w").addEventListener("input", function () { tgt = null; thr.v = vOf(+this.value); render(); });
	$("a").addEventListener("input", function () { tgt = null; thr.a = +this.value / 100; render(); });
	$("tl").addEventListener("click", function () { setTurn(-1); }); $("tr").addEventListener("click", function () { setTurn(1); });
	function goDown() { if (canAim()) startThrow(false); else if (ph === "slide") release(); else if (ph === "run" && !cpu) { sweeping = true; $("go").classList.add("is-on"); } }
	function goUp() { sweeping = false; $("go").classList.remove("is-on"); }
	$("go").addEventListener("pointerdown", function (e) { e.preventDefault(); goDown(); }); ["pointerup", "pointercancel", "pointerleave"].forEach(function (n) { $("go").addEventListener(n, goUp); });
	$("go").addEventListener("click", function (e) { if (e.detail === 0 && canAim()) goDown(); });
	window.addEventListener("blur", goUp);
	K.keys(function (e, k) {
		var st = e.shiftKey ? 5 : 1;
		if (k === " ") { if (e.target.closest && e.target.closest("button") && !root.querySelector("#cu-stage").contains(e.target) && ph !== "run") return; e.preventDefault(); if (!e.repeat) goDown(); return; }
		if (canAim() && /^Arrow/.test(k)) { if (e.target.type === "range") return; e.preventDefault(); tgt = null; if (k === "ArrowLeft") thr.a = clamp(thr.a - 0.02 * st, -2.6, 2.6); if (k === "ArrowRight") thr.a = clamp(thr.a + 0.02 * st, -2.6, 2.6); if (k === "ArrowUp") thr.v = vOf(clamp(wOf(thr.v) + 4 * st, 0, 1000)); if (k === "ArrowDown") thr.v = vOf(clamp(wOf(thr.v) - 4 * st, 0, 1000)); render(); return; }
		if (k === "t") setTurn(-thr.turn); else if (k === "s") skip(); else if (k === "n") newGame(); else if (k === "m") $("snd").click(); else if (k === "v") $("dim").click(); else if (k === "c" && S.dim === "3d") { var o = [].map.call($("cam").options, function (x) { return x.value; }); $("cam").value = o[(o.indexOf(S.cam) + 1) % o.length]; $("cam").dispatchEvent(new Event("change")); }
		else if (k === "0" && v3) v3.st.resetView();
	});
	document.addEventListener("keyup", function (e) { if (e.key === " ") goUp(); });
	function skip() { if (ph === "slide") { slide = 1; frame(0); } var n = 0; while (ph === "run" && n++ < 9000) stepRun(0.01); if (S.dim === "2d") frame(0); }
	function restart() { newGame(); }
	K.seg("mode", "mode", function () { aimed = null; tgt = null; paintPuz(); restart(); }); K.seg("opp", "opp", restart); K.seg("lv", "lv", restart);
	K.sel("ends", "ends", restart); K.sel("per", "per", restart); K.sel("ham", "ham", restart); K.sel("fgz", "fgz", restart); K.sel("ice", "ice", restart);
	K.sel("hand", "hand"); K.sel("rel", "rel", render); K.sel("guide", "guide", function () { gKey = ""; render(); }); K.sel("speed", "speed");
	K.sel("cam", "cam", function () { if (v3) v3.st.resetView(); render(); }); K.sel("room", "room", function (r) { if (v3) v3.setRoom(r); });
	$("new").addEventListener("click", newGame); $("dim").addEventListener("click", function () { S.dim = S.dim === "3d" ? "2d" : "3d"; K.save(); sync(); start3d(); render(); });
	$("camreset").addEventListener("click", function () { v3.st.resetView(); }); K.soundButton("snd"); K.fold("left", "Aim"); K.zoom(function () { return S.dim === "3d" && v3 && v3.st; });
	$("mapsize").addEventListener("click", function () { S.mapBig = !S.mapBig; K.save(); drawMap(); }); $("maphide").addEventListener("click", function () { S.mapHide = true; K.save(); render(); }); $("mapshow").addEventListener("click", function () { S.mapHide = false; K.save(); render(); });
	$("puz").addEventListener("click", function (e) { var b = e.target.closest("[data-i]"); if (b) { S.pz = +b.getAttribute("data-i"); K.save(); paintPuz(); newGame(); } });
	function add(t) { if (ph !== "aim" || stones.length >= 16) return; for (var i = 0; i < 60; i++) { var x = (Math.random() - 0.5) * 2.6, y = Math.random() * 3 - 1; if (!stones.some(function (s) { return Math.hypot(s.x - x, s.y - y) < 0.32; })) { stones = stones.concat([mkStone(t, x, y)]); break; } } savePos(); render(); }
	$("addr").addEventListener("click", function () { add(0); }); $("addy").addEventListener("click", function () { add(1); });
	$("clear").addEventListener("click", function () { if (ph !== "aim") return; stones = []; savePos(); render(); }); $("undo").addEventListener("click", function () { if (ph === "aim" && last) { stones = B.copy(last.S); savePos(); render(); } });
	window.addEventListener("resize", function () { if (v3) v3.st.size(); render(); });
	new MutationObserver(function () { render(); }).observe(document.body, { attributes: true, attributeFilter: ["class"] });

	/* ---------- the other tabs ---------- */
	K.tabs(function (t) { if (t === "stats") stats(); if (t === "how") demo(); if (t === "play") render(); });
	function stats() {
		var m = S.stats.m || {}, rows = Object.keys(B.LEVELS).filter(function (k) { return m[k]; }).map(function (k) { var q = m[k]; return "<tr><td>" + B.LEVELS[k].name + "</td><td>" + q.w + "</td><td>" + q.l + "</td><td>" + q.pf + " – " + q.pa + "</td></tr>"; }).join("");
		$("stats").innerHTML = (rows ? '<div class="sp-tblw"><table class="sp-tbl"><tr><th>Computer</th><th>Won</th><th>Lost</th><th>Points</th></tr>' + rows + "</table></div>" : "<p>No matches finished yet.</p>") + "<p><b>Best draw contest:</b> " + (S.stats.draw === undefined ? "none yet" : S.stats.draw.toFixed(1) + " cm in total") + "</p><p><b>Puzzles solved:</b> " + Object.keys(S.stats.pz || {}).length + " of " + PUZ.length + '</p><p><button type="button" class="tu-btn" id="cu-sreset">Reset statistics</button></p>';
		$("sreset").addEventListener("click", function () { if (confirm("Reset all curling statistics?")) { S.stats = {}; K.save(); stats(); paintPuz(); } });
	}
	K.hiveBackup($("hive"), "curling", "settings and statistics", function () { return { stats: S.stats }; }, function (d) { if (d && d.stats && confirm("Replace the statistics on this device with the ones from Hive?")) { S.stats = d.stats; K.save(); stats(); paintPuz(); } });
	var dm = null;
	function demo() {
		var cv = $("demo"); if (dm) return paintDemo(); dm = [[0, 0.3, 0.3], [0, -0.75, 0.2], [1, 0.9, -0.7], [1, -1.3, -1.0], [0, 1.5, 0.6]].map(function (p, i) { var s = B.newStone(i + 1, p[0], p[1], p[2]); return s; });
		var d = null, at = function (e) { var r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width * 640 - 320) / 90, y: ((e.clientY - r.top) / r.height * 400 - 200) / 90 }; };
		cv.style.touchAction = "none"; cv.style.cursor = "grab";
		cv.addEventListener("pointerdown", function (e) { var p = at(e); d = dm.filter(function (s) { return Math.hypot(s.x - p.x, s.y - p.y) < 0.3; })[0]; if (d) try { cv.setPointerCapture(e.pointerId); } catch (x) { /* ok */ } });
		cv.addEventListener("pointermove", function (e) { if (!d) return; var p = at(e); d.x = clamp(p.x, -3.3, 3.3); d.y = clamp(p.y, -2, 2); paintDemo(); }); cv.addEventListener("pointerup", function () { d = null; }); paintDemo();
	}
	function paintDemo() {
		var c = $("demo").getContext("2d"), k = 90, X = function (x) { return 320 + x * k; }, Y = function (y) { return 200 + y * k; }, r = B.scoreEnd(dm); c.fillStyle = "#e9f1f8"; c.fillRect(0, 0, 640, 400);
		[["#2a6cc2", 1.829], ["#f9fbfd", 1.219], ["#d23a40", 0.61], ["#f9fbfd", 0.152]].forEach(function (q) { c.fillStyle = q[0]; c.beginPath(); c.arc(320, 200, q[1] * k, 0, 7); c.fill(); });
		var o = r.order.filter(function (q) { return q.team !== r.team; })[0]; if (o) { c.strokeStyle = "#111"; c.setLineDash([6, 5]); c.lineWidth = 2; c.beginPath(); c.arc(320, 200, o.d * k, 0, 7); c.stroke(); c.setLineDash([]); }
		dm.forEach(function (s) { drawStone(c, X(s.x), Y(s.y), G.R * k * 1.25, s.team, s.id, r.ids.indexOf(s.id) >= 0); });
		$("demot").textContent = r.team < 0 ? "No stone in the house: a blank end" : NAMES[r.team] + " scores " + r.points + (o ? ". The dashed circle is the other team's best stone: only stones inside it count." : ".");
	}

	/* ---------- start ---------- */
	var starting = false;
	function start3d() {
		if (v3 || starting || S.dim !== "3d") return; starting = true; $("load").hidden = false;
		window.CU3D.create($("3d"), { room: S.room, canOrbit: function () { return true; }, onFrame: frame, onFree: function (f) { $("camreset").hidden = !f; } }).then(function (v) { v3 = v; starting = false; $("load").hidden = true; render(); }, function (e) { starting = false; S.dim = "2d"; sync(); K.toast("3D is not available here (" + ((e && e.message) || "no connection") + "): showing the 2D view."); render(); });
	}
	K.panel(function () { if (v3) v3.st.size(); render(); });
	var qs = new URLSearchParams(location.search), qm = qs.get("mode"); if (/^(match|draw|puzzle|practice)$/.test(qm || "")) { S.mode = qm; [].forEach.call($("mode").children, function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === qm)); }); }
	paintPuz(); sync(); newGame(); start3d();
	window.MESCurlingDebug = { B: B, S: S, state: function () { return { ph: ph, g: g, stones: stones, live: live, thr: thr, team: team, energy: energy }; }, aimAt: aimAt, throwNow: function () { startThrow(false); }, sweep: function (b) { sweeping = b; }, step: function (s) { for (var t = 0; t < s; t += 0.05) { frame(0.05); } if (v3) v3.st.draw(performance.now(), 0.05); }, skip: skip, next: next, view: function () { return v3; }, puzzles: PUZ };
})();
