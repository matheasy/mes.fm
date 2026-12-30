// node tool_apps_src/video-tests.js  -- MESVed: timeline maths of the MES Video Editor (mes.fm/video)
"use strict";
const V = require("./video/lib.js");
let pass = 0, fail = 0;
function ok(c, m) { if (c) pass++; else { fail++; console.log("FAIL:", m); } }
function near(a, b, tol, m) { ok(Math.abs(a - b) <= (tol || 1e-9), m + " (got " + a + ", want " + b + ")"); }
function eq(a, b, m) { ok(JSON.stringify(a) === JSON.stringify(b), m + " (got " + JSON.stringify(a) + ", want " + JSON.stringify(b) + ")"); }
function clip(o) { return V.clipDefaults(Object.assign({ id: "c" + Math.random().toString(36).slice(2, 7), type: "video", track: "v1", media: "m1", start: 0, in: 0, out: 10 }, o)); }
function proj(clips) { const p = V.newProject(); p.clips = clips; return p; }

// timing + speed
{
	const c = clip({ start: 5, in: 2, out: 8, speed: 2 });
	near(V.dur(c), 3, 0, "duration at 2x"); near(V.end(c), 8, 0, "end"); near(V.srcAt(c, 6), 4, 0, "source time at 2x"); near(V.timeAtSrc(c, 4), 6, 0, "inverse");
}
// placing without overlap
{
	const a = clip({ id: "a", start: 0, out: 5 }), b = clip({ id: "b", start: 10, out: 5 }), p = proj([a, b]);
	ok(V.canPlace(p, "v1", 5, 5), "fits exactly in the gap"); ok(!V.canPlace(p, "v1", 4, 2), "overlaps a"); ok(!V.canPlace(p, "v1", -1, 1), "no negative start");
	ok(V.canPlace(p, "v1", 2, 2, { a: 1 }), "ignoring the moved clip");
	near(V.fitOnTrack(p, "v1", 4, 3), 5, 1e-9, "pushed into the gap"); near(V.fitOnTrack(p, "v1", 9, 6), 15, 1e-9, "too long for the gap -> after b");
	near(V.fitOnTrack(p, "v1", 3, 3, { a: 1 }), 3, 1e-9, "own place ignored"); near(V.duration(p), 15, 0, "project duration");
}
// snapping
{
	const p = proj([clip({ id: "a", start: 0, out: 5 })]); p.marks.in = 7;
	const pts = V.snapPoints(p, null, [3.2]);
	eq(V.snap(5.05, pts, 0.1), { t: 5, snapped: true, point: 5 }, "snaps to the clip end");
	eq(V.snap(7.3, pts, 0.1).snapped, false, "too far");
	near(V.snap(3.25, pts, 0.1).t, 3.2, 1e-9, "snaps to the playhead");
	ok(V.snapPoints(p, { a: 1 }).indexOf(5) < 0, "own edges ignored");
}
// split
{
	const c = clip({ id: "a", start: 10, in: 1, out: 9, speed: 2, fin: 0.5, fout: 0.5 });
	const r = V.split(c, 12, "b");
	near(r[0].out, 5, 1e-9, "left out point at source 5"); near(r[1].in, 5, 1e-9, "right in point"); near(r[1].start, 12, 0, "right start");
	near(V.end(r[0]), 12, 1e-9, "left ends at the cut"); near(V.end(r[1]), V.end(c), 1e-9, "right ends where the clip ended");
	eq([r[0].fin, r[0].fout, r[1].fin, r[1].fout], [0.5, 0, 0, 0.5], "fades stay on the outer ends");
	ok(V.split(c, 10, "x") === null && V.split(c, 14, "x") === null, "no split at the edges");
	const t = clip({ type: "text", start: 0, in: 0, out: 6 }), rt = V.split(t, 2, "t2");
	eq([rt[0].in, rt[0].out, rt[1].in, rt[1].out, rt[1].start], [0, 2, 0, 4, 2], "titles split by length");
}
// trim
{
	const c = clip({ start: 10, in: 4, out: 8 });
	eq(V.trim(c, "l", 8, { mediaDur: 20 }), { start: 8, in: 2, out: 8 }, "left edge out: earlier in point");
	eq(V.trim(c, "l", 2, { mediaDur: 20 }), { start: 6, in: 0, out: 8 }, "cannot go before the start of the media");
	eq(V.trim(c, "l", 9, { mediaDur: 20, lo: 9.5 }), { start: 9.5, in: 3.5, out: 8 }, "stops at the clip before");
	eq(V.trim(c, "r", 30, { mediaDur: 20 }), { start: 10, in: 4, out: 20 }, "right edge stops at the media end");
	eq(V.trim(c, "r", 13, { mediaDur: 20, hi: 12 }), { start: 10, in: 4, out: 6 }, "right edge stops at the next clip");
	const s = clip({ type: "image", start: 2, in: 0, out: 5 });
	eq(V.trim(s, "l", 0, { mediaDur: Infinity }), { start: 0, in: 0, out: 7 }, "a still image grows to the left");
	eq(V.trim(s, "r", 20, { mediaDur: Infinity }), { start: 2, in: 0, out: 18 }, "and to the right");
	const f = clip({ start: 0, in: 0, out: 10, speed: 2 }); eq(V.trim(f, "r", 4, { mediaDur: 10 }), { start: 0, in: 0, out: 8 }, "speed: 4 s on the timeline = 8 s of source");
}
// delete, ripple, range
{
	const a = clip({ id: "a", start: 0, out: 5 }), b = clip({ id: "b", start: 5, out: 5 }), c = clip({ id: "c", start: 10, out: 5 }), d = clip({ id: "d", track: "a1", type: "audio", start: 6, out: 4 });
	const p = V.removeClips(proj([a, b, c, d]), ["b"], true);
	eq(p.clips.map(x => [x.id, x.start]), [["a", 0], ["c", 5], ["d", 6]], "ripple delete closes the gap on that track only");
	const q = proj([clip({ id: "a", start: 0, in: 0, out: 10 }), clip({ id: "t", type: "text", start: 0, in: 0, out: 10, track: "v2" })]);
	V.removeRange(q, 3, 5, () => "n");
	const s = q.clips.map(x => [x.id, x.start, x.in, x.out]).sort();
	eq(s, [["a", 0, 0, 3], ["n", 3, 5, 10], ["n", 3, 0, 5], ["t", 0, 0, 3]].sort(), "range cut out of both tracks, gap closed");
	near(V.duration(q), 8, 1e-9, "2 seconds shorter");
	const lk = proj([clip({ id: "a", start: 0, out: 10 })]); lk.tracks[0].lock = true; V.removeRange(lk, 2, 4); near(V.duration(lk), 10, 0, "locked tracks untouched");
}
// visibility, fades, cross-fades, gain
{
	const a = clip({ id: "a", start: 0, out: 5, fin: 1 }), b = clip({ id: "b", start: 5, in: 2, out: 7, xin: 1 }), top = clip({ id: "t", type: "text", track: "v1", start: 0, out: 10 });
	a.track = b.track = "v2";
	const p = proj([a, b, top]);
	near(V.envelope(a, 0.5), 0.5, 1e-9, "fade in halfway");
	let L = V.layersAt(p, 4.5);
	eq(L.map(x => x.clip.id), ["a", "b", "t"], "during the cross-fade both clips, the top track last");
	near(L[1].alpha, 0.5, 1e-9, "incoming clip half way"); near(L[1].src, 1.5, 1e-9, "pre-roll shows the source before its in point");
	near(V.gainAt(p, a, 4.5), 0.5, 1e-9, "outgoing sound fades"); near(V.gainAt(p, b, 4.5), 0.5, 1e-9, "incoming sound fades in");
	near(V.gainAt(p, b, 6), 1, 1e-9, "after the cross-fade full volume");
	p.tracks[0].hide = true; eq(V.layersAt(p, 6).map(x => x.clip.id), ["b"], "hidden track not drawn");
	p.tracks[1].mute = true; near(V.gainAt(p, b, 6), 0, 0, "muted track silent");
	ok(V.layersAt(p, 20).length === 0, "nothing after the end");
	const g = V.gainCurve(proj([clip({ id: "z", start: 0, out: 1, fout: 1 })]), V.clipDefaults(clip({ id: "z", start: 0, out: 1, fout: 1 })), 0, 48000, 48000);
	ok(g[0] > 0.99 && g[47999] < 0.01 && g[24000] > 0.45 && g[24000] < 0.55, "gain curve follows the fade-out");
}
// mixing + resampling
{
	const rate = 48000, src = new Float32Array(rate); for (let i = 0; i < rate; i++) src[i] = Math.sin(2 * Math.PI * 440 * i / rate);
	const out = [new Float32Array(1000)];
	V.mixInto(out, 0, 1000, { start: 0, rate: rate, ch: [src] }, 0, 1 / rate, null);
	let err = 0; for (let i = 0; i < 1000; i++) err = Math.max(err, Math.abs(out[0][i] - src[i])); ok(err < 1e-6, "same rate copies exactly");
	const r44 = V.resample([src.subarray(0, 4800)], 48000, 44100); near(r44[0].length, 4410, 0, "48k -> 44.1k length");
	let e2 = 0; for (let i = 10; i < 4400; i++) e2 = Math.max(e2, Math.abs(r44[0][i] - Math.sin(2 * Math.PI * 440 * i / 44100))); ok(e2 < 2e-3, "resampled sine stays a sine (" + e2.toFixed(5) + ")");
	const twice = [new Float32Array(100)]; V.mixInto(twice, 0, 100, { start: 0, rate: rate, ch: [src] }, 0, 2 / rate, null); near(twice[0][10], src[20], 1e-6, "2x speed reads every other sample");
	const lim = [new Float32Array([2, -3, 0.5])]; V.limit(lim); ok(lim[0][0] <= 1 && lim[0][1] >= -1 && lim[0][2] === 0.5, "limiter");
}
// loudness
{
	const rate = 48000, n = rate * 3, l = new Float32Array(n), r = new Float32Array(n);
	for (let i = 0; i < n; i++) { l[i] = Math.sin(2 * Math.PI * 997 * i / rate); }
	near(V.lufs([l, new Float32Array(n)], rate), -3.01, 0.05, "997 Hz full-scale sine, one channel = -3.01 LUFS");
	for (let i = 0; i < n; i++) r[i] = l[i];
	near(V.lufs([l, r], rate), 0, 0.05, "both channels = 0 LUFS");
	const q = l.map(x => x * 0.1); near(V.lufs([q], rate), -23.01, 0.05, "-20 dB sine = -23 LUFS");
	ok(V.lufs([new Float32Array(n)], rate) === -Infinity, "silence");
	{ const m = new V.LufsMeter(rate); for (let o = 0; o < n; o += 7001) m.push([l.subarray(o, Math.min(n, o + 7001)), r.subarray(o, Math.min(n, o + 7001))]); near(m.result(), V.lufs([l, r], rate), 1e-3, "meter in pieces = in one go"); near(m.peak, 1, 1e-3, "meter peak"); }
	{ const m = new Float32Array(44100 * 3); for (let i = 0; i < m.length; i++) m[i] = Math.sin(2 * Math.PI * 997 * i / 44100); near(V.lufs([m], 44100), -3.01, 0.05, "44.1 kHz K-weighting"); }
	near(V.normalizeGain(-23, 0.1, -16, -1), Math.pow(10, 7 / 20), 1e-9, "+7 dB to reach -16");
	near(V.normalizeGain(-30, 0.8, -16, -1), Math.pow(10, -1 / 20) / 0.8, 1e-9, "peak ceiling wins");
	const pk = V.peaks([new Float32Array([0, 0.25, -1, 0])], 4, 2); eq(Array.from(pk), [128, 255], "waveform peaks");
}
// placement
{
	const r = V.place(1920, 1080, { x: 0.5, y: 0.5, scale: 1 }, 1280, 720); eq([r.dx, r.dy, r.dw, r.dh], [0, 0, 1280, 720], "fits a 16:9 frame");
	const s = V.place(1080, 1080, { x: 0.5, y: 0.5, scale: 0.5 }, 1920, 1080); eq([r.sx, s.dw, s.dh, s.dx, s.dy], [0, 540, 540, 690, 270], "square at half size, centred");
	const c = V.place(100, 100, { x: 0.5, y: 0.5, scale: 1, crop: { l: 0.5, t: 0, r: 0, b: 0 } }, 100, 100); eq([c.sx, c.sw, c.dx, c.dw], [50, 50, 50, 50], "crop keeps the right half where it was");
	ok(V.hit(s, 700, 300) && !V.hit(s, 10, 10), "hit test");
	eq(V.exportSize({ w: 2672, h: 1504 }, "1080"), { w: 1918, h: 1080 }, "owner's 2672x1504 at 1080p");
	eq(V.exportSize({ w: 2672, h: 1504 }, "project"), { w: 2672, h: 1504 }, "same as the project");
	ok(V.bitrate(1920, 1080, 30, "balanced") > 4e6 && V.bitrate(1920, 1080, 30, "balanced") < 8e6, "1080p30 bitrate");
	eq(V.avcCodec(1920, 1080, 30), "avc1.640028", "level 4.0 for 1080p30"); eq(V.avcCodec(1280, 720, 30), "avc1.64001f", "level 3.1 for 720p30"); eq(V.avcCodec(3840, 2160, 30), "avc1.640033", "level 5.1 for 4K");
}
// time codes, ticks, history, normalize
{
	eq(V.tc(3723.5, 30), "1:02:03;15", "time code"); eq(V.tc(5, 30), "0:05;00", "short"); near(V.parseTime("1:02:03;15", 30), 3723.5, 1e-9, "parse time code"); near(V.parseTime("90"), 90, 0, "parse seconds");
	ok(V.parseTime("a:b") === null, "bad time"); eq(V.short(65.25), "1:05.3", "short time");
	near(V.tickStep(100), 1, 0, "1 s ticks at 100 px/s"); near(V.tickStep(2), 60, 0, "1 min ticks when zoomed out");
	const h = new V.History(3); ["a", "b", "c", "d"].forEach(x => h.push(x)); eq(h.undo(), "c", "undo"); eq(h.undo(), "b", "undo 2"); ok(h.undo() === null, "only 3 kept"); eq(h.redo(), "c", "redo"); h.push("e"); ok(!h.canRedo(), "new edit drops redo");
	const n = V.normalize({ w: 1921, h: 1080, fps: 500, tracks: [{ id: "v1", kind: "v" }, { id: "bad", kind: "x" }], clips: [{ id: "a", track: "v1", start: 0, in: 0, out: 2 }, { id: "b", track: "bad", start: 0, in: 0, out: 2 }, { id: "c", track: "v1", start: 0, in: 2, out: 1 }] });
	eq([n.w, n.fps, n.tracks.length, n.clips.length, n.clips[0].speed], [1920, 120, 1, 1, 1], "normalize a loaded project");
	ok(V.frameSnap(1.016, 30) === 1, "frame snap");
}
/* WAV for the noise-removed sound at other preview speeds */
{
	var wv = new DataView(V.wav16([new Float32Array([0, 0.5, -1, 2]), new Float32Array([1, -0.5, 0, 0])], 48000));
	ok(wv.byteLength === 44 + 16 && String.fromCharCode(wv.getUint8(8), wv.getUint8(9), wv.getUint8(10), wv.getUint8(11)) === "WAVE", "WAV header");
	ok(wv.getUint16(22, true) === 2 && wv.getUint32(24, true) === 48000 && wv.getUint16(34, true) === 16, "2 channels, 48 kHz, 16-bit");
	ok(wv.getInt16(44, true) === 0 && wv.getInt16(46, true) === 32767 && wv.getInt16(48, true) === 16384 && wv.getInt16(52, true) === -32768 && wv.getInt16(56, true) === 32767, "interleaved, clipped to the 16-bit range");
}

