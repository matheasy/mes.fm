/* MES Screen Recorder for the desktop: joins mes.fm/record (window.MESRecApp) to the shell: the folder, shortcuts that work in every program, the menu bar / tray sign, hiding the own window while it records, the Mac's permission for the screen. */
(function () {
	"use strict";
	var A = window.MESRecApp, D = window.MESDesk, $ = function (id) { return document.getElementById(id); }; if (!D || !A) return;
	var info = {}, sr = $("sr"), hidden = false, low = 0, keysOk = {};
	function rec() { return D.call.apply(null, ["rec"].concat([].slice.call(arguments))); }
	function el(html) { var d = document.createElement("div"); d.innerHTML = html; return d.firstElementChild; }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function size(n) { return n >= 1e9 ? (n / 1e9).toFixed(n < 1e10 ? 1 : 0) + " GB" : Math.round(n / 1e6) + " MB"; }

	/* ---------- the picture on the left, everything to set on the right ---------- */
	(function () {
		var c = el('<div class="rc-cols"><div class="rc-l"></div><div class="rc-r"></div></div>'), l = c.firstChild, r = c.lastChild, q = function (s) { return sr.querySelector(s); };
		[q(".sr-view"), q(".sr-out")].forEach(function (x) { l.appendChild(x); }); [q(".sr-add"), q(".sr-srcs"), q(".sr-opts")].forEach(function (x) { r.appendChild(x); }); sr.insertBefore(c, sr.firstChild);
		q(".sr-addopts").appendChild(el('<label><input type="checkbox" id="rc-away"> Hide this window while a whole screen is recorded</label>'));
		$("rc-away").checked = A.S.away !== false; $("rc-away").onchange = function () { A.S.away = this.checked; A.save(); };
		$("sr-to-l").textContent = "Where recordings go"; $("sr-to-n").textContent = "The video is written to the disk while you record, so a long recording never fills the memory.";
		$("sr-dirbox").innerHTML = '<div class="rc-path" id="rc-path"></div><div class="rc-row"><button type="button" class="tu-btn" id="rc-pick">📁 Choose another folder</button> <button type="button" class="tu-btn tu-btn--ghost" id="rc-show">Open it</button></div><span id="sr-dirname"></span>';
		$("rc-pick").onclick = pick; $("rc-show").onclick = folder;
	})();
	function pick() { return A.pickDir().then(function () { A.S.own = true; A.save(); paintDir(); }, function () { }); }
	function folder() { var h = A.dir(); if (!h) return pick(); return D.call("reveal", h.deskPath).catch(function () { A.toast("The folder is not there any more: choose another one."); }); }
	function paintDir() {
		var h = A.dir(), p = $("rc-path"); if (!p) return; $("rc-show").hidden = !h; if (!h) { p.textContent = ""; return; } p.textContent = h.deskPath;
		rec("space", h.deskPath).then(function (n) { low = n; var s = Math.max(0, n - 5e8) / (A.bitrate() / 8) / 3600; p.textContent = h.deskPath + " · " + size(n) + " free" + (s < 200 ? ", room for about " + (s >= 2 ? Math.floor(s) + " hours" : Math.floor(s * 60) + " minutes") : ""); }).catch(function () { p.textContent = h.deskPath + " (not there now)"; });
	}
	window.addEventListener("mes-rec-dir", paintDir);

	/* ---------- shortcuts that work in every program ---------- */
	var ACT = [["rec", "Start or stop"], ["pause", "Pause or go on"], ["shot", "Take a picture"]], DEF = { rec: "CommandOrControl+Shift+7", pause: "CommandOrControl+Shift+8", shot: "CommandOrControl+Shift+9" }, wait = null, box = el('<div class="rc-keys"><span class="tu-label">Shortcuts in every program</span><div id="rc-klist"></div><span class="tu-note">They work while another program is in front. Click one, then press the keys you want, with ' + (/Mac/.test(navigator.platform) ? "Cmd, Ctrl or Option" : "Ctrl or Alt") + " (or an F key alone). In this window R, P and S work too.</span></div>");
	sr.querySelector(".sr-keys").appendChild(box);
	function map() { return Object.assign({}, DEF, A.S.gk || {}); }
	function show(k) { var mac = /Mac/.test(navigator.platform); return !k ? "none" : k.replace("CommandOrControl", mac ? "Cmd" : "Ctrl").replace("Command", "Cmd").replace("Control", "Ctrl").replace("Alt", mac ? "Option" : "Alt").replace("Super", "Win"); }
	function paintKeys() { var m = map(); $("rc-klist").innerHTML = ACT.map(function (a) { return '<div class="rc-key"><span>' + a[1] + (m[a[0]] && keysOk[a[0]] === false ? "<br><em>Another program uses these keys: choose others.</em>" : "") + '</span><button type="button" class="tu-btn tu-btn--ghost" data-k="' + a[0] + '">' + (wait === a[0] ? "Press the keys…" : esc(show(m[a[0]]))) + '</button><button type="button" class="sr-mini" data-x="' + a[0] + '" title="No shortcut" aria-label="No shortcut">✕</button></div>'; }).join(""); }
	function setKeys() { return rec("keys", map()).then(function (g) { keysOk = g || {}; paintKeys(); live(true); }); }
	/* a pressed key -> Electron's name for it, "" when it can't be used alone */
	function accel(e) {
		var c = e.code || "", k = /^Key[A-Z]$/.test(c) ? c.slice(3) : /^Digit\d$/.test(c) ? c.slice(5) : /^F\d{1,2}$/.test(c) ? c : /^Numpad\d$/.test(c) ? "num" + c.slice(6) : { Space: "Space", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown", Insert: "Insert" }[c]; if (!k) return "";
		var m = (e.metaKey ? (/Mac/.test(navigator.platform) ? "Command+" : "Super+") : "") + (e.ctrlKey ? "Control+" : "") + (e.altKey ? "Alt+" : ""); if (!m && !/^F\d/.test(k)) return ""; return m + (e.shiftKey ? "Shift+" : "") + k;
	}
	box.addEventListener("click", function (e) { var b = e.target.closest("[data-k]"), x = e.target.closest("[data-x]"); if (b) { wait = wait === b.dataset.k ? null : b.dataset.k; if (wait) rec("keys", {}); else setKeys(); paintKeys(); } else if (x) { var m = map(); m[x.dataset.x] = ""; A.S.gk = m; A.save(); setKeys(); } });
	window.addEventListener("keydown", function (e) {
		if (!wait) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.key === "Escape") { wait = null; setKeys(); return; }
		var k = accel(e); if (!k) return; var m = map(); ACT.forEach(function (a) { if (m[a[0]] === k) m[a[0]] = ""; }); m[wait] = k; wait = null; A.S.gk = m; A.save(); setKeys();
	}, true);

	/* ---------- the sign in the menu bar / tray ---------- */
	var badge = {}; function dot(c) { if (badge[c]) return badge[c]; var v = document.createElement("canvas"), x; v.width = v.height = 64; x = v.getContext("2d"); x.beginPath(); x.arc(32, 32, 29, 0, 7); x.fillStyle = c; x.fill(); x.lineWidth = 5; x.strokeStyle = "#fff"; x.stroke(); return badge[c] = v.toDataURL(); }
	var was = "";
	function live(force) {
		var st = A.recording(), on = !!st, pz = st === "paused", m = map(), t = on ? A.time() : "", key = st + t + A.counting(); if (key === was && !force) return; was = key;
		function k(a) { return m[a] && keysOk[a] ? "   " + show(m[a]) : ""; }
		D.call("live", { title: on ? (pz ? "❚❚ " : "🔴 ") + t : A.counting() ? "🔴 …" : "", badge: on ? dot(pz ? "#f59e0b" : "#dc2626") : "", run: on ? 1 : 0, items: on ? [{ key: "r", label: pz ? "Paused" : "Recording", time: t, state: "run", acts: [["show", "Show the Window"]] }] : [],
			menu: [{ label: (on ? "Stop and Save" : A.counting() ? "Cancel" : "Start Recording") + k("rec"), act: "rec:rec" }].concat(on ? [{ label: (pz ? "Go On" : "Pause") + k("pause"), act: "rec:pause" }, { label: "Check the Recording So Far", act: "rec:check" }, { label: "Take a Picture" + k("shot"), act: "rec:shot" }] : [], "-", { label: "Open the Recordings Folder", act: "rec:folder" }) }).catch(function () { });
	}
	setInterval(live, 500);
	function back() { if (!hidden) return Promise.resolve(); hidden = false; return rec("hide", false); }
	var lastSt = "";
	new MutationObserver(function () {
		var st = document.documentElement.dataset.mesRec || ""; if (st === lastSt) return; if (!!st !== !!lastSt) { rec("awake", !!st); if (!st) back(); } lastSt = st; live();
	}).observe(document.documentElement, { attributes: true, attributeFilter: ["data-mes-rec"] });
	window.addEventListener("mes-rec-failed", back);
	setInterval(function () {   /* a full disk would spoil the video: stop in time */
		var h = A.dir(); if (!A.recording() || !h) return; rec("space", h.deskPath).then(function (n) { if (n < 5e8 && A.recording()) { A.doAct("rec"); A.toast("The disk is almost full: the recording was stopped and saved.", 12000); } }).catch(function () { });
	}, 10000);
	var peeked = false;
	window.MESRecHost = {
		editor: false,
		/* after the countdown, before the first picture. The window goes only when a whole screen is in the picture */
		before: function () {
			var n = 0; return new Promise(function (r) { (function w() { if (++n > 60 || A.vids().every(function (s) { return A.real(s.video); })) setTimeout(r, n > 1 ? 150 : 0); else setTimeout(w, 50); })(); }).then(this.away);   /* a size that changes after the start would spoil the file */
		},
		away: function () {
			if (A.S.away === false || !A.screens().some(function (s) { return /^Screen/.test(s.label); })) return Promise.resolve();
			hidden = true; return rec("hide", true).then(function () { setTimeout(function () { if (!A.recording() && !A.counting()) back(); }, 6000); return new Promise(function (r) { setTimeout(r, 350); }); });
		},
		/* "Check": the window comes back to show the recording so far, and goes away again before it goes on */
		check: function () { if (hidden) { peeked = true; back(); } },
		again: function () { if (!peeked) return Promise.resolve(); peeked = false; return this.away(); },
		edit: function (o) { if (!o.path) { A.toast("Save it first."); return; } rec("edit", o.path).then(function (ok) { if (ok) A.toast("Opening it in MES Video Editor…"); }, function (e) { A.toast(String(e.message || e)); }); }
	};

	/* ---------- the Mac asks once whether this program may see the screen ---------- */
	var warn = null;
	function perm() {
		if (!info.mac) return Promise.resolve(); return rec("screen").then(function (s) {
			if (s === "granted") { if (warn) warn.remove(); warn = null; return; } if (warn) return;
			warn = el('<div class="rc-warn" role="status"><b>Your Mac has to allow screen recording once</b><p>Open System Settings › Privacy &amp; Security › Screen &amp; System Audio Recording, switch on MES Screen Recorder, then start this program again.</p><button type="button" class="tu-btn" data-w="settings">Open System Settings</button> <button type="button" class="tu-btn tu-btn--ghost" data-w="restart">Start again</button></div>');
			warn.addEventListener("click", function (e) { var b = e.target.closest("[data-w]"); if (b) rec(b.dataset.w); }); sr.insertBefore(warn, sr.firstChild);
		});
	}
	window.addEventListener("mes-rec-noscreen", perm); window.addEventListener("focus", function () { if (warn) perm(); });

	window.addEventListener("mes-rec-nosound", function () { A.toast(info.mac ? "The computer's sound could not be recorded. Your Mac has to allow it: see “Record the sound of the computer too”." : "The computer's sound could not be recorded.", 9000); });
	document.addEventListener("click", function (e) { if (e.target.id === "rc-sysset") rec("settings", "screen"); });

	/* ---------- start ---------- */
	var ready = rec("info").then(function (i) {
		info = i; MESRecHost.editor = i.editor;
		if (i.mac) sr.querySelector(".sr-addopts").appendChild(el('<p class="tu-note" id="rc-sysnote">The computer\'s sound stays silent? Allow it in System Settings › Privacy &amp; Security › Screen &amp; System Audio Recording. <button type="button" class="sr-mini" id="rc-sysset">Open</button></p>'));
		var h = A.dir(); if (i.folder && (!h || !A.S.own)) A.setDir(h = new D.Handle("directory", i.folder.path, i.folder.name)); paintDir();
		if (h) rec("rescue", h.deskPath).then(function (l) { if (l && l.length) A.toast((l.length === 1 ? "“" + l[0] + "” was" : l.length + " recordings were") + " not finished last time. What was recorded is in your folder.", 12000); }).catch(function () { });
	});
	paintKeys(); setKeys();
	window.addEventListener("mes-rec-done", function () { paintDir(); D.report && D.report(); });
	D.bridge.onAct(function (what, arg) { if (what === "rec") { if (arg === "folder") folder(); else A.doAct(arg); } });
	/* "Stop and save", then wait until the file is complete */
	function finish() { if (A.counting()) A.doAct("rec"); if (A.recording()) A.doAct("rec"); return new Promise(function (r) { (function w() { if (!A.busy()) r(); else setTimeout(w, 200); })(); }); }
	D.app({
		start: function () { return ready; }, doc: function () { return null; }, empty: function () { return true; }, toast: A.toast, menuKeys: "rpto123",
		beforeClose: function () {
			if (A.busy()) return finish(); if (!A.unsaved()) return;
			return D.call("ask", { type: "warning", message: "A recording is not saved", detail: "It could not be written into your folder. Save it from the list, or it is lost.", buttons: ["Go Back", "Lose It"], def: 0, cancel: 0 }).then(function (n) { return n === 1 ? undefined : false; });
		},
		cmd: {
			rec: function () { A.doAct("rec"); }, pause: function () { A.doAct("pause"); }, check: function () { A.doAct("check"); }, shot: function () { A.doAct("shot"); }, folder: folder, pick: pick, screen: function () { $("sr-add-screen").click(); }, camera: function () { $("sr-add-cam").click(); }, mic: function () { $("sr-add-mic").click(); }, part: function () { if (A.screens().length) $("sr-partbtn").click(); else A.toast("Add a screen first."); }
		}
	});
})();
