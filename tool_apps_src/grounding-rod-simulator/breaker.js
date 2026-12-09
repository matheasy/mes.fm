/* MES Grounding Rod Simulator -- "How a breaker works": animated thermal-magnetic breaker (#gr-bk).
   Uses MESGnd.tripTime (same coarse trip model as the Shock & faults tab) and the fault currents app.js puts in window.MESGndLast. */
(function () {
	"use strict";
	var box = document.getElementById("gr-bk"); if (!box || !window.MESGnd) return;
	var G = window.MESGnd, $ = function (id) { return document.getElementById(id); };
	var svg = $("gr-bk-svg"), sl = $("gr-bk-i"), ratingSel = $("gr-bk-in");
	var S = { I: 10, In: 15, heat: 0, plunge: 0, tripped: false, by: "", t: 0, run: true, last: 0, flash: 0 };
	function lmap(v) { return Math.exp(Math.log(0.5) + v / 1000 * (Math.log(600) - Math.log(0.5))); }      /* slider 0..1000 -> 0.5..600 A (log) */
	function linv(I) { return Math.round((Math.log(I) - Math.log(0.5)) / (Math.log(600) - Math.log(0.5)) * 1000); }
	function fmtA(I) { return I >= 100 ? Math.round(I) + " A" : I >= 10 ? I.toFixed(1).replace(/\.0$/, "") + " A" : I.toFixed(2).replace(/0$/, "") + " A"; }
	function fmtT(t) { if (!isFinite(t)) return "never"; if (t < 0.1) return Math.round(t * 1000) + " ms (" + Math.max(1, Math.round(t * 60)) + " cycle" + (Math.round(t * 60) > 1 ? "s" : "") + ")"; if (t < 60) return t.toFixed(t < 10 ? 1 : 0) + " s"; return (t / 60).toFixed(t < 600 ? 1 : 0) + " min"; }
	function trip() { return G.tripTime(S.I, S.In, "std"); }
	function presets() {
		var L = window.MESGndLast, f = L && L.f, rod = f && f[1] ? f[1].I : 3, bond = f && f[0] ? f[0].I : 240;
		var b = $("gr-bk-pre"); if (!b) return;
		b.querySelector('[data-a="rod"]').dataset.i = rod.toFixed(2); b.querySelector('[data-a="rod"] b').textContent = fmtA(rod);
		b.querySelector('[data-a="bond"]').dataset.i = bond.toFixed(1); b.querySelector('[data-a="bond"] b').textContent = fmtA(bond);
		b.querySelector('[data-a="over"]').dataset.i = (S.In * 2.5).toFixed(1); b.querySelector('[data-a="over"] b').textContent = fmtA(S.In * 2.5);
	}
	function setI(I, keep) { S.I = I; sl.value = linv(I); if (!keep) reset(true); paint(); }
	function reset(soft) { S.tripped = false; S.by = ""; S.heat = soft ? Math.min(S.heat, 0.4) : 0; S.plunge = 0; S.t = 0; S.flash = 0; paint(); }
	/* one frame of simulated time: heat creeps toward the trip point at the rate the trip curve gives; the magnet acts at once above ~10x */
	function step(dt) {
		if (S.tripped) { S.flash = Math.max(0, S.flash - dt * 3); return 1; }
		var tt = trip(), m = S.I / S.In, k = 1;
		if (!tt.trips) { S.heat = Math.max(0, S.heat - dt / 40); S.plunge = 0; return 1; }
		if (tt.t <= 0.05) { k = 0.02; S.t = Math.min(tt.t, S.t); S.plunge = Math.min(1, S.plunge + dt * k / 0.02); S.t += dt * k; if (S.plunge >= 1) { S.tripped = true; S.by = "mag"; S.flash = 1; } return k; }
		k = Math.max(1, tt.t / 6);                       /* show any trip in about 6 s of real time */
		S.t += dt * k; S.heat = Math.min(1, S.heat + dt * k / tt.t * (m >= 2 && tt.t < 1 ? 1 : 1));
		if (tt.t < 1) S.plunge = Math.min(0.9, (m - 3) / 7); else S.plunge = 0;
		if (S.heat >= 1) { S.tripped = true; S.by = tt.t < 1 ? "mag" : "heat"; S.flash = 1; }
		return k;
	}
	function paint() {
		var tt = trip(), m = S.I / S.In;
		/* moving parts */
		var bend = S.heat * 26, flow = !S.tripped && S.I > 0;
		$("gr-bk-bi").setAttribute("d", "M372 236 C 372 196, " + (372 + bend * 0.6) + " 168, " + (372 + bend) + " 132");
		$("gr-bk-plg").setAttribute("transform", "translate(0 " + (-S.plunge * 22).toFixed(1) + ")");
		$("gr-bk-arm").setAttribute("transform", "rotate(" + (S.tripped ? 26 : 0) + " 330 108)");
		$("gr-bk-hdl").setAttribute("transform", "rotate(" + (S.tripped ? 0 : -32) + " 250 48)");
		$("gr-bk-spark").style.opacity = S.flash > 0.05 ? S.flash : 0;
		$("gr-bk-path").classList.toggle("gr-bk-on", flow); $("gr-bk-path").style.strokeWidth = flow ? Math.min(9, 2 + Math.log(1 + S.I) * 1.2) : 3;
		$("gr-bk-path").style.animationDuration = flow ? Math.max(0.15, 2.4 / Math.log(2 + S.I)) + "s" : "0s";
		var hc = Math.round(S.heat * 255); $("gr-bk-bi").style.stroke = "rgb(" + (120 + hc / 2 | 0) + "," + (110 - hc / 3 | 0) + "," + (100 - hc / 3 | 0) + ")";
		$("gr-bk-coil").classList.toggle("gr-bk-hot", tt.trips && tt.t < 1 && !S.tripped);
		$("gr-bk-heatbar").setAttribute("width", (S.heat * 120).toFixed(1));
		$("gr-bk-state").textContent = S.tripped ? "TRIPPED" : "ON";
		$("gr-bk-state").setAttribute("class", "gr-bk-st " + (S.tripped ? "gr-bk-st-off" : "gr-bk-st-on"));
		/* readouts */
		$("gr-bk-iv").textContent = fmtA(S.I) + " (" + (m < 0.995 ? m.toFixed(2) : m.toFixed(m < 10 ? 1 : 0)) + " × the " + S.In + " A rating)";
		var what;
		if (!tt.trips) what = m < 0.8 ? "Normal load. The strip stays cool, the magnet is too weak to pull. The breaker stays on forever." : "Close to the rating. The strip warms a little, but a breaker is made to carry its rating all day without tripping.";
		else if (tt.t <= 0.05) what = "Huge current: the electromagnet snaps the latch at once. The bimetal never gets time to warm up.";
		else if (tt.t < 1) what = "Big current: the magnet pulls hard and the strip heats fast. It trips in under a second.";
		else what = "Overload: the magnet is too weak, but the bimetal strip heats up, bends and trips the latch. The more current, the sooner.";
		$("gr-bk-what").textContent = what;
		$("gr-bk-tt").textContent = tt.trips ? fmtT(tt.t) : "does not trip";
		$("gr-bk-el").textContent = S.tripped ? ("tripped after " + fmtT(S.t) + (S.by === "mag" ? ", by the magnet" + (S.t < 0.1 ? " (shown in slow motion)" : "") : ", by the bimetal strip")) : (tt.trips && tt.t > 0.05 ? fmtT(S.t) + " so far" + (tt.t > 6 ? " (shown " + Math.round(tt.t / 6) + "× faster)" : "") : "");
	}
	var vis = true;
	function loop(ts) {
		var dt = S.last ? Math.min(0.1, (ts - S.last) / 1000) : 0; S.last = ts;
		if (vis && box.closest("details") && box.closest("details").open) { step(dt); paint(); }
		requestAnimationFrame(loop);
	}
	sl.addEventListener("input", function () { S.I = lmap(+sl.value); if (S.tripped) { paint(); return; } paint(); });
	ratingSel.addEventListener("change", function () { S.In = +ratingSel.value; presets(); reset(); });
	$("gr-bk-reset").onclick = function () { reset(); };
	$("gr-bk-pre").addEventListener("click", function (e) { var b = e.target.closest("button[data-i]"); if (!b) return; S.heat = 0; setI(+b.dataset.i); });
	document.addEventListener("mes-gnd-fault", presets);
	document.addEventListener("visibilitychange", function () { vis = !document.hidden; S.last = 0; });
	window.MESGndBreaker = { step: function (s) { var n = Math.round(s / 0.05); for (var i = 0; i < n; i++) step(0.05); paint(); return S; }, state: S };
	S.I = 10; sl.value = linv(10); presets(); paint(); requestAnimationFrame(loop);
})();
