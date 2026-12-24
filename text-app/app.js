/* MES Text app only: new file, recent files, and unsaved typing that survives the app being closed (IndexedDB mes-text-app). */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); }, X = window.MESTextDebug, ed = $("tx-editor"), KEEP = 12, MAX = 8e6;
	var idb = new Promise(function (res, rej) { var r = indexedDB.open("mes-text-app", 1); r.onupgradeneeded = function () { r.result.createObjectStore("files", { keyPath: "k" }); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; });
	function store(mode, fn) { return idb.then(function (d) { return new Promise(function (res, rej) { var tx = d.transaction("files", mode), q = fn(tx.objectStore("files")); tx.oncomplete = function () { res(q && q.result); }; tx.onerror = function () { rej(tx.error); }; }); }); }
	function all() { return store("readonly", function (s) { return s.getAll(); }).then(function (a) { return a.sort(function (x, y) { return y.t - x.t; }); }).catch(function () { return []; }); }
	function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"); }
	var key = null, seen = null, last = "", closed = false;
	function now() { var D = X.doc; if (!D) return null; return D.editing ? ed.value : D.text; }
	function keep() {
		var D = X.doc; if (!D || closed) return Promise.resolve();
		if (D !== seen) { seen = D; last = ""; key = D.appKey || (D.appKey = "f" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)); }
		var text = now(), edited = !!D.dirty || (D.editing && text !== D.text), sig = D.name + "|" + edited + "|" + text.length + "|" + text;
		if (sig === last || (!text && !edited) || text.length > MAX) return Promise.resolve();
		last = sig;
		var rec = { k: key, name: D.name, t: Date.now(), size: D.size || text.length, edited: edited };
		if (!edited && D.bytes) rec.bytes = D.bytes; else rec.text = text;
		return all().then(function (a) {
			var gone = a.filter(function (r) { return r.k !== key && r.name === rec.name && !r.edited; }).concat(a.filter(function (r) { return r.k !== key; }).slice(KEEP - 1).filter(function (r) { return !r.edited; }));
			return store("readwrite", function (s) { gone.forEach(function (r) { s.delete(r.k); }); s.put(rec); });
		}).catch(function () { });
	}
	setInterval(keep, 2500);
	document.addEventListener("visibilitychange", function () { if (document.hidden) keep(); });
	function open(r) {
		return keep().then(function () {
			X.open(r.bytes ? r.bytes.slice().buffer : new TextEncoder().encode(r.text || "").buffer, r.name, {});
			var D = X.doc; D.appKey = r.k; if (r.edited) { D.dirty = true; D.bytes = null; X.render(); }
		});
	}
	function paint() {
		var box = $("app-recent"); if (!box || X.doc) return;
		all().then(function (a) {
			box.hidden = !a.length;
			box.lastElementChild.innerHTML = a.map(function (r) { return '<div class="ar"><button type="button" class="ao" data-k="' + r.k + '"><b>' + esc(r.name) + "</b><small>" + new Date(r.t).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) + (r.edited ? " &middot; not saved to a file yet" : "") + '</small></button><button type="button" class="ax" data-x="' + r.k + '" aria-label="Remove ' + esc(r.name) + ' from this list">&#10005;</button></div>'; }).join("");
		});
	}
	$("app-recent").addEventListener("click", function (e) {
		var o = e.target.closest("[data-k]"), x = e.target.closest("[data-x]");
		if (o) all().then(function (a) { var r = a.filter(function (y) { return y.k === o.dataset.k; })[0]; if (r) open(r); });
		if (x) all().then(function (a) { var r = a.filter(function (y) { return y.k === x.dataset.x; })[0]; if (r && r.edited && !confirm("“" + r.name + "” has changes that are not saved to a file. Remove it?")) return; store("readwrite", function (s) { s.delete(x.dataset.x); }).then(paint); });
	});
	/* opening another file never loses the typing: it is kept in the list first */
	window.MESTextKeep = function () { keep(); return true; };
	function fresh() {
		var n = prompt("Name of the new file", "Note " + new Date().toISOString().slice(0, 10) + ".txt"); if (n == null) return;
		n = n.trim() || "Note.txt"; if (!/\.[a-z0-9]+$/i.test(n)) n += ".txt";
		keep().then(function () { X.openText("", n); $("tx-edit").click(); });
	}
	$("app-new").onclick = $("app-new2").onclick = fresh;
	new MutationObserver(function () { if (!$("tx-empty").hidden) paint(); }).observe($("tx-empty"), { attributes: true, attributeFilter: ["hidden"] });
	paint();
	window.MESAPP.back = function () {
		if (!$("tx-menu").hidden) { $("tx-more").click(); return true; }
		var D = X.doc; if (!D) return false;
		if (D.editing) { $("tx-edit").click(); return true; }
		if (X.find() && X.find().isOpen()) { X.find().close(); return true; }
		$("tx-close").click(); return true;
	};
	window.MESTextApp = { keep: keep, all: all, open: open };
})();
