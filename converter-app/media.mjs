/* MES Converter: video and sound. Two ways, chosen per file:
 *  - mediabunny (MPL-2.0) + the system's own decoders and encoders (WebCodecs): MP4, MOV, MKV, WebM, MP3, M4A, WAV, FLAC, OGG ... Streams are copied when nothing has to change.
 *  - our reader (decoder/, FFmpeg as LGPL) for what the system can't read: WMV, older AVI, MPG, FLV, VOB, RealMedia, WMA, AIFF, 10-bit H.264 ... The encoders stay the same.
 * Files are read and written piece by piece: length and size don't matter. Browser global MESMedia. */
import * as B from "/vendor/mediabunny.min.mjs";
import { registerMp3Encoder } from "/vendor/mediabunny-mp3-encoder.min.mjs";
import { registerAacEncoder } from "/vendor/mediabunny-aac-encoder.min.mjs";
import { registerFlacEncoder } from "/vendor/mediabunny-flac-encoder.min.mjs";
import { GIFEncoder, quantize, applyPalette } from "/vendor/gifenc.esm.js";
const C = window.MESConvCore, IOS = /iPhone|iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
["mp3", "aac", "flac"].forEach(x => { globalThis[Symbol.for("@mediabunny/" + x + "-encoder:workerUrl")] = "/vendor/mediabunny-" + x + "-encoder.worker.js"; });
registerMp3Encoder(); registerFlacEncoder();
const aacReady = B.canEncodeAudio("aac", { numberOfChannels: 2, sampleRate: 48000, bitrate: 128000 }).catch(() => false).then(ok => { if (!ok) registerAacEncoder(); return ok; });

/* ---------- our own reader ---------- */
class Reader {
	constructor() { this.w = new Worker("/decoder/reader.js"); this.n = 0; this.wait = new Map(); this.w.onmessage = e => { const p = this.wait.get(e.data.id); this.wait.delete(e.data.id); if (p) e.data.error ? p[1](new Error(e.data.error)) : p[0](e.data.value); }; this.w.onerror = e => { e.preventDefault(); this.end(new Error("This file can't be read.")); }; }
	ask(what, arg) { if (this.dead) return Promise.reject(this.dead); return new Promise((a, b) => { const id = ++this.n; this.wait.set(id, [a, b]); this.w.postMessage({ id, what, arg }); }); }
	end(e) { this.dead = e || new DOMException("Stopped", "AbortError"); this.w.terminate(); this.wait.forEach(p => p[1](this.dead)); this.wait.clear(); }
}
const PRIM = { 1: "bt709", 5: "bt470bg", 6: "smpte170m", 9: "bt2020", 12: "smpte432" }, TRC = { 1: "bt709", 6: "smpte170m", 13: "iec61966-2-1", 16: "pq", 18: "hlg" }, MAT = { 1: "bt709", 5: "bt470bg", 6: "smpte170m", 9: "bt2020-ncl" };
/* one picture of our reader as something the browser can draw or encode */
function frameOf(p, t) {
	const sd = p.h <= 576, cs = { primaries: PRIM[p.prim] || (sd ? "smpte170m" : "bt709"), transfer: TRC[p.trc] || (sd ? "smpte170m" : "bt709"), matrix: p.rgba ? "rgb" : MAT[p.mat] || (sd ? "smpte170m" : "bt709"), fullRange: p.full || p.rgba };
	return new VideoFrame(p.data, { format: p.rgba ? "RGBA" : "I420", codedWidth: p.w, codedHeight: p.h, timestamp: Math.round((t || 0) * 1e6), colorSpace: p.rgba ? undefined : cs });
}
/* does the colour profile inside a HEIC say Display P3 (iPhones) or ordinary colours? */
async function wideColours(blob) { const s = new TextDecoder("latin1").decode(await blob.slice(0, 1048576).arrayBuffer()), i = s.search(/colr(prof|rICC)/); return i > 0 && /D\0?i\0?s\0?p\0?l\0?a\0?y\0? \0?P\0?3/.test(s.slice(i, i + 4000)); }
/* a still picture no browser reads (HEIC, TIFF, PSD ...): {frame, w, h, rot} */
async function still(blob, name) {
	const r = new Reader(); try {
		const i = await r.ask("open", { blob, name }); let p = i.tiles ? await r.ask("tiles") : null, rot = 0;
		if (p) { rot = p.rot; if (!p.prim || p.prim === 2) p.prim = await wideColours(blob) ? 12 : 1; p.trc = 13; if (!MAT[p.mat]) p.mat = 6; }
		else { const v = i.streams.filter(s => s.type === "video" && s.can).sort((a, b) => b.w * b.h - a.w * a.h)[0]; if (!v) throw new Error("This picture can't be read."); await r.ask("pick", { v: v.i, a: -1 }); p = (await r.ask("next", { max: 1, still: 1 }))[0]; rot = v.rot; if (p && !p.rgba) { p.trc = 13; if (!MAT[p.mat]) p.mat = 6; if (p.prim === 2 || !p.prim) p.prim = 1; } }
		if (!p) throw new Error("This picture can't be read."); return { frame: frameOf(p, 0), w: p.w, h: p.h, rot };
	} finally { r.end(); }
}

