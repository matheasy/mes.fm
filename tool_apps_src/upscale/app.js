/* MES Upscale: AI picture upscaler in the browser. Real-ESRGAN x4 models (BSD-3-Clause, self-hosted in /upscale/models/) through onnxruntime-web 1.22.0
 * (WebGPU first, CPU/wasm fallback, also when a run fails). Pictures are tiled (lib.js tilePlan), every tile goes through the x4 network, the kept centre is drawn
 * into the result; 8x / big width targets run a second pass on the result shrunk to a quarter of the final size. Nothing is uploaded. */
(function () {
	"use strict";
	var U = window.MESUp, I = window.MESImg, $ = function (id) { return document.getElementById(id); };
	if (!U || !$("up")) return;
	var ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.all.min.js", CACHE = "mes-upscale-models", MODEL_V = "1";
	var KEY = "mes-upscale:v1", S = { mode: "photo", scale: "2", w: 3840, det: 100, fmt: "png", q: 92, txt: "off", font: "sans", bold: false, tlv: "grid" };
	try { var sv = JSON.parse(localStorage.getItem(KEY) || "{}"); for (var k in sv) if (k in S) S[k] = sv[k]; } catch (e) {}
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
	var items = [], seq = 0, running = false, stopReq = false, ortP = null, sessions = {}, provider = null, planProv = null;
	function mk(w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function fmtB(n) { return I && I.formatBytes ? I.formatBytes(n) : Math.round(n / 1024) + " KB"; }
	function toast(msg) { var t = document.createElement("div"); t.className = "tu-toast"; t.textContent = msg; host().appendChild(t); setTimeout(function () { t.remove(); }, 3200); }
	function host() { return document.fullscreenElement || document.webkitFullscreenElement || document.body; }     // full screen shows only what is inside that element

	/* ---------- engine ---------- */
	function ort() {
		if (window.ort) return Promise.resolve(window.ort);
		return ortP = ortP || new Promise(function (res, rej) { var s = document.createElement("script"); s.src = ORT; s.onload = function () { try { window.ort.env.wasm.numThreads = 1; } catch (e) {} res(window.ort); }; s.onerror = function () { ortP = null; rej(new Error("Could not load the AI engine (offline?)")); }; document.head.appendChild(s); });
	}
	function fetchModel(m, onProg) {
		var url = "/upscale/models/" + m.file + "?v=" + MODEL_V, c = window.caches ? caches.open(CACHE).catch(function () { return null; }) : Promise.resolve(null);
		return c.then(function (cache) {
			return (cache ? cache.match(url) : Promise.resolve(null)).then(function (hit) {
				if (hit) return hit.arrayBuffer();
				return fetch(url).then(function (r) {
					if (!r.ok) throw new Error("Model download failed (" + r.status + ")");
					var total = +r.headers.get("content-length") || m.mb * 1e6, rd = r.body.getReader(), got = 0, parts = [];
					function pump() { return rd.read().then(function (x) { if (x.done) return; parts.push(x.value); got += x.value.length; onProg(got, total); return pump(); }); }
					return pump().then(function () { var buf = new Uint8Array(got), p = 0; parts.forEach(function (a) { buf.set(a, p); p += a.length; }); if (cache) cache.put(url, new Response(buf.slice(0), { headers: { "content-type": "application/octet-stream" } })).catch(function () {}); return buf.buffer; });
				});
			});
		});
	}
	function session(key, onProg, forceWasm) {
		var s = sessions[key]; if (s && !forceWasm) return Promise.resolve(s);
		var m = U.MODELS[key];
		return Promise.all([ort(), s ? Promise.resolve(s.bytes) : fetchModel(m, onProg)]).then(function (r) {
			var o = r[0], bytes = r[1], tries = forceWasm || !navigator.gpu || /[?&]cpu=1/.test(location.search) ? ["wasm"] : ["webgpu", "wasm"];
			function next(i) {
				return o.InferenceSession.create(bytes, { executionProviders: [tries[i]] }).then(function (sess) {
					var x = { sess: sess, provider: tries[i], ort: o, key: key, bytes: bytes, m: m, inName: sess.inputNames[0], outName: sess.outputNames[0] };
					sessions[key] = x; provider = tries[i]; engNote(); return x;
				}, function (e) { if (i + 1 < tries.length) return next(i + 1); throw e; });
			}
			return next(0);
		});
	}
	function runTile(x, feeds) {
		return x.sess.run(feeds).then(function (out) { return { out: out[x.outName], x: x }; }, function (e) {
			if (x.provider !== "webgpu") throw e;
			return session(x.key, function () {}, true).then(function (x2) { var f2 = {}; f2[x2.inName] = feeds[x.inName]; return x2.sess.run(f2).then(function (out) { return { out: out[x2.outName], x: x2 }; }); });
		});
	}
	function engNote() {
		var el = $("up-eng"); if (!el) return;
		el.innerHTML = provider === "webgpu" ? "⚡ <b>Using your graphics chip</b> (WebGPU): fast. Runs on your device, nothing is uploaded."
			: provider === "wasm" ? "🐢 <b>Using the processor</b>: your browser did not offer the graphics chip (WebGPU), so big pictures take a while. Chrome, Edge or Brave on a computer are fastest."
			: "Runs on your device. The first AI upscale downloads a small model (5 MB or less) and keeps it in your browser." + (navigator.gpu ? "" : " <b>No WebGPU in this browser</b>: it will use the processor, which is slower.");
	}
	function tileOpt(key, prov) { var m = U.MODELS[key]; return m.fixed ? { fixed: m.fixed, pad: 16 } : { tile: (prov || (navigator.gpu ? "webgpu" : "wasm")) === "webgpu" ? 256 : 128, pad: 16 }; }
	/* one x4 pass of the network over a canvas -> canvas 4x */
	function aiPass(src, key, prog) {
		return session(key, function (g, t) { status("Downloading the AI model… " + (g / 1e6).toFixed(1) + " of " + (t / 1e6).toFixed(1) + " MB"); setBar(g / t); }).then(function (x) {
			var w = src.width, h = src.height, tiles = U.tilePlan(w, h, tileOpt(key, planProv = x.provider)), out = mk(w * 4, h * 4), ox = out.getContext("2d"), sx = src.getContext("2d", { willReadFrequently: true }), i = 0;
			var tc = null, tctx = null;
			function next() {
				if (stopReq) return Promise.reject(new Error("stopped"));
				if (i >= tiles.length) return Promise.resolve(out);
				var t = tiles[i++], r = U.readRect(t, w, h), id = sx.getImageData(r.x, r.y, r.w, r.h).data;
				var off = { x: r.x - t.wx, y: r.y - t.wy }, ww = t.ww, wh = t.wh, data;
				if (off.x || off.y) { /* window starts before the picture: not possible with our plans, but keep it safe */ }
				data = U.toCHW(id, r.w, r.h, ww, wh);
				var feeds = {}; feeds[x.inName] = new x.ort.Tensor("float32", data, [1, 3, wh, ww]);
				return runTile(x, feeds).then(function (res) {
					x = res.x; var d = res.out.data, W4 = ww * 4, H4 = wh * 4;
					if (!tc || tc.width !== W4 || tc.height !== H4) { tc = mk(W4, H4); tctx = tc.getContext("2d"); }
					var img = tctx.createImageData(W4, H4); U.fromCHW(d, W4, H4, img.data); tctx.putImageData(img, 0, 0);
					ox.drawImage(tc, (t.cx - r.x) * 4, (t.cy - r.y) * 4, t.cw * 4, t.ch * 4, t.cx * 4, t.cy * 4, t.cw * 4, t.ch * 4);
					prog(1);
					return new Promise(function (res2) { setTimeout(res2, 0); }).then(next);
				});
			}
			return next();
		});
	}
	function resize(src, W, H, smooth) { var c = mk(W, H), x = c.getContext("2d"); x.imageSmoothingEnabled = smooth !== false; x.imageSmoothingQuality = "high"; x.drawImage(src, 0, 0, W, H); return c; }
	function hasAlpha(c) { var d = c.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data; for (var i = 3; i < d.length; i += 4) if (d[i] < 250) return true; return false; }

	/* ---------- items ---------- */
	function settingsKey() { return [S.mode, S.scale === "w" ? "w" + S.w : S.scale, S.det, S.fmt, S.q, S.txt].join("|"); }
	function target(it) { return S.scale === "w" ? U.targetSize(it.w, it.h, "width", S.w) : U.targetSize(it.w, it.h, "scale", +S.scale); }
	function add(files) {
		var list = [].slice.call(files || []).filter(function (f) { return f && (/^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name || "")); });
		if (!list.length) { toast("No pictures found in that"); return; }
		list.forEach(function (f) {
			var it = { id: ++seq, file: f, name: f.name || "picture.png", status: "load" };
			items.push(it); drawItem(it);
			/* one after the other, and only the size is kept: 50 photos must not hold 50 decoded pictures in memory (pic() decodes again when needed) */
			opening = opening.then(function () { return createImageBitmap(f); }).then(function (bm) { it.w = bm.width; it.h = bm.height; bm.close(); it.status = "wait"; drawItem(it); summary(); }, function () { it.status = "err"; it.err = "This browser cannot open that file"; drawItem(it); summary(); });
		});
		summary();
	}
	var opening = Promise.resolve();
	function pic(it) { return it.bm ? Promise.resolve(it.bm) : createImageBitmap(it.file).then(function (bm) { if (it.bm) { bm.close(); return it.bm; } return it.bm = bm; }); }
	function dropPic(it) { if (it && it.bm && C.it !== it && it.status !== "busy") { it.bm.close(); it.bm = null; } }
	function drawItem(it) {
		var ul = $("up-list"), li = it.li;
		if (!li) { li = it.li = document.createElement("li"); li.className = "up-it"; li.innerHTML = '<div class="up-th"></div><div class="up-info"><div class="up-nm"></div><div class="up-meta"></div><div class="up-ibar"><i></i></div></div><div class="up-btns"></div>'; ul.appendChild(li); if (it.file) { var u = URL.createObjectURL(it.file); it.thumbUrl = u; li.querySelector(".up-th").style.backgroundImage = "url(" + u + ")"; } }
		li.querySelector(".up-nm").textContent = it.name;
		var meta = "", btn = "";
		if (it.status === "load") meta = "Opening…";
		else if (it.status === "err") meta = '<span class="up-err">' + esc(it.err || "Error") + "</span>";
		else {
			var t = target(it), ai = U.MODES[S.mode].ai;
			meta = it.w + " × " + it.h + " → <b>" + t.W + " × " + t.H + "</b> px";
			if (t.tooBig) meta += ' · <span class="up-err">too big for a browser (max 16,384 px a side, 80 MP)</span>';
			else if (it.status === "wait" && ai) { var n = U.countTiles(it.w, it.h, t.W, t.H, tileOpt(U.MODES[S.mode].model, provider)); meta += " · about " + U.fmtSec(U.estimateSec(n, { gpu: (provider || (navigator.gpu ? "webgpu" : "wasm")) === "webgpu", fixed: U.MODELS[U.MODES[S.mode].model].fixed })); }
			if (it.status === "busy") meta += " · <b>working…</b>";
			if (it.status === "done" && it.out) { meta = it.w + " × " + it.h + " → <b>" + it.out.W + " × " + it.out.H + "</b> px · " + fmtB(it.out.blob.size) + ' · <span class="up-ok">done in ' + U.fmtSec(it.out.sec) + "</span>"; if (it.out.key !== settingsKey()) meta += ' · <span class="up-warn">settings changed: upscale again to use them</span>'; }
		}
		li.querySelector(".up-meta").innerHTML = meta;
		li.classList.toggle("is-busy", it.status === "busy");
		if (it.status !== "busy") li.querySelector(".up-ibar i").style.width = it.status === "done" ? "100%" : "0";
		var done = it.status === "done" && it.out;
		btn += done ? '<button type="button" data-a="cmp" class="up-b-p">Compare</button><button type="button" data-a="dl">⬇ Save</button><button type="button" data-a="cp" title="Copy the upscaled picture">📋 Copy</button>' + (it.base ? '<button type="button" data-a="tx" title="Check, fix or add the typed text">🔤 Text (' + (it.labels || []).filter(function (l) { return l.on; }).length + ')</button>' : '') + '<button type="button" data-a="ed" title="Open the result in the MES Photo Editor">Edit</button>' : "";
		btn += done ? '<button type="button" data-a="rep" title="Report an offensive or harmful result">⚑ Report</button>' : "";
		btn += it.status === "wait" || (done && it.out.key !== settingsKey()) ? '<button type="button" data-a="go">' + (done ? "↻ Again" : "✨ Upscale") + "</button>" : "";
		btn += it.status !== "busy" ? '<button type="button" data-a="rm" aria-label="Remove">✕</button>' : "";
		li.querySelector(".up-btns").innerHTML = btn;
		li.querySelectorAll(".up-btns button").forEach(function (b) { b.onclick = function () { act(it, b.getAttribute("data-a")); }; });
	}
	function act(it, a) {
		if (a === "rm") { if (it.out && it.out.url) URL.revokeObjectURL(it.out.url); if (it.thumbUrl) URL.revokeObjectURL(it.thumbUrl); it.li.remove(); items = items.filter(function (x) { return x !== it; }); dropPic(it); summary(); }
		else if (a === "dl") ensureBlob(it).then(function (b) { download(b, it.out.name); });
		else if (a === "cmp") openCmp(it);
		else if (a === "cp") copyPic(it, true);
		else if (a === "tx") { TP.on = true; openCmp(it); }
		else if (a === "go") runQueue([it]);
		else if (a === "rep") openReport(it);
		else if (a === "ed") { if (I && I.handoffSend) I.handoffSend("/photo", [{ blob: it.out.blob, name: it.out.name }], function (u) { toast("Allow pop-ups for mes.fm, or open " + u); }).catch(function () { toast("Could not hand it over: save it and open it in the Photo Editor"); }); }
	}
	/* ---------- report a result (Google Play AI-Generated Content policy: report offensive output without leaving the app) ---------- */
	var REP_API = /(^|\.)mes\.fm$/.test(location.hostname) ? "/api/bug-report" : "https://mes.fm/api/bug-report";
	var REP_APP = /(^|\.)mes\.fm$/.test(location.hostname) ? "upscale" : "upscale-app";
	var REP_REASONS = [["offensive", "Offensive or hateful"], ["sexual", "Sexual content"], ["violent", "Violence or gore"], ["harmful", "Harmful or dangerous"], ["person", "Shows a real person wrongly"], ["broken", "Wrong or broken result"], ["other", "Something else"]];
	function openReport(it) {
		var old = document.getElementById("up-rep"); if (old) old.remove();
		var d = document.createElement("div"); d.id = "up-rep"; d.className = "up-rep"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-labelledby", "up-rep-h");
		d.innerHTML = '<form class="up-rep-box"><h3 id="up-rep-h">⚑ Report this result</h3><p class="up-rep-s">' + esc(it && it.out ? it.out.name : "") + '</p><p>What is wrong with it?</p><div class="up-rep-rs">' +
			REP_REASONS.map(function (r, i) { return '<label><input type="radio" name="up-rep-r" value="' + r[0] + '"' + (i ? "" : " checked") + "> " + r[1] + "</label>"; }).join("") +
			'</div><label class="up-rep-n">Anything to add? (optional)<textarea maxlength="1000" rows="3"></textarea></label><label class="up-rep-k"><input type="checkbox" checked> Remove this result from my list</label>' +
			'<input type="text" name="hp" tabindex="-1" autocomplete="off" class="up-rep-hp" aria-hidden="true"><p class="up-rep-p">Only your reason and note are sent to Math Easy Solutions. The picture stays on your device.</p>' +
			'<div class="up-rep-b"><button type="button" class="up-rep-c">Cancel</button><button type="submit" class="up-rep-go">Send report</button></div><p class="up-rep-st" aria-live="polite"></p></form>';
		host().appendChild(d);
		var f = d.querySelector("form"), st = d.querySelector(".up-rep-st"), go = d.querySelector(".up-rep-go");
		function close() { d.remove(); document.removeEventListener("keydown", key, true); }
		function key(e) { if (e.key === "Escape") { e.stopPropagation(); close(); } }
		document.addEventListener("keydown", key, true);
		d.querySelector(".up-rep-c").onclick = close; d.addEventListener("click", function (e) { if (e.target === d) close(); });
		go.focus();
		f.onsubmit = function (e) {
			e.preventDefault(); go.disabled = true; st.textContent = "Sending…";
			var body = { kind: "content", app: REP_APP, reason: (f.querySelector("input[name=up-rep-r]:checked") || {}).value || "other", what: f.querySelector("textarea").value, t: Math.round(performance.now()), hp: f.querySelector(".up-rep-hp").value };
			var rm = f.querySelector(".up-rep-k input").checked;
			var send = location.protocol === "http:" ? Promise.resolve({ ok: true }) : fetch(REP_API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j && j.error || "error"); return j; }); });
			send.then(function () {
				close(); toast("Thank you: your report was sent");
				if (rm && it) { if (C.it === it) closeCmp(); act(it, "rm"); }
			}).catch(function (err) { go.disabled = false; st.textContent = "Could not send it (" + (err && err.message || "no connection") + "). You can also email contact@mes.fm."; });
		};
	}
	function download(blob, name) { var a = document.createElement("a"), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); }
	function summary() {
		var n = items.length, done = items.filter(function (x) { return x.status === "done" && x.out; }).length;
		$("up-bar").hidden = !n; if ($("up-demo")) $("up-demo").hidden = !!n;
		$("up-sum").innerHTML = n ? "<b>" + n + "</b> picture" + (n > 1 ? "s" : "") + (done ? " · <b>" + done + "</b> upscaled" : "") : "";
		$("up-zip").disabled = !done || running;
		$("up-go").disabled = running || !items.some(function (x) { return x.status === "wait" || (x.status === "done" && x.out && x.out.key !== settingsKey()); });
		$("up-stop").hidden = !running;
	}
	function setBar(f) { var b = $("up-prog"); b.hidden = f == null; if (f != null) $("up-prog-i").style.width = Math.max(0, Math.min(1, f)) * 100 + "%"; }
	function status(t) { $("up-st").textContent = t || ""; }

	/* ---------- the work ---------- */
	function upscaleOne(it, prog) {
		if (target(it).tooBig) return Promise.reject(new Error("Too big for a browser: choose a smaller size"));
		return pic(it).then(function () { return upscalePic(it, prog); });
	}
	function upscalePic(it, prog) {
		var t = target(it), mode = U.MODES[S.mode], t0 = performance.now();
		var src = mk(it.w, it.h); src.getContext("2d").drawImage(it.bm, 0, 0);
		var alpha = hasAlpha(src), p;
		if (!mode.ai) p = Promise.resolve(resize(src, t.W, t.H, S.mode !== "pixel"));
		else {
			var plan = U.plan(it.w, it.h, t.W, t.H), cur = src, chain = Promise.resolve();
			if (alpha) { var flat = mk(it.w, it.h), fx = flat.getContext("2d"); fx.fillStyle = "#fff"; fx.fillRect(0, 0, it.w, it.h); fx.drawImage(src, 0, 0); cur = flat; }
			plan.steps.forEach(function (s) { chain = chain.then(function () { if (s.type === "ai") return aiPass(cur, mode.model, prog).then(function (c) { cur = c; }); cur = resize(cur, s.w, s.h, true); }); });
			p = chain.then(function () {
				if (S.det < 100) { var mix = resize(src, t.W, t.H, true), mx = mix.getContext("2d"); mx.globalAlpha = S.det / 100; mx.drawImage(cur, 0, 0); cur = mix; }
				if (alpha) { var a = mk(it.w, it.h), ax = a.getContext("2d"); ax.drawImage(src, 0, 0); ax.globalCompositeOperation = "source-in"; ax.fillStyle = "#000"; ax.fillRect(0, 0, it.w, it.h); var big = resize(a, t.W, t.H, true), cx = cur.getContext("2d"); cx.globalCompositeOperation = "destination-in"; cx.drawImage(big, 0, 0); cx.globalCompositeOperation = "source-over"; }
				return cur;
			});
		}
		return p.then(function (c) {
			if (S.txt !== "sharp") { it.base = null; it.labels = null; return c; }
			it.base = c; it.f = c.width / it.w;
			return (it.labels ? Promise.resolve() : readText(it)).then(function () { return compose(it); }, function (e) { console.error(e); toast("Could not read the text: " + (e && e.message || e)); it.labels = []; return c; });
		}).then(function (c) {
			var F = I.FORMATS[S.fmt], out = c; it.canvas = c;
			if (!F.alpha && alpha) { out = mk(c.width, c.height); var o = out.getContext("2d"); o.fillStyle = "#fff"; o.fillRect(0, 0, c.width, c.height); o.drawImage(c, 0, 0); }
			return new Promise(function (res, rej) { out.toBlob(function (b) { b ? res(b) : rej(new Error("Could not save the result (out of memory?)")); }, F.mime, F.lossy ? S.q / 100 : undefined); });
		}).then(function (blob) {
			if (it.out && it.out.url) URL.revokeObjectURL(it.out.url);
			it.out = { blob: blob, W: t.W, H: t.H, name: U.outName(it.name, t.f, I.FORMATS[S.fmt].ext, t.W, t.H, S.scale === "w" ? "width" : "scale"), key: settingsKey(), sec: (performance.now() - t0) / 1000 };
			it.status = "done"; it.blobStale = false; if (!it.base) it.canvas = null;   // the finished file is enough: only typed text needs the picture itself again
		});
	}
	function runQueue(list) {
		if (running) return;
		list = (list || items).filter(function (x) { return x.w && (x.status === "wait" || (x.status === "done" && x.out && x.out.key !== settingsKey())); });
		if (!list.length) return;
		running = true; stopReq = false; summary();
		var tp = window.MESTabProgress ? MESTabProgress.task("Upscaling") : null, total = 0, done = 0, t0 = performance.now();
		/* the tiles are smaller on the processor, and which of the two it is shows only when the model has started: count again then */
		var counted = planProv = planProv || provider;
		function count(it) { var t = target(it); return U.MODES[S.mode].ai ? U.countTiles(it.w, it.h, t.W, t.H, tileOpt(U.MODES[S.mode].model, planProv)) : 1; }
		list.forEach(function (it) { total += count(it); });
		function recount() { counted = planProv; var i = list.findIndex(function (x) { return x.status === "busy"; }); if (i < 0) return; list[i]._tiles = count(list[i]); total = list[i]._start; list.slice(i).forEach(function (it) { total += count(it); }); }
		function prog(n) {
			if (planProv !== counted) recount();
			done += n; var f = done / total, el = (performance.now() - t0) / 1000, left = done ? el / done * (total - done) : 0; setBar(f);
			status("Upscaling… " + Math.round(f * 100) + "%" + (left > 3 ? " · about " + U.fmtSec(left) + " left" : "") + (provider === "wasm" ? " · on the processor (no WebGPU)" : ""));
			if (tp) tp.set(f); var cur = list.filter(function (x) { return x.status === "busy"; })[0]; if (cur && cur.li) cur.li.querySelector(".up-ibar i").style.width = Math.round(100 * (done - cur._start) / cur._tiles) + "%";
		}
		var chain = Promise.resolve();
		list.forEach(function (it) {
			chain = chain.then(function () {
				if (stopReq) return; it._start = done; it._tiles = count(it);
				it.status = "busy"; drawItem(it); status("Starting…");
				return upscaleOne(it, prog).then(function () { dropPic(it); if (!U.MODES[S.mode].ai) prog(1); drawItem(it); summary(); }, function (e) {
					if (e && e.message === "stopped") { it.status = it.out ? "done" : "wait"; drawItem(it); dropPic(it); return; }
					it.status = "err"; it.err = "Could not upscale: " + (e && e.message ? e.message : e); drawItem(it); dropPic(it); console.error(e);
				});
			});
		});
		chain.then(function () {
			running = false; setBar(null); var ok = list.filter(function (x) { return x.status === "done"; }).length;
			status(stopReq ? "Stopped." : ok ? "Done: " + ok + " picture" + (ok > 1 ? "s" : "") + " upscaled in " + U.fmtSec((performance.now() - t0) / 1000) + "." : "");
			if (tp) { if (stopReq) tp.stop(); else tp.done(ok ? "Upscaled" : "Failed"); }
			summary(); items.forEach(drawItem);
			if (ok === 1 && list.length === 1 && !stopReq) openCmp(list[0]);
		});
	}

	/* ---------- Sharp text (2026-12-04): Tesseract reads the words of the ORIGINAL picture (enlarged 3x for it), the soft letters are erased
	   from the upscaled picture (inkMask + inpaint in lib.js) and typed again crisp. it.labels = [{id, t, x, y, w, h (original px), conf, on, c (colour), m (added by hand)}] ---------- */
	var TESS_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js", tessP = null, tessW = null;
	function tess() {
		if (tessW) return Promise.resolve(tessW);
		return tessP = tessP || new Promise(function (res, rej) { if (window.Tesseract) return res(); var s = document.createElement("script"); s.src = TESS_URL; s.onload = function () { res(); }; s.onerror = function () { rej(new Error("Could not load the letter reader (no connection?)")); }; document.head.appendChild(s); })
			.then(function () { return window.Tesseract.createWorker("eng", 1, { logger: function (m) { if (/loading|initializ/i.test(m.status)) status("Getting the letter reader ready (first time only)… " + Math.round((m.progress || 0) * 100) + "%"); }, errorHandler: function () {} }); })
			.then(function (w) { tessW = w; return w.setParameters({ tessedit_pageseg_mode: "7", preserve_interword_spaces: "1" }).then(function () { return w; }); });
	}
	/* find word boxes ourselves (textPrep + textBoxes: a page-layout pass mixes map labels up with contour lines), then read each box as one line */
	function readText(it) {
		status("Looking for letters and numbers…");
		var k = Math.max(1, Math.min(3, 2400 / Math.max(it.w, it.h))), c = mk(Math.round(it.w * k), Math.round(it.h * k)), x = c.getContext("2d", { willReadFrequently: true });
		x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = "high"; x.drawImage(it.bm, 0, 0, c.width, c.height);
		var id = x.getImageData(0, 0, c.width, c.height); U.textPrep(id.data, c.width, c.height, Math.round(5 * k)); x.putImageData(id, 0, 0);   // coloured bands -> white, strokes -> black
		var boxes = U.textBoxes(id.data, c.width, c.height, { minH: Math.max(6, Math.round(3.5 * k)) }).slice(0, 400), words = [], crop = mk(4, 4), cx = crop.getContext("2d");
		return tess().then(function (w) {
			var i = 0;
			function next() {
				if (i >= boxes.length) return;
				var b = boxes[i++], pad = Math.round(b.h * 0.35), sc = Math.max(1, Math.min(4, 44 / b.h));
				var sx0 = b.x - pad, sy0 = b.y - pad, sw = b.w + pad * 2, sh = b.h + pad * 2;
				crop.width = Math.round(sw * sc); crop.height = Math.round(sh * sc);
				cx.fillStyle = "#fff"; cx.fillRect(0, 0, crop.width, crop.height); cx.imageSmoothingQuality = "high";
				cx.drawImage(c, sx0, sy0, sw, sh, 0, 0, crop.width, crop.height);
				status("Reading the text… " + i + " of " + boxes.length);
				return w.recognize(crop).then(function (r) {
					var t = (r.data.text || "").trim(), conf = r.data.confidence || 0, x0 = b.x;
					// (a pixel check for minus signs set apart from the number was tried and dropped: contour lines ending at a label looked the same)
					if (t) words.push({ text: t, confidence: conf, bbox: { x0: x0, y0: b.y, x1: b.x + b.w, y1: b.y + b.h } });
				}).then(next);
			}
			return next();
		}).then(function () {
			it.labels = U.ocrLabels(words, { k: k, w: it.w, h: it.h }).map(function (l) { l.on = true; return l; });
			it.lseq = it.labels.length;
		});
	}
	var meas = mk(4, 4).getContext("2d");
	function fontOf(px) { return (S.bold ? "bold " : "") + Math.max(4, px).toFixed(1) + "px " + U.FONTS[S.font]; }
	function hex(c) { return "#" + c.map(function (v) { return ("0" + v.toString(16)).slice(-2); }).join(""); }
	/* base picture + erased letters + typed text -> canvas */
	function compose(it) {
		var f = it.f, out = mk(it.base.width, it.base.height), ox = out.getContext("2d", { willReadFrequently: true });
		ox.drawImage(it.base, 0, 0);
		(it.labels || []).forEach(function (l) {
			var B = { x: l.x * f, y: l.y * f, w: l.w * f, h: l.h * f };
			if (!l.m) {   // erase the soft letters (also for words switched off? no: those stay as they were)
				if (!l.on) return;
				var pad = Math.max(3, Math.round(B.h * 0.35)), rx = Math.max(0, Math.floor(B.x - pad)), ry = Math.max(0, Math.floor(B.y - pad));
				var rw = Math.min(out.width, Math.ceil(B.x + B.w + pad)) - rx, rh = Math.min(out.height, Math.ceil(B.y + B.h + pad)) - ry;
				if (rw < 2 || rh < 2) return;
				var id = ox.getImageData(rx, ry, rw, rh), ink = U.inkMask(id.data, rw, rh, Math.round(B.x - rx), Math.round(B.y - ry), Math.round(B.w), Math.round(B.h));
				if (!l.c0) l.c0 = hex(ink.color);
				U.inpaint(id.data, rw, rh, U.dilate(ink.mask, rw, rh, Math.max(1, Math.round(f * 0.6))));
				ox.putImageData(id, rx, ry);
			}
			if (!l.on || !String(l.t).trim()) return;
			meas.font = fontOf(100); var m0 = meas.measureText(l.t), mi = { w: (m0.actualBoundingBoxLeft || 0) + (m0.actualBoundingBoxRight || m0.width), h: (m0.actualBoundingBoxAscent || 0) + (m0.actualBoundingBoxDescent || 0) };
			var sz = l.m ? 100 * B.h / Math.max(1, mi.h) : U.fitSize(mi, B);
			if (l.m) { meas.font = fontOf(sz); } else meas.font = fontOf(sz);
			ox.font = fontOf(sz); ox.textAlign = "left"; ox.textBaseline = "alphabetic"; ox.fillStyle = l.c || l.c0 || "#111";
			var pt = U.placeText(ox.measureText(l.t), B); ox.fillText(l.t, pt.x, pt.y);
		});
		return out;
	}
	var encT = 0;
	function recompose(it, now) {
		if (!it || !it.base) return;
		it.canvas = compose(it);
		if (C.it === it) { C.bm = it.canvas; drawCmp(); }
		it.blobStale = true; clearTimeout(encT); encT = setTimeout(function () { ensureBlob(it); }, now ? 0 : 900);
		paintTxp();
	}
	function ensureBlob(it) {
		if (!it.blobStale || !it.canvas) return Promise.resolve(it.out.blob);
		var F = I.FORMATS[S.fmt], c = it.canvas;
		return new Promise(function (res) { c.toBlob(function (b) { if (b) { it.out.blob = b; it.blobStale = false; drawItem(it); } res(it.out.blob); }, F.mime, F.lossy ? S.q / 100 : undefined); });
	}
	var TP = { on: false, add: false, hl: 0 };
	function paintTxp() {
		var it = C.it, box = $("up-txp"), btn = $("up-cmp-txt");
		btn.hidden = !(it && it.base); btn.setAttribute("aria-pressed", TP.on ? "true" : "false");
		box.hidden = !(TP.on && it && it.base);
		if (box.hidden) return;
		$("up-txp-font").value = S.font; $("up-txp-bold").checked = !!S.bold;
		$("up-txp-add").setAttribute("aria-pressed", TP.add ? "true" : "false");
		var L = it.labels || [], n = L.filter(function (l) { return l.on; }).length;
		$("up-txp-n").textContent = L.length ? n + " of " + L.length + " typed again. Fix a word by typing over it, untick one to leave it as it was, or add your own." : "No text found. Use “Add text” to type labels yourself.";
		var ol = $("up-txp-list"); ol.classList.toggle("is-grid", S.tlv !== "list"); $("up-txp-lv").textContent = S.tlv === "list" ? "▦ Grid" : "☰ List"; var act = document.activeElement, keep = act && act.closest && act.closest("#up-txp-list li") ? act.closest("li").getAttribute("data-id") : null;
		if (keep && ol.childElementCount === L.length) {   // typing: only update states, keep the focused box
			[].forEach.call(ol.children, function (li, i) { li.classList.toggle("is-on", +li.getAttribute("data-id") === TP.hl); li.classList.toggle("is-off", !L[i].on); });
			return;
		}
		ol.innerHTML = "";
		L.forEach(function (l) {
			var li = document.createElement("li"); li.setAttribute("data-id", l.id); li.classList.toggle("is-on", l.id === TP.hl); li.classList.toggle("is-off", !l.on);
			li.innerHTML = '<input type="checkbox" title="Type this one again"><span class="up-tx-n"></span><input type="text" aria-label="Text"><input type="color" title="Colour"><button type="button" title="Remove" aria-label="Remove">✕</button>';
			var ck = li.children[0], tx = li.children[2], col = li.children[3];
			ck.checked = l.on; li.children[1].textContent = l.m ? "+" : l.id; tx.value = l.t; col.value = l.c || l.c0 || "#111111";
			li.title = l.m ? "Added by you" : "Read with " + l.conf + "% certainty";
			ck.onchange = function () { l.on = ck.checked; recompose(it); };
			tx.oninput = function () { l.t = tx.value; recompose(it); };
			col.oninput = function () { l.c = col.value; recompose(it); };
			li.lastChild.onclick = function () { if (l.m) it.labels.splice(it.labels.indexOf(l), 1); else l.on = false; recompose(it); };
			var hl = function () { TP.hl = l.id; drawCmp(); [].forEach.call(ol.children, function (x) { x.classList.toggle("is-on", x === li); }); };
			tx.onfocus = hl; li.onmouseenter = hl;
			ol.appendChild(li);
		});
	}
	function openTxp(on) { TP.on = on; if (!on) TP.add = false; paintTxp(); layoutCmp(); drawCmp(); }

	/* ---------- copy a picture (PNG on the clipboard; the promise is handed over inside the click, so Safari allows it) ---------- */
	function pngOf(it, after) {
		if (after) return ensureBlob(it).then(function (b) {
			if (b.type === "image/png") return b;
			var c = it.canvas; if (c) return new Promise(function (r) { c.toBlob(r, "image/png"); });
			return createImageBitmap(b).then(function (bm) { var k = mk(bm.width, bm.height); k.getContext("2d").drawImage(bm, 0, 0); return new Promise(function (r) { k.toBlob(r, "image/png"); }); });
		});
		return pic(it).then(function (bm) { var k = mk(it.w, it.h); k.getContext("2d").drawImage(bm, 0, 0); return new Promise(function (r) { k.toBlob(r, "image/png"); }); });
	}
	function copyPic(it, after) {
		var what = after ? "upscaled picture (" + it.out.W + " × " + it.out.H + ")" : "original picture (" + it.w + " × " + it.h + ")";
		if (!navigator.clipboard || !window.ClipboardItem) { toast("This browser cannot copy pictures: use Download instead"); return; }
		navigator.clipboard.write([new ClipboardItem({ "image/png": pngOf(it, after) })]).then(function () { toast("Copied the " + what); }, function (e) { toast("Could not copy (" + (e && e.message || "refused") + "): use Download instead"); });
	}
	function cmpMenu(x, y, after) {
		var old = document.getElementById("up-cmenu"); if (old) old.remove();
		var it = C.it, m = document.createElement("div"); m.id = "up-cmenu"; m.className = "up-cmenu"; m.setAttribute("role", "menu");
		var rows = [[after ? "📋 Copy the upscaled picture" : "📋 Copy the original picture", function () { copyPic(it, after); }],
			[after ? "Copy the original instead" : "Copy the upscaled one instead", function () { copyPic(it, !after); }],
			[after ? "⬇ Download the upscaled picture" : "⬇ Download the upscaled picture", function () { ensureBlob(it).then(function (b) { download(b, it.out.name); }); }]];
		rows.forEach(function (r) { var b = document.createElement("button"); b.type = "button"; b.setAttribute("role", "menuitem"); b.textContent = r[0]; b.onclick = function () { m.remove(); r[1](); }; m.appendChild(b); });
		host().appendChild(m);
		m.style.left = Math.min(x, innerWidth - m.offsetWidth - 6) + "px"; m.style.top = Math.min(y, innerHeight - m.offsetHeight - 6) + "px"; m.firstChild.focus();
		function off(e) { if (e.type === "keydown" ? e.key === "Escape" : !m.contains(e.target)) { if (e.type === "keydown") e.stopPropagation(); m.remove(); document.removeEventListener("pointerdown", off, true); document.removeEventListener("keydown", off, true); } }
		setTimeout(function () { document.addEventListener("pointerdown", off, true); document.addEventListener("keydown", off, true); }, 0);
	}

	/* ---------- compare viewer ---------- */
	var C = { it: null, bm: null, z: 0, fit: true, ox: 0, oy: 0, split: 0.5, mode: "split" };
	function openCmp(it) {
		if (!it.out) return;
		Promise.all([it.canvas || createImageBitmap(it.out.blob), pic(it)]).then(function (r) {
			var bm = r[0], was = C.it; C.it = it; if (was !== it) dropPic(was); C.bm = bm; C.fit = true; C.split = 0.5; $("up-cmp-t").textContent = it.out.name + " · " + it.out.W + " × " + it.out.H;
			$("up-cmp").hidden = false; document.body.classList.add("up-cmping"); TP.hl = 0; paintTxp(); layoutCmp(); drawCmp();
		}, function () { toast("Could not show the result (out of memory?)"); });
	}
	function closeCmp() { $("up-cmp").hidden = true; document.body.classList.remove("up-cmping"); if (C.bm && C.bm.close) C.bm.close(); C.bm = null; var was = C.it; C.it = null; dropPic(was); TP.add = false; }
	function layoutCmp() {
		var st = $("up-cmp-stage"), cv = $("up-cmp-cv"), dpr = window.devicePixelRatio || 1;
		cv.width = Math.round(st.clientWidth * dpr); cv.height = Math.round(st.clientHeight * dpr); cv.style.width = st.clientWidth + "px"; cv.style.height = st.clientHeight + "px";
		if (C.fit && C.bm) { var W = C.mode === "side" ? cv.width / 2 : cv.width; C.z = Math.min(W / C.bm.width, cv.height / C.bm.height); C.ox = (W - C.bm.width * C.z) / 2; C.oy = (cv.height - C.bm.height * C.z) / 2; }
	}
	function drawCmp() {
		if (!C.bm) return; var cv = $("up-cmp-cv"), x = cv.getContext("2d"), W = cv.width, H = cv.height, bm = C.bm, it = C.it, dw = bm.width * C.z, dh = bm.height * C.z;
		x.clearRect(0, 0, W, H); x.imageSmoothingQuality = "high";
		var dpr = window.devicePixelRatio || 1, sharp = C.z >= 1.5;
		if (C.mode === "side") {
			var half = W / 2;
			x.save(); x.beginPath(); x.rect(0, 0, half - 1, H); x.clip(); x.imageSmoothingEnabled = !sharp; x.drawImage(it.bm, C.ox, C.oy, dw, dh); x.restore();
			x.save(); x.beginPath(); x.rect(half + 1, 0, half, H); x.clip(); x.imageSmoothingEnabled = !sharp; x.drawImage(bm, half + C.ox, C.oy, dw, dh); x.restore();
			x.fillStyle = "#fff"; x.fillRect(half - 1, 0, 2, H);
		} else {
			var sx = W * C.split;
			x.imageSmoothingEnabled = !sharp; x.drawImage(bm, C.ox, C.oy, dw, dh);
			x.save(); x.beginPath(); x.rect(0, 0, sx, H); x.clip(); x.imageSmoothingEnabled = true; x.drawImage(it.bm, C.ox, C.oy, dw, dh); x.restore();
			x.fillStyle = "#fff"; x.fillRect(sx - 1 * dpr, 0, 2 * dpr, H);
			x.beginPath(); x.arc(sx, H / 2, 16 * dpr, 0, 7); x.fill(); x.fillStyle = "#333"; x.font = (14 * dpr) + "px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("◀▶", sx, H / 2);
		}
		if (TP.on && it.labels && $("up-txp-box").checked) {   // the label boxes over the After picture
			var bx0 = C.mode === "side" ? W / 2 : 0, f = it.f * C.z;
			x.save(); if (C.mode === "side") { x.beginPath(); x.rect(W / 2, 0, W / 2, H); x.clip(); }
			it.labels.forEach(function (l) {
				var hot = l.id === TP.hl; x.lineWidth = (hot ? 2.5 : 1.2) * dpr; x.strokeStyle = !l.on ? "rgba(160,160,160,.7)" : hot ? "#facc15" : l.m ? "rgba(52,211,153,.9)" : "rgba(167,139,250,.9)";
				x.strokeRect(bx0 + C.ox + l.x * f - 2 * dpr, C.oy + l.y * f - 2 * dpr, l.w * f + 4 * dpr, l.h * f + 4 * dpr);
			});
			x.restore();
		}
		$("up-cmp-zv").textContent = Math.round(C.z * 100) + "%";
		document.querySelectorAll("#up-cmp [data-m]").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-m") === C.mode ? "true" : "false"); });
		$("up-cmp").querySelector(".up-cmp-l").textContent = C.mode === "side" ? "Before (plain resize)" : "◀ Before (plain resize)"; $("up-cmp").querySelector(".up-cmp-r").textContent = C.mode === "side" ? "After" : "After ▶";
	}
	function zoomAt(f, px, py) { var nz = Math.max(0.02, Math.min(16, C.z * f)); C.ox = px - (px - C.ox) * nz / C.z; C.oy = py - (py - C.oy) * nz / C.z; C.z = nz; C.fit = false; drawCmp(); }
	(function wireCmp() {
		var cv = $("up-cmp-cv"), drag = null, pts = {};
		function pos(e) { var r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1; return { x: (e.clientX - r.left) * d, y: (e.clientY - r.top) * d }; }
		cv.addEventListener("pointerdown", function (e) {
			cv.setPointerCapture(e.pointerId); pts[e.pointerId] = pos(e); var p = pos(e), ids = Object.keys(pts);
			if (ids.length === 2) { var a = pts[ids[0]], b = pts[ids[1]]; drag = { pinch: Math.hypot(a.x - b.x, a.y - b.y), z: C.z, ox: C.ox, oy: C.oy, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; return; }
			var near = C.mode === "split" && Math.abs(p.x - cv.width * C.split) < 26 * (window.devicePixelRatio || 1);
			drag = near && !TP.add ? { split: true } : { x: p.x, y: p.y, ox: C.ox, oy: C.oy, t0: performance.now() };
		});
		cv.addEventListener("pointermove", function (e) {
			var p = pos(e); if (pts[e.pointerId]) pts[e.pointerId] = p;
			if (!drag) { cv.style.cursor = C.mode === "split" && Math.abs(p.x - cv.width * C.split) < 26 * (window.devicePixelRatio || 1) ? "ew-resize" : "grab"; return; }
			if (drag.pinch) { var ids = Object.keys(pts); if (ids.length < 2) return; var a = pts[ids[0]], b = pts[ids[1]], d = Math.hypot(a.x - b.x, a.y - b.y), nz = Math.max(0.02, Math.min(16, drag.z * d / drag.pinch)); C.ox = drag.cx - (drag.cx - drag.ox) * nz / drag.z; C.oy = drag.cy - (drag.cy - drag.oy) * nz / drag.z; C.z = nz; C.fit = false; drawCmp(); return; }
			if (drag.split) { C.split = Math.max(0, Math.min(1, p.x / cv.width)); drawCmp(); return; }
			C.ox = drag.ox + p.x - drag.x; C.oy = drag.oy + p.y - drag.y; C.fit = false; drawCmp();
		});
		function up(e) {
			var p = pts[e.pointerId]; delete pts[e.pointerId];
			if (drag && p && drag.t0 != null && Math.hypot(p.x - drag.x, p.y - drag.y) < 6 * (window.devicePixelRatio || 1) && TP.on && C.it && C.it.base) clickPic(p);
			if (!Object.keys(pts).length) drag = null;
		}
		/* a click on the picture with the text list open: add a label there (Add mode) or pick the label under it */
		function clickPic(p) {
			var it = C.it, f = it.f * C.z, bx0 = C.mode === "side" ? cv.width / 2 : 0, ox = (p.x - bx0 - C.ox) / f, oy = (p.y - C.oy) / f;
			if (ox < 0 || oy < 0 || ox > it.w || oy > it.h) return;
			if (TP.add) {
				var hs = (it.labels || []).filter(function (l) { return !l.m; }).map(function (l) { return l.h; }).sort(function (a, b) { return a - b; }), h = hs.length ? hs[hs.length >> 1] : Math.max(8, it.h / 40);
				var l = { id: ++it.lseq, t: "Text", x: ox - h, y: oy - h / 2, w: h * 2, h: h, m: true, on: true, c: "#111111", conf: 100 };
				it.labels.push(l); TP.add = false; TP.hl = l.id; recompose(it);
				var li = $("up-txp-list").querySelector('li[data-id="' + l.id + '"] input[type=text]'); if (li) { li.focus(); li.select(); }
				return;
			}
			var hit = (it.labels || []).filter(function (l) { return ox >= l.x - 2 && ox <= l.x + l.w + 2 && oy >= l.y - 2 && oy <= l.y + l.h + 2; })[0];
			if (hit) { TP.hl = hit.id; drawCmp(); paintTxp(); var inp = $("up-txp-list").querySelector('li[data-id="' + hit.id + '"] input[type=text]'); if (inp) { inp.focus(); inp.scrollIntoView({ block: "nearest" }); } }
		}
		cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
		cv.addEventListener("wheel", function (e) { e.preventDefault(); var p = pos(e); zoomAt(Math.exp(-e.deltaY * 0.0015), p.x, p.y); }, { passive: false });
		cv.addEventListener("dblclick", function (e) { var p = pos(e); if (C.fit) zoomAt(1 / C.z, p.x, p.y); else { C.fit = true; layoutCmp(); drawCmp(); } });
		$("up-cmp").addEventListener("click", function (e) {
			var b = e.target.closest("button"); if (!b) return;
			if (b.hasAttribute("data-z")) { var z = b.getAttribute("data-z"); if (z === "fit") { C.fit = true; layoutCmp(); } else { var cvw = cv.width, cvh = cv.height; zoomAt(+z / C.z, cvw / 2, cvh / 2); } drawCmp(); }
			if (b.hasAttribute("data-m")) { C.mode = b.getAttribute("data-m"); C.fit = true; layoutCmp(); drawCmp(); }
		});
		/* right-click: the browser would copy the whole viewer canvas (both pictures cut at the slider); copy the picture that was clicked instead */
		cv.addEventListener("contextmenu", function (e) {
			if (!C.it) return; e.preventDefault();
			var p = pos(e), after = C.mode === "side" ? p.x >= cv.width / 2 : p.x >= cv.width * C.split;
			cmpMenu(e.clientX, e.clientY, after);
		});
		$("up-cmp-copy").onclick = function () { if (C.it) copyPic(C.it, true); };
		$("up-cmp-txt").onclick = function () { openTxp(!TP.on); };
		$("up-txp-x").onclick = function () { openTxp(false); };
		$("up-txp-add").onclick = function () { TP.add = !TP.add; paintTxp(); toast(TP.add ? "Click the picture where the text goes" : "Adding cancelled"); };
		$("up-txp-ocr").onclick = function () { var it = C.it; if (!it || !it.base) return; it.labels = null; readText(it).then(function () { status(""); recompose(it); }, function (e) { toast("Could not read the text: " + (e && e.message || e)); }); };
		$("up-txp-font").onchange = function () { S.font = this.value; $("up-font").value = S.font; save(); recompose(C.it); };
		$("up-txp-bold").onchange = function () { S.bold = this.checked; $("up-bold").checked = S.bold; save(); recompose(C.it); };
		$("up-txp-box").onchange = function () { drawCmp(); };
		$("up-txp-lv").onclick = function () { S.tlv = S.tlv === "list" ? "grid" : "list"; save(); $("up-txp-list").innerHTML = ""; paintTxp(); };
		$("up-cmp-x").onclick = closeCmp; $("up-cmp-rep").onclick = function () { if (C.it) openReport(C.it); }; $("up-cmp-dl").onclick = function () { var it = C.it; if (it) ensureBlob(it).then(function (b) { download(b, it.out.name); }); };
		document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("up-cmp").hidden) { e.stopImmediatePropagation(); closeCmp(); } }, true);
		window.addEventListener("resize", function () { if (!$("up-cmp").hidden) { layoutCmp(); drawCmp(); } });
	})();

	/* ---------- options ---------- */
	function seg(id, key, after) {
		var box = $(id);
		function paint() { box.querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-v") === String(S[key]) ? "true" : "false"); }); }
		box.addEventListener("click", function (e) { var b = e.target.closest("button[data-v]"); if (!b || running) return; S[key] = b.getAttribute("data-v"); paint(); save(); after && after(); changed(); });
		paint();
	}
	function changed() { items.forEach(drawItem); summary(); }
	function optsUi() {
		var m = U.MODES[S.mode]; $("up-mode-n").textContent = m.note + (m.ai ? " AI model: " + U.MODELS[m.model].name + "." : "");
		$("up-det-f").hidden = !m.ai; $("up-txo").hidden = S.txt !== "sharp"; $("up-w-box").hidden = S.scale !== "w"; $("up-q-box").hidden = !I.FORMATS[S.fmt].lossy;
	}
	seg("up-mode", "mode", optsUi); seg("up-scale", "scale", optsUi); seg("up-fmt", "fmt", optsUi); seg("up-txt", "txt", optsUi);
	$("up-font").value = S.font; $("up-bold").checked = !!S.bold;
	$("up-font").onchange = function () { S.font = this.value; save(); items.forEach(function (it) { if (it.base) recompose(it); }); };
	$("up-bold").onchange = function () { S.bold = this.checked; save(); items.forEach(function (it) { if (it.base) recompose(it); }); };
	$("up-w").value = S.w; $("up-w").addEventListener("change", function () { S.w = U.clampInt(this.value, 16, 16384); this.value = S.w; save(); changed(); });
	document.querySelectorAll("#up-w-box [data-w]").forEach(function (b) { b.onclick = function () { S.w = +b.getAttribute("data-w"); $("up-w").value = S.w; save(); changed(); }; });
	$("up-det").value = S.det; $("up-det-v").textContent = S.det; $("up-det").addEventListener("input", function () { S.det = +this.value; $("up-det-v").textContent = S.det; save(); changed(); });
	$("up-q").value = S.q; $("up-q-v").textContent = S.q; $("up-q").addEventListener("input", function () { S.q = +this.value; $("up-q-v").textContent = S.q; save(); changed(); });
	optsUi(); engNote();

	/* ---------- input ---------- */
	var drop = $("up-drop"), fi = $("up-file");
	$("up-pick").onclick = function (e) { e.stopPropagation(); fi.click(); };
	drop.addEventListener("click", function (e) { if (!e.target.closest("button")) fi.click(); });
	drop.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fi.click(); } });
	fi.addEventListener("change", function () { add(fi.files); fi.value = ""; });
	["dragenter", "dragover"].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add("is-over"); }); });
	["dragleave", "drop"].forEach(function (t) { drop.addEventListener(t, function () { drop.classList.remove("is-over"); }); });
	drop.addEventListener("drop", function (e) { e.preventDefault(); add(e.dataTransfer.files); });
	document.addEventListener("dragover", function (e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], "Files") >= 0) e.preventDefault(); });
	document.addEventListener("drop", function (e) { if (e.target.closest && e.target.closest("#up-drop")) return; if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); add(e.dataTransfer.files); } });
	document.addEventListener("paste", function (e) { if (e.target.closest && e.target.closest("input,textarea,[contenteditable]")) return; var fs = [].slice.call((e.clipboardData && e.clipboardData.files) || []); if (fs.length) { e.preventDefault(); add(fs); } });
	$("up-sample").onclick = function (e) { e.stopPropagation(); fetch("/upscale/img/sample.jpg").then(function (r) { return r.blob(); }).then(function (b) { add([new File([b], "sample.jpg", { type: "image/jpeg" })]); }).catch(function () { toast("Could not load the sample"); }); };
	$("up-go").onclick = function () { runQueue(); };
	$("up-stop").onclick = function () { stopReq = true; status("Stopping after this tile…"); };
	$("up-clear").onclick = function () { if (running) return; items.slice().forEach(function (it) { act(it, "rm"); }); status(""); };
	$("up-zip").onclick = function () {
		var done = items.filter(function (x) { return x.status === "done" && x.out; }); if (!done.length) return;
		if (done.length === 1) { download(done[0].out.blob, done[0].out.name); return; }
		var used = {}; Promise.all(done.map(function (it) { return it.out.blob.arrayBuffer().then(function (b) { var nm = I.uniqueName(it.out.name, used); return { name: nm, data: new Uint8Array(b) }; }); })).then(function (files) { download(new Blob([I.zipStore(files)], { type: "application/zip" }), "upscaled.zip"); });
	};
	window.addEventListener("beforeunload", function (e) { if (running) { e.preventDefault(); e.returnValue = ""; } });
	if (I && I.handoffReceive) I.handoffReceive().then(function (fs) { if (fs.length) add(fs); });
	/* web page only (the apps' build leaves these parts out): before / after example, Fill window / Full screen */
	if ($("up-demo-x")) $("up-demo-x").addEventListener("input", function () { $("up-demo-p").style.setProperty("--x", this.value + "%"); });
	if (window.MESPanel && $("up-viewbar")) MESPanel.add($("up-all"), { bar: $("up-viewbar"), step: false });
	window.MESUpscaleDebug = { items: function () { return items; }, run: runQueue, add: add, S: S, provider: function () { return provider; } };
})();
