/* MES Weighted Average Calculator -- pure maths + share encoding (no DOM). Browser global `WA`; node: require('./tool_apps_src/weighted-average-calculator/lib.js')
 * rows: [{ n (name), v (value / grade), w (weight) }] ; tests: node tool_apps_src/weighted-average-tests.js */
(function (root) {
	"use strict";
	function num(v) {
		if (v == null) return null;
		var t = String(v).trim().replace(/%/g, "").replace(/\s+/g, "");
		if (t === "") return null;
		if (/^-?\d+,\d{1,3}$/.test(t) && !/^-?\d{1,3},\d{3}$/.test(t)) t = t.replace(",", "."); else t = t.replace(/,/g, "");
		if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
		var n = parseFloat(t); return isFinite(n) ? n : null;
	}
	function fix(n, d, trim) {
		if (n == null || !isFinite(n)) return "";
		var s = (Math.round(n * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d);
		if (Object.is(parseFloat(s), -0)) s = (0).toFixed(d);
		return trim ? s.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "") : s;
	}
	function blankRow() { return { n: "", v: "", w: "" }; }
	// -> { used, skipped, sumW, sumVW, avg, simple, rows: [{i, v, w, share, contrib}], warn }
	function compute(rows) {
		var out = { used: 0, skipped: 0, sumW: 0, sumVW: 0, sumV: 0, avg: null, simple: null, rows: [], warn: "" };
		rows.forEach(function (x, i) {
			var v = num(x.v), w = num(x.w);
			if (v == null && w == null) return;
			if (v == null || w == null) { out.skipped++; return; }
			if (w < 0) { out.warn = "A weight is negative, so that row is not counted."; out.skipped++; return; }
			out.used++; out.sumW += w; out.sumVW += v * w; out.sumV += v; out.rows.push({ i: i, v: v, w: w });
		});
		if (out.used) {
			out.simple = out.sumV / out.used;
			if (out.sumW > 0) { out.avg = out.sumVW / out.sumW; out.rows.forEach(function (r) { r.share = r.w / out.sumW * 100; r.contrib = r.v * r.w / out.sumW; }); }
			else out.warn = out.warn || "All the weights are zero, so there is nothing to average.";
		}
		return out;
	}
	function b64e(str) { var b = typeof Buffer !== "undefined" ? Buffer.from(str, "utf8").toString("base64") : btoa(unescape(encodeURIComponent(str))); return b.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
	function b64d(s) { s = String(s).replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return typeof Buffer !== "undefined" ? Buffer.from(s, "base64").toString("utf8") : decodeURIComponent(escape(atob(s))); }
	function encode(rows, title) {
		var o = rows.map(function (x) { return [x.n || "", x.v || "", x.w || ""]; });
		while (o.length && !o[o.length - 1].join("")) o.pop();
		return "1" + b64e(JSON.stringify([title || "", o]));
	}
	function decode(s) {
		try {
			s = String(s || ""); if (s.charAt(0) !== "1") return null;
			var j = JSON.parse(b64d(s.slice(1))); if (!Array.isArray(j) || !Array.isArray(j[1])) return null;
			var rows = j[1].slice(0, 300).map(function (a) { return { n: String(a[0] || "").slice(0, 60), v: String(a[1] || "").slice(0, 14), w: String(a[2] || "").slice(0, 14) }; });
			while (rows.length < 5) rows.push(blankRow());
			return { title: String(j[0] || "").slice(0, 60), rows: rows };
		} catch (e) { return null; }
	}
	// "90,80,70" + "3,4,2" -> rows (for ?g=&w= links); pads / trims to the longer list
	function fromLists(g, w) {
		var a = String(g || "").split(/[,;|\s]+/).filter(Boolean), b = String(w || "").split(/[,;|\s]+/).filter(Boolean), n = Math.max(a.length, b.length), rows = [];
		for (var i = 0; i < Math.min(n, 300); i++) rows.push({ n: "", v: a[i] || "", w: b[i] || "" });
		while (rows.length < 5) rows.push(blankRow());
		return rows;
	}
	var WA = { num: num, fix: fix, blankRow: blankRow, compute: compute, encode: encode, decode: decode, fromLists: fromLists };
	if (typeof module !== "undefined" && module.exports) module.exports = WA; else root.WA = WA;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Weighted Average Calculator 2.0 -- mes.fm/weighted-average-calculator (UI; maths + share encoding in lib.js, global WA).
 * localStorage "mes-weighted-average:v1"; ?s=<encoded list> carries a list to another device; ?g=90,80&w=3,4 simple links.
 */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("wa");
	if (!root || !window.WA) return;
	var KEY = "mes-weighted-average:v1";
	var EXAMPLES = [
		["Courses by credits", "Fall semester", [["Calculus", "91", "4"], ["Physics", "84", "4"], ["History", "78", "3"], ["English", "88", "3"], ["Art", "95", "2"]]],
		["Assignments by percent", "Biology", [["Quizzes", "88", "20"], ["Labs", "92", "25"], ["Midterm", "76", "25"], ["Final", "81", "30"]]]
	];
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	var st = { title: "", dec: 2, rows: [] }, memOnly = false;
	function pad() { while (st.rows.length < 5) st.rows.push(WA.blankRow()); }
	function load() {
		try { var s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s && Array.isArray(s.rows)) { st.title = String(s.title || ""); st.dec = +s.dec >= 0 && +s.dec <= 4 ? +s.dec : 2; st.rows = s.rows.map(function (x) { return { n: String(x.n || ""), v: String(x.v || ""), w: String(x.w || "") }; }); } } catch (e) { memOnly = true; }
		if (!st.rows.length) pad();
	}
	function save() {
		try { localStorage.setItem(KEY, JSON.stringify(st)); memOnly = false; } catch (e) { memOnly = true; }
		$("wa-store-note").textContent = memOnly ? "Storage is unavailable, so this list will be lost when you close the app. Copy a link to keep it." : "Saved in this browser.";
	}
	function toast(msg) {
		var t = $("wa-toast"); if (!t) { t = document.createElement("div"); t.id = "wa-toast"; t.className = "tu-toast"; document.body.appendChild(t); }
		t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 1700);
	}
	function copy(text, msg) {
		function fb() { var ta = document.createElement("textarea"); ta.value = text; ta.style.cssText = "position:fixed;left:-9999px;top:0"; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); toast(msg); } catch (e) { toast("Copy failed"); } document.body.removeChild(ta); }
		if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { toast(msg); }, fb); else fb();
	}
	function notice(h) { var n = $("wa-notice"); n.innerHTML = h || ""; n.hidden = !h; }

	function rowHtml(x, i) {
		return '<div class="wa-row rw-row" data-i="' + i + '"><span class="wa-n rw-num">' + (i + 1) + '</span>' +
			'<div class="wa-f rw-f rw-name wa-f-n"><label>Name</label><input class="tu-input" data-k="n" type="text" maxlength="60" autocomplete="off" placeholder="optional" value="' + esc(x.n) + '"></div>' +
			'<div class="wa-f rw-f"><label>Grade</label><input class="tu-input" data-k="v" type="text" inputmode="decimal" autocomplete="off" value="' + esc(x.v) + '"></div>' +
			'<div class="wa-f rw-f"><label>Weight</label><input class="tu-input" data-k="w" type="text" inputmode="decimal" autocomplete="off" value="' + esc(x.w) + '"></div>' +
			'<button type="button" class="tu-btn tu-btn--ghost wa-del rw-del" title="Remove this row" aria-label="Remove row ' + (i + 1) + '">✕</button></div>';
	}
	
	/* ---------- row layout options: names on / off, table layout. One preference shared by the grade, GPA and weighted-average calculators ---------- */
	var RW = { names: true, table: false, KEY: "mes-rowprefs:v1" };
	try { var rwo = JSON.parse(localStorage.getItem(RW.KEY) || "{}"); if (rwo.names === false) RW.names = false; if (rwo.table === true) RW.table = true; } catch (e) {}
	function rwBar(box, redraw) {
		var bar = document.createElement("div"); bar.className = "rw-bar";
		bar.innerHTML = '<button type="button" class="tu-chip" data-rw="names" title="Show or hide the name field on every row (rows are then just numbered)">Names</button><button type="button" class="tu-chip" data-rw="table" title="Compact table layout for quick entry">Table layout</button>';
		box.parentNode.insertBefore(bar, box);
		bar.addEventListener("click", function (e) { var b = e.target.closest("[data-rw]"); if (!b) return; RW[b.dataset.rw] = !RW[b.dataset.rw]; try { localStorage.setItem(RW.KEY, JSON.stringify({ names: RW.names, table: RW.table })); } catch (x) {} redraw(); });
	}
	function rwDecorate(box) {
		box.dataset.names = RW.names ? "1" : "0"; box.dataset.table = RW.table ? "1" : "0";
		var bar = box.previousElementSibling; if (bar && bar.classList.contains("rw-bar")) [].forEach.call(bar.children, function (b) { b.setAttribute("aria-pressed", String(!!RW[b.dataset.rw])); });
		var first = box.querySelector(".rw-row"); if (!first) return;
		var f = [].slice.call(first.querySelectorAll(".rw-f")), nOther = f.filter(function (x) { return !x.classList.contains("rw-name"); }).length, pts = !!first.querySelector(".rw-pts");
		box.style.setProperty("--rw-cols", "1.7em " + (RW.names ? "minmax(0,1.6fr) " : "") + "repeat(" + nOther + ",minmax(0,1fr)) " + (pts ? "3.6em " : "") + "2.3em");
		if (RW.table) { var h = '<div class="rw-head"><span>#</span>'; f.forEach(function (x) { if (RW.names || !x.classList.contains("rw-name")) h += "<span>" + esc(x.querySelector("label").textContent) + "</span>"; }); box.insertAdjacentHTML("afterbegin", h + (pts ? "<span>Pts</span>" : "") + "<span></span></div>"); }
	}
	function renderRows() { $("wa-rows").innerHTML = st.rows.map(rowHtml).join(""); rwDecorate($("wa-rows")); }
	rwBar($("wa-rows"), renderRows);
	$("wa-rows").addEventListener("input", function (e) { var r = e.target.closest(".wa-row"); if (!r) return; st.rows[+r.dataset.i][e.target.dataset.k] = e.target.value; save(); update(); });
	$("wa-rows").addEventListener("click", function (e) {
		var b = e.target.closest(".wa-del"); if (!b) return; var i = +b.closest(".wa-row").dataset.i;
		if (st.rows.length > 1) st.rows.splice(i, 1); else st.rows[0] = WA.blankRow();
		save(); renderRows(); update();
	});
	$("wa-rows").addEventListener("keydown", function (e) {   // Enter moves down a column; on the last row it adds one
		if (e.key !== "Enter" || !e.target.dataset.k) return;
		e.preventDefault(); var r = e.target.closest(".wa-row"), next = r.nextElementSibling;
		if (!next) { st.rows.push(WA.blankRow()); save(); renderRows(); next = $("wa-rows").lastElementChild; }
		var inp = next.querySelector('[data-k="' + e.target.dataset.k + '"]'); if (inp) inp.focus();
	});
	$("wa-add").onclick = function () { st.rows.push(WA.blankRow()); save(); renderRows(); update(); var l = $("wa-rows").querySelector(".wa-row:last-child input"); if (l) l.focus(); };
	$("wa-equal").onclick = function () { var n = 0; st.rows.forEach(function (x) { if (WA.num(x.v) != null) { x.w = "1"; n++; } }); if (!n) { toast("Enter some grades first"); return; } save(); renderRows(); update(); toast("Every row now has weight 1"); };
	$("wa-clear").onclick = function () { var snap = JSON.stringify(st); st.title = ""; st.rows = []; pad(); save(); fillTitle(); renderRows(); update(); notice('List cleared. <button type="button" class="tu-chip" id="wa-undo">Undo</button>'); $("wa-undo").onclick = function () { st = JSON.parse(snap); save(); fillTitle(); renderRows(); update(); notice(""); }; };
	// saved lists: named copies of the list, kept in this browser (own key, never in share links)
	var LKEY = "mes-weighted-average:lists", lists = [];
	try { var ls = JSON.parse(localStorage.getItem(LKEY) || "[]"); if (Array.isArray(ls)) lists = ls.filter(function (x) { return x && x.n && Array.isArray(x.rows); }).slice(0, 30); } catch (e) {}
	function storeLists() { try { localStorage.setItem(LKEY, JSON.stringify(lists)); } catch (e) {} }
	function renderLists() {
		var cur = st.title.trim().toLowerCase();
		$("wa-saved").hidden = !lists.length;
		$("wa-saved-chips").innerHTML = lists.map(function (x, i) {
			return '<span class="wa-chip' + (cur && x.n.toLowerCase() === cur ? " wa-on" : "") + '"><button type="button" class="tu-chip" data-open="' + i + '">' + esc(x.n) + '</button><button type="button" class="wa-x" data-del="' + i + '" aria-label="Delete ' + esc(x.n) + '">&times;</button></span>';
		}).join("");
	}
	$("wa-savelist").onclick = function () {
		var used = st.rows.filter(function (r) { return WA.num(r.v) != null || WA.num(r.w) != null; });
		if (!used.length) { toast("Enter some grades first"); return; }
		var name = st.title.trim().slice(0, 60);
		if (!name) { name = "List " + (lists.length + 1); st.title = name; fillTitle(); }
		var copyOf = { n: name, d: st.dec, rows: st.rows.map(function (r) { return { n: r.n, v: r.v, w: r.w }; }) }, at = -1;
		lists.forEach(function (x, i) { if (x.n.toLowerCase() === name.toLowerCase()) at = i; });
		if (at >= 0) lists[at] = copyOf; else if (lists.length >= 30) { toast("Up to 30 saved lists: delete one first"); return; } else lists.unshift(copyOf);
		storeLists(); save(); renderLists(); toast((at >= 0 ? "Updated " : "Saved ") + "\u201c" + name + "\u201d");
	};
	$("wa-saved-chips").addEventListener("click", function (e) {
		var o = e.target.closest("[data-open]"), d = e.target.closest("[data-del]");
		if (o) {
			var x = lists[+o.dataset.open], snap = JSON.stringify(st); if (!x) return;
			st.title = x.n; st.dec = +x.d >= 0 && +x.d <= 4 ? +x.d : 2; st.rows = x.rows.map(function (r) { return { n: r.n, v: r.v, w: r.w }; }); pad(); save(); fillTitle(); renderRows(); update(); renderLists();
			notice('Opened \u201c' + esc(x.n) + '\u201d. <button type="button" class="tu-chip" id="wa-undo2">Undo</button>');
			$("wa-undo2").onclick = function () { st = JSON.parse(snap); save(); fillTitle(); renderRows(); update(); renderLists(); notice(""); };
		} else if (d) {
			var i = +d.dataset.del, gone = lists[i]; if (!gone) return; lists.splice(i, 1); storeLists(); renderLists();
			notice('Deleted \u201c' + esc(gone.n) + '\u201d. <button type="button" class="tu-chip" id="wa-undo3">Undo</button>');
			$("wa-undo3").onclick = function () { lists.splice(i, 0, gone); storeLists(); renderLists(); notice(""); };
		}
	});
	$("wa-title").addEventListener("input", function () { st.title = this.value; save(); renderLists(); });
	$("wa-dec").addEventListener("change", function () { st.dec = +this.value; save(); update(); });
	function fillTitle() { $("wa-title").value = st.title; $("wa-dec").value = String(st.dec); }

	// paste from a spreadsheet: [name] grade weight per line
	$("wa-paste").onclick = function () { $("wa-pastebox").hidden = false; $("wa-pastetext").focus(); };
	$("wa-pastecancel").onclick = function () { $("wa-pastebox").hidden = true; };
	$("wa-pastego").onclick = function () {
		var rows = [];
		$("wa-pastetext").value.split(/\r?\n/).forEach(function (line) {
			line = line.trim(); if (!line) return;
			var parts = line.indexOf("\t") >= 0 ? line.split("\t") : /[;]/.test(line) ? line.split(";") : line.indexOf(",") >= 0 && line.split(",").length >= 2 && !/^\s*-?\d+,\d{1,2}\s*$/.test(line) ? line.split(",") : line.split(/\s+/);
			parts = parts.map(function (p) { return p.trim(); }).filter(function (p, i, a) { return p !== "" || i < a.length; });
			var nums = parts.filter(function (p) { return WA.num(p) != null; });
			if (nums.length < 2) return;
			var name = parts.filter(function (p) { return WA.num(p) == null; }).join(" ");
			rows.push({ n: name.slice(0, 60), v: String(nums[nums.length - 2]), w: String(nums[nums.length - 1]) });
		});
		if (!rows.length) { toast("No rows with a grade and a weight found"); return; }
		var n = rows.length; st.rows = rows; pad(); save(); renderRows(); update(); $("wa-pastebox").hidden = true; $("wa-pastetext").value = ""; toast("Loaded " + n + (n === 1 ? " row" : " rows"));
	};

	$("wa-examples").innerHTML = EXAMPLES.map(function (x, i) { return '<button type="button" class="tu-chip" data-i="' + i + '">' + esc(x[0]) + "</button>"; }).join("");
	$("wa-examples").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return; var ex = EXAMPLES[+b.dataset.i];
		st.title = ex[1]; st.rows = ex[2].map(function (r) { return { n: r[0], v: r[1], w: r[2] }; }); pad(); save(); fillTitle(); renderRows(); update();
	});

	function stat(l, v, s, c) { return '<div class="tu-stat' + (c ? " " + c : "") + '"><div class="tu-stat__label">' + l + '</div><div class="tu-stat__value">' + v + '</div><div class="tu-stat__sub">' + s + "</div></div>"; }
	var last = null, namesOff = false;
	$("wa-tnames").onclick = function () { namesOff = !namesOff; update(); };
	function update() {
		var R = WA.compute(st.rows), d = st.dec; last = R;
		var ok = R.avg != null; $("wa-empty").hidden = ok || R.used > 0 && R.sumW > 0; $("wa-out").hidden = !ok;
		if (!ok) { if (R.warn || R.skipped) { $("wa-empty").hidden = false; } return; }
		$("wa-hero").innerHTML = stat("Weighted average", WA.fix(R.avg, d), "weights counted: " + WA.fix(R.sumW, 4, true), "tu-stat--hero") +
			stat("Plain average", WA.fix(R.simple, d), "every row counted equally") +
			stat("Rows used", String(R.used), R.skipped ? R.skipped + " row" + (R.skipped > 1 ? "s" : "") + " skipped: a grade needs a weight and a weight needs a grade" : "") +
			stat("Total weight", WA.fix(R.sumW, 4, true), "sum of all the weights");
		var anyName = R.rows.some(function (r) { return String(st.rows[r.i].n || "").trim(); }), showN = anyName && !namesOff;   // the Name column only exists once a name has been typed, and can be switched off
		var tg = $("wa-tnames"); tg.hidden = !anyName; tg.setAttribute("aria-pressed", String(showN));
		var nh = showN ? "<th>Name</th>" : "";
		var h = "<thead><tr><th>#</th>" + nh + "<th>Grade</th><th>Weight</th><th>Share of total</th><th>Grade &times; weight</th></tr></thead><tbody>" +
			R.rows.map(function (r) { var x = st.rows[r.i]; return "<tr><td>" + (r.i + 1) + "</td>" + (showN ? "<td>" + esc(x.n) + "</td>" : "") + "<td>" + WA.fix(r.v, 4, true) + "</td><td>" + WA.fix(r.w, 4, true) + "</td><td>" + WA.fix(r.share, 1) + "%</td><td>" + WA.fix(r.v * r.w, 4, true) + "</td></tr>"; }).join("") +
			"<tr class=\"wa-total\"><td></td>" + (showN ? "<td>Total</td><td></td>" : "<td>Total</td>") + "<td>" + WA.fix(R.sumW, 4, true) + "</td><td>100%</td><td>" + WA.fix(R.sumVW, 4, true) + "</td></tr></tbody>";
		$("wa-table").innerHTML = h;
		$("wa-formula").innerHTML = "Weighted average = " + WA.fix(R.sumVW, 4, true) + " &divide; " + WA.fix(R.sumW, 4, true) + " = <b>" + WA.fix(R.avg, d) + "</b>" + (R.warn ? ' &middot; <span class="wa-warn">' + esc(R.warn) + "</span>" : "");
	}
	$("wa-copy").onclick = function () { if (last && last.avg != null) copy(WA.fix(last.avg, st.dec), "Copied " + WA.fix(last.avg, st.dec)); };
	$("wa-csv").onclick = function () {
		if (!last) return; var lines = ["Name\tGrade\tWeight"];
		last.rows.forEach(function (r) { lines.push((st.rows[r.i].n || "") + "\t" + r.v + "\t" + r.w); });
		lines.push("Weighted average\t" + WA.fix(last.avg, st.dec) + "\t" + WA.fix(last.sumW, 4, true)); copy(lines.join("\n"), "Copied: paste it into a spreadsheet");
	};
	// "Share your result" in the Comments box (main_js/mes-comments.js) asks the page for its share link
	window.MESShareLink = function () { return last && last.avg != null ? { url: "https://mes.fm" + "/weighted-average-calculator?s=" + WA.encode(st.rows, st.title), text: "My weighted average:" } : null; };
	$("wa-link").onclick = function () {
		var url = "https://mes.fm" + "/weighted-average-calculator?s=" + WA.encode(st.rows, st.title);
		copy(url, "Link copied: paste it on any device"); notice(url.length > 6000 ? "That link is " + url.length.toLocaleString() + " characters long; a few chat apps cut long links." : "");
	};
	$("wa-import").onclick = function () {
		var t = prompt("Paste a Weighted Average link (copied from the app or from mes.fm/weighted-average-calculator):", "");
		if (!t) return;
		var mm = String(t).match(/[?&]s=([A-Za-z0-9_-]+)/), dec = mm && WA.decode(mm[1]);
		if (dec && confirm("Replace the list on this device with the one in that link?")) { st.title = dec.title; st.rows = dec.rows; pad(); save(); fillTitle(); renderRows(); update(); toast("Opened the shared list"); }
		else if (!dec) toast("That does not look like a Weighted Average link");
	};

	/* ---------- ask in words (main_js/mes-ask.js, loaded on demand; not in the app) ---------- */
	(function () {
		function go() {
			if (!window.MESAsk || !MESAsk.wavg || !MESAsk.box) return;
			MESAsk.box({
				before: $("wa-setup"), id: "wa-ask", label: "Ask in words", attrs: { "data-dash": "top" },
				placeholder: "e.g. quizzes 88 worth 20%, labs 92 worth 25%, final 81 worth 55%",
				examples: ["Quizzes 88 worth 20%, labs 92 worth 25%, midterm 76 worth 25%, final 81 worth 30%", "Calculus 91 4 credits, Physics 84 4 credits, History 78 3 credits", "average of 85, 90 and 72"],
				hint: "List each grade with its weight: &ldquo;88 worth 20%&rdquo;, &ldquo;91 4 credits&rdquo; or &ldquo;85 with weight 2&rdquo;.",
				parse: MESAsk.wavg,
				preview: function (r) { return r.said; },
				fill: function (r) {
					var snap = JSON.stringify(st);
					st.rows = r.rows.map(function (x) { return { n: x.n, v: x.v, w: x.w }; }); pad(); save(); renderRows(); update();
					notice('Your list was replaced. <button type="button" class="tu-chip" id="wa-undo3">Undo</button>');
					$("wa-undo3").onclick = function () { st = JSON.parse(snap); save(); fillTitle(); renderRows(); update(); notice(""); };
					var res = ($("wa-hero") && $("wa-hero").querySelector(".tu-stat__value") || {}).textContent;
					return "&#10003; Filled in " + r.rows.length + (r.rows.length === 1 ? " row" : " rows") + (res ? ": weighted average <b>" + esc(res) + "</b>." : ".");
				}
			});
		}
		if (window.MESAsk && MESAsk.wavg) go(); else { var sc = document.createElement("script"); sc.src = "js/mes-ask.js"; sc.onload = go; document.head.appendChild(sc); }
	})();
	load(); fillTitle();
	var q = new URLSearchParams(location.search);
	if (q.get("s")) { var d = WA.decode(q.get("s")); if (d) { st.title = d.title; st.rows = d.rows; save(); notice("Opened a shared list. It is saved on this device now."); } else notice("That link could not be read."); history.replaceState(null, "", location.pathname); }
	else if (q.get("g") || q.get("w")) { st.rows = WA.fromLists(q.get("g"), q.get("w")); save(); history.replaceState(null, "", location.pathname); }
	fillTitle(); renderRows(); save(); update(); renderLists();
})();
