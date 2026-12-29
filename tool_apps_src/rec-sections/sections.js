/* Recording in sections (window.MESSections): pause, "New section", record one section again, delete one, undo. Sound only.
 * A js_parts file of audio, narration, audiobook and video (the picture recorders /notes and /record have their own: notes/recs.js).
 * Tests: node tool_apps_src/rec-sections-tests.js. Notes: claude-notes/rec-sections.md.
 *  - take(rate)        the pure part: every section keeps its own pieces of sound, so changing one can never touch another
 *  - mic(source, o)    records from a MediaStream or an AudioNode (AudioWorklet, else ScriptProcessor) -> Promise of a controller
 *  - pieces(NR, o)     the same controller for a recorder that can only start and stop (the phone app): one file per stretch
 *  - bar(el, C, o)     the buttons and the list of sections for a controller
 * Controller: pause() resume() toggle() next() redo(i) drop(i) clear() undo() stop() -> Promise of take.result(); paused, secs(), level(), on(fn) */
(function (root) {
	"use strict";
	var TAIL = 200;   // ms: sound reaches the page 0.1 to 0.2 s late, so a press acts a moment later and the last word stays whole

	/* ---------- the pure part ---------- */
	function take(rate) {
		var T = { rate: rate, secs: [fresh()], at: 0, gone: null };
		function fresh() { return { ch: [], n: 0, pz: [] }; }
		function last() { return T.secs.length - 1; }
		function toEnd() { if (T.secs[last()].n) T.secs.push(fresh()); T.at = last(); }
		// x = a Float32Array, or {n, ...} for a stretch that is still in a file (see pieces)
		T.push = function (x) { var s = T.secs[T.at], n = x.n || x.length || 0; if (!n) return; s.ch.push(x); s.n += n; };
		T.len = function () { return T.secs.reduce(function (n, s) { return n + s.n; }, 0); };
		T.before = function (i) { return T.secs.slice(0, i).reduce(function (n, s) { return n + s.n; }, 0); };
		T.pause = function () { var s = T.secs[T.at]; if (s.n && s.pz[s.pz.length - 1] !== s.n) s.pz.push(s.n); };
		T.next = function () { if (!T.secs[T.at].n && T.at === last()) return false; toEnd(); return true; };
		// record section i again: it is emptied and the sound goes there until the next "New section"
		T.redo = function (i) { if (i == null) i = T.at; var s = T.secs[i]; if (!s || !s.n) return false; T.gone = { k: "redo", s: s }; T.secs[i] = fresh(); T.gone.now = T.secs[i]; T.at = i; return true; };
		T.drop = function (i) {
			var s = T.secs[i]; if (!s || !s.n) return false; var here = i === T.at; T.gone = { k: "drop", s: s, i: i }; T.secs.splice(i, 1);
			if (here || !T.secs.length) { if (!T.secs.length) T.secs.push(fresh()); toEnd(); } else if (i < T.at) T.at--;
			return true;
		};
		// everything away, back to an empty first section (undo works here too)
		T.clear = function () { if (!T.len()) return false; T.gone = { k: "all", secs: T.secs }; T.secs = [fresh()]; T.at = 0; return true; };
		// brings back what the last redo / delete took away; after a redo the two versions change places
		T.undo = function () {
			var g = T.gone, i; if (!g) return false; T.gone = null;
			if (g.k === "all") { var nw = T.secs; T.secs = g.secs; if (nw.some(function (x) { return x.n; })) T.gone = { k: "all", secs: nw }; toEnd(); return true; }
			if (g.k === "drop") { i = Math.min(g.i, T.secs.length); T.secs.splice(i, 0, g.s); if (i <= T.at) T.at++; return true; }
			i = T.secs.indexOf(g.now); if (i < 0) { T.secs.splice(T.at, 0, g.s); T.at++; return true; }
			T.secs[i] = g.s; if (g.now.n) T.gone = { k: "redo", s: g.now, now: g.s }; if (T.at === i) toEnd(); return true;
		};
		// the last n samples up to where it records now, as the pieces they are in: [{x, from, n}] (for "Listen")
		T.tail = function (n) { var out = [], i, k, c, m; for (i = T.at; i >= 0 && n > 0; i--) for (k = T.secs[i].ch.length - 1; k >= 0 && n > 0; k--) { c = T.secs[i].ch[k]; m = c.n || c.length; out.unshift({ x: c, from: Math.max(0, m - n), n: Math.min(m, n) }); n -= m; } return out; };
		// -> {pcm, rate, secs: [{from, to}], pz: [..]} in samples; empty sections are left out
		T.result = function () {
			var pcm = new Float32Array(T.len()), at = 0, secs = [], pz = [];
			T.secs.forEach(function (s) { if (!s.n) return; var a = at; s.ch.forEach(function (c) { pcm.set(c, at); at += c.length; }); s.pz.forEach(function (p) { if (p < s.n) pz.push(a + p); }); secs.push({ from: a, to: at }); });
			return { pcm: pcm, rate: T.rate, secs: secs, pz: pz };
		};
		return T;
	}

	/* ---------- the controllers ---------- */
	function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
	function control(T, o) {
		var C = { take: T, paused: false, over: false }, fns = [], chain = Promise.resolve();
		C.on = function (f) { fns.push(f); return C; };
		C.emit = function (what) { fns.forEach(function (f) { try { f(what); } catch (e) { setTimeout(function () { throw e; }, 0); } }); };
		// one thing at a time, in the order of the presses
		C.go = function (fn, what) { chain = chain.then(function () { if (!C.over) return fn(); }).then(function (r) { C.emit(what); return r; }); var p = chain; chain = chain.catch(function () { /* told to the caller */ }); return p; };
		C.toggle = function () { return C.paused ? C.resume() : C.pause(); };
		C.secs = function () { return T.len() / T.rate; };
		C.level = function () { return 0; };
		// what is recorded so far (the last `secs` seconds of it), paused -> Promise of a Float32Array
		C.peek = function (secs) {
			return C.pause().then(function () { return Promise.all(T.tail(Math.round(secs * T.rate)).map(function (p) { return p.x.buf === undefined || p.x.buffer ? p.x.subarray(p.from) : o.decode(p.x.buf.slice ? p.x.buf.slice(0) : p.x.buf); })); }).then(function (l) {
				var out = new Float32Array(l.reduce(function (n, x) { return n + x.length; }, 0)), at = 0; l.forEach(function (x) { out.set(x, at); at += x.length; }); return out;
			});
		};
		if (o && o.on) C.on(o.on);
		return C;
	}
	var WORK = "class R extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(2048);this.n=0}process(i){const c=i[0];if(c&&c.length){const l=c[0].length;for(let k=0;k<l;k++){let v=0;for(let j=0;j<c.length;j++)v+=c[j][k];this.b[this.n++]=v/c.length;if(this.n===2048){this.port.postMessage(this.b,[this.b.buffer]);this.b=new Float32Array(2048);this.n=0}}}return true}}registerProcessor('mes-sections',R)";
	function tap(ctx, got) {   // -> Promise of {node, end}
		var zero = ctx.createGain(); zero.gain.value = 0; zero.connect(ctx.destination);
		function old() { var sp = ctx.createScriptProcessor(4096, 1, 1); sp.onaudioprocess = function (e) { got(new Float32Array(e.inputBuffer.getChannelData(0))); }; sp.connect(zero); return { node: sp, end: function () { sp.onaudioprocess = null; sp.disconnect(); zero.disconnect(); } }; }
		if (!ctx.audioWorklet || !root.AudioWorkletNode) return Promise.resolve(old());
		var u = URL.createObjectURL(new Blob([WORK], { type: "text/javascript" }));
		return (ctx.__mesSec ? Promise.resolve() : ctx.audioWorklet.addModule(u).then(function () { ctx.__mesSec = true; })).then(function () {
			var w = new root.AudioWorkletNode(ctx, "mes-sections", { numberOfInputs: 1, numberOfOutputs: 1 }); w.port.onmessage = function (e) { got(e.data); }; w.connect(zero);
			return { node: w, end: function () { w.port.onmessage = null; w.disconnect(); zero.disconnect(); } };
		}).catch(old).then(function (r) { URL.revokeObjectURL(u); return r; });
	}
	/* source = MediaStream (its tracks are stopped at the end unless o.keep) or AudioNode. o = {ctx, max (seconds), onMax, on, keep} */
	function mic(source, o) {
		o = o || {}; var stream = source.getTracks ? source : null, AC = root.AudioContext || root.webkitAudioContext, ctx = o.ctx || (stream ? new AC() : source.context), mine = !o.ctx && !!stream;
		if (ctx.state === "suspended") ctx.resume().catch(function () { /* the next press */ });
		var T = take(ctx.sampleRate), C = control(T, o), pk = 0, full = false, src = stream ? ctx.createMediaStreamSource(stream) : source;
		function got(d) { var m = 0, i; for (i = 0; i < d.length; i++) { var v = d[i] < 0 ? -d[i] : d[i]; if (v > m) m = v; } pk = m; if (C.paused || C.over) return; T.push(d); if (o.max && !full && C.secs() >= o.max) { full = true; if (o.onMax) o.onMax(); } }
		function tail() { return C.paused ? null : wait(TAIL); }
		return tap(ctx, got).then(function (t) {
			src.connect(t.node);
			C.level = function () { return pk; };
			C.pause = function () { return C.go(function () { if (C.paused) return; return wait(TAIL).then(function () { C.paused = true; T.pause(); }); }, "pause"); };
			C.resume = function () { return C.go(function () { C.paused = false; if (ctx.state === "suspended") return ctx.resume(); }, "resume"); };
			C.next = function () { return C.go(function () { return Promise.resolve(tail()).then(T.next); }, "next"); };
			C.redo = function (i) { return C.go(function () { return Promise.resolve(tail()).then(function () { full = false; return T.redo(i); }); }, "redo"); };
			C.drop = function (i) { return C.go(function () { return Promise.resolve(i === T.at ? tail() : null).then(function () { full = false; return T.drop(i); }); }, "drop"); };
			C.undo = function () { return C.go(T.undo, "undo"); };
			C.clear = function () { return C.go(function () { full = false; return T.clear(); }, "clear"); };
			C.swap = function (s) { try { src.disconnect(t.node); } catch (e) { /* gone */ } if (stream) stream.getTracks().forEach(function (x) { x.stop(); }); stream = s; src = ctx.createMediaStreamSource(s); src.connect(t.node); };
			function end() { C.over = true; try { src.disconnect(t.node); } catch (e) { /* gone */ } t.end(); if (stream && !o.keep) stream.getTracks().forEach(function (x) { x.stop(); }); if (mine) ctx.close(); }
			C.stop = function () { return C.go(function () { return Promise.resolve(tail()).then(function () { end(); return T.result(); }); }, "stop"); };
			C.cancel = function () { if (!C.over) { end(); C.emit("cancel"); } };
			return C;
		});
	}
	/* NR = {start() -> Promise, stop() -> Promise of {buf, discard()}, level()}: every stretch is one file, joined at the end.
	   o.decode(buf) -> Promise of Float32Array at o.rate. The files are only removed when all of them could be read */
	function pieces(NR, o) {
		var T = take(o.rate), C = control(T, o), t0 = 0, on = false, files = [];
		function begin() { return NR.start().then(function () { on = true; t0 = Date.now(); }); }
		function cut() { if (!on) return Promise.resolve(); on = false; var n = Math.max(1, Math.round((Date.now() - t0) / 1000 * o.rate)); return NR.stop().then(function (r) { if (r && r.buf) { files.push(r); T.push({ n: n, buf: r.buf }); } }, function (e) { if (n > o.rate) throw e; }); }   // a stretch under a second may be empty: that is no error
		function around(fn) { return cut().then(function () { var r = fn(); return C.paused ? r : begin().then(function () { return r; }); }); }
		C.secs = function () { return T.len() / T.rate + (on ? (Date.now() - t0) / 1000 : 0); };
		C.running = function () { return on ? (Date.now() - t0) / 1000 : 0; };
		C.pause = function () { return C.go(function () { if (C.paused) return; return cut().then(function () { C.paused = true; T.pause(); }); }, "pause"); };
		C.resume = function () { return C.go(function () { if (!C.paused) return; return begin().then(function () { C.paused = false; }); }, "resume"); };
		C.next = function () { return C.go(function () { return around(T.next); }, "next"); };
		C.redo = function (i) { return C.go(function () { return around(function () { return T.redo(i); }); }, "redo"); };
		C.drop = function (i) { return C.go(function () { return i === T.at ? around(function () { return T.drop(i); }) : T.drop(i); }, "drop"); };
		C.undo = function () { return C.go(function () { return around(T.undo); }, "undo"); };
		C.clear = function () { return C.go(function () { return around(T.clear); }, "clear"); };
		C.stop = function () {
			return C.go(function () {
				return cut().then(function () {
					C.over = true; var p = Promise.resolve();
					T.secs.forEach(function (s) { s.ch.forEach(function (x, i) { p = p.then(function () { return o.decode(x.buf); }).then(function (f) { s.ch[i] = f; }); }); });
					return p;
				}).then(function () { T.secs.forEach(function (s) { var was = s.n; s.n = s.ch.reduce(function (n, f) { return n + f.length; }, 0); s.pz = s.pz.map(function (x) { return Math.round(x / (was || 1) * s.n); }); }); files.forEach(function (r) { if (r.discard) r.discard(); }); return T.result(); });
			}, "stop");
		};
		return begin().then(function () { return C; });
	}

	/* ---------- the buttons ---------- */
	var EN = { pause: "❚❚ Pause", resume: "● Go on", next: "⚑ New section", listen: "▶ Listen", listenTip: "Plays what is recorded so far. The recording pauses meanwhile.", redo: "↺ Section again", undo: "Undo", again: "Record section {n} again", del: "Delete section {n}", tip: "Made a mistake? Press ↺: only this section is recorded again.", keys: "F4 pauses, F3 starts a new section", list: "Sections" };
	var CSS = ".ms-sec.ms-sec.ms-sec{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:14px;line-height:1.25;color:inherit;margin:0}.ms-sec.ms-sec.ms-sec :is(div,span,b,button){color:inherit}" +
		".ms-sec.ms-sec.ms-sec button{font:inherit;font-weight:600;min-height:36px;padding:4px 11px;border-radius:9px;border:1px solid rgba(128,128,128,.55);background:rgba(128,128,128,.16);cursor:pointer;white-space:nowrap}.ms-sec.ms-sec.ms-sec button:hover{border-color:currentColor}.ms-sec.ms-sec.ms-sec button:disabled{opacity:.45;cursor:default}" +
		".ms-sec.ms-sec.ms-sec button.ms-go{background:#c62828;border-color:#c62828;color:#fff}.ms-sec .ms-a{width:min(420px,100%);height:40px}.ms-sec .ms-a[hidden]{display:none}.ms-sec .ms-l{display:flex;flex-wrap:wrap;gap:5px;max-width:100%;max-height:132px;overflow:auto}" +
		".ms-sec .ms-c{display:inline-flex;align-items:center;gap:1px;border:1px solid rgba(128,128,128,.55);border-radius:9px;padding:0 2px 0 9px;font-variant-numeric:tabular-nums;min-height:34px}.ms-sec .ms-c.is-on{border-color:#e5484d;box-shadow:inset 0 0 0 1px #e5484d}.ms-sec .ms-c b{margin-right:6px}" +
		".ms-sec.ms-sec.ms-sec .ms-c button{border:0;background:none;min-width:32px;min-height:32px;padding:2px}.ms-sec.ms-sec.ms-sec .ms-c button:hover{background:rgba(128,128,128,.25)}";
	function wav(f, rate) {
		var n = f.length, v = new DataView(new ArrayBuffer(44 + n * 2)), w = function (at, t) { for (var i = 0; i < t.length; i++) v.setUint8(at + i, t.charCodeAt(i)); }, i, x;
		w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
		for (i = 0; i < n; i++) { x = Math.max(-1, Math.min(1, f[i])); v.setInt16(44 + i * 2, x * 32767, true); }
		return v.buffer;
	}
	function clock(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
	/* o = {text: words, keys: false = no F3 / F4} -> {end()} */
	function bar(el, C, o) {
		o = o || {}; var doc = root.document, W = {}, k, sig = ""; for (k in EN) W[k] = (o.text && o.text[k]) || EN[k];
		if (!doc.getElementById("ms-css")) { var st = doc.createElement("style"); st.id = "ms-css"; st.textContent = CSS; doc.head.appendChild(st); }
		function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;"); }
		var box = doc.createElement("div"); box.className = "ms-sec"; box.setAttribute("role", "group"); box.setAttribute("aria-label", W.list);
		box.innerHTML = '<button type="button" data-m="toggle"></button><button type="button" data-m="next" title="' + esc(W.keys) + '">' + esc(W.next) + '</button><button type="button" data-m="listen" title="' + esc(W.listenTip) + '">' + esc(W.listen) + '</button><button type="button" data-m="redo" title="' + esc(W.tip) + '">' + esc(W.redo) + '</button><button type="button" data-m="undo" hidden>' + esc(W.undo) + '</button><span class="ms-l"></span><audio class="ms-a" controls hidden></audio>';
		el.textContent = ""; el.appendChild(box); el.hidden = false;
		var B = function (m) { return box.querySelector('[data-m="' + m + '"]'); }, L = box.querySelector(".ms-l"), A = box.querySelector(".ms-a"), au = "", busy = false;
		function paint() {
			var T = C.take, run = C.running ? C.running() : 0, n = 0, s2 = [C.paused, !!T.gone, T.at].join() + T.secs.map(function (s) { return s.n ? 1 : 0; }).join("");
			if (s2 !== sig) {
				sig = s2; var t = B("toggle"); t.textContent = C.paused ? W.resume : W.pause; t.classList.toggle("ms-go", C.paused); t.title = W.keys; B("undo").hidden = !T.gone;
				L.innerHTML = T.secs.map(function (s, i) { var a = function (w) { return esc(w.replace("{n}", i + 1)); }; return '<span class="ms-c' + (i === T.at ? " is-on" : "") + '"><b>' + (i + 1) + '</b><span data-t="' + i + '"></span>' + (s.n ? '<button type="button" data-m="redo" data-i="' + i + '" title="' + a(W.again) + '" aria-label="' + a(W.again) + '">↺</button><button type="button" data-m="drop" data-i="' + i + '" title="' + a(W.del) + '" aria-label="' + a(W.del) + '">✕</button>' : '<span style="width:7px"></span>') + "</span>"; }).join("");
				var on = L.querySelector(".is-on"); if (on) L.scrollTop = on.offsetTop;
			}
			T.secs.forEach(function (s, i) { var e = L.querySelector('[data-t="' + i + '"]'), v = clock(s.n / T.rate + (i === T.at ? run : 0)); if (e && e.textContent !== v) e.textContent = v; n += s.n; });
			var none = !T.secs[T.at].n && !run; box.querySelector('[data-m="next"]').disabled = box.querySelector('[data-m="redo"]').disabled = busy || none; B("listen").disabled = busy || !(n + run * T.rate);
		}
		function quiet() { if (!au) return; A.pause(); A.removeAttribute("src"); A.load(); A.hidden = true; URL.revokeObjectURL(au); au = ""; }
		function listen() { return C.peek(120).then(function (f) { if (C.over) return; au = URL.createObjectURL(new Blob([wav(f, C.take.rate)], { type: "audio/wav" })); A.src = au; A.hidden = false; A.currentTime = 0; return A.play().catch(function () { /* its play button is there */ }); }); }
		function act(m, i) { if (busy || C.over) return; quiet(); busy = true; var p = m === "listen" ? listen() : m === "redo" || m === "drop" ? C[m](i) : C[m](); paint(); return p.then(null, function (e) { if (o.fail) o.fail(e); }).then(function () { busy = false; if (!C.over) paint(); }); }
		box.addEventListener("click", function (e) { var b = e.target.closest("[data-m]"); if (!b) return; e.stopPropagation(); b.blur(); act(b.dataset.m, b.dataset.i == null ? undefined : +b.dataset.i); });
		function key(e) { if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat || (e.key !== "F4" && e.key !== "F3")) return; e.preventDefault(); e.stopPropagation(); act(e.key === "F4" ? "toggle" : "next"); }
		if (o.keys !== false) doc.addEventListener("keydown", key, true);
		var iv = setInterval(paint, 200); paint();
		function end() { clearInterval(iv); doc.removeEventListener("keydown", key, true); quiet(); box.remove(); el.hidden = true; }
		C.on(function (w) { if (w === "stop" || w === "cancel") end(); else paint(); });
		return { end: end, paint: paint, act: act };
	}
	var api = { wav: wav, take: take, mic: mic, pieces: pieces, bar: bar, TAIL: TAIL, EN: EN };
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MESSections = api;
})(typeof window !== "undefined" ? window : globalThis);
