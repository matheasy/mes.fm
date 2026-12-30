/* MES Loudness for the desktop: the worker that reads one sound or video file from the disk piece by piece, measures it (MESYA.Analyzer, the page's own
   maths) and writes a copy at another loudness. Files are read with mediabunny (MPL-2.0) + the system's decoders, AIFF by the small reader below.
   In: {id, do: "measure" | "copy" | "ack" | "stop", ...}. Out: {id, prog}, {id, write: {pos, data}}, {id, done}, {id, error}. */
"use strict";
importScripts("/js/meter-lib.js", "/vendor/lame.min.js");
var Y = self.MESYA, M = null, stop = {}, acks = {};
function lib() { return M ? Promise.resolve(M) : import("/vendor/mediabunny.min.mjs").then(function (m) { M = m; M.registerEncoder(mp3(M.CustomAudioEncoder)); return m; }); }
function say(t) { var e = new Error(t); e.plain = true; return e; }

/* ---------- the sound of a file, piece by piece: {ch: [Float32Array, ...], sr, t} ---------- */
async function open(file) {
	if (/\.(aif|aiff|aifc)$/i.test(file.name)) { var a = await aiff(file); if (a) return a; }
	await lib(); var input = new M.Input({ source: new M.BlobSource(file), formats: M.ALL_FORMATS }), fmt;
	try { fmt = await input.getFormat(); } catch (e) { throw say("This kind of file can't be read. mes.fm/convert-video can turn it into an MP4."); }
	var a1 = await input.getPrimaryAudioTrack(); if (!a1) throw say("There is no sound in this file.");
	var codec = await a1.getCodec(); if (!(await a1.canDecode())) throw say("The sound of this file (" + (codec || "an unknown format") + ") can't be decoded on this computer. mes.fm/convert-video can turn it into an MP4.");
	var v = await input.getPrimaryVideoTrack().catch(function () { return null; });
	return { input: input, track: a1, video: !!v && !(await isCover(v)), codec: codec, dur: await input.computeDuration().catch(function () { return 0; }), nch: await a1.getNumberOfChannels(), sr: await a1.getSampleRate(), pieces: function () { return pieces(a1); } };
}
async function isCover(v) { try { return /^(png|jpeg|mjpeg)$/.test(await v.getCodec()); } catch (e) { return false; } }
async function* pieces(track) {
	for await (var s of new M.AudioSampleSink(track).samples()) {
		try { if (s.timestamp + s.duration <= 0) continue; var from = s.timestamp < 0 ? Math.min(s.numberOfFrames, Math.round(-s.timestamp * s.sampleRate)) : 0; yield { ch: planes(s).map(function (c) { return from ? c.subarray(from) : c; }), sr: s.sampleRate, t: Math.max(0, s.timestamp) }; } finally { s.close(); }
	}
}
function planes(s) { var l = []; for (var c = 0; c < s.numberOfChannels; c++) { var a = new Float32Array(s.numberOfFrames); s.copyTo(a, { planeIndex: c, format: "f32-planar" }); l.push(a); } return l; }
/* surround -> stereo, as players and YouTube do it (centre and sides 3 dB lower, no low-frequency channel) */
function two(ch) {
	if (ch.length < 3) return ch; var n = ch[0].length, k = Math.SQRT1_2, L = new Float32Array(n), R = new Float32Array(n), q = ch.length === 4, C = q ? null : ch[2], a = q ? ch[2] : ch[4], b = q ? ch[3] : ch[5], a2 = ch[6], b2 = ch[7];
	for (var i = 0; i < n; i++) { var c = C ? C[i] * k : 0; L[i] = ch[0][i] + c + (a ? a[i] * k : 0) + (a2 ? a2[i] * k : 0); R[i] = ch[1][i] + c + (b ? b[i] * k : 0) + (b2 ? b2[i] * k : 0); } return [L, R];
}

