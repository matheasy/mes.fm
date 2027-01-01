/* MES PDF Editor -- mes.fm/pdf (wiring: files, drag and drop, zoom, keyboard, window mode). The work is in core.js / tools.js / sign.js / export.js (global PD, helpers in lib.js as PDM). */
(function () {
	"use strict";
	var PD = window.PD, M = PD.M, $ = PD.$, root = $("pd");
	if (!root) return;
	PD.init.buildTools(); PD.init.bindPointer(); PD.init.bindThumbs(); PD.setTool("select");
	// a Word or text file goes to the Word Viewer / Text Viewer (window.MESLinkOpen, /main_js/link-open.js)
	function openFile(f) {
		if (!f) return; var LK = window.MESLinkOpen;
		if (!/pdf/i.test(f.type) && !/\.pdf$/i.test(f.name)) {
			var k = LK ? LK.kindOf(f.name, f.type) : "other";
			if (k === "docx" || k === "text") return LK.sendTo(k, f, { busy: !!PD.doc });
			return PD.toast("Please choose a PDF file", 3000);
		}
		return PD.open(f);   // a PDF opened while another is open goes into a new tab (tabs.js)
	}
	["pd-open", "pd-e-open"].forEach(function (id) { $(id).addEventListener("click", function () { $("pd-file").click(); }); });
	async function openFiles(list) { list = [].slice.call(list || []); for (var i = 0; i < list.length; i++) await openFile(list[i]); }
	$("pd-file").addEventListener("change", function () { var l = [].slice.call(this.files); this.value = ""; openFiles(l); });
	$("pd-addfile").addEventListener("change", function () { if (this.files[0]) PD.addPdf(this.files[0]); this.value = ""; });
	$("pd-e-blank").addEventListener("click", function () { PD.newBlank(); });
	$("pd-imgfile").addEventListener("change", async function () { var f = this.files[0]; this.value = ""; if (!f || !PD.doc) return; var r = await PD.loadImageFile(f); if (r) { PD.setTool("image"); PD.armed = { kind: "img", id: r.id, w: r.w, h: r.h }; PD.buildOpts(); PD.toast("Click where the picture should go", 3000); } });
	/* open from a link: the empty-page box, the "From link" button, a link pasted anywhere, or ?url= (MESLinkOpen in /main_js/link-open.js) */
	var LO = window.MESLinkOpen;
	function linkNote(msg, warn) { var n = $("pd-linknote"); if (!n) return; n.hidden = !msg; n.textContent = msg || ""; n.classList.toggle("is-warn", !!warn); }
	async function openLink(raw) {
		if (!LO) return PD.toast("Could not load the link opener");
		PD.busy(true, "Fetching the PDF..."); $("pd-linkgo").disabled = true;
		try { var f = await LO.get(raw, { kind: "pdf", onStatus: function (m) { linkNote(m); $("pd-st-doc").textContent = m; } }); PD.busy(false); linkNote(""); if (f.mesKind && f.mesKind !== "pdf") { await LO.sendTo(f.mesKind, f, { busy: false }); return; } await PD.open(f); PD.toast(f.mesVia === "mes" ? "Opened (fetched through mes.fm, no copy kept)" : "Opened from " + f.mesHost, 3500); }
		catch (e) { PD.busy(false); var m = (e && e.message || String(e)) + " You can also download the PDF and drop it here."; linkNote(m, true); PD.toast(m, 7000); }
		finally { $("pd-linkgo").disabled = false; }
	}
	$("pd-linkform").addEventListener("submit", function (e) { e.preventDefault(); openLink($("pd-link").value); });
	$("pd-openlink").addEventListener("click", function () {
		PD.dialog('<h3 style="margin:0 0 .6em">Open a PDF from a link</h3><form id="pd-dlink" autocomplete="off" style="display:flex;gap:.5em;flex-wrap:wrap"><input type="url" id="pd-dlinkin" class="pd-link" placeholder="https://..." aria-label="Link to a PDF" style="flex:1;min-width:14em" spellcheck="false"><button type="submit" class="pd-btn pd-btn--primary">Open</button><button type="button" class="pd-btn" id="pd-dlinkx">Cancel</button></form><p style="margin:.7em 0 0;opacity:.8;font-size:.92em">Tip: you can also just paste a link anywhere on this page. Google Docs, Drive and Dropbox links work when shared publicly. Files over 4.4 MB from sites that block other sites have to be downloaded first.</p>');
		var i = $("pd-dlinkin"); setTimeout(function () { i.focus(); }, 30);
		$("pd-dlinkx").onclick = function () { PD.closeDialog(); };
		$("pd-dlink").onsubmit = function (e) { e.preventDefault(); var v = i.value; PD.closeDialog(); openLink(v); };
	});
	document.addEventListener("paste", function (e) {
		var t = e.target; if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName) || (t && t.isContentEditable) || (PD.isEditing && PD.isEditing())) return;
		var cd = e.clipboardData, txt = cd && cd.getData("text/plain"); if (cd && cd.files && cd.files.length) return;
		if (LO && LO.looksLikeLink(txt) && (!PD.doc || /\.pdf(\?|#|$)/i.test(txt) || /docs\.google\.com|drive\.google\.com|dropbox\.com/i.test(txt))) { e.preventDefault(); e.stopImmediatePropagation(); openLink(txt.trim()); }
	}, true);
	// a file handed over by another MES page (?handoff=) or the MES Read Aloud extension (?ext=&k=), else ?url=
	if (LO) LO.receive().then(function (f) {
		if (f) { PD.open(f).then(function () { if (f.mesFromExt) PD.toast("Opened from MES Read Aloud. Press Read aloud to listen.", 5000); }); return; }
		if (LO.fromQuery()) { var q0 = LO.fromQuery(); $("pd-link").value = q0; openLink(q0); }
	}, function (e) { linkNote(e.message, true); PD.toast(e.message, 7000); });
	/* drag and drop: a PDF opens, a picture is placed on the page under the pointer */
	var view = $("pd-split"), depth = 0;
	function hasFiles(e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") >= 0; }
	view.addEventListener("dragenter", function (e) { if (hasFiles(e)) { depth++; view.classList.add("is-over"); } }); view.addEventListener("dragleave", function () { depth = Math.max(0, depth - 1); if (!depth) view.classList.remove("is-over"); });
	view.addEventListener("dragover", function (e) { if (hasFiles(e)) e.preventDefault(); });
	view.addEventListener("drop", async function (e) {
		depth = 0; view.classList.remove("is-over"); if (!hasFiles(e)) return; e.preventDefault(); var f = e.dataTransfer.files[0]; if (!f) return;
		var pdfs = [].filter.call(e.dataTransfer.files, function (x) { return /pdf/i.test(x.type) || /\.pdf$/i.test(x.name); }); if (pdfs.length) return openFiles(pdfs);   // several PDFs dropped: one tab each
		if (/^image\//.test(f.type) && PD.doc) { PD.activate(PD.paneOf(e.target)); var pe = e.target.closest && e.target.closest(".pd-page"), p = (pe && PD.page(pe.dataset.id)) || PD.doc.pages[PD.cur], x = p.x0 + p.W / 2, y = p.y0 + p.H / 2; if (pe) { var r = pe.getBoundingClientRect(), pt = PD.vp(p).toPdf(e.clientX - r.left, e.clientY - r.top); x = pt[0]; y = pt[1]; } var im = await PD.loadImageFile(f); if (im) PD.placeImage(p, x, y, im.id, im.w, im.h, "img"); }
	});
	document.addEventListener("paste", async function (e) {
		if (!PD.doc || PD.isEditing() || (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) return; var cd = e.clipboardData, f = null; if (cd && cd.files) for (var i = 0; i < cd.files.length; i++) if (/^image\//.test(cd.files[i].type)) { f = cd.files[i]; break; }
		if (f) { e.preventDefault(); var p = PD.doc.pages[PD.cur], im = await PD.loadImageFile(f); if (im) PD.placeImage(p, p.x0 + p.W / 2, p.y0 + p.H / 2, im.id, im.w, im.h, "img"); } else if (PD.hasClip()) { e.preventDefault(); PD.pasteClip(); }
	});
	/* undo / redo / history */
	$("pd-undo").onclick = function () { PD.endEdit(); PD.undo(); }; $("pd-redo").onclick = function () { PD.endEdit(); PD.redo(); };
	function histBtns() { $("pd-undo").disabled = !PD.hist.canUndo(); $("pd-redo").disabled = !PD.hist.canRedo(); } PD.on("history", histBtns); PD.on("open", histBtns);
	PD.on("open", function () { PD.setTool("select"); PD.status(); });   // no automatic Full window: the Standard / Wide / Theatre switch and the sidebar stay available (Full window is one click away, key F)
	PD.on("sel", function () { var a = PD.selAnnot(); $("pd-st-sel").textContent = a ? "Selected: " + a.t : ""; });
	/* zoom */
	$("pd-zin").onclick = function () { PD.setZoom(M.zoomStep(PD.zoom, 1)); }; $("pd-zout").onclick = function () { PD.setZoom(M.zoomStep(PD.zoom, -1)); }; $("pd-zoom").onclick = function () { var z = PD.fitWidth(); if (!z) return; if (Math.abs(PD.zoom - z) < 0.01) PD.setZoom(1); else { PD.setZoom(z); PD.fitMode = true; } };
	view.addEventListener("wheel", function (e) { if (!(e.ctrlKey || e.metaKey) || !PD.doc) return; e.preventDefault(); PD.activate(PD.paneOf(e.target)); PD.setZoom(PD.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), { x: e.clientX, y: e.clientY }); }, { passive: false });
	PD.on("scroll", function (v) { clearTimeout(v.scrollT); v.scrollT = setTimeout(function () { if (!v.dead) PD.inPane(v, PD.trackCurrent); }, 80); PD.detailSoon(); });
	var rz; window.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(refit, 200); });
	/* page list and window mode */
	function showThumbs() { var on = PD.thumbsOn(); $("pd-thumbbtn").setAttribute("aria-pressed", String(on)); $("pd-thumbs").classList.toggle("is-off", !on || !PD.doc); }
	// the page list has its own on/off choice on a phone (off by default there, on by default on a computer)
	$("pd-thumbbtn").onclick = function () { var on = !PD.thumbsOn(); if (root.classList.contains("pd-compact")) PD.S.thumbsM = on; else PD.S.thumbs = on; PD.saveS(); showThumbs(); if (on) PD.layout(); }; showThumbs(); PD.on("open", showThumbs);
	function winLabel(on) { var b = $("pd-winbtn"); b.innerHTML = on ? '<span aria-hidden="true">&#10005;</span><span class="pd-lbl"> Exit full window</span><span class="pd-wsl"> Exit</span>' : '<span aria-hidden="true">&#10530;</span><span class="pd-lbl"> Full window</span><span class="pd-wsl"> Full</span>'; b.title = on ? "Back to the normal page (F or Esc)" : "Fill the browser window (F)"; }
	function toggleWin(auto) { var on = !root.classList.contains("pd-win"); root.classList.toggle("pd-win", on); document.documentElement.classList.toggle("pd-win-on", on); $("pd-winbtn").setAttribute("aria-pressed", String(on)); winLabel(on); if (!auto) { PD.S.win = on; PD.saveS(); } if (PD.doc) setTimeout(refit, 80); }
	$("pd-winbtn").onclick = function () { var was = root.classList.contains("pd-win"); toggleWin(); if (was && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {}); }; winLabel(false);
	// phones: a big "use the whole screen" bar above the editor (the top row's own button scrolls out of sight); on touch screens it also asks for real full screen so the browser's bars go away
	$("pd-fullstrip").onclick = function () {
		if (!root.classList.contains("pd-win")) toggleWin();
		var touch = window.matchMedia && matchMedia("(pointer: coarse)").matches, el = document.documentElement;
		if (touch && !document.fullscreenElement && el.requestFullscreen) el.requestFullscreen({ navigationUI: "hide" }).catch(function () {});
	};
	document.addEventListener("fullscreenchange", function () { if (!document.fullscreenElement && root.classList.contains("pd-win") && root.classList.contains("pd-compact") && PD.doc) setTimeout(refit, 80); });
	/* Read mode: the editing tools go away and only the pages are left. A PDF of more than 150 pages opens in it unless you have
	   chosen otherwise (the button's last choice is remembered). Picking a tool, or pressing M or the button, goes back to editing. */
	var BIG = 150;
	function readMode(on, save) {
		root.classList.toggle("pd-readmode", on); $("pd-readbtn").setAttribute("aria-pressed", String(on)); $("pd-readbtn").querySelector(".pd-lbl").textContent = on ? " Edit" : " Read mode";
		$("pd-readbtn").title = on ? "Back to editing: show the tools (M)" : "Read mode: hide the editing tools and just read. Big PDFs open in it (M)";
		if (on && PD.tool !== "select") PD.setTool("select"); if (save) { PD.S.read = on; PD.saveS(); } if (PD.doc) setTimeout(refit, 60);
	}
	PD.readMode = readMode; PD.isReading = function () { return root.classList.contains("pd-readmode"); };
	$("pd-readbtn").onclick = function () { readMode(!PD.isReading(), true); };
	// the browser's own viewer (PDFium in Chrome / Brave / Edge, pdf.js in Firefox) draws some big PDFs much faster; it gets the file as opened, without edits made here
	$("pd-nativebtn").onclick = function () {
		var d = PD.doc, s = d && d.srcs[0]; if (!s) return PD.toast("Open a PDF first");
		if (PD.dirty && !window.confirm("The browser's viewer shows the PDF as it was opened, without the changes made here. Open it?")) return;
		var url = URL.createObjectURL(new Blob([s.bytes], { type: "application/pdf" })), w = window.open(url + "#page=" + ((d.pages[PD.cur] && d.pages[PD.cur].src === 0 ? d.pages[PD.cur].index : 0) + 1), "_blank");
		if (!w) PD.toast("Your browser blocked the new tab. Allow pop-ups for mes.fm, or press Download PDF and open the file.", 6000);
		setTimeout(function () { URL.revokeObjectURL(url); }, 120000);
	};
	PD.on("open", function () { if (PD.switching) return; var n = PD.doc ? PD.doc.pages.length : 0, on = PD.S.read === true || (PD.S.read == null && n > BIG); readMode(on); if (on && PD.S.read == null) PD.toast("A big PDF: opened in Read mode. Press Edit (top right) for the tools.", 5000); });
	// choosing a tool any other way (keyboard, a sign button...) leaves Read mode
	var setTool0 = PD.setTool; PD.setTool = function (id) { setTool0(id); if (id !== "select" && PD.isReading()) readMode(false); };
	/* Dark pages (saved with the other settings) */
	function darkPages(on, save) { root.classList.toggle("pd-darkpg", on); var b = $("pd-darkbtn"); b.setAttribute("aria-pressed", String(on)); b.innerHTML = on ? "&#9680; Light pages" : "&#9680; Dark pages"; if (save) { PD.S.dark = on; PD.saveS(); } if (PD.doc) PD.doc.pages.forEach(function (p) { PD.repaint(p); }); }
	$("pd-darkbtn").onclick = function () { darkPages(!root.classList.contains("pd-darkpg"), true); }; darkPages(!!PD.S.dark);
	$("pd-book").onclick = async function () { if (!PD.doc) return PD.toast("Open a PDF first"); try { var r = await PD.exportBytes({ flatten: PD.hasBlack(), dpi: 150 }); await window.MESLinkOpen.sendTo("audiobook", new File([r.bytes], PD.doc.name || "document.pdf", { type: "application/pdf" }), { busy: true }); } catch (e) { PD.toast("Could not hand the PDF over: " + ((e && e.message) || e)); } };
	if (window.Capacitor || /Electron/.test(navigator.userAgent)) $("pd-book").style.display = "none"; // the page is not inside the apps
	$("pd-print").onclick = function () { PD.printPdf(); }; $("pd-export").onclick = function () { PD.exportDialog(); };
	PD.fitMode = true; var oz = PD.setZoom; PD.setZoom = function (z) { PD.fitMode = false; oz.apply(PD, arguments); };
	// a refit (window mode, width mode, sidebar, resize) keeps the zoom in 'fit width' mode; only the person's own zoom choice turns it off
	function refit() { if (PD.doc) PD.eachPane(function () { if (!PD.fitMode) return; var z = PD.fitWidth(); if (z && Math.abs(z - PD.zoom) > 0.01) { oz.call(PD, z); PD.fitMode = true; } }); }
	/* keyboard */
	document.addEventListener("keydown", function (e) {
		if (!PD.doc && !(e.ctrlKey || e.metaKey)) return; var t = e.target, typing = t && /INPUT|TEXTAREA|SELECT/.test(t.tagName); if (typing || PD.isEditing() || !$("pd-modal").hidden) { if (e.key === "Escape" && !$("pd-modal").hidden) PD.closeDialog(); return; }
		var k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
		if (mod && k === "z") { e.preventDefault(); e.shiftKey ? PD.redo() : PD.undo(); return; } if (mod && k === "y") { e.preventDefault(); PD.redo(); return; }
		if (mod && k === "d") { e.preventDefault(); PD.duplicateSel(); return; } if (mod && k === "c") { if (PD.copySel()) e.preventDefault(); return; } if (mod && k === "x") { if (PD.cutSel()) e.preventDefault(); return; } if (mod && e.code === "KeyS" && e.altKey === e.shiftKey) { /* Save = Ctrl / Cmd + S, Save as = Ctrl / Cmd + Alt + Shift + S; Cmd + Shift + S belongs to MES Screenshot */ e.preventDefault(); PD.endEdit(); if (!PD.doc) return; if (PD.saveOther && PD.saveOther(e.shiftKey)) return; if (!e.shiftKey && cloud && cloud.save(PD.doc)) return; if (PD.pickHome || (PD.doc.home && !e.shiftKey)) { PD.saveHome(e.shiftKey); return; } PD.exportDialog(); return; } if (mod && k === "p") { if (PD.doc) { e.preventDefault(); PD.printPdf(); } return; } if (mod && k === "o") { e.preventDefault(); $("pd-file").click(); return; } if (mod) return;
		if (e.key === "Delete" || e.key === "Backspace") { if (PD.selAnnot()) { e.preventDefault(); PD.removeSel(); } return; }
		if (e.key === "Escape") { if (PD.selAnnot()) PD.select(null, null); else if (PD.tool !== "select") PD.setTool("select"); else if (root.classList.contains("pd-win")) toggleWin(); return; }
		var step = e.shiftKey ? 10 : 1, mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key]; if (mv && PD.nudge(mv[0], mv[1])) { e.preventDefault(); return; }
		if (k === "+" || k === "=") { PD.setZoom(M.zoomStep(PD.zoom, 1)); return; } if (k === "-") { PD.setZoom(M.zoomStep(PD.zoom, -1)); return; } if (k === "0") { var z = PD.fitWidth(); if (z) PD.setZoom(z); return; } if (/^[1-4]$/.test(k) && !e.altKey) { PD.setSplit(["1", "2h", "2v", "4"][k - 1]); return; } if (k === "f") { toggleWin(); return; } if (k === "d") { darkPages(!root.classList.contains("pd-darkpg"), true); return; } if (k === "m") { readMode(!PD.isReading(), true); return; }
		if (!PD.isReading()) PD.TOOLS.forEach(function (tl) { if (tl.key === k && PD.doc) PD.setTool(tl.id); });
	});
	/* the width mode (Standard / Wide / Theatre), the sidebar and Full window all change the room: keep a fit-to-width zoom fitted */
	if (window.ResizeObserver) { var ro, last = 0; new ResizeObserver(function () { var w = view.clientWidth; if (Math.abs(w - last) < 4) return; last = w; clearTimeout(ro); ro = setTimeout(refit, 150); }).observe(view); PD.on("panes", function () { if (ra && ra.v && ra.v.dead && window.MESReadAloud) window.MESReadAloud.stop(); }); }
	/* ---- read aloud: the MES Read Aloud engine (main_js/site-read-aloud.js, the browser extension's reader) reads the PDF's own text.
	   Each page gets an invisible text layer (one span per line, from pdf.js getTextContent grouped by PDM.groupText), laid out at zoom 1
	   and scaled with the page, so the word being read is highlighted on the page itself. Reading starts at the page you are on. Text you
	   added with the tools is not read (only the PDF's own text). The header's speaker button uses the same source (window.__mesraSource). */
	var measureCtx = document.createElement("canvas").getContext("2d");
	/* p._lines (pdf.js getTextContent grouped into lines) is kept per page: small, and it saves asking pdf.js again */
	async function pageLines(p) {
		if (!p._lines) { if (!p._linesP) p._linesP = p.proxy.getTextContent().then(function (tc) { return M.readLines(tc.items, tc.styles); }, function () { return []; }); p._lines = await p._linesP; p._linesP = null; }
		return p._lines;
	}
	async function textLayer(p) {
		var pn = PD.pane(); if (!PD.pageEl(p) || p.blank || !p.proxy) return 0;
		if (!p._lines) await pageLines(p);
		return pn.dead ? 0 : PD.inPane(pn, function () { return layerOf(p); });
	}
	function layerOf(p) {
		var el = PD.pageEl(p); if (!el) return 0;
		var tl = el.querySelector(".pd-tl");
		if (!tl || tl._key !== (p.rot0 + p.rot)) {
			if (tl) tl.remove();
			var vp = PD.vp(p, 1); tl = document.createElement("div"); tl.className = "pd-tl"; tl._key = p.rot0 + p.rot;
			tl.style.width = vp.width + "px"; tl.style.height = vp.height + "px"; tl.setAttribute("aria-hidden", "false");
			var q = (p.rot0 + p.rot) % 180 === 90;
			p._lines.forEach(function (l, li) {
				var a = vp.toView(l.x, l.y - 0.22 * l.size), b = vp.toView(l.x + l.w, l.y + 0.88 * l.size), x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(a[0] - b[0]), h = Math.abs(a[1] - b[1]);
				if (w < 1 || h < 1) return;
				var sp = document.createElement("span"), fs = (q ? w : h) * 0.9; sp.textContent = l.text + " "; sp._li = li;   // the space keeps the last word of a line apart from the next line's first
				measureCtx.font = fs + "px sans-serif"; var mw = measureCtx.measureText(l.text).width || 1;
				sp.style.cssText = "left:" + x + "px;top:" + y + "px;font-size:" + fs + "px;height:" + (q ? w : h) + "px;transform:" + (q ? "translate(" + w + "px,0) rotate(90deg) " : "") + "scaleX(" + ((q ? h : w) / mw) + ")";
				tl.appendChild(sp);
			});
			el.appendChild(tl);
		}
		tl.style.transform = "scale(" + PD.zoom + ")";
		return tl.childNodes.length;
	}
	PD.textLayer = textLayer;
	/* Text layers are only kept where they are needed (2026-12-04: Read aloud on a 1,356-page book built one for every page, 64,000+ spans
	   that were never removed, and zooming then took over a second): pages that are drawn (Select text), the pages Read aloud is reading
	   (PD.tlKeep.read) and the pages round the current Find hit (PD.tlKeep.find). Everything else is dropped, a moment after pages change. */
	PD.tlKeep = { read: [], find: [] };
	function tlSweep() {
		if (!PD.doc) return; var keep = PD.tlKeep.read.concat(PD.tlKeep.find);
		PD.eachPane(function (v) { v.pages.querySelectorAll(".pd-tl").forEach(function (tl) {
			var p = PD.page(tl.parentNode.dataset.id); if (!p || (!PD.isDrawn(p) && keep.indexOf(p) < 0)) tl.remove();
		}); });
	}
	var sweepT = 0; PD.tlSweep = function () { clearTimeout(sweepT); sweepT = setTimeout(tlSweep, 400); };
	PD.on("rendered", PD.tlSweep);
	PD.on("layout", function () { if (PD.doc) PD.eachPane(function (v) { v.pages.querySelectorAll(".pd-tl").forEach(function (tl) { var p = PD.page(tl.parentNode.dataset.id); if (!p || tl._key !== (p.rot0 + p.rot)) tl.remove(); else tl.style.transform = "scale(" + PD.zoom + ")"; }); }); });
	function startPage() {
		var p = PD.doc && PD.doc.pages[Math.max(0, PD.cur)], v = PD.view().getBoundingClientRect();
		if (PD.doc) for (var i = 0; i < PD.doc.pages.length; i++) { var el = PD.pageEl(PD.doc.pages[i]); if (el && el.getBoundingClientRect().bottom > v.top + 40) { p = PD.doc.pages[i]; break; } }
		return Math.max(0, PD.doc.pages.indexOf(p));
	}
	/* Read aloud reads a few pages at a time: the reader asks for more (window.__mesraSource.more) when it reaches the end of what it has,
	   and the pages it has finished lose their text layer. The next pages' text is fetched from pdf.js in the background while it reads. */
	var RA_LINES = 90, RA_MAXP = 4, RA_SCAN = 40, ra = null;
	async function raWindow(from) {
		var pages = PD.doc.pages, got = [], n = 0, scanned = 0, i = from;
		while (i < pages.length && got.length < RA_MAXP && scanned < RA_SCAN && (n < RA_LINES || !got.length)) {
			var p = pages[i++]; scanned++;
			if (p.blank || !p.proxy) continue;
			var k = (await pageLines(p)).length; if (!k) continue;
			got.push(p); n += k;
		}
		return { pages: got, next: i };
	}
	function raIn(fn) { return PD.inPane(ra && ra.v && !ra.v.dead ? ra.v : PD.active(), fn); }   // it stays in the view where it was started
	async function raUse(w) {
		var old = PD.tlKeep.read; PD.tlKeep.read = w.pages; ra.next = w.next; var n = 0;
		for (var j = 0; j < w.pages.length; j++) n += await raIn(function () { return textLayer(w.pages[j]); });
		if (old.length) tlSweep();
		for (var k = w.next; k < Math.min(PD.doc.pages.length, w.next + RA_MAXP); k++) { var p = PD.doc.pages[k]; if (!p.blank && p.proxy && !p._lines) pageLines(p); }   // read ahead, no DOM
		return n;
	}
	window.__mesraSource = {
		roots: function () {
			if (!PD.doc) return [];
			if (!ra) {   // the header's speaker button: start from the drawn pages from the one in view on (they already have their layer); more follows
				var from = startPage(), got = [];
				for (var i = from; i < PD.doc.pages.length && got.length < RA_MAXP; i++) { var pg = PD.doc.pages[i], e = PD.pageEl(pg); if (e && e.querySelector(".pd-tl")) got.push(pg); else if (got.length) break; }
				ra = { v: PD.pane(), next: got.length ? PD.doc.pages.indexOf(got[got.length - 1]) + 1 : from }; PD.tlKeep.read = got;
			}
			return raIn(function () { return PD.tlKeep.read.map(function (p) { var el = PD.pageEl(p); return el && el.querySelector(".pd-tl"); }).filter(Boolean); });
		},
		start: function () { return null; },
		more: async function () {
			if (!ra || !PD.doc) return false;
			while (ra.next < PD.doc.pages.length) { var w = await raWindow(ra.next); if (!ra) return false; if (w.pages.length) return (await raUse(w)) > 0; ra.next = w.next; }
			return false;
		},
		stop: function () { ra = null; PD.tlKeep.read = []; PD.tlSweep(); }
	};
	var raLoading = false, raBtn = $("pd-read");
	async function readAloud() {
		if (!PD.doc) { PD.toast("Open a PDF first"); return; }
		if (window.MESReadAloud && window.MESReadAloud.isActive && window.MESReadAloud.isActive()) { window.MESReadAloud.toggle(); return; }
		if (raLoading) return; raLoading = true; raBtn.setAttribute("aria-busy", "true");
		ra = { next: 0, v: PD.active() }; var n = 0, from = startPage();
		while (from < PD.doc.pages.length && !n) { var w = await raWindow(from); if (!w.pages.length) { from = w.next; if (w.next >= PD.doc.pages.length) break; continue; } n = await raUse(w); from = w.next; }
		if (!n) { ra = null; PD.tlKeep.read = []; raLoading = false; raBtn.removeAttribute("aria-busy"); PD.toast(startPage() > 0 ? "No text to read from this page on. Scroll up to read earlier pages." : "This PDF has no text to read: it is probably a scan (pictures of pages). mes.fm/image-to-text can read text from a picture.", 6000); return; }
		var go = function () { raLoading = false; raBtn.removeAttribute("aria-busy"); if (window.MESReadAloud) window.MESReadAloud.read(); };
		if (window.MESReadAloud) { go(); return; }
		var sc = document.createElement("script"); sc.src = "/main_js/site-read-aloud.js?v=2"; sc.onload = go;
		sc.onerror = function () { raLoading = false; raBtn.removeAttribute("aria-busy"); PD.toast("Read aloud could not load. Check your connection and try again."); };
		document.head.appendChild(sc);
	}
	raBtn.onclick = readAloud;
	document.addEventListener("keydown", function (e) { if (e.altKey && e.shiftKey && e.code === "KeyR" && PD.doc) { e.preventDefault(); readAloud(); } });
	PD.on("open", function () { if (window.MESReadAloud) window.MESReadAloud.stop(); ra = null; PD.tlKeep.read = []; PD.tlKeep.find = []; });

	/* ---------- ☁ Cloud: open from / keep saved to OneDrive, Dropbox, Google Drive or a synced folder (/main_js/cloud-files.js) ----------
	   A save writes the same PDF as Download (annotations drawn into the pages; comments as PDF notes). Black cover boxes always make a
	   flattened save, like the Download dialog's default, so a redaction never leaves the hidden words in the cloud copy. */
	var cloud = window.MESCloud ? window.MESCloud.attach({
		app: "pdf", folder: "MES Apps/PDF", what: "PDF", defExt: "pdf", btnClass: "pd-btn", before: $("pd-name"), replaces: true, toast: function (m) { PD.toast(m, 3500); },
		exts: [".pdf"],
		accept: [{ description: "PDF", accept: { "application/pdf": [".pdf"] } }],
		doc: function () { return PD.doc; },
		name: function (d) { return d.name; },
		writeName: function (n) { return /\.pdf$/i.test(n || "") ? n : (n || "document").replace(/\.[A-Za-z0-9]{1,6}$/, "") + ".pdf"; },
		bytes: function (d) {
			if (d !== PD.doc) return Promise.reject(new Error("That PDF is no longer open."));
			if (PD.isEditing()) PD.endEdit();
			var flat = PD.hasBlack();
			return PD.exportBytes({ flatten: flat, dpi: 150 }).then(function (r) { return r.bytes instanceof Uint8Array ? r.bytes : new Uint8Array(r.bytes); });
		},
		open: function (u8, name) { var before = PD.doc; return PD.open(new File([u8], name, { type: "application/pdf" })).then(function () { return PD.doc && PD.doc !== before ? PD.doc : null; }); },
		dirty: function (d) { return d === PD.doc && !!PD.dirty; },
		saved: function (d, name) { if (name && name !== d.name) d.name = name; if (d === PD.doc) PD.dirty = false; PD.status(); }
	}) : null;
	if (cloud) PD.on("history", function () { if (PD.dirty) cloud.changed(PD.doc); });
	PD.on("room", refit);

	/* ---------- phone / small window layout ----------
	   pd-compact (editor under 700px wide, or a window under 560px tall): one short top row, the rarely used buttons move into a bar behind "⋯",
	   small tools, no empty options row, page list off by default; pd-narrow (portrait phone) also puts the tools in a row above the pages.
	   Decided from the editor's own width, so Standard / Wide / Theatre and the sidebar count too. */
	var moreBar = $("pd-morebar"), moreBtn = $("pd-more"), xs = null, compact = null;
	function moveX(on) {
		if (!xs) { xs = [].slice.call(root.querySelectorAll(".pd-top .pd-x")); var cb = document.getElementById("mcl-btn-pdf"); if (cb) xs.splice(1, 0, cb); xs.forEach(function (el) { var m = document.createComment(""); el.parentNode.insertBefore(m, el); el._home = m; }); }
		xs.forEach(function (el) { if (on) moreBar.appendChild(el); else el._home.parentNode.insertBefore(el, el._home.nextSibling); });
	}
	function setMore(open) { moreBar.hidden = !open; moreBtn.setAttribute("aria-expanded", String(open)); }
	moreBtn.onclick = function () { setMore(moreBar.hidden); };
	moreBar.addEventListener("click", function (e) { var b = e.target.closest("button"); if (b && b.id !== "pd-darkbtn" && b.id !== "pd-thumbbtn") setMore(false); });
	// compact: the Full window button sits at the end of the scrolling top row, pinned to its right edge (position:sticky needs it to be a child of the scrolling row itself)
	var winHome = null;
	function placeWin(c) { var b = $("pd-winbtn"), top = root.querySelector(".pd-top"); if (!b || !top) return; if (c) { if (!winHome) winHome = { p: b.parentNode, n: b.nextSibling }; top.appendChild(b); } else if (winHome) { winHome.p.insertBefore(b, winHome.n); } }
	function applyH() { var h = root.classList.contains("pd-compact") ? PD.S.hM : PD.S.h; root.style.height = h && !root.classList.contains("pd-win") ? h + "px" : ""; }
	function measure() {
		var w = root.clientWidth || window.innerWidth, wh = window.innerHeight, c = w < 700 || wh < 560, n = c && w < 620 && wh > w * 0.9;
		root.classList.toggle("pd-narrow", n);
		if (c === compact) { if (PD.splitFit) PD.splitFit(); return; } compact = c; root.classList.toggle("pd-compact", c); moveX(c); placeWin(c); if (!c) setMore(false);
		showThumbs(); applyH(); if (PD.splitFit) PD.splitFit(); if (PD.renderBookmarks) PD.renderBookmarks(); if (PD.doc) { PD.layout(); setTimeout(refit, 60); }
	}
	// on a phone, bring the whole editor into view right under the site's floating bar when a PDF opens
	PD.on("open", function () { if (PD.switching || !root.classList.contains("pd-compact") || root.classList.contains("pd-win")) return; var nav = document.getElementById("compact-nav"), off = nav ? Math.max(nav.offsetHeight, 52) : 0; window.scrollTo({ top: Math.max(0, root.getBoundingClientRect().top + window.scrollY - off - 4), behavior: "smooth" }); });
	measure(); window.addEventListener("resize", measure); window.addEventListener("orientationchange", function () { setTimeout(measure, 250); });
	if (window.ResizeObserver) new ResizeObserver(function () { measure(); }).observe(root);
	var otw = toggleWin; toggleWin = function (auto) { otw(auto); applyH(); setTimeout(measure, 30); };
	/* the grip under the editor: drag to make it taller or shorter (saved; phone and computer separately), double-click goes back to normal */
	var grip = $("pd-grip");
	grip.addEventListener("pointerdown", function (e) {
		e.preventDefault(); grip.setPointerCapture(e.pointerId); var y0 = e.clientY, h0 = root.offsetHeight, key = root.classList.contains("pd-compact") ? "hM" : "h";
		function mv(ev) { var h = Math.round(Math.max(320, Math.min(3000, h0 + ev.clientY - y0))); root.style.height = h + "px"; PD.S[key] = h; }
		function up() { grip.removeEventListener("pointermove", mv); grip.removeEventListener("pointerup", up); grip.removeEventListener("pointercancel", up); PD.saveS(); refit(); }
		grip.addEventListener("pointermove", mv); grip.addEventListener("pointerup", up); grip.addEventListener("pointercancel", up);
	});
	grip.addEventListener("dblclick", function () { PD.S[root.classList.contains("pd-compact") ? "hM" : "h"] = 0; PD.saveS(); applyH(); refit(); });
	grip.addEventListener("keydown", function (e) { var d = e.key === "ArrowDown" ? 40 : e.key === "ArrowUp" ? -40 : 0; if (!d) return; e.preventDefault(); e.stopPropagation(); var key = root.classList.contains("pd-compact") ? "hM" : "h", h = Math.max(320, root.offsetHeight + d); PD.S[key] = h; PD.saveS(); applyH(); });
	PD.tabsInit({ refit: refit, isWin: function () { return root.classList.contains("pd-win"); }, toggleWin: function (auto) { toggleWin(auto); } });
	PD.homeInit(); PD.openInInit(); if (PD.sameInit) PD.sameInit();
	PD.status();
})();
