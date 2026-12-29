/* MES Screen Recorder: screens / windows / tabs (getDisplayMedia), cameras and microphones (getUserMedia) on one picture. Video captures are drawn on a
 * canvas (the output, recorded with canvas.captureStream) at their boxes, which you drag / resize on the preview (an overlay of DOM boxes, so the handles
 * are never recorded). Ticks come from a Web Worker timer, so a hidden tab keeps drawing. Sound: every capture with sound goes through its own GainNode
 * into one MediaStreamDestination. MediaRecorder writes MP4 or WebM, into memory or straight into a chosen folder (File System Access). Nothing is uploaded.
 * Pure maths in lib.js (MESRec). */
(function () {
	"use strict";
	var R = window.MESRec, I = window.MESImg, $ = function (id) { return document.getElementById(id); };
	if (!R || !$("sr")) return;
	var KEY = "mes-screen-recorder:v1";
	var S = { size: "auto", layout: "pip", bg: "#111111", fmt: "mp4", q: "1", fps: "30", cd: "3", to: "mem", sys: true, clean: true, direct: true, part: false, reg: null, mic: "on", beep: true, kp: "std", kc: { rec: "r", pause: "p", shot: "s", stop: "", sec: "F3" }, mkey: true, mk2: 0 };
	try { var sv = JSON.parse(localStorage.getItem(KEY) || "{}"); for (var k in sv) if (k in S) S[k] = sv[k]; } catch (e) {}
	if (!S.mk2) { S.mkey = true; S.mk2 = 1; }   /* 2026-12-07: the media key is on by default (it works while OneNote etc. is in front) */
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} if (typeof pubKeys === "function") pubKeys(); }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function fmtB(n) { return I && I.formatBytes ? I.formatBytes(n) : Math.round(n / 1048576) + " MB"; }
	function toast(msg, ms) { var t = document.createElement("div"); t.className = "tu-toast tu-toast--show"; t.textContent = msg; document.body.appendChild(t); setTimeout(function () { t.remove(); }, ms || 3600); }
	var caps = R.caps(navigator, window);
	var cv = $("sr-cv"), ctx = cv.getContext("2d"), W = 1920, H = 1080;
	var srcs = [], seq = 0, sel = -1, manual = false;
	var ac = null, dest = null;
	var rec = null, recInfo = null, timer = new R.Timer(), counting = false, results = [], usedNames = [];
	var dirHandle = null, pip = null;

	/* ---------- small IndexedDB for the chosen folder ---------- */
	function kv(mode, fn) { return new Promise(function (res, rej) { if (!window.indexedDB) return rej(new Error("no IndexedDB")); var r = indexedDB.open("mes-screen-recorder", 1); r.onupgradeneeded = function () { r.result.createObjectStore("kv"); }; r.onsuccess = function () { var db = r.result, t = db.transaction("kv", mode), out = fn(t.objectStore("kv")); t.oncomplete = function () { db.close(); res(out && out.result); }; t.onerror = function () { db.close(); rej(t.error); }; }; r.onerror = function () { rej(r.error); }; }); }
	kv("readonly", function (st) { return st.get("dir"); }).then(function (h) { if (h) { dirHandle = h; showDir(); } }).catch(function () {});

	/* ---------- what this browser can do ---------- */
	(function () {
		var t = [];
		if (!caps.rec) t.push("This browser cannot record (no MediaRecorder).");
		if (!caps.screen) { $("sr-add-screen").disabled = true; t.push(caps.mobile ? "Phones and tablets don't let web pages record the screen: you can record the camera and the microphone." : "This browser can't share the screen."); }
		else if (!caps.tabAudio) t.push("This browser records no tab or computer sound: add a microphone for your voice.");
		else if (!caps.systemAudio) t.push("Sound: share a tab and tick \"Also share tab audio\" to record its sound. Other apps' sound can only be recorded on Windows.");
		else t.push("Sound: share a screen and tick \"Also share system audio\", or a tab with \"Also share tab audio\".");
		if (!caps.cam) { $("sr-add-cam").disabled = $("sr-add-mic").disabled = true; }
		$("sr-caps").textContent = t.join(" ");
		if (caps.pip) $("sr-pop").hidden = false;
	})();

	/* ---------- options ---------- */
	function seg(id, key, after) {
		var box = $(id);
		function paint() { [].forEach.call(box.querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === String(S[key]))); }); }
		box.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b || b.disabled) return; S[key] = b.dataset.v; save(); paint(); if (after) after(); });
		paint();
	}
	function fmtNote() {
		var p = R.pickType(S.fmt, true, function (t) { return window.MediaRecorder && MediaRecorder.isTypeSupported(t); });
		$("sr-fmt-n").textContent = !p ? "" : p.fallback ? "This browser can't record " + S.fmt.toUpperCase() + ": it will record " + p.ext.toUpperCase() + "." : "Records " + p.type.split(";")[0] + ".";
	}
	seg("sr-fmt", "fmt", fmtNote); seg("sr-q", "q"); seg("sr-fps", "fps", restartTick); seg("sr-cd", "cd");
	seg("sr-to", "to", showDir); fmtNote();
	$("sr-o-part").checked = !!S.part; $("sr-o-part").onchange = function () { S.part = this.checked; save(); };
	$("sr-o-sys").checked = !!S.sys; $("sr-o-clean").checked = !!S.clean; $("sr-o-direct").checked = !!S.direct;
	$("sr-o-sys").onchange = function () { S.sys = this.checked; save(); };
	$("sr-o-clean").onchange = function () { S.clean = this.checked; save(); };
	$("sr-o-direct").onchange = function () { S.direct = this.checked; save(); };
	R.LAYOUTS.forEach(function (l) { $("sr-layout").add(new Option(l[1], l[0])); });
	R.SIZES.forEach(function (l) { $("sr-size").add(new Option(l[1], l[0])); });
	$("sr-layout").value = S.layout; $("sr-size").value = S.size; $("sr-bg").value = S.bg;
	$("sr-layout").onchange = function () { S.layout = this.value; save(); manual = false; relayout(true); };
	$("sr-size").onchange = function () { if (rec) { this.value = S.size; toast("The size can't change while recording."); return; } S.size = this.value; save(); relayout(true); };
	$("sr-bg").oninput = function () { S.bg = this.value; save(); };
	function showDir() {
		$("sr-dirbox").hidden = S.to !== "dir";
		$("sr-dirname").textContent = dirHandle ? "Saving into “" + dirHandle.name + "”" : "No folder chosen yet";
		if (S.to === "dir" && !caps.folder) $("sr-to-n").textContent = "This browser can't write into a folder (Brave: turn on brave://flags/#file-system-access-api; Firefox and Safari can't), so recordings are kept here for you to download.";
	}
	$("sr-dirbtn").onclick = function () { pickDir().catch(function () {}); };
	function pickDir() {
		if (!caps.folder) { toast("This browser can't write into a folder."); return Promise.reject(new Error("no folder")); }
		return window.showDirectoryPicker({ id: "mes-screen-recorder", mode: "readwrite" }).then(function (h) { dirHandle = h; kv("readwrite", function (st) { st.put(h, "dir"); }).catch(function () {}); showDir(); return h; });
	}
	/* make sure we may write into the folder; must run inside the click */
	function readyDir() {
		if (S.to !== "dir" || !caps.folder) return Promise.resolve(null);
		if (!dirHandle) return pickDir().catch(function () { return null; });
		return dirHandle.queryPermission({ mode: "readwrite" }).then(function (p) { return p === "granted" ? p : dirHandle.requestPermission({ mode: "readwrite" }); })
			.then(function (p) { return p === "granted" ? dirHandle : null; }).catch(function () { return null; });
	}

	/* ---------- adding captures ---------- */
	function vidEl(stream) { var v = document.createElement("video"); v.muted = true; v.playsInline = true; v.autoplay = true; v.srcObject = stream; var p = v.play(); if (p && p.catch) p.catch(function () {}); return v; }
	function audioCtx() {
		if (!ac) { var C = window.AudioContext || window.webkitAudioContext; ac = new C({ latencyHint: "interactive" }); dest = ac.createMediaStreamDestination(); }
		if (ac.state === "suspended") ac.resume().catch(function () {});
		return ac;
	}
	/* the mixed sound track; if it ever ended, make a new destination and plug every capture into it again */
	function mixTrack() {
		audioCtx(); var t = dest.stream.getAudioTracks()[0];
		if (!t || t.readyState === "ended") { dest = ac.createMediaStreamDestination(); srcs.forEach(function (s) { if (s.gain) s.gain.connect(dest); }); t = dest.stream.getAudioTracks()[0]; }
		return t;
	}
	function hookAudio(s, track) {
		if (!track) return;
		audioCtx(); s.atrack = track;
		s.node = ac.createMediaStreamSource(new MediaStream([track])); s.gain = ac.createGain(); s.an = ac.createAnalyser(); s.an.fftSize = 1024;
		s.node.connect(s.gain); s.gain.connect(s.an); s.gain.connect(dest); setGain(s); hearSrc(s);
		track.addEventListener("ended", function () { if (s.kind === "mic") removeSrc(s.id); else { unhookAudio(s); renderList(); } });
	}
	function unhookAudio(s) { try { s.node.disconnect(); s.gain.disconnect(); } catch (e) {} s.node = s.gain = s.an = s.atrack = null; }
	function setGain(s) { if (s.gain) s.gain.gain.value = s.muted ? 0 : R.gain(s.vol); }
	function addSrc(s) {
		s.id = ++seq; s.vol = s.vol == null ? 100 : s.vol; s.hide = false; s.crop = null;
		srcs.push(s);
		if (s.vtrack) {
			s.video = vidEl(new MediaStream([s.vtrack]));
			s.video.addEventListener("loadedmetadata", function () { relayout(false, s); });
			s.video.addEventListener("resize", function () { if (!real(s.video)) return; var was = s.nat; s.nat = s.video.videoWidth + "x" + s.video.videoHeight; if (was === s.nat) return; relayout(!was || !manual, s); renderList(); paintPart(); if (rg && rg.s === s && rg.sw < 16) openCrop(s); });
			s.vtrack.addEventListener("ended", function () { removeSrc(s.id); });
		}
		relayout(false, s); renderList(); state(); ensureTick();
		return s;
	}
	$("sr-add-screen").onclick = function () {
		var o = { video: { frameRate: { ideal: +S.fps, max: 60 } }, audio: S.sys && caps.tabAudio ? { suppressLocalAudioPlayback: false, echoCancellation: false, noiseSuppression: false, autoGainControl: false } : false,
			systemAudio: S.sys ? "include" : "exclude", surfaceSwitching: "include", selfBrowserSurface: "exclude", monitorTypeSurfaces: "include" };
		if (S.sys) audioCtx();
		navigator.mediaDevices.getDisplayMedia(o).then(function (st) {
			var vt = st.getVideoTracks()[0], at = st.getAudioTracks()[0], set = vt && vt.getSettings ? vt.getSettings() : {};
			var surf = set.displaySurface, label = surf === "browser" ? "Tab" : surf === "window" ? "Window" : "Screen";
			if (vt && "contentHint" in vt) vt.contentHint = "detail";
			var s = addSrc({ kind: "screen", label: label + (vt && vt.label && !/^(screen|window):/.test(vt.label) ? ": " + vt.label : ""), stream: st, vtrack: vt });
			if (S.part) whenPicture(s, function () { applySaved(s); openCrop(s); });
			if (at) hookAudio(s, at); else if (S.sys && caps.tabAudio) toast(surf === "browser" ? "No sound: tick \"Also share tab audio\" in the share box next time." : caps.systemAudio ? "No sound: tick \"Also share system audio\" in the share box next time." : "Only tabs can share their sound on this computer.", 5200);
			renderList();
		}).catch(function (e) { if (e && e.name !== "NotAllowedError" && e.name !== "AbortError") toast("Could not share the screen: " + (e.message || e.name)); });
	};
	function camConstraints(id) { var v = { width: { ideal: 1280 }, height: { ideal: 720 } }; if (id) v.deviceId = { exact: id }; return { video: v, audio: false }; }
	function micConstraints(id) { var a = { echoCancellation: S.clean, noiseSuppression: S.clean, autoGainControl: S.clean }; if (id) a.deviceId = { exact: id }; return { audio: a, video: false }; }
	$("sr-add-cam").onclick = function () {
		navigator.mediaDevices.getUserMedia(camConstraints()).then(function (st) {
			var vt = st.getVideoTracks()[0];
			addSrc({ kind: "camera", label: "Camera", stream: st, vtrack: vt, shape: "circle", mirror: true, dev: vt.getSettings ? vt.getSettings().deviceId : "" });
			listDevices();
		}).catch(function (e) { toast("Could not use the camera: " + (e.name === "NotAllowedError" ? "permission was refused (allow the camera in the address bar)." : e.message || e.name), 5200); });
	};
	function addMic(id, main) {
		return navigator.mediaDevices.getUserMedia(micConstraints(id)).then(function (st) {
			var at = st.getAudioTracks()[0], n = srcs.filter(function (x) { return x.kind === "mic"; }).length;
			var s = addSrc({ kind: "mic", label: n ? "Microphone " + (n + 1) : "Microphone", stream: st, dev: at.getSettings ? at.getSettings().deviceId : "", main: !!main });
			hookAudio(s, at); listDevices(); renderList(); paintMic();
			if (rec) toast("Microphone added: it is in the recording from now.");
			return s;
		}).catch(function (e) { toast("Could not use the microphone: " + (e.name === "NotAllowedError" ? "permission was refused (allow the microphone in the address bar)." : e.message || e.name), 5200); paintMic(); throw e; });
	}
	$("sr-add-mic").onclick = function () { addMic(null, !mainMic()).catch(function () {}); };
	/* the main microphone: the "Microphone" box at the top (and in the pop-out). S.mic = "off", "on" (the default device) or a deviceId */
	function mainMic() { return srcs.find(function (x) { return x.kind === "mic" && x.main; }) || null; }
	function micWanted() { return S.mic !== "off" && caps.cam; }
	function micId() { return S.mic === "on" || S.mic === "off" ? null : S.mic; }
	function ensureMic() {
		if (!micWanted() || mainMic()) return Promise.resolve(mainMic());
		return addMic(micId(), true).catch(function () { return null; });
	}
	function setMic(v) {
		S.mic = v; save();
		var m = mainMic();
		if (v === "off") { if (m) removeSrc(m.id); paintMic(); return; }
		if (m) { var want = micId() || "default"; if (m.dev !== want) switchDevice(m, want); paintMic(); }
		else addMic(micId(), true).catch(function () {});
	}
	function micOpts() {
		var list = devices.filter(function (d) { return d.kind === "audioinput" && d.deviceId; }), m = mainMic(), cur = S.mic === "off" ? "off" : m && m.dev ? m.dev : S.mic;
		var o = [["off", "No microphone"]];
		if (!list.length || !list.some(function (d) { return d.deviceId === cur; })) o.push(["on", list.length ? "Default microphone" : "Microphone (allow it when asked)"]);
		list.forEach(function (d, i) { o.push([d.deviceId, d.label || "Microphone " + (i + 1)]); });
		if (cur !== "off" && !o.some(function (x) { return x[0] === cur; })) cur = "on";
		return { html: o.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === cur ? " selected" : "") + ">" + esc(x[1]) + "</option>"; }).join(""), sig: o.map(function (x) { return x[0] + x[1]; }).join("|") + "#" + cur };
	}
	function micNote() {
		var m = mainMic();
		if (!caps.cam) return ["This browser can't use a microphone.", true];
		if (S.mic === "off") return ["No microphone: your voice won't be recorded.", true];
		if (!m) return ["The microphone starts when you press Record (or choose it here now).", false];
		if (m.muted) return ["Muted in the list below.", true];
		return ["Speak: the bar should move. It is in the recording.", false];
	}
	function fillMicSel(sel) { var o = micOpts(); if (sel.__sig !== o.sig) { sel.innerHTML = o.html; sel.__sig = o.sig; } }
	function paintMic() {
		fillMicSel($("sr-mic")); var n = micNote(), e = $("sr-micnote"); e.textContent = n[0]; e.classList.toggle("is-warn", n[1]);
		if (pip) paintPip();
		state();
	}
	$("sr-mic").onchange = function () { setMic(this.value); };
	function meterDraw(c, an, buf) {
		var x = c.getContext("2d"), w = c.width, h = c.height, m = 0, pk = 0;
		if (an) { an.getFloatTimeDomainData(buf); var sum = 0; for (var i = 0; i < buf.length; i++) { sum += buf[i] * buf[i]; if (Math.abs(buf[i]) > pk) pk = Math.abs(buf[i]); } m = R.meter(Math.sqrt(sum / buf.length)); }
		x.clearRect(0, 0, w, h); x.fillStyle = "rgba(128,128,128,0.28)"; x.fillRect(0, 0, w, h);
		x.fillStyle = pk > 0.98 ? "#dc2626" : m > 0.85 ? "#eab308" : "#16a34a"; x.fillRect(0, 0, Math.round(w * m), h);
	}
	var devices = [];
	function listDevices() { if (!navigator.mediaDevices.enumerateDevices) return; navigator.mediaDevices.enumerateDevices().then(function (d) { devices = d; renderList(); paintMic(); }).catch(function () {}); }
	if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener("devicechange", listDevices);
	function switchDevice(s, id) {
		var c = s.kind === "camera" ? camConstraints(id) : micConstraints(id === "default" ? null : id);
		navigator.mediaDevices.getUserMedia(c).then(function (st) {
			s.stream.getTracks().forEach(function (t) { t.onended = null; t.stop(); });
			s.stream = st; s.dev = id;
			if (s.kind === "camera") { s.vtrack = st.getVideoTracks()[0]; s.video.srcObject = new MediaStream([s.vtrack]); s.video.play().catch(function () {}); s.vtrack.addEventListener("ended", function () { removeSrc(s.id); }); }
			else { unhookAudio(s); hookAudio(s, st.getAudioTracks()[0]); var a0 = s.atrack.getSettings ? s.atrack.getSettings().deviceId : ""; if (a0) s.dev = a0; if (rec) toast("Switched. The new microphone is in the recording from now."); }
			renderList(); paintMic();
		}).catch(function (e) { toast("Could not switch: " + (e.message || e.name)); renderList(); });
	}
	function removeSrc(id) {
		var i = srcs.findIndex(function (x) { return x.id === id; }); if (i < 0) return;
		var s = srcs[i]; srcs.splice(i, 1);
		unhookAudio(s);
		if (s.stream) s.stream.getTracks().forEach(function (t) { t.stop(); });
		if (s.video) s.video.srcObject = null;
		if (sel === i) sel = -1; else if (sel > i) sel--;
		if (recInfo && recInfo.direct && recInfo.direct === s.vtrack) stopRec();
		else if (rec && !srcs.length) stopRec();
		renderList(); state(); paintOv(); ensureTick();
		if (rg && rg.s === s) closeModals();
		if (s.kind === "mic") setTimeout(paintMic, 0);
	}

	/* ---------- layout ---------- */
	function vids() { return srcs.filter(function (s) { return s.vtrack; }); }
	/* Chrome sends a 2 x 2 placeholder frame first when a window (or a screen) is shared; the real size comes a moment later
	   (a "resize" event on the video). Anything that sizes the picture from the capture waits for a real size. */
	function real(v) { return !!(v && v.videoWidth >= 16 && v.videoHeight >= 16); }
	function natSize(s) { var ok = real(s.video), w = ok ? s.video.videoWidth : 1280, h = ok ? s.video.videoHeight : 720, c = R.cropPx(s.crop, w, h); return { w: c.w, h: c.h }; }
	function relayout(all, only) {
		var vs = vids(), first = vs.filter(function (s) { return s.kind === "screen"; })[0] || vs[0];
		if (!rec) { var o = R.outSize(S.size, first ? natSize(first) : null); if (o.w !== W || o.h !== H) { W = cv.width = o.w; H = cv.height = o.h; all = true; } }
		var L = R.layout(vs.map(function (s) { var n = natSize(s); return { kind: s.kind, w: n.w, h: n.h }; }), W, H, S.layout);
		vs.forEach(function (s, i) { if (all || !manual || !s.r || s === only) s.r = L[i]; });
		fitStage(); paintOv();
	}
	/* when a crop changes, keep the box's width and centre, change its height to the new shape */
	function reshape(s) { var n = natSize(s); if (!s.r) return; var cx = s.r.x + s.r.w / 2, cy = s.r.y + s.r.h / 2, h = s.r.w * n.h / n.w; s.r = { x: s.r.x, y: cy - h / 2, w: s.r.w, h: h, hide: s.r.hide }; if (s.kind === "camera" && s.shape === "circle") s.r.h = s.r.w; void cx; }

	/* ---------- drawing (worker ticks keep going in a hidden tab) ---------- */
	var tickW = null, tickOn = 0;
	function tick() { draw(); if (rec) tickRec(); if (rg) drawRg(); }
	function restartTick() { tickOn = 0; ensureTick(); }
	function ensureTick() {
		var want = vids().length || rec ? Math.round(1000 / (+S.fps || 30)) : 0;
		if (want === tickOn) return; tickOn = want;
		if (!tickW) {
			try { tickW = new Worker(URL.createObjectURL(new Blob(["var t=null;onmessage=function(e){clearInterval(t);t=null;if(e.data>0)t=setInterval(function(){postMessage(0)},e.data)}"], { type: "text/javascript" }))); tickW.onmessage = tick; }
			catch (e) { tickW = { iv: null, postMessage: function (ms) { clearInterval(this.iv); if (ms > 0) this.iv = setInterval(tick, ms); } }; }
		}
		tickW.postMessage(want);
		if (!want) draw();
	}
	function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
	function drawSrc(c, s) {
		var v = s.video, r = s.r; if (!r || r.hide || !real(v)) return;
		var cp = R.cropPx(s.crop, v.videoWidth, v.videoHeight), f = R.fit(cp.w, cp.h, r, s.kind === "camera" ? "cover" : "contain");
		c.save();
		if (s.kind === "camera" && vids().length === 1) {   // camera alone = a plain webcam video, no bubble
			c.beginPath(); c.rect(r.x, r.y, r.w, r.h); c.clip();
			if (s.mirror) { c.translate(f.x * 2 + f.w, 0); c.scale(-1, 1); }
		} else if (s.kind === "camera") {
			var rad = s.shape === "circle" ? Math.min(r.w, r.h) / 2 : s.shape === "round" ? Math.min(r.w, r.h) * 0.12 : 0;
			if (s.shape === "circle") { c.beginPath(); c.arc(r.x + r.w / 2, r.y + r.h / 2, rad, 0, Math.PI * 2); } else rr(c, r.x, r.y, r.w, r.h, rad);
			c.save(); c.shadowColor = "rgba(0,0,0,0.45)"; c.shadowBlur = Math.min(r.w, r.h) * 0.06; c.fillStyle = "#000"; c.fill(); c.restore();
			c.clip();
			if (s.mirror) { c.translate(f.x * 2 + f.w, 0); c.scale(-1, 1); }
		} else { c.beginPath(); c.rect(r.x, r.y, r.w, r.h); c.clip(); }
		c.drawImage(v, cp.x, cp.y, cp.w, cp.h, f.x, f.y, f.w, f.h);
		c.restore();
	}
	function draw() {
		ctx.fillStyle = S.bg; ctx.fillRect(0, 0, W, H);
		srcs.forEach(function (s) { drawSrc(ctx, s); });
		$("sr-empty").hidden = srcs.length > 0;
		if (pip) paintPip();
	}

	/* ---------- preview sizing + overlay boxes ---------- */
	function fitStage() {
		var st = $("sr-stage"), fill = $("sr-view").classList.contains("mes-pfill");
		var aw = st.clientWidth - 2, ah = fill ? Math.max(120, st.clientHeight - 2) : Math.min(window.innerHeight * 0.7, 900);
		var k = Math.min(aw / W, ah / H), w = Math.max(80, Math.floor(W * k)), h = Math.max(45, Math.floor(H * k));
		cv.style.width = w + "px"; cv.style.height = h + "px";
		paintOv();
	}
	if (window.ResizeObserver) new ResizeObserver(fitStage).observe($("sr-stage")); else window.addEventListener("resize", fitStage);
	function scale() { return cv.getBoundingClientRect().width / W || 1; }
	function paintOv() {
		var ov = $("sr-ov"), k = scale(), vs = vids(), html = "";
		vs.forEach(function (s, i) {
			if (!s.r || s.r.hide) return;
			var on = srcs.indexOf(s) === sel, r = s.r, round = s.kind === "camera" && s.shape === "circle" && vs.length > 1;
			html += '<div class="sr-box' + (on ? " is-on" : "") + (round ? " is-round" : "") + '" style="left:' + (r.x * k) + "px;top:" + (r.y * k) + "px;width:" + (r.w * k) + "px;height:" + (r.h * k) + 'px">' +
				(on ? '<i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i><span class="sr-boxl">' + esc(s.label) + "</span>" : "") + "</div>";
			void i;
		});
		ov.innerHTML = html + '<div class="sr-guide" id="sr-gv" hidden></div><div class="sr-guide sr-gh" id="sr-gh" hidden></div>';
	}
	(function () {
		var wrap = $("sr-cvwrap"), drag = null;
		function pt(e) { var b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) * W / b.width, y: (e.clientY - b.top) * H / b.height }; }
		wrap.addEventListener("pointerdown", function (e) {
			if (e.button > 0) return;
			var p = pt(e), vs = vids(), rects = vs.map(function (s) { return s.r; }), cur = sel >= 0 ? srcs[sel] : null, h = null, i;
			if (cur && cur.r && cur.vtrack) h = R.handleAt(cur.r, p.x, p.y, 14 / scale());
			if (h) i = vs.indexOf(cur); else i = R.hit(rects, p.x, p.y);
			if (i < 0) { sel = -1; paintOv(); renderList(); return; }
			sel = srcs.indexOf(vs[i]); e.preventDefault();
			drag = { s: vs[i], h: h, p0: p, r0: vs[i].r, id: e.pointerId };
			try { wrap.setPointerCapture(e.pointerId); } catch (er) {}
			paintOv(); renderList();
		});
		wrap.addEventListener("pointermove", function (e) {
			if (!drag || e.pointerId !== drag.id) { if (!drag) { var p0 = pt(e), cur = sel >= 0 ? srcs[sel] : null; wrap.style.cursor = cur && cur.r && cur.vtrack && R.handleAt(cur.r, p0.x, p0.y, 14 / scale()) ? "nwse-resize" : R.hit(vids().map(function (s) { return s.r; }), p0.x, p0.y) >= 0 ? "move" : ""; } return; }
			var p = pt(e), dx = p.x - drag.p0.x, dy = p.y - drag.p0.y, s = drag.s, gv = $("sr-gv"), gh = $("sr-gh");
			if (drag.h) { s.r = R.resize(drag.r0, drag.h, dx, dy, { free: e.shiftKey && !(s.kind === "camera" && s.shape === "circle"), min: Math.min(W, H) * 0.06 }); gv.hidden = gh.hidden = true; }
			else {
				var m = R.move(drag.r0, dx, dy, W, H, 24), sn = e.altKey ? { r: m, lines: [] } : R.snap(m, W, H, Math.min(W, H) * 0.015);
				s.r = sn.r; var k = scale(); gv.hidden = gh.hidden = true;
				sn.lines.forEach(function (l) { var g = l[0] === "v" ? gv : gh; g.hidden = false; if (l[0] === "v") g.style.left = (l[1] * k) + "px"; else g.style.top = (l[1] * k) + "px"; });
			}
			manual = true; positionSel();
		});
		function end() { if (!drag) return; drag = null; var g1 = $("sr-gv"), g2 = $("sr-gh"); if (g1) g1.hidden = true; if (g2) g2.hidden = true; paintOv(); }
		wrap.addEventListener("pointerup", end); wrap.addEventListener("pointercancel", end);
		function positionSel() { var b = $("sr-ov").querySelector(".sr-box.is-on"), s = srcs[sel], k = scale(); if (!b || !s || !s.r) return paintOv(); b.style.left = s.r.x * k + "px"; b.style.top = s.r.y * k + "px"; b.style.width = s.r.w * k + "px"; b.style.height = s.r.h * k + "px"; }
	})();

	/* ---------- list of captures ---------- */
	var ICON = { screen: "🖥", camera: "📷", mic: "🎤" };
	function devOptions(s) {
		var kind = s.kind === "camera" ? "videoinput" : "audioinput", list = devices.filter(function (d) { return d.kind === kind && d.deviceId; });
		if (list.length < 2) return "";
		return '<label class="sr-dev">Device <select data-a="dev">' + list.map(function (d, i) { return '<option value="' + esc(d.deviceId) + '"' + (d.deviceId === s.dev ? " selected" : "") + ">" + esc(d.label || (kind === "videoinput" ? "Camera " : "Microphone ") + (i + 1)) + "</option>"; }).join("") + "</select></label>";
	}
	function renderList() {
		var ul = $("sr-list"); $("sr-none").hidden = srcs.length > 0;
		ul.innerHTML = srcs.map(function (s, i) {
			var v = !!s.vtrack, a = !!s.gain;
			return '<li class="sr-it' + (i === sel ? " is-on" : "") + '" data-id="' + s.id + '">' +
				'<div class="sr-ith"><span class="sr-ico" aria-hidden="true">' + ICON[s.kind] + '</span><b class="sr-name">' + esc(s.label) + "</b>" +
				(v ? '<span class="sr-dim">' + (real(s.video) ? natSize(s).w + " × " + natSize(s).h : "") + "</span>" : "") +
				'<span class="sr-sp"></span>' +
				(v ? '<button type="button" class="sr-mini" data-a="hide" aria-pressed="' + !(s.r && s.r.hide) + '" title="Show or hide on the picture">' + (s.r && s.r.hide ? "Hidden" : "Shown") + "</button>" : "") +
				(v ? '<button type="button" class="sr-mini" data-a="front" title="Bring to the front">Front</button><button type="button" class="sr-mini" data-a="back" title="Send to the back">Back</button>' : "") +
				(v ? '<button type="button" class="sr-mini" data-a="shot" title="Screenshot of this capture at full size">📸</button>' : "") +
				(s.kind === "screen" ? '<button type="button" class="sr-mini" data-a="crop" title="Record only a box of it">▭ ' + (s.crop && real(s.video) ? R.cropPx(s.crop, s.video.videoWidth, s.video.videoHeight).w + " × " + R.cropPx(s.crop, s.video.videoWidth, s.video.videoHeight).h : "Part of it") + "</button>" : "") +
				'<button type="button" class="sr-mini sr-del" data-a="del" title="Stop and remove">✕</button></div>' +
				'<div class="sr-itb">' +
				(s.kind === "camera" ? '<label class="sr-dev">Shape <select data-a="shape"><option value="circle"' + (s.shape === "circle" ? " selected" : "") + '>Round</option><option value="round"' + (s.shape === "round" ? " selected" : "") + '>Rounded box</option><option value="rect"' + (s.shape === "rect" ? " selected" : "") + '>Box</option></select></label><label class="sr-chk"><input type="checkbox" data-a="mirror"' + (s.mirror ? " checked" : "") + "> Mirror</label>" : "") +
				(s.kind !== "screen" ? devOptions(s) : "") +
				(a ? '<span class="sr-vol"><button type="button" class="sr-mini" data-a="mute" aria-pressed="' + !!s.muted + '">' + (s.muted ? "🔇 Muted" : "🔊") + '</button><input type="range" min="0" max="200" step="5" value="' + s.vol + '" data-a="vol" aria-label="Volume of ' + esc(s.label) + '"><b class="sr-volv">' + s.vol + '%</b><canvas class="sr-meter" width="160" height="10" aria-hidden="true"></canvas></span>' : (s.kind === "screen" ? '<span class="sr-dim">No sound from this one</span>' : "")) +
				"</div></li>";
		}).join("");
	}
	$("sr-list").addEventListener("click", function (e) {
		var b = e.target.closest("[data-a]"), li = e.target.closest(".sr-it"); if (!li) return;
		var s = srcs.find(function (x) { return x.id === +li.dataset.id; }); if (!s) return;
		if (!b) { sel = srcs.indexOf(s); paintOv(); renderList(); return; }
		var a = b.dataset.a, i = srcs.indexOf(s);
		if (a === "del") removeSrc(s.id);
		else if (a === "hide" && s.r) { s.r.hide = !s.r.hide; paintOv(); renderList(); }
		else if (a === "front" || a === "back") { srcs.splice(i, 1); if (a === "front") srcs.push(s); else srcs.unshift(s); sel = srcs.indexOf(s); paintOv(); renderList(); }
		else if (a === "mute") { s.muted = !s.muted; setGain(s); renderList(); }
		else if (a === "crop") openCrop(s);
		else if (a === "shot") shotOf(s);
	});
	$("sr-list").addEventListener("input", function (e) {
		var t = e.target, li = t.closest(".sr-it"); if (!li || t.dataset.a !== "vol") return;
		var s = srcs.find(function (x) { return x.id === +li.dataset.id; }); if (!s) return;
		s.vol = +t.value; setGain(s); li.querySelector(".sr-volv").textContent = s.vol + "%";
	});
	$("sr-list").addEventListener("change", function (e) {
		var t = e.target, li = t.closest(".sr-it"); if (!li) return;
		var s = srcs.find(function (x) { return x.id === +li.dataset.id; }); if (!s) return;
		if (t.dataset.a === "shape") { s.shape = t.value; if (s.r && s.shape === "circle") { var m = Math.min(s.r.w, s.r.h); s.r.w = s.r.h = m; } paintOv(); }
		else if (t.dataset.a === "mirror") s.mirror = t.checked;
		else if (t.dataset.a === "dev") { switchDevice(s, t.value); if (s.main) { S.mic = t.value; save(); } }
	});
	/* level meters (UI only, animation frames) */
	(function meters() {
		var buf = new Float32Array(1024);
		function f() {
			[].forEach.call($("sr-list").querySelectorAll(".sr-it"), function (li) {
				var s = srcs.find(function (x) { return x.id === +li.dataset.id; }), c = li.querySelector(".sr-meter"); if (!s || !s.an || !c) return;
				s.an.getFloatTimeDomainData(buf); var sum = 0, pk = 0; for (var i = 0; i < buf.length; i++) { sum += buf[i] * buf[i]; if (Math.abs(buf[i]) > pk) pk = Math.abs(buf[i]); }
				var m = R.meter(Math.sqrt(sum / buf.length)), x = c.getContext("2d"), w = c.width, h = c.height;
				x.clearRect(0, 0, w, h); x.fillStyle = "rgba(128,128,128,0.25)"; x.fillRect(0, 0, w, h);
				x.fillStyle = pk > 0.98 ? "#dc2626" : m > 0.85 ? "#eab308" : "#16a34a"; x.fillRect(0, 0, Math.round(w * m), h);
			});
			var mm = mainMic(); meterDraw($("sr-micmeter"), mm && !mm.muted ? mm.an : null, buf);
			requestAnimationFrame(f);
		}
		requestAnimationFrame(f);
	})();

	/* ---------- recording ---------- */
	function state() {
		var any = srcs.length > 0 || micWanted(), r = !!rec;
		$("sr-rec").disabled = !caps.rec || (!any && !r) || counting; $("sr-rec").textContent = r ? "■ Stop" : "● Record"; $("sr-rec").classList.toggle("is-on", r);
		$("sr-pause").disabled = !r; $("sr-pause").textContent = rec && rec.state === "paused" ? "▶ Resume" : "❚❚ Pause";
		$("sr-sec").disabled = $("sr-fsec").disabled = !secText(); $("sr-sec").textContent = "⚑ " + (secText() && (recInfo.sc || []).length ? "New section (now " + (recInfo.sc.length + 1) + ")" : "New section");
		$("sr-check").disabled = $("sr-fcheck").disabled = !r || !!chk; $("sr-stop").disabled = !r; $("sr-shot").disabled = !vids().length;
		$("sr-recdot").hidden = !r; $("sr-recdot").classList.toggle("is-paused", !!(rec && rec.state === "paused"));
		$("sr-view").classList.toggle("is-rec", r);
		var fr = $("sr-frec"); fr.disabled = $("sr-rec").disabled; fr.textContent = r ? "■ Stop" : "● Record"; fr.classList.toggle("is-on", r);
		$("sr-fpause").disabled = !r; $("sr-fpause").textContent = rec && rec.state === "paused" ? "▶" : "❚❚";
		if (!r) $("sr-ftime").textContent = "0:00";
		paintPart(); paintF();
		if (pip) paintPip();
		if (S.mkey || mAudio) mediaKey();
		document.documentElement.dataset.mesRec = r ? (rec.state === "paused" ? "paused" : "rec") : "";
	}
	/* keys from other apps: the MES Recorder Keys extension (global Ctrl+Shift+7/8/9) sends "mes-rec-cmd" events to this tab */
	window.addEventListener("mes-rec-cmd", function (e) {
		var c = e.detail;
		if (c === "pause") { if (rec) pauseRec(); }
		else if (c === "section") newSec();
		else if (c === "stop") { if (rec || counting) stopRec(); else if (!$("sr-rec").disabled) startRec(); }
		else if (c === "shot") { if (vids().length) shotAll(); }
		else if (c === "end") { if (rec || counting) stopRec(); }
	});
	pubKeys();
	var baseTitle = document.title;
	function tickRec() {
		var t = R.fmtTime(timer.elapsed(performance.now()));
		if ($("sr-time").textContent !== t) { $("sr-time").textContent = $("sr-ftime").textContent = t; document.title = (rec.state === "paused" ? "❚❚ " : "● ") + t + " · " + baseTitle; }
	}
	setInterval(function () { if (rec) tickRec(); }, 500);
	$("sr-rec").onclick = function () { if (rec) stopRec(); else startRec(); };
	$("sr-stop").onclick = function () { stopRec(); };
	$("sr-pause").onclick = pauseRec;
	/* a new section: a mark the Video Editor shows and splits at (pauses are only kept in the background). Works while paused too, without going on */
	var RL = window.MESNotesRecs;
	function newSec() {
		if (!rec || !recInfo || !recInfo.video) return;
		var t = Math.round(timer.elapsed(performance.now())), a = RL.pure.secAdd(recInfo.sc, t, ""); if (a) recInfo.sc = a.list;
		var n = (recInfo.sc || []).length + 1;
		state(); toast(a ? "Section " + n + " starts here (" + R.fmtTime(t) + ")." + (rec.state === "paused" ? " Still paused." : "") : "Section " + n + " already starts here.");
	}
	function secText() { return rec && recInfo && recInfo.video ? "Section " + ((recInfo.sc || []).length + 1) : ""; }
	$("sr-sec").onclick = $("sr-fsec").onclick = newSec;
	/* the last words and the last picture get in before a pause or a stop (R.tail); a Stop pressed meanwhile follows at once */
	var tailing = false, thenStop = false;
	function ending(fn) { tailing = true; thenStop = false; R.tail(recInfo && recInfo.pic, function () { tailing = false; fn(); if (thenStop) { thenStop = false; stopRec(); } }); }
	/* "Check" (rec-check/check.js): pause, play what is in the file so far with its sound, go on in the same file */
	var chk = null, ears = null;
	function hearSrc(s) { if (ears && s.gain) ears.add({ name: s.kind === "mic" ? "Microphone" + (s.main || !s.label ? "" : " (" + s.label + ")") : "Computer sound" + (s.label ? " (" + s.label + ")" : ""), node: s.gain }); }
	function checkRec() {
		if (!rec || tailing || chk) return;
		if (rec.state === "recording") { var r0 = rec; pauseRec(); return void setTimeout(function w() { if (rec !== r0) return; if (tailing) return void setTimeout(w, 40); if (rec.state === "paused") checkRec(); }, 40); }
		if (window.MESRecHost && MESRecHost.check) MESRecHost.check();
		var r = rec, i = recInfo, heard = ears ? ears.read() : [];
		if (!heard.some(function (x) { return /^Micro/.test(x.name); })) heard.push({ name: "Microphone", off: "not in the recording" });
		if (i.video && !heard.some(function (x) { return /^Comp/.test(x.name); })) heard.push({ name: "Computer sound", off: "not in the recording" });
		chk = window.MESRecCheck.open({
			host: document.fullscreenElement && document.fullscreenElement !== document.documentElement ? document.fullscreenElement : /fill|pfull/.test($("sr-view").className) ? $("sr-view") : $("sr"), video: i.video, ms: timer.elapsed(performance.now()), heard: heard, part: !!i.ring && timer.elapsed(performance.now()) > 40000,
			get: function () { return new Promise(function (res) { var t = setTimeout(res, 500); r.addEventListener("dataavailable", function () { clearTimeout(t); setTimeout(res, 0); }, { once: true }); try { r.requestData(); } catch (e) { /* what is there */ } }).then(function () { return i.ring ? i.ring.blob() : new Blob(i.chunks, { type: i.type.split(";")[0] }); }); },
			onClose: function () { chk = null; state(); }, onGo: function () { if (rec === r && r.state === "paused") pauseRec(); }, onStop: function () { stopRec(); }
		}); state();
	}
	$("sr-check").onclick = $("sr-fcheck").onclick = checkRec;
	function pauseRec() {
		if (!rec || tailing) return; if (chk) { chk.go(); return; }   // its sound must not get into the recording
		if (rec.state === "recording") return ending(function () {
			if (!rec || rec.state !== "recording") return; var now = performance.now();
			if (recInfo) (recInfo.pz = recInfo.pz || []).push(Math.round(timer.elapsed(now))); rec.pause(); timer.pause(now); tickRec(); state();
		});
		var r = rec, H = window.MESRecHost, go = function () { if (rec !== r || r.state !== "paused") return; r.resume(); R.head(recInfo && recInfo.pic); timer.resume(performance.now()); tickRec(); state(); };
		if (H && H.again) H.again().then(go); else go();   // the program: its window, shown for the check, goes out of the picture first
	}
	var cdLeft = 0, bctx = null;
	/* beeps go to the speakers only (not into the recording), and end before the recording starts */
	function beep(f, d) {
		if (!S.beep) return;
		try {
			if (!bctx) { var C = window.AudioContext || window.webkitAudioContext; bctx = new C(); }
			if (bctx.state === "suspended") bctx.resume().catch(function () {});
			var o = bctx.createOscillator(), g = bctx.createGain(), t = bctx.currentTime;
			o.frequency.value = f; o.type = "sine"; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
			o.connect(g); g.connect(bctx.destination); o.start(t); o.stop(t + d + 0.02);
		} catch (e) {}
	}
	function startRec() {
		if (rec || counting || (!srcs.length && !micWanted())) return;
		audioCtx();
		if (S.beep && !bctx) beep(10, 0.01);
		readyDir().then(function (dir) {
			if (S.to === "dir" && caps.folder && !dir) toast("No folder: the recording is kept here for you to download.");
			return ensureMic().then(function () { return dir; });
		}).then(function (dir) {
			if (!srcs.length) { toast("Nothing to record: add a screen, the camera or a microphone."); state(); return; }
			var n = +S.cd || 0, box = $("sr-count");
			var begin = function () { box.hidden = true; counting = false; cdLeft = 0; beep(1175, 0.22); if (pip) paintPip(); setTimeout(function () { go(dir); }, 260); };
			if (!n) { counting = true; state(); return begin(); }
			counting = true; state(); box.hidden = false;
			(function step() {
				if (!counting) { box.hidden = true; cdLeft = 0; if (pip) paintPip(); return; }
				if (n <= 0) return begin();
				cdLeft = n; box.textContent = n--; box.classList.remove("is-pop"); void box.offsetWidth; box.classList.add("is-pop"); beep(740, 0.09); if (pip) paintPip(); setTimeout(step, 1000);
			})();
		});
	}
	/* one screen recorded directly goes through R.steady, so resizing the shared window can't spoil the file; when no frame comes (or the
	   browser has no frame API) the canvas is recorded instead, which keeps its size too */
	function go(dir) {
		var vs = vids(), s = vs[0], pic;
		if (!(S.direct && vs.length === 1 && s.kind === "screen" && !s.crop && R.canSteady())) return go2(dir, null);
		try { pic = R.steady(s.vtrack, function () { return S.bg; }); } catch (e) { return go2(dir, null); }
		counting = true; state();   // Record can't be pressed twice while the first picture comes; Stop cancels
		pic.ready(1500).then(function (z) {
			if (!counting) { pic.stop(); return; }
			counting = false;
			var now = vids(), same = z && now.length === 1 && now[0] === s && !s.crop;   // a camera or a crop may have been added meanwhile
			if (!same) { pic.stop(); return go2(dir, null); }
			pic.hold(); pic.src = s.vtrack; pic.w = z.w; pic.h = z.h; go2(dir, pic);
		});
	}
	function go2(dir, pic) {
		if (!srcs.length) { if (pic) pic.stop(); counting = false; state(); return; }
		/* the mixed sound track is always in the recording, so a microphone added (or switched on) after Record still gets in */
		var vs = vids(), audio = !!audioCtx(), direct = pic ? pic.src : null;
		var tracks = [];
		if (vs.length) tracks.push(pic ? pic.track : cv.captureStream(+S.fps || 30).getVideoTracks()[0]);
		if (audio) tracks.push(mixTrack());
		if (!tracks.length) { toast("Nothing to record."); return; }
		var video = vs.length > 0, p = R.pickType(S.fmt, video, function (t) { return MediaRecorder.isTypeSupported(t); });
		var ow = pic ? pic.w : W, oh = pic ? pic.h : H;
		var opt = { audioBitsPerSecond: 160000, videoKeyFrameIntervalDuration: 2000 }; if (p) opt.mimeType = p.type; if (video) opt.videoBitsPerSecond = R.bitrate(ow, oh, +S.fps, +S.q);
		var stream = new MediaStream(tracks), r;
		try { r = new MediaRecorder(stream, opt); } catch (e) { try { r = new MediaRecorder(stream); } catch (e2) { if (pic) pic.stop(); toast("This browser could not start recording: " + (e2.message || e2.name)); return; } }
		var type = (r.mimeType || (p && p.type) || (video ? "video/webm" : "audio/webm")), ext = R.extOf(type);
		var what = !video ? "Voice recording" : vs.every(function (s) { return s.kind === "camera"; }) ? "Camera recording" : "Screen recording";
		var name = R.unique(R.fileName(what, new Date(), ext), usedNames); usedNames.push(name);
		recInfo = { name: name, type: type, chunks: [], size: 0, video: video, direct: direct, pic: pic, w: ow, h: oh, writer: null, fh: null, wq: Promise.resolve(), canvasTrack: vs.length && !direct ? tracks[0] : null };
		var start = function () {
			r.ondataavailable = function (e) {
				if (!e.data || !e.data.size) return; recInfo.size += e.data.size;
				if (recInfo.ring) recInfo.ring.push(e.data, performance.now());
				if (recInfo.writer) { var d = e.data, w = recInfo.writer; recInfo.wq = recInfo.wq.then(function () { return w.write(d); }).catch(function (er) { recInfo.werr = er; }); }
				else recInfo.chunks.push(e.data);
			};
			r.onstop = function () { finish(r, recInfo); };
			r.onerror = function (e) { toast("Recording error: " + (e.error && e.error.message || "unknown")); };
			ears = window.MESRecCheck.watch(); srcs.forEach(hearSrc);
			rec = r; r.start(1000); R.head(pic); timer.start(performance.now()); $("sr-time").textContent = "0:00"; state(); ensureTick();
		};
		if (dir) dir.getFileHandle(name, { create: true }).then(function (fh) { recInfo.fh = fh; return fh.createWritable(); }).then(function (w) { recInfo.writer = w; recInfo.dir = dir.name; recInfo.ring = window.MESRecCheck.ring(40000); start(); }, function (e) { toast("Could not write into the folder (" + (e.message || e.name) + "): keeping it here."); start(); });
		else start();
	}
	function stopRec() {
		if (counting) { counting = false; cdLeft = 0; state(); if (pip) paintPip(); return; }
		if (!rec) return; if (chk) chk.close();
		if (tailing) { thenStop = true; return; }
		if (rec.state === "recording") ending(stopNow); else stopNow();
	}
	function stopNow() {
		if (!rec) return;
		var r = rec; timer.stop(performance.now()); try { r.stop(); } catch (e) { finish(r, recInfo); }
	}
	function finish(r, info) {
		if (info.done) return; info.done = true; if (ears) { ears.stop(); ears = null; }
		if (rec === r) rec = null;
		if (info.canvasTrack) info.canvasTrack.stop();
		if (info.pic) info.pic.stop();
		document.title = baseTitle; state(); ensureTick();
		var dur = timer.acc;
		var out = { kind: info.video ? "video" : "audio", name: info.name, type: info.type, dur: dur, w: info.w, h: info.h, dir: null };
		var p = info.writer ? info.wq.then(function () { return info.writer.close(); }).then(function () { out.dir = info.dir; out.fh = info.fh; return info.fh.getFile(); })
			: Promise.resolve(new File(info.chunks, info.name, { type: info.type.split(";")[0] }));
		p = p.then(function (file) { return /mp4/.test(info.type) ? fixMp4(file, info, out) : file; });
		/* the sections go into the file itself, so they stay with it (recs.js markBox) */
		if (info.video) p = p.then(function (file) {
			var m = { file: info.name, type: info.type, pz: info.pz || [], sc: info.sc || [], ms: dur }; if (!RL.pure.info(m)) return file;
			if (!info.fh) return new File([RL.marked(file, m)], info.name, { type: file.type });
			return RL.markFile(info.fh, m, file.size).then(function () { return info.fh.getFile(); }).catch(function () { return file; });
		});
		p.then(function (file) { out.file = file; out.size = file.size; if (info.video) RL.saveInfo(file.size, { pz: info.pz || [], sc: info.sc || [], ms: dur }, "record"); addResult(out); toast(out.dir ? "Saved “" + info.name + "” in " + out.dir + "." : "Recording ready below: " + fmtB(file.size) + "."); })
			.catch(function (e) { toast("Could not finish the file: " + (e.message || e.name)); if (info.chunks.length) { out.file = new File(info.chunks, info.name, { type: info.type.split(";")[0] }); out.size = out.file.size; addResult(out); } });
	}
	// Chrome's MediaRecorder writes fragmented MP4 (no length in the header, frames in small pieces): many players and
	// editors then show the wrong length or can't seek. Rewrite it as a normal MP4 (same frames, no re-encoding).
	function loadFix() { return window.MESMp4Fix ? Promise.resolve() : new Promise(function (res, rej) { var s = document.createElement("script"); s.src = "/main_js/mp4-fix.js?v=2"; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
	function fixMp4(file, info, out) {
		var last = 0;
		return loadFix().then(function () { return MESMp4Fix.isFragmented(file); }).then(function (frag) {
			if (!frag) return file;
			toast("Finishing the MP4 so every player sees its length...");
			var prog = function (f) { var pc = Math.round(f * 100); if (pc >= last + 20) { last = pc; toast("Finishing the MP4... " + pc + "%"); } };
			if (info.fh) return info.fh.createWritable().then(function (w) {
				return MESMp4Fix.fix(file, { writable: w, onProgress: prog }).then(function () { return w.close(); }, function (e) { return w.abort().then(function () { throw e; }); });
			}).then(function () { return info.fh.getFile(); });
			return MESMp4Fix.fix(file, { onProgress: prog }).then(function (b) { return new File([b], info.name, { type: info.type.split(";")[0] }); });
		}).catch(function (e) { if (window.console) console.warn("[screen recorder] MP4 fix", e); toast("Kept the file as recorded (" + (e.message || e) + ")."); return file; });
	}
	window.addEventListener("beforeunload", function (e) { if (rec || results.some(function (x) { return !x.dir && !x.saved; })) { e.preventDefault(); e.returnValue = ""; } });

	/* Esc closes a dialog first (and not the Fill window behind it) */
	window.addEventListener("keydown", function (e) { if (e.key === "Escape" && (!$("sr-shotm").hidden || !$("sr-cropm").hidden)) { e.preventDefault(); e.stopPropagation(); closeModals(); } }, true);
	/* keys */
	/* ---------- keyboard shortcuts: presets "mes" (F4 pause / resume, F3 new section, nothing else), "std", "custom" (S.kc), "off" ---------- */
	var KACT = [["rec", "Start / stop recording"], ["pause", "Pause / resume"], ["sec", "New section"], ["shot", "Screenshot"], ["stop", "Stop recording"]];
	if (S.kc.sec == null) S.kc.sec = Object.keys(S.kc).some(function (a) { return S.kc[a] === "F3"; }) ? "" : "F3";   // own keys saved before sections existed
	/* the record keys, on <html> for the MES Recorder Keys extension, which passes them on from other tabs while recording */
	function pubKeys() { var C = { rec: "stop", pause: "pause", sec: "section", shot: "shot", stop: "end" }, m = keymap(); document.documentElement.dataset.mesRecKeys = JSON.stringify(Object.keys(m).filter(function (a) { return m[a] && C[a]; }).map(function (a) { return { k: m[a], c: C[a] }; })); }
	function keymap() { return S.kp === "mes" ? { pause: "F4", sec: "F3" } : S.kp === "off" ? {} : S.kp === "custom" ? S.kc : { rec: "r", pause: "p", shot: "s", sec: "F3" }; }
	function keyName(e) {
		var k = e.key; if (!k || /^(Control|Shift|Alt|Meta|OS|Dead|Unidentified)$/.test(k)) return "";
		if (k === " ") k = "Space"; else if (k.length === 1) k = k.toLowerCase();
		return (e.ctrlKey ? "Ctrl+" : "") + (e.altKey ? "Alt+" : "") + (e.metaKey ? "Cmd+" : "") + (e.shiftKey && k.length > 1 ? "Shift+" : "") + k;
	}
	/* on a Mac the page names Mac keys; ticked, the names printed on a PC (Windows) keyboard plugged into it (S.pckb) */
	var MAC = /Mac/.test(navigator.platform || "");
	function keyMode() { return !MAC ? "" : S.pckb ? "pc" : "mac"; }
	function keyLabel(k) { return !k ? "none" : R.keyName(k, keyMode()); }
	function keyNames() {
		if (!MAC) return; var box = $("sr-kp").closest(".sr-keys"), w = S.pckb ? "Windows" : "Cmd";
		box.querySelectorAll("kbd").forEach(function (el) { if (/^(Ctrl|Cmd|Windows)$/.test(el.textContent)) el.textContent = w; });
		box.querySelectorAll("[data-nomac]").forEach(function (el) { el.hidden = true; });
		$("sr-pckl").hidden = false; $("sr-o-pckb").checked = !!S.pckb;
	}
	$("sr-o-pckb").onchange = function () { S.pckb = this.checked; save(); keyNames(); paintKeys(); };
	function doAct(a) {
		if (a === "rec") { if (rec) stopRec(); else if (counting) stopRec(); else startRec(); }
		else if (a === "pause") { if (rec) pauseRec(); }
		else if (a === "sec") newSec();
		else if (a === "check") checkRec();
		else if (a === "shot") { if (vids().length) shotAll(); }
		else if (a === "stop") stopRec();
	}
	var kwait = null;
	function onKey(e) {
		if (kwait) {
			e.preventDefault(); e.stopPropagation();
			if (e.key !== "Escape") { var nm = keyName(e); if (!nm) return; KACT.forEach(function (x) { if (S.kc[x[0]] === nm) S.kc[x[0]] = ""; }); S.kc[kwait] = nm; save(); }
			kwait = null; paintKeys(); return;
		}
		var t = e.target, typing = t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
		if (!$("sr-shotm").hidden || !$("sr-cropm").hidden) { if (e.key === "Escape") closeModals(); return; }
		var nm = keyName(e); if (!nm) return;
		var plain = nm.length === 1 || nm === "Space" || nm === "Backspace" || nm === "Delete";
		if (typing && plain) return;
		var map = keymap(), hit = null; KACT.forEach(function (x) { if (map[x[0]] && map[x[0]] === nm) hit = x[0]; });
		if (hit) { e.preventDefault(); e.stopPropagation(); doAct(hit); return; }
		if (!typing && (S.kp === "std" || S.kp === "custom") && (nm === "Delete" || nm === "Backspace") && sel >= 0 && srcs[sel] && srcs[sel].r) { e.preventDefault(); srcs[sel].r.hide = true; paintOv(); renderList(); }
	}
	document.addEventListener("keydown", onKey);
	function paintKeys() {
		var map = keymap(), ed = $("sr-kedit");
		ed.innerHTML = S.kp !== "custom" ? "" : KACT.map(function (x) { return '<span class="sr-krow">' + x[1] + ' <button type="button" class="sr-kbtn' + (kwait === x[0] ? " is-wait" : "") + '" data-k="' + x[0] + '" title="Click, then press the key you want (Esc = cancel)">' + (kwait === x[0] ? "Press a key…" : esc(keyLabel(S.kc[x[0]]))) + '</button>' + (S.kc[x[0]] ? '<button type="button" class="sr-mini" data-kc="' + x[0] + '" title="No key for this">✕</button>' : "") + "</span>"; }).join("");
		var t = KACT.filter(function (x) { return map[x[0]]; }).map(function (x) { return keyLabel(map[x[0]]) + " " + x[1].toLowerCase(); });
		$("sr-kbd").textContent = t.length ? "Keys: " + t.join(" · ") : "Keyboard shortcuts are off";
		if (pip) paintPip();
	}
	seg("sr-kp", "kp", function () { kwait = null; paintKeys(); });
	$("sr-kedit").addEventListener("click", function (e) {
		var b = e.target.closest("[data-k]"), c = e.target.closest("[data-kc]");
		if (b) { kwait = kwait === b.dataset.k ? null : b.dataset.k; paintKeys(); }
		else if (c) { S.kc[c.dataset.kc] = ""; save(); paintKeys(); }
	});
	keyNames(); paintKeys();
	/* the ▶❚❚ media key: works from other apps while this tab holds the browser's media session (a silent sound plays while recording) */
	var mAudio = null;
	function silentWav() { var n = 8000, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = function (o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }; w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true); for (var i = 0; i < n; i++) v.setInt16(44 + i * 2, (i % 2) ? 1 : -1, true); return URL.createObjectURL(new Blob([b], { type: "audio/wav" })); }
	function mediaKey() {
		var ms = navigator.mediaSession, on = S.mkey && !!rec && !!ms;
		if (!ms) return;
		if (on) {
			if (!mAudio) { mAudio = new Audio(silentWav()); mAudio.loop = true; mAudio.volume = 0.01; }
			if (mAudio.paused) mAudio.play().catch(function () {});
			try { ms.metadata = new MediaMetadata({ title: "MES Screen Recorder", artist: rec.state === "paused" ? "Paused: press ▶❚❚ to resume" : "Recording: press ▶❚❚ to pause" }); } catch (e) {}
			var tog = function () { if (rec) pauseRec(); };
			["play", "pause"].forEach(function (a) { try { ms.setActionHandler(a, tog); } catch (e) {} });
			try { ms.setActionHandler("stop", function () { if (rec) stopRec(); }); } catch (e) {}
			try { ms.playbackState = "playing"; } catch (e) {}
		} else {
			if (mAudio && !mAudio.paused) mAudio.pause();
			["play", "pause", "stop"].forEach(function (a) { try { ms.setActionHandler(a, null); } catch (e) {} });
		}
	}
	$("sr-o-mkey").checked = !!S.mkey; $("sr-o-mkey").onchange = function () { S.mkey = this.checked; save(); mediaKey(); };
	$("sr-o-beep").checked = !!S.beep; $("sr-o-beep").onchange = function () { S.beep = this.checked; save(); };

	/* ---------- results ---------- */
	function addResult(o) {
		o.id = ++seq; o.url = URL.createObjectURL(o.file); results.unshift(o); renderResults();
	}
	function renderResults() {
		$("sr-out").hidden = !results.length;
		$("sr-res").innerHTML = results.map(function (o) {
			var media = o.kind === "video" ? '<video src="' + o.url + '" controls preload="metadata" playsinline></video>' : o.kind === "audio" ? '<audio src="' + o.url + '" controls preload="metadata"></audio>' : '<img src="' + o.url + '" alt="Screenshot">';
			var info = [o.kind === "shot" ? o.w + " × " + o.h : (o.kind === "video" ? o.w + " × " + o.h + " · " : "") + R.fmtTime(o.dur), fmtB(o.size)];
			return '<li class="sr-r sr-r--' + o.kind + '" data-id="' + o.id + '"><div class="sr-rm">' + media + '</div><div class="sr-ri"><b class="sr-rn">' + esc(o.name) + '</b><span class="sr-dim">' + esc(info.join(" · ")) + (o.dir ? " · saved in “" + esc(o.dir) + "”" : o.saved ? " · downloaded" : "") + "</span>" +
				'<div class="sr-ra">' + (o.dir ? "" : '<button type="button" class="tu-btn tu-btn--primary" data-a="dl">⬇ Download</button>') +
				(o.kind === "shot" ? '<button type="button" class="tu-btn" data-a="copy">Copy</button><button type="button" class="tu-btn" data-a="open">Open / crop</button><button type="button" class="tu-btn" data-a="photo">Edit in Photo Editor</button>'
					: (o.kind === "video" ? '<button type="button" class="tu-btn" data-a="video">Open in Video Editor</button>' : "") + '<button type="button" class="tu-btn" data-a="audio">Open in Audio Editor</button>' + (o.kind === "video" && /webm/.test(o.type) ? '<a class="tu-btn tu-btn--ghost" href="/convert-video" target="_blank" rel="noopener">Make it MP4</a>' : "")) +
				'<button type="button" class="tu-btn tu-btn--ghost" data-a="del">Remove</button></div></div></li>';
		}).join("");
		if (window.MESPlayer) $("sr-res").querySelectorAll("video").forEach(function (v) { window.MESPlayer.add(v, { host: v.closest(".sr-r") }); });
	}
	function download(file, name) { var a = document.createElement("a"), u = URL.createObjectURL(file); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); }
	function handTo(page, o) {
		if (!I || !I.handoffSend) { toast("Download it, then open it in the editor."); return; }
		I.handoffSend(page, [{ blob: o.file, name: o.name, type: o.file.type }], function (url) { toast("Your browser blocked the new tab: allow pop-ups, or open " + url); }).catch(function (e) { toast("Could not hand it over: " + (e.message || e)); });
	}
	$("sr-res").addEventListener("click", function (e) {
		var b = e.target.closest("[data-a]"), li = e.target.closest(".sr-r"); if (!b || !li) return;
		var o = results.find(function (x) { return x.id === +li.dataset.id; }); if (!o) return;
		var a = b.dataset.a;
		if (a === "dl") { download(o.file, o.name); o.saved = true; renderResults(); }
		else if (a === "video") handTo("/video", o);
		else if (a === "audio") handTo("/audio", o);
		else if (a === "photo") handTo("/photo", o);
		else if (a === "copy") copyPng(o.file);
		else if (a === "open") { var im = new Image(); im.onload = function () { var c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext("2d").drawImage(im, 0, 0); openShot(c, o); }; im.src = o.url; }
		else if (a === "del") { if (!o.dir && !o.saved && o.kind !== "shot" && !confirm("Remove “" + o.name + "”? It was not downloaded.")) return; URL.revokeObjectURL(o.url); results.splice(results.indexOf(o), 1); renderResults(); }
	});

	/* ---------- screenshots ---------- */
	function copyPng(blobOrCanvas) {
		if (!navigator.clipboard || !window.ClipboardItem) { toast("This browser can't copy pictures: use Save PNG."); return; }
		var p = blobOrCanvas instanceof Blob ? Promise.resolve(blobOrCanvas) : new Promise(function (res) { blobOrCanvas.toBlob(res, "image/png"); });
		navigator.clipboard.write([new ClipboardItem({ "image/png": p })]).then(function () { toast("Copied. Paste it anywhere with " + R.keyName(MAC ? "Cmd+V" : "Ctrl+V", keyMode()) + "."); }, function (e) { toast("Could not copy: " + (e.message || e.name)); });
	}
	function shotAll() { draw(); var c = document.createElement("canvas"); c.width = W; c.height = H; c.getContext("2d").drawImage(cv, 0, 0); openShot(c); }
	function shotOf(s) {
		var v = s.video; if (!real(v)) return;
		var cp = R.cropPx(s.crop, v.videoWidth, v.videoHeight), c = document.createElement("canvas"); c.width = cp.w; c.height = cp.h;
		var x = c.getContext("2d"); if (s.kind === "camera" && s.mirror) { x.translate(cp.w, 0); x.scale(-1, 1); } x.drawImage(v, cp.x, cp.y, cp.w, cp.h, 0, 0, cp.w, cp.h); openShot(c);
	}
	$("sr-shot").onclick = shotAll;
	var shot = null;
	function openShot(c, existing) {
		shot = { c: c, box: null, res: existing || null };
		var sc = $("sr-shotcv"); sc.width = c.width; sc.height = c.height; sc.getContext("2d").drawImage(c, 0, 0);
		$("sr-shotbox").hidden = true; $("sr-shotcrop").disabled = true; $("sr-shotsize").textContent = c.width + " × " + c.height + " px";
		$("sr-shotm").hidden = false; document.documentElement.classList.add("sr-modal-on");
		if (!existing) keepShot();
	}
	function shotName() { return R.unique(R.fileName("Screenshot", new Date(), "png"), usedNames); }
	function keepShot() {
		var c = shot.c, s = shot;
		c.toBlob(function (b) {
			if (!b) return;
			if (s.res) { URL.revokeObjectURL(s.res.url); s.res.file = new File([b], s.res.name, { type: "image/png" }); s.res.size = b.size; s.res.url = URL.createObjectURL(b); s.res.w = c.width; s.res.h = c.height; s.res.saved = false; s.res.dir = null; renderResults(); saveShotToDir(s.res); return; }
			var name = shotName(); usedNames.push(name);
			var o = { kind: "shot", name: name, type: "image/png", file: new File([b], name, { type: "image/png" }), size: b.size, w: c.width, h: c.height };
			addResult(o); s.res = o; saveShotToDir(o);
		}, "image/png");
	}
	function saveShotToDir(o) {
		if (S.to !== "dir" || !dirHandle || !caps.folder) return;
		dirHandle.queryPermission({ mode: "readwrite" }).then(function (p) {
			if (p !== "granted") return;
			return dirHandle.getFileHandle(o.name, { create: true }).then(function (fh) { return fh.createWritable(); }).then(function (w) { return w.write(o.file).then(function () { return w.close(); }); }).then(function () { o.dir = dirHandle.name; renderResults(); });
		}).catch(function () {});
	}
	function boxDrag(wrapId, boxId, getC, setC, onChange) {
		var wrap = $(wrapId), box = $(boxId), d = null;
		function fr(e) { var b = wrap.querySelector("canvas").getBoundingClientRect(); return { x: R.clamp((e.clientX - b.left) / b.width, 0, 1), y: R.clamp((e.clientY - b.top) / b.height, 0, 1) }; }
		wrap.addEventListener("pointerdown", function (e) {
			if (e.button > 0) return; e.preventDefault(); var p = fr(e), c = getC(), h = e.target.dataset && e.target.dataset.h;
			if (h && c) d = { m: h, p: p, c: c }; else if (c && e.target === box) d = { m: "move", p: p, c: c }; else d = { m: "new", p: p };
			try { wrap.setPointerCapture(e.pointerId); } catch (er) {}
		});
		wrap.addEventListener("pointermove", function (e) {
			if (!d) return; var p = fr(e);
			if (d.m === "new") setC(R.cropFromDrag(d.p.x, d.p.y, p.x, p.y, 0.005)); else setC(R.cropEdit(d.c, d.m, p.x - d.p.x, p.y - d.p.y));
			paint();
		});
		function up() { if (d) { d = null; onChange(); } }
		wrap.addEventListener("pointerup", up); wrap.addEventListener("pointercancel", up);
		function paint() { var c = getC(); box.hidden = !c; if (!c) return; box.style.left = c.x * 100 + "%"; box.style.top = c.y * 100 + "%"; box.style.width = c.w * 100 + "%"; box.style.height = c.h * 100 + "%"; onChange(true); }
		return paint;
	}
	var paintShotBox = boxDrag("sr-shotwrap", "sr-shotbox", function () { return shot && shot.box; }, function (c) { if (shot) shot.box = c; }, function () {
		var b = shot && shot.box; $("sr-shotcrop").disabled = !b;
		$("sr-shotsize").textContent = b ? Math.round(b.w * shot.c.width) + " × " + Math.round(b.h * shot.c.height) + " px selected" : shot ? shot.c.width + " × " + shot.c.height + " px" : "";
	});
	$("sr-shotcrop").onclick = function () {
		if (!shot || !shot.box) return; var px = R.cropPx(shot.box, shot.c.width, shot.c.height), c = document.createElement("canvas"); c.width = px.w; c.height = px.h;
		c.getContext("2d").drawImage(shot.c, px.x, px.y, px.w, px.h, 0, 0, px.w, px.h); var res = shot.res; openShot(c, res); keepShot(); paintShotBox();
	};
	$("sr-shotcopy").onclick = function () { if (shot) copyPng(shot.c); };
	$("sr-shotsave").onclick = function () { if (!shot || !shot.res) return; download(shot.res.file, shot.res.name); shot.res.saved = true; renderResults(); };
	$("sr-shotedit").onclick = function () { if (shot && shot.res) handTo("/photo", shot.res); };

	/* ---------- part of the screen (region editor) ----------
	 * A live picture of the capture with a box on it (8 handles, drag inside = move, drag outside = new box). Presets keep their shape. The box is
	 * stored as the capture's crop (fractions), so drawing / layout / screenshots all use it. While recording it can still be moved / resized
	 * (same shape: the video size can't change), and every change shows in the recording at once. */
	var rg = null;
	function screens() { return srcs.filter(function (x) { return x.kind === "screen" && x.vtrack; }); }
	function partTarget() { var c = sel >= 0 ? srcs[sel] : null; return c && c.kind === "screen" && c.vtrack ? c : screens()[0]; }
	function whenPicture(s, fn) { var n = 0; (function w() { if (real(s.video)) return fn(); if (++n < 100 && srcs.indexOf(s) >= 0) setTimeout(w, 100); })(); }
	/* the last box chosen, used again on the next screen */
	function applySaved(s) {
		var v = s.video, r = R.regionFor(S.reg, v.videoWidth, v.videoHeight); if (!r) return;
		s.crop = R.regionToCrop(r, v.videoWidth, v.videoHeight); s.rgp = S.reg.p; reshape(s); relayout(!manual); renderList();
	}
	function paintPart() {
		var t = partTarget(), b = $("sr-partbtn"), f = $("sr-fpart");
		b.hidden = f.hidden = !t;
		if (!t) return;
		var c = t.crop && real(t.video) ? R.cropPx(t.crop, t.video.videoWidth, t.video.videoHeight) : null;
		b.textContent = c ? "▭ Part: " + c.w + " × " + c.h : "▭ Part of the screen"; b.classList.toggle("is-on", !!c);
		f.textContent = c ? "▭ " + c.w + " × " + c.h : "▭ Part";
	}
	$("sr-partbtn").onclick = function () { var t = partTarget(); if (t) openCrop(t); };
	$("sr-fpart").onclick = $("sr-partbtn").onclick;
	(function presets() {
		$("sr-rgp").innerHTML = R.REGIONS.map(function (p) { return '<button type="button" data-v="' + p.id + '" aria-pressed="false" title="' + (p.w ? p.w + " × " + p.h + " screen pixels" : p.id === "full" ? "Record the whole capture" : "Any size: drag the box") + '">' + esc(p.label) + "</button>"; }).join("");
	})();
	function openCrop(s) {
		var v = s.video; if (!real(v)) { toast("Wait until the capture shows a picture."); return; }
		var sw = v.videoWidth, sh = v.videoHeight, r, p;
		if (s.crop) { r = R.cropToRegion(s.crop, sw, sh); p = s.rgp || R.regionMatch(r, sw, sh); }
		else {
			p = S.reg && S.reg.p && S.reg.p !== "full" ? S.reg.p : "1080";
			r = R.regionFor(S.reg, sw, sh); var pp = R.region(p);
			if (!r) r = pp && pp.w ? R.presetRect(sw, sh, pp.w, pp.h) : R.presetRect(sw, sh, Math.round(sw * 0.6), Math.round(sh * 0.6));
		}
		rg = { s: s, sw: sw, sh: sh, r: r, p: p, at: (S.reg && S.reg.at) || "own", old: s.crop };
		sizeRgCanvas(); drawRg();
		var m = $("sr-cropm"), fe = document.fullscreenElement || document.webkitFullscreenElement;
		if (fe && !fe.contains(m)) { m.__home = m.parentNode; fe.appendChild(m); }   // a dialog outside the full-screen element would not show
		m.hidden = false; document.documentElement.classList.add("sr-modal-on");
		$("sr-rgp").classList.toggle("is-rec", !!rec);
		$("sr-rgnote").textContent = rec ? "Recording: moves and resizes show in the video at once. The shape stays the same while recording (the video size can't change)." :
			"This preview is live. Your browser can't draw the box on your real screen, so keep this window where you can see it and move your other windows into the box.";
		$("sr-cropok").textContent = rec ? "Done" : "Use this part";
		paintRg();
	}
	function sizeRgCanvas() { var c = $("sr-cropcv"), k = Math.min(1, 1600 / rg.sw, 1000 / rg.sh); c.width = Math.max(2, Math.round(rg.sw * k)); c.height = Math.max(2, Math.round(rg.sh * k)); }
	function drawRg() {
		if (!rg) return; var v = rg.s.video; if (!real(v)) return;
		if (v.videoWidth !== rg.sw || v.videoHeight !== rg.sh) {   // the shared window changed size: keep the box inside
			var kx = v.videoWidth / rg.sw, ky = v.videoHeight / rg.sh; rg.sw = v.videoWidth; rg.sh = v.videoHeight;
			rg.r = R.regionEdit({ x: rg.r.x * kx, y: rg.r.y * ky, w: Math.min(rg.r.w, rg.sw), h: Math.min(rg.r.h, rg.sh) }, "move", 0, 0, rg.sw, rg.sh);
			sizeRgCanvas(); paintRg();
		}
		var c = $("sr-cropcv"); c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
	}
	function rgRatio() { return rec ? rg.r.w / rg.r.h : R.regionRatio(rg.p); }
	function paintRg() {
		if (!rg) return; var r = rg.r, box = $("sr-cropbox"), rr = R.regionRound(r, rg.sw, rg.sh), full = rg.p === "full", pp = R.region(rg.p);
		box.hidden = full;
		box.style.left = r.x / rg.sw * 100 + "%"; box.style.top = r.y / rg.sh * 100 + "%"; box.style.width = r.w / rg.sw * 100 + "%"; box.style.height = r.h / rg.sh * 100 + "%";
		$("sr-rglab").textContent = rr.w + " × " + rr.h;
		[].forEach.call($("sr-rgp").querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === rg.p)); b.disabled = !!rec; });
		var wi = $("sr-rgw"), hi = $("sr-rgh"); if (document.activeElement !== wi) wi.value = full ? rg.sw : rr.w; if (document.activeElement !== hi) hi.value = full ? rg.sh : rr.h; wi.disabled = hi.disabled = full || !!rec;
		var showAt = !rec && pp && pp.w && (rr.w !== pp.w || rr.h !== pp.h);
		$("sr-rgat").hidden = !showAt;
		[].forEach.call($("sr-rgat").querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === rg.at)); if (b.dataset.v === "preset" && pp && pp.w) b.textContent = "Video = " + pp.w + " × " + pp.h; if (b.dataset.v === "own") b.textContent = "Video = " + rr.w + " × " + rr.h + " (sharpest)"; });
		$("sr-cropsize").textContent = full ? "Whole capture: " + rg.sw + " × " + rg.sh + " px" : "Box: " + rr.w + " × " + rr.h + " of " + rg.sw + " × " + rg.sh + " screen pixels";
		if (rec) { rg.s.crop = R.regionToCrop(rr, rg.sw, rg.sh); paintPart(); }   // live while recording
	}
	$("sr-rgp").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b || !rg || rec) return;
		var p = R.region(b.dataset.v); rg.p = p.id;
		if (p.id === "full") rg.r = { x: 0, y: 0, w: rg.sw, h: rg.sh };
		else if (p.w) rg.r = R.presetRect(rg.sw, rg.sh, p.w, p.h, rg.r.x + rg.r.w / 2, rg.r.y + rg.r.h / 2);
		else if (rg.r.w >= rg.sw && rg.r.h >= rg.sh) rg.r = R.presetRect(rg.sw, rg.sh, Math.round(rg.sw * 0.6), Math.round(rg.sh * 0.6));
		paintRg();
	});
	$("sr-rgat").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b || !rg) return; rg.at = b.dataset.v; paintRg(); });
	function typed(which) {
		if (!rg || rec) return; var v = Math.round(+$(which === "w" ? "sr-rgw" : "sr-rgh").value); if (!(v >= 32)) return;
		var ratio = R.regionRatio(rg.p), r = rg.r, cx = r.x + r.w / 2, cy = r.y + r.h / 2, w = r.w, h = r.h;
		if (which === "w") { w = Math.min(v, rg.sw); if (ratio) h = w / ratio; } else { h = Math.min(v, rg.sh); if (ratio) w = h * ratio; }
		if (w > rg.sw) { w = rg.sw; if (ratio) h = w / ratio; } if (h > rg.sh) { h = rg.sh; if (ratio) w = h * ratio; }
		if (!ratio) rg.p = "custom";
		rg.r = R.regionEdit({ x: cx - w / 2, y: cy - h / 2, w: w, h: h }, "move", 0, 0, rg.sw, rg.sh); paintRg();
	}
	$("sr-rgw").addEventListener("change", function () { typed("w"); }); $("sr-rgh").addEventListener("change", function () { typed("h"); });
	(function () {
		var wrap = $("sr-cropwrap"), d = null;
		function pt(e) { return R.toSrc(e.clientX, e.clientY, $("sr-cropcv").getBoundingClientRect(), rg.sw, rg.sh); }
		wrap.addEventListener("pointerdown", function (e) {
			if (e.button > 0 || !rg) return; e.preventDefault();
			var h = e.target.dataset && e.target.dataset.h, inBox = e.target.closest && e.target.closest(".sr-rgbox");
			d = { m: h || (inBox && rg.p !== "full" ? "move" : "new"), p: pt(e), r: rg.r, cx: e.clientX, cy: e.clientY, id: e.pointerId };
			try { wrap.setPointerCapture(e.pointerId); } catch (er) {}
		});
		wrap.addEventListener("pointermove", function (e) {
			if (!d || e.pointerId !== d.id) return; var p = pt(e), ratio = rgRatio(), min = Math.max(32, Math.round(Math.min(rg.sw, rg.sh) * 0.02));
			if (d.m === "new") {
				if (Math.abs(e.clientX - d.cx) < 6 && Math.abs(e.clientY - d.cy) < 6) return;
				if (rg.p === "full") rg.p = "custom";
				rg.r = R.regionFromDrag(d.p.x, d.p.y, p.x, p.y, rg.sw, rg.sh, ratio, min);
			} else rg.r = R.regionEdit(d.r, d.m, p.x - d.p.x, p.y - d.p.y, rg.sw, rg.sh, ratio, min);
			paintRg();
		});
		function up() { d = null; }
		wrap.addEventListener("pointerup", up); wrap.addEventListener("pointercancel", up);
	})();
	$("sr-cropok").onclick = function () {
		if (!rg) return closeModals();
		var s = rg.s, rr = rg.p === "full" ? { x: 0, y: 0, w: rg.sw, h: rg.sh } : R.regionRound(rg.r, rg.sw, rg.sh), pp = R.region(rg.p);
		s.crop = R.regionToCrop(rr, rg.sw, rg.sh); s.rgp = rg.p;
		S.reg = { p: rg.p, r: rr, sw: rg.sw, sh: rg.sh, at: rg.at };
		if (!rec) {
			if (s.crop) { S.size = pp && pp.w && rg.at === "preset" ? pp.w + "x" + pp.h : "auto"; $("sr-size").value = S.size; }
			reshape(s); relayout(!manual);
		}
		save(); rg.old = s.crop; paintOv(); renderList(); paintPart(); closeModals();
	};
	function closeModals() {
		$("sr-shotm").hidden = $("sr-cropm").hidden = true; document.documentElement.classList.remove("sr-modal-on"); shot = null; rg = null;
		var m = $("sr-cropm"); if (m.__home) { m.__home.appendChild(m); m.__home = null; }
	}
	[].forEach.call(document.querySelectorAll(".sr-modal [data-close]"), function (b) { b.addEventListener("click", closeModals); });
	[].forEach.call(document.querySelectorAll(".sr-modal"), function (m) { m.addEventListener("click", function (e) { if (e.target === m) closeModals(); }); });

	/* ---------- pop-out controls (Document Picture-in-Picture, Chrome / Edge / Brave): buttons, timer, countdown, microphone + level bar, shortcuts ---------- */
	$("sr-pop").onclick = function () {
		if (pip) { pip.close(); return; }
		window.documentPictureInPicture.requestWindow({ width: 400, height: 210 }).then(function (w) {
			pip = w; var d = w.document;
			d.body.innerHTML = '<style>html,body{height:100%}body{margin:0;font:14px/1.2 system-ui,sans-serif;background:#16181d;color:#eee;padding:8px;box-sizing:border-box;display:flex;flex-direction:column;gap:7px;position:relative;overflow:hidden}' +
				'.row{display:flex;align-items:center;gap:6px}button{font:inherit;border:0;border-radius:8px;padding:8px 10px;cursor:pointer;background:#2c313a;color:#fff}button:disabled{opacity:.4}#r{font-weight:700}#r.on{background:#dc2626}#t{font-variant-numeric:tabular-nums;font-weight:700;min-width:3.6em;text-align:center;font-size:1.15em}#t.rec{color:#f87171}#t.pz{color:#fbbf24}' +
				'select{font:inherit;flex:1;min-width:0;background:#2c313a;color:#eee;border:1px solid #444b57;border-radius:6px;padding:4px}canvas{width:100%;height:12px;border-radius:3px;display:block}#k{font-size:12px;color:#9aa3ae}' +
				'#cd{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(185,28,28,.94);font-weight:800;font-size:64px;line-height:1}#cd small{font-size:14px;font-weight:600;margin-top:6px}#cd[hidden]{display:none}</style>' +
				'<div class="row"><button id="r">● Rec</button><button id="p" title="Pause / resume">❚❚</button><span id="t">0:00</span><button id="s" title="Screenshot">📸</button></div><div class="row"><button id="c" title="Check the recording so far: it pauses and plays in the main window">👁 Check</button><button id="n" style="flex:1;background:#5b34ad;font-weight:700">⚑ New section</button></div>' +
				'<div class="row"><span title="Microphone">🎤</span><select id="m" aria-label="Microphone"></select></div><canvas id="lv" width="340" height="12"></canvas><div id="k"></div>' +
				'<div id="cd" hidden><span id="cdn">3</span><small>Recording starts…</small></div>';
			d.getElementById("r").onclick = function () { if (rec || counting) stopRec(); else startRec(); };
			d.getElementById("p").onclick = pauseRec; d.getElementById("n").onclick = newSec; d.getElementById("c").onclick = function () { window.focus(); checkRec(); };
			d.getElementById("s").onclick = function () { if (vids().length) shotAll(); };
			d.getElementById("m").onchange = function () { setMic(this.value); };
			d.addEventListener("keydown", onKey);
			var buf = new Float32Array(1024);
			(function lv() { if (pip !== w) return; var mm = mainMic(); meterDraw(d.getElementById("lv"), mm && !mm.muted ? mm.an : null, buf); w.requestAnimationFrame(lv); })();
			w.addEventListener("pagehide", function () { pip = null; $("sr-pop").textContent = "⧉ Pop out the controls"; });
			$("sr-pop").textContent = "Close the pop-out"; paintPip();
		}).catch(function (e) { toast("Could not pop out: " + (e.message || e.name)); });
	};
	function paintPip() {
		if (!pip) return; var d = pip.document, r = d.getElementById("r"); if (!r) return;
		r.textContent = rec ? "■ Stop" : counting ? "✕ Cancel" : "● Rec"; r.className = rec ? "on" : ""; r.disabled = !rec && !counting && !srcs.length && !micWanted();
		d.getElementById("p").disabled = !rec; d.getElementById("p").textContent = rec && rec.state === "paused" ? "▶" : "❚❚";
		var t = d.getElementById("t"); t.textContent = rec ? R.fmtTime(timer.elapsed(performance.now())) : "0:00"; t.className = rec ? (rec.state === "paused" ? "pz" : "rec") : "";
		d.getElementById("s").disabled = !vids().length; d.getElementById("c").disabled = !rec;
		var nb = d.getElementById("n"); nb.disabled = !secText(); nb.textContent = "⚑ New section" + (secText() ? " (now " + ((recInfo.sc || []).length + 1) + ")" : "");
		fillMicSel(d.getElementById("m"));
		var cd = d.getElementById("cd"); cd.hidden = !(counting && cdLeft > 0); d.getElementById("cdn").textContent = cdLeft;
		var map = keymap(), k = KACT.filter(function (x) { return map[x[0]]; }).map(function (x) { return keyLabel(map[x[0]]) + " = " + x[1].toLowerCase(); });
		d.getElementById("k").textContent = (k.length ? k.join(" · ") + " (click this window first)" : "Keyboard shortcuts are off") + (rec && rec.state === "paused" ? " · PAUSED" : "");
	}
	setInterval(function () { if (pip) paintPip(); }, 500);

	/* Fill window / Full screen of the picture card. There a big Record bar floats on the picture (always on screen, even with the controls
	 * hidden), with a labelled "Show controls" button instead of the small edge tab. */
	(function panel() {
		if (!window.MESPanel) return setTimeout(panel, 300);
		window.MESPanel.add($("sr-view"), { bar: $("sr-vbar").querySelector(".sr-vbtns"), stage: $("sr-stage"), onChange: function () { setTimeout(fitStage, 40); paintF(); } });
		if (window.MutationObserver) new MutationObserver(paintF).observe($("sr-view"), { attributes: true, attributeFilter: ["class"] });
		paintF();
	})();
	function paintF() {
		var v = $("sr-view"), side = v.classList.contains("mes-pside"), mini = v.classList.contains("mes-pmini"), b = $("sr-fpanel");
		b.hidden = !side; b.textContent = mini ? "☰ Show controls" : "Hide controls";
		b.setAttribute("aria-pressed", String(!mini));
	}
	$("sr-frec").onclick = function () { $("sr-rec").click(); };
	$("sr-fpause").onclick = pauseRec;
	$("sr-fpanel").onclick = function () { var h = $("sr-view").querySelector(".mes-phide"); if (h) h.click(); setTimeout(paintF, 30); };
	$("sr-fclose").onclick = function () {
		var bs = $("sr-vbar").querySelectorAll(".sr-vbtns .mes-pbtn"), fs = document.fullscreenElement || document.webkitFullscreenElement;
		if (fs && bs[1]) bs[1].click(); else if (bs[0]) bs[0].click();
	};

	relayout(true); renderList(); state(); draw(); listDevices(); paintMic();
	if (micWanted() && navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: "microphone" }).then(function (p) { if (p.state === "granted" && !mainMic()) addMic(micId(), true).catch(function () {}); }).catch(function () {});
	/* testing: MESRecDebug.addStream(stream, "screen"|"camera"|"mic") adds a capture without the browser's picker */
	window.MESRecDebug = {
		addStream: function (st, kind) { var vt = st.getVideoTracks()[0], at = st.getAudioTracks()[0]; var s = addSrc({ kind: kind || "screen", label: kind === "camera" ? "Camera" : kind === "mic" ? "Microphone" : "Screen: test", stream: st, vtrack: vt, shape: "circle", mirror: true }); if (at) hookAudio(s, at); renderList(); return s; },
		srcs: srcs, results: results, region: function (s) { openCrop(s || partTarget()); return rg; }, rg: function () { return rg; }, start: function () { S.cd = "0"; go(null); }, stop: stopRec, state: function () { return { W: W, H: H, rec: rec && rec.state, sel: sel }; }
	};
})();
