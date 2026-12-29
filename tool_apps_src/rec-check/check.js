/* "Check": look at and listen to a recording that is still running (window.MESRecCheck). A js_parts file of /notes and /record.
 * The page pauses its recorder, this plays what is really in the file so far, then the same recording goes on.
 *  - ring(ms)      for a recording written straight to the disk: keeps the start of the file and its last ms, enough to play the end
 *  - watch(list)   listens to each source while it records: [{name, stream | node, off}] -> {read() -> [{name, peak, off}], stop()}
 *  - open(o)       the window: {host, get() -> Promise of Blob, video, ms, heard, onGo, onStop, onClose} -> {close(), go()}
 * Tests: node tool_apps_src/rec-check-tests.js, desktop-shell/test/rec-check.js. Notes: claude-notes/rec-sections.md. */
(function (root) {
	"use strict";
	/* ---------- the pure part: where a file that has only its start and its end can go on ---------- */
	function u32(b, i) { return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0; }
	function name4(b, i) { return String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]); }
	function isMp4(b) { return b.length > 8 && name4(b, 0) === "ftyp"; }
	function cluster(b, from) { for (var i = from || 0; i + 4 <= b.length; i++) if (b[i] === 0x1f && b[i + 1] === 0x43 && b[i + 2] === 0xb6 && b[i + 3] === 0x75) return i; return -1; }
	/* length of the header: everything before the first piece of picture and sound; -1 = not all here yet */
	function headLen(b) {
		if (!isMp4(b)) return cluster(b);
		for (var i = 0; i + 8 <= b.length;) { if (name4(b, i) === "moof") return i; var n = u32(b, i); if (n < 8) return -1; i += n; }
		return -1;
	}
	/* where the first whole piece starts in a stretch from the middle of the file; -1 = none. MP4 stretches start at a box (the recorder writes whole ones) */
	function cutAt(b, mp4) {
		if (!mp4) return cluster(b);
		for (var i = 0; i + 8 <= b.length;) { var t = name4(b, i), n = u32(b, i); if (t === "moof") return i; if (n < 8 || !/^[a-z0-9 ]{4}$/i.test(t)) return -1; i += n; }
		return -1;
	}
	function bytes(b) { return b.arrayBuffer().then(function (a) { return new Uint8Array(a); }); }
	function ring(ms) {
		var head = [], tail = [], cut = false;
		return {
			push: function (b, t) {
				if (head.length < 3) head.push(b);
				tail.push({ b: b, t: t }); while (tail.length > 2 && tail[1].t < t - ms) { tail.shift(); cut = true; }
			},
			blob: function () {
				var type = head[0] ? head[0].type : "", all = tail.map(function (x) { return x.b; });
				if (!cut) return Promise.resolve(new Blob(all, { type: type }));
				return Promise.all([bytes(new Blob(head)), bytes(new Blob(all))]).then(function (x) {
					var h = headLen(x[0]), c = cutAt(x[1], isMp4(x[0])); if (h < 0 || c < 0) throw new Error("the end of the file can't be shown yet");
					return new Blob([x[0].subarray(0, h), x[1].subarray(c)], { type: type });
				});
			}
		};
	}
	/* how loud something was at its loudest (0..1) -> "ok" | "low" | "none" */
	function verdict(peak) { return peak > 0.02 ? "ok" : peak > 0.002 ? "low" : "none"; }
	function clock(s) { s = Math.max(0, Math.floor(s + 0.05)); return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
	/* the lines about the sound: heard = [{name, peak, off}], off = why it is not in the recording */
	function lines(heard) {
		return (heard || []).map(function (h) {
			if (h.off) return { k: "info", t: h.name + ": " + h.off };
			var v = verdict(h.peak), sys = /computer|page|shared/i.test(h.name);
			return { k: v === "none" && sys ? "info" : v, t: h.name + ": " + (v === "ok" ? "sound is coming in" : v === "low" ? "only very quiet sound so far" : sys ? "silent so far. That is normal when nothing was playing" : "nothing heard so far. Go on, say a few words and check again") };
		});
	}

	/* ---------- in the browser ---------- */
	function watch(list) {
		var ac = null, L = [];
		function add(x) {
			var y = { name: x.name, off: x.off || "", peak: 0, an: null };
			if (x.stream && !y.off) try { var AC = root.AudioContext || root.webkitAudioContext; ac = ac || new AC(); y.an = ac.createAnalyser(); y.an.fftSize = 32768; y.src = ac.createMediaStreamSource(x.stream); y.src.connect(y.an); } catch (e) { y.an = null; }
			if (x.node && !y.off) { y.an = x.node.context.createAnalyser(); y.an.fftSize = 32768; x.node.connect(y.an); y.node = x.node; }
			L.push(y);
		}
		(list || []).forEach(add);
		if (ac && ac.state === "suspended") ac.resume().catch(function () { /* the next press */ });
		function look() { L.forEach(function (y) { if (!y.an) return; if (!y.buf) y.buf = new Float32Array(y.an.fftSize); y.an.getFloatTimeDomainData(y.buf); for (var i = 0; i < y.buf.length; i++) { var v = Math.abs(y.buf[i]); if (v > y.peak) y.peak = v; } }); }
		var iv = setInterval(look, 400);   // the buffer holds 0.7 s, so nothing falls between two looks (a hidden tab looks once a second)
		return { add: add, read: function () { look(); return L.map(function (y) { return { name: y.name, peak: y.peak, off: y.off }; }); }, reset: function () { L.forEach(function (y) { y.peak = 0; }); }, stop: function () { clearInterval(iv); L.forEach(function (y) { if (y.node) try { y.node.disconnect(y.an); } catch (e) { /* gone */ } }); if (ac) ac.close(); } };
	}
	var CSS = ".rck.rck.rck{position:fixed;inset:0;z-index:2147483000;background:rgba(8,10,14,.72);display:flex;align-items:center;justify-content:center;padding:10px;box-sizing:border-box}" +
		".rck.rck.rck .rck-w{background:#1b1e25;color:#f1f3f6;border-radius:14px;padding:14px 16px;box-sizing:border-box;width:min(900px,100%);max-height:100%;overflow:auto;display:flex;flex-direction:column;gap:10px;font:15px/1.4 system-ui,sans-serif;text-align:left;box-shadow:0 12px 50px rgba(0,0,0,.6)}" +
		".rck.rck.rck :is(div,span,b,p,li,ul){color:inherit;margin:0;padding:0;background:none}.rck.rck.rck .rck-h{display:flex;align-items:center;gap:10px}.rck.rck.rck .rck-h b{font-size:18px;flex:1}" +
		".rck.rck.rck :is(video,audio){width:100%;display:block;margin:0}.rck.rck.rck video{background:#000;border-radius:8px;min-height:120px;max-height:min(54vh,520px);object-fit:contain}" +
		".rck.rck.rck .rck-m{height:10px;border-radius:5px;background:#343945;overflow:hidden}.rck.rck.rck .rck-m i{display:block;height:100%;width:0;background:#35c25e}" +
		".rck.rck.rck ul{list-style:none;display:grid;gap:4px}.rck.rck.rck li{display:flex;gap:8px}.rck.rck.rck li::before{content:'✓';color:#4ade80;font-weight:700;flex:0 0 1em}.rck.rck.rck li.none::before,.rck.rck.rck li.low::before{content:'!';color:#fbbf24;text-align:center}.rck.rck.rck li.info::before{content:'i';color:#9db4ff;text-align:center}.rck.rck.rck li.bad{color:#ffb4b4}.rck.rck.rck li.bad::before{content:'✕';color:#ff7b7b}" +
		".rck.rck.rck .rck-b{display:flex;flex-wrap:wrap;gap:8px}.rck.rck.rck button{font:inherit;font-weight:600;min-height:42px;padding:6px 14px;border-radius:9px;border:1px solid #59606f;background:#2b303b;color:#fff;cursor:pointer}.rck.rck.rck button:hover{border-color:#fff}.rck.rck.rck button.go{background:#c62828;border-color:#c62828}.rck.rck.rck .rck-h button{min-height:36px;min-width:36px;padding:0}.rck.rck.rck .sp{flex:1}" +
		"@media (max-height:480px){.rck.rck.rck .rck-w{display:grid;grid-template-columns:1.1fr 1fr;width:100%;gap:8px 14px;padding:10px 12px}.rck.rck.rck .rck-h{grid-column:1/-1}.rck.rck.rck .rck-v{grid-row:2/5}.rck.rck.rck video{max-height:calc(100vh - 90px);min-height:0}.rck.rck.rck .rck-w{font-size:13px;line-height:1.3}.rck.rck.rck ul{gap:2px}.rck.rck.rck .rck-b{gap:6px}.rck.rck.rck .rck-b button{min-height:36px;padding:4px 10px}.rck.rck.rck .sp{display:none}}";
	var cur = null;
	function open(o) {
		if (cur) cur.close(); var doc = root.document, over = false, url = "", ac = null, raf = 0, best = 0, end = 0;
		if (!doc.getElementById("rck-css")) { var st = doc.createElement("style"); st.id = "rck-css"; st.textContent = CSS; doc.head.appendChild(st); }
		var box = doc.createElement("div"); box.className = "rck"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "Check the recording");
		box.innerHTML = '<div class="rck-w"><div class="rck-h"><b>Check the recording (paused)</b><button type="button" data-r="close" title="Close, the recording stays paused (Esc)" aria-label="Close, stay paused">✕</button></div>' +
			'<div class="rck-v">' + (o.video ? "<video playsinline controls></video>" : "<audio controls></audio>") + '</div><div><span class="rck-l">Sound in the file</span><div class="rck-m"><i></i></div></div><ul></ul>' +
			'<div class="rck-b"><button type="button" class="go" data-r="go">● Go on recording</button><button type="button" data-r="last">↺ Last 10 seconds</button><button type="button" data-r="first">From the start</button><span class="sp"></span><button type="button" data-r="stop">■ Stop and keep it</button></div></div>';
		var v = box.querySelector("video,audio"), ul = box.querySelector("ul"), bar = box.querySelector(".rck-m i"), $ = function (r) { return box.querySelector('[data-r="' + r + '"]'); };
		function li(k, t) { var e = doc.createElement("li"); e.className = k; e.textContent = t; ul.appendChild(e); return e; }
		function fail(t) { v.hidden = true; $("last").disabled = $("first").disabled = true; ul.insertBefore(li("bad", t), ul.firstChild); }
		function seek(t) { return new Promise(function (r) { var tm = setTimeout(done, 2500); function done() { clearTimeout(tm); v.removeEventListener("seeked", done); r(); } v.addEventListener("seeked", done); v.currentTime = t; }); }
		function play(from) { return seek(from).then(function () { if (over) return; hear(); return v.play().catch(function () { /* the play button is there */ }); }); }
		/* the bar shows the sound of the file itself while it plays; a copy of the sound, so what you hear can't be lost by it */
		function hear() {
			if (ac || !v.captureStream) return;
			try {
				var s = v.captureStream(), at = s.getAudioTracks()[0]; if (!at) return; var AC = root.AudioContext || root.webkitAudioContext; ac = new AC(); if (ac.state === "suspended") ac.resume().catch(function () { /* stays empty */ });
				var an = ac.createAnalyser(), d = new Float32Array(2048); an.fftSize = 2048; ac.createMediaStreamSource(new root.MediaStream([at])).connect(an);
				(function f() { if (over) return; an.getFloatTimeDomainData(d); var m = 0; for (var i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i])); if (m > best) best = m; bar.style.width = (m > 0 ? Math.max(0, Math.min(100, (20 * Math.log10(m) + 60) / 60 * 100)) : 0) + "%"; raf = root.requestAnimationFrame(f); })();
			} catch (e) { ac = null; }
		}
		function black() { try { var c = doc.createElement("canvas"); c.width = 48; c.height = 27; var g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(v, 0, 0, 48, 27); var d = g.getImageData(0, 0, 48, 27).data; for (var i = 0; i < d.length; i++) if (i % 4 < 3 && d[i] > 14) return false; return true; } catch (e) { return false; } }
		function close(how) {
			if (over) return; over = true; cur = null; root.removeEventListener("keydown", esc, true); root.cancelAnimationFrame(raf); v.pause(); v.removeAttribute("src"); v.load(); if (url) URL.revokeObjectURL(url); if (ac) ac.close(); box.remove();
			if (o.onClose) o.onClose();
			/* the screen must show the page without this window again before a picture is recorded */
			if (how === "go") setTimeout(o.onGo, 350); else if (how === "stop") o.onStop();
		}
		function esc(e) { if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close(); } }
		root.addEventListener("keydown", esc, true);
		box.addEventListener("keydown", function (e) { if (!/^F\d/.test(e.key)) e.stopPropagation(); });
		box.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; e.stopPropagation(); var r = b.dataset.r; if (r === "last") play(Math.max(start, end - 10)); else if (r === "first") play(start); else close(r); });
		o.host.appendChild(box); $("go").focus({ preventScroll: true });
		lines(o.heard).forEach(function (x) { li(x.k, x.t); });
		var start = 0;
		o.get().then(function (b) {
			if (over) return; if (!b || !b.size) throw new Error("early");
			url = URL.createObjectURL(b); return new Promise(function (r, j) { v.onloadedmetadata = r; v.onerror = function () { j(new Error("early")); }; v.src = url; });
		}).then(function () {
			if (over || !url) return; return seek(1e7).then(function () {   // a file without a length: jump to its end to learn it
				if (over) return; end = v.currentTime; if (!isFinite(end) || end > 9e6) end = 0; if (v.seekable.length) start = v.seekable.start(0); if (v.buffered.length && v.buffered.start(0) > start + 1 && o.part) start = v.buffered.start(0);
				var to = Math.min(end, o.ms / 1000), miss = o.ms / 1000 - end;
				if (o.video) { if (!v.videoWidth) li("bad", "Picture: there is none in the file"); else if (black()) li("none", "Picture: " + v.videoWidth + " × " + v.videoHeight + ", but it is all black"); else ul.insertBefore(li("ok", "Picture: " + v.videoWidth + " × " + v.videoHeight), ul.firstChild); }
				li("info", "Recorded so far: " + clock(o.ms / 1000) + (o.part ? ". This shows the end of it, up to " + clock(to) : ". You can play it up to " + clock(to)) + (miss > 0.7 ? ". The newest " + Math.max(1, Math.round(miss)) + " s are safe and follow when you go on." : "."));
				$("first").hidden = !!o.part || end <= 10; return play(Math.max(start, end - 10));
			});
		}).catch(function (e) { if (!over) fail(e && e.message === "early" ? "There is nothing to play yet: record for about 5 seconds, then check again." : "This can't be played yet: " + (e && e.message || e)); });
		return (cur = { close: function () { close(); }, go: function () { close("go"); }, el: box, media: v, end: function () { return end; }, best: function () { return best; } });
	}
	var api = { ring: ring, watch: watch, open: open, lines: lines, verdict: verdict, headLen: headLen, cutAt: cutAt };
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MESRecCheck = api;
})(typeof window !== "undefined" ? window : globalThis);
