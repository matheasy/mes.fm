/* MES Landsnip page (mes.fm/landsnip). Rules: lib.js (MESSnip). Shop: skins.js (MESSnipShop). Drawing: art.js (MESSnipArt).
   State in localStorage "mes-landsnip:v1" (coins, what is owned, settings, statistics, today's goals). Avatars: /main_js/avatar-kit.js (MESAvatar), loaded
   if it exists. In the phone app window.MESSnipApp = {about: html}. Debug: window.MESSnipDebug (step(ms) for a hidden pane). */
(function () {
	"use strict";
	var L = window.MESSnip, SH = window.MESSnipShop, AR = window.MESSnipArt, root = document.getElementById("ls"); if (!L || !SH || !AR || !root) return;
	var $ = function (id) { return document.getElementById(id); }, APP = window.MESSnipApp || null;
	var IMG = "/landsnip/img/", KIT = "/main_js/avatar-kit.js?v=3", SITE = "https://mes.fm/landsnip", LS = "mes-landsnip:v1", TAU = Math.PI * 2;
	var view = $("ls-view"), stage = $("ls-stage"), cv = $("ls-cv"), cx = cv.getContext("2d"), ovEl = $("ls-ov"), mini = $("ls-mini"), COARSE = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	function num(n) { return Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
	function plural(n, w) { return num(n) + " " + w + (n === 1 ? "" : "s"); }
	function pc(x) { return x < 10 ? (Math.floor(x * 10) / 10).toFixed(1) + "%" : Math.floor(x) + "%"; }
	var toastT; function toast(m) { var t = $("ls-toast"); t.textContent = m; t.classList.add("tu-toast--show"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 3000); }

	/* ---------- what is kept ---------- */
	var S = { coins: SH.START, own: {}, skin: "c-tangerine", skin2: "c-ocean", trail: "plain", fx: "ripple", mode: "classic", map: "random", lv: 0, speed: 1, two: false, snd: true, calm: false, self: false, av: 0, avc: "", games: 0, tips: 0,
		st: { games: 0, wins: 0, cuts: 0, coins: 0, spent: 0, loop: 0, secs: 0 }, best: {}, day: null };
	try { var old = JSON.parse(localStorage.getItem(LS) || "null"); if (old) Object.keys(old).forEach(function (k) { if (k === "st") Object.assign(S.st, old.st); else if (k in S) S[k] = old[k]; }); } catch (e) {}
	function save() { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {} }
	function owns(kind, o) { return !o.p || !!S.own[kind + ":" + o.id]; }
	["skin", "skin2"].forEach(function (k) { if (!owns("skin", SH.skin(S[k]))) S[k] = k === "skin" ? "c-tangerine" : "c-ocean"; });
	if (!SH.TRAILS.some(function (t) { return t.id === S.trail && owns("trail", t); })) S.trail = "plain"; if (!SH.FX.some(function (t) { return t.id === S.fx && owns("fx", t); })) S.fx = "ripple";
	if (!L.MODES[S.mode]) S.mode = "classic"; if (S.map !== "random" && !L.MAPS[S.map]) S.map = "random"; S.lv = Math.max(0, Math.min(3, S.lv | 0)); if (!L.SPEEDS[S.speed]) S.speed = 1;
	function today() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
	function day() { if (!S.day || S.day.d !== today()) S.day = { d: today(), n: {}, done: {}, maps: {}, modes: {} }; return S.day; }
	(function () { var q = new URLSearchParams(location.search); if (L.MODES[q.get("m")]) S.mode = q.get("m"); if (L.MAPS[q.get("map")]) S.map = q.get("map"); if (q.get("avatar") === "1") { S.av = 1; try { if (localStorage.getItem("mes-avatar:v1")) S.avc = ""; } catch (e) {} } })();   // "Play as this avatar" on mes.fm/avatar: the person chosen there beats an older pasted code

	var art = AR.make(IMG, function () { patt = {}; if (menuOn) refreshPics(); });

	/* ---------- avatars (another MES tool; everything here works without it) ---------- */
	var face = null, faceN = 0, kit = false;
	(function () { if (window.MESAvatar) { kit = true; setTimeout(loadFace, 0); return; } var s = document.createElement("script"); s.src = KIT; s.async = true; s.onload = function () { kit = !!window.MESAvatar; loadFace(); if (menuOn === "shop") shop(); }; document.head.appendChild(s); })();
	function avatar() {
		if (!window.MESAvatar) return null;
		try { if (S.avc) { var a = MESAvatar.decode(S.avc); if (a) return a; } } catch (e) {}
		try { return MESAvatar.current() || (MESAvatar.list() || [])[0] || null; } catch (e) { return null; }
	}
	function loadFace(again) {
		var a = avatar(); if (!a) { face = null; return; }
		var c = AR.canvas(192); try { MESAvatar.draw(c.getContext("2d"), a, 0, 0, 192, { crop: "face" }); } catch (e) { face = null; return; }
		c.__n = ++faceN; face = c; art.forget(); if (menuOn) refreshPics();
		if (!again) { setTimeout(function () { loadFace(1); }, 700); setTimeout(function () { loadFace(1); }, 2600); }   // pictures inside an avatar may still be loading
	}
	window.addEventListener("storage", function (e) { if (e.key === "mes-avatar:v1") loadFace(); });
	window.addEventListener("focus", function () { if (S.av && kit) loadFace(1); });

	/* ---------- the running game ---------- */
	var run = null, menuOn = "home", paused = true, slow = 0, patt = {}, parts = [], flashes = [], ghosts = [], texts = [], cams = [], tm = 0, overAt = 0, lastMini = null, dirtyMini = true;
	function pickSkin(n, used, r) { var i, s, k; for (i = 0; i < 60; i++) { s = SH.SKINS[Math.floor(r() * SH.SKINS.length)]; for (k = 0; k < used.length; k++) if (AR.far(used[k].c, s.c) < 105 || used[k].id === s.id) break; if (k === used.length || i > 50) return s; } return s; }
	function begin(o) {
		o = o || {}; var demo = !!o.demo, keys = Object.keys(L.MAPS), map = o.map || (S.map === "random" ? keys[Math.floor(Math.random() * keys.length)] : S.map), seed = o.seed || Math.floor(Math.random() * 1e9);
		var g = L.create({ mode: demo ? "party" : S.mode, map: demo ? "island" : map, level: demo ? 2 : S.lv, speed: demo ? 1 : S.speed, seed: seed, humans: !demo && S.two ? 2 : 1, auto: demo, safeSelf: S.self && !demo, secs: demo ? 9e4 : 0 });
		var r = (function (x) { return function () { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; })(L.hash(seed)), used = [], sk = {}, lands = {};
		g.p.forEach(function (p) { if (p.human && !demo) { sk[p.id] = SH.skin(p.id === 1 ? S.skin : S.skin2); if (p.id === 2 && AR.far(sk[2].c, sk[1].c) < 60) sk[2] = pickSkin(2, [sk[1]], r); used.push(sk[p.id]); if (!lands[p.land]) lands[p.land] = sk[p.id]; } });
		g.p.forEach(function (p) { if (!sk[p.id]) { sk[p.id] = pickSkin(p.id, used, r); used.push(sk[p.id]); if (!lands[p.land]) lands[p.land] = sk[p.id]; } });
		run = { g: g, demo: demo, sk: sk, land: lands, path: {}, ver: {}, paths: {}, input: [null, null], paid: false, hint: 0, map: map, start: tm, shake: 0 };
		var solid = g.solid; run.ground = toPath(L.outline(function (c) { return !solid[c]; }, g.W)); run.th = art.theme(g.map); run.tile = groundTile(run.th); run.trees = scenery(g, run.th);
		parts = []; flashes = []; ghosts = []; texts = []; cams = []; overAt = 0; slow = 0; lastMini = null; joy = [null, null]; mouse = null;
		g.p.slice(0, g.humans).forEach(function (p, i) { cams[i] = { x: p.x, y: p.y, z: 0 }; });
		dirtyMini = true; drawMini(); hud(true);
		if (!demo) { document.documentElement.classList.add("ls-gaming"); say(g.M.name + " on " + L.MAPS[g.map].name + ". Go!"); if (newbie()) tip(COARSE ? "Drag anywhere to steer. Go out of your coloured land..." : "Move the mouse or use the arrow keys. Go out of your coloured land...", 6); else tip("", 0); }
	}
	function toPath(loops) { var P = new Path2D(); loops.forEach(function (p) { var n = p.length; if (n < 6) return; P.moveTo((p[n - 2] + p[0]) / 2, (p[n - 1] + p[1]) / 2); for (var i = 0; i < n; i += 2) { var j = (i + 2) % n; P.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[j]) / 2, (p[i + 1] + p[j + 1]) / 2); } P.closePath(); }); return P; }
	function groundTile(t) {
		var c = AR.canvas(256), k = c.getContext("2d"), i, r = 7; function q() { r = (r * 48271) % 2147483647; return r / 2147483647; }
		k.fillStyle = t.g1; k.fillRect(0, 0, 256, 256); k.fillStyle = t.g2; k.fillRect(0, 0, 128, 128); k.fillRect(128, 128, 128, 128); k.fillStyle = t.dot;
		for (i = 0; i < 26; i++) { var x = 12 + q() * 232, y = 12 + q() * 232, s = 2 + q() * 3.4; k.globalAlpha = 0.75; k.beginPath(); if (t.dark) k.rect(x, y, s * 1.4, s * 1.4); else if (t.stars) { k.arc(x, y, s * 2, 0, TAU); } else k.ellipse(x, y, s * 1.7, s * 0.8, 0, 0, TAU); k.fill(); } return c;
	}
	/* props on the rocks, and around the map in the water */
	function scenery(g, t) {
		var out = [], i, a, r = L.hash(g.seed + "t"); function q() { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return r / 4294967296; }
		g.rocks.forEach(function (o) { out.push({ x: o.x, y: o.y, s: o.r * 2.75, k: t.rock[o.k % t.rock.length] }); });
		if (t.out.length) for (i = 0; i < 70 && out.length < g.rocks.length + 26; i++) { a = q() * TAU; var R = g.W * (0.5 + q() * 0.14), x = g.W / 2 + Math.cos(a) * R * 1.1, y = g.W / 2 + Math.sin(a) * R * 1.1, ok = true, b; for (b = 0; b < 12 && ok; b++) if (!L.isSolid(g, x + Math.cos(b) * 5, y + Math.sin(b) * 5)) ok = false; if (ok && !out.some(function (e) { return Math.hypot(e.x - x, e.y - y) < 9; })) out.push({ x: x, y: y, s: 6 + q() * 3, k: t.out[Math.floor(q() * t.out.length)], isle: 1 }); }
		return out.sort(function (a, b) { return a.y - b.y; });
	}
	function pattern(sk) { if (patt[sk.id]) return patt[sk.id]; var p = cx.createPattern(art.tile(sk), "repeat"); p.setTransform(new DOMMatrix([9 / 256, 0, 0, 9 / 256, 0, 0])); return (patt[sk.id] = p); }

	/* ---------- events of a step: sounds, sparks, words ---------- */
	function me(id) { return run.g.p[id - 1].human && !run.demo; }
	function seen(x, y) { return cams.some(function (c) { return Math.abs(c.x - x) < 45 && Math.abs(c.y - y) < 45; }); }
	function events(ev) {
		var g = run.g; ev.forEach(function (e) {
			var p = e.p && g.p[e.p - 1], sk = p && run.sk[p.id], mine = p && me(p.id);
			if (e.k === "cap") {
				dirtyMini = true; if (!seen(e.x, e.y) && !mine) return;
				var set = {}, i, x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0; e.cells.forEach(function (c) { set[c] = 1; var x = c % g.W, y = (c / g.W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; });
				flashes.push({ P: toPath(L.outline(function (c) { return set[c] === 1; }, g.W, [x0, y0, x1, y1])), t: 0, x: e.x, y: e.y, big: Math.max(x1 - x0, y1 - y0) });
				var n = S.calm ? 0 : Math.min(mine ? 70 : 18, 6 + e.cells.length / 6); for (i = 0; i < n; i++) { var c = e.cells[Math.floor(Math.random() * e.cells.length)]; spark(mine ? S.fx : "ripple", c % g.W + 0.5, ((c / g.W) | 0) + 0.5, sk); }
				if (mine) { var k = e.cells.length / g.free * 100; S.st.loop = Math.max(S.st.loop, k); if (k >= 0.4) texts.push({ s: "+" + pc(k), x: p.x, y: p.y - 3, t: 0, big: k > 5 }); goal("loop", k, 1); goal("cap", k); sfx("cap", Math.min(1, k / 8)); buzz(15); if (run.hint < 2 && e.cells.length > 12) { if (newbie()) tip("Yes! Everything inside your loop is now your land. Do it again, bigger.", 5); run.hint = 2; } }
			}
			else if (e.k === "kill") {
				dirtyMini = true; if (mine) lastMini = snap(); if (seen(e.x, e.y) && !S.calm) for (var j = 0; j < 26; j++) spark("burst", e.x, e.y, sk); if (run.paths[p.land] && !g.M.teams) ghosts.push({ P: run.paths[p.land], sk: run.land[p.land], t: 0 });
				if (mine) { sfx("dead"); buzz([30, 40, 60]); run.shake = S.calm ? 0 : 1; var by = e.by && g.p[e.by - 1]; run.why = e.why === "self" ? "You ran into your own trail." + (run.g.humans === 1 ? " Go around it, or make it safe in the menu." : "") : e.why === "land" ? who(by) + " took your last piece of land." : who(by) + " snipped your trail."; say(run.why); if (p.back) tip(run.why + " Back in a moment.", 2.4); }
				else if (e.by && me(e.by)) { S.st.cuts++; goal("cuts", 1); sfx("cut"); buzz(25); texts.push({ s: "✂ " + p.name + (e.won / g.free >= 0.004 ? " +" + pc(e.won / g.free * 100) : ""), x: e.x, y: e.y - 2, t: 0, big: true }); if (e.won) goal("cap", e.won / g.free * 100); tip("You snipped " + p.name + "! " + (e.won ? "Their land is yours. " : "") + "+4 coins", 2.2); }
				else if (seen(e.x, e.y)) sfx("pop");
			}
			else if (e.k === "item") { if (mine) { if (e.i === "coin") { goal("found", 1); sfx("coin"); } else { sfx("power"); tip({ speed: "Speed! Five seconds.", shield: "Shield: nobody can cut your trail for seven seconds.", magnet: "Magnet: coins come to you." }[e.i], 2.4); } } if (seen(e.x, e.y) && !S.calm) for (var m = 0; m < 5; m++) spark("sparkle", e.x, e.y, { c: "#ffd34d", d: "#ffffff" }); }
			else if (e.k === "spawn") { dirtyMini = true; if (mine) cams[p.id - 1].jump = 1; }
			else if (e.k === "warn") { if (mine) { tip("Careful! You crossed your own trail: that snips you too. This time " + (p.sh > g.t ? "your shield saved you." : "you were still protected (the first 3 seconds)."), 5); sfx("no"); buzz(20); } }
			else if (e.k === "over") overAt = tm + (e.how === "win" ? 1.1 : 0.9);
		});
	}
	/* the first games: a dashed arrow leads home, because "how do I get land?" was the first question of a new player */
	function newbie() { return !run.demo && run.g.humans === 1 && (S.tips < 3 || S.st.loop < 1); }
	function homeOf(g, p) { var x = 0, y = 0, n = 0, W = g.W, i; if (run.hv === g.ver[p.land]) return run.home; for (i = 0; i < g.own.length; i++) if (g.own[i] === p.land) { x += i % W + 0.5; y += ((i / W) | 0) + 0.5; n++; } run.hv = g.ver[p.land]; return (run.home = n ? [x / n, y / n] : null); }
	function guide(p) {
		var g = run.g; if (!newbie() || p.id !== 1 || !p.alive || !p.out || run.hint > 1 || p.tr.length < 24) return; var h = homeOf(g, p); if (!h) return; var a = Math.atan2(h[1] - p.y, h[0] - p.x), d = Math.hypot(h[0] - p.x, h[1] - p.y); if (d < 5) return;
		if (run.hint === 0) { run.hint = 1; tip("...now draw a loop back to your " + run.land[p.land].n.toLowerCase() + " land. All of the loop becomes yours. Do not touch your own trail!", 8); }
		var k = S.calm ? 0 : tm * 6, e = Math.min(d - 3, 16); cx.save(); cx.translate(p.x, p.y - 0.4); cx.rotate(a); cx.lineCap = cx.lineJoin = "round"; [["rgba(8,24,44,0.75)", 1.25], ["#ffe066", 0.7]].forEach(function (q) { cx.strokeStyle = q[0]; cx.lineWidth = q[1]; cx.setLineDash([1.1, 1.5]); cx.lineDashOffset = -k; cx.beginPath(); cx.moveTo(3, 0); cx.lineTo(e, 0); cx.stroke(); cx.setLineDash([]); cx.beginPath(); cx.moveTo(e - 1.2, -1.5); cx.lineTo(e + 0.6, 0); cx.lineTo(e - 1.2, 1.5); cx.stroke(); }); cx.restore();
	}
	function who(p) { return !p ? "Somebody" : me(p.id) ? (p.id === 1 ? "Player 1" : "Player 2") : p.name; }
	function spark(kind, x, y, sk) { if (parts.length > 420) return; var a = Math.random() * TAU, v = kind === "burst" ? 6 + Math.random() * 12 : kind === "fireworks" ? 5 + Math.random() * 9 : 1 + Math.random() * 4; parts.push({ k: kind, x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (kind === "bubbles" ? 3 : 0), t: 0, l: 0.5 + Math.random() * 0.7, r: 0.3 + Math.random() * 0.45, a: a, c: kind === "confetti" || kind === "fireworks" ? ["#ff5a5f", "#ffd34d", "#4dd2ff", "#7ce38b", "#c792ff"][Math.floor(Math.random() * 5)] : kind === "leaves" ? ["#5fae45", "#9ccc50", "#e0a030"][Math.floor(Math.random() * 3)] : kind === "snow" ? "#ffffff" : Math.random() < 0.4 ? "#ffffff" : sk.c }); }
	/* today's goals: how = 1 keeps the best value, otherwise it adds up */
	function goal(k, v, best) {
		if (!run || run.demo) return; var d = day(), before = d.n[k] || 0; d.n[k] = best ? Math.max(before, v) : before + v;
		SH.goals(d.d).forEach(function (q) { if (q.k === k && !d.done[q.i] && d.n[k] >= q.n) { d.done[q.i] = 1; S.coins += q.p; S.st.coins += q.p; run.goals = (run.goals || 0) + q.p; toast("Goal reached: " + q.t + ". +" + q.p + " coins"); sfx("power"); save(); } });
	}

	/* ---------- words on the stage ---------- */
	var tipT = 0; function tip(s, secs) { var t = $("ls-tip"); t.textContent = s; t.hidden = !s; tipT = s ? secs : 0; }
	function say(s) { $("ls-status").textContent = s; }
	var hudT = 0, H = {};
	function set(id, v) { if (H[id] !== v) { H[id] = v; $(id).textContent = v; } }
	function hud(now) {
		if (!run || run.demo) return; if (!now && tm - hudT < 0.2 && tm >= hudT) return; hudT = tm; var g = run.g, r = L.ranking(g), p = g.p[0], mineR = r.filter(function (x) { return x.land === p.land; })[0];
		set("ls-pct", pc(mineR.pct)); set("ls-time", g.secs ? clock(g.secs - g.t / L.HZ) : ""); set("ls-coins", num(S.coins + g.p.slice(0, g.humans).reduce(function (s, x) { return s + x.coins; }, 0)));
		var goalP = g.goal || Math.max(20, r[0].pct); $("ls-fill").style.width = Math.min(100, mineR.pct / goalP * 100) + "%"; $("ls-bar").title = g.goal ? "Own " + g.goal + "% to win" : "";
		var top = r.filter(function (x) { return x.n > 0; }).slice(0, stage.classList.contains("is-low") ? 3 : 5), h = ""; if (top.indexOf(mineR) < 0) top.push(mineR);
		top.forEach(function (x) { h += '<div class="' + (x.human ? "me" : "") + '"><i style="background:' + run.land[x.land].c + '"></i><span>' + (r.indexOf(x) + 1) + ". " + esc(landName(x)) + "</span><b>" + pc(x.pct) + "</b></div>"; });
		if (H.rank !== h) { H.rank = h; $("ls-rank").innerHTML = h; }
		var w = ""; [["shield", g.M.relax ? 0 : Math.max(p.sh, p.born + L.BORN), 2], ["speed", p.sp, 1], ["magnet", p.mg, 3]].forEach(function (x) { if (p.alive && x[1] > g.t) w += "<span>" + prop(x[2]) + Math.ceil((x[1] - g.t) / L.HZ) + "</span>"; }); if (H.pw !== w) { H.pw = w; $("ls-pw").innerHTML = w; paintProps($("ls-pw")); }
	}
	function prop(k) { return '<canvas data-prop="' + k + '" width="40" height="40" style="width:20px;height:20px"></canvas>'; }
	function paintProps(el) { el.querySelectorAll("canvas[data-prop]").forEach(function (c) { art.pic(c.getContext("2d"), "props", +c.getAttribute("data-prop"), 20, 20, 40); }); }
	function clock(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
	function landName(x) { var g = run.g; if (g.M.teams) return x.human ? "Your team" : "Team " + run.land[x.land].n; return x.human ? (g.humans === 2 ? "Player " + x.land : "You") : x.name; }

	/* ---------- the small map ---------- */
	var mc = null, miniT = 0;
	function drawMini() {
		var g = run.g, W = g.W; if (!mc || mc.width !== W) mc = AR.canvas(W); var k = mc.getContext("2d"), im = k.createImageData(W, W), d = im.data, i, col = {}, gr = hex(run.th.g1);
		Object.keys(run.land).forEach(function (l) { col[l] = hex(run.land[l].c); }); for (i = 0; i < W * W; i++) if (!g.solid[i]) { var c = g.own[i] ? col[g.own[i]] : gr, q = i * 4; d[q] = c[0]; d[q + 1] = c[1]; d[q + 2] = c[2]; d[q + 3] = g.own[i] ? 255 : 150; } k.putImageData(im, 0, 0); dirtyMini = false; miniT = tm;
	}
	function hex(c) { return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)]; }
	function showMini() {
		var s = mini.clientWidth, d = G.dpr; if (!s || !mc) return; if (mini.width !== Math.round(s * d)) mini.width = mini.height = Math.round(s * d); var k = mini.getContext("2d"), g = run.g, z = mini.width / g.W; k.clearRect(0, 0, mini.width, mini.height); k.imageSmoothingEnabled = true; k.drawImage(mc, 0, 0, mini.width, mini.height);
		g.p.forEach(function (p) { if (!p.alive) return; var h = me(p.id); if (p.out && p.tr.length > 3) { k.strokeStyle = run.land[p.land].c; k.lineWidth = Math.max(1.5, z * 1.8); k.beginPath(); for (var i = 0; i < p.tr.length; i += 6) k.lineTo(p.tr[i] * z, p.tr[i + 1] * z); k.lineTo(p.x * z, p.y * z); k.stroke(); } k.fillStyle = "#fff"; k.beginPath(); k.arc(p.x * z, p.y * z, (h ? 4.6 : 2.6) * d, 0, TAU); k.fill(); k.fillStyle = run.land[p.land].c; k.beginPath(); k.arc(p.x * z, p.y * z, (h ? 3 : 1.6) * d, 0, TAU); k.fill(); });
	}
	function snap() { var c = AR.canvas(300), k = c.getContext("2d"); if (mc) k.drawImage(mc, 0, 0, 300, 300); return c; }

	/* ---------- drawing ---------- */
	var G = { w: 0, h: 0, dpr: 1 };
	function layout() { var w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; G.w = w; G.h = h; G.dpr = Math.min(window.devicePixelRatio || 1, COARSE ? 2 : 2); cv.width = Math.round(w * G.dpr); cv.height = Math.round(h * G.dpr); stage.classList.toggle("is-low", h < 460); draw(); }
	function lands() {   // the outlines, redone only for lands that changed
		var g = run.g, l, n = 0; for (l = 1; l < g.cnt.length; l++) { if (!run.land[l] || run.ver[l] === g.ver[l]) continue; run.ver[l] = g.ver[l]; if (!g.cnt[l]) { run.paths[l] = null; continue; } var own = g.own, k = l; run.paths[l] = toPath(L.outline(function (c) { return own[c] === k; }, g.W, L.box(g, l))); n++; } return n;
	}
	function views() { var two = run.g.humans === 2 && !run.demo; if (!two) return [[0, 0, G.w, G.h]]; return G.w > G.h ? [[0, 0, G.w / 2 - 1, G.h], [G.w / 2 + 1, 0, G.w / 2 - 1, G.h]] : [[0, 0, G.w, G.h / 2 - 1], [0, G.h / 2 + 1, G.w, G.h / 2 - 1]]; }
	function draw() { if (!run || !G.w) return; lands(); var d = G.dpr; views().forEach(function (v, i) { cx.save(); cx.setTransform(d, 0, 0, d, 0, 0); cx.beginPath(); cx.rect(v[0], v[1], v[2], v[3]); cx.clip(); cx.translate(v[0], v[1]); scene(cams[i], v[2], v[3], i); cx.restore(); }); showMini(); }
	function scene(cam, w, h, who) {
		var g = run.g, th = run.th, p = g.p[who], i, big = Math.min(1, Math.sqrt(g.cnt[p.land] / g.free) * 1.3), want = Math.max(Math.min(w, h) / (43 + big * 16), Math.max(w, h) / (86 + big * 26)); if (run.demo) want = Math.max(w, h) / 90;
		if (!cam.z) cam.z = want; cam.z += (want - cam.z) * 0.03; var z = cam.z, vx = w / z / 2, vy = h / z / 2, sx = run.shake && !run.demo ? (Math.random() - 0.5) * run.shake : 0, X = cam.x + sx, Y = cam.y + sx;
		cx.fillStyle = th.sea; cx.fillRect(0, 0, w, h); cx.save(); cx.translate(w / 2, h / 2); cx.scale(z, z); cx.translate(-X, -Y);
		/* waves or stars */
		var st = 7, a, b; cx.strokeStyle = cx.fillStyle = th.sea2; cx.lineWidth = 0.35; cx.lineCap = "round"; for (a = Math.floor((Y - vy) / st); a <= (Y + vy) / st; a++) for (b = Math.floor((X - vx) / st); b <= (X + vx) / st; b++) { var hx = b * st + ((a * 37 + b * 17) % 5 + 5) % 5, hy = a * st + ((b * 29 + a * 13) % 5 + 5) % 5; if (th.stars || th.dark) { cx.fillStyle = "rgba(255,255,255,0.4)"; cx.beginPath(); cx.arc(hx, hy, 0.12 + ((a * b) & 3) * 0.05, 0, TAU); cx.fill(); } else { var o = Math.sin(tm * 0.8 + a + b) * 0.5; cx.beginPath(); cx.moveTo(hx - 1.2 + o, hy); cx.quadraticCurveTo(hx - 0.6 + o, hy - 0.6, hx + o, hy); cx.quadraticCurveTo(hx + 0.6 + o, hy + 0.6, hx + 1.2 + o, hy); cx.stroke(); } }
		cx.save(); cx.translate(0, 2.1); cx.fillStyle = "rgba(0,0,0,0.22)"; cx.fill(run.ground, "evenodd"); cx.restore();
		cx.save(); cx.translate(0, 1.3); cx.fillStyle = th.side; cx.fill(run.ground, "evenodd"); cx.restore();
		if (!run.gp) { run.gp = cx.createPattern(run.tile, "repeat"); run.gp.setTransform(new DOMMatrix([16 / 256, 0, 0, 16 / 256, 0, 0])); } cx.fillStyle = run.gp; cx.fill(run.ground, "evenodd");
		/* lands: a shadow, a side, a top */
		var ids = Object.keys(run.paths).filter(function (l) { return run.paths[l]; }), UP = 0.75;
		ghosts.forEach(function (o) { cx.globalAlpha = Math.max(0, 1 - o.t / 0.5); cx.fillStyle = o.sk.c; cx.fill(o.P, "evenodd"); cx.globalAlpha = 1; });
		cx.save(); cx.translate(0.25, 0.75); cx.fillStyle = "rgba(0,0,0,0.16)"; ids.forEach(function (l) { cx.fill(run.paths[l], "evenodd"); }); cx.restore();
		ids.forEach(function (l) { cx.fillStyle = AR.mix(run.land[l].c, "#000000", 0.34); cx.fill(run.paths[l], "evenodd"); });
		/* trails lie on the ground, under the raised land */
		g.items.forEach(function (it) { if (Math.abs(it.x - X) < vx + 2 && Math.abs(it.y - Y) < vy + 2 && !g.own[(it.y | 0) * g.W + (it.x | 0)]) item(it); });
		g.p.forEach(function (q) { if (!q.alive || !q.out || q.tr.length < 2) return; var pts = q.tr.concat([q.x, q.y]), sk = run.land[q.land], kind = me(q.id) ? S.trail : "plain"; if (q.id === 2 && me(2)) kind = "plain"; if (L.safe(g, q) && !g.M.relax) { cx.strokeStyle = "rgba(255,255,255,0.75)"; cx.lineWidth = 2.6; cx.lineCap = cx.lineJoin = "round"; cx.beginPath(); for (var k = 0; k < pts.length; k += 2) cx.lineTo(pts[k], pts[k + 1]); cx.stroke(); } art.trail(cx, kind, sk, pts, 1.75, S.calm ? 0 : tm); });
		cx.save(); cx.translate(0, -UP); ids.forEach(function (l) { cx.fillStyle = pattern(run.land[l]); cx.fill(run.paths[l], "evenodd"); cx.strokeStyle = "rgba(255,255,255,0.35)"; cx.lineWidth = 0.22; cx.stroke(run.paths[l]); });
		flashes.forEach(function (f) { var k = f.t / 0.6; cx.save(); cx.clip(f.P, "evenodd"); cx.globalAlpha = (1 - k) * 0.75; cx.fillStyle = "#fff"; if (S.calm) cx.fillRect(f.x - 99, f.y - 99, 198, 198); else { var R = f.big * 1.1 * k + 1; cx.beginPath(); cx.arc(f.x, f.y, R, 0, TAU); cx.arc(f.x, f.y, Math.max(0, R - f.big * 0.55), 0, TAU, true); cx.fill(); } cx.restore(); });
		cx.restore();
		g.items.forEach(function (it) { if (Math.abs(it.x - X) < vx + 2 && Math.abs(it.y - Y) < vy + 2 && g.own[(it.y | 0) * g.W + (it.x | 0)]) item(it); });
		run.trees.forEach(function (o) { if (Math.abs(o.x - X) > vx + o.s || Math.abs(o.y - Y) > vy + o.s) return; if (o.isle) { cx.fillStyle = "rgba(0,0,0,0.18)"; cx.beginPath(); cx.ellipse(o.x, o.y + o.s * 0.4, o.s * 0.55, o.s * 0.22, 0, 0, TAU); cx.fill(); cx.fillStyle = th.g2; cx.beginPath(); cx.ellipse(o.x, o.y + o.s * 0.34, o.s * 0.5, o.s * 0.19, 0, 0, TAU); cx.fill(); } if (!art.pic(cx, "props", o.k, o.x, o.y - (o.isle ? o.s * 0.08 : o.s * 0.1), o.s)) { cx.fillStyle = th.side; cx.beginPath(); cx.arc(o.x, o.y, o.s * 0.36, 0, TAU); cx.fill(); } });
		/* players */
		var lead = L.ranking(g)[0]; g.p.slice().sort(function (m, n) { return m.y - n.y; }).forEach(function (q) { if (q.alive && Math.abs(q.x - X) < vx + 4 && Math.abs(q.y - Y) < vy + 4) player(q, z, lead); });
		guide(p); sparks(); cx.restore();
		texts.forEach(function (t) { var fs = t.big ? 30 : 22; cx.font = "800 " + fs + "px system-ui, sans-serif"; cx.textAlign = "center"; cx.globalAlpha = Math.min(1, (1.3 - t.t) * 2.5); cx.lineJoin = "round"; cx.strokeStyle = "rgba(8,24,44,0.85)"; cx.lineWidth = 6; var tx = w / 2 + (t.x - X) * z, ty = h / 2 + (t.y - Y) * z - t.t * 40; cx.strokeText(t.s, tx, ty); cx.fillStyle = "#fff"; cx.fillText(t.s, tx, ty); cx.globalAlpha = 1; });
		if (joy[who] && joy[who].on && !run.demo && !paused) { var J = joy[who], v = views()[who]; cx.globalAlpha = 0.32; cx.fillStyle = "#fff"; cx.beginPath(); cx.arc(J.x - v[0], J.y - v[1], 44, 0, TAU); cx.fill(); cx.globalAlpha = 0.65; cx.beginPath(); cx.arc(J.x - v[0] + Math.cos(J.a) * 26, J.y - v[1] + Math.sin(J.a) * 26, 19, 0, TAU); cx.fill(); cx.globalAlpha = 1; }
	}
	function item(it) { var k = { coin: 0, speed: 1, shield: 2, magnet: 3 }[it.k], b = S.calm ? 0 : Math.sin(tm * 3 + it.id) * 0.18, s = it.k === "coin" ? 2.5 : 3.6; cx.fillStyle = "rgba(0,0,0,0.2)"; cx.beginPath(); cx.ellipse(it.x, it.y + s * 0.42, s * 0.34, s * 0.12, 0, 0, TAU); cx.fill(); if (!art.pic(cx, "props", k, it.x, it.y - 0.3 + b, s)) { cx.fillStyle = ["#ffd34d", "#ffe45c", "#4d9bff", "#ff5a5f"][k]; cx.beginPath(); cx.arc(it.x, it.y + b, s * 0.36, 0, TAU); cx.fill(); } }
	function player(q, z, lead) {
		var g = run.g, sk = run.sk[q.id], R = 1.75, up = q.out ? 0.2 : 0.95, y = q.y - up, hum = me(q.id), f = hum && q.id === 1 && S.av && face ? face : null, s = R * 2.55, born = Math.min(1, (g.t - q.born) / 18); s *= 0.4 + 0.6 * born;
		cx.fillStyle = "rgba(0,0,0,0.25)"; cx.beginPath(); cx.ellipse(q.x + 0.2, q.y + R * 0.75, R * 0.95, R * 0.42, 0, 0, TAU); cx.fill();
		if (L.safe(g, q) && !g.M.relax) { cx.strokeStyle = "rgba(255,255,255,0.9)"; cx.lineWidth = 0.28; cx.setLineDash([1, 0.7]); cx.lineDashOffset = -tm * 3; cx.beginPath(); cx.arc(q.x, y, R * 1.6, 0, TAU); cx.stroke(); cx.setLineDash([]); }
		if (q.sp > g.t) { cx.strokeStyle = "rgba(255,240,140,0.8)"; cx.lineWidth = 0.35; for (var i = -1; i < 2; i++) { var a = q.a + Math.PI + i * 0.45; cx.beginPath(); cx.moveTo(q.x + Math.cos(a) * R * 1.3, y + Math.sin(a) * R * 1.3); cx.lineTo(q.x + Math.cos(a) * R * 2.2, y + Math.sin(a) * R * 2.2); cx.stroke(); } }
		var wob = S.calm ? 0 : Math.sin(tm * 11 + q.id) * 0.05; cx.save(); cx.translate(q.x, y); cx.rotate(wob + Math.cos(q.a) * 0.1); cx.drawImage(art.head(sk, s * z * G.dpr, f), -s / 2, -s / 2, s, s); if (sk.m !== "pic" && !f) art.eyes(cx, 0, -s * 0.08, R * 0.92, q.a, (tm * 1.1 + q.id * 0.7) % 3.4 < 0.1); cx.restore();
		if (lead.land === q.land && lead.n > 0 && !g.M.teams) crown(q.x, y - R * 1.32);
		cx.font = "700 " + Math.max(1.05, 12.5 / z) + "px system-ui, sans-serif"; cx.textAlign = "center"; cx.lineWidth = 0.4; cx.lineJoin = "round"; cx.strokeStyle = "rgba(10,25,45,0.7)"; var nm = hum ? (g.humans === 2 ? "P" + q.id : "") : run.demo ? "" : q.name; if (nm) { cx.strokeText(nm, q.x, y + R * 1.3 + Math.max(1.05, 12.5 / z)); cx.fillStyle = "#fff"; cx.fillText(nm, q.x, y + R * 1.3 + Math.max(1.05, 12.5 / z)); }
	}
	function crown(x, y) { cx.fillStyle = "#ffd034"; cx.strokeStyle = "#a86e00"; cx.lineWidth = 0.13; cx.lineJoin = "round"; cx.beginPath(); [[-0.95, 0.3], [-1.1, -0.65], [-0.45, -0.2], [0, -0.95], [0.45, -0.2], [1.1, -0.65], [0.95, 0.3]].forEach(function (p) { cx.lineTo(x + p[0], y + p[1]); }); cx.closePath(); cx.fill(); cx.stroke(); }
	function sparks() {
		parts.forEach(function (o) {
			var k = o.t / o.l, r = o.r * (1 - k * 0.6); cx.globalAlpha = Math.max(0, 1 - k * k); cx.fillStyle = o.c;
			if (o.k === "ripple" || o.k === "bubbles") { cx.strokeStyle = o.c; cx.lineWidth = 0.16; cx.beginPath(); cx.arc(o.x, o.y, o.r * (0.4 + k * 1.6), 0, TAU); cx.stroke(); }
			else { if (o.k === "sparkle") AR.star(cx, o.x, o.y, r * 1.5, 4); else if (o.k === "stars") AR.star(cx, o.x, o.y, r * 1.7); else if (o.k === "hearts") AR.heart(cx, o.x, o.y, r * 1.3); else if (o.k === "leaves") AR.leaf(cx, o.x, o.y, r * 1.8, o.a + k * 3); else if (o.k === "snow") AR.star(cx, o.x, o.y, r * 1.4, 6); else if (o.k === "confetti") { cx.save(); cx.translate(o.x, o.y); cx.rotate(o.a + k * 8); cx.beginPath(); cx.rect(-r, -r * 0.45, r * 2, r * 0.9); cx.restore(); } else { cx.beginPath(); cx.arc(o.x, o.y, o.k === "splash" ? r * 1.7 : r, 0, TAU); } cx.fill(); }
		}); cx.globalAlpha = 1;
	}

	/* ---------- the clock ---------- */
	var acc = 0, lastT = 0;
	function tick(dt) {
		tm += dt; if (!run) return; var g = run.g; var live = run.demo ? menuOn && !S.calm : !paused;
		if (live) {
			if (!run.demo) steer(); acc = Math.min(0.12, acc + dt * (slow > 0 ? 0.35 : 1)); if (slow > 0) slow -= dt;
			while (acc >= 1 / L.HZ) { acc -= 1 / L.HZ; var ev = L.step(g, run.input); if (ev.length) events(ev); if (g.over) break; }
			parts.forEach(function (o) { o.t += dt; o.x += o.vx * dt; o.y += o.vy * dt; o.vx *= 0.94; o.vy *= 0.94; }); parts = parts.filter(function (o) { return o.t < o.l; });
			flashes.forEach(function (o) { o.t += dt; }); flashes = flashes.filter(function (o) { return o.t < 0.6; }); ghosts.forEach(function (o) { o.t += dt; }); ghosts = ghosts.filter(function (o) { return o.t < 0.5; }); texts.forEach(function (o) { o.t += dt; }); texts = texts.filter(function (o) { return o.t < 1.3; });
			run.shake = Math.max(0, run.shake - dt * 2.5); if (tipT > 0 && (tipT -= dt) <= 0) tip("", 0);
			cams.forEach(function (c, i) { var p = g.p[i], k = c.jump ? 1 : 1 - Math.pow(0.0004, dt); if (!p.alive && !c.jump) return; var ax = p.x + Math.cos(p.a) * 2.5, ay = p.y + Math.sin(p.a) * 2.5; if (c.jump && Math.hypot(c.x - ax, c.y - ay) > 1) { k = 1 - Math.pow(0.00002, dt); if (Math.hypot(c.x - ax, c.y - ay) < 3) c.jump = 0; } c.x += (ax - c.x) * k; c.y += (ay - c.y) * k; });
			if (dirtyMini || tm - miniT > 0.5) drawMini(); hud();
			if (g.over && !run.demo && overAt && tm >= overAt) { overAt = 0; finish(); }
			if (run.demo && g.over) begin({ demo: true });
		}
		if (live || menuOn === "") draw();
	}
	function loop(t) { var dt = Math.min(0.05, (t - lastT) / 1000 || 0.016); lastT = t; if (stage.offsetParent !== null) tick(dt); requestAnimationFrame(loop); }

	/* ---------- steering: fingers, mouse, keys, gamepads ---------- */
	var joy = [null, null], mouse = null, keys = {}, KA = { ArrowUp: [1, 0, -1], ArrowDown: [1, 0, 1], ArrowLeft: [1, -1, 0], ArrowRight: [1, 1, 0], KeyW: [0, 0, -1], KeyS: [0, 0, 1], KeyA: [0, -1, 0], KeyD: [0, 1, 0] };
	function steer() {
		var two = run.g.humans === 2, v = [[0, 0], [0, 0]], i, k; for (k in keys) if (keys[k] && KA[k]) { i = two ? KA[k][0] : 0; v[i][0] += KA[k][1]; v[i][1] += KA[k][2]; }
		var ps = navigator.getGamepads ? navigator.getGamepads() : [], n = 0; for (i = 0; i < ps.length && n < 2; i++) { var p = ps[i]; if (!p || !p.connected) continue; var x = p.axes[0] || 0, y = p.axes[1] || 0, b = p.buttons; if (Math.hypot(x, y) < 0.3) { x = (b[15] && b[15].pressed ? 1 : 0) - (b[14] && b[14].pressed ? 1 : 0); y = (b[13] && b[13].pressed ? 1 : 0) - (b[12] && b[12].pressed ? 1 : 0); } if (x || y) v[two ? n : 0] = [x, y]; n++; }
		for (i = 0; i < 2; i++) { if (v[i][0] || v[i][1]) { run.input[i] = Math.atan2(v[i][1], v[i][0]); if (!i) mouse = null; } else if (joy[i] && joy[i].on) run.input[i] = joy[i].a; }
		if (mouse && !two && !joy[0]) { var c = cams[0], q = run.g.p[0], dx = mouse[0] - (G.w / 2 + (q.x - c.x) * c.z), dy = mouse[1] - (G.h / 2 + (q.y - c.y) * c.z); if (Math.hypot(dx, dy) > 14) run.input[0] = Math.atan2(dy, dx); }
	}
	function pos(e) { var r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
	function side(p) { if (!run || run.g.humans < 2) return 0; return G.w > G.h ? (p[0] > G.w / 2 ? 1 : 0) : p[1] > G.h / 2 ? 1 : 0; }
	stage.addEventListener("pointerdown", function (e) { if (menuOn || paused || e.target.closest("button")) return; stage.focus({ preventScroll: true }); wake(); if (e.pointerType === "mouse" && run.g.humans < 2) { mouse = pos(e); return; } var p = pos(e), i = side(p); joy[i] = { id: e.pointerId, x: p[0], y: p[1], a: run.g.p[i].a, on: false }; mouse = null; try { stage.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); });
	stage.addEventListener("pointermove", function (e) {
		if (menuOn || paused) return; var p = pos(e), i; if (e.pointerType === "mouse" && run.g.humans < 2) { mouse = p; return; }
		for (i = 0; i < 2; i++) { var j = joy[i]; if (!j || j.id !== e.pointerId) continue; var dx = p[0] - j.x, dy = p[1] - j.y, d = Math.hypot(dx, dy); if (d > 9) { j.a = Math.atan2(dy, dx); j.on = true; } if (d > 46) { j.x = p[0] - dx / d * 46; j.y = p[1] - dy / d * 46; } }
	});
	function lift(e) { for (var i = 0; i < 2; i++) if (joy[i] && joy[i].id === e.pointerId) joy[i] = null; } stage.addEventListener("pointerup", lift); stage.addEventListener("pointercancel", lift);
	stage.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") mouse = null; }); stage.addEventListener("contextmenu", function (e) { if (!menuOn) e.preventDefault(); });
	function active() { var a = document.activeElement; if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return false; return !paused || view.classList.contains("mes-pfill") || view.contains(a); }
	document.addEventListener("keydown", function (e) {
		if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector(".mes-ss-open, .ss-win") || !active()) return; var c = e.code;
		if (KA[c] && !paused) { keys[c] = 1; e.preventDefault(); return; }
		if (c === "Escape" || c === "KeyP") { if (menuOn === "" || !menuOn) { pause(); e.preventDefault(); e.stopPropagation(); } else if (run && !run.demo && !run.paid && (menuOn === "pause" || c === "Escape")) { resume(); e.preventDefault(); e.stopPropagation(); } else if (menuOn !== "home" && c === "Escape") { home(); e.preventDefault(); e.stopPropagation(); } return; }
		if ((c === "Space" || c === "Enter") && menuOn && !(document.activeElement && document.activeElement.closest(".ls-ov button, a, .ls-vbar"))) { if (menuOn === "pause") resume(); else if (menuOn === "home" || menuOn === "over") play(); e.preventDefault(); return; }
		if (c === "KeyM") sound(); else if (c === "KeyF") { var b = view.querySelector(".mes-pbtn"); if (b) b.click(); }
	}, true);
	document.addEventListener("keyup", function (e) { if (KA[e.code]) keys[e.code] = 0; }, true);
	var padA = false, padS = false; setInterval(function () { var ps = navigator.getGamepads ? navigator.getGamepads() : [], a = false, s = false, i; for (i = 0; i < ps.length; i++) if (ps[i] && ps[i].connected) { a = a || !!(ps[i].buttons[0] && ps[i].buttons[0].pressed); s = s || !!(ps[i].buttons[9] && ps[i].buttons[9].pressed); } if (a && !padA && menuOn && stage.offsetParent !== null) { if (menuOn === "pause") resume(); else if (menuOn === "home" || menuOn === "over") play(); } if (s && !padS) { if (!menuOn) pause(); else if (menuOn === "pause") resume(); } padA = a; padS = s; }, 60);

	/* ---------- menus ---------- */
	var COIN = '<img class="co" src="' + IMG + 'coin.webp" alt="coins">';
	function btn(o, t, cls, more) { return '<button type="button" class="ls-b ' + (cls || "") + '" data-o="' + o + '"' + (more || "") + ">" + t + "</button>"; }
	function open(id, html, x) {
		menuOn = id; paused = true; stage.classList.toggle("is-menu", id !== "pause"); document.documentElement.classList.toggle("ls-gaming", id === "pause"); var old = ovEl.scrollTop, same = ovEl.getAttribute("data-m") === id; ovEl.setAttribute("data-m", id);
		ovEl.innerHTML = '<div class="ls-panel" role="dialog" aria-label="Landsnip menu">' + (x ? '<button type="button" class="ls-x" data-o="' + x + '" aria-label="Close">✕</button>' : "") + html + "</div>"; ovEl.hidden = false; ovEl.scrollTop = same ? old : 0; refreshPics(); tip("", 0); keys = {}; joy = [null, null];
	}
	function close() { ovEl.hidden = true; ovEl.innerHTML = ""; ovEl.removeAttribute("data-m"); menuOn = ""; paused = false; stage.classList.remove("is-menu"); document.documentElement.classList.add("ls-gaming"); try { stage.focus({ preventScroll: true }); } catch (e) {} }
	function opt(k, v, on, h) { return '<button type="button" class="ls-opt" data-s="' + k + '" data-v="' + v + '" aria-pressed="' + !!on + '">' + h + "</button>"; }
	function home() {
		if (!run || !run.demo) begin({ demo: true });
		var h = '<div class="ls-top"><canvas data-head="me" width="128" height="128"></canvas><div><h3>MES Landsnip</h3><span class="ls-purse">' + COIN + " " + plural(S.coins, "coin") + '</span></div></div>' + btn("play", "▶ Play", "ls-b--go ls-b--big");
		h += '<div class="ls-bs">' + btn("shop", "🎨 Skins") + btn("goals", "⭐ Goals" + goalsLeft()) + btn("stats", "📊 Statistics") + btn("how", "How to play") + "</div>";
		h += '<h4>Mode</h4><div class="ls-opts">'; Object.keys(L.MODES).forEach(function (k) { h += opt("mode", k, S.mode === k, esc(L.MODES[k].name)); }); h += '</div><p class="s">' + esc(L.MODES[S.mode].text) + "</p>";
		h += '<h4>Level</h4><div class="ls-opts lv">'; L.LEVELS.forEach(function (v, i) { h += opt("lv", i, S.lv === i, v.name); }); h += '</div><h4>Speed</h4><div class="ls-opts lv">' + speeds(S.speed) + '</div><h4>Map</h4><div class="ls-opts maps">' + opt("map", "random", S.map === "random", '<canvas data-map="random" width="100" height="100"></canvas>Surprise'); Object.keys(L.MAPS).forEach(function (k) { h += opt("map", k, S.map === k, '<canvas data-map="' + k + '" width="100" height="100"></canvas>' + esc(L.MAPS[k].name)); }); h += "</div>";
		h += '<div class="ls-bs">' + sw("two", "👥 Two players", S.two) + sw("self", "My own trail is safe", S.self) + sw("snd", "🔊 Sound", S.snd) + sw("calm", "Less movement", S.calm) + (APP ? btn("about", "About") : "") + "</div>"; open("home", h);
	}
	function sw(k, t, on) { return btn("sw", t + ": " + (on ? "on" : "off"), "", ' data-k="' + k + '" aria-pressed="' + !!on + '"'); }
	function goalsLeft() { var d = day(), n = SH.goals(d.d).filter(function (q) { return !d.done[q.i]; }).length; return n ? " (" + n + ")" : " ✓"; }
	function pause() { if (!run || run.demo || run.g.over) return; open("pause", '<h3>Paused</h3><p class="s">' + esc(run.g.M.name) + ", " + esc(L.MAPS[run.g.map].name) + ", " + L.LEVELS[run.g.lv].name + '</p><div class="ls-bs">' + btn("resume", "▶ Go on", "ls-b--go") + btn("again", "↺ Start again") + btn("end", run.g.M.relax ? "Finish and count coins" : "End this game") + "</div><h4>Speed</h4><div class=\"ls-opts lv\">" + speeds(run.g.pace) + "</div><div class=\"ls-bs\">" + sw("snd", "🔊 Sound", S.snd) + sw("calm", "Less movement", S.calm) + "</div>", "resume"); }
	function speeds(on) { return L.SPEEDS.map(function (v, i) { return opt("speed", i, on === i, v.name); }).join(""); }
	function resume() { close(); say("Go on!"); }
	function play() { wake(); begin(); close(); draw(); }
	/* a finished game: coins, goals, best results */
	function finish() {
		var g = run.g, p = g.p[0], pay = L.pay(g, p), r = L.ranking(g), sum = pay.sum, i; if (run.paid) return; run.paid = true; if (!lastMini || g.over !== "out") { drawMini(); lastMini = snap(); }
		for (i = 1; i < g.humans; i++) { var q = L.pay(g, g.p[i]); sum += q.found + q.cuts; pay.cuts += q.cuts; pay.found += q.found; } S.coins += sum; S.st.coins += sum; S.st.games++; S.games++; S.tips++; S.st.secs += g.t / L.HZ; if (g.over === "win") S.st.wins++;
		var pct = Math.max(p.top, p.last || 0) / g.free * 100, now = g.over === "out" ? (p.last || 0) / g.free * 100 : g.cnt[p.land] / g.free * 100, key = g.mode, rec = !S.best[key] || pct > S.best[key]; if (rec) S.best[key] = Math.round(pct * 10) / 10;
		var d = day(); d.maps[g.map] = 1; d.modes[g.mode] = 1; goal("games", 1); goal("own", pct, 1); goal("maps", Object.keys(d.maps).length, 1); goal("modes", Object.keys(d.modes).length, 1); if (pay.pl <= 3 && !g.M.relax) goal("podium", 1); save(); sfx(g.over === "win" ? "win" : "end");
		var two = g.humans === 2 && !g.M.teams, w2 = two && r.filter(function (x) { return x.human; })[0], t = two ? (L.ranking(g)[0].human || g.over === "win" ? "Player " + w2.land + " wins!" : "Game over") : g.over === "win" ? (g.M.teams ? "Your team wins!" : "You win!") : g.M.relax ? "Nicely coloured!" : g.over === "time" || g.over === "lost" ? (g.M.teams ? "Your team came " + ["", "first", "second", "third"][pay.pl] : "You came number " + pay.pl) : "Snipped!";
		var cheapest = SH.SKINS.filter(function (s) { return !owns("skin", s) && s.p <= S.coins; }).length;
		run.res = { t: t, pct: Math.max(now, pct), pay: pay, sum: sum };
		var h = '<div class="ls-res"><canvas data-shot width="300" height="300"></canvas><div><h3 style="margin-right:0">' + esc(t) + '</h3><div class="n">' + pc(pct) + '</div><p class="s">' + (rec && S.st.games > 1 ? "Your best in " + esc(g.M.name) + "!" : "most land you had; best in " + esc(g.M.name) + ": " + pc(S.best[key])) + (g.over === "out" && run.why ? "<br>" + esc(run.why) : "") + "</p></div></div>";
		h += '<div class="ls-pay"><span class="t">+' + sum + " coins</span>" + bit("land", pay.land) + bit("trails cut", pay.cuts) + bit("found", pay.found) + bit("time", pay.time) + bit("place " + pay.pl, pay.place) + (run.goals ? bit("goals", run.goals) : "") + '</div><p class="ls-purse">' + COIN + " " + plural(S.coins, "coin") + (cheapest ? ': enough for any of ' + cheapest + " skins" : "") + "</p>";
		h += '<div class="ls-bs">' + btn("play", "▶ Play again", "ls-b--go") + btn("shop", "🎨 Skins") + (window.MESScoreShare ? btn("share", MESScoreShare.label()) : "") + btn("home", "Menu") + "</div>"; open("over", h); say(t + " " + pc(pct) + ", " + plural(sum, "coin") + " earned.");
	}
	function bit(n, v) { return v ? "<span>" + n + " +" + v + "</span>" : ""; }
	function share() {
		var g = run.g, R = run.res, shot = lastMini; MESScoreShare.open({ game: "landsnip", name: "MES Landsnip", accent: "#e8590c", icon: (APP ? "" : "/landsnip/") + "img/logo.png", tag: "landsnip", url: SITE + "?m=" + g.mode + "&map=" + g.map, title: pc(R.pct), sub: g.M.name + ", " + L.MAPS[g.map].name, stats: [["Level", L.LEVELS[g.lv].name], ["Trails cut", String(g.p[0].kills)], ["Time", clock(g.t / L.HZ)]],
			text: "✂️ I captured " + pc(R.pct) + " of the " + L.MAPS[g.map].name.toLowerCase() + " map in MES Landsnip (" + g.M.name + ", " + L.LEVELS[g.lv].name + ")!", board: { w: 300, h: 300, draw: function (c) { c.fillStyle = run.th.sea; c.fillRect(0, 0, 300, 300); c.drawImage(shot, 0, 0, 300, 300); } } });
	}
	/* the shop */
	var tab = "Colours", find = "", slot = "skin", back = "home";
	function price(kind, o, on) { return on ? '<b class="ok">✓ in use</b>' : owns(kind, o) ? '<b class="ok">yours</b>' : '<b class="' + (o.p > S.coins ? "no" : "") + '">' + COIN + o.p + "</b>"; }
	function shop() {
		var h = '<h3>Skins</h3><p class="ls-purse">' + COIN + " " + plural(S.coins, "coin") + "</p>", tabs = ["Colours", "Patterns", "Animals", "Food", "Space and magic", "Teams", "Trails", "Capture effects"], q = find.trim().toLowerCase();
		if (kit || S.avc) h += '<div class="ls-av"><canvas data-head="av" width="120" height="120"></canvas><div>' + (face ? sw("av", "Play as my avatar", S.av) : '<b>Play as your own avatar</b><p class="s">Make one first' + (APP ? " on mes.fm/avatar, then paste its code here." : ", or paste an avatar code.") + "</p>") + '<div class="row"><input class="ls-find" id="ls-avc" placeholder="Avatar code" aria-label="Avatar code" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(S.avc) + '">' + btn("avc", "Use") + '</div><p class="s"><a href="' + (APP ? "https://mes.fm" : "") + '/avatar" target="_blank" rel="noopener">' + (face ? "Change my avatar" : "Make my avatar") + "</a></p></div></div>";
		if (S.two) h += '<div class="ls-opts" style="margin-bottom:10px">' + opt("slot", "skin", slot === "skin", "Player 1") + opt("slot", "skin2", slot === "skin2", "Player 2") + "</div>"; else slot = "skin";
		h += '<input class="ls-find" id="ls-find" type="search" placeholder="Search ' + (SH.SKINS.length + SH.TRAILS.length + SH.FX.length) + ' things" aria-label="Search skins" value="' + esc(find) + '"><div class="ls-tabs" role="group" aria-label="Kinds">'; tabs.forEach(function (t) { h += '<button type="button" data-tab="' + t + '" aria-pressed="' + (t === tab && !q) + '">' + t + "</button>"; }); h += '</div><div class="ls-shop" id="ls-list">' + list(q) + "</div>"; open("shop", h, back === "over" ? "over" : "home");
	}
	function list(q) {
		var h = ""; SH.SKINS.forEach(function (s) { if (q ? (s.n + " " + s.g).toLowerCase().indexOf(q) < 0 : s.g !== tab) return; h += it("skin", s, S[slot] === s.id, '<canvas data-skin="' + s.id + '" width="128" height="128"></canvas>'); });
		SH.TRAILS.forEach(function (s) { if (q ? (s.n + " trail").toLowerCase().indexOf(q) < 0 : tab !== "Trails") return; h += it("trail", s, S.trail === s.id, '<canvas data-trail="' + s.id + '" width="128" height="128"></canvas>'); });
		SH.FX.forEach(function (s) { if (q ? (s.n + " capture effect").toLowerCase().indexOf(q) < 0 : tab !== "Capture effects") return; h += it("fx", s, S.fx === s.id, '<canvas data-fx="' + s.id + '" width="128" height="128"></canvas>'); });
		return h || '<p class="s">Nothing with that name.</p>';
	}
	function it(kind, s, on, c) { return '<button type="button" class="ls-it' + (on ? " on" : "") + '" data-buy="' + kind + '" data-id="' + s.id + '" aria-pressed="' + on + '">' + c + "<span>" + esc(s.n) + "</span>" + price(kind, s, on) + "</button>"; }
	function buy(kind, id) {
		var o = (kind === "skin" ? SH.SKINS : kind === "trail" ? SH.TRAILS : SH.FX).filter(function (x) { return x.id === id; })[0]; if (!o) return;
		if (!owns(kind, o)) { if (S.coins < o.p) { toast("You need " + plural(o.p - S.coins, "more coin") + " for " + o.n + ". Play a game!"); sfx("no"); return; } S.coins -= o.p; S.st.spent += o.p; S.own[kind + ":" + id] = 1; toast(o.n + " is yours."); sfx("power"); } else sfx("coin");
		S[kind === "skin" ? slot : kind] = id; if (kind === "skin" && slot === "skin" && S.av && !face) S.av = 0; save(); patt = {}; shopKeep();
	}
	function shopKeep() { var f = document.activeElement && document.activeElement.getAttribute("data-id"), t = ovEl.querySelector(".ls-tabs"), x = t ? t.scrollLeft : 0; shop(); t = ovEl.querySelector(".ls-tabs"); if (t) t.scrollLeft = x; if (f) { var b = ovEl.querySelector('[data-id="' + f + '"]'); if (b) b.focus({ preventScroll: true }); } }
	function goals() { var d = day(), h = '<h3>Goals for today</h3><p class="s">Three new ones every day.</p>'; SH.goals(d.d).forEach(function (q) { var v = d.n[q.k] || 0, ok = d.done[q.i]; h += '<div class="ls-goal"><span>' + esc(q.t) + "</span><b>" + (ok ? "✓ done" : "+" + q.p + " " + COIN) + '</b><div class="g"><i style="width:' + Math.min(100, v / q.n * 100) + '%"></i></div><small class="s">' + (Math.min(q.n, Math.floor(v * 10) / 10)) + " of " + q.n + "</small></div>"; }); open("goals", h + '<div class="ls-bs">' + btn("play", "▶ Play", "ls-b--go") + "</div>", "home"); }
	function stats() { var s = S.st, h = '<h3>Statistics</h3><p class="s">Kept on this device only.</p><div class="ls-st">'; [["Games", num(s.games)], ["Wins", num(s.wins)], ["Trails cut", num(s.cuts)], ["Biggest loop", pc(s.loop)], ["Coins earned", num(s.coins)], ["Coins spent", num(s.spent)], ["Time played", Math.floor(s.secs / 60) + " min"], ["Skins owned", num(SH.SKINS.filter(function (x) { return owns("skin", x); }).length) + " / " + SH.SKINS.length]].forEach(function (x) { h += "<div><small>" + x[0] + "</small><b>" + x[1] + "</b></div>"; }); h += '</div><h4>Most land</h4><div class="ls-st">'; Object.keys(L.MODES).forEach(function (k) { h += "<div><small>" + esc(L.MODES[k].name) + "</small><b>" + (S.best[k] ? pc(S.best[k]) : "–") + "</b></div>"; }); open("stats", h + '</div><div class="ls-bs">' + btn("clear", "Clear everything") + "</div>", "home"); }
	function how() { open("how", '<h3>How to play</h3><p><b>Leave your land</b> and you draw a trail. <b>Come back home</b> and everything inside the loop is yours.</p><p><b>Never let anybody cross your trail</b> while you are out, and do not cross it yourself. Cross a rival\'s trail and they are out, and you keep their land. The edge of the map never hurts you.</p><p>On your own land you are safe. Coins on the map count when you touch them, or when your loop goes around them.</p><p>' + (COARSE ? "Put a finger anywhere and drag to steer." : "Steer with the mouse, the arrow keys or W A S D, or a gamepad. Esc pauses.") + '</p><p class="s">Coins only come from playing. Nothing is sold for real money.</p><div class="ls-bs">' + btn("play", "▶ Play", "ls-b--go") + "</div>", "home"); }
	/* small pictures inside the menus */
	function refreshPics() {
		if (ovEl.hidden) return; paintProps(ovEl);
		ovEl.querySelectorAll("canvas[data-head]").forEach(function (c) { var k = c.getContext("2d"), n = c.width, f = c.getAttribute("data-head") === "av" ? face : S.av && face; k.clearRect(0, 0, n, n); drawHead(k, SH.skin(S.skin), n, f); });
		ovEl.querySelectorAll("canvas[data-skin]").forEach(function (c) { var k = c.getContext("2d"), s = SH.skin(c.getAttribute("data-skin")); k.clearRect(0, 0, 128, 128); k.save(); k.beginPath(); rr(k, 4, 58, 120, 64, 22); k.fillStyle = AR.mix(s.c, "#000000", 0.35); k.fill(); k.beginPath(); rr(k, 4, 50, 120, 62, 22); k.clip(); k.drawImage(art.tile(s), 4, 30, 120, 120); k.restore(); k.save(); k.translate(20, 0); drawHead(k, s, 88); k.restore(); });
		ovEl.querySelectorAll("canvas[data-trail]").forEach(function (c) { var k = c.getContext("2d"), p = [], i; k.clearRect(0, 0, 128, 128); for (i = 0; i <= 40; i++) p.push(18 + i * 2.3, 64 + Math.sin(i / 40 * TAU) * 34); art.trail(k, c.getAttribute("data-trail"), SH.skin(S.skin), p, 22, 1); });
		ovEl.querySelectorAll("canvas[data-fx]").forEach(function (c) { var k = c.getContext("2d"), hold = [cx, parts], i, r = 5; parts = []; function q() { r = (r * 48271) % 2147483647; return r / 2147483647; } for (i = 0; i < 15; i++) { spark(c.getAttribute("data-fx"), 1 + q() * 8, 1 + q() * 8, SH.skin(S.skin)); parts[i].t = parts[i].l * q() * 0.5; parts[i].r = 0.5 + q() * 0.4; } k.setTransform(1, 0, 0, 1, 0, 0); k.clearRect(0, 0, 128, 128); k.setTransform(12.8, 0, 0, 12.8, 0, 0); cx = k; sparks(); cx = hold[0]; parts = hold[1]; k.setTransform(1, 0, 0, 1, 0, 0); });
		ovEl.querySelectorAll("canvas[data-map]").forEach(function (c) { mapPic(c, c.getAttribute("data-map")); });
		var sh = ovEl.querySelector("canvas[data-shot]"); if (sh && lastMini) { var k = sh.getContext("2d"); k.fillStyle = run.th.sea; k.fillRect(0, 0, 300, 300); k.drawImage(lastMini, 0, 0, 300, 300); }
	}
	function rr(k, x, y, w, h, r) { k.moveTo(x + r, y); k.arcTo(x + w, y, x + w, y + h, r); k.arcTo(x + w, y + h, x, y + h, r); k.arcTo(x, y + h, x, y, r); k.arcTo(x, y, x + w, y, r); k.closePath(); }
	function drawHead(k, s, n, f) { k.drawImage(art.head(s, n, f || null), 0, 0, n, n); if (s.m !== "pic" && !f) art.eyes(k, n / 2, n * 0.42, n * 0.36, 0.6, false); }
	function mapPic(c, id) { var k = c.getContext("2d"), n = 100, x, y; if (id === "random") { k.clearRect(0, 0, n, n); k.fillStyle = "#ffd34d"; k.font = "800 74px system-ui, sans-serif"; k.textAlign = "center"; k.fillText("?", 50, 76); return; } var t = art.theme(id), M = L.MAPS[id]; k.fillStyle = t.sea; k.beginPath(); rr(k, 2, 2, 96, 96, 18); k.fill(); [[t.side, 5], [t.g1, 0]].forEach(function (q) { k.fillStyle = q[0]; for (y = 0; y < 42; y++) for (x = 0; x < 42; x++) if (M.shape((x - 20.5) / 21, (y - 20.5) / 21)) k.fillRect(8 + x * 2, 6 + y * 2 + q[1], 2.2, 2.2); }); if (t.rock.length && M.rocks) { art.pic(k, "props", t.rock[0], 34, 40, 24); if (M.rocks > 3) art.pic(k, "props", t.rock[t.rock.length - 1], 66, 62, 24); } }

	ovEl.addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return; wake(); var o = b.getAttribute("data-o"), s = b.getAttribute("data-s"), v = b.getAttribute("data-v");
		if (b.hasAttribute("data-buy")) return buy(b.getAttribute("data-buy"), b.getAttribute("data-id")); if (b.hasAttribute("data-tab")) { tab = b.getAttribute("data-tab"); find = ""; return shopKeep(); }
		if (s) { if (s === "slot") { slot = v; return shopKeep(); } S[s] = s === "lv" || s === "speed" ? +v : v; save(); sfx("coin"); if (menuOn === "pause") { L.setSpeed(run.g, S.speed); pause(); } else home(); var f = ovEl.querySelector('[data-s="' + s + '"][data-v="' + v + '"]'); if (f) f.focus({ preventScroll: true }); return; }
		if (o === "sw") { var k = b.getAttribute("data-k"); S[k] = k === "av" ? (S.av ? 0 : 1) : !S[k]; save(); if (k === "snd") sndBtn(); var m = menuOn; if (m === "home") home(); else if (m === "pause") pause(); else shop(); return; }
		if (o === "play" || o === "again") play(); else if (o === "resume") resume(); else if (o === "home") { back = "home"; home(); } else if (o === "shop") { back = menuOn === "over" ? "over" : "home"; find = ""; shop(); } else if (o === "goals") goals(); else if (o === "stats") stats(); else if (o === "how") how(); else if (o === "share") share(); else if (o === "over") { back = "home"; home(); }
		else if (o === "about") open("about", APP.about, "home");
		else if (o === "end") { var g = run.g; g.over = "time"; finish(); }
		else if (o === "avc") { var t = $("ls-avc").value.trim(), a = null; if (!t) { S.avc = ""; save(); loadFace(); return shop(); } try { a = window.MESAvatar && MESAvatar.decode(t); } catch (x) {} if (!a) return toast("That is not an avatar code. Copy it on mes.fm/avatar."); S.avc = t; S.av = 1; save(); loadFace(); toast("Hello! You now play as your avatar."); shop(); }
		else if (o === "clear") { if (confirm("Clear your coins, skins, best results and statistics on this device?")) { S.coins = SH.START; S.own = {}; S.skin = "c-tangerine"; S.skin2 = "c-ocean"; S.trail = "plain"; S.fx = "ripple"; S.best = {}; S.day = null; S.st = { games: 0, wins: 0, cuts: 0, coins: 0, spent: 0, loop: 0, secs: 0 }; save(); stats(); } }
	});
	ovEl.addEventListener("input", function (e) { if (e.target.id === "ls-find") { find = e.target.value; $("ls-list").innerHTML = list(find.trim().toLowerCase()); ovEl.querySelectorAll("[data-tab]").forEach(function (b) { b.setAttribute("aria-pressed", String(!find.trim() && b.getAttribute("data-tab") === tab)); }); refreshPics(); } });
	function menu() { if (menuOn) { if (menuOn === "pause") resume(); else home(); } else pause(); }
	$("ls-menu").addEventListener("click", menu); $("ls-hmenu").addEventListener("click", menu); $("ls-shop").addEventListener("click", function () { if (!menuOn) pause(); if (!menuOn || menuOn === "pause") return toast("Finish or end this game first."); back = "home"; find = ""; shop(); });
	function sound() { S.snd = !S.snd; save(); sndBtn(); if (S.snd) { wake(); sfx("coin"); } } function sndBtn() { $("ls-snd").setAttribute("aria-pressed", String(S.snd)); $("ls-snd").textContent = S.snd ? "🔊 Sound" : "🔇 Sound"; } $("ls-snd").addEventListener("click", sound); sndBtn();
	document.addEventListener("visibilitychange", function () { if (document.hidden) { if (!paused) pause(); save(); } }); window.addEventListener("blur", function () { keys = {}; });

	/* ---------- sounds ---------- */
	var ac = null; function wake() { if (!S.snd) return; try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); } catch (e) { ac = null; } }
	function tone(f, t, l, v, type, to) { var o = ac.createOscillator(), g = ac.createGain(), n = ac.currentTime + t; o.type = type || "sine"; o.frequency.setValueAtTime(f, n); if (to) o.frequency.exponentialRampToValueAtTime(to, n + l); g.gain.setValueAtTime(0.0001, n); g.gain.exponentialRampToValueAtTime(v, n + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, n + l); o.connect(g); g.connect(ac.destination); o.start(n); o.stop(n + l + 0.02); }
	function sfx(k, v) {
		if (!S.snd || !ac || ac.state !== "running") return;
		if (k === "cap") { var n = 2 + Math.round(v * 5); for (var i = 0; i < n; i++) tone(392 * Math.pow(2, [0, 4, 7, 12, 16, 19, 24][i] / 12), i * 0.055, 0.2, 0.09, "triangle"); }
		else if (k === "cut") { tone(1800, 0, 0.06, 0.08, "square", 700); tone(2100, 0.08, 0.07, 0.08, "square", 800); tone(660, 0.17, 0.2, 0.1, "triangle"); } else if (k === "dead") { tone(420, 0, 0.5, 0.14, "sawtooth", 70); } else if (k === "pop") tone(500, 0, 0.12, 0.05, "triangle", 160);
		else if (k === "coin") { tone(988, 0, 0.07, 0.07, "square"); tone(1319, 0.06, 0.16, 0.06, "square"); } else if (k === "power") [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.06, 0.16, 0.08, "triangle"); }); else if (k === "win") [523, 659, 784, 1047, 784, 1047, 1319].forEach(function (f, i) { tone(f, i * 0.12, 0.26, 0.1, "triangle"); }); else if (k === "end") [523, 440, 392].forEach(function (f, i) { tone(f, i * 0.13, 0.25, 0.08, "triangle"); }); else if (k === "no") tone(180, 0, 0.16, 0.08, "square");
	}
	function buzz(p) { if (S.snd && navigator.vibrate && COARSE) try { navigator.vibrate(p); } catch (e) {} }

	/* ---------- start ---------- */
	function panel() { if (window.MESPanel && !view.__mesPanel) window.MESPanel.add(view, { bar: $("ls-vbar"), title: "MES Landsnip", noTheme: true, onChange: function () { setTimeout(layout, 40); } }); }
	(function wait(n) { if (window.MESPanel) panel(); else if (n < 200) setTimeout(function () { wait(n + 1); }, 50); })(0);
	if (window.ResizeObserver) new ResizeObserver(layout).observe(stage); window.addEventListener("resize", layout);
	begin({ demo: true }); home(); layout(); requestAnimationFrame(loop);
	window.MESSnipDebug = { S: S, run: function () { return run; }, step: function (ms) { for (var t = 0; t < ms; t += 16) tick(0.016); }, begin: begin, play: play, home: home, shop: shop, pause: pause, menu: function () { return menuOn; }, save: save, input: function (a) { run.input[0] = a; }, face: loadFace,
		back: function () { if (!menuOn) { pause(); return true; } if (menuOn === "pause") { resume(); return true; } if (menuOn !== "home") { back = "home"; home(); return true; } return false; } };
})();
