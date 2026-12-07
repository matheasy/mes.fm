/* MES Animal Personality -- mes.fm/animal-personality (UI). Engine in lib.js (global MESAnimal); BP (birthday-personality lib) for the birthday animal.
 * Links: ?a=<24 digits 0-5>. State: localStorage mes-animal-personality:v1 = {ans:[...], i}. */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("ap"), M = window.MESAnimal;
	if (!root || !M) return;
	var KEY = "mes-animal-personality:v1", N = M.QUESTIONS.length;
	var S = { ans: new Array(N).fill(null), i: 0, mx: 0, my: 3, sel: null };
	try { var sv = JSON.parse(localStorage.getItem(KEY) || "null"); if (sv && Array.isArray(sv.ans) && sv.ans.length === N) { S.ans = sv.ans.map(function (v) { return v >= 1 && v <= 5 ? v : null; }); S.i = Math.min(N, Math.max(0, sv.i | 0)); if (sv.mx >= 0 && sv.mx < 4) S.mx = sv.mx; if (sv.my >= 0 && sv.my < 4) S.my = sv.my; } } catch (e) {}
	var fromLink = false;
	try {
		var qs = new URLSearchParams(location.search), code = M.decode(qs.get("a"));
		if (code) { S.ans = code; S.i = N; fromLink = true; }
		if (qs.has("a")) history.replaceState(null, "", location.pathname + location.hash);
	} catch (e) {}
	function save() { try { localStorage.setItem(KEY, JSON.stringify({ ans: S.ans, i: S.i, mx: S.mx, my: S.my })); } catch (e) {} }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function toast(msg) { var t = $("ap-toast"); if (!t) { t = document.createElement("div"); t.id = "ap-toast"; t.className = "tu-toast"; document.body.appendChild(t); } t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 2200); }
	function an(a) { return /^[AEIOU]/.test(a.name) ? "an" : "a"; }

	/* ---------- quiz ---------- */
	function quiz() {
		var done = S.i >= N;
		$("ap-quiz").hidden = done; $("ap-out").hidden = !done;
		if (done) { result(); return; }
		var q = M.QUESTIONS[S.i];
		$("ap-count").textContent = "Question " + (S.i + 1) + " of " + N;
		$("ap-bar").style.width = (S.i / N * 100) + "%";
		$("ap-q").textContent = q.text;
		$("ap-scale").innerHTML = M.SCALE.map(function (lab, k) {
			var v = k + 1, on = S.ans[S.i] === v;
			return '<button type="button" role="radio" aria-checked="' + on + '" class="ap-opt ap-o' + v + (on ? " is-on" : "") + '" data-v="' + v + '"><span class="ap-dot" aria-hidden="true"></span><span class="ap-ol">' + lab + "</span></button>";
		}).join("");
		$("ap-back").disabled = S.i === 0;
	}
	function answer(v) { S.ans[S.i] = v; S.i++; save(); quiz(); if (S.i >= N) $("ap-out").scrollIntoView({ block: "start", behavior: "smooth" }); }
	$("ap-scale").addEventListener("click", function (e) { var b = e.target.closest(".ap-opt"); if (b) answer(+b.dataset.v); });
	$("ap-back").addEventListener("click", function () { if (S.i > 0) { S.i--; save(); quiz(); } });
	$("ap-skip").addEventListener("click", function () { S.ans[S.i] = null; S.i++; save(); quiz(); });
	$("ap-restart").addEventListener("click", restart);
	$("ap-again").addEventListener("click", function () { restart(); $("ap-quiz").scrollIntoView({ block: "start", behavior: "smooth" }); });
	function restart() { S.ans = new Array(N).fill(null); S.i = 0; save(); quiz(); ladderPaint(); mapPaint(); }
	document.addEventListener("keydown", function (e) {
		if ($("ap-quiz").hidden || e.ctrlKey || e.metaKey || e.altKey) return;
		var t = e.target; if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;
		if (/^[1-5]$/.test(e.key)) { e.preventDefault(); answer(+e.key); }
		else if (e.key === "ArrowLeft" && S.i > 0) { e.preventDefault(); S.i--; save(); quiz(); }
	});

	/* ---------- result ---------- */
	var R = null;
	function result() {
		R = M.answered(S.ans) >= 6 ? M.result(S.ans) : null;
		if (!R) { $("ap-name").textContent = "Answer a few more"; $("ap-tag").textContent = "You skipped too many statements to find your animal."; $("ap-emoji").textContent = "❔"; $("ap-tier").textContent = ""; return; }
		var a = R.animal;
		$("ap-emoji").textContent = a.emoji;
		$("ap-name").textContent = a.name;
		$("ap-tag").textContent = a.tag;
		$("ap-tier").innerHTML = '<span class="ap-tb ap-t-' + R.tier.id + '">' + R.tier.name + "</span> about 1 in " + R.oneIn + " people who take this test";
		$("ap-traits").innerHTML = M.TRAITS.map(function (t, i) {
			var v = R.v[i], pct = Math.abs(v) * 50, left = v < 0 ? 50 - pct : 50;
			var word = Math.abs(v) < 0.15 ? "Balanced" : (v < 0 ? t.lo : t.hi) + (Math.abs(v) > 0.6 ? ", strongly" : "");
			return '<div class="ap-tr"><div class="ap-trh"><b>' + t.name + "</b><span>" + word + '</span></div><div class="ap-trbar"><span class="ap-trl">' + t.lo + '</span><div class="ap-trk"><i style="left:' + left + "%;width:" + pct + "%;background:" + t.col + '"></i><em style="left:' + (50 + v * 50) + '%"></em></div><span class="ap-trr">' + t.hi + "</span></div></div>";
		}).join("");
		$("ap-top").innerHTML = R.top.map(function (x, k) {
			return '<button type="button" class="ap-tm" data-id="' + x.a.id + '"><span class="ap-tme" aria-hidden="true">' + x.a.emoji + '</span><span class="ap-tmn">' + (k ? "" : "<b>") + x.a.name + (k ? "" : "</b>") + '<small>' + M.tierOf(x.a.id).name + '</small></span><span class="ap-tmb"><i style="width:' + x.match + '%"></i></span><span class="ap-tmp">' + x.match + "%</span></button>";
		}).join("");
		$("ap-ph").textContent = "The " + a.name + " in you";
		$("ap-text").textContent = a.text;
		$("ap-str").innerHTML = a.str.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("");
		$("ap-watch").innerHTML = a.watch.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("");
		$("ap-work").innerHTML = "<b>At work:</b> " + esc(a.work);
		$("ap-pals").innerHTML = "<b>Gets on best with:</b> " + a.pals.map(function (id) { var p = M.BY[id]; return '<button type="button" class="ap-pal" data-id="' + id + '">' + p.emoji + " " + p.name + "</button>"; }).join(" ");
		if (fromLink) { fromLink = false; toast("Shared result loaded. Take the test yourself with “Take it again”."); }
	}
	root.addEventListener("click", function (e) { var b = e.target.closest("[data-id]"); if (b && !b.closest(".ap-ladder") && !b.closest(".ap-map")) detail(b.dataset.id, true); });
	function link() { return location.origin + location.pathname + "?a=" + M.encode(S.ans); }
	$("ap-copy").addEventListener("click", function () { copy(link()); });
	$("ap-sharebtn").addEventListener("click", function () {
		if (!R) return;
		var txt = "I am " + an(R.animal) + " " + R.animal.name + " " + R.animal.emoji + " (" + R.tier.name + "). Which animal are you?";
		if (navigator.share) navigator.share({ title: "MES Animal Personality", text: txt, url: link() }).catch(function () {}); else copy(txt + " " + link());
	});
	function copy(t) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast("Copied"); }, function () { prompt("Copy this:", t); }); }

	/* ---------- rarity ladder ---------- */
	function ladderPaint() {
		var mine = R && S.i >= N ? R.animal.id : null, L = M.ladder(), n = L.length;
		$("ap-ladder").innerHTML = L.map(function (row, k) {
			var w = 46 + (k / (n - 1)) * 54;
			return '<div class="ap-tierrow ap-t-' + row.tier.id + '" style="width:' + w + '%"><div class="ap-tierh"><b>' + row.tier.name + "</b><small>" + row.tier.note + '</small></div><div class="ap-chips">' +
				row.animals.map(function (a) { return '<button type="button" class="ap-chip' + (a.id === mine ? " is-me" : "") + (a.id === S.sel ? " is-sel" : "") + '" data-id="' + a.id + '" title="' + a.name + ": about 1 in " + M.oneIn(a.id) + '"><span aria-hidden="true">' + a.emoji + "</span>" + a.name + (a.id === mine ? " <em>you</em>" : "") + "</button>"; }).join("") + "</div></div>";
		}).join("");
		$("ap-ladnote").textContent = mine ? "Yours is outlined." : "Take the test to see where you land.";
	}
	$("ap-ladder").addEventListener("click", function (e) { var b = e.target.closest(".ap-chip"); if (b) detail(b.dataset.id); });
	function detail(id, scroll) {
		var a = M.BY[id]; if (!a) return;
		S.sel = id; var t = M.tierOf(id), d = $("ap-detail");
		d.hidden = false;
		d.innerHTML = '<div class="ap-dh"><span class="ap-de" aria-hidden="true">' + a.emoji + '</span><div><h4>' + a.name + ' <span class="ap-tb ap-t-' + t.id + '">' + t.name + '</span></h4><p class="ap-dtag">' + esc(a.tag) + " About 1 in " + M.oneIn(id) + ' people who take this test.</p></div><button type="button" class="ap-dx" aria-label="Close">×</button></div><p>' + esc(a.text) + '</p><p class="ap-dmini"><b>Strengths:</b> ' + a.str.map(esc).join(" · ") + "<br><b>Watch out for:</b> " + a.watch.map(esc).join(" · ") + "<br><b>At work:</b> " + esc(a.work) + "</p>" +
			'<div class="ap-dtr">' + M.TRAITS.map(function (tr, i) { var v = a.p[i]; return '<span><b>' + tr.name + "</b> " + (Math.abs(v) < 0.15 ? "balanced" : (v < 0 ? tr.lo : tr.hi).toLowerCase()) + "</span>"; }).join("") + "</div>";
		ladderPaint(); mapPaint();
		if (scroll) $("ap-ladder").scrollIntoView({ block: "start", behavior: "smooth" });
	}
	$("ap-detail").addEventListener("click", function (e) { if (e.target.closest(".ap-dx")) { S.sel = null; $("ap-detail").hidden = true; ladderPaint(); mapPaint(); } });

	/* ---------- map (SVG scatter on two traits) ---------- */
	function fillMapSel() {
		var o = M.TRAITS.map(function (t, i) { return '<option value="' + i + '">' + t.name + " (" + t.lo + " → " + t.hi + ")</option>"; }).join("");
		$("ap-mx").innerHTML = o; $("ap-my").innerHTML = o; $("ap-mx").value = S.mx; $("ap-my").value = S.my;
	}
	function mapPaint() {
		var W = 600, H = 420, P = 40, X = S.mx, Y = S.my, mine = R && S.i >= N ? R : null;
		var sx = function (v) { return P + (v + 1) / 2 * (W - 2 * P); }, sy = function (v) { return H - P - (v + 1) / 2 * (H - 2 * P); };
		var tx = M.TRAITS[X], ty = M.TRAITS[Y], g = "";
		g += '<rect x="' + P + '" y="' + P + '" width="' + (W - 2 * P) + '" height="' + (H - 2 * P) + '" class="ap-mbg" rx="8"/>';
		g += '<line x1="' + sx(0) + '" y1="' + P + '" x2="' + sx(0) + '" y2="' + (H - P) + '" class="ap-max"/><line x1="' + P + '" y1="' + sy(0) + '" x2="' + (W - P) + '" y2="' + sy(0) + '" class="ap-max"/>';
		g += '<text x="' + P + '" y="' + (H - 12) + '" class="ap-mlab">← ' + tx.lo + '</text><text x="' + (W - P) + '" y="' + (H - 12) + '" class="ap-mlab ap-mr">' + tx.hi + ' →</text>';
		g += '<text x="10" y="' + (P - 14) + '" class="ap-mlab">↑ ' + ty.hi + '</text><text x="' + (P + 6) + '" y="' + (H - P - 8) + '" class="ap-mlab ap-msub">↓ ' + ty.lo + "</text>";
		// spread points that land on top of each other, then put a name above its point when another point sits just below it
		var pts = M.ANIMALS.map(function (a) { return { a: a, x: sx(a.p[X]), y: sy(a.p[Y]) }; });
		for (var it = 0; it < 40; it++) pts.forEach(function (p, i) { pts.forEach(function (q, j) {
			if (j <= i) return; var dx = q.x - p.x, dy = q.y - p.y, d = Math.sqrt(dx * dx + dy * dy) || 0.01;
			if (d < 38) { var f = (38 - d) / 2; dx /= d; dy /= d; if (dx === 0 && dy === 0) dx = 1; p.x -= dx * f; p.y -= dy * f; q.x += dx * f; q.y += dy * f; }
		}); });
		pts.forEach(function (p) { p.x = Math.max(P + 18, Math.min(W - P - 18, p.x)); p.y = Math.max(P + 18, Math.min(H - P - 30, p.y)); });
		pts.forEach(function (p) { p.up = p.y > P + 34 && pts.some(function (q) { return q !== p && Math.abs(q.x - p.x) < 44 && q.y > p.y && q.y - p.y < 46; }); });
		pts.forEach(function (pt) {
			var a = pt.a, x = pt.x, y = pt.y, me = mine && mine.animal.id === a.id, sel = S.sel === a.id;
			g += '<g class="ap-mpt' + (me ? " is-me" : "") + (sel ? " is-sel" : "") + '" data-id="' + a.id + '" tabindex="0" role="button" aria-label="' + a.name + '"><circle cx="' + x + '" cy="' + y + '" r="17"/><text x="' + x + '" y="' + (y + 6) + '" class="ap-memo">' + a.emoji + '</text><text x="' + x + '" y="' + (pt.up ? y - 22 : y + 31) + '" class="ap-mname">' + a.name + "</text></g>";
		});
		if (mine) { var mx = sx(mine.v[X]), my = sy(mine.v[Y]); g += '<g class="ap-you-pt"><circle cx="' + mx + '" cy="' + my + '" r="11"/><circle cx="' + mx + '" cy="' + my + '" r="3.5" class="ap-youc"/><text x="' + (mx + 15) + '" y="' + (my - 12) + '" class="ap-youl">You</text></g>'; }
		$("ap-map").innerHTML = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Animals placed by ' + tx.name + " and " + ty.name + '">' + g + "</svg>";
	}
	$("ap-mx").addEventListener("change", function () { S.mx = +this.value; if (S.mx === S.my) { S.my = (S.mx + 1) % 4; $("ap-my").value = S.my; } save(); mapPaint(); });
	$("ap-my").addEventListener("change", function () { S.my = +this.value; if (S.mx === S.my) { S.mx = (S.my + 3) % 4; $("ap-mx").value = S.mx; } save(); mapPaint(); });
	$("ap-map").addEventListener("click", function (e) { var g = e.target.closest(".ap-mpt"); if (g) detail(g.dataset.id); });
	$("ap-map").addEventListener("keydown", function (e) { var g = e.target.closest(".ap-mpt"); if (g && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); detail(g.dataset.id); } });

	/* ---------- birthday animal ---------- */
	var BD = { mo: new Date().getMonth() + 1, d: new Date().getDate() };
	try { var bp = JSON.parse(localStorage.getItem("mes-birthday-personality:v1") || "null"); if (bp && bp.mine && bp.mine.mo) BD = { mo: bp.mine.mo, d: bp.mine.d }; } catch (e) {}
	function bdFill() {
		if (!window.BP) { $("ap-bdout").textContent = ""; return; }
		$("ap-bm").innerHTML = BP.MONTHS.map(function (m, i) { return '<option value="' + (i + 1) + '">' + m + "</option>"; }).join("");
		bdDays();
	}
	function bdDays() { var n = BP.daysIn(BD.mo), h = ""; for (var d = 1; d <= n; d++) h += "<option>" + d + "</option>"; $("ap-bd").innerHTML = h; BD.d = Math.min(BD.d, n); $("ap-bm").value = BD.mo; $("ap-bd").value = BD.d; bdShow(); }
	function bdShow() {
		var b = M.birthdayAnimal(BD.mo, BD.d); if (!b) return;
		var a = b.animal, same = R && S.i >= N && R.animal.id === a.id;
		$("ap-bdout").innerHTML = '<div class="ap-bdres"><span class="ap-bde" aria-hidden="true">' + a.emoji + '</span><div><p class="ap-bdt">Born on ' + BP.MONTHS[BD.mo - 1] + " " + BD.d + ": <b>the " + a.name + "</b></p><p class=\"ap-bds\">" + esc(b.sign) + " (" + b.element + ", " + b.modality.toLowerCase() + "), day number " + b.dayNumber + ". " + esc(a.tag) +
			(R && S.i >= N ? (same ? " <b>Same as your test result!</b>" : " Your test said " + an(R.animal) + " " + R.animal.name + ": you are more than your birthday.") : "") +
			'</p><p class="ap-bdl"><a href="/birthday-personality?m=' + BD.mo + "&d=" + BD.d + '">' + esc(b.title) + ": read this birthday's portrait →</a> <button type=\"button\" class=\"ap-pal\" data-id=\"" + a.id + '">About the ' + a.name + "</button></p></div></div>";
	}
	$("ap-bm").addEventListener("change", function () { BD.mo = +this.value; bdDays(); });
	$("ap-bd").addEventListener("change", function () { BD.d = +this.value; bdShow(); });

	fillMapSel(); quiz(); bdFill();
	setTimeout(function () { ladderPaint(); mapPaint(); }, 0);   // the rarity table takes ~0.15 s to work out the first time
	window.MESAnimalDebug = { S: S, answer: answer, detail: detail };
})();