/* AIFF / AIFF-C (Apple's uncompressed sound files; mediabunny has no reader for them) */
async function aiff(file) {
	var h = new DataView(await file.slice(0, 12).arrayBuffer()); function id(v, o) { return String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3)); }
	if (h.byteLength < 12 || id(h, 0) !== "FORM" || !/^AIF[FC]$/.test(id(h, 8))) return null;
	var at = 12, C = null, S = null;
	while (at + 8 <= file.size && !(C && S)) {
		var k = new DataView(await file.slice(at, at + 40).arrayBuffer()), t = id(k, 0), len = k.getUint32(4);
		if (t === "COMM") { var ex = k.getUint16(16) & 0x7fff, hi = k.getUint32(18), lo = k.getUint32(22); C = { nch: k.getUint16(8), n: k.getUint32(10), bits: k.getUint16(14), sr: Math.round(hi * Math.pow(2, ex - 16383 - 31) + lo * Math.pow(2, ex - 16383 - 63)), type: len >= 22 && k.byteLength >= 30 ? id(k, 26) : "NONE" }; }
		if (t === "SSND") S = { at: at + 16 + k.getUint32(8), end: Math.min(file.size, at + 8 + len) }; at += 8 + len + (len & 1);
	}
	if (!C || !S || !C.nch || !C.sr) throw say("This AIFF file is damaged.");
	var fl = /^fl32$/i.test(C.type), d64 = /^fl64$/i.test(C.type), le = C.type === "sowt"; if (!fl && !d64 && !le && !/^(NONE|twos|in24|in32)$/.test(C.type)) throw say("This AIFF file is compressed (" + C.type + ") and can't be read.");
	var B = d64 ? 8 : fl ? 4 : Math.ceil(C.bits / 8), F = B * C.nch, total = Math.min(C.n, Math.floor((S.end - S.at) / F));
	return { video: false, codec: "pcm", aiff: true, dur: total / C.sr, nch: C.nch, sr: C.sr, pieces: async function* () {
		for (var p = 0; p < total; p += 48000) {
			var n = Math.min(48000, total - p), v = new DataView(await file.slice(S.at + p * F, S.at + (p + n) * F).arrayBuffer()), ch = []; for (var c = 0; c < C.nch; c++) ch.push(new Float32Array(n));
			for (var i = 0; i < n; i++) for (c = 0; c < C.nch; c++) { var o = i * F + c * B; ch[c][i] = d64 ? v.getFloat64(o) : fl ? v.getFloat32(o) : B === 2 ? v.getInt16(o, le) / 32768 : B === 3 ? (le ? (v.getInt8(o + 2) << 16) | v.getUint16(o, true) : (v.getInt8(o) << 16) | v.getUint16(o + 1)) / 8388608 : B === 4 ? v.getInt32(o, le) / 2147483648 : v.getInt8(o) / 128; }
			yield { ch: ch, sr: C.sr, t: p / C.sr };
		}
	} };
}

/* ---------- measuring ---------- */
async function measure(id, src, thru, from, part) {
	var Z = null, shown = 0;
	for await (var p of src.pieces()) {
		if (stop[id]) throw say("stopped"); var ch = two(p.ch); if (!ch[0].length) continue; if (!Z) Z = new Y.Analyzer(p.sr, ch.length);
		Z.feed(thru ? thru.run(ch) : ch); if (Date.now() - shown > 150) { shown = Date.now(); postMessage({ id: id, prog: from + part * Math.min(1, src.dur ? p.t / src.dur : 0) }); }
	}
	if (thru && Z) Z.feed(thru.end()); if (!Z || !Z.n) throw say("There is no sound in this file."); return Z;
}
function pack(Z) {   // only what was filled, so it can be handed over without copying
	if (Z.settleMusic) Z.settleMusic();
	var l = [], tidy = function (g) { g.a = g.a.slice(0, Math.max(1, g.n)); g.T = null; l.push(g.a.buffer); }; [Z.kblk, Z.rblk, Z.zblk, Z.spec].concat(Z.wmin, Z.wmax).forEach(tidy); return l;
}