/* magnetic tracks */
{
	const a = clip({ id: "a", start: 3, out: 5 }), b = clip({ id: "b", start: 12, out: 4 }), c = clip({ id: "c", start: 20, out: 2 }), p = proj([b, a, c]);
	V.pack(p, "v1"); eq([a.start, b.start, c.start], [0, 5, 9], "pack closes every gap, keeping the order");
	V.removeClips(p, ["b"], false); V.pack(p, "v1"); eq([a.start, c.start], [0, 5], "after a delete the clips close up");
	const d = clip({ id: "d", out: 3 }); p.clips.push(d);
	V.magnetInsert(p, "v1", "d", 1); eq([d.start, a.start, c.start], [0, 3, 8], "dropped near the start: goes first");
	V.magnetInsert(p, "v1", "d", 4.5); eq([a.start, d.start, c.start], [0, 5, 8], "dropped past a's middle: goes after a");
	V.magnetInsert(p, "v1", "d", 50); eq([a.start, c.start, d.start], [0, 5, 7], "dropped far right: last, no gap");
	V.magnetInsert(p, "v1", "d", 50); eq([a.start, c.start, d.start], [0, 5, 7], "same place again: stable");
	const q = proj([clip({ id: "x", start: 4, out: 2 }), clip({ id: "y", start: 9, out: 2, track: "v2" })]); q.tracks[0].mag = true;
	V.applyMagnets(q); eq([V.clip(q, "x").start, V.clip(q, "y").start], [0, 9], "only magnetic tracks are packed");
	const gq = proj([clip({ id: "gx", start: 4, out: 2, grp: "G" }), clip({ id: "gy", start: 5, out: 2, track: "v2", grp: "G" }), clip({ id: "gz", start: 20, out: 2, track: "v2" })]); gq.tracks[0].mag = true;
	V.applyMagnets(gq); eq([V.clip(gq, "gx").start, V.clip(gq, "gy").start, V.clip(gq, "gz").start], [0, 1, 20], "a packed clip's group member on another track moves with it");
	const n = V.normalize({ tracks: [{ id: "v1", kind: "v", mag: true, h: 9999 }, { id: "a1", kind: "a", h: 120 }], clips: [] });
	eq([n.tracks[0].mag, n.tracks[0].h, n.tracks[1].mag, n.tracks[1].h], [true, V.ROW_MAX, false, 120], "magnet and track height are kept (height clamped)");
	eq([V.rowH({ kind: "a" }), V.rowH({ kind: "v", h: 10 })], [V.ROW_DEFAULT.a, V.ROW_MIN], "row heights");
}
/* separated audio + links */
{
	const v = clip({ id: "v", track: "v2", start: 2, in: 1, out: 9, vol: 0.5, afx: { level: { on: true } } }), p = proj([v]);
	let made = 0;
	const a = V.separateAudio(p, "v", "a", "L1", () => { made++; const t = { id: "a9", kind: "a", name: "Audio 9" }; p.tracks.push(t); return t; });
	ok(a && a.type === "audio" && a.track === "v1" && made === 0, "the sound goes to the first free layer above the video");
	eq([a.start, a.in, a.out, a.vol, a.link, v.link, v.noAudio, !!a.afx, v.afx], [2, 1, 9, 0.5, "L1", "L1", true, true, null], "audio clip copies timing, volume and effects; video goes silent");
	near(V.gainAt(p, v, 3), 0, 0, "the video clip itself makes no sound now"); near(V.gainAt(p, a, 3), 0.5, 1e-9, "the audio clip does");
	eq(V.withLinks(p, ["v"]).sort(), ["a", "v"], "selecting one selects its partner");
	v.start = 5; V.syncLinks(p); near(a.start, 5, 0, "partner follows the video");
	const r = V.splitAt(p, ["a"], 7, (() => { let k = 0; return () => "n" + (++k); })(), 1 / 30);
	eq(r.length, 2, "splitting one splits both"); const rv = p.clips.filter(c => r.indexOf(c.id) >= 0);
	ok(rv[0].link && rv[0].link === rv[1].link && rv[0].link !== "L1", "right halves share a new link"); eq(V.partners(p, V.clip(p, "v")).map(c => c.id), ["a"], "left halves keep theirs");
	const b2 = V.clip(p, "a"); b2.vol = 0.8; p.clips = p.clips.filter(c => r.indexOf(c.id) < 0); V.joinAudio(p, "v"); const v2 = V.clip(p, "v"); ok(!V.clip(p, "a") && !v2.noAudio && v2.vol === 0.8 && v2.link === null, "join puts the sound back");
	ok(V.separateAudio(p, "v", "z", "L2") && V.unlink(p, "v") && v2.link === null && V.clip(p, "z").link === null, "unlink");
	const q = proj([clip({ id: "v", start: 0, out: 4 }), clip({ id: "o", type: "audio", track: "a1", start: 1, out: 2 })]);
	q.clips.push(clip({ id: "o2", track: "v2", start: 0, out: 3 }));
	const a2 = V.separateAudio(q, "v", "a", "L", () => { const t = { id: "a2", kind: "v" }; q.tracks.push(t); return t; });
	eq(a2.track, "a2", "no layer above it: a new one is made");
	const lg = V.normalize({ tracks: [{ id: "v1", kind: "v", name: "Video 2" }, { id: "x", kind: "v", name: "B-roll" }, { id: "a1", kind: "a", name: "Audio 1" }], clips: [{ id: "s", type: "audio", track: "a1", start: 0, in: 0, out: 2 }] });
	eq(lg.tracks.map(t => t.kind + ":" + t.name), ["v:Layer 3", "v:B-roll", "v:Layer 1"], "old tracks become layers (own names kept)");
	ok(V.soundOnly(lg, lg.tracks[2]) && V.rowH(lg.tracks[2], lg) === V.ROW_DEFAULT.a && V.rowH(lg.tracks[0], lg) === V.ROW_DEFAULT.v, "a sound-only layer is taller");
	ok(V.layersAt({ tracks: lg.tracks, clips: [V.clipDefaults({ id: "s", type: "audio", track: "a1", start: 0, in: 0, out: 2 })] }, 1).length === 0, "sound clips are never drawn");
	const m = proj([clip({ id: "v", track: "v2", start: 3, out: 4 }), clip({ id: "w", track: "v2", start: 0, out: 2 })]); m.tracks[1].mag = true;
	V.separateAudio(m, "v", "va", "LL"); V.applyMagnets(m); eq([V.clip(m, "v").start, V.clip(m, "va").start], [2, 2], "partner follows a packed video");
	// magnet on the SOUND's layer: the video moves with it, only as far as its own layer allows
	const n2 = proj([clip({ id: "v", track: "v2", start: 5, out: 4 }), clip({ id: "blk", track: "v2", start: 0, out: 2 }), clip({ id: "s0", type: "audio", track: "a1", start: 0, out: 1 })]);
	V.separateAudio(n2, "v", "va", "L9"); const va = V.clip(n2, "va"); va.track = "a1"; n2.tracks[2].mag = true; V.applyMagnets(n2);
	eq([V.clip(n2, "s0").start, va.start, V.clip(n2, "v").start], [0, 2, 2], "linked video moves with its packed sound, stopping at the clip before it");
}
/* audio effects */
{
	near(V.compStatic(-30, -24, 4, 0), 0, 1e-9, "below the threshold: no change"); near(V.compStatic(-12, -24, 4, 0), -9, 1e-9, "12 dB over at 4:1 -> 9 dB less");
	near(V.compStatic(-24, -24, 4, 6), -0.75 * 9 / 12, 1e-9, "soft knee at the threshold"); ok(V.compStatic(-27.1, -24, 4, 6) === 0, "below the knee");
	near(V.compMakeup({ thr: -24, ratio: 1, knee: 0, makeup: null }), 0, 1e-12, "no compression, no make-up"); near(V.compMakeup({ thr: -20, ratio: 2, knee: 0, makeup: null }, -10), 5, 1e-9, "auto make-up = the reduction at the reference level"); near(V.compMakeup({ thr: -24, ratio: 3, knee: 0, makeup: null }), 4, 1e-9, "default reference -18 dBFS"); near(V.compMakeup({ thr: -24, ratio: 3, knee: 0, makeup: -2 }), -2, 0, "manual make-up");
	const hop = 0.01, lv = new Float32Array(300).fill(-6), cg = V.compGain(lv, { thr: -24, ratio: 3, knee: 0, att: 0.01, rel: 0.2 }, hop);
	near(cg[299], -12, 0.01, "steady state 18 dB over at 3:1 -> -12 dB"); ok(cg[0] > -12 && cg[0] < 0, "attack takes a moment");
	const rel = V.compGain(new Float32Array(400).map((x, i) => i < 200 ? -6 : -40), { thr: -24, ratio: 3, knee: 0, att: 0.01, rel: 0.2 }, hop);
	ok(rel[205] < -6 && rel[399] > -0.1, "release brings the gain back slowly");
	// leveler: 5 s quiet speech (-35), 3 s silence, 5 s loud (-12): both end near the target, the silence is not boosted further
	const rms = new Float32Array(1300).map((x, i) => i < 500 ? -35 : i < 800 ? -90 : -12), o = Object.assign({}, V.AFX_DEFAULT.level, { target: -20, maxUp: 20, maxDown: 20 });
	const lg = V.levelGain(rms, o, hop);
	near(rms[250] + lg[250], -20, 0.3, "quiet part raised to the target"); near(rms[1050] + lg[1050], -20, 0.3, "loud part lowered to the target");
	ok(Math.abs(lg[650] - lg[490]) < 4, "gain held through the silence"); ok(lg.every(g => g <= 20 && g >= -20), "within the limits");
	const lim = V.levelGain(new Float32Array(200).fill(-60), Object.assign({}, o, { gate: -70, maxUp: 6 }), hop); near(lim[100], 6, 1e-6, "max boost caps it");
	const lev = V.levels([new Float32Array(4800).map((x, i) => i < 2400 ? 0.5 : 0.05)], 48000, 0.01, 2);
	eq([lev.rms.length, lev.start], [10, 2], "10 ms blocks"); near(lev.rms[0], V.db(0.5), 1e-4, "RMS of a constant"); near(lev.peak[9], V.db(0.05), 1e-4, "peak");
	const env = V.fxEnvelope({ start: 1, hop: hop, rms: rms, peak: rms }, V.afxOf({ afx: { level: { on: true, target: -20, maxUp: 20, maxDown: 20 } } }));
	near(V.db(V.envAt(env, 1 + 2.5)), lg[250], 0.05, "envelope = the leveler alone"); near(V.envAt(env, -5), env.g[0], 0, "before the start: first value");
	const env1 = V.fxEnvelope({ start: 0, hop: hop, rms: rms, peak: rms }, V.afxOf({})); ok(env1.g.every(g => g === 1), "no effect on: unity");
	const both = V.fxEnvelope({ start: 0, hop: hop, rms: rms, peak: rms }, V.afxOf({ afx: { level: { on: true, maxUp: 20, maxDown: 20 }, comp: { on: true, thr: -30, ratio: 2, knee: 0, makeup: 0 } } }));
	near(rms[250] + V.db(both.g[250]), -25, 0.4, "leveler to -20 then 2:1 above -30 -> -25");
	const pre = V.activePrefix({ rms: rms }, -45);
	near(V.presenceAt({ start: 0, hop: hop, rms: rms }, pre, 2, 0.25), 1, 0, "voice present"); near(V.presenceAt({ start: 0, hop: hop, rms: rms }, pre, 6.5, 0.25), 0, 0, "silence");
	near(V.presenceAt({ start: 0, hop: hop, rms: rms }, pre, 5, 0.25), 1, 0, "edge ramps (half the window active = full)");
	ok(V.afxOn({ afx: { duck: { on: true } } }) && !V.afxOn({ afx: { comp: { on: false } } }) && !V.afxOn({}), "afxOn");
	const p = proj([clip({ id: "a", type: "audio", track: "a1", vol: 0.5, out: 4 })]), g = V.gainCurve(p, p.clips[0], 1, 10, 48000, () => 2); near(g[5], 1, 1e-9, "extra gain multiplies the curve");
}
/* waveform + canvas size */
{
	eq([V.encDb(1), V.encDb(0), V.encDb(1e-6)], [255, 0, 0], "byte levels"); near(V.decDb(V.encDb(0.5)), V.db(0.5), 0.2, "round trip");
	const w = V.wave([new Float32Array(960).map((x, i) => i < 480 ? (i % 2 ? 0.5 : -0.5) : 0)], 48000, 100);
	eq(w.pk.length, 2, "two bins"); near(V.decDb(w.pk[0]), V.db(0.5), 0.2, "peak of bin 0"); near(V.decDb(w.rms[0]), V.db(0.5), 0.2, "RMS of a square wave"); ok(w.pk[1] === 0, "silent bin");
	eq([V.waveY(0), V.waveY(-27), V.waveY(-80), V.waveY(-6, "lin") > 0.49 && V.waveY(-6, "lin") < 0.51], [1, 0.5, 0, true], "wave heights");
	eq([V.presetOf(1080, 1920), V.presetOf(1000, 700)], ["1080x1920", "custom"], "preset of a size");
	eq([V.parseSize("1281 x 721"), V.parseSize("1280×720"), V.parseSize("abc"), V.parseSize("9000x100")], [{ w: 1282, h: 722 }, { w: 1280, h: 720 }, null, null], "custom size text");
}

