/* MES Draw for the desktop: joins mes.fm/draw's own functions (window.MESDrawApp) to the shell (desk.js). One drawing per window. The page keeps every
   drawing by itself; here it does so only for changes that are in no file yet (they come back after a crash, under "Not saved"). */
(function () {
	"use strict";
	var A = window.MESDrawApp, $ = function (id) { return document.getElementById(id); }, IMG = /\.(png|jpe?g|jfif|webp|gif|bmp|avif|svg|ico)$/i;
	if (!window.MESDesk || !A) return;
	function T() { return window.__mesAttach; }
	function dirty(d) { return !!d && (d.__cRev || 0) !== (d.__cSaved || 0); }
	function clean(d) { d.__cSaved = d.__cRev || 0; }
	function blank() { var d = A.doc; return !!d && !d.deskPath && !dirty(d) && !d.objs.length && !A.editing(); }
	function typing() { var a = document.activeElement; return !!a && (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && !/range|checkbox|radio|button|color|file/.test(a.type))); }
	function edit(c, own) { return function () { if (typing()) document.execCommand(c); else own(); }; }
	function base(n) { return String(n || "").replace(/\.[^.]+$/, ""); }
	A.keep = dirty;
	A.saveFile = function (b, name) { return MESDesk.saveFile(b, name).then(function (n) { if (n) A.toast("Saved " + n); }).catch(function (e) { A.toast("Could not save: " + (e && e.message || e)); }); };
	A.newClick = function () { MESDesk.call("window", true); return true; };
	A.drop = function (files) { return [].some.call(files, function (f) { return !IMG.test(f.name); }) && MESDesk.drop(files); };
	/* a template, or an unsaved drawing opened again, takes the place of this one */
	A.leave = function (go) {
		var d = A.doc; if (!dirty(d)) return go();
		MESDesk.call("ask", { type: "warning", message: "Save the changes to “" + d.name + "”?", detail: "Your changes are lost if you don't save them.", buttons: ["Save", "Cancel", "Don't Save"], def: 0, cancel: 1 }).then(function (n) {
			if (n === 1) return; if (n === 2) { clean(d); return A.forget(d.id).then(go); } return MESDesk.save().then(function (ok) { if (ok) go(); });
		});
	};
	A.reopened = function () { A.doc.__cRev = 1; };
	function open(bytes, name) {
		return A.ready.then(function () {
			if (IMG.test(name)) {
				A.newDoc("blank", base(name)); var d = A.doc, svg = /\.svg$/i.test(name);
				return A.addImage(new File([bytes], name, svg ? { type: "image/svg+xml" } : {}), null, { page: true, max: 4096 }).then(function (r) { if (!r) { clean(d); throw new Error("this picture can't be read"); } if (r.k < 1) A.toast("Opened at " + d.w + " × " + d.h + " (the picture is " + r.w + " × " + r.h + ")"); clean(d); return d; });
			}
			var x = A.D.parse(new TextDecoder().decode(bytes)); if (!x) throw new Error("it is not a MES Draw file");
			x.id = A.uid(); x.name = base(name); A.setDoc(x, false); return A.doc;
		});
	}
	function paper() { var d = A.doc, c = A.renderTo(d, Math.min(2, Math.sqrt(40e6 / (d.w * d.h))), { x: 0, y: 0, w: d.w, h: d.h }, { bg: true, paper: true, white: true }); return "<style>@page{size:" + (d.w > d.h ? "landscape" : "portrait") + ";margin:10mm}html,body{margin:0}img{display:block;margin:auto;max-width:100%;max-height:100vh}</style><img src=\"" + c.toDataURL("image/png") + "\">"; }
	function tab(t) { return function () { A.S.side = true; A.uiSide(); A.setTab(t); }; }
	/* the pen's eraser button is a key press (Huion: E), which goes to the program in front: a pen at the picture brings this one there (as in MES Notes) */
	(function () {
		var last = 0, n = 0;
		function pen(e) {
			if (e.pointerType !== "pen") return; var t = Date.now(), away = t - last > 600, lost = !document.hasFocus(); last = t; if (away) n = 0; n++;
			if (e.type === "pointerdown" ? lost || away || n < 4 : n === 3 || lost && n % 20 === 0) MESDesk.call("penHere");   // the third move, so a pen that only brushes past takes nothing
		}
		["pointermove", "pointerdown"].forEach(function (t) { $("dr-stage").addEventListener(t, pen, true); });
	})();
	A.ready.then(function () {
		var cfg = T().cfg; cfg.dirty = dirty;
		var saved0 = cfg.saved; cfg.saved = function (d, name) { saved0(d); if (name) { d.name = base(name); $("dr-name").value = d.name; } if (!dirty(d)) A.forget(d.id).then(function () { if (A.S.tab === "mine") A.paneMine(); }); };
		A.touch(); $("dr-status").textContent = "";
		MESDesk.app({
			doc: function () { return A.doc; }, empty: function () { return false; }, blank: blank, open: open, dirty: dirty, toast: A.toast, paper: paper, show: function () { },
			nameOf: function (d) { var l = T().L(d); return l ? l.name : d.name; },
			isOpen: function (p) { return A.doc && MESDesk.samePath(A.doc.deskPath, p) ? A.doc : null; },
			beforeSave: function () { A.finishText(); return true; }, discard: function () { var d = A.doc; clean(d); return A.forget(d.id); },
			menuKeys: "sopwndge\\[\\]\\\\0",
			cmd: {
				"new": function () { A.newDoc("blank"); }, undo: edit("undo", A.undo), redo: edit("redo", A.redo), "select-all": edit("selectAll", A.all), "zoom-in": function () { A.zoomAt(1.25); }, "zoom-out": function () { A.zoomAt(0.8); }, "zoom-reset": A.fit,
				"export": function () { if (A.S.menuOff) { A.S.menuOff = false; A.uiHide(); } A.pop("dr-exppop", "dr-expbtn", true); }, page: function () { if (A.S.menuOff) { A.S.menuOff = false; A.uiHide(); } A.pop("dr-pagepop", "dr-pagebtn", true); },
				insert: function () { var i = document.createElement("input"); i.type = "file"; i.accept = "image/*"; i.multiple = true; i.onchange = function () { [].forEach.call(i.files, function (f) { A.addImage(f); }); }; i.click(); },
				"copy-picture": A.copyImage, deselect: A.none, duplicate: A.duplicate, "delete": edit("delete", A.del), front: function () { A.order(true); }, back: function () { A.order(false); }, group: function () { A.group(false); }, ungroup: function () { A.group(true); }, "flip-h": function () { A.flip(true); }, "flip-v": function () { A.flip(false); },
				panel: function () { A.S.side = !A.S.side; A.saveS(); A.uiSide(); }, rows: function () { A.S.menuOff = !A.S.menuOff; A.saveS(); A.uiHide(); }, tools: function () { A.S.toolsOff = !A.S.toolsOff; A.saveS(); A.uiHide(); },
				"tab-shapes": tab("shapes"), "tab-emoji": tab("emoji"), "tab-symbols": tab("symbols"), "tab-tpl": tab("tpl"), "tab-pics": tab("pics"), "tab-mine": tab("mine")
			}
		});
	});
})();
