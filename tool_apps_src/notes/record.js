/* MES Notes: record a video (window.NTRecord(api)).
 * "This notes page" = share this tab (getDisplayMedia, preferCurrentTab) cropped to the page area with Region Capture where the browser
 * has it (Chrome / Edge / Brave on a computer), so only the page, the pen dot and the camera circle are filmed.
 * "A screen or window" = any screen / window, with the computer's sound where the browser offers it (systemAudio).
 * Sound: microphone + the shared sound, mixed with Web Audio. MediaRecorder writes MP4 where it can, else WebM. Uses MESRec (screen-recorder lib). */
(function () {
	"use strict";
	window.NTRecord = function (api) {
		var $ = api.$, R = window.MESRec, ui = api.ui, RL = window.MESNotesRecs, RP = RL && RL.pure;
		if (!R || !RL || !RL.take) return;
		var KEY = "mes-notes:rec", o = { what: "page", mic: "default", sys: true, cam: false, hide: true, count: true, fmt: "mp4", keys: null, secgo: false, pw: 0, ph: 0, max: false, dest: "", free: false, stay: true };
		try { Object.assign(o, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { /* ignore */ }
		/* keyboard shortcuts for recording: MES's own default is F4 = pause / resume and F3 = new section, everything else off */
		var KEYACTS = [["pause", "Pause / resume"], ["section", "New section (a named mark, see below)"], ["check", "Check the recording so far (pauses it)"], ["start", "Start / stop recording"], ["restart", "Start the take again (throw this one away)"], ["shot", "Screenshot of the page (PNG)"]];
		function mesKeys() { return { pause: "F4", section: "F3", check: "", start: "", restart: "", shot: "" }; }
		if (!o.keys || typeof o.keys !== "object") o.keys = mesKeys();
		if (o.keys.section == null) o.keys.section = Object.keys(o.keys).some(function (a) { return o.keys[a] === "F3"; }) ? "" : "F3";   // settings saved before sections existed
		function keyName(e) {
			var k = e.key; if (!k || /^(Control|Shift|Alt|Meta|OS|Dead|Unidentified|Process)$/.test(k)) return "";
			if (k === " ") k = "Space"; else if (k.length === 1) k = k.toUpperCase();
			return (e.ctrlKey ? "Ctrl+" : "") + (e.altKey ? "Alt+" : "") + (e.shiftKey ? "Shift+" : "") + (e.metaKey ? "Cmd+" : "") + k;
		}
		var capturing = "";
		function paintKeys() {
			var box = $("nt-rkeys"); if (!box) return;
			box.innerHTML = KEYACTS.map(function (a) { var k = o.keys[a[0]] || ""; return '<div class="nt-keyrow"><span>' + api.esc(a[1]) + '</span><kbd class="nt-kname' + (k ? "" : " is-off") + '">' + (capturing === a[0] ? "Press a key…" : api.esc(k ? api.keyName(k) : "Off")) + '</kbd><button type="button" class="nt-b" data-kset="' + a[0] + '">' + (capturing === a[0] ? "Cancel" : "Change") + '</button>' + (k ? '<button type="button" class="nt-b" data-koff="' + a[0] + '" title="Turn this shortcut off">Off</button>' : "") + "</div>"; }).join("") +
				'<div class="nt-keyrow"><button type="button" class="nt-b" data-kdef="1">Back to MES settings (F4 = pause, F3 = new section, the rest off)</button></div>';
		}
		api.recKeys = paintKeys;
		$("nt-rkeys").addEventListener("click", function (e) {
			var b = e.target.closest("button"); if (!b) return;
			if (b.dataset.kset) capturing = capturing === b.dataset.kset ? "" : b.dataset.kset;
			else if (b.dataset.koff) { o.keys[b.dataset.koff] = ""; save(); }
			else if (b.dataset.kdef) { o.keys = mesKeys(); capturing = ""; save(); }
			paintKeys();
		});
		/* one listener, before the page's own keys: catches a new shortcut while "Press a key…" shows, then runs the shortcuts */
		window.addEventListener("keydown", onKey, true);
		function onKey(e) {
			if (capturing) {
				if (e.key === "Escape") { capturing = ""; paintKeys(); e.preventDefault(); e.stopPropagation(); return; }
				var n = keyName(e); if (!n) return;
				e.preventDefault(); e.stopPropagation();
				Object.keys(o.keys).forEach(function (a) { if (o.keys[a] === n) o.keys[a] = ""; });
				o.keys[capturing] = n; capturing = ""; save(); paintKeys(); return;
			}
			if (e.key === "Escape" && popEl.classList.contains("nt-pop--max")) { e.preventDefault(); e.stopPropagation(); setMax(false); return; }   // first Esc: back to the window, not closed
			var name = keyName(e); if (!name || e.repeat) return;
			var act = Object.keys(o.keys).filter(function (a) { return o.keys[a] === name; })[0]; if (!act) return;
			var t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
			/* plain letters, digits and Space stay typing keys while you type in a box */
			if (typing && !/^F\d+$/.test(name) && !/^(Ctrl|Alt|Cmd)\+/.test(name)) return;
			if (!rec && act !== "start") return;
			e.preventDefault(); e.stopPropagation();
			if (act === "pause") pause(); else if (act === "section") section(); else if (act === "check") check(); else if (act === "start") { if (rec) stop(); else start(); } else if (act === "restart") restart(); else if (act === "shot") shot();
		}
		/* the record keys, on <html> for the MES Recorder Keys extension, which passes them on from other tabs while recording */
		function pubKeys() { var C = { pause: "pause", section: "section", start: "stop", restart: "restart", shot: "shot" }; document.documentElement.dataset.mesRecKeys = JSON.stringify(Object.keys(o.keys).filter(function (a) { return o.keys[a] && C[a]; }).map(function (a) { return { k: o.keys[a], c: C[a] }; })); }
		function save() { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* ignore */ } pubKeys(); }
		pubKeys();
		var canShare = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
		var rec = null, timer = new R.Timer(), tick = 0, camStream = null, meterStop = null, panesBefore = true;

		function paint() {
			$("nt-rwhat").querySelectorAll("button").forEach(function (b) { b.classList.toggle("is-on", b.dataset.v === o.what); });
			$("nt-rwhatnote").textContent = o.what === "page"
				? "Your browser asks what to share: pick this tab (" + (window.CropTarget ? "only the page is kept, without the lists and buttons" : "your browser films the whole tab") + "). Videos playing on the page are recorded with their sound."
				: "Your browser asks which screen or window to share. To record the computer's sound, share a whole screen and tick “Also share system audio” (Windows, ChromeOS and newer Macs; if there is no such switch, only a browser tab's sound can be shared)." +
				/* Chrome on a Mac hands the choice to macOS's own picker (a tinted screen with "Share Entire Screen" and Cancel). When that one offers no way to say yes, the page can't help: only Chrome's own picker can */
				(/Macintosh/.test(navigator.userAgent) && !navigator.brave && /Chrome\//.test(navigator.userAgent) ? " Chrome on a Mac: if the screen turns blue with only a Cancel button, click the middle of the screen you want. If nothing happens, open chrome://flags/#use-sc-content-sharing-picker, choose Disabled and relaunch Chrome." : "");
			$("nt-rsyslab").textContent = o.what === "page" ? "Record the sound of videos playing on the page" : "Record the computer's sound (if your browser offers it)";
			$("nt-rsys").checked = o.sys; $("nt-rcam").checked = o.cam; $("nt-rhide").checked = o.hide; $("nt-rcount").checked = o.count; $("nt-rsecgo").checked = o.secgo; $("nt-rstay").checked = o.stay !== false; $("nt-rfmt").value = o.fmt;
			$("nt-rhide").closest("label").hidden = o.what !== "page";
			paintKeys(); paintDest(); paintShare();
		}
		$("nt-rwhat").onclick = function (e) { var b = e.target.closest("button"); if (b) { o.what = b.dataset.v; save(); paint(); } };
		[["nt-rsys", "sys"], ["nt-rcam", "cam"], ["nt-rhide", "hide"], ["nt-rcount", "count"], ["nt-rsecgo", "secgo"], ["nt-rstay", "stay"]].forEach(function (x) { $(x[0]).onchange = function () { o[x[1]] = this.checked; save(); if (x[1] === "stay" && !o.stay && !rec) unshare(); paintShare(); if (x[1] === "cam") camera(o.cam); }; });
		$("nt-rfmt").onchange = function () { o.fmt = this.value; save(); };
		$("nt-rmic").onchange = function () { o.mic = this.value; save(); meter(); };

		function listMics() {
			if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
			navigator.mediaDevices.enumerateDevices().then(function (ds) {
				var mics = ds.filter(function (d) { return d.kind === "audioinput"; }), sel = $("nt-rmic");
				sel.innerHTML = '<option value="">No microphone</option><option value="default">Default microphone</option>' + mics.filter(function (d) { return d.deviceId && d.deviceId !== "default"; }).map(function (d, i) { return '<option value="' + api.esc(d.deviceId) + '">' + api.esc(d.label || "Microphone " + (i + 1)) + "</option>"; }).join("");
				sel.value = Array.prototype.some.call(sel.options, function (x) { return x.value === o.mic; }) ? o.mic : "default";
				if (window.MESSelect && sel.options.length >= 10 && !sel.__mss) { sel.__mss = 1; window.MESSelect.enhance(sel); }
			});
		}
		function micStream() {
			if (!o.mic) return Promise.resolve(null);
			var c = { echoCancellation: true, noiseSuppression: true, autoGainControl: true }; if (o.mic !== "default") c.deviceId = { exact: o.mic };
			return navigator.mediaDevices.getUserMedia({ audio: c }).then(function (s) { listMics(); return s; });
		}
		/* a small live level bar while the panel is open */
		function meter() {
			if (meterStop) meterStop();
			if (!o.mic || $("nt-recp").hidden || rec) return;
			micStream().then(function (s) {
				if (!s) return; var ac = new AudioContext(), an = ac.createAnalyser(); an.fftSize = 512; ac.createMediaStreamSource(s).connect(an);
				var d = new Float32Array(an.fftSize), cv = $("nt-rmeter"), x = cv.getContext("2d"), on = true;
				(function draw() { if (!on) return; an.getFloatTimeDomainData(d); var sum = 0; for (var i = 0; i < d.length; i++) sum += d[i] * d[i]; var v = R.meter(Math.sqrt(sum / d.length)); x.clearRect(0, 0, cv.width, cv.height); x.fillStyle = v > 0.92 ? "#e11" : v > 0.7 ? "#e8a400" : "#2e9d3b"; x.fillRect(0, 0, cv.width * v, cv.height); requestAnimationFrame(draw); })();
				meterStop = function () { on = false; s.getTracks().forEach(function (t) { t.stop(); }); ac.close(); meterStop = null; };
			}).catch(function () { /* no permission yet */ });
		}
		/* camera circle inside the page area (so it is in the recording); drag to move */
		function camera(on) {
			var box = $("nt-cam"), v = box.querySelector("video");
			if (!on) { if (camStream) camStream.getTracks().forEach(function (t) { t.stop(); }); camStream = null; box.hidden = true; return; }
			navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 640 } } }).then(function (s) { camStream = s; v.srcObject = s; box.hidden = false; }).catch(function (e) { o.cam = false; save(); paint(); api.toast("No camera: " + (e.message || e)); });
		}
		(function camDrag() {
			var box = $("nt-cam");
			box.addEventListener("pointerdown", function (e) {
				e.preventDefault(); box.setPointerCapture(e.pointerId); var sr = api.stage.getBoundingClientRect(), b = box.getBoundingClientRect(), dx = e.clientX - b.left, dy = e.clientY - b.top;
				function mv(ev) { box.style.left = Math.max(0, Math.min(sr.width - b.width, ev.clientX - sr.left - dx)) + "px"; box.style.top = Math.max(0, Math.min(sr.height - b.height, ev.clientY - sr.top - dy)) + "px"; box.style.right = box.style.bottom = "auto"; }
				function up() { box.removeEventListener("pointermove", mv); box.removeEventListener("pointerup", up); }
				box.addEventListener("pointermove", mv); box.addEventListener("pointerup", up);
			});
			box.addEventListener("wheel", function (e) { e.preventDefault(); var w = Math.max(90, Math.min(420, box.offsetWidth * (e.deltaY < 0 ? 1.1 : 0.9))); box.style.width = box.style.height = w + "px"; }, { passive: false });
		})();

		$("nt-recbtn").onclick = function () {
			if (rec) { stop(); return; } if (starting) return;
			if (!canShare) { api.toast("This browser can't record the screen. Use Chrome, Edge or Brave on a computer."); return; }
			api.openPop("nt-recp"); paint(); paintRecs(); listMics(); meter(); paintRoom();
		};
		$("nt-recp").querySelector("[data-close]").addEventListener("click", function () { setMax(false); if (meterStop) meterStop(); });
		$("nt-rgo").onclick = start;
		$("nt-recstop").onclick = function () { stop(); };
		$("nt-recpause").onclick = function () { pause(); };
		$("nt-recsec").onclick = function () { section(); }; $("nt-reccheck").onclick = check;
		$("nt-recpip").onclick = popOut;
		api.recKey = function () { return false; };

		/* ---------- the share kept open after Stop (option "stay"). A page can't tell the browser which screen to pick, and the browser leaves
		   full screen to ask; so the picked one stays shared (paused: no pictures are taken) and the next recording uses it straight away. ---------- */
		var held = null;   // {s: the MediaStream, what, sys, box}
		function heldLive() { return !!held && held.s.getVideoTracks()[0].readyState === "live"; }
		function canReuse() { return heldLive() && held.what === o.what && (held.sys || !o.sys); }
		function unshare() { if (held) held.s.getTracks().forEach(function (t) { t.stop(); }); held = null; paintShare(); }
		function heldName() { var d = held.s.getVideoTracks()[0].getSettings().displaySurface; return held.what === "page" ? "This notes page" : d === "window" ? "The window you picked" : d === "browser" ? "The tab you picked" : "The screen you picked"; }
		function paintShare() {
			var live = heldLive() && !rec && !starting, re = live && canReuse(); $("nt-recquick").hidden = !re; $("nt-rother").hidden = !re;
			$("nt-rshared").textContent = re ? heldName() + " is still shared (paused, nothing is filmed): ● Start recording begins at once." : "";
		}
		$("nt-recnow").onclick = function () { start(); };
		$("nt-recunshare").onclick = function () { unshare(); api.toast("The screen is no longer shared. The next recording asks what to share again."); };
		$("nt-rother").onclick = function () { unshare(); start(); };

		function start() {
			if (rec) return; if (meterStop) meterStop();
			var page = o.what === "page", vopt = { frameRate: { ideal: 30 } };
			var dopt = { video: vopt, audio: o.sys ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : false };
			if (page) { dopt.preferCurrentTab = true; dopt.selfBrowserSurface = "include"; dopt.video.displaySurface = "browser"; }
			else { dopt.selfBrowserSurface = "exclude"; dopt.systemAudio = o.sys ? "include" : "exclude"; dopt.monitorTypeSurfaces = "include"; dopt.surfaceSwitching = "include"; dopt.video.displaySurface = "monitor"; }
			if (o.sys) dopt.audio.suppressLocalAudioPlayback = false;
			var disp, mic, pic, shown = false, reuse = canReuse(); if (starting) return; curBox = null; starting = true;
			if (!reuse) unshare(); paintShare();
			var full = !!document.fullscreenElement && window.MESPanel && window.MESPanel.keepFull; if (full && !reuse) window.MESPanel.keepFull();
			(reuse ? Promise.resolve(held.s) : navigator.mediaDevices.getDisplayMedia(dopt)).then(function (s) {
				disp = s; var vt = s.getVideoTracks()[0];
				if (reuse) { s.getTracks().forEach(function (t) { t.enabled = true; }); curBox = held.box; return; }
				vt.addEventListener("ended", function () { if (held && held.s === s) held = null; if (rec && rec.disp === s) stop(); else paintShare(); });
				var settings = vt.getSettings ? vt.getSettings() : {};
				if (page && (!settings.displaySurface || settings.displaySurface === "browser")) {
					/* Element Capture (restrictTo) films only the page and what is inside it: toolbars, menus, toasts and the
					   record strip above or over it are left out even when they overlap. Region Capture (cropTo) only cuts the
					   picture to the page's box, so anything drawn over it would still show. */
					var cropIt = function () { return window.CropTarget && vt.cropTo ? window.CropTarget.fromElement(api.stage).then(function (t) { return vt.cropTo(t); }) : Promise.reject(new Error("no crop")); };
					var job = window.RestrictionTarget && vt.restrictTo ? window.RestrictionTarget.fromElement(api.stage).then(function (t) { return vt.restrictTo(t); }).catch(cropIt) : cropIt();
					return job.then(function () { curBox = "stage"; }, function () { curBox = "tab"; api.toast("Your browser films the whole tab (it can't keep only the page). Chrome, Edge or Brave on a computer can."); });
				}
			}).then(function () { return full && !reuse ? window.MESPanel.backFull() : null; }).then(function () { pic = R.steady(disp.getVideoTracks()[0], function () { return document.body.classList.contains("dark-mode") ? "#1e1f22" : "#fff"; }); return micStream().catch(function (e) { api.toast("No microphone: " + (e.message || e)); return null; }); }).then(function (m) {
				mic = m;
				setMax(false); api.closePop("nt-recp"); RL.persist();
				if (page && o.hide) { panesBefore = ui.panes; api.setPanes(false); }
				/* the bar with the time and buttons comes up before the first frame: it can make the page a little lower */
				$("nt-recbtn").hidden = true; $("nt-recbar").hidden = false; $("nt-recbar").classList.remove("is-paused"); $("nt-recpause").textContent = "❚❚"; $("nt-rectime").textContent = "0:00"; $("nt-recsecn").textContent = "Section 1"; api.recOn(true); shown = true;
				return o.count ? countdown() : null;
			}).then(function () { return new Promise(function (res) { setTimeout(res, 350); }); }).then(function () { return pic.ready(1500); }).then(function () {
				if (disp.getVideoTracks()[0].readyState === "ended") throw new Error("the sharing was stopped before it began.");
				begin(disp, mic, pic);
			}).catch(function (e) {
				if (full) window.MESPanel.backFull(); held = null; if (pic) pic.stop();
				if (disp) disp.getTracks().forEach(function (t) { t.stop(); }); if (mic) mic.getTracks().forEach(function (t) { t.stop(); });
				if (shown) after();
				if (e && e.name === "NotAllowedError") return;
				api.toast("Could not start recording: " + (e && e.message || e));
			}).then(function () { starting = false; paintShare(); });
		}
		var starting = false;
		function countdown() {
			var el = $("nt-count"); el.hidden = false; var n = 3;
			return new Promise(function (res) { (function step() { if (n === 0) { el.hidden = true; return res(); } el.textContent = n--; setTimeout(step, 800); })(); });
		}
		function begin(disp, mic, pic) {
			var vt0 = disp.getVideoTracks()[0]; pic.hold();
			var tracks = [pic.track], ac = null, audio = [];
			var da = o.sys ? disp.getAudioTracks()[0] : null, box = curBox, what = o.what;
			if (da && mic) {
				ac = new AudioContext(); var dest = ac.createMediaStreamDestination();
				ac.createMediaStreamSource(new MediaStream([da])).connect(dest);
				ac.createMediaStreamSource(mic).connect(dest);
				audio = dest.stream.getAudioTracks();
			} else if (da) audio = [da]; else if (mic) audio = mic.getAudioTracks();
			tracks = tracks.concat(audio);
			var stream = new MediaStream(tracks), pick = R.pickType(o.fmt, true, function (t) { return window.MediaRecorder && MediaRecorder.isTypeSupported(t); });
			var st = vt0.getSettings ? vt0.getSettings() : {}, w = st.width || 1920, h = st.height || 1080;
			/* a key frame every 2 s: the MP4 is written out piece by piece at key frames (so a crash loses little, and "Check" can show nearly everything) and jumping around in it is quick */
			var mr, mopt = pick ? { mimeType: pick.type, videoBitsPerSecond: R.bitrate(w, h, 30, 1), audioBitsPerSecond: 160000, videoKeyFrameIntervalDuration: 2000 } : {};
			try { mr = new MediaRecorder(stream, mopt); }
			catch (e) { if (ac) ac.close(); throw e; }
			var type = (pick && pick.type) || mr.mimeType || "video/webm", bps = R.bitrate(w, h, 30, 1) + 160000, again = false, self = null, take = null;
			/* the video goes to the browser's storage every few seconds while it is recorded (recs.js), so a refresh or a crash keeps it */
			function newTake() {
				var at = new Date(), name = R.fileName("Notes recording", at, R.extOf(type)), p = where();
				take = RL.take(api.N.uid(10), { name: name.replace(/\.[a-z0-9]+$/i, ""), file: name, type: type.split(";")[0], at: at.getTime(), page: p.page, sec: p.sec, book: p.book, pt: p.pt }, o.keep !== false, function () {
					paintRoom(); api.toast("This browser has no more room: the rest of this take is only in memory. Press Stop and save it to a file soon.");
				});
				if (self) self.take = take;
			}
			newTake();
			function hook(m) {
				m.ondataavailable = function (e) { if (e.data && e.data.size && !again) { take.set({ ms: Math.round(timer.elapsed(performance.now())), pz: self.pz, sc: self.sc }); take.push(e.data); } };
				m.onstop = function () {
					if (again) {
						/* "start again": same screen, microphone and sound, a fresh recorder; the old take is thrown away */
						again = false; take.drop(); newTake();
						try { var m2 = new MediaRecorder(stream, mopt); } catch (x) { api.toast("Could not start again: " + x.message); finish(); return; }
						hook(m2); if (rec) rec.mr = m2; m2.start(1000); R.head(pic); timer.start(performance.now()); $("nt-recbar").classList.remove("is-paused"); $("nt-recpause").textContent = "❚❚"; mark(); paintBar(); api.toast("Started again: the last take was thrown away.");
						return;
					}
					finish();
				};
			}
			hook(mr);
			var ears = window.MESRecCheck.watch([mic ? { name: "Microphone", stream: mic } : { name: "Microphone", off: o.mic ? "not in the recording, it could not be opened" : "not in the recording (none is chosen)" },
				da ? { name: what === "page" ? "Sound of the page" : "Computer sound", stream: new MediaStream([da]) } : { name: what === "page" ? "Sound of the page" : "Computer sound", off: o.sys ? "not in the recording, the browser did not share it" : "not in the recording (switched off)" }]);
			function finish() {
				ears.stop(); after();
				/* keep the share for the next one: its tracks are only switched off (no pictures, no sound) */
				if (o.stay !== false && vt0.readyState === "live") { pic.stop(); pic.track !== vt0 && pic.track.stop(); disp.getTracks().forEach(function (t) { t.enabled = false; }); held = { s: disp, what: what, sys: disp.getAudioTracks().length > 0 || o.sys, box: box }; }
				else disp.getTracks().forEach(function (t) { t.stop(); });
				paintShare(); if (mic) mic.getTracks().forEach(function (t) { t.stop(); }); if (ac) ac.close();
				var rec0 = self, log = curStop(), ms = Math.round(timer.elapsed(performance.now()));
				saving++; take.finish({ ms: ms, pz: rec0.pz, sc: RP.secClean(rec0.sc, ms), s1: "" }).then(function (x) {
					if (log) curSave(x.rec.size, log);
					RL.saveInfo(x.rec.size, x.rec, "notes");
					done(x.rec, x.blob);
				}).catch(function (e) { api.toast("Could not finish the recording: " + (e && e.message || e) + ". What was saved comes back when you reload this page."); }).then(function () { saving--; });
			}
			rec = self = { ears: ears, mr: mr, pic: pic, disp: disp, mic: mic, pz: [], sc: [], take: take, bps: bps, again: function () { again = true; ears.reset(); self.pz = []; self.sc = []; curLog = curBox ? { p: [], k: [] } : null; try { rec.mr.stop(); } catch (x) { again = false; } } };
			mr.start(1000); R.head(pic); timer.start(performance.now()); curStart();
			clearInterval(tick); tick = setInterval(paintBar, 250); roomAt = 0; roomNow = null;
			paintBar(); mark();
			if (pick && pick.fallback) api.toast("Recording as WebM (this browser can't make MP4).");
		}
		/* cursor and clicks of a "This notes page" recording, for the Video Editor's cursor effects and auto zoom (mes.fm/video): positions in
		   0..10000 over what is filmed (the page box when the browser keeps only the page, else the whole tab), times in ms of the recording
		   (pauses left out). Kept in IndexedDB "mes-cursor" under the file's size in bytes, so the editor finds it when the file is handed
		   over or opened later from a folder. Nothing is uploaded. */
		var curBox = null, curLog = null, curLast = null;
		function curPt(e) {
			var b = curBox === "stage" ? api.stage.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
			if (b.width < 2 || b.height < 2) return null;
			return [Math.round((e.clientX - b.left) / b.width * 10000), Math.round((e.clientY - b.top) / b.height * 10000)];
		}
		function curOn(e) {
			if (!curLog || !rec || rec.mr.state !== "recording") return;
			var q = curPt(e); if (!q) return; var t = Math.round(timer.elapsed(performance.now()));
			if (e.type === "pointerdown") { curLog.k.push(t, q[0], q[1], e.button === 2 ? 2 : e.button === 1 ? 1 : 0); curLog.p.push(t, q[0], q[1]); curLast = [t, q[0], q[1]]; return; }
			if (curLast && t - curLast[0] < 33) return;   // ~30 positions a second, only while it moves
			if (curLast && Math.abs(q[0] - curLast[1]) < 4 && Math.abs(q[1] - curLast[2]) < 4) return;
			curLog.p.push(t, q[0], q[1]); curLast = [t, q[0], q[1]];
		}
		function curStart() { curLog = curBox ? { p: [], k: [] } : null; curLast = null; if (!curLog) return; document.addEventListener("pointermove", curOn, { capture: true, passive: true }); document.addEventListener("pointerdown", curOn, { capture: true, passive: true }); }
		function curStop() { document.removeEventListener("pointermove", curOn, true); document.removeEventListener("pointerdown", curOn, true); var l = curLog; curLog = null; return l && (l.p.length || l.k.length) ? l : null; }
		/* ---------- sections: a named, numbered mark where a new part (or a re-recorded one) starts. They are what the Video Editor shows and
		   splits at; pauses are kept too but stay in the background. Pressed while paused it marks the spot and stays paused (option: go on). ---------- */
		function section() {
			if (!rec) return;
			var t = Math.round(timer.elapsed(performance.now())), a = RP.secAdd(rec.sc, t, "");
			if (a) { rec.sc = a.list; rec.take.note({ ms: t, pz: rec.pz, sc: rec.sc }); }
			var n = rec.sc.length + 1;
			if (rec.mr.state === "paused" && o.secgo) pause();
			paintBar(); $("nt-recbar").classList.remove("is-new"); void $("nt-recbar").offsetWidth; $("nt-recbar").classList.add("is-new");
			api.toast(a ? "Section " + n + " starts here (" + R.fmtTime(t) + ")." + (rec.mr.state === "paused" ? " Still paused." : "") : "Section " + n + " already starts here.");
		}
		var roomAt = 0, roomNow = null, roomTold = 0, saving = 0;
		function paintBar() {
			if (!rec) return; var t = timer.elapsed(performance.now()), n = rec.sc.length, from = n ? rec.sc[n - 1].t : 0;
			$("nt-rectime").textContent = R.fmtTime(t);
			$("nt-recsecn").textContent = "Section " + (n + 1) + (n ? " · " + R.fmtTime(t - from) : "");
			if (performance.now() - roomAt > 20000 || !roomAt) { roomAt = performance.now(); checkRoom(t); }
			paintPip(t, n, from);
		}
		/* how long the browser can still go on keeping this recording */
		function checkRoom(t) {
			var r0 = rec; if (o.keep === false) return;
			RL.estimate().then(function (est) {
				if (!rec || rec !== r0) return;
				/* the first 15 s say little: until then what earlier recordings took, at most what was asked for (rec.bps is BITS a second, room() wants bytes) */
				roomNow = RP.room(est, t > 15000 ? rec.take.bytes() / t * 1000 : Math.min(rec.bps / 8, RP.rate(recs))); paintRoom();
				var step = !roomNow || roomNow.min == null ? 0 : roomNow.min < 3 ? 3 : roomNow.min < 10 ? 2 : roomNow.min < 30 ? 1 : 0;
				if (step > roomTold) { roomTold = step; api.toast("This browser has room for about " + RP.mins(roomNow.min) + " more of this recording. Finish the section, stop, and download or delete older recordings."); }
				if (!step) roomTold = 0;
			});
		}
		function roomText() { return rec && rec.take.failed() ? "⚠ Storage full: stop and save" : roomNow && roomNow.level ? "⚠ Room for " + (roomNow.min != null ? RP.mins(roomNow.min) : RP.bytes(roomNow.left)) : ""; }
		function paintRoom() {
			var w = $("nt-recwarn"), t = roomText(); w.textContent = t; w.hidden = !t;
			if ($("nt-recp").hidden) return;
			RL.estimate().then(function (est) {
				var m = RP.room(est, RP.rate(recs)), el = $("nt-rroom"); if (!m) { el.textContent = ""; return; }
				el.textContent = "Room in this browser for about " + RP.mins(m.min) + " more video" + (m.level ? ". Download and delete older recordings first." : ".") + (o.keep === false ? " (You chose not to keep recordings here.)" : "");
				el.classList.toggle("is-low", !!m.level);
			});
		}
		/* a small always-on-top window with the time, section and buttons, for recording other windows (Chrome, Edge, Brave on a computer) */
		var pip = null;
		function popOut() {
			if (pip) { pip.close(); return; }
			window.documentPictureInPicture.requestWindow({ width: 350, height: 128 }).then(function (w) {
				pip = w; var d = w.document;
				d.body.innerHTML = '<style>html,body{height:100%}body{margin:0;font:14px/1.2 system-ui,sans-serif;background:#16181d;color:#eee;padding:9px;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;overflow:hidden}.row{display:flex;align-items:center;gap:6px}button{font:inherit;border:0;border-radius:8px;padding:9px 11px;cursor:pointer;background:#2c313a;color:#fff}#n{flex:1;font-weight:700;background:#5b34ad}#x{background:#dc2626;font-weight:700}#t{font-size:1.3em;font-weight:700;font-variant-numeric:tabular-nums;color:#f87171}#t.p{color:#fbbf24}#s{color:#cbbcf5}#w{color:#fbbf24;font-size:12px;margin-left:auto}#k{font-size:12px;color:#9aa3ae}</style>' +
					'<div class="row"><span id="t">0:00</span><span id="s"></span><span id="w"></span></div><div class="row"><button id="p" title="Pause / resume">❚❚</button><button id="c" title="Check the recording so far">👁</button><button id="n">⚑ New section</button><button id="x">■ Stop</button></div><div id="k"></div>';
				d.title = "MES Notes recording";
				d.getElementById("p").onclick = function () { pause(); }; d.getElementById("n").onclick = function () { section(); }; d.getElementById("c").onclick = function () { window.focus(); check(); }; d.getElementById("x").onclick = function () { stop(); };
				d.addEventListener("keydown", onKey, true);
				w.addEventListener("pagehide", function () { pip = null; $("nt-recpip").setAttribute("aria-pressed", "false"); });
				$("nt-recpip").setAttribute("aria-pressed", "true"); paintBar();
			}).catch(function (e) { api.toast("Could not open the small window: " + (e.message || e)); });
		}
		function paintPip(t, n, from) {
			if (!pip || !rec) return; var d = pip.document, p = rec.mr.state === "paused", k = [["pause", "pause"], ["section", "new section"]].filter(function (x) { return o.keys[x[0]]; }).map(function (x) { return o.keys[x[0]] + " = " + x[1]; });
			d.getElementById("t").textContent = R.fmtTime(t); d.getElementById("t").className = p ? "p" : ""; d.getElementById("p").textContent = p ? "▶" : "❚❚";
			d.getElementById("s").textContent = "Section " + (n + 1) + (n ? " · " + R.fmtTime(t - from) : "") + (p ? " · paused" : ""); d.getElementById("w").textContent = roomText();
			d.getElementById("k").textContent = k.length ? k.join(" · ") + " (click this window first)" : "";
		}
		if (!window.documentPictureInPicture) $("nt-recpip").hidden = true;
		function curSave(size, log) {
			if (!window.indexedDB) return;
			var r = indexedDB.open("mes-cursor", 1); r.onupgradeneeded = function () { r.result.createObjectStore("c"); };
			r.onsuccess = function () {
				var db = r.result, tx = db.transaction("c", "readwrite"), st = tx.objectStore("c"), now = Date.now(), cr = st.openCursor();
				cr.onsuccess = function () { var c = cr.result; if (!c) return; if (!c.value || now - c.value.at > 90 * 86400e3) c.delete(); c.continue(); };
				st.put({ v: 1, at: now, src: "notes", p: log.p, k: log.k, hid: false }, String(size));
				tx.oncomplete = function () { db.close(); }; tx.onerror = function () { db.close(); };
			};
		}
		function restart() { if (!rec || !rec.again || tailing) return; if (chk) chk.close(); if (rec.mr.state === "paused") { try { rec.mr.resume(); } catch (e) { /* ignore */ } } rec.again(); }
		/* a picture of what is being recorded (the cropped page, or the shared screen), saved as a PNG */
		function shot() {
			if (!rec) return; var vt = rec.disp.getVideoTracks()[0]; if (!vt) return;
			var grab = window.ImageCapture ? new window.ImageCapture(vt).grabFrame() : new Promise(function (res, rej) { var v = document.createElement("video"); v.muted = true; v.playsInline = true; v.srcObject = new MediaStream([vt]); v.onloadeddata = function () { createImageBitmap(v).then(function (b) { v.srcObject = null; res(b); }, rej); }; v.play().catch(rej); });
			grab.then(function (bm) {
				var c = document.createElement("canvas"); c.width = bm.width; c.height = bm.height; c.getContext("2d").drawImage(bm, 0, 0);
				c.toBlob(function (b) { if (!b) return; var d = new Date(), p = function (x) { return (x < 10 ? "0" : "") + x; }; api.download(b, "Notes screenshot " + d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + "." + p(d.getMinutes()) + "." + p(d.getSeconds()) + ".png"); api.toast("Screenshot saved."); }, "image/png");
			}).catch(function (e) { api.toast("Could not take the screenshot: " + (e.message || e)); });
		}
		/* the last words and the last picture get in before a pause or a stop (R.tail); a Stop pressed meanwhile follows at once */
		var tailing = false, thenStop = false;
		function ending(fn) { var r = rec; tailing = true; thenStop = false; R.tail(r.pic, function () { tailing = false; if (rec !== r) return; fn(); if (thenStop) { thenStop = false; stop(); } }); }
		/* "Check" (rec-check/check.js): pause, play what is in the file so far with its sound, go on in the same file */
		var chk = null;
		function check() {
			if (!rec || tailing || chk) return;
			if (rec.mr.state === "recording") return ending(function () { pause(true); check(); });
			var r = rec, ms = timer.elapsed(performance.now()); $("nt-reccheck").disabled = true;
			chk = window.MESRecCheck.open({
				host: $("nt"), video: true, ms: ms, heard: r.ears.read(),
				/* what the recorder still holds is asked for first; it comes as an ordinary piece */
				get: function () { return new Promise(function (res) { var t = setTimeout(res, 500); r.mr.addEventListener("dataavailable", function () { clearTimeout(t); setTimeout(res, 0); }, { once: true }); try { r.mr.requestData(); } catch (e) { /* what is there */ } }).then(function () { return r.take.peek(); }); },
				onClose: function () { chk = null; $("nt-reccheck").disabled = false; },
				onGo: function () { if (rec === r && r.mr.state === "paused") pause(); }, onStop: function () { stop(); }
			});
		}
		function pause(now) {
			if (!rec || tailing) return; if (chk) { chk.go(); return; }   // its sound must not get into the recording
			if (rec.mr.state === "recording" && now !== true) return ending(function () { pause(true); });
			if (rec.mr.state === "recording") { (rec.pz = rec.pz || []).push(Math.round(timer.elapsed(performance.now()))); rec.mr.pause(); timer.pause(performance.now()); $("nt-recbar").classList.add("is-paused"); $("nt-recpause").textContent = "▶"; }
			else if (rec.mr.state === "paused") { rec.mr.resume(); R.head(rec.pic); timer.resume(performance.now()); $("nt-recbar").classList.remove("is-paused"); $("nt-recpause").textContent = "❚❚"; }
			rec.take.note({ ms: Math.round(timer.elapsed(performance.now())), pz: rec.pz, sc: rec.sc });
			mark(); paintBar();
		}
		/* the page comes back only once the recorder has really stopped: the lists reappearing would change the size of the last frames */
		function after() {
			$("nt-recbtn").hidden = false; $("nt-recbar").hidden = true; api.recOn(false);
			if (o.what === "page" && o.hide) api.setPanes(panesBefore);
			mark();
		}
		function stop() {
			if (!rec) return; if (chk) chk.close(); if (tailing) { thenStop = true; return; }
			if (rec.mr.state === "recording") ending(stopNow); else stopNow();
		}
		function stopNow() {
			if (!rec) return; if (chk) chk.close(); var r = rec; rec = null;
			timer.stop(performance.now()); clearInterval(tick); if (pip) pip.close(); roomNow = null; $("nt-recwarn").hidden = true;
			try { if (r.mr.state !== "inactive") r.mr.stop(); } catch (e) { /* ignore */ }
			mark();
		}
		/* ---------- the recordings: kept in this browser (recs.js: one shared store with mes.fm/notes-record), named, ordered, shown by page /
		   section / notebook. A recording is tied to the page that was open when it was made. `recs` = the stored list + the ones of this visit only. ---------- */
		if (o.keep == null) o.keep = true;
		if (!o.show) o.show = "page";
		var recs = [], sess = {}, curRec = "", dragRec = null;
		function load() { return RL.list().then(function (l) { recs = recs.filter(function (r) { return r.mem; }).concat(l); paintRecs(); }).catch(function (e) { api.toast("Could not read the recordings: " + (e.message || e)); }); }
		RL.onChange(load);
		RL.recover().then(function (rs) {
			if (rs.length) { o.show = "all"; api.toast((rs.length > 1 ? rs.length + " recordings were" : "A recording was") + " cut short last time. What was filmed is saved: press ● Record to see it."); }
			return RL.empty(false);
		}).catch(function () { /* ignore */ }).then(load).then(function () { return RL.get("recdir").then(function (h) { dirH = dirH || h || null; }).then(mendOld); }).catch(function () { /* the button is still there */ });
		function apply(op) { return RL.apply(op).catch(function (e) { api.toast("Could not save the list of recordings: " + (e.message || e)); load(); }); }
		function where() {
			var L = api.lib(), pg = api.page(), m = pg && L && api.N.find(L.pages, pg.id), sec = m ? m.sec : api.cur.sec, sm = L && api.N.find(L.secs, sec);
			return { page: pg ? pg.id : "", sec: sec || "", book: (sm && sm.book) || api.cur.book || "", pt: m ? api.N.untitled(m) : "" };
		}
		function pageName(r) {
			var L = api.lib(), m = L && r.page && api.N.find(L.pages, r.page);
			if (m) return api.N.untitled(m);
			return r.pt ? r.pt + " (page deleted)" : "No page";
		}
		function shown() {
			var w = where(), q = ($("nt-rq").value || "").trim().toLowerCase();
			return recs.filter(function (r) {
				if (o.show === "page" && r.page !== w.page) return false;
				if (o.show === "sec" && r.sec !== w.sec) return false;
				if (o.show === "book" && r.book !== w.book) return false;
				return !q || [r.name, pageName(r)].concat((r.sc || []).map(function (x) { return x.n; })).join(" ").toLowerCase().indexOf(q) >= 0;
			});
		}
		function fmtDate(ms) { var d = api.N.dateText(ms); return d.date + " " + d.time; }
		function paintRecs() {
			var box = $("nt-rdone"); if (!box) return;
			box.hidden = !recs.length; if (!recs.length) return;
			$("nt-rshow").value = o.show; $("nt-rkeep").checked = o.keep !== false;
			$("nt-rq").hidden = recs.length < 6;
			var list = shown(), html = "", lastGrp = null, grp = o.show !== "page";
			list.forEach(function (r) {
				if (grp) { var g = r.page || "-"; if (g !== lastGrp) { lastGrp = g; var L = api.lib(), live = L && r.page && api.N.find(L.pages, r.page); html += '<div class="nt-rgrp"><span>' + api.esc(pageName(r)) + "</span>" + (live ? '<button type="button" data-ropen="' + api.esc(r.page) + '">Open page</button>' : "") + "</div>"; } }
				html += '<div class="nt-ritem' + (r.id === curRec ? " is-on" : "") + '" role="listitem" data-rid="' + api.esc(r.id) + '"><span class="nt-rgrip" title="Drag to change the order" aria-hidden="true">⠿</span>' +
					'<div class="nt-rmain"><input class="nt-rname" value="' + api.esc(r.name) + '" aria-label="Name of this recording" spellcheck="false"><span class="nt-rmeta">' + api.esc(R.fmtTime(r.ms || 0) + " · " + ((r.size || 0) / 1048576).toFixed(1) + " MB · " + fmtDate(r.at) + ((r.sc || []).length ? " · " + (r.sc.length + 1) + " sections" : "") + (r.mem ? " · this visit only" : "")) + toHtml(r) + "</span></div>" +
					'<button type="button" class="nt-b" data-ract="play" title="Play">▶</button><button type="button" class="nt-b" data-ract="up" title="Move up" aria-label="Move up">↑</button><button type="button" class="nt-b" data-ract="down" title="Move down" aria-label="Move down">↓</button><button type="button" class="nt-b" data-ract="del" title="Delete" aria-label="Delete">🗑</button></div>';
			});
			if (!list.length) html = '<p class="nt-rempty">No recordings ' + ({ page: "of this page", sec: "in this section", book: "in this notebook", all: "" }[o.show] || "") + ' match. <button type="button" class="nt-b" data-rall="1">Show all ' + recs.length + "</button></p>";
			$("nt-rlist").innerHTML = html;
			paintSend();
			var pl = $("nt-rplayer"), mn = !!o.minp; pl.hidden = mn || !curRec; $("nt-rmin").hidden = !curRec; $("nt-rmin").textContent = mn ? "▸ Show player" : "▾ Hide player"; $("nt-rmin").setAttribute("aria-expanded", mn ? "false" : "true");
		}
		function recById(id) { return recs.filter(function (r) { return r.id === id; })[0]; }
		function blobOf(r) { return sess[r.id] ? Promise.resolve(sess[r.id]) : RL.blob(r); }
		function show(id, play) {
			var r = recById(id); if (!r) return;
			blobOf(r).then(function (b) {
				curRec = id; var v = $("nt-rvideo"); if (v.src) URL.revokeObjectURL(v.src); v.src = URL.createObjectURL(b);
				$("nt-rnow").textContent = r.name; $("nt-rinfo").textContent = R.fmtTime(r.ms || 0) + " · " + (b.size / 1048576).toFixed(1) + " MB";
				if (window.MESPlayer && !v.__mp) { v.__mp = 1; window.MESPlayer.add(v, { host: null, wide: function (on) { $("nt-recp").classList.toggle("nt-pop--full", on); } }); }
				if (play) { o.minp = false; save(); }
				paintRecs(); paintSend(); if (play) v.play().catch(function () { /* ignore */ });
			}).catch(function (e) { api.toast(e.message || String(e)); });
		}
		function done(r, blob) {
			curRec = r.id;
			if (r.mem) { sess[r.id] = blob; recs.unshift(r); if (o.keep !== false) api.toast("The browser has no room to keep this recording: save it to a file now (⬇ Save the video)."); }
			if (o.show !== "all" && o.show !== "page") o.show = "page";
			(r.mem ? Promise.resolve() : load()).then(function () { if (o.dest) send(r.id); if (rec) return; api.openPop("nt-recp"); paint(); paintRecs(); paintRoom(); show(r.id, false); setTimeout(function () { var b = $("nt-recp").querySelector(".nt-recscroll"); b.scrollTop += $("nt-rdone").getBoundingClientRect().top - b.getBoundingClientRect().top - 8; }, 30); });
		}
		function fileName(r) { return RP.fileName(r); }

		/* ---------- where recordings go: every finished one is copied to a folder on this computer or to the person's own OneDrive, Dropbox or
		   Google Drive (straight from this browser, in pieces; cloud-files.js writeBlob). It is always written to the browser's own storage while
		   it runs, so a crash or a lost connection never costs the recording: a copy that failed can be sent again. ---------- */
		var CLOUDDIR = "MES Apps/Notes recordings", dirH = null, dirOk = "", sends = {}, sendQ = Promise.resolve();
		function prov(p) { return window.MESCloud && window.MESCloud.providers[p]; }
		function destName(p) { return p === "folder" ? (dirH ? "“" + dirH.name + "”" : "your folder") : prov(p) ? prov(p).name : p; }
		var canDir = !!window.showDirectoryPicker;
		if (!canDir) { var fo = $("nt-rdest").querySelector('[value="folder"]'); fo.disabled = true; fo.textContent += navigator.brave ? " (turn on brave://flags/#file-system-access-api)" : " (Chrome, Edge or Brave on a computer)"; if (o.dest === "folder") o.dest = ""; }
		function dirState() { return !dirH ? Promise.resolve("") : dirH.queryPermission ? dirH.queryPermission({ mode: "readwrite" }) : Promise.resolve("granted"); }
		RL.get("recdir").then(function (h) { dirH = h || null; paintDest(); }).catch(function () { /* none kept */ });
		function paintDest() {
			var b = $("nt-rdestb"), n = $("nt-rdestn"), p = o.dest; $("nt-rdest").value = p; $("nt-rfree").checked = !!o.free; $("nt-rfreel").hidden = !p; paintSend();
			paintDir("");
			function set(t, btn) { n.textContent = t; b.textContent = btn; b.hidden = !btn; }
			if (!p) return set("Kept in this browser. Save any of them to a file with ⬇.", "");
			if (p !== "folder") return prov(p) && window.MESCloud.signedIn(p) ? set("When you press Stop, the video is copied to " + destName(p) + " › " + CLOUDDIR.split("/").join(" › ") + ".", "") : set("Sign in once, and each recording is copied there when you press Stop.", "Sign in to " + destName(p));
			dirState().then(function (s) {
				if (o.dest !== "folder") return; dirOk = s;
				if (!dirH) set("Pick a folder. One inside your OneDrive, Dropbox or iCloud folder also puts them in the cloud.", "Choose folder…");
				else if (s === "granted") set("When you press Stop, the video is copied into this folder.", "Change folder…");
				else set("The browser needs your OK again to write into “" + dirH.name + "”.", "Allow");
				paintDir(s);
			});
		}
		/* the chosen folder, by name. A page is never told where a folder is on the disk, so a few of the files in it are listed too:
		   that tells two folders called "Recordings" apart. */
		function paintDir(s) {
			var box = $("nt-rdir"), fo = $("nt-rdest").querySelector('[value="folder"]'), h = dirH, tick = paintDir.n = (paintDir.n || 0) + 1;
			if (canDir) fo.textContent = h ? "📁 Folder: " + h.name : "📁 A folder on this computer";
			box.hidden = o.dest !== "folder" || !h; if (box.hidden) return;
			$("nt-rdirn").textContent = h.name;
			if (s !== "granted" || !h.values) { $("nt-rdirl").textContent = ""; return; }
			var names = [], more = false, it = h.values();
			(function next() {
				return it.next().then(function (x) {
					if (x.done) return;
					if (names.length >= 500) { more = true; return; }
					if (x.value.name[0] !== ".") names.push((x.value.kind === "directory" ? "📁 " : "") + x.value.name);
					return next();
				});
			})().then(function () {
				if (tick !== paintDir.n) return;
				var k = names.length;
				$("nt-rdirl").textContent = (k ? "Now in it: " + names.slice(0, 3).join(", ") + (k > 3 ? " and " + (more ? "over " : "") + (k - 3) + " more" : "") + "." : "It is empty now.") + " The browser shows only a folder's name, not where it is on the disk.";
			}, function () { if (tick === paintDir.n) $("nt-rdirl").textContent = "⚠ This folder can't be read. It may have been moved or deleted: choose it again."; });
		}
		function pickDir() { return window.showDirectoryPicker({ id: "mes-notes-recs", mode: "readwrite", startIn: "videos" }).then(function (h) { dirH = h; return RL.setKv("recdir", h).catch(function () { /* this visit only */ }); }); }
		/* make the place usable; must run inside a click (the browser's own windows need one) */
		function ready(p) {
			if (p !== "folder") return prov(p).connect();
			if (!dirH) return pickDir();
			return dirH.requestPermission({ mode: "readwrite" }).then(function (s) { if (s !== "granted") throw new Error("the browser did not get your OK."); });
		}
		function sorry(e) { if (e && (e.name === "AbortError" || e.code === "abort")) return; api.toast("Not connected: " + (e && e.message || e)); }
		$("nt-rdest").onchange = function () { o.dest = this.value; save(); paintDest(); paintRecs(); };
		$("nt-rfree").onchange = function () { o.free = this.checked; save(); };
		$("nt-rdestb").onclick = function () { (o.dest === "folder" && dirH && dirOk === "granted" ? pickDir() : ready(o.dest)).then(null, sorry).then(paintDest); };
		function sizeOf(h) { return window.MESDesk && h.deskPath ? MESDesk.call("info", h.deskPath).then(function (i) { return i.size; }) : h.getFile().then(function (f) { return f.size; }); }
		/* the copy already in the folder: "" = not there (or changed), else {h, name} with the sections in it. Copies made before 2026-12-27 get them
		   added at their end, the video itself is not touched */
		function inFolder(r) {
			if (!dirH || !r.to || r.to.p !== "folder" || !r.to.name || r.to.dir !== dirH.name) return Promise.resolve(null);
			return dirState().then(function (s) { return s === "granted" ? dirH.getFileHandle(r.to.name) : null; }).then(function (h) {
				if (!h) return null; var box = RP.markBox(r, r.size, RP.ext(r));
				return sizeOf(h).then(function (n) {
					if (n === r.size + (box ? box.length : 0)) return { h: h, name: r.to.name };
					return n === r.size && box ? RL.markFile(h, r, r.size).then(function (ok) { return ok ? { h: h, name: r.to.name, added: true } : null; }) : null;
				});
			}).catch(function (e) { if (e && e.name === "NotFoundError") return null; throw e; });
		}
		function noMarks(r) { return !!(r && r.to && r.to.p === "folder" && !r.to.mk && RP.info(r)); }
		/* the program for the computer does that by itself when it starts (a few bytes at the end of each file); in a browser it would write the whole video again, so there it is the button */
		function mendOld() {
			if (!window.MESDesk || !dirH) return; var done = 0;
			recs.filter(function (r) { return !r.mem && noMarks(r) && r.to.dir === dirH.name; }).forEach(function (r) {
				sendQ = sendQ.then(function () { return inFolder(r); }).then(function (x) {
					if (!x) return; var c = recById(r.id); if (!c || !c.to || c.to.name !== x.name) return;
					c.to = Object.assign({}, c.to, { mk: 1 }); if (x.added) done++; return apply({ k: "patch", id: c.id, set: { to: c.to } });
				}).catch(function () { /* moved, or the disk is not there: the button is still there */ });
			});
			sendQ = sendQ.then(function () { if (done) { paintRecs(); api.toast("The sections of " + (done > 1 ? done + " older recordings are" : "an older recording are") + " now inside the video file" + (done > 1 ? "s" : "") + " in “" + dirH.name + "”."); } });
		}
		function toFolder(name, blob) {
			return dirState().then(function (s) {
				if (!dirH || s !== "granted") { var e = new Error(dirH ? "the browser needs your OK again." : "no folder is chosen."); e.code = "perm"; throw e; }
				/* a name nobody uses yet: an existing file is never written over */
				var dot = name.lastIndexOf("."), n = 1;
				function free(nm) { return dirH.getFileHandle(nm).then(function () { n++; return free(name.slice(0, dot) + " (" + n + ")" + name.slice(dot)); }, function (e) { if (e.name === "NotFoundError") return nm; if (e.name === "TypeMismatchError") { n++; return free(name.slice(0, dot) + " (" + n + ")" + name.slice(dot)); } throw e; }); }
				return free(name);
			}).then(function (nm) {
				return dirH.getFileHandle(nm, { create: true }).then(function (h) {
					return h.createWritable().then(function (w) { return w.write(blob).then(function () { return w.close(); }, function (e) { return w.abort().catch(function () { /* ignore */ }).then(function () { throw e; }); }); })
						.then(function () { return sizeOf(h); }).then(function (n) { if (n !== blob.size) throw new Error("only part of the video was written."); return { name: nm, h: h }; })
						.catch(function (e) { return dirH.removeEntry(nm).catch(function () { /* ignore */ }).then(function () { throw e; }); });   // our own empty file, just made
				});
			});
		}
		function toText(r) {
			var s = sends[r.id];
			if (s && s.run) return ["", s.f > 0 ? "copying to " + destName(s.p) + " " + Math.floor(s.f * 100) + "%" : "copying to " + destName(s.p) + "…"];
			if (s && s.e) return ["is-bad", "⚠ not in " + destName(s.p) + " yet"];
			return r.to ? ["is-ok", "✓ in " + (r.to.p === "folder" ? "“" + (r.to.dir || "your folder") + "”" : destName(r.to.p))] : null;
		}
		function toHtml(r) { var t = toText(r); return '<span class="nt-rto ' + (t ? t[0] : "") + '">' + (t ? " · " + api.esc(t[1]) : "") + "</span>"; }
		/* only this line changes while a copy runs, so a name being typed is left alone */
		function paintTo(id) { var r = recById(id), el = $("nt-rlist").querySelector('[data-rid="' + id + '"] .nt-rto'); if (r && el) el.outerHTML = toHtml(r); paintSend(); }
		function paintSend() {
			var b = $("nt-rsend"), r = recById(curRec), s = r && sends[r.id]; b.hidden = !o.dest || !r; if (b.hidden) return;
			b.disabled = !!(s && s.run); b.textContent = s && s.run ? "Copying… " + Math.floor((s.f || 0) * 100) + "%" : (o.dest === "folder" ? "📁 " : "☁ ") + (r.to && r.to.p === o.dest && !(s && s.e) ? "Copy again to " : "Copy to ") + destName(o.dest);
			if (!b.disabled && o.dest === "folder" && noMarks(r) && dirH && r.to.dir === dirH.name) b.textContent = "⚑ Put the sections into the file in " + destName("folder");
		}
		/* only = for the Video Editor: a copy that is there already is enough. Gives {name, h} or null */
		function send(id, only) {
			var p = only ? "folder" : o.dest, got = null; if (p && only && sends[id] && sends[id].run) return sendQ.then(function () { return send(id, true); }); if (!p || sends[id] && sends[id].run) return sendQ;
			var s = sends[id] = { p: p, run: true, f: 0 }; paintTo(id);
			sendQ = sendQ.then(function () {
				var r = recById(id); if (!r) throw new Error("the recording was deleted.");
				return (p === "folder" && (noMarks(r) || only) ? inFolder(r) : Promise.resolve(null)).then(function (have) { return have || blobOf(r).then(function (b) { b = RL.marked(b, r);
					if (p === "folder") return toFolder(fileName(r), b);
					if (!window.MESCloud.signedIn(p)) { var e = new Error("you are not signed in."); e.code = "auth"; throw e; }
					return prov(p).writeBlob(CLOUDDIR, fileName(r), b, function (f) { s.f = f; paintTo(id); });
				}); }).then(function (x) {
					var to = { p: p, name: x.name, at: Date.now(), mk: 1 }; got = x; if (p === "folder") to.dir = dirH.name;
					r = recById(id) || r; r.to = to; delete sends[id];
					return (r.mem ? Promise.resolve() : apply({ k: "patch", id: id, set: { to: to } })).then(function () {
						var where = p === "folder" ? "“" + dirH.name + "”" : destName(p) + " › " + CLOUDDIR.split("/").join(" › ");
						if (x.added) { api.toast("The sections are now inside “" + x.name + "”: they stay with the file wherever you move it."); return; }
						if (only) return;
						if (o.free && !r.mem) { return RL.trash([id]).then(function () { if (curRec === id) { curRec = ""; $("nt-rvideo").pause(); } api.toast("“" + x.name + "” is in " + where + " and was removed from this browser.", function () { RL.restore([id]); }); }); }
						api.toast("“" + x.name + "” is in " + where + ".");
					});
				});
			}).catch(function (e) {
				sends[id] = { p: p, e: e && e.message || String(e), code: e && e.code }; if (!recById(id)) { delete sends[id]; return; }
				api.toast("Not copied to " + destName(p) + ": " + sends[id].e + " The recording is safe in this browser: press “Copy to " + destName(p) + "” to try again.");
			}).then(function () { paintTo(id); paintDest(); return got; });
			return sendQ;
		}
		$("nt-rsend").onclick = function () {
			var id = curRec, s = sends[id], p = o.dest; if (!id || !p) return;
			var need = p === "folder" ? !dirH || dirOk !== "granted" : !window.MESCloud.signedIn(p) || s && s.code === "auth";
			(need ? ready(p) : Promise.resolve()).then(function () { send(id); }, sorry).then(paintDest);
		};
		function setOrder(ids) { recs = RP.apply(recs, { k: "order", ids: ids }); paintRecs(); return apply({ k: "order", ids: ids.filter(function (id) { var r = recById(id); return r && !r.mem; }) }); }
		function moveRec(id, by) {
			var vis = shown().map(function (r) { return r.id; }), i = vis.indexOf(id), j = i + by; if (i < 0 || j < 0 || j >= vis.length) return;
			var t = vis[i]; vis[i] = vis[j]; vis[j] = t; setOrder(vis);
			var el = $("nt-rlist").querySelector('[data-rid="' + id + '"] [data-ract="' + (by < 0 ? "up" : "down") + '"]'); if (el) el.focus();
		}
		function delRec(id) {
			var r = recById(id); if (!r) return; var at = recs.indexOf(r);
			recs.splice(at, 1); if (curRec === id) { curRec = ""; var v = $("nt-rvideo"); v.pause(); if (v.src) URL.revokeObjectURL(v.src); v.removeAttribute("src"); v.load(); } paintRecs();
			if (r.mem) { api.toast("Deleted “" + r.name + "”.", function () { recs.splice(Math.min(at, recs.length), 0, r); paintRecs(); }); return; }
			RL.trash([id]).then(function () { api.toast("Deleted “" + r.name + "”. It can be put back for a day on the recordings page.", function () { RL.restore([id]); }); }).catch(function (e) { api.toast("Could not delete it: " + (e.message || e)); load(); });
		}
		$("nt-rlist").addEventListener("click", function (e) {
			var ro = e.target.closest("[data-ropen]"); if (ro) { api.openPage(ro.dataset.ropen); return; }
			if (e.target.closest("[data-rall]")) { o.show = "all"; save(); paintRecs(); return; }
			var b = e.target.closest("[data-ract]"), it = e.target.closest("[data-rid]"); if (!it) return;
			var id = it.dataset.rid;
			if (!b) { if (!e.target.closest("input, .nt-rgrip")) show(id, false); return; }
			var a = b.dataset.ract;
			if (a === "play") show(id, true); else if (a === "up") moveRec(id, -1); else if (a === "down") moveRec(id, 1); else if (a === "del") delRec(id);
		});
		$("nt-rlist").addEventListener("change", function (e) {
			var inp = e.target.closest(".nt-rname"), it = e.target.closest("[data-rid]"); if (!inp || !it) return;
			var r = recById(it.dataset.rid); if (!r) return; var n = inp.value.trim().slice(0, 120);
			if (!n) { inp.value = r.name; return; }
			r.name = n; if (!r.mem) apply({ k: "patch", id: r.id, set: { name: n } }); if (r.id === curRec) $("nt-rnow").textContent = n;
		});
		$("nt-rlist").addEventListener("keydown", function (e) {
			e.stopPropagation();
			if (e.target.classList.contains("nt-rname") && (e.key === "Enter" || e.key === "Escape")) { if (e.key === "Escape") { var r = recById(e.target.closest("[data-rid]").dataset.rid); if (r) e.target.value = r.name; } e.preventDefault(); e.target.blur(); }
			if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { var it = e.target.closest("[data-rid]"); if (it) { e.preventDefault(); moveRec(it.dataset.rid, e.key === "ArrowUp" ? -1 : 1); } }
		});
		/* drag the ⠿ grip to change the order (mouse, pen or finger) */
		$("nt-rlist").addEventListener("pointerdown", function (e) {
			var g = e.target.closest(".nt-rgrip"); if (!g) return; e.preventDefault();
			var it = g.closest(".nt-ritem"), list = $("nt-rlist"); it.classList.add("is-drag"); g.setPointerCapture(e.pointerId); dragRec = it.dataset.rid;
			function mv(ev) {
				var over = document.elementFromPoint(ev.clientX, ev.clientY), t = over && over.closest && over.closest(".nt-ritem"); if (!t || t === it || t.parentNode !== list) return;
				var r = t.getBoundingClientRect(); list.insertBefore(it, ev.clientY > r.top + r.height / 2 ? t.nextSibling : t);
			}
			function up() {
				g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up); it.classList.remove("is-drag"); dragRec = null;
				setOrder(Array.prototype.map.call(list.querySelectorAll(".nt-ritem"), function (x) { return x.dataset.rid; }));
			}
			g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
		});
		$("nt-rshow").onchange = function () { o.show = this.value; save(); paintRecs(); };
		$("nt-rq").addEventListener("input", paintRecs);
		$("nt-rq").addEventListener("keydown", function (e) { e.stopPropagation(); });
		$("nt-rkeep").onchange = function () {
			o.keep = this.checked; save();
			if (o.keep) recs.filter(function (r) { return r.mem && sess[r.id]; }).reverse().reduce(function (p, r) { return p.then(function () { return RL.put(r, sess[r.id]).then(function () { recs.splice(recs.indexOf(r), 1); delete sess[r.id]; }); }); }, Promise.resolve()).then(load).catch(function (e) { api.toast("Could not keep them: " + (e.message || e)); });
			else api.toast("New recordings will be kept for this visit only. Delete the ones you don't want with 🗑.");
		};
		$("nt-rmin").onclick = function () { o.minp = !o.minp; save(); if (o.minp) $("nt-rvideo").pause(); paintRecs(); };
		function current() { var r = recById(curRec); return r ? blobOf(r).then(function (b) { return { blob: b, name: fileName(r), r: r }; }) : Promise.reject(new Error("Pick a recording first.")); }
		$("nt-rsave").onclick = function () {
			current().then(function (last) {
				last.blob = RL.marked(last.blob, last.r); RL.saveInfo(last.blob.size, last.r, "notes");
				if (window.showSaveFilePicker && window.MESCloud && window.MESCloud.saveNewFile) {
					var ext = last.name.split(".").pop();
					/* saveNewFile: the video is there before the window opens, and what was written is checked (picking an existing file empties it at once) */
					return window.MESCloud.saveNewFile({ make: function () { return last.blob; }, remake: function () { return last.blob; }, opts: { suggestedName: last.name, id: "mes-notes-rec", types: [{ description: "Video", accept: ext === "mp4" ? { "video/mp4": [".mp4"] } : { "video/webm": [".webm"] } }] } })
						.then(function (x) { api.toast("Saved " + x.h.name + "."); }, function (e) { if (e && e.name === "AbortError") return; if (e && e.name) api.toast(e.message || String(e)); api.download(last.blob, last.name); });
				}
				api.download(last.blob, last.name);
			}).catch(function (e) { api.toast(e.message || String(e)); });
		};
		$("nt-rvideoed").onclick = function () {
			var r = recById(curRec); if (!r) { api.toast("Pick a recording first."); return; }
			if (window.MESDesk) {   /* a program of its own can't look into this one's storage: it opens the file in the folder, which carries the sections */
				(dirH && dirOk === "granted" ? Promise.resolve() : ready("folder")).then(function () { paintDest(); return send(r.id, true); }).then(function (x) {
					if (!x) return; if (x.h && x.h.deskPath) return MESDesk.call("video", x.h.deskPath).then(function (how) { api.toast(how === "app" ? "Opening “" + x.name + "” in MES Video Editor…" : "MES Video Editor is not on this computer. Its page opened: get it there, then open “" + x.name + "” with it.", null, 8000); });
				}).catch(sorry); return;
			}
			if (!r.mem) { RL.openInVideo([r], function (u) { api.toast("Allow pop-ups, or open " + u); }); return; }
			var I = window.MESImg; if (!I || !I.handoffSend) { api.download(sess[r.id], fileName(r)); return; }
			RL.saveInfo(sess[r.id].size, r, "notes"); I.handoffSend("/video", [{ blob: sess[r.id], name: fileName(r), type: sess[r.id].type }], function (u) { api.toast("Allow pop-ups, or open " + u); }).catch(function (e) { api.toast("Could not hand it over: " + (e.message || e)); });
		};
		/* the recording window: drag its left edge, bottom edge or bottom left corner (saved), double-click = normal size, ⤢ Fill window (Esc closes) */
		var popEl = $("nt-recp"), scr = null;
		function sizePop() { popEl.style.setProperty("--nt-rw", o.pw ? o.pw + "px" : "30em"); popEl.style.setProperty("--nt-rh", o.ph ? o.ph + "px" : "auto"); }
		function wideNow() { popEl.classList.toggle("is-wide", popEl.clientWidth >= 720); }
		function setMax(on) {
			popEl.classList.toggle("nt-pop--max", !!on); $("nt-rmax").textContent = on ? "✕ Close Fill window" : "⤢ Fill window"; $("nt-rmax").setAttribute("aria-pressed", on ? "true" : "false");
			if (on && scr == null) { scr = document.documentElement.classList.contains("mes-pfill-on"); document.documentElement.classList.add("mes-pfill-on"); }
			else if (!on && scr != null) { if (!scr) document.documentElement.classList.remove("mes-pfill-on"); scr = null; }
			wideNow();
		}
		sizePop();
		if (window.ResizeObserver) new ResizeObserver(wideNow).observe(popEl);
		$("nt-rmax").onclick = function () { setMax(!popEl.classList.contains("nt-pop--max")); };
		/* the edges sit in a strip that does not scroll with the window's content */
		popEl.querySelectorAll("[data-rz]").forEach(function (g) {
			var m = g.dataset.rz;
			function size(w, h) { var R0 = api.root.getBoundingClientRect(); if (m !== "b") o.pw = Math.round(Math.max(300, Math.min(R0.width - 20, w))); if (m !== "l") o.ph = Math.round(Math.max(240, Math.min(R0.height - 70, h))); sizePop(); }
			g.addEventListener("pointerdown", function (e) {
				e.preventDefault(); g.setPointerCapture(e.pointerId); var b = popEl.getBoundingClientRect(), x = e.clientX, y = e.clientY;
				function mv(ev) { size(b.width + x - ev.clientX, b.height + ev.clientY - y); }
				function up() { g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up); save(); }
				g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
			});
			g.addEventListener("dblclick", function () { if (m !== "b") o.pw = 0; if (m !== "l") o.ph = 0; sizePop(); save(); });
			g.addEventListener("keydown", function (e) {
				var d = { ArrowLeft: [30, 0], ArrowRight: [-30, 0], ArrowUp: [0, -30], ArrowDown: [0, 30] }[e.key]; if (!d) return;
				e.preventDefault(); e.stopPropagation(); size(popEl.offsetWidth + d[0], popEl.offsetHeight + d[1]); save();
			});
		});
		/* keys from other apps: MES Recorder Keys (global Ctrl+Shift+8 / 9) and the keyboard's ▶❚❚ media key (a silent sound keeps this tab's media session) */
		function mark() {
			var s = rec ? (rec.mr.state === "paused" ? "paused" : "rec") : ""; document.documentElement.dataset.mesRec = s; mediaKey();
			/* the whole toolbar shows it, never the page: that is what is being filmed */
			$("nt").classList.toggle("nt-recpaused", s === "paused"); $("nt-recstate").textContent = s === "paused" ? "PAUSED" : "REC";
		}
		window.addEventListener("mes-rec-cmd", function (e) { if (e.detail === "pause") pause(); else if (e.detail === "section") section(); else if (e.detail === "restart") restart(); else if (e.detail === "shot") { if (rec) shot(); } else if (e.detail === "stop") { if (rec) stop(); else if (canReuse()) start(); else api.toast("Press ● Record on the page to start: the browser asks what to share, so the first start needs a click."); } });
		var mAudio = null;
		function mediaKey() {
			var ms = navigator.mediaSession; if (!ms) return;
			if (rec) {
				if (!mAudio) { var n = 8000, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = function (q, t) { for (var i = 0; i < t.length; i++) v.setUint8(q + i, t.charCodeAt(i)); }; w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true); mAudio = new Audio(URL.createObjectURL(new Blob([b], { type: "audio/wav" }))); mAudio.loop = true; mAudio.volume = 0.01; }
				if (mAudio.paused) mAudio.play().catch(function () { });
				try { ms.metadata = new MediaMetadata({ title: "MES Notes recording", artist: rec.mr.state === "paused" ? "Paused: press ▶❚❚ to resume" : "Recording: press ▶❚❚ to pause" }); } catch (e) { /* ignore */ }
				["play", "pause"].forEach(function (a) { try { ms.setActionHandler(a, pause); } catch (e) { /* ignore */ } });
				try { ms.setActionHandler("stop", function () { stop(); }); } catch (e) { /* ignore */ }
			} else {
				if (mAudio && !mAudio.paused) mAudio.pause();
				["play", "pause", "stop"].forEach(function (a) { try { ms.setActionHandler(a, null); } catch (e) { /* ignore */ } });
			}
		}
		window.addEventListener("beforeunload", function (e) { if (rec || saving || Object.keys(sends).some(function (k) { return sends[k].run; }) || recs.some(function (r) { return r.mem; })) { e.preventDefault(); e.returnValue = ""; } });
		/* while a tab is being shared, Chrome / Edge / Brave keep a page's full screen inside the tab (the address bar stays).
		   The browser's own full screen (F11, or Fn+F11 / Ctrl+Cmd+F on a Mac) still fills the screen. */
		var fsTold = false;
		document.addEventListener("fullscreenchange", function () {
			if (!rec || !document.fullscreenElement || fsTold) return; fsTold = true;
			api.toast("While this tab is shared, the browser keeps full screen inside the tab. For the whole screen press F11 (" + api.keyName("Ctrl+Cmd+F") + " on a Mac).");
		});
	};
})();