/* ---------- looking at a file ---------- */
function input(blob) { return new B.Input({ source: new B.BlobSource(blob, { maxCacheSize: 32 * 1048576 }), formats: B.ALL_FORMATS }); }
async function probe(f) {
	const r = await probe1(f), v = r.video;   /* a small video that says nothing about its colours: the browser would take them for HD ones, our reader knows better. Used when the picture has to be made anew */
	if (r.way === "own" && v && v.plainSD) try { const a = await viaReader(f); if (a.video) { a.dur = r.dur || a.dur; r.alt = a; } } catch (e) { /* then not */ } return r;
}
async function probe1(f) {
	let maybe = null; try {
		const i = input(f.blob); try {
			const v = await i.getPrimaryVideoTrack(), a = await i.getPrimaryAudioTrack(), cv = v ? await v.canDecode() : true, ca = a ? await a.canDecode() : true, av = v ? await v.getAverageBitrate?.().catch(() => 0) : 0;
			const all = await i.getTracks(), lost = !v && !a;
			if (!lost && cv && ca) {
				const r = { way: "own", dur: await i.computeDuration(), video: null, audio: null, more: all.length - (v ? 1 : 0) - (a ? 1 : 0) };
				if (v) { let fps = 0; try { fps = (await v.computePacketStats(120)).averagePacketRate; } catch (e) { /* unknown */ } r.video = { w: await v.getDisplayWidth(), h: await v.getDisplayHeight(), fps: fps, codec: await v.getCodec(), hdr: await v.hasHighDynamicRange().catch(() => false) }; const c = await v.getColorSpace().catch(() => null); r.video.plainSD = Math.min(r.video.w, r.video.h) <= 576 && !(c && (c.primaries || c.matrix)); }
				if (a) r.audio = { codec: await a.getCodec(), rate: await a.getSampleRate(), ch: await a.getNumberOfChannels() }; if (v || f.kind !== "video") return r; maybe = r;   /* a video without a picture: perhaps only taken for sound (old MPEG discs); the other reader has a look */
			}
		} finally { i.dispose?.(); }
	} catch (e) { /* the other reader then */ }
	try { const r = await viaReader(f); return maybe && !r.video ? maybe : r; } catch (e) { if (maybe) return maybe; throw e; }
}
async function viaReader(f) {
	const r = new Reader(); try {
		const i = await r.ask("open", { blob: f.blob, name: f.name }), v = i.streams.filter(s => s.type === "video" && !s.cover).sort((a, b) => b.can - a.can || b.w * b.h - a.w * a.h)[0], a = i.streams.filter(s => s.type === "audio").sort((x, y) => y.can - x.can)[0];
		if (!v && !a) throw new Error("There is no video or sound in this file."); if ((v && !v.can && !(a && a.can)) || (!v && !a.can)) throw new Error("This kind of file (" + (v || a).codec + ") can't be read.");
		const out = { way: "reader", format: i.format, dur: i.duration, video: null, audio: null, more: 0, meta: i.meta, pickV: v && v.can ? v.i : -1, pickA: a && a.can ? a.i : -1 };
		if (v && v.can) { const t = v.rot % 180 !== 0, w = Math.round(v.w * (v.sar > 0.2 && v.sar < 5 ? v.sar : 1)); out.video = { w: t ? v.h : w, h: t ? w : v.h, cw: v.w, ch: v.h, fps: v.fps > 0 && v.fps <= 240 ? v.fps : 25, codec: v.codec, rot: v.rot, sar: v.sar, hdr: false }; }
		if (a && a.can) out.audio = { codec: a.codec, rate: a.rate, ch: a.ch }; return out;
	} finally { r.end(); }
}
/* a small picture for the list */
async function thumb(f, info, size) {
	if (!info.video) return null; const t = Math.min(info.dur * 0.1, 5), k = Math.min(1, size / Math.max(info.video.w, info.video.h)), w = Math.max(2, Math.round(info.video.w * k)), h = Math.max(2, Math.round(info.video.h * k)), cv = document.createElement("canvas"); cv.width = w; cv.height = h;
	if (info.way === "own") { const i = input(f.blob); try { const s = new B.CanvasSink(await i.getPrimaryVideoTrack(), { width: w, height: h, fit: "fill" }), first = await (await i.getPrimaryVideoTrack()).getFirstTimestamp(), c = await s.getCanvas(first + t) || await s.getCanvas(first); if (!c) return null; cv.getContext("2d").drawImage(c.canvas, 0, 0, w, h); return cv; } finally { i.dispose?.(); } }
	const r = new Reader(); try { await r.ask("open", { blob: f.blob, name: f.name }); await r.ask("pick", { v: info.pickV, a: -1 }); if (t > 1) await r.ask("seek", { t }); const p = (await r.ask("next", { max: 1 }))[0]; if (!p) return null; const fr = frameOf(p, 0); drawTurned(cv.getContext("2d"), fr, info.video.rot, w, h); fr.close(); return cv; } finally { r.end(); }
}
function drawTurned(g, src, rot, w, h) { g.save(); g.translate(w / 2, h / 2); g.rotate(rot * Math.PI / 180); const t = rot % 180 !== 0; g.drawImage(src, -(t ? h : w) / 2, -(t ? w : h) / 2, t ? h : w, t ? w : h); g.restore(); }

