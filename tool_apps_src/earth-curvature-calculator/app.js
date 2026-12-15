/* MES Earth Curvature Calculator -- mes.fm/earth-curvature-calculator (page code; the maths is MESCurve in lib.js).
 * Simple / Advanced mode, log sliders beside every box, a side view with draggable eye / object / top, the "flat vs globe" view
 * (angles at your eye), a hidden-height chart with a draggable distance line and a table with log-scale bars.
 * The SVGs are drawn at their real pixel width (redrawn on resize), so text stays readable on phones.
 * Settings and the last numbers: localStorage mes-earth-curvature:v1. Share links: ?d=22km&h=1.7m&t=100m&k=0.13&m=a&R=6378137.
 */
(function () {
	"use strict";
	var C = window.MESCurve, U = C.U, DEG = C.DEG;
	var $ = function (id) { return document.getElementById(id); };
	var NS = "http://www.w3.org/2000/svg";
	var KEY = "mes-earth-curvature:v1";
	var DEF = { mode: "simple", advOpen: true, du: "km", hu: "m", d: 22, h: 1.7, t: 100, k: 0, R: C.R_MEAN, flat: false, cdrop: true };
	var S = {};
	var root = $("ec");
	var last = null;        // last solve()
	var drag = null;        // frozen mapping while a handle is dragged

	function load() {
		var s = {};
		try { s = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) {}
		for (var k in DEF) S[k] = (k in s) ? s[k] : DEF[k];
		var q = C.fromQuery(location.search);
		if (Object.keys(q).length) {
			if (q.du) S.du = q.du; if (q.hu) S.hu = q.hu;
			if (q.d !== undefined) S.d = q.d; if (q.h !== undefined) S.h = q.h;
			S.t = q.t !== undefined ? q.t : 0;
			S.k = q.k !== undefined ? q.k : 0;
			if (q.adv) S.mode = "adv";
			if (q.R) S.R = q.R;
		}
		if (S.du !== "km" && S.du !== "mi") S.du = "km";
		if (S.hu !== "m" && S.hu !== "ft") S.hu = "m";
	}
	var saveT;
	function save() { clearTimeout(saveT); saveT = setTimeout(function () { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }, 300); }

	/* ---------- helpers ---------- */
	function sys() { return S.hu === "ft" ? "imperial" : "metric"; }
	function L(m) { return C.fmtLen(m, sys()); }
	function L1(m) { return C.fmtOne(m, sys()); }
	function L2(m) { return m > 0 && isFinite(m) ? "= " + C.fmtOne(m, sys() === "metric" ? "imperial" : "metric") + ". " : ""; }
	function dTxt(m) { return C.fmtNum(m / U[S.du]) + " " + (S.du === "km" ? "km" : "mi"); }
	function num(s) { var v = parseFloat(String(s).replace(/,/g, "").replace("−", "-")); return isNaN(v) ? NaN : v; }
	function kNow() { return +S.k || 0; }
	function el(tag, attrs, parent, text) {
		var e = document.createElementNS(NS, tag);
		for (var a in attrs) if (attrs[a] !== undefined && attrs[a] !== null) e.setAttribute(a, attrs[a]);
		if (text !== undefined) e.textContent = text;
		if (parent) parent.appendChild(e);
		return e;
	}
	function cssv(name) { return getComputedStyle(root).getPropertyValue(name).trim() || "#888"; }
	function niceStep(span, n) {
		var raw = span / (n || 5), p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
		return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
	}
	function svgSize(svg, ratio, minH) {
		var w = Math.max(300, Math.round(svg.clientWidth || svg.parentNode.clientWidth || 800));
		var h = Math.max(minH || 0, Math.round(w * ratio));
		svg.setAttribute("viewBox", "0 0 " + w + " " + h);
		while (svg.firstChild) svg.removeChild(svg.firstChild);
		return { w: w, h: h };
	}
	function svgPoint(svg, ev) {
		var r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
		return { x: (ev.clientX - r.left) * vb.width / r.width, y: (ev.clientY - r.top) * vb.height / r.height };
	}

	/* ---------- sliders (log scales) ---------- */
	var SL = {
		d: { box: "ec-d", sl: "ec-ds", lo: 0.1, hi: function () { return S.du === "km" ? 1000 : 600; }, zero: true },
		h: { box: "ec-h", sl: "ec-hs", lo: function () { return S.hu === "m" ? 0.1 : 0.3; }, hi: function () { return S.hu === "m" ? 12000 : 40000; }, zero: true },
		t: { box: "ec-t", sl: "ec-ts", lo: function () { return S.hu === "m" ? 0.1 : 0.3; }, hi: function () { return S.hu === "m" ? 9000 : 30000; }, zero: true }
	};
	function f(v) { return typeof v === "function" ? v() : v; }
	function syncSlider(k) {
		var c = SL[k];
		$(c.sl).value = C.posFromLog(S[k], f(c.lo), f(c.hi), 1000, c.zero);
	}
	function setBox(k) { $(SL[k].box).value = String(S[k]); }
	function syncAll() {
		["d", "h", "t"].forEach(function (k) { setBox(k); syncSlider(k); });
		$("ec-k").value = String(S.k); $("ec-kr").value = S.k;
		$("ec-d-unit").textContent = S.du === "km" ? "km" : "mi";
		Array.prototype.forEach.call(root.querySelectorAll(".ec-hu"), function (s) { s.textContent = S.hu; });
		$("ec-ds-hi").textContent = (S.du === "km" ? "1,000 km" : "600 mi");
		$("ec-hs-hi").textContent = S.hu === "m" ? "12,000 m" : "40,000 ft";
		$("ec-ts-hi").textContent = S.hu === "m" ? "9,000 m" : "30,000 ft";
		segSet("ec-du", S.du); segSet("ec-hu", S.hu);
		$("ec-rad").value = String(S.R);
		if ($("ec-rad").value !== String(S.R)) { S.R = C.R_MEAN; $("ec-rad").value = String(S.R); }
		$("ec-flat").checked = !!S.flat; $("ec-cdrop").checked = S.cdrop !== false;
	}
	function segSet(id, v) {
		Array.prototype.forEach.call($(id).querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-u") === v ? "true" : "false"); });
	}

	/* ---------- mode ---------- */
	function setMode(m) {
		S.mode = m === "adv" ? "adv" : "simple";
		Array.prototype.forEach.call($("ec-mode").querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-m") === S.mode ? "true" : "false"); });
		var adv = S.mode === "adv";
		$("ec-adv").hidden = !adv;
		$("ec-simref").hidden = adv;
		$("ec-advbody").hidden = !S.advOpen;
		$("ec-advtog").textContent = S.advOpen ? "Hide" : "Show";
		$("ec-advtog").setAttribute("aria-expanded", S.advOpen ? "true" : "false");
		buildTiles();
	}
	function refLabel() {
		var k = kNow();
		$("ec-ref").checked = k !== 0;
		$("ec-simref").querySelector("span").textContent = "Include normal light bending in the air (refraction, k = " + (k !== 0 ? k : C.K_STD) + ")";
	}

	/* ---------- result tiles ---------- */
	var TILES = {
		simple: [["drop", "Curvature drop", true], ["horizon", "Your horizon"], ["hidden", "Hidden behind the curve"], ["visible", "You still see"]],
		adv: [["drop", "Curvature drop", true], ["horizon", "Your horizon"], ["hidden", "Hidden behind the curve"], ["visible", "You still see"],
			["dip", "Horizon dip"], ["top", "Top of the object"], ["size", "Angular size"], ["need", "Eye height to see the base"],
			["tilt", "Object leans back"], ["sight", "Straight-line distance"], ["re", "Effective Earth radius"]]
	};
	function buildTiles() {
		var box = $("ec-stats"), list = TILES[S.mode], html = "";
		list.forEach(function (t) {
			html += '<div class="tu-stat' + (t[2] ? " tu-stat--hero" : "") + '" data-t="' + t[0] + '"><div class="tu-stat__label">' + t[1] +
				'</div><div class="tu-stat__value">—</div><div class="tu-stat__sub"></div></div>';
		});
		box.innerHTML = html;
		update();
	}
	function tile(key, val, sub) {
		var t = $("ec-stats").querySelector('[data-t="' + key + '"]');
		if (!t) return;
		t.querySelector(".tu-stat__value").textContent = val;
		t.querySelector(".tu-stat__sub").textContent = sub || "";
	}

	/* ---------- solving ---------- */
	function inputs() {
		return { d: Math.max(0, S.d) * U[S.du], h: Math.max(0, S.h) * U[S.hu], t: Math.max(0, S.t) * U[S.hu], R: S.R, k: kNow() };
	}
	var raf = 0;
	function update() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; render(); }); }
	function render() {
		var o = inputs(), r = C.solve(o);
		last = r;
		var hu = S.hu, k = kNow();
		tile("drop", L1(r.drop), r.d > 0 ? L2(r.drop) + (r.d < 32000 ? "≈ " + C.fmtNum(Math.pow(r.d / 1609.344, 2) * 8) + " inches by the “8 inches × miles²” rule." : "The ground falls this far below a level line from your feet.") : "Enter a distance.");
		tile("horizon", r.h > 0 ? dTxt(r.horizon) : "—", r.h > 0 ? "≈ " + C.fmtNum(r.horizon / (S.du === "km" ? 1609.344 : 1000)) + (S.du === "km" ? " mi" : " km") + " from " + C.fmtNum(S.h) + " " + hu + " up" + (k ? " (with refraction)" : "") + "." : "Enter your eye height.");
		if (r.hidden === 0) tile("hidden", "Nothing", r.d <= r.horizon ? "The object stands before your horizon." : "");
		else tile("hidden", L1(r.hidden), r.hidden === Infinity ? "" : L2(r.hidden) + "Below your line of sight to the horizon.");
		if (r.t > 0) tile("visible", r.visible > 0 ? L1(r.visible) : "None of it", r.visible > 0 ? Math.round(r.visibleFrac * 100) + "% of the " + L1(r.t) + " object (the top part)." : "The whole " + L1(r.t) + " object is below your horizon.");
		else tile("visible", "—", "Add an object height to see how much shows.");
		if (S.mode === "adv") {
			tile("dip", C.fmtAng(-r.dip), r.h > 0 ? C.fmtDms(-r.dip) + " below eye level." : "At ground level the horizon is at eye level.");
			tile("top", r.t > 0 ? C.fmtAng(r.g.top) : "—", r.t > 0 ? "Globe; on a flat plane " + C.fmtAng(r.f.top) + ". Looks " + C.fmtAng(Math.abs(r.lowered)).replace("+", "") + " lower on the globe." : "");
			tile("size", r.t > 0 ? (r.g.visSize > 0 ? C.fmtAng(r.g.visSize).replace("+", "") : "None shows") : "—", r.t > 0 ? (r.g.visSize > 0 ? "of it shows on the globe; " : "on the globe; ") + C.fmtAng(r.f.size).replace("+", "") + " tall on a flat plane." : "");
			tile("need", r.needH === Infinity ? "—" : L1(r.needH), "to see the very bottom of the object" + (k ? " (with refraction)." : "."));
			tile("tilt", C.fmtAng(r.tilt).replace("+", ""), "The object stands upright on its own ground, which is turned away from you by this much.");
			tile("sight", dTxt(r.sight), "straight through the air from your eye to the object's base.");
			tile("re", C.fmtNum(r.Re / 1000) + " km", k ? "R ÷ (1 − k): light curving with k = " + k + " acts like a bigger Earth." : "No refraction: the real radius.");
		}
		var Re = r.Re;
		Array.prototype.forEach.call($("ec-kchips").querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", +b.getAttribute("data-k") === k ? "true" : "false"); });
		$("ec-kinfo").textContent = "Light curves " + (k >= 0 ? Math.round(k * 100) + "% as much as the Earth" : "upwards (" + Math.round(-k * 100) + "% of the Earth's curve)") + "; the Earth acts like a ball of radius " + C.fmtNum(Re / 1000) + " km.";
		refLabel();
		drawSide(); drawView(); drawChart(); renderTable();
		save();
	}

	/* ---------- side view ---------- */
	function drawSide() {
		var svg = $("ec-svg"), r = last;
		var sz = svgSize(svg, 0.42, 230), W = sz.w, H = sz.h;
		var ml = 54, mr = 26, mt = 26, mb = 30, pw = W - ml - mr, ph = H - mt - mb;
		var R = r.R, k = r.k, h = r.h, d = r.d, t = r.t;
		var sh = h > 0 ? Math.sqrt(2 * h * R / (1 - Math.min(k, 0.999))) : 0;
		var a = Math.sqrt(Math.max(0, 2 * (1 - k) * h / R));
		function g(s) { return -s * s / (2 * R); }
		function ray(s) { return h - a * s - k * s * s / (2 * R); }
		var m = drag && drag.side ? drag.side : null;
		if (!m) {
			var xmax = Math.max(d * 1.18, sh * 1.3, 100);
			var yhi = Math.max(h, t > 0 ? g(d) + t : 0, S.flat ? t : 0, 0);
			var ylo = Math.min(g(xmax), 0);
			var span = Math.max(yhi - ylo, 0.5);
			m = { xmax: xmax, ylo: ylo - span * 0.06, yhi: yhi + span * 0.12 };
		}
		var X = function (s) { return ml + s / m.xmax * pw; };
		var Y = function (y) { return mt + (m.yhi - y) / (m.yhi - m.ylo) * ph; };
		svg._map = { X: X, Y: Y, m: m, ml: ml, pw: pw, mt: mt, ph: ph, g: g };
		el("rect", { x: 0, y: 0, width: W, height: H, fill: cssv("--ec-sky") }, svg);
		// ground
		var pts = [], n = 90;
		for (var i = 0; i <= n; i++) { var s = m.xmax * i / n; pts.push(X(s).toFixed(1) + "," + Y(g(s)).toFixed(1)); }
		el("polygon", { points: pts.join(" ") + " " + X(m.xmax) + "," + H + " " + X(0) + "," + H + " " + (ml - 30) + "," + H + " " + (ml - 30) + "," + Y(0), fill: cssv("--ec-groundf") }, svg);
		el("polyline", { points: (ml - 30) + "," + Y(0) + " " + pts.join(" "), fill: "none", stroke: cssv("--ec-ground"), "stroke-width": 2.5 }, svg);
		// level line from the feet (= flat ground)
		el("line", { x1: ml - 30, y1: Y(0), x2: W - 4, y2: Y(0), stroke: S.flat ? cssv("--ec-flat") : cssv("--ec-mut"), "stroke-width": S.flat ? 2 : 1, "stroke-dasharray": "6 5", opacity: S.flat ? 1 : 0.7 }, svg);
		el("text", { x: ml + Math.max(60, (X(d) - ml) * 0.55), y: Y(0) - 6, "text-anchor": "middle", fill: S.flat ? cssv("--ec-flat") : cssv("--ec-mut"), "font-size": 12 }, svg, S.flat ? "flat ground" : "level line from your feet");
		// eye-level line
		el("line", { x1: X(0), y1: Y(h), x2: W - 4, y2: Y(h), stroke: cssv("--ec-eye"), "stroke-width": 1, "stroke-dasharray": "2 4", opacity: 0.7 }, svg);
		// line of sight to the horizon and beyond
		var rp = [];
		for (var j = 0; j <= n; j++) { var s2 = m.xmax * j / n; rp.push(X(s2).toFixed(1) + "," + Y(ray(s2)).toFixed(1)); }
		el("polyline", { points: rp.join(" "), fill: "none", stroke: cssv("--ec-sight"), "stroke-width": 2.5, "stroke-dasharray": "9 6" }, svg);
		if (h > 0 && sh < m.xmax) {
			el("circle", { cx: X(sh), cy: Y(g(sh)), r: 4, fill: cssv("--ec-sight") }, svg);
			var hx = X(sh), anc = hx > W * 0.75 ? "end" : "middle";
			el("text", { x: hx, y: Y(g(sh)) + 18, "text-anchor": anc, fill: cssv("--ec-txt"), "font-size": 12 }, svg, "horizon " + dTxt(r.horizon));
		}
		// flat object (ghost)
		if (S.flat && t > 0) {
			el("rect", { x: X(d) + 8, y: Y(t), width: 7, height: Math.max(1, Y(0) - Y(t)), fill: "none", stroke: cssv("--ec-flat"), "stroke-width": 1.5, "stroke-dasharray": "4 3" }, svg);
		}
		// drop bracket
		if (d > 0) {
			var bx = X(d) - 12;
			el("line", { x1: bx, y1: Y(0), x2: bx, y2: Y(g(d)), stroke: cssv("--ec-mut"), "stroke-width": 1.2 }, svg);
			el("line", { x1: bx - 4, y1: Y(0), x2: bx + 4, y2: Y(0), stroke: cssv("--ec-mut"), "stroke-width": 1.2 }, svg);
			el("line", { x1: bx - 4, y1: Y(g(d)), x2: bx + 4, y2: Y(g(d)), stroke: cssv("--ec-mut"), "stroke-width": 1.2 }, svg);
			var dy = (Y(0) + Y(g(d))) / 2;
			if (Math.abs(Y(g(d)) - Y(0)) > 14) el("text", { x: bx - 6, y: dy + 4, "text-anchor": "end", fill: cssv("--ec-txt"), "font-size": 12 }, svg, "drop " + L1(r.drop));
		}
		// object: hidden part then visible part
		var gb = g(d), rd = ray(d), cut = Math.min(Math.max(rd, gb), gb + t);
		var ox = X(d), ow = Math.max(6, Math.min(16, pw * 0.02));
		if (t > 0) {
			if (cut > gb) el("rect", { x: ox - ow / 2, y: Y(cut), width: ow, height: Math.max(1, Y(gb) - Y(cut)), fill: cssv("--ec-hid"), opacity: 0.85 }, svg);
			if (gb + t > cut) el("rect", { x: ox - ow / 2, y: Y(gb + t), width: ow, height: Math.max(1, Y(cut) - Y(gb + t)), fill: cssv("--ec-obj") }, svg);
			if (r.hidden > 0 && Y(gb) - Y(cut) > 14) {
				var htx = "hidden " + L1(Math.min(r.hidden, t)), right = ox + ow / 2 + 6 + htx.length * 6.6 < W;
				el("text", { x: right ? ox + ow / 2 + 6 : ox - ow / 2 - 6, y: (Y(gb) + Y(cut)) / 2 + 4, "text-anchor": right ? "start" : "end", fill: cssv("--ec-hid"), "font-size": 12, "font-weight": 700 }, svg, htx);
			}
		}
		// eye pole
		el("line", { x1: X(0), y1: Y(0), x2: X(0), y2: Y(h), stroke: cssv("--ec-eye"), "stroke-width": 2 }, svg);
		el("text", { x: X(0) - 10, y: Y(h) + 4, "text-anchor": "end", fill: cssv("--ec-eye"), "font-size": 13, "font-weight": 700 }, svg, "you");
		// handles
		handle(svg, "eye", X(0), Y(h), cssv("--ec-eye"), "Your eye height: drag up or down");
		handle(svg, "obj", ox, Y(gb), cssv("--ec-obj"), "Distance: drag left or right");
		var ty = Y(gb + t); if (Y(gb) - ty < 16) ty = Y(gb) - 16;
		handle(svg, "top", ox, ty, cssv("--ec-top"), "Object height: drag up or down");
		// scale note
		var ex = (ph / (m.yhi - m.ylo)) / (pw / m.xmax);
		$("ec-svgnote").textContent = ex > 1.5 ? "Heights are drawn " + C.fmtNum(ex, 2) + "× taller than distances, so you can see them; the numbers above are exact." : "Drawn to scale.";
	}
	function handle(svg, id, x, y, col, label) {
		var gEl = el("g", { class: "ec-handle", "data-h": id, tabindex: 0, role: "slider", "aria-label": label }, svg);
		el("circle", { cx: x, cy: y, r: 16, fill: "transparent" }, gEl);
		el("circle", { class: "ec-hring", cx: x, cy: y, r: 8, fill: col, stroke: cssv("--ec-card"), "stroke-width": 2.5 }, gEl);
	}
	function sideDown(ev) {
		var hEl = ev.target.closest && ev.target.closest(".ec-handle");
		if (!hEl) return;
		ev.preventDefault();
		var svg = $("ec-svg"), mp = svg._map;
		drag = { side: mp.m, which: hEl.getAttribute("data-h"), id: ev.pointerId };
		try { svg.setPointerCapture(ev.pointerId); } catch (e) {}
	}
	function sideMove(ev) {
		if (!drag || !drag.side || ev.pointerId !== drag.id) return;
		var svg = $("ec-svg"), mp = svg._map, p = svgPoint(svg, ev);
		var s = (p.x - mp.ml) / mp.pw * mp.m.xmax;
		var y = mp.m.yhi - (p.y - mp.mt) / mp.ph * (mp.m.yhi - mp.m.ylo);
		if (drag.which === "eye") S.h = C.niceRound(Math.max(0, y) / U[S.hu]);
		else if (drag.which === "obj") S.d = C.niceRound(Math.max(0, s) / U[S.du]);
		else if (drag.which === "top") S.t = C.niceRound(Math.max(0, y - mp.g(last.d)) / U[S.hu]);
		syncAll(); update();
	}
	function sideUp(ev) { if (drag && drag.side) { drag = null; update(); } }
	function sideKey(ev) {
		var hEl = ev.target.closest && ev.target.closest(".ec-handle");
		if (!hEl) return;
		var w = hEl.getAttribute("data-h"), up = ev.key === "ArrowUp" || ev.key === "ArrowRight", dn = ev.key === "ArrowDown" || ev.key === "ArrowLeft";
		if (!up && !dn) return;
		ev.preventDefault();
		var key = w === "eye" ? "h" : w === "obj" ? "d" : "t", f0 = ev.shiftKey ? 1.25 : 1.05;
		var v = S[key] || 0;
		v = up ? (v ? v * f0 : 0.5) : v / f0;
		S[key] = C.niceRound(v < 0.05 ? 0 : v);
		syncAll(); render();
		var again = $("ec-svg").querySelector('.ec-handle[data-h="' + w + '"]'); if (again) again.focus();
	}

	function wrap(text, max) {
		var out = [], cur = "";
		text.split(" ").forEach(function (w) { if (cur && (cur + " " + w).length > max) { out.push(cur); cur = w; } else cur = cur ? cur + " " + w : w; });
		if (cur) out.push(cur);
		return out;
	}
	/* ---------- flat vs globe view ---------- */
	function drawView() {
		var svg = $("ec-view"), r = last;
		var narrow = (svg.clientWidth || 800) < 520;
		var sz = svgSize(svg, narrow ? 0.95 : 0.5, 300), W = sz.w, H = sz.h;
		var gap = 10, top = narrow ? 92 : 58, bot = 10, pw = (W - gap) / 2, ph = H - top - bot;
		var vals = [0, r.g.horizon];
		if (r.t > 0) vals.push(r.f.top, r.f.base, r.g.top, Math.max(r.g.base, r.g.horizon - Math.abs(r.g.horizon) * 0.5));
		else vals.push(r.f.base * 0.0 + Math.min(r.g.horizon * 2, -1e-5));
		var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
		var span = Math.max(hi - lo, 2e-5);
		lo -= span * 0.18; hi += span * 0.22;
		var Y = function (a) { return top + (hi - a) / (hi - lo) * ph; };
		var Re = r.Re, h = r.h;
		var red = cssv("--ec-red"), yel = cssv("--ec-yel");
		function panel(x0, flat) {
			var clip = "ecv" + (flat ? "f" : "g");
			var defs = el("defs", {}, svg), cp = el("clipPath", { id: clip }, defs);
			el("rect", { x: x0, y: top, width: pw, height: ph, rx: 8 }, cp);
			var gg = el("g", { "clip-path": "url(#" + clip + ")" }, svg);
			var hz = flat ? 0 : r.g.horizon, hy = Y(hz);
			el("rect", { x: x0, y: top, width: pw, height: ph, fill: cssv("--ec-sky") }, gg);
			function ground() {
				el("rect", { x: x0, y: hy, width: pw, height: Math.max(0, top + ph - hy), fill: flat ? cssv("--ec-groundf") : cssv("--ec-sea") }, gg);
				if (h > 0) {   // lines on the ground at 1, 2, 4, 8... times your height away: they bunch up towards the horizon
					for (var x = h * 0.5; x < (flat ? h * 4e5 : r.horizon); x *= 1.6) {
						var a = flat ? C.elevFlat(x, 0, h) : C.elevGlobe(x, 0, h, Re), y = Y(a);
						if (y > top + ph) continue;
						if (y - hy < 1.5) break;
						el("line", { x1: x0, y1: y, x2: x0 + pw, y2: y, stroke: flat ? cssv("--ec-ground") : cssv("--ec-sea2"), "stroke-width": 1, opacity: 0.55 }, gg);
					}
				}
				el("line", { x1: x0, y1: hy, x2: x0 + pw, y2: hy, stroke: flat ? cssv("--ec-ground") : cssv("--ec-sight"), "stroke-width": 1.5 }, gg);
			}
			function target() {
				if (!(r.t > 0)) return;
				var cx = x0 + pw / 2, w = Math.max(22, Math.min(46, pw * 0.13));
				for (var i = 0; i < 10; i++) {
					var z0 = r.t * i / 10, z1 = r.t * (i + 1) / 10;
					var a0 = flat ? C.elevFlat(r.d, z0, h) : C.elevGlobe(r.d, z0, h, Re);
					var a1 = flat ? C.elevFlat(r.d, z1, h) : C.elevGlobe(r.d, z1, h, Re);
					el("rect", { x: cx - w / 2, y: Y(a1), width: w, height: Math.max(0.6, Y(a0) - Y(a1)), fill: i % 2 ? yel : red }, gg);
				}
			}
			if (flat) { ground(); target(); } else { target(); ground(); }
			// eye level
			el("line", { x1: x0, y1: Y(0), x2: x0 + pw, y2: Y(0), stroke: cssv("--ec-eye"), "stroke-width": 1.2, "stroke-dasharray": "5 4" }, gg);
			el("text", { x: x0 + 6, y: Y(0) - 5, fill: cssv("--ec-eye"), "font-size": 11, "font-weight": 700 }, gg, "eye level");
			if (!flat && Math.abs(Y(0) - hy) > 13) el("text", { x: x0 + 6, y: hy + 14, fill: cssv("--ec-txt"), "font-size": 11 }, gg, "horizon " + C.fmtAng(hz));
			if (r.t > 0 && (flat || r.visible > 0)) {
				var ta = flat ? r.f.top : r.g.top, cx2 = x0 + pw / 2 + Math.max(22, Math.min(46, pw * 0.13)) / 2 + 4;
				el("text", { x: Math.min(cx2, x0 + pw - 4), y: Y(ta) + 4, "text-anchor": cx2 > x0 + pw - 60 ? "end" : "start", fill: cssv("--ec-txt"), "font-size": 11 }, gg, C.fmtAng(ta));
			}
			el("rect", { x: x0, y: top, width: pw, height: ph, rx: 8, fill: "none", stroke: cssv("--ec-bd") }, svg);
			// heading
			var f12 = narrow ? 11 : 12.5;
			el("text", { x: x0 + 2, y: 16, fill: flat ? cssv("--ec-flat") : cssv("--ec-sight"), "font-size": narrow ? 13 : 15, "font-weight": 700 }, svg, flat ? "Flat plane" : "Globe" + (r.k ? " (k = " + r.k + ")" : ""));
			var l1, l2;
			if (!(r.t > 0)) { l1 = flat ? "Horizon at eye level" : "Horizon " + C.fmtAng(r.g.horizon); l2 = "Add an object height"; }
			else if (flat) { l1 = "Shows all " + L1(r.t); l2 = "Size " + C.fmtAng(r.f.size).replace("+", "") + ", top " + C.fmtAng(r.f.top); }
			else { l1 = r.visible > 0 ? "Shows " + L1(r.visible) + ", hidden " + L1(Math.min(r.hidden, r.t)) : "All of it hidden"; l2 = r.visible > 0 ? "Size " + C.fmtAng(r.g.visSize).replace("+", "") + ", top " + C.fmtAng(r.g.top) : "Top " + C.fmtAng(r.g.top) + " is below the horizon"; }
			var ln = 0, maxc = Math.max(10, Math.floor(pw / (f12 * 0.56)));
			[[l1, "--ec-txt"], [l2, "--ec-mut"]].forEach(function (pr) {
				wrap(pr[0], maxc).forEach(function (tx) { ln++; el("text", { x: x0 + 2, y: 16 + ln * (f12 + 5) + 1, fill: cssv(pr[1]), "font-size": f12 }, svg, tx); });
			});
		}
		panel(0, true);
		panel(pw + gap, false);
	}

	/* ---------- chart ---------- */
	function chartRange() {
		var r = last, du = U[S.du];
		var x = Math.max(r.d * 2, r.horizon * 3, du);
		var st = niceStep(x / du, 5) * du;
		return Math.ceil(x / st) * st;
	}
	function drawChart() {
		var svg = $("ec-chart"), r = last;
		var sz = svgSize(svg, 0.4, 230), W = sz.w, H = sz.h;
		var ml = 62, mr = 16, mt = 16, mb = 38, pw = W - ml - mr, ph = H - mt - mb;
		var xmax = drag && drag.chart ? drag.chart : chartRange();
		var hu = U[S.hu], du = U[S.du], showDrop = S.cdrop !== false, n = 120;
		var ymax = Math.max(C.hidden(xmax, r.h, r.Re), r.t * 1.15, showDrop ? C.drop(xmax, r.R) : 0, hu);
		if (!isFinite(ymax)) ymax = r.R;
		var ys = niceStep(ymax / hu, 5) * hu; ymax = Math.ceil(ymax / ys) * ys;
		var X = function (s) { return ml + s / xmax * pw; }, Y = function (v) { return mt + ph - Math.min(v, ymax * 1.05) / ymax * ph; };
		svg._map = { ml: ml, pw: pw, xmax: xmax };
		// grid + axes
		for (var yv = 0; yv <= ymax + 1e-9; yv += ys) {
			el("line", { x1: ml, y1: Y(yv), x2: ml + pw, y2: Y(yv), stroke: cssv("--ec-grid"), "stroke-width": 1 }, svg);
			el("text", { x: ml - 6, y: Y(yv) + 4, "text-anchor": "end", fill: cssv("--ec-mut"), "font-size": 11 }, svg, C.fmtNum(yv / hu) + " " + S.hu);
		}
		var xs = niceStep(xmax / du, 6) * du;
		for (var xv = 0; xv <= xmax + 1e-6; xv += xs) {
			el("line", { x1: X(xv), y1: mt, x2: X(xv), y2: mt + ph, stroke: cssv("--ec-grid"), "stroke-width": 1, opacity: 0.6 }, svg);
			el("text", { x: X(xv), y: mt + ph + 15, "text-anchor": "middle", fill: cssv("--ec-mut"), "font-size": 11 }, svg, C.fmtNum(xv / du));
		}
		el("text", { x: ml + pw, y: H - 4, "text-anchor": "end", fill: cssv("--ec-mut"), "font-size": 11 }, svg, "distance (" + (S.du === "km" ? "km" : "miles") + ")");
		// visible area of the object
		var hp = [], dp = [];
		for (var i = 0; i <= n; i++) {
			var s = xmax * i / n;
			hp.push(X(s).toFixed(1) + "," + Y(C.hidden(s, r.h, r.Re)).toFixed(1));
			if (showDrop) dp.push(X(s).toFixed(1) + "," + Y(C.drop(s, r.R)).toFixed(1));
		}
		if (r.t > 0) {
			var vis = [];
			for (var j = 0; j <= n; j++) { var s2 = xmax * j / n, hv = C.hidden(s2, r.h, r.Re); if (hv < r.t) vis.push([X(s2), Y(hv)]); }
			if (vis.length > 1) {
				var poly = vis.map(function (p) { return p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" ") + " " + vis[vis.length - 1][0].toFixed(1) + "," + Y(r.t) + " " + vis[0][0].toFixed(1) + "," + Y(r.t);
				el("polygon", { points: poly, fill: cssv("--ec-ground"), opacity: 0.18 }, svg);
			}
			el("line", { x1: ml, y1: Y(r.t), x2: ml + pw, y2: Y(r.t), stroke: cssv("--ec-obj"), "stroke-width": 2 }, svg);
			el("text", { x: ml + 6, y: Y(r.t) - 5, fill: cssv("--ec-obj"), "font-size": 11, "font-weight": 700 }, svg, "your object " + L1(r.t));
		}
		if (showDrop) el("polyline", { points: dp.join(" "), fill: "none", stroke: cssv("--ec-mut"), "stroke-width": 1.8, "stroke-dasharray": "6 4" }, svg);
		el("polyline", { points: hp.join(" "), fill: "none", stroke: cssv("--ec-hid"), "stroke-width": 2.6 }, svg);
		// legend
		var lg = el("g", {}, svg), lx = ml + 8, ly = mt + 14;
		el("line", { x1: lx, y1: ly - 4, x2: lx + 18, y2: ly - 4, stroke: cssv("--ec-hid"), "stroke-width": 2.6 }, lg);
		el("text", { x: lx + 24, y: ly, fill: cssv("--ec-txt"), "font-size": 11.5 }, lg, "hidden from your eyes");
		if (showDrop) {
			el("line", { x1: lx, y1: ly + 12, x2: lx + 18, y2: ly + 12, stroke: cssv("--ec-mut"), "stroke-width": 1.8, "stroke-dasharray": "6 4" }, lg);
			el("text", { x: lx + 24, y: ly + 16, fill: cssv("--ec-txt"), "font-size": 11.5 }, lg, "curvature drop");
		}
		if (r.h > 0 && r.horizon < xmax) {
			el("line", { x1: X(r.horizon), y1: mt, x2: X(r.horizon), y2: mt + ph, stroke: cssv("--ec-sight"), "stroke-width": 1, "stroke-dasharray": "3 3" }, svg);
			el("text", { x: X(r.horizon) + 4, y: mt + ph - 22, fill: cssv("--ec-sight"), "font-size": 11 }, svg, "horizon");
		}
		// distance marker (draggable)
		var mx = X(Math.min(r.d, xmax));
		el("line", { x1: mx, y1: mt, x2: mx, y2: mt + ph, stroke: cssv("--ec-obj"), "stroke-width": 2 }, svg);
		el("circle", { cx: mx, cy: Y(Math.min(r.hidden, ymax)), r: 5.5, fill: cssv("--ec-hid"), stroke: cssv("--ec-card"), "stroke-width": 2 }, svg);
		var hg = el("g", { class: "ec-handle", "data-h": "cd", tabindex: 0, role: "slider", "aria-label": "Distance: drag left or right" }, svg);
		el("rect", { x: mx - 12, y: mt + ph - 4, width: 24, height: 16, rx: 5, fill: cssv("--ec-obj") }, hg);
		el("text", { x: mx, y: mt + ph + 8, "text-anchor": "middle", fill: "#fff", "font-size": 11, "font-weight": 700 }, hg, "↔");
		el("rect", { x: ml, y: mt, width: pw, height: ph, fill: "transparent", class: "ec-chit" }, svg);
		chartRead(r.d);
	}
	function chartRead(s) {
		var r = last, hv = C.hidden(s, r.h, r.Re);
		var txt = "At " + dTxt(s) + ": drop " + L1(C.drop(s, r.R)) + ", hidden " + (hv > 0 ? L1(hv) : "nothing");
		if (r.t > 0) txt += ", your object shows " + (hv >= r.t ? "nothing" : L1(r.t - hv));
		$("ec-chartread").textContent = txt + ".";
	}
	function chartX(ev) {
		var svg = $("ec-chart"), mp = svg._map, p = svgPoint(svg, ev);
		return Math.max(0, Math.min(mp.xmax, (p.x - mp.ml) / mp.pw * mp.xmax));
	}
	function chartDown(ev) {
		if (ev.button > 0) return;
		var svg = $("ec-chart");
		drag = { chart: svg._map.xmax, id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, live: ev.pointerType !== "touch" || !!(ev.target.closest && ev.target.closest(".ec-handle")) };
		if (drag.live) { ev.preventDefault(); try { svg.setPointerCapture(ev.pointerId); } catch (e) {} setD(chartX(ev)); }
	}
	function chartMove(ev) {
		if (drag && drag.chart && ev.pointerId === drag.id) {
			if (!drag.live) {   // a finger: only a sideways drag moves the line, up / down scrolls the page
				var dx = Math.abs(ev.clientX - drag.x0), dy = Math.abs(ev.clientY - drag.y0);
				if (dy > 10 && dy > dx) { drag = null; return; }
				if (dx > 10) { drag.live = true; try { $("ec-chart").setPointerCapture(ev.pointerId); } catch (e) {} }
				else return;
			}
			setD(chartX(ev));
		} else if (!drag && ev.pointerType === "mouse") chartRead(chartX(ev));
	}
	function chartUp(ev) {
		if (drag && drag.chart) {
			if (!drag.live && Math.abs(ev.clientX - drag.x0) < 10 && Math.abs(ev.clientY - drag.y0) < 10) setD(chartX(ev));   // a tap
			drag = null; update();
		}
	}
	function setD(m) { S.d = C.niceRound(m / U[S.du]); syncAll(); update(); }

	/* ---------- table ---------- */
	function renderTable() {
		var r = last, tb = $("ec-table"), du = U[S.du];
		var list = C.tableList(S.du).slice();
		var cur = S.d;
		if (cur > 0 && list.indexOf(cur) < 0) list.push(cur);
		list.sort(function (a, b) { return a - b; });
		var rows = list.map(function (v) {
			var m = v * du, hv = C.hidden(m, r.h, r.Re);
			return { v: v, m: m, drop: C.drop(m, r.R), hid: hv, vis: r.t > 0 ? Math.max(0, r.t - hv) : null };
		});
		var vals = [];
		rows.forEach(function (x) { if (x.drop > 0 && isFinite(x.drop)) vals.push(x.drop); if (x.hid > 0 && isFinite(x.hid)) vals.push(x.hid); });
		var mn = Math.min.apply(null, vals.concat([1])), mx = Math.max.apply(null, vals.concat([2]));
		function bar(v, cls) {
			if (!(v > 0) || !isFinite(v)) return "";
			var w = mx > mn ? (Math.log(v / mn) / Math.log(mx / mn)) * 94 + 6 : 50;
			return '<span class="ec-bar ' + cls + '"><i style="width:' + Math.max(4, Math.min(100, w)).toFixed(1) + '%"></i></span>';
		}
		var head = "<tr><th>Distance</th><th>Curvature drop</th><th>Hidden from your eyes</th>" + (r.t > 0 ? "<th>Your " + L1(r.t) + " object</th>" : "") + "</tr>";
		tb.tHead.innerHTML = head;
		tb.tBodies[0].innerHTML = rows.map(function (x) {
			var act = Math.abs(x.v - cur) < 1e-9;
			var hidCell = x.hid > 0 ? '<span class="ec-cell">' + L(x.hid) + bar(x.hid, "ec-bar--hid") + "</span>" : '<span class="ec-none">none</span>';
			var visCell = "";
			if (r.t > 0) {
				var p = x.vis / r.t;
				visCell = "<td>" + (x.vis > 0 ? '<span class="ec-cell">' + Math.round(p * 100) + "% shows (" + L1(x.vis) + ')<span class="ec-bar ec-bar--vis"><i style="width:' + (p * 100).toFixed(1) + '%"></i></span></span>' : '<span class="ec-none">all hidden</span>') + "</td>";
			}
			return '<tr data-v="' + x.v + '"' + (act ? ' class="is-active"' : "") + "><td>" + C.fmtNum(x.v) + " " + (S.du === "km" ? "km" : "mi") + "</td><td>" +
				'<span class="ec-cell">' + L(x.drop) + bar(x.drop, "ec-bar--drop") + "</span></td><td>" + hidCell + "</td>" + visCell + "</tr>";
		}).join("");
	}

	/* ---------- misc ---------- */
	function toast(msg) {
		var t = document.getElementById("tu-toast-x");
		if (!t) { t = document.createElement("div"); t.id = "tu-toast-x"; t.className = "tu-toast"; document.body.appendChild(t); }
		t.textContent = msg; t.classList.add("tu-toast--show");
		clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 1400);
	}
	function copyText(text, msg) {
		function done() { toast(msg); }
		function fb() { var ta = document.createElement("textarea"); ta.value = text; ta.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); done(); } catch (e) {} document.body.removeChild(ta); }
		if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fb); else fb();
	}
	var tipEl = null;
	function showTip(btn) {
		if (tipEl) { tipEl.remove(); var same = tipEl._b === btn; tipEl = null; if (same) return; }
		tipEl = document.createElement("div"); tipEl.className = "ec-tip"; tipEl._b = btn; tipEl.textContent = btn.getAttribute("data-tip");
		root.appendChild(tipEl);
		var rb = btn.getBoundingClientRect(), rr = root.getBoundingClientRect();
		tipEl.style.left = Math.max(0, Math.min(rr.width - tipEl.offsetWidth, rb.left - rr.left - 20)) + "px";
		tipEl.style.top = (rb.bottom - rr.top + 6) + "px";
	}
	function convertUnits(kind, u) {
		if (kind === "d") { if (u === S.du) return; S.d = C.niceRound(S.d * U[S.du] / U[u]); S.du = u; }
		else { if (u === S.hu) return; S.h = C.niceRound(S.h * U[S.hu] / U[u]); S.t = C.niceRound(S.t * U[S.hu] / U[u]); S.hu = u; }
		syncAll(); update();
	}
	function weather() {
		var k = C.kFromWeather(num($("ec-wp").value), num($("ec-wt").value), num($("ec-wg").value) / 100);
		$("ec-wxout").textContent = isFinite(k) ? "k ≈ " + k.toFixed(3) + (k >= 1 ? " (light bends more than the Earth: the far ground would look raised, a 'looming' day)" : "") : "Fill in the three numbers.";
		return k;
	}

	function init() {
		root.style.position = "relative";
		load();
		syncAll();
		setMode(S.mode);
		$("ec-mode").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) setMode(b.getAttribute("data-m")); });
		$("ec-advtog").addEventListener("click", function () { S.advOpen = !S.advOpen; setMode(S.mode); save(); });
		$("ec-du").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) convertUnits("d", b.getAttribute("data-u")); });
		$("ec-hu").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) convertUnits("h", b.getAttribute("data-u")); });
		["d", "h", "t"].forEach(function (k) {
			var c = SL[k];
			$(c.box).addEventListener("input", function () { var v = num($(c.box).value); S[k] = isNaN(v) ? 0 : Math.max(0, v); syncSlider(k); update(); });
			$(c.box).addEventListener("change", function () { setBox(k); });
			$(c.sl).addEventListener("input", function () { S[k] = C.niceRound(C.logFromPos(+$(c.sl).value, f(c.lo), f(c.hi), 1000, c.zero)); setBox(k); update(); });
		});
		$("ec-ref").addEventListener("change", function () { S.k = $("ec-ref").checked ? C.K_STD : 0; syncAll(); update(); });
		$("ec-k").addEventListener("input", function () { var v = num($("ec-k").value); if (!isNaN(v)) { S.k = Math.max(-0.5, Math.min(0.95, v)); $("ec-kr").value = S.k; update(); } });
		$("ec-k").addEventListener("change", function () { $("ec-k").value = String(S.k); });
		$("ec-kr").addEventListener("input", function () { S.k = Math.round(+$("ec-kr").value * 100) / 100; $("ec-k").value = String(S.k); update(); });
		$("ec-kchips").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) { S.k = +b.getAttribute("data-k"); syncAll(); update(); } });
		["ec-wp", "ec-wt", "ec-wg"].forEach(function (id) { $(id).addEventListener("input", weather); });
		weather();
		$("ec-wxuse").addEventListener("click", function () { var k = weather(); if (isFinite(k)) { S.k = Math.max(-0.5, Math.min(0.95, Math.round(k * 1000) / 1000)); syncAll(); update(); toast("k = " + S.k); } });
		$("ec-rad").addEventListener("change", function () { S.R = +$("ec-rad").value; update(); });
		$("ec-flat").addEventListener("change", function () { S.flat = $("ec-flat").checked; update(); });
		$("ec-cdrop").addEventListener("change", function () { S.cdrop = $("ec-cdrop").checked; update(); });
		$("ec-reset").addEventListener("click", function () {
			["du", "hu", "d", "h", "t", "k", "R"].forEach(function (k) { S[k] = DEF[k]; });
			syncAll(); update(); toast("Back to the starting numbers");
		});
		$("ec-link").addEventListener("click", function () {
			copyText(location.origin + location.pathname + C.toQuery({ d: S.d, du: S.du, h: S.h, hu: S.hu, t: S.t, k: S.k, adv: S.mode === "adv", R: S.R }), "Link copied");
		});
		$("ec-presets").addEventListener("click", function (e) {
			var b = e.target.closest("button"); if (!b) return;
			S.du = b.getAttribute("data-du"); S.hu = b.getAttribute("data-hu");
			S.d = +b.getAttribute("data-d"); S.h = +b.getAttribute("data-h"); S.t = +(b.getAttribute("data-t") || 0);
			S.k = +(b.getAttribute("data-k") || 0);
			syncAll(); update();
		});
		root.addEventListener("click", function (e) {
			var q = e.target.closest(".ec-q");
			if (q) { e.preventDefault(); showTip(q); return; }
			if (tipEl && !e.target.closest(".ec-tip")) { tipEl.remove(); tipEl = null; }
			var tr = e.target.closest("#ec-table tbody tr");
			if (tr) { S.d = +tr.getAttribute("data-v"); syncAll(); update(); }
		});
		var side = $("ec-svg");
		side.addEventListener("pointerdown", sideDown);
		side.addEventListener("pointermove", sideMove);
		side.addEventListener("pointerup", sideUp);
		side.addEventListener("pointercancel", sideUp);
		side.addEventListener("keydown", sideKey);
		var ch = $("ec-chart");
		ch.addEventListener("pointerdown", chartDown);
		ch.addEventListener("pointermove", chartMove);
		ch.addEventListener("pointerup", chartUp);
		ch.addEventListener("pointercancel", function () { drag = null; update(); });
		ch.addEventListener("pointerleave", function () { if (!drag && last) chartRead(last.d); });
		ch.addEventListener("keydown", function (e) {
			if (!(e.target.closest && e.target.closest(".ec-handle"))) return;
			var step = niceStep(chartRange() / U[S.du], 40);
			if (e.key === "ArrowRight" || e.key === "ArrowUp") S.d = C.niceRound(S.d + step);
			else if (e.key === "ArrowLeft" || e.key === "ArrowDown") S.d = C.niceRound(Math.max(0, S.d - step));
			else return;
			e.preventDefault(); syncAll(); render();
			var hh = ch.querySelector(".ec-handle"); if (hh) hh.focus();
		});
		var lastW = 0;
		if (window.ResizeObserver) new ResizeObserver(function () {
			var w = side.clientWidth; if (Math.abs(w - lastW) > 2) { lastW = w; update(); }
		}).observe(side);
		// dark mode switch repaints the SVG colours
		var dark = document.body.classList.contains("dark-mode");
		if (window.MutationObserver) new MutationObserver(function () { var d2 = document.body.classList.contains("dark-mode"); if (d2 !== dark) { dark = d2; update(); } }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
		window.MESCurveDebug = { S: S, render: render, last: function () { return last; } };
	}
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
