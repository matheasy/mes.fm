/* MES Midterm Grade Calculator -- mes.fm/midterm-grade-calculator (UI; maths in lib.js = global MT, on top of the Grade Calculator's GC).
 * Courses are kept in localStorage "mes-midterm-grade-calculator:v1" as {courses: [...], cur} (the first version kept one flat object: read as one course).
 * Links: ?m=need&cur=82&w=25&t=85 (one calculation, see MT.toQuery) or ?c=<MT.encodeCourses> (all / one course). "Ask in words" = MESAsk.grade + MESAsk.box.
 */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	if (!$("mt") || !window.MT) return;
	var KEY = "mes-midterm-grade-calculator:v1";
	var FIELDS = MT.FIELDS;
	var TARGETS = [60, 70, 80, 85, 90, 93];
	var EXAMPLES = [
		["82% now, midterm 25%, want 85%", { m: "need", cur: "82", w: "25", t: "85" }],
		["Got 70% on a 25% midterm", { m: "after", acur: "82", aw: "25", as: "70", afw: "40", at: "80" }],
		["High school 40/40/20", { m: "hs", q1: "88", q2: "91", ex: "", w1: "40", w2: "40", w3: "20", ht: "90" }]
	];
	var ws = null, S = null, memOnly = false;   // ws = {courses, cur}; S = the open course (all the fields below read and write it)
	function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
	function withId(c) { c = MT.clean(c); c.id = c.id || uid(); return c; }

	function fx(n, d) { return MT.fix(n, d == null ? 1 : d, true) + "%"; }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function save() {
		try { localStorage.setItem(KEY, JSON.stringify(ws)); memOnly = false; } catch (e) { memOnly = true; }
		var n = $("mt-store-note"); if (!n) return;
		n.textContent = memOnly ? "Your browser is blocking storage: copy a link to keep your courses." : ws.courses.length + (ws.courses.length === 1 ? " course" : " courses") + " saved in this browser.";
	}
	function load() {
		var o = null; try { o = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { memOnly = true; }
		if (o && Array.isArray(o.courses) && o.courses.length) ws = { courses: o.courses.slice(0, 40).map(withId), cur: o.cur };
		else if (o && typeof o === "object") ws = { courses: [withId(o)] };     // the first version: one flat set of fields
		else ws = { courses: [withId(MT.blank())] };
		if (!find(ws.cur)) ws.cur = ws.courses[0].id;
		S = find(ws.cur);
	}
	function find(id) { for (var i = 0; i < ws.courses.length; i++) if (ws.courses[i].id === id) return ws.courses[i]; return null; }
	function toast(msg) {
		var t = $("mt-toast"); if (!t) { t = document.createElement("div"); t.id = "mt-toast"; t.className = "tu-toast"; document.body.appendChild(t); }
		t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 1700);
	}
	function undoToast(msg, snap) {
		toast(msg); var t = $("mt-toast");
		t.innerHTML = esc(msg) + ' <button type="button" class="mt-undo">Undo</button>';
		t.querySelector(".mt-undo").onclick = function () { try { var o = JSON.parse(snap); ws = { courses: o.courses.map(withId), cur: o.cur }; S = find(ws.cur) || ws.courses[0]; } catch (e) {} save(); renderAll(); t.classList.remove("tu-toast--show"); };
		clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 6000);
	}

	/* ---------- courses (tabs like the Grade Calculator's) ---------- */
	function renderCourses() {
		$("mt-courses").innerHTML = ws.courses.map(function (c) {
			return '<button type="button" role="tab" class="mt-tab" data-id="' + c.id + '" aria-selected="' + (c === S) + '">' + esc(c.name || "Untitled") + "</button>";
		}).join("") + '<button type="button" class="mt-tab mt-tab--add" id="mt-addcourse">+ Course</button>' +
			'<details class="mt-menu" id="mt-menu"><summary class="tu-btn tu-btn--ghost" aria-label="More for this course">&#8943;</summary><div class="mt-menu-box">' +
			'<button type="button" data-act="dup">&#10697; Duplicate this course</button>' +
			'<button type="button" data-act="clear">&#8634; Clear this course</button>' +
			'<button type="button" data-act="del" class="mt-danger">&#128465; Delete this course</button></div></details>';
	}
	function open(c) { S = c; ws.cur = c.id; save(); renderAll(); }
	function clearCourse() {
		var snap = JSON.stringify(ws), f = MT.blank(S.name); f.id = S.id; f.m = S.m;
		ws.courses[ws.courses.indexOf(S)] = f; S = f; save(); renderAll(); undoToast("Cleared", snap);
	}
	$("mt-courses").addEventListener("click", function (e) {
		if (e.target.closest("#mt-addcourse")) { var c = withId(MT.blank("Course " + (ws.courses.length + 1))); ws.courses.push(c); open(c); $("mt-name").select(); return; }
		var t = e.target.closest(".mt-tab"); if (t && t.dataset.id) { open(find(t.dataset.id)); return; }
		var b = e.target.closest("button[data-act]"); if (!b) return;
		$("mt-menu").open = false;
		if (b.dataset.act === "dup") { var d = withId(JSON.parse(JSON.stringify(S))); d.id = uid(); d.name = (S.name || "Course") + " (copy)"; ws.courses.splice(ws.courses.indexOf(S) + 1, 0, d); open(d); toast("Duplicated"); }
		else if (b.dataset.act === "clear") clearCourse();
		else if (b.dataset.act === "del") {
			var snap = JSON.stringify(ws), i = ws.courses.indexOf(S); ws.courses.splice(i, 1);
			if (!ws.courses.length) ws.courses.push(withId(MT.blank()));
			S = ws.courses[Math.min(i, ws.courses.length - 1)]; ws.cur = S.id; save(); renderAll(); undoToast("Course deleted", snap);
		}
	});
	document.addEventListener("click", function (e) { var m = $("mt-menu"); if (m && m.open && !m.contains(e.target)) m.open = false; });
	$("mt-name").addEventListener("input", function () { S.name = this.value; var t = $("mt-courses").querySelector('.mt-tab[data-id="' + S.id + '"]'); if (t) t.textContent = this.value || "Untitled"; save(); });
	$("mt-clear").addEventListener("click", clearCourse);
	// add courses that came by link (exact copies are skipped; a still-blank single starting course is replaced)
	function addCourses(list, curIdx) {
		var sig = function (c) { return MT.encodeCourses([c], 0); }, have = {};
		ws.courses.forEach(function (c) { have[sig(c)] = c; });
		var fresh = list.filter(function (c) { return !have[sig(c)]; }).map(withId);
		if (ws.courses.length === 1 && MT.isBlank(ws.courses[0]) && fresh.length) ws.courses = [];
		fresh.forEach(function (c) { ws.courses.push(c); });
		S = fresh.length ? fresh[Math.min(curIdx, fresh.length - 1)] : have[sig(list[Math.min(curIdx, list.length - 1)])] || S;
		ws.cur = S.id;
		toast(fresh.length ? "Opened " + fresh.length + (fresh.length === 1 ? " course" : " courses") : "Those courses were already here");
	}
	function stat(label, value, sub, cls) { return '<div class="tu-stat' + (cls ? " " + cls : "") + '"><div class="tu-stat__label">' + label + '</div><div class="tu-stat__value">' + value + '</div><div class="tu-stat__sub">' + sub + "</div></div>"; }
	function letterOf(g) { var l = MT.letter(g); return l ? " (" + l + ")" : ""; }

	/* ---------- fields ---------- */
	function fill() { FIELDS.forEach(function (f) { var el = $("mt-" + f); if (el && el.value !== S[f]) el.value = S[f]; }); $("mt-name").value = S.name; }
	function renderAll() { renderCourses(); setMode(S.m); $("mt-more").open = !!(S.afw || S.at); fill(); render(); save(); }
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
	$("mt-link-all").addEventListener("click", function () {
		var url = location.origin + location.pathname + "?c=" + MT.encodeCourses(ws.courses, ws.courses.indexOf(S)), what = ws.courses.length === 1 ? "your course" : "all " + ws.courses.length + " courses";
		if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(function () { toast("Link copied: " + what); }, function () { prompt("Copy this link:", url); });
		else prompt("Copy this link:", url);
	});
	$("mt-link").addEventListener("click", function () {
		var url = location.origin + location.pathname + this.dataset.q;
		if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(function () { toast("Link copied"); }, function () { prompt("Copy this link:", url); });
		else prompt("Copy this link:", url);
	});

	/* ---------- ask in words (main_js/mes-ask.js: MESAsk.grade reads the question, MESAsk.box draws the box + microphone) ---------- */
	if (window.MESAsk && MESAsk.grade && MESAsk.box) MESAsk.box({
		before: $("mt-courses"), id: "mt-ask", label: "Ask in words", attrs: { "data-dash": "top" },
		placeholder: "e.g. my midterm is 40% of the course and I have 72, what do I need to pass?",
		examples: ["My midterm is forty percent of the course and I have 72. What do I need on it to pass?", "I have an 84, the midterm is worth 25%, I want an A", "I got 65 on a 30% midterm and had 80 before"],
		hint: "Say your grade now, how much the midterm counts and the grade you want (&ldquo;to pass&rdquo; = 50%).",
		parse: MESAsk.grade,
		preview: function (r) { return r.said; },
		fill: function (r) {
			var g = function (v) { return v == null ? null : MT.fix(v, 2, true); };
			if (r.exam === "final" && r.score == null) {
				var u = "/gradecalculator?target=" + encodeURIComponent(g(r.target) || "") + "&current=" + encodeURIComponent(g(r.cur) || "") + "&weight=" + encodeURIComponent(g(r.w) || "");
				return 'That sounds like the <b>final</b>: <a href="' + u + '">open it in the Final Grade Calculator</a>.';
			}
			var miss = [], msg;
			if (r.score != null) {
				var mw = r.weights.midterm != null ? r.weights.midterm : r.weights.exam != null ? r.weights.exam : r.exam === "final" ? null : r.w;
				if (r.cur != null) S.acur = g(r.cur); if (mw != null) S.aw = g(mw); S.as = g(r.score);
				if (r.weights.final != null) S.afw = g(r.weights.final); if (r.target != null) S.at = g(r.target);
				setMode("after"); $("mt-more").open = !!(S.afw || S.at);
				if (!S.acur) miss.push("your grade before the midterm"); if (!S.aw) miss.push("how much the midterm counts");
				var a = MT.after({ cur: S.acur, w: S.aw, score: S.as, fw: S.afw, target: S.at });
				msg = a.status === "ok" ? "&#10003; Your grade becomes <b>" + fx(a.grade, 2) + "</b>." : "";
			} else {
				if (r.cur != null) S.cur = g(r.cur); if (r.w != null) S.w = g(r.w); if (r.target != null) S.t = g(r.target);
				setMode("need");
				if (!S.cur) miss.push("your grade now"); if (!S.w) miss.push("how much the midterm counts"); if (!S.t) miss.push("the grade you want");
				var n = MT.need({ cur: S.cur, w: S.w, target: S.t });
				msg = n.status === "ok" ? "&#10003; You need <b>" + fx(n.needed) + "</b> on the midterm" + (r.tlabel ? " for " + r.tlabel : "") + "."
					: n.status === "secure" ? "&#10003; You already have it: even 0% on the midterm is enough."
					: n.status === "impossible" ? "That is out of reach: it would take " + fx(n.needed) + " on the midterm." : "";
			}
			fill(); save(); render();
			var first = miss.length && $(S.m === "after" ? (!S.acur ? "mt-acur" : "mt-aw") : (!S.cur ? "mt-cur" : !S.w ? "mt-w" : "mt-t"));
			if (first) setTimeout(function () { first.focus(); }, 0);
			return (msg ? msg + " " : "Filled in. ") + (miss.length ? "Still to fill in: " + miss.join(", ") + "." : "Details below.");
		}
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
	var cq = new URLSearchParams(location.search).get("c");
	if (cq) {
		var dec = MT.decodeCourses(cq);
		if (dec) addCourses(dec.courses, dec.cur); else toast("That link could not be read");
		try { history.replaceState(null, "", location.pathname); } catch (e) {}
	}
	renderAll();
	window.addEventListener("storage", function (e) {
		if (e.key !== KEY || (document.activeElement && $("mt").contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName))) return;
		load(); renderAll();
	});
})();
