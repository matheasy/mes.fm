/* MES Zodiac & Birth Chart -- mes.fm/zodiac (UI). Maths in lib.js (global ZD, on Astronomy Engine + the Clock's CK); famous people from the
 * birthday data (global BD, mes.fm/birthday/data). Links: ?d=1980-10-26 (or 10-26) &t=18:30 &tz=America/Vancouver &ll=49.28,-123.12 &pl=Vancouver
 * &h=equal &p=Q6294 (compare with that person). Everything is computed in the browser; nothing is stored or sent. */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("zd");
	if (!root || !window.ZD || !window.Astronomy || !window.BD) return;
	var L = BD.loader("/birthday/data/"), LOCAL = (Intl.DateTimeFormat().resolvedOptions().timeZone) || "UTC";
	var now = new Date(), TODAY = { y: now.getFullYear(), mo: now.getMonth() + 1, d: now.getDate() };
	var ME = null, CHART = null, CMP = null;
	var EL_COL = { Fire: "#c2410c", Earth: "#237a36", Air: "#946200", Water: "#1864ab" };   // >= 4.5:1 on white
	var EL_NIGHT = { Fire: "#ff8a50", Earth: "#69db7c", Air: "#ffd43b", Water: "#74c0fc" };  // on the night-sky wheel / hero / sign cards (dark in both themes)
	var EL_ICON = { Fire: "🔥", Earth: "🌿", Air: "💨", Water: "💧" };
	var PCOL = { sun: "#ffc94d", moon: "#e3e9f2", mercury: "#c5ced8", venus: "#ffd8a8", mars: "#ff7b6b", jupiter: "#f0b97a", saturn: "#e8d48f", uranus: "#7fe0d8", neptune: "#7aa8ff", pluto: "#cfa6f0" };
	var SHIFT = 0, PLAY = null;
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function toast(msg) { var t = $("zd-toast"); if (!t) { t = document.createElement("div"); t.id = "zd-toast"; t.className = "tu-toast"; document.body.appendChild(t); } t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 2400); }
	function timeAt(ms, tz) {
		var o = { hour: "numeric", minute: "2-digit", weekday: "short", month: "short", day: "numeric" }, fo = ZD.fixedOffset(tz);
		if (fo !== null) { var d = new Date(ms + fo * 60000); o.timeZone = "UTC"; return new Intl.DateTimeFormat(undefined, o).format(d) + " (" + tz + ")"; }
		try { o.timeZone = tz; o.timeZoneName = "short"; return new Intl.DateTimeFormat(undefined, o).format(new Date(ms)); } catch (e) { return new Date(ms).toUTCString(); }
	}

	/* ---------- form ---------- */
	(function zones() {
		var list = []; try { list = Intl.supportedValuesOf("timeZone"); } catch (e) { list = CK.POPULAR; }
		$("zd-zones").innerHTML = list.map(function (z) { return '<option value="' + esc(z) + '">'; }).join("");
	})();
	var placeSel = -1, PLACES = [];
	function showPlaces() {
		var q = $("zd-place").value, box = $("zd-places");
		PLACES = ZD.findCities(q, 8); placeSel = -1;
		if (!q.trim() || !PLACES.length || (PLACES.length === 1 && PLACES[0].name + ", " + PLACES[0].country === q)) { box.hidden = true; $("zd-place").setAttribute("aria-expanded", "false"); return; }
		box.innerHTML = PLACES.map(function (c, i) { return '<button type="button" role="option" data-i="' + i + '">' + esc(c.name) + ' <span>' + esc(c.country) + "</span></button>"; }).join("");
		box.hidden = false; $("zd-place").setAttribute("aria-expanded", "true");
	}
	function pickPlace(c) {
		$("zd-place").value = c.name + ", " + c.country;
		$("zd-ll").value = c.lat + ", " + c.lon; $("zd-tz").value = c.tz;
		$("zd-places").hidden = true; $("zd-place").setAttribute("aria-expanded", "false");
		updOffset();
	}
	$("zd-place").addEventListener("input", showPlaces);
	$("zd-place").addEventListener("keydown", function (e) {
		var box = $("zd-places"), b = box.querySelectorAll("button");
		if (e.key === "ArrowDown" || e.key === "ArrowUp") { if (box.hidden) return; e.preventDefault(); placeSel = (placeSel + (e.key === "ArrowDown" ? 1 : -1) + b.length) % b.length; b.forEach(function (x, i) { x.classList.toggle("zd-sel", i === placeSel); }); }
		else if (e.key === "Enter") { if (!box.hidden && PLACES.length) { e.preventDefault(); pickPlace(PLACES[Math.max(placeSel, 0)]); } else run(); }
		else if (e.key === "Escape") { box.hidden = true; }
	});
	$("zd-places").addEventListener("click", function (e) { var b = e.target.closest("[data-i]"); if (b) pickPlace(PLACES[+b.getAttribute("data-i")]); });
	document.addEventListener("click", function (e) { if (!e.target.closest(".zd-placef")) { $("zd-places").hidden = true; $("zd-cres").hidden = true; } });
	function readForm() {
		var dt = ZD.parseDate($("zd-date").value), t = ZD.parseTime($("zd-time").value), ll = ZD.parseLatLon($("zd-ll").value), tz = $("zd-tz").value.trim() || LOCAL;
		return { dt: dt, t: t, ll: ll, tz: tz, houses: $("zd-houses").value };
	}
	function updOffset() {
		var f = readForm(), el = $("zd-offset");
		if (!ZD.validZone(f.tz)) { el.textContent = "Unknown time zone “" + f.tz + "”: type a zone like Europe/London or an offset like +05:30."; return; }
		if (!f.dt || !f.dt.y) { el.textContent = "Time zone: " + f.tz + "."; return; }
		var ms = ZD.wallToUtc(f.dt.y, f.dt.mo, f.dt.d, f.t ? f.t.h : 12, f.t ? f.t.m : 0, f.tz);
		el.textContent = "Time zone " + f.tz + ": " + CK.offsetLabel(ZD.offsetAt(ms, f.tz)) + " on that date" + (f.t ? ", so you were born at " + new Date(ms).toISOString().slice(11, 16) + " UTC." : ".");
	}
	["zd-date", "zd-time", "zd-tz"].forEach(function (id) { $(id).addEventListener("change", updOffset); });
	["zd-date", "zd-ll", "zd-tz"].forEach(function (id) { $(id).addEventListener("keydown", function (e) { if (e.key === "Enter") run(); }); });
	$("zd-go").addEventListener("click", run);
	$("zd-houses").addEventListener("change", function () { if (CHART) run(); });
	$("zd-clear").addEventListener("click", function () {
		["zd-date", "zd-time", "zd-place", "zd-ll", "zd-tz"].forEach(function (id) { $(id).value = ""; });
		stopPlay(); ME = CHART = null; MODE = null; $("zd-out").hidden = true; $("zd-famous").innerHTML = ""; updOffset(); renderCmp(); renderSigns(); renderMore(); history.replaceState(null, "", location.pathname + (CMP ? "?p=" + CMP.id : ""));
	});

	/* ---------- chart ---------- */
	var MODE = null;      // {label, note, noUrl} while the chart shows an example (today's sky, a famous person); null = the visitor's own birthday
	function run(keepMode) {
		if (keepMode !== true) MODE = null;
		stopPlay(); SHIFT = 0;
		var f = readForm();
		if (!f.dt) { toast("Type your birth date, e.g. Oct 26, 1980"); $("zd-date").focus(); return; }
		if (!ZD.validZone(f.tz)) { updOffset(); return; }
		ME = { y: f.dt.y, mo: f.dt.mo, d: f.dt.d };
		if (!f.dt.y) { renderNoYear(f.dt); return; }
		var o = { y: f.dt.y, mo: f.dt.mo, d: f.dt.d, tz: f.tz, houses: f.houses };
		if (f.t) { o.h = f.t.h; o.m = f.t.m; }
		if (f.ll) { o.lat = f.ll.lat; o.lon = f.ll.lon; }
		CHART = ZD.chart(o);
		render(f); renderBP(); updOffset(); renderFamous(); renderCmp(); renderSigns(); renderMore();
		if (!MODE || !MODE.noUrl) setUrl(f); else history.replaceState(null, "", location.pathname + (CMP ? "?p=" + CMP.id : ""));
	}
	function setUrl(f) {
		var q = new URLSearchParams();
		if (f.dt) q.set("d", (f.dt.y ? f.dt.y + "-" : "") + BD.pad(f.dt.mo) + "-" + BD.pad(f.dt.d));
		if (f.t) q.set("t", BD.pad(f.t.h) + ":" + BD.pad(f.t.m));
		if ($("zd-tz").value.trim() || f.t) q.set("tz", f.tz);     // a zone typed or picked (not just the browser default) travels with the link
		if (f.ll) q.set("ll", f.ll.lat + "," + f.ll.lon);
		if ($("zd-place").value.trim()) q.set("pl", $("zd-place").value.trim().slice(0, 60));
		if (f.houses === "equal") q.set("h", "equal");
		if (CMP) q.set("p", CMP.id);
		history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : ""));
	}
	function bigCard(label, sgn, extra, cls) {
		if (!sgn) return '<div class="tu-card zd-bc zd-bc--none"><div class="zd-bcl">' + label + '</div><div class="zd-bcn">?</div><div class="zd-bcx">' + extra + "</div></div>";
		return '<div class="tu-card zd-bc zd-el-' + sgn.element + " " + (cls || "") + '" style="--el:' + EL_COL[sgn.element] + '"><div class="zd-bcl">' + label + '</div><div class="zd-bcg" aria-hidden="true">' + sgn.glyph + '</div><div class="zd-bcn">' + sgn.name + '</div><div class="zd-bcx">' + extra + "</div></div>";
	}
	function render(f) {
		var c = CHART, sun = c.by.sun, moon = c.by.moon, cn = c.chinese, amb = {};
		c.ambiguous.forEach(function (a) { amb[a.id] = a; });
		var when = BD.dateText(ME.mo, ME.d, ME.y) + (c.timeKnown ? " at " + CK.timeText({ h: f.t.h, m: f.t.m }, true) : "") + ($("zd-place").value.trim() ? " · " + $("zd-place").value.trim() : "");
		$("zd-head").textContent = MODE ? MODE.label + ": " + when : "Born " + when;
		$("zd-sub").innerHTML = MODE && MODE.note ? MODE.note : ""; $("zd-sub").hidden = !(MODE && MODE.note);
		var warn = [];
		if (amb.moon) warn.push("<strong>The Moon changed sign on your birthday</strong>: it was in " + amb.moon.from.name + " until " + esc(timeAt(amb.moon.at, c.tz)) + ", then in " + amb.moon.to.name + ". Add your birth time to know which.");
		if (amb.sun) warn.push("<strong>The Sun changed sign on your birthday</strong> (a cusp): " + amb.sun.from.name + " until " + esc(timeAt(amb.sun.at, c.tz)) + ", then " + amb.sun.to.name + ". Add your birth time to know which.");
		var others = c.ambiguous.filter(function (a) { return a.id !== "moon" && a.id !== "sun"; });
		if (others.length) warn.push(others.map(function (a) { return a.name; }).join(", ") + " also changed sign that day (shown for noon).");
		if (!c.timeKnown) warn.push("No birth time: positions are for noon local time, and the rising sign and houses need a time.");
		else if (c.asc === undefined) warn.push("Add your birth place (city or latitude, longitude) for the rising sign and houses.");
		if (c.polar) warn.push("Born near a pole: the ascendant behaves oddly at high latitudes, read it with care.");
		$("zd-warn").innerHTML = warn.map(function (w) { return "<p>" + w + "</p>"; }).join(""); $("zd-warn").hidden = !warn.length;
		var h = bigCard("Sun sign", amb.sun && !c.timeKnown ? null : sun.sign, amb.sun && !c.timeKnown ? amb.sun.from.name + " or " + amb.sun.to.name : ZD.degText(sun.deg) + " · " + sun.sign.element + ", " + sun.sign.mode, "zd-sun");
		h += bigCard("Moon sign", amb.moon && !c.timeKnown ? null : moon.sign, amb.moon && !c.timeKnown ? amb.moon.from.name + " or " + amb.moon.to.name : ZD.degText(moon.deg) + " · " + moon.sign.element);
		h += c.asc !== undefined ? bigCard("Rising sign", c.ascSign.sign, ZD.degText(c.ascSign.deg) + " ascendant") : bigCard("Rising sign", null, "needs birth time + place");
		h += '<div class="tu-card zd-bc zd-cn"><div class="zd-bcl">Chinese zodiac</div><div class="zd-bcg" aria-hidden="true">' + cn.emoji + '</div><div class="zd-bcn">' + cn.element + " " + cn.animal + '</div><div class="zd-bcx">' + (cn.yin ? "Yin" : "Yang") + " · year of " + cn.year + (cn.year !== ME.y ? " (before Lunar New Year)" : "") + "</div></div>";
		$("zd-big").innerHTML = h;
		drawSky(c);
		// moon phase
		var ph = c.phase;
		$("zd-moonc").innerHTML = '<div class="zd-moon"><span class="zd-moone" aria-hidden="true">' + ph.emoji + "</span><div><h3>" + ph.name + " when you were born</h3><p>" + Math.round(ph.illum * 100) + "% of the Moon was lit" +
			(c.timeKnown ? "" : " (at noon)") + ". Your Sun sign traits, as astrology tells it: <em>" + esc(sun.sign.traits) + "</em>; ruled by " + esc(sun.sign.ruler) + ", " + esc(sun.sign.dates) + " most years.</p></div></div>";
		$("zd-bdlink").href = "/birthday?d=" + BD.iso(ME);
		$("zd-sky").hidden = false; $("zd-moonc").hidden = false;
		$("zd-out").hidden = false;
	}
	function renderNoYear(dt) {
		CHART = null;
		var s = ZD.sunSignByDay(dt.mo, dt.d);
		$("zd-head").textContent = "Born " + BD.dateText(dt.mo, dt.d); $("zd-sub").hidden = true; MODE = null;
		$("zd-warn").innerHTML = "<p>Add the year for the exact Sun sign, the Moon, the planets and the Chinese animal: without it this is the usual sign for the day.</p>"; $("zd-warn").hidden = false;
		$("zd-big").innerHTML = bigCard("Sun sign (usual)", s, s.dates + " · " + s.element + ", " + s.mode, "zd-sun");
		["zd-wheel", "zd-table", "zd-balance", "zd-moonc"].forEach(function (id) { $(id).innerHTML = ""; });
		$("zd-wheelnote").textContent = ""; $("zd-bdlink").href = "/birthday?d=" + BD.pad(dt.mo) + "-" + BD.pad(dt.d);
		$("zd-out").hidden = false; $("zd-sky").hidden = true; $("zd-moonc").hidden = true;
		renderBP(); renderFamous(); renderCmp(); renderSigns(); renderMore(); setUrl(readForm());
	}
	// compact "Your birthday personality" card (BP = mes.fm/birthday-personality's lib, loaded through lib_from)
	function renderBP() {
		var box = $("zd-bp"), s = ME && window.BP && BP.short(ME.mo, ME.d);
		if (!s) { box.hidden = true; return; }
		box.innerHTML = '<p class="bp-mini-k">Your birthday personality <span>for fun</span></p><h3 class="bp-mini-t">' + esc(s.title) + '</h3><p class="bp-mini-p">' + esc(s.text) + '</p><a class="bp-mini-a" href="' + esc(s.url) + (ME.y ? "&amp;y=" + ME.y : "") + '">Read the full profile →</a>';
		box.hidden = false;
	}

	/* ---------- SVG wheel ---------- */
	function wheel(c) {
		var R = 200, base = c.asc !== undefined ? c.asc : 0, s = "";
		function pt(lon, r) { var a = (180 + lon - base) * Math.PI / 180; return [(R + r * Math.cos(a)).toFixed(1), (R - r * Math.sin(a)).toFixed(1)]; }
		function line(lon, r1, r2, cls) { var a = pt(lon, r1), b = pt(lon, r2); return '<line class="' + cls + '" x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '"/>'; }
		for (var i = 0; i < 12; i++) {
			var a0 = i * 30, p1 = pt(a0, 192), p2 = pt(a0 + 30, 192), p3 = pt(a0 + 30, 160), p4 = pt(a0, 160), sg = ZD.SIGNS[i];
			s += '<path class="zd-seg" style="fill:' + EL_NIGHT[sg.element] + '" d="M' + p1 + " A192 192 0 0 0 " + p2 + " L" + p3 + " A160 160 0 0 1 " + p4 + 'Z"><title>' + sg.name + "</title></path>";
			var g = pt(a0 + 15, 176); s += '<text class="zd-sg" style="fill:' + EL_NIGHT[sg.element] + '" x="' + g[0] + '" y="' + g[1] + '">' + sg.glyph + "<title>" + sg.name + "</title></text>";
			s += line(a0, 160, 192, "zd-ln");
			for (var k = 5; k < 30; k += 5) s += line(a0 + k, 160, k % 10 ? 164 : 167, "zd-tk");
		}
		s = '<circle class="zd-disc" cx="200" cy="200" r="198"/>' + starsSvg(200, 200, 156, 70, 11) + s;
		s += '<circle class="zd-ring" cx="200" cy="200" r="192"/><circle class="zd-ring" cx="200" cy="200" r="160"/><circle class="zd-ring" cx="200" cy="200" r="62"/>';
		if (c.cusps) {
			c.cusps.forEach(function (cu, j) {
				s += line(cu, 62, 160, j % 3 === 0 && c.houseMode === "equal" ? "zd-hx" : "zd-hl");
				var m = pt(cu + 15, 74); s += '<text class="zd-hn" x="' + m[0] + '" y="' + m[1] + '">' + (j + 1) + "</text>";
			});
			s += line(c.asc, 62, 196, "zd-axis") + line(c.asc + 180, 62, 196, "zd-axis") + line(c.mc, 62, 196, "zd-axis") + line(c.mc + 180, 62, 160, "zd-axis zd-axis2");
			var aL = pt(c.asc, 205), mL = pt(c.mc, 205);
			s += '<text class="zd-axl" x="' + aL[0] + '" y="' + aL[1] + '">AC</text><text class="zd-axl" x="' + mL[0] + '" y="' + mL[1] + '">MC</text>';
		}
		// spread glyphs that would overlap (keep order, at least 9 degrees apart)
		var bs = c.bodies.map(function (b) { return { b: b, at: b.lon }; }).sort(function (x, y) { return x.at - y.at; });
		for (var it = 0; it < 30; it++) {
			var moved = false;
			for (var j = 0; j < bs.length; j++) {
				var nx = bs[(j + 1) % bs.length], gap = ZD.wrap(nx.at - bs[j].at);
				if (bs.length > 1 && gap < 9) { var push = (9 - gap) / 2; bs[j].at = ZD.wrap(bs[j].at - push); nx.at = ZD.wrap(nx.at + push); moved = true; }
			}
			if (!moved) break;
		}
		bs.forEach(function (x) {
			var b = x.b, p = pt(x.at, 136), q = pt(b.lon, 150);
			s += line(b.lon, 154, 160, "zd-pt") + '<line class="zd-lead" x1="' + q[0] + '" y1="' + q[1] + '" x2="' + p[0] + '" y2="' + p[1] + '"/>';
			s += '<g class="zd-body zd-b-' + b.id + '"><title>' + b.name + " " + ZD.degText(b.deg) + " " + b.sign.name + (b.retro ? " (retrograde)" : "") + '</title><circle cx="' + p[0] + '" cy="' + p[1] + '" r="11" style="stroke:' + (PCOL[b.id] || "#fff") + '"/><text style="fill:' + (PCOL[b.id] || "#fff") + '" x="' + p[0] + '" y="' + p[1] + '">' + b.glyph + "</text>" +
				(b.retro ? '<text class="zd-rxs" x="' + (+p[0] + 12) + '" y="' + (+p[1] + 9) + '">R</text>' : "") + "</g>";
		});
		s += '<circle class="zd-earth" cx="200" cy="200" r="7"><title>Earth: the chart is the sky seen from here</title></circle>';
		var title = "Chart wheel: " + c.bodies.map(function (b) { return b.name + " in " + b.sign.name; }).join(", ") + (c.asc !== undefined ? ", ascendant in " + c.ascSign.sign.name : "");
		return '<svg viewBox="-14 -14 428 428" role="img" aria-label="' + esc(title) + '">' + s + "</svg>";
	}

	/* ---------- famous people ---------- */
	function personLink(p) { return '<a href="' + esc(p.link || BD.wikiUrl(p)) + '" target="_blank" rel="noopener">' + esc(p.name) + "</a>"; }
	function renderFamous() {
		var box = $("zd-famous"), me = ME; if (!me) { box.innerHTML = ""; return; }
		var sign = CHART ? CHART.by.sun.sign : ZD.sunSignByDay(me.mo, me.d), want = me.mo + "-" + me.d + "-" + me.y;
		box.dataset.want = want;
		Promise.all([L.day(me.mo, me.d), L.range(ZD.signDays(sign.i))]).then(function (r) {
			if (box.dataset.want !== want) return;
			var day = BD.sortBy(r[0], "fame").slice(0, 10), same = me.y ? r[0].filter(function (p) { return p.y === me.y; }) : [];
			var sg = BD.sortBy(r[1].filter(function (p) { var s = ZD.sunSignByDay(p.mo, p.d); return s.i === sign.i && !(p.mo === me.mo && p.d === me.d); }), "fame").slice(0, 12);
			var h = '<div class="zd-fam"><div class="tu-card"><h3>Born on ' + esc(BD.dateText(me.mo, me.d)) + "</h3>" + (same.length ? '<p class="zd-same">Same day and year: ' + same.map(personLink).join(", ") + "</p>" : "") +
				'<ul class="zd-plist">' + day.map(function (p) { return "<li>" + personLink(p) + ' <span>' + p.y + (p.desc ? " · " + esc(p.desc) : "") + "</span></li>"; }).join("") + '</ul><a href="/birthday?d=' + BD.iso(me) + '">Everyone born on ' + esc(BD.dateText(me.mo, me.d)) + " →</a></div>";
			h += '<div class="tu-card"><h3>Famous ' + sign.glyph + " " + sign.name + (sign.name.slice(-1) === "s" ? "" : "s") + "</h3><ul class=\"zd-plist\">" + sg.map(function (p) { return "<li>" + personLink(p) + ' <span>' + esc(BD.dateText(p.mo, p.d, p.y)) + "</span></li>"; }).join("") +
				'</ul><p class="tu-note">' + sign.name + ": " + esc(sign.dates) + " (usual dates).</p></div></div>";
			box.innerHTML = h;
		}).catch(function () { box.innerHTML = ""; });
	}

	/* ---------- compare ---------- */
	var cT;
	$("zd-cq").addEventListener("input", function () {
		clearTimeout(cT); var q = this.value.trim(), box = $("zd-cres");
		if (q.length < 2) { box.hidden = true; return; }
		cT = setTimeout(function () {
			L.index().then(function (idx) {
				var r = BD.search(idx, q, 8);
				box.innerHTML = r.length ? r.map(function (p) { return '<button type="button" data-id="' + esc(p.id) + '" data-dob="' + esc(p.dob) + '">' + esc(p.name) + " <span>" + esc(BD.dobText(p.dob)) + "</span></button>"; }).join("") : '<p class="zd-none">No one by that name in the list.</p>';
				box.hidden = false;
			});
		}, 150);
	});
	$("zd-cq").addEventListener("keydown", function (e) { if (e.key === "Enter") { var b = $("zd-cres").querySelector("[data-id]"); if (b) b.click(); } });
	$("zd-cres").addEventListener("click", function (e) { var b = e.target.closest("[data-id]"); if (!b) return; $("zd-cres").hidden = true; $("zd-cq").value = ""; pickCmp(b.getAttribute("data-id"), b.getAttribute("data-dob")); });
	function pickCmp(id, dob) {
		return L.person(id, dob).then(function (p) { if (!p) return; CMP = p; renderCmp(); if (CHART || ME) setUrl(readForm()); else history.replaceState(null, "", location.pathname + "?p=" + id); });
	}
	function renderCmp() {
		var box = $("zd-cmp");
		if (!CMP) { box.innerHTML = ""; return; }
		var p = CMP, q = ZD.quick(p.y, p.mo, p.d), mine = CHART, rows = [];
		function sgn(s, alt) { return s ? s.glyph + " " + s.name + (alt ? " or " + alt.name + ' <span class="zd-flag" title="It changed sign that day; the birth time decides">?</span>' : "") : "—"; }
		var amb = {}; if (mine) mine.ambiguous.forEach(function (a) { amb[a.id] = a; });
		function mySign(id) { if (!mine) return null; if (amb[id] && !mine.timeKnown) return sgn(amb[id].from, amb[id].to); return sgn(mine.by[id].sign); }
		rows.push(["Sun sign", mySign("sun"), sgn(q.sun, q.sunAlt), mine && mine.by.sun.sign.i === q.sun.i && !q.sunAlt]);
		rows.push(["Moon sign", mySign("moon"), sgn(q.moon, q.moonAlt), mine && !amb.moon && !q.moonAlt && mine.by.moon.sign.i === q.moon.i]);
		rows.push(["Sun element", mine ? mine.by.sun.sign.element : null, q.sun.element + (q.sunAlt ? " / " + q.sunAlt.element : ""), mine && mine.by.sun.sign.element === q.sun.element && !q.sunAlt]);
		rows.push(["Chinese zodiac", mine ? mine.chinese.emoji + " " + mine.chinese.element + " " + mine.chinese.animal : null, q.chinese.emoji + " " + q.chinese.element + " " + q.chinese.animal, mine && mine.chinese.animal === q.chinese.animal]);
		rows.push(["Rising sign", mine && mine.asc !== undefined ? sgn(mine.ascSign.sign) : null, "unknown (no birth time)", false]);
		var match = rows.filter(function (r) { return r[3]; }).map(function (r) { return r[0].toLowerCase().replace("chinese", "Chinese"); });
		var h = '<div class="tu-table-wrap"><table class="tu-table zd-ctab"><thead><tr><th></th><th>You' + (ME && ME.y ? " (" + esc(BD.dateText(ME.mo, ME.d, ME.y)) + ")" : "") + "</th><th>" + personLink(p) + " (" + esc(BD.dateText(p.mo, p.d, p.y)) + ")</th></tr></thead><tbody>" +
			rows.map(function (r) { return "<tr" + (r[3] ? ' class="zd-match"' : "") + "><th>" + r[0] + "</th><td>" + (r[1] || '<span class="zd-muted">' + (mine ? "needs your birth time and place" : "type your birthday above") + "</span>") + "</td><td>" + r[2] + "</td></tr>"; }).join("") + "</tbody></table></div>";
		h += mine ? '<p class="zd-cmpsum">' + (match.length ? "You share the same " + match.join(", ").replace(/, ([^,]*)$/, " and $1") + " with " + esc(p.name) + "." : "No sign in common with " + esc(p.name) + ".") + (BD.dayGap(ME.mo, ME.d, p.mo, p.d) === 0 ? " You even share a birthday!" : "") + "</p>" : "";
		h += '<p class="zd-cmplinks"><a href="/birthday?d=' + BD.iso(p) + '">Who else was born on ' + esc(BD.dateText(p.mo, p.d)) + "</a></p>";
		box.innerHTML = h;
	}

	/* ---------- night sky bits (2026-12-02) ---------- */
	function rnd(seed) { return function () { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
	// n small stars inside a circle of radius r around (cx, cy), the same ones every time
	function starsSvg(cx, cy, r, n, seed) {
		var R = rnd(seed), s = "";
		for (var i = 0; i < n; i++) {
			var a = R() * Math.PI * 2, d = Math.sqrt(R()) * r, z = R();
			s += '<circle class="zd-star" cx="' + (cx + d * Math.cos(a)).toFixed(1) + '" cy="' + (cy + d * Math.sin(a)).toFixed(1) + '" r="' + (0.4 + z * 1.1).toFixed(2) + '" opacity="' + (0.35 + z * 0.6).toFixed(2) + '"/>';
		}
		return s;
	}
	function wallParts(ms, tz) {
		var d = new Date(ms + ZD.offsetAt(ms, tz) * 60000);
		return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), m: d.getUTCMinutes(), wd: d.getUTCDay() };
	}
	function nextChange(id, ms, step, max) {
		var a = ms, sa = ZD.signOf(ZD.lonOf(id, new Date(a))).i;
		for (var k = 0; k < max; k++) {
			var b = a + step;
			if (ZD.signOf(ZD.lonOf(id, new Date(b))).i !== sa) return ZD.signChange(id, a, b);
			a = b;
		}
		return null;
	}
	function inText(ms) {
		var m = Math.round(ms / 60000);
		if (m < 90) return m + " min";
		var h = Math.round(m / 60); if (h < 36) return h + " hours";
		var d = Math.round(h / 24); return d + " day" + (d === 1 ? "" : "s");
	}
	function signTag(sg) { return '<b style="color:' + EL_NIGHT[sg.element] + '">' + sg.glyph + " " + sg.name + "</b>"; }

	/* ---------- hero: the sky right now ---------- */
	var NOW_SIGN = null;
	function heroInit() {
		var st = root.querySelector(".zd-stars");
		if (st && !st.firstChild) {
			var R = rnd(7), h = "";
			for (var i = 0; i < 140; i++) { var z = R(); h += '<circle cx="' + (R() * 1200).toFixed(0) + '" cy="' + (R() * 400).toFixed(0) + '" r="' + (0.5 + z * 1.4).toFixed(2) + '" fill="#fff" opacity="' + (0.25 + z * 0.65).toFixed(2) + '"' + (i % 9 === 0 ? ' class="zd-tw" style="animation-delay:' + (R() * 4).toFixed(1) + 's"' : "") + "/>"; }
			st.innerHTML = '<svg viewBox="0 0 1200 400" preserveAspectRatio="xMidYMid slice">' + h + "</svg>";
		}
		var nowMs = Date.now(), w = wallParts(nowMs, LOCAL);
		var c = ZD.chart({ y: w.y, mo: w.mo, d: w.d, h: w.h, m: w.m, tz: LOCAL }), sun = c.by.sun, moon = c.by.moon, ph = c.phase;
		NOW_SIGN = sun.sign;
		$("zd-hero-t").innerHTML = "Sun in " + signTag(sun.sign) + ", Moon in " + signTag(moon.sign);
		$("zd-hero-d").textContent = new Date(nowMs).toLocaleString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) + " · " + LOCAL;
		var p = [], sc = nextChange("sun", nowMs, DAYMS, 40), mc = nextChange("moon", nowMs, 3600000, 80);
		p.push('<span class="zd-pill"><i aria-hidden="true">' + ph.emoji + "</i>" + ph.name + ", " + Math.round(ph.illum * 100) + "% lit</span>");
		if (sc) p.push('<span class="zd-pill"><i aria-hidden="true">☉</i>Sun enters ' + signTag(ZD.SIGNS[sc.to]) + " in " + inText(sc.at - nowMs) + " (" + new Date(sc.at).toLocaleDateString(undefined, { month: "short", day: "numeric" }) + ")</span>");
		if (mc) p.push('<span class="zd-pill"><i aria-hidden="true">☽</i>Moon enters ' + signTag(ZD.SIGNS[mc.to]) + " in " + inText(mc.at - nowMs) + "</span>");
		var rx = c.bodies.filter(function (b) { return b.retro; });
		if (rx.length) p.push('<span class="zd-pill"><i aria-hidden="true">℞</i>Retrograde: ' + rx.map(function (b) { return b.name; }).join(", ") + "</span>");
		p.push('<span class="zd-pill"><i aria-hidden="true">' + c.chinese.emoji + "</i>Year of the " + c.chinese.element + " " + c.chinese.animal + "</span>");
		$("zd-hero-pills").innerHTML = p.join("");
		$("zd-hero-orb").innerHTML = '<span style="--el:' + EL_NIGHT[sun.sign.element] + '">' + sun.sign.glyph + "</span><small>" + EL_ICON[sun.sign.element] + " " + sun.sign.element + " · " + sun.sign.mode + "</small>";
		$("zd-hero-bp").href = "/birthday-personality?m=" + w.mo + "&d=" + w.d;
		$("zd-hero-bp").textContent = "Born today? Read the " + BD.dateText(w.mo, w.d) + " personality";
		clearTimeout(heroInit._t); heroInit._t = setTimeout(heroInit, 60000);
	}
	var DAYMS = 86400000;

	/* ---------- examples ---------- */
	var EX = {
		einstein: { name: "Albert Einstein", d: [1879, 3, 14], t: "11:30", pl: "Ulm, Germany", ll: "48.4, 9.99", tz: "+00:40", why: "Born 11:30 local mean time in Ulm, the time on his birth record." },
		monroe: { name: "Marilyn Monroe", d: [1926, 6, 1], t: "09:30", pl: "Los Angeles, USA", ll: "34.05, -118.24", tz: "America/Los_Angeles", why: "Born 9:30 a.m. in Los Angeles, from her birth certificate." },
		elvis: { name: "Elvis Presley", d: [1935, 1, 8], t: "04:35", pl: "Tupelo, USA", ll: "34.26, -88.7", tz: "America/Chicago", why: "Born 4:35 a.m. in Tupelo, Mississippi, as published by astrologers from family records." },
		jobs: { name: "Steve Jobs", d: [1955, 2, 24], t: "19:15", pl: "San Francisco, USA", ll: "37.77, -122.42", tz: "America/Los_Angeles", why: "Born 7:15 p.m. in San Francisco, the published time." }
	};
	function localCity() {
		var c = null; ZD.CITIES.forEach(function (x) { if (!c && x.tz === LOCAL) c = x; });
		return c;
	}
	function setForm(dt, t, pl, ll, tz) {
		$("zd-date").value = dt.y ? BD.dateText(dt.mo, dt.d, dt.y) : BD.dateText(dt.mo, dt.d);
		$("zd-time").value = t || ""; $("zd-place").value = pl || ""; $("zd-ll").value = ll || ""; $("zd-tz").value = tz || "";
	}
	function example(id, auto) {
		var now = new Date(), w = wallParts(now.getTime(), LOCAL), e = EX[id];
		if (id === "now") {
			var city = localCity();
			setForm(w, BD.pad(w.h) + ":" + BD.pad(w.m), city ? city.name + ", " + city.country : "", city ? city.lat + ", " + city.lon : "", LOCAL);
			MODE = { label: "The sky right now", noUrl: true, note: "Worked out for this minute in your time zone (" + esc(LOCAL) + (city ? ", seen from " + esc(city.name) : "") + "). " + (auto ? "<b>Type your own birthday above to see yours</b>, or try an example." : "Press ▶ Play to watch it move.") };
		} else if (id === "noon") {
			setForm(w, "", "", "", LOCAL);
			MODE = { label: "Born today", noUrl: true, note: "Someone born today, with no birth time: the positions are for noon." };
		} else if (id === "random") {
			var R = Math.random, y = 1940 + Math.floor(R() * 71), mo = 1 + Math.floor(R() * 12), d = 1 + Math.floor(R() * ZD.daysIn(y, mo));
			setForm({ y: y, mo: mo, d: d }, "", "", "", "");
			MODE = { label: "A random birthday", note: "No time or place, so no rising sign. Press 🎲 again for another." };
		} else if (e) {
			setForm({ y: e.d[0], mo: e.d[1], d: e.d[2] }, e.t, e.pl, e.ll, e.tz);
			MODE = { label: e.name, note: esc(e.why) + " Birth times are as published; for fun." };
		} else return;
		$("zd-places").hidden = true;
		run(true);
		if (!auto) { var o = $("zd-out"); if (o.getBoundingClientRect().top > window.innerHeight * 0.6 || o.getBoundingClientRect().top < 0) o.scrollIntoView({ behavior: "smooth", block: "start" }); }
	}
	root.addEventListener("click", function (ev) { var b = ev.target.closest("[data-ex]"); if (b) example(b.getAttribute("data-ex")); });

	/* ---------- table, balance, wheel (also redrawn while the sky moves) ---------- */
	function drawSky(c) {
		var amb = {}; c.ambiguous.forEach(function (a) { amb[a.id] = a; });
		var t = "<thead><tr><th>Body</th><th>Sign</th><th>Degree</th>" + (c.asc !== undefined ? "<th>House</th>" : "") + "<th></th></tr></thead><tbody>";
		c.bodies.forEach(function (b) {
			t += '<tr><td><span class="zd-gl" style="--pc:' + (PCOL[b.id] || "") + '" aria-hidden="true">' + b.glyph + "</span> " + b.name + '</td><td><span class="zd-sgt zd-el-' + b.sign.element + '">' + b.sign.glyph + "</span> " + b.sign.name + (amb[b.id] && !c.timeKnown ? " *" : "") + "</td><td>" + ZD.degText(b.deg) + "</td>" +
				(c.asc !== undefined ? "<td>" + b.house + "</td>" : "") + "<td>" + (b.retro ? '<span class="zd-rx" title="Retrograde: moving backwards against the stars, seen from Earth">℞ retrograde</span>' : "") + "</td></tr>";
		});
		if (c.asc !== undefined) t += '<tr class="zd-angle"><td>Ascendant</td><td>' + c.ascSign.sign.glyph + " " + c.ascSign.sign.name + "</td><td>" + ZD.degText(c.ascSign.deg) + "</td><td>1</td><td></td></tr>" +
			'<tr class="zd-angle"><td>Midheaven (MC)</td><td>' + c.mcSign.sign.glyph + " " + c.mcSign.sign.name + "</td><td>" + ZD.degText(c.mcSign.deg) + "</td><td></td><td></td></tr>";
		$("zd-table").innerHTML = t + "</tbody>";
		var el = { Fire: 0, Earth: 0, Air: 0, Water: 0 }, md = { Cardinal: 0, Fixed: 0, Mutable: 0 }, n = c.bodies.length;
		c.bodies.forEach(function (b) { el[b.sign.element]++; md[b.sign.mode]++; });
		var top = Object.keys(el).sort(function (a, b) { return el[b] - el[a]; })[0];
		var C = 2 * Math.PI * 40, off = 0, ring = "";
		Object.keys(el).forEach(function (k) {
			if (!el[k]) return; var len = C * el[k] / n;
			ring += '<circle cx="60" cy="60" r="40" fill="none" stroke="' + EL_NIGHT[k] + '" stroke-width="18" stroke-dasharray="' + (len - 1.5).toFixed(2) + " " + (C - len + 1.5).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 60 60)"><title>' + k + ": " + el[k] + "</title></circle>";
			off += len;
		});
		var donut = '<svg class="zd-donut" viewBox="0 0 120 120" role="img" aria-label="Elements: ' + Object.keys(el).map(function (k) { return k + " " + el[k]; }).join(", ") + '"><circle cx="60" cy="60" r="40" class="zd-dhole"/>' + ring +
			'<text x="60" y="56" class="zd-dic">' + EL_ICON[top] + '</text><text x="60" y="76" class="zd-dtx">' + top + "</text></svg>";
		$("zd-balance").innerHTML = '<p class="zd-balt">Sun, Moon and planets by element and mode</p><div class="zd-balg">' + donut + '<div class="zd-ell">' +
			Object.keys(el).map(function (k) { return '<div class="zd-ele"><i style="background:' + EL_NIGHT[k] + '"></i><span>' + EL_ICON[k] + " " + k + "</span><b>" + el[k] + "</b></div>"; }).join("") + "</div></div>" +
			'<div class="zd-modes">' + Object.keys(md).map(function (k) { return '<div class="zd-mode" style="flex:' + Math.max(md[k], 0.0001) + '" title="' + k + ": " + md[k] + '"><span>' + k + " " + md[k] + "</span></div>"; }).join("") + "</div>";
		$("zd-wheel").innerHTML = wheel(c);
		$("zd-wheelnote").textContent = c.asc !== undefined ? "Ascendant on the left, " + (c.houseMode === "whole" ? "whole-sign" : "equal") + " houses numbered inside. Hover or tap a planet for its exact place." : "Without a birth time and place, the wheel starts at 0° Aries on the left and has no houses.";
	}

	/* ---------- move the sky ---------- */
	function shifted() {
		var c = CHART, ms = c.ms + SHIFT, w = wallParts(ms, c.tz), f = readForm();
		var o = { y: w.y, mo: w.mo, d: w.d, h: w.h, m: w.m, tz: c.tz, houses: f.houses };
		if (f.ll && c.asc !== undefined) { o.lat = f.ll.lat; o.lon = f.ll.lon; }
		return { c: ZD.chart(o), w: w };
	}
	function ttDraw() {
		if (!CHART) return;
		if (!SHIFT) { drawSky(CHART); $("zd-ttd").textContent = ""; $("zd-ttreset").hidden = true; return; }
		var r = shifted(), d = SHIFT / DAYMS, w = r.w;
		drawSky(r.c);
		var rel = Math.abs(d) >= 1 ? (Math.round(Math.abs(d) * 10) / 10) + " day" + (Math.abs(d) === 1 ? "" : "s") : Math.round(Math.abs(SHIFT) / 3600000) + " h";
		$("zd-ttd").textContent = BD.dateText(w.mo, w.d, w.y) + " " + CK.timeText({ h: w.h, m: w.m }, true) + " (" + rel + (SHIFT > 0 ? " later" : " earlier") + ")";
		$("zd-ttreset").hidden = false;
	}
	function ttStep(k) { SHIFT += k * +$("zd-step").value; ttDraw(); }
	function stopPlay() { if (PLAY) { clearInterval(PLAY); PLAY = null; } var b = $("zd-play"); if (b) { b.textContent = "▶ Play"; b.setAttribute("aria-pressed", "false"); } }
	$("zd-tt").addEventListener("click", function (ev) { var b = ev.target.closest("[data-tt]"); if (b) { stopPlay(); ttStep(+b.getAttribute("data-tt")); } });
	$("zd-play").addEventListener("click", function () {
		if (PLAY) { stopPlay(); return; }
		if (!CHART) return;
		this.textContent = "❚❚ Pause"; this.setAttribute("aria-pressed", "true");
		PLAY = setInterval(function () { if (document.hidden) return; ttStep(1); }, 160);
	});
	$("zd-ttreset").addEventListener("click", function () { stopPlay(); SHIFT = 0; ttDraw(); });
	if (window.MESPanel) MESPanel.add($("zd-sky"), { bar: $("zd-skybar"), title: "Chart wheel" });

	/* ---------- the 12 signs ---------- */
	var SEL = null;
	var EL_TXT = { Fire: "Fire signs are said to be energetic, bold and quick to act.", Earth: "Earth signs are said to be practical, steady and down to earth.", Air: "Air signs are said to live in ideas, talk and people.", Water: "Water signs are said to lead with feelings, intuition and care." };
	var MD_TXT = { Cardinal: "Cardinal signs start each season, so they are said to start things.", Fixed: "Fixed signs sit in the middle of a season, so they are said to keep things going.", Mutable: "Mutable signs end a season, so they are said to adapt and change." };
	function chartSign() { return CHART ? CHART.by.sun.sign : (ME ? ZD.sunSignByDay(ME.mo, ME.d) : null); }
	function renderSigns() {
		var mine = chartSign(), now = NOW_SIGN || ZD.sunSignByDay(TODAY.mo, TODAY.d);
		if (SEL === null || renderSigns._last !== (mine ? mine.i : -1)) SEL = mine ? mine.i : now.i;
		renderSigns._last = mine ? mine.i : -1;
		$("zd-signs").innerHTML = ZD.SIGNS.map(function (sg) {
			var b = (sg.i === now.i ? '<i class="zd-dot zd-dot--now" title="The Sun is in ' + sg.name + ' today"></i>' : "") + (mine && sg.i === mine.i ? '<i class="zd-dot zd-dot--you" title="Sun sign of the chart above"></i>' : "");
			return '<button type="button" class="zd-sc' + (sg.i === SEL ? " zd-sc--on" : "") + '" data-sign="' + sg.i + '" aria-pressed="' + (sg.i === SEL) + '" style="--el:' + EL_NIGHT[sg.element] + '">' +
				'<span class="zd-scb">' + b + '</span><span class="zd-scg" aria-hidden="true">' + sg.glyph + '</span><span class="zd-scn">' + sg.name + '</span><span class="zd-scd">' + sg.dates + "</span></button>";
		}).join("");
		renderSignDetail();
	}
	function renderSignDetail() {
		var sg = ZD.SIGNS[SEL], box = $("zd-signd"), mine = chartSign(), opp = ZD.SIGNS[(SEL + 6) % 12];
		var same = ZD.SIGNS.filter(function (x) { return x.element === sg.element && x.i !== sg.i; });
		var first = ZD.signDays(SEL)[0], mo = first[0], d = first[1];
		var tag = (mine && mine.i === SEL ? '<span class="zd-tag zd-tag--you">Sun sign of the chart above</span>' : "") + ((NOW_SIGN && NOW_SIGN.i === SEL) ? '<span class="zd-tag zd-tag--now">The Sun is here today</span>' : "");
		box.style.setProperty("--el", EL_NIGHT[sg.element]);
		box.innerHTML = '<div class="zd-sdh"><span class="zd-sdg" aria-hidden="true">' + sg.glyph + '</span><div><h3>' + sg.name + " " + tag + '</h3><p class="zd-sdd">' + sg.dates + " most years · " + EL_ICON[sg.element] + " " + sg.element + " · " + sg.mode + " · ruled by " + esc(sg.ruler) + "</p></div></div>" +
			'<p class="zd-sdt">As astrology tells it, ' + sg.name + " is <b>" + esc(sg.traits) + "</b>. " + EL_TXT[sg.element] + " " + MD_TXT[sg.mode] + "</p>" +
			'<p class="zd-sdx">Same element: ' + same.map(function (x) { return '<button type="button" class="zd-lnk" data-sign="' + x.i + '">' + x.glyph + " " + x.name + "</button>"; }).join(", ") +
			' · Opposite sign: <button type="button" class="zd-lnk" data-sign="' + opp.i + '">' + opp.glyph + " " + opp.name + "</button></p>" +
			'<div class="zd-sdf" id="zd-sdf"></div>' +
			'<p class="zd-sdl"><a href="/birthday-personality?m=' + mo + "&amp;d=" + d + '">🔮 Birthday personality for ' + BD.dateText(mo, d) + '</a> <a href="/birthday?d=' + BD.pad(mo) + "-" + BD.pad(d) + '">🎂 Famous people born ' + BD.dateText(mo, d) + "</a></p>";
		var want = SEL; box.dataset.want = want;
		L.range(ZD.signDays(SEL)).then(function (r) {
			if (+box.dataset.want !== want) return;
			var ppl = BD.sortBy(r.filter(function (p) { return ZD.sunSignByDay(p.mo, p.d).i === want; }), "fame").slice(0, 8);
			$("zd-sdf").innerHTML = ppl.length ? '<p class="zd-sdfh">Famous ' + sg.name + (sg.name.slice(-1) === "s" ? "" : "s") + ":</p>" + ppl.map(function (p) { return personLink(p) + ' <span>' + esc(BD.dateText(p.mo, p.d, p.y)) + "</span>"; }).join(" · ") : "";
		}).catch(function () {});
	}
	$("zd-signs").addEventListener("click", function (ev) { var b = ev.target.closest("[data-sign]"); if (!b) return; SEL = +b.getAttribute("data-sign"); renderSigns(); });
	$("zd-signd").addEventListener("click", function (ev) { var b = ev.target.closest("[data-sign]"); if (!b) return; SEL = +b.getAttribute("data-sign"); renderSigns(); var t = $("zd-signs"); if (t.getBoundingClientRect().top < 0) t.scrollIntoView({ behavior: "smooth", block: "start" }); });
	$("zd-signs").addEventListener("keydown", function (ev) {
		var k = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 1, ArrowUp: -1 }[ev.key]; if (!k || !ev.target.closest("[data-sign]")) return;
		ev.preventDefault(); SEL = (SEL + k + 12) % 12; renderSigns(); var b = $("zd-signs").querySelector('[data-sign="' + SEL + '"]'); if (b) b.focus();
	});

	/* ---------- links for the date shown ---------- */
	function renderMore() {
		var p = ME || TODAY;
		$("zd-m-bp").href = "/birthday-personality?m=" + p.mo + "&d=" + p.d + (p.y ? "&y=" + p.y : "");
		$("zd-m-bd").href = "/birthday?d=" + (p.y ? BD.iso(p) : BD.pad(p.mo) + "-" + BD.pad(p.d));
		$("zd-m-cal").href = p.y ? "/calendar?y=" + p.y + "&m=" + p.mo + "&d=" + p.d : "/calendar";
	}

	$("zd-copy").addEventListener("click", function () {
		var u = location.href;
		(navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { toast("Link copied (it contains the birth details you typed)"); }, function () { prompt("Copy this link:", u); });
	});

	/* ---------- start ---------- */
	var Q = new URLSearchParams(location.search);
	if (Q.get("d")) { var dt = ZD.parseDate(Q.get("d")); if (dt) $("zd-date").value = dt.y ? BD.dateText(dt.mo, dt.d, dt.y) : BD.dateText(dt.mo, dt.d); }
	var tq = ZD.parseTime(Q.get("t") || ""); if (tq) $("zd-time").value = BD.pad(tq.h) + ":" + BD.pad(tq.m);
	if (Q.get("tz") && ZD.validZone(Q.get("tz"))) $("zd-tz").value = Q.get("tz");
	if (Q.get("ll") && ZD.parseLatLon(Q.get("ll"))) $("zd-ll").value = Q.get("ll").replace(",", ", ");
	if (Q.get("pl")) $("zd-place").value = Q.get("pl").slice(0, 60);
	if (Q.get("h") === "equal") $("zd-houses").value = "equal";
	var pId = /^[QX][\w-]{1,60}$/.test(Q.get("p") || "") ? Q.get("p") : null;
	function start() { heroInit(); if ($("zd-date").value) run(); else example("now", true); }
	if (pId) {
		L.index().then(function (idx) { var r = idx.filter(function (x) { return x[0] === pId; })[0]; return r ? pickCmp(r[0], r[2]) : null; }).then(start, start);
	} else start();
})();
