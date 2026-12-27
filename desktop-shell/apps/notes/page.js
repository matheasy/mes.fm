/* MES Notes for the desktop: joins mes.fm/notes's own functions (window.MESNotesApp) to the shell (desk.js). The notes live in the program's
   own storage and are saved as you write; a .mesnotes file (File > Keep the Notes in a File) is a second home that other computers can open. */
(function () {
	"use strict";
	var X = window.MESNotesApp, $ = function (id) { return document.getElementById(id); }; if (!window.MESDesk || !X) return;
	function click(q) { return function () { var b = document.querySelector(q); if (b) b.click(); }; }
	function menu(k) { return click('#nt-filemenu [data-file="' + k + '"]'); }
	function fmt(c) { return function () { if (X.editing()) document.execCommand(c); }; }
	function rec() { return document.documentElement.dataset.mesRec || ""; }
	function linked() { return X.cloud && X.cloud.link(X.cloudDoc()); }
	/* a second place for the notes: asked before two notebooks are joined */
	function notesFile(bytes, name) {
		var l = linked();
		return MESDesk.call("ask", { message: "Open the notes in “" + name + "”?", detail: "They are added to the notes you have here; nothing here is replaced.\n\nKeep in This File: from now on every change is also saved into it" + (l ? " (instead of " + l.name + ")" : "") + ", so another computer that opens the same file has the same notes.\n\nAdd a Copy: the file stays as it is.", buttons: ["Keep in This File", "Add a Copy", "Cancel"], def: 0, cancel: 2 }).then(function (n) {
			if (n === 0) return window.__mesAttach.cfg.open(bytes, name);
			if (n === 1) return Promise.resolve(window.NTImportFiles([new File([bytes], name)])).then(function () { return null; });
			return null;
		});
	}
	/* full screen for the whole window, beside the light / dark button (the website has its own Fill window and Full screen buttons) */
	(function () {
		var b = document.createElement("button"), t = "Full screen on / off (" + (/Mac/.test(navigator.platform) ? "Ctrl+Cmd+F" : "F11") + ")"; b.type = "button"; b.className = "nt-b"; b.id = "nt-fullb"; b.title = t; b.setAttribute("aria-label", t);
		b.innerHTML = '<svg viewBox="0 0 16 16" width="1.05em" height="1.05em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"/></svg>';
		b.addEventListener("mousedown", function (e) { e.preventDefault(); }); b.onclick = function () { MESDesk.call("full"); }; $("nt-themeb").after(b);
	})();
	/* the recording keys also work while another program is in front (main.js, recKeys): it is told the keys while a recording runs. A press there comes back as if made here */
	function recList() { try { return JSON.parse(document.documentElement.dataset.mesRecKeys || "[]"); } catch (e) { return []; } }
	function recPress(c) { return function () {
		var x = rec() && recList().filter(function (y) { return y.c === c; })[0]; if (!x) return; var m = /^((?:(?:Ctrl|Alt|Shift|Cmd)\+)*)(.+)$/.exec(x.k);
		window.dispatchEvent(new KeyboardEvent("keydown", { key: m[2] === "Space" ? " " : m[2], ctrlKey: /Ctrl/.test(m[1]), altKey: /Alt/.test(m[1]), shiftKey: /Shift/.test(m[1]), metaKey: /Cmd/.test(m[1]), cancelable: true }));
	}; }
	(function () {
		var was = "[]"; function tell() { var l = JSON.stringify(rec() ? recList() : []); if (l !== was) { was = l; MESDesk.call("recKeys", JSON.parse(l)); } }
		new MutationObserver(tell).observe(document.documentElement, { attributes: true, attributeFilter: ["data-mes-rec", "data-mes-rec-keys"] }); tell();
	})();
	/* the state and the time, for the menu bar, the Dock / taskbar and the window's title (main.js, recState) */
	(function () {
		var was = ""; function tell() { var s = rec(), t = $("nt-rectime").textContent, k = s + (s ? t : ""); if (k !== was) { was = k; MESDesk.call("recState", s, t); } }
		new MutationObserver(tell).observe(document.documentElement, { attributes: true, attributeFilter: ["data-mes-rec"] }); new MutationObserver(tell).observe($("nt-rectime"), { childList: true, characterData: true, subtree: true });
	})();
	/* after typing in another program the pen still wrote here, but its eraser button (the E key) went to that program. Asked when the pen comes near the page and when it touches */
	(function () {
		var last = 0, n = 0;
		function pen(e) {
			if (e.pointerType !== "pen") return; var t = Date.now(), away = t - last > 600, lost = !document.hasFocus(); last = t; if (away) n = 0; n++;
			if (e.type === "pointerdown" ? lost || away || n < 4 : n === 3 || lost && n % 20 === 0) MESDesk.call("penHere");   // the third move, so a pen that only brushes past takes nothing
		}
		["pointermove", "pointerdown"].forEach(function (t) { document.addEventListener(t, function (e) { if (e.target.closest && e.target.closest("#nt-stage, #mes-pp")) pen(e); }, true); });   // #mes-pp = the picture editor
	})();
	MESDesk.app({
		start: function () { return new Promise(function (res) { (function look() { if (window.NTImportFiles && X.cloud) res(); else setTimeout(look, 40); })(); }); },
		doc: function () { return X.cloudDoc() || {}; }, docs: function () { return []; }, empty: function () { return false; }, show: function () { },
		nameOf: function () { var p = X.page(), m = p && X.N.find(X.lib().pages, p.id); return m && m.title || ""; }, dirty: function () { return false; }, toast: X.toast,
		isOpen: function (p) { var l = linked(); return l && l.ref && MESDesk.samePath(l.ref.deskPath, p) ? l : null; },
		open: function (bytes, name) { if (/\.mesnotes$/i.test(name)) return notesFile(bytes, name); window.NTImportFiles([new File([bytes], name, { type: /\.(png|gif|webp)$/i.test(name) ? "image/" + name.split(".").pop().toLowerCase() : /\.jpe?g$/i.test(name) ? "image/jpeg" : "" })]); return null; },
		/* closing: what was just typed is written; a running recording is not cut off without a word */
		beforeClose: function () {
			function end() { return Promise.resolve(X.flushAll()).then(function () { return X.cloud && X.cloud.linked(X.cloudDoc()) && X.cloudDirty() ? Promise.race([X.cloud.flush(X.cloudDoc()), new Promise(function (r) { setTimeout(r, 8000); })]) : null; }).then(function () { return true; }); }
			if (!rec()) return end();
			return MESDesk.call("ask", { type: "warning", message: "A recording is running", detail: "Stop it and keep the video in MES Notes, or go on recording?", buttons: ["Stop and Close", "Go On Recording"], def: 1, cancel: 1 }).then(function (n) {
				if (n) return false; $("nt-recstop").click();
				return new Promise(function (r) { var t = 0; (function w() { if (!rec() || ++t > 60) setTimeout(r, 800); else setTimeout(w, 200); })(); }).then(end);
			});
		},
		paperDom: X.paper, openButtons: ["#nt-imppick"], menuKeys: "opwn",
		cmd: {
			save: function () { return Promise.resolve(X.flushAll()).then(function () { if (linked()) X.cloud.save(X.cloudDoc()); else X.toast("Saved. Your notes are kept in this app and saved as you write."); }); }, "save-as": menu("backup"),
			"new-page": function () { X.newPage(); }, "new-window": function () { var p = X.page(); if (p) X.openIn(p.id, "win"); }, undo: function () { X.stepBack(true); }, redo: function () { X.stepBack(false); }, find: function () { $("nt-q").focus(); }, "search-all": function () { if (!X.panesOn()) X.setPanes(true); $("nt-q").focus(); },
			"open-linked": function () { return MESDesk.openDialog(); }, keep: menu("keep"), "backup-folder": menu("daily"), versions: menu("versions"), trash: menu("trash"), html: function () { X.pageHtmlFile(); },
			bold: fmt("bold"), italic: fmt("italic"), underline: fmt("underline"), link: click('#nt-fmt [data-cmd="link"]'), lists: click("#nt-panes"), contents: click("#nt-tocbtn"), less: click("#nt-hidebar"), keys: click("#nt-keysbtn"),
			"ins-text": click('[data-ins="text"]'), "ins-img": click('[data-ins="img"]'), "ins-link": click('[data-ins="link"]'), "ins-video": click('[data-ins="video"]'), "ins-math": click('[data-ins="math"]'), "ins-pdf": click('[data-ins="pdf"]'), "ins-space": click('[data-ins="space"]'),
			record: function () { if (!rec()) $("nt-recbtn").click(); }, "rec-pause": function () { if (rec()) $("nt-recpause").click(); }, "rec-stop": function () { if (rec()) $("nt-recstop").click(); }, "rec-section": function () { if (rec()) $("nt-recsec").click(); },
			"reckey-pause": recPress("pause"), "reckey-section": recPress("section"), "reckey-stop": recPress("stop"), "reckey-restart": recPress("restart"), "reckey-shot": recPress("shot"),
			"zoom-in": function () { X.zoomTo(X.ui.z * 1.2); }, "zoom-out": function () { X.zoomTo(X.ui.z / 1.2); }, "zoom-reset": function () { X.zoomTo(1); }
		}
	});
})();
