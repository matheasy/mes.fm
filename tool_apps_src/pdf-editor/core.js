/* MES PDF Editor: the model (sources, pages, annotations), library loading, page rendering, annotation painting, history. Global `PD`. */
(function () {
	"use strict";
	var M = window.PDM, PD = window.PD = { M: M, doc: null, tool: "select", sel: null, dirty: false, images: {}, S: { thumbs: true, win: null }, hooks: {}, clip: null };
	var $ = PD.$ = function (id) { return document.getElementById(id); };
	/* ---------- panes (split view): every view of the PDF is a pane with its own page, zoom, scroll and drawn pages. There is one PD.doc for all of them.
	   V = the pane the code works on now, A = the active one (the last one pressed); they differ only inside PD.inPane. PD.zoom / PD.cur / PD.fitMode are V's. ---------- */
	function mkPane(el, pages) { return { el: el, pages: pages, zoom: 1, cur: 0, fit: true, st: {}, tasks: {}, drawn: [], io: null }; }
	var V = mkPane($("pd-view"), $("pd-pages")), A = V; PD.panes = [V]; PD.mkPane = mkPane;
	[["zoom", "zoom"], ["cur", "cur"], ["fitMode", "fit"]].forEach(function (k) { Object.defineProperty(PD, k[0], { get: function () { return V[k[1]]; }, set: function (v) { V[k[1]] = v; } }); });
	function st(p) { return V.st[p.id] || (V.st[p.id] = {}); }   // how a page is drawn in this pane: _vis, _rendered, _rkey, _rt, _dr, _dt
	PD.pane = function () { return V; }; PD.active = function () { return A; }; PD.view = function () { return V.el; };
	PD.inPane = function (v, fn) { var o = V; V = v; try { return fn(); } finally { V = o; } };
	PD.eachPane = function (fn) { PD.panes.slice().forEach(function (v) { PD.inPane(v, function () { fn(v); }); }); };
	PD.paneOf = function (node) { return PD.panes.filter(function (v) { return v.el.contains(node); })[0] || A; };
	PD.activate = function (v) { if (v === A || PD.panes.indexOf(v) < 0) return; if (PD.isEditing && PD.isEditing()) PD.endEdit(); V = A = v; PD.emit("active", v); if (PD.doc) PD.emit("cur"); };
	PD.dropViews = function () { PD.eachPane(function (v) { if (v.io) v.io.disconnect(); Object.keys(v.tasks).forEach(function (k) { try { v.tasks[k].cancel(); } catch (e) {} }); v.tasks = {}; v.st = {}; v.drawn = []; v.pages.innerHTML = ""; }); };   // another PDF is shown next
	$("pd-split").addEventListener("scroll", function (e) { var v = PD.panes.filter(function (x) { return x.el === e.target; })[0]; if (v) PD.inPane(v, function () { PD.emit("scroll", v); }); }, { capture: true, passive: true });
	var KEY = "mes-pdf-editor:v1";
	try { var sv = JSON.parse(localStorage.getItem(KEY) || "null"); if (sv) { if (sv.thumbs === false) PD.S.thumbs = false; if (sv.win === false) PD.S.win = false; PD.S.prefs = sv.prefs || {}; if (sv.dark) PD.S.dark = true; if (sv.thumbsM) PD.S.thumbsM = true; if (sv.h) PD.S.h = sv.h; if (sv.hM) PD.S.hM = sv.hM; if (sv.bm) PD.S.bm = true; if (sv.bmM) PD.S.bmM = true; if (sv.side === "right") PD.S.side = "right"; PD.S.thW = +sv.thW || 0; PD.S.bmW = +sv.bmW || 0; PD.S.cut = sv.cut || null; if (sv.read === true || sv.read === false) PD.S.read = sv.read; } } catch (e) {}
	PD.S.prefs = PD.S.prefs || {};
	PD.thumbsOn = function () { var r = document.getElementById("pd"); return r && r.classList.contains("pd-compact") ? !!PD.S.thumbsM : PD.S.thumbs !== false; };
	PD.saveS = function () { try { localStorage.setItem(KEY, JSON.stringify({ thumbs: PD.S.thumbs, win: PD.S.win, dark: !!PD.S.dark, prefs: PD.S.prefs, thumbsM: !!PD.S.thumbsM, h: PD.S.h || 0, hM: PD.S.hM || 0, bm: !!PD.S.bm, bmM: !!PD.S.bmM, read: PD.S.read, side: PD.S.side, thW: PD.S.thW || 0, bmW: PD.S.bmW || 0, cut: PD.S.cut || null })); } catch (e) {} };
	PD.on = function (n, f) { (PD.hooks[n] = PD.hooks[n] || []).push(f); }; PD.emit = function (n, a) { (PD.hooks[n] || []).forEach(function (f) { try { f(a); } catch (e) { console.error(e); } }); };
	PD.toast = function (msg, ms) { var t = $("pd-toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(PD.toast._t); PD.toast._t = setTimeout(function () { t.classList.remove("show"); }, ms || 2200); };
	PD.hint = function (s) { $("pd-hint").textContent = s || ""; };

	/* ---------- libraries (loaded on first use, from cdnjs, pinned) ---------- */
	var PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js", PDFJS_WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js", PDFLIB = "https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js";
	function loadScript(src) { return new Promise(function (res, rej) { var s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = function () { rej(new Error("Could not load " + src)); }; document.head.appendChild(s); }); }
	PD.ensureLibs = function () {
		if (!PD._libs) PD._libs = Promise.all([loadScript(PDFJS), loadScript(PDFLIB)]).then(function () { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; }).catch(function (e) { PD._libs = null; throw e; });
		return PD._libs;
	};
	var dpr = function () { return Math.min(window.devicePixelRatio || 1, 2.5); };

	/* ---------- document model ---------- */
	function pageEntry(src, index, proxy) { var v = proxy.view; return { id: M.newId("p"), src: src, index: index, W: v[2] - v[0], H: v[3] - v[1], x0: v[0], y0: v[1], rot0: proxy.rotate || 0, rot: 0, annots: [], proxy: proxy }; }
	function blankEntry(w, h) { return { id: M.newId("p"), src: -1, index: -1, blank: true, W: w, H: h, x0: 0, y0: 0, rot0: 0, rot: 0, annots: [], proxy: null }; }
	PD.blankPage = blankEntry;
	function askPassword(reason) {
		return new Promise(function (res) {
			PD.dialog('<h3>This PDF is password protected</h3><p class="pd-note">' + (reason === 2 ? "That password was not right. Try again." : "Type the password to open it. It stays in your browser.") + '</p><div class="pd-row"><input type="password" id="pd-pw" autocomplete="off" aria-label="Password"></div><div class="pd-end"><button type="button" class="pd-btn" id="pd-pw-no">Cancel</button><button type="button" class="pd-btn pd-btn--primary" id="pd-pw-ok">Open</button></div>');
			var inp = $("pd-pw"); inp.focus(); function done(v) { PD.closeDialog(); res(v); }
			$("pd-pw-ok").onclick = function () { done(inp.value); }; $("pd-pw-no").onclick = function () { done(null); }; inp.addEventListener("keydown", function (e) { if (e.key === "Enter") done(inp.value); });
		});
	}
	// load a file's bytes as a new source; returns { src index, pages entries }
	PD.loadSource = async function (bytes, name) {
		await PD.ensureLibs();
		var task = window.pdfjsLib.getDocument({ data: bytes.slice(0) });
		task.onPassword = function (update, reason) { askPassword(reason).then(function (pw) { if (pw == null) task.destroy(); else update(pw); }); };
		var pdf = await task.promise, n = pdf.numPages, proxies = [];
		// pages are asked for 48 at a time (one by one took seconds on a 1,000-page book)
		for (var i = 1; i <= n; i += 48) { var batch = []; for (var j = i; j < Math.min(n + 1, i + 48); j++) batch.push(pdf.getPage(j)); (await Promise.all(batch)).forEach(function (pg) { proxies.push(pg); }); if (n > 200) PD.busy(true, "Opening... page " + proxies.length + " of " + n); }
		var s = { bytes: bytes, name: name, pdf: pdf, proxies: proxies, locked: false, libDoc: null };
		return s;
	};
	PD.open = async function (file) {
		try {
			PD.busy(true, "Opening " + file.name + "...");
			var bytes = new Uint8Array(await file.arrayBuffer()); if (String.fromCharCode.apply(null, bytes.slice(0, 5)) !== "%PDF-") { var head = String.fromCharCode.apply(null, bytes.slice(0, 1024)); if (head.indexOf("%PDF-") < 0) throw new Error("That does not look like a PDF file."); }
			var s = await PD.loadSource(bytes, file.name);
			PD.doc = { name: file.name, srcs: [s], pages: s.proxies.map(function (p, i) { return pageEntry(0, i, p); }), bms: [] };
			PD.images = {}; PD.sel = null; PD.cur = 0; PD.dirty = false; PD.hist.reset(PD.snapshot()); PD.layout(true); PD.emit("open");
		} catch (e) { console.error(e); PD.toast((e && e.message) || "Could not open that PDF", 4500); } finally { PD.busy(false); }
	};
	PD.newBlank = async function () { await PD.ensureLibs(); PD.doc = { name: "Untitled.pdf", srcs: [], pages: [blankEntry(612, 792)], bms: [] }; PD.images = {}; PD.sel = null; PD.cur = 0; PD.dirty = false; PD.hist.reset(PD.snapshot()); PD.layout(true); PD.emit("open"); };
	PD.addPdf = async function (file) {
		if (!PD.doc) return PD.open(file);
		try { PD.busy(true, "Adding pages..."); var bytes = new Uint8Array(await file.arrayBuffer()), s = await PD.loadSource(bytes, file.name), si = PD.doc.srcs.push(s) - 1; s.proxies.forEach(function (p, i) { PD.doc.pages.push(pageEntry(si, i, p)); }); PD.commit(); PD.layout(); PD.toast("Added " + s.proxies.length + (s.proxies.length === 1 ? " page" : " pages")); }
		catch (e) { PD.toast((e && e.message) || "Could not add that PDF", 4500); } finally { PD.busy(false); }
	};
	PD.busy = function (on, msg) { var e = $("pd-st-doc"); if (on) { e._old = e.textContent; e.textContent = msg || "Working..."; document.body.style.cursor = "progress"; } else { if (e._old != null) e.textContent = e._old; document.body.style.cursor = ""; PD.status(); } };
	PD.status = function () { var d = PD.doc; $("pd-st-doc").textContent = d ? d.pages.length + (d.pages.length === 1 ? " page" : " pages") + (PD.dirty ? " · unsaved changes" : "") : "No file"; $("pd-name").textContent = d ? d.name : "No file open"; document.title = (d && PD.dirty ? "* " : "") + (PD._title || (PD._title = document.title.replace(/^\* /, ""))); };
	PD.page = function (id) { return PD.doc ? PD.doc.pages.filter(function (p) { return p.id === id; })[0] : null; };
	PD.vp = function (p, scale) { return new M.Viewport(p.W, p.H, p.x0, p.y0, p.rot0 + p.rot, scale == null ? PD.zoom : scale); };

	/* ---------- history: JSON snapshots of the page list and every annotation ---------- */
	PD.hist = new M.History(80);
	PD.snapshot = function () { return JSON.stringify({ pages: PD.doc ? PD.doc.pages.map(function (p) { return { id: p.id, src: p.src, index: p.index, blank: !!p.blank, W: p.W, H: p.H, x0: p.x0, y0: p.y0, rot0: p.rot0, rot: p.rot, annots: p.annots }; }) : [], bms: PD.doc && PD.doc.bms || [] }); };
	PD.commit = function () { if (!PD.doc) return; PD.dirty = true; if (PD.hist.push(PD.snapshot())) PD.emit("history"); PD.status(); };
	function restore(snap) {
		if (!snap || !PD.doc) return; var d = JSON.parse(snap), selId = PD.sel && PD.sel.id;
		PD.doc.pages = d.pages.map(function (q) { var p = Object.assign({}, q); p.proxy = q.blank ? null : PD.doc.srcs[q.src].proxies[q.index]; return p; });
		PD.sel = null; if (selId) PD.doc.pages.forEach(function (p) { p.annots.forEach(function (a) { if (a.id === selId) PD.sel = { page: p.id, id: a.id }; }); });
		PD.doc.bms = d.bms || []; PD.dirty = true; PD.layout(); PD.emit("history"); PD.status();
	}
	PD.restore = restore;
	PD.undo = function () { var s = PD.hist.undo(); if (s) restore(s); }; PD.redo = function () { var s = PD.hist.redo(); if (s) restore(s); };

	/* ---------- text measuring with the real PDF font metrics (so the editor wraps exactly as the export will) ---------- */
	var FONTS = { sans: ["Helvetica", "Helvetica-Bold", "Helvetica-Oblique", "Helvetica-BoldOblique"], serif: ["Times-Roman", "Times-Bold", "Times-Italic", "Times-BoldItalic"], mono: ["Courier", "Courier-Bold", "Courier-Oblique", "Courier-BoldOblique"] };
	var CSSF = { sans: 'Helvetica, Arial, "Liberation Sans", sans-serif', serif: '"Times New Roman", Times, "Liberation Serif", serif', mono: '"Courier New", Courier, "Liberation Mono", monospace' };
	PD.fontName = function (a) { return FONTS[a.font || "sans"][(a.bold ? 1 : 0) + (a.italic ? 2 : 0)]; };
	PD.cssFont = function (a, px) { return (a.italic ? "italic " : "") + (a.bold ? "bold " : "") + px + "px " + CSSF[a.font || "sans"]; };
	var mctx = document.createElement("canvas").getContext("2d");
	PD.measure = function (a, str) { mctx.font = PD.cssFont(a, 100); return mctx.measureText(str).width / 100 * (a.size || 12); };   // widths of the standard fonts match their system look-alikes closely; the export wraps with the same function
	PD.layoutText = function (a) {
		var raster = !M.winAnsiOk(a.text || ""), inner = Math.max(8, a.w - M.PAD * 2); a.raster = raster; a.lines = M.wrapLines(a.text || "", inner, function (s) { return PD.measure(a, s); });
		var h = M.textHeight(a.lines.length, a.size, a.lh); a.y = a.y + a.h - h; a.h = h; return a;   // grows downward: the top edge stays put
	};

	/* ---------- painting annotations (also used to flatten pages) ---------- */
	function poly(ctx, vp, pts) { ctx.beginPath(); pts.forEach(function (p, i) { var v = vp.toView(p[0], p[1]); if (i) ctx.lineTo(v[0], v[1]); else ctx.moveTo(v[0], v[1]); }); ctx.closePath(); }
	function corners(a) { return [[a.x, a.y], [a.x + a.w, a.y], [a.x + a.w, a.y + a.h], [a.x, a.y + a.h]]; }
	PD.image = function (id) { var r = PD.images[id]; if (!r) return null; if (!r.el) { r.el = new Image(); r.el.onload = function () { PD.emit("imgload"); }; r.el.src = r.data; } return r.el.complete && r.el.naturalWidth ? r.el : null; };
	PD.stampPath = function (kind) { return kind === "check" ? [[0.08, 0.55], [0.38, 0.88], [0.94, 0.12]] : kind === "cross" ? null : null; };
	PD.paintAnnot = function (ctx, vp, a, state) {
		if (a.pg && state && state.dark) { var d = {}; for (var kk in a) d[kk] = a[kk]; ["fill", "color", "bg", "stroke"].forEach(function (f) { if (d[f]) d[f] = M.darkCol(d[f]); }); a = d; }
		var s = vp.scale; ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
		switch (a.t) {
			case "pen": ctx.globalAlpha = a.alpha || 1; ctx.strokeStyle = a.color; ctx.lineWidth = Math.max(0.5, vp.len(a.width)); ctx.beginPath(); a.pts.forEach(function (p, i) { var v = vp.toView(p[0], p[1]); if (i) ctx.lineTo(v[0], v[1]); else ctx.moveTo(v[0], v[1]); }); if (a.pts.length === 1) { var v0 = vp.toView(a.pts[0][0], a.pts[0][1]); ctx.lineTo(v0[0] + 0.01, v0[1]); } ctx.stroke(); break;
			case "rect": ctx.globalAlpha = a.alpha || 1; poly(ctx, vp, corners(a)); if (a.fill) { ctx.fillStyle = a.fill; ctx.fill(); } if (a.stroke && a.sw > 0) { ctx.strokeStyle = a.stroke; ctx.lineWidth = vp.len(a.sw); ctx.lineJoin = "miter"; ctx.stroke(); } break;
			case "ellipse": ctx.globalAlpha = a.alpha || 1; { var c = vp.toView(a.x + a.w / 2, a.y + a.h / 2), q = vp.rot % 180 === 90; ctx.translate(c[0], c[1]); ctx.beginPath(); ctx.ellipse(0, 0, Math.max(0.5, (q ? a.h : a.w) / 2 * s), Math.max(0.5, (q ? a.w : a.h) / 2 * s), 0, 0, Math.PI * 2); } ctx.setTransform ? 0 : 0; if (a.fill) { ctx.fillStyle = a.fill; ctx.fill(); } if (a.stroke && a.sw > 0) { ctx.strokeStyle = a.stroke; ctx.lineWidth = vp.len(a.sw); ctx.stroke(); } break;
			case "line": case "arrow": {
				ctx.strokeStyle = a.color; ctx.lineWidth = vp.len(a.sw); var p1 = vp.toView(a.x1, a.y1), p2 = vp.toView(a.x2, a.y2); ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
				if (a.t === "arrow") { var ang = Math.atan2(a.y2 - a.y1, a.x2 - a.x1), L = Math.max(8, a.sw * 4); [Math.PI - 0.45, Math.PI + 0.45].forEach(function (d) { var q2 = vp.toView(a.x2 + Math.cos(ang + d) * L, a.y2 + Math.sin(ang + d) * L); ctx.beginPath(); ctx.moveTo(p2[0], p2[1]); ctx.lineTo(q2[0], q2[1]); ctx.stroke(); }); }
				break; }
			case "text": paintText(ctx, vp, a, state); break;
			case "img": { var im = PD.image(a.img); var o = vp.toView(a.x, a.y + a.h); ctx.translate(o[0], o[1]); ctx.rotate(vp.rot * Math.PI / 180); if (im) ctx.drawImage(im, 0, 0, a.w * s, a.h * s); else { ctx.fillStyle = "#ddd"; ctx.fillRect(0, 0, a.w * s, a.h * s); } break; }
			case "stamp": { ctx.strokeStyle = a.color; ctx.fillStyle = a.color; ctx.lineWidth = Math.max(1, a.w * s * 0.13); var P = function (u, v) { return vp.toView(a.x + u * a.w, a.y + (1 - v) * a.h); };
				if (a.kind === "check") { var pts = [[0.1, 0.55], [0.38, 0.85], [0.92, 0.15]].map(function (p) { return P(p[0], p[1]); }); ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); ctx.lineTo(pts[1][0], pts[1][1]); ctx.lineTo(pts[2][0], pts[2][1]); ctx.stroke(); }
				else if (a.kind === "cross") { var A = P(0.15, 0.15), B = P(0.85, 0.85), C = P(0.85, 0.15), D = P(0.15, 0.85); ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.moveTo(C[0], C[1]); ctx.lineTo(D[0], D[1]); ctx.stroke(); }
				else { var Cc = P(0.5, 0.5); ctx.beginPath(); ctx.arc(Cc[0], Cc[1], a.w * s * 0.36, 0, Math.PI * 2); ctx.fill(); } break; }
			case "field": paintField(ctx, vp, a); break;
			case "note": { var n0 = vp.toView(a.x, a.y), r = vp.len(9); ctx.fillStyle = a.color || "#ffd54f"; ctx.strokeStyle = "#8a6d00"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(n0[0] + r, n0[1] - r, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#5d4a00"; ctx.fillRect(n0[0] + r * 0.5, n0[1] - r * 1.3, r, r * 0.16); ctx.fillRect(n0[0] + r * 0.5, n0[1] - r * 0.95, r, r * 0.16); ctx.fillRect(n0[0] + r * 0.5, n0[1] - r * 0.6, r * 0.65, r * 0.16); break; }
		}
		ctx.restore();
	};
	// a box for someone else to sign / fill: light blue fill, dashed border, caption above it
	function paintField(ctx, vp, a) {
		var c = corners(a).map(function (q) { return vp.toView(q[0], q[1]); }), xs = c.map(function (q) { return q[0]; }), ys = c.map(function (q) { return q[1]; }), x0 = Math.min.apply(null, xs), y0 = Math.min.apply(null, ys), w = Math.max.apply(null, xs) - x0, h = Math.max.apply(null, ys) - y0, s = vp.scale;
		ctx.fillStyle = "rgba(26,115,232,0.10)"; ctx.fillRect(x0, y0, w, h); ctx.strokeStyle = "#1a73e8"; ctx.lineWidth = Math.max(1, 1 * s); ctx.setLineDash([4 * s, 3 * s]); ctx.strokeRect(x0, y0, w, h); ctx.setLineDash([]);
		var fs = Math.max(6, 7.5 * s); ctx.font = "600 " + fs + "px Helvetica, Arial, sans-serif"; ctx.fillStyle = "#1a73e8"; ctx.textBaseline = "bottom"; ctx.fillText(M.fieldCaption(a) + (a.req !== false ? " *" : ""), x0, y0 - 2 * s);
		if (a.kind === "sig" || a.kind === "initials") { var ly = y0 + h * 0.74; ctx.beginPath(); ctx.moveTo(x0 + h * 0.45, ly); ctx.lineTo(x0 + w - 6 * s, ly); ctx.lineWidth = Math.max(0.8, 0.8 * s); ctx.stroke(); if (a.kind === "sig") { ctx.font = Math.max(7, h * 0.32) + "px Helvetica, Arial, sans-serif"; ctx.textBaseline = "alphabetic"; ctx.fillText("✕", x0 + h * 0.12, ly - 2 * s); } }
	}
	function paintText(ctx, vp, a, state) {
		var s = vp.scale, origin = vp.toView(a.x, a.y + a.h);
		if (a.bg) { ctx.save(); poly(ctx, vp, corners(a)); ctx.fillStyle = a.bg; ctx.fill(); ctx.restore(); }
		if (!(a.lines && a.lines.length)) return;
		if (a.raster) { var cv = PD.rasterText(a, Math.max(2, s * 2)); ctx.translate(origin[0], origin[1]); ctx.rotate(vp.rot * Math.PI / 180); ctx.drawImage(cv, 0, 0, a.w * s, a.h * s); return; }
		ctx.translate(origin[0], origin[1]); ctx.rotate(vp.rot * Math.PI / 180); ctx.fillStyle = a.color; ctx.font = PD.cssFont(a, a.size * s); ctx.textBaseline = "alphabetic";
		a.lines.forEach(function (line, i) { var w = PD.measure(a, line), dx = a.align === "center" ? (a.w - w) / 2 : a.align === "right" ? a.w - M.PAD - w : M.PAD; ctx.fillText(line, dx * s, (M.PAD + M.ASCENT * a.size + i * a.size * (a.lh || M.LINE_H)) * s); });
	}
	// text with characters the standard PDF fonts cannot show (Cyrillic, Greek, CJK...) is drawn to a picture, in the editor and in the file alike
	PD.rasterText = function (a, k) {
		var cv = document.createElement("canvas"); cv.width = Math.ceil(a.w * k); cv.height = Math.ceil(a.h * k); var c = cv.getContext("2d"); c.fillStyle = a.color; c.font = PD.cssFont(a, a.size * k).replace(CSSF[a.font || "sans"], CSSF[a.font || "sans"] + ', "Noto Sans", "Segoe UI", sans-serif'); c.textBaseline = "alphabetic";
		a.lines.forEach(function (line, i) { var w = c.measureText(line).width / k, dx = a.align === "center" ? (a.w - w) / 2 : a.align === "right" ? a.w - M.PAD - w : M.PAD; c.fillText(line, dx * k, (M.PAD + M.ASCENT * a.size + i * a.size * (a.lh || M.LINE_H)) * k); }); return cv;
	};
	PD.paintAll = function (ctx, vp, annots, state) { annots.forEach(function (a) { if (a.formKey && a.t !== "img" && state && state.skipForm) return; PD.paintAnnot(ctx, vp, a, state); }); };

	/* ---------- the pages on screen ---------- */
	PD.pageEl = function (p) { return V.pages.querySelector('.pd-page[data-id="' + p.id + '"]'); };
	PD.fitWidth = function () { var v = V.el, p = PD.doc && PD.doc.pages[Math.max(0, PD.cur)]; if (!p || !v.clientWidth) return; var q = (p.rot0 + p.rot) % 180 === 90, w = q ? p.H : p.W; return Math.max(0.2, Math.min(4, (v.clientWidth - 40) / w)); };
	// zoom about a point (the middle of the view, or the mouse for Ctrl+wheel): remember which page is under it and where on that page,
	// then put the same spot back under the same point. (Scaling scrollTop by the zoom ratio drifted pages away: the gaps between pages
	// do not grow with the zoom, so in a long PDF every zoom step jumped further.)
	PD.maxZoom = function () { return M.maxZoom(PD.doc ? PD.doc.pages.reduce(function (h, p) { return h + ((p.rot0 + p.rot) % 180 === 90 ? p.W : p.H); }, 0) : 0); };
	PD.setZoom = function (z, at) {
		z = Math.max(0.2, Math.min(PD.maxZoom(), z)); if (Math.abs(z - PD.zoom) < 0.001) return; var v = V.el, vr = v.getBoundingClientRect();
		var ax = at && at.x != null ? at.x - vr.left : v.clientWidth / 2, ay = at && at.y != null ? at.y - vr.top : v.clientHeight / 2;
		var kids = V.pages.children, hit = null, fx = 0.5, fy = 0, best = Infinity;
		for (var i = 0; i < kids.length; i++) { var r = kids[i].getBoundingClientRect(), y = vr.top + ay; var dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0; if (dy < best) { best = dy; hit = kids[i]; fy = r.height ? (y - r.top) / r.height : 0; fx = r.width ? (vr.left + ax - r.left) / r.width : 0.5; if (!dy) break; } else if (r.top > y) break; }
		var id = hit && hit.dataset.id; PD.zoom = z; PD.layout(false, true);
		var el = id && V.pages.querySelector('.pd-page[data-id="' + id + '"]');
		if (el) { var r2 = el.getBoundingClientRect(), vr2 = v.getBoundingClientRect(); v.scrollTop += (r2.top + fy * r2.height) - (vr2.top + ay); v.scrollLeft += (r2.left + fx * r2.width) - (vr2.left + ax); }
		details(); zoomText();
	};
	function zoomText() { if (V === A) $("pd-zoom").textContent = Math.round(V.zoom * 100) + "%"; PD.emit("pane", V); } PD.zoomText = zoomText;
	PD.on("active", zoomText);
	/* zoomOnly = only this pane changed (its zoom); else every pane is laid out again */
	PD.layout = function (fresh, zoomOnly) {
		var d = PD.doc; $("pd-empty").hidden = !!d; $("pd").classList.toggle("pd-nodoc", !d); if (!d) { PD.dropViews(); return; }
		if (zoomOnly) layPane(); else PD.eachPane(function () { if (fresh) PD.cur = 0; PD.cur = Math.max(0, Math.min(PD.cur, d.pages.length - 1)); layPane(fresh); });
		PD.inPane(A, function () { PD.emit("layout"); });
	};
	function layPane(fresh) {
		var v = V, d = PD.doc, pagesEl = v.pages; if (fresh) { PD.zoom = 1; PD.zoom = PD.fitWidth() || 1; zoomText(); }
		if (v.io) v.io.disconnect(); v.io = new IntersectionObserver(function (es) { if (v.dead) return; PD.inPane(v, function () { es.forEach(function (e) { var p = PD.page(e.target.dataset.id), s; if (p) { s = st(p); if (e.isIntersecting) { s._vis = true; sizeOverlay(p, true); clearTimeout(s._rt); s._rt = setTimeout(function () { if (!v.dead) PD.inPane(v, function () { renderPage(p); detail(p); }); }, 60); } else { s._vis = false; dropDetail(p); clearTimeout(s._rt); if (v.tasks[p.id]) { try { v.tasks[p.id].cancel(); } catch (x) {} delete v.tasks[p.id]; } } } }); trimPages(); }); }, { root: v.el, rootMargin: PD.panes.length > 1 ? "350px 0px" : "700px 0px" });
		var existing = {}; [].forEach.call(pagesEl.children, function (el) { existing[el.dataset.id] = el; }); var frag = document.createDocumentFragment();
		d.pages.forEach(function (p, i) {
			var vp = PD.vp(p), el = existing[p.id]; delete existing[p.id];
			if (!el) { delete v.st[p.id]; el = document.createElement("div"); el.className = "pd-page"; el.dataset.id = p.id; el.innerHTML = '<canvas class="pd-c"></canvas><canvas class="pd-o" tabindex="-1"></canvas><span class="pd-pagenum"></span>'; }
			el.style.width = Math.round(vp.width) + "px"; el.style.height = Math.round(vp.height) + "px"; el.querySelector(".pd-pagenum").textContent = i + 1; el.classList.toggle("is-cur", i === PD.cur);
			if (st(p)._rkey !== zkey(p)) st(p)._rendered = false; frag.appendChild(el); v.io.observe(el);
		});
		pagesEl.innerHTML = ""; pagesEl.appendChild(frag); d.pages.forEach(function (p) { sizeCanvas(p); paintOverlay(p); });
		for (var gone in existing) delete v.st[gone];
		var vw = v.el, ex = vw.scrollWidth - vw.clientWidth; if (PD.fitMode && ex > 0 && vw.scrollLeft === 0) vw.scrollLeft = ex / 2;   // a wider (landscape) page elsewhere in the PDF: keep the fitted pages in view
	}
	/* Zoomed in far, a whole page no longer fits in a canvas (browsers stop at 16,384 px a side, phones much earlier): the page keeps one picture of at
	   most PAGE_PX pixels, and the part in view gets its own sharp pair of canvases on top (.pd-dc = the page, .pd-do = what was added), redrawn on scrolling. */
	var PAGE_PX = window.matchMedia && matchMedia("(pointer: coarse)").matches ? 10e6 : 24e6;
	function pageK(p) { var vp = PD.vp(p); return M.pageScale(vp.width, vp.height, dpr(), PAGE_PX); }   // canvas pixels per screen pixel of the whole-page picture
	function zkey(p) { return (PD.zoom * pageK(p)).toFixed(3) + "|" + (p.rot0 + p.rot); }
	function dropDetail(p) { var s = st(p); if (s._dt) { try { s._dt.cancel(); } catch (e) {} s._dt = null; } s._dr = null; var el = PD.pageEl(p); if (el) [].forEach.call(el.querySelectorAll(".pd-dc,.pd-do"), function (c) { c.width = c.height = 0; c.remove(); }); }
	function detail(p) {
		var pn = V, s = st(p), el = PD.pageEl(p); if (!el) return; if (!s._vis || pageK(p) >= dpr()) { if (s._dr) dropDetail(p); return; }
		var v = V.el.getBoundingClientRect(), r = el.getBoundingClientRect(), k = dpr(), see = M.viewPart([v.left - r.left, v.top - r.top, v.right - r.left, v.bottom - r.top], r.width, r.height, 0, k);
		if (!see) return dropDetail(p); var o = s._dr, key = PD.zoom.toFixed(4) + "|" + (p.rot0 + p.rot) + "|" + k;
		if (o && o.key === key && o.x <= see.x && o.y <= see.y && o.x + o.w >= see.x + see.w && o.y + o.h >= see.y + see.h) return;
		if (o && o.key !== key) { dropDetail(p); }
		var g = s._dr = M.viewPart([v.left - r.left, v.top - r.top, v.right - r.left, v.bottom - r.top], r.width, r.height, 0.15, k); g.key = key;
		function put(cv) { cv.style.left = g.x + "px"; cv.style.top = g.y + "px"; cv.style.width = g.w + "px"; cv.style.height = g.h + "px"; }
		var top = el.querySelector(".pd-do"); if (!top) { top = document.createElement("canvas"); top.className = "pd-do"; el.querySelector(".pd-o").after(top); }
		top.width = Math.round(g.w * k); top.height = Math.round(g.h * k); put(top); paintOverlay(p);
		if (s._dt) { try { s._dt.cancel(); } catch (e) {} s._dt = null; } if (p.blank) return;
		var off = document.createElement("canvas"); off.className = "pd-dc"; off.width = top.width; off.height = top.height; var ctx = off.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, off.width, off.height);
		var task = s._dt = p.proxy.render({ canvasContext: ctx, viewport: p.proxy.getViewport({ scale: PD.zoom * k, rotation: (p.rot0 + p.rot) % 360, offsetX: -g.x * k, offsetY: -g.y * k }) });
		task.promise.then(function () { if (pn.dead || s._dt !== task) return; PD.inPane(pn, function () { s._dt = null; if (s._dr !== g || PD.pageEl(p) !== el) return; var old = el.querySelector(".pd-dc"); put(off); el.querySelector(".pd-c").after(off); if (old) { old.width = old.height = 0; old.remove(); } PD.emit("detail", p); }); },
			function (e) { if (!(e && e.name === "RenderingCancelledException")) console.error(e); });
	}
	function details() { if (PD.doc) PD.doc.pages.forEach(function (p) { var s = V.st[p.id]; if (s && (s._vis || s._dr)) detail(p); }); }
	PD.detailSoon = function () { var v = V; if (!v.detT) v.detT = setTimeout(function () { v.detT = 0; if (!v.dead) PD.inPane(v, details); }, 50); };
	// only pages near the view get real canvas memory: a 1,000-page book at 200% would otherwise ask for many GB
	function sizeCanvas(p) { var el = PD.pageEl(p); if (!el) return; var vp = PD.vp(p); [".pd-c", ".pd-o"].forEach(function (s) { var c = el.querySelector(s); c.style.width = Math.round(vp.width) + "px"; c.style.height = Math.round(vp.height) + "px"; }); if (st(p)._dr && st(p)._dr.key.indexOf(PD.zoom.toFixed(4) + "|" + (p.rot0 + p.rot) + "|") !== 0) dropDetail(p); sizeOverlay(p); }
	function sizeOverlay(p, paint) { var el = PD.pageEl(p); if (!el) return; var c = el.querySelector(".pd-o"); if (!st(p)._vis) { if (c.width) { c.width = 0; c.height = 0; } return; } var vp = PD.vp(p), k = dpr(), far = pageK(p) < k, w = far ? 1 : Math.round(vp.width * k), h = far ? 1 : Math.round(vp.height * k); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; if (paint) paintOverlay(p); } }
	var KEEP = 8;   // drawn pages kept off screen, newest first
	function trimPages() {
		if (!PD.doc) { V.drawn = []; return; } V.drawn = V.drawn.filter(function (p) { return PD.doc.pages.indexOf(p) >= 0; }); PD.doc.pages.forEach(function (p) { if (st(p)._rendered && V.drawn.indexOf(p) < 0) V.drawn.unshift(p); }); var off = V.drawn.filter(function (p) { return !st(p)._vis; });
		off.slice(0, Math.max(0, off.length - (PD.panes.length > 1 ? 4 : KEEP))).forEach(function (p) { var el = PD.pageEl(p); if (V.tasks[p.id]) { try { V.tasks[p.id].cancel(); } catch (e) {} } if (el) { var c = el.querySelector(".pd-c"); c.width = 0; c.height = 0; sizeOverlay(p); } st(p)._rendered = false; V.drawn.splice(V.drawn.indexOf(p), 1); });
	}
	async function renderPage(p, ahead) {
		var pn = V, el = PD.pageEl(p); if (!el || !(st(p)._vis || ahead)) return; var key = zkey(p); if (st(p)._rendered && st(p)._rkey === key) return; var cv = el.querySelector(".pd-c"), k = pageK(p), vp = PD.vp(p);
		if (V.tasks[p.id]) { try { V.tasks[p.id].cancel(); } catch (e) {} }
		var w = Math.round(vp.width * k), h = Math.round(vp.height * k), off = document.createElement("canvas"); off.width = w; off.height = h; var ctx = off.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
		if (!p.blank) {
			try { var pv = p.proxy.getViewport({ scale: PD.zoom * k, rotation: (p.rot0 + p.rot) % 360 }), task = p.proxy.render({ canvasContext: ctx, viewport: pv }); V.tasks[p.id] = task; await task.promise; }
			catch (e) { if (e && e.name === "RenderingCancelledException") return; console.error(e); }
		}
		if (pn.dead) return; return PD.inPane(pn, function () {
		if (!PD.doc || PD.pageEl(p) !== el || zkey(p) !== key) return; vp = PD.vp(p); cv.width = w; cv.height = h; cv.style.width = Math.round(vp.width) + "px"; cv.style.height = Math.round(vp.height) + "px"; cv.getContext("2d").drawImage(off, 0, 0); st(p)._rendered = true; st(p)._rkey = key; var di = V.drawn.indexOf(p); if (di >= 0) V.drawn.splice(di, 1); V.drawn.push(p); sizeOverlay(p); paintOverlay(p); trimPages(); PD.emit("rendered", p); });
	}
	PD.renderPage = renderPage;
	/* reading ahead: once the pages in view are drawn, the next two (and the one before) are drawn too while the worker is idle,
	   so turning the page is instant. Some PDFs (book scans re-saved with a dozen fonts per page) take pdf.js seconds per page. */
	var aheadT, aheadRun = 0;
	function readAhead() {
		if (V !== A) return;   // only in the pane you are using
		clearTimeout(aheadT); aheadT = setTimeout(async function () {
			if (!PD.doc) return; var run = ++aheadRun, i0 = PD.cur, list = [i0 + 1, i0 + 2, i0 - 1, i0 + 3];
			if (PD.doc.pages.some(function (p) { return st(p)._vis && !st(p)._rendered && !p.blank; })) return;   // pages in view come first
			for (var j = 0; j < list.length; j++) { var p = PD.doc.pages[list[j]]; if (run !== aheadRun || !PD.doc) return; if (!p || p.blank || (st(p)._rendered && st(p)._rkey === zkey(p))) continue; await renderPage(p, true); }
		}, 250);
	}
	PD.on("rendered", readAhead); PD.on("cur", readAhead);
	// the page's own colour near a point, for the whiteout under edited text
	// pixels of the page's own picture (the PDF's real colours, whatever the Dark pages view shows) in a PDF-space box:
	// ring = points just outside the box (the paper round it), else a grid inside it
	function pagePixels(p, x, y, w, h, ring) {
		var el = PD.pageEl(p); if (!el || !st(p)._rendered) return []; var cv = el.querySelector(".pd-c"); if (!cv || !cv.width) return []; var vp = PD.vp(p), k = cv.width / vp.width, a = vp.toView(x, y), b = vp.toView(x + w, y + h), ctx = cv.getContext("2d"),
			L = Math.min(a[0], b[0]), R = Math.max(a[0], b[0]), T = Math.min(a[1], b[1]), B = Math.max(a[1], b[1]), pts = [], i, j;
		if (ring) { var o = 3; for (i = 0; i <= 8; i++) { var px = L - o + (R - L + 2 * o) * i / 8; pts.push([px, T - o], [px, B + o]); } for (i = 1; i < 4; i++) { var py = T + (B - T) * i / 4; pts.push([L - o, py], [R + o, py]); } }
		else { var nx = Math.max(4, Math.min(80, Math.round((R - L) * k / 2))), ny = Math.max(3, Math.min(20, Math.round((B - T) * k / 2))); for (i = 0; i < nx; i++) for (j = 0; j < ny; j++) pts.push([L + (R - L) * (i + 0.5) / nx, T + (B - T) * (j + 0.5) / ny]); }
		var out = []; pts.forEach(function (q) { var X = Math.round(q[0] * k), Y = Math.round(q[1] * k); if (X < 0 || Y < 0 || X >= cv.width || Y >= cv.height) return; try { out.push(Array.prototype.slice.call(ctx.getImageData(X, Y, 1, 1).data)); } catch (e) {} }); return out;
	}
	PD.sampleColor = function (p, x, y, w, h) { return M.paperOf(pagePixels(p, x, y, w, h, true)) || "#ffffff"; };
	// the colour of the text inside a box (null when nothing stands out from the paper)
	PD.sampleInk = function (p, x, y, w, h, paper) { return M.inkOf(pagePixels(p, x, y, w, h, false), paper); };
	PD.darkPages = function () { var r = document.getElementById("pd"); return !!(r && r.classList.contains("pd-darkpg")); };
	// how an annotation's colour shows on screen: patches that stand in for the page (pg) follow the Dark pages view
	PD.showCol = function (a, col) { return col && a && a.pg && PD.darkPages() ? M.darkCol(col) : col; };
	PD.selAnnot = function () { if (!PD.sel || !PD.doc) return null; var p = PD.page(PD.sel.page); if (!p) return null; for (var i = 0; i < p.annots.length; i++) if (p.annots[i].id === PD.sel.id) return p.annots[i]; return null; };
	// corner handles of the selected annotation in view pixels: { name: [px, py] }
	PD.handles = function (p, a, vp) {
		if (!a) return null; if (a.t === "line" || a.t === "arrow") return { p1: vp.toView(a.x1, a.y1), p2: vp.toView(a.x2, a.y2) };
		if (a.t === "pen" || a.t === "note" || a.t === "stamp" && false) return null; if (a.t === "note") return null;
		return { sw: vp.toView(a.x, a.y), se: vp.toView(a.x + a.w, a.y), ne: vp.toView(a.x + a.w, a.y + a.h), nw: vp.toView(a.x, a.y + a.h) };
	};
	// on a touch screen a round move handle sits under the selected item (above it near the page bottom), so even a tiny text can be dragged
	PD.gripPos = function (p, a, vp) {
		if (!a || !PD.touchUI) return null; var b = M.bbox(a), pts = [[b.x, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h], [b.x + b.w, b.y]].map(function (q) { return vp.toView(q[0], q[1]); }),
			xs = pts.map(function (q) { return q[0]; }), ys = pts.map(function (q) { return q[1]; }), cx = (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2, bot = Math.max.apply(null, ys) + 30, top = Math.min.apply(null, ys) - 30;
		return [Math.max(18, Math.min(vp.width - 18, cx)), bot + 18 <= vp.height ? bot : top - 18 >= 0 ? top : Math.min(vp.height - 18, bot)];
	};
	function paintGrip(ctx, g) {
		ctx.save(); ctx.fillStyle = "#2f80ff"; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(g[0], g[1], 15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
		ctx.lineWidth = 1.8; ctx.lineCap = "round"; [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) { var ex = g[0] + d[0] * 9, ey = g[1] + d[1] * 9; ctx.beginPath(); ctx.moveTo(g[0] - d[0] * 9, g[1] - d[1] * 9); ctx.lineTo(ex, ey); ctx.moveTo(ex, ey); ctx.lineTo(ex - d[0] * 3 - d[1] * 3, ey - d[1] * 3 - d[0] * 3); ctx.moveTo(ex, ey); ctx.lineTo(ex - d[0] * 3 + d[1] * 3, ey - d[1] * 3 + d[0] * 3); ctx.stroke(); });
		ctx.restore();
	}
	function paintOverlay(p) {
		var el = PD.pageEl(p); if (!el) return; var cv = el.querySelector(".pd-o"), g = null; if (!cv.width) return; if (pageK(p) < dpr()) { g = st(p)._dr; cv = el.querySelector(".pd-do"); if (!g || !cv) return; }
		var k = cv.width / (parseFloat(cv.style.width) || 1) || dpr(), ctx = cv.getContext("2d"), vp = PD.vp(p);
		ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.setTransform(k, 0, 0, k, g ? -g.x * k : 0, g ? -g.y * k : 0);
		var st = { skipForm: PD.tool === "form", dark: PD.darkPages() }; PD.paintAll(ctx, vp, p.annots, st); if (p._live) PD.paintAnnot(ctx, vp, p._live, st);
		var a = PD.sel && PD.sel.page === p.id ? PD.selAnnot() : null;
		if (a && !p._hideSel) {
			ctx.save(); ctx.strokeStyle = "#2f80ff"; ctx.fillStyle = "#fff"; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]);
			var b = M.bbox(a), pts = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].map(function (q) { return vp.toView(q[0], q[1]); }); ctx.beginPath(); pts.forEach(function (q, i) { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
			var hs = PD.handles(p, a, vp), hz = PD.touchUI ? 8 : 5; if (hs) Object.keys(hs).forEach(function (n) { ctx.beginPath(); ctx.rect(hs[n][0] - hz, hs[n][1] - hz, hz * 2, hz * 2); ctx.fill(); ctx.stroke(); }); ctx.restore();
			var gp = PD.gripPos(p, a, vp); if (gp) paintGrip(ctx, gp);
			if (a.t === "note" && a.text) { var o = vp.toView(a.x + 20, a.y); ctx.save(); ctx.font = "12px sans-serif"; var tw = Math.min(220, ctx.measureText(a.text).width + 14); ctx.fillStyle = "#fff8d6"; ctx.strokeStyle = "#8a6d00"; ctx.fillRect(o[0], o[1] - 40, tw, 26); ctx.strokeRect(o[0], o[1] - 40, tw, 26); ctx.fillStyle = "#333"; ctx.fillText(a.text.slice(0, 40) + (a.text.length > 40 ? "..." : ""), o[0] + 7, o[1] - 23); ctx.restore(); }
		}
	}
	PD.paintOverlay = PD.repaint = function (p) { PD.eachPane(function () { if (p) paintOverlay(p); else if (PD.doc) PD.doc.pages.forEach(paintOverlay); }); };   // in every pane: what is drawn in one shows in the others at once
	PD.isDrawn = function (p) { return !!st(p)._rendered; };
	PD.on("imgload", function () { PD.repaint(); });
	PD.zoomTo = function (z) { PD.setZoom(z); };
	/* the current page = the one at the middle of the view */
	PD.trackCurrent = function () {
		if (!PD.doc) return; var v = V.el, mid = v.getBoundingClientRect().top + v.clientHeight / 2, best = PD.cur, bd = 1e9;
		[].forEach.call(V.pages.children, function (el, i) { var r = el.getBoundingClientRect(), d = Math.abs((r.top + r.bottom) / 2 - mid); if (r.top <= mid && r.bottom >= mid) { bd = -1; best = i; } else if (bd >= 0 && d < bd) { bd = d; best = i; } });
		if (best !== PD.cur) { PD.cur = best; PD.curMoved(); }
	};
	PD.curMoved = function () { [].forEach.call(V.pages.children, function (el, i) { el.classList.toggle("is-cur", i === V.cur); }); PD.emit("pane", V); if (V === A) PD.emit("cur"); };
	// a far jump goes straight there (a smooth scroll past hundreds of pages started drawing each of them)
	PD.goPage = function (i) { var el = V.pages.children[i]; if (el) { V.el.scrollTo({ top: el.offsetTop, behavior: Math.abs(i - PD.cur) > 3 ? "auto" : "smooth" }); PD.cur = i; PD.curMoved(); } };

	/* ---------- annotation helpers ---------- */
	PD.addAnnot = function (p, a, noSelect) { a.id = a.id || M.newId("a"); p.annots.push(a); if (!noSelect) PD.sel = { page: p.id, id: a.id }; PD.repaint(p); return a; };
	PD.removeSel = function () { var a = PD.selAnnot(); if (!a) return; var p = PD.page(PD.sel.page); p.annots = p.annots.filter(function (x) { return x.id !== a.id; }); PD.sel = null; PD.repaint(p); PD.commit(); PD.emit("sel"); };
	PD.select = function (p, a) { var old = PD.sel && PD.page(PD.sel.page); PD.sel = a ? { page: p.id, id: a.id } : null; if (old) PD.repaint(old); if (p) PD.repaint(p); PD.emit("sel"); };

	/* ---------- dialogs ---------- */
	PD.dialog = function (html, onClose) { var m = $("pd-modal"), d = $("pd-dlg"); d.innerHTML = html; m.hidden = false; PD._onClose = onClose || null; };
	PD.closeDialog = function () { var m = $("pd-modal"); m.hidden = true; $("pd-dlg").innerHTML = ""; if (PD._onClose) { var f = PD._onClose; PD._onClose = null; f(); } };
	$("pd-modal").addEventListener("mousedown", function (e) { if (e.target === this && !PD.noBackdropClose) PD.closeDialog(); });
	window.addEventListener("beforeunload", function (e) { if (!window.__mesCloudLeaving && (PD.anyDirty ? PD.anyDirty() : PD.dirty)) { e.preventDefault(); e.returnValue = ""; } });
})();
