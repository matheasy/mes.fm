/* MES PDF Editor: several PDFs open at once (a tab strip over the editor), and the open PDFs, their edits, the page you were on,
   the zoom and Full window kept when this browser tab is refreshed. The files and edits are kept in this browser's IndexedDB
   ("mes-pdf-editor": store "src" = the PDF bytes, shared by tabs with the same file; store "tab" = one record per open PDF), and the
   list of tabs of THIS browser tab in sessionStorage, so another browser tab starts empty and a closed tab is forgotten
   (records not touched for 3 days are deleted when the page loads). Nothing leaves the browser. Started by app.js (PD.tabsInit). */
(function () {
	"use strict";
	var PD = window.PD, M = PD.M, $ = PD.$;
	var tabs = [], act = null, api = null, opening = 0, SKEY = "mes-pdf-editor:session", MAXB = 600 * 1024 * 1024, OLD = 3 * 864e5;

	/* ---------- IndexedDB ---------- */
	var dbp;
	function db() {
		if (!window.indexedDB) return Promise.reject(new Error("no IndexedDB"));
		return dbp || (dbp = new Promise(function (res, rej) { var r = indexedDB.open("mes-pdf-editor", 1); r.onupgradeneeded = function () { var d = r.result; if (!d.objectStoreNames.contains("tab")) d.createObjectStore("tab", { keyPath: "id" }); if (!d.objectStoreNames.contains("src")) d.createObjectStore("src"); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { dbp = null; rej(r.error); }; }));
	}
	function tx(stores, mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction(stores, mode), out = {}; fn(t, out); t.oncomplete = function () { res(out); }; t.onerror = t.onabort = function () { rej(t.error); }; }); }); }
	function getOne(store, key) { return tx([store], "readonly", function (t, o) { var r = t.objectStore(store).get(key); r.onsuccess = function () { o.v = r.result; }; }).then(function (o) { return o.v; }); }
	// a short key for a file: name, size and a hash of its first and last 64 KB (the same file opened twice is stored once)
	function srcKey(s) {
		if (s._key) return s._key; var b = s.bytes, h = 2166136261, n = b.length, i;
		function eat(a, z) { for (i = a; i < z; i++) { h ^= b[i]; h = Math.imul(h, 16777619); } }
		eat(0, Math.min(n, 65536)); eat(Math.max(65536, n - 65536), n);
		return (s._key = "f|" + n + "|" + (h >>> 0).toString(36) + "|" + String(s.name || "").slice(0, 80));
	}

	PD.srcKey = srcKey;

	/* ---------- this browser tab's list (sessionStorage) ---------- */
	function readMeta() { try { return JSON.parse(sessionStorage.getItem(SKEY) || "null"); } catch (e) { return null; } }
	function writeMeta() {
		try {
			var keep = tabs.filter(function (T) { return !T.noKeep; });
			sessionStorage.setItem(SKEY, JSON.stringify({ tabs: keep.map(function (T) { return T.id; }), names: keep.reduce(function (o, T) { o[T.id] = T.name; return o; }, {}), act: act && !act.noKeep ? act.id : null, win: api ? api.isWin() : false }));
		} catch (e) {}
	}

	/* ---------- the state of one tab ---------- */
	function newTab() { var T = { id: M.newId("t"), name: "PDF", doc: null, images: {}, hist: new M.History(80), cur: 0, dirty: false, zoom: 1, fit: true, off: 0 }; tabs.push(T); return T; }
	function offset() { var v = PD.view(), el = PD.pane().pages.children[PD.cur]; return el ? (v.scrollTop - el.offsetTop) / PD.zoom : 0; }
	function capture() { if (!act || !PD.doc) return; act.doc = PD.doc; act.images = PD.images; act.hist = PD.hist; act.cur = PD.cur; act.dirty = PD.dirty; act.zoom = PD.zoom; act.fit = !!PD.fitMode; act.off = offset(); act.name = PD.doc.name; act.split = PD.splitState(); twins(act); if (PD.notePlace) PD.notePlace(); }
	/* the same PDF open twice (PD.dupTab): the tabs share one doc, its history and its pictures, so an edit in one is an edit in the other */
	function twins(T) { if (T.doc) tabs.forEach(function (x) { if (x !== T && x.doc === T.doc) { x.dirty = T.dirty; x.name = T.name; } }); }
	function others(T) { return T.doc ? tabs.filter(function (x) { return x !== T && x.doc === T.doc; }) : []; }
	PD.placeOffset = offset;
	function blank() { PD.doc = null; PD.images = {}; PD.hist = new M.History(80); PD.sel = null; PD.setSplit("1"); PD.cur = 0; PD.dirty = false; PD.layout(); }
	function apply(T) {
		act = T; PD.doc = T.doc; PD.images = T.images; PD.hist = T.hist; PD.sel = null; PD.dropViews(); PD.setSplit(T.split || "1", T); PD.dirty = T.dirty;
		T.doc._keep = true; PD.zoomText();
		PD.switching = true; try { PD.layout(); PD.emit("open"); PD.emit("history"); } finally { PD.switching = false; }
		if (PD.fitMode && api) api.refit();
		PD.eachPane(function (v) { var el = v.pages.children[PD.cur]; if (el) v.el.scrollTop = el.offsetTop + (v.off0 || 0) * PD.zoom; PD.trackCurrent(); }); T.doc._placed = true;
		PD.status(); render(); writeMeta();
	}
	PD.tabCount = function () { return tabs.length; };
	PD.openDocs = function () { capture(); return uniq(tabs.filter(function (T) { return T.doc; })); };
	function uniq(l) { return l.map(function (T) { return T.doc; }).filter(function (d, i, a) { return a.indexOf(d) === i; }); }
	PD.dirtyDocs = function () { capture(); return uniq(tabs.filter(function (T) { return T.doc && T.dirty; })); };
	PD.showDoc = function (d) { if (act && act.doc === d && PD.doc === d) return Promise.resolve(); var T = tabs.filter(function (x) { return x.doc === d; })[0]; return T ? activate(T) : Promise.resolve(); };
	PD.closeTab = function () { return act ? close(act) : Promise.resolve(false); };
	// the same PDF in a second tab, at the same place
	PD.dupTab = function () {
		if (!act || !PD.doc) return; if (PD.isEditing && PD.isEditing()) PD.endEdit(); if (!PD.doc.share) PD.doc.share = M.newId("s"); capture(); var S = act, T = newTab(); tabs.splice(tabs.indexOf(T), 1); tabs.splice(tabs.indexOf(S) + 1, 0, T);
		["name", "doc", "images", "hist", "cur", "dirty", "zoom", "fit", "off"].forEach(function (k) { T[k] = S[k]; }); apply(T); saveNow(); PD.toast("The same PDF in a second tab. What you change in one shows in the other.", 4000);
	};
	PD.tabsOf = function (share) { capture(); return tabs.filter(function (T) { return T.doc && T.doc.share === share; }); };
	PD.tabsChanged = function () { render(); saveSoon(); };
	PD.stepTab = function (n) { if (tabs.length > 1) activate(tabs[(tabs.indexOf(act) + n + tabs.length) % tabs.length]); };
	PD.anyDirty = function () { capture(); return tabs.some(function (T) { return T.dirty; }); };

	/* ---------- keeping it for a refresh ---------- */
	var saveT;
	function saveSoon(ms) { clearTimeout(saveT); saveT = setTimeout(saveNow, ms == null ? 700 : ms); }
	function saveNow() {
		clearTimeout(saveT); if (PD.noKeep) return Promise.resolve(); if (!act || !PD.doc || act.doc !== PD.doc) return Promise.resolve(); capture(); var T = act, d = T.doc;
		var total = d.srcs.reduce(function (a, s) { return a + s.bytes.length; }, 0);
		if (total > MAXB) { if (!T.noKeep) { T.noKeep = true; writeMeta(); } return Promise.resolve(); }
		var rec = { id: T.id, t: Date.now(), name: d.name, srcs: d.srcs.map(srcKey), snap: PD.snapshot(), bmFrom: d.bmFrom || null, bm0: d.bm0 || null, cur: T.cur, off: T.off, zoom: T.zoom, fit: T.fit, dirty: T.dirty,
			images: Object.keys(T.images).reduce(function (o, k) { var r = T.images[k]; o[k] = { data: r.data, w: r.w, h: r.h }; return o; }, {}) };
		rec.share = d.share || null; rec.split = T.split;
		var all = [rec].concat(others(T).map(function (x) { return Object.assign({}, rec, { id: x.id, cur: x.cur, off: x.off, zoom: x.zoom, fit: x.fit, split: x.split }); }));
		writeMeta();
		return tx(["tab", "src"], "readwrite", function (t) { d.srcs.forEach(function (s) { if (!s._stored) { t.objectStore("src").put({ name: s.name, bytes: s.bytes, t: Date.now() }, srcKey(s)); s._stored = true; } }); all.forEach(function (r) { t.objectStore("tab").put(r); }); })
			.catch(function (e) { d.srcs.forEach(function (s) { s._stored = false; }); console.warn("PDF not kept for a refresh", e); });
	}
	// records of tabs closed or not opened for 3 days go, then the files no tab uses any more
	function cleanup() {
		var live = {}; tabs.forEach(function (T) { live[T.id] = 1; });
		return tx(["tab", "src"], "readwrite", function (t) {
			var ts = t.objectStore("tab"), used = {};
			ts.openCursor().onsuccess = function (e) {
				var c = e.target.result; if (c) { var r = c.value; if (!live[r.id] && r.t < Date.now() - OLD) c.delete(); else (r.srcs || []).forEach(function (k) { used[k] = 1; }); c.continue(); return; }
				t.objectStore("src").openKeyCursor().onsuccess = function (e2) { var k = e2.target.result; if (!k) return; if (!used[k.primaryKey]) t.objectStore("src").delete(k.primaryKey); k.continue(); };
			};
		}).catch(function () {});
	}
	function forget(T) { tx(["tab"], "readwrite", function (t) { t.objectStore("tab").delete(T.id); }).then(cleanup, function () {}); }

	// a tab listed after a refresh: its PDF is read back from IndexedDB the first time it is shown
	async function load(T) {
		var rec = await getOne("tab", T.id); if (!rec) throw new Error("gone");
		T.cur = rec.cur || 0; T.off = rec.off || 0; T.zoom = rec.zoom || 1; T.fit = rec.fit !== false; T.split = rec.split || "1";
		function joined() { var x = rec.share && tabs.filter(function (x) { return x !== T && x.doc && x.doc.share === rec.share; })[0]; if (x) { T.doc = x.doc; T.images = x.images; T.hist = x.hist; T.dirty = x.dirty; T.name = x.name; T.pend = false; } return !!x; }
		if (joined()) return;
		PD.busy(true, "Opening " + rec.name + "...");
		try {
			var srcs = [];
			for (var i = 0; i < rec.srcs.length; i++) { var r = await getOne("src", rec.srcs[i]); if (!r) throw new Error("gone"); var s = await PD.loadSource(r.bytes, r.name); s._key = rec.srcs[i]; s._stored = true; srcs.push(s); }
			if (joined()) return;   // the other tab of the same PDF got there first
			var d = JSON.parse(rec.snap);
			T.doc = { name: rec.name, share: rec.share || undefined, srcs: srcs, bms: d.bms || [], bmFrom: rec.bmFrom || undefined, bm0: rec.bm0 || undefined, pages: d.pages.map(function (q) { var p = Object.assign({}, q); p.proxy = q.blank ? null : srcs[q.src].proxies[q.index]; return p; }) };
			T.images = rec.images || {}; T.hist = new M.History(80); T.hist.reset(rec.snap); T.dirty = !!rec.dirty; T.name = rec.name; T.pend = false;
		} finally { PD.busy(false); }
		if (rec.share && PD.sameAsk) PD.sameAsk(T.doc);
	}
	async function activate(T) {
		if (PD.saving) await PD.saving;
		if (T === act && PD.doc === T.doc) return;
		if (PD.isEditing && PD.isEditing()) PD.endEdit();
		capture(); if (act && act !== T) saveNow();
		if (T.pend) {
			try { await load(T); }
			catch (e) { PD.toast(T.name + " could not be opened again" + (e && e.message === "gone" ? " (it was too big to keep, or the browser cleared it)." : "."), 5000); drop(T); if (act && act !== T && act.doc) apply(act); else { act = null; blank(); PD.emit("open"); render(); } return; }
		}
		apply(T);
	}
	function drop(T) { var i = tabs.indexOf(T); if (i >= 0) tabs.splice(i, 1); render(); writeMeta(); }
	async function close(T) {
		if (PD.saving) await PD.saving; if (PD.isEditing && PD.isEditing()) PD.endEdit();
		if (T === act) capture();
		if (others(T).length) { /* it stays open in the other tab: nothing is lost */ }
		else if (T.dirty && PD.pickHome) {   // the desktop app: Save / Don't save / Cancel
			await activate(T); var a = await PD.ask("Save the changes to " + T.name + "?", "Your changes are lost if you don't save them.", [["save", "Save", 1], ["lose", "Don't save", 0], ["no", "Cancel", 0]]);
			if (a === "save") { if (!(await PD.saveHome())) return false; } else if (a !== "lose") return false;
		} else if (T.dirty && !window.confirm(T.name + " has unsaved edits. Close it and lose them?")) return false;
		if (T.doc && !others(T).length && PD.sameBye) PD.sameBye(T.doc);
		var i = tabs.indexOf(T); drop(T); forget(T);
		if (T !== act) return;
		var next = tabs[Math.min(i, tabs.length - 1)];
		if (next) { act = null; activate(next); } else { act = null; blank(); PD.switching = true; try { PD.emit("open"); } finally { PD.switching = false; } PD.status(); render(); writeMeta(); }
	}

	/* ---------- opening: a PDF opened while another is open goes into a new tab ---------- */
	function wrapOpen(fn) {
		return async function () {
			if (PD.saving) await PD.saving;
			var prev = null; opening++;
			try {
				if (PD.doc) { capture(); saveNow(); prev = act; act = newTab(); blank(); render(); } else if (!act) { act = newTab(); }
				var mine = act; await fn.apply(PD, arguments);
				if (!PD.doc || act !== mine) { if (act === mine) { drop(mine); act = null; if (prev) apply(prev); else render(); } return; }
				mine.doc = PD.doc; mine.name = PD.doc.name; mine.doc._keep = true; render(); saveNow();
			} finally { opening--; }
		};
	}
	// a PDF that came from another window of the same PDF (same.js): make() -> { doc, images, dirty, snap }
	PD.openMade = wrapOpen(async function (name, make) { PD.busy(true, "Opening " + name + "..."); try { await PD.ensureLibs(); var r = await make(); PD.doc = r.doc; PD.images = r.images; PD.sel = null; PD.cur = 0; PD.dirty = r.dirty; PD.hist.reset(r.snap); PD.layout(true); PD.emit("open"); } finally { PD.busy(false); } });
	PD.open = wrapOpen(PD.open); PD.newBlank = wrapOpen(PD.newBlank);

	/* ---------- the strip ---------- */
	var strip, tabTog, tabsOff = false;
	try { tabsOff = localStorage.getItem("mes-pdf-editor:tabsoff") === "1"; } catch (e) {}
	// narrow editor (pd-compact): the tabs get their own full-width row under the top bar (they were squeezed to nothing beside the
	// buttons), and a "▤ N" button in the top row shows / hides that row to save height (choice kept in localStorage)
	function place() {
		if (!strip) return; var root = $("pd"), compact = root.classList.contains("pd-compact"), top = root.querySelector(".pd-top");
		if (compact) { if (strip.previousElementSibling !== top) top.parentNode.insertBefore(strip, top.nextSibling); strip.classList.add("pd-dtrow"); }
		else { var nm = $("pd-name"); if (nm && strip.previousElementSibling !== nm) nm.parentNode.insertBefore(strip, nm.nextSibling); strip.classList.remove("pd-dtrow"); }
		var on = tabs.length > 0;
		root.classList.toggle("pd-tabsoff", compact && on && tabsOff);
		if (tabTog) {
			tabTog.hidden = !(compact && on);
			tabTog.setAttribute("aria-pressed", String(!tabsOff));
			tabTog.innerHTML = '<span aria-hidden="true">&#9636;</span> ' + tabs.length + '<span class="pd-tt-c" aria-hidden="true">' + (tabsOff ? " &#9662;" : " &#9652;") + "</span>";
			tabTog.title = (tabsOff ? "Show" : "Hide") + " the row of open PDFs (" + tabs.length + " open)";
			tabTog.setAttribute("aria-label", tabTog.title);
		}
	}
	function render() {
		if (!strip) return; var root = $("pd"), on = tabs.length > 0; strip.hidden = !on; root.classList.toggle("pd-hastabs", on); place();
		strip.innerHTML = tabs.map(function (T) {
			var me = T === act, nth = T.doc ? tabs.filter(function (x) { return x.doc === T.doc; }).indexOf(T) : 0, nm = M.esc((T.name || "PDF") + (nth ? " (" + (nth + 1) + ")" : "")), dirty = me ? PD.dirty : T.dirty;
			return '<div class="pd-dt' + (me ? " is-on" : "") + '" role="tab" tabindex="' + (me ? 0 : -1) + '" aria-selected="' + me + '" draggable="true" data-id="' + T.id + '" title="' + nm + (T.noKeep ? " (too big to keep after a refresh)" : "") + '"><span class="pd-dt-n">' + nm + '</span>' + (dirty ? '<span class="pd-dt-d" aria-label="unsaved edits" title="Unsaved edits">●</span>' : "") + '<button type="button" class="pd-dt-x" data-x="' + T.id + '" aria-label="Close ' + nm + '" title="Close">✕</button></div>';
		}).join("") + '<button type="button" class="pd-dt-add" id="pd-dt-add" title="Open another PDF in a new tab (Ctrl+O)" aria-label="Open another PDF in a new tab">+</button>';
		var cur = strip.querySelector(".is-on"); if (cur && cur.scrollIntoView) { var r = cur.getBoundingClientRect(), s = strip.getBoundingClientRect(); if (r.left < s.left || r.right > s.right) strip.scrollLeft += r.left - s.left - 20; }
	}
	function byId(id) { return tabs.filter(function (T) { return T.id === id; })[0]; }
	function wire() {
		strip = $("pd-doctabs"); if (!strip) return;
		tabTog = document.createElement("button"); tabTog.type = "button"; tabTog.id = "pd-tabtog"; tabTog.className = "pd-ib pd-ib--txt"; tabTog.hidden = true;
		var nm0 = $("pd-name"); nm0.parentNode.insertBefore(tabTog, nm0);
		tabTog.addEventListener("click", function () { tabsOff = !tabsOff; try { localStorage.setItem("mes-pdf-editor:tabsoff", tabsOff ? "1" : "0"); } catch (e) {} place(); if (PD.layout) PD.layout(); });
		if (window.MutationObserver) { var c0 = null; new MutationObserver(function () { var c = $("pd").classList.contains("pd-compact"); if (c !== c0) { c0 = c; place(); } }).observe($("pd"), { attributes: true, attributeFilter: ["class"] }); }
		strip.addEventListener("click", function (e) { var x = e.target.closest("[data-x]"); if (x) { e.stopPropagation(); var T = byId(x.dataset.x); if (T) close(T); return; } if (e.target.closest("#pd-dt-add")) { $("pd-file").click(); return; } var t = e.target.closest(".pd-dt"); if (t) { var T2 = byId(t.dataset.id); if (T2) activate(T2); } });
		strip.addEventListener("auxclick", function (e) { if (e.button !== 1) return; var t = e.target.closest(".pd-dt"), T = t && byId(t.dataset.id); if (T) { e.preventDefault(); close(T); } });
		strip.addEventListener("mousedown", function (e) { if (e.button === 1 && e.target.closest(".pd-dt")) e.preventDefault(); });
		strip.addEventListener("keydown", function (e) {
			var t = e.target.closest(".pd-dt"); if (!t) return; var i = tabs.indexOf(byId(t.dataset.id)), j = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : -2;
			if (e.key === "Delete") { e.preventDefault(); close(tabs[i]); return; } if (e.key === "Enter" || e.key === " ") { e.preventDefault(); activate(tabs[i]); return; }
			if (j >= -1 && tabs[j]) { e.preventDefault(); activate(tabs[j]).then(function () { var el = strip.querySelector(".is-on"); if (el) el.focus(); }); }
		});
		// drag a tab along the strip to change the order
		var dragId = null;
		strip.addEventListener("dragstart", function (e) { var t = e.target.closest(".pd-dt"); if (!t) return; dragId = t.dataset.id; e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", t.title); } catch (x) {} });
		strip.addEventListener("dragover", function (e) { if (dragId) e.preventDefault(); });
		strip.addEventListener("drop", function (e) { if (!dragId) return; e.preventDefault(); var t = e.target.closest(".pd-dt"), A = byId(dragId), B = t && byId(t.dataset.id); dragId = null; if (!A || !B || A === B) return; var r = t.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2; tabs.splice(tabs.indexOf(A), 1); tabs.splice(tabs.indexOf(B) + (after ? 1 : 0), 0, A); render(); writeMeta(); });
		strip.addEventListener("dragend", function () { dragId = null; });
	}

	/* ---------- start ---------- */
	PD.tabsInit = function (a) {
		api = a; wire();
		var st0 = PD.status; PD.status = function () { st0(); var nb = $("pd-nativebtn"); if (nb) nb.hidden = !PD.doc; if (act && act.doc === PD.doc && act.dirty !== PD.dirty) { act.dirty = PD.dirty; twins(act); render(); } else if (act && PD.doc && act.name !== PD.doc.name) { act.name = PD.doc.name; twins(act); render(); } };
		PD.on("history", function () { saveSoon(); }); PD.on("cur", function () { saveSoon(900); }); PD.on("layout", function () { saveSoon(900); });
		PD.on("scroll", function () { if (PD.doc) saveSoon(600); }); PD.on("panes", function () { saveSoon(); });
		window.addEventListener("pagehide", function () { saveNow(); }); document.addEventListener("visibilitychange", function () { if (document.hidden) saveNow(); });
		if (window.MutationObserver) { var w0 = a.isWin(); new MutationObserver(function () { var w = a.isWin(); if (w !== w0) { w0 = w; writeMeta(); } }).observe($("pd"), { attributes: true, attributeFilter: ["class"] }); }
		// Ctrl+Tab is taken by the browser: Alt+PageDown / Alt+PageUp go to the next / previous PDF
		document.addEventListener("keydown", function (e) { if (!e.altKey || tabs.length < 2 || (e.key !== "PageDown" && e.key !== "PageUp")) return; e.preventDefault(); var i = tabs.indexOf(act), j = (i + (e.key === "PageDown" ? 1 : -1) + tabs.length) % tabs.length; activate(tabs[j]); });
		var meta = readMeta();
		if (meta && meta.win && !a.isWin()) a.toggleWin(true);
		if (meta && meta.tabs && meta.tabs.length) {
			var back = meta.tabs.map(function (id) { return { id: id, name: (meta.names && meta.names[id]) || "PDF", pend: true, hist: new M.History(80), images: {} }; });
			tabs = back.concat(tabs); render();
			var first = byId(meta.act) || back[0];
			if (!PD.doc && !opening) activate(first).then(cleanup); else cleanup();
		} else cleanup();
		PD.status();
	};
})();
