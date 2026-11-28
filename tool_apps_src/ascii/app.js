/* MES ASCII Camera: camera / photo / video / pasted picture -> live ASCII art (uses /main_js/ascii-art.js = MESAscii). */
(function () {
	"use strict";
	var A = window.MESAscii, $ = function (id) { return document.getElementById(id); };
	if (!$("as")) return;
	var KEY = "mes-ascii:v1";
	var DEF = { cols: 110, set: "standard", custom: " .:mes@", con: 1.2, gam: 1, color: "mono", inv: false, scan: false, glow: 0, font: "ui-monospace, Menlo, Consolas, monospace", mirror: true, cam: "" };
	var S = Object.assign({}, DEF), src = "sample", media = null, stream = null, vid = null, frozen = false, last = null, raf = 0, rec = null, recT = 0;
	var work = document.createElement("canvas"), wctx = work.getContext("2d");

	function load() { try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { /* ignore */ } }
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } }
	function toast(t) { var el = document.querySelector(".tu-toast") || document.body.appendChild(Object.assign(document.createElement("div"), { className: "tu-toast" })); el.textContent = t; el.classList.add("tu-toast--show"); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove("tu-toast--show"); }, 2200); }
	function msg(t) { var m = $("as-msg"); m.hidden = !t; m.textContent = t || ""; }
	function opts() {
		var o = { cols: S.cols, set: S.set === "custom" ? (S.custom && S.custom.length >= 2 ? S.custom : DEF.custom) : S.set, contrast: S.con, gamma: S.gam, invert: S.inv, color: S.color === "paper" ? "mono" : S.color, scanlines: S.scan, glow: S.glow, font: S.font };
		if (S.color === "paper") { o.fg = "#111111"; o.bg = "#ffffff"; }
		return o;
	}

	/* the sample picture: drawn, so it works with no network */
	function sample() {
		var c = document.createElement("canvas"); c.width = 800; c.height = 500; var x = c.getContext("2d");
		var g = x.createLinearGradient(0, 0, 0, 500); g.addColorStop(0, "#0b1a3a"); g.addColorStop(0.6, "#3b5bdb"); g.addColorStop(1, "#f59f00");
		x.fillStyle = g; x.fillRect(0, 0, 800, 500);
		var r = x.createRadialGradient(560, 300, 10, 560, 300, 150); r.addColorStop(0, "#fff7d6"); r.addColorStop(0.5, "#ffd43b"); r.addColorStop(1, "rgba(255,170,0,0)");
		x.fillStyle = r; x.beginPath(); x.arc(560, 300, 150, 0, 7); x.fill();
		x.fillStyle = "#101828"; x.beginPath(); x.moveTo(0, 500); x.lineTo(160, 300); x.lineTo(300, 420); x.lineTo(430, 260); x.lineTo(640, 500); x.fill();
		x.fillStyle = "#ffffff"; x.font = "bold 150px Arial, sans-serif"; x.textAlign = "left"; x.fillText("MES", 40, 170);
		x.fillStyle = "#e9ecef"; x.font = "40px Arial, sans-serif"; x.fillText("ASCII camera", 48, 225);
		return c;
	}

	/* draw the current source into the work canvas (mirrored for the camera), max 640 px wide */
	function grab() {
		var el = media; if (!el) return null;
		var w = el.videoWidth || el.naturalWidth || el.width, h = el.videoHeight || el.naturalHeight || el.height;
		if (!w || !h) return null;
		var sc = Math.min(1, 640 / w), W = Math.max(1, Math.round(w * sc)), H = Math.max(1, Math.round(h * sc));
		if (work.width !== W || work.height !== H) { work.width = W; work.height = H; }
		wctx.save();
		if (src === "cam" && S.mirror) { wctx.translate(W, 0); wctx.scale(-1, 1); }
		wctx.drawImage(el, 0, 0, W, H);
		wctx.restore();
		return work;
	}
	function render() {
		var cv = $("as-cv"), stage = $("as-stage");
		if (!A) { msg("The ASCII drawing script did not load. Reload the page."); return; }
		var w = grab(); if (!w) return;
		var o = opts(), g = A.grid(w, o), dpr = Math.min(2, window.devicePixelRatio || 1);
		var fill = $("as-view").classList.contains("mes-pfill");
		var boxW = stage.clientWidth || 600, boxH = fill ? stage.clientHeight : 0;
		var cssW = boxW, cssH = boxW * (g.rows * 2) / g.cols;   // each cell twice as tall as it is wide
		if (fill && boxH && cssH > boxH) { cssH = boxH; cssW = boxH * g.cols / (g.rows * 2); }
		var W = Math.round(cssW * dpr), H = Math.round(cssH * dpr);
		if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
		cv.style.width = Math.round(cssW) + "px"; cv.style.height = Math.round(cssH) + "px";
		A.draw(cv.getContext("2d"), g, o);
		last = g;
	}
	function loop() {
		cancelAnimationFrame(raf);
		if ((src === "cam" || src === "video") && !frozen) { render(); raf = requestAnimationFrame(loop); }
	}
	var rT = 0;
	function redraw() { clearTimeout(rT); if (src === "cam" || src === "video") { if (frozen) render(); return; } rT = setTimeout(render, 10); }

	/* ---------- sources ---------- */
	function stopCam() { if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; } }
	function setSrc(v) {
		[].forEach.call($("as-srcseg").children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === v)); });
		$("as-camrow").hidden = v !== "cam";
		if (v !== "cam") stopCam();
		if (vid && v !== "video" && v !== "cam") { vid.pause(); }
		frozen = false; $("as-freeze").textContent = "⏸ Freeze";
		msg("");
		src = v;
		if (v === "sample") { media = sample(); $("as-stat").textContent = "Sample picture"; render(); }
		else if (v === "photo") $("as-file").click();
		else if (v === "video") $("as-vfile").click();
		else if (v === "cam") startCam();
	}
	function startCam() {
		if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg("This browser cannot use a camera here. Try Chrome, Edge, Firefox or Safari on https."); return; }
		stopCam();
		msg("Waiting for the camera… allow it in the browser's question.");
		var c = S.cam ? { deviceId: { exact: S.cam }, width: { ideal: 1280 }, height: { ideal: 720 } } : { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } };
		navigator.mediaDevices.getUserMedia({ video: c, audio: false }).then(function (st) {
			if (src !== "cam") { st.getTracks().forEach(function (t) { t.stop(); }); return; }
			stream = st;
			if (!vid) { vid = document.createElement("video"); vid.muted = true; vid.playsInline = true; vid.setAttribute("playsinline", ""); }
			vid.loop = false; vid.srcObject = st; vid.play().catch(function () { /* ignore */ });
			media = vid;
			var tr = st.getVideoTracks()[0]; $("as-stat").textContent = "Camera: " + (tr && tr.label || "on");
			msg("");
			fillCams();
			vid.onloadedmetadata = function () { loop(); };
			loop();
		}).catch(function (e) {
			if (S.cam && e && e.name === "OverconstrainedError") { S.cam = ""; save(); startCam(); return; }
			msg(e && e.name === "NotAllowedError" ? "The camera is blocked. Allow it with the camera icon in the address bar, then press Camera again." : e && e.name === "NotFoundError" ? "No camera was found." : "Could not start the camera: " + (e && e.message || e));
		});
	}
	function fillCams() {
		if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
		navigator.mediaDevices.enumerateDevices().then(function (list) {
			var sel = $("as-camsel"), cams = list.filter(function (d) { return d.kind === "videoinput"; });
			var cur = stream && stream.getVideoTracks()[0] && stream.getVideoTracks()[0].getSettings().deviceId;
			sel.innerHTML = "";
			cams.forEach(function (d, i) { var o = document.createElement("option"); o.value = d.deviceId; o.textContent = d.label || ("Camera " + (i + 1)); if (d.deviceId === cur) o.selected = true; sel.appendChild(o); });
		});
	}
	function openFile(f) {
		if (!f) return;
		if (/^video\//.test(f.type) || /\.(mp4|webm|mov|m4v|ogv|mkv)$/i.test(f.name)) {
			stopCam(); src = "video";
			[].forEach.call($("as-srcseg").children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === "video")); });
			$("as-camrow").hidden = true;
			if (!vid) { vid = document.createElement("video"); vid.muted = true; vid.playsInline = true; vid.setAttribute("playsinline", ""); }
			vid.srcObject = null; vid.src = URL.createObjectURL(f); vid.loop = true;
			vid.play().catch(function () { msg("Press play: click the picture."); });
			media = vid; $("as-stat").textContent = "Video: " + f.name; msg("");
			vid.onloadeddata = function () { loop(); };
			return;
		}
		if (!/^image\//.test(f.type) && !/\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i.test(f.name)) { toast("That is not a picture or video file."); return; }
		var img = new Image();
		img.onload = function () {
			stopCam(); src = "photo"; media = img;
			[].forEach.call($("as-srcseg").children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === "photo")); });
			$("as-camrow").hidden = true;
			$("as-stat").textContent = "Photo: " + (f.name || "pasted picture"); msg(""); render();
		};
		img.onerror = function () { toast("This browser could not open that picture."); };
		img.src = URL.createObjectURL(f);
	}

	/* ---------- outputs ---------- */
	function hiCanvas() {
		// a sharp copy: 9 px per character across (max 4000 px wide)
		if (!last) return null;
		var cw = Math.max(4, Math.min(9, Math.floor(4000 / last.cols))), c = document.createElement("canvas");
		c.width = last.cols * cw; c.height = last.rows * cw * 2;
		A.draw(c.getContext("2d"), last, opts());
		return c;
	}
	function dl(blob, name) { var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000); }
	function copy(t, m) {
		if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { toast(m); }, fb); else fb();
		function fb() { var ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); toast(m); } catch (e) { toast("Copy failed: use See the text below."); } ta.remove(); }
	}
	function text() { return last ? A.text(last).replace(/ +$/gm, "") : ""; }
	function toggleRec() {
		if (rec) { rec.stop(); return; }
		var cv = $("as-cv");
		if (!cv.captureStream || !window.MediaRecorder) { toast("This browser cannot record the picture."); return; }
		var types = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"], type = "";
		for (var i = 0; i < types.length; i++) if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(types[i])) { type = types[i]; break; }
		var st = cv.captureStream(30), chunks = [];
		try { rec = new MediaRecorder(st, type ? { mimeType: type, videoBitsPerSecond: 4e6 } : {}); } catch (e) { toast("Could not start recording."); return; }
		rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
		rec.onstop = function () {
			clearInterval(recT); $("as-rect").hidden = true; $("as-rec").textContent = "⏺ Record video"; $("as-rec").classList.remove("is-rec");
			var mt = rec.mimeType || type || "video/webm"; rec = null;
			if (chunks.length) dl(new Blob(chunks, { type: mt }), "ascii-" + Date.now() + (/mp4/.test(mt) ? ".mp4" : ".webm"));
		};
		var t0 = Date.now(); rec.start(500);
		$("as-rec").textContent = "⏹ Stop recording"; $("as-rec").classList.add("is-rec"); $("as-rect").hidden = false;
		recT = setInterval(function () {
			var s = Math.floor((Date.now() - t0) / 1000); $("as-rect").textContent = "● " + s + " s (max 60)";
			if (src !== "cam" && src !== "video") render();   // a still picture: keep frames coming
			if (s >= 60 && rec) rec.stop();
		}, 250);
		if (src !== "cam" && src !== "video") toast("Recording a still picture. Change the settings while it records for motion.");
	}

	/* ---------- controls ---------- */
	function paint() {
		$("as-cols").value = S.cols; $("as-cols-o").textContent = S.cols;
		$("as-set").value = S.set; $("as-custom").hidden = S.set !== "custom"; $("as-custom").value = S.custom;
		$("as-con").value = S.con; $("as-con-o").textContent = Number(S.con).toFixed(2);
		$("as-gam").value = S.gam; $("as-gam-o").textContent = Number(S.gam).toFixed(2);
		$("as-glow").value = S.glow; $("as-glow-o").textContent = Math.round(S.glow * 100) + "%";
		$("as-inv").checked = !!S.inv; $("as-scan").checked = !!S.scan; $("as-mirror").checked = !!S.mirror;
		$("as-font").value = S.font;
		[].forEach.call($("as-color").children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === S.color)); });
		var pre = $("as-pre"); if (pre.closest("details").open) pre.textContent = text();
	}
	function on(id, ev, fn) { $(id).addEventListener(ev, fn); }
	function init() {
		load();
		var nums = { "as-cols": "cols", "as-con": "con", "as-gam": "gam", "as-glow": "glow" };
		Object.keys(nums).forEach(function (id) { on(id, "input", function () { S[nums[id]] = Number(this.value); paint(); redraw(); save(); }); });
		on("as-set", "change", function () { S.set = this.value; paint(); redraw(); save(); });
		on("as-custom", "input", function () { S.custom = this.value; redraw(); save(); });
		on("as-font", "change", function () { S.font = this.value; redraw(); save(); });
		on("as-inv", "change", function () { S.inv = this.checked; redraw(); save(); });
		on("as-scan", "change", function () { S.scan = this.checked; redraw(); save(); });
		on("as-mirror", "change", function () { S.mirror = this.checked; redraw(); save(); });
		on("as-color", "click", function (e) { var b = e.target.closest("button[data-v]"); if (!b) return; S.color = b.dataset.v; paint(); redraw(); save(); });
		on("as-srcseg", "click", function (e) { var b = e.target.closest("button[data-v]"); if (b) setSrc(b.dataset.v); });
		on("as-camsel", "change", function () { S.cam = this.value; save(); startCam(); });
		on("as-freeze", "click", function () { frozen = !frozen; this.textContent = frozen ? "▶ Live" : "⏸ Freeze"; if (vid) { if (frozen) vid.pause(); else vid.play().catch(function () {}); } loop(); });
		on("as-file", "change", function () { openFile(this.files[0]); this.value = ""; });
		on("as-vfile", "change", function () { openFile(this.files[0]); this.value = ""; });
		on("as-cv", "click", function () { if (src === "video" && vid) { if (vid.paused) { vid.play().catch(function () {}); frozen = false; loop(); } else { vid.pause(); frozen = true; } } });
		on("as-reset", "click", function () { var cam = S.cam; S = Object.assign({}, DEF, { cam: cam }); paint(); redraw(); save(); });
		on("as-copy", "click", function () { copy(text(), "ASCII art copied. Paste it where a monospace font is used."); });
		on("as-html", "click", function () { if (last) copy(A.html(last, opts()), "HTML copied"); });
		on("as-txt", "click", function () { if (last) dl(new Blob([text() + "\n"], { type: "text/plain;charset=utf-8" }), "ascii-art.txt"); });
		on("as-png", "click", function () { var c = hiCanvas(); if (c) c.toBlob(function (b) { if (b) dl(b, "ascii-art.png"); }, "image/png"); });
		on("as-rec", "click", toggleRec);
		$("as-pre").closest("details").addEventListener("toggle", paint);
		var card = document.querySelector("#as .as-src"), view = $("as-view");
		[card, view].forEach(function (el) {
			el.addEventListener("dragover", function (e) { e.preventDefault(); el.classList.add("is-over"); });
			el.addEventListener("dragleave", function () { el.classList.remove("is-over"); });
			el.addEventListener("drop", function (e) { e.preventDefault(); el.classList.remove("is-over"); var f = e.dataTransfer && e.dataTransfer.files[0]; if (f) openFile(f); });
		});
		document.addEventListener("paste", function (e) {
			var t = e.target; if (t && (/^(INPUT|TEXTAREA)$/.test(t.tagName) || t.isContentEditable)) return;
			var items = (e.clipboardData && e.clipboardData.items) || [];
			for (var i = 0; i < items.length; i++) if (items[i].kind === "file" && /^image\//.test(items[i].type)) { openFile(items[i].getAsFile()); e.preventDefault(); return; }
		});
		window.addEventListener("resize", redraw);
		if (window.ResizeObserver) new ResizeObserver(function () { redraw(); }).observe($("as-stage"));
		function addPanel() { if (window.MESPanel && !addPanel.done) { addPanel.done = 1; MESPanel.add(view, { bar: $("as-vbtns"), onChange: function () { setTimeout(render, 40); } }); } }
		addPanel(); if (!addPanel.done) window.addEventListener("load", addPanel);
		document.addEventListener("visibilitychange", function () { if (!document.hidden) loop(); });
		paint();
		setSrc("sample");
		window.MESAsciiCamDebug = { state: S, render: render, open: openFile, last: function () { return last; } };
	}
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
