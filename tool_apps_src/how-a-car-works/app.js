/* MES How a Car Works: page core. Lessons are defined in lessons1/2/3.js (window.HCW_DEFS = [function (K) { return lesson }]);
   this file gives them the helpers K, runs one at a time and keeps progress.
   Lesson = {id, title, ctl: [{k, t: range|seg|check|btn, ...}], build(svg, s), frame(dt, s), read(s) -> [[label, value, cls]],
             change(k, s), reset(s), tip, text (html), tryit: [..], quiz: {q, a: [..], ok, why}}.
   Saved: localStorage "mes-how-a-car-works:v1" = {cur, done: {id: time}, v: {id: {k: value}}}. Link: ?l=<lesson id>. */
(function () {
	"use strict";
	var H = window.MESHow, root = document.getElementById("hc");
	if (!H || !root) return;
	var KEY = "mes-how-a-car-works:v1", NS = "http://www.w3.org/2000/svg";
	var $ = function (id) { return document.getElementById(id); };
	var store = {}; try { store = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) {}
	var prog = H.cleanProgress(store); prog.v = (store.v && typeof store.v === "object") ? store.v : {};
	function save() { try { localStorage.setItem(KEY, JSON.stringify(prog)); } catch (e) {} }

	/* ---------- helpers for lessons ---------- */
	var K = { H: H, NS: NS };
	K.E = function (tag, a, parent) {
		var el = document.createElementNS(NS, tag);
		if (a) for (var k in a) if (a[k] != null) { if (k === "stroke-width") el.style.strokeWidth = a[k]; else el.setAttribute(k, a[k]); } /* inline: the .hk-* classes set a default width that would beat the attribute */
		if (parent) parent.appendChild(el);
		return el;
	};
	K.set = function (el, a) { for (var k in a) { if (k === "stroke-width") el.style.strokeWidth = a[k]; else el.setAttribute(k, a[k]); } return el; };
	K.T = function (x, y, txt, cls, parent, anchor) {
		var t = K.E("text", { x: x, y: y, "class": cls || "hk-txt", "text-anchor": anchor || "start" }, parent);
		t.textContent = txt; return t;
	};
	K.txt = function (el, s) { if (el.textContent !== s) el.textContent = s; };
	K.f = function (n, d) { return (n == null || !isFinite(n)) ? "–" : Number(n).toLocaleString("en-US", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); };
	K.rot = function (el, deg, cx, cy) { el.setAttribute("transform", "rotate(" + deg.toFixed(2) + " " + cx + " " + cy + ")"); };
	K.pts = function (arr) { return arr.map(function (p) { return p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" "); };
	K.arrowHead = function (x1, y1, x2, y2, size, cls, parent) {
		var a = Math.atan2(y2 - y1, x2 - x1), s = size || 9;
		return K.E("polygon", { points: K.pts([[x2, y2], [x2 - s * Math.cos(a - 0.45), y2 - s * Math.sin(a - 0.45)], [x2 - s * Math.cos(a + 0.45), y2 - s * Math.sin(a + 0.45)]]), "class": cls }, parent);
	};
	K.arrow = function (x1, y1, x2, y2, cls, fillCls, parent, size) {
		var g = K.E("g", null, parent);
		K.E("line", { x1: x1, y1: y1, x2: x2, y2: y2, "class": cls }, g);
		K.arrowHead(x1, y1, x2, y2, size, fillCls, g);
		return g;
	};
	/* A wheel / pulley seen end-on with spokes; .set(deg) turns it. */
	K.wheel = function (cx, cy, r, parent, cls, spokes) {
		var g = K.E("g", null, parent);
		K.E("circle", { cx: cx, cy: cy, r: r, "class": cls || "hk-metal" }, g);
		var sp = K.E("g", null, g), n = spokes || 3;
		for (var i = 0; i < n; i++) { var a = i * 2 * Math.PI / n; K.E("line", { x1: cx, y1: cy, x2: cx + r * 0.85 * Math.cos(a), y2: cy + r * 0.85 * Math.sin(a), "class": "hk-line" }, sp); }
		K.E("circle", { cx: cx, cy: cy, r: Math.max(3, r * 0.15), "class": "hk-ink" }, g);
		var ang = 0;
		return { g: g, set: function (d) { ang = d; K.rot(sp, d, cx, cy); }, turn: function (dd) { ang = (ang + dd) % 360; K.rot(sp, ang, cx, cy); return ang; } };
	};
	/* Dots that flow along a polyline; .step(speed px/s, dt) moves them. */
	K.flow = function (points, n, r, cls, parent) {
		var g = K.E("g", null, parent), segs = [], total = 0;
		for (var i = 1; i < points.length; i++) { var L = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]); segs.push(L); total += L; }
		var dots = [], off = 0;
		for (var j = 0; j < n; j++) dots.push(K.E("circle", { r: r || 4, "class": cls }, g));
		function at(d) {
			d = ((d % total) + total) % total;
			for (var i = 0; i < segs.length; i++) { if (d <= segs[i]) { var t = d / segs[i]; return [points[i][0] + (points[i + 1][0] - points[i][0]) * t, points[i][1] + (points[i + 1][1] - points[i][1]) * t]; } d -= segs[i]; }
			return points[points.length - 1];
		}
		function place() { for (var j = 0; j < n; j++) { var p = at(off + j * total / n); dots[j].setAttribute("cx", p[0].toFixed(1)); dots[j].setAttribute("cy", p[1].toFixed(1)); } }
		place();
		return { g: g, total: total, step: function (speed, dt) { off += speed * dt; place(); }, show: function (on) { g.style.display = on ? "" : "none"; } };
	};
	/* Simple line chart inside a box. .draw(series [{pts: [[x,y]..], cls}], marks) with data ranges. */
	K.chart = function (x, y, w, h, o, parent) {
		var g = K.E("g", null, parent);
		K.E("rect", { x: x, y: y, width: w, height: h, "class": "hk-card", rx: 6 }, g);
		var grid = K.E("g", null, g), lines = K.E("g", null, g), top = K.E("g", null, g);
		var C = { g: g, o: o, X: function (v) { return x + 36 + (v - o.x0) / (o.x1 - o.x0) * (w - 46); }, Y: function (v) { return y + h - 22 - (v - o.y0) / (o.y1 - o.y0) * (h - 34); } };
		function axes() {
			grid.textContent = "";
			(o.xt || []).forEach(function (v) { var X = C.X(v); K.E("line", { x1: X, y1: y + 10, x2: X, y2: y + h - 22, "class": "hk-grid" }, grid); K.T(X, y + h - 7, String(v), "hk-sm", grid, "middle"); });
			(o.yt || []).forEach(function (v) { var Y = C.Y(v); K.E("line", { x1: x + 36, y1: Y, x2: x + w - 10, y2: Y, "class": "hk-grid" }, grid); K.T(x + 32, Y + 4, String(v), "hk-sm", grid, "end"); });
			if (o.xl) K.T(x + w - 12, y + h - 26, o.xl, "hk-sm", grid, "end");
			if (o.yl) K.T(x + 40, y + 22, o.yl, "hk-sm", grid);
		}
		axes();
		C.axes = function (no) { for (var k in no) o[k] = no[k]; axes(); };
		C.draw = function (series) {
			lines.textContent = "";
			series.forEach(function (s) {
				var p = s.pts.map(function (q) { return [C.X(q[0]), C.Y(q[1])]; });
				var el = K.E("polyline", { points: K.pts(p), "class": s.cls || "hk-accs" }, lines);
				if (s.dash) el.setAttribute("stroke-dasharray", s.dash);
				if (s.label && p.length) K.T(p[p.length - 1][0] - 4, p[p.length - 1][1] - 6 + (s.ldy || 0), s.label, "hk-sm", lines, "end");
			});
		};
		C.top = top;
		C.clip = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };
		return C;
	};
	K.goLesson = function (id) { show(H.lessonIndex(id)); scrollCard(); };

	var LESSONS = (window.HCW_DEFS || []).map(function (f) { return f(K); });
	var order = H.LESSONS.map(function (l) { return l[0]; });
	LESSONS.sort(function (a, b) { return order.indexOf(a.id) - order.indexOf(b.id); });

	/* ---------- page ---------- */
	var svg = $("hc-svg"), ctlBox = $("hc-ctl"), readBox = $("hc-read"), textBox = $("hc-text"), quizBox = $("hc-quiz");
	var cur = -1, L = null, S = null, playing = true, readT = 0, onScreen = true;

	function tiles() {
		var ol = $("hc-tiles"); ol.textContent = "";
		LESSONS.forEach(function (l, i) {
			var li = document.createElement("li"), b = document.createElement("button");
			b.type = "button"; b.className = prog.done[l.id] ? "is-done" : "";
			if (i === cur) b.setAttribute("aria-current", "true");
			b.innerHTML = '<span class="hc-tn">' + (prog.done[l.id] ? "✓" : (i + 1)) + "</span><span>" + l.title + "</span>";
			b.addEventListener("click", function () { show(i); scrollCard(); });
			li.appendChild(b); ol.appendChild(li);
		});
		var n = H.progressCount(prog);
		$("hc-progfill").style.width = (n / LESSONS.length * 100).toFixed(1) + "%";
		$("hc-progtxt").textContent = n + " of " + LESSONS.length + " done";
		var pk = $("hc-pick"); if (pk) { pk.innerHTML = LESSONS.map(function (l, j) { return '<option value="' + j + '">' + (j + 1) + ". " + l.title + (prog.done[l.id] ? " ✓" : "") + "</option>"; }).join(""); pk.value = String(cur); }
	}
	function scrollCard() {
		var c = $("hc-card"); if (c.classList.contains("mes-pfill")) return;
		var r = c.getBoundingClientRect();
		if (r.top < 0 || r.top > innerHeight * 0.5) window.scrollTo({ top: scrollY + r.top - 70, behavior: "smooth" });
	}

	function ctlRow(c) {
		var d = document.createElement("div"); d.className = "hc-c";
		if (c.t === "range") {
			var id = "hc-c-" + c.k;
			d.innerHTML = '<label for="' + id + '"><span>' + c.label + '</span><output id="' + id + '-o"></output></label><input type="range" id="' + id + '" min="' + c.min + '" max="' + c.max + '" step="' + c.step + '">';
			var inp = d.querySelector("input"), out = d.querySelector("output");
			inp.value = S[c.k];
			var put = function () { out.textContent = c.fmt ? c.fmt(+inp.value, S) : inp.value; };
			put();
			inp.addEventListener("input", function () { S[c.k] = +inp.value; put(); keep(); if (L.change) L.change(c.k, S); });
			c._sync = function () { inp.value = S[c.k]; put(); };
		} else if (c.t === "seg") {
			d.innerHTML = '<span class="hc-cl">' + c.label + '</span><div class="hc-seg" role="group" aria-label="' + c.label + '"></div>';
			var box = d.querySelector(".hc-seg");
			c.opts.forEach(function (o) {
				var b = document.createElement("button"); b.type = "button"; b.textContent = o[1]; b.dataset.v = o[0];
				b.addEventListener("click", function () { S[c.k] = o[0]; sync(); keep(); if (L.change) L.change(c.k, S); });
				box.appendChild(b);
			});
			var sync = function () { [].forEach.call(box.children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === String(S[c.k]))); }); };
			sync(); c._sync = sync;
		} else if (c.t === "check") {
			d.innerHTML = '<label class="hc-chk"><input type="checkbox"> <span>' + c.label + "</span></label>";
			var cb = d.querySelector("input"); cb.checked = !!S[c.k];
			cb.addEventListener("change", function () { S[c.k] = cb.checked; keep(); if (L.change) L.change(c.k, S); });
			c._sync = function () { cb.checked = !!S[c.k]; };
		} else if (c.t === "btn") {
			d.innerHTML = '<button type="button" class="hc-act"></button>';
			var bt = d.querySelector("button"); bt.textContent = c.label;
			bt.addEventListener("click", function () { c.act(S); });
			c._btn = bt;
		}
		if (c.show) c._row = d;
		return d;
	}
	K.syncCtl = function () { (L.ctl || []).forEach(function (c) { if (c._sync) c._sync(); if (c._row) c._row.hidden = !c.show(S); }); };
	K.btnLabel = function (k, txt) { (L.ctl || []).forEach(function (c) { if (c.k === k && c._btn) c._btn.textContent = txt; }); };
	function keep() {
		var o = {}; (L.ctl || []).forEach(function (c) { if (c.k && c.t !== "btn" && !c.temp) o[c.k] = S[c.k]; });
		prog.v[L.id] = o; save();
		(L.ctl || []).forEach(function (c) { if (c._row) c._row.hidden = !c.show(S); });
	}

	function quiz() {
		var q = L.quiz; quizBox.textContent = ""; if (!q) return;
		var done = !!prog.done[L.id];
		quizBox.innerHTML = '<h3>Check yourself</h3><p class="q"></p><div class="hc-qa"></div><p class="hc-why" aria-live="polite"></p>';
		quizBox.querySelector(".q").textContent = q.q;
		var box = quizBox.querySelector(".hc-qa"), why = quizBox.querySelector(".hc-why");
		q.a.forEach(function (a, i) {
			var b = document.createElement("button"); b.type = "button"; b.textContent = a;
			if (done && i === q.ok) b.className = "right";
			b.addEventListener("click", function () {
				if (i === q.ok) {
					[].forEach.call(box.children, function (x) { x.className = ""; });
					b.className = "right"; why.className = "hc-why ok"; why.textContent = "Right! " + q.why;
					if (!prog.done[L.id]) { prog.done[L.id] = Date.now(); save(); tiles(); badge(); }
				} else { b.className = "wrong"; why.className = "hc-why bad"; why.textContent = "Not quite. " + (q.hint || "Look at the drawing again and try another answer."); }
			});
			box.appendChild(b);
		});
		if (done) { why.className = "hc-why ok"; why.textContent = q.why; }
	}
	function badge() { $("hc-donebadge").hidden = !prog.done[L.id]; }

	function show(i) {
		if (i < 0 || i >= LESSONS.length) i = 0;
		if (L && L.leave) L.leave(S);
		cur = i; L = LESSONS[i];
		S = {}; (L.ctl || []).forEach(function (c) { if (c.k) S[c.k] = c.v; });
		var sv = prog.v[L.id]; if (sv) (L.ctl || []).forEach(function (c) { if (c.k && sv[c.k] != null && !c.temp && c.t !== "btn") S[c.k] = sv[c.k]; });
		prog.cur = L.id; save();
		$("hc-title").textContent = L.title;
		$("hc-num").textContent = (i + 1) + " / " + LESSONS.length;
		$("hc-svgdesc").textContent = L.desc || ("Moving drawing: " + L.title);
		$("hc-tip").textContent = L.tip || "";
		$("hc-prev").disabled = $("hc-prev2").disabled = i === 0;
		$("hc-next").disabled = $("hc-next2").disabled = i === LESSONS.length - 1;
		$("hc-next2").textContent = i === LESSONS.length - 1 ? "Last lesson" : "Next: " + LESSONS[i + 1].title + " ›";
		badge();
		svg.querySelectorAll(":scope > :not(desc)").forEach(function (n) { n.remove(); });
		ctlBox.textContent = ""; (L.ctl || []).forEach(function (c) { ctlBox.appendChild(ctlRow(c)); });
		K.syncCtl();
		L.build(svg, S);
		var tx = L.text || "";
		if (L.tryit && L.tryit.length) tx += '<div class="hc-try"><b>Try this</b><ul><li>' + L.tryit.join("</li><li>") + "</li></ul></div>";
		textBox.innerHTML = tx;
		quiz(); tiles(); readT = 0; frame(0); updRead();
		try { var u = new URL(location.href); u.searchParams.set("l", L.id); history.replaceState(null, "", u.pathname + u.search + u.hash); } catch (e) {}
	}
	function updRead() {
		var rows = L.read ? L.read(S) : [];
		var html = rows.map(function (r) { return "<dt>" + r[0] + '</dt><dd class="' + (r[2] || "") + '">' + r[1] + "</dd>"; }).join("");
		if (readBox._h !== html) { readBox.innerHTML = html; readBox._h = html; }
	}
	function frame(dt) { if (L && L.frame) L.frame(dt, S); }

	var last = 0;
	function loop(t) {
		var dt = last ? Math.min(0.05, (t - last) / 1000) : 0; last = t;
		if (playing && onScreen && !document.hidden) frame(dt);
		readT += dt; if (readT > 0.12) { readT = 0; updRead(); }
		requestAnimationFrame(loop);
	}

	$("hc-pick").addEventListener("change", function () { show(+this.value); });
	$("hc-play").addEventListener("click", function () { playing = !playing; this.textContent = playing ? "⏸ Pause" : "▶ Play"; this.setAttribute("aria-label", playing ? "Pause" : "Play"); });
	$("hc-restart").addEventListener("click", function () { if (L.reset) L.reset(S); else show(cur); frame(0); updRead(); });
	["hc-prev", "hc-prev2"].forEach(function (id) { $(id).addEventListener("click", function () { show(cur - 1); if (id === "hc-prev2") scrollCard(); }); });
	["hc-next", "hc-next2"].forEach(function (id) { $(id).addEventListener("click", function () { show(cur + 1); if (id === "hc-next2") scrollCard(); }); });
	$("hc-reset").addEventListener("click", function () {
		if (!confirm("Clear your ticks and slider settings for all lessons?")) return;
		prog = { cur: "overview", done: {}, v: {} }; save(); show(0);
	});
	document.addEventListener("keydown", function (e) {
		var tg = e.target, tag = tg && tg.tagName;
		if (e.altKey || e.ctrlKey || e.metaKey || /INPUT|SELECT|TEXTAREA|BUTTON/.test(tag) || (tg && tg.isContentEditable)) return;
		var card = $("hc-card"), r = card.getBoundingClientRect();
		if (r.bottom < 0 || r.top > innerHeight) return;
		if (e.key === "ArrowRight") { show(cur + 1); e.preventDefault(); }
		else if (e.key === "ArrowLeft") { show(cur - 1); e.preventDefault(); }
		else if (e.key === "p" || e.key === "P") $("hc-play").click();
	});
	/* small drawing = bigger letters (see .hc-smallsvg in app.css); not on phones, where the media rule already does it */
	function sizeCls() { var w = svg.getBoundingClientRect().width; if (w) root.classList.toggle("hc-smallsvg", w < 700 && innerWidth > 640); }
	if ("ResizeObserver" in window) new ResizeObserver(sizeCls).observe(svg); else window.addEventListener("resize", sizeCls);
	sizeCls();
	if ("IntersectionObserver" in window) new IntersectionObserver(function (es) { onScreen = es[es.length - 1].isIntersecting; }).observe($("hc-stage"));
	function panel() {
		if (window.MESPanel) window.MESPanel.add($("hc-card"), { bar: $("hc-head"), stage: $("hc-stage"), title: "How a Car Works" });
		else setTimeout(panel, 80);
	}
	panel();

	if (H.progressCount(prog) || prog.cur !== "overview") $("hc-map").open = false; /* returning visitors: lessons list folded */
	var start = 0;
	try { var q = new URLSearchParams(location.search).get("l"); if (q && H.lessonIndex(q) >= 0) start = H.lessonIndex(q); else start = Math.max(0, H.lessonIndex(prog.cur)); } catch (e) {}
	show(start);
	requestAnimationFrame(loop);

	/* testing in a hidden pane (no animation frames there): MESHowDebug.step(seconds) */
	window.MESHowDebug = { show: show, step: function (s) { for (var t = 0; t < s; t += 1 / 60) frame(1 / 60); updRead(); }, state: function () { return S; }, lesson: function () { return L; }, count: LESSONS.length };
})();