/* ---------- louder or quieter: gain, then (when asked for) a limiter that looks 5 ms ahead, so that no peak goes over the ceiling ---------- */
function Level(sr, nch, gainDb, ceilDb) {
	this.g = Math.pow(10, gainDb / 20); this.nch = nch; this.lim = ceilDb != null; if (!this.lim) return;
	this.c = Math.pow(10, ceilDb / 20); var la = this.la = Math.max(1, Math.round(sr * 0.005)), W = la + 1; this.rel = Math.exp(-1 / (0.1 * sr));
	this.buf = []; for (var c = 0; c < nch; c++) this.buf.push(new Float32Array(la)); this.bi = 0; this.k = 0;   // sound waiting (la samples)
	this.dqI = new Float64Array(W + 1); this.dqV = new Float64Array(W + 1); this.hd = 0; this.tl = 0;          // the smallest gain needed in the next la samples
	this.ma = new Float64Array(W).fill(1); this.mi = 0; this.sum = W; this.env = 1; this.last = [0, 0]; this.got = 0;
}
Level.prototype.run = function (ch) {
	var n = ch[0].length, g = this.g, out = ch.map(function () { return new Float32Array(n); }), i, c, nch = this.nch;
	if (!this.lim) { for (c = 0; c < nch; c++) for (i = 0; i < n; i++) out[c][i] = ch[c][i] * g; return out; }
	var W = this.la + 1, Q = W + 1, skip = Math.max(0, this.la - this.got), o = 0;
	for (i = 0; i < n; i++) {
		/* the peak between this sample and the one before counts too: a cubic guess is close enough, the second measuring pass corrects the rest */
		var p = 0; for (c = 0; c < nch; c++) { var x = ch[c][i] * g, a = x < 0 ? -x : x, y = (x + this.last[c]) * 0.5625, b = y < 0 ? -y : y; this.last[c] = x; if (b > a) a = b; if (a > p) p = a; }
		var need = p > this.c ? this.c / p : 1, k = this.k++;
		while (this.tl !== this.hd && this.dqV[(this.tl + Q - 1) % Q] >= need) this.tl = (this.tl + Q - 1) % Q; this.dqI[this.tl] = k; this.dqV[this.tl] = need; this.tl = (this.tl + 1) % Q;
		while (this.dqI[this.hd] < k - this.la) this.hd = (this.hd + 1) % Q;
		var m = this.dqV[this.hd]; this.sum += m - this.ma[this.mi]; this.ma[this.mi] = m; this.mi = (this.mi + 1) % W;
		var s = Math.min(1, this.sum / W); this.env = s < this.env ? s : s + (this.env - s) * this.rel;
		for (c = 0; c < nch; c++) { if (i >= skip) out[c][o] = this.buf[c][this.bi] * this.env; this.buf[c][this.bi] = ch[c][i] * g; } if (i >= skip) o++; this.bi = (this.bi + 1) % this.la;
	}
	this.got += n; return out.map(function (x) { return x.subarray(0, o); });
};
Level.prototype.end = function () { if (!this.lim || !this.got) return this.empty(); var z = [], n = Math.min(this.la, this.got), g = this.g; for (var c = 0; c < this.nch; c++) z.push(new Float32Array(n)); this.g = 1; var r = this.run(z); this.g = g; return r; };
Level.prototype.empty = function () { var z = []; for (var c = 0; c < this.nch; c++) z.push(new Float32Array(0)); return z; };

