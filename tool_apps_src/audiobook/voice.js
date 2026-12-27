/* MES Audiobook: the player. window.ABPlay = create({audio, on(place), state(name), note(text), end()})
 * One place {c, o} in the book, four ways to say it: an audio file, a kept recording / made chapter, a voice made here piece by piece
 * (Kokoro or the reader's own voice through /main_js/narrate.js), or the voice of the device (speechSynthesis).
 * run = a number that changes with every start / stop / jump: an answer that comes back for an older run is thrown away. */
(function () {
	"use strict";
	var B = window.MESBook, S = window.ABStore, syn = window.speechSynthesis;
	function create(cb) {
		var a = cb.audio, bk = null, pos = { c: 0, o: 0 }, V = "", back = "", rate = 1, run = 0, on = false, ps = [], psc = -1, url = "", keep = [], P = {}, queue = {}, cur = null, tr = null, vol = 1, made = { n: 0, w: 0, s: 0, at: 0 };
		function pieces() { if (psc !== pos.c) { ps = bk.kind === "audio" ? [] : B.pieces(bk.chapters[pos.c].text); psc = pos.c; } return ps; }
		function say(s, x) { cb.state(s, x); }
		function place(o, len) { pos.o = o; cb.on({ c: pos.c, o: o, n: len || 0 }); }
		function setSrc(blobOrUrl) { if (url) { URL.revokeObjectURL(url); url = ""; } if (typeof blobOrUrl === "string") a.src = blobOrUrl; else { url = URL.createObjectURL(blobOrUrl); a.src = url; } a.playbackRate = a.defaultPlaybackRate = rate; a.preservesPitch = true; a.volume = vol; }
		function quiet() { run++; queue = {}; cur = null; try { a.pause(); } catch (e) { /* nothing */ } if (syn) syn.cancel(); a.onended = a.ontimeupdate = a.onerror = a.onplaying = a.onwaiting = null; }
		function fail(e) { on = false; quiet(); say("stop"); cb.note((e && e.message) || "That did not work.", true); }
		function go(r) { return r === run && on; }
		function start() { var p = a.play(); if (p && p.catch) p.catch(function (e) { if (e && e.name === "AbortError") return; if (e && e.name === "NotAllowedError") { on = false; say("stop"); cb.note("Press play once more to start the sound."); } }); }
		function nextChapter(r) { if (!go(r)) return; if (cb.chapterEnd && cb.chapterEnd(pos.c)) { on = false; quiet(); say("stop"); return; } if (pos.c >= bk.chapters.length - 1) { on = false; quiet(); say("stop"); cb.end(); return; } pos = { c: pos.c + 1, o: 0 }; place(0); step(run); }

		/* what can say this place? */
		function step(r) {
			if (!go(r)) return;
			if (bk.kind === "audio") return file(r);
			var l = pieces(); if (!l.length || pos.o >= l[l.length - 1].b) return nextChapter(r);
			var v = V; return S.get("tracks", S.tkey(bk.id, pos.c, v)).then(function (t) {
				if (!go(r)) return; tr = t || null; var i = B.segAt(tr, Math.max(pos.o, l[B.pieceAt(l, pos.o)].a)); if (i >= 0) return seg(r, tr.segs[i], v);
				if (v === "rec") { v = back; if (!v || v === "rec") return fail(new Error("Nothing is recorded here yet. Open Record to read this part, or choose another voice.")); cb.note("Not recorded from here on: the other voice reads on."); }
				return /^(ai|own):/.test(v) ? live(r, v) : device(r, v);
			}).catch(function (e) { if (go(r)) fail(e); });
		}
		/* an audio book's own file */
		function file(r) {
			var ch = bk.chapters[pos.c], from = ch.from || 0; say("load");
			(ch.src ? Promise.resolve(ch.src) : S.get("blobs", bk.id + "|file|" + ch.file)).then(function (b) {
				if (!go(r)) return; if (!b) throw new Error("The sound of this book is not in this browser. Open its files again: the place and the bookmarks are kept.");
				var want = pos.o, there = false, last = cur && cur.src === (ch.src || ch.file) ? cur : null; if (!last) setSrc(b); cur = { src: ch.src || ch.file };
				var seek = function () { try { a.currentTime = from + want; there = true; } catch (e) { /* later */ } }; if (a.readyState > 0) seek(); else a.onloadedmetadata = function () { a.onloadedmetadata = null; if (!ch.dur && isFinite(a.duration)) { ch.dur = a.duration; ch.to = a.duration; } seek(); };
				a.ontimeupdate = function () { if (!go(r) || !there || a.seeking) return; var t = a.currentTime - from; if (ch.to && ch.to - from > 1 && a.currentTime >= ch.to - 0.05 && !(bk.chapters[pos.c + 1] === undefined)) { pos.o = ch.dur; return nextChapter(r); } place(Math.max(0, t)); };
				a.onended = function () { nextChapter(r); }; a.onplaying = function () { if (go(r)) say("play"); }; a.onwaiting = function () { if (go(r)) say("load"); }; a.onerror = function () { if (go(r)) fail(new Error("This sound file could not be played. Is there a connection?")); }; start();
			}).catch(fail);
		}
		/* a recording, or a chapter that was made before */
		function seg(r, s, v) {
			say("load"); return S.get("blobs", s.blob).then(function (b) {
				if (!go(r)) return; if (!b) throw new Error("This recording is missing."); setSrc(b); var end = s.cut || s.dur, want = pos.o, there = false; // want: the time of the old place may still be reported before the jump is done
				a.onloadedmetadata = function () { a.onloadedmetadata = null; var t = B.timeAt(s, want); if (t > 0.05) a.currentTime = t; there = true; };
				var last = -1; function tick() { if (!go(r) || !there || a.seeking) return; if (s.cut && a.currentTime >= end - 0.03) return done(); var o = B.markAt(s, a.currentTime); if (o !== last) { last = o; var l = pieces(), i = B.pieceAt(l, o); place(Math.max(o, s.from), l[i] ? l[i].b - o : 0); } }
				function done() { if (!go(r)) return; a.pause(); a.ontimeupdate = a.onended = null; pos.o = s.to; step(r); }
				a.ontimeupdate = tick; a.onended = done; a.onplaying = function () { if (go(r)) say("play"); }; a.onerror = function () { fail(new Error("This recording could not be played.")); }; start();
			});
		}
		/* piece by piece with a voice made in this browser; the next pieces are made while one plays */
		function make(c, i, v, l) {
			var k = c + "|" + i + "|" + v; if (queue[k]) return queue[k]; var asked = Date.now(), N = window.MESNarrate, t = B.spoken(bk.chapters[c].text.slice(l[i].a, l[i].b)); if (!t) t = "…";
			var t0 = 0; return queue[k] = N.speakOne(t, opts(v)).then(function (f) { var now = Date.now(); t0 = Math.max(made.at, asked); made.at = now; made.w += now - t0; made.s += f.length / N.SR * 1000 / rate; if (++made.n === 5 && made.w > made.s * 0.95 && cb.slow) cb.slow(v); return new Blob([N.wav(N.join([{ audio: f, gap: B.gap(l, i) }], N.SR), N.SR)], { type: "audio/wav" }); });
		}
		function opts(v) { return { engine: v.slice(0, 4) === "own:" ? "clone" : "kokoro", voice: v.replace(/^\w+:/, ""), speed: 1 }; }
		function ready(v) { var N = window.MESNarrate, e = opts(v).engine; if (!N) return Promise.reject(new Error("The natural voices could not be loaded.")); return N.isLoaded(e) ? Promise.resolve() : N.loadWithBar(e, { gpu: e === "kokoro" && !!(cb.gpu && cb.gpu()), label: e === "clone" ? "Getting your own voice ready" : "Getting the natural voice ready", onText: function (t) { say("load", t); } }); }
		function live(r, v) {
			say("load"); return ready(v).then(function () {
				var c = pos.c, l = pieces();
				(function one(i) {
					if (!go(r)) return; if (i >= l.length) { pos.o = bk.chapters[c].text.length; return nextChapter(r); }
					var w = setTimeout(function () { if (go(r)) say("load", "Making the voice…"); }, 350);
					make(c, i, v, l).then(function (b) {
						clearTimeout(w); if (!go(r)) return; delete queue[c + "|" + (i - 1) + "|" + v]; setSrc(b); place(l[i].a, l[i].b - l[i].a); for (var k = 1; k <= 3 && i + k < l.length; k++) make(c, i + k, v, l).catch(function () { /* asked again later */ });
						a.onplaying = function () { if (go(r)) say("play"); }; a.onended = function () { one(i + 1); }; a.onerror = function () { fail(new Error("The voice could not be played.")); }; start();
					}).catch(function (e) { clearTimeout(w); if (go(r)) fail(e); });
				})(B.pieceAt(l, pos.o));
			});
		}
		/* the voice of the device */
		function device(r, v) {
			if (!syn || !window.SpeechSynthesisUtterance) throw new Error("This browser has no voice of its own. Choose one of the natural voices.");
			var c = pos.c, l = pieces(), name = v.replace(/^dev:/, ""), vo = syn.getVoices().filter(function (x) { return x.voiceURI === name; })[0] || null; if (syn.speaking) syn.cancel();
			(function one(i, from) {
				if (!go(r)) return; if (i >= l.length) { pos.o = bk.chapters[c].text.length; return nextChapter(r); }
				var p = l[i], st = Math.max(p.a, from || 0), raw = bk.chapters[c].text.slice(st, p.b), u = new window.SpeechSynthesisUtterance(raw.replace(/[*_#|]/g, " ").replace(/--/g, "—")), begun = false, over = false;
				if (vo) { u.voice = vo; u.lang = vo.lang; } else if (bk.lang) u.lang = bk.lang; u.rate = Math.max(0.5, Math.min(4, rate)); u.volume = vol;
				place(st, p.b - st); keep = keep.slice(-3).concat(u);
				u.onstart = function () { begun = true; if (go(r)) say("play"); }; u.onboundary = function (e) { if (go(r) && e.name !== "sentence" && e.charIndex >= 0) { var m = /^\S+/.exec(raw.slice(e.charIndex)); place(st + e.charIndex, m ? m[0].length : 0); } };
				u.onend = function () { if (over) return; over = true; if (go(r)) setTimeout(function () { one(i + 1); }, l[i + 1] && l[i + 1].p !== p.p ? 260 / rate : 0); }; u.onerror = function (e) { if (over || !go(r) || /interrupted|canceled/.test(e.error)) return; over = true; fail(new Error("This device's voice stopped (" + e.error + "). Choose another voice.")); };
				syn.speak(u); setTimeout(function () { if (!begun && !over && go(r)) { over = true; syn.cancel(); if (vo && !vo.localService) return fail(new Error("This voice needs a connection. Choose another one.")); over = false; syn.speak(u); setTimeout(function () { if (!begun && go(r)) fail(new Error("This device's voice does not start. Choose another voice.")); }, 5000); } }, 6000);
			})(B.pieceAt(l, pos.o), pos.o);
		}
		P.open = function (b, p) { on = false; quiet(); bk = b; psc = -1; pos = { c: Math.min(p.c || 0, b.chapters.length - 1), o: p.o || 0 }; say("stop"); };
		P.close = function () { on = false; quiet(); if (url) { URL.revokeObjectURL(url); url = ""; } a.removeAttribute("src"); bk = null; };
		P.play = function () { if (!bk || on) return; if (bk.kind === "audio" && cur && a.src) { on = true; run++; var r = run; return file(r); } on = true; quiet(); step(run); };
		P.pause = function () { if (!on) return; on = false; var c = bk.kind === "audio" ? cur : null; quiet(); cur = c; say("stop"); };
		P.go = function (p) { var was = on; on = false; var c = bk.kind === "audio" && bk.chapters[p.c].file === bk.chapters[pos.c].file && bk.chapters[p.c].src === bk.chapters[pos.c].src ? cur : null; quiet(); cur = c; pos = { c: p.c, o: Math.max(0, p.o) }; place(pos.o); if (was) { on = true; if (bk.kind === "audio") file(run); else step(run); } else say("stop"); };
		P.voice = function (v, b) { var was = on; if (was) P.pause(); V = v; back = b; if (was) P.play(); };
		P.rate = function (x) { rate = x; a.playbackRate = a.defaultPlaybackRate = x; if (on && syn && syn.speaking && bk.kind !== "audio") P.go({ c: pos.c, o: pos.o }); };
		P.volume = function (x) { vol = x; a.volume = x; };
		P.pos = function () { return { c: pos.c, o: pos.o }; }; P.playing = function () { return on; }; P.pieces = pieces;
		P.skip = function (n) { if (bk.kind === "audio") { var t = pos.o + n * 15, c = pos.c; if (t < 0 && c > 0) return P.go({ c: c - 1, o: Math.max(0, (bk.chapters[c - 1].dur || 0) + t) }); if (bk.chapters[c].dur && t > bk.chapters[c].dur && bk.chapters[c + 1]) return P.go({ c: c + 1, o: 0 }); return P.go({ c: c, o: Math.max(0, t) }); } var l = pieces(), i = B.pieceAt(l, pos.o); if (n < 0 && pos.o > l[i].a + 25) n++; i += n; if (i < 0) { if (!pos.c) return P.go({ c: 0, o: 0 }); var k = B.pieces(bk.chapters[pos.c - 1].text); return P.go({ c: pos.c - 1, o: k[k.length - 1].a }); } if (i >= l.length) return pos.c < bk.chapters.length - 1 ? P.go({ c: pos.c + 1, o: 0 }) : null; P.go({ c: pos.c, o: l[i].a }); };
		P.ready = ready; P.opts = opts; return P;
	}

	/* a whole chapter as one MP3 (64 kbit/s): said in pieces, encoded in groups; the marks come from the real length of every group */
	function chapter(book, c, v, o) {
		var N = window.MESNarrate, l = B.pieces(book.chapters[c].text), parts = [], marks = [], bytes = 0, grp = [], gm = [], gl = 0, i = 0;
		function flush() { if (!grp.length) return Promise.resolve(); var f = N.join(grp, N.SR), t0 = B.mp3Secs(bytes), m = gm; grp = []; gm = []; gl = 0; return N.encode(f, N.SR, "mp3", B.KBPS).then(function (b) { parts.push(b); bytes += b.size; m.forEach(function (x) { marks.push([t0 + x[0] + 0.03, x[1]]); }); }); }
		return (function one() {
			if (o.stop && o.stop()) return Promise.reject(new Error("Stopped")); if (i >= l.length) return flush().then(function () { return { blob: new Blob(parts, { type: "audio/mpeg" }), dur: B.mp3Secs(bytes), from: 0, to: book.chapters[c].text.length, marks: marks }; });
			return N.speakOne(B.spoken(book.chapters[c].text.slice(l[i].a, l[i].b)) || "…", o.voice).then(function (f) { var g = B.gap(l, i); gm.push([gl, l[i].a]); grp.push({ audio: f, gap: g }); gl += f.length / N.SR + g; i++; o.on(i / l.length); return gl > 25 ? flush() : null; }).then(one);
		})();
	}
	// what was read twice is cut out: cut = [[from, to]] seconds; the marks after it move forward
	function without(m, marks, cut) { var N = window.MESNarrate, p = [], at = 0, gone = 0; if (!cut || !cut.length) return m; cut.forEach(function (q) { p.push({ audio: m.subarray(Math.round(at * N.SR), Math.round(q[0] * N.SR)) }); at = q[1]; }); p.push({ audio: m.subarray(Math.round(at * N.SR)) }); marks.forEach(function (x) { gone = 0; cut.forEach(function (q) { if (q[1] <= x[0] + 0.001) gone += q[1] - q[0]; }); x[0] -= gone; }); return N.join(p, N.SR); }
	/* a recording (any format the browser records) -> the same kind of MP3, cut in groups at the marks */
	function recording(blob, marks, on, cut) {
		var N = window.MESNarrate, AC = window.AudioContext || window.webkitAudioContext, ac = new AC();
		return blob.arrayBuffer().then(function (b) { return ac.decodeAudioData(b); }).then(function (b) {
			ac.close(); var n = b.length, m = new Float32Array(n), k, i; for (k = 0; k < b.numberOfChannels; k++) { var d = b.getChannelData(k); for (i = 0; i < n; i++) m[i] += d[i] / b.numberOfChannels; }
			m = N.peakNormalize(N.resample(m, b.sampleRate, N.SR), 0.89); m = without(m, marks, cut); var cuts = [0]; marks.forEach(function (x) { if (x[0] - cuts[cuts.length - 1] > 25) cuts.push(x[0]); }); cuts.push(m.length / N.SR + 1);
			var parts = [], bytes = 0, out = [], q = 0;
			return (function one() { if (q >= cuts.length - 1) return { blob: new Blob(parts, { type: "audio/mpeg" }), dur: B.mp3Secs(bytes), marks: out }; var f = m.subarray(Math.round(cuts[q] * N.SR), Math.round(cuts[q + 1] * N.SR)), t0 = B.mp3Secs(bytes), c0 = cuts[q], c1 = cuts[q + 1]; q++; if (!f.length) return one(); return N.encode(f, N.SR, "mp3", B.KBPS).then(function (b) { parts.push(b); bytes += b.size; marks.forEach(function (x) { if (x[0] >= c0 && x[0] < c1) out.push([t0 + x[0] - c0, x[1]]); }); on(q / (cuts.length - 1)); return new Promise(function (r) { setTimeout(r, 0); }).then(one); }); })();
		}, function () { ac.close(); throw new Error("The recording could not be read."); });
	}
	window.ABPlay = { create: create, chapter: chapter, recording: recording };
})();
