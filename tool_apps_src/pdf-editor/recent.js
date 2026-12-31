/* MES PDF Editor: recently opened PDFs (the list on the start screen and the Recent button).
   On mes.fm/pdf and in the phone app: IndexedDB "mes-pdf-recent", store "files" = { key, name, size, time, blob | handle | big }. A page can't open a file
   again by its place on the disk, so it keeps a copy of the PDF as it was opened; the installed web app gets a file handle and keeps that instead
   (it reads the file itself, and Save writes into it). Too big to copy (M.RECENT.one) = only the name is kept.
   In the desktop app PD.recentHost (pdf-desktop/desktop.js) keeps places on the disk: { list() -> [{ key, name, note, time }], open(key), forget(key | ""), on(bool | undefined) -> bool }.
   Nothing leaves the device. Uses PD. */
(function () {
	"use strict";
	var PD = window.PD, M = PD.M, $ = PD.$, desk = !!window.MESPdfDesk, OFF = "mes-pdf-editor:norecent", off = false;
	try { off = localStorage.getItem(OFF) === "1"; } catch (e) {}

	/* ---------- the store ---------- */
	var dbp;
	function db() {
		if (!window.indexedDB) return Promise.reject(new Error("no IndexedDB"));
		return dbp || (dbp = new Promise(function (res, rej) { var r = indexedDB.open("mes-pdf-recent", 1); r.onupgradeneeded = function () { r.result.createObjectStore("files", { keyPath: "key" }); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { dbp = null; rej(r.error); }; }));
	}
	function store(mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction("files", mode), q = fn(t.objectStore("files")); t.oncomplete = function () { res(q && q.result); }; t.onerror = t.onabort = function () { rej(t.error); }; }); }); }
	function all() { return store("readonly", function (s) { return s.getAll(); }).then(function (l) { return (l || []).sort(function (a, b) { return b.time - a.time; }); }); }
	async function put(rec) {
		await store("readwrite", function (s) { s.put(rec); });
		var drop = M.recentPrune((await all()).map(function (r) { return { key: r.key, size: r.blob ? r.blob.size : 0 }; }));
		if (drop.length) await store("readwrite", function (s) { drop.forEach(function (k) { s.delete(k); }); });
	}
	async function remember(file) {
		if (off || desk || !PD.doc || !PD.doc.srcs[0]) return;
		var s = PD.doc.srcs[0], rec = { key: PD.srcKey(s), name: file.name || PD.doc.name, size: s.bytes.length, time: Date.now() }, h = file.mesHandle;
		if (h) {   // the same file changed since last time has another key: one line per file
			rec.handle = h; var l = await all(); for (var i = 0; i < l.length; i++) if (l[i].handle && l[i].key !== rec.key && await h.isSameEntry(l[i].handle).catch(function () { return false; })) await forget(l[i].key);
		} else if (rec.size > M.RECENT.one) rec.big = true; else rec.blob = new Blob([s.bytes], { type: "application/pdf" });
		try { await put(rec); } catch (e) { console.warn("Not kept in the recent list", e); }   // storage full or switched off in the browser
		show();
	}
	function forget(key) { return store("readwrite", function (s) { if (key) s.delete(key); else s.clear(); }); }

	/* ---------- the place in each PDF: localStorage "mes-pdf-editor:places", kept while "Remember the PDFs I open" is on ---------- */
	var PL = "mes-pdf-editor:places", noteT, lastNote = "";
	function places() { try { var l = JSON.parse(localStorage.getItem(PL) || "[]"); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
	function setPlaces(l) { try { if (l.length) localStorage.setItem(PL, JSON.stringify(l)); else localStorage.removeItem(PL); } catch (e) {} }
	function dropPlace(key) { lastNote = ""; setPlaces(key ? places().filter(function (x) { return x.k !== key; }) : []); }
	function placeKey(d) { return d.home && d.home.path || d._pk || (d.srcs[0] ? PD.srcKey(d.srcs[0]) : ""); }
	// with unsaved changes the file still has its old pages: the page is counted in the file, not in what is on the screen
	function filePage(d, i) { if (!PD.dirty) return i; for (; i >= 0; i--) { var p = d.pages[i]; if (p && !p.blank && p.src === 0) return p.index; } return 0; }
	PD.notePlace = function () {
		var d = PD.doc; if (off || !kept || !d || !d._placed) return; var k = placeKey(d); if (!k) return;
		var r = { k: k, n: d.name, p: PD.dirty && d.srcs[0] ? d.srcs[0].proxies.length : d.pages.length, cur: filePage(d, PD.cur), off: Math.round(PD.placeOffset()), z: PD.fitMode ? 0 : Math.round(PD.zoom * 1000) / 1000 }, s = JSON.stringify(r);
		if (s === lastNote) return; lastNote = s; r.t = Date.now(); setPlaces(M.placePut(places(), r));
	};
	function noteSoon() { clearTimeout(noteT); noteT = setTimeout(PD.notePlace, 500); }
	PD.on("cur", noteSoon); PD.on("layout", noteSoon); PD.on("saved", function () { lastNote = ""; noteSoon(); }); $("pd-view").addEventListener("scroll", noteSoon, { passive: true });
	window.addEventListener("pagehide", function () { PD.notePlace(); }); document.addEventListener("visibilitychange", function () { if (document.hidden) PD.notePlace(); });
	function goBack(d) {
		var r = off || !kept ? null : M.placeFind(places(), placeKey(d), d.name, d.pages.length), el, v = $("pd-view");
		if (r) {
			if (!r.z) PD.emit("room"); else if (Math.abs(r.z - PD.zoom) > 0.001) PD.setZoom(r.z);   // "room" = fit to the width now, not in a moment: that would move the page
			el = $("pd-pages").children[Math.min(r.cur || 0, d.pages.length - 1)];
			if (el && (r.cur || r.off > 0)) { v.scrollTop = el.offsetTop + (r.off || 0) * PD.zoom; PD.trackCurrent(); if (r.cur > 0) PD.toast("Back on page " + (r.cur + 1) + " of " + d.pages.length + ", where you were", 3000); }
		}
		d._placed = true;
	}

	/* ---------- every opened PDF is noted ---------- */
	var open0 = PD.open, home0 = PD.openHome;
	PD.open = async function (file) { var was = PD.doc; await open0.apply(PD, arguments); if (PD.doc && PD.doc !== was) { if (file.mesPath) PD.doc._pk = file.mesPath; try { goBack(PD.doc); } catch (e) { PD.doc._placed = true; console.warn(e); } remember(file).catch(function () {}); } };
	PD.openHome = function (file, home) { if (home.handle) file.mesHandle = home.handle; if (home.path) file.mesPath = home.path; return home0.call(PD, file, home); };

	async function reopen(key) {
		var r = await store("readonly", function (s) { return s.get(key); }); if (!r) return show();
		var d = (PD.openDocs ? PD.openDocs() : []).filter(function (x) { return x.srcs[0] && PD.srcKey(x.srcs[0]) === key; })[0]; if (d) return PD.showDoc(d);
		if (r.handle) {
			var h = r.handle, f;
			if (h.requestPermission && (await h.requestPermission({ mode: "read" })) !== "granted") return gone(r, "The browser may not open " + r.name, "It asks before a page may read a file again. Press the PDF in the list once more and choose Allow, or choose the file yourself.");
			try { f = await h.getFile(); } catch (e) { return gone(r, r.name + " is not there any more", e && e.name === "NotFoundError" ? "It was moved, renamed or deleted, or it is on a disk that is not connected. Choose it where it is now, or take it off the list." : "The browser could not read it. Choose the file yourself, or take it off the list."); }
			return PD.openHome(f, PD.handleHome(h, f));
		}
		if (r.big || !r.blob) return gone(r, "Choose " + r.name + " again", "At " + M.formatBytes(r.size) + " it was too big to keep a copy of, so only its name is in the list.");
		return PD.open(new File([r.blob], r.name, { type: "application/pdf" }));
	}
	async function gone(r, title, text) {
		var a = await PD.ask(title, text, [["pick", "Choose the file", 1], ["drop", "Take it off the list", 0], ["no", "Cancel", 0]]);
		if (a === "pick") $("pd-file").click(); else if (a === "drop") { await forget(r.key); show(); }
	}
	var mine = {
		list: function () { return off ? Promise.resolve([]) : all().then(function (l) { return l.map(function (r) { return { key: r.key, name: r.name, note: M.formatBytes(r.size), time: r.time }; }); }); },
		open: reopen, forget: forget,
		on: function (v) { if (v !== undefined) { off = !v; try { if (off) localStorage.setItem(OFF, "1"); else localStorage.removeItem(OFF); } catch (e) {} if (off) forget("").catch(function () {}); } return !off; }
	};
	function host() { return PD.recentHost || mine; }

	/* ---------- the two lists ---------- */
	var box = $("pd-recent"), menu = $("pd-recmenu"), btn = $("pd-recbtn"), list = [], kept = true;
	function rows(l) {
		var pl = places();
		return l.map(function (r) {
			var k = M.esc(r.key), n = M.esc(r.name), at = M.placeFind(pl, r.key), pg = at && at.p > 1 ? "page " + (at.cur + 1) + " of " + at.p + " \u00b7 " : "";
			return '<div class="pd-rec" data-n="' + M.esc(M.recentNorm(r.name + " " + (r.note || ""))) + '"><button type="button" class="pd-rec-o" data-rk="' + k + '" title="' + n + (desk ? "\n" + M.esc(r.note || "") : "") + '"><b>' + n + "</b><small>" + M.esc(pg + M.ago(r.time, Date.now()) + (r.note ? " \u00b7 " + r.note : "")) + '</small></button><button type="button" class="pd-rec-x" data-rx="' + k + '" aria-label="Take ' + n + ' off the list" title="Take it off the list">\u2715</button></div>';
		}).join("");
	}
	function fill(el, head) {
		var q = el.querySelector(".pd-rec-q"), had = q ? q.value : "";
		el.innerHTML = head + (list.length > 9 ? '<input type="search" class="pd-rec-q" placeholder="Find a PDF" aria-label="Find a recent PDF" autocomplete="off" spellcheck="false">' : "")
			+ (list.length ? '<div class="pd-rec-l">' + rows(list) + '</div><div class="pd-rec-none" hidden>No PDF with that name.</div>' : "")
			+ (list.length ? '<div class="pd-rec-f">' + (desk ? "Only on this computer." : "Kept on this device only, as you opened them.") + ' <button type="button" class="pd-rec-c" data-rclear="1">Clear all</button></div>' : "");
		q = el.querySelector(".pd-rec-q"); if (q && had) { q.value = had; sift(el); }
	}
	function sift(el) { var q = el.querySelector(".pd-rec-q"), w = q ? q.value : "", n = 0; [].forEach.call(el.querySelectorAll(".pd-rec"), function (r) { r.hidden = !M.recentHit(r.dataset.n, w); if (!r.hidden) n++; }); var o = el.querySelector(".pd-rec-none"); if (o) o.hidden = n > 0; }
	async function show() {
		try { list = await host().list(); kept = await host().on(); } catch (e) { list = []; }
		var c = $("pd-reckeep"); if (c) c.checked = kept;
		box.hidden = !list.length && !kept; fill(box, '<div class="pd-rec-h">Recent PDFs</div>' + (list.length ? "" : '<div class="pd-rec-none">PDFs you open show up here, and open again on the page where you were.</div>'));
		fill(menu, '<div class="pd-rec-h">Recent PDFs</div>' + (list.length ? "" : '<div class="pd-rec-none">' + (kept ? "PDFs you open show up here." : "Nothing is kept: \u201cRemember the PDFs I open\u201d is off on the start screen.") + "</div>"));
		if (!menu.hidden) place();
	}
	PD.showRecent = show;
	function place() {   // under the button, inside the editor (which may fill the window)
		var root = $("pd").getBoundingClientRect(), a = btn.getBoundingClientRect(), b = a.width ? a : $("pd-more").getBoundingClientRect(), w = Math.min(380, root.width - 16);
		menu.style.width = w + "px"; menu.style.left = Math.max(8, Math.min(b.left - root.left, root.width - w - 8)) + "px"; menu.style.top = b.bottom - root.top + 4 + "px"; menu.style.maxHeight = Math.max(150, Math.min(root.bottom, window.innerHeight) - b.bottom - 14) + "px";
	}
	function shut() { if (menu.hidden) return; menu.hidden = true; btn.setAttribute("aria-expanded", "false"); }
	btn.addEventListener("click", function (e) {
		e.stopPropagation(); if (!menu.hidden) return shut(); var at = btn.getBoundingClientRect();
		show().then(function () { menu.hidden = false; btn.setAttribute("aria-expanded", "true"); place(); var q = menu.querySelector(".pd-rec-q, .pd-rec-o"); if (q && !(window.matchMedia && matchMedia("(pointer: coarse)").matches)) q.focus({ preventScroll: true }); });
		if (at.width && $("pd-morebar").contains(btn)) $("pd-morebar").hidden = true, $("pd-more").setAttribute("aria-expanded", "false");
	});
	document.addEventListener("pointerdown", function (e) { if (!menu.contains(e.target) && !btn.contains(e.target)) shut(); }, true);
	window.addEventListener("resize", shut);
	function fail(e) { console.error(e); PD.toast("Could not open it: " + ((e && e.message) || e), 5000); }
	[box, menu].forEach(function (el) {
		el.addEventListener("click", function (e) {
			var o = e.target.closest("[data-rk]"), x = e.target.closest("[data-rx]"), again = function () { return show().then(function () { var n = el.querySelector(".pd-rec-q, .pd-rec-o"); if (n && !el.hidden) n.focus({ preventScroll: true }); }); };
			if (o) { shut(); Promise.resolve(host().open(o.dataset.rk)).catch(fail); }
			else if (x) dropPlace(x.dataset.rx), host().forget(x.dataset.rx).then(again).catch(fail);
			else if (e.target.closest("[data-rclear]")) PD.ask("Clear the list of recent PDFs?", desk ? "Your PDF files stay where they are." : "The copies kept on this device are deleted too. Your own PDF files stay where they are.", [["yes", "Clear all", 1], ["no", "Cancel", 0]]).then(function (a) { if (a === "yes") { dropPlace(""); return host().forget("").then(show); } }).catch(fail);
		});
		el.addEventListener("input", function () { sift(el); });
		el.addEventListener("keydown", function (e) {
			e.stopPropagation(); if (e.key === "Escape" && el === menu) { e.preventDefault(); shut(); btn.focus(); return; }
			var os = [].filter.call(el.querySelectorAll(".pd-rec-o"), function (b) { return !b.parentNode.hidden; }), i = os.indexOf(document.activeElement);
			if (e.key === "Enter" && e.target.matches(".pd-rec-q")) { e.preventDefault(); if (os[0]) os[0].click(); }
			else if (e.key === "ArrowDown" && os[i + 1]) { e.preventDefault(); os[i + 1].focus(); }
			else if (e.key === "ArrowUp" && i > 0) { e.preventDefault(); os[i - 1].focus(); }
		});
	});
	var keep = $("pd-reckeep"); if (keep) keep.addEventListener("change", function () { if (!keep.checked) dropPlace(""); Promise.resolve(host().on(keep.checked)).then(show); });
	PD.on("open", function () { shut(); if (!PD.doc) show().then(function () { var e = $("pd-empty"); if (e) e.scrollTop = 0; }); });
	if (!desk) show();
})();