/* ---------- MP3 (lamejs), as an encoder for mediabunny: one packet per MP3 frame ---------- */
var BR1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], BR2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160], SRS = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
function mp3(Base) { return class extends Base {
	static supports(codec, cfg) { return codec === "mp3" && cfg.numberOfChannels <= 2 && [44100, 48000, 32000, 22050, 24000, 16000].indexOf(cfg.sampleRate) >= 0; }
	init() { var c = this.config; this.e = new lamejs.Mp3Encoder(c.numberOfChannels, c.sampleRate, Math.round((c.bitrate || 256000) / 1000)); this.rest = new Uint8Array(0); this.n = 0; this.t0 = null; }
	encode(s) { if (this.t0 === null) this.t0 = s.timestamp; var p = planes(s).map(i16); for (var i = 0; i < p[0].length; i += 11520) { var a = p[0].subarray(i, i + 11520); this.put(p.length > 1 ? this.e.encodeBuffer(a, p[1].subarray(i, i + 11520)) : this.e.encodeBuffer(a)); } }
	flush() { this.put(this.e.flush()); }
	close() { this.e = null; }
	put(b) {
		if (!b.length) return; var u = new Uint8Array(this.rest.length + b.length), o = 0; u.set(this.rest); u.set(new Uint8Array(b.buffer, b.byteOffset, b.length), this.rest.length);
		while (o + 4 <= u.length) {
			var v = (u[o + 1] >> 3) & 3, br = (v === 3 ? BR1 : BR2)[u[o + 2] >> 4], sr = SRS[v] && SRS[v][(u[o + 2] >> 2) & 3]; if (u[o] !== 255 || !br || !sr) { o++; continue; }
			var spf = v === 3 ? 1152 : 576, len = Math.floor(spf / 8 * br * 1000 / sr) + ((u[o + 2] >> 1) & 1); if (o + len > u.length) break;
			var c = this.config; this.onPacket(new M.EncodedPacket(u.slice(o, o + len), "key", (this.t0 || 0) + this.n * spf / sr, spf / sr), this.n++ ? undefined : { decoderConfig: { codec: "mp3", numberOfChannels: c.numberOfChannels, sampleRate: c.sampleRate } }); o += len;
		}
		this.rest = u.slice(o);
	}
}; }
function i16(f) { var o = new Int16Array(f.length); for (var i = 0; i < f.length; i++) { var x = Math.round(f[i] * 32767); o[i] = x > 32767 ? 32767 : x < -32768 ? -32768 : x; } return o; }

