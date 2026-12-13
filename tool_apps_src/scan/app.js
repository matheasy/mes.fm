/* MES Document Scanner (mes.fm/scan): camera or photos -> find the paper -> flatten -> look -> PDF / pictures / text.
   Maths in lib.js (MESScan). Everything runs here; nothing is uploaded. The current scan is kept in IndexedDB "mes-scan".
   Hooks for the app build: window.MESAppSave(blob, name) and window.MESAppSaveAll([{blob, name}]) replace downloads. */
(function () {
	"use strict";
	var S = window.MESScan, root = document.getElementById("sc"); if (!S || !root) return;
	var PDFLIB = "https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js", PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/", TESS = "https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js";
	var MAXSRC = 2600, KEY = "mes-scan:v1";
	var LANGS = [["eng", "English"], ["spa", "Español"], ["fra", "Français"], ["deu", "Deutsch"], ["ita", "Italiano"], ["por", "Português"], ["nld", "Nederlands"], ["pol", "Polski"], ["tur", "Türkçe"], ["vie", "Tiếng Việt"], ["ind", "Bahasa Indonesia"], ["rus", "Русский"], ["ukr", "Українська"], ["ara", "العربية"], ["fas", "فارسی"], ["hin", "हिन्दी"], ["chi_sim", "中文 (简体)"], ["chi_tra", "中文 (繁體)"], ["jpn", "日本語"], ["kor", "한국어"], ["tha", "ไทย"]];
	var QUAL = { small: [1600, 0.72], normal: [2200, 0.82], best: [3000, 0.9] };
	function $(id) { return document.getElementById(id); }
	function canvas(w, h) { var c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
	function toBlob(c, type, q) { return new Promise(function (ok) { c.toBlob(ok, type, q); }); }
	function loadScript(src) { return new Promise(function (ok, no) { var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = function () { no(new Error("Could not load " + src.split("/")[2] + ". Check the internet connection.")); }; document.head.appendChild(s); }); }
	var libP = {}; function lib(url, name) { return libP[url] || (libP[url] = loadScript(url).then(function () { return window[name]; }, function (e) { libP[url] = null; throw e; })); }
	function toast(t, ms) { var x = document.createElement("div"); x.className = "tu-toast sc-toast"; x.textContent = t; document.body.appendChild(x); setTimeout(function () { x.remove(); }, ms || 2600); }
	var st = {}; try { st = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) {}
	function saveSt() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }
	var pages = [], docName = "", uid = 0;

	/* ---------- pages ---------- */
	function newPage(src, quad) { return { id: "p" + Date.now().toString(36) + (uid++), src: src, quad: quad || S.fullQuad(src.width, src.height), found: !!quad, rot: 0, look: st.look || "auto", br: 0, ct: 0, bw: 50, straight: st.straight !== false, angle: null }; }
	function detect(src) {
		var k = 360 / Math.max(src.width, src.height), w = Math.max(8, Math.round(src.width * k)), h = Math.max(8, Math.round(src.height * k)), c = canvas(w, h), x = c.getContext("2d");
		x.drawImage(src, 0, 0, w, h);
		var q = S.findPage(S.gray(x.getImageData(0, 0, w, h).data, w * h), w, h);
		return q ? q.map(function (p) { return [p[0] / k, p[1] / k]; }) : null;
	}
	function srcData(pg) { if (!pg._sd) pg._sd = pg.src.getContext("2d").getImageData(0, 0, pg.src.width, pg.src.height).data; return pg._sd; }
	/* the finished page as a canvas, at most maxSide on its long side */
	function render(pg, maxSide) {
		var o = S.outSize(pg.quad, maxSide), d = S.warp(srcData(pg), pg.src.width, pg.src.height, pg.quad, o.w, o.h);
		S.filter(d, o.w, o.h, pg.look, { bright: pg.br, contrast: pg.ct, bwLevel: pg.bw });
		var c = canvas(o.w, o.h), x = c.getContext("2d"), im = x.createImageData(o.w, o.h); im.data.set(d); x.putImageData(im, 0, 0);
		if (pg.straight) {
			if (pg.angle == null) { var k = Math.min(1, 900 / Math.max(o.w, o.h)), sw = Math.round(o.w * k), sh = Math.round(o.h * k), sc = canvas(sw, sh), sx = sc.getContext("2d"); sx.drawImage(c, 0, 0, sw, sh); var t = S.textAngle(S.gray(sx.getImageData(0, 0, sw, sh).data, sw * sh), sw, sh); pg.angle = t.angle; pg.sideways = t.sideways; }
			if (Math.abs(pg.angle) >= 0.3) { var r = canvas(o.w, o.h), rx = r.getContext("2d"); rx.fillStyle = "#fff"; rx.fillRect(0, 0, o.w, o.h); rx.translate(o.w / 2, o.h / 2); rx.rotate(-pg.angle * Math.PI / 180); rx.drawImage(c, -o.w / 2, -o.h / 2); c = r; }
		}
		return turn(c, pg.rot);
	}
	function turn(c, r) { r = ((r % 4) + 4) % 4; if (!r) return c; var o = r % 2 ? canvas(c.height, c.width) : canvas(c.width, c.height), x = o.getContext("2d"); x.translate(o.width / 2, o.height / 2); x.rotate(r * Math.PI / 2); x.drawImage(c, -c.width / 2, -c.height / 2); return o; }
	function thumb(pg) { var c = render(pg, 420); pg.thumb = c.toDataURL("image/jpeg", 0.8); pg.tw = c.width; pg.th = c.height; }
	function loadImage(file) {
		var p = window.createImageBitmap ? createImageBitmap(file, { imageOrientation: "from-image" }) : Promise.reject();
		return p.catch(function () { return new Promise(function (ok, no) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { no(new Error("Could not open " + (file.name || "the picture") + ". HEIC photos only open in Safari: choose JPEG / “Most compatible” in the camera settings.")); }; im.src = URL.createObjectURL(file); }); })
			.then(function (bmp) { var w = bmp.width, h = bmp.height, k = Math.min(1, MAXSRC / Math.max(w, h)), c = canvas(w * k, h * k); c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height); if (bmp.close) bmp.close(); return c; });
	}
	function addCanvas(c, openIt) { var pg = newPage(c, detect(c)); pages.push(pg); thumb(pg); show(); save(); if (openIt) openEdit(pages.length - 1); return pg; }
	var rev = 0;
	function isPdf(f) { return f.type === "application/pdf" || /\.pdf$/i.test(f.name || ""); }
	/* a PDF's pages come in as pictures (pdf.js), as they are: whole page, look "Original", no straightening (2026-12-13) */
	function addPdf(src, name) {
		progress(0, "Opening " + (name || "the PDF") + "…");
		return (src.arrayBuffer ? src.arrayBuffer() : Promise.resolve(src)).then(function (buf) {
			return lib(PDFJS + "pdf.min.js", "pdfjsLib").then(function (P) {
				P.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.js";
				return P.getDocument({ data: new Uint8Array(buf) }).promise;
			});
		}).then(function (pdf) {
			var n = pdf.numPages, chain = Promise.resolve();
			if (n > 200) { toast("This PDF has " + n + " pages: the first 200 are opened.", 6000); n = 200; }
			for (var i = 1; i <= n; i++) (function (i) { chain = chain.then(function () { return pdf.getPage(i).then(function (pp) {
				var v0 = pp.getViewport({ scale: 1 }), k = Math.min(3, MAXSRC / Math.max(v0.width, v0.height)), v = pp.getViewport({ scale: k }), c = canvas(v.width, v.height), x = c.getContext("2d");
				x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
				return pp.render({ canvasContext: x, viewport: v }).promise.then(function () { var pg = newPage(c, null); pg.look = "original"; pg.straight = false; pg.angle = 0; pages.push(pg); thumb(pg); progress(i / n); });
			}); }); })(i);
			return chain.then(function () { if (pdf.destroy) pdf.destroy(); show(); save(); });
		}).catch(function (e) { toast("Could not open " + (name || "the PDF") + ": " + ((e && e.message) || e), 6000); }).then(function () { progress(); });
	}
	function addFiles(list) {
		var all = Array.prototype.slice.call(list || []), pdfs = all.filter(isPdf);
		var files = all.filter(function (f) { return !isPdf(f) && (/^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif|gif|bmp|avif)$/i.test(f.name || "")); });
		if (pdfs.length) return pdfs.reduce(function (pr, f) { return pr.then(function () { return addPdf(f, f.name); }); }, Promise.resolve()).then(function () { return files.length ? addFiles(files) : null; });
		if (!files.length) { toast("Choose photos (JPG, PNG, WebP…) or a PDF."); return Promise.resolve(); }
		progress(0, "Opening " + files.length + " picture" + (files.length > 1 ? "s" : "") + "…");
		var chain = Promise.resolve();
		files.forEach(function (f, i) { chain = chain.then(function () { return loadImage(f).then(function (c) { addCanvas(c); progress((i + 1) / files.length); }); }).catch(function (e) { toast(e.message || String(e), 5000); }); });
		return chain.then(function () { progress(); if (files.length === 1 && pages.length === 1) openEdit(0); });
	}

	/* ---------- the list ---------- */
	function show() {
		var any = pages.length > 0;
		$("sc-doc").hidden = !any; $("sc-out").hidden = !any; root.classList.toggle("sc-has", any);
		if (!docName) docName = S.scanName(); $("sc-name").value = docName;
		$("sc-count").textContent = pages.length + (pages.length === 1 ? " page" : " pages");
		var L = $("sc-pages");
		L.innerHTML = pages.map(function (pg, i) {
			return '<div class="sc-pg" data-i="' + i + '"><button type="button" class="sc-pgimg" data-act="edit" aria-label="Edit page ' + (i + 1) + '"><img alt="" src="' + pg.thumb + '"' + (pg.tw ? ' width="' + pg.tw + '" height="' + pg.th + '"' : "") + '></button>' +
				'<div class="sc-pgbar"><span class="sc-grip" title="Drag to move" aria-hidden="true">⠿</span><b>' + (i + 1) + '</b>' +
				'<button type="button" data-act="left" aria-label="Move earlier"' + (i ? "" : " disabled") + '>◀</button><button type="button" data-act="right" aria-label="Move later"' + (i < pages.length - 1 ? "" : " disabled") + '>▶</button>' +
				'<button type="button" data-act="rot" aria-label="Turn">↻</button><button type="button" data-act="del" aria-label="Delete page ' + (i + 1) + '">🗑</button></div>' +
				(pg.found ? "" : '<span class="sc-pgwarn" title="No paper edges found: the whole picture is used. Tap to set the corners.">⚠ corners</span>') + "</div>";
		}).join("");
		paintLooks($("sc-alllook"), allLook(), true);
	}
	function allLook() { var l = pages.length ? pages[0].look : st.look || "auto"; return pages.every(function (p) { return p.look === l; }) ? l : ""; }
	function paintLooks(box, cur, all) {
		box.innerHTML = S.FILTERS.map(function (f) { return '<button type="button" data-look="' + f[0] + '" aria-pressed="' + (f[0] === cur) + '">' + f[1] + "</button>"; }).join("") + (all ? "" : "");
	}
	$("sc-pages").addEventListener("click", function (e) {
		var b = e.target.closest("[data-act]"); if (!b || dragged) return; var i = +b.closest(".sc-pg").dataset.i, a = b.dataset.act;
		if (a === "edit") openEdit(i);
		else if (a === "del") { var gone = pages.splice(i, 1)[0]; show(); save(); undoToast("Page deleted.", function () { pages.splice(i, 0, gone); show(); save(); }); }
		else if (a === "rot") { pages[i].rot = (pages[i].rot + 1) % 4; thumb(pages[i]); show(); save(); }
		else if (a === "left" || a === "right") { pages = S.move(pages, i, a === "left" ? i - 1 : i + 1); show(); save(); }
	});
	function undoToast(t, fn) { var x = document.createElement("div"); x.className = "tu-toast sc-toast"; x.innerHTML = t + ' <button type="button">Undo</button>'; x.querySelector("button").onclick = function () { fn(); x.remove(); }; document.body.appendChild(x); setTimeout(function () { x.remove(); }, 6000); }
	/* drag to reorder: mouse at once, finger after a short hold */
	var dragged = false;
	(function () {
		var L = $("sc-pages"), drag = null, holdT = 0;
		L.addEventListener("pointerdown", function (e) {
			var card = e.target.closest(".sc-pg"); if (!card || e.target.closest("button:not(.sc-pgimg)")) return;
			var start = { x: e.clientX, y: e.clientY, id: e.pointerId, card: card, i: +card.dataset.i, touch: e.pointerType !== "mouse" };
			drag = start; dragged = false;
			if (start.touch) holdT = setTimeout(function () { if (drag === start) begin(e); }, 260); else if (e.target.closest(".sc-grip")) begin(e);
		});
		function begin(e) { if (!drag || drag.on) return; drag.on = true; dragged = true; drag.card.classList.add("sc-drag"); try { L.setPointerCapture(drag.id); } catch (er) {} if (navigator.vibrate) navigator.vibrate(15); }
		L.addEventListener("pointermove", function (e) {
			if (!drag || e.pointerId !== drag.id) return;
			var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
			if (!drag.on) { if (drag.touch) { if (Math.hypot(dx, dy) > 10) { clearTimeout(holdT); drag = null; } return; } if (Math.hypot(dx, dy) > 8) begin(e); else return; }
			e.preventDefault(); drag.card.style.transform = "translate(" + dx + "px," + dy + "px)";
			var best = -1, bd = 1e9; L.querySelectorAll(".sc-pg").forEach(function (c) { if (c === drag.card) return; var r = c.getBoundingClientRect(), d = Math.hypot(r.left + r.width / 2 - e.clientX, r.top + r.height / 2 - e.clientY); if (d < bd) { bd = d; best = +c.dataset.i; } });
			L.querySelectorAll(".sc-pg").forEach(function (c) { c.classList.toggle("sc-over", +c.dataset.i === best); }); drag.to = best;
		});
		function end() {
			clearTimeout(holdT); if (!drag) return; var d = drag; drag = null;
			if (d.on) { d.card.style.transform = ""; if (d.to >= 0 && d.to !== d.i) { pages = S.move(pages, d.i, d.to); save(); } show(); setTimeout(function () { dragged = false; }, 50); }
		}
		L.addEventListener("pointerup", end); L.addEventListener("pointercancel", end);
		L.addEventListener("contextmenu", function (e) { if (e.target.closest(".sc-pg")) e.preventDefault(); });
	})();
	$("sc-alllook").addEventListener("click", function (e) {
		var b = e.target.closest("[data-look]"); if (!b) return; st.look = b.dataset.look; saveSt();
		progress(0, "Changing every page…"); var i = 0;
		(function next() { if (i >= pages.length) { progress(); show(); save(); return; } pages[i].look = st.look; thumb(pages[i]); i++; progress(i / pages.length); setTimeout(next, 0); })();
	});
	$("sc-name").addEventListener("input", function () { docName = this.value; save(); });

	/* ---------- keep the scan in this browser ---------- */
	function idb() { return new Promise(function (ok, no) { if (!window.indexedDB) return no(new Error("no IndexedDB")); var r = indexedDB.open("mes-scan", 1); r.onupgradeneeded = function () { r.result.createObjectStore("kv"); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; }); }
	function kv(mode, fn) { return idb().then(function (db) { return new Promise(function (ok, no) { var t = db.transaction("kv", mode), out = fn(t.objectStore("kv")); t.oncomplete = function () { db.close(); ok(out && out.result !== undefined ? out.result : out); }; t.onerror = function () { db.close(); no(t.error); }; }); }); }
	var saveT = 0;
	function save() {
		rev++; if (window.MESScanChanged) window.MESScanChanged();
		clearTimeout(saveT); saveT = setTimeout(function () {
			if (!pages.length) { kv("readwrite", function (s) { s.delete("doc"); }).catch(function () {}); return; }
			Promise.all(pages.map(function (pg) { return pg.blob ? Promise.resolve(pg.blob) : toBlob(pg.src, "image/jpeg", 0.92).then(function (b) { pg.blob = b; return b; }); })).then(function (blobs) {
				var doc = { name: docName, t: Date.now(), pages: pages.map(function (pg, i) { return { blob: blobs[i], quad: pg.quad, found: pg.found, rot: pg.rot, look: pg.look, br: pg.br, ct: pg.ct, bw: pg.bw, straight: pg.straight }; }) };
				return kv("readwrite", function (s) { s.put(doc, "doc"); });
			}).catch(function () {});
		}, 700);
	}
	function restore(doc) {
		progress(0, "Opening your scan…"); var i = 0; pages = []; docName = doc.name || "";
		var chain = Promise.resolve();
		doc.pages.forEach(function (d) { chain = chain.then(function () { return loadImage(d.blob).then(function (c) { var pg = newPage(c, null); pg.blob = d.blob; ["quad", "found", "rot", "look", "br", "ct", "bw", "straight"].forEach(function (k) { if (d[k] != null) pg[k] = d[k]; }); thumb(pg); pages.push(pg); progress(++i / doc.pages.length); }); }); });
		return chain.then(function () { progress(); show(); }, function () { progress(); show(); });
	}
	kv("readonly", function (s) { return s.get("doc"); }).then(function (doc) {
		if (!doc || !doc.pages || !doc.pages.length || pages.length) return;
		$("sc-restore-t").textContent = "Your last scan is still here: “" + (doc.name || "Scan") + "”, " + doc.pages.length + (doc.pages.length === 1 ? " page." : " pages.");
		$("sc-restore").hidden = false;
		$("sc-restore-y").onclick = function () { $("sc-restore").hidden = true; restore(doc); };
		$("sc-restore-n").onclick = function () { $("sc-restore").hidden = true; kv("readwrite", function (s) { s.delete("doc"); }).catch(function () {}); };
	}).catch(function () {});
	$("sc-clear").addEventListener("click", function () {
		if (!pages.length || !confirm("Delete these " + pages.length + " pages and start a new scan?")) return;
		pages = []; docName = ""; show(); save(); $("sc-textbox").hidden = true; if (window.MESScanUnlink) window.MESScanUnlink();
	});

	/* ---------- camera ---------- */
	var cam = null;
	function camSupported() { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && window.isSecureContext !== false; }
	function openCamera() {
		if (!camSupported()) { $("sc-snap").click(); return; }
		var box = $("sc-cam"); box.hidden = false; document.body.classList.add("sc-camon"); $("sc-autoshot").checked = !!st.auto;
		cam = { shots: 0, devs: [], facing: st.facing || "environment", hist: [], quad: null };
		history.pushState({ scCam: 1 }, ""); startStream();
	}
	function startStream() {
		if (!cam) return; stopStream();
		var want = { video: { facingMode: { ideal: cam.facing }, width: { ideal: 3840 }, height: { ideal: 2160 } }, audio: false };
		if (cam.deviceId) want.video = { deviceId: { exact: cam.deviceId }, width: { ideal: 3840 }, height: { ideal: 2160 } };
		navigator.mediaDevices.getUserMedia(want).then(function (s) {
			if (!cam) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
			cam.stream = s; var v = $("sc-video"); v.srcObject = s; v.play().catch(function () {});
			var tr = s.getVideoTracks()[0], caps = tr && tr.getCapabilities ? tr.getCapabilities() : {};
			$("sc-torch").hidden = !caps.torch; cam.track = tr;
			if (window.ImageCapture) try { cam.ic = new ImageCapture(tr); } catch (e) { cam.ic = null; }
			navigator.mediaDevices.enumerateDevices().then(function (ds) { cam.devs = ds.filter(function (d) { return d.kind === "videoinput"; }); $("sc-flip").hidden = cam.devs.length < 2; }).catch(function () {});
			loop();
		}).catch(function (e) {
			closeCamera(true);
			var m = /NotAllowed|Permission/i.test(e && e.name) ? "The camera was not allowed. Allow it in the browser's site settings, or use Choose photos." : "No camera could be started (" + (e && e.name || e) + ").";
			toast(m, 6000); $("sc-snap").click();
		});
	}
	function stopStream() { if (cam && cam.stream) { cam.stream.getTracks().forEach(function (t) { t.stop(); }); cam.stream = null; } clearTimeout(cam && cam.loopT); }
	function closeCamera(noBack) {
		if (!cam) return; stopStream(); cam = null; $("sc-cam").hidden = true; document.body.classList.remove("sc-camon");
		var lv = $("sc-live"); lv.getContext("2d").clearRect(0, 0, lv.width, lv.height);
		if (!noBack && history.state && history.state.scCam) history.back();
	}
	window.addEventListener("popstate", function () { if (cam) closeCamera(true); else if (ed) closeEdit(false, true); });
	/* where the video is drawn inside its box (object-fit: contain) */
	function videoRect() { var v = $("sc-video"), bw = v.clientWidth, bh = v.clientHeight, vw = v.videoWidth || 1, vh = v.videoHeight || 1, k = Math.min(bw / vw, bh / vh); return { x: (bw - vw * k) / 2, y: (bh - vh * k) / 2, k: k, vw: vw, vh: vh }; }
	function loop() {
		if (!cam || !cam.stream) return;
		var v = $("sc-video"), lv = $("sc-live"), dpr = window.devicePixelRatio || 1;
		if (v.videoWidth) {
			var k = 300 / Math.max(v.videoWidth, v.videoHeight), w = Math.round(v.videoWidth * k), h = Math.round(v.videoHeight * k);
			var c = cam.small || (cam.small = canvas(w, h)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
			var x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(v, 0, 0, w, h);
			var q = S.findPage(S.gray(x.getImageData(0, 0, w, h).data, w * h), w, h, { minFrac: 0.15 });
			cam.quad = q ? q.map(function (p) { return [p[0] / k, p[1] / k]; }) : null;
			// draw
			var R = videoRect(); lv.width = Math.round(lv.clientWidth * dpr); lv.height = Math.round(lv.clientHeight * dpr);
			var lx = lv.getContext("2d"); lx.clearRect(0, 0, lv.width, lv.height);
			if (cam.quad) {
				lx.beginPath(); cam.quad.forEach(function (p, i) { var px = (R.x + p[0] * R.k) * dpr, py = (R.y + p[1] * R.k) * dpr; if (i) lx.lineTo(px, py); else lx.moveTo(px, py); }); lx.closePath();
				lx.fillStyle = "rgba(37,99,235,.18)"; lx.fill(); lx.lineWidth = 3 * dpr; lx.strokeStyle = cam.steady ? "#22c55e" : "#60a5fa"; lx.stroke();
			}
			// auto shot when the outline holds still
			var now = Date.now(); cam.hist.push({ t: now, q: cam.quad }); cam.hist = cam.hist.filter(function (h0) { return now - h0.t < 1300; });
			var diag = Math.hypot(v.videoWidth, v.videoHeight), steady = cam.quad && cam.hist.length >= 4 && now - cam.hist[0].t > 1000 && cam.hist.every(function (h0) { return h0.q && h0.q.every(function (p, i) { return S.dist(p, cam.quad[i]) < diag * 0.02; }); });
			cam.steady = !!steady;
			if (!cam.quad) cam.armed = true;
			$("sc-camhint").textContent = cam.quad ? (st.auto ? (steady ? "Hold still…" : "Hold the phone still over the page") : "Page found: tap the button") : "Fit the page in the picture";
			if (st.auto && steady && cam.armed !== false && !cam.busy && now - (cam.last || 0) > 1800) { cam.armed = false; shoot(); }
			else if (cam.quad && cam.lastQ && cam.quad.some(function (p, i) { return S.dist(p, cam.lastQ[i]) > diag * 0.12; })) cam.armed = true;
		}
		cam.loopT = setTimeout(loop, 160);
	}
	function grabFrame() { var v = $("sc-video"), w = v.videoWidth, h = v.videoHeight, k = Math.min(1, MAXSRC / Math.max(w, h)), c = canvas(w * k, h * k); c.getContext("2d").drawImage(v, 0, 0, c.width, c.height); return Promise.resolve(c); }
	function shoot() {
		if (!cam || cam.busy || !$("sc-video").videoWidth) return; cam.busy = true; cam.last = Date.now(); cam.lastQ = cam.quad;
		var f = $("sc-flash"); f.classList.remove("on"); void f.offsetWidth; f.classList.add("on"); if (navigator.vibrate) navigator.vibrate(20);
		var liveQ = cam.quad, vw = $("sc-video").videoWidth, vh = $("sc-video").videoHeight;
		var p = cam.ic && cam.ic.takePhoto && !st.frameOnly ? Promise.race([cam.ic.takePhoto().then(loadImage), new Promise(function (ok, no) { setTimeout(function () { no(new Error("slow")); }, 3500); })]).catch(function () { return grabFrame(); }) : grabFrame();
		p.then(function (c) {
			var q = detect(c);
			if (!q && liveQ) { var kx = c.width / vw, ky = c.height / vh; if (Math.abs(kx - ky) < 0.02 * kx) q = liveQ.map(function (pt) { return [pt[0] * kx, pt[1] * ky]; }); }
			var pg = newPage(c, q); pages.push(pg); thumb(pg); show(); save(); cam.shots++;
			$("sc-dn").textContent = "Done (" + cam.shots + ")"; $("sc-dthumb").style.backgroundImage = "url(" + pg.thumb + ")";
		}).catch(function (e) { toast(e.message || String(e)); }).then(function () { if (cam) cam.busy = false; });
	}
	$("sc-shoot").addEventListener("click", shoot);
	$("sc-video").addEventListener("click", shoot);
	$("sc-camx").addEventListener("click", function () { closeCamera(); });
	$("sc-camdone").addEventListener("click", function () { var n = cam ? cam.shots : 0; closeCamera(); if (n === 1) openEdit(pages.length - 1); });
	$("sc-autoshot").addEventListener("change", function () { st.auto = this.checked; saveSt(); if (cam) cam.armed = true; });
	$("sc-torch").addEventListener("click", function () { if (!cam || !cam.track) return; cam.torch = !cam.torch; cam.track.applyConstraints({ advanced: [{ torch: cam.torch }] }).catch(function () {}); this.classList.toggle("on", cam.torch); });
	$("sc-flip").addEventListener("click", function () {
		if (!cam || cam.devs.length < 2) return; var cur = cam.track && cam.track.getSettings ? cam.track.getSettings().deviceId : "", i = cam.devs.findIndex(function (d) { return d.deviceId === cur; });
		cam.deviceId = cam.devs[(i + 1) % cam.devs.length].deviceId; startStream();
	});
	document.addEventListener("keydown", function (e) {
		if (cam) { if (e.key === " " || e.key === "Enter") { e.preventDefault(); shoot(); } else if (e.key === "Escape") closeCamera(); return; }
		if (ed) { if (e.key === "Escape") closeEdit(false); else if (e.key === "Enter" && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) closeEdit(true); }
	});

	/* ---------- one page: corners and look ---------- */
	var ed = null;
	function openEdit(i) {
		var pg = pages[i]; if (!pg) return;
		ed = { i: i, pg: pg, quad: pg.quad.map(function (p) { return p.slice(); }), rot: pg.rot, look: pg.look, br: pg.br, ct: pg.ct, bw: pg.bw, straight: pg.straight, tab: "crop" };
		$("sc-ed").hidden = false; document.body.classList.add("sc-camon"); history.pushState({ scEd: 1 }, "");
		$("sc-edpg").textContent = "Page " + (i + 1) + " of " + pages.length;
		paintLooks($("sc-looks"), ed.look); $("sc-br").value = ed.br; $("sc-ct").value = ed.ct; $("sc-bw").value = ed.bw; $("sc-straight").checked = ed.straight;
		tab(pg.found || st.firstLook ? "crop" : "crop"); layout();
	}
	function closeEdit(keep, fromPop) {
		if (!ed) return; var e = ed; ed = null;
		if (keep) {
			var pg = e.pg, moved = JSON.stringify(pg.quad) !== JSON.stringify(e.quad);
			pg.quad = e.quad; pg.rot = e.rot; pg.look = e.look; pg.br = e.br; pg.ct = e.ct; pg.bw = e.bw; pg.straight = e.straight; pg.found = pg.found || moved;
			if (moved) pg.angle = null; thumb(pg); show(); save();
		}
		$("sc-ed").hidden = true; document.body.classList.remove("sc-camon");
		if (!fromPop && history.state && history.state.scEd) history.back();
	}
	function tab(t) {
		ed.tab = t; root.querySelectorAll(".sc-edtabs [data-tab]").forEach(function (b) { b.setAttribute("aria-selected", b.dataset.tab === t); });
		root.querySelectorAll(".sc-edtools").forEach(function (x) { x.hidden = x.dataset.for !== t; });
		$("sc-bwl").hidden = ed.look !== "bw"; layout();
	}
	root.querySelector(".sc-edtabs").addEventListener("click", function (e) { var b = e.target.closest("[data-tab]"); if (b && ed) tab(b.dataset.tab); });
	function dispSize() { var s = ed.pg.src; return ed.rot % 2 ? [s.height, s.width] : [s.width, s.height]; }
	function layout() {
		if (!ed) return;
		var stage = $("sc-edstage"), cv = $("sc-edcv"), svg = $("sc-edsvg"), dpr = window.devicePixelRatio || 1, W = stage.clientWidth - 24, H = stage.clientHeight - 24;
		if (ed.tab === "look") {
			$("sc-edbusy").hidden = false;
			clearTimeout(ed.lt); ed.lt = setTimeout(function () {
				if (!ed) return; var tmp = { src: ed.pg.src, _sd: ed.pg._sd, quad: ed.quad, rot: ed.rot, look: ed.look, br: ed.br, ct: ed.ct, bw: ed.bw, straight: ed.straight, angle: JSON.stringify(ed.quad) === JSON.stringify(ed.pg.quad) ? ed.pg.angle : null };
				var c = render(tmp, Math.min(1600, Math.max(W, H) * dpr)); ed.pg._sd = tmp._sd; if (tmp.angle != null && JSON.stringify(ed.quad) === JSON.stringify(ed.pg.quad)) ed.pg.angle = tmp.angle;
				var k = Math.min(W / c.width, H / c.height); cv.width = c.width; cv.height = c.height; cv.getContext("2d").drawImage(c, 0, 0);
				cv.style.width = Math.round(c.width * k) + "px"; cv.style.height = Math.round(c.height * k) + "px"; svg.innerHTML = ""; svg.style.display = "none"; $("sc-edbusy").hidden = true;
			}, 30);
			return;
		}
		svg.style.display = "";
		var ds = dispSize(), k = Math.min(W / ds[0], H / ds[1]); ed.k = k;
		cv.width = Math.round(ds[0] * k * dpr); cv.height = Math.round(ds[1] * k * dpr); cv.style.width = Math.round(ds[0] * k) + "px"; cv.style.height = Math.round(ds[1] * k) + "px";
		var x = cv.getContext("2d"), src = ed.pg.src, sk = cv.width / ds[0]; x.save(); x.translate(cv.width / 2, cv.height / 2); x.rotate(ed.rot * Math.PI / 2); x.drawImage(src, -src.width * sk / 2, -src.height * sk / 2, src.width * sk, src.height * sk); x.restore();
		requestAnimationFrame(function () { if (!ed) return; svg.setAttribute("width", cv.clientWidth); svg.setAttribute("height", cv.clientHeight); svg.style.left = cv.offsetLeft + "px"; svg.style.top = cv.offsetTop + "px"; drawQuad(); });
		$("sc-edbusy").hidden = true;
	}
	function toD(p) { return S.rotPoint(p, ed.pg.src.width, ed.pg.src.height, ed.rot); }
	function fromD(d) { var W = ed.pg.src.width, H = ed.pg.src.height, p = S.unrotPoint(d, W, H, ed.rot); return [Math.max(0, Math.min(W, p[0])), Math.max(0, Math.min(H, p[1]))]; }
	function drawQuad() {
		var svg = $("sc-edsvg"), k = ed.k, q = ed.quad.map(function (p) { var d = toD(p); return [d[0] * k, d[1] * k]; }), pts = q.map(function (p) { return p.join(","); }).join(" ");
		var W = svg.clientWidth || +svg.getAttribute("width"), H = svg.clientHeight || +svg.getAttribute("height"), ok = S.isConvex(ed.quad);
		svg.innerHTML = '<path class="sc-shade" fill-rule="evenodd" d="M0 0H' + W + "V" + H + "H0Z M" + q.map(function (p) { return p.join(" "); }).join(" L") + 'Z"/>' +
			'<polygon class="sc-qline' + (ok ? "" : " bad") + '" points="' + pts + '"/>' +
			q.map(function (p, i) { var n = q[(i + 1) % 4]; return '<circle class="sc-mid" data-e="' + i + '" cx="' + (p[0] + n[0]) / 2 + '" cy="' + (p[1] + n[1]) / 2 + '" r="7"/>'; }).join("") +
			q.map(function (p, i) { return '<circle class="sc-hit" data-c="' + i + '" cx="' + p[0] + '" cy="' + p[1] + '" r="28"/><circle class="sc-h" data-c="' + i + '" cx="' + p[0] + '" cy="' + p[1] + '" r="11"/>'; }).join("");
	}
	function loupe(dp, others) {
		var L = $("sc-loupe"), x = L.getContext("2d"), src = ed.pg.src, z = 3 / ed.k * 0 + 2.6, s = 60 / z; // s = half size in display px of the source shown
		L.hidden = false; x.save(); x.fillStyle = "#000"; x.fillRect(0, 0, 120, 120);
		x.translate(60, 60); x.scale(z * ed.k, z * ed.k); x.translate(-dp[0], -dp[1]);
		var ds = dispSize(); x.translate(ds[0] / 2, ds[1] / 2); x.rotate(ed.rot * Math.PI / 2); x.drawImage(src, -src.width / 2, -src.height / 2); x.restore();
		x.strokeStyle = "#22c55e"; x.lineWidth = 2; x.beginPath(); others.forEach(function (o) { x.moveTo(60, 60); x.lineTo(60 + (o[0] - dp[0]) * z * ed.k, 60 + (o[1] - dp[1]) * z * ed.k); }); x.stroke();
		x.strokeStyle = "#fff"; x.lineWidth = 1; x.beginPath(); x.moveTo(60, 48); x.lineTo(60, 72); x.moveTo(48, 60); x.lineTo(72, 60); x.stroke();
		var svg = $("sc-edsvg"), stage = $("sc-edstage"), sr = stage.getBoundingClientRect(), cr = $("sc-edcv").getBoundingClientRect(), px = cr.left - sr.left + dp[0] * ed.k, py = cr.top - sr.top + dp[1] * ed.k;
		L.style.left = Math.max(4, Math.min(sr.width - 124, px - 60)) + "px"; L.style.top = (py > 170 ? py - 160 : py + 50) + "px"; void s; void svg;
	}
	(function () {
		var drag = null, svg = $("sc-edsvg");
		function toDsp(e) { var r = $("sc-edcv").getBoundingClientRect(), ds = dispSize(); return [(e.clientX - r.left) * ds[0] / r.width, (e.clientY - r.top) * ds[1] / r.height]; }
		svg.addEventListener("pointerdown", function (e) {
			if (!ed || ed.tab !== "crop") return; var t = e.target, pt = toDsp(e);
			if (t.dataset.c != null) { var c = +t.dataset.c, d = toD(ed.quad[c]); drag = { c: c, off: [d[0] - pt[0], d[1] - pt[1]] }; }
			else if (t.dataset.e != null) { var ei = +t.dataset.e; drag = { e: ei, last: pt }; }
			else return;
			e.preventDefault(); try { svg.setPointerCapture(e.pointerId); } catch (er) {}
		});
		svg.addEventListener("pointermove", function (e) {
			if (!drag || !ed) return; var pt = toDsp(e), ds = dispSize();
			if (drag.c != null) {
				var dp = [Math.max(0, Math.min(ds[0], pt[0] + drag.off[0])), Math.max(0, Math.min(ds[1], pt[1] + drag.off[1]))];
				ed.quad[drag.c] = fromD(dp); drawQuad(); loupe(dp, [toD(ed.quad[(drag.c + 3) % 4]), toD(ed.quad[(drag.c + 1) % 4])]);
			} else { // move one side: both of its corners
				var dx = pt[0] - drag.last[0], dy = pt[1] - drag.last[1]; drag.last = pt;
				[drag.e, (drag.e + 1) % 4].forEach(function (c) { var d = toD(ed.quad[c]); ed.quad[c] = fromD([Math.max(0, Math.min(ds[0], d[0] + dx)), Math.max(0, Math.min(ds[1], d[1] + dy))]); });
				drawQuad();
			}
		});
		function up() { if (!drag) return; drag = null; $("sc-loupe").hidden = true; if (ed && !S.isConvex(ed.quad)) ed.quad = S.orderCorners(ed.quad); if (ed) drawQuad(); }
		svg.addEventListener("pointerup", up); svg.addEventListener("pointercancel", up);
		// arrow keys move the last corner touched (keyboard users)
	})();
	$("sc-edok").addEventListener("click", function () { closeEdit(true); });
	$("sc-edx").addEventListener("click", function () { closeEdit(false); });
	$("sc-redetect").addEventListener("click", function () { var q = detect(ed.pg.src); if (q) { ed.quad = q; drawQuad(); } else toast("No paper edges found: drag the corners yourself."); });
	$("sc-whole").addEventListener("click", function () { ed.quad = S.fullQuad(ed.pg.src.width, ed.pg.src.height); drawQuad(); });
	$("sc-rl").addEventListener("click", function () { ed.rot = (ed.rot + 3) % 4; layout(); });
	$("sc-rr").addEventListener("click", function () { ed.rot = (ed.rot + 1) % 4; layout(); });
	$("sc-looks").addEventListener("click", function (e) { var b = e.target.closest("[data-look]"); if (!b || !ed) return; ed.look = b.dataset.look; paintLooks($("sc-looks"), ed.look); $("sc-bwl").hidden = ed.look !== "bw"; layout(); });
	["br", "ct", "bw"].forEach(function (k) { $("sc-" + k).addEventListener("input", function () { if (!ed) return; ed[k] = +this.value; layout(); }); });
	$("sc-straight").addEventListener("change", function () { if (!ed) return; ed.straight = this.checked; st.straight = this.checked; saveSt(); layout(); });
	$("sc-lookall").addEventListener("click", function () {
		if (!ed) return; var e = ed; pages.forEach(function (p) { if (p !== e.pg) { p.look = e.look; p.br = e.br; p.ct = e.ct; p.bw = e.bw; p.straight = e.straight; thumb(p); } }); st.look = e.look; saveSt(); toast("This look is now on every page.");
	});
	window.addEventListener("resize", function () { if (ed) layout(); });

	/* ---------- progress ---------- */
	function progress(f, t) {
		var box = $("sc-prog"); if (f == null) { box.hidden = true; return; }
		box.hidden = false; $("sc-bar").style.width = Math.round(Math.max(0, Math.min(1, f)) * 100) + "%"; if (t) $("sc-progt").textContent = t;
		if (!$("sc-out").hidden) return; // before any page exists show the progress in a toast instead
		if (t) toast(t, 1500);
	}
	function tick() { return new Promise(function (ok) { setTimeout(ok, 0); }); }

	/* ---------- export ---------- */
	function settings() { st.size = $("sc-size").value; st.q = $("sc-q").value; st.margin = $("sc-margin").value; st.ocrpdf = $("sc-ocrpdf").checked; st.lang = $("sc-lang").value; saveSt(); }
	$("sc-lang").innerHTML = LANGS.map(function (l) { return '<option value="' + l[0] + '">' + l[1] + "</option>"; }).join("");
	(function () {
		var nl = (navigator.language || "en").slice(0, 2), map = { es: "spa", fr: "fra", de: "deu", it: "ita", pt: "por", nl: "nld", pl: "pol", tr: "tur", vi: "vie", id: "ind", ru: "rus", uk: "ukr", ar: "ara", fa: "fas", hi: "hin", ja: "jpn", ko: "kor", th: "tha", zh: "chi_sim" };
		$("sc-size").value = st.size || (/^en-(US|CA)|^es-(MX|US)/.test(navigator.language || "") ? "letter" : "fit");
		$("sc-q").value = st.q || "normal"; $("sc-margin").value = st.margin || "0"; $("sc-ocrpdf").checked = !!st.ocrpdf; $("sc-lang").value = st.lang || map[nl] || "eng";
		$("sc-lang").hidden = !st.ocrpdf;
	})();
	["sc-size", "sc-q", "sc-margin", "sc-lang"].forEach(function (id) { $(id).addEventListener("change", settings); });
	$("sc-ocrpdf").addEventListener("change", function () { $("sc-lang").hidden = !this.checked; settings(); });
	function fileBase() { return S.safeName(docName || S.scanName()); }
	function saveBlob(blob, name) {
		if (window.MESAppSave) return window.MESAppSave(blob, name);
		var a = document.createElement("a"), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 30000);
		toast("Saved " + name);
	}
	var tess = null;
	function ocrWorker(lang) {
		if (tess && tess.lang === lang) return tess.p;
		if (tess) tess.p.then(function (w) { w.terminate(); }).catch(function () {});
		tess = { lang: lang, p: lib(TESS, "Tesseract").then(function (T) { return T.createWorker(lang, 1, { logger: function (m) { if (/loading|initializ/i.test(m.status || "")) progress(m.progress || 0, "Getting the text reader ready (downloaded once)…"); } }); }) };
		tess.p.catch(function () { tess = null; }); return tess.p;
	}
	function ocrPage(w, c) {
		return w.recognize(c, {}, { text: true, blocks: true }).then(function (r) {
			var words = []; (r.data.blocks || []).forEach(function (b) { (b.paragraphs || []).forEach(function (p) { (p.lines || []).forEach(function (l) { (l.words || []).forEach(function (wd) { words.push({ text: wd.text, bbox: wd.bbox }); }); }); }); });
			return { text: r.data.text || "", words: words };
		});
	}
	var working = false;
	function busyWrap(fn) { return function () { if (working) return; if (!pages.length) return; working = true; settings(); root.classList.add("sc-working"); Promise.resolve().then(fn).catch(function (e) { toast((e && e.message) || String(e), 6000); }).then(function () { working = false; root.classList.remove("sc-working"); progress(); }); }; }
	function makePdf(withText) {
		var Q = QUAL[$("sc-q").value] || QUAL.normal, size = $("sc-size").value, margin = +$("sc-margin").value, lang = $("sc-lang").value;
		return Promise.all([lib(PDFLIB, "PDFLib"), withText ? ocrWorker(lang) : null]).then(function (r) {
			var L = r[0], w = r[1];
			return L.PDFDocument.create().then(function (doc) {
				doc.setTitle(docName || "Scan"); doc.setCreator("MES Scanner (mes.fm/scan)"); doc.setProducer("MES Scanner"); doc.setCreationDate(new Date());
				var font = withText ? doc.embedFont(L.StandardFonts.Helvetica) : Promise.resolve(null), chain = font, i = 0;
				pages.forEach(function (pg, n) {
					chain = chain.then(function (f) {
						progress(n / pages.length, "Page " + (n + 1) + " of " + pages.length + (withText ? ": making it and reading the text…" : "…"));
						return tick().then(function () {
							var c = render(pg, Q[0]);
							return toBlob(c, "image/jpeg", Q[1]).then(function (b) { return b.arrayBuffer(); }).then(function (buf) { return doc.embedJpg(buf); }).then(function (img) {
								var P = S.placeOnPage(c.width, c.height, size, margin), page = doc.addPage([P.pw, P.ph]);
								page.drawImage(img, { x: P.x, y: P.y, width: P.w, height: P.h });
								if (!w) return f;
								return ocrPage(w, c).then(function (o) {
									S.textSpots(o.words, c.width, c.height, P).forEach(function (s) {
										var size1 = f.widthOfTextAtSize(s.text, 1), sz = Math.max(1, Math.min(s.size, size1 > 0 ? s.width / size1 : s.size));
										try { page.drawText(s.text, { x: s.x, y: s.y, size: sz, font: f, opacity: 0 }); } catch (e) {}
									});
									return f;
								});
							});
						});
					});
					i++;
				});
				return chain.then(function () { progress(1, "Saving…"); return doc.save(); });
			});
		});
	}
	$("sc-pdf").addEventListener("click", busyWrap(function () { return makePdf($("sc-ocrpdf").checked).then(function (bytes) { saveBlob(new Blob([bytes], { type: "application/pdf" }), fileBase() + ".pdf"); }); }));
	var canShare = !!(navigator.canShare && window.File && (function () { try { return navigator.canShare({ files: [new File(["x"], "x.pdf", { type: "application/pdf" })] }); } catch (e) { return false; } })());
	$("sc-share").hidden = !canShare || !!window.MESAppSave;
	$("sc-share").addEventListener("click", busyWrap(function () {
		return makePdf($("sc-ocrpdf").checked).then(function (bytes) {
			var f = new File([bytes], fileBase() + ".pdf", { type: "application/pdf" });
			return navigator.share({ files: [f], title: docName }).catch(function (e) { if (!/Abort/i.test(e && e.name)) saveBlob(f, f.name); });
		});
	}));
	function pictures(type) {
		return busyWrap(function () {
			var Q = QUAL[$("sc-q").value] || QUAL.normal, ext = type === "image/png" ? "png" : "jpg", out = [], chain = Promise.resolve();
			pages.forEach(function (pg, n) { chain = chain.then(function () { progress(n / pages.length, "Page " + (n + 1) + " of " + pages.length + "…"); return tick(); }).then(function () { return toBlob(render(pg, Q[0]), type, Q[1]); }).then(function (b) { out.push({ blob: b, name: fileBase() + (pages.length > 1 ? " - " + (n + 1) : "") + "." + ext }); }); });
			return chain.then(function () {
				if (out.length === 1) return saveBlob(out[0].blob, out[0].name);
				if (window.MESAppSaveAll) return window.MESAppSaveAll(out);
				return Promise.all(out.map(function (o) { return o.blob.arrayBuffer().then(function (b) { return { name: o.name, data: new Uint8Array(b) }; }); })).then(function (fs) { saveBlob(new Blob([window.MESImg.zipStore(fs)], { type: "application/zip" }), fileBase() + ".zip"); });
			});
		});
	}
	$("sc-jpg").addEventListener("click", pictures("image/jpeg"));
	$("sc-png").addEventListener("click", pictures("image/png"));
	$("sc-text").addEventListener("click", busyWrap(function () {
		$("sc-ocrpdf").checked || ($("sc-lang").hidden = false);
		return ocrWorker($("sc-lang").value).then(function (w) {
			var texts = [], chain = Promise.resolve();
			pages.forEach(function (pg, n) { chain = chain.then(function () { progress(n / pages.length, "Reading page " + (n + 1) + " of " + pages.length + "…"); return tick(); }).then(function () { return ocrPage(w, render(pg, 2400)); }).then(function (o) { texts.push(o.text.trim()); }); });
			return chain.then(function () {
				var t = texts.map(function (x, i) { return pages.length > 1 ? "--- Page " + (i + 1) + " ---\n" + x : x; }).join("\n\n");
				$("sc-textbox").hidden = false; $("sc-ocrout").value = t; $("sc-textbox").scrollIntoView({ behavior: "smooth", block: "nearest" });
				if (!t.trim()) toast("No text was found. Try the language list, or a sharper photo.", 5000);
			});
		});
	}));
	$("sc-copytext").addEventListener("click", function () { var t = $("sc-ocrout").value; (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast("Copied"); }, function () { $("sc-ocrout").select(); document.execCommand("copy"); toast("Copied"); }); });
	$("sc-savetext").addEventListener("click", function () { saveBlob(new Blob([$("sc-ocrout").value], { type: "text/plain;charset=utf-8" }), fileBase() + ".txt"); });
	$("sc-trtext").addEventListener("click", function () { var t = $("sc-ocrout").value.replace(/--- Page \d+ ---\n/g, "").slice(0, 1800); window.open("/translate?q=" + encodeURIComponent(t), "_blank"); });
	$("sc-topdf").addEventListener("click", busyWrap(function () {
		return makePdf(false).then(function (bytes) {
			var f = new File([bytes], fileBase() + ".pdf", { type: "application/pdf" });
			if (window.MESLinkOpen) return window.MESLinkOpen.sendTo("pdf", f, { busy: false });
			saveBlob(f, f.name);
		});
	}));

	/* ---------- start ---------- */
	$("sc-cambtn").addEventListener("click", openCamera);
	$("sc-addcam").addEventListener("click", openCamera);
	$("sc-pickbtn").addEventListener("click", function () { $("sc-file").click(); });
	$("sc-addfile").addEventListener("click", function () { $("sc-file").click(); });
	$("sc-file").addEventListener("change", function () { addFiles(this.files); this.value = ""; });
	$("sc-snap").addEventListener("change", function () { addFiles(this.files).then(function () { if (pages.length) openEdit(pages.length - 1); }); this.value = ""; });
	root.addEventListener("dragover", function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, "Files") >= 0) { e.preventDefault(); root.classList.add("sc-dropon"); } });
	root.addEventListener("dragleave", function (e) { if (!root.contains(e.relatedTarget)) root.classList.remove("sc-dropon"); });
	root.addEventListener("drop", function (e) { if (!e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); root.classList.remove("sc-dropon"); addFiles(e.dataTransfer.files); });
	document.addEventListener("paste", function (e) { if (/INPUT|TEXTAREA/.test((e.target || {}).tagName || "")) return; var fs = []; Array.prototype.forEach.call((e.clipboardData && e.clipboardData.items) || [], function (it) { if (it.kind === "file") { var f = it.getAsFile(); if (f) fs.push(f); } }); if (fs.length) { e.preventDefault(); addFiles(fs); } });
	$("sc-sample").addEventListener("click", function () {
		// a made-up photo of a page lying on a wooden table, seen at an angle, with a soft shadow
		var W = 1600, H = 1200, c = canvas(W, H), x = c.getContext("2d"), g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, "#6b4a2b"); g.addColorStop(1, "#3e2a18"); x.fillStyle = g; x.fillRect(0, 0, W, H);
		for (var i = 0; i < 40; i++) { x.strokeStyle = "rgba(0,0,0," + (0.05 + Math.random() * 0.08) + ")"; x.beginPath(); x.moveTo(0, i * 31); x.bezierCurveTo(W / 3, i * 31 + 20, 2 * W / 3, i * 31 - 20, W, i * 31 + 8); x.stroke(); }
		var p = canvas(850, 1100), px = p.getContext("2d"); px.fillStyle = "#f4efe2"; px.fillRect(0, 0, 850, 1100); px.fillStyle = "#1f2937"; px.font = "bold 44px Georgia, serif"; px.fillText("Invoice #2026-114", 70, 120);
		px.font = "24px Arial, sans-serif"; ["MES Supplies · 12 Example Road", "Date: December 12, 2026", "", "Item                       Qty     Price", "Graph paper (pack)         3      $12.00", "Mechanical pencils         10     $18.50", "Scientific calculator      1      $24.99", "", "Total                              $55.49", "", "Thank you for your order!"].forEach(function (t, j) { px.fillText(t, 70, 210 + j * 48); });
		px.strokeStyle = "#2563eb"; px.lineWidth = 3; px.beginPath(); px.moveTo(520, 900); px.bezierCurveTo(580, 850, 620, 960, 700, 890); px.stroke();
		var H2 = S.homography([[0, 0], [850, 0], [850, 1100], [0, 1100]], [[430, 120], [1180, 190], [1240, 1080], [360, 1040]]), Hi = S.invert(H2);
		var img = x.getImageData(0, 0, W, H), d = img.data, pd = px.getImageData(0, 0, 850, 1100).data;
		for (var y = 0; y < H; y++) for (var xx = 0; xx < W; xx++) { var u = S.apply(Hi, xx + 0.5, y + 0.5); if (u[0] >= 0 && u[0] < 850 && u[1] >= 0 && u[1] < 1100) { var si = ((u[1] | 0) * 850 + (u[0] | 0)) * 4, o = (y * W + xx) * 4, sh = 0.72 + 0.28 * Math.min(1, (xx - 300) / 700); d[o] = pd[si] * sh; d[o + 1] = pd[si + 1] * sh; d[o + 2] = pd[si + 2] * sh * 0.95; } }
		x.putImageData(img, 0, 0); addCanvas(c, true);
	});

	/* ---------- ☁ Cloud (2026-12-13): keep the scan saved as a PDF in OneDrive / Google Drive / Dropbox / a file on this computer
	   (cloud-files.js MESCloud.attach, folder MES Apps/Scans). Saves the PDF with the Save-or-share settings; auto-save after changes
	   (cloud-files' own setting). Opening a PDF from the cloud replaces the scan with its pages. Link kept in localStorage mes-scan:cloud
	   and brought back with "Open it" after a reload. Not in the app build (data-web). */
	var CKEY = "mes-scan:cloud", cdoc = { name: "" }, cloudRev = -1, cloudOpening = false;
	var cloud = window.MESCloud && $("sc-cloudrow") ? window.MESCloud.attach({
		app: "scan", folder: "MES Apps/Scans", what: "PDF", title: "MES Scanner", defExt: "pdf", btnClass: "tu-btn", mount: $("sc-cloudrow"), replaces: true,
		toast: function (t) { toast(t, 4000); },
		exts: [".pdf"], accept: [{ description: "PDF", accept: { "application/pdf": [".pdf"] } }],
		doc: function () { return cdoc; },
		name: function () { return fileBase() + ".pdf"; },
		bytes: function () { if (!pages.length) return Promise.reject(new Error("Scan or add a page first.")); settings(); return makePdf($("sc-ocrpdf").checked).then(function (b) { progress(); return b; }); },
		open: function (u8, name) {
			cdoc = { name: name }; cloudOpening = true;
			pages = []; docName = String(name || "Scan").replace(/\.pdf$/i, ""); $("sc-textbox").hidden = true;
			setTimeout(function () { addPdf(u8, name).then(function () { cloudOpening = false; cloudRev = rev; keep(); }); }, 0);
			return cdoc;
		},
		dirty: function () { return cloudRev !== rev; },
		markDirty: function () { cloudRev = -1; },
		saved: function (d, name) { d.name = name; cloudRev = rev; keep(); }
	}) : null;
	function keep() { var l = cloud && cloud.link(cdoc); try { if (l) localStorage.setItem(CKEY, JSON.stringify({ p: l.p, ref: l.ref, name: l.name, ver: l.ver, hid: cdoc.__mclId, dir: l.dir })); } catch (e) {} }
	window.MESScanUnlink = function () { cdoc = { name: "" }; cloudRev = -1; try { localStorage.removeItem(CKEY); } catch (e) {} if (cloud) cloud.refresh(); };
	window.MESScanRelink = function () {
		var k = null; try { k = JSON.parse(localStorage.getItem(CKEY) || "null"); } catch (e) {}
		if (!k || !cloud) return;
		function put(ref) { cdoc = { name: k.name, __mcl: { p: k.p, ref: ref, name: k.name, ver: k.ver, at: Date.now(), hid: k.hid || undefined, dir: k.dir } }; cloudRev = rev; cloud.refresh(); }
		if (k.p !== "file") return put(k.ref);
		if (!k.hid || !window.indexedDB) return;
		var rq = indexedDB.open("mes-cloud", 1); rq.onupgradeneeded = function () { rq.result.createObjectStore("h"); };
		rq.onsuccess = function () { try { var g = rq.result.transaction("h").objectStore("h").get(k.hid); g.onsuccess = function () { if (g.result) { g.result.__mclId = k.hid; put(g.result); } }; } catch (e) {} };
	};
	var cT = 0;
	window.MESScanChanged = function () { if (!cloud || cloudOpening || !cloud.linked(cdoc)) return; clearTimeout(cT); cT = setTimeout(function () { if (!working) cloud.changed(cdoc); }, 3000); };
	if (window.MESCloud === undefined && $("sc-cloudrow")) $("sc-cloudrow").innerHTML = '<p class="tu-note">The cloud script did not load. Reload the page to try again.</p>';
	// a picture handed over from another MES page (Gallery, Photo Editor ...)
	if (window.MESImg && window.MESImg.handoffReceive) try { window.MESImg.handoffReceive().then(function (fs) { if (fs && fs.length) addFiles(fs); }).catch(function () {}); } catch (e) {}
	if (/[?&]camera=1/.test(location.search) && camSupported()) $("sc-cambtn").focus();
	window.MESScanAdd = addFiles;
	window.MESScanDebug = { pages: function () { return pages; }, open: openEdit, close: closeEdit, render: render, add: addCanvas, cam: function () { return cam; }, sample: function () { $("sc-sample").click(); } };
})();