// animations: easing
{
	V.EASES.forEach(function (e) { near(V.ease(e[0], 0), 0, 1e-12, "ease " + e[0] + " starts at 0"); near(V.ease(e[0], 1), 1, 1e-12, "ease " + e[0] + " ends at 1"); });
	near(V.ease("inout", 0.5), 0.5, 1e-12, "smooth is symmetric"); near(V.ease("linear", 0.3), 0.3, 1e-12, "linear");
	ok(V.ease("back", 0.8) > 1, "overshoot goes past the end"); ok(V.ease("out", 0.2) > 0.2 && V.ease("in", 0.2) < 0.2, "out is fast first, in slow first");
	near(V.ease("inout", -1), 0, 0, "clamped below"); near(V.ease("inout", 2), 1, 0, "clamped above");
}
// animations: state over time (zoom in then move, with a slide in from the left)
{
	const c = clip({ start: 10, out: 10, x: 0.5, y: 0.5, scale: 1, anims: [
		{ id: "z", t: 2, d: 2, ease: "linear", to: { scale: 2 } },
		{ id: "m", t: 5, d: 1, ease: "linear", to: { x: 0.25 } },
		{ id: "s", t: 0, d: 1, ease: "linear", from: { x: -0.5 } } ] });
	eq(c.anims.map(a => a.id), ["s", "z", "m"], "kept sorted by start");
	near(V.stateAt(c, 0).x, -0.5, 1e-12, "slide in starts off the frame"); near(V.stateAt(c, 0.5).x, 0, 1e-12, "half way in"); near(V.stateAt(c, 1).x, 0.5, 1e-12, "slide in ends where the clip is");
	near(V.stateAt(c, 1.5).scale, 1, 0, "before the zoom"); near(V.stateAt(c, 3).scale, 1.5, 1e-12, "half way through the zoom"); near(V.stateAt(c, 4).scale, 2, 1e-12, "zoom done");
	near(V.stateAt(c, 4.5).scale, 2, 0, "zoom holds"); near(V.stateAt(c, 5.5).x, 0.375, 1e-12, "moving"); near(V.stateAt(c, 9).x, 0.25, 0, "move holds"); near(V.stateAt(c, 9).scale, 2, 0, "zoom still holds");
	const pos = V.posAt(c, 13); near(pos.scale, 1.5, 1e-12, "posAt takes timeline time"); ok(pos.crop && pos.crop.l === 0, "posAt has a crop");
	near(V.layersAt(proj([c]), 13)[0].pos.scale, 1.5, 1e-12, "layersAt carries the animated position (preview and export draw from it)");
	const f = clip({ start: 0, out: 4, anims: [{ t: 3, d: 1, ease: "linear", to: { op: 0 } }] });
	near(V.layersAt(proj([f]), 3.5)[0].alpha, 0.5, 1e-9, "an opacity animation fades the layer");
}
// animations: who owns a value (dragging at an animation's end changes that keyframe)
{
	const c = clip({ start: 0, out: 10, x: 0.5, anims: [{ id: "a", t: 1, d: 2, to: { x: 0.2 } }, { id: "b", t: 5, d: 1, to: { scale: 2 } }] });
	eq(V.propOwner(c, 0.5, "x"), null, "before: the clip owns x"); eq(V.propOwner(c, 3, "x").id, "a", "at the end of a: a owns x");
	eq(V.propOwner(c, 8, "x").id, "a", "later: still a"); eq(V.propOwner(c, 8, "y"), null, "a never set y");
	ok(V.animRunning(c, 2, 0.01) && !V.animRunning(c, 3, 0.01), "running inside, not at the end");
	V.setPropAt(c, 3, "x", 0.7); near(c.anims[0].to.x, 0.7, 0, "moved the keyframe"); near(c.x, 0.5, 0, "clip value untouched");
	const e = V.setPropAt(c, 6, "x", 0.9, 0.01); eq(e.id, "b", "at the end of b: the change goes into b"); near(c.anims[1].to.x, 0.9, 0, "b now also moves x"); near(V.stateAt(c, 5.5).x, (0.7 + 0.9) / 2, 1e-9, "and moves it during b");
	delete c.anims[1].to.x;
	V.setPropAt(c, 0.2, "x", 0.6); near(c.x, 0.6, 0, "before any animation: the clip's own value"); near(V.stateAt(c, 2).x, 0.65, 1e-12, "the animation now runs from the new start");
}
// animations: split, left trim and cutting a range keep every frame where it was
{
	const mk = () => clip({ id: "k", start: 4, in: 0, out: 10, x: 0.5, scale: 1, anims: [{ id: "a", t: 1, d: 4, ease: "inout", to: { scale: 3, x: 0.1 } }, { id: "b", t: 6, d: 2, to: { rot: 90 } }] });
	const c = mk(), r = V.split(c, 7, "k2");
	for (const t of [4.5, 6, 6.99]) { const a = V.posAt(c, t), b = V.posAt(r[0], t); near(b.scale, a.scale, 1e-9, "left half at " + t); }
	for (const t of [7, 8.2, 9.5, 11, 13.9]) { const a = V.posAt(c, t), b = V.posAt(r[1], t); near(b.scale, a.scale, 1e-9, "right half scale at " + t); near(b.x, a.x, 1e-9, "right half x at " + t); near(b.rot, a.rot, 1e-9, "right half rot at " + t); }
	ok(r[1].anims[0].t < 0, "the running animation carries on with a negative start");
	const c2 = mk(), o = V.trim(c2, "l", 5.5, { mediaDur: 20 }), c3 = Object.assign(JSON.parse(JSON.stringify(c2)), o);
	for (const t of [5.5, 6, 8, 12]) near(V.posAt(c3, t).scale, V.posAt(c2, t).scale, 1e-9, "left trim keeps the animation at " + t);
	const p = proj([mk()]); V.removeRange(p, 6, 8, () => "n");
	const L = p.clips.filter(x => x.start === 4)[0], R = p.clips.filter(x => x.start === 6 && x !== L)[0];
	const orig = mk(); near(V.posAt(R, 6).scale, V.posAt(orig, 8).scale, 1e-9, "after a cut the right part continues the zoom"); near(V.posAt(L, 5.5).scale, V.posAt(orig, 5.5).scale, 1e-9, "left part unchanged");
}
// animations: zoom-n-pan, presets, slots, cleaning
{
	const s = V.baseState(clip({}));
	const z = V.zoomToRect(s, { x: 960, y: 540, w: 960, h: 540 }, 1920, 1080);
	near(z.scale, 2, 1e-12, "zoom to a quarter = 2×"); near(z.x, 0, 1e-12, "pans left"); near(z.y, 0, 1e-12, "pans up");
	// the chosen rectangle really fills the frame: its corner (960,540) lands on (0,0) and (1920,1080) on (1920,1080)
	const pl = V.place(1920, 1080, Object.assign({ crop: { l: 0, t: 0, r: 0, b: 0 } }, z), 1920, 1080), k = pl.dw / 1920;
	near(pl.dx + 960 * k, 0, 1e-6, "rect corner at the frame corner"); near(pl.dx + 1920 * k, 1920, 1e-6, "far corner at the far edge");
	const fr = V.frameRect(1900, 100, 400, 1920, 1080); near(fr.h, 225, 1e-9, "frame-shaped box"); near(fr.x, 1520, 1e-9, "kept inside");
	near(V.animValues("zoomin", s).to.scale, 1.5, 0, "zoom in"); near(V.animValues("slidein-l", s, { w: 960, h: 540 }, 1920, 1080).from.x, -0.26, 1e-12, "slide in starts just off the left");
	near(V.animValues("spin", Object.assign({}, s, { rot: 10 })).to.rot, 370, 0, "spin adds a turn"); eq(V.animValues("zoompan", s, null, 1920, 1080, {}), null, "zoom-n-pan needs a box");
	eq(V.animSlot("end", 0, 1, 5), { t: 4, d: 1 }, "out animations at the end"); eq(V.animSlot("here", 4.6, 1, 5), { t: 4, d: 1 }, "kept inside the clip"); eq(V.animSlot("start", 3, 9, 2), { t: 0, d: 2 }, "never longer than the clip");
	const cl = V.cleanAnims([{ t: "2", d: 0, to: { scale: 99, op: 5, bogus: 1 } }, { t: 1, d: 1 }, null, { t: 0, d: 1, ease: "zzz", from: { x: 0.1 } }]);
	eq(cl.length, 2, "empty / bad animations dropped"); near(cl[1].d, 0.02, 0, "length kept positive"); near(cl[1].to.scale, 40, 0, "scale clamped"); near(cl[1].to.op, 1, 0, "opacity clamped"); ok(!("bogus" in cl[1].to), "unknown props dropped"); eq(cl[0].ease, "inout", "unknown easing -> smooth");
	const n = V.normalize({ tracks: [{ id: "v1", kind: "v" }], clips: [{ id: "q", type: "image", track: "v1", start: 0, in: 0, out: 5, rot: "x", anims: [{ t: 0, d: 1, to: { rot: 45 } }] }] });
	eq([n.clips[0].rot, n.clips[0].anims.length], [0, 1], "project files keep animations, fix a bad rotation");
	ok(V.split(clip({ start: 0, out: 4 }), 2, "z")[1].anims === null, "a clip without animations splits as before");
}
// preview view maths
{
	const v = V.viewFit(1000, 600, 1920, 1080, 20);
	near(v.k, 960 / 1920, 1e-12, "fits the width"); near(v.ox, 20, 1e-9, "margin left"); near(v.oy, (600 - 540) / 2, 1e-9, "centred vertically");
	const w = V.viewZoomAt(v, 2, 500, 300); near((500 - w.ox) / w.k, (500 - v.ox) / v.k, 1e-9, "zoom keeps the point under the pointer");
	const r = V.rotPt(2, 1, 1, 1, 90); near(r.x, 1, 1e-12, "rotate x"); near(r.y, 2, 1e-12, "rotate y");
	eq(V.presetOf(854, 480), "854x480", "480p preset"); eq(V.presetOf(1440, 1080), "1440x1080", "4:3 preset"); ok(V.CANVAS_PRESETS.every(q => V.parseSize(q[0]) && q[2]), "every preset parses and has a group");
}
// go-to box, previous / next clip, magnetic left trim
{
	near(V.parseGoto("4:23;13", 30), 263 + 13 / 30, 1e-9, "go to m:ss;ff"); near(V.parseGoto("1:02:03.5", 30), 3723.5, 1e-9, "go to h:mm:ss.s");
	near(V.parseGoto("263", 30), 263, 0, "plain seconds"); near(V.parseGoto("2m30s", 30), 150, 0, "2m30s"); near(V.parseGoto("1h", 30), 3600, 0, "1h");
	near(V.parseGoto("+10", 30, 5), 15, 0, "relative +"); near(V.parseGoto("-1:00", 30, 100), 40, 0, "relative -"); near(V.parseGoto("15f", 30), 0.5, 1e-9, "frames");
	near(V.parseGoto("0,5", 30), 0.5, 1e-9, "decimal comma"); ok(V.parseGoto("abc", 30) === null && V.parseGoto("", 30) === null && V.parseGoto("1:x", 30) === null, "bad input");
	const p = proj([clip({ id: "a", start: 0, out: 5 }), clip({ id: "b", start: 8, out: 4 })]);
	eq(V.editPoints(p), [0, 5, 8, 12], "edit points"); eq(V.nextEdit(p, 5, 1), 8, "next"); eq(V.nextEdit(p, 5, -1), 0, "previous"); eq(V.nextEdit(p, 6, -1), 5, "previous from inside a gap"); eq(V.nextEdit(p, 12, 1), null, "nothing after the end");
	{ const q = JSON.parse(JSON.stringify(p)); q.tracks.push({ id: "hid", kind: "v", name: "Hidden", hide: true }); q.clips.push(clip({ id: "h", track: "hid", start: 6, out: 1 })); eq(V.editPoints(q), [0, 5, 8, 12], "hidden layer skipped"); eq(V.nextEdit(q, 5, 1), 8, "next skips hidden layer"); }
	const c = clip({ start: 0, in: 20, out: 30 }), o = V.trim(c, "l", -4, { mediaDur: 100, mag: true, minDur: 1 / 30 });
	near(o.start, 0, 0, "magnetic left trim keeps the start"); near(o.in, 16, 1e-9, "and brings back 4 s of media"); near(o.out, 30, 0, "end of media unchanged");
	const o2 = V.trim(clip({ start: 10, in: 2, out: 30 }), "l", 0, { mediaDur: 100, mag: true }); near(o2.in, 0, 0, "cannot go before the start of the media");
	const o3 = V.trim(clip({ start: 10, in: 2, out: 30 }), "l", 13, { mediaDur: 100, mag: true }); near(o3.in, 5, 1e-9, "dragging right hides the start"); near(o3.start, 10, 0, "start kept");
}
{ // .mov sound: AAC settings inside a QuickTime "wave" box (OBS recording's stsd entry)
	const b = Uint8Array.from(Buffer.from("0000009b6d7034610000000000000001000100000000000000020010fffe0000bb800000000004000000000000000000000000020000004f776176650000000c66726d616d7034610000003365736473000000000380808022000200048080801440150000000002710000027100058080800211900680808001020000000800000000000000186368616e00000000006500020000000000000000", "hex")), q = V.esdsAac(b);
	ok(q && q.codec === "mp4a.40.2", "mov esds codec " + (q && q.codec)); ok(q && q.desc.length === 2 && q.desc[0] === 0x11 && q.desc[1] === 0x90, "mov AudioSpecificConfig 48 kHz stereo");
	ok(V.esdsAac(new Uint8Array(20)) === null, "no esds -> null");
	const g = V.aacConfig(48000, 2); ok(g.desc[0] === 0x11 && g.desc[1] === 0x90, "made-up AAC-LC config matches"); ok(V.aacConfig(12345, 2) === null, "odd rate -> null");
}
{   // source times: where each clip begins / ends in its file, listed in timeline order
	const p = { fps: 30, clips: [
		{ id: "b", type: "video", track: "v1", start: 10, in: 263.5, out: 300, media: "m" },
		{ id: "a", type: "video", track: "v1", start: 0, in: 0, out: 10, media: "m" },
		{ id: "t", type: "text", track: "v2", start: 0, in: 0, out: 5 } ] };
	ok(V.hasSource(p.clips[0]) && !V.hasSource(p.clips[2]), "titles have no source times");
	ok(V.srcText(p.clips[0], 30) === "4:23;15 \u2013 5:00;00", "source text " + V.srcText(p.clips[0], 30));
	const L = V.sourceList(p, function () { return "rec.mp4"; });
	ok(L.length === 2 && L[0].indexOf("rec.mp4: 0:00;00") === 0 && L[1].indexOf("4:23;15") > 0, "source list in timeline order");
}
{   // media folder matching
	const idx = V.folderIndex([{ name: "Talk.MP4", size: 100, path: "a/Talk.MP4" }, { name: "intro.mp4", size: 5, path: "intro.mp4" }, { name: "old.avi", size: 9, path: "old.avi" }]);
	ok(V.mediaPlace({ name: "talk.mp4", size: 100, state: "ready" }, idx).s === "in", "same name (any case) and size = in the folder");
	ok(V.mediaPlace({ name: "intro.mp4", size: 6, state: "ready" }, idx).s === "differs", "same name, other size = differs");
	ok(V.mediaPlace({ name: "x.mp4", size: 6, state: "ready" }, idx).s === "out", "not there = out");
	ok(V.mediaPlace({ name: "old.mp4", origName: "old.avi", size: 77, state: "ready" }, idx).s === "in", "converted file: its original in the folder counts");
	ok(V.mediaPlace({ name: "talk.mp4", size: 100, state: "missing" }, idx).s === "found", "missing here, in the folder = found");
	ok(V.mediaPlace({ name: "t", kind: "text" }, idx).s === "none" && V.mediaPlace({ name: "a" }, null).s === "none", "no folder / titles = nothing to say");
	const sm = V.mediaSyncSummary([{ name: "talk.mp4", size: 100, state: "ready" }, { name: "x.mp4", size: 1, state: "ready" }], idx);
	ok(sm.total === 2 && sm.in === 1 && sm.out.length === 1, "summary counts");
	ok(V.MEDIA_EXT.test("a.MOV") && !V.MEDIA_EXT.test("notes.txt"), "media endings");
}
{   // preview speed: 0.05 steps, 1 frame / s to 45x, typed speeds
	ok(V.stepSpeed(1, 1, 30) === 1.05 && V.stepSpeed(1, -1, 30) === 0.95, "0.05 steps");
	ok(V.stepSpeed(1.23, 1, 30) === 1.25 && V.stepSpeed(1.23, -1, 30) === 1.2, "steps snap to the 0.05 grid");
	ok(Math.abs(V.stepSpeed(0.05, -1, 30) - 1 / 30) < 1e-9 && V.stepSpeed(1 / 30, 1, 30) === 0.05, "below 0.05 = 1 frame per second, and back");
	ok(V.stepSpeed(45, 1, 30) === 45 && V.stepSpeed(44.98, 1, 30) === 45, "never above 45x");
	ok(V.stepSpeed(3, 1, 30, 1) === 4, "bigger steps while holding");
	ok(V.parseSpeed("3x", 30) === 3 && V.parseSpeed("2.35", 30) === 2.35 && V.parseSpeed("300%", 30) === 3 && V.parseSpeed("1/2", 30) === 0.5, "typed speeds");
	ok(Math.abs(V.parseSpeed("5 fps", 25) - 0.2) < 1e-9 && V.parseSpeed("100", 30) === 45 && V.parseSpeed("abc", 30) === null && V.parseSpeed("0", 30) === null, "fps, clamping, junk");
	ok(V.speedLabel(1 / 30, 30) === "1 fps" && V.speedLabel(2.35, 30) === "2.35×" && V.speedLabel(11.3, 30) === "11.30×", "labels");
}

