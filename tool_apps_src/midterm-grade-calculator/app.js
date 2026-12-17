/* MES Midterm Grade Calculator -- mes.fm/midterm-grade-calculator (UI; maths in lib.js = global MT, on top of the Grade Calculator's GC).
 * Inputs are kept in localStorage "mes-midterm-grade-calculator:v1". Links: ?m=need&cur=82&w=25&t=85 (see MT.toQuery).
 */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	if (!$("mt") || !window.MT) return;
	var KEY = "mes-midterm-grade-calculator:v1";
	var FIELDS = ["cur", "w", "t", "acur", "aw", "as", "afw", "at", "q1", "q2", "ex", "w1", "w2", "w3", "ht"];
	var TARGETS = [60, 70, 80, 85, 90, 93];
	var EXAMPLES = [
		["82% now, midterm 25%, want 85%", { m: "need", cur: "82", w: "25", t: "85" }],
		["Got 70% on a 25% midterm", { m: "after", acur: "82", aw: "25", as: "70", afw: "40", at: "80" }],
		["High school 40/40/20", { m: "hs", q1: "88", q2: "91", ex: "", w1: "40", w2: "40", w3: "20", ht: "90" }]
	];
	var S = { m: "need" };
	FIELDS.forEach(function (f) { S[f] = ""; });
	S.w1 = "40"; S.w2 = "40"; S.w3 = "20";

	function fx(n, d) { return MT.fix(n, d == null ? 1 : d, true) + "%"; }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
	function load() { try { var o = JSON.parse(localStorage.getItem(KEY) || "null"); if (o) Object.keys(S).forEach(function (k) { if (o[k] != null) S[k] = String(o[k]); }); } catch (e) {} }
	function toast(msg) {
		var t = $("mt-toast"); if (!t) { t = document.createElement("div"); t.id = "mt-toast"; t.className = "tu-toast"; document.body.appendChild(t); }
		t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 1700);
	}
	function stat(label, value, sub, cls) { return '<div class="tu-stat' + (cls ? " " + cls : "") + '"><div class="tu-stat__label">' + label + '</div><div class="tu-stat__value">' + value + '</div><div class="tu-stat__sub">' + sub + "</div></div>"; }
	function letterOf(g) { var l = MT.letter(g); return l ? " (" + l + ")" : ""; }

	/* ---------- fields ---------- */
	function fill() { FIELDS.forEach(function (f) { var el = $("mt-" + f); if (el && el.value !== S[f]) el.value = S[f]; }); }
	FIELDS.forEach(function (f) { var el = $("mt-" + f); if (el) el.addEventListener("input", function () { S[f] = el.value; save(); render(); }); });
	function setMode(m) {
		S.m = m;
		Array.prototype.forEach.call(document.querySelectorAll("#mt-mode button"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.m === m)); });
		["need", "after", "hs"].forEach(function (k) { $("mt-p-" + k).hidden = k !== m; });
	}
	$("mt-mode").addEventListener("click", function (e) { var b = e.target.closest("button[data-m]"); if (!b) return; setMode(b.dataset.m); save(); render(); });
	Array.prototype.forEach.call(document.querySelectorAll(".mt-tchips"), function (box) {
		var f = box.dataset.for.replace("mt-", "");
		box.innerHTML = TARGETS.map(function (t) { return '<button type="button" class="tu-chip" data-t="' + t + '">' + t + "%<small>" + letterOf(t).replace(/[()]/g, "") + "</small></button>"; }).join("");
		box.addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (!b) return; S[f] = b.dataset.t; fill(); save(); render(); });
	});
	$("mt-splits").innerHTML = MT.SPLITS.map(function (s, i) { return '<button type="button" class="tu-chip" data-i="' + i + '">' + s.join(" / ") + "</button>"; }).join("");
	$("mt-splits").addEventListener("click", function (e) { var b = e.target.closest("[data-i]"); if (!b) return; var s = MT.SPLITS[+b.dataset.i]; S.w1 = String(s[0]); S.w2 = String(s[1]); S.w3 = String(s[2]); fill(); save(); render(); });
	$("mt-examples").innerHTML = EXAMPLES.map(function (x, i) { return '<button type="button" class="tu-chip" data-i="' + i + '">' + esc(x[0]) + "</button>"; }).join("");
	$("mt-examples").addEventListener("click", function (e) {
		var b = e.target.closest("[data-i]"); if (!b) return; var x = EXAMPLES[+b.dataset.i][1];
		Object.keys(x).forEach(function (k) { if (k !== "m") S[k] = x[k]; }); setMode(x.m); if (x.m === "after") $("mt-more").open = true; fill(); save(); render();
	});

	/* ---------- output ---------- */
	function meter(min, max, marks) {
		var h = '<div class="mt-range" style="left:' + Math.max(0, Math.min(100, min)) + "%;width:" + Math.max(0, Math.min(100, max) - Math.max(0, min)) + '%"></div>';
		// two labels close together (e.g. now 84% / want 85%) would print on top of each other: put the lower one's label
		// to the left of its line and the higher one's to the right
		var vis = marks.filter(function (m) { return m[0] != null && isFinite(m[0]); }).map(function (m) { return { m: m, x: Math.max(0, Math.min(100, m[0])), c: "" }; });
		vis.sort(function (a, b) { return a.x - b.x; });
		for (var i = 1; i < vis.length; i++) if (vis[i].x - vis[i - 1].x < 24) { vis[i - 1].c = vis[i - 1].c || " mt-lab-l"; vis[i].c = " mt-lab-r"; }
		marks.forEach(function (m) { if (m[0] == null || !isFinite(m[0])) return; var lab = vis.filter(function (v) { return v.m === m; })[0].c; h += '<div class="mt-mark' + lab + (m[2] ? " " + m[2] : "") + '"' + (m[3] ? ' data-input="' + m[3] + '" aria-label="' + esc(m[1]) + '"' : "") + ' style="left:' + Math.max(0, Math.min(100, m[0])) + '%"><span>' + esc(m[1]) + "</span></div>"; });
		$("mt-meter").innerHTML = h;
		$("mt-meter-hint").hidden = !marks.some(function (m) { return m[3]; });
		if (window.MESMeterDrag) MESMeterDrag.attach($("mt-meter"), { track: "self" });
	}
	function table(rowsFn, sel) {
		var h = "<thead><tr><th>Target</th><th>Midterm score needed</th></tr></thead><tbody>";
		for (var t = 100; t >= 50; t -= 5) {
			var n = rowsFn(t), cls = n <= 0 ? "mt-safe" : n > 100 ? "mt-no" : "";
			var txt = n <= 0 ? "Already secured" : n > 100 ? "Out of reach (" + fx(n) + ")" : fx(n) + "<small>" + MT.letter(n) + "</small>";
			h += '<tr' + (Math.abs(t - sel) < 1e-9 ? ' class="mt-sel"' : "") + "><td>" + t + "%<small>" + MT.letter(t) + '</small></td><td class="' + cls + '">' + txt + "</td></tr>";
		}
		$("mt-table").innerHTML = h + "</tbody>";
	}
	function verdict(cls, html) { var v = $("mt-verdict"); v.className = "tu-card mt-verdict " + cls; v.innerHTML = html; }
	function show(on) { $("mt-out").hidden = !on; $("mt-empty").hidden = on; }

	var wiFn = null, wiLine = null, wiGoal = null;   // wiLine = {a, b}: the grade a what-if score s gives is a + b * s
	function render() {
		var q = {}, linkOk = false, fin = null;
		if (S.m === "need") {
			var r = MT.need({ cur: S.cur, w: S.w, target: S.t });
			if (r.status === "incomplete" || r.status === "bad") { show(false); return; }
			show(true);
			var tgt = r.target, has = tgt != null;
			$("mt-hero").innerHTML = (has ? stat("Needed on the midterm", r.status === "secure" ? "0%" : fx(r.needed), r.status === "impossible" ? "out of reach" : MT.letter(Math.max(0, r.needed)) || "&nbsp;", "tu-stat--hero") : "") +
				stat("Lowest possible grade", fx(r.min), "if you score 0%") + stat("Highest possible grade", fx(r.max), "if you score 100%");
			if (!has) verdict("", "Type the grade you want to see the midterm score you need.");
			else if (r.status === "secure") verdict("is-good", "You already have <b>" + fx(tgt) + "</b> secured: even 0% on the midterm leaves you at " + fx(r.min) + ".");
			else if (r.status === "impossible") verdict("is-bad", "A " + fx(tgt) + " is out of reach with the midterm alone: you would need " + fx(r.needed) + ". The most you can finish with is " + fx(r.max) + ".");
			else verdict("is-ok", "You need <b>" + fx(r.needed) + "</b> on the midterm to finish with " + fx(tgt) + letterOf(tgt) + ". Every point on it is worth " + MT.fix(r.w / 100, 2, true) + " points of your grade.");
			meter(r.min, r.max, [[r.cur, "now " + fx(r.cur), "", "mt-cur"], has ? [tgt, "want " + fx(tgt), "mt-mark--tgt", "mt-t"] : [null]]);
			$("mt-meter-label").textContent = "Where your grade can end up after the midterm";
			wiLine = { a: r.base, b: r.w / 100 };
			wiGoal = has ? tgt : null;
			wiFn = function (s) { return "on the midterm gives a grade of " + gradeTxt(MT.gradeWith(r.cur, r.w, s)); };
			$("mt-table-card").hidden = false; $("mt-table-h").textContent = "Midterm score you need for each target";
			table(function (t) { return (t - r.base) / r.w * 100; }, tgt);
			q = { cur: S.cur, w: S.w, t: S.t }; linkOk = true;
			fin = "/gradecalculator?target=" + encodeURIComponent(S.t || "80") + "&current=" + encodeURIComponent(S.cur) + "&weight=" + encodeURIComponent(S.w);
		} else if (S.m === "after") {
			var a = MT.after({ cur: S.acur, w: S.aw, score: S.as, fw: S.afw, target: S.at });
			if (a.status !== "ok") { show(false); return; }
			show(true);
			var g = MT.num(S.acur), w = MT.num(S.aw);
			var h = stat("Grade after the midterm", fx(a.grade, 2), MT.letter(a.grade) || "&nbsp;", "tu-stat--hero") +
				stat("Change", (a.change >= 0 ? "+" : "") + MT.fix(a.change, 2, true), "points");
			if (a.finalNeeded != null) h += stat("Needed on the final", a.finalStatus === "secure" ? "0%" : fx(a.finalNeeded), a.finalStatus === "impossible" ? "out of reach" : "for " + fx(MT.num(S.at)));
			$("mt-hero").innerHTML = h;
			var msg = "Your grade goes from " + fx(g) + " to <b>" + fx(a.grade, 2) + letterOf(a.grade) + "</b>.";
			if (a.finalStatus === "ok") msg += " To finish the course with " + fx(MT.num(S.at)) + " you need <b>" + fx(a.finalNeeded) + "</b> on the final.";
			else if (a.finalStatus === "secure") msg += " You have " + fx(MT.num(S.at)) + " secured even with 0% on the final.";
			else if (a.finalStatus === "impossible") msg += " " + fx(MT.num(S.at)) + " is out of reach: it would take " + fx(a.finalNeeded) + " on the final.";
			verdict(a.change >= 0 ? "is-good" : "is-ok", msg);
			meter(MT.gradeWith(g, w, 0), MT.gradeWith(g, w, 100), [[g, "before " + fx(g), "", "mt-acur"], [a.grade, "after " + fx(a.grade), "mt-mark--tgt"]]);
			$("mt-meter-label").textContent = "Your grade for any midterm score (shaded) and where you landed";
			wiLine = { a: g * (100 - w) / 100, b: w / 100 };
			wiGoal = null;
			wiFn = function (s) { return "on the midterm instead gives a grade of " + gradeTxt(MT.gradeWith(g, w, s)); };
			$("mt-table-card").hidden = true;
			q = { cur: S.acur, w: S.aw, s: S.as, fw: S.afw, t: S.at }; linkOk = true;
			fin = "/gradecalculator?target=" + encodeURIComponent(S.at || "80") + "&current=" + encodeURIComponent(MT.fix(a.grade, 2, true)) + "&weight=" + encodeURIComponent(S.afw || "40");
		} else {
			var parts = [{ g: S.q1, w: S.w1 }, { g: S.q2, w: S.w2 }, { g: S.ex, w: S.w3 }];
			var hr = MT.hs(parts, S.ht);
			if (hr.status === "incomplete" || hr.status === "bad") { show(false); return; }
			show(true);
			var known = 0, kw = 0; parts.slice(0, 2).forEach(function (p) { var gg = MT.num(p.g), ww = MT.num(p.w); if (gg != null && ww != null) { known += gg * ww; kw += ww; } });
			var w3 = MT.num(S.w3) || 0, ws = hr.wsum;
			var lo = (known) / ws, hi = (known + 100 * w3) / ws;
			if (hr.status === "done") {
				$("mt-hero").innerHTML = stat("Semester grade", fx(hr.grade, 2), MT.letter(hr.grade) || "&nbsp;", "tu-stat--hero") + stat("Weights add up to", MT.fix(ws, 2, true) + "%", ws === 100 ? "&nbsp;" : "scaled to 100");
				verdict("is-ok", "Your semester grade is <b>" + fx(hr.grade, 2) + letterOf(hr.grade) + "</b>." + (Math.abs(ws - 100) > 1e-9 ? " (Your weights add up to " + MT.fix(ws, 2, true) + "%, so they were scaled to 100.)" : ""));
				meter(lo, hi, [[hr.grade, fx(hr.grade), "mt-mark--tgt"]]);
			} else {
				var t = hr.target;
				$("mt-hero").innerHTML = stat("Needed on the midterm exam", hr.status === "secure" ? "0%" : fx(hr.needed), hr.status === "impossible" ? "out of reach" : MT.letter(Math.max(0, hr.needed)) || "&nbsp;", "tu-stat--hero") +
					stat("Semester grade range", fx(lo) + " &ndash; " + fx(hi), "0% to 100% on the exam");
				if (hr.status === "secure") verdict("is-good", "You already have " + fx(t) + " for the semester: even 0% on the exam gives " + fx(lo) + ".");
				else if (hr.status === "impossible") verdict("is-bad", fx(t) + " is out of reach this semester: it would take " + fx(hr.needed) + " on the exam. The most you can get is " + fx(hi) + ".");
				else verdict("is-ok", "You need <b>" + fx(hr.needed) + "</b> on the midterm exam for a " + fx(t) + letterOf(t) + " semester grade.");
				meter(lo, hi, [[t, "want " + fx(t), "mt-mark--tgt", "mt-ht"]]);
			}
			$("mt-meter-label").textContent = "Semester grades you can still reach";
			wiLine = w3 > 0 ? { a: known / ws, b: w3 / ws } : null;
			wiGoal = hr.status === "done" ? null : hr.target;
			wiFn = function (s) { return "on the midterm exam gives a semester grade of " + gradeTxt((known + s * w3) / ws); };
			$("mt-table-card").hidden = !(w3 > 0); $("mt-table-h").textContent = "Exam score you need for each semester grade";
			if (w3 > 0) table(function (tt) { return (tt * ws - known) / w3; }, hr.target);
			q = { q1: S.q1, q2: S.q2, ex: S.ex, w1: S.w1, w2: S.w2, w3: S.w3, t: S.ht }; linkOk = true;
		}
		$("mt-wi-card").hidden = !wiFn; wi();
		$("mt-link").hidden = !linkOk; $("mt-link").dataset.q = MT.toQuery(S.m, q);
		window.MESShareLink = linkOk ? function () { return { url: location.origin + location.pathname + MT.toQuery(S.m, q), text: "My midterm calculation:" }; } : function () { return null; };
		$("mt-final").hidden = !fin; if (fin) $("mt-final").href = fin;
	}
	function wi() {
		if (!wiFn) return;
		var s = MT.num($("mt-wn").value);
		if (s == null) { $("mt-wi-out").innerHTML = "Type a score, or move the slider, to see your grade."; s = +$("mt-wi").value; }
		else $("mt-wi-out").innerHTML = "Scoring <b>" + MT.fix(s, 2, true) + "%</b> " + (s > 100 ? "(extra credit) " : "") + wiFn(s) + ".";
		var box = $("mt-meter"), m = box.querySelector(".md-wi");   // the what-if score as a dashed line on the meter (drag it = move the slider)
		box.classList.toggle("md-hasw", !!wiLine);
		if (wiLine) $("mt-meter-hint").hidden = false;
		if (!wiLine) { if (m) m.remove(); return; }
		if (!m) { m = document.createElement("div"); m.className = "mt-mark md-wi"; m.setAttribute("data-input", "mt-wi"); m.setAttribute("aria-label", "What if score"); m.innerHTML = "<span></span>"; box.appendChild(m); }
		var g = wiLine.a + wiLine.b * s;
		m.setAttribute("data-scale", wiLine.a + "," + wiLine.b);
		m.style.left = Math.max(0, Math.min(100, g)) + "%";
		m.firstChild.innerHTML = "if " + s + "% &rarr; " + MT.fix(g, 1, true) + "%";
	}
	// same what-if box as the Grade Calculator: a number box and a slider kept in step (the meter's dashed line moves the slider)
	function gradeTxt(v) {
		var t = "<b>" + fx(v, 2) + "</b> (" + (MT.letter(v) || "F") + ")";
		if (wiGoal != null) t += v + 1e-9 >= wiGoal ? ' <span class="tu-pos">&#10003; goal reached</span>' : ' <span class="tu-neg">&#10007; short of ' + fx(wiGoal) + "</span>";
		return t;
	}
	$("mt-wi").addEventListener("input", function () { $("mt-wn").value = this.value; wi(); });
	$("mt-wn").addEventListener("input", function () { var n = MT.num(this.value); if (n != null) $("mt-wi").value = Math.max(0, Math.min(100, n)); wi(); });
	$("mt-link").addEventListener("click", function () {
		var url = location.origin + location.pathname + this.dataset.q;
		if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(function () { toast("Link copied"); }, function () { prompt("Copy this link:", url); });
		else prompt("Copy this link:", url);
	});

	/* ---------- start ---------- */
	load();
	var q = MT.fromQuery(location.search);
	if (q) {
		var p = q.p;
		if (q.m === "need") { S.cur = p.cur || ""; S.w = p.w || ""; S.t = p.t || ""; }
		else if (q.m === "after") { S.acur = p.cur || ""; S.aw = p.w || ""; S.as = p.s || ""; S.afw = p.fw || ""; S.at = p.t || ""; if (p.fw) $("mt-more").open = true; }
		else { ["q1", "q2", "ex", "w1", "w2", "w3"].forEach(function (k) { if (p[k] != null) S[k] = p[k]; }); S.ht = p.t || ""; }
		S.m = q.m; save();
		try { history.replaceState(null, "", location.pathname); } catch (e) {}
	}
	if (S.afw || S.at) $("mt-more").open = true;
	setMode(S.m); fill(); render();
})();
