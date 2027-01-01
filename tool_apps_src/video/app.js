/* MES Video Editor (mes.fm/video): the media bin, the inspector, menus, keyboard shortcuts, sound clean-up (noise removal through
 * window.MESDenoise from /main_js/denoise.js, loudness normalising with MESVed's R128 meter), project files and the export dialog.
 * The model / timeline maths are in lib.js (MESVed), the engine in core.js / preview.js / timeline.js / export.js. Nothing is uploaded. */
(function () {
	"use strict";
	var VE = window.VE; if (!VE) return;
	var V = VE.V, C = window.MESConv, $ = function (id) { return document.getElementById(id); }, app = $("vd-app"), esc = VE.esc;
	var KEY = "mes-video-editor:v1", UI = { win: false };
	try { var sv = JSON.parse(localStorage.getItem(KEY)); if (sv) Object.assign(UI, sv); } catch (e) { /* ignore */ }
	function saveUI() { try { localStorage.setItem(KEY, JSON.stringify(UI)); } catch (e) { /* ignore */ } }
	function download(blob, name) { var a = document.createElement("a"), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); }
	var toastT = 0;
	function toast(msg, ms) { var t = $("vd-toast"); t.textContent = msg; t.hidden = !msg; clearTimeout(toastT); if (msg) toastT = setTimeout(function () { t.hidden = true; }, ms || 4200); }
	VE.on("notice", function (m) { toast(m, 6000); });
	var support = { webcodecs: !!(window.VideoEncoder && window.VideoDecoder && window.AudioDecoder) };
	if (!support.webcodecs) toast("This browser cannot edit video here (no WebCodecs). Use Chrome, Edge or Brave on a computer.", 15000);

	/* ---------- media bin ---------- */
	var binSel = {};
	function binRow(m) {
		var meta = m.kind === "image" ? (m.w ? m.w + "×" + m.h : "picture") : (m.dur ? V.short(m.dur).replace(/\.\d$/, "") : "") + (m.w ? " · " + m.w + "×" + m.h : "") + (m.kind === "audio" ? " · sound" : "");
		var st = m.state === "ready" ? (m.converted ? "converted from " + esc(m.origName || "") : "") : m.state === "error" ? '<span class="vd-bad">' + esc(m.status) + "</span>" : m.state === "missing" ? '<span class="vd-bad">' + esc(m.status) + "</span>" : esc(m.status || "") + (m.pct ? '<i class="vd-mbar"><i style="width:' + Math.round(m.pct * 100) + '%"></i></i>' : "");
		var used = V.allClips(VE.root).filter(function (c) { return c.media === m.id; }).length;
		return '<div class="vd-mi' + (binSel[m.id] ? " is-sel" : "") + (m.state !== "ready" ? " is-wait" : "") + '" role="option" aria-selected="' + !!binSel[m.id] + '" data-mid="' + m.id + '" tabindex="0">' +
			'<canvas class="vd-mth" width="96" height="54" data-th="' + m.id + '"></canvas><div class="vd-mt"><div class="vd-mn" title="' + esc(m.name) + '">' + esc(m.name) + "</div><div class=\"vd-mm\">" + esc(meta) + (used ? " · on timeline" + (used > 1 ? " ×" + used : "") : "") + "</div><div class=\"vd-mm\">" + st + syncBadge(m) + (m.only && m.file ? ' <button type="button" class="vd-msync is-warn vd-monly" data-mdl="' + m.id + '" title="Never saved on your computer: starting a new project would lose it">⚠ only in this browser · Download</button>' : "") + "</div></div>" +
			'<span class="vd-mact"><button type="button" class="vd-btn vd-ico vd-sm" data-madd="' + m.id + '" title="Put it at the playhead" aria-label="Add ' + esc(m.name) + ' at the playhead"' + (m.state !== "ready" ? " disabled" : "") + '>+</button><button type="button" class="vd-btn vd-ico vd-sm" data-mrm="' + m.id + '" title="Remove from the project" aria-label="Remove ' + esc(m.name) + '">&times;</button></span></div>';
	}
	function renderBin() {
		var q = ($("vd-binsearch").value || "").toLowerCase().trim(), list = VE.bin.filter(function (m) { return !q || m.name.toLowerCase().indexOf(q) >= 0; });
		$("vd-binlist").innerHTML = list.length ? list.map(binRow).join("") : '<p class="vd-empty">' + (VE.bin.length ? "Nothing matches." : "No media yet.") + "</p>";
		list.forEach(paintThumb);
		$("vd-addsel").disabled = !Object.keys(binSel).some(function (id) { var m = VE.media(id); return m && m.state === "ready"; });
		$("vd-binhint").hidden = VE.bin.length > 2;
		var nu = unusedMedia().length, rb = $("vd-rmunused"); rb.hidden = !nu; rb.textContent = "Remove unused (" + nu + ")";
	}
	function unusedMedia() { var all = V.allClips(VE.root); return VE.bin.filter(function (m) { return m.state !== "working" && !all.some(function (c) { return c.media === m.id; }); }); }
	function paintThumb(m) {
		var cv = $("vd-binlist").querySelector('canvas[data-th="' + m.id + '"]'); if (!cv) return;
		var g = cv.getContext("2d"); g.fillStyle = "#1e293b"; g.fillRect(0, 0, 96, 54);
		var img = m.kind === "image" ? m.bitmap : m.thumbImg, iw = m.kind === "image" ? m.w : m.thumbW, ih = m.kind === "image" ? m.h : m.thumbH;
		if (img && iw) { var k = Math.min(96 / iw, 54 / ih); g.drawImage(img, 0, 0, iw, ih, (96 - iw * k) / 2, (54 - ih * k) / 2, iw * k, ih * k); }
		else if (m.kind === "audio" && m.peaks) { g.fillStyle = "#7dd3fc"; for (var x = 0; x < 96; x++) { var v = m.peaks[Math.floor(x / 96 * m.peaks.length)] / 255 * 24; g.fillRect(x, 27 - v, 1, v * 2 + 1); } }
		else { g.fillStyle = "#94a3b8"; g.font = "bold 12px Arial"; g.textAlign = "center"; g.fillText(m.kind === "audio" ? "SOUND" : (C.extOf(m.name) || "").toUpperCase(), 48, 31); }
	}
	/* clips whose file is missing: pick a file from the bin (or your computer) and every one of them uses it */
	function missGroups() {
		var g = {}, out = [];
		V.allClips(VE.root).forEach(function (c) {
			if (V.isGfx(c) || V.isGroup(c) || !c.media) return; var m = VE.media(c.media); if (m && m.state !== "missing") return;
			var x = g[c.media]; if (!x) { x = g[c.media] = { id: c.media, m: m, n: 0, end: 0, img: c.type === "image" }; out.push(x); }
			x.n++; x.end = Math.max(x.end, c.out || 0);
		});
		return out;
	}
	function missCands(gr) { return VE.bin.filter(function (m) { return m.state === "ready" && (gr.img ? m.kind === "image" : m.kind !== "image"); }); }
	function missGuess(gr, cands) {
		var best = null, bs = -1, nm = gr.m && (gr.m.origName || gr.m.name);
		cands.forEach(function (m) { var sc = (nm && (m.name === nm || m.origName === nm) ? 100 : 0) + (m.dur && m.dur >= gr.end - 0.2 ? 10 : 0) + (gr.m && gr.m.dur && m.dur && Math.abs(m.dur - gr.m.dur) < 1 ? 20 : 0); if (sc > bs) { bs = sc; best = m; } });
		return best;
	}
	var missEl = document.createElement("div"); missEl.id = "vd-miss"; missEl.className = "vd-miss"; var bh = app.querySelector(".vd-binhead"); bh.parentNode.insertBefore(missEl, bh.nextSibling);   // first, so it is seen even in a short panel
	var missFile = document.createElement("input"); missFile.type = "file"; missFile.hidden = true; missFile.accept = "video/*,audio/*,image/*,.avi,.mkv,.wmv,.flv,.mts,.m2ts,.trec"; document.body.appendChild(missFile);
	var missAll = document.createElement("input"); missAll.type = "file"; missAll.multiple = true; missAll.hidden = true; missAll.accept = missFile.accept; document.body.appendChild(missAll);
	missAll.onchange = function () { var fs = [].slice.call(missAll.files || []); missAll.value = ""; if (fs.length) importFiles(fs); };
	var missOpen = null;   // null = automatic: the list starts open for up to 3 missing files
	function renderMiss() {
		var gs = missGroups();
		missEl.hidden = !gs.length; if (!gs.length) { missEl.innerHTML = ""; return; }
		var nc = gs.reduce(function (a, g) { return a + g.n; }, 0), open = missOpen == null ? gs.length <= 3 : missOpen;
		var head = '<div class="vd-missh"><b>⚠ ' + (gs.length > 1 ? gs.length + " files are missing" : "1 file is missing") + " (" + nc + " clip" + (nc > 1 ? "s" : "") + ")</b>" +
			'<span class="vd-misst">' + (mdir.h ? "They are not in " + esc(mdir.h.name) + ". Link the folder they are in, or choose the files (same names relink by themselves)." : "Link the folder they are in and they come back by themselves (same file names), or choose the files.") + "</span>" +
			'<div class="vd-missr"><button type="button" class="vd-btn vd-sm vd-primary" data-mx="link">&#128193; ' + (mdir.h ? "Link another folder" : "Link the folder they are in") + "</button>" +
			'<button type="button" class="vd-btn vd-sm" data-mx="files">Choose the files…</button>' +
			(gs.length > 1 ? '<button type="button" class="vd-btn vd-sm" data-mx="tog" aria-expanded="' + open + '">' + (open ? "Hide the list ▴" : "Show the list (" + gs.length + ") ▾") + "</button>" : "") + "</div></div>";
		missEl.innerHTML = head + (open || gs.length === 1 ? '<div class="vd-missl">' + gs.map(function (gr) {
			var cands = missCands(gr), g = missGuess(gr, cands);
			return '<div class="vd-missg"><b>' + gr.n + " clip" + (gr.n > 1 ? "s" : "") + ": " + esc(gr.m ? gr.m.origName || gr.m.name : gr.n > 1 ? "their file" : "its file") + "</b>" +
				'<div class="vd-missr">' + (cands.length ? '<select data-ms="' + gr.id + '" aria-label="Use this file">' + cands.map(function (m) { return '<option value="' + m.id + '"' + (m === g ? " selected" : "") + ">" + esc(m.name) + "</option>"; }).join("") + '</select><button type="button" class="vd-btn vd-sm vd-primary" data-mc="' + gr.id + '">Use it</button>' : "") +
				'<button type="button" class="vd-btn vd-sm" data-mf="' + gr.id + '">' + (cands.length ? "Other file…" : "Choose the file…") + "</button></div></div>";
		}).join("") + "</div>" : "");
	}
	missEl.addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return; var id, x = b.getAttribute("data-mx");
		if (x === "link") { linkFolder(); return; } if (x === "files") { missAll.click(); return; }
		if (x === "tog") { missOpen = b.getAttribute("aria-expanded") !== "true"; renderMiss(); return; }
		if ((id = b.getAttribute("data-mc"))) { var sel = missEl.querySelector('select[data-ms="' + id + '"]'), to = sel && VE.media(sel.value); if (to) { var n = VE.repoint(id, to.id); toast(n + " clip" + (n > 1 ? "s" : "") + " now use " + to.name + "."); } }
		else if ((id = b.getAttribute("data-mf"))) { missFile.dataset.id = id; missFile.click(); }
	});
	missFile.onchange = function () {
		var f = missFile.files && missFile.files[0], id = missFile.dataset.id; missFile.value = ""; if (!f || !id) return;
		VE.addFiles([f]).then(function (out) { var m = out[0]; if (m && m.state === "ready") { var n = VE.repoint(id, m.id); toast(n + " clip" + (n > 1 ? "s" : "") + " now use " + m.name + "."); } });
	};
	VE.on("bin", renderMiss); VE.on("change", renderMiss); VE.on("mediaReady", renderMiss);
	VE.on("bin", renderBin);
	// keep "on timeline ×N" and the Remove unused count right when clips are added / deleted
	var useKey = "";
	VE.on("change", function () { var k = V.allClips(VE.root).map(function (c) { return c.media || ""; }).sort().join(","); if (k !== useKey) { useKey = k; renderBin(); } });
	VE.on("binItem", function (m) { var el = $("vd-binlist").querySelector('[data-mid="' + m.id + '"]'); if (!el) return renderBin(); var tmp = document.createElement("div"); tmp.innerHTML = binRow(m); el.replaceWith(tmp.firstChild); paintThumb(m); $("vd-addsel").disabled = !Object.keys(binSel).length; });
	VE.on("thumbs", function (m) { paintThumb(m); });
	$("vd-binsearch").addEventListener("input", renderBin);
	$("vd-binlist").addEventListener("click", function (e) {
		var b = e.target.closest("button"), id;
		if (b && (id = b.getAttribute("data-madd"))) { var m = VE.media(id); if (m && m.state === "ready") VE.tl.placeMedia(m, null, null, VE.t); return; }
		if (b && (id = b.getAttribute("data-mrm"))) { removeMedia(id); return; } if (b && (id = b.getAttribute("data-mdl"))) { var md = VE.media(id); if (md) { downloadMedia([md]); renderBin(); toast("Downloading " + md.name + "…"); } return; }
		var it = e.target.closest(".vd-mi"); if (!it) return; id = it.getAttribute("data-mid");
		if (!(e.ctrlKey || e.metaKey || e.shiftKey)) binSel = {};
		if (binSel[id]) delete binSel[id]; else binSel[id] = 1;
		renderBin();
	});
	$("vd-binlist").addEventListener("dblclick", function (e) { var it = e.target.closest(".vd-mi"); if (!it || e.target.closest("button")) return; var m = VE.media(it.getAttribute("data-mid")); if (m && m.state === "ready") VE.tl.placeMedia(m, null, null, VE.t); });
	$("vd-binlist").addEventListener("keydown", function (e) { var it = e.target.closest(".vd-mi"); if (!it) return; if (e.key === "Enter") { var m = VE.media(it.getAttribute("data-mid")); if (m && m.state === "ready") VE.tl.placeMedia(m, null, null, VE.t); e.preventDefault(); } });
	$("vd-rmunused").onclick = function () {
		var list = unusedMedia(); if (!list.length) return;
		var names = list.slice(0, 12).map(function (m) { return "• " + m.name; }).join("\n") + (list.length > 12 ? "\n… and " + (list.length - 12) + " more" : "");
		if (!window.confirm("Remove " + list.length + " file" + (list.length > 1 ? "s" : "") + " that no clip on the timeline uses?\n\n" + names + "\n\nThey are taken out of this project only: the files on your computer (and in your media / Narrations folder) stay where they are. This can't be undone.")) return;
		guardOnly(list, "Removing unused media", function () {
			list.forEach(function (m) { forget(m); });
			VE.commit("Remove unused media"); renderBin(); toast("Removed " + list.length + " unused file" + (list.length > 1 ? "s" : "") + " from the project.");
		});
	};
	/* media made in this browser (recordings, typed narrations) that were never written to the computer: m.only.
	   Anything that deletes stored media asks first and offers to download them, so a recording can't silently vanish. */
	function onlyHere(list) { return (list || VE.bin).filter(function (m) { return m.only && m.file && m.state !== "missing"; }); }
	function downloadMedia(list) {
		list.forEach(function (m, i) { setTimeout(function () { var a = document.createElement("a"); a.href = URL.createObjectURL(m.file); a.download = m.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000); }, i * 500); m.only = false; });
		if (list.length) VE.save();
	}
	function guardOnly(list, what, go) {
		var o = onlyHere(list); if (!o.length) return go();
		var names = o.slice(0, 8).map(function (m) { return "<li>" + esc(m.name) + "</li>"; }).join("") + (o.length > 8 ? "<li>… and " + (o.length - 8) + " more</li>" : "");
		dialog("<h3>" + o.length + " recording" + (o.length > 1 ? "s exist" : " exists") + " only in this browser</h3><p class=\"vd-dtxt\">" + esc(what) + " removes " + (o.length > 1 ? "them" : "it") + " for good: " + (o.length > 1 ? "they were" : "it was") + " never saved on your computer.</p><ul class=\"vd-dtxt\">" + names + "</ul>" +
			"<div class=\"vd-dlgact\"><button type=\"button\" class=\"vd-btn vd-primary\" id=\"vd-og-dl\">Download " + (o.length > 1 ? "them" : "it") + " first</button> <button type=\"button\" class=\"vd-btn\" id=\"vd-og-go\">Remove anyway</button> <button type=\"button\" class=\"vd-btn\" id=\"vd-og-no\">Cancel</button></div>");
		$("vd-og-dl").onclick = function () { closeDialog(); downloadMedia(o); toast("Downloading " + o.length + " file" + (o.length > 1 ? "s" : "") + " to your Downloads folder…", 6000); setTimeout(go, o.length * 500 + 1500); };
		$("vd-og-go").onclick = function () { closeDialog(); go(); };
		$("vd-og-no").onclick = closeDialog;
	}
	VE.guardOnly = guardOnly;
	function forget(m) {
		VE.bin = VE.bin.filter(function (x) { return x !== m; }); delete binSel[m.id];
		VE.idbDel("blobs", "m:" + m.id).catch(function () { }); VE.idbDel("blobs", "t:" + m.id).catch(function () { });
		if (m.url) try { URL.revokeObjectURL(m.url); } catch (x) { /* ignore */ }
	}
	function removeMedia(id) {
		var m = VE.media(id); if (!m) return; var n = V.allClips(VE.root).filter(function (c) { return c.media === id; }).length;
		if (n && !window.confirm(m.name + " is used by " + n + " clip" + (n > 1 ? "s" : "") + " on the timeline. Remove it and those clips?")) return;
		guardOnly([m], "Removing " + m.name, function () {
			(function strip(p) { p.clips = p.clips.filter(function (c) { return c.media !== id; }); p.clips.forEach(function (c) { if (V.isGroup(c)) strip(c.sub); }); })(VE.root); forget(m);
			VE.commit("Remove media"); renderBin();
		});
	}
	$("vd-addsel").onclick = function () { var list = VE.bin.filter(function (m) { return binSel[m.id] && m.state === "ready"; }); if (list.length) VE.tl.appendAll(list); binSel = {}; renderBin(); };
	// drag a bin item onto the timeline (pointer events: works with mouse, touch and pen)
	var bdrag = null;
	$("vd-binlist").addEventListener("pointerdown", function (e) {
		var it = e.target.closest(".vd-mi"); if (!it || e.target.closest("button") || e.button > 0) return;
		var m = VE.media(it.getAttribute("data-mid")); if (!m || m.state !== "ready") return;
		bdrag = { m: m, x: e.clientX, y: e.clientY, on: false, id: e.pointerId };
	});
	document.addEventListener("pointermove", function (e) {
		if (!bdrag || e.pointerId !== bdrag.id) return;
		if (!bdrag.on && Math.hypot(e.clientX - bdrag.x, e.clientY - bdrag.y) < 6) return;
		if (!bdrag.on) { bdrag.on = true; var g = bdrag.ghost = document.createElement("div"); g.className = "vd-ghost"; g.textContent = bdrag.m.name; app.appendChild(g); }
		bdrag.ghost.style.left = e.clientX + 12 + "px"; bdrag.ghost.style.top = e.clientY + 8 + "px";
		var over = VE.tl.inside(e.clientX, e.clientY); VE.tl.dragHint(e.clientX, e.clientY, over);
	});
	document.addEventListener("pointerup", function (e) {
		if (!bdrag || e.pointerId !== bdrag.id) return;
		var d = bdrag; bdrag = null; if (d.ghost) d.ghost.remove(); VE.tl.dragHint(null, null, false);
		if (d.on && VE.tl.inside(e.clientX, e.clientY)) VE.tl.placeMedia(d.m, e.clientX, e.clientY);
	});

	/* ---------- importing ---------- */
	function importFiles(list) {
		list = [].slice.call(list || []); if (!list.length) return Promise.resolve([]);
		var rest = list.filter(function (f) { return !VE.relink(f); });
		if (rest.length < list.length) toast("Relinked " + (list.length - rest.length) + " missing file" + (list.length - rest.length > 1 ? "s" : "") + ".");
		return rest.length ? VE.addFiles(rest) : Promise.resolve([]);
	}
	$("vd-import").onclick = function () { $("vd-file").click(); };
	$("vd-file").onchange = function () { importFiles(this.files); this.value = ""; };
	app.addEventListener("dragover", function (e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], "Files") >= 0) { e.preventDefault(); app.classList.add("is-over"); VE.tl.dragHint(e.clientX, e.clientY, VE.tl.inside(e.clientX, e.clientY)); } });
	app.addEventListener("dragleave", function (e) { if (!e.relatedTarget || !app.contains(e.relatedTarget)) { app.classList.remove("is-over"); VE.tl.dragHint(null, null, false); } });
	app.addEventListener("drop", function (e) {
		if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
		e.preventDefault(); app.classList.remove("is-over"); VE.tl.dragHint(null, null, false);
		var all = [].slice.call(e.dataTransfer.files), proj = all.filter(isProjectFile), media = all.filter(function (f) { return !isProjectFile(f); }), projH = null;
		// the file handle has to be asked for during the drop event itself: it lets Save write back into the dropped project file
		if (proj.length) [].some.call(e.dataTransfer.items || [], function (it) { if (it.kind === "file" && it.getAsFileSystemHandle && /\.mesvideo$/i.test((it.getAsFile() || {}).name || "")) { try { projH = it.getAsFileSystemHandle(); } catch (er) { projH = null; } return true; } return false; });
		if (proj.length) {
			if (proj.length > 1) toast("Only one project can be open: opening " + proj[0].name + ".");
			if (media.length) toast("Opening the project first; drop the media files again afterwards to relink or add them.", 7000);
			askOpenProject(proj[0], projH); return;
		}
		var x = e.clientX, y = e.clientY, onTl = VE.tl.inside(x, y), t = onTl ? VE.tl.x2t(x) : null;
		importFiles(media).then(function (ms) {
			if (!onTl) return; var at = t;
			ms.forEach(function (m) { if (m.state === "ready") { var c = VE.tl.placeMedia(m, null, y, at); at = V.end(c); } });
		});
	});
	document.addEventListener("paste", function (e) {
		if (/input|textarea|select/i.test((document.activeElement || {}).tagName || "")) return;
		var ae = document.activeElement; if (ae && ae !== document.body && !app.contains(ae)) return;
		clearTimeout(pasteT); pasteT = 0;
		var txt = ""; try { txt = (e.clipboardData && e.clipboardData.getData("text/plain")) || ""; } catch (x) { /* ignore */ }
		// our own Ctrl+C put a marker on the system clipboard: paste the clips, not whatever picture / file was copied before
		if (txt.indexOf(CLIPMARK) === 0 && readClip()) { e.preventDefault(); VE.paste(); return; }
		if (txt.indexOf(ANMARK) === 0 && readAnim()) { e.preventDefault(); VE.pasteAnim(); return; }
		var fs = [].slice.call((e.clipboardData && e.clipboardData.files) || []); if (fs.length) { e.preventDefault(); pasteFiles(fs); return; }
		// copied text (not our own clips marker): a title at the playhead with that text
		var tt = txt.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
		if (tt) { e.preventDefault(); pasteTitle(tt); return; }
		if (readClip() || readAnim()) { e.preventDefault(); VE.pasteAny(); }   // Ctrl+V with copied clips or animations
	});

	/* ---------- pasted pictures (screenshots, an image copied in a browser / Photo Editor): they arrive with no file on disk and
	   all called "image.png", so each gets its own dated name, goes on the timeline at the playhead and is saved: into the media folder
	   (sub-folder "Pasted pictures") when one is linked, else the person is asked once where to keep it. Files copied in Finder /
	   Explorer already exist on disk, so they are only imported. */
	var PASTEKEY = "mes-video-editor:pastesave", PASTEDIR = "Pasted pictures";
	function pastePref() { try { return localStorage.getItem(PASTEKEY) || ""; } catch (e) { return ""; } }
	function setPastePref(v) { try { if (v) localStorage.setItem(PASTEKEY, v); else localStorage.removeItem(PASTEKEY); } catch (e) { /* ignore */ } }
	function pastedName(f, i) {
		var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; };
		var ext = ((f.type || "").split("/")[1] || "png").replace("jpeg", "jpg").replace(/\+.*$/, "");
		return "Pasted " + d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + "." + p(d.getMinutes()) + "." + p(d.getSeconds()) + (i ? " (" + (i + 1) + ")" : "") + "." + ext;
	}
	function pasteFiles(list) {
		var fresh = [], n = 0;
		var files = list.map(function (f) {
			// a clipboard picture (not a file copied from a folder): generic name, no real modification history
			if (/^image\//.test(f.type) && (!f.name || /^image\.\w+$/i.test(f.name))) { var nf = new File([f], pastedName(f, n++), { type: f.type, lastModified: Date.now() }); fresh.push(nf); return nf; }
			return f;
		});
		// ask for write access now, while the Ctrl+V still counts as a click (browsers only show the prompt then)
		var perm = fresh.length && mdir.h && pastePref() !== "browser" ? folderPerm(true, true) : Promise.resolve(false);
		var at = VE.t;
		return importFiles(files).then(function (ms) {
			ms.forEach(function (m) { if (m.state === "ready") { var c = VE.tl.placeMedia(m, null, null, at); at = V.end(c); } });
			var pm = ms.filter(function (m) { return fresh.indexOf(m.file) >= 0; });
			if (!pm.length) return;
			return perm.then(function (ok) {
				if (mdir.h && pastePref() !== "browser") return ok ? writePasted(pm) : askPasteSave(pm, "The browser did not allow saving into " + mdir.h.name + ".");
				if (pastePref() === "browser") return toast("Pasted " + (pm.length > 1 ? pm.length + " pictures" : "the picture") + " at the playhead (kept in this browser).");
				askPasteSave(pm);
			});
		});
	}
	async function writePasted(pm) {
		if (!(await folderPerm(true, true))) return askPasteSave(pm, "The browser did not allow saving into " + mdir.h.name + ".");
		var done = 0, dir;
		try { dir = await mdir.h.getDirectoryHandle(PASTEDIR, { create: true }); } catch (e) { return toast("Could not make the " + PASTEDIR + " folder: " + (e && e.message || e)); }
		for (var i = 0; i < pm.length; i++) {
			var m = pm[i], nm = m.name, k = 1;
			for (;;) { try { await dir.getFileHandle(nm); nm = m.name.replace(/(\.[^.]+)?$/, " (" + (++k) + ")$1"); } catch (e) { break; } }
			try { var fh = await dir.getFileHandle(nm, { create: true }), w = await fh.createWritable(); await w.write(m.file); await w.close(); if (nm !== m.name) m.name = nm; done++; }
			catch (e) { toast("Could not save " + m.name + ": " + (e && e.message || e)); break; }
		}
		if (done) { VE.save(); renderBin(); rescan(false); toast("Pasted at the playhead and saved into " + mdir.h.name + "/" + PASTEDIR + (done > 1 ? " (" + done + " pictures)" : "") + ".", 6000); }
	}
	function downloadPasted(pm) {
		pm.forEach(function (m) { var a = document.createElement("a"), u = URL.createObjectURL(m.file); a.href = u; a.download = m.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 30000); });
	}
	var pbar = null;
	function askPasteSave(pm, why) {
		if (!pbar) { pbar = document.createElement("div"); pbar.className = "vd-pastebar"; pbar.setAttribute("role", "dialog"); pbar.setAttribute("aria-label", "Where to save the pasted picture"); $("vd-toast").parentNode.appendChild(pbar); }
		var one = pm.length === 1, what = one ? "the picture" : "the " + pm.length + " pictures";
		pbar.innerHTML = '<div class="vd-pb-t"><b>Pasted ' + what + ' at the playhead.</b> ' + (why ? esc(why) + " " : "") + "Right now " + (one ? "it is" : "they are") + " only kept in this browser. Where should pasted pictures be saved?</div>" +
			'<div class="vd-pb-b">' + (FSD ? '<button type="button" class="vd-btn vd-sm vd-primary" data-pb="folder">&#128193; ' + (mdir.h ? "Save into " + esc(mdir.h.name) : "Choose a folder…") + "</button>" : "") +
			'<button type="button" class="vd-btn vd-sm" data-pb="dl">&#11015; Download ' + (one ? "it" : "them") + '</button><button type="button" class="vd-btn vd-sm" data-pb="keep">Keep in this browser</button>' +
			'<button type="button" class="vd-btn vd-sm vd-ico" data-pb="x" title="Decide later" aria-label="Close">&times;</button></div>' +
			'<label class="vd-pb-r"><input type="checkbox" data-pb="rem" checked> Remember this choice</label>' +
			(FSD ? "" : '<div class="vd-pb-n">' + (navigator.brave ? "Brave can save straight into a folder after you turn on brave://flags/#file-system-access-api." : "Saving straight into a folder needs Chrome, Edge or Opera on a computer.") + "</div>");
		pbar.hidden = false;
		pbar.onclick = async function (e) {
			var b = e.target.closest("button[data-pb]"); if (!b) return;
			var a = b.getAttribute("data-pb"), rem = pbar.querySelector('[data-pb="rem"]').checked; pbar.hidden = true;
			if (a === "folder") {
				if (!mdir.h) {
					var h; try { h = await window.showDirectoryPicker({ id: "mes-video-media", mode: "readwrite" }); } catch (er) { pbar.hidden = false; return; }
					mdir.h = h; mdir.idx = null; mdir.perm = "granted"; VE.idbPut("kv", "mediadir", h).catch(function () { }); renderSync();
				}
				setPastePref(rem ? "folder" : ""); await writePasted(pm);
				if (!rem) setPastePref("");
			} else if (a === "dl") { downloadPasted(pm); toast("Downloaded " + what + ". Move " + (one ? "it" : "them") + " next to your videos so the project finds " + (one ? "it" : "them") + " on another computer.", 7000); }
			else if (a === "keep") { if (rem) setPastePref("browser"); toast("Kept in this browser." + (rem ? " The Media panel's folder button (or Ctrl+V after linking a folder) saves pasted pictures again." : ""), 6000); }
		};
		var f = pbar.querySelector("button"); if (f) f.focus();
	}

	/* ---------- clip clipboard: cut / copy / paste (kept in this browser, so it also works between tabs and projects that share the media) ---------- */
	var CLIPKEY = "mes-video-editor:clipboard", CLIPMARK = "MES Video Editor clips ", clipMem = null, pasteT = 0;
	// Ctrl+V with nothing editable focused: some browsers (Safari) send no paste event then, so paste the copied clips ourselves if none arrives
	VE.pasteKey = function () { clearTimeout(pasteT); pasteT = setTimeout(function () { pasteT = 0; if (readClip() || readAnim()) VE.pasteAny(); }, 120); };
	function readClipAny() { return readClip(); }
	function readClip() { if (clipMem) return clipMem; try { var c = JSON.parse(localStorage.getItem(CLIPKEY)); if (c && c.clips && c.clips.length) return (clipMem = c); } catch (e) { /* ignore */ } return null; }
	window.addEventListener("storage", function (e) { if (e.key === CLIPKEY) clipMem = null; });
	VE.copy = function (quiet) {
		var list = V.withLinks(VE.P, targets().map(function (c) { return c.id; })).map(function (id) { return V.clip(VE.P, id); }).filter(Boolean);
		if (!list.length) { toast("Select a clip first (click it; Shift- or Ctrl/Cmd-click adds more)."); return false; }
		var t0 = Math.min.apply(null, list.map(function (c) { return c.start; }));
		clipMem = { t0: t0, at: Date.now(), clips: list.map(function (c) {
			var tr = V.track(VE.P, c.track), kind = V.kindFor(c.type), same = VE.P.tracks.filter(function (t) { return t.kind === kind; });
			return { c: JSON.parse(JSON.stringify(c)), row: same.indexOf(tr) };
		}) };
		try { localStorage.setItem(CLIPKEY, JSON.stringify(clipMem)); } catch (e) { /* too big: kept in this tab only */ }
		// replace the system clipboard too, so Ctrl+V pastes these clips instead of an older screenshot / file
		try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(CLIPMARK + clipMem.at).catch(function () { /* ignore */ }); } catch (e) { /* ignore */ }
		if (!quiet) toast("Copied " + list.length + " clip" + (list.length === 1 ? "" : "s") + ". Ctrl+V pastes at the playhead (right-click a track: Paste here).");
		return true;
	};
	VE.cut = function () { if (!VE.copy(true)) return; var n = clipMem.clips.length; VE.del(false); toast("Cut " + n + " clip" + (n === 1 ? "" : "s") + ". Ctrl+V pastes them at the playhead."); };
	/* copied animations (V.copyAnims in lib.js), kept like the clips. With an arrow selected Ctrl+C / Ctrl+X take that animation, as Delete does;
	   Ctrl+V pastes what was copied last */
	var ANKEY = "mes-video-editor:anims", ANMARK = "MES Video Editor animation ", anMem = null;
	function readAnim() { if (anMem) return anMem; try { var c = JSON.parse(localStorage.getItem(ANKEY)); if (c && c.items && c.items.length && c.base) return (anMem = c); } catch (e) { /* ignore */ } return null; }
	window.addEventListener("storage", function (e) { if (e.key === ANKEY) anMem = null; });
	function animClip() { return VE.animSel ? VE.selected().filter(function (c) { return (c.anims || []).some(function (a) { return a.id === VE.animSel; }); })[0] : null; }
	function anWords(cb) { return cb.items.length === 1 ? "“" + V.animName(cb.items[0].a) + "”" : cb.items.length + " animations"; }
	VE.animCopied = function () { return !!readAnim(); };
	// one = an animation's id; without it the selected arrow, else everything on the selected clip
	VE.copyAnim = function (one, quiet) {
		var c = one ? VE.P.clips.filter(function (q) { return (q.anims || []).some(function (a) { return a.id === one; }); })[0] : animClip(), id = one || (c && VE.animSel) || null;
		if (!c) c = VE.selected().filter(function (q) { return q.anims && q.anims.length; })[0];
		if (!c) { toast(VE.selected().length ? "This clip has no animations yet." : "Select an animation (its arrow on the clip) or a clip that has animations first."); return false; }
		var cb = V.copyAnims(c, id ? [id] : null); if (!cb) return false;
		cb.at = Date.now(); anMem = cb; try { localStorage.setItem(ANKEY, JSON.stringify(cb)); } catch (e) { /* this tab only */ }
		try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ANMARK + cb.at).catch(function () { /* ignore */ }); } catch (e) { /* ignore */ }
		renderAnBtns();
		if (!quiet) toast("Copied " + anWords(cb) + ". Move the playhead or select other clips, then " + MK + "V pastes it there.", 5000);
		return true;
	};
	VE.copyAllAnims = function () { var a = VE.animSel; VE.animSel = null; VE.copyAnim(); VE.animSel = a; };
	// where: "head" = starts at the playhead, "same" = the times it had in its own clip, nothing = the playhead for the clips it is in, else the same times
	VE.pasteAnim = function (where) {
		var cb = readAnim(); if (!cb) { toast("No animation copied yet: click an animation's arrow on a clip and press " + MK + "C."); return; }
		function usable(c) { var tr = V.track(VE.P, c.track); return c.type !== "audio" && !(tr && tr.lock); }
		var sel = VE.selected(), list = sel.filter(usable), done = 0, none = 0, away = 0, last = null, short = 0;
		if (!list.length && sel.length) { toast(sel.some(function (c) { return c.type !== "audio"; }) ? "That layer is locked." : "Sound has nothing to animate: select a video, a picture or a title."); return; }
		if (!list.length) {   // nothing selected: the copied clip if the playhead is in it, else the top one there
			var here = VE.P.clips.filter(function (c) { var tr = V.track(VE.P, c.track); return usable(c) && !(tr && tr.hide) && V.active(c, VE.t); });
			here.sort(function (a, b) { return (b.id === cb.clip) - (a.id === cb.clip) || VE.P.tracks.indexOf(V.track(VE.P, a.track)) - VE.P.tracks.indexOf(V.track(VE.P, b.track)); });
			list = here.slice(0, 1); if (!list.length) { toast("Select the clips that should get the animation, or put the playhead on one."); return; }
		}
		list.forEach(function (c) {
			var rel = VE.t - c.start, at = where !== "same" && rel > -1e-6 && rel < V.dur(c) - 1e-6 ? Math.max(0, rel) : null; if (where === "head" && at == null) { away++; return; }
			var ids = V.pasteAnims(c, cb, at, function (s) { var r = VE.rectOf(measure, c, VE.P.w, VE.P.h, posOf(s)); return r ? { w: r.dw, h: r.dh } : null; }, VE.P.w, VE.P.h);
			if (!ids || !ids.length) { none++; return; } done++; last = ids; if (ids.length === 1 && c.anims.some(function (a) { return a.id === ids[0] && a.d < cb.items[0].a.d - 1e-3; })) short++;
		});
		if (!done) { toast(away ? "The playhead is not on " + (list.length > 1 ? "any of the selected clips." : "the selected clip.") : "No room there: other animations fill the rest of the clip."); return; }
		VE.sel = list.map(function (c) { return c.id; }); VE.animSel = done === 1 && last.length === 1 ? last[0] : null;
		VE.commit("Paste animation"); VE.emit("select"); VE.tl.markSel();
		toast("Pasted " + anWords(cb) + (done > 1 ? " on " + done + " clips" : "") + (short ? " (shorter: there was less room)" : "") + (none ? ". No room on " + none + "." : away ? ". " + away + " skipped: the playhead is not on " + (away > 1 ? "them." : "it.") : "."));
	};
	VE.copyAny = function () { return animClip() ? VE.copyAnim() : VE.copy(); };
	VE.cutAny = function () { if (!animClip()) return VE.cut(); if (VE.copyAnim(null, true)) { VE.del(false); toast("Cut " + anWords(anMem) + ". " + MK + "V pastes it."); } };
	VE.pasteAny = function () { var c = readClip(), a = readAnim(); if (a && (!c || (a.at || 0) > (c.at || 0))) VE.pasteAnim(); else VE.paste(); };
	function renderAnBtns() { var b = $("vd-an-paste"), cb = readAnim(); if (b) { b.disabled = !cb; b.title = cb ? "Paste " + anWords(cb) + " on the selected clips (" + MK + "V)" : "Copy an animation first"; } }
	// paste at time at (default the playhead); onTrack = the track that was right-clicked (the copied clips move there, keeping their rows relative to each other)
	VE.paste = function (at, onTrack) {
		var cb = readClip(); if (!cb) { toast("Nothing copied yet: select clips and press Ctrl+C (or right-click → Copy)."); return; }
		var items = cb.clips.filter(function (q) { return V.isGfx(q.c) || VE.media(q.c.media); });
		if (!items.length) { toast("The copied clips use media that is not in this project's Media bin. Import the same files first."); return; }
		var t = at != null ? at : VE.t, links = {}, made = [], added = 0, kinds = { v: VE.P.tracks.filter(function (x) { return x.kind === "v"; }), a: VE.P.tracks.filter(function (x) { return x.kind === "a"; }) };
		// row offset per kind: the right-clicked track takes the top copied row of its kind
		var off = { v: 0, a: 0 };
		if (onTrack) { var k0 = onTrack.kind, rows0 = items.filter(function (q) { return V.kindFor(q.c.type) === k0; }).map(function (q) { return Math.max(0, q.row); }); if (rows0.length) off[k0] = kinds[k0].indexOf(onTrack) - Math.min.apply(null, rows0); }
		// Ctrl+V at the playhead: the copied clips go as LOW as they fit (keeping their rows relative to each other when possible)
		var low = !onTrack;
		if (low) ["v", "a"].forEach(function (k) {
			var mine = items.filter(function (q) { return V.kindFor(q.c.type) === k; }), list = kinds[k]; if (!mine.length || !list.length) return;
			var rws = mine.map(function (q) { return Math.max(0, q.row); }), lo = Math.min.apply(null, rws), hi = Math.max.apply(null, rws);
			for (var o = list.length - 1 - hi; o >= -lo; o--) {
				if (mine.every(function (q) { var x = list[Math.max(0, q.row) + o], st = Math.max(0, t + (q.c.start - cb.t0)); return x && !x.lock && (x.mag || V.canPlace(VE.P, x.id, st, V.dur(q.c))); })) { off[k] = o; return; }
			}
			off[k] = null;   // no shift fits them all: each clip finds its own lowest free layer
		});
		var placed = [];
		items.forEach(function (q) {
			var d = JSON.parse(JSON.stringify(q.c)), kind = V.kindFor(d.type), list = kinds[kind];
			d.id = V.uid("c"); d.start = Math.max(0, t + (q.c.start - cb.t0));
			if (d.link) d.link = links[d.link] || (links[d.link] = V.uid("L"));
			if (d.grp) d.grp = links["g" + d.grp] || (links["g" + d.grp] = V.uid("G"));
			var want = list[V.clamp((q.row < 0 ? 0 : q.row) + (off[kind] || 0), 0, list.length - 1)], dur = V.dur(d), tr = null;
			function free(x) { return x && !x.lock && (x.mag || (V.canPlace(VE.P, x.id, d.start, dur) && !placed.some(function (o) { return o.track === x.id && o.start < d.start + dur - 1e-6 && d.start < o.start + V.dur(o) - 1e-6; }))); }
			if (low && off[kind] == null) { for (var b = list.length - 1; b >= 0 && !tr; b--) if (free(list[b])) tr = list[b]; }
			else if (free(want)) tr = want; else for (var j = list.length - 1; j >= 0 && !tr; j--) if (free(list[j])) tr = list[j];
			if (!tr) { var bot = list[list.length - 1]; tr = low ? VE.addTrack(kind, bot, "below") : VE.addTrack(kind, want); if (low) list.push(tr); else list.splice(list.indexOf(want) + (kind === "v" ? 0 : 1), 0, tr); added++; }
			d.track = tr.id; placed.push(d);
		});
		placed.forEach(function (d) { VE.P.clips.push(d); made.push(d.id); var tr = V.track(VE.P, d.track); if (tr.mag) V.magnetInsert(VE.P, tr.id, d.id, d.start); });
		V.syncLinks(VE.P); VE.sel = made; VE.commit("Paste");
		var skipped = cb.clips.length - items.length;
		toast("Pasted " + made.length + " clip" + (made.length === 1 ? "" : "s") + (added ? " (" + added + " new track" + (added === 1 ? "" : "s") + ": there was no room on the others)" : "") + (skipped ? ". " + skipped + " skipped: their media is not in this project." : "."));
	};
	// move the selected clips one track up (-1) or down (1); a new track is made past the top video / bottom sound track. Linked partners of the other kind stay.
	VE.moveRow = function (dir) {
		var sel = targets().filter(function (c) { var tr = V.track(VE.P, c.track); return tr && !tr.lock; });
		if (!sel.length) { toast("Select a clip first."); return; }
		var snap = JSON.stringify(VE.P), ids = {}; sel.forEach(function (c) { ids[c.id] = 1; });
		var plan = [];
		["v", "a"].forEach(function (kind) {
			var mine = sel.filter(function (c) { return V.kindFor(c.type) === kind; }); if (!mine.length) return;
			var list = VE.P.tracks.filter(function (x) { return x.kind === kind; });
			var idx = mine.map(function (c) { return list.indexOf(V.track(VE.P, c.track)); }), lo = Math.min.apply(null, idx), hi = Math.max.apply(null, idx);
			if (lo + dir < 0) { var nt = VE.addTrack(kind, list[0], "above"); list.unshift(nt); idx = idx.map(function (i) { return i + 1; }); }
			else if (hi + dir >= list.length) { var nb = VE.addTrack(kind, list[list.length - 1], "below"); list.push(nb); }
			mine.forEach(function (c, i) { plan.push([c, list[idx[i] + dir]]); });
		});
		var bad = plan.some(function (q) { return q[1].lock; });
		plan.forEach(function (q) { q[0].track = q[1].id; });
		if (!bad) bad = plan.some(function (q) { return !q[1].mag && !V.canPlace(VE.P, q[1].id, q[0].start, V.dur(q[0]), ids); });
		if (bad) { VE.P = JSON.parse(snap); VE.tl.render(); toast("There is no room on that layer (clips on one layer cannot overlap): move the clips sideways first, or make that layer magnetic."); return; }
		plan.forEach(function (q) { if (q[1].mag) V.magnetInsert(VE.P, q[1].id, q[0].id, q[0].start); });
		VE.commit(dir < 0 ? "Move up a layer" : "Move down a layer");
	};
	VE.deleteEmptyTracks = function () {
		var n = V.removeEmptyTracks(VE.P);
		if (!n) { VE.emit("notice", "There are no empty layers to delete."); return; }
		VE.commit(n === 1 ? "Delete empty layer" : "Delete " + n + " empty layers");
		VE.emit("notice", n === 1 ? "Deleted 1 empty layer." : "Deleted " + n + " empty layers.");
	};
	VE.moveTrack = function (tr, dir) {
		var list = VE.P.tracks, i = list.indexOf(tr), j = i + dir; if (i < 0 || j < 0 || j >= list.length || list[j].kind !== tr.kind) return;
		list.splice(i, 1); list.splice(j, 0, tr); VE.commit("Move layer");
	};

	/* ---------- right-click menu on the timeline ---------- */
	var ctxEl = null;
	function ctxClose() { if (ctxEl) { ctxEl.remove(); ctxEl = null; } }
	// Hold this frame (like Camtasia's extend frame): the video stops on the playhead's picture for a while, everything after it on
	// that layer (and the clip's linked sound) moves later by that time, and the still is a normal picture clip you can lengthen
	// where: "end" = the clip's last frame, added after it; "start" = its first frame, added before it; else the playhead's frame
	// (a playhead sitting on the clip's end, or a frame either side of it, counts as "end")
	VE.holdFrame = function (c, secs, where) {
		secs = Math.max(1 / VE.P.fps, secs || 1); var fr1 = 1 / VE.P.fps;
		if (!c || c.type !== "video") { toast("Pick a video clip first."); return; }
		if (!where && Math.abs(VE.t - V.end(c)) <= fr1 + 1e-6) where = "end";
		if (!where && !V.active(c, VE.t)) { toast("Put the playhead over a video clip first."); return; }
		var t = where === "end" ? V.end(c) : where === "start" ? c.start : VE.t, grab = where === "end" ? Math.max(c.start, V.end(c) - fr1) : t;
		var tr = V.track(VE.P, c.track); if (tr && tr.lock) { toast("That layer is locked."); return; }
		var L0 = V.layersAt(VE.P, grab).filter(function (l) { return l.clip.id === c.id; })[0], fsrc = L0 ? L0.src : c.in + (grab - c.start) * (c.speed || 1), fmedia = c.media;
		if (P.playing) P.pause();
		toast("Making a still of this frame…", 2500);
		VE.clipFrame(c, grab).then(function (blob) {
			var f = new File([blob], (V.short(grab) + " still of " + ((VE.media(c.media) || {}).name || "video")).replace(/[\/:*?"<>|.]+/g, "-") + ".png", { type: "image/png" });
			return importFiles([f]).then(function (ms) {
				var m = ms && ms[0]; if (!m) throw new Error("The still could not be added.");
				return new Promise(function (res) { (function wait(n) { if (m.state === "ready" || n > 200) res(m); else setTimeout(function () { wait(n + 1); }, 100); })(0); });
			});
		}).then(function (m) {
			var cc = V.clip(VE.P, c.id); if (!cc) return;
			var eps = 0.5 / VE.P.fps, ids = V.withLinks(VE.P, [cc.id]);
			if (!where && t > cc.start + eps && t < V.end(cc) - eps) V.splitAt(VE.P, ids, t, function () { return V.uid("c"); }, 1 / VE.P.fps);
			var tracks = {}; ids.forEach(function (id) { var q = V.clip(VE.P, id); if (q) tracks[q.track] = 1; });
			VE.P.clips.forEach(function (q) { if (tracks[q.track] && q.start >= t - eps) q.start += secs; });
			var still = V.clipDefaults({ id: V.uid("c"), type: "image", media: m.id, track: cc.track, start: t, in: 0, out: secs });
			["x", "y", "scale", "rot", "op"].forEach(function (k) { still[k] = cc[k]; }); still.crop = JSON.parse(JSON.stringify(cc.crop || { l: 0, t: 0, r: 0, b: 0 })); still.frame = { media: fmedia, src: fsrc };
			VE.P.clips.push(still); VE.sel = [still.id]; VE.commit("Hold frame");
			toast("Held the frame for " + (+secs.toFixed(2)) + " s. Drag the still's edge to change it (Alt+drag a video's end or start does this in one move).", 6000);
		}).catch(function (e) { toast("Could not hold the frame: " + e.message, 7000); });
	};
	/* a held frame is a picture clip whose PNG lives only in this browser; it remembers its video (c.frame = {media, src}).
	   When the PNG is missing it is made again from that video, so a held frame is tied to the video file, not to the browser.
	   Older stills without c.frame: the video clip right after it (held first frame) or right before it (held last frame)
	   on the same layer tells where the frame came from. */
	var stillBusy = {}, stillTimer = null;
	function stillSource(c) {
		if (c.frame && c.frame.media && isFinite(c.frame.src)) return c.frame;
		var fr = 1 / VE.P.fps, a = c.start, b = V.end(c), nm = ((VE.media(c.media) || {}).name || "");
		var vids = VE.P.clips.filter(function (q) { var m = VE.media(q.media); return q.type === "video" && q.track === c.track && m && (!/ still of /.test(nm) || nm.indexOf(m.name.replace(/[\/:*?"<>|.]+/g, "-").slice(0, 30)) >= 0); });
		var nx = vids.filter(function (q) { return Math.abs(q.start - b) <= fr * 1.5; })[0]; if (nx) return { media: nx.media, src: nx.in };
		var pv = vids.filter(function (q) { return Math.abs(V.end(q) - a) <= fr * 1.5; })[0]; if (pv) return { media: pv.media, src: Math.max(pv.in, pv.out - fr * (pv.speed || 1)) };
		return null;
	}
	function repairStills() {
		clearTimeout(stillTimer);
		stillTimer = setTimeout(async function () {
			var todo = {};
			VE.P.clips.forEach(function (c) {
				if (c.type !== "image" || !c.media || stillBusy[c.media]) return; var m = VE.media(c.media); if (m && m.state !== "missing") return;
				var f = stillSource(c); if (!f) return; var vm = VE.media(f.media); if (!vm || vm.state !== "ready") return;
				if (!todo[c.media]) todo[c.media] = { f: f, vm: vm, name: m ? m.name : "still.png" };
			});
			for (var id in todo) {
				stillBusy[id] = 1; var t = todo[id];
				try {
					var blob = await VE.mediaFrame(t.vm, t.f.src), out = await VE.addFiles([new File([blob], t.name.replace(/\.[^.]+$/, "") + ".png", { type: "image/png" })]), nm = out && out[0];
					if (!nm) throw new Error("not added");
					await new Promise(function (res) { (function w(n) { if (nm.state === "ready" || n > 200) res(); else setTimeout(function () { w(n + 1); }, 100); })(0); });
					VE.P.clips.forEach(function (c) { if (c.media === id && !c.frame) c.frame = { media: t.f.media, src: t.f.src }; });
					VE.repoint(id, nm.id); toast("Remade a held frame from " + t.vm.name + ".", 5000);
				} catch (e) { if (window.console) console.warn("[video editor] held frame", e); }
			}
		}, 600);
	}
	VE.on("mediaReady", repairStills); VE.on("bin", repairStills);
	// show a clip's file in the Media panel
	VE.showInMedia = function (c) {
		var m = VE.media(c.media); if (!m) return toast("This clip has no file in the Media list.");
		UI.cat = "media"; UI.noLeft = false; relayout(); var q = $("vd-binsearch"); if (q && q.value) { q.value = ""; renderBin(); }
		binSel = {}; binSel[m.id] = 1; renderBin();
		setTimeout(function () { var el = $("vd-binlist").querySelector('[data-mid="' + m.id + '"]'); if (el) { el.scrollIntoView({ block: "center" }); el.classList.add("is-flash"); el.focus({ preventScroll: true }); setTimeout(function () { el.classList.remove("is-flash"); }, 1600); } }, 80);
	};
	// swap the file a clip (and its linked partner) uses, keeping its place, trim and settings
	var swapIds = null, swapIn = document.createElement("input"); swapIn.type = "file"; swapIn.accept = "video/*,audio/*,image/*"; swapIn.hidden = true; document.body.appendChild(swapIn);
	function swapTo(ids, m) {
		var n = 0; ids.forEach(function (id) { var q = V.clip(VE.P, id); if (!q || V.isGfx(q)) return; q.media = m.id; if (q.type === "image") q.frame = null; n++; });
		if (n) { VE.commit("Change media file"); toast((n > 1 ? "These clips" : "This clip") + " now use" + (n > 1 ? "" : "s") + " " + m.name + ".", 5000); }
	}
	swapIn.onchange = function () {
		var f = swapIn.files && swapIn.files[0], ids = swapIds; swapIn.value = ""; if (!f || !ids) return;
		VE.addFiles([f]).then(function (out) { var m = out && out[0]; if (!m) return; (function w(n) { if (m.state === "ready") swapTo(ids, m); else if (m.state === "error" || n > 600) toast("Could not read " + f.name + "."); else setTimeout(function () { w(n + 1); }, 100); })(0); });
	};
	VE.changeMedia = function (c) {
		var ids = V.withLinks(VE.P, [c.id]), cur = VE.media(c.media), kind = c.type === "image" ? "image" : c.type === "audio" ? null : "video";
		var list = VE.bin.filter(function (m) { return m.state === "ready" && m.id !== c.media && (!kind || m.kind === kind) && (kind || m.kind !== "image"); });
		dialog("<h3>Change the file this clip uses</h3><p class=\"vd-dtxt\">Now: <b>" + esc(cur ? cur.name : "missing file") + "</b>. The clip keeps its place, length, trim and settings" + (ids.length > 1 ? " (its linked sound changes too)" : "") + ".</p>" +
			(list.length ? '<p class="vd-dtxt"><select id="vd-swsel" style="width:100%">' + list.map(function (m) { return '<option value="' + m.id + '">' + esc(m.name) + "</option>"; }).join("") + "</select></p>" : "") +
			'<div class="vd-dlgact">' + (list.length ? '<button type="button" class="vd-btn vd-primary" id="vd-sw-use">Use this one</button> ' : "") + '<button type="button" class="vd-btn' + (list.length ? "" : " vd-primary") + '" id="vd-sw-file">Choose a file…</button> <button type="button" class="vd-btn" id="vd-sw-no">Cancel</button></div>');
		if (list.length && window.MESSelect && list.length >= 10) MESSelect.enhance($("vd-swsel"), { placeholder: "Search media…", noun: "files" });
		if ($("vd-sw-use")) $("vd-sw-use").onclick = function () { var m = VE.media($("vd-swsel").value); closeDialog(); if (m) swapTo(ids, m); };
		$("vd-sw-file").onclick = function () { closeDialog(); swapIds = ids; swapIn.click(); };
		$("vd-sw-no").onclick = closeDialog;
	};
	VE.ctxMenu = function (x, y, info) {
		ctxClose();
		var c = info.clip, tr = info.track || (c && V.track(VE.P, c.track)), sel = targets(), cb = readClip(), mac = /Mac|iP/.test(navigator.platform || ""), K = mac ? "⌘" : "Ctrl+", items = [];
		function it(label, key, fn, off) { items.push({ l: label, k: key || "", f: fn, off: !!off }); }
		function sep() { if (items.length && items[items.length - 1] !== "-") items.push("-"); }
		var tname = tr ? tr.name : "";
		if (c) {
			var an = info.anim, ab = readAnim(), newer = ab && (!cb || (ab.at || 0) > (cb.at || 0)), nan = (c.anims || []).length;
			if (an) { it("Copy this animation", K + "C", function () { VE.copyAnim(an); }); it("Delete this animation", "Del", function () { VE.animSel = an; VE.del(false); }); }
			if (c.type !== "audio") {
				if (nan && !(an && nan === 1)) it("Copy all animations of this clip (" + nan + ")", "", VE.copyAllAnims);
				if (ab) { it("Paste " + (ab.items.length > 1 ? ab.items.length + " animations" : "the animation") + " at the playhead", newer ? K + "V" : "", function () { VE.pasteAnim("head"); }, !sel.some(function (q) { return V.active(q, VE.t); }));
					if (sel.length > 1 || ab.clip !== c.id) it("Paste " + (ab.items.length > 1 ? "them" : "it") + " at the same time as in " + (ab.items.length > 1 ? "their" : "its") + " own clip" + (sel.length > 1 ? " (" + sel.length + " clips)" : ""), "", function () { VE.pasteAnim("same"); }); }
			}
			sep();
			it(an ? "Cut the clip" : "Cut", an ? "" : K + "X", VE.cut); it(an ? "Copy the clip" : "Copy", an ? "" : K + "C", function () { VE.copy(); });
			it(newer ? "Paste the copied clip at the playhead" : "Paste at the playhead", newer ? "" : K + "V", function () { VE.paste(); }, !cb);
			it("Duplicate", K + "D", VE.duplicate);
			sep();
			it("Split at the playhead", keyOf("split"), VE.split, !(V.active(c, VE.t) && VE.t > c.start));
			it("Split all layers at the playhead", keyOf("splitAll"), VE.splitAll);
			if (V.hasSource(c)) it("Start a section at the playhead", "M", function () { VE.sel = [c.id]; VE.emit("select"); VE.addSectionHere(); }, !V.active(c, VE.t));
			if (VE.media(c.media) && VE.media(c.media).sc) it("Name or delete sections…", "", function () { VE.editSections(); });
			var scn = VE.media(c.media) && VE.media(c.media).sc ? V.sectionTimes(c, VE.media(c.media).sc).length : 0;
			if (scn) it("Split at the sections (" + scn + ")", "", function () { VE.splitAtSections([c]); });
			var pzm = VE.media(c.media), pzn = pzm && pzm.pz ? V.pauseTimes(c, pzm.pz).length : 0;
			if (pzn) it("Split at the pauses (" + pzn + ")", "", function () { VE.splitAtPauses(c); });
			if (pzn) it(VE.showPauses ? "Hide the pauses" : "Show the pauses", "", function () { VE.setPauses(!VE.showPauses); });
			if (c.type === "video") {
				var atEnd = Math.abs(VE.t - V.end(c)) <= 1 / VE.P.fps + 1e-6;
				if (!atEnd) it("Hold this frame (1 s still)", "", function () { VE.holdFrame(c, 1); }, !V.active(c, VE.t));
				it("Hold the last frame (1 s still)", "Alt+drag end", function () { VE.holdFrame(c, 1, "end"); });
				it("Hold the first frame (1 s still)", "Alt+drag start", function () { VE.holdFrame(c, 1, "start"); });
			}
			it(an ? "Delete the clip" : "Delete", an ? "" : "Del", function () { VE.animSel = null; VE.del(false); }); it("Ripple delete (close the gap)", an ? "" : "Shift+Del", function () { VE.animSel = null; VE.del(true); });
			sep();
			it("Move up a layer", "Alt+↑", function () { VE.moveRow(-1); }); it("Move down a layer", "Alt+↓", function () { VE.moveRow(1); });
			sep();
			if (V.isGroup(c)) it("Open the group", "double-click", function () { VE.enterGroup(c.id); });
			if (!(sel.length === 1 && V.isGroup(c))) it(sel.length > 1 ? "Group these " + sel.length + " clips" : "Make a group of this clip", K + "G", function () { VE.groupSel(); });
			if (sel.some(V.isGroup)) it("Ungroup", K + "Shift+G", function () { VE.ungroupSel(); });
			if (V.isGroup(c)) it("Rename the group…", "", function () { var nm = window.prompt("Group name", c.name || "Group"); if (nm && nm.trim()) { c.name = nm.trim().slice(0, 60); VE.commit("Rename group"); } });
			var csel = sel.length > 1 ? sel : [c], canC = VE.canCombine(csel), avPair = sel.length === 2 && sel.some(function (q) { return q.type === "video"; }) && sel.some(function (q) { return q.type === "audio"; });
			if (canC || avPair) it("Combine video and sound into one clip", K + "Shift+A", function () { VE.combine(csel); });
			if (c.link) it("Unlink (move them apart)", "", function () { V.unlink(VE.P, c.id); VE.commit("Unlink"); });
			else { var lp = V.linkCandidate(VE.P, csel); if (lp) it("Link video and sound", "", function () { VE.linkBack(lp); }); }
			if (!c.link && c.type === "video" && VE.hasSound(c)) it("Separate video and audio", K + "Shift+A", function () { VE.separate(sel); });
			var pm = c.media && VE.media(c.media);
			if (pm && pm.kind === "image") { sep(); it("Make a 3D parallax move from this picture…", "", function () { sendToParallax(pm); }); }
			if (c.media && !V.isGfx(c)) { sep(); it("Show in Media", "", function () { VE.showInMedia(c); }, !VE.media(c.media)); it("Change media file…", "", function () { VE.changeMedia(c); }); }
			sep();
			it("Select everything on " + tname, "", function () { VE.sel = V.onTrack(VE.P, tr.id).map(function (q) { return q.id; }); VE.emit("select"); });
		} else if (tr) {
			it("Paste here (" + V.short(info.t) + ", " + tname + ")", "", function () { VE.paste(info.t, tr); }, !cb || tr.lock);
			it("Paste at the playhead", K + "V", function () { VE.paste(); }, !cb);
			if (!info.head && tr.kind === "v") it("Add a title here", "", function () { VE.addTitle(null, info.t, tr.id); }, tr.lock);
			it("Select everything on " + tname, "", function () { VE.sel = V.onTrack(VE.P, tr.id).map(function (q) { return q.id; }); VE.emit("select"); }, !V.onTrack(VE.P, tr.id).length);
			sep();
			it("Rename layer…", "", function () { var nm = window.prompt("Track name", tr.name); if (nm) { tr.name = nm.slice(0, 40); VE.commit("Rename layer"); } });
			it("Add a layer above", "", function () { VE.addTrack("v", tr, "above"); VE.commit("Add layer"); });
			it("Add a layer below", "", function () { VE.addTrack("v", tr, "below"); VE.commit("Add layer"); });
			var li = VE.P.tracks.indexOf(tr), up = VE.P.tracks[li - 1], dn = VE.P.tracks[li + 1];
			it("Move this layer up", "", function () { VE.moveTrack(tr, -1); }, !up);
			it("Move this layer down", "", function () { VE.moveTrack(tr, 1); }, !dn);
			var same = VE.P.tracks.filter(function (q) { return q.kind === tr.kind; }).length;
			it("Delete this layer", "", function () { VE.P.tracks = VE.P.tracks.filter(function (q) { return q !== tr; }); VE.commit("Delete layer"); }, same < 2 || V.onTrack(VE.P, tr.id).length > 0);
			var ne = V.emptyTracks(VE.P).length;
			it("Delete empty layers" + (ne ? " (" + ne + ")" : ""), "", VE.deleteEmptyTracks, !ne);
			if (V.onTrack(VE.P, tr.id).some(function (q) { return q.type === "video"; })) {
				sep(); var cur = tr.vw || "";
				it((cur ? "" : "✓ ") + "Video clips: same as the other layers (" + V.VLOOKS[VE.tl.vlook].toLowerCase() + ")", "", function () { delete tr.vw; VE.commit("Layer look"); }, !cur);
				Object.keys(V.VLOOKS).forEach(function (k) { it((cur === k ? "✓ " : "") + "This layer: " + V.VLOOKS[k].toLowerCase(), "", function () { tr.vw = k; VE.commit("Layer look"); }, cur === k); });
			}
		} else {
			it("Paste at the playhead", K + "V", function () { VE.paste(); }, !cb);
			var ne2 = V.emptyTracks(VE.P).length;
			if (ne2) { sep(); it("Delete empty layers (" + ne2 + ")", "", VE.deleteEmptyTracks); }
		}
		if (items[items.length - 1] === "-") items.pop();
		var el = document.createElement("div"); el.className = "vd-ctx"; el.setAttribute("role", "menu");
		el.innerHTML = items.map(function (q, i) { return q === "-" ? '<hr role="separator">' : '<button type="button" role="menuitem" data-i="' + i + '"' + (q.off ? " disabled" : "") + "><span>" + esc(q.l) + "</span><kbd>" + esc(q.k) + "</kbd></button>"; }).join("");
		app.appendChild(el); ctxEl = el;
		var r = el.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
		el.style.left = Math.max(4, Math.min(x, W - r.width - 4)) + "px"; el.style.top = Math.max(4, y + r.height > H - 4 ? y - r.height : y) + "px";
		el.addEventListener("click", function (e) { var b = e.target.closest("button[data-i]"); if (!b || b.disabled) return; var q = items[+b.getAttribute("data-i")]; ctxClose(); q.f(); });
		el.addEventListener("keydown", function (e) {
			var bs = [].slice.call(el.querySelectorAll("button:not([disabled])")), i = bs.indexOf(document.activeElement);
			if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); (bs[(i + (e.key === "ArrowDown" ? 1 : bs.length - 1)) % bs.length] || bs[0]).focus(); }
			else if (e.key === "Escape") { e.preventDefault(); ctxClose(); }
			e.stopPropagation();
		});
		var first = el.querySelector("button:not([disabled])"); if (first) first.focus({ preventScroll: true });
	};
	document.addEventListener("pointerdown", function (e) { if (ctxEl && !ctxEl.contains(e.target)) ctxClose(); }, true);
	window.addEventListener("blur", ctxClose); window.addEventListener("resize", ctxClose);
	document.addEventListener("scroll", function (e) { if (ctxEl && !ctxEl.contains(e.target)) ctxClose(); }, true);

	/* ---------- clip operations ---------- */
	function targets() { var s = VE.selected(); return s; }
	/* pauses of MES recordings (m.pz): timeline times of every visible clip's pauses, and splitting a clip (and its linked sound) at them */
	VE.pauseList = function () {
		var out = []; VE.P.clips.forEach(function (c) { var m = VE.media(c.media), tr = V.track(VE.P, c.track); if (!m || !tr || tr.hide) return; if (m.sc) out = out.concat(V.sectionTimes(c, m.sc).map(function (s) { return s.t; })); if (m.pz && VE.showPauses) out = out.concat(V.pauseTimes(c, m.pz)); });
		return out;
	};
	/* sections of MES recordings (m.sc): the marks shown by default. Pauses (m.pz) are kept but only drawn / jumped to when switched on */
	VE.showPauses = !!UI.pauses;
	VE.setPauses = function (on) { VE.showPauses = UI.pauses = !!on; saveUI(); paintMarksBar(); VE.tl.render(); };
	VE.splitAtSections = function (list) {
		var eps = 1 / VE.P.fps, n = 0, locked = 0, ids = list.map(function (c) { return c.id; }), made = ids.slice();
		ids.forEach(function (id) {
			var c = V.clip(VE.P, id), m = c && VE.media(c.media), tr = c && V.track(VE.P, c.track); if (!m || !m.sc) return;
			if (tr && tr.lock) { locked++; return; }
			V.sectionTimes(c, m.sc).reverse().forEach(function (s) { var cur = V.clip(VE.P, id); if (cur && s.t > cur.start + eps && s.t < V.end(cur) - eps) { var r = V.splitAt(VE.P, [id], s.t, function () { return V.uid("c"); }, eps); if (r.length) { n++; made = made.concat(r); } } });
		});
		if (!n) { toast(locked ? "That track is locked." : "Nothing to split: no section starts inside " + (list.length === 1 ? "this clip." : "these clips.")); return; }
		VE.sel = made.filter(function (id) { return V.clip(VE.P, id); });
		VE.commit("Split at the sections"); toast("Split at " + n + (n === 1 ? " section start." : " section starts."));
	};
	/* above the timeline, only when a clip comes from a MES recording: a list of the sections (pick one = go there) and the pauses switch */
	var secSig = "";
	function paintMarksBar() {
		var box = $("vd-recmarks"), sel = $("vd-seclist"), pb = $("vd-pauses"); if (!box) return;
		var list = V.sectionList(VE.P, VE.media), pz = VE.P.clips.some(function (c) { var m = VE.media(c.media); return m && m.pz; }), many = {};
		list.forEach(function (s) { many[s.m] = 1; }); many = Object.keys(many).length > 1;
		["vd-secprev", "vd-secnext"].forEach(function (id) { $(id).hidden = !list.length; }); pb.hidden = !pz; pb.setAttribute("aria-pressed", VE.showPauses ? "true" : "false"); pb.classList.toggle("vd-on", VE.showPauses);
		$("vd-secwrap").hidden = !list.length;
		var html = '<option value="">⚑ Sections (' + list.length + ')</option><optgroup label="Go to">' + list.map(function (s) { var m = VE.media(s.m); return '<option value="' + s.t + "|" + esc(s.clip) + '">' + esc(V.tc(s.t + 0.04, VE.P.fps).replace(/;\d+$/, "") + "  " + (s.n === "Section " + s.k ? s.n : s.k + " · " + s.n) + (many ? "  (" + (m.origName || m.name) + ")" : "")) + "</option>"; }).join("") + '</optgroup><optgroup label="Change"><option value="edit">✎ Name or delete sections…</option></optgroup><optgroup label="Split"><option value="split">✂ Split the selected clips (or all) at their sections</option></optgroup>';
		if (html !== secSig) { secSig = html; sel.innerHTML = html; sel.value = ""; }
		if (window.MESSelect && !sel.__ss) window.MESSelect.enhance(sel, { placeholder: "Find a section…", noun: "sections" });
	}
	$("vd-seclist").addEventListener("change", function () {
		var v = this.value; this.value = ""; if (!v) return;
		if (v === "edit") { VE.editSections(); return; }
		if (v === "split") { var s = VE.selected().filter(function (c) { var m = VE.media(c.media); return m && m.sc; }); VE.splitAtSections(s.length ? s : VE.P.clips.filter(function (c) { var m = VE.media(c.media); return m && m.sc; })); return; }
		var t = +v.split("|")[0]; if (P.playing) P.pause(); P.seek(t); VE.tl.reveal(t); VE.sel = [v.split("|")[1]]; VE.emit("select");
	});
	/* sections of your own (key M): a section start on the video or sound at the playhead, in its file's time, so it stays with the picture
	   when the clip is moved, trimmed or split */
	function secClip() {
		var ok = function (c) { var tr = V.track(VE.P, c.track); return V.hasSource(c) && VE.media(c.media) && V.active(c, VE.t) && tr && !tr.hide; };
		var s = VE.selected().filter(ok)[0]; if (s) return s;
		var L = VE.P.clips.filter(ok), at = function (c) { return VE.P.tracks.indexOf(V.track(VE.P, c.track)) + (c.type === "video" ? 0 : 1e4); };
		return L.sort(function (a, b) { return at(a) - at(b); })[0] || null;
	}
	function secSave(id, sc, s1, label) { var r = VE.root; r.sc = r.sc || {}; r.sc[id] = { sc: sc || [], s1: s1 || "" }; VE.commit(label); }
	function secTime(t) { return V.tc(t + 0.04, VE.P.fps).replace(/;\d+$/, ""); }
	VE.addSectionHere = function () {
		var c = secClip(); if (!c) { toast(VE.P.clips.length ? "Put the playhead on a video or sound clip first: a section starts there." + (VE.P.clips.some(function (q) { return V.isGroup(q) && V.active(q, VE.t); }) ? " Open the group (double-click it) to add one inside it." : "") : "Add a video or sound to the timeline first."); return; }
		var m = VE.media(c.media), s = V.srcAt(c, VE.t), n = V.addSection(m.sc, s);
		if (!n) { toast("A section starts here already."); return; }
		var t = VE.t; secSave(m.id, n, m.s1, "Add section");
		toast("Section " + V.sectionAt(n, m.s1, s + 0.01).k + " starts at " + secTime(t) + ". Name it in the Sections list > Name or delete sections.", 5000);
	};
	VE.goSection = function (dir) {
		var list = V.sectionList(VE.P, VE.media); if (!list.length) { toast("No sections yet: press M (or + Section) where one should start."); return; }
		var x = V.sectionStep(list, VE.t, dir, P.playing ? 1 : 0); if (!x) { if (dir > 0) { toast("This is the last section.", 2500); return; } P.seek(0); VE.tl.reveal(0); return; }
		P.seek(x.t); VE.tl.reveal(x.t);
	};
	$("vd-secadd").onclick = VE.addSectionHere; $("vd-secprev").onclick = function () { VE.goSection(-1); }; $("vd-secnext").onclick = function () { VE.goSection(1); };
	VE.editSections = function () {
		var q = "";
		function rows() { var seen = {}; return V.sectionList(VE.P, VE.media).filter(function (s) { var k = s.m + "|" + s.k; if (seen[k]) return false; seen[k] = 1; return true; }); }
		function own(s) { var m = VE.media(s.m); return s.k > 1 ? m.sc[s.k - 2].n : m.s1 || ""; }
		function paint() {
			var box = $("vd-secrows"); if (!box) return; var all = rows(), many = all.some(function (s) { return s.m !== all[0].m; }), lq = q.toLowerCase();
			$("vd-secfind").hidden = all.length < 10;
			box.innerHTML = all.filter(function (s) { return !lq || (s.k + " " + s.n).toLowerCase().indexOf(lq) >= 0; }).map(function (s) {
				var m = VE.media(s.m);
				return '<div class="vd-secrow" data-m="' + esc(s.m) + '" data-k="' + s.k + '"><button type="button" class="vd-btn vd-sm" data-t="' + s.t + '" title="Go there">' + esc(secTime(s.t)) + '</button><input type="text" maxlength="80" value="' + esc(own(s)) + '" placeholder="Section ' + s.k + '" aria-label="Name of section ' + s.k + '">' +
					(s.k > 1 ? '<button type="button" class="vd-btn vd-sm" data-del="1" title="Delete this section start (the video is not changed)" aria-label="Delete section ' + s.k + '">&times;</button>' : "<span></span>") + (many ? "<small>" + esc(m.origName || m.name) + "</small>" : "") + "</div>";
			}).join("") || '<p class="vd-dtxt">' + (all.length ? "No section matches." : "No sections yet. Close this and press M where one should start.") + "</p>";
		}
		dialog('<h3>Sections</h3><p class="vd-dtxt">Type a name, or press &times; to delete a section start. The video itself is not changed, and Undo works.</p><input type="search" id="vd-secfind" class="vd-secfind" placeholder="Find a section…" aria-label="Find a section" hidden><div id="vd-secrows"></div><div class="vd-dlgact"><button type="button" class="vd-btn vd-primary" id="vd-secdone">Done</button></div>');
		paint();
		$("vd-secfind").oninput = function () { q = this.value; paint(); };
		$("vd-secdone").onclick = closeDialog;
		function put(inp) {
			var r = inp.closest(".vd-secrow"), m = VE.media(r.getAttribute("data-m")), k = +r.getAttribute("data-k"), v = inp.value.trim(), sc = JSON.parse(JSON.stringify(m.sc || [])), s1 = m.s1;
			if (k > 1) { if (!sc[k - 2] || sc[k - 2].n === v) return; sc[k - 2].n = v; } else { if ((s1 || "") === v) return; s1 = v; }
			secSave(m.id, sc, s1, "Name section");
		}
		var box = $("vd-secrows");
		box.addEventListener("change", function (e) { if (e.target.tagName === "INPUT") put(e.target); });
		box.addEventListener("keydown", function (e) { if (e.key !== "Enter" || e.target.tagName !== "INPUT") return; e.preventDefault(); put(e.target); var L = [].slice.call(box.querySelectorAll("input")), n = L[L.indexOf(e.target) + 1]; if (n) { n.focus(); n.select(); } else $("vd-secdone").focus(); });
		box.addEventListener("click", function (e) {
			var b = e.target.closest("button"); if (!b) return; var r = b.closest(".vd-secrow");
			if (b.hasAttribute("data-t")) { P.seek(+b.getAttribute("data-t")); VE.tl.reveal(VE.t); return; }
			var m = VE.media(r.getAttribute("data-m")), k = +r.getAttribute("data-k"); secSave(m.id, (m.sc || []).filter(function (x, i) { return i !== k - 2; }), m.s1, "Delete section"); paint();
		});
	};
	$("vd-pauses").onclick = function () { VE.setPauses(!VE.showPauses); };
	VE.on("change", paintMarksBar); VE.on("recmarks", paintMarksBar); VE.on("bin", paintMarksBar);
	VE.splitAtPauses = function (c) {
		var m = VE.media(c.media), ts = m ? V.pauseTimes(c, m.pz) : [];
		var tr = V.track(VE.P, c.track); if (tr && tr.lock) { toast("That track is locked."); return; }
		if (!ts.length) { toast("This clip has no pauses inside it."); return; }
		var made = [c.id];
		ts.sort(function (a, b) { return b - a; }).forEach(function (t) { var cur = V.clip(VE.P, c.id); if (cur && t > cur.start + 1 / VE.P.fps && t < V.end(cur) - 1 / VE.P.fps) made = made.concat(V.splitAt(VE.P, [c.id], t, function () { return V.uid("c"); }, 1 / VE.P.fps)); });
		VE.sel = made.filter(function (id) { var x = V.clip(VE.P, id); return x && x.track === c.track; });
		VE.commit("Split at the pauses"); toast("Split into " + (ts.length + 1) + " parts at the pauses.");
	};
	VE.split = function () {
		var t = VE.t, list = targets().filter(function (c) { return V.active(c, t) && t > c.start; });
		if (!list.length) list = VE.P.clips.filter(function (c) { var tr = V.track(VE.P, c.track); return tr && !tr.lock && t > c.start && t < V.end(c); });
		var selTr = VE.selected().map(function (c) { return c.track; }), newSel = V.splitAt(VE.P, list.map(function (c) { return c.id; }), t, function () { return V.uid("c"); }, 1 / VE.P.fps);
		if (!newSel.length) { toast("Put the playhead inside a clip to split it."); return; }
		VE.sel = newSel.filter(function (id) { var c = V.clip(VE.P, id); return c && selTr.indexOf(c.track) >= 0; });
		if (!VE.sel.length) VE.sel = newSel.slice();
		VE.commit("Split");
	};
	// every layer at the playhead, whatever is selected (Camtasia's "Split All"); locked layers stay whole
	VE.splitAll = function () {
		var t = VE.t, selTr = VE.selected().map(function (c) { return c.track; }), list = VE.P.clips.filter(function (c) { var tr = V.track(VE.P, c.track); return tr && !tr.lock && t > c.start && t < V.end(c); });
		var made = V.splitAt(VE.P, list.map(function (c) { return c.id; }), t, function () { return V.uid("c"); }, 1 / VE.P.fps);
		if (!made.length) { toast("Put the playhead inside a clip to split it."); return; }
		VE.sel = made.filter(function (id) { var c = V.clip(VE.P, id); return c && selTr.indexOf(c.track) >= 0; });   // nothing selected before = nothing now, so Delete can't take every layer
		VE.commit("Split all layers"); toast("Split " + made.length + (made.length === 1 ? " clip" : " clips") + " at the playhead.");
	};
	VE.del = function (ripple) {
		if (VE.animSel) {   // an animation arrow is selected: Delete removes just that animation, not the clip
			var ac = VE.selected().filter(function (c) { return (c.anims || []).some(function (a) { return a.id === VE.animSel; }); })[0];
			if (ac) {
				var atr = V.track(VE.P, ac.track); if (atr && atr.lock) { toast("That track is locked."); return; }
				ac.anims = V.cleanAnims(ac.anims.filter(function (a) { return a.id !== VE.animSel; })); if (ac.anims && !ac.anims.length) ac.anims = null;
				VE.animSel = null; VE.commit("Delete animation"); return;
			}
			VE.animSel = null;
		}
		var ids = V.withLinks(VE.P, targets().map(function (c) { return c.id; })).filter(function (id) { var c = V.clip(VE.P, id), tr = c && V.track(VE.P, c.track); return c && !(tr && tr.lock); });
		if (!ids.length) { toast("Select a clip first."); return; }
		V.removeClips(VE.P, ids, ripple); VE.sel = []; VE.commit(ripple ? "Ripple delete" : "Delete");
	};
	// group (Camtasia): the selected clips (and the sound linked to them) become one clip on one layer; double-click it to edit inside
	VE.groupSel = function () {
		var ids = V.withLinks(VE.P, targets().map(function (c) { return c.id; })).filter(function (id) { var c = V.clip(VE.P, id), tr = c && V.track(VE.P, c.track); return c && !(tr && tr.lock); });
		if (!ids.length) { toast("Select the clips to group first (Shift- or Ctrl-click them, or drag a box round them), then group them."); return; }
		var g = V.makeGroup(VE.P, ids, V.uid("g"), V.groupName(VE.root)); if (!g) return;
		VE.sel = [g.id]; VE.commit("Group");
		toast("Grouped " + ids.length + " clip" + (ids.length === 1 ? "" : "s") + " into " + g.name + ": one clip on one layer. Double-click it (or press Open) to edit what is inside. " + (/Mac|iP/.test(navigator.platform || "") ? "⌘" : "Ctrl+") + "Shift+G takes them out again.", 7000);
	};
	VE.ungroupSel = function (list) {
		var gs = (list || targets()).filter(V.isGroup); if (!gs.length) { toast("Select a group first."); return; }
		var ids = [], lost = false;
		gs.forEach(function (g) {
			var cr = g.crop || {};
			if (Math.abs(g.x - 0.5) > 1e-6 || Math.abs(g.y - 0.5) > 1e-6 || Math.abs(g.scale - 1) > 1e-6 || g.rot || g.op < 1 || (g.anims && g.anims.length) || g.fin || g.fout || g.xin || cr.l || cr.t || cr.r || cr.b) lost = true;
			(V.ungroupClip(VE.P, g.id) || []).forEach(function (k) { ids.push(k.id); });
		});
		VE.sel = ids; VE.commit("Ungroup");
		toast(lost ? "Ungrouped. The group's position, size, fades and animations were not carried over to the clips (its volume was)." : "Ungrouped: the clips are back on their own layers.", lost ? 7000 : 3500);
	};
	VE.duplicate = function () {
		var list = V.withLinks(VE.P, targets().map(function (c) { return c.id; })).map(function (id) { return V.clip(VE.P, id); }).filter(Boolean); if (!list.length) return; var ns = [], links = {};
		var a0 = Math.min.apply(null, list.map(function (c) { return c.start; })), shift = Math.max.apply(null, list.map(V.end)) - a0;
		list.forEach(function (c) { var d = JSON.parse(JSON.stringify(c)); d.id = V.uid("c"); if (d.link) d.link = links[d.link] || (links[d.link] = V.uid("L")); if (d.grp) d.grp = links["g" + d.grp] || (links["g" + d.grp] = V.uid("G")); var st = V.canPlace(VE.P, c.track, c.start + shift, V.dur(c)) ? c.start + shift : V.fitOnTrack(VE.P, c.track, V.end(c), V.dur(c)); d.start = st == null ? V.end(c) : st; VE.P.clips.push(d); ns.push(d.id); });
		VE.sel = ns; VE.commit("Duplicate");
	};
	// pasted text becomes a title: long text gets smaller letters and more time on screen (about 3 words a second, 4-15 s)
	function pasteTitle(s) {
		if (s.length > 1000) { s = s.slice(0, 1000).replace(/\s+\S*$/, "") + "…"; toast("That was long: the title keeps the first 1,000 characters."); }
		var words = s.split(/\s+/).length, lines = s.split("\n").length, n = s.length;
		var size = n > 300 || lines > 8 ? 0.04 : n > 120 || lines > 4 ? 0.05 : n > 50 || lines > 2 ? 0.065 : 0.09;
		var big = size < 0.065;
		VE.addTitle({ y: big ? 0.5 : 0.82, dur: Math.round(Math.min(15, Math.max(4, words / 3))), text: { s: s, size: size, align: lines > 1 && big ? "left" : "center", wrap: big ? 0.86 : 0.8 } });
	}
	VE.addTitle = function (preset, at, trackId) {
		var pr = preset || {}, t0 = at != null ? at : VE.t, vt = VE.P.tracks.filter(function (t) { return t.kind === "v" && !t.lock && !t.mag; }), tr = trackId ? V.track(VE.P, trackId) : null, dur = pr.dur || 4;
		if (tr && (tr.lock || tr.kind !== "v" || (!tr.mag && !V.canPlace(VE.P, tr.id, t0, dur)))) tr = null;
		for (var j = 0; !tr && j < vt.length; j++) if (V.canPlace(VE.P, vt[j].id, t0, dur)) tr = vt[j];
		if (!tr) tr = VE.addTrack("v");
		var c = V.clipDefaults({ id: V.uid("c"), type: "text", track: tr.id, start: t0, in: 0, out: dur, fin: 0.3, fout: 0.3, x: pr.x != null ? pr.x : 0.5, y: pr.y != null ? pr.y : 0.82, text: Object.assign({}, pr.text || {}) });
		if (tr.mag) { VE.P.clips.push(c); V.magnetInsert(VE.P, tr.id, c.id, t0); VE.sel = [c.id]; VE.commit("Add title"); return; }
		VE.P.clips.push(c); VE.sel = [c.id]; VE.commit("Add title");
		if (c.text.tm) return;   // timers: nothing to type
		setTimeout(function () { if (V.active(c, VE.t)) VE.preview.editText(c); else { var ta = $("vd-ttext"); if (ta) { ta.focus(); ta.select(); } } }, 60);
	};
	// a shape / annotation clip at the playhead (or where it was dropped), on the first unlocked layer with room; a number badge
	// counts up from the last badge in the project
	VE.addShape = function (preset, at, trackId) {
		var pr = preset || {}, t0 = at != null ? at : VE.t, dur = pr.dur || 4, vt = VE.P.tracks.filter(function (t) { return t.kind === "v" && !t.lock && !t.mag; }), tr = trackId ? V.track(VE.P, trackId) : null;
		if (tr && (tr.lock || tr.kind !== "v" || (!tr.mag && !V.canPlace(VE.P, tr.id, t0, dur)))) tr = null;
		for (var j = 0; !tr && j < vt.length; j++) if (V.canPlace(VE.P, vt[j].id, t0, dur)) tr = vt[j];
		if (!tr) tr = VE.addTrack("v");
		var S = JSON.parse(JSON.stringify(pr.shape || {}));
		if (S.k === "badge") { var ns = VE.P.clips.filter(function (q) { return q.type === "shape" && q.shape && q.shape.k === "badge"; }).map(function (q) { return parseInt(q.shape.n, 10) || 0; }); S.n = ns.length ? Math.max.apply(null, ns) + 1 : 1; }
		var c = V.clipDefaults({ id: V.uid("c"), type: "shape", track: tr.id, start: t0, in: 0, out: dur, fin: pr.fin != null ? pr.fin : 0.2, fout: pr.fout != null ? pr.fout : 0.2, x: pr.x != null ? pr.x : 0.5, y: pr.y != null ? pr.y : 0.5, rot: pr.rot || 0, shape: S });
		VE.P.clips.push(c); if (tr.mag) V.magnetInsert(VE.P, tr.id, c.id, t0);
		VE.sel = [c.id]; VE.commit("Add " + (pr.name || "shape").toLowerCase());
	};
	// an animated background (MESShaders look) behind everything: on the lowest layer, below what is there at that time (a new layer when there is no
	// room). With a title or another clip selected and nothing said about the time, it starts with it and is as long as it.
	VE.addBackground = function (look, at, trackId) {
		var A = window.MESShaders; if (!A) { toast("The animated backgrounds could not load: reload the page."); return; }
		if (!A.shared().ok()) { toast("Animated backgrounds need WebGL 2, which is off in this browser."); return; }
		look = A.clean(look); var s = VE.selected()[0], tr = null, t0 = at != null ? at : VE.t, dur = 8;
		if (at == null && s && !V.isBg(s) && s.type !== "audio") { t0 = s.start; dur = V.dur(s); }
		if (trackId) { tr = V.track(VE.P, trackId); if (tr && (tr.lock || !V.canPlace(VE.P, tr.id, t0, dur))) tr = null; }
		var T = VE.P.tracks, low = -1, over = false;
		if (!tr) {
			VE.P.clips.forEach(function (c) { if (c.type === "audio" || c.start >= t0 + dur - 1e-6 || V.end(c) <= t0 + 1e-6) return; low = Math.max(low, T.indexOf(V.track(VE.P, c.track))); if (c.type === "video" || c.type === "image") over = true; });
			for (var j = T.length - 1; !tr && j > low; j--) if (T[j].kind === "v" && !T[j].lock && !T[j].mag && V.canPlace(VE.P, T[j].id, t0, dur)) tr = T[j];
			if (!tr) tr = VE.addTrack("v", T[T.length - 1], "below");
		}
		var c = V.clipDefaults({ id: V.uid("c"), type: "shape", track: tr.id, start: t0, in: 0, out: dur, x: 0.5, y: 0.5, shape: { k: "bg", look: look, w: 1, h: 1, shadow: false } });
		VE.P.clips.push(c); if (tr.mag) V.magnetInsert(VE.P, tr.id, c.id, t0);
		VE.sel = [c.id]; VE.commit("Add animated background"); if (VE.t < t0 || VE.t > t0 + dur) VE.preview.seek(t0);
		if (over && !trackId) toast("The background is behind your video there, so you may not see it. Make the video smaller, or drag the background to a free place on the timeline.", 7000);
		return c;
	};
	// an effect clip (lightning, rain, snow ...) over the whole frame at the playhead; with "Add the matching sound" ticked its sound comes too
	VE.addEffect = function (kind, at, trackId) {
		var X = window.MESVfx, K = X && X.kind(kind); if (!K) { toast("The effects could not load: reload the page."); return; }
		var dur = kind === "flash" ? 1 : kind === "lightning" ? 6 : 8;
		VE.addShape({ name: K.name, dur: dur, x: 0.5, y: 0.5, fin: kind === "flash" || kind === "lightning" ? 0 : 0.4, fout: kind === "flash" ? 0 : 0.4, shape: { k: "fx", fx: kind, p: X.norm(kind), seed: 1 + Math.floor(Math.random() * 1e6), w: 1, h: 1, shadow: false } }, at, trackId);
		var c = VE.selected()[0]; if (!c) return;
		if (K.snd && UI.fxSnd !== false) VE.addFxSound(c);
	};
	// the sound that goes with an effect clip, made in the browser (thunder at the same moments as the bolts), as a WAV in Media and a sound clip
	VE.addFxSound = function (c) {
		var X = window.MESVfx, S = c && c.shape; if (!X || !S || S.k !== "fx") return;
		var snd = X.soundFor(S.fx, S.p, V.dur(c), S.seed || 1, 48000); if (!snd) { toast("This effect has no sound."); return; }
		var nm = X.sound1(snd.kind).name, f = new File([X.wav(snd.ch, snd.sr)], nm + ".wav", { type: "audio/wav" }), t0 = c.start;
		VE.addFiles([f]).then(function (out) { var m = out && out[0]; if (!m) return; (function w(n) { if (m.state === "ready") { VE.tl.placeMedia(m, null, null, t0); toast(nm + " sound added under the effect."); } else if (m.state === "error" || n > 600) toast("Could not make the sound."); else setTimeout(function () { w(n + 1); }, 100); })(0); });
	};
	function mark(which) {
		VE.P.marks = VE.P.marks || {}; VE.P.marks[which] = VE.t;
		if (VE.P.marks.in != null && VE.P.marks.out != null && VE.P.marks.out < VE.P.marks.in) { var x = VE.P.marks.in; VE.P.marks.in = VE.P.marks.out; VE.P.marks.out = x; }
		VE.commit("Mark " + which);
	}
	function marksOk() { var m = VE.P.marks || {}; return m.in != null && m.out != null && m.out - m.in > 1e-3; }
	$("vd-split").onclick = VE.split; $("vd-split2").onclick = VE.split; $("vd-splitall").onclick = $("vd-splitall2").onclick = VE.splitAll; $("vd-del").onclick = function () { VE.del(false); }; $("vd-ripple").onclick = function () { VE.del(true); };
	$("vd-in").onclick = function () { mark("in"); }; $("vd-out").onclick = function () { mark("out"); };
	$("vd-clearmarks").onclick = function () { VE.P.marks = { in: null, out: null }; VE.commit("Clear marks"); };
	/* "Play only a part": a highlight for looking at one part again and again. Not in the project, not in the undo steps, not in the export */
	var prScope = "";
	VE.playOnly = function (off) {
		if (P.range || off === true) { if (P.range) { P.setRange(null); toast("Playing everything again."); } return; }
		var r = V.pickRange(VE.P, VE.media, VE.sel, VE.t); if (!r) return toast("Add a clip to the timeline first.");
		prScope = VE.path().join(); P.setRange(r); VE.tl.reveal(r.a);
		toast({ marks: "The marked part (In to Out)", section: "This section", clips: VE.sel.length > 1 ? "The selected clips" : "The selected clip", near: "10 seconds from here" }[r.why] + ": Play now always starts at its beginning and stops at its end. Drag its blue edges to change it, or Shift + drag on the time ruler for another part. Q or Esc ends it.", 8000);
	};
	$("vd-only").onclick = function () { VE.playOnly(); }; $("vd-prx").onclick = function () { VE.playOnly(true); };
	var ONLYT = "Highlight a part, so Play always starts at its beginning and stops at its end (Q): the part marked with In and Out, else this section, else the selected clips. Or Shift + drag on the time ruler. The export stays the whole video.";
	function paintOnly() {
		var r = VE.preview.range, b = $("vd-only"); b.classList.toggle("is-on", !!r); b.setAttribute("aria-pressed", r ? "true" : "false"); $("vd-play").classList.toggle("is-part", !!r);
		b.innerHTML = r ? "&#9654; Only " + V.short(r.a) + " &ndash; " + V.short(r.b) + " &nbsp;&times;" : "&#9654; Play only a part";
		b.title = r ? "Play everything again (Q or Esc)" : ONLYT;
	}
	VE.on("range", function (r) { if (r) prScope = VE.path().join(); paintOnly(); });
	$("vd-only").title = ONLYT;
	VE.on("change", function () { var r = P.range; if (!r) return; var d = V.duration(VE.P); if (prScope !== VE.path().join() || r.a > d - 0.05) P.setRange(null); else if (r.b > d) P.setRange(r); });
	$("vd-cutrange").onclick = function () { if (!marksOk()) return; var m = VE.P.marks; V.removeRange(VE.P, m.in, m.out, function () { return V.uid("c"); }); VE.P.marks = { in: null, out: null }; VE.preview.seek(m.in); VE.commit("Cut out marked part"); };
	$("vd-addv").onclick = function () { VE.addTrack("v"); VE.commit("Add layer"); };
	$("vd-addtitle").onclick = function () { VE.addTitle(); };
	$("vd-undo").onclick = VE.undo; $("vd-redo").onclick = VE.redo; $("vd-undo2").onclick = VE.undo; $("vd-redo2").onclick = VE.redo;
	// one Snap setting for the timeline and the preview (remembered); Alt while dragging does the opposite
	VE.tl.snap = UI.snap !== false; $("vd-snapchk").checked = VE.tl.snap;
	$("vd-snapchk").onchange = function () { VE.tl.snap = this.checked; UI.snap = this.checked; saveUI(); };

	/* ---------- zoom ---------- */
	var zr = $("vd-zoom");
	// log scale from VE.PPS_MIN (about 10 hours across a screen) to 600 px a second
	var ZL0 = Math.log10(VE.PPS_MIN), ZL1 = Math.log10(600);
	function z2s(v) { return Math.pow(10, ZL0 + v / 1000 * (ZL1 - ZL0)); }
	function s2z(p) { return Math.round((Math.log10(Math.max(VE.PPS_MIN, p)) - ZL0) / (ZL1 - ZL0) * 1000); }
	zr.value = s2z(VE.pps);
	zr.addEventListener("input", function () { VE.tl.zoom(z2s(+zr.value)); });
	VE.on("zoom", function (p) { zr.value = s2z(p); });
	$("vd-zin").onclick = function () { VE.tl.zoom(VE.pps * 1.5); }; $("vd-zout").onclick = function () { VE.tl.zoom(VE.pps / 1.5); }; $("vd-zfit").onclick = function () { VE.tl.fit(); };

	/* ---------- transport ---------- */
	var P = VE.preview;
	$("vd-play").onclick = function () { P.toggle(); };
	// speed: - / + in 0.05 steps (hold = keeps going and speeds up), a preset list, "Type a speed..." for any value from 1 frame / s to 45x
	var spSel = $("vd-speed"), spIn = $("vd-spin");
	function fillSpeed() {
		var s = P.speed, fps = VE.P.fps, L = V.SPEED_PRESETS.slice(), min = V.speedMin(fps), h = "";
		if (L.indexOf(min) < 0) L.unshift(min);
		if (!L.some(function (x) { return Math.abs(x - s) < 1e-9; })) { L.push(s); L.sort(function (a, b) { return a - b; }); }
		L.forEach(function (x) { h += '<option value="' + x + '"' + (Math.abs(x - s) < 1e-9 ? " selected" : "") + ">" + V.speedLabel(x, fps) + "</option>"; });
		spSel.innerHTML = h + '<option value="type" title="Type any speed: 2.35, 300%, 1/2 or 5 fps">Type…</option>';
		spSel.classList.toggle("is-on", Math.abs(s - 1) > 1e-9);
		$("vd-spdn").disabled = s <= min + 1e-9; $("vd-spup").disabled = s >= V.SPEED_MAX - 1e-9;
	}
	P.speed = V.clampSpeed(UI.speed || 1, VE.P.fps); fillSpeed();
	spSel.onchange = function () {
		if (spSel.value !== "type") return P.setSpeed(+spSel.value);
		spSel.value = String(P.speed); spSel.hidden = true; spIn.hidden = false; spIn.value = V.speedLabel(P.speed, VE.P.fps).replace("×", ""); spIn.focus(); spIn.select();
	};
	function closeIn() { spIn.hidden = true; spSel.hidden = false; }
	spIn.addEventListener("keydown", function (e) {
		e.stopPropagation();
		if (e.key === "Escape") { e.preventDefault(); closeIn(); spSel.focus(); return; }
		if (e.key !== "Enter") return;
		e.preventDefault(); var v = V.parseSpeed(spIn.value, VE.P.fps);
		if (v == null) { toast("Type a speed like 2.35, 300%, 1/2 or 5 fps (from 1 frame per second up to 45×)."); return; }
		closeIn(); P.setSpeed(v); spSel.focus();
	});
	spIn.addEventListener("blur", function () { setTimeout(closeIn, 120); });
	// hold - / +: one step at once, then repeats after 0.4 s; 0.05 steps for the first second, then 0.25, then 1
	[["vd-spdn", -1], ["vd-spup", 1]].forEach(function (b) {
		var el = $(b[0]), t0 = 0, tm = 0, held = false;
		function stop() { clearTimeout(tm); tm = 0; }
		function rep() { var dt = performance.now() - t0; P.nudgeSpeed(b[1], dt > 2600 ? 1 : dt > 1400 ? 0.25 : 0.05); tm = setTimeout(rep, 90); }
		el.addEventListener("pointerdown", function (e) { if (e.button !== 0 || el.disabled) return; e.preventDefault(); held = true; t0 = performance.now(); P.nudgeSpeed(b[1]); tm = setTimeout(rep, 420); });
		["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) { el.addEventListener(ev, stop); });
		el.addEventListener("click", function (e) { if (held) { held = false; return; } P.nudgeSpeed(b[1]); });   // keyboard Enter / Space
	});
	// keys like the Video Speed Controller: [ ] = 0.05 slower / faster, Y (or U) = 1x, P = 2x; pressing Y or P again goes back to the speed you had.
	// "Before" = the last speed that stayed put for 0.6 s, so holding - / + (many small steps) counts as one change.
	var spSettled = P.speed, spPrev = Math.abs(P.speed - 1) > 1e-9 ? 1 : 2, spSetT = 0;
	function spSettle() { clearTimeout(spSetT); spSetT = 0; if (Math.abs(P.speed - spSettled) > 1e-9) { spPrev = spSettled; spSettled = P.speed; } }
	VE.goSpeed = function (to) {
		spSettle(); to = V.clampSpeed(to, VE.P.fps);
		if (Math.abs(to - spSettled) < 1e-9) return false;
		spPrev = spSettled; spSettled = to; P.setSpeed(to); return true;
	};
	VE.speedKey = function (to) {   // Y = 1x, P = 2x: pressing it again goes back to the speed before
		spSettle(); if (Math.abs(P.speed - to) < 1e-9) VE.goSpeed(spPrev); else VE.goSpeed(to);
	};
	VE.prevSpeed = function () { VE.goSpeed(spPrev); };

	var spToastT = 0;
	VE.on("speed", function (s) {
		UI.speed = s; saveUI(); fillSpeed();
		if (Math.abs(s - spSettled) > 1e-9) { clearTimeout(spSetT); spSetT = setTimeout(spSettle, 600); }
		leftText();
		clearTimeout(spToastT);
		spToastT = setTimeout(function () { if (Math.abs(s - 1) > 1e-9) toast("Preview speed " + V.speedLabel(s, VE.P.fps) + (s > 16 + 1e-9 || s < 0.0625 - 1e-9 ? ": the browser can't play this fast or slow, so frames are skipped and there is no sound" : "") + " (the exported video is not changed)", 3500); }, 250);
	});
	VE.on("change", function () { if (P.speed < V.speedMin(VE.P.fps) - 1e-9) P.setSpeed(P.speed); else fillSpeed(); });
	// previous / next clip edge (Camtasia: Ctrl+Alt+Left / Right)
	VE.goEdit = function (dir) { if (P.playing) P.pause(); var t = V.nextEdit(VE.P, VE.t, dir, 0.5 / VE.P.fps, VE.pauseList()); if (t == null) t = dir > 0 ? V.duration(VE.P) : 0; P.seek(t); VE.tl.reveal(t); };
	// one frame back / forward; pressing and holding keeps stepping, waiting for each frame to show so it never runs ahead of the picture
	VE.stepFrame = function (dir, big) { if (P.playing) P.pause(); P.seek(VE.t + dir * (big ? 1 : 1 / VE.P.fps)); VE.tl.reveal(VE.t); };
	// C / the CC button: hide or show the layers that hold captions (a hidden layer is also left out of the exported video)
	function capTracks() { var ids = {}; V.capList(VE.P).forEach(function (c) { ids[c.track] = 1; }); return VE.P.tracks.filter(function (t) { return ids[t.id]; }); }
	function ccBtn() { var b = $("vd-cc"), T = capTracks(); b.hidden = !T.length; var on = T.some(function (t) { return !t.hide; }); b.setAttribute("aria-pressed", String(on)); b.title = (on ? "Hide" : "Show") + " the captions (C)"; }
	VE.toggleCaps = function () {
		var T = capTracks(); if (!T.length) { toast("No captions yet: make them in the Captions tab on the left."); return; }
		var show = T.every(function (t) { return t.hide; }); T.forEach(function (t) { t.hide = !show; });
		VE.commit(show ? "Show captions" : "Hide captions");
		toast(show ? "Captions shown (C hides them)." : "Captions hidden (C shows them again). Hidden captions are not in the exported video.", 2600);
	};
	$("vd-cc").onclick = function () { VE.toggleCaps(); };
	VE.on("change", ccBtn); ccBtn();
	$("vd-jback").onclick = function () { VE.jump(-1); }; $("vd-jfwd").onclick = function () { VE.jump(1); };
	var hold = null;
	function stopHold() { if (hold) { clearTimeout(hold.timer); hold = null; } }
	document.querySelectorAll("[data-tp]").forEach(function (b) {
		var a = b.getAttribute("data-tp");
		if (a === "back" || a === "fwd" || a === "back1s" || a === "fwd1s") {
			var dir = a === "fwd" || a === "fwd1s" ? 1 : -1, sec = a.length > 4;
			b.addEventListener("pointerdown", function (e) {
				if (e.button > 0) return; e.preventDefault(); stopHold(); VE.stepFrame(dir, sec || e.shiftKey);
				var big = sec || e.shiftKey, h = hold = { last: performance.now() };
				(function next(delay) { h.timer = setTimeout(function () { if (hold !== h) return; if (P.seeking() && performance.now() - h.last < 400) return next(15); h.last = performance.now(); VE.stepFrame(dir, big); next(big ? 120 : 1000 / Math.min(30, VE.P.fps)); }, delay); })(380);
				try { b.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
			});
			["pointerup", "pointercancel", "lostpointercapture"].forEach(function (ev) { b.addEventListener(ev, stopHold); });
			b.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); VE.stepFrame(dir, sec || e.shiftKey); } });
			return;
		}
		if (a === "prevclip" || a === "nextclip") {   // hold to keep jumping: one jump at once, then every 0.3 s, getting faster
			var edir = a === "nextclip" ? 1 : -1;
			b.addEventListener("pointerdown", function (e) {
				if (e.button > 0) return; e.preventDefault(); stopHold(); VE.goEdit(edir);
				var h = hold = { n: 0 };
				(function next(delay) { h.timer = setTimeout(function () { if (hold !== h) return; h.n++; VE.goEdit(edir); next(Math.max(110, 300 - h.n * 20)); }, delay); })(450);
				try { b.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
			});
			["pointerup", "pointercancel", "lostpointercapture"].forEach(function (ev) { b.addEventListener(ev, stopHold); });
			b.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); VE.goEdit(edir); } });
			b.title += " Hold to keep jumping.";
			return;
		}
		b.onclick = function () { if (a === "start") { P.seek(0); VE.tl.reveal(0); } else if (a === "end") { P.seek(V.duration(VE.P)); VE.tl.reveal(VE.t); } else if (a === "prevclip") VE.goEdit(-1); else if (a === "nextclip") VE.goEdit(1); };
	});
	// the time under the preview is a box: type a time (4:23;13, 1:02:03, 263, 2m30s, +10, -5) and press Enter to go there
	var tin = $("vd-tin");
	function timeText() { if (document.activeElement !== tin) tin.value = V.tc(VE.t, VE.P.fps); tin.style.width = Math.max(7, tin.value.length + 1) + "ch"; $("vd-tdur").textContent = V.tc(V.duration(VE.P), VE.P.fps); leftText(); }
	function leftText() { var d = V.duration(VE.P), sp = P.speed || 1, el = $("vd-tleft"); if (!(d > 0) || VE.t >= d - 1e-6) { el.textContent = ""; return; } el.textContent = V.watchLeft(VE.t, d, sp) + " left" + (Math.abs(sp - 1) > 1e-9 ? " at " + V.speedLabel(sp, VE.P.fps) : ""); }
	tin.addEventListener("focus", function () { if (P.playing) P.pause(); tin.value = V.tc(VE.t, VE.P.fps); tin.select(); });
	// the first click selects the whole time (so typing replaces it); a click while it has focus places the caret as usual
	tin.addEventListener("mousedown", function (e) { if (document.activeElement !== tin) { e.preventDefault(); tin.focus(); } });
	tin.addEventListener("input", function () { tin.style.width = Math.max(7, tin.value.length + 1) + "ch"; tin.classList.toggle("is-bad", tin.value.trim() !== "" && V.parseGoto(tin.value, VE.P.fps, VE.t) == null); });
	tin.addEventListener("keydown", function (e) {
		if (e.key === "Enter") {
			e.preventDefault(); var t = V.parseGoto(tin.value, VE.P.fps, VE.t);
			if (t == null) { tin.classList.add("is-bad"); toast("Type a time like 4:23;13, 1:02:03, 263 (seconds), 2m30s, or +10 / -5 to move from here."); return; }
			var d = V.duration(VE.P); if (t > d) toast("That is after the end (" + V.tc(d, VE.P.fps) + "): went to the end.");
			tin.classList.remove("is-bad"); P.seek(Math.max(0, Math.min(t, d))); VE.tl.reveal(VE.t); tin.blur();
		} else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); tin.classList.remove("is-bad"); tin.blur(); }
		e.stopPropagation();
	});
	tin.addEventListener("blur", function () { tin.classList.remove("is-bad"); timeText(); });
	VE.on("time", timeText); VE.on("change", timeText);
	/* ---------- seek bar (Camtasia-style scrubber above the play buttons; also in Fill window / Full screen) ---------- */
	(function () {
		var bar = $("vd-seek"), fill = $("vd-seek-fill"), th = $("vd-seek-th"), tip = $("vd-seek-tip"), mk = $("vd-seek-mk"), ticks = $("vd-seek-ticks"), drag = false, wasPlay = false, tickKey = "";
		if (!bar) return;
		function dur() { return Math.max(0, V.duration(VE.P)); }
		function tAt(x) { var r = bar.getBoundingClientRect(); return Math.max(0, Math.min(1, (x - r.left) / Math.max(1, r.width))) * dur(); }
		function pct(t) { var d = dur(); return d > 0 ? Math.max(0, Math.min(100, t / d * 100)) : 0; }
		function show() {
			var p = pct(VE.t) + "%"; fill.style.width = p; th.style.left = p;
			bar.setAttribute("aria-valuemax", String(Math.round(dur() * 100) / 100)); bar.setAttribute("aria-valuenow", String(Math.round(VE.t * 100) / 100)); bar.setAttribute("aria-valuetext", V.tc(VE.t, VE.P.fps));
		}
		var prb = $("vd-seek-pr"); VE.on("range", marks);
		function marks() {
			var m = VE.P.marks || {}, pr = P.range; prb.style.display = pr ? "block" : "none"; if (pr) { prb.style.left = pct(pr.a) + "%"; prb.style.width = (pct(pr.b) - pct(pr.a)) + "%"; }
			if (m.in != null && m.out != null && m.out > m.in) { mk.style.display = "block"; mk.style.left = pct(m.in) + "%"; mk.style.width = (pct(m.out) - pct(m.in)) + "%"; } else mk.style.display = "none";
			// thin ticks at clip edges, so you can see where the cuts are
			var d = dur(), ts = {}; VE.P.clips.forEach(function (c) { var a = c.start, b = c.start + V.dur(c); if (a > 0.01 && a < d - 0.01) ts[a.toFixed(3)] = 1; if (b > 0.01 && b < d - 0.01) ts[b.toFixed(3)] = 1; });
			var keys = Object.keys(ts).slice(0, 400), key = d.toFixed(3) + "|" + keys.join(",");
			if (key !== tickKey) { tickKey = key; ticks.innerHTML = keys.map(function (k) { return '<i style="left:' + pct(+k) + '%"></i>'; }).join(""); }
		}
		function tipAt(x) { var r = bar.getBoundingClientRect(), t = tAt(x); tip.hidden = false; tip.textContent = V.tc(t, VE.P.fps); tip.style.left = Math.max(30, Math.min(r.width - 30, x - r.left)) + "px"; }
		bar.addEventListener("pointerdown", function (e) {
			if (e.button !== 0 || !dur()) return; e.preventDefault(); bar.focus({ preventScroll: true });
			drag = true; wasPlay = P.playing && !P.rev; if (P.playing) P.pause(); bar.classList.add("is-drag");
			try { bar.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
			P.seek(tAt(e.clientX)); tipAt(e.clientX);
		});
		bar.addEventListener("pointermove", function (e) { if (!dur()) return; tipAt(e.clientX); if (drag) P.seek(tAt(e.clientX)); });
		function end(e) { if (!drag) return; drag = false; bar.classList.remove("is-drag"); VE.tl.reveal(VE.t); if (wasPlay) P.play(P.rate, P.free); if (e.pointerType !== "mouse") tip.hidden = true; }
		bar.addEventListener("pointerup", end); bar.addEventListener("pointercancel", end);
		bar.addEventListener("pointerleave", function () { if (!drag) tip.hidden = true; });
		bar.addEventListener("keydown", function (e) {
			var f = 1 / VE.P.fps, st = e.shiftKey ? 1 : f, t = null;
			if (e.key === "ArrowLeft" || e.key === "ArrowDown") t = VE.t - st; else if (e.key === "ArrowRight" || e.key === "ArrowUp") t = VE.t + st;
			else if (e.key === "PageUp") t = VE.t - 10; else if (e.key === "PageDown") t = VE.t + 10; else if (e.key === "Home") t = 0; else if (e.key === "End") t = dur();
			if (t == null) return; e.preventDefault(); e.stopPropagation(); if (P.playing) P.pause(); P.seek(t); VE.tl.reveal(VE.t);
		});
		VE.on("time", show); VE.on("change", function () { show(); marks(); }); show(); marks();
	})();
	VE.on("play", function () { $("vd-play").innerHTML = '<svg class="vd-ti" viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="2.5" width="3.2" height="11" rx="0.6"/><rect x="9.3" y="2.5" width="3.2" height="11" rx="0.6"/></svg>'; $("vd-play").setAttribute("aria-label", "Pause"); });
	VE.on("pause", function () { $("vd-play").innerHTML = '<svg class="vd-ti" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11L13.5 8z"/></svg>'; $("vd-play").setAttribute("aria-label", "Play"); timeText(); });
	$("vd-fs").onclick = function () { var w = $("vd-stagewrap"); if (document.fullscreenElement) document.exitFullscreen(); else if (w.requestFullscreen) w.requestFullscreen().catch(function () { toast("Full screen is not allowed here."); }); };
	/* frame snapshots: PNG / JPEG / WebP + quality, remembered in UI.snapFmt / UI.snapQ */
	var SNAP = { png: ["image/png", "PNG", "png"], jpg: ["image/jpeg", "JPEG", "jpg"], webp: ["image/webp", "WebP", "webp"] };
	function snapFmt() { return SNAP[UI.snapFmt] ? UI.snapFmt : "png"; }
	function snapQ() { var q = +UI.snapQ; return q >= 50 && q <= 100 ? q : 90; }
	function snapShow() {
		var f = snapFmt(), n = SNAP[f][1];
		$("vd-snaplbl").textContent = f === "jpg" ? "JPG" : n; $("vd-snap").title = "Save this frame as a " + n + " picture (change the type with the arrow next to it)";
		if ($("vd-snapmi")) $("vd-snapmi").textContent = "Save this frame as " + n;
		document.querySelectorAll('input[name="vd-snapfmt"]').forEach(function (r) { r.checked = r.value === f; });
		$("vd-snapq").value = snapQ(); $("vd-snapqv").textContent = snapQ(); $("vd-snapqrow").hidden = f === "png";
		$("vd-snapnote").textContent = f === "png" ? "Every pixel kept exactly. Good for text on screen, but big." : f === "jpg" ? "Opens everywhere. 90 looks the same as PNG for video frames." : "Smaller than JPEG at the same look. Older apps may not open it.";
	}
	function snapshot() {
		var f = snapFmt(), s = SNAP[f];
		VE.snapshot(s[0], snapQ() / 100).then(function (b) {
			if (!b) throw new Error("this browser cannot make " + s[1] + " pictures");
			download(b, (VE.P.name || "frame").replace(/[\\/:*?"<>|]+/g, "-") + " " + V.tc(VE.t, VE.P.fps).replace(/[:;]/g, "-") + "." + (b.type === s[0] ? s[2] : "png"));
		}).catch(function (e) { toast("Could not save the frame: " + e.message); });
	}
	$("vd-snap").onclick = snapshot;
	(function () {
		var pop = $("vd-snappop"), dd = $("vd-snapdd");
		function close() { pop.hidden = true; dd.setAttribute("aria-expanded", "false"); }
		dd.onclick = function (e) { e.stopPropagation(); pop.hidden = !pop.hidden; dd.setAttribute("aria-expanded", String(!pop.hidden)); };
		pop.addEventListener("click", function (e) { e.stopPropagation(); });
		document.addEventListener("click", function () { if (!pop.hidden) close(); });
		pop.addEventListener("keydown", function (e) { if (e.key === "Escape") { close(); dd.focus(); e.stopPropagation(); } });
		document.querySelectorAll('input[name="vd-snapfmt"]').forEach(function (r) { r.onchange = function () { UI.snapFmt = this.value; saveUI(); snapShow(); }; });
		$("vd-snapq").oninput = function () { UI.snapQ = +this.value; $("vd-snapqv").textContent = this.value; };
		$("vd-snapq").onchange = function () { UI.snapQ = +this.value; saveUI(); };
		snapShow();
	})();

	/* ---------- fill window ---------- */
	function setWin(on) { UI.win = on; saveUI(); app.classList.toggle("vd-winmode", on); document.documentElement.classList.toggle("vd-noscroll", on); $("vd-win").setAttribute("aria-pressed", on); $("vd-win").innerHTML = on ? "&#10006; Leave window" : "&#10530; Fill window"; setTimeout(function () { P.fit(); VE.tl.render(); }, 30); }
	$("vd-win").onclick = function () { setWin(!UI.win); };
	if (UI.win) setWin(true);
	// Keys list: the top-bar button, the playback bar's button (shown in Fill window, where the top bar is hidden) or the ? key
	VE.toggleKeys = function (show) {
		var k = $("vd-keys"); if (show == null) show = k.hidden; k.hidden = !show;
		["vd-help", "vd-help2"].forEach(function (id) { var b = $(id); if (b) b.setAttribute("aria-expanded", String(show)); });
	};
	$("vd-help").onclick = function () { VE.toggleKeys(); };
	$("vd-help2").onclick = function () { VE.toggleKeys(); };
	$("vd-keysx").onclick = function () { VE.toggleKeys(false); };

	/* ---------- file menu ---------- */
	var fm = $("vd-filemenu");
	$("vd-filebtn").onclick = function (e) { e.stopPropagation(); fm.hidden = !fm.hidden; this.setAttribute("aria-expanded", !fm.hidden); };
	document.addEventListener("click", function (e) { if (!fm.hidden && !e.target.closest(".vd-menu")) { fm.hidden = true; $("vd-filebtn").setAttribute("aria-expanded", "false"); } });
	fm.addEventListener("click", function (e) {
		var b = e.target.closest("[data-act]"); if (!b) return; fm.hidden = true; var a = b.getAttribute("data-act");
		if (a === "import") $("vd-file").click(); else if (a === "title") VE.addTitle(); else if (a === "saveproj") saveProject(); else if (a === "saveprojas") saveProject(true); else if (a === "openproj") pickProject();
		else if (a === "new") { if (window.confirm("Start a new, empty project? The current one and its media are removed from this browser (save a project file first if you want it).")) guardOnly(null, "Starting a new project", function () { P.pause(); VE.clearAll().then(function () { if (mdir.h) VE.idbPut("kv", "mediadir", mdir.h).catch(function () { }); }); linkProject(null); cloudUnlink(); }); }
		else if (a === "snapshot") snapshot(); else if (a === "export") openExport(); else if (a === "narrate") openNarrate();
	});

	/* ---------- Edit menu: every common edit in one place, with the shortcut and what Undo / Redo would do ---------- */
	var em = $("vd-editmenu"), mac = /Mac|iP/.test(navigator.platform || ""), MK = mac ? "⌘" : "Ctrl+";
	function editItems() {
		var sel = VE.selected(), has = sel.length > 0, cb = (function () { try { return !!readClipAny(); } catch (e) { return false; } })(), c0 = sel[0], tr0 = c0 && V.track(VE.P, c0.track), ac = animClip(), ab = readAnim();
		var ul = VE.hist.undoLabel(), rl = VE.hist.redoLabel(), inClip = VE.P.clips.some(function (c) { return VE.t > c.start && VE.t < V.end(c); });
		return [
			["undo", "Undo" + (ul ? " " + ul.toLowerCase() : ""), MK + "Z", !VE.hist.canUndo()], ["redo", "Redo" + (rl ? " " + rl.toLowerCase() : ""), MK + (mac ? "⇧Z" : "Y"), !VE.hist.canRedo()], "-",
			["cut", ac ? "Cut the animation" : "Cut", MK + "X", !has], ["copy", ac ? "Copy the animation" : "Copy", MK + "C", !has], ["paste", ab && (!cb || (ab.at || 0) > (readClip().at || 0)) ? "Paste the animation" : "Paste at the playhead", MK + "V", !cb && !ab], ["dup", "Duplicate", MK + "D", !has], "-",
			["ancopy", "Copy all animations of the clip", "", !sel.some(function (c) { return c.anims && c.anims.length; })], ["anhead", "Paste animations at the playhead", "", !ab], ["ansame", "Paste animations at the same times", "", !ab || !has], "-",
			["del", "Delete", "Del", !has], ["ripple", "Ripple delete (close the gap)", "Shift+Del", !has], ["split", "Split at the playhead", keyOf("split"), !inClip], ["splitall", "Split all layers at the playhead", keyOf("splitAll"), !inClip], ["cutrange", "Cut out the marked part (I to O)", "", !marksOk()], "-",
			["all", "Select all", MK + "A", !VE.P.clips.length], ["track", "Select everything on " + (tr0 ? tr0.name : "this layer"), "", !tr0], ["after", "Select everything after the playhead", "", !VE.P.clips.length], ["none", "Select nothing", "Esc", !has], "-",
			["up", "Move up a layer", "Alt+↑", !has], ["down", "Move down a layer", "Alt+↓", !has], ["addlayer", "Add a layer", "", false], ["noempty", "Delete empty layers", "", !V.emptyTracks(VE.P).length], ["sep", c0 && VE.canCombine(sel.length > 1 ? sel : [c0]) ? "Combine video and sound into one clip" : "Separate video and audio", MK + "⇧A", !(c0 && (VE.canCombine(sel.length > 1 ? sel : [c0]) || (c0.type === "video" && VE.hasSound(c0))))], ["link", "Link video and sound", "", !V.linkCandidate(VE.P, sel.length > 1 ? sel : [c0])], "-",
			["narrate", "Narration (type or record)…", "N", false], ["title", "Add a title", "T", false], ["markin", "Mark in here", "I", false], ["markout", "Mark out here", "O", false], ["playonly", P.range ? "Play everything again" : "Play only a part", "Q", false], ["secadd", "Start a section here", "M", false], ["secedit", "Name or delete sections…", "", !V.sectionList(VE.P, VE.media).length], ["goto", "Go to a time…", MK + "G", false],
		];
	}
	function renderEdit() {
		em.innerHTML = editItems().map(function (q) { return q === "-" ? "<hr>" : '<button type="button" role="menuitem" data-ea="' + q[0] + '"' + (q[3] ? " disabled" : "") + ">" + esc(q[1]) + (q[2] ? " <kbd>" + esc(q[2]) + "</kbd>" : "") + "</button>"; }).join("");
	}
	$("vd-editbtn").onclick = function (e) { e.stopPropagation(); fm.hidden = true; if (em.hidden) renderEdit(); em.hidden = !em.hidden; this.setAttribute("aria-expanded", !em.hidden); var f = em.querySelector("button:not([disabled])"); if (!em.hidden && f) f.focus({ preventScroll: true }); };
	document.addEventListener("click", function (e) { if (!em.hidden && !e.target.closest(".vd-menu")) { em.hidden = true; $("vd-editbtn").setAttribute("aria-expanded", "false"); } });
	em.addEventListener("keydown", function (e) { var bs = [].slice.call(em.querySelectorAll("button:not([disabled])")), i = bs.indexOf(document.activeElement); if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); (bs[(i + (e.key === "ArrowDown" ? 1 : bs.length - 1)) % bs.length] || bs[0]).focus(); } else if (e.key === "Escape") { e.stopPropagation(); em.hidden = true; $("vd-editbtn").focus(); } });
	em.addEventListener("click", function (e) {
		var b = e.target.closest("[data-ea]"); if (!b || b.disabled) return; em.hidden = true; $("vd-editbtn").setAttribute("aria-expanded", "false");
		var a = b.getAttribute("data-ea"), sel = VE.selected(), c0 = sel[0];
		({
			undo: VE.undo, redo: VE.redo, cut: VE.cutAny, copy: VE.copyAny, paste: VE.pasteAny, dup: VE.duplicate, ancopy: VE.copyAllAnims, anhead: function () { VE.pasteAnim("head"); }, ansame: function () { VE.pasteAnim("same"); },
			del: function () { VE.del(false); }, ripple: function () { VE.del(true); }, split: VE.split, splitall: VE.splitAll, cutrange: function () { $("vd-cutrange").click(); },
			all: function () { VE.sel = VE.P.clips.map(function (c) { return c.id; }); VE.emit("select"); },
			track: function () { VE.sel = V.onTrack(VE.P, c0.track).map(function (c) { return c.id; }); VE.emit("select"); },
			after: function () { VE.sel = VE.P.clips.filter(function (c) { return V.end(c) > VE.t + 1e-6; }).map(function (c) { return c.id; }); VE.emit("select"); },
			none: function () { VE.sel = []; VE.emit("select"); },
			up: function () { VE.moveRow(-1); }, down: function () { VE.moveRow(1); }, addlayer: function () { VE.addTrack("v", c0 ? V.track(VE.P, c0.track) : null, "above"); VE.commit("Add layer"); }, noempty: VE.deleteEmptyTracks,
			link: function () { VE.linkBack(V.linkCandidate(VE.P, sel.length > 1 ? sel : [c0])); },
			sep: function () { var cs = sel.length > 1 ? sel : [c0]; if (VE.canCombine(cs)) VE.combine(cs); else VE.separate(sel); },
			narrate: function () { openNarrate(); }, title: function () { VE.addTitle(); }, markin: function () { mark("in"); }, markout: function () { mark("out"); }, playonly: function () { VE.playOnly(); }, secadd: VE.addSectionHere, secedit: VE.editSections, goto: function () { tin.focus(); },
		})[a]();
	});
	/* ---------- project file: like the Photo Editor, a project opened from or saved to a file stays linked to it, so Ctrl+S writes
	   that same file again (no new name each time). Needs the File System Access API (Chrome, Edge, Opera on a computer; Brave behind
	   brave://flags/#file-system-access-api); elsewhere every save is a download. The link survives a reload (handle in IndexedDB). */
	var proj = { h: null, name: "", lm: 0, savedRev: -1 }, FSA = !!window.showSaveFilePicker, rev = 0;
	VE.on("change", function (label) { rev++; if (label === "restore") { proj.savedRev = rev; cloudRev = rev; proj.restored = true; } projState(); if (cloud) cloud.changed(vdoc); projAuto(); renderSync(); });
	/* AutoSave to the linked project file (2026-12-15, like /excel): the AutoSave switch next to ☁ Cloud (cloud-files.js, one setting with
	   the cloud link) writes the .mesvideo 3 s after changes stop; never during a drag, a dialog or an export; a file changed somewhere
	   else is never overwritten by itself (Ctrl+S asks Keep mine / Open theirs) */
	var paT = 0;
	function projAuto(ms) {
		clearTimeout(paT);
		if (!proj.h || !cloud || !cloud.auto() || cloud.linked(vdoc) || proj.conflict || proj.needPerm) return;
		paT = setTimeout(function () {
			if (!proj.h || proj.savedRev === rev) return;
			if (cloud.busy() || exporting) { projAuto(2000); return; }
			saveProject(false, true);
		}, ms || 3000);
	}   // the autosave coming back is not a new change
	function projData() { return { format: "mes-video", v: 1, saved: new Date().toISOString(), project: VE.root, media: VE.bin.map(function (m) { return { id: m.id, name: m.name, origName: m.origName || "", size: m.size, kind: m.kind, dur: m.dur, ref: m.ref || undefined, only: !!m.only || undefined, cur: m.cur || undefined, pz: m.pz || undefined, sc: (m.scOv ? m.sc0 : m.sc) || undefined, s1: (m.scOv ? m.s10 : m.s1) || undefined }; }) }; }
	function projBlob() { return new Blob([JSON.stringify(projData(), null, 1)], { type: "application/json" }); }
	function projFileName() { return (VE.P.name || "video").replace(/[\\/:*?"<>|]+/g, "-").replace(/(\.mesvideo)+$/i, "") + ".mesvideo"; }
	function linkProject(h, lm) {
		proj.h = h || null; proj.name = h ? h.name : ""; proj.lm = lm || 0; proj.savedRev = h ? rev : -1; proj.at = h ? Date.now() : 0; proj.conflict = proj.needPerm = false;
		if (h) cloudUnlink();   // one place to save to at a time
		(h ? VE.idbPut("kv", "projfile", { h: h, lm: proj.lm }) : VE.idbDel("kv", "projfile")).catch(function () { /* the link just won't survive a reload */ });
		projState();
	}
	VE.idbGet("kv", "projfile").then(function (v) { if (v && v.h && v.h.kind === "file") { proj.h = v.h; proj.name = v.h.name; proj.lm = v.lm || 0; proj.savedRev = rev; projState(); } }).catch(function () { });
	function projState() {
		var b = fm.querySelector('[data-act="saveproj"]'), st = $("vd-projst");
		if ((proj.h || (cloud && cloud.linked(vdoc))) && $("vd-saved")) $("vd-saved").textContent = "";
		if (cloud && cloud.linked(vdoc)) { var cl = cloud.link(vdoc); if (b) b.innerHTML = "Save to " + esc(cl.name) + " (" + esc(cl.p === "file" ? "file" : (cloud.providers[cl.p] || {}).name || cl.p) + ") <kbd>Ctrl+S</kbd>"; if (st) st.hidden = true; return; }
		if (b) b.innerHTML = (proj.h ? "Save to " + esc(proj.name) : "Save project file (.mesvideo)") + " <kbd>Ctrl+S</kbd>";
		if (cloud) cloud.refresh();   // the AutoSave switch follows the linked file
		if (st) {
			var dirty = proj.h && proj.savedRev !== rev, auto = !!(cloud && cloud.auto()), H = window.MESCloud && window.MESCloud.H;
			st.hidden = !proj.h;
			st.textContent = !proj.h ? "" : proj.conflict ? "⚠ " + proj.name + " changed elsewhere: Ctrl+S" : proj.needPerm ? "⚠ Ctrl+S to allow saving to " + proj.name : dirty ? "● Unsaved · " + proj.name : "✓ Saved · " + (proj.at && H ? H.ago(proj.at) : proj.name);
			st.title = proj.h ? (dirty ? "Changes not saved to " + proj.name + " yet (" + (auto ? "AutoSave writes them in a few seconds; " : "") + "Ctrl+S saves them)" : "Saved to " + proj.name + (auto ? ". AutoSave is on: changes are written there by themselves." : ": Ctrl+S saves to it")) : "";
			st.classList.toggle("is-dirty", !!dirty || !!proj.conflict);
		}
	}
	async function permOk(h) {
		try { var o = { mode: "readwrite" }; if (await h.queryPermission(o) === "granted") return true; return await h.requestPermission(o) === "granted"; } catch (e) { return false; }
	}
	async function writeTo(h) { var w = await h.createWritable(); await w.write(projBlob()); await w.close(); var f = await h.getFile(); return f.lastModified; }
	var dlNoted = false;
	async function saveProject(asNew, quiet) {
		if (!asNew && cloud && cloud.linked(vdoc)) { cloud.save(vdoc); return true; }
		if (!FSA) {
			download(projBlob(), projFileName());
			toast(dlNoted ? "Project file downloaded." : "Project file downloaded. This browser can't write back into a file, so each save is a new download" + (navigator.brave ? " (Brave can: turn on brave://flags/#file-system-access-api)" : "") + ". It holds the edit, not the media: keep the video files.", 9000);
			dlNoted = true; proj.savedRev = rev; return true;
		}
		var h = asNew ? null : proj.h;
		if (h) {
			if (quiet) { var pm = "denied"; try { pm = await h.queryPermission({ mode: "readwrite" }); } catch (e) { /* ignore */ } if (pm !== "granted") { proj.needPerm = true; projState(); return false; } }
			else if (!(await permOk(h))) { toast("The browser did not allow writing to " + proj.name + ". Use File → Save project as… to pick a file."); return false; }
			proj.needPerm = false;
			try {
				var cur = await h.getFile();
				if (proj.lm && cur.lastModified > proj.lm + 1000) {   // changed somewhere else (another computer through OneDrive / Dropbox, another tab)
					if (quiet) { proj.conflict = true; projState(); return false; }
					var pick = await askConflict(cur); if (pick === "cancel") return false;
					if (pick === "theirs") { openProject(cur, h); return false; }
				}
				var r0 = rev, lm = await writeTo(h); proj.lm = lm; proj.savedRev = r0; proj.at = Date.now(); proj.conflict = false; VE.idbPut("kv", "projfile", { h: h, lm: lm }).catch(function () { }); projState();
				if (!quiet) toast("Saved to " + proj.name + "." + mediaWarnText()); else if (proj.savedRev !== rev) projAuto();
				return true;
			} catch (e) { if (quiet) { projState(); return false; } if (e && e.name === "NotFoundError") { toast(proj.name + " is gone (moved or deleted): choose where to save it."); return saveProject(true); } toast("Could not save: " + (e && e.message || e)); return false; }
		}
		try { h = await window.showSaveFilePicker({ suggestedName: proj.name || projFileName(), types: [{ description: "MES Video Editor project", accept: { "application/json": [".mesvideo"] } }] }); }
		catch (e) { return false; }   // cancelled
		try { var lm2 = await writeTo(h); linkProject(h, lm2); toast("Saved to " + h.name + ". From now on Ctrl+S saves to this file. It holds the edit, not the media: keep the video files" + (mdir.h ? "." + mediaWarnText() : " (Media → Link my media folder keeps track of them)."), 9000); return true; }
		catch (e) { toast("Could not save: " + (e && e.message || e)); return false; }
	}
	function askConflict(f) {
		return new Promise(function (res) {
			dialog("<h3>" + esc(proj.name) + " was changed somewhere else</h3><p class=\"vd-dtxt\">The file was saved at " + esc(new Date(f.lastModified).toLocaleString()) + ", after you last opened or saved it here (another computer through OneDrive / Dropbox, or another tab).</p>" +
				"<div class=\"vd-dlgact\"><button type=\"button\" class=\"vd-btn vd-primary\" id=\"vd-cf-mine\">Keep mine (overwrite it)</button> <button type=\"button\" class=\"vd-btn\" id=\"vd-cf-theirs\">Open theirs</button> <button type=\"button\" class=\"vd-btn\" id=\"vd-cf-no\">Cancel</button></div>");
			$("vd-cf-mine").onclick = function () { closeDialog(); res("mine"); };
			$("vd-cf-theirs").onclick = function () { closeDialog(); res("theirs"); };
			$("vd-cf-no").onclick = function () { closeDialog(); res("cancel"); };
		});
	}
	async function pickProject() {
		if (!window.showOpenFilePicker) return $("vd-projfile").click();
		var hs; try { hs = await window.showOpenFilePicker({ types: [{ description: "MES Video Editor project", accept: { "application/json": [".mesvideo"] } }] }); } catch (e) { return; }
		var f = await hs[0].getFile(); askOpenProject(f, hs[0]);
	}
	$("vd-projfile").onchange = function () { var f = this.files[0]; this.value = ""; if (f) askOpenProject(f); };
	function isProjectFile(f) { return /\.mesvideo$/i.test(f.name || ""); }
	// another project is open (clips or media in it): say so before replacing it
	// the text is read before the question: a File snapshot goes stale if the file changes meanwhile (OneDrive / Dropbox touching it),
	// and the browser then refuses to read it ("could not be read") after the person clicks Open without saving
	async function readProjectFile(f, h) {
		try { return { txt: await f.text(), f: f }; }
		catch (e) {
			var hh = h && typeof h.then === "function" ? await h.catch(function () { return null; }) : h;
			if (hh && hh.getFile) { var f2 = await hh.getFile(); return { txt: await f2.text(), f: f2 }; }
			throw e;
		}
	}
	async function askOpenProject(f0, h) {
		var rd; try { rd = await readProjectFile(f0, h); } catch (e) { toast("Could not read " + (f0.name || "the project file") + ": " + (e && e.message || e) + " Try opening it again.", 9000); return; }
		var f = rd.f, txt = rd.txt;
		function go() { return guardOnly(null, "Opening " + f.name, function () { openProjectText(txt, f.name, h, f.lastModified, false); }); }
		var n = VE.P.clips.length, nm = VE.bin.length;
		if (!n && !nm) return go();
		dialog("<h3>Open " + esc(f.name) + "?</h3><p class=\"vd-dtxt\">A project is already open: <b>" + esc(VE.P.name || "Untitled video") + "</b> (" + n + " clip" + (n === 1 ? "" : "s") + ", " + nm + " media file" + (nm === 1 ? "" : "s") + "). Opening the new one replaces it in this browser. Its media files stay in the library only if the new project uses them.</p>" +
			"<p class=\"vd-dtxt\">Save a project file of the current one first if you want to come back to it.</p>" +
			"<div class=\"vd-dlgact\"><button type=\"button\" class=\"vd-btn vd-primary\" id=\"vd-op-save\">Save current, then open</button> <button type=\"button\" class=\"vd-btn\" id=\"vd-op-go\">Open without saving</button> <button type=\"button\" class=\"vd-btn\" id=\"vd-op-no\">Cancel</button></div>");
		$("vd-op-save").onclick = async function () { closeDialog(); if (await saveProject()) go(); };
		$("vd-op-go").onclick = function () { closeDialog(); go(); };
		$("vd-op-no").onclick = closeDialog;
	}
	function openProject(f, h) { return f.text().then(function (txt) { return openProjectText(txt, f.name, h, f.lastModified, false); }); }
	// opens a project's text; h = the local file it came from (linked for Ctrl+S), cloud = it came through the ☁ Cloud button
	function openProjectText(txt, name, h, lm, cloud) {
		toast("Opening " + (name || "the project") + "…", 60000);
		return Promise.resolve().then(async function () {
			var d = JSON.parse(txt); if (!d || d.format !== "mes-video") throw new Error("This is not a MES Video Editor project file.");
			P.pause(); var p = V.normalize(d.project), keep = {};
			VE.bin.forEach(function (m) { keep[m.id] = m; });
			var bin = [];
			for (var j = 0; j < (d.media || []).length; j++) {
				var x = d.media[j]; if (keep[x.id]) { bin.push(keep[x.id]); continue; }
				var st = await VE.mediaStored(x.id, x.ref), blob = st && st.file;
				var m = Object.assign({}, x, { state: blob ? "working" : "missing", status: blob ? "Opening..." : "Missing: add " + (x.origName || x.name) + " to relink it." });
				m.ref = st && st.ref || null; if (blob) m.file = blob instanceof File ? blob : new File([blob], x.name);
				m.cur = V.cursorClean(x.cur); m.pz = V.cleanPauses(x.pz); m.sc = V.cleanSections(x.sc); m.s1 = String(x.s1 || "").slice(0, 80);
				bin.push(m);
			}
			VE.bin = bin; VE.leaveGroup(0); VE.root = p; VE.sel = []; VE.hist = new V.History(200); VE.hist.push(JSON.stringify(p));
			VE.bin.forEach(function (m) { if (m.state === "working" && m.file && !m.url) VE.prepare(m, false); });
			VE.emit("bin"); VE.commit("Open project");
			var hh = h && typeof h.then === "function" ? await h.catch(function () { return null; }) : h;   // a dropped file's handle arrives as a promise
			if (hh && hh.kind === "file") linkProject(hh, lm); else linkProject(null);
			if (!cloud) cloudUnlink();
			if (mdir.h && VE.bin.some(function (m) { return m.state === "missing"; })) toast("Project opened. Looking for its media files in " + mdir.h.name + "… (a big folder can take a while)", 120000);
			var got = await relinkFromFolder(false);
			var miss = VE.bin.filter(function (m) { return m.state === "missing"; }).length;
			toast((got ? "Found " + got + " media file" + (got > 1 ? "s" : "") + " in your media folder. " : "") + (miss ? miss + " media file" + (miss > 1 ? "s are" : " is") + " missing: " + (mdir.h ? "they are not in " + mdir.h.name + ". " : "") + "drop them in (same names) to relink" + (mdir.h ? "." : ", or link the folder they are in (Media → Link my media folder).") : "Project opened."), 9000);
			return true;
		}).catch(function (e) { toast("Could not open it: " + e.message); return false; });
	}
	/* ---------- media folder: the videos stay in a folder that OneDrive / Dropbox / Google Drive / iCloud syncs (their desktop app
	   uploads them, which is far better at multi-GB files than a web page). The editor remembers that folder (handle in IndexedDB),
	   checks which media files are in it, relinks missing ones from it by name when a project opens, and warns about media that is
	   only in this browser (with a button that copies them into the folder). Nothing is uploaded by mes.fm. */
	var mdir = { h: null, idx: null, perm: "", busy: false, err: "" }, FSD = !!window.showDirectoryPicker;
	async function scanDir(h) {
		var out = [], n = 0;
		async function walk(d, path, depth) {
			for await (var e of d.values()) {
				if (++n > 40000) return;
				if (e.kind === "file") { if (V.MEDIA_EXT.test(e.name)) { var f = await e.getFile(); out.push({ name: e.name, size: f.size, path: path + e.name, h: e }); } }
				else if (depth < 5 && !/^\.|^(node_modules|\$RECYCLE\.BIN)$/i.test(e.name)) await walk(e, path + e.name + "/", depth + 1);
			}
		}
		await walk(h, "", 0); return V.folderIndex(out);
	}
	async function folderPerm(ask, write) {
		if (!mdir.h) return false;
		var o = { mode: write ? "readwrite" : "read" };
		try { var st = await mdir.h.queryPermission(o); if (st !== "granted" && ask) st = await mdir.h.requestPermission(o); mdir.perm = st; return st === "granted"; } catch (e) { mdir.perm = "denied"; return false; }
	}
	async function rescan(ask) {
		if (!mdir.h || mdir.busy) return false;
		if (!(await folderPerm(ask))) { renderSync(); return false; }
		mdir.busy = true; mdir.err = ""; renderSync();
		try { mdir.idx = await scanDir(mdir.h); } catch (e) { mdir.err = e && e.name === "NotFoundError" ? mdir.h.name + " is gone (moved or deleted)." : String(e && e.message || e); mdir.idx = null; }
		mdir.busy = false; renderSync(); renderBin(); return !!mdir.idx;
	}
	// missing media that is in the folder: open it from there
	async function relinkFromFolder(ask) {
		if (!mdir.h) return 0;
		if (!mdir.idx && !(await rescan(ask))) return 0;
		var n = 0;
		for (var i = 0; i < VE.bin.length; i++) {
			var m = VE.bin[i], pl = V.mediaPlace(m, mdir.idx); if (pl.s !== "found") continue;
			try { var f = await pl.e.h.getFile(); if (VE.relink(f)) n++; } catch (e) { /* skip */ }
		}
		if (n) renderBin();
		return n;
	}
	async function linkFolder() {
		if (!FSD) return toast("This browser can't link a folder" + (navigator.brave ? " (Brave can: turn on brave://flags/#file-system-access-api)" : ": use Chrome, Edge or Opera on a computer") + ". You can still drop the files in to relink them.", 9000);
		var h; try { h = await window.showDirectoryPicker({ id: "mes-video-media", mode: "read" }); } catch (e) { return; }
		mdir.h = h; mdir.idx = null; mdir.perm = "granted"; if (pastePref() === "browser") setPastePref("");
		VE.idbPut("kv", "mediadir", h).catch(function () { });
		await rescan(false);
		var got = await relinkFromFolder(false);
		var sm = V.mediaSyncSummary(VE.bin, mdir.idx);
		toast("Linked " + h.name + (mdir.idx ? " (" + mdir.idx.n + " media files)" : "") + "." + (got ? " Relinked " + got + " missing file" + (got > 1 ? "s" : "") + "." : "") + (sm.out.length ? " " + sm.out.length + " of your media file" + (sm.out.length > 1 ? "s are" : " is") + " not in it yet." : ""), 8000);
	}
	function unlinkFolder() { mdir.h = null; mdir.idx = null; mdir.perm = ""; VE.idbDel("kv", "mediadir").catch(function () { }); renderSync(); renderBin(); }
	// copy media that is only in this browser into the folder, so the other computer gets it through the sync app
	async function copyIntoFolder() {
		var sm = V.mediaSyncSummary(VE.bin, mdir.idx), list = sm.out.filter(function (m) { return m.file && m.state !== "missing"; });
		if (!list.length) return toast("Nothing to copy: every media file here is in the folder (or missing).");
		if (!(await folderPerm(true, true))) return toast("The browser did not allow writing into " + mdir.h.name + ".");
		mdir.busy = true; renderSync(); var done = 0;
		for (var i = 0; i < list.length; i++) {
			var m = list[i]; $("vd-sync-st") && ($("vd-sync-st").textContent = "Copying " + m.name + " (" + (i + 1) + " of " + list.length + ")…");
			try {
				var nm = m.name; try { await mdir.h.getFileHandle(nm); nm = nm.replace(/(\.[^.]+)?$/, " (from MES)$1"); } catch (e) { /* free name */ }
				var fh = await mdir.h.getFileHandle(nm, { create: true }), w = await fh.createWritable(); await w.write(m.file); await w.close();
				if (nm !== m.name) m.name = nm; m.only = false; VE.save();
				done++;
			} catch (e) { toast("Could not copy " + m.name + ": " + (e && e.message || e)); break; }
		}
		mdir.busy = false; await rescan(false);
		toast("Copied " + done + " file" + (done === 1 ? "" : "s") + " into " + mdir.h.name + ". Your sync app uploads " + (done === 1 ? "it" : "them") + " from there.", 8000);
	}
	function mediaWarnText() {
		if (!mdir.h || !mdir.idx) return "";
		var sm = V.mediaSyncSummary(VE.bin, mdir.idx), k = sm.out.length + sm.differs.length;
		return k ? " ⚠ " + k + " media file" + (k > 1 ? "s are" : " is") + " not in " + mdir.h.name + ", so another computer won't find " + (k > 1 ? "them" : "it") + " (Media panel: Copy into the folder)." : "";
	}
	function syncBadge(m) {
		if (!mdir.idx) return "";
		var pl = V.mediaPlace(m, mdir.idx);
		if (pl.s === "in") return '<span class="vd-msync is-in" title="In your media folder: ' + esc(pl.e.path) + '">✓ in folder</span>';
		if (pl.s === "differs") return '<span class="vd-msync is-warn" title="The folder has a file called ' + esc(pl.e.path) + ' but of another size: not the same file">⚠ different file in folder</span>';
		if (pl.s === "out") return '<span class="vd-msync is-warn" title="Only in this browser: another computer can\'t find it. Use Copy into the folder.">⚠ not in folder</span>';
		return "";
	}
	function renderSync() {
		var el = $("vd-sync"); if (!el || !mdir) return;
		var h;
		if (!mdir.h) {
			var k = VE.bin.filter(function (m) { return m.kind !== "text"; }).length;
			h = '<button type="button" class="vd-btn vd-sm" data-sy="link" title="Choose the folder your videos are in, ideally inside OneDrive / Dropbox / Google Drive / iCloud">&#128193; Link my media folder</button>' + (k ? '<span class="vd-sync-t">Keep your videos in a synced folder so the project opens on any computer.</span>' : "");
		} else {
			var sm = mdir.idx ? V.mediaSyncSummary(VE.bin, mdir.idx) : null, warn = sm ? sm.out.length + sm.differs.length : 0;
			h = '<span class="vd-sync-f" title="Your media folder">&#128193; ' + esc(mdir.h.name) + "</span>";
			if (mdir.busy) h += '<span class="vd-sync-t" id="vd-sync-st">Looking through the folder…</span>';
			else if (mdir.err) h += '<span class="vd-sync-t vd-bad">' + esc(mdir.err) + "</span>";
			else if (!mdir.idx) h += '<button type="button" class="vd-btn vd-sm" data-sy="allow">Allow access</button><span class="vd-sync-t">The browser asks again after a restart.</span>';
			else {
				h += '<span class="vd-sync-t' + (warn ? " is-warn" : "") + '">' + (sm.total ? sm.in + " of " + sm.total + " media files in the folder" : mdir.idx.n + " media files in the folder") + (warn ? " · ⚠ " + warn + " only in this browser" : sm.total ? " ✓" : "") + (sm.found.length ? " · " + sm.found.length + " can be relinked" : "") + "</span>";
				if (sm.out.length) h += '<button type="button" class="vd-btn vd-sm vd-primary" data-sy="copy" title="Copy the media files that are only in this browser into the folder">Copy into the folder</button>';
				if (sm.found.length) h += '<button type="button" class="vd-btn vd-sm" data-sy="relink">Relink from the folder</button>';
			}
			h += '<span class="vd-sp"></span><button type="button" class="vd-btn vd-sm vd-ico" data-sy="rescan" title="Look through the folder again" aria-label="Look through the folder again">&#8635;</button><button type="button" class="vd-btn vd-sm vd-ico" data-sy="unlink" title="Stop using this folder" aria-label="Stop using this folder">&times;</button>';
		}
		el.innerHTML = h; if (cloud && !document.getElementById("mcl-dlg").hidden) cloud.refresh();
	}
	$("vd-sync").addEventListener("click", function (e) {
		var b = e.target.closest("[data-sy]"); if (!b) return; var a = b.getAttribute("data-sy");
		if (a === "link") linkFolder(); else if (a === "unlink") unlinkFolder(); else if (a === "copy") copyIntoFolder();
		else if (a === "rescan" || a === "allow") rescan(true).then(function (ok) { if (ok) relinkFromFolder(false); });
		else if (a === "relink") relinkFromFolder(true).then(function (n) { toast(n ? "Relinked " + n + " file" + (n > 1 ? "s" : "") + "." : "Nothing to relink."); });
	});
	VE.on("bin", renderSync);
	VE.idbGet("kv", "mediadir").then(function (h) { if (h && h.kind === "directory") { mdir.h = h; renderSync(); rescan(false).then(function (ok) { if (ok) relinkFromFolder(false); }); } }).catch(function () { });
	renderSync();

	/* ---------- ☁ Cloud: the project file in the person's own OneDrive / Dropbox / Google Drive (or a synced folder), the same
	   MESCloud button and sign-in as /excel, /docx, /pdf and Copy Text. Saves 3 s after changes, notices a newer version saved on
	   another computer. Only the small project file goes this way; the videos sync through the media folder above. */
	var vdoc = { name: "" }, cloudRev = -1, CKEY = "mes-video-editor:cloud";
	function cloudKeep() {
		var l = cloud && cloud.link(vdoc);
		try { if (!l) localStorage.removeItem(CKEY); else localStorage.setItem(CKEY, JSON.stringify({ p: l.p, ref: l.p === "file" ? null : l.ref, hid: l.hid || null, name: l.name, ver: l.ver, dir: l.dir })); } catch (e) { /* ignore */ }
	}
	function cloudUnlink() { if (vdoc.__mcl) { vdoc = { name: "" }; cloudRev = -1; cloudKeep(); if (cloud) cloud.refresh(); } }
	var cloud = window.MESCloud ? window.MESCloud.attach({
		app: "video", folder: "MES Apps/Video", what: "video project", defExt: "mesvideo", btnClass: "vd-btn", before: $("vd-projst"), replaces: true, toast: toast,
		exts: [".mesvideo"], accept: [{ description: "MES Video Editor project", accept: { "application/json": [".mesvideo"] } }],
		doc: function () { return vdoc; },
		name: function (d) { return d.name || projFileName(); },
		bytes: function () { return projBlob().arrayBuffer().then(function (b) { return new Uint8Array(b); }); },
		open: function (u8, name) {
			return openProjectText(new TextDecoder().decode(u8), name, null, 0, true).then(function (ok) { if (!ok) return null; vdoc = { name: name }; cloudRev = rev; setTimeout(function () { cloudKeep(); projState(); }, 0); return vdoc; });
		},
		dirty: function () { return cloudRev !== rev; },
		// the AutoSave switch also covers the project's own linked .mesvideo file (Save project), see projAuto()
		otherLink: function () { return proj.h ? { name: proj.name, state: proj.conflict ? "changed elsewhere" : proj.needPerm ? "Ctrl+S to allow saving" : proj.savedRev !== rev ? "not saved yet" : "saved" } : null; },
		keep: function () { saveProject(true); },
		autoChanged: function (on) { projState(); if (on) projAuto(800); },
		busy: function () { return !!exporting || !$("vd-modal").hidden; },
		saved: function (d, name) { d.name = name; cloudRev = rev; if (proj.h) linkProject(null); cloudKeep(); projState(); var w = mediaWarnText(); if (w) toast("Saved." + w, 9000); },
		// under the tabs: where the videos themselves are (they never go into the project file)
		extra: function () {
			var k = VE.bin.filter(function (m) { return m.kind !== "text"; }).length; if (!k) return "";
			if (!mdir.h) return '<p><b>Your videos</b> stay in their own files and are never uploaded; what you save here is the project (your edits). <button type="button" class="mcl-b" data-a="x" data-x="link">&#128193; Link the folder they are in</button></p><p class="mcl-note">Use a folder OneDrive syncs: on another computer, link the same folder and everything is found.</p>';
			var sm = mdir.idx ? V.mediaSyncSummary(VE.bin, mdir.idx) : null, miss = sm ? sm.out.length + sm.differs.length : 0;
			return '<p class="mcl-note">Above: the project file (your edits). The videos stay in their own files and are never uploaded.</p><p><b>Videos:</b> &#128193; ' + esc(mdir.h.name) + " · " + (!sm ? '<button type="button" class="mcl-b" data-a="x" data-x="allow">Allow access</button>' : miss ? "⚠ " + miss + " not in this folder " + '<button type="button" class="mcl-b mcl-b--p" data-a="x" data-x="copy">Copy them in</button>' : "✓ all " + sm.total + " found") + ' <button type="button" class="mcl-b mcl-b--g" data-a="x" data-x="link">Change</button></p>';
		},
		onExtra: function (a) {
			var done = function () { if (cloud) cloud.refresh(); };
			if (a === "link") linkFolder().then(done); else if (a === "copy") copyIntoFolder().then(done); else if (a === "allow") rescan(true).then(function (ok) { if (ok) return relinkFromFolder(false); }).then(done);
		}
	}) : null;
	// a cloud link survives a reload (the autosaved project here is the same one)
	(function () {
		var k = null; try { k = JSON.parse(localStorage.getItem(CKEY) || "null"); } catch (e) { /* ignore */ }
		if (!k || !cloud) return;
		function put(ref) { vdoc = { name: k.name, __mcl: { p: k.p, ref: ref, name: k.name, ver: k.ver, at: Date.now(), hid: k.hid || undefined, dir: k.dir } }; cloudRev = rev; cloud.refresh(); projState(); }
		if (k.p !== "file") return put(k.ref);
		if (!k.hid || !window.indexedDB) return;
		var q = indexedDB.open("mes-cloud", 1);
		q.onupgradeneeded = function () { q.result.createObjectStore("h"); };
		q.onsuccess = function () { try { var r = q.result.transaction("h").objectStore("h").get(k.hid); r.onsuccess = function () { if (r.result) { r.result.__mclId = k.hid; put(r.result); } }; } catch (e) { /* ignore */ } };
	})();

	/* ---------- inspector ---------- */
	var insp = $("vd-insp");
	// searchable font list, each name drawn in its own font (Google ones load when the list opens)
	function fontPicker(btn, cur, onPick) {
		var old = document.querySelector(".vd-fontpop"); if (old) { old.remove(); if (old.__btn === btn) { btn.setAttribute("aria-expanded", "false"); return; } }
		var pop = document.createElement("div"); pop.className = "vd-fontpop"; pop.__btn = btn;
		pop.innerHTML = '<input type="search" placeholder="Search fonts" aria-label="Search fonts" spellcheck="false" autocomplete="off"><div class="vd-fontlist" role="listbox" aria-label="Fonts"></div>';
		btn.parentNode.appendChild(pop); btn.setAttribute("aria-expanded", "true");
		VE.FONTS.forEach(function (f) { if (f[2]) VE.linkFont(f[1]); });
		var q = pop.querySelector("input"), list = pop.querySelector(".vd-fontlist"), act = -1;
		function items() { return Array.prototype.slice.call(list.querySelectorAll("button")); }
		function render() {
			var t = q.value.trim().toLowerCase(), h = "", grp = "";
			VE.FONTS.forEach(function (f, i) {
				if (t && (f[0] + " " + f[3]).toLowerCase().indexOf(t) < 0) return;
				if (f[3] !== grp) { grp = f[3]; h += "<h5>" + esc(grp) + "</h5>"; }
				h += '<button type="button" role="option" data-i="' + i + '" aria-selected="' + (f[1] === cur) + '" style="font-family:' + esc(f[1]) + '">' + esc(f[0]) + (f[2] ? '<span class="vd-fg">Google</span>' : "") + "</button>";
			});
			list.innerHTML = h || '<p class="vd-sub">No font matches.</p>'; act = -1;
		}
		function close() { pop.remove(); btn.setAttribute("aria-expanded", "false"); document.removeEventListener("pointerdown", outside, true); }
		function outside(e) { if (!pop.contains(e.target) && e.target !== btn && !btn.contains(e.target)) close(); }
		function pick(i) { var f = VE.FONTS[i]; close(); if (f) onPick(f[1]); }
		list.addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) pick(+b.getAttribute("data-i")); });
		q.addEventListener("input", render);
		pop.addEventListener("keydown", function (e) {
			e.stopPropagation(); var L = items();
			if (e.key === "Escape") { e.preventDefault(); close(); btn.focus(); }
			else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!L.length) return; act = (act + (e.key === "ArrowDown" ? 1 : -1) + L.length) % L.length; L.forEach(function (b, k) { b.classList.toggle("is-act", k === act); }); L[act].scrollIntoView({ block: "nearest" }); }
			else if (e.key === "Enter") { e.preventDefault(); var b = L[act >= 0 ? act : 0]; if (b) pick(+b.getAttribute("data-i")); }
		});
		document.addEventListener("pointerdown", outside, true);
		render(); q.focus();
		var sel = list.querySelector('[aria-selected="true"]'); if (sel) sel.scrollIntoView({ block: "center" });
	}
	function num(id, label, val, step, min, max, unit, title) { return '<label class="vd-f" title="' + esc(title || "") + '"><span>' + label + '</span><input type="number" id="' + id + '" value="' + val + '" step="' + step + '"' + (min != null ? ' min="' + min + '"' : "") + (max != null ? ' max="' + max + '"' : "") + ">" + (unit ? "<em>" + unit + "</em>" : "") + "</label>"; }
	function r1(x) { return Math.round(x * 100) / 100; }
	// slider + number box together: drag for a quick change, type for an exact one (the number box keeps the id, so setNum() works the same)
	function sld(id, label, val, step, min, max, unit, title, rmin, rmax) {
		rmin = rmin == null ? min : rmin; rmax = rmax == null ? max : rmax; var v = val === "" ? rmin : Math.min(rmax, Math.max(rmin, +val || 0));
		return '<div class="vd-f vd-sl" title="' + esc(title || "") + '"><span>' + label + '</span><div class="vd-slrow"><input type="range" class="vd-rng" data-for="' + id + '" aria-label="' + esc(label) + '" min="' + rmin + '" max="' + rmax + '" step="' + step + '" value="' + v + '"><span class="vd-slnum"><input type="number" id="' + id + '" value="' + val + '" step="' + step + '"' + (min != null ? ' min="' + min + '"' : "") + (max != null ? ' max="' + max + '"' : "") + ' aria-label="' + esc(label) + '">' + (unit ? "<em>" + unit + "</em>" : "") + "</span></div></div>";
	}
	// an effect clip's settings (lightning, rain, snow ...: MESVfx.PARAMS); the dots of the bolt / light as % sliders
	function vfxSection(c) {
		var X = window.MESVfx, S = c.shape, K = X && X.kind(S.fx); if (!K) return "";
		var p = X.norm(S.fx, S.p), h = '<div class="vd-sec"><b>Effect: ' + esc(K.name) + '</b><p class="vd-sub">Drawn fresh for every frame (nothing to download). Drag its box in the preview to move or size it: the box is the area it covers.</p><div class="vd-grid">';
		(X.PARAMS[S.fx] || []).forEach(function (q) {
			var id = "vd-fx-" + q[0], lab = q[1].replace(" (video)", "");
			if (q[2] === "color") h += '<label class="vd-f"><span>' + esc(lab) + '</span><input type="color" id="' + id + '" value="' + esc(p[q[0]]) + '"></label>';
			else if (q[2] === "check") h += '<label class="vd-chk"><input type="checkbox" id="' + id + '"' + (p[q[0]] ? " checked" : "") + "> " + esc(lab) + "</label>";
			else h += sld(id, esc(lab), p[q[0]], q[5], q[3], q[4], "", "", q[3], q[4]);
		});
		(K.pts || []).forEach(function (q) { h += sld("vd-fx-" + q[0], esc(q[2]) + ": left / right", Math.round(p[q[0]] * 100), 1, -50, 150, "%", "", 0, 100) + sld("vd-fx-" + q[1], esc(q[2]) + ": up / down", Math.round(p[q[1]] * 100), 1, -50, 150, "%", "", 0, 100); });
		h += '</div><div class="vd-row"><button type="button" class="vd-btn vd-sm" id="vd-fx-seed" title="Another random bolt / pattern with the same settings">&#127922; New shape</button>' + (K.snd ? '<button type="button" class="vd-btn vd-sm" id="vd-fx-snd" title="Makes the sound (' + esc(K.snd) + ') as a sound clip under this effect, as long as it">&#128266; Add the matching sound</button>' : "") + "</div></div>";
		return h;
	}
	function bindVfx(c, setNum, on) {
		var X = window.MESVfx, S = c.shape; if (!X || !X.kind(S.fx)) return;
		S.p = X.norm(S.fx, S.p); var K = X.kind(S.fx);
		(X.PARAMS[S.fx] || []).forEach(function (q) {
			var id = "vd-fx-" + q[0];
			if (q[2] === "color") { on(id, "input", function () { S.p[q[0]] = this.value; VE.preview.draw(); }); on(id, "change", function () { VE.commit("Effect colour"); }); }
			else if (q[2] === "check") on(id, "change", function () { S.p[q[0]] = this.checked; VE.commit("Effect"); });
			else setNum(id, function (v) { S.p[q[0]] = V.clamp(v, q[3], q[4]); }, K.name);
		});
		(K.pts || []).forEach(function (q) { [q[0], q[1]].forEach(function (k) { setNum("vd-fx-" + k, function (v) { S.p[k] = V.clamp(v / 100, -0.5, 1.5); }, K.name); }); });
		on("vd-fx-seed", "click", function () { S.seed = 1 + Math.floor(Math.random() * 1e6); VE.commit("New effect shape"); });
		on("vd-fx-snd", "click", function () { VE.addFxSound(c); });
	}
	// an animated background's settings: the same pictures, colours and sliders as mes.fm/shaders
	function bgSection(c) {
		var A = window.MESShaders, L = c.shape.look, s = A && L && A.get(L.id); if (!s) return '<div class="vd-sec"><p class="vd-sub">The animated backgrounds could not load: reload the page.</p></div>';
		var h = '<div class="vd-sec"><b>Animated background</b><label class="vd-f"><span>Picture</span><select id="vd-bg-id">' + A.CATS.slice(1).map(function (k) { return '<optgroup label="' + esc(k) + '">' + A.LIST.filter(function (q) { return q.cat === k; }).map(function (q) { return '<option value="' + q.id + '"' + (q.id === L.id ? " selected" : "") + ">" + esc(q.name) + "</option>"; }).join("") + "</optgroup>"; }).join("") + "</select></label>";
		h += '<div class="vd-bgcols">' + s.c.map(function (q, i) { return '<label><input type="color" id="vd-bg-c' + i + '" value="' + L.c[i] + '"> <span>' + esc(q.name) + "</span></label>"; }).join("") + "</div>";
		h += '<div class="vd-bgpals" role="group" aria-label="Ready colour sets">' + A.PALETTES.map(function (p, i) { return '<button type="button" data-bgpal="' + i + '" title="' + esc(p[0]) + '" aria-label="Colours: ' + esc(p[0]) + '">' + p.slice(1).map(function (q) { return '<i style="background:' + q + '"></i>'; }).join("") + "</button>"; }).join("") + "</div>";
		h += '<div class="vd-grid">'; s.p.forEach(function (q) { h += sld("vd-bg-" + q.k, esc(q.name), L.p[q.k], q.step, q.min, q.max, "", "", q.min, q.max); });
		A.COMMON.forEach(function (q) { h += sld("vd-bg-" + q.k, esc(q.name), L[q.k], q.step, q.min, q.max, q.k === "sp" ? "×" : q.k === "hue" ? "°" : "", "", q.min, q.max); });
		h += '</div><p class="vd-sub">One loop takes ' + Math.round(A.loopLen(L) * 10) / 10 + ' s. It repeats without a jump.' + (s.by ? ' Picture by ' + esc(s.by) + ', <a href="' + esc(s.src) + '" target="_blank" rel="noopener">GLSL Studies</a> (MIT).' : "") + "</p>";
		h += '<div class="vd-row"><button type="button" class="vd-btn vd-sm" id="vd-bg-loop" title="Sets the speed so that a whole number of loops fits this clip: the end meets the start">&#128257; Loop with the clip</button><button type="button" class="vd-btn vd-sm" id="vd-bg-full" title="Cover the whole frame again">Fill the frame</button><button type="button" class="vd-btn vd-sm" id="vd-bg-reset" title="Back to this picture\'s own colours and sliders">&#8634; Reset</button></div></div>';
		return h;
	}
	function bindBg(c, setNum, on) {
		var A = window.MESShaders, S = c.shape; if (!A || !S.look) return;
		var L = S.look, s = A.get(L.id), sel = $("vd-bg-id");
		if (sel && window.MESSelect) MESSelect.enhance(sel, { placeholder: "Search pictures…", noun: "pictures" });
		on("vd-bg-id", "change", function () { var n = A.fromId(this.value); ["sp", "zoom", "br", "dim"].forEach(function (k) { n[k] = L[k]; }); S.look = A.clean(n); VE.commit("Change background"); });
		s.c.forEach(function (q, i) { on("vd-bg-c" + i, "input", function () { L.c[i] = this.value; VE.preview.draw(); }); on("vd-bg-c" + i, "change", function () { VE.commit("Background colour"); }); });
		s.p.forEach(function (q) { setNum("vd-bg-" + q.k, function (v) { L.p[q.k] = V.clamp(v, q.min, q.max); }, q.name); });
		A.COMMON.forEach(function (q) { setNum("vd-bg-" + q.k, function (v) { L[q.k] = V.clamp(v, q.min, q.max); }, q.name); });
		insp.querySelectorAll("[data-bgpal]").forEach(function (b) { b.onclick = function () { S.look = A.applyPalette(L, A.PALETTES[+b.getAttribute("data-bgpal")]); VE.commit("Background colours"); }; });
		on("vd-bg-loop", "click", function () { var r = A.loopSpeed(L, V.dur(c)); if (!r.ok) { toast("This clip is too short for a whole loop of this picture. Make it at least " + Math.ceil(s.loop / 3 * 10) / 10 + " s long."); return; } L.sp = r.speed; VE.commit("Loop with the clip"); toast(r.loops + (r.loops === 1 ? " loop fits" : " loops fit") + " this clip exactly now."); });
		on("vd-bg-full", "click", function () { S.w = 1; S.h = 1; c.x = 0.5; c.y = 0.5; c.scale = 1; c.rot = 0; c.anims = null; VE.commit("Fill the frame"); });
		on("vd-bg-reset", "click", function () { S.look = A.fromId(L.id); VE.commit("Reset background"); });
	}
	// 3D parallax look of a picture clip (fake 3D: AI depth cards + a camera move over the clip, drawn by MESParallax in the compositor)
	function isPic(c) { var m = c && c.media && VE.media(c.media); return !!(m && m.kind === "image" && !V.isGroup(c)); }
	function pxSection(c) {
		var a = V.pxOf(c) || Object.assign({ on: false, preset: "push", amt: 1, mode: "split", n: 4, ratio: 5 }, c.px || {}, { on: false });
		var h = '<div class="vd-sec"><b>3D parallax look</b><label class="vd-chk"><input type="checkbox" id="vd-x-on"' + (a.on ? " checked" : "") + '> Fake 3D: the camera moves past the picture</label>';
		if (!a.on) return h + '<p class="vd-sub">AI cuts the picture into layers by depth; near ones slide past far ones while the camera moves over the clip\'s length. It shows in the preview and the exported video.</p></div>';
		h += '<label class="vd-f"><span>Camera move</span><select id="vd-x-pre">' + V.PX_PRESETS.map(function (q) { return '<option value="' + q[0] + '"' + (q[0] === a.preset ? " selected" : "") + ">" + esc(q[1]) + "</option>"; }).join("") + "</select></label>";
		h += sld("vd-x-amt", "Strength", Math.round(a.amt * 100), 5, 10, 300, "%", "How far the camera moves", 10, 300);
		h += '<div class="vd-row">' + tog("vd-x-loop", "Go and come back", a.loop, "The camera returns to the start by the end of the clip") + tog("vd-x-dir", "Other direction", a.dir < 0, "Move the other way") + "</div>";
		h += '<div class="vd-f"><span>3D from</span>' + seg("vd-x-mode", [["split", "Cards", "Cut into flat layers by depth"], ["bend", "Bent", "One surface shaped by the depth"]], a.mode, "How the 3D is made") + "</div>";
		if (a.mode === "split") h += sld("vd-x-n", "Cards", a.n, 1, 2, 6, "", "How many layers", 2, 6);
		h += sld("vd-x-ratio", "Depth", a.ratio, 0.5, 1.5, 20, "x", "How much farther the back is than the front: more = stronger 3D", 1.5, 20);
		var raw = c.px || {}, own = !!(raw.own && V.pxKeys(raw.keys));
		h += '<label class="vd-chk" title="Your own camera path instead of the camera move above"><input type="checkbox" id="vd-x-own"' + (own ? " checked" : "") + "> Use my own camera keyframes</label>";
		if (own) {
			var len = Math.max(1e-3, V.end(c) - c.start), ks = V.pxKeys(raw.keys), at = VE.t - c.start;
			h += '<div class="vd-pxkw"><table class="vd-pxk"><thead><tr><th title="Time from the start of the clip">Time</th><th title="Left / right">↔</th><th title="Up / down">↕</th><th title="Forward (into the picture)">Fwd</th><th title="Turn left / right (degrees)">Turn</th><th title="Tilt up / down (degrees)">Tilt</th><th title="Lens: field of view (degrees)">Lens</th><th></th></tr></thead><tbody>';
			ks.forEach(function (k, i) {
				var cur = Math.abs(k.u * len - at) < 0.02;
				var cell = function (f, v, st) { return '<td><input type="number" data-k="' + i + '" data-f="' + f + '" value="' + v + '" step="' + st + '" aria-label="' + f + '"></td>'; };
				h += '<tr' + (cur ? ' class="is-cur"' : "") + '><td><button type="button" class="vd-pxkt" data-go="' + i + '" title="Move the playhead here">' + (k.u * len).toFixed(2) + ' s</button></td>' + cell("x", +k.x.toFixed(2), 0.1) + cell("y", +k.y.toFixed(2), 0.1) + cell("fwd", +(-k.z).toFixed(2), 0.1) + cell("yaw", +k.yaw.toFixed(1), 1) + cell("pitch", +k.pitch.toFixed(1), 1) + cell("fov", Math.round(k.fov), 1) + '<td><button type="button" class="vd-pxkd" data-del="' + i + '" title="Delete this keyframe"' + (ks.length <= 2 ? " disabled" : "") + ">✕</button></td></tr>";
			});
			h += '</tbody></table></div><div class="vd-row"><button type="button" class="vd-btn" id="vd-x-kadd" title="A new keyframe where the playhead is, from the camera there">＋ Keyframe at the playhead</button><button type="button" class="vd-btn" id="vd-x-kreset" title="Start again from the camera move above">↺ From the move above</button></div>';
			h += '<p class="vd-sub">The farthest card is 20 away. Fwd = towards the picture, Turn / Tilt in degrees, Lens = field of view. Change a number and the preview follows.</p>';
		}
		var E = window.MESParallax, m = VE.media(c.media), key = m ? V.pxKey(m.id, a) : "", st = E && key ? E.status(key) : "";
		h += '<p class="vd-sub" id="vd-x-st">' + (!E ? "Loading the 3D engine…" : st === "ready" ? "Ready. Play to see it." : st === "error" ? "Could not make it: " + esc(E.error(key)) : "Preparing (the first time downloads a small AI model, about 27-50 MB)…") + "</p>";
		h += '<div class="vd-row"><button type="button" class="vd-btn" id="vd-x-open" title="More control: your own cut-outs, keyframes, card distances">Open in 3D Photo &amp; Parallax…</button></div>';
		return h + "</div>";
	}
	function bindPx(c) {
		var A = function () { c.px = Object.assign({ on: true, preset: "push", amt: 1, mode: "split", n: 4, ratio: 5 }, c.px || {}); return c.px; };
		var ck = insp.querySelector("#vd-x-on"); if (!ck) return;
		ck.onchange = function () { A().on = ck.checked; if (ck.checked) loadPx(); VE.commit(ck.checked ? "3D parallax look" : "No 3D parallax"); renderInsp(); };
		var pre = insp.querySelector("#vd-x-pre"); if (pre) pre.onchange = function () { A().preset = pre.value; VE.commit("3D parallax move"); };
		[["vd-x-amt", "amt", 0.01, 0.1, 3, "3D parallax strength"], ["vd-x-n", "n", 1, 2, 6, "3D parallax cards"], ["vd-x-ratio", "ratio", 1, 1.5, 20, "3D parallax depth"]].forEach(function (q) {
			var el = insp.querySelector("#" + q[0]); if (!el) return;
			var set = function (v) { A()[q[1]] = V.clamp(v * q[2], q[3], q[4]); };
			if (q[1] === "amt") INSP_LIVE[q[0]] = [set, q[5]];
			el.onchange = function () { var v = parseFloat(el.value); if (!isFinite(v)) return renderInsp(); set(v); VE.commit(q[5]); renderInsp(); };
		});
		[["vd-x-loop", "loop"]].forEach(function (q) { var b = insp.querySelector("#" + q[0]); if (b) b.onclick = function () { A()[q[1]] = !A()[q[1]]; VE.commit("3D parallax"); renderInsp(); }; });
		var dr = insp.querySelector("#vd-x-dir"); if (dr) dr.onclick = function () { A().dir = A().dir < 0 ? 1 : -1; VE.commit("3D parallax direction"); renderInsp(); };
		insp.querySelectorAll("#vd-x-mode [data-v]").forEach(function (b) { b.onclick = function () { A().mode = b.getAttribute("data-v"); VE.commit("3D parallax mode"); renderInsp(); }; });
		var op = insp.querySelector("#vd-x-open"); if (op) op.onclick = function () { var m = VE.media(c.media); if (m) sendToParallax(m); };
		// own camera keyframes: u 0..1 through the clip, seeded from the preset move (MESPar.lookKeys, loaded with the engine)
		var seed = function () { var a = V.pxOf(c) || A(); return window.MESPar ? MESPar.lookKeys({ preset: a.preset, amt: a.amt, dir: a.dir, loop: a.loop }, a.ratio).map(function (k) { return { u: k.t, x: k.x, y: k.y, z: k.z, yaw: k.yaw, pitch: k.pitch, fov: k.fov, ease: k.ease }; }) : null; };
		var own = insp.querySelector("#vd-x-own");
		if (own) own.onchange = function () {
			if (!own.checked) { A().own = false; VE.commit("3D parallax: preset move"); renderInsp(); return; }
			loadPx().then(function () {
				var a = A(); if (!V.pxKeys(a.keys)) { var k = seed(); if (!k) { VE.emit("notice", "The 3D engine did not load. Try again."); renderInsp(); return; } a.keys = k; }
				a.own = true; VE.commit("3D parallax: my own keyframes"); renderInsp();
			});
		};
		var setKeys = function (k, label) { A().keys = k; VE.commit(label); renderInsp(); };
		insp.querySelectorAll(".vd-pxk input[data-k]").forEach(function (el) {
			el.onchange = function () {
				var k = V.pxKeys(A().keys), i = +el.getAttribute("data-k"), f = el.getAttribute("data-f"), v = parseFloat(el.value); if (!k || !k[i] || !isFinite(v)) return renderInsp();
				if (f === "fwd") k[i].z = -v; else k[i][f] = v;
				setKeys(k, "3D parallax keyframe");
			};
		});
		insp.querySelectorAll(".vd-pxk [data-go]").forEach(function (b) { b.onclick = function () { var k = V.pxKeys(A().keys), i = +b.getAttribute("data-go"); if (k && k[i]) { VE.preview.seek(c.start + k[i].u * (V.end(c) - c.start)); renderInsp(); } }; });
		insp.querySelectorAll(".vd-pxk [data-del]").forEach(function (b) { b.onclick = function () { var k = V.pxKeys(A().keys); if (!k || k.length <= 2) return; k.splice(+b.getAttribute("data-del"), 1); setKeys(k, "Delete 3D parallax keyframe"); }; });
		var kadd = insp.querySelector("#vd-x-kadd");
		if (kadd) kadd.onclick = function () {
			var len = Math.max(1e-3, V.end(c) - c.start), u = (VE.t - c.start) / len, k = V.pxKeys(A().keys);
			if (!k || u < 0 || u > 1) { VE.emit("notice", "Put the playhead on this clip first."); return; }
			if (k.some(function (q) { return Math.abs(q.u - u) * len < 0.02; })) { VE.emit("notice", "There is already a keyframe here: change its numbers."); return; }
			loadPx().then(function () {
				var p = window.MESPar ? MESPar.camAt(k.map(function (q) { return Object.assign({ t: q.u, roll: 0 }, q); }), u) : k[0];
				k.push({ u: u, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, fov: p.fov, ease: "smooth" }); setKeys(V.pxKeys(k), "Add 3D parallax keyframe");
			});
		};
		var kre = insp.querySelector("#vd-x-kreset"); if (kre) kre.onclick = function () { loadPx().then(function () { var k = seed(); if (k) setKeys(k, "3D parallax keyframes from the move"); }); };
		if (V.pxOf(c)) loadPx().then(function () { VE.pxPrepare(c); });
	}
	var pxLoading = null;
	function loadPx() {
		if (window.MESParallax) return Promise.resolve();
		if (!pxLoading) pxLoading = new Promise(function (ok) { var sc = document.createElement("script"); sc.src = "/parallax/js/parallax-engine.js?v=3"; sc.onload = function () { ok(); try { VE.preview.draw(); } catch (e) { /* not ready */ } if (VE.selected().length) renderInsp(); }; sc.onerror = function () { pxLoading = null; ok(); }; document.head.appendChild(sc); });
		return pxLoading;
	}
	VE.loadPx = loadPx;
	VE.on("pxstatus", function (x) { var el = $("vd-x-st"); if (el) el.textContent = x.error ? "Could not make it: " + x.error : x.text || "Ready. Play to see it."; });
	// ASCII art look of a video / picture / group clip (drawn by MESAscii in the compositor)
	function asciiSection(c) {
		var a = V.asciiOf(c) || { on: false, cols: (c.ascii && c.ascii.cols) || 100, set: (c.ascii && c.ascii.set) || "standard", color: (c.ascii && c.ascii.color) || "mono", invert: false, scan: false };
		var h = '<div class="vd-sec"><b>ASCII art look</b><label class="vd-chk"><input type="checkbox" id="vd-a-on"' + (a.on ? " checked" : "") + '> Turn the picture into letters</label>';
		if (!a.on) return h + '<p class="vd-sub">Like an old text screen. It shows in the preview and the exported video.</p></div>';
		h += sld("vd-a-cols", "Letters across", a.cols, 1, 20, 300, "", "More letters = more detail", 20, 300);
		h += '<label class="vd-f"><span>Letters</span><select id="vd-a-set">' + V.ASCII_SETS.map(function (q) { return '<option value="' + q[0] + '"' + (q[0] === a.set ? " selected" : "") + ">" + esc(q[1]) + "</option>"; }).join("") + "</select></label>";
		h += '<div class="vd-f"><span>Colours</span>' + seg("vd-a-color", V.ASCII_COLORS, a.color, "Letter colours") + "</div>";
		h += '<div class="vd-row">' + tog("vd-a-inv", "Swap light and dark", a.invert, "Dark letters for light parts") + tog("vd-a-scan", "Scan lines", a.scan, "Thin dark lines like an old screen") + "</div>";
		return h + (window.MESAscii ? "" : '<p class="vd-sub">Loading the letters…</p>') + "</div>";
	}
	function seg(id, items, cur, label) { return '<div class="vd-seg" role="group" aria-label="' + esc(label) + '" id="' + id + '">' + items.map(function (q) { return '<button type="button" data-v="' + q[0] + '" aria-pressed="' + (q[0] === cur) + '" title="' + esc(q[2] || q[1]) + '">' + q[1] + "</button>"; }).join("") + "</div>"; }
	// the timer part of a title's properties (opens the text section; the font / size / colour controls follow in it)
	function timerSec(c, tm) {
		var down = tm.mode === "down", a = V.titleStr(c, c.start), b = V.titleStr(c, V.end(c) - 1e-6), fr = V.fmtTimer(+tm.from || 0, tm.fmt === "s" ? "s" : "auto", tm.dec, false, (+tm.from || 0) >= 3600);
		var h = '<div class="vd-sec vd-txt" id="vd-tmsec"><b>Timer</b><p class="vd-sub">Shows <b>' + esc(a) + "</b> at the start of the clip and <b>" + esc(b) + "</b> at its end. Make the clip longer or shorter on the timeline to change how long it runs.</p>";
		h += '<div class="vd-f"><span>Counts</span>' + seg("vd-tm-mode", [["up", "Up"], ["down", "Down"]], down ? "down" : "up", "Count up or count down") + "</div>";
		if (down) h += '<label class="vd-chk"><input type="checkbox" id="vd-tm-fit"' + (tm.fit ? " checked" : "") + "> Count down from the clip length (reaches 0 at the end)</label>";
		if (!down || !tm.fit) h += '<label class="vd-f" title="Type 90, 1:30, 1:02:03 or 2m30s"><span>' + (down ? "Count down from" : "Start at") + '</span><input type="text" id="vd-tm-from" value="' + esc(fr) + '" spellcheck="false" autocomplete="off"></label>';
		h += '<label class="vd-f"><span>Shown as</span><select id="vd-tm-fmt">' + V.TIMER_FMTS.map(function (q) { return '<option value="' + q[0] + '"' + (q[0] === (tm.fmt || "auto") ? " selected" : "") + ">" + esc(q[1]) + "</option>"; }).join("") + "</select></label>";
		h += '<div class="vd-f"><span>Fractions</span>' + seg("vd-tm-dec", [["0", "None"], ["1", ".0", "Tenths of a second"], ["2", ".00", "Hundredths of a second"], ["3", ".000", "Milliseconds"]], String(tm.dec || 0), "Digits after the seconds") + "</div>";
		h += '<label class="vd-f" title="How fast the timer runs: 2 = twice as fast as the video (handy for a sped-up part), 0.5 = half as fast"><span>Clock speed</span><input type="number" id="vd-tm-rate" min="0.01" max="1000" step="0.25" value="' + (tm.rate || 1) + '"> &times;</label>';
		h += '<label class="vd-f"><span>Text before</span><input type="text" id="vd-tm-pre" maxlength="60" value="' + esc(tm.pre || "") + '" placeholder="e.g. Time left: "></label>';
		h += '<label class="vd-f"><span>Text after</span><input type="text" id="vd-tm-suf" maxlength="60" value="' + esc(tm.suf || "") + '" placeholder="e.g.  s"></label>';
		if (down) h += '<label class="vd-f"><span>At 0, show</span><input type="text" id="vd-tm-end" maxlength="80" value="' + esc(tm.end || "") + '" placeholder="Nothing: keep showing 0"></label>';
		return h;
	}
	function tog(id, html, on, title) { return '<button type="button" class="vd-tog" id="' + id + '" aria-pressed="' + !!on + '" title="' + esc(title || "") + '">' + html + "</button>"; }
	var SWATCH = ["#ffffff", "#000000", "#facc15", "#ef4444", "#22c55e", "#3b82f6", "#a855f7", "#f97316"];
	function swatches(id, cur, label) { cur = String(cur || "").toLowerCase(); return '<div class="vd-swr" role="group" aria-label="' + esc(label) + '" data-sw="' + id + '">' + SWATCH.map(function (c) { return '<button type="button" data-c="' + c + '" style="background:' + c + '" aria-label="' + c + '" aria-pressed="' + (cur === c) + '"></button>'; }).join("") + '<label class="vd-swc" title="Any colour"><input type="color" id="' + id + '" value="' + esc(cur || "#ffffff") + '" aria-label="' + esc(label) + ': any colour"></label></div>'; }
	function tcBox(id, label, t, title) { return '<label class="vd-f" title="' + esc(title || "") + '"><span>' + label + '</span><input type="text" class="vd-tcin" id="' + id + '" value="' + esc(V.tc(t, VE.P.fps)) + '" spellcheck="false" autocomplete="off"></label>'; }
	function copyText(txt, msg) {
		var done = function () { toast(msg); };
		if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, fallback); else fallback();
		function fallback() { var ta = document.createElement("textarea"); ta.value = txt; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); done(); } catch (e) { toast("Could not copy: select the text and copy it yourself."); } ta.remove(); }
	}
	function clipName(c) { var m = VE.media(c.media); return m ? m.name : "(missing file)"; }
	function copyAllSources() {
		var lines = V.sourceList(VE.P, clipName);
		if (!lines.length) return toast("There are no video or sound clips on the timeline.");
		copyText(lines.join("\n"), "Copied the source times of " + lines.length + " clip" + (lines.length === 1 ? "" : "s") + ".");
	}
	function renderInsp() {
		var sel = VE.selected();
		if (!sel.length) return renderProject();
		if (sel.length > 1) return renderMulti(sel);
		var c = sel[0], m = VE.media(c.media), skind = c.type === "shape" ? V.shapeName(c) : "", h = '<h3>' + esc(c.type === "text" ? "Title" : c.type === "shape" ? skind : V.isGroup(c) ? c.name || "Group" : m ? m.name : "Clip") + '</h3><p class="vd-sub">' + ({ video: "Video clip", audio: "Sound clip", image: "Picture", text: "Title", shape: c.shape && c.shape.k === "fx" ? "Effect" : V.isBg(c) ? "Animated background" : "Shape / annotation", group: "Group of " + (c.sub ? c.sub.clips.length : 0) + " clip" + (c.sub && c.sub.clips.length === 1 ? "" : "s") })[c.type] + " · " + V.short(V.dur(c)) + "</p>";
		if (V.isGroup(c)) h += groupSection(c);
		h += '<div class="vd-sec"><b>Time</b><div class="vd-grid">' + num("vd-i-start", "Starts at", r1(c.start), 0.01, 0, null, "s") + num("vd-i-dur", "Length", r1(V.dur(c)), 0.01, 0.05, null, "s") + "</div>";
		if (V.hasSource(c)) h += '<div class="vd-src"><b class="vd-srch">Source times <small>(where this clip is in its file)</small></b><div class="vd-grid">' + tcBox("vd-i-sin", "Begins at", c.in, "Where the clip begins in " + (m ? m.name : "its file") + ". Type a time (1:02:03;15, 263, 4m23s) and press Enter to trim the start.") + tcBox("vd-i-sout", "Ends at", c.out, "Where the clip ends in its file. Type a time and press Enter to trim the end.") + '</div><div class="vd-row"><button type="button" class="vd-btn vd-sm" id="vd-i-scopy" title="Copy the begin and end times in the file">Copy source times</button>' + (VE.P.clips.filter(V.hasSource).length > 1 ? '<button type="button" class="vd-btn vd-sm" id="vd-i-scopyall" title="Copy the source times of every video and sound clip, in timeline order">Copy for all clips</button>' : "") + "</div></div>";
		var fmax = Math.max(0.5, Math.min(5, Math.floor(V.dur(c) / 2 * 10) / 10));
		h += sld("vd-i-fin", "Fade in", r1(c.fin || 0), 0.1, 0, 30, "s", "Fades in from black / silence over this many seconds", 0, fmax) + sld("vd-i-fout", "Fade out", r1(c.fout || 0), 0.1, 0, 30, "s", "Fades out to black / silence over this many seconds", 0, fmax);
		var prev = V.prevTouching(VE.P, c);
		h += sld("vd-i-xin", "Cross-fade from the clip before", r1(c.xin || 0), 0.1, 0, 10, "s", prev ? "The clip starts showing this long before its start, fading in over the clip before it" : "Put this clip right after another one on the same track to cross-fade", 0, prev ? Math.max(0.5, Math.min(3, Math.floor(Math.min(V.dur(prev), V.dur(c)) * 10) / 10)) : 3);
		if (!prev) h += '<p class="vd-sub">Cross-fades work when this clip starts exactly where another clip on its track ends.</p>';
		if (c.type === "video" || c.type === "audio") h += '<label class="vd-f"><span>Speed</span><select id="vd-i-speed">' + [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4].map(function (s) { return '<option value="' + s + '"' + (Math.abs((c.speed || 1) - s) < 1e-6 ? " selected" : "") + ">" + s + "×</option>"; }).join("") + "</select></label>";
		h += "</div>";
		if (c.type === "text") {
			var T = c.text;
			if (T.tm) h += timerSec(c, T.tm);
			else h += '<div class="vd-sec vd-txt"><b>Text</b><textarea id="vd-ttext" rows="4" aria-label="Title text">' + esc(T.s) + '</textarea><p class="vd-sub">Or double-click the title in the preview and type there. The white handles on its sides set the box width (where lines wrap), the top / bottom ones its height.</p>';
			if (T.cap) h += '<label class="vd-f"><span>Caption look</span><select id="vd-ci-style">' + V.CAP_STYLES.map(function (q) { return '<option value="' + q[0] + '"' + (q[0] === T.cap.style ? " selected" : "") + ">" + esc(q[1]) + "</option>"; }).join("") + '</select></label>' +
				((T.cap.style === "hl" || T.cap.style === "box") ? '<label class="vd-f"><span>Spoken word colour</span><input type="color" id="vd-ci-hl" value="' + esc(T.cap.hl || "#facc15") + '"></label>' : "") +
				'<p class="vd-sub">A caption made from the speech: each word keeps its own time. Fixing spelling keeps the times; adding or removing words spreads them evenly. The Captions tab on the left changes all captions at once.</p>';
			var fInfo = VE.fontInfo(T.font);
			h += '<div class="vd-f vd-fontpick"><span>Font</span><button type="button" class="vd-btn vd-fontbtn" id="vd-t-fontbtn" aria-haspopup="listbox" aria-expanded="false" style="font-family:' + esc(T.font) + '"><span>' + esc(fInfo[0]) + '</span><span aria-hidden="true">&#9662;</span></button></div>';
			h += sld("vd-t-size", "Size", Math.round(T.size * 1000) / 10, 0.5, 1, 60, "%", "Height of the letters as a share of the picture height", 2, 30);
			h += '<div class="vd-tbar">' + tog("vd-t-bold", "<b>B</b>", T.bold, "Bold") + tog("vd-t-italic", "<i>I</i>", T.italic, "Italic") + '<span class="vd-tsep"></span>' +
				seg("vd-t-align", [["left", '<svg viewBox="0 0 16 16" class="vd-ti" aria-hidden="true"><path d="M2 3h12v1.6H2zM2 6.4h8v1.6H2zM2 9.8h12v1.6H2zM2 13.2h8v1.6H2z"/></svg>', "Align left"], ["center", '<svg viewBox="0 0 16 16" class="vd-ti" aria-hidden="true"><path d="M2 3h12v1.6H2zM4 6.4h8v1.6H4zM2 9.8h12v1.6H2zM4 13.2h8v1.6H4z"/></svg>', "Centre"], ["right", '<svg viewBox="0 0 16 16" class="vd-ti" aria-hidden="true"><path d="M2 3h12v1.6H2zM6 6.4h8v1.6H6zM2 9.8h12v1.6H2zM6 13.2h8v1.6H6z"/></svg>', "Align right"]], T.align || "center", "Alignment") +
				'<span class="vd-tsep"></span>' + tog("vd-t-shadow", "Shadow", T.shadow, "Soft shadow behind the letters") + tog("vd-t-bgon", "Box", T.bgOn, "A box behind the text") + "</div>";
			h += '<div class="vd-f"><span>Text colour</span>' + swatches("vd-t-color", T.color, "Text colour") + "</div>";
			if (T.bgOn) h += '<div class="vd-subsec"><div class="vd-f"><span>Box colour</span>' + swatches("vd-t-bg", T.bg, "Box colour") + "</div>" + sld("vd-t-bgop", "Box opacity", Math.round((T.bgOp == null ? 0.55 : T.bgOp) * 100), 5, 0, 100, "%") + "</div>";
			h += '<div class="vd-subsec">' + sld("vd-t-outline", "Outline", T.outline || 0, 0.5, 0, 10, "", "Outline around the letters (0 = none)") + ((T.outline || 0) > 0 ? '<div class="vd-f"><span>Outline colour</span>' + swatches("vd-t-ocolor", T.ocolor || "#000000", "Outline colour") + "</div>" : "") + "</div>";
			h += '<details class="vd-more"' + (UI.txtMore ? " open" : "") + ' id="vd-t-more"><summary>Spacing, box size and line wrap</summary>' +
				sld("vd-t-ls", "Letter spacing", Math.round((T.ls || 0) * 1000) / 10, 1, -20, 100, "%", "Space between letters, as a share of the text size (0 = the font's own)", -10, 50) +
				sld("vd-t-lh", "Line spacing", Math.round((T.lh || 1.22) * 100), 5, 60, 400, "%", "Distance from one line to the next, as a share of the text size (122% is normal)", 80, 250) +
				sld("vd-t-boxh", "Box height", T.boxH > 0 ? Math.round(T.boxH * 1000) / 10 : 0, 1, 0, 400, "%", "How tall the box is, as a share of the picture height (0 = fits the text). You can also drag the white top / bottom handles in the preview.", 0, 100) +
				'<div class="vd-f"><span>Text in the box</span>' + seg("vd-t-valign", [["top", "Top"], ["middle", "Middle"], ["bottom", "Bottom"]], T.valign || "middle", "Where the lines sit in a taller box") + "</div>" +
				'<label class="vd-chk"><input type="checkbox" id="vd-t-wrapon"' + (T.wrap > 0 ? " checked" : "") + '> Wrap long lines</label>' +
				(T.wrap > 0 ? sld("vd-t-wrap", "Box width", Math.round(T.wrap * 1000) / 10, 1, 5, 400, "%", "Lines wrap at this width (a share of the picture width). You can also drag the white side handles in the preview.", 10, 100) : "") + "</details></div>";
		}
		if (V.isBg(c)) h += bgSection(c);
		else if (c.type === "shape" && c.shape.k === "fx") h += vfxSection(c);
		else if (c.type === "shape") {
			var S = c.shape, k = S.k, isLine = k === "arrow" || k === "line", col = function (id, label, v) { return '<label class="vd-f"><span>' + label + '</span><input type="color" id="' + id + '" value="' + esc(v) + '"></label>'; };
			h += '<div class="vd-sec"><b>Shape</b><p class="vd-sub">Drag it in the preview: the white side handles change ' + (isLine ? "its length" : "its width and height") + ', a corner makes it bigger (the opposite side or corner stays put; hold Shift to grow from the centre), the round handle turns it' + (isLine ? " (to point the arrow)" : "") + '.</p><div class="vd-grid"><label class="vd-f"><span>Kind</span><select id="vd-s-k">' + V.SHAPE_KINDS.map(function (q) { return '<option value="' + q[0] + '"' + (q[0] === k ? " selected" : "") + ">" + q[1] + "</option>"; }).join("") + "</select></label>";
			if (k === "badge") h += '<label class="vd-f"><span>Number or text</span><input type="text" id="vd-s-n" maxlength="4" value="' + esc(String(S.n)) + '"></label>' + sld("vd-s-h", "Size", Math.round(S.h * 1000) / 10, 0.5, 2, 80, "%", "Diameter as a share of the picture height", 2, 150) + col("vd-s-fill", "Circle colour", S.fill || S.color) + col("vd-s-ncolor", "Number colour", S.ncolor || "#ffffff");
			else {
				h += sld("vd-s-w", isLine ? "Length" : "Width", Math.round(S.w * 1000) / 10, 0.5, 1, 400, "%", "A share of the picture width", 2, 150) + (isLine ? "" : sld("vd-s-h", "Height", Math.round(S.h * 1000) / 10, 0.5, 1, 400, "%", "A share of the picture height", 2, 150));
				if (k !== "highlight" && k !== "pixelate") h += col("vd-s-color", k === "spotlight" ? "Edge colour" : "Colour", S.color) + sld("vd-s-lw", k === "spotlight" ? "Edge width" : "Line width", Math.round(S.lw * 10000) / 100, 0.05, 0, 10, "%", "A share of the picture height" + (k === "spotlight" ? " (0 = no edge)" : ""), 0, 3);
				if (k === "arrow") h += sld("vd-s-head", "Arrow head", Math.round((S.head || 1) * 100), 10, 30, 400, "%", "", 30, 300) + '<label class="vd-f"><span>Heads</span><select id="vd-s-heads"><option value="end"' + (S.heads !== "both" ? " selected" : "") + ">One end</option><option value=\"both\"" + (S.heads === "both" ? " selected" : "") + ">Both ends</option></select></label>";
				if (k === "rect" || k === "ellipse" || k === "highlight") h += col("vd-s-fill", k === "highlight" ? "Highlight colour" : "Fill colour", S.fill || S.color) + sld("vd-s-fillop", k === "highlight" ? "See-through" : "Fill opacity", Math.round(S.fillOp * 100), 5, 0, 100, "%");
				if (k === "spotlight") h += sld("vd-s-dark", "Darken the rest", Math.round(S.dark * 100), 5, 0, 100, "%");
				if (k === "pixelate") h += sld("vd-s-px", "Block size", Math.round(S.px * 1000) / 10, 0.1, 0.3, 20, "%", "Size of the blocks as a share of the picture height: bigger hides more", 0.3, 8);
				if (k === "rect" || k === "highlight" || ((k === "spotlight" || k === "pixelate") && !S.oval)) h += sld("vd-s-round", "Rounded corners", Math.round((S.round || 0) * 100), 5, 0, 100, "%");
			}
			h += "</div><div class=\"vd-checks\">";
			if (k === "spotlight" || k === "pixelate" || k === "highlight") h += '<label><input type="checkbox" id="vd-s-oval"' + (S.oval ? " checked" : "") + "> Oval</label>";
			if (k === "rect" || k === "ellipse") h += '<label><input type="checkbox" id="vd-s-fillon"' + (S.fillOn ? " checked" : "") + "> Fill inside</label>";
			if (k !== "highlight" && k !== "pixelate" && k !== "badge") h += '<label><input type="checkbox" id="vd-s-dash"' + (S.dash ? " checked" : "") + "> Dashed</label>";
			if (k !== "highlight" && k !== "pixelate" && k !== "spotlight") h += '<label><input type="checkbox" id="vd-s-shadow"' + (S.shadow ? " checked" : "") + "> Shadow</label>";
			h += "</div></div>";
		}
		if (c.type !== "audio") {
			var rel = VE.t - c.start, ptol = 0.5 / VE.P.fps, run = c.anims && V.active(c, VE.t) ? V.animRunning(c, rel, ptol) : null, st = V.active(c, VE.t) ? V.stateAt(c, rel) : V.baseState(c);
			var ownA = !run && c.anims && V.active(c, VE.t) ? V.animEndingAt(c, rel, ptol) || ["x", "y", "scale", "rot", "op"].map(function (k) { return V.propOwner(c, rel, k, ptol); }).filter(Boolean)[0] : null;
			h += '<div class="vd-sec"><b>Position</b><p class="vd-sub">' + (run ? "The playhead is inside the animation &ldquo;" + esc(V.animName(run)) + "&rdquo;: move it to the animation's start or end to change these." : ownA ? "At the playhead: the end of &ldquo;" + esc(V.animName(ownA)) + "&rdquo;. Changes here (or dragging in the preview) move where that animation ends." : "Or drag it in the preview: a corner resizes while the opposite corner stays put (hold Shift to resize from the centre), the round handle turns it.") + '</p><fieldset class="vd-fs"' + (run ? " disabled" : "") + '>' + sld("vd-i-x", "Left / right", Math.round(st.x * 1000) / 10, 0.5, -500, 500, "%", "", -50, 150) + sld("vd-i-y", "Up / down", Math.round(st.y * 1000) / 10, 0.5, -500, 500, "%", "", -50, 150) + sld("vd-i-scale", "Size", Math.round(st.scale * 1000) / 10, 1, 1, 4000, "%", "", 5, 300) + sld("vd-i-rot", "Turn", Math.round(st.rot * 10) / 10, 1, -3600, 3600, "°", "", -180, 180) + sld("vd-i-op", "Opacity", Math.round(st.op * 100), 5, 0, 100, "%");
			if (!V.isGfx(c)) h += '<div class="vd-grid">' + num("vd-i-cl", "Crop left", Math.round(st.cl * 1000) / 10, 0.5, 0, 95, "%") + num("vd-i-cr", "Crop right", Math.round(st.cr * 1000) / 10, 0.5, 0, 95, "%") + num("vd-i-ct", "Crop top", Math.round(st.ct * 1000) / 10, 0.5, 0, 95, "%") + num("vd-i-cb", "Crop bottom", Math.round(st.cb * 1000) / 10, 0.5, 0, 95, "%") + "</div>";
			h += "</fieldset>";
			h += '<div class="vd-row"><button type="button" class="vd-btn vd-sm" data-pos="center">Centre</button><button type="button" class="vd-btn vd-sm" data-pos="fit">Fit the frame</button>' + (!V.isGfx(c) ? '<button type="button" class="vd-btn vd-sm" data-pos="fill">Fill the frame</button><button type="button" class="vd-btn vd-sm" data-pos="pip">Corner (picture in picture)</button>' : "") + "</div></div>";
		}
		if (isPic(c)) h += pxSection(c);
		if (c.type !== "audio" && c.type !== "text" && c.type !== "shape") h += asciiSection(c);
		if ((c.type === "video" || isPic(c)) && !V.isGroup(c)) h += cursorSection(c);
		if (c.type !== "audio") h += animSection(c);
		if (V.isGroup(c)) { h += groupSound(c); var gsnd = soundsIn([c]); if (gsnd.length) h += soundSection(gsnd, c); }
		h += linkSection(c);
		if (VE.hasSound(c)) h += soundSection([c]);
		h += '<div class="vd-row vd-acts"><button type="button" class="vd-btn vd-sm" data-ca="split">Split at playhead</button><button type="button" class="vd-btn vd-sm" data-ca="dup">Duplicate</button><button type="button" class="vd-btn vd-sm" data-ca="del">Delete</button></div>';
		insp.innerHTML = h; INSP_LIVE = {}; bindInsp(c); bindLink(c); bindAnims(c); if (V.isGroup(c)) { bindGroup(c); var gs2 = soundsIn([c]); if (gs2.length) bindSound(gs2); } wireRanges();
	}
	// a group: its name, open / ungroup, and its volume (it multiplies the sound of everything inside)
	function groupSection(c) {
		return '<div class="vd-sec vd-gsec"><b>Group</b><label class="vd-f vd-wide"><span>Name</span><input type="text" id="vd-g-name" maxlength="60" value="' + esc(c.name || "Group") + '"></label>' +
			'<p class="vd-sub">One clip on one layer that holds its own layers. Move, trim, split, fade and animate it like any clip: what is inside goes along. Trimming hides part of it, nothing inside is deleted.</p>' +
			'<div class="vd-row"><button type="button" class="vd-btn vd-sm vd-primary" id="vd-g-open">&#9635; Open the group</button><button type="button" class="vd-btn vd-sm" id="vd-g-ungrp">Ungroup</button></div></div>';
	}
	function groupSound(c) {
		var db = Math.round(V.db(c.vol == null ? 1 : c.vol) * 10) / 10;
		return '<div class="vd-sec"><b>Sound of the group</b><label class="vd-f vd-wide"><span>Volume <output id="vd-g-volout">' + (isFinite(db) ? (db > 0 ? "+" : "") + db + " dB" : "off") + '</output></span><input type="range" id="vd-g-vol" min="-40" max="20" step="0.5" value="' + (isFinite(db) ? db : -40) + '"></label><div class="vd-checks"><label><input type="checkbox" id="vd-g-mute"' + (c.mute ? " checked" : "") + '> Mute the whole group</label></div><p class="vd-sub">Changes the sound of every clip inside. To change one of them, open the group.</p></div>';
	}
	function bindGroup(c) {
		var nm = $("vd-g-name"); if (nm) nm.addEventListener("change", function () { c.name = nm.value.trim().slice(0, 60) || "Group"; VE.commit("Rename group"); });
		var op = $("vd-g-open"); if (op) op.onclick = function () { VE.enterGroup(c.id); };
		var ug = $("vd-g-ungrp"); if (ug) ug.onclick = function () { VE.ungroupSel([c]); };
		var vol = $("vd-g-vol"), out = $("vd-g-volout");
		if (vol) {
			vol.addEventListener("input", function () { var d = +vol.value; c.vol = d <= -40 ? 0 : V.fromDb(d); if (out) out.textContent = d <= -40 ? "off" : (d > 0 ? "+" : "") + d + " dB"; if (VE.preview.sync) VE.preview.sync(); });
			vol.addEventListener("change", function () { VE.commit("Group volume"); });
			vol.addEventListener("dblclick", function () { c.vol = 1; VE.commit("Group volume"); });
		}
		var mu = $("vd-g-mute"); if (mu) mu.onchange = function () { c.mute = mu.checked; VE.commit(c.mute ? "Mute group" : "Unmute group"); };
	}
	// the clips with sound in a selection, the ones inside selected groups too (a group's own Clean up works on them)
	function soundsIn(sel) { var out = []; sel.forEach(function (c) { if (V.isGroup(c)) V.allClips(c.sub).forEach(function (q) { if (VE.hasSound(q) && out.indexOf(q) < 0) out.push(q); }); else if (VE.hasSound(c) && out.indexOf(c) < 0) out.push(c); }); return out; }
	// grp = the group these clips are in: only the Clean up part (noise removal, loudness), worded for the group
	function soundSection(list, grp) {
		var c = list[0], db = Math.round(V.db(c.vol == null ? 1 : c.vol) * 10) / 10;
		if (grp) return groupClean(list, grp);
		var h = '<div class="vd-sec"><b>Sound</b>';
		if (list.length === 1) h += '<label class="vd-f vd-wide"><span>Volume <output id="vd-volout">' + (isFinite(db) ? (db > 0 ? "+" : "") + db + " dB" : "off") + '</output></span><input type="range" id="vd-i-vol" min="-40" max="20" step="0.5" value="' + (isFinite(db) ? db : -40) + '"></label><div class="vd-checks"><label><input type="checkbox" id="vd-i-mute"' + (c.mute ? " checked" : "") + "> Mute this clip</label></div>";
		var chv = list.every(function (x) { return (x.ch || "") === (c.ch || ""); }) ? (c.ch || "") : null;
		h += '<label class="vd-f vd-wide"><span>Plays in</span><select id="vd-i-ch">' + (chv == null ? '<option value="*" selected>(mixed)</option>' : "") + V.CHANNELS.map(function (q) { return '<option value="' + q[0] + '"' + (chv === q[0] ? " selected" : "") + ">" + esc(q[1]) + "</option>"; }).join("") + '</select></label>' +
			'<div class="vd-row"><button type="button" class="vd-btn vd-sm" id="vd-i-ear" title="Finds clips whose sound is only in the left or right ear and plays that side in both">Fix sound in one ear</button></div>';
		h += "</div>" + fxSection(list) + '<div class="vd-sec"><b>Clean up</b>';
		var cleaned = list.filter(function (x) { return x.clean && x.clean.key; }).length;
		h += '<div class="vd-clean"><div class="vd-grid"><label class="vd-f"><span>Noise removal</span><select id="vd-dn-model"><option value="auto">Automatic (best available)</option><option value="deepfilter">DeepFilterNet (AI, best)</option><option value="rnnoise">RNNoise (AI, fast)</option><option value="spectral">Spectral (no download)</option></select></label>' + "</div>" + sld("vd-dn-str", "Strength", Math.round((UI.dnStr == null ? 1 : UI.dnStr) * 100), 5, 0, 100, "%") + "<label class=\"vd-f\" title=\"Voice sounds thin or muffled after cleaning? (Common when the person is far from the microphone.) This mixes some of the original sound back in, only while someone is talking. The quiet gaps between words stay clean.\"><span>Mix the original voice back in</span><select id=\"vd-dn-keep\">" + V.KEEP_VOICE.map(function (q) { return "<option value=\"" + q[0] + "\"" + ((UI.dnKeep || 0) === q[0] ? " selected" : "") + ">" + q[1] + "</option>"; }).join("") + "</select></label>" +
			'<div class="vd-row"><button type="button" class="vd-btn vd-sm' + (cleaning ? "" : " vd-primary") + '" id="vd-dn-go" data-label="Remove noise' + (list.length > 1 ? " (" + list.length + " clips)" : "") + '">' + (cleaning ? "Cancel" : "Remove noise" + (list.length > 1 ? " (" + list.length + " clips)" : "")) + "</button>" + (cleaned ? '<button type="button" class="vd-btn vd-sm" id="vd-dn-off">Use the original sound</button>' : "") + '</div><p class="vd-sub" id="vd-dn-st">' + (cleaning && dnLastSt ? esc(dnLastSt) : cleaned ? (list.length > 1 ? cleaned + " of " + list.length + " clips have" : "This clip has") + " noise removed (" + esc((c.clean && c.clean.model) || "") + ")." : "Takes out hum, hiss and room noise. The first time, the AI model downloads (a few MB).") + "</p></div>";
		h += '<div class="vd-clean"><div class="vd-grid"><label class="vd-f"><span>Normalize loudness to</span><select id="vd-ln-tgt">' + [[-14, "-14 LUFS (YouTube, loud)"], [-16, "-16 LUFS (videos, podcasts)"], [-19, "-19 LUFS (quieter)"], [-23, "-23 LUFS (TV, EBU R128)"]].map(function (q) { return '<option value="' + q[0] + '"' + ((UI.lnTgt || -16) === q[0] ? " selected" : "") + ">" + q[1] + "</option>"; }).join("") + '</select></label></div><div class="vd-row"><button type="button" class="vd-btn vd-sm" id="vd-ln-go">Normalize loudness' + (list.length > 1 ? " (" + list.length + " clips)" : "") + '</button></div><p class="vd-sub" id="vd-ln-st">' + (c.lufs != null ? "Set to " + c.lufs + " LUFS." : "Sets the volume so the clip is as loud as the target, never clipping.") + "</p></div>" + (list.length === 1 ? '<div class="vd-row"><button type="button" class="vd-btn vd-sm" id="vd-cmp-go" title="See and hear the original and the edited sound one above the other">&#8645; Compare before / after</button></div>' : "") + "</div>";
		return h;
	}
	function groupClean(list, g) {
		var cleaned = list.filter(function (x) { return x.clean && x.clean.key; }).length, n = list.length, what = n + " sound clip" + (n === 1 ? "" : "s") + " inside";
		var h = fxSection(list).replace("<b>Audio effects</b>", "<b>Audio effects for the group&rsquo;s sound</b>").replace("your files are not changed.</p>", "your files are not changed. Set here, they go on each of the " + what + " " + esc(g.name || "the group") + ", so each voice is evened out on its own.</p>") + '<div class="vd-sec"><b>Clean up the group&rsquo;s sound</b><p class="vd-sub">Works on the ' + what + " " + esc(g.name || "the group") + ". Each one is cleaned on its own, so every voice and room gets its own noise profile.</p>";
		h += '<div class="vd-clean"><div class="vd-grid"><label class="vd-f"><span>Noise removal</span><select id="vd-dn-model"><option value="auto">Automatic (best available)</option><option value="deepfilter">DeepFilterNet (AI, best)</option><option value="rnnoise">RNNoise (AI, fast)</option><option value="spectral">Spectral (no download)</option></select></label></div>' + sld("vd-dn-str", "Strength", Math.round((UI.dnStr == null ? 1 : UI.dnStr) * 100), 5, 0, 100, "%") + "<label class=\"vd-f\" title=\"Voice sounds thin or muffled after cleaning? (Common when the person is far from the microphone.) This mixes some of the original sound back in, only while someone is talking. The quiet gaps between words stay clean.\"><span>Mix the original voice back in</span><select id=\"vd-dn-keep\">" + V.KEEP_VOICE.map(function (q) { return "<option value=\"" + q[0] + "\"" + ((UI.dnKeep || 0) === q[0] ? " selected" : "") + ">" + q[1] + "</option>"; }).join("") + "</select></label>" +
			'<div class="vd-row"><button type="button" class="vd-btn vd-sm' + (cleaning ? "" : " vd-primary") + '" id="vd-dn-go" data-label="Remove noise (' + what + ')">' + (cleaning ? "Cancel" : "Remove noise (" + what + ")") + "</button>" + (cleaned ? '<button type="button" class="vd-btn vd-sm" id="vd-dn-off">Use the original sound</button>' : "") + '</div><p class="vd-sub" id="vd-dn-st">' + (cleaning && dnLastSt ? esc(dnLastSt) : cleaned ? cleaned + " of " + n + " have noise removed." : "Takes out hum, hiss and room noise. The first time, the AI model downloads (a few MB).") + "</p></div>";
		h += '<div class="vd-clean"><div class="vd-grid"><label class="vd-f"><span>Normalize loudness to</span><select id="vd-ln-tgt">' + [[-14, "-14 LUFS (YouTube, loud)"], [-16, "-16 LUFS (videos, podcasts)"], [-19, "-19 LUFS (quieter)"], [-23, "-23 LUFS (TV, EBU R128)"]].map(function (q) { return '<option value="' + q[0] + '"' + ((UI.lnTgt || -16) === q[0] ? " selected" : "") + ">" + q[1] + "</option>"; }).join("") + '</select></label></div><div class="vd-row"><button type="button" class="vd-btn vd-sm" id="vd-ln-go">Normalize loudness (' + what + ')</button></div><p class="vd-sub" id="vd-ln-st">Sets each clip inside to the target loudness, never clipping. The group&rsquo;s own volume still applies on top.</p></div></div>';
		return h;
	}
	function renderMulti(sel) {
		var snd = soundsIn(sel);
		var h = "<h3>" + sel.length + ' clips selected</h3><p class="vd-sub">Shift- or Ctrl-click clips to add or remove them.</p>';
		if (snd.length) h += soundSection(snd);
		if (readAnim() && sel.some(function (c) { return c.type !== "audio"; })) h += '<div class="vd-sec"><b>Animations</b><p class="vd-sub">Copied: ' + esc(anWords(readAnim())) + '. Paste on all of these clips:</p><div class="vd-row">' + anPasteBtns() + "</div></div>";
		h += '<div class="vd-row vd-acts"><button type="button" class="vd-btn vd-sm vd-primary" id="vd-grpbtn">&#9635; Group them</button><button type="button" class="vd-btn vd-sm" data-ca="split">Split at playhead</button><button type="button" class="vd-btn vd-sm" data-ca="dup">Duplicate</button><button type="button" class="vd-btn vd-sm" data-ca="del">Delete</button></div>';
		insp.innerHTML = h; INSP_LIVE = {}; bindAnPaste(); var gb = $("vd-grpbtn"); if (gb) { if (sel.every(V.isGroup)) { gb.innerHTML = "Ungroup"; gb.classList.remove("vd-primary"); gb.onclick = function () { VE.ungroupSel(); }; } else gb.onclick = function () { VE.groupSel(); }; } bindSound(snd); bindActs(); wireRanges();
	}
	function renderProject() {
		var p = VE.P, d = V.duration(p);
		var h = '<h3>Project</h3><p class="vd-sub">' + p.clips.length + " clip" + (p.clips.length === 1 ? "" : "s") + " · " + V.tc(d, p.fps) + "</p>";
		h += '<div class="vd-sec"><b>Picture size</b><div class="vd-grid">' + num("vd-p-w", "Width", p.w, 2, 16, 7680, "px") + num("vd-p-h", "Height", p.h, 2, 16, 4320, "px") + "</div>";
		var bin0 = VE.bin.filter(function (m) { return m.kind === "video" && m.w; })[0];
		h += '<div class="vd-row vd-wrap">' + V.CANVAS_PRESETS.map(function (s) { return '<button type="button" class="vd-btn vd-sm" data-size="' + s[0] + '"' + (p.w + "x" + p.h === s[0] ? ' aria-pressed="true"' : "") + ">" + s[1] + "</button>"; }).join("") + (bin0 ? '<button type="button" class="vd-btn vd-sm" data-size="' + (Math.round(bin0.w / 2) * 2) + "x" + (Math.round(bin0.h / 2) * 2) + '">Like ' + esc(bin0.name.slice(0, 18)) + " (" + bin0.w + "×" + bin0.h + ")</button>" : "") + "</div>";
		h += '<div class="vd-grid"><label class="vd-f"><span>Frame rate</span><select id="vd-p-fps">' + [24, 25, 29.97, 30, 50, 60].map(function (f) { return '<option value="' + f + '"' + (Math.abs(p.fps - f) < 0.01 ? " selected" : "") + ">" + f + " fps</option>"; }).join("") + (([24, 25, 29.97, 30, 50, 60].some(function (f) { return Math.abs(p.fps - f) < 0.01; })) ? "" : '<option selected value="' + p.fps + '">' + p.fps + " fps</option>") + '</select></label><label class="vd-f"><span>Canvas colour</span><input type="color" id="vd-p-bg" value="' + esc(p.bg) + '"></label></div></div>';
		var nsrc = p.clips.filter(V.hasSource).length;
		if (nsrc) h += '<div class="vd-sec"><b>Source times</b><p class="vd-sub">Where each video and sound clip begins and ends in its file (handy after splitting a long recording into parts).</p><ol class="vd-srclist">' + V.sourceList(p, clipName).slice(0, 40).map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") + "</ol>" + (nsrc > 40 ? '<p class="vd-sub">… and ' + (nsrc - 40) + " more (all of them are copied).</p>" : "") + '<div class="vd-row"><button type="button" class="vd-btn vd-sm" id="vd-p-scopy">Copy the list</button></div></div>';
		h += '<div class="vd-sec"><b>Start here</b><ol class="vd-steps"><li>Import videos, sound and pictures (or drop them in).</li><li>Drag them onto the timeline, or select several and press <i>Add selected in order</i> to join them.</li><li>Click a clip to trim, split (S), fade, move or clean up its sound here.</li><li>Press <i>Export MP4</i>.</li></ol><p class="vd-sub">Your work is saved in this browser as you go.</p></div>';
		insp.innerHTML = h;
		function setSize(w, hh) { VE.setCanvas(w, hh); }
		$("vd-p-w").onchange = function () { setSize(+this.value || p.w, p.h); }; $("vd-p-h").onchange = function () { setSize(p.w, +this.value || p.h); };
		insp.querySelectorAll("[data-size]").forEach(function (b) { b.onclick = function () { var s = b.getAttribute("data-size").split("x"); setSize(+s[0], +s[1]); }; });
		$("vd-p-fps").onchange = function () { p.fps = +this.value; VE.commit("Frame rate"); };
		$("vd-p-bg").onchange = function () { p.bg = this.value; VE.commit("Canvas colour"); };
		if ($("vd-p-scopy")) $("vd-p-scopy").onclick = copyAllSources;
	}
	var INSP_LIVE = {};
	// every slider drives its number box: live while dragging (preview redrawn, no undo step), one undo step on release
	function bindAscii(c) {
		var A = function () { c.ascii = Object.assign({ on: true, cols: 100, set: "standard", color: "mono" }, c.ascii || {}); return c.ascii; };
		var ck = insp.querySelector("#vd-a-on"); if (!ck) return;
		ck.onchange = function () { A().on = ck.checked; if (ck.checked) loadAscii(); VE.commit(ck.checked ? "ASCII art look" : "No ASCII look"); renderInsp(); };
		var cols = insp.querySelector("#vd-a-cols");
		if (cols) { INSP_LIVE["vd-a-cols"] = [function (v) { A().cols = V.clamp(Math.round(v), 20, 300); }, "Letters across"]; cols.onchange = function () { var v = parseFloat(cols.value); if (!isFinite(v)) return renderInsp(); A().cols = V.clamp(Math.round(v), 20, 300); VE.commit("Letters across"); }; }
		var st = insp.querySelector("#vd-a-set"); if (st) st.onchange = function () { A().set = st.value; VE.commit("ASCII letters"); };
		insp.querySelectorAll("#vd-a-color [data-v]").forEach(function (b) { b.onclick = function () { A().color = b.getAttribute("data-v"); VE.commit("ASCII colours"); renderInsp(); }; });
		[["vd-a-inv", "invert"], ["vd-a-scan", "scan"]].forEach(function (q) { var b = insp.querySelector("#" + q[0]); if (b) b.onclick = function () { A()[q[1]] = !A()[q[1]]; VE.commit("ASCII look"); renderInsp(); }; });
	}
	/* cursor effects of a screen recording + auto zoom on clicks (V.cfxOf / V.autoZoomPlan in lib.js, drawn by the compositor) */
	function cursorSection(c) {
		var m = VE.media(c.media), rec = m && m.cur, d = V.curData(rec, c.mk), o = V.cfxOf(c, d), nk = d ? d.k.length / 4 : 0, nm = (c.mk || []).length, marking = P.marking === c.id;
		var h = '<div class="vd-sec" id="vd-cfxsec"><b>Cursor &amp; clicks</b>';
		h += '<p class="vd-sub">' + (rec ? "Recorded with the cursor: " + (rec.p.length / 3) + " positions, " + (rec.k.length / 4) + " click" + (rec.k.length === 4 ? "" : "s") + "." : "No cursor data in this file (MES Notes records it with &ldquo;This notes page&rdquo;). Mark the clicks yourself: play the video and click where the cursor clicks.") + (nm ? " Marked by hand: " + nm + "." : "") + "</p>";
		h += '<div class="vd-row"><button type="button" class="vd-btn vd-sm' + (marking ? " vd-primary" : "") + '" id="vd-cf-mark" aria-pressed="' + marking + '">' + (marking ? "&#10003; Marking clicks (Esc stops)" : "&#9673; Mark clicks on the preview") + "</button>" + (nm ? '<button type="button" class="vd-btn vd-sm" id="vd-cf-undo">Remove the last marked</button><button type="button" class="vd-btn vd-sm" id="vd-cf-clear">Remove all marked</button>' : "") + "</div>";
		if (!d) return h + "</div>";
		h += '<label class="vd-chk"><input type="checkbox" id="vd-cf-on"' + (o.on ? " checked" : "") + "> Show cursor effects</label>";
		if (o.on) {
			h += '<div class="vd-row">' + (d.p.length ? tog("vd-cf-hl", "Highlight", o.hl, "A soft circle where the cursor is") : "") + tog("vd-cf-rip", "Click rings", o.ripple, "A ring grows where it clicks") + (d.p.length ? tog("vd-cf-cur", "Big cursor", o.cursor, "Draw our own bigger cursor (best when the recording hid the real one)") + tog("vd-cf-sm", "Smooth", o.smooth, "Glide instead of following every shake of the hand") + tog("vd-cf-idle", "Hide when still", o.idle, "Fade the highlight out when the cursor rests") : "") + "</div>";
			h += sld("vd-cf-size", "Size", Math.round(o.size * 100), 5, 30, 400, "%", "", 30, 300);
			h += '<div class="vd-f"><span>Colour</span><div class="vd-swr" role="group" aria-label="Effect colour">' + V.CFX_COLORS.map(function (q) { return '<button type="button" data-cfc="' + q + '" style="background:' + q + '" aria-label="' + q + '" aria-pressed="' + (o.color === q) + '"></button>'; }).join("") + '<label class="vd-swc" title="Any colour"><input type="color" id="vd-cf-col" value="' + o.color + '" aria-label="Any colour"></label></div></div>';
		}
		if (nk) {
			var az = UI.az || 2, nz = (c.anims || []).filter(function (a) { return a.kind === "autozoom"; }).length;
			h += '<p class="vd-sub"><b>Auto zoom on clicks</b>: zooms in a little before each click, pans to the next one, zooms out after. Makes ordinary animations you can change or delete afterwards.</p>';
			h += '<div class="vd-f"><span>Zoom</span>' + seg("vd-cf-az", [["1.5", "1.5×"], ["2", "2×"], ["2.5", "2.5×"], ["3", "3×"]], String(az), "How far to zoom in") + "</div>";
			h += '<div class="vd-row"><button type="button" class="vd-btn vd-sm vd-primary" id="vd-cf-zoom">' + (nz ? "Make the auto zooms again" : "&#8853; Auto zoom on clicks") + "</button>" + (nz ? '<button type="button" class="vd-btn vd-sm" id="vd-cf-unzoom">Remove auto zooms (' + nz + ")</button>" : "") + "</div>";
		}
		return h + "</div>";
	}
	function bindCursor(c) {
		var sec = insp.querySelector("#vd-cfxsec"); if (!sec) return;
		var F = function () { var m = VE.media(c.media), d = V.curData(m && m.cur, c.mk); c.cfx = Object.assign({}, V.cfxOf(c, d), c.cfx || {}); return c.cfx; };
		function on(id, fn) { var el = sec.querySelector("#" + id); if (el) el.onclick = fn; }
		on("vd-cf-mark", function () { if (P.marking === c.id) P.setMarking(null); else { P.setMarking(c.id); if (!V.active(c, VE.t)) P.seek(c.start); toast("Click on the preview where the cursor clicks. Play the video and click along, or move the playhead and click. Esc stops.", 6000); } renderInsp(); });
		on("vd-cf-undo", function () { if (!c.mk || !c.mk.length) return; var near = c.mk.slice().sort(function (a, b) { return Math.abs(a[0] / 1000 - V.srcAt(c, VE.t)) - Math.abs(b[0] / 1000 - V.srcAt(c, VE.t)); })[0]; c.mk = c.mk.filter(function (q) { return q !== near; }); if (!c.mk.length) c.mk = null; VE.commit("Remove a marked click"); });
		on("vd-cf-clear", function () { c.mk = null; VE.commit("Remove marked clicks"); });
		var ck = sec.querySelector("#vd-cf-on"); if (ck) ck.onchange = function () { F().on = ck.checked; VE.commit(ck.checked ? "Cursor effects" : "No cursor effects"); };
		[["vd-cf-hl", "hl"], ["vd-cf-rip", "ripple"], ["vd-cf-cur", "cursor"], ["vd-cf-sm", "smooth"], ["vd-cf-idle", "idle"]].forEach(function (q) { on(q[0], function () { var f = F(); f[q[1]] = !f[q[1]]; VE.commit("Cursor effects"); }); });
		var sz = sec.querySelector("#vd-cf-size");
		if (sz) { INSP_LIVE["vd-cf-size"] = [function (v) { F().size = V.clamp(v / 100, 0.3, 4); }, "Cursor effect size"]; sz.onchange = function () { var v = parseFloat(sz.value); if (!isFinite(v)) return renderInsp(); F().size = V.clamp(v / 100, 0.3, 4); VE.commit("Cursor effect size"); }; }
		sec.querySelectorAll("[data-cfc]").forEach(function (b) { b.onclick = function () { F().color = b.getAttribute("data-cfc"); VE.commit("Cursor effect colour"); }; });
		var col = sec.querySelector("#vd-cf-col"); if (col) col.onchange = function () { F().color = col.value; VE.commit("Cursor effect colour"); };
		sec.querySelectorAll("#vd-cf-az [data-v]").forEach(function (b) { b.onclick = function () { UI.az = +b.getAttribute("data-v"); saveUI(); renderInsp(); }; });
		on("vd-cf-zoom", function () { VE.autoZoom(c); });
		on("vd-cf-unzoom", function () { var L = (c.anims || []).filter(function (a) { return a.kind !== "autozoom"; }); c.anims = L.length ? L : null; VE.commit("Remove auto zooms"); });
	}
	// make the auto zoom animations of clip c from its clicks (recorded + marked); replaces earlier auto zooms
	VE.autoZoom = function (c, quiet) {
		var m = VE.media(c.media), d = V.curData(m && m.cur, c.mk);
		if (!m || !m.w || !d || !d.k.length) { if (!quiet) toast("This clip has no clicks yet: mark them first (properties on the right: Cursor & clicks)."); return 0; }
		var o = { zoom: UI.az || 2 }, plan = V.autoZoomPlan(d, c, o), an = V.autoZoomAnims(plan, c, m.w, m.h, VE.P.w, VE.P.h, o);
		if (!an.length) { if (!quiet) toast("None of the clicks are inside the part of the file this clip shows."); return 0; }
		c.anims = V.withAutoZoom(c, an); VE.commit("Auto zoom on clicks");
		if (!quiet) toast("Auto zoom: " + plan.length + " zoom" + (plan.length === 1 ? "" : "s") + " on " + (d.k.length / 4) + " click" + (d.k.length === 4 ? "" : "s") + ". They are animations on the clip now: drag their arrows on the timeline or move the clip at their ends to change them.", 7000);
		return an.length;
	};
	// /main_js/ascii-art.js (window.MESAscii) loads after the page; the preview redraws once it is there
	var asciiLoading = null;
	function loadAscii() {
		if (window.MESAscii) return Promise.resolve();
		if (!asciiLoading) asciiLoading = new Promise(function (ok) { var sc = document.createElement("script"); sc.src = "/main_js/ascii-art.js?v=1"; sc.onload = function () { ok(); try { VE.preview.draw(); } catch (e) { /* not ready */ } if (VE.selected().length) renderInsp(); }; sc.onerror = function () { asciiLoading = null; ok(); }; document.head.appendChild(sc); });
		return asciiLoading;
	}
	VE.loadAscii = loadAscii;
	VE.on("cursor", function (m) { if (VE.selected().length) renderInsp(); toast(m.name + " was recorded with the cursor: its clips get a highlight and click rings. Select a clip for Auto zoom on clicks (Cursor & clicks, on the right).", 7000); });
	VE.on("marking", function () { if (VE.selected().length) renderInsp(); });
	setTimeout(loadAscii, 1200);
	function wireRanges() {
		insp.querySelectorAll(".vd-rng[data-for]").forEach(function (r) {
			var id = r.getAttribute("data-for"), n = $(id); if (!n) return;
			n.addEventListener("input", function () { var v = parseFloat(n.value); if (isFinite(v)) r.value = v; });
			r.addEventListener("input", function () {
				n.value = r.value; var f = INSP_LIVE[id];
				if (f) { f[0](parseFloat(r.value)); VE.preview.draw(); }
			});
			r.addEventListener("change", function () { var f = INSP_LIVE[id]; if (f) VE.commit(f[1]); else n.dispatchEvent(new Event("change", { bubbles: true })); });
		});
	}
	function bindInsp(c) {
		function on(id, ev, fn) { var el = $(id); if (el) el.addEventListener(ev, fn); }
		on("vd-cmp-go", "click", function () { VE.compareSound(c); });
		// source times: typing a new begin / end trims the clip in place (its start on the timeline stays put)
		function setSrc(id, which) {
			var el = $(id); if (!el) return;
			el.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); el.blur(); } else if (e.key === "Escape") { el.value = V.tc(which === "in" ? c.in : c.out, VE.P.fps); el.blur(); } e.stopPropagation(); });
			el.addEventListener("change", function () {
				var cur = which === "in" ? c.in : c.out, v = V.parseGoto(el.value, VE.P.fps, cur);
				if (v == null) { toast("Type a time like 1:02:03;15, 263 (seconds) or 4m23s."); return renderInsp(); }
				var sp = c.speed || 1, min = sp / VE.P.fps, md = VE.mediaDur(c), nIn = c.in, nOut = c.out;
				if (which === "in" ? v >= c.out - min : v <= c.in + min) { toast(which === "in" ? "The begin has to be before the end (" + V.tc(c.out, VE.P.fps) + ")." : "The end has to be after the begin (" + V.tc(c.in, VE.P.fps) + ")."); return renderInsp(); }
				if (which === "in") nIn = V.clamp(v, 0, c.out - min); else nOut = V.clamp(v, c.in + min, md < Infinity ? md : Infinity);
				var ign = {}; ign[c.id] = 1;
				if (!V.canPlace(VE.P, c.track, c.start, (nOut - nIn) / sp, ign)) { toast("That makes the clip run into the next clip on its track. Move that clip first."); return renderInsp(); }
				if (Math.abs(nIn - v) > 1e-6 && which === "in" || Math.abs(nOut - v) > 1e-6 && which === "out") toast("The file only goes from 0:00;00 to " + V.tc(md, VE.P.fps) + ": used the nearest time.");
				c.in = nIn; c.out = nOut; c.fin = Math.min(c.fin || 0, V.dur(c)); c.fout = Math.min(c.fout || 0, V.dur(c));
				VE.commit(which === "in" ? "Source begin" : "Source end");
			});
		}
		setSrc("vd-i-sin", "in"); setSrc("vd-i-sout", "out");
		on("vd-i-scopy", "click", function () { copyText(clipName(c) + ": " + V.srcText(c, VE.P.fps), "Copied: " + V.srcText(c, VE.P.fps)); });
		on("vd-i-scopyall", "click", copyAllSources);
		var liveFn = INSP_LIVE = {};
		function setNum(id, fn, label) { liveFn[id] = [fn, label]; on(id, "change", function () { var v = parseFloat(this.value); if (!isFinite(v)) return renderInsp(); fn(v); VE.commit(label); }); }
		setNum("vd-i-start", function (v) { var s = Math.max(0, v); if (V.canPlace(VE.P, c.track, s, V.dur(c), (function () { var o = {}; o[c.id] = 1; return o; })())) c.start = s; else toast("There is no room there on this layer."); }, "Move");
		setNum("vd-i-dur", function (v) { var r = V.trim(c, "r", c.start + Math.max(0.05, v), { mediaDur: VE.mediaDur(c), hi: nextStart(c), minDur: 1 / VE.P.fps }); Object.assign(c, r); }, "Length");
		setNum("vd-i-fin", function (v) { c.fin = V.clamp(v, 0, V.dur(c)); }, "Fade in"); setNum("vd-i-fout", function (v) { c.fout = V.clamp(v, 0, V.dur(c)); }, "Fade out");
		setNum("vd-i-xin", function (v) { var prev = V.prevTouching(VE.P, c); c.xin = prev ? V.clamp(v, 0, Math.min(V.dur(prev), V.dur(c))) : 0; if (!prev && v > 0) toast("Put this clip right after another clip on the same track first."); }, "Cross-fade");
		on("vd-i-speed", "change", function () { var s = +this.value, d = V.dur(c), endS = c.in + d * s; c.speed = s; var md = VE.mediaDur(c); c.out = Math.min(md, endS); var ign = {}; ign[c.id] = 1; if (!V.canPlace(VE.P, c.track, c.start, V.dur(c), ign)) { var hi = nextStart(c); if (hi < Infinity) c.out = c.in + (hi - c.start) * s; } VE.commit("Speed"); });
		// position values are the ones seen at the playhead: at an animation's end they change that animation, else the clip itself
		function setP(k, v) { if (V.active(c, VE.t)) V.setPropAt(c, VE.t - c.start, k, v, 0.5 / VE.P.fps); else { var b = V.baseState(c); b[k] = v; V.setBase(c, b); } }
		setNum("vd-i-x", function (v) { setP("x", v / 100); }, "Position"); setNum("vd-i-y", function (v) { setP("y", v / 100); }, "Position"); setNum("vd-i-scale", function (v) { setP("scale", V.clamp(v / 100, 0.01, 40)); }, "Size"); setNum("vd-i-op", function (v) { setP("op", V.clamp(v / 100, 0, 1)); }, "Opacity");
		setNum("vd-i-rot", function (v) { setP("rot", V.clamp(v, -3600, 3600)); }, "Turn");
		["l", "r", "t", "b"].forEach(function (k) { setNum("vd-i-c" + k, function (v) { setP("c" + k, V.clamp(v / 100, 0, 0.95)); }, "Crop"); });
		bindAscii(c); bindPx(c); bindCursor(c);
		insp.querySelectorAll("[data-pos]").forEach(function (b) { b.onclick = function () { var a = b.getAttribute("data-pos"), m = VE.media(c.media); c.x = 0.5; c.y = 0.5; if (a === "fit") c.scale = 1; if (a === "fill" && m && m.w) c.scale = Math.max(VE.P.w / m.w, VE.P.h / m.h) / Math.min(VE.P.w / m.w, VE.P.h / m.h); if (a === "pip") { c.scale = 0.3; c.x = 0.82; c.y = 0.8; } if (a === "center" && c.type === "text") c.y = 0.5; VE.commit("Position"); }; });
		if (V.isBg(c)) bindBg(c, setNum, on);
		else if (c.type === "shape" && c.shape.k === "fx") bindVfx(c, setNum, on);
		else if (c.type === "shape") {
			var S = c.shape, sl = function () { VE.preview.draw(); };
			on("vd-s-k", "change", function () { S.k = this.value; if (S.k === "badge" && !S.fill) S.fill = S.color; VE.commit("Shape kind"); });
			setNum("vd-s-w", function (v) { S.w = V.clamp(v / 100, 0.005, 4); }, "Shape size"); setNum("vd-s-h", function (v) { S.h = V.clamp(v / 100, 0.005, 4); }, "Shape size");
			setNum("vd-s-lw", function (v) { S.lw = V.clamp(v / 100, 0, 0.1); }, "Line width"); setNum("vd-s-head", function (v) { S.head = V.clamp(v / 100, 0.3, 4); }, "Arrow head");
			setNum("vd-s-fillop", function (v) { S.fillOp = V.clamp(v / 100, 0, 1); }, "Fill opacity"); setNum("vd-s-dark", function (v) { S.dark = V.clamp(v / 100, 0, 1); }, "Spotlight");
			setNum("vd-s-px", function (v) { S.px = V.clamp(v / 100, 0.003, 0.2); }, "Block size"); setNum("vd-s-round", function (v) { S.round = V.clamp(v / 100, 0, 1); }, "Rounded corners");
			on("vd-s-heads", "change", function () { S.heads = this.value; VE.commit("Arrow heads"); });
			on("vd-s-n", "input", function () { S.n = this.value; sl(); }); on("vd-s-n", "change", function () { VE.commit("Badge number"); });
			["color", "fill", "ncolor"].forEach(function (kk) { on("vd-s-" + kk, "input", function () { S[kk] = this.value; sl(); }); on("vd-s-" + kk, "change", function () { VE.commit("Shape colour"); }); });
			["oval", "fillon", "dash", "shadow"].forEach(function (kk) { on("vd-s-" + kk, "change", function () { S[kk === "fillon" ? "fillOn" : kk] = this.checked; VE.commit("Shape style"); }); });
		}
		if (c.type === "text") {
			var T = c.text, live = function () { VE.preview.draw(); };
			if (T.tm) {
				var tm = T.tm;
				insp.querySelectorAll("#vd-tm-mode [data-v]").forEach(function (b) { b.onclick = function () { var v = b.getAttribute("data-v"); if (v === tm.mode) return; tm.mode = v; if (v === "down" && !(+tm.from > 0)) tm.fit = true; VE.commit(v === "down" ? "Count down" : "Count up"); renderInsp(); }; });
				insp.querySelectorAll("#vd-tm-dec [data-v]").forEach(function (b) { b.onclick = function () { tm.dec = +b.getAttribute("data-v"); VE.commit("Timer fractions"); renderInsp(); }; });
				on("vd-tm-fit", "change", function () { if (!this.checked && !(+tm.from > 0)) tm.from = Math.round(V.dur(c) * (tm.rate || 1)); tm.fit = this.checked; VE.commit("Timer start"); renderInsp(); });
				on("vd-tm-from", "change", function () { var v = V.parseGoto(this.value.replace(/^-/, ""), VE.P.fps); if (v == null) { toast("Type a time like 90, 1:30, 1:02:03 or 2m30s."); renderInsp(); return; } tm.from = Math.max(0, v); VE.commit("Timer start"); renderInsp(); });
				on("vd-tm-fmt", "change", function () { tm.fmt = this.value; VE.commit("Timer format"); renderInsp(); });
				on("vd-tm-rate", "change", function () { var v = parseFloat(this.value); tm.rate = isFinite(v) && v > 0 ? V.clamp(v, 0.01, 1000) : 1; VE.commit("Timer speed"); renderInsp(); });
				[["pre", "Text before the time"], ["suf", "Text after the time"], ["end", "Text at 0"]].forEach(function (q) { on("vd-tm-" + q[0], "input", function () { tm[q[0]] = this.value; live(); }); on("vd-tm-" + q[0], "change", function () { VE.commit(q[1]); }); });
			}
			if (T.cap) {
				on("vd-ci-style", "change", function () { T.cap.style = this.value; VE.commit("Caption look"); renderInsp(); });
				on("vd-ci-hl", "input", function () { T.cap.hl = this.value; live(); }); on("vd-ci-hl", "change", function () { T.cap.hl = this.value; VE.commit("Caption colour"); });
				on("vd-ttext", "change", function () { V.capRetime(T.cap, T.s, V.dur(c)); });
			}
			on("vd-ttext", "input", function () { T.s = this.value; live(); }); on("vd-ttext", "change", function () { VE.commit("Title text"); });
			setNum("vd-t-size", function (v) { T.size = V.clamp(v / 100, 0.01, 0.6); }, "Text size");
			on("vd-t-fontbtn", "click", function () { fontPicker(this, T.font, function (stack) { T.font = stack; VE.ensureFont(T).then(function () { VE.preview.draw(); }); VE.commit("Font"); }); });
			setNum("vd-t-ls", function (v) { T.ls = V.clamp(v / 100, -0.2, 1); }, "Letter spacing"); setNum("vd-t-lh", function (v) { T.lh = V.clamp(v / 100, 0.6, 4); }, "Line spacing");
			on("vd-t-wrap", "change", function () { var v = parseFloat(this.value); T.wrap = isFinite(v) && v > 0 ? V.clamp(v / 100, 0.05, 4) : 0; VE.commit("Title box width"); });
			on("vd-t-wrapon", "change", function () { if (this.checked) T.wrap = T.lastWrap || 0.8; else { T.lastWrap = T.wrap; T.wrap = 0; } VE.commit(this.checked ? "Wrap lines" : "No line wrap"); renderInsp(); });
			function colour(id, key, label) { on(id, "input", function () { T[key] = this.value; live(); }); on(id, "change", function () { T[key] = this.value; VE.commit(label); renderInsp(); }); insp.querySelectorAll('[data-sw="' + id + '"] [data-c]').forEach(function (b) { b.onclick = function () { T[key] = b.getAttribute("data-c"); VE.commit(label); renderInsp(); }; }); }
			colour("vd-t-color", "color", "Text colour"); colour("vd-t-bg", "bg", "Box colour"); colour("vd-t-ocolor", "ocolor", "Outline colour");
			insp.querySelectorAll("#vd-t-align [data-v]").forEach(function (b) { b.onclick = function () { T.align = b.getAttribute("data-v"); VE.commit("Align"); renderInsp(); }; });
			[["bold", "bold", "Bold"], ["italic", "italic", "Italic"], ["shadow", "shadow", "Shadow"], ["bgon", "bgOn", "Text box"]].forEach(function (q) { on("vd-t-" + q[0], "click", function () { T[q[1]] = !T[q[1]]; VE.commit(q[2]); renderInsp(); }); });
			setNum("vd-t-boxh", function (v) { T.boxH = v > 0 ? V.clamp(v / 100, 0.02, 4) : 0; }, "Title box height");
			insp.querySelectorAll("#vd-t-valign [data-v]").forEach(function (b) { b.onclick = function () { T.valign = b.getAttribute("data-v"); VE.commit("Text placement"); renderInsp(); }; });
			on("vd-t-more", "toggle", function () { UI.txtMore = this.open; saveUI(); });
			setNum("vd-t-bgop", function (v) { T.bgOp = V.clamp(v / 100, 0, 1); }, "Box opacity"); setNum("vd-t-outline", function (v) { var had = (T.outline || 0) > 0; T.outline = V.clamp(v, 0, 10); if (had !== T.outline > 0) setTimeout(renderInsp, 0); }, "Outline");
		}
		if (VE.hasSound(c)) {
			on("vd-i-vol", "input", function () { var d = +this.value; c.vol = d <= -40 ? 0 : V.fromDb(d); c.lufs = null; $("vd-volout").textContent = d <= -40 ? "off" : (d > 0 ? "+" : "") + d + " dB"; VE.preview.sync(); });
			on("vd-i-vol", "change", function () { VE.commit("Volume"); });
			on("vd-i-mute", "change", function () { c.mute = this.checked; VE.commit(c.mute ? "Mute" : "Unmute"); });
			bindSound([c]);
		}
		bindActs();
	}
	function bindActs() { insp.querySelectorAll("[data-ca]").forEach(function (b) { b.onclick = function () { var a = b.getAttribute("data-ca"); if (a === "split") VE.split(); else if (a === "dup") VE.duplicate(); else VE.del(false); }; }); }
	function nextStart(c) { var hi = Infinity; V.onTrack(VE.P, c.track).forEach(function (x) { if (x !== c && x.start >= c.start + 1e-4) hi = Math.min(hi, x.start); }); return hi; }
	function bindSound(list) {
		var m = $("vd-dn-model"); if (m) m.value = UI.dnModel || "auto";
		if (m) m.onchange = function () { UI.dnModel = m.value; saveUI(); };
		var st = $("vd-dn-str"); if (st) st.onchange = function () { UI.dnStr = V.clamp((st.value === "" ? 100 : +st.value) / 100, 0, 1); saveUI(); };
		var kp = $("vd-dn-keep"); if (kp) kp.onchange = function () { UI.dnKeep = +kp.value || 0; saveUI(); };
		var go = $("vd-dn-go"); if (go) go.onclick = function () { denoise(list); };
		var off = $("vd-dn-off"); if (off) off.onclick = function () { list.forEach(function (c) { c.clean = null; }); VE.commit("Original sound"); };
		var chs = $("vd-i-ch"); if (chs) chs.onchange = function () { if (chs.value === "*") return; list.forEach(function (x) { x.ch = chs.value || null; }); VE.commit(chs.value ? "Sound: " + chs.options[chs.selectedIndex].text : "Sound as recorded"); };
		var ear = $("vd-i-ear"); if (ear) ear.onclick = function () { VE.fixEar(list); };
		var lt = $("vd-ln-tgt"); if (lt) lt.onchange = function () { UI.lnTgt = +lt.value; saveUI(); };
		var lg = $("vd-ln-go"); if (lg) lg.onclick = function () { normalize(list); };
		bindFx(list);
	}
	var inspTimer = 0;
	VE.on("select", function () { renderInsp(); VE.tl.markSel(); });
	VE.on("change", function () { if (!insp.contains(document.activeElement) || document.activeElement.type === "button") renderInsp(); updateButtons(); timeText(); });
	VE.on("live", function () { clearTimeout(inspTimer); inspTimer = setTimeout(function () { if (!insp.contains(document.activeElement)) renderInsp(); }, 120); });
	var tInsp = 0;
	VE.on("time", function () { if (VE.preview.playing) return; var c = VE.selected()[0]; if (!c || c.type === "audio" || !c.anims) return; clearTimeout(tInsp); tInsp = setTimeout(function () { if (!insp.contains(document.activeElement) || document.activeElement.type === "button") renderInsp(); }, 90); });
	var fontT = 0; VE.on("change", function () { clearTimeout(fontT); fontT = setTimeout(function () { VE.ensureFonts().then(function () { VE.preview.draw(); }); }, 200); });
	VE.on("editText", function (c) { VE.sel = [c.id]; renderInsp(); var ta = $("vd-ttext"); if (ta) { ta.focus(); ta.select(); } else { var tf = $("vd-tm-from") || $("vd-tm-pre"); if (tf) { tf.scrollIntoView({ block: "nearest" }); tf.focus(); } } });
	function updateButtons() {
		$("vd-undo").disabled = $("vd-undo2").disabled = !VE.hist.canUndo(); $("vd-redo").disabled = $("vd-redo2").disabled = !VE.hist.canRedo();
		var ul = VE.hist.undoLabel(), rl = VE.hist.redoLabel();
		["vd-undo", "vd-undo2"].forEach(function (id) { $(id).title = (ul ? "Undo " + ul.toLowerCase() : "Undo") + " (Ctrl+Z)"; });
		["vd-redo", "vd-redo2"].forEach(function (id) { $(id).title = (rl ? "Redo " + rl.toLowerCase() : "Redo") + " (Ctrl+Shift+Z)"; });
		$("vd-cutrange").disabled = !marksOk(); $("vd-clearmarks").disabled = !(VE.P.marks && (VE.P.marks.in != null || VE.P.marks.out != null));
		var nm = $("vd-name"); if (document.activeElement !== nm) nm.value = VE.P.name;
		$("vd-sep").disabled = !VE.selected().some(function (c) { return c.type === "video" && VE.hasSound(c); });
		$("vd-status").textContent = VE.P.clips.length + " clip" + (VE.P.clips.length === 1 ? "" : "s") + " · " + VE.P.w + "×" + VE.P.h + " · " + VE.P.fps + " fps" + (VE.lastLabel ? " · " + VE.lastLabel : "");
	}
	$("vd-name").addEventListener("change", function () { VE.P.name = this.value.trim() || "Untitled video"; VE.commit("Rename"); });
	VE.on("saved", function () { $("vd-saved").textContent = proj.h || (cloud && cloud.linked(vdoc)) ? "" : "Saved in this browser"; });   // kept in a file: the status next to AutoSave says so
	VE.on("saveError", function () { $("vd-saved").textContent = "Could not save in this browser"; });

	/* ---------- sound clean-up ---------- */
	function loadDenoise() {
		if (window.MESDenoise) return Promise.resolve(window.MESDenoise);
		return new Promise(function (res) {
			var s = document.createElement("script"); s.src = "/main_js/denoise.js?v=2"; s.onload = function () { res(window.MESDenoise || null); }; s.onerror = function () { res(null); }; document.head.appendChild(s);
		});
	}
	var cleaning = false, dnAbort = null, dnStoreErr = null;
	// one clip: the fully cleaned sound is kept (c.clean.full) so a new strength later is instant; the sound the export plays =
	// cleaned + a little of the original mixed back (V.dnBlend: 100% = none, 50% = the noise 20 dB down, 0% = the original).
	// Long clips go through in 5-minute pieces (V.dnPieces): only one piece of the original is in memory at a time, the AI model never sees
	// an hour at once, and the result is stored in pieces too (VE.cleanStore). Identical channels are kept once.
	function blockMs(x, i0, i1, out) { var blk = 2400; for (var i = i0; i < i1; i += blk) { var e = 0, je = Math.min(i1, i + blk); for (var j = i; j < je; j++) e += x[j] * x[j]; if (je > i) out.push(e / (je - i)); } }
	function floorDb(arr) { if (!arr.length) return NaN; var s2 = arr.slice().sort(function (a, b) { return a - b; }); var v = s2[Math.floor(s2.length * 0.1)]; return v > 0 ? 10 * Math.log10(v) : -120; }
	async function cleanClip(c, strength, D, stEl, onFrac, signal, meas) {
		var m = VE.media(c.media); if (!m) return false;
		var a = c.clean && c.clean.full ? c.clean.a : Math.max(0, c.in - (c.xin || 0) * (c.speed || 1) - 0.25), b = c.clean && c.clean.full ? c.clean.b : Math.min(m.dur, c.out + 0.25);
		if (c.clean && c.clean.full && (a > c.in - (c.xin || 0) * (c.speed || 1) + 0.01 || b < c.out - 0.01)) { a = Math.max(0, c.in - (c.xin || 0) * (c.speed || 1) - 0.25); b = Math.min(m.dur, c.out + 0.25); }
		var wetKey = c.clean && c.clean.full && c.clean.a === a && c.clean.b === b ? c.clean.full : null, wet = wetKey ? await VE.cleanPcm(wetKey) : null;
		var RATE = 48000, n = Math.max(1, Math.round((b - a) * RATE)), keep = UI.dnKeep || 0, mixing = strength < 0.995 || keep > 0;
		if (wet && !mixing) { c.clean = { key: wetKey, full: wetKey, a: a, b: b, model: c.clean.model, strength: strength }; return true; }   // keep 0
		var pieces = V.dnPieces(n, RATE, VE.CLEAN_PART, 3), np = pieces.length, wetOut = wet ? wet.ch : null, mixOut = null, newWet = !wet;
		function alloc(src, same) { var o = [], k; if (same) { var x = new Float32Array(n); for (k = 0; k < src.length; k++) o.push(x); } else for (k = 0; k < src.length; k++) o.push(new Float32Array(n)); return o; }
		function put(out, k, part, p) { var x = part.subarray(p.i0 - p.r0, p.i1 - p.r0); out[k].set(x.length > p.i1 - p.i0 ? x.subarray(0, p.i1 - p.i0) : x, p.i0); }
		function unshare(out) { if (out && out.length > 1 && out[1] === out[0]) for (var k = 1; k < out.length; k++) out[k] = out[0].slice(); }
		for (var j = 0; j < np; j++) {
			if (signal && signal.aborted) throw new DOMException("Cancelled", "AbortError");
			var p = pieces[j], tag = np > 1 ? " (part " + (j + 1) + " of " + np + ")" : "", base = j / np;
			stEl((newWet ? "removing noise... " : "mixing... ") + Math.round(base * 100) + "%" + tag);
			var dry = await VE.pcmRange(m, a + p.r0 / RATE, a + p.r1 / RATE, function (x) { if (onFrac) onFrac(base + 0.1 * x / np); });
			if (signal && signal.aborted) throw new DOMException("Cancelled", "AbortError");
			var wp = null;
			if (newWet) {
				var out = await D.process(dry, RATE, { model: UI.dnModel || "auto", strength: 1, signal: signal, onProgress: function (x) { var fx = x && x.progress != null ? x.progress : x, f = base + (0.1 + 0.9 * fx) / np; if (onFrac) onFrac(f); stEl("removing noise... " + Math.round(f * 100) + "%" + tag); } });
				if (!out || !out.length) throw new Error("the noise remover returned no sound");
				var same = out.length > 1 && out.every(function (x) { return x === out[0]; });
				if (!wetOut) wetOut = alloc(out, same); else if (!same) unshare(wetOut);
				for (var k = 0; k < wetOut.length; k++) if (k === 0 || wetOut[k] !== wetOut[0]) put(wetOut, k, out[k] || out[0], p);
				wp = out;
			} else wp = wetOut.map(function (w) { return w.subarray(p.r0, p.r1); });
			if (meas) blockMs(dry[0], p.i0 - p.r0, p.i1 - p.r0, meas.b);
			if (mixing) {
				if (!mixOut) mixOut = alloc(wetOut, wetOut.length > 1 && wetOut[1] === wetOut[0]); else if (wetOut.length > 1 && wetOut[1] !== wetOut[0]) unshare(mixOut);
				for (var k2 = 0; k2 < mixOut.length; k2++) if (k2 === 0 || mixOut[k2] !== mixOut[0]) { var res = V.dnKeepVoice(V.dnBlend(wp[k2] || wp[0], dry[k2] || dry[0], strength), dry[k2] || dry[0], keep, RATE); if (k2 === 0 && meas) blockMs(res, p.i0 - p.r0, p.i1 - p.r0, meas.a); put(mixOut, k2, res, p); }
			} else if (meas) blockMs(wp[0], p.i0 - p.r0, p.i1 - p.r0, meas.a);
			dry = null; wp = null;
			if (onFrac) onFrac((j + 1) / np);
		}
		async function storeCh(key, ch) {
			VE.cleanCache[key] = { start: a, rate: RATE, ch: ch };
			try { await VE.cleanStore(key, a, RATE, ch); } catch (e) { dnStoreErr = e; }   // still works until the tab is closed
		}
		if (newWet) { wetKey = V.uid("k"); stEl("saving..."); await storeCh(wetKey, wetOut); }
		var key = wetKey;
		if (mixing) { key = V.uid("k"); stEl("saving..."); await storeCh(key, mixOut); }
		c.clean = { key: key, full: wetKey, a: a, b: b, model: (newWet ? (D.lastModel || D.used || UI.dnModel || "auto") : c.clean.model), strength: strength, keep: keep || undefined };
		return true;
	}
	// what to tell people when the browser would not keep the cleaned sound
	function storeNote(e) {
		var msg = e && (e.name === "QuotaExceededError" || /quota|space|too large/i.test(e.message || "")) ? "it ran out of the storage this window allows" : (e && e.message || String(e));
		return " This browser would not keep the cleaned sound for next time (" + msg + "): it plays and exports until you close this tab. Private windows only let a page keep a little; open mes.fm/video in a normal window to have it remembered.";
	}
	// While a clean-up runs it shows everywhere: a banner over the preview (percent + Cancel + Show), a striped bar with the percent on each
	// clip being cleaned (VE.cleanBusy, drawn by timeline.js), a pill in the top bar, a badge on the Audio effects tab, the browser tab
	// (MESTabProgress), and the properties section is scrolled into view and flashes. At the end: a toast with how much quieter the
	// background got, plus Compare and Undo.
	VE.cleanBusy = {};
	var dnLastSt = "";
	function jobEls() {
		var j = $("vd-job");
		if (!j) {
			j = document.createElement("div"); j.className = "vd-job"; j.id = "vd-job"; j.setAttribute("role", "status"); j.setAttribute("aria-live", "polite"); j.hidden = true;
			j.innerHTML = '<span class="vd-job-ic" aria-hidden="true">&#128266;</span><div class="vd-job-m"><b id="vd-job-t"></b><span class="vd-job-s" id="vd-job-s"></span><div class="vd-bar"><i id="vd-job-bar"></i></div></div><button type="button" class="vd-btn vd-sm" id="vd-job-show" title="Show the clip and its Clean up settings">Show</button><button type="button" class="vd-btn vd-sm" id="vd-job-x">Cancel</button>';
			$("vd-toast").parentNode.appendChild(j);
			$("vd-job-x").onclick = function () { if (dnAbort) dnAbort.abort(); };
			$("vd-job-show").onclick = function () { var ids = Object.keys(VE.cleanBusy); if (ids.length) { VE.sel = ids; VE.emit("select"); var c = V.clip(VE.P, ids[0]); if (c && VE.tl.reveal) VE.tl.reveal(c.start); } setTimeout(flashClean, 60); };
		}
		var pill = $("vd-busyp");
		if (!pill) {
			pill = document.createElement("button"); pill.type = "button"; pill.className = "vd-busyp"; pill.id = "vd-busyp"; pill.hidden = true; pill.title = "Noise removal is running: click to see it";
			var sv = $("vd-saved"); sv.parentNode.insertBefore(pill, sv.nextSibling);
			pill.onclick = function () { $("vd-job-show").click(); };
		}
		return j;
	}
	function flashClean() {
		var tg = $("vd-tgl-right"); if (tg && tg.getAttribute("aria-pressed") === "false") tg.click();
		var st = $("vd-dn-st"), box = st && st.closest(".vd-clean"); if (!box) return;
		box.scrollIntoView({ block: "nearest", behavior: "smooth" });
		box.classList.remove("vd-flash"); void box.offsetWidth; box.classList.add("vd-flash");
	}
	function jobSet(title, sub, frac) {
		var j = jobEls(); j.hidden = false; j.classList.add("is-on");
		$("vd-job-t").textContent = title; $("vd-job-s").textContent = sub || "";
		var pc = frac == null ? null : Math.max(0, Math.min(100, Math.round(frac * 100)));
		$("vd-job-bar").style.width = (pc == null ? 0 : pc) + "%"; j.classList.toggle("is-ind", pc == null);
		var pill = $("vd-busyp"); pill.hidden = false; pill.textContent = "\u27F3 Removing noise" + (pc == null ? "" : " " + pc + "%");
		var tab = document.querySelector('#vd-rail [data-cat="afx"]'); if (tab) { tab.classList.add("is-busy"); tab.setAttribute("data-busy", pc == null ? "\u2026" : pc + "%"); }
	}
	function jobEnd() {
		var j = $("vd-job"); if (j) { j.hidden = true; j.classList.remove("is-on"); }
		var pill = $("vd-busyp"); if (pill) pill.hidden = true;
		var tab = document.querySelector('#vd-rail [data-cat="afx"]'); if (tab) { tab.classList.remove("is-busy"); tab.removeAttribute("data-busy"); }
		VE.cleanBusy = {}; document.querySelectorAll("#vd .vd-busy").forEach(function (e) { e.remove(); });
	}
	function busyClip(id, f) {
		VE.cleanBusy[id] = f; var pc = Math.round(f * 100);
		document.querySelectorAll('#vd .vd-clip[data-id="' + id + '"]').forEach(function (el) {
			var b = el.querySelector(".vd-busy");
			if (!b) { b = document.createElement("i"); b.className = "vd-busy"; b.title = "Removing background noise from this clip"; b.innerHTML = "<s></s><b></b>"; el.appendChild(b); }
			b.style.setProperty("--p", pc + "%"); b.querySelector("b").textContent = "Removing noise " + pc + "%";
		});
	}
	function clipName(c) { var m = VE.media(c.media); return m ? m.name : "this clip"; }
	function toastActs(msg, acts, ms) {
		var t = $("vd-toast"); clearTimeout(toastT); t.textContent = ""; t.hidden = false;
		var sp = document.createElement("span"); sp.textContent = msg; t.appendChild(sp);
		if (acts && acts.length) { var row = document.createElement("span"); row.className = "vd-toast-acts"; acts.forEach(function (a) { var b = document.createElement("button"); b.type = "button"; b.className = "vd-btn vd-sm" + (a.primary ? " vd-primary" : ""); b.textContent = a.label; b.onclick = function () { t.hidden = true; a.fn(); }; row.appendChild(b); }); t.appendChild(row); }
		var x = document.createElement("button"); x.type = "button"; x.className = "vd-toast-x"; x.setAttribute("aria-label", "Close"); x.innerHTML = "&times;"; x.onclick = function () { t.hidden = true; }; t.appendChild(x);
		var hold = false; t.onmouseenter = function () { hold = true; }; t.onmouseleave = function () { hold = false; };
		(function wait(left) { toastT = setTimeout(function () { if (hold) wait(1500); else t.hidden = true; }, left); })(ms || 14000);
	}
	async function denoise(list) {
		if (cleaning) { if (dnAbort) dnAbort.abort(); return; }
		var stEl = function (t) { dnLastSt = t; var e = $("vd-dn-st"); if (e) e.textContent = t; };
		var first = list[0], what = list.length > 1 ? list.length + " clips" : "\u201C" + clipName(first) + "\u201D";
		jobSet("Removing background noise from " + what, "Getting ready\u2026", null); list.forEach(function (c) { busyClip(c.id, 0); });
		setTimeout(flashClean, 80);
		var D = await loadDenoise();
		if (!D || typeof D.process !== "function") { jobEnd(); stEl("Noise removal could not load. Check your connection and try again."); toast("Noise removal could not load. Check your connection and try again.", 7000); return; }
		cleaning = true; dnAbort = new AbortController(); dnStoreErr = null; dnGoLabel();
		var strength = UI.dnStr == null ? 1 : UI.dnStr, done = 0, meas = { b: [], a: [] }, curJ = 0; var tp = tabTask("Removing noise" + (list.length > 1 ? " from " + list.length + " clips" : ""));
		var lastPaint = 0;
		function prog(frac, sub) {
			var now = Date.now(); if (now - lastPaint < 150 && frac < 1) return; lastPaint = now;
			jobSet("Removing background noise from " + what + "\u2026 " + Math.round(frac * 100) + "%", sub, frac);
		}
		try {
			if (D.load) { stEl("Loading the noise-removal model..."); jobSet("Removing background noise from " + what, "Loading the noise-removal model (first time only)\u2026", null); await D.load({ model: UI.dnModel || "auto", onProgress: function (x) { var f = x && x.progress != null ? x.progress : x; stEl("Loading the noise-removal model... " + Math.round(f * 100) + "%"); jobSet("Removing background noise from " + what, "Loading the noise-removal model\u2026 " + Math.round(f * 100) + "%", f); } }); }
			for (var j = 0; j < list.length; j++) {
				curJ = j;
				var tag = list.length > 1 ? "Clip " + (j + 1) + " of " + list.length + ": " : "";
				if (await cleanClip(list[j], strength, D, function (t) { stEl(tag + t); }, function (fx) { var f = (curJ + fx) / list.length; tp.set(f); busyClip(list[curJ].id, fx); prog(f, (list.length > 1 ? tag + clipName(list[curJ]) + " \u00B7 " : "") + "You can keep editing while it works."); }, dnAbort.signal, meas)) done++;
				busyClip(list[j].id, 1);
			}
			tp.done(); cleaning = false; dnAbort = null; jobEnd(); VE.commit("Remove noise");
			var note = dnStoreErr ? storeNote(dnStoreErr) : "";
			var fb = floorDb(meas.b), fa = floorDb(meas.a), drop = isFinite(fb) && isFinite(fa) ? fb - fa : NaN;
			var msg = "Done: noise removed from " + (list.length > 1 ? done + " clip" + (done > 1 ? "s" : "") : what) + (isFinite(drop) && drop > 0.5 ? " (background \u2212" + drop.toFixed(1) + " dB quieter)" : "") + "." + (note || "");
			stEl("Done: noise removed" + (isFinite(drop) && drop > 0.5 ? ", background " + drop.toFixed(1) + " dB quieter" : "") + "." + note);
			var acts = [{ label: "Compare before / after", primary: true, fn: function () { var c = V.clip(VE.P, first.id); if (c) VE.compareSound(c); } }, { label: "Undo", fn: function () { if (/noise/i.test(VE.hist.undoLabel() || "")) VE.undo(); } }];
			toastActs(msg, acts, note ? 20000 : 14000);
		} catch (e) {
			var aborted = e && e.name === "AbortError";
			tp.fail(aborted ? "Cancelled" : "Failed"); jobEnd();
			if (aborted) { if (done) VE.commit("Remove noise"); stEl("Cancelled." + (done ? " " + done + " clip" + (done > 1 ? "s were" : " was") + " already done." : " Nothing was changed.")); toast("Noise removal cancelled." + (done ? " " + done + " clip" + (done > 1 ? "s were" : " was") + " already done." : " Nothing was changed."), 5000); }
			else { var em = "Noise removal failed: " + (e && e.message || e) + (/memory|allocation|array buffer/i.test(e && e.message || "") ? ". The browser ran out of memory: close other tabs, or split the clip (S) and clean the parts one at a time." : ""); stEl(em); toast(em, 12000); if (window.console) console.error(e); }
		}
		cleaning = false; dnAbort = null; jobEnd(); dnGoLabel();
	}
	function dnGoLabel() { var go = $("vd-dn-go"); if (go) { go.textContent = cleaning ? "Cancel" : go.getAttribute("data-label") || go.textContent; go.classList.toggle("vd-primary", !cleaning); } }
	async function normalize(list) {
		var target = UI.lnTgt || -16, stEl = function (t) { var e = $("vd-ln-st"); if (e) e.textContent = t; }, n = 0;
		try {
			for (var j = 0; j < list.length; j++) {
				var c = list[j], m = VE.media(c.media); if (!m) continue;
				var meter = new V.LufsMeter(48000), tag = list.length > 1 ? "Clip " + (j + 1) + " of " + list.length + ": " : "";
				for (var s = c.in; s < c.out; s += 10) {
					var e2 = Math.min(c.out, s + 10), buf = await VE.clipPcm(c, s, e2), cnt = Math.round((e2 - s) * 48000);
					if (!buf || cnt <= 0) continue;
					var part = buf.ch.slice(0, 2).map(function () { return new Float32Array(cnt); }); V.mixInto(part, 0, cnt, buf, s, 1 / 48000, null); meter.push(part);
					stEl(tag + "measuring... " + Math.round((e2 - c.in) / (c.out - c.in) * 100) + "%");
				}
				var L = meter.result(); if (!isFinite(L)) { stEl(tag + "this clip is silent."); continue; }
				c.vol = V.normalizeGain(L, meter.peak, target, -1); c.lufs = target; n++;
				stEl(tag + "was " + L.toFixed(1) + " LUFS, volume now " + (V.db(c.vol) >= 0 ? "+" : "") + V.db(c.vol).toFixed(1) + " dB.");
			}
			if (n) { VE.commit("Normalize loudness"); toast(n + " clip" + (n > 1 ? "s" : "") + " set to " + target + " LUFS."); }
		} catch (e) { stEl("Could not measure: " + (e && e.message || e)); }
	}

	/* ---------- compare a clip's sound before / after its edits ---------- */
	// Original (the media's own sound) above Edited (noise removed, volume, fades, audio effects: what the export plays), on the same time and
	// level scale, plus "What was taken out" when noise is removed. Play keeps going when you switch Before / After / Taken out (B / N), so you
	// hear the exact same moment each way. The Noise removal slider tries another strength on this part only (instant: the fully cleaned sound
	// is mixed with the original), and "Apply to the whole clip" makes it the clip's sound.
	VE.compareSound = function (c) {
		var m = VE.media(c.media); if (!m || !VE.hasSound(c)) { toast("This clip has no sound to compare."); return; }
		var RATE = 48000, cl = { len: UI.cmpLen || 10, t0: 0, mode: "b", match: !!UI.cmpMatch, loop: UI.cmpLoop !== false, pos: 0, data: null, tok: 0, str: c.clean ? c.clean.strength : 0, keep: c.clean ? (c.clean.keep || 0) : (UI.dnKeep || 0), wetTok: 0 };
		var ac = null, srcs = [], gB = null, gA = null, gR = null, playAt = 0, playFrom = 0, raf = 0, help = false;
		function cs() { return c.start; } function ce() { return V.end(c); }
		function place(t) { var L = Math.min(cl.len, ce() - cs()); cl.t0 = Math.max(cs(), Math.min(ce() - L, t)); cl.t1 = cl.t0 + L; }
		function curStr() { return c.clean ? c.clean.strength : 0; }
		function curKeep() { return c.clean ? (c.clean.keep || 0) : 0; }
		place(VE.t - cl.len / 2);
		dialog('<h3>Compare the sound: before and after</h3>' +
			'<div class="vd-cmp-bar"><button type="button" class="vd-btn vd-primary" id="vd-cmp-play" title="Play / pause (Space)">&#9654; Play</button>' +
			'<span class="vd-cmp-ab" role="radiogroup" aria-label="Listen to"><button type="button" class="vd-btn" data-ab="b" role="radio" title="The clip\'s own sound, untouched">Before (original)</button><button type="button" class="vd-btn" data-ab="a" role="radio" title="What the exported video plays">After (edited)</button><button type="button" class="vd-btn vd-cmp-rbtn" data-ab="r" role="radio" title="Only what the noise removal took out (N)">Taken out</button></span>' +
			'<span class="vd-sub">B / N switch without stopping</span><span class="vd-sp"></span>' +
			'<label class="vd-cmp-ck"><input type="checkbox" id="vd-cmp-match"' + (cl.match ? " checked" : "") + '> Match levels</label><button type="button" class="vd-q" id="vd-cmp-q" aria-expanded="false" title="What do these do?">?</button><label class="vd-cmp-ck"><input type="checkbox" id="vd-cmp-loop"' + (cl.loop ? " checked" : "") + '> Loop</label>' +
			'<label class="vd-cmp-ck">Show <select id="vd-cmp-len">' + [5, 10, 30, 60].map(function (x) { return '<option value="' + x + '"' + (x === cl.len ? " selected" : "") + ">" + x + " s</option>"; }).join("") + '</select></label>' +
			'<button type="button" class="vd-btn vd-sm" id="vd-cmp-prev" title="Earlier part of the clip">&#8249; Earlier</button><button type="button" class="vd-btn vd-sm" id="vd-cmp-next" title="Later part of the clip">Later &#8250;</button></div>' +
			'<div class="vd-cmp-help" id="vd-cmp-help" hidden><p><b>Match levels</b> turns the <i>After</i> sound up or down so its average loudness equals the original\'s, both in what you hear and in the waveform. Use it to judge only the noise clean-up, without the volume change fooling your ears (louder usually sounds &ldquo;better&rdquo;). It also raises <i>Taken out</i> to the same level so you can hear it clearly. It never changes your video: unticked, you hear exactly what the export will play.</p><p><b>Taken out</b> plays only what the noise removal removed. Hiss, hum and room noise there is good. If you hear words in it, the removal is too strong: lower the strength until the words are gone.</p></div>' +
			'<div class="vd-cmp-dn" id="vd-cmp-dn"><label for="vd-cmp-str"><b>Noise removal</b></label><input type="range" id="vd-cmp-str" min="0" max="100" step="1" value="' + Math.round(cl.str * 100) + '" aria-describedby="vd-cmp-dnst"><output id="vd-cmp-strout">' + Math.round(cl.str * 100) + '%</output>' +
			'<label class="vd-cmp-ck" title="Voice sounds thin or muffled after cleaning? (Common when the person is far from the microphone.) This mixes some of the original sound back in, only while someone is talking. The quiet gaps between words stay clean.">Mix the original voice back in <select id="vd-cmp-keep">' + V.KEEP_VOICE.map(function (q) { return '<option value="' + q[0] + '"' + (cl.keep === q[0] ? " selected" : "") + ">" + q[1] + "</option>"; }).join("") + "</select></label>" +
			'<button type="button" class="vd-btn vd-sm" id="vd-cmp-strdn" title="1% less removal" aria-label="1% less removal">&minus;</button><button type="button" class="vd-btn vd-sm" id="vd-cmp-strup" title="1% more removal" aria-label="1% more removal">+</button>' +
			'<button type="button" class="vd-btn vd-sm vd-primary" id="vd-cmp-apply" disabled>Apply to the whole clip</button><button type="button" class="vd-btn vd-sm" id="vd-cmp-reset" disabled title="Back to the clip\'s current strength">Reset</button>' +
			'<span class="vd-sub" id="vd-cmp-dnst" aria-live="polite"></span></div>' +
			'<div class="vd-cmp-rows" id="vd-cmp-rows"><p class="vd-sub">Reading the sound...</p></div>' +
			'<p class="vd-sub" id="vd-cmp-note">Click or drag on a waveform to move. All waveforms use the same scale (' + (VE.tl.wave === "db" ? "dB" : "linear") + '), so a quieter background shows as a thinner band between the words. The slider tries a strength on this part only; nothing changes until you press Apply.</p>' +
			'<div class="vd-dlgact"><button type="button" class="vd-btn" id="vd-cmp-close">Close</button></div>');
		$("vd-dlg").classList.add("vd-dlg--cmp");
		dlgClose = function () { stop(); cl.tok++; cl.wetTok++; if (ac) { try { ac.close(); } catch (e) { /* ignore */ } ac = null; } UI.cmpLen = cl.len; UI.cmpMatch = cl.match; UI.cmpLoop = cl.loop; saveUI(); };
		function abBtns() { $("vd-dlg").querySelectorAll("[data-ab]").forEach(function (b) { var on = b.getAttribute("data-ab") === cl.mode; b.classList.toggle("vd-primary", on); b.setAttribute("aria-checked", on ? "true" : "false"); }); var rb = $("vd-dlg").querySelector('[data-ab="r"]'); if (rb) rb.disabled = !(cl.data && cl.data.removed); }
		abBtns();
		function dnSt(t) { var e = $("vd-cmp-dnst"); if (e) e.textContent = t; }
		function stats(ch) {
			var n = ch[0].length, blk = Math.round(RATE * 0.05), rms = [], pk = 0, e = 0;
			for (var i = 0; i < n; i += blk) { var be = 0, cnt = 0; for (var k = 0; k < ch.length; k++) { var x = ch[k]; for (var j = i, je = Math.min(n, i + blk); j < je; j++) { var v = x[j]; be += v * v; cnt++; if (v > pk) pk = v; else if (-v > pk) pk = -v; } } e += be; if (cnt) rms.push(be / cnt); }
			var sorted = rms.slice().sort(function (a, b) { return a - b; }), fl = sorted.length ? sorted[Math.floor(sorted.length * 0.1)] : 0;
			return { peak: V.db(pk), rms: V.db(Math.sqrt(e / Math.max(1, n * ch.length))), floor: V.db(Math.sqrt(fl)) };
		}
		function f1(d) { return isFinite(d) ? d.toFixed(1) + " dB" : "silent"; }
		function slice48(cp, sa, n, nch) { var out = []; for (var k = 0; k < nch; k++) out.push(new Float32Array(n)); V.mixInto(out, 0, n, cp, sa, 1 / RATE, null); return out; }
		async function load() {
			var tok = ++cl.tok; cl.wetTok++; stop(); $("vd-cmp-rows").innerHTML = '<p class="vd-sub">Reading the sound...</p>';
			try {
				var sp = c.speed || 1, sa = V.srcAt(c, cl.t0), sb = V.srcAt(c, cl.t1), n = Math.max(1, Math.round((sb - sa) * RATE));
				var orig = await VE.pcmRange(m, Math.max(0, sa), sb); if (tok !== cl.tok) return;
				var nch = orig.length, cleaned = null, wet = null;
				if (c.clean && c.clean.key) { var cp = await VE.cleanPcm(c.clean.key); if (cp) cleaned = slice48(cp, sa, n, nch); }
				if (c.clean && c.clean.full) { var wp = c.clean.full === c.clean.key ? null : await VE.cleanPcm(c.clean.full); wet = wp ? slice48(wp, sa, n, nch) : c.clean.strength >= 0.995 ? cleaned : null; }
				else if (c.clean && c.clean.strength >= 0.995) wet = cleaned;
				if (tok !== cl.tok) return;
				var gains = new Float32Array(Math.ceil(n / 480));
				for (var i = 0; i < gains.length; i++) { var t = cl.t0 + (i * 480 + 240) / RATE / sp; gains[i] = V.gainAt(VE.P, c, t) * VE.fxGainAt(c, t); }
				cl.data = { n: n, sp: sp, sa: sa, sb: sb, nch: nch, orig: orig, cleaned: cleaned, wet: wet, gains: gains };
				cl.pos = Math.max(0, Math.min(n / RATE / sp, VE.t - cl.t0));
				derive(); build(); dnButtons();
				if (cl.str > 0 && !needsOnlyStored() && !wet) makeWet();
			} catch (e) { if (tok === cl.tok) $("vd-cmp-rows").innerHTML = '<p class="vd-sub">Could not read the sound: ' + esc(e && e.message || String(e)) + "</p>"; }
		}
		// the slider is still at the clip's own strength: show exactly the stored sound (what the export plays)
		function needsOnlyStored() { return c.clean && Math.abs(cl.str - c.clean.strength) < 0.0051 && cl.keep === curKeep() && cl.data && cl.data.cleaned; }
		// the fully cleaned sound of this part (strength 100%), for trying strengths; 2 s of sound before it so the model has settled
		async function makeWet() {
			var D0 = cl.data; if (!D0 || D0.wet || D0.making) return;
			var wt = ++cl.wetTok; D0.making = true; dnSt("Loading the noise-removal model...");
			try {
				var D = await loadDenoise(); if (!D || typeof D.process !== "function") throw new Error("noise removal could not load");
				if (D.load) await D.load({ model: UI.dnModel || "auto", onProgress: function (x) { if (wt === cl.wetTok) dnSt("Loading the noise-removal model... " + Math.round((x && x.progress != null ? x.progress : x) * 100) + "%"); } });
				if (wt !== cl.wetTok) return;
				var pad = Math.min(2, D0.sa), dry = await VE.pcmRange(m, D0.sa - pad, D0.sb); if (wt !== cl.wetTok) return;
				dnSt("Removing noise from this part...");
				var out = await D.process(dry, RATE, { model: UI.dnModel || "auto", strength: 1 }); if (wt !== cl.wetTok) return;
				var off = Math.round(pad * RATE), w = [];
				for (var k = 0; k < D0.nch; k++) { var src = out[k] || out[0], a = new Float32Array(D0.n); a.set(src.subarray(off, Math.min(src.length, off + D0.n))); w.push(a); }
				D0.wet = w; D0.making = false; dnButtons(); derive(); build(); restart();
			} catch (e) { if (wt === cl.wetTok) dnSt("Could not remove noise: " + (e && e.message || e)); }
			D0.making = false;
		}
		// Before / After / Taken out from the original, the cleaned sound and the slider
		function derive() {
			var D = cl.data, n = D.n, nch = D.nch, base = D.orig, s = cl.str;
			if (needsOnlyStored()) base = D.cleaned;
			else if (s > 0 && D.wet) base = D.wet.map(function (w, k) { var o = D.orig[k] || D.orig[0]; return V.dnKeepVoice(V.dnBlend(w, o, s), o, cl.keep, RATE); });
			else if (s > 0 && D.cleaned && !c.clean) base = D.cleaned;
			var after = [];
			for (var k = 0; k < nch; k++) { var src = base[k] || base[0], dst = new Float32Array(n); for (var i = 0; i < n; i++) dst[i] = src[i] * D.gains[i / 480 | 0]; after.push(dst); }
			var removed = null;
			if (base !== D.orig) { removed = []; for (var k4 = 0; k4 < nch; k4++) { var r = new Float32Array(n), o = D.orig[k4], cc = base[k4] || base[0]; for (var j2 = 0; j2 < n; j2++) r[j2] = o[j2] - cc[j2]; removed.push(r); } }
			D.after = after; D.removed = removed; D.sB = stats(D.orig); D.sA = stats(after); D.sR = removed ? stats(removed) : null;
			var lv = function (x) { return isFinite(D.sB.rms) && isFinite(x) ? V.fromDb(Math.max(-30, Math.min(30, D.sB.rms - x))) : 1; };
			D.match = lv(D.sA.rms); D.matchR = D.sR ? lv(D.sR.rms) : 1;
			bufs = null; if (!removed && cl.mode === "r") cl.mode = "a"; abBtns();
		}
		function row(id, label, info) { return '<div class="vd-cmp-row"><div class="vd-cmp-lab"><b>' + label + '</b><span>' + info + '</span></div><div class="vd-cmp-cv"><canvas id="' + id + '"></canvas><i class="vd-cmp-ph"></i></div></div>'; }
		function build() {
			var D = cl.data; if (!D) return; var eg = D.match !== 1 && cl.match ? " (shown " + (V.db(D.match) > 0 ? "+" : "") + V.db(D.match).toFixed(1) + " dB to match)" : "";
			var trial = Math.abs(cl.str - curStr()) > 0.0051 || (cl.str > 0 && cl.keep !== curKeep());
			var h = '<div class="vd-cmp-time" id="vd-cmp-time"></div>' +
				row("vd-cmp-b", "Before: the original", "Peak " + f1(D.sB.peak) + " · average " + f1(D.sB.rms) + " · background " + f1(D.sB.floor)) +
				row("vd-cmp-a", trial ? "After: with " + Math.round(cl.str * 100) + "% removal (not applied yet)" : "After: what the export plays", "Peak " + f1(D.sA.peak) + " · average " + f1(D.sA.rms) + " · background " + f1(D.sA.floor) + eg);
			if (D.removed) h += row("vd-cmp-r", "What was taken out", "Average " + f1(D.sR.rms) + (cl.match && D.matchR !== 1 ? " (shown and played " + (V.db(D.matchR) > 0 ? "+" : "") + V.db(D.matchR).toFixed(1) + " dB louder)" : "") + ". Mostly noise is good; words here mean the clean-up is too strong.");
			var diff = D.sA.floor - D.sB.floor;
			h += '<p class="vd-cmp-sum">' + (isFinite(diff) ? "Background between the words: " + f1(D.sB.floor) + " &rarr; " + f1(D.sA.floor) + " (" + (diff <= 0 ? diff.toFixed(1) : "+" + diff.toFixed(1)) + " dB" + (cl.match ? "" : ", volume change included") + ")." : "") + "</p>";
			$("vd-cmp-rows").innerHTML = h; draw();
			$("vd-cmp-rows").querySelectorAll(".vd-cmp-cv").forEach(function (box) {
				function at(e) { var r = box.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * D.n / RATE / D.sp; }
				var down = false;
				box.addEventListener("pointerdown", function (e) { down = true; try { box.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } seekTo(at(e)); });
				box.addEventListener("pointermove", function (e) { if (down) seekTo(at(e)); });
				box.addEventListener("pointerup", function () { down = false; }); box.addEventListener("pointercancel", function () { down = false; });
			});
			marker();
		}
		function paint(cv, ch, color, color2, gain) {
			if (!cv) return;
			var box = cv.parentNode, W = Math.max(50, box.clientWidth), H = box.clientHeight || 90, dpr = Math.min(2, window.devicePixelRatio || 1);
			cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + "px"; cv.style.height = H + "px";
			var g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
			var mode = VE.tl.wave, mid = H / 2, half = H / 2 - 2, n = ch[0].length, gdb = V.db(gain || 1);
			g.font = "9px Arial, sans-serif"; g.textBaseline = "middle";
			(mode === "db" ? [0, -12, -24, -48] : [0, -6, -12]).forEach(function (d) { var y = V.waveY(d, mode) * half; g.fillStyle = d === 0 ? "rgba(248,113,113,0.3)" : "rgba(255,255,255,0.09)"; g.fillRect(0, Math.round(mid - y), W, 1); g.fillRect(0, Math.round(mid + y), W, 1); if (d < 0 && y > 8) { g.fillStyle = "rgba(255,255,255,0.45)"; g.fillText(String(d), 3, mid - y + 6); } });
			g.fillStyle = "rgba(255,255,255,0.14)"; g.fillRect(0, Math.round(mid), W, 1);
			for (var x = 0; x < W; x++) {
				var a = Math.floor(x * n / W), b = Math.max(a + 1, Math.floor((x + 1) * n / W)), mx = 0, e = 0, cnt = 0;
				for (var k = 0; k < ch.length; k++) { var xs = ch[k]; for (var j = a; j < b && j < n; j++) { var v = xs[j]; e += v * v; cnt++; if (v > mx) mx = v; else if (-v > mx) mx = -v; } }
				if (!cnt) continue;
				var ph = V.waveY(V.db(mx) + gdb, mode) * half, rh = V.waveY(V.db(Math.sqrt(e / cnt)) + gdb, mode) * half;
				if (ph > 0.3) { g.fillStyle = color; g.fillRect(x, mid - ph, 1, ph * 2); }
				if (rh > 0.3) { g.fillStyle = color2; g.fillRect(x, mid - rh, 1, rh * 2); }
			}
		}
		function draw() {
			var D = cl.data; if (!D || !D.after) return;
			paint($("vd-cmp-b"), D.orig, "rgba(147,197,253,0.6)", "#bfdbfe", 1);
			paint($("vd-cmp-a"), D.after, "rgba(110,231,183,0.62)", "#a7f3d0", cl.match ? D.match : 1);
			if (D.removed) paint($("vd-cmp-r"), D.removed, "rgba(251,191,36,0.55)", "#fde68a", cl.match ? D.matchR : 1);
		}
		function dur() { var D = cl.data; return D ? D.n / RATE / D.sp : 0; }
		function marker() {
			var D = cl.data; if (!D) return; var p = dur() ? cl.pos / dur() * 100 : 0;
			$("vd-cmp-rows").querySelectorAll(".vd-cmp-ph").forEach(function (el) { el.style.left = p + "%"; });
			var tm = $("vd-cmp-time"); if (tm) tm.textContent = V.tc(cl.t0 + cl.pos, VE.P.fps) + "   (" + V.tc(cl.t0, VE.P.fps) + " to " + V.tc(cl.t1, VE.P.fps) + ")";
		}
		var bufs = null;
		function mkBuf(ch, gain) { var b = ac.createBuffer(Math.max(1, ch.length), ch[0].length, RATE); for (var k = 0; k < ch.length; k++) { var d = b.getChannelData(k), s = ch[k]; if (gain === 1) d.set(s); else for (var j = 0; j < s.length; j++) d[j] = s[j] * gain; } return b; }
		function lvl(md) { return cl.mode === md ? 1 : 0; }
		function play() {
			var D = cl.data; if (!D || !D.after) return;
			if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { toast("This browser cannot play sound here."); return; } }
			if (ac.state === "suspended") ac.resume();
			if (!bufs || bufs.match !== cl.match) bufs = { b: mkBuf(D.orig, 1), a: mkBuf(D.after, cl.match ? D.match : 1), r: D.removed ? mkBuf(D.removed, cl.match ? D.matchR : 1) : null, match: cl.match };
			stop(true); if (cl.pos >= dur() - 0.02) cl.pos = 0;
			gB = ac.createGain(); gA = ac.createGain(); gR = ac.createGain(); gB.gain.value = lvl("b"); gA.gain.value = lvl("a"); gR.gain.value = lvl("r");
			[gB, gA, gR].forEach(function (g) { g.connect(ac.destination); });
			var when = ac.currentTime + 0.03, off = cl.pos * D.sp;
			[[bufs.b, gB], [bufs.a, gA], [bufs.r, gR]].forEach(function (q) { if (!q[0]) return; var s = ac.createBufferSource(); s.buffer = q[0]; s.playbackRate.value = D.sp; s.connect(q[1]); s.start(when, off); srcs.push(s); });
			srcs[0].onended = function () { if (!srcs.length) return; if (cl.loop) { cl.pos = 0; play(); } else { stop(); cl.pos = dur(); marker(); } };
			playAt = when; playFrom = cl.pos; $("vd-cmp-play").innerHTML = "&#10074;&#10074; Pause";
			cancelAnimationFrame(raf); (function tick() { if (!srcs.length) return; cl.pos = Math.max(0, Math.min(dur(), playFrom + (ac.currentTime - playAt))); marker(); raf = requestAnimationFrame(tick); })();
		}
		function stop(keep) {
			cancelAnimationFrame(raf); var list = srcs; srcs = [];
			list.forEach(function (s) { s.onended = null; try { s.stop(); } catch (e) { /* ignore */ } });
			if (!keep) { var b = $("vd-cmp-play"); if (b) b.innerHTML = "&#9654; Play"; }
		}
		function restart() { if (srcs.length) play(); }
		function seekTo(t) { cl.pos = t; marker(); if (srcs.length) play(); }
		function setMode(md) {
			if (md === "r" && !(cl.data && cl.data.removed)) return;
			cl.mode = md; abBtns(); if (gB && ac) { var now = ac.currentTime; gB.gain.setTargetAtTime(lvl("b"), now, 0.01); gA.gain.setTargetAtTime(lvl("a"), now, 0.01); gR.gain.setTargetAtTime(lvl("r"), now, 0.01); }
		}
		// strength slider: tries a strength on this part right away; Apply makes it the whole clip's sound
		var strT = 0;
		function dnButtons() {
			var trial = Math.abs(cl.str - curStr()) > 0.0051 || (cl.str > 0 && cl.keep !== curKeep()), ap = $("vd-cmp-apply");
			$("vd-cmp-strout").textContent = Math.round(cl.str * 100) + "%"; $("vd-cmp-str").value = Math.round(cl.str * 100);
			ap.disabled = !trial || applying; $("vd-cmp-reset").disabled = !trial || applying;
			ap.textContent = cl.str <= 0 && c.clean ? "Use the original sound for the whole clip" : "Apply " + Math.round(cl.str * 100) + "% to the whole clip";
			if (!applying && !(cl.data && cl.data.making)) dnSt(!c.clean && cl.str <= 0 ? "No noise removal on this clip yet: move the slider to try it on this part." : trial ? "Trying " + Math.round(cl.str * 100) + "% on this part (the clip has " + Math.round(curStr() * 100) + "%)." : "The clip has " + Math.round(curStr() * 100) + "% noise removal.");
		}
		function setStr(v) {
			cl.str = V.clamp(Math.round(v) / 100, 0, 1); dnButtons();
			clearTimeout(strT); strT = setTimeout(function () {
				var D = cl.data; if (!D) return;
				if (cl.str > 0 && !D.wet && !needsOnlyStored()) { makeWet(); return; }
				derive(); build(); restart();
			}, 60);
		}
		var applying = false;
		async function applyStr() {
			if (applying) return; applying = true; dnButtons(); var s = cl.str, tp = tabTask("Removing noise"); UI.dnKeep = cl.keep; saveUI();
			try {
				if (s <= 0) { c.clean = null; VE.commit("Use the original sound"); toast("This clip plays its original sound again."); }
				else {
					var D = await loadDenoise(); if (!D || typeof D.process !== "function") throw new Error("noise removal could not load");
					if (D.load) await D.load({ model: UI.dnModel || "auto", onProgress: function (x) { dnSt("Loading the noise-removal model... " + Math.round((x && x.progress != null ? x.progress : x) * 100) + "%"); } });
					dnStoreErr = null; await cleanClip(c, s, D, function (t) { dnSt("Whole clip: " + t); }, function (fx) { tp.set(fx); });
					tp.done(); VE.commit("Noise removal " + Math.round(s * 100) + "%"); toast(Math.round(s * 100) + "% noise removal applied to the whole clip." + (dnStoreErr ? storeNote(dnStoreErr) : ""));
				}
				applying = false; var keepPos = cl.pos; await load(); cl.pos = keepPos; marker();
			} catch (e) { tp.fail("Failed"); dnSt("Could not apply: " + (e && e.message || e)); applying = false; dnButtons(); }
		}
		$("vd-cmp-str").addEventListener("input", function () { setStr(+this.value); });
		$("vd-cmp-keep").addEventListener("change", function () { cl.keep = +this.value || 0; setStr(Math.round(cl.str * 100)); });
		$("vd-cmp-strdn").onclick = function () { setStr(Math.round(cl.str * 100) - 1); };
		$("vd-cmp-strup").onclick = function () { setStr(Math.round(cl.str * 100) + 1); };
		$("vd-cmp-reset").onclick = function () { setStr(Math.round(curStr() * 100)); };
		$("vd-cmp-apply").onclick = applyStr;
		$("vd-cmp-q").onclick = function () { help = !help; $("vd-cmp-help").hidden = !help; this.setAttribute("aria-expanded", help ? "true" : "false"); };
		$("vd-cmp-play").onclick = function () { if (srcs.length) stop(); else play(); };
		$("vd-dlg").querySelectorAll("[data-ab]").forEach(function (b) { b.onclick = function () { setMode(b.getAttribute("data-ab")); }; });
		$("vd-cmp-match").onchange = function () { cl.match = this.checked; if (cl.data) { bufs = null; build(); restart(); } };
		$("vd-cmp-loop").onchange = function () { cl.loop = this.checked; };
		$("vd-cmp-len").onchange = function () { cl.len = +this.value; place(cl.t0 + cl.pos - cl.len / 2); load(); };
		$("vd-cmp-prev").onclick = function () { place(cl.t0 - (cl.t1 - cl.t0)); load(); };
		$("vd-cmp-next").onclick = function () { place(cl.t1); load(); };
		$("vd-cmp-close").onclick = closeDialog;
		$("vd-dlg").addEventListener("keydown", function (e) {
			if (e.target.tagName === "SELECT" || (e.target.tagName === "INPUT" && e.target.type !== "range" && e.target.type !== "checkbox")) return;
			if (e.key === " ") { e.preventDefault(); e.stopPropagation(); $("vd-cmp-play").click(); }
			else if (e.key === "b" || e.key === "B") { e.preventDefault(); e.stopPropagation(); setMode(cl.mode === "b" ? "a" : "b"); }
			else if (e.key === "n" || e.key === "N") { e.preventDefault(); e.stopPropagation(); setMode(cl.mode === "r" ? "a" : "r"); }
		});
		var ro = window.ResizeObserver ? new ResizeObserver(function () { draw(); }) : null; if (ro) ro.observe($("vd-cmp-rows"));
		var prevClose = dlgClose; dlgClose = function () { if (ro) ro.disconnect(); prevClose(); };
		dnButtons(); load();
	};

	/* ---------- export dialog ---------- */
	function tabTask(label) { return window.MESTabProgress ? window.MESTabProgress.task(label) : { set: function () {}, label: function () {}, done: function () {}, fail: function () {}, stop: function () {} }; }
	var exporting = null;
	/* ---------- hand the finished MP4 to the Video Compressor (same IndexedDB "mes-handoff" as the photo tools) ----------
	 * A file written to disk is passed as its file handle (nothing is copied, even for a 6 GB video); a file made in memory is passed as the blob.
	 * The tab is opened inside the Export click (pop-up blockers allow that) and waits until the export is done. */
	function waitTab(name) {
		var w = null; try { w = window.open("about:blank", "_blank"); } catch (e) { /* blocked */ }
		if (!w) return null;
		try { w.document.title = "Waiting for the export..."; w.document.body.style.cssText = "font:16px Arial,sans-serif;background:#11151c;color:#e2e8f0;padding:2em;line-height:1.5"; w.document.body.innerHTML = "<h2>MES Video Compressor</h2><p>Waiting for the MES Video Editor to finish exporting <b></b>.</p><p>Keep this tab open: the video opens here by itself when it is done.</p>"; w.document.querySelector("b").textContent = name; } catch (e) { /* ignore */ }
		return w;
	}
	// a picture clip's file to MES 3D Photo & Parallax (/parallax): it opens there as a card; its MP4 comes back with "Send to Video Editor"
	async function sendToParallax(m) {
		var tab = null; try { tab = window.open("about:blank", "_blank"); } catch (e) { tab = null; }
		try {
			var blob = m.file || (await VE.mediaStored(m.id) || {}).file; if (!blob) throw new Error("the picture is not in this browser any more");
			var id = Date.now().toString(36) + Math.random().toString(36).slice(2, 10), db = await handoffDb();
			await new Promise(function (res, rej) { var t = db.transaction("h", "readwrite"); t.objectStore("h").put({ t: Date.now(), files: [{ name: m.name || "picture.png", type: blob.type || "image/png", blob: blob }] }, id); t.oncomplete = res; t.onerror = function () { rej(t.error); }; });
			db.close();
			var url = "/parallax?handoff=" + encodeURIComponent(id);
			if (tab && !tab.closed) tab.location.href = url; else location.href = url;
		} catch (e) { if (tab) { try { tab.close(); } catch (x) { /* ignore */ } } toast("Could not open the picture in 3D Photo & Parallax: " + (e && e.message || e)); }
	}
	function handoffDb() { return new Promise(function (res, rej) { var r = indexedDB.open("mes-handoff", 1); r.onupgradeneeded = function () { r.result.createObjectStore("h"); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
	async function sendToCompressor(handle, blob, name, tab) {
		if (!tab) { try { tab = window.open("about:blank", "_blank"); } catch (e) { tab = null; } }
		try {
			var id = Date.now().toString(36) + Math.random().toString(36).slice(2, 10), item = handle ? { name: name, type: "video/mp4", handle: handle } : { name: name, type: "video/mp4", blob: blob };
			var db = await handoffDb();
			await new Promise(function (res, rej) { var t = db.transaction("h", "readwrite"), st = t.objectStore("h"), cur = st.openCursor(); cur.onsuccess = function () { var c = cur.result; if (!c) return; if (!c.value || Date.now() - c.value.t > 3600e3) c.delete(); c.continue(); }; st.put({ t: Date.now(), files: [item] }, id); t.oncomplete = res; t.onerror = function () { rej(t.error); }; });
			db.close();
			var url = "/compress-video?handoff=" + encodeURIComponent(id);
			if (tab && !tab.closed) tab.location.href = url;
			else toast("Your browser blocked the new tab: press “Make it smaller in the Video Compressor” to open it.", 7000);
		} catch (e) { if (tab) { try { tab.close(); } catch (x) { /* ignore */ } } toast("Could not hand the video over: " + (e && e.message || e)); }
	}
	function openExport() {
		var p = VE.P, d = V.duration(p);
		if (!d) { toast("The timeline is empty: add a clip first."); return; }
		if (!window.VideoEncoder) { toast("This browser cannot export video. Use Chrome, Edge or Brave on a computer."); return; }
		P.pause();
		var mk = p.marks || {}, hasMarks = marksOk();
		var sizes = V.EXPORT_SIZES.map(function (s) { var z = V.exportSize(p, s[0]); return '<option value="' + s[0] + '"' + ((UI.exSize || "project") === s[0] ? " selected" : "") + ">" + s[1] + " · " + z.w + "×" + z.h + "</option>"; }).join("");
		var h = '<h3>Export MP4</h3><div class="vd-grid"><label class="vd-f"><span>Size</span><select id="vd-x-size">' + sizes + '</select></label><label class="vd-f"><span>Frame rate</span><select id="vd-x-fps">' + [p.fps].concat([24, 25, 30, 60].filter(function (f) { return Math.abs(f - p.fps) > 0.01; })).map(function (f, k) { return '<option value="' + f + '">' + f + " fps" + (k ? "" : " (project)") + "</option>"; }).join("") + '</select></label>' +
			'<label class="vd-f"><span>Quality</span><select id="vd-x-q"><option value="high">High (bigger file)</option><option value="balanced">Balanced</option><option value="small">Smaller file</option></select></label>' +
			'<label class="vd-f"><span>What</span><select id="vd-x-range"><option value="all">The whole video (' + V.tc(d, p.fps) + ')</option>' + (hasMarks ? '<option value="marks">Only the marked part (' + V.tc(mk.out - mk.in, p.fps) + ")</option>" : "") + "</select></label></div>" +
			'<label class="vd-f vd-wide"><span>File name</span><input type="text" id="vd-x-name" value="' + esc((p.name || "video").replace(/[\\/:*?"<>|]+/g, "-")) + '.mp4"></label>' +
			(window.showSaveFilePicker ? '<div class="vd-checks"><label><input type="checkbox" id="vd-x-disk"' + (UI.exDisk !== false ? " checked" : "") + "> Write it straight to a file I choose (best for long videos)</label></div>" : '<p class="vd-sub">The MP4 is made in memory and downloaded at the end.' + (navigator.brave ? " Brave can write straight to disk if you turn on brave://flags/#file-system-access-api." : "") + "</p>") +
			'<div class="vd-checks"><label title="A tab opens now and waits; when the export is done the MP4 opens in the MES Video Compressor (constant quality, usually much smaller). Nothing is uploaded."><input type="checkbox" id="vd-x-cmp"' + (UI.exCmp ? " checked" : "") + '> Then make it smaller in the Video Compressor</label><label title="While it exports, the browser tab shows the percent done and the time left. Remembered for every MES tool."><input type="checkbox" class="mes-tp-ck"' + (!window.MESTabProgress || window.MESTabProgress.enabled() ? " checked" : "") + '> Show progress in the browser tab</label></div>' + '<p class="vd-sub" id="vd-x-est"></p><div class="vd-xprog" id="vd-x-prog" hidden><div class="vd-bar"><i id="vd-x-bar"></i></div><p id="vd-x-txt" aria-live="polite"></p></div>' +
			'<div class="vd-row vd-end"><button type="button" class="vd-btn" id="vd-x-cancel">Close</button><button type="button" class="vd-btn vd-primary" id="vd-x-go">Export</button></div>';
		dialog(h);
		$("vd-x-q").value = UI.exQ || "balanced";
		function est() { var z = V.exportSize(p, $("vd-x-size").value), f = +$("vd-x-fps").value, len = $("vd-x-range").value === "marks" ? mk.out - mk.in : d, br = V.bitrate(z.w, z.h, f, $("vd-x-q").value) + 192000; $("vd-x-est").textContent = "About " + C.formatBytes(br * len / 8) + " (" + (br / 1e6).toFixed(1) + " Mbit/s)."; }
		["vd-x-size", "vd-x-fps", "vd-x-q", "vd-x-range"].forEach(function (id) { $(id).onchange = est; }); est();
		$("vd-x-cancel").onclick = function () { if (exporting) { exporting.cancel = true; return; } closeDialog(); };
		$("vd-x-go").onclick = async function () {
			var size = $("vd-x-size").value, z = V.exportSize(p, size), fps = +$("vd-x-fps").value, q = $("vd-x-q").value, range = $("vd-x-range").value, name = ($("vd-x-name").value || "video.mp4").replace(/[\\/:*?"<>|]+/g, "-"); if (!/\.mp4$/i.test(name)) name += ".mp4";
			var disk = $("vd-x-disk") && $("vd-x-disk").checked, wantCmp = $("vd-x-cmp").checked; UI.exSize = size; UI.exQ = q; UI.exDisk = disk; UI.exCmp = wantCmp; saveUI();
			var handle = null;
			if (disk) { try { handle = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: "MP4 video", accept: { "video/mp4": [".mp4"] } }] }); } catch (e) { return; } }
			var cmpTab = wantCmp ? waitTab(name) : null;
			var go = $("vd-x-go"); go.disabled = true; $("vd-x-cancel").textContent = "Cancel"; $("vd-x-prog").hidden = false;
			exporting = { cancel: false }; var tp = tabTask("Exporting " + name);
			try {
				var res = await VE.exportVideo({ w: z.w, h: z.h, fps: fps, quality: q, a: range === "marks" ? mk.in : 0, b: range === "marks" ? mk.out : d, handle: handle,
					cancelled: function () { return exporting && exporting.cancel; },
					onProgress: function (f, txt) { tp.set(f); $("vd-x-bar").style.width = Math.round(f * 100) + "%"; $("vd-x-txt").textContent = Math.round(f * 100) + "% · " + txt; } });
				var url = res.blob ? URL.createObjectURL(res.blob) : null;
				$("vd-x-txt").innerHTML = "<b>Done</b>: " + esc(name) + ", " + C.formatBytes(res.size) + " in " + V.short(res.secs).replace(/\.\d$/, "") + (res.sound ? "" : " (without sound)") + "." + (url ? ' <a class="vd-btn vd-primary" href="' + url + '" download="' + esc(name) + '">Download</a>' : " Saved where you chose.");
				$("vd-x-bar").style.width = "100%"; tp.done(C.formatBytes(res.size));
				var cb = document.createElement("button"); cb.type = "button"; cb.className = "vd-btn vd-sm"; cb.textContent = "Make it smaller in the Video Compressor \u2197"; cb.title = "Opens the MES Video Compressor in a new tab with this MP4 already added";
				cb.onclick = function () { sendToCompressor(handle, res.blob, name, null); }; $("vd-x-txt").appendChild(document.createTextNode(" ")); $("vd-x-txt").appendChild(cb);
				if (cmpTab) { sendToCompressor(handle, res.blob, name, cmpTab); cmpTab = null; } else if (wantCmp) toast("Your browser blocked the Video Compressor tab: press \u201cMake it smaller in the Video Compressor\u201d.", 8000);
				if (url) { var v = document.createElement("video"); v.controls = true; v.src = url; v.className = "vd-xvid"; $("vd-x-prog").appendChild(v); }
			} catch (e) { tp.fail(/Cancelled/.test(e.message) ? "Cancelled" : "Failed"); $("vd-x-txt").textContent = /Cancelled/.test(e.message) ? "Export cancelled." : "Export failed: " + e.message; if (window.console) console.error(e); if (cmpTab) { try { cmpTab.close(); } catch (x) { /* ignore */ } } }
			exporting = null; go.disabled = false; $("vd-x-cancel").textContent = "Close";
		};
	}
	var dlgClose = null;
	function dialog(h) { if (dlgClose) { var f0 = dlgClose; dlgClose = null; f0(); } $("vd-dlg").className = "vd-dlg"; $("vd-dlg").innerHTML = h; $("vd-modal").hidden = false; setTimeout(function () { var f = $("vd-dlg").querySelector(matchMedia("(pointer: coarse)").matches ? "button" : "select, input, button"); if (f) f.focus(); }, 30); }
	function closeDialog() { if (exporting) return; $("vd-modal").hidden = true; if (dlgClose) { var f0 = dlgClose; dlgClose = null; f0(); } }
	$("vd-modal").addEventListener("click", function (e) { if (e.target === this) closeDialog(); });
	$("vd-export").onclick = openExport;

	/* ---------- arrow keys after clicking the preview: move the selected picture / title (1 video pixel, Shift = 10) ---------- */
	VE.kbFocus = "tl";
	// a click on the preview or the timeline takes the keyboard away from a text box (else Ctrl+Z / arrows went to that box)
	document.addEventListener("pointerdown", function (e) {
		if (!app.contains(e.target)) return; var pv = !!e.target.closest("#vd-canvas"); VE.kbFocus = pv ? "pv" : "tl";
		var ae = document.activeElement; if ((pv || e.target.closest("#vd-tlscroll")) && ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && ae !== e.target) ae.blur();
	}, true);
	var nudgeT = 0;
	VE.flushPending = function () { if (nudgeT) { clearTimeout(nudgeT); nudgeT = 0; VE.commit("Nudge"); } };
	function nudgeTargets() { return VE.selected().filter(function (c) { var tr = V.track(VE.P, c.track); return c.type !== "audio" && !(tr && tr.lock) && V.active(c, VE.t); }); }
	VE.nudge = function (dx, dy) {
		var list = nudgeTargets(); if (!list.length) return false;
		var tol = 0.5 / VE.P.fps, blocked = false;
		list.forEach(function (c) {
			var rel = VE.t - c.start; if (c.anims && V.animRunning && V.animRunning(c, rel, tol)) { blocked = true; return; }
			var pos = V.posAt(c, VE.t);
			if (dx) V.setPropAt(c, rel, "x", Math.round((pos.x + dx / VE.P.w) * 10000) / 10000, tol);
			if (dy) V.setPropAt(c, rel, "y", Math.round((pos.y + dy / VE.P.h) * 10000) / 10000, tol);
		});
		if (blocked) toast("The playhead is inside an animation: move it to the animation's start or end to move the clip there.");
		VE.emit("live"); VE.preview.draw();
		clearTimeout(nudgeT); nudgeT = setTimeout(function () { nudgeT = 0; VE.commit("Nudge"); }, 450);   // one undo step for a burst of presses
		return true;
	};

	/* ---------- your own keyboard shortcuts (Keys > Change keys); saved in localStorage mes-video-editor:keys ---------- */
	var KACT = [
		["play", "Play / pause", "Playback", ["Space"]], ["pause", "Stop", "Playback", ["K"]],
		["fwd", "Play forward (again: 2×, 4×)", "Playback", ["L"]], ["rev", "Play backwards (again: 2×, 4×)", "Playback", ["J"]],
		["secBack", "One second back", "Playback", ["Z"]], ["secFwd", "One second forward", "Playback", ["X"]],
		["frameBack", "One frame back", "Playback", [","]], ["frameFwd", "One frame forward", "Playback", ["V", "."]],
		["slower", "Speed 0.05× slower", "Preview speed", ["["]], ["faster", "Speed 0.05× faster", "Preview speed", ["]"]],
		["speed1", "Speed 1× (press again: back)", "Preview speed", ["Y", "U"]], ["speed2", "Speed 2× (press again: back)", "Preview speed", ["P"]],
		["secPrev", "Previous section", "Playback", ["{"]], ["secNext", "Next section", "Playback", ["}"]],
		["prevSpeed", "Back to the previous speed", "Preview speed", []], ["captions", "Show / hide the captions (like YouTube)", "View", ["C"]], ["keys", "Show / hide this list of keys", "View", ["?"]],
		["presetDown", "Previous speed in the list", "Preview speed", ["<"]], ["presetUp", "Next speed in the list", "Preview speed", [">"]],
		["split", "Split the selected clips at the playhead (nothing selected: every layer)", "Editing", ["S", "Shift+T"]], ["splitAll", "Split all layers at the playhead", "Editing", ["Shift+S"]], ["markIn", "Mark in", "Editing", ["I"]], ["markOut", "Mark out", "Editing", ["O"]], ["secAdd", "Start a section at the playhead", "Editing", ["M"]], ["playOnly", "Play only a part (again: everything)", "Playback", ["Q"]],
		["title", "Add a title", "Editing", ["T"]], ["narrate", "Narration pane", "Editing", ["N"]], ["record", "Record narration (again: stop)", "Editing", ["R"]],
		["fill", "Preview fills the window", "View", ["F"]], ["fullscreen", "Preview full screen", "View", ["Shift+F"]], ["win", "Whole editor fills the window", "View", ["W"]],
		["guides", "Safe-area guides", "View", ["G"]], ["hand", "Hand tool (move the preview)", "View", ["H"]], ["bar", "Size of the bars", "View", ["B"]],
		["zoomIn", "Zoom the timeline in", "View", ["=", "+"]], ["zoomOut", "Zoom the timeline out", "View", ["-", "_"]]
	];
	var KRUN = {
		play: function (e) { if (e.repeat) return; if (e.key === " " && P.hover && !P.playing) P.spaceDown(); else P.toggle(); },
		pause: function () { P.pause(); },
		fwd: function () { if (P.playing && !P.rev) P.play(Math.min(8, P.rate * 2)); else P.play(1); },
		rev: function () { if (P.playing && P.rev) P.reverse(Math.min(8, P.rate * 2)); else P.reverse(1); },
		secBack: function () { VE.stepFrame(-1, true); }, secFwd: function () { VE.stepFrame(1, true); },
		frameBack: function () { VE.stepFrame(-1); }, frameFwd: function () { VE.stepFrame(1); },
		slower: function () { P.nudgeSpeed(-1); }, faster: function () { P.nudgeSpeed(1); },
		speed1: function () { VE.speedKey(1); }, speed2: function () { VE.speedKey(2); }, prevSpeed: function () { VE.prevSpeed(); }, captions: function () { VE.toggleCaps(); }, keys: function () { VE.toggleKeys(); },
		presetDown: function () { P.stepSpeed(-1); }, presetUp: function () { P.stepSpeed(1); },
		split: function (e) { if (!e.repeat) VE.split(); }, splitAll: function (e) { if (!e.repeat) VE.splitAll(); }, markIn: function () { mark("in"); }, markOut: function () { mark("out"); }, secAdd: function (e) { if (!e.repeat) VE.addSectionHere(); }, playOnly: function (e) { if (!e.repeat) VE.playOnly(); }, secPrev: function () { VE.goSection(-1); }, secNext: function () { VE.goSection(1); },
		title: function () { VE.addTitle(); }, narrate: function () { openNarrate(); }, record: function () { VE.recToggle(); },
		fill: function () { setPv(!app.classList.contains("vd-pvfill")); }, fullscreen: function () { $("vd-fs").click(); }, win: function () { setWin(!UI.win); },
		guides: function () { $("vd-vzguide").click(); }, hand: function () { P.setHand(!P.hand); }, bar: function () { VE.cycleBar(); },
		zoomIn: function () { VE.tl.zoom(VE.pps * 1.5); }, zoomOut: function () { VE.tl.zoom(VE.pps / 1.5); }
	};
	var KFIXED = /^(Escape|Tab|Enter|Backspace|Delete|Home|End|PageUp|PageDown|ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Shift|Control|Alt|Meta|CapsLock|ContextMenu|Dead|Unidentified|Process)$/;
	var kCustom = {}; try { kCustom = JSON.parse(localStorage.getItem("mes-video-editor:keys") || "{}") || {}; } catch (x) { kCustom = {}; }
	function kSave() { try { if (Object.keys(kCustom).length) localStorage.setItem("mes-video-editor:keys", JSON.stringify(kCustom)); else localStorage.removeItem("mes-video-editor:keys"); } catch (x) { /* ignore */ } }
	function kDef(a) { for (var i = 0; i < KACT.length; i++) if (KACT[i][0] === a) return KACT[i]; return null; }
	function kKeys(a) { return kCustom[a] ? kCustom[a].slice() : kDef(a)[3].slice(); }
	function kChanged(a) { return !!kCustom[a] && kCustom[a].join("|") !== kDef(a)[3].join("|"); }
	function kSet(a, list) { if (list.join("|") === kDef(a)[3].join("|")) delete kCustom[a]; else kCustom[a] = list; }
	// a key the visitor chose wins over the same key as a default (new defaults may come later)
	function kMap() { var m = {}; [false, true].forEach(function (own) { KACT.forEach(function (d) { if (!!kCustom[d[0]] === own) kKeys(d[0]).forEach(function (k) { m[k] = d[0]; }); }); }); return m; }
	function keyOf(a) { return kKeys(a).filter(function (k) { return kMap()[k] === a; }).map(function (k) { return k.replace("Shift+", "\u21e7"); })[0] || ""; }
	// the Split buttons show the keys they really have (also after Change keys)
	function kButtons() {
		var app2 = !!window.MESDesk, T = { split: "Split the selected clips at the playhead; with nothing selected, every layer", splitAll: "Split all layers at the playhead" };
		[["vd-split", "split"], ["vd-split2", "split"], ["vd-splitall", "splitAll"], ["vd-splitall2", "splitAll"]].forEach(function (x) {
			var b = $(x[0]), ks = kKeys(x[1]).filter(function (k) { return kMap()[k] === x[1]; }).map(kLabel); if (!b) return;
			if (app2) ks.push((mac ? "Cmd" : "Ctrl") + (x[1] === "split" ? " + T" : " + Shift + T"));
			b.title = T[x[1]] + (ks.length ? " (" + ks.join(" or ") + ")" : ""); b.querySelector("kbd").textContent = keyOf(x[1]);
		});
	}
	var kDefaults = {}; KACT.forEach(function (d) { d[3].forEach(function (k) { kDefaults[k] = 1; }); });
	// a pressed key as a name: letters upper case with "Shift+" when Shift is held, "Space", other keys as the browser names them
	function kName(e) { var k = e.key; if (k === " " || k === "Spacebar") return "Space"; if (/^[a-z]$/i.test(k)) return (e.shiftKey ? "Shift+" : "") + k.toUpperCase(); return k; }
	function kLabel(k) { return k === "Space" ? "Space" : k.replace("Shift+", "Shift + "); }
	// called by the keyboard handler: true when the key belonged to a shortcut (done, or a default key you moved elsewhere)
	VE.runShortcut = function (e) {
		var n = kName(e), m = kMap(), plain = /^Shift\+/.test(n) ? n.slice(6) : null, a = m[n] || (plain && m[plain]);   // Shift + a letter does what the letter does unless it has its own shortcut
		if (a) { e.preventDefault(); KRUN[a](e); return true; }
		return !!(kDefaults[n] || (plain && kDefaults[plain]));
	};
	function kHelpRows() {
		kButtons();
		var el = $("vd-keysdyn"); if (!el) return;
		el.innerHTML = KACT.map(function (d) { var ks = kKeys(d[0]); return "<dt>" + (ks.length ? ks.map(function (k) { return esc(kLabel(k)); }).join(" or ") : "<i>none</i>") + "</dt><dd>" + esc(d[1]) + "</dd>"; }).join("");
	}
	kHelpRows();
	function openKeys() {
		var wait = null, note = "", q = "";
		function row(d) {
			var a = d[0], ks = kKeys(a);
			return '<div class="vd-krow' + (kChanged(a) ? " is-chg" : "") + '" data-a="' + a + '"><span class="vd-kname">' + esc(d[1]) + '</span><span class="vd-kkeys">' +
				ks.map(function (k, i) { var w = wait && wait.a === a && wait.i === i; return '<span class="vd-kchip' + (w ? " is-wait" : "") + '"><button type="button" class="vd-kset" data-i="' + i + '" title="Click, then press the new key">' + (w ? "Press a key…" : "<kbd>" + esc(kLabel(k)) + "</kbd>") + '</button><button type="button" class="vd-kdel" data-i="' + i + '" title="Remove this key" aria-label="Remove ' + esc(kLabel(k)) + '">&times;</button></span>'; }).join("") +
				(wait && wait.a === a && wait.i === -1 ? '<span class="vd-kchip is-wait"><button type="button" class="vd-kset">Press a key…</button></span>' : "") +
				'<button type="button" class="vd-kadd" title="Add another key for this" aria-label="Add a key for ' + esc(d[1]) + '">+ key</button></span>' +
				'<button type="button" class="vd-krst" title="Back to ' + esc(d[3].map(kLabel).join(" or ")) + '"' + (kChanged(a) ? "" : " hidden") + '>&#8634;</button></div>';
		}
		function paint() {
			var box = $("vd-klist"); if (!box) return; var h = "", grp = "", lq = q.toLowerCase();
			KACT.forEach(function (d) {
				if (lq && (d[1] + " " + kKeys(d[0]).join(" ")).toLowerCase().indexOf(lq) < 0) return;
				if (d[2] !== grp) { grp = d[2]; h += "<h4>" + esc(grp) + "</h4>"; }
				h += row(d);
			});
			box.innerHTML = h || '<p class="vd-sub">Nothing matches.</p>';
			$("vd-knote").textContent = note; $("vd-knote").hidden = !note;
			$("vd-kreset").disabled = !Object.keys(kCustom).length;
		}
		dialog('<h3>Keyboard shortcuts</h3><p class="vd-dtxt">Click a key, then press the new one. <b>+ key</b> gives an action a second key, &times; removes one. A key can only do one thing, so taking one that is already used moves it here.</p>' + (window.MESKeys ? MESKeys.tick() : "") +
			'<input type="search" class="vd-ksearch" id="vd-ksearch" placeholder="Find an action or a key…" aria-label="Find an action or a key">' +
			'<p class="vd-knote" id="vd-knote" role="status" hidden></p><div class="vd-klist" id="vd-klist"></div>' +
			'<p class="vd-sub">Always the same: arrows, Home / End, Page Up / Down, Delete, Esc, and the Ctrl / Alt keys (Ctrl+Z, Ctrl+S…).</p>' +
			'<div class="vd-row"><button type="button" class="vd-btn" id="vd-kreset">Reset all</button><span class="vd-sp"></span><button type="button" class="vd-btn vd-primary" id="vd-kdone">Done</button></div>');
		$("vd-dlg").classList.add("vd-kdlg");
		function onKey(e) {
			if (!wait) return;
			e.preventDefault(); e.stopImmediatePropagation();
			if (e.key === "Escape") { wait = null; note = ""; paint(); return; }
			if (e.ctrlKey || e.metaKey || e.altKey) { note = "Ctrl, Cmd and Alt keys are kept for the built-in shortcuts: press a key on its own (Shift is fine)."; paint(); return; }
			if (KFIXED.test(e.key)) { if (/^(Shift|Control|Alt|Meta|CapsLock)$/.test(e.key)) return; note = kLabel(e.key) + " always does the same thing here, so it can't be changed. Pick another key."; paint(); return; }
			var n = kName(e), a = wait.a, list = kKeys(a), m = kMap(), other = m[n];
			note = "";
			if (other && other !== a) { kSet(other, kKeys(other).filter(function (k) { return k !== n; })); note = kLabel(n) + " was on “" + kDef(other)[1] + "”; that one has " + (kKeys(other).length ? "only " + kKeys(other).map(kLabel).join(" or ") : "no key") + " now."; }
			list = list.filter(function (k) { return k !== n; });
			if (wait.i >= 0 && wait.i < kKeys(a).length) { var old = kKeys(a)[wait.i]; var at = list.indexOf(old); if (at >= 0) list[at] = n; else list.push(n); } else list.push(n);
			kSet(a, list); kSave(); kHelpRows(); wait = null; paint();
		}
		window.addEventListener("keydown", onKey, true);
		var prev = dlgClose; dlgClose = function () { window.removeEventListener("keydown", onKey, true); if (prev) prev(); };
		$("vd-klist").addEventListener("click", function (e) {
			var r = e.target.closest(".vd-krow"); if (!r) return; var a = r.getAttribute("data-a"), b = e.target.closest("button"); if (!b) return;
			if (b.classList.contains("vd-kset")) { var i = b.hasAttribute("data-i") ? +b.getAttribute("data-i") : -1; wait = wait && wait.a === a && wait.i === i ? null : { a: a, i: i }; }
			else if (b.classList.contains("vd-kadd")) wait = { a: a, i: -1 };
			else if (b.classList.contains("vd-kdel")) { var l = kKeys(a); l.splice(+b.getAttribute("data-i"), 1); kSet(a, l); kSave(); kHelpRows(); wait = null; note = l.length ? "" : "“" + kDef(a)[1] + "” has no key now (the button still works)."; }
			else if (b.classList.contains("vd-krst")) { delete kCustom[a]; var m = kMap(); kDef(a)[3].forEach(function (k) { var o = m[k]; if (o && o !== a) kSet(o, kKeys(o).filter(function (x) { return x !== k; })); }); kSave(); kHelpRows(); wait = null; note = ""; }
			paint();
			var w = $("vd-klist").querySelector(".is-wait .vd-kset"); if (w) w.focus();
		});
		$("vd-ksearch").addEventListener("input", function () { q = this.value.trim(); wait = null; paint(); });
		$("vd-ksearch").addEventListener("keydown", function (e) { e.stopPropagation(); });
		$("vd-kreset").onclick = function () { if (!confirm("Put every shortcut back to how it was?")) return; kCustom = {}; kSave(); kHelpRows(); wait = null; note = "Every key is back to normal."; paint(); };
		$("vd-kdone").onclick = closeDialog;
		paint();
	}
	VE.openKeys = openKeys;
	$("vd-keyedit").onclick = function () { $("vd-keys").hidden = true; $("vd-help").setAttribute("aria-expanded", "false"); openKeys(); };

	/* ---------- keyboard ---------- */
	document.addEventListener("keydown", function (e) {
		var tg = e.target, tn = (tg && tg.tagName) || "";
		if (/^(INPUT|TEXTAREA|SELECT)$/.test(tn) && !(e.key === "Escape")) { if (!((e.ctrlKey || e.metaKey) && /^[sez]$/i.test(e.key) && tn !== "TEXTAREA" && tn !== "INPUT")) return; }
		if (!app.contains(tg) && tg !== document.body && !UI.win && !app.classList.contains("vd-pvfill")) return;
		var k = e.key, mod = e.ctrlKey || e.metaKey, f = 1 / VE.P.fps;
		if (!$("vd-modal").hidden) { if (k === "Escape") closeDialog(); return; }
		if (mod && (k === "z" || k === "Z")) { e.preventDefault(); if (e.shiftKey) VE.redo(); else VE.undo(); return; }
		if (mod && (k === "y" || k === "Y")) { e.preventDefault(); VE.redo(); return; }
		if (mod && (k === "s" || k === "S" || e.code === "KeyS")) { if (e.shiftKey !== e.altKey) return; e.preventDefault(); saveProject(e.shiftKey); return; }   // Save as = Ctrl+Alt+Shift+S; with only Shift or only Alt the keys are MES Screenshot's
		if (mod && (k === "e" || k === "E")) { e.preventDefault(); openExport(); return; }
		if (mod && (k === "i" || k === "I")) { e.preventDefault(); $("vd-file").click(); return; }
		if (mod && !e.altKey && (k === "t" || k === "T")) { e.preventDefault(); if (e.repeat) return; if (e.shiftKey) VE.splitAll(); else VE.split(); return; }   // Camtasia's own keys on a Mac; a browser keeps them for its tabs, the programs don't
		if (mod && (k === "d" || k === "D")) { e.preventDefault(); VE.duplicate(); return; }
		if (mod && (k === "g" || k === "G")) { e.preventDefault(); if (e.shiftKey) VE.ungroupSel(); else VE.groupSel(); return; }
		if (mod && !e.shiftKey && !e.altKey && /^[cx]$/i.test(k) && !String(window.getSelection && window.getSelection() || "")) { if (VE.selected().length) { e.preventDefault(); if (/x/i.test(k)) VE.cutAny(); else VE.copyAny(); } return; }
		if (mod && !e.shiftKey && !e.altKey && (k === "v" || k === "V")) { VE.pasteKey(); return; }   // the paste event (if the browser sends one) cancels this and decides
		if (e.altKey && !mod && (k === "ArrowUp" || k === "ArrowDown")) { e.preventDefault(); VE.moveRow(k === "ArrowUp" ? -1 : 1); return; }
		if (mod && e.shiftKey && (k === "a" || k === "A")) { e.preventDefault(); var ss = VE.selected(); if (VE.canCombine(ss)) VE.combine(ss); else VE.separate(ss); return; }
		if (mod && (k === "a" || k === "A")) { e.preventDefault(); VE.sel = VE.P.clips.map(function (c) { return c.id; }); VE.emit("select"); return; }
		if ((mod || e.ctrlKey) && e.altKey && (k === "ArrowLeft" || k === "ArrowRight")) { e.preventDefault(); VE.goEdit(k === "ArrowRight" ? 1 : -1); return; }
		if (mod && (k === "g" || k === "G")) { e.preventDefault(); tin.focus(); return; }
		if (mod && (k === "Home" || k === "End")) { e.preventDefault(); P.seek(k === "Home" ? 0 : V.duration(VE.P)); VE.tl.reveal(VE.t); return; }
		if (e.altKey && !mod && (k === "ArrowLeft" || k === "ArrowRight")) { e.preventDefault(); VE.jump(k === "ArrowLeft" ? -1 : 1); return; }
		if (mod || e.altKey) return;
		if (VE.kbFocus === "pv" && /^Arrow(Left|Right|Up|Down)$/.test(k)) {
			var st = e.shiftKey ? 10 : 1;
			if (VE.nudge(k === "ArrowLeft" ? -st : k === "ArrowRight" ? st : 0, k === "ArrowUp" ? -st : k === "ArrowDown" ? st : 0)) { e.preventDefault(); return; }
		}
		if (VE.runShortcut(e)) return;
		var h = true;
		switch (k) {
			case " ": if (e.repeat) break; if (P.hover && !P.playing) P.spaceDown(); else P.toggle(); break;   // over the preview: hold Space and drag to move the view
			case "g": case "G": if (mod) { if (e.shiftKey) VE.ungroupSel(); else VE.groupSel(); } else $("vd-vzguide").click(); break;
			case "h": case "H": P.setHand(!P.hand); break;
			case "k": case "K": P.pause(); break;
			case "[": P.nudgeSpeed(-1); break;
			case "]": P.nudgeSpeed(1); break;
			case "y": case "Y": case "u": case "U": VE.speedKey(1); break;
			case "p": case "P": VE.speedKey(2); break;
			case "<": case ",": if (k === "<" || e.shiftKey) P.stepSpeed(-1); else VE.stepFrame(-1); break;
			case ">": case ".": if (k === ">" || e.shiftKey) P.stepSpeed(1); else VE.stepFrame(1); break;
			case "ArrowUp": VE.goEdit(-1); break; case "ArrowDown": VE.goEdit(1); break;
			case "l": case "L": if (P.playing && !P.rev) P.play(Math.min(8, P.rate * 2)); else P.play(1); break;
			case "j": case "J": if (P.playing && P.rev) P.reverse(Math.min(8, P.rate * 2)); else P.reverse(1); break;
			case "ArrowLeft": VE.stepFrame(-1, e.shiftKey); break;
			case "ArrowRight": VE.stepFrame(1, e.shiftKey); break;
			case "Home": P.seek(0); VE.tl.reveal(0); break; case "End": P.seek(V.duration(VE.P)); VE.tl.reveal(VE.t); break;
			case "s": case "S": VE.split(); break;
			case "Delete": case "Backspace": VE.del(e.shiftKey); break;
			case "i": case "I": mark("in"); break; case "o": case "O": mark("out"); break;
			case "t": case "T": VE.addTitle(); break;
			case "n": case "N": openNarrate(); break;
			case "r": case "R": if (!e.ctrlKey && !e.metaKey && !e.altKey) VE.recToggle(); break;
			case "b": case "B": VE.cycleBar(); break;
			case "f": case "F": if (e.shiftKey) $("vd-fs").click(); else setPv(!app.classList.contains("vd-pvfill")); break;
			case "+": case "=": VE.tl.zoom(VE.pps * 1.5); break; case "-": case "_": VE.tl.zoom(VE.pps / 1.5); break;
			case "w": case "W": setWin(!UI.win); break;
			case "Escape": if (P.picking()) P.cancelPick(); else if (P.marking) P.setMarking(null); else if (app.classList.contains("vd-pvfill")) setPv(false); else if (P.range) VE.playOnly(true); else if (UI.win) setWin(false); else if (VE.sel.length || !VE.path().length) { VE.sel = []; VE.emit("select"); } else VE.leaveGroup(); break;
			default: h = false;
		}
		if (h) e.preventDefault();
	});
	window.addEventListener("beforeunload", function (e) { if (exporting || VE.bin.some(function (m) { return m.state === "working" && m.status && /Convert/.test(m.status); })) { e.preventDefault(); e.returnValue = ""; } });

	/* ---------- separate video and audio ---------- */
	VE.separate = function (list) {
		var vids = (list || []).filter(function (c) { return c.type === "video" && VE.hasSound(c) && !(V.track(VE.P, c.track) || {}).lock; });
		if (!vids.length) { toast("Select a video clip that has sound first."); return; }
		var made = [];
		vids.forEach(function (c) { var a = V.separateAudio(VE.P, c.id, V.uid("c"), V.uid("L"), function (vc) { return VE.addTrack("a", V.track(VE.P, vc.track), "above"); }); if (a) made.push(a.id); });
		VE.sel = made; VE.commit("Separate video and audio");
		toast("The sound is now its own clip on the layer below, linked to the video: moving, trimming, splitting or deleting one does the other too (Alt + drag moves just one). Drag the bottom edge of the track to make the waveform taller.", 9000);
	};
	$("vd-sep").onclick = function () { VE.separate(VE.selected()); };
	// "Fix sound in one ear": each clip's sound is sampled in a few places; a clip whose one channel is over 12 dB louder plays that side in both ears
	VE.fixEar = async function (list) {
		list = (list || []).filter(VE.hasSound); if (!list.length) { toast("Select a clip with sound first."); return; }
		var fixed = 0, ok = 0;
		for (var i = 0; i < list.length; i++) {
			var c = list[i], m = VE.media(c.media), d = c.out - c.in, votes = { left: 0, right: 0, "": 0 };
			for (var k = 0; k < 5; k++) { var s = c.in + d * (k + 0.5) / 5 - 1; try { var b = await VE.pcm(m, Math.max(c.in, s), Math.min(c.out, Math.max(c.in, s) + 2)); votes[V.oneEar(b)]++; } catch (e) { /* ignore */ } }
			var side = votes.left >= 3 ? "left" : votes.right >= 3 ? "right" : "";
			if (side && c.ch !== side) { c.ch = side; fixed++; } else if (!side) ok++;
		}
		if (fixed) { VE.commit("Fix sound in one ear"); toast(fixed + " clip" + (fixed > 1 ? "s" : "") + " now play" + (fixed > 1 ? "" : "s") + " the " + (list.length === 1 ? (list[0].ch === "left" ? "left" : "right") + " channel" : "louder side") + " in both ears.", 6000); }
		else toast(ok === list.length ? "The sound is in both ears already." : "Nothing to change.", 5000);
	};
	// "Combine into one clip": a video and its own sound (linked, or the same file side by side) become one clip again on the video's layer;
	// the sound's now-empty layer is removed. A video can only carry its own file's sound, so other pairs are explained (and offered a group).
	VE.canCombine = function (list) {
		list = (list || []).filter(Boolean); if (!list.length) return false;
		if (list.some(function (c) { return c.link && V.partners(VE.P, c).some(function (o) { return o.type !== c.type; }); })) return true;
		return !!V.linkCandidate(VE.P, list.length > 1 ? list : [list[0]]);
	};
	VE.combine = function (list) {
		list = (list || []).filter(Boolean);
		var v = list.filter(function (c) { return c.type === "video"; }), a = list.filter(function (c) { return c.type === "audio"; });
		if (!VE.canCombine(list)) {
			if (v.length && a.length && a.some(function (x) { return !v.some(function (y) { return y.media === x.media; }); }))
				toast("A video clip can only carry the sound from its own file, so a different sound (music, narration) stays on its own layer. Use Group (" + MK + "G) to keep them together: they then select, move and delete as one.", 9000);
			else toast("Select a video clip and its own sound (one that was separated) to combine them.", 6000);
			return;
		}
		var keys = {}, done = [], emptied = {};
		list.forEach(function (c) {
			if (!c.link) { var pr = V.linkCandidate(VE.P, list.length > 1 ? list : [c]); if (pr && !pr.v.link && !pr.a.link) V.linkPair(VE.P, pr, V.uid("L")); }
			if (!c.link || keys[c.link]) return; keys[c.link] = 1;
			V.partners(VE.P, c).concat([c]).forEach(function (x) { if (x.type === "audio") emptied[x.track] = 1; });
			var vv = V.joinAudio(VE.P, c.id); if (vv) done.push(vv.id);
		});
		if (!done.length) { toast("Those clips could not be combined."); return; }
		Object.keys(emptied).forEach(function (tid) { var t = V.track(VE.P, tid); if (t && !t.lock && !V.onTrack(VE.P, tid).length && VE.P.tracks.length > 1) VE.P.tracks = VE.P.tracks.filter(function (x) { return x !== t; }); });
		VE.sel = done; VE.commit("Combine into one clip");
		toast(done.length === 1 ? "Combined: the video plays its own sound again, on one layer." : done.length + " clips combined with their sound.", 5000);
	};
	VE.linkBack = function (pair) {
		if (!V.linkPair(VE.P, pair, V.uid("L"))) return;
		VE.sel = [pair.v.id, pair.a.id]; VE.commit("Link video and sound");
		toast("Linked again: the sound follows the video (same start and trim), and moving, trimming, splitting or deleting one does the other too.", 7000);
	};
	function linkSection(c) {
		var h = "", parts = V.partners(VE.P, c), gm = V.groupOf(VE.P, c);
		if (gm.length > 1) h += '<div class="vd-linkrow">&#128206; In a group of ' + gm.length + ' clips: clicking one selects them all, and they move and delete together (Alt + click picks just this one).<div class="vd-row"><button type="button" class="vd-btn vd-sm" id="vd-ungrp">Ungroup</button></div></div>';
		if (c.link && parts.length) {
			var o = parts[0], ot = V.track(VE.P, o.track);
			h += '<div class="vd-linkrow">&#128279; Linked to its ' + (o.type === "audio" ? "sound" : "video") + " on " + esc(ot ? ot.name : "another track") + '. Moving, trimming, splitting and deleting one does the other too (Alt + drag moves just this one).<div class="vd-row"><button type="button" class="vd-btn vd-sm" data-lk="unlink">Unlink</button>' +
				(c.type === "video" || o.type === "video" ? '<button type="button" class="vd-btn vd-sm" data-lk="join" title="Ctrl+Shift+A">Combine into one clip</button>' : "") + "</div></div>";
		} else if (c.type === "video" && c.noAudio) {
			h += '<div class="vd-linkrow">This clip plays no sound (it was separated).<div class="vd-row">' + (V.linkCandidate(VE.P, [c]) ? '<button type="button" class="vd-btn vd-sm" data-lk="join" title="Ctrl+Shift+A">Combine with its sound</button><button type="button" class="vd-btn vd-sm" data-lk="relink">&#128279; Link to its sound again</button>' : "") + '<button type="button" class="vd-btn vd-sm" data-lk="sndon">Play its own sound again</button></div></div>';
		} else if (c.type === "video" && VE.hasSound(c)) {
			h += '<div class="vd-row"><button type="button" class="vd-btn vd-sm" data-lk="sep" title="Ctrl+Shift+A">Separate video and audio</button></div>';
		} else if (c.type === "audio" && !c.link && V.linkCandidate(VE.P, [c])) {
			h += '<div class="vd-row"><button type="button" class="vd-btn vd-sm" data-lk="join" title="Ctrl+Shift+A">Combine with its video</button><button type="button" class="vd-btn vd-sm" data-lk="relink">&#128279; Link to its video again</button></div>';
		}
		return h;
	}
	function bindLink(c) {
		var ug = $("vd-ungrp"); if (ug) ug.onclick = function () { V.ungroup(VE.P, [c.id]); VE.commit("Ungroup"); };
		insp.querySelectorAll("[data-lk]").forEach(function (b) {
			b.onclick = function () {
				var a = b.getAttribute("data-lk");
				if (a === "sep") VE.separate([c]);
				else if (a === "unlink") { V.unlink(VE.P, c.id); VE.commit("Unlink"); }
				else if (a === "join") VE.combine([c]);
				else if (a === "relink") VE.linkBack(V.linkCandidate(VE.P, [c]));
				else if (a === "sndon") { c.noAudio = false; VE.commit("Sound on"); }
			};
		});
	}

	/* ---------- audio effects (properties) ---------- */
	var WINS = [[1, "Quick (1 s)"], [3, "Normal (3 s)"], [6, "Slow (6 s)"]], RATIOS = [1.5, 2, 3, 4, 6, 10];
	function fxSection(list) {
		var A = V.afxOf(list[0]), L = A.level, Cm = A.comp, D = A.duck;
		function chk(id, on, label) { return '<label><input type="checkbox" id="' + id + '"' + (on ? " checked" : "") + "> " + label + "</label>"; }
		var h = '<div class="vd-sec"><b>Audio effects</b><p class="vd-sub">Worked out from the sound as you play and export; your files are not changed.</p>';
		var LP = [[-23, "Quiet"], [-20, "Normal"], [-16, "Louder"], [-13, "Loudest"]], lt = Math.round(L.target * 10) / 10, lr = Math.max(L.maxUp, L.maxDown);
		h += '<div class="vd-fx' + (L.on ? " is-on" : "") + '">' + chk("vd-fx-lev", L.on, "Leveler (auto-level)") + '<p class="vd-sub">Like someone riding the volume knob for you: it turns quiet parts up and loud parts down, so the whole clip sits at one loudness.</p>' +
			(L.on ? '<canvas class="vd-lvpic" id="vd-fx-pic" height="96" aria-label="Sound level before (grey) and after (green) the leveler"></canvas>' +
				'<div class="vd-lvkey"><span class="vd-lvk-b">Before</span><span class="vd-lvk-a">After</span><span class="vd-lvk-t">Loudness it aims for</span>' + (L.lim !== false ? '<span class="vd-lvk-c">Never above</span>' : "") + "</div>" +
				'<p class="vd-sub vd-lvinfo" id="vd-fx-lvinfo"></p>' +
				'<div class="vd-f"><span>Make it louder or quieter</span>' + seg("vd-fx-lp", LP.map(function (q) { return [String(q[0]), q[1], q[1] + " (" + q[0] + " dB)"]; }), String(lt), "Loudness presets") + "</div>" +
				sld("vd-fx-lt", "Loudness", lt, 0.5, -40, -6, "dB", "How loud the leveler makes the sound (average level). Right = louder. -20 dB is a normal speaking level; -16 is louder, like most YouTube videos", -32, -10) +
				sld("vd-fx-lr", "How far it may turn up or down", lr, 1, 0, 30, "dB", "Small = gentle (keeps some of the natural ups and downs); big = very even. 12 dB suits most voices", 0, 30) +
				'<div class="vd-f"><span>How fast it reacts</span>' + seg("vd-fx-lw", WINS.map(function (w) { return [String(w[0]), w[1]]; }), String(WINS.filter(function (w) { return Math.abs(L.win - w[0]) < 1e-6; }).map(function (w) { return w[0]; })[0] || ""), "How fast the leveler reacts") + "</div>" +
				'<div class="vd-checks"><label><input type="checkbox" id="vd-fx-llim"' + (L.lim !== false ? " checked" : "") + "> Never clip (limiter)</label></div>" +
				'<p class="vd-sub">The limiter catches the loudest peaks just before they reach ' + (L.ceil == null ? -1 : L.ceil) + ' dB, so you can turn the loudness up without crackling or distortion.</p>' +
				'<details class="vd-more" id="vd-fx-lmore"' + (UI.lvMore ? " open" : "") + '><summary>More settings</summary><div class="vd-grid">' + num("vd-fx-lu", "Most boost", L.maxUp, 1, 0, 30, "dB", "The most it turns a quiet part up") + num("vd-fx-ld", "Most cut", L.maxDown, 1, 0, 30, "dB", "The most it turns a loud part down") +
				num("vd-fx-lc", "Never above", L.ceil == null ? -1 : L.ceil, 0.5, -12, 0, "dB", "The limiter's ceiling: no peak goes above this (-1 dB is safe for YouTube)") + num("vd-fx-lg", "Ignore sound below", L.gate, 1, -80, -20, "dB", "Quieter than this counts as silence: it is not turned up (so background hiss between sentences stays quiet)") + "</div></details>" +
				'<p class="vd-sub vd-lvhow"><b>To make it louder:</b> press <i>Louder</i> or move <i>Loudness</i> to the right. Everything comes up to that level together, and the limiter keeps the peaks from clipping, so it stays even and clean.</p>' : "") + "</div>";
		h += '<div class="vd-fx' + (Cm.on ? " is-on" : "") + '">' + chk("vd-fx-cmp", Cm.on, "Compressor") + '<p class="vd-sub">Turns down the loudest moments (above the threshold) so peaks and shouts sit closer to the rest.</p>' +
			(Cm.on ? '<div class="vd-grid">' + num("vd-fx-ct", "Threshold", Cm.thr, 1, -60, 0, "dB") + '<label class="vd-f"><span>Ratio</span><select id="vd-fx-cr">' + RATIOS.map(function (r) { return '<option value="' + r + '"' + (Math.abs(Cm.ratio - r) < 1e-6 ? " selected" : "") + ">" + r + ":1</option>"; }).join("") + "</select></label>" +
				num("vd-fx-ca", "Attack", Math.round(Cm.att * 1000), 5, 10, 500, "ms") + num("vd-fx-cl", "Release", Math.round(Cm.rel * 1000), 10, 20, 3000, "ms") +
				'<label class="vd-f" title="Empty = automatic (' + V.compMakeup(Object.assign({}, Cm, { makeup: null }), L.on ? L.target : -18).toFixed(1) + ' dB)"><span>Make-up gain</span><input type="number" id="vd-fx-cm" step="0.5" min="-12" max="24" placeholder="auto ' + V.compMakeup(Object.assign({}, Cm, { makeup: null }), L.on ? L.target : -18).toFixed(1) + '" value="' + (Cm.makeup == null ? "" : Cm.makeup) + '"><em>dB</em></label></div>' : "") + "</div>";
		h += '<div class="vd-fx' + (D.on ? " is-on" : "") + '">' + chk("vd-fx-dk", D.on, "Ducking (lower it under other sound)") + '<p class="vd-sub">For music: it goes quieter by itself while another clip (a voice) is speaking.</p>' +
			(D.on ? '<div class="vd-grid">' + num("vd-fx-da", "Lower by", D.amt, 1, 1, 40, "dB") + num("vd-fx-dg", "Voice above", D.gate, 1, -70, -10, "dB", "Sound on other clips louder than this counts as speaking") + "</div>" : "") + "</div>";
		h += '<p class="vd-sub" id="vd-fx-st">' + fxStatus(list) + "</p></div>";
		return h;
	}
	function fxStatus(list) {
		if (!list.some(V.afxOn)) return "";
		var wait = list.some(function (c) { return V.afxOn(c) && !VE.levelsFor(c); });
		return wait ? "Analysing the sound..." : "Effects on: they play in the preview and go into the export. The waveform shows the result (bright) over the original (faint).";
	}
	function bindFx(list) {
		function set(group, patch, label) {
			list.forEach(function (c) { var A = V.afxOf(c); c.afx = c.afx || {}; c.afx[group] = Object.assign(A[group], patch); });
			VE.commit(label);
		}
		function on(id, fn) { var el = $(id); if (el) el.addEventListener("change", function () { fn(el); }); }
		function n(el) { return parseFloat(el.value); }
		// sliders: live while dragging (picture and sound follow), one undo step on release (wireRanges)
		function live(group, fn) { return function (v) { if (!isFinite(v)) return; list.forEach(function (c) { var A = V.afxOf(c); c.afx = c.afx || {}; c.afx[group] = Object.assign(A[group], fn(v)); }); drawLv(list[0]); }; }
		INSP_LIVE["vd-fx-lt"] = [live("level", function (v) { return { target: V.clamp(v, -40, -6) }; }), "Leveler loudness"];
		INSP_LIVE["vd-fx-lr"] = [live("level", function (v) { v = V.clamp(v, 0, 30); return { maxUp: v, maxDown: v }; }), "Leveler range"];
		on("vd-fx-lev", function (el) { set("level", { on: el.checked }, el.checked ? "Leveler on" : "Leveler off"); });
		on("vd-fx-lt", function (el) { if (isFinite(n(el))) set("level", { target: V.clamp(n(el), -40, -6) }, "Leveler loudness"); });
		on("vd-fx-lr", function (el) { if (isFinite(n(el))) { var v = V.clamp(n(el), 0, 30); set("level", { maxUp: v, maxDown: v }, "Leveler range"); } });
		on("vd-fx-lu", function (el) { if (isFinite(n(el))) set("level", { maxUp: V.clamp(n(el), 0, 30) }, "Leveler boost"); });
		on("vd-fx-ld", function (el) { if (isFinite(n(el))) set("level", { maxDown: V.clamp(n(el), 0, 30) }, "Leveler cut"); });
		on("vd-fx-lc", function (el) { if (isFinite(n(el))) set("level", { ceil: V.clamp(n(el), -12, 0) }, "Limiter ceiling"); });
		on("vd-fx-lg", function (el) { if (isFinite(n(el))) set("level", { gate: V.clamp(n(el), -80, -20) }, "Leveler silence level"); });
		on("vd-fx-llim", function (el) { set("level", { lim: el.checked }, el.checked ? "Limiter on" : "Limiter off"); });
		var lp = $("vd-fx-lp"); if (lp) lp.onclick = function (e) { var b = e.target.closest("[data-v]"); if (b) set("level", { target: +b.getAttribute("data-v") }, "Leveler loudness"); };
		var lw = $("vd-fx-lw"); if (lw) lw.onclick = function (e) { var b = e.target.closest("[data-v]"); if (b) set("level", { win: +b.getAttribute("data-v") }, "Leveler speed"); };
		var lm = $("vd-fx-lmore"); if (lm) lm.addEventListener("toggle", function () { UI.lvMore = lm.open; saveUI(); });
		drawLv(list[0]);
		on("vd-fx-cmp", function (el) { set("comp", { on: el.checked }, el.checked ? "Compressor on" : "Compressor off"); });
		on("vd-fx-ct", function (el) { if (isFinite(n(el))) set("comp", { thr: V.clamp(n(el), -60, 0) }, "Compressor threshold"); });
		on("vd-fx-cr", function (el) { set("comp", { ratio: +el.value }, "Compressor ratio"); });
		on("vd-fx-ca", function (el) { if (isFinite(n(el))) set("comp", { att: V.clamp(n(el), 10, 500) / 1000 }, "Compressor attack"); });
		on("vd-fx-cl", function (el) { if (isFinite(n(el))) set("comp", { rel: V.clamp(n(el), 20, 3000) / 1000 }, "Compressor release"); });
		on("vd-fx-cm", function (el) { set("comp", { makeup: el.value === "" || !isFinite(n(el)) ? null : V.clamp(n(el), -12, 24) }, "Make-up gain"); });
		on("vd-fx-dk", function (el) { set("duck", { on: el.checked }, el.checked ? "Ducking on" : "Ducking off"); });
		on("vd-fx-da", function (el) { if (isFinite(n(el))) set("duck", { amt: V.clamp(n(el), 1, 40) }, "Ducking amount"); });
		on("vd-fx-dg", function (el) { if (isFinite(n(el))) set("duck", { gate: V.clamp(n(el), -70, -10) }, "Ducking voice level"); });
	}
	// leveler picture: the clip's loudness over time before (grey) and after (green), the target (white dashes) and the limiter's
	// ceiling (red dashes), with the quiet / loud parts in numbers underneath
	function drawLv(c) {
		var cv = $("vd-fx-pic"), info = $("vd-fx-lvinfo"); if (!cv || !c) return;
		var d = Math.min(2, window.devicePixelRatio || 1), w = Math.max(120, cv.clientWidth || 260), h = 96;
		if (cv.width !== Math.round(w * d)) cv.width = Math.round(w * d); cv.height = Math.round(h * d);
		var g = cv.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = "#0b0f15"; g.fillRect(0, 0, w, h);
		var L = V.afxOf(c).level, lev = VE.levelsFor(c), lpb = document.querySelectorAll("#vd-fx-lp [data-v]"), y = function (db) { return h - 4 - (V.clamp(db, -60, 0) + 60) / 60 * (h - 8); };
		for (var b = 0; b < lpb.length; b++) lpb[b].setAttribute("aria-pressed", Math.abs(+lpb[b].getAttribute("data-v") - L.target) < 0.05);   // presets follow the Loudness slider
		g.font = "10px Arial, sans-serif"; g.textBaseline = "middle";
		[-12, -24, -36, -48].forEach(function (db) { g.fillStyle = "rgba(148,163,184,0.18)"; g.fillRect(0, Math.round(y(db)), w, 1); g.fillStyle = "rgba(148,163,184,0.6)"; g.fillText(db + " dB", 3, y(db) - 6); });
		if (!lev) { g.fillStyle = "#cbd5e1"; g.textAlign = "center"; g.fillText("Analysing the sound...", w / 2, h / 2); g.textAlign = "start"; if (info) info.textContent = ""; return; }
		var env = VE.fxEnv(c), s0 = c.in || 0, s1 = c.out > s0 ? c.out : s0 + 1, n = Math.max(40, Math.round(w)), col = V.levelColumns(lev, env, s0, s1, n), dx = w / n, i;
		g.fillStyle = "rgba(100,116,139,0.55)"; for (i = 0; i < n; i++) { var yb = y(col.b[i]); g.fillRect(i * dx, yb, dx + 0.6, h - yb); }
		g.fillStyle = "rgba(34,197,94,0.22)"; g.beginPath(); g.moveTo(0, h); for (i = 0; i < n; i++) g.lineTo(i * dx + dx / 2, y(col.a[i])); g.lineTo(w, h); g.closePath(); g.fill();
		g.strokeStyle = "#4ade80"; g.lineWidth = 1.6; g.beginPath(); for (i = 0; i < n; i++) { if (i) g.lineTo(i * dx + dx / 2, y(col.a[i])); else g.moveTo(dx / 2, y(col.a[i])); } g.stroke();
		g.setLineDash([5, 4]); g.lineWidth = 1.2; g.strokeStyle = "rgba(255,255,255,0.85)"; g.beginPath(); g.moveTo(0, y(L.target) + 0.5); g.lineTo(w, y(L.target) + 0.5); g.stroke();
		if (L.lim !== false) { var cl = L.ceil == null ? -1 : L.ceil; g.strokeStyle = "#f87171"; g.beginPath(); g.moveTo(0, y(cl) + 0.5); g.lineTo(w, y(cl) + 0.5); g.stroke(); }
		g.setLineDash([]);
		if (!info) return;
		var st = V.levelStats(lev, env, s0, s1, L.gate), B = st.before, A = st.after, f = function (x) { return (x > 0 ? "+" : "") + (Math.round(x * 10) / 10) + " dB"; };
		if (!st.n || B.lo == null) { info.textContent = "This clip is nearly silent: there is nothing to level."; return; }
		info.innerHTML = "<b>Before:</b> quiet parts " + f(B.lo) + ", loud parts " + f(B.hi) + " (" + Math.round(B.hi - B.lo) + " dB apart). <b>After:</b> " + f(A.lo) + " / " + f(A.hi) + " (" + Math.round(Math.max(0, A.hi - A.lo)) + " dB apart). " +
			(A.peak > 0 ? '<span class="vd-lvbad">The loudest peak reaches ' + f(A.peak) + ": it will clip (crackle). Tick Never clip or lower the loudness.</span>" : "Loudest peak " + f(A.peak) + ", so it never clips.");
	}
	VE.on("levels", function () { var c = VE.selected()[0]; if (c) setTimeout(function () { drawLv(c); }, 200); });
	// work out the sound levels the effects need, then redraw the waveforms and update the preview
	var fxRun = null, fxAgain = false;
	function fxKick() {
		var need = VE.P.clips.some(function (c) { return VE.hasSound(c) && V.afxOn(c) && !VE.levelsFor(c); }) || (VE.P.clips.some(function (c) { return VE.hasSound(c) && c.afx && c.afx.duck && c.afx.duck.on; }) && VE.P.clips.some(function (c) { return VE.hasSound(c) && !VE.levelsFor(c); }));
		if (!need) return;
		if (fxRun) { fxAgain = true; return; }
		fxRun = VE.ensureAllFx(function (x) { var e = $("vd-fx-st"); if (e) e.textContent = "Analysing the sound... " + Math.round(x * 100) + "%"; }).then(function () {
			fxRun = null; var e = $("vd-fx-st"); if (e) e.textContent = fxStatus(VE.selected());
			if (fxAgain) { fxAgain = false; fxKick(); }
		});
	}
	var lvT = 0;
	VE.on("levels", function () { clearTimeout(lvT); lvT = setTimeout(function () { VE.tl.render(); VE.preview.sync(); }, 150); });
	VE.on("change", fxKick); VE.on("mediaReady", fxKick);

	/* ---------- canvas size ---------- */
	// size of the first video or picture on the timeline (else in the media list), even numbers
	function firstClipSize() {
		var cs = VE.P.clips.filter(function (c) { return c.type === "video" || c.type === "image"; }).sort(function (a, b) { return a.start - b.start; }), m = null;
		for (var j = 0; j < cs.length && !m; j++) { var q = VE.media(cs[j].media); if (q && q.w) m = q; }
		if (!m) m = VE.bin.filter(function (q) { return (q.kind === "video" || q.kind === "image") && q.w; })[0];
		return m ? { w: V.clamp(Math.round(m.w / 2) * 2, 16, 7680), h: V.clamp(Math.round(m.h / 2) * 2, 16, 4320), name: m.name } : null;
	}
	VE.on("mediaReady", function () { renderCvs(); });
	VE.setCanvas = function (w, h) { VE.P.w = V.clamp(Math.round(w / 2) * 2, 16, 7680); VE.P.h = V.clamp(Math.round(h / 2) * 2, 16, 4320); VE.commit("Canvas size"); };
	function renderCvs() {
		var sel = $("vd-cvsize"), pre = V.presetOf(VE.P.w, VE.P.h);
		var groups = [], first = firstClipSize();
		V.CANVAS_PRESETS.forEach(function (o) { var g = groups.filter(function (x) { return x.n === o[2]; })[0]; if (!g) groups.push(g = { n: o[2], o: [] }); g.o.push(o); });
		sel.innerHTML = groups.map(function (g) { return '<optgroup label="' + esc(g.n) + '">' + g.o.map(function (o) { return '<option value="' + o[0] + '">' + o[1] + "</option>"; }).join("") + "</optgroup>"; }).join("") +
			'<optgroup label="Other">' + (pre === "custom" ? '<option value="cur">' + VE.P.w + "×" + VE.P.h + " (custom)</option>" : "") + (first ? '<option value="match">Match first clip (' + first.w + "×" + first.h + ")</option>" : '<option value="match" disabled>Match first clip (add a video or picture first)</option>') + '<option value="custom">Custom size&hellip;</option></optgroup>';
		sel.value = pre === "custom" ? "cur" : pre;
	}
	renderCvs();   // a new, empty project showed an empty box until the first change
	$("vd-cvsize").onchange = function () {
		var v = this.value;
		if (v === "cur") return;
		if (v === "match") { var f = firstClipSize(); if (f) { VE.setCanvas(f.w, f.h); toast("The canvas is now " + f.w + "×" + f.h + ", like " + f.name + "."); } renderCvs(); return; }
		if (v === "custom") { var r = V.parseSize(window.prompt("Canvas size in pixels, width × height (for example 1280x720):", VE.P.w + "x" + VE.P.h)); if (r) VE.setCanvas(r.w, r.h); else { toast("Type it as width x height, for example 1280x720 (16 to 7680 by 16 to 4320)."); } renderCvs(); return; }
		var q = V.parseSize(v); if (q) VE.setCanvas(q.w, q.h);
	};
	VE.on("change", renderCvs);
	/* ---------- canvas colour (VE.P.bg): drawn by VE.draw under every clip, so preview and export match ---------- */
	var BG_SW = [["#000000", "Black"], ["#ffffff", "White"], ["#808080", "Grey"], ["#1e1e1e", "Dark grey"], ["#f2f2f2", "Light grey"], ["#0b1f3a", "Navy"], ["#1a5fb4", "Blue"], ["#00b140", "Green screen"], ["#0047bb", "Blue screen"], ["#7a1f1f", "Dark red"], ["#f5e6c8", "Cream"], ["#3b2a1a", "Brown"]];
	function renderBg() {
		var bg = (VE.P.bg || "#000000").toLowerCase();
		$("vd-bgsw").style.background = bg; $("vd-bgcol").value = bg;
		$("vd-bgsws").innerHTML = BG_SW.map(function (s) { return '<button type="button" class="vd-bgs' + (s[0] === bg ? " is-on" : "") + '" data-bg="' + s[0] + '" title="' + s[1] + '" aria-label="' + s[1] + '" aria-pressed="' + (s[0] === bg) + '" style="background:' + s[0] + '"></button>'; }).join("");
		var pb = document.getElementById("vd-p-bg"); if (pb) pb.value = bg;
	}
	function setBg(v, commit) { VE.P.bg = v; renderBg(); VE.preview.draw(); if (commit) VE.commit("Canvas colour"); }
	$("vd-bgbtn").onclick = function (e) { e.stopPropagation(); var pop = $("vd-bgpop"); pop.hidden = !pop.hidden; this.setAttribute("aria-expanded", !pop.hidden); if (!pop.hidden) { renderBg(); var on = pop.querySelector(".is-on") || pop.querySelector("button"); if (on) on.focus({ preventScroll: true }); } };
	$("vd-bgsws").onclick = function (e) { var b = e.target.closest("[data-bg]"); if (b) setBg(b.getAttribute("data-bg"), true); };
	$("vd-bgcol").oninput = function () { setBg(this.value, false); };
	$("vd-bgcol").onchange = function () { setBg(this.value, true); };
	document.addEventListener("click", function (e) { var pop = $("vd-bgpop"); if (!pop.hidden && e.target.isConnected && !e.target.closest(".vd-bgc")) { pop.hidden = true; $("vd-bgbtn").setAttribute("aria-expanded", "false"); } });
	$("vd-bgpop").addEventListener("keydown", function (e) { if (e.key === "Escape") { e.stopPropagation(); this.hidden = true; $("vd-bgbtn").setAttribute("aria-expanded", "false"); $("vd-bgbtn").focus(); } });
	VE.on("change", renderBg); renderBg();

	/* ---------- preview filling the window ---------- */
	var pvT = 0;
	function setPv(on) {
		app.classList.toggle("vd-pvfill", on); document.documentElement.classList.toggle("vd-noscroll", on || UI.win);
		$("vd-pvwin").setAttribute("aria-pressed", on); $("vd-pvwin").innerHTML = on ? "&#10006; <span class=\"vd-lbl\">Leave</span>" : "&#10530; <span class=\"vd-lbl\">Fill window</span>";
		if (VE.placeBar) VE.placeBar(); setTimeout(function () { P.fit(); if (VE.placeBar) VE.placeBar(); }, 30);
		if (on) toast("The preview fills the window. Space plays, Esc leaves. Drag the playback bar by its \u283f grip to move it.", 3500);
	}
	$("vd-pvwin").onclick = function () { setPv(!app.classList.contains("vd-pvfill")); };
	// Fill window: drag the playback bar by its grip (or an empty part of it) anywhere on the screen, so the time and speed sit
	// where you are looking. Saved as fractions of the free space (UI.tpPos = {x, y}), so it stays in place when the window resizes.
	(function () {
		var bar = app.querySelector(".vd-transport"), grip = $("vd-tpgrip"), rst = $("vd-tpreset"), box = app.querySelector(".vd-center");
		// size grip in the bottom-right corner (like the Read Aloud player): drag = bigger / smaller, so the small text is easy to read
		var sz = document.createElement("span"); sz.className = "vd-tpsize"; sz.id = "vd-tpsize"; sz.tabIndex = 0; sz.setAttribute("role", "slider");
		sz.setAttribute("aria-label", "Size of the playback bar"); sz.setAttribute("aria-valuemin", "60"); sz.setAttribute("aria-valuemax", "250");
		sz.title = "Drag to make this bar bigger or smaller (arrow keys too; double-click: normal size)"; bar.appendChild(sz);
		function scl() { return Math.max(0.6, Math.min(2.5, +UI.tpScale || 1)); }
		var wasFloat = null;
		function place() {
			var on = app.classList.contains("vd-pvfill") && UI.tpPos, s = scl();
			bar.classList.toggle("is-float", !!on); rst.hidden = !on;
			if (!!on !== wasFloat) { var first = wasFloat === null; wasFloat = !!on; if (!first) requestAnimationFrame(function () { P.fit(); }); }   // a moved bar may cover the picture: re-fit without reserving room for it
			sz.setAttribute("aria-valuenow", Math.round(s * 100)); sz.setAttribute("aria-valuetext", Math.round(s * 100) + "%");
			if (!on) { bar.style.left = bar.style.top = ""; bar.style.removeProperty("--vd-tps"); return; }
			bar.style.setProperty("--vd-tps", s);
			var W = box.clientWidth, H = box.clientHeight, w = bar.offsetWidth * s, h = bar.offsetHeight * s;
			bar.style.left = Math.round(Math.max(0, W - w) * UI.tpPos.x) + "px"; bar.style.top = Math.round(Math.max(0, H - h) * UI.tpPos.y) + "px";
		}
		VE.placeBar = place;
		// change the size keeping the bar's top-left corner where it is
		function setScale(s) {
			if (!UI.tpPos) UI.tpPos = { x: 0.5, y: 1 };
			var r = bar.getBoundingClientRect(), b = box.getBoundingClientRect(), left = r.left - b.left, top = r.top - b.top;
			UI.tpScale = Math.round(Math.max(0.6, Math.min(2.5, s)) * 100) / 100; place();
			var w = bar.offsetWidth * scl(), h = bar.offsetHeight * scl(), W = Math.max(1, b.width - w), H = Math.max(1, b.height - h);
			UI.tpPos = { x: Math.max(0, Math.min(1, left / W)), y: Math.max(0, Math.min(1, top / H)) }; place();
		}
		sz.addEventListener("pointerdown", function (e) {
			if (e.button !== 0) return; e.preventDefault(); e.stopPropagation();
			if (!UI.tpPos) { UI.tpPos = { x: 0.5, y: 1 }; place(); }
			var x0 = e.clientX, y0 = e.clientY, s0 = scl(), w0 = Math.max(80, bar.getBoundingClientRect().width);
			bar.classList.add("is-move"); try { sz.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
			function mv(ev) { setScale(s0 * (w0 + (ev.clientX - x0) + (ev.clientY - y0)) / w0); }
			function up() { bar.classList.remove("is-move"); sz.removeEventListener("pointermove", mv); sz.removeEventListener("pointerup", up); sz.removeEventListener("pointercancel", up); saveUI(); toast("Playback bar size: " + Math.round(scl() * 100) + "%", 1400); }
			sz.addEventListener("pointermove", mv); sz.addEventListener("pointerup", up); sz.addEventListener("pointercancel", up);
		});
		sz.addEventListener("dblclick", function (e) { e.stopPropagation(); setScale(1); saveUI(); });
		sz.addEventListener("keydown", function (e) {
			var d = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -1 : 0;
			if (e.key === "Enter" || e.key === "Home") { e.preventDefault(); e.stopPropagation(); setScale(1); saveUI(); return; }
			if (!d) return; e.preventDefault(); e.stopPropagation(); setScale(scl() + d * (e.shiftKey ? 0.25 : 0.05)); saveUI();
		});
		function reset() { UI.tpPos = null; saveUI(); place(); }
		function empty(t) { return t === grip || t === bar || (t.classList && (t.classList.contains("vd-sp") || t.classList.contains("vd-div"))); }
		bar.addEventListener("pointerdown", function (e) {
			if (!app.classList.contains("vd-pvfill") || e.button !== 0 || !empty(e.target)) return;
			e.preventDefault();
			if (!UI.tpPos) { UI.tpPos = { x: 0.5, y: 1 }; place(); }
			var r = bar.getBoundingClientRect(), b = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top, moved = false;
			bar.classList.add("is-move");
			function mv(ev) {
				moved = true; var W = Math.max(1, b.width - r.width), H = Math.max(1, b.height - r.height);
				UI.tpPos = { x: Math.max(0, Math.min(1, (ev.clientX - b.left - dx) / W)), y: Math.max(0, Math.min(1, (ev.clientY - b.top - dy) / H)) }; place();
			}
			function up() { bar.classList.remove("is-move"); window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); saveUI(); }
			window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
		});
		grip.addEventListener("dblclick", reset);
		grip.addEventListener("keydown", function (e) {   // arrow keys move it too (Shift = bigger steps), Home / End = top / bottom
			if (!/^(Arrow(Up|Down|Left|Right)|Home|End)$/.test(e.key)) return; e.preventDefault(); e.stopPropagation();
			var p = UI.tpPos || { x: 0.5, y: 1 }, st = e.shiftKey ? 0.1 : 0.02;
			if (e.key === "ArrowUp") p.y -= st; if (e.key === "ArrowDown") p.y += st; if (e.key === "ArrowLeft") p.x -= st; if (e.key === "ArrowRight") p.x += st;
			if (e.key === "Home") p.y = 0; if (e.key === "End") p.y = 1;
			UI.tpPos = { x: Math.max(0, Math.min(1, p.x)), y: Math.max(0, Math.min(1, p.y)) }; saveUI(); place();
		});
		rst.onclick = reset;
		window.addEventListener("resize", function () { setTimeout(place, 40); });
		if (window.ResizeObserver) new ResizeObserver(function () { place(); }).observe(bar);
	})();

	/* ---------- bar size: the playback bar + timeline tools take a lot of height when you only want to watch and cut.
	   0 Normal, 1 Compact (one thin row each, seek bar beside the time, icons only), 2 Minimal (timeline tools hidden, keys
	   still work). Button / key B, double-click an empty part of a bar, or drag an empty part down (thinner) / up (taller). */
	var BAR_NAMES = ["Normal", "Compact", "Minimal"];
	function setBar(n, quiet) {
		n = Math.max(0, Math.min(2, n | 0)); UI.bar = n; saveUI();
		app.classList.toggle("vd-bar1", n >= 1); app.classList.toggle("vd-bar2", n === 2);
		$("vd-barlbl").textContent = BAR_NAMES[n]; $("vd-barbtn").setAttribute("aria-label", "Bar size: " + BAR_NAMES[n]);
		fitBars(); setTimeout(function () { fitBars(); P.fit(); if (VE.tl && VE.tl.render) VE.tl.render(); }, 30);
		if (!quiet) toast(n === 0 ? "Bars: normal size." : n === 1 ? "Bars: compact (B or a drag on an empty part of a bar changes it)." : "Bars: minimal. The timeline tools are hidden; S, Delete, I, O, + and - still work. Press B for normal.", 3500);
	}
	// Compact keeps the bars one row high but still shows the words (and the extra timeline buttons) when the row has room;
	// they are dropped only when they would make the play row wrap or the tools row scroll
	function fitBars() {
		app.classList.remove("vd-lblon", "vd-lblmid", "vd-xton", "vd-bzslim");
		if (!app.classList.contains("vd-bar1")) return;
		var tr = app.querySelector(".vd-transport"), tools = app.querySelector(".vd-tools"), play = $("vd-play");
		function wraps() { var top = play.offsetTop; return [].some.call(tr.children, function (c) { return c.offsetParent && Math.abs(c.offsetTop - top) > 6; }); }
		if (wraps()) app.classList.add("vd-bzslim");   // no room: the zoom − / + go first (the % list and Fit stay)
		// all words, else only Fill window / Full screen, else icons only
		if (!wraps()) { app.classList.add("vd-lblon"); if (wraps()) { app.classList.remove("vd-lblon"); app.classList.add("vd-lblmid"); if (wraps()) app.classList.remove("vd-lblmid"); } }
		if (tools && !app.classList.contains("vd-bar2")) { app.classList.add("vd-xton"); if (tools.scrollWidth > tools.clientWidth + 1) app.classList.remove("vd-xton"); }
	}
	var fitT = 0, lastW = "";
	if (window.ResizeObserver) new ResizeObserver(function () {
		var w = app.querySelector(".vd-transport").clientWidth + "x" + app.querySelector(".vd-tools").clientWidth;
		if (w === lastW) return; lastW = w; clearTimeout(fitT); fitT = setTimeout(fitBars, 60);
	}).observe(app.querySelector(".vd-center"));
	window.addEventListener("resize", function () { clearTimeout(fitT); fitT = setTimeout(fitBars, 60); });
	$("vd-barbtn").onclick = function () { setBar(((UI.bar | 0) + 1) % 3); };
	// 2026-12-01: Compact by default (Normal wrapped the play bar into 3 lines). Every earlier visit saved Normal by itself, so switch once (barv)
	if (UI.barv !== 1) { if (!UI.bar) UI.bar = 1; UI.barv = 1; }
	setBar(UI.bar | 0, true);
	VE.cycleBar = function () { setBar(((UI.bar | 0) + 1) % 3); };
	[app.querySelector(".vd-transport"), app.querySelector(".vd-tools")].forEach(function (bar) {
		if (!bar) return;
		function empty(t) { return t === bar || (t.classList && (t.classList.contains("vd-sp") || t.classList.contains("vd-div"))); }
		bar.addEventListener("dblclick", function (e) { if (empty(e.target)) setBar((UI.bar | 0) ? 0 : 1); });
		bar.addEventListener("pointerdown", function (e) {
			if (!empty(e.target) || e.button !== 0 || app.classList.contains("vd-pvfill")) return;
			var y0 = e.clientY, start = UI.bar | 0, done = false;
			bar.classList.add("is-drag");
			function mv(ev) { if (done) return; var dy = ev.clientY - y0; if (Math.abs(dy) >= 22) { done = true; setBar(start + (dy > 0 ? 1 : -1)); } }
			function up() { bar.classList.remove("is-drag"); window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); }
			window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
		});
	});
	app.querySelector(".vd-center").addEventListener("pointermove", function () { if (!app.classList.contains("vd-pvfill")) return; app.classList.add("vd-pvshow"); clearTimeout(pvT); pvT = setTimeout(function () { app.classList.remove("vd-pvshow"); }, 2200); });

	/* ---------- layout: library rail, panel widths, timeline height ---------- */
	function applyLayout() {
		app.style.setProperty("--vd-lw", V.clamp(UI.lw || 250, 170, 560) + "px"); app.style.setProperty("--vd-rw", V.clamp(UI.rw || 290, 200, 600) + "px");
		if (UI.tlh) app.style.setProperty("--vd-tlh", UI.tlh + "px"); else app.style.removeProperty("--vd-tlh");
		app.classList.toggle("vd-noleft", !!UI.noLeft); app.classList.toggle("vd-noright", !!UI.noRight);
		$("vd-tgl-left").setAttribute("aria-pressed", !UI.noLeft); $("vd-tgl-right").setAttribute("aria-pressed", !UI.noRight);
		[["vd-ltab", !UI.noLeft, "library"], ["vd-rtab", !UI.noRight, "properties"]].forEach(function (q) { var b = $(q[0]); b.setAttribute("aria-expanded", q[1]); b.title = (q[1] ? "Hide the " : "Show the ") + q[2] + (q[1] ? " (or drag its edge)" : " (click, or drag it open)"); });
		var cat = UI.cat || "media";
		app.querySelectorAll("#vd-rail [data-cat]").forEach(function (b) { b.setAttribute("aria-selected", b.getAttribute("data-cat") === cat && !UI.noLeft); });
		app.querySelectorAll("#vd-left [data-pane]").forEach(function (s) { s.hidden = s.getAttribute("data-pane") !== cat; });
	}
	function relayout() { applyLayout(); saveUI(); setTimeout(function () { P.fit(); VE.tl.render(); }, 20); }
	$("vd-rail").addEventListener("click", function (e) {
		var b = e.target.closest("[data-cat]"); if (!b) return; var c = b.getAttribute("data-cat");
		if (c === (UI.cat || "media") && !UI.noLeft) UI.noLeft = true; else { UI.cat = c; UI.noLeft = false; }
		relayout();
	});
	$("vd-rail").addEventListener("keydown", function (e) {
		if (!/^(ArrowUp|ArrowDown|ArrowLeft|ArrowRight)$/.test(e.key)) return;
		var bs = [].slice.call(this.querySelectorAll("[data-cat]")), i = bs.indexOf(document.activeElement); if (i < 0) return;
		var j = (i + (/Down|Right/.test(e.key) ? 1 : -1) + bs.length) % bs.length; bs[j].focus(); UI.cat = bs[j].getAttribute("data-cat"); UI.noLeft = false; relayout(); e.preventDefault(); e.stopPropagation();
	});
	$("vd-tgl-left").onclick = function () { UI.noLeft = !UI.noLeft; relayout(); };
	$("vd-tgl-right").onclick = function () { UI.noRight = !UI.noRight; relayout(); };
	// a draggable divider: get() = size now, set(v) = new size (px), step for the arrow keys, reset on double-click
	function grip(el, axis, get, set, reset) {
		var d = null;
		el.addEventListener("pointerdown", function (e) { if (e.button > 0) return; d = { p: axis === "x" ? e.clientX : e.clientY, v: get() }; el.setPointerCapture(e.pointerId); el.classList.add("is-on"); e.preventDefault(); });
		el.addEventListener("pointermove", function (e) { if (!d) return; set(d.v, (axis === "x" ? e.clientX : e.clientY) - d.p); applyLayout(); });
		function up() { if (!d) return; d = null; el.classList.remove("is-on"); relayout(); }
		el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
		el.addEventListener("dblclick", function () { reset(); relayout(); });
		el.addEventListener("keydown", function (e) { var k = e.key, s = e.shiftKey ? 64 : 16, dd = { ArrowLeft: -s, ArrowRight: s, ArrowUp: -s, ArrowDown: s }[k]; if (dd == null) return; set(get(), dd); relayout(); e.preventDefault(); e.stopPropagation(); });
	}
	/* the side panes: dragging an edge very narrow hides the pane (its width before that is kept), and the tab on the edge (vd-ltab / vd-rtab)
	   hides it with a click; the tab stays at the edge of the screen and brings the pane back with a click or by dragging it open */
	function pane(gripId, tabId, no, w, norm, lo, hi, dir) {
		function get() { return UI[no] ? 0 : UI[w] || norm; }
		function set(v, dx) { var x = Math.round(v + dx * dir); if (x < lo * 0.6) { UI[no] = true; if (v) UI[w] = v; } else { UI[no] = false; UI[w] = V.clamp(x, lo, hi); } }
		grip($(gripId), "x", get, set, function () { delete UI[w]; });
		var tab = $(tabId), d = null, moved = false;
		tab.addEventListener("pointerdown", function (e) { if (e.button > 0 || !tab.offsetWidth) return; moved = false; d = { x: e.clientX, v: get() }; tab.setPointerCapture(e.pointerId); });
		tab.addEventListener("pointermove", function (e) { if (!d) return; var dx = e.clientX - d.x; if (!moved && Math.abs(dx) < 5) return; if (window.matchMedia("(max-width:900px)").matches) return; moved = true; set(d.v, dx); applyLayout(); });
		function up() { if (d && moved) relayout(); d = null; }
		tab.addEventListener("pointerup", up); tab.addEventListener("pointercancel", up);
		tab.addEventListener("click", function () { if (moved) { moved = false; return; } UI[no] = !UI[no]; relayout(); });
	}
	pane("vd-lgrip", "vd-ltab", "noLeft", "lw", 250, 170, 560, 1);
	pane("vd-rgrip", "vd-rtab", "noRight", "rw", 290, 200, 600, -1);
	grip($("vd-tlgrip"), "y", function () { return UI.tlh || Math.round($("vd-tl").getBoundingClientRect().height); }, function (v, dy) {
		var max = Math.max(160, (app.clientHeight || 800) - 240); if (window.matchMedia("(max-width:900px)").matches && !UI.win) max = 1200;
		UI.tlh = V.clamp(Math.round(v - dy), 80, max);
	}, function () { delete UI.tlh; });

	/* ---------- waveform scale ---------- */
	VE.tl.wave = UI.wave || "db";
	function waveBtn() { $("vd-wavemode").textContent = "Waveform: " + (VE.tl.wave === "db" ? "dB" : "linear"); }
	VE.tl.vlook = V.VLOOKS[UI.vlook] ? UI.vlook : "ov"; $("vd-vlook").value = VE.tl.vlook;
	// one choice for every layer: also drops the per-layer choices (right-click a layer for one layer only)
	$("vd-vlook").onchange = function () {
		VE.tl.vlook = UI.vlook = this.value; saveUI(); var any = false;
		(function clear(tracks) { tracks.forEach(function (t) { if (t.vw) { delete t.vw; any = true; } }); })(VE.P.tracks);
		if (any) VE.commit("Video clip look"); else VE.tl.render();
	};
	$("vd-wavemode").onclick = function () { VE.tl.wave = UI.wave = VE.tl.wave === "db" ? "lin" : "db"; saveUI(); waveBtn(); VE.tl.render(); };
	waveBtn();

	/* ---------- free music and sound effects: Openverse search, listen, add to the timeline ---------- */
	var MKEY = "mes-video-editor:music", MS = { kind: "music", q: "background", len: "" }, muPage = 1, muTok = 0, muAudio = null, muItems = {};
	try { Object.assign(MS, JSON.parse(localStorage.getItem(MKEY) || "{}")); } catch (x) { /* ignore */ }
	function mKeep() { try { localStorage.setItem(MKEY, JSON.stringify(MS)); } catch (x) { /* ignore */ } }
	$("vd-mu-len").innerHTML = V.MUSIC_LENS.map(function (q) { return '<option value="' + q[0] + '"' + (q[0] === MS.len ? " selected" : "") + ">" + esc(q[1]) + "</option>"; }).join("");
	// pictures come from the shared Openverse client (/main_js/openverse.js = MESOpenverse), loaded the first time
	var ovLoad = null;
	function loadOv() {
		if (window.MESOpenverse) return Promise.resolve(window.MESOpenverse);
		if (!ovLoad) ovLoad = new Promise(function (ok, no) { var sc = document.createElement("script"); sc.src = "/main_js/openverse.js?v=1"; sc.onload = function () { ok(window.MESOpenverse); }; sc.onerror = function () { ovLoad = null; no(new Error("Could not load the picture search. Check the connection.")); }; document.head.appendChild(sc); });
		return ovLoad;
	}
	function picRow(it) {
		return '<div class="vd-mupic" data-mu="' + esc(it.id) + '"><img loading="lazy" alt="' + esc(it.title) + '" src="' + esc(it.thumb || it.url) + '"><b title="' + esc(it.title) + '">' + esc(it.title) + '</b><small title="' + esc(it.creator) + '">' + esc([it.creator, it.source].filter(Boolean).join(" · ")) + '</small><span class="vd-murow"><span class="vd-mulic' + (it.needsCredit ? " is-by" : "") + '" title="' + (it.needsCredit ? "Free to use; give credit (added to the credits below)" : "Free to use, no credit needed") + '">' + esc(it.licName) + '</span><button type="button" class="vd-btn vd-sm vd-mubin" title="Add it to your media only">Bin</button><button type="button" class="vd-btn vd-sm vd-primary vd-muadd" title="Put it on the timeline at the playhead">+ Add</button></span></div>';
	}
	var foot = VE.initFootage ? VE.initFootage({ toast: toast, credits: function () { muCredits(); } }) : null;   // the fourth kind, "Old footage", has its own box (footage.js)
	if (!V.MUSIC_CATS[MS.kind] && !(foot && MS.kind === "footage")) MS.kind = "music";
	function muChips() {
		var ft = MS.kind === "footage"; $("vd-mu-std").hidden = ft; $("vd-mu-note").hidden = ft; $("vd-ft-note").hidden = !ft;
		$("vd-mu-chips").innerHTML = (V.MUSIC_CATS[MS.kind] || []).map(function (q) { return '<button type="button" data-q="' + esc(q[0]) + '" aria-pressed="' + (q[0] === MS.q) + '">' + esc(q[1]) + "</button>"; }).join("");
		app.querySelectorAll("#vd-mu-kind [data-v]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === MS.kind)); });
	}
	function muStop() { if (muAudio) { muAudio.pause(); muAudio = null; } app.querySelectorAll(".vd-muplay").forEach(function (b) { b.innerHTML = "&#9654;"; b.setAttribute("aria-label", "Listen"); }); }
	function muRow(it) {
		var sec = Math.round(it.dur || 0), d = !it.dur ? "" : it.dur < 10 ? (Math.round(it.dur * 10) / 10) + " s" : Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
		return '<div class="vd-mur" data-mu="' + esc(it.id) + '"><button type="button" class="vd-btn vd-ico vd-muplay" aria-label="Listen" title="Listen">&#9654;</button><span class="vd-murt"><b title="' + esc(it.title) + '">' + esc(it.title) + "</b><small>" + esc([it.by, d, it.genres.join(", "), it.src].filter(Boolean).join(" · ")) + '</small></span><span class="vd-mulic' + (it.needsCredit ? " is-by" : "") + '" title="' + (it.needsCredit ? "Free to use; give credit (added to the credits below)" : "Free to use, no credit needed") + '">' + esc(it.licName) + '</span><button type="button" class="vd-btn vd-sm vd-primary vd-muadd" title="Put it on the timeline at the playhead">+ Add</button></div>';
	}
	// a browser says only "Failed to fetch" / "Load failed" when there is no connection
	function netMsg(e, what) { return navigator.onLine === false ? "No internet connection. The free library (music, sounds, pictures, old films) is online; everything else in the editor works without it." : e instanceof TypeError ? what + " could not be reached. Check the connection and try again." : e && e.message || String(e); }
	async function muSearch(more) {
		var list = $("vd-mu-list"), tok = ++muTok; muPage = more ? muPage + 1 : 1;
		if (foot) foot.show(MS.kind === "footage"); if (MS.kind === "footage") { muStop(); return; }
		if (!more) { muStop(); muItems = {}; list.innerHTML = '<p class="vd-sub">Searching…</p>'; }
		$("vd-mu-more").hidden = true; $("vd-mu-lenf").hidden = MS.kind === "image"; list.classList.toggle("is-pics", MS.kind === "image");
		if (MS.kind === "image") {
			try {
				var O = await loadOv(), res = await O.search("image", MS.q, { page: muPage }); if (tok !== muTok) return;
				res.items.forEach(function (it) { muItems[it.id] = it; });
				if (!more) list.innerHTML = res.items.length ? "" : '<p class="vd-sub">Nothing found. Try another word or a category.</p>';
				list.insertAdjacentHTML("beforeend", res.items.map(picRow).join(""));
				$("vd-mu-more").hidden = !(res.pages > muPage);
			} catch (e) { if (tok !== muTok) return; if (!more) list.innerHTML = ""; list.insertAdjacentHTML("beforeend", '<p class="vd-sub">' + esc(e && e.code === 429 ? "Too many searches for now (Openverse allows about 100 a minute). Try again in a minute." : e && e.code ? "The picture library did not answer (" + e.code + "). Try again in a moment." : netMsg(e, "The free pictures")) + "</p>"); }
			return;
		}
		try {
			var r = await fetch(V.musicUrl({ q: MS.q, kind: MS.kind, len: MS.len, page: muPage }));
			if (r.status === 429) throw new Error("Too many searches for now (the free music library allows about 100 a minute). Try again in a minute.");
			if (!r.ok) throw new Error("The music library did not answer (" + r.status + "). Try again in a moment.");
			var j = await r.json(), its = (j.results || []).map(V.musicItem).filter(Boolean); if (tok !== muTok) return;   // an older search answering late
			its.forEach(function (it) { muItems[it.id] = it; });
			if (!more) list.innerHTML = "";
			if (!its.length && !more) list.innerHTML = '<p class="vd-sub">Nothing found. Try another word or a category.</p>';
			list.insertAdjacentHTML("beforeend", its.map(muRow).join(""));
			$("vd-mu-more").hidden = !(j.page_count > muPage);
		} catch (e) { if (tok !== muTok) return; if (!more) list.innerHTML = ""; list.insertAdjacentHTML("beforeend", '<p class="vd-sub">' + esc(netMsg(e, MS.kind === "sound_effect" ? "The free sound effects" : "The free music")) + "</p>"); }
	}
	function muCredits() {
		var c = VE.P.credits || [], t = V.creditsText(VE.P);
		$("vd-mu-ctext").value = t || "Nothing that needs a credit yet."; $("vd-mu-ccount").textContent = c.length ? "(" + c.length + ")" : "";
	}
	async function muAdd(it, btn, binOnly) {
		var label = btn.textContent; btn.disabled = true; btn.textContent = "Adding…";
		try {
			var file;
			if (it.kind === "image") { var O = await loadOv(); try { file = await O.fetchFile(it); } catch (x) { throw new Error("Could not download this picture. Open its source page instead."); } }
			else {
				var r = await fetch(it.url); if (!r.ok) throw new Error("Could not download it (" + r.status + ").");
				var blob = await r.blob(), ext = /ogg/.test(blob.type) ? "ogg" : /wav/.test(blob.type) ? "wav" : /flac/.test(blob.type) ? "flac" : "mp3";
				var name = (it.title + (it.by ? " - " + it.by : "")).replace(/[\\/:*?"<>|]+/g, "-").slice(0, 90) + "." + ext;
				file = new File([blob], name, { type: blob.type || "audio/mpeg" });
			}
			var m = (await VE.addFiles([file]))[0];
			for (var i = 0; i < 120 && m && m.state !== "ready" && m.state !== "error"; i++) await new Promise(function (res) { setTimeout(res, 250); });
			if (!m || m.state !== "ready") throw new Error("That file could not be opened.");
			VE.P.credits = VE.P.credits || [];
			if (it.needsCredit && !VE.P.credits.some(function (c) { return c.id === it.id; })) VE.P.credits.push({ id: it.id, text: it.credit, lic: it.lic || it.license, k: it.kind === "image" ? "image" : "audio" });
			m.attribution = it.credit;
			if (!binOnly) VE.tl.placeMedia(m, null, null, VE.t); else VE.commit("Add a picture");
			muCredits(); btn.textContent = "✓ Added";
			toast("“" + it.title + "” " + (binOnly ? "added to your media" : "added at the playhead") + (it.needsCredit ? ". Its credit is in “Credits for your video description”." : " (no credit needed)."), 4500);
		} catch (e) { btn.disabled = false; btn.textContent = label; toast(netMsg(e, "The free music, sounds and pictures"), 5000); }
	}
	$("vd-mu-list").addEventListener("click", function (e) {
		var row = e.target.closest(".vd-mur,.vd-mupic"); if (!row) return; var it = muItems[row.getAttribute("data-mu")]; if (!it) return;
		var pb = e.target.closest(".vd-muplay");
		if (pb) {
			if (muAudio && muAudio.__id === it.id) { muStop(); return; }
			muStop(); muAudio = new Audio(it.url); muAudio.__id = it.id; muAudio.volume = 0.8;
			muAudio.play().catch(function () { toast("This one could not be played here."); muStop(); });
			muAudio.onended = muStop; pb.innerHTML = "&#10074;&#10074;"; pb.setAttribute("aria-label", "Stop"); return;
		}
		var ab = e.target.closest(".vd-muadd"); if (ab && !ab.disabled) muAdd(it, ab);
		var bb = e.target.closest(".vd-mubin"); if (bb && !bb.disabled) muAdd(it, bb, true);
	});
	$("vd-mu-chips").addEventListener("click", function (e) { var b = e.target.closest("[data-q]"); if (!b) return; MS.q = b.getAttribute("data-q"); $("vd-mu-q").value = ""; mKeep(); muChips(); muSearch(); });
	$("vd-mu-kind").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (!b || b.getAttribute("data-v") === MS.kind) return; MS.kind = b.getAttribute("data-v"); MS.q = (V.MUSIC_CATS[MS.kind] || [[""]])[0][0]; $("vd-mu-q").value = ""; mKeep(); muChips(); muSearch(); });
	$("vd-mu-form").addEventListener("submit", function (e) { e.preventDefault(); var q = $("vd-mu-q").value.trim(); if (!q) return; MS.q = q; mKeep(); muChips(); muSearch(); });
	$("vd-mu-len").onchange = function () { MS.len = this.value; mKeep(); muSearch(); };
	$("vd-mu-more").onclick = function () { muSearch(true); };
	$("vd-mu-ccopy").onclick = function () { var t = V.creditsText(VE.P); if (!t) { toast("Nothing that needs a credit yet."); return; } navigator.clipboard.writeText(t).then(function () { toast("Credits copied: paste them into your video description."); }, function () { $("vd-mu-ctext").select(); }); };
	muChips(); muCredits();
	var muStarted = false;
	app.querySelector("#vd-rail").addEventListener("click", function (e) { var b = e.target.closest('[data-cat="music"]'); if (b && !muStarted) { muStarted = true; muSearch(); } });
	if (UI.cat === "music") { muStarted = true; muSearch(); }   // the page opens on this panel again: do not leave it empty
	VE.freeMedia = function (kind) { UI.cat = "music"; UI.noLeft = false; muStarted = true; relayout(); if (MS.kind !== kind) app.querySelector('#vd-mu-kind [data-v="' + kind + '"]').click(); else muSearch(); };
	$("vd-ft-go").onclick = function () { VE.freeMedia("footage"); };
	VE.on("change", function () { if (!$("vd-mu-cred").hidden) muCredits(); });

	/* ---------- captions: Whisper (transformers.js, word times) listens to the timeline's sound in this browser ---------- */
	var CKEY = "mes-video-editor:caps", CS = { src: "all", lang: "", model: "base", style: "hl", hl: "#facc15", chars: 32, lines: 2, pos: "0.88", size: "0.055" };
	try { Object.assign(CS, JSON.parse(localStorage.getItem(CKEY) || "{}")); } catch (x) { /* ignore */ }
	function cKeep() { try { localStorage.setItem(CKEY, JSON.stringify(CS)); } catch (x) { /* ignore */ } }
	(function () {
		var opt = function (q, cur) { return '<option value="' + q[0] + '"' + (String(q[0]) === String(cur) ? " selected" : "") + ">" + esc(q[1]) + "</option>"; };
		$("vd-cap-lang").innerHTML = V.CAP_LANGS.map(function (q) { return opt(q, CS.lang); }).join("");
		$("vd-cap-model").innerHTML = Object.keys(V.CAP_MODELS).map(function (k) { return opt([k, V.CAP_MODELS[k].name], CS.model); }).join("");
		$("vd-cap-style").innerHTML = V.CAP_STYLES.map(function (q) { return opt(q, CS.style); }).join("");
		$("vd-cap-src").value = CS.src; $("vd-cap-hl").value = CS.hl; $("vd-cap-chars").value = CS.chars; $("vd-cap-lines").value = String(CS.lines); $("vd-cap-pos").value = CS.pos; $("vd-cap-size").value = CS.size;
		function hlRow() { $("vd-cap-hlrow").hidden = !(CS.style === "hl" || CS.style === "box"); }
		hlRow();
		[["src", "vd-cap-src"], ["lang", "vd-cap-lang"], ["model", "vd-cap-model"], ["style", "vd-cap-style"], ["hl", "vd-cap-hl"], ["chars", "vd-cap-chars"], ["lines", "vd-cap-lines"], ["pos", "vd-cap-pos"], ["size", "vd-cap-size"]].forEach(function (q) {
			$(q[1]).addEventListener("change", function () { var v = this.value; CS[q[0]] = q[0] === "chars" ? V.clamp(parseInt(v, 10) || 32, 12, 80) : q[0] === "lines" ? +v : v; cKeep(); hlRow(); });
		});
	})();
	var capJob = null, asr = null, asrKey = "";
	function capProg(msg, f) { $("vd-cap-prog").hidden = false; $("vd-cap-msg").textContent = msg; $("vd-cap-bar").value = f == null ? 0 : Math.max(0, Math.min(1, f)); }
	async function loadAsr(job) {
		var M = V.CAP_MODELS[CS.model] || V.CAP_MODELS.base, gpu = false;
		try { gpu = !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch (e) { gpu = false; }
		var key = M.id + (gpu ? "|gpu" : "|cpu"); if (asr && asrKey === key) return asr;
		capProg("Loading speech recognition…", 0);
		var imp = new Function("u", "return import(u)"), T = await imp("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js").catch(function () { return imp("https://unpkg.com/@huggingface/transformers@3.7.6/dist/transformers.min.js"); });
		var files = {}, cb = function (p) {
			if (job.cancel || p.status !== "progress" || !p.file) return; files[p.file] = [p.loaded || 0, p.total || 0]; var a = 0, b = 0; for (var k in files) { a += files[k][0]; b += files[k][1]; }
			capProg("Downloading the speech model (once; your browser keeps it)… " + (a / 1e6).toFixed(0) + (b ? " of " + (b / 1e6).toFixed(0) : "") + " MB", b ? a / b : 0);
		};
		try { asr = await T.pipeline("automatic-speech-recognition", M.id, gpu ? { device: "webgpu", dtype: { encoder_model: "fp32", decoder_model_merged: "q4" }, progress_callback: cb } : { device: "wasm", dtype: "q8", progress_callback: cb }); }
		catch (e) { if (!gpu) throw e; asr = await T.pipeline("automatic-speech-recognition", M.id, { device: "wasm", dtype: "q8", progress_callback: cb }); key = M.id + "|cpu"; }
		asrKey = key; asr.__gpu = /gpu/.test(key); return asr;
	}
	// the stretch of the timeline to listen to
	function capRange() {
		var d = V.duration(VE.P), m = VE.P.marks || {};
		if (CS.src === "marks") { if (!(m.in != null && m.out != null && m.out > m.in)) throw new Error("Set an In mark (I) and an Out mark (O) first, or choose “The whole video”."); return [m.in, m.out]; }
		if (CS.src === "sel") { var sel = VE.selected(); if (!sel.length) throw new Error("Select the clips to caption first, or choose “The whole video”."); return [Math.min.apply(null, sel.map(function (c) { return c.start; })), Math.max.apply(null, sel.map(V.end))]; }
		return [0, d];
	}
	// the mixed sound of [a, b] as 16 kHz mono (what Whisper wants), in 20 s pieces
	async function capAudio(a, b, job) {
		var out = new Float32Array(Math.ceil((b - a) * 16000)), step = 20;
		for (var t = a; t < b - 1e-6; t += step) {
			if (job.cancel) throw new Error("Cancelled");
			capProg("Getting the sound… " + V.tc(t - a, VE.P.fps).split(";")[0] + " of " + V.tc(b - a, VE.P.fps).split(";")[0], (t - a) / (b - a) * 0.15);
			var n = Math.round(Math.min(step, b - t) * 48000), mx = await VE.mixAudio(t, n), L = mx[0], R = mx[1], o = Math.round((t - a) * 16000), k = n / 3 | 0;
			for (var i = 0; i < k && o + i < out.length; i++) { var j = i * 3; out[o + i] = (L[j] + L[j + 1] + L[j + 2] + R[j] + R[j + 1] + R[j + 2]) / 6; }
		}
		return out;
	}
	function capTrack() {
		var tr = VE.P.tracks.filter(function (x) { return x.name === "Captions" && !x.lock; })[0];
		if (!tr) { tr = VE.addTrack("v"); tr.name = "Captions"; }
		return tr;
	}
	function capClip(tr, a, b, s, w) {
		return V.clipDefaults({ id: V.uid("c"), type: "text", track: tr.id, start: a, in: 0, out: Math.max(0.2, b - a), fin: 0, fout: 0, x: 0.5, y: +CS.pos,
			text: { s: s, size: +CS.size, bgOn: true, bgOp: 0.6, wrap: 0.9, shadow: true, cap: { style: CS.style, hl: CS.hl, w: w } } });
	}
	// put new caption clips on the Captions layer, replacing captions already there in [a, b]
	function placeCaps(list, a, b) {
		var tr = capTrack();
		VE.P.clips = VE.P.clips.filter(function (c) { return !(c.track === tr.id && V.isCap(c) && c.start < b - 1e-6 && V.end(c) > a + 1e-6); });
		var n = 0; list.forEach(function (c) { if (V.canPlace(VE.P, tr.id, c.start, V.dur(c))) { c.track = tr.id; VE.P.clips.push(c); n++; } });
		return n;
	}
	$("vd-cap-go").onclick = async function () {
		if (capJob) return;
		var job = capJob = { cancel: false }; $("vd-cap-go").disabled = true; $("vd-cap-stop").hidden = false;
		try {
			var r = capRange(), a = r[0], b = r[1]; if (!(b - a > 0.5)) throw new Error("There is nothing to listen to: add a video or sound first.");
			if (!VE.P.clips.some(function (c) { return VE.hasSound(c); })) throw new Error("No clip on the timeline has sound.");
			var audio = await capAudio(a, b, job), p = await loadAsr(job); if (job.cancel) throw new Error("Cancelled");
			var total = audio.length / 16000, blocks = V.capBlocks(total, 120, 5), words = [], t0 = Date.now();
			for (var i = 0; i < blocks.length; i++) {
				if (job.cancel) throw new Error("Cancelled");
				var bl = blocks[i], el = (Date.now() - t0) / 1000, done = bl.s / total, left = i && done > 0 ? el / done * (1 - done) : 0;
				capProg("Listening (" + (p.__gpu ? "graphics card" : "processor") + ")… " + V.tc(bl.s, VE.P.fps).split(";")[0] + " of " + V.tc(total, VE.P.fps).split(";")[0] + (left ? " · about " + Math.ceil(left / 60) + " min left" : ""), 0.15 + 0.85 * done);
				await new Promise(function (res) { setTimeout(res, 0); });
				var o = { return_timestamps: "word", chunk_length_s: 30, stride_length_s: 5 }; if (CS.lang) { o.language = CS.lang; o.task = "transcribe"; }
				var res = await p(audio.subarray(Math.floor(bl.s * 16000), Math.floor(bl.e * 16000)), o);
				words = words.concat(V.capWordsFrom(res.chunks, a + bl.s, a + bl.keepFrom, a + bl.keepTo));
			}
			if (!words.length) throw new Error("No speech was found in that part.");
			words = V.capTrimWords(words, V.capFrames(audio), a);   // no word shown over silence
			var tr = capTrack(), list = V.capChunks(words, { maxChars: CS.chars, lines: CS.lines }).map(function (ch) { return capClip(tr, ch.a, ch.b, ch.txt, ch.w); });
			var n = placeCaps(list, a, b); VE.commit("Make captions");
			toast(n + " captions made (" + words.length + " words). Click one to fix a word or change its look.", 5000);
			$("vd-cap-prog").hidden = true;
		} catch (e) {
			if (/Cancelled/.test(e.message)) $("vd-cap-prog").hidden = true; else capProg((e && e.message) || String(e), 0);
		} finally { capJob = null; $("vd-cap-go").disabled = false; $("vd-cap-stop").hidden = true; }
	};
	$("vd-cap-stop").onclick = function () { if (capJob) { capJob.cancel = true; capProg("Stopping after this part…", +$("vd-cap-bar").value); } };
	$("vd-cap-apply").onclick = function () {
		var L = V.capList(VE.P); if (!L.length) { toast("There are no captions yet."); return; }
		L.forEach(function (c) { c.text.cap.style = CS.style; c.text.cap.hl = CS.hl; c.text.size = +CS.size; c.y = +CS.pos; });
		VE.commit("Caption look"); toast("Changed " + L.length + " captions.");
	};
	function capSave(kind) {
		// the whole project, also while a group is open, with the captions inside groups at their timeline times
		if (!V.capCues(VE.root).length) { toast("There are no captions yet."); return; }
		var txt = kind === "srt" ? V.toSRT(VE.root) : V.toVTT(VE.root);
		download(new Blob([txt], { type: kind === "srt" ? "application/x-subrip" : "text/vtt" }), (VE.root.name || "video").replace(/[\\/:*?"<>|]+/g, "-") + "." + kind);
	}
	$("vd-cap-srt").onclick = function () { capSave("srt"); }; $("vd-cap-vtt").onclick = function () { capSave("vtt"); };
	$("vd-cap-imp").onclick = function () { $("vd-cap-file").click(); };
	$("vd-cap-file").onchange = function () {
		var f = this.files && this.files[0]; this.value = ""; if (!f) return;
		f.text().then(function (t) {
			var subs = V.parseSubs(t); if (!subs.length) { toast("No captions found in that file."); return; }
			var tr = capTrack(), list = subs.map(function (q) { var cap = V.capRetime({ w: [] }, q.s.replace(/\n/g, " "), q.b - q.a); return capClip(tr, q.a, q.b, q.s.replace(/\n/g, " "), cap.w); });
			var n = placeCaps(list, subs[0].a, subs[subs.length - 1].b); VE.commit("Open captions");
			toast(n + " captions added from " + f.name + ". Words light up evenly spread, since the file has no word times.", 5000);
		});
	};
	// search the captions: every hit with its time; click = jump there (empty box = the whole transcript, the line being spoken is marked)
	var capQT = 0, capNowId = null;
	function capFind() {
		var q = $("vd-cap-q").value, R = V.capSearch(VE.P, q), box = $("vd-cap-res"), all = V.capList(VE.P).length;
		$("vd-cap-qn").textContent = !all ? "No captions yet: make them above." : q.trim() ? (R.length ? R.length + " place" + (R.length > 1 ? "s" : "") + " · click one to jump there" : "Not found") : all + " captions · click a line to jump there";
		box.innerHTML = R.slice(0, 400).map(function (r) {
			var h = "", at = 0; r.hl.forEach(function (x) { h += esc(r.s.slice(at, x[0])) + "<mark>" + esc(r.s.slice(x[0], x[1])) + "</mark>"; at = x[1]; }); h += esc(r.s.slice(at));
			return '<button type="button" role="listitem" data-id="' + r.id + '" data-t="' + r.t + '"><span class="vd-crt">' + esc(V.tc(r.t, VE.P.fps).split(";")[0] + "." + Math.floor((r.t % 1) * 10 + 1e-6)) + "</span><span>" + h + "</span></button>";
		}).join("") + (R.length > 400 ? '<p class="vd-sub">… and ' + (R.length - 400) + " more: type more words.</p>" : "");
		capNowId = null; capNow();
	}
	function capNow() {
		var c = V.capList(VE.P).filter(function (x) { return V.active(x, VE.t); })[0], id = c ? c.id : null; if (id === capNowId) return; capNowId = id;
		$("vd-cap-res").querySelectorAll("button").forEach(function (b) { b.classList.toggle("is-now", b.getAttribute("data-id") === id); });
	}
	$("vd-cap-q").addEventListener("input", function () { clearTimeout(capQT); capQT = setTimeout(capFind, 120); });
	$("vd-cap-q").addEventListener("keydown", function (e) { if (e.key === "Enter") { var b = $("vd-cap-res").querySelector("button"); if (b) b.click(); e.preventDefault(); } if (e.key === "Escape" && this.value) { this.value = ""; capFind(); e.stopPropagation(); } });
	$("vd-cap-res").addEventListener("click", function (e) {
		var b = e.target.closest("button[data-t]"); if (!b) return; var t = +b.getAttribute("data-t");
		if (P.playing) P.pause(); P.seek(t); VE.tl.reveal(t); VE.sel = [b.getAttribute("data-id")]; VE.emit("select");
	});
	VE.on("change", function () { clearTimeout(capQT); capQT = setTimeout(capFind, 200); });
	VE.on("time", capNow);
	capFind();
	// existing captions: listen to their sound again (no speech model needed), trim each word to where it is really said, and re-split the lines
	$("vd-cap-fix").onclick = async function () {
		var L = V.capList(VE.P); if (!L.length) { toast("There are no captions yet."); return; }
		if (capJob) return; var job = capJob = { cancel: false }, btn = this; btn.disabled = true;
		try {
			var a = L[0].start, b = V.end(L[L.length - 1]), words = [];
			L.forEach(function (c) { (c.text.cap.w || []).forEach(function (x) { words.push({ w: x[0], a: c.start + x[1], b: c.start + x[2] }); }); });
			var audio = await capAudio(a, b, job); words = V.capTrimWords(words, V.capFrames(audio), a);
			var keep = JSON.parse(JSON.stringify(L[0])), tr = V.track(VE.P, L[0].track);
			var list = V.capChunks(words, { maxChars: CS.chars, lines: CS.lines }).map(function (ch) {
				var c = V.clipDefaults(Object.assign(JSON.parse(JSON.stringify(keep)), { id: V.uid("c"), start: ch.a, in: 0, out: Math.max(0.2, ch.b - ch.a) }));
				c.text.s = ch.txt; c.text.cap.w = ch.w; return c;
			});
			var ids = {}; L.forEach(function (c) { ids[c.id] = 1; }); VE.P.clips = VE.P.clips.filter(function (c) { return !ids[c.id]; });
			var n = 0; list.forEach(function (c) { if (V.canPlace(VE.P, tr.id, c.start, V.dur(c))) { c.track = tr.id; VE.P.clips.push(c); n++; } });
			VE.commit("Fix caption timing"); $("vd-cap-prog").hidden = true;
			toast("Caption timing fixed: " + n + " captions, none shown over silence (Ctrl+Z undoes it).", 5000);
		} catch (e) { if (/Cancelled/.test(e.message)) $("vd-cap-prog").hidden = true; else capProg(e.message || String(e), 0); }
		finally { capJob = null; btn.disabled = false; }
	};
	$("vd-cap-del").onclick = function () {
		var L = V.capList(VE.P); if (!L.length) { toast("There are no captions yet."); return; }
		VE.P.clips = VE.P.clips.filter(function (c) { return !V.isCap(c); }); VE.commit("Delete captions"); toast(L.length + " captions deleted (Ctrl+Z brings them back).");
	};

	/* ---------- library cards: titles, transitions, audio and visual effects ---------- */
	var TITLES = [
		{ id: "title", name: "Title", desc: "Text in a box", y: 0.82, text: {} },
		{ id: "headline", name: "Big headline", desc: "Large, outlined, no box", y: 0.45, text: { s: "Big headline", size: 0.14, bgOn: false, outline: 1.5 } },
		{ id: "lower", name: "Lower third", desc: "Name and role", x: 0.24, y: 0.84, text: { s: "Your Name\nWhat you do", size: 0.05, align: "left", bg: "#0f172a", bgOp: 0.82 } },
		{ id: "caption", name: "Caption", desc: "A subtitle line", y: 0.9, text: { s: "Caption text", size: 0.048, bold: false, bgOp: 0.6 } },
		{ id: "callout", name: "Callout", desc: "Coloured note", x: 0.76, y: 0.2, text: { s: "Look here!", size: 0.06, bg: "#e11d48", bgOp: 0.95 } },
		{ id: "step", name: "Step label", desc: "Top left corner", x: 0.14, y: 0.1, text: { s: "Step 1", size: 0.055, bg: "#1d4ed8", bgOp: 0.95 } },
		{ id: "end", name: "End card", desc: "Centred, 5 s", y: 0.5, dur: 5, text: { s: "Thanks for watching!\nmes.fm", size: 0.08, bgOp: 0.7 } }
	];
	// timers: titles whose text is a running clock (count up, countdown, stopwatch). TM = settings, sample = what the card shows
	var TB = { font: "Arial, Helvetica, sans-serif", wrap: 0 };
	var TIMERS = [
		{ id: "up", name: "Count up", desc: "0:00, 0:01, 0:02 ...", sample: "0:07", y: 0.12, dur: 10, text: Object.assign({ s: "Count up", size: 0.08, tm: { mode: "up" } }, TB) },
		{ id: "down", name: "Countdown", desc: "Reaches 0 when the clip ends", sample: "0:10", y: 0.12, dur: 10, text: Object.assign({ s: "Countdown", size: 0.08, tm: { mode: "down", fit: true } }, TB) },
		{ id: "stop", name: "Stopwatch", desc: "With hundredths: 00:07.42", sample: "00:07.42", y: 0.12, dur: 10, text: Object.assign({ s: "Stopwatch", size: 0.08, tm: { mode: "up", fmt: "mmss", dec: 2 } }, TB) },
		{ id: "ms", name: "Milliseconds", desc: "0:07.425", sample: "0:07.425", y: 0.12, dur: 10, text: Object.assign({ s: "Milliseconds", size: 0.07, tm: { mode: "up", dec: 3 } }, TB) },
		{ id: "msg", name: "Countdown + message", desc: "5, 4, 3, 2, 1, Time's up!", sample: "5", y: 0.5, dur: 7, text: Object.assign({ s: "Countdown", size: 0.16, bgOn: false, outline: 1.5, tm: { mode: "down", from: 5, fmt: "s", end: "Time's up!" } }, TB) },
		{ id: "big", name: "Big centred timer", desc: "Large, outlined, no box", sample: "1:23", y: 0.5, dur: 10, text: Object.assign({ s: "Timer", size: 0.22, bgOn: false, outline: 1.5, tm: { mode: "up" } }, TB) },
		{ id: "corner", name: "Corner timer", desc: "Small, top right", sample: "0:42", x: 0.92, y: 0.07, dur: 10, text: Object.assign({ s: "Timer", size: 0.045, bgOp: 0.65, tm: { mode: "up" } }, TB) },
		{ id: "hours", name: "Hours", desc: "h:mm:ss, for long videos", sample: "1:02:03", y: 0.12, dur: 10, text: Object.assign({ s: "Hours", size: 0.07, tm: { mode: "up", fmt: "hmmss" } }, TB) },
		{ id: "label", name: "Time with a label", desc: "Time left: 2:00", sample: "Left 2:00", y: 0.12, dur: 10, text: Object.assign({ s: "Time left", size: 0.07, tm: { mode: "down", fit: true, pre: "Time left: " } }, TB) }
	];
	var SHAPES = [
		{ id: "arrow", name: "Arrow", desc: "Point at something", x: 0.42, y: 0.42, rot: 30, shape: { k: "arrow" }, svg: '<path d="M6 30 L34 10" stroke="#e11d48" stroke-width="4" stroke-linecap="round"/><path d="M38 7 L26 9 L33 17 Z" fill="#e11d48"/>' },
		{ id: "arrow2", name: "Double arrow", desc: "Both ends", shape: { k: "arrow", heads: "both", color: "#f59e0b" }, svg: '<path d="M9 20 H35" stroke="#f59e0b" stroke-width="4"/><path d="M41 20 L31 14 V26 Z M3 20 L13 14 V26 Z" fill="#f59e0b"/>' },
		{ id: "line", name: "Line", desc: "Underline or connect", y: 0.6, shape: { k: "line", color: "#facc15" }, svg: '<path d="M5 28 H39" stroke="#facc15" stroke-width="4" stroke-linecap="round"/>' },
		{ id: "rect", name: "Box", desc: "Outline round something", shape: { k: "rect", w: 0.3, h: 0.25, round: 0.08 }, svg: '<rect x="6" y="9" width="32" height="22" rx="3" fill="none" stroke="#e11d48" stroke-width="3.5"/>' },
		{ id: "bar", name: "Bar", desc: "Solid rectangle, any size", y: 0.8, shape: { k: "rect", w: 0.5, h: 0.07, round: 0.15, fillOn: true, fill: "#e11d48", fillOp: 1, lw: 0, shadow: false }, svg: '<rect x="3" y="15" width="38" height="10" rx="2" fill="#e11d48"/>' },
		{ id: "ellipse", name: "Circle", desc: "Ring round something", shape: { k: "ellipse", w: 0.18, h: 0.28 }, svg: '<ellipse cx="22" cy="20" rx="15" ry="12" fill="none" stroke="#e11d48" stroke-width="3.5"/>' },
		{ id: "highlight", name: "Highlight", desc: "See-through marker", shape: { k: "highlight", w: 0.35, h: 0.08, fill: "#fde047", fillOp: 0.38, round: 0.2 }, svg: '<rect x="4" y="14" width="36" height="12" rx="3" fill="#fde047" opacity="0.6"/><path d="M8 20 H36" stroke="#e5e7eb" stroke-width="2"/>' },
		{ id: "spotlight", name: "Spotlight", desc: "Darken the rest", dur: 3, shape: { k: "spotlight", w: 0.32, h: 0.3, oval: true, lw: 0, dark: 0.62 }, svg: '<rect x="2" y="4" width="40" height="32" rx="3" fill="#000" opacity="0.7"/><ellipse cx="22" cy="20" rx="11" ry="9" fill="#e5e7eb"/>' },
		{ id: "pixelate", name: "Hide (pixelate)", desc: "Blur out a name or face", shape: { k: "pixelate", w: 0.2, h: 0.12, round: 0, px: 0.025 }, svg: '<g fill="#94a3b8"><rect x="8" y="10" width="7" height="7"/><rect x="22" y="10" width="7" height="7" fill="#64748b"/><rect x="15" y="17" width="7" height="7" fill="#cbd5e1"/><rect x="29" y="17" width="7" height="7"/><rect x="8" y="24" width="7" height="7" fill="#64748b"/><rect x="22" y="24" width="7" height="7" fill="#cbd5e1"/><rect x="15" y="10" width="7" height="7" fill="#475569"/><rect x="29" y="10" width="7" height="7" fill="#cbd5e1"/><rect x="15" y="24" width="7" height="7" fill="#94a3b8"/><rect x="29" y="24" width="7" height="7" fill="#475569"/><rect x="8" y="17" width="7" height="7" fill="#475569"/><rect x="22" y="17" width="7" height="7" fill="#94a3b8"/></g>' },
		{ id: "badge", name: "Number badge", desc: "Step 1, 2, 3 ...", x: 0.2, y: 0.25, shape: { k: "badge", h: 0.1, fill: "#1d4ed8", color: "#1d4ed8", n: 1 }, svg: '<circle cx="22" cy="20" r="14" fill="#1d4ed8" stroke="#fff" stroke-width="2"/><text x="22" y="26" text-anchor="middle" font-family="Arial" font-weight="700" font-size="17" fill="#fff">1</text>' }
	];
	var ANIM_ICO = { autozoom: "&#9673;", zoomin: "&#8853;", zoomout: "&#8854;", zoompan: "&#11034;", "slidein-l": "&#8680;", "slidein-r": "&#8678;", "slidein-b": "&#8679;", "slideout-l": "&#8678;", "slideout-r": "&#8680;", fadein: "&#9680;", fadeout: "&#9681;", scaleup: "&#10530;", scaledown: "&#10529;", popin: "&#10040;", spin: "&#10227;", tilt: "&#8635;", custom: "&#10148;" };
	var CARDS = {
		titles: TITLES.map(function (t) { return { id: t.id, name: t.name, desc: t.desc, title: t }; }),
		timers: TIMERS.map(function (t) { return { id: t.id, name: t.name, desc: t.desc, title: t }; }),
		shapes: SHAPES.map(function (s) { return { id: s.id, name: s.name, desc: s.desc, preset: s, svg: s.svg }; }),
		trans: [
			{ id: "fin", ico: "&#9698;", name: "Fade in", desc: "From black / silence" }, { id: "fout", ico: "&#9699;", name: "Fade out", desc: "To black / silence" },
			{ id: "fboth", ico: "&#9670;", name: "Fade in and out", desc: "Both ends" }, { id: "xfade", ico: "&#10697;", name: "Cross-fade", desc: "From the clip right before" },
			{ id: "nofade", ico: "&#9634;", name: "No fades", desc: "Remove fades and cross-fades" }
		],
		afx: [
			{ id: "voice", ico: "&#127897;", name: "Even out a voice", desc: "Leveler + compressor", snd: 1 }, { id: "level", ico: "&#8660;", name: "Leveler", desc: "Auto-level over time", snd: 1 },
			{ id: "comp", ico: "&#9636;", name: "Compressor", desc: "Tames the loud peaks", snd: 1 }, { id: "noise", ico: "&#10024;", name: "Remove noise", desc: "Hum, hiss, room noise (AI)", snd: 1 },
			{ id: "duck", ico: "&#127925;", name: "Ducking", desc: "Music dips under a voice", snd: 1 }, { id: "norm", ico: "&#128266;", name: "Normalize loudness", desc: "To -16 LUFS (or your choice)", snd: 1 },
			{ id: "afin", ico: "&#9698;", name: "Fade in", desc: "Sound and picture", snd: 1 }, { id: "afout", ico: "&#9699;", name: "Fade out", desc: "Sound and picture", snd: 1 },
			{ id: "ear", ico: "&#127911;", name: "Fix sound in one ear", desc: "Plays it in both ears", snd: 1 }, { id: "sep", ico: "&#9986;", name: "Separate video and audio", desc: "Sound on its own track" }, { id: "off", ico: "&#10006;", name: "Remove audio effects", desc: "Leveler, compressor, ducking", snd: 1 }
		],
		vfx: [
			{ id: "fit", ico: "&#9634;", name: "Fit the frame", desc: "Whole picture, bars if needed" }, { id: "fill", ico: "&#9635;", name: "Fill the frame", desc: "No bars, edges cut" },
			{ id: "pip", ico: "&#9703;", name: "Picture in picture", desc: "Small, bottom right" }, { id: "pipl", ico: "&#9702;", name: "Picture in picture", desc: "Small, bottom left" },
			{ id: "centre", ico: "&#10753;", name: "Centre", desc: "Back to the middle" }, { id: "half", ico: "&#9681;", name: "Half see-through", desc: "Opacity 50%" },
			{ id: "solid", ico: "&#9679;", name: "Solid", desc: "Opacity 100%" }, { id: "nocrop", ico: "&#8862;", name: "Reset crop", desc: "Show it all again" },
			{ id: "px3d", ico: "&#9636;", name: "3D parallax", desc: "Fake 3D camera move through a picture (AI depth)" }, { id: "nopx3d", ico: "&#9634;", name: "No 3D parallax", desc: "Back to the flat picture" }, { id: "ascii", ico: "&#9618;", name: "ASCII art", desc: "The picture made of letters" }, { id: "noascii", ico: "&#9634;", name: "No ASCII look", desc: "Back to the normal picture" }
		],
		fx: (window.MESVfx ? window.MESVfx.KINDS : []).map(function (K) { return { id: K.k, name: K.name, desc: K.desc + (K.snd ? " + " + K.snd + " sound" : ""), ico: K.ico, fx: K }; }),
		bg: (window.MESShaders ? window.MESShaders.LIST : []).map(function (q) { return { id: q.id, name: q.name, desc: q.cat, tags: q.tags, ico: "" }; }),
		anim: V.ANIM_PRESETS.map(function (q) { return { id: q.id, name: q.name, desc: q.desc, ico: ANIM_ICO[q.id] || "&#10148;" }; })
	};
	function cardHtml(cat, c) {
		var vis = cat === "bg" ? '<canvas width="208" height="117" data-bgth="' + c.id + '"></canvas>' : cat === "timers" ? '<span class="vd-cvtm">' + esc(c.title.sample) + "</span>" : cat === "shapes" ? '<svg viewBox="0 0 44 40" width="44" height="40">' + c.svg + "</svg>" : cat === "titles" ? '<span style="font:' + (c.title.text.bold === false ? "400" : "700") + " " + Math.round(10 + (c.title.text.size || 0.09) * 70) + "px Arial,sans-serif;color:#fff;padding:0 0.3em;border-radius:3px;" + (c.title.text.bgOn === false ? "text-shadow:0 0 3px #000,0 0 1px #000;" : "background:" + (c.title.text.bg || "#000") + ";") + '">' + esc(c.name.split(" ")[0]) + "</span>" : c.ico;
		return '<button type="button" class="vd-card" data-card="' + cat + ":" + c.id + '" title="' + esc(c.desc) + '"><span class="vd-cv" aria-hidden="true">' + vis + "</span><b>" + esc(c.name) + "</b><small>" + esc(c.desc) + "</small></button>";
	}
	app.querySelectorAll("[data-cards]").forEach(function (box) { var cat = box.getAttribute("data-cards"); box.innerHTML = CARDS[cat].map(function (c) { return cardHtml(cat, c); }).join(""); });
	// the background cards: a picture of each, drawn a few at a time when the panel is first seen; the one under the pointer moves
	(function () {
		var A = window.MESShaders, pane = app.querySelector('[data-pane="bg"]'), q = $("vd-bg-q"); if (!A || !pane) return;
		var cvs = [].slice.call(pane.querySelectorAll("[data-bgth]")), looks = {}, hot = null, t0 = 0, busy = false; A.LIST.forEach(function (s) { looks[s.id] = A.fromId(s.id); });
		function paint(cv, t) { var id = cv.getAttribute("data-bgth"), im = A.shared().drawPhase(looks[id], A.phaseAt(looks[id], t + 0.12 * A.loopLen(looks[id])), cv.width, cv.height + 1); if (im) cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height); return !!im; }
		function seen(cv) { var r = cv.getBoundingClientRect(); return r.width > 0 && r.bottom > -100 && r.top < window.innerHeight + 100; }
		function step() {
			busy = false; if (pane.hidden || !A.shared().ok()) return;
			var left = cvs.filter(function (cv) { return !cv.__ok && seen(cv); }), n = 0, more = left.length > 0;
			for (var i = 0; i < left.length && n < 2; i++) { var id = left[i].getAttribute("data-bgth"); if (!A.shared().ready(id)) continue; if (A.shared().failed(id) || paint(left[i], 0)) { left[i].__ok = 1; n++; } }
			if (hot && hot.__ok && !P.playing) { paint(hot, (performance.now() - t0) / 1000); more = true; }
			if (more) go();
		}
		function go() { if (busy) return; busy = true; if (hot) requestAnimationFrame(step); else setTimeout(step, 30); }
		function filter() { var ok = {}; A.search(q.value).forEach(function (s) { ok[s.id] = 1; }); var n = 0; cvs.forEach(function (cv) { var c = cv.closest(".vd-card"); c.hidden = !ok[cv.getAttribute("data-bgth")]; if (!c.hidden) n++; }); $("vd-bg-none").hidden = n > 0; go(); }
		q.addEventListener("input", filter); pane.addEventListener("scroll", go, { passive: true }); pane.parentNode.addEventListener("scroll", go, { passive: true });
		pane.addEventListener("pointerover", function (e) { var c = e.target.closest(".vd-card"), cv = c && c.querySelector("[data-bgth]"); if (cv === hot || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return; hot = cv; t0 = performance.now(); if (cv) go(); });
		pane.addEventListener("pointerleave", function () { hot = null; });
		new MutationObserver(function () { if (!pane.hidden) go(); }).observe(pane, { attributes: true, attributeFilter: ["hidden"] }); if (!pane.hidden) go();
	})();
	var fxs = $("vd-fxsnd"); if (fxs) { fxs.checked = UI.fxSnd !== false; fxs.onchange = function () { UI.fxSnd = fxs.checked; saveUI(); }; }
	var trd = $("vd-trdur"); trd.value = String(UI.trDur || 1); trd.onchange = function () { UI.trDur = +trd.value; saveUI(); };
	function cardOf(key) { var k = key.split(":"); return { cat: k[0], c: CARDS[k[0]].filter(function (x) { return x.id === k[1]; })[0] }; }
	// use a card on clips (the selected ones, or the clip it was dropped on); a title card makes a title (at the drop place)
	function applyCard(key, clips, drop) {
		var q = cardOf(key), cat = q.cat, cd = q.c; if (!cd) return;
		if (cat === "titles" || cat === "timers") { VE.addTitle(cd.title, drop ? drop.t : null, drop ? drop.track : null); return; }
		if (cat === "shapes") { VE.addShape(cd.preset, drop ? drop.t : null, drop ? drop.track : null); return; }
		if (cat === "bg") { VE.addBackground(window.MESShaders.fromId(cd.id), drop ? drop.t : null, drop ? drop.track : null); return; }
		if (cat === "fx") { VE.addEffect(cd.id, drop ? drop.t : null, drop ? drop.track : null); return; }
		if (cat === "anim") {
			var tgt = (clips || VE.selected()).filter(function (c) { var tr = V.track(VE.P, c.track); return c.type !== "audio" && !(tr && tr.lock); })[0];
			if (!tgt) { toast("Select a video, picture or title first (or drag the animation onto one)."); return; }
			if (cd.id === "autozoom") { VE.sel = [tgt.id]; VE.emit("select"); VE.autoZoom(tgt); return; }
			VE.addAnim(cd.id, tgt, drop && drop.t != null ? drop.t : null); return;
		}
		var list = (clips || VE.selected()).filter(function (c) { var tr = V.track(VE.P, c.track); return !(tr && tr.lock); });
		if (cd.snd) list = list.filter(VE.hasSound);
		if (cat === "vfx") list = list.filter(function (c) { return c.type !== "audio"; });
		if (cd.id === "sep") { VE.separate(list); return; }
		if (!list.length) { toast(cd.snd ? "Select a clip with sound first (or drag the card onto one)." : cat === "vfx" ? "Select a video, picture or title first (or drag the card onto one)." : "Select a clip first (or drag the card onto one)."); return; }
		VE.sel = list.map(function (c) { return c.id; }); VE.emit("select");
		var d = UI.trDur || 1;
		function fx(c, g, patch) { var A = V.afxOf(c); c.afx = c.afx || {}; c.afx[g] = Object.assign(A[g], patch); }
		if (cd.id === "noise") { denoise(list); return; }
		if (cd.id === "norm") { normalize(list); return; }
		if (cd.id === "ear") { VE.fixEar(list); return; }
		list.forEach(function (c) {
			var len = V.dur(c), m = VE.media(c.media);
			switch (cd.id) {
				case "fin": case "afin": c.fin = Math.min(d, len); break;
				case "fout": case "afout": c.fout = Math.min(d, len); break;
				case "fboth": c.fin = Math.min(d, len / 2); c.fout = Math.min(d, len / 2); break;
				case "xfade": var pv = V.prevTouching(VE.P, c); if (pv) c.xin = Math.min(d, V.dur(pv), len); break;
				case "nofade": c.fin = 0; c.fout = 0; c.xin = 0; break;
				case "voice": fx(c, "level", { on: true, target: -20 }); fx(c, "comp", { on: true, thr: -26, ratio: 3 }); break;
				case "level": fx(c, "level", { on: true }); break;
				case "comp": fx(c, "comp", { on: true }); break;
				case "duck": fx(c, "duck", { on: true }); break;
				case "off": c.afx = null; break;
				case "fit": c.scale = 1; c.x = 0.5; c.y = 0.5; break;
				case "fill": if (m && m.w) { c.scale = Math.max(VE.P.w / m.w, VE.P.h / m.h) / Math.min(VE.P.w / m.w, VE.P.h / m.h); c.x = 0.5; c.y = 0.5; } break;
				case "pip": c.scale = 0.3; c.x = 0.82; c.y = 0.8; break;
				case "pipl": c.scale = 0.3; c.x = 0.18; c.y = 0.8; break;
				case "centre": c.x = 0.5; c.y = 0.5; break;
				case "half": c.op = 0.5; break; case "solid": c.op = 1; break;
				case "nocrop": c.crop = { l: 0, t: 0, r: 0, b: 0 }; break;
				case "ascii": if (c.type !== "text" && c.type !== "shape") { c.ascii = Object.assign({ cols: 100, set: "standard", color: "mono" }, c.ascii || {}, { on: true }); loadAscii(); } break;
				case "noascii": if (c.ascii) c.ascii.on = false; break;
				case "px3d": if (isPic(c)) { c.px = Object.assign({ preset: "push", amt: 1, mode: "split", n: 4, ratio: 5 }, c.px || {}, { on: true }); loadPx(); } break;
				case "nopx3d": if (c.px) c.px.on = false; break;
			}
		});
		if (cd.id === "xfade" && !list.some(function (c) { return c.xin > 0; })) toast("A cross-fade needs the clip to start right where another clip on its track ends.");
		VE.commit(cd.name);
		if (cd.snd && cd.id !== "off" && !/^af/.test(cd.id)) { if (UI.noRight) { UI.noRight = false; relayout(); } toast(cd.name + " is on for " + list.length + " clip" + (list.length > 1 ? "s" : "") + ". Change its settings in the properties on the right.", 5000); }
	}
	var cdrag = null;
	app.addEventListener("pointerdown", function (e) {
		var cb = e.target.closest(".vd-card"); if (!cb || e.button > 0) return;
		cdrag = { key: cb.getAttribute("data-card"), x: e.clientX, y: e.clientY, on: false, id: e.pointerId }; e.preventDefault(); cb.focus();
	});
	document.addEventListener("pointermove", function (e) {
		if (!cdrag || e.pointerId !== cdrag.id) return;
		if (!cdrag.on && Math.hypot(e.clientX - cdrag.x, e.clientY - cdrag.y) < 6) return;
		if (!cdrag.on) { cdrag.on = true; var g = cdrag.ghost = document.createElement("div"); g.className = "vd-ghost"; g.textContent = cardOf(cdrag.key).c.name; app.appendChild(g); }
		cdrag.ghost.style.left = e.clientX + 12 + "px"; cdrag.ghost.style.top = e.clientY + 8 + "px";
		var el = document.elementFromPoint(e.clientX, e.clientY), ce = el && el.closest && el.closest(".vd-clip");
		app.querySelectorAll(".vd-clip.is-target").forEach(function (x) { if (x !== ce) x.classList.remove("is-target"); }); if (ce) ce.classList.add("is-target");
		VE.tl.dragHint(e.clientX, e.clientY, /^(titles|timers|shapes|bg):/.test(cdrag.key) && VE.tl.inside(e.clientX, e.clientY));
	});
	document.addEventListener("pointerup", function (e) {
		if (!cdrag || e.pointerId !== cdrag.id) return;
		var d = cdrag; cdrag = null; if (d.ghost) d.ghost.remove(); VE.tl.dragHint(null, null, false);
		app.querySelectorAll(".vd-clip.is-target").forEach(function (x) { x.classList.remove("is-target"); });
		if (!d.on) { applyCard(d.key); return; }
		var el = document.elementFromPoint(e.clientX, e.clientY), ce = el && el.closest && el.closest(".vd-clip");
		if (/^(titles|timers|shapes|bg):/.test(d.key)) { if (VE.tl.inside(e.clientX, e.clientY)) { var row = el && el.closest && el.closest(".vd-trow"); applyCard(d.key, null, { t: VE.tl.x2t(e.clientX), track: row ? row.getAttribute("data-track") : null }); } return; }
		if (ce) { var c = V.clip(VE.P, ce.getAttribute("data-id")); if (c) applyCard(d.key, [c], d.key.indexOf("anim:") === 0 ? { t: VE.tl.x2t(e.clientX) } : null); }
	});
	app.addEventListener("keydown", function (e) { var cb = e.target.closest && e.target.closest(".vd-card"); if (cb && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopPropagation(); applyCard(cb.getAttribute("data-card")); } }, true);
	applyLayout();

	/* ---------- animations ---------- */
	var ad = $("vd-andur"), ae = $("vd-anease");
	ae.innerHTML = V.EASES.map(function (q) { return '<option value="' + q[0] + '">' + q[1] + "</option>"; }).join("");
	ad.value = String(UI.anDur || 1); ae.value = UI.anEase || "inout";
	ad.onchange = function () { UI.anDur = +ad.value; saveUI(); }; ae.onchange = function () { UI.anEase = ae.value; saveUI(); };
	var measure = document.createElement("canvas").getContext("2d"), anStop = null;
	VE.on("time", function () { if (anStop != null && P.playing && VE.t >= anStop) { anStop = null; P.pause(); } });
	VE.on("pause", function () { anStop = null; });
	function posOf(s) { return { x: s.x, y: s.y, scale: s.scale, rot: s.rot, op: s.op, crop: { l: s.cl, t: s.ct, r: s.cr, b: s.cb } }; }
	// add preset id to clip c (at timeline time "at", else the playhead); zoom-n-pan first asks for a box on the preview. Then it plays the new
	// animation once (custom / zoom-n-pan leave the playhead at its end instead, ready to drag the clip there)
	VE.addAnim = function (id, c, at) {
		var pre = V.animPreset(id); if (!pre || !c) return;
		var len = V.dur(c), d = UI.anDur || 1, here = (at != null ? at : VE.t) - c.start, slot = V.animSlot(pre.at, here, d, len);
		if (id === "custom") { var cs = V.customSlot(at != null ? at - c.start : null, VE.t - c.start, d, len); if (cs) slot = cs; }   // ends at the playhead
		VE.sel = [c.id]; VE.emit("select");
		function make(rect) {
			var s = V.stateAt(c, slot.t), r = VE.rectOf(measure, c, VE.P.w, VE.P.h, posOf(s)), vals = V.animValues(id, s, r ? { w: r.dw, h: r.dh } : null, VE.P.w, VE.P.h, { rect: rect });
			if (!vals) return;
			var a = { id: V.uid("a"), t: slot.t, d: slot.d, ease: UI.anEase || "inout", kind: id }; if (vals.to) a.to = vals.to; if (vals.from) a.from = vals.from;
			c.anims = V.cleanAnims((c.anims || []).concat([a])); VE.animSel = a.id;
			VE.commit("Animation: " + V.animName(a));
			if (id === "custom" || id === "zoompan") { P.seek(Math.min(V.end(c) - 1e-3, c.start + slot.t + slot.d)); toast(id === "custom" ? "The playhead is at the end of the new animation: drag the clip in the preview (a corner resizes, the round handle turns it) to where it should end up." : "Zoom-n-pan added. The playhead is at its end: drag or resize the clip in the preview to fine-tune the framing.", 7000); }
			else { P.seek(c.start + slot.t); anStop = c.start + slot.t + slot.d + 0.3; P.play(1); }
		}
		if (pre.rect) {
			if (P.picking()) return;
			P.seek(c.start + slot.t); toast("Drag a box on the preview over the part to zoom to. Esc cancels.", 6000);
			P.pickRect(function (r) { if (r) make(r); });
		} else make(null);
	};
	function anPasteBtns() { var cb = readAnim(); return cb ? '<button type="button" class="vd-btn vd-sm" data-an-paste="head" title="The copied animation starts at the playhead">Paste at playhead</button><button type="button" class="vd-btn vd-sm" data-an-paste="same" title="The copied animation plays at the same time after the clip starts (or before it ends) as in the clip it came from">Paste, same time</button>' : ""; }
	function bindAnPaste() { insp.querySelectorAll("[data-an-paste]").forEach(function (b) { b.onclick = function () { VE.pasteAnim(b.getAttribute("data-an-paste")); }; }); insp.querySelectorAll("[data-an-copyall]").forEach(function (b) { b.onclick = function () { VE.copyAllAnims(); renderInsp(); }; }); }
	$("vd-an-copy").onclick = function () { if (VE.copyAnim()) renderInsp(); }; $("vd-an-paste").onclick = function () { VE.pasteAnim(); }; renderAnBtns();
	function animSection(c) {
		var L = (c.anims || []).slice().sort(function (a, b) { return a.t - b.t; }), rel = VE.t - c.start, tol = 0.5 / VE.P.fps;
		var h = '<div class="vd-sec"><b>Animations</b>';
		if (!L.length) return h + '<p class="vd-sub">None yet. Open <i>Animations</i> in the library on the left: zoom in, zoom-n-pan, slide in, fade, spin&hellip;</p><div class="vd-row"><button type="button" class="vd-btn vd-sm" data-an-open>Show the animations</button>' + anPasteBtns() + "</div></div>";
		var NAMES = { x: "left/right", y: "up/down", scale: "size", rot: "turn", op: "opacity", cl: "crop left", ct: "crop top", cr: "crop right", cb: "crop bottom" };
		L.forEach(function (a) {
			var at = Math.abs(rel - (a.t + a.d)) <= tol ? "end" : Math.abs(rel - a.t) <= tol ? "start" : rel > a.t && rel < a.t + a.d ? "in" : "", keys = Object.keys(a.to || {});
			h += '<div class="vd-an' + (VE.animSel === a.id ? " is-sel" : "") + '" data-aid="' + esc(a.id) + '"><div class="vd-anh"><b>' + esc(V.animName(a)) + '</b><small>' + (at === "end" ? "playhead at its end" : at === "start" ? "playhead at its start" : at === "in" ? "playhead inside it" : "") + '</small><span class="vd-sp"></span><button type="button" class="vd-btn vd-sm vd-ico" data-anact="start" title="Playhead to its start" aria-label="Playhead to its start">&#8676;</button><button type="button" class="vd-btn vd-sm vd-ico" data-anact="end" title="Playhead to its end (then drag the clip in the preview to change where it ends up)" aria-label="Playhead to its end">&#8677;</button><button type="button" class="vd-btn vd-sm vd-ico" data-anact="copy" title="Copy this animation (then paste it somewhere else on this clip or on other clips)" aria-label="Copy this animation">&#10697;</button><button type="button" class="vd-btn vd-sm vd-ico" data-anact="del" title="Delete this animation" aria-label="Delete this animation">&times;</button></div>' +
				'<div class="vd-grid">' + num("vd-an-t-" + a.id, "Starts", Math.round(a.t * 100) / 100, 0.05, null, null, "s", "Seconds after the clip starts") + num("vd-an-d-" + a.id, "Takes", Math.round(a.d * 100) / 100, 0.05, 0.05, 600, "s") +
				'<label class="vd-f vd-wide"><span>Easing</span><select data-anease aria-label="Easing">' + V.EASES.map(function (q) { return '<option value="' + q[0] + '"' + (a.ease === q[0] ? " selected" : "") + ">" + q[1] + "</option>"; }).join("") + "</select></label></div>" +
				(keys.length ? '<p class="vd-sub">Ends with ' + keys.map(function (k) { var v = a.to[k]; return NAMES[k] + " " + (k === "rot" ? Math.round(v * 10) / 10 + "°" : Math.round(v * 1000) / 10 + "%"); }).join(", ") + ".</p>" : "") +
				(a.from ? '<p class="vd-sub">Starts from ' + Object.keys(a.from).map(function (k) { var v = a.from[k]; return k === "op" ? "opacity " + Math.round(v * 100) + "%" : k === "x" ? (v < 0.5 ? "off the left" : "off the right") : k === "y" ? (v > 0.5 ? "below the frame" : "above the frame") : k === "scale" ? "tiny" : NAMES[k]; }).join(", ") + ".</p>" : "") + "</div>";
		});
		return h + '<div class="vd-row"><button type="button" class="vd-btn vd-sm" data-an-open>+ Add an animation</button><button type="button" class="vd-btn vd-sm" data-an-copyall title="Copy all animations of this clip, to paste them on other clips">Copy all</button>' + anPasteBtns() + '<button type="button" class="vd-btn vd-sm" data-an-clear>Remove all</button></div></div>';
	}
	function bindAnims(c) {
		bindAnPaste();
		insp.querySelectorAll("[data-an-open]").forEach(function (b) { b.onclick = function () { UI.cat = "anim"; UI.noLeft = false; relayout(); }; });
		var cl = insp.querySelector("[data-an-clear]"); if (cl) cl.onclick = function () { c.anims = null; VE.animSel = null; VE.commit("Remove animations"); };
		insp.querySelectorAll(".vd-an").forEach(function (box) {
			var id = box.getAttribute("data-aid"), a = (c.anims || []).filter(function (x) { return x.id === id; })[0]; if (!a) return;
			box.addEventListener("focusin", function () { if (VE.animSel !== id) { VE.animSel = id; insp.querySelectorAll(".vd-an").forEach(function (x) { x.classList.toggle("is-sel", x === box); }); VE.tl.markSel(); } });
			box.querySelectorAll("[data-anact]").forEach(function (b) { b.onclick = function () { var k = b.getAttribute("data-anact"); VE.animSel = id; if (k === "copy") { VE.copyAnim(id); renderInsp(); } else if (k === "del") { c.anims = V.cleanAnims(c.anims.filter(function (x) { return x !== a; })); VE.animSel = null; VE.commit("Delete animation"); } else { P.seek(Math.min(V.end(c) - 1e-3, Math.max(c.start, c.start + a.t + (k === "end" ? a.d : 0)))); renderInsp(); VE.tl.markSel(); } }; });
			var ti = $("vd-an-t-" + id), di = $("vd-an-d-" + id), es = box.querySelector("[data-anease]");
			if (ti) ti.onchange = function () { var v = parseFloat(ti.value); if (!isFinite(v)) return renderInsp(); a.t = V.clamp(v, -a.d + 0.02, V.dur(c)); c.anims = V.cleanAnims(c.anims); VE.commit("Animation timing"); };
			if (di) di.onchange = function () { var v = parseFloat(di.value); if (!isFinite(v)) return renderInsp(); a.d = V.clamp(v, 0.05, 600); VE.commit("Animation length"); };
			if (es) es.onchange = function () { a.ease = es.value; VE.commit("Easing"); };
		});
	}

	/* ---------- preview zoom ---------- */
	// the same controls twice: floating over the preview (vd-vz*) and in the bar under it (vd-bz*)
	var vzSels = [$("vd-vzsel"), $("vd-bzsel")], vzIns = [$("vd-vzpct"), $("vd-bzpct")];
	function vzRender() {
		var v = P.view(), opts = V.ZOOM_STEPS.map(function (z) { return z * 100; });
		var html = '<option value="" hidden>' + "</option>" + '<option value="fit">Fit</option>' + opts.map(function (z) { return '<option value="' + z + '">' + Math.round(z) + "%</option>"; }).join("");
		vzSels.forEach(function (vzs) { if (vzs.getAttribute("data-h") !== html) { vzs.innerHTML = html; vzs.setAttribute("data-h", html); } vzs.value = ""; });
		vzIns.forEach(function (vzIn) { if (document.activeElement !== vzIn) vzIn.value = (Math.round(v.pct * 10) / 10) + "%"; });
		vzIns[0].title = vzIns[1].title = (v.fit ? "Fitted to the preview. " : "") + "Type a zoom and press Enter: 82, 150% or 1.5x. 100% = one video pixel per screen pixel. Up / Down arrows = 1% (Shift = 10%).";
		$("vd-vzfit").setAttribute("aria-pressed", v.fit); $("vd-bzfit").setAttribute("aria-pressed", v.fit); $("vd-vzfit2").setAttribute("aria-pressed", v.fitClear); $("vd-vzguide").setAttribute("aria-pressed", P.guides()); $("vd-vzdim").setAttribute("aria-pressed", P.dimOutside());
	}
	var vzLast = "";
	VE.on("view", function () { var v = P.view(), k = v.fit + "|" + v.fitClear + "|" + v.pct; if (k !== vzLast) { vzLast = k; vzRender(); } });
	vzSels.forEach(function (vzs) { vzs.onchange = function () { if (vzs.value === "fit") P.zoomFit(); else if (vzs.value) P.zoomTo(+vzs.value); vzs.value = ""; }; });
	vzIns.forEach(function (vzIn) {
	vzIn.addEventListener("focus", function () { vzIn.select(); });
	vzIn.addEventListener("keydown", function (e) {
		e.stopPropagation();
		if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); P.zoomTo(V.zoomNudge(P.view().pct, e.key === "ArrowUp" ? 1 : -1, e.shiftKey ? 10 : 1)); vzIn.value = P.view().pct + "%"; vzIn.select(); return; }
		if (e.key === "Escape") { e.preventDefault(); vzIn.blur(); return; }
		if (e.key !== "Enter") return;
		e.preventDefault(); var v = V.parseZoom(vzIn.value);
		if (v == null) { toast("Type a zoom like 82, 150% or 1.5x (from 2% to 4000%)."); vzIn.select(); return; }
		P.zoomTo(v); vzIn.blur();
	});
	vzIn.addEventListener("blur", function () { vzRender(); });
	});
	$("vd-vzfit").onclick = $("vd-bzfit").onclick = function () { P.zoomFit(); };
	$("vd-vzfit2").onclick = function () { P.zoomFit(true); };
	// › hides the zoom bar down to this one button, ‹ brings it back (remembered)
	function vzBar(on) { var b = $("vd-vz"), t = $("vd-vzhide"); b.classList.toggle("is-min", !on); t.innerHTML = on ? "&#8250;" : "&#8249;"; t.setAttribute("aria-expanded", on); t.title = on ? "Hide these buttons" : "Show the zoom buttons (Fit, zoom, Guides)"; t.setAttribute("aria-label", t.title); }
	$("vd-vzhide").onclick = function () { var on = !P.barShown(); P.barShown(on); vzBar(on); };
	vzBar(P.barShown());
	// - / +: 1% a click; hold = keeps going, 1% steps for the first second, then 5%, then 25%
	[["vd-vzout", -1], ["vd-vzin", 1], ["vd-bzout", -1], ["vd-bzin", 1]].forEach(function (q) {
		var el = $(q[0]), t0 = 0, tm = 0, held = false;
		function nudge(step) { P.zoomTo(V.zoomNudge(P.view().pct, q[1], step || 1)); }
		function stop() { clearTimeout(tm); tm = 0; }
		function rep() { var dt = performance.now() - t0; nudge(dt > 2600 ? 25 : dt > 1200 ? 5 : 1); tm = setTimeout(rep, 70); }
		el.onclick = null;
		el.addEventListener("pointerdown", function (e) { if (e.button !== 0) return; e.preventDefault(); held = true; t0 = performance.now(); nudge(1); tm = setTimeout(rep, 400); });
		["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) { el.addEventListener(ev, stop); });
		el.addEventListener("click", function () { if (held) { held = false; return; } nudge(1); });   // keyboard Enter / Space
	});
	$("vd-vzguide").onclick = function () { var on = !P.guides(); P.guides(on); vzRender(); toast(on ? "Guides on: yellow = action safe (90%), blue = title safe (80%), white lines = thirds and the centre. Press G or Guides again to hide them." : "Guides off.", on ? 4500 : 1400); };
	$("vd-vzhand").onclick = function () { P.setHand(!P.hand); };
	VE.on("view", function () { $("vd-vzhand").setAttribute("aria-pressed", !!P.hand); });
	$("vd-vzdim").onclick = function () { P.dimOutside(!P.dimOutside()); vzRender(); };
	vzRender();

	/* ---------- Narration pane (left rail): type a script (MES Narration engine /main_js/narrate.js, loaded on first use: Kokoro voices or the
	   visitor's own voice made on mes.fm/narration) or record a voice-over with the microphone while the timeline plays (like Camtasia).
	   Every narration becomes a WAV / MP3 / M4A file, is written into the folder the visitor chose (handle in IndexedDB kv "narrdir"),
	   optionally downloaded too, and added at the playhead as a sound clip. Settings in localStorage mes-video-editor:narrate. ---------- */
	var NKEY = "mes-video-editor:narrate", NS = { eng: "kokoro", voice: "af_heart", cvoice: "", speed: 1, exag: 0.5, gap: 0.25, pgap: 0.7, text: "", mode: "type", mic: "", play: true, mute: false, count: true, clean: false, boost: 0, auto: true, fmt: "wav", dl: false, dl2: true };
	try { Object.assign(NS, JSON.parse(localStorage.getItem(NKEY)) || {}); } catch (e) { /* ignore */ }
	function nkeep() { try { localStorage.setItem(NKEY, JSON.stringify(NS)); } catch (e) { /* ignore */ } }
	function loadNarrate() { if (window.MESNarrate) return Promise.resolve(window.MESNarrate); return new Promise(function (res, rej) { var sc = document.createElement("script"); sc.src = "/main_js/narrate.js?v=1"; sc.onload = function () { res(window.MESNarrate); }; sc.onerror = function () { rej(new Error("Could not load the narration engine.")); }; document.head.appendChild(sc); }); }
	function addAudioFile(file, at) {
		return importFiles([file]).then(function (ms) {
			var m = ms && ms[0]; if (!m) throw new Error("The sound could not be added.");
			return new Promise(function (res) { (function wait(n) { if (m.state === "ready" || n > 200) res(m); else setTimeout(function () { wait(n + 1); }, 100); })(0); });
		}).then(function (m) { if (m.state !== "ready") throw new Error("The sound could not be read."); return VE.tl.placeMedia(m, null, null, at, true); });
	}
	function openNarrate(mode) {
		UI.cat = "narr"; UI.noLeft = false; relayout();
		if (mode === "type" || mode === "rec") setNMode(mode);
		setTimeout(function () { var f = mode === "rec" ? $("vd-nrec") : $("vd-nt"); if (f) f.focus(); }, 60);
	}
	$("vd-narr") && ($("vd-narr").onclick = function () { openNarrate(); });
	// both ways are always shown now (record first, it is the main one); mode only says which field gets the focus
	function setNMode(m) { NS.mode = m === "type" ? "type" : "rec"; nkeep(); }
	$("vd-nr-rec").closest("details") || listMics(false);
	// keys typed in the pane are for the pane, not the editor's shortcuts
	$("vd-nt").addEventListener("keydown", function (e) { e.stopPropagation(); if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); $("vd-ngo").click(); } });

	/* where narrations are saved */
	var ndir = { h: null };
	function ndirText() {
		var el = $("vd-ndir"); if (!el) return;
		if (!FSD) { el.innerHTML = "This browser can't save straight into a folder" + (navigator.brave ? " (Brave can: turn on <code>brave://flags/#file-system-access-api</code>)" : " (Chrome, Edge or Opera on a computer can)") + ". Narrations are kept in this browser with the project; tick <b>Download each one as a file</b> to get them in your Downloads folder too."; $("vd-ndirpick").hidden = true; $("vd-ndiroff").hidden = true; return; }
		el.innerHTML = ndir.h ? "Saved into <b>📁 " + esc(ndir.h.name) + "</b> on your computer, and added to the project." : "Not saved to a folder yet: they are kept in this browser with the project. Choose a folder to get each one as a file" + (mdir.h ? " (a folder inside <b>" + esc(mdir.h.name) + "</b>, your media folder, lets the other computer get them too)" : "") + ".";
		$("vd-ndirpick").textContent = ndir.h ? "Change folder…" : "Choose a folder…"; $("vd-ndiroff").hidden = !ndir.h;
		$("vd-ndlrow").hidden = !!ndir.h; // with a folder the file is already on the computer: no second copy
	}
	VE.idbGet("kv", "narrdir").then(function (h) { if (h && h.kind === "directory") ndir.h = h; ndirText(); }).catch(function () { ndirText(); });
	$("vd-ndirpick").onclick = async function () {
		var o = { id: "mes-video-narr", mode: "readwrite" }; if (ndir.h || mdir.h) o.startIn = ndir.h || mdir.h;
		var h; try { h = await window.showDirectoryPicker(o); } catch (e) { if (e && e.name !== "AbortError" && o.startIn) { try { delete o.startIn; h = await window.showDirectoryPicker(o); } catch (e2) { return; } } else return; }
		ndir.h = h; VE.idbPut("kv", "narrdir", h).catch(function () { }); ndirText(); toast("New narrations will be saved in " + h.name + ".");
	};
	$("vd-ndiroff").onclick = function () { ndir.h = null; VE.idbDel("kv", "narrdir").catch(function () { }); ndirText(); };
	// asked inside the click (the browser only shows its permission question after a click)
	function ndirReady() { return ndir.h ? permOk(ndir.h).then(function (ok) { if (!ok) toast("No permission to save into " + ndir.h.name + ": the narration is kept in this browser only.", 7000); return ok; }) : Promise.resolve(false); }
	function stamp() { var d = new Date(), z = function (n) { return (n < 10 ? "0" : "") + n; }; return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()) + " " + z(d.getHours()) + "-" + z(d.getMinutes()) + "-" + z(d.getSeconds()); }
	async function uniqueIn(dir, name) {
		var dot = name.lastIndexOf("."), base = name.slice(0, dot), ext = name.slice(dot);
		for (var i = 1; i < 200; i++) { var nm = i === 1 ? name : base + " (" + i + ")" + ext; try { await dir.getFileHandle(nm); } catch (e) { return nm; } }
		return base + " " + Date.now() + ext;
	}
	// audio (mono Float32) -> file in the chosen format -> folder / download -> added at `at`
	function finishNarration(N, audio, sr, base, at, canWrite) {
		var fmt = NS.fmt, ext = fmt === "mp3" ? ".mp3" : fmt === "m4a" ? ".m4a" : ".wav";
		return N.encode(audio, sr, fmt, 160).then(async function (blob) {
			var name = (base + ext).replace(/[\\/:*?"<>|]+/g, ""), where = "", wrote = false;
			if (canWrite && ndir.h) {
				try { name = await uniqueIn(ndir.h, name); var fh = await ndir.h.getFileHandle(name, { create: true }), w = await fh.createWritable(); await w.write(blob); await w.close(); wrote = true; where = " Saved as " + ndir.h.name + "/" + name + "."; if (mdir.h) rescan(false); }
				catch (e) { where = " Could not write it into " + ndir.h.name + " (" + (e && e.message || e) + "): it is kept in this browser."; }
			}
			var dled = false;
			if (NS.dl2 && !wrote) { dled = true; where += " A copy was downloaded to your Downloads folder."; var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 30000); }
			var c = await addAudioFile(new File([blob], name, { type: blob.type || "audio/wav" }), at);
			if (c && !wrote && !dled) { var mm = VE.media(c.media); if (mm) { mm.only = true; VE.save && VE.save(); } where += " It is kept only in this browser: choose a Narrations folder so it is also saved on your computer.";  }
			if (c) { VE.sel = [c.id]; VE.emit("select"); }
			toast("Narration added at " + V.tc(at, VE.P.fps) + " on " + (c && (V.track(VE.P, c.track) || {}).name || "a sound track") + "." + where, 8000);
			return c;
		});
	}
	var nfmt = $("vd-nfmt"); nfmt.value = NS.fmt; nfmt.onchange = function () { NS.fmt = nfmt.value; nkeep(); };
	var ndl = $("vd-ndl"); ndl.checked = !!NS.dl2; ndl.onchange = function () { NS.dl2 = ndl.checked; nkeep(); };

	/* typed script -> speech */
	var nta = $("vd-nt"), nsel = $("vd-nv"), nsp = $("vd-nsp"), nVoicesDone = false;
	nta.value = NS.text || ""; nsp.value = NS.speed;
	function nspText() { $("vd-nspv").textContent = (+nsp.value).toFixed(2) + "×"; $("vd-nspw").hidden = NS.eng === "clone"; }
	function fillVoices() {
		return loadNarrate().then(function (N) {
			return N.listVoices().catch(function () { return []; }).then(function (mine) {
				var h = '<optgroup label="Ready-made voices">' + N.VOICES.map(function (v) { return '<option value="k:' + v[0] + '" data-search="' + esc(v[2]) + '">' + esc(v[1]) + " (" + esc(v[2]) + ")</option>"; }).join("") + "</optgroup>";
				if (mine.length) h += '<optgroup label="My voices (copied from my recordings)">' + mine.map(function (v) { return '<option value="c:' + v.id + '">' + esc(v.name) + " (my voice)</option>"; }).join("") + "</optgroup>";
				nsel.innerHTML = h; nsel.value = NS.eng === "clone" && NS.cvoice ? "c:" + NS.cvoice : "k:" + NS.voice; if (!nsel.value) nsel.value = "k:af_heart";
				$("vd-nown").innerHTML = (mine.length ? "Your own voices are in the list (the first use downloads a 1.5 GB model and needs a computer with WebGPU). " : "Want it in <b>your own voice</b>? ") + '<a href="/narration#own" target="_blank" rel="noopener">' + (mine.length ? "Add or change my voices" : "Set up my voice on MES Narration") + "</a>" + (mine.length ? "" : " (record 15 seconds once)") + ', then <button type="button" class="vd-link" id="vd-nrefresh">refresh the voice list</button>.';
				$("vd-nrefresh").onclick = function () { fillVoices().then(function () { toast("Voice list refreshed."); }); };
				if (!nVoicesDone && window.MESSelect) MESSelect.enhance(nsel, { placeholder: "Search voices…", noun: "voices" });
				nVoicesDone = true; nkeepVoice(); return N;
			});
		});
	}
	function nkeepVoice() { var v = nsel.value || "k:af_heart"; if (v[0] === "c") { NS.eng = "clone"; NS.cvoice = v.slice(2); } else { NS.eng = "kokoro"; NS.voice = v.slice(2); } NS.speed = +nsp.value; NS.text = nta.value; nspText(); nkeep(); }
	nta.oninput = nsel.onchange = nkeepVoice; nsp.oninput = nkeepVoice;
	// fill the voice list the first time the pane is shown
	new MutationObserver(function () { if (!$("vd-nr-type").closest("[data-pane]").hidden && !nVoicesDone) fillVoices().catch(function (e) { toast(e.message); }); }).observe($("vd-nr-type").closest("[data-pane]"), { attributes: true, attributeFilter: ["hidden"] });
	nspText();
	var nBusy = false, nHearEl = null;
	function nprog(f, t) { $("vd-nprog").hidden = false; $("vd-nbf").style.width = Math.round(f * 100) + "%"; $("vd-npt").textContent = t; }
	function nSpeak(N, text) {
		return N.speak(text, { engine: NS.eng, voice: NS.eng === "clone" ? NS.cvoice : NS.voice, speed: NS.speed, exaggeration: NS.exag, gap: NS.gap, paraGap: NS.pgap,
			onProgress: function (f, L, T) { nprog(f, "Downloading the voice model, one time only: " + (T ? Math.round(L / 1048576) + " of " + Math.round(T / 1048576) + " MB" : Math.round(f * 100) + "%")); },
			onPiece: function (i, n) { nprog(n ? i / n : 0, i < n ? "Speaking line " + (i + 1) + " of " + n + "…" : "Done."); } });
	}
	$("vd-nhear").onclick = function () {
		if (nHearEl) { nHearEl.pause(); nHearEl = null; this.textContent = "▶ Listen first"; return; }
		var text = nta.value.trim(), b = this; if (!text) { nta.focus(); return; } if (nBusy) return;
		nBusy = true; b.disabled = true;
		fillVoices().then(function (N) { return nSpeak(N, text).then(function (r) {
			nHearEl = new Audio(URL.createObjectURL(new Blob([N.wav(r.audio, r.sr)], { type: "audio/wav" })));
			nHearEl.onended = function () { nHearEl = null; b.textContent = "▶ Listen first"; };
			b.textContent = "■ Stop listening"; nprog(1, "Playing it (" + (r.audio.length / r.sr).toFixed(1) + " s). Add with this voice uses the same take."); return nHearEl.play();
		}); }).catch(function (e) { nprog(0, "Could not make it: " + e.message); }).then(function () { nBusy = false; b.disabled = false; });
	};
	$("vd-ngo").onclick = function () {
		var text = nta.value.trim(), b = this; if (!text) { nta.focus(); return; } if (nBusy) return;
		nkeepVoice(); var at = VE.t; nBusy = true; b.disabled = true;
		var canW = ndirReady();
		Promise.all([fillVoices(), canW]).then(function (x) {
			var N = x[0];
			return nSpeak(N, text).then(function (r) { nprog(1, "Saving and adding it…"); return finishNarration(N, r.audio, r.sr, "Narration " + stamp() + " - " + text.replace(/\s+/g, " ").slice(0, 32).trim(), at, x[1]); });
		}).then(function () { nprog(1, "Added. It is also in Media, so you can drag it again."); }, function (e) { nprog(0, "Could not make it: " + e.message); })
			.then(function () { nBusy = false; b.disabled = false; });
	};

	/* recording a voice-over with the microphone */
	var REC = { stream: null, ac: null, an: null, raf: 0, mr: null, at: 0, timer: 0, counting: 0, wasPlay: false };
	["count", "clean", "auto"].forEach(function (k) { var el = $("vd-n" + k); el.checked = !!NS[k]; el.onchange = function () { NS[k] = el.checked; nkeep(); if (k === "clean" && REC.stream && !REC.mr) openMic(); }; });
	// "While I record, the video: Plays | Plays muted | Stays still" (also switches live during a recording)
	function nvidMode() { return !NS.play ? "still" : NS.mute ? "mute" : "play"; }
	function paintNvid() { var m = nvidMode(); [].forEach.call($("vd-nvid").children, function (b) { b.setAttribute("aria-checked", b.dataset.v === m ? "true" : "false"); b.setAttribute("aria-selected", b.dataset.v === m ? "true" : "false"); }); }
	[].forEach.call($("vd-nvid").children, function (b) { b.onclick = function () {
		var v = b.dataset.v; NS.play = v !== "still"; NS.mute = v === "mute"; nkeep(); paintNvid();
		if (REC.mr) { P.muted = !!NS.mute; if (!NS.play || REC.mr.paused) { if (P.playing) P.pause(); } else if (!(P.playing && !P.rev)) P.play(1, true); P.sync && P.sync(); }
	}; });
	paintNvid();
	var nbo = $("vd-nboost");
	function boostText() { $("vd-nboostv").textContent = "+" + (+NS.boost || 0) + " dB"; }
	nbo.value = NS.boost || 0; boostText();
	nbo.oninput = function () { NS.boost = +nbo.value; boostText(); if (REC.gain) REC.gain.gain.setTargetAtTime(V.fromDb(NS.boost), REC.ac.currentTime, 0.02); };
	nbo.onchange = function () { nkeep(); };
	var nmic = $("vd-nmic"), micPick = null;
	// shared picker (main_js/mic-pick.js): names the device's default mic ("Default: MacBook Pro Microphone") and lists the others
	function listMics() {
		if (!micPick && window.MESMicPick) micPick = MESMicPick.attach($("vd-nmic"), { value: NS.mic, onChange: function (id) { NS.mic = id; nkeep(); if (REC.stream && !REC.mr) openMic(); } });
		else if (micPick) micPick.refresh();
	}
	listMics();
	function closeMic() {
		cancelAnimationFrame(REC.raf); if (REC.stream) REC.stream.getTracks().forEach(function (t) { t.stop(); }); REC.stream = null;
		if (REC.ac) REC.ac.close().catch(function () { }); REC.ac = null; REC.an = null; REC.gain = null; $("vd-nmf").style.width = "0"; $("vd-ntest").textContent = "Test my mic";
	}
	function openMic() {
		if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error("This browser can't record from a microphone here."));
		closeMic();
		var c = !!NS.clean, a = { echoCancellation: c, noiseSuppression: c, autoGainControl: c, channelCount: 1 }; if (NS.mic) a.deviceId = { exact: NS.mic };
		return navigator.mediaDevices.getUserMedia({ audio: a }).catch(function (e) {
			// the saved mic is unplugged: fall back to the device's default and say so
			if (NS.mic && e && (e.name === "OverconstrainedError" || e.name === "NotFoundError")) { NS.mic = ""; nkeep(); if (micPick) micPick.set(""); delete a.deviceId; toast("That microphone is not connected: using the device's default one."); return navigator.mediaDevices.getUserMedia({ audio: a }); }
			throw e;
		}).then(function (st) {
			REC.stream = st; listMics(); var AC = window.AudioContext || window.webkitAudioContext; REC.ac = new AC(); REC.an = REC.ac.createAnalyser(); REC.an.fftSize = 1024;
			// mic -> boost -> (meter, recorder): the meter shows what is recorded
			REC.gain = REC.ac.createGain(); REC.gain.gain.value = V.fromDb(+NS.boost || 0);
			REC.ac.createMediaStreamSource(st).connect(REC.gain); REC.gain.connect(REC.an);
			var buf = new Float32Array(REC.an.fftSize), peak = 0, clipAt = 0;
			(function meter() {
				if (!REC.an) return; REC.an.getFloatTimeDomainData(buf); var m = 0; for (var i = 0; i < buf.length; i++) { var v = Math.abs(buf[i]); if (v > m) m = v; }
				peak = Math.max(m, peak * 0.93); if (m > 0.98) clipAt = performance.now();
				var db = peak > 0 ? 20 * Math.log10(peak) : -90, w = V.clamp((db + 60) / 60, 0, 1), el = $("vd-nmf");
				el.style.width = Math.round(w * 100) + "%"; el.style.background = db > -3 ? "#ef4444" : db > -12 ? "#f59e0b" : "#22c55e";
				if (!REC.mr) $("vd-nmicst").textContent = performance.now() - clipAt < 1500 ? "Too loud: turn the microphone down or move back a little." : db < -45 ? "Very quiet: speak up, or come closer to the microphone." : "Level " + Math.round(db) + " dB: aim for the yellow on your loudest words.";
				REC.raf = requestAnimationFrame(meter);
			})();
			var tr = st.getAudioTracks()[0]; $("vd-ntest").textContent = "Stop the test";
			if (tr && tr.label && !REC.mr) $("vd-nmicst").textContent = "Listening to " + tr.label + "…";
			return st;
		}, function (e) { throw new Error(e && e.name === "NotAllowedError" ? "The browser was not allowed to use the microphone (check the 🔒 / camera icon in the address bar)." : e && e.name === "NotFoundError" ? "No microphone was found." : "The microphone could not be opened: " + (e && e.message || e)); });
	}
	$("vd-ntest").onclick = function () { if (REC.mr || REC.counting) return; if (REC.stream) { closeMic(); $("vd-nmicst").textContent = "Mic test stopped."; return; } openMic().catch(function (e) { $("vd-nmicst").textContent = e.message; }); };
	function recTime() { if (!REC.mr) return; var s = REC.mr.secs(); $("vd-nrt").textContent = (REC.mr.paused ? "❚❚ " : "● ") + Math.floor(s / 60) + ":" + ("0" + Math.floor(s % 60)).slice(-2) + (REC.mr.paused ? " paused" : " recording"); }
	// the timeline goes along with the voice: it stands still in a pause and jumps to where the running section belongs after a redo or a delete
	function recSync() {
		var c = REC.mr; if (!c || c.over || !NS.play) return; var T = c.take, at = REC.at + (T.before(T.at) + T.secs[T.at].n) / T.rate, end = V.duration(VE.P) - 0.05;
		if (c.paused && P.playing) P.pause(); if (Math.abs(VE.t - Math.min(at, end)) > 0.12) { P.seek(at); VE.tl && VE.tl.reveal && VE.tl.reveal(at); }
		if (!c.paused && at < end && !(P.playing && !P.rev)) P.play(1, true);
	}
	function recKey(e) { if (e.key === "Backspace" && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || "")) { e.preventDefault(); e.stopPropagation(); if (REC.mr && REC.mr.take.secs.length > 1) REC.mr.redo(); else recRedo(); return; } if (e.key === "Escape" || e.key === " " || ((e.key === "r" || e.key === "R") && !e.ctrlKey && !e.metaKey && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || ""))) { e.preventDefault(); e.stopPropagation(); stopRec(); } }
	function startRec() {
		var canW = ndirReady(), b = $("vd-nrec");
		Promise.all([REC.stream ? Promise.resolve(REC.stream) : openMic(), canW]).then(function (x) {
			REC.canWrite = x[1];
			var go = function () {
				REC.counting = 0;
				// in sections (rec-sections/sections.js): pause, new section, one section again or deleted
				window.MESSections.mic(REC.gain, { ctx: REC.ac }).then(function (c) {
					REC.mr = c; REC.at = VE.t; P.muted = !!NS.mute;
					if (NS.play && !(P.playing && !P.rev)) P.play(1, true);
					c.on(function (w) { if (w !== "stop" && w !== "cancel") { recTime(); recSync(); } });
					window.MESSections.bar($("vd-nsec"), c, { fail: function (e) { toast(e.message, 6000); } });
					var pane = $("vd-nsec").closest(".vd-pane"); if (pane) { var low = $("vd-nsec").getBoundingClientRect().bottom - pane.getBoundingClientRect().bottom + 48; if (low > 0) pane.scrollTop += low; }   // the buttons stay in view on a low window
					REC.timer = setInterval(recTime, 250); recTime();
					$("vd-nredo").hidden = false; b.textContent = "■ Stop"; b.classList.add("is-on"); $("vd-trrec").classList.add("is-on"); $("vd-trrec").setAttribute("aria-label", "Stop recording"); document.addEventListener("keydown", recKey, true);
				}, function (e) { $("vd-nmicst").textContent = "This browser can't record here: " + e.message; b.textContent = "● Record my voice"; });
			};
			if (NS.count) {
				var n = 3; REC.counting = 1; $("vd-nredo").hidden = false; b.textContent = "■ Cancel"; $("vd-nrt").textContent = "Starting in 3…";
				REC.cd = setInterval(function () { if (!REC.counting) { clearInterval(REC.cd); return; } n--; if (n > 0) $("vd-nrt").textContent = "Starting in " + n + "…"; else { clearInterval(REC.cd); go(); } }, 1000);
			} else go();
		}).catch(function (e) { $("vd-nmicst").textContent = e.message; toast(e.message, 7000); });
	}
	var recTail = 0;
	function stopRec() {
		if (REC.counting) { REC.counting = 0; clearInterval(REC.cd); $("vd-nrt").textContent = ""; $("vd-nrec").textContent = "● Record my voice"; $("vd-nredo").hidden = !REC.last; return; }
		if (!REC.mr || recTail) return;
		if (REC.redo) { REC.mr.cancel(); recDone(null); return; }
		recTail = 1; REC.mr.stop().then(function (r) { recTail = 0; recDone(r); }, function (e) { recTail = 0; recDone(null, e); });   // stop() waits a moment: the last word is still on its way from the microphone (0.1 to 0.2 s)
	}
	function recDone(r, err) {
		var at = REC.at, dur = r ? r.pcm.length / r.rate : 0; REC.mr = null; clearInterval(REC.timer); document.removeEventListener("keydown", recKey, true);
		if (P.playing) P.pause(); P.muted = false; P.sync && P.sync();
		var b = $("vd-nrec"); b.textContent = "● Record my voice"; b.classList.remove("is-on"); $("vd-trrec").classList.remove("is-on"); $("vd-trrec").setAttribute("aria-label", "Record narration"); b.disabled = true; $("vd-nrt").textContent = "Saving " + dur.toFixed(1) + " s…";
		if (REC.redo) {   // Start over: throw this take away, go back to where it began and record again
			REC.redo = false; b.disabled = false; $("vd-nrt").textContent = "Take thrown away. Starting again…";
			P.seek(at); VE.tl && VE.tl.reveal && VE.tl.reveal(at); setTimeout(startRec, 150); return;
		}
		(err || dur < 0.05 ? Promise.reject(err || new Error("nothing was recorded.")) : loadNarrate()).then(function (N) {
			var m = r.pcm, n = m.length;
			if (NS.auto) { var L = V.lufs([m], r.rate), pk = 0; for (var j = 0; j < n; j++) { var a = m[j] < 0 ? -m[j] : m[j]; if (a > pk) pk = a; } var g = V.normalizeGain(L, pk, -16, -1); if (g !== 1) for (var k = 0; k < n; k++) m[k] *= g; }
			return finishNarration(N, m, r.rate, "Voice recording " + stamp(), at, REC.canWrite).then(function (c) {
				REC.last = c ? { id: c.id, at: at } : null; var md = c && VE.media(c.media);
				if (md) {   // its sections and pauses, like those of a MES recording: flags on the clip, the Sections list, Split at the sections
					md.sc = V.cleanSections(r.secs.slice(1).map(function (x) { return { t: x.from / r.rate, n: "" }; })); md.pz = V.cleanPauses(r.pz.map(function (x) { return x / r.rate; })); md.scOv = false;
					VE.syncSections(); VE.emit("binItem", md); VE.emit("recmarks", md); VE.save && VE.save(); try { VE.tl.render(); } catch (e) { /* not ready */ }
				}
				return r.secs.length;
			});
		}).then(function (n) { $("vd-nrt").textContent = "Added (" + dur.toFixed(1) + " s" + (n > 1 ? ", " + n + " sections" : "") + "). Record again to add another take, or Start over to replace it."; }, function (e) { $("vd-nrt").textContent = "Could not add it: " + e.message; })
			.then(function () { b.disabled = false; $("vd-nredo").hidden = !REC.last; });
	}
	function recToggle() { if (REC.mr || REC.counting) stopRec(); else startRec(); }
	// Start over: while recording = throw the take away and restart at the same spot; after a take = remove the clip just added and record it again
	function recRedo() {
		if (REC.counting) { stopRec(); startRec(); return; }
		if (REC.mr) { REC.redo = true; stopRec(); return; }
		var L = REC.last; if (!L) return; REC.last = null;
		var c = V.clip(VE.P, L.id), tr = c && V.track(VE.P, c.track);
		if (c && !(tr && tr.lock)) { V.removeClips(VE.P, V.withLinks(VE.P, [c.id]), false); VE.sel = []; VE.commit("Remove take"); }
		if (P.playing) P.pause(); P.seek(L.at); VE.tl && VE.tl.reveal && VE.tl.reveal(L.at); startRec();
	}
	$("vd-nredo").onclick = recRedo;
	$("vd-nrec").onclick = recToggle;
	// the red ● next to Play: opens the Narration panel (meter + status) and starts recording right away (it is the click the browser needs)
	$("vd-trrec").onclick = function () { if (!(REC.mr || REC.counting) && (UI.cat !== "narr" || UI.noLeft)) { UI.cat = "narr"; UI.noLeft = false; relayout(); } recToggle(); };
	VE.recToggle = function () { $("vd-trrec").click(); };
	setNMode(NS.mode);
	setTimeout(function () { if (!$("vd-nr-type").closest("[data-pane]").hidden && !nVoicesDone) fillVoices().catch(function () { }); }, 300);

	/* ---------- start ---------- */
	VE.hist.push(JSON.stringify(VE.P));
	/* where you were: playhead, timeline zoom and scroll, kept in localStorage so a reload comes back to the same spot */
	var POSKEY = "mes-video-editor:pos", posTimer = 0, posReady = false;
	function savePos() {
		if (!posReady) return;
		var sc = $("vd-tlscroll");
		try { localStorage.setItem(POSKEY, JSON.stringify({ t: VE.t, pps: VE.pps, sl: sc ? sc.scrollLeft : 0, st: sc ? sc.scrollTop : 0 })); } catch (e) { /* ignore */ }
	}
	function savePosSoon() { clearTimeout(posTimer); posTimer = setTimeout(savePos, 400); }
	VE.on("time", savePosSoon); VE.on("zoom", savePosSoon);
	if ($("vd-tlscroll")) $("vd-tlscroll").addEventListener("scroll", savePosSoon, { passive: true });
	window.addEventListener("pagehide", savePos);
	document.addEventListener("visibilitychange", function () { if (document.hidden) savePos(); });
	function restorePos() {
		var p = null; try { p = JSON.parse(localStorage.getItem(POSKEY) || "null"); } catch (e) { /* ignore */ }
		var d = V.duration(VE.P);
		if (!p || !d || !(p.t >= 0)) { if (d) VE.tl.fit(); return; }
		if (p.pps > 0) VE.tl.zoom(p.pps); else VE.tl.fit();
		var sc = $("vd-tlscroll");
		if (sc) { sc.scrollLeft = p.sl || 0; sc.scrollTop = p.st || 0; }
		VE.preview.seek(Math.min(p.t, d));
		VE.tl.render(); timeText();
	}
	VE.restore().then(function (had) {
		renderBin(); renderInsp(); updateButtons(); VE.tl.render(); VE.preview.fit(); timeText();
		if (had) { toast("Your last project is back."); setTimeout(function () { restorePos(); posReady = true; }, 400); }
		else posReady = true;
		receiveHandoff();
	});
	// sound handed over by another MES page (MES Narration's "Add to the Video Editor"): added at the playhead
	function receiveHandoff() {
		var nr = /[?&]notesrec=([^&#]+)/.exec(location.search); if (nr) return receiveNotes(nr[1].split(",").map(decodeURIComponent));
		var sh = /[?&]shader=([^&#]+)/.exec(location.search);   // "Use in Video Editor" on mes.fm/shaders
		if (sh) {
			try { var u2 = new URL(location.href); u2.searchParams.delete("shader"); history.replaceState(history.state, "", u2.pathname + (u2.search || "") + u2.hash); } catch (e) { /* ignore */ }
			var lk = null; try { lk = window.MESShaders && MESShaders.decode(decodeURIComponent(sh[1])); } catch (e) { lk = null; }
			if (!lk) { toast("That background could not be read."); return; }
			setTimeout(function () { VE.sel = []; if (VE.addBackground(lk)) { UI.cat = "titles"; relayout(); toast("Your background is on the timeline. Now add a title on top, or change its colours in the properties.", 7000); } }, 600);
			return;
		}
		var m = /[?&]handoff=([\w-]+)/.exec(location.search); if (!m) return;
		try { var u = new URL(location.href); u.searchParams.delete("handoff"); history.replaceState(history.state, "", u.pathname + (u.search || "") + u.hash); } catch (e) { /* ignore */ }
		var got = null;
		handoffDb().then(function (db) { return new Promise(function (res, rej) { var t = db.transaction("h", "readwrite"), st = t.objectStore("h"), g = st.get(m[1]); g.onsuccess = function () { got = g.result || null; if (got) st.delete(m[1]); }; t.oncomplete = function () { db.close(); res(); }; t.onerror = function () { rej(t.error); }; }); })
			.then(function () {
				if (!got || !got.files || !got.files.length) return;
				var chain = Promise.resolve();
				var media = [];   // videos and pictures (MES Screen Recorder) are imported and put at the end of the timeline; sound goes in at the playhead
				got.files.forEach(function (f) { if (!f.blob) return; var file = new File([f.blob], f.name || "narration.wav", { type: f.type || f.blob.type || "audio/wav" }); if (/^(video|image)\//.test(file.type)) media.push(file); else chain = chain.then(function () { return addAudioFile(file, VE.t); }); });
				if (media.length) chain = chain.then(function () { return importFiles(media); }).then(function (out) { var ok = (out || []).filter(function (m) { return m && m.state === "ready"; }); if (ok.length && VE.tl && VE.tl.appendAll) { VE.tl.appendAll(ok); setTimeout(function () { VE.tl.fit(); }, 300); } });
				return chain.then(function () { toast("Added " + got.files.length + " handed-over file" + (got.files.length === 1 ? "" : "s") + "."); });
			}).catch(function (e) { toast("Could not take the handed-over file: " + (e && e.message || e)); });
	}
	/* recordings of mes.fm/notes by id, read straight from its storage (recs.js) one at a time, so many long ones never sit in memory or get an extra copy */
	async function receiveNotes(ids) {
		try { var u = new URL(location.href); u.searchParams.delete("notesrec"); history.replaceState(history.state, "", u.pathname + (u.search || "") + u.hash); } catch (e) { /* ignore */ }
		var RL = window.MESNotesRecs, done = [], bad = [];
		try {
			var all = await RL.list(), list = ids.map(function (id) { return all.filter(function (r) { return r.id === id; })[0]; }).filter(Boolean), tot = RL.pure.total(list), est = await RL.estimate();
			if (!list.length) { toast("Those recordings are no longer in this browser."); return; }
			if (est && est.quota - est.usage < tot.size * 1.05 && !window.confirm("These recordings are " + RL.pure.bytes(tot.size) + " and this browser has about " + RL.pure.bytes(Math.max(0, est.quota - est.usage)) + " of room left. The editor keeps its own copy, so the last ones may be missing after a refresh. Go on?")) return;
			for (var i = 0; i < list.length; i++) {
				var r = list[i]; toast("Adding recording " + (i + 1) + " of " + list.length + ": " + r.name + "…", 600000);
				try {
					var b = await RL.blob(r); await RL.saveInfo(b.size, r, "notes");
					var had = VE.bin.map(function (m) { return m.name; }), nm = RL.pure.freeName(RL.pure.fileName(r), had);
					var out = await importFiles([new File([b], nm, { type: r.type || b.type })]), m = out && out[0];
					if (!m || m.state !== "ready") { bad.push(r.name); continue; }
					if (r.sc || r.pz) { var f = RL.pure.info(r) || { pz: [], sc: [], s1: "" }; m.sc = V.cleanSections(f.sc.map(function (x) { return { t: x.t / 1000, n: x.n }; })); m.pz = V.cleanPauses(f.pz.map(function (x) { return x / 1000; })); m.s1 = f.s1; }
					VE.tl.appendAll([m]); done.push(m);
				} catch (e) { bad.push(r.name); }
			}
		} catch (e) { toast("Could not open the recordings: " + (e && e.message || e)); return; }
		if (done.length) { paintMarksBar(); setTimeout(function () { VE.tl.fit(); }, 300); }
		var ns = done.reduce(function (a, m) { return a + (m.sc ? m.sc.length + 1 : 0); }, 0);
		toast((done.length ? "Added " + done.length + " recording" + (done.length === 1 ? "" : "s") + " in order." + (ns ? " " + ns + " sections: see ⚑ Sections above the timeline." : "") : "") + (bad.length ? " Could not add: " + bad.join(", ") + "." : ""), 9000);
	}
	/* ---------- search (Ctrl+K), like the Photo Editor's: menu commands, panels, cards (titles, shapes, effects, animations),
	   files in Media, clips on the timeline and the words of titles / captions. Picking one runs it (a clip: select it, go to it) ---------- */
	(function () {
		var inp = $("vd-search"), box = $("vd-sres"), items = [], sel = 0, toks = [];
		var CATN = { titles: "Title", timers: "Timer", shapes: "Shape", bg: "Background", fx: "Effect", trans: "Transition", afx: "Audio effect", vfx: "Visual effect", anim: "Animation" };
		function openCat(c) { UI.cat = c; UI.noLeft = false; relayout(); }
		function goClip(c) { VE.sel = [c.id]; VE.emit("select"); if (P.playing) P.pause(); P.seek(c.start); VE.tl.reveal(c.start); }
		function build() {
			var list = [];
			fm.querySelectorAll("[data-act]").forEach(function (b) { var t = b.cloneNode(true), k = t.querySelector("kbd"); if (k) k.remove(); var l = t.textContent.trim().replace(/…$/, ""); list.push({ k: "File", l: l, sub: k ? k.textContent : "", hay: l, run: function () { b.click(); } }); });
			editItems().forEach(function (q) { if (q === "-" || q[3]) return; list.push({ k: "Edit", l: q[1].replace(/…$/, ""), sub: q[2] || "", hay: q[1], run: function () { renderEdit(); var b = em.querySelector('[data-ea="' + q[0] + '"]'); if (b) b.click(); } }); });
			app.querySelectorAll("#vd-rail [data-cat]").forEach(function (b) { var c = b.getAttribute("data-cat"), sp = b.querySelector("span"), l = (sp || b).textContent.trim(); list.push({ k: "Panel", l: l, sub: "", hay: l + " panel library", run: function () { openCat(c); } }); });
			Object.keys(CATN).forEach(function (cat) { (CARDS[cat] || []).forEach(function (c) { list.push({ k: CATN[cat], l: c.name, sub: c.desc || "", hay: c.name + " " + (c.desc || "") + " " + (c.tags || "") + " " + CATN[cat], run: function () { openCat(cat); applyCard(cat + ":" + c.id); } }); }); });
			[["music", "Free music", "songs background"], ["sound_effect", "Free sound effects", "sounds whoosh"], ["image", "Free pictures", "photos images"], ["footage", "Free old footage", "archive films stock video public domain 1950s prelinger government nasa newsreel vintage"]].forEach(function (q) { list.push({ k: "Panel", l: q[1], sub: "", hay: q[1] + " " + q[2], run: function () { VE.freeMedia(q[0]); } }); });
			[["vd-win", "Fill window", "W"], ["vd-help", "Keyboard shortcuts", ""], ["vd-wavemode", "Waveform scale (dB / linear)", ""], ["vd-addv", "Add a layer", ""], ["vd-snapchk", "Snap on / off", ""], ["vd-zfit", "Show the whole timeline", ""], ["vd-in", "Mark in", "I"], ["vd-out", "Mark out", "O"]].forEach(function (q) { var b = $(q[0]); if (b) list.push({ k: "View", l: q[1], sub: q[2], hay: q[1] + " " + (b.title || ""), run: function () { b.click(); } }); });
			Object.keys(V.VLOOKS).forEach(function (k) { list.push({ k: "View", l: "Video clips: " + V.VLOOKS[k].toLowerCase(), sub: "", hay: "waveform sound pictures thumbnails timeline look " + V.VLOOKS[k], run: function () { var s = $("vd-vlook"); s.value = k; s.onchange(); } }); });
			VE.bin.forEach(function (m) { if (m.state !== "ready") return; list.push({ k: m.kind === "audio" ? "Sound file" : m.kind === "image" ? "Picture" : "Video file", l: m.name, sub: "add at playhead", hay: m.name + " " + (m.origName || "") + " media file", run: function () { var c = VE.tl.placeMedia(m, null, null, VE.t); if (c) { VE.sel = [c.id]; VE.emit("select"); } } }); });
			VE.P.clips.forEach(function (c) {
				var m = VE.media(c.media), txt = c.text ? String(c.text.s || "") : "", kind = c.type === "text" ? (c.text && c.text.cap ? "Caption" : "Title") : V.isGroup(c) ? "Group" : V.isBg(c) ? V.shapeName(c) + " (background)" : c.type === "shape" ? "Shape clip" : c.type === "audio" ? "Sound clip" : c.type === "image" ? "Picture clip" : "Video clip";
				var l = txt ? txt.replace(/\s+/g, " ") : V.isGroup(c) ? (c.name || "Group") : m ? m.name : kind;
				list.push({ k: kind, l: l, sub: V.short(c.start), hay: l + " " + kind + " clip " + (c.name || ""), clip: 1, run: function () { goClip(c); } });
			});
			var seen = {};   // "Add a title" is in File and Edit: list it once
			return list.filter(function (x) { if (x.k !== "File" && x.k !== "Edit") return true; var key = x.l.toLowerCase().replace(/…$/, ""); if (seen[key]) return false; seen[key] = 1; return true; });
		}
		function norm(x) { return String(x).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }
		function run() {
			var q = norm(inp.value.trim()); if (!q) { box.hidden = true; return; } toks = q.split(/\s+/);
			items = build().map(function (x) {
				var l = norm(x.l), h = norm(x.hay + " " + x.l), inT = toks.every(function (t) { return l.indexOf(t) >= 0; }), inH = inT || toks.every(function (t) { return h.indexOf(t) >= 0; });
				return inH ? { x: x, s: (inT ? (l.indexOf(toks[0]) === 0 ? 4 : 3) : 1) - (x.clip ? 0.5 : 0) } : null;
			}).filter(Boolean).sort(function (a, b) { return b.s - a.s; }).slice(0, 18).map(function (o) { return o.x; });
			sel = 0; draw();
		}
		function hi(text) {
			var t = String(text), n = norm(t), marks = [];
			toks.forEach(function (k) { if (!k) return; var i = n.indexOf(k); if (i >= 0) marks.push([i, i + k.length]); });
			if (!marks.length || n.length !== t.length) return esc(t);
			marks.sort(function (a, b) { return a[0] - b[0]; }); var out = "", p = 0;
			marks.forEach(function (m) { if (m[0] < p) return; out += esc(t.slice(p, m[0])) + "<mark>" + esc(t.slice(m[0], m[1])) + "</mark>"; p = m[1]; });
			return out + esc(t.slice(p));
		}
		function draw() {
			box.hidden = false;
			box.innerHTML = items.length ? items.map(function (x, i) { return '<button type="button" class="vd-sres-i" role="option" data-si="' + i + '" aria-selected="' + (i === sel) + '"><span class="vd-sres-k">' + esc(x.k) + '</span><span class="vd-sres-l">' + hi(x.l) + "</span>" + (x.sub ? "<kbd>" + esc(x.sub) + "</kbd>" : "") + "</button>"; }).join("")
				: '<div class="vd-sres-none">Nothing matches. Try “noise”, “fade”, “title”, “export”, a file name or words from a caption.</div>';
			var cur = box.querySelector('[aria-selected="true"]'); if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: "nearest" });
		}
		function pick(i) { var x = items[i]; if (!x) return; box.hidden = true; inp.value = ""; inp.blur(); x.run(); }
		box.addEventListener("mousedown", function (e) { var b = e.target.closest("[data-si]"); if (!b) return; e.preventDefault(); pick(+b.getAttribute("data-si")); });
		inp.addEventListener("input", run); inp.addEventListener("focus", run);
		inp.addEventListener("keydown", function (e) {
			e.stopPropagation();
			if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); draw(); }
			else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); }
			else if (e.key === "Enter") { e.preventDefault(); pick(sel); }
			else if (e.key === "Escape") { e.preventDefault(); inp.value = ""; box.hidden = true; inp.blur(); }
		});
		document.addEventListener("click", function (e) { if (!e.target.closest || !e.target.closest("#vd-searchw")) box.hidden = true; });
		document.addEventListener("keydown", function (e) { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === "k" || e.key === "K") && app.getClientRects().length) { e.preventDefault(); e.stopPropagation(); inp.focus(); inp.select(); } }, true);
		VE.search = { build: build, open: function (q) { inp.value = q || ""; inp.focus(); run(); } };
	})();
	// what the apps need of this page's own functions
	VE.app = {
		proj: proj, ui: UI, toast: toast, saveProject: saveProject, askOpenProject: askOpenProject, openProject: openProject, importFiles: importFiles, openExport: openExport, exporting: function () { return exporting; }, cancelExport: function () { if (exporting) exporting.cancel = true; },
		dirty: function () { return !!proj.h && proj.savedRev !== rev; }, link: linkProject, projText: function () { return JSON.stringify(projData()); }, openText: openProjectText, setWin: setWin, relayout: relayout, menu: function (a) { var b = fm.querySelector('[data-act="' + a + '"]'); if (b) b.click(); }, edit: function (a) { renderEdit(); var b = em.querySelector('[data-ea="' + a + '"]'); if (b) b.click(); }, closeDialog: closeDialog, dialog: dialog
	};
	window.MESVideoEditor = VE;   // for testing from the console
})();