{ // typed zoom, 1% nudges, word wrap, noise-removal strength blend
	eq([V.parseZoom("82"), V.parseZoom("82%"), V.parseZoom(" 1.5x"), V.parseZoom("150 %"), V.parseZoom("abc"), V.parseZoom("1"), V.parseZoom("5000")], [82, 82, 150, 150, null, null, null], "parseZoom");
	eq([V.zoomNudge(82, 1), V.zoomNudge(82, -1), V.zoomNudge(82.4, 1), V.zoomNudge(82.4, -1), V.zoomNudge(2, -1)], [83, 81, 83, 82, 2], "zoomNudge");
	const mw = (t) => t.length;   // one unit per character
	eq(V.wrapText(mw, "Note: The 1 + 2 are actually points", 12), ["Note: The 1", "+ 2 are", "actually", "points"], "wrap words");
	eq(V.wrapText(mw, "short\nline two", 20), ["short", "line two"], "own line breaks kept");
	eq(V.wrapText(mw, "abcdefghij", 4), ["abcd", "efgh", "ij"], "long word broken");
	eq(V.wrapText(mw, "no wrap at all here", 0), ["no wrap at all here"], "wrap 0 = off");
	const dry = new Float32Array([1, 1]), wet = new Float32Array([0, 0]);
	eq(Array.from(V.dnBlend(wet, dry, 1)), [0, 0], "full strength = cleaned"); eq(Array.from(V.dnBlend(wet, dry, 0)), [1, 1], "0 = original");
	near(V.dnBlend(wet, dry, 0.5)[0], 0.1, 1e-6, "50% keeps -20 dB of the noise");
	// keep a quiet voice: original mixed back only while someone speaks (the cleaned sound is loud), not in the pauses
	(function () {
		var R = 8000, n = R * 3, w = new Float32Array(n), d = new Float32Array(n), i;
		for (i = 0; i < n; i++) { var sp = i >= R && i < 2 * R; w[i] = sp ? 0.3 * Math.sin(i * 0.3) : 0.0003 * Math.sin(i * 1.7); d[i] = 0.5; }
		var y = V.dnKeepVoice(w, d, 6, R), g = Math.pow(10, -6 / 20);
		near(y[Math.round(1.5 * R)] - w[Math.round(1.5 * R)], g * (0.5 - w[Math.round(1.5 * R)]), 1e-5, "keep voice: during speech the original comes back at -6 dB");
		ok(y[Math.round(0.3 * R)] === w[Math.round(0.3 * R)] && y[Math.round(2.7 * R)] === w[Math.round(2.7 * R)], "keep voice: pauses stay as cleaned");
		ok(y[Math.round(2.2 * R)] !== w[Math.round(2.2 * R)], "keep voice: held a little after the words end (word tails)");
		ok(V.dnKeepVoice(w, d, 0, R) === w, "keep voice off = the cleaned sound itself");
		var tr = V.normalize({ tracks: [{ id: "t1", kind: "v", name: "A", vw: "snd", wh: 35 }, { id: "t2", kind: "v", name: "B", vw: "x", wh: 500 }], clips: [] }).tracks;
		ok(tr[0].vw === "snd" && tr[0].wh === 35 && tr[1].vw === undefined && tr[1].wh === undefined, "layer look + sound height kept, bad values dropped");
	})();
	ok(V.TEXT_DEFAULT.wrap > 0 && V.TEXT_DEFAULT.lh > 1, "titles wrap by default");
}
{
	const p = { tracks: [{ id: "t2", kind: "a" }, { id: "t1", kind: "v" }], clips: [] };
	const v = V.clipDefaults({ id: "v1", type: "video", media: "m1", track: "t1", start: 10, in: 5, out: 30 });
	p.clips.push(v);
	const a2 = V.separateAudio(p, "v1", "a1", "L1", null);
	ok(a2 && v.link === "L1", "separated");
	V.unlink(p, "v1"); ok(!v.link && !a2.link, "unlinked");
	a2.start = 14;   // moved apart after unlinking
	const pair = V.linkCandidate(p, [v]);
	ok(pair && pair.a === a2, "finds its sound from the video alone");
	ok(V.linkCandidate(p, [a2]).v === v, "finds its video from the sound alone");
	ok(V.linkCandidate(p, [v, a2]).a === a2, "both selected");
	V.linkPair(p, pair, "L2");
	ok(v.link === "L2" && a2.link === "L2" && v.noAudio && a2.start === 10 && a2.in === 5, "linked again, sound back in sync");
	ok(!V.linkCandidate(p, [v]), "already linked: nothing to offer");
	const o = V.clipDefaults({ id: "o", type: "audio", media: "other", track: "t2", start: 40, in: 0, out: 5 }); p.clips.push(o);
	ok(!V.linkCandidate(p, [o]), "different file: no link");
}
{
	const p = V.normalize({ tracks: [{ id: "t1", kind: "v" }, { id: "t2", kind: "v" }, { id: "t3", kind: "v" }, { id: "t4", kind: "v" }], clips: [] });
	ok(V.emptyTracks(p).length === 3, "all empty: one layer is kept");
	p.clips.push(V.clipDefaults({ id: "c", type: "video", media: "m", track: "t3", start: 0, in: 0, out: 5 }));
	ok(V.removeEmptyTracks(p) === 3 && p.tracks.length === 1 && p.tracks[0].id === "t3", "empty layers removed, used one kept");
	ok(V.removeEmptyTracks(p) === 0, "nothing more to remove");
	ok(V.MEDIA_EXT.test("Rec 1.trec"), "folder scan finds .trec");
}
{
	const c = V.clipDefaults({ id: "s", type: "shape", track: "t1", start: 2, in: 0, out: 4, shape: { k: "badge", n: 3 } });
	ok(c.shape.k === "badge" && c.shape.n === 3 && c.shape.color === V.SHAPE_DEFAULT.color, "shape gets its defaults");
	ok(V.isGfx(c) && !V.isGfx({ type: "video" }), "shapes need no media file");
	const p = V.normalize({ tracks: [{ id: "t1", kind: "v" }], clips: [c] });
	ok(p.clips.length === 1 && p.clips[0].shape.n === 3, "shape survives a save / load");
	const parts = V.split(p.clips[0], 3, "s2");
	ok(parts && [].concat(parts.L || parts[0], parts.R || parts[1]).every(function (q) { return q && q.in === 0 && q.type === "shape"; }), "split shape: both halves start at 0");
}
{	// animated backgrounds (shape k "bg", pictures from /main_js/shader-art.js)
	const raw = V.clipDefaults({ id: "b", type: "shape", track: "t1", start: 2, in: 0, out: 8, shape: { k: "bg", look: { id: "waves", sp: 9, c: ["#112233"] } } });
	ok(V.isBg(raw) && !V.isBg({ type: "shape", shape: { k: "rect" } }) && V.isGfx(raw), "a background is a shape clip");
	const M = require("../mes.fm/main_js/shader-art.js");
	const c = V.normalize({ tracks: [{ id: "t1", kind: "v" }], clips: [JSON.parse(JSON.stringify(raw))] }).clips[0];
	ok(c.shape.look.sp === 3 && c.shape.look.c[0] === "#112233" && c.shape.look.c.length === 4 && c.shape.off === 0, "its settings are cleaned on load");
	ok(V.shapeName(c) === "Rows of waves", "its name"); eq(V.normalize(JSON.parse(JSON.stringify(V.normalize({ tracks: [{ id: "t1", kind: "v" }], clips: [c] })))).clips[0].shape, c.shape, "saved and opened again: the same");
	near(V.bgTime(c, 2), 0, 0, "starts at 0"); near(V.bgTime(c, 5), 3, 1e-9, "runs with the timeline");
	const h = V.split(c, 5, "b2"); ok(h[0].shape.off === 0 && Math.abs(h[1].shape.off - 3) < 1e-9, "split: the second half carries on");
	[5, 6.5, 9].forEach(t => near(V.bgTime(h[1], t), V.bgTime(c, t), 1e-9, "same picture after the split at " + t));
	const q = V.split(h[1], 7, "b3"); near(V.bgTime(q[1], 8), V.bgTime(c, 8), 1e-9, "split twice");
	const p = V.normalize({ tracks: [{ id: "t1", kind: "v" }], clips: [JSON.parse(JSON.stringify(c))] }); V.removeRange(p, 4, 6, () => "n1");
	const r = p.clips.filter(x => x.id === "n1")[0]; ok(r && r.start === 4, "cut out the middle"); near(V.bgTime(r, 4), 2, 1e-9, "no jump where the middle was cut out");
	ok(V.clipDefaults({ type: "shape", shape: { k: "bg", look: { id: "gone" } } }).shape.look.id === M.LIST[0].id, "a picture we no longer have becomes the first one");
}
ok(V.watchLeft(17*60+16.8, 3600+17*60+52.9, 2.5) === "24:15", "17:16 to 1:17:52 at 2.5x = 24:15");
ok(V.watchLeft(0, 3725, 1) === "1:02:05", "hours shown");
ok(V.watchLeft(50, 40, 2) === "0:00", "past the end");
eq(V.customSlot(3, 5, 1, 10), { t: 3, d: 2 }, "dropped before the playhead: runs from the drop point to the playhead");
eq(V.customSlot(4.99, 5, 1, 10), { t: 4.96, d: 0.04 }, "dropped just before the playhead: tiny but still ends there");
eq(V.customSlot(7, 5, 1, 10), { t: 4, d: 1 }, "dropped after the playhead: its normal length, ending at the playhead");
eq(V.customSlot(null, 0.5, 1, 10), { t: 0, d: 0.5 }, "click near the clip start: cut short at the start");
ok(V.customSlot(3, 12, 1, 10) === null && V.customSlot(3, -1, 1, 10) === null, "playhead outside the clip: none");
{
	const R = 48000, n = Math.round(3540 * R), ps = V.dnPieces(n, R, 300, 3);
	ok(ps.length === 12, "59 minutes = 12 five-minute pieces");
	ok(ps[0].r0 === 0 && ps[1].r0 === 300 * R - 3 * R && ps[1].i0 === 300 * R, "pieces after the first read 3 s early");
	ok(ps[ps.length - 1].i1 === n && ps.every(function (p, i) { return i === 0 || p.i0 === ps[i - 1].i1; }), "pieces cover every sample once");
	eq(V.dnPieces(10, R, 300, 3), [{ r0: 0, r1: 10, i0: 0, i1: 10 }], "a short sound is one piece");
	const x = new Float32Array([0, 0.5, -0.5, 1, -1, 2, -2, 0.25]), y = V.fromI16(V.toI16(x), new Float32Array(8));
	ok(Math.abs(y[1] - 0.5) < 1e-4 && Math.abs(y[2] + 0.5) < 1e-4 && y[3] === 1 && y[4] === -1 && y[5] === 1 && y[6] === -1, "16-bit storage round trip, clipped at +-1");
	const big = new Float32Array(20); V.fromI16(new Int16Array([16384, -16384]), big, 10); ok(Math.abs(big[10] - 0.5) < 1e-4 && Math.abs(big[11] + 0.5) < 1e-4 && big[9] === 0, "16-bit piece written at its offset");
}
{
	// timers
	ok(V.fmtTimer(7.9, "auto", 0) === "0:07", "count up floors: 7.9 s = 0:07");
	ok(V.fmtTimer(7.1, "auto", 0, true) === "0:08", "countdown rounds up: 7.1 s left = 0:08");
	ok(V.fmtTimer(0, "auto", 0, true) === "0:00", "countdown at 0");
	ok(V.fmtTimer(7.4256, "mmss", 2) === "00:07.42" && V.fmtTimer(7.4256, "ms", 3) === "0:07.425", "hundredths / milliseconds");
	ok(V.fmtTimer(3723, "auto", 0) === "1:02:03" && V.fmtTimer(5, "auto", 0, false, true) === "0:00:05" && V.fmtTimer(5, "hhmmss", 1) === "00:00:05.0", "hours");
	ok(V.fmtTimer(125, "s", 0) === "125" && V.fmtTimer(125, "ms", 0) === "2:05", "seconds only / m:ss over an hour of minutes");
	ok(V.fmtTimer(0.0999, "auto", 1) === "0:00.0" && V.fmtTimer(0.1, "auto", 1) === "0:00.1", "no float slip at a tenth");
	const c = V.clipDefaults({ id: "t1", type: "text", track: "v1", start: 10, in: 0, out: 20, text: { tm: { mode: "down", fit: true } } });
	ok(c.text.tm.dec === 0 && c.text.tm.rate === 1, "timer defaults filled in");
	ok(V.titleStr(c, 10) === "0:20" && V.titleStr(c, 20) === "0:10" && V.titleStr(c, 30) === "0:00" && V.titleStr(c, 99) === "0:00", "fit countdown: 20 s clip, 0 at the end");
	c.text.tm.end = "Time's up!"; ok(V.titleStr(c, 30) === "Time's up!" && V.titleStr(c, 29.5) === "0:01", "end message only at 0");
	const u = V.clipDefaults({ id: "t2", type: "text", track: "v1", start: 0, in: 0, out: 10, text: { tm: { mode: "up", from: 60, rate: 2, pre: "T+", suf: " s", fmt: "s" } } });
	ok(V.titleStr(u, 0) === "T+60 s" && V.titleStr(u, 5) === "T+70 s" && V.titleStr(u, 10) === "T+80 s", "count up from 60 at 2x with text around it");
	const pr = V.split(c, 15, "t1r"); ok(pr && V.titleStr(pr[0], 10) === "0:20" && V.titleStr(pr[0], 15) === "0:15" && V.titleStr(pr[1], 15) === "0:15" && V.titleStr(pr[1], 29.5) === "0:01", "split keeps the countdown going across both pieces");
	ok(V.titleStr({ type: "text", text: { s: "Hi" } }, 3) === "Hi", "plain title text unchanged");
}
{
	// captions
	const ch = [{ text: " Hello", timestamp: [0.5, 0.9] }, { text: " world.", timestamp: [0.9, 1.4] }, { text: " [Music]", timestamp: [1.5, 3] }, { text: " This", timestamp: [3.2, 3.4] }, { text: " is", timestamp: [3.4, 3.5] }, { text: " MES.", timestamp: [3.5, null] }];
	const w = V.capWordsFrom(ch, 10, 0, Infinity);
	ok(w.length === 5 && w[0].a === 10.5 && w[4].b > w[4].a, "Whisper word chunks: offset added, [Music] dropped, missing end filled");
	ok(V.capWordsFrom(ch, 0, 1, 3.4).map(function (x) { return x.w; }).join(" ") === "This", "only words whose start is in the block's keep range");
	const cs = V.capChunks(w, { maxChars: 32, lines: 2 });
	ok(cs.length === 2 && cs[0].txt === "Hello world." && cs[1].txt === "This is MES.", "a pause starts a new caption");
	ok(cs[0].b <= cs[1].a && cs[1].w[0][1] === 0 && cs[0].w[1][1] === 0.4, "captions never overlap; word times are from the caption start");
	const many = []; for (let i = 0; i < 40; i++) many.push({ w: "word", a: i * 0.3, b: i * 0.3 + 0.25 });
	ok(V.capChunks(many, { maxChars: 20, lines: 1 }).every(function (c) { return c.txt.length <= 20; }), "letters per line respected");
	ok(V.capActive([["a", 0, 0.2], ["b", 0.3, 0.5]], -0.1) === -1 && V.capActive([["a", 0, 0.2], ["b", 0.3, 0.5]], 0.25) === 0 && V.capActive([["a", 0, 0.2], ["b", 0.3, 0.5]], 9) === 1, "spoken word stays lit until the next");
	const cap = { w: [["helo", 0, 0.4], ["wrld", 0.5, 1]] }; V.capRetime(cap, "hello world", 1);
	ok(cap.w[0][0] === "hello" && cap.w[1][1] === 0.5, "spelling fix keeps the times");
	V.capRetime(cap, "hello big world", 1); ok(cap.w.length === 3 && cap.w[0][1] === 0 && Math.abs(cap.w[2][2] - 1) < 1e-3, "added word: times spread over the same span");
	const cc = V.clipDefaults({ id: "k1", type: "text", track: "v1", start: 10, in: 0, out: 2, text: { s: "one two three", cap: { style: "reveal", w: [["one", 0, 0.5], ["two", 0.6, 1], ["three", 1.2, 1.8]] } } });
	ok(V.titleStr(cc, 9.9) === "" && V.titleStr(cc, 10.7) === "one two" && V.titleStr(cc, 11.9) === "one two three", "reveal: words appear as spoken");
	cc.text.cap.style = "word"; ok(V.titleStr(cc, 10.7) === "two", "one word at a time");
	cc.text.cap.style = "hl"; ok(V.titleStr(cc, 10.7) === "one two three", "highlight shows the whole line");
	const sp = V.split(cc, 11, "k2"); ok(sp[0].text.s === "one two" && sp[1].text.s === "three" && sp[1].text.cap.w[0][1] === 0.2, "split: each piece keeps its own words");
	const P = { clips: [cc, V.clipDefaults({ id: "k0", type: "text", track: "v1", start: 1, in: 0, out: 1.5, text: { s: "First", cap: { w: [["First", 0, 1]] } } })] };
	const srt = V.toSRT(P); ok(/^1\n00:00:01,000 --> 00:00:02,500\nFirst\n/.test(srt) && /2\n00:00:10,000 --> 00:00:12,000/.test(srt), "SRT in time order");
	ok(/^WEBVTT\n\n00:00:01\.000 --> /.test(V.toVTT(P)), "VTT header and dots");
	const back = V.parseSubs(srt); ok(back.length === 2 && back[1].a === 10 && back[1].b === 12 && back[0].s === "First", "SRT read back");
	ok(V.parseSubs("WEBVTT\n\n01:02.500 --> 01:04.000 align:start\n<b>Hi</b> there\n").map(function (x) { return x.a + "|" + x.s; })[0] === "62.5|Hi there", "VTT short times, tags removed");
	ok(V.capInk("#facc15") === "#111111" && V.capInk("#1d4ed8") === "#ffffff", "box text colour readable");
}
{
	// free music library
	const u = V.musicUrl({ q: "lofi chill", kind: "sound_effect", len: "short", page: 2 });
	ok(/q=lofi%20chill/.test(u) && /license=cc0,pdm,by,by-sa/.test(u) && /source=freesound/.test(u) && /category=music/.test(V.musicUrl({ q: "a" })) && /length=short/.test(u) && /page=2/.test(u), "Openverse query: licences that allow any video, category, length, page");
	const it = V.musicItem({ id: "x1", title: "Calm", creator: "Ann", license: "by", license_version: "4.0", license_url: "https://creativecommons.org/licenses/by/4.0/", url: "https://cdn.freesound.org/a.mp3", foreign_landing_url: "https://freesound.org/s/1", duration: 95000, source: "freesound", genres: ["ambient"] });
	ok(it && it.needsCredit && it.licName === "CC BY 4.0" && it.dur === 95 && /Calm.*by Ann/.test(it.credit), "CC BY item needs a credit, text made");
	ok(V.musicItem({ id: "x2", title: "A", license: "by-nd", url: "https://x/a.mp3" }) === null && V.musicItem({ id: "x3", title: "A", license: "by-nc", url: "https://x/a.mp3" }) === null, "ND / NC licences never offered");
	ok(V.musicItem({ id: "x4", title: "A", license: "cc0", url: "https://x/a.mp3" }).needsCredit === false, "CC0 needs no credit");
	const p2 = V.normalize ? null : null; ok(V.creditsText({ credits: [{ id: "x1", text: "T1" }] }) === "Music and sounds:\nT1" && V.creditsText({ credits: [] }) === "", "credits text");
	ok(V.creditsText({ credits: [{ id: "a", text: "A" }, { id: "b", text: "B", k: "image" }] }) === "Music, sounds and pictures:\nA\nB" && V.creditsText({ credits: [{ id: "b", text: "B", k: "image" }] }) === "Pictures:\nB", "credits heading names pictures");
	// ASCII look settings
	ok(V.asciiOf({}) === null && V.asciiOf({ ascii: { on: false } }) === null, "no ASCII look unless on");
	const aa = V.asciiOf({ ascii: { on: true, cols: 9999, set: "evil", color: "x" } });
	ok(aa.cols === 300 && aa.set === "standard" && aa.color === "mono", "ASCII settings clamped / checked");
	const ao = V.asciiOpt({ cols: 100, set: "blocks", color: "green", invert: true, scan: false }, 1920, 1080);
	ok(ao.rows === 28 && ao.cols === 100 && ao.set === "blocks" && ao.invert === true, "ASCII rows follow the picture shape");
	const np = V.normalize({ tracks: [{ id: "v1", kind: "v" }], clips: [{ id: "c1", track: "v1", type: "video", start: 0, in: 0, out: 2, ascii: { on: true, cols: 80 } }], credits: [{ id: "i", text: "I", k: "image" }] });
	ok(np.clips[0].ascii && np.clips[0].ascii.cols === 80 && np.credits[0].k === "image", "ASCII look and picture credits survive a save");
}
{
	// search the captions
	const mk = function (id, st, txt, w) { return V.clipDefaults({ id: id, type: "text", track: "v1", start: st, in: 0, out: 3, text: { s: txt, cap: { w: w } } }); };
	const P = { clips: [mk("a", 20, "The Café is open", [["The", 0, 0.2], ["Café", 0.3, 0.6], ["is", 0.7, 0.8], ["open", 0.9, 1.2]]), mk("b", 5, "cafe time again", [["cafe", 0.1, 0.4], ["time", 0.5, 0.8], ["again", 1, 1.3]])] };
	const r = V.capSearch(P, "CAFE");
	ok(r.length === 2 && r[0].id === "b" && r[0].t === 5.1 && r[1].t === 20.3, "accents / case ignored, in time order, jumps to the word's own time");
	ok(r[1].s.slice(r[1].hl[0][0], r[1].hl[0][1]) === "Café", "highlight covers the original letters");
	ok(V.capSearch(P, "is  open")[0].t === 20.7, "phrase: jumps to its first word");
	const tw = V.capSearch({ clips: [mk("c", 0, "nature and nature", [["nature", 0, 0.4], ["and", 0.5, 0.6], ["nature", 1, 1.4]])] }, "nature");
	ok(tw.length === 2 && tw[0].t === 0 && tw[1].t === 1 && tw[1].hl[0][0] === 11, "said twice in one caption = two places, each with its own time");
	ok(V.capSearch(P, "").length === 2 && V.capSearch(P, "zebra").length === 0, "empty = whole transcript; nothing found");
}
{
	// words stretched over silence are trimmed to the sound
	const db = new Float32Array(500).fill(-70); for (let f = 290; f < 315; f++) db[f] = -20; for (let f = 320; f < 340; f++) db[f] = -22;   // speech at 5.8-6.3 s and 6.4-6.8 s (t0 = 0)
	const tw = V.capTrimWords([{ w: "And", a: 0.5, b: 6.3 }, { w: "flighty", a: 6.3, b: 6.8 }], db, 0);
	ok(Math.abs(tw[0].a - 5.76) < 0.02 && tw[0].b <= 6.3 && tw[1].a >= 6.36, "a word spread over 6 s of silence starts where it is said");
	const cs = V.capChunks([{ w: "Before", a: 0.1, b: 0.4 }].concat(tw), { maxChars: 32, lines: 2 });
	ok(cs.length === 2 && cs[1].a > 5.7 && cs[0].b < 1.1, "the silence starts a new caption, so nothing is shown during it");
	const quiet = V.capTrimWords([{ w: "Hi", a: 1, b: 9 }], new Float32Array(500).fill(-70), 0);
	ok(quiet[0].b - quiet[0].a <= 1.2 && quiet[0].b === 9, "never loud: only the word's end is kept");
	ok(V.capTrimWords([{ w: "word", a: 0, b: 10 }], new Float32Array(0), 0)[0].a === 10 - V.capWordMax("word"), "no sound info: a word is never longer than it takes to say");
	ok(V.capThreshold(db) > -60 && V.capThreshold(db) < -25, "speech level between the quiet and the loud parts");
	const f = V.capFrames(new Float32Array(16000).fill(0.5)); ok(f.length === 50 && Math.abs(f[0] - 10 * Math.log10(0.25)) < 0.01, "20 ms loudness frames");
}
{
	// jump history
	const h = V.jumpHist();
	V.jumpNote(h, 120, 0, 1000); V.jumpSettle(h, 2000);
	ok(h.back.length === 1 && h.back[0] === 120, "a jump to the start remembers where you were");
	for (let i = 0; i < 90; i++) V.jumpNote(h, i / 30, (i + 1) / 30, 3000 + i * 40); V.jumpSettle(h, 9000);
	ok(h.back.length === 1, "holding the frame-step button (small steps close together) is not remembered");
	V.jumpNote(h, 3, 50, 10000); V.jumpNote(h, 50, 52, 10100); V.jumpNote(h, 52, 55, 10200); V.jumpSettle(h, 11000);
	ok(h.back.length === 2 && h.back[1] === 3, "a click then a drag on the ruler = one move, remembering where it began");
	ok(V.jumpGo(h, 55, -1, 12000) === 3 && V.jumpGo(h, 3, -1, 12000) === 120 && V.jumpGo(h, 120, -1, 12000) === null, "Back walks back through the places");
	ok(V.jumpGo(h, 120, 1, 12000) === 3 && V.jumpGo(h, 3, 1, 12000) === 55, "Forward goes again");
	const h2 = V.jumpHist(); V.jumpNote(h2, 40, 0, 0); ok(V.jumpGo(h2, 0, -1, 100) === 40, "Back right after the jump (not settled yet) still works");
}
// groups (Camtasia): one clip on one layer holding its own layers
{
	const vid = clip({ id: "gv", track: "v1", start: 10, out: 20, noAudio: true, x: 0.3 }), mus = clip({ id: "gm", type: "audio", track: "v2", start: 12, out: 8, vol: 0.5 }), other = clip({ id: "go", track: "a1", start: 0, out: 5 });
	const p = proj([vid, mus, other]);
	const g = V.makeGroup(p, ["gv", "gm"], "G1", "Group 1");
	ok(g && g.type === "group", "makeGroup returns the group clip"); eq([g.track, g.start, g.in, g.out], ["v2", 10, 0, 20], "group sits on the bottommost layer, spans its clips");
	eq(p.tracks.map(function (t) { return t.id; }), ["v2", "a1"], "the layer only the video used closes up");
	eq(p.clips.map(function (c) { return c.id; }).sort(), ["G1", "go"], "the grouped clips left the main timeline");
	eq(g.sub.clips.map(function (c) { return [c.id, c.track, c.start]; }), [["gv", "v1", 0], ["gm", "v2", 2]], "inside: own layers, times from the group's start");
	ok(V.duration(p) === 30, "project length counts the group");
	// flat view: copies at timeline time, ids with the group's id in front
	g.vol = 0.5; g.fin = 2; g.in = 1; g.out = 15; g.start = 11;   // trimmed 1 s at the front, 5 s at the end
	const F = V.flat(p), fm = F.clips.filter(function (c) { return c.id === "G1/gm"; })[0];
	ok(F.clips.length === 3 && !F.clips.some(V.isGroup), "flat: group replaced by its clips");
	near(fm.start, 12, 1e-9, "inner music starts at group start - in + inner start"); ok(V.track(F, "G1/v2"), "flat layer for the inner layer");
	ok(!V.active(fm, 26.5), "nothing plays after the group's end"); ok(V.active(fm, 16), "plays inside the group");
	near(V.gainAt(F, fm, 12), 0.5 * 0.5 * 0.5, 1e-9, "group fade-in (half way) x group volume x clip volume");
	near(V.gainAt(F, fm, 16), 0.25, 1e-9, "after the fade: group volume x clip volume");
	const fv = F.clips.filter(function (c) { return c.id === "G1/gv"; })[0]; near(V.srcAt(fv, 11), 1, 1e-9, "video source time at the group start = in");
	ok(V.layersAt(p, 12).some(function (l) { return l.clip === g; }), "the group itself is one picture layer");
	// split the group: both halves keep the contents
	const parts = V.split(g, 18, "G2"); ok(parts && parts[1].in === 8 && parts[0].out === 8 && parts[1].sub.clips.length === 2, "split a group: right half starts 7 s into it");
	// ungroup: clips back, cut to what the group showed, volume kept
	const kids = V.ungroupClip(p, "G1");
	ok(kids.length === 2 && !p.clips.some(V.isGroup), "ungroup puts the clips back");
	const kv = kids.filter(function (k) { return k.type === "video"; })[0], km = kids.filter(function (k) { return k.type === "audio"; })[0];
	near(kv.start, 11, 1e-9, "video back at its timeline time"); near(kv.in, 1, 1e-9, "front trim kept"); near(V.end(kv), 25, 1e-9, "end trim kept");
	near(km.vol, 0.25, 1e-9, "group volume multiplied in"); ok(p.tracks.length === 3, "the group's two layers come back");
	ok(kids.every(function (k) { return V.track(p, k.track); }), "every clip back on a real layer");
}
// nested groups + old-style groups become real ones
{
	const a = clip({ id: "na", start: 0, out: 4 }), b = clip({ id: "nb", track: "v2", start: 2, out: 4 }), p = proj([a, b]);
	const g1 = V.makeGroup(p, ["na"], "N1", "Inner"); g1.start = 3;
	const g2 = V.makeGroup(p, ["N1", "nb"], "N2", "Outer");
	eq([g2.start, g2.out], [2, 5], "outer group spans both");
	const F = V.flat(p), fa = F.clips.filter(function (c) { return c.id === "N2/N1/na"; })[0];
	ok(fa && Math.abs(fa.start - 3) < 1e-9 && fa._g.length === 2, "nested: id path, timeline time and both groups carried");
	ok(V.allClips(p).length === 4, "allClips walks into groups");
	const old = V.normalize({ tracks: [{ id: "v1", kind: "v" }, { id: "v2", kind: "v" }], clips: [clip({ id: "o1", start: 1, out: 3, grp: "G" }), clip({ id: "o2", track: "v2", start: 2, out: 3, grp: "G" })] });
	ok(old.clips.length === 1 && old.clips[0].type === "group" && old.clips[0].sub.clips.length === 2, "an old tagged group opens as one group clip");
	const back = V.normalize(JSON.parse(JSON.stringify(p)));
	ok(back.clips[0].type === "group" && back.clips[0].sub.clips.some(V.isGroup), "nested groups survive saving and opening");
}
// captions inside groups go into the SRT at their timeline time, cut to where the group shows
{
	const cap = (id, tr, st, out, txt) => V.clipDefaults({ id: id, type: "text", track: tr, start: st, in: 0, out: out, text: { s: txt, cap: { w: [] } } });
	const p = proj([cap("k1", "v1", 0, 2, "Outside"), cap("k2", "v2", 3, 2, "Inside one"), cap("k3", "v2", 6, 3, "Inside two")]);
	const g = V.makeGroup(p, ["k2", "k3"], "KG", "G"); g.out = 4;   // shows 3..7 only
	const srt = V.toSRT(p);
	ok(/1\n00:00:00,000 --> 00:00:02,000\nOutside/.test(srt), "top-level caption kept");
	ok(/2\n00:00:03,000 --> 00:00:05,000\nInside one/.test(srt), "caption inside a group at its timeline time");
	ok(/3\n00:00:06,000 --> 00:00:07,000\nInside two/.test(srt), "caption cut where the group ends");
	ok(V.capCues(p).length === 3 && /^WEBVTT/.test(V.toVTT(p)), "VTT too");
}
// cursor effects: data cleaning, position, clicks, mapping, auto zoom
{
	const d = V.cursorClean({ p: [200, 5000, 5000, 0, 1000, 1000, 100, 2000, 2000, "x", 1, 1], k: [1500, 9000, 1000, 0, 500, 2000, 2000, 7], hid: 1 });
	eq(d.p, [0, 1000, 1000, 100, 2000, 2000, 200, 5000, 5000], "moves sorted, bad row dropped");
	eq(d.k, [500, 2000, 2000, 2, 1500, 9000, 1000, 0], "clicks sorted, button clamped");
	ok(d.hid === true && V.cursorClean({ p: [], k: [] }) === null && V.cursorClean(null) === null, "empty -> null");
	const a = V.cursorAt(d, 100, 0); near(a.x, 0.2, 1e-9, "position at a sample"); near(a.idle, 0, 1e-9, "just moved");
	// gap 100 -> 200: still until 140, then moves
	near(V.cursorAt(d, 130, 0).x, 0.2, 1e-9, "holds during a gap"); near(V.cursorAt(d, 170, 0).x, 0.35, 1e-9, "moves in the last 60 ms");
	near(V.cursorAt(d, 5000, 0).x, 0.5, 1e-9, "after the end: last spot"); near(V.cursorAt(d, 5000, 0).idle, 3500, 1e-9, "idle since the last click");
	const sm = V.cursorAt(d, 100, 110); ok(sm.x > 0.18 && sm.x < 0.26, "smoothed stays near (" + sm.x + ")");
	const cl = V.clicksAt(d, 1600, 650); ok(cl.length === 1 && Math.abs(cl[0].age - 100) < 1e-9 && cl[0].x === 0.9, "recent click found");
	ok(V.clicksAt(d, 3000, 650).length === 0, "old clicks gone");
	const only = V.curData(null, [[300, 4000, 6000]]); ok(only && only.p.length === 0 && only.k.length === 4, "hand clicks alone");
	const ca = V.cursorAt(only, 500, 110); ok(ca.click && Math.abs(ca.x - 0.4) < 1e-9, "no moves: the last click is the spot");
	ok(V.cfxFrame(only, 2000, V.cfxOf({}, only)).a === 0, "hand click spot fades after a while");
	const both = V.curData(d, [[1000, 1, 2]]); eq(both.k.slice(4, 8), [1000, 1, 2, 0], "hand click merged in time order");
	ok(V.cfxOf({}, d).cursor === true && V.cfxOf({ cfx: { cursor: false } }, d).cursor === false && V.cfxOf({ cfx: { size: 99 } }, null).size === 4, "settings");
	const f = V.cfxFrame(d, 1700, V.cfxOf({}, d)); ok(f.ripples.length === 1 && f.ripples[0].u > 0.3 && f.ripples[0].u < 0.32, "ripple grows");
	ok(V.cfxFrame(d, 9000, V.cfxOf({}, d)).a === 0 && V.cfxFrame(d, 9000, V.cfxOf({ cfx: { idle: false } }, d)).a === 1, "hides when still (unless turned off)");
	// mapping both ways, with crop, scale and a turn
	const r = V.place(1920, 1080, { x: 0.4, y: 0.6, scale: 1.7, crop: { l: 0.1, t: 0.05, r: 0, b: 0.2 } }, 1280, 720);
	const fp = V.mediaToFrame(r, 0.3, 0.7, 1920, 1080), back = V.frameToMedia(r, fp.x, fp.y, 1920, 1080);
	near(back.x, 0.3, 1e-9, "frame -> picture x"); near(back.y, 0.7, 1e-9, "frame -> picture y");
	const r0 = V.place(1920, 1080, { x: 0.5, y: 0.5, scale: 1 }, 1920, 1080), mid = V.mediaToFrame(r0, 0.25, 0.5, 1920, 1080);
	near(mid.x, 480, 1e-9, "full frame mapping"); near(mid.k, 1, 1e-9, "scale 1");
	const rt = V.rotPt(mid.x, mid.y, 960, 540, 30), bk = V.frameToMedia(r0, rt.x, rt.y, 1920, 1080, 30); near(bk.x, 0.25, 1e-9, "undoes the turn");
	// auto zoom: two clicks close together + one later far away
	const z = V.cursorClean({ k: [2000, 2000, 2000, 0, 2600, 2100, 2050, 0, 3500, 8000, 8000, 0, 12000, 5000, 5000, 0] });
	const c = clip({ start: 10, in: 1, out: 15 });
	const plan = V.autoZoomPlan(z, c);
	ok(plan.length === 2, "two sessions (" + plan.length + ")");
	ok(plan[0].stops.length === 2, "far click in the first session is a pan");
	near(plan[0].stops[0].t, 1, 1e-9, "clip time of the first click (file 2 s, clip starts at 1 s)");
	ok(Math.abs(plan[0].stops[0].x - 0.205) < 1e-9, "close clicks averaged");
	const an = V.autoZoomAnims(plan, c, 1920, 1080, 1920, 1080);
	ok(an.length === 5 && an.every(a => a.kind === "autozoom"), "in, pan, out + in, out (" + an.length + ")");
	ok(an.every((a, i) => i === 0 || a.t >= an[i - 1].t + an[i - 1].d - 1e-9), "animations don't overlap");
	near(an[0].to.scale, 2, 1e-9, "zoom 2x"); near(an[2].to.scale, 1, 1e-9, "back to the full picture");
	const s1 = V.stateAt(Object.assign({}, c, { anims: an }), an[0].t + an[0].d + 0.01), rr = V.place(1920, 1080, { x: s1.x, y: s1.y, scale: s1.scale }, 1920, 1080);
	const sp = V.mediaToFrame(rr, 0.205, 0.2025, 1920, 1080); ok(sp.x >= 0 && sp.x <= 1920 && sp.y >= 0 && sp.y <= 1080, "the clicked spot is on screen when zoomed in");
	const corner = V.mediaToFrame(rr, 0, 0, 1920, 1080); ok(corner.x <= 1e-6 && corner.y <= 1e-6, "zoom box kept inside the picture (no black edge)");
	ok(V.autoZoomPlan(z, clip({ in: 20, out: 30 })).length === 0, "clicks outside the clip are skipped");
	const sp2 = V.autoZoomPlan(z, clip({ start: 0, in: 0, out: 20, speed: 2 })); near(sp2[0].stops[0].t, 1, 1e-9, "speed halves the clip times");
	const other = { id: "o", t: 0.1, d: 0.2, kind: "fadein", to: { op: 1 } }, keep = { id: "k", t: 13.5, d: 0.3, kind: "spin", to: { rot: 360 } }, old = { id: "z", t: 13, d: 1, kind: "autozoom", to: { scale: 3 } };
	const merged = V.withAutoZoom(Object.assign({}, c, { anims: [other, keep, old] }), an);
	ok(!merged.some(a => a.id === "z"), "old auto zooms replaced"); ok(merged.some(a => a.id === "k"), "other animations kept"); ok(!merged.some(a => a.id === "o"), "overlapping one dropped");
	ok(V.animName(an[0]) === "Auto zoom on clicks", "named");
}
{   // corner resize: the opposite corner stays put (2026-12-23)
	const W = 1920, H = 1080, snap = { tx: [0, 960, 1920], ty: [0, 540, 1080], th: 12 };
	const run = (pos, ci, pt, centre, sn, sw = W, sh = H) => {
		const box = p => Object.assign(V.place(sw, sh, p, W, H), { rot: p.rot || 0 }), r = box(pos), s = V.cornerScale(r, pos.scale, ci, pt, centre, sn);
		const p1 = Object.assign({}, pos, { scale: s.scale }), p2 = Object.assign(p1, V.cornerPlace(r, box(p1), pos, ci, centre, W, H)); return { r, r2: box(p2), s, p: p2 };
	};
	for (const rot of [0, 30, 90, -145]) for (let ci = 0; ci < 4; ci++) {
		const pos = { x: 0.45, y: 0.52, scale: 0.6, rot, crop: { l: 0.2, t: 0, r: 0.05, b: 0.1 } }, r0 = Object.assign(V.place(W, H, pos, W, H), { rot }), k = V.boxCorner(r0, ci), o = V.boxCorner(r0, (ci + 2) % 4);
		const q = run(pos, ci, { x: o.x + (k.x - o.x) * 1.4, y: o.y + (k.y - o.y) * 1.4 }, false, null), o2 = V.boxCorner(q.r2, (ci + 2) % 4), k2 = V.boxCorner(q.r2, ci);
		ok(Math.hypot(o2.x - o.x, o2.y - o.y) < 0.02, "opposite corner fixed, rot " + rot + " corner " + ci); ok(Math.hypot(k2.x - o.x - (k.x - o.x) * 1.4, k2.y - o.y - (k.y - o.y) * 1.4) < 0.1, "held corner follows the pointer");
	}
	for (const rot of [0, 90, 37]) for (let ci = 4; ci < 8; ci++) {   // sides: only that side moves
		const r = { dx: 300, dy: 200, dw: 600, dh: 300, rot }, k = V.boxCorner(r, ci), o = V.boxCorner(r, V.cornerOpp(ci)), f = V.cornerScale(r, 1, ci, { x: o.x + (k.x - o.x) * 1.5, y: o.y + (k.y - o.y) * 1.5 }, false, null).f;
		near(f, 1.5, 1e-6, "side follows the pointer"); const hz = ci < 6, w = hz ? 900 : 600, h = hz ? 300 : 450, r1 = { dx: 600 - w / 2, dy: 350 - h / 2, dw: w, dh: h, rot }, p = V.cornerPlace(r, r1, { x: 0.5, y: 0.5 }, ci, false, W, H);
		const o2 = V.boxCorner(Object.assign({}, r1, { dx: r1.dx + (p.x - 0.5) * W, dy: r1.dy + (p.y - 0.5) * H }), V.cornerOpp(ci)); ok(Math.hypot(o2.x - o.x, o2.y - o.y) < 0.02, "opposite side fixed, rot " + rot + " side " + ci);
	}
	ok(V.cornerScale({ dx: 0, dy: 0, dw: 1900, dh: 500, rot: 0 }, 1, 5, { x: 1911, y: 250 }, false, snap).gx === 1920, "a side snaps to the edge");
	const e = run({ x: 0.45, y: 0.45, scale: 0.9, rot: 0 }, 2, { x: 1912, y: 1070 }, false, snap);
	near(e.r2.dx + e.r2.dw, 1920, 0.05, "snaps to the right edge"); near(e.r2.dy + e.r2.dh, 1080, 0.05, "and the bottom edge"); ok(e.s.gx === 1920 && e.s.gy === 1080, "both guides"); near(e.r2.dx, 0, 0.01, "left edge still there");
	const m = run({ x: 0.4, y: 0.4, scale: 0.5, rot: 0 }, 0, { x: 100, y: 60 }, true, null); near(m.p.x, 0.4, 1e-6, "Shift: the centre stays"); near(m.p.y, 0.4, 1e-6, "Shift: the centre stays (y)");
	ok(run({ x: 0.5, y: 0.5, scale: 0.5, rot: 0 }, 2, { x: -500, y: -500 }, false, null).p.scale === 0.02, "past the fixed corner = smallest size, never flipped");
	const z = { start: 0, x: 0.5, y: 0.5, scale: 1, anims: [{ id: "a", t: 1, d: 1, to: { scale: 2 } }] }; V.setPlaceAt(z, 4, { scale: 1.5, x: 0.6, y: 0.7 });
	const b = V.stateAt(z, 0), f = V.stateAt(z, 4); ok(b.x === 0.5 && b.scale === 1 && f.x === 0.6 && f.y === 0.7 && f.scale === 1.5, "resizing after a zoom leaves the time before it alone");
}
// copy and paste animations
{
	const W = 1920, H = 1080, box = s => ({ w: W * s.scale, h: H * s.scale }), an = (t, d, kind, to, from) => Object.assign({ id: V.uid("a"), t, d, ease: "inout", kind }, to ? { to } : {}, from ? { from } : {});
	const zoom = { x: 0.3, y: 0.6, scale: 2, rot: 0, op: 1 }, A = clip({ id: "A", media: "m1", out: 20, anims: [an(2, 1, "custom", zoom), an(8, 1, "zoomout", { x: 0.5, y: 0.5, scale: 1, rot: 0 })] });
	const one = V.copyAnims(A, [A.anims[0].id]), all = V.copyAnims(A), end = (c, t) => { const s = V.stateAt(c, t); return [s.x, s.y, s.scale].map(v => Math.round(v * 1000) / 1000); };
	eq(one.items.length, 1, "copy one"); eq(all.items.map(q => q.pre), [false, true], "a custom one keeps its values, an untouched card is made anew"); eq(V.copyAnims(clip({ out: 5 })), null, "nothing to copy");
	let ids = V.pasteAnims(A, one, 12, box, W, H); eq(ids.length, 1, "pasted later on the same clip"); eq(A.anims.length, 3, "the others stay"); eq(end(A, 13), [0.3, 0.6, 2], "same clip: the same framing"); eq(end(A, 11), [0.5, 0.5, 1], "nothing before it");
	eq(V.pasteAnims(A, one, 2, box, W, H).length, 1, "where one is already"); eq(A.anims.map(a => a.t), [2, 3, 8, 12], "it goes behind that one"); eq(A.anims[1].d, 1, "full length");
	const B = clip({ id: "B", media: "m2", out: 1.6 }); V.pasteAnims(B, one, 1, box, W, H); eq([B.anims[0].t, B.anims[0].d], [1, 0.6], "less room: shorter"); eq(end(B, 1.6), [0.3, 0.6, 2], "still ends up in the same place");
	const C = clip({ id: "C", media: "m2", out: 1.6 }); V.pasteAnims(C, one, null, box, W, H); eq([C.anims[0].t, C.anims[0].d], [0.6, 1], "same time in a shorter clip: as late as fits");
	const D = clip({ id: "D", media: "m2", out: 10, anims: [an(1, 1, "tilt", { rot: 10 })] }); V.pasteAnims(D, all, null, box, W, H); eq(D.anims.map(a => [a.t, a.d]), [[2, 1], [8, 1]], "all at the same times take the place of the old ones"); eq(end(D, 9), [0.5, 0.5, 1], "zoomed out again");
	const E = clip({ id: "E", media: "m2", out: 5 }); V.pasteAnims(E, all, null, box, W, H); eq(E.anims.map(a => [a.t, a.d]), [[0.5, 0.25], [2, 0.25]], "a clip a quarter as long: closer together");
	const F = clip({ id: "F", media: "m2", out: 9, anims: [an(0, 1, "fadein", null, { op: 0 }), an(4.5, 1, "tilt", { rot: 10 }), an(6, 1, "tilt", { rot: 0 })] }); V.pasteAnims(F, all, 4, box, W, H); eq(F.anims.map(a => a.kind), ["fadein", "custom", "tilt", "zoomout"], "several at the playhead replace only what they meet"); near(F.anims[3].t + F.anims[3].d, 9, 1e-6, "fitted into the rest of the clip");
	const small = clip({ id: "S", media: "m3", out: 10, x: 0.8, y: 0.8, scale: 0.3 }); V.pasteAnims(small, one, 3, box, W, H); eq(end(small, 4), [0.74, 0.83, 0.6], "a small clip: twice its own size, moved in proportion");
	const mv = clip({ id: "M", media: "m1", out: 10, anims: [an(1, 1, "custom", { x: 0.7, y: 0.5, scale: 1, rot: 0, op: 1 })] }), sm2 = clip({ id: "S2", media: "m3", out: 10, x: 0.2, scale: 0.3 }); V.pasteAnims(sm2, V.copyAnims(mv), 1, box, W, H); eq(end(sm2, 2), [0.4, 0.5, 0.3], "a plain move: the same distance, the size stays");
	const cut = clip({ id: "R", media: "m1", out: 10, x: 0.3, y: 0.6, scale: 2 }); V.pasteAnims(cut, one, 1, box, W, H); eq(end(cut, 2), [0.3, 0.6, 2], "another part of the same file: the same framing, not twice as much");
	const sl = clip({ id: "L", media: "m1", out: 10, anims: [an(0, 1, "slidein-l", null, { x: -0.51 })] }), s3 = clip({ id: "S3", media: "m3", out: 10, x: 0.9, scale: 0.3 }); V.pasteAnims(s3, V.copyAnims(sl), null, box, W, H); near(s3.anims[0].from.x, -0.16, 1e-6, "slide in: from outside the frame at this clip's size");
	const fo = clip({ id: "O", media: "m1", out: 10, anims: [an(9, 1, "fadeout", { op: 0 })] }), lg = clip({ id: "O2", media: "m3", out: 30 }); V.pasteAnims(lg, V.copyAnims(fo), null, box, W, H); eq([lg.anims[0].t, lg.anims[0].d], [29, 1], "what ended with its clip ends with this one");
	const full = clip({ id: "Z", media: "m3", out: 2, anims: [an(0, 2, "tilt", { rot: 10 })] }); eq(V.pasteAnims(full, one, 0.5, box, W, H), null, "no room"); eq(full.anims.length, 1, "left alone");
	eq(V.pasteAnims(clip({ id: "T", media: "m3", out: 10 }), JSON.parse(JSON.stringify(one)), 9.98, box, W, H).length, 1, "playhead at the very end: still fits");
	const sp = clip({ id: "P", media: "m1", out: 10, anims: [an(0, 1, "spin", { rot: 360 })] }); V.pasteAnims(sp, V.copyAnims(sp), 5, box, W, H); eq(sp.anims[1].to.rot, 720, "a second spin turns again");
}
console.log(pass + " passed, " + fail + " failed");
/* pauses of MES recordings (2026-12-19) */
(function () {
	var ok = 0, bad = 0;
	function eq(a, b, m) { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { bad++; console.log("FAIL pauses:", m, JSON.stringify(a), "!=", JSON.stringify(b)); } }
	eq(V.cleanPauses([5, "2", -1, NaN, 2, 9]), [2, 5, 9], "clean sorts, drops bad and repeats");
	eq(V.cleanPauses([]), null, "empty -> null");
	var c = { id: "c1", type: "video", start: 10, in: 4, out: 20, speed: 1, track: "v1" };
	eq(V.pauseTimes(c, [2, 6, 12, 19.99, 25]), [12, 18], "only pauses inside the clip, at timeline times");
	eq(V.pauseTimes({ id: "c2", type: "video", start: 0, in: 0, out: 10, speed: 2, track: "v1" }, [4]), [2], "speed");
	eq(V.pauseTimes({ id: "t", type: "text", start: 0, in: 0, out: 10 }, [4]), [], "no source = none");
	var a1 = V.addSection(null, 86.0004), a2 = V.addSection(a1, 20, "Intro"); eq(a1, [{ t: 86, n: "" }], "first section added"); eq(a2.map(function (x) { return x.t; }), [20, 86], "kept in order");
	eq(V.addSection(a2, 20.02), null, "one starts there already"); eq(V.addSection(null, 0), null, "not at the very start of the file");
	var L = [{ t: 0 }, { t: 20 }, { t: 86 }]; eq([V.sectionStep(L, 20, 1).t, V.sectionStep(L, 20, -1).t, V.sectionStep(L, 86, 1), V.sectionStep(L, 0, -1)], [86, 0, null, null], "next / previous section");
	eq([V.sectionStep(L, 20.5, -1, 1).t, V.sectionStep(L, 25, -1, 1).t], [0, 20], "while playing: previous goes on past the one just started");
	eq(V.normalize({ v: 1, tracks: [], clips: [], sc: { m1: { sc: [{ t: 5, n: "x" }, { t: "bad" }], s1: "Start" }, m2: 3 } }).sc, { m1: { sc: [{ t: 5, n: "x" }], s1: "Start" } }, "sections kept in the project"); eq(V.normalize({ v: 1, tracks: [], clips: [] }).sc === undefined, true, "none = nothing stored");
	(function () {
		var p = V.newProject(); p = V.normalize({ v: 1, tracks: p.tracks, clips: [{ id: "a", type: "video", media: "m", track: p.tracks[0].id, start: 0, in: 0, out: 30 }, { id: "b", type: "video", media: "n", track: p.tracks[0].id, start: 30, in: 0, out: 10 }] });
		var none = function (id) { return { id: id, kind: "video", dur: 60 }; }, secs = function (id) { return { id: id, kind: "video", dur: 60, sc: id === "m" ? [{ t: 12, n: "" }, { t: 20, n: "" }] : null, s1: "" }; }, r = function (m, sel, t) { var x = V.pickRange(p, m, sel, t); return x && [x.a, x.b, x.why]; };
		eq(r(none, [], 5), [5, 15, "near"], "play only: 10 s from here"); eq(r(none, [], 39.8), [30, 40, "near"], "play only: near the end"); eq(r(none, ["b"], 5), [30, 40, "clips"], "play only: the selected clip");
		eq(r(secs, ["b"], 13), [12, 20, "section"], "play only: the section at the playhead"); eq(r(secs, [], 25), [20, 40, "section"], "play only: the last section");
		p.marks = { in: 3, out: 7 }; eq(r(secs, ["b"], 13), [3, 7, "marks"], "play only: the marks come first"); p.clips = []; eq(r(none, [], 0), null, "play only: nothing there");
	})();
	eq(V.editPoints({ clips: [], marks: {} }, [3, 1]), [0, 1, 3], "extra edit points");
	console.log("pauses: " + ok + " passed" + (bad ? ", " + bad + " FAILED" : ""));
	fail += bad;
})();
process.exit(fail ? 1 : 0);
