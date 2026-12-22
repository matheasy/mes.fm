/* MES Photo Editor tools, part 2: text (with label backgrounds), shapes + annotations (arrows, callouts, step badges, highlights, redact), option plumbing. */
(function () {
	"use strict";
	var PE = window.PE, P = window.MESPixel, mk = PE.mk, rgba = PE.rgba;
	PE.optGet = function (id, k) { var t = PE.tools[id]; if (t.optGet) { var ov = t.optGet(k); if (ov !== undefined) return ov; } if (t.optsTarget) { var tg = t.optsTarget(); if (tg) return tg[k]; } return PE.opt[id][k]; };
	PE.optSet = function (id, k, v) { var t = PE.tools[id]; PE.opt[id][k] = v; if (k === "tint") ["marquee", "lasso", "wand"].forEach(function (s) { if (PE.opt[s]) { PE.opt[s].tint = v; PE.emit("opts", s); } }); if (t.optsTarget) { var tg = t.optsTarget(); if (tg && tg !== PE.opt[id]) { if (t.beforeopt) t.beforeopt(k, v); tg[k] = v; if (t.onopt) t.onopt(k, v); } } PE.emit("opts", id); PE.invalidateOverlay(); };

	/* ---------- fonts ---------- */
	PE.FONTS = [["Arial, Helvetica, sans-serif", "Arial"], ["system-ui, -apple-system, 'Segoe UI', sans-serif", "System UI"], ["Verdana, Geneva, sans-serif", "Verdana"], ["'Trebuchet MS', sans-serif", "Trebuchet"], ["Tahoma, sans-serif", "Tahoma"], ["Impact, 'Arial Black', sans-serif", "Impact"], ["Georgia, serif", "Georgia"], ["'Times New Roman', Times, serif", "Times New Roman"], ["'Palatino Linotype', Palatino, serif", "Palatino"], ["'Courier New', Courier, monospace", "Courier New"], ["ui-monospace, Menlo, Consolas, monospace", "Monospace"], ["'Comic Sans MS', 'Comic Neue', cursive", "Comic Sans"], ["'Brush Script MT', cursive", "Brush Script"]];
	/* round 11: texts that used this font file before (a reopened project: older versions stored the file's name, round 10 a letters-only alias) are
	 * pointed at the file again and drawn in it */
	function relinkFontFile(name, fam, v) {
		var F = window.MESFontCat; if (!PE.doc || !F) return; var any = false;
		PE.doc.layers.forEach(function (L) { if (L.type !== "text" || !L.text) return; if (!P.fontFileMatch(F.splitStack(L.text.font), name, fam)) return; L.text.font = v; L._lay = null; L._drawnFont = undefined; PE.renderText(L); L.rev++; any = true; });
		if (any) { PE.invalidate(); PE.emit("layers"); PE.toast("Texts that use \u201c" + name + "\u201d are drawn in it again"); }
	}
	PE.loadFontFile = function (file) {
		// round 10: the label keeps the file's name; the family is a plain identifier every browser accepts in FontFace() and ctx.font (Firefox rejected "8bit Font")
		var name = file.name.replace(/\.[^.]+$/, "").replace(/[^\w \-]/g, "").trim() || "My font", fam = window.MESFontCat ? MESFontCat.safeFamily("MESfile", name) : name.replace(/[^A-Za-z]/g, "") || "MESfile";
		return file.arrayBuffer().then(function (ab) { var ff = new FontFace(fam, ab); return ff.load().then(function () { document.fonts.add(ff); if (PE.fontForget) PE.fontForget(); var v = "'" + fam + "', '" + name.replace(/'/g, "") + "', sans-serif"; relinkFontFile(name, fam, v);   /* the file's own name second: if that font is installed, it is used after a reload too */ PE.FONTS.push([v, name + " (yours)"]); PE.emit("fonts"); PE.optSet("text", "font", v); }); });
	};

	/* ---------- text: edited in place on the canvas, like GIMP ----------
	 * The rendered layer IS what you see while typing: a hidden <textarea> only collects the keys (typing, IME, clipboard, undo inside the box), and the caret,
	 * the selection and the frame are drawn on the overlay from PE.textLayout(L), so they always sit exactly on the letters (also on a rotated or scaled layer).
	 * One edit session = one undo step ("Add text" / "Edit text"), whatever was typed or restyled in between. */
	var te = null, hoverT = null, blinkOn = true, blinkT = 0, tdrag = null, lastDbl = { t: 0, x: 0, y: 0 };
	function editor() { return PE.els.textedit; }
	function locToDoc(L, u, v) { var c = Math.cos(L.rot), s = Math.sin(L.rot), lx = (u - L.canvas.width / 2) * L.sx, ly = (v - L.canvas.height / 2) * L.sy; return { x: L.cx + c * lx - s * ly, y: L.cy + s * lx + c * ly }; }
	/* round 11: the box takes in every drawn pixel too (outline, shadow, overhanging letters, the layer style), not just the text box (P.textFrameBox) */
	function frameOf(L) { var lay = PE.textLayout(L), g = Math.max(2, lay.size * 0.06); return P.textFrameBox(lay, PE.textInkBox ? PE.textInkBox(L) : null, g); }
	/* round 10: ONE box for a text layer: the frame round the words. The Move tool draws its outline, corners and rotate handle on it (not on the
	 * padded layer canvas), so there is no second, bigger box. hx / hy = -1, 0 or 1 across / down the frame -> a point in the image */
	PE.textFramePt = function (L, hx, hy) { var f = frameOf(L); return locToDoc(L, f.u0 + (hx + 1) / 2 * (f.u1 - f.u0), f.v0 + (hy + 1) / 2 * (f.v1 - f.v0)); };
	PE.textFrameCorners = function (L) { return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (q) { var d = PE.textFramePt(L, q[0], q[1]); return [d.x, d.y]; }); };
	PE.textLocToDoc = function (L, u, v) { return locToDoc(L, u, v); };
	function placeEditor() {   // the (invisible) key catcher sits over the text so an IME pop-up opens next to it
		if (!te) return; var L = te.L, ta = editor(), t = L.text, v = PE.view, c = Math.cos(L.rot), s = Math.sin(L.rot), lay = PE.textLayout(L), pad = lay.pad;
		var dp = locToDoc(L, pad, pad), sp = PE.toScreen(dp.x, dp.y), z = v.zoom;
		ta.style.cssText = "display:block;left:0;top:0;transform-origin:0 0;transform:matrix(" + (c * L.sx * z) + "," + (s * L.sx * z) + "," + (-s * L.sy * z) + "," + (c * L.sy * z) + "," + sp.x + "," + sp.y + ");font:" + (t.italic ? "italic " : "") + (t.bold ? "bold " : "") + t.size + "px/" + (t.size * t.lh) + "px " + (window.MESFontCat ? MESFontCat.normStack(t.font) : t.font) + ";text-align:" + t.align + ";white-space:pre-wrap;overflow:hidden;width:" + Math.max(20, lay.mw + 4) + "px;height:" + (lay.lhp * lay.lines.length + t.size * 0.2) + "px;letter-spacing:" + (t.ls || 0) + "px;";
	}
	PE.placeTextEditor = placeEditor;
	function poke() { blinkOn = true; PE.invalidateOverlay(); }
	function hitText(e, prefer) {   // the text layer under a point: its whole text box counts (clicking between letters edits, it does not start a new text)
		if (prefer && prefer.type === "text" && prefer.text && PE.effVisible(prefer) && !PE.isLockedDeep(prefer) && onText(prefer, e)) return prefer;   // only a text layer (the active picture under the click is not "a text to edit")
		var ls = PE.doc.layers; for (var i = ls.length - 1; i >= 0; i--) { var L = ls[i]; if (L.type !== "text" || !L.text || !PE.effVisible(L) || PE.isLockedDeep(L)) continue; if (onText(L, e)) return L; }
		return null;
	}
	/* a text on a curve only counts where its letters are (a click in the middle of a circle of text starts a new text, e.g. a logo's middle line) */
	function onText(L, e) { return L.text && L.text.pathOn ? PE.textPathHit(L, e.x, e.y, 6 / Math.max(1e-6, PE.view.zoom)) : PE.layerAtPoint(L, e.x, e.y); }
	function indexAt(L, x, y) {
		var lay0 = PE.textLayout(L); if (lay0.path) { var q = PE.toLayerPt(L, x, y), best = 0, bd = Infinity; lay0.path.bounds.forEach(function (b, i) { var d = Math.hypot(b.x - q.x, b.y - q.y); if (d < bd) { bd = d; best = i; } }); return best; }   // text on a curve: the nearest place between two letters
		var lay = lay0, p = PE.toLayerPt(L, x, y), n = lay.lines.length, i = 0; if (lay.tops) { while (i < n - 1 && p.y - lay.pad >= lay.tops[i + 1]) i++; } else i = Math.max(0, Math.min(n - 1, Math.floor((p.y - lay.pad) / lay.lhp)));
		return P.hitInLine(lay.lines[i], p.x - lay.lx[i], lay.measure);
	}
	function caretK(t, i) { var r = PE.textSizes(t); if (!r) return 1; return r[Math.max(0, i - 1)] || r[i] || 1; }   // the caret is as tall as the letter before it
	function focusIdx(ta) { return ta.selectionDirection === "backward" ? ta.selectionStart : ta.selectionEnd; }
	function anchorIdx(ta) { return ta.selectionDirection === "backward" ? ta.selectionEnd : ta.selectionStart; }
	function setSel(a, b) { var ta = editor(); if (b >= a) ta.setSelectionRange(a, b, "forward"); else ta.setSelectionRange(b, a, "backward"); poke(); }
	function openEdit(L, isNew, caret) {
		if (te && te.L === L) { if (caret != null) { var ta0 = editor(); if (caret === "all") ta0.select(); else ta0.setSelectionRange(caret, caret); } poke(); return; }
		if (!isNew && PE.textFontHold) { var hf = PE.textFontHold(L); if (hf) { PE.fontNeeded(hf); return; } }   // round 11: typing would redraw it in the default font
		if (te) PE.endTextEdit(false);
		te = { L: L, isNew: isNew, orig: JSON.stringify(L.text) }; var ta = editor(); ta.value = L.text.str; placeEditor(); PE.emit("opts", "text");
		var put = function () { if (!te || te.L !== L) return; if (document.activeElement !== ta) ta.focus({ preventScroll: true }); if (caret === "all") ta.select(); else { var k = caret == null ? ta.value.length : caret; ta.setSelectionRange(k, k); } poke(); };
		put(); setTimeout(function () { if (te && te.L === L && document.activeElement !== ta) put(); }, 60);
		clearInterval(blinkT); blinkT = setInterval(function () { if (!te) { clearInterval(blinkT); return; } blinkOn = !blinkOn; PE.invalidateOverlay(); }, 530);
	}
	function dropLayer(L) { PE.doc.layers.splice(PE.doc.layers.indexOf(L), 1); if (!PE.doc.layers.length) PE.doc.layers.push(PE.makeLayer({ name: "Layer 1" })); PE.doc.activeId = PE.doc.layers[PE.doc.layers.length - 1].id; PE.emit("layers"); PE.invalidate(); }
	PE.endTextEdit = function (cancel) {
		if (!te) return; var e = te; te = null; tdrag = null; clearInterval(blinkT); var ta = editor(); ta.style.display = "none"; if (document.activeElement === ta) ta.blur(); var L = e.L;
		if (PE.doc.layers.indexOf(L) < 0) { PE.invalidateOverlay(); return; }   // gone meanwhile (undo, delete)
		setTimeout(function () { PE.emit("opts", "text"); }, 0);   // the Done / Cancel buttons go away
		if (e.isNew && (cancel || !L.text.str.trim())) { if (e.unhide && PE.doc.layers.indexOf(e.unhide) >= 0) { e.unhide.visible = true; PE.emit("layers"); } dropLayer(L); return; }
		var nm = L.text.str.split("\n")[0].slice(0, 24) || "Text";
		if (e.isNew) { L.name = nm; PE.commit("Add text"); } else if (JSON.stringify(L.text) !== e.orig) { if (L.text.str !== JSON.parse(e.orig).str) L.name = nm; PE.commit("Edit text"); }
		PE.invalidate();
	};
	/* round 9: write what has changed in the open text as one undo step and keep editing (font / size / bold / box changes each undo on their own) */
	PE.textCheckpoint = function (label) {
		if (!te) return false; var L = te.L; if (PE.doc.layers.indexOf(L) < 0) return false; var now = JSON.stringify(L.text); if (now === te.orig) return false;
		if (te.isNew) { if (!L.text.str.trim()) return false; L.name = L.text.str.split("\n")[0].slice(0, 24) || "Text"; te.isNew = false; PE.commit("Add text"); }
		else { if (L.text.str !== JSON.parse(te.orig).str) L.name = L.text.str.split("\n")[0].slice(0, 24) || "Text"; PE.commit(label || "Edit text"); }
		te.orig = now; te.typed = false; return true;
	};
	PE.textEditing = function () { return !!te; };
	PE.focusText = function () { if (te) { var ta = editor(); if (document.activeElement !== ta) ta.focus({ preventScroll: true }); } };
	function lineMove(dir, shift, ta) {   // Up / Down / Home / End follow the lines as they are drawn on the canvas (the hidden box wraps differently)
		var L = te.L, lay = PE.textLayout(L), f = focusIdx(ta), cl = P.caretLine(lay.lines, f), line = lay.lines[cl.line], nIdx;
		if (dir === "home") nIdx = line.start; else if (dir === "end") nIdx = line.end;
		else { var x = lay.lx[cl.line] + lay.measure(line.text.slice(0, cl.k), line.start), j = cl.line + dir; if (j < 0) nIdx = 0; else if (j >= lay.lines.length) nIdx = ta.value.length; else nIdx = P.hitInLine(lay.lines[j], x - lay.lx[j], lay.measure); }
		setSel(shift ? anchorIdx(ta) : nIdx, nIdx);
	}
	PE.initTextEditor = function () {
		var ta = editor();
		ta.addEventListener("input", function () { if (!te) return; var tt = te.L.text; if (PE.textRich(tt) || tt.rich) { var nr = P.richNorm(P.richEdit(tt.rich || String(PE.textMask(tt)).repeat(tt.str.length), tt.str, ta.value, PE.textMask(tt))); tt.rich = nr.rich; if (nr.mask != null) normFlags(tt, nr.mask); } if (PE.textSizes(tt) || tt.rsz) { var ns = P.sizeNorm(P.sizeEdit(tt.rsz || [], tt.str, ta.value)); tt.rsz = ns.rsz; if (!ns.rsz && ns.k !== 1 && ta.value.length) { tt.size = Math.round(tt.size * ns.k * 10) / 10; } } tt.str = ta.value; PE.renderText(te.L); PE.touch(te.L); placeEditor(); poke(); });
		ta.addEventListener("keydown", function (e) {
			e.stopPropagation(); if (!te) return; var mod = e.ctrlKey || e.metaKey;
			if (e.key === "Escape" || (e.key === "Enter" && mod)) { e.preventDefault(); PE.endTextEdit(false); return; }
			if (mod && !e.altKey && (e.key.toLowerCase() === "z" || e.key.toLowerCase() === "y")) {   // round 9: Undo / Redo while a text is open = the editor's own history (the letters typed since the last step are a step too)
				e.preventDefault(); var redo = e.key.toLowerCase() === "y" || e.shiftKey; PE.textCheckpoint("Type text"); PE.endTextEdit(false); redo ? PE.redo() : PE.undo(); return;
			}
			if (mod && !e.altKey && !e.shiftKey) { var kb = e.key.toLowerCase(), bit = kb === "b" ? 1 : kb === "i" ? 2 : kb === "u" ? 4 : 0; if (bit) { e.preventDefault(); PE.textToggleStyle(bit); return; } }   // Ctrl / Cmd + B, I, U: bold / italic / underline the selected letters (all of the text when nothing is selected)
			if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !mod && !e.altKey) { e.preventDefault(); lineMove(e.key === "ArrowUp" ? -1 : 1, e.shiftKey, ta); return; }
			if ((e.key === "Home" || e.key === "End") && !mod) { e.preventDefault(); lineMove(e.key === "Home" ? "home" : "end", e.shiftKey, ta); return; }
			setTimeout(poke, 0);
		});
		["keyup", "select", "focus"].forEach(function (t) { ta.addEventListener(t, function () { poke(); selStyleSync(); }); });
		ta.addEventListener("blur", function () { setTimeout(function () {
			var a = document.activeElement, opts = document.getElementById("pe-opts");
			if (!te || a === ta || PE.keepTextEdit) return;
			if (a && opts && opts.contains(a)) return;   // changing the font / size / colour in the option bar keeps the edit going (one undo step)
			PE.endTextEdit(false); }, 120); });
		PE.on("view", function () { if (te) placeEditor(); });
		var opts = document.getElementById("pe-opts");   // a click on the option bar's background must not take the keyboard away from the text
		if (opts) opts.addEventListener("mousedown", function (e) { if (te && !(e.target.closest && e.target.closest("input,select,textarea,button,label,a"))) e.preventDefault(); });
		/* keys that reach the page while a text is open but the key catcher lost focus (a click somewhere neutral): type them into the text instead of
		 * letting them act as tool shortcuts ("b" would switch to the brush) */
		PE.textKey = function (e) {
			if (!te) return false; var k = e.key; if (e.ctrlKey || e.metaKey || e.altKey) return false;
			if (k === "Escape") { PE.endTextEdit(false); return true; }
			ta.focus({ preventScroll: true });
			if (k.length === 1) { var a = ta.selectionStart, b = ta.selectionEnd; ta.setRangeText(k, a, b, "end"); ta.dispatchEvent(new Event("input")); }
			else if (k === "Enter") { var a2 = ta.selectionStart; ta.setRangeText("\n", a2, ta.selectionEnd, "end"); ta.dispatchEvent(new Event("input")); }
			return true;
		};
		PE.on("history", function () { if (te && PE.doc.layers.indexOf(te.L) < 0) { te = null; clearInterval(blinkT); ta.style.display = "none"; } });   // undo / redo replaced the layer objects
	};
	/* ---------- bold / italic / underline of a range (rich text) ---------- */
	function normFlags(t, m) { t.bold = !!(m & 1); t.italic = !!(m & 2); t.underline = !!(m & 4); }
	var BITS = { bold: 1, italic: 2, underline: 4 }, sizeBefore = null;
	/* set (force = true / false) or toggle (force = null) one style bit on the characters a..b of a text layer; the whole text when a..b is empty */
	function styleRange(L, bit, a, b, force) {
		var t = L.text, n = String(t.str).length, key = bit === 1 ? "bold" : bit === 2 ? "italic" : "underline";
		if (!n) { t[key] = force != null ? !!force : !t[key]; t.rich = null; return; }
		if (a == null || b == null || a === b) { a = 0; b = n; }
		var r = PE.textRich(t) || String(PE.textMask(t)).repeat(n), on = force != null ? !!force : !P.richAll(r, a, b, bit);
		var nm = P.richNorm(P.richSet(r, a, b, bit, on)); t.rich = nm.rich; normFlags(t, nm.mask);
	}
	PE.textStyleRange = styleRange;
	function selRange() { if (!te) return null; var ta = editor(); return ta.selectionStart !== ta.selectionEnd ? [ta.selectionStart, ta.selectionEnd] : null; }
	/* Ctrl / Cmd + B, I, U (also outside the text box: then it is the whole active text layer) */
	PE.textToggleStyle = function (bit) {
		var L = te ? te.L : PE.active(); if (!L || L.type !== "text" || !L.text) return false; var rg = selRange();
		styleRange(L, bit, rg ? rg[0] : null, rg ? rg[1] : null, null); PE.renderText(L); PE.touch(L);
		if (te) { placeEditor(); poke(); PE.textCheckpoint(bit === 1 ? "Bold" : bit === 2 ? "Italic" : "Underline"); } else PE.commit(bit === 1 ? "Bold" : bit === 2 ? "Italic" : "Underline");
		lastSig = ""; PE.emit("opts", "text"); return true;
	};
	/* the B / I / U ticks in the option bar show the selected letters while a text is open */
	var lastSig = "";
	function selStyleSync() { if (!te) return; var sg = ["bold", "italic", "underline"].map(function (k) { return PE.optGet("text", k) ? 1 : 0; }).join("") + (selRange() ? "s" : ""); if (sg !== lastSig) { lastSig = sg; PE.emit("opts", "text"); } }

	/* ---------- the text box on the canvas: drag its edges to set the wrap width; with Auto-fit text also its height (the font size follows) ----------
	 * Handles sit on the text frame (not on the layer's padding). hx / hy = 0, 0.5 or 1 across / down the frame; the opposite side stays where it is. */
	var bw = null, tmv = null, bsc = null;   // a text-box drag / a text move / a corner drag (text size) in the Text tool
	/* the four corners of the box in the Text tool: drag = bigger / smaller text (same as the Move tool's corners), so you don't have to switch tools.
	 * With Auto-fit text the corners already belong to the box (boxHandles), so none here. */
	var CORN = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
	function cornerHit(L, e) {
		if (!L || L.type !== "text" || !L.text || L.text.fit || L.locked || !PE.effVisible(L)) return null; var sp = scrOf(e), best = null, bd = 11;
		CORN.forEach(function (q) { var d = PE.textFramePt(L, q[0], q[1]), sc = PE.toScreen(d.x, d.y), dd = Math.hypot(sc.x - sp.x, sc.y - sp.y); if (dd < bd) { bd = dd; best = q; } }); return best;
	}
	function drawCorners(x, L) {
		if (!L || L.type !== "text" || !L.text || L.text.fit || L.locked || !PE.effVisible(L)) return;
		CORN.forEach(function (q) { var d = PE.textFramePt(L, q[0], q[1]), sc = PE.toScreen(d.x, d.y); x.save(); x.translate(sc.x, sc.y); x.rotate(L.rot); x.fillStyle = "#fff"; x.strokeStyle = "#1a73e8"; x.lineWidth = 1.75; x.fillRect(-5, -5, 10, 10); x.strokeRect(-5, -5, 10, 10); x.restore(); });
	}
	var SIDES = [[0, 0.5], [1, 0.5]], ALL8 = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]];
	function boxHandles(L) {
		if (!L || L.type !== "text" || !L.text || L.text.pathOn || L.locked || !PE.effVisible(L)) return []; var lay = PE.textLayout(L), p = lay.pad;
		// round 10: the grips sit ON the one box (the frame round the words), like Canva: left / right = box width, with Auto-fit text also corners / top / bottom
		var f = frameOf(L);
		return (lay.fit || L.text.fit ? ALL8 : SIDES).map(function (h) { var d = locToDoc(L, f.u0 + h[0] * (f.u1 - f.u0), f.v0 + h[1] * (f.v1 - f.v0)), sc = PE.toScreen(d.x, d.y); return { hx: h[0], hy: h[1], x: d.x, y: d.y, s: { x: sc.x, y: sc.y } }; });
	}
	function scrOf(e) { var r = PE.els.over.getBoundingClientRect(); return { x: e.sx - r.left, y: e.sy - r.top }; }
	/* the handle under the pointer: a dot within 9 px, or anywhere along a left / right edge (5 px) */
	PE.textBoxHit = function (L, e) {
		var hs = boxHandles(L); if (!hs.length) return null; var sp = scrOf(e), best = null, bd = 12;
		hs.forEach(function (h) { var d = Math.hypot(h.s.x - sp.x, h.s.y - sp.y); if (d < bd) { bd = d; best = h; } }); if (best) return best;
		var lay = PE.textLayout(L), p = lay.pad, f = frameOf(L);
		// round 9: anywhere along a left / right edge counts: from the box edge out to the drawn frame line and the grip, 9 px either side
		for (var i = 0; i < hs.length; i++) { var h = hs[i]; if (h.hy !== 0.5) continue; var uu = [p + h.hx * lay.mw, h.hx ? f.u1 : f.u0];
			for (var j = 0; j < 2; j++) { var a = PE.toScreen.apply(null, xy(locToDoc(L, uu[j], f.v0))), b = PE.toScreen.apply(null, xy(locToDoc(L, uu[j], f.v1))), vx = b.x - a.x, vy = b.y - a.y, ll = vx * vx + vy * vy || 1, tt = ((sp.x - a.x) * vx + (sp.y - a.y) * vy) / ll; if (tt < -0.05 || tt > 1.05) continue; if (Math.hypot(sp.x - a.x, sp.y - a.y) < 12 || Math.hypot(sp.x - b.x, sp.y - b.y) < 12) continue;   /* round 10: the corners belong to the size handles */ var dd = Math.hypot(a.x + vx * tt - sp.x, a.y + vy * tt - sp.y), out = ((sp.x - a.x) * (h.hx ? 1 : -1) * Math.cos(L.rot) + (sp.y - a.y) * (h.hx ? 1 : -1) * Math.sin(L.rot)) * (L.sx < 0 ? -1 : 1); if (dd < 9 || (out > 0 && dd < 13)) return h; } }
		return null;
	};
	function xy(d) { return [d.x, d.y]; }
	/* is the point within px screen pixels of the text's frame? */
	function nearFrame(L, e, px) { var f = frameOf(L), q = PE.toLayerPt(L, e.x, e.y), k = px / Math.max(1e-6, PE.view.zoom * Math.abs(L.sx)); return q.x >= f.u0 - k && q.x <= f.u1 + k && q.y >= f.v0 - k && q.y <= f.v1 + k; }
	/* round 12: move a text with the Text tool too (GIMP / Photoshop / Canva): drag its box outline, the ✥ grip under the box, or Ctrl/Cmd + drag inside it */
	function moveGrip(L) {
		var f = frameOf(L), mu = (f.u0 + f.u1) / 2, b = locToDoc(L, mu, f.v1), t = locToDoc(L, mu, f.v0), sb = PE.toScreen(b.x, b.y), st = PE.toScreen(t.x, t.y), d = unit(sb.x - st.x, sb.y - st.y);
		if (Math.hypot(sb.x - st.x, sb.y - st.y) < 1) d = [-Math.sin(L.rot), Math.cos(L.rot)];
		return { x: sb.x + d[0] * 24, y: sb.y + d[1] * 24 };
	}
	function canMoveText(L) { return !!(L && L.type === "text" && L.text && !PE.isLockedDeep(L) && PE.effVisible(L)); }
	PE.textMoveHit = function (L, e) {
		if (!canMoveText(L)) return false; var sp = scrOf(e), g = moveGrip(L); if (Math.hypot(g.x - sp.x, g.y - sp.y) < 13) return "grip";
		if (e.ctrl && nearFrame(L, e, 0)) return "ctrl";
		if (L.text.pathOn) return false;   // text on a curve: its box is the whole ellipse, so its edge must not grab clicks meant for the picture (move it with the grip or Ctrl+drag)
		var f = frameOf(L), q = PE.toLayerPt(L, e.x, e.y), k = 1 / Math.max(1e-6, PE.view.zoom * Math.abs(L.sx)), ky = 1 / Math.max(1e-6, PE.view.zoom * Math.abs(L.sy));
		if (!(q.x >= f.u0 - 9 * k && q.x <= f.u1 + 9 * k && q.y >= f.v0 - 9 * ky && q.y <= f.v1 + 9 * ky)) return false;
		var inner = 3, wS = (f.u1 - f.u0) / k, hS = (f.v1 - f.v0) / ky; if (wS < 40 || hS < 24) inner = -2;   // a small text: only just outside its outline, so clicks on the letters still place the caret
		return (q.x > f.u0 + inner * k && q.x < f.u1 - inner * k && q.y > f.v0 + inner * ky && q.y < f.v1 - inner * ky) ? false : "edge";
	};
	PE.drawTextMoveGrip = function (x, L) {
		if (!canMoveText(L)) return; var g = moveGrip(L); x.save(); x.fillStyle = "#fff"; x.strokeStyle = "#1a73e8"; x.lineWidth = 1.75; x.beginPath(); x.arc(g.x, g.y, 10, 0, Math.PI * 2); x.fill(); x.stroke();
		x.strokeStyle = "#1a73e8"; x.fillStyle = "#1a73e8"; x.lineWidth = 1.5; x.beginPath(); x.moveTo(g.x - 6, g.y); x.lineTo(g.x + 6, g.y); x.moveTo(g.x, g.y - 6); x.lineTo(g.x, g.y + 6); x.stroke();
		[[0, -1], [0, 1], [-1, 0], [1, 0]].forEach(function (a) { var tx = g.x + a[0] * 7, ty = g.y + a[1] * 7, px = -a[1], py = a[0]; x.beginPath(); x.moveTo(tx, ty); x.lineTo(tx - a[0] * 3 + px * 2.5, ty - a[1] * 3 + py * 2.5); x.lineTo(tx - a[0] * 3 - px * 2.5, ty - a[1] * 3 - py * 2.5); x.closePath(); x.fill(); });
		x.restore();
	};
	function unit(x, y) { var l = Math.hypot(x, y) || 1; return [x / l, y / l]; }
	PE.textBoxCursor = function (h, L) { if (!h) return ""; var r = ((L.rot % Math.PI) + Math.PI) % Math.PI, turned = r > Math.PI / 4 && r < Math.PI * 3 / 4; if (h.hy === 0.5) return turned ? "ns-resize" : "ew-resize"; if (h.hx === 0.5) return turned ? "ew-resize" : "ns-resize"; return (h.hx === h.hy) !== turned ? "nwse-resize" : "nesw-resize"; };
	/* round 11: a text whose font is not drawable here (yet) is not re-wrapped or resized: it would come out in the default font */
	function heldDrag(L) { var fam = PE.textFontHold && PE.textFontHold(L); if (!fam) return null; PE.fontNeeded(fam); return { L: L, dead: true, moved: false, orig: JSON.stringify(L.text), cx: L.cx, cy: L.cy }; }
	PE.textBoxStart = function (L, h) {
		var hd = heldDrag(L); if (hd) return hd;
		var lay = PE.textLayout(L), p = lay.pad, f = locToDoc(L, p + (1 - h.hx) * lay.mw, p + (1 - h.hy) * lay.bh), fr = frameOf(L), g = h.hx === 1 ? fr.gr : fr.gl, gy = h.hy === 1 ? fr.gb : fr.gt;
		// the narrowest box that still fits the longest word (Canva does the same: words are never cut in the middle by dragging the box)
		var minW = 20; if (!L.text.fit) String(L.text.str).split(/\s+/).forEach(function (w) { if (w) minW = Math.max(minW, Math.ceil(lay.measure(w, 0))); });
		return { L: L, h: h, fixed: f, g: g, gy: gy, minW: minW, orig: JSON.stringify(L.text), cx: L.cx, cy: L.cy, moved: false };
	};
	PE.textBoxMove = function (b, e) {
		if (b.dead) return; var L = b.L, t = L.text, h = b.h, c = Math.cos(L.rot), s = Math.sin(L.rot), dx = e.x - b.fixed.x, dy = e.y - b.fixed.y, du = (c * dx + s * dy) / L.sx, dv = (-s * dx + c * dy) / L.sy;
		if (h.hx !== 0.5) t.wrapW = Math.max(b.minW || 20, Math.round((h.hx === 1 ? du : -du) - (b.g || 0)));   // the grip is on the frame line, g outside the text box
		if (h.hy !== 0.5 && t.fit) { t.boxH = Math.max(12, Math.round((h.hy === 1 ? dv : -dv) - (b.gy || 0))); if (!(t.wrapW > 0)) t.wrapW = Math.round(PE.textLayout(L).mw); }
		PE.renderText(L); var lay = PE.textLayout(L), p = lay.pad, n = locToDoc(L, p + (1 - h.hx) * lay.mw, p + (1 - h.hy) * lay.bh); L.cx += b.fixed.x - n.x; L.cy += b.fixed.y - n.y;   // the opposite side stays put
		b.moved = true; PE.touch(L); if (te && te.L === L) placeEditor(); PE.emit("opts", PE.toolId === "text" ? "text" : PE.toolId);
	};
	/* round 10: a corner of a text box makes the text bigger / smaller by changing its font size (and the box width, outline, shadow, padding with it),
	 * so the letters stay sharp, instead of stretching the picture of the text. The opposite corner stays put (Alt: the centre). hx / hy = -1 or 1. */
	var SCALEK = ["size", "wrapW", "boxH", "strokeW", "shadowBlur", "shadowDx", "shadowDy", "bgPad", "bgRadius", "ls", "pathRx", "pathRy", "pathOff"];
	PE.textScaleStart = function (L, hx, hy, p0, alt) {
		var hd = heldDrag(L); if (hd) return hd;
		var a = alt ? PE.textFramePt(L, 0, 0) : PE.textFramePt(L, -hx, -hy), t0 = {}; SCALEK.forEach(function (k) { t0[k] = L.text[k]; });
		return { L: L, hx: hx, hy: hy, alt: !!alt, a: a, d0: { x: p0.x - a.x, y: p0.y - a.y }, t0: t0, orig: JSON.stringify(L.text), cx: L.cx, cy: L.cy, moved: false };
	};
	PE.textScaleMove = function (b, e) {
		if (b.dead) return; var L = b.L, t = L.text, d0 = b.d0, l2 = d0.x * d0.x + d0.y * d0.y; if (l2 < 1) return;
		var f = ((e.x - b.a.x) * d0.x + (e.y - b.a.y) * d0.y) / l2; f = Math.max(4 / Math.max(1, b.t0.size), Math.min(1000 / Math.max(1, b.t0.size), f));
		SCALEK.forEach(function (k) { var v = b.t0[k]; if (typeof v !== "number" || !v) return; t[k] = k === "size" ? Math.max(4, Math.round(v * f)) : Math.round(v * f * 10) / 10; });
		PE.renderText(L); var n = b.alt ? PE.textFramePt(L, 0, 0) : PE.textFramePt(L, -b.hx, -b.hy); L.cx += b.a.x - n.x; L.cy += b.a.y - n.y;
		b.moved = true; PE.touch(L); if (te && te.L === L) placeEditor(); PE.emit("opts", PE.toolId === "text" ? "text" : PE.toolId);
	};
	PE.textBoxAbort = function (b) { if (b.dead) return; b.L.text = JSON.parse(b.orig); PE.renderText(b.L); b.L.cx = b.cx; b.L.cy = b.cy; PE.touch(b.L); };
	/* round 10: the box-width grips are white pills with a blue rim on the one blue box (the old purple inner box with its own grips was confusing next to
	 * the blue transform box); turned with the layer */
	PE.drawTextBoxHandles = function (x, L) {
		var r = L.rot + (L.sx < 0 ? Math.PI : 0);
		boxHandles(L).forEach(function (h) { var sp = h.s; x.save(); x.translate(sp.x, sp.y); x.rotate(r); x.fillStyle = "#fff"; x.strokeStyle = "#1a73e8"; x.lineWidth = 1.75; x.beginPath();
			var w = h.hy === 0.5 ? 8 : h.hx === 0.5 ? 22 : 11, hh = h.hy === 0.5 ? 22 : h.hx === 0.5 ? 8 : 11, rr = Math.min(w, hh) / 2;
			if (x.roundRect && (h.hy === 0.5 || h.hx === 0.5)) x.roundRect(-w / 2, -hh / 2, w, hh, rr); else x.rect(-w / 2, -hh / 2, w, hh); x.fill(); x.stroke();
			if (h.hy === 0.5 || h.hx === 0.5) { x.strokeStyle = "#1a73e8"; x.lineWidth = 1; x.beginPath(); if (h.hy === 0.5) { x.moveTo(-1.5, -4); x.lineTo(-1.5, 4); x.moveTo(1.5, -4); x.lineTo(1.5, 4); } else { x.moveTo(-4, -1.5); x.lineTo(4, -1.5); x.moveTo(-4, 1.5); x.lineTo(4, 1.5); } x.stroke(); }
			x.restore(); });
	};
	PE.textAt = function (e) { return hitText(e, null); };
	PE.drawTextFrame = function (x, L, solid) { drawFrame(x, L, solid); };
	function drawFrame(x, L, solid) {
		var f = frameOf(L), pts = [[f.u0, f.v0], [f.u1, f.v0], [f.u1, f.v1], [f.u0, f.v1]].map(function (q) { var d = locToDoc(L, q[0], q[1]); return PE.toScreen(d.x, d.y); });
		x.save(); x.lineWidth = 1; x.setLineDash(solid ? [] : [4, 3]); x.strokeStyle = "rgba(0,0,0,0.65)"; x.beginPath(); pts.forEach(function (p, i) { i ? x.lineTo(p.x + 0.5, p.y + 0.5) : x.moveTo(p.x + 0.5, p.y + 0.5); }); x.closePath(); x.stroke();
		x.lineDashOffset = solid ? 0 : 3.5; x.strokeStyle = solid ? "#3b9bff" : "rgba(255,255,255,0.85)"; x.lineWidth = solid ? 1.75 : 1; x.stroke(); x.restore();
	}
	function drawCaret(x, v) {
		var L = te.L, ta = editor(), lay = PE.textLayout(L), a = ta.selectionStart, b = ta.selectionEnd, sz = lay.size, sc = v.zoom * Math.max(1e-6, Math.abs(L.sx));
		x.save(); x.translate(v.px, v.py); x.scale(v.zoom, v.zoom); var c = Math.cos(L.rot), s = Math.sin(L.rot); x.transform(c * L.sx, s * L.sx, -s * L.sy, c * L.sy, L.cx, L.cy); x.translate(-L.canvas.width / 2, -L.canvas.height / 2);
		if (lay.path) {   // text on a curve: the selection and the caret follow the letters round the ellipse
			var pp = lay.path, kAt = function (i) { return pp.ks[Math.min(pp.ks.length - 1, Math.max(0, i))] || 1; }, ybAt = function (i) { return pp.yb.length ? pp.yb[Math.min(pp.yb.length - 1, Math.max(0, i))] : pp.fy * sz - pp.off; };
			if (a !== b) { x.fillStyle = "rgba(59,130,246,0.38)"; for (var ci = a; ci < b && ci < pp.chars.length; ci++) { var ch = pp.chars[ci], kk2 = kAt(ci); x.save(); x.translate(ch.x, ch.y); x.rotate(ch.a); x.fillRect(-ch.w / 2, ybAt(ci) - sz * 0.86 * kk2, ch.w, sz * 1.1 * kk2); x.restore(); } }
			else if (blinkOn) { var fi = focusIdx(ta), bd = pp.bounds[Math.min(pp.bounds.length - 1, fi)], k3 = kAt(fi - 1), y3 = ybAt(fi - 1); x.translate(bd.x, bd.y); x.rotate(bd.a); x.lineCap = "butt"; x.strokeStyle = "rgba(255,255,255,0.95)"; x.lineWidth = 4 / sc; x.beginPath(); x.moveTo(0, y3 - sz * 0.86 * k3); x.lineTo(0, y3 + sz * 0.24 * k3); x.stroke(); x.strokeStyle = "#111"; x.lineWidth = 2 / sc; x.stroke(); }
			x.restore(); return;
		}
		if (a !== b) {
			x.fillStyle = "rgba(59,130,246,0.38)";
			lay.lines.forEach(function (ln, i) {
				var s0 = Math.max(a, ln.start), s1 = Math.min(b, ln.end); var past = b > ln.end && a <= ln.end;   // the selection runs on past this line: show the line break as selected too
				if (s1 < s0 || (s1 === s0 && !past)) return; var x0 = lay.lx[i] + lay.measure(ln.text.slice(0, s0 - ln.start), ln.start), x1 = lay.lx[i] + lay.measure(ln.text.slice(0, s1 - ln.start), ln.start) + (past ? sz * 0.25 : 0);
				var kk = lay.km ? lay.km[i] : 1; x.fillRect(x0, lay.base[i] - sz * 0.86 * kk, x1 - x0, sz * 1.1 * kk);
			});
		} else if (blinkOn) {
			var cl = P.caretLine(lay.lines, focusIdx(ta)), ln = lay.lines[cl.line], cx = lay.lx[cl.line] + lay.measure(ln.text.slice(0, cl.k), ln.start), ck = caretK(L.text, focusIdx(ta)), y0 = lay.base[cl.line] - sz * 0.86 * ck, y1 = lay.base[cl.line] + sz * 0.24 * ck;
			x.lineCap = "butt"; x.strokeStyle = "rgba(255,255,255,0.95)"; x.lineWidth = 4 / sc; x.beginPath(); x.moveTo(cx, y0); x.lineTo(cx, y1); x.stroke(); x.strokeStyle = "#111"; x.lineWidth = 2 / sc; x.stroke();
		}
		x.restore();
	}
	/* ---------- text on a curve (an ellipse / circle) ----------
	 * Photoshop / Photopea way: draw an ellipse with the Shapes tool, then click its outline with the Text tool. The text then runs along the ellipse,
	 * centred where you clicked (upper half: letters stand outside the line; lower half: inside, still read left to right) and the ellipse layer is hidden
	 * (its eye in Layers brings it back). Or tick "On a curve" for any text. The orange dot on the curve slides the text round it. */
	var hoverE = null, panc = null;
	function ellipseGeom(L) {
		var s = L.shape; if (!s || s.kind !== "ellipse") return null; var r = norm(s.a, s.b, s.sq); if (r.w < 4 || r.h < 4) return null;
		var c = locToDoc(L, r.x + r.w / 2, r.y + r.h / 2); return { L: L, cx: c.x, cy: c.y, rx: r.w / 2 * Math.abs(L.sx), ry: r.h / 2 * Math.abs(L.sy), rot: L.rot, lw: s.o && s.o.stroke ? s.o.width || 0 : 0 };
	}
	/* the ellipse the Text tool would put text on: an ellipse shape layer whose outline is under the pointer (within ~14 screen px), else one the
	 * pointer is inside of (visible ones only: once used, the ellipse is hidden, so a later click in the middle makes a normal text), else an
	 * elliptical selection made with the Marquee tool. Subscriber 2026-11-21: "I click on the ellipse, type, and it types in a straight line":
	 * clicking inside the ellipse used to count as empty canvas. */
	function ellipseAt(e) {
		if (!PE.doc) return null; var z = Math.max(1e-6, PE.view.zoom), ls = PE.doc.layers, inside = null;
		for (var i = ls.length - 1; i >= 0; i--) { var L = ls[i]; if (!L.shape || !PE.effVisible(L) || PE.isLockedDeep(L)) continue; var g = ellipseGeom(L); if (!g) continue;
			var c = Math.cos(-g.rot), s = Math.sin(-g.rot), dx = e.x - g.cx, dy = e.y - g.cy, qx = c * dx - s * dy, qy = s * dx + c * dy;
			g.qx = qx; g.qy = qy;
			if (P.ellipseDist(g.rx, g.ry, qx, qy) < 14 / z + g.lw / 2) return g;
			if (!inside && (qx * qx) / (g.rx * g.rx) + (qy * qy) / (g.ry * g.ry) <= 1) inside = g; }
		if (inside) return inside;
		var se = PE.sel && PE.sel.ell; if (se && se.rx > 2 && se.ry > 2) { var ux = e.x - se.cx, uy = e.y - se.cy;
			if ((ux * ux) / (se.rx * se.rx) + (uy * uy) / (se.ry * se.ry) <= 1 || P.ellipseDist(se.rx, se.ry, ux, uy) < 14 / z) return { L: null, sel: true, cx: se.cx, cy: se.cy, rx: se.rx, ry: se.ry, rot: 0, lw: 0, qx: ux, qy: uy }; }
		return null;
	}
	function textOnEllipse(g, e) {
		var onLine = P.ellipseDist(g.rx, g.ry, g.qx, g.qy) < 14 / Math.max(1e-6, PE.view.zoom) + g.lw / 2;
		var deg = Math.round(Math.atan2(g.qx / g.rx, -g.qy / g.ry) * 180 / Math.PI), lower = Math.abs(deg) > 90;
		if (!onLine) deg = lower ? 180 : 0;   // a click inside the ellipse: the text starts centred at the top (or the bottom, for the lower half)
		var o = JSON.parse(JSON.stringify(PE.opt.text)); o.str = ""; o.pathOn = true; o.pathRx = Math.round(g.rx * 10) / 10; o.pathRy = Math.round(g.ry * 10) / 10; o.pathStart = deg; o.pathDir = lower ? "ccw" : "cw"; o.pathSide = "base"; o.pathOff = 0; o.align = "center"; o.fit = false; o.bgOn = false;
		var L = PE.makeLayer({ type: "text", name: "Text", text: o, w: 4, h: 4 }); PE.renderText(L); L.cx = g.cx; L.cy = g.cy; L.rot = g.rot;
		PE.addLayer(L); if (g.L) g.L.visible = false; else { PE.sel = null; PE.emit("sel"); } PE.emit("layers"); openEdit(L, true, 0); if (te && g.L) te.unhide = g.L;
		PE.toast("Type now: the letters follow the ellipse" + (g.L ? ". The ellipse is hidden (its eye in Layers shows it again)" : "") + ". Drag the orange dot to slide the text round; untick \u201cOn a curve\u201d for straight text.", 6000);
	};
	function anchorPt(L) {   // the orange dot: where the text is anchored on its curve (image coordinates)
		if (!L || L.type !== "text" || !L.text || !L.text.pathOn || L.locked || !PE.effVisible(L)) return null; var g = PE.textPathGeom(L); if (!g) return null; var p = g.lay.path, f = (+L.text.pathStart || 0) * Math.PI / 180;
		return locToDoc(L, p.cx + p.rx * Math.sin(f), p.cy - p.ry * Math.cos(f));
	}
	function anchorHit(L, e) { var a = anchorPt(L); if (!a) return false; var s = PE.toScreen(a.x, a.y), sp = scrOf(e); return Math.hypot(s.x - sp.x, s.y - sp.y) < 10; }
	function ellipsePath(x, cx, cy, rx, ry, rot) { var c0 = PE.toScreen(cx, cy), z = PE.view.zoom; x.beginPath(); x.ellipse(c0.x, c0.y, Math.max(0.5, rx * z), Math.max(0.5, ry * z), rot, 0, Math.PI * 2); }
	function drawEllipseGuide(x, g, hot) { x.save(); ellipsePath(x, g.cx, g.cy, g.rx, g.ry, g.rot); x.lineWidth = hot ? 3 : 1; x.setLineDash(hot ? [] : [5, 4]); x.strokeStyle = "rgba(0,0,0,0.6)"; x.stroke(); x.lineWidth = hot ? 1.75 : 1; x.strokeStyle = hot ? "#ff9800" : "rgba(255,255,255,0.9)"; x.lineDashOffset = 4.5; x.stroke(); x.restore(); }
	function drawPathGuide(x, L) {
		var g = PE.textPathGeom(L); if (!g) return; drawEllipseGuide(x, g, false); var a = anchorPt(L); if (!a) return; var s = PE.toScreen(a.x, a.y);
		x.save(); x.fillStyle = "#ff9800"; x.strokeStyle = "#fff"; x.lineWidth = 2; x.beginPath(); x.arc(s.x, s.y, 6.5, 0, Math.PI * 2); x.fill(); x.stroke(); x.restore();
	}
	PE.drawTextPathGuide = drawPathGuide;
	PE.textEllipseAt = function (e) { return ellipseAt(e); };
	PE.defTool({ id: "text", name: "Text / Label", key: "t", icon: "T", opts: JSON.parse(JSON.stringify(PE.TEXTDEF)), hint: "Text on a curve: draw an ellipse with the Shapes tool (or an elliptical selection), then click on or inside it with this tool and type: the letters follow it. Click empty canvas to add text, click a text to edit it (caret where you click, drag to select, double-click a word, triple-click a line). Ctrl/Cmd+B, I, U = bold, italic, underline of the selected letters; highlight words and move Size to change only their size. Drag a corner of the box to make the text bigger or smaller (Alt = from the centre). Drag the white pills on the sides of the box to change its width so the words re-wrap (with Auto-fit text the corners change the box and the size follows). To move the text, drag its box outline or the ✥ grip under it, or hold Ctrl/Cmd and drag the text (Shift = straight line). Enter = new line, Ctrl+Enter, Esc or a click outside = done.",
		ui: [{ type: "button", label: "✓ Done", cls: "pe-btn--primary", title: "Finish this text (Ctrl+Enter or Esc)", when: function () { return !!te; }, act: function () { PE.endTextEdit(false); PE.emit("opts", "text"); } },
			{ type: "button", label: "✕ Cancel", title: "Throw away the changes made since the last step of this text", when: function () { return !!te; }, act: function () { if (!te) return; var L = te.L, o = te.orig, isNew = te.isNew; L.text = JSON.parse(o); PE.renderText(L); PE.touch(L); PE.endTextEdit(isNew); PE.emit("opts", "text"); } },
			{ k: "font", label: "Font", type: "select", options: "fonts" }, { k: "size", label: "Size", type: "range", log: true, min: 1, max: 2000, step: 1, unit: "px", help: "How big the letters are. The box next to the number picks the unit: pt = points like in Word or Google Docs (12 pt = 16 px, 72 pt = 96 px); px = pixels of the image; pt (72/in) = points the way Photoshop, Photopea and GIMP count them for screen images (1 pt = 1 px). Only the number shown changes: the text looks the same." }, { k: "wrapW", label: "Box width (0 = auto)", type: "range", min: 0, max: 4000, step: 10, unit: "px", hide: "pathOn" }, { k: "fit", label: "Auto-fit text", type: "check", hide: "pathOn" }, { k: "boxH", label: "Box height", type: "range", min: 0, max: 4000, step: 10, unit: "px", show: "fit", hide: "pathOn" }, { k: "bold", label: "Bold", type: "check" }, { k: "italic", label: "Italic", type: "check" }, { k: "underline", label: "Underline", type: "check" }, { k: "align", label: "Align", type: "seg", options: [["left", "Left"], ["center", "Centre"], ["right", "Right"]] }, { k: "lh", label: "Line height", type: "range", min: 0.8, max: 3, step: 0.05, hide: "pathOn" }, { k: "ls", label: "Letter spacing", type: "range", min: -10, max: 60, step: 1, unit: "px" }, { k: "color", label: "Colour", type: "color" },
			{ k: "pathOn", label: "On a curve", type: "check", help: "Text that follows a circle or ellipse (like Photoshop / Photopea \u201ctype on a path\u201d). Quickest way: draw an ellipse with the Shapes tool (Shift = circle), then click its outline with the Text tool: the text runs along it and the ellipse is hidden. Or tick this for any text. Drag the orange dot on the curve to slide the text round it; drag a corner of the box to make text and curve bigger together." },
			{ k: "pathRx", label: "Curve radius \u2194", type: "range", min: 10, max: 3000, step: 1, unit: "px", show: "pathOn" }, { k: "pathRy", label: "Curve radius \u2195", type: "range", min: 10, max: 3000, step: 1, unit: "px", show: "pathOn" },
			{ type: "button", label: "\u25cb Make it a circle", when: function () { var L = PE.active(); return !!(L && L.type === "text" && L.text && L.text.pathOn && L.text.pathRx !== L.text.pathRy); }, act: function () { var L = PE.active(); if (!L || !L.text) return; PE.optSet("text", "pathRy", L.text.pathRx); PE.emit("opts", "text"); } },
			{ k: "pathStart", label: "Position on curve", type: "range", min: -180, max: 180, step: 1, unit: "\u00b0", show: "pathOn", help: "Where the text sits round the curve: 0 = top, 90 = right, 180 / -180 = bottom, -90 = left. With Align = Centre the text is centred there, Left starts there, Right ends there. You can also drag the orange dot on the curve." },
			{ k: "pathDir", label: "Letters", type: "seg", options: [["cw", "Outside (top)"], ["ccw", "Inside (bottom)"]], show: "pathOn", help: "Outside: the letters stand on the outside of the curve and read clockwise, like the top of a round badge. Inside: they stand inside and read the other way, so text along the bottom of a circle still reads left to right." },
			{ k: "pathSide", label: "Line touches", type: "seg", options: [["base", "Bottom"], ["mid", "Middle"], ["top", "Top"]], show: "pathOn", help: "Which part of the letters touches the curve: their bottom (the usual), their middle (the line runs through them) or their top (they hang from it)." },
			{ k: "pathOff", label: "Distance from curve", type: "range", min: -200, max: 200, step: 1, unit: "px", show: "pathOn" },
			{ k: "bgOn", label: "Background box", type: "check", hide: "pathOn" }, { k: "bgColor", label: "Box colour", type: "color", show: "bgOn", hide: "pathOn" }, { k: "bgPad", label: "Padding", type: "range", min: 0, max: 80, step: 1, unit: "px", show: "bgOn", hide: "pathOn" }, { k: "bgRadius", label: "Corners", type: "range", min: 0, max: 80, step: 1, unit: "px", show: "bgOn", hide: "pathOn" },
			{ k: "strokeOn", label: "Outline", type: "check" }, { k: "stroke", label: "Outline colour", type: "color", show: "strokeOn" }, { k: "strokeW", label: "Outline width", type: "range", log: true, min: 0, max: 300, step: 1, unit: "px", show: "strokeOn" },
			{ k: "shadowOn", label: "Shadow", type: "check" }, { k: "shadow", label: "Shadow colour", type: "color", show: "shadowOn" }, { k: "shadowBlur", label: "Blur", type: "range", min: 0, max: 60, step: 1, unit: "px", show: "shadowOn" }, { k: "shadowDx", label: "Shadow X", type: "range", min: -60, max: 60, step: 1, unit: "px", show: "shadowOn" }, { k: "shadowDy", label: "Shadow Y", type: "range", min: -60, max: 60, step: 1, unit: "px", show: "shadowOn" },
			{ type: "button", label: "Load font file…", act: function () { PE.pickFontFile(); } }, { type: "button", label: "Yellow label", act: function () { preset({ bgOn: true, bgColor: "#ffeb3b", color: "#111111", bold: true, bgPad: 14, bgRadius: 8 }); } }, { type: "button", label: "Red callout", act: function () { preset({ bgOn: true, bgColor: "#e53935", color: "#ffffff", bold: true, bgPad: 14, bgRadius: 10 }); } }, { type: "button", label: "Meme text", act: function () { preset({ bgOn: false, color: "#ffffff", strokeOn: true, stroke: "#000000", strokeW: 6, bold: true, font: "Impact, 'Arial Black', sans-serif", align: "center" }); } }],
		optsTarget: function () { var L = PE.active(); return L && L.type === "text" && L.text ? L.text : null; },
		optGet: function (k) {   // B / I / U while a text is open show the selected letters; with mixed styles, ticked = every letter has it
			if (k === "size") { var Ls = te ? te.L : null, rs = Ls && selRange(); if (rs && Ls.text) { var rz = PE.textSizes(Ls.text); return Math.round(Ls.text.size * (rz ? rz[rs[0]] : 1) * 10) / 10; } return undefined; }
			if (!BITS[k]) return undefined; var L = te ? te.L : PE.active(); if (!L || L.type !== "text" || !L.text) return undefined; var t = L.text, r = PE.textRich(t), rg = selRange();
			if (rg) return P.richAll(r || String(PE.textMask(t)).repeat(t.str.length), rg[0], rg[1], BITS[k]); return undefined;
		},
		beforeopt: function (k) { if (te && !PE.hasPendingKey("textstyle")) PE.textCheckpoint("Type text"); if (k === "size") { var Lb = PE.active(); sizeBefore = Lb && Lb.text ? Lb.text.size : null; } },   // round 9: what was typed before a style change is its own undo step
		onopt: function (k, v) { var L = PE.active(); if (!L || L.type !== "text") return; var t = L.text;
			if (BITS[k]) { var rg = te && te.L === L ? selRange() : null; if (rg) styleRange(L, BITS[k], rg[0], rg[1], v); else if (PE.textRich(t)) styleRange(L, BITS[k], 0, t.str.length, v); lastSig = ""; }
			if (k === "pathOn") {   // straight <-> curved: the letters stay about where they were (the layer is centred on the curve's centre)
				var cr = Math.cos(L.rot), sr = Math.sin(L.rot);
				if (v) { t.pathOn = false; L._lay = null; var lw0 = PE.textLayout(L).lw.reduce(function (m2, w) { return Math.max(m2, w); }, 0); t.pathOn = true; L._lay = null; var r0 = Math.max(40, Math.round(lw0 / Math.PI * 1.15)); t.pathRx = t.pathRy = r0; t.pathStart = 0; t.pathDir = "cw"; t.pathSide = "base"; t.pathOff = 0; t.align = "center"; t.fit = false; L.cx -= sr * r0 * L.sy; L.cy += cr * r0 * L.sy; }
				else { var r1 = +t.pathRy || 0; L.cx += sr * r1 * L.sy; L.cy -= cr * r1 * L.sy; }
				PE.opt.text.pathOn = false;   // the next new text is straight again (tick "On a curve" with no text selected to make curved ones)
				setTimeout(function () { PE.emit("opts", "text"); }, 0);
			}
			if (k === "fit" && v) { var ly = PE.textLayout(L); if (!(t.wrapW > 0)) t.wrapW = Math.round(ly.mw); if (!(t.boxH > 0)) t.boxH = Math.round(ly.bh); setTimeout(function () { PE.emit("opts", "text"); }, 0); }
			if (k === "size" && te && te.L === L && selRange() && sizeBefore > 0) {   // only the highlighted letters change size (like GIMP / Camtasia / Word)
				var rg2 = selRange(), n2 = String(t.str).length, ns2 = P.sizeNorm(P.sizeSet(PE.textSizes(t), n2, rg2[0], rg2[1], v / sizeBefore)); t.size = sizeBefore; PE.opt.text.size = sizeBefore;
				if (ns2.rsz) t.rsz = ns2.rsz; else { t.rsz = null; t.size = Math.round(sizeBefore * ns2.k * 10) / 10; }
			}
			else if (k === "size" && t.fit) { t.fit = false; PE.opt.text.fit = false; PE.toast("Auto-fit text is off now, so the size you set is kept"); setTimeout(function () { PE.emit("opts", "text"); }, 0); }
			PE.renderText(L); PE.touch(L); if (te) { placeEditor(); poke(); }
			PE.later("textstyle", function () { if (te) PE.textCheckpoint("Text style"); else PE.commit("Text style"); }, 450); },   // round 9: a style change is its own undo step, also while the text is open (a slider drag = one step)
		overlay: function (x, v) {
			var A = PE.active();
			if (hoverT && hoverT !== A && PE.doc.layers.indexOf(hoverT) >= 0 && !te) drawFrame(x, hoverT, false);
			if (hoverE && !te) drawEllipseGuide(x, hoverE, true);
			if (A && A.type === "text" && A.text && A.text.pathOn) drawPathGuide(x, A);
			if (A && A.type === "text" && A.text) { drawFrame(x, A, !!te); if (te && te.L === A) drawCaret(x, v); }
			if (A && A.type === "text" && A.text) { PE.drawTextBoxHandles(x, A); drawCorners(x, A); }
			if (A && A.type === "text" && A.text) PE.drawTextMoveGrip(x, A);
		},
		hover: function (e) { if (!PE.doc) return; var h = hitText(e, null); if (h !== hoverT) { hoverT = h; PE.invalidateOverlay(); }
			var he = !h && !te ? ellipseAt(e) : null; if ((he && he.L) !== (hoverE && hoverE.L)) { hoverE = he; PE.invalidateOverlay(); } else hoverE = he;
			if (anchorHit(PE.active(), e)) { PE.els.over.style.cursor = "grab"; return; } if (he) { PE.els.over.style.cursor = "copy"; return; } var A = PE.active(), ch = cornerHit(A, e), hh = ch ? { hx: (ch[0] + 1) / 2, hy: (ch[1] + 1) / 2 } : A && A.type === "text" ? PE.textBoxHit(A, e) : null; PE.els.over.style.cursor = hh ? PE.textBoxCursor(hh, A) : (A && PE.textMoveHit(A, e)) ? "move" : "text"; },
		move: function (e) {
			if (panc) { var gq = PE.textPathGeom(panc.L), ql = PE.toLayerPt(panc.L, e.x, e.y), pq = gq.lay.path, deg = Math.atan2((ql.x - pq.cx) / pq.rx, -(ql.y - pq.cy) / pq.ry) * 180 / Math.PI; if (!e.shift) deg = Math.round(deg); else deg = Math.round(deg / 15) * 15; panc.L.text.pathStart = deg; PE.opt.text.pathStart = deg; PE.renderText(panc.L); PE.touch(panc.L); panc.moved = true; if (te && te.L === panc.L) placeEditor(); PE.emit("opts", "text"); return; }
			if (bsc) { PE.textScaleMove(bsc, e); return; }
			if (bw) { PE.textBoxMove(bw, e); return; }
			if (tmv) { var dx = e.x - tmv.x0, dy = e.y - tmv.y0; if (e.shift) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; } if (!tmv.moved && Math.hypot(e.sx - tmv.sx, e.sy - tmv.sy) < 2) return; tmv.L.cx = tmv.cx + dx; tmv.L.cy = tmv.cy + dy; tmv.moved = true; PE.invalidate(); if (te && te.L === tmv.L) placeEditor(); return; }
			if (tdrag && te) { setSel(tdrag.a, indexAt(te.L, e.x, e.y)); }
		},
		up: function () { if (panc) { var p0 = panc; panc = null; if (p0.moved) { if (te) PE.textCheckpoint("Move text on curve"); else PE.commit("Move text on curve"); } if (te) PE.focusText(); return; } if (tmv) { var m0 = tmv; tmv = null; if (m0.moved) { if (te) PE.textCheckpoint("Move text"); else PE.commit("Move text"); } else if (m0.how !== "grip") { m0.ev._noMove = true; PE.tools.text.down(m0.ev); tdrag = null; } if (te) PE.focusText(); return; }   /* round 12: a click on the outline that did not move still edits the text */ if (bsc) { var s0 = bsc; bsc = null; if (s0.moved) { if (te) PE.textCheckpoint("Text size"); else PE.commit("Text size"); } if (te) PE.focusText(); tdrag = null; return; } if (bw) { var w0 = bw; bw = null; if (w0.moved) { if (te) PE.textCheckpoint("Text box"); else PE.commit("Text box"); } } tdrag = null; },
		dbl: function (e) { if (!te || !PE.layerAtPoint(te.L, e.x, e.y)) return; var w = P.wordAt(te.L.text.str, indexAt(te.L, e.x, e.y)); setSel(w[0], w[1]); tdrag = null; lastDbl = { t: Date.now(), x: e.sx, y: e.sy }; },
		down: function (e) {
			var A0 = te ? te.L : PE.active(); if (anchorHit(A0, e)) { panc = { L: A0, orig: A0.text.pathStart, moved: false }; tdrag = null; return; }   // the orange dot on a curved text: slide the text round its curve
			var cq = cornerHit(A0, e); if (cq) { bsc = PE.textScaleStart(A0, cq[0], cq[1], e, e.alt); tdrag = null; return; }   // corner = text size, right here in the Text tool (Alt: about the centre)
			var hh = A0 && A0.type === "text" ? PE.textBoxHit(A0, e) : null; if (hh) { bw = PE.textBoxStart(A0, hh); return; }
			var mh = !e._noMove && A0 && PE.textMoveHit(A0, e); if (mh) { tmv = { L: A0, how: mh, ev: e, x0: e.x, y0: e.y, sx: e.sx, sy: e.sy, cx: A0.cx, cy: A0.cy, moved: false }; tdrag = null; return; }
			var hit = hitText(e, te ? te.L : PE.active());
			if (te && hit === te.L) {
				var idx = indexAt(hit, e.x, e.y), ta = editor();
				if (Date.now() - lastDbl.t < 450 && Math.hypot(e.sx - lastDbl.x, e.sy - lastDbl.y) < 6) { var lay = PE.textLayout(hit), ln = lay.lines[P.caretLine(lay.lines, idx).line]; setSel(ln.start, ln.end); lastDbl.t = 0; return; }   // triple-click = the whole line
				var a = e.shift ? anchorIdx(ta) : idx; setSel(a, idx); tdrag = { a: a }; PE.focusText(); return;
			}
			if (!hit) { var nearL = te ? te.L : PE.active(); if (nearL && nearL.type === "text" && nearL.text && (nearL.text.pathOn ? PE.textPathHit(nearL, e.x, e.y, 14 / Math.max(1e-6, PE.view.zoom)) : nearFrame(nearL, e, 14))) hit = nearL; }   // round 9: a click just outside the text's box (aiming for its edge) stays with that text instead of starting a new, default one
			if (te && hit === te.L) { var ik = indexAt(hit, e.x, e.y); setSel(ik, ik); tdrag = { a: ik }; PE.focusText(); return; }
			if (te) { PE.endTextEdit(false); if (!hit) return; }   // a click outside finishes the edit; the next click on empty canvas starts a new text
			if (hit) { PE.setActive(hit.id); var i2 = indexAt(hit, e.x, e.y); openEdit(hit, false, i2); tdrag = { a: i2 }; return; }
			var ell = ellipseAt(e); if (ell) { textOnEllipse(ell, e); return; }   // a click on an ellipse's outline: type along it (Photoshop / Photopea "type on a path")
			var o = JSON.parse(JSON.stringify(PE.opt.text)); o.str = ""; var L = PE.makeLayer({ type: "text", name: "Text", text: o, w: 4, h: 4 }); PE.renderText(L); var pd = PE.textLayout(L).pad;
			if (o.pathOn) { L.cx = e.x; L.cy = e.y + Math.abs(o.pathRy || 0); } else { L.cx = e.x - pd + L.canvas.width / 2; L.cy = e.y - pd + L.canvas.height / 2; }   // a new curved text: the click is where its letters go (top of the circle)
			PE.addLayer(L); openEdit(L, true, 0);
		}, cancel: function () { if (panc) { panc.L.text.pathStart = panc.orig; PE.renderText(panc.L); PE.touch(panc.L); panc = null; } if (tmv) { tmv.L.cx = tmv.cx; tmv.L.cy = tmv.cy; PE.invalidate(); tmv = null; } if (bw) { PE.textBoxAbort(bw); bw = null; } if (bsc) { PE.textBoxAbort(bsc); bsc = null; } PE.endTextEdit(false); hoverT = null; } });
	function preset(o) { for (var k in o) PE.optSet("text", k, o[k]); PE.emit("opts", "text"); }
	/* open the active text layer for editing: at = a point on the canvas (caret there, from a double-click with the Move tool), else everything selected */
	PE.editActiveText = function (at) { var L = PE.active(); if (L && L.type === "text") { PE.setTool("text"); openEdit(L, false, at ? indexAt(L, at.x, at.y) : "all"); } };
	/* ---------- shapes and annotations ---------- */
	function rr(x, bx, by, bw, bh, r) { r = Math.min(r, bw / 2, bh / 2); x.moveTo(bx + r, by); x.arcTo(bx + bw, by, bx + bw, by + bh, r); x.arcTo(bx + bw, by + bh, bx, by + bh, r); x.arcTo(bx, by + bh, bx, by, r); x.arcTo(bx, by, bx + bw, by, r); x.closePath(); }
	function contrast(hex) { var c = P.hexToRgb(hex); return (c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114) > 150 ? "#111111" : "#ffffff"; }
	function norm(a, b, sq) { var x1 = b.x, y1 = b.y; if (sq) { var d = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)); x1 = a.x + Math.sign(b.x - a.x || 1) * d; y1 = a.y + Math.sign(b.y - a.y || 1) * d; } return { x: Math.min(a.x, x1), y: Math.min(a.y, y1), w: Math.abs(x1 - a.x), h: Math.abs(y1 - a.y), x1: x1, y1: y1 }; }
	function drawShape(x, kind, a, b, o, sq, fg, bg) {
		fg = fg || PE.fg; bg = bg || PE.bg; var sw = o.width, r = norm(a, b, sq);
		x.lineJoin = "round"; x.lineCap = "round"; x.lineWidth = sw;
		if (o.shadow) { x.shadowColor = "rgba(0,0,0,0.45)"; x.shadowBlur = 8; x.shadowOffsetX = 2; x.shadowOffsetY = 3; }
		if (kind === "line" || kind === "arrow") {
			var ex = sq ? r.x1 : b.x, ey = sq ? r.y1 : b.y, ang = Math.atan2(ey - a.y, ex - a.x), hl = Math.max(12, sw * 4.5), len = Math.hypot(ex - a.x, ey - a.y);
			x.strokeStyle = fg; x.fillStyle = fg; x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(kind === "arrow" && len > hl ? ex - Math.cos(ang) * hl * 0.7 : ex, kind === "arrow" && len > hl ? ey - Math.sin(ang) * hl * 0.7 : ey); x.stroke();
			if (kind === "arrow" && len > 2) { var hw = hl * 0.55; x.beginPath(); x.moveTo(ex, ey); x.lineTo(ex - Math.cos(ang) * hl + Math.sin(ang) * hw, ey - Math.sin(ang) * hl - Math.cos(ang) * hw); x.lineTo(ex - Math.cos(ang) * hl - Math.sin(ang) * hw, ey - Math.sin(ang) * hl + Math.cos(ang) * hw); x.closePath(); x.fill(); }
			return;
		}
		x.beginPath();
		if (kind === "ellipse") x.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, 6.2832);
		else if (kind === "round" || kind === "callout" && false) rr(x, r.x, r.y, r.w, r.h, o.radius);
		else if (kind === "callout") {
			var rad = Math.min(o.radius, r.w / 2, r.h / 2), tx0 = r.x + Math.min(r.w * 0.2, 40), tx1 = r.x + Math.min(r.w * 0.2 + 36, r.w - rad), tipx = r.x - Math.min(r.w * 0.12, 20), tipy = r.y + r.h + Math.min(r.h * 0.4, 36);
			x.moveTo(r.x + rad, r.y); x.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, rad); x.arcTo(r.x + r.w, r.y + r.h, tx1, r.y + r.h, rad); x.lineTo(tx1, r.y + r.h); x.lineTo(tipx, tipy); x.lineTo(tx0, r.y + r.h); x.arcTo(r.x, r.y + r.h, r.x, r.y, rad); x.arcTo(r.x, r.y, r.x + r.w, r.y, rad); x.closePath();
		} else if (kind === "badge") { var br = Math.max(3, o.badge / 2); x.arc(a.x, a.y, br, 0, 6.2832); }
		else x.rect(r.x, r.y, r.w, r.h);
		if (kind === "highlight") { x.fillStyle = fg; x.fill(); return; }
		if (kind === "badge") { x.fillStyle = fg; x.fill(); if (o.stroke) { x.strokeStyle = bg; x.lineWidth = Math.max(2, o.badge / 12); x.stroke(); } x.shadowColor = "transparent"; x.fillStyle = contrast(fg); x.font = "bold " + Math.round(o.badge * 0.55) + "px Arial, Helvetica, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(String(o.next), a.x, a.y + o.badge * 0.04); return; }
		if (o.fill) { x.fillStyle = bg; x.fill(); x.shadowColor = "transparent"; }
		if (o.stroke) { x.strokeStyle = fg; x.stroke(); }
	}
	function shapePad(kind, o) { return Math.ceil(o.width + (o.shadow ? 16 : 0) + (kind === "arrow" ? Math.max(12, o.width * 4.5) : 0) + (kind === "callout" ? 60 : 0) + 4); }
	function shapeBox(kind, a, b, o, sq) {
		var r = norm(a, b, sq), p = shapePad(kind, o);
		if (kind === "line" || kind === "arrow") { var ex = sq ? r.x1 : b.x, ey = sq ? r.y1 : b.y; r = { x: Math.min(a.x, ex), y: Math.min(a.y, ey), w: Math.abs(ex - a.x), h: Math.abs(ey - a.y) }; }
		if (kind === "badge") { var br = Math.max(3, o.badge / 2); r = { x: a.x - br, y: a.y - br, w: br * 2, h: br * 2 }; }
		return { x: Math.floor(r.x - p), y: Math.floor(r.y - p), w: Math.ceil(r.w + p * 2), h: Math.ceil(r.h + p * 2) };
	}
	var sh = null;
	var KINDS = [["rect", "Rectangle"], ["round", "Rounded box"], ["ellipse", "Ellipse"], ["line", "Line"], ["arrow", "Arrow"], ["callout", "Callout bubble"], ["badge", "Step number"], ["highlight", "Highlight"], ["redact", "Blur / hide area"]];
	var KNAMES = {}; KINDS.forEach(function (k) { KNAMES[k[0]] = k[1]; });
	PE.defTool({ id: "shape", name: "Shapes & Annotations", key: "u", icon: "▭", opts: { kind: "rect", fill: false, stroke: true, width: 6, radius: 12, opacity: 100, newLayer: true, shadow: false, badge: 56, next: 1, redact: "pixelate", amount: 14 },
		ui: [{ type: "note", when: function () { return !!shapeTarget(); }, label: "✎ Editing the selected shape: changes apply to it. Drag on the picture to draw a new one." }, { k: "kind", label: "Shape", type: "select", options: KINDS }, { k: "fgc", label: "Colour", type: "color", hideFor: ["redact"], help: "The outline, line, arrow, highlight and step-number colour (the same as the foreground colour in the Colour panel)." }, { k: "bgc", label: "Fill colour", type: "color", showFor: ["rect", "round", "ellipse", "callout", "badge"], help: "The fill colour of boxes and bubbles, and the ring of a step number (the same as the background colour in the Colour panel)." }, { k: "stroke", label: "Outline", type: "check", hideFor: ["line", "arrow", "badge", "highlight", "redact"] }, { k: "fill", label: "Fill (background colour)", type: "check", hideFor: ["line", "arrow", "badge", "highlight", "redact"] }, { k: "width", label: "Line width", type: "range", min: 1, max: 80, step: 1, unit: "px", hideFor: ["badge", "highlight", "redact"] }, { k: "radius", label: "Corner radius", type: "range", min: 0, max: 120, step: 1, unit: "px", showFor: ["round", "callout"] },
			{ k: "badge", label: "Badge size", type: "range", log: true, min: 6, max: 1000, step: 1, unit: "px", showFor: ["badge"] }, { k: "next", label: "Next number", type: "number", showFor: ["badge"] },
			{ k: "redact", label: "Hide with", type: "seg", options: [["pixelate", "Pixelate"], ["blur", "Blur"], ["solid", "Solid"]], showFor: ["redact"] }, { k: "amount", label: "Strength", type: "range", log: true, min: 2, max: 300, step: 1, showFor: ["redact"] },
			{ k: "opacity", label: "Opacity", type: "range", min: 5, max: 100, step: 1, unit: "%", hideFor: ["redact"] }, { k: "shadow", label: "Drop shadow", type: "check", hideFor: ["redact", "highlight"] }, { k: "newLayer", label: "On a new layer", type: "check", hideFor: ["redact"] }],
		hint: "Drag to draw (Shift = square / straight). Outline uses the foreground colour, fill uses the background colour. Step numbers: just click. Each lands on its own layer so you can move or delete it.",
		optsTarget: function () { var L = shapeTarget(); return L ? L.shape.o : null; },
		optGet: function (k) { var L = shapeTarget(); if (k === "fgc") return L ? L.shape.fg : PE.fg; if (k === "bgc") return L ? L.shape.bg : PE.bg; if (!L) return undefined; if (k === "kind") return L.shape.kind; if (k === "opacity") return Math.round(L.opacity * 100); if (k === "newLayer") return PE.opt.shape.newLayer; return L.shape.o[k] !== undefined ? L.shape.o[k] : undefined; },
		onopt: function (k, v) { var L = shapeTarget(); if (!L) return; var s = L.shape; delete s.o.kind; delete s.o.opacity; delete s.o.newLayer; delete s.o.fgc; delete s.o.bgc;
			if (k === "kind") { if (v === "redact" || (v === "badge") !== (s.kind === "badge")) { PE.toast(v === "redact" ? "Blur / hide area makes a new layer: drag on the picture" : "Draw a new step number by clicking on the picture"); return; } s.kind = v; L.name = KNAMES[v]; if (v === "highlight") L.blend = "multiply"; else if (L.blend === "multiply") L.blend = "normal"; PE.emit("layers"); }
			else if (k === "opacity") { L.opacity = v / 100; PE.invalidate(); PE.later("shape", function () { PE.commit("Shape opacity"); }, 500); return; }
			else if (k === "fgc") s.fg = v; else if (k === "bgc") s.bg = v; else if (k === "newLayer") return;
			PE.shapeRender(L); PE.later("shape", function () { PE.commit("Edit shape"); }, 500); },
		down: function (e) { var o = PE.opt.shape; sh = { a: e, b: e, sq: false }; if (o.kind === "badge") { sh.b = e; } },
		move: function (e) { if (sh) { sh.b = e; sh.sq = e.shift; PE.invalidateOverlay(); } },
		up: function (e) {
			var s = sh; sh = null; if (!s) return; var o = PE.opt.shape, kind = o.kind, a = s.a, b = s.b;
			if (kind !== "badge" && Math.hypot(b.x - a.x, b.y - a.y) < 3) { var hit = PE.layerAt(a.x, a.y); if (hit && hit.shape && hit.id !== PE.doc.activeId) { PE.setActive(hit.id); PE.toast("Selected \u201c" + hit.name + "\u201d: change its settings in the bar above"); } return; }
			var box = shapeBox(kind, a, b, o, s.sq);
			if (kind === "redact") { redact(box, norm(a, b, s.sq), o); return; }
			var c = mk(box.w, box.h), x = c.getContext("2d"); x.translate(-box.x, -box.y); drawShape(x, kind, a, b, o, s.sq); x.setTransform(1, 0, 0, 1, 0, 0);
			var op = o.opacity / 100;
			if (PE.sel) PE.restrictToSel(x, box.x, box.y, box.w, box.h);
			if (o.newLayer || !PE.active()) { var L = PE.makeLayer({ canvas: c, x: box.x, y: box.y, name: KNAMES[kind] }); L.opacity = op; if (kind === "highlight") L.blend = "multiply";
				if (!PE.sel) L.shape = { v: 1, kind: kind, a: { x: a.x - box.x, y: a.y - box.y }, b: { x: b.x - box.x, y: b.y - box.y }, sq: !!s.sq, fg: PE.fg, bg: PE.bg, o: { fill: o.fill, stroke: o.stroke, width: o.width, radius: o.radius, shadow: o.shadow, badge: o.badge, next: o.next } };   // kept so the shape can be changed later (line width, colours, corners ...)
				PE.addLayer(L); PE.commit("Add " + KNAMES[kind].toLowerCase()); }
			else { var A = PE.active(); if (!PE.prepare(A)) return; PE.paintInto(A, c, box.x, box.y, { alpha: op }); PE.commit(KNAMES[kind]); }
			if (kind === "badge") { PE.opt.shape.next++; PE.emit("opts", "shape"); }
		},
		overlay: function (x) {
			if (!sh) return; var o = PE.opt.shape, v = PE.view, kind = o.kind; x.save(); x.setTransform(v.dpr * v.zoom, 0, 0, v.dpr * v.zoom, v.dpr * v.px, v.dpr * v.py); x.globalAlpha = kind === "redact" ? 1 : o.opacity / 100;
			if (kind === "redact") { var r = norm(sh.a, sh.b, sh.sq); x.setLineDash([6 / v.zoom, 5 / v.zoom]); x.lineWidth = 1.5 / v.zoom; x.strokeStyle = "#ff3d3d"; x.fillStyle = "rgba(255,61,61,0.15)"; x.fillRect(r.x, r.y, r.w, r.h); x.strokeRect(r.x, r.y, r.w, r.h); }
			else drawShape(x, kind, sh.a, sh.b, o, sh.sq); x.restore();
		}, cancel: function () { sh = null; } });
	/* the shape being edited: the active layer, when it still remembers how it was drawn */
	function shapeTarget() { var L = PE.doc && PE.active(); return L && L.shape && !L.locked ? L : null; }
	PE.shapeTarget = shapeTarget;
	/* redraw a shape layer from its settings, keeping it where it is on the picture (also when it was moved, scaled or turned) */
	PE.shapeRender = function (L) {
		var s = L.shape; if (!s) return; if (s.kind === "redact") { PE.redactRender(L); return; } var o = s.o, box = shapeBox(s.kind, s.a, s.b, o, s.sq), c = mk(Math.max(1, box.w), Math.max(1, box.h)), x = c.getContext("2d");
		x.translate(-box.x, -box.y); drawShape(x, s.kind, s.a, s.b, o, s.sq, s.fg, s.bg);
		var ow = L.canvas.width, oh = L.canvas.height, dx = (box.x + box.w / 2 - ow / 2) * L.sx, dy = (box.y + box.h / 2 - oh / 2) * L.sy, cs = Math.cos(L.rot), sn = Math.sin(L.rot);
		L.cx += cs * dx - sn * dy; L.cy += sn * dx + cs * dy;
		if (L.mask) { var m = mk(c.width, c.height), mx = m.getContext("2d"); mx.fillStyle = "#fff"; mx.fillRect(0, 0, m.width, m.height); mx.drawImage(L.mask, -box.x, -box.y); L.mask = m; }
		if (L.crop) L.crop = P.shiftCrop(L.crop, -box.x, -box.y, c.width, c.height);
		s.a = { x: s.a.x - box.x, y: s.a.y - box.y }; s.b = { x: s.b.x - box.x, y: s.b.y - box.y };
		L.canvas = c; L.rev++; PE.invalidate(); PE.invalidateOverlay();
	};
	PE.on("opts", function (id) { if (id !== "shape") return; var o = PE.opt.shape; if (shapeTarget()) { o.fgc = o.bgc = null; return; } if (o.fgc && o.fgc !== PE.fg) PE.setFg(o.fgc); if (o.bgc && o.bgc !== PE.bg) PE.setBg(o.bgc); o.fgc = o.bgc = null; });
	/* Blur / hide part of the picture (the "redact" shape kind and the Blur / Hide Area tool): the area is copied from the merged picture, blurred,
	   pixelated or covered, and put on its own layer on top. The layer remembers how it was made (L.shape kind "redact"), so choosing another style
	   or strength while it is selected redraws it from what is under it now. */
	function redactName(m) { return m === "solid" ? "Hidden area" : m === "blur" ? "Blurred area" : "Pixelated area"; }
	function redactPaint(x, w, h, o, color) {
		if (o.redact === "solid") { x.fillStyle = color || PE.fg; x.fillRect(0, 0, w, h); return; }
		var id = x.getImageData(0, 0, w, h); if (o.redact === "blur") { P.gaussianBlur(id.data, w, h, o.amount); P.gaussianBlur(id.data, w, h, o.amount); } else P.pixelate(id.data, w, h, Math.max(2, o.amount)); x.putImageData(id, 0, 0);
	}
	function redact(box, r, o, color) {
		var x0 = Math.max(0, Math.floor(r.x)), y0 = Math.max(0, Math.floor(r.y)), x1 = Math.min(PE.doc.w, Math.ceil(r.x + r.w)), y1 = Math.min(PE.doc.h, Math.ceil(r.y + r.h)), w = x1 - x0, h = y1 - y0; if (w < 2 || h < 2) return null;
		var flat = PE.flatten(), c = mk(w, h), x = c.getContext("2d"); x.drawImage(flat, x0, y0, w, h, 0, 0, w, h);
		color = color || PE.fg; redactPaint(x, w, h, o, color);
		var masked = !!PE.sel; if (masked) PE.restrictToSel(x, x0, y0, w, h);
		var L = PE.makeLayer({ canvas: c, x: x0, y: y0, name: redactName(o.redact) });
		if (!masked) L.shape = { v: 1, kind: "redact", a: { x: 0, y: 0 }, b: { x: w, y: h }, sq: false, fg: color, bg: PE.bg, o: { redact: o.redact, amount: o.amount } };
		PE.addLayer(L, PE.doc.layers.length); PE.setActive && PE.setActive(L.id); PE.commit(o.redact === "solid" ? "Hide area" : o.redact === "blur" ? "Blur area" : "Pixelate area"); return L;
	}
	/* redraw a blur / hide layer where it sits now (after a style or strength change, or after it was moved) */
	PE.redactRender = function (L) {
		var s = L.shape; if (!s || s.kind !== "redact") return; var w = L.canvas.width, h = L.canvas.height;
		if (L.rot || Math.abs(L.sx - 1) > 1e-6 || Math.abs(L.sy - 1) > 1e-6) { PE.bake(L); if (!L.canvas) return; w = L.canvas.width; h = L.canvas.height; L.shape = s; }
		var og = PE.origin ? PE.origin(L) : { x: L.cx - w / 2, y: L.cy - h / 2 }, x0 = Math.round(og.x), y0 = Math.round(og.y);
		var vis = L.visible; L.visible = false; var flat; try { flat = PE.flatten(); } finally { L.visible = vis; }
		var c = mk(w, h), x = c.getContext("2d"); x.drawImage(flat, -x0, -y0); redactPaint(x, w, h, s.o, s.fg);
		L.canvas = c; L.name = redactName(s.o.redact); L.rev++; PE.invalidate(); PE.emit("layers");
	};
	var bh = null;
	PE.defTool({ id: "blur", name: "Blur / Hide Area", key: "p", icon: "▦", opts: { redact: "blur", amount: 24, color: "#000000" },
		ui: [{ type: "note", when: function () { return !!blurTarget(); }, label: "✎ Changing the selected blurred area. Drag on the picture to blur another part." },
			{ k: "redact", label: "Hide with", type: "seg", options: [["blur", "Blur"], ["pixelate", "Pixelate"], ["solid", "Solid colour"]], help: "Blur makes text unreadable but soft. Pixelate turns it into big squares (mosaic). Solid colour covers it completely: the safest for passwords, addresses and other private details." },
			{ k: "amount", label: "Strength", type: "range", log: true, min: 2, max: 300, step: 1, hideFor: ["solid"], help: "How strongly the area is blurred or how big the squares are. If you can still read the text, turn it up." },
			{ k: "color", label: "Colour", type: "color", showFor: ["solid"] }],
		hint: "Drag a box over the text or face you want to hide: it is blurred at once (Ctrl+Z undoes it). Each area is its own layer: click it later to change the style or strength, drag it with the Move tool, or delete it.",
		optsTarget: function () { var L = blurTarget(); return L ? L.shape.o : null; },
		optGet: function (k) { var L = blurTarget(); if (k === "kind") return L ? L.shape.o.redact : PE.opt.blur.redact; if (!L) return undefined; if (k === "color") return L.shape.fg; return L.shape.o[k]; },
		onopt: function (k, v) { var L = blurTarget(); if (!L) return; delete L.shape.o.color; delete L.shape.o.kind; if (k === "color") L.shape.fg = v; PE.redactRender(L); PE.later("blur", function () { PE.commit("Change blurred area"); }, 500); },
		down: function (e) { bh = { a: e, b: e, sq: false }; },
		move: function (e) { if (bh) { bh.b = e; bh.sq = e.shift; PE.invalidateOverlay(); } },
		up: function (e) {
			var s = bh; bh = null; if (!s) return; var a = s.a, b = s.b;
			if (Math.hypot(b.x - a.x, b.y - a.y) < 4) { var hit = PE.layerAt(a.x, a.y); if (hit && hit.shape && hit.shape.kind === "redact") { PE.setActive(hit.id); PE.emit("opts", "blur"); PE.toast("Selected \u201c" + hit.name + "\u201d: change the style or strength in the bar above"); } else PE.toast("Drag a box over the part you want to blur"); return; }
			var o = PE.opt.blur, r = norm(a, b, s.sq), L = redact(null, r, { redact: o.redact, amount: o.amount }, o.color);
			if (L) PE.emit("opts", "blur");
		},
		overlay: function (x) {
			var v = PE.view; x.save(); x.setTransform(v.dpr * v.zoom, 0, 0, v.dpr * v.zoom, v.dpr * v.px, v.dpr * v.py);
			var T = blurTarget(); if (T && !bh) { var og = PE.origin ? PE.origin(T) : { x: T.cx - T.canvas.width / 2, y: T.cy - T.canvas.height / 2 }; x.setLineDash([5 / v.zoom, 4 / v.zoom]); x.lineWidth = 1.5 / v.zoom; x.strokeStyle = "#7c3aed"; x.strokeRect(og.x, og.y, T.canvas.width * T.sx, T.canvas.height * T.sy); }
			if (bh) { var r = norm(bh.a, bh.b, bh.sq); x.setLineDash([6 / v.zoom, 5 / v.zoom]); x.lineWidth = 1.5 / v.zoom; x.strokeStyle = "#ff3d3d"; x.fillStyle = "rgba(255,61,61,0.15)"; x.fillRect(r.x, r.y, r.w, r.h); x.strokeRect(r.x, r.y, r.w, r.h); }
			x.restore();
		}, cancel: function () { bh = null; } });
	function blurTarget() { var L = PE.doc && PE.active(); return L && L.shape && L.shape.kind === "redact" && !L.locked ? L : null; }
	PE.blurTarget = blurTarget;
	/* open the blur tool from a menu / button / the Simple rail, with a word of help */
	PE.startBlur = function (mode) { if (mode) PE.opt.blur.redact = mode; PE.setTool("blur"); PE.emit("opts", "blur"); if (!PE.doc) { PE.toast("Open a picture first, then drag a box over the part to blur"); return; } if (PE.sel && PE.selBounds()) { blurSelection(); return; } PE.toast("Drag a box over the text or face you want to hide"); };
	function blurSelection() { var b = PE.selBounds(), o = PE.opt.blur; redact(null, b, { redact: o.redact, amount: o.amount }, o.color); }
})();
