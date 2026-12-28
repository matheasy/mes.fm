/* MES Shared DNA Calculator -- mes.fm/shared-dna-calculator (UI; genetics in lib.js, global SD). Notes: claude-notes/shared-dna-calculator.md
 * Links: ?r=2.2.2 (steps up . steps down . shared ancestors) or ?r=dc1 (a special case), ?cm=870 = the way back. Nothing is saved except the last choice. */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); }, root = $("sd"); if (!root || !window.SD) return;
	var KEY = "mes-shared-dna:v1", S = { v: "tree", r: { a: 2, b: 2, n: 2 }, n: 2, cm: 870, u: "cm", g: "" }, NS = "http://www.w3.org/2000/svg", last = null;
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function toast(m) { var t = $("sd-toast"); t.textContent = m; t.classList.add("tu-toast--show"); clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 2000); }
	function fmt(x) { return Math.round(x).toLocaleString("en-US"); }
	(function () { try { var o = JSON.parse(localStorage.getItem(KEY) || "{}"), r = SD.parse(o.r); if (r) S.r = r; if (o.cm > 0) S.cm = Math.min(7050, +o.cm); if (o.u === "pct") S.u = "pct"; } catch (e) {} var q = new URLSearchParams(location.search), r2 = SD.parse(q.get("r")); if (r2) { S.r = r2; } if (+q.get("cm") > 0) { S.cm = Math.min(7050, +q.get("cm")); S.v = "back"; } if (S.r.n && S.r.a && S.r.b) S.n = S.r.n; })();
	function save() { try { localStorage.setItem(KEY, JSON.stringify({ r: SD.id(S.r), cm: S.cm, u: S.u })); } catch (e) {} }

	/* ---------- the list ---------- */
	var OPT = []; (function () { var a, b, k; for (k = 1; k <= 4; k++) OPT.push(["Direct line", { a: k, b: 0, n: 1 }]); for (k = 1; k <= 4; k++) OPT.push(["Direct line", { a: 0, b: k, n: 1 }]);
		[2, 1].forEach(function (n) { [[1, 1], [2, 1], [3, 1], [4, 1], [1, 2], [1, 3], [1, 4]].forEach(function (p) { OPT.push([n === 2 ? "Brothers, sisters, aunts, uncles, nieces, nephews" : "Half relatives", { a: p[0], b: p[1], n: n }]); }); for (a = 2; a <= 5; a++) for (b = 2; b <= 5; b++) OPT.push([n === 2 ? "Cousins" : "Half cousins", { a: a, b: b, n: n }]); });
		Object.keys(SD.SP).forEach(function (s) { OPT.push(["Special cases", { sp: s }]); }); })();
	(function () { var g = {}, order = []; OPT.forEach(function (o) { if (!g[o[0]]) { g[o[0]] = []; order.push(o[0]); } g[o[0]].push(o[1]); });
		$("sd-sel").innerHTML = order.map(function (k) { return '<optgroup label="' + k + '">' + g[k].map(function (r) { return '<option value="' + SD.id(r) + '" data-search="' + esc(SD.words(r) + " " + SD.short(r)) + '">' + esc(SD.name(r) + (!r.sp && r.a > 1 && r.b > 1 && r.a !== r.b ? " (" + SD.words(r).replace(/^The /, "the ") + ")" : "")) + "</option>"; }).join("") + "</optgroup>"; }).join("") + '<option value="own" hidden>Your own steps</option>'; })();
	if (window.MESSelect) MESSelect.enhance($("sd-sel"), { placeholder: "e.g. cousin's child, 1C1R, great-aunt…", noun: "relationships" });
	$("sd-sel").onchange = function () { var r = SD.parse(this.value); if (r) pick(r); };
	$("sd-sp").innerHTML = Object.keys(SD.SP).map(function (s) { return '<button type="button" class="tu-chip" data-s="' + s + '">' + esc(SD.SP[s].name) + "</button>"; }).join("");
	$("sd-sp").onclick = function (e) { var b = e.target.closest("[data-s]"); if (b) pick({ sp: b.dataset.s }); };
	$("sd-half").onclick = function (e) { var b = e.target.closest("[data-n]"); if (!b) return; S.n = +b.dataset.n; if (S.r.a && S.r.b) pick({ a: S.r.a, b: S.r.b, n: S.n }); else render(); };
	$("sd-a").oninput = $("sd-b").oninput = function () { var a = +$("sd-a").value, b = +$("sd-b").value; if (!a && !b) { if (this.id === "sd-a") b = 1; else a = 1; } pick({ a: a, b: b, n: a && b ? S.n : 1 }); };
	function pick(r) { S.r = r; if (r.a && r.b) S.n = r.n; last = null; save(); render(); }

	/* ---------- the tree: column = where the shared ancestor is (0 = direct line), row = generation ---------- */
	var BW = 152, BH = 78, CX = [84, 270, 456, 642, 868], RY = function (g) { return 48 + (g + 4) * 104; }, NODES = [];   // the last column is a bit apart: its boxes hold the longest names
	(function () { var a, b; for (b = -4; b <= 2; b++) NODES.push({ a: b < 0 ? -b : 0, b: b > 0 ? b : 0, c: 0, g: b }); for (a = 1; a <= 4; a++) for (b = 1; b <= a + 2; b++) NODES.push({ a: a, b: b, c: a, g: b - a }); })();
	function at(a, b) { return !a || !b ? { x: CX[0], y: RY(b - a) } : { x: CX[a], y: RY(b - a) }; }
	function wrap(s) { s = s.replace("great-great-", "great-great- ").replace("-great-grand", "-great- grand"); var w = s.split(" "), l = [""]; w.forEach(function (x) { var c = l[l.length - 1]; if (c && (c + " " + x).length > 19) l.push(x); else l[l.length - 1] = c ? c + " " + x : x; }); return l.map(function (x) { return x.replace(/- (?=\w)/g, "-"); }); }
	function el(t, at2, p) { var e = document.createElementNS(NS, t); for (var k in at2) e.setAttribute(k, at2[k]); if (p) p.appendChild(e); return e; }
	function drawTree() {
		var s = $("sd-svg"), r = S.r, on = {}, lines = {}, i, h; while (s.firstChild) s.removeChild(s.firstChild);
		if (!r.sp) { h = !r.a || !r.b; on["0,0"] = 1; for (i = 1; i <= r.a; i++) { on[i + ",0"] = 1; lines["u" + i] = 1; } for (i = 1; i <= r.b; i++) { on[(h ? 0 : r.a) + "," + i] = 1; lines[(h ? 0 : r.a) + "d" + i] = 1; } }
		function path(d, k) { el("path", { d: d, class: "l" + (lines[k] ? " on" : "") }, s); }
		for (i = 1; i <= 4; i++) path("M" + CX[0] + " " + RY(-i) + "V" + RY(1 - i), "u" + i); for (i = 1; i <= 2; i++) path("M" + CX[0] + " " + RY(i - 1) + "V" + RY(i), "0d" + i);
		NODES.forEach(function (n) { if (!n.c) return; var p = at(n.a, n.b), q; if (n.b === 1) { q = at(n.a, 0); path("M" + q.x + " " + (q.y + BH / 2 + 13) + "H" + p.x + "V" + p.y, n.a + "d1"); if (lines[n.a + "d1"]) path("M" + q.x + " " + q.y + "V" + (q.y + BH / 2 + 13), n.a + "d1"); } else path("M" + p.x + " " + RY(n.g - 1) + "V" + p.y, n.a + "d" + n.b); });
		NODES.slice().forEach(function (n) {
			var me = !n.a && !n.b, rel = { a: n.a, b: n.b, n: n.a && n.b ? S.n : 1 }, p = at(n.a, n.b), sel = !r.sp && r.a === n.a && r.b === n.b, via = on[n.a + "," + n.b] && !sel && !me, nm = SD.name(rel), g = el("g", { class: "n" + (me ? " me" : sel ? " on" : via ? " via" : ""), tabindex: me ? -1 : 0, role: "button", "aria-label": nm + (me ? "" : ", " + SD.pct(SD.share(rel))) }, s), x0 = p.x - BW / 2, y0 = p.y - BH / 2, L = wrap(nm);
			el("rect", { class: "b", x: x0, y: y0, width: BW, height: BH, rx: 10 }, g); L = L.slice(0, 3);
			L.forEach(function (t, i) { var e = el("text", { x: p.x, y: me ? p.y + 6 : y0 + 17 + i * 14 + (L.length === 1 ? 8 : 0) }, g); e.textContent = t; if (me) e.setAttribute("class", "p"); });
			if (!me) { var sh = SD.share(rel), e = el("text", { class: "p", x: p.x, y: y0 + BH - 14 }, g); e.textContent = SD.pct(sh); el("rect", { class: "bar", x: x0 + 12, y: y0 + BH - 9, width: BW - 24, height: 4, rx: 2 }, g); el("rect", { class: "bar2", x: x0 + 12, y: y0 + BH - 9, width: Math.max(2, (BW - 24) * sh), height: 4, rx: 2 }, g); el("title", {}, g).textContent = SD.words(rel);
				var go = function () { pick(rel); }; g.addEventListener("click", go); g.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); go(); var f = s.querySelector(".n.on"); if (f) f.focus(); } }); }
		});
	}
	// on a phone the tree is wider than the screen: bring the chosen person into it
	function centre() { var b = $("sd-scroll"), g = $("sd-svg").querySelector(".n.on"); if (!g || b.scrollWidth <= b.clientWidth + 2) return; var r = g.getBoundingClientRect(), q = b.getBoundingClientRect(); if (r.left < q.left || r.right > q.right) b.scrollLeft += r.left + r.width / 2 - q.left - q.width / 2; }
	function answer() {
		var r = S.r, st = SD.stats(r), sh = SD.share(r), seen = SD.SEEN[SD.key(r)], h = "<h3>" + esc(SD.name(r)) + '</h3><p class="sd-w">' + esc(SD.words(r)) + '</p><p class="sd-big">' + (r.a === 1 && !r.b || r.b === 1 && !r.a || r.sp === "twin" || r.sp === "none" ? "" : "≈ ") + SD.pct(sh) + '</p><p class="sd-w">of your DNA, on average</p><dl>';
		if (r.sp === "none") h += "<dt>On a test</dt><dd>no match</dd>"; else if (st) { h += "<dt>On a test</dt><dd>" + (st.mean < 10 ? "about " + Math.max(1, Math.round(st.mean)) : "≈ " + fmt(st.mean)) + " cM</dd>"; if (st.hi > st.lo) h += "<dt>99 of 100 pairs</dt><dd>" + fmt(st.lo) + " to " + fmt(st.hi) + " cM</dd>"; if (st.none >= .001) h += "<dt>No match found</dt><dd>" + (st.none > .995 ? "nearly always" : (st.none * 100).toFixed(st.none < .1 ? 1 : 0) + "% of pairs") + "</dd>"; }
		if (seen) h += "<dt>Reported by users</dt><dd>" + fmt(seen[0]) + " cM (" + fmt(seen[1]) + " to " + fmt(seen[2]) + ')<br><a href="https://thegeneticgenealogist.com/2020/03/27/version-4-0-march-2020-update-to-the-shared-cm-project/" rel="noopener" target="_blank">Shared cM Project 4.0</a></dd>';
		$("sd-out").innerHTML = h + "</dl><p><b>How it is worked out.</b> " + esc(SD.how(r)) + "</p>";
	}

	/* ---------- one simulated pair ---------- */
	function deal() {
		if (!last) last = SD.simulate(S.r); var m = last.m, h = "", max = SD.CHR[0], w = 268, x, y; SD.CHR.forEach(function (len, i) { x = i < 11 ? 26 : 326; y = 6 + (i % 11) * 29; h += '<text x="' + (x - 6) + '" y="' + (y + 13) + '" text-anchor="end">' + (i + 1) + '</text><rect class="c" x="' + x + '" y="' + y + '" width="' + (len / max * w).toFixed(1) + '" height="17" rx="8"/>'; last.segs[i].forEach(function (s) { h += '<rect class="s' + s[2] + '" x="' + (x + s[0] / max * w).toFixed(1) + '" y="' + y + '" width="' + Math.max(1.5, (s[1] - s[0]) / max * w).toFixed(1) + '" height="17" rx="3"><title>' + Math.round(s[1] - s[0]) + " cM</title></rect>"; }); });
		$("sd-chr").innerHTML = h; $("sd-dt").textContent = "One made-up pair (" + SD.name(S.r).toLowerCase() + "). Coloured = the same DNA by descent. Press the button to see how much luck changes it.";
		$("sd-dn").innerHTML = "<b>This pair: " + (m.cm ? fmt(m.cm) + " cM in " + m.n + (m.n === 1 ? " piece" : " pieces") : "nothing a test would find") + "</b>, " + (m.pct ? SD.pct(+(m.pct / 100).toPrecision(3)) : "0%") + " of the DNA." + (last.segs.some(function (c) { return c.some(function (s) { return s[2] === 2; }); }) ? " Orange: the same on both strands." : "");
		hist(m.cm);
	}
	function hist(cm) {
		var st = SD.stats(S.r), s = $("sd-hist"), h = "", W = 400, B = 150, i, lo, hi, x, top = 0, D; if (!st || st.hi === st.lo || !st.h.length) { s.innerHTML = ""; s.style.display = "none"; return; } s.style.display = "";
		// counts per sqrt bin -> density per cM so that the picture has a plain cM axis
		D = st.h.map(function (c, i) { var a = st.h0 + i; return { a: a * a, b: (a + 1) * (a + 1), d: c / (2 * a + 1) }; }); lo = Math.max(0, st.lo - (st.hi - st.lo) * .1); hi = st.hi + (st.hi - st.lo) * .15; D.forEach(function (d) { if (d.b > lo && d.a < hi) top = Math.max(top, d.d); }); x = function (v) { return 10 + Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * W; };
		D.forEach(function (d) { var a = x(d.a), b = x(d.b); if (b > a) h += '<rect x="' + a.toFixed(1) + '" y="' + (B - d.d / top * 115).toFixed(1) + '" width="' + Math.max(.8, b - a - .6).toFixed(1) + '" height="' + (d.d / top * 115).toFixed(1) + '"/>'; });
		h += '<path class="ax" d="M10 ' + B + 'H410"/>'; for (i = 0; i <= 4; i++) { var v = lo + (hi - lo) * i / 4; h += '<text x="' + (10 + W * i / 4) + '" y="166" text-anchor="' + (i === 0 ? "start" : i === 4 ? "end" : "middle") + '">' + fmt(v) + (i === 4 ? " cM" : "") + "</text>"; }
		h += '<path class="m" d="M' + x(cm).toFixed(1) + " 26V" + B + '"/><text class="m2" x="' + Math.max(36, Math.min(384, x(cm))).toFixed(1) + '" y="18" text-anchor="middle">this pair</text><text x="210" y="186" text-anchor="middle">how often each amount happens (20,000 simulated families)</text>'; s.innerHTML = h;
	}
	$("sd-again").onclick = function () { last = null; deal(); };

	/* ---------- the way back ---------- */
	var MAXCM = 3600; function toR(cm) { return Math.sqrt(Math.min(cm, MAXCM) / MAXCM) * 1000; } function frR(v) { return v * v / 1e6 * MAXCM; }
	function back(from) {
		var cm = S.cm, list = SD.guess(cm, S.g), h = ""; if (from !== "n") $("sd-cm").value = S.u === "pct" ? +(cm / SD.TOTAL * 50).toPrecision(4) : Math.round(cm); if (from !== "r") $("sd-cmr").value = toR(cm); $("sd-u").textContent = S.u === "pct" ? "%" : "cM"; seg("sd-unit", "u", S.u); seg("sd-gen", "g", S.g);
		if (cm < SD.MIN) h = "<p>Below 7 cM a match is often chance. It says nothing sure about a relationship.</p>"; else if (cm > 3850) h = "<p>More than a parent and child share on the usual count (about 3,400 to 3,720 cM). Some sites count places that match on both strands twice. Then full siblings can show more, and identical twins about 7,000 cM.</p>";
		else if (!list.length) h = "<p>No relationship of this age fits well. Try \"Any age\".</p>";
		else h = "<p><b>" + (S.u === "pct" ? +(cm / SD.TOTAL * 50).toPrecision(4) + "% (" + fmt(cm) + " cM)" : fmt(cm) + " cM") + "</b> fits these relationships. The percentage is how well each one fits against the others, if all were equally likely before the test.</p>" + list.map(function (x) { var st = SD.stats(x.rels[0]), rs = x.rels.slice(0, 6); return '<div class="sd-row"><b>' + (x.p > .995 ? ">99" : x.p < .01 ? "<1" : Math.round(x.p * 100)) + '%</b><div class="sd-names">' + rs.map(function (r) { return '<button type="button" data-r="' + SD.id(r) + '" title="' + esc(SD.words(r)) + '">' + esc(SD.name(r)) + "</button>"; }).join(", ") + (st && st.hi > st.lo ? "<small>usually " + fmt(st.lo) + " to " + fmt(st.hi) + " cM, average " + fmt(st.mean) + "</small>" : "") + '</div><div class="sd-rb"><i style="width:' + Math.max(1, x.p * 100).toFixed(1) + '%"></i></div></div>'; }).join("") + (cm > 3300 ? "<p class=\"tu-note\">Identical twins show the same number on many sites, or twice as much. The test's site then says \"identical twin\" or \"self\".</p>" : "") + '<p class="tu-note">Relationships in one line share the same amount of DNA, so the total cannot tell them apart. Families in which relatives had children together share more than the tables say.</p>';
		$("sd-list").innerHTML = h;
	}
	$("sd-cm").oninput = function () { var v = parseFloat(this.value.replace(/,(?=\d{3}\b)/g, "").replace(",", ".")); if (!(v >= 0)) return; S.cm = Math.min(7050, S.u === "pct" ? Math.min(100, v) / 50 * SD.TOTAL : v); save(); back("n"); };
	$("sd-cmr").oninput = function () { S.cm = Math.round(frR(+this.value)); save(); back("r"); };
	$("sd-unit").onclick = function (e) { var b = e.target.closest("[data-u]"); if (b) { S.u = b.dataset.u; save(); back(); } }; $("sd-gen").onclick = function (e) { var b = e.target.closest("[data-g]"); if (b) { S.g = b.dataset.g; back(); } };
	$("sd-ticks").innerHTML = [20, 100, 300, 870, 1750, 2600, 3500].map(function (v) { return '<span style="left:' + Math.max(2, Math.min(96, toR(v) / 10)) + '%">' + v.toLocaleString("en-US") + "</span>"; }).join("");
	$("sd-list").onclick = function (e) { var b = e.target.closest("[data-r]"); if (!b) return; S.v = "tree"; pick(SD.parse(b.dataset.r)); $("sd-tabs").scrollIntoView({ block: "start", behavior: "smooth" }); };

	/* ---------- all together ---------- */
	function seg(id, k, v) { [].forEach.call($(id).children, function (b) { b.setAttribute("aria-pressed", String(b.dataset[k] === String(v))); }); }
	$("sd-tabs").onclick = function (e) { var b = e.target.closest("[data-v]"); if (b) { S.v = b.dataset.v; render(); } };
	function render() {
		var r = S.r, t = S.v === "tree"; seg("sd-tabs", "v", S.v); $("sd-tree").hidden = $("sd-deal").hidden = !t; $("sd-back").hidden = t; if (!t) { back(); return; }
		seg("sd-half", "n", S.n); var v = SD.id(r), o = [].some.call($("sd-sel").options, function (x) { return x.value === v; }); $("sd-sel").value = o ? v : "own"; [].forEach.call($("sd-sp").children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.s === r.sp)); });
		if (!r.sp) { $("sd-a").value = r.a; $("sd-b").value = r.b; } $("sd-av").textContent = r.sp ? "" : r.a + (r.a ? " (" + SD.up(r.a) + (r.n === 2 ? "s" : "") + ")" : ""); $("sd-bv").textContent = r.sp ? "" : r.b; drawTree(); centre(); answer(); deal();
	}
	function url() { return "https://mes.fm/shared-dna-calculator?" + (S.v === "tree" ? "r=" + SD.id(S.r) : "cm=" + Math.round(S.cm)); }
	function copy(t, m) { function fb() { var a = document.createElement("textarea"); a.value = t; a.style.cssText = "position:fixed;left:-9999px"; document.body.appendChild(a); a.select(); try { document.execCommand("copy"); toast(m); } catch (e) { toast("Copy did not work"); } a.remove(); } if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(function () { toast(m); }, fb); else fb(); }
	$("sd-link").onclick = function () { copy(url(), "Link copied"); };
	$("sd-copy").onclick = function () { var st = SD.stats(S.r); copy(S.v === "tree" ? SD.name(S.r) + ": " + SD.pct(SD.share(S.r)) + " shared DNA on average" + (st && st.hi > st.lo ? ", about " + fmt(st.mean) + " cM (99 of 100 pairs: " + fmt(st.lo) + " to " + fmt(st.hi) + " cM)" : "") + ". " + SD.how(S.r) + " " + url() : fmt(S.cm) + " cM fits: " + SD.guess(S.cm, S.g).slice(0, 3).map(function (x) { return SD.name(x.rels[0]) + " " + Math.round(x.p * 100) + "%"; }).join(", ") + ". " + url(), "Copied"); };
	if (window.MESPanel) { MESPanel.add($("sd-tree"), { bar: $("sd-th"), title: "Family tree" }); MESPanel.add($("sd-back"), { bar: $("sd-bh"), title: "From cM to the relationship" }); }
	render(); window.__sd = { S: S, pick: pick, render: render };
})();
