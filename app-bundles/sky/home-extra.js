/* The start page of MES Sky: tonight's sky at one place and moment, which all tools of the app share (tool-extra-1-place.js). Sums: tonight-lib.js. */
(function () {
	"use strict";
	var A = window.Astronomy, TN = window.MESTonight, S = window.MESSkyPlace, D = document, desk = !!window.MESDeskBridge, main = D.getElementById("ba-main"), box = D.createElement("section"); box.id = "sky"; box.className = "tn";
	var X = (window.Capacitor && window.Capacitor.Plugins) || {}, geo = desk ? null : X.Geolocation || navigator.geolocation;
	box.innerHTML = '<div class="tn-top"><button type="button" id="tn-place" aria-expanded="false" title="Change the place"></button><button type="button" id="tn-day" aria-expanded="false" title="Change the date"></button></div><nav class="tn-tools" aria-label="Tools">' + [["moon", "Moon"], ["solar-system-today", "Planets"], ["solstice", "Seasons"], ["zodiac", "Zodiac"], ["flights", "Flights"], ["maps", "Maps"]].map(function (x) { return '<a href="/' + x[0] + '"><img src="/bundle/icons/' + x[0] + '.webp" alt="">' + x[1] + "</a>"; }).join("") + '</nav>' +
		'<div class="tn-pick" id="tn-pick" hidden><div class="tn-row"><input type="search" id="tn-q" placeholder="Town, or 49.25, -123.10" aria-label="Find a place" autocomplete="off" spellcheck="false">' + (geo ? '<button type="button" id="tn-geo">📍 Where I am</button>' : "") + '</div><div id="tn-list"></div></div>' +
		'<div class="tn-pick" id="tn-dates" hidden><div class="tn-row"><button type="button" data-d="-1" aria-label="A day earlier">‹</button><input type="date" id="tn-date" aria-label="Date" min="1900-01-01" max="2100-12-31"><button type="button" data-d="1" aria-label="A day later">›</button><button type="button" id="tn-today">Tonight</button></div></div>' +
		'<p class="tn-say" id="tn-say" aria-live="polite"></p><div class="tn-main"><div class="tn-stage" id="tn-stage"><canvas id="tn-cv" role="img" aria-label="The whole sky, the point above your head in the middle"></canvas><button type="button" id="tn-full" title="Fill the screen" aria-label="Fill the screen">⤢</button><div class="tn-tip" id="tn-tip" hidden></div>' +
		'<div class="tn-time"><button type="button" id="tn-play" aria-label="Play the night">▶</button><input type="range" id="tn-t" min="0" max="1000" value="0" aria-label="Time"><output id="tn-tv"></output><button type="button" id="tn-now">Now</button></div></div>' +
		'<div class="tn-side"><h2>Planets tonight</h2><div id="tn-planets"></div><h2>The night</h2><div id="tn-night"></div><h2>Coming up</h2><div id="tn-next"></div></div></div>';
	main.insertBefore(box, main.firstChild);
	var now_ = false, eve = null;   // by day the picture opens at nightfall; now_ = "Now" was pressed
	var from = ""; try { if (/^#place/.test(location.hash)) from = sessionStorage.getItem("sky:from") || ""; sessionStorage.removeItem("sky:from"); } catch (e) { /* ignore */ }
	var $ = function (i) { return D.getElementById(i); }, cv = $("tn-cv"), g = cv.getContext("2d"), P, t, N, M, PL, B = [], rot = 0, stars = null, towns = null, hits = [], play = 0, sel = null, W = 0, tw = 0;
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function f(w, o) { return S.text(w, o, P.tz); } function clock(w) { return w ? f(w, { hour: "numeric", minute: "2-digit" }) : ""; } function day(w, long) { return f(w, long ? { weekday: "long", month: "long", day: "numeric" } : { weekday: "short", month: "short", day: "numeric" }); }
	function ymd(w) { var x = {}; try { new Intl.DateTimeFormat("en-US", { timeZone: (window.MESZone ? MESZone.at(P.tz, new Date(w)) : P.tz) || undefined, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(w)).forEach(function (q) { x[q.type] = q.value; }); } catch (e) { return new Date(w).toISOString().slice(0, 10); } return x.year + "-" + x.month + "-" + x.day; }

	/* ---------- the whole night: worked out once for a place and date ---------- */
	function load(keep) {
		P = S.get(); var c = S.time(); t = c || Date.now(); N = TN.night(A, P.lat, P.lon, new Date(t)); M = TN.moon(A, P.lat, P.lon, N.mid, N); PL = TN.planets(A, P.lat, P.lon, N); eve = null;
		if (!c && !now_ && !N.noNight) { eve = N.astro[0] || N.nautical[0] || N.civil[0] || N.set; if (eve && eve.getTime() > t) t = eve.getTime() + 6e5; else eve = null; }
		if (!keep) { rot = P.lat >= 0 ? 180 : 0; sel = null; }
		$("tn-place").textContent = "📍 " + P.n; $("tn-day").textContent = "📅 " + (c ? day(N.from) : "Tonight"); $("tn-date").value = ymd(N.from.getTime());
		words(); lists(); step();
	}
	function words() {
		var up = PL.filter(function (p) { return p.from && p.eye; }), names = up.map(function (p) { return p.name; }), last = names.pop();
		var s = N.noNight ? "The Sun does not set: no stars tonight." : up.length ? (names.length ? names.join(", ") + " and " : "") + last + (names.length ? " can" : " can") + " be seen without a telescope." : "No bright planet can be seen tonight.";
		s += " " + M.name + ", " + Math.round(M.frac * 100) + "% lit" + (N.noNight ? "." : M.frac > 0.6 ? ": its light hides faint stars." : M.frac < 0.25 ? ": good for faint stars." : "."); $("tn-say").textContent = s;
	}
	function lists() {
		$("tn-planets").innerHTML = PL.map(function (p) {
			var when = p.why ? p.why : (p.whole ? "All night" : clock(p.from) + " to " + clock(p.to)) + ", best " + clock(p.at) + " in the " + p.dir + (p.aid ? " (" + p.aid + ")" : "");
			return '<button type="button" class="tn-pl' + (p.why ? " is-no" : "") + '" data-p="' + p.id + '"' + (p.why ? " disabled" : "") + '><i style="background:' + COL[p.id] + '"></i><span><b>' + p.name + "</b><small>" + esc(when) + "</small></span></button>";
		}).join("");
		var r = [["Sunset", N.set], ["Twilight ends", N.civil[0]], ["Fully dark from", N.astro[0]], ["Fully dark until", N.astro[1]], ["Sunrise", N.rise], ["Moonrise", M.rise], ["Moonset", M.set]].filter(function (x) { return x[1]; });
		$("tn-night").innerHTML = (N.noNight ? "<p>Midnight sun: the Sun stays up.</p>" : N.noDay ? "<p>Polar night: the Sun stays down.</p>" : !N.astro[0] ? "<p>It does not get fully dark tonight.</p>" : "") + '<dl class="tn-dl">' + r.map(function (x) { return "<div><dt>" + x[0] + "</dt><dd>" + clock(x[1]) + "</dd></div>"; }).join("") + "</dl>";
		$("tn-next").innerHTML = TN.events(A, P.lat, P.lon, new Date(S.time() || Date.now())).slice(0, 7).map(function (e) { return '<button type="button" class="tn-ev" data-t="' + e.t.getTime() + '"><b>' + esc(e.name) + "</b><span>" + day(e.t) + "</span><small>" + esc(e.text) + "</small></button>"; }).join("");
	}
	function span() { return [N.from.getTime() - 36e5, N.to.getTime() + 36e5]; }
	function step() { var s = span(); B = TN.bodies(A, P.lat, P.lon, new Date(t)); $("tn-t").value = Math.round((t - s[0]) / (s[1] - s[0]) * 1000); $("tn-tv").textContent = clock(t); $("tn-now").hidden = !S.time() && !eve; draw(); if (sel) tip(); }
	function at(x, slow) { eve = null; t = x; S.setTime(Math.round(x)); step(); if (!slow) $("tn-day").textContent = "📅 " + day(N.from); }

	/* ---------- the picture: the sky from below, the way you face is at the bottom ---------- */
	var COL = { Sun: "#ffd75e", Moon: "#f2efe4", Mercury: "#c9b8a5", Venus: "#fff3c9", Mars: "#ff8a5c", Jupiter: "#ffd9a0", Saturn: "#f0d58a", Uranus: "#9fe3e6", Neptune: "#8fb0ff" };
	function mix(a, b, k) { return "rgb(" + a.map(function (x, i) { return Math.round(x + (b[i] - x) * k); }).join(",") + ")"; }
	function air(alt, edge) { var n = edge ? [22, 34, 66] : [6, 10, 26], tw_ = edge ? [214, 120, 84] : [40, 62, 118], dy = edge ? [150, 196, 236] : [66, 132, 204]; return alt < -18 ? mix(n, n, 0) : alt < -4 ? mix(n, tw_, (alt + 18) / 14) : alt < 6 ? mix(tw_, dy, (alt + 4) / 10) : mix(dy, dy, 0); }
	function draw() {
		var dpr = Math.min(3, devicePixelRatio || 1), st = $("tn-stage"), full = st.classList.contains("ba-fs"), w = st.clientWidth, h = full ? st.clientHeight - 64 : Math.min(w, Math.max(280, innerHeight - (innerWidth < 760 ? 230 : 190))); if (w < 50) return;
		if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.height = h + "px"; } g.setTransform(dpr, 0, 0, dpr, 0, 0); W = w;
		var cx = w / 2, cy = h / 2, r = Math.min(w, h) / 2 - 22, F = TN.project(A, P.lat, P.lon, new Date(t)), sun = B[0].alt, dim = Math.max(0, Math.min(1, (-3 - sun) / 12)), i, k = Math.max(0.8, Math.min(1.7, r / 230)); hits = [];
		function xy(alt, az) { var a = (az - rot) * Math.PI / 180, q = (90 - alt) / 90 * r; return [cx + Math.sin(a) * q, cy + Math.cos(a) * q]; }
		g.clearRect(0, 0, w, h); var bg = g.createRadialGradient(cx, cy, 0, cx, cy, r); bg.addColorStop(0, air(sun)); bg.addColorStop(0.65, air(sun)); bg.addColorStop(1, air(sun, true)); g.fillStyle = bg; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); g.save(); g.clip();
		g.strokeStyle = "rgba(255,255,255,.13)"; g.lineWidth = 1; [30, 60].forEach(function (a) { g.beginPath(); g.arc(cx, cy, (90 - a) / 90 * r, 0, 7); g.stroke(); });
		if (stars && dim > 0) {
			g.globalAlpha = dim; g.strokeStyle = "rgba(140,170,230,.5)"; g.beginPath();
			stars.l.forEach(function (l) { var o = null; for (var j = 0; j < l.length; j += 2) { var a = F(l[j] / 1500, l[j + 1] / 100), n = a[0] > -3 ? xy(a[0], a[1]) : null; if (n && o) { g.moveTo(o[0], o[1]); g.lineTo(n[0], n[1]); } o = n; } }); g.stroke();
			var lim = 5.4 - (B[1].alt > 0 ? B[1].frac * 1.2 : 0);
			for (i = 0; i < stars.s.length; i += 4) { var m = stars.s[i + 2] / 100; if (m > lim) continue; var e = F(stars.s[i] / 1500, stars.s[i + 1] / 100); if (e[0] < 0) continue; var c = xy(e[0], e[1]), bv = stars.s[i + 3] / 100; g.fillStyle = bv < 0 ? "#bcd0ff" : bv < 0.4 ? "#e9efff" : bv < 0.9 ? "#fff8e6" : bv < 1.4 ? "#ffdfb0" : "#ffc08a"; g.globalAlpha = dim * Math.min(1, 1.15 - m * 0.13); g.beginPath(); g.arc(c[0], c[1], Math.max(0.55, 2.7 - m * 0.42) * k, 0, 7); g.fill(); }
		}
		g.globalAlpha = 1; var L = []; function label(x, y, s, pr, col, gap) { L.push([pr, x, y, s, col, gap || 8]); }
		B.slice().reverse().forEach(function (b) {
			if (b.alt < -0.6) return; var c = xy(Math.max(0, b.alt), b.az), R = b.id === "Sun" ? 11 * k : b.id === "Moon" ? 10 * k : Math.max(2.4, 4.6 - b.mag * 0.55) * k, faint = b.mag > 4 || (b.id !== "Sun" && b.id !== "Moon" && sun > -3); if (faint && (dim < 0.5 || (b.mag > 4 && r < 240))) return;
			if (b.id === "Moon") moonDraw(c[0], c[1], R, xy(Math.max(0, B[0].alt), B[0].az), b.frac); else { if (b.id === "Sun" || b.mag < 0) { var q = g.createRadialGradient(c[0], c[1], 0, c[0], c[1], R * 3); q.addColorStop(0, "rgba(255,240,200,.65)"); q.addColorStop(1, "rgba(255,240,200,0)"); g.fillStyle = q; g.beginPath(); g.arc(c[0], c[1], R * 3, 0, 7); g.fill(); } g.fillStyle = COL[b.id]; g.beginPath(); g.arc(c[0], c[1], R, 0, 7); g.fill(); }
			if (sel === b.id) { g.strokeStyle = "#ffd43b"; g.lineWidth = 2; g.beginPath(); g.arc(c[0], c[1], R + 6, 0, 7); g.stroke(); } hits.push([c[0], c[1], b.id]); label(c[0], c[1], b.name, 0, "#fff", R + 5);
		});
		if (dim > 0.4) { window.MESSky.STARS.forEach(function (s) { var e = F(s[1], s[2]); if (e[0] < 4) return; var c = xy(e[0], e[1]); hits.push([c[0], c[1], "*" + s[0]]); label(c[0], c[1], s[0], 1, "#cfe0ff"); }); if (stars && r > 150) stars.n.forEach(function (n) { var e = F(n[1] / 1500, n[2] / 100); if (e[0] < 14) return; var c = xy(e[0], e[1]); hits.push([c[0], c[1], "#" + n[0]]); L.push([2, c[0], c[1], n[0], "rgba(150,180,235,.85)", 0]); }); }
		g.restore(); var used = []; g.textBaseline = "middle";
		L.sort(function (a, b) { return a[0] - b[0]; }).forEach(function (l) {
			var z = (l[0] ? l[0] === 1 ? 11 : 10.5 : 13) * Math.min(1.35, k); g.font = (l[0] ? "" : "700 ") + z + "px -apple-system,Segoe UI,Roboto,sans-serif"; var tw2 = g.measureText(l[3]).width, tries = l[5] ? [[l[1] + l[5], l[2]], [l[1] - l[5] - tw2, l[2]], [l[1] - tw2 / 2, l[2] + l[5] + z * 0.6], [l[1] - tw2 / 2, l[2] - l[5] - z * 0.6]] : [[l[1] - tw2 / 2, l[2]]];
			for (var j = 0; j < tries.length; j++) { var x = tries[j][0], y = tries[j][1], b = [x - 2, y - z * 0.6, x + tw2 + 2, y + z * 0.6]; if (b[0] < 1 || b[2] > w - 1 || Math.hypot(Math.max(Math.abs(b[0] - cx), Math.abs(b[2] - cx)), y - cy) > r + (l[0] ? 0 : 12) || used.some(function (u) { return b[0] < u[2] && b[2] > u[0] && b[1] < u[3] && b[3] > u[1]; })) continue; used.push(b); g.lineWidth = 3; g.strokeStyle = "rgba(4,8,22,.55)"; g.strokeText(l[3], x, y); g.fillStyle = l[4]; g.fillText(l[3], x, y); break; }
		});
		var ink = getComputedStyle(D.body).color; g.textAlign = "center"; [["N", 0], ["NE", 45], ["E", 90], ["SE", 135], ["S", 180], ["SW", 225], ["W", 270], ["NW", 315]].forEach(function (c) { var a = (c[1] - rot) * Math.PI / 180; g.font = (c[0].length < 2 ? "800 14px" : "600 10.5px") + " -apple-system,Segoe UI,Roboto,sans-serif"; g.fillStyle = full ? "#fff" : ink; g.fillText(c[0], cx + Math.sin(a) * (r + 12), cy + Math.cos(a) * (r + 12)); }); g.textAlign = "left";
	}
	function moonDraw(x, y, R, s, frac) { g.save(); g.translate(x, y); g.fillStyle = "#39415a"; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill(); g.rotate(Math.atan2(s[1] - y, s[0] - x)); g.fillStyle = COL.Moon; g.beginPath(); g.arc(0, 0, R, -Math.PI / 2, Math.PI / 2); var e = R * (1 - 2 * frac); g.ellipse(0, 0, Math.abs(e), R, 0, Math.PI / 2, -Math.PI / 2, e > 0); g.fill(); g.restore(); }
	function tip() {
		var b = B.filter(function (x) { return x.id === sel; })[0], e = $("tn-tip"), h, a; if (!sel) { e.hidden = true; return; }
		if (b) { a = [b.alt, b.az]; h = "<b>" + b.name + "</b> " + (b.id === "Sun" ? "" : "in " + esc(b.con)) + "<br>"; }
		else { var n = sel.slice(1), s = sel[0] === "*" ? window.MESSky.STARS.filter(function (x) { return x[0] === n; })[0] : stars.n.filter(function (x) { return x[0] === n; })[0]; a = TN.project(A, P.lat, P.lon, new Date(t))(sel[0] === "*" ? s[1] : s[1] / 1500, sel[0] === "*" ? s[2] : s[2] / 100); h = "<b>" + esc(n) + "</b> " + (sel[0] === "*" ? "bright star" : "constellation") + "<br>"; }
		e.innerHTML = h + (a[0] < 0 ? "below the horizon" : Math.round(a[0]) + "° high in the " + TN.dir(a[1])) + (b && b.id === "Moon" ? "<br>" + Math.round(b.frac * 100) + "% lit" : ""); e.hidden = false;
	}

	/* ---------- hands on it ---------- */
	var dg = null; cv.style.touchAction = "pan-y"; cv.addEventListener("pointerdown", function (e) { dg = { x: e.offsetX, y: e.offsetY, m: false }; });
	addEventListener("pointermove", function (e) { if (!dg) return; var b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, cx = b.width / 2, cy = b.height / 2; if (!dg.m && Math.hypot(x - dg.x, y - dg.y) < 6) return; dg.m = true; var d = (Math.atan2(x - cx, y - cy) - Math.atan2(dg.x - cx, dg.y - cy)) * 180 / Math.PI; rot = (rot - d + 720) % 360; dg.x = x; dg.y = y; draw(); });
	addEventListener("pointercancel", function () { dg = null; });
	addEventListener("pointerup", function (e) { if (!dg) return; var d = dg; dg = null; if (d.m || e.target !== cv) return; var best = 26, s = null; hits.forEach(function (h) { var q = Math.hypot(h[0] - d.x, h[1] - d.y) + (h[2][0] === "#" ? 8 : 0); if (q < best) { best = q; s = h[2]; } }); sel = s; draw(); tip(); });
	$("tn-t").addEventListener("input", function () { stop(); var s = span(); at(s[0] + (s[1] - s[0]) * this.value / 1000); });
	$("tn-now").onclick = function () { stop(); now_ = true; S.setTime(null); load(true); }; $("tn-today").onclick = function () { stop(); now_ = false; S.setTime(null); load(true); };
	$("tn-play").onclick = function () { if (play) return stop(); var s = span(); if (t < s[0] || t > s[1] - 6e5) at(s[0]); play = 1; this.textContent = "❚❚"; this.setAttribute("aria-label", "Stop"); var o = performance.now(); (function go(n) { if (!play) return; if (n - o > 33) { var x = t + (n - o) * 1800; o = n; if (x > s[1]) return stop(); at(x, true); } requestAnimationFrame(go); })(o); };
	function stop() { play = 0; $("tn-play").textContent = "▶"; $("tn-play").setAttribute("aria-label", "Play the night"); }
	function full(on) { var st = $("tn-stage"); st.classList.toggle("ba-fs", on); D.documentElement.classList.toggle("ba-fs-on", on); $("tn-full").textContent = on ? "✕" : "⤢"; $("tn-full").title = on ? "Close" : "Fill the screen"; $("tn-full").setAttribute("aria-label", $("tn-full").title); draw(); }
	$("tn-full").onclick = function () { full(!$("tn-stage").classList.contains("ba-fs")); }; D.addEventListener("keydown", function (e) { if (e.key === "Escape" && $("tn-stage").classList.contains("ba-fs")) full(false); });
	addEventListener("DOMContentLoaded", function () { var hb = window.MESBundleHomeBack; window.MESBundleHomeBack = function () { if ($("tn-stage").classList.contains("ba-fs")) { full(false); return true; } if (!$("tn-pick").hidden || !$("tn-dates").hidden) { open_(""); return true; } return hb ? hb() : false; }; });
	function open_(w) { $("tn-pick").hidden = w !== "p"; $("tn-dates").hidden = w !== "d"; $("tn-place").setAttribute("aria-expanded", w === "p"); $("tn-day").setAttribute("aria-expanded", w === "d"); }
	$("tn-place").onclick = function () { var o = $("tn-pick").hidden; open_(o ? "p" : ""); if (o) { find(); if (desk) $("tn-q").focus(); } }; $("tn-day").onclick = function () { open_($("tn-dates").hidden ? "d" : ""); };
	function toDay(x) { var v = x.split("-").map(Number); if (v.length !== 3 || !(v[0] >= 1900 && v[0] <= 2100)) return; stop(); var n = TN.night(A, P.lat, P.lon, new Date(Date.UTC(v[0], v[1] - 1, v[2], 15) - P.lon / 15 * 36e5)), w = n.astro[0] || n.nautical[0] || n.civil[0] || n.set || n.mid; S.setTime(w.getTime() + 18e5); load(true); }
	$("tn-date").onchange = function () { toDay(this.value); }; box.querySelectorAll("[data-d]").forEach(function (b) { b.onclick = function () { toDay(new Date(Date.parse($("tn-date").value + "T12:00Z") + +b.dataset.d * 864e5).toISOString().slice(0, 10)); }; });
	box.addEventListener("click", function (e) { var p = e.target.closest("[data-p]"), v = e.target.closest("[data-t]"), pl = e.target.closest("[data-pl]"); if (p) { var x = PL.filter(function (q) { return q.id === p.dataset.p; })[0]; stop(); sel = x.id; at(x.at.getTime()); $("tn-stage").scrollIntoView({ block: "nearest", behavior: "smooth" }); } if (v) { S.setTime(+v.dataset.t); stop(); load(true); box.scrollIntoView({ behavior: "smooth" }); } if (pl) { var l = pl.dataset.pl.split("|"); pick(+l[0], +l[1], l.slice(2).join("|")); } });

	/* ---------- the place ---------- */
	function pick(lat, lon, n) { S.set(lat, lon, n); var f = from; from = ""; if (f) { window.MESBundleStore.open(f); return; } $("tn-q").value = ""; $("tn-q").blur(); open_(""); load(); }
	function opt(p, sub) { return '<button type="button" class="tn-opt" data-pl="' + esc(p.lat + "|" + p.lon + "|" + p.n) + '"><b>' + esc(p.n) + "</b>" + (sub ? " <span>" + esc(sub) + "</span>" : "") + "</button>"; }
	function find() {
		var v = $("tn-q").value.trim(), m = /^(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)$/.exec(v), L = $("tn-list"); if (!v) { L.innerHTML = S.last().map(function (p) { return opt(p); }).join(""); return; }
		if (m && Math.abs(m[1]) <= 90 && Math.abs(m[2]) <= 180) { L.innerHTML = opt({ lat: +m[1], lon: +m[2], n: (+m[1]).toFixed(2) + ", " + (+m[2]).toFixed(2) }, "this position"); return; }
		if (!towns) { L.innerHTML = "<p>Loading the towns…</p>"; fetch("/gallery/data/places.json").then(function (r) { return r.json(); }).then(function (j) { towns = new window.MESWx.Towns(j); find(); }, function () { L.innerHTML = "<p>The list of towns could not be read.</p>"; }); return; }
		L.innerHTML = towns.find(v, 7).map(function (p) { return opt(p, p.r); }).join("") || "<p>No town of that name. A bigger town close by, or its position such as 49.25, -123.10, works too.</p>";
	}
	$("tn-q").addEventListener("input", find); $("tn-q").addEventListener("keydown", function (e) { if (e.key === "Enter") { var o = $("tn-list").querySelector(".tn-opt"); if (o) o.click(); } });
	if (geo) $("tn-geo").onclick = function () {
		var b = this, say = function (m) { b.disabled = false; $("tn-list").innerHTML = "<p>" + m + "</p>"; }, no = "The place was not shared. Search your town instead: everything works the same."; b.disabled = true; $("tn-list").innerHTML = "<p>Looking…</p>";
		var ok = function (r) { b.disabled = false; pick(r.coords.latitude, r.coords.longitude, "My place"); }, o = { enableHighAccuracy: false, timeout: 15000, maximumAge: 6e5 };
		if (X.Geolocation) X.Geolocation.getCurrentPosition(o).then(ok, function () { say(no); }); else geo.getCurrentPosition(ok, function () { say(no); }, o);
	};

	/* ---------- start ---------- */
	function begin() { load(); setInterval(function () { if (!S.time() && !D.hidden && !play) { var q = Date.now(); if (eve) { if (q >= eve) load(true); return; } t = q; if (t > N.next) load(true); else step(); } }, 30000); if (location.hash === "#place") $("tn-place").click(); }
	new ResizeObserver(function () { if (P && $("tn-stage").clientWidth !== W) draw(); }).observe($("tn-stage")); addEventListener("resize", function () { if (P) draw(); }); matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () { setTimeout(draw, 60); }); new MutationObserver(function () { if (P) draw(); }).observe(D.body, { attributes: true, attributeFilter: ["class"] });
	fetch("/solstice/data/sky.json").then(function (r) { return r.json(); }).then(function (j) { stars = j; if (P) draw(); });
	if (S.get()) begin(); else { var z = ""; try { z = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { /* ignore */ } fetch("/weather/data/zones.json").then(function (r) { return r.json(); }).then(function (j) { var c = j[z] || j["Europe/London"]; S.set(c[0], c[1], j[z] ? z.split("/").pop().replace(/_/g, " ") : "London"); begin(); }, function () { S.set(51.5, -0.12, "London"); begin(); }); }
	window.MESSkyHome = { set: function (x) { S.setTime(x); load(true); }, pick: pick, get st() { return { t: t, N: N, PL: PL, M: M, B: B, hits: hits, rot: rot, sel: sel, stars: !!stars }; } };
})();
