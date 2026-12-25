/* MES Converter on a computer: results go straight into the folder the person chose, files are read from where they are. Joins converter-app/app.js (window.MESConvert) to the shell (desk.js). */
(function () {
	"use strict";
	var X = window.MESConvert, C = window.MESConvCore, KEY = "mes-converter:desk", O = { dir: null }; if (!window.MESDesk || !X) return;
	try { O = Object.assign(O, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { /* first start */ }
	function join(d, n) { return d + (/\\/.test(d) && !/\//.test(d) ? "\\" : /[\/]$/.test(d) ? "" : "/") + n; }
	function pick() { return MESDesk.call("pickDir").then(function (d) { if (!d) return false; O.dir = { path: d.path, name: d.name }; localStorage.setItem(KEY, JSON.stringify(O)); X.options(); return true; }); }
	function there() { return O.dir ? MESDesk.call("list", O.dir.path).then(function () { return true; }, function () { return false; }) : Promise.resolve(false); }
	var dirs = {};
	async function folderFor(base, parts) { var d = base; for (var i = 0; i < parts.length; i++) { var k = d + "\n" + parts[i]; if (!dirs[k]) dirs[k] = (await MESDesk.call("child", d, parts[i], "dir", true)).path; d = dirs[k]; } return d; }
	/* a result: written beside its final name and put in place when complete (the shell's "bigFiles" writer) */
	async function out(name, sub) {
		var parts = name.split("/"), leaf = parts.pop(), d = await folderFor(sub ? sub.path : O.dir.path, parts), p = join(d, leaf), h = new MESDesk.Handle("file", p, leaf), w = await h.createWritable(), max = 0, x;
		return x = { size: 0, name: name,
			write: async function (u, pos) { if (pos === undefined) pos = max; await w.write({ type: "write", position: pos, data: u }); max = x.size = Math.max(max, pos + u.byteLength); },
			restart: async function () { await w.abort(); w = await h.createWritable(); max = x.size = 0; },
			close: async function () { await w.close(); return { name: name, size: max, path: p, file: function () { return MESDesk.bigFile(p); } }; }, abort: function () { return w.abort().catch(function () { }); } };
	}
	function show(l) { l = l.filter(function (r) { return r && r.path; }); if (l.length) return MESDesk.call("reveal", l[0].path).catch(function () { throw new Error("That file is not there any more."); }); }
	window.MESConvHost = {
		device: "computer", out: out, one: [["show", "Show"]], many: [["show", "Show in folder"]], give: function (l) { return show(l); },
		begin: async function () { dirs = {}; return await there() || pick(); }, names: function () { return MESDesk.call("list", O.dir.path).then(function (l) { return l.map(function (x) { return x.name; }); }); },
		folder: async function (n) { var have = {}; (await this.names()).forEach(function (x) { have[x.toLowerCase()] = 1; }); var m = n, i = 2; while (have[m.toLowerCase()]) m = n + " " + i++; var r = await MESDesk.call("child", O.dir.path, m, "dir", true); return { path: r.path, name: r.name }; },
		where: function () { var d = document.createElement("div"), b = document.createElement("button"), s = document.createElement("span"); d.className = "cv-out"; s.textContent = O.dir ? "Results go into “" + O.dir.name + "”." : "You choose the folder for the results when you start."; s.title = O.dir ? O.dir.path : ""; b.type = "button"; b.className = "cv-b"; b.textContent = O.dir ? "Another folder…" : "Choose a folder…"; b.onclick = function () { pick().catch(say); }; d.append(s, b); return d; },
		take: function (it) {   /* each file knows its place; one that is in the list already is not added again */
			var p = it.file.deskPath || MESDesk.pathOf(it.file); if (!p) return true; it.path = p; if (X.items().some(function (x) { return MESDesk.samePath(x.path, p); })) { X.toast(it.name + " is in the list already"); return false; } return true;
		},
		progress: function (f) { MESDesk.call("progress", f < 0 ? -1 : Math.min(0.99, f)).catch(function () { }); }, changed: function () { MESDesk.report && MESDesk.report(); }
	};
	function say(e) { if (e && e.name !== "AbortError") X.toast(String(e.message || e)); }
	X.options(); X.paint();
	MESDesk.app({
		doc: function () { return X.items()[0] || null; }, docs: X.items, empty: function () { return !X.items().length; }, toast: X.toast, nameOf: function (it) { return X.items().length === 1 ? it.name : X.items().length + " files"; }, show: function (it) { if (it.li) it.li.scrollIntoView({ block: "nearest" }); }, dirty: function () { return false; },
		isOpen: function (p) { return X.items().find(function (x) { return MESDesk.samePath(x.path, p); }) || null; }, openPath: function (p) { return MESDesk.bigFile(p).then(function (f) { f.deskPath = p; X.add([f]); }); },
		save: function () { X.run(); return true; }, discard: function () { },
		can: function () { var r = X.running(), go = !r && !X.busy() && X.todo().length > 0, has = function (k) { return X.items().some(function (x) { return x.kind === k; }); }; return { save: go, "save-as": !r, go: go, stop: r, clear: !r && X.items().length > 0, show: X.results().some(function (x) { return x.path; }), find: false, "tab-picture": has("picture"), "tab-video": has("video"), "tab-sound": has("sound"), "tab-pdf": has("pdf") }; },
		beforeClose: function () { if (!X.running()) return true; return MESDesk.call("ask", { type: "warning", message: "MES Converter is still working", detail: "Stop now? What is finished stays in your folder.", buttons: ["Stop and Close", "Go On"], def: 1, cancel: 1 }).then(function (n) { if (n) return false; X.stop(); return new Promise(function (r) { var k = 0; (function w() { if (!X.running() || ++k > 100) r(true); else setTimeout(w, 100); })(); }); }); },
		openButtons: [], menuKeys: "opwsrk",
		cmd: { "save-as": function () { return pick(); }, go: X.run, stop: X.stop, clear: X.clear, show: function () { return show(X.results()); }, licences: X.licences, "tab-picture": function () { X.tab("picture"); }, "tab-video": function () { X.tab("video"); }, "tab-sound": function () { X.tab("sound"); }, "tab-pdf": function () { X.tab("pdf"); } }
	});
})();
