/* MES Video Editor for phones and tablets: the app around mes.fm/video's own functions (window.MESVideoEditor). Projects are kept in the app by themselves. */
(function () {
	"use strict";
	var E = window.MESVideoEditor, A = E && E.app, V = E && E.V, H = window.MESVideoHost, root = document.documentElement, $ = function (id) { return document.getElementById(id); }; if (!A) return;
	A.setWin(true); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { });
	function off() { root.classList.toggle("mes-app-off", !navigator.onLine); } off(); window.addEventListener("online", off); window.addEventListener("offline", off);

	/* ---------- layout: on a small screen the library and the properties are sheets over the timeline ---------- */
	var small = null;
	function shape() {
		var w = innerWidth, h = innerHeight, kb = root.classList.contains("kb"), s = w <= 1100 || h <= 500; if (kb && small !== null) return;   // the keyboard makes the page low, not sideways
		root.classList.toggle("ph", s); root.classList.toggle("ph-l", s && w > h && h <= 500);
		if (s !== small) { small = s; if (s) { A.ui.noLeft = true; A.ui.noRight = true; delete A.ui.tlh; } else { A.ui.noLeft = false; A.ui.noRight = false; } }
		A.relayout();
	}
	shape(); window.addEventListener("resize", shape);
	// a text box with the keyboard open: more room for it (class ph-kb)
	var full = {};
	function keys() { var v = window.visualViewport, o = screen.width > screen.height ? "l" : "p", h = v ? v.height : innerHeight, f = document.activeElement; full[o] = Math.max(full[o] || 0, h); root.classList.toggle("ph-kb", !!f && /^(INPUT|TEXTAREA)$/.test(f.tagName) && h < full[o] * 0.78); }
	if (window.visualViewport) visualViewport.addEventListener("resize", keys); document.addEventListener("focusin", keys); document.addEventListener("focusout", function () { setTimeout(keys, 60); });
	function sheets(l, r) { A.ui.noLeft = !l; A.ui.noRight = !r; A.relayout(); editBtn(); }
	function editBtn() { $("ph-edit").setAttribute("aria-pressed", String(!A.ui.noRight)); root.classList.toggle("ph-sheet", !!small && (!A.ui.noLeft || !A.ui.noRight)); }
	$("ph-edit").onclick = function () { sheets(small ? false : !A.ui.noLeft, !!A.ui.noRight); };
	$("vd-rail").addEventListener("click", function () { if (small && !A.ui.noLeft) A.ui.noRight = true; A.relayout(); editBtn(); });
	[["vd-left", "Library"], ["vd-insp", "Properties"]].forEach(function (x) {
		var b = document.createElement("button"); b.type = "button"; b.className = "ph-x"; b.setAttribute("aria-label", "Close " + x[1]); b.innerHTML = "<i></i>"; b.onclick = function () { sheets(false, false); };
		if (x[0] === "vd-left") $(x[0]).insertBefore(b, $(x[0]).firstChild); else { b.id = "ph-inspx"; $(x[0]).parentNode.insertBefore(b, $(x[0])); }
	});
	// something was put on the timeline from the library: show the timeline
	E.on("change", function (l) { if (small && !A.ui.noLeft && /^Add (?!media)|Append|Place/i.test(String(l || ""))) setTimeout(function () {
		var c = E.root.clips.filter(function (x) { return x.id === E.sel[0]; })[0], t = c && c.type === "text" && E.sel.length === 1; sheets(false, !!t);   // a new title: its text box is in the properties
		if (t) { var b = $("vd-insp").querySelector("textarea"); if (b) { b.focus(); b.select(); b.scrollIntoView({ block: "center" }); } }
	}, 250); });
	editBtn();

	// Android forgets the colour of the clock and battery when the phone is turned or another app was in front
	if (H.android) { var barT = 0, bars = function () { clearTimeout(barT); barT = setTimeout(function () { H.plugin.bars({ dark: document.body.classList.contains("dark-mode") }).catch(function () { }); }, 400); }; window.addEventListener("resize", bars); document.addEventListener("visibilitychange", bars); }

	/* ---------- adding files ---------- */
	var gal = document.createElement("input"); gal.type = "file"; gal.multiple = true; gal.accept = "video/*,image/*"; gal.hidden = true; gal.id = "ph-gal"; document.body.appendChild(gal);
	gal.onchange = function () { var l = [].slice.call(gal.files); gal.value = ""; bring(l); };
	if (H.android) { $("vd-file").accept = "*/*"; $("vd-projfile").accept = "*/*"; $("vd-cap-file").accept = "*/*"; } else { $("vd-projfile").accept = ""; $("vd-projfile").removeAttribute("accept"); }
	function menuSheet(title, items) {
		var old = $("as-scrim"); if (old) old.remove(); var s = document.createElement("div"); s.id = "as-scrim"; s.innerHTML = '<div id="as-box" role="dialog"><div class="t"></div></div>'; s.querySelector(".t").textContent = title;
		items.concat([["Cancel"]]).forEach(function (x, i) { var b = document.createElement("button"); b.type = "button"; b.textContent = x[0]; if (!i) b.className = "p"; b.onclick = function () { s.remove(); if (x[1]) x[1](); }; s.firstChild.appendChild(b); });
		s.addEventListener("click", function (e) { if (e.target === s) s.remove(); }); document.body.appendChild(s);
	}
	// iOS asks "Photo Library, Take Video, Choose Files" by itself; Android shows one place at a time
	function add() { if (H.android) menuSheet("Add to this project", [["From the gallery", function () { H.plugin.pick().then(function (r) { if (r.n) E.emit("notice", r.n === 1 ? "Adding your file…" : "Adding " + r.n + " files…"); }, function () { gal.click(); }); }], ["From files (sound too)", function () { $("vd-file").click(); }]]); else $("vd-file").click(); }
	$("vd-import").onclick = add;
	$("vd-canvas").addEventListener("click", function () { if (!E.root.clips.length && !E.bin.length) add(); });
	$("vd-file").onchange = function () { var l = [].slice.call(this.files); this.value = ""; bring(l); };
	// the first videos of an empty project go straight onto the timeline, one after the other
	function bring(l) {
		var pj = l.filter(function (f) { return /\.mesvideo$/i.test(f.name); })[0]; if (pj) return openFile(pj); if (!l.length) return;
		var fresh = !E.root.clips.length; if (small) sheets(true, false); A.ui.cat = "media"; A.relayout();
		return A.importFiles(l).then(function (ms) { ms = (ms || []).filter(function (m) { return m.state === "ready"; }); if (fresh && ms.length && !E.root.clips.length) { E.tl.appendAll(ms); if (small) sheets(false, false); setTimeout(function () { E.tl.fit(); }, 200); } return ms; });
	}

	/* ---------- projects: kept by themselves in the app, each with a small picture ---------- */
	var KEY = "projects", list = [], cur = "", busy = false, ready = load();
	// clearAll() of the page empties "kv" and "blobs", so the list lives in its own database
	function odb() { return new Promise(function (res, rej) { var r = indexedDB.open("mes-video-projects", 1); r.onupgradeneeded = function () { r.result.createObjectStore("p"); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
	function op(mode, f) { return odb().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction("p", mode), q = f(t.objectStore("p")); t.oncomplete = function () { d.close(); res(q && q.result); }; t.onerror = t.onabort = function () { d.close(); rej(t.error); }; }); }); }
	function load() { return Promise.all([op("readonly", function (s) { return s.get(KEY); }), op("readonly", function (s) { return s.get("cur"); })]).then(function (r) { list = r[0] || []; cur = r[1] || V.uid("p"); }); }
	function thumb() { try { return H.still(170); } catch (e) { return ""; } }
	var texts = {};
	function keep() {
		if (busy || (!E.root.clips.length && !E.bin.length)) return Promise.resolve();
		var t = A.projText(), old = list.filter(function (x) { return x.id === cur; })[0], it = { id: cur, name: E.root.name || "Untitled video", at: Date.now(), dur: V.duration(E.root), n: E.root.clips.length, img: E.root.clips.length && thumb() || old && old.img || "", used: E.bin.map(function (m) { return m.ref && m.ref.opfs || ""; }).filter(Boolean) };
		if (texts[cur] === t.replace(/"saved":"[^"]*"/, "")) return Promise.resolve(); texts[cur] = t.replace(/"saved":"[^"]*"/, "");
		list = [it].concat(list.filter(function (x) { return x.id !== cur; }));
		return op("readwrite", function (s) { s.put(t, "t:" + it.id); s.put(list, KEY); s.put(cur, "cur"); });
	}
	E.on("saved", function () { ready.then(keep).catch(function (e) { A.toast("This project could not be kept: " + (e && e.message || e)); }); });
	function flush() { if (E.flushPending) E.flushPending(); return ready.then(keep); }
	document.addEventListener("visibilitychange", function () { if (document.hidden) { E.save(); flush().catch(function () { }); } });
	function copying() { return H.busyCopies > 0 || !!A.exporting() || E.bin.some(function (m) { return m.state === "working"; }); }
	function blocked() { if (!copying()) return false; A.toast(A.exporting() ? "An export is running: wait for it or cancel it first." : "Your files are still being added: one moment."); return true; }
	function newProject() { if (blocked()) return; busy = false; return flush().then(function () { busy = true; cur = V.uid("p"); return op("readwrite", function (s) { s.put(cur, "cur"); }); }).then(function () { return E.clearAll(); }).then(function () { A.link(null); busy = false; sheets(false, false); A.toast("New project. The last one is in My projects."); }); }
	function openIt(id) {
		if (blocked()) return; if (id === cur) return A.closeDialog();
		return flush().then(function () { busy = true; return op("readonly", function (s) { return s.get("t:" + id); }); }).then(function (t) {
			if (!t) throw new Error("it is not there any more"); A.closeDialog(); cur = id; return op("readwrite", function (s) { s.put(cur, "cur"); }).then(function () { return A.openText(t, "", null, 0, false); });
		}).then(function () { busy = false; E.save(); setTimeout(function () { E.tl.fit(); }, 300); }).catch(function (e) { busy = false; A.toast("Could not open the project: " + (e && e.message || e)); });
	}
	function openFile(f) { if (blocked()) return; return flush().then(function () { return f.text(); }).then(function (t) { var d = JSON.parse(t); if (!d || d.format !== "mes-video") throw new Error("this is not a MES Video Editor project file"); cur = V.uid("p"); return A.openText(t, f.name, null, 0, false); }).catch(function (e) { A.toast("Could not open it: " + (e && e.message || e)); }); }
	function removeIt(id) {
		list = list.filter(function (x) { return x.id !== id; }); delete texts[id];
		return op("readwrite", function (s) { s.delete("t:" + id); s.put(list, KEY); }).then(function () { if (id === cur) { busy = true; cur = V.uid("p"); return E.clearAll().then(function () { busy = false; }); } }).then(tidy);
	}
	// the copies no project uses any more
	function tidy() { if (copying()) return Promise.resolve(); var u = []; list.forEach(function (p) { u = u.concat(p.used || []); }); E.bin.forEach(function (m) { if (m.ref && m.ref.opfs) u.push(m.ref.opfs); }); return MESConvertApp.clean(u); }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function projects() {
		flush().then(function () { return navigator.storage.estimate().catch(function () { return {}; }); }).then(function (q) {
			var h = "<h3>My projects</h3>" + (list.length ? '<div class="ph-pl">' + list.map(function (p) {
				return '<div class="ph-p' + (p.id === cur ? " is-cur" : "") + '"><button type="button" class="ph-po" data-o="' + p.id + '"><span class="ph-pi">' + (p.img ? '<img src="' + p.img + '" alt="">' : "") + "</span><span><b>" + esc(p.name) + "</b><small>" + V.short(p.dur || 0) + " · " + p.n + " clip" + (p.n === 1 ? "" : "s") + " · " + esc(new Date(p.at).toLocaleDateString()) + (p.id === cur ? " · open now" : "") + '</small></span></button><button type="button" class="vd-btn vd-ico" data-d="' + p.id + '" aria-label="Delete ' + esc(p.name) + '">&times;</button></div>';
			}).join("") + "</div>" : '<p class="vd-dtxt">No projects yet. What you make is kept here by itself.</p>') + (q.usage > 1e6 ? '<p class="vd-sub">Your projects and their videos use ' + (q.usage / 1e9 >= 1 ? (q.usage / 1e9).toFixed(1) + " GB" : Math.round(q.usage / 1e6) + " MB") + " on this device.</p>" : "") + '<div class="vd-row vd-end"><button type="button" class="vd-btn" data-c>Close</button><button type="button" class="vd-btn vd-primary" data-n>New project</button></div>';
			A.dialog(h); var d = $("vd-dlg"); d.classList.add("ph-pd");
			d.onclick = function (e) {
				var b = e.target.closest("button"); if (!b || !d.classList.contains("ph-pd")) return;
				if (b.hasAttribute("data-c")) A.closeDialog(); else if (b.hasAttribute("data-n")) { A.closeDialog(); newProject(); } else if (b.dataset.o) openIt(b.dataset.o);
				else if (b.dataset.d) { var p = list.filter(function (x) { return x.id === b.dataset.d; })[0]; menuSheet("Delete “" + p.name + "”? This cannot be undone.", [["Delete this project", function () { if (blocked()) return; removeIt(p.id).then(projects); }]]); }
			};
		});
	}
	function rename() { A.dialog('<h3>Project name</h3><label class="vd-f vd-wide"><span>Name</span><input type="text" id="ph-nm" maxlength="120"></label><div class="vd-row vd-end"><button type="button" class="vd-btn" id="ph-nc">Cancel</button><button type="button" class="vd-btn vd-primary" id="ph-ns">Save</button></div>'); var i = $("ph-nm"); i.value = E.root.name || ""; $("ph-nc").onclick = A.closeDialog; $("ph-ns").onclick = function () { var n = $("vd-name"); n.value = i.value; n.dispatchEvent(new Event("input", { bubbles: true })); n.dispatchEvent(new Event("change", { bubbles: true })); A.closeDialog(); }; i.onkeydown = function (e) { if (e.key === "Enter") $("ph-ns").click(); }; }

	/* ---------- app menu, Back, files from other apps ---------- */
	var ACT = {
		projects: projects, "new": newProject, rename: rename, "import": add, search: function () { root.classList.add("ph-find"); E.search.open(""); }, project: function () { E.sel = []; E.emit("select"); sheets(false, true); },
		frame: function () { $("vd-snap").click(); }, saveproj: function () { A.saveProject(true); }, openproj: function () { $("vd-projfile").click(); }
	};
	$("menu").addEventListener("click", function (e) { var b = e.target.closest("[data-ph]"); if (b) setTimeout(ACT[b.getAttribute("data-ph")], 60); });
	$("vd-projfile").onchange = function () { var f = this.files[0]; this.value = ""; if (f) openFile(f); };
	$("vd-search").addEventListener("blur", function () { setTimeout(function () { if (document.activeElement !== $("vd-search")) root.classList.remove("ph-find"); }, 250); });
	window.MESVideoApp = {
		newProject: newProject, projects: projects, openFile: openFile, bring: bring, tidy: tidy, flush: flush, get list() { return list; }, get cur() { return cur; },
		open: function (files) { return ready.then(function () { return bring(files); }); },
		back: function () {
			if (document.body.querySelector(".vd-ctx:not([hidden])")) { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); document.body.click(); return true; }
			if (!$("vd-modal").hidden) { if (A.exporting()) { A.toast("An export is running. Use Cancel to stop it."); return true; } A.closeDialog(); return true; }
			if (!$("vd-editmenu").hidden) { document.body.click(); return true; }
			if (root.classList.contains("ph-find")) { $("vd-search").blur(); root.classList.remove("ph-find"); return true; }
			if ($("vd-app").classList.contains("vd-pvfill")) { $("vd-pvwin").click(); return true; }
			if (small && (!A.ui.noLeft || !A.ui.noRight)) { sheets(false, false); return true; }
			return !!A.exporting();
		}
	};
	// closed right after another project was opened, before the page had written it down: open it again from the list
	setTimeout(function () { ready.then(function () { var p = list.filter(function (x) { return x.id === cur; })[0]; if (p && !E.bin.length && !E.root.clips.length && !busy) { var id = cur; cur = ""; openIt(id); } }); }, 2500);
	// when everything of the last time is open again, throw away copies nothing uses
	setTimeout(function () { ready.then(tidy); }, 6000);
})();
