/* MES New Year Countdown -- mes.fm/new-year-countdown (UI; time maths in lib.js, global NY). Notes: claude-notes/new-year-countdown.md
 * Links: ?in=tokyo (city) or ?tz=Asia/Tokyo, ?e=lunar (other New Years), the message in the #m= part so that it never reaches a server.
 * Debug: window.__ny = {to(ms before midnight), draw(n), S} */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); }, root = $("ny"); if (!root || !window.NY) return;
	var KEY = "mes-new-year-countdown:v1", CK = window.CK, still = window.matchMedia && matchMedia("(prefers-reduced-motion:reduce)").matches;
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function toast(m) { var t = $("ny-toast"); t.textContent = m; t.classList.add("tu-toast--show"); clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 2200); }
	var own = window.MESZone ? MESZone.own() : Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
	var S = { tz: "", city: -1, e: "ny", m: "", snd: false }, shift = 0;   // tz "" = own zone; shift = rehearsal: how far our clock runs ahead of the real one
	try { var o = JSON.parse(localStorage.getItem(KEY) || "{}"); if (o.e) S.e = NY.event(o.e).id; S.m = String(o.m || "").slice(0, 80); if (typeof o.city === "string") { S.city = NY.cityBySlug(o.city); } } catch (e) {}
	(function () {
		var q = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.slice(1)), c = NY.cityBySlug(q.get("in") || ""), z = q.get("tz");
		if (q.has("in") || z || q.has("e")) { S.city = -1; S.e = NY.event(q.get("e")).id; S.m = ""; }
		if (c >= 0) S.city = c; else if (z && CK.valid(z)) S.tz = z;
		if (h.get("m")) S.m = h.get("m").slice(0, 80);
	})();
	function save() { try { localStorage.setItem(KEY, JSON.stringify({ e: S.e, m: S.m, city: S.city >= 0 ? NY.slug(NY.CITIES[S.city][0]) : "" })); } catch (e) {} }
	function zone() { return S.city >= 0 ? NY.CITIES[S.city][2] : S.tz || own; }
	function placeName() { return S.city >= 0 ? NY.CITIES[S.city][0] : CK.city(zone()); }
	function now() { return Date.now() + shift; }
	function text(ms, opts, tz) { opts = opts || {}; return window.MESZone ? MESZone.text(ms, tz || own, opts, undefined) : new Intl.DateTimeFormat(undefined, Object.assign({ timeZone: tz || own }, opts)).format(new Date(ms)); }

	/* ---------- choices ---------- */
	$("ny-event").innerHTML = NY.EVENTS.map(function (e) { return '<option value="' + e.id + '">' + esc(e.name) + "</option>"; }).join("");
	function fillPlaces() {
		var h = '<option value="own">My time zone (' + esc(CK.city(own)) + ")</option>"; if (S.tz && S.tz !== own) h += '<option value="tz">' + esc(CK.city(S.tz)) + "</option>";
		h += NY.CITIES.map(function (c, i) { return [c[0] + ", " + c[1], i, c[2]]; }).sort(function (a, b) { return a[0].localeCompare(b[0]); }).map(function (c) { return '<option value="' + c[1] + '" data-search="' + esc(c[2].replace(/[\/_]/g, " ")) + '">' + esc(c[0]) + "</option>"; }).join("");
		$("ny-place").innerHTML = h;
	}
	fillPlaces();
	function sync() { $("ny-event").value = S.e; $("ny-place").value = S.city >= 0 ? String(S.city) : S.tz && S.tz !== own ? "tz" : "own"; $("ny-text").value = S.m; }
	sync(); if (window.MESSelect) MESSelect.enhance($("ny-place"), { placeholder: "Search a city or country…", noun: "places" });
	function choose(city) { S.city = city; if (city < 0) S.tz = ""; real(); save(); sync(); tick(true); }
	$("ny-event").onchange = function () { S.e = this.value; real(); save(); tick(true); };
	$("ny-place").onchange = function () { if (this.value === "own") choose(-1); else if (this.value !== "tz") choose(+this.value); };
	$("ny-text").oninput = function () { S.m = this.value.slice(0, 80); save(); tick(true); };

	/* ---------- the countdown ---------- */
	var KEEP = NY.HOUR, cur = null, shown = "", bigN = -1;
	function tick(force) {
		var t = now(), tz = zone();
		if (!cur || force || t >= cur.ms + KEEP || t < cur.from) { cur = NY.occurrence(S.e, tz, t, KEEP); cur.from = t; }
		var left = cur.ms - t, p = NY.split(left), done = left <= 0, last = !done && p.total <= 10, ny = S.e === "ny";
		var key = done ? "done" : last ? "l" + p.s : p.total; if (key === shown && !force) return; shown = key;
		$("ny-top").textContent = done ? "" : last ? "" : ny ? "Countdown to " + cur.y : cur.greet + " · " + NY.event(S.e).name + (cur.label ? " · " + cur.label : "");
		var N = $("ny-num"); N.className = "ny-num" + (done ? " is-done" : last ? " is-last" : "");
		if (done) N.innerHTML = "<div><b>" + esc(cur.greet) + (ny ? " " + cur.y + "!" : "!") + "</b></div>";
		else if (last) { N.innerHTML = "<div><b>" + p.s + "</b></div>"; }
		else N.innerHTML = [[p.d, "day"], [p.h, "hour"], [p.m, "minute"], [p.s, "second"]].filter(function (x, i) { return i > 1 || p.d || (i && p.h); }).map(function (x, i) { return "<div><b>" + (i ? CK.pad(x[0]) : x[0]) + "</b><span>" + x[1] + (x[0] === 1 ? "" : "s") + "</span></div>"; }).join("");
		$("ny-when").textContent = last || done ? (done ? placeName() : "") : placeName() + ": " + text(cur.ms, { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" }, tz) + (Math.abs(CK.offsetMin(new Date(cur.ms), tz) - CK.offsetMin(new Date(cur.ms), own)) > 0 ? " (" + text(cur.ms, { weekday: "short", hour: "numeric", minute: "2-digit" }) + " your time)" : "");
		$("ny-msg").hidden = !S.m || last; $("ny-msg").textContent = S.m;
		var w = NY.world(t), nx = w.next, line = "";
		if (ny && !last) line = nx ? "Next midnight on Earth: " + names(nx, 2) + " in " + NY.words(nx.ms - t) + (w.done ? " · " + w.done + " of " + w.total + " places are in " + w.year : "") : "The whole world is in " + w.year + ".";
		else if (!last) line = NY.event(S.e).note;
		$("ny-next").textContent = line;
		if (last && p.s !== bigN) { bigN = p.s; tock(p.s); }
		if (done && !tick.party) { tick.party = true; boomUntil = Date.now() + 90000; }
		if (!done) tick.party = false;
		// the running clock goes in the tab's name only while another tab is open: Google keeps the name it sees, so the visible page keeps its real title with the year
		var ev = NY.event(S.e).name.replace(/ \(.*/, ""), real2 = ny ? "New Year Countdown " + cur.y + ": Live New Year's Eve Clock" : ev + " Countdown" + (cur.label && !/^\d+$/.test(cur.label) ? " " + cur.day[0] + ": " + cur.label : " " + cur.y), run = done ? cur.greet + "!" : (p.d ? p.d + "d " : "") + CK.pad(p.h) + ":" + CK.pad(p.m) + ":" + CK.pad(p.s) + " to " + (ny ? cur.y : ev), want = document.hidden ? run : real2;
		if (document.title !== want) document.title = want;
		var an = $("ny-ans"); if (an && (force || p.s === 0)) an.textContent = done ? cur.greet + (ny ? " " + cur.y : "") + "! It is past midnight in " + placeName() + "." : "It is " + NY.words(left) + " until " + (ny ? "New Year " + cur.y : ev) + " in " + placeName() + ". The clock at the top of this page counts the seconds.";
	}
	function names(g, n) { var a = g.cities.map(function (i) { return NY.CITIES[i][0]; }); return a.slice(0, n).join(" and ") + (a.length > n ? " (+" + (a.length - n) + ")" : ""); }

	/* ---------- rehearsal ---------- */
	function real() { shift = 0; $("ny-sim").hidden = true; boomUntil = 0; tick.party = false; bigN = -1; cur = null; }
	function rehearse(before) { real(); tick(true); var target = cur.ms <= Date.now() ? NY.occurrence(S.e, zone(), Date.now(), 0).ms : cur.ms; shift = target - before - Date.now(); cur = null; $("ny-sim").hidden = false; tick(true); }
	$("ny-try").onclick = function () { rehearse(10900); $("ny-stage").scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" }); };
	$("ny-simx").onclick = function (e) { e.stopPropagation(); real(); tick(true); };

	/* ---------- sound (made in the browser, no files) ---------- */
	var ac = null;
	function audio() { if (!S.snd) return null; try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); } catch (e) { return null; } return ac; }
	function tone(f, t0, len, vol) { var a = audio(); if (!a) return; var o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; o.type = "sine"; g.gain.setValueAtTime(vol, a.currentTime + t0); g.gain.exponentialRampToValueAtTime(.0001, a.currentTime + t0 + len); o.connect(g).connect(a.destination); o.start(a.currentTime + t0); o.stop(a.currentTime + t0 + len); }
	function tock(s) { if (S.snd) tone(s <= 3 ? 880 : 587, 0, .25, .25); }
	var noise = null;
	function bang(size) {
		var a = audio(); if (!a) return; if (!noise) { noise = a.createBuffer(1, a.sampleRate, a.sampleRate); var d = noise.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
		var s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime; s.buffer = noise; f.type = "lowpass"; f.frequency.setValueAtTime(900 * size, t); f.frequency.exponentialRampToValueAtTime(90, t + .7);
		g.gain.setValueAtTime(.32 * size, t); g.gain.exponentialRampToValueAtTime(.0001, t + .9); s.connect(f).connect(g).connect(a.destination); s.start(t); s.stop(t + 1);
	}
	$("ny-snd").onclick = function () { S.snd = !S.snd; this.setAttribute("aria-pressed", String(S.snd)); this.textContent = S.snd ? "🔊 Sound on" : "🔇 Sound off"; if (S.snd) { audio(); tone(660, 0, .2, .2); tone(990, .12, .3, .2); } };

	/* ---------- the sky ---------- */
	var C = $("ny-c"), X = C.getContext("2d"), W = 0, H = 0, D = 1, rockets = [], sparks = [], boomUntil = 0, bg = null;
	var COL = ["#ffd873", "#ff6f91", "#7ad7ff", "#9dff9d", "#d6a2ff", "#ffb066", "#ffffff"];
	function rnd(seed) { var s = seed; return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
	// stars, glow and skyline: drawn once per size, the same every time
	function scene(g, w, h) {
		var r = rnd(20260), i, x, k, bw, bh, a = g.createLinearGradient(0, 0, 0, h); a.addColorStop(0, "#05071f"); a.addColorStop(.6, "#151a52"); a.addColorStop(.86, "#4a2c6b"); a.addColorStop(1, "#8a4a63"); g.fillStyle = a; g.fillRect(0, 0, w, h);
		for (i = 0; i < 150; i++) { g.globalAlpha = .25 + r() * .7; g.fillStyle = "#fff"; k = (.4 + r() * 1.1) * Math.max(1, h / 700); g.beginPath(); g.arc(r() * w, r() * h * .72, k, 0, 7); g.fill(); } g.globalAlpha = 1;
		for (var layer = 0; layer < 2; layer++) {
			g.fillStyle = layer ? "#070a1f" : "#1b1c48"; x = -10;
			while (x < w + 10) { bw = h * (.035 + r() * .05); bh = h * (layer ? .05 + r() * .11 : .1 + r() * .13); g.fillStyle = layer ? "#070a1f" : "#1b1c48"; g.fillRect(x, h - bh, bw + 1, bh); if (r() > .72) g.fillRect(x + bw / 2 - 1, h - bh - h * .03, 2, h * .03);
				if (layer) for (var yy = h - bh + h * .012; yy < h - 4; yy += h * .017) for (var xx = x + bw * .14; xx < x + bw * .85; xx += bw * .24) if (r() > .55) { g.fillStyle = r() > .3 ? "rgba(255,214,130,.75)" : "rgba(160,200,255,.6)"; g.fillRect(xx, yy, bw * .11, h * .007); }
				x += bw + (layer ? r() * 3 : 0); }
		}
	}
	function size() {
		var b = $("ny-stage"), w = b.clientWidth, h = b.clientHeight, d = Math.min(2, window.devicePixelRatio || 1); if (!w || !h) return; if (w === W && h === H && d === D && bg) return;
		W = w; H = h; D = d; C.width = w * d; C.height = h * d; bg = document.createElement("canvas"); bg.width = w * d; bg.height = h * d; var g = bg.getContext("2d"); g.scale(d, d); scene(g, w, h); draw(0);
	}
	function launch(x, y) { rockets.push({ x: x + (Math.random() - .5) * 40, y: H, tx: x, ty: y, t: 0, c: COL[Math.floor(Math.random() * COL.length)] }); }
	function burst(x, y, c) {
		var n = still ? 40 : 90, kind = Math.random(), sp = Math.min(W, H * 1.6) * (.16 + Math.random() * .14), c2 = COL[Math.floor(Math.random() * COL.length)];
		for (var i = 0; i < n; i++) { var a = i / n * 6.283 + Math.random() * .05, v = kind < .35 ? sp : sp * Math.sqrt(Math.random()); sparks.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 1.2 + Math.random() * .9, c: kind > .65 && i % 2 ? c2 : c }); }
		bang(.6 + Math.random() * .4);
	}
	function ball(g, w, h, left) {   // the ball comes down its pole during the last minute
		if (S.e !== "ny" || left > 60000 || left <= 0) return; var x = w * .9, top = h * .2, bot = h * .8, f = 1 - left / 60000, y = top + (bot - top) * f, r = Math.max(7, h * .028);
		g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 2; g.beginPath(); g.moveTo(x, top - r * 2); g.lineTo(x, h); g.stroke();
		var q = g.createRadialGradient(x, y, 0, x, y, r * 3); q.addColorStop(0, "rgba(255,240,190,1)"); q.addColorStop(.33, "rgba(255,216,115,.95)"); q.addColorStop(.36, "rgba(255,216,115,.35)"); q.addColorStop(1, "rgba(255,216,115,0)"); g.fillStyle = q; g.beginPath(); g.arc(x, y, r * 3, 0, 7); g.fill();
	}
	function draw(dt) {
		if (!bg) return; X.setTransform(1, 0, 0, 1, 0, 0); X.drawImage(bg, 0, 0); X.setTransform(D, 0, 0, D, 0, 0);
		if (cur) ball(X, W, H, cur.ms - now());
		X.globalCompositeOperation = "lighter";
		rockets = rockets.filter(function (r) { r.t += dt / .85; if (r.t >= 1) { burst(r.tx, r.ty, r.c); return false; } var e = 1 - Math.pow(1 - r.t, 2), x = r.x + (r.tx - r.x) * e, y = H + (r.ty - H) * e; X.strokeStyle = r.c; X.lineWidth = 2; X.beginPath(); X.moveTo(x, y); X.lineTo(x - (r.tx - r.x) * .03, y + 16); X.stroke(); return true; });
		sparks = sparks.filter(function (s) {
			s.t += dt; if (s.t > s.life) return false; var k = Math.exp(-1.9 * dt); s.vx *= k; s.vy = s.vy * k + H * .11 * dt; s.x += s.vx * dt; s.y += s.vy * dt; X.globalAlpha = Math.max(0, 1 - s.t / s.life) * (s.t > s.life * .6 && Math.random() < .3 ? .3 : 1);
			X.strokeStyle = s.c; X.lineWidth = 2; X.beginPath(); X.moveTo(s.x, s.y); X.lineTo(s.x - s.vx * .05, s.y - s.vy * .05); X.stroke(); return true;
		});
		X.globalAlpha = 1; X.globalCompositeOperation = "source-over";
	}
	var lastT = 0, nextR = 0, visible = true, raf = 0;
	function frame(t) {
		raf = 0; var dt = Math.min(.05, (t - lastT) / 1000 || 0); lastT = t;
		if (boomUntil && Date.now() < boomUntil && t > nextR) { launch(W * (.08 + Math.random() * .84), H * (.1 + Math.random() * .38)); nextR = t + (still ? 1500 : 180 + Math.random() * 480); }
		draw(dt); if (alive()) go();
	}
	function alive() { return visible && (rockets.length || sparks.length || Date.now() < boomUntil || (cur && cur.ms - now() < 61000 && cur.ms > now())); }
	function go() { if (!raf) raf = requestAnimationFrame(frame); }
	if (window.IntersectionObserver) new IntersectionObserver(function (e) { visible = e[0].isIntersecting; if (visible) go(); }).observe($("ny-stage"));
	$("ny-stage").addEventListener("click", function (e) { if (e.target.closest("button")) return; var b = this.getBoundingClientRect(); launch(e.clientX - b.left, Math.min(e.clientY - b.top, H * .7)); go(); });
	$("ny-fire").onclick = function () { for (var i = 0; i < 6; i++) setTimeout(function () { launch(W * (.1 + Math.random() * .8), H * (.1 + Math.random() * .35)); go(); }, i * 260); };
	size(); if (window.ResizeObserver) new ResizeObserver(size).observe($("ny-stage")); else addEventListener("resize", size);

	/* ---------- fill window / full screen, screen stays awake ---------- */
	var lock = null, filled = false;
	function awake(on) { filled = on; if (on && navigator.wakeLock && !lock) navigator.wakeLock.request("screen").then(function (l) { lock = l; l.addEventListener("release", function () { lock = null; }); if (!filled) l.release(); }, function () {}); if (!on && lock) lock.release(); }
	document.addEventListener("visibilitychange", function () { if (document.hidden) tick(true); else { if (filled) awake(true); tick(true); worldDraw(); go(); } });
	if (window.MESPanel) {
		MESPanel.add($("ny-view"), { bar: $("ny-bar"), stage: $("ny-stage"), title: "Countdown", onChange: function (on) { awake(on); size(); } });
		MESPanel.add($("ny-world"), { bar: root.querySelector(".ny-wh"), title: "Around the world", onChange: function () { worldDraw(); } });
	}

	/* ---------- the world ---------- */
	var G = NY.world(Date.now()), start = G.groups[0].ms, follow = true, T = $("ny-t"), land = null, Mc = $("ny-map"), Mx = Mc.getContext("2d"), playing = 0, A = 83, B = -57;
	function px(lon, lat, w, h) { return [(lon + 180) / 360 * w, (A - lat) / (A - B) * h]; }
	fetch("/maps/data/countries-110m.json").then(function (r) { return r.json(); }).then(function (t) {   // TopoJSON (Natural Earth), read by hand
		var s = t.transform.scale, o = t.transform.translate, arcs = t.arcs.map(function (a) { var x = 0, y = 0; return a.map(function (p) { x += p[0]; y += p[1]; return [x * s[0] + o[0], y * s[1] + o[1]]; }); });
		land = []; t.objects.countries.geometries.forEach(function (g) { (g.type === "Polygon" ? [g.arcs] : g.arcs || []).forEach(function (poly) { poly.forEach(function (ring) { var pts = []; ring.forEach(function (i) { var a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; pts = pts.concat(pts.length ? a.slice(1) : a); }); land.push(pts); }); }); }); worldDraw();
	}).catch(function () {});
	function moment() { return start + T.value * 60000; }
	function worldDraw() {
		var w0 = NY.world(now()); if (w0.year !== G.year) { G = w0; start = G.groups[0].ms; }
		if (follow) { var m = (now() - start) / 60000; T.value = m < -60 ? (NY.newYearMs(G.year, zone()) - start) / 60000 : Math.min(1560, m); }
		var t = moment(), isNow = follow && now() >= start - 36e5, inn = [], i;
		$("ny-wt").textContent = "New Year " + G.year + " around the world";
		G.groups.forEach(function (g) { g.cities.forEach(function (c) { inn[c] = g.ms <= t ? (t - g.ms < 36e5 ? 2 : 1) : 0; }); });
		var just = G.groups.filter(function (g) { return g.ms <= t && t - g.ms < 36e5; }), nx = G.groups.filter(function (g) { return g.ms > t; })[0], n = inn.filter(Boolean).length;
		$("ny-ws").innerHTML = "<b>" + (isNow ? "Now" : "At " + esc(text(t, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })) + " your time") + ":</b> " + n + " of " + NY.CITIES.length + " places are in " + G.year + "." + (just.length ? " In their first hour: " + esc(just.map(function (g) { return names(g, 3); }).join(", ")) + "." : "") + (nx ? " Next: " + esc(names(nx, 2)) + " in " + NY.words(nx.ms - t) + "." : "");
		var W2 = $("ny-mapbox").clientWidth, H2 = Math.round(W2 / 2.3), d = Math.min(2, window.devicePixelRatio || 1); if (Mc.style.maxWidth !== undefined && Mc.clientWidth && Mc.clientWidth < W2) { W2 = Mc.clientWidth; H2 = Math.round(W2 / 2.3); } if (!W2) return;
		if (Mc.width !== W2 * d) { Mc.width = W2 * d; Mc.height = H2 * d; } Mx.setTransform(d, 0, 0, d, 0, 0); Mx.fillStyle = "#0c1230"; Mx.fillRect(0, 0, W2, H2);
		if (land) { Mx.fillStyle = "#33407a"; Mx.beginPath(); land.forEach(function (r) { var prev = null; r.forEach(function (p, k) { var q = px(p[0], p[1], W2, H2); if (k && Math.abs(q[0] - prev[0]) < W2 / 2) Mx.lineTo(q[0], q[1]); else Mx.moveTo(q[0], q[1]); prev = q; }); }); Mx.fill(); }
		for (i = 0; i < NY.CITIES.length; i++) {
			var c = NY.CITIES[i], p = px(c[4], c[3], W2, H2), r = Math.max(2.5, W2 / 260) * (inn[i] === 2 ? 1.5 : 1);
			if (inn[i]) { var g = Mx.createRadialGradient(p[0], p[1], 0, p[0], p[1], r * 4); g.addColorStop(0, inn[i] === 2 ? "rgba(255,216,115,.85)" : "rgba(255,216,115,.4)"); g.addColorStop(1, "rgba(255,216,115,0)"); Mx.fillStyle = g; Mx.beginPath(); Mx.arc(p[0], p[1], r * 4, 0, 7); Mx.fill(); }
			Mx.fillStyle = inn[i] ? "#ffd873" : "#8fb4ff"; Mx.beginPath(); Mx.arc(p[0], p[1], r, 0, 7); Mx.fill();
			if (i === S.city) { Mx.strokeStyle = "#fff"; Mx.lineWidth = 2; Mx.beginPath(); Mx.arc(p[0], p[1], r + 4, 0, 7); Mx.stroke(); }
		}
		list(t, nx);
	}
	function near(e) { var b = Mc.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, best = -1, bd = 22 * 22; NY.CITIES.forEach(function (c, i) { var p = px(c[4], c[3], b.width, b.height), q = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y); if (q < bd) { bd = q; best = i; } }); return best; }
	function tip(e) { var i = near(e), t = $("ny-tip"); t.hidden = i < 0; Mc.style.cursor = i < 0 ? "default" : "pointer"; if (i < 0) return; var c = NY.CITIES[i], b = Mc.getBoundingClientRect(), o = $("ny-mapbox").getBoundingClientRect(), p = px(c[4], c[3], b.width, b.height), tw; t.textContent = c[0] + ": " + text(moment(), { weekday: "short", hour: "numeric", minute: "2-digit" }, c[2]); tw = t.offsetWidth / 2 + 4; t.style.left = Math.max(tw, Math.min(o.width - tw, p[0] + b.left - o.left)) + "px"; t.style.top = Math.max(42, p[1]) + "px"; }
	Mc.addEventListener("pointermove", tip); Mc.addEventListener("pointerleave", function () { $("ny-tip").hidden = true; });
	Mc.addEventListener("click", function (e) { var i = near(e); if (i >= 0) { choose(i); worldDraw(); toast("Counting down for " + NY.CITIES[i][0]); } });
	function ticks() { var h = "", span = 1620; [0, 390, 780, 1170, 1500].forEach(function (m) { h += '<span style="left:' + Math.max(5, Math.min(93, (m + 60) / span * 100)) + '%">' + esc(text(start + m * 60000, { weekday: "short", hour: "numeric" })) + "</span>"; }); $("ny-ticks").innerHTML = h; }
	var LK = "";
	function list(t, nx) {
		var q = $("ny-q").value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""), k = q + "|" + G.year + "|" + (nx ? nx.ms : 0); if (k === LK) return; LK = k;
		var h = G.groups.map(function (g) {
			var cs = g.cities.filter(function (i) { return !q || (NY.CITIES[i][0] + " " + NY.CITIES[i][1]).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").indexOf(q) >= 0; }); if (!cs.length) return "";
			return '<li class="' + (g.ms <= t ? "is-in" : g === nx ? "is-next" : "") + '"><b>' + esc(text(g.ms, { weekday: "short", hour: "numeric", minute: "2-digit" })) + " your time</b><small>" + CK.offsetLabel(g.off) + (g.ms <= t ? " · already in " + G.year : g === nx ? " · next" : "") + "</small>" + cs.map(function (i) { return '<button type="button" data-c="' + i + '">' + esc(NY.CITIES[i][0]) + "</button>"; }).join(", ") + "</li>";
		}).join(""); $("ny-list").innerHTML = h || "<li>No place found. Pick the nearest big city in the same time zone.</li>";
	}
	$("ny-q").oninput = worldDraw;
	$("ny-list").onclick = function (e) { var b = e.target.closest("[data-c]"); if (!b) return; choose(+b.dataset.c); worldDraw(); $("ny-stage").scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" }); };
	T.oninput = function () { follow = false; stopPlay(); worldDraw(); };
	$("ny-now").onclick = function () { follow = true; stopPlay(); worldDraw(); };
	function stopPlay() { clearInterval(playing); playing = 0; $("ny-play").textContent = "▶ Play the night"; }
	$("ny-play").onclick = function () { if (playing) return stopPlay(); follow = false; if (+T.value >= 1500) T.value = -60; if (follow || +T.value > 1400) T.value = -60; this.textContent = "⏸ Pause"; playing = setInterval(function () { T.value = +T.value + 10; if (+T.value >= 1560) stopPlay(); worldDraw(); }, 90); };
	if (window.ResizeObserver) new ResizeObserver(function () { worldDraw(); }).observe($("ny-mapbox"));

	/* ---------- share ---------- */
	function link() { var q = new URLSearchParams(); if (S.city >= 0) q.set("in", NY.slug(NY.CITIES[S.city][0])); else if (S.tz) q.set("tz", S.tz); if (S.e !== "ny") q.set("e", S.e); q = q.toString().replace(/%2F/g, "/"); return "https://mes.fm/new-year-countdown" + (q ? "?" + q : "") + (S.m ? "#m=" + encodeURIComponent(S.m) : ""); }
	function copy(t, m) { function fb() { var a = document.createElement("textarea"); a.value = t; a.style.cssText = "position:fixed;left:-9999px"; document.body.appendChild(a); a.select(); try { document.execCommand("copy"); toast(m); } catch (e) { toast("Copy did not work"); } a.remove(); } if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(function () { toast(m); }, fb); else fb(); }
	$("ny-link").onclick = function () { var u = link(), t = S.e === "ny" ? "New Year countdown" : NY.event(S.e).name; if (navigator.share && matchMedia("(pointer:coarse)").matches) navigator.share({ title: t, text: S.m || t, url: u }).catch(function () {}); else copy(u, S.city < 0 && !S.tz ? "Link copied. Everyone sees their own time zone." : "Link copied."); };
	function picture() {
		var c = document.createElement("canvas"), g = c.getContext("2d"), w = 1080, h = 1080, p, t = cur, left = t.ms - Date.now(), big, small; c.width = w; c.height = h; scene(g, w, h);
		var r = rnd(77); g.globalCompositeOperation = "lighter";
		for (var k = 0; k < 7; k++) { var bx = w * (.1 + r() * .8), by = h * (.08 + r() * .22), R = 60 + r() * 90, col = COL[k % COL.length]; for (var i = 0; i < 44; i++) { var a = i / 44 * 6.283, q = R * (.75 + r() * .3); g.strokeStyle = col; g.globalAlpha = .75; g.lineWidth = 3; g.beginPath(); g.moveTo(bx + Math.cos(a) * q * .55, by + Math.sin(a) * q * .55); g.lineTo(bx + Math.cos(a) * q, by + Math.sin(a) * q); g.stroke(); } }
		g.globalCompositeOperation = "source-over"; g.globalAlpha = 1; g.textAlign = "center"; g.shadowColor = "rgba(0,0,0,.7)"; g.shadowBlur = 18;
		function fit(s, y, px2, col, wt) { do { g.font = (wt || 700) + " " + px2 + "px system-ui, -apple-system, 'Segoe UI', sans-serif"; px2 -= 4; } while (g.measureText(s).width > w * .88 && px2 > 20); g.fillStyle = col; g.fillText(s, w / 2, y); }
		p = NY.split(left); if (left <= 0) { fit(t.greet + "!", 560, 150, "#ffd873", 800); if (S.e === "ny") fit(String(t.y), 740, 200, "#fff", 800); }
		else { big = p.d ? String(p.d) : p.h ? p.h + ":" + CK.pad(p.m) : p.m + ":" + CK.pad(p.s); small = p.d ? (p.d === 1 ? "day" : "days") : p.h ? "hours" : "minutes"; fit(big, 640, 380, "#fff", 800); fit(small + " to " + (S.e === "ny" ? t.y : NY.event(S.e).name.replace(/ \(.*/, "")), 745, 76, "#ffd873", 800); }
		if (S.m) fit(S.m, 830, 46, "#fff", 500); g.shadowBlur = 8; fit("mes.fm/new-year-countdown", h - 28, 30, "#fff", 600); return c;
	}
	$("ny-pic").onclick = function () { picture().toBlob(function (b) { var f; try { f = new File([b], "new-year-countdown.png", { type: "image/png" }); } catch (e) {} if (f && matchMedia("(pointer:coarse)").matches && navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f] }).catch(function () {}); return; } save2(b, "new-year-countdown.png"); toast("Picture saved"); }, "image/png"); };
	function save2(b, n) { var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = n; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); }
	function upcoming() { return NY.occurrence(S.e, zone(), Date.now(), 0); }
	function title(o) { return S.e === "ny" ? "New Year " + o.y + (S.city >= 0 ? " in " + placeName() : "") : NY.event(S.e).name; }
	$("ny-ics").onclick = function () { var o = upcoming(); save2(new Blob([NY.ics(title(o), o.ms, "https://mes.fm/new-year-countdown")], { type: "text/calendar" }), "new-year.ics"); toast("Calendar file saved: open it to add the date"); };
	$("ny-rem").addEventListener("click", function () { var o = upcoming(), z = zone(), p = CK.partsIn(new Date(o.ms), z); this.href = "/reminder?" + new URLSearchParams({ title: title(o), t: p.y + "-" + CK.pad(p.mo) + "-" + CK.pad(p.d) + "T" + CK.pad(p.h) + ":" + CK.pad(p.m), tz: z }); });

	ticks(); tick(true); worldDraw(); go(); setInterval(function () { tick(); if (alive()) go(); }, 100); setInterval(function () { if (follow && !document.hidden) worldDraw(); }, 20000);
	window.__ny = { S: S, to: rehearse, real: real, tick: tick, pic: picture, draw: function (n) { for (var i = 0; i < (n || 1); i++) draw(.03); }, fire: launch, party: function () { return boomUntil; } };
})();
