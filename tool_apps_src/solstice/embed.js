/* "Where we are in the seasons" on mes.fm/moon (host: #seasonEmbed). Bundled with solstice/lib.js (MESSeason) as /solstice/js/season-embed.js
   through extra_js in build_tool_apps.py; the full 3D view is mes.fm/solstice. Exact times: Astronomy Engine, already on the page.
   The picture: the orbit seen from the north side, a little above it. The axis always leans the same way (to the right), so the
   north half leans toward the Sun at the left (June) and away from it at the right (December). */
(function () {
	"use strict";
	var host = document.getElementById("seasonEmbed"), S = window.MESSeason, A = window.Astronomy; if (!host || !S) return;
	var DAY = 864e5, R = Math.PI / 180, now = new Date(), date = new Date(), follow = true, playing = false, last = 0;
	var lat = 49.17, tz, place = "";
	var ALT = 19 * R, SA = Math.sin(ALT), CA = Math.cos(ALT), EPS = S.TILT * R;
	host.innerHTML = '<div class="se-pic"></div><div class="se-ctl"><button type="button" class="loc-btn se-play" aria-pressed="false">▶ Play the year</button><button type="button" class="loc-btn se-now">Now</button><label>Day <input type="range" class="se-r" min="0" max="365" step="1" aria-label="Day of the year"></label><b class="se-d"></b></div><div class="se-facts"></div>';
	var pic = host.querySelector(".se-pic"), facts = host.querySelector(".se-facts"), rng = host.querySelector(".se-r"), dl = host.querySelector(".se-d");
	var css = document.createElement("style"); css.textContent =
		"#seasonEmbed{margin:0 0 1em}#seasonEmbed .se-pic{border-radius:14px;background:radial-gradient(ellipse at 50% 45%,#1b2448,#070b18 75%);overflow:hidden}#seasonEmbed svg{display:block;width:100%}" +
		"#seasonEmbed svg text{font-family:inherit;fill:#dfe6f5}#seasonEmbed svg .se-g{cursor:pointer}#seasonEmbed svg .se-g:hover text,#seasonEmbed svg .se-g:focus text{fill:#ffd166}#seasonEmbed svg .se-g:focus{outline:none}" +
		"#seasonEmbed .se-ctl{display:flex;flex-wrap:wrap;align-items:center;gap:.5em .8em;margin:.6em 0}#seasonEmbed .se-ctl label{flex:1 1 11em;display:flex;align-items:center;gap:.5em}#seasonEmbed .se-r{flex:1;min-width:0;height:2em}" +
		"#seasonEmbed .se-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(13.5em,1fr));gap:.6em}#seasonEmbed .se-f{border:1px solid var(--dh-line,#8885);background:var(--dh-card,transparent);border-radius:12px;padding:.6em .8em}" +
		"#seasonEmbed .se-f small{display:block;color:var(--dh-mut,inherit)}#seasonEmbed .se-f b{font-size:1.08em}#seasonEmbed .se-bar{position:relative;height:10px;border-radius:5px;margin:.5em 0 .2em;background:linear-gradient(90deg,#3b5b9a,#f0b44c)}" +
		"#seasonEmbed .se-bar i{position:absolute;top:-4px;width:4px;height:18px;margin-left:-2px;border-radius:2px;background:var(--dh-moontxt,#111);outline:2px solid var(--dh-card,#fff)}body.dark #seasonEmbed .se-bar i{background:#fff}#seasonEmbed .se-ends{display:flex;justify-content:space-between;font-size:.82em;color:var(--dh-mut,inherit)}";
	document.head.appendChild(css);

	var NAMES = [["mar_equinox", "March equinox", 0, "spring starts", "autumn starts"], ["jun_solstice", "June solstice", 90, "longest day", "shortest day"], ["sep_equinox", "September equinox", 180, "autumn starts", "spring starts"], ["dec_solstice", "December solstice", 270, "shortest day", "longest day"]], cache = {};
	function events(y) {
		if (cache[y]) return cache[y]; var q = null; try { q = A && A.Seasons(y); } catch (e) { q = null; }
		return (cache[y] = NAMES.map(function (n) { var d = q ? q[n[0]].date : null; if (!d) { var t = Date.UTC(y, n[2] / 30 + 2, 20); for (var i = 0; i < 6; i++) t -= S.wrap180(S.sun(t).lon - n[2]) / 0.9856 * DAY; d = new Date(t); } return { n: n, t: +d }; }));
	}
	function f(d, o) { try { return new Date(d).toLocaleString("en-CA", Object.assign({ timeZone: window.MESZone ? MESZone.at(tz, d) : tz }, o)); } catch (e) { return new Date(d).toLocaleString("en-CA", o); } }
	function dm(d) { return f(d, { month: "short", day: "numeric" }); }

	/* one Earth: centre x, y, radius r, orbit angle phi (0 = right = December) */
	function earth(x, y, r, phi, full) {
		var s = [-Math.cos(phi), -Math.sin(phi)], sx = s[0], sy = s[1] * SA, sz = -s[1] * CA, psi = Math.atan2(-sy, sx) / R;   // toward the Sun, as seen
		var k = Math.abs(sz) * r, o = '<g transform="translate(' + x.toFixed(1) + " " + y.toFixed(1) + ')"><circle r="' + r + '" fill="#3f8fe0"/>';
		// the night half: the far side from the Sun, its edge an ellipse that bulges toward or away from us
		o += '<path transform="rotate(' + psi.toFixed(1) + ')" d="M0 ' + -r + "A" + r + " " + r + " 0 0 0 0 " + r + "A" + k.toFixed(2) + " " + r + " 0 0 " + (sz > 0 ? 1 : 0) + " 0 " + -r + 'Z" fill="#0a1634" fill-opacity=".86"/>';
		function pt(la, t) { var a = Math.sin(la), c = Math.cos(la), u = c * Math.cos(t), v = c * Math.sin(t), X = a * Math.sin(EPS) + u * Math.cos(EPS), Z = a * Math.cos(EPS) - u * Math.sin(EPS); return [X * r, -(v * SA + Z * CA) * r, -v * CA + Z * SA]; }
		function ring(la, st) { var d = "", on = false; for (var t = 0; t <= 360; t += 6) { var p = pt(la, t * R); if (p[2] > 0) { d += (on ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); on = true; } else on = false; } return '<path d="' + d + '" fill="none" ' + st + "/>"; }
		o += ring(0, 'stroke="#cfe4ff" stroke-opacity=".55" stroke-width="1"'); if (full) o += ring(lat * R, 'stroke="#ff8a5c" stroke-width="2.200"');
		var px = Math.sin(EPS) * r, py = -Math.cos(EPS) * CA * r;
		o += '<path d="M' + (px * 1).toFixed(1) + " " + (py * 1).toFixed(1) + "L" + (px * 1.550).toFixed(1) + " " + (py * 1.550).toFixed(1) + "M" + (-px * 1.080).toFixed(1) + " " + (-py * 1.080).toFixed(1) + "L" + (-px * 1.550).toFixed(1) + " " + (-py * 1.550).toFixed(1) + '" stroke="#ffd9a0" stroke-width="' + (full ? 2.4 : 1.4) + '"/>';
		if (full) o += '<text x="' + (px * 1.7 + 2).toFixed(1) + '" y="' + (py * 1.7 + 2).toFixed(1) + '" font-size="12" font-weight="700" style="fill:#ffd9a0">N</text>';
		return o + "</g>";
	}
	var mc = null;
	function measure(t, size, bold) { if (!mc) mc = document.createElement("canvas").getContext("2d"); mc.font = (bold ? "700 " : "") + size + "px " + (getComputedStyle(pic).fontFamily || "sans-serif"); return mc.measureText(t).width + 1; }
	function draw() {
		var w = Math.round(pic.clientWidth); if (w < 60) return;
		var y = +f(date, { year: "numeric" }) || date.getFullYear(), evs = events(y), nameOf = function (v, j) { var nm = v.n[1].split(" "); return w < 520 && j % 2 ? nm[0].slice(0, 3) + " " + nm[1] : v.n[1]; };
		var texts = evs.map(function (v, j) { return [nameOf(v, j), dm(v.t) + (w < 520 ? "" : " · " + v.n[lat < 0 ? 4 : 3])]; });
		var lay = window.MESOrbit.layout(w, S.sun(date).lon, texts, measure), G = lay.g, sm = G.sm, h = G.h, cx = G.cx, cy = G.cy, rx = G.rx, ry = G.ry, fs = G.fs, rg = G.rg, re = G.re;
		var at = function (lon) { return window.MESOrbit.at(G, lon); };
		var o = '<svg viewBox="0 0 ' + w + " " + h + '" height="' + h + '" role="img" aria-label="Earth on its orbit on ' + dm(date) + '">', i, seed = 7;
		for (i = 0; i < 70; i++) { seed = (seed * 16807) % 2147483647; var a = seed % w; seed = (seed * 16807) % 2147483647; o += '<circle cx="' + a + '" cy="' + (seed % h) + '" r="' + (i % 9 ? 0.6 : 1.1) + '" fill="#fff" opacity=".55"/>'; }
		o += '<defs><radialGradient id="seSun"><stop offset="0" stop-color="#fff6c9"/><stop offset=".35" stop-color="#ffc83d"/><stop offset="1" stop-color="#ff9a1f" stop-opacity="0"/></radialGradient></defs>';
		o += '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="none" stroke="#7f8fbd" stroke-width="1.300" stroke-dasharray="3 5"/>';
		// the way done since the last solstice or equinox
		var ev = around(date), a0 = at(ev.last.n[2]), e = lay.now;
		o += '<path d="M' + a0[0].toFixed(1) + " " + a0[1].toFixed(1) + "A" + rx + " " + ry + " 0 0 0 " + e[0].toFixed(1) + " " + e[1].toFixed(1) + '" fill="none" stroke="#ffb347" stroke-width="3"/>';
		var items = [];
		evs.forEach(function (v, j) {
			var q = lay.marks[j];   // near its own day the big Earth stands in for the small one (orbit-layout.js); the name and date stay
			items.push([q.y, '<g class="se-g" tabindex="0" role="button" data-t="' + v.t + '" aria-label="Go to the ' + v.n[1] + '">' + (q.show ? earth(q.x, q.y, rg, q.phi) : "") + '<text x="' + q.tx.toFixed(1) + '" y="' + q.ty.toFixed(1) + '" text-anchor="' + q.side + '" font-size="' + fs + '" font-weight="700">' + texts[j][0] + '</text><text x="' + q.tx.toFixed(1) + '" y="' + (q.ty + fs + 3).toFixed(1) + '" text-anchor="' + q.side + '" font-size="' + (fs - 1) + '">' + texts[j][1] + "</text></g>"]);
		});
		items.push([cy, '<circle cx="' + cx + '" cy="' + cy + '" r="' + G.sun + '" fill="url(#seSun)"/>']);
		items.push([e[1] + 0.5, '<g class="se-me">' + earth(e[0], e[1], re, e[2], true) + "</g>"]);
		items.sort(function (p, q) { return p[0] - q[0]; }); items.forEach(function (q) { o += q[1]; });
		pic.innerHTML = o + "</svg>";
	}
	function around(d) {
		var t = +d, y = new Date(d).getUTCFullYear(), all = events(y - 1).concat(events(y), events(y + 1)), i = 0; while (i + 1 < all.length && all[i + 1].t <= t) i++;
		return { last: all[i], next: all[i + 1] };
	}
	function dur(ms) { var d = ms / DAY; return d < 1 ? Math.max(1, Math.round(d * 24)) + " hours" : Math.round(d) === 1 ? "1 day" : Math.round(d) + " days"; }
	function sh(h) { return S.fmtHours(h).replace(/ \(.*/, "").replace(" h ", " h\u00a0").replace(" min", "\u00a0m"); }
	function words() {
		var s = S.sun(date), dec = S.decl(s.lon), len = S.dayLength(lat, dec), a = S.dayLength(lat, S.TILT), b = S.dayLength(lat, -S.TILT), lo = Math.min(a, b), hi = Math.max(a, b), ev = around(date), sea = S.seasonAt(s.lon, lat < 0);
		var tm = S.dayLength(lat, S.decl(S.sun(+date + DAY).lon)), ch = Math.round((tm - len) * 3600), who = follow ? "Today" : f(date, { month: "long", day: "numeric" });
		var lean = Math.abs(dec) < 1 ? "Neither half leans toward the Sun" : "The " + (dec > 0 ? "northern" : "southern") + " half leans toward the Sun";
		function box(k, v, m) { return '<div class="se-f"><small>' + k + "</small><b>" + v + "</b>" + (m ? "<small>" + m + "</small>" : "") + "</div>"; }
		facts.innerHTML = box(who, sea.charAt(0).toUpperCase() + sea.slice(1) + ", " + dur(+date - ev.last.t) + " since the " + ev.last.n[1], lean + ": it is straight overhead at " + (Math.abs(dec) < 0.05 ? "the equator" : S.fmtLat(dec)) + ".") +
			box("Next", ev.next.n[1] + " in " + dur(ev.next.t - +date), f(ev.next.t, { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })) +
			'<div class="se-f"><small>Daylight ' + (place ? "in " + place.replace(/[&<>"]/g, "") : "at your latitude") + "</small><b>" + S.fmtHours(len) + "</b>" + (hi - lo > 0.05 ? '<div class="se-bar"><i style="left:' + ((len - lo) / (hi - lo) * 100).toFixed(1) + '%"></i></div><div class="se-ends"><span>shortest ' + sh(lo) + "</span><span>longest " + sh(hi) + "</span></div>" : "") + "<small>" + (Math.abs(ch) < 5 ? "Hardly changing: the solstice is near" : "Tomorrow is " + (Math.abs(ch) >= 60 ? Math.floor(Math.abs(ch) / 60) + " min " : "") + Math.abs(ch) % 60 + " s " + (ch > 0 ? "longer" : "shorter")) + "</small></div>";
	}
	function paint() { var y0 = Date.UTC(date.getFullYear(), 0, 1); rng.value = Math.floor((+date - y0) / DAY); dl.textContent = f(date, { month: "short", day: "numeric", year: "numeric" }); draw(); words(); }
	function go(d, live) { date = new Date(d); follow = !!live; paint(); }
	function play(on) { playing = on; last = 0; var b = host.querySelector(".se-play"); b.textContent = on ? "❚❚ Pause" : "▶ Play the year"; b.setAttribute("aria-pressed", String(on)); if (on) requestAnimationFrame(tick); }
	function tick(ts) { if (!playing) return; if (last) go(+date + Math.min(100, ts - last) / 1000 * 24 * DAY); last = ts; requestAnimationFrame(tick); }
	host.querySelector(".se-play").onclick = function () { play(!playing); };
	host.querySelector(".se-now").onclick = function () { play(false); go(new Date(), true); };
	rng.oninput = function () { play(false); go(Date.UTC(date.getFullYear(), 0, 1 + +rng.value, 12)); };
	function hit(e) { var g = e.target.closest && e.target.closest(".se-g"); if (!g) return false; play(false); go(+g.dataset.t); return true; }
	pic.addEventListener("click", hit); pic.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && hit(e)) e.preventDefault(); });
	function ctx() { var c = window.MES_MOON_CTX; if (!c || !c.loc) return; var l = c.loc.lat != null ? c.loc.lat : c.loc.latitude; if (isFinite(+l)) lat = +l; tz = c.tz || tz; place = c.loc.name || c.loc.label || ""; }
	document.addEventListener("moon-data", function () { ctx(); if (follow) date = new Date(); paint(); });
	var w0 = 0; if (window.ResizeObserver) new ResizeObserver(function () { var w = pic.clientWidth; if (w && w !== w0) { w0 = w; draw(); } }).observe(pic); else window.addEventListener("resize", draw);
	ctx(); paint();
	window.MESSeasonEmbed = { go: go, set: function (la) { lat = la; paint(); } };
})();
