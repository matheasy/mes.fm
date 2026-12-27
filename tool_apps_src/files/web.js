/* MES Files in a browser: folders the person opened (File System Access), a made-up example in memory, or a folder that can only be looked at.
   Same calls as desktop-shell/src/files.js. Paths are "/<opened folder>/...". Nothing is written over; "delete" moves to a folder of its own (BIN) inside the opened folder. */
(function () {
	"use strict";
	var L = window.MESFilesLib, BIN = "Deleted (MES Files)", roots = [], subs = [], jobs = {}, views = [], DB = "mes-files";
	function MemFile(n, f) { this.kind = "file"; this.name = n; this.f = f; }
	MemFile.prototype.getFile = async function () { return this.f; };
	MemFile.prototype.createWritable = async function () { var me = this, l = []; return { write: async function (b) { l.push(b); }, close: async function () { me.f = new File(l, me.name, { type: l[0] && l[0].type || "" }); }, abort: async function () {} }; };
	function MemDir(n) { this.kind = "directory"; this.name = n; this.m = new Map(); }
	MemDir.prototype.entries = async function* () { yield* Array.from(this.m); };
	function err(n) { return new DOMException(n, n); }
	MemDir.prototype.get = function (n, o, C, k) { var x = this.m.get(n); if (!x) { if (!o || !o.create) throw err("NotFoundError"); x = new C(n, new File([], n)); this.m.set(n, x); } if (x.kind !== k) throw err("TypeMismatchError"); return x; };
	MemDir.prototype.getDirectoryHandle = async function (n, o) { return this.get(n, o, MemDir, "directory"); }; MemDir.prototype.getFileHandle = async function (n, o) { return this.get(n, o, MemFile, "file"); };
	MemDir.prototype.removeEntry = async function (n) { if (!this.m.delete(n)) throw err("NotFoundError"); };

	function say(e) { var n = e && e.name; return n === "NotFoundError" ? "It is not there any more." : n === "NotAllowedError" || n === "SecurityError" ? "The browser did not allow it." : n === "NoModificationAllowedError" ? "Another program or tab is using it." : n === "QuotaExceededError" ? "The disk is full." : e && e.message || "It did not work."; }
	function parts(p) { return p.split("/").filter(Boolean); }
	function rootOf(p) { var r = roots.find(function (x) { return x.n === parts(p)[0]; }); if (!r) throw new Error("Open that folder again first."); return r; }
	async function dirOf(p, make) { var h = rootOf(p).h, l = parts(p).slice(1); for (var i = 0; i < l.length; i++) h = await h.getDirectoryHandle(l[i], make ? { create: true } : undefined); return h; }
	async function get(p) { var l = parts(p); if (l.length < 2) return rootOf(p).h; var d = await dirOf(L.parent(p)), n = l[l.length - 1]; try { return await d.getFileHandle(n); } catch (e) { if (e.name !== "TypeMismatchError") throw e; return d.getDirectoryHandle(n); } }
	async function names(d) { var o = []; for await (var x of d.entries()) o.push(x[0]); return o; }
	async function may(p) { var r = rootOf(p); if (r.ro) throw new Error("This folder can only be looked at in this browser."); if (r.h.requestPermission && await r.h.requestPermission({ mode: "readwrite" }) !== "granted") throw new Error("The browser needs your yes to change things in this folder."); }
	async function item(n, h) { var it = { n: n, d: h.kind === "directory" }; if (L.hidden(n, "/x", "mac", "")) it.h = 1; if (!it.d) try { var f = await h.getFile(); it.s = f.size; it.m = f.lastModified; } catch (e) { it.bad = 1; } return it; }
	function stopped() { return Object.assign(new Error("Stopped."), { stopped: true }); }
	async function job(id, fn) { var j = jobs[id] = {}; try { return await fn(j); } finally { delete jobs[id]; } }
	async function copy(h, to, n, j) {   /* n is free in "to" */
		if (j.stop) throw stopped(); if (h.kind === "directory") { var d = await to.getDirectoryHandle(n, { create: true }); for await (var x of h.entries()) await copy(x[1], d, x[0], j); return; }
		var f = await h.getFile(), g = await to.getFileHandle(n, { create: true }), w = await g.createWritable(), C = 16777216;
		try { for (var a = 0; a < f.size || !a; a += C) { if (j.stop) throw stopped(); await w.write(f.size > C ? f.slice(a, a + C) : f); j.bytes += Math.min(C, f.size - a); j.tick(); if (!f.size) break; } await w.close(); } catch (e) { try { await w.abort(); } catch (x) {} throw e; }
		if ((await g.getFile()).size !== f.size) throw new Error("The copy is not complete."); j.files++;
	}
	async function copyNew(h, to, n, j) { if ((await names(to)).some(function (x) { return L.fold(x) === L.fold(n); })) throw new Error("Something with this name is there already."); try { await copy(h, to, n, j); } catch (e) { try { await to.removeEntry(n, { recursive: true }); } catch (x) {} throw e; } }
	async function move(p, to, n, j) {   /* copied and checked first, then the old one goes */
		var h = await get(p), from = await dirOf(L.parent(p)); await copyNew(h, to, n, j); await from.removeEntry(L.base(p), { recursive: true });
	}
	function idle() { return { bytes: 0, files: 0, tick: function () {} }; }
	async function bin(p) {
		var l = parts(p); if (l.length < 2) throw new Error("This is the folder you opened."); if (l[1] === BIN) throw new Error("It is in the folder for deleted things already. Empty that one with your computer's own file program.");
		await may(p); var d = await rootOf(p).h.getDirectoryHandle(BIN, { create: true }), n = L.free(l[l.length - 1], L.setOf(await names(d)), (await get(p)).kind === "directory"); await move(p, d, n, idle()); return "/" + l[0] + "/" + BIN + "/" + n;
	}
	function db(fn) { return new Promise(function (a) { try { var q = indexedDB.open(DB, 1); q.onupgradeneeded = function () { q.result.createObjectStore("r"); }; q.onerror = function () { a(null); }; q.onsuccess = function () { var t = q.result.transaction("r", "readwrite"), x = fn(t.objectStore("r")); t.oncomplete = function () { a(x && x.result); q.result.close(); }; t.onerror = function () { a(null); q.result.close(); }; }; } catch (e) { a(null); } }); }
	function keep() { return db(function (s) { return s.put(roots.filter(function (r) { return r.h.requestPermission; }).map(function (r) { return { n: r.n, h: r.h }; }), "roots"); }); }
	function add(h, ro) { var n = L.free(h.name || "Folder", L.setOf(roots.map(function (r) { return r.n; })), true); roots.push({ n: n, h: h, ro: !!ro }); return "/" + n; }
	function tell(v) { subs.forEach(function (f) { f(v); }); }
	async function look(h, p, j, each) { for await (var x of h.entries()) { if (j.stop) throw stopped(); await each(x[0], x[1], p); if (x[1].kind === "directory") await look(x[1], p + "/" + x[0], j, each); } }

	window.MESFilesWeb = {
		web: true, full: !!window.showDirectoryPicker, BIN: BIN, on: function (f) { subs.push(f); }, say: say, readOnly: function (p) { try { return rootOf(p).ro; } catch (e) { return true; } },
		start: async function () { var l = await db(function (s) { return s.get("roots"); }); (l || []).forEach(function (r) { if (r.h && r.h.entries) roots.push(r); }); return this.info(); },
		info: function () { return { os: /Win/.test(navigator.platform) ? "win" : "mac", home: "", bin: "“" + BIN + "” folder", disks: [], places: roots.map(function (r) { return { n: r.n, p: "/" + r.n, i: r.demo ? "🧪" : "📂", x: 1 }; }) }; },
		pick: async function () {
			if (window.showDirectoryPicker) { var h; try { h = await window.showDirectoryPicker({ mode: "readwrite" }); } catch (e) { if (e.name === "AbortError") return ""; throw e; } return this.addHandle(h); }
			return new Promise(function (a) { var i = document.createElement("input"); i.type = "file"; i.webkitdirectory = true; i.multiple = true; i.oncancel = function () { a(""); }; i.onchange = function () { a(i.files.length ? window.MESFilesWeb.addList(i.files) : ""); }; i.click(); });
		},
		addHandle: async function (h) { for (var i = 0; i < roots.length; i++) if (roots[i].h.isSameEntry && await roots[i].h.isSameEntry(h)) return "/" + roots[i].n; var p = add(h); await keep(); return p; },
		addList: function (files) { var top = null; [].forEach.call(files, function (f) { var l = (f.webkitRelativePath || f.name).split("/"), d; if (!top) top = new MemDir(l.length > 1 ? l[0] : "Files"); d = top; l.slice(1, -1).forEach(function (n) { d = d.get(n, { create: true }, MemDir, "directory"); }); d.m.set(l[l.length - 1], new MemFile(l[l.length - 1], f)); }); return add(top, true); },
		forget: async function (p) { roots = roots.filter(function (r) { return "/" + r.n !== p; }); await keep(); },
		demo: function (tree) { var old = roots.find(function (r) { return r.demo; }); if (old) return "/" + old.n; var top = new MemDir("Example"); (function fill(d, t) { Object.keys(t).forEach(function (n) { var v = t[n]; if (v instanceof Blob) { d.m.set(n, new MemFile(n, v)); } else { var x = new MemDir(n); d.m.set(n, x); fill(x, v); } }); })(top, tree); var p = add(top); roots[roots.length - 1].demo = true; return p; },
		list: async function (p) { var r = rootOf(p); if (r.h.queryPermission && await r.h.queryPermission({ mode: "readwrite" }) !== "granted" && await r.h.requestPermission({ mode: "readwrite" }) !== "granted") throw new Error("The browser needs your yes to open this folder again."); var d = await dirOf(p), o = []; for await (var x of d.entries()) o.push(item(x[0], x[1])); return { path: "/" + parts(p).join("/"), items: await Promise.all(o) }; },
		watch: function () {}, stop: function (id) { if (jobs[id]) jobs[id].stop = true; },
		where: async function (p) { return { dir: (await get(p)).kind === "directory", p: p }; },
		size: function (id, p) { return job(id, async function (j) { var h = await get(p), o = { s: 0, f: 0, d: 0, closed: 0 }; if (h.kind === "file") return { s: (await h.getFile()).size, f: 1, d: 0 }; await look(h, p, j, async function (n, x) { if (x.kind === "directory") o.d++; else try { o.s += (await x.getFile()).size; o.f++; } catch (e) { o.closed++; } }); return o; }); },
		search: function (id, p, q, hid) { return job(id, async function (j) { var m = L.matcher(q), n = 0, looked = 0, full = false; try { await look(await dirOf(p), p, j, async function (name, h, d) { looked++; if (!hid && /(^|\/)\./.test(d + "/" + name)) return; var it = await item(name, h); if (m(it)) { it.in = d; n++; tell({ found: id, items: [it], looked: looked }); if (n >= 3000) j.stop = full = true; } }); } catch (e) { if (!e.stopped) throw e; } return { n: n, looked: looked, full: full, closed: 0 }; }); },
		thumb: async function (p, s) { var h = await get(p), k = L.kind({ n: L.base(p) }); if (k !== "image" || h.kind !== "file") return ""; var f = await h.getFile(); if (f.size > 4e7) return ""; try { var u = URL.createObjectURL(f), i = new Image(); i.src = u; await i.decode(); var c = document.createElement("canvas"), z = Math.min(1, s / Math.max(i.naturalWidth || s, i.naturalHeight || s)); c.width = Math.max(1, (i.naturalWidth || s) * z); c.height = Math.max(1, (i.naturalHeight || s) * z); c.getContext("2d").drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u); return c.toDataURL("image/webp", .8); } catch (e) { return ""; } },
		text: async function (p) { var f = await (await get(p)).getFile(), b = new Uint8Array(await f.slice(0, 200000).arrayBuffer()); if (b.subarray(0, 4000).indexOf(0) >= 0) return null; return { t: new TextDecoder().decode(b), more: f.size > 200000 }; },
		view: async function (p) { var f = await (await get(p)).getFile(), u = URL.createObjectURL(f); views.push(u); if (views.length > 30) URL.revokeObjectURL(views.shift()); return { url: u, type: f.type }; },
		file: async function (p) { return (await get(p)).getFile(); },
		make: async function (dir, name, folder) { var e = L.badName(name); if (e) throw new Error(e); await may(dir); var d = await dirOf(dir), n = L.free(name, L.setOf(await names(d)), folder); if (folder) await d.getDirectoryHandle(n, { create: true }); else await d.getFileHandle(n, { create: true }); return { n: n, p: dir + "/" + n }; },
		rename: async function (dir, list) {
			await may(dir); list = list.filter(function (x) { return x[0] !== x[1]; }); var d = await dirOf(dir), all = await names(d), src = L.setOf(list.map(function (x) { return x[0]; })), stay = L.setOf(all.filter(function (n) { return !src[L.fold(n)]; })), to = Object.create(null), done = [];
			list.forEach(function (x) { var e = L.badName(x[1]); if (e) throw new Error("“" + x[1] + "”: " + e); if (stay[L.fold(x[1])] || to[L.fold(x[1])]) throw new Error("“" + x[1] + "” is there already."); to[L.fold(x[1])] = 1; });
			async function go(a, b) { await move(dir + "/" + a, d, b, idle()); done.push([b, a]); }
			try { for (var i = 0; i < list.length; i++) if (src[L.fold(list[i][1])]) await go(list[i][0], ".mes-files-part-" + i); for (i = 0; i < list.length; i++) await go(src[L.fold(list[i][1])] ? ".mes-files-part-" + i : list[i][0], list[i][1]); }
			catch (e) { var why = say(e); while (done.length) { var u = done.pop(); try { await move(dir + "/" + u[0], d, u[1], idle()); } catch (x) {} } throw new Error(why + " Nothing was renamed."); }
			return list.map(function (x) { return { from: dir + "/" + x[0], to: dir + "/" + x[1] }; });
		},
		put: function (id, from, dir, cp, how) { return job(id, async function (j) {
			await may(dir); if (!cp) for (var i = 0; i < from.length; i++) await may(from[i]); var d = await dirOf(dir), items = [], failed = [], made = [], last = 0;
			for (i = 0; i < from.length; i++) try { var h = await get(from[i]); if (parts(from[i]).length < 2) throw new Error("This is the folder you opened."); if (h.kind === "directory" && (dir + "/").indexOf(from[i] + "/") === 0) throw new Error("A folder can't go into itself."); items.push({ n: h.name || L.base(from[i]), d: h.kind === "directory", p: from[i], h: h }); } catch (e) { failed.push([from[i], say(e)]); }
			var own = items.filter(function (x) { return L.parent(x.p) === dir; }), rest = items.filter(function (x) { return L.parent(x.p) !== dir; }), there = await names(d), a = L.plan(rest, there, how); if (a.ask) return { ask: a.ask };
			var todo = a.put.map(function (x) { x.it = rest[x.i]; return x; }); if (cp && own.length) L.plan(own, there.concat(todo.map(function (x) { return x.to; })), "both").put.forEach(function (x) { x.it = own[x.i]; todo.push(x); });
			j.bytes = 0; j.files = 0; j.tick = function () { if (Date.now() - last > 120) { last = Date.now(); tell({ job: id, files: j.files, bytes: j.bytes, done: made.length, of: todo.length }); } };
			for (i = 0; i < todo.length && !j.stop; i++) { var x = todo[i], to = dir + "/" + x.to; try { if (x.replace) { if ((x.it.p + "/").indexOf(to + "/") === 0) throw new Error("What it would replace holds this one."); var old = there.find(function (n) { return L.fold(n) === L.fold(x.to); }); await bin(dir + "/" + old); } if (cp) await copyNew(x.it.h, d, x.to, j); else await move(x.it.p, d, x.to, j); made.push({ from: x.it.p, to: to, copy: !!cp, rep: !!x.replace }); j.tick(); } catch (e) { if (e.stopped) break; failed.push([x.it.p, say(e)]); } }
			return { made: made, failed: failed, skipped: a.skipped, stopped: j.stop, left: 0 };
		}); },
		add: async function (files, dir) { await may(dir); var d = await dirOf(dir), made = [], failed = []; for (var i = 0; i < files.length; i++) try { var n = L.free(files[i].name, L.setOf(await names(d))); await copyNew(new MemFile(n, files[i]), d, n, idle()); made.push({ from: "", to: dir + "/" + n, copy: true }); } catch (e) { failed.push([files[i].name, say(e)]); } return { made: made, failed: failed }; },
		back: async function (list) { var made = [], failed = []; for (var i = 0; i < list.length; i++) try { await may(list[i].from); await move(list[i].to, await dirOf(L.parent(list[i].from)), L.base(list[i].from), idle()); made.push(list[i]); } catch (e) { failed.push([list[i].to, say(e)]); } return { made: made, failed: failed }; },
		trash: async function (list) { var done = [], failed = [], moved = []; for (var i = 0; i < list.length; i++) try { moved.push({ from: list[i], to: await bin(list[i]) }); done.push(list[i]); } catch (e) { failed.push([list[i], say(e)]); } return { done: done, failed: failed, moved: moved }; },
		clip: function () {}, runs: function () { return Promise.resolve(false); }
	};
})();
