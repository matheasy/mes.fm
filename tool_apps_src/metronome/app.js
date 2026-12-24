/* MES Metronome (mes.fm/metronome). When clicks fall = MESMetro (lib.js), page helpers + sound = MESKitM (music-kit/kit.js).
   A worker wakes the scheduler, which hands clicks to the audio clock a little ahead of time; the picture reads the same clock. */
(function () {
	"use strict";
	var T = window.MESMetro, K = window.MESKitM, root = document.getElementById("mm"); if (!T || !K || !root) return;
	var $ = K.$, DEF = { b: 100, s: "4-4", g: false, a: "", d: "1", w: 50, p: 0, snd: "wood", view: "pend", cin: false, tr: false, t0: 80, t1: 120, t2: 5, t3: 4, gap: false, g0: 2, g1: 2, end: false, e0: 10, list: [] };
	var st = K.store("mes-metronome:v1", DEF, ["b", "s", "g", "a", "d", "w", "p", "snd"]), S = st.S;
	function fix() { S.b = T.bpm(S.b); if (!T.sig(S.s)) S.s = "4-4"; S.d = T.sub(S.d).id; S.w = Math.round(T.clamp(S.w, 50, 75)); S.p = Math.round(T.clamp(S.p, 0, 9)); if (S.p === 1) S.p = 0; if (!T.SOUNDS.some(function (x) { return x[0] === S.snd; })) S.snd = "wood"; if (["pend", "wheel", "flash"].indexOf(S.view) < 0) S.view = "pend"; S.list = S.list.filter(function (x) { return x && typeof x.n === "string" && x.q; }).slice(0, 500); }
	fix(); var acc = T.fitAccents(S.a.split("").map(Number), S.s, S.g);
	function live() { var o = { bpm: S.b, accents: acc, sub: S.d, swing: S.w, poly: S.p, countIn: S.cin }; if (S.tr) o.train = { from: T.bpm(S.t0), to: T.bpm(S.t1), step: T.clamp(S.t2, 1, 50), every: Math.round(T.clamp(S.t3, 1, 64)) }; if (S.gap) o.gap = { play: Math.round(T.clamp(S.g0, 1, 32)), hush: Math.round(T.clamp(S.g1, 1, 32)) }; return o; }

	/* ---------- player ---------- */
	var on = false, cur = null, seen = [], played = [], bufs = {}, bufKind = "", t0 = 0, waker = null, now = null, nextEv = null, seed = 0;
	function sounds() { var ac = K.ac(); if (bufKind === S.snd + ac.sampleRate) return; bufKind = S.snd + ac.sampleRate; ["hi", "mid", "lo", "sub", "poly"].forEach(function (p) { bufs[p] = K.buffer(T.sound(S.snd, p, ac.sampleRate)); }); }
	function wake(go) {
		if (!waker) { try { var w = new Worker(URL.createObjectURL(new Blob(["var t=0;onmessage=function(e){clearInterval(t);if(e.data)t=setInterval(function(){postMessage(0)},25)}"], { type: "text/javascript" }))); w.onmessage = tick; w.onerror = function () { waker = timer(); if (on) waker.postMessage(1); }; waker = w; } catch (e) { waker = timer(); } }
		waker.postMessage(go ? 1 : 0);
	}
	function timer() { var t = 0; return { postMessage: function (g) { clearInterval(t); if (g) t = setInterval(tick, 25); } }; }
	function tick() {
		if (!on) return; var ac = K.ac(), t = ac.currentTime, far = t + (document.hidden ? 1.6 : 0.12), L = live(), n = 0;
		if (ac.state !== "running") { ac.resume(); return; }
		while (n++ < 400) {
			if (!nextEv) nextEv = T.next(cur, L); if (nextEv.t > far) break;
			var e = nextEv; nextEv = null; seen.push(e); if (e.t < t - 0.03 || !e.lv || e.hush) continue;   // too late (the computer slept): skip it, keep the count
			var s = ac.createBufferSource(); s.buffer = bufs[T.part(e)]; s.connect(K.out()); s.start(Math.max(e.t, t)); played.push({ s: s, t: e.t });
		}
		while (played.length && played[0].t < t - 1) played.shift(); while (seen.length > 2 && seen[1].t < t - 0.4) seen.shift();
		if (S.end && t - t0 > S.e0 * 60) { stop(); say("Done: " + S.e0 + (S.e0 === 1 ? " minute" : " minutes") + " of practice."); }
	}
	function start() {
		var ac = K.audio(); if (!ac) return; sounds(); on = true; t0 = ac.currentTime + 0.12; cur = T.make(t0, live()); nextEv = null; seen = []; played = []; now = null; wake(true); tick(); K.awake(true); btn(); loop();
		if ("mediaSession" in navigator) { try { navigator.mediaSession.metadata = new MediaMetadata({ title: "Metronome", artist: "mes.fm" }); navigator.mediaSession.playbackState = "playing"; navigator.mediaSession.setActionHandler("pause", stop); navigator.mediaSession.setActionHandler("play", function () { if (!on) start(); }); } catch (e) { /* not here */ } }
	}
	function stop() { if (!on) return; var t = K.ac().currentTime; on = false; wake(false); played.forEach(function (p) { if (p.t > t) try { p.s.stop(); } catch (e) { /* ended */ } }); played = []; now = null; K.awake(false); btn(); paintBeat(-1); draw(); say(""); try { navigator.mediaSession.playbackState = "paused"; } catch (e) { /* not here */ } paintNum(); }
	function btn() { var b = $("mm-start"); b.textContent = on ? "■ Stop" : "▶ Start"; b.setAttribute("aria-pressed", on ? "true" : "false"); }
	/* a change of tempo or bar: the click already worked out but not yet handed over is worked out again */
	function retake() { if (!on) return; var c = snap; if (nextEv && c) { cur = JSON.parse(c); nextEv = null; } }
	var snap = null, rawNext = T.next; T.next = function (c, L) { snap = JSON.stringify(c); return rawNext(c, L); };
	/* one step per beat of real time, 2 clicks heard together do not matter */
	function where() {
		var ac = K.ac(); if (!on || !ac) return null; var t = ac.currentTime - (ac.outputLatency > 0 && ac.outputLatency < 0.5 ? ac.outputLatency : ac.baseLatency || 0), e = null, b = null, i;
		for (i = 0; i < seen.length; i++) if (seen[i].t <= t) { e = seen[i]; if (e.kind === "beat") b = e; } if (!e) return null;
		var f = e.f + (t - e.t) / (e.beats * e.dur); return { e: e, f: Math.min(f, 1), beat: Math.min(e.beats - 1, Math.floor(Math.min(f, 0.99999) * e.beats + 1e-6)), ph: (f * e.beats) % 1, bar: e.bar, hit: b && t - b.t < 0.09 ? b : null, hush: e.hush, count: e.count, bpm: e.bpm, since: b ? t - b.t : 9, n: e.beats, t: t };
	}

	/* ---------- picture ---------- */
	var cv = $("mm-c"), raf = 0, geo = {}, lastB = -2;
	function loop() { cancelAnimationFrame(raf); raf = requestAnimationFrame(function () { if (!on) return; now = where(); draw(); if (now) { paintBeat(now.beat); info(); } loop(); }); }
	function C(v) { return K.col(root, v); }
	function draw() {
		var w = cv.clientWidth, h = cv.clientHeight, d = Math.min(3, window.devicePixelRatio || 1); if (!w || !h) return; if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
		var c = cv.getContext("2d"), P = { ink: C("--mu-ink"), mut: C("--mu-mut"), line: C("--mu-line"), acc: C("--accent"), card: C("--mu-card"), on: C("--mu-on"), blue: C("--mu-third") }; c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h);
		var glow = now && now.since < 0.13 && !now.hush ? 1 - now.since / 0.13 : 0, lv = now ? acc[now.beat] : 0; if (now && now.count) lv = 1;
		$("mm-flash").style.opacity = S.view === "flash" && glow && lv ? (K.reduced ? 0.18 : 0.12 + 0.18 * lv) * (K.reduced ? 1 : glow) : 0;
		if (S.view === "wheel") wheel(c, w, h, P, glow); else if (S.view === "flash") big(c, w, h, P); else pend(c, w, h, P, glow);
		if (now && (now.hush || now.count)) { c.font = "700 15px sans-serif"; c.textAlign = "center"; c.fillStyle = P.acc; c.fillText(now.count ? "Get ready" : "Silent bar: keep going", w / 2, 18); }
	}
	/* wind-up metronome: the weight sits higher for slow speeds and can be dragged */
	function pend(c, w, h, P, glow) {
		var px = w / 2, py = h - 16, L = Math.min(h - 34, w * 0.62), A = Math.min(0.5, Math.asin(Math.min(1, (w / 2 - 22) / L))), k = now ? (now.bar + 1) * now.n + now.beat : 0, a = now ? A * Math.cos(Math.PI * now.ph) * (k % 2 ? -1 : 1) : 0, b = now ? now.bpm : S.b, r = wr(b), x = function (q) { return px + Math.sin(a) * L * q; }, y = function (q) { return py - Math.cos(a) * L * q; };
		c.strokeStyle = P.line; c.lineWidth = 2; c.beginPath(); c.arc(px, py, L, -Math.PI / 2 - A, -Math.PI / 2 + A); c.stroke(); [-A, A].forEach(function (q, i) { var hit = glow && Math.sign(a) === Math.sign(q); c.beginPath(); c.arc(px + Math.sin(q) * L, py - Math.cos(q) * L, hit ? 9 : 5, 0, 7); c.fillStyle = hit ? P.acc : P.line; c.fill(); });
		if (!now) { c.fillStyle = P.mut; c.font = "12px sans-serif"; c.textAlign = "left"; [40, 60, 80, 100, 120, 160, 200, 300].forEach(function (q) { var yy = py - L * wr(q); c.fillRect(px + 9, yy, 7, 1); c.fillText(q, px + 20, yy + 4); }); }
		c.strokeStyle = P.ink; c.lineWidth = 4; c.lineCap = "round"; c.beginPath(); c.moveTo(px, py); c.lineTo(x(1), y(1)); c.stroke(); c.beginPath(); c.arc(px, py, 9, 0, 7); c.fillStyle = P.ink; c.fill();
		c.save(); c.translate(x(r), y(r)); c.rotate(a); c.beginPath(); c.moveTo(-19, -12); c.lineTo(19, -12); c.lineTo(12, 13); c.lineTo(-12, 13); c.closePath(); c.fillStyle = P.acc; c.fill(); c.restore(); geo = { px: px, py: py, L: L, wx: x(r), wy: y(r) };
	}
	function wr(b) { return 0.94 - 0.72 * Math.log(b / 20) / Math.log(15); } function wrInv(r) { return T.bpm(Math.round(20 * Math.pow(15, (0.94 - r) / 0.72))); }
	/* one bar as a circle: outer dots = beats (press them), inner shape = the second rhythm */
	function wheel(c, w, h, P, glow) {
		var cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 24, n = acc.length, i, an = function (f) { return f * 2 * Math.PI - Math.PI / 2; }, X = function (f, r) { return cx + Math.cos(an(f)) * r; }, Y = function (f, r) { return cy + Math.sin(an(f)) * r; }; geo = { cx: cx, cy: cy, R: R };
		c.strokeStyle = P.line; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.stroke();
		function poly(m, r, col) { if (m < 2) return; c.beginPath(); for (var j = 0; j < m; j++) c.lineTo(X(j / m, r), Y(j / m, r)); c.closePath(); c.strokeStyle = col; c.globalAlpha = 0.55; c.stroke(); c.globalAlpha = 1; } poly(n, R, P.acc); if (S.p > 1) poly(S.p, R * 0.66, P.blue);
		var at = T.subTimes(S.d, S.w); for (i = 0; i < n; i++) at.forEach(function (q) { c.beginPath(); c.arc(X((i + q) / n, R), Y((i + q) / n, R), 3.5, 0, 7); c.fillStyle = P.mut; c.fill(); });
		if (now) { c.strokeStyle = P.ink; c.lineWidth = 3; c.lineCap = "round"; c.beginPath(); c.moveTo(cx, cy); c.lineTo(X(now.f, R - 4), Y(now.f, R - 4)); c.stroke(); }
		for (i = 0; i < n; i++) { var r = [7, 9, 12, 16][acc[i]] + (glow && now.beat === i ? 5 : 0); c.beginPath(); c.arc(X(i / n, R), Y(i / n, R), r, 0, 7); c.fillStyle = acc[i] ? P.acc : P.card; c.fill(); c.lineWidth = 2; c.strokeStyle = acc[i] ? P.acc : P.mut; c.stroke(); if (n <= 12) { c.fillStyle = acc[i] ? P.on : P.mut; c.font = "700 " + (acc[i] > 1 ? 13 : 11) + "px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; if (r > 8) c.fillText(i + 1, X(i / n, R), Y(i / n, R) + 0.5); c.textBaseline = "alphabetic"; } }
		if (S.p > 1) for (i = 0; i < S.p; i++) { var hit = now && Math.abs(now.f - i / S.p) * n * now.e.dur < 0.1 && now.f >= i / S.p; c.beginPath(); c.arc(X(i / S.p, R * 0.66), Y(i / S.p, R * 0.66), hit ? 11 : 7, 0, 7); c.fillStyle = P.blue; c.fill(); }
	}
	function big(c, w, h, P) { var s = Math.min(h * 0.92, w * 0.5), k = now ? now.beat + 1 : S.b; c.fillStyle = now && now.beat === 0 ? P.acc : P.ink; c.font = "800 " + (now ? s : s * 0.5) + "px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(k, w / 2, h / 2 + s * 0.04); c.textBaseline = "alphabetic"; }
	var drag = false;
	cv.addEventListener("pointerdown", function (e) {
		var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
		if (S.view === "wheel") { var best = -1, bd = 26; acc.forEach(function (_, i) { var a = i / acc.length * 2 * Math.PI - Math.PI / 2, d = Math.hypot(x - geo.cx - Math.cos(a) * geo.R, y - geo.cy - Math.sin(a) * geo.R); if (d < bd) { bd = d; best = i; } }); if (best >= 0) cycle(best); return; }
		if (S.view !== "pend" || Math.hypot(x - geo.wx, y - geo.wy) > 48) return; drag = true; cv.setPointerCapture(e.pointerId); e.preventDefault();
	});
	cv.addEventListener("pointermove", function (e) { var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; if (drag) { setB(wrInv(K.clamp(Math.hypot(x - geo.px, y - geo.py) / geo.L, 0.22, 0.94))); return; } cv.style.cursor = S.view === "pend" && Math.hypot(x - geo.wx, y - geo.wy) < 30 ? "grab" : S.view === "wheel" ? "pointer" : ""; });
	["pointerup", "pointercancel"].forEach(function (n) { cv.addEventListener(n, function () { drag = false; }); });
	cv.addEventListener("touchstart", function (e) { var t = e.touches[0], r = cv.getBoundingClientRect(); if (S.view === "pend" && Math.hypot(t.clientX - r.left - geo.wx, t.clientY - r.top - geo.wy) < 48) e.preventDefault(); }, { passive: false });   // dragging the weight must not scroll the page

	/* ---------- beats and numbers ---------- */
	var LV = ["silent", "normal", "medium", "strong"];
	function beats() { $("mm-beats").innerHTML = acc.map(function (a, i) { return '<button type="button" class="mm-beat" data-i="' + i + '" data-lv="' + a + '" aria-label="Beat ' + (i + 1) + ": " + LV[a] + '" title="' + LV[a] + '"><i></i><span>' + (i + 1) + "</span></button>"; }).join(""); lastB = -2; }
	function cycle(i) { acc[i] = [3, 0, 1, 2][acc[i]]; S.a = acc.join(""); var b = $("mm-beats").children[i]; b.dataset.lv = acc[i]; b.title = LV[acc[i]]; b.setAttribute("aria-label", "Beat " + (i + 1) + ": " + LV[acc[i]]); changed(); }
	$("mm-beats").addEventListener("click", function (e) { var b = e.target.closest(".mm-beat"); if (b) cycle(+b.dataset.i); });
	function paintBeat(i) { if (i === lastB) return; lastB = i; [].forEach.call($("mm-beats").children, function (b, k) { b.classList.toggle("on", k === i); }); }
	function info() { if (S.tr && now.bpm !== shown) paintNum(now.bpm); var s = Math.max(0, Math.floor(now.t - t0)), m = "Bar " + Math.max(1, now.bar + 1) + " · " + Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); if (now.bar !== info.b || s !== info.s) { info.b = now.bar; info.s = s; if (!now.count) $("mm-say").textContent = m; } }
	$("mm-say").setAttribute("aria-live", "off"); function say(t) { $("mm-say").textContent = t; }
	var shown = 0; function paintNum(b) { if (b == null) b = S.b; shown = b; var i = $("mm-bpm"), n = T.tempoName(b); if (document.activeElement !== i) i.value = b; $("mm-sl").value = b; $("mm-name").textContent = n.name + ", " + n.say; }
	function setB(b, quiet) { S.b = T.bpm(b); if (S.tr && on) { S.tr = false; $("mm-tr").checked = false; K.toast("Getting faster is switched off: you set the speed"); } changed(quiet); }
	function changed() { if (!$("mm-tr").checked || !on) paintNum(); retake(); $("mm-swbox").hidden = !T.sub(S.d).sw; $("mm-swv").textContent = S.w === 50 ? "none, even" : S.w + "%" + (S.w === 67 ? ", shuffle" : ""); $("mm-swing").value = S.w; $("mm-bigw").hidden = !T.canBig(S.s); $("mm-big").checked = S.g; $("mm-sig").value = S.s; $("mm-poly").value = S.p;
		$("mm-polys").textContent = S.p ? S.p + " even clicks over the " + acc.length + (acc.length === 1 ? " beat" : " beats") + " of each bar. The Wheel shows both." : "Adds a second, evenly spread click, for example 3 against 2."; ["tr", "gap"].forEach(function (k) { $("mm-" + k).checked = S[k]; $("mm-" + k + "b").hidden = !S[k]; }); $("mm-cin").checked = S.cin; $("mm-end").checked = S.end; [vS, dS, sS].forEach(function (x) { x.paint(); }); if (!on) draw(); st.save(); }

	/* ---------- controls ---------- */
	$("mm-sig").innerHTML = T.SIGS.map(function (s) { return '<option value="' + s.id + '" data-search="' + s.say + '">' + s.id.replace("-", "/") + " · " + s.say + "</option>"; }).join(""); if (!T.SIGS.some(function (s) { return s.id === S.s; })) $("mm-sig").insertAdjacentHTML("beforeend", '<option value="' + S.s + '">' + S.s.replace("-", "/") + "</option>");
	$("mm-poly").innerHTML = '<option value="0">None</option>' + [2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return '<option value="' + n + '">' + n + " per bar</option>"; }).join("");
	var vS = K.choice($("mm-view"), [["pend", "Pendulum"], ["wheel", "Wheel"], ["flash", "Big number"]], function () { return S.view; }, function (v) { S.view = v; changed(); draw(); }), dS = K.choice($("mm-sub"), T.SUBS.map(function (s) { return [s.id, s.name, s.say]; }), function () { return S.d; }, function (v) { S.d = v; changed(); }), sS = K.choice($("mm-snd"), T.SOUNDS, function () { return S.snd; }, function (v) { S.snd = v; if (K.audio()) { sounds(); if (!on) { var s = K.ac().createBufferSource(); s.buffer = bufs.hi; s.connect(K.out()); s.start(); } } changed(); });
	function bar() { acc = T.accents(S.s, S.g); S.a = ""; beats(); if (on && cur.bar < 0) { stop(); start(); } changed(); }
	$("mm-sig").addEventListener("change", function () { S.s = this.value; S.g = T.canBig(S.s); if (S.g && S.d === "1") S.d = "3"; else if (!S.g && S.d === "3") S.d = "1"; bar(); }); $("mm-big").addEventListener("change", function () { S.g = this.checked; S.d = S.g ? "3" : "1"; bar(); });
	$("mm-swing").addEventListener("input", function () { S.w = +this.value; changed(); }); $("mm-sl").addEventListener("input", function () { setB(+this.value); }); $("mm-poly").addEventListener("change", function () { S.p = +this.value; if (S.p && S.view === "pend") S.view = "wheel"; changed(); });
	$("mm-bpm").addEventListener("input", function () { var v = parseFloat(this.value.replace(",", ".")); if (v >= T.MIN && v <= T.MAX) setB(v); }); $("mm-bpm").addEventListener("blur", function () { paintNum(); }); $("mm-bpm").addEventListener("focus", function () { this.select(); }); $("mm-bpm").addEventListener("keydown", function (e) { if (e.key === "Enter") this.blur(); });
	var hold = 0; [].forEach.call(root.querySelectorAll(".mm-step"), function (b) { var d = +b.dataset.d; b.addEventListener("click", function () { setB(S.b + d); }); b.addEventListener("pointerdown", function () { clearTimeout(hold); hold = setTimeout(function rep() { setB(S.b + d); hold = setTimeout(rep, 90); }, 450); }); ["pointerup", "pointerleave", "pointercancel"].forEach(function (n) { b.addEventListener(n, function () { clearTimeout(hold); }); }); });
	var taps = []; function tap(ts) { taps.push(ts || performance.now()); if (taps.length > 30) taps.shift(); var b = T.tap(taps); if (b) setB(Math.round(b)); $("mm-tap").classList.add("mm-hit"); say(b ? "" : "Keep tapping…"); }
	$("mm-tap").addEventListener("pointerdown", function (e) { e.preventDefault(); this.focus({ preventScroll: true }); tap(e.timeStamp); }); $("mm-tap").addEventListener("click", function (e) { if (e.detail === 0) tap(); });
	$("mm-start").addEventListener("click", function () { if (on) stop(); else start(); });
	$("mm-cin").addEventListener("change", function () { S.cin = this.checked; changed(); }); $("mm-end").addEventListener("change", function () { S.end = this.checked; changed(); }); $("mm-gap").addEventListener("change", function () { S.gap = this.checked; changed(); });
	$("mm-tr").addEventListener("change", function () { S.tr = this.checked; if (S.tr) { S.t0 = Math.round(S.b); if (S.t1 <= S.t0) S.t1 = Math.min(300, S.t0 + 40); nums(); } if (on) { stop(); start(); } changed(); });
	var NUM = { t0: [20, 300], t1: [20, 300], t2: [1, 50], t3: [1, 64], g0: [1, 32], g1: [1, 32], e0: [1, 180] }; function nums() { for (var k in NUM) $("mm-" + k).value = S[k]; } Object.keys(NUM).forEach(function (k) { var i = $("mm-" + k), g = function (e) { var v = parseFloat(i.value); if (isFinite(v)) { S[k] = K.clamp(Math.round(v), NUM[k][0], NUM[k][1]); changed(); } if (e.type === "change") i.value = S[k]; }; i.addEventListener("input", g); i.addEventListener("change", g); i.addEventListener("click", function (e) { e.preventDefault(); }); });
	/* saved tempos */
	function list() { var q = $("mm-find").value.trim().toLowerCase(); $("mm-find").hidden = S.list.length < 10; $("mm-list").innerHTML = S.list.map(function (x, i) { return q && x.n.toLowerCase().indexOf(q) < 0 ? "" : '<div class="mm-it"><button type="button" data-i="' + i + '">' + K.esc(x.n) + " · " + (+x.q.b || 0) + " · " + K.esc(String(x.q.s).replace("-", "/")) + '</button><button type="button" data-x="' + i + '" aria-label="Remove ' + K.esc(x.n) + '">✕</button></div>'; }).join(""); }
	$("mm-save").addEventListener("click", function () { var n = $("mm-sname").value.trim() || S.b + " beats per minute", q = {}; ["b", "s", "g", "d", "w", "p", "snd"].forEach(function (k) { q[k] = S[k]; }); q.a = acc.join(""); S.list = S.list.filter(function (x) { return x.n !== n; }); S.list.unshift({ n: n, q: q }); $("mm-sname").value = ""; list(); st.save(); K.toast("Saved on this device"); }); $("mm-sname").addEventListener("keydown", function (e) { if (e.key === "Enter") $("mm-save").click(); }); $("mm-find").addEventListener("input", list);
	$("mm-list").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; if (b.dataset.x) { S.list.splice(+b.dataset.x, 1); list(); st.save(); return; } var q = S.list[+b.dataset.i].q; for (var k in q) if (k in DEF) S[k] = q[k]; load(); });
	function load() { fix(); acc = T.fitAccents(String(S.a).split("").map(Number), S.s, S.g); if (on) { S.tr = false; sounds(); } beats(); changed(); }
	$("mm-link").addEventListener("click", function () { K.copy(st.link(), "Link copied: it opens this beat"); }); $("mm-reset").addEventListener("click", function () { for (var k in DEF) if (k !== "list" && k !== "view") S[k] = DEF[k]; nums(); load(); });
	$("mm-names").innerHTML = T.NAMES.map(function (n, i) { var a = i ? T.NAMES[i - 1][0] : 20, b = i === T.NAMES.length - 1 ? 300 : n[0], m = [30, 50, 63, 72, 92, 112, 138, 168, 184, 220][i]; return "<tr><td>" + n[1] + "</td><td><button type='button' data-b='" + m + "'>" + a + " to " + b + "</button></td><td>" + n[2] + "</td></tr>"; }).join(""); $("mm-names").addEventListener("click", function (e) { var b = e.target.closest("[data-b]"); if (b) { setB(+b.dataset.b); $("mm-app").scrollIntoView({ block: "start", behavior: K.reduced ? "auto" : "smooth" }); } });
	document.addEventListener("keydown", function (e) {
		if (e.ctrlKey || e.metaKey || e.altKey || K.typing(e) || document.querySelector("#mes-search:not([hidden]) input:focus")) return; var t = e.target, k = e.key;
		if (k === " " && !e.repeat) { if (t.closest && t.closest("button, a, summary, input") && t.id !== "mm-start" && t.id !== "mm-tap") return; e.preventDefault(); if (on) stop(); else start(); }
		else if (k === "t" || k === "T") { if (!e.repeat) tap(e.timeStamp); } else if ((k === "ArrowUp" || k === "ArrowDown") && (!t.closest || !t.closest("select, [role=listbox], input[type=range]"))) { e.preventDefault(); setB(S.b + (k === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 10 : 1)); }
	});
	document.addEventListener("keyup", function (e) { if (e.key === " " && (e.target.id === "mm-start" || e.target.id === "mm-tap")) e.preventDefault(); });
	document.addEventListener("visibilitychange", function () { if (on) tick(); }); window.addEventListener("pagehide", function () { stop(); });

	K.volume($("mm-vol")); K.help($("mm-helpb"), $("mm-help"), "mes-metronome:help"); nums(); beats(); list(); changed(); K.panel($("mm-app"), $("mm-bar"), $("mm-stage"), draw); K.onTheme(draw); if (window.ResizeObserver) new ResizeObserver(draw).observe(cv); if (window.MESSelect) MESSelect.auto($("mm-app"), 10);
	window.MESMetroDebug = { S: S, start: start, stop: stop, tick: tick, where: where, seen: function () { return seen; }, frame: function (o) { now = o || where(); draw(); if (now) paintBeat(now.beat); }, on: function () { return on; } };
})();
