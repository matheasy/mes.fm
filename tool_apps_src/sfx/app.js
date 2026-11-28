/* MES Sound Effect Maker: page UI on top of MESSfx (lib.js). */
(function () {
	"use strict";
	var X = window.MESSfx, $ = function (id) { return document.getElementById(id); };
	if (!X || !$("sx")) return;
	var KEY = "mes-sfx:v1", MINE = "mes-sfx:mine";
	var NAMES = {}; X.PRESET_LIST.forEach(function (p) { NAMES[p[0]] = p[1]; });
	var UNITS = { attack: "time", sustain: "time", decay: "time", freq: "hz", freqLimit: "hz" };
	var S = { p: X.defaults(), name: "New sound", seed: 1, auto: true, bits: 16, rate: 44100 };
	var hist = [], buf = null, ctx = null, src = null, playStart = 0, raf = 0, sliders = {};

	function load() { try { var o = JSON.parse(localStorage.getItem(KEY) || "{}"); if (o.p) S.p = X.clean(o.p); ["name", "seed", "auto", "bits", "rate"].forEach(function (k) { if (o[k] != null) S[k] = o[k]; }); } catch (e) { /* ignore */ } }
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } }
	function mine() { try { var a = JSON.parse(localStorage.getItem(MINE) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
	function setMine(a) { try { localStorage.setItem(MINE, JSON.stringify(a)); } catch (e) { toast("Could not save: browser storage is full or off."); } }
	function toast(t) { var el = document.querySelector(".tu-toast") || document.body.appendChild(Object.assign(document.createElement("div"), { className: "tu-toast" })); el.textContent = t; el.classList.add("tu-toast--show"); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove("tu-toast--show"); }, 2200); }

	/* ---------- sliders ---------- */
	function fmt(k, v) {
		if (UNITS[k] === "time") { var sec = v * v * 100000 / X.RATE; return (sec < 0.1 ? sec.toFixed(3) : sec.toFixed(2)) + " s"; }
		if (UNITS[k] === "hz") { var period = 100 / (v * v + 0.001); return Math.round(X.RATE * 8 / Math.max(8, period)) + " Hz"; }
		return (v > 0 && X.PARAMS[X.KEYS.indexOf(k)][3] ? "+" : "") + v.toFixed(2);
	}
	function buildSliders() {
		var groups = {}, order = [], host = $("sx-groups");
		X.PARAMS.forEach(function (d) { if (d[0] === "wave") return; if (!groups[d[2]]) { groups[d[2]] = []; order.push(d[2]); } groups[d[2]].push(d); });
		host.innerHTML = "";
		order.forEach(function (g) {
			var card = document.createElement("div"); card.className = "tu-card sx-g";
			card.innerHTML = "<h3 class='sx-gh'>" + g + "</h3>" + (g === "Envelope" ? "<canvas class='sx-env' id='sx-env' aria-hidden='true'></canvas>" : "");
			groups[g].forEach(function (d) {
				var k = d[0], row = document.createElement("div"); row.className = "sx-row";
				var id = "sx-r-" + k;
				row.innerHTML = "<label for='" + id + "'>" + d[1] + "</label><input type='range' id='" + id + "' min='" + (d[3] ? -1 : 0) + "' max='1' step='0.005'><output id='sx-o-" + k + "'></output>";
				var r = row.querySelector("input");
				r.addEventListener("pointerdown", pushHist);
				r.addEventListener("keydown", function (e) { if (/Arrow|Page|Home|End/.test(e.key)) pushHist(); });
				r.addEventListener("input", function () { S.p[k] = Number(r.value); paintOut(k); refresh(false); });
				r.addEventListener("change", function () { refresh(true); });
				r.addEventListener("dblclick", function () { pushHist(); S.p[k] = d[4]; paintAll(); refresh(true); });
				sliders[k] = r;
				card.appendChild(row);
			});
			host.appendChild(card);
		});
	}
	function paintOut(k) { var o = $("sx-o-" + k); if (o) o.textContent = fmt(k, S.p[k]); }
	function paintAll() {
		X.KEYS.forEach(function (k) { if (sliders[k]) { sliders[k].value = S.p[k]; paintOut(k); } });
		[].forEach.call($("sx-wave").children, function (b) { b.setAttribute("aria-pressed", String(Number(b.dataset.v) === S.p.wave)); });
		[].forEach.call($("sx-bits").children, function (b) { b.setAttribute("aria-pressed", String(Number(b.dataset.v) === S.bits)); });
		[].forEach.call($("sx-rate").children, function (b) { b.setAttribute("aria-pressed", String(Number(b.dataset.v) === S.rate)); });
		var duty = S.p.wave === 0; ["duty", "dutySweep"].forEach(function (k) { if (sliders[k]) sliders[k].closest(".sx-row").classList.toggle("is-off", !duty); });
		$("sx-auto").checked = !!S.auto;
		$("sx-name").textContent = S.name;
	}
	function pushHist() { hist.push(JSON.stringify(S.p)); if (hist.length > 60) hist.shift(); $("sx-undo").disabled = false; }
	function undo() { if (!hist.length) return; S.p = X.clean(JSON.parse(hist.pop())); $("sx-undo").disabled = !hist.length; paintAll(); refresh(true); }

	/* ---------- synth + picture ---------- */
	var dirtyT = 0;
	function refresh(play) {
		cancelAnimationFrame(dirtyT);
		dirtyT = requestAnimationFrame(function () {
			buf = X.synth(S.p, { seed: S.seed });
			drawWave(); drawEnv();
			var st = X.stats(buf.samples);
			$("sx-meta").textContent = st.seconds.toFixed(2) + " s · " + X.WAVES[S.p.wave] + " · peak " + Math.round(st.peak * 100) + "%";
			save();
			if (play && S.auto) playIt();
		});
	}
	function css(n, fb) { var v = getComputedStyle($("sx")).getPropertyValue(n).trim(); return v || fb; }
	function fitCanvas(cv) {
		var dpr = Math.min(2, window.devicePixelRatio || 1), cw = cv.clientWidth || (cv.parentNode && cv.parentNode.clientWidth) || 600, ch = cv.clientHeight || 160;
		var w = Math.max(50, Math.round(cw * dpr)), h = Math.max(40, Math.round(ch * dpr));
		if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
		return dpr;
	}
	function drawWave(pos) {
		var cv = $("sx-cv"); if (!cv || !buf) return;
		var dpr = fitCanvas(cv), c = cv.getContext("2d"), W = cv.width, H = cv.height, s = buf.samples, n = s.length;
		c.fillStyle = css("--sx-stage", "#0f172a"); c.fillRect(0, 0, W, H);
		c.strokeStyle = css("--sx-grid", "#1f2a44"); c.lineWidth = 1;
		var secs = n / X.RATE, step = secs > 4 ? 1 : secs > 1.5 ? 0.5 : 0.1;
		c.fillStyle = css("--sx-gridt", "#7b8db0"); c.font = (11 * dpr) + "px system-ui,sans-serif";
		for (var t = step; t < secs; t += step) { var gx = t / secs * W; c.beginPath(); c.moveTo(gx, 0); c.lineTo(gx, H); c.stroke(); c.fillText(t.toFixed(step < 1 ? 1 : 0) + " s", gx + 3 * dpr, H - 5 * dpr); }
		c.beginPath(); c.moveTo(0, H / 2); c.lineTo(W, H / 2); c.stroke();
		// waveform: min / max per pixel column
		var mid = H / 2, amp = H * 0.46, grd = c.createLinearGradient(0, 0, 0, H);
		grd.addColorStop(0, css("--sx-w1", "#22d3ee")); grd.addColorStop(0.5, css("--sx-w2", "#a78bfa")); grd.addColorStop(1, css("--sx-w1", "#22d3ee"));
		c.fillStyle = grd;
		for (var x = 0; x < W; x++) {
			var a = Math.floor(x / W * n), b = Math.max(a + 1, Math.floor((x + 1) / W * n)), lo = 0, hi = 0;
			for (var i = a; i < b && i < n; i++) { var v = s[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
			var y0 = mid - hi * amp, y1 = mid - lo * amp;
			c.fillRect(x, y0, 1, Math.max(1, y1 - y0));
		}
		// pitch line (log scale 40 Hz .. 20 kHz)
		var p = buf.pitch;
		if (p.length > 1) {
			c.strokeStyle = css("--sx-pitch", "#fbbf24"); c.lineWidth = 2 * dpr; c.beginPath();
			var lo2 = Math.log(40), hi2 = Math.log(20000);
			for (var j = 0; j < p.length; j++) {
				var px = (j * 256) / n * W, f = Math.max(40, Math.min(20000, p[j] || 40)), py = H - (Math.log(f) - lo2) / (hi2 - lo2) * H;
				if (j === 0) c.moveTo(px, py); else c.lineTo(px, py);
			}
			c.stroke();
		}
		if (pos != null) { c.fillStyle = css("--sx-head", "#f43f5e"); c.fillRect(pos * W - dpr, 0, 2 * dpr, H); }
	}
	function drawEnv() {
		var cv = $("sx-env"); if (!cv) return;
		var dpr = fitCanvas(cv), c = cv.getContext("2d"), W = cv.width, H = cv.height, p = S.p;
		var a = p.attack * p.attack, su = p.sustain * p.sustain, d = p.decay * p.decay, tot = Math.max(0.0001, a + su + d), top = H * 0.18, base = H - 3 * dpr;
		var peak = 1 + 2 * p.punch, sc = (base - top) / 3;
		c.clearRect(0, 0, W, H);
		c.beginPath(); c.moveTo(0, base);
		c.lineTo(a / tot * W, base - sc); // attack to full
		c.lineTo(a / tot * W, base - sc * peak); // punch burst
		c.lineTo((a + su) / tot * W, base - sc);
		c.lineTo(W, base);
		c.closePath();
		c.fillStyle = css("--sx-envf", "rgba(124,58,237,0.18)"); c.fill();
		c.strokeStyle = css("--accent", "#7c3aed"); c.lineWidth = 2 * dpr; c.stroke();
	}

	/* ---------- playback ---------- */
	function audio() {
		if (!ctx) { var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ctx = new AC(); }
		if (ctx.state === "suspended") ctx.resume();
		return ctx;
	}
	function playIt() {
		var a = audio(); if (!a || !buf || !buf.samples.length) return;
		if (src) { try { src.stop(); } catch (e) { /* ignore */ } }
		var ab = a.createBuffer(1, buf.samples.length, X.RATE); ab.getChannelData(0).set(buf.samples);
		src = a.createBufferSource(); src.buffer = ab; src.connect(a.destination); src.start();
		playStart = a.currentTime;
		var dur = buf.samples.length / X.RATE, btn = $("sx-play"); btn.classList.add("is-on");
		src.onended = function () { btn.classList.remove("is-on"); };
		cancelAnimationFrame(raf);
		(function tick() { var f = (a.currentTime - playStart) / dur; if (f >= 1) { drawWave(); return; } drawWave(f); raf = requestAnimationFrame(tick); })();
	}

	/* ---------- presets ---------- */
	function preset(k) {
		pushHist();
		S.seed = (Math.random() * 1e9) | 0;
		if (k === "mutate") { S.p = X.mutate(S.p, S.seed); if (!/mutated/.test(S.name)) S.name = S.name + " (mutated)"; }
		else { S.p = X.PRESETS[k](S.seed); S.name = NAMES[k]; }
		paintAll(); refresh(true);
		if (!S.auto) playIt();
	}

	/* ---------- export ---------- */
	function fileName() { return (S.name || "sound").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").toLowerCase() + ".wav"; }
	function wavBlob() { return new Blob([X.wav(buf.samples, S.bits, S.rate)], { type: "audio/wav" }); }
	function download() { var a = document.createElement("a"); a.href = URL.createObjectURL(wavBlob()); a.download = fileName(); document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
	function toAudio() {
		if (!window.MESImg || !MESImg.handoffSend) { toast("Could not open the Audio Editor."); return; }
		MESImg.handoffSend("/audio", [{ blob: wavBlob(), name: fileName(), type: "audio/wav" }], function (url) { location.href = url; }).catch(function () { toast("Could not hand the sound over (browser storage is off)."); });
	}
	function shareUrl() { return location.origin + location.pathname + "?s=" + X.encode(S.p) + (S.name ? "&n=" + encodeURIComponent(S.name.slice(0, 40)) : ""); }
	function copy(t, msg) {
		var done = function () { toast(msg); };
		if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { fallback(); });
		else fallback();
		function fallback() { var ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); done(); } catch (e) { prompt("Copy this link:", t); } ta.remove(); }
	}

	/* ---------- my sounds ---------- */
	function paintMine() {
		var list = mine(), ul = $("sx-mine");
		$("sx-mcount").textContent = list.length ? "(" + list.length + ")" : "none yet";
		ul.innerHTML = "";
		list.forEach(function (it, i) {
			var li = document.createElement("li"); li.className = "sx-mi";
			li.innerHTML = "<button type='button' class='sx-mplay' aria-label='Play'>▶</button><button type='button' class='sx-mname'></button><button type='button' class='sx-mdel' aria-label='Delete'>✕</button>";
			li.querySelector(".sx-mname").textContent = it.n;
			li.querySelector(".sx-mname").title = "Open this sound";
			li.querySelector(".sx-mplay").onclick = function () { var p = X.decode(it.c); if (!p) return; var keep = buf; buf = X.synth(p, { seed: it.s || 1 }); playIt(); buf = keep; };
			li.querySelector(".sx-mname").onclick = function () { var p = X.decode(it.c); if (!p) return; pushHist(); S.p = p; S.seed = it.s || 1; S.name = it.n; paintAll(); refresh(true); };
			li.querySelector(".sx-mdel").onclick = function () { var a = mine(); var gone = a.splice(i, 1)[0]; setMine(a); paintMine(); toast("Deleted " + gone.n); };
			ul.appendChild(li);
		});
	}
	function saveMine() {
		var n = ($("sx-sname").value || S.name || "Sound").trim().slice(0, 40), a = mine();
		a.unshift({ n: n, c: X.encode(S.p), s: S.seed, t: Date.now() });
		if (a.length > 200) a.length = 200;
		setMine(a); $("sx-sname").value = ""; S.name = n; paintAll(); paintMine(); toast("Saved " + n);
	}

	/* ---------- wiring ---------- */
	function seg(id, fn) { $(id).addEventListener("click", function (e) { var b = e.target.closest("button[data-v]"); if (b) fn(Number(b.dataset.v)); }); }
	function init() {
		load();
		var q = new URLSearchParams(location.search), code = q.get("s");
		if (code) { var p = X.decode(code); if (p) { S.p = p; S.seed = 1; S.name = (q.get("n") || "Shared sound").slice(0, 40); } else toast("That share link is not valid."); try { history.replaceState(null, "", location.pathname + location.hash); } catch (e) { /* ignore */ } }
		else if (!localStorage.getItem(KEY)) { S.seed = 12345; S.p = X.PRESETS.pickup(S.seed); S.name = NAMES.pickup; }
		buildSliders(); paintAll(); paintMine(); refresh(false);
		$("sx-pre").addEventListener("click", function (e) { var b = e.target.closest("button[data-p]"); if (b) preset(b.dataset.p); });
		$("sx-play").onclick = playIt;
		$("sx-cv").addEventListener("click", playIt);
		$("sx-auto").onchange = function () { S.auto = this.checked; save(); };
		seg("sx-wave", function (v) { pushHist(); S.p.wave = v; paintAll(); refresh(true); });
		seg("sx-bits", function (v) { S.bits = v; paintAll(); save(); });
		seg("sx-rate", function (v) { S.rate = v; paintAll(); save(); });
		$("sx-undo").onclick = undo;
		$("sx-reset").onclick = function () { pushHist(); S.p = X.defaults(); S.name = "New sound"; paintAll(); refresh(true); };
		$("sx-dl").onclick = download;
		$("sx-audio").onclick = toAudio;
		$("sx-link").onclick = function () { copy(shareUrl(), "Share link copied"); };
		$("sx-savebtn").onclick = saveMine;
		$("sx-sname").addEventListener("keydown", function (e) { if (e.key === "Enter") saveMine(); });
		document.addEventListener("keydown", function (e) {
			var t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName) && !(t.tagName === "INPUT" && t.type === "range"));
			if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
			if (e.key === " " || e.code === "Space") { e.preventDefault(); playIt(); }
			else if (e.key === "z" || e.key === "Z") undo();
		});
		window.addEventListener("resize", function () { drawWave(); drawEnv(); });
		window.addEventListener("load", function () { drawWave(); drawEnv(); });
		if (window.ResizeObserver) new ResizeObserver(function () { drawWave(); drawEnv(); }).observe($("sx-cv"));
		if (window.MESPanel) MESPanel.add($("sx-view"), { bar: $("sx-vbtns"), onChange: function () { setTimeout(function () { drawWave(); }, 40); } });
		else window.addEventListener("load", function () { if (window.MESPanel) MESPanel.add($("sx-view"), { bar: $("sx-vbtns"), onChange: function () { setTimeout(function () { drawWave(); }, 40); } }); });
		window.MESSfxDebug = { state: S, buf: function () { return buf; }, preset: preset, play: playIt, refresh: refresh };
	}
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
