/* MES Notes recordings (window.MESNotesRecs): one shared store for /notes (its recorder), /notes-record (the library page), /video (takes
 * recordings by id) and, for the section rules, /record. IndexedDB "mes-notes": kv "recs" = the list, blobs "rec<id>" (one piece, older
 * recordings) or "rec<id>.00000", ".00001"... (pieces written WHILE recording, `parts` of them), "rect<id>" = a small picture.
 *  - The list is only ever changed by apply(op) inside one IndexedDB transaction, so two open tabs never overwrite each other's list.
 *  - take() writes every few seconds of video to disk as it arrives, with a journal in kv "rectake:<id>". A refresh, crash or full disk loses
 *    at most the last few seconds: recover() turns what was written into a normal recording. A Web Lock says whether a take is still running.
 *  - A video is never read into memory: blob() glues the stored pieces together by reference.
 *  - Deleted = marked (r.del) and gone from the lists; the video itself is removed a day later or by empty().
 * Recording r = {id, name, file, size, ms, type, at, page, sec, book, pt, parts, pz: [ms...], sc: [{t: ms, n}], s1: name of section 1, del}.
 * Sections: section 1 starts at 0; every mark in sc starts the next one. An empty name shows as "Section <number>".
 * Pure parts in .pure (node: require('./tool_apps_src/notes/recs.js'); tests tool_apps_src/notes-recs-tests.js). */
