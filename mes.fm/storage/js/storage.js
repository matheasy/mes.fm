/* MES Storage Analyzer core (pure; runs in the browser, in the scan Web Worker and in node:
   require('./tool_apps_src/storage/lib.js')). Nothing here reads file contents: sizes come from File.size.

   The scan result ("raw") is a flat list of nodes where a parent always comes before its children:
     { names: [string], parent: Int32Array (-1 for the root), isDir: Uint8Array, size: Float64Array (own bytes, 0 for folders),
       mtime: Float64Array (ms, 0 = unknown), files: [File|null] (kept for the opt-in duplicate check), errors: [{path, why}] }
   build(raw) turns that into a model with folder totals, a child list per folder (biggest first) and a type per file. */
var MESStorage = (function () {
	'use strict';

	/* ---------- scanning a FileSystemDirectoryHandle ----------
	   scanHandle is SELF-CONTAINED (no outside references) because its source text also runs as the Web Worker
	   (see WORKER_SRC). opt: { onProgress(p), cancelled() -> bool, maxDepth (64), concurrency (16), keepFiles (true) }.
	   Folders are read breadth first by a small pool of async workers, so every child gets a bigger index than its parent. */
	async function scanHandle(root, opt) {
		opt = opt || {};
		var names = [], parent = [], isDir = [], size = [], mtime = [], files = [], errors = [];
		var maxDepth = opt.maxDepth || 64, pool = opt.concurrency || 16, keep = opt.keepFiles !== false;
		var nFiles = 0, nDirs = 1, bytes = 0, lastPost = 0, path = root.name || 'folder';
		names.push(root.name || 'folder'); parent.push(-1); isDir.push(1); size.push(0); mtime.push(0); files.push(null);
		var queue = [{ h: root, i: 0, d: 0, p: root.name || 'folder' }], head = 0, active = 0, stop = false;
		function now() { return Date.now(); }
		function progress(force) {
			var t = now();
			if (!force && t - lastPost < 120) return;
			lastPost = t;
			if (opt.onProgress) opt.onProgress({ files: nFiles, dirs: nDirs, bytes: bytes, path: path, errors: errors.length });
		}
		function add(name, par, dir, sz, mt, file) {
			names.push(name); parent.push(par); isDir.push(dir ? 1 : 0); size.push(sz); mtime.push(mt); files.push(keep ? file : null);
			return names.length - 1;
		}
		async function readDir(job) {
			var fileHandles = [];
			path = job.p;
			try {
				for await (var h of job.h.values()) {
					if (opt.cancelled && opt.cancelled()) { stop = true; return; }
					if (h.kind === 'directory') {
						if (job.d + 1 > maxDepth) { errors.push({ path: job.p + '/' + h.name, why: 'Too deep (more than ' + maxDepth + ' levels): skipped, in case of a link loop' }); continue; }
						var di = add(h.name, job.i, true, 0, 0, null); nDirs++;
						queue.push({ h: h, i: di, d: job.d + 1, p: job.p + '/' + h.name });
					} else if (h.kind === 'file') fileHandles.push(h);
				}
			} catch (e) {
				errors.push({ path: job.p, why: (e && e.name === 'NotAllowedError' ? 'No permission to read this folder' :
					e && e.name === 'NotFoundError' ? 'Folder disappeared while scanning' : 'Could not read this folder') + (e && e.name ? ' (' + e.name + ')' : '') });
			}
			for (var k = 0; k < fileHandles.length; k += 32) {
				if (opt.cancelled && opt.cancelled()) { stop = true; return; }
				var part = fileHandles.slice(k, k + 32);
				var got = await Promise.all(part.map(function (fh) {
					return fh.getFile().then(function (f) { return f; }, function (e) { return { __err: e }; });
				}));
				for (var j = 0; j < got.length; j++) {
					var f = got[j];
					if (f && f.__err) {
						errors.push({ path: job.p + '/' + part[j].name, why: 'Could not read the size' + (f.__err && f.__err.name ? ' (' + f.__err.name + ')' : '') });
						add(part[j].name, job.i, false, 0, 0, null);
					} else {
						add(part[j].name, job.i, false, f.size || 0, f.lastModified || 0, f);
						bytes += f.size || 0;
					}
					nFiles++;
				}
				progress(false);
			}
			progress(false);
		}
		await new Promise(function (resolve) {
			function next() {
				if (stop) { if (!active) resolve(); return; }
				while (active < pool && head < queue.length) {
					var job = queue[head]; queue[head++] = null; active++;
					readDir(job).then(function () { active--; next(); }, function () { active--; next(); });
				}
				if (!active && head >= queue.length) resolve();
			}
			next();
		});
		if (stop) return null;
		progress(true);
		return { names: names, parent: Int32Array.from(parent), isDir: Uint8Array.from(isDir), size: Float64Array.from(size),
			mtime: Float64Array.from(mtime), files: files, errors: errors };
	}

	/* the Web Worker: receives {cmd:'scan', handle, maxDepth}, posts {type:'progress'|'done'|'error'|'cancelled'} */
	var WORKER_SRC = 'var scanHandle = ' + scanHandle.toString() + ';\n' +
		'var cancel = false;\n' +
		'onmessage = function (e) { var m = e.data;\n' +
		'  if (m.cmd === "cancel") { cancel = true; return; }\n' +
		'  if (m.cmd === "scan") { cancel = false;\n' +
		'    scanHandle(m.handle, { maxDepth: m.maxDepth, onProgress: function (p) { postMessage({ type: "progress", p: p }); }, cancelled: function () { return cancel; } })\n' +
		'      .then(function (r) { if (!r) { postMessage({ type: "cancelled" }); return; }\n' +
		'        postMessage({ type: "done", r: r }, [r.parent.buffer, r.isDir.buffer, r.size.buffer, r.mtime.buffer]); },\n' +
		'        function (err) { postMessage({ type: "error", message: String(err && err.message || err) }); });\n' +
		'  }\n' +
		'};\n';

	/* ---------- building from a list of paths (<input webkitdirectory> and dropped folders without handles) ----------
	   items: [{ path: 'top/a/b.txt', size, mtime, file, dir: bool }]. The first path part is the root folder's name.
	   Empty folders only show up when the list includes them as dir items (an <input webkitdirectory> never does). */
	function fromPaths(items, rootName) {
		var names = [], parent = [], isDir = [], size = [], mtime = [], files = [], dirIndex = Object.create(null);
		var root = rootName || (items.length ? String(items[0].path).split('/')[0] : 'folder');
		names.push(root); parent.push(-1); isDir.push(1); size.push(0); mtime.push(0); files.push(null); dirIndex[''] = 0;
		function dirOf(parts, upto) {
			var key = '', p = 0;
			for (var i = 0; i < upto; i++) {
				key += (i ? '/' : '') + parts[i];
				var hit = dirIndex[key];
				if (hit === undefined) {
					names.push(parts[i]); parent.push(p); isDir.push(1); size.push(0); mtime.push(0); files.push(null);
					hit = dirIndex[key] = names.length - 1;
				}
				p = hit;
			}
			return p;
		}
		for (var k = 0; k < items.length; k++) {
			var it = items[k], parts = String(it.path).split('/').filter(Boolean);
			if (parts.length && parts[0] === root) parts.shift();
			if (!parts.length) continue;
			if (it.dir) { dirOf(parts, parts.length); continue; }
			var p = dirOf(parts, parts.length - 1);
			names.push(parts[parts.length - 1]); parent.push(p); isDir.push(0); size.push(it.size || 0); mtime.push(it.mtime || 0); files.push(it.file || null);
		}
		/* folders are created on first sight, so a folder can get its index after one of its own files only when a path skips
		   levels, which dirOf never does: parents always come first */
		return { names: names, parent: Int32Array.from(parent), isDir: Uint8Array.from(isDir), size: Float64Array.from(size),
			mtime: Float64Array.from(mtime), files: files, errors: [] };
	}

	/* ---------- file types ---------- */
	var CATS = [
		{ k: 'video', name: 'Video', color: '#e11d48', ext: 'mp4 m4v mov mkv avi wmv flv webm mpg mpeg m2ts mts ts 3gp vob ogv trec camrec tscproj' },
		{ k: 'image', name: 'Pictures', color: '#2563eb', ext: 'jpg jpeg png gif webp heic heif bmp tif tiff svg raw cr2 cr3 nef arw dng orf rw2 psd xcf ai eps ico avif jxl mesproj' },
		{ k: 'audio', name: 'Audio', color: '#9333ea', ext: 'mp3 wav flac aac m4a ogg opus wma aiff aif mid midi alac amr' },
		{ k: 'doc', name: 'Documents', color: '#16a34a', ext: 'pdf doc docx xls xlsx xlsm ppt pptx odt ods odp rtf txt md csv tsv epub mobi pages numbers key tex log json xml yaml yml html htm' },
		{ k: 'archive', name: 'Archives & disk images', color: '#ca8a04', ext: 'zip rar 7z tar gz tgz bz2 xz zst iso dmg img vhd vhdx vmdk qcow2 cab' },
		{ k: 'code', name: 'Code', color: '#0891b2', ext: 'js mjs cjs ts tsx jsx py rb go rs java kt c h cpp hpp cc cs php swift m mm sh bat ps1 css scss less vue svelte sql r jl lua pl ipynb' },
		{ k: 'app', name: 'Apps & installers', color: '#ea580c', ext: 'exe msi app apk aab ipa pkg deb rpm appimage jar dll so dylib sys bin wasm' },
		{ k: 'data', name: 'Databases & caches', color: '#64748b', ext: 'db sqlite sqlite3 mdb accdb dat cache tmp bak old swp lock idx pack pyc class o obj' },
		{ k: 'other', name: 'Other', color: '#94a3b8', ext: '' }
	];
	var EXT_CAT = Object.create(null);
	CATS.forEach(function (c, i) { c.ext.split(' ').forEach(function (e) { if (e) EXT_CAT[e] = i; }); });
	var OTHER = CATS.length - 1;
	/* lower-case extension without the dot; '' when there is none. Dot-files (.gitignore) have no extension. */
	function ext(name) {
		var s = String(name), i = s.lastIndexOf('.');
		if (i <= 0 || i === s.length - 1) return '';
		var e = s.slice(i + 1).toLowerCase();
		return e.length > 12 || /\s/.test(e) ? '' : e;
	}
	function catOf(e) { var c = EXT_CAT[e]; return c === undefined ? OTHER : c; }

	/* ---------- the model ---------- */
	function build(raw) {
		var n = raw.names.length, par = raw.parent, dir = raw.isDir;
		var total = new Float64Array(n), files = new Uint32Array(n), dirs = new Uint32Array(n), newest = new Float64Array(n), depth = new Uint16Array(n);
		var extId = new Int32Array(n).fill(-1), cat = new Uint8Array(n), exts = [], extIx = Object.create(null);
		for (var i = 0; i < n; i++) {
			total[i] = raw.size[i]; newest[i] = raw.mtime[i];
			if (!dir[i]) {
				files[i] = raw.cnt ? raw.cnt[i] : 1;   /* cnt: a "(120 small files)" line stands for many files, a line from the sizes command for none */
				var e = ext(raw.names[i]), x = extIx[e];
				if (x === undefined) { x = extIx[e] = exts.length; exts.push(e); }
				extId[i] = x; cat[i] = catOf(e);
			}
			if (i > 0) depth[i] = depth[par[i]] + 1;
		}
		for (i = n - 1; i > 0; i--) {
			var p = par[i];
			total[p] += total[i]; files[p] += files[i]; dirs[p] += dir[i] ? dirs[i] + 1 : 0;
			if (newest[i] > newest[p]) newest[p] = newest[i];
		}
		/* children lists (CSR), biggest first */
		var count = new Uint32Array(n + 1);
		for (i = 1; i < n; i++) count[par[i] + 1]++;
		for (i = 0; i < n; i++) count[i + 1] += count[i];
		var start = count.slice(0, n + 1), fill = count.slice(0, n), kids = new Int32Array(Math.max(0, n - 1));
		for (i = 1; i < n; i++) kids[fill[par[i]]++] = i;
		for (i = 0; i < n; i++) {
			var a = start[i], b = start[i + 1];
			if (b - a > 1) {
				var sub = Array.prototype.slice.call(kids, a, b).sort(function (u, v) { return total[v] - total[u] || (raw.names[u] < raw.names[v] ? -1 : 1); });
				for (var j = 0; j < sub.length; j++) kids[a + j] = sub[j];
			}
		}
		return { n: n, names: raw.names, parent: par, isDir: dir, size: raw.size, mtime: raw.mtime, fileObj: raw.files || [], errors: raw.errors || [], rest: raw.rest || null,
			total: total, files: files, dirs: dirs, newest: newest, depth: depth, extId: extId, cat: cat, exts: exts, start: start, kids: kids };
	}
	function children(m, i) { return Array.prototype.slice.call(m.kids, m.start[i], m.start[i + 1]); }
	function pathOf(m, i) { var p = []; while (i >= 0) { p.push(m.names[i]); i = m.parent[i]; } return p.reverse().join('/'); }
	function ancestors(m, i) { var p = []; while (i >= 0) { p.push(i); i = m.parent[i]; } return p.reverse(); }
	function isInside(m, i, root) { while (i >= 0) { if (i === root) return true; i = m.parent[i]; } return false; }

	/* biggest n items of an index list by key (a simple bounded insertion; fine for n <= a few hundred) */
	function topN(ids, key, n) {
		var out = [];
		for (var k = 0; k < ids.length; k++) {
			var id = ids[k], v = key(id);
			if (out.length === n && v <= key(out[n - 1])) continue;
			var lo = 0, hi = out.length;
			while (lo < hi) { var mid = (lo + hi) >> 1; if (key(out[mid]) >= v) lo = mid + 1; else hi = mid; }
			out.splice(lo, 0, id); if (out.length > n) out.pop();
		}
		return out;
	}
	/* sums of small files (m.rest) are not files: they count in the type totals (sums = true) but never show in a list of files */
	function fileIds(m, root, sums) {
		var out = [];
		for (var i = 0; i < m.n; i++) if (!m.isDir[i] && (sums || !m.rest || !m.rest[i]) && (root === 0 || root == null || isInside(m, i, root))) out.push(i);
		return out;
	}
	/* cat (optional) = only this file type (index in CATS) */
	function largestFiles(m, n, root, cat) {
		var ids = fileIds(m, root); if (cat >= 0) ids = ids.filter(function (i) { return m.cat[i] === cat; });
		return topN(ids, function (i) { return m.size[i]; }, n || 50);
	}

	/* bytes and counts per category and per extension, under root */
	function byType(m, root) {
		var cats = CATS.map(function (c, i) { return { i: i, k: c.k, name: c.name, color: c.color, bytes: 0, count: 0 }; });
		var ex = Object.create(null);
		var ids = fileIds(m, root, true);
		for (var k = 0; k < ids.length; k++) {
			var i = ids[k], c = cats[m.cat[i]], e = m.exts[m.extId[i]];
			c.bytes += m.size[i]; c.count += m.files[i];
			var r = ex[e] || (ex[e] = { ext: e, cat: m.cat[i], bytes: 0, count: 0, biggest: i });
			r.bytes += m.size[i]; r.count += m.files[i]; if (m.size[i] > m.size[r.biggest]) r.biggest = i;
		}
		var list = Object.keys(ex).map(function (k) { return ex[k]; }).sort(function (a, b) { return b.bytes - a.bytes; });
		return { cats: cats.filter(function (c) { return c.count || c.bytes; }).sort(function (a, b) { return b.bytes - a.bytes; }), exts: list };
	}

	/* files at least minBytes big and not changed for at least days days, biggest first */
	function oldLarge(m, minBytes, days, nowMs, n, root) {
		var cut = nowMs - days * 864e5;
		var ids = fileIds(m, root).filter(function (i) { return m.size[i] >= minBytes && m.mtime[i] > 0 && m.mtime[i] <= cut; });
		var bytes = 0; ids.forEach(function (i) { bytes += m.size[i]; });
		return { count: ids.length, bytes: bytes, top: topN(ids, function (i) { return m.size[i]; }, n || 200) };
	}

	/* folders with no files anywhere inside (their sub-folders are empty too). Only the outermost one of a chain is listed. */
	function emptyFolders(m, root) {
		var out = [];
		for (var i = 1; i < m.n; i++) {
			if (m.isDir[i] && m.files[i] === 0 && !(m.parent[i] > 0 && m.files[m.parent[i]] === 0) && (root == null || root === 0 || isInside(m, i, root))) out.push(i);
		}
		return out;
	}

	/* Android keeps binned files in place as ".trashed-<unix seconds>-<name>" for 30 days: they still take space. -> {name, until (ms)} or null */
	function binned(name) { var x = /^\.trashed-(\d{9,11})-(.+)$/.exec(name); return x ? { name: x[2], until: +x[1] * 1000 } : null; }
	/* which one of a set of identical files to keep: not one named like a copy, then the oldest, then the shortest path */
	function keepOne(m, ids) {
		function key(i) { var n = m.names[i]; return [/(\bcopy\b|copie|kopie|copia|\(\d+\)|[-_]\d\.\w+$|~\d)/i.test(n) ? 1 : 0, m.mtime[i] || Infinity, pathOf(m, i).length]; }
		return ids.slice().sort(function (a, b) { var x = key(a), y = key(b); return x[0] - y[0] || (x[1] === y[1] ? 0 : x[1] - y[1]) || x[2] - y[2] || a - b; })[0];
	}
	/* sets (of identical files) in which every single copy is picked */
	function setsAllPicked(groups, picked) { return groups.filter(function (g) { return g.ids.every(function (i) { return picked.has(i); }); }); }

	/* duplicate candidates: files of exactly the same size (>= minBytes). Groups sorted by the space a clean-up would free. */
	function sameSizeGroups(m, minBytes, root) {
		var by = new Map(), ids = fileIds(m, root);
		for (var k = 0; k < ids.length; k++) {
			var i = ids[k], s = m.size[i];
			if (s < (minBytes || 1) || binned(m.names[i])) continue;   // a file in the bin is not a copy you still have
			var g = by.get(s); if (g) g.push(i); else by.set(s, [i]);
		}
		var out = [];
		by.forEach(function (g, s) { if (g.length > 1) out.push({ size: s, ids: g, waste: s * (g.length - 1) }); });
		return out.sort(function (a, b) { return b.waste - a.waste; });
	}
	/* split a same-size group by content hash: hashes = { id: hex|null }. Returns groups of >= 2 with equal hashes. */
	function splitByHash(group, hashes) {
		var by = Object.create(null), out = [];
		group.ids.forEach(function (i) { var h = hashes[i]; if (!h) return; (by[h] || (by[h] = [])).push(i); });
		Object.keys(by).forEach(function (h) { if (by[h].length > 1) out.push({ size: group.size, hash: h, ids: by[h], waste: group.size * (by[h].length - 1) }); });
		return out;
	}

	/* second step of the duplicate check: only files whose quick fingerprint (a small piece of the file) also matches need reading in full */
	function needFull(groups, quick) {
		var out = [];
		groups.forEach(function (g) { splitByHash(g, quick).forEach(function (q) { out = out.concat(q.ids); }); });
		return out;
	}

	/* search: names containing every word (case and accents ignored), or *.ext / ext:mp4 */
	function fold(s) { return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
	function matcher(q) {
		var words = fold(q).trim().split(/\s+/).filter(Boolean);
		if (!words.length) return null;
		var exts = [], plain = [];
		words.forEach(function (w) {
			var mm = /^(?:\*\.|ext:|\.)([a-z0-9]{1,12})$/.exec(w);
			if (mm) exts.push(mm[1]); else plain.push(w);
		});
		return function (name) {
			var f = fold(name);
			if (exts.length && exts.indexOf(ext(name)) < 0) return false;
			for (var k = 0; k < plain.length; k++) if (f.indexOf(plain[k]) < 0) return false;
			return true;
		};
	}
	function search(m, q, n, root) {
		var fn = matcher(q); if (!fn) return { count: 0, ids: [] };
		var hits = [];
		for (var i = 1; i < m.n; i++) if (fn(m.names[i]) && (root == null || root === 0 || isInside(m, i, root))) hits.push(i);
		return { count: hits.length, ids: topN(hits, function (i) { return m.total[i]; }, n || 300) };
	}

	/* ---------- squarified treemap (Bruls, Huizing, van Wijk 2000) ----------
	   values: sizes (any order, > 0); returns [{i (index into values), x, y, w, h}] filling the rectangle. */
	function squarify(values, x, y, w, h) {
		var idx = [], sum = 0;
		for (var i = 0; i < values.length; i++) if (values[i] > 0) { idx.push(i); sum += values[i]; }
		idx.sort(function (a, b) { return values[b] - values[a]; });
		var out = [];
		if (!idx.length || w <= 0 || h <= 0) return out;
		var scale = w * h / sum, k = 0;
		function worst(row, rs, side) {
			var mx = 0, mn = Infinity;
			for (var j = 0; j < row.length; j++) { var a = values[row[j]] * scale; if (a > mx) mx = a; if (a < mn) mn = a; }
			var s2 = side * side, r2 = rs * rs;
			return Math.max(s2 * mx / r2, r2 / (s2 * mn));
		}
		while (k < idx.length) {
			var side = Math.min(w, h), row = [idx[k]], rs = values[idx[k]] * scale; k++;
			while (k < idx.length) {
				var a2 = values[idx[k]] * scale;
				if (worst(row.concat(idx[k]), rs + a2, side) <= worst(row, rs, side)) { row.push(idx[k]); rs += a2; k++; } else break;
			}
			var thick = rs / side, pos = 0;
			for (var j = 0; j < row.length; j++) {
				var len = values[row[j]] * scale / thick;
				if (w >= h) out.push({ i: row[j], x: x, y: y + pos, w: thick, h: len });
				else out.push({ i: row[j], x: x + pos, y: y, w: len, h: thick });
				pos += len;
			}
			if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
			if (w < 1e-9 || h < 1e-9) { w = Math.max(w, 0); h = Math.max(h, 0); }
		}
		return out;
	}

	/* ---------- sunburst layout ----------
	   From folder `root`, out to `rings` levels. Each arc: {i, ring (1..rings), a0, a1 (radians, 0 = 12 o'clock, clockwise)}.
	   Arcs narrower than minAngle are merged into one grey "small items" arc per parent ({i: -1, parent}). */
	function sunburst(m, root, rings, minAngle) {
		var out = [], tot = m.total[root] || 1;
		function walk(i, ring, a0, span) {
			if (ring > rings) return;
			var ks = children(m, i), a = a0, small = 0, smallN = 0, scale = span / (m.total[i] || 1);
			for (var k = 0; k < ks.length; k++) {
				var c = ks[k], s = m.total[c] * scale;
				if (s <= 0) continue;
				if (s < minAngle) { small += s; smallN++; continue; }
				out.push({ i: c, ring: ring, a0: a, a1: a + s });
				if (m.isDir[c]) walk(c, ring + 1, a, s);
				a += s;
			}
			if (small > 0) out.push({ i: -1, parent: i, n: smallN, ring: ring, a0: a, a1: a + small });
		}
		if (tot > 0) walk(root, 1, 0, Math.PI * 2);
		return out;
	}

	/* how many rings are worth drawing: a few deep, hair-thin branches must not shrink everything else (zoom in to see them) */
	function sunRings(arcs, rings) {
		var span = [], r;
		arcs.forEach(function (a) { span[a.ring] = (span[a.ring] || 0) + a.a1 - a.a0; });
		for (r = 1; r < rings && span[r + 1] >= 0.2; r++);
		return r;
	}

	/* ---------- formatting ---------- */
	function fmtBytes(b, digits) {
		if (!(b > 0)) return '0 B';
		var u = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'], i = 0;
		while (b >= 1000 && i < u.length - 1) { b /= 1000; i++; }
		var d = digits != null ? digits : (b >= 100 || i === 0 ? 0 : b >= 10 ? 1 : 2);
		return b.toFixed(d) + ' ' + u[i];
	}
	function fmtInt(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
	function pct(part, whole) { return whole > 0 ? part / whole * 100 : 0; }
	function fmtPct(p) { return p >= 10 ? p.toFixed(0) + '%' : p >= 0.1 ? p.toFixed(1) + '%' : p > 0 ? '<0.1%' : '0%'; }
	function fmtDate(ms) { if (!(ms > 0)) return ''; var d = new Date(ms); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
	function ageText(ms, nowMs) {
		if (!(ms > 0)) return 'unknown';
		var d = (nowMs - ms) / 864e5;
		if (d < 1) return 'today'; if (d < 2) return 'yesterday'; if (d < 60) return Math.floor(d) + ' days ago';
		if (d < 730) return Math.floor(d / 30.44) + ' months ago'; return (d / 365.25).toFixed(1).replace(/\.0$/, '') + ' years ago';
	}
	/* parse "500 MB", "1.5 GB", "200k" -> bytes (decimal units, like the rest of the page) */
	function parseSize(s) {
		var mm = /^\s*([\d.,]+)\s*([kmgtp]?)(i?)b?\s*$/i.exec(String(s));
		if (!mm) return null;
		var v = parseFloat(mm[1].replace(',', '.')); if (!isFinite(v)) return null;
		var p = 'bkmgtp'.indexOf((mm[2] || 'b').toLowerCase()); if (!mm[2]) p = 0;
		return Math.round(v * Math.pow(mm[3] ? 1024 : 1000, p));
	}

	/* ---------- reports ---------- */
	function csvCell(v) { var s = String(v == null ? '' : v); return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
	/* one row per folder and file under root (folders only when foldersOnly) */
	function toCSV(m, root, foldersOnly) {
		root = root || 0;
		var rows = [['path', 'type', 'bytes', 'size', 'files', 'folders', 'modified'].join(',')];
		var stack = [root];
		while (stack.length) {
			var i = stack.pop(), d = m.isDir[i];
			if (d || !foldersOnly) rows.push([csvCell(pathOf(m, i)), d ? 'folder' : 'file', m.total[i], csvCell(fmtBytes(m.total[i])), m.files[i], d ? m.dirs[i] : '', fmtDate(m.newest[i])].join(','));
			if (d) { var ks = children(m, i); for (var k = ks.length - 1; k >= 0; k--) stack.push(ks[k]); }
		}
		return rows.join('\r\n') + '\r\n';
	}
	/* nested JSON down to maxDepth levels below root; deeper content is summed into its folder */
	function toJSON(m, root, maxDepth, nowMs) {
		root = root || 0;
		function node(i, d) {
			var o = { name: m.names[i], type: m.isDir[i] ? 'folder' : 'file', bytes: m.total[i] };
			if (m.isDir[i]) { o.files = m.files[i]; o.folders = m.dirs[i]; }
			if (m.newest[i] > 0) o.modified = new Date(m.newest[i]).toISOString();
			if (m.isDir[i] && d < maxDepth) o.children = children(m, i).map(function (c) { return node(c, d + 1); });
			return o;
		}
		return { tool: 'MES Storage Analyzer', made: new Date(nowMs || Date.now()).toISOString(), root: pathOf(m, root), tree: node(root, 0) };
	}

	/* ---------- cloud or on this computer? ----------
	   A web page can't see whether a file in a OneDrive / iCloud / Dropbox / Google Drive folder is downloaded:
	   the browser reports the full size either way. The person runs one read-only command (it only reads file
	   flags, so nothing is downloaded) and drops its output here. Formats (first line is the header):
	     #mes-storage mac   then  <512-byte blocks>\t<st_flags hex>\t./relative/path      (stat -f '%b%t%Xf%t%N')
	     #mes-storage win   then  <attributes decimal>\t<relative\path>                   (PowerShell)
	   mac: SF_DATALESS (0x40000000) = only in the cloud. win: RECALL_ON_DATA_ACCESS (0x400000), RECALL_ON_OPEN
	   (0x40000) or OFFLINE (0x1000) = only in the cloud; PINNED (0x80000) = "Always keep on this device". */
	var CLOUD_DIRS = /^(onedrive|dropbox|google ?drive|googledrive|icloud|icloud drive|mobile documents|box|cloudstorage|pcloud|mega|nextcloud|sync)\b/i;
	function looksCloud(name) { return CLOUD_DIRS.test(String(name || '').trim()); }
	function parseLocation(text) {
		text = String(text || '').replace(/^﻿/, '');
		var nl = text.indexOf('\n'), head = (nl < 0 ? text : text.slice(0, nl)).replace(/\r$/, '').trim().toLowerCase();
		var kind = head === '#mes-storage mac' ? 'mac' : head === '#mes-storage win' ? 'win' : '';
		if (!kind) return { error: 'This isn\'t the list the command makes (its first line should be "#mes-storage mac" or "#mes-storage win").' };
		var lines = text.slice(nl + 1).split('\n'), map = new Map(), bad = 0;
		for (var k = 0; k < lines.length; k++) {
			var ln = lines[k];
			if (kind === 'win') ln = ln.replace(/\r$/, '');   /* Windows writes CRLF; on a Mac a file name may really end in \r ("Icon\r") */
			if (!ln) continue;
			var a = ln.indexOf('\t'); if (a < 0) { bad++; continue; }
			var st, path;
			if (kind === 'mac') {
				var b = ln.indexOf('\t', a + 1); if (b < 0) { bad++; continue; }
				var blocks = +ln.slice(0, a), flags = parseInt(ln.slice(a + 1, b), 16);
				if (!(flags >= 0) || !(blocks >= 0)) { bad++; continue; }
				path = ln.slice(b + 1).replace(/^\.\//, '');
				st = (flags & 0x40000000) ? 2 : 1;
			} else {
				var at = +ln.slice(0, a); if (!(at >= 0)) { bad++; continue; }
				path = ln.slice(a + 1).replace(/\\/g, '/').replace(/^\.\//, '');
				st = (at & (0x400000 | 0x40000 | 0x1000)) ? 2 : (at & 0x80000) ? 3 : 1;
			}
			map.set(path.normalize('NFC'), st);
		}
		return { kind: kind, map: map, count: map.size, bad: bad };
	}
	/* where[i] for files: 0 unknown, 1 on this computer, 2 only in the cloud, 3 kept on this device (pinned).
	   Per node: localB / cloudB / cloudN totals (unknown = total - local - cloud). */
	function applyLocation(m, parsed) {
		var n = m.n, where = new Uint8Array(n), localB = new Float64Array(n), cloudB = new Float64Array(n), cloudN = new Uint32Array(n), localN = new Uint32Array(n), matched = 0;
		var rel = new Array(n); rel[0] = '';
		for (var i = 1; i < n; i++) {
			var pp = rel[m.parent[i]];
			rel[i] = (pp ? pp + '/' : '') + String(m.names[i]).normalize('NFC');
			if (m.isDir[i]) continue;
			var st = parsed.map.get(rel[i]);
			if (!st) continue;
			where[i] = st; matched++;
			if (st === 2) { cloudB[i] = m.size[i]; cloudN[i] = 1; } else { localB[i] = m.size[i]; localN[i] = 1; }
		}
		for (i = n - 1; i > 0; i--) { var p = m.parent[i]; localB[p] += localB[i]; cloudB[p] += cloudB[i]; cloudN[p] += cloudN[i]; localN[p] += localN[i]; }
		m.loc = { kind: parsed.kind, where: where, localB: localB, cloudB: cloudB, cloudN: cloudN, localN: localN, matched: matched, listed: parsed.count };
		return m.loc;
	}
	function largestLocal(m, n, root) { var w = m.loc && m.loc.where; return topN(fileIds(m, root).filter(function (i) { return w && w[i] && w[i] !== 2; }), function (i) { return m.size[i]; }, n || 50); }
	function shq(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
	function psq(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }
	/* the command for each system. dir = a folder to cd into when we can guess it (cloud folders have known places) */
	function locationCommand(os, rootName) {
		var r = String(rootName || ''), out;
		if (os === 'mac') {
			var cd = /^(onedrive|dropbox|googledrive|google drive|box)/i.test(r) ? 'cd ~/Library/CloudStorage/' + shq(r) + ' && ' : /^icloud/i.test(r) ? 'cd ~/Library/Mobile\\ Documents/com~apple~CloudDocs && ' : '';
			out = cd + '{ echo "#mes-storage mac"; find . -type f -exec stat -f \'%b%t%Xf%t%N\' {} + 2>/dev/null; } > ~/Downloads/mes-storage-cloud.txt && open -R ~/Downloads/mes-storage-cloud.txt';
			return { cmd: out, guessed: !!cd };
		}
		var cdw = /^onedrive/i.test(r) ? (r.toLowerCase() === 'onedrive' ? 'cd $env:OneDrive; ' : 'cd (Join-Path $env:USERPROFILE ' + psq(r) + '); ') : '';
		out = cdw + '$b=(Get-Location).Path; & { "#mes-storage win"; Get-ChildItem -LiteralPath $b -Recurse -File -Force -ErrorAction SilentlyContinue | ForEach-Object { "{0}`t{1}" -f [int]$_.Attributes, $_.FullName.Substring($b.Length).TrimStart(\'\\\') } } | Set-Content -Encoding UTF8 "$env:USERPROFILE\\Downloads\\mes-storage-cloud.txt"; explorer.exe /select,"$env:USERPROFILE\\Downloads\\mes-storage-cloud.txt"';
		return { cmd: out, guessed: !!cdw };
	}

	/* where the picked folder is on the disk: browsers never say, so guess the usual cloud folders and let the person correct it */
	function guessRootPath(os, rootName) {
		var r = String(rootName || '').trim();
		if (!r) return '';
		if (os === 'mac') {
			if (/^(onedrive|dropbox|googledrive|box)/i.test(r)) return '~/Library/CloudStorage/' + r;
			if (/^icloud/i.test(r)) return '~/Library/Mobile Documents/com~apple~CloudDocs';
			return '';
		}
		if (/^onedrive$/i.test(r)) return '%OneDrive%';
		if (/^(onedrive|dropbox|google drive|icloud)/i.test(r)) return '%USERPROFILE%\\' + r;
		return '';
	}
	/* tidy a typed / pasted location: quotes from "Copy as path", file:// links, the home folder written out, a trailing slash */
	function cleanRootPath(os, t) {
		t = String(t || '').trim().replace(/^["']+|["']+$/g, '').trim();
		if (/^file:\/\//i.test(t)) { try { t = decodeURIComponent(t.replace(/^file:\/\/(localhost)?/i, '')); } catch (e) {} if (os === 'win') t = t.replace(/^\/([A-Za-z]:)/, '$1'); }
		if (os === 'mac') t = t.replace(/^\/Users\/[^\/]+(?=\/|$)/, '~');
		else t = t.replace(/\//g, '\\');
		if (t.length > 1) t = t.replace(/[\/\\]+$/, '');
		return t;
	}
	/* rel = pathOf(...) = "Root/a/b"; base = where Root itself is */
	function fullPath(os, base, rel) {
		var parts = String(rel || '').split('/').slice(1), b = String(base || '');
		if (!b) return '';
		var sep = os === 'win' ? '\\' : '/';
		return parts.length ? b + (/[\/\\]$/.test(b) ? '' : sep) + parts.join(sep) : b;
	}
	/* the same for Windows: Win + R runs it */
	function winOpenCmd(path, isFile) { return 'explorer.exe ' + (isFile ? '/select,' : '') + '"' + String(path || '') + '"'; }
	/* a Terminal line that opens a folder (or shows a file in Finder) */
	function macOpenCmd(path, isFile) {
		var p = String(path || ''), home = /^~(\/|$)/.test(p);
		if (home) p = p.replace(/^~/, '');
		var q = '"' + (home ? '$HOME' : '') + p.replace(/(["\\$`])/g, '\\$1') + '"';
		return 'open ' + (isFile ? '-R ' : '') + q;
	}

	return { scanHandle: scanHandle, WORKER_SRC: WORKER_SRC, fromPaths: fromPaths, build: build, children: children, pathOf: pathOf,
		ancestors: ancestors, isInside: isInside, topN: topN, largestFiles: largestFiles, byType: byType, oldLarge: oldLarge,
		emptyFolders: emptyFolders, sameSizeGroups: sameSizeGroups, fold: fold, splitByHash: splitByHash, needFull: needFull, binned: binned, keepOne: keepOne, setsAllPicked: setsAllPicked, sunRings: sunRings, matcher: matcher, search: search,
		squarify: squarify, sunburst: sunburst, ext: ext, catOf: catOf, CATS: CATS, fmtBytes: fmtBytes, fmtInt: fmtInt, pct: pct,
		fmtPct: fmtPct, fmtDate: fmtDate, ageText: ageText, parseSize: parseSize, csvCell: csvCell, toCSV: toCSV, toJSON: toJSON,
		looksCloud: looksCloud, parseLocation: parseLocation, applyLocation: applyLocation, largestLocal: largestLocal, locationCommand: locationCommand,
		guessRootPath: guessRootPath, cleanRootPath: cleanRootPath, fullPath: fullPath, macOpenCmd: macOpenCmd, winOpenCmd: winOpenCmd };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = MESStorage;

/* MES Storage Analyzer: whole computer + browsers (pure; node tests in tool_apps_src/storage-tests.js). MESPlaces =
     BROWSERS / rowsFor(os)       where each browser keeps its profile and cache, and its own "clear" page
     scanEntry(entry, opt)        walks a DROPPED folder (FileSystemDirectoryEntry). Checked 2026-12-22 in Chrome 159 and Brave: the folder PICKER refuses
                                  the disk, the home folder, Desktop, Documents, Downloads, Library / AppData and /Applications, but the same folders
                                  can be read when they are dropped on the page (getAsFileSystemHandle is refused too, webkitGetAsEntry is not)
     combine(parts, name)         several scans in one total
     scanCommand(os, what)        read-only command that writes mes-storage-sizes.txt; parseReport(text) turns it into the same raw model
     browserUse(m)                how much each browser takes in a built model
     protect(os, path)            why something must not be deleted by hand (null = an ordinary file or folder)
     trashCommand(os, paths)      command that moves the chosen items to the Trash / Recycle Bin (never deletes for good) */
var MESPlaces = (function () {
	'use strict';

	/* ---------- browsers ----------
	   data / cache / app = paths per system; key = lower-case path endings that recognise the folder in a scan; root = names that are clear on their own */
	var AS = '~/Library/Application Support/', CA = '~/Library/Caches/', LA = '%LOCALAPPDATA%\\', RA = '%APPDATA%\\';
	var BROWSERS = [
		{ id: 'brave', name: 'Brave', color: '#fb542b', clear: 'brave://settings/clearBrowserData', sites: 'brave://settings/content/all',
			mac: { data: [AS + 'BraveSoftware/Brave-Browser'], cache: [CA + 'BraveSoftware/Brave-Browser'] },
			win: { data: [LA + 'BraveSoftware\\Brave-Browser\\User Data'] },
			linux: { data: ['~/.config/BraveSoftware/Brave-Browser', '~/.var/app/com.brave.Browser', '~/snap/brave'], cache: ['~/.cache/BraveSoftware/Brave-Browser'] },
			key: ['bravesoftware', 'com.brave.browser', 'snap/brave', 'brave browser.app'], root: ['brave-browser'] },
		{ id: 'chrome', name: 'Chrome', color: '#1a73e8', clear: 'chrome://settings/clearBrowserData', sites: 'chrome://settings/content/all',
			mac: { data: [AS + 'Google/Chrome'], cache: [CA + 'Google/Chrome'] },
			win: { data: [LA + 'Google\\Chrome\\User Data'] },
			linux: { data: ['~/.config/google-chrome', '~/.var/app/com.google.Chrome'], cache: ['~/.cache/google-chrome'] },
			key: ['google/chrome', 'google-chrome', 'com.google.chrome', 'google chrome.app'], root: ['chrome'] },
		{ id: 'edge', name: 'Edge', color: '#0c8a9c', clear: 'edge://settings/clearBrowserData', sites: 'edge://settings/content/all',
			mac: { data: [AS + 'Microsoft Edge'], cache: [CA + 'Microsoft Edge'] },
			win: { data: [LA + 'Microsoft\\Edge\\User Data'] },
			linux: { data: ['~/.config/microsoft-edge', '~/.var/app/com.microsoft.Edge'], cache: ['~/.cache/microsoft-edge'] },
			key: ['application support/microsoft edge', 'caches/microsoft edge', 'microsoft/edge', 'microsoft-edge', 'com.microsoft.edge', 'microsoft edge.app'], root: ['microsoft edge', 'edge'] },
		{ id: 'firefox', name: 'Firefox', color: '#e66000', clear: 'about:preferences#privacy', sites: 'about:preferences#privacy',
			mac: { data: [AS + 'Firefox'], cache: [CA + 'Firefox'] },
			win: { data: [RA + 'Mozilla\\Firefox'], cache: [LA + 'Mozilla\\Firefox'] },
			linux: { data: ['~/.mozilla/firefox', '~/.config/mozilla/firefox', '~/snap/firefox', '~/.var/app/org.mozilla.firefox'], cache: ['~/.cache/mozilla/firefox'] },
			key: ['application support/firefox', 'caches/firefox', 'mozilla/firefox', '.mozilla/firefox', 'snap/firefox', 'org.mozilla.firefox', 'program files/mozilla firefox', 'firefox.app'], root: ['firefox'] },
		{ id: 'safari', name: 'Safari', color: '#0a84ff', clear: '', how: 'Safari menu > Settings > Privacy > Manage Website Data. For the cache: Settings > Advanced > tick "Show features for web developers", then Develop > Empty Caches.',
			mac: { data: ['~/Library/Safari', '~/Library/Containers/com.apple.Safari'], cache: [CA + 'com.apple.Safari'] },
			key: ['library/safari', 'com.apple.safari', 'safari.app'], root: ['safari'] },
		{ id: 'opera', name: 'Opera', color: '#d6102a', clear: 'opera://settings/clearBrowserData', sites: 'opera://settings/content/all',
			mac: { data: [AS + 'com.operasoftware.Opera', AS + 'com.operasoftware.OperaGX'], cache: [CA + 'com.operasoftware.Opera', CA + 'com.operasoftware.OperaGX'] },
			win: { data: [RA + 'Opera Software'], cache: [LA + 'Opera Software'] },
			linux: { data: ['~/.config/opera'], cache: ['~/.cache/opera'] },
			key: ['com.operasoftware.opera', 'com.operasoftware.operagx', 'opera software', '.config/opera', '.cache/opera', 'opera.app', 'opera gx.app'], root: [] },
		{ id: 'vivaldi', name: 'Vivaldi', color: '#b0305c', clear: 'vivaldi://settings/clearBrowserData', sites: 'vivaldi://settings/content/all',
			mac: { data: [AS + 'Vivaldi'], cache: [CA + 'Vivaldi'] }, win: { data: [LA + 'Vivaldi\\User Data'] }, linux: { data: ['~/.config/vivaldi'], cache: ['~/.cache/vivaldi'] },
			key: ['application support/vivaldi', 'caches/vivaldi', 'local/vivaldi', '.config/vivaldi', '.cache/vivaldi', 'vivaldi.app'], root: ['vivaldi'] },
		{ id: 'arc', name: 'Arc', color: '#6b5bd6', clear: 'arc://settings/clearBrowserData', sites: 'arc://settings/content/all',
			mac: { data: [AS + 'Arc'], cache: [CA + 'Arc', CA + 'company.thebrowser.Browser'] },
			key: ['application support/arc', 'caches/arc', 'company.thebrowser.browser', 'arc.app'], root: ['arc'] },
		{ id: 'chromium', name: 'Chromium', color: '#4a7fc1', clear: 'chrome://settings/clearBrowserData', sites: 'chrome://settings/content/all',
			mac: { data: [AS + 'Chromium'], cache: [CA + 'Chromium'] }, win: { data: [LA + 'Chromium\\User Data'] }, linux: { data: ['~/.config/chromium', '~/snap/chromium'], cache: ['~/.cache/chromium'] },
			key: ['application support/chromium', 'caches/chromium', 'local/chromium', '.config/chromium', '.cache/chromium', 'snap/chromium', 'chromium.app'], root: ['chromium'] }
	];
	var BY_ID = {}, KEYS = {};   /* last part of a key -> [{id, parts}] */
	BROWSERS.forEach(function (b) {
		BY_ID[b.id] = b;
		b.key.forEach(function (k) { var p = k.split('/'), l = p[p.length - 1]; (KEYS[l] || (KEYS[l] = [])).push({ id: b.id, p: p }); });
		b.root.forEach(function (k) { (KEYS[k] || (KEYS[k] = [])).push({ id: b.id, p: [k], root: true }); });
	});
	var CACHE_DIR = /^(cache|caches|code cache|gpucache|cache2|startupcache|media cache|webkitcache|networkcache|shadercache|grshadercache|graphitedawncache|dawn\w*cache|\.cache)$/;
	function rowsFor(os) {
		return BROWSERS.filter(function (b) { return b[os]; }).map(function (b) { return { id: b.id, name: b.name, color: b.color, clear: b.clear, sites: b.sites, how: b.how, data: b[os].data || [], cache: b[os].cache || [] }; });
	}
	/* which browser a folder belongs to. segs = lower-case path parts, topKnown = segs[0] is really the top of the disk (else a dropped folder) */
	function match(segs, topKnown) {
		var c = KEYS[segs[segs.length - 1]]; if (!c) return null;
		for (var k = 0; k < c.length; k++) {
			var p = c[k].p, n = p.length, m = segs.length;
			if (c[k].root) { if (m === 1 && !topKnown) return c[k].id; continue; }
			if (m >= n && segs.slice(m - n).join('/') === p.join('/')) return c[k].id;
		}
		return null;
	}
	function cleanSeg(s) { return String(s).toLowerCase().replace(/^program files \(x86\)$/, 'program files'); }
	/* browser that owns a full path, or '' */
	function browserOfPath(path) {
		var s = String(path).replace(/^%localappdata%/i, 'AppData\\Local').replace(/^%appdata%/i, 'AppData\\Roaming').split(/[\/\\]/).filter(Boolean).map(cleanSeg);
		for (var n = 1; n <= s.length; n++) { var id = match(s.slice(0, n), true); if (id) return id; }
		return '';
	}

	/* per browser: total, cache, app and the outermost folders. m = built model; combo = its first level holds separately added folders */
	function browserUse(m, abs, combo) {
		var own = new Array(m.n), cache = new Uint8Array(m.n), out = {}, segs = new Array(m.n);
		segs[0] = abs || combo ? [] : [cleanSeg(m.names[0])];
		function hit(i, id) {
			var o = out[id] || (out[id] = { id: id, name: BY_ID[id].name, color: BY_ID[id].color, total: 0, cache: 0, app: 0, nodes: [], kinds: [], unread: 0 }), kind = 'Profile';
			own[i] = id; o.nodes.push(i); o.total += m.total[i];
			var p = segs[i].join('/');
			if (/\.app$|(^|\/)(program files|programs)\//.test(p)) { o.app += m.total[i]; kind = 'App'; }
			else if (segs[i].some(function (s) { return CACHE_DIR.test(s); })) { cache[i] = 1; o.cache += m.total[i]; kind = 'Cache'; }
			o.kinds.push(kind);
		}
		if (segs[0].length) { var r = match(segs[0], false); if (r) hit(0, r); }
		for (var i = 1; i < m.n; i++) {
			if (!m.isDir[i]) continue;
			var p = m.parent[i], o = own[p], nm = cleanSeg(m.names[i]);
			if (o) { own[i] = o; cache[i] = cache[p]; if (!cache[p] && CACHE_DIR.test(nm)) { cache[i] = 1; out[o].cache += m.total[i]; } continue; }
			segs[i] = segs[p].concat(nm);
			var id = match(segs[i], !!abs); if (id) hit(i, id);
		}
		(m.errors || []).forEach(function (e) {
			var s = String(e.path).split('/').filter(Boolean).map(cleanSeg); if (abs || combo) s.shift();
			for (var n = 1; n <= s.length; n++) { var id = match(s.slice(0, n), !!abs); if (id) { if (!out[id]) out[id] = { id: id, name: BY_ID[id].name, color: BY_ID[id].color, total: 0, cache: 0, app: 0, nodes: [], kinds: [], unread: 0 }; out[id].unread++; break; } }
		});
		return Object.keys(out).map(function (k) { return out[k]; }).sort(function (a, b) { return b.total - a.total; });
	}

	/* ---------- a dropped folder ----------
	   opt: {onProgress, cancelled, foldAfter (300000 files), foldBelow (1e6 bytes), maxDepth}. After foldAfter files, small files are added up per folder
	   ("… small files", raw.rest / raw.cnt), so a disk with millions of files still fits in memory. Same result shape as MESStorage.scanHandle. */
	function diskKind(name) { return /^<root>/.test(name) ? 'root' : /^([a-z])_drive/i.test(name) ? 'win' : ''; }
	function skipDir(kind, path) {
		if (kind !== 'root') return false;
		return /^\/(System\/Volumes|Volumes|dev|proc|sys|run|net|home\/\.snapshots|mnt|media|private\/var\/run|Library\/Developer\/CoreSimulator\/Volumes|\.vol|\.nofollow|\.resolve)$/.test(path);
	}
	async function scanEntry(root, opt) {
		opt = opt || {};
		var kind = diskKind(root.name), foldAfter = opt.foldAfter || 300000, foldBelow = opt.foldBelow || 1e6, maxDepth = opt.maxDepth || 64;
		var top = kind === 'win' ? root.name.charAt(0).toUpperCase() + ':' : kind === 'root' ? 'Whole disk' : root.name;
		var names = [top], parent = [-1], isDir = [1], size = [0], mtime = [0], files = [null], cnt = [0], rest = [0], errors = [], skipped = [];
		var nF = 0, nD = 1, bytes = 0, last = 0, stack = [{ e: root, i: 0, d: 0, p: '' }], active = 0, stop = false;
		function add(n, p, dir, s, t, f, c, r) { names.push(n); parent.push(p); isDir.push(dir ? 1 : 0); size.push(s); mtime.push(t); files.push(f); cnt.push(c); rest.push(r ? 1 : 0); return names.length - 1; }
		function prog(path, force) { var t = Date.now(); if (!force && t - last < 120) return; last = t; if (opt.onProgress) opt.onProgress({ files: nF, dirs: nD, bytes: bytes, path: top + path, errors: errors.length }); }
		function why(e, what) { return (e && (e.name === 'NoModificationAllowedError' || e.name === 'NotReadableError' || e.name === 'SecurityError' || e.name === 'NotAllowedError') ? 'The system did not let the browser read ' : 'Could not read ') + what + (e && e.name ? ' (' + e.name + ')' : ''); }
		async function one(job) {
			var rd = job.e.createReader(), fes = [], small = 0, smallN = 0, smallT = 0;
			try {
				for (;;) {
					var l = await new Promise(function (a, b) { rd.readEntries(a, b); });
					if (!l.length || stop) break;
					for (var k = 0; k < l.length; k++) {
						var en = l[k], p = job.p + '/' + en.name;
						if (!en.isDirectory) { fes.push(en); continue; }
						if (skipDir(kind, p)) { skipped.push(p); continue; }
						if (job.d + 1 > maxDepth) { errors.push({ path: top + p, why: 'Too deep (more than ' + maxDepth + ' levels): skipped, in case of a link loop' }); continue; }
						nD++; stack.push({ e: en, i: add(en.name, job.i, true, 0, 0, null, 0), d: job.d + 1, p: p });
					}
				}
			} catch (e) { errors.push({ path: top + job.p, why: why(e, 'this folder') }); }
			for (var a = 0; a < fes.length; a += 64) {
				if (opt.cancelled && opt.cancelled()) { stop = true; return; }
				var part = fes.slice(a, a + 64);
				var got = await Promise.all(part.map(function (fe) { return new Promise(function (r) { fe.file(r, function (e) { r({ __err: e }); }); }); }));
				for (var j = 0; j < got.length; j++) {
					var f = got[j]; nF++;
					if (f.__err) { errors.push({ path: top + job.p + '/' + part[j].name, why: why(f.__err, 'the size') }); add(part[j].name, job.i, false, 0, 0, null, 1); continue; }
					bytes += f.size;
					if (nF > foldAfter && f.size < foldBelow) { small += f.size; smallN++; if (f.lastModified > smallT) smallT = f.lastModified; }
					else add(part[j].name, job.i, false, f.size, f.lastModified || 0, f, 1);
				}
				prog(job.p);
			}
			if (smallN) add('(' + smallN + ' small file' + (smallN > 1 ? 's' : '') + ')', job.i, false, small, smallT, null, smallN, true);
			prog(job.p);
		}
		await new Promise(function (done) {
			(function next() {
				if (opt.cancelled && opt.cancelled()) stop = true;
				if (stop) { if (!active) done(); return; }
				while (active < 16 && stack.length) { active++; one(stack.pop()).then(function () { active--; next(); }, function () { active--; next(); }); }
				if (!active && !stack.length) done();
			})();
		});
		if (stop) return null;
		prog('', true);
		return { names: names, parent: Int32Array.from(parent), isDir: Uint8Array.from(isDir), size: Float64Array.from(size), mtime: Float64Array.from(mtime), files: files,
			cnt: Uint32Array.from(cnt), rest: Uint8Array.from(rest), errors: errors, skipped: skipped, abs: kind === 'root' ? '/' : kind === 'win' ? 'win' : '' };
	}

	/* ---------- several scans, one total ---------- */
	function combine(parts, name) {
		var o = { names: [name], parent: [-1], isDir: [1], size: [0], mtime: [0], files: [null], cnt: [0], rest: [0], errors: [] }, used = {};
		parts.forEach(function (r) {
			var off = o.names.length, base = r.names[0], n = base, k = 2;
			while (used[n]) n = base + ' (' + k++ + ')';
			used[n] = 1;
			for (var i = 0; i < r.names.length; i++) {
				o.names.push(i ? r.names[i] : n); o.parent.push(i ? r.parent[i] + off : 0); o.isDir.push(r.isDir[i]); o.size.push(r.size[i]); o.mtime.push(r.mtime[i]);
				o.files.push(r.files ? r.files[i] || null : null); o.cnt.push(r.cnt ? r.cnt[i] : r.isDir[i] ? 0 : 1); o.rest.push(r.rest ? r.rest[i] : 0);
			}
			(r.errors || []).forEach(function (e) { o.errors.push({ path: name + '/' + n + String(e.path).slice(base.length), why: e.why }); });
		});
		return { names: o.names, parent: Int32Array.from(o.parent), isDir: Uint8Array.from(o.isDir), size: Float64Array.from(o.size), mtime: Float64Array.from(o.mtime), files: o.files,
			cnt: Uint32Array.from(o.cnt), rest: Uint8Array.from(o.rest), errors: o.errors, abs: '', combo: true };
	}

	/* ---------- the read-only command ----------
	   It only lists sizes and writes one text file in Downloads: header line, then tab-separated rows
	     T total used free        the disk (mac / linux in KB, win in bytes)
	     d|f size path            a folder (everything inside) or a file, above the size limit
	     E path                   could not be read
	     Z                        the end (missing = the command was stopped early)
	   what = 'all' (whole computer) | 'browsers' */
	var OUT = 'mes-storage-sizes.txt', LIMIT = { all: 5000, browsers: 1000 };   /* KB */
	function dq(p) { return '"' + p.replace(/^~/, '$HOME') + '"'; }
	function browserPaths(os) { var o = []; BROWSERS.forEach(function (b) { if (b[os]) o = o.concat(b[os].data || [], b[os].cache || []); }); return o; }
	function scanCommand(os, what) {
		var all = what !== 'browsers', kb = LIMIT[all ? 'all' : 'browsers'], head = '#mes-storage-sizes ' + os + ' ' + (all ? 'all' : 'browsers');
		if (os === 'win') {
			var roots = all ? "$env:SystemDrive + '\\'" : browserPaths('win').map(function (p) { return '"' + p.replace('%LOCALAPPDATA%', '$env:LOCALAPPDATA').replace('%APPDATA%', '$env:APPDATA') + '"'; }).join(', ');
			return '$o = "$env:USERPROFILE\\Downloads\\' + OUT + '"; $min = ' + kb * 1024 + '; $w = New-Object IO.StreamWriter($o, $false, (New-Object Text.UTF8Encoding $false)); $w.WriteLine("' + head + '"); ' +
				'$v = New-Object IO.DriveInfo $env:SystemDrive; $w.WriteLine(("T`t{0}`t{1}`t{2}" -f $v.TotalSize, ($v.TotalSize - $v.TotalFreeSpace), $v.TotalFreeSpace)); ' +
				'function MesSize($d) { $s = [long]0; try { foreach ($i in (New-Object IO.DirectoryInfo $d).EnumerateFileSystemInfos()) { $a = [int]$i.Attributes; ' +
				'if ($i -is [IO.DirectoryInfo]) { if (($a -band 0x400) -and -not ($a -band 0x5C0000) -and ($i.FullName -notmatch "OneDrive|Dropbox|iCloud")) { continue }; $s += (MesSize $i.FullName) } ' +
				'elseif (-not ($a -band 0x441000)) { $n = $i.Length; $s += $n; if ($n -ge $min) { $w.WriteLine(("f`t{0}`t{1}" -f $n, $i.FullName)) } } } } catch { $w.WriteLine("E`t" + $d) }; ' +
				'if ($s -ge $min) { $w.WriteLine(("d`t{0}`t{1}" -f $s, $d)) }; return $s }; ' +
				'Write-Host "Adding up sizes. Nothing is changed. This can take several minutes..."; foreach ($p in @(' + roots + ')) { if (Test-Path -LiteralPath $p) { [void](MesSize $p) } }; ' +
				'$w.WriteLine("Z"); $w.Close(); Write-Host "Done: $o"; explorer.exe "/select,$o"';
		}
		var mac = os === 'mac', disk = mac ? '/System/Volumes/Data' : '/';
		var list = all ? (mac ? '"' + disk + '"' : '/ "$HOME"') : browserPaths(os).map(dq).join(' ');
		/* linux: the home folder is added only when it is on another disk, or it would count twice */
		var skip = all && !mac ? '[ "$p" != / ] && [ "$(stat -c %d "$p")" = "$(stat -c %d /)" ] && continue; ' : '';
		var awk = '{ i = index($0, "\\t"); k = substr($0, 1, i - 1) + 0; p = substr($0, i + 1); q = p; sub(/\\/[^\\/]*$/, "", q); d = (p in s); delete s[p]; s[q] = 1; if (k >= ' + kb + ' || p == ENVIRON["MESP"]) print (d ? "d" : "f") "\\t" k "\\t" p }';
		return '(o="$HOME/Downloads/' + OUT + '"; echo "Adding up sizes. Nothing is changed. This can take several minutes..."; { echo "' + head + '"; df -kP ' + (all ? disk : '"$HOME"') + ' | awk \'NR == 2 { print "T\\t" $2 "\\t" ($2 - $4) "\\t" $4 }\'; ' +
			'for p in ' + list + '; do [ -e "$p" ] || continue; ' + skip + 'e=$({ du -xak "$p" | MESP="$p" LC_ALL=C awk \'' + awk + '\' >&3; } 2>&1); printf "%s\\n" "$e" | sed -n -e "s/^du: cannot [a-z ]* \'\\(.*\\)\': .*/E\\t\\1/p" -e t -e "s/^du: \\(.*\\): [^:]*$/E\\t\\1/p"; done; echo Z; } 3>"$o" >&3; echo "Done: $o"' + (mac ? '; open -R "$o"' : '') + ')';
	}

	function isReport(text) { return /^\uFEFF?\s*#mes-storage-sizes (mac|win|linux) (all|browsers)/.test(String(text || '').slice(0, 200)); }
	/* -> {raw, os, what, disk: {total, used, free} | null, cut} or {error} */
	function parseReport(text) {
		text = String(text || '').replace(/^\uFEFF/, '').replace(/^\s+/, '');
		var h = /^#mes-storage-sizes (mac|win|linux) (all|browsers)/.exec(text);
		if (!h) return { error: 'This isn\'t the list the command makes (its first line should start with "#mes-storage-sizes").' };
		var os = h[1], unit = os === 'win' ? 1 : 1024, lines = text.split('\n'), disk = null, end = false, errs = [], bad = 0;
		var root = { n: '', k: new Map(), v: null, d: true };
		function parts(p) { if (os === 'win') return p.split('\\').filter(Boolean); return p.replace(/^\/System\/Volumes\/Data(?=\/|$)/, '').split('/').filter(Boolean); }
		for (var a = 1; a < lines.length; a++) {
			var ln = lines[a].replace(/\r$/, ''); if (!ln) continue;
			var c = ln.split('\t'), t = c[0];
			if (t === 'Z') end = true;
			else if (t === 'T') { if (c.length >= 4 && +c[1] > 0) disk = { total: c[1] * unit, used: c[2] * unit, free: c[3] * unit }; }
			else if (t === 'E' && c[1]) errs.push(c.slice(1).join('\t'));
			else if ((t === 'd' || t === 'f') && c.length >= 3 && c[1] !== '' && +c[1] >= 0) {
				var cur = root; parts(c.slice(2).join('\t')).forEach(function (s) { var x = cur.k.get(s); if (!x) cur.k.set(s, x = { n: s, k: new Map(), v: null, d: true }); cur = x; });
				cur.v = c[1] * unit; if (t === 'f') cur.d = false;
			} else bad++;
		}
		var names = [os === 'mac' ? 'This Mac' : os === 'win' ? 'This PC' : 'This computer'], parent = [-1], isDir = [1], size = [0], rest = [0];
		function push(n, p, dir, s, r) { names.push(n); parent.push(p); isDir.push(dir ? 1 : 0); size.push(s); rest.push(r ? 1 : 0); return names.length - 1; }
		function sum(x) { var s = 0; x.k.forEach(function (y) { s += sum(y); }); x.s = s; x.t = x.v == null ? s : Math.max(x.v, s); return x.t; }
		var seen = sum(root);
		/* no recursion on the way down: parents before children */
		var q = [[root, 0]];
		while (q.length) {
			var j = q.pop(), x = j[0], me = j[1];
			x.k.forEach(function (y) { var dir = y.d || y.k.size > 0, id = push(y.n, me, dir, dir ? 0 : y.t); if (dir) q.push([y, id]); });
			if (x.t - x.s > 0) push('(smaller files)', me, false, x.t - x.s, true);
		}
		if (h[2] === 'all' && disk && disk.used - seen > 1e6) push('(system files, snapshots and what could not be read)', 0, false, disk.used - seen, true);
		if (names.length < 2 && !errs.length) return { error: 'The list is empty: the command found nothing to add up.' };
		return { os: os, what: h[2], disk: disk, cut: !end, bad: bad, raw: { names: names, parent: Int32Array.from(parent), isDir: Uint8Array.from(isDir), size: Float64Array.from(size), mtime: new Float64Array(names.length),
			files: [], cnt: new Uint32Array(names.length), rest: Uint8Array.from(rest), abs: os === 'win' ? 'win' : '/', report: true,
			errors: errs.map(function (p) { return { path: names[0] + '/' + parts(p).join('/'), why: os === 'mac' ? 'macOS did not let Terminal read this' : 'No permission to read this' }; }) } };
	}
	/* full path of an item in a scan whose top is the disk. rel = pathOf() */
	function absPath(abs, rel) {
		var p = String(rel).split('/');
		if (abs === 'win') { if (!/^[A-Za-z]:$/.test(p[0])) p.shift(); return p.length ? p.join('\\') + (p.length === 1 ? '\\' : '') : ''; }
		return '/' + p.slice(1).join('/');
	}

	/* ---------- what must not be deleted by hand ---------- */
	function protect(os, path) {
		var p = String(path || ''), win = os === 'win';
		if (!p) return { why: 'The page doesn\'t know where this is on your computer yet.' };
		if (/[\x00-\x1f\x7f]/.test(p) || /(^|[\/\\])\.\.?([\/\\]|$)/.test(p)) return { why: 'This name has unusual characters, so a copied command could hit the wrong file. Delete it in your file manager.' };
		var b = browserOfPath(p);
		if (b) {
			var B = BY_ID[b];
			if (/\.app$/i.test(p) || /program files|\\programs\\/i.test(p)) return { why: 'This is the ' + B.name + ' app itself. Uninstall it the normal way.', browser: b };
			return { why: 'This belongs to ' + B.name + ': bookmarks, passwords, open tabs and site data live here. Clear it from inside ' + B.name + ' instead.', browser: b, clear: B.clear, how: B.how };
		}
		if (win) {
			var w = p.replace(/\//g, '\\').replace(/^%(userprofile|onedrive|localappdata|appdata)%/i, function (m, k) { k = k.toLowerCase(); return 'C:\\Users\\me' + (k === 'userprofile' ? '' : k === 'onedrive' ? '\\OneDrive' : '\\AppData\\' + (k === 'appdata' ? 'Roaming' : 'Local')); }).replace(/\\+$/, '');
			if (!/^[a-z]:/i.test(w)) return { why: 'The page doesn\'t know the full path of this.' };
			var s = w.toLowerCase().split('\\');
			if (s.length < 2) return { why: 'This is the whole drive.' };
			if (s.length === 2 && /^(pagefile|swapfile|hiberfil)\.sys$/.test(s[1])) return { why: 'Windows itself uses this file (memory swap or hibernation).' };
			if (/^(windows|program files( \(x86\))?|programdata|\$recycle\.bin|system volume information|recovery|boot|perflogs|\$windows.*|msocache|documents and settings|bootmgr|efi)$/.test(s[1])) return { why: /^program/.test(s[1]) ? 'Apps live here. Uninstall them in Settings > Apps.' : 'Windows needs this folder. Use Settings > System > Storage > Cleanup recommendations.' };
			if (s[1] === 'users') {
				if (s.length < 4) return { why: 'This is a whole user folder.' };
				if (s[3] === 'appdata') return { why: 'Apps keep their settings and data here. Clear it inside the app that owns it.' };
				if (/^\.|^ntuser/.test(s[3])) return { why: 'A program keeps its settings here.' };
				if (s.length === 4 && /^(desktop|documents|downloads|pictures|music|videos|onedrive.*|favorites|links|contacts|searches|saved games)$/.test(s[3])) return { why: 'This is one of your main folders. Pick things inside it.' };
			}
			return null;
		}
		var u = p.replace(/^\/(Users|home)\/[^\/]+(?=\/|$)/, '~').replace(/(.)\/+$/, '$1'), l = u.toLowerCase();
		if (u[0] !== '~') {
			if (u[0] !== '/') return { why: 'The page doesn\'t know the full path of this.' };
			if (/^\/volumes\/[^\/]+\/./.test(l) || /^\/(mnt|media)\/.+\/./.test(l) || /^\/run\/media\/[^\/]+\/[^\/]+\/./.test(l)) return null;
			if (os === 'mac' && /^\/applications\/[^\/]+\.app$/.test(l)) return null;
			if (/^\/users\/shared\/./.test(l)) return null;
			return { why: 'The system needs this. ' + (os === 'mac' ? 'Use Apple menu > System Settings > General > Storage.' : 'Use your package manager to remove programs.') };
		}
		if (l === '~') return { why: 'This is your whole home folder.' };
		if (/^~\/\./.test(l)) return { why: /^~\/\.trash|^~\/\.local\/share\/trash/.test(l) ? 'This is the Trash. Empty it from ' + (os === 'mac' ? 'Finder' : 'your file manager') + '.' : 'A program keeps its settings or data here.' };
		if (/^~\/(desktop|documents|downloads|pictures|music|movies|videos|public|applications|library|snap)$/.test(l)) return { why: 'This is one of your main folders. Pick things inside it.' };
		if (/^~\/snap\//.test(l)) return { why: 'Apps keep their data here. Clear it inside the app that owns it.' };
		if (/^~\/library\//.test(l)) {
			if (/^~\/library\/(cloudstorage\/[^\/]+|mobile documents\/com~apple~clouddocs)\/./.test(l)) return null;
			return { why: 'Apps keep their settings, data and caches here. Clear it inside the app that owns it.' };
		}
		if (/\.photoslibrary(\/|$)|\.musiclibrary(\/|$)|\.tvlibrary(\/|$)/.test(l)) return { why: 'This is a Photos, Music or TV library. Delete items inside that app.' };
		return null;
	}
	function inCloud(path) { return /[\/\\](cloudstorage|mobile documents)[\/\\]|onedrive|dropbox|google ?drive|icloud ?drive/i.test(String(path)); }

	/* move to the bin, never delete. Every path is checked with protect() again. */
	function sq(s) { return "'" + s.replace(/'/g, "'\\''") + "'"; }
	function shPath(p) { return /^~\//.test(p) ? '"$HOME"' + sq(p.slice(1)) : sq(p); }
	function trashCommand(os, paths) {
		var ok = paths.filter(function (p) { return !protect(os, p); });
		if (!ok.length) return '';
		if (os === 'win') return "Add-Type -AssemblyName Microsoft.VisualBasic; $f = [Microsoft.VisualBasic.FileIO.FileSystem]; foreach ($p in @(" + ok.map(function (p) { return "'" + p.replace(/['\u2018\u2019\u201a\u201b]/g, '$&$&') + "'"; }).join(', ') +
			")) { $p = $p -replace '^%USERPROFILE%', $env:USERPROFILE -replace '^%OneDrive%', $env:OneDrive; if (Test-Path -LiteralPath $p -PathType Container) { $f::DeleteDirectory($p, 'AllDialogs', 'SendToRecycleBin') } elseif (Test-Path -LiteralPath $p) { $f::DeleteFile($p, 'AllDialogs', 'SendToRecycleBin') } else { Write-Host \"Not found: $p\" } }";
		var list = ok.map(shPath).join(' ');
		if (os === 'linux') return 'gio trash -- ' + list;
		return 'for p in ' + list + '; do if [ ! -e "$p" ]; then echo "Not found: $p"; elif [ -x /usr/bin/trash ]; then /usr/bin/trash "$p" && echo "In the Trash: $p"; else osascript -e "on run a" -e "tell application \\"Finder\\" to delete (POSIX file (item 1 of a) as alias)" -e "end run" "$p" >/dev/null && echo "In the Trash: $p"; fi; done';
	}

	return { BROWSERS: BROWSERS, byId: BY_ID, rowsFor: rowsFor, browserOfPath: browserOfPath, browserUse: browserUse, diskKind: diskKind, scanEntry: scanEntry, combine: combine, scanCommand: scanCommand,
		isReport: isReport, parseReport: parseReport, absPath: absPath, protect: protect, inCloud: inCloud, trashCommand: trashCommand, OUT: OUT };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = MESPlaces;

/* MES Storage Analyzer UI. Core (scan, model, layouts, lists, reports) = MESStorage in lib.js (prepended above).
   Settings in localStorage mes-storage:v1 (views and filters, plus where each picked folder is on the disk if you type it: no file names or sizes are ever stored or sent). */
(function () {
	'use strict';
	var L = MESStorage, W3 = MESPlaces, $ = function (id) { return document.getElementById(id); }, KEY = 'mes-storage:v1';
	var P = { view: 'sun', col: 'folder', rings: 6, tab: 'big', sort: 'size', dir: -1, oldMin: 100e6, oldDays: 365, dupMin: 1e6, loc: 'all', bases: {}, how: false, photos: false, look: 'folder' };
	/* bases = where each picked folder is on the disk (folder name -> location), typed or guessed: the only paths kept, and only in this browser */
	try { var sv = JSON.parse(localStorage.getItem(KEY) || 'null'); if (sv) for (var k in sv) if (k in P) P[k] = sv[k]; } catch (e) {}
	function save() { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) {} }
	function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
	/* the toast moves into an open dialog or the full-screen element, or it would be hidden behind them */
	var toastT; function toast(m, ms) {
		var t = $('st-toast'), st = $('st'); if (!t) return;
		var fs = document.fullscreenElement, dl = $('st-hdlg');
		var host = dl && dl.open ? dl : fs && st.contains(fs) ? fs : st;
		if (t.parentNode !== host) host.appendChild(t);
		t.textContent = m; t.classList.add('tu-toast--show'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('tu-toast--show'); }, ms || 3200);
	}
	function dark() { return document.body.classList.contains('dark-mode'); }
	var B = L.fmtBytes, N = L.fmtInt;
	/* path style: linux paths look like Mac paths, LINUX only changes words and commands */
	var OS = /Win/i.test(navigator.platform || navigator.userAgent) ? 'win' : 'mac', LINUX = OS === 'mac' && /Linux|X11|CrOS/i.test(navigator.platform + ' ' + navigator.userAgent) && !/Android/i.test(navigator.userAgent);

	/* ---------- state ---------- */
	var M = null, zoom = 0, sel = -1, hover = -1, expanded = new Set(), moreN = new Map(), focusCat = -1;
	var src = null;            // how the last scan was made, for "Scan again": {kind: 'handle', h} | {kind: 'demo'} | {kind: 'input'} | {kind: 'drop'}
	var mode = 'none';         // 'handle' (File System Access), 'paths' (folder upload picker / dropped entries), 'demo'
	var busy = null;           // the running scan: {cancel()}
	var hashes = {}, hashRun = null;
	var lastRaw = null, adding = false;   // the raw scan on screen; ➕ was pressed
	var locParsed = null;      // the dropped cloud-status list, kept for "Scan again" (in memory only)
	var hasPicker = typeof window.showDirectoryPicker === 'function';
	var isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
	var isAndroid = /Android/i.test(navigator.userAgent), isPhone = isIOS || isAndroid;
	/* phones: Android Chrome / Brave have no folder picker for web pages (the folder input opens the normal file picker), iPhone Safari neither.
	   Picking many files still works, so "Choose files" leads there and the folder button hides. */
	/* MES Storage app (Capacitor): window.MESStorageNative = {pick(), scan(id, onProgress), cancel(), list(), forget(id), space(), platform}
	   gives a real folder picker + scan on phones. Unset on the website. */
	var NS = window.MESStorageNative || null;
	if (isPhone || NS) $('st').classList.add('st-phone');   /* no Finder / Explorer help, no cloud-or-here colours on phones */
	var dirOK = !isPhone && ('webkitdirectory' in document.createElement('input') || hasPicker);

	/* places people mean when they ask "what fills my phone": Android opens its picker inside the folder (the top of the storage can't be picked) */
	var PLACES = [['📷', 'Camera photos & videos', 'DCIM'], ['🖼️', 'Pictures', 'Pictures'], ['🎬', 'Movies', 'Movies'], ['📄', 'Documents', 'Documents'], ['🎵', 'Music', 'Music'],
		['💬', 'WhatsApp media', 'Android/media/com.whatsapp/WhatsApp/Media']];
	var usageState = null, spaceNow = null;   // Android: {can, on, apps, images, videos, audio, files}; {free, total}
	var known = [], exist = null;   // folders with access (NS.list), and which PLACES are on this phone

	/* ---------- what this browser can do ---------- */
	(function how() {
		var t;
		if (NS) { nativeHome(); return; }
		if (hasPicker && isAndroid) t = 'Pick a folder such as <b>DCIM</b> (camera photos), <b>Pictures</b>, <b>Movies</b> or <b>Download</b>. Android doesn\'t let any page or app open the top of the phone\'s storage, so pick one folder at a time. The page only gets permission to <b>view</b> it, for this tab. <b>Choose files</b> picks single files instead.';
		else if (hasPicker) t = 'This browser can open a folder directly: the scan runs in the background, empty folders show up and very big folders work. It only gets permission to <b>view</b> the folder, for this tab.';
		else if (navigator.brave && !isPhone) t = '<b>Brave</b> has the faster way switched off. This page will use the browser\'s "upload a folder" window instead: nothing is uploaded, but Brave may say "upload" and empty folders won\'t show. To switch the faster way on, open <code>brave://flags/#file-system-access-api</code>, set it to Enabled and restart Brave.';
		else if (isIOS) t = 'On iPhone and iPad a web page can\'t open a whole folder. Use <b>Choose files</b> to pick photos, videos or files (from Photos or the Files app) and see which are the biggest, try the made-up example, or use a computer for whole folders. Our free app can: <a href="https://apps.apple.com/app/id6846637645">MES Storage on the App Store</a>.';
		else if (isAndroid) t = 'On Android a web page can\'t open a whole folder. Use <b>Choose files</b> to pick many files at once (photos, videos, downloads) and see which are the biggest, try the made-up example, or use a computer for whole folders. Our free Android app can open folders: <a href="/mobile-apps#android-storage">get MES Storage</a>.';
		else t = 'This browser will show its "upload a folder" window. Nothing is uploaded: the page only reads the list of files. The browser may ask you to confirm, and empty folders won\'t show up.';
		$('st-how').innerHTML = t + (isPhone ? '' : '<span class="st-refused" id="st-refused" hidden>Did the browser refuse the folder? <b>Drag it</b> from your file manager onto this page instead. That also works for Desktop, Documents, Downloads and the whole disk.</span>');
		if (isPhone && !hasPicker) { $('st-choose').hidden = true; $('st-files').classList.remove('tu-btn--ghost'); $('st-files').classList.add('tu-btn--primary', 'st-big'); $('st-drop').querySelector('.st-droptext').innerHTML = '<b>Pick files to see their sizes</b>'; }
		else if (!dirOK && !hasPicker) $('st-files').hidden = true;
	})();

	/* ---------- progress ---------- */
	var t0 = 0, progTimer = 0, lastP = null;
	/* Refresh: scan the same folder again while the results (and a Fill window / full screen) stay on screen; the zoomed folder and the picked item come back */
	var refreshing = null;     // {zoom: path, sel: path, total, files} while a refresh runs
	function showProg(on) {
		if (refreshing) { clearInterval(progTimer); if (on) { t0 = Date.now(); lastP = { files: 0, dirs: 0, bytes: 0, path: '' }; paintRefresh(); progTimer = setInterval(paintRefresh, 250); } else paintRefresh(); return; }
		$('st-prog').hidden = !on;
		$('st-pick').hidden = on;
		if (on) { $('st-res').hidden = true; t0 = Date.now(); lastP = { files: 0, dirs: 0, bytes: 0, path: '' }; paintProg(); clearInterval(progTimer); progTimer = setInterval(paintProg, 250); }
		else clearInterval(progTimer);
	}
	function onProg(p) { lastP = p; }
	function paintProg() {
		var p = lastP || {};
		$('st-pfiles').textContent = N(p.files || 0); $('st-pdirs').textContent = N(p.dirs || 0); $('st-pbytes').textContent = B(p.bytes || 0);
		$('st-ptime').textContent = Math.round((Date.now() - t0) / 1000) + ' s'; $('st-ppath').textContent = p.path ? '‎' + p.path + '‎' : '';
	}
	$('st-cancel').onclick = function () { if (busy) busy.cancel(); };
	function paintRefresh() {
		[].forEach.call(document.querySelectorAll('#st .st-refresh'), function (b) {
			b.textContent = refreshing && busy ? '⏹ ' + N((lastP && lastP.files) || 0) + ' files… (stop)' : '↻ Refresh';
			b.classList.toggle('st-busy', !!(refreshing && busy));
			b.title = refreshing && busy ? 'Adding up sizes again. Click to stop.' : (src && /^(handle|native|entry|set)$/.test(src.kind) ? 'Scan the folder again to see your changes' : 'Pick the folder again to see your changes');
		});
	}
	function addRefresh() {
		['st-cbtns', 'st-tbtns', 'st-lbtns'].forEach(function (id) {
			var bar = $(id); if (!bar || bar.querySelector('.st-refresh')) return;
			var b = document.createElement('button'); b.type = 'button'; b.className = 'tu-btn tu-btn--ghost st-small st-refresh';
			bar.insertBefore(b, bar.firstChild);
		});
		paintRefresh();
	}
	function doRefresh() {
		if (busy) { if (refreshing) busy.cancel(); return; }
		if (!src || !M) return;
		if (src.kind === 'demo') { toast('The made-up example has nothing to refresh.'); return; }
		if (src.kind === 'native') { refreshing = { zoom: L.pathOf(M, zoom), sel: sel >= 0 ? L.pathOf(M, sel) : '', total: M.total[0], files: M.files[0] }; nativeScan(src.ids, src.name); return; }
		if (src.kind === 'report') { toast('Run the command again and drop the new list here.', 5000); $('st-new').click(); return; }
		if (src.kind === 'entry' || src.kind === 'set') { refreshing = { zoom: L.pathOf(M, zoom), sel: sel >= 0 ? L.pathOf(M, sel) : '', total: M.total[0], files: M.files[0] }; scanParts(src.kind === 'set' ? src.parts : [src]); return; }
		if (src.kind !== 'handle') { toast('This browser can\'t look at the folder again by itself: pick it again.'); $('st-choose').click(); return; }
		refreshing = { zoom: L.pathOf(M, zoom), sel: sel >= 0 ? L.pathOf(M, sel) : '', total: M.total[0], files: M.files[0] };
		var h = src.h, go = function () { scanFromHandle(h); };
		if (h.queryPermission) h.queryPermission({ mode: 'read' }).then(function (st) {
			if (st === 'granted') go(); else h.requestPermission({ mode: 'read' }).then(function (r) { if (r === 'granted') go(); else { refreshing = null; paintRefresh(); toast('The browser didn\'t allow reading the folder again.'); } }, function () { refreshing = null; paintRefresh(); });
		}, go); else go();
	}
	document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('#st .st-refresh')) doRefresh(); });

	/* ---------- scanning ---------- */
	function scanFromHandle(h) {
		src = { kind: 'handle', h: h };
		showProg(true);
		var cancelled = false, w = null;
		busy = { cancel: function () { cancelled = true; if (w) { w.terminate(); w = null; } done(null); } };
		var settled = false;
		function done(raw, err) {
			if (settled) return; settled = true; busy = null;
			if (w) { w.terminate(); w = null; }
			if (err) { var r0 = refreshing; refreshing = null; showProg(false); if (r0) paintRefresh(); toast('The scan stopped: ' + err); return; }
			if (!raw) { var r1 = refreshing; refreshing = null; showProg(false); if (r1) paintRefresh(); toast(r1 ? 'Refresh stopped. Showing the last scan.' : 'Scan cancelled.'); return; }
			finish(raw, 'handle');
		}
		function mainThread() {
			if (cancelled || settled) return;
			L.scanHandle(h, { onProgress: onProg, cancelled: function () { return cancelled; } }).then(function (r) { done(r); }, function (e) { done(null, e && e.message || String(e)); });
		}
		try {
			var url = URL.createObjectURL(new Blob([L.WORKER_SRC], { type: 'text/javascript' }));
			w = new Worker(url);
			URL.revokeObjectURL(url);
			var gotAny = false;
			w.onmessage = function (e) {
				var m = e.data; gotAny = true;
				if (m.type === 'progress') onProg(m.p);
				else if (m.type === 'done') done(m.r);
				else if (m.type === 'cancelled') done(null);
				else if (m.type === 'error') { if (w) { w.terminate(); w = null; } mainThread(); }   // e.g. a browser that can't use folder handles in a worker
			};
			w.onerror = function (ev) { if (ev && ev.preventDefault) ev.preventDefault(); if (w) { w.terminate(); w = null; } if (!gotAny) mainThread(); else done(null, 'the background scan failed'); };
			w.postMessage({ cmd: 'scan', handle: h, maxDepth: 64 });
		} catch (e) { if (w) { w.terminate(); w = null; } mainThread(); }
	}
	$('st-choose').onclick = function () {
		if (NS) { nativePick(''); return; }
		if (!hasPicker) { $('st-dirinput').value = ''; $('st-dirinput').click(); return; }
		window.showDirectoryPicker({ id: 'mes-storage', mode: 'read' }).then(scanFromHandle, function (e) {
			if (e && e.name === 'AbortError') { if ($('st-refused')) $('st-refused').hidden = false; return; }   /* also what we get after the browser's own "can't open this folder" message */
			toast(e && (e.name === 'SecurityError' || e.name === 'TypeError') ? 'The browser\'s folder window won\'t open that folder. Drag it from ' + (OS === 'mac' ? 'Finder' : 'File Explorer') + ' onto this page instead: that works.' : 'Could not open the folder: ' + (e && e.message || e));
		});
	};
	/* <input webkitdirectory>: the browser hands over every file with its relative path */
	$('st-dirinput').onchange = function () {
		var fl = this.files; if (!fl || !fl.length) { toast('No files in that folder (or the browser gave none).'); return; }
		src = { kind: 'input' };
		fromFileList(Array.prototype.slice.call(fl));
	};
	/* ---------- MES Storage app: first screen, folder access and scan ---------- */
	function nativeHome() {
		var and = NS.platform === 'android';
		$('st-drop').innerHTML = '<div class="st-home">' +
			'<div id="st-space" class="st-homespace"></div>' +
			'<div id="st-groups" class="st-groups" hidden></div><h2 class="st-h">What should I look at?</h2>' +
			'<button type="button" class="tu-btn tu-btn--primary st-big" id="st-all" hidden></button><div class="st-places" id="st-places"></div>' +
			(and ? '<p class="st-oknote">The first time, your phone opens the folder: tap <b>Use this folder</b>, then <b>Allow</b>.</p>' : '') +
			'<div class="st-pickbtns"><button type="button" class="tu-btn" id="st-choose">📁 ' + (and ? 'Another folder' : 'Choose a folder in Files') + '</button>' +
			'<button type="button" class="tu-btn tu-btn--ghost" id="st-files">Pick single files</button><button type="button" class="tu-btn tu-btn--ghost" id="st-demo">Try an example</button></div>' +
			'<input type="file" id="st-dirinput" hidden><input type="file" id="st-fileinput" multiple hidden>' +
			'<details class="st-can"><summary>What can this app see?</summary><p>' + (and ?
				'The folders you allow, and the size of each app if you turn that on. Android doesn\'t let you give this app the whole storage, the <b>Download</b> folder itself or what is inside other apps. For files in Download, use <b>Pick single files</b>. Your phone\'s own overview:</p><p><button type="button" class="tu-btn tu-btn--ghost st-small" id="st-set">Open the phone\'s storage settings</button>' :
				'Your photos and videos if you allow it, and the folders you pick in the Files app. No app can see other apps\' data or the system. iPhone shows those itself: Settings &gt; General &gt; iPhone Storage.') +
			'</p><p>Nothing is uploaded, and nothing is deleted unless you pick it and confirm.</p></details></div>';
		$('st-drop').className = 'st-homewrap';
		var q = document.querySelector('#st .st-quota'); if (q) q.hidden = true;
		if ($('st-set')) $('st-set').onclick = function () { NS.settings().catch(function (e) { toast(e && e.message || 'Could not open Settings'); }); };
		$('st-all').onclick = function () { var ids = allIds(); nativeScan(ids, 'My folders'); };
		$('st-places').onclick = function (e) {
			var x = e.target.closest('[data-rx]'), p = e.target.closest('[data-place]'), r = e.target.closest('[data-rk]');
			if (x) NS.forget(known[+x.getAttribute('data-rx')].id).then(nativeRecent);
			else if (r) nativeScan([known[+r.getAttribute('data-rk')].id], known[+r.getAttribute('data-rk')].name);
			else if (p) { if (p.getAttribute('data-place') === 'apps') openApps(); else if (p.getAttribute('data-place') === 'photos') nativeScan(['photos'], 'Photos library'); else nativePick(p.getAttribute('data-place')); }
		};
		nativeRecent(); nativeSpace();
	}
	function placeOf(f) { for (var k = 0; k < PLACES.length; k++) if (String(f.id).slice(-(encodeURIComponent(PLACES[k][2]).length + 12)) === '/primary%3A' + encodeURIComponent(PLACES[k][2]) || String(f.id).split('/tree/')[1] === 'primary%3A' + encodeURIComponent(PLACES[k][2])) return k; return -1; }
	function allIds() { return (NS.photos && P.photos ? ['photos'] : []).concat(known.map(function (f) { return f.id; })); }
	function nativePick(start) {
		NS.pick(start).then(function (r) { if (r && r.id) nativeScan([r.id], r.name || 'Folder'); }, function (e) { toast('Could not open the folder picker: ' + (e && e.message || e)); });
	}
	function nativeScan(ids, name) {
		if (busy) return;
		src = { kind: 'native', ids: ids, name: name, photos: ids.indexOf('photos') >= 0 };
		showProg(true);
		var cancelled = false;
		busy = { cancel: function () { cancelled = true; NS.cancel(); } };
		NS.scan(ids, onProg).then(function (r) {
			busy = null;
			if (src.photos) { P.photos = true; save(); }
			if (cancelled || r.cancelled) { refreshing = null; paintRefresh(); showProg(false); toast('Cancelled.'); return; }
			src.limited = r.limited;
			/* file.nid = the row number in the native scan: how thumb / open / hash find the file */
			var items = r.rows.map(function (x, k) { return { path: name + '/' + x[0], size: x[1], mtime: x[2], dir: !!x[3], file: x[3] ? null : { nid: k } }; });
			nat = { name: name, items: items };
			var raw = L.fromPaths(items, name); raw.errors = nat.errors = (r.errors || []).map(function (e) { return { path: e[0] ? name + '/' + e[0] : name, why: e[1] }; });
			finish(raw, 'paths'); nativeRecent();
		}, function (e) { busy = null; refreshing = null; paintRefresh(); showProg(false); toast(e && e.message || String(e), 6000); nativeRecent(); });
	}
	function nativeRecent() {
		if (!NS || !$('st-places')) return;
		Promise.all([NS.list(), exist || !NS.places ? exist : NS.places(PLACES.map(function (p) { return p[2]; })), NS.apps ? NS.apps.usage().catch(function () { return null; }) : null]).then(function (a) {
			usageState = a[2]; paintGroups();
			known = a[0] || []; exist = a[1];
			var h = '', done = {};
			function tile(icon, nm, sub, attr, x) {
				return '<div class="st-place"><button type="button" ' + attr + '><span class="st-pic" aria-hidden="true">' + icon + '</span><span class="st-ptx"><b>' + esc(nm) + '</b><small>' + sub + '</small></span></button>' +
					(x != null ? '<button type="button" class="st-rx" data-rx="' + x + '" aria-label="Forget ' + esc(nm) + '">×</button>' : '') + '</div>';
			}
			if (NS.apps && usageState && usageState.can) h += tile('📱', 'Apps', usageState.on ? 'The biggest, their cache, not opened lately' : 'See how much each app takes', 'data-place="apps"');
			if (NS.photos) h += tile('📷', 'Photos & videos', 'Biggest videos, screenshots, copies', 'data-place="photos"');
			else PLACES.forEach(function (p, k) {
				var at = known.findIndex(function (f) { return placeOf(f) === k; });
				if (at >= 0) { done[at] = 1; h += tile(p[0], p[1], '✓ Allowed: tap to look', 'data-rk="' + at + '"', at); }
				else if (!exist || exist.indexOf(p[2]) >= 0) h += tile(p[0], p[1], 'Tap, then allow', 'data-place="' + p[2] + '"');
			});
			known.forEach(function (f, k) { if (!done[k]) h += tile('📁', f.name, '✓ Allowed: tap to look', 'data-rk="' + k + '"', k); });
			$('st-places').innerHTML = h;
			var n = allIds().length; $('st-all').hidden = n < 2; $('st-all').textContent = 'Look at all ' + n + ' together';
		});
	}
	function nativeSpace() {
		NS.space().then(function (s) {
			spaceNow = s; paintGroups();
			var el = $('st-space'); if (!el || !s || !(s.total > 0)) return;
			var used = s.total - (s.free || 0), pc = L.pct(used, s.total);
			el.innerHTML = '<div class="st-spline"><b>' + B(s.free || 0) + ' free</b><span>of ' + B(s.total) + ' on this phone</span></div><div class="st-sbar"><b style="width:' + pc.toFixed(1) + '%"></b></div>';
		}, function () {});
	}
	/* the whole phone in groups (Android, once Usage access is on) */
	function paintGroups() {
		var el = $('st-groups'), u = usageState, s = spaceNow; if (!el) return;
		el.hidden = !(u && u.on && u.apps > 0 && s && s.total > 0); if (el.hidden) return;
		var used = s.total - s.free, g = [['Apps & system', u.apps, '#ea580c'], ['Videos', u.videos, '#e11d48'], ['Pictures', u.images, '#2563eb'], ['Audio', u.audio, '#9333ea'], ['Other files', u.files, '#16a34a']];
		var sum = 0; g.forEach(function (x) { sum += x[1] || 0; }); if (used > sum) g[0][1] += used - sum;
		el.innerHTML = '<div class="st-stack" role="img" aria-label="What fills this phone">' + g.map(function (x) { return '<span style="background:' + x[2] + ';width:' + L.pct(x[1], s.total).toFixed(2) + '%"></span>'; }).join('') + '</div><div class="st-glist">' +
			g.map(function (x) { return '<span><i class="st-sw" style="background:' + x[2] + '"></i> ' + esc(x[0]) + ' <b>' + B(x[1] || 0) + '</b></span>'; }).join('') + '</div>';
		$('st-space').classList.add('st-nobar');
	}

	/* ---------- app: how much each app takes (Android) ---------- */
	var appList = null, appSort = 'size', appIcons = {};
	function openApps() {
		if (usageState && usageState.on) { showApps(); return; }
		var d = ask('See how much each app takes?', '<p>Android shares app sizes only if you turn on <b>Usage access</b> for MES Storage. The app then reads how big each app is, its cache, and when you last opened it.</p><p>This stays on your phone: it is never uploaded or shared. You can turn it off again in the same place.</p>',
			'Open Settings', function () { waitUsage = true; NS.apps.allow().catch(function (e) { toast(e && e.message || 'Could not open Settings'); }); });
		d.setAttribute('data-kind', 'usage');
	}
	var waitUsage = false;
	if (NS && NS.apps) document.addEventListener('visibilitychange', function () {
		if (document.visibilityState !== 'visible') return;
		if (waitUsage || ($('st-apps') && !$('st-apps').hidden)) NS.apps.usage().then(function (u) { usageState = u; if (u.on) { waitUsage = false; showApps(true); } });
		else if (!$('st-pick').hidden) { nativeRecent(); nativeSpace(); }
	});
	function showApps(keep) {
		var s = $('st-apps');
		if (!s) {
			s = document.createElement('section'); s.id = 'st-apps'; s.className = 'tu-card'; $('st-pick').after(s);
			s.onclick = function (e) {
				var b = e.target.closest('[data-pkg]'), o = e.target.closest('[data-as]');
				if (b) NS.apps.info(b.getAttribute('data-pkg')).catch(function (er) { toast(er && er.message || 'Could not open that app'); });
				else if (o) { appSort = o.getAttribute('data-as'); paintApps(); }
				else if (e.target.closest('#st-appback')) closeApps();
			};
			s.oninput = function (e) { if (e.target.id === 'st-appq') paintAppRows(); };
		}
		$('st-pick').hidden = true; s.hidden = false;
		if (!keep || !appList) { s.innerHTML = '<p>Adding up your apps…</p>'; window.scrollTo(0, 0); }
		NS.apps.list().then(function (l) { appList = l; paintApps(); }, function (e) { closeApps(); toast(e && e.message || 'Could not read the app sizes', 5000); });
	}
	function closeApps() { $('st-apps').hidden = true; $('st-pick').hidden = false; nativeRecent(); nativeSpace(); window.scrollTo(0, 0); }
	function appTotal(a) { return a.app + a.data + a.cache; }
	function paintApps() {
		var q = $('st-appq') ? $('st-appq').value : '', all = 0, cache = 0;
		appList.forEach(function (a) { all += appTotal(a); cache += a.cache; });
		$('st-apps').innerHTML = '<div class="st-sumhead"><h2 class="st-h">Apps</h2><button type="button" class="tu-btn tu-btn--ghost" id="st-appback">‹ Back</button></div>' +
			'<div class="st-stats"><div class="st-stat"><b>' + B(all) + '</b><span>' + N(appList.length) + ' apps</span></div><div class="st-stat"><b>' + B(cache) + '</b><span>of it is cache (safe to clear)</span></div></div>' +
			'<p class="tu-note">Tap an app to open its settings: clear its cache there, or uninstall it.</p>' +
			'<input class="tu-input" id="st-appq" type="search" placeholder="Find an app" aria-label="Find an app" autocomplete="off">' +
			'<div class="tu-chips st-bcats">' + [['size', 'Biggest'], ['cache', 'Most cache'], ['last', 'Not opened lately']].map(function (x) { return '<button type="button" class="tu-chip" data-as="' + x[0] + '" aria-pressed="' + (appSort === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div><div id="st-approws"></div>';
		$('st-appq').value = q; paintAppRows();
	}
	function paintAppRows() {
		var f = L.fold($('st-appq').value.trim()), now = Date.now(), l = appList.filter(function (a) { return !f || L.fold(a.n).indexOf(f) >= 0; });
		if (appSort === 'last') l = l.filter(function (a) { return a.last > 0 && now - a.last > 30 * 864e5; });
		l.sort(appSort === 'cache' ? function (a, b) { return b.cache - a.cache; } : appSort === 'last' ? function (a, b) { return a.last - b.last; } : function (a, b) { return appTotal(b) - appTotal(a); });
		var mx = 1; l.forEach(function (a) { mx = Math.max(mx, appTotal(a)); });
		$('st-approws').innerHTML = l.length ? l.map(function (a) {
			var w = function (v) { return (v / mx * 100).toFixed(2) + '%'; };
			return '<button type="button" class="st-app" data-pkg="' + esc(a.p) + '"><span class="st-th" data-ic="' + esc(a.p) + '"' + (appIcons[a.p] ? ' style="background-image:url(' + appIcons[a.p] + ')"' : '') + ' aria-hidden="true"></span><span class="st-apt"><span class="st-apn"><b>' + esc(a.n) + '</b><b>' + B(appSort === 'cache' ? a.cache : appTotal(a)) + '</b></span>' +
				'<span class="st-apbar" aria-hidden="true"><i style="width:' + w(a.app) + ';background:#0d9488"></i><i style="width:' + w(a.data) + ';background:#ea580c"></i><i style="width:' + w(a.cache) + ';background:#94a3b8"></i></span>' +
				'<span class="st-pathsm">App ' + B(a.app) + ' · data ' + B(a.data) + ' · cache ' + B(a.cache) + (a.last > 0 && now - a.last > 30 * 864e5 ? ' · last opened ' + L.ageText(a.last, now) : '') + '</span></span></button>';
		}).join('') : '<p class="st-empty">' + (f ? 'No app with that name.' : 'None: you opened every app in the last month, or Android kept no record.') + '</p>';
		[].forEach.call($('st-approws').querySelectorAll('[data-ic]'), function (el) {
			var p = el.getAttribute('data-ic'); if (appIcons[p]) return;
			NS.apps.icon(p).then(function (u) { appIcons[p] = u; if (u) el.style.backgroundImage = 'url(' + u + ')'; });
		});
	}

	/* ---------- app: a question in the app's own look -> the dialog; ok runs only on the button ---------- */
	function ask(title, html, okText, ok, danger) {
		var d = $('st-ask');
		if (!d) { d = document.createElement('dialog'); d.id = 'st-ask'; d.className = 'st-info st-hdlg'; $('st').appendChild(d); d.addEventListener('click', function (e) { if (e.target === d) d.close(); }); }
		d.removeAttribute('data-kind'); d.setAttribute('aria-label', title);
		d.innerHTML = '<h3>' + title + '</h3>' + html + '<div class="tu-row st-askrow"><button type="button" class="tu-btn tu-btn--ghost" id="st-askno">Cancel</button><button type="button" class="tu-btn tu-btn--primary' + (danger ? ' st-danger' : '') + '" id="st-askok">' + okText + '</button></div>';
		$('st-askno').onclick = function () { d.close(); }; $('st-askok').onclick = function () { d.close(); ok(); };
		d.showModal(); return d;
	}

	/* ---------- app: picking files and deleting them ---------- */
	/* the phone's bin first (Photos: Recently Deleted; Android: its media bin); what has no bin is only deleted after a second, separate question */
	var picking = false, picked = new Set(), nat = null, deleting = false;   // nat = {name, items, errors}: the last scan, to redraw without the deleted files
	function pickBar() {
		var b = $('st-pickbar'), n = picked.size, t = 0; picked.forEach(function (i) { t += M.size[i]; });
		if (!b) {
			b = document.createElement('div'); b.id = 'st-pickbar'; b.className = 'st-pickbar'; $('st').appendChild(b);
			b.onclick = function (e) { if (e.target.closest('#st-pkx')) stopPick(); else if (e.target.closest('#st-pkd')) startDelete(Array.from(picked)); };
		}
		b.hidden = !picking || !M;
		b.innerHTML = '<span><b>' + (n ? N(n) + (n === 1 ? ' file' : ' files') + ' · ' + B(t) : 'Tap the files to delete') + '</b></span><button type="button" class="tu-btn tu-btn--ghost" id="st-pkx">Cancel</button><button type="button" class="tu-btn st-danger" id="st-pkd"' + (n ? '' : ' disabled') + '>Delete…</button>';
	}
	function stopPick() { picking = false; picked.clear(); renderList(); pickBar(); }
	function inPhotos(i) { return !!(src && src.photos) && (/^Photos library\//.test(L.pathOf(M, i).replace(/^My folders\//, ''))); }
	function names(ids) { return '<ul class="st-asklist">' + ids.slice(0, 5).map(function (i) { return '<li>' + esc(showName(i)) + ' <small>' + B(M.size[i]) + '</small></li>'; }).join('') + (ids.length > 5 ? '<li>and ' + N(ids.length - 5) + ' more</li>' : '') + '</ul>'; }
	function sizeOf(ids) { var t = 0; ids.forEach(function (i) { t += M.size[i]; }); return t; }
	function startDelete(ids) {
		if (deleting || !ids.length) return;
		if (ids.length > 1000) { toast('That is a lot at once: pick up to 1,000 files.', 5000); return; }
		var all = confirmedSets ? L.setsAllPicked(confirmedSets, new Set(ids)) : [], inBin = ids.filter(function (i) { return L.binned(M.names[i]); });
		if (inBin.length === ids.length) { askForever(ids, 'already in your phone\'s trash'); return; }
		var warn = all.length ? '<p class="st-warnbox"><b>Careful:</b> this includes every copy of ' + (all.length === 1 ? 'one file' : N(all.length) + ' files') + ', so none would be left.</p>' : '';
		/* Android and iPhone Photos ask by themselves; the app asks first when they would not, or when every copy is picked */
		var own = warn || (isIOS && ids.some(function (i) { return !inPhotos(i); }));
		if (!own) { doDelete(ids, false); return; }
		ask('Delete ' + (ids.length === 1 ? 'this file' : N(ids.length) + ' files') + '?', names(ids) + warn + '<p>' + B(sizeOf(ids)) + (!isIOS ? ' will go to your phone\'s trash where there is one.' : ids.some(inPhotos) ? ' will go to Recently Deleted, in Photos and in Files.' : ' will go to Recently Deleted in the Files app, if this place has one.') + '</p>', 'Delete', function () { doDelete(ids, false); }, true);
	}
	function askForever(ids, why) {
		ask('Delete for good?', names(ids) + '<p>' + (ids.length === 1 ? 'This file is ' : 'These ' + N(ids.length) + ' files are ') + why + '. Deleting frees ' + B(sizeOf(ids)) + ' now and <b>can\'t be undone</b>.</p>', 'Delete for good', function () { doDelete(ids, true); }, true);
	}
	function doDelete(ids, forever) {
		var by = {}, m = M; ids.forEach(function (i) { by[nid(i)] = i; });
		var app = !isIOS ? 'your Gallery or Files app' : ids.every(inPhotos) ? 'Photos' : ids.some(inPhotos) ? 'Photos and Files' : 'the Files app';
		deleting = true; if (!isIOS || !ids.every(inPhotos)) toast('Deleting…', 60000);
		NS.remove(Object.keys(by).map(Number), forever).then(function (r) {
			deleting = false; if (m !== M) return;
			var bytes = 0, done = r.done || []; done.forEach(function (k) { bytes += M.size[by[k]]; });
			var left = (r.noBin || []).map(function (k) { return by[k]; }), fail = r.failed || [];
			var sz = left.map(function (i) { return nid(i); });
			if (done.length) { dropRows(done); }
			var msg = !done.length ? '' : forever ? 'Deleted ' + N(done.length) + (done.length === 1 ? ' file. ' : ' files. ') + B(bytes) + ' is free again.' :
				'Moved ' + N(done.length) + (done.length === 1 ? ' file' : ' files') + ' to ' + (isIOS ? 'Recently Deleted' : 'your phone\'s trash') + '. The ' + B(bytes) + ' comes back after 30 days, or now if you empty it in ' + app + '.';
			if (fail.length) msg += (msg ? ' ' : '') + N(fail.length) + (fail.length === 1 ? ' file was' : ' files were') + ' not deleted: ' + fail[0][1] + '.';
			if (msg) toast(msg, 9000); else if (r.cancelled) toast('Nothing was deleted.'); else toast('', 1);
			if (left.length && !r.cancelled) {
				var back = {}; for (var i = 0; i < M.n; i++) if (nid(i) >= 0) back[nid(i)] = i;
				askForever(sz.map(function (k) { return back[k]; }), (isIOS ? 'in a folder' : 'of a kind your phone') + (isIOS ? ' without a Recently Deleted' : ' has no trash for'));
			}
		}, function (e) { deleting = false; toast(e && e.message || 'Nothing was deleted.', 6000); });
	}
	/* redraw without the deleted files, keeping the open folder, tab and the finished copy check */
	function dropRows(rows) {
		var gone = new Set(rows), zp = L.pathOf(M, zoom), oldH = {}, run = hashRun, k, i, oz = zoom;
		for (k in hashes) if (nid(+k) >= 0) oldH[nid(+k)] = hashes[k];
		nat.items = nat.items.filter(function (x) { return !x.file || !gone.has(x.file.nid); });
		var raw = L.fromPaths(nat.items, nat.name); raw.errors = nat.errors;
		M = L.build(raw); sel = -1; hover = -1; expanded = new Set(); moreN = new Map(); picked.clear(); picking = false;
		zoom = findPath(zp); if (zoom < 0) zoom = 0;
		hashes = {}; for (i = 0; i < M.n; i++) if (oldH[nid(i)]) hashes[i] = oldH[nid(i)];
		hashRun = run && run.done && run.zoom === oz ? Object.assign({}, run, { zoom: zoom }) : null;
		renderAll(); pickBar(); nativeSpace();
	}

	/* plain multi-file picker (phones): every picked file sits in one made-up folder */
	$('st-files').onclick = function () { $('st-fileinput').value = ''; $('st-fileinput').click(); };
	$('st-fileinput').onchange = function () {
		var fl = this.files; if (!fl || !fl.length) return;
		src = { kind: 'files' };
		fromFileList(Array.prototype.slice.call(fl), 'Picked files');
	};
	function fromFileList(arr, root) {
		showProg(true);
		var items = [], k = 0, cancelled = false, bytes = 0, dirs = Object.create(null), nd = 0;
		busy = { cancel: function () { cancelled = true; } };
		(function step() {
			if (cancelled) { busy = null; showProg(false); toast('Cancelled.'); return; }
			var end = Math.min(arr.length, k + 4000);
			for (; k < end; k++) {
				var f = arr[k], p = f.webkitRelativePath || (root || 'Picked files') + '/' + f.name;
				items.push({ path: p, size: f.size, mtime: f.lastModified, file: f }); bytes += f.size;
				var d = p.slice(0, p.lastIndexOf('/')); if (!dirs[d]) { dirs[d] = 1; nd++; }
			}
			onProg({ files: k, dirs: nd, bytes: bytes, path: arr[k - 1] ? arr[k - 1].webkitRelativePath : '' });
			if (k < arr.length) return void setTimeout(step, 0);
			busy = null;
			finish(L.fromPaths(items), 'paths');
		})();
	}
	/* dropped folders (FileSystemEntry): one, or several in one total. The same entries can be read again for Refresh. */
	function scanParts(parts) {
		src = parts.length === 1 ? parts[0] : { kind: 'set', parts: parts };
		showProg(true);
		var cancelled = false, was = { files: 0, dirs: 0, bytes: 0 }, now = null;
		busy = { cancel: function () { cancelled = true; } };
		function prog(p) { now = p; onProg({ files: was.files + p.files, dirs: was.dirs + p.dirs, bytes: was.bytes + p.bytes, path: p.path }); }
		(async function () {
			for (var k = 0; k < parts.length; k++) {
				var pt = parts[k], opt = { onProgress: prog, cancelled: function () { return cancelled; } }, raw = null; now = null;
				if (pt.raw && !refreshing) continue;   /* already scanned: only the new folder is read */
				if (pt.kind === 'entry') raw = await W3.scanEntry(pt.e, opt);
				else if (pt.kind === 'handle') raw = await L.scanHandle(pt.h, opt);
				else continue;                          /* a file list from the browser can't be read again */
				if (!raw || cancelled) { stopped(); return; }
				if (!refreshing && parts.some(function (q, j) { return j < k && q.raw && q.raw.names[0] === raw.names[0] && q.raw.names.length === raw.names.length && sumOf(q.raw) === sumOf(raw); })) {
					parts.splice(k--, 1); setTimeout(toast, 60, raw.names[0] + ' is already in the total, so it was not added twice.', 5000); continue;
				}
				pt.raw = raw; if (now) { was.files += now.files; was.dirs += now.dirs; was.bytes += now.bytes; }
			}
			busy = null;
			if (parts.length === 1) src = parts[0];
			finish(parts.length === 1 ? parts[0].raw : W3.combine(parts.map(function (x) { return x.raw; }), 'Added folders'), 'paths');
		})().catch(function (e) { stopped(e && e.message || String(e)); });
		function stopped(err) {
			busy = null; var rf = refreshing; refreshing = null; showProg(false); if (rf) paintRefresh();
			var left = parts.filter(function (x) { return x.raw; });
			if (!rf && left.length && M) { src = left.length === 1 ? left[0] : { kind: 'set', parts: left }; $('st-pick').hidden = true; $('st-res').hidden = false; }
			toast(err ? 'The scan stopped: ' + err : rf ? 'Refresh stopped. Showing the last scan.' : 'Cancelled.');
		}
	}
	function sumOf(raw) { var t = 0; for (var i = 0; i < raw.size.length; i++) t += raw.size[i]; return t; }
	/* what is on screen, as parts a new folder can join; null = can't be added to */
	function partsNow() {
		if (!M || !src || mode === 'demo' || M.report || NS) return null;
		if (src.kind === 'set') return src.parts.slice();
		if (!lastRaw) return null;
		src.raw = lastRaw; return [src];
	}

	/* drag and drop anywhere on the tool */
	var dropZone = $('st');
	['dragenter', 'dragover'].forEach(function (ev) { dropZone.addEventListener(ev, function (e) { if (!e.dataTransfer || [].indexOf.call(e.dataTransfer.types || [], 'Files') < 0) return; e.preventDefault(); $('st-drop').classList.add('st-over'); }); });
	['dragleave', 'drop'].forEach(function (ev) { dropZone.addEventListener(ev, function (e) { if (ev === 'dragleave' && dropZone.contains(e.relatedTarget)) return; $('st-drop').classList.remove('st-over'); }); });
	dropZone.addEventListener('drop', function (e) {
		if (!e.dataTransfer || !e.dataTransfer.items || !e.dataTransfer.items.length) return;
		e.preventDefault();
		if (busy) return toast('A scan is already running.');
		var dirs = [], txt = null, handle = null;
		for (var i = 0; i < e.dataTransfer.items.length; i++) {
			var it = e.dataTransfer.items[i]; if (it.kind !== 'file') continue;
			var en = it.webkitGetAsEntry ? it.webkitGetAsEntry() : null;
			if (en && en.isDirectory) dirs.push(en);
			else { var fl = it.getAsFile ? it.getAsFile() : null; if (fl && /\.txt$/i.test(fl.name)) txt = txt || fl; else if (!en && it.getAsFileSystemHandle) handle = handle || it.getAsFileSystemHandle(); }
		}
		/* entries, not handles: the browser blocks handles to Desktop, Library, the disk... with a warning, and lets the same folders through as entries */
		if (dirs.length) { addEntries(dirs); return; }
		if (txt) { readLocFile(txt); return; }
		if (handle) { handle.then(function (h) { if (h && h.kind === 'directory') scanFromHandle(h); else toast('That is a file. Drop a folder to see what is inside it.'); }, function () { toast('Could not open what was dropped.'); }); return; }
		toast('That is a file. Drop a folder to see what is inside it.');
	});
	function addEntries(dirs) {
		/* ➕ was pressed, or browsers are being collected: join what is on screen */
		var old = !$('st-res').hidden && (adding || P.look === 'browsers') && partsNow() || [];
		adding = false;
		scanParts(old.concat(dirs.map(function (d) { return { kind: 'entry', e: d }; })));
	}

	/* ---------- made-up example ---------- */
	function demoRaw() {
		var s = 20240917;
		function rnd() { s |= 0; s = s + 0x6D2B79F5 | 0; var t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
		function ri(a, b) { return Math.floor(a + rnd() * (b - a + 1)); }
		function when(y0, y1) { return Date.UTC(y0, 0, 1) + rnd() * (Date.UTC(y1, 11, 31) - Date.UTC(y0, 0, 1)); }
		var it = [], R = 'Example folder';
		function f(p, size, mt) { it.push({ path: R + '/' + p, size: Math.round(size), mtime: mt }); }
		var photoSizes = [];
		for (var y = 2016; y <= 2025; y++) for (var i = 0, n = ri(250, 700); i < n; i++) {
			var sz = ri(1.8e6, 7.5e6), ex = y >= 2020 && rnd() < 0.4 ? 'HEIC' : 'JPG'; photoSizes.push(sz);
			f('Photos/' + y + '/' + (rnd() < 0.08 ? 'Screenshot ' + y + '-' + ri(1, 12) + '-' + ri(1, 28) + '.png' : 'IMG_' + ri(1000, 9999) + '.' + ex), sz, when(y, y));
		}
		for (i = 0; i < 46; i++) f('Videos/' + ['Holiday', 'Birthday', 'Drone', 'Concert', 'Screen recording', 'Lecture'][i % 6] + ' ' + (i + 1) + '.' + (i % 3 ? 'mp4' : 'mov'), ri(1.5e8, 4.2e9), when(2017, 2025));
		f('Videos/Camtasia/Math Q&A 72.tscproj', 2.1e6, when(2025, 2025)); f('Videos/Camtasia/Math Q&A 72 recording.trec', 8.9e9, when(2025, 2025));
		var artists = ['The Lumens', 'Ada Park', 'Northbound', 'Kilo Echo', 'Mira Sol', 'Static Pines'];
		artists.forEach(function (a) { for (var al = 1; al <= ri(2, 5); al++) for (var t = 1; t <= ri(8, 14); t++) f('Music/' + a + '/Album ' + al + '/' + ('0' + t).slice(-2) + ' Track.mp3', ri(3e6, 11e6), when(2012, 2019)); });
		['website', 'mobile-app', 'thesis-code', 'game-jam'].forEach(function (pr, pi) {
			for (var m = 0; m < 160; m++) for (var j = 0, fn = ri(5, 40); j < fn; j++) f('Projects/' + pr + '/node_modules/pkg-' + m + '/' + (j % 5 ? 'lib/' : '') + 'file' + j + '.' + (j % 4 ? 'js' : 'json'), ri(400, 60e3), when(2021 + (pi % 3), 2024));
			for (j = 0; j < 60; j++) f('Projects/' + pr + '/src/module' + j + '.' + (pi === 2 ? 'py' : 'ts'), ri(1e3, 30e3), when(2022, 2025));
			f('Projects/' + pr + '/.git/objects/pack/pack-' + pi + '.pack', ri(3e7, 4e8), when(2023, 2025));
			it.push({ path: R + '/Projects/' + pr + '/build', dir: true });
		});
		var dl = ['Setup-Editor.exe', 'Office-Installer.dmg', 'Drivers.zip', 'ubuntu-24.04-desktop-amd64.iso', 'tax-return-2023.pdf', 'Invoice 4471.pdf', 'Slides.pptx', 'dataset.csv'];
		dl.forEach(function (d, k) { f('Downloads/' + d, [9e7, 2.4e8, 6e7, 6.1e9, 4e5, 1.2e5, 1.5e7, 3.3e8][k], when(2019, 2025)); });
		for (i = 0; i < 60; i++) { var ps = photoSizes[ri(0, photoSizes.length - 1)]; f('Downloads/IMG_' + ri(1000, 9999) + ' (1).JPG', ps, when(2021, 2025)); }
		f('Downloads/Office-Installer (1).dmg', 2.4e8, when(2024, 2024)); f('Downloads/ubuntu-24.04-desktop-amd64 (2).iso', 6.1e9, when(2025, 2025));
		for (i = 0; i < 180; i++) f('Documents/' + ['Work', 'School', 'Home', 'Taxes'][i % 4] + '/' + ['Notes', 'Report', 'Budget', 'Letter', 'Plan'][i % 5] + ' ' + i + '.' + ['docx', 'xlsx', 'pdf', 'txt', 'md'][i % 5], ri(8e3, 4e6), when(2015, 2025));
		f('Backups/Laptop backup 2019.zip', 3.4e9, when(2019, 2019)); f('Backups/Phone backup 2020.zip', 2.2e9, when(2020, 2020)); f('Backups/Old disk image.dmg', 1.1e10, when(2018, 2018));
		it.push({ path: R + '/Old stuff/To sort', dir: true }); it.push({ path: R + '/Old stuff/Empty album', dir: true });
		var raw = L.fromPaths(it, R);
		raw.errors = [{ path: R + '/Library/Private', why: 'No permission to read this folder (NotAllowedError) [example]' }];
		return raw;
	}
	$('st-demo').onclick = function () { src = { kind: 'demo' }; finish(demoRaw(), 'demo'); toast('A made-up folder of about 20,000 files, so you can try the charts.'); };

	/* ---------- after a scan ---------- */
	function model(raw) {
		var m = L.build(raw); m.abs = raw.abs || ''; m.combo = !!raw.combo; m.report = raw.report ? raw : null; m.skipped = raw.skipped || [];
		if (m.abs) OS = m.abs === 'win' ? 'win' : 'mac';
		if (m.report) { LINUX = raw.os === 'linux'; if (/^(dup|old|empty|local)$/.test(P.tab)) P.tab = 'big'; }
		$('st').classList.toggle('st-isreport', !!m.report);
		return m;
	}
	function findPath(path) { if (!path) return -1; for (var i = 0; i < M.n; i++) if (L.pathOf(M, i) === path) return i; return -1; }
	function finish(raw, how) {
		var rf = refreshing; refreshing = null; lastRaw = raw;
		if (rf) {
			clearInterval(progTimer);
			var keepOpen = new Set(); expanded.forEach(function (i) { keepOpen.add(L.pathOf(M, i)); });
			mode = how; M = model(raw); hover = -1; moreN = new Map(); hashes = {}; hashRun = null; thumbs = {}; picking = false; picked.clear(); pickBar();
			if (locParsed && locParsed.root === M.names[0]) L.applyLocation(M, locParsed); else locParsed = null;
			if (!M.loc && P.col === 'where') P.col = 'folder';
			if (!M.loc && P.tab === 'local') P.tab = 'big';
			var z = findPath(rf.zoom); zoom = z >= 0 && M.isDir[z] ? z : 0; sel = findPath(rf.sel);
			expanded = new Set(); for (var k = 0; k < M.n; k++) if (M.isDir[k] && keepOpen.has(L.pathOf(M, k))) expanded.add(k);
			renderAll(); paintRefresh();
			var d = M.total[0] - rf.total, df = M.files[0] - rf.files;
			toast('Refreshed: ' + B(M.total[0]) + ' · ' + N(M.files[0]) + ' files' + (d || df ? ' (' + (d >= 0 ? '+' : '−') + B(Math.abs(d)) + ', ' + (df >= 0 ? '+' : '−') + N(Math.abs(df)) + ' files)' : ' (no change)') + (z < 0 && rf.zoom.indexOf('/') > 0 ? '. The folder you were in is gone, so this shows the top.' : '.'));
			return;
		}
		showProg(false);
		mode = how; M = model(raw); zoom = 0; sel = -1; hover = -1; expanded = new Set(); moreN = new Map(); focusCat = -1; hashes = {}; hashRun = null; bigN = 50; bigCat = -1; thumbs = {}; picking = false; picked.clear(); pickBar();
		if (locParsed && locParsed.root === M.names[0]) L.applyLocation(M, locParsed); else locParsed = null;
		if (!M.loc && P.col === 'where') P.col = 'folder';
		if (!M.loc && P.tab === 'local') P.tab = 'big';
		$('st-pick').hidden = true; $('st-res').hidden = false; adding = false; clean = [];
		if ((isPhone || NS) && !M.loc) $('st-cloudsec').hidden = true;   /* the cloud check needs a Mac / Windows command */
		if (isPhone || NS) { P.tab = 'big'; $('st-sum').after($('st-listsec')); }   /* phones: the biggest files come first, then the chart */
		if (M.n < 2) toast('The folder is empty, or the browser showed none of its files.');
		renderAll();
		setTimeout(function () { $('st-sum').scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 30);
	}
	$('st-new').onclick = function () { $('st-res').hidden = true; $('st-pick').hidden = false; M = null; lastRaw = null; adding = false; clean = []; if (NS) { picking = false; picked.clear(); pickBar(); nativeRecent(); nativeSpace(); window.scrollTo(0, 0); } else $('st-pick').scrollIntoView({ block: 'center' }); };
	/* app (Android): Back closes the sheet or Fill window, then goes up a folder, then back to the first screen. false = nothing to do here, so the
	   phone leaves the app (MainActivity asks). */
	if (NS) window.MESBack = function () {
		var d = $('st-sheet'), q = $('st-ask'), ap = $('st-apps'), fill = document.querySelector('#st .mes-pfill .mes-pbtn[aria-pressed="true"]');
		if (busy) { busy.cancel(); return true; }
		if (q && q.open) { q.close(); return true; }
		if (ap && !ap.hidden) { closeApps(); return true; }
		if (M && picking && !(d && d.open)) { stopPick(); return true; }
		if (!M) return false;
		if (d && d.open) d.close(); else if (fill) fill.click(); else if (zoom > 0) up(); else $('st-new').click();
		return true;
	};
	$('st-again').onclick = function () {
		if (!src) return;
		if (/^(handle|native|entry|set|report)$/.test(src.kind)) doRefresh();
		else if (src.kind === 'demo') { if (M.report) useReport(demoReport(M.report.what), true); else $('st-demo').click(); }
		else if (src.kind === 'files') { toast('Pick the files again.'); $('st-files').click(); }
		else { toast('The browser needs you to pick the folder again.'); $('st-choose').click(); }
	};

	function renderAll() { renderSummary(); renderCloud(); renderBrowsers(); renderClean(); paintSeg(); renderZoom(); }
	function renderZoom() { renderCrumbs(); drawChart(); renderInfo(); renderLegend(); renderTable(); renderList(); }

	function renderSummary() {
		var bt = L.byType(M, 0), big = L.largestFiles(M, 1, 0)[0], cat = bt.cats[0];
		$('st-rootname').textContent = M.names[0] + (mode === 'demo' ? ' (made up)' : '');
		var rp = M.report, dk = rp && rp.disk, whole = rp && rp.what === 'all';
		$('st-add').hidden = !partsNow() || isPhone;
		$('st-stats').innerHTML = [
			['<b>' + B(M.total[0]) + '</b><span>' + (rp ? 'used on disk' : 'in total') + '</span>'],
			[dk ? '<b>' + B(dk.free) + '</b><span>free of ' + B(dk.total) + '</span>' : ''],
			[rp ? '' : '<b>' + N(M.files[0]) + '</b><span>files</span>'],
			[isPhone || NS || rp ? '' : '<b>' + N(M.dirs[0]) + '</b><span>folders</span>'],
			[rp ? '' : cat ? '<b>' + esc(cat.name) + '</b><span>biggest type: ' + B(cat.bytes) + ' (' + L.fmtPct(L.pct(cat.bytes, M.total[0])) + ')</span>' : ''],
			[big != null ? '<b>' + B(M.size[big]) + '</b><span>largest file: ' + esc(M.names[big]) + '</span>' : '']
		].concat(M.loc ? [['<b class="st-locv">' + B(M.loc.localB[0]) + '</b><span>💻 on this computer (' + N(M.loc.localN[0]) + ' files)</span>'], ['<b class="st-cldv">' + B(M.loc.cloudB[0]) + '</b><span>☁️ only in the cloud (' + N(M.loc.cloudN[0]) + ' files)</span>']] : [])
		.filter(function (x) { return x[0]; }).map(function (x) { return '<div class="st-stat">' + x[0] + '</div>'; }).join('');
		var w = $('st-warn');
		if (M.errors.length) { w.hidden = false; w.innerHTML = N(M.errors.length) + ' item' + (M.errors.length > 1 ? 's' : '') + ' could not be read and ' + (M.errors.length > 1 ? 'are' : 'is') + ' not counted. <button type="button" id="st-goerr">See which</button>'; $('st-goerr').onclick = function () { setTab('err'); $('st-listsec').scrollIntoView({ block: 'start', behavior: 'smooth' }); }; }
		else w.hidden = true;
		var wn = $('st-wnote'); if (!wn) { wn = document.createElement('p'); wn.id = 'st-wnote'; wn.className = 'tu-note'; w.after(wn); }
		var wt = [];
		if (rp && rp.cut) wt.push('<b>This list stops early</b>: the command was closed before it finished, so sizes are missing. Run it again and wait for "Done".');
		if (rp) wt.push('Sizes come from the command' + (rp.os === 'win' ? '' : ' and are the real space on disk') + '. Only folders and files over ' + (whole ? '5' : '1') + ' MB are listed, smaller ones are added up as "(smaller files)".');
		if (!rp && M.abs) wt.push((M.abs === '/' ? 'External drives and system volumes are left out, so nothing counts twice. ' : '') + 'Cloud-only files and virtual disk images count at full size here, so the total can be more than your disk uses.');
		if (!rp && M.rest && M.rest.some(function (x) { return x; })) wt.push('More than 300,000 files: files under 1 MB are added up per folder.');
		wn.hidden = !wt.length; wn.innerHTML = wt.join(' ');
		var pn = $('st-pnote'); if (!pn) { pn = document.createElement('p'); pn.id = 'st-pnote'; pn.className = 'tu-note'; w.after(pn); }
		pn.hidden = !(src && src.photos);
		pn.innerHTML = (src && src.limited ? '<b>You allowed only some photos</b>, so only those are counted. To count all: Settings &gt; Apps &gt; MES Storage &gt; Photos &gt; Full Access. ' : '') + 'Photo sizes are the full originals. With "Optimize iPhone Storage" on, some originals are only in iCloud and take less room on this phone.';
	}

	/* ---------- zoom / select ---------- */
	function setZoom(i) { if (i == null || i < 0 || !M.isDir[i]) return; zoom = i; hover = -1; renderZoom(); }
	function reveal(i) {
		if (i == null || i < 0) return;
		var z = M.isDir[i] ? M.parent[i] : M.parent[i];
		if (z < 0) z = 0;
		sel = i; zoom = z;
		L.ancestors(M, i).forEach(function (a) { if (M.isDir[a]) expanded.add(a); });
		renderZoom();
		var row = document.querySelector('#st-tbody tr[data-i="' + i + '"]'); if (row) row.scrollIntoView({ block: 'nearest' });
	}
	function up() { if (zoom > 0) { sel = zoom; setZoom(M.parent[zoom]); } }
	function renderCrumbs() {
		var a = L.ancestors(M, zoom);
		$('st-crumbs').innerHTML = (zoom ? '<button type="button" data-z="' + M.parent[zoom] + '" title="Up one folder (Backspace)">⬆ Up</button><span class="st-sep">·</span>' : '') +
			a.map(function (i, k) { return '<button type="button" data-z="' + i + '"' + (i === zoom ? ' aria-current="page"' : '') + '>' + esc(M.names[i]) + '</button>' + (k < a.length - 1 ? '<span class="st-sep">›</span>' : ''); }).join('') +
			'<span class="st-sep">·</span><span>' + B(M.total[zoom]) + '</span>';
	}
	$('st-crumbs').onclick = function (e) { var b = e.target.closest('[data-z]'); if (b && !b.hasAttribute('aria-current')) setZoom(+b.getAttribute('data-z')); };
	document.addEventListener('keydown', function (e) {
		if (!M || $('st-res').hidden) return;
		var t = e.target, tag = t && t.tagName;
		if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
		if (e.key === 'Backspace' && zoom > 0) { e.preventDefault(); up(); }
	});

	/* ---------- colours ---------- */
	var HUE0 = 200;
	function hueOfTop(k) { return (HUE0 + k * 137.508) % 360; }
	function folderCol(h, ring, isFile) {
		var dk = dark();
		if (isFile) return 'hsl(' + h.toFixed(0) + ',' + (dk ? 30 : 35) + '%,' + (dk ? 62 : 72) + '%)';
		return 'hsl(' + h.toFixed(0) + ',' + (dk ? 58 : 62) + '%,' + Math.min(dk ? 66 : 70, (dk ? 40 : 42) + ring * 5) + '%)';
	}
	function typeCol(i, ring) {
		if (!M.isDir[i]) return L.CATS[M.cat[i]].color;
		var dk = dark();
		return 'hsl(215,' + (dk ? 10 : 12) + '%,' + (dk ? 30 + ring * 4 : 70 + Math.min(ring, 5) * 3) + '%)';
	}
	/* ☁️ Cloud or here: files by where they are, folders blended by how much of them is downloaded */
	var LOC_COL = { here: [22, 163, 74], cloud: [56, 189, 248], none: [148, 163, 184] };
	function mixRGB(a, b, t) { return [0, 1, 2].map(function (k) { return Math.round(a[k] + (b[k] - a[k]) * t); }); }
	function whereCol(i, ring) {
		var lo = M.loc, dk = dark(), c;
		if (!lo) c = LOC_COL.none;
		else if (!M.isDir[i]) c = lo.where[i] === 2 ? LOC_COL.cloud : lo.where[i] ? (lo.where[i] === 3 ? [21, 128, 61] : LOC_COL.here) : LOC_COL.none;
		else { var a = lo.localB[i], b = lo.cloudB[i]; c = a + b > 0 ? mixRGB(LOC_COL.cloud, LOC_COL.here, a / (a + b)) : LOC_COL.none; }
		var f = M.isDir[i] ? (dk ? -0.12 + Math.min(ring, 6) * 0.04 : -0.08 + Math.min(ring, 6) * 0.05) : (dk ? 0.05 : 0.18);
		return 'rgb(' + c.map(function (v) { return Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f)); }).join(',') + ')';
	}
	function locLine(i) {
		var lo = M.loc; if (!lo) return '';
		if (!M.isDir[i]) return ['Not in the cloud list', '💻 On this computer', '☁️ Only in the cloud (not downloaded)', '📌 Always kept on this device'][lo.where[i]];
		return '💻 ' + B(lo.localB[i]) + ' on this computer · ☁️ ' + B(lo.cloudB[i]) + ' only in the cloud' + (lo.cloudN[i] ? ' (' + N(lo.cloudN[i]) + ' files)' : '');
	}
	function cloudBadge(i) { return M.loc && !M.isDir[i] && M.loc.where[i] === 2 ? ' <span class="st-cbadge" title="Only in the cloud">☁️</span>' : ''; }
	/* Cloud or here filter: size the chart / table by only the cloud or only the downloaded bytes */
	function locF() { return P.col === 'where' && M && M.loc && P.loc !== 'all' ? P.loc : ''; }
	function VT() { var f = locF(); return f === 'cloud' ? M.loc.cloudB : f === 'here' ? M.loc.localB : M.total; }
	function VM() { if (!locF()) return M; var v = Object.create(M); v.total = VT(); return v; }
	function faded(i) { return focusCat >= 0 && (M.isDir[i] || M.cat[i] !== focusCat); }

	/* ---------- chart ---------- */
	var cv = $('st-canvas'), ctx = cv.getContext('2d'), box = $('st-chartbox');
	var ov = document.createElement('canvas'); ov.className = 'st-ov'; ov.setAttribute('aria-hidden', 'true');
	ov.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;';
	box.appendChild(ov);
	var octx = ov.getContext('2d');
	var W = 0, H = 0, DPR = 1, geo = null;   // geo: sunburst {cx, cy, r0, dr, rings, byRing} or treemap {rects: Float32Array x,y,w,h + ids}
	function sizeCanvas() {
		W = Math.max(50, box.clientWidth); H = Math.max(50, box.clientHeight); DPR = Math.min(2.5, window.devicePixelRatio || 1);
		[cv, ov].forEach(function (c) { c.width = Math.round(W * DPR); c.height = Math.round(H * DPR); c.style.width = W + 'px'; c.style.height = H + 'px'; });
		ctx.setTransform(DPR, 0, 0, DPR, 0, 0); octx.setTransform(DPR, 0, 0, DPR, 0, 0);
	}
	function drawChart() {
		if (!M || $('st-res').hidden) return;
		renderNeed();
		/* on a narrow screen a sunburst is round: make the box square instead of leaving empty space above and below */
		var fill = $('st-chartsec').classList.contains('mes-pfill'), want = '';
		if (P.view === 'sun' && !fill && box.clientWidth < 700) want = Math.round(Math.max(260, Math.min(box.clientWidth, window.innerHeight * 0.75))) + 'px';
		if (box.style.height !== want) box.style.height = want;
		sizeCanvas();
		ctx.clearRect(0, 0, W, H);
		$('st-ringslab').style.display = P.view === 'sun' ? '' : 'none';
		if (P.view === 'sun') drawSun(); else drawTree();
		drawOverlay();
	}
	function cssVar(n) { return getComputedStyle($('st')).getPropertyValue(n).trim() || '#fff'; }

	function drawSun() {
		var cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 6, rings = P.rings, r0 = Math.max(26, R * 0.2), dr = (R - r0) / rings;
		var arcs = L.sunburst(VM(), zoom, rings, Math.max(0.003, 1.2 / R)), byRing = [], bg = cssVar('--st-chartbg');
		/* a shallow folder uses fewer, wider rings so the chart still fills its circle */
		var deepest = L.sunRings(arcs, rings); arcs = arcs.filter(function (a) { return a.ring <= deepest; });
		if (deepest < rings) { rings = deepest; dr = (R - r0) / rings; }
		for (var k = 0; k <= rings; k++) byRing.push([]);
		var topIx = new Map(); L.children(M, zoom).forEach(function (c, k2) { topIx.set(c, k2); });
		function topOf(i) { while (i >= 0 && M.parent[i] !== zoom) i = M.parent[i]; return i; }
		ctx.lineJoin = 'round';
		arcs.forEach(function (a) {
			byRing[a.ring].push(a);
			var ri = r0 + (a.ring - 1) * dr, ro = ri + dr - 0.5, s = a.a0 - Math.PI / 2, e = a.a1 - Math.PI / 2, col;
			if (a.i < 0) col = dark() ? '#4b5563' : '#cbd5e1';
			else if (P.col === 'type') col = typeCol(a.i, a.ring);
			else if (P.col === 'where') col = whereCol(a.i, a.ring);
			else col = folderCol(hueOfTop(topIx.get(topOf(a.i)) || 0), a.ring, !M.isDir[a.i]);
			ctx.globalAlpha = a.i >= 0 && faded(a.i) ? 0.18 : 1;
			ctx.beginPath(); ctx.arc(cx, cy, ro, s, e); ctx.arc(cx, cy, ri, e, s, true); ctx.closePath();
			ctx.fillStyle = col; ctx.fill();
			if ((a.a1 - a.a0) * ro > 2.5) { ctx.globalAlpha = 1; ctx.strokeStyle = bg; ctx.lineWidth = 1; ctx.stroke(); }
		});
		ctx.globalAlpha = 1;
		/* labels on wide-enough arcs of the first two rings */
		ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
		arcs.forEach(function (a) {
			if (a.i < 0 || a.ring > 2) return;
			var rm = r0 + (a.ring - 0.5) * dr, span = (a.a1 - a.a0) * rm;
			if (span < 46 || dr < 16) return;
			var m = (a.a0 + a.a1) / 2 - Math.PI / 2, x = cx + Math.cos(m) * rm, y = cy + Math.sin(m) * rm;
			var fs = Math.min(13, Math.max(10, dr * 0.32)); ctx.font = '600 ' + fs + 'px system-ui, sans-serif';
			var label = fit(M.names[a.i], Math.min(span - 8, dr * 2.6), ctx);
			if (!label) return;
			ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.strokeText(label, x, y); ctx.fillStyle = '#fff'; ctx.fillText(label, x, y);
		});
		/* middle: the folder shown */
		ctx.beginPath(); ctx.arc(cx, cy, r0 - 2, 0, Math.PI * 2); ctx.fillStyle = cssVar('--st-soft'); ctx.fill();
		ctx.fillStyle = cssVar('--st-fg'); ctx.font = '700 ' + Math.max(11, Math.min(18, r0 * 0.28)) + 'px system-ui, sans-serif';
		ctx.fillText(B(VT()[zoom]), cx, cy - (r0 > 40 ? 8 : 0));
		if (r0 > 40) { ctx.font = Math.max(10, Math.min(13, r0 * 0.2)) + 'px system-ui, sans-serif'; ctx.fillStyle = cssVar('--st-muted'); ctx.fillText(fit(zoom ? '⬆ ' + M.names[zoom] : M.names[zoom], r0 * 1.6, ctx), cx, cy + 12); }
		geo = { kind: 'sun', cx: cx, cy: cy, r0: r0, dr: dr, rings: rings, byRing: byRing };
	}
	function fit(text, maxW, c) {
		if (c.measureText(text).width <= maxW) return text;
		var t = String(text); while (t.length > 2 && c.measureText(t + '…').width > maxW) t = t.slice(0, -1);
		return t.length > 2 ? t + '…' : '';
	}

	function drawTree() {
		var rects = [], ids = [], depthOf = [], budget = 60000, bg = cssVar('--st-chartbg'), dk = dark();
		var topIx = new Map(); L.children(M, zoom).forEach(function (c, k) { topIx.set(c, k); });
		ctx.font = '600 11px system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
		function colOf(i, d, h) { return P.col === 'type' ? typeCol(i, d) : P.col === 'where' ? whereCol(i, d) : folderCol(h, d, !M.isDir[i]); }
		function rec(i, x, y, w, h, d, hue) {
			var ks = L.children(M, i), vals = new Array(ks.length);
			var vt = VT(); for (var k = 0; k < ks.length; k++) vals[k] = vt[ks[k]];
			var rs = L.squarify(vals, x, y, w, h);
			for (k = 0; k < rs.length; k++) {
				var r = rs[k], c = ks[r.i], hh = d === 0 ? hueOfTop(topIx.get(c) || 0) : hue;
				if (r.w < 0.5 || r.h < 0.5) continue;
				var col = colOf(c, d + 1, hh), fd = faded(c);
				ctx.globalAlpha = fd ? 0.16 : 1;
				if (!M.isDir[c] && r.w * r.h > 500 && rects.length < 8000) {
					var g = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h);
					g.addColorStop(0, shade(col, dk ? 0.18 : 0.28)); g.addColorStop(1, shade(col, -0.22)); ctx.fillStyle = g;
				} else ctx.fillStyle = col;
				ctx.fillRect(r.x, r.y, r.w, r.h);
				ctx.globalAlpha = 1;
				if (r.w > 3 && r.h > 3) { ctx.strokeStyle = bg; ctx.lineWidth = r.w > 12 && r.h > 12 ? 1 : 0.5; ctx.strokeRect(r.x + 0.25, r.y + 0.25, r.w - 0.5, r.h - 0.5); }
				rects.push(r.x, r.y, r.w, r.h); ids.push(c); depthOf.push(d + 1);
				if (M.isDir[c] && r.w >= 6 && r.h >= 6 && rects.length / 4 < budget && d < 30) {
					var hdr = r.h > 34 && r.w > 46 ? 15 : 0, pad = r.w > 20 && r.h > 20 ? 2 : 1;
					if (hdr) {
						ctx.fillStyle = shade(col, -0.18); ctx.fillRect(r.x + 1, r.y + 1, r.w - 2, hdr - 1);
						var t = fit(M.names[c] + '  ' + B(M.total[c]), r.w - 8, ctx);
						if (t) { ctx.fillStyle = lightOf(col) > 0.55 ? '#111' : '#fff'; ctx.fillText(t, r.x + 4, r.y + hdr / 2 + 0.5); }
					}
					rec(c, r.x + pad, r.y + (hdr || pad), r.w - pad * 2, r.h - (hdr || pad) - pad, d + 1, hh);
				} else if (!M.isDir[c] && r.w > 60 && r.h > 18) {
					var t2 = fit(M.names[c], r.w - 8, ctx);
					if (t2) { ctx.fillStyle = lightOf(col) > 0.55 ? '#111' : '#fff'; ctx.fillText(t2, r.x + 4, r.y + 9); }
				}
			}
		}
		ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
		rec(zoom, 1, 1, W - 2, H - 2, 0, 0);
		geo = { kind: 'tree', rects: Float32Array.from(rects), ids: Int32Array.from(ids), depth: depthOf };
	}
	/* hsl()/hex colour -> lighter (+) or darker (-) */
	var colCache = new Map();
	function rgbOf(col) {
		var c = colCache.get(col); if (c) return c;
		var d = document.createElement('canvas').getContext('2d'); d.fillStyle = col; var s = d.fillStyle;
		if (s[0] === '#') c = [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
		else { var m = s.match(/\d+(\.\d+)?/g) || [0, 0, 0]; c = [+m[0], +m[1], +m[2]]; }
		if (colCache.size > 4000) colCache.clear();
		colCache.set(col, c); return c;
	}
	function shade(col, f) { var c = rgbOf(col); return 'rgb(' + c.map(function (v) { return Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f)); }).join(',') + ')'; }
	function lightOf(col) { var c = rgbOf(col); return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; }

	/* hit testing */
	function hit(x, y) {
		if (!geo) return null;
		if (geo.kind === 'sun') {
			var dx = x - geo.cx, dy = y - geo.cy, r = Math.sqrt(dx * dx + dy * dy);
			if (r < geo.r0) return { center: true };
			var ring = Math.floor((r - geo.r0) / geo.dr) + 1; if (ring > geo.rings) return null;
			var a = Math.atan2(dx, -dy); if (a < 0) a += Math.PI * 2;
			var list = geo.byRing[ring], lo = 0, hi = list.length - 1, f = -1;
			while (lo <= hi) { var mid = (lo + hi) >> 1; if (list[mid].a0 <= a) { f = mid; lo = mid + 1; } else hi = mid - 1; }
			if (f < 0 || list[f].a1 < a) return null;
			return { arc: list[f], i: list[f].i };
		}
		var R = geo.rects;
		for (var k = geo.ids.length - 1; k >= 0; k--) {
			var x0 = R[k * 4], y0 = R[k * 4 + 1];
			if (x >= x0 && y >= y0 && x <= x0 + R[k * 4 + 2] && y <= y0 + R[k * 4 + 3]) return { i: geo.ids[k], k: k };
		}
		return null;
	}
	function outline(i, color, lw) {
		if (i < 0 || !geo) return;
		octx.strokeStyle = color; octx.lineWidth = lw;
		if (geo.kind === 'sun') {
			for (var ring = 1; ring <= geo.rings; ring++) geo.byRing[ring].forEach(function (a) {
				if (a.i !== i) return;
				var ri = geo.r0 + (a.ring - 1) * geo.dr, ro = ri + geo.dr - 0.5;
				octx.beginPath(); octx.arc(geo.cx, geo.cy, ro, a.a0 - Math.PI / 2, a.a1 - Math.PI / 2); octx.arc(geo.cx, geo.cy, ri, a.a1 - Math.PI / 2, a.a0 - Math.PI / 2, true); octx.closePath(); octx.stroke();
			});
		} else {
			for (var k = 0; k < geo.ids.length; k++) if (geo.ids[k] === i) { var R = geo.rects; octx.strokeRect(R[k * 4] + lw / 2, R[k * 4 + 1] + lw / 2, R[k * 4 + 2] - lw, R[k * 4 + 3] - lw); break; }
		}
	}
	function drawOverlay() {
		octx.clearRect(0, 0, W, H);
		var s = sel;
		/* a selected item hidden inside a merged / too-small piece: outline its nearest drawn ancestor */
		if (s >= 0 && geo) { var a = s; while (a >= 0 && !drawn(a)) a = M.parent[a]; s = a; }
		outline(s, cssVar('--st-sel'), 3);
		if (hover >= 0 && hover !== s) outline(hover, dark() ? '#fff' : '#111', 2);
	}
	function drawn(i) {
		if (geo.kind === 'sun') { for (var r = 1; r <= geo.rings; r++) for (var k = 0; k < geo.byRing[r].length; k++) if (geo.byRing[r][k].i === i) return true; return false; }
		for (var j = 0; j < geo.ids.length; j++) if (geo.ids[j] === i) return true; return false;
	}
	function tipFor(h, x, y) {
		var tip = $('st-tip');
		if (!h) { tip.hidden = true; return; }
		var html;
		if (h.center) html = zoom ? '<b>⬆ Up to ' + esc(M.names[M.parent[zoom]]) + '</b>' : '<b>' + esc(M.names[0]) + '</b><br>' + B(M.total[0]);
		else if (h.i < 0) html = '<b>' + N(h.arc.n) + ' smaller items</b><br>' + B((h.arc.a1 - h.arc.a0) / (Math.PI * 2) * M.total[zoom]) + ' together';
		else {
			var i = h.i, p = M.parent[i];
			html = '<b>' + (M.isDir[i] ? '📁 ' : '') + esc(M.names[i]) + '</b><br>' + B(M.total[i]) + ' · ' + L.fmtPct(L.pct(M.total[i], M.total[zoom])) + ' of ' + esc(M.names[zoom]) +
				(M.isDir[i] ? (M.report ? '' : '<br>' + N(M.files[i]) + ' files') : isRest(i) ? '' : '<br>' + esc(L.CATS[M.cat[i]].name) + (M.exts[M.extId[i]] ? ' (.' + esc(M.exts[M.extId[i]]) + ')' : '')) +
				(M.newest[i] > 0 ? '<br>Last changed ' + L.fmtDate(M.newest[i]) : '') +
				(M.loc ? '<br>' + locLine(i) : '') +
				(p >= 0 && p !== zoom ? '<div class="st-tippath">in ' + esc(L.pathOf(M, p)) + '</div>' : '');
		}
		tip.innerHTML = html; tip.hidden = false;
		var tw = tip.offsetWidth, th = tip.offsetHeight;
		tip.style.left = Math.max(4, Math.min(W - tw - 4, x + 14)) + 'px';
		tip.style.top = Math.max(4, y + 16 + th > H ? y - th - 12 : y + 16) + 'px';
	}
	function pos(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
	cv.addEventListener('pointermove', function (e) {
		if (!M) return;
		var p = pos(e), h = hit(p.x, p.y), hv = h && h.i != null && h.i >= 0 ? h.i : -1;
		cv.style.cursor = h && (h.center && zoom || hv >= 0 && M.isDir[hv]) ? 'pointer' : 'default';
		if (hv !== hover) { hover = hv; drawOverlay(); }
		tipFor(h, p.x, p.y);
	});
	cv.addEventListener('pointerleave', function () { hover = -1; drawOverlay(); $('st-tip').hidden = true; });
	cv.addEventListener('click', function (e) {
		if (!M) return;
		var p = pos(e), h = hit(p.x, p.y), touch = lastPtr === 'touch' || lastPtr === 'pen';
		if (!h) return;
		if (h.center) { if (zoom) up(); return; }
		if (h.i < 0) { toast('Many small items. Zoom into the folder to see them, or use the table below.'); return; }
		/* mouse: a click on a folder zooms in. touch: the first tap selects (shows its size), a second tap zooms */
		if (M.isDir[h.i] && (!touch || sel === h.i)) { sel = -1; setZoom(h.i); tipFor(null); return; }
		sel = h.i; drawOverlay(); renderInfo(); markRow();
		if (touch) tipFor(h, p.x, p.y);
	});
	var lastPtr = 'mouse';
	cv.addEventListener('pointerdown', function (e) { lastPtr = e.pointerType || 'mouse'; });
	if (window.ResizeObserver) { var rT = 0; new ResizeObserver(function () { clearTimeout(rT); rT = setTimeout(drawChart, 60); }).observe(box); }
	new MutationObserver(function () { colCache.clear(); drawChart(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

	function isRest(i) { return !!(M.rest && M.rest[i]); }
	/* the info panel beside the chart */
	function renderInfo() {
		var i = sel >= 0 ? sel : zoom, d = M.isDir[i], p = M.parent[i];
		var share = i === zoom ? (p >= 0 ? L.fmtPct(L.pct(M.total[i], M.total[p])) + ' of ' + esc(M.names[p]) : 'the folder you picked') : L.fmtPct(L.pct(M.total[i], M.total[zoom])) + ' of ' + esc(M.names[zoom]);
		$('st-info').innerHTML = '<h3>' + (d ? '📁 ' : fileIcon(i) + ' ') + esc(M.names[i]) + '</h3>' +
			'<div class="st-ibig">' + B(M.total[i]) + '</div>' +
			'<div>' + share + '</div>' +
			(d ? (M.report ? '' : '<div>' + N(M.files[i]) + ' files · ' + N(M.dirs[i]) + ' folders</div>') : isRest(i) ? '<div>Many small items added up</div>' : '<div>' + esc(L.CATS[M.cat[i]].name) + (M.exts[M.extId[i]] ? ' · .' + esc(M.exts[M.extId[i]]) : '') + ' · ' + N(M.size[i]) + ' bytes</div>') +
			(M.newest[i] > 0 ? '<div>' + (d ? 'Newest change ' : 'Last changed ') + L.fmtDate(M.newest[i]) + ' (' + L.ageText(M.newest[i], Date.now()) + ')</div>' : '') +
			(M.loc ? '<div class="st-iloc">' + locLine(i) + '</div>' : '') +
			'<div class="st-ipath">' + esc(fullOf(i) || L.pathOf(M, i)) + '</div>' +
			'<div class="tu-row">' +
			(d && i !== zoom ? '<button type="button" class="tu-btn st-small" data-act="zoom">Zoom in</button>' : '') +
			(i === zoom && zoom > 0 ? '<button type="button" class="tu-btn st-small" data-act="up">⬆ Up</button>' : '') +
			(fullOf(i) ? '<button type="button" class="tu-btn st-small" data-act="copyfull">📋 Copy full path</button><button type="button" class="tu-btn tu-btn--ghost st-small" data-act="copy">Copy short path</button>' : '<button type="button" class="tu-btn tu-btn--ghost st-small" data-act="copy">Copy path</button>') +
			(sel >= 0 && !isRest(i) ? '<button type="button" class="tu-btn tu-btn--ghost st-small" data-act="table">Show in table</button>' : '') + '</div>' + delHtml(i) + (isRest(i) ? '' : howHtml(i));
	}
	/* ---------- open it on the computer: a web page can't open Finder / File Explorer, so copy the full path and paste it there ---------- */
	/* the folder that was picked or dropped: with several in one total, the one this item is in */
	function topOf(i) { return M.combo ? L.ancestors(M, i)[1] || 0 : 0; }
	function baseOf(i) { if (!M) return ''; var r = M.names[topOf(i)], b = P.bases && P.bases[OS + '|' + r]; return b != null ? b : L.guessRootPath(OS, r); }
	function fullOf(i) {
		var rel = L.pathOf(M, i), b;
		if (M.abs) return isRest(i) ? '' : W3.absPath(M.abs, rel);
		if (mode === 'demo' || isRest(i) || (M.combo && !topOf(i))) return '';
		b = baseOf(i); return b ? L.fullPath(OS, b, M.combo ? rel.slice(rel.indexOf('/') + 1) : rel) : '';
	}
	function howHtml(i, inDlg) {
		if (isPhone || NS) return '';
		if (M.combo && !topOf(i)) return '';
		var rn = M.names[topOf(i)], r = esc(rn), b = M.abs ? '/' : baseOf(i), f = fullOf(i), isF = !M.isDir[i], mac = OS === 'mac', guessed = !(P.bases && (OS + '|' + rn) in P.bases) && !!b;
		var first = b ? 'Press <b>📋 Copy full path</b>.' : 'First type where <b>' + r + '</b> is on this computer in the box below and press <b>Save</b>. Then press <b>📋 Copy full path</b>.';
		if (mac && LINUX) return '<details class="st-how"' + (P.how || inDlg ? ' open' : '') + '><summary>How to open this</summary><ol class="st-hsteps"><li>Press <b>📋 Copy full path</b>.</li><li>In your file manager press <kbd>Ctrl</kbd> + <kbd>L</kbd>, paste and press <kbd>Enter</kbd>.</li></ol></details>';
		var steps = mac ? [
			first,
			'Click the desktop or any Finder window, then press <kbd>Cmd</kbd> + <kbd>Shift</kbd> + <kbd>G</kbd> (on a PC keyboard: <kbd>Windows key</kbd> + <kbd>Shift</kbd> + <kbd>G</kbd>). Or use the menu <b>Go → Go to Folder…</b>',
			'Paste with <kbd>Cmd</kbd> + <kbd>V</kbd> and press <kbd>Return</kbd>. ' + (isF ? 'Finder opens the folder with this file selected.' : 'Finder opens the folder.')
		] : [
			first,
			'Open File Explorer (<kbd>Windows key</kbd> + <kbd>E</kbd>) and click the address bar at the top (or press <kbd>Ctrl</kbd> + <kbd>L</kbd>).',
			'Paste with <kbd>Ctrl</kbd> + <kbd>V</kbd> and press <kbd>Enter</kbd>.' + (isF ? ' (For a file, paste it into the Run box instead, <kbd>Windows key</kbd> + <kbd>R</kbd>, to open the file itself.)' : '')
		];
		var find = mac ? 'To find it: in Finder, right-click <b>' + r + '</b>, hold <kbd>Option</kbd> and pick <b>Copy "' + r + '" as Pathname</b>, then paste it here.'
			: 'To find it: in File Explorer, hold <kbd>Shift</kbd>, right-click <b>' + r + '</b> and pick <b>Copy as path</b>, then paste it here.';
		return '<details class="st-how"' + (P.how || inDlg ? ' open' : '') + '><summary>How to open this on my ' + (mac ? 'Mac' : 'PC') + '</summary>' +
			'<div class="tu-seg st-seg st-hos" role="group" aria-label="Your computer"><button type="button" data-hos="mac" aria-pressed="' + mac + '">Mac</button><button type="button" data-hos="win" aria-pressed="' + !mac + '">Windows</button></div>' +
			'<p class="st-hnote">Browsers don\'t let a web page open folders on your computer, so copy the full path and paste it ' + (mac ? 'into Finder' : 'into File Explorer') + ':</p>' +
			'<ol class="st-hsteps">' + steps.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ol>' +
			(f && mac ? '<p class="st-hnote">Or in Terminal:</p><div class="st-hcmd"><code>' + esc(L.macOpenCmd(f, isF)) + '</code><button type="button" class="tu-btn tu-btn--ghost st-small" data-act="copycmd">Copy</button></div>' : f ? '<p class="st-hnote">Or press <kbd>Windows key</kbd> + <kbd>R</kbd> and paste:</p><div class="st-hcmd"><code>' + esc(L.winOpenCmd(f, isF)) + '</code><button type="button" class="tu-btn tu-btn--ghost st-small" data-act="copycmd">Copy</button></div>' : '') +
			(M.abs ? '</details>' : '<label class="st-hbase"><span>Where is <b>' + r + '</b> on this computer?' + (guessed ? ' <i>(our guess: check it)</i>' : '') + '</span>' +
			'<span class="st-hrow"><input type="text" id="st-hbase' + (inDlg ? '2' : '') + '" spellcheck="false" autocomplete="off" value="' + esc(b) + '" placeholder="' + (mac ? '~/Library/CloudStorage/' + r : 'C:\\Users\\you\\' + r) + '"><button type="button" class="tu-btn st-small" data-act="savebase">Save</button></span></label>' +
			'<p class="st-hnote st-muted">' + find + ' The short path starts at <b>' + r + '</b>, which is why pasting it on its own finds nothing.</p></details>');
	}
	function saveBase(el, i) {
		el = el || $('st-hbase'); if (!el || !M) return;
		P.bases = P.bases || {}; var rk = OS + '|' + M.names[topOf(i)]; P.bases[rk] = L.cleanRootPath(OS, el.value); save(); renderInfo();
		toast(P.bases[rk] ? 'Saved. "Copy full path" now gives the whole location.' : 'Cleared.');
	}
	function copyText(t, msg) {
		function ok() { toast(msg); }
		if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, function () { prompt('Copy this:', t); });
		else prompt('Copy this:', t);
	}
	/* the same "how to open" box also opens as a dialog (from the table / lists, and in a narrow Fill window where the side panel is hidden).
	   A modal <dialog> sits in the top layer, so it shows over Fill window and real full screen too. */
	var dlgI = -1;
	function dlgEl() {
		var d = $('st-hdlg');
		if (!d) {
			d = document.createElement('dialog'); d.id = 'st-hdlg'; d.className = 'st-info st-hdlg';
			d.setAttribute('aria-label', 'Open this on your computer');
			$('st').appendChild(d); wireHow(d, function () { return dlgI; }, renderDlg);
			d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
		}
		return d;
	}
	function renderDlg() {
		var d = dlgEl(), i = dlgI; if (i < 0 || !M) return;
		var f = fullOf(i), tst = $('st-toast');
		if (tst && d.contains(tst)) $('st').appendChild(tst);   /* keep the toast: innerHTML below would delete it */
		d.innerHTML = '<button type="button" class="st-hx" data-act="close" aria-label="Close">✕</button>' +
			'<h3>' + (M.isDir[i] ? '📁 ' : fileIcon(i) + ' ') + esc(M.names[i]) + '</h3>' +
			'<div class="st-ipath">' + esc(f || L.pathOf(M, i)) + '</div>' +
			'<div class="tu-row">' + (f ? '<button type="button" class="tu-btn st-small" data-act="copyfull">📋 Copy full path</button>' : '') +
			'<button type="button" class="tu-btn tu-btn--ghost st-small" data-act="copy">Copy ' + (f ? 'short ' : '') + 'path</button></div>' +
			delHtml(i) + howHtml(i, true);
		if (tst && d.open && tst.classList.contains('tu-toast--show')) d.appendChild(tst);
	}
	function openHow(i) {
		dlgI = i; var d = dlgEl(); renderDlg();
		if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
		if (!fullOf(i)) { var el = $('st-hbase2'); if (el) el.focus(); }
	}
	function wireHow(root, idx, rerender) {
		root.addEventListener('toggle', function (e) { if (e.target.classList && e.target.classList.contains('st-how') && root.id === 'st-info') { P.how = e.target.open; save(); } }, true);
		root.addEventListener('keydown', function (e) { if (/^st-hbase/.test(e.target.id) && e.key === 'Enter') { e.preventDefault(); saveBase(e.target, idx()); rerender(); } });
		root.addEventListener('click', function (e) {
			var ho = e.target.closest('[data-hos]'); if (ho) { OS = ho.getAttribute('data-hos'); paintOS(); renderInfo(); if (root.id !== 'st-info') rerender(); return; }
			var b = e.target.closest('[data-act]'); if (!b) return;
			var i = idx(), a = b.getAttribute('data-act');
			if (a === 'close') { root.close(); return; }
			if (a === 'copyfull') { copyText(fullOf(i), 'Copied. ' + (OS === 'mac' ? 'In Finder press Cmd+Shift+G, paste, Return.' : 'Paste it into the File Explorer address bar and press Enter.')); return; }
			if (a === 'copycmd') { copyText(OS === 'mac' ? L.macOpenCmd(fullOf(i), !M.isDir[i]) : L.winOpenCmd(fullOf(i), !M.isDir[i]), OS === 'mac' ? 'Copied. Paste it into Terminal and press Return.' : 'Copied. Press Windows key + R, paste and press Enter.'); return; }
			if (a === 'savebase') { saveBase(root.querySelector('[id^="st-hbase"]'), i); rerender(); return; }
			if (a === 'how') { openHow(i); return; }
			if (a === 'copy') { copyShort(i); return; }
			if (a === 'clean') { toggleClean(i); rerender(); return; }
			if (a === 'copyclear') { copyText(b.getAttribute('data-url'), 'Copied. Paste it into the address bar of that browser.'); return; }
			if (root.id !== 'st-info') return;
			if (a === 'zoom') { sel = -1; setZoom(i); } else if (a === 'up') up();
			else if (a === 'table') { reveal(i); $('st-tablesec').scrollIntoView({ block: 'start', behavior: 'smooth' }); }
		});
	}
	wireHow($('st-info'), function () { return sel >= 0 ? sel : zoom; }, renderInfo);
	function copyShort(i) { copyText(L.pathOf(M, i), 'Copied the short path (it starts at ' + M.names[0] + ').'); }
	function fileIcon(i) { return isRest(i) ? '▫️' : ['🎬', '🖼️', '🎵', '📄', '🗜️', '🧩', '📦', '🗄️', '📄'][M.cat[i]] || '📄'; }
	function copyPath(i) {
		var f = isPhone || NS ? '' : fullOf(i), t = f || L.pathOf(M, i);
		if (!f && !(isPhone || NS)) { openHow(i); return; }   /* no location yet: show the box to add it (works in Fill window / full screen too) */
		function ok() { toast(f ? 'Copied the full path. ' + (OS === 'mac' ? 'In Finder press Cmd+Shift+G, paste, Return.' : 'Paste it into the File Explorer address bar.') : 'Copied: ' + t + (isPhone || NS ? '.' : '. It starts at the folder you picked: open "How to open this" beside the chart to add where that folder is.')); }
		if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, function () { prompt('Copy this path:', t); });
		else prompt('Copy this path:', t);
	}

	/* legend */
	function renderLegend() {
		var el = $('st-legend');
		renderNeed();
		if (P.col === 'where' && !M.loc) { el.innerHTML = ''; return; }
		if (P.col === 'where') {
			var lo = M.loc, z = zoom, un = M.total[z] - lo.localB[z] - lo.cloudB[z];
			el.innerHTML = '<span class="st-lgf" role="group" aria-label="Show">Show: ' + [['all', 'Everything'], ['cloud', '☁️ Only in the cloud'], ['here', '💻 Only on this computer']].map(function (x) {
				return '<button type="button" data-loc="' + x[0] + '" aria-pressed="' + (P.loc === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</span>' +
				(locF() ? '<span class="st-lg st-lgnote">The chart and the table now count ' + (P.loc === 'cloud' ? 'only files that are in the cloud and not downloaded' : 'only files that are downloaded to this computer') + ': ' + B(VT()[z]) + ' here.</span>' : '') + [['here', '💻 On this computer', lo.localB[z]], ['cloud', '☁️ Only in the cloud', lo.cloudB[z]], ['none', 'Not in the list', un]].filter(function (x) { return x[2] > 0 || x[0] !== 'none'; })
				.map(function (x) { return '<span class="st-lg"><span class="st-sw" style="background:rgb(' + LOC_COL[x[0]].join(',') + ')"></span>' + x[1] + ' · ' + B(x[2]) + ' (' + L.fmtPct(L.pct(x[2], M.total[z])) + ')</span>'; }).join('') +
				'<span class="st-lg st-lgnote">Folders are coloured from blue (all cloud) to green (all downloaded).</span>';
		} else if (P.col === 'type') {
			var bt = L.byType(M, zoom);
			el.innerHTML = bt.cats.map(function (c) {
				return '<button type="button" data-cat="' + c.i + '" aria-pressed="' + (focusCat === c.i) + '"' + (focusCat >= 0 && focusCat !== c.i ? ' class="st-dim"' : '') + ' title="Show only ' + esc(c.name) + ' (click again for all)"><span class="st-sw" style="background:' + c.color + '"></span>' + esc(c.name) + ' · ' + B(c.bytes) + '</button>';
			}).join('');
		} else {
			var ks = L.children(M, zoom).slice(0, 10);
			el.innerHTML = ks.map(function (c, k) { return '<button type="button" data-zz="' + c + '"><span class="st-sw" style="background:' + folderCol(hueOfTop(k), 1, !M.isDir[c]) + '"></span>' + esc(M.names[c]) + ' · ' + B(M.total[c]) + '</button>'; }).join('');
		}
	}
	$('st-legend').onclick = function (e) {
		var b = e.target.closest('[data-cat]'), z = e.target.closest('[data-zz]'), lf = e.target.closest('[data-loc]');
		if (lf) { P.loc = lf.getAttribute('data-loc'); save(); drawChart(); renderLegend(); renderTable(); return; }
		if (b) { var c = +b.getAttribute('data-cat'); focusCat = focusCat === c ? -1 : c; drawChart(); renderLegend(); }
		if (z) { var i = +z.getAttribute('data-zz'); if (M.isDir[i]) setZoom(i); else { sel = i; drawOverlay(); renderInfo(); } }
	};

	/* chart controls */
	function paintSeg() {
		[].forEach.call(document.querySelectorAll('#st [data-view]'), function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-view') === P.view); });
		[].forEach.call(document.querySelectorAll('#st [data-col]'), function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-col') === P.col); });
		$('st-rings').value = P.rings; $('st-ringsv').textContent = P.rings;
	}
	document.querySelector('#st-chartsec').addEventListener('click', function (e) {
		var v = e.target.closest('[data-view]'), c = e.target.closest('[data-col]');
		if (v) { P.view = v.getAttribute('data-view'); save(); paintSeg(); drawChart(); }
		if (c) { P.col = c.getAttribute('data-col'); if (P.col !== 'type') focusCat = -1; save(); paintSeg(); drawChart(); renderLegend(); renderTable(); }
		var nb = e.target.closest('#st-cneed button');
		if (nb) {
			var nid = nb.id;
			if (nb.hasAttribute('data-os')) { OS = nb.getAttribute('data-os'); paintOS(); }
			else if (nid === 'st-ncopy') copyCmd();
			else if (nid === 'st-nfile') $('st-cinput').click();
			else if (nid === 'st-ndemo') demoLoc();
			else if (nid === 'st-nback') { P.col = 'folder'; save(); paintSeg(); drawChart(); renderLegend(); renderTable(); }
		}
	});
	$('st-rings').oninput = function () { P.rings = +this.value; $('st-ringsv').textContent = P.rings; save(); drawChart(); };
	paintSeg();

	if (isPhone || NS) $('st-chint').textContent = 'Tap a folder to see its size, tap it again to go inside. Tap the middle to go back up.';

	/* ---------- the tree table ---------- */
	var SORTS = {
		size: function (a, b) { return M.total[b] - M.total[a]; },
		name: function (a, b) { return M.names[a].localeCompare(M.names[b], undefined, { numeric: true, sensitivity: 'base' }); },
		files: function (a, b) { return M.files[b] - M.files[a] || M.total[b] - M.total[a]; },
		date: function (a, b) { return M.newest[b] - M.newest[a]; },
		local: function (a, b) { return M.loc ? M.loc.localB[b] - M.loc.localB[a] : 0; }
	};
	function sortedKids(i) {
		var ks = L.children(M, i), f = locF();
		if (f) { var vt = VT(); ks = ks.filter(function (c) { return vt[c] > 0; }); if (P.sort === 'size') { ks.sort(function (a, b) { return vt[b] - vt[a]; }); if (P.dir > 0) ks.reverse(); return ks; } }
		if (P.sort === 'size' && P.dir < 0) return ks;   // already biggest first
		ks.sort(SORTS[P.sort] || SORTS.size);
		if ((P.sort === 'name' ? 1 : -1) !== P.dir) ks.reverse();
		return ks;
	}
	function row(i, d) {
		var dirI = M.isDir[i], p = M.parent[i], pc = L.pct(M.total[i], M.total[p] || 1), open = expanded.has(i), kids = dirI ? M.start[i + 1] - M.start[i] : 0;
		return '<tr class="st-row' + (i === sel ? ' st-on' : '') + '" data-i="' + i + '"><td class="st-name"><div class="st-nm" style="padding-left:' + (d * 1.15).toFixed(2) + 'em">' +
			'<button type="button" class="st-tog" data-t="' + i + '"' + (kids ? ' aria-expanded="' + open + '" aria-label="' + (open ? 'Collapse ' : 'Expand ') + esc(M.names[i]) + '"' : ' disabled aria-hidden="true" tabindex="-1"') + '>' + (kids ? (open ? '▾' : '▸') : '') + '</button>' +
			'<span class="st-ico" aria-hidden="true">' + (dirI ? '📁' : fileIcon(i)) + '</span><button type="button" class="st-nlink" data-n="' + i + '">' + esc(M.names[i]) + '</button>' + cloudBadge(i) + '</div></td>' +
			'<td class="st-num">' + B(M.total[i]) + '</td>' +
			'<td class="st-pbarcell"><div class="st-bar"><i><b style="width:' + Math.min(100, pc).toFixed(2) + '%"></b></i><span>' + L.fmtPct(pc) + '</span></div></td>' +
			'<td class="st-num">' + (dirI ? N(M.files[i]) : '') + '</td>' +
			'<td class="st-num st-hidesm">' + L.fmtDate(M.newest[i]) + '</td>' + locCell(i) + '</tr>';
	}
	function NC() { return M && M.loc ? 6 : 5; }
	function locCell(i) {
		if (!M.loc) return '';
		var lo = M.loc;
		if (!M.isDir[i]) return '<td class="st-num st-locc">' + (lo.where[i] === 2 ? '<span class="st-cldv">☁️ cloud</span>' : lo.where[i] ? '<span class="st-locv">' + B(M.size[i]) + '</span>' : '<span class="st-muted">?</span>') + '</td>';
		var t = M.total[i] || 1;
		return '<td class="st-num st-locc" title="' + esc(locLine(i)) + '"><span class="st-locv">' + B(lo.localB[i]) + '</span><span class="st-pathsm">' + L.fmtPct(L.pct(lo.localB[i], t)) + ' downloaded</span></td>';
	}
	function renderTable() {
		if ($('st-q').value.trim()) return renderSearch();
		var out = [], rows = 0, LIMIT = 4000;
		function rec(i, d) {
			var ks = sortedKids(i), lim = moreN.get(i) || 100;
			for (var k = 0; k < ks.length && k < lim; k++) {
				if (rows++ > LIMIT) return;
				out.push(row(ks[k], d));
				if (expanded.has(ks[k])) rec(ks[k], d + 1);
			}
			if (ks.length > lim) out.push('<tr class="st-more"><td colspan="' + NC() + '"><button type="button" data-more="' + i + '">Show ' + Math.min(200, ks.length - lim) + ' more of ' + N(ks.length - lim) + ' (in ' + esc(M.names[i]) + ')</button></td></tr>');
		}
		rec(zoom, 0);
		if (rows > LIMIT) out.push('<tr class="st-more"><td colspan="' + NC() + '">Many rows open. Collapse some folders, or zoom into a folder, to see the rest.</td></tr>');
		document.querySelector('#st-tree .st-thloc').hidden = !M.loc;
		$('st-tbody').innerHTML = out.join('') || '<tr><td colspan="' + NC() + '" class="st-empty">This folder is empty.</td></tr>';
		$('st-qinfo').textContent = zoom ? 'Inside ' + M.names[zoom] : '';
		[].forEach.call(document.querySelectorAll('#st-tree th'), function (th) {
			var b = th.querySelector('[data-sort]'); if (!b) return;
			var on = b.getAttribute('data-sort') === P.sort && !th.classList.contains('st-thbar');
			if (on) th.setAttribute('aria-sort', P.dir > 0 ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort');
		});
	}
	function markRow() {
		[].forEach.call(document.querySelectorAll('#st-tbody tr.st-on'), function (r) { r.classList.remove('st-on'); });
		var r = document.querySelector('#st-tbody tr[data-i="' + sel + '"]'); if (r) r.classList.add('st-on');
	}
	$('st-tbody').onclick = function (e) {
		var t = e.target.closest('[data-t]'), n = e.target.closest('[data-n]'), more = e.target.closest('[data-more]'), rv = e.target.closest('[data-reveal]');
		if (more) { var mi = +more.getAttribute('data-more'); moreN.set(mi, (moreN.get(mi) || 100) + 200); renderTable(); return; }
		if (rv) { $('st-q').value = ''; reveal(+rv.getAttribute('data-reveal')); return; }
		if (t) { var i = +t.getAttribute('data-t'); if (expanded.has(i)) expanded.delete(i); else expanded.add(i); renderTable(); return; }
		if (n) {
			var j = +n.getAttribute('data-n');
			sel = j; if (M.isDir[j]) { if (expanded.has(j)) expanded.delete(j); else expanded.add(j); renderTable(); } else markRow();
			drawOverlay(); renderInfo();
		}
	};
	$('st-tbody').addEventListener('dblclick', function (e) { var n = e.target.closest('[data-n]'); if (n && M.isDir[+n.getAttribute('data-n')]) { sel = -1; setZoom(+n.getAttribute('data-n')); } });
	document.querySelector('#st-tree thead').onclick = function (e) {
		var b = e.target.closest('[data-sort]'); if (!b) return;
		var s = b.getAttribute('data-sort');
		if (P.sort === s) P.dir = -P.dir; else { P.sort = s; P.dir = s === 'name' ? 1 : -1; }
		save(); renderTable();
	};
	$('st-collapse').onclick = function () { expanded.clear(); moreN.clear(); renderTable(); };
	var qT = 0; $('st-q').oninput = function () { clearTimeout(qT); qT = setTimeout(renderTable, 180); };
	function renderSearch() {
		var r = L.search(M, $('st-q').value, 300, 0);
		$('st-qinfo').textContent = r.count ? N(r.count) + ' match' + (r.count > 1 ? 'es' : '') + (r.count > 300 ? ' (the 300 biggest shown)' : '') : 'No matches';
		$('st-tbody').innerHTML = r.ids.map(function (i) {
			var p = M.parent[i];
			return '<tr class="st-row" data-i="' + i + '"><td class="st-name"><div class="st-nm"><span class="st-ico" aria-hidden="true">' + (M.isDir[i] ? '📁' : fileIcon(i)) + '</span><span><button type="button" class="st-nlink" data-reveal="' + i + '">' + esc(M.names[i]) + '</button><span class="st-pathsm">' + esc(p >= 0 ? L.pathOf(M, p) : '') + '</span></span></div></td>' +
				'<td class="st-num">' + B(M.total[i]) + '</td><td class="st-pbarcell"><div class="st-bar"><i><b style="width:' + Math.min(100, L.pct(M.total[i], M.total[0])).toFixed(2) + '%"></b></i><span>' + L.fmtPct(L.pct(M.total[i], M.total[0])) + '</span></div></td>' +
				'<td class="st-num">' + (M.isDir[i] ? N(M.files[i]) : '') + '</td><td class="st-num st-hidesm">' + L.fmtDate(M.newest[i]) + '</td>' + locCell(i) + '</tr>';
		}).join('') || '<tr><td colspan="' + NC() + '" class="st-empty">Nothing matches. Try part of a name, or *.mp4 for a type.</td></tr>';
	}

	/* ---------- lists ---------- */
	function setTab(t) { P.tab = t; if (picking) { picking = false; picked.clear(); pickBar(); } save(); renderList(); var b = document.querySelector('#st-tabs [data-tab="' + t + '"]'), r = $('st-tabs'); r.scrollLeft = b.offsetLeft - r.offsetLeft - (r.clientWidth - b.offsetWidth) / 2; }
	$('st-tabs').onclick = function (e) { var b = e.target.closest('[data-tab]'); if (b) setTab(b.getAttribute('data-tab')); };
	function itemCell(i, base) {
		var p = M.parent[i];
		if (isPhone || NS) return '<button type="button" class="st-item" data-item="' + i + '"' + (picking && nid(i) >= 0 ? ' aria-pressed="' + picked.has(i) + '"' : '') + '>' + (picking && nid(i) >= 0 ? '<span class="st-ck" aria-hidden="true"></span>' : '') + thumbHtml(i) + '<span class="st-itx"><span class="st-inm">' + esc(showName(i)) + '</span><span class="st-pathsm">' + esc(p >= 0 ? L.pathOf(M, p) : '') + '</span></span></button>';
		return '<button type="button" class="st-linkbtn" data-reveal="' + i + '">' + (M.isDir[i] ? '📁 ' : fileIcon(i) + ' ') + esc(M.names[i]) + '</button>' + cloudBadge(i) + '<button type="button" class="st-copy" data-copy="' + i + '" title="Copy the full path">Copy path</button><button type="button" class="st-copy" data-how="' + i + '" title="How to open this on my computer">Open…</button>' +
			'<span class="st-pathsm">' + esc(p >= 0 ? L.pathOf(M, p) : '') + '</span>';
	}
	/* phones: small pictures (app only: the website is never given the files' contents), and a sheet with what can be done about a file */
	var thumbs = {}, bigN = 50, bigCat = -1, thIO = null;
	function showName(i) { var b = L.binned(M.names[i]); return b ? '🗑 ' + b.name + ' (in the trash)' : M.names[i]; }
	function nid(i) { var f = M.fileObj[i]; return f && f.nid != null ? f.nid : -1; }
	function thumbHtml(i) {
		var n = nid(i), pic = NS && n >= 0 && (M.cat[i] < 2 || M.exts[M.extId[i]] === 'pdf'), got = pic && thumbs[n];
		return '<span class="st-th" aria-hidden="true"' + (pic && got == null ? ' data-th="' + n + '"' : '') + (got ? ' style="background-image:url(' + got + ')"' : '') + '>' + (got ? '' : M.isDir[i] ? '📁' : fileIcon(i)) + '</span>';
	}
	function loadThumb(el) {
		var n = +el.getAttribute('data-th'), m = M; el.removeAttribute('data-th');
		NS.thumb(n).then(function (u) { if (m !== M) return; thumbs[n] = u || ''; if (u) { el.style.backgroundImage = 'url(' + u + ')'; el.textContent = ''; } });
	}
	function watchThumbs(root) {
		if (!NS || !NS.thumb) return;
		if (!thIO) thIO = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting && e.target.hasAttribute('data-th')) { thIO.unobserve(e.target); loadThumb(e.target); } }); }, { rootMargin: '200px' });
		[].forEach.call(root.querySelectorAll('[data-th]'), function (el) { thIO.observe(el); });
	}
	function openSheet(i) {
		var d = $('st-sheet'), dir = M.isDir[i], p = M.parent[i];
		if (!d) {
			d = document.createElement('dialog'); d.id = 'st-sheet'; d.className = 'st-info st-hdlg'; $('st').appendChild(d);
			d.addEventListener('click', function (e) {
				var b = e.target.closest('[data-sh]'), a = b && b.getAttribute('data-sh'), j = +d.getAttribute('data-i');
				if (e.target === d || a === 'close') d.close();
				else if (a === 'open') { b.disabled = true; NS.open(nid(j)).then(function () { b.disabled = false; }, function (er) { b.disabled = false; toast(er && er.message || 'Could not open that file'); }); }
				else if (a === 'del') { d.close(); startDelete([j]); }
				else if (a === 'chart') { d.close(); reveal(j); $('st-chartsec').scrollIntoView({ block: 'start', behavior: 'smooth' }); }
			});
		}
		d.setAttribute('data-i', i); d.setAttribute('aria-label', M.names[i]);
		var t = $('st-toast'); if (d.contains(t)) $('st').appendChild(t);
		var bn = L.binned(M.names[i]);
		d.innerHTML = '<button type="button" class="st-hx" data-sh="close" aria-label="Close">✕</button><div class="st-shtop">' + thumbHtml(i) + '<div><h3>' + esc(bn ? bn.name : M.names[i]) + '</h3><div class="st-ibig">' + B(M.total[i]) + '</div></div></div>' +
			'<div>' + (dir ? N(M.files[i]) + ' files' : esc(L.CATS[M.cat[i]].name)) + (M.newest[i] > 0 ? ' · ' + L.fmtDate(M.newest[i]) + ' (' + L.ageText(M.newest[i], Date.now()) + ')' : '') + '</div>' +
			'<div class="st-ipath">' + esc(p >= 0 ? L.pathOf(M, p) : '') + '</div>' +
			'<div class="tu-row">' + (NS && nid(i) >= 0 ? '<button type="button" class="tu-btn tu-btn--primary" data-sh="open">Open it</button>' : '') + '<button type="button" class="tu-btn tu-btn--ghost" data-sh="chart">Show in the chart</button>' + (NS && nid(i) >= 0 ? '<button type="button" class="tu-btn tu-btn--ghost st-dangerlink" data-sh="del">Delete…</button>' : '') + '</div>' +
			(dir ? '' : bn ? '<p class="tu-note">This is in your phone\'s trash until ' + L.fmtDate(bn.until) + ' and still takes up space. Delete it here to free the space now.</p>' : NS ? '' : '<p class="tu-note">This page never deletes anything. To free the space, delete it in ' + (isIOS ? 'the Files or Photos app.' : 'your phone\'s Files or Gallery app.') + '</p>');
		watchThumbs(d);
		if (d.showModal) d.showModal(); else d.setAttribute('open', '');
	}
	function sel_(id, opts, v) { return '<select class="tu-select" id="' + id + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (String(o[0]) === String(v) ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>'; }
	function renderList() {
		if (!M) return;
		[].forEach.call(document.querySelectorAll('#st-tabs [data-tab]'), function (b) { var on = b.getAttribute('data-tab') === P.tab; b.setAttribute('aria-selected', on); b.setAttribute('aria-pressed', on); });
		var er = document.querySelector('#st-tabs [data-tab="err"]'); er.textContent = 'Couldn\'t read' + (M.errors.length ? ' (' + N(M.errors.length) + ')' : ''); er.classList.toggle('st-none', !M.errors.length);
		$('st-scope').innerHTML = P.tab === 'err' ? 'Whole scan.' : 'Inside <b>' + esc(L.pathOf(M, zoom)) + '</b> (' + B(M.total[zoom]) + ').' + (isPhone || NS ? (zoom ? ' <button type="button" class="st-linkbtn" id="st-whole">Show everything</button>' : '') : ' Zoom the chart into a folder to narrow these lists.');
		if ($('st-whole')) $('st-whole').onclick = function () { setZoom(0); };
		var el = $('st-panel'), now = Date.now(), tot = M.total[zoom] || 1, h = '';
		var lt = document.querySelector('#st-tabs [data-tab="local"]'); lt.hidden = !M.loc;
		['old', 'dup', 'empty'].forEach(function (t) { document.querySelector('#st-tabs [data-tab="' + t + '"]').hidden = !!M.report; });
		if (P.tab === 'local' && M.loc) {
			var lo = M.loc, loc = L.largestLocal(M, 100, zoom), win = lo.kind === 'win';
			h = '<p><b>' + B(lo.localB[zoom]) + '</b> of this folder is downloaded to this computer (' + N(lo.localN[zoom]) + ' files); <b>' + B(lo.cloudB[zoom]) + '</b> is only in the cloud. These are the biggest downloaded files: the ones that really use your disk.</p>' +
				'<p class="tu-note">To keep a file in the cloud only and get the space back: ' + (win ? 'in File Explorer right-click it (or a folder) and choose <b>Free up space</b>.' : 'in Finder right-click it (or a folder) and choose <b>Remove Download</b>.') + ' "Always keep on this device" files (📌) stay downloaded until you change that. Then load a fresh list to see the change.</p>' +
				(loc.length ? '<div class="tu-table-wrap"><table class="tu-table st-ltbl"><thead><tr><th>#</th><th>File</th><th class="st-num">Size</th><th class="st-num">Last changed</th></tr></thead><tbody>' +
					loc.map(function (i, k) { return '<tr><td>' + (k + 1) + '</td><td>' + (lo.where[i] === 3 ? '📌 ' : '') + itemCell(i) + '</td><td class="st-num">' + B(M.size[i]) + '</td><td class="st-num">' + L.fmtDate(M.mtime[i]) + '</td></tr>'; }).join('') +
					'</tbody></table></div>' : '<p class="st-empty">Nothing here is downloaded: it is all in the cloud.</p>');
		} else if (P.tab === 'big') {
			var here = L.byType(M, zoom).cats, bc = here.some(function (c) { return c.i === bigCat; }) ? bigCat : -1, big = L.largestFiles(M, bigN + 1, zoom, bc), more = big.length > bigN; if (more) big.pop();
			h = (here.length > 1 ? '<div class="tu-chips st-bcats" role="group" aria-label="File type">' + [{ i: -1, name: 'All' }].concat(here).map(function (c) { return '<button type="button" class="tu-chip" data-bcat="' + c.i + '" aria-pressed="' + (c.i === bc) + '">' + esc(c.name) + (c.i >= 0 ? ' ' + B(c.bytes) : '') + '</button>'; }).join('') + '</div>' : '') + (big.length ? '<div class="tu-table-wrap"><table class="tu-table st-ltbl st-lbig"><thead><tr><th>#</th><th>File</th><th class="st-num">Size</th><th class="st-num">Share</th><th class="st-num">Last changed</th></tr></thead><tbody>' +
				big.map(function (i, k) { return '<tr><td>' + (k + 1) + '</td><td>' + itemCell(i) + '</td><td class="st-num">' + B(M.size[i]) + '</td><td class="st-num">' + L.fmtPct(L.pct(M.size[i], tot)) + '</td><td class="st-num">' + L.fmtDate(M.mtime[i]) + '</td></tr>'; }).join('') +
				'</tbody></table></div>' + (more ? '<div class="tu-row"><button type="button" class="tu-btn tu-btn--ghost" id="st-bmore">Show 100 more</button></div>' : '') : '<p class="st-empty">No files here.</p>');
		} else if (P.tab === 'types') {
			var bt = L.byType(M, zoom), mx = bt.cats.length ? bt.cats[0].bytes : 1;
			h = '<div class="st-stack" role="img" aria-label="Share of each file type">' + bt.cats.map(function (c) { return '<span title="' + esc(c.name) + ' ' + B(c.bytes) + '" style="background:' + c.color + ';width:' + L.pct(c.bytes, tot).toFixed(3) + '%"></span>'; }).join('') + '</div>' +
				'<div class="st-catbars">' + bt.cats.map(function (c) {
					return '<button type="button" class="st-cb" data-fcat="' + c.i + '" title="Colour the chart by type and show only ' + esc(c.name) + '"><span><span class="st-sw" style="background:' + c.color + '"></span> ' + esc(c.name) + '</span><i><b style="background:' + c.color + ';width:' + L.pct(c.bytes, mx).toFixed(2) + '%"></b></i><small>' + B(c.bytes) + ' · ' + L.fmtPct(L.pct(c.bytes, tot)) + ' · ' + N(c.count) + ' files</small></button>';
				}).join('') + '</div>' +
				'<div class="tu-table-wrap"><table class="tu-table st-ltbl"><thead><tr><th>Extension</th><th>Type</th><th class="st-num">Files</th><th class="st-num">Size</th><th class="st-num">Share</th><th>Biggest</th></tr></thead><tbody>' +
				bt.exts.slice(0, 80).map(function (x) {
					return '<tr><td><button type="button" class="st-linkbtn" data-ext="' + esc(x.ext) + '" title="List these files">' + (x.ext ? '.' + esc(x.ext) : '(no extension)') + '</button></td><td><span class="st-sw" style="background:' + L.CATS[x.cat].color + '"></span> ' + esc(L.CATS[x.cat].name) + '</td><td class="st-num">' + N(x.count) + '</td><td class="st-num">' + B(x.bytes) + '</td><td class="st-num">' + L.fmtPct(L.pct(x.bytes, tot)) + '</td><td>' + itemCell(x.biggest) + '</td></tr>';
				}).join('') + '</tbody></table></div>' + (bt.exts.length > 80 ? '<p class="tu-note">' + N(bt.exts.length - 80) + ' more extensions not shown.</p>' : '');
		} else if (P.tab === 'old') {
			var ol = L.oldLarge(M, P.oldMin, P.oldDays, now, 200, zoom);
			h = '<div class="st-ctl"><div class="tu-field tu-field--sm"><label class="tu-label" for="st-omin">Bigger than</label>' + sel_('st-omin', [[1e6, '1 MB'], [10e6, '10 MB'], [100e6, '100 MB'], [500e6, '500 MB'], [1e9, '1 GB']], P.oldMin) + '</div>' +
				'<div class="tu-field tu-field--sm"><label class="tu-label" for="st-odays">Not changed for</label>' + sel_('st-odays', [[90, '3 months'], [182, '6 months'], [365, '1 year'], [730, '2 years'], [1826, '5 years']], P.oldDays) + '</div></div>' +
				'<p><b>' + N(ol.count) + ' files, ' + B(ol.bytes) + '</b> (' + L.fmtPct(L.pct(ol.bytes, tot)) + ' of this folder). ' + (src && src.photos ? 'For Photos this is the day it was taken.' : '"Changed" means modified: ' + (NS ? 'the app' : 'browsers') + ' can\'t see when a file was last opened.') + '</p>' +
				(ol.top.length ? '<div class="tu-table-wrap"><table class="tu-table st-ltbl"><thead><tr><th>File</th><th class="st-num">Size</th><th class="st-num">Last changed</th></tr></thead><tbody>' +
					ol.top.map(function (i) { return '<tr><td>' + itemCell(i) + '</td><td class="st-num">' + B(M.size[i]) + '</td><td class="st-num">' + L.fmtDate(M.mtime[i]) + '<span class="st-pathsm">' + L.ageText(M.mtime[i], now) + '</span></td></tr>'; }).join('') +
					'</tbody></table></div>' + (ol.count > 200 ? '<p class="tu-note">The 200 biggest are shown.</p>' : '') : '<p class="st-empty">None. Try a smaller size or a shorter time.</p>');
		} else if (P.tab === 'dup') h = dupHtml();
		else if (P.tab === 'empty') {
			var em = L.emptyFolders(M, zoom);
			h = (mode === 'paths' && !(src && /^(entry|set|native)$/.test(src.kind)) ? '<p class="tu-note">This browser\'s folder picker leaves empty folders out, so none can be listed. Chrome or Edge on a computer, or dragging the folder onto the page, can show them.</p>' : '') +
				(em.length ? '<p>' + N(em.length) + ' folder' + (em.length > 1 ? 's have' : ' has') + ' no files inside (sub-folders included). They take almost no space, but can be clutter.</p><div class="tu-table-wrap"><table class="tu-table st-ltbl"><thead><tr><th>Folder</th><th class="st-num">Folders inside</th></tr></thead><tbody>' +
					em.slice(0, 500).map(function (i) { return '<tr><td>' + itemCell(i) + '</td><td class="st-num">' + N(M.dirs[i]) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="st-empty">No empty folders found.</p>');
		} else if (P.tab === 'err') {
			h = M.errors.length ? '<p>These were skipped and are not in the totals. Folders usually say "no permission" when they belong to the system or another user.</p><div class="tu-table-wrap"><table class="tu-table st-ltbl"><thead><tr><th>Path</th><th>Why</th></tr></thead><tbody>' +
				M.errors.slice(0, 1000).map(function (x) { return '<tr><td style="word-break:break-all">' + esc(x.path) + '</td><td>' + esc(x.why) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="st-empty">Everything could be read.</p>';
		}
		if (NS && src && src.kind === 'native' && /^(big|old|dup)$/.test(P.tab) && h.indexOf('data-item') > 0 && !(hashRun && !hashRun.done)) h = '<div class="tu-row st-pickrow"><button type="button" class="tu-btn tu-btn--ghost" id="st-pickgo">' + (picking ? 'Stop selecting' : 'Select files to delete') + '</button></div>' + h;
		el.innerHTML = h; watchThumbs(el);
		var om = $('st-omin'), od = $('st-odays'), dm = $('st-dmin');
		if (om) om.onchange = function () { P.oldMin = +this.value; save(); renderList(); };
		if (od) od.onchange = function () { P.oldDays = +this.value; save(); renderList(); };
		if (dm) dm.onchange = function () { P.dupMin = +this.value; save(); renderList(); };
	}
	$('st-panel').onclick = function (e) {
		var rv = e.target.closest('[data-reveal]'), cp = e.target.closest('[data-copy]'), fc = e.target.closest('[data-fcat]'), ex = e.target.closest('[data-ext]'), hb = e.target.closest('#st-hash'), hc = e.target.closest('#st-hashstop');
		var it = e.target.closest('[data-item]'), bk = e.target.closest('[data-bcat]');
		if (e.target.closest('#st-pickgo')) { picking = !picking; if (!picking) picked.clear(); renderList(); pickBar(); }
		else if (e.target.closest('#st-pickextra')) { picking = true; picked.clear(); (confirmedSets || []).forEach(function (g) { if (/^p:/.test(g.hash)) return; var k = L.keepOne(M, g.ids); g.ids.forEach(function (i) { if (i !== k && nid(i) >= 0) picked.add(i); }); }); renderList(); pickBar(); }
		else if (it && picking && nid(+it.getAttribute('data-item')) >= 0) { var pi = +it.getAttribute('data-item'); if (picked.has(pi)) picked.delete(pi); else picked.add(pi); [].forEach.call($('st-panel').querySelectorAll('[data-item="' + pi + '"]'), function (x) { x.setAttribute('aria-pressed', picked.has(pi)); }); pickBar(); }
		else if (it) openSheet(+it.getAttribute('data-item'));
		else if (bk) { bigCat = +bk.getAttribute('data-bcat'); bigN = 50; renderList(); }
		else if (e.target.closest('#st-bmore')) { bigN += 100; renderList(); }
		else if (rv) { reveal(+rv.getAttribute('data-reveal')); $('st-chartsec').scrollIntoView({ block: 'start', behavior: 'smooth' }); }
		else if (cp) copyPath(+cp.getAttribute('data-copy'));
		else if (e.target.closest('[data-how]')) openHow(+e.target.closest('[data-how]').getAttribute('data-how'));
		else if (fc) { focusCat = +fc.getAttribute('data-fcat'); P.col = 'type'; save(); paintSeg(); drawChart(); renderLegend(); $('st-chartsec').scrollIntoView({ block: 'start', behavior: 'smooth' }); }
		else if (ex) { var x = ex.getAttribute('data-ext'); $('st-q').value = x ? '*.' + x : ''; renderTable(); $('st-tablesec').scrollIntoView({ block: 'start', behavior: 'smooth' }); }
		else if (hb) startHash();
		else if (hc && hashRun) hashRun.stop = true;
	};

	/* ---------- duplicates ---------- */
	var BIG_FILE = 512e6, SAMPLE = 8e6;
	function groupsNow() { return L.sameSizeGroups(M, P.dupMin, zoom); }
	var confirmedSets = null;   // sets proven identical by the last check, for "Pick the extra copies" and the every-copy warning
	function dupHtml() {
		confirmedSets = null;
		var gs = groupsNow(), waste = 0, files = 0;
		gs.forEach(function (g) { waste += g.waste; files += g.ids.length; });
		var h = '<div class="st-ctl"><div class="tu-field tu-field--sm"><label class="tu-label" for="st-dmin">Files at least</label>' + sel_('st-dmin', [[1, 'any size'], [100e3, '100 KB'], [1e6, '1 MB'], [10e6, '10 MB'], [100e6, '100 MB']], P.dupMin) + '</div></div>';
		if (!gs.length) return h + '<p class="st-empty">No two files here have exactly the same size, so there are no exact copies.</p>';
		var checked = hashRun && hashRun.done && hashRun.zoom === zoom && hashRun.min === P.dupMin;
		if (checked) {
			var conf = [];
			gs.forEach(function (g) { conf = conf.concat(L.splitByHash(g, hashes)); });
			conf.sort(function (a, b) { return b.waste - a.waste; });
			confirmedSets = conf;
			var cw = 0; conf.forEach(function (g) { cw += g.waste; });
			h += !conf.length ? '<p class="st-empty">No exact copies here: every file is different.' + (hashRun.failed ? ' ' + N(hashRun.failed) + ' files could not be read and were left out.' : '') + '</p>' : '<p><b>' + N(conf.length) + (conf.length === 1 ? ' set' : ' sets') + ' of identical files</b> (same SHA-256 fingerprint). Keeping one of each would free <b>' + B(cw) + '</b>.' + (hashRun.sampled ? ' Files marked "probably" are over 512 MB and were compared by their size plus first and last 8 MB.' : '') + (hashRun.failed ? ' ' + N(hashRun.failed) + (NS && isIOS ? ' files are only in iCloud or could not be read, and were left out.' : ' files could not be read and were left out.') : '') + '</p>' +
				(NS && conf.length ? '<div class="tu-row"><button type="button" class="tu-btn tu-btn--primary" id="st-pickextra">Pick the extra copies</button></div><p class="tu-note">Keeps one of each (the oldest, not one named like a copy). You can change the picks before deleting.</p>' : '') +
				conf.slice(0, 200).map(groupHtml).join('') + (conf.length > 200 ? '<p class="tu-note">The 200 biggest sets are shown.</p>' : '');
			return h + '<div class="tu-row"><button type="button" class="tu-btn tu-btn--ghost" id="st-hash">Check again</button></div>';
		}
		h += '<p><b>' + N(gs.length) + (gs.length === 1 ? ' set</b> of files has' : ' sets</b> of files have') + ' exactly the same size (' + N(files) + ' files). If they are copies, keeping one of each would free up to <b>' + B(waste) + '</b>. Same size doesn\'t prove same contents:</p>';
		if (hashRun && !hashRun.done) h += '<div class="st-hashbar"><b id="st-hashfill"></b></div><p id="st-hashtxt" class="tu-note">Reading…</p><div class="tu-row"><button type="button" class="tu-btn tu-btn--ghost" id="st-hashstop">Stop</button></div>';
		else if (mode === 'demo') h += '<p class="tu-note">The made-up example has no real files to read, so contents can\'t be checked. Scan a real folder to try it.</p>';
		else h += '<div class="tu-row"><button type="button" class="tu-btn tu-btn--primary" id="st-hash">Find the exact copies</button></div><p class="tu-note">This compares a small piece of each of the ' + N(files) + ' files, then reads in full only the ones that still match, ' + (isPhone ? 'on this device' : 'on your computer') + ' and compares their fingerprints. Nothing is uploaded.' + (NS && isIOS ? ' Files that are only in iCloud are skipped, not downloaded.' : '') + '</p>';
		return h + gs.slice(0, 150).map(groupHtml).join('') + (gs.length > 150 ? '<p class="tu-note">The 150 biggest sets are shown.</p>' : '');
	}
	function groupHtml(g) {
		var prob = g.hash && g.hash.indexOf('p:') === 0;
		return '<div class="st-dupg"><h4>' + N(g.ids.length) + ' × ' + B(g.size) + (g.hash ? ' <span class="st-tag">' + (prob ? 'probably identical' : 'identical') + '</span>' : '') + ' <small class="st-pathsm" style="display:inline">could free ' + B(g.waste) + '</small></h4><ul>' +
			g.ids.slice(0, 30).map(function (i) { return '<li>' + itemCell(i) + '</li>'; }).join('') + (g.ids.length > 30 ? '<li>… and ' + N(g.ids.length - 30) + ' more</li>' : '') + '</ul></div>';
	}
	function hex(buf) { var a = new Uint8Array(buf), s = ''; for (var i = 0; i < a.length; i++) s += ('0' + a[i].toString(16)).slice(-2); return s; }
	async function hashFile(f) {
		if (f.size <= BIG_FILE) return hex(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()));
		var a = new Uint8Array(await f.slice(0, SAMPLE).arrayBuffer()), b = new Uint8Array(await f.slice(f.size - SAMPLE).arrayBuffer()), c = new Uint8Array(a.length + b.length + 16);
		c.set(a); c.set(b, a.length); new DataView(c.buffer).setFloat64(a.length + b.length, f.size);
		return 'p:' + hex(await crypto.subtle.digest('SHA-256', c));
	}
	/* fingerprint of file i; quick = only a small piece (enough to rule most same-size files out) */
	async function hashOf(i, quick) {
		if (nid(i) >= 0) return NS.hash(nid(i), quick);
		var f = M.fileObj[i]; if (!f) throw new Error('no file');
		if (!quick) return hashFile(f);
		if (f.size <= 131072) return hex(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()));
		return hex(await crypto.subtle.digest('SHA-256', await new Blob([f.slice(0, 65536), f.slice(f.size - 65536)]).arrayBuffer()));
	}
	async function startHash() {
		if (!NS && (!window.crypto || !crypto.subtle)) { toast('This browser can\'t compute fingerprints here (needs a secure https page).'); return; }
		var gs = groupsNow(), first = [], quick = {}, t1 = Date.now();
		gs.forEach(function (g) { first = first.concat(g.ids); });
		var run = hashRun = { done: false, stop: false, zoom: zoom, min: P.dupMin, sampled: false, failed: 0 };
		hashes = {};
		renderList();
		function show(txt, part) { var f = $('st-hashfill'), t = $('st-hashtxt'); if (f) f.style.width = (part * 100).toFixed(1) + '%'; if (t) t.textContent = txt + ' (' + Math.round((Date.now() - t1) / 1000) + ' s)…'; }
		for (var k = 0; k < first.length && !run.stop && hashRun === run; k++) {
			try { quick[first[k]] = await hashOf(first[k], true); } catch (e) { run.failed++; }
			show('Step 1 of 2: quick look at ' + N(k + 1) + ' of ' + N(first.length) + ' files', (k + 1) / first.length * 0.3);
		}
		var full = L.needFull(gs, quick), total = 0, doneB = 0;
		function cost(i) { return M.size[i] > BIG_FILE && !(NS && isIOS) ? SAMPLE * 2 : M.size[i]; }
		full.forEach(function (i) { total += cost(i); });
		for (k = 0; k < full.length && !run.stop && hashRun === run; k++) {
			try { hashes[full[k]] = await hashOf(full[k], false); if (/^p:/.test(hashes[full[k]])) run.sampled = true; } catch (e) { hashes[full[k]] = null; run.failed++; }
			doneB += cost(full[k]);
			show('Step 2 of 2: read ' + N(k + 1) + ' of ' + N(full.length) + ' files, ' + B(doneB) + ' of ' + B(total), 0.3 + 0.7 * doneB / (total || 1));
		}
		if (hashRun !== run) return;
		if (run.stop) { hashRun = null; toast('Stopped. Nothing was compared.'); }
		else run.done = true;
		if (P.tab === 'dup') renderList();
	}

	/* ---------- cloud or on this computer? ---------- */
	function renderCloud() {
		if (!isPhone && !NS) $('st-cloudsec').hidden = !!(M.report || M.combo || M.abs);
		document.querySelector('#st [data-col="where"]').hidden = !!(M.report || M.combo || M.abs);
		var looks = L.looksCloud(M.names[0]), how = $('st-cloudhow'), res = $('st-cloudres'), lo = M.loc;
		$('st-cloudtag').textContent = lo ? 'from your ' + (lo.kind === 'win' ? 'Windows' : 'Mac') + ' list' : looks ? 'This looks like a cloud folder' : '';
		$('st-cdemo').hidden = mode !== 'demo';
		if (lo) {
			var t = M.total[0] || 1, un = Math.max(0, t - lo.localB[0] - lo.cloudB[0]);
			res.innerHTML = '<div class="st-locbar" role="img" aria-label="' + esc(L.fmtPct(L.pct(lo.localB[0], t)) + ' on this computer, ' + L.fmtPct(L.pct(lo.cloudB[0], t)) + ' only in the cloud') + '">' +
				'<span class="st-lbh" style="width:' + L.pct(lo.localB[0], t).toFixed(3) + '%"></span><span class="st-lbc" style="width:' + L.pct(lo.cloudB[0], t).toFixed(3) + '%"></span></div>' +
				'<div class="st-locnums"><span><b class="st-locv">💻 ' + B(lo.localB[0]) + '</b> on this computer · ' + N(lo.localN[0]) + ' files</span><span><b class="st-cldv">☁️ ' + B(lo.cloudB[0]) + '</b> only in the cloud · ' + N(lo.cloudN[0]) + ' files</span>' +
				(un > 0 ? '<span class="st-muted">' + B(un) + ' not in the list (' + N(M.files[0] - lo.matched) + ' files: new since the list was made, or the list was made for another folder)</span>' : '') + '</div>' +
				'<div class="tu-row"><button type="button" class="tu-btn st-small" id="st-locchart">☁️ Colour the chart by it</button><button type="button" class="tu-btn tu-btn--ghost st-small" id="st-loclist">💻 Biggest downloaded files</button><button type="button" class="tu-btn tu-btn--ghost st-small" id="st-locclear">Forget the list</button></div>';
			$('st-cloudsum').textContent = 'Load a new list (after downloading or freeing up files)';
			how.open = false;
		} else {
			res.innerHTML = looks ? '<p class="st-cloudwarn"><b>' + esc(M.names[0]) + '</b> looks like a cloud folder, so the ' + B(M.total[0]) + ' above counts files that are only in the cloud too. Run the command below to see how much is really on this computer.</p>' : '';
			$('st-cloudsum').textContent = 'Find out which files are downloaded and which are only in the cloud';
			how.open = looks;
		}
		paintOS();
	}
	function paintOS() {
		[].forEach.call(document.querySelectorAll('#st [data-os]'), function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-os') === OS); });
		var c = L.locationCommand(OS, M ? M.names[0] : ''), root = esc(M ? M.names[0] : 'your folder'), steps;
		if (OS === 'mac') steps = ['Open <b>Terminal</b> (press Cmd+Space, type Terminal, press Return).',
			c.guessed ? 'Copy the command below, paste it into Terminal and press Return. It goes into <b>' + root + '</b> by itself.' : 'Type <code>cd</code> and a space, drag the <b>' + root + '</b> folder from Finder onto the Terminal window, and press Return. Then copy the command below, paste it and press Return.',
			'After a few seconds Finder shows <b>mes-storage-cloud.txt</b> in Downloads. Drag it onto the box below.'];
		else steps = ['Open <b>PowerShell</b> (press the Windows key, type PowerShell, press Enter).',
			c.guessed ? 'Copy the command below, paste it into PowerShell (right-click pastes) and press Enter. It goes into <b>' + root + '</b> by itself.' : 'Type <code>cd </code> and a space, drag the <b>' + root + '</b> folder from File Explorer onto the window, and press Enter. Then copy the command below, paste it and press Enter.',
			'File Explorer opens Downloads with <b>mes-storage-cloud.txt</b> selected. Drag it onto the box below.'];
		var sh = steps.map(function (x) { return '<li>' + x + '</li>'; }).join('').replace('onto the box below', 'onto the box below (or onto the box at the top of the chart)');
		$('st-steps').innerHTML = sh; $('st-cmd').textContent = c.cmd;
		if ($('st-nsteps')) { $('st-nsteps').innerHTML = steps.map(function (x) { return '<li>' + x + '</li>'; }).join(''); $('st-ncmd').textContent = c.cmd; }
	}
	$('st-cloudsec').addEventListener('click', function (e) {
		var o = e.target.closest('[data-os]');
		if (o) { OS = o.getAttribute('data-os'); paintOS(); if (M) renderInfo(); return; }
		var id = e.target.closest('button') && e.target.closest('button').id;
		if (id === 'st-cmdcopy') copyCmd();
		else if (id === 'st-cfile') $('st-cinput').click();
		else if (id === 'st-locchart') { P.col = 'where'; save(); paintSeg(); drawChart(); renderLegend(); $('st-chartsec').scrollIntoView({ block: 'start', behavior: 'smooth' }); }
		else if (id === 'st-loclist') { setTab('local'); $('st-listsec').scrollIntoView({ block: 'start', behavior: 'smooth' }); }
		else if (id === 'st-locclear') { locParsed = null; M.loc = null; if (P.col === 'where') P.col = 'folder'; if (P.tab === 'local') P.tab = 'big'; renderAll(); }
		else if (id === 'st-cdemobtn') demoLoc();
	});
	function copyCmd() {
		var t = L.locationCommand(OS, M ? M.names[0] : '').cmd, msg = 'Command copied. Paste it into ' + (OS === 'mac' ? 'Terminal' : 'PowerShell') + '.';
		function ok() { toast(msg); var n = $('st-nmsg'); if (n) { n.className = 'st-nmsg st-nok'; n.textContent = '✓ ' + msg + ' Then drop the file it makes below.'; } }
		if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, function () { prompt('Copy this command:', t); });
		else prompt('Copy this command:', t);
	}
	function demoLoc() {
		/* made-up: big media mostly in the cloud, recent and small files downloaded */
		var map = new Map(), s = 7;
		function rnd() { s = (s * 16807) % 2147483647; return s / 2147483647; }
		for (var i = 1; i < M.n; i++) if (!M.isDir[i]) { var age = (Date.now() - M.mtime[i]) / 864e5; map.set(L.pathOf(M, i).split('/').slice(1).join('/'), (M.size[i] > 5e7 && rnd() < 0.85) || (age > 900 && rnd() < 0.7) ? 2 : rnd() < 0.05 ? 3 : 1); }
		useLocation({ kind: 'mac', map: map, count: map.size, bad: 0 });
	}
	/* the same steps inside the chart card, so "Cloud or here" works in Fill window / Full screen too */
	function renderNeed() {
		var el = $('st-cneed'), on = !!(M && P.col === 'where' && !M.loc);
		el.hidden = !on; $('st-chartwrap').hidden = on; $('st-chint').hidden = on;
		if (!on) { el.innerHTML = ''; return; }
		if (el.innerHTML) return paintOS();
		var looks = L.looksCloud(M.names[0]);
		el.innerHTML = '<h3 class="st-nh">☁️ "Cloud or here" needs one step on your computer</h3>' +
			'<p>A web page can\'t see whether a file in OneDrive, iCloud Drive, Dropbox or Google Drive is <b>downloaded</b> or <b>only in the cloud</b>: the browser reports every file at its full size. Your computer knows. Run one read-only command in ' + (OS === 'mac' ? 'Terminal' : 'PowerShell') + ' (it changes nothing and downloads nothing), then drop the list it makes here.' +
			(looks ? '' : ' <span class="st-muted">(' + esc(M.names[0]) + ' doesn\'t look like a cloud folder: if it isn\'t one, everything will simply show as on this computer.)</span>') + '</p>' +
			(isIOS ? '<p class="st-nmsg st-nerr">This needs a Mac or Windows computer: phones and tablets can\'t run the command.</p>' : '') +
			'<div class="tu-seg st-seg" role="group" aria-label="Your computer"><button type="button" data-os="mac" aria-pressed="true">Mac</button><button type="button" data-os="win" aria-pressed="false">Windows</button></div>' +
			'<ol class="st-steps" id="st-nsteps"></ol>' +
			'<div class="st-cmdbox"><code class="st-cmd" id="st-ncmd"></code><button type="button" class="tu-btn tu-btn--primary st-small" id="st-ncopy">Copy command</button></div>' +
			'<div class="st-cdrop" id="st-ndrop"><b>Drop mes-storage-cloud.txt here</b> or <button type="button" class="tu-btn tu-btn--ghost st-small" id="st-nfile">Choose the file</button></div>' +
			'<p class="st-nmsg" id="st-nmsg" role="status" aria-live="polite"></p>' +
			'<div class="tu-row">' + (mode === 'demo' ? '<button type="button" class="tu-btn st-small" id="st-ndemo">Try it with made-up cloud data</button>' : '') + '<button type="button" class="tu-btn tu-btn--ghost st-small" id="st-nback">Back to "By folder"</button></div>';
		wireDrop($('st-ndrop'));
		paintOS();
	}
	function locErr(m) { toast(m); var n = $('st-nmsg'); if (n && !$('st-cneed').hidden) { n.className = 'st-nmsg st-nerr'; n.textContent = '⚠ ' + m; } }
	function useLocation(parsed) {
		parsed.root = M.names[0]; locParsed = parsed;
		var lo = L.applyLocation(M, parsed);
		if (!lo.matched) { M.loc = null; locParsed = null; locErr('None of the ' + N(parsed.count) + ' files in that list are in this folder. Was the command run inside ' + M.names[0] + '? Run it again from inside that folder (step 2) and drop the new file.'); return; }
		P.col = 'where'; save(); renderAll();
		toast('Loaded: ' + N(lo.matched) + ' files matched. ' + B(lo.localB[0]) + ' is on this computer, ' + B(lo.cloudB[0]) + ' only in the cloud.');
		if (!$('st-chartsec').classList.contains('mes-pfill')) $('st-cloudsec').scrollIntoView({ block: 'start', behavior: 'smooth' });
	}
	function readLocFile(f) {
		if (!f) return;
		f.text().then(function (txt) {
			if (W3.isReport(txt)) { useReport(txt); return; }
			if (!M) { toast('That text file isn\'t a list made by the command.'); return; }
			var p = L.parseLocation(txt);
			if (p.error) { locErr(p.error + ' Use the file the command saved: mes-storage-cloud.txt in Downloads.'); return; }
			useLocation(p);
		}, function () { locErr('Could not read that file.'); });
	}
	$('st-cinput').onchange = function () { readLocFile(this.files && this.files[0]); this.value = ''; };
	function wireDrop(dz) {
		['dragenter', 'dragover'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); dz.classList.add('st-over'); }); });
		['dragleave', 'drop'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.stopPropagation(); if (ev === 'dragleave' && dz.contains(e.relatedTarget)) return; dz.classList.remove('st-over'); }); });
		dz.addEventListener('drop', function (e) { e.preventDefault(); readLocFile(e.dataTransfer.files && e.dataTransfer.files[0]); });
	}
	wireDrop($('st-cdrop'));

	/* ---------- whole computer / browsers: the first screen ---------- */
	var wos = OS === 'win' ? 'win' : LINUX ? 'linux' : 'mac';
	function copyBtn(t, label) { return '<button type="button" class="tu-btn tu-btn--ghost st-small" data-cptext="' + esc(t) + '">' + (label || 'Copy') + '</button>'; }
	function paintLook() {
		if (isPhone || NS) { $('st-look').hidden = true; return; }
		var k = P.look, w = $('st-wide'), w2 = $('st-wide2');
		[].forEach.call($('st-look').children, function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-look') === k); });
		w.hidden = k === 'folder'; w2.hidden = k !== 'browsers'; w2.innerHTML = ''; $('st-choose').hidden = $('st-files').hidden = $('st-demo').hidden = k !== 'folder'; $('st-how').hidden = k !== 'folder';
		$('st-drop').querySelector('.st-droptext').innerHTML = k === 'folder' ? '<b>Drop a folder here</b> or' : k === 'all' ? '<b>Drop your disk here</b>, or the list the command made' : '<b>Drop browser folders here</b>, or the list the command made';
		var ex = $('st-dropx'); if (!ex) { ex = document.createElement('div'); ex.id = 'st-dropx'; ex.className = 'st-dropx'; $('st-drop').appendChild(ex); }
		ex.innerHTML = k === 'folder' ? '' : '<button type="button" class="tu-btn tu-btn--ghost st-small" id="st-repfile">Choose the list (' + W3.OUT + ')</button><button type="button" class="tu-btn tu-btn--ghost st-small" id="st-repdemo">Try a made-up example</button>';
		if (k === 'folder') { w.innerHTML = ''; return; }
		var cmd = W3.scanCommand(wos, k), term = wos === 'win' ? 'PowerShell' : 'Terminal', fm = wos === 'win' ? 'File Explorer' : wos === 'mac' ? 'Finder' : 'your file manager';
		var seg = '<div class="tu-seg st-seg" role="group" aria-label="Your computer">' + [['mac', 'Mac'], ['win', 'Windows'], ['linux', 'Linux']].map(function (x) { return '<button type="button" data-wos="' + x[0] + '" aria-pressed="' + (x[0] === wos) + '">' + x[1] + '</button>'; }).join('') + '</div>';
		var how = '<ol class="st-steps"><li>Open <b>' + term + '</b>' + (wos === 'mac' ? ' (Cmd + Space, type Terminal, Return)' : wos === 'win' ? ' (Windows key, type PowerShell, Enter)' : '') + '.</li><li>Copy the command, paste it there and press ' + (wos === 'win' ? 'Enter' : 'Return') + '.' +
			(k === 'all' ? ' It can take several minutes on a full disk.' : ' It takes a few seconds.') + (wos === 'mac' ? ' If your Mac asks whether Terminal may open a folder, press Allow, or that folder is left out.' : '') + '</li><li>Drop <b>' + W3.OUT + '</b> (in Downloads) into the box below, or copy its text and paste it on this page.</li></ol>' +
			'<div class="st-cmdbox"><code class="st-cmd st-cmdlong" id="st-wcmd" tabindex="0">' + esc(cmd) + '</code><button type="button" class="tu-btn tu-btn--primary st-small" data-cptext="' + esc(cmd) + '">Copy command</button></div>' +
			'<p class="tu-note">Read-only: it lists sizes and writes that one text file. It opens, changes, deletes and uploads nothing.' +
			(wos === 'mac' ? ' For folders macOS keeps private, first turn on Terminal under System Settings &gt; Privacy &amp; Security &gt; Full Disk Access, and turn it off again afterwards.' : '') + '</p>';
		var h = seg;
		if (k === 'all') {
			h += '<h3 class="st-wh">The exact way: one command</h3><p>Shows your free space and the real space on disk.</p>' + how +
				'<h3 class="st-wh">Or without a command: drag the disk</h3><ol class="st-steps">' + (wos === 'mac' ? '<li>In Finder press <kbd>Cmd</kbd> + <kbd>Shift</kbd> + <kbd>C</kbd> (menu Go &gt; Computer).</li><li>Drag <b>Macintosh HD</b> into the box below.</li>' :
					wos === 'win' ? '<li>Open File Explorer (<kbd>Windows key</kbd> + <kbd>E</kbd>) and click <b>This PC</b>.</li><li>Drag <b>Local Disk (C:)</b> into the box below.</li>' : '<li>Open your file manager at <b>Other Locations &gt; Computer</b>, or go to <code>/home</code>.</li><li>Drag the folder into the box below.</li>') +
				'<li>Keep this tab open. A full disk takes a few minutes.</li></ol><p class="tu-note">Cloud-only files count at full size this way, and folders your system protects are listed under "Couldn\'t read". ' + (hasPicker ? '"Choose a folder" can\'t do this: the browser refuses the whole disk there.' : '') + '</p>';
		} else {
			var rows = W3.rowsFor(wos);
			h += '<h3 class="st-wh">All browsers at once: one command</h3>' + how;
			w2.innerHTML = '<h3 class="st-wh">Or drag the folders yourself</h3><ol class="st-steps"><li>Copy a path below. ' + (wos === 'mac' ? 'In Finder press <kbd>Cmd</kbd> + <kbd>Shift</kbd> + <kbd>G</kbd>, paste it, press Return.' : wos === 'win' ? 'Paste it into the address bar of File Explorer and press Enter.' : 'In your file manager press <kbd>Ctrl</kbd> + <kbd>L</kbd>, paste it and press Enter.') + '</li>' +
				'<li>Go up one folder' + (wos === 'mac' ? ' (<kbd>Cmd</kbd> + <kbd>↑</kbd>)' : wos === 'win' ? ' (<kbd>Alt</kbd> + <kbd>↑</kbd>)' : '') + ' and drag the folder into the box above. Add as many as you like, they go into one total.</li></ol>' +
				(wos === 'mac' ? '<p class="tu-note"><b>Profile folders on a Mac:</b> macOS keeps each browser\'s profile private from other apps. Open this page <b>in the browser you want to measure</b> and drop its profile there. Cache folders open in any browser.</p>' : '') +
				'<div class="st-brows">' + rows.map(function (b) {
					return '<div class="st-brow"><h4><i class="st-sw" style="background:' + b.color + '"></i> ' + esc(b.name) + '</h4>' + b.data.map(function (p) { return line('Profile', p); }).join('') + b.cache.map(function (p) { return line('Cache', p); }).join('') +
						(wos === 'win' && !b.cache.length ? '<p class="tu-note">The cache is inside the profile.</p>' : '') + clearHtml(b) + '</div>'; }).join('') + '</div>';
		}
		w.innerHTML = h;
		function line(l, p) { return '<div class="st-bpath"><span>' + l + '</span><code>' + esc(p) + '</code>' + copyBtn(p) + '</div>'; }
	}
	function clearHtml(b) {
		return '<p class="st-bclear">' + (b.clear ? 'Clear it safely in ' + esc(b.name) + ': <code>' + esc(b.clear) + '</code> ' + copyBtn(b.clear) + (b.sites && b.sites !== b.clear ? ' <span class="st-muted">Per website:</span> <code>' + esc(b.sites) + '</code> ' + copyBtn(b.sites) : '') : 'Clear it safely: ' + esc(b.how)) + '</p>';
	}
	$('st-look').onclick = function (e) { var b = e.target.closest('[data-look]'); if (!b) return; P.look = b.getAttribute('data-look'); save(); paintLook(); };
	$('st').addEventListener('click', function (e) {
		var c = e.target.closest('[data-cptext]'), o = e.target.closest('[data-wos]'), id = (e.target.closest('button') || {}).id;
		if (c) copyText(c.getAttribute('data-cptext'), 'Copied.');
		else if (o) { wos = o.getAttribute('data-wos'); paintLook(); }
		else if (id === 'st-repfile') $('st-cinput').click();
		else if (id === 'st-repdemo') useReport(demoReport(P.look), true);
	});
	/* the list can also be pasted anywhere on the page */
	document.addEventListener('paste', function (e) {
		var t = e.clipboardData && e.clipboardData.getData('text/plain');
		if (t && !busy && !NS && W3.isReport(t)) { e.preventDefault(); useReport(t); }
	});
	function useReport(text, demo) {
		if (busy) return toast('A scan is already running.');
		var r = W3.parseReport(text);
		if (r.error) { toast(r.error, 6000); return; }
		src = { kind: demo ? 'demo' : 'report' };
		r.raw.os = r.os; r.raw.what = r.what; r.raw.disk = r.disk; r.raw.cut = r.cut;
		finish(r.raw, demo ? 'demo' : 'report');
		if (demo) { M.demo = true; toast('Made-up numbers, so you can see what you get.'); }
	}
	/* made-up list, same format as the command's */
	function demoReport(what) {
		var G = 1024 * 1024, u = '/Users/you/', o = ['#mes-storage-sizes mac ' + (what === 'browsers' ? 'browsers' : 'all'), 'T\t' + 500 * G + '\t' + 431 * G + '\t' + 69 * G];
		function d(p, g) { o.push('d\t' + Math.round(g * G) + '\t' + p); } function f(p, g) { o.push('f\t' + Math.round(g * G) + '\t' + p); }
		var a = u + 'Library/Application Support/', c = u + 'Library/Caches/';
		d(a + 'BraveSoftware/Brave-Browser', 9.4); d(a + 'BraveSoftware/Brave-Browser/Default', 7.9); d(a + 'BraveSoftware/Brave-Browser/Default/IndexedDB', 3.6); d(a + 'BraveSoftware/Brave-Browser/Default/Service Worker', 2.2); d(a + 'BraveSoftware/Brave-Browser/Default/Extensions', 0.9); d(c + 'BraveSoftware/Brave-Browser', 2.8);
		d(a + 'Google/Chrome', 4.1); d(a + 'Google/Chrome/Default', 3.2); d(c + 'Google/Chrome', 1.6); d(a + 'Firefox', 1.3); d(c + 'Firefox', 1.1); d(c + 'com.apple.Safari', 0.4); o.push('E\t' + u + 'Library/Safari');
		if (what !== 'browsers') {
			d(u + 'Library', 74); d(a.slice(0, -1), 38); d(c.slice(0, -1), 14); d(u + 'Movies', 96); f(u + 'Movies/Holiday 2024.mov', 21); f(u + 'Movies/Screen recording.mov', 12.5); d(u + 'Movies/Projects', 41); d(u + 'Pictures', 63); d(u + 'Pictures/Photos Library.photoslibrary', 58);
			d(u + 'Downloads', 34); f(u + 'Downloads/installer.dmg', 7.2); f(u + 'Downloads/old backup.zip', 11); d(u + 'Documents', 27); f(u + 'Documents/Scans.pdf', 1.4); d('/Applications', 48); d('/Applications/Xcode.app', 14); d('/Applications/Brave Browser.app', 1.2); d('/Applications/Google Chrome.app', 1.3); d('/private', 19); d('/private/var', 18.5); d('/Library', 17); d('/opt', 6);
		}
		o.push('Z'); return o.join('\n');
	}

	/* ---------- how much each browser takes ---------- */
	function renderBrowsers() {
		var el = $('st-brsec'), list = NS || isPhone || (mode === 'demo' && !M.report) ? [] : W3.browserUse(M, !!M.abs, M.combo);
		el.hidden = !list.length; if (!list.length) { el.innerHTML = ''; return; }
		var mx = 1, all = 0; list.forEach(function (b) { mx = Math.max(mx, b.total); all += b.total; });
		var w = function (v) { return (v / mx * 100).toFixed(2) + '%'; };
		el.innerHTML = '<div class="st-chead"><h2 class="st-h">🌐 Your browsers' + (all ? ': ' + B(all) : '') + '</h2></div><p class="st-bkey"><span><i class="st-sw st-kd"></i> Profile: bookmarks, passwords, site data, extensions</span><span><i class="st-sw st-kc"></i> Cache: safe to clear</span>' + (list.some(function (b) { return b.app; }) ? '<span><i class="st-sw st-ka"></i> The app</span>' : '') + '</p>' +
			list.map(function (b) {
				var data = Math.max(0, b.total - b.cache - b.app), def = W3.byId[b.id];
				var bits = [data ? 'profile ' + B(data) : '', b.cache ? 'cache ' + B(b.cache) : '', b.app ? 'app ' + B(b.app) : ''].filter(Boolean).join(' · ');
				return '<div class="st-bu"><div class="st-butop"><b>' + esc(b.name) + '</b><b>' + (b.total ? B(b.total) : b.unread ? 'not readable' : M.report ? 'under 1 MB' : '0 B') + '</b></div>' +
					'<div class="st-bubar" aria-hidden="true"><i style="width:' + w(data) + ';background:' + b.color + '"></i><i class="st-kc" style="width:' + w(b.cache) + '"></i><i class="st-ka" style="width:' + w(b.app) + '"></i></div>' +
					'<div class="st-busub">' + bits + (b.unread ? (bits ? ' · ' : '') + '<span class="st-bwarn">' + (b.total ? 'part of it' : 'its folder') + ' couldn\'t be read' + (OS === 'mac' && !LINUX ? ' (macOS protects the profile). To measure it, open this page in ' + esc(b.name) + ' and drop its profile folder' : ', so the real size is larger') + '.</span>' : '') + '</div>' +
					'<div class="tu-row">' + b.nodes.map(function (n, k) { return [n, b.kinds[k]]; }).filter(function (x) { return M.total[x[0]] > 0; }).sort(function (x, y) { return M.total[y[0]] - M.total[x[0]]; }).slice(0, 4).map(function (x) { var i = x[0]; return '<button type="button" class="tu-btn tu-btn--ghost st-small" data-bnode="' + i + '" title="' + esc(L.pathOf(M, i)) + '">📁 ' + x[1] + ' · ' + B(M.total[i]) + '</button>'; }).join('') + '</div>' +
					'<details class="st-bhow"><summary>How to free this space</summary>' + clearHtml(def) + '<p class="tu-note">Don\'t delete the profile folder by hand: bookmarks, saved passwords and open tabs are in it.</p></details></div>';
			}).join('');
	}
	$('st-brsec').onclick = function (e) { var b = e.target.closest('[data-bnode]'); if (!b) return; sel = -1; setZoom(+b.getAttribute('data-bnode')); $('st-chartsec').scrollIntoView({ block: 'start', behavior: 'smooth' }); };

	/* ---------- several folders in one total ---------- */
	$('st-add').onclick = function () {
		adding = true;
		toast('Drag the next folder from ' + (OS === 'mac' ? LINUX ? 'your file manager' : 'Finder' : 'File Explorer') + ' onto this page' + (hasPicker ? ', or pick it in the window.' : '.'), 6000);
		if (!hasPicker) return;
		window.showDirectoryPicker({ id: 'mes-storage', mode: 'read' }).then(function (h) { var p = partsNow(); adding = false; if (p) scanParts(p.concat([{ kind: 'handle', h: h }])); }, function () {});   /* cancelled: a dropped folder is still added */
	};

	/* ---------- clean-up list: moves things to the bin with a command the person runs. The page itself never deletes. ---------- */
	var clean = [];
	function bin() { return OS === 'win' ? 'Recycle Bin' : 'Trash'; }
	function osx() { return LINUX && OS === 'mac' ? 'linux' : OS; }
	/* protected by where it is, or by being inside a browser's folder in this scan */
	function guard(i) {
		if (i === 0 || (M.combo && M.parent[i] === 0)) return { why: 'This is the folder you are looking at. Pick things inside it.' };
		/* a guessed location is not good enough to delete by: the person has to have confirmed it */
		var f = M.abs || (P.bases && P.bases[OS + '|' + M.names[topOf(i)]]) ? fullOf(i) : '', b = '';
		if (!f) { var p = L.pathOf(M, i); b = W3.browserOfPath(p); if (!b && !M.combo) { var u = W3.browserUse(M, false, false)[0]; if (u && u.nodes[0] === 0) b = u.id; } return b ? { why: 'This belongs to ' + W3.byId[b].name + '. Clear it from inside ' + W3.byId[b].name + ' instead.', browser: b, clear: W3.byId[b].clear, how: W3.byId[b].how } : { need: true }; }
		return W3.protect(osx(), f);
	}
	function delHtml(i) {
		if (isPhone || NS || isRest(i) || (mode === 'demo' && !M.report)) return '';
		var g = guard(i), on = clean.indexOf(i) >= 0;
		if (g && g.need) return '<p class="st-del st-muted">To put this on a clean-up list, first say below where <b>' + esc(M.names[topOf(i)]) + '</b> is on this computer and press <b>Save</b>.</p>';
		if (g) return '<div class="st-del st-delno">🔒 <b>Not for deleting by hand.</b> ' + esc(g.why) + (g.clear ? ' <button type="button" class="tu-btn tu-btn--ghost st-small" data-act="copyclear" data-url="' + esc(g.clear) + '">Copy ' + esc(g.clear) + '</button>' : g.how ? ' ' + esc(g.how) : '') + '</div>';
		return '<div class="st-del"><button type="button" class="tu-btn tu-btn--ghost st-small" data-act="clean" aria-pressed="' + on + '">' + (on ? '✓ On the clean-up list (remove)' : '🗑 Add to clean-up list') + '</button></div>';
	}
	function toggleClean(i) {
		var k = clean.indexOf(i);
		if (k >= 0) clean.splice(k, 1);
		else {
			if (guard(i)) return;
			clean = clean.filter(function (x) { return !L.isInside(M, x, i); });   /* the folder covers what is in it */
			if (clean.some(function (x) { return L.isInside(M, i, x); })) { toast('A folder that contains this is already on the list.'); return; }
			clean.push(i); toast('On the clean-up list (below the lists). Nothing is deleted yet.');
		}
		renderClean(); renderInfo();
	}
	function renderClean() {
		var el = $('st-clean'); el.hidden = !clean.length; if (!clean.length) { el.innerHTML = ''; return; }
		var t = 0, paths = clean.map(function (i) { t += M.total[i]; return fullOf(i); }), cmd = W3.trashCommand(osx(), paths), cloud = paths.some(W3.inCloud), term = OS === 'win' ? 'PowerShell' : 'Terminal';
		el.innerHTML = '<div class="st-chead"><h2 class="st-h">🗑 Clean-up list: ' + B(t) + '</h2><button type="button" class="tu-btn tu-btn--ghost st-small" id="st-clclear">Empty the list</button></div>' +
			'<ul class="st-cllist">' + clean.map(function (i, k) { return '<li><button type="button" class="st-clx" data-clx="' + i + '" aria-label="Take ' + esc(M.names[i]) + ' off the list">✕</button><span><b>' + (M.isDir[i] ? '📁 ' : fileIcon(i) + ' ') + esc(M.names[i]) + '</b> ' + B(M.total[i]) + (M.isDir[i] ? ' <span class="st-muted">(the folder and everything in it)</span>' : '') + '<small>' + esc(paths[k]) + '</small></span></li>'; }).join('') + '</ul>' +
			(cloud ? '<p class="st-bwarn">Some of these are in a cloud folder (OneDrive, iCloud, Dropbox...). Deleting them here deletes them in the cloud and on your other devices too. To only free space, use "' + (OS === 'win' ? 'Free up space' : 'Remove Download') + '" in ' + (OS === 'win' ? 'File Explorer' : 'Finder') + ' instead.</p>' : '') +
			'<p>This page doesn\'t delete anything. Check the list, then paste this into <b>' + term + '</b>. It moves these ' + (clean.length === 1 ? 'items' : N(clean.length) + ' items') + ' to the ' + bin() + ', and the space is free once you empty it.' + (OS === 'win' ? ' Windows asks before each one. If it says "permanently", the item doesn\'t fit in the bin.' : '') + '</p>' +
			(M.demo ? '<p class="tu-note">Made-up example: there is no command, because these files don\'t exist.</p>' : '<div class="st-cmdbox"><code class="st-cmd st-cmdlong" tabindex="0">' + esc(cmd) + '</code><button type="button" class="tu-btn tu-btn--primary st-small" data-cptext="' + esc(cmd) + '">Copy command</button></div>') +
			'<p class="tu-note">Afterwards ' + (M.report ? 'run the size command again' : 'press Refresh') + ' to see the new sizes.</p>';
	}
	$('st-clean').onclick = function (e) {
		var x = e.target.closest('[data-clx]');
		if (x) { clean = clean.filter(function (i) { return i !== +x.getAttribute('data-clx'); }); renderClean(); renderInfo(); }
		else if (e.target.closest('#st-clclear')) { clean = []; renderClean(); renderInfo(); }
	};
	var ql = /[?&]look=(all|browsers|folder)/.exec(location.search); if (ql) P.look = ql[1];
	if (!/^(all|browsers|folder)$/.test(P.look)) P.look = 'folder';
	paintLook();

	/* ---------- reports ---------- */
	function download(name, text, type) {
		if (window.MESAppSave) { window.MESAppSave(new Blob([text], { type: type }), name); return; }
		var a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: type }));
		a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
	}
	function base() { return 'storage-' + String(M.names[0]).replace(/[^\w.-]+/g, '-').slice(0, 40) + '-' + L.fmtDate(Date.now()); }
	$('st-csv').onclick = function () { if (M) download(base() + '.csv', '﻿' + L.toCSV(M, 0, false), 'text/csv'); };
	$('st-csvd').onclick = function () { if (M) download(base() + '-folders.csv', '﻿' + L.toCSV(M, 0, true), 'text/csv'); };
	$('st-json').onclick = function () { if (M) download(base() + '.json', JSON.stringify(L.toJSON(M, 0, 6, Date.now()), null, 1), 'application/json'); };

	/* ---------- browser quota (NOT disk space) ---------- */
	if ($('st-est')) $('st-est').onclick = function () {
		var o = $('st-estout');
		if (!navigator.storage || !navigator.storage.estimate) { o.textContent = 'This browser doesn\'t report it.'; return; }
		navigator.storage.estimate().then(function (e) {
			o.innerHTML = 'Websites may store up to about <b>' + B(e.quota || 0) + '</b> in this browser, and this site uses <b>' + B(e.usage || 0) + '</b>. This is a browser limit for website data, often worked out from the disk size, and is <b>not</b> your free disk space.';
		}, function () { o.textContent = 'The browser didn\'t answer.'; });
	};

	/* ---------- Fill window / Full screen ---------- */
	(function panels() {
		if (!window.MESPanel) { if (document.readyState !== 'complete') return void setTimeout(panels, 200); return; }
		window.MESPanel.add($('st-chartsec'), { bar: $('st-cbtns'), onChange: function () { setTimeout(drawChart, 40); } });
		window.MESPanel.add($('st-tablesec'), { bar: $('st-tbtns') });
		window.MESPanel.add($('st-listsec'), { bar: $('st-lbtns') });
		addRefresh();
	})();
	addRefresh();

	/* testing hook (?debug=1): window.MESStorageDebug */
	if (/[?&]debug=1/.test(location.search)) window.MESStorageDebug = { model: function () { return M; }, finish: finish, demoRaw: demoRaw, fromPaths: L.fromPaths, state: function () { return { zoom: zoom, sel: sel, P: P, geo: geo && geo.kind }; }, setZoom: setZoom, hit: hit, scan: scanFromHandle, useReport: useReport, scanParts: scanParts, select: function (i) { sel = i; renderInfo(); }, full: fullOf, clean: function () { return clean; } };
})();
