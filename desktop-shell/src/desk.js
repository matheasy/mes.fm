/* The page's side of the MES desktop shell. Loaded BEFORE the page's own scripts (build-www.py copies it to www/js).
   It gives the page what Chrome would give it for files on the disk (showOpenFilePicker, showSaveFilePicker, showDirectoryPicker, file
   handles that can be kept in IndexedDB), only without permission questions, so the "keep it saved to this file" code of the site
   (main_js/cloud-files.js) works unchanged. Each app's page.js then calls MESDesk.app({...}) to connect menus, opening and closing. */
(function () {
	"use strict";
	var B = window.MESDeskBridge; if (!B) return;
	window.__mesCloudLeaving = true;   // the program asks about unsaved changes itself, not the page's "leave site?" box
	function call(n) {
		return B[n].apply(null, [].slice.call(arguments, 1)).then(function (r) {
			if (r && r.error) { var e = r.name ? new DOMException(r.error, r.name) : new Error(r.error); throw e; } return r ? r.value : undefined;
		});
	}
	/* ---------- file handles ---------- */
	function Handle(kind, path, name) { this.kind = kind; this.name = name; this.deskPath = path; }
	var P = Handle.prototype;
	/* one file can be written in two ways: "é" as one sign or as e + accent (Finder), and capitals don't matter on Mac and Windows disks */
	function samePath(a, b) { function k(s) { s = String(s || "").normalize("NFC").replace(/\\/g, "/"); return s.toLowerCase(); } return !!a && !!b && k(a) === k(b); }
	P.queryPermission = P.requestPermission = function () { return Promise.resolve("granted"); };
	P.isSameEntry = function (o) { return o && o.deskPath ? call("same", this.deskPath, o.deskPath) : Promise.resolve(false); };
	P.getFile = function () { if (BIG) return bigFile(this.deskPath); return call("read", this.deskPath).then(function (r) { var f = new File([r.bytes], r.name, { lastModified: r.mtime, type: "" }); f.deskPath = r.path; return f; }); };
	/* "bigFiles" apps (video): a File that stays on the disk (the shell puts it into a hidden file box), and writing piece by piece */
	var BIG = !!(window.MESDeskApp && window.MESDeskApp.bigFiles), boxN = 0;
	function bigFile(path) {
		return new Promise(function (res, rej) {
			var i = document.createElement("input"), done = function () { i.remove(); }; i.type = "file"; i.id = "desk-file-" + (++boxN); i.hidden = true; document.body.appendChild(i);
			i.onchange = function () { var f = i.files[0]; done(); if (f) res(f); else rej(new Error("The file could not be opened.")); };
			call("file", path, "#" + i.id).catch(function (e) { done(); rej(e); });
		});
	}
	function bigWritable(path) {
		var MAX = 8388608, id = 0, buf = null, at0 = 0, len = 0, at = 0, q = Promise.resolve(), over = false;
		function flush() { if (!len) return Promise.resolve(); var b = buf.subarray(0, len), p0 = at0; buf = null; len = 0; return (id ? Promise.resolve(id) : call("wopen", path)).then(function (x) { id = x; return call("wwrite", id, p0, b); }); }
		function put(u, pos) {   // small neighbouring pieces go out together
			if (len && (pos !== at0 + len || len + u.length > MAX)) return flush().then(function () { return put(u, pos); });
			if (u.length >= MAX) return (id ? Promise.resolve(id) : call("wopen", path)).then(function (x) { id = x; return call("wwrite", id, pos, u); });
			if (!buf) { buf = new Uint8Array(MAX); at0 = pos; } buf.set(u, len); len += u.length; return Promise.resolve();
		}
		function take(d) {
			var w = d && !(d instanceof Blob) && d.type, x = w ? d.data : d;
			if (w === "seek") { at = d.position; return Promise.resolve(); } if (w === "truncate") return Promise.resolve();
			var pos = w && d.position != null ? d.position : at;
			if (x instanceof Blob) { var o = 0; at = pos + x.size; return (function step() { if (o >= x.size) return window.MESDeskApp.recorder ? flush() : undefined;   /* a recording is on the disk at once, or a crash would cost its last seconds */ var from = o; o += MAX; return x.slice(from, o).arrayBuffer().then(function (b) { return put(new Uint8Array(b), pos + from); }).then(step); })() || Promise.resolve(); }
			var u = typeof x === "string" ? new TextEncoder().encode(x) : x instanceof Uint8Array ? x : x.buffer ? new Uint8Array(x.buffer, x.byteOffset, x.byteLength) : new Uint8Array(x); at = pos + u.length; return put(u.slice(), pos);
		}
		function job(f) { var r = q.then(f); q = r; r.catch(function () { }); return r; }
		var W = window.FileSystemWritableFileStream ? Object.create(FileSystemWritableFileStream.prototype) : {}, fns = {   // mp4-muxer only takes the real class
			write: function (d) { return job(function () { return take(d); }); }, seek: function (n) { return job(function () { at = n; }); }, truncate: function () { return q; },
			abort: function () { over = true; buf = null; len = 0; return q.catch(function () { }).then(function () { return id ? call("wabort", id) : null; }); },
			close: function () { return job(function () {
				if (over) throw new DOMException("closed", "InvalidStateError"); over = true;
				if (!id && at0 === 0) return call("write", path, buf ? buf.subarray(0, len) : new Uint8Array(0));   // small: the careful way that keeps the old file until the new one is complete
				return flush().then(function () { return call("wclose", id); });
			}).then(function () { }, function (e) { if (id) call("wabort", id).catch(function () { }); throw e; }); }
		};
		Object.keys(fns).forEach(function (k) { Object.defineProperty(W, k, { value: fns[k] }); }); return Promise.resolve(W);
	}
	/* every "choose a file" button opens the program's own dialog */
	if (BIG) {
		var click0 = HTMLInputElement.prototype.click;
		HTMLInputElement.prototype.click = function () {
			if (this.type !== "file") return click0.call(this); if (!this.id) this.id = "desk-box-" + (++boxN); this.value = "";
			var ac = this.accept.split(",").map(function (x) { return x.trim().toLowerCase(); }), ex = /\*/.test(this.accept) ? [] : ac.filter(function (x) { return x[0] === "."; }).map(function (x) { return x.slice(1); });
			call("fill", "#" + this.id, this.multiple, ex, "").catch(function (e) { (A && A.toast || alert)(String(e && e.message || e)); });
		};
	}
	P.createWritable = function () { if (BIG) return bigWritable(this.deskPath);   // kept in memory until close(): the file on the disk is never half written
		var path = this.deskPath, parts = [], at = 0, open = true;
		function put(d) {
			if (d && d.type && d.type !== "write" && !(d instanceof Blob)) { if (d.type === "seek") at = d.position; else if (d.type === "truncate" && d.size === 0) { parts = []; at = 0; } return Promise.resolve(); }
			var pos = d && d.type === "write" ? (d.position == null ? at : d.position) : at, x = d && d.type === "write" ? d.data : d;
			return new Response(x instanceof Blob || typeof x === "string" ? x : new Blob([x])).arrayBuffer().then(function (b) { var u = new Uint8Array(b); parts.push([pos, u]); at = pos + u.length; });
		}
		var q = Promise.resolve();
		return Promise.resolve({
			write: function (d) { q = q.then(function () { return put(d); }); return q; },
			seek: function (n) { q = q.then(function () { at = n; }); return q; }, truncate: function (n) { q = q.then(function () { if (!n) { parts = []; at = 0; } }); return q; },
			abort: function () { open = false; parts = []; return Promise.resolve(); },
			close: function () { return q.then(function () { if (!open) throw new DOMException("closed", "InvalidStateError"); open = false; var n = parts.reduce(function (a, p) { return Math.max(a, p[0] + p[1].length); }, 0), out = new Uint8Array(n); parts.forEach(function (p) { out.set(p[1], p[0]); }); parts = []; return call("write", path, out); }).then(function () { }); }
		});
	};
	P.getFileHandle = function (name, o) { return call("child", this.deskPath, name, "file", !!(o && o.create)).then(function (r) { return new Handle("file", r.path, r.name); }); };
	P.getDirectoryHandle = function (name, o) { return call("child", this.deskPath, name, "dir", !!(o && o.create)).then(function (r) { return new Handle("directory", r.path, r.name); }); };
	P.removeEntry = function (name) { return call("remove", this.deskPath, name); };
	P.values = function () { var me = this, l = null, i = 0; return { next: function () { return (l ? Promise.resolve() : call("list", me.deskPath).then(function (x) { l = x; })).then(function () { var x = l[i++]; if (!x) return { done: true, value: undefined }; return (x.dir ? me.getDirectoryHandle(x.name) : me.getFileHandle(x.name)).then(function (h) { return { done: false, value: h }; }); }); }, [Symbol.asyncIterator]: function () { return this; } }; };
	P.entries = function () { var v = this.values(); return { next: function () { return v.next().then(function (r) { return r.done ? r : { done: false, value: [r.value.name, r.value] }; }); }, [Symbol.asyncIterator]: function () { return this; } }; };
	P[Symbol.asyncIterator] = P.entries;
	function abort() { return new DOMException("The user aborted a request.", "AbortError"); }
	window.showOpenFilePicker = function (o) { return call("pickOpen", !!(o && o.multiple)).then(function (l) { if (!l || !l.length) throw abort(); return l.map(function (x) { return new Handle("file", x.path, x.name); }); }); };
	window.showSaveFilePicker = function (o) { return call("saveAs", (o && o.suggestedName) || "", near()).then(function (r) { if (!r) throw abort(); return new Handle("file", r.path, r.name); }); };
	window.showDirectoryPicker = function () { return call("pickDir").then(function (r) { if (!r) throw abort(); return new Handle("directory", r.path, r.name); }); };
	/* a handle read back from IndexedDB is a plain copy of its fields: give it its functions again */
	(function () {
		var d = Object.getOwnPropertyDescriptor(IDBRequest.prototype, "result");
		Object.defineProperty(IDBRequest.prototype, "result", { configurable: true, enumerable: true, get: function () { var v = d.get.call(this); function plain(x) { return x && typeof x === "object" && x.deskPath && x.kind && Object.getPrototypeOf(x) === Object.prototype; } if (plain(v)) Object.setPrototypeOf(v, P); else if (v && plain(v.h)) Object.setPrototypeOf(v.h, P); return v; } });
	})();
	window.close = function () { call("close"); };
	window.prompt = function (t, v) { return B.prompt(t == null ? "" : String(t), v == null ? "" : String(v)); };
	if (navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
		var gdm = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
		navigator.mediaDevices.getDisplayMedia = function (o) { return call("shareMode", o && o.preferCurrentTab ? "page" : "screen").catch(function () { }).then(function () { return gdm(o); }); };
	}
	/* ---------- light / dark: follows the computer, or View > Appearance ---------- */
	var mq = matchMedia("(prefers-color-scheme: dark)");
	function look() { document.documentElement.classList.toggle("dark", mq.matches); if (document.body) document.body.classList.toggle("dark-mode", mq.matches); }
	look(); mq.addEventListener("change", look); document.addEventListener("DOMContentLoaded", look);
	window.addEventListener("beforeprint", function () { document.documentElement.classList.remove("dark"); document.body.classList.remove("dark-mode"); }); window.addEventListener("afterprint", look);   // paper is white
	document.addEventListener("click", function (e) { if (e.target && e.target.id === "themeToggleBtn") call("look", "toggle"); });

	/* ---------- a new version is ready (update.js): a button in the top bar until it is installed, and a small card, never in the way of what is being typed ---------- */
	(function () {
		var c = null, txt, bar, go, later, b = null, news = null, doing = false;
		/* where the button goes, and what it stands in front of; an app without a bar here shows the card alone */
		var BARS = [["#xl .xl-top", ".xl-grow"], ["#nt-bar", "#nt-tools"], ["#dx .dx-top", ".dx-tabs"]];
		if (!B.onUpdate) return;
		var st = document.createElement("style");
		st.textContent = ".desk-upd{position:fixed;right:14px;bottom:14px;z-index:2147483600;width:min(340px,calc(100vw - 28px));box-sizing:border-box;padding:12px 14px;border-radius:12px;background:#fffbe6;border:1px solid #d9b84a;box-shadow:0 8px 28px rgba(0,0,0,.3);font:14px/1.4 system-ui,sans-serif;text-align:left}.desk-upd *{color:#2b2410!important;font-family:inherit}.desk-upd p{margin:4px 0 10px}.desk-upd i{display:block;height:4px;width:0;border-radius:2px;background:#a07a00;margin-bottom:8px}.desk-upd button{font:inherit;padding:6px 14px;border-radius:7px;border:1px solid #a07a00;background:#fff;cursor:pointer;margin-right:8px}.desk-upd button.is-go{background:#7d5f00;color:#fff!important;font-weight:700}.desk-upd button[hidden]{display:none}"
			+ "button.desk-upb.desk-upb.desk-upb{flex:none;margin:0 4px;padding:6px 12px;border-radius:8px;border:1px solid #b98f12!important;background:#ffd54a!important;color:#2b2410!important;font:700 13px/1.3 system-ui,sans-serif;white-space:nowrap;cursor:pointer;width:auto;height:auto}button.desk-upb.desk-upb.desk-upb:hover{background:#ffe07a!important}@media print{.desk-upd,.desk-upb{display:none!important}}";
		function button() {
			if (b && b.isConnected) { b.textContent = "\u2B06\uFE0E Update to " + news.v; return; }
			for (var i = 0; i < BARS.length; i++) {
				var t = document.querySelector(BARS[i][0]), n = t && t.querySelector(BARS[i][1]); if (!t) continue;
				b = document.createElement("button"); b.type = "button"; b.className = "desk-upb"; b.textContent = "\u2B06\uFE0E Update to " + news.v; b.title = news.name + " " + news.v + " is ready. You have " + news.now + ".";
				b.onclick = function () { if (c && !doing) { c.remove(); c = null; } else if (!c) card(); }; t.insertBefore(b, n && n.parentNode === t ? n : null); return;
			}
		}
		function place() {
			if (!c || !b || !b.isConnected) return; var r = b.getBoundingClientRect(); if (!r.width) return;
			c.style.bottom = "auto"; c.style.right = "auto"; c.style.top = r.bottom + 8 + "px"; c.style.left = Math.max(14, Math.min(r.left, innerWidth - c.offsetWidth - 14)) + "px";
		}
		function card() {
			var v = news; if (c) c.remove(); c = document.createElement("div"); c.setAttribute("role", "status"); c.className = "desk-upd";
			c.innerHTML = "<b></b><p></p><i></i><button type='button' class='is-go'>Update</button><button type='button'>Later</button>";
			c.querySelector("b").textContent = v.name + " " + v.v + " is ready"; txt = c.querySelector("p"); txt.textContent = v.what || "You have version " + v.now + "."; bar = c.querySelector("i"); go = c.querySelectorAll("button")[0]; later = c.querySelectorAll("button")[1];
			later.onclick = function () { call("update", "later"); c.remove(); c = null; };
			go.onclick = function () {
				go.hidden = true; doing = true; txt.textContent = "Downloading…";
				call("update", "get").then(function (r) { if (!r) throw new Error("The download did not start."); if (r.restart) { txt.textContent = v.name + " closes now and opens again" + (B.mac ? " with your files." : " when the installer is done."); return; } txt.textContent = r.mac ? "The new version is open in Finder. Close " + v.name + ", drag the new one onto Applications and choose Replace. Your files and settings stay." : "The installer is open. Follow it; your files and settings stay."; later.textContent = "Close"; }).catch(function (e) { go.hidden = false; go.textContent = "Try again"; txt.textContent = e.message || String(e); }).then(function () { doing = false; });
			};
			(document.body || document.documentElement).appendChild(c); place();
		}
		addEventListener("resize", place);
		function got(v) {
			if (!v) return; if (v.held) { if (!c) card(); txt.textContent = "The new version goes in when you close " + news.name + "."; go.hidden = false; go.textContent = "Restart now"; go.onclick = function () { call("update", "restart"); }; return; }
			if (v.progress != null) { if (c && doing) { txt.textContent = v.step || "Downloading… " + v.progress + "%"; bar.style.width = v.progress + "%"; } return; }
			news = v; if (!st.isConnected) document.head.appendChild(st); button(); if (v.card && !doing) card();
		}
		B.onUpdate(got); addEventListener("load", function () { call("update", "state").then(got, function () { }); });
	})();

	/* ---------- the app ---------- */
	var A = null, C = null, busy = Promise.resolve();
	function linkOf(d) { return d && d.__mcl && d.__mcl.p === "file" ? d.__mcl : null; }
	function pathOf(d) { var l = linkOf(d); return l && l.ref && l.ref.deskPath || (d && d.deskPath) || ""; }
	/* the folder a Save window opens in: this document's own. A document that lost its path (read again after another program changed it) is known
	   by its name; only one that never was a file gets the folder of the file opened last */
	var byName = {};
	function nameKey(d) { return String(d && d.name || "").toLowerCase(); }
	function near() { var d = A && A.doc(); return pathOf(d) || byName[nameKey(d)] || lastPath; }
	var lastPath = "";
	function api() { return window.__mesAttach || null; }   // hooks into cloud-files.js (build-www.py)

	function openPath(p) {
		var name = p.split(/[\\/]/).pop();
		return call("which", p).then(function (q) { return A.isOpen ? A.isOpen(q) : null; }).then(function (there) {
			if (there) return A.show(there);
			if (A.openPath) { lastPath = p; return A.openPath(p, name); }   // big files: never read as a whole
			return call("read", p).then(function (r) {
				lastPath = p; byName[r.name.toLowerCase()] = p; var h = new Handle("file", r.path, r.name), T = api();
				return Promise.resolve(A.open(r.bytes, r.name, h)).then(function (d) {
					if (!d || !T) return;
					var can = T.cfg.writeName ? T.cfg.writeName(r.name) : r.name;
					d.deskPath = p;
					if (can !== r.name) { if (A.toast) A.toast("Opened " + r.name + ". Saving will make " + can + ", because this kind of file can only be read here."); report(); return; }
					return T.rememberHandle(h).then(function (id) { h.__mclId = id; var l = { p: "file", ref: h, hid: id, name: r.name, ver: r.mtime + ":" + r.size, at: Date.now() }; T.setL(d, l); T.paint(); if (A.linked) A.linked(d, l); report(); });
				});
			});
		}).catch(function (e) { (A.toast || alert)("Could not open " + name + ": " + (e && e.message || e)); });
	}
	/* Save: into the file it came from, else ask where. The site's own code does both (and notices when another program changed the file) */
	function save() {
		if (A.save) return Promise.resolve(A.save(A.doc())).then(function (ok) { report(); return ok; });   // apps that make files instead of keeping documents
		var d = A.doc(), T = api(); if (!d || !T) return Promise.resolve(false);
		return Promise.resolve(A.beforeSave ? A.beforeSave(d) : true).then(function (go) {
			if (go === false) return false; if (go === "as") return saveAs();
			var l = T.L(d); if (!l) return saveAs();
			if (l.code === "conflict" || (l.remote && !T.cfg.merge)) return changedOutside(d, l);
			l.code = null; return T.save(d, { ask: true }).then(function (ok) { report(); if (!ok && l.code === "conflict") return changedOutside(d, l); if (ok && A.toast) A.toast("Saved " + l.name); else if (!ok) return trouble(l); return ok; });
		});
	}
	function changedOutside(d, l) {
		return call("ask", { type: "warning", message: l.name + " was changed by another program", detail: "Save over it with your version, or keep both by saving yours under another name?", buttons: ["Save Mine Over It", "Save As…", "Cancel"], def: 1, cancel: 2 }).then(function (n) {
			if (n === 2) return false; if (n === 1) { l.code = null; return saveAs(); }
			return api().P.file.head(l.ref).then(function (v) { l.ver = v; l.remote = null; l.code = null; return api().save(d, { ask: true }); }).then(function (ok) { closeDlg(); report(); return ok; });
		});
	}
	function trouble(l) {
		closeDlg();
		return call("ask", { type: "error", message: l.name + " was not saved", detail: (l.err || "Something went wrong.") + "\n\nYour changes are still open here.", buttons: ["Save As…", "Cancel"], cancel: 1 }).then(function (n) { return n === 0 ? saveAs() : false; });
	}
	/* a finished file (an export): asks where, beside the document it came from. Resolves to its name, or null when the person cancelled */
	function saveFile(blob, name) {
		return call("saveAs", name, near(), true).then(function (r) { if (!r) return null; if (BIG) return bigWritable(r.path).then(function (w) { return w.write(blob).then(w.close); }).then(function () { return r.name; }); return blob.arrayBuffer().then(function (b) { return call("write", r.path, new Uint8Array(b)); }).then(function () { return r.name; }); });
	}
	function closeDlg() { var g = document.getElementById("mcl-dlg"); if (g) g.hidden = true; }
	function saveAs() {
		var d = A.doc(), T = api(); if (!d || !T) return Promise.resolve(false);
		var old = T.L(d);
		return Promise.resolve(A.saveAs ? A.saveAs(d) : T.pickSave()).then(function () { var l = T.L(d = A.doc()), ok = !!l && l !== old; if (ok) { d.deskPath = l.ref.deskPath; byName[nameKey(d)] = d.deskPath; call("opened", d.deskPath).catch(function () { }); if (A.linked) A.linked(d, l); } report(); return ok; });
	}
	function dirty(d) { return !!d && (A.dirty ? A.dirty(d) : api() ? !!api().cfg.dirty(d) : false); }
	function all() { return A.docs ? A.docs() : A.doc() ? [A.doc()] : []; }
	function saveAll() {
		var list = all().filter(dirty), i = 0; if (A.saveAll) return Promise.resolve(list.length ? A.saveAll(list) : true);
		return (function step() { if (i >= list.length) return true; var d = list[i++]; return Promise.resolve(A.show ? A.show(d) : null).then(save).then(function (ok) { return ok ? step() : false; }); })();
	}
	/* closing one tab: the same three answers as closing a window */
	function closeTab(d) {
		d = d || A.doc(); if (!d) return Promise.resolve(true);
		return (dirty(d) ? Promise.resolve(A.show(d)).then(function () { return call("ask", { type: "warning", message: "Save the changes to “" + (A.nameOf ? A.nameOf(d) : d.name) + "”?", detail: "Your changes are lost if you don't save them.", buttons: ["Save", "Cancel", "Don't Save"], def: 0, cancel: 1 }); }) : Promise.resolve(2)).then(function (n) {
			return n === 1 ? false : n === 2 ? true : save();
		}).then(function (ok) { if (!ok) return false; return Promise.resolve(A.close(d)).then(function () { report(); return true; }); });
	}
	function step(n) { var l = all(), i = l.indexOf(A.doc()); if (l.length > 1) return A.show(l[(i + n + l.length) % l.length]); }
	/* Printing a layout of its own (A.paper() gives a whole page as text): it goes into a box that only the printer sees (#desk-paper, base CSS) */
	function ready(on) {
		var old = document.getElementById("desk-paper"), css = document.getElementById("desk-page"); if (old) old.remove(); if (css) css.remove(); document.body.classList.remove("desk-paper");
		if (A.paperDom) return Promise.resolve(A.paperDom(on));   // the app puts its own copy into the page
		var html = on && A.paper ? A.paper() : ""; if (!html) return Promise.resolve();
		var box = document.createElement("div"), st = document.createElement("style"), page = /@page\s*{[^}]*}/.exec(html); box.id = "desk-paper"; st.id = "desk-page"; st.textContent = page ? page[0] : "";
		box.attachShadow({ mode: "open" }).innerHTML = html.replace(/<!doctype[^>]*>|<\/?(html|head|body)>|<meta[^>]*>|<title>[\s\S]*?<\/title>/gi, "").replace(/(@page\s*{[^}]*})\s*(html,\s*body|body)\s*{/, "$1:host{color:#000;"); document.head.appendChild(st); document.body.appendChild(box); document.body.classList.add("desk-paper");
		return Promise.all([].map.call(box.shadowRoot.querySelectorAll("img"), function (i) { return i.decode().catch(function () { }); })).then(function () { });
	}
	var last = "";
	function report() {
		if (!A) return; var d = A.doc(), docs = all();
		var s = { name: d ? (A.nameOf ? A.nameOf(d) : d.name) || "" : "", path: pathOf(d), dirty: dirty(d), empty: A.empty ? !!A.empty() : !d, blank: !!(A.blank && A.blank()), unsaved: docs.filter(dirty).map(function (x) { return x.name; }), paths: docs.map(pathOf).filter(Boolean), can: A.can ? A.can(d) : {} }, k = JSON.stringify(s);
		if (k !== last) { last = k; B.state(s); } return s;
	}
	function typing() { var a = document.activeElement; return !!a && (/^(INPUT|TEXTAREA)$/.test(a.tagName) || a.isContentEditable); }
	function editDo(c) { document.execCommand(c); }
	function other(name, app) { (A.toast || alert)(name + " opens in " + app + "."); }
	/* the picture editor (main_js/photo-prep.js) lies over the page: Undo and Redo are for the picture, and what changes the page behind waits */
	var BEHIND = /^(new-page|ins-|bold$|italic$|underline$|link$|lists$|find$|search-all$|select-all$|versions$|trash$|contents$)/;
	function cmdOf(c) {
		var P = window.MESPhotoPrep, ed = P && P.current && P.current(); if (!ed) return CMD[c];
		if (c === "undo" || c === "redo") return function () { ed.step(c === "undo"); };
		return BEHIND.test(c) ? function () { if (A.toast) A.toast("Finish the picture first: Use this picture, or Cancel."); } : CMD[c];
	}
	var CMD = { "save": save, "save-as": saveAs, "undo": function () { editDo("undo"); }, "redo": function () { editDo("redo"); }, "close-tab": function () { return closeTab(); }, "next-tab": function () { return step(1); }, "prev-tab": function () { return step(-1); }, "print": function () { return ready(true).then(function () { window.print(); }).then(function () { return ready(false); }); }, "pdf": function () { var d = A.doc(), back = function (n) { window.dispatchEvent(new Event("afterprint")); return ready(false).then(function () { return n; }); }; return ready(true).then(function () { window.dispatchEvent(new Event("beforeprint")); return call("pdf", d && (A.nameOf ? A.nameOf(d) : d.name)); }).then(back, function (e) { back(); throw e; }).then(function (n) { if (n && A.toast) A.toast("Saved " + n); }); } };

	window.MESDesk = {
		samePath: samePath, near: near,
		mac: B.mac, bridge: B, has: function (c) { return !!CMD[c]; }, run: function (c) { return Promise.resolve(cmdOf(c) && cmdOf(c)()); }, call: call, Handle: Handle, bigFile: bigFile, pathOf: function (f) { return B.pathOf(f); }, typing: typing, report: report, closeTab: closeTab, saveFile: saveFile, image: function (u) { return call("image", u).then(function (x) { return new Response(new Blob([x.bytes], { type: x.type }), { headers: { "Content-Type": x.type } }); }); }, other: other, save: save, saveAs: saveAs, openDialog: function () { return call("open"); },
		/* files dropped on the window: opened like a double-click when they are real files of a kind this app opens */
		drop: function (files) {
			var l = [].slice.call(files || []).map(function (f) { return B.pathOf(f); }).filter(Boolean); if (!l.length || !C) return false;
			var mine = l.filter(function (p) { var e = (/\.([a-z0-9]+)$/i.exec(p) || ["", ""])[1].toLowerCase(); return C.types.some(function (t) { return t.exts.indexOf(e) >= 0; }) || (C.anyFile && (C.never || []).indexOf(e) < 0); });
			if (mine.length !== l.length) return false;
			mine.forEach(function (p) { busy = busy.then(function () { return call("grant", p); }).then(function () { return call("openPath", p); }).catch(function () { }); }); return true;
		},
		app: function (a) {
			A = a; C = window.MESDeskApp || { types: [] }; Object.keys(a.cmd || {}).forEach(function (k) { CMD[k] = a.cmd[k]; });
			(a.openButtons || []).forEach(function (q) { [].forEach.call(document.querySelectorAll(q), function (b) { b.addEventListener("click", function (e) { e.stopImmediatePropagation(); e.preventDefault(); call("open"); }, true); }); });
			B.onOpen(function (list) { list.forEach(function (p) { busy = busy.then(function () { return openPath(p); }).then(report, report); }); });
			B.onCommand(function (c) { var f = cmdOf(c); if (f) Promise.resolve(f()).then(function () { setTimeout(report, 50); }, function (e) { if (A.toast) A.toast(String(e && e.message || e)); }); });
			B.onAsk(function (what, answer) {
				var p = what === "save-all" ? saveAll().then(function (ok) { return { ok: !!ok }; }) : what === "discard" ? Promise.resolve(A.discard ? A.discard(all().filter(dirty)) : null).then(function () { return {}; }) : what === "before-close" ? Promise.resolve(A.beforeClose ? A.beforeClose() : null).then(function (x) { return x === false ? { stay: true } : report(); }) : Promise.resolve(report());
				p.then(answer, function () { answer(null); });
			});
			/* keys that belong to the menu: the page must not also act on them (the menu still gets the key when the page leaves it alone) */
			var own = new RegExp("^[" + (a.menuKeys || "sopwn") + "]$", "i");
			window.addEventListener("keydown", function (e) { if ((B.mac ? e.metaKey && !e.ctrlKey : e.ctrlKey) && !e.altKey && own.test(e.key)) e.stopImmediatePropagation(); }, true);
			setInterval(report, 700); ["input", "click", "keyup"].forEach(function (t) { document.addEventListener(t, function () { clearTimeout(report.t); report.t = setTimeout(report, 60); }, true); });
			return Promise.resolve(a.start ? a.start() : null).then(function () { report(); return call("ready"); });
		}
	};
})();
