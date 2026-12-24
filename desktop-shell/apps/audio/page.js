/* MES Audio for the desktop: joins mes.fm/audio's own functions (window.MESAudioEditor) to the shell (desk.js). A window holds one project: a
   .mesaudio file, or sound that was opened or recorded (its deskPath = the file it came from; Save makes a project beside it, Export a sound file). */
(function () {
	"use strict";
	var E = window.MESAudioEditor, S = E && E.state, $ = function (id) { return document.getElementById(id); }, opening = false; if (!window.MESDesk || !E) return;
	$("au").classList.add("au-win"); document.body.classList.add("au-noscroll");
	/* a whole window is a lot of room for one track: taller tracks until the person picks a height */
	try { if (localStorage.getItem("mes-audio:laneH") === null) [1, 2, 3, 4].forEach(function () { E.commands.find(function (c) { return /^Taller tracks/.test(c.name || ""); }).fn(); }); } catch (e) { /* ignore */ }
	/* commands of the page that only make sense in a browser (the list is also what its search box looks through) */
	[/^Fill window/, /^Full screen/, /^Screen Recorder/, /^New project/, /^Open a project/].forEach(function (r) { var i = E.commands.findIndex(function (c) { return r.test(c.name || ""); }); if (i >= 0) E.commands.splice(i, 1); });
	function byName(r) { return function () { var c = E.commands.find(function (x) { return r.test(x.name || ""); }); if (c) return c.fn(); }; }
	function kid(k) { return function () { var c = E.commands.find(function (x) { return x.kid === k; }); if (c) return c.fn(); }; }
	function click(id) { return function () { $(id).click(); }; }
	function typing() { var a = document.activeElement; return !!a && (a.tagName === "TEXTAREA" || a.isContentEditable || (a.tagName === "INPUT" && !/range|checkbox|radio|button/.test(a.type))); }
	function edit(c, own) { return function () { if (typing()) document.execCommand(c); else own(); }; }
	/* Edit > Cut / Copy / Paste chosen in the menu (the keys are the page's own) */
	[["cut", "cut"], ["copy", "copy"], ["paste", "paste"]].forEach(function (x) { document.addEventListener(x[0], function (e) { if (typing() || String(window.getSelection())) return; e.preventDefault(); kid(x[1])(); }); });
	MESDesk.audioDrop = function (files) { var l = [].slice.call(files || []); if (S.tracks.length && !l.some(function (f) { return /\.mesaudio$/i.test(f.name); })) return false; return MESDesk.drop(files); };
	/* a sound with one track that was exported is safe on the disk; a project with several tracks is still worth asking about */
	window.addEventListener("mes-exported", function () { if (S.tracks.length === 1 && !S.sel) E.markSaved(); });
	var cmd = {
		undo: edit("undo", kid("undo")), redo: edit("redo", kid("redo")), "select-all": edit("selectAll", kid("selall")), find: kid2("search"), "export": kid("export"), labels: byName(/markers as labels/), add: click("au-file"), sfx: byName(/^Add a sound effect/), sounds: byName(/^Find free sounds/),
		del: byName(/^Delete$/), trim: kid("trim"), silence: kid("silence"), split: kid("split"), insert: byName(/^Insert silence/), dup: kid("dup"), track: byName(/^Add track/), marker: kid("marker"), markers: byName(/^Markers/),
		"zoom-in": kid("zoomin"), "zoom-out": kid("zoomout"), "zoom-reset": E.zoomFit, zoomsel: kid("zoomsel"), spec: kid("spec"), taller: byName(/^Taller/), shorter: byName(/^Shorter/), keys: kid("help"),
		fx: kid("fx"), rec: function () { if (E.isRecording()) E.stopRec(); else $("au-rec").click(); }, play: click("au-play"), loop: click("au-loop"), home: click("au-home"), end: click("au-end")
	};
	function kid2() { return function () { var q = $("au-search"); q.focus(); q.select(); }; }
	["fx-noise", "fx-enhance", "fx-loud", "fx-gain", "fx-fadein", "fx-fadeout", "fx-eq", "fx-comp", "fx-limit", "fx-hum", "fx-declick", "fx-reverse"].forEach(function (k) { var f = E.effects.find(function (x) { return "fx-" + x.id === k; }); cmd[k] = function () { var c = E.commands.find(function (x) { return x.name === f.icon + " " + f.name; }); c.fn(); }; });
	MESDesk.app({
		doc: function () { return S.tracks.length || E.doc().__mcl ? E.doc() : null; }, empty: function () { return !S.tracks.length && !opening && !E.isRecording(); }, show: function () { },
		nameOf: function (d) { return d.name || S.name || "Untitled"; }, dirty: function () { return S.tracks.length > 0 && E.dirty(); }, toast: E.toast,
		isOpen: function (p) { return S.tracks.length && MESDesk.samePath(E.doc().deskPath, p) ? E.doc() : null; },
		open: function (bytes, name, h) {
			if (/\.mesaudio$/i.test(name)) return window.__mesAttach.cfg.open(bytes, name);
			opening = true; return Promise.resolve(E.openFiles([new File([bytes], name)])).then(function () { opening = false; if (S.tracks.length) E.doc().deskPath = h.deskPath; return null; }, function (e) { opening = false; throw e; });
		},
		discard: function () { return E.dropSession(); },
		/* closing: a running recording is not cut off without a word; the crash copy of a project that is saved anyway goes away */
		beforeClose: function () {
			function end() { return S.tracks.length && E.dirty() ? null : E.dropSession().then(function () { return true; }); }
			if (!E.isRecording()) return end();
			return MESDesk.call("ask", { type: "warning", message: "A recording is running", detail: "Stop it and keep what was recorded so far, or go on recording?", buttons: ["Stop Recording", "Go On Recording"], def: 1, cancel: 1 }).then(function (n) {
				if (n) return false; E.stopRec(); return new Promise(function (r) { var t = 0; (function w() { if (!E.isRecording() && S.tracks.length || ++t > 60) r(true); else setTimeout(w, 150); })(); });
			});
		},
		openButtons: ["#au-e-open"], menuKeys: "opwnf", cmd: cmd
	});
})();
