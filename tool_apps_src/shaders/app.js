/* mes.fm/shaders: MES Shader Gallery. The pictures and all drawing live in /main_js/shader-art.js (window.MESShaders, built from
   tool_apps_src/shaders/shader-core.js + glsl/); this file is the page: live thumbnails, big view, sliders, PNG / MP4, hand-offs, code. */
(function () {
	"use strict";
	var M = window.MESShaders, X = MESShx, $ = function (id) { return document.getElementById(id); }, KEY = "mes-shaders:v1";
	if (!M || !$("shx")) return;
	var still = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches), phone = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
	var S = { id: "silk", ar: "16:9", size: 1080, len: "loop", fps: 30, seam: true, looks: {} }, look, ph = 0, playing = !still, cancelled = false, working = false;

	function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

	/* ---------- settings ---------- */
	try {
		var sv = JSON.parse(localStorage.getItem(KEY) || "null");
		if (sv) { if (M.get(sv.id)) S.id = sv.id; if (X.RATIOS[sv.ar]) S.ar = sv.ar; if (X.SIZES.some(function (z) { return z[1] === sv.size; })) S.size = sv.size; if (sv.len) S.len = String(sv.len); if (+sv.fps) S.fps = +sv.fps; S.seam = sv.seam !== false;
			Object.keys(sv.looks || {}).forEach(function (k) { var l = M.decode(sv.looks[k]); if (l && l.id === k) S.looks[k] = l; }); }
	} catch (e) { /* no storage */ }
	(function () {
		var h = location.hash.slice(1), l = M.decode(h); if (!l) return;
		S.id = l.id; S.looks[l.id] = l; var a = /(?:^|&)ar=(\d+)-(\d+)/.exec(h); if (a && X.RATIOS[a[1] + ":" + a[2]]) S.ar = a[1] + ":" + a[2];
	})();
	var svT = 0;
	function save() {
		clearTimeout(svT); svT = setTimeout(function () {
			var o = { id: S.id, ar: S.ar, size: S.size, len: S.len, fps: S.fps, seam: S.seam, looks: {} };
			Object.keys(S.looks).forEach(function (k) { var e = M.encode(S.looks[k]); if (e !== "s=" + k) o.looks[k] = e; });
			try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* full */ }
		}, 250);
	}
	function toast(m, ms) { var t = $("shx-toast"); if (!t) { t = document.createElement("div"); t.id = "shx-toast"; t.className = "tu-toast"; t.setAttribute("role", "status"); } (document.querySelector("#shx .mes-pfill") || $("shx")).appendChild(t); t.textContent = m; requestAnimationFrame(function () { t.classList.add("tu-toast--show"); }); t.classList.add("tu-toast--show"); clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, ms || 2600); }
	
	/* ---------- the big picture ---------- */
	var big = new M.Renderer(), stage = $("shx-stage"), q = 1, dirty = true, lastBig = 0, cost = 16;
	/* what you see is an ordinary canvas: it keeps the last picture while the next shader is made ready, or when the graphics chip restarts */
	var show = el("canvas"), sx = show.getContext("2d", { alpha: false }), box = { w: 640, h: 360 }; stage.insertBefore(show, stage.firstChild);
	function msg(t) { $("shx-msg").textContent = t || ""; $("shx-msg").hidden = !t; }
	big.onrestore = function () { q = Math.min(q, .5); dirty = true; msg(""); };
	big.canvas.addEventListener("webglcontextlost", function () { msg("The graphics chip had to start again. One moment…"); });
	function fit() {
		var r = X.RATIOS[S.ar], full = $("shx-view").classList.contains("mes-pfill"), W = stage.clientWidth;
		if (full) stage.style.height = ""; else { var top = phone && innerWidth < innerHeight || innerWidth < 701 ? innerHeight * .44 : Math.min(innerHeight * .72, 720); stage.style.height = Math.round(Math.max(180, Math.min(top, W * r[1] / r[0]))) + "px"; }
		var H = stage.clientHeight, k = Math.min(W / r[0], H / r[1]);
		box = { w: Math.floor(r[0] * k), h: Math.floor(r[1] * k) }; show.style.width = box.w + "px"; show.style.height = box.h + "px"; dirty = true;
	}
	function bigSize() {
		var hv = M.get(look.id).heavy, max = phone ? [900, 720, 480][hv] : [1920, 1600, 1100][hv], d = Math.min(2, window.devicePixelRatio || 1);
		var z = M.capSize(box.w * d || 640, box.h * d || 360, max);
		return M.capSize(z.w, z.h, Math.max(160, Math.round(Math.max(z.w, z.h) * q)));
	}
	function drawBig() {
		if (!big.ok()) { msg(big.error || ""); return false; }
		if (!big.ready(look.id)) { return false; }
		var z = bigSize(), c = big.drawPhase(look, frac(ph + look.st), z.w, z.h);
		if (!c) { var f = big.failed(look.id); if (f && f !== "lost") msg("This picture cannot be drawn on this device. Please pick another one."); return false; }
		if (show.width !== z.w || show.height !== z.h) { show.width = z.w; show.height = z.h; }
		sx.drawImage(c, 0, 0); return true;
	}
	function frac(x) { x -= Math.floor(x); return x >= 1 ? 0 : x; }
	function showTime() { var L = M.loopLen(look); $("shx-time").textContent = X.fmt(ph * L) + " / " + X.fmt(L); if (document.activeElement !== $("shx-t") || playing) $("shx-t").value = Math.round(ph * 1000); }
	function play(on) { playing = on; var b = $("shx-play"); b.textContent = on ? "❚❚" : "▶"; b.title = on ? "Pause (Space)" : "Play (Space)"; b.setAttribute("aria-label", b.title); }

	/* ---------- the small live pictures ---------- */
	var thumbs = [], small = null, seen = new Set(), turn = 0, cat = "All";
	var io = window.IntersectionObserver ? new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target); }); }, { rootMargin: "60px" }) : null;
	var bigSeen = true;
	if (window.IntersectionObserver) new IntersectionObserver(function (es) { bigSeen = es[es.length - 1].isIntersecting; }).observe(stage);
	M.LIST.forEach(function (s) {
		var b = el("button", "shx-th"), c = el("canvas"); b.type = "button"; c.width = 256; c.height = 144; b.dataset.id = s.id; b.title = s.name + " (" + s.cat + ")";
		b.appendChild(c); b.appendChild(el("span", "", s.name)); b.onclick = function () { choose(s.id, true); }; $("shx-list").appendChild(b);
		var t = { id: s.id, b: b, x: c.getContext("2d"), n: 0, at: 0 }; b.__t = t; thumbs.push(t); if (io) io.observe(b); else seen.add(b);
	});
	function thumb(t, now) {
		if (!small) { small = new M.Renderer(); small.onrestore = function () { thumbs.forEach(function (x) { x.n = 0; }); }; }
		if (!small.ok() || !small.ready(t.id)) return false;
		var l = S.looks[t.id] || M.fromId(t.id), hv = M.get(t.id).heavy === 2, w = hv ? 192 : 256, h = hv ? 108 : 144, c = small.draw(l, still ? 2 : now / 1000, w, h);
		if (c) t.x.drawImage(c, 0, 0, 256, 144); t.n++; t.at = now; return true;
	}
	/* a few a frame: first the ones that have no picture yet, then the one that waited longest */
	function drawThumbs(now, room) {
		var list = thumbs.filter(function (t) { return seen.has(t.b) && !t.b.hidden && (!still || !t.n); }), t0 = performance.now(), done = 0;
		list.sort(function (a, b) { return (a.n ? 1 : 0) - (b.n ? 1 : 0) || a.at - b.at; });
		for (var i = 0; i < list.length && done < room && performance.now() - t0 < 7; i++) { if (list[i].n && now - list[i].at < 45) break; if (thumb(list[i], now)) done++; else if (++turn % 3 === 0) break; }
	}

	/* ---------- the clock ---------- */
	var last = 0, slow = 0, frames = 0;
	function tick(now) {
		requestAnimationFrame(tick);
		var dt = last ? Math.min(.1, (now - last) / 1000) : 0, gap = now - last; last = now;
		if (working || document.hidden) return;
		if (playing && bigSeen) { ph = frac(ph + dt / M.loopLen(look)); dirty = true; }
		if (dirty && bigSeen && drawBig()) { dirty = false; showTime(); if (playing && gap < 500) { cost += (gap - cost) * .08; if (++frames % 24 === 0) { var nq = X.quality(q, cost); if (Math.abs(nq - q) > .02) q = nq; } } }
		drawThumbs(now, cost > 34 ? 1 : 3);
	}

	/* ---------- choosing and changing ---------- */
	function choose(id, scroll) {
		S.id = id; look = S.looks[id] || (S.looks[id] = M.fromId(id)); ph = 0; q = Math.max(q, .7); cost = 16; msg("");
		thumbs.forEach(function (t) { t.b.setAttribute("aria-pressed", String(t.id === id)); });
		$("shx-name").textContent = M.get(id).name; build(); changed();
		if (scroll) { var r = $("shx-view").getBoundingClientRect(); if (r.top < 0 || r.top > innerHeight * .5) $("shx-view").scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" }); }
	}
	function step(d) { var l = M.LIST, i = l.findIndex(function (s) { return s.id === S.id; }); choose(l[(i + d + l.length) % l.length].id); }
	function slider(p, get, set) {
		var l = el("label"), o = el("output"), i = el("input"), n = p.step >= 1 ? 0 : 2;
		l.appendChild(el("span", "", p.name)); l.appendChild(o); i.type = "range"; i.min = p.min; i.max = p.max; i.step = p.step; i.value = get(); i.title = "Double-click: back to normal"; l.appendChild(i);
		var show = function () { var v = get(); o.textContent = p.k === "sp" ? v + "×" : p.k === "hue" ? v + "°" : (+v).toFixed(n).replace(/\.?0+$/, function (m) { return n ? "" : m; }); };
		i.oninput = function () { set(+i.value); show(); changed(); }; i.ondblclick = function () { i.value = p.def; set(p.def); show(); changed(); }; show(); return l;
	}
	function build() {
		var s = M.get(look.id), c = $("shx-cols"), p = $("shx-p"), m = $("shx-common");
		c.textContent = ""; p.textContent = ""; m.textContent = "";
		s.c.forEach(function (d, i) {
			var l = el("label"), n = el("input"); n.type = "color"; n.value = look.c[i]; l.appendChild(n); l.appendChild(el("span", "", d.name));
			n.oninput = function () { look.c[i] = n.value; if (s.tint && !look.p.uTint) { look.p.uTint = .85; build(); } changed(); }; c.appendChild(l);
		});
		s.p.forEach(function (d) { p.appendChild(slider(d, function () { return look.p[d.k]; }, function (v) { look.p[d.k] = v; })); });
		p.appendChild(slider(M.COMMON[0], function () { return look.sp; }, function (v) { look.sp = v; }));
		M.COMMON.slice(1).forEach(function (d) { m.appendChild(slider(d, function () { return look[d.k]; }, function (v) { look[d.k] = v; })); });
	}
	M.PALETTES.forEach(function (pl) {
		var b = el("button"); b.type = "button"; b.title = pl[0]; b.setAttribute("aria-label", "Colours: " + pl[0]);
		pl.slice(1).forEach(function (x) { var i = el("i"); i.style.background = x; b.appendChild(i); });
		b.onclick = function () { setLook(M.applyPalette(look, pl)); }; $("shx-pals").appendChild(b);
	});
	function setLook(l) { look = S.looks[S.id] = M.clean(l); build(); changed(); }
	function changed() { dirty = true; showTime(); plan(); codeNow(); save(); }
	$("shx-go").onclick = function () { var f = $("shx-view").classList.contains("mes-pfill") && window.MESPanel && MESPanel.close; if (f) MESPanel.close(); setTimeout(function () { $("shx-out").scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" }); }, f ? 120 : 0); };
	$("shx-reset").onclick = function () { setLook(M.fromId(S.id)); ph = 0; };
	$("shx-rand").onclick = function () {
		var l = M.applyPalette(look, M.PALETTES[Math.floor(Math.random() * M.PALETTES.length)]), s = M.get(l.id);
		s.p.forEach(function (d) { if (d.k === "uTint") l.p.uTint = Math.random() < .5 ? .85 : 0; else { var mid = d.def, r = (d.max - d.min) * .3; l.p[d.k] = mid + (Math.random() * 2 - 1) * r; } });
		if (s.tint) l.hue = Math.random() < .5 ? Math.round(Math.random() * 360 - 180) : 0;
		setLook(l);
	};
	$("shx-play").onclick = function () { play(!playing); dirty = true; };
	$("shx-t").oninput = function () { play(false); ph = Math.min(.9999, +this.value / 1000); dirty = true; };
	$("shx-prev").onclick = function () { step(-1); }; $("shx-next").onclick = function () { step(1); };
	stage.addEventListener("click", function (e) { if (e.target === show) { play(!playing); dirty = true; } });
	document.addEventListener("keydown", function (e) {
		if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|SELECT|TEXTAREA|BUTTON|SUMMARY|A|VIDEO)$/.test(e.target.tagName) || e.target.isContentEditable) return;
		var inV = e.target === stage || $("shx-view").classList.contains("mes-pfill");
		if (e.key === " " && (inV || bigSeen)) { e.preventDefault(); play(!playing); dirty = true; } else if (inV && e.key === "ArrowLeft") { e.preventDefault(); step(-1); } else if (inV && e.key === "ArrowRight") { e.preventDefault(); step(1); }
	});
	function ratio(v) { S.ar = v; Array.prototype.forEach.call($("shx-ar").children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === v)); }); fit(); sizes(); plan(); save(); }
	$("shx-ar").onclick = function (e) { var b = e.target.closest("button"); if (b) ratio(b.dataset.v); };

	/* ---------- search ---------- */
	function filter() {
		var hit = {}, n = 0; M.search($("shx-q").value, cat).forEach(function (s) { hit[s.id] = 1; n++; });
		thumbs.forEach(function (t) { t.b.hidden = !hit[t.id]; }); $("shx-none").hidden = n > 0; $("shx-count").textContent = n === M.LIST.length ? n + " moving pictures" : n + " of " + M.LIST.length;
	}
	M.CATS.forEach(function (c) { var b = el("button", "tu-chip", c); b.type = "button"; b.setAttribute("aria-pressed", String(c === cat)); b.onclick = function () { cat = c; Array.prototype.forEach.call($("shx-cats").children, function (x) { x.setAttribute("aria-pressed", String(x === b)); }); filter(); }; $("shx-cats").appendChild(b); });
	$("shx-q").oninput = filter;

	/* ---------- code + link ---------- */
	function codeNow() {
		if (!$("shx-code").open) return; var s = M.get(look.id), c = $("shx-credit"); $("shx-pre").textContent = M.source(look.id, look); c.textContent = "";
		if (s.by) {
			var a = el("a", "", "GLSL Studies"), b = el("a", "", "MIT licence"); a.href = s.src; a.target = "_blank"; a.rel = "noopener"; b.href = "/shaders/LICENSE-glsl-studies.txt";
			c.append("“" + s.name + "” is by " + s.by + ", from ", a, ", under the ", b, ". Keep his name and the licence text with the code when you pass it on.");
		} else c.textContent = "“" + s.name + "” is made by MES. Use the code freely.";
	}
	$("shx-code").addEventListener("toggle", codeNow);
	function copy(t, done) { (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast(done); }, function () { var a = el("textarea"); a.value = t; document.body.appendChild(a); a.select(); try { document.execCommand("copy"); toast(done); } catch (e) { toast("Copying did not work."); } a.remove(); }); }
	$("shx-copy").onclick = function () { copy(M.source(look.id, look), "Code copied."); };
	function link() { return "https://mes.fm/shaders#" + M.encode(look) + (S.ar === "16:9" ? "" : "&ar=" + S.ar.replace(":", "-")); }
	$("shx-share").onclick = function () { copy(link(), "Link copied. It opens this picture with your settings."); };
	window.addEventListener("hashchange", function () { var l = M.decode(location.hash.slice(1)); if (l) { S.looks[l.id] = l; choose(l.id); } });

	/* ---------- saving ---------- */
	function sizes() { var s = $("shx-size"); s.textContent = ""; X.SIZES.forEach(function (z) { var d = X.size(S.ar, z[1]), o = el("option", "", z[0] + ", " + d.w + " × " + d.h); o.value = z[1]; s.appendChild(o); }); s.value = S.size; }
	["loop", "5", "8", "10", "15", "20", "30", "60"].forEach(function (v) { var o = el("option", "", v === "loop" ? "One loop" : v + " seconds"); o.value = v; $("shx-len").appendChild(o); });
	function getPlan() { return X.clipPlan(M.loopLen(look), S.len, S.fps, S.seam); }
	function plan() {
		var p = getPlan(), d = Math.abs(p.rate - 1), t = X.fmt(p.secs) + (p.loops === 1 ? ", one loop" : Number.isInteger(p.loops) ? ", " + p.loops + " loops" : "") + ".";
		if (d > .03) t += " To loop without a jump it moves " + (p.rate > 1 ? (Math.round(p.rate * 10) / 10) + "× faster" : Math.round((1 - p.rate) * 100) + "% slower") + " than the preview.";
		$("shx-plan").textContent = t; $("shx-seam").parentNode.hidden = S.len === "loop"; $("shx-len").options[0].textContent = "One loop (" + X.fmt(M.loopLen(look)) + ")";
	}
	$("shx-size").onchange = function () { S.size = +this.value; save(); }; $("shx-len").onchange = function () { S.len = this.value; plan(); save(); };
	$("shx-fps").onchange = function () { S.fps = +this.value; plan(); save(); }; $("shx-seam").onchange = function () { S.seam = this.checked; plan(); save(); };
	function busy(on, t, p) { working = !!on; $("shx-busy").hidden = !on; if (on) { $("shx-busyt").textContent = t; $("shx-busyp").style.width = Math.round((p || 0) * 100) + "%"; } else last = 0; }
	$("shx-cancel").onclick = function () { cancelled = true; };
	/* a renderer of its own for files, let go of when the work is done */
	function off(fn) { var r = new M.Renderer(); if (!r.ok()) return Promise.reject(new Error(r.error)); var o = function () { r.free(); }; return r.prepare(look.id).then(function () { return fn(r); }).then(function (v) { o(); return v; }, function (e) { o(); throw e; }); }
	function png(short) {
		var z = X.size(S.ar, short || S.size), at = frac(ph + look.st);
		return off(function (r) {
			var c = r.drawPhase(look, at, z.w, z.h); if (!c) throw new Error("the picture could not be drawn");
			var k = el("canvas"); k.width = z.w; k.height = z.h; k.getContext("2d").drawImage(c, 0, 0); return new Promise(function (res, rej) { k.toBlob(function (b) { if (b) res(b); else rej(new Error("no picture")); }, "image/png"); });
		});
	}
	function name() { return X.fileName(M.get(look.id).name, S.ar); }
	function download(b, n) { var a = el("a"), u = URL.createObjectURL(b); a.href = u; a.download = n; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); }
	function oops(e) { busy(false); if (e && e.message === "cancel") return toast("Stopped."); toast("That did not work: " + (e && e.message || e), 7000); }
	$("shx-png").onclick = function () { png().then(function (b) { download(b, name() + ".png"); }).catch(oops); };
	$("shx-tophoto").onclick = function () { if (!window.MESImg) return; var w = null; try { w = window.open("about:blank", "_blank"); } catch (e) { /* blocked */ }
		png().then(function (b) { return MESImg.handoffPut([new File([b], name() + ".png", { type: "image/png" })]); }).then(function (id) { var u = "/photo?handoff=" + encodeURIComponent(id); if (w && !w.closed) { try { w.opener = null; } catch (e) { /* ignore */ } w.location.href = u; } else location.href = u; }).catch(function (e) { if (w) w.close(); oops(e); }); };
	$("shx-tovideo").onclick = function () { var u = "/video?shader=" + encodeURIComponent(M.encode(look)), w = null; try { w = window.open(u, "_blank"); } catch (e) { /* blocked */ } if (w) { try { w.opener = null; } catch (e) { /* ignore */ } } else location.href = u; };

	var MUX = "https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.js", outBlob = null, outName = "";
	function loadScript(src) { return new Promise(function (res, rej) { if (window.Mp4Muxer) return res(); var s = el("script"); s.src = src; s.onload = res; s.onerror = function () { rej(new Error("could not load the video maker. Check your internet connection.")); }; document.head.appendChild(s); }); }
	async function encoder(W, H, fps) {
		if (!window.VideoEncoder || !window.VideoFrame) return null;
		var cfg = { codec: X.avcCodec(W, H, fps), width: W, height: H, bitrate: X.bitrate(W, H, fps), framerate: fps, avc: { format: "avc" } }, hw = ["prefer-hardware", "no-preference", "prefer-software"];
		for (var i = 0; i < hw.length; i++) { cfg.hardwareAcceleration = hw[i]; try { var s = await VideoEncoder.isConfigSupported(cfg); if (s && s.supported) return s.config || cfg; } catch (e) { /* next */ } }
		return null;
	}
	async function makeMp4(r, cfg, W, H, P, p0) {
		var failed = null, muxer = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: "avc", width: W, height: H, frameRate: S.fps }, fastStart: "in-memory", firstTimestampBehavior: "offset" });
		var enc = new VideoEncoder({ output: function (ch, meta) { try { muxer.addVideoChunk(ch, meta); } catch (e) { failed = e; } }, error: function (e) { failed = e; } });
		enc.configure(cfg);
		try {
			for (var i = 0; i < P.frames; i++) {
				if (failed) throw failed; if (cancelled) throw new Error("cancel");
				var c = r.drawPhase(look, X.phase(P, i, p0), W, H); if (!c) throw new Error("the graphics chip gave up at this size. Pick a smaller one.");
				var fr = new VideoFrame(c, { timestamp: Math.round(i * 1e6 / S.fps), duration: Math.round(1e6 / S.fps) }); enc.encode(fr, { keyFrame: i % (S.fps * 2) === 0 }); fr.close();
				while (enc.encodeQueueSize > 6 && !failed) await new Promise(function (res) { enc.addEventListener("dequeue", res, { once: true }); setTimeout(res, 50); });
				if (i % 6 === 0) { busy(true, "Making the video: frame " + (i + 1) + " of " + P.frames, i / P.frames); await new Promise(function (res) { setTimeout(res, 0); }); }
			}
			await enc.flush(); if (failed) throw failed; muxer.finalize();
		} finally { try { enc.close(); } catch (e) { /* closed */ } }
		return { blob: new Blob([muxer.target.buffer], { type: "video/mp4" }), ext: "mp4", w: W, h: H, dur: P.frames / S.fps };
	}
	/* no WebCodecs (older Firefox / Safari): play it in real time into a WebM */
	function makeWebm(r, W, H, P, p0) {
		var z = M.capSize(W, H, 1920), k = el("canvas"); k.width = z.w; k.height = z.h; var x = k.getContext("2d");
		if (!k.captureStream || !window.MediaRecorder) return Promise.reject(new Error("this browser cannot make videos. Use Chrome, Edge, Brave, Firefox or a recent Safari."));
		var st = k.captureStream(S.fps), type = ["video/webm;codecs=vp9", "video/webm", "video/mp4"].filter(function (t) { return MediaRecorder.isTypeSupported(t); })[0], rec = new MediaRecorder(st, { mimeType: type, videoBitsPerSecond: X.bitrate(z.w, z.h, S.fps) }), parts = [];
		return new Promise(function (res, rej) {
			rec.ondataavailable = function (e) { if (e.data.size) parts.push(e.data); };
			rec.onstop = function () { if (cancelled) return rej(new Error("cancel")); res({ blob: new Blob(parts, { type: type }), ext: /mp4/.test(type) ? "mp4" : "webm", w: z.w, h: z.h, dur: P.secs }); };
			var t0 = performance.now(); rec.start(250);
			(function go() { var t = (performance.now() - t0) / 1000; if (t >= P.secs || cancelled) return rec.stop(); var c = r.drawPhase(look, X.phase(P, t * S.fps, p0), z.w, z.h); if (c) x.drawImage(c, 0, 0); busy(true, "Recording in real time: " + X.fmt(t) + " of " + X.fmt(P.secs), t / P.secs); setTimeout(go, 1000 / S.fps); })();
		});
	}
	function makeVideo() {
		var z = X.size(S.ar, S.size), P = getPlan(), p0 = look.st;
		cancelled = false; busy(true, "Getting ready…", 0);
		return encoder(z.w, z.h, S.fps).then(function (cfg) { return (cfg ? loadScript(MUX) : Promise.resolve()).then(function () { return off(function (r) { return cfg ? makeMp4(r, cfg, z.w, z.h, P, p0) : makeWebm(r, z.w, z.h, P, p0); }); }); }).then(function (r) {
			busy(false); outBlob = r.blob; outName = name() + "." + r.ext; var v = $("shx-vid"); if (v.src) URL.revokeObjectURL(v.src); v.src = URL.createObjectURL(outBlob); $("shx-result").hidden = false;
			$("shx-rinfo").textContent = r.w + " × " + r.h + ", " + X.fmt(r.dur) + ", " + (outBlob.size / 1e6).toFixed(1) + " MB, " + r.ext.toUpperCase(); $("shx-result").scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" }); if (!still) v.play().catch(function () { /* fine */ }); return r;
		});
	}
	$("shx-rec").onclick = function () { if (!working) { if ($("shx-stage").getBoundingClientRect().bottom < 60) $("shx-view").scrollIntoView({ block: "start" }); makeVideo().catch(oops); } };
	$("shx-dl").onclick = function () { if (outBlob) download(outBlob, outName); };
	$("shx-clip").onclick = function () { if (outBlob && window.MESImg) MESImg.handoffSend("/video", [new File([outBlob], outName, { type: outBlob.type })]).catch(oops); };

	/* ---------- start ---------- */
	function addPanel() { if (window.MESPanel && !addPanel.done) { addPanel.done = 1; MESPanel.add($("shx-view"), { bar: $("shx-vbtns"), stage: stage, step: false, title: "MES Shader Gallery", onChange: function () { setTimeout(fit, 40); } }); } }
	addPanel(); if (!addPanel.done) window.addEventListener("load", addPanel);
	if (window.ResizeObserver) new ResizeObserver(fit).observe(stage); window.addEventListener("resize", fit);
	$("shx-fps").value = S.fps; $("shx-len").value = S.len; if (!$("shx-len").value) { S.len = "loop"; $("shx-len").value = "loop"; } $("shx-seam").checked = S.seam;
	play(playing); look = S.looks[S.id] || M.fromId(S.id); ratio(S.ar); choose(S.id); filter(); requestAnimationFrame(tick);
	window.MESShadersDebug = { S: S, look: function () { return look; }, big: big, setPhase: function (p) { play(false); ph = p; dirty = true; return big.prepare(look.id).then(function () { return drawBig(); }); }, frame: function (now) { last = 0; tick(now || performance.now()); }, thumbs: function () { return Promise.all(thumbs.map(function (t) { if (!small) thumb(t, 1000); return small.prepare(t.id).then(function () { return thumb(t, 1500); }); })); },
		makeVideo: makeVideo, blob: function () { return outBlob; }, png: png, choose: choose, link: link, state: function () { return { q: q, cost: cost, ph: ph, playing: playing }; } };
})();
