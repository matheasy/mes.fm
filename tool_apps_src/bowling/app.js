/* MES Bowling (mes.fm/bowling): the game. lib.js = rules + ball motion, pins.js = pin physics (Rapier), view3d.js = drawing, calc.js = calculator, lessons, quiz. */
(function () {
	"use strict";
	if (typeof document === "undefined" || !document.getElementById("bw") || !window.MESSport) return;
	var B = window.MESBowl, P3 = window.MESBowlPins, HEAD = B.LANE.len, clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
	var K = window.MESSport.kit("bw", "mes-bowling:v1", { type: "ten", mode: "game", opp: "cpu", lv: "medium", score: "std", hand: 1, rel: "time", guide: "full", noline: false, oil: "house", bump: false, room: "classic", cam: "auto", speed: 1, friends: ["Player 1", "Player 2"], stats: {}, thr: {} }), S = K.S, $ = K.$, esc = K.esc;
	var COL = ["#c4232b", "#1f6fd6", "#1f9d55", "#8b3fd1"], R = null, deck = null, brain = null, v3 = null, ph = "load", tm = 0;
	var G = null, cur = 0, up = 0, thr = null, tx = 0, path = null, trail = null, ball = null, q = [0, 0, 0, 1], acc = 0, swing = 0, off = 0, before = 0, spots = null, bar = null, drop = 0, msg = null, leave = 0, spare = null, prac = null, rollS = null, hitN = 0;

	/* ---------- a game ---------- */
	function newGame() {
		clearTimeout(tm); K.hideBanner(); msg = null; bar = null; trail = null; ball = null;
		if (S.mode === "game") {
			var n = S.opp === "solo" ? ["You"] : S.opp === "cpu" ? ["You", "Computer"] : S.friends.slice(0, 4); G = { t: S.type, mode: S.type === "ten" ? S.score : "std", pl: n.map(function (x, i) { return { name: x, rolls: [], cpu: S.opp === "cpu" && i === 1, color: COL[i] }; }), over: false, nl: !!S.noline }; cur = 0; spare = null;
		} else if (S.mode === "spares") { spare = { n: 0, ok: 0, list: leaves(S.type), res: [] }; G = null; } else { G = null; prac = prac && prac.t === S.type ? prac : { t: S.type, mask: B.full(S.type), last: "" }; }
		sync(); if (!deck || deck.t !== S.type) { if (!R) return render(); if (deck) deck.free(); if (brain) brain.free(); deck = P3.create(R, S.type); brain = P3.create(R, S.type); if (v3) v3.setType(S.type); }
		turn(true);
	}
	/* the ten leaves of the spare challenge, easy to hard */
	function leaves(t) { var m = function (l) { return l.reduce(function (a, i) { return a | 1 << (i - 1); }, 0); }; return (t === "five" ? [[3], [2], [4], [1], [5], [4, 5], [1, 2], [2, 3], [1, 5], [2, 4]] : [[5], [3], [10], [7], [2, 4, 5], [3, 6, 10], [1, 2, 4], [2, 8], [3, 10], t === "ten" ? [5, 7] : [2, 7]]).map(m); }
	function an(i) { return B.analyse(G.t, G.pl[i].rolls, G.mode); }
	/* the path line (before the throw) and the trail (behind the ball); a game can be played without them (G.nl) */
	function locked() { return !!(G && G.nl); }
	function lineOn() { return !locked() && S.guide !== "off"; }
	function toggleLine() { if (locked()) { K.toast("This game is played without the path line."); return; } if (S.guide === "off") S.guide = S.guide0 || "full"; else { S.guide0 = S.guide; S.guide = "off"; } K.save(); $("guide").value = S.guide; render(); }
	function finished(i) { return an(i).over; }
	/* get ready for the next throw; fresh = new rack */
	function turn(fresh) {
		var full = B.full(S.type), mask = full; ball = null; trail = null; msg = null; K.hideBanner();
		if (spare) mask = spare.list[spare.n]; if (S.mode === "practice") mask = prac.mask;
		if (fresh) { deck.rack(mask, B.TYPES[S.type].at.map(function (p) { return [p[0] + (Math.random() - 0.5) * 0.005, HEAD + p[1] + (Math.random() - 0.5) * 0.005]; })); drop = 1; spots = null; } up = fresh ? mask : deck.standing(); before = up; bar = null; off = 0; swing = 0;
		thr = Object.assign(B.normal(S.type, S.hand), S.thr[S.type] || {}); if (thr.hand !== S.hand) { thr = B.normal(S.type, S.hand); }
		tx = up === full ? B.targets(S.type, up, S.hand)[0] : bestCover(up); solve(); ph = "aim"; render();
		if (isCpu()) { ph = "think"; render(); think(); }
	}
	function isCpu() { return !!(G && G.pl[cur].cpu); }
	function bestCover(m) { var b = 0, bn = -1; B.targets(S.type, m, S.hand).forEach(function (x) { var n = B.covers(S.type, m, x) - Math.abs(x) * 0.01; if (n > bn) { bn = n; b = x; } }); return b; }
	/* find the angle for the wanted arrival point */
	function solve() { var a = B.aim(S.type, thr, S.oil, tx, HEAD); if (a === null) { var p = B.plan(S.type, thr, S.oil, tx, HEAD); thr.x = p.x; thr.rpm = p.rpm; thr.a = p.a; } else thr.a = a; path = B.run(S.type, thr, S.oil, HEAD, true).path; }
	function keep() { S.thr[S.type] = { x: thr.x, v: thr.v, rpm: thr.rpm, ax: thr.ax, hand: S.hand }; K.save(); }

	/* the computer: the pocket on a full rack; for spares it tries a few lines in its head (a second pin deck) */
	function think() {
		var lv = B.LEVELS[S.lv], g = G.pl[cur].rolls.length, rnd = B.rng(Math.random()), full = B.full(S.type), hand = 1, base = B.normal(S.type, hand), t0 = deck.spots(), L = B.targets(S.type, up, hand), best = L[0], bn = -1, i = 0;
		if (up !== full) L = L.filter(function (x) { return B.covers(S.type, up, x) > 0; }).sort(function (a, b) { return B.covers(S.type, up, b) - B.covers(S.type, up, a); }).slice(0, S.lv === "easy" ? 2 : S.lv === "medium" ? 4 : 7);
		function done() { if (ph !== "think") return; thr = B.plan(S.type, base, S.oil, clamp(best + B.gauss(rnd) * lv.sd, -0.5, 0.5), HEAD); thr.v += B.gauss(rnd) * lv.sv; thr.a += 0; tx = best; path = null; ph = "wind"; render(); tm = setTimeout(function () { if (ph === "wind") launch(); }, 500); }
		if (up === full || L.length < 2) { best = L[0]; tm = setTimeout(done, 700); return; }
		(function one() { if (ph !== "think") return; if (i >= L.length) return done(); var x = L[i++], p = B.plan(S.type, base, S.oil, x, HEAD); brain.rack(up, t0); var left = brain.sim(p, S.oil), n = B.pts(S.type, up) - B.pts(S.type, left & up); if (n > bn) { bn = n; best = x; } tm = setTimeout(one, 20); })();
	}

	/* ---------- throwing ---------- */
	function press() { if (ph === "aim") { if (S.rel === "time") { ph = "swing"; swing = 0; render(); } else { off = 0; launch(); } } else if (ph === "swing") { off = needle(); launch(); } }
	function needle() { return Math.sin(swing * 3.4 + Math.PI * 1.5) ; }
	function launch() {
		var t = Object.assign({}, thr); if (!isCpu()) { keep(); t.a += off * (Math.abs(off) < 0.06 ? 0 : 1) * 0.0125 + B.gauss(Math.random) * (S.rel === "time" ? 0.001 : 0.0007); t.v += B.gauss(Math.random) * 0.05; /* nobody throws the same ball twice */ }
		rollS = B.start(S.type, t); ball = { x: t.x, y: B.TYPES[S.type].ball.r, z: 0, q: [0, 0, 0, 1] }; q = [0, 0, 0, 1]; trail = [[t.x, 0]]; acc = 0; hitN = 0; ph = "roll"; K.sound.noise(0.18, "lowpass", 220, 70, 1, 0.5, 0.005); render();
	}
	var rumble = K.sound.loop("lowpass", 0.7);
	function turnBy(wx, wy, wz, dt) { var w = Math.hypot(wx, wy, wz); if (w < 1e-6) return; var h = w * dt / 2, s = Math.sin(h) / w, a = [wx * s, wy * s, wz * s, Math.cos(h)], b = q; q = [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
	/* a few seconds of the pin deck */
	function deckSteps(dt) { acc += dt; var n = 0; while (acc >= 1 / 240 && n++ < 60) { acc -= 1 / 240; deck.step(); } if (n >= 60) acc = 0; }
	function advance(dt) {
		if (ph === "roll") {
			var r = B.TYPES[S.type].ball.r, t = dt; while (t > 0 && rollS.d < HEAD - 0.75) { var h = Math.min(0.004, t); if (S.bump && !rollS.gut && Math.abs(rollS.x) > B.LANE.half - r * 0.4 && rollS.x * rollS.vx > 0) { rollS.vx *= -0.75; rollS.rx *= -0.4; K.sound.noise(0.09, "lowpass", 500, 200, 1, 0.25, 0.004); } var g0 = rollS.gut; B.step(S.type, rollS, S.oil, h); if (rollS.gut && !g0) K.sound.noise(0.3, "lowpass", 300, 90, 1, 0.5, 0.01); turnBy(-rollS.rd / r, 0, -rollS.rx / r, h); t -= h; }
			ball = { x: rollS.x, y: rollS.gut ? Math.max(r - 0.086, r - Math.max(0, Math.abs(rollS.x) - B.LANE.half) * 0.9) : r, z: -rollS.d, q: q }; if (trail && rollS.d - trail[trail.length - 1][1] > 0.35) trail.push([rollS.x, rollS.d]);
			rumble(0.07 + Math.min(0.12, rollS.vd * 0.012), 90 + rollS.vd * 14); if (rollS.d >= HEAD - 0.75) { deck.throwBall(rollS); ph = "hit"; acc = 0; deck.hits = []; render(); }
		} else if (ph === "hit" || ph === "after") {
			deckSteps(dt); if (deck.ball) { var c = deck.ball.translation(), o = deck.ball.rotation(); ball = { x: c.x, y: c.y, z: c.z, q: [o.x, o.y, o.z, o.w] }; if (c.y < -0.12) rumble(0); }
			var nh = deck.hits.length; if (nh > hitN) { var k = Math.min(6, nh - hitN); if (deck.time < 2.2) for (var i = 0; i < k; i++) { K.sound.noise(0.07, "bandpass", 1500 + Math.random() * 1200, 700, 2.2, 0.3, 0.001, i * 0.012); K.sound.tone(0.06, "triangle", 900 + Math.random() * 700, 420, 0.05, i * 0.012); } hitN = nh; }
			if (ph === "hit" && deck.time > 1.7 && (deck.quiet() || deck.time > 6)) result();
		}
	}
	function result() {
		rumble(0); var left = deck.standing() & before, fell = before & ~left, pt = B.pts(S.type, fell), full = B.full(S.type), txt, sub = "", good = false; ph = "after"; up = left;
		if (spare) {
			var ok = left === 0; spare.res.push(ok); if (ok) spare.ok++; txt = ok ? "Spare!" : "Missed"; good = ok;
		} else if (S.mode === "practice") { txt = left === 0 ? (before === full ? "Strike!" : "Cleared!") : name(fell, pt, left); good = left === 0; prac.last = txt; }
		else {
			var P = G.pl[cur], a0 = an(cur), f = a0.cur.f, b = a0.cur.b, fresh = a0.cur.up === B.TYPES[S.type].total; P.rolls.push(pt); var a = an(cur), Q = a.frames[f];
			if (left === 0) { txt = fresh ? "Strike!" : b === 1 || (f === 9 && Q.r.length === 3 && Q.strike) ? "Spare!" : "All down"; good = true; var row = streak(P.rolls, a); if (fresh && row > 1) sub = ["", "", "Double", "Turkey", "Four in a row", "Five in a row", "Six in a row"][row] || row + " in a row"; } else txt = name(fell, pt, left);
			if (!P.cpu && good) stat(fresh ? "x" : "s");
		}
		if (pt === 0) { txt = rollS && rollS.gut ? "Gutter ball" : "Miss"; K.sound.tone(0.5, "sawtooth", 220, 110, 0.05); }
		if (good && !isCpu()) { K.sound.cheer(before === full ? 1.1 : 0.6); }
		msg = { big: txt, sub: sub }; K.banner('<span class="sp-bigt">' + esc(txt) + "</span>" + (sub ? "<br>" + esc(sub) : "")); render(); bar = 0; tm = setTimeout(next, 1500 / Math.max(1, S.speed));
	}
	function name(fell, pt, left) { var s = B.nameOf(S.type, fell); if (S.type === "five") return pt + (s ? ": " + s : ""); if (before === B.full(S.type) && B.isSplit(S.type, left)) return pt + ", split " + B.list(left).join("-"); return pt === 0 ? "Miss" : pt === 1 ? "1 pin" : pt + " pins"; }
	function streak(r, a) { var n = 0, t = B.TYPES[S.type].total; a.frames.forEach(function (Q) { var u = t; Q.r.forEach(function (v) { if (u === t && v === t) n++; else { n = 0; } u -= v; if (u === 0) u = t; }); }); return n; }
	function next() {
		if (ph !== "after") return; K.hideBanner(); msg = null; ball = null; trail = null;
		if (spare) { deck.sweep(false); spare.n++; if (spare.n >= spare.list.length) return overSpares(); return turn(true); }
		if (S.mode === "practice") return turn(true);
		var a = an(cur), fresh = a.over || a.cur.b === 0 || a.cur.up === B.TYPES[S.type].total; deck.sweep(!fresh && B.TYPES[S.type].dead);
		if (finished(cur) || a.cur.b === 0) { var n = G.pl.length, i; for (i = 1; i <= n; i++) { var k = (cur + i) % n; if (!finished(k)) { cur = k; break; } } if (i > n) return over(); fresh = true; }
		turn(fresh);
	}
	function stat(k) { var s = S.stats[S.type] = S.stats[S.type] || { n: 0, best: 0, sum: 0, x: 0, s: 0, last: [] }; s[k]++; K.save(); }
	function over() {
		ph = "over"; G.over = true; var tot = G.pl.map(function (p, i) { return an(i).total; }), mx = Math.max.apply(null, tot), w = G.pl.filter(function (p, i) { return tot[i] === mx; }), me = !G.pl[0].cpu && S.opp !== "local", txt; before = 0;
		if (me) { var s = S.stats[S.type] = S.stats[S.type] || { n: 0, best: 0, sum: 0, x: 0, s: 0, last: [] }, rec = tot[0] > s.best; s.n++; s.sum += tot[0]; s.best = Math.max(s.best, tot[0]); s.last = s.last.concat([tot[0]]).slice(-30); if (G.nl) { s.hn = (s.hn || 0) + 1; s.hb = Math.max(s.hb || 0, tot[0]); } if (S.opp === "cpu") { s.w = s.w || {}; var z = s.w[S.lv] = s.w[S.lv] || [0, 0]; if (tot[0] !== tot[1]) z[tot[0] > tot[1] ? 0 : 1]++; } K.save(); }
		txt = S.opp === "solo" ? tot[0] : w.length > 1 ? "A draw: " + mx : (w[0].name === "You" ? "You win " : w[0].name + (w[0].cpu ? " wins " : " wins ")) + tot.slice().sort(function (a, b) { return b - a; }).join(" – ");
		msg = { big: String(S.opp === "solo" ? mx : txt), sub: G.nl ? "without the path line" : "" }; if (S.opp !== "cpu" || w[0] === G.pl[0]) K.sound.cheer(1.2); render();
		K.banner('<span class="sp-bigt">' + esc(txt) + "</span>" + (rec && s.n > 1 ? "<br><b>Your best " + B.TYPES[S.type].name.toLowerCase() + " game!</b>" : "") + (G.nl ? "<br>Played without the path line (harder)" : ""), [{ t: "Play again ↺", fn: newGame }, { t: "Look at the sheet", fn: toCalc }].concat(window.MESScoreShare ? [{ t: window.MESScoreShare.label(), fn: function () { BWCalc.share(G.t, G.pl[0].name, G.pl[0].rolls, G.mode, G.nl); } }] : []));
	}
	function toCalc() { S.calc = { type: G.t, mode: G.mode, cur: 0, pl: G.pl.map(function (p) { return { name: p.name, rolls: p.rolls.slice() }; }) }; K.save(); K.show("calc"); }
	function overSpares() { ph = "over"; var k = S.type, b = S.stats["sp" + k], rec = b === undefined || spare.ok > b; if (rec) { S.stats["sp" + k] = spare.ok; K.save(); } msg = { big: spare.ok + " of " + spare.list.length, sub: "spares" }; if (spare.ok > 4) K.sound.cheer(1); render(); K.banner('<span class="sp-bigt">' + spare.ok + " of " + spare.list.length + " spares</span>" + (rec ? "<br><b>A new best!</b>" : "<br>Your best: " + b), [{ t: "Play again ↺", fn: newGame }]); }
	function skip() { if (ph === "think" || ph === "wind") { return; } var n = 0; if (ph === "roll") while (ph === "roll" && n++ < 900) advance(0.01); n = 0; while (ph === "hit" && n++ < 900) advance(0.01); if (ph === "after") { clearTimeout(tm); next(); } }

	/* ---------- every frame ---------- */
	function frame(dt) {
		if (!deck) return; var sp = isCpu() ? Math.max(S.speed, 1.5) : S.speed; if (ph === "swing") { swing += dt; $("nd").style.left = 50 + needle() * 48 + "%"; } if (drop > 0) drop = Math.max(0, drop - dt * 2.4); if (ph === "after" && bar !== null) bar = Math.min(1, bar + dt / 1.5 * Math.max(1, S.speed));
		if (ph === "roll" || ph === "hit" || ph === "after") advance(dt * (ph === "roll" ? sp : Math.min(sp, 1.5)));
		if (!v3) return; var aiming = ph === "aim" || ph === "swing" || ph === "think" || ph === "wind", r = B.TYPES[S.type].ball.r, a = aiming ? { x: thr.x, y: r, z: -0.02, q: [0, 0, 0, 1] } : ball, col = G ? G.pl[cur].color : COL[0];
		v3.show({ deck: deck, ball: a, color: col, path: aiming && !isCpu() && lineOn() ? (S.guide === "half" ? path && path.filter(function (p) { return p[1] < 5; }) : path) : null, trail: lineOn() && (ph === "roll" || ph === "hit") ? trail : null, ph: aiming ? "aim" : ph === "over" ? "over" : ph, cam: S.cam, bar: ph === "after" && deck.time > 1.7 && bar > 0.25 ? (bar - 0.25) / 0.75 : null, drop: drop, board: board() });
	}
	function board() {
		if (msg) return { key: "m" + msg.big + msg.sub, big: msg.big, sub: msg.sub }; if (spare) return { key: "s" + spare.n + spare.ok, rows: [["Spares made", spare.ok], ["Spare", Math.min(spare.list.length, spare.n + 1) + " / " + spare.list.length]], foot: "SPARE CHALLENGE" }; if (!G) return { key: "p", big: "Practice", sub: B.TYPES[S.type].name };
		var t = G.pl.map(function (p, i) { return an(i).total; }), a = an(cur); return { key: t.join() + cur + (a.cur ? a.cur.f : "x"), rows: G.pl.map(function (p, i) { return [p.name.toUpperCase(), t[i], i === cur]; }), foot: a.cur ? "FRAME " + (a.cur.f + 1) : "FINAL" };
	}

	/* ---------- the page around it ---------- */
	function render() {
		var can = ph === "aim" || ph === "swing", mine = can && !isCpu(), T = B.TYPES[S.type], st; $("left").hidden = !mine || ph === "swing"; $("go").hidden = !mine; $("meter").hidden = ph !== "swing"; $("go").textContent = ph === "swing" ? "Let go!" : "Throw"; $("go").classList.toggle("is-on", ph === "swing"); $("line").setAttribute("aria-pressed", String(lineOn())); $("line").classList.toggle("is-off", !lineOn()); $("line").disabled = $("guide").disabled = locked(); $("zoom").classList.toggle("is-up", !!S.mapHide); $("camreset").classList.toggle("is-up", !!S.mapHide); $("fast").hidden = !(ph === "roll" || ph === "hit");
		if (G) { $("sheet").innerHTML = BWCalc.sheet(G.pl, { type: G.t, mode: G.mode, turn: G.over ? -1 : cur }); BWCalc.follow($("sheet")); } $("sheet").hidden = !G; $("pr").hidden = S.mode !== "practice";
		if (!R) st = "Loading the pins…"; else if (spare) st = ph === "over" ? "Spare challenge finished" : "Spare " + (Math.min(spare.n, 9) + 1) + " of 10: pick up " + leaveName(spare.list[Math.min(spare.n, 9)]) + " · " + spare.ok + " made"; else if (!G) st = "Practice: " + (prac && prac.last ? "last throw: " + prac.last : "tap the pins below the picture to choose which stand"); else if (G.over) st = "Game over" + (G.nl ? " · played without the path line" : ""); else { var a = an(cur); st = "Frame " + (a.cur ? a.cur.f + 1 : 10) + ", " + (G.pl[cur].name === "You" ? "your" : G.pl[cur].name + "'s") + " throw " + (a.cur ? a.cur.b + 1 : ""); if (G.nl) st += " · no path line"; }
		$("status").textContent = st; if (mine || !R) { $("x").value = Math.round(thr ? thr.x * 100 : 0); if (thr) { $("xv").textContent = side(thr.x); $("t").value = Math.round(tx * 100); $("tv").textContent = side(tx); $("v").value = Math.round(thr.v * 10); $("vv").textContent = (thr.v * 3.6).toFixed(0) + " km/h · " + (thr.v * 2.237).toFixed(0) + " mph"; var hk = hookOf(); $("h").value = hk; $("hv").textContent = hk === 0 ? "straight" : Math.abs(hk) + "% " + (hk < 0 ? "left" : "right"); } }
		$("hint").textContent = mine ? (ph === "swing" ? "Press again when the needle is in the green" : S.type === "ten" && up === B.full(S.type) ? "Aim just beside the head pin: the pocket" : "Tap a pin on the small picture to aim at it") : ph === "think" || ph === "wind" ? "The computer is aiming…" : "";
		$("map").innerHTML = deck ? BWCalc.rack(S.type, 0, { gone: B.full(S.type) & ~up }) + '<i class="bw-aim" style="left:' + aimPos() + '%"></i>' : ""; $("map").hidden = !!S.mapHide; $("mapshow").hidden = !S.mapHide; if (S.mode === "practice" && prac) $("prack").innerHTML = BWCalc.rack(S.type, B.full(S.type) & ~prac.mask, { tap: true });
		if (v3) v3.setBumpers(S.bump); $("camreset").hidden = !(v3 && v3.st.moved());
	}
	function mapK() { return S.type === "five" ? 92 : 102; } function aimPos() { return clamp((60 + tx * mapK()) / 120 * 100, 2, 98); }
	function leaveName(m) { var l = B.list(m); return S.type === "five" ? "the " + l.map(function (i) { return ["left 2", "left 3", "head pin (5)", "right 3", "right 2"][i - 1]; }).join(" and the ") : l.length === 1 ? "the " + l[0] + "-pin" : "the " + l.join("-"); }
	function side(x) { var c = Math.round(x * 100); return c === 0 ? "middle" : Math.abs(c) + " cm " + (c < 0 ? "left" : "right"); }
	/* the hook slider: -100 .. 100, up to 420 turns a minute at 60 degrees */
	function hookOf() { return Math.round(clamp(Math.sin(thr.ax * Math.PI / 180) * thr.rpm / 364 * 100, -100, 100) / 5) * 5; }
	function setHook(h) { var a = Math.abs(h) / 100; thr.ax = (h < 0 ? -1 : 1) * (a ? 30 + 30 * a : 0); thr.rpm = a ? 364 * a / Math.sin(Math.abs(thr.ax) * Math.PI / 180) : 0; }
	function canAim() { return ph === "aim" && !isCpu(); }
	function change(fn) { if (!canAim()) return; fn(); solve(); keep(); render(); }
	function sync() { var g = S.mode === "game"; document.querySelectorAll("#bw .bw-m").forEach(function (e) { e.hidden = !g; }); document.querySelectorAll("#bw .bw-c").forEach(function (e) { e.hidden = !g || S.opp !== "cpu"; }); $("names").hidden = !g || S.opp !== "local"; $("scorew").hidden = !g || S.type !== "ten"; if (S.opp === "local") names(); }
	function names() { $("names").innerHTML = S.friends.map(function (n, i) { return '<span class="bw-pl"><i style="background:' + COL[i] + '"></i><input class="tu-input" data-n="' + i + '" maxlength="14" value="' + esc(n) + '" aria-label="Name of player ' + (i + 1) + '">' + (S.friends.length > 2 ? '<button type="button" class="bw-x" data-d="' + i + '" aria-label="Remove player">✕</button>' : "") + "</span>"; }).join("") + (S.friends.length < 4 ? '<button type="button" class="sp-vb" data-add="1">+ Player</button>' : ""); }
	$("names").addEventListener("click", function (e) { var d = e.target.getAttribute("data-d"); if (e.target.hasAttribute("data-add")) S.friends.push("Player " + (S.friends.length + 1)); else if (d !== null) S.friends.splice(+d, 1); else return; K.save(); newGame(); });
	$("names").addEventListener("change", function (e) { var i = e.target.getAttribute("data-n"); if (i === null) return; S.friends[+i] = e.target.value.trim() || "Player " + (+i + 1); K.save(); if (G) { G.pl[+i].name = S.friends[+i]; render(); } });

	["x", "t", "v", "h"].forEach(function (k) { $(k).addEventListener("input", function () { var v = +this.value; change(function () { if (k === "x") thr.x = v / 100; else if (k === "t") tx = v / 100; else if (k === "v") thr.v = v / 10; else setHook(v); }); }); });
	$("usual").addEventListener("click", function () { delete S.thr[S.type]; thr = B.normal(S.type, S.hand); tx = up === B.full(S.type) ? B.targets(S.type, up, S.hand)[0] : bestCover(up); solve(); K.save(); render(); });
	$("map").addEventListener("pointerdown", function (e) { if (!canAim()) return; e.preventDefault(); var me = this, mv = function (ev) { var r = me.getBoundingClientRect(); change(function () { tx = clamp(((ev.clientX - r.left) / r.width * 120 - 60) / mapK(), -0.5, 0.5); }); }, end = function () { me.removeEventListener("pointermove", mv); }; try { me.setPointerCapture(e.pointerId); } catch (x) { /* ok */ } mv(e); me.addEventListener("pointermove", mv); me.addEventListener("pointerup", end, { once: true }); me.addEventListener("pointercancel", end, { once: true }); });
	$("maphide").addEventListener("click", function () { S.mapHide = true; K.save(); render(); }); $("mapshow").addEventListener("click", function () { S.mapHide = false; K.save(); render(); });
	$("prack").addEventListener("click", function (e) { var g = e.target.closest("[data-pin]"); if (!g || (ph !== "aim" && ph !== "swing")) return; prac.mask ^= 1 << +g.getAttribute("data-pin"); if (!prac.mask) prac.mask = B.full(S.type); turn(true); }); $("pall").addEventListener("click", function () { prac.mask = B.full(S.type); if (ph === "aim") turn(true); });
	$("psplit").addEventListener("click", function () { var l = S.type === "five" ? [[1, 5], [2, 4], [1, 2]] : [[7, 10], [4, 6, 7, 10], [5, 7], [6, 7], [4, 10], [3, 10], [2, 7]], m = l[Math.floor(Math.random() * l.length)]; prac.mask = m.reduce(function (a, i) { return a | 1 << (i - 1); }, 0); if (ph === "aim") turn(true); });
	$("go").addEventListener("pointerdown", function (e) { e.preventDefault(); press(); }); $("go").addEventListener("click", function (e) { if (e.detail === 0) press(); }); $("fast").addEventListener("click", skip);
	/* a flick on the ball: direction, speed and the bend of the finger's way */
	var fl = null;
	function onBall(e) { if (!canAim() || !v3) return false; var r = B.TYPES[S.type].ball.r, p = v3.st.toScreen(thr.x, r, 0), b = $("3d").getBoundingClientRect(); return Math.hypot(e.clientX - b.left - p.x, e.clientY - b.top - p.y) < 74; }
	$("3d").addEventListener("pointerdown", function (e) { if (fl) { fl = null; return; } /* a second finger = zoom, not a throw */ if (onBall(e)) fl = { p: [[e.clientX, e.clientY, performance.now()]] }; });
	window.addEventListener("pointercancel", function () { fl = null; });
	window.addEventListener("pointermove", function (e) { if (fl) fl.p.push([e.clientX, e.clientY, performance.now()]); });
	window.addEventListener("pointerup", function (e) {
		if (!fl) return; var p = fl.p, a = p[0], z = [e.clientX, e.clientY, performance.now()], dy = a[1] - z[1], dx = z[0] - a[0]; fl = null; if (!canAim()) return; if (Math.abs(dx) + Math.abs(dy) < 12) return; if (dy < 45) { change(function () { thr.x = clamp(thr.x + dx / 260, -0.42, 0.42); }); return; }
		var t = Math.max(60, z[2] - Math.max(a[2], z[2] - 260)), k = p.filter(function (s) { return s[2] > z[2] - 260; })[0] || a, sp = Math.hypot(z[0] - k[0], z[1] - k[1]) / t, m = p[Math.floor(p.length / 2)], bend = (m[0] - (a[0] + z[0]) / 2) / Math.max(60, dy), T = B.TYPES[S.type]; thr.v = clamp(T.v * (0.72 + sp * 0.22), 4.5, 12); if (Math.abs(bend) > 0.05) setHook(clamp(-bend * 260, -100, 100)); thr.a = clamp(Math.atan2(dx, dy) * 0.16, -0.07, 0.07); off = 0; launch();
	});
	K.keys(function (e, k) {
		var st = e.shiftKey;
		if (k === " " || k === "Enter") { if (e.target.closest && e.target.closest("button, a") && !$("stage").contains(e.target)) return; if (e.target.closest && e.target.closest(".sp-banner")) return; e.preventDefault(); if (!e.repeat) { if (ph === "roll" || ph === "hit") skip(); else press(); } return; }
		if (/^Arrow/.test(k)) { if (e.target.type === "range" || !canAim()) return; e.preventDefault(); change(function () { if (k === "ArrowLeft") { if (st) thr.x = clamp(thr.x - 0.02, -0.42, 0.42); else tx = clamp(tx - 0.01, -0.5, 0.5); } if (k === "ArrowRight") { if (st) thr.x = clamp(thr.x + 0.02, -0.42, 0.42); else tx = clamp(tx + 0.01, -0.5, 0.5); } if (k === "ArrowUp") thr.v = clamp(thr.v + 0.1, 4.5, 12); if (k === "ArrowDown") thr.v = clamp(thr.v - 0.1, 4.5, 12); }); return; }
		if (k === "q" || k === "e") change(function () { setHook(clamp(hookOf() + (k === "q" ? -5 : 5), -100, 100)); }); else if (k === "l") toggleLine(); else if (k === "s") skip(); else if (k === "n") newGame(); else if (k === "m") $("snd").click(); else if (k === "0" && v3) v3.st.resetView(); else if (k === "c") { var o = [].map.call($("cam").options, function (x) { return x.value; }); $("cam").value = o[(o.indexOf(S.cam) + 1) % o.length]; $("cam").dispatchEvent(new Event("change")); }
	});
	["type", "mode", "opp", "lv"].forEach(function (k) { K.seg(k, k, newGame); }); K.sel("score", "score", newGame); K.sel("hand", "hand", function () { S.thr = {}; K.save(); if (ph === "aim") turn(false); }); K.sel("rel", "rel"); K.sel("guide", "guide", render); $("line").addEventListener("click", toggleLine);
	K.chk("noline", "noline", function (on) { if (!G || G.over || G.pl.every(function (p) { return !p.rolls.length; }) && ph !== "roll" && ph !== "hit") newGame(); else if (on !== G.nl) K.toast("This counts from the next game."); }); K.sel("oil", "oil", function () { if (canAim()) { solve(); render(); } }); K.chk("bump", "bump", render); K.sel("speed", "speed");
	K.sel("cam", "cam", function () { if (v3) v3.st.resetView(); }); K.sel("room", "room", function (r) { if (v3) { v3.setRoom(r); v3.setBumpers(S.bump); v3.boardKey = ""; } }); $("new").addEventListener("click", newGame); $("camreset").addEventListener("click", function () { v3.st.resetView(); }); K.soundButton("snd"); K.fold("left", "Ball"); K.zoom(function () { return v3 && v3.st; });
	window.addEventListener("resize", function () { if (v3) v3.st.size(); });

	/* ---------- tabs ---------- */
	K.tabs(function (t) { if (t === "calc") BWCalc.reload(); if (t === "learn") BWCalc.lesson(); if (t === "stats") stats(); if (t === "play" && v3) { v3.st.size(); v3.st.kick(); } });
	function stats() {
		var h = Object.keys(B.TYPES).map(function (t) { var s = S.stats[t], sp = S.stats["sp" + t]; if (!s && sp === undefined) return ""; s = s || { n: 0, last: [], x: 0, s: 0 }; var l = s.last || [], mx = B.TYPES[t].max, w = s.w || {}, r = Object.keys(w).map(function (k) { return B.LEVELS[k].name + " " + w[k][0] + "–" + w[k][1]; }).join(", "); return "<h3>" + B.TYPES[t].name + '</h3><div class="bw-stats"><div class="tu-stat"><b>' + s.n + '</b><span>full games</span></div><div class="tu-stat"><b>' + (s.n ? s.best : "–") + '</b><span>best</span></div><div class="tu-stat"><b>' + (s.n ? Math.round(s.sum / s.n) : "–") + '</b><span>average</span></div><div class="tu-stat"><b>' + s.x + '</b><span>strikes</span></div><div class="tu-stat"><b>' + s.s + '</b><span>spares</span></div><div class="tu-stat"><b>' + (sp === undefined ? "–" : sp + "/10") + "</b><span>spare challenge</span></div>" + (s.hn ? '<div class="tu-stat"><b>' + s.hb + "</b><span>best without the line (" + s.hn + (s.hn === 1 ? " game" : " games") + ")</span></div>" : "") + "</div>" + (l.length > 1 ? '<svg class="bw-hist" viewBox="0 0 300 70" role="img" aria-label="Last games: ' + l.join(", ") + '">' + l.map(function (v, i) { var bw = 300 / Math.max(12, l.length), hh = v / mx * 58; return '<rect x="' + (i * bw + 1).toFixed(1) + '" y="' + (64 - hh).toFixed(1) + '" width="' + (bw - 2).toFixed(1) + '" height="' + hh.toFixed(1) + '" rx="1.5"><title>' + v + "</title></rect>"; }).join("") + "</svg>" : "") + (r ? "<p>Against the computer: " + r + "</p>" : ""); }).join("");
		$("statsb").innerHTML = (h || "<p>No games finished yet.</p>") + '<p style="margin-top:0.8em"><button type="button" class="tu-btn" id="bw-sreset">Reset statistics</button></p>'; $("sreset").addEventListener("click", function () { if (confirm("Reset all bowling statistics?")) { S.stats = {}; K.save(); stats(); } });
	}
	K.hiveBackup($("hive"), "bowling", "score sheet and statistics", function () { return { stats: S.stats, calc: S.calc }; }, function (d) { if (d && d.stats && confirm("Replace the statistics and the score sheet on this device with the ones from Hive?")) { S.stats = d.stats; if (d.calc) S.calc = d.calc; K.save(); BWCalc.reload(); stats(); } });

	/* ---------- start ---------- */
	function imp(u) { return new Function("u", "return import(u)")(u); }
	var hs = window.BWCalc.init(K);
	K.panel(function () { if (v3) v3.st.size(); render(); });
	var qs = new URLSearchParams(location.search), qt = qs.get("type"), tab = qs.get("tab"); if (B.TYPES[qt]) { S.type = qt; [].forEach.call($("type").children, function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === qt)); }); }
	sync(); newGame(); if (hs) K.show("calc"); else if (/^(calc|learn|stats)$/.test(tab || "")) K.show(tab);
	Promise.all([imp("https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.14.0/rapier.es.js").catch(function () { return imp("https://unpkg.com/@dimforge/rapier3d-compat@0.14.0/rapier.es.js"); }).then(function (m) { R = m.default && m.default.init ? m.default : m; return R.init(); }), window.BW3D.create($("3d"), { room: S.room, canOrbit: function (e) { return !onBall(e); }, onFrame: frame, onFree: function (f) { $("camreset").hidden = !f; } }).then(function (v) { v3 = v; })]).then(function () { $("load").hidden = true; newGame(); }, function (e) { $("load").innerHTML = "The 3D alley could not load (" + esc((e && e.message) || "no connection") + ").<br>The score calculator and the lessons work without it."; });
	window.MESBowlingDebug = { B: B, S: S, state: function () { return { ph: ph, G: G, cur: cur, up: up, thr: thr, tx: tx, spare: spare }; }, aimAt: function (x) { change(function () { tx = x; }); }, press: press, launch: function (o) { off = o || 0; if (ph === "aim") launch(); }, skip: skip, newGame: newGame, view: function () { return v3; }, deck: function () { return deck; } };
})();
