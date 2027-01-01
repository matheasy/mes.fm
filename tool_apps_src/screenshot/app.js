/* MES Screenshot: capture a screen / window / tab (getDisplayMedia, one frame), or paste / open a picture, then crop and mark it up (pen, highlighter,
 * arrows, lines, boxes, circles, text, numbered steps, blur, pixelate) and copy / download / hand it to /photo or /draw. Marks are kept as a list over the
 * untouched picture (undo, move, delete) and drawn into a cached full-size canvas; the output is that canvas cut to the crop. Nothing is uploaded:
 * screenshots are kept in IndexedDB "mes-screenshot" (if ticked). Pure maths in lib.js (MESShot). */
(function () {
	"use strict";
	var M = window.MESShot, I = window.MESImg, Z = window.MESSize, $ = function (id) { return document.getElementById(id); };
	if (!M || !$("ss")) return;
	var KEY = "mes-screenshot:v1";
	var S = { delay: "0", cursor: false, keep: false, snd: true, store: true, tool: "arrow", color: "#e11d48", size: "m", sz: null, fill: false, tbg: false, blur: "m", fmt: "image/png", ratio: "free", saveTo: "ask", tabs: [], cur: "" };
	try { var sv = JSON.parse(localStorage.getItem(KEY) || "{}"); for (var k in sv) if (k in S) S[k] = sv[k]; } catch (e) {}
	S.sz = M.sizesFrom(S.sz, S.size, S.blur); /* each kind of tool has its own size: "s", "m"... (grows with the picture) or a number of px */
	function saveS() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
	var shots = [], cur = null, live = null, cdTimer = null, cdCancel = null;
	function toast(t, ms) { var el = document.querySelector(".ss-toast"); if (!el) { el = document.createElement("div"); el.className = "ss-toast"; el.setAttribute("role", "status"); document.body.appendChild(el); } el.innerHTML = ""; if (typeof t === "string") el.textContent = t; else el.appendChild(t); el.classList.add("is-on"); clearTimeout(el._t); el._t = setTimeout(function () { el.classList.remove("is-on"); }, ms || 3200); }
	function mkCanvas(w, h) { var c = document.createElement("canvas"); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; }
	function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

	/* ---------- capture ---------- */
	var D = window.MESDesktop || null; /* the MES Screenshot desktop app (Mac / Windows): native capture, save folder, pins */
	var canCap = !!D || !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
	if (!canCap) { $("ss-nocap").hidden = false; Array.prototype.forEach.call(document.querySelectorAll(".ss-bigb"), function (b) { b.disabled = true; }); }
	function segInit(id, list, val, fn) { var el = $(id); el.innerHTML = list.map(function (d) { return '<button type="button" data-v="' + d[0] + '" aria-pressed="' + (d[0] === val) + '">' + d[1] + "</button>"; }).join(""); el.onclick = function (e) { var b = e.target.closest("button[data-v]"); if (!b) return; Array.prototype.forEach.call(el.children, function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); }); fn(b.getAttribute("data-v")); }; }
	function delayNote() { if (D) { $("ss-delaynote").textContent = S.delay === "0" ? "Tip: the shortcuts work in every app, even when this window is closed. Look for MES Screenshot in the menu bar / tray." : "After you press a button you have " + S.delay + " seconds to open a menu or switch windows."; return; } $("ss-delaynote").textContent = S.delay === "0" ? "Your browser asks which screen, window or tab to share; the picture is taken from it right away." : S.delay === "leave" ? "After you pick what to share, switch to that window: the picture is taken the moment you leave this page, so this page is not in it." : "After you pick what to share, you have " + S.delay + " seconds to open a menu or switch windows before the picture is taken."; }
	if (D && S.delay === "leave") S.delay = "0";
	segInit("ss-delay", D ? M.DELAYS.filter(function (d) { return d[0] !== "leave"; }) : M.DELAYS, S.delay, function (v) { S.delay = v; saveS(); delayNote(); });
	delayNote();
	[["ss-cursor", "cursor"], ["ss-keep", "keep"], ["ss-snd", "snd"]].forEach(function (p) { $(p[0]).checked = !!S[p[1]]; $(p[0]).onchange = function () { S[p[1]] = this.checked; saveS(); }; });
	if (D && D.setHide) { $("ss-hidew").hidden = false; D.info().then(function (i) { $("ss-hide").checked = i.hideSelf !== false; }); $("ss-hide").onchange = function () { D.setHide(this.checked); }; if (D.onHide) D.onHide(function (v) { $("ss-hide").checked = v; }); }
	Array.prototype.forEach.call(document.querySelectorAll(".ss-bigb"), function (b) { b.onclick = function () { capture(b.getAttribute("data-surf")); }; });
	function capture(surf) {
		if (!canCap) return;
		if (D) { D.capture(surf === "monitor" ? "screen" : surf === "window" ? "window" : "area", S.delay === "leave" ? 0 : +S.delay || 0); return; }
		if (live) stopLive();
		var cc = null; try { if (window.CaptureController) cc = new CaptureController(); } catch (e) {}
		var o = { video: { displaySurface: surf, cursor: S.cursor ? "always" : "never", frameRate: { ideal: 30 } }, audio: false, selfBrowserSurface: "exclude", surfaceSwitching: "exclude", monitorTypeSurfaces: "include" };
		if (cc) o.controller = cc;
		navigator.mediaDevices.getDisplayMedia(o).then(function (st) {
			var vt = st.getVideoTracks()[0], set = vt && vt.getSettings ? vt.getSettings() : {};
			/* must run in the same task: stay on this page for "Now", jump to the shared window when there is a wait */
			if (cc && cc.setFocusBehavior && set.displaySurface && set.displaySurface !== "monitor") { try { cc.setFocusBehavior(S.delay === "0" ? "no-focus-change" : "focus-captured-surface"); } catch (e) {} }
			if (vt && "contentHint" in vt) vt.contentHint = "detail";
			var kind = set.displaySurface === "browser" ? "Tab" : set.displaySurface === "window" ? "Window" : "Screen";
			live = { st: st, vt: vt, kind: kind, label: vt && vt.label && /\s/.test(vt.label) && vt.label.length < 120 && !/^(screen|window|web-contents-media-stream):/.test(vt.label) ? vt.label : "" };
			vt.addEventListener("ended", function () { stopLive(); });
			startFeed(live);
			shootAfterDelay();
		}).catch(function (e) { if (e && e.name !== "NotAllowedError" && e.name !== "AbortError") toast("Could not share the screen: " + (e.message || e.name)); });
	}
	/* keep the newest frame of the shared surface (MediaStreamTrackProcessor keeps working in a hidden tab; a <video> elsewhere) */
	function startFeed(L) {
		if (window.MediaStreamTrackProcessor) {
			try {
				var tp = new MediaStreamTrackProcessor({ track: L.vt }); L.reader = tp.readable.getReader();
				(function pump() { L.reader.read().then(function (r) { if (r.done) return; if (L.frame) try { L.frame.close(); } catch (e) {} if (L.dead) { r.value.close(); return; } L.frame = r.value; pump(); }).catch(function () {}); })();
				return;
			} catch (e) { L.reader = null; }
		}
		var v = document.createElement("video"); v.muted = true; v.playsInline = true; v.srcObject = L.st; v.className = "ss-hidvid"; document.body.appendChild(v); var p = v.play(); if (p && p.catch) p.catch(function () {}); L.video = v;
	}
	function grab(L) {
		return new Promise(function (res, rej) {
			var t0 = Date.now();
			(function wait() {
				if (L.dead) { rej(new Error("stopped")); return; }
				var f = L.frame, v = L.video, w = 0, h = 0;
				if (f) { w = f.displayWidth; h = f.displayHeight; } else if (v && v.readyState >= 2) { w = v.videoWidth; h = v.videoHeight; }
				if (!w || !h) { if (Date.now() - t0 > 4000) { rej(new Error("no picture came from the shared screen")); return; } setTimeout(wait, 60); return; }
				var g = M.grabSize(w, h, 8192), c = mkCanvas(g.w, g.h); c.getContext("2d").drawImage(f || v, 0, 0, g.w, g.h); res(c);
			})();
		});
	}
	function stopLive() {
		var L = live; live = null; if (!L) return; L.dead = true;
		try { if (L.reader) L.reader.cancel(); } catch (e) {}
		try { if (L.frame) L.frame.close(); } catch (e) {}
		if (L.video) { L.video.srcObject = null; L.video.remove(); }
		L.st.getTracks().forEach(function (t) { t.stop(); });
		$("ss-live").hidden = true; cdStop();
	}
	function showLive() { if (!live) return; $("ss-live").hidden = false; $("ss-livel").textContent = "Sharing " + (live.kind === "Tab" ? "a tab" : live.kind === "Window" ? "a window" : "your screen") + (live.label ? ": " + live.label : ""); }
	$("ss-again").onclick = function () { shootAfterDelay(); };
	$("ss-stop").onclick = stopLive;
	function cdStop() { clearTimeout(cdTimer); cdTimer = null; if (cdCancel) cdCancel(); cdCancel = null; $("ss-cd").hidden = true; titleRestore(); }
	$("ss-cdx").onclick = function () { cdStop(); if (!S.keep) stopLive(); else showLive(); };
	var oldTitle = document.title, titleHold = false;
	function titleRestore() { if (!titleHold) document.title = oldTitle; }
	document.addEventListener("visibilitychange", function () { if (!document.hidden && titleHold) { titleHold = false; document.title = oldTitle; } });
	function shootAfterDelay() {
		if (!live) return;
		var L = live;
		if (S.delay === "0") { setTimeout(function () { shoot(L); }, 250); return; }
		$("ss-cd").hidden = false;
		if (S.delay === "leave") {
			$("ss-cdn").textContent = "👋"; $("ss-cdt").textContent = "Switch to the window you want: the picture is taken when you leave this page.";
			var done = false, go = function () { if (done) return; done = true; cleanup(); cdTimer = setTimeout(function () { $("ss-cd").hidden = true; shoot(L); }, 650); };
			var cleanup = function () { document.removeEventListener("visibilitychange", onVis); window.removeEventListener("blur", go); };
			var onVis = function () { if (document.hidden) go(); };
			document.addEventListener("visibilitychange", onVis); window.addEventListener("blur", go);
			cdCancel = function () { done = true; cleanup(); };
			if (document.hidden || !document.hasFocus()) setTimeout(go, 300);
			return;
		}
		var n = +S.delay;
		(function tick() {
			if (n <= 0) { $("ss-cd").hidden = true; titleRestore(); shoot(L); return; }
			$("ss-cdn").textContent = n; $("ss-cdt").textContent = "Picture in " + n + " s"; document.title = "📸 " + n + "… " + oldTitle; if (S.snd) beep(880, 0.06);
			n--; cdTimer = setTimeout(tick, 1000);
		})();
	}
	function shoot(L) {
		grab(L).then(function (c) {
			if (S.snd) shutter();
			if (document.hidden) { titleHold = true; document.title = "✓ Screenshot taken · " + oldTitle; }
			addShot(c, null, true);
		}, function (e) { toast("No picture: " + (e.message || e)); }).then(function () { if (!S.keep) stopLive(); else showLive(); });
	}
	var ac = null; function actx() { try { if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); } catch (e) { ac = null; } return ac; }
	function beep(f, d) { var a = actx(); if (!a) return; var o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.12, a.currentTime); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + d); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + d + 0.02); }
	function shutter() { var a = actx(); if (!a) return; var len = Math.floor(a.sampleRate * 0.09), b = a.createBuffer(1, len, a.sampleRate), d = b.getChannelData(0); for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); [0, 0.11].forEach(function (t) { var s = a.createBufferSource(), g = a.createGain(), f = a.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 2600; s.buffer = b; g.gain.value = 0.5; s.connect(f).connect(g).connect(a.destination); s.start(a.currentTime + t); }); }

	/* ---------- pictures in ---------- */
	function fromBlob(blob, name) { return (window.createImageBitmap ? createImageBitmap(blob) : new Promise(function (res, rej) { var u = URL.createObjectURL(blob), im = new Image(); im.onload = function () { res(im); }; im.onerror = rej; im.src = u; })).then(function (bm) { var w = bm.width || bm.naturalWidth, h = bm.height || bm.naturalHeight, c = mkCanvas(w, h); c.getContext("2d").drawImage(bm, 0, 0); if (bm.close) bm.close(); return c; }); }
	function addFiles(files) { var list = Array.prototype.filter.call(files || [], function (f) { return f && (M.isImageType(f.type) || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name || "")); }); if (!list.length) return false; list.reduce(function (p, f) { return p.then(function () { return fromBlob(f).then(function (c) { addShot(c, f.name ? f.name.replace(/\.[^.]+$/, "") : null, true); }, function () { toast("Could not open " + (f.name || "that picture")); }); }); }, Promise.resolve()); return true; }
	$("ss-open").onclick = function () { $("ss-file").click(); };
	$("ss-file").onchange = function () { addFiles(this.files); this.value = ""; };
	document.addEventListener("paste", function (e) {
		var t = e.target, typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
		var files = []; var cd = e.clipboardData; if (cd) { Array.prototype.forEach.call(cd.items || [], function (it) { if (it.kind === "file") { var f = it.getAsFile(); if (f) files.push(f); } }); if (!files.length && cd.files) files = Array.prototype.slice.call(cd.files); }
		if (!files.length) { if (!typing) toast("No picture on the clipboard: take a screenshot first (PrtSc / Win+Shift+S / Cmd+Ctrl+Shift+4)"); return; }
		if (addFiles(files)) e.preventDefault();
	});
	document.addEventListener("dragover", function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") >= 0) { e.preventDefault(); document.body.classList.add("ss-dropping"); } });
	document.addEventListener("dragleave", function (e) { if (!e.relatedTarget) document.body.classList.remove("ss-dropping"); });
	document.addEventListener("drop", function (e) { document.body.classList.remove("ss-dropping"); if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) { if (addFiles(e.dataTransfer.files)) e.preventDefault(); } });

	/* ---------- shots ---------- */
	function addShot(img, name, open) {
		var d = new Date(), s = { id: uid(), t: d.getTime(), name: name || M.fileName(d, "x").replace(/\.x$/, ""), img: img, anns: [], crop: null, hist: [], hi: -1, dirty: true };
		pushHist(s); try { makeThumb(s); } catch (e) {} shots.unshift(s); if (open) openShot(s, true, cur ? cur.id : null); else renderStrip(); persist(s); if (window.MESDesktop && MESDesktop.shotAdded) try { MESDesktop.shotAdded(s.id); } catch (e) {}
		return s;
	}
	function snapOf(s) { return { anns: JSON.stringify(s.anns), crop: s.crop ? JSON.stringify(s.crop) : "", img: s.img }; }
	function pushHist(s) { s.hist = s.hist.slice(0, s.hi + 1); s.hist.push(snapOf(s)); if (s.hist.length > 80) s.hist.shift(); s.hi = s.hist.length - 1; }
	function applySnap(s, h) { s.anns = JSON.parse(h.anns); s.crop = h.crop ? JSON.parse(h.crop) : null; var imgChanged = s.img !== h.img; s.img = h.img; if (imgChanged) s.dirty = true; }
	function commit(s) { s = s || cur; if (!s) return; pushHist(s); changed(s); }
	function changed(s) { sel = -1; hot = -1; rebuild(); draw(); updUndo(); thumbSoon(s); persist(s); sizeNote(); }
	function undo() { if (!cur || cur.hi <= 0) return; cur.hi--; applySnap(cur, cur.hist[cur.hi]); changed(cur); }
	function redo() { if (!cur || cur.hi >= cur.hist.length - 1) return; cur.hi++; applySnap(cur, cur.hist[cur.hi]); changed(cur); }
	$("ss-u").onclick = undo; $("ss-r").onclick = redo;
	function updUndo() { $("ss-u").disabled = !cur || cur.hi <= 0; $("ss-r").disabled = !cur || cur.hi >= cur.hist.length - 1; }
	function renderStrip() {
		$("ss-strip").hidden = !shots.length; $("ss-count").textContent = shots.length ? "(" + shots.length + ")" : "";
		var ul = $("ss-shots"); ul.innerHTML = "";
		shots.forEach(function (s) {
			var li = document.createElement("li"); li.className = "ss-shot" + (s === cur ? " is-cur" : "") + (S.tabs.indexOf(s.id) >= 0 ? " is-open" : "");
			var b = document.createElement("button"); b.type = "button"; b.className = "ss-shotb"; b.title = "Open " + s.name;
			var im = document.createElement("img"); im.alt = ""; im.src = s.thumb || ""; b.appendChild(im);
			var cap = document.createElement("span"); cap.textContent = s.name; b.appendChild(cap);
			b.onclick = function () { openShot(s, true); };
			var x = document.createElement("button"); x.type = "button"; x.className = "ss-shotx"; x.textContent = "✕"; x.setAttribute("aria-label", "Delete " + s.name);
			x.onclick = function () { removeShot(s); };
			li.appendChild(b); li.appendChild(x); ul.appendChild(li);
		});
		renderTabs();
	}
	/* ---------- tabs: the screenshots open in the editor (closing a tab keeps the screenshot in "Your screenshots") ---------- */
	function byId(id) { for (var i = 0; i < shots.length; i++) if (shots[i].id === id) return shots[i]; return null; }
	var tabDrag = null;
	function renderTabs() {
		var bar = $("ss-tabs"); if (!bar) return; bar.innerHTML = "";
		S.tabs.forEach(function (id, ix) {
			var s = byId(id); if (!s) return;
			var w = document.createElement("div"); w.className = "ss-tabw" + (s === cur ? " is-cur" : ""); w.draggable = true; w.setAttribute("data-id", id);
			var b = document.createElement("button"); b.type = "button"; b.className = "ss-tab"; b.setAttribute("role", "tab"); b.setAttribute("aria-selected", s === cur ? "true" : "false"); b.title = s.name + (ix < 9 ? " (" + (ix + 1) + ")" : "");
			if (s.thumb) { var im = document.createElement("img"); im.alt = ""; im.src = s.thumb; b.appendChild(im); }
			var nm = document.createElement("span"); nm.textContent = s.name; b.appendChild(nm);
			b.onclick = function () { if (cur !== s) openShot(s); };
			var x = document.createElement("button"); x.type = "button"; x.className = "ss-tabx"; x.textContent = "✕"; x.title = "Close this tab (the screenshot stays in Your screenshots)"; x.setAttribute("aria-label", "Close tab " + s.name);
			x.onclick = function (e) { e.stopPropagation(); closeTab(s); };
			w.addEventListener("auxclick", function (e) { if (e.button === 1) { e.preventDefault(); closeTab(s); } });
			w.addEventListener("dragstart", function (e) { tabDrag = id; try { e.dataTransfer.setData("text/plain", s.name); e.dataTransfer.effectAllowed = "move"; } catch (er) {} });
			w.addEventListener("dragover", function (e) { if (!tabDrag) return; e.preventDefault(); var r = w.getBoundingClientRect(); w.classList.toggle("is-dropl", e.clientX < r.left + r.width / 2); w.classList.toggle("is-dropr", e.clientX >= r.left + r.width / 2); });
			w.addEventListener("dragleave", function () { w.classList.remove("is-dropl", "is-dropr"); });
			w.addEventListener("drop", function (e) { if (!tabDrag) return; e.preventDefault(); e.stopPropagation(); var r = w.getBoundingClientRect(), after = e.clientX >= r.left + r.width / 2, rest = S.tabs.filter(function (t) { return t !== tabDrag; }), to = rest.indexOf(id) + (after ? 1 : 0); S.tabs = M.tabsMove(S.tabs, tabDrag, to); tabDrag = null; saveS(); renderTabs(); });
			w.addEventListener("dragend", function () { tabDrag = null; Array.prototype.forEach.call(bar.querySelectorAll(".is-dropl,.is-dropr"), function (el) { el.classList.remove("is-dropl", "is-dropr"); }); });
			w.appendChild(b); w.appendChild(x); bar.appendChild(w);
		});
		var add = document.createElement("button"); add.type = "button"; add.className = "ss-tabadd"; add.textContent = "＋"; add.title = "New screenshot"; add.setAttribute("aria-label", "New screenshot");
		add.onclick = function (e) { e.stopPropagation(); newMenu(add); };
		bar.appendChild(add);
		var on = bar.querySelector(".is-cur"); if (on && on.scrollIntoView && bar.scrollWidth > bar.clientWidth) { var br = bar.getBoundingClientRect(), r = on.getBoundingClientRect(); if (r.left < br.left || r.right > br.right) bar.scrollLeft += r.left < br.left ? r.left - br.left - 20 : r.right - br.right + 20; }
	}
	function closeTab(s) {
		var tc = M.tabsClose(S.tabs, s.id, cur && cur.id); S.tabs = tc.tabs; saveS();
		if (cur === s) { cur = null; var nx = byId(tc.next); if (nx) openShot(nx); else { textCommit(); $("ss-ed").hidden = true; S.cur = ""; saveS(); renderStrip(); } } else renderStrip();
	}
	function stepTab(d) { var id = M.tabsStep(S.tabs, cur && cur.id, d), s = byId(id); if (s && s !== cur) openShot(s); }
	/* the ＋ menu: what a new tab can come from (the desktop app adds its own items) */
	function newMenu(anchor) {
		var old = document.getElementById("ss-newm"); if (old) { old.remove(); return; }
		var m = document.createElement("div"); m.id = "ss-newm"; m.className = "ss-newm"; m.setAttribute("role", "menu");
		var items = [];
		if (D) items = [["✂️ Drag over an area", function () { capture("browser"); }], ["🖥️ Whole screen", function () { capture("monitor"); }], ["🪟 Pick a window", function () { capture("window"); }]];
		else if (canCap) items = [["🖥️ Whole screen", function () { capture("monitor"); }], ["🪟 A window", function () { capture("window"); }], ["🗂️ A browser tab", function () { capture("browser"); }]];
		items = items.concat([["📂 Open a picture…", function () { $("ss-file").click(); }], ["📋 Paste (Ctrl+V)", function () { pasteNow(); }]]);
		items.forEach(function (it) { var b = document.createElement("button"); b.type = "button"; b.setAttribute("role", "menuitem"); b.textContent = it[0]; b.onclick = function () { m.remove(); it[1](); }; m.appendChild(b); });
		document.body.appendChild(m); var r = anchor.getBoundingClientRect(); m.style.left = Math.max(6, Math.min(innerWidth - m.offsetWidth - 6, r.left)) + "px"; m.style.top = (r.bottom + 4) + "px";
		setTimeout(function () { document.addEventListener("click", function off(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener("click", off); } }); }, 0);
	}
	function pasteNow() {
		if (!navigator.clipboard || !navigator.clipboard.read) { toast("Press Ctrl+V (Cmd+V on a Mac) to paste"); return; }
		navigator.clipboard.read().then(function (items) { var ps = []; items.forEach(function (it) { var tp = it.types.filter(function (t) { return /^image\//.test(t); })[0]; if (tp) ps.push(it.getType(tp)); }); if (!ps.length) { toast("No picture on the clipboard"); return; } Promise.all(ps).then(function (bs) { addFiles(bs.map(function (b, i) { try { return new File([b], "Pasted" + (i ? " " + (i + 1) : "") + ".png", { type: b.type }); } catch (e) { return b; } })); }); }, function () { toast("Press Ctrl+V (Cmd+V on a Mac) to paste"); });
	}
	function removeShot(s) {
		var i = shots.indexOf(s); if (i < 0) return; var tc = M.tabsClose(S.tabs, s.id, cur && cur.id); shots.splice(i, 1); unpersist(s); S.tabs = tc.tabs; saveS();
		if (cur === s) { cur = null; var nx = byId(tc.next); if (nx) openShot(nx); else { $("ss-ed").hidden = true; renderStrip(); } } else renderStrip();
		renderStrip();
		var u = document.createElement("span"); u.textContent = "Deleted " + s.name + " "; var ub = document.createElement("button"); ub.type = "button"; ub.className = "ss-tlink"; ub.textContent = "Undo"; ub.onclick = function () { shots.splice(Math.min(i, shots.length), 0, s); s.dirty = true; persist(s); renderStrip(); openShot(s); toast("Back again"); }; u.appendChild(ub); toast(u, 6000);
	}
	$("ss-clear").onclick = function () { if (!shots.length || !confirm("Delete all " + shots.length + " screenshots from this page?")) return; shots.forEach(unpersist); shots = []; cur = null; S.tabs = []; saveS(); $("ss-ed").hidden = true; renderStrip(); };
	$("ss-zip").onclick = function () {
		if (!I || !I.zipStore) { toast("ZIP is not available"); return; }
		var used = {}; Promise.all(shots.map(function (s) { return outBlob(s, S.fmt).then(function (b) { return b.arrayBuffer().then(function (ab) { var nm = I.uniqueName ? I.uniqueName(s.name + "." + M.extFor(S.fmt), used) : s.name + "." + M.extFor(S.fmt); used[nm] = 1; return { name: nm, data: new Uint8Array(ab), date: new Date(s.t) }; }); }); })).then(function (files) { var z = I.zipStore(files); dl(z instanceof Blob ? z : new Blob([z], { type: "application/zip" }), "screenshots.zip"); }, function (e) { toast("Could not make the ZIP: " + (e.message || e)); });
	};
	var thumbT = {}; function thumbSoon(s) { clearTimeout(thumbT[s.id]); thumbT[s.id] = setTimeout(function () { makeThumb(s); renderStrip(); }, 400); }
	function makeThumb(s) { var o = outCanvas(s), k = Math.min(1, 240 / Math.max(o.width, o.height)), c = mkCanvas(Math.round(o.width * k), Math.round(o.height * k)), x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(o, 0, 0, c.width, c.height); s.thumb = c.toDataURL("image/jpeg", 0.8); }

	/* ---------- storage (IndexedDB, this device only) ---------- */
	var DB = "mes-screenshot", dbp = null;
	function db() { if (dbp) return dbp; dbp = new Promise(function (res, rej) { if (!window.indexedDB) { rej(new Error("no IndexedDB")); return; } var r = indexedDB.open(DB, 1); r.onupgradeneeded = function () { r.result.createObjectStore("shots", { keyPath: "id" }); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); return dbp; }
	function tx(mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction("shots", mode), st = t.objectStore("shots"), out = fn(st); t.oncomplete = function () { res(out && out.result); }; t.onerror = function () { rej(t.error); }; }); }); }
	var perT = {};
	function persist(s) {
		if (!S.store) return; clearTimeout(perT[s.id]);
		perT[s.id] = setTimeout(function () {
			if (shots.indexOf(s) < 0) return;
			var p = s.dirty || !s.blob ? new Promise(function (res) { s.img.toBlob(res, "image/png"); }).then(function (b) { s.blob = b; s.dirty = false; }) : Promise.resolve();
			p.then(function () { return tx("readwrite", function (st) { st.put({ id: s.id, t: s.t, name: s.name, blob: s.blob, anns: s.anns, crop: s.crop }); }); }).catch(function () {});
		}, 700);
	}
	function unpersist(s) { tx("readwrite", function (st) { st.delete(s.id); }).catch(function () {}); }
	$("ss-store").checked = S.store;
	$("ss-store").onchange = function () { S.store = this.checked; saveS(); if (S.store) shots.forEach(function (s) { s.dirty = true; persist(s); }); else tx("readwrite", function (st) { st.clear(); }).catch(function () {}); toast(S.store ? "Screenshots are kept on this device" : "Screenshots are forgotten when you close the page"); };
	function loadStored() {
		if (!S.store) return Promise.resolve();
		return tx("readonly", function (st) { return st.getAll(); }).then(function (rows) {
			rows = (rows || []).sort(function (a, b) { return b.t - a.t; }).slice(0, 60);
			return rows.reduce(function (p, r) { return p.then(function () { return fromBlob(r.blob).then(function (c) { var s = { id: r.id, t: r.t, name: r.name, img: c, blob: r.blob, anns: r.anns || [], crop: r.crop || null, hist: [], hi: -1 }; pushHist(s); makeThumb(s); shots.push(s); }, function () {}); }); }, Promise.resolve());
		}).then(function () { S.tabs = M.tabsClean(S.tabs, shots.map(function (s) { return s.id; }), 30); var c = byId(S.cur) || byId(S.tabs[S.tabs.length - 1]) || shots[0]; if (c && !cur) openShot(c); else renderStrip(); }).catch(function () {});
	}

	/* ---------- editor ---------- */
	var cv = $("ss-cv"), stage = $("ss-stage"), ctx = cv.getContext("2d"), base = null, view = { s: 1, ox: 0, oy: 0, area: null, dpr: 1 }, sel = -1, drag = null, temp = null;
	var TOOLS = [["select", "↖", "Select / move", "v"], ["crop", "⛶", "Crop", "c"], ["pen", "✎", "Pen", "p"], ["hl", "🖍", "Highlighter", "h"], ["arrow", "➚", "Arrow", "a"], ["line", "╱", "Line", "l"], ["rect", "▭", "Box", "r"], ["ellipse", "◯", "Circle", "o"], ["text", "T", "Text", "t"], ["step", "①", "Numbered step", "n"], ["blur", "◌", "Blur", "b"], ["pix", "▦", "Pixelate", "x"], ["hand", "✋", "Move the view", "g"]];
	var HINTS = { select: "Drag a mark to move it, pull a white square to resize it, Delete removes it. Double-click text to change it.", crop: "Drag a box over the part to keep. Drag inside it to move it, pull its sides or corners to resize.", pen: "Draw freely.", hl: "Drag over text to highlight it.", arrow: "Drag from where the arrow starts to what it points at. Shift = straight angles.", line: "Drag to draw a line. Shift = straight angles.", rect: "Drag to draw a box. Shift = square.", ellipse: "Drag to draw a circle round something. Shift = round.", text: "Click where the text goes, type, then click outside (or Ctrl+Enter).", step: "Click to drop the next number: 1, 2, 3…", blur: "Drag over anything private to blur it.", pix: "Drag over anything private to pixelate it.", hand: "Drag the picture around when it is zoomed in. With any other tool: hold Space and drag, or drag with the middle mouse button." };
	var GRAB = " Point at a mark to move or resize it (hold Alt to draw over it)."; ["arrow", "line", "rect", "ellipse", "text", "step"].forEach(function (t) { HINTS[t] += GRAB; });
	$("ss-tools").innerHTML = TOOLS.map(function (t) { return '<button type="button" class="ss-tool" data-t="' + t[0] + '" title="' + t[2] + " (" + t[3].toUpperCase() + ')" aria-label="' + t[2] + '"><span aria-hidden="true">' + t[1] + "</span><small>" + t[2].replace(" / move", "").replace("Move the view", "Hand") + "</small></button>"; }).join("");
	$("ss-tools").onclick = function (e) { var b = e.target.closest(".ss-tool"); if (b) setTool(b.getAttribute("data-t")); };
	function setTool(t) {
		textCommit(); S.tool = t; saveS();
		Array.prototype.forEach.call($("ss-tools").children, function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-t") === t ? "true" : "false"); });
		if (t !== "select" && t !== "hand") sel = -1; hot = -1;
		$("ss-hint").textContent = HINTS[t] || ""; stage.setAttribute("data-tool", t); optRow(); layout();
	}
	function optRow() {
		var t = S.tool, h = "", A = selAnn();
		var kind = A ? A.t : t;
		if (t === "crop") {
			h += '<span class="tu-label">Shape</span><span class="tu-seg" id="ss-ratio">' + M.RATIOS.map(function (r) { return '<button type="button" data-v="' + r[0] + '" aria-pressed="' + (r[0] === S.ratio) + '">' + r[1] + "</button>"; }).join("") + "</span>";
			h += '<button type="button" class="tu-btn tu-btn--ghost" id="ss-nocrop">Keep the whole picture</button><button type="button" class="tu-btn tu-btn--primary" id="ss-cropok">✓ Done</button>';
		} else {
			var colorable = ["pen", "hl", "arrow", "line", "rect", "ellipse", "text", "step"].indexOf(kind) >= 0;
			if (colorable) h += '<span class="ss-sw" id="ss-sw">' + M.COLORS.map(function (c) { return '<button type="button" data-c="' + c + '" style="background:' + c + '" aria-label="Colour ' + c + '" aria-pressed="' + (c === S.color) + '"></button>'; }).join("") + '<input type="color" id="ss-cc" value="' + S.color + '" aria-label="Any colour"></span>';
			if (M.FAM[kind]) h += '<span id="ss-szh" class="ss-szh"></span>';
			if (kind === "rect" || kind === "ellipse") h += '<label class="ss-ck"><input type="checkbox" id="ss-fill"' + (S.fill ? " checked" : "") + "> Filled</label>";
			if (kind === "text") h += '<label class="ss-ck"><input type="checkbox" id="ss-tbg"' + (S.tbg ? " checked" : "") + "> Box behind the text</label>";
			if (A) h += '<button type="button" class="tu-btn tu-btn--ghost" id="ss-del">🗑 Delete this mark</button>';
			if ((t === "select" || t === "hand") && !A) h += '<span class="tu-note">Pick a tool above, or click a mark to change it.</span>';
		}
		$("ss-optrow").innerHTML = h;
		var r = $("ss-ratio"); if (r) r.onclick = function (e) { var b = e.target.closest("button[data-v]"); if (!b || !cur) return; S.ratio = b.getAttribute("data-v"); saveS(); var q = M.ratioOf(S.ratio); if (q) { cur.crop = M.centerRatio(q, cur.img.width, cur.img.height); commit(); } optRow(); draw(); };
		if ($("ss-nocrop")) $("ss-nocrop").onclick = function () { if (cur && cur.crop) { cur.crop = null; commit(); } setTool("select"); };
		if ($("ss-cropok")) $("ss-cropok").onclick = function () { setTool("select"); };
		var sw = $("ss-sw"); if (sw) sw.onclick = function (e) { var b = e.target.closest("button[data-c]"); if (b) setColor(b.getAttribute("data-c")); };
		if ($("ss-cc")) $("ss-cc").oninput = function () { setColor(this.value); };
		if ($("ss-szh")) sizeCtl(kind, A);
		if ($("ss-fill")) $("ss-fill").onchange = function () { S.fill = this.checked; saveS(); var A = selAnn(); if (A && (A.t === "rect" || A.t === "ellipse")) { A.fill = S.fill; keepSel(); } };
		if ($("ss-tbg")) $("ss-tbg").onchange = function () { S.tbg = this.checked; saveS(); if (tEd) { tEd.a.bg = S.tbg; textPlace(); ta.focus(); return; } var A = selAnn(); if (A && A.t === "text") { A.bg = S.tbg; keepSel(); } };
		if ($("ss-del")) $("ss-del").onclick = delSel;
	}
	function selAnn() { return cur && sel >= 0 ? cur.anns[sel] : null; }
	function keepSel() { var i = sel; commit(); sel = i; optRow(); draw(); }
	function setColor(c) { S.color = c; saveS(); if (tEd) { tEd.a.c = c; textPlace(); setTimeout(function () { if (tEd) ta.focus(); }, 0); } var A = selAnn(); if (A && A.c != null && !tEd) { A.c = c; keepSel(); } else optRow(); }
	/* the size control in the option row: presets, slider and a typed number. It works on the picked mark (or the text being typed), else on the tool */
	function picWH() { return cur ? [cur.img.width, cur.img.height] : [1600, 900]; }
	function toolPx(kind) { var q = picWH(), f = M.FAM[kind]; return M.sizePx(f, S.sz[f], q[0], q[1]); }
	function sizeCtl(kind, A) {
		var f = M.FAM[kind], q = picWH(), L = M.LIM[f], names = { xs: "XS", s: "S", m: "M", l: "L", xl: "XL", xxl: "XXL" }, blurry = f === "blur" || f === "pix";
		var pre = M.PRE.map(function (p) { return [names[p], M.presetPx(f, p, q[0], q[1])]; });
		if (f === "pen" || f === "line") pre.unshift(["Hair", 0.5]);
		pre = pre.filter(function (x, i) { return !i || x[1] !== pre[i - 1][1]; });
		var c = Z.create({ lo: L[0], hi: L[1], unit: "px", label: blurry ? "Strength" : "Size", presets: pre, value: A ? M.annSize(A, q[0], q[1]) : toolPx(kind),
			onInput: function (v, src) {
				var key = src === "preset" ? M.PRE.filter(function (p) { return M.presetPx(f, p, q[0], q[1]) === v; })[0] : null; S.sz[f] = key || v; saveS();
				if (tEd && f === "text") { tEd.a.s = v; textPlace(); return; }
				var a = selAnn(); if (a && M.FAM[a.t] === f) { M.setAnnSize(a, v); sizeSoon(); return; }
				Z.ghost(stage, v * view.s, { kind: blurry ? "blocks" : f === "text" ? "text" : "dot", alpha: f === "hl" ? 0.45 : 0, color: S.color, label: Z.fmt(v) + " px" });
			},
			onChange: function (v, src) { if (tEd && src !== "type" && src !== "step") ta.focus(); var a = selAnn(); if (!tEd && a && M.FAM[a.t] === f) { var i = sel; commit(); sel = i; draw(); } } });
		$("ss-szh").appendChild(c.el);
	}
	/* a mark being resized: redraw at most once a frame, undo step when the slider is let go */
	var szRaf = 0; function sizeSoon() { if (!szRaf) szRaf = requestAnimationFrame(function () { szRaf = 0; rebuild(); draw(); }); }
	function delSel() { if (!cur || sel < 0) return; cur.anns.splice(sel, 1); commit(); optRow(); }
	function openShot(s, scroll, after) {
		hot = -1;
		if (S.tabs.indexOf(s.id) < 0) S.tabs = M.tabsOpen(S.tabs, s.id, after, 30);
		S.cur = s.id; saveS();
		textCommit(); cur = s; sel = -1; $("ss-ed").hidden = false; $("ss-name").value = s.name; renderStrip(); setTool(S.tool); rebuild(); layout(); updUndo(); sizeNote();
		if (scroll) { var r = $("ss-ed").getBoundingClientRect(); if (r.top > innerHeight * 0.6 || r.top < 0) $("ss-ed").scrollIntoView({ behavior: "smooth", block: "start" }); }
	}
	$("ss-name").onchange = function () { if (!cur) return; cur.name = this.value.trim().replace(/[\\/:*?"<>|]+/g, "-") || cur.name; this.value = cur.name; renderStrip(); persist(cur); };
	function sizeNote() { if (!cur) return; var a = cur.crop || { w: cur.img.width, h: cur.img.height }; $("ss-size").textContent = Math.round(a.w) + " × " + Math.round(a.h) + " px" + (cur.crop ? " (cropped from " + cur.img.width + " × " + cur.img.height + ")" : ""); }

	/* drawing a mark; src = a canvas holding what is under it (for blur / pixelate) */
	var tmpA = mkCanvas(1, 1), tmpB = mkCanvas(1, 1);
	function drawAnn(x, a, src) {
		x.save(); x.lineCap = "round"; x.lineJoin = "round";
		var sh = function (w) { x.shadowColor = "rgba(0,0,0,0.35)"; x.shadowBlur = Math.min(30, Math.max(Math.min(2, w), w * 0.9)); x.shadowOffsetY = Math.min(8, Math.max(Math.min(1, w / 2), w * 0.25)); };
		if (a.t === "pen" || a.t === "hl") {
			if (a.t === "hl") { x.globalAlpha = 0.42; x.globalCompositeOperation = "multiply"; x.lineCap = "butt"; }
			x.strokeStyle = a.c; x.lineWidth = a.w; x.beginPath(); var p = a.pts; x.moveTo(p[0], p[1]); if (p.length === 2) x.lineTo(p[0] + 0.01, p[1]); for (var i = 2; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.stroke();
		} else if (a.t === "arrow" || a.t === "line") {
			sh(a.w); x.strokeStyle = a.c; x.fillStyle = a.c; x.lineWidth = a.w;
			if (a.t === "arrow") { var g = M.arrowGeom(a.x0, a.y0, a.x1, a.y1, a.w); x.lineWidth = g.w; x.beginPath(); x.moveTo(g.shaft[0], g.shaft[1]); x.lineTo(g.shaft[2], g.shaft[3]); x.stroke(); x.beginPath(); x.moveTo(g.head[0], g.head[1]); x.lineTo(g.head[2], g.head[3]); x.lineTo(g.head[4], g.head[5]); x.closePath(); x.fill(); }
			else { x.beginPath(); x.moveTo(a.x0, a.y0); x.lineTo(a.x1, a.y1); x.stroke(); }
		} else if (a.t === "rect" || a.t === "ellipse") {
			sh(a.w); x.strokeStyle = a.c; x.fillStyle = a.c; x.lineWidth = a.w; x.beginPath();
			if (a.t === "rect") { var rr = Math.min(a.w * 1.2, a.ww / 4, a.hh / 4); if (x.roundRect) x.roundRect(a.x, a.y, a.ww, a.hh, Math.max(0, rr)); else x.rect(a.x, a.y, a.ww, a.hh); }
			else x.ellipse(a.x + a.ww / 2, a.y + a.hh / 2, Math.max(0.5, a.ww / 2), Math.max(0.5, a.hh / 2), 0, 0, Math.PI * 2);
			if (a.fill) x.fill(); else x.stroke();
		} else if (a.t === "step") {
			sh(a.r / 5); x.fillStyle = a.c; x.beginPath(); x.arc(a.x, a.y, a.r, 0, Math.PI * 2); x.fill(); x.shadowColor = "transparent";
			x.lineWidth = Math.max(Math.min(1.5, a.r / 5), a.r / 9); x.strokeStyle = "#fff"; x.stroke();
			x.fillStyle = light(a.c) ? "#111" : "#fff"; x.font = "700 " + Math.round(a.r * (a.n > 9 ? 1 : 1.2)) + "px system-ui, -apple-system, Segoe UI, Arial, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(String(a.n), a.x, a.y + a.r * 0.06);
		} else if (a.t === "text") {
			var s = a.s, lines = String(a.text || "").split("\n"), b = M.textBox(a); x.font = "700 " + s + "px system-ui, -apple-system, Segoe UI, Arial, sans-serif"; x.textBaseline = "top";
			if (a.bg) { x.fillStyle = a.c; x.beginPath(); if (x.roundRect) x.roundRect(b.x, b.y, b.w, b.h, s * 0.25); else x.rect(b.x, b.y, b.w, b.h); x.fill(); x.fillStyle = light(a.c) ? "#111" : "#fff"; lines.forEach(function (l, i) { x.fillText(l, a.x, a.y + i * s * 1.25 + s * 0.1); }); }
			else { x.lineWidth = Math.max(Math.min(2, s / 5.5), s / 7); x.strokeStyle = light(a.c) ? "rgba(0,0,0,0.85)" : "rgba(255,255,255,0.92)"; x.fillStyle = a.c; lines.forEach(function (l, i) { x.strokeText(l, a.x, a.y + i * s * 1.25 + s * 0.1); x.fillText(l, a.x, a.y + i * s * 1.25 + s * 0.1); }); }
		} else if ((a.t === "blur" || a.t === "pix") && src) {
			var r0 = M.clampRect({ x: a.x, y: a.y, w: Math.max(1, a.ww), h: Math.max(1, a.hh) }, src.width, src.height), amt = M.annSize(a, src.width, src.height);
			if (a.t === "pix") {
				var bs = amt; tmpA.width = Math.max(1, Math.ceil(r0.w / bs)); tmpA.height = Math.max(1, Math.ceil(r0.h / bs));
				var t = tmpA.getContext("2d"); t.imageSmoothingEnabled = true; t.drawImage(src, r0.x, r0.y, r0.w, r0.h, 0, 0, tmpA.width, tmpA.height);
				x.imageSmoothingEnabled = false; x.drawImage(tmpA, 0, 0, tmpA.width, tmpA.height, r0.x, r0.y, r0.w, r0.h);
			} else {
				var f = amt, sw = Math.max(1, Math.round(r0.w / f)), shh = Math.max(1, Math.round(r0.h / f));
				tmpA.width = r0.w; tmpA.height = r0.h; var ta = tmpA.getContext("2d"); ta.drawImage(src, r0.x, r0.y, r0.w, r0.h, 0, 0, r0.w, r0.h);
				for (var pass = 0; pass < 2; pass++) { tmpB.width = sw; tmpB.height = shh; var tb = tmpB.getContext("2d"); tb.imageSmoothingEnabled = true; tb.imageSmoothingQuality = "high"; tb.drawImage(tmpA, 0, 0, sw, shh); ta.clearRect(0, 0, r0.w, r0.h); ta.imageSmoothingEnabled = true; ta.imageSmoothingQuality = "high"; ta.drawImage(tmpB, 0, 0, r0.w, r0.h); }
				x.drawImage(tmpA, r0.x, r0.y);
			}
		}
		x.restore();
	}
	var emC = mkCanvas(1, 1).getContext("2d"); emC.font = "700 100px system-ui, -apple-system, Segoe UI, Arial, sans-serif"; M.textEm = function (l) { return emC.measureText(l).width / 100; };
	function light(c) { var m = /^#?([0-9a-f]{6})$/i.exec(c || ""); if (!m) return false; var n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return 0.299 * r + 0.587 * g + 0.114 * b > 170; }
	/* the full-size picture with every mark except `skip` */
	function rebuild(skip) {
		if (!cur) return; var W = cur.img.width, H = cur.img.height;
		if (!base || base.width !== W || base.height !== H) base = mkCanvas(W, H);
		var x = base.getContext("2d"); x.clearRect(0, 0, W, H); x.drawImage(cur.img, 0, 0);
		cur.anns.forEach(function (a, i) { if (i !== skip) drawAnn(x, a, base); });
	}
	function outCanvas(s) {
		var keep = cur, keepBase = base; if (s !== cur) { cur = s; base = null; rebuild(); }
		var src = base, c = s.crop ? M.clampRect(s.crop, src.width, src.height) : { x: 0, y: 0, w: src.width, h: src.height }, o = mkCanvas(c.w, c.h);
		o.getContext("2d").drawImage(src, c.x, c.y, c.w, c.h, 0, 0, c.w, c.h);
		if (s !== keep) { cur = keep; base = keepBase; }
		return o;
	}
	function outBlob(s, mime) {
		var o = outCanvas(s);
		if (mime === "image/jpeg") { var j = mkCanvas(o.width, o.height), jx = j.getContext("2d"); jx.fillStyle = "#fff"; jx.fillRect(0, 0, j.width, j.height); jx.drawImage(o, 0, 0); o = j; }
		return new Promise(function (res, rej) { o.toBlob(function (b) { if (b) res(b); else rej(new Error("could not make the file")); }, mime || "image/png", 0.92); });
	}
	function layout() {
		if (!cur) return; var dpr = window.devicePixelRatio || 1, bw = stage.clientWidth, bh = stage.clientHeight; if (!bw || !bh) return;
		cv.width = Math.round(bw * dpr); cv.height = Math.round(bh * dpr); cv.style.width = bw + "px"; cv.style.height = bh + "px";
		var W = cur.img.width, H = cur.img.height, area = S.tool === "crop" || !cur.crop ? { x: 0, y: 0, w: W, h: H } : M.clampRect(cur.crop, W, H), pad = S.tool === "crop" ? 16 : 8;
		var v = M.viewOf(area, bw, bh, pad, cur.zm); cur.zm = v.z;
		view = { s: v.s, ox: v.ox, oy: v.oy, fit: v.fit, area: area, dpr: dpr }; $("ss-zv").textContent = (v.s >= 0.1 ? Math.round(v.s * 100) : Math.round(v.s * 1000) / 10) + "%";
		if (tEd) textPlace();
		draw();
	}
	/* ---------- zoom and moving the view: the picture's own, nothing in the picture changes. cur.zm = null (fitted) or { s, cx, cy } ---------- */
	function zoomTo(s, px, py) { if (!cur) return; var bw = stage.clientWidth, bh = stage.clientHeight; if (px == null) { px = bw / 2; py = bh / 2; } cur.zm = M.zoomAt(view, view.area, s, px, py, bw, bh); hover = null; layout(); }
	function zoomFit() { if (cur) { cur.zm = null; layout(); } }
	function panBy(dx, dy) { if (!cur) return; var z = cur.zm || { s: view.s, cx: view.area.x + (stage.clientWidth / 2 - view.ox) / view.s, cy: view.area.y + (stage.clientHeight / 2 - view.oy) / view.s }; cur.zm = { s: z.s, cx: z.cx - dx / view.s, cy: z.cy - dy / view.s }; layout(); }
	function bigger() { return view.s > view.fit * 1.005; }
	$("ss-zo").onclick = function () { zoomTo(M.zoomStep(view.s, -1)); }; $("ss-zi").onclick = function () { zoomTo(M.zoomStep(view.s, 1)); };
	$("ss-zv").onclick = function () { if (Math.abs(view.s - view.fit) > view.fit * 0.005) zoomFit(); else zoomTo(1); };
	/* The wheel zooms at the pointer. On the web page that starts with a press on the picture (or Ctrl / Cmd, or Fill window), so scrolling past the editor still scrolls the page */
	var wheelOn = false;
	function wheelMine() { return !!D || wheelOn || $("ss-ed").classList.contains("mes-pfill") || !!document.fullscreenElement; }
	stage.addEventListener("wheel", function (e) {
		if (!cur) return; var pinch = e.ctrlKey || e.metaKey; if (!pinch && !wheelMine()) return;
		if (!pinch && (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY))) { if (bigger()) { e.preventDefault(); panBy(-(e.deltaX || e.deltaY), e.deltaX ? -e.deltaY : 0); } return; }
		var k = M.wheelZoom(e.deltaY, e.deltaMode, pinch, e.wheelDeltaY); if (k === 1) return;
		if (!pinch && k < 1 && !bigger()) return; /* already the whole picture: the page scrolls on */
		e.preventDefault(); if (drag) return; var r = stage.getBoundingClientRect(), t = view.s * k;
		if (k < 1 && !pinch && t <= view.fit) zoomFit(); else zoomTo(t, e.clientX - r.left, e.clientY - r.top);
	}, { passive: false });
	stage.addEventListener("pointerleave", function () { if (!drag) wheelOn = false; });
	function draw() {
		if (!cur || !base) return; var v = view, d = v.dpr;
		ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
		ctx.setTransform(d * v.s, 0, 0, d * v.s, d * (v.ox - v.area.x * v.s), d * (v.oy - v.area.y * v.s));
		ctx.save(); ctx.beginPath(); ctx.rect(v.area.x, v.area.y, v.area.w, v.area.h); ctx.clip();
		ctx.imageSmoothingEnabled = v.s < 3; ctx.imageSmoothingQuality = "high"; ctx.drawImage(base, 0, 0); /* zoomed in far: real pixels, not a blur */
		if (temp) drawAnn(ctx, temp, base);
		ctx.restore();
		if (hover && !drag && (S.tool === "pen" || S.tool === "hl")) { ctx.save(); ctx.beginPath(); ctx.arc(hover.x, hover.y, toolPx(S.tool) / 2, 0, Math.PI * 2); ctx.lineWidth = 3 / v.s; ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.stroke(); ctx.lineWidth = 1.2 / v.s; ctx.strokeStyle = "rgba(0,0,0,0.8)"; ctx.stroke(); ctx.restore(); }
		var A = selAnn(), hA = drag ? (drag.mode === "resize" ? temp : null) : hot >= 0 ? cur.anns[hot] : A; if (drag && drag.mode === "resize") A = null;
		if (A && !(drag && drag.mode === "move")) { var b = M.annBox(A); ctx.save(); ctx.lineWidth = 1.5 / v.s; ctx.setLineDash([6 / v.s, 4 / v.s]); ctx.strokeStyle = "#fff"; ctx.strokeRect(b.x - 4 / v.s, b.y - 4 / v.s, b.w + 8 / v.s, b.h + 8 / v.s); ctx.lineDashOffset = 5 / v.s; ctx.strokeStyle = "#2563eb"; ctx.strokeRect(b.x - 4 / v.s, b.y - 4 / v.s, b.w + 8 / v.s, b.h + 8 / v.s); ctx.restore(); }
		if (hA && !tEd) markHandles(hA);
		if (S.tool === "crop") {
			var W = cur.img.width, H = cur.img.height, c = cur.crop ? M.clampRect(cur.crop, W, H) : null;
			if (c) {
				ctx.save(); ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.rect(c.x, c.y, c.w, c.h); ctx.fill("evenodd");
				ctx.lineWidth = 2 / v.s; ctx.strokeStyle = "#fff"; ctx.strokeRect(c.x, c.y, c.w, c.h);
				ctx.lineWidth = 1 / v.s; ctx.strokeStyle = "rgba(255,255,255,0.45)"; ctx.beginPath(); for (var i = 1; i < 3; i++) { ctx.moveTo(c.x + c.w * i / 3, c.y); ctx.lineTo(c.x + c.w * i / 3, c.y + c.h); ctx.moveTo(c.x, c.y + c.h * i / 3); ctx.lineTo(c.x + c.w, c.y + c.h * i / 3); } ctx.stroke();
				var hs = 9 / v.s; ctx.fillStyle = "#fff"; ctx.strokeStyle = "#2563eb"; ctx.lineWidth = 1.5 / v.s;
				handles(c).forEach(function (h) { ctx.fillRect(h.x - hs / 2, h.y - hs / 2, hs, hs); ctx.strokeRect(h.x - hs / 2, h.y - hs / 2, hs, hs); });
				ctx.restore();
			}
		}
	}
	/* the white squares to pull (and a thin frame for a mark that is only pointed at) */
	function markHandles(a) {
		var v = view, b = M.annBox(a), line = a.t === "arrow" || a.t === "line", hs = 9 / v.s, small = Math.min(b.w, b.h) * v.s < 34; ctx.save();
		if (!line && a !== selAnn()) { ctx.lineWidth = 1 / v.s; ctx.strokeStyle = "rgba(37,99,235,0.9)"; ctx.strokeRect(b.x, b.y, b.w, b.h); }
		ctx.fillStyle = "#fff"; ctx.strokeStyle = "#2563eb"; ctx.lineWidth = 1.5 / v.s;
		M.annHandles(a).forEach(function (h) { if (small && h.h.length === 1) return; ctx.beginPath(); if (line) ctx.arc(h.x, h.y, hs * 0.6, 0, Math.PI * 2); else ctx.rect(h.x - hs / 2, h.y - hs / 2, hs, hs); ctx.fill(); ctx.stroke(); });
		ctx.restore();
	}
	/* what a press at p takes hold of: { i, h } (h = a handle, or "" = the mark itself), or null = the tool draws there */
	var hot = -1; /* the mark under the pointer, or the one just drawn: it shows its handles */
	var LOOSE = { select: 1, arrow: 1, line: 1, rect: 1, ellipse: 1, text: 1, step: 1, blur: 2, pix: 2 }; /* 1 = every mark can be taken, 2 = only blurred and pixelated areas */
	function grabAt(p, e) {
		var t = S.tool; if (!cur || t === "crop" || t === "hand" || (e && e.altKey)) return null; var touch = e && e.pointerType === "touch", tol = (touch ? 20 : 10) / view.s, tries = [sel, hot], k, h;
		for (k = 0; k < 2; k++) if (tries[k] >= 0 && cur.anns[tries[k]] && (h = M.hitHandle(cur.anns[tries[k]], p.x, p.y, tol))) return { i: tries[k], h: h };
		if (!LOOSE[t]) return null; tol = (touch ? 12 : t === "select" ? 8 : 5) / view.s;
		var i = t === "select" ? M.hitTop(cur.anns, p.x, p.y, tol) : M.edgeTop(cur.anns, p.x, p.y, tol, LOOSE[t] === 2 ? function (a) { return a.t === "blur" || a.t === "pix"; } : null);
		if (i < 0) return null; return { i: i, h: M.hitHandle(cur.anns[i], p.x, p.y, tol * 1.2) || "" };
	}
	var CUR = { n: "ns", s: "ns", e: "ew", w: "ew", ne: "nesw", sw: "nesw", nw: "nwse", se: "nwse" };
	function handles(c) { return [["nw", c.x, c.y], ["n", c.x + c.w / 2, c.y], ["ne", c.x + c.w, c.y], ["e", c.x + c.w, c.y + c.h / 2], ["se", c.x + c.w, c.y + c.h], ["s", c.x + c.w / 2, c.y + c.h], ["sw", c.x, c.y + c.h], ["w", c.x, c.y + c.h / 2]].map(function (h) { return { h: h[0], x: h[1], y: h[2] }; }); }
	function toImg(e) { var r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left - view.ox) / view.s + view.area.x, y: (e.clientY - r.top - view.oy) / view.s + view.area.y }; }
	function snapAngle(x0, y0, x1, y1) { var dx = x1 - x0, dy = y1 - y0, L = Math.sqrt(dx * dx + dy * dy), a = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12); return { x: x0 + Math.cos(a) * L, y: y0 + Math.sin(a) * L }; }
	if (window.ResizeObserver) new ResizeObserver(function () { layout(); }).observe(stage); else window.addEventListener("resize", layout);
	var hover = null, hovRaf = 0, space = false, fingers = {}, pinch = null; /* a ring as big as the pen / highlighter under the pointer */
	cv.addEventListener("pointerdown", function (e) {
		if (!cur || e.button > 1) return; wheelOn = true;
		if (e.pointerType === "touch") {
			fingers[e.pointerId] = { x: e.clientX, y: e.clientY }; var ids = Object.keys(fingers);
			if (ids.length === 2) { e.preventDefault(); cv.setPointerCapture(e.pointerId); dropDrag(); pinch = pinchOf(); return; } if (ids.length > 2) return;
		}
		if (e.button === 1 || space || S.tool === "hand") { e.preventDefault(); cv.setPointerCapture(e.pointerId); drag = { mode: "pan", x: e.clientX, y: e.clientY }; cv.style.cursor = "grabbing"; return; }
		textCommit(); var p = toImg(e), t = S.tool, W = cur.img.width, H = cur.img.height, tol = 8 / view.s, g = grabAt(p, e);
		cv.setPointerCapture(e.pointerId); e.preventDefault();
		if (g) {
			sel = g.i; hot = -1; optRow(); drag = { mode: g.h ? "resize" : "move", h: g.h, i: g.i, p0: p, orig: cur.anns[g.i], moved: false }; rebuild(g.i); temp = cur.anns[g.i]; draw(); return;
		}
		if (sel >= 0) { sel = -1; optRow(); } hot = -1;
		if (t === "select") { if (bigger()) { drag = { mode: "pan", x: e.clientX, y: e.clientY }; cv.style.cursor = "grabbing"; } draw(); return; }
		if (t === "crop") {
			var c = cur.crop ? M.clampRect(cur.crop, W, H) : null, hh = null;
			if (c) { handles(c).forEach(function (h) { if (Math.abs(h.x - p.x) <= 12 / view.s && Math.abs(h.y - p.y) <= 12 / view.s) hh = h.h; }); if (!hh && p.x > c.x && p.x < c.x + c.w && p.y > c.y && p.y < c.y + c.h) hh = "move"; }
			drag = hh ? { mode: "crop", h: hh, p0: p, c0: c } : { mode: "cropnew", p0: { x: M.clamp(p.x, 0, W), y: M.clamp(p.y, 0, H) } }; return;
		}
		if (t === "text") { textNew(p); return; }
		if (t === "step") { cur.anns.push({ t: "step", x: p.x, y: p.y, n: M.nextStep(cur.anns), r: toolPx("step") / 2, c: S.color }); commit(); hot = cur.anns.length - 1; draw(); return; }
		if (t === "pen" || t === "hl") { temp = { t: t, pts: [p.x, p.y], c: S.color, w: toolPx(t) }; drag = { mode: "draw" }; draw(); return; }
		drag = { mode: "shape", p0: p }; temp = null;
	});
	cv.addEventListener("pointermove", function (e) {
		if (!cur) return;
		if (fingers[e.pointerId]) { fingers[e.pointerId] = { x: e.clientX, y: e.clientY }; if (pinch) { var q2 = pinchOf(), sr = stage.getBoundingClientRect(); if (!q2) return; panBy(q2.x - pinch.x, q2.y - pinch.y); zoomTo(view.s * q2.d / pinch.d, q2.x - sr.left, q2.y - sr.top); pinch = q2; return; } }
		if (drag && drag.mode === "pan") { panBy(e.clientX - drag.x, e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY; return; }
		var p = toImg(e);
		if (!drag && (S.tool === "pen" || S.tool === "hl") && e.pointerType !== "touch") { hover = p; if (!hovRaf) hovRaf = requestAnimationFrame(function () { hovRaf = 0; draw(); }); }
		if (!drag) { var g = e.pointerType === "touch" ? null : space ? null : grabAt(p, e), h0 = hot; if (S.tool !== "crop" && e.pointerType !== "touch") { hot = g ? g.i : -1; if (hot !== h0) draw(); } if (space || S.tool === "hand") cv.style.cursor = "grab"; else if (g) cv.style.cursor = !g.h ? "move" : CUR[g.h] ? CUR[g.h] + "-resize" : "pointer"; else if (S.tool === "select") cv.style.cursor = bigger() ? "grab" : "default"; else if (S.tool === "crop" && cur.crop) { var c = M.clampRect(cur.crop, cur.img.width, cur.img.height), hc = null; handles(c).forEach(function (h) { if (Math.abs(h.x - p.x) <= 12 / view.s && Math.abs(h.y - p.y) <= 12 / view.s) hc = h.h; }); cv.style.cursor = hc ? hc + "-resize" : p.x > c.x && p.x < c.x + c.w && p.y > c.y && p.y < c.y + c.h ? "move" : "crosshair"; } else cv.style.cursor = S.tool === "text" ? "text" : "crosshair"; return; }
		var W = cur.img.width, H = cur.img.height, sw = toolPx("line");
		if (drag.mode === "move") { var dx = p.x - drag.p0.x, dy = p.y - drag.p0.y; if (Math.abs(dx) + Math.abs(dy) > 1 / view.s) drag.moved = true; temp = M.moved(drag.orig, dx, dy); draw(); return; }
		if (drag.mode === "resize") {
			var rx = p.x - drag.p0.x, ry = p.y - drag.p0.y, o = drag.orig; if (Math.abs(rx) + Math.abs(ry) > 1 / view.s) drag.moved = true;
			if (e.shiftKey && /^p/.test(drag.h)) { var far = drag.h === "p0" ? [o.x1, o.y1, o.x0, o.y0] : [o.x0, o.y0, o.x1, o.y1], sn = snapAngle(far[0], far[1], far[2] + rx, far[3] + ry); rx = sn.x - far[2]; ry = sn.y - far[3]; }
			temp = M.resizeAnn(o, drag.h, rx, ry, e.shiftKey); draw(); return;
		}
		if (drag.mode === "draw") { var ev = e.getCoalescedEvents ? e.getCoalescedEvents() : [e]; ev.forEach(function (q) { var pp = toImg(q); temp.pts.push(pp.x, pp.y); }); draw(); return; }
		if (drag.mode === "cropnew") { var r = M.dragRect(drag.p0.x, drag.p0.y, p.x, p.y, M.ratioOf(S.ratio), W, H); if (r.w > 3 && r.h > 3) cur.crop = r; draw(); return; }
		if (drag.mode === "crop") { cur.crop = M.resizeRect(drag.c0, drag.h, p.x - drag.p0.x, p.y - drag.p0.y, W, H, M.ratioOf(S.ratio), 16); draw(); return; }
		if (drag.mode === "shape") {
			var t = S.tool, x0 = drag.p0.x, y0 = drag.p0.y, x1 = p.x, y1 = p.y;
			if (t === "arrow" || t === "line") { if (e.shiftKey) { var q = snapAngle(x0, y0, x1, y1); x1 = q.x; y1 = q.y; } temp = { t: t, x0: x0, y0: y0, x1: x1, y1: y1, c: S.color, w: sw }; }
			else { if (e.shiftKey && (t === "rect" || t === "ellipse")) { var m = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); x1 = x0 + (x1 < x0 ? -m : m); y1 = y0 + (y1 < y0 ? -m : m); } var rr = M.normRect(x0, y0, x1, y1); temp = { t: t, x: rr.x, y: rr.y, ww: rr.w, hh: rr.h }; if (t === "blur" || t === "pix") temp.amt = toolPx(t); else { temp.c = S.color; temp.w = sw; temp.fill = S.fill; } }
			draw();
		}
	});
	function endDrag() {
		if (!drag || !cur) { drag = null; return; } var d = drag; drag = null;
		if (d.mode === "pan") { cv.style.cursor = S.tool === "hand" || space ? "grab" : ""; return; }
		if (d.mode === "move" || d.mode === "resize") { var t = temp, i = d.i; temp = null; if (d.moved) { cur.anns[i] = t; commit(); sel = i; optRow(); draw(); } else { rebuild(); draw(); if (S.tool === "text" && d.mode === "move" && d.orig.t === "text") textEdit(i); } return; }
		if (d.mode === "draw") { var a = temp; temp = null; a.pts = M.thin(a.pts, 1.2 / view.s); cur.anns.push(a); commit(); return; }
		if (d.mode === "crop" || d.mode === "cropnew") { if (cur.crop && (cur.crop.w < 8 || cur.crop.h < 8)) cur.crop = null; commit(); layout(); return; }
		if (d.mode === "shape") { var s = temp; temp = null; if (!s) { draw(); return; } var big = s.x0 != null ? Math.hypot(s.x1 - s.x0, s.y1 - s.y0) > 6 / view.s : s.ww > 4 / view.s && s.hh > 4 / view.s; if (big) { cur.anns.push(s); commit(); hot = cur.anns.length - 1; draw(); } else draw(); }
	}
	/* a stroke the first finger had started is dropped when a second finger lands */
	function dropDrag() { var d = drag; drag = null; temp = null; if (d && /^crop/.test(d.mode)) applySnap(cur, cur.hist[cur.hi]); if (d) { rebuild(); draw(); } }
	function pinchOf() { var k = Object.keys(fingers); if (k.length < 2) return null; var a = fingers[k[0]], b = fingers[k[1]]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
	function up(e) { var two = !!pinch; delete fingers[e.pointerId]; if (two) { pinch = null; return; } endDrag(); }
	cv.addEventListener("pointerleave", function () { if (hover || hot >= 0) { hover = null; if (!drag) hot = -1; draw(); } });
	cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
	/* Space held = the hand, with every tool */
	function setSpace(on) { if (space === on) return; space = on; cv.style.cursor = on ? "grab" : ""; }
	document.addEventListener("keyup", function (e) { if (e.key === " ") setSpace(false); }); window.addEventListener("blur", function () { setSpace(false); });
	cv.addEventListener("dblclick", function (e) { if (!cur || tEd || S.tool === "hand" || S.tool === "crop") return; var p = toImg(e), i = M.hitTop(cur.anns, p.x, p.y, 8 / view.s); if (i >= 0 && cur.anns[i].t === "text") textEdit(i); });

	/* text: a textarea over the picture while typing */
	var tEd = null, ta = $("ss-txt");
	function textNew(p) { tEd = { i: -1, a: { t: "text", x: p.x, y: p.y, s: toolPx("text"), c: S.color, bg: S.tbg, text: "" } }; textShow(); }
	function textEdit(i) { hot = -1; tEd = { i: i, a: JSON.parse(JSON.stringify(cur.anns[i])) }; sel = i; textShow(); }
	function textShow() {
		ta.hidden = false; ta.value = tEd.a.text; textPlace();
		if (tEd.i >= 0) { rebuild(tEd.i); draw(); }
		setTimeout(function () { ta.focus(); }, 0);
	}
	function textPlace() {
		var a = tEd.a, fs = a.s * view.s;
		ta.style.left = (view.ox + (a.x - view.area.x) * view.s) + "px"; ta.style.top = (view.oy + (a.y - view.area.y) * view.s) + "px"; ta.style.fontSize = Math.max(10, fs) + "px"; ta.style.color = a.bg ? (light(a.c) ? "#111" : "#fff") : a.c; ta.style.background = a.bg ? a.c : "rgba(255,255,255,0.12)";
		autoSize();
	}
	function autoSize() { ta.style.width = "1px"; ta.style.height = "1px"; ta.style.width = Math.min(stage.clientWidth - parseFloat(ta.style.left) - 4, ta.scrollWidth + 24) + "px"; ta.style.height = ta.scrollHeight + "px"; }
	ta.addEventListener("input", autoSize);
	ta.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); var i = tEd && tEd.i; tEd = null; ta.hidden = true; rebuild(); draw(); } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); textCommit(); } e.stopPropagation(); });
	/* using the size / colour row while typing keeps the text open, so the change goes to the words being typed */
	ta.addEventListener("blur", function (e) { if (e.relatedTarget && $("ss-optrow").contains(e.relatedTarget)) return; setTimeout(textCommit, 0); });
	function textCommit() {
		if (!tEd || !cur) { tEd = null; ta.hidden = true; return; } var t = tEd; tEd = null; ta.hidden = true; t.a.text = ta.value.replace(/\s+$/, "");
		if (t.i >= 0) { if (t.a.text) cur.anns[t.i] = t.a; else cur.anns.splice(t.i, 1); commit(); } else if (t.a.text) { cur.anns.push(t.a); commit(); } else { rebuild(); draw(); }
	}

	/* ---------- out ---------- */
	function dl(blob, name) { var u = URL.createObjectURL(blob), a = document.createElement("a"); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); }
	segInit("ss-fmt", [["image/png", "PNG"], ["image/jpeg", "JPG"], ["image/webp", "WebP"]], S.fmt, function (v) { S.fmt = v; saveS(); });
	function doCopy() {
		if (!cur) return; textCommit();
		if (D && D.copyImage) { outBlob(cur, "image/png").then(function (b) { return b.arrayBuffer(); }).then(function (ab) { return D.copyImage(ab); }).then(function () { toast("✓ Copied: paste it anywhere"); }, function (e) { toast("Could not copy: " + (e.message || e)); }); return; }
		if (!navigator.clipboard || !window.ClipboardItem) { toast("This browser can't copy pictures: use Download"); return; }
		var p = outBlob(cur, "image/png");
		navigator.clipboard.write([new ClipboardItem({ "image/png": p })]).then(function () { toast("✓ Copied: paste it anywhere with Ctrl+V"); }, function (e) { toast("Could not copy: " + (e.message || e)); });
	}
	/* Save asks where to put the file, unless "always to a folder" is chosen (S.saveTo; the folder's handle is kept in its own small database).
	   In the desktop app the choice is one of its settings. Browsers without a save window (Safari, Firefox, Brave) download, as their own settings say. */
	var FS = !D && !!window.showSaveFilePicker && !!window.showDirectoryPicker, dirH = null, appSave = { ask: true, dir: "" };
	function cfg(mode, fn) { return new Promise(function (ok, no) { var q = indexedDB.open("mes-screenshot-cfg", 1); q.onupgradeneeded = function () { q.result.createObjectStore("kv"); }; q.onerror = function () { no(q.error); }; q.onsuccess = function () { var db = q.result, r = fn(db.transaction("kv", mode).objectStore("kv")); r.onsuccess = function () { db.close(); ok(r.result); }; r.onerror = function () { db.close(); no(r.error); }; }; }); }
	function saveUi() {
		var sel = $("ss-saveto"), b = $("ss-save"), note = $("ss-savenote"), on = D ? !!D.setSave : FS; b.textContent = on ? "💾 Save" : "⬇ Download"; sel.hidden = !on;
		var dir = D ? appSave.dir.split(/[\\/]/).pop() : dirH && dirH.name, ask = D ? appSave.ask : S.saveTo !== "folder" || !dirH;
		sel.innerHTML = ""; [["ask", "Ask me where to save"]].concat(dir ? [["folder", "Always save to “" + dir + "”"]] : [], [["pick", dir ? "Choose another folder…" : "Always save to a folder…"]]).forEach(function (o) { var x = document.createElement("option"); x.value = o[0]; x.textContent = o[1]; sel.appendChild(x); }); sel.value = ask ? "ask" : "folder";
		b.title = !on ? "Download it (Ctrl+S)" : ask ? "Choose where to save it (Ctrl+S)" : "Save it into “" + dir + "” (Ctrl+S). Somewhere else: Ctrl+Alt+Shift+S"; note.hidden = on;
	}
	$("ss-saveto").onchange = function () {
		var v = this.value, bad = function (e) { saveUi(); if (e && e.name !== "AbortError") toast("Could not use that folder: " + (e.message || e)); };
		if (D) { D.setSave(v).then(function (r) { appSave = r; saveUi(); }, bad); return; }
		if (v !== "pick") { S.saveTo = v; saveS(); saveUi(); return; }
		window.showDirectoryPicker({ id: "mes-screenshot", mode: "readwrite", startIn: "pictures" }).then(function (h) { dirH = h; S.saveTo = "folder"; saveS(); saveUi(); toast("Save now puts screenshots straight into “" + h.name + "”"); return cfg("readwrite", function (st) { return st.put(h, "dir"); }); }).catch(bad);
	};
	if (D) { if (D.setSave) D.info().then(function (i) { appSave = { ask: i.askSave !== false, dir: i.saveDir || "" }; saveUi(); }); if (D.onSave) D.onSave(function (r) { appSave = r; saveUi(); }); }
	else if (FS) cfg("readonly", function (st) { return st.get("dir"); }).then(function (h) { dirH = h || null; saveUi(); }).catch(function () {});
	saveUi();
	async function writeTo(h, blob) { var w = await h.createWritable(); await w.write(blob); await w.close(); }
	async function toFolder(name, blob) {
		if ((await dirH.queryPermission({ mode: "readwrite" })) !== "granted" && (await dirH.requestPermission({ mode: "readwrite" })) !== "granted") throw new Error("the browser was not allowed to write into “" + dirH.name + "”");
		var have = []; for await (var n of dirH.keys()) have.push(n); var f = M.freeName(name, have); await writeTo(await dirH.getFileHandle(f, { create: true }), await blob); toast("✓ Saved " + f + " in “" + dirH.name + "”");
	}
	async function toPicked(name, blob) {
		var types = {}; types[S.fmt] = ["." + M.extFor(S.fmt)]; var h = await window.showSaveFilePicker({ id: "mes-screenshot", startIn: "pictures", suggestedName: name, types: [{ description: "Picture", accept: types }] });
		await writeTo(h, await blob); toast("✓ Saved " + h.name);
	}
	function doSave(ask) {
		if (cur && D && D.saveImage) { textCommit(); var s0 = cur, ext = M.extFor(S.fmt); outBlob(s0, S.fmt).then(function (b) { return b.arrayBuffer(); }).then(function (ab) { return D.saveImage(s0.name + "." + ext, ab, ask ? { ask: true } : {}); }).then(function (r) { if (!r || !r.path) return; var u = document.createElement("span"); u.textContent = "✓ Saved " + r.file + " "; var ub = document.createElement("button"); ub.type = "button"; ub.className = "ss-tlink"; ub.textContent = "Show in folder"; ub.onclick = function () { D.reveal(r.path); }; u.appendChild(ub); toast(u, 5000); }, function (e) { toast("Could not save: " + (e.message || e)); }); return; }
		if (!cur) return; textCommit(); var s = cur, name = s.name + "." + M.extFor(S.fmt), blob = outBlob(s, S.fmt);
		if (FS) { blob.catch(function () {}); (!ask && S.saveTo === "folder" && dirH ? toFolder(name, blob) : toPicked(name, blob)).catch(function (e) { if (e && e.name === "AbortError") return; toast(e && e.name === "NotFoundError" ? "That folder is gone. Choose another one next to Save." : "Could not save: " + ((e && e.message) || e), 6000); }); return; }
		blob.then(function (b) { dl(b, name); toast("⬇ Downloaded " + name); }, function (e) { toast(e.message || String(e)); }); }
	$("ss-copy").onclick = doCopy; $("ss-save").onclick = function () { doSave(); };
	/* handoffSend wants the blob ready: open the tab inside the click, fill it when the picture is made */
	function sendTo(page) {
		if (!cur) return; textCommit(); var s = cur;
		if (!I || !I.handoffPut) { toast("Download it, then open it there."); return; }
		var w = null; try { w = window.open("about:blank", "_blank"); } catch (e) {}
		outBlob(s, "image/png").then(function (b) { return I.handoffPut([{ blob: b, name: s.name + ".png", type: "image/png" }]); }).then(function (id) { var url = page + "?handoff=" + encodeURIComponent(id); if (w && !w.closed) { try { w.opener = null; } catch (e) {} w.location.href = url; } else location.href = url; }, function (e) { if (w) w.close(); toast("Could not hand it over: " + (e.message || e)); });
	}
	$("ss-photo").onclick = function () { sendTo("/photo"); }; $("ss-draw").onclick = function () { sendTo("/draw"); };
	$("ss-more").onclick = function () {
		if (!cur) return; textCommit(); var s = cur;
		var go = function () { outBlob(s, "image/png").then(function (b) { return window.MESPhotoPrep.open(b, { title: "Turn, straighten or brighten", done: "Use this picture", mime: "image/png", maxSide: 8192 }); }).then(function (r) { if (!r || !r.canvas || !r.edited) return; s.img = r.canvas; s.anns = []; s.crop = null; s.dirty = true; commit(s); layout(); toast("Done. The marks are now part of the picture (Undo brings them back)."); }); };
		if (window.MESPhotoPrep) go(); else { var sc = document.createElement("script"); sc.src = "/main_js/photo-prep.js?v=3"; sc.onload = go; sc.onerror = function () { toast("Could not load the editor"); }; document.head.appendChild(sc); }
	};
	$("ss-reset").onclick = function () { if (!cur || (!cur.anns.length && !cur.crop)) return; cur.anns = []; cur.crop = null; commit(); layout(); toast("Marks removed (Undo brings them back)"); };

	function hovering() { try { return stage.matches(":hover"); } catch (e) { return false; } }
	document.addEventListener("keydown", function (e) {
		var t = e.target; if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
		if (!cur || $("ss-ed").hidden || document.getElementById("mes-pp")) return;
		var k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
		if (mod && k === "z" && !e.shiftKey) { e.preventDefault(); undo(); return; }
		if (mod && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); redo(); return; }
		if (mod && k === "c") { var sl = window.getSelection && String(window.getSelection()); if (!sl) { e.preventDefault(); doCopy(); } return; }
		if (mod && e.code === "KeyS" && e.altKey === e.shiftKey) { e.preventDefault(); doSave(e.shiftKey); return; } /* Save as = Ctrl / Cmd + Alt + Shift + S; Cmd + Shift + S is the key that takes a picture */
		if (mod || e.altKey) return;
		if (k === "[" || k === "]") { e.preventDefault(); stepTab(k === "]" ? 1 : -1); return; }
		if ((k === "delete" || k === "backspace") && sel >= 0) { e.preventDefault(); delSel(); return; }
		if (k === "escape") { if (sel >= 0) { sel = -1; optRow(); draw(); } else if (S.tool === "crop") setTool("select"); return; }
		if (k === " " && !/^(BUTTON|A|SUMMARY)$/.test(t && t.tagName || "") && (hovering() || bigger())) { e.preventDefault(); setSpace(true); return; }
		if (k === "+" || k === "=") { e.preventDefault(); $("ss-zi").click(); return; } if (k === "-" || k === "_") { e.preventDefault(); $("ss-zo").click(); return; } if (k === "0") { e.preventDefault(); zoomFit(); return; } if (k === "1") { e.preventDefault(); zoomTo(1); return; }
		if (sel >= 0 && /^arrow/.test(k)) { e.preventDefault(); var st = e.shiftKey ? 10 : 1, dx = k === "arrowleft" ? -st : k === "arrowright" ? st : 0, dy = k === "arrowup" ? -st : k === "arrowdown" ? st : 0; cur.anns[sel] = M.moved(cur.anns[sel], dx / view.s, dy / view.s); keepSel(); return; }
		for (var i = 0; i < TOOLS.length; i++) if (TOOLS[i][3] === k) { setTool(TOOLS[i][0]); e.preventDefault(); return; }
	});

	/* Fill window / Full screen for the editor */
	(function panelInit(n) { if (window.MESPanel) { MESPanel.add($("ss-ed"), { bar: $("ss-edtop"), title: "Screenshot", onChange: function () { setTimeout(layout, 30); } }); return; } if (n < 50) setTimeout(function () { panelInit(n + 1); }, 150); })(0);

	$("ss-pin").onclick = function () { if (cur && D && D.pin) outBlob(cur, "image/png").then(function (b) { return b.arrayBuffer(); }).then(function (ab) { D.pin(ab, cur.name); }); };
	/* desktop downloads (filled in desktop.json once the builds are uploaded) */
	if (!D) fetch("/screenshot/desktop.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
		if (!j) return; var row = $("ss-dlrow"), list = [["mac", "⬇ Mac (Apple chip)"], ["macIntel", "⬇ Mac (Intel)"], ["msstore", "Microsoft Store"], ["win", "⬇ Windows"]].filter(function (x) { return j[x[0]]; });
		if (!list.length) return; row.innerHTML = list.map(function (x) { return '<a class="tu-btn tu-btn--primary" data-os="' + x[0] + '" href="' + String(j[x[0]]).replace(/"/g, "") + '" rel="nofollow">' + x[1] + "</a>"; }).join("") + (j.version ? '<span class="tu-note">Version ' + String(j.version).replace(/[<>&]/g, "") + "</span>" : "");
		markMine(row);
	}).catch(function () {});
	/* which download fits this computer: Apple chip or Intel Mac (main_js/mac-chip.js), else the "Which Mac do I have?" help */
	function markMine(row) {
		function go() {
			MESMacChip.detect().then(function (r) {
				var note = $("ss-macnote"), key = r.os === "win" ? "win" : r.os === "mac" && r.chip ? (r.chip === "arm" ? "mac" : "macIntel") : "";
				if (key) { var b = row.querySelector('[data-os="' + key + '"]'); if (b) { b.classList.add("ss-mine"); b.title = "This one fits your computer"; b.insertAdjacentHTML("beforeend", ' <small class="ss-minetag">your ' + (r.os === "win" ? "PC" : "Mac") + "</small>"); } }
				if (note && r.os === "mac") { note.hidden = false; note.innerHTML = r.chip ? "✓ This looks like " + (r.chip === "arm" ? "an <b>Apple-chip Mac</b> (M1, M2, M3, M4…): use <b>Mac (Apple chip)</b>." : "an <b>Intel Mac</b>: use <b>Mac (Intel)</b>.") + " Not sure? See below." : "Your browser doesn't say which kind of Mac this is (Safari hides it). See <b>Which Mac do I have?</b> below."; if (!r.chip) { var h = $("ss-machelp"); if (h) h.open = true; } }
			});
		}
		if (window.MESMacChip) return go(); var sc = document.createElement("script"); sc.src = "/main_js/mac-chip.js?v=1"; sc.onload = go; document.head.appendChild(sc);
	}
	if (D) {
		document.documentElement.classList.add("ss-desktop");
		var bb = document.querySelector('.ss-bigb[data-surf="browser"]'); if (bb) { bb.querySelector("span").textContent = "✂️"; bb.querySelector("b").textContent = "Drag over an area"; var big = bb.parentNode; big.insertBefore(bb, big.firstChild); }
		var hkLabels = function (labels) { [["browser", "area"], ["monitor", "screen"], ["window", "window"]].forEach(function (p) { var b = document.querySelector('.ss-bigb[data-surf="' + p[0] + '"] b'); if (!b) return; var s = b.querySelector("small.ss-hk"), l = labels[p[1]]; if (!l || l === "none") { if (s) s.remove(); return; } if (!s) { s = document.createElement("small"); s.className = "ss-hk"; b.appendChild(s); } s.textContent = l; }); };
		if (D.info) D.info().then(function (i) { hkLabels(i.labels || {}); });
		if (D.onHotkeys) D.onHotkeys(hkLabels);   /* changed in the desktop app's Settings: update at once */
		if (D.onShot) D.onShot(function (ab, name, opts) { fromBlob(new Blob([ab], { type: "image/png" })).then(function (c) { var s = addShot(c, name || null, !(opts && opts.background)); if (S.snd && !(opts && opts.quiet)) shutter(); if (opts && opts.tool) setTool(opts.tool); }); });
		if (D.onCommand) D.onCommand(function (c) { if (c === "close-tab") { if (cur) closeTab(cur); } else if (c === "next-tab") stepTab(1); else if (c === "prev-tab") stepTab(-1); else if (c === "copy") doCopy(); else if (c === "save") doSave(); else if (c === "save-as") doSave(true); else if (c === "undo") undo(); else if (c === "redo") redo(); else if (c === "pin") $("ss-pin").click(); else if (c === "zoom-in") $("ss-zi").click(); else if (c === "zoom-out") $("ss-zo").click(); else if (c === "zoom-fit") zoomFit(); else if (c === "zoom-100") zoomTo(1); else if (c === "noop" && cur) outBlob(cur, "image/png").then(function (b) { return b.arrayBuffer(); }).then(function (ab) { D.pin(ab, cur.name); }); });
	}
	setTool(S.tool);
	loadStored().then(function () {
		if (I && I.handoffReceive && /[?&]handoff=/.test(location.search)) I.handoffReceive().then(function (files) { addFiles(files); });
		if (/[?&]take=(screen|window|tab)/.test(location.search)) toast("Press a button to choose what to capture");
	});
	/* for the MES Screenshot desktop app (and tests): add pictures, switch / close tabs, save / copy the current one */
	window.MESScreenshot = { add: function (src, name) { var p = src instanceof Blob ? fromBlob(src) : typeof src === "string" ? fetch(src).then(function (r) { return r.blob(); }).then(fromBlob) : Promise.resolve(src); return p.then(function (c) { return addShot(c, name || null, true).id; }); },
		current: function () { return cur ? cur.id : null; }, tabs: function () { return S.tabs.slice(); }, open: function (id) { var s = byId(id); if (s) openShot(s); }, close: function (id) { var s = id ? byId(id) : cur; if (s) closeTab(s); }, step: stepTab,
		blob: function (fmt) { return cur ? outBlob(cur, fmt || S.fmt) : Promise.resolve(null); }, name: function () { return cur ? cur.name : ""; }, fmt: function () { return S.fmt; }, copy: function () { doCopy(); }, save: function () { doSave(); }, undo: function () { undo(); }, redo: function () { redo(); } };
	window.MESScreenshotDebug = { refresh: function () { commit(cur); layout(); }, shots: function () { return shots; }, cur: function () { return cur; }, add: function (c, n) { return addShot(c, n, true); }, setTool: setTool, draw: draw, layout: layout, view: function () { return view; }, zoomTo: zoomTo, zoomFit: zoomFit, state: function () { return { sel: sel, hot: hot, drag: drag && drag.mode }; }, outCanvas: function () { return cur && outCanvas(cur); } };
})();
