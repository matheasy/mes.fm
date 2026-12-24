/* MES Upscale for the desktop: joins mes.fm/upscale's own functions (window.MESUpscaleApp) to the shell (desk.js). The list holds pictures (each knows
   its file); results are saved one by one, all into a folder, or by themselves when done. Very big ones go straight into a file (big.js). */
(function () {
	"use strict";
	var X = window.MESUpscaleApp, $ = function (id) { return document.getElementById(id); }, KEY = "mes-upscale:desk", O = { auto: false, dir: null, hw: "gpu" }; if (!window.MESDesk || !X) return;
	try { O = Object.assign(O, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { /* first start */ }
	function keep() { localStorage.setItem(KEY, JSON.stringify(O)); }
	function items() { return X.items(); }
	function done(it) { return it.status === "done" && !!it.out; }
	function H(kind, r) { return new MESDesk.Handle(kind, r.path, r.name); }
	function say(e) { if (e && e.name !== "AbortError") X.toast("Could not save: " + (e.message || e)); }
	function ask(o) { return MESDesk.call("ask", o); }

	/* ---------- saving ---------- */
	/* a name that is still free in the folder; the file is made, so two at once can't get the same one */
	function fresh(dir, name) {
		var b = name.replace(/\.[^.]+$/, ""), e = name.slice(b.length), i = 1;
		return (function next() {
			var n = i > 1 ? b + " " + i + e : name; i++;
			return MESDesk.call("child", dir.path, n, "file", false).then(next, function (er) { if (er.name !== "NotFoundError" || i > 9999) throw er; return MESDesk.call("child", dir.path, n, "file", true).then(function (r) { return H("file", r); }); });
		})();
	}
	function put(it, h) { return X.blob(it).then(function (b) { return h.createWritable().then(function (w) { return w.write(b).then(w.close); }).then(function () { it.saved = h.deskPath; it.savedName = h.name; it.blobSaved = b; X.draw(it); }); }); }
	function saveOne(it) {
		if (!it || !done(it)) return Promise.resolve(false); if (it.out.path) { MESDesk.call("reveal", it.out.path); return Promise.resolve(true); }
		return MESDesk.call("saveAs", it.out.name, it.deskPath || "", true).then(function (r) { if (!r) return false; return put(it, H("file", r)).then(function () { X.toast("Saved " + r.name); return true; }); }).catch(function (e) { say(e); return false; });
	}
	function pickDir() { return MESDesk.call("pickDir"); }
	function saveMany(l) {
		l = l.filter(function (it) { return done(it) && !it.out.path; }); if (!l.length) return Promise.resolve(true); if (l.length === 1) return saveOne(l[0]);
		return pickDir().then(function (d) {
			if (!d) return false; return l.reduce(function (p, it) { return p.then(function () { return fresh(d, it.out.name).then(function (h) { return put(it, h); }); }); }, Promise.resolve()).then(function () { X.toast("Saved " + l.length + " pictures in " + d.name); return true; });
		}).catch(function (e) { say(e); return false; });
	}
	function isSaved(it) { return !!it.out.path || (!!it.saved && it.blobSaved === it.out.blob && !it.blobStale); }

	/* ---------- the folder for finished pictures ---------- */
	function autoPaint() {
		$("up-auto").checked = O.auto; var n = $("up-auto-n"); n.textContent = "";
		if (O.auto && O.dir) { n.append("Folder: " + O.dir.name + " · "); var b = document.createElement("button"); b.type = "button"; b.className = "up-link"; b.textContent = "Change…"; b.onclick = autoPick; n.append(b); } else n.textContent = "Handy for many pictures. Your originals are never changed.";
	}
	function autoPick() { return pickDir().then(function (d) { if (d) { O.dir = { path: d.path, name: d.name }; O.auto = true; } else if (!O.dir) O.auto = false; keep(); autoPaint(); }).catch(say); }
	$("up-auto").addEventListener("change", function () { if (this.checked) autoPick(); else { O.auto = false; keep(); autoPaint(); } }); autoPaint();

	/* ---------- graphics card or processor ---------- */
	$("up-hw").value = O.hw; $("up-hw").addEventListener("change", function () { if (X.running()) { this.value = O.hw; X.toast("Stop first, then change this"); return; } O.hw = this.value; keep(); X.reset(); });
	var gpu = ""; if (navigator.gpu) navigator.gpu.requestAdapter({ powerPreference: "high-performance" }).then(function (a) { var i = a && a.info; gpu = i ? i.description || [i.vendor, i.architecture].filter(Boolean).join(" ") : ""; card(); }).catch(function () { });
	function card() { var s = $("up-gpu"); if (s) s.textContent = gpu ? " (" + gpu + ")" : ""; }
	new MutationObserver(card).observe($("up-eng"), { childList: true });

	/* ---------- what the page asks for (patched in by build.py) ---------- */
	window.MESUpDesk = {
		cpu: function () { return O.hw === "cpu"; },
		take: function (files) {   // files dropped, picked or pasted: each knows its place on the disk; one that is in the list already is not added again
			return [].slice.call(files || []).filter(function (f) {
				var p = f.deskPath || MESDesk.pathOf(f); if (!p) return true; f.deskPath = p;
				if (items().some(function (x) { return MESDesk.samePath(x.file && x.file.deskPath, p); })) { X.toast(f.name + " is in the list already"); return false; }
				MESDesk.call("grant", p).then(function (ok) { return ok && MESDesk.call("opened", p); }).catch(function () { }); return true;
			});
		},
		buttons: function (it) {
			var b = '<button type="button" data-a="cmp" class="up-b-p">Compare</button>', at = it.out.path || (isSaved(it) && it.saved);
			return b + (at ? '<button type="button" data-a="show" title="' + String(at).replace(/[&"<]/g, " ") + '">✓ Saved · Show</button>' : "") + (it.out.path ? "" : '<button type="button" data-a="dl">Save' + (at ? " again" : "") + '…</button><button type="button" data-a="cp" title="Copy the upscaled picture">📋 Copy</button>');
		},
		act: function (it, a) {
			if (a === "show") { MESDesk.call("reveal", it.out.path || it.saved).catch(function () { X.toast("That file is not there any more"); }); return true; }
			if (a === "dl") { saveOne(it); return true; } if (a === "cmp") { $("up-cmp").classList.toggle("is-big", !!it.out.path); return false; } return false;
		},
		save: function (blob) { var it = items().find(function (x) { return x.out && x.out.blob === blob; }); return saveOne(it); },
		finished: function (it) { if (!O.auto || !O.dir) return; return fresh(O.dir, it.out.name).then(function (h) { return put(it, h); }).catch(function (e) { X.toast("Could not save into " + O.dir.name + ": " + (e.message || e)); }); },
		closed: function () { },
		/* a result that is too big for one picture in memory: ask where first (or the folder for finished pictures), then write as it is made */
		big: function (it, t, prog) {
			var U = X.U, S = X.S, mode = U.MODES[S.mode], key = X.key(), t0 = 0, w = null, name = U.outName(it.name, t.f, "png", t.W, t.H, S.scale === "w" ? "width" : "scale"), size = 0;
			return (O.auto && O.dir ? fresh(O.dir, name) : MESDesk.call("saveAs", name, it.deskPath || "", true).then(function (r) { if (!r) throw new Error("stopped"); return H("file", r); })).then(function (h) {
				t0 = performance.now(); var src = document.createElement("canvas"); src.width = it.w; src.height = it.h; src.getContext("2d", { willReadFrequently: true }).drawImage(it.bm, 0, 0);
				return h.createWritable().then(function (x) {
					w = x; return MESUpBig.run({ src: src, W: t.W, H: t.H, model: mode.ai ? mode.model : null, sharp: S.mode === "pixel", det: mode.ai ? S.det : 100, alpha: X.hasAlpha(src), E: X, prog: prog, stopped: X.stopped, out: function (b) { size += b.length; return w.write(b); } });
				}).then(function (look) { return w.close().then(function () { return MESDesk.call("info", h.deskPath); }).then(function () { it.base = null; it.labels = null; it.canvas = null; it.out = { look: look, path: h.deskPath, size: size, W: t.W, H: t.H, name: h.name, key: key, sec: (performance.now() - t0) / 1000 }; it.status = "done"; it.blobStale = false; }); }, function (e) { return Promise.resolve(w && w.abort()).catch(function () { }).then(function () { throw e; }); });
			});
		}
	};

	/* ---------- the window ---------- */
	if (MESDesk.mac) [].forEach.call(document.querySelectorAll(".up-pk"), function (e) { e.textContent = "⌘V"; });
	var links = document.createElement("div"); links.className = "up-links"; links.innerHTML = '<a href="https://mes.fm/upscale" target="_blank">Open on mes.fm</a><a href="https://mes.fm/all" target="_blank">More MES apps</a>'; $("up-eng").after(links);
	function shape() { $("up").classList.toggle("has-items", items().length > 0); } new MutationObserver(shape).observe($("up-list"), { childList: true }); shape();
	$("up-zip").onclick = function () { saveMany(items().filter(done)); };
	document.addEventListener("dragover", function (e) { if ([].indexOf.call(e.dataTransfer && e.dataTransfer.types || [], "Files") >= 0) document.body.classList.add("is-drag"); }); ["dragleave", "drop"].forEach(function (t) { document.addEventListener(t, function (e) { if (t === "drop" || !e.relatedTarget) document.body.classList.remove("is-drag"); }, true); });
	/* the progress on the program's icon */
	new MutationObserver(function () { var on = X.running(), f = parseFloat($("up-prog-i").style.width) / 100 || 0; MESDesk.call("progress", on ? Math.min(0.99, f) : -1).catch(function () { }); }).observe($("up-prog"), { attributes: true, subtree: true, childList: true });
	function cur() { return X.C.it || (items().filter(done).length === 1 ? items().filter(done)[0] : null); }
	function clickOn(id) { return function () { $(id).click(); }; }
	function mid(f) { return function () { var c = $("up-cmp-cv"); if (X.C.it) X.zoom(f, c.width / 2, c.height / 2); }; }
	MESDesk.app({
		doc: function () { return X.C.it || items()[0] || null; }, docs: items, empty: function () { return !items().length; }, toast: X.toast,
		nameOf: function (it) { return X.C.it ? it.name : items().length === 1 ? it.name : items().length + " pictures"; },
		show: function (it) { if (it.li) it.li.scrollIntoView({ block: "nearest" }); }, dirty: function (it) { return done(it) && !isSaved(it); },
		isOpen: function (p) { return items().find(function (it) { return it.file && MESDesk.samePath(it.file.deskPath, p); }) || null; },
		openPath: function (p) { return MESDesk.bigFile(p).then(function (f) { f.deskPath = p; X.add([f]); }); },
		save: function () { var it = cur(); return it ? saveOne(it) : saveMany(items().filter(done)); }, saveAll: saveMany, discard: function () { },
		can: function () { var d = items().some(function (it) { return done(it) && !it.out.path; }), c = !!X.C.it; return { save: d, "save-as": d, find: false, "zoom-in": c, "zoom-out": c, "zoom-reset": c, go: !$("up-go").disabled, stop: X.running(), clear: !X.running(), "copy-result": !!(cur() && !cur().out.path), compare: items().some(done), show: !!(cur() && (cur().out.path || cur().saved)) }; },
		beforeClose: function () {
			if (!X.running()) return true;
			return ask({ type: "warning", message: "MES Upscale is still working", detail: "Stop now? Pictures that are not finished stay as they were.", buttons: ["Stop and Close", "Go On"], def: 1, cancel: 1 }).then(function (n) { if (n) return false; X.stop(); return new Promise(function (r) { var k = 0; (function w() { if (!X.running() || ++k > 300) r(true); else setTimeout(w, 100); })(); }); });
		},
		openButtons: [], menuKeys: "opwse",
		cmd: {
			"save-as": function () { return saveMany(items().filter(done)); }, auto: autoPick, clear: clickOn("up-clear"), go: clickOn("up-go"), stop: clickOn("up-stop"), "copy-result": function () { var it = cur(); if (it) X.copy(it, true); },
			compare: function () { if (X.C.it) return X.close(); var it = items().filter(done).pop(); if (it) { MESUpDesk.act(it, "cmp"); X.open(it); } }, show: function () { var it = cur(); if (it) MESUpDesk.act(it, "show"); },
			"zoom-in": mid(1.3), "zoom-out": mid(1 / 1.3), "zoom-reset": function () { if (X.C.it) X.fit(); }
		}
	});
})();
