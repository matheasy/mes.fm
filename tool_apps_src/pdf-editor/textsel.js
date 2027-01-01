/* Select and copy the PDF's own text (2026-11-28): in the Select tool the invisible text layer (PD.textLayer, one span per line,
   built in app.js for Read aloud / Find) takes the mouse, so you can drag over the page's text or double-click a word like in any
   PDF viewer, no Edit text needed. A small bar then offers Copy and Highlight (the highlight is an ordinary highlight box per line,
   so it can be moved, recoloured, undone and is saved into the PDF). Ctrl/Cmd+C works as usual. Scanned PDFs (pictures of pages)
   have no text layer, so nothing changes there. */
(function () {
	"use strict";
	var PD = window.PD; if (!PD) return;
	var $ = PD.$, root = $("pd");

	/* every page that gets drawn also gets its text layer, so text is selectable without pressing anything first */
	PD.on("rendered", function (p) { if (PD.textLayer) PD.textLayer(p); });
	PD.on("open", function () { hideBar(); });
	function sync() { root.classList.toggle("pd-tsel", PD.tool === "select"); if (PD.tool !== "select") hideBar(); }
	var setTool = PD.setTool; PD.setTool = function (id) { setTool(id); sync(); };
	sync();

	/* the bar */
	var bar = document.createElement("div"); bar.className = "pd-selbar"; bar.hidden = true;
	bar.innerHTML = '<button type="button" data-a="copy">⧉ Copy</button><button type="button" data-a="hl">▨ Highlight</button>';
	root.appendChild(bar);
	function hideBar() { bar.hidden = true; }
	function selRange() {
		var s = window.getSelection(); if (!s || s.isCollapsed || !s.rangeCount) return null;
		var r = s.getRangeAt(0), n = r.commonAncestorContainer; n = n.nodeType === 1 ? n : n.parentNode;
		if (!n || !n.closest || !n.closest(".pd-pages")) return null;
		var a = r.startContainer.parentNode, b = r.endContainer.parentNode;
		if (!(a.closest && a.closest(".pd-tl")) && !(b.closest && b.closest(".pd-tl"))) return null;
		return String(s).trim() ? r : null;
	}
	function showBar() {
		var r = selRange(); if (!r || PD.tool !== "select") { hideBar(); return; }
		var rs = r.getClientRects(), last = rs[rs.length - 1]; if (!last) { hideBar(); return; }
		var box = root.getBoundingClientRect(); bar.hidden = false;
		var x = Math.min(box.right - bar.offsetWidth - 6, Math.max(box.left + 6, last.right - bar.offsetWidth / 2)), y = last.bottom + 8;
		if (y + bar.offsetHeight > box.bottom - 6) y = rs[0].top - bar.offsetHeight - 8;
		bar.style.left = (x - box.left) + "px"; bar.style.top = (y - box.top) + "px";
	}
	var t = 0;
	document.addEventListener("selectionchange", function () { clearTimeout(t); t = setTimeout(function () { if (!selRange()) hideBar(); }, 60); });
	$("pd-split").addEventListener("pointerup", function () { setTimeout(showBar, 10); });
	$("pd-split").addEventListener("keyup", function (e) { if (e.shiftKey) showBar(); });
	PD.on("scroll", function () { if (!bar.hidden) showBar(); });
	bar.addEventListener("pointerdown", function (e) { e.preventDefault(); });   // keep the selection while pressing the bar
	bar.addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return;
		var r = selRange(); if (!r) { hideBar(); return; }
		if (b.dataset.a === "copy") copy(r); else highlight(r);
	});

	/* copy: lines of the PDF become lines of text */
	function textOf(r) {
		var out = [], spans = [].slice.call(PD.paneOf(r.startContainer).pages.querySelectorAll(".pd-tl span")).filter(function (sp) { return r.intersectsNode(sp); });
		spans.forEach(function (sp) {
			var s = sp.textContent, a = 0, z = s.length;
			if (sp.contains(r.startContainer)) a = r.startOffset; if (sp.contains(r.endContainer)) z = r.endOffset;
			out.push(s.slice(a, z).replace(/\s+$/, ""));
		});
		return out.join("\n").trim() || String(window.getSelection()).trim();
	}
	function copy(r) {
		var txt = textOf(r);
		var done = function () { PD.toast("Copied " + (txt.length > 40 ? txt.length + " characters" : "“" + txt + "”")); };
		if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, fallback); else fallback();
		function fallback() { var ta = document.createElement("textarea"); ta.value = txt; ta.style.cssText = "position:fixed;left:-9999px"; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); done(); } catch (x) { PD.toast("Press Ctrl+C to copy"); } ta.remove(); }
	}
	document.addEventListener("copy", function (e) {   // Ctrl/Cmd+C: same line breaks as the Copy button
		var r = selRange(); if (!r || !e.clipboardData) return;
		e.clipboardData.setData("text/plain", textOf(r)); e.preventDefault();
	});

	/* highlight: one box per line part, in PDF coordinates */
	function highlight(r) { PD.inPane(PD.paneOf(r.startContainer), function () { highlightIn(r); }); }
	function highlightIn(r) {
		var col = (PD.S && PD.S.prefs && PD.S.prefs.hl && PD.S.prefs.hl.color) || "#ffeb3b", touched = {}, n = 0;
		[].slice.call(r.getClientRects()).forEach(function (cr) {
			if (cr.width < 2 || cr.height < 2) return;
			var el = document.elementFromPoint(cr.left + cr.width / 2, cr.top + cr.height / 2), pe = el && el.closest && el.closest(".pd-page");
			if (!pe) { var pages = PD.view().querySelectorAll(".pd-page"); for (var i = 0; i < pages.length; i++) { var b = pages[i].getBoundingClientRect(); if (cr.top >= b.top - 2 && cr.bottom <= b.bottom + 2) { pe = pages[i]; break; } } }
			var p = pe && PD.page(pe.dataset.id); if (!p) return;
			var vp = PD.vp(p), pr = pe.getBoundingClientRect(), a = vp.toPdf(cr.left - pr.left, cr.top - pr.top), z = vp.toPdf(cr.right - pr.left, cr.bottom - pr.top);
			var x = Math.min(a[0], z[0]), y = Math.min(a[1], z[1]), w = Math.abs(a[0] - z[0]), h = Math.abs(a[1] - z[1]);
			if (w < 0.5 || h < 0.5) return;
			PD.addAnnot(p, { t: "rect", fill: col, stroke: null, sw: 0, alpha: 0.38, x: x, y: y, w: w, h: h }, true); touched[p.id] = p; n++;
		});
		if (!n) return;
		Object.keys(touched).forEach(function (k) { PD.repaint(touched[k]); });
		PD.commit(); window.getSelection().removeAllRanges(); hideBar();
		PD.toast("Highlighted. Undo with Ctrl+Z; click it with Select to move or recolour it.");
	}
})();
