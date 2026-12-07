/* MES mini player (window.MESPlayer): a control bar for a <video> (recordings on /record and /notes ...).
 *   MESPlayer.add(video, {host, wide})   host = the element that should widen for "Full width" (default the video's parent);
 *                                         wide(on) = optional callback when Full width changes.
 * Speed − 1.00× + (0.05 steps, hold to repeat, click the number = 1×, presets menu), pitch kept; Full width; Fill window (the browser window,
 * Esc closes); Full screen. Keys while the player is hovered or focused: Space / K play, J / L back / ahead 10 s, ← → 5 s, [ ] or < > speed,
 * W full width, F fill window, Shift+F full screen. Speed is remembered for the site (localStorage "mes-player:rate"). */
(function () {
	"use strict";
	if (window.MESPlayer) return;
	var KEY = "mes-player:rate", MIN = 0.25, MAX = 4, PRE = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
	function css() {
		if (document.getElementById("mes-mp-css")) return;
		var s = document.createElement("style"); s.id = "mes-mp-css";
		s.textContent = ".mes-mp{position:relative;display:flex;flex-direction:column;gap:0;min-width:0;background:#000;border-radius:0.45em;overflow:hidden}" +
			".mes-mp video{display:block;width:100% !important;max-height:none !important;height:auto;background:#000;border-radius:0 !important;flex:1 1 auto;min-height:0;object-fit:contain}" +
			".mes-mp-bar{display:flex;flex-wrap:wrap;align-items:center;gap:0.25em;padding:0.3em 0.4em;background:#16181d;color:#e8eaee;font:13px/1.2 system-ui,sans-serif}" +
			"div.mes-mp .mes-mp-bar button,div.mes-mp .mes-mp-bar select{font:inherit !important;color:#fff !important;background:#2c313a !important;border:1px solid #3d4350 !important;border-radius:0.35em !important;padding:0.3em 0.55em !important;cursor:pointer;min-height:2em;box-shadow:none !important;text-shadow:none !important;width:auto !important;margin:0 !important}" +
			"div.mes-mp .mes-mp-bar button:hover,div.mes-mp .mes-mp-bar button:focus-visible{background:#3a4150 !important}div.mes-mp .mes-mp-bar .mes-mp-on{background:#2563eb !important;border-color:#2563eb !important}" +
			".mes-mp-rate{min-width:4.2em;font-variant-numeric:tabular-nums;font-weight:700}.mes-mp-sp{flex:1}" +
			".mes-mp--wide{width:100% !important;max-width:none !important;grid-column:1/-1}" +
			".mes-mp-hostwide{grid-template-columns:minmax(0,1fr) !important;width:auto}" +
			".mes-mp--fill{position:fixed !important;inset:0 !important;z-index:2147483000 !important;border-radius:0 !important;width:auto !important}" +
			".mes-mp--fill video,.mes-mp:fullscreen video{height:calc(100% - 2.8em) !important;max-height:none !important}" +
			".mes-mp:fullscreen{border-radius:0}";
		document.head.appendChild(s);
	}
	function clamp(v) { return Math.max(MIN, Math.min(MAX, Math.round(v * 100) / 100)); }
	function savedRate() { try { var r = +localStorage.getItem(KEY); return r >= MIN && r <= MAX ? r : 1; } catch (e) { return 1; } }
	function add(video, opt) {
		if (!video || video.__mesmp) return video && video.__mesmp;
		opt = opt || {}; css();
		var host = opt.host || video.parentNode, box = document.createElement("div"); box.className = "mes-mp"; box.tabIndex = -1;
		video.parentNode.insertBefore(box, video); box.appendChild(video);
		var bar = document.createElement("div"); bar.className = "mes-mp-bar";
		bar.innerHTML = '<button type="button" data-p="slow" title="Slower ( [ )">−</button><button type="button" class="mes-mp-rate" data-p="one" title="Speed: click for normal speed">1.00×</button><button type="button" data-p="fast" title="Faster ( ] )">+</button>' +
			'<select data-p="pre" title="Speed" aria-label="Speed presets"><option value="">Speed…</option>' + PRE.map(function (r) { return '<option value="' + r + '">' + r + "×</option>"; }).join("") + "</select>" +
			'<button type="button" data-p="back" title="Back 10 s (J)">−10s</button><button type="button" data-p="fwd" title="Ahead 10 s (L)">+10s</button><span class="mes-mp-sp"></span>' +
			'<button type="button" data-p="wide" title="Full width (W)">⇔ Full width</button><button type="button" data-p="fill" title="Fill the browser window (F)">⤢ Fill window</button><button type="button" data-p="fs" title="Full screen (Shift+F)">⛶ Full screen</button>';
		box.appendChild(bar);
		var rateBtn = bar.querySelector(".mes-mp-rate"), pre = bar.querySelector("select");
		function setRate(r, keep) {
			r = clamp(r); video.playbackRate = r; video.defaultPlaybackRate = r; try { video.preservesPitch = true; } catch (e) { /* ignore */ }
			rateBtn.textContent = r.toFixed(2) + "×"; pre.value = PRE.indexOf(r) >= 0 ? String(r) : "";
			if (!keep) try { localStorage.setItem(KEY, String(r)); } catch (e) { /* ignore */ }
		}
		setRate(savedRate(), true);
		video.addEventListener("loadedmetadata", function () { if (video.playbackRate !== +rateBtn.textContent.replace("×", "")) setRate(+rateBtn.textContent.replace("×", ""), true); });
		video.addEventListener("ratechange", function () { var r = clamp(video.playbackRate); if (rateBtn.textContent !== r.toFixed(2) + "×") { rateBtn.textContent = r.toFixed(2) + "×"; pre.value = PRE.indexOf(r) >= 0 ? String(r) : ""; } });
		var hold = 0, rep = 0;
		function step(d) { setRate(video.playbackRate + d); }
		function holdOn(d) { step(d); hold = setTimeout(function () { rep = setInterval(function () { step(d); }, 90); }, 380); }
		function holdOff() { clearTimeout(hold); clearInterval(rep); }
		bar.addEventListener("pointerdown", function (e) { var b = e.target.closest("[data-p]"); if (!b) return; if (b.dataset.p === "slow") { e.preventDefault(); holdOn(-0.05); } else if (b.dataset.p === "fast") { e.preventDefault(); holdOn(0.05); } });
		["pointerup", "pointerleave", "pointercancel"].forEach(function (t) { bar.addEventListener(t, holdOff); });
		bar.addEventListener("keydown", function (e) { var b = e.target.closest("[data-p]"); if (b && (e.key === "Enter" || e.key === " ") && (b.dataset.p === "slow" || b.dataset.p === "fast")) { e.preventDefault(); step(b.dataset.p === "slow" ? -0.05 : 0.05); } });
		pre.addEventListener("change", function () { if (pre.value) setRate(+pre.value); });
		function wide(on) {
			on = on == null ? !box.classList.contains("mes-mp--wide") : on;
			box.classList.toggle("mes-mp--wide", on); if (host) host.classList.toggle("mes-mp-hostwide", on);
			bar.querySelector('[data-p="wide"]').classList.toggle("mes-mp-on", on);
			if (opt.wide) opt.wide(on);
		}
		var ph = null;
		function fill(on) {
			on = on == null ? !box.classList.contains("mes-mp--fill") : on;
			if (on === box.classList.contains("mes-mp--fill")) return;
			if (on) { ph = document.createComment("mes-mp"); box.parentNode.insertBefore(ph, box); document.body.appendChild(box); box.focus({ preventScroll: true }); }
			box.classList.toggle("mes-mp--fill", on);
			if (!on && ph) { ph.parentNode.insertBefore(box, ph); ph.remove(); ph = null; }
			bar.querySelector('[data-p="fill"]').classList.toggle("mes-mp-on", on);
			bar.querySelector('[data-p="fill"]').textContent = on ? "✕ Close" : "⤢ Fill window";
		}
		function fs() {
			if (document.fullscreenElement) { document.exitFullscreen(); return; }
			(box.requestFullscreen || box.webkitRequestFullscreen || function () { }).call(box);
		}
		bar.addEventListener("click", function (e) {
			var b = e.target.closest("[data-p]"); if (!b) return;
			var p = b.dataset.p;
			if (p === "one") setRate(1);
			else if (p === "back") video.currentTime = Math.max(0, video.currentTime - 10);
			else if (p === "fwd") video.currentTime = Math.min(video.duration || 1e9, video.currentTime + 10);
			else if (p === "wide") wide();
			else if (p === "fill") fill();
			else if (p === "fs") fs();
		});
		var over = false;
		box.addEventListener("pointerenter", function () { over = true; }); box.addEventListener("pointerleave", function () { over = false; });
		function onKey(e) {
			if (!box.isConnected) { document.removeEventListener("keydown", onKey); return; }
			var t = e.target;
			if (e.key === "Escape" && box.classList.contains("mes-mp--fill")) { e.preventDefault(); e.stopPropagation(); fill(false); return; }
			if (!(over || box.contains(t) || box.classList.contains("mes-mp--fill")) || e.ctrlKey || e.metaKey || e.altKey) return;
			if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
			var k = e.key, done = true;
			if (k === " " || k === "k" || k === "K") { if (video.paused) video.play(); else video.pause(); }
			else if (k === "j" || k === "J") video.currentTime = Math.max(0, video.currentTime - 10);
			else if (k === "l" || k === "L") video.currentTime += 10;
			else if (k === "ArrowLeft") video.currentTime = Math.max(0, video.currentTime - 5);
			else if (k === "ArrowRight") video.currentTime += 5;
			else if (k === "[" || k === "<" || k === ",") step(-0.05);
			else if (k === "]" || k === ">" || k === ".") step(0.05);
			else if (k === "w" || k === "W") wide();
			else if (k === "F") fs();
			else if (k === "f") fill();
			else done = false;
			if (done) { e.preventDefault(); e.stopPropagation(); }
		}
		document.addEventListener("keydown", onKey, true);
		var api = { box: box, setRate: setRate, wide: wide, fill: fill, fullscreen: fs };
		video.__mesmp = api; return api;
	}
	window.MESPlayer = { add: add };
})();
