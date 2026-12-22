/* MES Gallery -- mes.fm/gallery. Photos and videos from a folder on this computer, shown in the browser; nothing is uploaded.
   Pure maths in lib.js (MESGallery); EXIF from the EXIF viewer's lib (MESExif, lib_from). This file: opening folders / files (File System Access
   with a remembered handle in IndexedDB, <input webkitdirectory> and drag-and-drop fallbacks), the metadata pass (header sizes, EXIF dates),
   thumbnails (createImageBitmap / OffscreenCanvas, video poster frames, cached in IndexedDB), the virtualised grid, and the viewer. */
(function () {
	'use strict';
	var G = window.MESGallery, X = window.MESExif, S = window.MESGallerySearch, MT = window.MESGalleryMeta, AI = window.MGAI;
	/* the desktop and phone apps hand over files that are not File objects (see HOST below) */
	var HOST = window.MESGalleryHost || null;
	var root = document.getElementById('mg');
	if (!root || !G) return;
	function $(id) { return document.getElementById(id); }
	function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
	function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
	var KEY = 'mes-gallery:v1';
	var P = { view: 'justified', size: 200, group: 'month', sort: 'date', dir: -1, kind: 'all', sub: true, names: false, slide: 4, fit: 'fit', pct: 100, noUp: false, vol: 1, muted: false, strip: true, info: false, loopAll: false, vidFull: true, lastRate: 1.5, fill: false, vbVert: false, vbPos: null, vbHide: false, shotCopy: true, shotSave: true, ai: false, aiSort: true };
	try { var sv = JSON.parse(localStorage.getItem(KEY) || '{}'); for (var k in sv) if (k in P) P[k] = sv[k]; } catch (e) {}
	if (P.kind === 'hidden' || P.kind === 'dups') P.kind = 'all';
	function save() { try { var o = Object.assign({}, P); if (o.kind === 'hidden' || o.kind === 'dups') o.kind = 'all'; localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} }

	/* ---------------- IndexedDB: thumbs (blobs), meta (sizes / dates), kv (folder handle, ratings) ---------------- */
	var dbp = null;
	function db() {
		if (dbp) return dbp;
		dbp = new Promise(function (res) {
			try {
				var r = indexedDB.open('mes-gallery', 2);
				r.onupgradeneeded = function () { var d = r.result; ['thumbs', 'meta', 'kv', 'emb'].forEach(function (s) { if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); }); };
				r.onsuccess = function () { r.result.onversionchange = function () { r.result.close(); dbp = null; }; res(r.result); };
				r.onerror = r.onblocked = function () { res(null); };
			} catch (e) { res(null); }
		});
		return dbp;
	}
	function idb(store, mode, fn) {
		return db().then(function (d) {
			if (!d) return null;
			return new Promise(function (res) {
				try { var tx = d.transaction(store, mode), st = tx.objectStore(store), rq = fn(st); tx.oncomplete = function () { res(rq && 'result' in rq ? rq.result : null); }; tx.onerror = tx.onabort = function () { res(null); }; }
				catch (e) { res(null); }
			});
		});
	}
	function iget(store, key) { return idb(store, 'readonly', function (s) { return s.get(key); }); }
	function iput(store, key, val) { return idb(store, 'readwrite', function (s) { return s.put(val, key); }); }
	function iclear(store) { return idb(store, 'readwrite', function (s) { return s.clear(); }); }

	/* ratings / favourites: {rkey: {f: 1, r: 0-5}} keyed by name + size, so they survive moving a file to another folder */
	var RT = {};
	iget('kv', 'ratings').then(function (v) { if (v && typeof v === 'object') { RT = v; tagCache = null; if (ALL.length) refresh(); } });
	var rtTimer = 0;
	function saveRT() { clearTimeout(rtTimer); rtTimer = setTimeout(function () { iput('kv', 'ratings', RT); }, 300); }
	function rating(it) { return RT[it.rkey] || {}; }
	/* tags: your own (kept with the stars, so they survive moving the file) + the keywords other photo programs saved inside the file */
	function tagsOf(it) { var r = RT[it.rkey], a = (r && r.t) || null; if (!it.ftags || !it.ftags.length) return a || []; var no = (r && r.xt) || []; return (a || []).concat(it.ftags.filter(function (t) { return (!a || a.indexOf(t) < 0) && no.indexOf(t) < 0; })); }
	function starsOf(it) { var r = RT[it.rkey]; return !r ? (it.fr || it.hfav ? { r: it.fr || 0, f: it.hfav ? 1 : 0 } : {}) : it.fr && r.r == null ? Object.assign({}, r, { r: it.fr }) : r; }
	/* hidden files: {hideKey: time hidden}; the files themselves are never touched */
	var HID = {}, hidTimer = 0;
	iget('kv', 'hidden').then(function (v) { if (v && typeof v === 'object') { HID = v; if (ALL.length) refresh(true); } });
	function saveHID() { clearTimeout(hidTimer); hidTimer = setTimeout(function () { iput('kv', 'hidden', HID); }, 200); }
	function isHidden(it) { return !!HID[G.hideKey(it)]; }
	function hiddenCount() { var n = 0; for (var i = 0; i < ALL.length; i++) if (HID[G.hideKey(ALL[i])]) n++; return n; }
	function setRating(it, patch) { var r = Object.assign({}, RT[it.rkey] || {}, patch); if (patch.r === 0 && it.fr) r.r = 0; if (!r.f && !r.r && !(r.t && r.t.length) && !(r.xt && r.xt.length) && !it.fr && !it.hfav) delete RT[it.rkey]; else RT[it.rkey] = r; saveRT(); }
	function addTag(list, t) { t = S.cleanTag(t); if (!t) return ''; var known = allTags().filter(function (x) { return S.fold(x) === S.fold(t); })[0]; t = known || t; list.forEach(function (it) { if (tagsOf(it).indexOf(t) >= 0) return; var r = RT[it.rkey] || {}; setRating(it, { t: (r.t || []).concat([t]), xt: (r.xt || []).filter(function (x) { return x !== t; }) }); }); tagCache = null; return t; }
	function dropTag(list, t) { list.forEach(function (it) { var r = RT[it.rkey] || {}, p = { t: (r.t || []).filter(function (x) { return x !== t; }) }; if (it.ftags && it.ftags.indexOf(t) >= 0) p.xt = (r.xt || []).concat([t]); setRating(it, p); }); tagCache = null; }
	var tagCache = null;
	function allTags() { if (tagCache) return tagCache; var m = {}; ALL.forEach(function (it) { tagsOf(it).forEach(function (t) { m[t] = (m[t] || 0) + 1; }); }); Object.keys(RT).forEach(function (k) { (RT[k].t || []).forEach(function (t) { m[t] = m[t] || 0; }); }); return (tagCache = Object.keys(m).sort(function (a, b) { return m[b] - m[a] || (a < b ? -1 : 1); })); }

	/* ---------------- toast ---------------- */
	var toastEl = el('div', 'mg-toast'), toastT = 0;
	toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl);
	function toast(msg, ms, action) {
		toastEl.textContent = msg; toastEl.classList.toggle('mg-act', !!action);
		if (action) { var b = el('button', '', esc(action.label)); b.type = 'button'; b.onclick = function () { toastEl.classList.remove('mg-show'); action.fn(); }; toastEl.appendChild(b); }
		toastEl.classList.add('mg-show'); clearTimeout(toastT); toastT = setTimeout(function () { toastEl.classList.remove('mg-show'); }, ms || (action ? 6000 : 2600));
	}

	/* ---------------- where a file's bytes come from ----------------
	   On the web every item has it.file (a File). In the apps window.MESGalleryHost supplies items without one: {name, path, folder, kind, size, mtime,
	   url (playable address) or host.url(it) -> Promise, host.thumb(it, px) -> Promise<Blob | null>, host.read(it, a, b) -> Promise<ArrayBuffer>}. */
	function bytesOf(it, a, b) { return it.file ? it.file.slice(a, b).arrayBuffer() : Promise.resolve(HOST.read(it, a, Math.min(b, it.size || b))); }
	function urlOf(it) { if (it.file) return Promise.resolve(URL.createObjectURL(it.file)); return it.url ? Promise.resolve(it.url) : Promise.resolve(HOST.url(it)); }
	function freeUrl(u) { if (u && u.slice(0, 5) === 'blob:') URL.revokeObjectURL(u); }
	function fileOf(it) { return it.file ? Promise.resolve(it.file) : urlOf(it).then(function (u) { return fetch(u); }).then(function (r) { return r.blob(); }).then(function (b) { return new File([b], it.name, { type: G.mimeOf(it.name) || b.type, lastModified: it.mtime || 0 }); }); }

	/* ---------------- opening ---------------- */
	var ALL = [], VIEW = [], LAY = null, uid = 0, rootName = '', rootHandle = null, scanGen = 0;
	var hasPicker = typeof window.showDirectoryPicker === 'function';
	var isBrave = !!(navigator.brave);
	(function how() {
		var t;
		if (hasPicker) t = 'This browser can open a folder directly and remember it for next time. You can also drag a folder or files onto this box.';
		else if (isBrave) t = 'In Brave a folder opens through the browser\'s "upload a folder" window: nothing is actually uploaded. To open folders directly and have them remembered, turn on <code>brave://flags/#file-system-access-api</code> and restart Brave. Dragging a folder here works too.';
		else t = 'This browser opens a folder through its "upload a folder" window: nothing is actually uploaded, the word is just the browser\'s. You can also drag a folder or files onto this box.';
		$('mg-how').innerHTML = t;
	})();
	$('mg-sub').checked = P.sub;
	$('mg-sub').addEventListener('change', function () { P.sub = this.checked; save(); });

	function mkItem(file, rel, dropTop) {
		var sp = G.splitPath(rel || file.name, dropTop), name = sp.name || file.name;
		if (name[0] === '.' || /^~\$/.test(name) || name === 'Thumbs.db') return null;
		var kind = G.kindOf(name, file.type);
		if (!kind) return null;
		var it = { id: ++uid, file: file, name: name, folder: sp.folder, path: (sp.folder ? sp.folder + '/' : '') + name, kind: kind, ext: G.ext(name), size: file.size, mtime: file.lastModified || 0,
			named: G.nameDate(name), taken: 0, w: 0, h: 0, dur: 0, ar: 0, rkey: G.rateKey(name, file.size), meta: false };
		return it;
	}
	/* items the app found by itself (window.MESGalleryHost) */
	function mkHostItem(o) {
		var kind = o.kind || G.kindOf(o.name, o.mime); if (!kind) return null;
		return { id: ++uid, file: null, hid: o.id, tail: o.tail || '', url: o.url || '', name: o.name, folder: o.folder || '', path: o.path || (o.folder ? o.folder + '/' : '') + o.name, kind: kind, ext: G.ext(o.name) || (o.mime || '').split('/')[1] || '', size: o.size || 0, mtime: o.mtime || 0,
			named: G.nameDate(o.name), taken: o.taken || 0, w: o.w || 0, h: o.h || 0, dur: o.dur || 0, ar: o.w && o.h ? o.w / o.h : 0, gps: o.gps || null, hfav: !!o.fav, shot: !!o.shot, front: o.front || 0, cloud: !!o.cloud, rkey: o.rkey || G.rateKey(o.name, o.size), meta: !!o.meta, full: o.full || '' };
	}
	/* open: index of the item to show at once (a file opened from Finder / Explorer / another app), -1 = just the grid */
	function openHost(list, name, open, append) {
		var gen = append && ALL.length ? scanGen : begin(name || 'Photos'), items = list.map(mkHostItem);
		addItems(items, gen);
		var first = open >= 0 ? items[open] : null; if (first) first = ALL.filter(function (x) { return G.sameFile(x, first); })[0];
		if (append) { refresh(); metaPass(gen); } else finish(gen);
		if (first) { if (first.vi == null || VIEW[first.vi] !== first) { P.kind = 'all'; $('mg-q').value = ''; refresh(); } setTimeout(function () { if (VIEW[first.vi] === first) openViewer(first.vi); }, 30); }
	}
	function begin(name) {
		scanGen++; stopQueues(); closeViewer(true);
		ALL = []; VIEW = []; tagCache = null; LIKE = null; aiGen++; rootName = name || 'Photos'; seenKeys = new Set(); SEL.clear(); setSelMode(false); DUPN = 0; if (P.kind === 'hidden' || P.kind === 'dups') P.kind = 'all';
		thumbURL.forEach(function (u) { URL.revokeObjectURL(u); }); thumbURL.clear(); thumbOrder = [];
		$('mg-start').hidden = true; $('mg-app').hidden = false; $('mg-name').textContent = rootName;
		$('mg-canvas').innerHTML = ''; rendered.clear(); heads.clear();
		toTop();
		applyFill();
		return scanGen;
	}
	function finish(gen) {
		if (gen !== scanGen) return;
		progress(null);
		if (!ALL.length) { refresh(); return; }
		refresh(); metaPass(gen);
	}
	var seenKeys = new Set();
	function addItems(list, gen) {
		if (gen !== scanGen) return;
		for (var i = 0; i < list.length; i++) { var it = list[i]; if (!it) continue; var k = G.hideKey(it); if (seenKeys.has(k)) continue; seenKeys.add(k); ALL.push(it); }
	}

	/* File System Access: walk the folder (16 at a time), collect File objects */
	function scanHandle(dir, gen, prefix) {
		var found = [], queue = [{ h: dir, p: prefix || '' }], active = 0, folders = 0, t0 = Date.now(), last = 0;
		return new Promise(function (res) {
			function pump() {
				if (gen !== scanGen) return res();
				while (active < 16 && queue.length) one(queue.shift());
				if (!active && !queue.length) { addItems(found, gen); res(); }
			}
			function one(q) {
				active++; folders++;
				var files = [];
				(async function () {
					try {
						for await (var ent of q.h.values()) {
							if (gen !== scanGen) break;
							if (ent.kind === 'file') { if (G.kindOf(ent.name)) files.push(ent); }
							else if (P.sub && ent.name[0] !== '.' && !/^(node_modules|\$RECYCLE\.BIN|System Volume Information)$/i.test(ent.name)) queue.push({ h: ent, p: q.p + ent.name + '/' });
						}
						for (var i = 0; i < files.length; i += 32) {
							var part = await Promise.all(files.slice(i, i + 32).map(function (fh) { return fh.getFile().then(function (f) { var it = mkItem(f, q.p + fh.name, false); if (it) it.fh = fh; return it; }, function () { return null; }); }));
							part.forEach(function (x) { if (x) found.push(x); });
						}
					} catch (e) { /* unreadable folder: skip */ }
					active--;
					if (Date.now() - last > 120) { last = Date.now(); progress('Looking for photos, videos and sounds… ' + found.length.toLocaleString() + ' found in ' + folders.toLocaleString() + ' folders', -1); }
					if (found.length > 0 && Date.now() - t0 > 900 && !ALL.length && found.length > 60) { addItems(found, gen); found = []; refresh(); }
					pump();
				})();
			}
			pump();
		});
	}
	function openPicker() {
		if (HOST && HOST.pick) { HOST.pick(); return; }
		if (!hasPicker) { $('mg-dirinput').click(); return; }
		window.showDirectoryPicker({ id: 'mes-gallery', mode: 'read' }).then(function (h) {
			rootHandle = h; iput('kv', 'dir', h); openHandle(h);
		}, function (e) { if (e && e.name !== 'AbortError') toast('Could not open that folder: ' + (e.message || e.name)); });
	}
	function openHandle(h) {
		var gen = begin(h.name); progress('Looking for photos, videos and sounds…', -1);
		scanHandle(h, gen).then(function () { finish(gen); });
	}
	/* a folder remembered from the last visit: one click asks for permission again */
	iget('kv', 'dir').then(function (h) {
		if (!h || !h.name || !hasPicker) return;
		var b = $('mg-reopen'); b.hidden = false; b.textContent = '↻ Open “' + h.name + '” again';
		b.onclick = function () {
			var ask = h.requestPermission ? h.requestPermission({ mode: 'read' }) : Promise.resolve('granted');
			ask.then(function (s) { if (s === 'granted') { rootHandle = h; openHandle(h); } else toast('The browser did not allow reading that folder. Choose it again.'); }, function () { toast('That folder is not available any more. Choose it again.'); b.hidden = true; });
		};
	});
	function fromFileList(list, name, append) {
		var arr = Array.prototype.slice.call(list || []), rel = arr.length && arr[0].webkitRelativePath;
		if (!arr.length) return;
		var top = rel ? rel.split('/')[0] : name;
		var gen = append && ALL.length ? scanGen : begin(top || 'Photos');
		var items = arr.map(function (f) { var r = f.webkitRelativePath; if (r && !P.sub && r.split('/').length > 2) return null; return mkItem(f, r || f.name, !!r); });
		addItems(items, gen);
		if (append) { refresh(); metaPass(gen); } else finish(gen);
	}
	$('mg-folder').onclick = openPicker;
	$('mg-files').onclick = function () { $('mg-fileinput').dataset.append = ''; $('mg-fileinput').click(); };
	$('mg-dirinput').addEventListener('change', function () { fromFileList(this.files, 'Folder'); this.value = ''; });
	$('mg-fileinput').addEventListener('change', function () { fromFileList(this.files, 'Selected files', this.dataset.append === '1'); this.value = ''; });

	/* drag and drop (folders via webkitGetAsEntry, which every browser has) */
	function readEntries(entry, prefix, out) {
		return new Promise(function (res) {
			if (entry.isFile) { entry.file(function (f) { out.push({ f: f, rel: prefix + f.name }); res(); }, function () { res(); }); return; }
			if (!entry.isDirectory) return res();
			var rd = entry.createReader(), all = [];
			(function more() {
				rd.readEntries(function (ents) {
					if (!ents.length) {
						Promise.all(all.filter(function (e) { return e.isFile || (P.sub && e.name[0] !== '.'); }).map(function (e) { return readEntries(e, prefix + entry.name + '/', out); })).then(res);
						return;
					}
					all = all.concat(Array.prototype.slice.call(ents)); more();
				}, function () { res(); });
			})();
		});
	}
	function onDrop(ev) {
		ev.preventDefault(); dragOver(false);
		var dt = ev.dataTransfer; if (!dt) return;
		var ents = [];
		for (var i = 0; i < (dt.items || []).length; i++) { var e = dt.items[i].webkitGetAsEntry && dt.items[i].webkitGetAsEntry(); if (e) ents.push(e); }
		if (!ents.length) { fromFileList(dt.files, 'Dropped files', !$('mg-app').hidden); return; }
		var out = [], single = ents.length === 1 && ents[0].isDirectory, append = !$('mg-app').hidden && !single;
		var gen = append && ALL.length ? scanGen : begin(single ? ents[0].name : 'Dropped files');
		progress('Reading the dropped files…', -1);
		Promise.all(ents.map(function (e) { return e.isDirectory ? readEntries(e, '', out) : readEntries(e, '', out); })).then(function () {
			addItems(out.map(function (o) { return mkItem(o.f, o.rel, single); }), gen);
			if (append) { progress(null); refresh(); metaPass(gen); } else finish(gen);
		});
	}
	function dragOver(on) { $('mg-drop').classList.toggle('mg-over', on); $('mg-app').classList.toggle('mg-over', on); }
	['dragenter', 'dragover'].forEach(function (t) { root.addEventListener(t, function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) { e.preventDefault(); dragOver(true); } }); });
	root.addEventListener('dragleave', function (e) { if (!root.contains(e.relatedTarget)) dragOver(false); });
	root.addEventListener('drop', onDrop);

	/* installed app: "Open with MES Gallery" (manifest file_handlers) */
	if ('launchQueue' in window) {
		window.launchQueue.setConsumer(function (lp) {
			if (!lp.files || !lp.files.length) return;
			Promise.all(lp.files.map(function (h) { return h.getFile(); })).then(function (fs) { fromFileList(fs, fs.length === 1 ? fs[0].name : 'Opened files'); if (fs.length === 1) setTimeout(function () { if (VIEW.length) openViewer(0); }, 300); });
		});
	}

	/* the open menu */
	var menu = $('mg-menu');
	$('mg-more').onclick = function (e) { e.stopPropagation(); menu.hidden = !menu.hidden; this.setAttribute('aria-expanded', String(!menu.hidden)); if (!menu.hidden) menu.querySelector('button').focus(); };
	document.addEventListener('click', function (e) { if (!menu.hidden && !menu.contains(e.target)) { menu.hidden = true; $('mg-more').setAttribute('aria-expanded', 'false'); } });
	menu.addEventListener('click', function (e) {
		var b = e.target.closest('button'); if (!b) return; menu.hidden = true;
		var a = b.dataset.act;
		if (a === 'folder') openPicker();
		else if (a === 'files') { $('mg-fileinput').dataset.append = ''; $('mg-fileinput').click(); }
		else if (a === 'add') { $('mg-fileinput').dataset.append = '1'; $('mg-fileinput').click(); }
		else if (a === 'rescan') { if (HOST && HOST.rescan) HOST.rescan(); else if (rootHandle) openHandle(rootHandle); else toast('Open the folder again to look for new files.'); }
		else if (a === 'close') { begin(''); $('mg-app').hidden = true; $('mg-start').hidden = false; P.fill = false; applyFill(); }
		else if (a === 'dups') findDups();
		else if (a === 'unhideall') { var hs = ALL.filter(isHidden); if (!hs.length) { toast('Nothing is hidden in this folder.'); return; } setHidden(hs, false); }
		else if (a === 'clearcache') { Promise.all([iclear('thumbs'), iclear('meta'), iclear('emb')]).then(function () { EMB.clear(); hitCache = {}; toast('Saved thumbnails and AI notes forgotten. Favourites, stars and tags are kept.'); }); }
	});

	/* ---------------- progress ---------------- */
	function progress(text, frac) {
		var p = $('mg-prog');
		if (text == null) { p.hidden = true; return; }
		p.hidden = false; $('mg-progtext').textContent = text;
		$('mg-progfill').style.width = frac < 0 ? '30%' : Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%';
	}

	/* ---------------- metadata pass: picture size + orientation from the header, EXIF date. Cached in IndexedDB. ---------------- */
	function metaKey(it) { return G.thumbKey(it, 0); }
	var MV = 3;   // version of what the pass reads: a higher number reads the files again once (3 = place, camera, keywords, video date)
	function readSlice(it, n) { return bytesOf(it, 0, n).then(function (b) { return new Uint8Array(b); }); }
	function metaPass(gen) {
		var todo = ALL.filter(function (it) { return !it.meta; }), done = 0, total = todo.length, i = 0, active = 0, changed = 0;
		if (!total) { placePass(gen); return; }
		function tick() {
			if (gen !== scanGen) return;
			while (active < (HOST && HOST.meta ? 48 : 8) && i < todo.length) one(todo[i++]);
			if (!active && i >= todo.length) { progress(null); placePass(gen); refresh(true); return; }
		}
		function one(it) {
			active++;
			iget('meta', metaKey(it)).then(function (m) {
				if (m && (m.v >= MV || it.kind === 'audio')) { applyMeta(it, m); return; }
				if (it.kind === 'audio') { it.meta = true; return; }
				return readMeta(it, m || {}).then(function (m2) { m2.v = MV; applyMeta(it, m2); iput('meta', metaKey(it), m2); });
			}).catch(function () { it.meta = true; }).then(function () {
				active--; done++; changed++;
				if (changed > 60 || done === total) { changed = 0; relayoutSoon(); }
				if (done % 25 === 0 || done === total) progress('Reading dates, places and sizes… ' + done.toLocaleString() + ' of ' + total.toLocaleString(), done / total);
				tick();
			});
		}
		tick();
	}
	/* what the file itself says: size, date, place, camera, keywords. old = a record from an earlier version (its video length and "can't show" are kept) */
	function readMeta(it, old) {
		var m = { w: old.w || 0, h: old.h || 0, taken: 0, dur: old.dur || 0 }; if (old.bad) m.bad = old.bad;
		if (!it.file && HOST && HOST.meta) return Promise.resolve(HOST.meta(it)).then(function (x) { return Object.assign(m, x || {}); });
		if (it.kind === 'video') {
			if (!/^(mp4|m4v|mov|3gp|qt)$/.test(it.ext)) return Promise.resolve(m);
			return MT.findMoov(function (a, b) { return bytesOf(it, a, b).then(function (x) { return new Uint8Array(x); }); }, it.size).then(function (u) {
				if (!u) return m;
				var v = MT.mp4Meta(u); if (!m.w && v.w) { m.w = v.w; m.h = v.h; } m.taken = v.taken; m.dur = m.dur || v.dur; if (v.gps) m.gps = v.gps; if (v.cam) m.cam = v.cam; return m;
			}, function () { return m; });
		}
		var heic = /^(heic|heif|avif)$/.test(it.ext);
		return readSlice(it, heic ? 393216 : 65536).then(function (u8) {
			if (!heic && !G.imageSize(u8) && u8[0] === 0xFF && u8[1] === 0xD8 && it.size > 65536) return readSlice(it, 524288);
			return u8;
		}).then(function (u) {
			var s = heic ? MT.heicSize(u) : G.imageSize(u), ex = null, buf = heic ? MT.heicExif(u) : u.buffer.byteLength === u.length ? u.buffer : u.slice().buffer;
			try { ex = X && buf ? X.parse(buf) : null; } catch (e) { ex = null; }
			if (ex && ex.rows) {
				var by = {}; ex.rows.forEach(function (r) { if (by[r.name] == null) by[r.name] = r.value; });
				m.taken = G.exifDate(by['Date taken']) || 0;
				var mk = String(by['Camera make'] || '').trim(), mo = String(by['Camera model'] || '').trim(); if (mk || mo) { mk = mk.replace(/ (corporation|co\.?,? ?ltd\.?|inc\.?|imaging.*|electronics)$/i, ''); m.cam = (mo.toLowerCase().indexOf(mk.toLowerCase().split(' ')[0]) === 0 ? mo : mk + ' ' + mo).trim().slice(0, 60); }
				if (/front/i.test(by['Lens model'] || '')) m.front = 1;
				if (by.Description && !/^(olympus|sony|samsung|minolta|digital camera|dcim|default|screenshot)/i.test(by.Description)) m.desc = String(by.Description).slice(0, 200);
				if (ex.gps && isFinite(ex.gps.lat) && isFinite(ex.gps.lon)) m.gps = [ex.gps.lat, ex.gps.lon];
			}
			var xm = MT.xmpInfo(u); if (xm) { if (xm.tags.length) m.ftags = xm.tags; if (xm.r) m.fr = xm.r; }
			if (!s) { var sn = G.sniff(u); if (sn && sn.kind !== it.kind) it.kind = sn.kind; }
			if (s) { m.w = s.w; m.h = s.h; m.o = s.o; }
			return m;
		});
	}
	function applyMeta(it, m) {
		it.meta = true;
		if (m.w && m.h) { it.w = m.w; it.h = m.h; it.ar = m.w / m.h; }
		if (m.taken) it.taken = m.taken;
		if (m.dur) it.dur = m.dur;
		if (m.name && !it.file) { it.name = m.name; it.ext = G.ext(m.name) || it.ext; it.path = (it.folder ? it.folder + '/' : '') + m.name; it.named = G.nameDate(m.name); var rn = rendered.get(it.id); if (rn) { rn.remove(); rendered.delete(it.id); } }
		if (m.size && !it.size) it.size = m.size;
		if (m.gps) it.gps = m.gps; if (m.cam) it.cam = m.cam; if (m.front) it.front = 1; if (m.desc) it.desc = m.desc; if (m.ftags) { it.ftags = m.ftags; tagCache = null; } if (m.fr) it.fr = m.fr;
		if (PLACES && it.gps) it.place = PLACES.at(it.gps[0], it.gps[1]);
		if (m.bad && m.bad !== 'video') it.bad = m.bad;   // 'video' = old thumbnail-only failures (iPhone): try again
	}
	/* town names for GPS positions: a list on this page (no position is sent anywhere), loaded only when a photo has a position */
	var PLACES = null, placesP = null;
	function loadPlaces() { return placesP || (placesP = fetch((window.MES_GALLERY_DATA || '/gallery/data/') + 'places.json').then(function (r) { return r.json(); }).then(function (j) { PLACES = new MT.Places(j); return PLACES; }, function () { placesP = null; return null; })); }
	function placePass(gen) { if (!ALL.some(function (it) { return it.gps && !it.place; })) { aiPass(gen); return; } loadPlaces().then(function (p) { if (!p || gen !== scanGen) return; ALL.forEach(function (it) { if (it.gps && !it.place) it.place = p.at(it.gps[0], it.gps[1]); }); refresh(true); }).then(function () { aiPass(gen); }); }

	/* ---------------- filtering, sorting, layout ---------------- */
	function isAV(it) { return !!it && (it.kind === 'video' || it.kind === 'audio'); }   // plays (video or sound)
	function aspectOf(it) { return it.ar || (it.kind === 'video' ? 16 / 9 : it.kind === 'audio' ? 1 : 4 / 3); }
	/* stars and hearts including the ones saved in the files / the phone's own library */
	function effRT() { if (P.sort !== 'rating' && P.kind !== 'fav') return RT; var o = Object.assign({}, RT); ALL.forEach(function (it) { if (it.fr || it.hfav) o[it.rkey] = starsOf(it); }); return o; }
	function refresh(keep) {
		var nh = hiddenCount();
		if (P.kind === 'dups' && !DUPN) P.kind = 'all';
		var kb = $('mg-kind').querySelector('[data-kind=hidden]'); kb.hidden = false; kb.textContent = 'Hidden ' + nh;
		var db2 = $('mg-kind').querySelector('[data-kind=dups]'); db2.hidden = !DUPN; db2.textContent = 'Copies ' + DUPN;
		syncBar(); syncSel();
		var list = searchItems(G.filterItems(ALL, { kind: P.kind, hidden: HID }, effRT()));
		VIEW = BEST ? list.sort(function (a, b) { return (BEST.get(b) || 0) - (BEST.get(a) || 0); }) : G.sortItems(list, P.sort, P.dir, effRT(), 7);
		if (P.kind === 'dups') VIEW.sort(function (a, b) { return (a._dup - b._dup) || (a._dupI - b._dupI); });
		VIEW.forEach(function (it, i) { it.vi = i; });
		if (V.open && V.it && VIEW[V.i] !== V.it && VIEW[V.it.vi] === V.it) { V.i = V.it.vi; viewerPlace(); }   // dates read in the meantime moved it: next / previous go on from where it is now
		var s = G.summary(ALL.filter(function (it) { return !isHidden(it); })), st = [];
		if (s.images) st.push(G.plural(s.images, 'photo'));
		if (s.videos) st.push(G.plural(s.videos, 'video'));
		if (s.sounds) st.push(G.plural(s.sounds, 'sound'));
		st.push(G.fmtBytes(s.bytes));
		if (s.first && s.last) { var a = new Date(s.first).getFullYear(), b = new Date(s.last).getFullYear(); st.push(a === b ? '' + a : a + '–' + b); }
		if (VIEW.length !== ALL.length - nh && P.kind !== 'hidden') st.push(G.plural(VIEW.length, 'match') .replace('matchs', 'matches') + ' showing');
		if (nh) st.push(nh.toLocaleString() + ' hidden');
		$('mg-stats').textContent = '· ' + st.join(' · ');
		$('mg-dupbar').hidden = P.kind !== 'dups';
		var em = $('mg-empty');
		paintChips();
		if (!ALL.length) { em.hidden = false; em.textContent = scanGen && $('mg-prog').hidden ? 'No photos, videos or sound files here. Try another folder, or tick "Include subfolders".' : ''; }
		else if (!VIEW.length) { em.hidden = false; var et = P.kind === 'fav' ? 'No favourites yet: tap ♥ on a picture to add it.' : P.kind === 'hidden' ? 'Nothing is hidden. Hide a picture with the ✕ on its thumbnail (or "Hide file" in the viewer) to keep it out of the gallery; the file stays on your computer, and it shows up here.' : ALL.every(isHidden) ? 'Everything here is hidden. Press "Hidden" above to see them again.' : emptySearch(em); if (et) em.textContent = et; }
		else em.hidden = true;
		if (lastKind !== P.kind) { lastKind = P.kind; rendered.forEach(function (n) { n.remove(); }); rendered.clear(); }
		relayout(!!keep);
	}
	var relayT = 0, lastKind = P.kind;
	function relayoutSoon() { if (relayT) return; relayT = setTimeout(function () { relayT = 0; if (P.sort === 'date' || P.sort === 'dims' || P.sort === 'duration' || /^(day|month|year)$/.test(P.group)) refresh(true); else relayout(true); }, 300); }
	function scrollW() { var sc = $('mg-scroll'); return sc.clientWidth - 12; }
	/* the grid scrolls with the page (so the mouse wheel always scrolls the page); only in Fill window / full screen does it scroll inside its own box */
	function innerMode() { var app = $('mg-app'); return app.classList.contains('mg-fill') || document.fullscreenElement === app; }
	function viewTop() { return innerMode() ? $('mg-scroll').scrollTop : -$('mg-canvas').getBoundingClientRect().top; }
	function viewH() { return innerMode() ? $('mg-scroll').clientHeight : (window.innerHeight || 800); }
	function setTop(y) { if (innerMode()) $('mg-scroll').scrollTop = y; else window.scrollBy(0, y - viewTop()); }
	function toTop() { if (innerMode()) { $('mg-scroll').scrollTop = 0; return; } var r = $('mg-app').getBoundingClientRect(); if (r.top < 0) window.scrollBy(0, r.top - 64); }
	function grabAnchor() { var vt = viewTop(); if (!LAY || vt <= 0) return null; var vis = G.visible(LAY.tiles, vt, vt + 10); return vis.length ? { id: LAY.tiles[vis[0]].it.id, off: LAY.tiles[vis[0]].y - vt } : null; }
	function putAnchor(a) { if (a && LAY && LAY.byId[a.id] != null) setTop(LAY.tiles[LAY.byId[a.id]].y - a.off); }
	function relayout(keep) {
		var anchor = null, off = 0, vt = viewTop();
		if (keep && LAY && vt > 0) {
			var vis = G.visible(LAY.tiles, vt, vt + 10);
			if (vis.length) { anchor = LAY.tiles[vis[0]].it; off = LAY.tiles[vis[0]].y - vt; }
		}
		var groups = G.groupItems(VIEW, P.kind === 'dups' ? 'dup' : BEST ? 'none' : P.group);
		var gap = P.view === 'list' ? 0 : P.size < 130 ? 3 : 5;
		LAY = G.layout(groups, { width: scrollW(), size: P.view === 'square' ? P.size * 0.85 : P.size, gap: gap, view: P.view, headH: 44, listH: 56 }, aspectOf);
		LAY.groups = groups;
		LAY.byId = {}; LAY.tiles.forEach(function (t, i) { LAY.byId[t.it.id] = i; });
		$('mg-canvas').style.height = Math.ceil(LAY.height) + 'px';
		if (anchor && LAY.byId[anchor.id] != null) setTop(LAY.tiles[LAY.byId[anchor.id]].y - off);
		render(false);
	}

	/* ---------------- virtualised rendering ---------------- */
	var rendered = new Map(), heads = new Map();
	function render(force) {
		if (!LAY) return;
		var vt = viewTop(), vh = viewH(), top = vt - vh * 0.8, bot = vt + vh * 1.8, cv = $('mg-canvas');
		var vis = G.visible(LAY.tiles, top, bot), keep = new Set();
		cv.classList.toggle('mg-shownames', !!P.names);
		vis.forEach(function (ti) {
			var t = LAY.tiles[ti], it = t.it, n = rendered.get(it.id);
			keep.add(it.id);
			var isList = P.view === 'list';
			if (n && n.dataset.view !== (isList ? 'l' : 't')) { n.remove(); rendered.delete(it.id); n = null; }
			if (!n) { n = makeTile(it, isList); cv.appendChild(n); rendered.set(it.id, n); }
			else if (force) updateTile(n, it);
			var s = n.style;
			s.transform = 'translate(' + t.x + 'px,' + t.y + 'px)'; s.width = t.w + 'px'; s.height = t.h + 'px';
		});
		rendered.forEach(function (n, id) { if (!keep.has(id)) { n.remove(); rendered.delete(id); } });
		var hk = new Set();
		LAY.heads.forEach(function (h) {
			if (h.y > bot || h.y + h.h < top) return;
			var key = h.key + '|' + h.g; hk.add(key);
			var n = heads.get(key);
			if (!n) {
				n = el('div', 'mg-h'); n.dataset.g = h.g;
				n.innerHTML = '<span>' + esc(h.label) + '</span> <small>' + h.count.toLocaleString() + '</small><button type="button" data-play="' + h.g + '" title="Slideshow of this group">▶︎ Play</button>';
				cv.appendChild(n); heads.set(key, n);
			}
			var hc = h.count.toLocaleString(), sm = n.querySelector('small'); if (sm.textContent !== hc) sm.textContent = hc;   // dates read later move photos between groups
			n.style.transform = 'translateY(' + h.y + 'px)'; n.style.height = h.h + 'px'; n.style.top = '0';
		});
		heads.forEach(function (n, k) { if (!hk.has(k)) { n.remove(); heads.delete(k); } });
		// thumbnails: visible ones first
		var want = [];
		vis.forEach(function (ti) { var t = LAY.tiles[ti]; if (t.y < vt + vh + 200 && t.y + t.h > vt - 200) want.push(t.it); });
		vis.forEach(function (ti) { var it = LAY.tiles[ti].it; if (want.indexOf(it) < 0) want.push(it); });
		want.forEach(function (it) { if (!thumbURL.has(it.id) && !it.bad) needThumb(it); });
		pumpThumbs();
	}
	function tileInner(it, isList) {
		var r = starsOf(it), heart = '<button type="button" class="mg-hb' + (r.f ? ' mg-on' : '') + '" data-fav="1" aria-label="Favourite" aria-pressed="' + (!!r.f) + '" tabindex="-1">♥</button>';
		var hid = isHidden(it), xb = '<button type="button" class="mg-xb" data-hide="1" tabindex="-1" title="' + (hid ? 'Show it again' : 'Hide from the gallery (Delete). The file is not deleted.') + '" aria-label="' + (hid ? 'Show again' : 'Hide') + '">' + (hid ? '↺' : '✕') + '</button>';
		var keep = P.kind === 'dups' && it._dupI === 0 ? '<span class="mg-keep">Oldest copy</span>' : '';
		var pick = '<span class="mg-pick" aria-hidden="true">✓</span>';
		heart = xb + heart;
		var th = thumbURL.get(it.id), img = th ? '<img alt="" src="' + th + '" class="mg-in" draggable="false">' : '<img alt="" draggable="false">';
		var ph = it.bad ? '<span class="mg-ph"><b>' + (it.kind === 'video' ? '🎞' : it.kind === 'audio' ? '♫' : '🖼') + '</b>' + esc((it.ext || '').toUpperCase()) + '<br>' + (it.bad === 'video-err' ? 'can\'t play here' : 'can\'t show here') + '</span>' : it.nothumb ? '<span class="mg-ph"><b>' + (it.kind === 'audio' ? '♫' : '🎞') + '</b>' + esc((it.ext || '').toUpperCase()) + '</span>' : '';
		if (isList) {
			return '<span class="mg-lt">' + img + ph.replace('<br>', ' ') + '</span><span class="mg-lname">' + esc(it.name) + '<small>' + esc(it.folder || rootName) + '</small></span>' +
				'<span class="mg-lc mg-lx">' + (isAV(it) ? (it.dur ? G.fmtDur(it.dur) : it.kind === 'audio' ? 'sound' : 'video') : (it.w ? it.w + '×' + it.h : '')) + '</span>' +
				'<span class="mg-lc mg-ld">' + G.fmtDate(G.dateOf(it), true) + '</span><span class="mg-lc mg-ls">' + G.fmtBytes(it.size) + '</span>' + keep + heart + pick;
		}
		return img + ph + (isAV(it) ? '<span class="mg-badge">' + (it.kind === 'audio' ? '♫ ' : '') + (it.dur ? G.fmtDur(it.dur) : '') + '</span>' : '') + (r.r ? '<span class="mg-stars">' + '★'.repeat(r.r) + '</span>' : '') +
			'<span class="mg-nm">' + esc(it.name) + '</span>' + keep + heart + pick;
	}
	function makeTile(it, isList) {
		var n = el('div', 'mg-t' + (isList ? ' mg-li' : '') + (isAV(it) ? ' mg-hasbadge' : '') + (SEL.has(it.id) ? ' mg-picked' : ''));
		n.setAttribute('role', 'listitem'); n.tabIndex = 0; n.dataset.id = it.id; n.dataset.view = isList ? 'l' : 't';
		n.setAttribute('aria-label', it.name + (it.kind === 'video' ? ', video' : it.kind === 'audio' ? ', sound' : ''));
		n.innerHTML = tileInner(it, isList);
		var im = n.querySelector('img'); if (im && !im.classList.contains('mg-in')) im.onload = function () { im.classList.add('mg-in'); };
		return n;
	}
	function updateTile(n, it) { var isList = n.dataset.view === 'l'; n.innerHTML = tileInner(it, isList); }
	function byId(id) { for (var i = 0; i < ALL.length; i++) if (ALL[i].id === id) return ALL[i]; return null; }
	var cvs = $('mg-canvas');
	cvs.addEventListener('click', function (e) {
		var pl = e.target.closest('[data-play]');
		if (pl) { var g = LAY.groups[+pl.dataset.play]; if (g && g.items.length) { openViewer(g.items[0].vi, null); startSlide(); } return; }
		var t = e.target.closest('.mg-t'); if (!t) return;
		var it = byId(+t.dataset.id); if (!it) return;
		if (e.target.closest('[data-hide]')) { setHidden([it], !isHidden(it)); return; }
		if (e.target.closest('[data-fav]')) { var on = !starsOf(it).f; setRating(it, { f: on ? 1 : 0 }); updateTile(t, it); if (P.kind === 'fav' || P.sort === 'rating') refresh(); return; }
		if (selMode || e.ctrlKey || e.metaKey || e.shiftKey) { pickClick(it, e.shiftKey); return; }
		openViewer(it.vi, t);
	});
	cvs.addEventListener('keydown', function (e) {
		var t = e.target.closest('.mg-t'); if (!t) return;
		var it0 = byId(+t.dataset.id);
		if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!it0) return; if (selMode) pickClick(it0, e.shiftKey); else openViewer(it0.vi, t); }
		else if ((e.key === 'Delete' || e.key === 'Backspace') && it0) { e.preventDefault(); var list = SEL.size ? selItems() : [it0]; setHidden(list, P.kind !== 'hidden'); }
	});
	var raf = 0;
	function onScroll() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; if (LAY && !$('mg-app').hidden) render(false); }); }
	$('mg-scroll').addEventListener('scroll', function () { if (innerMode()) onScroll(); }, { passive: true });
	window.addEventListener('scroll', function () { if (!innerMode()) onScroll(); }, { passive: true });
	window.addEventListener('resize', onScroll);
	var lastW = 0;
	if (window.ResizeObserver) new ResizeObserver(function () { var w = scrollW(); if (Math.abs(w - lastW) > 2) { lastW = w; if (ALL.length) relayout(true); } else render(false); }).observe($('mg-scroll'));

	/* ---------------- thumbnails ---------------- */
	var thumbURL = new Map(), thumbOrder = [], tq = [], tqSet = new Set(), tActive = 0, vActive = 0, TPX = 512;
	function stopQueues() { tq = []; tqSet.clear(); }
	function needThumb(it) { if (tqSet.has(it.id)) { var i = tq.indexOf(it); if (i >= 0) { tq.splice(i, 1); tq.push(it); } return; } tqSet.add(it.id); tq.push(it); }
	function pumpThumbs() {
		while (tq.length && (tActive < 4)) {
			// most recently wanted first, but only if still on screen
			var it = null;
			for (var i = tq.length - 1; i >= 0; i--) { var c = tq[i]; if (!rendered.has(c.id)) { tq.splice(i, 1); tqSet.delete(c.id); continue; } if (c.kind === 'video' && vActive >= 2) continue; it = c; tq.splice(i, 1); break; }
			if (!it) break;
			tActive++; if (it.kind === 'video') vActive++;
			(function (it, gen) {
				getThumb(it).then(function (url) {
					if (gen !== scanGen) return;
					if (url) setThumb(it, url);
				}).catch(function () {}).then(function () { tActive--; if (it.kind === 'video') vActive--; tqSet.delete(it.id); pumpThumbs(); });
			})(it, scanGen);
		}
	}
	function setThumb(it, url) {
		thumbURL.set(it.id, url); thumbOrder.push(it.id);
		if (thumbOrder.length > 1200) {   // keep memory in check: drop thumbnails far off screen (they come back from IndexedDB)
			for (var k = 0; k < thumbOrder.length - 900; k++) { var id = thumbOrder[k]; if (!rendered.has(id) && thumbURL.has(id) && (!V.open || !stripHas(id))) { URL.revokeObjectURL(thumbURL.get(id)); thumbURL.delete(id); thumbOrder.splice(k, 1); k--; } }
		}
		var n = rendered.get(it.id);
		if (n) {
			var im = n.querySelector('img');
			if (im) { im.onload = function () { im.classList.add('mg-in'); }; im.src = url; }
			var b = n.querySelector('.mg-badge'); if (b && it.dur) b.textContent = (it.kind === 'audio' ? '♫ ' : '') + G.fmtDur(it.dur);
		}
		if (V.open) stripThumb(it);
	}
	function getThumb(it) {
		var key = G.thumbKey(it, TPX);
		return iget('thumbs', key).then(function (rec) {
			if (rec && rec.b) { if (rec.w && !it.ar) { it.w = it.w || rec.w; it.h = it.h || rec.h; it.ar = rec.w / rec.h; relayoutSoon(); } if (rec.dur) it.dur = rec.dur; return URL.createObjectURL(rec.b); }
			if (!it.file && HOST && HOST.thumb) return Promise.resolve(HOST.thumb(it, TPX)).catch(function () { return null; }).then(function (r) { return r ? keep(r) : local(); });
			return local();
			function local() {
			if (it.ext === 'svg' && it.file) { var u = URL.createObjectURL(it.file); return probeImg(u).then(function (d) { if (d && !it.ar) { it.ar = d.w / d.h; relayoutSoon(); } return u; }); }
			var make = it.kind === 'video' ? videoThumb(it) : it.kind === 'audio' ? audioThumb(it) : imageThumb(it);
			return make.then(keep, function () { return null; });
			}
			function keep(r) {
				if (!r) return null;
				var rec2 = { b: r.blob, w: r.w, h: r.h, dur: r.dur || 0 };
				iput('thumbs', key, rec2);
				var newAr = r.w && r.h ? r.w / r.h : 0;
				if (newAr && (!it.ar || Math.abs(newAr - it.ar) > 0.02)) { it.ar = newAr; it.w = it.w || r.w; it.h = it.h || r.h; relayoutSoon(); }
				if (r.dur) { it.dur = r.dur; saveMeta(it, { w: r.w, h: r.h, dur: r.dur }); }
				return URL.createObjectURL(r.blob);
			}
		});
	}
	function probeImg(url) { return new Promise(function (res) { var i = new Image(); i.onload = function () { res({ w: i.naturalWidth || 300, h: i.naturalHeight || 300, img: i }); }; i.onerror = function () { res(null); }; i.src = url; }); }
	function canvasOf(w, h) { if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h); var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
	function toBlob(c, type, q) {
		if (c.convertToBlob) return c.convertToBlob({ type: type, quality: q });
		return new Promise(function (res) { c.toBlob(res, type, q); });
	}
	function drawThumb(src, sw, sh) {
		var k = Math.min(1, TPX / Math.max(sw, sh)), w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k)), c = canvasOf(w, h), x = c.getContext('2d');
		x.imageSmoothingQuality = 'high';
		// two steps for a big shrink: sharper and faster than one huge downscale
		if (k < 0.25 && typeof createImageBitmap === 'function' && src.close) { /* bitmap: draw directly; Chrome downsamples well with 'high' */ }
		x.drawImage(src, 0, 0, w, h);
		return toBlob(c, 'image/webp', 0.8).then(function (b) {
			if (b && b.type === 'image/webp') return { blob: b, w: sw, h: sh };
			return toBlob(c, 'image/jpeg', 0.82).then(function (b2) { return { blob: b2, w: sw, h: sh }; });
		});
	}
	function imageThumb(it) {
		if (typeof createImageBitmap === 'function') {
			return fileOf(it).then(function (f) { return createImageBitmap(f, { imageOrientation: 'from-image' }); }).then(function (bm) {
				return drawThumb(bm, bm.width, bm.height).then(function (r) { bm.close && bm.close(); return r; });
			}, function () { return imgElThumb(it); });
		}
		return imgElThumb(it);
	}
	function imgElThumb(it) {
		return urlOf(it).then(function (u) { return probeImg(u).then(function (d) {
			if (!d) { freeUrl(u); markBad(it, 'image'); return null; }
			return drawThumb(d.img, d.w, d.h).then(function (r) { freeUrl(u); return r; });
		}); });
	}
	function saveMeta(it, patch) { var k = metaKey(it); return iget('meta', k).then(function (m) { return iput('meta', k, Object.assign({ w: it.w, h: it.h, taken: it.taken }, m || {}, patch)); }); }
	function markBad(it, what) { it.bad = what; saveMeta(it, { bad: what }); var n = rendered.get(it.id); if (n) updateTile(n, it); }
	function videoThumb(it) {
		// A failed thumbnail never means "can't play": only a real decode error does (iPhone Safari often won't seek a video that has not played).
		return urlOf(it).then(function (u) { return new Promise(function (res) {
			var v = document.createElement('video'), done = false, kick = 0, to = setTimeout(function () { fin(null); }, 9000);
			function fin(r, bad) {
				if (done) return; done = true; clearTimeout(to); clearTimeout(kick);
				try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {} if (v.parentNode) v.remove(); freeUrl(u);
				if (bad) markBad(it, 'video-err'); else if (!r) { it.nothumb = true; var n = rendered.get(it.id); if (n) updateTile(n, it); }
				res(r);
			}
			function grab() {
				if (done || !v.videoWidth) return;
				drawThumb(v, v.videoWidth, v.videoHeight).then(function (r) { r.dur = v.duration; fin(r); }, function () { fin(null); });
			}
			v.muted = true; v.defaultMuted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.setAttribute('muted', ''); v.preload = 'auto';
			// in the page (off screen): Safari decodes frames of attached videos more reliably
			v.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
			v.onloadedmetadata = function () {
				it.dur = v.duration;
				if (!v.videoWidth && !v.videoHeight) return fin(null, true);   // sound only / undecodable picture
				var t = G.posterTime(v.duration); if (t > 0.05) v.currentTime = t;
				// no "seeked" (iPhone): play it silently for a moment, then take that frame
				kick = setTimeout(function () { var p = v.play(); if (p && p.then) p.then(function () { setTimeout(function () { v.pause(); grab(); }, 250); }, function () { grab(); }); else grab(); }, 1800);
			};
			v.onloadeddata = function () { if (G.posterTime(v.duration) <= 0.05) grab(); };
			v.onseeked = grab;
			v.onerror = function () { fin(null, true); };
			(document.body || document.documentElement).appendChild(v);
			v.src = u;
		}); });
	}

	/* sound files: the cover picture inside the file (MP3 ID3 tag) if there is one, else a drawn cover with ♫ and the name; length from the browser */
	function audioDur(it) {
		return urlOf(it).then(function (u) { return new Promise(function (res) {
			var a = document.createElement('audio'), done = false, to = setTimeout(function () { fin(0); }, 6000);
			function fin(d) { if (done) return; done = true; clearTimeout(to); try { a.removeAttribute('src'); a.load(); } catch (e) {} freeUrl(u); res(d && isFinite(d) ? d : 0); }
			a.preload = 'metadata'; a.onloadedmetadata = function () { fin(a.duration); }; a.onerror = function () { fin(0); }; a.src = u;
		}); });
	}
	function coverCanvas(it) {
		var c = canvasOf(512, 512), x = c.getContext('2d'), h = 0, nm = String(it.name || '').replace(/\.[^.]+$/, '');
		for (var i = 0; i < nm.length; i++) h = (h * 31 + nm.charCodeAt(i)) >>> 0;
		var hue = h % 360, g = x.createLinearGradient(0, 0, 512, 512);
		g.addColorStop(0, 'hsl(' + hue + ',55%,32%)'); g.addColorStop(1, 'hsl(' + ((hue + 50) % 360) + ',60%,18%)');
		x.fillStyle = g; x.fillRect(0, 0, 512, 512);
		x.fillStyle = 'rgba(255,255,255,0.9)'; x.textAlign = 'center'; x.textBaseline = 'middle';
		x.font = '200px system-ui, sans-serif'; x.fillText('♫', 256, 210);
		x.font = '600 34px system-ui, sans-serif';
		var words = nm.replace(/[_]+/g, ' ').split(/\s+/), lines = [], ln = '';
		words.forEach(function (w) { var t = ln ? ln + ' ' + w : w; if (x.measureText(t).width > 440 && ln) { lines.push(ln); ln = w; } else ln = t; });
		if (ln) lines.push(ln); if (lines.length > 3) { lines = lines.slice(0, 3); lines[2] = lines[2].replace(/.{0,2}$/, '…'); }
		lines.forEach(function (l, k) { x.fillText(l, 256, 380 + k * 42, 470); });
		x.font = '500 22px system-ui, sans-serif'; x.fillStyle = 'rgba(255,255,255,0.6)'; x.fillText((it.ext || '').toUpperCase(), 256, 480);
		return c;
	}
	function audioThumb(it) {
		var art = bytesOf(it, 0, 2 * 1024 * 1024).then(function (buf) {
			var pic = G.id3Picture(new Uint8Array(buf));
			if (!pic || typeof createImageBitmap !== 'function') return null;
			return createImageBitmap(new Blob([pic.bytes], { type: pic.mime })).then(function (bm) {
				return drawThumb(bm, bm.width, bm.height).then(function (r) { bm.close && bm.close(); return r; });
			}, function () { return null; });
		}).catch(function () { return null; });
		return Promise.all([art, audioDur(it)]).then(function (a) {
			var r = a[0], d = a[1];
			if (!r) return drawThumb(coverCanvas(it), 512, 512).then(function (r2) { r2.dur = d; return r2; });
			r.dur = d; return r;
		});
	}

	/* ---------------- toolbar ---------------- */
	function seg(id, attr, val) { $(id).querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset[attr] === String(val))); }); }
	function dirLabel() {
		var up = P.dir === 1, t = { date: up ? '↑ Oldest first' : '↓ Newest first', name: up ? '↑ A to Z' : '↓ Z to A', size: up ? '↑ Smallest first' : '↓ Largest first', rating: up ? '↑ Lowest first' : '↓ Best first',
			dims: up ? '↑ Smallest first' : '↓ Largest first', duration: up ? '↑ Shortest first' : '↓ Longest first' }[P.sort];
		$('mg-dir').textContent = t || (up ? '↑ Ascending' : '↓ Descending');
		$('mg-dir').hidden = P.sort === 'random';
	}
	function syncBar() {
		seg('mg-view', 'view', P.view); seg('mg-kind', 'kind', P.kind);
		$('mg-group').value = P.group; $('mg-sort').value = P.sort; $('mg-size').value = P.size; $('mg-names').checked = !!P.names;
		$('mg-sizelab').style.visibility = P.view === 'list' ? 'hidden' : '';
		dirLabel();
	}
	syncBar();
	$('mg-view').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; P.view = b.dataset.view; save(); syncBar(); rendered.forEach(function (n) { n.remove(); }); rendered.clear(); relayout(true); });
	$('mg-kind').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; P.kind = b.dataset.kind; save(); syncBar(); refresh(); toTop(); });
	$('mg-group').addEventListener('change', function () { P.group = this.value; save(); refresh(); });
	$('mg-sort').addEventListener('change', function () { P.sort = this.value; P.dir = { name: 1, folder: 1, type: 1 }[P.sort] ? 1 : -1; save(); syncBar(); refresh(); toTop(); });
	$('mg-dir').onclick = function () { P.dir = -P.dir; save(); dirLabel(); refresh(); };
	var sizeT = 0;
	$('mg-size').addEventListener('input', function () { P.size = +this.value; clearTimeout(sizeT); sizeT = setTimeout(save, 400); relayout(true); });
	$('mg-names').addEventListener('change', function () { P.names = this.checked; save(); render(false); });
	var qT = 0;
	$('mg-q').addEventListener('input', function () { clearTimeout(qT); qT = setTimeout(function () { refresh(); toTop(); }, 120); });
	$('mg-play').onclick = function () { if (!VIEW.length) return; openViewer(0, null); startSlide(); };

	/* fill window / full screen for the grid */
	function applyFill() {
		var app = $('mg-app'), on = !!P.fill && !app.hidden;
		app.classList.toggle('mg-fill', on);
		document.documentElement.classList.toggle('mg-lock', on || V.open);
		document.body.classList.toggle('mg-filling', on);
		$('mg-fill').innerHTML = on ? '✕ <span>Close full window</span>' : '⤢ <span>Fill window</span>';
		$('mg-fill').setAttribute('aria-pressed', String(on));
	}
	function toggleFill(on) { var a = grabAnchor(); P.fill = on; save(); applyFill(); setTimeout(function () { relayout(false); putAnchor(a); }, 30); }
	$('mg-fill').onclick = function () { toggleFill(!P.fill); };
	var fsAnchor = null;
	$('mg-fs').onclick = function () {
		var app = $('mg-app'); fsAnchor = grabAnchor();
		if (document.fullscreenElement) document.exitFullscreen(); else if (app.requestFullscreen) app.requestFullscreen().catch(function () { toast('Full screen is not allowed here.'); });
	};
	document.addEventListener('fullscreenchange', function () { var a = fsAnchor; fsAnchor = null; setTimeout(function () { if (a) { relayout(false); putAnchor(a); } else relayout(true); if (V.open) fitNow(false); }, 60); });
	document.addEventListener('keydown', function (e) {
		if (V.open || e.defaultPrevented) return;
		if ($('mg-app').hidden) return;
		var tag = (e.target.tagName || '').toLowerCase(); if (tag === 'input' || tag === 'select' || tag === 'textarea') { if (e.key === 'Escape' && e.target.id === 'mg-q' && e.target.value) { e.target.value = ''; refresh(); } return; }
		if (e.key === 'Escape' && selMode) { setSelMode(false); return; }
		if ((e.key === 'Delete' || e.key === 'Backspace') && SEL.size) { e.preventDefault(); setHidden(selItems(), P.kind !== 'hidden'); return; }
		if ((e.key === 'a' || e.key === 'A') && (e.ctrlKey || e.metaKey) && selMode) { e.preventDefault(); selectAll(); return; }
		if (e.key === 'Escape' && P.fill) toggleFill(false);
		else if ((e.key === 'w' || e.key === 'W') && !e.ctrlKey && !e.metaKey) { $('mg-fill').click(); }
		else if ((e.key === 'p' || e.key === 'P') && !e.ctrlKey && !e.metaKey) $('mg-play').click();
		else if (e.key === '/' ) { e.preventDefault(); $('mg-q').focus(); }
	});

	/* ================= search: plain words, chips, the Filters panel, AI ================= */
	var PQ = null, BEST = null, LIKE = null, CTXC = null, ctxN = -1;
	(function () { var q = $('mg-q'); if (HOST) q.placeholder = 'Try: last summer, videos over 2 min, Paris…'; })();
	/* the southern half of the world has its summer in December: judged by the time zone, no location asked */
	var TZ = ''; try { TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
	var LOC = navigator.language || 'en-US', SOUTH = /^(Australia|Antarctica)|Auckland|Fiji|Johannesburg|Maputo|Harare|Buenos_Aires|Argentina|Sao_Paulo|Santiago|Montevideo|Asuncion|Lima/.test(TZ), CA = /^en-CA|^fr-CA/.test(LOC) || /Vancouver|Toronto|Edmonton|Winnipeg|Halifax|St_Johns|Regina|Montreal/.test(TZ), DMY = false;
	try { DMY = new Intl.DateTimeFormat(LOC).formatToParts(new Date(2020, 11, 25))[0].type === 'day'; } catch (e) {}
	function searchCtx() {
		var n = ALL.length + ':' + ALL.filter(function (it) { return it.place; }).length + ':' + allTags().length + ':' + ALL.filter(function (it) { return it.cam; }).length;
		if (CTXC && ctxN === n) { CTXC.now = Date.now(); return CTXC; }
		var cams = {}, pl = {}; ALL.forEach(function (it) { if (it.cam) cams[it.cam] = 1; if (it.place) pl[it.place.city + '|' + it.place.admin + '|' + it.place.cc] = it.place; });
		ctxN = n; return (CTXC = { now: Date.now(), south: SOUTH, ca: CA, dmy: DMY, ws: 0, tags: allTags(), cams: Object.keys(cams), places: Object.keys(pl).map(function (k) { return pl[k]; }), find: function (v) { return PLACES ? PLACES.find(v) : null; } });
	}
	function searchItems(list) {
		var q = $('mg-q').value; PQ = q.trim() ? S.parse(q, searchCtx()) : null; BEST = null;
		if (LIKE) { list = list.filter(function (it) { return LIKE.hits.has(it); }); if (P.aiSort) BEST = LIKE.hits; }
		if (!PQ) return list;
		var used = [], ctx = { rate: starsOf, tags: tagsOf, ai: aiOn() ? function (ph) { var h = aiHits(ph); if (h) used.push(h); return h; } : null };
		var out = list.filter(function (it) { return S.match(it, PQ, ctx); });
		if (used.length && P.aiSort && !BEST && PQ.els.some(function (e) { return e.t === 'text' && !e.neg && !e.exact; })) {
			var m = new Map(), hs = Array.from(new Set(used)); out.forEach(function (it) { var b = 0; hs.forEach(function (h) { b = Math.max(b, h.get(it) || 0); }); m.set(it, b || (1 + (starsOf(it).r || 0) / 100)); }); BEST = m;   // a name that says it comes before a picture that looks like it
		}
		return out;
	}
	function setQ(v) { $('mg-q').value = v; refresh(); toTop(); }
	function addQ(t) { var q = $('mg-q').value.trim(); setQ(q ? q + ' ' + t : t); }
	function paintChips() {
		var c = $('mg-chips'), h = '';
		if (LIKE) h += '<button type="button" class="mg-chip mg-chipai" data-like="1" title="Show everything again">≈ Like “' + esc(LIKE.it.name) + '” <i>✕</i></button>';
		if (PQ) PQ.els.forEach(function (e, i) {
			var ai = e.t === 'text' && !e.exact && aiOn();
			h += '<button type="button" class="mg-chip' + (e.neg ? ' mg-chipno' : '') + (ai ? ' mg-chipai' : '') + '" data-el="' + i + '" title="' + esc((e.neg ? 'Leaves these out' : e.t === 'text' ? 'Looked for in names, folders, tags, places and cameras' + (ai ? ', and in the pictures themselves' : '') : 'Understood from: ' + e.src.trim()) + '. Click to take it out.') + '">' + (e.neg ? 'Not ' : '') + (ai ? '✨ ' : '') + esc(e.label || e.src) + ' <i>✕</i></button>';
		});
		if (BEST) h += '<button type="button" class="mg-chipopt" data-order="date" title="Now sorted by how well they fit">Best match first · <u>sort by ' + esc((G.SORTS[P.sort] || 'date').toLowerCase()) + '</u></button>';
		else if (!P.aiSort && (LIKE || (PQ && aiOn() && PQ.phrases.length))) h += '<button type="button" class="mg-chipopt" data-order="best"><u>Best match first</u></button>';
		c.innerHTML = h; c.hidden = !h; $('mg-ai').setAttribute('aria-pressed', String(!!P.ai));
	}
	$('mg-chips').addEventListener('click', function (e) {
		var b = e.target.closest('button'); if (!b) return;
		if (b.dataset.like) { LIKE = null; refresh(); toTop(); }
		else if (b.dataset.order) { P.aiSort = b.dataset.order === 'best'; save(); refresh(); toTop(); }
		else if (PQ) setQ(S.without($('mg-q').value, PQ.els[+b.dataset.el]));
	});
	function emptySearch(em) {
		var ph = PQ && PQ.phrases.length ? PQ.phrases.join(', ') : '', tip = '';
		if (ph && !P.ai && aiCan() && ALL.some(function (it) { return it.kind !== 'audio'; })) tip = '<br>No file is called “' + esc(ph) + '”. AI search can look <b>inside the pictures</b> for it. <button type="button" class="tu-btn mg-sm" data-aiopen="1">✨ Turn on AI search</button>';
		else if (ph && aiOn() && AIS.busy) tip = '<br>The AI is still looking through your pictures (' + AIS.done.toLocaleString() + ' of ' + AIS.total.toLocaleString() + '); more may show up in a moment.';
		else if (PQ && PQ.els.length > 1) tip = '<br>Every part has to fit. Take one out by clicking it above.';
		em.innerHTML = 'Nothing matches your search.' + tip;
	}
	$('mg-empty').addEventListener('click', function (e) { if (e.target.closest('[data-aiopen]')) aiBox(true); });

	/* ---- Filters: everything this library can be narrowed by, with counts. A click writes the words into the search box. ---- */
	function facetRow(title, list, key, max) {
		if (!list.length) return '';
		var show = list.slice(0, max || 12), more = list.length - show.length;
		return '<div class="mg-fsec" data-sec="' + key + '"><b>' + title + '</b><span class="mg-fopts">' + show.map(function (x) { return '<button type="button" data-q="' + esc(x[2] || x[0]) + '">' + esc(x[1]) + (x[3] ? ' <small>' + x[3].toLocaleString() + '</small>' : '') + '</button>'; }).join('') + (more > 0 ? '<button type="button" class="mg-fmore" data-more="' + key + '">+' + more + ' more</button>' : '') + '</span></div>';
	}
	var openSec = {};
	function qv(k, v) { return k + ':' + (/[\s,]/.test(v) ? '"' + v.replace(/"/g, '') + '"' : v); }
	function paintFilters() {
		var f = S.facets(ALL.filter(function (it) { return !isHidden(it); }), tagsOf), fq = S.fold($('mg-fq').value.trim());
		function m(list, fn) { return list.map(function (x) { return [x[0], x[0], fn(x[0]), x[1]]; }).filter(function (x) { return !fq || S.fold(x[1]).indexOf(fq) >= 0; }); }
		function w(list) { return list.map(function (x) { return [x, x[0].toUpperCase() + x.slice(1), x]; }).filter(function (x) { return !fq || x[0].indexOf(fq) >= 0; }); }
		var lim = function (k) { return openSec[k] || fq ? 400 : k === 'years' ? 14 : 10; }, h = '';
		h += facetRow('When', w(['today', 'last weekend', 'last month', 'this year', 'last year', 'last summer', 'last christmas']), 'when');
		h += facetRow('Year', m(f.years, function (v) { return v; }), 'years', lim('years'));
		h += facetRow('Tags', m(f.tags, function (v) { return qv('tag', v); }).concat(f.tags.length && !fq ? [['untagged', 'No tags', 'untagged']] : []), 'tags', lim('tags'));
		h += facetRow('City', m(f.places, function (v) { return qv('place', v); }), 'places', lim('places'));
		if (f.countries.length > 1 || fq) h += facetRow('Country', m(f.countries, function (v) { return qv('place', v); }), 'countries', lim('countries'));
		h += facetRow('Camera', m(f.cams, function (v) { return qv('camera', v); }), 'cams', lim('cams'));
		h += facetRow('Kind', w(['screenshots', 'selfies', 'panoramas', 'portrait', 'landscape', 'square', 'long videos', 'short videos', '4k', 'large files']), 'kind');
		h += facetRow('File type', m(f.exts, function (v) { return '.' + v; }).map(function (x) { x[1] = x[1].toUpperCase(); return x; }), 'exts', lim('exts'));
		h += facetRow('Stars', [['', '★★★★★', '5 stars'], ['', '★★★★ or more', '4+ stars'], ['', '★★★ or more', '3+ stars'], ['', 'No stars', 'no stars'], ['', '♥ Favourites', 'favourites']].filter(function (x) { return !fq || S.fold(x[1] + x[2]).indexOf(fq) >= 0; }), 'stars');
		$('mg-fbody').innerHTML = h || '<p class="mg-fnone">Nothing here is called that.</p>';
	}
	function filters(on) { $('mg-filt').hidden = !on; $('mg-filtb').setAttribute('aria-expanded', String(on)); if (on) paintFilters(); }
	$('mg-filtb').onclick = function (e) { e.stopPropagation(); filters($('mg-filt').hidden); if (!$('mg-filt').hidden && matchMedia('(pointer:fine)').matches) $('mg-fq').focus(); };
	$('mg-viewb').onclick = function () { var on = $('mg-app').classList.toggle('mg-optsopen'); this.setAttribute('aria-expanded', String(on)); this.textContent = on ? 'View ▴' : 'View ▾'; };   // phones only: the view options fold away
	$('mg-fq').addEventListener('input', paintFilters);
	$('mg-fclose').onclick = function () { filters(false); $('mg-filtb').focus(); };
	$('mg-filt').addEventListener('click', function (e) {
		var b = e.target.closest('button'); if (!b) return;
		if (b.dataset.more) { openSec[b.dataset.more] = true; paintFilters(); } else if (b.dataset.q) { addQ(b.dataset.q); paintFilters(); }
	});
	$('mg-filt').addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); filters(false); $('mg-filtb').focus(); } });
	document.addEventListener('click', function (e) { if (!$('mg-filt').hidden && !$('mg-filt').contains(e.target) && e.target !== $('mg-filtb') && document.contains(e.target)) filters(false); });

	/* ---- AI: the numbers of each picture are made once and kept (IndexedDB store "emb"); words are compared with them ---- */
	var AIS = { busy: false, done: 0, total: 0, err: '', state: '' }, EMB = new Map(), hitCache = {}, textV = {}, aiGen = 0, aiT = 0;
	function aiCan() { return !!AI && AI.supported(); }
	function aiOn() { return !!P.ai && aiCan(); }
	function embKey(it) { return AI.KEY + '|' + G.thumbKey(it, 0); }
	function aiHits(ph) {
		if (hitCache[ph]) return hitCache[ph];
		if (!textV[ph]) { if (textV[ph] !== 0) { textV[ph] = 0; AI.text(ph).then(function (v) { textV[ph] = v; refresh(); }, function () { delete textV[ph]; }); } return null; }
		var sc = []; EMB.forEach(function (v, it) { sc.push([it, AI.score(v, textV[ph])]); });
		return (hitCache[ph] = new Map(S.pickHits(sc)));
	}
	function likeThis(it) {
		if (!aiOn()) { closeViewer(); aiBox(true); toast('“More like this” needs AI search: turn it on first.', 5000); return; }
		embOf(it).then(function (v) {
			if (!v) { toast('This picture could not be read.'); return; }
			var sc = []; EMB.forEach(function (w, x) { sc.push([x, AI.like(v, w)]); }); var hits = S.pickHits(sc, { floor: 0.55, drop: 0.32, max: 200 });
			closeViewer(); LIKE = { it: it, hits: new Map(hits) }; $('mg-q').value = ''; P.kind = 'all'; refresh(); toTop();
		}, function (e) { toast('AI search: ' + e.message, 5000); });
	}
	function smallPic(it) {
		return iget('thumbs', G.thumbKey(it, TPX)).then(function (r) {
			if (r && r.b) return r.b;
			if (!it.file && HOST && HOST.thumb) return Promise.resolve(HOST.thumb(it, 256)).then(function (x) { return x && x.blob; });
			return it.kind === 'video' ? getThumb(it).then(function (u) { if (!u) return null; if (!thumbURL.has(it.id)) setThumb(it, u); else URL.revokeObjectURL(u); return iget('thumbs', G.thumbKey(it, TPX)).then(function (q) { return q && q.b; }); }) : fileOf(it);
		});
	}
	function embOf(it) {
		if (EMB.has(it)) return Promise.resolve(EMB.get(it));
		return iget('emb', embKey(it)).then(function (v) {
			if (v) { EMB.set(it, v); return v; }
			return smallPic(it).then(function (b) { return b ? AI.image(b) : null; }).then(function (v2) { if (v2) { EMB.set(it, v2); iput('emb', embKey(it), v2); } return v2; });
		});
	}
	function aiPass(gen) {
		if (!aiOn() || AIS.busy) { if (AIS.busy) aiT = 1; return; }
		var mine = ++aiGen, list = ALL.filter(function (it) { return it.kind !== 'audio' && !EMB.has(it) && !it.aibad; }), i = 0, last = 0, fails = 0;
		EMB.forEach(function (v, it) { if (seenKeys.has(G.hideKey(it)) === false) EMB.delete(it); });
		if (!list.length) { aiPaint(); return; }
		AIS.busy = true; AIS.err = ''; AIS.total = ALL.filter(function (it) { return it.kind !== 'audio'; }).length; AIS.done = AIS.total - list.length; aiPaint();
		function stop(err) { AIS.busy = false; AIS.err = err || ''; hitCache = {}; aiPaint(); if (PQ && PQ.phrases.length) refresh(true); if (aiT) { aiT = 0; aiPass(scanGen); } }
		(function step() {
			if (mine !== aiGen || gen !== scanGen || !P.ai) return stop();
			if (i >= list.length) return stop();
			var it = list[i++];
			embOf(it).then(function (v) { if (!v) it.aibad = 1; }, function (e) { it.aibad = 1; if (!EMB.size && ++fails > 2) throw e; }).then(function () {
				AIS.done++; if (Date.now() - last > 1500) { last = Date.now(); hitCache = {}; aiPaint(); if (PQ && PQ.phrases.length) refresh(true); }
				setTimeout(step, V.open ? 30 : 0);
			}, function (e) { stop(/fetch|network|load/i.test(e.message) ? 'The AI model could not be downloaded. Check the connection and try again.' : e.message); });
		})();
	}
	function aiPaint(prog, mb) {
		var t = $('mg-aistate'), b = $('mg-ai');
		b.classList.toggle('mg-aibusy', !!P.ai && (AIS.busy || AIS.state === 'load'));
		if (!t) return;
		var on = aiOn();
		$('mg-aigo').hidden = on && AIS.state !== 'load'; $('mg-aigo').disabled = AIS.state === 'load'; $('mg-aioff').hidden = !on;
		$('mg-aigo').textContent = AIS.state === 'load' ? 'Getting it ready…' : '✨ Turn on (' + AI.MB + ' MB download, once)';
		t.textContent = AIS.err ? '⚠ ' + AIS.err : AIS.state === 'load' ? (prog != null ? 'Downloading the AI model: ' + Math.round(prog * 100) + '% of ' + Math.round(mb) + ' MB' : 'Starting…') : !on ? '' : AIS.busy ? 'Looking through your pictures: ' + AIS.done.toLocaleString() + ' of ' + AIS.total.toLocaleString() + '. You can already search.' : ALL.length ? '✓ Ready: ' + EMB.size.toLocaleString() + ' pictures and videos can be searched by what they show.' : '✓ On.';
	}
	function aiBox(on) { $('mg-aibox').hidden = !on; if (on) { aiPaint(); if (!aiCan()) { $('mg-aistate').textContent = 'This browser is too old for it. A current Chrome, Edge, Firefox or Safari works.'; $('mg-aigo').hidden = true; } } }
	$('mg-ai').onclick = function () { aiBox($('mg-aibox').hidden); };
	$('mg-aiclose').onclick = function () { aiBox(false); };
	$('mg-aigo').onclick = function () {
		AIS.state = 'load'; AIS.err = ''; aiPaint();
		AI.load(function (p, mb) { if (AIS.state === 'load') aiPaint(p, mb); }).then(function () { AIS.state = ''; P.ai = true; save(); aiPaint(); paintChips(); aiPass(scanGen); if ($('mg-q').value) refresh(); }, function (e) { AIS.state = ''; AIS.err = /fetch|network|import|load/i.test(e.message) ? 'The AI model could not be downloaded. Check the connection and try again.' : e.message; aiPaint(); });
	};
	$('mg-aioff').onclick = function () { P.ai = false; save(); aiGen++; AIS.busy = false; LIKE = null; hitCache = {}; textV = {}; AI.stop(); aiPaint(); refresh(); };

	/* tags for the picked files */
	$('mg-seltagform').addEventListener('submit', function (e) {
		e.preventDefault(); var l = selItems(), v = $('mg-seltag').value; if (!l.length) { toast('Pick some files first.'); return; }
		var done = v.split(',').map(function (t) { return addTag(l, t); }).filter(Boolean); if (!done.length) return;
		$('mg-seltag').value = ''; fillTagList(); refresh(true); toast('Tagged ' + G.plural(l.length, 'file') + ': ' + done.join(', '), 0, { label: 'Undo', fn: function () { done.forEach(function (t) { dropTag(l, t); }); refresh(true); } });
	});
	function fillTagList() { $('mg-taglist').innerHTML = allTags().slice(0, 300).map(function (t) { return '<option value="' + esc(t) + '">'; }).join(''); }
	$('mg-seltag').addEventListener('focus', fillTagList);
	$('mg-selfav').onclick = function () { var l = selItems(); if (!l.length) return; var on = !l.every(function (it) { return starsOf(it).f; }); l.forEach(function (it) { setRating(it, { f: on ? 1 : 0 }); }); refresh(true); rendered.forEach(function (n, id) { var it = byId(id); if (it) updateTile(n, it); }); };

	/* ================= hiding, selecting, duplicates ================= */
	var SEL = new Set(), selMode = false, lastPick = null, DUPN = 0;
	function selItems() { return ALL.filter(function (it) { return SEL.has(it.id); }); }
	function setHidden(list, on, quiet) {
		if (!list.length) return;
		var t = Date.now(), changed = [];
		list.forEach(function (it) { var k = G.hideKey(it); if (on && !HID[k]) { HID[k] = t; changed.push(it); } else if (!on && HID[k]) { delete HID[k]; changed.push(it); } });
		if (!changed.length) return;
		saveHID(); SEL.clear(); refresh(true);
		if (quiet) return;
		var n = changed.length, what = n === 1 ? '"' + changed[0].name + '"' : n.toLocaleString() + ' files';
		toast(on ? 'Hidden ' + what + '. The file' + (n === 1 ? ' is' : 's are') + ' still on your computer.' : what + ' showing again.', 0, { label: 'Undo', fn: function () { setHidden(changed, !on, true); } });
	}
	function setSelMode(on) {
		selMode = !!on; if (!on) SEL.clear();
		var b = $('mg-selbtn'); if (b) { b.setAttribute('aria-pressed', String(selMode)); b.textContent = selMode ? '✓ Done selecting' : '☑ Select'; }
		$('mg-canvas').classList.toggle('mg-selmode', selMode);
		syncSel();
		rendered.forEach(function (n, id) { n.classList.toggle('mg-picked', SEL.has(id)); });
	}
	function syncSel() {
		var bar = $('mg-selbar'); if (!bar) return;
		bar.hidden = !selMode;
		var n = SEL.size;
		$('mg-selcount').textContent = n ? n.toLocaleString() + ' selected' : 'Click pictures to select them (Shift-click picks a range)';
		$('mg-selhide').disabled = !n; $('mg-seltag').disabled = $('mg-seltagb').disabled = $('mg-selfav').disabled = !n; $('mg-selhide').textContent = P.kind === 'hidden' ? '↺ Show again' : '✕ Hide selected';
	}
	function pickClick(it, range) {
		if (!selMode) setSelMode(true);
		if (range && lastPick && VIEW.indexOf(lastPick) >= 0) {
			var a = VIEW.indexOf(lastPick), b = VIEW.indexOf(it), lo = Math.min(a, b), hi = Math.max(a, b);
			for (var i = lo; i <= hi; i++) SEL.add(VIEW[i].id);
		} else { if (SEL.has(it.id)) SEL.delete(it.id); else SEL.add(it.id); lastPick = it; }
		rendered.forEach(function (n, id) { n.classList.toggle('mg-picked', SEL.has(id)); });
		syncSel();
	}
	function selectAll() { if (!selMode) setSelMode(true); VIEW.forEach(function (it) { SEL.add(it.id); }); rendered.forEach(function (n, id) { n.classList.toggle('mg-picked', SEL.has(id)); }); syncSel(); }
	$('mg-selbtn').onclick = function () { setSelMode(!selMode); };
	$('mg-selall').onclick = selectAll;
	$('mg-selnone').onclick = function () { SEL.clear(); rendered.forEach(function (n) { n.classList.remove('mg-picked'); }); syncSel(); };
	$('mg-selhide').onclick = function () { setHidden(selItems(), P.kind !== 'hidden'); syncSel(); };
	$('mg-selcancel').onclick = function () { setSelMode(false); };
	/* apps only: the device's own bin (it asks first, and the files can be brought back from there) */
	function trash(list) {
		if (!list.length || !HOST || !HOST.trash) return;
		HOST.trash(list).then(function (gone) {
			if (!gone || !gone.length) return;
			var set = new Set(gone), i = V.i; gone.forEach(function (it) { seenKeys.delete(G.hideKey(it)); EMB.delete(it); SEL.delete(it.id); });
			ALL = ALL.filter(function (it) { return !set.has(it); }); hitCache = {}; tagCache = null; refresh(true);
			toast(G.plural(gone.length, 'file') + ' moved to the ' + (HOST.binName || 'bin') + '.');
			if (V.open) { if (!VIEW.length) closeViewer(); else show(Math.min(i, VIEW.length - 1), 1); }
		}, function (e) { toast('Could not delete: ' + ((e && e.message) || e), 5000); });
	}
	if (HOST && HOST.trash) { var tb = el('button', 'tu-btn tu-btn--ghost mg-sm', '🗑 Delete'); tb.type = 'button'; tb.id = 'mg-seltrash'; tb.onclick = function () { trash(selItems()); }; $('mg-selhide').after(tb); }
	if (HOST && HOST.share) { var sb = el('button', 'tu-btn tu-btn--ghost mg-sm', 'Share'); sb.type = 'button'; sb.id = 'mg-selshare'; sb.onclick = function () { var l = selItems(); if (l.length) HOST.share(l); }; $('mg-selhide').after(sb); }
	function viewerHide() {
		var it = V.it; if (!it) return;
		var on = !isHidden(it), i = V.i;
		setHidden([it], on);
		if (!VIEW.length) { closeViewer(); return; }
		show(Math.min(i, VIEW.length - 1), 1);
	}
	/* duplicates: only files of the same size can match; those are compared by SHA-256 (whole file up to 48 MB, else its first and last 4 MB) */
	var dupBusy = false;
	function hashOf(it) {
		if (it.hash) return Promise.resolve(it.hash);
		var M = 4 * 1048576, p = it.size <= 48 * 1048576 ? Promise.resolve(bytesOf(it, 0, it.size)) : Promise.all([bytesOf(it, 0, M), bytesOf(it, it.size - M, it.size)]).then(function (a) { var u = new Uint8Array(2 * M); u.set(new Uint8Array(a[0]), 0); u.set(new Uint8Array(a[1]), M); return u.buffer; });
		return p.then(function (buf) { return crypto.subtle.digest('SHA-256', buf); }).then(function (h) {
			var b = new Uint8Array(h), s = ''; for (var i = 0; i < 12; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16);
			it.hash = s; return s;
		}, function () { return null; });
	}
	function findDups() {
		if (dupBusy) return;
		if (!(window.crypto && crypto.subtle)) { toast('This browser cannot compare files here.'); return; }
		var cands = [].concat.apply([], G.sizeBuckets(ALL.filter(function (it) { return !isHidden(it); })));
		ALL.forEach(function (it) { delete it._dup; delete it._dupI; delete it._dupN; });
		if (!cands.length) { DUPN = 0; toast('No duplicates: no two files are the same size.'); refresh(); return; }
		dupBusy = true; var done = 0, i = 0, active = 0, gen = scanGen;
		progress('Comparing ' + cands.length.toLocaleString() + ' files of the same size…', 0);
		return new Promise(function (res) {
			function pump() {
				if (gen !== scanGen) { dupBusy = false; progress(null); return res(); }
				while (active < 3 && i < cands.length) { active++; hashOf(cands[i++]).then(function () { active--; done++; progress('Comparing files: ' + done.toLocaleString() + ' of ' + cands.length.toLocaleString(), done / cands.length); pump(); }); }
				if (!active && i >= cands.length) fin();
			}
			function fin() {
				dupBusy = false; progress(null);
				var sets = G.dupSets(cands), extra = 0, bytes = 0;
				sets.forEach(function (g, si) { g.forEach(function (it, j) { it._dup = si + 1; it._dupI = j; it._dupN = g.length; if (j) { extra++; bytes += it.size; } }); });
				DUPN = extra;
				if (!sets.length) { toast('No duplicates found among ' + ALL.length.toLocaleString() + ' files.'); refresh(); return res(); }
				$('mg-duptext').textContent = sets.length.toLocaleString() + (sets.length === 1 ? ' picture is' : ' pictures are') + ' here more than once: ' + G.plural(extra, 'extra copy').replace('copys', 'copies') + ', ' + G.fmtBytes(bytes) + '. The oldest copy of each is marked.';
				P.kind = 'dups'; refresh(); toTop();
				res();
			}
			pump();
		});
	}
	$('mg-duphide').onclick = function () {
		var extra = ALL.filter(function (it) { return it._dup && it._dupI > 0 && !isHidden(it); });
		DUPN = 0; ALL.forEach(function (it) { delete it._dup; delete it._dupI; delete it._dupN; });
		P.kind = 'all'; setHidden(extra, true);
		if (!extra.length) refresh();
	};
	$('mg-dupdone').onclick = function () { P.kind = 'all'; refresh(); };

	/* ================= the viewer ================= */
	var V = { open: false, i: -1, it: null, media: null, natW: 0, natH: 0, s: 1, x: 0, y: 0, rot: 0, fitS: 1, url: null, ab: {}, slide: false, rotMap: {} };
	var vw = null;
	function buildViewer() {
		if (vw) return vw;
		vw = el('div', 'mgv'); vw.id = 'mgv'; vw.setAttribute('role', 'dialog'); vw.setAttribute('aria-modal', 'true'); vw.setAttribute('aria-label', 'Photo viewer'); vw.tabIndex = -1;
		vw.innerHTML =
			'<div class="mgv-stage" id="mgv-stage"></div><button type="button" class="mgv-bigplay" id="mgv-bigplay" data-a="play" aria-label="Play" hidden>▶︎</button><div class="mgv-spin" id="mgv-spin"></div><div class="mgv-sbar" id="mgv-sbar"></div><div class="mgv-osd" id="mgv-osd"></div>' +
			'<div class="mgv-top">' +
			'<button type="button" class="mgv-b mgv-x" data-a="close" title="Close (Esc)" aria-label="Close">✕</button>' +
			'<div class="mgv-tt"><b id="mgv-name"></b><small id="mgv-sub"></small></div>' +
			'<button type="button" class="mgv-b mgv-heart mgv-hidesm" data-a="fav" title="Favourite (H)" aria-label="Favourite" aria-pressed="false">♥</button>' +
			'<button type="button" class="mgv-b" data-a="hide" id="mgv-hideb" title="Hide this file from the gallery (Delete). Nothing is deleted: it stays on your computer and is listed under Hidden." aria-label="Hide this file from the gallery">⊘<span class="mgv-hidesm"> Hide file</span></button>' +
			'<button type="button" class="mgv-b mgv-hidesm" data-a="rotl" title="Rotate left (Shift+R)" aria-label="Rotate left">⟲</button>' +
			'<button type="button" class="mgv-b" data-a="rotr" title="Rotate right (R)" aria-label="Rotate right">⟳</button>' +
			'<button type="button" class="mgv-b mgv-zoom" data-a="sizemenu" title="Size: fit, fill, 100%, custom" aria-haspopup="true" id="mgv-zoom">Fit</button>' +
			'<button type="button" class="mgv-b" data-a="slide" title="Slideshow (P)" aria-pressed="false" id="mgv-slide">▶︎<span class="mgv-hidesm"> Slideshow</span></button>' +
			'<button type="button" class="mgv-b mgv-hidesm" data-a="strip" title="Strip of thumbnails (T)" aria-pressed="false" id="mgv-stripb">▭</button>' +
			'<button type="button" class="mgv-b" data-a="info" title="Details (I)" aria-pressed="false" id="mgv-infob">ⓘ</button>' +
			'<button type="button" class="mgv-b" data-a="vbshow" id="mgv-vbshow" title="Show the video bar again (V)" hidden>▭<span class="mgv-hidesm"> Show video bar</span></button>' +
			'<button type="button" class="mgv-b mgv-hidesm" data-a="clean" title="Hide all the buttons, for a clean picture or a screenshot (U). Move the mouse and press Show controls to get them back." aria-label="Hide controls"><svg class="mgv-ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-3.1 4M6.6 6.6A16.6 16.6 0 0 0 2.5 12S6 19 12 19a9.8 9.8 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg><span class="mgv-hidesm"> Hide controls</span></button>' +
			'<button type="button" class="mgv-b mgv-fsb" data-a="fs" title="Full screen (F)" aria-label="Full screen">⛶</button>' +
			'<button type="button" class="mgv-b mgv-hidesm" data-a="help" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">?</button>' +
			'</div>' +
			'<div class="mgv-pop" id="mgv-sizepop" hidden role="menu">' +
			'<button type="button" role="menuitemradio" data-fit="fit">Fit to window <small>0</small></button>' +
			'<button type="button" role="menuitemradio" data-fit="edge">Edge to edge <small>E</small></button>' +
			'<button type="button" role="menuitemradio" data-fit="fill">Fill the window <small>crop</small></button>' +
			'<button type="button" role="menuitemradio" data-fit="actual">100% (actual pixels) <small>1</small></button>' +
			'<button type="button" role="menuitemradio" data-fit="custom">Custom size</button>' +
			'<label>Size <input type="number" id="mgv-pct" min="5" max="1600" step="5" value="100"> %</label>' +
			'<hr><label><input type="checkbox" id="mgv-noup"> Don\'t enlarge small pictures</label>' +
			'<hr><label>Slideshow every <input type="range" id="mgv-slsp" min="0" max="10" step="1"> <b id="mgv-slv"></b></label>' +
			'<label><input type="checkbox" id="mgv-vidfull"> Slideshow plays videos to the end</label>' +
			'</div>' +
			'<button type="button" class="mgv-nav mgv-prev" data-a="prev" aria-label="Previous">‹</button><button type="button" class="mgv-nav mgv-next" data-a="next" aria-label="Next">›</button>' +
			'<div class="mgv-vbar" id="mgv-vbar" hidden>' +
			'<div class="mgv-seek" id="mgv-seek"><span class="mgv-track"></span><span class="mgv-buf" id="mgv-buf"></span><span class="mgv-ab" id="mgv-ab" hidden></span><span class="mgv-done" id="mgv-done"></span><span class="mgv-knob" id="mgv-knob"></span><span class="mgv-hov" id="mgv-hov" hidden></span></div>' +
			'<div class="mgv-vrow">' +
			'<span class="mgv-grip" id="mgv-grip" title="Drag to move the bar anywhere (double-click: back to the bottom)" aria-hidden="true">⠿</span>' +
			'<button type="button" class="mgv-b" data-a="play" id="mgv-pp" title="Play / pause (Space, K)">▶︎</button>' +
			'<button type="button" class="mgv-b mgv-hidesm" data-a="fback" title="One frame back (,)">⏮︎</button><button type="button" class="mgv-b mgv-hidesm" data-a="ffwd" title="One frame forward (.)">⏭︎</button>' +
			'<span class="mgv-time" id="mgv-time">0:00 / 0:00</span>' +
			'<span class="mgv-sp"><button type="button" class="mgv-b" data-a="slower" title="Slower (S)">−</button><button type="button" class="mgv-b mgv-spv" data-a="speedmenu" id="mgv-spv" title="Speed: click for presets, R resets">1×</button><button type="button" class="mgv-b" data-a="faster" title="Faster (D)">+</button></span>' +
			'<span class="mgv-grow"></span>' +
			'<button type="button" class="mgv-b" data-a="seta" title="Loop start here (A)">A</button><button type="button" class="mgv-b" data-a="setb" title="Loop end here (B)">B</button><button type="button" class="mgv-b mgv-hidesm" data-a="clearab" title="Clear the A-B loop (C)" id="mgv-clab">✕AB</button>' +
			'<button type="button" class="mgv-b" data-a="loop" title="Repeat the whole video" aria-pressed="false" id="mgv-loop">🔁︎</button>' +
			'<button type="button" class="mgv-b" data-a="watch" title="Play it in MES Watch: speed, resume where you stopped, and the videos after it as Up next">▶︎<span class="mgv-hidesm"> Watch</span></button>' +
			'<span class="mgv-vol"><button type="button" class="mgv-b" data-a="mute" id="mgv-mute" title="Mute (M)">🔊</button><input type="range" id="mgv-vol" min="0" max="1" step="0.02" aria-label="Volume"></span>' +
			'<button type="button" class="mgv-b" data-a="shot" title="Screenshot of the whole frame (Shift+S): copied and saved as a PNG" aria-label="Screenshot of the whole frame"><svg class="mgv-ico" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/></svg></button>' +
			'<button type="button" class="mgv-b" data-a="shotbox" title="Screenshot of part of the frame: drag a box over the video" aria-label="Screenshot of part of the frame"><svg class="mgv-ico" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 7V3h4M17 3h4v4M21 17v4h-4M7 21H3v-4"/><rect x="8" y="8" width="8" height="8" rx="1" stroke-dasharray="2 2"/></svg></button>' +
			'<button type="button" class="mgv-b" data-a="vbmenu" id="mgv-vbmenu" title="Bar options: vertical, back to the bottom, hide, screenshots" aria-haspopup="true" aria-label="Bar options">⋯</button>' +
			'</div></div>' +
			'<div class="mgv-pop" id="mgv-speedpop" hidden role="menu" style="min-width:10em"></div>' +
			'<div class="mgv-pop" id="mgv-vbpop" hidden role="menu">' +
			'<button type="button" role="menuitem" data-vb="vert" id="mgv-vbvert"></button>' +
			'<button type="button" role="menuitem" data-vb="reset" id="mgv-vbreset">⤓ Put it back at the bottom</button>' +
			'<button type="button" role="menuitem" data-vb="hide">Hide this bar <small>V</small></button>' +
			'<hr><span class="mgv-poph">Screenshots</span>' +
			'<label><input type="checkbox" id="mgv-shotcopy"> Copy to the clipboard</label>' +
			'<label><input type="checkbox" id="mgv-shotsave"> Save a PNG file</label>' +
			'<hr><span class="mgv-poptip">Drag the bar by ⠿ (or any empty part of it) to put it anywhere.</span>' +
			'</div>' +
			'<div class="mgv-crop" id="mgv-crop" hidden><div class="mgv-cropbox" id="mgv-cropbox" hidden></div><div class="mgv-crophint">Drag a box over the part you want · <b>Esc</b> cancels</div></div>' +
			'<div class="mgv-flash" id="mgv-flash"></div>' +
			'<button type="button" class="mgv-showui" data-a="clean" title="Show the buttons again (U)"><svg class="mgv-ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-3.1 4M6.6 6.6A16.6 16.6 0 0 0 2.5 12S6 19 12 19a9.8 9.8 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg> Show controls</button>' +
			'<div class="mgv-strip" id="mgv-strip" hidden></div>' +
			'<aside class="mgv-info" id="mgv-info" aria-label="Details"></aside>' +
			'<div class="mgv-help" id="mgv-help" hidden><h3 style="margin-top:0">Keyboard shortcuts</h3><dl>' +
			'<dt>← → Home End</dt><dd>Previous, next, first, last</dd><dt>+ − 0 1</dt><dd>Zoom in, out, fit, 100%</dd><dt>Wheel, pinch, double-click</dt><dd>Zoom where you point; drag to look around</dd>' +
			'<dt>R / Shift+R</dt><dd>Rotate a photo (videos: R = normal speed)</dd><dt>P (Space for photos)</dt><dd>Slideshow</dd><dt>F, I, T, H</dt><dd>Full screen, details, thumbnail strip, favourite</dd><dt>1-5 with Alt</dt><dd>Star rating (Alt+0 clears)</dd>' +
			'<dt>Space / K</dt><dd>Play / pause a video</dd><dt>S / D</dt><dd>Slower / faster (0.25× to 4×)</dd><dt>R / G</dt><dd>Normal speed / back to your last speed</dd><dt>Z X / J L</dt><dd>Back / forward 5 s / 10 s</dd>' +
			'<dt>, .</dt><dd>One frame back / forward</dd><dt>A B C</dt><dd>A-B loop start, end, clear</dd><dt>M ↑ ↓</dt><dd>Mute, volume</dd><dt>Shift+S</dt><dd>Screenshot of the video frame</dd><dt>V</dt><dd>Hide / show the video bar</dd><dt>E</dt><dd>Edge to edge: fill the window, no gaps</dd><dt>U</dt><dd>Hide / show all the buttons</dd><dt>Esc</dt><dd>Close</dd></dl><button type="button" class="mgv-b" data-a="help">Close</button></div>';
		document.body.appendChild(vw);
		wireViewer();
		return vw;
	}
	function vq(id) { return document.getElementById(id); }
	var idleT = 0;
	function poke() { if (!vw) return; vw.classList.remove('mgv-idle'); clearTimeout(idleT); idleT = setTimeout(function () { if (V.open && !anyPopOpen() && !vw.classList.contains('mgv-info-open') && (V.clean || !(V.media && V.media.tagName === 'VIDEO' && V.media.paused))) vw.classList.add('mgv-idle'); }, V.slide ? 1600 : 3000); }
	var POPS = ['mgv-sizepop', 'mgv-speedpop', 'mgv-vbpop', 'mgv-help'];
	function anyPopOpen() { return POPS.some(function (id) { return !vq(id).hidden; }) || !vq('mgv-crop').hidden; }
	function closePops(keep) { POPS.forEach(function (id) { if (id !== keep && id !== 'mgv-help') vq(id).hidden = true; }); }
	function osd(text, ms) { var o = vq('mgv-osd'); o.textContent = text; o.classList.add('mgv-on'); clearTimeout(o._t); o._t = setTimeout(function () { o.classList.remove('mgv-on'); }, ms || 900); }
	/* a menu opens next to the button that opened it (the video bar can be anywhere, even vertical) */
	function placePop(pop, anchor) {
		if (!anchor) return;
		pop.style.right = 'auto'; pop.style.bottom = 'auto'; pop.style.transform = 'none'; pop.style.left = '0px'; pop.style.top = '0px';
		var r = anchor.getBoundingClientRect(), W = vw.clientWidth, H = vw.clientHeight, pw = pop.offsetWidth, ph = pop.offsetHeight, l, t;
		if (P.vbVert && anchor.closest('.mgv-vbar')) { l = r.left - pw - 10; if (l < 8) l = r.right + 10; t = r.top + r.height / 2 - ph / 2; }
		else { l = r.left + r.width / 2 - pw / 2; t = r.top - ph - 10; if (t < 8) t = r.bottom + 10; }
		pop.style.left = Math.max(8, Math.min(W - pw - 8, l)) + 'px'; pop.style.top = Math.max(8, Math.min(H - ph - 8, t)) + 'px';
	}

	function openViewer(i, fromTile) {
		if (i == null || i < 0 || !VIEW.length) return;
		buildViewer();
		var wasOpen = V.open;
		V.open = true; vw.classList.add('mgv-open');
		document.body.classList.add('mg-viewing'); document.documentElement.classList.add('mg-lock');
		vw.classList.toggle('mgv-info-open', !!P.info);
		vq('mgv-infob').setAttribute('aria-pressed', String(!!P.info));
		vq('mgv-stripb').setAttribute('aria-pressed', String(!!P.strip));
		if (!wasOpen) { V.returnFocus = document.activeElement; history.pushState && history.pushState({ mgv: 1 }, ''); }
		show(i, 0, fromTile);
		vw.focus({ preventScroll: true });
		poke();
	}
	function closeViewer(silent) {
		if (!V.open) return;
		stopSlide(); unload();
		V.open = false; vw.classList.remove('mgv-open', 'mgv-idle');
		document.body.classList.remove('mg-viewing'); document.documentElement.classList.toggle('mg-lock', !!P.fill && !$('mg-app').hidden);
		if (document.fullscreenElement === vw) document.exitFullscreen().catch(function () {});
		POPS.forEach(function (id) { vq(id).hidden = true; }); cropEnd(); setClean(false, true);
		if (!silent) {
			if (history.state && history.state.mgv) history.back();
			// bring the tile into view
			if (V.it && LAY && LAY.byId[V.it.id] != null) { var t = LAY.tiles[LAY.byId[V.it.id]], vt = viewTop(), vh = viewH(); if (t.y < vt || t.y + t.h > vt + vh) setTop(t.y - vh / 3); render(false); var n = rendered.get(V.it.id); if (n) n.focus({ preventScroll: true }); }
		}
	}
	window.addEventListener('popstate', function () { if (V.open) closeViewer(true); });
	function unload() {
		if (V.media) { if (V.media.tagName === 'VIDEO') { try { V.media.pause(); V.media.removeAttribute('src'); V.media.load(); } catch (e) {} } V.media.remove(); V.media = null; }
		if (V.url) { freeUrl(V.url); V.url = null; }
	}
	function viewerPlace() {
		var it = V.it, i = V.i;
		vq('mgv-name').textContent = it.name;
		vq('mgv-sub').textContent = (i + 1).toLocaleString() + ' of ' + VIEW.length.toLocaleString() + ' · ' + [G.fmtDate(G.dateOf(it), true), it.folder].filter(Boolean).join(' · ');
		vw.querySelector('[data-a=prev]').disabled = i === 0 && !V.slide; vw.querySelector('[data-a=next]').disabled = i === VIEW.length - 1 && !V.slide; syncStrip();
	}
	var loadGen = 0;
	function show(i, dir, fromTile) {
		if (!VIEW.length) return closeViewer();
		i = Math.max(0, Math.min(VIEW.length - 1, i));
		var it = VIEW[i], gen = ++loadGen, prev = V.media, prevUrl = V.url;
		V.i = i; V.it = it; V.rot = V.rotMap[it.id] || 0; V.ab = {}; V.media = null; V.url = null;
		vq('mgv-name').textContent = it.name;
		viewerPlace();
		syncFav();
		var hb = vq('mgv-hideb'), hid = isHidden(it);
		hb.innerHTML = hid ? '↺<span class="mgv-hidesm"> Show in gallery</span>' : '⊘<span class="mgv-hidesm"> Hide file</span>';
		hb.title = hid ? 'Show this file in the gallery again' : 'Hide this file from the gallery (Delete). Nothing is deleted: it stays on your computer and is listed under Hidden.';
		vq('mgv-vbar').hidden = !isAV(it); applyVbar();
		vq('mgv-bigplay').hidden = true; V.wantPlay = false;
		var stage = vq('mgv-stage'), oldMsg = stage.querySelector('.mgv-msg'); if (oldMsg) oldMsg.remove();
		// old picture slides / fades away
		if (prev) {
			if (prev.tagName === 'VIDEO') try { prev.pause(); } catch (e) {}
			prev.classList.remove('mgv-anim'); prev.classList.add('mgv-fade'); prev.style.opacity = '0';
			if (dir) prev.style.transform = prev.style.transform + ' translateX(' + (-dir * 60) + 'px)';
			setTimeout(function () { prev.remove(); if (prev.tagName === 'VIDEO') { try { prev.removeAttribute('src'); prev.load(); } catch (e) {} } if (prevUrl) freeUrl(prevUrl); }, 320);
		}
		vq('mgv-spin').classList.remove('mgv-on');
		var spinT = setTimeout(function () { if (gen === loadGen) vq('mgv-spin').classList.add('mgv-on'); }, 250);
		var url = '', m, setSrc = null;
		if (isAV(it)) {
			m = document.createElement('video'); m.className = 'mgv-media' + (it.kind === 'audio' ? ' mgv-audio' : ''); m.playsInline = true; m.preload = 'auto'; m.loop = !!P.loopAll;
			if (it.kind === 'audio') { var cov = thumbURL.get(it.id); if (cov) m.poster = cov; else audioThumb(it).then(function (r) { if (r && r.blob && m === V.media) { var cu = URL.createObjectURL(r.blob); setThumb(it, cu); m.poster = cu; } }); }
			m.volume = P.vol; m.muted = !!P.muted;
			V.wantPlay = true; setSrc = function () { m.src = url; startPlay(m); };
			m.addEventListener('loadedmetadata', function () {
				if (gen !== loadGen) return; clearTimeout(spinT); vq('mgv-spin').classList.remove('mgv-on');
				if (it.kind === 'audio' || !m.videoWidth) { V.natW = m.videoWidth || (it.kind === 'audio' ? 720 : 1280); V.natH = m.videoHeight || 720; } else { V.natW = m.videoWidth; V.natH = m.videoHeight; }
				it.dur = m.duration;
				placeNew(m, dir, fromTile); m.playbackRate = V.rate || 1; if (m.paused && V.wantPlay) startPlay(m); syncVideo();
			});
			m.addEventListener('playing', function once() { m.removeEventListener('playing', once); setTimeout(function () { thumbFromViewer(it, m); }, 400); });
			m.addEventListener('error', function () { if (gen !== loadGen) return; clearTimeout(spinT); vq('mgv-spin').classList.remove('mgv-on'); cantShow(it); });
			wireVideo(m);
		} else {
			m = new Image(); m.className = 'mgv-media'; m.decoding = 'async'; m.alt = it.name; m.draggable = false;
			// the thumbnail first (instant), the full picture replaces it when decoded
			var th = thumbURL.get(it.id), full = new Image();
			full.decoding = 'async';
			var ready = function () {
				if (gen !== loadGen) return; clearTimeout(spinT); vq('mgv-spin').classList.remove('mgv-on');
				V.natW = full.naturalWidth || 800; V.natH = full.naturalHeight || 600;
				if (m.parentNode && th) { m.src = url; sizeEl(m); fitNow(false, true); }
				else { m.src = url; placeNew(m, dir, fromTile); }
				if (!it.w) { it.w = V.natW; it.h = V.natH; }
				fillInfo(); preloadNext();
			};
			full.onload = function () { (full.decode ? full.decode() : Promise.resolve()).then(ready, ready); };
			full.onerror = function () { if (gen !== loadGen) return; clearTimeout(spinT); vq('mgv-spin').classList.remove('mgv-on'); if (m.parentNode) m.remove(); cantShow(it); };
			setSrc = function () { full.src = url; };
			if (th && it.w && it.h) { m.src = th; V.natW = it.w; V.natH = it.h; placeNew(m, dir, fromTile); }
		}
		V.media = m;
		if (it.file) { url = V.url = URL.createObjectURL(it.file); setSrc(); }
		else urlOf(it).then(function (u) { if (gen !== loadGen) { freeUrl(u); return; } url = V.url = u; setSrc(); }, function (e) { if (gen !== loadGen) return; clearTimeout(spinT); vq('mgv-spin').classList.remove('mgv-on'); cantShow(it, e && e.message); });
		syncStrip(); fillInfo();
		if (V.slide) slideTick();
	}
	function cantShow(it, why) {
		var msg = el('div', 'mgv-msg');
		var heic = /^(heic|heif)$/.test(it.ext), conv = it.kind === 'video', snd = it.kind === 'audio';
		msg.innerHTML = '<b>' + (conv ? 'This browser can\'t play this video' : snd ? 'This browser can\'t play this sound file' : 'This browser can\'t show this picture') + '</b>' + esc(it.name) + ' · ' + G.fmtBytes(it.size) + '<br>' + (why ? esc(why) + '<br>' : '') +
			(heic ? 'HEIC photos open in Safari. Other browsers need them converted to JPEG first.' : snd ? 'Open it in the <a href="/audio" target="_blank" rel="noopener">MES Audio Editor</a>, which reads more formats, or convert it to MP3.' : conv ? 'Convert it to MP4 with the <a href="/convert-video" target="_blank" rel="noopener">MES Video Converter</a>, then open it here.' : 'The file may be damaged or in a format browsers don\'t read.');
		vq('mgv-stage').appendChild(msg);
		if (V.slide) slideTick();
	}
	// a video whose thumbnail failed (iPhone) gets one from the viewer once it really plays
	function thumbFromViewer(it, m) {
		if (thumbURL.has(it.id) || !m.videoWidth || m !== V.media) return;
		drawThumb(m, m.videoWidth, m.videoHeight).then(function (r) {
			if (!r || !r.blob) return;
			iput('thumbs', G.thumbKey(it, TPX), { b: r.blob, w: r.w, h: r.h, dur: m.duration || 0 });
			it.nothumb = false; if (it.bad === 'video') it.bad = null;
			setThumb(it, URL.createObjectURL(r.blob)); var n = rendered.get(it.id); if (n) updateTile(n, it);
		}, function () {});
	}
	function startPlay(m) { var pr = m.play(); if (pr && pr.catch) pr.catch(function () { if (m === V.media) syncVideo(); }); }
	// phones held sideways: the controls float over the picture instead of shrinking it
	function isShort() { return Math.min(window.innerHeight, (window.visualViewport && window.visualViewport.height) || 1e9) <= 520; }
	// videos are laid out at their shown size (no scale()): phones draw a scaled-down full-size video element badly (wrong place, flicker, black)
	function xf(m, tx, ty, k) {
		k = k == null ? V.s : k;
		if (m.tagName === 'VIDEO') {
			m.style.setProperty('width', Math.max(1, V.natW * k) + 'px', 'important'); m.style.setProperty('height', Math.max(1, V.natH * k) + 'px', 'important');
			m.style.transform = 'translate(-50%,-50%) translate(' + tx + 'px,' + ty + 'px) rotate(' + V.rot + 'deg)';
		} else m.style.transform = 'translate(-50%,-50%) translate(' + tx + 'px,' + ty + 'px) rotate(' + V.rot + 'deg) scale(' + k + ')';
	}
	function sizeEl(m) { if (m.tagName === 'VIDEO') return; m.style.setProperty('width', V.natW + 'px', 'important'); m.style.setProperty('height', V.natH + 'px', 'important'); }
	function placeNew(m, dir, fromTile) {
		sizeEl(m); m.style.opacity = '0';
		vq('mgv-stage').appendChild(m);
		fitNow(false);
		var target = m.style.transform;
		if (fromTile && fromTile.getBoundingClientRect && m.tagName !== 'VIDEO') {
			// zoom out of the tile it was clicked on
			var r = fromTile.getBoundingClientRect(), sr = vw.getBoundingClientRect(), cx = r.left + r.width / 2 - (sr.left + sr.width / 2), cy = r.top + r.height / 2 - (sr.top + sr.height / 2);
			var k = Math.max(r.width / (V.natW || 1), r.height / (V.natH || 1));
			m.style.transform = 'translate(-50%,-50%) translate(' + cx + 'px,' + cy + 'px) rotate(' + V.rot + 'deg) scale(' + k + ')'; m.style.opacity = '0.6';
		} else if (dir) { m.style.transform = target + ' translateX(' + (dir * 60) + 'px)'; }
		void m.offsetWidth;
		m.classList.add(fromTile ? 'mgv-anim' : 'mgv-fade');
		m.style.transform = target; m.style.opacity = '1';
		setTimeout(function () { m.classList.remove('mgv-anim', 'mgv-fade'); }, 340);
	}
	function stageSize() {
		var s = vq('mgv-stage'); var w = s.clientWidth, h = s.clientHeight; if (vw.classList.contains('mgv-info-open') && w > 700) w -= Math.min(352, w * 0.86);
		var short = isShort(); vw.classList.toggle('mgv-short', short);
		if (short || P.fit === 'edge' || V.clean) return { w: Math.max(80, w), h: Math.max(80, h), off: 0 };
		var bottom = 0; if (!vq('mgv-strip').hidden) bottom += 74; if (V.it && isAV(V.it) && vbDocked()) bottom += vq('mgv-vbar').offsetHeight + 16 || 92;
		return { w: Math.max(80, w), h: Math.max(80, h - bottom - 56), off: -(bottom - 56) / 2 };
	}
	function fitNow(anim, keepZoom) {
		if (!V.media || !V.natW) return;
		var ss = stageSize(), dpr = window.devicePixelRatio || 1;
		var edge = P.fit === 'edge';   // edge to edge: as big as the whole window allows (small pictures enlarged too), bars float over it
		V.fitS = G.fitScale('fit', V.natW, V.natH, ss.w, ss.h, V.rot, { noUpscale: P.noUp && !edge });
		if (keepZoom && V.userZoom) { apply(anim); return; }
		V.s = G.fitScale(edge ? 'fit' : P.fit, V.natW, V.natH, ss.w, ss.h, V.rot, { dpr: dpr, pct: P.pct, noUpscale: P.noUp && !edge });
		V.x = 0; V.y = 0; V.userZoom = false;
		apply(anim);
	}
	function apply(anim) {
		var m = V.media; if (!m) return;
		var ss = stageSize(), c = G.clampPan(V.x, V.y, V.s, V.natW, V.natH, ss.w, ss.h, V.rot);
		V.x = c.x; V.y = c.y;
		var shiftX = vw.classList.contains('mgv-info-open') && vq('mgv-stage').clientWidth > 700 ? -Math.min(352, vq('mgv-stage').clientWidth * 0.86) / 2 : 0;
		if (anim) { m.classList.add('mgv-anim'); clearTimeout(m._at); m._at = setTimeout(function () { m.classList.remove('mgv-anim'); }, 300); }
		xf(m, V.x + shiftX, V.y + ss.off);
		m.classList.toggle('mgv-pix', V.s * (window.devicePixelRatio || 1) > 3);
		vq('mgv-stage').classList.toggle('mgv-fitted', V.s <= V.fitS * 1.01);
		var pct = Math.round(V.s * (window.devicePixelRatio || 1) * 100);
		vq('mgv-zoom').innerHTML = (!V.userZoom && P.fit === 'fit' ? '<span class="mgv-hidesm">Fit · </span>' : !V.userZoom && P.fit === 'fill' ? '<span class="mgv-hidesm">Fill · </span>' : !V.userZoom && P.fit === 'edge' ? '<span class="mgv-hidesm">Edge · </span>' : '') + pct + '%';
	}
	function zoomBy(f, px, py, anim) {
		var r = vq('mgv-stage').getBoundingClientRect(), ss = stageSize();
		var cx = px == null ? 0 : px - (r.left + r.width / 2), cy = py == null ? 0 : py - (r.top + r.height / 2) - ss.off;
		var z = G.zoomAbout(V.x, V.y, V.s, f, cx, cy, V.fitS * 0.25, 40);
		V.s = z.s; V.x = z.x; V.y = z.y; V.userZoom = true; apply(anim);
	}
	function go(d) {
		if (!VIEW.length) return;
		var j = G.nextIndex(V.i, VIEW.length, d, V.slide);
		if (j === V.i) { osd(d > 0 ? 'Last one' : 'First one'); return; }
		show(j, d);
	}
	function preloadNext() { var n = VIEW[V.i + 1]; if (n && n.kind === 'image' && !thumbURL.has(n.id) && !n.bad) needThumb(n), pumpThumbs(); }

	/* ---------- viewer input ---------- */
	function wireViewer() {
		vw.addEventListener('click', function (e) {
			var b = e.target.closest('[data-a]'); if (!b) return;
			act(b.dataset.a, b); poke();
		});
		vw.addEventListener('mousemove', poke, { passive: true });
		vq('mgv-sizepop').addEventListener('click', function (e) {
			var b = e.target.closest('[data-fit]'); if (!b) return;
			P.fit = b.dataset.fit; save(); syncSizePop(); syncStrip(); fitNow(true);
		});
		vq('mgv-pct').addEventListener('input', function () { var v = +this.value; if (v >= 5 && v <= 1600) { P.pct = v; P.fit = 'custom'; save(); syncSizePop(); fitNow(true); } });
		vq('mgv-noup').addEventListener('change', function () { P.noUp = this.checked; save(); fitNow(true); });
		vq('mgv-slsp').addEventListener('input', function () { P.slide = G.SLIDE[+this.value] || 4; save(); vq('mgv-slv').textContent = P.slide + ' s'; if (V.slide) slideTick(); });
		vq('mgv-vidfull').addEventListener('change', function () { P.vidFull = this.checked; save(); });
		vq('mgv-vol').addEventListener('input', function () { P.vol = +this.value; P.muted = P.vol === 0; save(); if (V.media && V.media.tagName === 'VIDEO') { V.media.volume = P.vol; V.media.muted = P.muted; } syncVideo(); });
		vq('mgv-speedpop').addEventListener('click', function (e) { var b = e.target.closest('[data-rate]'); if (!b) return; setRate(+b.dataset.rate); vq('mgv-speedpop').hidden = true; });
		vq('mgv-strip').addEventListener('click', function (e) { var b = e.target.closest('[data-vi]'); if (b) { var j = +b.dataset.vi; show(j, j > V.i ? 1 : -1); } });
		vq('mgv-info').addEventListener('click', function (e) {
			var s = e.target.closest('[data-star]'); if (s && V.it) { var n = +s.dataset.star, cur = starsOf(V.it).r || 0; setRating(V.it, { r: n === cur ? 0 : n }); fillInfo(); refreshTileOf(V.it); return; }
			if (e.target.closest('[data-heart]')) act('fav');
			var tq0 = e.target.closest('[data-tagq]'), tx = e.target.closest('[data-tagx]');
			if (tx && V.it) { dropTag([V.it], tx.dataset.tagx); fillInfo(); }
			else if (tq0) { var tv = tq0.dataset.tagq; closeViewer(); setQ(qv('tag', tv)); }
		});
		wireSeek(); wirePointer(); wireCrop();
		vq('mgv-info').addEventListener('submit', function (e) { e.preventDefault(); var inp = vq('mgv-tagin'), any = false; if (!V.it || !inp) return; inp.value.split(',').forEach(function (t) { if (addTag([V.it], t)) any = true; }); if (any) { fillTagList(); fillInfo(); vq('mgv-tagin').focus(); } });
		vq('mgv-info').addEventListener('focusin', function (e) { if (e.target.id === 'mgv-tagin') fillTagList(); });
		document.addEventListener('keydown', onKey, true);
		var rzT = 0, refit = function () { if (!V.open) return; cancelAnimationFrame(rzT); rzT = requestAnimationFrame(function () { applyVbar(); fitNow(false, true); syncStrip(); }); };
		window.addEventListener('resize', refit);
		if (window.visualViewport) window.visualViewport.addEventListener('resize', refit);
		window.addEventListener('orientationchange', function () { refit(); setTimeout(refit, 350); setTimeout(refit, 800); });
	}
	function refreshTileOf(it) { var n = rendered.get(it.id); if (n) updateTile(n, it); }
	function syncFav() { var b = vw.querySelector('[data-a=fav]'), f = !!starsOf(V.it).f; b.setAttribute('aria-pressed', String(f)); b.title = f ? 'Remove from favourites (H)' : 'Add to favourites (H)'; }
	function syncSizePop() {
		vq('mgv-sizepop').querySelectorAll('[data-fit]').forEach(function (b) { b.setAttribute('aria-checked', String(b.dataset.fit === P.fit)); });
		vq('mgv-pct').value = P.pct; vq('mgv-noup').checked = !!P.noUp;
		var si = G.SLIDE.indexOf(P.slide); vq('mgv-slsp').value = si < 0 ? 4 : si; vq('mgv-slv').textContent = P.slide + ' s'; vq('mgv-vidfull').checked = !!P.vidFull;
	}
	function act(a, b) {
		var m = V.media, isV = m && m.tagName === 'VIDEO';
		if (a === 'close') closeViewer();
		else if (a === 'prev') go(-1);
		else if (a === 'next') go(1);
		else if (a === 'fav') { var on = !rating(V.it).f; setRating(V.it, { f: on ? 1 : 0 }); syncFav(); fillInfo(); refreshTileOf(V.it); osd(on ? '♥ Favourite' : 'Not a favourite'); }
		else if (a === 'hide') viewerHide();
		else if (a === 'rotr' || a === 'rotl') { V.rot = ((V.rot + (a === 'rotr' ? 90 : -90)) % 360 + 360) % 360; V.rotMap[V.it.id] = V.rot; fitNow(true); }
		else if (a === 'sizemenu') { var p = vq('mgv-sizepop'); syncSizePop(); closePops('mgv-sizepop'); p.hidden = !p.hidden; }
		else if (a === 'clean') setClean(!V.clean);
		else if (a === 'vbshow') { P.vbHide = false; save(); applyVbar(); fitNow(true, true); }
		else if (a === 'slide') { if (V.slide) stopSlide(); else startSlide(); }
		else if (a === 'strip') { P.strip = !P.strip; save(); vq('mgv-stripb').setAttribute('aria-pressed', String(P.strip)); syncStrip(); fitNow(true, true); }
		else if (a === 'info') { P.info = !P.info; save(); vw.classList.toggle('mgv-info-open', P.info); vq('mgv-infob').setAttribute('aria-pressed', String(P.info)); fillInfo(); fitNow(true, true); }
		else if (a === 'fs') {
			var fsEl = document.fullscreenElement || document.webkitFullscreenElement;
			if (fsEl) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); }
			else if (vw.requestFullscreen || vw.webkitRequestFullscreen) {
				var pr = (vw.requestFullscreen || vw.webkitRequestFullscreen).call(vw);
				var lock = function () { if (isV && V.natW > V.natH && screen.orientation && screen.orientation.lock && matchMedia('(pointer:coarse)').matches) screen.orientation.lock('landscape').catch(function () {}); };
				if (pr && pr.then) pr.then(lock, function () { osd('Full screen is not allowed here'); }); else lock();
			}
			else if (isV && m.webkitEnterFullscreen) m.webkitEnterFullscreen();
			else osd('Full screen is not available in this browser');
		}
		else if (a === 'help') { vq('mgv-help').hidden = !vq('mgv-help').hidden; }
		else if (a === 'edit') editInPhoto();
		else if (a === 'watch') playInWatch();
		else if (a === 'opentab') { if (HOST && HOST.reveal) HOST.reveal(V.it); else urlOf(V.it).then(function (u) { window.open(u, '_blank', 'noopener'); setTimeout(function () { freeUrl(u); }, 60000); }); }
		else if (a === 'share') HOST.share([V.it]);
		else if (a === 'trash') trash([V.it]);
		else if (a === 'like') likeThis(V.it);
		else if (a === 'copyname') { (navigator.clipboard ? navigator.clipboard.writeText(V.it.path) : Promise.reject()).then(function () { osd('Name copied'); }, function () { osd('Could not copy'); }); }
		else if (!isV) return;
		else if (a === 'play') { if (m.paused) m.play().catch(function () {}); else m.pause(); }
		else if (a === 'slower') setRate(G.speedStep(m.playbackRate, -1));
		else if (a === 'faster') setRate(G.speedStep(m.playbackRate, 1));
		else if (a === 'speedmenu') {
			var sp = vq('mgv-speedpop'); sp.innerHTML = G.SPEEDS.slice().reverse().map(function (r) { return '<button type="button" role="menuitemradio" data-rate="' + r + '" aria-checked="' + (Math.abs(m.playbackRate - r) < 0.001) + '">' + G.fmtSpeed(r) + (r === 1 ? ' <small>normal</small>' : '') + '</button>'; }).join('');
			closePops('mgv-speedpop'); sp.hidden = !sp.hidden; if (!sp.hidden) placePop(sp, vq('mgv-spv'));
		}
		else if (a === 'vbmenu') { var vp = vq('mgv-vbpop'); closePops('mgv-vbpop'); syncVbPop(); vp.hidden = !vp.hidden; if (!vp.hidden) placePop(vp, vq('mgv-vbmenu')); }
		else if (a === 'shot') shoot(null);
		else if (a === 'shotbox') cropStart();
		else if (a === 'fback' || a === 'ffwd') frameStep(a === 'ffwd' ? 1 : -1);
		else if (a === 'seta' || a === 'setb') { V.ab = G.setAB(V.ab, a === 'seta' ? 'a' : 'b', m.currentTime, m.duration); syncVideo(); osd('Loop ' + (V.ab.a != null ? G.fmtTime(V.ab.a, true) : '…') + ' → ' + (V.ab.b != null ? G.fmtTime(V.ab.b, true) : '…')); }
		else if (a === 'clearab') { V.ab = {}; syncVideo(); osd('Loop cleared'); }
		else if (a === 'loop') { P.loopAll = !P.loopAll; save(); m.loop = P.loopAll; syncVideo(); osd(P.loopAll ? 'Repeat on' : 'Repeat off'); }
		else if (a === 'mute') { P.muted = !m.muted; if (!P.muted && P.vol === 0) P.vol = 0.6; m.muted = P.muted; m.volume = P.vol; save(); syncVideo(); }
	}
	function setRate(r) {
		var m = V.media; if (!m || m.tagName !== 'VIDEO') return;
		r = Math.min(4, Math.max(0.25, r)); m.playbackRate = r; V.rate = r; if (Math.abs(r - 1) > 0.001) { P.lastRate = r; save(); }
		try { m.preservesPitch = true; } catch (e) {}
		syncVideo(); osd(G.fmtSpeed(r));
	}
	function frameStep(d) {
		var m = V.media; m.pause();
		var fps = V.fps || 30;
		m.currentTime = Math.max(0, Math.min(m.duration || 0, m.currentTime + d / fps));
		osd((d > 0 ? '+1 frame ' : '−1 frame ') + G.fmtTime(m.currentTime, true));
	}
	function wireVideo(m) {
		m.addEventListener('timeupdate', function () { if (m !== V.media) return; var j = G.abCheck(m.currentTime, V.ab.a, V.ab.b); if (j != null && !m.paused) m.currentTime = j; syncVideo(); });
		m.addEventListener('play', function () { syncVideo(); poke(); }); m.addEventListener('pause', function () { syncVideo(); poke(); });
		m.addEventListener('progress', syncVideo); m.addEventListener('ratechange', syncVideo); m.addEventListener('volumechange', syncVideo);
		m.addEventListener('ended', function () { if (m === V.media && V.slide) go(1); });
		// frame rate guess from two presented frames, for frame stepping
		if (m.requestVideoFrameCallback) {
			var last = null, n = 0;
			var cb = function (now, md) { if (m !== V.media) return; if (last != null && md.mediaTime > last) { var f = 1 / (md.mediaTime - last); if (f > 5 && f < 241) V.fps = V.fps ? V.fps * 0.8 + f * 0.2 : f; } last = md.mediaTime; if (++n < 40) m.requestVideoFrameCallback(cb); };
			m.requestVideoFrameCallback(cb);
		}
		V.fps = 0;
	}
	var abLoopRaf = 0;
	function syncVideo() {
		var m = V.media; if (!m || m.tagName !== 'VIDEO' || !vw) return;
		var d = m.duration || 0, t = m.currentTime || 0, f = d ? t / d : 0;
		vq('mgv-pp').textContent = m.paused ? '▶︎' : '❚❚';
		if (!m.paused) V.noBig = false;
		vq('mgv-bigplay').hidden = !m.paused || m.ended && !m.loop && V.slide || V.noBig || !!crop;
		vq('mgv-time').textContent = G.fmtTime(t) + ' / ' + G.fmtTime(d);
		var sk = vq('mgv-seek'); sk.style.setProperty('--f', f.toFixed(5));
		try { var b = m.buffered; if (b.length) sk.style.setProperty('--b', Math.min(1, b.end(b.length - 1) / (d || 1)).toFixed(4)); } catch (e) {}
		vq('mgv-spv').textContent = G.fmtSpeed(m.playbackRate);
		vq('mgv-vol').value = m.muted ? 0 : m.volume;
		vq('mgv-mute').textContent = m.muted || m.volume === 0 ? '🔇' : m.volume < 0.5 ? '🔉' : '🔊';
		vq('mgv-loop').setAttribute('aria-pressed', String(!!m.loop));
		var ab = vq('mgv-ab'), has = V.ab.a != null && d;
		ab.hidden = !has; vq('mgv-clab').hidden = !has;
		if (has) { var b2 = V.ab.b != null ? V.ab.b : d; sk.style.setProperty('--a', (V.ab.a / d).toFixed(5)); sk.style.setProperty('--w', ((b2 - V.ab.a) / d).toFixed(5)); }
		// precise A-B loop: check every frame while playing (timeupdate is only ~4 per second)
		if (has && V.ab.b != null && !m.paused && !abLoopRaf) { abLoopRaf = requestAnimationFrame(function chk() { abLoopRaf = 0; if (m !== V.media || m.paused) return; var j = G.abCheck(m.currentTime, V.ab.a, V.ab.b); if (j != null) m.currentTime = j; abLoopRaf = requestAnimationFrame(chk); }); }
	}
	function wireSeek() {
		var sk = vq('mgv-seek'), drag = false;
		function tAt(e) { var r = sk.getBoundingClientRect(); return Math.max(0, Math.min(1, P.vbVert ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width)); }
		sk.addEventListener('pointerdown', function (e) { var m = V.media; if (!m || !m.duration) return; drag = true; sk.setPointerCapture(e.pointerId); m.currentTime = tAt(e) * m.duration; e.stopPropagation(); });
		sk.addEventListener('pointermove', function (e) {
			var m = V.media; if (!m || !m.duration) return; var f = tAt(e), h = vq('mgv-hov');
			h.hidden = false; h.style.left = P.vbVert ? '' : (f * 100) + '%'; h.style.top = P.vbVert ? (f * 100) + '%' : ''; h.textContent = G.fmtTime(f * m.duration);
			if (drag) m.currentTime = f * m.duration;
		});
		sk.addEventListener('pointerup', function () { drag = false; }); sk.addEventListener('pointerleave', function () { vq('mgv-hov').hidden = true; });
		vq('mgv-vbar').addEventListener('pointerdown', function (e) { e.stopPropagation(); });
		wireVbarDrag();
	}

	/* ---------- the video bar: drag it anywhere, vertical or horizontal, hide it ---------- */
	function vbDocked() { return !P.vbHide && !P.vbVert && !P.vbPos && !V.clean; }
	function applyVbar() {
		if (!vw) return;
		var vb = vq('mgv-vbar'), av = !!(V.it && isAV(V.it));
		vb.classList.add('mgv-notr');
		vb.classList.toggle('mgv-vert', !!P.vbVert);
		vb.classList.toggle('mgv-vbhide', !!P.vbHide);
		vq('mgv-vbshow').hidden = !(av && P.vbHide);
		if (P.vbPos && !vb.hidden && !P.vbHide) {
			vb.classList.add('mgv-moved');
			vb.style.left = '0px'; vb.style.top = '0px';
			var W = vw.clientWidth, H = vw.clientHeight, w = vb.offsetWidth, h = vb.offsetHeight;
			vb.style.left = Math.round(Math.max(0, W - w) * Math.max(0, Math.min(1, P.vbPos.x))) + 'px';
			vb.style.top = Math.round(Math.max(0, H - h) * Math.max(0, Math.min(1, P.vbPos.y))) + 'px';
		} else { vb.classList.remove('mgv-moved'); vb.style.left = ''; vb.style.top = ''; }
		var right = av && P.vbVert && !P.vbPos && !P.vbHide && !vb.hidden;
		vw.classList.toggle('mgv-vbright', right);
		if (right) vw.style.setProperty('--mv-nextR', (vb.offsetWidth + 26) + 'px');
		void vb.offsetWidth; requestAnimationFrame(function () { vb.classList.remove('mgv-notr'); });
	}
	function syncVbPop() {
		vq('mgv-vbvert').textContent = P.vbVert ? '⇔ Make it horizontal' : '⇕ Make it vertical';
		vq('mgv-vbreset').disabled = !P.vbVert && !P.vbPos;
		vq('mgv-shotcopy').checked = !!P.shotCopy; vq('mgv-shotsave').checked = !!P.shotSave;
	}
	function vbReset() { P.vbVert = false; P.vbPos = null; P.vbHide = false; save(); applyVbar(); syncVideo(); fitNow(true, true); }
	function wireVbarDrag() {
		var vb = vq('mgv-vbar'), d = null;
		vb.addEventListener('pointerdown', function (e) {
			if (e.button && e.button !== 0) return;
			if (e.target.closest('button, input, .mgv-seek, a') ) return;
			var r = vb.getBoundingClientRect();
			d = { id: e.pointerId, x: e.clientX, y: e.clientY, l: r.left, t: r.top, w: r.width, h: r.height, moved: false };
			try { vb.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault();
		});
		vb.addEventListener('pointermove', function (e) {
			if (!d || e.pointerId !== d.id) return;
			var dx = e.clientX - d.x, dy = e.clientY - d.y;
			if (!d.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
			if (!d.moved) { d.moved = true; vb.classList.add('mgv-moved', 'mgv-dragging'); }
			var W = vw.clientWidth, H = vw.clientHeight;
			vb.style.left = Math.max(0, Math.min(W - d.w, d.l + dx)) + 'px'; vb.style.top = Math.max(0, Math.min(H - d.h, d.t + dy)) + 'px';
			poke();
		});
		function up(e) {
			if (!d || e.pointerId !== d.id) return;
			var was = d; d = null; vb.classList.remove('mgv-dragging');
			if (!was.moved) return;
			var W = vw.clientWidth, H = vw.clientHeight, r = vb.getBoundingClientRect();
			P.vbPos = { x: W > r.width ? r.left / (W - r.width) : 0, y: H > r.height ? r.top / (H - r.height) : 0 }; save();
			applyVbar(); fitNow(true, true);
		}
		vb.addEventListener('pointerup', up); vb.addEventListener('pointercancel', up);
		vq('mgv-grip').addEventListener('dblclick', vbReset);
		vq('mgv-vbpop').addEventListener('click', function (e) {
			var b = e.target.closest('[data-vb]'); if (!b) return;
			var a = b.dataset.vb; vq('mgv-vbpop').hidden = true;
			if (a === 'vert') { P.vbVert = !P.vbVert; P.vbPos = null; save(); applyVbar(); syncVideo(); fitNow(true, true); osd(P.vbVert ? 'Vertical bar · drag ⠿ to move it' : 'Horizontal bar'); }
			else if (a === 'reset') { vbReset(); osd('Bar back at the bottom'); }
			else if (a === 'hide') { P.vbHide = true; save(); applyVbar(); fitNow(true, true); osd('Video bar hidden · V or the ▭ button shows it', 1800); }
		});
		vq('mgv-shotcopy').addEventListener('change', function () { P.shotCopy = this.checked; save(); });
		vq('mgv-shotsave').addEventListener('change', function () { P.shotSave = this.checked; save(); });
	}
	/* hide every button (clean picture, screenshots); a small "Show controls" button appears when the mouse moves */
	function setClean(on, quiet) {
		if (!vw) return;
		V.clean = !!on; vw.classList.toggle('mgv-clean', V.clean);
		closePops();
		if (quiet) return;
		syncStrip(); fitNow(true, true);
		osd(V.clean ? 'Buttons hidden · U or move the mouse to get them back' : 'Buttons back', V.clean ? 1800 : 900);
		poke();
	}

	/* ---------- screenshots of the video frame: whole frame, or a box dragged over it; copied to the clipboard and / or saved as a PNG ---------- */
	function frameCanvas() {
		var m = V.media; if (!m || m.tagName !== 'VIDEO' || !m.videoWidth) return null;
		var w = m.videoWidth, h = m.videoHeight, r = ((V.rot % 360) + 360) % 360, sw = r % 180 ? h : w, sh = r % 180 ? w : h;
		var c = document.createElement('canvas'); c.width = sw; c.height = sh;
		var x = c.getContext('2d'); x.translate(sw / 2, sh / 2); x.rotate(r * Math.PI / 180); x.drawImage(m, -w / 2, -h / 2, w, h);
		return c;
	}
	function shotName(part) {
		var m = V.media, t = m ? m.currentTime || 0 : 0, mm = Math.floor(t / 60), ss = t - mm * 60;
		return String(V.it.name).replace(/\.[^.]+$/, '') + '_' + mm + 'm' + (ss < 10 ? '0' : '') + ss.toFixed(2).replace('.', 's') + (part ? '_part' : '') + '.png';
	}
	function shoot(box) {
		var full = frameCanvas();
		if (!full) { osd('The video has no picture yet'); return; }
		var c = full;
		if (box) {
			var sx = Math.round(box.x0 * full.width), sy = Math.round(box.y0 * full.height), sw = Math.max(1, Math.round((box.x1 - box.x0) * full.width)), sh = Math.max(1, Math.round((box.y1 - box.y0) * full.height));
			c = document.createElement('canvas'); c.width = sw; c.height = sh; c.getContext('2d').drawImage(full, sx, sy, sw, sh, 0, 0, sw, sh);
		}
		if (!P.shotCopy && !P.shotSave) P.shotSave = true;
		var name = shotName(!!box), size = c.width + '×' + c.height;
		var blobP = new Promise(function (res, rej) { c.toBlob(function (b) { b ? res(b) : rej(); }, 'image/png'); });
		var copyP = P.shotCopy && navigator.clipboard && window.ClipboardItem ? navigator.clipboard.write([new ClipboardItem({ 'image/png': blobP })]).then(function () { return true; }, function () { return false; }) : Promise.resolve(null);
		// no big play icon over the frame after a screenshot (it stays hidden until the video plays again)
		V.noBig = true; vq('mgv-bigplay').hidden = true;
		var fl = vq('mgv-flash'); fl.classList.remove('mgv-on'); void fl.offsetWidth; fl.classList.add('mgv-on');
		Promise.all([blobP, copyP]).then(function (a) {
			var saved = false;
			if (P.shotSave || a[1] === false) { var u = URL.createObjectURL(a[0]), ln = document.createElement('a'); ln.href = u; ln.download = name; document.body.appendChild(ln); ln.click(); ln.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 30000); saved = true; }
			var msg = a[1] === true && saved ? 'Copied and saved' : a[1] === true ? 'Copied to the clipboard' : a[1] === false ? 'Could not copy, saved' : 'Saved';
			osd('Screenshot: ' + msg + ' · ' + size, 2200);
		}, function () { osd('Could not make the screenshot'); });
	}
	var crop = null;
	function cropStart() {
		var m = V.media; if (!m || m.tagName !== 'VIDEO' || !m.videoWidth) { osd('The video has no picture yet'); return; }
		closePops(); crop = { play: !m.paused }; V.noBig = true; vq('mgv-bigplay').hidden = true;
		m.pause();
		var ov = vq('mgv-crop'); ov.hidden = false; vq('mgv-cropbox').hidden = true;
	}
	function cropEnd() { if (!vw) return; vq('mgv-crop').hidden = true; var c = crop; crop = null; if (c && c.play && V.media && V.media.tagName === 'VIDEO') V.media.play().catch(function () {}); }
	function wireCrop() {
		var ov = vq('mgv-crop'), bx = vq('mgv-cropbox'), d = null;
		function rectOf(e) { var x0 = Math.min(d.x, e.clientX), y0 = Math.min(d.y, e.clientY); return { l: x0, t: y0, w: Math.abs(e.clientX - d.x), h: Math.abs(e.clientY - d.y) }; }
		ov.addEventListener('pointerdown', function (e) { if (e.button && e.button !== 0) return; e.stopPropagation(); try { ov.setPointerCapture(e.pointerId); } catch (x) {} d = { x: e.clientX, y: e.clientY }; bx.hidden = false; bx.style.cssText = 'left:' + e.clientX + 'px;top:' + e.clientY + 'px;width:0;height:0'; });
		ov.addEventListener('pointermove', function (e) { if (!d) return; var r = rectOf(e); bx.style.cssText = 'left:' + r.l + 'px;top:' + r.t + 'px;width:' + r.w + 'px;height:' + r.h + 'px'; bx.dataset.size = Math.round(r.w) + ' × ' + Math.round(r.h); });
		ov.addEventListener('pointerup', function (e) {
			if (!d) return; var r = rectOf(e); d = null;
			if (r.w < 8 || r.h < 8) { bx.hidden = true; osd('Drag a bigger box (Esc cancels)'); return; }
			var mb = V.media.getBoundingClientRect();
			var x0 = Math.max(0, (r.l - mb.left) / mb.width), y0 = Math.max(0, (r.t - mb.top) / mb.height), x1 = Math.min(1, (r.l + r.w - mb.left) / mb.width), y1 = Math.min(1, (r.t + r.h - mb.top) / mb.height);
			if (x1 - x0 < 0.002 || y1 - y0 < 0.002) { bx.hidden = true; osd('The box is outside the video'); return; }
			shoot({ x0: x0, y0: y0, x1: x1, y1: y1 });
			cropEnd();
		});
	}
	function wirePointer() {
		var st = vq('mgv-stage'), pts = new Map(), start = null, pinch = null, lastTap = 0, moved = false;
		st.addEventListener('pointerdown', function (e) {
			if (e.button && e.button !== 0) return;
			st.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
			closePops();
			if (pts.size === 2) { var a = Array.from(pts.values()); pinch = { d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), s: V.s, x: V.x, y: V.y, cx: (a[0].x + a[1].x) / 2, cy: (a[0].y + a[1].y) / 2 }; start = null; return; }
			start = { x: e.clientX, y: e.clientY, vx: V.x, vy: V.y, zoomed: V.s > V.fitS * 1.01, t: Date.now() }; moved = false;
		});
		st.addEventListener('pointermove', function (e) {
			if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
			if (pinch && pts.size >= 2) {
				var a = Array.from(pts.values()), d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), cx = (a[0].x + a[1].x) / 2, cy = (a[0].y + a[1].y) / 2;
				var r = st.getBoundingClientRect(), ss = stageSize(), px = pinch.cx - (r.left + r.width / 2), py = pinch.cy - (r.top + r.height / 2) - ss.off;
				var z = G.zoomAbout(pinch.x, pinch.y, pinch.s, d / pinch.d, px, py, V.fitS * 0.5, 40);
				V.s = z.s; V.x = z.x + (cx - pinch.cx); V.y = z.y + (cy - pinch.cy); V.userZoom = true; apply(false); moved = true; return;
			}
			if (!start) return;
			var dx = e.clientX - start.x, dy = e.clientY - start.y;
			if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
			if (start.zoomed) { V.x = start.vx + dx; V.y = start.vy + dy; st.classList.add('mgv-drag'); apply(false); }
			else if (V.media && moved) {
				// swipe: the picture follows the finger
				var ss = stageSize();
				var down = dy > 0 && Math.abs(dy) > Math.abs(dx);
				xf(V.media, down ? 0 : dx, (down ? dy : 0) + ss.off, V.s * (down ? Math.max(0.6, 1 - dy / 1200) : 1));
			}
		});
		function end(e) {
			pts.delete(e.pointerId); st.classList.remove('mgv-drag');
			if (pinch) { if (pts.size < 2) { pinch = null; start = null; if (V.s < V.fitS) fitNow(true); } return; }
			if (!start) return;
			var dx = e.clientX - start.x, dy = e.clientY - start.y, s0 = start; start = null;
			if (!s0.zoomed && moved) {
				if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) { go(dx < 0 ? 1 : -1); return; }
				if (dy > 110 && Math.abs(dy) > Math.abs(dx)) { closeViewer(); return; }
				apply(true); return;
			}
			if (!moved && e.type === 'pointerup') {
				var now = Date.now();
				if (now - lastTap < 320) { lastTap = 0; dbl(e.clientX, e.clientY); }
				else { lastTap = now; var tap = e; setTimeout(function () { if (lastTap && Date.now() - lastTap >= 300) { lastTap = 0; if (V.media && V.media.tagName === 'VIDEO' && tap.pointerType === 'mouse') act('play'); else vw.classList.toggle('mgv-idle'); } }, 330); }
			}
		}
		st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end);
		function dbl(x, y) {
			if (V.s > V.fitS * 1.05 || V.userZoom) { V.userZoom = false; fitNow(true); return; }
			var target = Math.max(V.fitS * 2.5, 1 / (window.devicePixelRatio || 1));
			zoomBy(target / V.s, x, y, true);
		}
		st.addEventListener('wheel', function (e) {
			e.preventDefault();
			if (e.ctrlKey || e.metaKey || !e.shiftKey) { var f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0018)); zoomBy(f, e.clientX, e.clientY, false); }
			poke();
		}, { passive: false });
	}
	function onKey(e) {
		if (!V.open) return;
		var tag = (e.target.tagName || '').toLowerCase(); if (tag === 'input' && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
		var k = e.key, m = V.media, isV = m && m.tagName === 'VIDEO', handled = true;
		if (e.ctrlKey || e.metaKey) return;
		if (e.altKey && /^Digit[0-5]$/.test(e.code || '')) { var nr = +e.code.slice(5); setRating(V.it, { r: nr }); fillInfo(); refreshTileOf(V.it); osd(nr ? '★'.repeat(nr) : 'No stars'); e.preventDefault(); e.stopPropagation(); return; }
		switch (k) {
			case 'Escape': if (!vq('mgv-crop').hidden) cropEnd(); else if (anyPopOpen()) { POPS.forEach(function (id) { vq(id).hidden = true; }); } else if (V.clean) setClean(false); else if (!document.fullscreenElement) closeViewer(); else handled = false; break;
			case 'e': case 'E': P.fit = P.fit === 'edge' ? 'fit' : 'edge'; save(); syncStrip(); fitNow(true); osd(P.fit === 'edge' ? 'Edge to edge' : 'Fit to window'); break;
			case 'u': case 'U': setClean(!V.clean); break;
			case 'ArrowLeft': if (isV && e.shiftKey) seekBy(-5); else go(-1); break;
			case 'ArrowRight': if (isV && e.shiftKey) seekBy(5); else go(1); break;
			case 'PageUp': go(-1); break; case 'PageDown': go(1); break;
			case 'Home': show(0, -1); break; case 'End': show(VIEW.length - 1, 1); break;
			case '+': case '=': zoomBy(1.25); break;
			case '-': case '_': zoomBy(0.8); break;
			case '0': P.fit = 'fit'; save(); fitNow(true); break;
			case '1': P.fit = 'actual'; save(); fitNow(true); break;
			case 'f': case 'F': act('fs'); break;
			case 'i': case 'I': act('info'); break;
			case 't': case 'T': act('strip'); break;
			case 'h': case 'H': act('fav'); break;
			case 'Delete': case 'Backspace': e.preventDefault(); act('hide'); break;
			case '?': act('help'); break;
			case 'p': case 'P': act('slide'); break;
			case ' ': if (isV) act('play'); else act('slide'); break;
			case 'r': case 'R': if (isV && !e.shiftKey) setRate(1); else act(e.shiftKey ? 'rotl' : 'rotr'); break;
			default:
				if (!isV) { handled = false; break; }
				switch (k.toLowerCase()) {
					case 'k': act('play'); break;
					case 's': if (e.shiftKey) shoot(null); else setRate(G.speedStep(m.playbackRate, -1)); break;
					case 'v': if (P.vbHide) act('vbshow'); else { P.vbHide = true; save(); applyVbar(); fitNow(true, true); osd('Video bar hidden · V shows it'); } break;
					case 'd': setRate(G.speedStep(m.playbackRate, 1)); break;
					case 'g': setRate(Math.abs(m.playbackRate - 1) < 0.001 ? (P.lastRate || 1.5) : 1); break;
					case 'z': seekBy(-5); break; case 'x': seekBy(5); break;
					case 'j': seekBy(-10); break; case 'l': seekBy(10); break;
					case ',': frameStep(-1); break; case '.': frameStep(1); break;
					case 'a': act('seta'); break; case 'b': act('setb'); break; case 'c': act('clearab'); break;
					case 'm': act('mute'); break;
					case 'arrowup': P.vol = Math.min(1, (m.muted ? 0 : m.volume) + 0.05); P.muted = false; m.muted = false; m.volume = P.vol; save(); osd('Volume ' + Math.round(P.vol * 100) + '%'); break;
					case 'arrowdown': P.vol = Math.max(0, m.volume - 0.05); m.volume = P.vol; save(); osd('Volume ' + Math.round(P.vol * 100) + '%'); break;
					default: handled = false;
				}
		}
		if (handled) { e.preventDefault(); e.stopPropagation(); poke(); }
	}
	function seekBy(s) { var m = V.media; if (!m || !m.duration) return; m.currentTime = Math.max(0, Math.min(m.duration, m.currentTime + s)); osd((s > 0 ? '+' : '−') + Math.abs(s) + ' s'); }

	/* ---------- slideshow ---------- */
	var slideT = 0, slideStart = 0, slideRaf = 0;
	function startSlide() { V.slide = true; vq('mgv-slide').setAttribute('aria-pressed', 'true'); vq('mgv-slide').firstChild.textContent = '❚❚'; osd('Slideshow · every ' + P.slide + ' s'); slideTick(); poke(); }
	function stopSlide() { if (!vw) return; V.slide = false; clearTimeout(slideT); cancelAnimationFrame(slideRaf); vq('mgv-sbar').style.width = '0'; vq('mgv-slide').setAttribute('aria-pressed', 'false'); vq('mgv-slide').firstChild.textContent = '▶︎'; }
	function slideTick() {
		clearTimeout(slideT); cancelAnimationFrame(slideRaf);
		if (!V.slide) return;
		var it = V.it;
		if (it && isAV(it) && P.vidFull && !it.bad) { vq('mgv-sbar').style.width = '0'; return; }   // 'ended' moves on
		var ms = P.slide * 1000; slideStart = performance.now();
		(function bar() { var f = Math.min(1, (performance.now() - slideStart) / ms); vq('mgv-sbar').style.width = (f * 100) + '%'; if (f < 1 && V.slide) slideRaf = requestAnimationFrame(bar); })();
		slideT = setTimeout(function () { if (V.slide) go(1); }, ms);
	}

	/* ---------- filmstrip ---------- */
	function stripHas(id) { var s = vq('mgv-strip'); return s && !!s.querySelector('[data-id="' + id + '"]'); }
	function syncStrip() {
		var on = !!P.strip && P.fit !== 'edge' && !V.clean;
		var s = vq('mgv-strip'); s.hidden = !on; vw.style.setProperty('--mv-stripH', on ? '74px' : '0px');
		if (!on) return;
		var a = Math.max(0, V.i - 30), b = Math.min(VIEW.length, V.i + 31), h = '';
		for (var j = a; j < b; j++) { var it = VIEW[j], u = thumbURL.get(it.id); h += '<button type="button" data-vi="' + j + '" data-id="' + it.id + '" class="' + (j === V.i ? 'mgv-cur' : '') + '" aria-label="' + esc(it.name) + '">' + (u ? '<img alt="" src="' + u + '">' : '') + '</button>'; if (!u && !it.bad) needThumbStrip(it); }
		s.innerHTML = h;
		var cur = s.querySelector('.mgv-cur'); if (cur) s.scrollLeft = cur.offsetLeft - s.clientWidth / 2 + cur.offsetWidth / 2;
	}
	var stripQ = [];
	function needThumbStrip(it) { if (stripQ.indexOf(it) < 0) stripQ.push(it); if (stripQ.length === 1) setTimeout(runStripQ, 50); }
	function runStripQ() { var it = stripQ.shift(); if (!it) return; if (thumbURL.has(it.id)) return runStripQ(); getThumb(it).then(function (u) { if (u) setThumb(it, u); runStripQ(); }, runStripQ); }
	function stripThumb(it) { var b = vq('mgv-strip') && vq('mgv-strip').querySelector('[data-id="' + it.id + '"]'); if (b && !b.firstChild) b.innerHTML = '<img alt="" src="' + thumbURL.get(it.id) + '">'; }

	/* ---------- info panel ---------- */
	var exifCache = new Map();
	function fillInfo() {
		if (!vw || !V.it || !vw.classList.contains('mgv-info-open')) return;
		var it = V.it, r = starsOf(it), m = V.media, rows = [];
		rows.push(['Type', (it.kind === 'video' ? 'Video' : it.kind === 'audio' ? 'Sound' : 'Photo') + ' · ' + (it.ext || '?').toUpperCase()]);
		rows.push(['Size', G.fmtBytes(it.size)]);
		var w = it.w || V.natW, h = it.h || V.natH;
		if (it.kind === 'video' && m && m.videoWidth) { w = m.videoWidth; h = m.videoHeight; }
		if (w && h && it.kind !== 'audio') rows.push(['Dimensions', w + ' × ' + h + (it.kind === 'image' ? ' · ' + G.mp(w, h) : '')]);
		if (isAV(it) && it.dur) rows.push(['Length', G.fmtDur(it.dur)]);
		if (it.kind === 'video' && V.fps) rows.push(['Frame rate', '≈ ' + Math.round(V.fps) + ' fps']);
		if (it.taken) rows.push(['Taken', G.fmtDate(it.taken, true)]);
		else if (it.named) rows.push(['Date in name', G.fmtDate(it.named, true)]);
		if (it.mtime) rows.push(['Changed', G.fmtDate(it.mtime, true)]);
		if (it.place) rows.push(['Place', [it.place.city, it.place.admin, it.place.country].filter(Boolean).join(', ')]);
		if (it.cam && it.kind === 'video') rows.push(['Camera', it.cam]);
		var stars = '';
		for (var s = 1; s <= 5; s++) stars += '<button type="button" data-star="' + s + '" class="' + ((r.r || 0) >= s ? 'mgv-lit' : '') + '" aria-label="' + s + ' star' + (s > 1 ? 's' : '') + '">★</button>';
		var html = '<h3>' + esc(it.name) + '</h3><div class="mgv-path">' + esc((rootName ? rootName + '/' : '') + it.path) + '</div>' +
			'<div class="mgv-rate">' + stars + '<button type="button" data-heart="1" class="mgv-heart2' + (r.f ? ' mgv-lit' : '') + '" aria-label="Favourite">♥</button></div>' +
			'<dl>' + rows.map(function (x) { return '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd>'; }).join('') + '</dl>' +
			'<div class="mgv-sec">Tags</div><div class="mgv-tags">' + tagsOf(it).map(function (t) { return '<span class="mgv-tag"><button type="button" data-tagq="' + esc(t) + '" title="Show everything with this tag">' + esc(t) + '</button><button type="button" data-tagx="' + esc(t) + '" aria-label="Remove the tag ' + esc(t) + '">✕</button></span>'; }).join('') +
			'<form id="mgv-tagform"><input type="text" id="mgv-tagin" list="mg-taglist" data-native-list="1" placeholder="Add a tag…" maxlength="40" autocomplete="off" aria-label="Add a tag"><button type="submit" class="mgv-b">Add</button></form></div>' +
			'<div class="mgv-acts">' + (it.kind !== 'audio' ? '<button type="button" class="mgv-b" data-a="like">≈ More like this</button>' : '') + (HOST && HOST.share ? '<button type="button" class="mgv-b" data-a="share">Share</button>' : '') + (HOST && HOST.trash ? '<button type="button" class="mgv-b" data-a="trash">🗑 Delete</button>' : '') + (it.kind === 'image' ? '<button type="button" class="mgv-b" data-a="edit">✎ Edit in Photo Editor</button>' : '<button type="button" class="mgv-b" data-a="watch">▶︎ Play in Watch</button>' + (it.kind === 'audio' ? '<a class="mgv-b" href="/audio" target="_blank" rel="noopener" style="text-decoration:none">✂ Audio Editor</a>' : '<a class="mgv-b" href="/video" target="_blank" rel="noopener" style="text-decoration:none">✂ Video Editor</a>')) +
			'<button type="button" class="mgv-b" data-a="opentab">' + (HOST ? HOST.revealName || '↗ Open with another app' : '↗ Open in a new tab') + '</button><button type="button" class="mgv-b" data-a="copyname">Copy name</button></div>' +
			'<div id="mgv-exif"></div>';
		vq('mgv-info').innerHTML = html;
		if (it.kind === 'image' && X) loadExif(it);
	}
	function loadExif(it) {
		var done = function (ex) {
			if (V.it !== it || !vq('mgv-exif')) return;
			if (!ex || !ex.rows || !ex.rows.length) { vq('mgv-exif').innerHTML = '<div class="mgv-sec">Camera</div><p style="color:var(--mv-muted);font-size:0.9em">No camera data (EXIF) in this file.</p>'; return; }
			var want = ['Camera make', 'Camera model', 'Lens model', 'Focal length', 'Focal length (35 mm)', 'Aperture (f-number)', 'Exposure time', 'ISO', 'Exposure bias', 'Flash', 'Software', 'Orientation'];
			var pick = []; want.forEach(function (n) { ex.rows.forEach(function (r) { if (r.name === n && !pick.some(function (p) { return p[0] === n; })) pick.push([n, r.value]); }); });
			var h = '<div class="mgv-sec">Camera</div><dl>' + pick.map(function (p) { return '<dt>' + esc(p[0]) + '</dt><dd>' + esc(p[1]) + '</dd>'; }).join('') + '</dl>';
			if (ex.gps) h += '<div class="mgv-sec">Location</div><p style="font-size:0.9em">' + ex.gps.lat.toFixed(5) + ', ' + ex.gps.lon.toFixed(5) + ' · <a href="https://www.openstreetmap.org/?mlat=' + ex.gps.lat + '&mlon=' + ex.gps.lon + '#map=15/' + ex.gps.lat + '/' + ex.gps.lon + '" target="_blank" rel="noopener">map</a></p>';
			h += '<p style="font-size:0.85em"><a href="/exif-viewer" target="_blank" rel="noopener">All metadata in the EXIF Viewer ↗</a></p>';
			vq('mgv-exif').innerHTML = h;
		};
		if (exifCache.has(it.id)) return done(exifCache.get(it.id));
		bytesOf(it, 0, 393216).then(function (b) { var ex = null; try { if (/^(heic|heif)$/.test(it.ext)) b = MT.heicExif(new Uint8Array(b)) || b; ex = X.parse(b); } catch (e) {} exifCache.set(it.id, ex); done(ex); }, function () { done(null); });
	}
	/* Play in Watch: opens mes.fm/watch in a new tab and hands it this video plus the videos after it (in the order shown) through a
	   BroadcastChannel. Files go over as File objects / file handles, which are not copied, so even huge videos open at once. */
	var watchCh = null, watchWait = {};
	function playInWatch() {
		var it = V.it; if (!isAV(it)) return;
		var start = VIEW.indexOf(it), list = [];
		for (var j = start < 0 ? 0 : start; j < VIEW.length && list.length < 200; j++) { var x = VIEW[j]; if (x && isAV(x) && x.file) list.push({ f: x.file, h: x.fh || null }); }
		if (!list.length) list.push({ f: it.file, h: it.fh || null });
		var m = V.media, at = m && m.tagName === 'VIDEO' ? Math.floor(m.currentTime || 0) : 0;
		if (m && m.pause) try { m.pause(); } catch (e) {}
		if (HOST && HOST.watch) { var hl = VIEW.slice(Math.max(0, start)).filter(isAV).slice(0, 200); HOST.watch(hl.length ? hl : [it], at); return; }
		if (typeof BroadcastChannel === 'undefined') { toast('This browser can\'t hand files to another tab. Open mes.fm/watch and drop the video there.', 6000); return; }
		var id = Math.random().toString(36).slice(2, 10);
		watchWait[id] = { list: list, at: at, t: Date.now() };
		if (!watchCh) {
			watchCh = new BroadcastChannel('mes-gallery-watch');
			watchCh.onmessage = function (e) {
				var d = e.data || {}, w = d.want && watchWait[d.want]; if (!w) return;
				try { watchCh.postMessage({ id: d.want, list: w.list, at: w.at }); } catch (x) { watchCh.postMessage({ id: d.want, err: 1 }); }
				delete watchWait[d.want];
			};
		}
		var win = window.open('/watch?from=gallery&id=' + id, '_blank');
		if (!win) { delete watchWait[id]; toast('The browser blocked the new tab. Allow pop-ups for mes.fm, or open mes.fm/watch and drop the video there.', 6500); return; }
		toast(list.length > 1 ? 'Opening in Watch, with the next ' + (list.length - 1) + ' video' + (list.length > 2 ? 's' : '') + ' as Up next' : 'Opening in Watch', 3500);
	}
	/* Edit in Photo Editor: copy the picture (PNG) to the clipboard inside the click, open the editor; Ctrl+V there pastes it */
	function editInPhoto() {
		var it = V.it, img = V.media;
		if (!it || !img || img.tagName !== 'IMG') return;
		var w = V.natW, h = V.natH, pngP = new Promise(function (res, rej) {
			var c = document.createElement('canvas'); c.width = w; c.height = h;
			var full = new Image(); full.onload = function () { c.getContext('2d').drawImage(full, 0, 0, w, h); c.toBlob(function (b) { b ? res(b) : rej(); }, 'image/png'); }; full.onerror = rej; full.src = V.url;
		});
		var copied = (navigator.clipboard && window.ClipboardItem) ? navigator.clipboard.write([new ClipboardItem({ 'image/png': pngP })]) : Promise.reject();
		var win = window.open('/photo', '_blank');
		copied.then(function () { toast('Picture copied. In the Photo Editor press Ctrl+V (⌘V on a Mac) to paste it in.', 6000); },
			function () { toast('Could not copy the picture. In the Photo Editor use File → Open and pick ' + it.name + '.', 6500); });
		if (!win) toast('The browser blocked the new tab: open mes.fm/photo yourself.');
	}

	/* ---------- demo: made-up pictures (and a short video where the browser can record one) ---------- */
	$('mg-demo').onclick = function () {
		var b = this; b.disabled = true; b.textContent = 'Making sample pictures…';
		makeDemo().then(function (files) {
			b.disabled = false; b.textContent = '✨ Try it with sample pictures';
			var gen = begin('Sample pictures');
			addItems(files.map(function (o) { return mkItem(o.f, o.rel, false); }), gen);
			finish(gen);
		});
	};
	function makeDemo() {
		var sizes = [[1600, 1067], [1067, 1600], [1600, 900], [1200, 1200], [1600, 1200], [900, 1600], [2400, 800], [1500, 1000]];
		var folders = ['Holiday', 'Holiday', 'Garden', 'Garden', 'Kids', 'Screenshots'], out = [], now = Date.now(), seq = Promise.resolve();
		function rnd(n) { var x = Math.sin(n * 9301 + 49297) * 233280; return x - Math.floor(x); }
		for (var i = 0; i < 42; i++) (function (i) {
			seq = seq.then(function () {
				var s = sizes[i % sizes.length], c = document.createElement('canvas'); c.width = s[0] / 2; c.height = s[1] / 2;
				var x = c.getContext('2d'), h1 = Math.floor(rnd(i) * 360), h2 = (h1 + 40 + rnd(i + 7) * 80) % 360;
				var g = x.createLinearGradient(0, 0, c.width, c.height); g.addColorStop(0, 'hsl(' + h1 + ',70%,60%)'); g.addColorStop(1, 'hsl(' + h2 + ',65%,32%)');
				x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
				x.fillStyle = 'hsla(' + ((h1 + 180) % 360) + ',80%,85%,0.85)'; x.beginPath(); x.arc(c.width * (0.25 + rnd(i + 3) * 0.5), c.height * (0.2 + rnd(i + 5) * 0.3), Math.min(c.width, c.height) * 0.12, 0, 7); x.fill();
				x.fillStyle = 'rgba(0,0,0,0.28)'; x.beginPath(); x.moveTo(0, c.height); for (var k = 0; k <= 8; k++) x.lineTo(c.width * k / 8, c.height * (0.62 + rnd(i * 10 + k) * 0.22)); x.lineTo(c.width, c.height); x.fill();
				x.fillStyle = 'rgba(255,255,255,0.9)'; x.font = 'bold ' + Math.round(c.height / 9) + 'px sans-serif'; x.fillText('#' + (i + 1), c.width * 0.05, c.height * 0.14);
				return new Promise(function (res) { c.toBlob(function (bl) {
					var day = now - Math.floor(i / 3) * 86400000 * (3 + (i % 4)), d = new Date(day), nm = 'IMG_' + d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2) + '_' + (100000 + i * 731) + '.jpg';
					var fo = folders[i % folders.length];
					out.push({ f: new File([bl], fo === 'Screenshots' ? 'Screenshot ' + (i + 1) + '.jpg' : nm, { type: 'image/jpeg', lastModified: day }), rel: fo + '/' + (fo === 'Screenshots' ? 'Screenshot ' + (i + 1) + '.jpg' : nm) });
					res();
				}, 'image/jpeg', 0.86); });
			});
		})(i);
		return seq.then(function () { return demoVideo().then(function (v) { if (v) out.push({ f: v, rel: 'Holiday/clip.webm' }); return out; }); });
	}
	function demoVideo() {
		if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return Promise.resolve(null);
		return new Promise(function (res) {
			var c = document.createElement('canvas'); c.width = 640; c.height = 360; var x = c.getContext('2d'), st = c.captureStream(30), rec, chunks = [], t0 = performance.now();
			try { rec = new MediaRecorder(st, { mimeType: MediaRecorder.isTypeSupported('video/webm') ? 'video/webm' : '' }); } catch (e) { return res(null); }
			rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
			rec.onstop = function () { res(chunks.length ? new File(chunks, 'clip.webm', { type: 'video/webm', lastModified: Date.now() - 86400000 }) : null); };
			var iv = setInterval(function () {
				var t = (performance.now() - t0) / 1000;
				var g = x.createLinearGradient(0, 0, 640, 360); g.addColorStop(0, 'hsl(' + (t * 60 % 360) + ',70%,55%)'); g.addColorStop(1, 'hsl(' + ((t * 60 + 120) % 360) + ',70%,30%)');
				x.fillStyle = g; x.fillRect(0, 0, 640, 360); x.fillStyle = '#fff'; x.beginPath(); x.arc(320 + Math.cos(t * 2) * 200, 180 + Math.sin(t * 3) * 110, 34, 0, 7); x.fill();
				x.font = 'bold 34px sans-serif'; x.fillText(t.toFixed(2) + ' s', 24, 50);
			}, 33);
			rec.start(250);
			setTimeout(function () { clearInterval(iv); try { rec.stop(); } catch (e) { res(null); } }, 3200);
			setTimeout(function () { res(null); }, 8000);
		});
	}

	/* debug hook for testing in a hidden pane */
	if (HOST && HOST.ready) HOST.ready({ open: openHost, toast: toast, progress: progress, closeViewer: closeViewer, hide: function () { begin(''); $('mg-app').hidden = true; $('mg-start').hidden = false; }, count: function () { return ALL.length; }, find: function (hid) { return ALL.filter(function (x) { return x.hid === hid; })[0]; } });
	if (window.MES_GALLERY_DEBUG || /[?&]debug=1/.test(location.search)) window.MESGalleryDebug = { all: function () { return ALL; }, view: function () { return VIEW; }, lay: function () { return LAY; }, openHost: openHost, ai: function () { return { s: AIS, n: EMB.size, emb: EMB, text: textV }; }, V: V, P: P, open: openViewer, refresh: refresh, render: render, act: function (a) { act(a); }, urls: function (list) { return Promise.all(list.map(function (u) { return fetch(u).then(function (r) { return r.blob(); }).then(function (b) { return new File([b], u.split('/').pop(), { type: b.type || '', lastModified: Date.now() }); }); })).then(function (fs) { fromFileList(fs, 'Test files'); }); } };
	if (/[?&]debug=1/.test(location.search) && /[?&]urls=/.test(location.search)) window.MESGalleryDebug.urls(decodeURIComponent(location.search.match(/[?&]urls=([^&]+)/)[1]).split(','));
})();
