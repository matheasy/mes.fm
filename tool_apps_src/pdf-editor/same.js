/* MES PDF Editor: the same PDF in a second WINDOW ("Same PDF in a new window"; a second tab inside the editor is PD.dupTab in tabs.js). The windows talk over a
   BroadcastChannel of this browser / this program: the new one (address #same=<id>) asks for the PDF and gets it from the one that has it, and every change after that
   goes to the others as a snapshot (the same one Undo uses). Nothing is uploaded. Saving into the file is done by the window that opened the file. Uses PD. */
(function () {
	"use strict";
	var PD = window.PD, M = PD.M, D = window.MESPdfDesk, ME = M.newId("w") + Math.random().toString(36).slice(2, 7), ch = null;
	if (!window.BroadcastChannel) return;
	function post(k, share, o) { if (ch) ch.postMessage(Object.assign({ k: k, s: share, from: ME }, o)); }
	function holder(share) { return PD.tabsOf(share)[0]; }
	function srcs(d, from) { return d.srcs.slice(from || 0).map(function (s) { return { name: s.name, bytes: s.bytes }; }); }
	function imgs(list) { var o = {}; Object.keys(list).forEach(function (k) { o[k] = { data: list[k].data, w: list[k].w, h: list[k].h }; }); return o; }
	function snapOf(T) { return T.doc === PD.doc ? PD.snapshot() : T.hist.stack[T.hist.i]; }
	PD.sameWindow = function () {
		if (!PD.doc) return PD.toast("Open a PDF first"); PD.endEdit(); var d = PD.doc; if (!d.share) d.share = M.newId("s"); listen(); PD.tabsChanged();
		if (D) return D.openSame(d.share, d.name).catch(function (e) { PD.toast("Could not open a window: " + e.message, 5000); });
		// noopener: the new window starts empty (else it would also get this tab's list of open PDFs)
		window.open(location.pathname + "#same=" + d.share, "_blank", "noopener,width=" + Math.round(Math.min(1100, screen.availWidth * 0.6)) + ",height=" + Math.round(screen.availHeight * 0.9));
		PD.toast("What you change in one window shows in the other.", 3500);
	};

	/* ---------- telling the others ---------- */
	var mute = false, told = {}, saving = {};
	function tell() { var d = PD.doc; if (mute || !ch || !d || !d.share) return; var n = d._told == null ? d.srcs.length : d._told; post("edit", d.share, { snap: PD.snapshot(), at: n, srcs: srcs(d, n), images: imgs(PD.images), dirty: PD.dirty, name: d.name }); d._told = d.srcs.length; told[d.share] = PD.dirty; }
	PD.on("history", tell);
	var st0 = PD.status; PD.status = function () { st0.apply(PD, arguments); var d = PD.doc; if (!mute && ch && d && d.share && told[d.share] !== PD.dirty + d.name) { told[d.share] = PD.dirty + d.name; post("state", d.share, { dirty: PD.dirty, name: d.name }); } };
	PD.sameBye = function (d) { if (d.share) post("bye", d.share); };
	window.addEventListener("blur", function () { if (ch && PD.doc && PD.doc.share && PD.isEditing()) PD.endEdit(); });   // going over to the other window: what you typed goes along
	PD.sameAsk = function (d) { listen(); post("hi", d.share, { have: d.srcs.length }); };   // after a refresh: did the other window go on without us?

	/* ---------- hearing from them ---------- */
	async function take(T, m) {
		var d = T.doc, add = m.srcs || []; for (var i = Math.max(0, d.srcs.length - (m.at || 0)); i < add.length; i++) d.srcs.push(await PD.loadSource(add[i].bytes, add[i].name)); d._told = d.srcs.length;
		Object.keys(m.images || {}).forEach(function (k) { if (!T.images[k]) T.images[k] = m.images[k]; }); if (m.name) d.name = m.name;
		mute = true;
		try {
			told[d.share] = m.dirty + d.name;
			if (d === PD.doc) { if (m.snap !== PD.snapshot()) { if (PD.isEditing()) PD.endEdit(); PD.hist.push(m.snap); PD.restore(m.snap); } PD.dirty = m.dirty; PD.status(); }
			else { var q = JSON.parse(m.snap); d.pages = q.pages.map(function (p) { p.proxy = p.blank ? null : d.srcs[p.src].proxies[p.index]; return p; }); d.bms = q.bms || []; T.hist.push(m.snap); PD.tabsOf(d.share).forEach(function (x) { x.dirty = m.dirty; x.name = d.name; }); PD.tabsChanged(); }
		} finally { mute = false; }
	}
	var joining = null, line = Promise.resolve();
	async function hear(m) {
		var T = holder(m.s), d = T && T.doc;
		if (m.k === "doc" && m.to === ME && joining && joining.s === m.s) { var j = joining; joining = null; return j.got(m); }
		if (m.k === "ack" && m.to === ME && saving[m.s]) return saving[m.s].ack(); if (m.k === "done" && m.to === ME && saving[m.s]) return saving[m.s].done(m);
		if (!d) return;
		if (m.k === "hi") { var snap = snapOf(T); if (!snap) return; if (m.have != null) post("edit", m.s, { to: m.from, snap: snap, at: m.have, srcs: srcs(d, m.have), images: imgs(T.images), dirty: T.dirty, name: d.name }); else post("doc", m.s, { to: m.from, name: d.name, srcs: srcs(d), snap: snap, images: imgs(T.images), bmFrom: d.bmFrom || null, bm0: d.bm0 || null, cur: T.cur, dirty: T.dirty }); return; }
		if (m.k === "edit" && (!m.to || m.to === ME)) return take(T, m);
		if (m.k === "state") { mute = true; try { told[m.s] = m.dirty + m.name; d.name = m.name; PD.tabsOf(m.s).forEach(function (x) { x.dirty = m.dirty; x.name = m.name; }); if (d === PD.doc) { PD.dirty = m.dirty; PD.status(); } PD.tabsChanged(); } finally { mute = false; } return; }
		if (m.k === "bye") { if (D && D.second) window.close(); return; }
		if (m.k === "save" && (d.home || (PD.pickHome && !(D && D.second)))) { post("ack", m.s, { to: m.from }); save(m, d); }
	}
	async function save(m, d) { var ok = false; try { await PD.showDoc(d); ok = await PD.saveHome(!!m.as); } catch (e) { console.error(e); } post("done", m.s, { to: m.from, ok: !!ok, name: d.name }); }
	function listen() { if (ch) return; ch = new BroadcastChannel("mes-pdf-same"); ch.onmessage = function (e) { var m = e.data; if (m && m.from !== ME) line = line.then(function () { return hear(m); }).catch(function (x) { console.error(x); }); }; }

	/* Save pressed in a window that did not open the file: the one that did writes it. true = being done */
	PD.saveOther = function (as) {
		var d = PD.doc; if (!ch || !d || !d.joined || d.home) return false; if (saving[d.share]) return true;
		var no = setTimeout(function () { delete saving[d.share]; d.joined = false; if (PD.pickHome) PD.saveHome(as); else PD.exportDialog(); }, 1200), ask = 0;   // that window is gone, or its PDF has no file of its own
		saving[d.share] = { ack: function () { clearTimeout(no); ask = setTimeout(function () { PD.toast("The other window is saving it, or has a question for you there.", 5000); }, 2500); }, done: function (r) { clearTimeout(ask); delete saving[d.share]; PD.toast(r.ok ? "Saved " + r.name : "Not saved", 2500); } };
		post("save", d.share, { as: !!as }); return true;
	};

	/* ---------- this IS the second window ---------- */
	async function join(share) {
		listen(); if (!D) history.replaceState(null, "", location.pathname + location.search); PD.busy(true, "Getting the PDF from the other window...");
		var m = await new Promise(function (res) { joining = { s: share, got: res }; post("hi", share); setTimeout(function () { if (joining) { joining = null; res(null); } }, 15000); }); PD.busy(false);
		if (!m) return PD.toast("The other window is closed, or it no longer has this PDF. Open the PDF here instead.", 7000);
		await PD.openMade(m.name, async function () {
			var list = []; for (var i = 0; i < m.srcs.length; i++) list.push(await PD.loadSource(m.srcs[i].bytes, m.srcs[i].name)); var q = JSON.parse(m.snap);
			return { images: m.images || {}, dirty: m.dirty, snap: m.snap, doc: { name: m.name, share: share, joined: true, _told: list.length, srcs: list, bms: q.bms || [], bmFrom: m.bmFrom || undefined, bm0: m.bm0 || undefined, pages: q.pages.map(function (p) { p.proxy = p.blank ? null : list[p.src].proxies[p.index]; return p; }) } };
		});
		if (PD.doc) { told[share] = PD.dirty + PD.doc.name; PD.goPage(m.cur || 0); }
	}
	PD.sameInit = function () { var m = /^#same=([\w-]{4,40})$/.exec(location.hash); if (m) join(m[1]).catch(function (e) { PD.busy(false); console.error(e); PD.toast("Could not open it here: " + ((e && e.message) || e), 6000); }); };
})();
