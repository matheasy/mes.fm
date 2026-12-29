/* The "What kind of fluid?" box of the 2D and 3D fluid simulators: fluid chips, the viscosity / stress graph with a drag handle, two sliders. window.MESRheoUI(opts); the law is in rheo.js.
 * opts: {host, get() -> {fl, n, Y}, set({fl, n, Y}), range() -> [10%, middle, 90%] of the shear rates in the picture} */
(function () {
	"use strict";
	var R = window.MESRheo;
	// the stress graph shows the ideal law; the solver caps the thickness at 60x, which would draw a false dip next to zero
	function push(r, s) { return s.Y + Math.pow(r, s.n); }
	window.MESRheoUI = function (o) {
		var host = o.host, view = "visc", hover = null, drag = false, W = 480, H = 292, L = 54, T = 16, RT = 14, B = 46, live = null;
		host.classList.add("rh");
		host.innerHTML = '<h2 class="rh-h">What kind of fluid?</h2><div class="rh-chips" role="group" aria-label="Fluid">' + R.FLUIDS.map(function (f) { return '<button type="button" class="tu-chip" data-fl="' + f.id + '">' + f.icon + " " + f.name + "</button>"; }).join("") + "</div>" +
			'<div class="rh-cols"><div class="rh-g"><div class="rh-seg" role="group" aria-label="What the graph shows"><button type="button" data-g="visc">Thickness</button><button type="button" data-g="stress">Push needed</button></div><svg viewBox="0 0 ' + W + " " + H + '" role="img"></svg><p class="rh-read" aria-live="off"></p></div>' +
			'<div class="rh-t"><p class="rh-kind"></p><p class="rh-note"></p>' +
			'<label class="rh-f"><span>Flow index n: <b data-v="n"></b></span><input type="range" data-s="n" min="0.2" max="2" step="0.05"><small>Below 1 it thins when pushed, 1 is Newtonian, above 1 it thickens.</small></label>' +
			'<label class="rh-f"><span>Yield stress: <b data-v="Y"></b></span><input type="range" data-s="Y" min="0" max="5" step="0.1"><small>The push it takes before it flows at all.</small></label></div></div>';
		var svg = host.querySelector("svg"), read = host.querySelector(".rh-read");
		function lx(r) { return L + (Math.log(r) / Math.LN10 + 2) / 4 * (W - L - RT); } function ly(v) { return T + (2 - Math.log(v) / Math.LN10) / 4 * (H - T - B); }
		var SX = 3, SY = 6; function sx(r) { return L + r / SX * (W - L - RT); } function sy(v) { return T + (1 - Math.min(v, SY) / SY) * (H - T - B); }
		function fmt(v) { return v >= 10 ? Math.round(v) : +v.toFixed(v < 1 ? 2 : 1); }
		function draw() {
			var s = o.get(), h = "", i, r, d = "", V = view === "visc", X = V ? lx : sx, Y = V ? ly : sy, y0 = H - B;
			if (V) [[.01, "1/100"], [.1, "1/10"], [1, "1"], [10, "10"], [100, "100"]].forEach(function (t) { h += '<path class="g" d="M' + lx(t[0]) + " " + T + "V" + y0 + "M" + L + " " + ly(t[0]) + "H" + (W - RT) + '"/><text x="' + lx(t[0]) + '" y="' + (y0 + 16) + '" text-anchor="middle">' + t[1] + '×</text><text x="' + (L - 6) + '" y="' + (ly(t[0]) + 4) + '" text-anchor="end">' + t[1] + "×</text>"; });
			else { for (i = 0; i <= SX; i++) h += '<path class="g" d="M' + sx(i) + " " + T + "V" + y0 + '"/><text x="' + sx(i) + '" y="' + (y0 + 16) + '" text-anchor="middle">' + i + "×</text>"; for (i = 0; i <= SY; i += 2) h += '<path class="g" d="M' + L + " " + sy(i) + "H" + (W - RT) + '"/><text x="' + (L - 6) + '" y="' + (sy(i) + 4) + '" text-anchor="end">' + i + "×</text>"; }
			h += '<text class="ax" x="' + (L + W - RT) / 2 + '" y="' + (H - 8) + '" text-anchor="middle">How fast it is sheared (shear rate) →</text><text class="ax" x="14" y="' + (T + y0) / 2 + '" text-anchor="middle" transform="rotate(-90 14 ' + (T + y0) / 2 + ')">' + (V ? "Thickness (viscosity)" : "Push needed (stress)") + "</text>";
			if (live && live[2] > 0) { var a = Math.max(V ? .01 : 0, Math.min(V ? 100 : SX, live[0])), b = Math.max(V ? .01 : 0, Math.min(V ? 100 : SX, live[2])); h += '<rect class="band" x="' + X(a) + '" y="' + T + '" width="' + Math.max(2, X(b) - X(a)) + '" height="' + (y0 - T) + '"/>'; }
			h += V ? '<path class="ref" d="M' + lx(.01) + " " + ly(1) + "H" + lx(100) + '"/>' : '<path class="ref" d="M' + sx(0) + " " + sy(0) + "L" + sx(SX) + " " + sy(SX) + '"/>';
			for (i = 0; i <= 160; i++) { r = V ? Math.pow(10, -2 + i / 40) : SX * i / 160 + 1e-4; var v = V ? R.ratio(r, s.n, s.Y) : push(r, s); if (!V && v > SY) break; d += (i ? "L" : "M") + X(r).toFixed(1) + " " + Y(Math.max(.01, v)).toFixed(1); }
			h += '<path class="cv" d="' + d + '"/>';
			if (live && live[1] > 0) { var m = Math.max(V ? .01 : 0, Math.min(V ? 100 : SX, live[1])); h += '<circle class="now" cx="' + X(m) + '" cy="' + Y(V ? R.ratio(m, s.n, s.Y) : Math.min(SY, push(m, s))) + '" r="5"/>'; }
			if (hover != null) h += '<path class="cur" d="M' + X(hover) + " " + T + "V" + y0 + '"/>';
			var hx = V ? lx(10) : sx(0), hy = V ? ly(R.ratio(10, s.n, s.Y)) : sy(s.Y); h += '<circle class="hd" cx="' + hx + '" cy="' + hy + '" r="11"/><path class="hv" d="M' + (hx - 4) + " " + (hy - 2) + "l4 -4l4 4M" + (hx - 4) + " " + (hy + 2) + 'l4 4l4 -4"/>'; svg.innerHTML = h; svg.setAttribute("aria-label", (V ? "Viscosity" : "Shear stress") + " against shear rate. " + R.KINDS[R.kind(s.n, s.Y)][0] + ".");
			if (hover != null) { var q = R.ratio(hover, s.n, s.Y), p = Math.abs(q - 1) < .03 ? "as thick as usual" : q > 1 ? fmt(q) + "× thicker than usual" : fmt(1 / q) + "× thinner than usual"; read.textContent = V ? "Sheared at " + fmt(hover) + "× the usual rate it is " + p + "." : "To shear it at " + fmt(hover) + "× the usual rate, push " + fmt(push(hover, s)) + "× as hard as usual."; }
			else read.textContent = "Drag the round handle to " + (V ? "bend the curve" : "raise the yield stress") + ". Dashed: a Newtonian fluid. Shaded: what the picture shows now.";
		}
		function paint() {
			var s = o.get(), f = R.BYID[s.fl], k = R.KINDS[R.kind(s.n, s.Y)]; host.querySelectorAll("[data-fl]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.fl === s.fl)); }); host.querySelectorAll("[data-g]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.g === view)); });
			host.querySelector(".rh-kind").innerHTML = "<b>" + k[0] + ".</b> " + k[1]; host.querySelector(".rh-note").textContent = f ? f.name + ": " + f.note + " Real figures: " + f.real + "." : "Pick a fluid above, or make your own with the sliders.";
			host.querySelector('[data-v="n"]').textContent = s.n.toFixed(2); host.querySelector('[data-v="Y"]').textContent = s.Y ? s.Y.toFixed(1) + "×" : "none"; host.querySelector('[data-s="n"]').value = s.n; host.querySelector('[data-s="Y"]').value = s.Y; draw();
		}
		function change(n, Y) { o.set({ fl: "", n: Math.round(Math.max(.2, Math.min(2, n)) * 20) / 20, Y: Math.round(Math.max(0, Math.min(5, Y)) * 10) / 10 }); paint(); }
		host.addEventListener("click", function (e) { var b = e.target.closest("[data-fl]"), g = e.target.closest("[data-g]"); if (b) { var f = R.BYID[b.dataset.fl]; o.set({ fl: f.id, n: f.n, Y: f.Y }); paint(); } if (g) { view = g.dataset.g; hover = null; paint(); } });
		host.querySelectorAll("[data-s]").forEach(function (i) { i.addEventListener("input", function () { var s = o.get(); if (i.dataset.s === "n") change(+i.value, s.Y); else change(s.n, +i.value); }); });
		function at(e) { var r = svg.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; }
		function onHandle(p) { var s = o.get(), hx = view === "visc" ? lx(10) : sx(0), hy = view === "visc" ? ly(R.ratio(10, s.n, s.Y)) : sy(s.Y); return Math.hypot(p[0] - hx, p[1] - hy) < 26; }
		function toHandle(p) { var s = o.get(), v = Math.max(0, Math.min(1, (p[1] - T) / (H - T - B))); if (view === "visc") { var q = Math.pow(10, 2 - 4 * v) - s.Y / 10; change(1 + Math.log(Math.max(.05, q)) / Math.LN10, s.Y); } else change(s.n, (1 - v) * SY); }
		svg.addEventListener("pointerdown", function (e) { if (onHandle(at(e))) { drag = true; hover = null; try { svg.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); } });
		svg.addEventListener("pointermove", function (e) { var p = at(e); if (drag) { toHandle(p); return; } var t = (p[0] - L) / (W - L - RT); svg.style.cursor = onHandle(p) ? "ns-resize" : "default"; hover = t < 0 || t > 1 ? null : view === "visc" ? Math.pow(10, -2 + 4 * t) : Math.max(.01, SX * t); draw(); });
		["pointerup", "pointercancel"].forEach(function (n) { svg.addEventListener(n, function () { drag = false; }); }); svg.addEventListener("pointerleave", function () { hover = null; draw(); });
		svg.addEventListener("touchstart", function (e) { var t = e.touches[0]; if (t && onHandle(at(t))) e.preventDefault(); }, { passive: false });   // the handle, and only the handle, keeps the page from scrolling
		return { paint: paint, live: function () { if (drag || !host.getClientRects().length) return; live = o.range(); draw(); } };
	};
})();
