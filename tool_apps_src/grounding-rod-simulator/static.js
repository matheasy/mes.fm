/* MES Grounding Rod Simulator -- Static tab visuals: walking person that charges up, spark on touching a grounded doorknob, decay chart, spark-energy vs ignition chart. */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	if (!$("gr-st") || !window.MESGnd) return;
	var G = window.MESGnd, NS = "http://www.w3.org/2000/svg";
	var MAX = { carpet: [35000, 1500], vinyl: [12000, 250], esd: [120, 50] };       /* [10% RH, 80% RH] typical walking voltage */
	var st = { V: 0, x: 60, walking: 0, phase: 0, spark: 0, lastStep: 0 };
	function num(s) { var x = Number(String(s).replace(/[\s,]/g, "")); return isFinite(x) ? x : NaN; }
	function maxV() { var m = MAX[$("gr-st-fl").value], rh = +$("gr-st-rh").value, f = (rh - 10) / 70; return Math.exp(Math.log(m[0]) * (1 - f) + Math.log(m[1]) * f); }
	function C() { return (num($("gr-sC").value) || 150) * 1e-12; }
	function fmtV(v) { return v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 0 : 1) + " kV" : Math.round(v) + " V"; }
	function dk() { return document.body.classList.contains("dark-mode"); }
	function charges() {
		var g = $("gr-st-q"), n = Math.min(24, Math.round(Math.sqrt(st.V / 120))); g.innerHTML = "";
		for (var i = 0; i < n; i++) { var a = i * 2.39996, r = 10 + 7 * Math.sqrt(i), t = document.createElementNS(NS, "text"); t.setAttribute("x", (Math.cos(a) * r * 0.9).toFixed(1)); t.setAttribute("y", (-80 + Math.sin(a) * r * 1.6).toFixed(1)); t.setAttribute("class", "gr-st-plus"); t.textContent = "+"; g.appendChild(t); }
	}
	function paint() {
		$("gr-st-man").setAttribute("transform", "translate(" + st.x.toFixed(1) + " 250) scale(1.3)");
		var sw = st.walking ? Math.sin(st.phase) * 14 : 0;
		$("gr-st-l1").setAttribute("x2", (-sw).toFixed(1)); $("gr-st-l2").setAttribute("x2", sw.toFixed(1));
		var reach = st.x > 280; $("gr-st-arm").setAttribute("x2", reach ? 30 : 22); $("gr-st-arm").setAttribute("y2", reach ? -92 : -66);
		$("gr-st-v").textContent = fmtV(st.V) + " on you";
		var E = 0.5 * C() * st.V * st.V;
		$("gr-st-spark").setAttribute("d", st.spark > 0 ? "M" + (st.x + 39) + " 130 L" + (st.x + 44) + " 142 L" + (st.x + 40) + " 146 L342 150" : "");
		$("gr-st-spark").style.opacity = st.spark; $("gr-st-spark").style.strokeWidth = 1.5 + Math.min(6, Math.log10(1 + E * 1e6));
		$("gr-st-floorl").textContent = $("gr-st-fl").selectedOptions[0].textContent.toLowerCase();
		charges();
	}
	function msg(t) { $("gr-st-msg").textContent = t; }
	function loop(ts) {
		var dt = st.lastStep ? Math.min(0.05, (ts - st.lastStep) / 1000) : 0; st.lastStep = ts;
		if (st.walking) {
			st.x += dt * 70 * st.walking; st.phase += dt * 11;
			var vm = maxV(); st.V += (vm - st.V) * dt * 0.9;
			if (st.x > 270 && st.walking > 0) { st.walking = 0; msg("Charged to about " + fmtV(st.V) + ". Now touch the doorknob."); }
			if (st.x < 60 && st.walking < 0) { st.x = 60; st.walking = 0; }
		} else if ($("gr-st-fl").value === "esd") st.V *= Math.exp(-dt * 3);
		if (st.spark > 0) st.spark = Math.max(0, st.spark - dt * 2.5);
		paint(); requestAnimationFrame(loop);
	}
	$("gr-st-walk").onclick = function () { if (st.x > 250) st.x = 60; st.walking = 1; st.V = Math.min(st.V, 50); msg("Walking… every step rubs charge off the floor."); };
	$("gr-st-touch").onclick = function () {
		st.walking = 0; st.x = Math.max(st.x, 292);
		var V = st.V, E = 0.5 * C() * V * V;
		if (V < 500) { msg("Nothing to feel: only " + fmtV(V) + "."); st.V = 0; paint(); return; }
		st.spark = 1; st.V = 0;
		msg(V < 3000 ? "A tiny spark you don't feel (" + fmtV(V) + ", " + (E * 1000).toFixed(2) + " mJ)." : V < 8000 ? "ZAP! You feel it (" + fmtV(V) + ", " + (E * 1000).toFixed(1) + " mJ)." : "ZAP! A visible, audible spark (" + fmtV(V) + ", " + (E * 1000).toFixed(1) + " mJ).");
		paint();
	};
	$("gr-st-use").onclick = function () { var v = Math.round(st.V || maxV()), el = $("gr-sV"); el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); charts(); };
	$("gr-st-rh").oninput = function () { $("gr-st-rhv").textContent = this.value + "%"; };
	$("gr-st-fl").onchange = function () { paint(); };
	/* charts */
	function canvas(id) { var c = $(id), r = c.getBoundingClientRect(), d = window.devicePixelRatio || 1, w = Math.max(280, r.width || 560), h = Math.round(w * 0.43); c.width = w * d; c.height = h * d; c.style.height = h + "px"; var x = c.getContext("2d"); x.setTransform(d, 0, 0, d, 0, 0); return { x: x, w: w, h: h }; }
	function charts() {
		var V0 = num($("gr-sV").value), Cv = C(), opt = $("gr-sR"), Rp = null;
		var tauTxt = $("gr-sTs").textContent; /* reuse the tab's own result: tau shown as "τ = R × C = ..."; recompute from the select's index */
		try { Rp = window.MESGndSPATH ? window.MESGndSPATH[+opt.value][1] : null; } catch (e) {}
		if (!(V0 > 0)) return;
		var fg = dk() ? "#e6e8ec" : "#223", grc = dk() ? "#3a3f48" : "#dde2e8", ac = "#a16207";
		/* decay */
		var c = canvas("gr-st-decay"), x = c.x, L = 56, B = 34, T = 12, Rm = 12, W = c.w - L - Rm, H = c.h - T - B;
		x.clearRect(0, 0, c.w, c.h); x.font = "12px system-ui,sans-serif";
		var tau = Rp ? Rp * Cv : NaN;
		if (!isFinite(tau)) { x.fillStyle = fg; x.fillText("Pick a path to ground above.", L, T + 20); }
		else {
			var tmax = 5 * tau, Y = function (v) { return T + H - v / V0 * H; }, X = function (t) { return L + t / tmax * W; };
			x.strokeStyle = grc; x.fillStyle = fg; x.lineWidth = 1;
			for (var i = 0; i <= 5; i++) { var xx = X(i * tau); x.beginPath(); x.moveTo(xx, T); x.lineTo(xx, T + H); x.stroke(); x.textAlign = "center"; x.fillText(i ? i + "τ" : "0", xx, T + H + 16); }
			x.fillText("time (τ = " + durTxt(tau) + ")", L + W / 2, c.h - 2);
			x.textAlign = "right"; for (var j = 0; j <= 4; j++) { var v = V0 * j / 4, yy = Y(v); x.beginPath(); x.moveTo(L, yy); x.lineTo(L + W, yy); x.stroke(); x.fillText(fmtV(v), L - 4, yy + 4); }
			[[3000, "feel it"], [100, "100 V"]].forEach(function (k) { if (k[0] < V0) { var yy = Y(k[0]); x.setLineDash([5, 4]); x.strokeStyle = "#ef4444"; x.beginPath(); x.moveTo(L, yy); x.lineTo(L + W, yy); x.stroke(); x.setLineDash([]); x.textAlign = "right"; x.fillStyle = "#ef4444"; x.fillText(k[1], L + W - 2, yy - 4); x.fillStyle = fg; x.strokeStyle = grc; } });
			x.strokeStyle = ac; x.lineWidth = 3; x.beginPath(); for (var k2 = 0; k2 <= 100; k2++) { var t = tmax * k2 / 100; var px = X(t), py = Y(V0 * Math.exp(-t / tau)); if (k2) x.lineTo(px, py); else x.moveTo(px, py); } x.stroke();
		}
		/* ignition */
		var rows = [].map.call(document.querySelectorAll("#gr-mie tbody tr"), function (tr) { return [tr.cells[0].textContent, parseFloat(tr.cells[1].textContent.replace(/,/g, ""))]; }).filter(function (r) { return r[1] > 0; });
		var E = 0.5 * Cv * V0 * V0 * 1000, d = canvas("gr-st-mie"), y = d.x; y.clearRect(0, 0, d.w, d.h); y.font = "12px system-ui,sans-serif";
		var L2 = Math.min(190, d.w * 0.38), W2 = d.w - L2 - 14, lo = -3, hi = 3, X2 = function (mj) { return L2 + (Math.log10(Math.max(1e-3, Math.min(1e3, mj))) - lo) / (hi - lo) * W2; }, rh = (d.h - 30) / Math.max(1, rows.length);
		y.strokeStyle = grc; y.fillStyle = fg; y.textAlign = "center";
		for (var e = lo; e <= hi; e++) { var gx = X2(Math.pow(10, e)); y.beginPath(); y.moveTo(gx, 4); y.lineTo(gx, d.h - 24); y.stroke(); y.fillText(e < 0 ? Math.pow(10, e).toFixed(-e) : String(Math.pow(10, e)), gx, d.h - 8); }
		rows.forEach(function (r, i) { var yy = 6 + i * rh, can = E >= r[1]; y.fillStyle = can ? "#ef4444" : (dk() ? "#4ade80" : "#16a34a"); y.fillRect(L2, yy + rh * 0.2, X2(r[1]) - L2, rh * 0.6); y.fillStyle = fg; y.textAlign = "right"; y.fillText(r[0].length > 28 ? r[0].slice(0, 27) + "…" : r[0], L2 - 6, yy + rh * 0.62); });
		var ex = X2(E); y.strokeStyle = ac; y.lineWidth = 3; y.beginPath(); y.moveTo(ex, 2); y.lineTo(ex, d.h - 24); y.stroke(); y.lineWidth = 1; y.fillStyle = ac; y.textAlign = ex > d.w - 90 ? "right" : "left"; y.font = "bold 12px system-ui,sans-serif"; y.fillText("your spark " + (E >= 1 ? E.toFixed(1) : E.toPrecision(2)) + " mJ", ex + (ex > d.w - 90 ? -5 : 5), 14);
	}
	function durTxt(t) { return t < 1e-3 ? (t * 1e6).toPrecision(2) + " µs" : t < 1 ? (t * 1e3).toPrecision(2) + " ms" : t < 120 ? t.toPrecision(2) + " s" : t < 7200 ? (t / 60).toPrecision(2) + " min" : (t / 3600).toPrecision(2) + " h"; }
	["gr-sC", "gr-sV", "gr-sR", "gr-sobj"].forEach(function (id) { var el = $(id); if (el) { el.addEventListener("input", function () { setTimeout(charts, 0); }); el.addEventListener("change", function () { setTimeout(charts, 0); }); } });
	new MutationObserver(function () { setTimeout(charts, 0); }).observe($("gr-mie"), { childList: true });
	new MutationObserver(charts).observe(document.body, { attributes: true, attributeFilter: ["class"] });
	var lastW = 0; if (window.ResizeObserver) new ResizeObserver(function (en) { var w = Math.round(en[0].contentRect.width); if (w !== lastW) { lastW = w; requestAnimationFrame(charts); } }).observe($("gr-st"));
	paint(); requestAnimationFrame(loop); setTimeout(charts, 50);
	window.MESGndStatic = { charts: charts, state: st };
})();