var MESNotesRecs = (function () {
	"use strict";
	var P = {}, DAY = 86400e3;

	/* ---------- sections ---------- */
	var NEAR = 400;   // two marks closer than this are one
	P.secClean = function (a, ms) {
		var out = [];
		(Array.isArray(a) ? a : []).map(function (x) { return x && typeof x === "object" ? { t: Math.round(+x.t), n: String(x.n || "").trim().slice(0, 80) } : { t: Math.round(+x), n: "" }; })
			.filter(function (x) { return isFinite(x.t) && x.t >= NEAR && !(ms > 0 && x.t > ms); }).sort(function (x, y) { return x.t - y.t; })
			.forEach(function (x) { var l = out[out.length - 1]; if (l && x.t - l.t < NEAR) { if (!l.n) l.n = x.n; return; } out.push(x); });
		return out.slice(0, 2000);
	};
	/* a new section starting at t ms: {list, i} (i = its place in list, 0 = section 2), or null when a section already starts there */
	P.secAdd = function (list, t, name) {
		t = Math.round(t); if (!(t >= NEAR) || (list || []).some(function (x) { return Math.abs(x.t - t) < NEAR; })) return null;
		var l = P.secClean((list || []).concat([{ t: t, n: name || "" }]));
		return { list: l, i: l.map(function (x) { return x.t; }).indexOf(t) };
	};
	P.secName = function (n, i) { return n || "Section " + (i + 1); };
	/* every section of a recording, first one included: [{i, t, end, ms, n (name shown), own (has its own name)}] */
	P.spans = function (r) {
		var sc = P.secClean(r.sc, r.ms), ms = Math.max(r.ms || 0, sc.length ? sc[sc.length - 1].t : 0);
		return [{ t: 0, n: r.s1 || "" }].concat(sc).map(function (x, i, all) { var e = i + 1 < all.length ? all[i + 1].t : ms; return { i: i, t: x.t, end: e, ms: e - x.t, n: P.secName(x.n, i), own: !!x.n }; });
	};
	/* the section playing at t ms (index into spans) */
	P.spanAt = function (sp, t) { var k = 0; sp.forEach(function (s, i) { if (t >= s.t - 1) k = i; }); return k; };
	/* what the Video Editor gets, by file size: {pz: [ms], sc: [{t, n}], s1} or null when there is nothing to tell */
	P.info = function (r) {
		var sc = P.secClean(r.sc, r.ms), pz = (r.pz || []).filter(function (x) { return x > 0; }).slice(0, 2000);
		return sc.length || pz.length ? { pz: pz, sc: sc, s1: r.s1 || "" } : null;
	};

	/* ---------- the sections inside the video file itself, so they go wherever the file goes ----------
	 * One last box that players skip: MP4 a "uuid" box, WebM a Void element. It holds MARKID, JSON {v, z: size of the video before it, ms, pz, sc, s1},
	 * its own whole length (4 bytes) and "MESm", so it is found from the file's end without reading the video. */
	var MARKID = "MES-recording-v1", MAGIC = "MESm";
	P.markBox = function (r, size, ext) {
		var i = P.info(r); if (!i || !/^(mp4|m4v|mov|webm)$/.test(ext)) return null;
		var enc = new TextEncoder(), web = ext === "webm", js = enc.encode(JSON.stringify({ v: 1, z: size, ms: Math.round(r.ms || 0), pz: i.pz.map(Math.round), sc: i.sc, s1: i.s1 }));
		var head = web ? 9 : 8, len = head + 16 + js.length + 8, u = new Uint8Array(len), d = new DataView(u.buffer);
		if (web) { u[0] = 0xEC; u[1] = 1; d.setUint32(5, len - head); } else { d.setUint32(0, len); u.set(enc.encode("uuid"), 4); }
		u.set(enc.encode(MARKID), head); u.set(js, head + 16); d.setUint32(len - 8, len); u.set(enc.encode(MAGIC), len - 4); return u;
	};
	/* the length of that box from the last 8 bytes of a file (0 = none), and what the box says: {z, ms, pz, sc, s1} or null */
	P.markLen = function (u) { if (!u || u.length < 8) return 0; u = u.slice(u.length - 8); return String.fromCharCode(u[4], u[5], u[6], u[7]) === MAGIC ? new DataView(u.buffer).getUint32(0) : 0; };
	P.markRead = function (u) {
		try {
			var dec = new TextDecoder(), head = [8, 9].filter(function (h) { return dec.decode(u.slice(h, h + 16)) === MARKID; })[0]; if (!head || P.markLen(u) !== u.length) return null;
			var j = JSON.parse(dec.decode(u.slice(head + 16, u.length - 8))), i = P.info({ sc: j.sc, pz: Array.isArray(j.pz) ? j.pz : [], ms: +j.ms || 0, s1: String(j.s1 || "").slice(0, 80) }); return i ? Object.assign({ z: +j.z || 0, ms: +j.ms || 0 }, i) : null;
		} catch (e) { return null; }
	};

	/* ---------- the list ---------- */
	P.alive = function (list) { return (Array.isArray(list) ? list : []).filter(function (r) { return r && r.id && !r.del; }); };
	/* op -> a new list. add {rec} (top; a known id is replaced in place) · patch {id, set} · order {ids} (these take the places they already hold,
	 * in this order) · trash {ids, at} · restore {ids} · drop {ids} */
	P.apply = function (list, op) {
		list = (Array.isArray(list) ? list : []).filter(function (r) { return r && r.id; });
		var has = function (r) { return op.ids.indexOf(r.id) >= 0; };
		if (op.k === "add") { var i = list.map(function (r) { return r.id; }).indexOf(op.rec.id); if (i >= 0) return list.map(function (r, j) { return j === i ? op.rec : r; }); return [op.rec].concat(list); }
		if (op.k === "patch") return list.map(function (r) { if (r.id !== op.id) return r; var q = Object.assign({}, r, op.set); Object.keys(q).forEach(function (k) { if (q[k] === undefined) delete q[k]; }); return q; });
		if (op.k === "trash") return list.map(function (r) { return has(r) ? Object.assign({}, r, { del: op.at }) : r; });
		if (op.k === "restore") return list.map(function (r) { if (!has(r)) return r; r = Object.assign({}, r); delete r.del; return r; });
		if (op.k === "drop") return list.filter(function (r) { return !has(r); });
		if (op.k === "order") {
			var by = {}; list.forEach(function (r) { by[r.id] = r; });
			var ids = op.ids.filter(function (id, i) { return by[id] && op.ids.indexOf(id) === i; }), k = 0;
			return list.map(function (r) { return ids.indexOf(r.id) >= 0 ? by[ids[k++]] : r; });
		}
		return list;
	};
	/* ids after moving some of them (kept in their order) to just before / after `to` */
	P.moveIds = function (ids, some, to, after) {
		if (some.indexOf(to) >= 0) return ids.slice();
		var mv = ids.filter(function (x) { return some.indexOf(x) >= 0; }), rest = ids.filter(function (x) { return some.indexOf(x) < 0; }), i = rest.indexOf(to);
		if (i < 0) return ids.slice();
		return rest.slice(0, i + (after ? 1 : 0)).concat(mv, rest.slice(i + (after ? 1 : 0)));
	};
	P.total = function (list) { return list.reduce(function (s, r) { return { n: s.n + 1, ms: s.ms + (r.ms || 0), size: s.size + (r.size || 0) }; }, { n: 0, ms: 0, size: 0 }); };
	/* names of where a recording belongs, from the notes library (may be gone: page title kept in r.pt) */
	P.place = function (r, L) {
		function f(a, id) { return id && (a || []).filter(function (x) { return x.id === id; })[0]; }
		L = L || {}; var pg = f(L.pages, r.page), sec = f(L.secs, pg ? pg.sec : r.sec), book = f(L.books, sec ? sec.book : r.book);
		var t = function (p) { return p.title && p.title.trim() ? p.title.trim() : "Untitled page"; };
		return { page: pg ? t(pg) : r.pt ? r.pt + " (page deleted)" : "No page", sec: sec ? sec.name : "No section", book: book ? book.name : "No notebook",
			pageId: pg ? pg.id : r.page || "", secId: sec ? sec.id : r.sec || "", bookId: book ? book.id : r.book || "", live: !!pg };
	};
	/* the library page's view. o = {q, book, sec, page (ids, "" = all), sort: mine|new|old|long|short|big|name, group: none|book|sec|page}.
	 * -> {items: [r...] in the order shown, groups: [{key, name, items}]}. Every word of q must be in the name, a section name or the place; -word leaves out. */
	P.view = function (list, L, o) {
		o = o || {};
		var words = String(o.q || "").toLowerCase().split(/\s+/).filter(Boolean), pl = {};
		var items = P.alive(list).filter(function (r) {
			var p = pl[r.id] = P.place(r, L);
			if (o.book && p.bookId !== o.book || o.sec && p.secId !== o.sec || o.page && p.pageId !== o.page) return false;
			var hay = [r.name, r.s1 || "", p.page, p.sec, p.book].concat((r.sc || []).map(function (s) { return s.n; })).join(" ").toLowerCase();
			return words.every(function (w) { return w.length > 1 && w[0] === "-" ? hay.indexOf(w.slice(1)) < 0 : hay.indexOf(w) >= 0; });
		});
		var C = { "new": function (a, b) { return b.at - a.at; }, old: function (a, b) { return a.at - b.at; }, "long": function (a, b) { return (b.ms || 0) - (a.ms || 0); }, "short": function (a, b) { return (a.ms || 0) - (b.ms || 0); }, big: function (a, b) { return (b.size || 0) - (a.size || 0); }, name: function (a, b) { return String(a.name).localeCompare(String(b.name), undefined, { numeric: true, sensitivity: "base" }); } }[o.sort];
		if (C) items = items.map(function (r, i) { return [r, i]; }).sort(function (a, b) { return C(a[0], b[0]) || a[1] - b[1]; }).map(function (x) { return x[0]; });
		if (!o.group || o.group === "none") return { items: items, groups: [{ key: "", name: "", items: items }] };
		var gs = [], by = {};
		items.forEach(function (r) {
			var p = pl[r.id], key = (o.group === "book" ? p.bookId : o.group === "sec" ? p.secId : p.pageId) || "-", name = o.group === "book" ? p.book : o.group === "sec" ? p.book + " › " + p.sec : p.sec + " › " + p.page;
			if (!by[key]) gs.push(by[key] = { key: key, name: name, items: [] });
			by[key].items.push(r);
		});
		return { items: [].concat.apply([], gs.map(function (g) { return g.items; })), groups: gs };
	};

	/* ---------- files, room ---------- */
	P.ext = function (r) { var m = /\.([a-z0-9]{2,5})$/i.exec(r.file || ""); return m ? m[1].toLowerCase() : /mp4/.test(r.type || "") ? "mp4" : "webm"; };
	P.fileName = function (r) { return (String(r.name || "").replace(/[\\/:*?"<>|\x00-\x1f]+/g, "-").replace(/^[.\s]+|[.\s]+$/g, "").slice(0, 120) || "Notes recording") + "." + P.ext(r); };
	/* a name not in `taken` (compared without case, as Windows and macOS do): "a.mp4" -> "a (2).mp4" */
	P.freeName = function (name, taken) {
		var low = taken.map(function (x) { return x.toLowerCase(); }), d = name.lastIndexOf("."), b = name.slice(0, d), e = name.slice(d), n = name, i = 2;
		while (low.indexOf(n.toLowerCase()) >= 0) n = b + " (" + i++ + ")" + e;
		return n;
	};
	/* how much more fits. est = navigator.storage.estimate(), bps = bytes a second. level: "" fine | "low" under 30 min or 2 GB | "bad" under 5 min or 300 MB */
	P.room = function (est, bps) {
		if (!est || !(est.quota > 0) || est.usage > est.quota) return null;   // more kept than allowed: the browser's number is made up
		var left = Math.max(0, est.quota - (est.usage || 0)), min = bps > 0 ? left / bps / 60 : null, G = 1073741824;
		return { left: left, min: min, level: left < 0.3 * G || min != null && min < 5 ? "bad" : left < 2 * G && min != null && min < 60 || min != null && min < 30 ? "low" : "" };
	};
	P.bytes = function (b) { return b >= 1073741824 ? (b / 1073741824).toFixed(b >= 1.0737e10 ? 0 : 1) + " GB" : b >= 1048576 ? (b / 1048576).toFixed(b >= 1.048e8 ? 0 : 1) + " MB" : Math.max(b > 0 ? 1 : 0, Math.round(b / 1024)) + " KB"; };
	P.mins = function (m) { if (m == null) return ""; m = Math.floor(m); return m < 1 ? "under a minute" : m < 90 ? m + " min" : Math.floor(m / 60) + " h" + (m % 60 >= 1 && m < 600 ? " " + m % 60 + " min" : ""); };
	/* the bytes a second of earlier recordings (for "room for about ..."), else a guess for 1080p */
	P.rate = function (list) { var t = P.total(P.alive(list).filter(function (r) { return r.ms > 20000 && r.size > 0; }).slice(0, 10)); return t.ms > 0 ? t.size / t.ms * 1000 : 8e5; };

	var A = { pure: P };
	if (typeof module !== "undefined" && module.exports) module.exports = A;
	if (typeof window === "undefined" || !window.indexedDB) return A;

	/* ---------- IndexedDB ---------- */
	var dbp = null, chan = null, subs = [];
	try { chan = new BroadcastChannel("mes-notes-recs"); chan.onmessage = function () { fire(); }; } catch (e) { /* one tab only */ }
	function fire() { subs.forEach(function (f) { try { f(); } catch (e) { /* ignore */ } }); }
	function tell() { fire(); if (chan) chan.postMessage(1); }
	A.onChange = function (f) { subs.push(f); };
	function db() {
		if (!dbp) dbp = new Promise(function (res, rej) {
			var r = indexedDB.open("mes-notes", 1);
			r.onupgradeneeded = function () { ["kv", "pages", "blobs"].forEach(function (n) { if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); }); };
			r.onsuccess = function () { r.result.onclose = r.result.onversionchange = function () { try { r.result.close(); } catch (e) { /* ignore */ } dbp = null; }; res(r.result); };
			r.onerror = function () { dbp = null; rej(r.error); };
		});
		return dbp;
	}
	/* fn(tx, set): set(x) = what the promise gives when the transaction has really been written */
	function tx(stores, mode, fn) {
		return db().then(function (d) {
			return new Promise(function (res, rej) {
				var t = d.transaction(stores, mode), out; t.oncomplete = function () { res(out); }; t.onerror = t.onabort = function () { rej(t.error || new Error("the browser stopped the write")); };
				fn(t, function (x) { out = x; });
			});
		});
	}
	function pieces(id) { return IDBKeyRange.bound("rec" + id + ".", "rec" + id + "/", false, true); }
	function pkey(id, n) { return "rec" + id + "." + ("0000" + n).slice(-5); }
	A.get = function (k) { return tx(["kv"], "readonly", function (t, set) { var g = t.objectStore("kv").get(k); g.onsuccess = function () { set(g.result); }; }); };
	A.setKv = function (k, v) { return tx(["kv"], "readwrite", function (t) { t.objectStore("kv").put(v, k); }); };
	A.all = function () { return A.get("recs").then(function (l) { return Array.isArray(l) ? l.filter(function (r) { return r && r.id; }) : []; }); };
	A.list = function () { return A.all().then(P.alive); };
	/* change the stored list; gives back the new list */
	A.apply = function (op) {
		return tx(["kv"], "readwrite", function (t, set) { var s = t.objectStore("kv"), g = s.get("recs"); g.onsuccess = function () { var l = P.apply(g.result, op); s.put(l, "recs"); set(l); }; }).then(function (l) { tell(); return l; });
	};
	/* the video, glued together from its pieces (still on disk) */
	A.blob = function (r) {
		return tx(["blobs"], "readonly", function (t, set) {
			var s = t.objectStore("blobs");
			if (r.parts) { var g = s.getAll(pieces(r.id)); g.onsuccess = function () { set(g.result); }; }
			else { var o = s.get("rec" + r.id); o.onsuccess = function () { set(o.result ? [o.result] : []); }; }
		}).then(function (a) {
			if (!a.length) throw new Error("The video of “" + r.name + "” is no longer in this browser.");
			return r.parts ? new Blob(a, { type: r.type || a[0].type }) : a[0];
		});
	};
	function wipe(ids) {
		return tx(["kv", "blobs"], "readwrite", function (t) {
			var s = t.objectStore("kv"), b = t.objectStore("blobs"), g = s.get("recs");
			g.onsuccess = function () { s.put(P.apply(g.result, { k: "drop", ids: ids }), "recs"); };
			ids.forEach(function (id) { b.delete("rec" + id); b.delete("rect" + id); b.delete(pieces(id)); });
		}).then(tell);
	}
	A.trash = function (ids) { return A.apply({ k: "trash", ids: ids, at: Date.now() }); };
	A.restore = function (ids) { return A.apply({ k: "restore", ids: ids }); };
	/* really remove deleted recordings: older than a day, or all of them now */
	A.empty = function (all) { return A.all().then(function (l) { var ids = l.filter(function (r) { return r.del && (all || Date.now() - r.del > DAY); }).map(function (r) { return r.id; }); return ids.length ? wipe(ids).then(function () { return ids.length; }) : 0; }); };
	A.thumb = function (id) { return tx(["blobs"], "readonly", function (t, set) { var g = t.objectStore("blobs").get("rect" + id); g.onsuccess = function () { set(g.result || null); }; }); };
	A.setThumb = function (id, b) { return tx(["blobs"], "readwrite", function (t) { t.objectStore("blobs").put(b, "rect" + id); }); };
	/* Brave tells every site "2 GB", whatever the real limit is (against tracking), so with 2 GB kept on mes.fm it looked full. null = not known */
	A.estimate = function () { if (navigator.brave) return Promise.resolve(null); return navigator.storage && navigator.storage.estimate ? navigator.storage.estimate().catch(function () { return null; }) : Promise.resolve(null); };
	/* ask the browser not to clear this site's storage by itself when the disk runs low */
	A.persist = function () { try { if (navigator.storage && navigator.storage.persist) return navigator.storage.persist().catch(function () { return false; }); } catch (e) { /* ignore */ } return Promise.resolve(false); };

	/* ---------- a take being recorded ---------- */
	function lockName(id) { return "mes-notes-take:" + id; }
	/* meta = {name, file, type, at, page, sec, book, pt}. keep false = memory only.
	 * push(data) as it arrives · note({sc, pz, ms}) after a mark · peek() -> Promise of the file so far · finish({ms, ...}) -> {rec, blob} · drop() = throw it away. onFail(e) once, when the disk refuses. */
	A.take = function (id, meta, keep, onFail) {
		var pend = [], bytes = 0, last = Date.now(), n = 0, size = 0, mem = [], failed = false, over = false, chain = Promise.resolve(), info = {}, free = null;
		if (keep && navigator.locks) navigator.locks.request(lockName(id), function () { return new Promise(function (r) { if (over) r(); else free = r; }); }).catch(function () { /* ignore */ });
		function release() { over = true; if (free) free(); }
		function journal() { return Object.assign({}, meta, info, { id: id, parts: n, size: size, beat: Date.now() }); }
		function store(part) {
			return tx(["kv", "blobs"], "readwrite", function (t) {
				t.objectStore("blobs").put(part, pkey(id, n)); n++; size += part.size; t.objectStore("kv").put(journal(), "rectake:" + id);
			}).catch(function (e) { n--; size -= part.size; throw e; });
		}
		function flush() {
			if (!pend.length) return chain; var part = new Blob(pend, { type: meta.type }); pend = []; bytes = 0; last = Date.now();
			if (!keep) { mem.push(part); return chain; }
			// after a refused write everything stays in memory, in order, until finish() tries again
			chain = chain.then(function () { if (failed) { mem.push(part); return; } return store(part).catch(function (e) { failed = true; mem.push(part); if (onFail) onFail(e); }); });
			return chain;
		}
		return {
			id: id,
			push: function (b) { if (over) return; pend.push(b); bytes += b.size; if (bytes > 8388608 || Date.now() - last > 4000) flush(); },
			set: function (x) { info = x; },   // how far it is, for the journal's next write
			note: function (x) { info = x; if (keep && !over) flush(); },
			bytes: function () { return size + mem.reduce(function (s, b) { return s + b.size; }, 0) + bytes; },
			failed: function () { return failed; },
			/* the file as far as it is written, while it goes on (rec-check/check.js) */
			peek: function () { flush(); return chain.then(function () { return n ? A.blob({ id: id, parts: n, name: meta.name, type: meta.type }) : null; }).then(function (b) { return new Blob((b ? [b] : []).concat(mem), { type: meta.type }); }); },
			finish: function (x) {
				info = x; flush();
				return chain.then(function () {
					if (!keep || !failed) return;
					var again = mem; mem = [];   // the disk refused earlier: maybe there is room now
					return again.reduce(function (p, part) { return p.then(function () { if (mem.length) { mem.push(part); return; } return store(part).catch(function () { mem.push(part); }); }); }, Promise.resolve());
				}).then(function () {
					var whole = keep && !mem.length, rec = Object.assign({}, meta, info, { id: id }); delete rec.beat;
					if (whole) {
						rec.parts = n; rec.size = size;
						return tx(["kv"], "readwrite", function (t) { var s = t.objectStore("kv"), g = s.get("recs"); g.onsuccess = function () { s.put(P.apply(g.result, { k: "add", rec: rec }), "recs"); s.delete("rectake:" + id); }; })
							.then(function () { release(); tell(); return A.blob(rec); }).then(function (b) { return { rec: rec, blob: b }; });
					}
					// memory only, or the disk is full: the pieces that were written stay as they are (recover() can still use them)
					return (n ? A.blob({ id: id, parts: n, name: meta.name, type: meta.type }) : Promise.resolve(null)).then(function (b) { var bl = new Blob((b ? [b] : []).concat(mem), { type: meta.type }); rec.size = bl.size; rec.mem = true; if (!n) release(); return { rec: rec, blob: bl }; });
				});
			},
			drop: function () { over = true; pend = []; mem = []; return chain.then(function () { release(); if (!keep) return; return tx(["kv", "blobs"], "readwrite", function (t) { t.objectStore("kv").delete("rectake:" + id); t.objectStore("blobs").delete(pieces(id)); }); }); }
		};
	};
	/* a whole video put into the store (a "this visit only" recording kept after all) */
	A.put = function (rec, blob) {
		rec = Object.assign({}, rec, { parts: 1, size: blob.size }); delete rec.mem;
		return tx(["kv", "blobs"], "readwrite", function (t) { var s = t.objectStore("kv"), g = s.get("recs"); t.objectStore("blobs").delete(pieces(rec.id)); t.objectStore("blobs").put(blob, pkey(rec.id, 0)); g.onsuccess = function () { s.put(P.apply(g.result, { k: "add", rec: rec }), "recs"); s.delete("rectake:" + rec.id); }; }).then(function () { tell(); return rec; });
	};
	/* takes cut short by a refresh, a crash or a closed tab become normal recordings; gives them back */
	A.recover = function () {
		return tx(["kv"], "readonly", function (t, set) { var g = t.objectStore("kv").getAll(IDBKeyRange.bound("rectake:", "rectake;")); g.onsuccess = function () { set(g.result); }; }).then(function (js) {
			return Promise.all(js.map(function (j) {
				function go() {
					return tx(["kv", "blobs"], "readwrite", function (t, set) {
						var s = t.objectStore("kv"), jg = s.get("rectake:" + j.id);
						jg.onsuccess = function () {
							var x = jg.result; if (!x) return;   // another tab was first
							var c = t.objectStore("blobs").count(pieces(x.id));
							c.onsuccess = function () {
								s.delete("rectake:" + x.id); if (!c.result) return;
								var r = Object.assign({}, x, { parts: c.result, name: x.name + " (recovered)", cut: true }); delete r.beat;
								var g = s.get("recs"); g.onsuccess = function () { s.put(P.apply(g.result, { k: "add", rec: r }), "recs"); set(r); };
							};
						};
					});
				}
				if (navigator.locks) return navigator.locks.request(lockName(j.id), { ifAvailable: true }, function (l) { return l ? go() : null; });
				return Date.now() - (j.beat || 0) > 60000 ? go() : null;
			}));
		}).then(function (rs) { rs = rs.filter(Boolean); if (rs.length) tell(); return rs; });
	};

	/* ---------- marks for the Video Editor: IndexedDB "mes-recinfo", under the video file's size in bytes ---------- */
	function idb2(mode, fn) {
		return new Promise(function (res, rej) {
			var o = indexedDB.open("mes-recinfo", 1); o.onupgradeneeded = function () { o.result.createObjectStore("r"); }; o.onerror = function () { rej(o.error); };
			o.onsuccess = function () { var d = o.result, out, t = d.transaction("r", mode); t.oncomplete = function () { d.close(); res(out); }; t.onerror = t.onabort = function () { d.close(); rej(t.error); }; fn(t.objectStore("r"), function (x) { out = x; }); };
		});
	}
	/* r without pz / sc (made before 2026-12-21) keeps what was stored for its size */
	A.saveInfo = function (size, r, src) {
		if (!size) return Promise.resolve();
		return idb2("readwrite", function (s) {
			var now = Date.now(), key = String(size), c = s.openCursor(), old = null;
			c.onsuccess = function () {
				var q = c.result;
				if (q) { if (q.key === key) old = q.value; else if (!q.value || now - q.value.at > 180 * DAY) q.delete(); q.continue(); return; }
				var i = P.info(Object.assign({ pz: old && old.pz }, r)); if (!i) return;
				s.put({ v: 2, at: now, src: src || "notes", pz: i.pz, sc: i.sc, s1: i.s1 }, key);
			};
		}).catch(function () { /* only a help */ });
	};
	/* throw away a take whose pieces are on disk but which never made the list (a full disk) */
	A.forget = function (id) { return tx(["kv", "blobs"], "readwrite", function (t) { t.objectStore("kv").delete("rectake:" + id); t.objectStore("blobs").delete(pieces(id)); }); };
	A.readInfo = function (size) { return idb2("readonly", function (s, set) { var g = s.get(String(size)); g.onsuccess = function () { set(g.result || null); }; }).catch(function () { return null; }); };
	/* the marks a video file carries (see P.markBox), or null; reads only its last bytes */
	function bytes(b) { return new Response(b).arrayBuffer().then(function (a) { return new Uint8Array(a); }); }
	A.readMarks = function (f) {
		if (!f || f.size < 64) return Promise.resolve(null);
		return bytes(f.slice(f.size - 8)).then(function (u) { var n = P.markLen(u); return n < 32 || n > 4194304 || n > f.size ? null : bytes(f.slice(f.size - n)).then(P.markRead); }).catch(function () { return null; });
	};
	/* the video with its sections in it, for a copy that leaves this browser (nothing is read, the box is only put behind it) */
	A.marked = function (b, r) { var x = P.markBox(r, b.size, P.ext(r)); return x ? new Blob([b, x], { type: b.type || r.type }) : b; };
	/* put them into a file that is on the disk already: true when done, false when the file is not that very video (its size tells) */
	A.markFile = function (h, r, size) {
		var x = P.markBox(r, size, P.ext(r)); if (!x) return Promise.resolve(false);
		if (window.MESDesk && h.deskPath) return MESDesk.call("append", h.deskPath, size, x);
		return h.getFile().then(function (f) {
			if (f.size !== size) return false;
			return h.createWritable({ keepExistingData: true }).then(function (w) { return w.write({ type: "write", position: size, data: x }).then(function () { return w.close(); }, function (e) { return w.abort().catch(function () { /* ignore */ }).then(function () { throw e; }); }); }).then(function () { return true; });
		});
	};
	/* open recordings in the Video Editor, in this order: only their ids travel, /video takes the videos from here one at a time.
	 * Call it inside the click. onBlocked(url) when the browser refuses the new tab. */
	A.openInVideo = function (list, onBlocked) {
		var url = "/video?notesrec=" + list.map(function (r) { return encodeURIComponent(r.id); }).join(","), w = null;
		try { w = window.open(url, "_blank"); } catch (e) { /* ignore */ }
		if (!w && onBlocked) onBlocked(url);
		return !!w;
	};
	return A;
})();
if (typeof window !== "undefined") window.MESNotesRecs = MESNotesRecs;
