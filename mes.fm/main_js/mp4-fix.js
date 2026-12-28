/* MESMp4Fix: turn a fragmented MP4 (what Chrome's MediaRecorder writes: no length in the header, frames in moof boxes)
 * into a normal MP4 with one full sample table, so every player, Camtasia and editor sees the real length and can seek.
 * No re-encoding: the same H.264 / HEVC / AAC / Opus frames are copied (mp4box.js reads, mp4-muxer writes).
 *   MESMp4Fix.isFragmented(file) -> Promise<bool>
 *   MESMp4Fix.fix(file, {onProgress(f), writable}) -> Promise<Blob | null>   (null = writable given: written there)
 */
(function () {
	"use strict";
	var LIB = { box: "https://cdn.jsdelivr.net/npm/mp4box@0.5.2/dist/mp4box.all.min.js", mux: "https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.js" };
	var loads = {};
	function load(u) { if (!loads[u]) loads[u] = new Promise(function (res, rej) { var s = document.createElement("script"); s.src = u; s.onload = res; s.onerror = function () { delete loads[u]; rej(new Error("Could not load the MP4 library: check your connection.")); }; document.head.appendChild(s); }); return loads[u]; }

	async function isFragmented(file) {
		// moov ... mvex = fragmented; look in the first 64 KB
		var b = new Uint8Array(await file.slice(0, 65536).arrayBuffer());
		for (var i = 0; i + 4 < b.length; i++) if (b[i] === 0x6d && b[i + 1] === 0x76 && b[i + 2] === 0x65 && b[i + 3] === 0x78) return true;   // "mvex"
		return false;
	}
	function descOf(trak) {
		var es = trak.mdia.minf.stbl.stsd.entries;
		for (var j = 0; j < es.length; j++) { var b = es[j].avcC || es[j].hvcC || es[j].vpcC || es[j].av1C; if (b) { var ds = new DataStream(undefined, 0, DataStream.BIG_ENDIAN); b.write(ds); return new Uint8Array(ds.buffer, 8); } }
		return undefined;
	}
	function audioDescOf(trak) {
		var e = trak.mdia.minf.stbl.stsd.entries[0];
		try { return new Uint8Array(e.esds.esd.descs[0].descs[0].data); } catch (x) { /* not AAC */ }
		return undefined;
	}
	function vCodec(c) { return /^(avc1|avc3)/.test(c) ? "avc" : /^(hev1|hvc1)/.test(c) ? "hevc" : /^vp09/.test(c) ? "vp9" : /^av01/.test(c) ? "av1" : null; }
	function aCodec(c) { return /^mp4a/.test(c) ? "aac" : /^opus/i.test(c) ? "opus" : null; }

	/* mp4box adds up the lengths of the pictures and reads only the first piece's own start time. Chrome gives the last picture of each piece a
	   length of 1/30 s, however long it stayed on the screen, so on a still screen the picture ran ahead of the sound, more with every piece. Put
	   every piece where the file says it starts (tfdt). */
	var pieceTimes = function (mp4, trak) {
		var ss = trak.samples || [], ts = (ss[0] && ss[0].timescale) || 1, id = trak.tkhd && trak.tkhd.track_id, off = 0;
		var at = [], all = 0;   // [first sample, start time] of every piece (mp4box's own first_sample_index is really the last one)
		(mp4.moofs || []).forEach(function (m) { (m.trafs || []).forEach(function (t) { if (!t.tfhd || t.tfhd.track_id !== id || !t.sample_number) return; if (t.tfdt) at.push([all, t.tfdt.baseMediaDecodeTime]); all += t.sample_number; }); });
		at.forEach(function (x) { x[0] += ss.length - all; });
		at.forEach(function (x, n) {
			var i = x[0], s0 = ss[i]; if (!s0) return;
			var add = x[1] - s0.dts; if (Math.abs(add - off) > ts / 200) off = add;   // less than 5 ms = rounding: leave it
			var end = n + 1 < at.length ? at[n + 1][0] : ss.length;
			if (off) for (var k = i; k < end; k++) { ss[k].dts += off; ss[k].cts += off; }
			if (i > 0 && ss[i].dts > ss[i - 1].dts) ss[i - 1].duration = ss[i].dts - ss[i - 1].dts;
		});
	};

	// every sample of the first video + audio track (reads the whole file; mdat data is not kept)
	function readTables(file, onProgress) {
		return new Promise(function (resolve, reject) {
			var mp4 = MP4Box.createFile(), info = null, off = 0, CH = 8388608;
			mp4.onError = function (e) { reject(new Error("Not an MP4 this page can read (" + e + ").")); };
			mp4.onReady = function (i) { info = i; mp4.discardMdatData = true; };
			(async function () {
				try {
					while (off < file.size) {
						var end = Math.min(file.size, off + CH), buf = await file.slice(off, end).arrayBuffer(); buf.fileStart = off;
						var next = mp4.appendBuffer(buf, end >= file.size); off = typeof next === "number" && next > off ? next : end;
						if (onProgress) onProgress(0.3 * off / file.size);
					}
					mp4.flush();
					if (!info) throw new Error("No MP4 header found.");
					var vt = info.videoTracks[0], at = info.audioTracks[0];
					[vt, at].forEach(function (t) { if (t) pieceTimes(mp4, mp4.getTrackById(t.id)); });
					resolve({ info: info, v: vt && { t: vt, trak: mp4.getTrackById(vt.id) }, a: at && { t: at, trak: mp4.getTrackById(at.id) } });
				} catch (e) { reject(e); }
			})();
		});
	}

	async function fix(file, opts) {
		opts = opts || {};
		await Promise.all([load(LIB.box), load(LIB.mux)]);
		var tb = await readTables(file, opts.onProgress);
		if (!tb.v && !tb.a) throw new Error("No picture or sound in this file.");
		var M = window.Mp4Muxer, conf = { firstTimestampBehavior: "offset" }, vc = null, ac = null;
		if (tb.v) {
			vc = vCodec(tb.v.t.codec); if (!vc) throw new Error("Unsupported picture format " + tb.v.t.codec + ".");
			conf.video = { codec: vc, width: tb.v.t.video.width, height: tb.v.t.video.height };
		}
		if (tb.a) {
			ac = aCodec(tb.a.t.codec); if (!ac) throw new Error("Unsupported sound format " + tb.a.t.codec + ".");
			conf.audio = { codec: ac, numberOfChannels: tb.a.t.audio.channel_count, sampleRate: tb.a.t.audio.sample_rate };
		}
		var target = opts.writable ? new M.FileSystemWritableFileStreamTarget(opts.writable) : new M.ArrayBufferTarget();
		conf.target = target; conf.fastStart = opts.writable ? false : "in-memory";
		var mux = new M.Muxer(conf);
		var vs = tb.v ? tb.v.trak.samples : [], as = tb.a ? tb.a.trak.samples : [];
		var vMeta = tb.v ? { decoderConfig: { codec: tb.v.t.codec, codedWidth: tb.v.t.video.width, codedHeight: tb.v.t.video.height, description: descOf(tb.v.trak) } } : null;
		var aDesc = tb.a ? audioDescOf(tb.a.trak) : null;
		var aMeta = tb.a ? { decoderConfig: { codec: tb.a.t.codec, numberOfChannels: tb.a.t.audio.channel_count, sampleRate: tb.a.t.audio.sample_rate, description: aDesc } } : null;
		// merge both tracks in decode-time order; read the file through a moving window
		var win = { lo: 0, hi: 0, buf: null }, WIN = 16777216, total = vs.length + as.length, done = 0;
		async function bytes(s) {
			if (!win.buf || s.offset < win.lo || s.offset + s.size > win.hi) {
				win.lo = s.offset; win.hi = Math.min(file.size, Math.max(s.offset + s.size, s.offset + WIN));
				win.buf = new Uint8Array(await file.slice(win.lo, win.hi).arrayBuffer());
			}
			return win.buf.slice(s.offset - win.lo, s.offset - win.lo + s.size);
		}
		var i = 0, j = 0, us = function (x, ts) { return Math.round(x * 1e6 / ts); }, firstV = true, firstA = true;
		while (i < vs.length || j < as.length) {
			var useV = i < vs.length && (j >= as.length || vs[i].dts / vs[i].timescale <= as[j].dts / as[j].timescale);
			var s = useV ? vs[i++] : as[j++], d = await bytes(s), ts = s.timescale;
			if (useV) {
				if (firstV && !s.is_sync) continue;   // a picture track must start on a key frame
				mux.addVideoChunkRaw(d, s.is_sync ? "key" : "delta", us(s.cts, ts), us(s.duration, ts), firstV ? vMeta : undefined, us(s.cts - s.dts, ts)); firstV = false;
			} else { mux.addAudioChunkRaw(d, "key", us(s.cts, ts), us(s.duration, ts), firstA ? aMeta : undefined); firstA = false; }
			if (++done % 500 === 0) { if (opts.onProgress) opts.onProgress(0.3 + 0.7 * done / total); await new Promise(function (r) { setTimeout(r, 0); }); }
		}
		mux.finalize();
		if (opts.onProgress) opts.onProgress(1);
		return opts.writable ? null : new Blob([target.buffer], { type: "video/mp4" });
	}
	window.MESMp4Fix = { isFragmented: isFragmented, fix: fix, pieceTimes: pieceTimes };
})();