/* ---------- a copy at another loudness ---------- */
/* o: {goal, ceil, limit, sum: {integrated, truePeak}, n (samples), fixed (dB, the same change for all), kind: "same" | "wav", ext} */
async function copy(id, file, o) {
	var src = await open(file); await lib(); var gain = o.fixed != null ? o.fixed : o.goal - o.sum.integrated, room = o.ceil - o.sum.truePeak, ceil = null, held = false;
	if (gain > room + 0.02) { if (o.limit) ceil = o.ceil - 0.2; else { held = true; gain = o.fixed != null ? gain : room; } }
	if (o.fixed != null && gain > room + 0.02 && !o.limit) throw say("The common change is too much for this file's peaks.");
	/* a limiter takes a little loudness away and may let a peak between two samples through: measure what it does, then correct */
	for (var r = 0; ceil !== null && r < 3; r++) {
		var Z = await measure(id, src, new Level(src.sr, Math.min(2, src.nch), gain, ceil), 0.12 * r, 0.12), L = Z.loudness().integrated, tp = Y.db(Math.max(Z.tp, Z.pmax)), miss = o.fixed != null ? 0 : o.goal - L, over = tp - o.ceil;
		if (Math.abs(miss) < 0.15 && over <= 0) break; if (over > 0) ceil -= over + 0.05; if (Math.abs(miss) >= 0.05) gain += Math.min(miss, 6);
	}
	var base = ceil !== null ? 0.36 : 0, lv = null, seen = 0, t0 = null, out0 = 0, nch = Math.min(2, src.nch), F = M, ext = o.ext, fmt, codec, br;
	if (ext === "wav") { fmt = new F.WavOutputFormat({ large: src.dur * src.sr * nch * 3 > 4e9 }); codec = "pcm-s24"; }
	else if (ext === "mp3") { fmt = new F.Mp3OutputFormat(); codec = "mp3"; br = o.rate; } else if (ext === "ogg") { fmt = new F.OggOutputFormat(); codec = "opus"; br = 192000; }
	else if (ext === "webm") { fmt = new F.WebMOutputFormat(); codec = "opus"; br = 192000; } else if (ext === "mkv") { fmt = new F.MkvOutputFormat(); codec = "aac"; br = 256000; }
	else if (ext === "mov") { fmt = new F.MovOutputFormat({ fastStart: false }); codec = "aac"; br = 256000; } else { fmt = new F.Mp4OutputFormat({ fastStart: false }); codec = "aac"; br = 256000; }
	var trim = Math.pow(10, (o.trim || 0) / 20);   // what the encoder takes away (see page.js), after the limiter
	var n = 0, target = new F.StreamTarget(new WritableStream({ write: function (c) { var k = ++n; return new Promise(function (ok, no) { acks[id + ":" + k] = function (e) { delete acks[id + ":" + k]; if (e) no(new Error(e)); else ok(); }; postMessage({ id: id, write: { k: k, pos: c.position, data: c.data } }, c.data.byteLength === c.data.buffer.byteLength ? [c.data.buffer] : []); }); } }), { chunked: true, chunkSize: 4194304 });
	var output = new F.Output({ format: fmt, target: target }), sr = 0;
	function pack2(ch, rate) { if (!ch[0].length) return []; var len = ch[0].length, d = new Float32Array(len * ch.length); ch.forEach(function (c, i) { d.set(c, i * len); }); if (trim !== 1) for (var q = 0; q < d.length; q++) d[q] *= trim; var s = new F.AudioSample({ data: d, format: "f32-planar", numberOfChannels: ch.length, sampleRate: rate, timestamp: t0 + out0 / rate }); out0 += len; return [s]; }
	function step(ch, rate, t) {
		var l = []; ch = two(ch); if (lv && Math.abs(t - (t0 + seen / rate)) > 0.05) { l = pack2(lv.end(), rate); lv = null; }   // a hole in the sound: start again after it
		if (!lv) { lv = new Level(rate, ch.length, gain, ceil); t0 = t; seen = 0; out0 = 0; } seen += ch[0].length; total += ch[0].length; l = l.concat(pack2(lv.run(ch), rate)); if (total >= o.n) l = l.concat(pack2(lv.end(), rate)); return l;
	}
	var total = 0, a = { codec: codec, forceTranscode: true }; if (br) a.bitrate = br; if (src.nch > 2) a.processedNumberOfChannels = 2;
	if (src.aiff) {
		var as = new F.AudioSampleSource({ codec: codec, bitrate: br }); output.addAudioTrack(as); await output.start(); try { for await (var p of src.pieces()) { if (stop[id]) throw say("stopped"); for (var s of step(p.ch, p.sr, p.t)) { await as.add(s); s.close(); } postMessage({ id: id, prog: base + (1 - base) * p.t / src.dur }); } await output.finalize(); } catch (e) { await output.cancel().catch(function () { }); throw e; }
		return { gain: gain, limited: ceil !== null, held: held };
	}
	a.process = function (s) { var ch = planes(s), l = step(ch, s.sampleRate, s.timestamp); return l.length ? l : null; };
	var conv = await F.Conversion.init({ input: src.input, output: output, showWarnings: false, video: function () { return src.video && /^(mp4|m4v|mov|mkv|webm)$/.test(ext) ? {} : { discard: true }; }, audio: function (t) { return t.id === src.track.id ? a : src.video ? {} : { discard: true }; } });
	if (!conv.isValid) throw say("A copy of this file can't be made on this computer." + (conv.discardedTracks.length ? " (" + conv.discardedTracks[0].reason + ")" : ""));
	conv.onProgress = function (x) { postMessage({ id: id, prog: base + (1 - base) * Math.min(1, x) }); if (stop[id]) conv.cancel(); };
	await conv.execute(); if (stop[id]) throw say("stopped"); return { gain: gain, limited: ceil !== null, held: held };
}
onmessage = async function (e) {
	var m = e.data, id = m.id; if (m.do === "ack") { var f = acks[id + ":" + m.k]; if (f) f(m.error); return; } if (m.do === "stop") { stop[id] = true; for (var k in acks) if (k.indexOf(id + ":") === 0) acks[k]("stopped"); return; }
	try {
		if (m.do === "copy") return void postMessage({ id: id, done: await copy(id, m.file, m.opt) });
		var src = await open(m.file), Z = await measure(id, src, null, 0, 1), l = pack(Z); postMessage({ id: id, done: { Z: Z, codec: src.codec, video: src.video, nch: src.nch, rate: m.file.size * 8 / Math.max(0.1, src.dur) } }, l);
	} catch (x) { postMessage({ id: id, error: stop[id] ? "stopped" : x && x.plain ? x.message : "This file can't be read (" + (x && x.message || x) + ")." }); } finally { delete stop[id]; }
};
if (typeof module === "object") module.exports = { Level: Level };