/* ---------- encoders that say yes and then stay silent (the iPhone simulator, some phones): tried first with a few pictures ---------- */
let over = null; const good = {};
if (window.VideoEncoder) { const c0 = VideoEncoder.prototype.configure; VideoEncoder.prototype.configure = function (c) { return c0.call(this, over ? over(c) : c); }; }
async function answers(c) {
	return new Promise(done => {
		let n = 0, e = null, t = setTimeout(() => end(false), 4000); const cv = new OffscreenCanvas(c.width, c.height), g = cv.getContext("2d"), end = ok => { if (!t) return; clearTimeout(t); t = 0; try { if (e.state !== "closed") e.close(); } catch (x) { /* gone */ } done(ok); };
		try { e = new VideoEncoder({ output: () => { n++; }, error: () => end(false) }); e.configure(c); for (let i = 0; i < 5; i++) { g.fillStyle = "hsl(" + i * 50 + ",80%,50%)"; g.fillRect(0, 0, c.width, c.height); const f = new VideoFrame(cv, { timestamp: Math.round(i * 1e6 / 30) }); e.encode(f, { keyFrame: !i }); f.close(); } e.flush().then(() => end(n >= 4), () => end(false)); } catch (x) { end(false); }
	});
}
async function findEncoder(codec, w, h, bps) {
	over = null; if (codec !== "avc" || !window.VideoEncoder) return; const key = [w, h].join(); if (good[key] !== undefined) { over = good[key]; return; }
	const lv = w * h > 2228224 ? "34" : w * h > 921600 ? "2a" : "1f", ways = [["no-preference", "quality"], ["prefer-hardware", "quality"], ["no-preference", "realtime"], ["prefer-software", "quality"], ["prefer-software", "realtime"], ["prefer-software", "realtime", "avc1.4200" + lv], ["no-preference", "realtime", "avc1.4200" + lv]];
	for (let k = 0; k < ways.length; k++) { const y = ways[k], c = { codec: y[2] || "avc1.6400" + lv, width: w, height: h, bitrate: bps, framerate: 30, hardwareAcceleration: y[0], latencyMode: y[1], avc: { format: "avc" } }; try { const s = await VideoEncoder.isConfigSupported(c); if (s && s.supported && await answers(c)) { over = good[key] = k ? (x => { const o = Object.assign({}, x, { hardwareAcceleration: y[0], latencyMode: y[1] }); if (y[2]) o.codec = y[2]; if (o.bitrateMode === "quantizer") delete o.bitrateMode; return o; }) : null; return; } } catch (e) { /* next */ } }
	good[key] = null;
}
const can = {}; /* which of the formats this device can make */
async function abilities() {
	const v = async c => { try { return await B.canEncodeVideo(c, { width: 1280, height: 720, bitrate: 3e6 }); } catch (e) { return false; } }, a = async c => { try { return await B.canEncodeAudio(c, { numberOfChannels: 2, sampleRate: 48000, bitrate: 128000 }); } catch (e) { return false; } };
	await aacReady; const [avc, hevc, vp9, av1, opus] = await Promise.all([v("avc"), v("hevc"), v("vp9"), v("av1"), a("opus")]); return Object.assign(can, { avc, hevc, vp9, av1, opus, webm: vp9 && opus, ogg: opus, mp4: avc, mov: avc, mkv: avc });
}

