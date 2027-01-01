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
		var N = $("ny-num"); N.className = "ny-num ny-n" + (p.d ? 4 : p.h ? 3 : 2) + (done ? " is-done" : last ? " is-last" : "");
		if (done) N.innerHTML = "<div><b>" + esc(cur.greet) + (ny ? " " + cur.y + "!" : "!") + "</b></div>";
		else if (last) { N.innerHTML = "<div><b>" + p.s + "</b></div>"; }
		else N.innerHTML = [[p.d, "day"], [p.h, "hour"], [p.m, "minute"], [p.s, "second"]].filter(function (x, i) { return i > 1 || p.d || (i && p.h); }).map(function (x, i) { return "<div><b>" + (i ? CK.pad(x[0]) : x[0]) + "</b><span>" + x[1] + (x[0] === 1 ? "" : "s") + "</span></div>"; }).join("");
		$("ny-when").textContent = last || done ? (done ? placeName() : "") : placeName() + ": " + text(cur.ms, { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" }, tz) + (Math.abs(CK.offsetMin(new Date(cur.ms), tz) - CK.offsetMin(new Date(cur.ms), own)) > 0 ? " (" + text(cur.ms, { weekday: "short", hour: "numeric", minute: "2-digit" }) + " your time)" : "");
		$("ny-msg").hidden = !S.m || last; $("ny-msg").textContent = S.m;
		var w = NY.world(t), nx = w.next, line = "";
		if (ny && !last) line = nx ? "Next midnight on Earth: " + names(nx, 2) + " in " + NY.words(nx.ms - t) + (w.done ? " · " + w.done + " of " + w.total + " places are in " + w.year : "") : "The whole world is in " + w.year + ".";
		else if (!last) line = NY.event(S.e).note;
		$("ny-next").textContent = line; $("ny-next").hidden = !!prac || !line;
		if (window.__nyWorld) window.__nyWorld();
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
	var prac = 0;
	function pracUi() { $("ny-sim").hidden = !prac; $("ny-try").querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", String(+b.dataset.s === prac)); }); }
	function real() { shift = 0; prac = 0; pracUi(); boomUntil = 0; tick.party = false; bigN = -1; cur = null; }
	function rehearse(before) { real(); tick(true); var target = cur.ms <= Date.now() ? NY.occurrence(S.e, zone(), Date.now(), 0).ms : cur.ms; shift = target - before - Date.now(); cur = null; prac = -1; pracUi(); tick(true); }
	$("ny-try").onclick = function (e) { var b = e.target.closest("button"), n; if (!b) return; n = +b.dataset.s; if (!n) { real(); tick(true); return; } rehearse(n * 1000 + 900); prac = n; pracUi(); tick(true); if (!filled) $("ny-stage").scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" }); else menu(false); };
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
	// the menu lies over the sky while the card fills the screen: it opens hidden; the tab pulls it down (drag, tap or the H key)
	var M = $("ny-menu"), idle = 0, pull = null;
	function menu(on) { M.classList.toggle("is-up", !on); M.style.marginTop = on ? "" : -$("ny-bar").offsetHeight + "px"; $("ny-pullb").textContent = on ? "▲ Hide menu" : "▼ Menu"; $("ny-pullb").setAttribute("aria-expanded", String(on)); $("ny-bar").inert = filled2() && !on; var mh = M.offsetHeight; $("ny-stage").querySelector(".ny-over").style.paddingTop = on && filled2() && innerHeight - mh > 260 ? mh + "px" : ""; }
	function filled2() { return $("ny-view").classList.contains("mes-pfill"); }
	function wake() { M.classList.remove("is-idle"); clearTimeout(idle); idle = setTimeout(function () { if (M.classList.contains("is-up")) M.classList.add("is-idle"); }, 3500); }
	["pointermove", "pointerdown", "keydown", "focusin"].forEach(function (n) { $("ny-view").addEventListener(n, wake); });
	$("ny-pull").addEventListener("pointerdown", function (e) { if (e.target.id === "ny-quit") return; pull = { y: e.clientY, m: M.classList.contains("is-up") ? -$("ny-bar").offsetHeight : 0, moved: false }; try { this.setPointerCapture(e.pointerId); } catch (x) {} });
	$("ny-pull").addEventListener("pointermove", function (e) { if (!pull) return; var d = e.clientY - pull.y; if (Math.abs(d) > 5) pull.moved = true; if (pull.moved) { M.classList.add("is-drag"); M.style.marginTop = Math.max(-$("ny-bar").offsetHeight, Math.min(0, pull.m + d)) + "px"; } });
	function drop(e) { if (!pull) return; var d = e.clientY - pull.y, was = pull.m === 0; M.classList.remove("is-drag"); menu(pull.moved && e.type !== "pointercancel" ? d > 0 ? d > 30 || was : !(d < -30 || !was) : e.type === "pointercancel" ? was : !was); pull = null; }
	$("ny-pull").addEventListener("pointerup", drop); $("ny-pull").addEventListener("pointercancel", drop);
	$("ny-pullb").onclick = function (e) { if (!e.detail) menu(M.classList.contains("is-up")); };   // keyboard; a pointer is handled above
	$("ny-quit").onclick = function () { var b = M.querySelector('.mes-pbtn[aria-pressed="true"]'); if (b) b.click(); };
	document.addEventListener("keydown", function (e) { if (filled2() && /^h$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); menu(M.classList.contains("is-up")); } });
	addEventListener("resize", function () { if (filled2() && M.classList.contains("is-up")) menu(false); });
	if (window.MESPanel) {
		MESPanel.add($("ny-view"), { bar: $("ny-bar"), title: "Countdown", onChange: function (on) { on = $("ny-view").classList.contains("mes-pfill"); if (on !== filled) { menu(!on); (on ? $("ny-view") : root).appendChild($("ny-toast")); } awake(on); wake(); size(); } });
		MESPanel.add($("ny-world"), { bar: root.querySelector(".ny-wh"), title: "Around the world", onChange: function () { worldDraw(); } });
	}

	/* ---------- the world ---------- */
	var G = NY.world(Date.now()), follow = true, sel = 0, T = $("ny-t"), land = null, Mc = $("ny-map"), Mx = Mc.getContext("2d"), playing = 0, A = 83, B = -57;
	function px(lon, lat, w, h) { return [(lon + 180) / 360 * w, (A - lat) / (A - B) * h]; }
	fetch("/maps/data/countries-110m.json").then(function (r) { return r.json(); }).then(function (t) {   // TopoJSON (Natural Earth), read by hand
		var s = t.transform.scale, o = t.transform.translate, arcs = t.arcs.map(function (a) { var x = 0, y = 0; return a.map(function (p) { x += p[0]; y += p[1]; return [x * s[0] + o[0], y * s[1] + o[1]]; }); });
		land = []; t.objects.countries.geometries.forEach(function (g) { (g.type === "Polygon" ? [g.arcs] : g.arcs || []).forEach(function (poly) { poly.forEach(function (ring) { var pts = []; ring.forEach(function (i) { var a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; pts = pts.concat(pts.length ? a.slice(1) : a); }); land.push(pts); }); }); }); worldDraw();
	}).catch(function () {});
	function moment() { return follow ? Date.now() : G.groups[sel].ms; }
	function nextI() { var t = Date.now(), i = 0; while (i < G.groups.length && G.groups[i].ms <= t) i++; return Math.min(i, G.groups.length - 1); }   // whose midnight comes next
	function worldDraw() {
		var w0 = NY.world(Date.now()); if (w0.year !== G.year) { G = w0; follow = true; }
		if (follow) sel = nextI(); T.max = G.groups.length - 1; T.value = sel;
		var t = moment(), inn = [], i;
		$("ny-wt").textContent = "New Year " + G.year + " around the world";
		G.groups.forEach(function (g) { g.cities.forEach(function (c) { inn[c] = g.ms <= t ? (t - g.ms < 36e5 ? 2 : 1) : 0; }); });
		var n = inn.filter(Boolean).length;
		$("ny-ws").innerHTML = "<b>" + (follow ? "Now" : "At that moment") + ":</b> " + (n === NY.CITIES.length ? "the whole world is in " + G.year + "." : n ? n + " of " + NY.CITIES.length + " places are in " + G.year + "." : "no place is in " + G.year + " yet.");
		$("ny-now").setAttribute("aria-pressed", String(follow)); $("ny-prev").disabled = sel === 0; $("ny-nextb").disabled = sel === G.groups.length - 1;
		var W2 = $("ny-mapbox").clientWidth, H2 = Math.round(W2 / 2.3), d = Math.min(2, window.devicePixelRatio || 1); if (Mc.style.maxWidth !== undefined && Mc.clientWidth && Mc.clientWidth < W2) { W2 = Mc.clientWidth; H2 = Math.round(W2 / 2.3); } if (!W2) return;
		if (Mc.width !== W2 * d) { Mc.width = W2 * d; Mc.height = H2 * d; } Mx.setTransform(d, 0, 0, d, 0, 0); Mx.fillStyle = "#0c1230"; Mx.fillRect(0, 0, W2, H2);
		if (land) { Mx.fillStyle = "#33407a"; Mx.beginPath(); land.forEach(function (r) { var prev = null; r.forEach(function (p, k) { var q = px(p[0], p[1], W2, H2); if (k && Math.abs(q[0] - prev[0]) < W2 / 2) Mx.lineTo(q[0], q[1]); else Mx.moveTo(q[0], q[1]); prev = q; }); }); Mx.fill(); }
		for (i = 0; i < NY.CITIES.length; i++) {
			var c = NY.CITIES[i], p = px(c[4], c[3], W2, H2), r = Math.max(2.5, W2 / 260) * (inn[i] === 2 ? 1.5 : 1);
			if (inn[i]) { var g = Mx.createRadialGradient(p[0], p[1], 0, p[0], p[1], r * 4); g.addColorStop(0, inn[i] === 2 ? "rgba(255,216,115,.85)" : "rgba(255,216,115,.4)"); g.addColorStop(1, "rgba(255,216,115,0)"); Mx.fillStyle = g; Mx.beginPath(); Mx.arc(p[0], p[1], r * 4, 0, 7); Mx.fill(); }
			Mx.fillStyle = inn[i] ? "#ffd873" : "#8fb4ff"; Mx.beginPath(); Mx.arc(p[0], p[1], r, 0, 7); Mx.fill();
			if (i === S.city) { Mx.strokeStyle = "#fff"; Mx.lineWidth = 2; Mx.beginPath(); Mx.arc(p[0], p[1], r + 4, 0, 7); Mx.stroke(); }
		}
		if (!follow) G.groups[sel].cities.forEach(function (c) { var p = px(NY.CITIES[c][4], NY.CITIES[c][3], W2, H2); Mx.strokeStyle = "#fff"; Mx.lineWidth = 1.5; Mx.beginPath(); Mx.arc(p[0], p[1], Math.max(5, W2 / 130), 0, 7); Mx.stroke(); });
		card(); list();
	}
	function near(e) { var b = Mc.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, best = -1, bd = 22 * 22; NY.CITIES.forEach(function (c, i) { var p = px(c[4], c[3], b.width, b.height), q = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y); if (q < bd) { bd = q; best = i; } }); return best; }
	function tip(e) { var i = near(e), t = $("ny-tip"); t.hidden = i < 0; Mc.style.cursor = i < 0 ? "default" : "pointer"; if (i < 0) return; var c = NY.CITIES[i], b = Mc.getBoundingClientRect(), o = $("ny-mapbox").getBoundingClientRect(), p = px(c[4], c[3], b.width, b.height), tw; t.textContent = c[0] + ": " + text(moment(), { weekday: "short", hour: "numeric", minute: "2-digit" }, c[2]); tw = t.offsetWidth / 2 + 4; t.style.left = Math.max(tw, Math.min(o.width - tw, p[0] + b.left - o.left)) + "px"; t.style.top = Math.max(42, p[1]) + "px"; }
	Mc.addEventListener("pointermove", tip); Mc.addEventListener("pointerleave", function () { $("ny-tip").hidden = true; });
	Mc.addEventListener("click", function (e) { var i = near(e); if (i >= 0) { choose(i); worldDraw(); toast("Counting down for " + NY.CITIES[i][0]); } });
	function when(g) { var d = g.ms - Date.now(); return d > 0 ? "in " + NY.words(d) : -d < 60000 ? "just now" : NY.words(Math.floor(-d / 60000) * 60000) + " ago"; }
	function lands(g) { var a = []; g.cities.forEach(function (i) { var c = NY.CITIES[i][1]; if (a.indexOf(c) < 0) a.push(c); }); return a; }
	function clock(g) { return text(g.ms, { weekday: "short", hour: "numeric", minute: "2-digit" }); }
	var CKY = "";
	function card() {
		var g = G.groups[sel], k = G.year + "|" + sel, nx = nextI(), d = g.ms > Date.now();
		if (k !== CKY) { CKY = k; $("ny-card").innerHTML = '<div class="ny-rank">' + medal(sel) + '</div><div class="ny-cwho"></div><div class="ny-cwhen"></div><div class="ny-chips">' + g.cities.map(function (i) { return '<button type="button" data-c="' + i + '" title="Count down for ' + esc(NY.CITIES[i][0]) + '">' + esc(NY.CITIES[i][0]) + "</button>"; }).join("") + "</div>"; $("ny-card").querySelector(".ny-cwho").textContent = lands(g).join(", "); }
		$("ny-card").querySelector(".ny-cwhen").innerHTML = "<b>" + (d && sel === nx ? "Next: " : "") + esc(when(g)) + "</b> · " + esc(clock(g)) + " your time";
	}
	function medal(i) { return (["🥇 ", "🥈 ", "🥉 "][i] || "") + "No. " + (i + 1) + " of " + G.groups.length; }
	function go2(i) { i = Math.max(0, Math.min(G.groups.length - 1, i)); follow = false; sel = i; worldDraw(); }
	window.__nyWorld = function () { if (!document.hidden) { if (follow && nextI() !== sel) worldDraw(); else card(); } };
	var LK = "", LS = -1;
	function plain(s) { return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
	function list() {
		var q = plain($("ny-q").value.trim()), k = q + "|" + G.year, L = $("ny-list"), nx = nextI(), any = Date.now() < G.groups[nx].ms, row;
		if (k !== LK) {
			LK = k; LS = -1;
			L.innerHTML = G.groups.map(function (g, n) {
				var hit = g.cities.filter(function (i) { return !q || plain(NY.CITIES[i][0] + " " + NY.CITIES[i][1]).indexOf(q) >= 0; }); if (!hit.length) return "";
				return '<li><button type="button" data-g="' + n + '"><span class="ny-no">' + (["🥇", "🥈", "🥉"][n] || n + 1) + '</span><span class="ny-who"><b>' + esc(lands(g).join(", ")) + "</b><small>" + esc((q ? hit : g.cities).map(function (i) { return NY.CITIES[i][0]; }).join(", ")) + '</small></span><span class="ny-at"><b>' + esc(clock(g)) + "</b><small></small></span></button></li>";
			}).join("") || "<li class=\"ny-none\">No place found. Pick the nearest big city in the same time zone.</li>";
		}
		L.querySelectorAll("[data-g]").forEach(function (b) { var n = +b.dataset.g, g = G.groups[n], isIn = g.ms <= Date.now(); b.className = (isIn ? "is-in" : any && n === nx ? "is-next" : "") + (n === sel ? " is-sel" : ""); b.querySelector(".ny-at small").textContent = isIn ? "✓ already " + G.year : any && n === nx ? "next" : g.ms - Date.now() < 864e5 ? "in " + NY.words(g.ms - Date.now()).replace(/ hours?/, " h").replace(/ minutes?/, " min").replace(" and ", " ") : "UTC" + CK.offsetLabel(g.off).replace("UTC", ""); if (n === sel) row = b; });
		if (row && LS !== sel) { LS = sel; L.scrollTop += row.getBoundingClientRect().top - L.getBoundingClientRect().top - (L.clientHeight - row.offsetHeight) / 2; }   // only the list scrolls, never the page
	}
	$("ny-q").oninput = function () { list(); var f = $("ny-list").querySelectorAll("[data-g]"); if (this.value.trim() && f.length === 1) { stopPlay(); go2(+f[0].dataset.g); } };
	$("ny-list").onclick = function (e) { var b = e.target.closest("[data-g]"); if (b) { stopPlay(); go2(+b.dataset.g); } };
	$("ny-card").onclick = function (e) { var b = e.target.closest("[data-c]"); if (!b) return; choose(+b.dataset.c); worldDraw(); toast("The big clock now counts down for " + NY.CITIES[+b.dataset.c][0]); if (!$("ny-world").classList.contains("mes-pfill")) $("ny-stage").scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" }); };
	$("ny-prev").onclick = function () { stopPlay(); go2(sel - 1); }; $("ny-nextb").onclick = function () { stopPlay(); go2(sel + 1); };
	T.oninput = function () { stopPlay(); go2(+T.value); };
	$("ny-now").onclick = function () { follow = true; stopPlay(); worldDraw(); };
	function stopPlay() { clearInterval(playing); playing = 0; $("ny-play").textContent = "▶ Play the night"; }
	$("ny-play").onclick = function () { if (playing) return stopPlay(); go2(follow || sel === G.groups.length - 1 ? 0 : sel); this.textContent = "⏸ Pause"; playing = setInterval(function () { if (sel >= G.groups.length - 1) return stopPlay(); go2(sel + 1); }, 700); };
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

	tick(true); worldDraw(); go(); setInterval(function () { tick(); if (alive()) go(); }, 100); setInterval(function () { if (follow && !document.hidden) worldDraw(); }, 20000);
	window.__ny = { S: S, to: rehearse, real: real, tick: tick, pic: picture, draw: function (n) { for (var i = 0; i < (n || 1); i++) draw(.03); }, fire: launch, party: function () { return boomUntil; } };
})();
