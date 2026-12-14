/* MES Multibody Dynamics Simulator: page script (needs lib.js = window.MESMultibody). */
(function () {
	"use strict";
	var M = window.MESMultibody, root = document.getElementById("md");
	if (!M || !root) return;
	function $(id) { return document.getElementById(id); }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function fmt(v, d) { if (!isFinite(v)) return "–"; var a = Math.abs(v); if (a !== 0 && (a < 1e-3 || a >= 1e6)) return v.toExponential(2).replace("e", "×10^").replace(/\^\+?(-?\d+)/, function (_, e) { return toSup(e); }); return v.toFixed(d == null ? (a >= 100 ? 0 : a >= 10 ? 1 : 2) : d); }
	function toSup(e) { var m = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" }; return String(e).split("").map(function (c) { return m[c] || c; }).join(""); }
	var KEY = "mes-multibody:v1", COLORS = ["#4f9cf9", "#f59e0b", "#34d399", "#f472b6", "#a78bfa", "#94a3b8", "#fb7185", "#22d3ee"];
	var store = {}; try { store = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { store = {}; }
	function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* full */ } }

	/* ---------------- preset controls ---------------- */
	var CTL = {
		chain: [{ k: "n", label: "Links", min: 2, max: 8, step: 1, def: 5 }],
		crank: [{ k: "rpm", label: "Motor speed", unit: "rpm", min: 0, max: 600, step: 10, def: 120, live: "drive" }, { k: "load", label: "Load on the piston", unit: "N", min: 0, max: 400, step: 10, def: 0 }, { k: "r", label: "Crank radius", unit: "m", min: 0.05, max: 0.15, step: 0.01, def: 0.1 }, { k: "l", label: "Connecting rod", unit: "m", min: 0.2, max: 0.5, step: 0.01, def: 0.35 }],
		fourbar: [{ k: "rpm", label: "Motor speed", unit: "rpm", min: 0, max: 200, step: 5, def: 40, live: "drive" }, { k: "a", label: "Crank (a)", unit: "m", min: 0.05, max: 0.3, step: 0.01, def: 0.12 }, { k: "b", label: "Coupler (b)", unit: "m", min: 0.1, max: 0.6, step: 0.01, def: 0.38 }, { k: "c", label: "Rocker (c)", unit: "m", min: 0.1, max: 0.6, step: 0.01, def: 0.3 }, { k: "d", label: "Ground (d)", unit: "m", min: 0.1, max: 0.6, step: 0.01, def: 0.4 }],
		gears: [{ k: "rpm", label: "Motor speed", unit: "rpm", min: 0, max: 300, step: 5, def: 60, live: "drive" }, { k: "brake", label: "Brake on the output", unit: "N m s", min: 0, max: 20, step: 0.5, def: 2, live: "brake" }],
		planet: [{ k: "rpm", label: "Sun speed", unit: "rpm", min: 0, max: 300, step: 5, def: 60, live: "drive" }],
		car: [{ k: "k", label: "Spring stiffness", unit: "N/m", min: 8000, max: 120000, step: 1000, def: 40000, live: "k" }, { k: "c", label: "Damper", unit: "N s/m", min: 0, max: 8000, step: 100, def: 3000, live: "c" }, { k: "torque", label: "Motor torque", unit: "N m", min: 0, max: 800, step: 20, def: 250, live: "torque" }, { k: "speed", label: "Top wheel speed", unit: "rad/s", min: 2, max: 60, step: 1, def: 28, live: "speed" }, { k: "mass", label: "Body mass", unit: "kg", min: 150, max: 1500, step: 10, def: 500 }, { k: "road", label: "Road", type: "select", def: "bumps", opts: [["bumps", "Bumps, rough patch, pothole"], ["washboard", "Washboard"], ["ramp", "Jump ramp"], ["flat", "Flat"]] }],
		robot: [{ k: "payload", label: "Payload", unit: "kg", min: 0, max: 10, step: 0.5, def: 2 }, { k: "kp", label: "Servo stiffness", unit: "N m/rad", min: 300, max: 12000, step: 100, def: 5000 }],
		cradle: [{ k: "up", label: "Balls lifted", min: 1, max: 4, step: 1, def: 1 }, { k: "zeta", label: "Energy lost per click", unit: "damping ratio", min: 0, max: 0.3, step: 0.01, def: 0 }],
		empty: []
	};
	var NOTES = {
		chain: "Five rigid links joined by frictionless pins, let go from horizontal. Nothing is lost, so the total energy line in the chart stays flat while the motion turns chaotic. Grab a link with the Move tool and pull it.",
		crank: "A motor turns the crank at a fixed speed; the connecting rod pushes the piston along the cylinder. The chart shows the piston's position and speed, and the torque the motor must give. Add a load on the piston to see the torque go up and change sign.",
		fourbar: "Four bars and four pins: the ground, a crank turned by the motor, a coupler and a rocker that swings back and forth. The dot on the coupler draws its coupler curve. Change the lengths: when the shortest plus the longest is more than the other two together (not Grashof) the crank can no longer turn all the way.",
		gears: "A motor gear drives a bigger gear (opposite direction, half the speed), a belt carries the motion to a pulley (same direction), and a chain drives the output sprocket. The brake on the output loads the whole train: watch the tooth force and the motor torque.",
		planet: "A planetary gear set: the motor turns the sun gear, the ring gear is held, and the three planets roll round inside the ring carrying the carrier with them. The carrier turns at sun × rs / (rs + rr).",
		car: "Half a car: a body on two swinging arms, coil springs with dampers, and tyres that touch the road (contact forces with friction). The motor drives the rear wheel. Soften the damper to see the body bounce; stiffen the spring to feel every bump.",
		robot: "A three-joint robot arm. Each joint has a servo (a motor that pushes towards a target angle). Drag the crosshair: the angles come from inverse kinematics and the chart shows the torque each servo needs to hold the payload against gravity.",
		cradle: "Newton's cradle: steel-like balls on strings with Hertz contact (force grows with the squeeze to the power 1.5). With no damping, one ball in sends one ball out, two in send two out.",
		empty: "An empty workshop with a floor. Draw bars, boxes and wheels, then join them with pins, welds, sliders, springs, motors, gears and belts. Press Play to see it move."
	};
	var DEF_PLOT = { chain: ["e:ke", "e:pe", "e:total"], crank: ["b:2:x", "b:2:vx", "j:4:T"], fourbar: ["b:2:a", "j:1:F", "j:4:T"], gears: ["b:0:w", "b:3:w", "j:4:F"], planet: ["b:0:w", "b:1:w"], car: ["b:0:y", "b:0:a", "c:2"], robot: ["f:0:T", "f:1:T", "f:2:T"], cradle: ["b:0:vx", "b:4:vx", "e:total"], empty: ["e:total"] };

	/* ---------------- state ---------------- */
	var preset = "crank", opts = {}, model = null, S = null, running = true, speed = 1, tool = "move", sel = null, pend = null;
	var view = { cx: 0, cy: 0, span: 2 }, hist = [], plots = [], trailPts = [], showF = store.showF !== false, showGrid = true;
	var stage = $("md-stage"), cv = $("md-c"), cx = cv.getContext("2d"), W = 600, H = 400, dpr = 1;
	var chv = $("md-ch"), chx = chv.getContext("2d");

	function setPreset(id, o, keepPlots) {
		preset = M.PRESETS[id] ? id : "crank"; opts = o || {};
		(CTL[preset] || []).forEach(function (c) { if (opts[c.k] == null) opts[c.k] = c.def; });
		model = M.PRESETS[preset](opts); build(true);
		view = { cx: model.view.cx, cy: model.view.cy, span: model.view.span }; if (model.follow == null && W > 50) fit();
		$("md-wave").hidden = preset !== "robot"; $("md-o-follow").parentNode.hidden = model.follow == null;
		if (!keepPlots) plots = (DEF_PLOT[preset] || []).slice();
		sel = null; pend = null;
		$("md-note").textContent = NOTES[preset] || "";
		document.querySelectorAll("#md-pre button").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-p") === preset ? "true" : "false"); });
		renderCtl(); renderInsp(); renderPlotPick(); renderParts();
		store.p = preset; store.o = opts; save();
	}
	function build(fresh) {
		S = M.create(model); S.assemble(!fresh ? true : true); S.evaluate();
		hist = []; trailPts = model.traces.map(function () { return []; }); E0 = null; fmaxSmooth = 0;
	}
	/* after an edit: keep the positions and speeds, rebuild the solver */
	function rebuild() {
		if (S) S.syncBack();
		var t = S ? S.t : 0; S = M.create(model); S.t = t; S.assemble(true); S.syncBack(); S.evaluate(); E0 = null;
		trailPts = model.traces.map(function () { return []; });
		renderInsp(); renderPlotPick(); renderParts();
	}
	var E0 = null;

	/* ---------------- preset chips + controls ---------------- */
	$("md-pre").innerHTML = M.PRESET_LIST.map(function (p) { return '<button type="button" data-p="' + p[0] + '" aria-pressed="false">' + esc(p[1]) + "</button>"; }).join("");
	$("md-pre").addEventListener("click", function (e) { var b = e.target.closest("button[data-p]"); if (b) { setPreset(b.getAttribute("data-p")); running = true; syncRun(); } });
	function renderCtl() {
		var list = CTL[preset] || [], box = $("md-ctl");
		$("md-ctlcard").hidden = !list.length;
		box.innerHTML = list.map(function (c) {
			if (c.type === "select") return '<div class="tu-field"><span class="tu-label">' + esc(c.label) + '</span><select class="tu-select" data-k="' + c.k + '">' + c.opts.map(function (o) { return '<option value="' + o[0] + '"' + (opts[c.k] === o[0] ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select></div>";
			return '<div class="tu-field"><span class="tu-label">' + esc(c.label) + ': <b data-v="' + c.k + '">' + fmt(+opts[c.k]) + "</b>" + (c.unit ? " " + esc(c.unit) : "") + '</span><input type="range" data-k="' + c.k + '" min="' + c.min + '" max="' + c.max + '" step="' + c.step + '" value="' + opts[c.k] + '" aria-label="' + esc(c.label) + '"></div>';
		}).join("");
		ctlExtra();
	}
	function ctlExtra() {
		var x = $("md-ctlx"); x.textContent = "";
		if (preset === "fourbar") x.textContent = M.grashof(opts.a, opts.b, opts.c, opts.d) ? "Grashof: the shortest link can turn all the way round." : "Not Grashof: no link can make a full turn, so the driven crank jams at a dead point (the motor torque shoots up there).";
		if (preset === "crank") x.textContent = "Stroke = 2 × crank radius = " + fmt(2 * opts.r * 100, 0) + " cm. Rod / crank ratio = " + fmt(opts.l / opts.r, 1) + ".";
		if (preset === "gears") x.textContent = "Overall ratio: output turns at 0.5 × 0.4375 × 0.5 = 0.109 × motor speed (" + fmt(opts.rpm * 0.109375, 1) + " rpm).";
		if (preset === "planet") x.textContent = "Carrier speed = " + fmt(opts.rpm * 0.1 / 0.32, 1) + " rpm (ratio rs / (rs + rr) = 0.1 / 0.32).";
		if (preset === "robot") x.textContent = "Drag the crosshair on the picture, or press Wave to move it on its own.";
	}
	$("md-ctl").addEventListener("input", function (e) {
		var el = e.target, k = el.getAttribute("data-k"); if (!k) return;
		var c = (CTL[preset] || []).filter(function (x) { return x.k === k; })[0]; if (!c) return;
		var v = c.type === "select" ? el.value : +el.value; opts[k] = v;
		var lab = root.querySelector('[data-v="' + k + '"]'); if (lab) lab.textContent = fmt(v);
		if (c.live) live(c.live, v); else if (e.type === "input" && c.type !== "select") { clearTimeout(ctlT); ctlT = setTimeout(function () { setPreset(preset, opts, true); }, 180); }
		else setPreset(preset, opts, true);
		ctlExtra(); store.o = opts; save();
	});
	$("md-ctl").addEventListener("change", function (e) { if (e.target.tagName === "SELECT") { opts[e.target.getAttribute("data-k")] = e.target.value; setPreset(preset, opts, true); } });
	var ctlT = 0;
	function live(what, v) {
		if (what === "drive") { model.joints.forEach(function (j, i) { if (j.type === "drive") { var w = v * 2 * Math.PI / 60, rel = S.body(j.b).a - (j.a >= 0 ? S.body(j.a).a : 0); j.a0 = rel - w * S.t; j.w = w; } }); S.project(); return; }
		model.forces.forEach(function (f) {
			if (what === "brake" && f.type === "rspring") f.c = v;
			if ((what === "k" || what === "c") && f.type === "spring") { if (what === "k") { var load = (model.bodies[0].m + 16) * 9.81 / 2; f.L0 = ((model.H || 0.95) + 0.2 - 0.3) + load / v; } f[what] = v; }
			if (what === "torque" && f.type === "motor") f.T = -v;
			if (what === "speed" && f.type === "motor") f.wf = -v;
		});
	}

	/* ---------------- sizing ---------------- */
	function onResize() {
		var wrap = stage.parentNode, w = wrap.clientWidth || 600; dpr = Math.min(2, window.devicePixelRatio || 1);
		var h = Math.round(Math.max(300, Math.min(w * 0.62, 640)));
		wrap.setAttribute("data-mes-free", "1");
		if (window.MESStage && window.MESStage.sh) h = window.MESStage.sh(stage, h);
		if (document.fullscreenElement === wrap || wrap.classList.contains("mes-fill")) h = (window.MESStage && window.MESStage.fillH ? window.MESStage.fillH(wrap) : window.innerHeight - 140);
		stage.style.width = w + "px"; stage.style.height = h + "px"; W = w; H = h;
		var cw = Math.round(w * dpr), ch = Math.round(h * dpr); if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
		var cwr = chv.parentNode.clientWidth || w, chh = Math.max(1, plots.length) * 78 + 18; chv.style.height = chh + "px"; chv.width = Math.round(cwr * dpr); chv.height = Math.round(chh * dpr);
		draw(); drawChart();
	}

	/* ---------------- world <-> screen ---------------- */
	function sc() { return W / view.span; }
	function X(x) { return W / 2 + (x - view.cx) * sc(); }
	function Y(y) { return H / 2 - (y - view.cy) * sc(); }
	function wx(px) { return view.cx + (px - W / 2) / sc(); }
	function wy(py) { return view.cy - (py - H / 2) / sc(); }

	/* ---------------- drawing ---------------- */
	function bodyColor(b, i) { return COLORS[(b.color == null ? i : b.color) % COLORS.length]; }
	function draw() {
		if (!S) return;
		var s = sc();
		cx.setTransform(dpr, 0, 0, dpr, 0, 0);
		cx.fillStyle = "#0b0f17"; cx.fillRect(0, 0, W, H);
		/* grid */
		if (showGrid) {
			var step = Math.pow(10, Math.floor(Math.log10(view.span / 6))); if (view.span / step > 24) step *= 5; else if (view.span / step > 12) step *= 2;
			cx.strokeStyle = "rgba(148,163,184,0.09)"; cx.lineWidth = 1; cx.beginPath();
			for (var gx = Math.floor(wx(0) / step) * step; gx < wx(W); gx += step) { cx.moveTo(X(gx), 0); cx.lineTo(X(gx), H); }
			for (var gy = Math.floor(wy(H) / step) * step; gy < wy(0); gy += step) { cx.moveTo(0, Y(gy)); cx.lineTo(W, Y(gy)); }
			cx.stroke();
			cx.fillStyle = "rgba(148,163,184,0.55)"; cx.font = "11px system-ui,sans-serif"; cx.fillText(fmt(step, step < 0.1 ? 2 : step < 1 ? 1 : 0) + " m grid", 8, H - 8);
		}
		/* ground */
		var gd = model.ground;
		if (gd && gd.pts) {
			cx.beginPath(); var first = true;
			gd.pts.forEach(function (p) { if (first) { cx.moveTo(X(p[0]), Y(p[1])); first = false; } else cx.lineTo(X(p[0]), Y(p[1])); });
			var last = gd.pts[gd.pts.length - 1]; cx.lineTo(X(last[0]), H + 10); cx.lineTo(X(gd.pts[0][0]), H + 10); cx.closePath();
			cx.fillStyle = "#1b2433"; cx.fill(); cx.strokeStyle = "#5b6b84"; cx.lineWidth = 2; cx.stroke();
		}
		/* fixed parts drawn by presets */
		if (model.cyl) { var c = model.cyl; cx.fillStyle = "rgba(148,163,184,0.12)"; cx.fillRect(X(c.x0 - 0.25), Y(c.y + c.h / 2) - 6, (c.x1 - c.x0 + 0.25) * s, 6); cx.fillRect(X(c.x0 - 0.25), Y(c.y - c.h / 2), (c.x1 - c.x0 + 0.25) * s, 6); cx.fillStyle = "#64748b"; cx.fillRect(X(c.x1), Y(c.y + c.h / 2) - 6, 6, c.h * s + 12); }
		if (model.ring) { var rg = model.ring; gearShape(rg.x, rg.y, rg.r, rg.teeth, 0, true); cx.lineWidth = 2; cx.strokeStyle = "#94a3b8"; cx.stroke(); }
		if (model.frame) { var fr = model.frame; cx.strokeStyle = "#64748b"; cx.lineWidth = 6; cx.beginPath(); cx.moveTo(X(fr.x0), Y(fr.y)); cx.lineTo(X(fr.x1), Y(fr.y)); cx.stroke(); }
		/* traces */
		model.traces.forEach(function (tr, i) { var pts = trailPts[i] || []; if (pts.length < 2) return; cx.strokeStyle = "rgba(250,204,21,0.8)"; cx.lineWidth = 1.5; cx.beginPath(); pts.forEach(function (p, k) { if (k) cx.lineTo(X(p[0]), Y(p[1])); else cx.moveTo(X(p[0]), Y(p[1])); }); cx.stroke(); });
		/* belts and chains behind the bodies */
		model.joints.forEach(function (j, k) { if (j.type === "gear" && (j.kind === "belt" || j.kind === "chain")) drawBelt(j, k); });
		/* bodies, then springs over them */
		var N = model.bodies.length;
		for (var i = 0; i < N; i++) drawBody(i);
		model.forces.forEach(function (f, k) { if (f.type === "spring") drawSpring(f, k); });
		/* joints */
		model.joints.forEach(function (j, k) { drawJoint(j, k); });
		model.forces.forEach(function (f, k) { if (f.type === "motor" || f.type === "servo") motorIcon(f.a, f.b, f, sel && sel.k === "f" && sel.i === k, f.type === "servo" ? "#a78bfa" : "#f59e0b"); });
		/* trace dots */
		model.traces.forEach(function (tr) { var p = S.point(tr.b, tr.p[0], tr.p[1]); dot(p.x, p.y, 4, "#facc15"); });
		/* contacts */
		if (showF && S.contacts) S.contacts.forEach(function (c) { if (c.Fn > 1e-6) arrow(c.x, c.y, c.nx * c.Fn + -c.ny * c.Ft, c.ny * c.Fn + c.nx * c.Ft, "#22d3ee", fScale()); });
		/* robot target */
		if (model.robot) { var tg = model.robot.target; cx.strokeStyle = "#fde047"; cx.lineWidth = 2; cx.beginPath(); cx.arc(X(tg[0]), Y(tg[1]), 9, 0, 7); cx.moveTo(X(tg[0]) - 14, Y(tg[1])); cx.lineTo(X(tg[0]) + 14, Y(tg[1])); cx.moveTo(X(tg[0]), Y(tg[1]) - 14); cx.lineTo(X(tg[0]), Y(tg[1]) + 14); cx.stroke(); }
		/* mouse pull */
		if (S.grab) { var gp = S.point(S.grab.b, S.grab.lx, S.grab.ly); cx.strokeStyle = "#f8fafc"; cx.setLineDash([4, 4]); cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(X(gp.x), Y(gp.y)); cx.lineTo(X(S.grab.tx), Y(S.grab.ty)); cx.stroke(); cx.setLineDash([]); dot(S.grab.tx, S.grab.ty, 4, "#f8fafc"); }
		/* build preview */
		if (pend && pend.pt) { dot(pend.pt[0], pend.pt[1], 5, "#facc15"); if (pend.cur && (tool === "bar" || tool === "spring")) { cx.strokeStyle = "#facc15"; cx.setLineDash([6, 4]); cx.lineWidth = 2; cx.beginPath(); cx.moveTo(X(pend.pt[0]), Y(pend.pt[1])); cx.lineTo(X(pend.cur[0]), Y(pend.cur[1])); cx.stroke(); cx.setLineDash([]); } }
		$("md-badge").textContent = badge();
	}
	var fmaxSmooth = 1;
	function fScale() { return 46 / fmaxSmooth; }
	function badge() { var t = TOOLS.filter(function (x) { return x[0] === tool; })[0]; return (t ? t[3] : "") + (pend && pend.msg ? " · " + pend.msg : ""); }
	function dot(x, y, r, col) { cx.fillStyle = col; cx.beginPath(); cx.arc(X(x), Y(y), r, 0, 7); cx.fill(); }
	function arrow(x, y, fx, fy, col, k) {
		var L = Math.hypot(fx, fy) * k; if (L < 3) return; L = Math.min(L, 160);
		var a = Math.atan2(-fy, fx), x0 = X(x), y0 = Y(y), x1 = x0 + L * Math.cos(a), y1 = y0 + L * Math.sin(a);
		cx.strokeStyle = col; cx.fillStyle = col; cx.lineWidth = 2.5; cx.beginPath(); cx.moveTo(x0, y0); cx.lineTo(x1, y1); cx.stroke();
		cx.beginPath(); cx.moveTo(x1, y1); cx.lineTo(x1 - 9 * Math.cos(a - 0.4), y1 - 9 * Math.sin(a - 0.4)); cx.lineTo(x1 - 9 * Math.cos(a + 0.4), y1 - 9 * Math.sin(a + 0.4)); cx.closePath(); cx.fill();
	}
	function gearShape(x0, y0, r, n, a, inner) {
		var m = Math.max(0.006, 2 * Math.PI * r / n * 0.32), k, steps = n * 4;
		cx.beginPath();
		for (k = 0; k <= steps; k++) { var t = a + k / steps * 2 * Math.PI, ph = k % 4, rr = (ph === 0 || ph === 1) ? r + (inner ? -m : m) : r - (inner ? -m : m) * 0.9; var px = X(x0 + rr * Math.cos(t)), py = Y(y0 + rr * Math.sin(t)); if (k) cx.lineTo(px, py); else cx.moveTo(px, py); }
		cx.closePath();
	}
	function drawBody(i) {
		var b = model.bodies[i], st = S.body(i), s = sc(), col = bodyColor(b, i), isSel = sel && sel.k === "b" && sel.i === i;
		cx.save(); cx.translate(X(st.x), Y(st.y)); cx.rotate(-st.a);
		cx.lineWidth = isSel ? 3 : 1.5; cx.strokeStyle = isSel ? "#fff" : "rgba(255,255,255,0.35)";
		if (b.shape === "bar") {
			var L = b.L * s, w = Math.max(5, (b.w || 0.04) * s);
			roundRect(-L / 2 - w / 2, -w / 2, L + w, w, w / 2); cx.fillStyle = col; cx.globalAlpha = 0.9; cx.fill(); cx.globalAlpha = 1; cx.stroke();
			if (b.carrier) { for (var c = 1; c < b.carrier; c++) { cx.save(); cx.rotate(-c * 2 * Math.PI / b.carrier); roundRect(-w / 2, -w / 2, L / 2 + w / 2, w, w / 2); cx.fillStyle = col; cx.fill(); cx.restore(); } }
		} else if (b.shape === "box") {
			var bw = b.w * s, bh = b.h * s; roundRect(-bw / 2, -bh / 2, bw, bh, Math.min(6, bw / 6)); cx.fillStyle = col; cx.globalAlpha = 0.85; cx.fill(); cx.globalAlpha = 1; cx.stroke();
		} else {
			cx.restore(); cx.save();
			var r = b.r;
			if (b.kind === "gear" || b.kind === "sprocket") { gearShape(st.x, st.y, r, b.teeth || Math.max(8, Math.round(r * 120)), st.a, false); cx.fillStyle = col; cx.globalAlpha = 0.85; cx.fill(); cx.globalAlpha = 1; cx.lineWidth = isSel ? 3 : 1.2; cx.strokeStyle = isSel ? "#fff" : "rgba(255,255,255,0.4)"; cx.stroke(); }
			else { cx.beginPath(); cx.arc(X(st.x), Y(st.y), r * s, 0, 7); cx.fillStyle = b.kind === "wheel" ? "#1f2937" : col; cx.fill(); cx.lineWidth = b.kind === "wheel" ? Math.max(3, 0.06 * s) : (isSel ? 3 : 1.5); cx.strokeStyle = b.kind === "wheel" ? (isSel ? "#fff" : "#475569") : (isSel ? "#fff" : "rgba(255,255,255,0.4)"); cx.stroke(); if (b.kind === "wheel") { cx.beginPath(); cx.arc(X(st.x), Y(st.y), r * s * 0.55, 0, 7); cx.fillStyle = col; cx.fill(); } }
			(b.rims || []).forEach(function (rm) { if (rm.kind === "sprocket") gearShape(st.x, st.y, rm.r, rm.teeth || 10, st.a, false); else { cx.beginPath(); cx.arc(X(st.x), Y(st.y), rm.r * s, 0, 7); } cx.fillStyle = "#334155"; cx.fill(); cx.lineWidth = 1.2; cx.strokeStyle = "rgba(255,255,255,0.5)"; cx.stroke(); });
			/* spokes so the turning shows */
			cx.strokeStyle = "rgba(255,255,255,0.75)"; cx.lineWidth = 2; cx.beginPath();
			for (var k = 0; k < 3; k++) { var t = st.a + k * 2 * Math.PI / 3, rr2 = r * 0.5; cx.moveTo(X(st.x), Y(st.y)); cx.lineTo(X(st.x + rr2 * Math.cos(t)), Y(st.y + rr2 * Math.sin(t))); }
			cx.stroke();
			if (b.arm) { var ta = st.a; cx.strokeStyle = "#fde68a"; cx.lineWidth = 4; cx.beginPath(); cx.moveTo(X(st.x), Y(st.y)); cx.lineTo(X(st.x + (r + b.arm) * Math.cos(ta)), Y(st.y + (r + b.arm) * Math.sin(ta))); cx.stroke(); }
		}
		cx.restore();
	}
	function roundRect(x, y, w, h, r) { cx.beginPath(); cx.moveTo(x + r, y); cx.arcTo(x + w, y, x + w, y + h, r); cx.arcTo(x + w, y + h, x, y + h, r); cx.arcTo(x, y + h, x, y, r); cx.arcTo(x, y, x + w, y, r); cx.closePath(); }
	function center(b) { if (b < 0) return { x: 0, y: 0, a: 0 }; return S.body(b); }
	function drawBelt(j, k) {
		var A = center(j.a), B = center(j.b), r1 = j.ra, r2 = j.rb, d = Math.hypot(B.x - A.x, B.y - A.y); if (d <= Math.abs(r1 - r2) + 1e-6) return;
		var phi = Math.atan2(B.y - A.y, B.x - A.x), al = Math.acos((r1 - r2) / d), isSel = sel && sel.k === "j" && sel.i === k;
		cx.strokeStyle = j.kind === "chain" ? "#cbd5e1" : "#78716c"; cx.lineWidth = j.kind === "chain" ? 4 : 5; if (isSel) cx.strokeStyle = "#fff";
		if (j.kind === "chain") { cx.setLineDash([5, 4]); cx.lineDashOffset = -(r1 * A.a) * sc(); }
		cx.beginPath();
		[1, -1].forEach(function (sg) { var n = phi + sg * al; cx.moveTo(X(A.x + r1 * Math.cos(n)), Y(A.y + r1 * Math.sin(n))); cx.lineTo(X(B.x + r2 * Math.cos(n)), Y(B.y + r2 * Math.sin(n))); });
		cx.stroke();
		cx.beginPath(); cx.arc(X(A.x), Y(A.y), r1 * sc(), -(phi + al), -(phi - al) + 0, false); cx.stroke();
		cx.beginPath(); cx.arc(X(B.x), Y(B.y), r2 * sc(), -(phi - al), -(phi + al), false); cx.stroke();
		cx.setLineDash([]);
	}
	function drawSpring(f, k) {
		var A = S.point(f.a, f.pa[0], f.pa[1]), B = S.point(f.b, f.pb[0], f.pb[1]), x0 = X(A.x), y0 = Y(A.y), x1 = X(B.x), y1 = Y(B.y), L = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / L, uy = (y1 - y0) / L, isSel = sel && sel.k === "f" && sel.i === k;
		var coils = 9, amp = Math.max(5, Math.min(12, L * 0.08));
		cx.strokeStyle = isSel ? "#fff" : "#facc15"; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(x0, y0);
		var a0 = 0.15, a1 = 0.75;
		cx.lineTo(x0 + ux * L * a0, y0 + uy * L * a0);
		for (var i = 1; i < coils * 2; i++) { var t = a0 + (a1 - a0) * i / (coils * 2), sgn = i % 2 ? 1 : -1; cx.lineTo(x0 + ux * L * t - uy * amp * sgn, y0 + uy * L * t + ux * amp * sgn); }
		cx.lineTo(x0 + ux * L * a1, y0 + uy * L * a1); cx.lineTo(x1, y1); cx.stroke();
		if (f.c > 0) { var m1 = 0.8, w = 6; cx.fillStyle = "#475569"; cx.save(); cx.translate(x0 + ux * L * m1, y0 + uy * L * m1); cx.rotate(Math.atan2(uy, ux)); cx.fillRect(-L * 0.06, -w, L * 0.12, 2 * w); cx.restore(); }
		dot(A.x, A.y, 3, "#facc15"); dot(B.x, B.y, 3, "#facc15");
	}
	function drawJoint(j, k) {
		var isSel = sel && sel.k === "j" && sel.i === k, pr = Math.max(3.5, Math.min(7, 0.012 * sc()));
		if (j.type === "pin" || j.type === "weld") {
			var p = S.point(j.b, j.pb[0], j.pb[1]);
			if (j.a < 0) { /* ground pivot: a little triangle */ cx.fillStyle = "#64748b"; cx.beginPath(); cx.moveTo(X(p.x), Y(p.y)); cx.lineTo(X(p.x) - 10, Y(p.y) + 16); cx.lineTo(X(p.x) + 10, Y(p.y) + 16); cx.closePath(); cx.fill(); }
			if (j.type === "weld") { cx.fillStyle = isSel ? "#fff" : "#e2e8f0"; cx.fillRect(X(p.x) - pr, Y(p.y) - pr, 2 * pr, 2 * pr); }
			else { cx.beginPath(); cx.arc(X(p.x), Y(p.y), pr, 0, 7); cx.fillStyle = "#0b0f17"; cx.fill(); cx.lineWidth = isSel ? 3 : 2; cx.strokeStyle = isSel ? "#fff" : "#e2e8f0"; cx.stroke(); }
			if (showF) { var r = S.reaction(k); arrow(p.x, p.y, -r.fx, -r.fy, "#f43f5e", fScale()); }
		} else if (j.type === "slider") {
			var q = S.point(j.b, j.pb[0], j.pb[1]), aa = j.a >= 0 ? S.body(j.a).a : 0, ux = Math.cos(aa) * j.ax[0] - Math.sin(aa) * j.ax[1], uy = Math.sin(aa) * j.ax[0] + Math.cos(aa) * j.ax[1];
			if (!model.cyl) { var a0 = S.point(j.a, j.pa[0], j.pa[1]); cx.strokeStyle = isSel ? "#fff" : "#64748b"; cx.lineWidth = 2; cx.setLineDash([8, 5]); cx.beginPath(); cx.moveTo(X(a0.x - ux * 2), Y(a0.y - uy * 2)); cx.lineTo(X(a0.x + ux * 2), Y(a0.y + uy * 2)); cx.stroke(); cx.setLineDash([]); }
			cx.fillStyle = isSel ? "#fff" : "#cbd5e1"; cx.save(); cx.translate(X(q.x), Y(q.y)); cx.rotate(-Math.atan2(uy, ux)); cx.fillRect(-9, -3, 18, 6); cx.restore();
		} else if (j.type === "rod") {
			var A = S.point(j.a, j.pa[0], j.pa[1]), B = S.point(j.b, j.pb[0], j.pb[1]);
			cx.strokeStyle = isSel ? "#fff" : "#cbd5e1"; cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(X(A.x), Y(A.y)); cx.lineTo(X(B.x), Y(B.y)); cx.stroke(); dot(A.x, A.y, 3, "#cbd5e1");
		} else if (j.type === "drive") motorIcon(j.a, j.b, j, isSel, "#f59e0b");
		else if (j.type === "gear" && j.kind === "gear" && isSel) { var c1 = center(j.a), c2 = center(j.b); cx.strokeStyle = "#fff"; cx.setLineDash([3, 3]); cx.beginPath(); cx.moveTo(X(c1.x), Y(c1.y)); cx.lineTo(X(c2.x), Y(c2.y)); cx.stroke(); cx.setLineDash([]); }
	}
	/* motor icon: an arc with an arrow around the pin joining a and b */
	function motorIcon(a, b, d, isSel, col) {
		var pj = model.joints.filter(function (j) { return (j.type === "pin") && ((j.a === a && j.b === b) || (j.a === b && j.b === a)); })[0], p;
		if (pj) p = S.point(pj.b, pj.pb[0], pj.pb[1]); else p = center(b);
		var r = 15, t0 = S.t * 2 * Math.sign((d.w || d._w || 1));
		cx.strokeStyle = isSel ? "#fff" : col; cx.lineWidth = 2.5; cx.beginPath(); cx.arc(X(p.x), Y(p.y), r, t0, t0 + 4.2); cx.stroke();
		var ea = t0 + 4.2, ex = X(p.x) + r * Math.cos(ea), ey = Y(p.y) + r * Math.sin(ea);
		cx.fillStyle = cx.strokeStyle; cx.beginPath(); cx.moveTo(ex, ey); cx.lineTo(ex + 7 * Math.cos(ea + 2.4), ey + 7 * Math.sin(ea + 2.4)); cx.lineTo(ex + 7 * Math.cos(ea - 0.8), ey + 7 * Math.sin(ea - 0.8)); cx.closePath(); cx.fill();
	}

	/* ---------------- signals for the chart ---------------- */
	function bodyName(i) { return i < 0 ? "Ground" : (model.bodies[i].name || ("Body " + (i + 1))); }
	function jointName(j, i) { return j.name || ({ pin: "Pin", weld: "Weld", slider: "Slider", rod: "Rod", gear: j.kind === "gear" ? "Gear mesh" : j.kind === "belt" ? "Belt" : j.kind === "chain" ? "Chain" : "Ring mesh", drive: "Motor (fixed speed)" }[j.type] || j.type) + " " + (i + 1); }
	function forceName(f, i) { return f.name || ({ spring: "Spring", rspring: "Rotary damper", motor: "DC motor", servo: "Servo", load: "Load" }[f.type] || f.type) + " " + (i + 1); }
	function signals() {
		var out = [["e:ke", "Kinetic energy", "J"], ["e:pe", "Gravity energy", "J"], ["e:se", "Spring energy", "J"], ["e:total", "Total energy", "J"], ["e:work", "Work put in", "J"], ["e:drift", "Constraint error", "m"]];
		model.bodies.forEach(function (b, i) { var n = bodyName(i); out.push(["b:" + i + ":x", n + ": x", "m"], ["b:" + i + ":y", n + ": y", "m"], ["b:" + i + ":a", n + ": angle", "°"], ["b:" + i + ":vx", n + ": speed x", "m/s"], ["b:" + i + ":v", n + ": speed", "m/s"], ["b:" + i + ":w", n + ": spin", "rpm"]); if (b.contact) out.push(["c:" + i, n + ": contact force", "N"]); });
		model.joints.forEach(function (j, i) { var n = jointName(j, i); if (j.type === "drive") out.push(["j:" + i + ":T", n + ": torque", "N m"], ["j:" + i + ":P", n + ": power", "W"]); else if (j.type === "gear") out.push(["j:" + i + ":F", n + ": tooth / belt force", "N"]); else if (j.type === "slider") out.push(["j:" + i + ":N", n + ": side force", "N"]); else out.push(["j:" + i + ":F", n + ": force", "N"]); if (j.type === "weld") out.push(["j:" + i + ":T", n + ": bending torque", "N m"]); });
		model.forces.forEach(function (f, i) { var n = forceName(f, i); if (f.type === "spring") out.push(["f:" + i + ":F", n + ": force", "N"], ["f:" + i + ":L", n + ": length", "m"]); else if (f.type !== "load") out.push(["f:" + i + ":T", n + ": torque", "N m"]); });
		return out;
	}
	function value(id) {
		var p = id.split(":"), i = +p[1];
		if (p[0] === "e") { var e = curE || S.energy(); if (p[1] === "drift") return S.drift || 0; return e[p[1]]; }
		if (p[0] === "b") { if (i >= model.bodies.length) return NaN; var b = S.body(i); if (p[2] === "a") return b.a * 180 / Math.PI; if (p[2] === "v") return Math.hypot(b.vx, b.vy); if (p[2] === "w") return b.w * 60 / (2 * Math.PI); return b[p[2]]; }
		if (p[0] === "c") { var s = 0; (S.contacts || []).forEach(function (c) { if (c.b === i || c.o === i) s += Math.hypot(c.Fn, c.Ft); }); return s; }
		if (p[0] === "j") { if (i >= model.joints.length) return NaN; var r = S.reaction(i), j = model.joints[i]; if (p[2] === "P") { var w = S.body(j.b).w - (j.a >= 0 ? S.body(j.a).w : 0); return r.T * w; } if (p[2] === "N") return r.N; return p[2] === "T" ? r.T : r.F; }
		if (p[0] === "f") { var f = model.forces[i]; if (!f) return NaN; if (p[2] === "F") return f._F || 0; if (p[2] === "L") return f._L || 0; return f._T || 0; }
		return NaN;
	}
	var curE = null;
	function sample() {
		curE = S.energy();
		var row = [S.t]; plots.forEach(function (id) { row.push(value(id)); }); hist.push(row);
		var tmax = 10; while (hist.length > 2 && hist[0][0] < S.t - tmax) hist.shift();
		if (hist.length > 4000) hist.splice(0, hist.length - 4000);
	}
	function drawChart() {
		var w = chv.width / dpr, h = chv.height / dpr; chx.setTransform(dpr, 0, 0, dpr, 0, 0); chx.clearRect(0, 0, w, h);
		var dark = document.body.classList.contains("dark-mode"), sig = signals(), lab = {}; sig.forEach(function (s) { lab[s[0]] = s; });
		if (!plots.length) { chx.fillStyle = dark ? "#9aa5bb" : "#556"; chx.font = "13px system-ui,sans-serif"; chx.fillText("Pick something to plot from the list above.", 12, 30); return; }
		var ph = 78, padL = 56, t1 = hist.length ? hist[hist.length - 1][0] : 0, t0 = Math.max(0, t1 - 10);
		plots.forEach(function (id, k) {
			var y0 = 6 + k * ph, col = COLORS[k % COLORS.length], lo = Infinity, hi = -Infinity;
			hist.forEach(function (r) { var v = r[k + 1]; if (isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } });
			if (!isFinite(lo)) { lo = 0; hi = 1; } if (hi - lo < 1e-9 * Math.max(1, Math.abs(hi))) { lo -= 0.5 * (Math.abs(lo) || 1) * 0.01 + 1e-9; hi += 0.5 * (Math.abs(hi) || 1) * 0.01 + 1e-9; }
			var pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
			chx.strokeStyle = dark ? "#333a46" : "#e2e8f0"; chx.lineWidth = 1; chx.strokeRect(padL, y0, w - padL - 6, ph - 12);
			if (lo < 0 && hi > 0) { var zy = y0 + (ph - 12) * (hi / (hi - lo)); chx.beginPath(); chx.moveTo(padL, zy); chx.lineTo(w - 6, zy); chx.stroke(); }
			chx.fillStyle = dark ? "#c9ced6" : "#334"; chx.font = "11px system-ui,sans-serif";
			chx.fillText(fmt(hi), 4, y0 + 10); chx.fillText(fmt(lo), 4, y0 + ph - 14);
			var L = lab[id], last = hist.length ? hist[hist.length - 1][k + 1] : NaN;
			chx.fillStyle = col; chx.font = "bold 12px system-ui,sans-serif"; chx.fillText((L ? L[1] : id) + " = " + fmt(last) + " " + (L ? L[2] : ""), padL + 6, y0 + 14);
			chx.strokeStyle = col; chx.lineWidth = 1.8; chx.beginPath(); var st = false;
			hist.forEach(function (r) { var v = r[k + 1]; if (!isFinite(v)) return; var px = padL + (r[0] - t0) / 10 * (w - padL - 6), py = y0 + (ph - 12) * (hi - v) / (hi - lo); if (st) chx.lineTo(px, py); else { chx.moveTo(px, py); st = true; } });
			chx.stroke();
		});
		chx.fillStyle = dark ? "#9aa5bb" : "#667"; chx.font = "11px system-ui,sans-serif"; chx.fillText("last 10 s · t = " + fmt(t1, 2) + " s", padL, h - 3);
	}
	function renderPlotPick() {
		var sig = signals(), sel_ = $("md-plotadd");
		plots = plots.filter(function (id) { return sig.some(function (s) { return s[0] === id; }); });
		sel_.innerHTML = '<option value="">＋ Add to the chart…</option>' + sig.map(function (s) { return '<option value="' + s[0] + '"' + (plots.indexOf(s[0]) >= 0 ? " disabled" : "") + ">" + esc(s[1]) + " (" + esc(s[2]) + ")</option>"; }).join("");
		if (window.MESSelect && !sel_._mss) { try { window.MESSelect.enhance(sel_, { placeholder: "Find a value…", noun: "values" }); sel_._mss = 1; } catch (e) { /* fine */ } }
		else if (sel_._mss && window.MESSelect && window.MESSelect.refresh) window.MESSelect.refresh(sel_);
		var lab = {}; sig.forEach(function (s) { lab[s[0]] = s; });
		$("md-plots").innerHTML = plots.map(function (id, k) { return '<span class="md-pchip" style="--c:' + COLORS[k % COLORS.length] + '">' + esc(lab[id] ? lab[id][1] : id) + ' <button type="button" data-rm="' + id + '" aria-label="Remove from the chart">×</button></span>'; }).join("");
		hist = []; onResize();
	}
	$("md-plotadd").addEventListener("change", function () { var v = this.value; if (v && plots.indexOf(v) < 0) { if (plots.length >= 5) plots.shift(); plots.push(v); } this.value = ""; renderPlotPick(); });
	$("md-plots").addEventListener("click", function (e) { var b = e.target.closest("[data-rm]"); if (b) { plots = plots.filter(function (x) { return x !== b.getAttribute("data-rm"); }); renderPlotPick(); } });
	$("md-csv").addEventListener("click", function () {
		var sig = signals(), lab = {}; sig.forEach(function (s) { lab[s[0]] = s; });
		var csv = ["t (s)," + plots.map(function (id) { return '"' + (lab[id] ? lab[id][1] + " (" + lab[id][2] + ")" : id) + '"'; }).join(",")].concat(hist.map(function (r) { return r.map(function (v) { return +(+v).toPrecision(8); }).join(","); })).join("\n");
		var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "multibody-" + preset + ".csv"; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
	});

	/* ---------------- readouts ---------------- */
	function readouts() {
		var e = curE || S.energy(); if (E0 == null) E0 = e.total - e.work;
		$("md-r-t").textContent = fmt(S.t, 2) + " s";
		var d = M.dof(model); $("md-r-dof").textContent = d < 0 ? "0 (" + (-d) + " extra)" : String(d); $("md-r-dofs").textContent = d === 0 ? "fully driven: the motors set every position" : d < 0 ? "some joints repeat others (handled)" : "free ways to move";
		$("md-r-c").textContent = fmt(S.drift || 0) + " m"; $("md-r-e").textContent = fmt(e.total) + " J";
		var bal = e.total - e.work - E0, scale = Math.max(Math.abs(E0), Math.abs(e.ke) + Math.abs(e.se) + 1e-9);
		$("md-r-es").textContent = "balance (energy − work put in) changed by " + fmt(100 * bal / scale, 4) + " %";
	}

	/* ---------------- inspector ---------------- */
	function renderInsp() {
		var box = $("md-insp"), h = "";
		if (!sel) { box.innerHTML = '<p class="tu-note">Click a part in the picture to see its numbers and change it. Pins, springs and belts can be clicked too.</p>'; return; }
		if (sel.k === "b") {
			var b = model.bodies[sel.i]; if (!b) { sel = null; return renderInsp(); }
			h += "<h3>" + esc(bodyName(sel.i)) + "</h3>";
			h += '<div class="tu-field"><span class="tu-label">Mass: <b data-iv="m">' + fmt(b.m) + '</b> kg</span><input type="range" data-ip="m" min="0.05" max="' + Math.max(20, b.m * 3) + '" step="0.05" value="' + b.m + '"></div>';
			h += '<label class="md-check"><input type="checkbox" data-ip="contact"' + (b.contact ? " checked" : "") + "> Touches the floor / other balls</label>";
			h += '<div class="md-live" id="md-ilive"></div>';
			h += '<div class="md-ibtns"><button type="button" class="tu-btn tu-btn--ghost" data-plot="b:' + sel.i + ':v">Plot its speed</button><button type="button" class="tu-btn tu-btn--ghost" data-plot="b:' + sel.i + ':a">Plot its angle</button><button type="button" class="tu-btn tu-btn--ghost" data-del="1">Delete</button></div>';
		} else if (sel.k === "j") {
			var j = model.joints[sel.i]; if (!j) { sel = null; return renderInsp(); }
			h += "<h3>" + esc(jointName(j, sel.i)) + "</h3><p class=\"tu-note\">Joins " + esc(bodyName(j.a)) + " and " + esc(bodyName(j.b)) + ".</p>";
			if (j.type === "drive") h += '<div class="tu-field"><span class="tu-label">Speed: <b data-iv="rpm">' + fmt(j.w * 60 / 2 / Math.PI) + '</b> rpm</span><input type="range" data-ip="rpm" min="-300" max="300" step="5" value="' + (j.w * 60 / 2 / Math.PI) + '"></div>';
			if (j.type === "pin") h += '<div class="md-ibtns"><button type="button" class="tu-btn tu-btn--ghost" data-motor="1">Add a motor here</button></div>';
			h += '<div class="md-live" id="md-ilive"></div>';
			var plotId = j.type === "drive" ? "j:" + sel.i + ":T" : j.type === "slider" ? "j:" + sel.i + ":N" : "j:" + sel.i + ":F";
			h += '<div class="md-ibtns"><button type="button" class="tu-btn tu-btn--ghost" data-plot="' + plotId + '">Plot its force</button><button type="button" class="tu-btn tu-btn--ghost" data-del="1">Delete</button></div>';
		} else {
			var f = model.forces[sel.i]; if (!f) { sel = null; return renderInsp(); }
			h += "<h3>" + esc(forceName(f, sel.i)) + "</h3>";
			if (f.type === "spring") {
				h += sl("k", "Stiffness", f.k, 1, Math.max(5000, f.k * 4), "N/m") + sl("c", "Damper", f.c || 0, 0, Math.max(50, (f.c || 0) * 4), "N s/m") + sl("L0", "Free length", f.L0, 0, Math.max(1, f.L0 * 3), "m");
			} else if (f.type === "motor") { h += sl("T", "Stall torque", f.T, -Math.max(50, Math.abs(f.T) * 4), Math.max(50, Math.abs(f.T) * 4), "N m") + sl("wf", "No-load speed", f.wf, -100, 100, "rad/s"); }
			else if (f.type === "rspring") { h += sl("k", "Stiffness", f.k || 0, 0, 500, "N m/rad") + sl("c", "Damping", f.c || 0, 0, 30, "N m s"); }
			else if (f.type === "servo") { h += sl("kp", "Stiffness", f.kp, 0, 15000, "N m/rad") + sl("kd", "Damping", f.kd, 0, 1000, "N m s"); }
			h += '<div class="md-live" id="md-ilive"></div><div class="md-ibtns"><button type="button" class="tu-btn tu-btn--ghost" data-plot="f:' + sel.i + ':' + (f.type === "spring" ? "F" : "T") + '">Plot it</button><button type="button" class="tu-btn tu-btn--ghost" data-del="1">Delete</button></div>';
		}
		box.innerHTML = h;
	}
	function sl(k, label, v, mn, mx, unit) { var st = (mx - mn) / 200; return '<div class="tu-field"><span class="tu-label">' + label + ': <b data-iv="' + k + '">' + fmt(v) + "</b> " + unit + '</span><input type="range" data-ip="' + k + '" min="' + mn + '" max="' + mx + '" step="' + st + '" value="' + v + '"></div>'; }
	function liveInsp() {
		var el = $("md-ilive"); if (!el || !sel) return; var t = "";
		if (sel.k === "b") { var b = S.body(sel.i); t = "Position " + fmt(b.x, 3) + ", " + fmt(b.y, 3) + " m · angle " + fmt(b.a * 180 / Math.PI, 1) + "° · speed " + fmt(Math.hypot(b.vx, b.vy)) + " m/s · spin " + fmt(b.w * 60 / 2 / Math.PI) + " rpm"; }
		else if (sel.k === "j") { var r = S.reaction(sel.i), j = model.joints[sel.i]; t = j.type === "drive" ? "Torque " + fmt(r.T) + " N m" : j.type === "slider" ? "Side force " + fmt(r.N) + " N · holding torque " + fmt(r.T) + " N m" : j.type === "gear" ? "Tooth / belt force " + fmt(r.F) + " N · torque on " + esc(bodyName(j.a)) + " " + fmt(r.T) + " N m" : "Force " + fmt(r.F) + " N" + (j.type === "weld" ? " · bending torque " + fmt(r.T) + " N m" : ""); }
		else { var f = model.forces[sel.i]; t = f.type === "spring" ? "Force " + fmt(f._F || 0) + " N (+ = pulling) · length " + fmt(f._L || 0, 3) + " m" : "Torque " + fmt(f._T || 0) + " N m · relative spin " + fmt((f._w || 0) * 60 / 2 / Math.PI) + " rpm"; }
		el.textContent = t;
	}
	$("md-insp").addEventListener("input", function (e) {
		var k = e.target.getAttribute("data-ip"); if (!k || !sel) return; var v = e.target.type === "checkbox" ? e.target.checked : +e.target.value;
		var lab = root.querySelector('[data-iv="' + k + '"]'); if (lab) lab.textContent = fmt(+v);
		if (sel.k === "b") { model.bodies[sel.i][k] = v; if (k === "m") { delete model.bodies[sel.i].I; } rebuild(); }
		else if (sel.k === "j") { var j = model.joints[sel.i]; if (k === "rpm") { var w = v * 2 * Math.PI / 60, rel = S.body(j.b).a - (j.a >= 0 ? S.body(j.a).a : 0); j.a0 = rel - w * S.t; j.w = w; } }
		else { model.forces[sel.i][k] = v; }
	});
	$("md-insp").addEventListener("change", function (e) { if (e.target.type === "checkbox") { model.bodies[sel.i].contact = e.target.checked; if (e.target.checked && !model.ground) model.ground = { pts: [[-50, 0], [50, 0]], k: 1e5, zeta: 0.3, mu: 0.7 }; rebuild(); } });
	$("md-insp").addEventListener("click", function (e) {
		var p = e.target.closest("[data-plot]"); if (p) { var id = p.getAttribute("data-plot"); if (plots.indexOf(id) < 0) { if (plots.length >= 5) plots.shift(); plots.push(id); renderPlotPick(); } return; }
		if (e.target.closest("[data-del]")) { del(sel); return; }
		if (e.target.closest("[data-motor]")) { var j = model.joints[sel.i]; model.forces.push({ type: "motor", name: "DC motor", a: j.a, b: j.b, T: 20, wf: 2 * Math.PI }); rebuild(); }
	});

	/* ---------------- parts list ---------------- */
	function renderParts() {
		var h = '<table class="tu-table md-parts"><thead><tr><th>Part</th><th>Kind</th><th>Details</th></tr></thead><tbody>';
		model.bodies.forEach(function (b, i) { h += '<tr data-s="b:' + i + '"><td><i style="background:' + bodyColor(b, i) + '"></i>' + esc(bodyName(i)) + "</td><td>" + ({ bar: "Bar", box: "Block", disc: b.kind === "wheel" ? "Wheel" : b.kind === "gear" ? "Gear" : b.kind === "ball" ? "Ball" : b.kind === "sprocket" ? "Sprocket" : "Disc" }[b.shape]) + "</td><td>" + fmt(b.m) + " kg · I = " + fmt(M.inertia(b), 4) + " kg m²" + (b.shape === "bar" ? " · " + fmt(b.L, 3) + " m long" : b.shape === "disc" ? " · r " + fmt(b.r, 3) + " m" : "") + "</td></tr>"; });
		model.joints.forEach(function (j, i) { h += '<tr data-s="j:' + i + '"><td>' + esc(jointName(j, i)) + "</td><td>" + ({ pin: "Revolute (pin)", weld: "Fixed (weld)", slider: "Prismatic (slider)", rod: "Distance (rod)", gear: "Gear / belt / chain", drive: "Motion driver" }[j.type]) + "</td><td>" + esc(bodyName(j.a)) + " ↔ " + esc(bodyName(j.b)) + " · removes " + M.rowsOf(j) + "</td></tr>"; });
		model.forces.forEach(function (f, i) { h += '<tr data-s="f:' + i + '"><td>' + esc(forceName(f, i)) + "</td><td>" + ({ spring: "Spring-damper", rspring: "Rotary spring-damper", motor: "DC motor", servo: "Servo", load: "Force" }[f.type]) + "</td><td>" + (f.type === "spring" ? "k " + fmt(f.k) + " N/m · c " + fmt(f.c || 0) + " N s/m" : f.type === "motor" ? "stall " + fmt(Math.abs(f.T)) + " N m" : f.type === "servo" ? "kp " + fmt(f.kp) : "") + "</td></tr>"; });
		h += "</tbody></table>";
		$("md-parts").innerHTML = h; $("md-parts-n").textContent = model.bodies.length + " bodies · " + model.joints.length + " joints · " + model.forces.length + " force elements · " + M.dof(model) + " degrees of freedom";
	}
	$("md-parts").addEventListener("click", function (e) { var tr = e.target.closest("tr[data-s]"); if (!tr) return; var p = tr.getAttribute("data-s").split(":"); sel = { k: p[0], i: +p[1] }; renderInsp(); draw(); });

	/* ---------------- building ---------------- */
	var TOOLS = [["move", "✋", "Move", "Click to pick · drag to pull"], ["bar", "▬", "Bar", "Drag to draw a bar (ends pin to parts under them)"], ["box", "■", "Block", "Click to place a block"], ["wheel", "◉", "Wheel", "Click to place a wheel"], ["pin", "◎", "Pin", "Click where two parts overlap (one part = pin it to the ground)"], ["weld", "▣", "Weld", "Click where parts overlap to fix them together"], ["slider", "⇔", "Slider", "Click a part: it can only slide along its own length"], ["spring", "〰", "Spring", "Click the two ends of a spring-damper"], ["motor", "↻", "Motor", "Click a pin to put a motor on it"], ["gear", "⚙", "Gear", "Click two round parts to mesh them"], ["belt", "∞", "Belt", "Click two round parts to join them with a belt"], ["del", "🗑", "Delete", "Click a part, joint or spring to delete it"]];
	$("md-tools").innerHTML = TOOLS.map(function (t) { return '<button type="button" data-t="' + t[0] + '" title="' + esc(t[3]) + '" aria-pressed="' + (t[0] === tool ? "true" : "false") + '"><span aria-hidden="true">' + t[1] + "</span> " + t[2] + "</button>"; }).join("");
	$("md-tools").addEventListener("click", function (e) { var b = e.target.closest("button[data-t]"); if (!b) return; setTool(b.getAttribute("data-t")); });
	function setTool(t) { tool = t; pend = null; document.querySelectorAll("#md-tools button").forEach(function (x) { x.setAttribute("aria-pressed", x.getAttribute("data-t") === t ? "true" : "false"); }); cv.style.cursor = t === "move" ? "grab" : "crosshair"; draw(); }
	function bodiesAt(x, y) {
		var out = [];
		for (var i = model.bodies.length - 1; i >= 0; i--) {
			var b = model.bodies[i], st = S.body(i), c = Math.cos(st.a), s = Math.sin(st.a), dx = x - st.x, dy = y - st.y, lx = c * dx + s * dy, ly = -s * dx + c * dy, tol = 6 / sc();
			var hit = b.shape === "bar" ? (Math.abs(lx) <= b.L / 2 + (b.w || 0.04) / 2 + tol && Math.abs(ly) <= (b.w || 0.04) / 2 + tol) : b.shape === "box" ? (Math.abs(lx) <= b.w / 2 + tol && Math.abs(ly) <= b.h / 2 + tol) : Math.hypot(lx, ly) <= b.r + tol;
			if (hit) out.push(i);
		}
		return out;
	}
	function jointAt(x, y) {
		var best = -1, bd = 12 / sc();
		model.joints.forEach(function (j, k) { if (j.type !== "pin" && j.type !== "weld" && j.type !== "slider" && j.type !== "drive") return; var p = j.type === "drive" ? jointPoint(j) : S.point(j.b, j.pb[0], j.pb[1]); if (!p) return; var d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = k; } });
		return best;
	}
	function jointPoint(j) { var pj = model.joints.filter(function (q) { return q.type === "pin" && ((q.a === j.a && q.b === j.b) || (q.a === j.b && q.b === j.a)); })[0]; return pj ? S.point(pj.b, pj.pb[0], pj.pb[1]) : center(j.b); }
	function springAt(x, y) {
		var best = -1, bd = 8 / sc();
		model.forces.forEach(function (f, k) {
			if (f.type === "spring") { var A = S.point(f.a, f.pa[0], f.pa[1]), B = S.point(f.b, f.pb[0], f.pb[1]), ex = B.x - A.x, ey = B.y - A.y, l2 = ex * ex + ey * ey || 1, t = Math.max(0, Math.min(1, ((x - A.x) * ex + (y - A.y) * ey) / l2)), d = Math.hypot(A.x + t * ex - x, A.y + t * ey - y); if (d < bd) { bd = d; best = k; } }
			else if (f.type === "motor" || f.type === "servo") { var p = jointPoint(f); if (p) { var d2 = Math.hypot(p.x - x, p.y - y); if (Math.abs(d2 - 15 / sc()) < bd) { bd = Math.abs(d2 - 15 / sc()); best = k; } } }
		});
		return best;
	}
	function beltAt(x, y) { var best = -1; model.joints.forEach(function (j, k) { if (j.type !== "gear") return; var A = center(j.a), B = center(j.b), ex = B.x - A.x, ey = B.y - A.y, l2 = ex * ex + ey * ey || 1, t = Math.max(0, Math.min(1, ((x - A.x) * ex + (y - A.y) * ey) / l2)); if (Math.hypot(A.x + t * ex - x, A.y + t * ey - y) < Math.max(j.ra, j.rb) + 0.02) best = k; }); return best; }
	function snap(x, y) { /* snap a click to the nearest bar end / centre, within 10 px */
		var best = null, bd = 10 / sc();
		model.bodies.forEach(function (b, i) { var st = S.body(i), pts = [[0, 0]]; if (b.shape === "bar") pts.push([-b.L / 2, 0], [b.L / 2, 0]); pts.forEach(function (p) { var c = Math.cos(st.a), s = Math.sin(st.a), px = st.x + c * p[0] - s * p[1], py = st.y + s * p[0] + c * p[1], d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = [px, py]; } }); });
		return best || [x, y];
	}
	function startEdit() { if (S) S.syncBack(); if (preset !== "custom") { preset = "custom"; document.querySelectorAll("#md-pre button").forEach(function (b) { b.setAttribute("aria-pressed", "false"); }); $("md-ctlcard").hidden = true; } model.robot = null; }
	function addBody(o) { startEdit(); var i = M.body(model, o); return i; }
	function edited(msg) { rebuild(); custom0 = stripModel(model); toast(msg); }
	var custom0 = null;
	function clickBuild(x, y, ev) {
		var p = snap(x, y), hits;
		if (tool === "box") { addBody({ name: "Block " + (model.bodies.length + 1), shape: "box", w: 0.25, h: 0.18, m: 2, x: p[0], y: p[1], color: model.bodies.length, contact: true }); edited("Block added. Press Play, or pin it."); }
		else if (tool === "wheel") { addBody({ name: "Wheel " + (model.bodies.length + 1), shape: "disc", kind: "wheel", r: 0.15, m: 3, x: p[0], y: p[1], color: model.bodies.length, contact: true }); edited("Wheel added."); }
		else if (tool === "pin" || tool === "weld") {
			hits = bodiesAt(p[0], p[1]); if (!hits.length) { toast("Click on a part."); return; }
			startEdit(); var a = hits.length > 1 ? hits[1] : -1, b = hits[0];
			(tool === "pin" ? M.pin : M.weld)(model, a, b, p[0], p[1]); edited(a < 0 ? (tool === "pin" ? "Pinned to the ground: it can turn about this point." : "Fixed to the ground.") : (tool === "pin" ? "Pinned: the two parts turn about this point." : "Welded together."));
		} else if (tool === "slider") {
			hits = bodiesAt(p[0], p[1]); if (!hits.length) { toast("Click on a part."); return; }
			startEdit(); var bb = model.bodies[hits[0]], an = bb.a || 0, ux = Math.cos(an), uy = Math.sin(an);
			M.slider(model, -1, hits[0], p[0], p[1], ux, uy); edited("Slider: it can only move along this line.");
		} else if (tool === "spring") {
			if (!pend) { pend = { pt: p, b: bodiesAt(p[0], p[1])[0] }; if (pend.b == null) pend.b = -1; pend.msg = "now click the other end"; draw(); return; }
			var b2 = bodiesAt(p[0], p[1])[0]; if (b2 == null) b2 = -1; if (b2 === pend.b) { toast("The two ends must be on different parts (or one on the ground)."); return; }
			startEdit(); var L0 = Math.hypot(p[0] - pend.pt[0], p[1] - pend.pt[1]), mm = Math.max(1, (pend.b >= 0 ? model.bodies[pend.b].m : 0) + (b2 >= 0 ? model.bodies[b2].m : 0));
			model.forces.push({ type: "spring", name: "Spring " + (model.forces.length + 1), a: pend.b, b: b2, pa: M.toLocal(model, pend.b, pend.pt[0], pend.pt[1]), pb: M.toLocal(model, b2, p[0], p[1]), k: Math.round(200 * mm), c: Math.round(4 * mm), L0: L0 });
			pend = null; edited("Spring-damper added (its free length is its length now).");
		} else if (tool === "motor") {
			var jk = jointAt(p[0], p[1]); if (jk < 0 || model.joints[jk].type !== "pin") { toast("Click a pin."); return; }
			startEdit(); var jj = model.joints[jk]; model.forces.push({ type: "motor", name: "DC motor " + (model.forces.length + 1), a: jj.a, b: jj.b, T: 20, wf: 2 * Math.PI }); edited("DC motor added: 20 N m stall torque, 60 rpm with no load. Change it on the right.");
		} else if (tool === "gear" || tool === "belt") {
			hits = bodiesAt(p[0], p[1]).filter(function (i) { return model.bodies[i].shape === "disc"; });
			if (!hits.length) { toast("Click a wheel or gear."); return; }
			if (!pend) { pend = { pt: p, b: hits[0], msg: "now click the second one" }; draw(); return; }
			if (hits[0] === pend.b) return;
			startEdit(); var A = model.bodies[pend.b], B = model.bodies[hits[0]];
			if (tool === "gear") { A.kind = "gear"; B.kind = "gear"; A.teeth = Math.max(8, Math.round(A.r * 100)); B.teeth = Math.max(8, Math.round(B.r * 100)); }
			M.gear(model, pend.b, hits[0], A.r, B.r, tool === "gear" ? "gear" : "belt");
			pend = null; edited(tool === "gear" ? "Meshed: they turn opposite ways at speeds in the ratio of their sizes. (Pin each to something so they stay put.)" : "Belt added: same direction, speed ratio from the sizes.");
		} else if (tool === "del") {
			hits = bodiesAt(p[0], p[1]); var jd = jointAt(p[0], p[1]), fd = springAt(p[0], p[1]);
			if (jd >= 0) del({ k: "j", i: jd }); else if (fd >= 0) del({ k: "f", i: fd }); else if (beltAt(p[0], p[1]) >= 0 && !hits.length) del({ k: "j", i: beltAt(p[0], p[1]) }); else if (hits.length) del({ k: "b", i: hits[0] }); else toast("Nothing there.");
		}
	}
	function del(s) {
		if (!s) return; startEdit();
		if (s.k === "j") model.joints.splice(s.i, 1);
		else if (s.k === "f") model.forces.splice(s.i, 1);
		else {
			var i = s.i, fix = function (v) { return v === i ? null : v > i ? v - 1 : v; };
			model.bodies.splice(i, 1);
			model.joints = model.joints.filter(function (j) { return j.a !== i && j.b !== i && j.c !== i; }); model.joints.forEach(function (j) { j.a = fix(j.a); j.b = fix(j.b); if (j.c != null) j.c = fix(j.c); });
			model.forces = model.forces.filter(function (f) { return f.a !== i && f.b !== i; }); model.forces.forEach(function (f) { if (f.a != null) f.a = fix(f.a); if (f.b != null) f.b = fix(f.b); });
			model.traces = model.traces.filter(function (t) { return t.b !== i; }); model.traces.forEach(function (t) { t.b = fix(t.b); });
			if (model.follow === i) model.follow = null; else if (model.follow > i) model.follow--;
		}
		sel = null; plots = []; edited("Deleted."); renderPlotPick();
	}

	/* ---------------- pointer ---------------- */
	var drag = null;
	function evPt(e) { var r = cv.getBoundingClientRect(); return [wx(e.clientX - r.left), wy(e.clientY - r.top), e.clientX - r.left, e.clientY - r.top]; }
	cv.addEventListener("pointerdown", function (e) {
		var p = evPt(e); cv.setPointerCapture(e.pointerId);
		if (e.button === 2 || e.button === 1 || e.shiftKey && tool === "move") { drag = { pan: true, sx: p[2], sy: p[3], cx: view.cx, cy: view.cy }; return; }
		if (model.robot && tool === "move" && Math.hypot(p[0] - model.robot.target[0], p[1] - model.robot.target[1]) < 18 / sc()) { drag = { robot: true }; return; }
		if (tool === "move") {
			var hits = bodiesAt(p[0], p[1]);
			if (hits.length) { var i = hits[0], st = S.body(i), c = Math.cos(st.a), s = Math.sin(st.a), dx = p[0] - st.x, dy = p[1] - st.y; S.grab = { b: i, lx: c * dx + s * dy, ly: -s * dx + c * dy, tx: p[0], ty: p[1] }; drag = { grab: true, sx: p[2], sy: p[3], moved: false, i: i, wasRun: running }; if (!running) { running = true; syncRun(); drag.pauseAfter = true; } return; }
			var jk = jointAt(p[0], p[1]), fk = springAt(p[0], p[1]);
			if (jk >= 0) { sel = { k: "j", i: jk }; renderInsp(); draw(); return; }
			if (fk >= 0) { sel = { k: "f", i: fk }; renderInsp(); draw(); return; }
			var bk = beltAt(p[0], p[1]); if (bk >= 0) { sel = { k: "j", i: bk }; renderInsp(); draw(); return; }
			drag = { pan: true, sx: p[2], sy: p[3], cx: view.cx, cy: view.cy, click: true }; return;
		}
		if (tool === "bar") { var sp = snap(p[0], p[1]); pend = { pt: sp, cur: sp, msg: "drag to the other end" }; drag = { bar: true }; draw(); return; }
		clickBuild(p[0], p[1], e);
	});
	cv.addEventListener("pointermove", function (e) {
		var p = evPt(e);
		if (pend && (tool === "spring" || tool === "bar")) { pend.cur = tool === "bar" ? snap(p[0], p[1]) : p; if (!running) draw(); }
		if (!drag) return;
		if (drag.pan) { view.cx = drag.cx - (p[2] - drag.sx) / sc(); view.cy = drag.cy + (p[3] - drag.sy) / sc(); if (Math.hypot(p[2] - drag.sx, p[3] - drag.sy) > 4) { drag.click = false; follow = false; } if (!running) draw(); }
		else if (drag.grab) { S.grab.tx = p[0]; S.grab.ty = p[1]; if (Math.hypot(p[2] - drag.sx, p[3] - drag.sy) > 4) drag.moved = true; }
		else if (drag.robot) { model.robot.target = [p[0], p[1]]; aimRobot(); if (!running) draw(); }
	});
	function endDrag(e) {
		if (!drag) return;
		if (drag.grab) { S.grab = null; if (!drag.moved) { sel = { k: "b", i: drag.i }; renderInsp(); } if (drag.pauseAfter) { running = false; syncRun(); } }
		if (drag.pan && drag.click) { sel = null; renderInsp(); }
		if (drag.bar && pend) {
			var a = pend.pt, b = pend.cur; pend = null;
			if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.04) {
				var ha = bodiesAt(a[0], a[1]), hb = bodiesAt(b[0], b[1]);
				startEdit(); var nb = M.bar(model, a[0], a[1], b[0], b[1], Math.max(0.2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) * 20) / 10), { name: "Bar " + (model.bodies.length + 1), color: model.bodies.length });
				if (!e.shiftKey) { if (ha.length) M.pin(model, ha[0], nb, a[0], a[1]); if (hb.length) M.pin(model, hb[0], nb, b[0], b[1]); }
				edited("Bar added" + ((ha.length || hb.length) && !e.shiftKey ? " and pinned where it starts / ends on another part." : ". Pin one end to hold it."));
			}
		}
		drag = null; draw();
	}
	cv.addEventListener("pointerup", endDrag); cv.addEventListener("pointercancel", endDrag);
	cv.addEventListener("contextmenu", function (e) { e.preventDefault(); });
	cv.addEventListener("wheel", function (e) { if (!(e.ctrlKey || root.querySelector(".md-wrap.mes-fill") || document.fullscreenElement)) return; e.preventDefault(); var r = cv.getBoundingClientRect(), mx = wx(e.clientX - r.left), my = wy(e.clientY - r.top), f = Math.exp(e.deltaY * 0.0015); view.span = Math.max(0.05, Math.min(400, view.span * f)); view.cx = mx - (mx - view.cx) * f; view.cy = my - (my - view.cy) * f; if (!running) draw(); }, { passive: false });
	var follow = true;

	/* ---------------- robot ---------------- */
	var wave = false;
	function aimRobot() { var R = model.robot; if (!R) return; var q = M.robotIK(R, R.target[0], R.target[1]); if (!q) return; var k = 0; model.forces.forEach(function (f) { if (f.type === "servo") { f.target = q[k++]; } }); }

	/* ---------------- run loop ---------------- */
	function syncRun() { $("md-play").textContent = running ? "❚❚ Pause" : "▶ Play"; $("md-play").setAttribute("aria-pressed", running ? "true" : "false"); }
	$("md-play").addEventListener("click", function () { running = !running; syncRun(); });
	$("md-step").addEventListener("click", function () { running = false; syncRun(); advance(1 / 60); frameOut(); });
	$("md-reset").addEventListener("click", function () { if (preset === "custom" && custom0) { model = M.clone(custom0); build(true); renderInsp(); renderPlotPick(); renderParts(); } else setPreset(preset, opts, true); });
	var SPEEDS = [0.05, 0.1, 0.25, 0.5, 1, 2, 4];
	function spd(d) { var i = SPEEDS.indexOf(speed); i = Math.max(0, Math.min(SPEEDS.length - 1, (i < 0 ? 4 : i) + d)); speed = SPEEDS[i]; $("md-spd-v").textContent = speed + "×"; }
	$("md-slow").addEventListener("click", function () { spd(-1); }); $("md-fast").addEventListener("click", function () { spd(1); });
	$("md-png").addEventListener("click", function () { draw(); var a = document.createElement("a"); a.href = cv.toDataURL("image/png"); a.download = "multibody-" + preset + ".png"; a.click(); });
	$("md-full").addEventListener("click", function () { var w = stage.parentNode; if (document.fullscreenElement) document.exitFullscreen(); else if (w.requestFullscreen) w.requestFullscreen(); });
	document.addEventListener("fullscreenchange", function () { setTimeout(onResize, 50); });
	$("md-o-f").checked = showF; $("md-o-f").addEventListener("change", function () { showF = this.checked; store.showF = showF; save(); draw(); });
	$("md-o-grid").addEventListener("change", function () { showGrid = this.checked; draw(); });
	$("md-o-follow").addEventListener("change", function () { follow = this.checked; });
	$("md-fit").addEventListener("click", function () { fit(); draw(); });
	$("md-wave").addEventListener("click", function () { wave = !wave; this.setAttribute("aria-pressed", wave ? "true" : "false"); });
	function fit() {
		var lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
		model.bodies.forEach(function (b, i) { var st = S.body(i), r = b.shape === "bar" ? b.L / 2 : b.shape === "box" ? Math.hypot(b.w, b.h) / 2 : b.r; lo[0] = Math.min(lo[0], st.x - r); lo[1] = Math.min(lo[1], st.y - r); hi[0] = Math.max(hi[0], st.x + r); hi[1] = Math.max(hi[1], st.y + r); });
		if (!isFinite(lo[0])) { view = { cx: 0, cy: 1, span: 4 }; return; }
		view.cx = (lo[0] + hi[0]) / 2; view.cy = (lo[1] + hi[1]) / 2; view.span = Math.max(0.3, Math.max(hi[0] - lo[0], (hi[1] - lo[1]) * W / H) * 1.35); if (model.robot) { view.span = Math.max(view.span, 2); }
	}
	var lastT = 0, behind = false;
	function advance(simDt) {
		var dt = model.dt || 0.001, n = Math.max(1, Math.round(simDt / dt)), t0 = performance.now();
		for (var i = 0; i < n; i++) {
			if (wave && model.robot) { var tt = S.t; model.robot.target = [0.45 + 0.25 * Math.cos(tt * 0.9), 0.55 + 0.25 * Math.sin(tt * 1.8)]; if (i % 10 === 0) aimRobot(); }
			S.step(dt);
			if (!S.y.every(Number.isFinite)) { running = false; syncRun(); toast("The model blew up (a joint could not be met). Press Restart."); setPreset(preset in M.PRESETS ? preset : "empty"); return; }
			if (i % 8 === 0) recordTrace();
			if (performance.now() - t0 > 14) { behind = i < n - 1; break; }
		}
		if (n) behind = behind && true;
	}
	function recordTrace() { model.traces.forEach(function (tr, k) { var p = S.point(tr.b, tr.p[0], tr.p[1]), a = trailPts[k]; a.push([p.x, p.y]); if (a.length > 1500) a.shift(); }); }
	function frameOut() {
		S.syncBack(); S.evaluate();
		var fm = 0; model.joints.forEach(function (j, k) { if (j.type === "pin" || j.type === "weld") fm = Math.max(fm, S.reaction(k).F); }); (S.contacts || []).forEach(function (c) { fm = Math.max(fm, c.Fn); }); fmaxSmooth = fmaxSmooth ? Math.max(1e-6, fmaxSmooth * 0.95 + 0.05 * fm, fm * 0.6) : Math.max(1e-6, fm);
		if (follow && model.follow != null && model.bodies[model.follow]) { var b = S.body(model.follow); view.cx = b.x + view.span * 0.12; view.cy += (b.y + 0.3 - view.cy) * 0.08; }
		sample(); draw(); drawChart(); readouts(); liveInsp();
		$("md-spd-n").textContent = behind ? "(slowed: too much to compute)" : "";
	}
	function loop(ts) {
		requestAnimationFrame(loop);
		if (document.hidden) { lastT = ts; return; }
		var dtw = lastT ? Math.min(0.05, (ts - lastT) / 1000) : 0; lastT = ts;
		if (running && dtw > 0) advance(dtw * speed);
		if (running || drag) frameOut();
	}

	/* ---------------- share + toast ---------------- */
	function toast(m) { var t = $("md-toast"); t.textContent = m; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(function () { t.hidden = true; }, 3600); }
	$("md-link").addEventListener("click", function () {
		var url;
		if (preset === "custom") { S.syncBack(); var js = JSON.stringify(stripModel(model)); url = location.origin + location.pathname + "#m=" + btoa(unescape(encodeURIComponent(js))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
		else { var q = Object.keys(opts).map(function (k) { return k + "=" + encodeURIComponent(opts[k]); }).join("&"); url = location.origin + location.pathname + "?p=" + preset + (q ? "&" + q : ""); }
		(navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { toast("Link copied."); }, function () { prompt("Copy this link:", url); });
	});
	function stripModel(m) { var c = M.clone(m); c.bodies.forEach(function (b) { ["x", "y", "a"].forEach(function (k) { b[k] = +(+b[k]).toFixed(5); }); b.vx = 0; b.vy = 0; b.om = 0; }); c.forces.forEach(function (f) { delete f._F; delete f._L; delete f._T; delete f._w; }); return c; }
	$("md-clear").addEventListener("click", function () { setPreset("empty"); setTool("bar"); toast("Empty workshop: draw a bar, then pin one end to the ground."); });

	/* ---------------- start ---------------- */
	var qs = new URLSearchParams(location.search), start = qs.get("p");
	if (location.hash.indexOf("#m=") === 0) {
		try { var s64 = location.hash.slice(3).replace(/-/g, "+").replace(/_/g, "/"); model = JSON.parse(decodeURIComponent(escape(atob(s64)))); preset = "custom"; custom0 = M.clone(model); }
		catch (e) { model = null; }
	}
	if (model) { build(true); fit(); plots = ["e:total"]; renderCtl(); $("md-ctlcard").hidden = true; renderInsp(); renderPlotPick(); renderParts(); $("md-note").textContent = "A shared build. Press Play."; }
	else if (start && M.PRESETS[start]) { var o = {}; (CTL[start] || []).forEach(function (c) { if (qs.has(c.k)) o[c.k] = c.type === "select" ? qs.get(c.k) : +qs.get(c.k); }); setPreset(start, o); }
	else setPreset(store.p && M.PRESETS[store.p] ? store.p : "crank", store.o || {});
	if (qs.has("p") || location.hash) { try { history.replaceState(null, "", location.pathname); } catch (e) { /* fine */ } }
	syncRun(); setTool("move");
	window.addEventListener("resize", onResize); if (window.ResizeObserver) new ResizeObserver(onResize).observe(stage.parentNode);
	setTimeout(onResize, 0); requestAnimationFrame(loop);
	if (window.MutationObserver) new MutationObserver(function () { drawChart(); }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
	window.MESMultibodyDebug = { step: function (sec) { var n = Math.round(sec * 60); for (var i = 0; i < n; i++) advance(1 / 60); frameOut(); }, model: function () { return model; }, sim: function () { return S; }, preset: setPreset, tool: setTool, click: clickBuild, draw: function () { frameOut(); } };
})();
