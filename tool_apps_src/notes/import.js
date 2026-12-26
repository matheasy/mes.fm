/* MES Notes: bringing notes in and keeping them saved (window.NTImport(api)).
 *  - backup file .mesnotes = a stored zip: notes.json (MESNotes.backup) + blobs/<key> for every picture / video
 *  - cloud: MESCloud.attach (one file "MES Notes.mesnotes" in MES Apps/Notes), merged with MESNotes.merge on open
 *  - OneNote: Microsoft Graph with the same Entra app as cloud-files.js (scope Notes.Read), signed in through the /copy-text relay pop-up;
 *    pages come as multipart HTML + InkML (includeInkML=true) and become text / picture / link boxes + strokes
 *  - files: .docx (mammoth), PDF (pdf.js: each page a picture to write on), pictures, text / Markdown / HTML */
(function () {
	"use strict";
	window.NTImport = function (api) {
		var $ = api.$, N = api.N, esc = api.esc, I = window.MESImg;
		var PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/", MAMMOTH = "https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.13.0/mammoth.browser.min.js";
		function script(src) { return new Promise(function (res, rej) { var s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = function () { rej(new Error("Could not load " + src.split("/").pop())); }; document.head.appendChild(s); }); }
		function stat(t) { $("nt-impstat").textContent = t; }

		/* ---------- backup zip ---------- */
		var warnedLinks = 0;
		function makeBackup() {
			return (api.localizeAll ? api.localizeAll().catch(function () { return 0; }) : Promise.resolve(0)).then(function (fails) {
				if (fails && fails !== warnedLinks) { warnedLinks = fails; api.toast(fails + (fails > 1 ? " pictures are" : " picture is") + " only a link to another website (it could not be copied in), so on other computers it shows only if that site lets it."); }
				return api.flushAll();
			}).then(api.pagesAll).then(function (pages) {
				var L = api.lib(), keys = N.blobKeys(pages);
				Object.keys(pages).forEach(function (k) { pages[k].ink.forEach(function (s) { delete s._b; }); });
				/* what the file will hold, taken now: a change made while it is being written still counts as unsaved */
				var bk = N.backup(L, pages); keys = N.blobKeys(bk.pages); made = { sig: N.sig(L), us: {} }; Object.keys(bk.pages).forEach(function (k) { made.us[k] = bk.pages[k].u; });
				var files = [{ name: "notes.json", data: new TextEncoder().encode(JSON.stringify(bk)) }];
				return keys.reduce(function (pr, k) { return pr.then(function () { return api.blobGet(k).then(function (b) { if (!b) return; if (b.size > 80 * 1048576) { api.toast("A video over 80 MB is kept only in this browser (too big for the notes file)."); return; } return b.arrayBuffer().then(function (ab) { files.push({ name: "blobs/" + k + "|" + (b.type || "application/octet-stream").replace(/[^\w.+\/-]/g, ""), data: new Uint8Array(ab) }); }); }); }); }, Promise.resolve()).then(function () { return api.history ? api.history.forFile() : []; }).then(function (v) { return I.zipStore(files.concat(v)); });
			});
		}
		var made = null;
		function readBackup(u8, want) {
			var ents = I.zipRead(u8); if (!ents) throw new Error("This is not a MES Notes file.");
			var main = ents.filter(function (e) { return e.name === "notes.json"; })[0]; if (!main) throw new Error("This is not a MES Notes file.");
			var o = N.readBackup(new TextDecoder().decode(main.data), want), blobs = [], ver = {}, vi = null;
			ents.forEach(function (e) {
				var m = /^blobs\/([\w-]+)\|(.*)$/.exec(e.name); if (m) { blobs.push({ key: m[1], type: m[2], data: e.data }); return; }
				m = /^ver\/([\w-]+)$/.exec(e.name); if (m) ver[m[1]] = e.data; else if (e.name === "versions.json") { try { vi = JSON.parse(new TextDecoder().decode(e.data)); } catch (x) { /* the notes are fine without them */ } }
			});
			o.blobs = blobs; o.versions = vi; o.verData = ver; return o;
		}
		/* the notes of a file join the ones here (nothing here is written over): the library with N.mergeInto, each page's newer copy wins. A page
		   changed both here and there since the last look (syncU) keeps its older copy as a version. sync = the linked file itself. */
		var syncU = null, uT = 0;
		function getSync() { return syncU ? Promise.resolve(syncU) : api.kvGet("cloudsync").then(function (x) { return (syncU = x || {}); }, function () { return (syncU = {}); }); }
		function setSync(us) { syncU = us; clearTimeout(uT); uT = setTimeout(function () { api.kvPut("cloudsync", syncU).catch(function () { }); }, 300); }
		function mergeIn(u8, label, sync) {
			var both = [], n = 0, o, had = {}; api.lib().books.forEach(function (b) { had[b.id] = 1; });
			return api.flushAll().then(getSync).then(function (su) {
				var here = {}; api.lib().pages.concat(api.lib().trash).forEach(function (p) { here[p.id] = p.u; });
				o = readBackup(u8, function (id, u) { return !(sync && su[id] === u && here[id] != null); });
				return api.blobKeys();
			}).then(function (have) {
				var h = {}; have.forEach(function (k) { h[k] = 1; });
				return o.blobs.filter(function (b) { return !h[b.key]; }).reduce(function (pr, b) { return pr.then(function () { return api.blobPut(b.key, new Blob([b.data], { type: b.type })); }); }, Promise.resolve());
			}).then(function () {
				var ch = N.mergeInto(api.lib(), o.lib), want = N.wanted(api.lib());
				return Object.keys(o.pages).filter(function (k) { return want[k]; }).reduce(function (pr, k) {
					return pr.then(function () { return api.pageGet(k); }).then(function (mine) {
						var t = o.pages[k], su = sync ? syncU[k] : undefined;
						if (mine && mine.u === t.u) return;
						var clash = mine && (!sync || su == null || (mine.u !== su && t.u !== su)), lose = mine && (t.u > mine.u ? mine : t);
						if (clash && su != null) both.push(k);
						return (clash && api.history ? api.history.take(Object.assign({}, lose, { id: k })) : Promise.resolve()).then(function () {
							if (mine && t.u <= mine.u) return; n++;
							return api.pagePut(t).then(function () { api.tell({ t: "page", id: k }); if (api.page() && api.page().id === k) return api.pullPage(); });
						});
					});
				}, Promise.resolve()).then(function () {
					if (sync) setSync(o.us);
					if (o.versions && api.history) api.history.addFile(o.versions, function (k) { return o.verData[k]; });
					if (ch) { api.touchLibQuiet(); api.repaintLib(); }
					/* a file that was opened: its notebook is shown (the new one; else the one with its latest page) */
					if (label) {
						var bs = api.lib().books.filter(function (b) { return N.find(o.lib.books, b.id); }), nw = bs.filter(function (b) { return !had[b.id]; })[0];
						if (!nw && !bs.some(function (b) { return b.id === api.cur.book; })) { var lp = o.lib.pages.slice().sort(function (a, b) { return b.u - a.u; })[0], ls = lp && N.find(api.lib().secs, lp.sec); nw = ls && N.find(api.lib().books, ls.book) || bs[0]; }
						if (nw) api.openBook(nw.id);
						api.toast(label);
					}
					else if (both.length) { var m = N.find(api.lib().pages, both[0]); api.toast("“" + N.untitled(m) + "” was changed in two places. The newer one is shown; the other is in 🕘 Versions."); }
					return o;
				});
			});
		}
		api.downloadBackup = function () { makeBackup().then(function (u8) { var d = new Date(), p = function (x) { return (x < 10 ? "0" : "") + x; }; api.download(new Blob([u8], { type: "application/zip" }), "MES Notes " + d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + ".mesnotes"); }).catch(function (e) { api.toast("Could not make the file: " + (e.message || e)); }); };

		/* ---------- cloud ---------- */
		var cdoc = { name: "MES Notes.mesnotes" }, cloudSig = null, CKEY = "mes-notes:cloud";
		var cloud = window.MESCloud ? window.MESCloud.attach({
			app: "notes", folder: "MES Apps/Notes", what: "notes file", title: "MES Notes", defExt: "mesnotes", btnClass: "tu-btn tu-btn--ghost", mount: $("nt-cloudrow"), statusBefore: $("nt-filebtn"),
			toast: function (t) { api.toast(t); },
			exts: [".mesnotes"], accept: [{ description: "MES Notes", accept: { "application/zip": [".mesnotes"] } }],
			doc: function () { return cdoc; }, name: function (d) { return d.name || "MES Notes.mesnotes"; },
			bytes: function () { return makeBackup(); },
			open: function (u8, name) { cdoc = { name: name }; cloudSig = null; setTimeout(function () { mergeIn(u8, "Opened " + name + ".", true).then(function (o) { cloudSig = N.sig(o.lib); keep(); if (cloud) { cloud.refresh(); if (api.cloudDirty()) cloud.changed(cdoc); } if (api.paintState) api.paintState(); }).catch(function (e) { api.toast(e.message || String(e)); }); }, 0); return cdoc; },
			/* the file was changed by another browser or computer: its notes join these (no "which one do you keep?"), then the result is saved */
			merge: function (u8) { return mergeIn(u8, "", true).then(function (o) { cloudSig = N.sig(o.lib); keep(); if (api.paintState) api.paintState(); }); },
			busy: function () { return api.busy(); },
			dirty: function () { return cloudSig !== N.sig(api.lib()); },
			markDirty: function () { cloudSig = null; },
			saved: function (d, name) { d.name = name; cloudSig = made ? made.sig : N.sig(api.lib()); if (made) setSync(made.us); keep(); var l = cloud && cloud.link(d); if (l) api.tell({ t: "cloud", p: l.p, name: l.name, ref: l.p === "file" ? "" : l.ref, ver: l.ver, sig: cloudSig, us: syncU }); if (api.paintState) api.paintState(); setTimeout(daily, 1500); }
		}) : null;
		function keep() { var l = cloud && cloud.link(cdoc); try { if (l) localStorage.setItem(CKEY, JSON.stringify({ p: l.p, ref: l.ref, name: l.name, ver: l.ver, hid: l.hid || cdoc.__mclId, dir: l.dir, sig: cloudSig })); } catch (e) { /* ignore */ } }
		api.cloud = cloud; api.cloudDoc = function () { return cdoc; }; api.cloudDirty = function () { return cloudSig !== N.sig(api.lib()); };
		(function relink() {
			var k = null; try { k = JSON.parse(localStorage.getItem(CKEY) || "null"); } catch (e) { /* ignore */ }
			if (!k || !cloud) return;
			function put(ref) { cdoc = { name: k.name, __mcl: { p: k.p, ref: ref, name: k.name, ver: k.ver, at: Date.now(), hid: k.hid || undefined, dir: k.dir } }; cloudSig = k.sig || N.sig(api.lib()); cloud.refresh(); if (api.paintState) api.paintState(); setTimeout(function () { cloud.check(cdoc); if (api.cloudDirty()) cloud.changed(cdoc); }, 800); }
			/* another tab saved the same file: nothing left to do here */
			api.cloudSaved = function (m) { var l = cloud.link(cdoc); if (!l || l.p !== m.p || l.name !== m.name || (m.ref && m.ref !== l.ref)) return; l.ver = m.ver; l.remote = null; l.at = Date.now(); cloudSig = m.sig; if (m.us) syncU = m.us; cloud.refresh(); if (api.paintState) api.paintState(); };
			/* notes that came from another tab: that tab saves them; look again later in case it was closed first */
			var fT = 0; api.foreign = function () { cloud.refresh(); clearTimeout(fT); fT = setTimeout(function () { if (cloud.linked(cdoc) && api.cloudDirty()) cloud.changed(cdoc); }, 15000); };
			if (k.p !== "file") return put(k.ref);
			if (!k.hid || !window.indexedDB) return;
			var rq = indexedDB.open("mes-cloud", 1); rq.onupgradeneeded = function () { rq.result.createObjectStore("h"); };
			rq.onsuccess = function () { try { var g = rq.result.transaction("h").objectStore("h").get(k.hid); g.onsuccess = function () { if (g.result) { g.result.__mclId = k.hid; put(g.result); } }; } catch (e) { /* ignore */ } };
		})();
		if (!cloud) $("nt-cloudrow").innerHTML = '<p class="tu-note">The cloud script did not load. Reload the page to try again.</p>';
		var cT = 0; api.onChange(function () { if (!cloud || !cloud.linked(cdoc)) return; clearTimeout(cT); cT = setTimeout(function () { cloud.changed(cdoc); }, 2500); });

		/* ---------- a folder with a copy for each day of the week ---------- */
		/* "MES Notes backups" in a folder the person picks, or "Backups" beside the notes file in the cloud account: MES Notes Monday.mesnotes ...
		   Sunday, so at most seven files, each written over a week later (only ever these names, in that folder). One copy a day, after a save. */
		var DKEY = "mes-notes:daily", dBusy = false;
		function dget() { try { return JSON.parse(localStorage.getItem(DKEY) || "null") || {}; } catch (e) { return {}; } }
		function dset(o) { try { localStorage.setItem(DKEY, JSON.stringify(o)); } catch (e) { /* ignore */ } dpaint(o); }
		function dpaint(o) { var b = $("nt-dailybtn"); if (b) b.textContent = o.mode ? "📁 Daily backups: on, in " + (o.where || "your folder") + (o.need ? " (click to allow again)" : "") : "📁 Keep a backup folder (one copy for each day)"; }
		function dname(d) { return "MES Notes " + ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d.getDay()] + ".mesnotes"; }
		function daily(force) {
			var o = dget(), d = new Date(), day = d.toDateString(); if (!o.mode || dBusy || (!force && (o.day === day || o.need))) return Promise.resolve();
			dBusy = true; var nm = dname(d), job;
			if (o.mode === "dir") job = api.kvGet("dailydir").then(function (h) {
				if (!h) throw new Error("Pick the backup folder again.");
				return h.queryPermission({ mode: "readwrite" }).then(function (p) { if (p !== "granted") { o.need = 1; dset(o); return null; }
					return makeBackup().then(function (u8) { return h.getDirectoryHandle("MES Notes backups", { create: true }).then(function (b) { return b.getFileHandle(nm, { create: true }); }).then(function (f) { return f.createWritable(); }).then(function (w) { return w.write(u8).then(function () { return w.close(); }); }); }).then(function () { return 1; }); });
			});
			else { var l = cloud && cloud.link(cdoc); if (!l || l.p !== o.mode) { dBusy = false; return Promise.resolve(); }
				var P = cloud.providers[l.p], dir = (l.dir || "") + "/Backups"; job = makeBackup().then(function (u8) { return P.list(dir).then(function (a) { var x = a.filter(function (f) { return f.name === nm; })[0]; return P.write(x ? x.ref : null, nm, u8, x ? x.ver : null, false, dir); }); }).then(function () { return 1; }); }
			return job.then(function (ok) { dBusy = false; if (ok) { o.day = day; o.need = 0; dset(o); if (force) api.toast("Backup saved: " + nm + ". A new one is made each day you change your notes."); } }).catch(function (e) { dBusy = false; api.toast("The daily backup was not saved: " + (e.message || e)); });
		}
		api.dailyFolder = function () {
			var o = dget(), l = cloud && cloud.link(cdoc);
			if (o.need && o.mode === "dir") { api.kvGet("dailydir").then(function (h) { return h.requestPermission({ mode: "readwrite" }); }).then(function (p) { if (p === "granted") { o.need = 0; dset(o); daily(true); } }).catch(function (e) { api.toast(e.message || e); }); return; }
			if (o.mode) { api.ask({ confirm: true, title: "Stop the daily backups?", text: "The copies already made stay where they are.", ok: "Stop them" }).then(function (y) { if (y) dset({}); }); return; }
			if (l && l.p !== "file") { dset({ mode: l.p, where: cloud.providers[l.p].name + " › Backups" }); daily(true); return; }
			if (!window.showDirectoryPicker) { api.toast("This browser can't write into a folder (Brave: turn on brave://flags/#file-system-access-api). With your notes in OneDrive, Dropbox or Google Drive the backups go there."); return; }
			window.showDirectoryPicker({ id: "mes-notes-backup", mode: "readwrite", startIn: "documents" }).then(function (h) { return api.kvPut("dailydir", h).then(function () { dset({ mode: "dir", where: h.name + " › MES Notes backups" }); return daily(true); }); }).catch(function (e) { if (e && e.name !== "AbortError") api.toast(e.message || String(e)); });
		};
		dpaint(dget()); var dT = 0; api.onChange(function () { clearTimeout(dT); dT = setTimeout(daily, 60000); });

		/* ---------- files ---------- */
		var fany = $("nt-fany");
		fany.onchange = function () { var only = fany.dataset.only; fany.dataset.only = ""; var fs = Array.prototype.slice.call(fany.files); fany.value = ""; importFiles(fs, only); };
		$("nt-imppick").onclick = function () { fany.click(); };
		var drop = $("nt-impdrop");
		drop.addEventListener("dragover", function (e) { e.preventDefault(); drop.classList.add("is-over"); });
		drop.addEventListener("dragleave", function () { drop.classList.remove("is-over"); });
		drop.addEventListener("drop", function (e) { e.preventDefault(); e.stopPropagation(); drop.classList.remove("is-over"); importFiles(Array.prototype.slice.call(e.dataTransfer.files || [])); });
		window.NTImportFiles = importFiles;
		function base(n) { return String(n || "").replace(/\.[^.]+$/, ""); }
		function importFiles(fs, only) {
			if (!fs.length) return;
			stat("Reading " + fs.length + " file" + (fs.length > 1 ? "s" : "") + "…");
			fs.reduce(function (pr, f) {
				return pr.then(function () {
					var n = f.name.toLowerCase();
					if (/\.mesnotes$/.test(n) || only === "mesnotes") return f.arrayBuffer().then(function (ab) { return mergeIn(new Uint8Array(ab), "Added the notes from " + f.name + "."); });
					if (/\.one(pkg)?$/.test(n)) { api.toast("OneNote's .one files can't be read in a browser: use “Sign in with Microsoft”, or export from OneNote as Word or PDF."); return; }
					if (/\.docx$/.test(n)) return docx(f);
					if (/\.pdf$/.test(n) || f.type === "application/pdf") return api.newPage(base(f.name)).then(function () { return api.pdfToPage(f, api.page(), { x: 48, y: 110 }); });
					if (/^image\//.test(f.type)) return api.newPage(base(f.name)).then(function () { return imgPage([f]); });
					if (/\.(txt|md|markdown|html?)$/.test(n) || /^text\//.test(f.type)) return f.text().then(function (t) { return api.newPage(base(f.name)).then(function () { var html = /\.html?$/.test(n) ? api.sanitize(t.replace(/^[\s\S]*<body[^>]*>|<\/body>[\s\S]*$/gi, "")) : mdish(t); api.addBlock({ t: "text", x: 48, y: 110, w: 720, html: html }); }); });
					api.toast("Skipped " + f.name + " (not a type MES Notes reads).");
				}).catch(function (e) { api.toast(f.name + ": " + (e.message || e)); });
			}, Promise.resolve()).then(function () { stat("Done."); });
		}
		function mdish(t) {
			return esc(t).split(/\n/).map(function (l) {
				var h = /^(#{1,3})\s+(.*)$/.exec(l); if (h) return "<h" + h[1].length + ">" + h[2] + "</h" + h[1].length + ">";
				return (l.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\*([^*]+)\*/g, "<i>$1</i>").replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>') || "<br>") ;
			}).join("<br>");
		}
		function imgPage(files) { var y = 110; return files.reduce(function (pr, f) { return pr.then(function () { return Promise.all([api.addBlob(f), api.imgSize(f)]).then(function (r) { var w = Math.min(r[1].w, 900), h = Math.round(w * r[1].h / r[1].w); api.addBlock({ t: "img", key: r[0], name: f.name, x: 48, y: y, w: w, h: h }); y += h + 20; }); }); }, Promise.resolve()); }
		function docx(f) {
			return (window.mammoth ? Promise.resolve() : script(MAMMOTH)).then(function () { return f.arrayBuffer(); }).then(function (ab) { return window.mammoth.convertToHtml({ arrayBuffer: ab }); }).then(function (r) {
				return api.newPage(base(f.name)).then(function () { api.addBlock({ t: "text", x: 48, y: 110, w: 760, html: api.sanitize(r.value) }); });
			});
		}
		/* PDF pages as pictures, one under the other, to write on (OneNote's "printout") */
		api.pdfToPage = function (f, page, at) {
			if (!page) return Promise.resolve();
			api.toast("Reading the PDF…");
			return (window.pdfjsLib ? Promise.resolve() : script(PDFJS + "pdf.min.js")).then(function () {
				window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.js";
				return f.arrayBuffer();
			}).then(function (ab) { return window.pdfjsLib.getDocument({ data: ab }).promise; }).then(function (doc) {
				var n = Math.min(doc.numPages, 200), y = at.y, x = at.x || 48;
				if (doc.numPages > 200) api.toast("Only the first 200 pages were added.");
				var i = 1;
				function one() {
					if (i > n) return Promise.resolve();
					return doc.getPage(i).then(function (pgx) {
						var vp1 = pgx.getViewport({ scale: 1 }), k = Math.min(2.2, 1800 / vp1.width), vp = pgx.getViewport({ scale: k }), c = document.createElement("canvas"); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
						var cx = c.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, c.width, c.height);
						return pgx.render({ canvasContext: cx, viewport: vp }).promise.then(function () { return new Promise(function (res) { c.toBlob(res, "image/jpeg", 0.88); }); }).then(function (b) {
							return api.addBlob(b).then(function (key) { var w = Math.round(vp1.width * 96 / 72), h = Math.round(vp1.height * 96 / 72); api.addBlock({ t: "img", key: key, name: f.name + " p" + i, x: x, y: y, w: w, h: h }); y += h + 20; i++; return one(); });
						});
					});
				}
				return one().then(function () { api.toast("Added " + n + " PDF page" + (n > 1 ? "s" : "") + ": write on them with a pen."); });
			}).catch(function (e) { api.toast("Could not read the PDF: " + (e.message || e)); });
		};

		/* ---------- OneNote (Microsoft Graph) ---------- */
		var MS = "https://login.microsoftonline.com/common/oauth2/v2.0/", CID = "294df2de-6d61-4c56-a0c1-c79cd09a2e8e", RELAY = "https://mes.fm/copy-text", SCOPE = "Notes.Read offline_access", G = "https://graph.microsoft.com/v1.0/me/onenote/", TOK = "mes-notes:ms";
		var mock = /[?&]onenotemock=1\b/.test(location.search);
		function ls(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }
		function b64url(buf) { return btoa(String.fromCharCode.apply(null, new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
		function rnd(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return b64url(a); }
		function form(o) { return Object.keys(o).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(o[k]); }).join("&"); }
		function tokenCall(body) { return fetch(MS + "token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form(body) }).then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.access_token) throw new Error(j.error_description || j.error || "Microsoft sign-in failed"); return j; }); }); }
		function saveTok(j) { var t = { a: j.access_token, r: j.refresh_token || (ls(TOK) || {}).r, e: Date.now() + (j.expires_in || 3600) * 1000 - 60000 }; ls(TOK, t); return t; }
		function signIn() {
			var w = window.open("", "mesms", "width=520,height=700");
			if (!w) return Promise.reject(new Error("The sign-in window was blocked. Allow pop-ups for mes.fm and try again."));
			try { w.document.body.innerHTML = '<p style="font:16px system-ui;padding:2em">Opening Microsoft…</p>'; } catch (e) { /* ignore */ }
			var verifier = rnd(48), state = rnd(16);
			return crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)).then(function (h) {
				ls("mes-cloud:oauth:" + state, { p: "onenote", t: Date.now() });
				w.location.href = MS + "authorize?" + form({ client_id: CID, response_type: "code", redirect_uri: RELAY, response_mode: "query", scope: SCOPE, code_challenge: b64url(h), code_challenge_method: "S256", state: state, prompt: "select_account" });
				return new Promise(function (res, rej) {
					var t0 = Date.now(), timer = setInterval(look, 600);
					function look() {
						var got = ls("mes-cloud:code:" + state);
						if (got) { clearInterval(timer); ls("mes-cloud:code:" + state, null); ls("mes-cloud:oauth:" + state, null); if (got.error || !got.code) return rej(new Error(got.desc || got.error || "Sign-in was cancelled")); return res(got.code); }
						if (Date.now() - t0 > 300000 || (w.closed && Date.now() - t0 > 3000 && !ls("mes-cloud:code:" + state))) { clearInterval(timer); ls("mes-cloud:oauth:" + state, null); rej(new Error(w.closed ? "The sign-in window was closed." : "The sign-in took too long.")); }
					}
				});
			}).then(function (code) { return tokenCall({ client_id: CID, grant_type: "authorization_code", code: code, redirect_uri: RELAY, code_verifier: verifier, scope: SCOPE }); }).then(saveTok);
		}
		function token() {
			var t = ls(TOK); if (!t) return Promise.reject(new Error("signin"));
			if (t.e > Date.now()) return Promise.resolve(t.a);
			if (!t.r) return Promise.reject(new Error("signin"));
			return tokenCall({ client_id: CID, grant_type: "refresh_token", refresh_token: t.r, scope: SCOPE }).then(function (j) { return saveTok(j).a; }).catch(function () { ls(TOK, null); throw new Error("signin"); });
		}
		function graph(url, raw, tries) {
			if (mock) return mockGraph(url, raw);
			return token().then(function (a) { return fetch(/^https:/.test(url) ? url : G + url, { headers: { Authorization: "Bearer " + a } }); }).then(function (r) {
				if (r.status === 429 && (tries || 0) < 4) { var w = (+r.headers.get("Retry-After") || 5) * 1000; stat("Microsoft asks us to slow down: waiting " + Math.round(w / 1000) + " s…"); return new Promise(function (res) { setTimeout(res, w); }).then(function () { return graph(url, raw, (tries || 0) + 1); }); }
				if (r.status === 401) { ls(TOK, null); throw new Error("signin"); }
				if (!r.ok) return r.text().then(function (t) { var m = ""; try { m = JSON.parse(t).error.message; } catch (e) { m = t.slice(0, 160); } throw new Error("Microsoft said: " + (m || r.status)); });
				return raw ? r : r.json();
			});
		}
		function all(url) { var out = []; function next(u) { return graph(u).then(function (j) { out = out.concat(j.value || []); return j["@odata.nextLink"] ? next(j["@odata.nextLink"]) : out; }); } return next(url); }
		function paintMs() {
			var signed = !!ls(TOK) || mock;
			$("nt-msrow").innerHTML = signed ? '<button type="button" class="tu-btn tu-btn--primary" id="nt-mslist">Show my OneNote notebooks</button> <button type="button" class="tu-btn tu-btn--ghost" id="nt-msout">Sign out</button>' : '<button type="button" class="tu-btn tu-btn--primary" id="nt-mssign">Sign in with Microsoft</button>';
			if ($("nt-mssign")) $("nt-mssign").onclick = function () { stat("Waiting for Microsoft…"); signIn().then(function () { paintMs(); listBooks(); }).catch(function (e) { stat(e.message); }); };
			if ($("nt-mslist")) $("nt-mslist").onclick = listBooks;
			if ($("nt-msout")) $("nt-msout").onclick = function () { ls(TOK, null); $("nt-onlist").innerHTML = ""; paintMs(); stat("Signed out."); };
		}
		paintMs();
		var secsFound = [];
		function listBooks() {
			stat("Reading your notebooks…");
			all("sections?$select=id,displayName,lastModifiedDateTime&$expand=parentNotebook($select=id,displayName)&$top=100").then(function (secs) {
				secsFound = secs; var byBook = {};
				secs.forEach(function (s) { var b = s.parentNotebook || { id: "?", displayName: "Notebook" }; (byBook[b.id] = byBook[b.id] || { b: b, s: [] }).s.push(s); });
				var html = Object.keys(byBook).map(function (k) { var g = byBook[k]; return '<div class="nt-onbook"><b>📓 ' + esc(g.b.displayName) + '</b>' + g.s.map(function (s) { return '<label class="nt-onsec"><input type="checkbox" value="' + esc(s.id) + '"> ' + esc(s.displayName) + "</label>"; }).join("") + "</div>"; }).join("");
				$("nt-onlist").innerHTML = (html || "<p>No sections found.</p>") + (html ? '<div class="nt-popacts"><button type="button" class="tu-btn tu-btn--primary" id="nt-ongo">Import the ticked sections</button><span class="tu-note">Each becomes a section here, in a notebook of the same name. Importing again updates pages you brought in before.</span></div>' : "");
				stat(secs.length + " sections found.");
				if ($("nt-ongo")) $("nt-ongo").onclick = function () { var ids = Array.prototype.map.call($("nt-onlist").querySelectorAll("input:checked"), function (x) { return x.value; }); if (!ids.length) { stat("Tick one or more sections first."); return; } importSections(ids); };
			}).catch(function (e) { if (e.message === "signin") { paintMs(); stat("Please sign in again."); } else stat(e.message); });
		}
		function importSections(ids) {
			var L = api.lib(), done = 0, total = 0;
			return ids.reduce(function (pr, sid) {
				return pr.then(function () {
					var s = secsFound.filter(function (x) { return x.id === sid; })[0], bn = (s.parentNotebook || {}).displayName || "OneNote";
					var bk = L.books.filter(function (b) { return b.name === bn; })[0], t = Date.now();
					if (!bk) { bk = { id: N.uid(), name: bn, color: N.COLORS[L.books.length % N.COLORS.length], c: t, u: t }; L.books.push(bk); }
					var sec = L.secs.filter(function (x) { return x.book === bk.id && x.name === s.displayName; })[0];
					if (!sec) { sec = { id: N.uid(), book: bk.id, name: s.displayName, color: N.COLORS[(L.secs.length + 3) % N.COLORS.length], o: N.nextOrder(N.secsOf(L, bk.id)), c: t, u: t }; L.secs.push(sec); }
					api.touchLib();
					stat("Reading the pages of " + s.displayName + "…");
					return all("sections/" + sid + "/pages?$select=id,title,level,order,createdDateTime,lastModifiedDateTime&pagelevel=true&$top=100").then(function (pages) {
						pages.sort(function (a, b) { return (a.order || 0) - (b.order || 0); }); total += pages.length;
						return pages.reduce(function (p2, gp, i) { return p2.then(function () { stat("Importing " + (++done) + " of " + total + ": " + (gp.title || "Untitled")); return onePage(gp, sec, i + 1); }).catch(function (e) { if (e.message === "signin") throw e; api.toast((gp.title || "A page") + ": " + e.message); }); }, Promise.resolve());
					});
				});
			}, Promise.resolve()).then(function () { api.touchLib(); stat("Done: " + done + " pages imported."); var s0 = L.secs.filter(function (x) { return x.name === (secsFound.filter(function (y) { return y.id === ids[0]; })[0] || {}).displayName; })[0]; if (s0) { api.openBook(s0.book); api.openSec(s0.id); } })
				.catch(function (e) { if (e.message === "signin") { paintMs(); stat("Microsoft signed you out: sign in again and import the rest."); } else stat(e.message); });
		}
		function onePage(gp, sec, order) {
			var L = api.lib();
			return graph("pages/" + gp.id + "/content?includeInkML=true", true).then(function (r) {
				var ct = r.headers.get("Content-Type") || "";
				return r.text().then(function (body) { return { parts: N.parseMultipart(body, ct) }; });
			}).then(function (o) {
				var htmlPart = o.parts.filter(function (p) { return /html/.test(p.type); })[0] || o.parts[0], inkPart = o.parts.filter(function (p) { return /inkml|xml/.test(p.type); })[0];
				var page = { id: "", u: Date.now(), bg: "none", blocks: [], ink: inkPart ? N.parseInkML(inkPart.body) : [] };
				return pageFromHtml(htmlPart ? htmlPart.body : "", page).then(function () {
					var m = L.pages.filter(function (p) { return p.ext === "onenote:" + gp.id; })[0], t = Date.now(), c = Date.parse(gp.createdDateTime) || t;
					if (!m) { m = { id: N.uid(), sec: sec.id, title: gp.title || "", lv: Math.max(0, Math.min(2, gp.level || 0)), o: order, c: c, u: t, ext: "onenote:" + gp.id }; L.pages.push(m); }
					else { m.title = gp.title || m.title; m.u = t; m.sec = sec.id; m.lv = Math.max(0, Math.min(2, gp.level || 0)); m.o = order; }
					page.id = m.id; page.u = t;
					api.touchLib(); return api.pagePut(N.normPage(page, m.id));
				});
			});
		}
		/* OneNote page HTML: absolutely placed <div>s of text, <img>s, <iframe> videos, <object> files */
		function pageFromHtml(html, page) {
			var doc = new DOMParser().parseFromString(html, "text/html"), jobs = [], y0 = 110, top = 0;
			function pos(el, w) { var p = N.absPos(el.getAttribute("style")); if (p.x == null) { p.x = 48; p.y = y0; } p.y = (p.y || 0) + 40; top = Math.max(top, p.y); return p; }
			function addImg(im, p) {
				var src = im.getAttribute("data-fullres-src") || im.getAttribute("src") || "", w = +im.getAttribute("width") || p.w || 400, h = +im.getAttribute("height") || Math.round(w * 0.6);
				var b = { id: N.uid(), t: "img", x: p.x, y: p.y, w: w, h: h, name: im.getAttribute("alt") || "picture" }; page.blocks.push(b);
				if (/^data:/.test(src)) { b.src = src; return; }
				if (!/^https:\/\/graph\.microsoft\.com\//.test(src) && !mock) { b.src = src; return; }
				jobs.push(graph(src, true).then(function (r) { return r.blob(); }).then(api.addBlob).then(function (key) { b.key = key; }).catch(function () { b.t = "embed"; b.url = "https://www.onenote.com"; b.name = "A picture could not be copied"; b.h = 60; }));
			}
			Array.prototype.forEach.call(doc.body.children, function (el) {
				var tag = el.tagName;
				if (tag === "IMG") { addImg(el, pos(el)); return; }
				if (tag === "IFRAME") { var u = el.getAttribute("data-original-src") || el.getAttribute("src") || ""; var p = pos(el); page.blocks.push({ id: N.uid(), t: "embed", url: u, x: p.x, y: p.y, w: +el.getAttribute("width") || 560, h: +el.getAttribute("height") || 315 }); return; }
				if (tag === "OBJECT") { var p2 = pos(el); page.blocks.push({ id: N.uid(), t: "embed", url: "https://www.onenote.com", name: "Attached file: " + (el.getAttribute("data-attachment") || "file") + " (open it in OneNote)", x: p2.x, y: p2.y, w: 420, h: 66 }); return; }
				var p3 = pos(el), imgs = el.querySelectorAll("img"), dy = 0;
				el.querySelectorAll("iframe, object").forEach(function (x) { x.remove(); });
				/* a box of only pictures: each picture becomes its own block; text with pictures in it: the pictures stay in their place in the text */
				if (!N.htmlText(el.innerHTML || "").trim()) {
					Array.prototype.forEach.call(imgs, function (im) { var w = +im.getAttribute("width") || 400; addImg(im, { x: p3.x, y: p3.y + dy, w: w }); dy += (+im.getAttribute("height") || w * 0.6) + 10; im.remove(); });
					return;
				}
				var tb = { id: N.uid(), t: "text", x: p3.x, y: p3.y, w: p3.w || 624, html: "" }, pics = [];
				Array.prototype.forEach.call(imgs, function (im) {
					var src = im.getAttribute("data-fullres-src") || im.getAttribute("src") || "";
					if (/^data:image\//.test(src)) return;
					if (!/^https:\/\/graph\.microsoft\.com\//.test(src) && !mock) { if (!/^https:/.test(src)) im.remove(); return; }
					pics.push(graph(src, true).then(function (r) { return r.blob(); }).then(function (bl) { return api.addBlob(bl).then(function (key) { im.setAttribute("data-key", key); im.setAttribute("src", URL.createObjectURL(bl)); }); }).catch(function () { im.replaceWith(doc.createTextNode("[a picture could not be copied]")); }));
				});
				page.blocks.push(tb);
				jobs.push(Promise.all(pics).then(function () { tb.html = api.sanitize(el.innerHTML || ""); }));
				y0 = Math.max(y0, top + 60);
			});
			page.ink.forEach(function (s) { for (var i = 1; i < s.p.length; i += 3) s.p[i] += 40; });
			return Promise.all(jobs);
		}
		/* ?onenotemock=1: a made-up notebook so the import can be tried without a Microsoft account */
		function mockGraph(url, raw) {
			var resp = function (body, ct) { return { headers: { get: function () { return ct; } }, text: function () { return Promise.resolve(body); }, blob: function () { var c = document.createElement("canvas"); c.width = 320; c.height = 180; var x = c.getContext("2d"); x.fillStyle = "#cfe3ff"; x.fillRect(0, 0, 320, 180); x.fillStyle = "#123"; x.font = "28px sans-serif"; x.fillText("OneNote picture", 40, 100); return new Promise(function (res) { c.toBlob(res); }); }, json: function () { return Promise.resolve(JSON.parse(body)); } }; };
			if (/^sections\?/.test(url)) return Promise.resolve({ value: [{ id: "s1", displayName: "MES Solutions", parentNotebook: { id: "b1", displayName: "MES Notes" } }, { id: "s2", displayName: "Math Q-A", parentNotebook: { id: "b1", displayName: "MES Notes" } }] });
			if (/^sections\/\w+\/pages/.test(url)) return Promise.resolve({ value: [{ id: "p1", title: "1061 Partial Derivatives", level: 0, order: 0, createdDateTime: "2026-12-06T19:19:00Z" }, { id: "p2", title: "1061 COPY", level: 1, order: 1, createdDateTime: "2026-12-06T19:20:00Z" }] });
			if (/content/.test(url)) {
				var h = '<html><head><title>x</title></head><body><div style="position:absolute;left:48px;top:120px;width:624px"><p><b>MES:</b> <a href="https://mes.fm/math">https://mes.fm/math</a></p><ul><li>Donate: <a href="https://mes.fm/donate">https://mes.fm/donate</a></li></ul></div><img style="position:absolute;left:48px;top:260px" width="320" height="180" src="https://graph.microsoft.com/v1.0/me/onenote/resources/1/$value"></body></html>';
				var ink = '<inkml:ink xmlns:inkml="http://www.w3.org/2003/InkML"><inkml:definitions><inkml:context xml:id="ctx0"><inkml:inkSource xml:id="s"><inkml:traceFormat><inkml:channel name="X" type="integer" units="himetric"/><inkml:channel name="Y" type="integer" units="himetric"/></inkml:traceFormat></inkml:inkSource></inkml:context><inkml:brush xml:id="br0"><inkml:brushProperty name="width" value="0.05" units="cm"/><inkml:brushProperty name="color" value="#1E6FD9"/></inkml:brush></inkml:definitions><inkml:trace contextRef="#ctx0" brushRef="#br0">12700 6000, \'500\'300, 500 300, 500 -200, 500 -400</inkml:trace></inkml:ink>';
				var b = "--MOCK\r\nContent-Type: text/html\r\n\r\n" + h + "\r\n--MOCK\r\nContent-Type: application/inkml+xml\r\n\r\n" + ink + "\r\n--MOCK--";
				return Promise.resolve(resp(b, 'multipart/mixed; boundary="MOCK"'));
			}
			return Promise.resolve(resp("", "image/png"));
		}
	};
})();
