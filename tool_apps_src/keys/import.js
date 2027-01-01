/* MES Keys: reading keys out of files, pictures and the camera (window.KVIn). Everything runs in this browser with libraries served from
   mes.fm itself (/keys/js/vendor/): pdf.js, jsQR, Tesseract. Nothing is uploaded. */
(function () {
	"use strict";
	var V = window.KV_VENDOR || "/keys/js/vendor/", I = {}, S = window.MESVault, got = {};
	function load(name, test) {
		if (test()) return Promise.resolve();
		if (!got[name]) got[name] = new Promise(function (res, rej) { var s = document.createElement("script"); s.src = /^\//.test(name) ? name : V + name; s.onload = function () { res(); }; s.onerror = function () { delete got[name]; rej(new Error("A part of the page did not load. Check the connection and try again.")); }; document.head.appendChild(s); });
		return got[name];
	}
	I.load = load;
	I.qrLib = function () { return load("qrcode.js", function () { return !!window.qrcode; }); };
	/* text -> SVG of a QR code */
	I.qrSvg = function (t, level) {
		var q = window.qrcode(0, level || "M"), up = /^[0-9A-Z $%*+\-./:]+$/.test(t), n, d = "", y, x;
		if (up) q.addData(t, "Alphanumeric"); else q.addData(unescape(encodeURIComponent(t)), "Byte"); q.make(); n = q.getModuleCount();
		for (y = 0; y < n; y++) for (x = 0; x < n; x++) if (q.isDark(y, x)) { var w = 1; while (x + w < n && q.isDark(y, x + w)) w++; d += "M" + (x + 4) + " " + (y + 4) + "h" + w + "v1h-" + w + "z"; x += w - 1; }
		return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + (n + 8) + " " + (n + 8) + '" shape-rendering="crispEdges" role="img" aria-label="QR code"><path fill="#fff" d="M0 0h' + (n + 8) + "v" + (n + 8) + 'H0z"/><path fill="#000" d="' + d + '"/></svg>';
	};

	/* ---------- pictures ---------- */
	I.canvas = function (w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
	I.toCanvas = function (blob, max) {
		return createImageBitmap(blob, { imageOrientation: "from-image" }).catch(function () { throw new Error("This browser can't open that picture. If it is an iPhone HEIC photo, open the page in Safari, or save the photo as JPG first."); }).then(function (b) {
			var k = Math.min(1, (max || 4000) / Math.max(b.width, b.height)), c = I.canvas(Math.max(1, Math.round(b.width * k)), Math.max(1, Math.round(b.height * k)));
			var g = c.getContext("2d", { willReadFrequently: true }); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = "high"; g.drawImage(b, 0, 0, c.width, c.height); if (b.close) b.close(); return c;
		});
	};
	function decode(c, fast) { var g = c.getContext("2d", { willReadFrequently: true }), d = g.getImageData(0, 0, c.width, c.height); return window.jsQR(d.data, c.width, c.height, { inversionAttempts: fast ? "dontInvert" : "attemptBoth" }); }
	I.qrQuick = function (c) { var r = decode(c, true); return r && r.data ? r.data : null; };
	/* every QR code in a picture. jsQR finds one code at a time and gets confused by a sheet full of them, so: the whole picture, then
	   smaller and smaller overlapping windows; a code that was read is painted over. */
	I.qrAll = function (src) {
		return load("jsqr.js", function () { return !!window.jsQR; }).then(function () {
			var out = [], seen = {}, boxes = [], W = src.width, H = src.height, base = I.canvas(W, H), bg = base.getContext("2d", { willReadFrequently: true }); bg.drawImage(src, 0, 0);
			function look(x, y, w, h) {
				for (var turn = 0; turn < 8; turn++) {
					var k = Math.min(1, 1100 / Math.max(w, h)), c = I.canvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))), g = c.getContext("2d", { willReadFrequently: true }); g.imageSmoothingQuality = "high"; g.drawImage(base, x, y, w, h, 0, 0, c.width, c.height);
					var r = decode(c); if (!r || !r.data) return;
					if (!seen[r.data]) { seen[r.data] = 1; out.push(r.data); }
					var q = r.location; bg.fillStyle = "#fff"; bg.beginPath(); [q.topLeftCorner, q.topRightCorner, q.bottomRightCorner, q.bottomLeftCorner].forEach(function (p, i) { bg[i ? "lineTo" : "moveTo"](x + p.x / k, y + p.y / k); }); bg.closePath(); bg.fill();
					boxes.push([x + (q.topLeftCorner.x + q.bottomRightCorner.x) / 2 / k, y + (q.topLeftCorner.y + q.bottomRightCorner.y) / 2 / k, Math.hypot(q.topRightCorner.x - q.topLeftCorner.x, q.topRightCorner.y - q.topLeftCorner.y) / k]);
				}
			}
			var wins = [[0, 0, W, H]], short = Math.min(W, H);
			[0.62, 0.45].forEach(function (f) { var s = Math.round(short * f); if (s < 220) return; for (var y = 0; ; y += s / 2) { if (y + s > H) y = H - s; for (var x = 0; ; x += s / 2) { if (x + s > W) x = W - s; wins.push([x, y, s, s]); if (x + s >= W - 1) break; } if (y + s >= H - 1) break; } });
			function run(until) { var i = 0; return new Promise(function (res) { (function step() { var t = Date.now(); while (i < wins.length && Date.now() - t < 60 && !until(i)) { look.apply(null, wins[i]); i++; } if (i < wins.length && !until(i)) setTimeout(step, 0); else res(out); })(); }); }
			function native() { if (!window.BarcodeDetector) return Promise.resolve(); return new window.BarcodeDetector({ formats: ["qr_code"] }).detect(base).then(function (l) { l.forEach(function (r) { if (!r.rawValue || !S.readCode(r.rawValue) || seen[r.rawValue]) return; seen[r.rawValue] = 1; out.push(r.rawValue); var p = r.cornerPoints; bg.fillStyle = "#fff"; bg.beginPath(); p.forEach(function (q, i) { bg[i ? "lineTo" : "moveTo"](q.x, q.y); }); bg.closePath(); bg.fill(); boxes.push([(p[0].x + p[2].x) / 2, (p[0].y + p[2].y) / 2, Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y)]); }); }).catch(function () { }); }   // the browser's own reader, where there is one
			function whole() { var c = out.length && S.readCode(out[0]); return c && Object.keys(out.reduce(function (o, t) { var x = S.readCode(t); if (x && x.set === c.set) o[x.i] = 1; return o; }, {})).length >= c.n; }
			return (I.noNative ? Promise.resolve() : native()).then(function () { return run(function (i) { return i > 1 && out.length && !S.readCode(out[0]) || i % 8 === 0 && whole(); }); }).then(function () {
				// a paper backup with codes still missing: now the size of a code is known, so look with windows that fit exactly one, where none was read yet
				if (!boxes.length || !S.readCode(out[0]) || whole()) return out;
				var z = boxes.map(function (b) { return b[2]; }).sort(function (a, b) { return a - b; })[boxes.length >> 1], end = Date.now() + 6000; wins = [];
				[1.3, 1.6].forEach(function (f) { var w = z * f, st = z * 0.33; for (var y = -z * 0.1; y + z * 0.9 < H; y += st) for (var x = -z * 0.1; x + z * 0.9 < W; x += st) if (!boxes.some(function (b) { return Math.abs(b[0] - x - w / 2) < z * 0.55 && Math.abs(b[1] - y - w / 2) < z * 0.55; })) wins.push([x, y, w, w]); });
				return run(function (i) { return Date.now() > end || i % 8 === 0 && whole(); });
			});
		});
	};
	var worker = null, onOcr = null;
	I.ocrWorker = function (say) {
		onOcr = say;
		return load("tesseract.min.js", function () { return !!window.Tesseract; }).then(function () {
			if (!worker) worker = window.Tesseract.createWorker("eng", 1, { workerPath: V + "worker.min.js", corePath: V + "tesseract-core-simd-lstm.wasm.js", langPath: V.replace(/\/$/, ""), workerBlobURL: false, gzip: true, logger: function (m) { if (onOcr && m.status === "recognizing text") onOcr(m.progress); }, errorHandler: function () { } });
			return worker;
		}).catch(ocrFail);
	};
	function ocrFail(e) { worker = null; throw new Error("Reading the picture did not work" + (e && e.message ? ": " + e.message : ".") + " The first time needs a connection (about 7 MB)."); }
	I.ocr = function (canvas, say) {
		return I.ocrWorker(say).then(function (w) {
			var k = Math.max(canvas.width, canvas.height) < 1400 ? 2 : 1, c = canvas; if (k > 1) { c = I.canvas(canvas.width * k, canvas.height * k); var g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(canvas, 0, 0, c.width, c.height); }
			return w.setParameters({ tessedit_char_whitelist: "", tessedit_pageseg_mode: "3" }).then(function () { return w.recognize(c, {}, { text: true, blocks: true }); }).then(function (r) { return keyLines(w, c, r.data, say).then(function (t) { return t; }); });
		}).catch(function (e) { if (/^Reading the picture/.test(e && e.message)) throw e; ocrFail(e); });
	};
	/* a password in a picture: every sign is possible and there is no checksum, so it is read at two sizes, and every different reading is given
	   back for the person to compare. Not through keyLines: that knows only the letters of a key (no dash, no 0). -> [text, ...] */
	I.ocrPass = function (canvas, say) {
		function prep(k) {
			var c = I.canvas(Math.max(1, Math.round(canvas.width * k)), Math.max(1, Math.round(canvas.height * k))), g = c.getContext("2d", { willReadFrequently: true }); g.imageSmoothingQuality = "high"; g.drawImage(canvas, 0, 0, c.width, c.height);
			var d = g.getImageData(0, 0, c.width, c.height), b = d.data, sum = 0, i, y; for (i = 0; i < b.length; i += 4) { y = b[i] * 0.3 + b[i + 1] * 0.59 + b[i + 2] * 0.11; b[i] = b[i + 1] = b[i + 2] = y; sum += y; }
			if (sum / (b.length / 4) < 115) for (i = 0; i < b.length; i += 4) b[i] = b[i + 1] = b[i + 2] = 255 - b[i];      // light letters on a dark sheet
			g.putImageData(d, 0, 0); return c;
		}
		return I.ocrWorker(say).then(function (w) {
			var base = Math.max(0.4, Math.min(3, 1500 / canvas.width)), seen = [];
			return w.setParameters({ tessedit_char_whitelist: "", tessedit_pageseg_mode: "6" }).then(function () {
				return [base, base * 0.66].reduce(function (p, k) { return p.then(function () { var c = prep(k); return w.recognize(c).then(function (r) { c.width = c.height = 1; I.passLines(r.data.text).forEach(function (t) { if (seen.indexOf(t) < 0) seen.push(t); }); }); }); }, Promise.resolve());
			}).then(function () { return seen.slice(0, 8); });
		});
	};
	/* the lines of a reading that can be a password; "Helper: abc" also gives "abc" */
	I.passLines = function (text) {
		var out = []; function add(t) { t = t.replace(/[\u2010-\u2015]/g, "-").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/^[\s|[\]]+|[\s|]+$/g, ""); if (t.length > 3 && /[a-z0-9]{2}/i.test(t) && out.indexOf(t) < 0) out.push(t); }
		String(text || "").split(/\n+/).forEach(function (l) { var m = /^[^:]{2,30}:\s+(\S.*)$/.exec(l.trim()); if (m) add(m[1]); add(l); }); return out;
	};
	/* lines with one very long word are probably keys: each is read again alone, at several sizes, with only the letters a key can have, and the
	   readings are put together (MESVault.fuse). A line that comes out right replaces the first reading in the text. */
	function keyLines(w, c, data, say) {
		var lines = []; (data.blocks || []).forEach(function (b) { b.paragraphs.forEach(function (p) { p.lines.forEach(function (l) { lines.push(l); }); }); }); if (!lines.length) return Promise.resolve(data.text || "");
		var out = [], i = 0, white = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
		return w.setParameters({ tessedit_char_whitelist: white, tessedit_pageseg_mode: "7" }).then(function next() {
			if (i >= lines.length) return out.join("\n");
			var l = lines[i++], t = l.text.replace(/\s+$/, ""), bare = t.replace(/\s/g, "");
			// the key may stand behind a label on the same line ("Memo: 5J..."): cut from the first long word on
			var ws = l.words || [], a = -1; ws.some(function (x, n) { var rest = ws.slice(n).map(function (y) { return y.text; }).join("").replace(/[^A-Za-z0-9]/g, ""); if (/^([Pp]?[5Ss][HJKhjk]|[KL]|[xyz]prv)/.test(x.text) && rest.length >= 45) { a = n; return true; } return false; });
			if (a < 0 || bare.length < 45) { out.push(t); return next(); }
			if (say) say(i / lines.length);
			var x0 = ws[a].bbox.x0, y0 = Math.min.apply(null, ws.slice(a).map(function (x) { return x.bbox.y0; })), x1 = l.bbox.x1, y1 = Math.max.apply(null, ws.slice(a).map(function (x) { return x.bbox.y1; })), h = y1 - y0, reads = [ws.slice(a).map(function (x) { return x.text; }).join("")], sizes = [[34, 0], [48, 0], [64, 0], [48, 1], [80, 0], [40, 1], [28, 0]], n = 0;
			return (function again() {
				if (n >= sizes.length) return Promise.resolve(null); var z = sizes[n++], m = h * 0.45, k = z[0] / h, cc = I.canvas(Math.round((x1 - x0 + 2 * m) * k) + 20, Math.round((h + 2 * m) * k) + 20), g = cc.getContext("2d", { willReadFrequently: true });
				g.fillStyle = "#fff"; g.fillRect(0, 0, cc.width, cc.height); g.imageSmoothingQuality = "high"; if (z[1]) g.filter = "grayscale(1) contrast(1.8)"; g.drawImage(c, x0 - m, y0 - m, x1 - x0 + 2 * m, h + 2 * m, 10, 10, (x1 - x0 + 2 * m) * k, (h + 2 * m) * k);
				return w.recognize(cc).then(function (r) { reads.push(r.data.text); var f = n < 3 ? null : S.fuse(reads, 500); return f || again(); });
			})().then(function (f) { if (window.KVReads) window.KVReads.push(reads); if (!f) f = S.fuse(reads, 3000); out.push(f ? ws.slice(0, a).map(function (x) { return x.text; }).join(" ") + " " + f.secret : t); return next(); });
		});
	}
	/* the reader keeps the last picture in its memory: thrown away when the vault locks */
	I.forget = function () { if (worker) { var w = worker; worker = null; Promise.resolve(w).then(function (x) { x.terminate(); }).catch(function () { }); } };

	/* ---------- PDFs ---------- */
	/* -> {pages, text, codes, needsOcr} ; o = {pass() -> Promise<password | null>, say(text)} */
	I.pdf = function (bytes, o) {
		o = o || {};
		return I.openPdf(bytes, o).then(function (doc) {
			var out = { pages: doc.numPages, text: "", codes: [], pics: [], spots: [] }, n = Math.min(doc.numPages, 40), i = 1;
			function page() {
				if (i > n) return Promise.resolve(out);
				if (o.say) o.say("Reading page " + i + " of " + n + "…");
				return doc.getPage(i).then(function (p) {
					return p.getTextContent().then(function (t) {
						var lastY = null, s = "", pw = p.getViewport({ scale: 1 }).width, no = i; t.items.forEach(function (it) { if (it.str && it.str.trim().length > 13) out.spots.push({ p: no, x: it.transform[4], y: it.transform[5], s: it.str, w: pw, sw: it.width || 0 }); }); t.items.forEach(function (it) { if (it.str == null) return; var y = it.transform[5]; if (lastY !== null && Math.abs(y - lastY) > 2) s += "\n"; else if (s && it.hasEOL) s += "\n"; s += it.str; lastY = y; }); out.text += s + "\n\n";
						return I.pdfPage(p, 1800).then(function (c) { return I.qrAll(c).then(function (q) { q.forEach(function (x) { if (out.codes.indexOf(x) < 0) out.codes.push(x); }); if (s.replace(/\s/g, "").length < 25 && out.pics.length < 10) out.pics.push(c); }); });
					});
				}).then(function () { i++; return page(); });
			}
			return page().then(function (r) { doc.destroy(); return r; });
		});
	};
	I.openPdf = function (bytes, o) {
		return load("pdf.min.js", function () { return !!window.pdfjsLib; }).then(function () {
			window.pdfjsLib.GlobalWorkerOptions.workerSrc = V + "pdf.worker.min.js";
			var task = window.pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false, enableXfa: false, disableFontFace: false });
			task.onPassword = function (set, why) { Promise.resolve(o && o.pass ? o.pass(why === 2) : null).then(function (p) { if (p == null) task.destroy(); else set(p); }); };
			return task.promise;
		}).catch(function (e) { throw new Error(/Password|destroyed/i.test(e && (e.name + e.message)) ? "This PDF has a password, so it was not read." : /did not load/.test(e && e.message) ? e.message : "This PDF could not be read. You can still keep it as a file."); });
	};
	I.pdfPage = function (p, px) { var v = p.getViewport({ scale: 1 }), v2 = p.getViewport({ scale: Math.min(4, px / Math.max(v.width, v.height)) }), c = I.canvas(Math.round(v2.width), Math.round(v2.height)), g = c.getContext("2d", { willReadFrequently: true }); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); return p.render({ canvasContext: g, viewport: v2 }).promise.then(function () { return c; }); };

	I.isPdf = function (f, b) { return /\.pdf$/i.test(f.name || "") || (b && b[0] === 37 && b[1] === 80 && b[2] === 68 && b[3] === 70); };
	I.isPic = function (f) { return /^image\/(?!svg)/.test(f.type || "") || /\.(png|jpe?g|webp|gif|bmp|heic|heif|avif)$/i.test(f.name || ""); };
	/* text of a small text-like file, or null */
	I.asText = function (b) { if (b.length > 400000) return null; var i; for (i = 0; i < b.length; i++) if (b[i] < 9 || (b[i] > 13 && b[i] < 32)) return null; try { return S.text(b); } catch (e) { return null; } };
	/* the maths for public keys: window.KVEcc. Not there (no connection the first time)? Then the keys are kept without them. */
	I.eccLib = function () { return load("ecc.js", function () { return !!window.KVEcc; }).catch(function () { }); };
	/* raw deflate, as in .docx and .xlsx files; stops at max bytes */
	function inflate(d, max) {
		if (!window.DecompressionStream) return Promise.reject(new Error("This browser is too old to look inside Word and Excel files."));
		var r = new Blob([d]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(), parts = [], n = 0;
		return (function next() { return r.read().then(function (x) { if (x.done) { var out = new Uint8Array(n), at = 0; parts.forEach(function (p) { out.set(p, at); at += p.length; }); return out; } n += x.value.length; if (n > max) { r.cancel(); throw new Error("This file is too big to look inside."); } parts.push(x.value); return next(); }); })();
	}
	/* text of a Word or Excel file, a table (.csv, .tsv) or a text file -> Promise<text or null> */
	I.textOf = function (f, b) {
		if (b[0] === 80 && b[1] === 75) return window.KVRole.office(b, inflate).catch(function (e) { throw new Error(/^This/.test(e.message) ? e.message : "This file could not be read. You can still keep it as a file."); });
		var t = I.asText(b), g = t && /\.(csv|tsv)$/i.test(f.name || "") && window.KVRole.csv(t); return Promise.resolve(g ? window.KVRole.grid(g) : t);
	};
	/* {text, codes} -> secrets found. A QR code's own text counts as a clean reading. */
	I.collect = function (text, codes, ocr) {
		var all = [], seen = {};
		(codes || []).forEach(function (c) {
			if (S.readCode(c)) return; var f = S.findSecrets(c, { repair: false }), clean = c.trim();
			if (!f.length && clean && !/^https?:\/\//i.test(clean) && clean.length < 3000) f = [{ kind: "note", title: "Text of a QR code", secret: clean, sure: null }];
			f.forEach(function (x) { x.qr = true; if (!seen[x.secret]) { seen[x.secret] = x; all.push(x); } });
		});
		S.findSecrets(text || "").forEach(function (x) { var had = seen[x.secret]; if (had) { if (/^(Private key|Text of a QR code)$/.test(had.title)) had.title = x.title; if (!had.role) had.role = x.role; return; } x.ocr = !!ocr; seen[x.secret] = x; all.push(x); });
		return all;
	};
	window.KVIn = I;
})();
