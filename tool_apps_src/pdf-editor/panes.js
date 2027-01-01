/* MES PDF Editor: split view and the side columns.
   Split view: the same PDF in 1, 2 (side by side / stacked) or 4 views, each with its own page, zoom and scroll (the panes of core.js; the first keeps the ids
   pd-view / pd-pages). The dividers can be dragged (double-click = halves, arrow keys too); where they are is kept for next time (PD.S.cut). The views of each open
   PDF are part of its tab (tabs.js: PD.splitState / PD.setSplit). Small screens show two at most.
   Columns: the page list and the bookmarks get a grip to make them wider or narrower, and a button that moves them to the other side; both are remembered. Uses PD. */
(function () {
	"use strict";
	var PD = window.PD, M = PD.M, $ = PD.$, root = $("pd"), split = $("pd-split"), btn = $("pd-splitbtn"), menu = $("pd-splitmenu");
	var COUNT = { "1": 1, "2h": 2, "2v": 2, "4": 4 }, mode = "1", wanted = "1", first = PD.panes[0]; first.wrap = first.el.parentNode;
	function small() { return root.classList.contains("pd-compact"); }

	/* ---------- the small bar over each view (only when there is more than one) ---------- */
	function barOf(v) {
		var b = v.wrap.querySelector(".pd-pbar"); v.bar = b;
		b.innerHTML = '<label class="pd-pb-p">Page <input type="text" inputmode="numeric" autocomplete="off" aria-label="Page in this view: type a number and press Enter"> / <span></span></label><span class="pd-pb-z"><button type="button" data-a="out" title="Zoom out" aria-label="Zoom out in this view">&minus;</button><button type="button" data-a="fit" title="Fit the page width">100%</button><button type="button" data-a="in" title="Zoom in" aria-label="Zoom in in this view">+</button></span><button type="button" data-a="only" title="Keep only this view" aria-label="Keep only this view">&#10005; <span class="pd-lbl">Only this</span></button>';
		var inp = b.querySelector("input");
		function go() { var n = parseInt(inp.value, 10); if (PD.doc && n) PD.inPane(v, function () { PD.goPage(Math.max(1, Math.min(PD.doc.pages.length, n)) - 1); }); show(v); }
		inp.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); go(); inp.select(); } else if (e.key === "Escape") { show(v, true); inp.blur(); } });
		inp.addEventListener("focus", function () { inp.select(); }); inp.addEventListener("change", go);
		b.addEventListener("click", function (e) {
			var x = e.target.closest("button"); if (!x || !PD.doc) return; PD.activate(v); var a = x.dataset.a;
			if (a === "out" || a === "in") PD.setZoom(M.zoomStep(PD.zoom, a === "in" ? 1 : -1)); else if (a === "fit") { var z = PD.fitWidth(); if (z) { PD.setZoom(z); PD.fitMode = true; } } else PD.setSplit("1");
		});
	}
	function show(v, force) {
		if (!v.bar || mode === "1") return; var n = PD.doc ? PD.doc.pages.length : 0, i = v.bar.querySelector("input"); if (force || document.activeElement !== i || i.value === "") i.value = n ? v.cur + 1 : ""; else if (+i.value !== v.cur + 1) i.value = v.cur + 1;
		i.style.width = Math.max(2, String(n).length) + 1.6 + "ch"; v.bar.querySelector(".pd-pb-p span").textContent = n; v.bar.querySelector('[data-a="fit"]').textContent = Math.round(v.zoom * 100) + "%";
	}
	function showAll() { PD.panes.forEach(function (v) { show(v); v.wrap.classList.toggle("is-act", v === PD.active()); }); }
	PD.on("pane", show); ["active", "layout", "history", "open"].forEach(function (n) { PD.on(n, showAll); });
	split.addEventListener("pointerdown", function (e) { var w = e.target.closest(".pd-pane"); if (w) PD.panes.forEach(function (v) { if (v.wrap === w) PD.activate(v); }); }, true);
	split.addEventListener("focusin", function (e) { var w = e.target.closest(".pd-pane"); if (w && !e.target.closest(".pd-pbar")) PD.panes.forEach(function (v) { if (v.wrap === w) PD.activate(v); }); });

	/* ---------- making and taking away views ---------- */
	function add() {
		var w = document.createElement("div"); w.className = "pd-pane pd-n" + PD.panes.length; w.innerHTML = '<div class="pd-pbar"></div><div class="pd-view"><div class="pd-pages"></div></div>'; split.insertBefore(w, $("pd-empty"));
		var v = PD.mkPane(w.querySelector(".pd-view"), w.querySelector(".pd-pages")); v.wrap = w; PD.panes.push(v); barOf(v); if (ro) ro.observe(v.el); return v;
	}
	function drop(v) {
		v.dead = true; if (v.io) v.io.disconnect(); clearTimeout(v.scrollT); if (ro) ro.unobserve(v.el);
		Object.keys(v.tasks).forEach(function (k) { try { v.tasks[k].cancel(); } catch (e) {} }); Object.keys(v.st).forEach(function (k) { clearTimeout(v.st[k]._rt); if (v.st[k]._dt) try { v.st[k]._dt.cancel(); } catch (e) {} });
		[].forEach.call(v.el.querySelectorAll("canvas"), function (c) { c.width = c.height = 0; }); v.wrap.remove(); PD.panes.splice(PD.panes.indexOf(v), 1);
	}
	function stateOf() { var l = []; PD.eachPane(function (v) { l.push({ cur: v.cur, off: PD.placeOffset(), zoom: v.zoom, fit: v.fit }); }); return l; }
	PD.splitState = function () { return mode === "1" ? "1" : { m: wanted, act: PD.panes.indexOf(PD.active()), p: stateOf() }; };
	function fits(m) { var n = root.classList.contains("pd-narrow"); return !small() ? m : m === "4" ? n ? "2v" : "2h" : m === "2v" && !n && window.innerHeight < 560 ? "2h" : m; }   // a phone: two views at most, and side by side when it is held sideways
	/* how = "1" | "2h" | "2v" | "4", or what splitState gave. tab = the tab being shown (tabs.js lays it out and scrolls it itself) */
	PD.setSplit = function (how, tab) {
		if (PD.isEditing && PD.isEditing()) PD.endEdit();
		var s = how && how.p ? how : null, m = s ? s.m : COUNT[how] ? how : "1", list = s ? s.p.slice() : tab ? [tab] : stateOf(), act = s ? s.act || 0 : tab ? 0 : PD.panes.indexOf(PD.active());
		if (!tab && !PD.doc && m !== "1") return PD.toast("Open a PDF first");
		wanted = m; m = fits(m);
		var n = COUNT[m], on = list[act] || list[0];
		while (list.length > n) { var k = list.length - 1; if (list[k] === on) k--; list.splice(k, 1); } while (list.length < n) list.push(Object.assign({}, on)); act = list.indexOf(on);
		mode = m; while (PD.panes.length > n) drop(PD.panes[PD.panes.length - 1]); while (PD.panes.length < n) add();
		PD.panes.forEach(function (v, i) { var q = list[i]; v.cur = Math.max(0, q.cur || 0); v.zoom = q.zoom || 1; v.fit = q.fit !== false; v.off0 = q.off || 0; });
		["1", "2h", "2v", "4"].forEach(function (x) { split.classList.toggle("is-" + x, x === m); }); root.classList.toggle("pd-split-on", n > 1); btn.setAttribute("aria-pressed", String(n > 1)); cut();
		PD.activate(PD.panes[act]); showAll(); if (tab || !PD.doc) return;
		PD.layout(); PD.emit("room");
		PD.eachPane(function (v) { var el = v.pages.children[v.cur]; if (el) v.el.scrollTop = el.offsetTop + v.off0 * v.zoom; PD.trackCurrent(); }); PD.zoomText(); PD.emit("panes");
	};
	PD.splitMode = function () { return mode; };
	PD.splitFit = function () { if (fits(wanted) !== mode) PD.setSplit(wanted); };   // the window became small or big again

	/* ---------- dividers ---------- */
	function part(x) { x = +x; return x > 0 ? Math.max(0.12, Math.min(0.88, x)) : 0.5; }
	function cut() {
		var c = PD.S.cut || {}, x = part(c.x), y = part(c.y), t = function (a) { return "minmax(0," + a + "fr) var(--pd-gap) minmax(0," + (1 - a) + "fr)"; };
		split.style.gridTemplateColumns = mode === "2h" || mode === "4" ? t(x) : "minmax(0,1fr)"; split.style.gridTemplateRows = mode === "2v" || mode === "4" ? t(y) : "minmax(0,1fr)";
		$("pd-cutx").setAttribute("aria-valuenow", Math.round(x * 100)); $("pd-cuty").setAttribute("aria-valuenow", Math.round(y * 100));
	}
	var roomT = 0; function room() { if (!roomT) roomT = setTimeout(function () { roomT = 0; PD.emit("room"); }, 70); }
	function setCut(x, y) { var c = PD.S.cut = Object.assign({}, PD.S.cut); if (x != null) c.x = part(x); if (y != null) c.y = part(y); cut(); room(); }
	function drag(el, move, done, twice) {
		el.addEventListener("pointerdown", function (e) {
			if (e.button > 0) return; e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId); el.classList.add("is-drag"); var any = false;
			function mv(ev) { any = true; move(ev); } function up() { el.classList.remove("is-drag"); el.removeEventListener("pointermove", mv); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); if (any) done(); }
			el.addEventListener("pointermove", mv); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
		});
		el.addEventListener("dblclick", function (e) { e.preventDefault(); e.stopPropagation(); twice(); done(); });
	}
	function keys(el, fn) { el.addEventListener("keydown", function (e) { var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); fn(d[0], d[1]); PD.saveS(); }); }
	[["pd-cutx", 1, 0], ["pd-cuty", 0, 1], ["pd-cutc", 1, 1]].forEach(function (q) {
		var el = $(q[0]); drag(el, function (e) { var r = split.getBoundingClientRect(); setCut(q[1] ? (e.clientX - r.left) / r.width : null, q[2] ? (e.clientY - r.top) / r.height : null); }, PD.saveS, function () { setCut(q[1] ? 0.5 : null, q[2] ? 0.5 : null); });
		keys(el, function (x, y) { var c = PD.S.cut || {}; setCut(q[1] && x ? part(c.x) + x * 0.04 : null, q[2] && y ? part(c.y) + y * 0.04 : null); });
	});
	var ro = window.ResizeObserver ? new ResizeObserver(room) : null; if (ro) ro.observe(first.el);

	/* ---------- the menu ---------- */
	var PIC = { "1": "", "2h": '<path d="M12 3v14"/>', "2v": '<path d="M2 10h20"/>', "4": '<path d="M12 3v14M2 10h20"/>' }, NAME = { "1": "One view", "2h": "Side by side", "2v": "Stacked", "4": "Four views" };
	function fill() {
		var app = window.Capacitor || window.MESAppSave, h = '<div class="pd-sm-t">See different pages of this PDF at the same time</div><div class="pd-sm-g">' + ["1", "2h", "2v", "4"].map(function (m, i) { return fits(m) !== m ? "" : '<button type="button" data-m="' + m + '" aria-pressed="' + (m === mode) + '" title="' + NAME[m] + " (" + (i + 1) + ')"><svg viewBox="0 0 24 20" width="46" height="38" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="1.5"/>' + PIC[m] + "</svg>" + NAME[m] + "</button>"; }).join("") + "</div>";
		h += '<button type="button" class="pd-sm-b" data-m="tab">&#10697; Same PDF in a new tab</button>' + (app || !PD.sameWindow ? "" : '<button type="button" class="pd-sm-b" data-m="win">&#10064; Same PDF in a new window</button>') + '<div class="pd-sm-n">What you change in one view, tab or window shows in the others.</div>';
		menu.innerHTML = h;
	}
	function shut() { if (menu.hidden) return; menu.hidden = true; btn.setAttribute("aria-expanded", "false"); }
	btn.addEventListener("click", function (e) {
		e.stopPropagation(); if (!menu.hidden) return shut(); var at = btn.getBoundingClientRect(), r = root.getBoundingClientRect(), more = $("pd-morebar");
		if (!PD.doc) return PD.toast("Open a PDF first"); if (more.contains(btn)) { at = $("pd-more").getBoundingClientRect(); more.hidden = true; $("pd-more").setAttribute("aria-expanded", "false"); }
		fill(); menu.hidden = false; btn.setAttribute("aria-expanded", "true"); var w = menu.offsetWidth; menu.style.left = Math.max(8, Math.min(at.left - r.left, r.width - w - 8)) + "px"; menu.style.top = at.bottom - r.top + 4 + "px"; menu.style.maxHeight = Math.max(150, Math.min(r.bottom, window.innerHeight) - at.bottom - 14) + "px"; menu.querySelector("button").focus({ preventScroll: true });
	});
	menu.addEventListener("click", function (e) { var b = e.target.closest("[data-m]"); if (!b) return; var m = b.dataset.m; shut(); if (m === "tab") PD.dupTab(); else if (m === "win") PD.sameWindow(); else PD.setSplit(m); });
	menu.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); shut(); btn.focus(); } });
	document.addEventListener("pointerdown", function (e) { if (!menu.contains(e.target) && !btn.contains(e.target)) shut(); }, true); window.addEventListener("resize", shut);

	/* ---------- the page list and the bookmarks: width and side ---------- */
	PD.sideBtn = function () { var r = PD.S.side === "right"; return '<button type="button" class="pd-ib pd-side" data-a="side" title="Move this column to the ' + (r ? "left" : "right") + ' side" aria-label="Move this column to the ' + (r ? "left" : "right") + ' side">' + (r ? "&#8676;" : "&#8677;") + "</button>"; };
	function widths() {
		root.classList.toggle("pd-right", PD.S.side === "right");
		[["thW", "--pd-thw"], ["bmW", "--pd-bmw"]].forEach(function (q) { if (PD.S[q[0]]) root.style.setProperty(q[1], PD.S[q[0]] + "px"); else root.style.removeProperty(q[1]); });
	}
	PD.flipSide = function () {
		PD.S.side = PD.S.side === "right" ? "left" : "right"; PD.saveS(); widths(); if (PD.renderBookmarks) PD.renderBookmarks();
		[].forEach.call(root.querySelectorAll("#pd-thumbs .pd-side"), function (b) { b.outerHTML = PD.sideBtn(); });
	};
	$("pd-thumbs").addEventListener("click", function (e) { if (e.target.closest(".pd-side")) { e.stopPropagation(); PD.flipSide(); } }, true);
	[["pd-thgrip", "pd-thumbs", "thW"], ["pd-bmgrip", "pd-bm", "bmW"]].forEach(function (q) {
		var g = $(q[0]), col = $(q[1]), key = q[2];
		function set(w) { PD.S[key] = w ? Math.round(Math.max(key === "thW" ? 84 : 150, Math.min(root.clientWidth * 0.5, w))) : 0; widths(); room(); }
		function done() { PD.saveS(); PD.emit("room"); if (key === "thW" && PD.redrawThumbs) PD.redrawThumbs(); }
		drag(g, function (e) { var r = col.getBoundingClientRect(); set(PD.S.side === "right" ? r.right - e.clientX : e.clientX - r.left); }, done, function () { set(0); });
		keys(g, function (x) { if (x) { set(col.offsetWidth + x * 16 * (PD.S.side === "right" ? -1 : 1)); done(); } });
	});
	widths(); barOf(first); cut();
})();