/* ---------- making ---------- */
const FORMAT = { mp4: B.Mp4OutputFormat, mov: B.MovOutputFormat, mkv: B.MkvOutputFormat, webm: B.WebMOutputFormat, mp3: B.Mp3OutputFormat, m4a: B.Mp4OutputFormat, wav: B.WavOutputFormat, flac: B.FlacOutputFormat, ogg: B.OggOutputFormat };
const ACODEC = { mp4: "aac", mov: "aac", mkv: "aac", webm: "opus", mp3: "mp3", m4a: "aac", wav: "pcm-s16", flac: "flac", ogg: "opus" };
function target(out) { return new B.StreamTarget(new WritableStream({ write: c => out.write(c.data, c.position) }), { chunked: true, chunkSize: 4 * 1048576 }); }
function quality(p, codec) { if (!p.qp) return { quality: new B.Quality({ bitrate: p.bps, bitrateMode: "variable" }) }; const q = codec === "vp9" || codec === "av1" ? p.qp + 9 : codec === "hevc" ? p.qp + 2 : p.qp; return { quality: new B.Quality({ quantizer: q, bitrate: p.bps }) }; }
/* what the sound becomes: {codec, bitrate, ...}; exact kinds have no bit rate */
function soundOpt(ext, info, kbps, mono) {
	const codec = ACODEC[ext], a = info.audio, ch = mono || a.ch < 2 ? 1 : 2, o = { codec }; if (ch !== a.ch) o.numberOfChannels = ch; if (codec === "flac" || codec === "pcm-s16") { if (a.rate > 192000) o.sampleRate = 96000; return o; }
	o.bitrate = (ch === 1 ? Math.min(kbps, 160) : kbps) * 1000; if (codec === "opus") o.sampleRate = 48000; else if (codec === "mp3" ? ![48000, 44100, 32000, 24000, 22050, 16000].includes(a.rate) : a.rate > 48000 || a.rate < 16000) o.sampleRate = a.rate > 48000 || a.rate < 16000 ? 48000 : 44100; return o;
}
/* job: {file:{blob,name}, info, ext, o (options of its kind), kind, out, progress(f), signal} */
async function make(job) {
	try { return await make1(job); } catch (e) {   /* the system said it could read the file and then could not (FLAC on iPhone and iPad): once more, all of it with our own reader */
		if (job.signal.aborted || !job.info || job.info.way !== "own") throw e; let i; try { i = await viaReader(job.file); } catch (x) { throw e; } if ((job.info.video && !i.video) || (job.info.audio && !i.audio)) throw e;
		i.dur = i.dur || job.info.dur; await job.out.restart(); job.progress(0); job.note = ""; return make1(Object.assign(job, { info: i }));
	}
}
async function make1(job) {
	let info = job.info; const { ext, o, kind } = job, small = o.act === "shrink"; if (ext === "gif") return gif(job);
	const onlySound = !info.video || C.SOUNDS.test(ext); if (onlySound && !info.audio) throw new Error("There is no sound in this file.");
	if (onlySound) { const l = C.SND[o.level]; const s = soundOpt(ext, info, kind === "sound" && small ? l.kbps : o.kbps, kind === "sound" && (small ? l.mono : o.mono)); return info.way === "own" ? ownWay(job, null, s) : readerWay(job, null, s); }
	const codec = ext === "webm" ? "vp9" : small || !can[o.codec] ? (can[o.codec] ? o.codec : "avc") : o.codec, p = C.videoPlan({ w: info.video.w, h: info.video.h, fps: info.video.fps, dur: info.dur, size: job.file.blob.size }, Object.assign({}, o, { codec })); p.copy = !small && !p.scale && !p.fps && !info.video.hdr && info.video.codec === codec;   /* the picture is copied as it is */
	if (info.alt && !p.copy) info = job.info = info.alt;
	if (p.tooSmall) job.note = "This video is long for that size: expect a poor picture.";
	const a = o.mute || !info.audio ? null : soundOpt(ext, info, small ? p.abps / 1000 : 192, p.mono); let n = 0;
	for (;;) {
		await findEncoder(codec, p.w, p.h, p.bps); let size; try { size = await (info.way === "own" ? ownWay : readerWay)(job, Object.assign({ codec }, p), a); } finally { over = null; }
		if (!p.target || size <= p.target || n++ || job.signal.aborted) return size;
		p.bps = Math.max(40000, Math.round(p.bps * p.target / size * 0.95)); await job.out.restart(); job.progress(0, "Once more, a little smaller");
	}
}
async function output(job) { const F = FORMAT[job.ext], opt = /^(mp4|mov|m4a)$/.test(job.ext) ? { fastStart: job.file.blob.size < 60e6 ? "in-memory" : false } : {}; return new B.Output({ format: new F(opt), target: target(job.out) }); }
/* the system's own way */
async function ownWay(job, v, a) {
	const { info, o } = job, i = input(job.file.blob), out = await output(job), small = o.act === "shrink"; let cv = null, g = null;
	const keep = v && v.copy;
	const vo = !v ? { discard: true } : keep ? { codec: v.codec } : Object.assign({ codec: v.codec, forceTranscode: small, keyFrameInterval: small ? 5 : 2 }, quality(v, v.codec), v.scale ? { width: v.w, height: v.h, fit: "fill" } : {}, v.fps ? { frameRate: v.fps } : {}, info.video.hdr ? { forceTranscode: true, processedWidth: v.w, processedHeight: v.h, process: s => { if (!cv) { cv = new OffscreenCanvas(v.w, v.h); g = cv.getContext("2d", { alpha: false }); } s.draw(g, 0, 0, v.w, v.h); return cv; } } : {});   /* HDR: drawn into an ordinary 8-bit picture */
	const same = a && !small && a.codec !== "pcm-s16" && info.audio.codec === a.codec && job.kind === "video" && !C.SOUNDS.test(job.ext);
	const ao = !a ? { discard: true } : same ? { codec: a.codec } : Object.assign({ forceTranscode: !!a.bitrate && (job.kind === "sound" || small) }, a);
	const c = await B.Conversion.init({ input: i, output: out, tracks: "primary", video: vo, audio: ao, showWarnings: false }), stop = () => c.cancel().catch(() => { });
	const lost = c.discardedTracks.filter(d => d.reason !== "discarded_by_user" && (d.track.type === "video" ? v : a)); if (!c.isValid || lost.some(d => d.track.type === (v ? "video" : "audio"))) throw new Error("This device can't make " + job.ext.toUpperCase() + " from this file."); if (lost.length) job.note = "The sound could not be kept.";
	c.onProgress = f => job.progress(f); job.signal.addEventListener("abort", stop); try { if (job.signal.aborted) throw new DOMException("Stopped", "AbortError"); await c.execute(); } catch (e) { if (job.signal.aborted) throw new DOMException("Stopped", "AbortError"); throw e; } finally { job.signal.removeEventListener("abort", stop); i.dispose?.(); }
	job.copied = !!keep; return job.out.size;
}
/* our reader's way: pictures and sound come decoded, the encoders are the same */
async function readerWay(job, v, a) {
	const { info } = job, out = await output(job), r = new Reader(), stop = () => r.end(); job.signal.addEventListener("abort", stop); let last = -1, lastA = 0, first = null;
	try {
		await r.ask("open", { blob: job.file.blob, name: job.file.name }); await r.ask("pick", { v: v ? info.pickV : -1, a: a ? info.pickA : -1 }); let vs = null, as = null; const rate = v && v.fps || 0;
		if (v) { const rot = info.video.rot, turned = rot % 180 !== 0, tw = turned ? v.h : v.w, th = turned ? v.w : v.h, scale = tw !== (info.video.cw & ~1) || th !== (info.video.ch & ~1); vs = new B.VideoSampleSource(Object.assign({ codec: v.codec, keyFrameInterval: 3, sizeChangeBehavior: "fill" }, quality(v, v.codec), scale || rate ? { transform: Object.assign({}, scale ? { width: tw, height: th, fit: "fill" } : {}, rate ? { frameRate: rate } : {}) } : {})); out.addVideoTrack(vs, { rotation: rot || 0 }); }
		if (a) { const t = {}; if (a.sampleRate) t.sampleRate = a.sampleRate; if (a.numberOfChannels === 1) t.numberOfChannels = 1; as = new B.AudioSampleSource(Object.assign({ codec: a.codec }, a.bitrate ? { bitrate: a.bitrate } : {}, Object.keys(t).length ? { transform: t } : {})); out.addAudioTrack(as); }
		if (info.meta && out.setMetadataTags) { const m = info.meta, tags = {}; if (m.title) tags.title = m.title; if (m.artist) tags.artist = m.artist; if (m.album) tags.album = m.album; if (Object.keys(tags).length) out.setMetadataTags(tags); }
		await out.start(); const more = () => { const q = r.ask("next", { max: 4 }); q.catch(() => { }); return q; }; let ask = more(), end = false;   /* one step ahead */
		while (!end) {
			const l = await ask; if (l[l.length - 1] !== null) ask = more(); else end = true;
			for (const p of l) {
				if (!p) break; if (p.kind === "picture") { let t = isFinite(p.t) ? p.t : last + 1 / info.video.fps; if (first === null) first = Math.max(0, t); t = Math.max(0, t); if (t <= last) t = last + 0.0005; const s = new B.VideoSample(frameOf(p, t), { timestamp: t, duration: p.d || 1 / info.video.fps }); last = t; await vs.add(s); s.close(); job.progress(info.dur ? Math.min(0.99, t / info.dur) : 0); }
				else { const len = p.n / p.rate; let t = isFinite(p.t) ? Math.max(0, p.t) : lastA; if (Math.abs(t - lastA) < 0.08) t = lastA; if (t < lastA - 0.08) continue; const s = new B.AudioSample({ data: new Float32Array(p.data), format: "f32", numberOfChannels: p.ch, sampleRate: p.rate, timestamp: t }); lastA = t + len; await as.add(s); s.close(); if (!v) job.progress(info.dur ? Math.min(0.99, t / info.dur) : 0); }
			}
			if (job.signal.aborted) throw new DOMException("Stopped", "AbortError");
		}
		if (v && last < 0) throw new Error("The picture of this file can't be read."); await out.finalize(); return job.out.size;
	} catch (e) { if (out.state !== "finalized") out.cancel().catch(() => { }); if (job.signal.aborted) throw new DOMException("Stopped", "AbortError"); throw e; } finally { job.signal.removeEventListener("abort", stop); r.end(); }
}
/* video -> moving GIF. frames come at an even beat */
async function gif(job) {
	const { info, o } = job; if (!info.video) throw new Error("There is no picture in this file."); const d = C.gifSize(info.video.w, info.video.h, o.gifw), fps = Math.min(o.giffps, info.video.fps || 30), cv = new OffscreenCanvas(d.w, d.h), g = cv.getContext("2d", { willReadFrequently: true }), e = GIFEncoder({ auto: false, initialCapacity: 1048576 }), delay = 1000 / fps; let pos = 0, k = 0;
	const flush = async () => { const b = e.bytes(); if (b.length) { await job.out.write(b, pos); pos += b.length; e.reset(); } }, add = async () => { const px = g.getImageData(0, 0, d.w, d.h).data, pal = quantize(px, 256, { format: "rgb565" }), ix = applyPalette(px, pal, "rgb565"); if (!k) e.writeHeader(); e.writeFrame(ix, d.w, d.h, { palette: pal, first: k === 0, delay: (Math.round((k + 1) * delay / 10) - Math.round(k * delay / 10)) * 10, repeat: 0 }); k++; if (e.bytesView().length > 4e6) await flush(); if (k % 4 === 0) await new Promise(r => setTimeout(r)); if (job.signal.aborted) throw new DOMException("Stopped", "AbortError"); };
	if (info.way === "own") {
		const i = input(job.file.blob); try { const t = await i.getPrimaryVideoTrack(), s = new B.CanvasSink(t, { width: d.w, height: d.h, fit: "fill", poolSize: 2 }), t0 = await t.getFirstTimestamp(), n = Math.max(1, Math.floor((info.dur - 0.001) * fps)), times = Array.from({ length: n }, (x, q) => t0 + q / fps); for await (const c of s.canvasesAtTimestamps(times)) { if (c) g.drawImage(c.canvas, 0, 0, d.w, d.h); await add(); job.progress(k / n); } } finally { i.dispose?.(); }
	} else {
		const r = new Reader(); try { await r.ask("open", { blob: job.file.blob, name: job.file.name }); await r.ask("pick", { v: info.pickV, a: -1 }); let next = 0, more = true; while (more) for (const p of await r.ask("next", { max: 4 })) { if (!p) { more = false; break; } if (p.t + 1e-6 < next) continue; const f = frameOf(p, 0); drawTurned(g, f, info.video.rot, d.w, d.h); f.close(); await add(); next = k / fps; job.progress(info.dur ? Math.min(0.99, p.t / info.dur) : 0); } } finally { r.end(); }
	}
	e.finish(); await flush(); return job.out.size;
}
window.MESMedia = { probe, thumb, make, still, abilities, can, frameOf, ready: aacReady };
window.dispatchEvent(new Event("mes-media"));
