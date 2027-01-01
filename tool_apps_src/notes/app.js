/* MES Notes (mes.fm/notes): notebooks > sections > pages; each page = text boxes, pictures, videos, embeds, equations and pen ink.
 * Storage: IndexedDB "mes-notes" (kv: library + current place, pages: one record per page, blobs: pictures / videos).
 * Ink is drawn on two canvases over the page (committed strokes + the one being drawn); the pen hover dot is a DOM element,
 * so it shows in recordings of the page. record.js (window.NTRecord) and import.js (window.NTImport) get the `api` below. */
(function () {
	"use strict";
	var N = window.MESNotes, root = document.getElementById("nt");
	if (!N || !root) return;
	function $(id) { return document.getElementById(id); }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	var UKEY = "mes-notes:ui";
	var ui = { tool: "type", pen: 0, pens: N.PENS.map(function (p) { return Object.assign({ k: "pen" }, p); }), press: true, finger: false, cur: true, mcur: false, light: false, panes: true, sw: 0, pw: 0, z: 1, right: false, toc: false, tocm: "", tw: 0, hs: false, hp: false, nobar: false, popt: true, autopen: true, es: 16, lz: 2.5 };
	try { var u0 = JSON.parse(localStorage.getItem(UKEY) || "null"); if (u0) { ui = Object.assign(ui, u0); if (!Array.isArray(ui.pens) || !ui.pens.length) ui.pens = N.PENS.slice(); if (ui.tool === "lasso") ui.tool = ui.haspen ? "pen" : "type"; } } catch (e) { /* ignore */ }
	function saveUi() { try { localStorage.setItem(UKEY, JSON.stringify(ui)); } catch (e) { /* ignore */ } }

	/* ---------- IndexedDB ---------- */
	var dbp = null;
	function idb() {
		if (dbp) return dbp;
		dbp = new Promise(function (res, rej) {
			if (!window.indexedDB) return rej(new Error("This browser can't keep notes (no IndexedDB)."));
			var r = indexedDB.open("mes-notes", 1);
			r.onupgradeneeded = function () { var d = r.result; ["kv", "pages", "blobs"].forEach(function (n) { if (!d.objectStoreNames.contains(n)) d.createObjectStore(n); }); };
			r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
		});
		return dbp;
	}
	function tx(store, mode, fn) {
		return idb().then(function (d) {
			return new Promise(function (res, rej) {
				var t = d.transaction(store, mode), st = t.objectStore(store), out = fn(st);
				t.oncomplete = function () { res(out && "result" in out ? out.result : out); }; t.onerror = function () { rej(t.error); }; t.onabort = function () { rej(t.error); };
			});
		});
	}
	function kvGet(k) { return tx("kv", "readonly", function (s) { return s.get(k); }); }
	function kvPut(k, v) { return tx("kv", "readwrite", function (s) { s.put(v, k); }); }
	function pageGet(id) { return tx("pages", "readonly", function (s) { return s.get(id); }); }
	function pagePut(p) { return tx("pages", "readwrite", function (s) { s.put(p, p.id); }); }
	function pageDel(id) { return tx("pages", "readwrite", function (s) { s.delete(id); }); }
	function pagesAll() { return idb().then(function (d) { return new Promise(function (res, rej) { var out = {}, r = d.transaction("pages").objectStore("pages").openCursor(); r.onsuccess = function () { var c = r.result; if (c) { out[c.key] = c.value; c.continue(); } else res(out); }; r.onerror = function () { rej(r.error); }; }); }); }
	function blobPut(key, b) { return tx("blobs", "readwrite", function (s) { s.put(b, key); }); }
	function blobGet(key) { return tx("blobs", "readonly", function (s) { return s.get(key); }); }
	function blobKeys() { return tx("blobs", "readonly", function (s) { return s.getAllKeys(); }); }
	function blobDel(key) { return tx("blobs", "readwrite", function (s) { s.delete(key); }); }
	var urls = {};
	function blobUrl(key) {
		if (urls[key]) return Promise.resolve(urls[key]);
		return blobGet(key).then(function (b) { if (!b) return ""; urls[key] = URL.createObjectURL(b); return urls[key]; });
	}
	function addBlob(b) { var key = "b" + N.uid(12); return blobPut(key, b).then(function () { urls[key] = URL.createObjectURL(b); return key; }); }

	/* ---------- state ---------- */
	var L = null, cur = { book: "", sec: "", page: "" }, page = null, dirtyLib = false, libTimer = 0, pageTimer = 0, changeHooks = [];
	function now() { return Date.now(); }
	function touchLib() { dirtyLib = true; clearTimeout(libTimer); libTimer = setTimeout(flushLib, 400); changed(); }
	/* Several tabs can have the notes open (one on the pen display, one with the finished copy). Each keeps the library in memory, so a save
	   reads what is stored first and joins the two (N.mergeInto: newest wins, nothing of the other tab is written over), then tells the
	   others. fast = the tab is closing: no time to read first. */
	var chan = null; try { chan = new BroadcastChannel("mes-notes-sync"); } catch (e) { /* one tab only */ }
	function tell(m) { if (chan) try { chan.postMessage(m); } catch (e) { /* ignore */ } }
	function flushLib(fast) {
		clearTimeout(libTimer); if (!dirtyLib) return Promise.resolve(); dirtyLib = false;
		if (fast === true) return kvPut("lib", L).then(function () { tell({ t: "lib" }); }).catch(function () { /* closing */ });
		var ch = false;
		return tx("kv", "readwrite", function (st) { var g = st.get("lib"); g.onsuccess = function () { if (g.result) ch = N.mergeInto(L, N.normalize(g.result)); st.put(L, "lib"); }; return null; })
			.then(function () { tell({ t: "lib" }); if (ch) repaintLib(); }).catch(function (e) { dirtyLib = true; toast("Could not save: " + (e.message || e)); });
	}
	function touchPage(noTitle) {
		if (!page) return;
		page.u = Math.max(now(), page.u + 1);
		var m = N.find(L.pages, page.id); if (m) { m.u = Math.max(page.u, m.u); touchLib(); }
		clearTimeout(pageTimer); pageTimer = setTimeout(flushPage, 500);
		if (!noTitle) paintPages();
		changed();
	}
	/* baseU / baseSig = the stored copy of the open page this tab started from (N.pageSigs), so a change another tab made can be told apart
	   from ours and both kept (N.mergePage) */
	var baseU = -1, baseSig = { bg: "none", m: {} }, foreign = [];
	function setBase(p, theirs) {
		var g = N.pageSigs(p);
		if (theirs) { var t = N.pageSigs(theirs.page), took = {}; theirs.took.forEach(function (id) { took[id] = 1; }); Object.keys(t.m).forEach(function (id) { if (!took[id]) t.m[id] = theirs.same[id] ? g.m[id] || t.m[id] : t.m[id]; else t.m[id] = g.m[id] || t.m[id]; }); g = { bg: theirs.page.bg, m: t.m }; }
		baseU = theirs ? theirs.page.u : p.u; baseSig = g;
	}
	function flushPage(fast) {
		clearTimeout(pageTimer); if (!page || page.u === baseU) return Promise.resolve();
		var p = page, old = null;
		if (fast === true) { baseU = p.u; return pagePut(p).then(function () { tell({ t: "page", id: p.id }); }).catch(function () { /* closing */ }); }
		return tx("pages", "readwrite", function (st) {
			var g = st.get(p.id);
			g.onsuccess = function () {
				old = g.result || null;
				if (old && page === p && baseU >= 0 && old.u !== baseU) { old = N.normPage(old, p.id); joinPage(old); if (p.u === baseU) return; }
				st.put(p, p.id); if (page === p) setBase(p);
			};
			return null;
		}).then(function () { tell({ t: "page", id: p.id }); if (old && api.history) api.history.before(old, p); }).catch(function (e) { baseU = -2; toast("Could not save the page: " + (e.message || e)); });
	}
	/* another tab saved this page: take what it changed, keep what this tab changed */
	function joinPage(theirs) {
		syncAllText();
		var before = page.u, r = N.mergePage(baseSig, page, theirs), same = {};
		page.blocks.concat(page.ink).forEach(function (o) { same[o.id] = N.itemSig(o); }); theirs.blocks.concat(theirs.ink).forEach(function (o) { same[o.id] = same[o.id] === N.itemSig(o); });
		if (hist.length || redo.length) { foreign.push({ b: baseSig, t: theirs }); if (foreign.length > 40) { hist = []; redo = []; foreign = []; histCut = true; histUi(); } }
		page.blocks = r.blocks; page.ink = r.ink; if (page.bg !== r.bg) { page.bg = r.bg; pg.className = "nt-page bg-" + page.bg; paintBg(); }
		var took = {}; r.took.forEach(function (id) { took[id] = 1; });
		r.gone.forEach(function (id) { var el = blockEl(id); if (el) offScreen(function () { el.remove(); }); });
		page.blocks.forEach(function (b) { var el = blockEl(b.id); if (el && took[b.id]) { offScreen(function () { el.remove(); }); el = null; } if (!el) mountBlock(b); });
		if (sel) { sel = null; paintSel(); }
		layout(); if (ui.toc) paintToc();
		setBase(page, { page: theirs, took: r.took, same: same });
		page.u = r.mine ? Math.max(before, theirs.u + 1, now()) : theirs.u;
		var m = N.find(L.pages, page.id); if (m && m.u < page.u) { m.u = page.u; dirtyLib = true; clearTimeout(libTimer); libTimer = setTimeout(flushLib, 400); }
		drawInkNow();
	}
	/* look at the stored copy of the open page (a message from another tab, or the notes file brought a newer one) */
	var pullT = 0;
	function pullPage() {
		clearTimeout(pullT); if (!page) return Promise.resolve();
		if (live || panning) { pullT = setTimeout(pullPage, 300); return Promise.resolve(); }
		var p = page;
		return pageGet(p.id).then(function (o) {
			if (!o || page !== p || o.u === baseU) return;
			if (live) { pullT = setTimeout(pullPage, 300); return; }
			joinPage(N.normPage(o, p.id)); if (p.u !== baseU) { clearTimeout(pageTimer); pageTimer = setTimeout(flushPage, 500); }
			paintState();
		}).catch(function () { /* the next save joins them */ });
	}
	function repaintLib() {
		var b = N.find(L.books, cur.book), sc = N.find(L.secs, cur.sec);
		if (!b) { cur.book = L.books[0].id; }
		paintBook();
		if (!sc || sc.book !== cur.book) { sc = N.secsOf(L, cur.book)[0]; if (page) flushPage(); page = null; openSec(sc ? sc.id : ""); }
		else if (page && !N.find(L.pages, page.id)) { page = null; openSec(cur.sec); toast("This page was deleted in another tab or on another computer. It is in the trash."); }
		else {
			paintSecs(); paintPages();
			var m = page && N.find(L.pages, page.id), ti = $("nt-title"); if (m && document.activeElement !== ti && ti.value !== (m.title || "")) ti.value = m.title || "";
			if (!page && !cur.page && N.pagesOf(L, cur.sec).length) openSec(cur.sec);
		}
		paintState();
	}
	function pullLib() { return kvGet("lib").then(function (o) { if (o && N.mergeInto(L, N.normalize(o))) { repaintLib(); return true; } return false; }).catch(function () { return false; }); }
	if (chan) chan.onmessage = function (e) {
		var m = e.data || {}; if (!L) return;
		if (m.t === "lib") pullLib().then(function (ch) { if (ch && api.foreign) api.foreign(); });
		else if (m.t === "page" && page && m.id === page.id) pullPage();
		else if (m.t === "cloud" && api.cloudSaved) api.cloudSaved(m);
		else if (m.t === "ver" && api.history) api.history.changed();
	};
	function flushAll() { syncAllText(); return Promise.all([flushPage(), flushLib()]); }
	function changed() { changeHooks.forEach(function (f) { try { f(); } catch (e) { /* ignore */ } }); paintState(); }
	window.addEventListener("pagehide", function () { syncAllText(); flushPage(true); flushLib(true); });
	document.addEventListener("visibilitychange", function () { if (document.hidden) { syncAllText(); flushPage(); flushLib(); } });
	function saveCur() { var j = JSON.stringify(cur); try { localStorage.setItem("mes-notes:cur", j); sessionStorage.setItem("mes-notes:cur", j); } catch (e) { /* ignore */ } }   // each tab comes back to its own page

	/* ---------- toast ---------- */
	/* o = {ms, url, label}: how long it stays, a link in it */
	function toast(msg, undo, o) {
		var t = $("nt-toast");
		if (!t) { t = document.createElement("div"); t.id = "nt-toast"; t.className = "nt-toast"; t.setAttribute("role", "status"); root.appendChild(t); }
		t.innerHTML = esc(msg) + (undo ? ' <button type="button">Undo</button>' : "") + (o && o.url ? ' <a href="' + esc(o.url) + '" target="_blank" rel="noopener" style="color:#fff;text-decoration:underline;margin-left:.5em;white-space:nowrap">' + esc(o.label) + "</a>" : ""); t.hidden = false;
		if (undo) t.querySelector("button").onclick = function () { undo(); t.hidden = true; };
		clearTimeout(toast._t); toast._t = setTimeout(function () { t.hidden = true; }, o && o.ms || (undo ? 7000 : 2600));
	}

	/* ---------- in-page questions (window.prompt / confirm leave full screen and Fill window, so the page asks itself) ---------- */
	function ask(o) {
		return new Promise(function (res) {
			var prevFocus = document.activeElement, d = document.createElement("div");
			d.className = "nt-pop nt-ask"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true");
			d.innerHTML = '<div class="nt-pophead"><h2>' + esc(o.title || "") + '</h2><button type="button" class="nt-b" data-x aria-label="Cancel">✕</button></div>' + (o.text ? '<p class="nt-asktext">' + esc(o.text) + "</p>" : "") +
				(o.words != null ? '<label class="nt-asklab">Words<input type="text" class="nt-askin" data-w autocomplete="off"></label><label class="nt-asklab">Address' : "") +
				(o.confirm ? "" : '<input type="text" class="nt-askin" data-v autocomplete="off" spellcheck="false">') + (o.words != null ? "</label>" : "") +
				'<div class="nt-popacts"><button type="button" class="tu-btn ' + (o.danger ? "nt-dangerbtn" : "tu-btn--primary") + '" data-ok>' + esc(o.ok || "OK") + '</button><button type="button" class="tu-btn tu-btn--ghost" data-x>Cancel</button></div>';
			/* open where the person is looking (not at the top of the notes, which made the page jump up when scrolled down) */
			var wy = window.scrollY, wx = window.scrollX, st = scroll.scrollTop, sl0 = scroll.scrollLeft, rr = root.getBoundingClientRect();
			root.appendChild(d);
			d.style.top = Math.max(60, Math.min(rr.height - d.offsetHeight - 10, window.innerHeight * 0.25 - rr.top)) + "px";
			var inp = d.querySelector("[data-v]"), wi = d.querySelector("[data-w]"); if (wi) wi.value = o.words;
			function val() { return wi ? { url: inp.value, words: wi.value } : inp.value; }
			function keep() { window.scrollTo(wx, wy); scroll.scrollTop = st; scroll.scrollLeft = sl0; }
			if (inp) { inp.value = o.value || ""; if (o.placeholder) inp.placeholder = o.placeholder; setTimeout(function () { inp.focus({ preventScroll: true }); inp.select(); }, 0); } else setTimeout(function () { d.querySelector("[data-ok]").focus({ preventScroll: true }); }, 0);
			function end(v) { d.remove(); if (prevFocus && prevFocus.focus && o.refocus !== false) { try { prevFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ } } keep(); res(v); setTimeout(keep, 0); }
			d.addEventListener("click", function (e) { if (e.target.closest("[data-ok]")) end(inp ? val() : true); else if (e.target.closest("[data-x]")) end(inp ? null : false); });
			d.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); end(inp ? null : false); } else if (e.key === "Enter" && (inp || e.target.closest("[data-ok]"))) { e.preventDefault(); end(inp ? val() : true); } });
		});
	}

	/* ---------- panes ---------- */
	function book() { return N.find(L.books, cur.book) || L.books[0]; }
	function paintBook() {
		var b = book(); $("nt-bookname").textContent = b.name; $("nt-bookdot").style.background = b.color;
	}
	function menuAt(btn, items) {
		closeMenus();
		var m = document.createElement("div"); m.className = "nt-menu nt-ctx"; m.setAttribute("role", "menu");
		items.forEach(function (it) {
			if (it === "-") { var h = document.createElement("div"); h.className = "nt-mh"; h.textContent = ""; m.appendChild(h); return; }
			if (it.head) { var hh = document.createElement("div"); hh.className = "nt-mh"; hh.textContent = it.head; m.appendChild(hh); return; }
			if (it.note) { var nt = document.createElement("div"); nt.className = "nt-mnote"; nt.textContent = it.note; m.appendChild(nt); return; }
			var b = document.createElement("button"); b.type = "button"; b.textContent = it.t; if (it.danger) b.className = "nt-danger";
			if (it.html) b.innerHTML = it.html;
			b.onclick = function () { closeMenus(); it.f(); }; m.appendChild(b);
		});
		root.appendChild(m);
		var r = root.getBoundingClientRect(), br = btn.getBoundingClientRect ? btn.getBoundingClientRect() : { left: btn.x, bottom: btn.y, top: btn.y };
		m.style.position = "absolute"; var mw = m.offsetWidth || 260, mh = m.offsetHeight || 120; m.style.left = Math.max(4, Math.min(r.width - mw - 4, br.left - r.left)) + "px"; m.style.top = Math.max(4, Math.min(r.height - Math.min(mh, r.height - 8) - 4, br.bottom - r.top + 2)) + "px";
		var b0 = m.querySelector("button"); if (b0) b0.focus();
		return m;
	}
	function closeMenus() {
		root.querySelectorAll(".nt-ctx").forEach(function (m) { m.remove(); });
		root.querySelectorAll(".nt-dd > .nt-menu").forEach(function (m) { if (!m.hidden) { m.hidden = true; var b = m.parentNode.querySelector("[aria-expanded]"); if (b) b.setAttribute("aria-expanded", "false"); } });
	}
	document.addEventListener("pointerdown", function (e) { if (!e.target.closest(".nt-menu, .nt-dd > button, .nt-bookbtn")) closeMenus(); });
	root.querySelectorAll(".nt-dd > button").forEach(function (b) {
		b.addEventListener("click", function () { var m = b.parentNode.querySelector(".nt-menu"), open = m.hidden; closeMenus(); m.hidden = !open; b.setAttribute("aria-expanded", open ? "true" : "false"); if (open && m.id === "nt-filemenu") paintState(); if (open) fitMenu(m, b); });
	});
	/* a toolbar menu opens under its button but never past the edges of the window (the toolbar wraps, so a
	   right-aligned menu could run off the left side) */
	/* iPhone / iPad: Safari cuts everything off at the edge of a toolbar that scrolls sideways, position:fixed too, so the menus
	   opened but could not be seen. The browser's top layer (popover) is outside all that; the pen settings move out of the toolbar below. */
	function liftMenu(m) {
		if (!m.showPopover || getComputedStyle($("nt-bar")).overflowX === "visible") return;
		try { m.setAttribute("popover", "manual"); if (!m.matches(":popover-open")) m.showPopover(); } catch (e) { /* an older browser: as before */ }
	}
	function fitMenu(m, btn) {
		liftMenu(m);
		m.classList.add("nt-fixed"); m.style.maxHeight = ""; m.style.left = "0px"; m.style.top = "0px";
		var br = btn.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight, w = m.offsetWidth, h = m.offsetHeight;
		var left = m.classList.contains("nt-menu--r") ? br.right - w : br.left;
		left = Math.max(6, Math.min(vw - w - 6, left));
		var below = vh - br.bottom - 10, above = br.top - 10, top;
		if (h <= below || below >= above) { top = br.bottom + 4; if (h > below) m.style.maxHeight = Math.max(120, below) + "px"; }
		else { if (h > above) m.style.maxHeight = above + "px"; top = br.top - 4 - Math.min(h, above); }
		m.style.left = left + "px"; m.style.top = top + "px";
	}
	window.addEventListener("resize", function () { root.querySelectorAll(".nt-dd > .nt-menu").forEach(function (m) { if (!m.hidden) fitMenu(m, m.parentNode.querySelector("button")); }); });
	window.addEventListener("scroll", function () { root.querySelectorAll(".nt-dd > .nt-menu").forEach(function (m) { if (!m.hidden) fitMenu(m, m.parentNode.querySelector("button")); }); }, { passive: true });
	function colorMenu(btn, set) { menuAt(btn, N.COLORS.map(function (c) { return { html: '<span style="display:inline-block;width:1em;height:1em;border-radius:3px;vertical-align:-2px;margin-right:0.6em;background:' + c + '"></span>' + c, f: function () { set(c); } }; })); }
	$("nt-bookbtn").onclick = function () {
		var items = [{ head: "Notebooks" }];
		L.books.forEach(function (b) { items.push({ html: '<span style="display:inline-block;width:0.8em;height:1em;border-radius:2px;vertical-align:-2px;margin-right:0.6em;background:' + esc(b.color) + '"></span>' + esc(b.name) + (b.id === cur.book ? " ✓" : ""), f: function () { openBook(b.id); } }); });
		items.push("-");
		items.push({ t: "＋ New notebook", f: function () { ask({ title: "New notebook", value: "New notebook", ok: "Make it" }).then(function (n) { if (!n || !n.trim()) return; var t = now(), b = { id: N.uid(), name: n.trim().slice(0, 120) || "Notebook", color: N.COLORS[L.books.length % N.COLORS.length], c: t, u: t }; L.books.push(b); var s = { id: N.uid(), book: b.id, name: "New section", color: N.COLORS[0], o: 1, c: t, u: t }; L.secs.push(s); touchLib(); openBook(b.id); }); } });
		items.push({ t: "✎ Rename this notebook", f: function () { var b = book(); ask({ title: "Notebook name", value: b.name, ok: "Rename" }).then(function (n) { if (n && n.trim()) { b.name = n.trim().slice(0, 120); b.u = now(); touchLib(); paintBook(); } }); } });
		items.push({ t: "🎨 Notebook colour", f: function () { colorMenu($("nt-bookbtn"), function (c) { var b = book(); b.color = c; b.u = now(); touchLib(); paintBook(); }); } });
		if (L.books.length > 1) items.push({ t: "🗑 Delete this notebook", danger: true, f: function () { delBook(book().id); } });
		menuAt($("nt-bookbtn"), items);
	};
	function delBook(id) {
		var b = N.find(L.books, id); if (!b || L.books.length < 2) return;
		var secs = L.secs.filter(function (s) { return s.book === id; }), pages = L.pages.filter(function (p) { return secs.some(function (s) { return s.id === p.sec; }); });
		ask({ confirm: true, danger: true, title: "Delete this notebook?", text: 'The notebook "' + b.name + '" with its ' + secs.length + " sections and " + pages.length + " pages. The pages stay in the trash for 30 days.", ok: "Delete" }).then(function (yes) { if (yes) delBook2(b, secs, pages); });
	}
	function delBook2(b, secs, pages) {
		var snap = JSON.stringify({ b: b, secs: secs }), t = now(), ids = pages.map(function (p) { return p.id; });
		flushAll().then(function () {
			N.trashPages(L, pages, "Notebook “" + b.name + "”", t);
			L.books = L.books.filter(function (x) { return x.id !== b.id; }); L.secs = L.secs.filter(function (s) { return s.book !== b.id; });
			[b].concat(secs).forEach(function (x) { L.tomb[x.id] = t; });
			page = null; touchLib(); openBook(L.books[0].id);
			toast("Notebook deleted." + (ids.length ? " Its pages are in the trash for 30 days." : ""), function () { var o = JSON.parse(snap), n = now(); delete L.tomb[o.b.id]; o.b.u = n; L.books.push(o.b); o.secs.forEach(function (s) { delete L.tomb[s.id]; s.u = n; L.secs.push(s); }); N.trashRestore(L, ids, n); touchLib(); openBook(o.b.id); });
		});
	}
	function openBook(id) { cur.book = id; var s = N.secsOf(L, id)[0]; saveCur(); paintBook(); openSec(s ? s.id : ""); }
	var dragItem = null;
	function paintSecs() {
		var box = $("nt-secs"), list = N.secsOf(L, cur.book);
		box.innerHTML = list.map(function (s) { return '<button type="button" class="nt-sec' + (s.id === cur.sec ? " is-on" : "") + '" data-id="' + s.id + '" role="option" aria-selected="' + (s.id === cur.sec) + '" draggable="true"><i style="background:' + esc(s.color) + '"></i><span>' + esc(s.name) + "</span></button>"; }).join("");
		$("nt-sechead").textContent = (N.find(L.secs, cur.sec) || { name: "Pages" }).name;
	}
	$("nt-secs").addEventListener("click", function (e) { var b = e.target.closest(".nt-sec"); if (b) openSec(b.dataset.id); });
	$("nt-secs").addEventListener("dblclick", function (e) { var b = e.target.closest(".nt-sec"); if (b) renameSec(b.dataset.id); });
	$("nt-secs").addEventListener("contextmenu", function (e) {
		var b = e.target.closest(".nt-sec"); if (!b) return; e.preventDefault(); var id = b.dataset.id, s = N.find(L.secs, id);
		var items = [{ t: "✎ Rename", f: function () { renameSec(id); } }, { t: "🎨 Colour", f: function () { colorMenu({ x: e.clientX, y: e.clientY, getBoundingClientRect: function () { return { left: e.clientX, bottom: e.clientY, top: e.clientY }; } }, function (c) { s.color = c; s.u = now(); touchLib(); paintSecs(); }); } }];
		items.push({ t: "🕘 Versions of this section", f: function () { if (api.history) api.history.open("ver", { sec: id }); } });
		if (s.tpl) items.push({ t: "Stop using a template page", f: function () { delete s.tpl; s.u = now(); touchLib(); toast("New pages here start empty again."); } });
		L.books.forEach(function (bk) { if (bk.id !== s.book) items.push({ t: "Move to notebook: " + bk.name, f: function () { s.book = bk.id; s.o = N.nextOrder(N.secsOf(L, bk.id)); s.u = now(); touchLib(); openBook(cur.book); } }); });
		if (N.secsOf(L, cur.book).length > 1) items.push({ t: "🗑 Delete section", danger: true, f: function () { delSec(id); } });
		menuAt({ getBoundingClientRect: function () { return { left: e.clientX, bottom: e.clientY, top: e.clientY }; } }, items);
	});
	function renameSec(id) { var s = N.find(L.secs, id); if (!s) return; ask({ title: "Section name", value: s.name, ok: "Rename" }).then(function (n) { if (n && n.trim()) { s.name = n.trim().slice(0, 120); s.u = now(); touchLib(); paintSecs(); } }); }
	function delSec(id) {
		var s = N.find(L.secs, id); if (!s) return;
		var pages = L.pages.filter(function (p) { return p.sec === id; });
		if (pages.length) { ask({ confirm: true, danger: true, title: "Delete this section?", text: 'The section "' + s.name + '" and its ' + pages.length + " pages. The pages stay in the trash for 30 days.", ok: "Delete" }).then(function (yes) { if (yes) delSec2(s, pages); }); return; }
		delSec2(s, pages);
	}
	function delSec2(s, pages) {
		var id = s.id, t = now(), snap = JSON.stringify(s), ids = pages.map(function (p) { return p.id; });
		flushAll().then(function () {
			N.trashPages(L, pages, "Section “" + s.name + "”", t);
			L.secs = L.secs.filter(function (x) { return x.id !== id; }); L.tomb[id] = t;
			if (cur.sec === id) page = null;
			touchLib(); if (cur.sec === id) { var first = N.secsOf(L, cur.book)[0]; openSec(first ? first.id : ""); } else paintSecs();
			toast("Section deleted." + (ids.length ? " Its pages are in the trash for 30 days." : ""), function () { var o = JSON.parse(snap), n = now(); delete L.tomb[o.id]; o.u = n; L.secs.push(o); N.trashRestore(L, ids, n); touchLib(); openSec(o.id); });
		});
	}
	$("nt-addsec").onclick = function () {
		ask({ title: "New section", value: "New section", ok: "Make it" }).then(function (n) {
			if (!n) return;
			var t = now(), list = N.secsOf(L, cur.book), s = { id: N.uid(), book: cur.book, name: n.trim().slice(0, 120) || "Section", color: N.COLORS[(list.length + 1) % N.COLORS.length], o: N.nextOrder(list), c: t, u: t };
			L.secs.push(s); touchLib(); openSec(s.id);
		});
	};
	function dnd(box, sel, kind) {
		box.addEventListener("dragstart", function (e) { var b = e.target.closest(sel); if (!b) return; dragItem = { kind: kind, id: b.dataset.id }; e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", b.textContent); } catch (x) { /* ignore */ } });
		box.addEventListener("dragover", function (e) { if (!dragItem) return; var b = e.target.closest(sel); if (!b && !(dragItem.kind === "page" && kind === "sec")) return; e.preventDefault(); box.querySelectorAll(".nt-drag-over").forEach(function (x) { x.classList.remove("nt-drag-over"); }); if (b) b.classList.add("nt-drag-over"); });
		box.addEventListener("dragleave", function (e) { var b = e.target.closest(sel); if (b) b.classList.remove("nt-drag-over"); });
		box.addEventListener("drop", function (e) {
			if (!dragItem) return; e.preventDefault(); var b = e.target.closest(sel); box.querySelectorAll(".nt-drag-over").forEach(function (x) { x.classList.remove("nt-drag-over"); });
			var d = dragItem; dragItem = null; if (!b) return;
			if (d.kind === "page" && kind === "sec") { movePages(d.id, b.dataset.id); return; }
			if (d.kind !== kind || d.id === b.dataset.id) return;
			if (kind === "sec") { var list = N.secsOf(L, cur.book), to = list.map(function (x) { return x.id; }).indexOf(b.dataset.id); N.reorder(list, d.id, to, now()); touchLib(); paintSecs(); }
			else { reorderPage(d.id, b.dataset.id); }
		});
		box.addEventListener("dragend", function () { dragItem = null; });
	}
	dnd($("nt-secs"), ".nt-sec", "sec");
	dnd($("nt-plist"), ".nt-pg", "page");
	function reorderPage(id, beforeId) {
		var list = N.pagesOf(L, cur.sec), group = N.withSubpages(list, id), rest = list.filter(function (p) { return group.indexOf(p) < 0; });
		var at = rest.map(function (p) { return p.id; }).indexOf(beforeId); if (at < 0) return;
		var order = rest.slice(0, at).concat(group, rest.slice(at)), t = now();
		order.forEach(function (p, i) { if (p.o !== i + 1) { p.o = i + 1; p.u = t; } });
		touchLib(); paintPages();
	}
	function movePages(id, secId) {
		if (secId === cur.sec) return;
		var group = N.withSubpages(N.pagesOf(L, cur.sec), id), dest = N.pagesOf(L, secId), o = N.nextOrder(dest), t = now();
		group.forEach(function (p, i) { p.sec = secId; p.o = o + i; p.u = t; });
		touchLib(); paintPages(); toast("Moved to " + N.find(L.secs, secId).name + ".");
		if (group.some(function (p) { return p.id === cur.page; })) { var first = N.pagesOf(L, cur.sec)[0]; openPage(first ? first.id : ""); }
	}
	var results = null;
	function paintPages() {
		var box = $("nt-plist");
		if (results) {
			box.innerHTML = results.length ? results.map(function (r) { var p = N.find(L.pages, r.id), s = p && N.find(L.secs, p.sec); return '<button type="button" class="nt-pg nt-res' + (r.id === cur.page ? " is-on" : "") + '" data-id="' + r.id + '"><span>' + esc(r.title) + "</span><small>" + esc((s ? s.name + " · " : "") + r.snip) + "</small></button>"; }).join("") : '<p class="tu-note" style="padding:0 0.8em">Nothing found.</p>';
			$("nt-sechead").textContent = results.length + " found";
			return;
		}
		var list = N.pagesOf(L, cur.sec);
		box.innerHTML = list.map(function (p) { return '<button type="button" class="nt-pg' + (p.id === cur.page ? " is-on" : "") + '" data-id="' + p.id + '" data-lv="' + p.lv + '" role="option" aria-selected="' + (p.id === cur.page) + '" draggable="true"><span>' + esc(N.untitled(p)) + "</span></button>"; }).join("") || '<p class="tu-note" style="padding:0 0.8em">No pages yet.</p>';
		$("nt-sechead").textContent = (N.find(L.secs, cur.sec) || { name: "Pages" }).name;
	}
	$("nt-plist").addEventListener("click", function (e) { var b = e.target.closest(".nt-pg"); if (b) { if (results) { var p = N.find(L.pages, b.dataset.id); if (p && p.sec !== cur.sec) { var s = N.find(L.secs, p.sec); if (s && s.book !== cur.book) { cur.book = s.book; paintBook(); } cur.sec = p.sec; paintSecs(); } } openPage(b.dataset.id, results ? $("nt-q").value : ""); if (narrow()) setPanes(false); } });
	$("nt-plist").addEventListener("contextmenu", function (e) {
		var b = e.target.closest(".nt-pg"); if (!b || results) return; e.preventDefault(); var id = b.dataset.id, p = N.find(L.pages, id), s = N.find(L.secs, p.sec);
		var items = [];
		if (window.MESDesk) items.push({ t: "🗗 Open in a new window", f: function () { openIn(id, "win"); } });
		else if (!window.MESAPP) items.push({ t: "↗ Open in a new tab", f: function () { openIn(id, "tab"); } }, { t: "🗗 Open in a new window", f: function () { openIn(id, "win"); } });
		items.push({ t: "⧉ Duplicate page", f: function () { dupPage(id); } });
		items.push({ t: "🕘 Versions of this page", f: function () { if (api.history) api.history.open("ver", { page: id }); } });
		if (p.lv < 2) items.push({ t: "→ Make subpage", f: function () { p.lv++; p.u = now(); touchLib(); paintPages(); } });
		if (p.lv > 0) items.push({ t: "← Promote", f: function () { p.lv--; p.u = now(); touchLib(); paintPages(); } });
		items.push({ t: s.tpl === id ? "✓ New pages here copy this page" : "★ New pages in this section copy this page", f: function () { s.tpl = s.tpl === id ? undefined : id; if (!s.tpl) delete s.tpl; s.u = now(); touchLib(); toast(s.tpl ? "New pages in " + s.name + " will start as a copy of this page." : "New pages start empty again."); } });
		N.secsOf(L, cur.book).forEach(function (x) { if (x.id !== cur.sec) items.push({ t: "Move to " + x.name, f: function () { movePages(id, x.id); } }); });
		items.push({ t: "🗑 Delete page", danger: true, f: function () { delPage(id); } });
		menuAt({ getBoundingClientRect: function () { return { left: e.clientX, bottom: e.clientY, top: e.clientY }; } }, items);
	});
	/* a second page next to this one: tabs and windows stay in step (flushPage / pullPage) */
	function openIn(id, how) {
		Promise.resolve(flushAll()).then(function () { if (window.MESDesk) MESDesk.call("newPage", id).catch(function (e) { toast(e.message || String(e)); }); });
		if (window.MESDesk) return;
		var u = location.pathname + "?page=" + encodeURIComponent(id), w = how === "win" ? window.open(u, "_blank", "popup=yes,width=" + Math.round(Math.min(1100, screen.availWidth * 0.6)) + ",height=" + Math.round(screen.availHeight * 0.85)) : window.open(u, "_blank"); if (!w) toast("The browser blocked the new window. Allow pop-ups for mes.fm and try again.");
	}
	/* Ctrl / Cmd + click or a middle click on a page, as on any link */
	$("nt-plist").addEventListener("auxclick", function (e) { var b = e.target.closest(".nt-pg"); if (b && e.button === 1 && !window.MESAPP) { e.preventDefault(); openIn(b.dataset.id, "tab"); } });
	$("nt-plist").addEventListener("click", function (e) { var b = e.target.closest(".nt-pg"); if (b && (e.ctrlKey || e.metaKey) && !window.MESAPP) { e.stopImmediatePropagation(); e.preventDefault(); openIn(b.dataset.id, "tab"); } }, true);
	$("nt-addpage").onclick = function () { newPage(); };
	function newPage(title, after) {
		if (!cur.sec) return null;
		var t = now(), list = N.pagesOf(L, cur.sec), s = N.find(L.secs, cur.sec), m = { id: N.uid(), sec: cur.sec, title: title || "", lv: 0, o: N.nextOrder(list), c: t, u: t };
		L.pages.push(m); touchLib();
		var p = N.emptyPage(m.id, t);
		var go = s && s.tpl && N.find(L.pages, s.tpl) ? pageGet(s.tpl).then(function (tp) { if (tp) { var c = JSON.parse(JSON.stringify(tp)); c.id = m.id; c.u = t; c.blocks.forEach(function (b) { b.id = N.uid(); }); c.ink.forEach(function (k) { k.id = N.uid(); }); p = c; } }) : Promise.resolve();
		return go.then(function () { return pagePut(p); }).then(function () { return openPage(m.id).then(function () { if (!title) $("nt-title").focus(); return m; }); });
	}
	function dupPage(id) {
		var m = N.find(L.pages, id); if (!m) return;
		flushPage().then(function () { return pageGet(id); }).then(function (p) {
			var t = now(), n = Object.assign({}, m, { id: N.uid(), title: (m.title || "Untitled") + " copy", o: m.o + 0.5, c: t, u: t });
			L.pages.push(n); N.reorder(N.pagesOf(L, cur.sec), n.id, N.pagesOf(L, cur.sec).indexOf(n), t);
			var c = JSON.parse(JSON.stringify(p || N.emptyPage(n.id))); c.id = n.id; c.u = t; c.blocks.forEach(function (b) { b.id = N.uid(); });
			touchLib(); return pagePut(c).then(function () { openPage(n.id); });
		});
	}
	function delPage(id) {
		var m = N.find(L.pages, id); if (!m) return;
		var ids = N.withSubpages(N.pagesOf(L, m.sec), id).map(function (p) { return p.id; });
		flushAll().then(function () {
			N.trashPages(L, L.pages.filter(function (p) { return ids.indexOf(p.id) >= 0; }), ids.length > 1 ? "“" + N.untitled(m) + "” and its subpages" : "", now());
			touchLib();
			if (ids.indexOf(cur.page) >= 0) { page = null; var first = N.pagesOf(L, cur.sec)[0]; openPage(first ? first.id : ""); } else paintPages();
			toast((ids.length > 1 ? "Page and subpages" : "Page") + " moved to the trash for 30 days.", function () { N.trashRestore(L, ids, now()); touchLib(); openPage(id); });
		});
	}
	function openSec(id) {
		results = null; $("nt-q").value = "";
		cur.sec = id; saveCur(); paintSecs();
		var list = N.pagesOf(L, id), want = list.filter(function (p) { return p.id === cur.page; })[0] || list[0];
		if (want) return openPage(want.id);
		page = null; cur.page = ""; paintPages(); renderPage(); return Promise.resolve();
	}

	/* ---------- search ---------- */
	var qTimer = 0;
	$("nt-q").addEventListener("input", function () {
		clearTimeout(qTimer); var q = this.value.trim();
		if (!q) { results = null; paintPages(); return; }
		qTimer = setTimeout(function () {
			syncAllText(); flushPage().then(pagesAll).then(function (all) {
				var texts = {}; Object.keys(all).forEach(function (k) { texts[k] = N.pageText(all[k]); });
				results = N.search(L, texts, q); paintPages();
			});
		}, 220);
	});
	$("nt-q").addEventListener("keydown", function (e) { if (e.key === "Escape") { this.value = ""; results = null; paintPages(); } if (e.key === "Enter") { var b = $("nt-plist").querySelector(".nt-pg"); if (b) b.click(); } });

	/* ---------- page view ---------- */
	var stage = $("nt-stage"), scroll = $("nt-scroll"), sizer = $("nt-sizer"), pg = $("nt-page"), blocksEl = $("nt-blocks"), inkCv = $("nt-ink"), liveCv = $("nt-live");
	/* "desynchronized" draws the live stroke straight to the screen (less delay under the pen), but browsers built into
	   other apps (Electron apps such as the Claude app, WebView2) can show it as a black rectangle. Off there, and off with
	   localStorage "mes-notes:nodesync" = "1" if a browser ever shows the same. */
	var noDesync = /Electron|Claude\//.test(navigator.userAgent) || !!(window.chrome && window.chrome.webview);
	try { if (localStorage.getItem("mes-notes:nodesync") === "1") noDesync = true; } catch (e) { /* ignore */ }
	var ictx = inkCv.getContext("2d"), lctx = (!noDesync && liveCv.getContext("2d", { desynchronized: true })) || liveCv.getContext("2d");
	var MINW = 1100, MINH = 1400;
	function openPage(id, highlight) {
		syncAllText();
		var save = page ? flushPage() : Promise.resolve();
		sel = null; paintSel(); foreign = [];
		cur.page = id; saveCur();
		return save.then(function () { return id ? pageGet(id) : null; }).then(function (p) {
			if (cur.page !== id) return;   // another page was opened meanwhile
			hist = []; redo = []; foreign = []; histCut = false; histUi();
			if (!page || page.id !== id) scroll.scrollTop = scroll.scrollLeft = 0;   // another page starts at its top, not where the last one was
			page = id ? N.normPage(p || N.emptyPage(id), id) : null; if (page) cap = null;
			renderPage(); if (page) setBase(page); paintPages();
			if (page && api.history) api.history.opened(page);
			if (highlight && window.find) setTimeout(function () { try { window.find(highlight.split(/\s+/)[0]); } catch (e) { /* ignore */ } }, 50);
		});
	}
	function blockHtml(b) {
		var inner = "";
		if (b.t === "text") inner = '<div class="nt-tx" contenteditable="true" spellcheck="true"' + (b.fs ? ' style="font-size:' + b.fs + 'px"' : "") + ">" + (b.html || "") + "</div>";
		else if (b.t === "img") inner = '<img class="nt-im" alt="' + esc(b.name || "picture") + '" draggable="false">';
		else if (b.t === "video") inner = '<video controls playsinline preload="metadata"></video>';
		else if (b.t === "math") inner = '<div class="nt-math" title="Double-click to edit"></div>';
		else if (b.t === "embed") {
			var e = N.embedFor(b.url);
			inner = e && e.src ? '<div class="nt-emb" style="height:100%"><iframe src="' + esc(e.src) + '" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin" title="Video"></iframe></div>'
				: '<a class="nt-card" href="' + esc(b.url) + '" target="_blank" rel="noopener"><span class="nt-cico">🔗</span><span><b>' + esc(b.name || (e ? e.host : b.url)) + "</b><small>" + esc(b.url) + "</small></span></a>";
		}
		var label = b.t === "text" ? "" : b.t === "img" ? "Picture" : b.t === "video" ? "Video" : b.t === "math" ? "Equation" : "Link";
		var corner = b.t === "text" ? '<div class="nt-bw" data-h="w"></div>' : '<div class="nt-bc" data-h="c"></div>';
		return '<div class="nt-bh"><span class="nt-mv" data-h="m" title="Drag to move">⠿ ' + label + '</span>' + (b.t === "embed" ? '<button type="button" data-a="open" title="Open the link">↗</button>' : "") + (b.t === "math" ? '<button type="button" data-a="edit" title="Edit">✎</button><button type="button" data-a="latex" title="Open in MES LaTeX Render">TeX ↗</button>' : "") + (b.t === "img" ? '<button type="button" data-a="pedit" title="Crop, rotate, straighten, draw or white-out">✎ Edit</button><button type="button" data-a="ocr" title="Copy the words in this picture into a text box">Copy text</button><button type="button" data-a="photo" title="Open in the MES Photo Editor (layers, effects)">Photo Editor ↗</button><button type="button" data-a="more" title="Size, copy, save and more (also: right-click the picture)">⋯</button>' : "") + '<button type="button" data-a="del" title="Delete">✕</button></div>' + inner + corner;
	}
	function placeBlock(el, b) { el.style.left = b.x + "px"; el.style.top = b.y + "px"; el.style.width = b.w + "px"; el.style.height = b.t === "text" || (b.t === "math" && !b.h) ? "" : (b.h || Math.round(b.w * 0.5625)) + "px"; el.style.transform = b.r ? "rotate(" + b.r + "deg)" : ""; }
	/* a text box's html is kept as the browser writes it back (N.cleanHtml), so only looking at a page never counts as a change */
	function mountBlock(b) {
		var el = document.createElement("div"); el.className = "nt-blk nt-t-" + b.t; el.dataset.id = b.id; el.innerHTML = blockHtml(b); placeBlock(el, b);
		blocksEl.appendChild(el);
		if (b.t === "img") { var im = el.querySelector("img"); if (b.key) blobUrl(b.key).then(function (u) { if (u) im.src = u; }); else if (b.src) im.src = b.src; }
		if (b.t === "video" && b.key) blobUrl(b.key).then(function (u) { if (u) el.querySelector("video").src = u + "#t=0.001"; }); /* the time: iPhones show no picture before Play without it */
		if (b.t === "math") typeset(el.querySelector(".nt-math"), b.tex);
		if (b.t === "text") { inlinePics(el); var tx0 = el.querySelector(".nt-tx"); if (tx0) { cleanStyles(tx0); drawEqs(tx0); b.html = N.cleanHtml(tx0.innerHTML); loadUsedFonts(tx0); } }
		return el;
	}
	/* pictures inside a text box keep their file in the blob store (data-key); blob: links die with the tab */
	function inlinePics(el) { el.querySelectorAll(".nt-tx img[data-key]").forEach(function (im) { blobUrl(im.getAttribute("data-key")).then(function (u) { if (u) im.src = u; }); }); }
	/* pictures must live in the blob store (and so in the .mesnotes file), not only as a link: a picture pasted from OneNote on the
	   web or another site points at an address that may need that site's sign-in, and a blob: address dies with the tab. These copy
	   such pictures in (straight, or through mes.fm/api/image-fetch when the site blocks it) and give them a data-key. */
	var picFail = {};
	function grabPic(src) {
		if (!src || picFail[src]) return Promise.resolve("");
		var direct = /^(data:image\/|blob:)/i.test(src) ? fetch(src) : /^https:/i.test(src) ? fetch(src, { mode: "cors", credentials: "omit" }) : Promise.reject(new Error("no"));
		function ok(r) { if (!r.ok) throw new Error(r.status); return r.blob().then(function (b) { if (!/^image\//.test(b.type) && b.type) throw new Error("not a picture"); return b; }); }
		return direct.then(ok).catch(function () { if (!/^https:/i.test(src)) throw new Error("gone"); return fetch("/api/image-fetch?url=" + encodeURIComponent(src)).then(ok); })
			.then(function (b) { return addBlob(b); }).catch(function () { picFail[src] = 1; return ""; });
	}
	function fixHtml(html) {
		if (!/<img/i.test(html || "")) return Promise.resolve(null);
		var box = document.createElement("div"); box.innerHTML = html; var fail = 0, todo = [];
		box.querySelectorAll("img").forEach(function (im) { if (!im.getAttribute("data-key")) todo.push(im); });
		if (!todo.length) return Promise.resolve(null);
		return Promise.all(todo.map(function (im) { return grabPic(im.getAttribute("src")).then(function (k) { if (k) { im.setAttribute("data-key", k); im.setAttribute("src", urls[k]); } else fail++; }); })).then(function () { return { html: box.innerHTML, fail: fail, changed: todo.length > fail }; });
	}
	/* the pictures in one text box on screen (right after a paste) */
	function fixInline(tx) {
		var todo = Array.prototype.filter.call(tx.querySelectorAll("img"), function (im) { return !im.getAttribute("data-key"); });
		if (!todo.length) return;
		Promise.all(todo.map(function (im) { return grabPic(im.getAttribute("src")).then(function (k) { if (k && im.isConnected) { im.setAttribute("data-key", k); im.setAttribute("src", urls[k]); return 1; } return 0; }); })).then(function (r) {
			var el = tx.closest(".nt-blk"); if (el && syncText(el)) touchPage(true);
			if (r.indexOf(0) >= 0) toast("A picture is only a link to another website and could not be copied in: it may not show on other computers.");
		});
	}
	/* every page: run before the notes file is made, so all pictures travel with it */
	function localizeAll() {
		syncAllText();
		return flushPage().then(pagesAll).then(function (all) {
			var fails = 0;
			return Object.keys(all).reduce(function (pr, id) {
				return pr.then(function () {
					var p = all[id], ch = false;
					return Promise.all((p.blocks || []).map(function (b) {
						if (b.t === "img" && !b.key && b.src) return grabPic(b.src).then(function (k) { if (k) { b.key = k; delete b.src; ch = true; } else fails++; });
						if (b.t === "text") return fixHtml(b.html).then(function (r) { if (!r) return; fails += r.fail; if (r.changed) { b.html = N.cleanHtml(r.html); ch = true; } });
					})).then(function () { if (!ch) return; return pagePut(p).then(function () { if (page && page.id === id) { page.blocks = p.blocks; var st = scroll.scrollTop, sl = scroll.scrollLeft; renderPage(); scroll.scrollTop = st; scroll.scrollLeft = sl; } }); });
				});
			}, Promise.resolve()).then(function () { return fails; });
		});
	}
	/* "#id" links inside text boxes jump to that place on the page (a table of contents) */
	function jumpTo(id) {
		var t = null; try { t = blocksEl.querySelector('.nt-tx [id="' + id.replace(/["\\]/g, "") + '"]'); } catch (e) { t = null; }
		if (!t) { toast("That part of the page isn't here any more."); return; }
		var r = t.getBoundingClientRect(), sr = scroll.getBoundingClientRect();
		scroll.scrollTo({ top: scroll.scrollTop + r.top - sr.top - 24, left: Math.max(0, scroll.scrollLeft + r.left - sr.left - 60), behavior: "smooth" });
		t.classList.remove("nt-flash"); void t.offsetWidth; t.classList.add("nt-flash"); setTimeout(function () { t.classList.remove("nt-flash"); }, 1800);
	}
	function blockEl(id) { return blocksEl.querySelector('.nt-blk[data-id="' + id + '"]'); }
	/* the page's date and time (under the title): click it to change it; saved with the page (its "made" time) */
	function p2(x) { return (x < 10 ? "0" : "") + x; }
	function paintDate(m, edit) {
		var box = $("nt-date"), d = N.dateText(m.c);
		if (!edit) { box.innerHTML = '<button type="button" class="nt-dt nt-dtbtn" title="Change the date and time of this page"><span>' + esc(d.date) + "</span><span>" + esc(d.time) + "</span></button>"; return; }
		var t = new Date(m.c);
		box.innerHTML = '<span class="nt-dt nt-dted"><input type="date" class="nt-dtd" aria-label="Date" value="' + t.getFullYear() + "-" + p2(t.getMonth() + 1) + "-" + p2(t.getDate()) + '"><input type="time" class="nt-dtt" aria-label="Time" value="' + p2(t.getHours()) + ":" + p2(t.getMinutes()) + '">' +
			'<button type="button" class="nt-b" data-dt="now" title="Today\'s date and the time now">Now</button><button type="button" class="nt-b" data-dt="today" title="Today\'s date, keep the time">Today</button><button type="button" class="nt-b" data-dt="done">✓ Done</button></span>';
		var di = box.querySelector(".nt-dtd"); setTimeout(function () { di.focus(); }, 0);
	}
	function setPageTime(ms) { var m = page && N.find(L.pages, page.id); if (!m || !isFinite(ms)) return; m.c = ms; m.u = now(); touchLib(); }
	$("nt-date").addEventListener("click", function (e) {
		var m = page && N.find(L.pages, page.id); if (!m) return;
		if (e.target.closest(".nt-dtbtn")) { paintDate(m, true); return; }
		var b = e.target.closest("[data-dt]"); if (!b) return;
		var t = new Date(m.c), n = new Date();
		if (b.dataset.dt === "now") setPageTime(n.getTime());
		else if (b.dataset.dt === "today") setPageTime(new Date(n.getFullYear(), n.getMonth(), n.getDate(), t.getHours(), t.getMinutes()).getTime());
		paintDate(m, b.dataset.dt !== "done");
		if (b.dataset.dt === "done") $("nt-date").querySelector(".nt-dtbtn").focus();
	});
	$("nt-date").addEventListener("change", function () {
		var m = page && N.find(L.pages, page.id), box = $("nt-date"); if (!m) return;
		var dv = (box.querySelector(".nt-dtd") || {}).value, tv = (box.querySelector(".nt-dtt") || {}).value || "00:00";
		var dm = /^(\d{4})-(\d\d)-(\d\d)$/.exec(dv || ""), tm = /^(\d\d):(\d\d)/.exec(tv); if (!dm) return;
		setPageTime(new Date(+dm[1], +dm[2] - 1, +dm[3], tm ? +tm[1] : 0, tm ? +tm[2] : 0).getTime());
	});
	$("nt-date").addEventListener("keydown", function (e) {
		e.stopPropagation();
		if (e.key === "Enter" || e.key === "Escape") { var m = page && N.find(L.pages, page.id); if (m && e.target.closest(".nt-dted")) { e.preventDefault(); paintDate(m); $("nt-date").querySelector(".nt-dtbtn").focus(); } }
	});
	$("nt-date").addEventListener("focusout", function () { setTimeout(function () { var box = $("nt-date"), m = page && N.find(L.pages, page.id); if (m && box.querySelector(".nt-dted") && !box.contains(document.activeElement)) paintDate(m); }, 150); });
	/* boxes taken off the screen by a redraw: the browser reports "focus left" for the one being typed in, and its old text must not be
	   written over the page that was just put in place (Undo undid itself that way) */
	var redrawing = false;
	function offScreen(f) { redrawing = true; try { f(); } finally { redrawing = false; } }
	function renderPage() {
		laser = [];   // lines still glowing belong to the page they were drawn on
		offScreen(function () { blocksEl.innerHTML = ""; });
		var has = !!page;
		$("nt-head").hidden = !has;
		if (!has) { if (ui.toc) setTimeout(paintToc, 0); blocksEl.innerHTML = '<div style="position:absolute;left:48px;top:40px;color:var(--nt-muted)">' + (cur.sec ? "This section has no pages yet. Press <b>＋ Page</b>." : "Make a section first.") + "</div>"; layout(); drawInk(); return; }
		var m = N.find(L.pages, page.id) || { title: "", c: now() };
		$("nt-title").value = m.title || "";
		paintDate(m);
		pg.className = "nt-page bg-" + page.bg;
		page.blocks.forEach(mountBlock);
		paintBg(); layout(); drawInk(); if (ui.toc) paintToc();
	}
	function heights() { var h = {}; blocksEl.querySelectorAll(".nt-blk").forEach(function (el) { h[el.dataset.id] = el.offsetHeight; }); return h; }
	var size = { w: MINW, h: MINH };
	function layout() {
		var b = page ? N.bounds(page, heights()) : { w: 0, h: 0 }, vw = scroll.clientWidth / ui.z, vh = scroll.clientHeight / ui.z;
		size.w = Math.max(MINW, vw, b.w + 500); size.h = Math.max(MINH, vh, b.h + 700);
		pg.style.width = size.w + "px"; pg.style.height = size.h + "px"; pg.style.transform = ui.z === 1 ? "" : "scale(" + ui.z + ")";
		sizer.style.width = size.w * ui.z + "px"; sizer.style.height = size.h * ui.z + "px";
		var zv = $("nt-zv"); if (document.activeElement !== zv) zv.value = Math.round(ui.z * 100) + "%";
		if (picSel) placePic();
	}
	/* ---------- ink drawing ---------- */
	var dpr = 1;
	function sizeCanvases() {
		dpr = Math.min(2, window.devicePixelRatio || 1);
		var w = stage.clientWidth, h = stage.clientHeight;
		[inkCv, liveCv].forEach(function (c) { if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.style.width = w + "px"; c.style.height = h + "px"; } });
	}
	function view(ctx) { ctx.setTransform(dpr * ui.z, 0, 0, dpr * ui.z, -scroll.scrollLeft * dpr, -scroll.scrollTop * dpr); }
	function isDark() { return document.body.classList.contains("dark-mode") && !ui.light; }
	function inkColor(c) { return c === "auto" ? (isDark() ? "#f2f2f2" : "#111111") : c; }
	/* Dark mode: the automatic pen is white, but on a light picture (a page of a book, a scan) white can't be read. So the part of a
	   line that lies on a light picture is drawn black, the rest white. Only how it is drawn: the notes keep "auto". The places of the
	   pictures are measured when the page is drawn or changes, never while the pen moves. */
	var pics = [], picSig = "", picLook = new WeakMap(), picRaf = 0, lookCv = null;
	function lightPic(im) {
		var k = picLook.get(im); if (k && k.src === im.src) return k.light;
		var light = true;   /* a picture of another site can't be looked into: most are light */
		try {
			if (!lookCv) { lookCv = document.createElement("canvas"); lookCv.width = lookCv.height = 24; }
			var x = lookCv.getContext("2d", { willReadFrequently: true }); x.fillStyle = "#1e1f22"; x.fillRect(0, 0, 24, 24); x.drawImage(im, 0, 0, 24, 24);   /* see-through parts show the dark page */
			light = N.isLight(x.getImageData(0, 0, 24, 24).data);
		} catch (e) { lookCv = null; }
		picLook.set(im, { src: im.src, light: light }); return light;
	}
	/* the pictures in a page's boxes, in the order they lie on each other: corners in page px, turned boxes too */
	function picsUnder(box) {
		var out = [];
		box.querySelectorAll(".nt-blk img").forEach(function (im) {
			if (!im.complete || !im.naturalWidth || !im.offsetWidth) return;
			var bl = im.closest(".nt-blk"), x = 0, y = 0, w = im.offsetWidth, h = im.offsetHeight, e = im;
			while (e && e !== bl) { x += e.offsetLeft + (e === im ? 0 : e.clientLeft); y += e.offsetTop + (e === im ? 0 : e.clientTop); e = e.offsetParent; }
			if (!e) return;
			if (im.classList.contains("nt-im")) { var f = Math.min(w / im.naturalWidth, h / im.naturalHeight), iw = im.naturalWidth * f, ih = im.naturalHeight * f; x += (w - iw) / 2; y += (h - ih) / 2; w = iw; h = ih; }
			x += bl.offsetLeft + bl.clientLeft; y += bl.offsetTop + bl.clientTop;
			var r = /rotate\((-?[\d.]+)deg/.exec(bl.style.transform), a = r ? r[1] * Math.PI / 180 : 0;
			out.push(N.turnedBox(x, y, w, h, a, bl.offsetLeft + bl.offsetWidth / 2, bl.offsetTop + bl.offsetHeight / 2, lightPic(im)));
		});
		return out.some(function (p) { return p.light; }) ? out : [];
	}
	/* measured again; true = something is somewhere else now */
	function findPics() {
		pics = page && isDark() ? picsUnder(blocksEl) : [];
		var k = JSON.stringify(pics), ch = k !== picSig; picSig = k; return ch;
	}
	function picsMoved() {
		if (picRaf || !isDark()) return;
		picRaf = requestAnimationFrame(function () { picRaf = 0; if (live) { setTimeout(picsMoved, 250); return; } if (findPics()) drawInkNow(); });
	}
	new MutationObserver(picsMoved).observe(blocksEl, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["style", "src", "width", "height"] });
	blocksEl.addEventListener("load", picsMoved, true);
	function corners(ctx, q) { ctx.moveTo(q[0], q[1]); ctx.lineTo(q[2], q[3]); ctx.lineTo(q[4], q[5]); ctx.lineTo(q[6], q[7]); ctx.closePath(); }
	function without(ctx, q) { ctx.beginPath(); ctx.rect(-1e6, -1e6, 3e6, 3e6); corners(ctx, q); ctx.clip("evenodd"); }
	/* paint(colour) for the page, then for each picture under the line (b = the line's box) */
	function inkOver(ctx, s, b, over, paint) {
		var near = s.c === "auto" && over.length && isDark() ? over.filter(function (p) { return p.x <= b.x + b.w && p.y <= b.y + b.h && p.x + p.w >= b.x && p.y + p.h >= b.y; }) : over, col = inkColor(s.c);
		if (!near.length || s.c !== "auto" || !isDark() || !near.some(function (p) { return p.light; })) { paint(col); return; }
		ctx.save(); near.forEach(function (p) { without(ctx, p.q); }); paint(col); ctx.restore();
		near.forEach(function (p, i) { ctx.save(); ctx.beginPath(); corners(ctx, p.q); ctx.clip(); near.slice(i + 1).forEach(function (o) { without(ctx, o.q); }); paint(p.light ? "#111111" : col); ctx.restore(); });
	}
	function colorAt(c, x, y) { return c === "auto" && pics.length && isDark() && N.lightAt(pics, x, y) ? "#111111" : inkColor(c); }
	function ptsBox(all, i0, i1, pad) { var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (var i = i0 * 3; i < i1 * 3; i += 3) { x0 = Math.min(x0, all[i]); y0 = Math.min(y0, all[i + 1]); x1 = Math.max(x1, all[i]); y1 = Math.max(y1, all[i + 1]); } return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad }; }
	function strokeOn(ctx, s, pts, extra, over) {
		over = over || pics;
		if (s.c !== "auto" || !over.length) { strokeIn(ctx, s, pts, extra, inkColor(s.c)); return; }
		var all = extra ? (pts || s.p).concat(extra) : pts || s.p;
		inkOver(ctx, s, ptsBox(all, 0, all.length / 3, s.s * 2), over, function (col) { strokeIn(ctx, s, pts, extra, col); });
	}
	function strokeIn(ctx, s, pts, extra, col) {
		var p = pts || s.p, n = p.length / 3;
		ctx.save();
		if (s.k === "hl") { ctx.globalAlpha = 0.38; if (!isDark()) ctx.globalCompositeOperation = "multiply"; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = col; ctx.lineWidth = s.s; ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (var j = 3; j < p.length; j += 3) ctx.lineTo(p[j], p[j + 1]); if (extra) for (var q = 0; q < extra.length; q += 3) ctx.lineTo(extra[q], extra[q + 1]); if (n === 1) ctx.lineTo(p[0] + 0.1, p[1]); ctx.stroke(); ctx.restore(); return; }
		if (s.k === "laser") { ctx.shadowColor = "#ff2a2a"; ctx.shadowBlur = 10; }
		ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineCap = "round"; ctx.lineJoin = "round";
		if (n === 1) { ctx.beginPath(); ctx.arc(p[0], p[1], N.widthAt(s.s, p[2], ui.press) / 2, 0, Math.PI * 2); ctx.fill(); ctx.restore(); return; }
		var all = extra ? p.concat(extra) : p;
		segs(ctx, s, all, 1, all.length / 3);
		ctx.restore();
	}
	/* segments i0 .. i1-1 of a pen stroke (segment i ends half-way between points i-1 and i, the last one at the last point).
	   A segment before the last only depends on the points up to its own, so the live stroke keeps those drawn in a cache
	   and only draws its newest end each frame. */
	function segs(ctx, s, all, i0, i1) {
		var m = all.length / 3, press = ui.press && s.k !== "laser";
		for (var i = Math.max(1, i0); i < i1; i++) {
			var a = (i - 1) * 3, b = i * 3;
			var x0 = i === 1 ? all[0] : (all[a - 3] + all[a]) / 2, y0 = i === 1 ? all[1] : (all[a - 2] + all[a + 1]) / 2;
			var x1 = i === m - 1 ? all[b] : (all[a] + all[b]) / 2, y1 = i === m - 1 ? all[b + 1] : (all[a + 1] + all[b + 1]) / 2;
			ctx.lineWidth = N.widthAt(s.s, (all[a + 2] + all[b + 2]) / 2, press);
			ctx.beginPath(); ctx.moveTo(x0, y0);
			if (i === 1) ctx.lineTo(x1, y1); else ctx.quadraticCurveTo(all[a], all[a + 1], x1, y1);
			ctx.stroke();
		}
	}
	/* a piece of the line being written */
	function segsOn(ctx, s, all, i0, i1) {
		ctx.lineCap = "round"; ctx.lineJoin = "round";
		function paint(col) { ctx.strokeStyle = col; segs(ctx, s, all, i0, i1); }
		if (s.c !== "auto" || !pics.length) paint(inkColor(s.c)); else inkOver(ctx, s, ptsBox(all, Math.max(0, i0 - 2), i1, s.s * 2), pics, paint);
	}
	var inkRaf = 0;
	function drawInk() { if (inkRaf) return; inkRaf = requestAnimationFrame(function () { inkRaf = 0; drawInkNow(); }); }
	/* The ink is drawn once into a cached band (the screen plus a margin around it) and scrolling only copies the right part
	   of it onto the screen canvas. Redrawing every stroke segment on each scroll event made scrolling stutter on pages with
	   a lot of writing (the text moved, the ink lagged behind). The band is redrawn when the ink, zoom, size or theme
	   changes, or when the view scrolls past it. */
	var band = { cv: document.createElement("canvas"), ok: false }, bctx = band.cv.getContext("2d");
	var BAND_PX = 14e6;
	function renderBand() {
		var vw = stage.clientWidth, vh = stage.clientHeight, z = ui.z, pw = size.w * z, ph = size.h * z;
		var mx = 0, my = vh, area = function () { return (vw + 2 * mx) * (vh + 2 * my) * dpr * dpr; };
		while (my > 0 && area() > BAND_PX) my = Math.floor(my * 0.7);
		if (area() > BAND_PX) my = 0; mx = Math.min(vw * 0.5, Math.max(0, Math.floor((BAND_PX / (dpr * dpr) / (vh + 2 * my) - vw) / 2)));
		var bx = Math.max(0, Math.min(scroll.scrollLeft - mx, pw - vw - 2 * mx)), by = Math.max(0, Math.min(scroll.scrollTop - my, ph - vh - 2 * my));
		bx = Math.max(0, Math.floor(bx)); by = Math.max(0, Math.floor(by));
		var bw = Math.ceil(vw + 2 * mx), bh = Math.ceil(vh + 2 * my);
		if (band.cv.width !== Math.round(bw * dpr) || band.cv.height !== Math.round(bh * dpr)) { band.cv.width = Math.round(bw * dpr); band.cv.height = Math.round(bh * dpr); }
		bctx.setTransform(1, 0, 0, 1, 0, 0); bctx.clearRect(0, 0, band.cv.width, band.cv.height);
		band.x = bx; band.y = by; band.w = bw; band.h = bh; band.z = z; band.d = dpr; band.ok = true;
		if (!page) return;
		bctx.setTransform(dpr * z, 0, 0, dpr * z, -bx * dpr, -by * dpr);
		var x0 = bx / z, y0 = by / z, x1 = (bx + bw) / z, y1 = (by + bh) / z;
		inkIn(x0, y0, x1, y1);
	}
	function inkIn(x0, y0, x1, y1) {
		page.ink.forEach(function (s) { if (s.k === "hl") draw(s); });
		page.ink.forEach(function (s) { if (s.k !== "hl") draw(s); });
		function draw(s) { var b = s._b || (s._b = N.strokeBox(s)); if (b.x > x1 || b.y > y1 || b.x + b.w < x0 || b.y + b.h < y0) return; strokeOn(bctx, s); }
	}
	/* one part of the band again, on whole pixels */
	function bandPart(b, pad) {
		var k = dpr * ui.z, ox = band.x * dpr, oy = band.y * dpr, l = Math.max(0, Math.floor((b.x - pad) * k - ox)), t = Math.max(0, Math.floor((b.y - pad) * k - oy)), rt = Math.min(band.cv.width, Math.ceil((b.x + b.w + pad) * k - ox)), bt = Math.min(band.cv.height, Math.ceil((b.y + b.h + pad) * k - oy));
		if (rt <= l || bt <= t) return;
		bctx.save(); bctx.setTransform(1, 0, 0, 1, 0, 0); bctx.beginPath(); bctx.rect(l, t, rt - l, bt - t); bctx.clip(); bctx.clearRect(l, t, rt - l, bt - t);
		bctx.setTransform(k, 0, 0, k, -ox, -oy); inkIn((l + ox) / k, (t + oy) / k, (rt + ox) / k, (bt + oy) / k); bctx.restore();
	}
	function blitInk() {
		sizeCanvases();
		var sl = scroll.scrollLeft, st = scroll.scrollTop, vw = stage.clientWidth, vh = stage.clientHeight;
		if (!band.ok || band.z !== ui.z || band.d !== dpr || sl < band.x || st < band.y || sl + vw > band.x + band.w + 0.5 || st + vh > band.y + band.h + 0.5) renderBand();
		ictx.setTransform(1, 0, 0, 1, 0, 0); ictx.clearRect(0, 0, inkCv.width, inkCv.height);
		if (!page) return;
		var sx = Math.round((sl - band.x) * dpr), sy = Math.round((st - band.y) * dpr), w = Math.min(inkCv.width, band.cv.width - sx), h = Math.min(inkCv.height, band.cv.height - sy);
		if (w > 0 && h > 0) ictx.drawImage(band.cv, sx, sy, w, h, 0, 0, w, h);
		if (sel) { view(ictx); paintSelBox(); }
	}
	function drawInkNow() { band.ok = false; if (!live || !live.s) findPics(); blitInk(); }
	scroll.addEventListener("scroll", function () { blitInk(); if (live || laser.length) drawLive(); else clearLive(); placeSelbar(); }, { passive: true });
	if (window.ResizeObserver) new ResizeObserver(function () { layout(); drawInkNow(); }).observe(stage);
	var wasDark = isDark();
	new MutationObserver(function () { drawInk(); if (wasDark !== isDark()) { wasDark = isDark(); paintTools(); } }).observe(document.body, { attributes: true, attributeFilter: ["class"] }); /* the automatic pen button is black or white too */

	/* ---------- tools ---------- */
	var INK = { pen: 1, eraser: 1, lasso: 1, laser: 1 };
	function laserSecs() { return Math.max(0.5, Math.min(60, +ui.lz || 2.5)); }
	function curPen() { return ui.pens[ui.pen] || ui.pens[0]; }
	/* pens first, highlighters after them (a highlighter first in the row looked like the only pen) */
	function sortPens() {
		var cur = ui.pens[ui.pen], a = ui.pens.filter(function (p) { return p.k !== "hl"; }).concat(ui.pens.filter(function (p) { return p.k === "hl"; }));
		ui.pens = a; var i = a.indexOf(cur); ui.pen = i < 0 ? 0 : i;
	}
	sortPens();
	var HL_ICO = '<svg viewBox="0 0 24 24" width="1.55em" height="1.55em" aria-hidden="true"><path d="M14.5 3.5l6 6-8.2 8.2-6-6z" fill="currentColor"/><path d="M6.3 11.7l6 6-2.3 2.3H5.5l-1.8-1.8v-4.2z" fill="currentColor" opacity=".7"/><path d="M14.5 3.5l6 6-8.2 8.2-6-6zM6.3 11.7l6 6-2.3 2.3H5.5l-1.8-1.8v-4.2z" fill="none" stroke="rgba(0,0,0,.45)" stroke-width="1.2" stroke-linejoin="round"/><path d="M3 21.5h8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" opacity=".55"/></svg>';
	/* pen, highlighter and eraser size: presets + slider + a typed number (tool_apps_src/size-control). Pen sizes are page px, the eraser's are screen px */
	var SZ = { pen: [0.1, 300, [0.5, 1, 2.2, 4, 8, 20, 60]], hl: [0.5, 500, [6, 14, 24, 50, 120]], eraser: [2, 500, [6, 16, 40, 100, 250]], laser: [0.5, 60, [1, 2.5, 5, 10, 30]] }, szKind = "";
	var szC = window.MESSize.create({ label: "Size", unit: "px", onInput: function (v) {
		if (ui.tool === "laser") { ui.lz = v; saveUi(); return; }   // seconds a laser line stays
		var er = ui.tool === "eraser", p = curPen(); if (er) ui.es = v; else p.s = v; saveUi();
		window.MESSize.ghost(stage, er ? v : v * ui.z, { kind: er ? "ring" : "dot", alpha: !er && p.k === "hl" ? 0.45 : 0, color: er ? "" : inkColor(p.c), label: window.MESSize.fmt(v) + " px" });
	} });
	$("nt-szh").appendChild(szC.el);
	function szUse(kind, v) { if (szKind !== kind) { szKind = kind; var c = SZ[kind], lz = kind === "laser"; szC.el.classList.toggle("is-time", lz); szC.setup({ label: lz ? "Line stays" : "Size", unit: lz ? "s" : "px", lo: c[0], hi: c[1], presets: c[2].map(function (x) { return [String(x), x]; }), value: v }); } else if (Math.abs(szC.get() - v) > 0.001) szC.set(v); }
	function paintTools() {
		$("nt-pens").innerHTML = ui.pens.map(function (p, i) { return '<button type="button" class="nt-b nt-pen' + (p.k === "hl" ? " is-hl" : "") + (ui.tool === "pen" && ui.pen === i ? " is-on" : "") + '" data-pen="' + i + '" title="' + (p.k === "hl" ? "Highlighter" : "Pen") + " " + (i + 1) + ' (double-click to change)">' + (p.k === "hl" ? '<b class="nt-hlico" style="color:' + esc(inkColor(p.c)) + '">' + HL_ICO + '</b>' : '<i style="background:' + esc(inkColor(p.c)) + '"></i>') + '</button>'; }).join("") + '<button type="button" class="nt-b" id="nt-addpen" title="Add a pen">＋</button>';
		root.querySelectorAll(".nt-tool").forEach(function (b) { b.classList.toggle("is-on", b.dataset.tool === ui.tool); });
		var showOpt = (ui.tool === "pen" || ui.tool === "eraser" || ui.tool === "laser") && ui.popt !== false; $("nt-penopt").hidden = !showOpt; $("nt-swatches").hidden = ui.tool !== "pen";
		if (showOpt && ui.tool === "eraser") { szUse("eraser", ui.es); placePenopt(); }
		else if (showOpt && ui.tool === "laser") { szUse("laser", laserSecs()); placePenopt(); }
		else if (showOpt) {
			var p = curPen(), cols = ["auto", "#d62828", "#1e6fd9", "#2e9d3b", "#8e44ad", "#e67e22", "#ffd400", "#ff66c4", "#00b8d4", "#ffffff"];
			$("nt-swatches").innerHTML = cols.map(function (c) { return '<button type="button" class="nt-sw' + (p.c === c ? " is-on" : "") + '" data-c="' + c + '" title="' + (c === "auto" ? "Black (white in dark mode)" : c) + '" style="background:' + (c === "auto" ? "linear-gradient(135deg,#111 50%,#eee 50%)" : c) + '"></button>'; }).join("") + '<span class="nt-sw nt-swc" title="Any colour"><input type="color" id="nt-anyc" value="' + (/^#[0-9a-f]{6}$/i.test(p.c) ? p.c : "#000000") + '"></span>' +
				'<button type="button" class="nt-b" id="nt-pkind" title="Pen or highlighter">' + (p.k === "hl" ? "▮ Highlighter" : "✎ Pen") + "</button>" + (ui.pens.length > 1 ? '<button type="button" class="nt-b" id="nt-pdel" title="Remove this pen">🗑</button>' : "");
			szUse(p.k === "hl" ? "hl" : "pen", p.s); placePenopt();
		}
		root.classList.toggle("nt-inking", !!INK[ui.tool]); if (lastDev) setDev(lastDev);
		root.classList.toggle("nt-hand", ui.tool === "hand");
	}
	/* the colour + size strip floats just under the toolbar, lined up with the pens (it used to sit in the toolbar
	   and push the page down a row, moving everything under the pen) */
	$("nt-bar").after($("nt-penopt")); /* not inside the toolbar: see liftMenu() */
	function placePenopt() {
		var o = $("nt-penopt"), bar = $("nt-bar"); if (o.hidden) return;
		var pb = $("nt-pens").getBoundingClientRect(), r = bar.getBoundingClientRect(), vw = document.documentElement.clientWidth;
		o.style.top = (r.bottom + 3) + "px"; o.style.maxWidth = Math.max(160, Math.min(vw, r.right) - Math.max(0, r.left) - 10) + "px";
		var w = o.offsetWidth, left = Math.max(Math.max(6, r.left + 4), Math.min(Math.min(vw, r.right) - w - 6, pb.left));
		o.style.left = left + "px";
	}
	window.addEventListener("resize", placePenopt); window.addEventListener("scroll", placePenopt, { passive: true });
	$("nt-bar").addEventListener("scroll", function () { placePenopt(); root.querySelectorAll(".nt-dd > .nt-menu").forEach(function (m) { if (!m.hidden) fitMenu(m, m.parentNode.querySelector("button")); }); }, { passive: true });
	if (window.ResizeObserver) new ResizeObserver(placePenopt).observe($("nt-bar"));
	function setTool(t, pen) { if (tapErase && t !== "eraser") { clearTimeout(tapErase.t); tapErase = null; } autoPen = false; barrelPrev = lassoOnce = null; if (t === "lasso" && ui.tool !== "lasso") lassoPrev = { tool: /^(hand|eraser)$/.test(ui.tool) ? "pen" : ui.tool, pen: ui.pen }; if (pen != null) ui.pen = pen; ui.tool = t; if (t !== "lasso") { sel = null; paintSel(); } saveUi(); paintTools(); if (INK[t] && !(lastDev === "mouse" && devTool("mouse") === "type") && document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur(); }
	root.querySelector(".nt-tools").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return;
		if (b.dataset.tool === "eraser" && ui.tool === "eraser") { ui.popt = ui.popt === false; $("nt-o-popt").checked = ui.popt; saveUi(); paintTools(); } /* again = show / hide its size */
		else if (b.dataset.tool) setTool(b.dataset.tool);
		else if (b.dataset.pen != null) { var i = +b.dataset.pen; if (ui.tool === "pen" && ui.pen === i) { ui.popt = ui.popt === false; $("nt-o-popt").checked = ui.popt; saveUi(); paintTools(); return; } setTool("pen", i); }
		else if (b.id === "nt-addpen") { ui.pens.push({ c: "#1e6fd9", s: 2.2, k: "pen" }); var np = ui.pens[ui.pens.length - 1]; ui.pen = ui.pens.length - 1; sortPens(); setTool("pen", ui.pens.indexOf(np)); }
	});
	$("nt-penopt").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return; var p = curPen();
		if (b.id === "nt-pohide") { ui.popt = false; $("nt-o-popt").checked = false; saveUi(); paintTools(); toast("Colour strip hidden. Click the pen you are using to show it again."); return; }
		if (b.dataset.c) { p.c = b.dataset.c; } else if (b.id === "nt-pkind") { p.k = p.k === "hl" ? "pen" : "hl"; p.s = p.k === "hl" ? Math.max(p.s, 10) : Math.min(p.s, 4); sortPens(); } else if (b.id === "nt-pdel") { ui.pens.splice(ui.pen, 1); ui.pen = 0; }
		saveUi(); paintTools();
	});
	$("nt-penopt").addEventListener("input", function (e) { if (e.target.id === "nt-anyc") { curPen().c = e.target.value; saveUi(); var pb = root.querySelector(".nt-pen.is-on i"); if (pb) pb.style.background = e.target.value; } });
	$("nt-penopt").addEventListener("change", function (e) { if (e.target.id === "nt-anyc") paintTools(); });

	/* ---------- undo ---------- */
	var hist = [], redo = [], histCut = false;
	function snap() { if (!page) return; syncAllText(); hist.push(cur3()); if (hist.length > 100) { hist.shift(); histCut = true; } redo = []; histUi(); }
	function restore(e) { var o = JSON.parse(e.s); foreign.slice(e.f).forEach(function (x) { var r = N.mergePage(x.b, { blocks: o.b, ink: o.i, bg: o.bg, u: 0 }, x.t, true); o.b = r.blocks; o.i = r.ink; o.bg = r.bg; }); page.blocks = o.b; page.ink = o.i; page.bg = o.bg; sel = null; paintSel(); var st = scroll.scrollTop, sl = scroll.scrollLeft; renderPage(); scroll.scrollTop = st; scroll.scrollLeft = sl; touchPage(); }
	function cur3() { return { s: JSON.stringify({ b: page.blocks, i: page.ink, bg: page.bg }), f: foreign.length }; }
	/* the end of the list is shown: the button goes grey, and Ctrl+Z says so. A step that changes nothing (a text box was only clicked) is skipped */
	function histUi() { $("nt-undo").disabled = !hist.length; $("nt-redo").disabled = !redo.length; }
	function dropSnap() { hist.pop(); histUi(); }
	function backTo(from, to, none) {
		if (!page) return; syncAllText(); var c = cur3(), e; while ((e = from.pop()) && e.s === c.s && e.f === c.f) { /* no difference */ }
		if (!e) {   // every box records its state again on the next click; the one being typed in keeps the step it has
			var on = editing(); blocksEl.querySelectorAll(".nt-blk").forEach(function (x) { x.__snapped = 0; }); if (on && from === hist) { hist.push(c); on.closest(".nt-blk").__snapped = 1; }
			histUi(); toast(none); return;
		} to.push(c); var at = caretPath(); restore(e); histUi(); caretBack(at);
	}
	/* the page is drawn anew by a step back: the cursor goes back to its line, or the next letters typed would be tool keys */
	function caretPath() {
		var tx = editing(), r = tx && caretRange(); if (!r || !tx.contains(r.startContainer)) return null;
		var p = [], n = r.startContainer; for (; n !== tx; n = n.parentNode) p.unshift(Array.prototype.indexOf.call(n.parentNode.childNodes, n));
		return { id: tx.closest(".nt-blk").dataset.id, p: p, o: r.startOffset };
	}
	function caretBack(at) {
		var el = at && blockEl(at.id), tx = el && el.querySelector(".nt-tx"); if (!tx) return;
		var n = tx, whole = at.p.every(function (i) { var c = n.childNodes[Math.min(i, n.childNodes.length - 1)]; if (!c || /^(IMG|BR|HR)$/.test(c.nodeName)) return false; n = c; return true; });
		var st = scroll.scrollTop, sl = scroll.scrollLeft; el.__snapped = 1; tx.focus({ preventScroll: true });
		setCaret(n, whole ? Math.min(at.o, n.nodeType === 3 ? n.nodeValue.length : n.childNodes.length) : 0); scroll.scrollTop = st; scroll.scrollLeft = sl;
	}
	/* changes made to a text box by this script (Tab, picture size...) are unknown to the browser's own undo, which would take back older typing
	   instead. Each one leaves a mark: how the box looked right after it. While the box looks like that, the next step back is the page's */
	function ownStep(tx) { if (tx) (tx.__own = tx.__own || []).push(tx.innerHTML); }
	function ownUndo(tx) { var m = tx && tx.__own; if (!m || !m.length || m[m.length - 1] !== tx.innerHTML) return false; m.pop(); undo(); return true; }
	/* Ctrl+Z / Ctrl+Shift+Z, from the keyboard or a menu: the browser's own steps while there are any in this box, then the page's. The browser
	   also says "yes, there is more" for boxes that a redraw has replaced and then does nothing: that is noticed, and the page's step is taken */
	function stepBack(back) {
		var tx = editing(), c = back ? "undo" : "redo", a = document.activeElement; if (back && ownUndo(tx)) return;
		if (!tx && a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) { var on = false; try { on = document.queryCommandEnabled(c); } catch (e) { /* no */ } if (on) { document.execCommand(c); return; } }
		if (tx && tx.__typed) { var was = tx.innerHTML; try { document.execCommand(c); } catch (e) { /* no */ } if (tx.innerHTML !== was) return; }
		if (back) undo(); else redoIt();
	}
	function undo() { backTo(hist, redo, histCut ? "Nothing more to undo: the last 100 steps are kept. Older copies of this page are in Versions." : "Nothing more to undo. This is how the page was when you opened it here."); }
	function redoIt() { backTo(redo, hist, "Nothing more to redo. This is your newest version."); }
	histUi();
	$("nt-undo").onclick = undo; $("nt-redo").onclick = redoIt;

	/* ---------- pointer on the page ---------- */
	function toPage(e, r) { r = r || pg.getBoundingClientRect(); return { x: (e.clientX - r.left) / ui.z, y: (e.clientY - r.top) / ui.z }; }
	var live = null, laser = [], pointers = {}, penSeen = 0, penDown = 0, panning = null, spaceHand = false, barrelPrev = null, inkAt = 0;
	var cursorEl = $("nt-cursor");
	/* Pen tablets (Huion, Wacom, Surface): once a pen has been used here, the pen writes and the mouse / touchpad types, clicks and
	   selects, whatever tool is picked: no Esc needed to go between writing and typing. The picked pen / eraser / laser stays for
	   the pen. Lasso and Hand still work with the mouse. Off in the Options ("The mouse draws too") or before any pen is seen. */
	var lastDev = "";
	function mouseTypes() { return !!ui.haspen && !ui.mdraw; }
	function devTool(pt) { return pt === "mouse" && mouseTypes() && /^(pen|eraser|laser)$/.test(ui.tool) ? "type" : ui.tool; }
	function setDev(d) {
		if (d === "pen" && !ui.haspen) { ui.haspen = true; saveUi(); }
		lastDev = d; var m = d === "mouse" && devTool("mouse") === "type" && INK[ui.tool];
		if (root.classList.contains("nt-mtype") !== !!m) root.classList.toggle("nt-mtype", !!m);
	}
	function showCursor(e, drawing) {
		var isPen = e.pointerType === "pen";
		var et = devTool(e.pointerType);
		var want = et === "eraser" && ui.tool === "eraser" || (et === "pen" || et === "laser" || et === "eraser") && ((isPen && ui.cur) || (!isPen && e.pointerType === "mouse" && ui.mcur));
		var big = ui.mcur && e.pointerType === "mouse" && !INK[et];
		if (!want && !big) { if (!cursorEl.hidden) cursorEl.hidden = true; root.classList.remove("nt-hidecur"); return; }
		/* read the layout before writing any style: a read after a write makes the browser lay the page out again on every pen move */
		var sr = stageRect(), p = curPen(), w;
		if (big) { cursorEl.className = "nt-cursor is-big"; cursorEl.style.background = ""; }
		else {
			cursorEl.className = "nt-cursor";
			w = ui.tool === "eraser" ? Math.max(4, ui.es + 2) : ui.tool === "laser" ? 10 : Math.max(6, N.widthAt(p.s, drawing ? e.pressure : 0.5, ui.press) * ui.z);
			cursorEl.style.width = cursorEl.style.height = w + "px";
			cursorEl.style.background = ui.tool === "eraser" ? "rgba(255,255,255,0.6)" : ui.tool === "laser" ? "#ff2a2a" : pics.length && p.c === "auto" ? colorAt(p.c, (e.clientX - sr.left + scroll.scrollLeft) / ui.z, (e.clientY - sr.top + scroll.scrollTop) / ui.z) : inkColor(p.c);
		}
		cursorEl.style.left = (e.clientX - sr.left) + "px"; cursorEl.style.top = (e.clientY - sr.top) + "px"; cursorEl.hidden = false;
		root.classList.toggle("nt-hidecur", !big && want);
	}
	/* the stage only moves when the window is resized or the page scrolls, so its position is kept between pen moves */
	var stageR = null;
	function stageRect() { return stageR || (stageR = stage.getBoundingClientRect()); }
	window.addEventListener("resize", function () { stageR = null; }); window.addEventListener("scroll", function () { stageR = null; }, { passive: true });
	if (window.ResizeObserver) new ResizeObserver(function () { stageR = null; }).observe(stage);
	pg.addEventListener("pointermove", function (e) {
		if (live || panning) return;
		showCursor(e, false);
		if (ui.tool === "lasso" && sel) { var p = toPage(e), h = selHandle(p); pg.style.cursor = h ? h.cur : inSelBox(p) ? "move" : ""; }
		else if (pg.style.cursor) pg.style.cursor = "";
	});
	stage.addEventListener("pointerleave", function (e) { cursorEl.hidden = true; if (e.pointerType === "pen") root.classList.remove("nt-penhover"); });
	/* A pen that hovers over the page (Surface, Wacom...) turns the browser's own pen panning off before it touches: the
	   browser decides between "scroll" and "draw" when the pen comes down, using the page's touch-action at that moment, so
	   in Type mode the first stroke used to scroll the page or be cut off after a few millimetres (pointercancel).
	   Moving the mouse or touchpad again after the pen switched itself on goes back to Type, so clicks reach the text. */
	/* the tool before the lasso, however the lasso was picked. Once it has picked something, the next touch beside that goes back to that tool
	   (the same way as after the pen's button, barrelPrev). A toolbar lasso that picked nothing stays on for another try.
	   lassoOnce = the L key as a pen button sends it (down and up at once): good for one lasso, or a few seconds */
	var lassoPrev = null, lassoOnce = null;
	function once(back) { var o = lassoOnce = { tool: back.tool, pen: back.pen }; (function wait() { setTimeout(function () { if (lassoOnce !== o || barrelPrev) return; if (live) { wait(); return; } if (sel) { barrelPrev = o; return; } setTool(o.tool, o.pen); }, 4000); })(); }
	/* the tool to go back to: not an eraser or a lasso that is only on for as long as its button is held */
	function plainTool() {
		if (ui.tool === "eraser" && tapErase) return tapErase.back;
		if (ui.tool === "eraser" && holdKey && holdKey.back.tool !== "eraser") return holdKey.back;
		return ui.tool === "lasso" && (barrelPrev || lassoOnce) || { tool: ui.tool, pen: ui.pen };
	}
	function lassoUsed() { if (ui.tool === "lasso" && !barrelPrev) barrelPrev = lassoPrev || { tool: "pen", pen: ui.pen }; }
	var autoPen = false, penHoverT = 0;
	stage.addEventListener("pointermove", function (e) {
		if (e.pointerType !== lastDev && (e.pointerType === "pen" || e.pointerType === "mouse")) setDev(e.pointerType);
		if (e.pointerType === "pen") { penSeen = now(); if (!root.classList.contains("nt-penhover")) root.classList.add("nt-penhover"); clearTimeout(penHoverT); penHoverT = setTimeout(function () { if (!live) root.classList.remove("nt-penhover"); }, 2500); return; }
		if (e.pointerType === "mouse" && !mouseTypes() && !e.buttons && autoPen && !live && ui.tool === "pen" && Math.abs(e.movementX) + Math.abs(e.movementY) > 2) { autoPen = false; setTool("type"); }
	});
	stage.addEventListener("pointerdown", function (e) { if (e.pointerType === "touch" && root.classList.contains("nt-penhover") && now() - penSeen > 1500) root.classList.remove("nt-penhover"); }, true);
	function isEraserEnd(e) { return e.pointerType === "pen" && (e.button === 5 || (e.buttons & 32)); }
	/* palm rejection: while the pen is writing or hovering over the screen, touches are a hand resting on the glass. They used
	   to pan the page under the pen, and two of them (a palm and a finger or knuckle) started a pinch, which zoomed and dropped
	   the stroke being written. */
	/* Only while the pen is on the glass (and just after) are touches a palm: a pen merely hovering near the screen (in the hand
	   while a finger of the same hand scrolls, as on a Huion or Wacom pen display) used to block every finger, so nothing
	   scrolled or pinched. While the pen hovers, only big contacts (a palm, not a fingertip) are ignored. */
	function palm(e) { return (live && live.pen) || now() - penDown < 450 || !!(e && e.pointerType === "touch" && now() - penSeen < 600 && Math.max(e.width || 0, e.height || 0) >= 40); }
	/* right-click (the pen's side / barrel button, or the mouse's right button) dragged over the page = lasso, so the page's own menu is not wanted there */
	stage.addEventListener("contextmenu", function (e) { if (barrelPrev || now() - penSeen < 1500) { e.preventDefault(); return; }   /* a pen's side button is a right click: that is the lasso, also over a text */
		if (e.target.closest(".nt-blk, input, textarea, select, a, iframe, video, [contenteditable]")) return; if (e.target === pg || e.target === blocksEl || e.target.closest("#nt-page")) e.preventDefault(); });
	/* the pen writes: it never picks up a picture or selected words (the browser would drag them and cancel the stroke) */
	pg.addEventListener("dragstart", function (e) { if ((live && live.pen) || now() - penDown < 1500 && lastDev === "pen") e.preventDefault(); });
	pg.addEventListener("pointerdown", function (e) {
		if (!page) return;
		if (e.pointerType === "touch" && palm(e)) { e.preventDefault(); return; }
		if (e.target.closest(".nt-dt")) return;   /* the page's date / time editor */
		/* something is still going on whose end never arrived (the pen button was let go over another window, the pen's button came in the middle of
		   a line): it ends here. A line that had only just begun is the pen landing with its button pressed, no writing */
		if (live && e.pointerType !== "touch") {
			if (live.s && e.button === 2 && Math.max(N.strokeBox(live.s).w, N.strokeBox(live.s).h) * ui.z < 8 + live.s.s * ui.z) { live = null; drawLive(); }
			else endPointer({ pointerId: live.id, type: "pointercancel", pointerType: live.pen ? "pen" : "mouse", clientX: 1e6, clientY: 1e6 });
		}
		pointers[e.pointerId] = e;
		if (e.pointerType === "pen") { penSeen = penDown = now(); if (panning && panning.touch) panning = null; }
		if ((e.pointerType === "pen" || e.pointerType === "mouse") && e.pointerType !== lastDev) setDev(e.pointerType);
		var tool = spaceHand || e.button === 1 ? "hand" : devTool(e.pointerType);
		/* the pen's side (barrel) button held while the pen touches = lasso; the next plain pen touch outside the selection goes back to
		   the tool it had. A right-drag with the mouse on the page does the same. */
		var offSel = false;   // this touch only lets go of what the lasso picked, unless a line follows: a tap leaves no dot and no text box
		var barrel = !isEraserEnd(e) && ((e.pointerType === "pen" && (e.button === 2 || (e.buttons & 2))) || (e.pointerType === "mouse" && e.button === 2 && !e.target.closest(".nt-blk")));
		if (barrel) { if (ui.tool !== "lasso") { var bp = plainTool(); if (bp.tool === "hand") bp = { tool: "type", pen: bp.pen }; setTool("lasso"); barrelPrev = bp; } else lassoUsed(); tool = "lasso"; }
		else if (barrelPrev && ui.tool === "lasso" && (e.pointerType === "pen" || e.pointerType === "mouse") && e.button === 0) {
			var p0 = toPage(e);
			if (!(sel && (selHandle(p0) || inSelBox(p0)))) { var back = barrelPrev; offSel = !!sel; setTool(back.tool, back.pen); tool = devTool(e.pointerType);
				if (offSel && tool === "type" && e.pointerType === "mouse") { e.preventDefault(); return; } }
		}
		/* a pen touching the page in Type / Hand mode writes (like OneNote); Esc goes back to Type. Not on a box's bar, handles or buttons. */
		/* the text box being typed in is left to the pen too, so a tap there puts the cursor in the text; a picture in it is written on */
		var onPic = !!e.target.closest(".nt-tx img, img.nt-im");
		if (e.pointerType === "pen" && !barrel && !spaceHand && !INK[tool] && ui.autopen !== false && (onPic || !e.target.closest(".nt-bh, [data-h], button, a, iframe, video, input, select, textarea, label, [contenteditable]:focus, .nt-tx:focus-within"))) { setTool("pen", ui.pens[ui.pen] ? ui.pen : 0); tool = "pen"; autoPen = true; }
		if (isEraserEnd(e)) tool = "eraser";
		/* a box, the title or a video that still has the keyboard would swallow the pen button's key: let go of it */
		var ae = document.activeElement; if (e.pointerType === "pen" && INK[tool] && ae && ae !== document.body && root.contains(ae) && (ae.isContentEditable || /^(INPUT|TEXTAREA|SELECT|IFRAME)$/.test(ae.tagName))) { ae.blur(); if (ae.tagName === "IFRAME") window.focus(); }
		if (holdKey) holdKey.used = true;
		var touch = e.pointerType === "touch", touchNoDraw = touch && (!ui.finger || now() - penSeen < 3000);
		/* a finger moves the page: in the pen tools (unless "Draw with a finger"), and in Type mode while the pen is near the screen,
		   when the page has turned the browser's own finger scrolling off (so the pen writes instead of scrolling). A tap still types. */
		var hoverOff = touch && !INK[tool] && root.classList.contains("nt-penhover") && !e.target.closest(".nt-bh, [data-h], button, a, iframe, video, input, select, textarea, label, [contenteditable]:focus");
		if (tool === "hand" || (INK[tool] && touchNoDraw) || hoverOff) {
			if (Object.keys(pointers).length > 1 && panning) return;
			panning = { x: e.clientX, y: e.clientY, sl: scroll.scrollLeft, st: scroll.scrollTop, id: e.pointerId, touch: touch, tap: touch && tool === "type" && (e.target === pg || e.target === blocksEl) ? toPage(e) : null };
			try { pg.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
			e.preventDefault(); return;
		}
		if (!INK[tool]) {
			if (tool === "type" && e.target === pg || e.target === blocksEl) { typeDown = { x: e.clientX, y: e.clientY, p: toPage(e) }; }
			return;
		}
		if (e.button !== 0 && !isEraserEnd(e) && !barrel) return;
		e.preventDefault();
		try { pg.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
		var p = toPage(e), isPen = e.pointerType === "pen";
		if (tool === "lasso" && sel) { var hk = selHandle(p); if (hk) { snap(); if (hk.turn) $("nt-selbar").hidden = true; live = { tool: hk.turn ? "turn" : "scale", id: e.pointerId, pen: isPen, h: hk, p0: p, o: selOrig(), moved: false, rb: barrel }; return; } }
		if (tool === "lasso" && sel && inSelBox(p)) { snap(); live = { tool: "move", id: e.pointerId, pen: isPen, x: p.x, y: p.y, moved: false, rb: barrel }; return; }
		if (tool === "eraser") { snap(); live = { tool: "eraser", id: e.pointerId, pen: isPen, hit: 0 }; eraseAt(p); return; }
		if (tool === "lasso") { sel = null; paintSel(); live = { tool: "lasso", id: e.pointerId, pen: isPen || barrel, p: [p.x, p.y], rb: barrel }; return; }
		var pen = curPen(), pr0 = isPen ? Math.max(0.2, e.pressure || 0.5) : 0.5;
		live = { tool: tool, id: e.pointerId, pen: isPen, off: offSel, x0: e.clientX, y0: e.clientY, f: { x: p.x, y: p.y, pr: pr0 }, raw: null, s: { id: N.uid(), k: tool === "laser" ? "laser" : pen.k, c: tool === "laser" ? "#ff3030" : pen.c, s: tool === "laser" ? 4 : pen.s, p: [p.x, p.y, pr0] } };
		sizeCanvases(); drawLive(); showCursor(e, true);
	});
	pg.addEventListener("pointermove", function (e) {
		if (pinch && e.pointerType === "touch") return;
		if (panning && e.pointerId === panning.id) { scroll.scrollLeft = panning.sl - (e.clientX - panning.x); scroll.scrollTop = panning.st - (e.clientY - panning.y); return; }
		/* a Huion on a Mac sends the pen's side button as a mouse right-click, but the path drawn while it is held comes as pen moves
		   (another pointer, buttons = 2): those moves belong to the lasso the right-click started */
		/* ... and pen moves without the button after that: it was let go, though the right-click's own end did not come */
		if (live && live.rb && e.pointerId !== live.id && e.pointerType === "pen") { if (e.buttons & 2) live.rbOn = 1; else if (live.rbOn && ++live.rbOn > 3) { endPointer({ pointerId: live.id, type: "pointerup", pointerType: "mouse", clientX: 1e6, clientY: 1e6 }); return; } }
		if (!live || (e.pointerId !== live.id && !(live.rb && (e.buttons & 2)))) return;
		if (isEraserEnd(e) && (live.tool === "pen" || live.tool === "laser")) toErase();   /* the pen reports its eraser button only once it moves */
		var r = pg.getBoundingClientRect(); /* once per move, before anything is written */
		var evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e]; if (!evs.length) evs = [e];
		/* the eraser checks the whole path between two pen samples, so a quick swipe can't jump over a line */
		if (live.tool === "eraser") { eraseAlong(evs.map(function (ev) { return toPage(ev, r); })); showCursor(e, true); return; }
		if (live.tool === "scale") { scaleSel(live, toPage(e, r)); return; }
		if (live.tool === "turn") { turnDrag(live, toPage(e, r), e.shiftKey); return; }
		if (live.tool === "move") { var q = toPage(e, r), dx = q.x - live.x, dy = q.y - live.y; if (dx || dy) { N.moveItems(page, sel, dx, dy); page.ink.forEach(function (s) { if (sel.ink.indexOf(s.id) >= 0) s._b = null; }); sel.blocks.forEach(function (id) { var b = N.find(page.blocks, id), el = blockEl(id); if (b && el) placeBlock(el, b); }); live.x = q.x; live.y = q.y; live.moved = true; drawInkNow(); } return; }
		if (live.tool === "lasso") { evs.forEach(function (ev) { var q = toPage(ev, r); live.p.push(q.x, q.y); }); drawLive(); return; }
		evs.forEach(function (ev) { var q = toPage(ev, r); addPt(live, q.x, q.y, ev.pointerType === "pen" ? (ev.pressure || 0.5) : 0.5); });
		/* the drawn line runs on to the pen's real position (the filter is a little behind it), and a short way past it
		   to where the browser predicts the pen will be next. Only one predicted point, and only a short one: further
		   predictions overshoot on curves and corners and made the end of the line flick about. */
		var pts = live.s.p, lpr = pts[pts.length - 1], trail = inkTrail && live.tool === "pen" && live.s.k === "pen";
		live.pred = live.raw ? [live.raw[0], live.raw[1], lpr] : [];
		if (!trail && e.getPredictedEvents && live.raw) { var pe = e.getPredictedEvents(); if (pe.length) { var pq = toPage(pe[0], r); if (Math.hypot(pq.x - live.raw[0], pq.y - live.raw[1]) * ui.z < 8) live.pred.push(pq.x, pq.y, lpr); } }
		drawLive(); showCursor(e, true);
		if (trail) { try { inkTrail.updateInkTrailStartPoint(e, { color: colorAt(live.s.c, pts[pts.length - 3], pts[pts.length - 2]), diameter: Math.max(1, N.widthAt(live.s.s, lpr, ui.press) * ui.z) }); } catch (x) { /* ignore */ } }
	});
	/* Low-latency ink (Edge and Chrome on Windows): the page draws the line up to the pen's latest position, then hands
	   that point to the browser, which draws the last stretch to the pen tip itself, straight from the pen's newest input,
	   before the page can. That's how OneNote's ink keeps up with the pen. It replaces the predicted points. Not for the
	   highlighter or laser (see-through and glowing lines it can't draw), and not where the low-latency canvas is off. */
	var inkTrail = null;
	if (!noDesync && navigator.ink && navigator.ink.requestPresenter) navigator.ink.requestPresenter({ presentationArea: liveCv }).then(function (p) { inkTrail = p; }).catch(function () { /* ignore */ });
	/* The pen's position shakes a little, most of all when it moves slowly (wobbly lines, shaky letters). Each new point is
	   moved part of the way towards the pen: most of the way when it moves fast (so the line keeps up), less when it moves
	   slowly (so the shake is smoothed out). The pressure is eased too, so the line's width doesn't flicker. */
	function addPt(l, x, y, pr) {
		var f = l.f, d = Math.hypot(x - f.x, y - f.y) * ui.z;
		l.raw = [x, y];
		if (d < 0.2) return;
		var a = Math.min(1, 0.3 + d / 7);
		f.x += (x - f.x) * a; f.y += (y - f.y) * a; f.pr += (pr - f.pr) * 0.3;
		l.s.p.push(f.x, f.y, f.pr);
	}
	/* the line being written turns into erasing (and is taken away itself) */
	function toErase() { var id = live.id, pen = live.pen; live = null; drawLive(); snap(); live = { tool: "eraser", id: id, pen: pen, hit: 0 }; if (holdKey) holdKey.used = true; }
	function endPointer(e) {
		delete pointers[e.pointerId];
		if (e.pointerType === "pen") penDown = now();
		if (panning && e.pointerId === panning.id) { var pn = panning; panning = null; if (pn.tap && e.type === "pointerup" && Math.hypot(e.clientX - pn.x, e.clientY - pn.y) < 8 && ui.tool === "type") newTextAt(pn.tap); return; }
		if (typeDown && e.type === "pointerup") { var td = typeDown; typeDown = null; if (Math.hypot(e.clientX - td.x, e.clientY - td.y) < 6 && devTool(e.pointerType) === "type") newTextAt(td.p); return; }
		if (!live || e.pointerId !== live.id && !(live.rb && e.pointerType === "pen")) return;
		if (pinch && e.pointerType === "touch") { live = null; drawLive(); return; }
		var l = live; live = null;
		if (l.tool === "eraser") { if (tapErase) tapErase.arm(); if (!l.hit) dropSnap(); else touchPage(true); return; }
		if (l.tool === "move") { if (!l.moved) dropSnap(); else { lassoUsed(); touchPage(true); } placeSelbar(); return; }
		if (l.tool === "scale" || l.tool === "turn") { if (l.tool === "turn") drawInkNow(); if (!l.moved) dropSnap(); else { lassoUsed(); layout(); drawInkNow(); touchPage(true); } placeSelbar(); return; }
		if (l.tool === "lasso") { drawLive(); var pick = N.lassoPick(page, l.p, heights()); sel = pick.ink.length || pick.blocks.length ? pick : null; if (!barrelPrev && lassoOnce) barrelPrev = lassoOnce; if (sel) lassoUsed(); paintSel(); return; }
		if (l.off && Math.hypot(e.clientX - l.x0, e.clientY - l.y0) < 5 && N.strokeBox(l.s).w * ui.z < 14 + l.s.s * ui.z && N.strokeBox(l.s).h * ui.z < 14 + l.s.s * ui.z) { drawLive(); return; }
		if (l.tool === "laser") { l.s.t = now(); laser.push(l.s); drawLive(); fadeLaser(); return; }
		snap();
		var s = l.s;
		/* the line ends where the pen left the glass, not where the smoothing filter had got to */
		if (l.raw && Math.hypot(l.raw[0] - l.f.x, l.raw[1] - l.f.y) * ui.z > 0.3) s.p.push(l.raw[0], l.raw[1], l.f.pr);
		s.p = N.round(N.thin(s.p, 0.6 / ui.z));
		/* the finished stroke goes onto the page canvas first, and the live canvas (drawn straight to the screen, "desynchronized")
		   is only cleared two frames later, once the page canvas is on screen: clearing it at once made the stroke blink off and on */
		inkAt = now(); page.ink.push(s); if (s.k !== "hl" && band.ok && band.z === ui.z && band.d === dpr) { bctx.setTransform(dpr * ui.z, 0, 0, dpr * ui.z, -band.x * dpr, -band.y * dpr); strokeOn(bctx, s); blitInk(); } else drawInkNow(); live = { tool: "done", s: s, pred: null, id: -1 }; drawLive(); live = null;
		requestAnimationFrame(function () { requestAnimationFrame(function () { if (!live || !live.s) drawLive(); }); });   /* also when erasing has begun: the line stayed visible until the next one was written */
		touchPage(true);
	}
	var typeDown = null;
	pg.addEventListener("pointerup", endPointer); pg.addEventListener("pointercancel", endPointer);
	var liveDirty = false;
	function clearLive() { if (!liveDirty) return; liveDirty = false; lctx.setTransform(1, 0, 0, 1, 0, 0); lctx.clearRect(0, 0, liveCv.width, liveCv.height); }
	/* the finished part of the pen line being written, so each pen move draws only its newest end (redrawing every segment
	   of a long line on every move made the pen lag behind and stutter) */
	var lcache = { cv: document.createElement("canvas"), n: 1, key: "" }, lcx = lcache.cv.getContext("2d");
	function liveStroke() {
		var s = live.s, all = s.p, m = all.length / 3, c = lcache;
		if (m < 3) { view(lctx); strokeOn(lctx, s, null, live.pred); return; }
		var key = [s.id, scroll.scrollLeft, scroll.scrollTop, ui.z, dpr, liveCv.width, liveCv.height].join();
		if (c.key !== key) {
			c.key = key; c.n = 1;
			if (c.cv.width !== liveCv.width || c.cv.height !== liveCv.height) { c.cv.width = liveCv.width; c.cv.height = liveCv.height; }
			else { lcx.setTransform(1, 0, 0, 1, 0, 0); lcx.clearRect(0, 0, c.cv.width, c.cv.height); }
		}
		if (m - 1 > c.n) { view(lcx); segsOn(lcx, s, all, c.n, m - 1); c.n = m - 1; }
		lctx.drawImage(c.cv, 0, 0);
		view(lctx); lctx.save();
		var ext = live.pred && live.pred.length ? all.concat(live.pred) : all;
		segsOn(lctx, s, ext, c.n, ext.length / 3);
		lctx.restore();
	}
	function drawLive() {
		liveDirty = true;
		var writing = live && live.s && live.tool === "pen" && live.s.k === "pen";
		if (!writing) sizeCanvases(); /* sizes are checked when the stroke starts, not on every pen move */
		lctx.setTransform(1, 0, 0, 1, 0, 0); lctx.clearRect(0, 0, liveCv.width, liveCv.height);
		if (writing) liveStroke();
		view(lctx);
		if (live && live.s && !writing) strokeOn(lctx, live.s, null, live.pred);
		if (live && live.tool === "lasso" && live.p.length > 2) { lctx.save(); lctx.setLineDash([6 / ui.z, 5 / ui.z]); lctx.strokeStyle = "#6d3fc4"; lctx.lineWidth = 1.5 / ui.z; lctx.beginPath(); lctx.moveTo(live.p[0], live.p[1]); for (var i = 2; i < live.p.length; i += 2) lctx.lineTo(live.p[i], live.p[i + 1]); lctx.stroke(); lctx.restore(); }
		var t = now();
		laser.forEach(function (s) { var a = s.t ? N.laserAlpha(t - s.t, laserSecs() * 1000) : 1; if (a <= 0) return; lctx.save(); lctx.globalAlpha = Math.min(1, a); strokeOn(lctx, s); lctx.restore(); });
	}
	function fadeLaser() { if (fadeLaser.on) return; fadeLaser.on = 1; (function tick() { var t = now(); laser = laser.filter(function (s) { return t - s.t < laserSecs() * 1000; }); drawLive(); if (laser.length) { if (laser.some(function (s) { return N.laserAlpha(t - s.t, laserSecs() * 1000) < 1; })) requestAnimationFrame(tick); else setTimeout(tick, 60); } else fadeLaser.on = 0; })(); }
	function eraseAt(p) { eraseAlong([p]); }
	/* the strokes near the way of the eraser are looked for once per move, and only the part of the page where one went is drawn again: on a full
	   page every step used to look at each stroke and draw them all, so what was erased could be seen seconds later */
	function eraseAlong(pts) {
		var rad = ui.es / 2 / ui.z, from = live.lp || pts[0], x0 = from.x, y0 = from.y, x1 = x0, y1 = y0;
		pts.forEach(function (q) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); });
		var near = page.ink.filter(function (s) { var b = s._b || (s._b = N.strokeBox(s)); return b.x <= x1 + rad && b.y <= y1 + rad && b.x + b.w >= x0 - rad && b.y + b.h >= y0 - rad; }), gone = [];
		function at(x, y) { if (!near.length) return; var hits = N.eraseHits(near, x, y, rad); if (hits.length) near = near.filter(function (s) { if (hits.indexOf(s.id) < 0) return true; gone.push(s); return false; }); }
		pts.forEach(function (q) {
			var lp = live.lp || q, d = Math.hypot(q.x - lp.x, q.y - lp.y), st = Math.max(1.5, Math.min(40, ui.es * 0.375)) / ui.z, n = Math.min(ui.es < 16 ? 120 : 40, Math.ceil(d / st));
			for (var k = 1; k <= n; k++) at(lp.x + (q.x - lp.x) * k / n, lp.y + (q.y - lp.y) * k / n); if (!n) at(q.x, q.y); live.lp = q;
		});
		if (!gone.length) return;
		page.ink = page.ink.filter(function (s) { return gone.indexOf(s) < 0; }); live.hit += gone.length;
		if (!band.ok || band.z !== ui.z || band.d !== dpr) { drawInkNow(); return; }
		gone.forEach(function (s) { bandPart(s._b, 2 + s.s); }); blitInk();
	}


	/* ---------- lasso selection ---------- */
	var sel = null;
	function selBox() {
		if (!sel) return null; var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, h = heights();
		page.ink.forEach(function (s) { if (sel.ink.indexOf(s.id) >= 0) { var b = N.strokeBox(s); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); } });
		page.blocks.forEach(function (b) { if (sel.blocks.indexOf(b.id) >= 0) { var r = N.blockBox(b, h[b.id] || 40); x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); } });
		return isFinite(x0) ? { x: x0 - 6, y: y0 - 6, w: x1 - x0 + 12, h: y1 - y0 + 12 } : null;
	}
	function inSelBox(p) { var b = selBox(); return b && p.x >= b.x && p.y >= b.y && p.x <= b.x + b.w && p.y <= b.y + b.h; }
	/* resizing: a square on each corner of the selection box. Dragging one scales everything selected (the writing, its
	   line width, and boxes) about the opposite corner, keeping the shape. */
	function selCorners(b) { return [[b.x, b.y, b.x + b.w, b.y + b.h, "nwse-resize"], [b.x + b.w, b.y, b.x, b.y + b.h, "nesw-resize"], [b.x, b.y + b.h, b.x + b.w, b.y, "nesw-resize"], [b.x + b.w, b.y + b.h, b.x, b.y, "nwse-resize"]]; }
	function selHandle(p) {
		var b = selBox(); if (!b) return null; var r = 14 / ui.z, best = null, bd = Infinity;
		selCorners(b).forEach(function (c) { var d = Math.hypot(p.x - c[0], p.y - c[1]); if (d <= r && d < bd) { bd = d; best = { cx: c[0], cy: c[1], ax: c[2], ay: c[3], cur: c[4] }; } });
		var t = turnAt(b); if (!best && Math.hypot(p.x - t.x, p.y - t.y) <= 18 / ui.z) best = { turn: true, cx: b.x + b.w / 2, cy: b.y + b.h / 2, box: b, cur: "grab" };
		return best;
	}
	/* turning: the round handle under the box, or the quarter-turn buttons. Everything selected goes about the middle of the box */
	function turnAt(b) { return { x: b.x + b.w / 2, y: b.y + b.h + 26 / ui.z }; }
	function turnSel(o, cx, cy, deg) {
		page.ink.forEach(function (s) { var q = o.ink[s.id]; if (q) { s.p = N.turnPts(q.p, cx, cy, deg); s._b = null; } });
		page.blocks.forEach(function (b) {
			var q = o.blocks[b.id]; if (!q) return; var m = N.turnPts([q.x + q.w / 2, q.y + q.bh / 2, 0], cx, cy, deg); b.x = Math.round(m[0] - q.w / 2); b.y = Math.round(m[1] - q.bh / 2);
			b.r = N.turnSnap((q.r || 0) + deg, 1); if (!b.r) delete b.r; var el = blockEl(b.id); if (el) placeBlock(el, b);
		});
	}
	function turnDrag(l, q, shift) {
		if (!l.go && Math.hypot(q.x - l.p0.x, q.y - l.p0.y) < 3 / ui.z) return; l.go = true;   /* a tap on the handle turns nothing */
		/* counted from where the handle was taken, so it does not jump when it was not taken in its middle */
		var h = l.h, at = function (t) { return Math.atan2(t.y - h.cy, t.x - h.cx); }, d = N.turnSnap((at(q) - at(l.p0)) * 180 / Math.PI, shift ? 15 : 1); if (d === (l.deg || 0)) return;
		l.deg = d; l.moved = d !== 0; turnSel(l.o, h.cx, h.cy, d); drawInkNow();
	}
	function turnBy(deg) { var b = sel && selBox(); if (!b) return; lassoUsed(); snap(); turnSel(selOrig(), b.x + b.w / 2, b.y + b.h / 2, deg); layout(); drawInkNow(); placeSelbar(); touchPage(true); }
	function selOrig() {
		var hs = heights();
		var o = { ink: {}, blocks: {} };
		page.ink.forEach(function (s) { if (sel.ink.indexOf(s.id) >= 0) o.ink[s.id] = { p: s.p.slice(), s: s.s }; });
		page.blocks.forEach(function (b) { if (sel.blocks.indexOf(b.id) >= 0) o.blocks[b.id] = { x: b.x, y: b.y, w: b.w, h: b.h, fs: b.fs, r: b.r, bh: hs[b.id] || 40 }; });
		return o;
	}
	function scaleSel(l, q) {
		var h = l.h, vx = h.cx - h.ax, vy = h.cy - h.ay, d0 = Math.hypot(vx, vy) || 1;
		var k = Math.max(0.05, Math.min(20, ((q.x - h.ax) * vx + (q.y - h.ay) * vy) / (d0 * d0)));
		if (Math.abs(k - (l.k || 1)) < 0.002) return; l.k = k; l.moved = k !== 1;
		page.ink.forEach(function (s) {
			var o = l.o.ink[s.id]; if (!o) return;
			for (var i = 0; i < o.p.length; i += 3) { s.p[i] = h.ax + (o.p[i] - h.ax) * k; s.p[i + 1] = h.ay + (o.p[i + 1] - h.ay) * k; }
			s.s = Math.max(0.3, Math.min(80, Math.round(o.s * k * 100) / 100)); s._b = null;
		});
		page.blocks.forEach(function (b) {
			var o = l.o.blocks[b.id]; if (!o) return;
			b.x = Math.round(h.ax + (o.x - h.ax) * k); b.y = Math.round(h.ay + (o.y - h.ay) * k); b.w = Math.max(20, Math.round(o.w * k));
			if (o.h) b.h = Math.max(20, Math.round(o.h * k));
			var el = blockEl(b.id); if (!el) return;
			if (b.t === "text") { b.fs = Math.max(6, Math.min(200, Math.round((o.fs || 16) * k * 10) / 10)); var tx = el.querySelector(".nt-tx"); if (tx) tx.style.fontSize = b.fs + "px"; }
			placeBlock(el, b);
		});
		drawInkNow(); placeSelbar();
	}
	function paintSelBox() {
		var tl = live && live.tool === "turn" ? live : null, b = tl ? tl.h.box : selBox(); if (!b) return; ictx.save(); ictx.strokeStyle = "#6d3fc4"; ictx.lineWidth = 1.5 / ui.z;
		if (tl) { ictx.translate(tl.h.cx, tl.h.cy); ictx.rotate((tl.deg || 0) * Math.PI / 180); ictx.translate(-tl.h.cx, -tl.h.cy); }
		var t = turnAt(b), tr = 9 / ui.z; ictx.beginPath(); ictx.moveTo(t.x, b.y + b.h); ictx.lineTo(t.x, t.y - tr); ictx.stroke();
		ictx.beginPath(); ictx.arc(t.x, t.y, tr, 0, 7); ictx.fillStyle = "#6d3fc4"; ictx.fill();
		ictx.save(); ictx.strokeStyle = ictx.fillStyle = "#ffffff"; ictx.beginPath(); ictx.arc(t.x, t.y, tr * 0.5, -0.6, 4.1); ictx.stroke(); ictx.translate(t.x + tr * 0.5 * Math.cos(-0.6), t.y + tr * 0.5 * Math.sin(-0.6)); ictx.beginPath(); ictx.moveTo(-tr * 0.42, 0); ictx.lineTo(tr * 0.3, -tr * 0.42); ictx.lineTo(tr * 0.3, tr * 0.3); ictx.fill(); ictx.restore();
		ictx.setLineDash([5 / ui.z, 4 / ui.z]); ictx.strokeRect(b.x, b.y, b.w, b.h);
		if (tl) {   /* the angle, upright, in the middle */
			ictx.restore(); ictx.save(); var w = (tl.deg || 0) + "°"; ictx.font = "700 " + 15 / ui.z + "px system-ui, sans-serif"; ictx.textAlign = "center"; ictx.textBaseline = "middle"; var tw = ictx.measureText(w).width + 14 / ui.z, th = 24 / ui.z;
			ictx.fillStyle = "#6d3fc4"; ictx.fillRect(tl.h.cx - tw / 2, tl.h.cy - th / 2, tw, th); ictx.fillStyle = "#ffffff"; ictx.fillText(w, tl.h.cx, tl.h.cy); ictx.restore(); return;
		}
		var hs = 11 / ui.z; ictx.setLineDash([]); ictx.fillStyle = "#ffffff";
		selCorners(b).forEach(function (c) { ictx.fillRect(c[0] - hs / 2, c[1] - hs / 2, hs, hs); ictx.strokeRect(c[0] - hs / 2, c[1] - hs / 2, hs, hs); });
		ictx.restore();
	}
	function paintSel() {
		blocksEl.querySelectorAll(".nt-blk.is-sel").forEach(function (el) { el.classList.remove("is-sel"); });
		if (sel) sel.blocks.forEach(function (id) { var el = blockEl(id); if (el) el.classList.add("is-sel"); });
		$("nt-selbar").hidden = !sel; placeSelbar(); drawInk();
	}
	function placeSelbar() { var b = sel && selBox(), bar = $("nt-selbar"); if (!b) { bar.hidden = true; return; } bar.hidden = false; bar.style.left = Math.max(4, b.x * ui.z - scroll.scrollLeft) + "px"; bar.style.top = Math.max(4, b.y * ui.z - scroll.scrollTop - 40) + "px"; }
	function delSel() { if (!sel) return; snap(); page.ink = page.ink.filter(function (s) { return sel.ink.indexOf(s.id) < 0; }); sel.blocks.forEach(function (id) { removeBlock(id, true); }); sel = null; paintSel(); drawInkNow(); touchPage(true); }
	var clip = null;
	function copySel() { if (!sel) return; syncAllText(); clip = { ink: page.ink.filter(function (s) { return sel.ink.indexOf(s.id) >= 0; }), blocks: page.blocks.filter(function (b) { return sel.blocks.indexOf(b.id) >= 0; }) }; clip = JSON.parse(JSON.stringify(clip)); toast("Copied. " + N.keyText("Ctrl+V", keyMode()) + " pastes it."); }
	function pasteClip(dx) {
		if (!clip || !page) return false; snap(); var c = JSON.parse(JSON.stringify(clip)), ns = { ink: [], blocks: [] };
		c.ink.forEach(function (s) { s.id = N.uid(); for (var i = 0; i < s.p.length; i += 3) { s.p[i] += dx; s.p[i + 1] += dx; } page.ink.push(s); ns.ink.push(s.id); });
		c.blocks.forEach(function (b) { b.id = N.uid(); b.x += dx; b.y += dx; page.blocks.push(b); mountBlock(b); ns.blocks.push(b.id); });
		var bp = barrelPrev; setTool("lasso"); if (bp) barrelPrev = bp; else lassoUsed(); sel = ns; paintSel(); drawInkNow(); layout(); touchPage(true); return true;
	}
	$("nt-selbar").addEventListener("click", function (e) { var b = e.target.closest("[data-sel]"); if (!b) return; if (b.dataset.sel === "del") delSel(); else if (b.dataset.sel === "left" || b.dataset.sel === "right") turnBy(b.dataset.sel === "left" ? -90 : 90); else if (b.dataset.sel === "copy") copySel(); else if (b.dataset.sel === "dup") { copySel(); pasteClip(30); } });

	/* ---------- blocks ---------- */
	/* pasted text keeps only formatting that means something: the source page's ordinary text colour (GitHub's #1f2328, Word's black),
	   white backgrounds and body-size fonts are dropped, so pasted words look like the words you type next to them (and stay readable in
	   dark mode). Sizes / fonts picked in Notes carry data-fs / data-ff and are kept. */
	var colCv = null;
	function rgbOf(v) {
		if (!colCv) colCv = document.createElement("canvas").getContext("2d");
		colCv.fillStyle = "#010203"; colCv.fillStyle = v; var f = colCv.fillStyle; if (f === "#010203" && !/010203/.test(v)) return null;
		var m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(f); if (m) return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16), 1];
		m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(f); return m ? [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]] : null;
	}
	function pxOf(v) {
		var m = /^([\d.]+)(px|pt|em|rem|%)?$/i.exec(String(v).trim()); if (!m) return ({ medium: 16, small: 13, large: 18, "x-small": 10, "x-large": 24, "xx-large": 32, "xx-small": 9, "xxx-large": 48 })[String(v).trim().toLowerCase()] || null;
		var n = +m[1], u = (m[2] || "px").toLowerCase(); return u === "pt" ? n * 4 / 3 : u === "em" || u === "rem" ? n * 16 : u === "%" ? n * 0.16 : n;
	}
	function keepStyle(k, v, own) {
		v = String(v).trim().toLowerCase();
		if (/^(inherit|initial|unset|normal|none|400|transparent)$/.test(v) && k !== "text-align") return false;
		if (k === "font-family") return !!(own && own.ff);
		if (k === "font-size") { if (own && own.fs) return true; var px = pxOf(v); return !(px && px >= 12.5 && px <= 19.5); }
		if (k === "color" || k === "background-color") {
			var c = rgbOf(v); if (!c) return true; if (c[3] < 0.1) return false;
			var mx = Math.max(c[0], c[1], c[2]), mn = Math.min(c[0], c[1], c[2]), grey = mx - mn <= 40;
			if (k === "color") return !(grey && (mx < 115 || mn > 215));
			return !(grey && (mn > 225 || mx < 70));
		}
		return true;
	}
	/* the same clean-up for text already in a note (pasted before this existed) */
	function cleanStyles(tx) {
		var changed = false, on = document.activeElement === tx;   // being typed in: only the colours go, the tags stay, so the cursor does not move
		/* Chrome writes <font color="#333333"> by itself when lines are joined or a blank line is started: an ordinary text colour of one look
		   that can't be read in the other. A real colour becomes a normal style */
		tx.querySelectorAll("font[color]").forEach(function (el) {
			var v = el.getAttribute("color"); el.removeAttribute("color"); changed = true; if (keepStyle("color", v, null)) el.style.color = v;
			if (!on && !el.attributes.length) { while (el.firstChild) el.parentNode.insertBefore(el.firstChild, el); el.remove(); }
		});
		tx.querySelectorAll("[style]").forEach(function (el) {
			var own = { fs: el.getAttribute("data-fs"), ff: el.getAttribute("data-ff") || (el.style.fontFamily ? 1 : null) };
			["color", "background-color", "font-size"].forEach(function (k) { var v = el.style.getPropertyValue(k); if (v && !keepStyle(k, v, own)) { el.style.removeProperty(k); changed = true; } });
			if (!el.getAttribute("style")) { el.removeAttribute("style"); if (!on && el.tagName === "SPAN" && !el.attributes.length) { while (el.firstChild) el.parentNode.insertBefore(el.firstChild, el); el.remove(); } }
		});
		return changed;
	}
	function sanitize(html) {
		var doc = new DOMParser().parseFromString("<div>" + html + "</div>", "text/html"), out = document.createElement("div");
		var OK = { B: 1, STRONG: 1, I: 1, EM: 1, U: 1, S: 1, STRIKE: 1, A: 1, UL: 1, OL: 1, LI: 1, P: 1, DIV: 1, BR: 1, H1: 1, H2: 1, H3: 1, H4: 1, SPAN: 1, FONT: 1, SUB: 1, SUP: 1, CODE: 1, PRE: 1, BLOCKQUOTE: 1, TABLE: 1, TBODY: 1, THEAD: 1, TR: 1, TD: 1, TH: 1, IMG: 1, HR: 1 };
		var STY = /^(color|background-color|font-weight|font-style|text-decoration|text-decoration-line|font-size|font-family|text-align|margin-left)$/;
		function walk(src, dst) {
			src.childNodes.forEach(function (n) {
				if (n.nodeType === 3) { dst.appendChild(document.createTextNode(n.nodeValue)); return; }
				if (n.nodeType !== 1) return;
				var tag = n.tagName;
				if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TITLE|META|LINK|SVG|MATH|NOSCRIPT|TEMPLATE|BUTTON|INPUT|SELECT|TEXTAREA|FORM)$/.test(tag)) return;
				if (tag === "SPAN" && n.getAttribute("data-tex")) { var eq = document.createElement("span"); eq.className = "nt-eq"; eq.setAttribute("contenteditable", "false"); eq.setAttribute("data-tex", n.getAttribute("data-tex").slice(0, 5000)); eq.textContent = eq.getAttribute("data-tex"); dst.appendChild(eq); return; }
				if (!OK[tag]) { walk(n, dst); return; }
				var el = document.createElement(tag === "FONT" ? "span" : tag === "STRIKE" ? "s" : tag.toLowerCase());
				if (tag === "A") { var h = n.getAttribute("href") || ""; if (/^#[\w-]{1,80}$/.test(h)) el.setAttribute("href", h); else if (/^(https?:|mailto:)/i.test(h)) { el.setAttribute("href", h); el.setAttribute("target", "_blank"); el.setAttribute("rel", "noopener"); } }
				if (tag === "IMG") { var s = n.getAttribute("src") || ""; if (!/^(data:image\/|blob:|https:)/i.test(s)) return; el.setAttribute("src", s); ["data-key", "data-okey", "data-ekey"].forEach(function (a) { var k = n.getAttribute(a); if (k) el.setAttribute(a, k); }); if (n.getAttribute("width")) el.setAttribute("width", n.getAttribute("width")); }
				var nid = n.getAttribute("id"); if (nid && /^t-[\w-]{1,80}$/.test(nid)) el.setAttribute("id", nid);
				if (tag === "FONT" && n.getAttribute("color")) el.style.color = n.getAttribute("color");
				if ((tag === "TD" || tag === "TH") && n.getAttribute("colspan")) el.setAttribute("colspan", n.getAttribute("colspan"));
				var own = { fs: n.getAttribute("data-fs"), ff: n.getAttribute("data-ff") };
				if (own.fs) el.setAttribute("data-fs", "1"); if (own.ff) el.setAttribute("data-ff", "1");
				var st = n.getAttribute("style"); if (st) st.split(";").forEach(function (d) { var i = d.indexOf(":"); if (i < 0) return; var k = d.slice(0, i).trim().toLowerCase(), v = d.slice(i + 1).trim(); if (STY.test(k) && !/url\(|expression/i.test(v) && keepStyle(k, v, own)) el.style.setProperty(k, v); });
				walk(n, el); dst.appendChild(el);
			});
		}
		walk(doc.body.firstChild || doc.body, out);
		return out.innerHTML;
	}
	function textBlock(id) { return N.find(page.blocks, id); }
	function syncText(el) { var b = page && textBlock(el.dataset.id), tx = el.querySelector(".nt-tx"), h = tx && N.cleanHtml(tx.innerHTML); if (b && tx && b.html !== h) { b.html = h; return true; } return false; }
	function syncAllText() { if (!page) return; var any = false; blocksEl.querySelectorAll(".nt-t-text").forEach(function (el) { if (syncText(el)) any = true; }); if (any) { page.u = Math.max(now(), page.u + 1); var m = N.find(L.pages, page.id); if (m) { m.u = page.u; dirtyLib = true; } } }
	function newTextAt(p) {
		snap(); var x = Math.max(4, p.x - 6), room = (scroll.scrollLeft + scroll.clientWidth) / ui.z - x - 24, b = { id: N.uid(), t: "text", x: x, y: Math.max(4, p.y - 12), w: Math.round(Math.max(220, Math.min(600, room))), html: "" };
		page.blocks.push(b); var el = mountBlock(b); var tx = el.querySelector(".nt-tx"); tx.focus(); return el;
	}
	function addBlock(b, focus) { snap(); b.id = b.id || N.uid(); page.blocks.push(b); var el = mountBlock(b); layout(); touchPage(true); if (focus) el.scrollIntoView({ block: "nearest", inline: "nearest" }); return el; }
	function removeBlock(id, noSnap) { if (!noSnap) snap(); page.blocks = page.blocks.filter(function (b) { return b.id !== id; }); var el = blockEl(id); if (el) el.remove(); if (!noSnap) touchPage(true); }
	/* the spot for a new box: under the last thing touched, else the top-left of what is on screen */
	var lastSpot = null;
	function spot(w) {
		if (lastSpot) { var s = lastSpot; lastSpot = { x: s.x, y: s.y + 40 }; return s; }
		/* below whatever starts in the visible part of the page, so nothing lands on top of existing notes */
		var x = scroll.scrollLeft / ui.z + 48, top = Math.max(110, scroll.scrollTop / ui.z + 60), bot = scroll.scrollTop / ui.z + stage.clientHeight / ui.z, y = top, h = heights();
		if (page) {
			page.blocks.forEach(function (b) { if (b.y < bot && b.y + (h[b.id] || b.h || 40) > top - 40) y = Math.max(y, b.y + (h[b.id] || b.h || 40) + 16); });
			page.ink.forEach(function (k) { var r = N.strokeBox(k); if (r.y < bot && r.y + r.h > top - 40 && r.x < x + 700) y = Math.max(y, r.y + r.h + 16); });
		}
		return { x: x, y: Math.round(y), w: w };
	}
	blocksEl.addEventListener("focusin", function (e) { var el = e.target.closest(".nt-blk"); if (el) { el.classList.add("is-focus"); if (el.querySelector(".nt-tx") === e.target && !el.__snapped) { el.__snapped = 1; snap(); } } });
	blocksEl.addEventListener("focusout", function (e) {
		if (redrawing) return;
		var el = e.target.closest(".nt-blk"); if (!el) return; el.classList.remove("is-focus"); el.__snapped = 0;
		var tx = el.querySelector(".nt-tx"); if (!tx) return;
		var spot = txSpot && txSpot.tx === tx ? rangeSpot(txSpot.r, tx) : null;
		stripZw(tx); cleanStyles(tx); linkify(tx); tx.querySelectorAll("a[data-al]").forEach(trimLink); if (spot) spotRange(spot);
		if (!tx.textContent.trim() && !tx.querySelector("img,hr,table")) { var id = el.dataset.id; setTimeout(function gone() { if (SY && SY.busy()) { setTimeout(gone, 400); return; }   /* searching a symbol for this box */
			if (document.activeElement !== tx && el.isConnected && !tx.textContent.trim() && !tx.querySelector("img,hr,table")) { page.blocks = page.blocks.filter(function (b) { return b.id !== id; }); el.remove(); dropSnap(); touchPage(true); } }, 150); return; }
		if (syncText(el)) touchPage(true);
	});
	/* typing "- ", "* " or "1. " at the start of a line makes a bulleted / numbered list (also "- words" + Enter);
	   Tab / Shift+Tab move a list item in / out; Enter on an empty item ends the list (the browser does that). */
	var SY = null;
	/* leaving a box tidies it (typed addresses become links, empty spans go), and a range kept for a window that is open meanwhile then jumps to the
	   start of the line. So its two ends are kept as "this line, after so many letters"; spotRange puts the range right again, if it moved */
	function rangeSpot(rg, tx) {
		function at(n, o) {
			var b = n.nodeType === 1 ? n : n.parentNode; while (b !== tx && !BLOCKS.test(b.nodeName)) b = b.parentNode;
			var r = document.createRange(); r.selectNodeContents(b); r.setEnd(n, o); return { b: b, n: r.toString().replace(/\u200B/g, "").length };
		}
		return { r: rg, tx: tx, at: at, a: at(rg.startContainer, rg.startOffset), z: at(rg.endContainer, rg.endOffset) };
	}
	function spotRange(k) {
		var rg = k.r; if (!k.tx.isConnected) return rg;
		function find(p, first) {
			var w = document.createTreeWalker(p.b, NodeFilter.SHOW_TEXT), n, left = p.n, last = null;
			while ((n = w.nextNode())) { last = n; if (left < n.nodeValue.length || !first && left === n.nodeValue.length) return [n, left]; left -= n.nodeValue.length; }
			return last ? [last, last.nodeValue.length] : [p.b, 0];
		}
		function moved(n, o, p) { if (!k.tx.contains(n)) return true; var q = k.at(n, o); return q.b !== p.b || q.n !== p.n; }
		var one = rg.collapsed && k.a.b === k.z.b && k.a.n === k.z.n, ms = moved(rg.startContainer, rg.startOffset, k.a), me = moved(rg.endContainer, rg.endOffset, k.z);
		if (!ms && !me || !k.tx.contains(k.a.b) || !k.tx.contains(k.z.b)) return rg;
		var e = find(k.z, false), b = one ? e : find(k.a, true); rg.setStart(b[0], b[1]); rg.setEnd(e[0], e[1]); return rg;
	}
	function caretRange() { var sl = getSelection(); return sl.rangeCount ? sl.getRangeAt(0) : null; }
	function inList(node, tx) { for (var n = node; n && n !== tx; n = n.parentNode) if (n.nodeName === "LI") return n; return null; }
	var BLOCKS = /^(DIV|P|LI|H1|H2|H3|H4|PRE|BLOCKQUOTE|UL|OL|TD|TH)$/;
	/* the text of the line from its start to the caret, and the point where the line starts */
	function lineStart(tx, r) {
		var node = r.startContainer, off = r.startOffset, txt = "";
		if (node.nodeType === 1) { if (off > 0 && node.childNodes[off - 1]) { node = node.childNodes[off - 1]; off = node.nodeType === 3 ? node.nodeValue.length : 0; if (node.nodeType !== 3) return null; } else return { text: "", node: r.startContainer, off: 0 }; }
		txt = node.nodeValue.slice(0, off); var sNode = node, sOff = 0;
		for (var n = node; ;) {
			var prev = n.previousSibling;
			while (!prev && n.parentNode && n.parentNode !== tx && !BLOCKS.test(n.parentNode.nodeName)) { n = n.parentNode; prev = n.previousSibling; }
			if (!prev || prev.nodeName === "BR" || (prev.nodeType === 1 && BLOCKS.test(prev.nodeName))) break;
			txt = (prev.textContent || "") + txt; if (prev.nodeType === 3) { sNode = prev; sOff = 0; } else { var w = document.createTreeWalker(prev, NodeFilter.SHOW_TEXT), f = w.nextNode(); if (f) { sNode = f; sOff = 0; } }
			n = prev;
		}
		return { text: txt, node: sNode, off: sOff };
	}
	var MARK = /^\s*([-*•]|(\d{1,3})[.)])$/;
	function makeList(tx, r, ls, m, keepEnter) {
		var rr = document.createRange(); rr.setStart(ls.node, ls.off); rr.setEnd(r.startContainer, r.startOffset);
		var sl = getSelection(); sl.removeAllRanges(); sl.addRange(rr);
		if (!rr.collapsed) document.execCommand("delete");
		var num = !!m[2]; document.execCommand(num ? "insertOrderedList" : "insertUnorderedList");
		if (num && +m[2] > 1) { var c = caretRange(), li = c && inList(c.startContainer, tx), ol = li && li.parentNode; if (ol && ol.nodeName === "OL") ol.setAttribute("start", m[2]); }
		return true;
	}
	/* ---------- auto-calculate: "4*5+sqrt(9) =" then a space (or Enter) types the answer, like OneNote ---------- */
	var lastCalc = null;
	function nb(t) { return t.replace(/\u00a0/g, " "); }   /* the browser turns a typed trailing space into a no-break space */
	function calcOn() { return ui.calc !== false && typeof MC !== "undefined" && MC.evaluate; }
	function tryCalc(tx, r, key) {
		var ls = lineStart(tx, r); if (!ls) return false;
		var line = ls.text; if (key === " " && !/=$/.test(line)) return false;
		var res = N.autoCalc(line, MC.evaluate, MC.fmt); if (!res) return false;
		var ins = N.calcInsert(line, res.text) + (key === " " ? " " : "");
		document.execCommand("insertText", false, ins);
		var c = caretRange(), node = c && c.startContainer, end = c && c.startOffset;
		lastCalc = null;
		if (node && node.nodeType === 3 && end >= ins.length && nb(node.nodeValue.slice(end - ins.length, end)) === ins) lastCalc = { tx: tx, node: node, start: end - ins.length, end: end, ins: ins, typed: key === " " ? " " : "" };
		ui.calcN = (ui.calcN || 0) + 1; saveUi();
		if (ui.calcN <= 5) {
			toast(res.expr + " = " + res.text + (ui.calcN === 1 ? " · Worked out for you (turn it off in View)" : ""), undoCalc);
			var t = $("nt-toast"); if (t) { var a = document.createElement("a"); a.href = "/calculator?q=" + encodeURIComponent(res.expr); a.target = "_blank"; a.rel = "noopener"; a.textContent = "Calculator ↗"; a.style.marginLeft = ".6em"; t.appendChild(a); }
		}
		return true;
	}
	function undoCalc() {
		var lc = lastCalc; lastCalc = null; if (!lc || !lc.node.isConnected || nb(lc.node.nodeValue.slice(lc.start, lc.end)) !== lc.ins) return false;
		lc.tx.focus(); var rr = document.createRange(); rr.setStart(lc.node, lc.start); rr.setEnd(lc.node, lc.end);
		var sl = getSelection(); sl.removeAllRanges(); sl.addRange(rr);
		if (lc.typed) document.execCommand("insertText", false, lc.typed); else document.execCommand("delete");
		return true;
	}
	blocksEl.addEventListener("keydown", function (e) {
		var tx = e.target.closest && e.target.closest(".nt-tx"); if (!tx || e.isComposing) return;
		if (lastCalc && (e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === "z" || e.key === "Z")) { if (undoCalc()) { e.preventDefault(); e.stopPropagation(); return; } }
		if (!/^(Shift|Control|Alt|Meta)$/.test(e.key)) lastCalc = null;
		if (e.shiftKey && e.altKey && !e.ctrlKey && !e.metaKey && (e.code === "Equal" || e.code === "Minus" || e.code === "NumpadSubtract" || e.code === "NumpadAdd")) { e.preventDefault(); scriptText(/Equal|Add/.test(e.code) ? "superscript" : "subscript"); return; }
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		if ((e.key === " " || (e.key === "Enter" && !e.shiftKey)) && calcOn()) {
			var rc = caretRange();
			if (rc && rc.collapsed && tx.contains(rc.startContainer) && tryCalc(tx, rc, e.key)) { if (e.key === " ") { e.preventDefault(); return; } }
		}
		var r = caretRange(); if (!r || !tx.contains(r.startContainer)) return;
		var li = inList(r.startContainer, tx);
		if (e.key === "Tab") { e.preventDefault(); indentText(e.shiftKey); return; }
		if (li || !r.collapsed) return;
		if (e.key === " ") {
			var ls = lineStart(tx, r), m = ls && MARK.exec(ls.text); if (!m) return;
			e.preventDefault(); makeList(tx, r, ls, m);
		} else if (e.key === "Enter" && !e.shiftKey) {
			var ls2 = lineStart(tx, r); if (!ls2) return;
			var m2 = /^\s*([-*•]|(\d{1,3})[.)])\s+(\S[\s\S]*)$/.exec(ls2.text); if (!m2) return;
			e.preventDefault();
			var mk = /^\s*([-*•]|\d{1,3}[.)])\s+/.exec(ls2.text)[0].length, n2 = ls2.node, o2 = ls2.off;
			/* remove only the marker, keep the words */
			var w = document.createTreeWalker(tx, NodeFilter.SHOW_TEXT); w.currentNode = n2; var rest = mk, cn = n2, co = o2;
			while (cn && rest > 0) { var avail = cn.nodeValue.length - co; if (avail >= rest) { co += rest; rest = 0; break; } rest -= avail; cn = w.nextNode(); co = 0; }
			var dr = document.createRange(); dr.setStart(n2, o2); dr.setEnd(cn || n2, co); var sl = getSelection(); sl.removeAllRanges(); sl.addRange(dr); document.execCommand("delete");
			document.execCommand(m2[2] ? "insertOrderedList" : "insertUnorderedList");
			var c2 = caretRange(), li2 = c2 && inList(c2.startContainer, tx);
			if (m2[2] && +m2[2] > 1 && li2 && li2.parentNode.nodeName === "OL") li2.parentNode.setAttribute("start", m2[2]);
			if (li2) { var end = document.createRange(); end.selectNodeContents(li2); end.collapse(false); sl.removeAllRanges(); sl.addRange(end); }
			document.execCommand("insertParagraph");
		}
	});
	/* ---------- handwriting and pictures move with the text (View menu, on unless turned off) ----------
	   cap = the box being typed in just before a change: its height and the lines the selection starts / ends on. After the change the
	   difference in height goes to everything written below that line (N.followMoves decides what). */
	var cap = null;
	function edgeOf(tx, r, end) {
		var c = document.createRange(), n = end ? r.endContainer : r.startContainer, o = end ? r.endOffset : r.startOffset; c.setStart(n, o); c.collapse(true);
		var q = c.getClientRects()[0], at0 = false;
		if (!q || !q.height) { var k = n.nodeType === 1 ? n.childNodes[o] || n.childNodes[o - 1] : n.parentNode; if (k && k.nodeType === 3) k = k.parentNode; if (!k || k === tx) k = n.nodeType === 1 && n !== tx ? n : k || tx; q = k.getBoundingClientRect(); }
		var ls = lineStart(tx, c); at0 = !!ls && ls.text.replace(/\u200B/g, "") === "";
		var t = pg.getBoundingClientRect().top; return { top: (q.top - t) / ui.z, bot: (q.bottom - t) / ui.z, at0: at0 };
	}
	function capText(tx) {
		if (ui.follow === false || !tx) { cap = null; return; }
		var r = caretRange(), el = tx.closest(".nt-blk"), tb = el && N.find(page.blocks, el.dataset.id); if (!el || tb && tb.r || !r || !tx.contains(r.startContainer) || !tx.contains(r.endContainer)) { cap = null; return; }
		try { var a = edgeOf(tx, r, false), b = r.collapsed ? a : edgeOf(tx, r, true); cap = { tx: tx, id: el.dataset.id, h: el.offsetHeight, a: a, b: b }; } catch (e) { cap = null; }
	}
	function shiftBy(mv) {
		if (!mv.n) return;
		page.ink.forEach(function (s) { var d = mv.ink[s.id]; if (d) { for (var i = 1; i < s.p.length; i += 3) s.p[i] += d; s._b = null; } });
		page.blocks.forEach(function (b) { var d = mv.blocks[b.id]; if (d) { b.y = Math.max(0, b.y + d); var el = blockEl(b.id); if (el) placeBlock(el, b); } });
		layout(); drawInkNow(); placeSelbar(); touchPage(true);
	}
	function followText(tx, type) {
		if (ui.follow === false || !cap || cap.tx !== tx || !page) { capText(tx); return; }
		var el = tx.closest(".nt-blk"), d = el.offsetHeight - cap.h, c = cap;
		if (d) {
			var hs = heights(), thr = c.b.at0 ? c.b.top : c.b.bot, from = thr, r = caretRange(); hs[c.id] = c.h;
			if (d < 0 || /^history/.test(type || "")) {
				var n = r && tx.contains(r.startContainer) ? edgeOf(tx, r, false) : c.a; from = Math.min(thr, n.bot);
				if (d > 0) thr = from;   // undo of a deletion: the text came back above the cursor
			}
			shiftBy(N.followMoves(page, hs, c.id, thr, from, d));
		}
		capText(tx);
	}
	blocksEl.addEventListener("beforeinput", function (e) { var tx = e.target.closest && e.target.closest(".nt-tx"); if (tx && !e.isComposing) capText(tx); }, true);
	blocksEl.addEventListener("keydown", function (e) { var tx = e.target.closest && e.target.closest(".nt-tx"); if (tx) capText(tx); }, true);
	root.addEventListener("pointerdown", function (e) { if (e.target.closest("#nt-fmt, .nt-ctx, .nt-menu")) { var r = caretRange(), n = r && r.startContainer, tx = n && (n.nodeType === 1 ? n : n.parentNode).closest(".nt-tx"); if (tx) capText(tx); } }, true);
	blocksEl.addEventListener("paste", function (e) { var tx = e.target.closest && e.target.closest(".nt-tx"); if (tx) capText(tx); }, true);
	blocksEl.addEventListener("input", function (e) { var tx = e.target.closest(".nt-tx"); if (tx) { if (e.inputType) tx.__typed = 1; followText(tx, e.inputType); } if (e.inputType && redo.length && !/^history/.test(e.inputType)) { redo = []; histUi(); } });
	/* a box made wider or narrower: its lines wrap anew, so what is written goes with the line it sits on. The lines (the box's paragraphs)
	   before the change; at the end each group moves by as much as the nearest line above it did */
	function linesOf(tx) { var out = [], t = pg.getBoundingClientRect().top; tx.querySelectorAll("div,p,li,h1,h2,h3,h4,pre,br,tr").forEach(function (n) { var q = n.getBoundingClientRect(); out.push({ n: n, y: (q.top - t) / ui.z }); }); out.push({ n: tx, y: (tx.getBoundingClientRect().top - t) / ui.z }); return out; }
	function followWidth(el, lines, h0) {
		if (ui.follow === false || !lines) return; var tx = el.querySelector(".nt-tx"), id = el.dataset.id, t = pg.getBoundingClientRect().top, hs = heights(), was = el.offsetHeight; hs[id] = h0;
		var now2 = lines.filter(function (l) { return l.n.isConnected; }).map(function (l) { return { y: l.y, d: (l.n.getBoundingClientRect().top - t) / ui.z - l.y }; }).sort(function (a, b) { return a.y - b.y; });
		now2.push({ y: now2.length ? Math.max(now2[now2.length - 1].y + 1, (page.blocks.filter(function (b) { return b.id === id; })[0] || { y: 0 }).y + h0) : 0, d: was - h0 }); void tx;
		var all = { ink: {}, blocks: {}, n: 0 };
		/* one call per line: the later (lower) line's answer replaces the earlier one for everything under it */
		var last = 0; now2.forEach(function (l) { if (Math.abs(l.d - last) < 0.5) return; last = l.d; var m = N.followMoves(page, hs, id, l.y, l.y, l.d || 1e-9); ["ink", "blocks"].forEach(function (k) { Object.keys(m[k]).forEach(function (i) { all[k][i] = m[k][i]; }); }); all.n++; });
		shiftBy(all);
	}
	/* a change made to a text by this script (a link's menu, an equation): k = keepInk(tx) before it, k() after it */
	function keepInk(tx) { var el = tx && tx.closest(".nt-blk"), b = el && N.find(page.blocks, el.dataset.id); if (!b || b.r || ui.follow === false) return function () {}; var ls = linesOf(tx), h = el.offsetHeight; return function () { if (el.isConnected && el.offsetHeight !== h) { followWidth(el, ls, h); layout(); } if (cap && cap.tx === tx) capText(tx); }; }
	/* Cut, Paste ... from a menu come without a key: the box is measured whenever the cursor goes somewhere */
	document.addEventListener("selectionchange", function () { var a = editing(), r = a && caretRange(); if (r && a.contains(r.startContainer)) capText(a); });
	var txTimer = 0;
	blocksEl.addEventListener("input", function (e) { var el = e.target.closest(".nt-t-text"); if (!el) return; clearTimeout(txTimer); txTimer = setTimeout(function () { if (syncText(el)) { touchPage(true); layout(); } }, 500); });
	blocksEl.addEventListener("paste", function (e) {
		var tx = e.target.closest(".nt-tx"); if (!tx) return;
		var cd = e.clipboardData, files = cd && Array.prototype.filter.call(cd.files || [], function (f) { return /^image\//.test(f.type); });
		if (files && files.length) { e.preventDefault(); picsIn(tx, files); return; }
		var h = cd && cd.getData("text/html"); if (h) { e.preventDefault(); document.execCommand("insertHTML", false, sanitize(h.replace(/^[\s\S]*<!--StartFragment-->|<!--EndFragment-->[\s\S]*$/g, ""))); fixInline(tx); drawEqs(tx, true); }
	});
	/* a picture pasted while typing goes in the text, at the cursor, as wide as the text box at most (it can be taken out again: right-click it) */
	function picsIn(tx, files, at) {
		var el = tx.closest(".nt-blk"), id = el.dataset.id, r0 = at || caretRange(), keep = r0 && tx.contains(r0.startContainer) ? r0.cloneRange() : null;
		Promise.all(files.map(function (f) { return Promise.all([addBlob(f), imgSize(f)]).then(function (x) { return { key: x[0], w: x[1].w, h: x[1].h, name: f.name || "picture" }; }); })).then(function (list) {
			if (!tx.isConnected) { var b = page && textBlock(id); if (b) { toast("The page changed while the picture was pasted. Paste it again."); } return; }
			snap(); var here = caretRange();   // typing went on while the picture was read: it goes where the cursor is now
			if (at || document.activeElement !== tx || !here || !tx.contains(here.startContainer)) { tx.focus(); if (keep && tx.contains(keep.startContainer)) { var sl = getSelection(); sl.removeAllRanges(); sl.addRange(keep); } }
			var cs = getComputedStyle(tx), room = Math.max(60, tx.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)); capText(tx);
			document.execCommand("insertHTML", false, list.map(function (p) { var w = Math.min(p.w, Math.floor(room), 720); return '<img data-key="' + p.key + '" src="' + urls[p.key] + '" width="' + w + '" height="' + Math.round(w * p.h / p.w) + '" alt="' + esc(p.name) + '">'; }).join(" "));
			fixInline(tx); syncText(el); layout(); touchPage(true);
		}, function (e) { toast("The picture could not be pasted: " + (e && e.message || e)); });
	}
	/* Insert > Picture takes the cursor away (menu, file window): where it was in a text box, until something else on the page is clicked */
	var txSpot = null;
	document.addEventListener("selectionchange", function () { var a = editing(), r = a && caretRange(); if (r && a.contains(r.startContainer)) txSpot = { tx: a, r: r.cloneRange() }; });
	document.addEventListener("pointerdown", function (e) { if (txSpot && !e.target.closest(".nt-tx, #nt-insbtn, #nt-insmenu, #nt-mathp, .mcs")) txSpot = null; }, true);
	function linkify(tx) {
		var w = document.createTreeWalker(tx, NodeFilter.SHOW_TEXT), list = [], n;
		while ((n = w.nextNode())) if (!n.parentNode.closest("a") && /https?:\/\/[^\s<]+/.test(n.nodeValue)) list.push(n);
		list.forEach(function (t) {
			var frag = document.createDocumentFragment(), s = t.nodeValue, re = /https?:\/\/[^\s<]+[^\s<.,;:!?)"'\]]/g, last = 0, m;
			while ((m = re.exec(s))) { frag.appendChild(document.createTextNode(s.slice(last, m.index))); var a = document.createElement("a"); a.href = m[0]; a.target = "_blank"; a.rel = "noopener"; a.setAttribute("data-al", "1"); a.textContent = m[0]; frag.appendChild(a); last = m.index + m[0].length; }
			frag.appendChild(document.createTextNode(s.slice(last))); t.parentNode.replaceChild(frag, t);
		});
	}
	/* links made from a typed address (data-al, or any link whose text is its address) keep growing while you go on typing the address
	   right after them (https://mes.fm then /partialderivatives), and an address becomes a link as soon as a space follows it */
	var URLCH = /^[^\s<>"]+/, TAILP = /[.,;:!?)"'\]]+$/;
	/* once its text is no address any more (words typed in its place) it is an ordinary link: typing in it changes the words, never where the link ends */
	function isAuto(a) {
		if (a.hasAttribute("data-al")) { if (/^(https?:\/\/\S*|https?(:\/?)?|h|ht|htt)(\s|$)/i.test(a.textContent.replace(/\u200B/g, ""))) return true; a.removeAttribute("data-al"); return false; }
		 var h = a.getAttribute("href") || ""; if (h && h === a.textContent) { a.setAttribute("data-al", "1"); return true; } return false; }
	function setCaret(node, off) { var r = document.createRange(); r.setStart(node, off); r.collapse(true); var sl = getSelection(); sl.removeAllRanges(); sl.addRange(r); }
	function linkHref(a) { var t = a.textContent.replace(/\u200B/g, ""); if (/^https?:\/\/\S+$/.test(t)) a.setAttribute("href", t.replace(TAILP, "") || t); }
	function trimLink(a) {
		if (!a.isConnected || !isAuto(a)) return; var t = a.textContent, m = TAILP.exec(t); if (!m || m[0].length >= t.length) return;
		var last = a.lastChild; if (!last || last.nodeType !== 3 || last.nodeValue.length < m[0].length) return;
		last.deleteData(last.nodeValue.length - m[0].length, m[0].length); a.parentNode.insertBefore(document.createTextNode(m[0]), a.nextSibling); linkHref(a);
	}
	blocksEl.addEventListener("input", function (e) {
		var tx = e.target.closest && e.target.closest(".nt-tx"); if (!tx || /^(format|history)/.test(e.inputType || "")) return;
		var sl = getSelection(); if (!sl.rangeCount) return; var r = sl.getRangeAt(0); if (!r.collapsed || !tx.contains(r.startContainer)) return;
		var n = r.startContainer, off = r.startOffset, inA = (n.nodeType === 1 ? n : n.parentNode).closest("a");
		if (inA && tx.contains(inA)) {
			if (!isAuto(inA)) return;
			var t = inA.textContent, sp = /\s/.exec(t);
			if (sp && off < n.nodeValue.length && n.parentNode === inA) { inA.removeAttribute("data-al"); return; }   // a space in the middle: it is being made into words
			if (sp && n.nodeType === 3 && n.parentNode === inA && inA.childNodes.length === 1) {   // a space typed inside the end of the link: the link stops there
				var tail = n.nodeValue.slice(sp.index); n.deleteData(sp.index, tail.length); var tn = document.createTextNode(tail); inA.parentNode.insertBefore(tn, inA.nextSibling);
				setCaret(tn, Math.max(0, Math.min(tail.length, off - sp.index))); linkHref(inA); trimLink(inA); return;
			}
			linkHref(inA); return;
		}
		if (n.nodeType !== 3) return;
		var prev = n.previousSibling;
		if (prev && prev.nodeType === 1 && prev.tagName === "A" && isAuto(prev) && !/\s$/.test(prev.textContent)) {
			var run = URLCH.exec(n.nodeValue.replace(/\u200B/g, "")), dl = (e.data || "").length;
			if (!run && /^\s/.test(n.nodeValue)) { trimLink(prev); return; }   // a space after the address ends it (a full stop before the space stays outside)
			if (!run || off < 1 || (off > run[0].length && off - dl > 0)) return;
			n.deleteData(0, run[0].length); var lt = prev.lastChild;
			if (lt && lt.nodeType === 3) lt.appendData(run[0]); else { lt = document.createTextNode(run[0]); prev.appendChild(lt); }
			if (off <= run[0].length) setCaret(lt, lt.nodeValue.length - (run[0].length - off)); else setCaret(n, off - run[0].length);
			linkHref(prev); if (!n.nodeValue) { var nx2 = prev.nextSibling; n.remove(); if (off > run[0].length && nx2) setCaret(nx2, 0); } return;
		}
		if (e.inputType === "insertText" && e.data && /\s/.test(e.data) && !(n.parentNode.closest && n.parentNode.closest("a"))) {
			var before = n.nodeValue.slice(0, off), m = /(https?:\/\/[^\s<>"]+)\s$/.exec(before); if (!m) return;
			var url = m[1].replace(TAILP, ""); if (url.length < 10) return;
			var st = off - 1 - m[1].length, rg = document.createRange(); rg.setStart(n, st); rg.setEnd(n, st + url.length);
			var a = document.createElement("a"); a.href = url; a.target = "_blank"; a.rel = "noopener"; a.setAttribute("data-al", "1"); rg.surroundContents(a);
			var nx = a.nextSibling; if (nx && nx.nodeType === 3) setCaret(nx, m[1].length - url.length + 1);
		}
	});
	var wasFocused = null, linkAt = 0;
	function openLink(a) { if (now() - linkAt < 700) return; linkAt = now(); window.open(a.href, "_blank", "noopener"); }   // a double-click whose first click opened it already opens it once
	blocksEl.addEventListener("pointerdown", function (e) { wasFocused = document.activeElement; var el = e.target.closest(".nt-blk"); if (el) { var b = N.find(page.blocks, el.dataset.id); if (b) lastSpot = { x: b.x, y: b.y + el.offsetHeight + 16 }; } }, true);
	blocksEl.addEventListener("click", function (e) {
		var pt = picOf(e.target); if (pt) { e.preventDefault(); pickPic(pt); return; }   // a linked picture: its link is in the picture's menu
		var a = e.target.closest(".nt-tx a"), hr = a && a.getAttribute("href") || ""; if (/^#./.test(hr)) { e.preventDefault(); jumpTo(decodeURIComponent(hr.slice(1))); return; }
		if (a && (e.ctrlKey || e.metaKey || wasFocused !== a.closest(".nt-tx"))) { e.preventDefault(); openLink(a); return; }
		var btn = e.target.closest(".nt-bh button"); if (!btn) return;
		var el = btn.closest(".nt-blk"), b = N.find(page.blocks, el.dataset.id);
		if (btn.dataset.a === "del") removeBlock(b.id);
		else if (btn.dataset.a === "open") window.open(b.url, "_blank", "noopener");
		else if (btn.dataset.a === "edit") editMath(b);
		else if (btn.dataset.a === "latex") window.open("/latex?tex=" + encodeURIComponent(b.tex || ""), "_blank", "noopener");
		else if (btn.dataset.a === "pedit") editPicture(picOf(el.querySelector("img.nt-im")));
		else if (btn.dataset.a === "ocr") ocrPicture(picOf(el.querySelector("img.nt-im")));
		else if (btn.dataset.a === "photo") picPhoto(picOf(el.querySelector("img.nt-im")));
		else if (btn.dataset.a === "more") picMenu(picOf(el.querySelector("img.nt-im")), btn);
	});
	/* pictures: the shared editor box (crop / rotate / straighten / draw / white-out) and reading the words in them */
	function loadJs(src) { return new Promise(function (res, rej) { var x = document.createElement("script"); x.src = src; x.onload = res; x.onerror = function () { rej(new Error("Could not load " + src)); }; document.head.appendChild(x); }); }
	function picBlob(b) { if (b.key) return blobGet(b.key); if (b.src) return fetch(b.src).then(function (r) { return r.blob(); }).catch(function () { return null; }); return Promise.resolve(null); }
	/* t = picOf(): a picture in its own box, or one inside a text. The original stays (okey) with the edits (ekey, JSON), so editing it again
	   goes on from there and Reset is the original; if either is missing (an older version saved the notes), the picture as it is is edited */
	function picEdits(t) {
		if (!t.okey || !t.ekey) return Promise.resolve(null);
		return Promise.all([blobGet(t.okey), blobGet(t.ekey).then(function (x) { return x && x.text(); })]).then(function (r) { return r[0] && r[1] ? { blob: r[0], state: JSON.parse(r[1]) } : null; }).catch(function () { return null; });
	}
	function editPicture(t) {
		var b = t.b, from = null, had = null;
		Promise.all([window.MESPhotoPrep ? null : loadJs("/main_js/photo-prep.js?v=3"), picBlob(t), picEdits(t)]).then(function (r) {
			had = r[2]; from = had ? had.blob : r[1];
			if (!from) throw new Error("The picture is not in this browser.");
			return window.MESPhotoPrep.open(from, { state: had && had.state, title: "Edit picture", done: "Use this picture", mime: "image/png", eraseKey: keyOf("eraser") });
		}).then(function (res) {
			if (!res || !res.edited) return;
			var orig = had ? t.okey : t.key || "", plain = res.plain && orig;   // everything taken back: the original itself again
			return Promise.all([plain ? blobUrl(orig).then(function () { return orig; }) : addBlob(res.blob), imgSize(plain ? from : res.blob), plain ? "" : orig || addBlob(from), plain ? "" : addBlob(new Blob([JSON.stringify(res.state)], { type: "application/json" }))]).then(function (x) {
				if (t.inline) {
					if (!t.el.isConnected) throw new Error("The page changed while you edited the picture, so it was not put back.");
					picStart(t); t.el.setAttribute("data-key", x[0]); t.el.src = urls[x[0]];
					[["data-okey", x[2]], ["data-ekey", x[3]]].forEach(function (a) { if (a[1]) t.el.setAttribute(a[0], a[1]); else t.el.removeAttribute(a[0]); });
					return (t.el.decode ? t.el.decode().catch(function () { /* shown anyway */ }) : Promise.resolve()).then(function () { picDone(t); placePic(); });
				}
				snap();
				b.key = x[0]; delete b.src; delete b.okey; delete b.ekey; if (x[3]) { b.okey = x[2]; b.ekey = x[3]; } b.h = Math.round(b.w * x[1].h / x[1].w);
				var el = blockEl(b.id); if (el) { placeBlock(el, b); el.querySelector("img").src = urls[b.key]; }
				layout(); touchPage(true);
			});
		}).catch(function (e) { toast(e.message || String(e)); });
	}
	var ocrP = null;
	function ocrPicture(t) {
		var b = t.b;
		toast("Reading the words in the picture… (the first time downloads the reader)");
		if (!ocrP) ocrP = window.Tesseract ? Promise.resolve() : loadJs("https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js").catch(function (e) { ocrP = null; throw e; });
		Promise.all([ocrP, picBlob(t)]).then(function (r) { if (!r[1]) throw new Error("The picture is not in this browser."); return window.Tesseract.recognize(r[1], "eng"); }).then(function (r) {
			var words = (r && r.data && r.data.text || "").trim();
			if (!words) { toast("No words found in the picture."); return; }
			var paras = words.split(/\n\s*\n/).map(function (p) { return "<div>" + esc(p.replace(/\s*\n\s*/g, " ")) + "</div>"; }).join("<div><br></div>");
			var el = blockEl(b.id); addBlock({ t: "text", x: b.x, y: b.y + (el ? el.offsetHeight : b.h || 200) + 16, w: Math.max(320, b.w), html: paras }, true);
			toast("Copied the words into a text box under " + (t.inline ? "this one" : "the picture") + ". Check them: picture reading can make mistakes.");
		}).catch(function (e) { toast("Could not read the picture: " + (e.message || e)); });
	}
	blocksEl.addEventListener("dblclick", function (e) { var dl = e.target.closest(".nt-tx a[href]"); if (dl && !e.target.closest("img") && !/^#/.test(dl.getAttribute("href"))) { e.preventDefault(); openLink(dl); return; } var m = e.target.closest(".nt-math"); if (m) { editMath(N.find(page.blocks, m.closest(".nt-blk").dataset.id)); return; } var q = e.target.closest(".nt-eq"); if (q) { e.preventDefault(); editMath(null, q); } });
	/* move / resize boxes */
	blocksEl.addEventListener("pointerdown", function (e) {
		/* a picture can be dragged by the picture itself with the mouse (a finger there scrolls, a pen writes) */
		var im = !e.target.closest("[data-h]") && e.target.closest("img.nt-im"), h = im && e.pointerType === "mouse" && !spaceHand ? im : e.target.closest("[data-h]"); if (!h || e.button !== 0) return;
		var el = h.closest(".nt-blk"), b = N.find(page.blocks, el.dataset.id); if (!b) return;
		e.preventDefault(); e.stopPropagation(); snap();
		var start = toPage(e), b0 = { x: b.x, y: b.y, w: b.w, h: b.h || el.offsetHeight }, kind = h === im ? "m" : h.dataset.h, moved = false, lines0 = kind === "w" && b.t === "text" ? linesOf(el.querySelector(".nt-tx")) : null, h00 = el.offsetHeight;
		h.setPointerCapture(e.pointerId);
		function mv(ev) {
			var p = toPage(ev), dx = p.x - start.x, dy = p.y - start.y; if (!moved && h === im && Math.abs(dx) + Math.abs(dy) < 4 / ui.z) return; moved = true;
			if (kind === "m") { b.x = Math.max(0, Math.round(b0.x + dx)); b.y = Math.max(0, Math.round(b0.y + dy)); }
			else if (kind === "w") b.w = Math.max(60, Math.round(b0.w + dx));
			else { var r = b0.h / b0.w; b.w = Math.max(40, Math.round(b0.w + dx)); b.h = Math.round(b.w * r); if (ev.shiftKey) b.h = Math.max(30, Math.round(b0.h + dy)); }
			placeBlock(el, b); placePic();
		}
		function up() { h.removeEventListener("pointermove", mv); h.removeEventListener("pointerup", up); h.removeEventListener("pointercancel", up); if (moved) { followWidth(el, lines0, h00); layout(); touchPage(true); } else dropSnap(); }
		h.addEventListener("pointermove", mv); h.addEventListener("pointerup", up); h.addEventListener("pointercancel", up);
	});

	/* ---------- a picture you clicked: corner grips, its own right-click menu, Delete, copy ----------
	   Works the same for a picture in its own box and for one inside a text (pasted from a web page or OneNote). The one inside a text keeps
	   its size as the img's width; pulled wider than the text box, the box grows with it. Shift + right-click = the browser's own menu. */
	var picSel = null, picBox = document.createElement("div"); picBox.className = "nt-picsel"; picBox.hidden = true;
	picBox.innerHTML = '<div class="nt-picbar"><button type="button" data-p="edit" title="Crop, rotate, straighten, draw or white-out">✎ Edit</button><button type="button" data-p="more" title="Size, copy, save and more (also: right-click the picture)">⋯ More</button></div>' +
		["nw", "ne", "sw", "se"].map(function (c) { return '<span class="nt-picg nt-picg--' + c + '" data-h="p" data-c="' + c + '" title="Drag to resize"></span>'; }).join("");
	pg.appendChild(picBox);
	function picOf(el) {
		if (!el || el.tagName !== "IMG" || !page) return null; var blk = el.closest(".nt-blk"), b = blk && N.find(page.blocks, blk.dataset.id); if (!b) return null;
		if (b.t === "img") return { el: el, blk: blk, b: b, key: b.key, okey: b.okey, ekey: b.ekey, src: b.src, name: b.name || "picture" };
		return el.closest(".nt-tx") ? { el: el, blk: blk, b: b, inline: true, key: el.getAttribute("data-key"), okey: el.getAttribute("data-okey"), ekey: el.getAttribute("data-ekey"), src: el.getAttribute("src"), name: el.getAttribute("alt") || "picture" } : null;
	}
	function placePic() {
		var on = picSel && picSel.el.isConnected && picSel.blk.isConnected; if (picSel && !on) { picSel = null; }
		blocksEl.querySelectorAll(".is-pic").forEach(function (x) { if (!on || picSel.inline || x !== picSel.blk) x.classList.remove("is-pic"); });
		picBox.hidden = !on; if (!on) return;
		if (!picSel.inline) picSel.blk.classList.add("is-pic");
		var r = picSel.el.getBoundingClientRect(), o = pg.getBoundingClientRect();
		picBox.style.left = (r.left - o.left) / ui.z + "px"; picBox.style.top = (r.top - o.top) / ui.z + "px"; picBox.style.width = r.width / ui.z + "px"; picBox.style.height = r.height / ui.z + "px";
		picBox.querySelector(".nt-picbar").hidden = !picSel.inline;   // a picture in its own box has its bar above it already
	}
	var picRO = window.ResizeObserver ? new ResizeObserver(function () { placePic(); }) : null;
	function pickPic(t) { if (picRO) { if (picSel) picRO.disconnect(); if (t) picRO.observe(t.el); } picSel = t || null; placePic(); }
	function picStart(t) { snap(); t.lines = t.inline ? linesOf(t.blk.querySelector(".nt-tx")) : null; t.h0 = t.blk.offsetHeight; t.bw = t.b.w; }
	function picDone(t) { if (t.inline) { followWidth(t.blk, t.lines, t.h0); syncText(t.blk); ownStep(t.blk.querySelector(".nt-tx")); } layout(); touchPage(true); }
	function picSize(t, w) {
		w = Math.max(24, Math.min(4000, Math.round(w)));
		if (!t.inline) { var k = (t.b.h || t.blk.offsetHeight) / t.b.w; t.b.w = w; t.b.h = Math.max(8, Math.round(w * k)); placeBlock(t.blk, t.b); return; }
		t.el.style.removeProperty("width"); t.el.style.removeProperty("height"); if (!t.el.getAttribute("style")) t.el.removeAttribute("style"); t.el.removeAttribute("height"); t.el.setAttribute("width", w);
		t.b.w = t.bw; placeBlock(t.blk, t.b); var got = t.el.offsetWidth; if (got < w - 1) { t.b.w = Math.round(t.bw + w - got); placeBlock(t.blk, t.b); }
	}
	function picDrop(t) { var p = t.el.parentNode, tx = t.blk.querySelector(".nt-tx"); t.el.remove(); while (p && p !== tx && !p.textContent.trim() && !p.querySelector("img,br,hr,td,th")) { var q = p.parentNode; p.remove(); p = q; } }
	/* deleted from a text: the cursor goes where the picture was. A picture alone on its line leaves that line, empty, to type on */
	function picGone(t) {
		var tx = t.blk.querySelector(".nt-tx"), at = document.createTextNode(""), p = t.el.parentNode, q, empty = function (n) { return n && n.nodeType === 3 && !n.data.replace(/[\u200B\n\r\t ]/g, "") || n && n.nodeType === 8; };
		p.insertBefore(at, t.el); t.el.remove();
		while (p !== tx && !/^(block|list-item|table-cell|flex|grid)$/.test(getComputedStyle(p).display) && !p.textContent.trim() && !p.querySelector("img,br,hr,.nt-eq")) { q = p.parentNode; q.insertBefore(at, p); p.remove(); p = q; }   // an emptied link or bold
		var a = at.previousSibling, b = at.nextSibling; while (empty(a) && a.data !== " ") a = a.previousSibling; while (empty(b) && b.data !== " ") b = b.nextSibling;
		var line = function (n) { return !n || n.nodeType === 1 && (n.tagName === "BR" || /^(block|list-item|table|flex|grid)$/.test(getComputedStyle(n).display)); };
		if (line(a) && line(b) && !(b && b.tagName === "BR")) at.parentNode.insertBefore(document.createElement("br"), at.nextSibling);
		return function () {
			if (!at.isConnected) return; tx.focus({ preventScroll: true });
			var r = document.createRange(), s = getSelection(), par = at.parentNode, i = Array.prototype.indexOf.call(par.childNodes, at), l = at.previousSibling;
			if (l && l.nodeType === 3) { at.remove(); r.setStart(l, l.data.length); } else { at.remove(); r.setStart(par, i); }
			r.collapse(true); s.removeAllRanges(); s.addRange(r); if (cap && cap.tx === tx) capText(tx);
		};
	}
	function picDel(t) { if (!t.inline) { removeBlock(t.b.id); pickPic(null); layout(); return; } picStart(t); var cur = picGone(t); pickPic(null); picDone(t); cur(); }
	/* Tab / Shift+Tab with a picture picked: only the picture moves, and it stays picked */
	function picIndent(t, out) {
		if (!t.inline) { var x = Math.max(0, t.b.x + (out ? -30 : 30)); if (x === t.b.x) return; snap(); t.b.x = x; placeBlock(t.blk, t.b); placePic(); layout(); touchPage(true); return; }
		var tx = t.blk.querySelector(".nt-tx"), r = document.createRange(); r.selectNode(t.el); tx.focus({ preventScroll: true });
		var li = inList(t.el, tx); if (li) { var sl = getSelection(); sl.removeAllRanges(); sl.addRange(r); }
		indentText(out, li ? null : t.el); if (t.el.isConnected) pickPic(picOf(t.el));
	}
	function picCopy(t) {
		if (!window.ClipboardItem || !navigator.clipboard) { toast("This browser can't copy pictures. Shift + right-click it for the browser's own menu."); return Promise.resolve(false); }
		var png = picBlob(t).then(function (bl) { if (!bl) throw new Error("the picture is not in this browser"); return createImageBitmap(bl); }).then(function (im) { var c = document.createElement("canvas"); c.width = im.width; c.height = im.height; c.getContext("2d").drawImage(im, 0, 0); return new Promise(function (ok, no) { c.toBlob(function (x) { if (x) ok(x); else no(new Error("it could not be read")); }, "image/png"); }); });
		return navigator.clipboard.write([new ClipboardItem({ "image/png": png })]).then(function () { toast("Picture copied."); return true; }, function (e) { toast("Not copied: " + (e && e.message || e)); return false; });
	}
	/* out of the text into a box of its own beside it, so it can be dragged anywhere */
	function picOut(t) {
		var w = Math.round(t.el.offsetWidth), h = Math.round(t.el.offsetHeight), y = Math.max(0, Math.round((t.el.getBoundingClientRect().top - pg.getBoundingClientRect().top) / ui.z));
		picStart(t); picDrop(t); picDone(t);
		var b = { id: N.uid(), t: "img", name: t.name, x: t.b.x + t.b.w + 24, y: y, w: w, h: h }; ["key", "okey", "ekey"].forEach(function (k) { if (t[k]) b[k] = t[k]; }); if (!t.key) b.src = t.src;
		page.blocks.push(b); var el = mountBlock(b); layout(); touchPage(true); pickPic(picOf(el.querySelector("img"))); el.scrollIntoView({ block: "nearest", inline: "nearest" });
		toast("The picture is beside the text now. Drag it anywhere.");
	}
	function picSave(t) { picBlob(t).then(function (bl) { if (!bl) { toast("The picture is not in this browser."); return; } var x = ((bl.type || "").split("/")[1] || "png").replace("jpeg", "jpg").replace(/\+.*/, ""); download(bl, t.name.replace(/\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i, "").replace(/[\\/:*?"<>|]+/g, "-").slice(0, 80) + "." + x); }); }
	/* the picture as PNG or JPEG, for programs that read nothing else */
	function picPlain(bl, el) {
		if (/^image\/(png|jpeg)$/.test(bl.type)) return Promise.resolve(bl);
		var c = document.createElement("canvas"); c.width = el.naturalWidth || 600; c.height = el.naturalHeight || 400; c.getContext("2d").drawImage(el, 0, 0, c.width, c.height);
		return new Promise(function (ok, no) { c.toBlob(function (x) { if (x) ok(x); else no(new Error("The picture could not be read.")); }, "image/png"); });
	}
	/* the desktop program: MES Photo Editor if it is installed, else the website with the picture copied (its browser can't see what is stored
	   here; the phone app likewise). On the website the picture is handed over to a new tab */
	function picPhoto(t) {
		var paste = "Picture copied. In the Photo Editor press " + N.keyText("Ctrl+V", keyMode()) + " to paste it.";
		if (window.MESAPP) { picCopy(t).then(function (ok) { window.open("https://mes.fm/photo", "_blank"); if (ok) toast("Picture copied: paste it in the Photo Editor.", null, { ms: 9000 }); }); return; }
		picBlob(t).then(function (bl) {
			if (!bl) throw new Error("The picture is not in this browser.");
			if (window.MESDesk) return picPlain(bl, t.el).then(function (p) { return p.arrayBuffer().then(function (ab) { return MESDesk.call("photo", { name: t.name, jpg: p.type === "image/jpeg", data: new Uint8Array(ab) }); }); }).then(function (r) { toast(r.how === "app" ? "Opened in MES Photo Editor." : paste, null, { ms: r.how === "app" ? 3000 : 12000 }); });
			var I = window.MESImg; if (!I || !I.handoffSend) throw new Error("Could not hand the picture over.");
			return I.handoffSend("/photo", [{ blob: bl, name: t.name + ".png", type: bl.type || "image/png" }], function (u) { toast("Your browser blocked the new tab.", null, { url: u, label: "Open the Photo Editor ↗", ms: 15000 }); });
		}).catch(function (e) { toast(e.message || String(e)); });
	}
	function picMenu(t, at) {
		pickPic(t); var nw = t.el.naturalWidth, nh = t.el.naturalHeight, a = t.el.closest("a");
		function size(w) { return function () { picStart(t); picSize(t, w); picDone(t); }; }
		var it = [{ head: "Picture" }, { t: "✎ Edit (crop, rotate, draw)…", f: function () { editPicture(t); } }, { t: "Copy picture", f: function () { picCopy(t); } }, { t: "Save picture…", f: function () { picSave(t); } }];
		if (a && /^https?:/.test(a.href)) it.push({ t: "Open its link ↗", f: function () { window.open(a.href, "_blank", "noopener"); } }, { t: "Copy its link", f: function () { copyLink(a.getAttribute("href")); } });
		it.push({ head: "Size (or drag a corner)" }, { t: "Small", f: size(240) }, { t: "Medium", f: size(480) }, { t: "Large", f: size(800) });
		if (nw) it.push({ t: "Original (" + nw + " × " + nh + ")", f: size(nw) });
		it.push({ head: "More" }); if (t.inline) it.push({ t: "Take it out of the text, to move it freely", f: function () { picOut(t); } });
		else it.push({ t: "Duplicate", f: function () { snap(); var b = JSON.parse(JSON.stringify(t.b)); b.id = N.uid(); b.x += 30; b.y += 30; page.blocks.push(b); var el = mountBlock(b); layout(); touchPage(true); pickPic(picOf(el.querySelector("img"))); } });
		it.push({ t: "Copy the words in it into a text box", f: function () { ocrPicture(t); } }, { t: "Open in the Photo Editor ↗", f: function () { picPhoto(t); } }, { t: "Delete picture", danger: true, f: function () { picDel(t); } });
		menuAt(at, it);
	}
	/* right-click on a link: its whole address, to read and to copy (the desktop app has no browser menu). Shift + right-click = the browser's own */
	function linkUrl(u) { u = (u || "").trim().replace(/^(https?:\/\/)+(?=https?:\/\/)/i, ""); return !u ? "" : /^(https?:\/\/[^\s\/]|mailto:.|#.)/i.test(u) ? u : /^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(u) ? "https://" + u : ""; }
	function copyLink(u) {
		u = u.replace(/^mailto:/i, ""); function done() { toast("Link copied."); }
		function old() { var x = document.createElement("textarea"), f = document.activeElement; x.value = u; x.style.cssText = "position:fixed;opacity:0"; root.appendChild(x); x.select(); var ok = false; try { ok = document.execCommand("copy"); } catch (e) { /* below */ } x.remove(); if (f && f.focus) f.focus({ preventScroll: true }); if (ok) done(); else toast("Not copied: select the address in the menu and copy it."); }
		if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u).then(done, old); else old();
	}
	/* a link that is there already: its words and its address, both can be changed */
	function editLink(a) {
		var tx = a.closest(".nt-tx"), u = a.getAttribute("href") || "", w = a.textContent.replace(/\u200B/g, ""), pic = !!a.querySelector("img, .nt-eq");
		ask({ title: "Change the link", text: pic ? "Address:" : "", words: pic ? null : w, value: u, ok: "Change", refocus: false }).then(function (r) {
			if (r == null || !a.isConnected) return; var v = linkUrl(pic ? r : r.url), nw = pic ? w : r.words.trim() || w;
			if (!v) { toast("That is not a web address."); return; }
			if (nw === w && v !== u && w.trim() === u) nw = v;   // the words are the address itself: they go along
			if (v === u && nw === w) return;
			snap(); var k = keepInk(tx); a.setAttribute("href", v); if (nw !== w) a.textContent = nw; a.removeAttribute("data-al"); k(); syncText(tx.closest(".nt-blk")); ownStep(tx); touchPage(true);
		});
	}
	function linkMenu(a, at) {
		var u = a.getAttribute("href") || "", tx = a.closest(".nt-tx"), inside = u[0] === "#";
		function change(f) { return function () { if (!a.isConnected) return; snap(); var k = keepInk(tx); f(); k(); syncText(tx.closest(".nt-blk")); ownStep(tx); touchPage(true); }; }
		var it = inside ? [{ head: "Link to a part of this page" }, { t: "Go there", f: function () { jumpTo(decodeURIComponent(u.slice(1))); } }]
			: [{ head: "Link" }, { note: u.replace(/^mailto:/i, "") }, { t: /^mailto:/i.test(u) ? "Copy address" : "Copy link", f: function () { copyLink(u); } }, { t: "Open link ↗", f: function () { window.open(a.href, "_blank", "noopener"); } }];
		if (tx && !inside) it.push({ t: "Change the words or address…", f: function () { editLink(a); } });
		if (tx) it.push({ t: "Remove the link, keep the words", f: change(function () { while (a.firstChild) a.parentNode.insertBefore(a.firstChild, a); a.remove(); }) });
		menuAt(at, it);
	}
	blocksEl.addEventListener("contextmenu", function (e) {
		if (e.shiftKey || barrelPrev || now() - penSeen < 1500) return; var t = picOf(e.target);
		if (!t) { var lk = e.target.closest(".nt-tx a[href], a.nt-card"); if (lk) { e.preventDefault(); e.stopPropagation(); linkMenu(lk, { x: e.clientX, y: e.clientY }); } return; }
		e.preventDefault(); e.stopPropagation(); picMenu(t, { x: e.clientX, y: e.clientY });
	});
	picBox.addEventListener("click", function (e) { var b = e.target.closest("[data-p]"); if (!b || !picSel) return; e.stopPropagation(); if (b.dataset.p === "edit") editPicture(picSel); else picMenu(picSel, b); });
	picBox.addEventListener("pointerdown", function (e) {
		e.stopPropagation(); var g = e.target.closest("[data-c]"), t = picSel; if (!g || !t || e.button !== 0) return; e.preventDefault();
		picStart(t); var c = g.dataset.c, s = toPage(e), w0 = t.el.offsetWidth, h0 = t.el.offsetHeight, x0 = t.b.x, y0 = t.b.y, moved = false; g.setPointerCapture(e.pointerId);
		if (!t.inline) { w0 = t.b.w; h0 = t.b.h || t.blk.offsetHeight; t.b.h = h0; }
		function mv(ev) {
			var p = toPage(ev), dx = (p.x - s.x) * (/e/.test(c) ? 1 : -1), dy = (p.y - s.y) * (/s/.test(c) ? 1 : -1); if (!moved && Math.abs(dx) + Math.abs(dy) < 2) return; moved = true;
			if (t.inline) picSize(t, w0 + dx);
			else {
				t.b.w = w0; t.b.h = h0; if (ev.shiftKey) { t.b.w = Math.max(24, Math.round(w0 + dx)); t.b.h = Math.max(24, Math.round(h0 + dy)); } else picSize(t, w0 + (Math.abs(dx) * h0 > Math.abs(dy) * w0 ? dx : dy * w0 / h0));
				t.b.x = /w/.test(c) ? Math.max(0, x0 + w0 - t.b.w) : x0; t.b.y = /n/.test(c) ? Math.max(0, y0 + h0 - t.b.h) : y0; placeBlock(t.blk, t.b);
			}
			placePic();
		}
		function up() { g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up); if (moved) picDone(t); else dropSnap(); placePic(); }
		g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
	});
	document.addEventListener("pointerdown", function (e) { if (picSel && !e.target.closest('.nt-picsel, .nt-ctx, .nt-bh, [data-cmd="ntIndent"], [data-cmd="ntOutdent"]') && e.target !== picSel.el) pickPic(null); }, true);
	blocksEl.addEventListener("input", function () { if (picSel) pickPic(null); });
	document.addEventListener("keydown", function (e) {
		if (!picSel || !root.isConnected || !$("nt-keysp").hidden || e.target.closest && e.target.closest("input, textarea, select, .nt-ctx, dialog")) return;
		var t = picSel, mod = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey, k = e.key.toLowerCase();
		if (/^(control|shift|alt|meta|capslock|f\d+)$/.test(k)) return;
		if (k === "delete" || k === "backspace") picDel(t); else if (k === "escape") pickPic(null);
		else if (mod && k === "c") { clip = null; picCopy(t); } else if (mod && k === "x") { clip = null; picCopy(t).then(function (ok) { if (ok && t.el.isConnected) picDel(t); }); }
		else if (k === "tab" && !mod && !e.altKey) picIndent(t, e.shiftKey);
		else { pickPic(null); return; }
		e.preventDefault(); e.stopPropagation();
	}, true);

	/* ---------- text format ---------- */
	/* the link the cursor is in, or the one the selected words belong to */
	function linkAtRange(rg, tx) {
		function up(n) { var a = n && (n.nodeType === 1 ? n : n.parentNode).closest("a[href]"); return a && tx.contains(a) ? a : null; }
		var a = up(rg.startContainer), b = up(rg.endContainer); if (a && (a === b || rg.collapsed)) return a; if (rg.collapsed) return null;
		var l = Array.prototype.filter.call(tx.querySelectorAll("a[href]"), function (x) { var r = document.createRange(); r.selectNodeContents(x); return x.textContent && rg.compareBoundaryPoints(Range.END_TO_START, r) < 0 && rg.compareBoundaryPoints(Range.START_TO_END, r) > 0; });
		return l.length === 1 && rg.toString().trim() === l[0].textContent.trim() ? l[0] : null;
	}
	function editing() { var a = document.activeElement; return a && a.classList && a.classList.contains("nt-tx") ? a : null; }
	$("nt-fmt").addEventListener("mousedown", function (e) { if (e.target.closest("button")) e.preventDefault(); });
	$("nt-fmt").addEventListener("click", function (e) {
		var b = e.target.closest("[data-cmd]"); if (!b) return;
		if (picSel && /^nt(In|Out)dent$/.test(b.dataset.cmd)) { picIndent(picSel, b.dataset.cmd === "ntOutdent"); return; }
		var tx = editing(); if (!tx) { toast("Click in a text box first."); return; }
		if (b.dataset.cmd === "link") {
			var sl = getSelection(), rg = sl.rangeCount ? sl.getRangeAt(0).cloneRange() : null;
			var la = rg && linkAtRange(rg, tx); if (la) { editLink(la); return; }
			var w0 = rg ? rg.toString().replace(/\u200B/g, "") : "", many = /\n/.test(w0) || rg && !rg.collapsed && (!w0.trim() || rg.cloneContents().querySelector("img, div, li, .nt-eq"));   // more than words on one line: only the address
			var spot = rg && rangeSpot(rg, tx);
			ask({ title: "Link", text: many ? "Address for what is selected:" : "", words: many ? null : w0, value: "https://", ok: "Add link", refocus: false }).then(function (r) {
				var u = many || r == null ? r : r.url, nw = many || r == null ? w0 : r.words.trim();
				var ky = window.scrollY, kt = scroll.scrollTop; tx.focus({ preventScroll: true }); if (rg) { spotRange(spot); var s2 = getSelection(); s2.removeAllRanges(); s2.addRange(rg); } window.scrollTo(window.scrollX, ky); scroll.scrollTop = kt;
				if (!(u || "").trim()) return; u = linkUrl(u);
				if (!u) { toast("That is not a web address."); return; }
				/* words with an address in them, which has become a link of its own meanwhile: one link takes the place of all of it */
				capText(tx);
				if (!many && (rg && rg.collapsed || nw !== w0.trim() && nw || rg.cloneContents().querySelector("a") || linkAtRange(rg, tx))) document.execCommand("insertHTML", false, '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(nw || u) + "</a>" + (rg && rg.collapsed ? "&nbsp;" : ""));
				else document.execCommand("createLink", false, u);
				syncText(tx.closest(".nt-blk")); touchPage(true);
			});
		}
		else if (b.dataset.cmd === "ntIndent" || b.dataset.cmd === "ntOutdent") indentText(b.dataset.cmd === "ntOutdent");
		else if (b.dataset.cmd === "superscript" || b.dataset.cmd === "subscript") scriptText(b.dataset.cmd);
		else document.execCommand(b.dataset.cmd, false, null);
	});
	/* a zero-width space holds the caret in a new spot (outside a sup, inside a new size / font span) until the next typed character,
	   which takes its place; syncText never saves it and leaving the box removes any left over */
	function dropZw(tx, t) {
		tx.addEventListener("input", function drop(ev) {
			if (ev && /^format/.test(ev.inputType || "")) return;
			tx.removeEventListener("input", drop);
			if (!t.parentNode || t.nodeValue.charAt(0) !== "\u200B") return;
			var s2 = getSelection(), at = s2.anchorNode === t ? s2.anchorOffset : -1;
			if (t.nodeValue.length === 1) { if (at < 0) { t.remove(); syncText(tx.closest(".nt-blk")); } return; } t.deleteData(0, 1);
			if (at > 0) { var r2 = document.createRange(); r2.setStart(t, at - 1); r2.collapse(true); s2.removeAllRanges(); s2.addRange(r2); }
			syncText(tx.closest(".nt-blk"));
		});
	}
	function stripZw(tx) {
		var w = document.createTreeWalker(tx, NodeFilter.SHOW_TEXT), n, list = [];
		while ((n = w.nextNode())) if (n.nodeValue.indexOf("\u200B") >= 0) list.push(n);
		list.forEach(function (t) { t.nodeValue = t.nodeValue.replace(/\u200B/g, ""); var p = t.parentNode; if (!t.nodeValue) { t.remove(); if (p && p !== tx && p.tagName === "SPAN" && !p.textContent && !p.querySelector("img,br")) p.remove(); } });
	}
	/* superscript / subscript: turning one on turns the other off (the browser would nest <sub><sup>) */
	function scriptText(cmd) {
		var tx = editing(), r = caretRange(), tag = cmd === "superscript" ? "SUP" : "SUB";
		if (tx && r && r.collapsed && tx.contains(r.startContainer)) {
			/* caret only: Chrome nests tags when toggling here, so step out of a sup / sub by hand */
			var n = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentNode, el = null;
			for (; n && n !== tx; n = n.parentNode) if (n.tagName === "SUP" || n.tagName === "SUB") el = n;
			if (el) {
				var rest = document.createRange(); rest.setStart(r.startContainer, r.startOffset); rest.setEnd(el, el.childNodes.length);
				var frag = rest.extractContents(), after = el.nextSibling;
				if (frag.textContent) { var cl = el.cloneNode(false); cl.appendChild(frag); el.parentNode.insertBefore(cl, after); after = cl; }
				var t = document.createTextNode("\u200B"); el.parentNode.insertBefore(t, after);
				var nr = document.createRange(); nr.setStart(t, 1); nr.collapse(true); var sl = getSelection(); sl.removeAllRanges(); sl.addRange(nr);
				if (!el.textContent) el.remove();
				dropZw(tx, t);
				if (el.tagName !== tag) document.execCommand(cmd, false, null);
			} else document.execCommand(cmd, false, null);
		} else {
			var other = cmd === "superscript" ? "subscript" : "superscript";
			try { if (document.queryCommandState(other)) document.execCommand(other, false, null); } catch (e) {}
			document.execCommand(cmd, false, null);
		}
		if (tx) { syncText(tx.closest(".nt-blk")); touchPage(true); }
	}
	/* ---------- font and exact size (pt, like Word / OneNote; stored as px spans marked data-fs / data-ff) ---------- */
	var fmtTx = null, fmtRange = null, FC = window.MESFontCat, fontBox = $("nt-fsz"), fontName = $("nt-ffname");
	document.addEventListener("selectionchange", function () {
		var tx = editing(); if (!tx) return; var sl = getSelection(); if (!sl.rangeCount) return; var r = sl.getRangeAt(0); if (!tx.contains(r.startContainer)) return;
		fmtTx = tx; fmtRange = r.cloneRange(); showFmt(r, tx);
	});
	function ptOf(px) { return Math.round(px * 0.75 * 10) / 10; }
	function showFmt(r, tx) {
		var el = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentNode; if (!el || !el.isConnected) return;
		var cs = getComputedStyle(el);
		if (document.activeElement !== fontBox) fontBox.value = String(ptOf(parseFloat(cs.fontSize) || 16));
		if ($("nt-fszmenu").hidden) tszC.set(ptOf(parseFloat(cs.fontSize) || 16));
		var own = el.closest("[data-ff]"); fontName.textContent = own && tx.contains(own) && FC ? FC.familyOf(own.style.fontFamily) || "Default font" : "Default font";
		fontName.style.fontFamily = own && tx.contains(own) ? own.style.fontFamily : "";
	}
	function backToText() {
		if (!fmtTx || !fmtTx.isConnected || !fmtRange) { toast("Click in a text box first."); return null; }
		var ky = window.scrollY, kt = scroll.scrollTop; fmtTx.focus({ preventScroll: true }); var sl = getSelection(); sl.removeAllRanges(); sl.addRange(fmtRange);
		window.scrollTo(window.scrollX, ky); scroll.scrollTop = kt; return fmtTx;
	}
	function caretSpan(tx, prop, val, mark) {
		var r = getSelection().getRangeAt(0), here = r.startContainer.nodeType === 3 ? r.startContainer.parentNode : r.startContainer;
		if (here && here.tagName === "SPAN" && here !== tx && here.textContent === "\u200B") { here.style.setProperty(prop, val); here.setAttribute(mark, "1"); return; }
		var sp = document.createElement("span"); sp.style.setProperty(prop, val); sp.setAttribute(mark, "1"); var t = document.createTextNode("\u200B"); sp.appendChild(t);
		r.insertNode(sp); setCaret(t, 1); dropZw(tx, t);
	}
	function selectNodes(list) { if (!list.length) return; var r = document.createRange(); r.setStartBefore(list[0]); r.setEndAfter(list[list.length - 1]); var sl = getSelection(); sl.removeAllRanges(); sl.addRange(r); }
	function afterFmt(tx) { followText(tx, ""); var sl = getSelection(); if (sl.rangeCount) fmtRange = sl.getRangeAt(0).cloneRange(); syncText(tx.closest(".nt-blk")); touchPage(true); layout(); }
	function applySize(pt) {
		pt = Math.max(0.5, Math.min(1000, Math.round(pt * 10) / 10)); var tx = backToText(); if (!tx) return; var px = Math.round(pt * 4 / 3 * 100) / 100 + "px";
		if (getSelection().getRangeAt(0).collapsed) { caretSpan(tx, "font-size", px, "data-fs"); afterFmt(tx); return; }
		document.execCommand("styleWithCSS", false, false); document.execCommand("fontSize", false, "7");
		var made = [];
		tx.querySelectorAll('font[size="7"]').forEach(function (f) {
			var sp = document.createElement("span"); sp.style.fontSize = px; sp.setAttribute("data-fs", "1"); if (f.getAttribute("face")) { sp.style.fontFamily = f.getAttribute("face"); sp.setAttribute("data-ff", "1"); }
			if (f.style.cssText) sp.style.cssText += ";" + f.style.cssText.replace(/font-size[^;]*;?/g, ""); if (f.getAttribute("color")) sp.style.color = f.getAttribute("color");
			while (f.firstChild) sp.appendChild(f.firstChild); f.replaceWith(sp); made.push(sp);
			sp.querySelectorAll("[style]").forEach(function (d) { d.style.removeProperty("font-size"); d.removeAttribute("data-fs"); if (!d.getAttribute("style")) d.removeAttribute("style"); });
			sp.querySelectorAll("font[size]").forEach(function (ff) { ff.removeAttribute("size"); });
		});
		selectNodes(made); afterFmt(tx);
	}
	/* the ▾ next to the box: quick sizes and a slider; the words change when it is let go */
	var tszC = window.MESSize.create({ label: "Text size", unit: "pt", lo: 0.5, hi: 1000, value: 12, presets: [6, 9, 12, 18, 28, 48, 96, 200].map(function (v) { return [String(v), v]; }),
		onInput: function (v) { window.MESSize.ghost(stage, v * 4 / 3 * ui.z, { kind: "text", color: "#6d3fc4", label: window.MESSize.fmt(v) + " pt" }); },
		onChange: function (v) { fontBox.value = window.MESSize.fmt(v); applySize(v); } });
	$("nt-fszmenu").appendChild(tszC.el);
	fontBox.addEventListener("change", function () { var v = parseFloat(String(this.value).replace(",", ".")); if (v > 0) applySize(v); });
	fontBox.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); var v = parseFloat(String(this.value).replace(",", ".")); if (v > 0) applySize(v); } else if (e.key === "Escape") { e.preventDefault(); backToText(); } });
	/* Google Fonts used in a note are loaded when it shows; the browser keeps them */
	var gLoaded = {};
	function loadFont(name) {
		if (!FC || !name || gLoaded[name] || !FC.googleCat(name)) return; gLoaded[name] = 1;
		var urls = FC.googleUrls(name), i = 0;
		(function next() { if (i >= urls.length) return; var l = document.createElement("link"); l.rel = "stylesheet"; l.href = urls[i++]; l.onerror = function () { l.remove(); next(); }; document.head.appendChild(l); })();
	}
	function loadUsedFonts(tx) { if (FC) tx.querySelectorAll("[data-ff]").forEach(function (el) { loadFont(FC.familyOf(el.style.fontFamily)); }); }
	function applyFont(f) {
		var tx = backToText(); if (!tx) return; var r = getSelection().getRangeAt(0);
		if (!f) {   // back to the Notes font
			if (r.collapsed) { caretSpan(tx, "font-family", getComputedStyle(tx).fontFamily, "data-ff"); afterFmt(tx); return; }
			tx.querySelectorAll("[data-ff]").forEach(function (el) { if (r.intersectsNode(el)) { el.style.removeProperty("font-family"); el.removeAttribute("data-ff"); if (!el.getAttribute("style")) el.removeAttribute("style"); } });
			afterFmt(tx); return;
		}
		var stk = FC.stack(f.name, f.cat); if (f.src === "google") loadFont(f.name);
		if (r.collapsed) caretSpan(tx, "font-family", stk, "data-ff");
		else { document.execCommand("styleWithCSS", false, true); document.execCommand("fontName", false, stk); tx.querySelectorAll('[style*="font-family"]').forEach(function (el) { el.setAttribute("data-ff", "1"); }); }
		fontRecent = FC.pushRecent(fontRecent, f.name, 8); try { localStorage.setItem("mes-notes:fonts", JSON.stringify(fontRecent)); } catch (e) {}
		afterFmt(tx); fontName.textContent = f.name; fontName.style.fontFamily = stk;
	}
	/* the font list: fonts on this computer (found by measuring, like /fonts) + Google Fonts, each drawn in itself */
	var fontRecent = []; try { fontRecent = JSON.parse(localStorage.getItem("mes-notes:fonts") || "[]") || []; } catch (e) {}
	var fontAll = null, ffPop = null, ffSrc = "all", ffSel = 0, ffRows = [];
	function fontList() {
		if (fontAll) return fontAll; fontAll = [];
		var c = document.createElement("canvas").getContext("2d"), probe = "mmmmmmmmmmlliWQ@#0123ÆÖ", base = {};
		["monospace", "serif", "sans-serif"].forEach(function (g) { c.font = "40px " + g; base[g] = c.measureText(probe).width; });
		FC.LOCAL.forEach(function (x) {
			if (FC.SYMBOL.test(x[0])) return;
			var on = ["monospace", "serif", "sans-serif"].some(function (g) { c.font = "40px " + FC.quote(x[0]) + ", " + g; return Math.abs(c.measureText(probe).width - base[g]) > 0.5; });
			if (on) fontAll.push({ name: x[0], cat: x[1], src: "local" });
		});
		var have = {}; fontAll.forEach(function (f) { have[f.name.toLowerCase()] = 1; });
		FC.GOOGLE.forEach(function (x) { if (!have[x[0].toLowerCase()]) fontAll.push({ name: x[0], cat: x[1], src: "google" }); });
		return fontAll;
	}
	var pvDone = {};
	function previewRows() {
		if (!ffPop || ffPop.hidden) return; var list = ffPop.querySelector(".nt-fflist"), lr = list.getBoundingClientRect();
		ffRows.forEach(function (row) {
			var f = row.__f; if (!f || f.src !== "google" || pvDone[f.name]) return; var rr = row.getBoundingClientRect(); if (rr.bottom < lr.top - 80 || rr.top > lr.bottom + 80) return;
			pvDone[f.name] = 1; var alias = FC.safeFamily("MESnt", f.name);
			fetch(FC.googleUrls(f.name, f.name)[0]).then(function (x) { return x.text(); }).then(function (css) {
				var u = FC.firstFontUrl(css); if (!u) return; var ff = new FontFace(alias, "url(" + u + ")"); return ff.load().then(function (l) { document.fonts.add(l); ffRows.forEach(function (rw) { if (rw.__f === f) rw.querySelector("b").style.fontFamily = "'" + alias + "', " + (FC.GENERIC[f.cat] || "sans-serif"); }); });
			}).catch(function () {});
		});
	}
	function paintFonts() {
		var q = ffPop.querySelector(".nt-ffq").value.trim().toLowerCase(), words = q ? q.split(/\s+/) : [], list = ffPop.querySelector(".nt-fflist"), all = fontList();
		var pick = all.filter(function (f) { if (ffSrc !== "all" && f.src !== ffSrc) return false; var hay = (f.name + " " + f.cat).toLowerCase(); return words.every(function (w) { return hay.indexOf(w) >= 0; }); });
		var rec = !words.length && ffSrc === "all" ? fontRecent.map(function (n) { return all.filter(function (f) { return f.name === n; })[0]; }).filter(Boolean) : [];
		list.innerHTML = ""; ffRows = [];
		function head(t) { var h = document.createElement("div"); h.className = "nt-ffhead"; h.textContent = t; list.appendChild(h); }
		function row(f) {
			var b = document.createElement("button"); b.type = "button"; b.className = "nt-ffrow"; b.__f = f;
			var nm = document.createElement("b"); nm.textContent = f ? f.name : "Default font (Notes)"; if (f && f.src === "local") nm.style.fontFamily = FC.stack(f.name, f.cat);
			var sm = document.createElement("small"); sm.textContent = f ? (f.src === "google" ? "Google Fonts" : "on this computer") : ""; b.appendChild(nm); b.appendChild(sm);
			if (f && fontName.textContent === f.name) b.classList.add("is-on");
			list.appendChild(b); ffRows.push(b);
		}
		if (!words.length) row(null);
		if (rec.length) { head("Recently used"); rec.forEach(row); head("All fonts"); }
		pick.forEach(row);
		if (!pick.length) { var e = document.createElement("div"); e.className = "nt-ffhead"; e.textContent = "No font has that name."; list.appendChild(e); }
		ffSel = 0; markSel(); requestAnimationFrame(previewRows);
	}
	function markSel() { ffRows.forEach(function (r, i) { r.classList.toggle("is-cur", i === ffSel); }); var c = ffRows[ffSel]; if (c) c.scrollIntoView({ block: "nearest" }); }
	function closeFonts() { if (ffPop) ffPop.hidden = true; }
	function openFonts() {
		if (!FC) { toast("The font list did not load."); return; }
		if (!ffPop) {
			ffPop = document.createElement("div"); ffPop.className = "nt-ffpop"; ffPop.setAttribute("role", "dialog"); ffPop.setAttribute("aria-label", "Fonts");
			ffPop.innerHTML = '<input class="nt-ffq" type="search" placeholder="Search fonts…" aria-label="Search fonts"><div class="nt-ffchips"><button type="button" data-src="all" aria-pressed="true">All</button><button type="button" data-src="local" aria-pressed="false">On this computer</button><button type="button" data-src="google" aria-pressed="false">Google Fonts</button></div><div class="nt-fflist" role="listbox"></div><div class="nt-ffnote">Google Fonts load from Google the first time you use one. Fonts on this computer only look the same on computers that have them.</div>';
			$("nt").appendChild(ffPop);
			var q = ffPop.querySelector(".nt-ffq"), list = ffPop.querySelector(".nt-fflist"), tm = 0;
			q.addEventListener("input", function () { clearTimeout(tm); tm = setTimeout(paintFonts, 120); });
			q.addEventListener("keydown", function (e) {
				e.stopPropagation();
				if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); ffSel = Math.max(0, Math.min(ffRows.length - 1, ffSel + (e.key === "ArrowDown" ? 1 : -1))); markSel(); }
				else if (e.key === "Enter") { e.preventDefault(); var c = ffRows[ffSel]; if (c) { closeFonts(); applyFont(c.__f); } }
				else if (e.key === "Escape") { e.preventDefault(); closeFonts(); backToText(); }
			});
			ffPop.querySelector(".nt-ffchips").addEventListener("click", function (e) { var b = e.target.closest("[data-src]"); if (!b) return; ffSrc = b.dataset.src; this.querySelectorAll("[data-src]").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); }); paintFonts(); });
			list.addEventListener("mousedown", function (e) { if (e.target.closest(".nt-ffrow")) e.preventDefault(); });
			list.addEventListener("click", function (e) { var b = e.target.closest(".nt-ffrow"); if (!b) return; closeFonts(); applyFont(b.__f); });
			list.addEventListener("scroll", function () { requestAnimationFrame(previewRows); });
			document.addEventListener("pointerdown", function (e) { if (ffPop && !ffPop.hidden && !ffPop.contains(e.target) && !e.target.closest("#nt-ffbtn")) closeFonts(); }, true);
		}
		var br = $("nt-ffbtn").getBoundingClientRect(), nr = $("nt").getBoundingClientRect();
		ffPop.hidden = false; ffPop.style.left = Math.max(4, Math.min(br.left - nr.left, nr.width - ffPop.offsetWidth - 4)) + "px"; ffPop.style.top = (br.bottom - nr.top + 4) + "px";
		ffPop.querySelector(".nt-ffq").value = ""; paintFonts(); ffPop.querySelector(".nt-ffq").focus();
	}
	$("nt-ffbtn").addEventListener("click", function () { if (ffPop && !ffPop.hidden) closeFonts(); else openFonts(); });

	/* indent / outdent like OneNote: list items nest (browser indent), other lines move 30px in or out (margin-left, kept by sanitize).
	   A line is what the person sees as one, not the browser's block: pasted pages often have a whole article, pictures and all, inside one
	   <div>, or lines parted by <br> only. linesAt() finds the lines the selection touches, asLine() gives one a block of its own. */
	var BLK = /^(DIV|P|H[1-6]|PRE|BLOCKQUOTE|UL|OL|LI|TABLE|TBODY|THEAD|TR|TD|TH|HR|SECTION|ARTICLE|FIGURE|CENTER)$/, BLKQ = "div,p,h1,h2,h3,h4,h5,h6,pre,blockquote,ul,ol,table,hr,section,article,figure,center";
	function isPic(n) { return n.nodeType === 1 && (n.tagName === "IMG" || !!n.querySelector("img")); }
	function linesAt(tx, r, pic) {
		var out = [];
		function flush(box, run) {
			if (!run.length) return []; var last = run[run.length - 1], br = last.nodeName === "BR";
			if (!br && !run.some(function (n) { return isPic(n) || /[^ \t\r\n]/.test(n.textContent) || n.nodeName === "BR"; })) return [];   // only the spaces between two blocks
			var a = document.createRange(); a.setStartBefore(run[0]); if (br) a.setEndBefore(last); else a.setEndAfter(last);
			var s = a.compareBoundaryPoints(Range.END_TO_START, r), e = a.compareBoundaryPoints(Range.START_TO_END, r);   // a's start against r's end, a's end against r's start
			return (r.collapsed ? s <= 0 && e >= 0 : run.length === 1 && br ? s < 0 && e >= 0 : s < 0 && e > 0) ? [{ box: box, run: run }] : [];
		}
		(function walk(box) {
			var run = [], runs = 0, mixed = false, got = [];
			function end() { if (run.length) { runs++; got = got.concat(flush(box, run)); run = []; } }
			Array.prototype.slice.call(box.childNodes).forEach(function (n) {
				var el = n.nodeType === 1, tag = el ? n.tagName : "";
				if (el && (BLK.test(tag) || n.querySelector(BLKQ))) { end(); mixed = true; if (r.intersectsNode(n) && !/^(UL|OL|TABLE|HR)$/.test(tag)) walk(n); return; }
				/* a picture that sits on a line by itself, though no line break parts it from the words before or after */
				if (pic && el && n.contains(pic) && !n.textContent.trim()) {
					var q = pic.getBoundingClientRect(), c = document.createRange();
					if (run.length) { c.setStartBefore(run[0]); c.setEndAfter(run[run.length - 1]); if (c.getBoundingClientRect().bottom <= q.top + 6) end(); }
					run.push(n); var nx = n.nextSibling; if (nx && nx.nodeName !== "BR") { c.selectNode(nx); var z = c.getClientRects()[0]; if (z && z.top >= q.bottom - 6) end(); }
					return;
				}
				run.push(n); if (tag === "BR") end();
			});
			end();
			if (!box.childNodes.length && r.intersectsNode(box)) got.push({ box: box, run: [], all: true });
			if (box !== tx && BLK.test(box.tagName) && !mixed && runs === 1) got.forEach(function (g) { g.all = true; });
			out = out.concat(got);
		})(tx);
		return out;
	}
	function asLine(l) {
		if (l.all) return l.box;
		var d, last = l.run[l.run.length - 1], first = l.run[0];
		if (/^(P|H[1-6]|PRE)$/.test(l.box.tagName)) {   // no block may sit inside these: they are cut in up to three
			var tail = l.box.cloneNode(false); d = l.box.cloneNode(false); tail.removeAttribute("id"); d.removeAttribute("id");
			while (last.nextSibling) tail.appendChild(last.nextSibling); l.box.after(d); if (tail.childNodes.length) d.after(tail);
			l.run.forEach(function (n) { d.appendChild(n); }); if (!l.box.childNodes.length) { if (l.box.id) d.id = l.box.id; l.box.remove(); }
		} else { d = document.createElement("div"); first.parentNode.insertBefore(d, first); l.run.forEach(function (n) { d.appendChild(n); }); }
		if (l.run.length > 1 && last.nodeName === "BR") last.remove();   // the block ends the line now
		return d;
	}
	function moveLeft(c, out) {
		var m = Math.max(0, Math.min(600, (Math.round((parseFloat(c.style.marginLeft) || 0) / 30) + (out ? -1 : 1)) * 30));
		c.style.marginLeft = m ? m + "px" : ""; if (!c.getAttribute("style")) c.removeAttribute("style");
	}
	function indentText(out, pic) {
		var tx = editing(), r = caretRange(); if (!tx) return false;
		if (pic) { r = document.createRange(); r.selectNode(pic); }
		if (!r || !tx.contains(r.startContainer)) return false;
		if (inList(r.startContainer, tx)) { document.execCommand(out ? "outdent" : "indent"); return true; }
		var ls = linesAt(tx, r, pic); if (!ls.length) return false;
		function own(l) { return l.all && parseFloat(l.box.style.marginLeft) > 0; }
		/* back out: a line's own indent first, else that of the box around it (a whole part that was moved in before) */
		var boxes = []; if (out) { if (!ls.some(own)) ls.forEach(function (l) { for (var p = l.all ? l.box.parentNode : l.box; p && p !== tx; p = p.parentNode) if (parseFloat(p.style.marginLeft) > 0) { if (boxes.indexOf(p) < 0) boxes.push(p); break; } }); ls = ls.filter(own); if (!ls.length && !boxes.length) return true; }
		capText(tx); snap();
		/* moving nodes resets the selection: its two ends are remembered as places in the nodes themselves */
		var sel0 = caretRange(); function keep(n, o) { if (n.nodeType === 3 || !n.childNodes.length) return { n: n, o: o }; var c = n.childNodes[o]; if (c && !(c.nodeName === "BR" && o > 0 && n.childNodes[o - 1].nodeName !== "BR")) return { b: c }; return { a: n.childNodes[o - 1] }; }
		var k1 = sel0 && tx.contains(sel0.startContainer) && keep(sel0.startContainer, sel0.startOffset), k2 = k1 && keep(sel0.endContainer, sel0.endOffset);
		ls.map(asLine).concat(boxes).forEach(function (c) { moveLeft(c, out); });
		if (k1) {
			var nr = document.createRange(), put = function (k, w) { var x = k.n || k.b || k.a; if (!x || !tx.contains(x)) return; if (k.n) nr[w](k.n, k.o); else nr[w + (k.b ? "Before" : "After")](x); };
			nr.selectNodeContents(tx); nr.collapse(true); put(k1, "setStart"); if (sel0.collapsed) nr.collapse(true); else put(k2, "setEnd"); var sl = getSelection(); sl.removeAllRanges(); sl.addRange(nr);
		}
		tx.dispatchEvent(new Event("input", { bubbles: true })); syncText(tx.closest(".nt-blk")); touchPage(true); ownStep(tx);
		return true;
	}
	$("nt-block").addEventListener("change", function () { var tx = editing(); if (tx) document.execCommand("formatBlock", false, this.value); this.value = "div"; });
	var keepRange = null;
	["nt-fc", "nt-hc"].forEach(function (id) {
		$(id).addEventListener("pointerdown", function () { var s = getSelection(); keepRange = s.rangeCount ? s.getRangeAt(0).cloneRange() : null; });
		$(id).addEventListener("change", function () {
			var r = keepRange; if (!r) return; var tx = r.startContainer.parentElement && r.startContainer.parentElement.closest(".nt-tx"); if (!tx) return;
			tx.focus(); var s = getSelection(); s.removeAllRanges(); s.addRange(r);
			document.execCommand("styleWithCSS", false, true); document.execCommand(id === "nt-fc" ? "foreColor" : "hiliteColor", false, this.value);
		});
	});

	/* ---------- symbols (main_js/symbol-picker.js) ---------- */
	SY = window.MESSymbols ? MESSymbols.attach({ root: root, button: $("nt-symbtn"), area: stage, ready: function () { closeMenus(); if (!page) toast("Make a page first."); return !!page; },
		before: function (el) { if (el.classList.contains("nt-tx")) capText(el); },
		fallback: function (c) { if (!page) return; var s = spot(), el = newTextAt({ x: s.x + 6, y: s.y + 12 }); document.execCommand("insertText", false, c); syncText(el); touchPage(true); } }) : null;
	/* ---------- insert ---------- */
	$("nt-insmenu").addEventListener("click", function (e) {
		var b = e.target.closest("[data-ins]"); if (!b) return; closeMenus();
		if (!page) { toast("Make a page first."); return; }
		var k = b.dataset.ins;
		if (k === "text") { var s = spot(); newTextAt({ x: s.x + 6, y: s.y + 12 }); }
		else if (k === "img") $("nt-fimg").click();
		else if (k === "video") $("nt-fvid").click();
		else if (k === "pdf") $("nt-fpdf").click();
		else if (k === "math") editMath(null);
		else if (k === "symbol") { if (SY) SY.open($("nt-insbtn")); }
		else if (k === "space") { snap(); var y = scroll.scrollTop / ui.z + stage.clientHeight / ui.z / 2; page.blocks.forEach(function (x) { if (x.y > y) x.y += 300; }); page.ink.forEach(function (s) { if (N.strokeBox(s).y > y) { for (var i = 1; i < s.p.length; i += 3) s.p[i] += 300; s._b = null; } }); renderPage(); touchPage(true); toast("Moved everything below the middle of the screen down."); }
		else if (k === "link") { ask({ title: "Video or link", text: "Paste a link: YouTube, Vimeo, Odysee, Rumble (embed link) or any web page.", placeholder: "https://", ok: "Add" }).then(function (u) { if (u && u.trim()) addLink(u.trim()); }); }
	});
	function addLink(u) {
		var e = N.embedFor(u); if (!e) { toast("That is not a web link."); return; }
		var s = spot(); addBlock(e.src ? { t: "embed", url: e.url, x: s.x, y: s.y, w: 560, h: 315 } : { t: "embed", url: e.url, name: e.host, x: s.x, y: s.y, w: 420, h: 66 }, true);
	}
	function imgSize(blob) { return new Promise(function (res) { var u = URL.createObjectURL(blob), im = new Image(); im.onload = function () { res({ w: im.naturalWidth, h: im.naturalHeight }); URL.revokeObjectURL(u); }; im.onerror = function () { res({ w: 600, h: 400 }); }; im.src = u; }); }
	function addImages(files, at) {
		var s = at || spot(), y = s.y;
		return Array.prototype.reduce.call(files, function (pr, f) {
			return pr.then(function () {
				return Promise.all([addBlob(f), imgSize(f)]).then(function (r) {
					var w = Math.min(r[1].w, 720), h = Math.round(w * r[1].h / r[1].w);
					addBlock({ t: "img", key: r[0], name: f.name || "picture", x: s.x, y: y, w: w, h: h }, true); y += h + 16; lastSpot = { x: s.x, y: y };
				});
			});
		}, Promise.resolve());
	}
	$("nt-fimg").onchange = function () { var fs = Array.prototype.slice.call(this.files), t = txSpot; this.value = ""; if (!fs.length) return; if (t && t.tx.isConnected) picsIn(t.tx, fs, t.r); else addImages(fs); };
	$("nt-fvid").onchange = function () {
		var f = this.files[0]; this.value = ""; if (!f) return;
		var s = spot(); addBlob(f).then(function (key) { addBlock({ t: "video", key: key, name: f.name, x: s.x, y: s.y, w: 640, h: 360 }, true); });
	};
	$("nt-fpdf").onchange = function () { var f = this.files[0]; this.value = ""; if (f) api.pdfToPage(f, page, spot()); };
	/* drop and paste anywhere on the page */
	stage.addEventListener("dragover", function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, "Files") >= 0) e.preventDefault(); });
	stage.addEventListener("drop", function (e) {
		var fs = e.dataTransfer && e.dataTransfer.files; if (!fs || !fs.length || !page) return; e.preventDefault();
		var p = toPage(e), imgs = [], other = [];
		Array.prototype.forEach.call(fs, function (f) { (/^image\//.test(f.type) ? imgs : other).push(f); });
		var on = imgs.length && e.target.closest && e.target.closest(".nt-tx"), r = on && document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
		if (r && on.contains(r.startContainer)) picsIn(on, imgs, r); else if (imgs.length) addImages(imgs, p);   // dropped on a text box: into the text there
		other.forEach(function (f) {
			if (/^video\//.test(f.type)) addBlob(f).then(function (key) { addBlock({ t: "video", key: key, name: f.name, x: p.x, y: p.y, w: 640, h: 360 }, true); });
			else if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) api.pdfToPage(f, page, p);
			else if (window.NTImportFiles) window.NTImportFiles([f]);
		});
	});
	document.addEventListener("paste", function (e) {
		if (!page || e.target.closest && e.target.closest("input, textarea, .nt-tx, .nt-pop") || !root.contains(document.activeElement) && document.activeElement !== document.body) return;
		var cd = e.clipboardData; if (!cd) return;
		var files = Array.prototype.filter.call(cd.files || [], function (f) { return /^image\//.test(f.type); });
		if (files.length) { e.preventDefault(); addImages(files); return; }
		var t = (cd.getData("text/plain") || "").trim(), eqm = /data-tex="([^"]+)"/.exec(cd.getData("text/html") || "");
		if (eqm && /^\$\$[\s\S]+\$\$$/.test(t)) { e.preventDefault(); var sp = spot(); addBlock({ t: "math", tex: t.slice(2, -2), x: sp.x, y: sp.y, w: 420 }, true); return; }
		if (/^https?:\/\/\S+$/.test(t)) { e.preventDefault(); addLink(t); return; }
		if (clip && !t) { e.preventDefault(); pasteClip(30); return; }
		if (t) { e.preventDefault(); var s = spot(); var el = newTextAt({ x: s.x + 6, y: s.y + 12 }); document.execCommand("insertText", false, t); syncText(el); touchPage(true); }
	});

	/* ---------- equations ---------- */
	var mjP = null;
	function mathjax() {
		if (window.MathJax && window.MathJax.tex2svg) return Promise.resolve(window.MathJax);
		if (mjP) return mjP;
		mjP = new Promise(function (res, rej) {
			window.MathJax = { svg: { fontCache: "none" }, startup: { typeset: false, ready: function () { MathJax.startup.defaultReady(); res(MathJax); } } };
			var s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/mathjax/3.2.2/es5/tex-svg.min.js"; s.async = true; s.onerror = function () { mjP = null; rej(new Error("Could not load the equation drawer.")); }; document.head.appendChild(s);
		});
		return mjP;
	}
	function typeset(el, tex) {
		el.textContent = tex || "";
		mathjax().then(function (MJ) { try { var n = MJ.tex2svg(tex || "", { display: true }); n.querySelectorAll("mjx-assistive-mml").forEach(function (x) { x.remove(); }); n.setAttribute("role", "img"); n.setAttribute("aria-label", tex || ""); el.innerHTML = ""; el.appendChild(n); layout(); } catch (e) { el.textContent = tex; } }).catch(function () { /* keep the TeX text */ });
	}
	/* equations inside a text box: <span class="nt-eq" data-tex="...">. The drawing is made here; only the LaTeX is stored (N.cleanHtml) */
	function eqHtml(tex) { return '<span class="nt-eq" contenteditable="false" data-tex="' + esc(tex) + '">' + esc(tex) + "</span>"; }
	/* mine = just put in or changed by hand: the writing below goes along (when a page opens it is where it belongs already) */
	function drawEqs(tx, mine) {
		tx.querySelectorAll(".nt-eq").forEach(function (q) {
			var t = q.getAttribute("data-tex") || ""; if (q.__tex === t && q.querySelector("svg")) return; q.__tex = t; q.title = "Double-click to change this equation";
			mathjax().then(function (MJ) { try { var n = MJ.tex2svg(t, { display: /\\(frac|sum|int|prod|lim|begin|oint|iint)/.test(t) }); n.querySelectorAll("mjx-assistive-mml").forEach(function (x) { x.remove(); }); n.removeAttribute("display"); var k = mine && q.isConnected && keepInk(tx); q.innerHTML = ""; q.appendChild(n); if (k) k(); layout(); } catch (e) { q.textContent = t; } }).catch(function () { /* the LaTeX stays readable */ });
		});
	}
	function insertEq(tx, r, tex) {
		if (!tx.isConnected) return false; snap(); tx.focus();
		if (r && tx.contains(r.startContainer)) { var sl = getSelection(); sl.removeAllRanges(); sl.addRange(r); }
		capText(tx); document.execCommand("insertHTML", false, eqHtml(tex) + "&nbsp;"); drawEqs(tx, true); syncText(tx.closest(".nt-blk")); layout(); touchPage(true); return true;
	}
	/* the window: plain typing or LaTeX, picture buttons (main_js/math-keys.js), a photo, copy as a picture */
	var mathFor = null, eqFor = null, MK = window.MESMath, mPlain = ui.mplain !== false;
	function mTex() { var v = $("nt-mtex").value.trim(); return mPlain && MK ? MK.plain(v) : v; }
	function paintMode() {
		$("nt-mmode").querySelectorAll("button").forEach(function (b) { var on = (b.dataset.m === "plain") === mPlain; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
		$("nt-mtex").placeholder = mPlain ? "sqrt(x+1)/2   or   int from 0 to 1 x^2 dx   or   theta <= pi/2" : "\\frac{\\partial f}{\\partial x} = 2xy"; $("nt-mout").hidden = !mPlain;
	}
	function setMode(pl) { if (pl === mPlain) return; if (!pl) $("nt-mtex").value = mTex(); mPlain = pl; ui.mplain = pl; saveUi(); paintMode(); prevMath(); $("nt-mtex").focus(); }
	$("nt-mmode").onclick = function (e) { var b = e.target.closest("button"); if (b) setMode(b.dataset.m === "plain"); };
	function prevMath() { clearTimeout(prevMath.t); prevMath.t = setTimeout(function () { var t = mTex(); $("nt-mout").textContent = t ? "LaTeX: " + t : ""; if (t) typeset($("nt-mprev"), t); else $("nt-mprev").innerHTML = '<span class="nt-mhint">The equation shows here.</span>'; }, 200); }
	if (MK) { MK.palette($("nt-mchips"), $("nt-mtex"), { plain: function () { return mPlain; }, changed: prevMath }); MK.tabs($("nt-mtex"), function () { return mPlain; }); }
	$("nt-mtex").addEventListener("input", prevMath);
	$("nt-mtex").addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $("nt-mok").click(); } });
	var mSpot = null;
	function editMath(b, q) {
		mathFor = b; eqFor = q || null; mSpot = !b && !q && txSpot && txSpot.tx.isConnected ? txSpot : null; var old = b ? b.tex || "" : q ? q.getAttribute("data-tex") : "";
		if (old) mPlain = false; else mPlain = ui.mplain !== false;
		sizeMath(); openPop("nt-mathp"); $("nt-mtex").value = old; paintMode(); $("nt-mok").textContent = old ? "Save" : "Insert"; $("nt-mocrs").textContent = ""; $("nt-mtex").focus(); prevMath();
	}
	$("nt-mok").onclick = function () {
		var t = mTex(); closePop("nt-mathp"); if (!t) return;
		if (mathFor) { snap(); mathFor.tex = t; var el = blockEl(mathFor.id); if (el) typeset(el.querySelector(".nt-math"), t); touchPage(true); return; }
		if (eqFor) { var tx = eqFor.closest(".nt-tx"); if (!tx) return; snap(); eqFor.setAttribute("data-tex", t); drawEqs(tx, true); syncText(tx.closest(".nt-blk")); touchPage(true); return; }
		if (mSpot && insertEq(mSpot.tx, mSpot.r, t)) return;   /* where the cursor was in the text */
		var s = spot(), b = { t: "math", tex: t, x: s.x, y: s.y, w: 420 }, el2 = addBlock(b, true);
		/* the box is as wide as the equation, so there is no empty space around it */
		mathjax().then(function () { setTimeout(function () { var svg = el2.querySelector("svg"); if (!svg || !el2.isConnected) return; var w = Math.ceil(svg.getBoundingClientRect().width / ui.z) + 24; if (w > 30 && w < 420) { b.w = Math.max(60, w); placeBlock(el2, b); layout(); touchPage(true); } }, 30); }).catch(function () { });
	};
	function svgOf(tex) { return mathjax().then(function (MJ) { return MJ.tex2svg(tex, { display: true }).querySelector("svg"); }); }
	function copyEqPic(t) { if (!t || !MK) return; MK.copyPng(t, { svg: svgOf }).then(function (r) { toast(r === "copied" ? "Picture of the equation copied. Paste it anywhere." : "Saved as equation.png."); }, function (e) { toast(e.message || String(e)); }); }
	/* pasted in a text box it becomes the equation again; pasted in another program it is the LaTeX */
	function copyEq(t) {
		if (!t) return; function put(e) { e.preventDefault(); e.stopImmediatePropagation(); e.clipboardData.setData("text/plain", "$$" + t + "$$"); e.clipboardData.setData("text/html", eqHtml(t)); }
		document.addEventListener("copy", put, true); var ok = false; try { ok = document.execCommand("copy"); } catch (e) { /* ignore */ } document.removeEventListener("copy", put, true);
		toast(ok ? "Equation copied. Click where you want it on a page and paste." : "The browser did not allow copying.");
	}
	$("nt-mcopy").onclick = function () { copyEq(mTex()); }; $("nt-mpic").onclick = function () { copyEqPic(mTex()); };
	/* a photo or screenshot of a formula: read in the browser by the reader of /latex */
	var ocrP = null;
	function ocr() { return ocrP || (ocrP = new Promise(function (res, rej) { var s = document.createElement("script"); s.src = "/latex/js/latex-ocr.js?v=3"; s.onload = function () { if (window.MESLxOcr && MESLxOcr.reader) res(MESLxOcr.reader()); else rej(new Error("The formula reader did not start.")); }; s.onerror = function () { ocrP = null; rej(new Error("The formula reader did not load.")); }; document.head.appendChild(s); })); }
	function readPic(f) {
		if (!f || window.MESDesk || window.MESAPP) return; var st = $("nt-mocrs"); st.textContent = "Starting the formula reader…";
		ocr().then(function (rd) { return rd(f, function (m) { st.textContent = m; }); }).then(function (tex) { mPlain = false; paintMode(); $("nt-mtex").value = tex; st.textContent = tex ? "Read from the picture. Check it: the reader can make mistakes." : "No formula was found in the picture."; prevMath(); }, function (e) { st.textContent = "Could not read the picture: " + (e && e.message || e); });
	}
	/* the programs and phone apps do not carry the reader (120 MB): there it is on the LaTeX page */
	$("nt-mocr").onclick = function () { if (window.MESDesk || window.MESAPP) { window.open("https://mes.fm/latex", "_blank"); toast("The picture reader is on mes.fm/latex. Copy the LaTeX there and paste it here."); } else $("nt-fmath").click(); }; $("nt-fmath").onchange = function () { var f = this.files[0]; this.value = ""; readPic(f); };
	$("nt-mathp").addEventListener("paste", function (e) { var f = e.clipboardData && Array.prototype.filter.call(e.clipboardData.files || [], function (x) { return /^image\//.test(x.type); })[0]; if (f) { e.preventDefault(); readPic(f); } });
	/* drag its edges, like the recording window */
	function sizeMath() { var p = $("nt-mathp"), R = root.getBoundingClientRect(); p.style.width = ui.mw ? Math.min(ui.mw, R.width - 20) + "px" : ""; p.style.height = ui.mh ? Math.min(ui.mh, R.height - 60) + "px" : ""; }
	$("nt-mathp").querySelectorAll("[data-rz]").forEach(function (g) {
		var m = g.dataset.rz, p = $("nt-mathp");
		function size(w, h) { var R = root.getBoundingClientRect(); if (m !== "b") ui.mw = Math.round(Math.max(300, Math.min(R.width - 20, w))); if (m !== "l") ui.mh = Math.round(Math.max(260, Math.min(R.height - 60, h))); sizeMath(); }
		g.addEventListener("pointerdown", function (e) {
			e.preventDefault(); g.setPointerCapture(e.pointerId); var b = p.getBoundingClientRect(), x = e.clientX, y = e.clientY;
			function mv(ev) { size(b.width + x - ev.clientX, b.height + ev.clientY - y); }
			function up() { g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up); saveUi(); }
			g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
		});
		g.addEventListener("dblclick", function () { if (m !== "b") ui.mw = 0; if (m !== "l") ui.mh = 0; sizeMath(); saveUi(); });
		g.addEventListener("keydown", function (e) { var d = { ArrowLeft: [30, 0], ArrowRight: [-30, 0], ArrowUp: [0, -30], ArrowDown: [0, 30] }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); size(p.offsetWidth + d[0], p.offsetHeight + d[1]); saveUi(); });
	});

	/* ---------- popups ---------- */
	function openPop(id) { closeMenus(); root.querySelectorAll(".nt-pop").forEach(function (p) { if (p.id !== id) p.hidden = true; }); $(id).hidden = false; }
	function closePop(id) { $(id).hidden = true; }
	root.querySelectorAll(".nt-pop [data-close]").forEach(function (b) { b.onclick = function () { b.closest(".nt-pop").hidden = true; }; });

	/* ---------- view options ---------- */
	/* two places: View, and the ☀ / moon button that is always in sight in the toolbar. The moon is drawn in the colour of the text: the yellow emoji
	   could hardly be seen on the white toolbar */
	var MOON = '<svg class="nt-moon" viewBox="0 0 24 24" width="1.15em" height="1.15em" fill="currentColor" aria-hidden="true" focusable="false"><path d="M20.5 14.6A8.6 8.6 0 0 1 9.4 3.5a.6.6 0 0 0-.8-.7 9.6 9.6 0 1 0 12.6 12.6.6.6 0 0 0-.7-.8z"/></svg>';
	function themeTxt() { var d = document.body.classList.contains("dark-mode"), w = d ? "Switch to light" : "Switch to dark", i = d ? "☀" : MOON; $("nt-theme").innerHTML = i + " " + w; var b = $("nt-themeb"); b.innerHTML = i; b.title = w; b.setAttribute("aria-label", w); }
	$("nt-theme").onclick = $("nt-themeb").onclick = function () {
		var b = document.getElementById("themeToggleBtn"), ph = document.getElementById("app-look");   // ph: the phone app's own menu, which remembers it and colours the clock bar
		if (b) b.click(); else if (ph) { ph.value = document.body.classList.contains("dark-mode") ? "light" : "dark"; ph.dispatchEvent(new Event("change")); } else { var d = document.body.classList.toggle("dark-mode"); try { localStorage.setItem("theme", d ? "dark" : "light"); } catch (e) { /* ignore */ } } setTimeout(themeTxt, 60); };
	$("nt-themeb").addEventListener("mousedown", function (e) { e.preventDefault(); });   // the cursor stays in the text
	/* a colour the browser wrote into the text while the other look was on is taken out at once */
	var wasDark = document.body.classList.contains("dark-mode");
	themeTxt(); new MutationObserver(function () { themeTxt(); var d = document.body.classList.contains("dark-mode"); if (d === wasDark) return; wasDark = d; blocksEl.querySelectorAll(".nt-tx").forEach(function (tx) { if (cleanStyles(tx) && syncText(tx.closest(".nt-blk"))) touchPage(true); }); }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
	if (window.MESCmd) window.MESCmd.add(root, {
		btn: $("nt-findbtn"), before: closeMenus, toast: toast, busy: function () { return !!editing(); }, eg: "“eraser”, “equation”, “dark” or “backup”",
		scan: [["#nt-tools", "Tool"], ["#nt-insmenu", "Insert"], ["#nt-fmt", "Text"], ["#nt-viewmenu", "View"], ["#nt-filemenu", "Open / Save"], ["#nt-recbtn", "Record"], ["#nt-panes", "View"], ["#nt-tocbtn", "View"], ["#nt-keysbtn", "Help"], ["#nt-helpbtn", "Help"], ["#nt-undo", "Edit"], ["#nt-redo", "Edit"], ["#nt-addsec", "Notebook"], ["#nt-addpage", "Notebook"], ["#nt-trashbtn", "Notebook"], ["#nt-bookbtn", "Notebook"]],
		extra: function () { return [{ l: "Search the words in all notes", g: "Notebook", hay: "search find words all notes text", run: function () { if (!ui.panes) setPanes(true); $("nt-q").focus(); } }, { l: "Zoom to 100%", g: "View", hay: "zoom actual size reset 100", run: function () { zoomTo(1); } }]; }
	});
	function paintBg() { root.querySelectorAll("#nt-bgseg button").forEach(function (b) { b.classList.toggle("is-on", !!page && b.dataset.bg === page.bg); }); }
	$("nt-bgseg").onclick = function (e) { var b = e.target.closest("button"); if (!b || !page) return; snap(); page.bg = b.dataset.bg; pg.className = "nt-page bg-" + page.bg; paintBg(); touchPage(true); };
	[["nt-o-press", "press"], ["nt-o-autopen", "autopen"], ["nt-o-mdraw", "mdraw"], ["nt-o-calc", "calc"], ["nt-o-follow", "follow"], ["nt-o-popt", "popt"], ["nt-o-finger", "finger"], ["nt-o-cur", "cur"], ["nt-o-mcur", "mcur"], ["nt-o-light", "light"]].forEach(function (x) {
		$(x[0]).checked = x[1] === "autopen" || x[1] === "popt" || x[1] === "calc" || x[1] === "follow" ? ui[x[1]] !== false : !!ui[x[1]];
		$(x[0]).onchange = function () { ui[x[1]] = this.checked; saveUi(); if (x[1] === "mdraw" && lastDev) setDev(lastDev); if (x[1] === "light") { root.classList.toggle("nt-lightpage", ui.light); paintTools(); } if (x[1] === "popt") paintTools(); drawInk(); };
	});
	root.classList.toggle("nt-lightpage", !!ui.light);
	function zoomTo(z, cx, cy) {
		z = Math.max(0.25, Math.min(4, Math.round(z * 100) / 100)); if (z === ui.z) return;
		var r = scroll.getBoundingClientRect(); cx = cx == null ? r.width / 2 : cx; cy = cy == null ? r.height / 2 : cy;
		var px = (scroll.scrollLeft + cx) / ui.z, py = (scroll.scrollTop + cy) / ui.z;
		ui.z = z; saveUi(); layout(); scroll.scrollLeft = px * z - cx; scroll.scrollTop = py * z - cy; drawInkNow(); placeSelbar();
	}
	$("nt-zin").onclick = function () { zoomTo(ui.z * 1.2); }; $("nt-zout").onclick = function () { zoomTo(ui.z / 1.2); }; 
	/* the zoom readout is also a box: type 150 (or 150%) and press Enter */
	(function () {
		var zv = $("nt-zv");
		function apply() { var n = parseFloat(String(zv.value).replace(",", ".")); if (isFinite(n) && n > 0) zoomTo(n / 100); zv.value = Math.round(ui.z * 100) + "%"; }
		zv.addEventListener("focus", function () { zv.value = String(Math.round(ui.z * 100)); setTimeout(function () { zv.select(); }, 0); });
		zv.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); apply(); zv.blur(); } else if (e.key === "Escape") { e.preventDefault(); zv.value = Math.round(ui.z * 100) + "%"; zv.blur(); } else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); zoomTo(ui.z * (e.key === "ArrowUp" ? 1.1 : 1 / 1.1)); zv.value = String(Math.round(ui.z * 100)); zv.select(); } });
		zv.addEventListener("change", apply);
		zv.addEventListener("blur", function () { zv.value = Math.round(ui.z * 100) + "%"; });
		zv.addEventListener("dblclick", function () { zoomTo(1); zv.value = "100"; zv.select(); });
	})();
	scroll.addEventListener("wheel", function (e) { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); var r = scroll.getBoundingClientRect(); zoomTo(ui.z * Math.pow(1.0015, -e.deltaY), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
	/* two fingers on a touch screen (Surface, iPad, phones): pinch to zoom, move to scroll. Touch events, not pointer events, so the
	   browser's own pinch (which would zoom the whole site) can be stopped. A stroke a first finger had started is dropped. */
	var pinch = null;
	function tdist(a, b) { return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1; }
	stage.addEventListener("touchstart", function (e) {
		if (e.touches.length !== 2) return;
		if (palm()) { e.preventDefault(); return; } /* a hand resting on the glass while the pen writes is not a pinch */
		var a = e.touches[0], b = e.touches[1], r = scroll.getBoundingClientRect();
		pinch = { d: tdist(a, b), z: ui.z, cx: (a.clientX + b.clientX) / 2 - r.left, cy: (a.clientY + b.clientY) / 2 - r.top };
		pinch.px = (scroll.scrollLeft + pinch.cx) / ui.z; pinch.py = (scroll.scrollTop + pinch.cy) / ui.z;
		panning = null; if (live && live.tool !== "move") { live = null; drawLive(); }
		e.preventDefault();
	}, { passive: false });
	stage.addEventListener("touchmove", function (e) {
		if (!pinch || e.touches.length !== 2) return;
		e.preventDefault();
		var a = e.touches[0], b = e.touches[1], r = scroll.getBoundingClientRect(), cx = (a.clientX + b.clientX) / 2 - r.left, cy = (a.clientY + b.clientY) / 2 - r.top;
		var z = Math.max(0.25, Math.min(4, Math.round(pinch.z * tdist(a, b) / pinch.d * 100) / 100));
		if (z !== ui.z) { ui.z = z; layout(); }
		scroll.scrollLeft = pinch.px * z - cx; scroll.scrollTop = pinch.py * z - cy; drawInkNow(); placeSelbar();
	}, { passive: false });
	function pinchEnd(e) { if (pinch && e.touches.length < 2) { pinch = null; saveUi(); } }
	stage.addEventListener("touchend", pinchEnd); stage.addEventListener("touchcancel", pinchEnd);

	function narrow() { return root.clientWidth <= 760 || window.innerWidth <= 760; }
	function paintPanes() {
		if (ui.panes && ui.hs && ui.hp) { ui.panes = false; ui.hs = ui.hp = false; }
		root.classList.toggle("nt-nopanes", !ui.panes); root.classList.toggle("nt-right", !!ui.right);
		root.classList.toggle("nt-noside", !!(ui.panes && ui.hs)); root.classList.toggle("nt-nopages", !!(ui.panes && ui.hp));
		$("nt-panes").setAttribute("aria-pressed", ui.panes ? "true" : "false");
		$("nt-showp").hidden = !!ui.panes && !ui.hs && !ui.hp;
		$("nt-showside").hidden = !(ui.panes && ui.hs);
		$("nt-hidepg").firstChild.nodeValue = ui.right ? "›" : "‹";
		root.classList.toggle("nt-nobar", !!ui.nobar); var hb = $("nt-hidebar");
		$("nt-hidebari").textContent = ui.nobar ? "⌄" : "⌃"; $("nt-hidebart").textContent = ui.nobar ? "All tools" : "Less";
		hb.setAttribute("aria-expanded", ui.nobar ? "false" : "true"); hb.title = ui.nobar ? "Show the whole toolbar (B)" : "Shrink the toolbar to one row with the main tools (B)";
		$("nt-hidep").firstChild.nodeValue = ui.right ? "› " : "‹ ";
		$("nt-tocp").hidden = !ui.toc; $("nt-tocbtn").setAttribute("aria-pressed", ui.toc ? "true" : "false");
		[["sw", "--nt-sw"], ["pw", "--nt-pw"], ["tw", "--nt-tw"]].forEach(function (k) { if (ui[k[0]]) root.style.setProperty(k[1], ui[k[0]] + "px"); else root.style.removeProperty(k[1]); });
		if (ui.toc) paintToc();
	}
	function setPanes(on) { ui.panes = on; ui.hs = ui.hp = false; if (on && narrow()) ui.toc = false; saveUi(); paintPanes(); setTimeout(function () { layout(); drawInkNow(); }, 0); }
	/* each list can be hidden on its own; hiding the last one shown hides both (☰ / the edge tab bring them back) */
	function hideCol(k) { ui[k] = true; saveUi(); paintPanes(); setTimeout(function () { layout(); drawInkNow(); }, 0); }
	function setBar(on) { ui.nobar = !on; saveUi(); paintPanes(); closeMenus(); setTimeout(function () { placePenopt(); layout(); drawInkNow(); }, 0); $("nt-bar").scrollLeft = 0; pinBar(); }
	function setToc(on) { ui.toc = on; if (on && narrow()) ui.panes = false; saveUi(); paintPanes(); }
	$("nt-panes").onclick = function () { setPanes(!ui.panes); };
	$("nt-hidep").onclick = function () { hideCol("hs"); };
	$("nt-hidepg").onclick = function () { hideCol("hp"); };
	$("nt-showside").onclick = function () { ui.hs = false; saveUi(); paintPanes(); setTimeout(function () { layout(); drawInkNow(); }, 0); };
	/* one-row toolbar: the saved status, Record and » stay pinned at the right end, side by side */
	function pinBar() {
		var b = $("nt-bar"), more = $("nt-barmore"), x = 0, gap = 4, pins = [more, $("nt-fullb"), $("nt-themeb"), $("nt-recquick"), $("nt-recbtn"), b.querySelector(".mcl-chip")];
		if (!ui.nobar) { pins.forEach(function (e) { if (e) e.style.right = ""; }); return; }   // left behind, it pushed Record over View in the whole toolbar
		more.hidden = b.scrollWidth - (more.hidden ? 0 : more.offsetWidth + gap) <= b.clientWidth;
		pins.forEach(function (e) { if (!e || !e.offsetWidth) return; e.style.right = x + "px"; x += e.offsetWidth + gap; });
		more.textContent = b.scrollLeft + b.clientWidth >= b.scrollWidth - 2 ? "«" : "»";
	}
	$("nt-barmore").onclick = function () { var b = $("nt-bar"), end = b.scrollLeft + b.clientWidth >= b.scrollWidth - 2; b.scrollTo({ left: end ? 0 : b.scrollLeft + b.clientWidth * 0.6, behavior: "smooth" }); };
	$("nt-bar").addEventListener("scroll", pinBar, { passive: true });
	if (window.ResizeObserver) { var pinRO = new ResizeObserver(pinBar); pinRO.observe($("nt-bar")); pinRO.observe($("nt-recbtn")); pinRO.observe($("nt-recquick")); pinRO.observe($("nt-recbar")); }
	/* the cloud status button is added later and its words change */
	new MutationObserver(pinBar).observe($("nt-bar"), { childList: true });
	setTimeout(function () { var c = $("nt-bar").querySelector(".mcl-chip"); if (c && pinRO) pinRO.observe(c); pinBar(); }, 1500);
	/* the one-row toolbar has no scroll bar: the mouse wheel moves it sideways */
	$("nt-bar").addEventListener("wheel", function (e) { var b = $("nt-bar"); if (!ui.nobar || e.ctrlKey || e.target.closest(".nt-menu, .nt-penopt") || b.scrollWidth <= b.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; e.preventDefault(); b.scrollLeft += e.deltaY; }, { passive: false });
	$("nt-hidebar").onclick = function () { setBar(!!ui.nobar); };
	$("nt-showp").onclick = function () { setPanes(true); };
	$("nt-flip").onclick = function () { ui.right = !ui.right; saveUi(); paintPanes(); toast(ui.right ? "The lists are on the right now." : "The lists are on the left now."); };
	$("nt-tocbtn").onclick = function () { setToc(!ui.toc); };
	$("nt-tocx").onclick = function () { setToc(false); };
	/* resize grips: drag (mouse, touch, pen), arrow keys, double-click = normal width. A grip on a list's outer edge
	   (lists on the right, or the contents panel) grows the other way. */
	[["nt-sgrip", "sw", "nt-side", 1], ["nt-pgrip", "pw", "nt-pagesp", 1], ["nt-tgrip", "tw", "nt-tocp", -1]].forEach(function (g) {
		var el = $(g[0]), MIN = 150, MAX = 640;
		function dir() { return (ui.right ? -1 : 1) * g[3]; }
		function setW(w) { ui[g[1]] = Math.round(Math.max(MIN, Math.min(MAX, root.clientWidth - 260, w))); paintPanes(); layout(); drawInkNow(); }
		el.addEventListener("pointerdown", function (e) {
			if (e.button) return; e.preventDefault(); el.setPointerCapture(e.pointerId); var x0 = e.clientX, w0 = $(g[2]).offsetWidth, d = dir();
			el.classList.add("is-drag"); root.classList.add("nt-resizing");
			function mv(ev) { setW(w0 + (ev.clientX - x0) * d); }
			function up() { el.removeEventListener("pointermove", mv); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); el.classList.remove("is-drag"); root.classList.remove("nt-resizing"); saveUi(); }
			el.addEventListener("pointermove", mv); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
		});
		el.addEventListener("keydown", function (e) {
			var step = e.shiftKey ? 60 : 16;
			if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); setW($(g[2]).offsetWidth + (e.key === "ArrowRight" ? step : -step) * dir()); saveUi(); }
			else if (e.key === "Enter" || e.key === "Home") { e.preventDefault(); ui[g[1]] = 0; paintPanes(); saveUi(); }
		});
		el.addEventListener("dblclick", function () { ui[g[1]] = 0; paintPanes(); layout(); drawInkNow(); saveUi(); });
	});

	/* ---------- contents (table of contents of this page) ---------- */
	var tocItems = [], tocTimer = 0, KIND_ICON = { img: "🖼", video: "🎞", embed: "▶", math: "∑", text: "" };
	function tocMode() { return ui.tocm === "all" ? "all" : "h"; }
	function paintToc() {
		if (!ui.toc) return;
		syncAllText();
		var all = tocMode() === "all", list = $("nt-toclist"), hint = $("nt-tochint");
		tocItems = page ? N.tocItems(page, all) : [];
		if (all) tocItems = expandParts(tocItems);
		var hasHeads = tocItems.some(function (it) { return it.kind === "h"; });
		$("nt-tocmode").querySelectorAll("button").forEach(function (b) { b.classList.toggle("is-on", b.dataset.m === (all || !hasHeads ? "all" : "h")); });
		list.innerHTML = tocItems.map(function (it, i) { return '<button type="button" class="nt-tocit" data-i="' + i + '" data-lv="' + it.lv + '"' + (it.ind ? ' data-in="' + it.ind + '"' : "") + ' title="' + esc(it.t) + '">' + (KIND_ICON[it.kind] ? "<i>" + KIND_ICON[it.kind] + "</i>" : "") + esc(it.t) + "</button>"; }).join("");
		hint.textContent = !page ? "" : !tocItems.length ? "Nothing on this page yet." : hasHeads ? "" : "No headings yet, so every box is listed. Make a line a heading with the Normal ▾ menu (Heading 1, 2, 3).";
		tocSpy();
	}
	function tocSoon() { if (!ui.toc) return; clearTimeout(tocTimer); tocTimer = setTimeout(paintToc, 350); }
	changeHooks.push(tocSoon);
	$("nt-tocmode").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; ui.tocm = b.dataset.m === "all" ? "all" : ""; saveUi(); paintToc(); };
	/* "Everything": a text box with headings also lists its paragraphs / list items between them (read from the page itself) */
	function boxParts(el) {
		var tx = el && el.querySelector(".nt-tx"), out = [];
		if (!tx) return out;
		Array.prototype.forEach.call(tx.children, function (c) {
			if (/^(UL|OL)$/.test(c.tagName)) Array.prototype.forEach.call(c.children, function (li) { if (li.tagName === "LI") out.push(li); });
			else out.push(c);
		});
		return out;
	}
	function expandParts(items) {
		var out = [], done = {};
		items.forEach(function (it) {
			if (it.kind !== "h") { out.push(it); return; }
			if (done[it.id]) return; done[it.id] = 1;
			var parts = boxParts(blockEl(it.id)), lv = 0;
			if (!parts.length) { out.push(it); return; }
			parts.forEach(function (c, pi) {
				var hm = /^H([1-3])$/.exec(c.tagName), t = (c.textContent || "").replace(/\s+/g, " ").trim();
				if (!t) { if (c.querySelector("img")) t = "Picture"; else return; }
				if (hm) { lv = +hm[1]; out.push({ id: it.id, n: -1, pi: pi, lv: lv, t: t.slice(0, 120), kind: "h", y: it.y }); }
				else out.push({ id: it.id, n: -1, pi: pi, lv: 4, ind: Math.min(4, lv + 1), t: t.length > 70 ? t.slice(0, 68) + "\u2026" : t, kind: "p", y: it.y });
			});
		});
		return out;
	}
	function tocTarget(it) {
		var el = blockEl(it.id); if (!el) return null;
		if (it.pi >= 0) { var pt = boxParts(el)[it.pi]; if (pt) return { box: el, el: pt }; }
		if (it.n >= 0) { var h = el.querySelectorAll(".nt-tx h1, .nt-tx h2, .nt-tx h3")[it.n]; if (h) return { box: el, el: h }; }
		return { box: el, el: el };
	}
	function goTo(it) {
		var t = tocTarget(it); if (!t) return;
		var sr = scroll.getBoundingClientRect(), er = t.el.getBoundingClientRect();
		var top = scroll.scrollTop + er.top - sr.top - 40, left = scroll.scrollLeft;
		if (er.left < sr.left + 10 || er.left > sr.right - 80) left = scroll.scrollLeft + er.left - sr.left - 40;
		scroll.scrollTo({ top: Math.max(0, top), left: Math.max(0, left), behavior: "smooth" });
		t.el.classList.remove("nt-flash"); void t.el.offsetWidth; t.el.classList.add("nt-flash");
		setTimeout(function () { t.el.classList.remove("nt-flash"); }, 1700);
		if (narrow()) setToc(false);
	}
	$("nt-toclist").addEventListener("click", function (e) { var b = e.target.closest(".nt-tocit"); if (b && tocItems[+b.dataset.i]) goTo(tocItems[+b.dataset.i]); });
	$("nt-toclist").addEventListener("keydown", function (e) {
		var b = e.target.closest(".nt-tocit"); if (!b) return;
		if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); var n = e.key === "ArrowDown" ? b.nextElementSibling : b.previousElementSibling; if (n) n.focus(); }
	});
	/* which part is at the top of the screen: the last item whose place is above the top quarter */
	function tocSpy() {
		if (!ui.toc || !tocItems.length) return;
		var sr = scroll.getBoundingClientRect(), line = sr.top + Math.min(90, sr.height * 0.25), on = 0;
		tocItems.forEach(function (it, i) { var t = tocTarget(it); if (t && t.el.getBoundingClientRect().top <= line) on = i; });
		$("nt-toclist").querySelectorAll(".nt-tocit").forEach(function (b, i) { var is = i === on; if (b.classList.contains("is-on") !== is) { b.classList.toggle("is-on", is); if (is) { var lr = $("nt-toclist").getBoundingClientRect(), r = b.getBoundingClientRect(); if (r.top < lr.top || r.bottom > lr.bottom) b.scrollIntoView({ block: "nearest" }); } } });
	}
	scroll.addEventListener("scroll", function () { if (ui.toc) { clearTimeout(tocSpy._t); tocSpy._t = setTimeout(tocSpy, 60); } }, { passive: true });

	/* ---------- title ---------- */
	$("nt-title").addEventListener("input", function () { var m = page && N.find(L.pages, page.id); if (!m) return; m.title = this.value.slice(0, 300); m.u = now(); touchLib(); clearTimeout(this._t); this._t = setTimeout(paintPages, 250); });
	$("nt-title").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); var s = { x: 54, y: 110 }; var first = page.blocks.filter(function (b) { return b.t === "text"; }).sort(function (a, b) { return a.y - b.y; })[0]; if (first) blockEl(first.id).querySelector(".nt-tx").focus(); else newTextAt(s); } });

	/* ---------- one-key shortcuts you can change (Keyboard shortcuts window); saved in ui.keys = {action: key} ---------- */
	var KEY_DEF = [["type", "Type tool", "t"], ["pen", "Pen (the last one used)", "p"], ["eraser", "Eraser (while held)", "e"], ["lasso", "Lasso", "l"], ["laser", "Laser pointer", "k"], ["hand", "Move the page", "h"],
		["bar", "Small / whole toolbar", "b"], ["panes", "Notebook and page lists", "\\"], ["toc", "Contents of this page", "o"], ["help", "How Notes works", "?"], ["keys", "Keyboard shortcuts", "/"]];
	var KEY_RUN = {
		type: function () { setTool("type"); }, pen: function () { setTool("pen", ui.pens[ui.pen] && ui.pens[ui.pen].k === "pen" ? ui.pen : 0); },
		eraser: function () { setTool("eraser"); }, lasso: function () { setTool("lasso"); }, laser: function () { setTool("laser"); }, hand: function () { setTool("hand"); },
		bar: function () { setBar(!!ui.nobar); }, panes: function () { setPanes(!ui.panes); }, toc: function () { setToc(!ui.toc); },
		help: function () { openPop("nt-helpp"); }, keys: function () { paintKeys(); openPop("nt-keysp"); }
	};
	var KEY_BAN = /^([1-9 ]|tab|enter|escape|backspace|delete|arrow\w+|shift|control|alt|meta|capslock|r)$/i, keyWait = "";
	function keyOf(a) { var c = ui.keys && Object.prototype.hasOwnProperty.call(ui.keys, a) ? ui.keys[a] : null; if (c != null) return c; var d = KEY_DEF.filter(function (x) { return x[0] === a; })[0]; return d ? d[2] : ""; }
	function keyAction(k) { for (var i = 0; i < KEY_DEF.length; i++) if (keyOf(KEY_DEF[i][0]) === k) return KEY_DEF[i][0]; return ""; }
	function keyLabel(k) { return !k ? "" : k === " " ? "Space" : k.length === 1 ? k.toUpperCase() : k; }
	function paintKeys() {
		var h = KEY_DEF.map(function (d) {
			var k = keyOf(d[0]), w = keyWait === d[0];
			return '<div class="nt-krow"><span>' + esc(d[1]) + '</span><button type="button" class="nt-b nt-kbtn' + (w ? " is-wait" : "") + '" data-k="' + d[0] + '">' + (w ? "Press a key…" : k ? "<kbd>" + esc(keyLabel(k)) + "</kbd>" : "<i>none</i>") + "</button>" +
				(k ? '<button type="button" class="nt-b nt-kx" data-kx="' + d[0] + '" title="No key for this">✕</button>' : '<span class="nt-kx"></span>') + "</div>";
		}).join("");
		$("nt-keylist").innerHTML = h;
		$("nt-keynote").textContent = "";
		root.querySelectorAll("[data-keyof]").forEach(function (el) { el.textContent = keyLabel(keyOf(el.dataset.keyof)) || "–"; });
	}
	/* on a Mac the page's "Ctrl" is Cmd; on a PC keyboard plugged into a Mac that key says Windows (tick in the shortcuts windows, ui.pckb) */
	var MAC = /Mac/.test(navigator.platform || "");
	function keyMode() { return !MAC ? "" : ui.pckb ? "pc" : "mac"; }
	function paintKeyNames() {
		if (!MAC) return; var m = keyMode();
		function put(el, at) { var k = "ntKey" + at, was = at === "Text" ? el.textContent : el.getAttribute(at.toLowerCase()); if (el.dataset[k] == null) el.dataset[k] = was; var t = N.keyText(el.dataset[k], m); if (at === "Text") el.textContent = t; else el.setAttribute(at.toLowerCase(), t); }
		root.querySelectorAll("kbd").forEach(function (el) { if (el.dataset.ntKeyText != null || /^(Ctrl|Alt)$/.test(el.textContent)) put(el, "Text"); });
		["Title", "Placeholder"].forEach(function (at) { root.querySelectorAll("[" + at.toLowerCase() + "]").forEach(function (el) { if (el.dataset["ntKey" + at] != null || /\((Shift\+)?(Ctrl|Alt)[+ ]/.test(el.getAttribute(at.toLowerCase()))) put(el, at); }); });
		root.querySelectorAll("[data-nomac]").forEach(function (el) { el.hidden = true; }); root.querySelectorAll("[data-mac], .nt-pckey").forEach(function (el) { el.hidden = false; });
		root.querySelectorAll("[data-pckey]").forEach(function (el) { el.checked = !!ui.pckb; });
		if (api.recKeys) api.recKeys();
	}
	root.addEventListener("change", function (e) { if (e.target.matches && e.target.matches("[data-pckey]")) { ui.pckb = e.target.checked; saveUi(); paintKeyNames(); } });
	$("nt-keylist").addEventListener("click", function (e) {
		var b = e.target.closest("[data-k]"), x = e.target.closest("[data-kx]");
		if (x) { ui.keys = ui.keys || {}; ui.keys[x.dataset.kx] = ""; keyWait = ""; saveUi(); paintKeys(); return; }
		if (b) { keyWait = keyWait === b.dataset.k ? "" : b.dataset.k; paintKeys(); }
	});
	$("nt-keyreset").onclick = function () { ui.keys = {}; keyWait = ""; saveUi(); paintKeys(); $("nt-keynote").textContent = "Every key is back to normal."; };
	window.addEventListener("keydown", function (e) {
		if (!keyWait) return;
		if (/^(Shift|Control|Alt|Meta)$/.test(e.key)) return;
		e.preventDefault(); e.stopPropagation();
		var a = keyWait;
		if (e.key === "Escape") { keyWait = ""; paintKeys(); return; }
		if (e.ctrlKey || e.metaKey || e.altKey || KEY_BAN.test(e.key) || (e.key.length > 1 && !/^F\d{1,2}$/.test(e.key))) { $("nt-keynote").textContent = "Pick a letter, sign or F-key on its own. 1-9, R, Space, Tab, Enter and arrows are kept for other things."; return; }
		var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
		ui.keys = ui.keys || {};
		var took = "";
		KEY_DEF.forEach(function (d) { if (d[0] !== a && keyOf(d[0]) === k) { ui.keys[d[0]] = ""; took = d[1]; } });
		ui.keys[a] = k; keyWait = ""; saveUi(); paintKeys();
		$("nt-keynote").textContent = took ? keyLabel(k) + " was used for \u201c" + took + "\u201d: that one has no key now." : "";
	}, true);
	$("nt-helpbtn").onclick = function () { paintKeys(); openPop("nt-helpp"); };
	$("nt-keysbtn").onclick = function () { paintKeys(); openPop("nt-keysp"); };
	root.addEventListener("click", function (e) { var a = e.target.closest("[data-openkeys]"); if (a) { e.preventDefault(); paintKeys(); openPop("nt-keysp"); } });

	/* ---------- keys ---------- */
	document.addEventListener("keydown", function (e) {
		if (!root.isConnected || !root.offsetParent && !root.classList.contains("mes-pfill")) return;
		var t = e.target, typing = t && (t.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t.tagName) || t.tagName === "INPUT" && !/^(range|checkbox|radio|button|color|file)$/.test(t.type)), mod = e.ctrlKey || e.metaKey;
		if (e.key === " " && !typing && !spaceHand && INK[ui.tool]) { spaceHand = true; e.preventDefault(); return; }
		if (e.key === " " && spaceHand) { e.preventDefault(); return; }   /* held Space repeats: don't scroll the window */
		// in a text box the browser undoes the typing; when it has nothing left, the page's own steps go on from there
		if (mod && !e.altKey && /^[zy]$/i.test(e.key) && t && t.closest && t.closest(".nt-tx")) {
			e.preventDefault(); stepBack(!e.shiftKey && !/y/i.test(e.key)); return;
		}
		if (mod && (e.key === "z" || e.key === "Z") && !typing) { e.preventDefault(); if (e.shiftKey) redoIt(); else undo(); return; }
		if (mod && (e.key === "y" || e.key === "Y") && !typing) { e.preventDefault(); redoIt(); return; }
		if (mod && (e.key === "e" || e.key === "E")) { e.preventDefault(); if (!ui.panes) setPanes(true); $("nt-q").focus(); return; }
		if (mod && e.altKey && (e.code === "KeyN" || e.key === "n" || e.key === "N")) { e.preventDefault(); newPage(); return; }
		if (mod && (e.key === "=" || e.key === "+")) { e.preventDefault(); zoomTo(ui.z * 1.2); return; }
		if (mod && e.key === "-") { e.preventDefault(); zoomTo(ui.z / 1.2); return; }
		if (mod && e.key === "0" && !typing) { e.preventDefault(); zoomTo(1); return; }
		if (mod && (e.key === "k" || e.key === "K") && editing()) { e.preventDefault(); $("nt-fmt").querySelector('[data-cmd="link"]').click(); return; }
		if (mod && (e.key === "c" || e.key === "C") && sel && !typing) { e.preventDefault(); copySel(); return; }
		if (mod && !e.shiftKey && !e.altKey && (e.key === "s" || e.key === "S")) { e.preventDefault(); flushAll().then(function () { if (api.cloud && api.cloud.linked && api.cloud.linked(api.cloudDoc())) api.cloud.save(api.cloudDoc()); else toast("Saved in this browser."); }); return; }
		if (e.key === "Escape" && t && t.isContentEditable && t.closest(".nt-tx")) { e.preventDefault(); t.blur(); return; }
		/* Huion / Wacom buttons send plain key presses (E = eraser while held). With a text box focused those used to type an "e"
		   (or replace the selected words). While the pen is near the screen the eraser key is the pen button, not a letter. */
		if (typing && !mod && !e.altKey && t.closest && root.contains(t) && penNear() && !t.closest("#nt-mathp, .nt-ask") && e.key.length === 1 && keyAction(e.key.toLowerCase()) === "eraser") { t.blur(); typing = false; }
		if (typing || mod || e.altKey) return;
		if ((e.key === "Delete" || e.key === "Backspace") && sel) { e.preventDefault(); delSel(); return; }
		if (e.key === "Escape") {
			var open = sel || root.querySelector(".nt-ctx") || Array.prototype.some.call(root.querySelectorAll(".nt-pop, .nt-dd > .nt-menu"), function (p) { return !p.hidden; });
			if (sel) { sel = null; paintSel(); } closeMenus(); root.querySelectorAll(".nt-pop").forEach(function (p) { p.hidden = true; });
			if (open) return;
			if (INK[ui.tool]) { setTool("type"); toast("Back to Type. Esc again leaves the full window."); return; }
			/* the page handles Esc itself (noEsc below): in Type mode it leaves full screen, then Fill window */
			if (document.fullscreenElement) { document.exitFullscreen().catch(function () { }); return; }
			if (root.classList.contains("mes-pfill")) { var fb = Array.prototype.filter.call($("nt-bar").querySelectorAll(".mes-pbtn"), function (b) { return /fill|back to the page/i.test(b.textContent + " " + b.title); })[0]; if (fb) fb.click(); }
			return;
		}
		if (keyWait) return;
		var k = e.key.toLowerCase(), act = keyAction(k);
		var before = plainTool();
		if (act) { e.preventDefault(); if (e.repeat && !(act === "eraser" && ui.tool !== "eraser" && penNear())) return; if (tapErase) { tapErase.keep(act); if (act === "eraser") { holdKey = { code: e.code || k, at: now(), back: tapErase.back, used: false }; if (live && (live.tool === "pen" || live.tool === "laser")) toErase(); return; } } KEY_RUN[act](); }
		else if (/^[1-9]$/.test(k) && ui.pens[+k - 1]) { if (e.repeat) return; setTool("pen", +k - 1); }
		/* a tool key held down is only for as long as it is held (like a pen's side button, which drivers such as Huion's
		   often send as a key press: the eraser used to stay on after the button was let go). A quick tap still switches. */
		if (ui.tool !== before.tool || ui.pen !== before.pen) holdKey = { code: e.code || k, at: now(), back: before, used: false };
		/* a pen button sent as the E key can arrive a moment after the pen touched the glass: the line just started becomes erasing */
		if (ui.tool === "eraser" && live && (live.tool === "pen" || live.tool === "laser")) toErase();
	});
	var holdKey = null;
	function penNear() { return root.classList.contains("nt-penhover") || now() - penSeen < 1200 || !!(live && live.pen); }
	/* Some pen drivers (Huion on a Mac) send the button as one instant key press, down and up together, however long it is held. Letting go
	   that fast can't be a finger, so with the pen near the page the eraser then stays for the next touch and goes back to the pen shortly
	   after the pen is lifted. */
	var tapErase = null;
	function eraseTap(back) {
		var T = 0; clearTimeout(tapErase && tapErase.t);
		function end() { if (live && live.tool === "eraser") { tapErase.arm(); return; } tapErase = null; if (ui.tool === "eraser") { if (back.tool === "pen") setTool("pen", back.pen); else setTool(back.tool); } }
		tapErase = { back: back, t: 0, arm: function (ms) { clearTimeout(T); T = setTimeout(end, ms || 700); tapErase.t = T; }, keep: function (act) { clearTimeout(T); if (act !== "eraser") tapErase = null; } }; tapErase.arm(2500);
	}
	document.addEventListener("keyup", function (e) {
		if (e.key === " ") spaceHand = false;
		if (!holdKey || (e.code || e.key.toLowerCase()) !== holdKey.code) return;
		letGo();
	});
	/* the key goes up in another program when this one is left meanwhile: that never arrives here, and the eraser or lasso stayed on */
	window.addEventListener("blur", function () { spaceHand = false; if (holdKey) { holdKey.used = true; letGo(); } });
	function letGo() {
		var h = holdKey; holdKey = null;
		if (ui.tool === "lasso" && !h.used && now() - h.at < 45 && penNear() && h.back.tool !== "lasso") { once(h.back); return; }
		if (ui.tool === "lasso" && (sel || live && live.tool === "lasso")) { barrelPrev = h.back; return; }   // what was picked while the key was held stays picked; the next touch beside it goes back
		if (ui.tool === "eraser" && now() - h.at < 45 && penNear() && h.back.tool !== "eraser") { eraseTap(h.back); return; }
		/* the eraser key works only while held: a quick press of a pen button mapped to it (Huion) used to leave the eraser
		   on. To keep the eraser on, click its button on the toolbar. */
		if (h.used || now() - h.at > 350 || ui.tool === "eraser") { if (h.back.tool === "pen") setTool("pen", h.back.pen); else setTool(h.back.tool); }
	}

	/* ---------- save menu ---------- */
	/* The toolbar button says where the notes are: "Open / Save" (highlighted) until a notes file in OneDrive, Dropbox,
	   Google Drive or on this computer is linked, then that place's name, with a dot while changes are waiting to be saved
	   there. It used to always say "Save", though the first thing to do on a new computer is to open the notes file. */
	var fileBtnHtml = "";
	function paintState() {
		var l = api.cloud && api.cloud.link && api.cloud.link(api.cloudDoc());
		var where = l ? (l.p === "file" ? l.name : (api.cloud.providers && api.cloud.providers[l.p] ? api.cloud.providers[l.p].name : l.p)) : "";
		var dirty = !!l && api.cloudDirty();
		var el = $("nt-state");
		if (el) el.textContent = "Saved in this browser." + (l ? " Also kept in " + where + (dirty ? " (saving soon)." : ".") : " To have your notes on other computers, open or keep them in your cloud:");
		var btn = $("nt-filebtn"); if (!btn) return;
		var short = l ? (l.p === "file" ? "This PC" : where) : "";
		var html = l ? "☁ <span class=\"nt-lbl\">" + esc(short) + "</span> ▾" : "📂 <span class=\"nt-lbl\">Open / Save</span> ▾";   // the ✓ Saved / ● Unsaved chip beside it says the state (cloud-files.js)
		if (html !== fileBtnHtml) { fileBtnHtml = html; btn.innerHTML = html; }
		btn.classList.toggle("nt-needcloud", !l);
		btn.title = l ? (dirty ? "Changes are being saved to " : "Your notes are saved to ") + where + ". Click for more." : "Open your notes from OneDrive, Dropbox or Google Drive, or save these notes there";
	}
	$("nt-filemenu").addEventListener("click", function (e) {
		var b = e.target.closest("[data-file]"); if (!b) return; closeMenus(); var k = b.dataset.file;
		if (k === "backup") api.downloadBackup();
		else if (k === "keep") { if (api.cloud && api.cloud.keep) { api.cloud.auto(true); api.cloud.keep(); } else toast("The cloud script did not load. Reload the page."); }
		else if (k === "cloudopen") { if (api.cloud && api.cloud.open) api.cloud.open(); else toast("The cloud script did not load. Reload the page."); }
		else if (k === "restore") { $("nt-fany").dataset.only = "mesnotes"; $("nt-fany").click(); }
		else if (k === "print") printPage();
		else if (k === "html") pageHtmlFile();
		else if (k === "import") openPop("nt-impp");
		else if (k === "versions") api.history.open("ver", page ? { page: page.id } : { sec: cur.sec });
		else if (k === "trash") api.history.open("trash");
		else if (k === "daily") api.dailyFolder();
	});
	/* print: the page's boxes plus its ink drawn as one picture at full size */
	function inkPicture(scale) {
		var b = N.bounds(page, heights()), w = Math.max(10, Math.ceil(b.w + 20)), h = Math.max(10, Math.ceil(b.h + 20)), k = Math.min(scale || 2, 16000 / w, 16000 / h);
		var c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k); var x = c.getContext("2d"); x.setTransform(k, 0, 0, k, 0, 0);
		var dk = ui.light; ui.light = true; page.ink.forEach(function (s) { if (s.k === "hl") strokeOn(x, s); }); page.ink.forEach(function (s) { if (s.k !== "hl") strokeOn(x, s); }); ui.light = dk;
		return { url: c.toDataURL("image/png"), w: w, h: h };
	}
	function pageClone() {
		syncAllText();
		var m = N.find(L.pages, page.id) || {}, ink = inkPicture(2), d = N.dateText(m.c || now());
		var box = document.createElement("div"); box.id = "nt-print"; box.style.cssText = "position:relative;font:16px/1.45 system-ui,Arial,sans-serif;color:#111;background:#fff;";
		box.innerHTML = '<h1 style="font-size:26px;font-weight:400;margin:0 0 4px">' + esc(m.title || "Untitled page") + '</h1><div style="font-size:12px;color:#666;margin-bottom:12px">' + esc(d.date + "  " + d.time) + "</div>";
		var area = document.createElement("div"); area.style.cssText = "position:relative;width:" + ink.w + "px;height:" + ink.h + "px;"; box.appendChild(area);
		blocksEl.querySelectorAll(".nt-blk").forEach(function (el) { var c = el.cloneNode(true); c.querySelectorAll(".nt-bh,.nt-bw,.nt-bc").forEach(function (x) { x.remove(); }); c.querySelectorAll("[contenteditable]").forEach(function (x) { x.removeAttribute("contenteditable"); }); c.style.position = "absolute"; c.style.border = "0"; area.appendChild(c); });
		var im = new Image(); im.src = ink.url; im.style.cssText = "position:absolute;left:0;top:0;width:" + ink.w + "px;height:" + ink.h + "px;pointer-events:none;"; area.appendChild(im);
		return box;
	}
	/* the page as it goes to paper: put in (true) or taken away (false). A page wider than the paper is made smaller, so nothing is cut off at the right */
	function paper(on) {
		var old = $("nt-print"); if (old) old.remove(); document.body.classList.remove("nt-printing"); if (!on || !page) return Promise.resolve(false);
		var box = pageClone(), w = parseFloat(box.lastChild.style.width) || 0; if (w > 720) box.style.zoom = Math.max(0.3, 720 / w).toFixed(3);
		document.body.appendChild(box); document.body.classList.add("nt-printing");
		var st = document.createElement("style"); st.textContent = "@page{margin:12mm}@media print{#nt-print *{color:#111 !important}#nt-print .nt-tx a{color:#1d4ed8 !important}#nt-print .nt-blk{border:0 !important}}"; box.appendChild(st);
		return Promise.all(Array.prototype.map.call(box.querySelectorAll("img"), function (i) { return i.decode ? i.decode().catch(function () { }) : 0; })).then(function () { return true; });
	}
	function printPage() {
		if (!page) return;
		paper(true).then(function () { return new Promise(function (res) { setTimeout(res, 120); }); }).then(function () { window.print(); setTimeout(function () { paper(false); }, 500); });
	}
	function pageHtmlFile() {
		if (!page) return; var box = pageClone(), imgs = box.querySelectorAll("img.nt-im, video, .nt-tx img[data-key]"), m = N.find(L.pages, page.id) || {};
		var jobs = Array.prototype.map.call(imgs, function (el) { var ik = el.getAttribute("data-key"), b = ik ? { key: ik } : N.find(page.blocks, el.closest(".nt-blk").dataset.id); if (!b || !b.key) return Promise.resolve(); return blobGet(b.key).then(function (bl) { if (!bl) return; return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { el.setAttribute("src", fr.result); res(); }; fr.readAsDataURL(bl); }); }); });
		Promise.all(jobs).then(function () {
			var html = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + esc(m.title || "Note") + '</title><style>body{margin:24px;font:16px/1.45 system-ui,Arial,sans-serif}.nt-blk img,.nt-blk video{width:100%;height:100%;object-fit:contain}.nt-emb iframe{width:100%;height:100%;border:0}.nt-tx{padding:3px 6px}</style></head><body>' + box.outerHTML + "</body></html>";
			download(new Blob([html], { type: "text/html" }), (m.title || "note").replace(/[\\/:*?"<>|]+/g, "-").slice(0, 80) + ".html");
		});
	}
	function download(blob, name) { var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 3000); }

	/* ---------- api for record.js / import.js ---------- */
	var api = {
		N: N, root: root, stage: stage, toast: toast, esc: esc, $: $, ui: ui, saveUi: saveUi, download: download,
		recOn: function (on) { root.classList.toggle("nt-recording", !!on); setTimeout(function () { layout(); drawInkNow(); }, 0); }, showBar: function () { setBar(true); },
		lib: function () { return L; }, cur: cur, page: function () { return page; }, setPanes: function (on) { ui.panes = on; paintPanes(); }, panesOn: function () { return ui.panes; }, ask: ask,
		blobPut: blobPut, blobGet: blobGet, blobKeys: blobKeys, blobDel: blobDel, kvGet: kvGet, addBlob: addBlob, pagePut: pagePut, pageGet: pageGet, pagesAll: pagesAll, pageDel: pageDel, kvPut: kvPut, flushAll: flushAll, sanitize: sanitize, imgSize: imgSize,
		openPop: openPop, closePop: closePop, newPage: newPage, openPage: openPage, openSec: openSec, openBook: openBook, addBlock: addBlock, layout: layout, touchPage: touchPage, touchLib: touchLib,
		snap: snap, tell: tell, touchLibQuiet: function () { dirtyLib = true; clearTimeout(libTimer); libTimer = setTimeout(flushLib, 50); }, busy: function () { return !!live || now() - inkAt < 2500; }, pullPage: pullPage, repaintLib: repaintLib, now: now, strokeOn: strokeOn, picsUnder: function (el) { return isDark() ? picsUnder(el) : []; }, blockHtml: blockHtml, placeBlock: placeBlock, blobUrl: blobUrl, typeset: typeset, menuAt: menuAt, changed: changed, paintPages: paintPages, renderPage: renderPage, localizeAll: localizeAll, onChange: function (f) { changeHooks.push(f); },
		cloud: null, cloudDoc: function () { return null; }, cloudDirty: function () { return false; }
	};
	api.paper = paper; api.openIn = openIn; api.editMath = editMath; api.eqHtml = eqHtml; api.printPage = printPage; api.pageHtmlFile = pageHtmlFile; api.undo = undo; api.redo = redoIt; api.stepBack = stepBack; api.zoomTo = zoomTo; api.editing = editing;
	api.paintState = paintState;
	api.keyName = function (k) { return N.keyName(k, keyMode()); }; paintKeyNames();
	window.MESNotesApp = api;

	/* ---------- start ---------- */
	paintTools(); paintPanes();
	Promise.all([kvGet("lib").catch(function () { return null; }), idb().catch(function (e) { toast(e.message); })]).then(function (r) {
		var fresh = !r[0];
		L = N.normalize(r[0] || null);
		try { var c = JSON.parse(sessionStorage.getItem("mes-notes:cur") || localStorage.getItem("mes-notes:cur") || "null"); if (c) cur = Object.assign(cur, c); api.cur = cur; } catch (e) { /* ignore */ }
		/* ?page=<id> (links on mes.fm/notes-record): open that page */
		var pm = /[?&]page=([\w-]+)/.exec(location.search), pp = pm && N.find(L.pages, pm[1]), ps = pp && N.find(L.secs, pp.sec);
		if (pm) { try { history.replaceState(history.state, "", location.pathname + location.hash); } catch (e) { /* ignore */ } }
		if (ps) { cur.page = pp.id; cur.sec = ps.id; cur.book = ps.book; }
		if (!N.find(L.books, cur.book)) cur.book = L.books[0].id;
		if (!N.find(L.secs, cur.sec) || N.find(L.secs, cur.sec).book !== cur.book) cur.sec = (N.secsOf(L, cur.book)[0] || {}).id || "";
		paintBook(); paintSecs();
		if (fresh) { kvPut("lib", L); return welcome(); }
		return openSec(cur.sec);
	}).then(function () {
		if (window.NTHistory) window.NTHistory(api);
		if (window.NTRecord) window.NTRecord(api);
		if (window.NTImport) window.NTImport(api);
		paintState();
		if (window.MESPanel) window.MESPanel.add(root, { bar: $("nt-bar"), noEsc: true, onChange: function () { setTimeout(function () { layout(); drawInkNow(); }, 60); } });
	});
	function welcome() {
		var t = now(), m = { id: N.uid(), sec: cur.sec, title: "Welcome to MES Notes", lv: 0, o: 1, c: t, u: t };
		L.pages.push(m); touchLib();
		var p = N.emptyPage(m.id, t);
		p.blocks.push({ id: N.uid(), t: "text", x: 48, y: 110, w: 640, html: "<h2>How it works</h2><ul><li><b>Type:</b> click anywhere on the page and start typing. Drag the bar above a box to move it.</li><li><b>Write:</b> pick a pen at the top (or press <b>P</b>, or <b>1</b>-<b>5</b>) and write with your pen, mouse or finger. <b>E</b> erases, <b>L</b> lassos ink to move it, <b>K</b> is a laser pointer that fades.</li><li><b>Add:</b> paste or drop pictures, paste a YouTube link, or use <b>＋ Insert</b> for videos, equations and PDFs.</li><li><b>Record:</b> press <b>● Record</b> to film this page while you write and talk.</li><li>Your notes stay in this browser. Use <b>📂 Open / Save</b> to open or keep them in OneDrive, Dropbox or Google Drive, or bring in your OneNote notebooks.</li></ul>" });
		p.ink.push({ id: N.uid(), k: "pen", c: "#d62828", s: 2.4, p: [700, 150, 0.5, 760, 140, 0.5, 820, 150, 0.5, 860, 175, 0.5] });
		return pagePut(p).then(function () { return openSec(cur.sec); });
	}
})();
