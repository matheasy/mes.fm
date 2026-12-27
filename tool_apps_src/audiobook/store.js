/* MES Audiobook: what is kept in this browser (IndexedDB "mes-audiobook": books, tracks, blobs) and opening of files. window.ABStore / window.ABImport */
(function () {
	"use strict";
	var B = window.MESBook, dbp = null;
	function db() { return dbp = dbp || new Promise(function (res, rej) { var r = indexedDB.open("mes-audiobook", 1); r.onupgradeneeded = function () { ["books", "tracks", "blobs"].forEach(function (n) { r.result.createObjectStore(n); }); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { dbp = null; rej(r.error); }; }); }
	function tx(st, mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction(st, mode), q = fn(t.objectStore(st)); t.oncomplete = function () { res(q && q.result); }; t.onerror = t.onabort = function () { var e = t.error; rej(e && /quota/i.test(e.name) ? new Error("This browser has no room left for more audio. Delete a book or some recordings first.") : e); }; }); }); }
	var S = {
		put: function (st, k, v) { return tx(st, "readwrite", function (s) { return s.put(v, k); }); }, get: function (st, k) { return tx(st, "readonly", function (s) { return s.get(k); }); }, del: function (st, k) { return tx(st, "readwrite", function (s) { return s.delete(k); }); },
		all: function (st) { return tx(st, "readonly", function (s) { return s.getAll(); }); },
		keys: function (st, pre) { return tx(st, "readonly", function (s) { return s.getAllKeys(IDBKeyRange.bound(pre, pre + "￿")); }); },
		wipe: function (id) { return Promise.all(["tracks", "blobs"].map(function (st) { return tx(st, "readwrite", function (s) { return s.delete(IDBKeyRange.bound(id + "|", id + "|￿")); }); })).then(function () { return S.del("books", id); }); },
		tkey: function (id, c, v) { return id + "|" + c + "|" + v; }
	};
	window.ABStore = S;

	/* ---------- opening files ---------- */
	var JSZIP = "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js", MAMMOTH = "https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.13.0/mammoth.browser.min.js", PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js", PDFW = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js", libs = {};
	function lib(u) { return libs[u] = libs[u] || new Promise(function (res, rej) { var s = document.createElement("script"); s.src = u; s.onload = res; s.onerror = function () { delete libs[u]; rej(new Error("A part needed to open this file could not be loaded. Is there a connection?")); }; document.head.appendChild(s); }); }
	function htmlText(doc) {   // the blocks of a page, headings as "## "
		var out = [], BL = /^(P|DIV|LI|BLOCKQUOTE|PRE|TD|TH|DT|DD|FIGCAPTION|SECTION|ARTICLE|HEADER|FOOTER|ASIDE|UL|OL|TABLE|TR|TBODY|MAIN|BODY|H[1-6]|HR|FIGURE|DL)$/, cur = "", pre = "";
		function flush() { var t = cur.replace(/[ \t\n]+/g, " ").replace(/ ?\u0001 ?/g, "\n").trim(); if (t) out.push(pre + (pre ? t.replace(/\n/g, " ") : t)); cur = ""; }
		(function walk(n) { for (var c = n.firstChild; c; c = c.nextSibling) { if (c.nodeType === 3) { cur += c.nodeValue; continue; } if (c.nodeType !== 1) continue; var t = c.tagName.toUpperCase(); if (/^(SCRIPT|STYLE|NAV|SVG|NOSCRIPT|TEMPLATE|HEAD|SUP|RT|RP)$/.test(t)) { if (t === "SUP" && !/^[\s\d*\[\]†]+$/.test(c.textContent)) walk(c); continue; } if (t === "BR") { cur += "\u0001"; continue; } if (BL.test(t)) { flush(); var o = pre; if (/^H[1-3]$/.test(t)) pre = "## "; walk(c); flush(); pre = o; } else walk(c); } })(doc.body || doc.documentElement);
		flush(); return out.join("\n\n");
	}
	function html(s, type) { return new DOMParser().parseFromString(s, type || "text/html"); }
	function decode(u8) { var e = u8[0] === 0xff && u8[1] === 0xfe ? "utf-16le" : u8[0] === 0xfe && u8[1] === 0xff ? "utf-16be" : "utf-8"; try { return new TextDecoder(e, { fatal: true }).decode(u8); } catch (x) { return new TextDecoder("windows-1252").decode(u8); } }
	function dirOf(p) { return p.replace(/[^/]*$/, ""); }
	function rel(base, h) { var a = (base + decodeURIComponent(h.split("#")[0])).split("/"), o = []; a.forEach(function (x) { if (x === "..") o.pop(); else if (x && x !== ".") o.push(x); }); return o.join("/"); }
	function tags(d, n) { return Array.prototype.slice.call(d.getElementsByTagNameNS("*", n)); }
	function epub(buf, say) {
		var z, opf, base, items = {}, names = {};
		return lib(JSZIP).then(function () { return window.JSZip.loadAsync(buf); }).then(function (x) {
			z = x; if (z.file("META-INF/rights.xml") || z.file("META-INF/sinf.xml") || z.file("META-INF/license.lcpl")) throw new Error(B.LOCKED); return z.file("META-INF/container.xml").async("string");
		}).then(function (s) { var p = tags(html(s, "text/xml"), "rootfile")[0].getAttribute("full-path"); base = dirOf(p); return z.file(p).async("string"); }).then(function (s) {
			opf = html(s, "text/xml"); tags(opf, "item").forEach(function (i) { items[i.getAttribute("id")] = { href: rel(base, i.getAttribute("href")), type: i.getAttribute("media-type"), prop: i.getAttribute("properties") || "" }; });
			var nav = Object.keys(items).map(function (k) { return items[k]; }).filter(function (i) { return /\bnav\b/.test(i.prop) || i.type === "application/x-dtbncx+xml"; }).sort(function (a) { return /nav/.test(a.prop) ? -1 : 1; })[0];
			return nav && z.file(nav.href) ? z.file(nav.href).async("string").then(function (t) { var d = html(t, nav.type === "application/x-dtbncx+xml" ? "text/xml" : "text/html"), b = dirOf(nav.href); if (/ncx/.test(nav.type)) tags(d, "navPoint").forEach(function (n) { var c = tags(n, "content")[0], l = tags(n, "text")[0]; if (c && l) { var h = rel(b, c.getAttribute("src")); names[h] = names[h] || l.textContent.trim(); } }); else Array.prototype.forEach.call(d.querySelectorAll("nav a[href]"), function (a) { var h = rel(b, a.getAttribute("href")); names[h] = names[h] || a.textContent.trim(); }); }) : null;
		}).then(function () {
			var sp = tags(opf, "itemref").map(function (r) { return items[r.getAttribute("idref")]; }).filter(function (i) { return i && z.file(i.href) && !/\bnav\b/.test(i.prop); }), out = [], p = Promise.resolve();
			sp.forEach(function (i, k) { p = p.then(function () { return z.file(i.href).async("string"); }).then(function (s) { say("Reading the book… " + Math.round((k + 1) / sp.length * 100) + "%"); var t = htmlText(html(s, /xhtml/.test(i.type) && !/<!doctype html>/i.test(s) ? "application/xhtml+xml" : "text/html")); if (/parsererror/.test(t.slice(0, 200)) || !t) t = htmlText(html(s)); t = t.trim(); if (t) out.push({ name: names[i.href] || "", t: t }); }); });
			return p.then(function () { return out; });
		}).then(function (parts) {
			var ch = [], meta = function (n) { var x = tags(opf, n)[0]; return x ? x.textContent.trim() : ""; };
			parts.forEach(function (q) {
				var heads = (q.t.match(/^## .+/gm) || []).length;
				if (heads > 1 && (!q.name || q.t.length > 60000)) { var r = B.chapters(q.t); if (r.chapters.length > 1) { ch = ch.concat(r.chapters); return; } }
				var m = /^## (.+)/.exec(q.t), tt = q.name || (m && m[1]) || "", b = B.clean(q.t.replace(/^## (.+)\n*/, function (a, h) { return tt && B.nice(h).toLowerCase() === B.nice(tt).toLowerCase() || !q.name ? "" : h + "\n\n"; }).replace(/^## /gm, ""));
				if (!tt && ch.length && b.length < 600) { ch[ch.length - 1].text += "\n\n" + b; return; } if (/^(table of )?contents$/i.test(tt) || (/gutenberg/i.test(b.slice(0, 300)) && b.length < 25000 && /license|ebook/i.test(b.slice(0, 600)))) return; if (b) ch.push({ title: B.nice(tt || "Part " + (ch.length + 1)), text: b });
			});
			var cov = Object.keys(items).map(function (k) { return [k, items[k]]; }).filter(function (i) { return /^image\//.test(i[1].type) && (/cover-image/.test(i[1].prop) || /cover/i.test(i[0]) || /cover/i.test(i[1].href)); })[0], bk = { title: meta("title"), author: meta("creator"), chapters: ch, lang: meta("language").slice(0, 2).toLowerCase() };
			return cov && z.file(cov[1].href) ? z.file(cov[1].href).async("blob").then(function (b) { return small(b).then(function (c) { bk.cover = c; return bk; }, function () { return bk; }); }) : bk;
		});
	}
	function small(blob) { return createImageBitmap(blob).then(function (i) { var k = Math.min(1, 320 / i.width), c = document.createElement("canvas"); c.width = i.width * k; c.height = i.height * k; c.getContext("2d").drawImage(i, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", 0.8); }); }
	function pdf(buf, say) {
		return lib(PDFJS).then(function () { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFW; return window.pdfjsLib.getDocument({ data: buf }).promise; }).then(function (d) {
			var pages = [], p = Promise.resolve(), i;
			function one(n) { return d.getPage(n).then(function (pg) { var H = pg.view[3]; return pg.getTextContent().then(function (tc) { var L = [], cur = null; tc.items.forEach(function (it) { if (!it.str) return; var x = it.transform[4], y = H - it.transform[5], h = Math.abs(it.transform[3]) || it.height || 10; if (cur && Math.abs(cur.y - y) < h * 0.5 && x >= cur.x - 2) { cur.t += (x - (cur.x + cur.w) > h * 0.18 && !/\s$/.test(cur.t) ? " " : "") + it.str; cur.w = x + it.width - cur.x; cur.h = Math.max(cur.h, h); } else { cur = { t: it.str, x: x, y: y, w: it.width, h: h }; L.push(cur); } }); pages.push(L); say("Reading page " + n + " of " + d.numPages + "…"); }); }); }
			for (i = 1; i <= d.numPages; i++) p = p.then(one.bind(null, i));
			return Promise.all([p, d.getMetadata().catch(function () { return {}; })]).then(function (r) { var t = B.pdfText(pages), inf = (r[1] && r[1].info) || {}; if (t.replace(/\s/g, "").length < d.numPages * 8) throw new Error("This PDF holds only pictures of pages, no text. Turn the pages into text first with mes.fm/image-to-text."); var b = B.chapters(t); if (inf.Title && !/untitled|microsoft word|\.(docx?|indd|pdf)$/i.test(inf.Title)) b.title = b.title || inf.Title; b.author = b.author || inf.Author || ""; return b; });
		}, function (e) { throw new Error(/password/i.test((e && e.name) || "") ? "This PDF has a password. Unlock it first with mes.fm/pdf." : (e && e.message) || "This PDF could not be opened."); });
	}
	var AUD = /\.(mp3|m4a|m4b|mp4|aac|ogg|oga|opus|wav|flac|webm)$/i;
	function base(n) { return String(n || "").replace(/\.[a-z0-9]{1,5}$/i, "").replace(/_+/g, " ").trim(); }
	function text(file, say) {
		var n = file.name || "text.txt";
		if (B.lockedName(n)) return Promise.reject(new Error(B.LOCKED));
		if (/\.(doc|mobi|pages|lit)$/i.test(n)) return Promise.reject(new Error("This kind of file can't be opened here. Save it as EPUB, PDF, DOCX or plain text first."));
		return file.arrayBuffer().then(function (buf) {
			var u = new Uint8Array(buf), kind = /\.epub$/i.test(n) ? "epub" : u[0] === 0x25 && u[1] === 0x50 ? "pdf" : u[0] === 0x50 && u[1] === 0x4b ? (/\.docx$/i.test(n) ? "docx" : "epub") : "text";
			if (kind === "epub") return epub(buf, say); if (kind === "pdf") return pdf(buf, say);
			if (kind === "docx") return lib(MAMMOTH).then(function () { return window.mammoth.convertToHtml({ arrayBuffer: buf }, { convertImage: window.mammoth.images.imgElement(function () { return Promise.resolve({ src: "" }); }) }); }).then(function (r) { return B.chapters(htmlText(html(r.value))); });
			var t = decode(u); if ((t.slice(0, 5000).match(/[\u0000-\u0008]/g) || []).length > 5) throw new Error("This file has no text that can be read."); if (/\.x?html?$/i.test(n) || /^\s*<(!doctype html|html)/i.test(t)) { var d = html(t), b = B.chapters(htmlText(d)); b.title = b.title || d.title; return b; }
			if (/\.rtf$/i.test(n) || /^\{\\rtf/.test(t)) throw new Error("Open this RTF file in mes.fm/text first, then use its Audiobook button.");
			return B.chapters(/^#{1,3} /m.test(t) ? t : B.unwrap(B.stripGutenberg(t)));
		}).then(function (b) { if (!b.chapters.length) throw new Error("There is no text in this file."); b.kind = "text"; b.title = b.title || base(n); b.lang = b.lang || B.lang(b.chapters[Math.min(1, b.chapters.length - 1)].text); return b; });
	}
	function dur(blob) { return new Promise(function (res) { var a = new Audio(), u = URL.createObjectURL(blob); function end(v) { URL.revokeObjectURL(u); a.removeAttribute("src"); res(v); } a.preload = "metadata"; a.onloadedmetadata = function () { end(isFinite(a.duration) ? a.duration : 0); }; a.onerror = function () { end(-1); }; setTimeout(function () { end(0); }, 15000); a.src = u; }); }
	/* own audio files -> one audio book; every file is a chapter, or the chapters written inside one long file are used */
	function audio(files, say) {
		files = files.slice().sort(function (a, b) { return B.natural(a.name, b.name); }); var bad = files.filter(function (f) { return B.lockedName(f.name); }); if (bad.length) return Promise.reject(new Error(B.LOCKED));
		var bk = { kind: "audio", title: "", author: "", chapters: [], blobs: [] }, p = Promise.resolve();
		files.forEach(function (f, i) {
			p = p.then(function () { say("Reading " + f.name + "…"); return moov(f); }).then(function (m) {
				if (m.locked) throw new Error(B.LOCKED);
				return dur(f).then(function (d) {
					if (d < 0) throw new Error("“" + f.name + "” can't be played by this browser. MP3 and M4A always work: change it with mes.fm/convert-audio.");
					d = d || m.dur || 0; bk.title = bk.title || m.album || (files.length === 1 && m.title) || ""; bk.author = bk.author || m.artist || ""; bk.blobs.push(f);
					var ch = (m.chapters || []).filter(function (c) { return !d || c.from < d - 0.5; });
					if (ch.length > 1) ch.forEach(function (c, k) { var to = ch[k + 1] ? ch[k + 1].from : d; bk.chapters.push({ title: B.nice(c.title || "Chapter " + (k + 1)), dur: to - c.from, file: i, from: c.from, to: to }); });
					else bk.chapters.push({ title: (files.length > 1 && m.title) || base(f.name), dur: d, file: i, from: 0, to: d });
				});
			});
		});
		return p.then(function () { bk.title = bk.title || base(files[0].name).replace(/[\s\-_]*(ch(apter)?|part|track)?[\s\-_]*\d+$/i, "") || "Audiobook"; return bk; });
	}
	function moov(f) {   // the part of the file with names and chapters: ID3 at the start of an MP3, "moov" anywhere in an MP4
		return f.slice(0, 16).arrayBuffer().then(function (a) {
			var h = new Uint8Array(a), dv = new DataView(a); if (h[0] === 0x49 && h[1] === 0x44 && h[2] === 0x33) { var n = 10 + ((h[6] << 21) | (h[7] << 14) | (h[8] << 7) | h[9]); return f.slice(0, Math.min(n, 20e6)).arrayBuffer().then(function (x) { return B.id3(new Uint8Array(x)); }); }
			if (a.byteLength < 16 || String.fromCharCode(h[4], h[5], h[6], h[7]) !== "ftyp") return {};
			return (function next(o, k) { if (o + 16 > f.size || k > 60) return {}; return f.slice(o, o + 16).arrayBuffer().then(function (x) { var d = new DataView(x), s = d.getUint32(0), t = String.fromCharCode(d.getUint8(4), d.getUint8(5), d.getUint8(6), d.getUint8(7)); if (s === 1) s = d.getUint32(8) * 4294967296 + d.getUint32(12); if (s < 8) return {}; if (t === "moov") return f.slice(o, o + Math.min(s, 60e6)).arrayBuffer().then(function (y) { return B.mp4(new Uint8Array(y)); }); return next(o + s, k + 1); }); })(dv.getUint32(0), 0);
		});
	}
	/* free audiobooks read by volunteers (LibriVox), kept at the Internet Archive */
	var IA = "https://archive.org/";
	function search(q) {
		q = q.replace(/[^\wÀ-ỹ' -]/g, " ").trim(); var u = IA + "advancedsearch.php?q=" + encodeURIComponent("collection:librivoxaudio" + (q ? " AND (title:(" + q + ") OR creator:(" + q + "))" : "")) + ["identifier", "title", "creator", "runtime"].map(function (f) { return "&fl%5B%5D=" + f; }).join("") + "&sort%5B%5D=downloads+desc&rows=24&output=json";
		return fetch(u, { credentials: "omit", referrerPolicy: "no-referrer" }).then(function (r) { if (!r.ok) throw new Error("The Internet Archive did not answer (" + r.status + ")."); return r.json(); }).then(function (j) { return j.response.docs; });
	}
	function librivox(d) {
		return fetch(IA + "metadata/" + encodeURIComponent(d.identifier), { credentials: "omit", referrerPolicy: "no-referrer" }).then(function (r) { return r.json(); }).then(function (j) {
			var secs = function (x) { x = String(x || ""); return /:/.test(x) ? x.split(":").reduce(function (a, b) { return a * 60 + +b; }, 0) : +x || 0; }, m = (j.files || []).filter(function (f) { return /\.mp3$/i.test(f.name); }), q = m.filter(function (f) { return /64kb/i.test(f.name) || /64kbps/i.test(f.format); }); if (!q.length) q = m.filter(function (f) { return /128/.test(f.format); }); if (!q.length) q = m;
			q.sort(function (a, b) { return B.natural(a.name, b.name); }); if (!q.length) throw new Error("No sound files were found for this book.");
			return { kind: "audio", id: "lv-" + d.identifier, title: String(d.title).replace(/ \(version \d+.*\)$/i, ""), author: [].concat(d.creator || "").join(", "), from: "LibriVox", page: IA + "details/" + d.identifier, cover: IA + "services/img/" + d.identifier, chapters: q.map(function (f, i) { return { title: String(f.title || "Part " + (i + 1)).replace(/^\d+ - /, ""), dur: secs(f.length), src: IA + "download/" + d.identifier + "/" + encodeURIComponent(f.name), from: 0, to: 0 }; }) };
		});
	}
	window.ABImport = { lib: lib, JSZIP: JSZIP, text: text, audio: audio, isAudio: function (f) { return AUD.test(f.name || "") || /^audio\//.test(f.type || "") || /\.(aax|aaxc|aa)$/i.test(f.name || ""); }, search: search, librivox: librivox, htmlText: htmlText };
})();
