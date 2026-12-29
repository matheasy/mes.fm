/* MESConv: pure helpers for the MES Video Converter (mes.fm/convert-video) and the MES Video Editor (mes.fm/video).
 * AVI (RIFF / OpenDML) header + chunk parsing, H.264 Annex B -> MP4 (avcC, length-prefixed NAL units), SPS / slice-header reading
 * for key frames and B-frame order (picture order count), MP3 frame splitting, PCM conversion, ffmpeg log parsing and the
 * "which engine" decision. No DOM, no browser APIs: node-tested by tool_apps_src/convert-video-tests.js. */
(function (root) {
	"use strict";
	var C = {};

	/* ---------- names, sizes, formats ---------- */
	C.VIDEO_EXT = ["avi", "mkv", "wmv", "asf", "flv", "f4v", "mov", "qt", "mp4", "m4v", "webm", "mpg", "mpeg", "mpe", "m2v", "vob", "ts", "mts", "m2ts", "3gp", "3g2", "ogv", "divx", "xvid", "rm", "rmvb", "dv", "mxf", "y4m", "gif", "trec"];
	// Camtasia 2019+ recordings (.trec) are QuickTime files with TechSmith TSCC2 video + AAC; ffmpeg reads them.
	// The mouse cursor is kept apart in TechSmith's own TSCM data, so the converted picture has no cursor.
	C.isTrec = function (name) { return C.extOf(name) === "trec"; };
	C.TREC_NOTE = "Camtasia recording: the mouse cursor is not in the picture (Camtasia keeps it apart and draws it when you edit). Export an MP4 from Camtasia if you need the cursor.";
	C.AUDIO_EXT = ["mp3", "wav", "m4a", "aac", "ogg", "oga", "opus", "flac", "wma", "aif", "aiff", "amr", "weba"];
	C.extOf = function (name) { var m = /\.([a-z0-9]+)$/i.exec(String(name || "")); return m ? m[1].toLowerCase() : ""; };
	C.isVideo = function (name, type) { return /^video\//.test(type || "") || C.VIDEO_EXT.indexOf(C.extOf(name)) >= 0; };
	C.isAudio = function (name, type) { return /^audio\//.test(type || "") || C.AUDIO_EXT.indexOf(C.extOf(name)) >= 0; };
	// "My clip.avi" -> "My clip.mp4"; a name already used gets " (2)", " (3)" ...
	C.outName = function (name, used, ext) {
		ext = ext || "mp4";
		var base = String(name || "video").replace(/\.[a-z0-9]+$/i, "") || "video", n = base + "." + ext, k = 2;
		used = used || {};
		while (used[n.toLowerCase()]) n = base + " (" + (k++) + ")." + ext;
		used[n.toLowerCase()] = 1;
		return n;
	};
	C.formatBytes = function (b) {
		if (!(b >= 0)) return "?";
		if (b < 1024) return b + " B";
		var u = ["KB", "MB", "GB", "TB"], i = -1;
		do { b /= 1024; i++; } while (b >= 1024 && i < u.length - 1);
		return (b >= 100 ? Math.round(b) : b >= 10 ? b.toFixed(1) : b.toFixed(2)) + " " + u[i];
	};
	C.formatTime = function (s) {
		if (!(s >= 0) || !isFinite(s)) return "?";
		s = Math.round(s); var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
		return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (x < 10 ? "0" : "") + x;
	};

	/* ---------- bytes ---------- */
	function u32le(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
	function u16le(b, o) { return b[o] | (b[o + 1] << 8); }
	function fourcc(b, o) { return String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]); }
	C.u32le = u32le; C.u16le = u16le; C.fourcc = fourcc;

	/* ---------- AVI ---------- */
	C.H264_FOURCC = ["H264", "X264", "AVC1", "DAVC", "VSSH", "AVCB", "AI55", "AI5Q", "AI1Q"];
	C.AUDIO_TAGS = { 1: "pcm", 3: "pcmf", 0x55: "mp3", 0x50: "mp2", 0xff: "aac", 0x706d: "aac", 0x2000: "ac3", 0x2001: "dts", 0x161: "wma", 0x162: "wma", 0x11: "adpcm", 0x2: "adpcm" };
	// a chunk header at b[o]: { id, size, next } (next = offset of the following chunk, sizes are padded to an even length)
	C.chunkAt = function (b, o) { var size = u32le(b, o + 4); return { id: fourcc(b, o), size: size, next: o + 8 + size + (size & 1) }; };
	// parse the 'hdrl' LIST of an AVI. b = the first bytes of the file (enough to hold the header list).
	// Returns { ok, avih: {usPerFrame, frames, width, height}, streams: [...], moviOffset?, needBytes? }
	C.parseAviHeader = function (b) {
		if (b.length < 24 || fourcc(b, 0) !== "RIFF" || fourcc(b, 8) !== "AVI ") return { ok: false, error: "not an AVI file" };
		var o = 12, out = { ok: true, streams: [], avih: null, riffEnd: 8 + u32le(b, 4) };
		while (o + 8 <= b.length) {
			var ch = C.chunkAt(b, o);
			if (ch.id === "LIST") {
				var type = fourcc(b, o + 8);
				if (type === "hdrl") {
					if (o + 8 + ch.size > b.length) return { ok: false, needBytes: o + 8 + ch.size + 4096 };
					parseHdrl(b, o + 12, o + 8 + ch.size, out);
				} else if (type === "movi") { out.moviOffset = o; out.moviEnd = o + 8 + ch.size; break; }
			}
			if (ch.size === 0 && ch.id === "\0\0\0\0") break;
			o = ch.next;
		}
		if (!out.avih) return { ok: false, error: "no AVI header" };
		return out;
	};
	function parseHdrl(b, o, end, out) {
		while (o + 8 <= end) {
			var ch = C.chunkAt(b, o);
			if (ch.id === "avih") out.avih = { usPerFrame: u32le(b, o + 8), frames: u32le(b, o + 24), streams: u32le(b, o + 32), width: u32le(b, o + 40), height: u32le(b, o + 44) };
			else if (ch.id === "LIST" && fourcc(b, o + 8) === "strl") out.streams.push(parseStrl(b, o + 12, o + 8 + ch.size, out.streams.length));
			o = ch.next;
		}
	}
	function parseStrl(b, o, end, index) {
		var s = { index: index, type: "", handler: "", scale: 1, rate: 1, start: 0, length: 0, sampleSize: 0, fmt: null };
		while (o + 8 <= end) {
			var ch = C.chunkAt(b, o), d = o + 8;
			if (ch.id === "strh") {
				s.type = fourcc(b, d); s.handler = fourcc(b, d + 4).replace(/\0/g, "");
				s.scale = u32le(b, d + 20) || 1; s.rate = u32le(b, d + 24) || 1; s.start = u32le(b, d + 28); s.length = u32le(b, d + 32); s.sampleSize = u32le(b, d + 44);
			} else if (ch.id === "strf") {
				if (s.type === "vids") {
					var hb = (b[d + 8] | (b[d + 9] << 8) | (b[d + 10] << 16) | (b[d + 11] << 24));
					s.fmt = { width: u32le(b, d + 4), height: Math.abs(hb), compression: fourcc(b, d + 16), extra: ch.size > 40 ? b.slice(d + 40, d + ch.size) : null };
				} else if (s.type === "auds") {
					var tag = u16le(b, d), cb = ch.size >= 18 ? u16le(b, d + 16) : 0;
					s.fmt = { tag: tag, channels: u16le(b, d + 2), sampleRate: u32le(b, d + 4), avgBytes: u32le(b, d + 8), blockAlign: u16le(b, d + 12), bits: u16le(b, d + 14), extra: cb ? b.slice(d + 18, d + 18 + Math.min(cb, ch.size - 18)) : null };
					if (tag === 0xfffe && cb >= 22) s.fmt.tag = u16le(b, d + 18 + 6);   // WAVE_FORMAT_EXTENSIBLE: the real tag is the first 2 bytes of the sub-format GUID
				}
			}
			o = ch.next;
		}
		return s;
	}
	// stream number of a movi data chunk id: "00dc" -> 0, "01wb" -> 1; -1 = not a data chunk ("ix00", "JUNK", ...)
	C.streamOf = function (id) {
		if (!/^[0-9]{2}(dc|db|wb|pc|tx)$/.test(id)) return -1;
		return parseInt(id.slice(0, 2), 10);
	};
	// what the converter can do with an AVI: { videoStream, audioStream, h264, audioKind, reasons[] }
	C.describeAvi = function (hdr) {
		var v = null, a = null, r = { videoStream: -1, audioStream: -1, h264: false, audioKind: "none", width: 0, height: 0, fps: 0, duration: 0, reasons: [] };
		hdr.streams.forEach(function (s) { if (s.type === "vids" && !v) v = s; if (s.type === "auds" && !a) a = s; });
		if (!v) { r.reasons.push("no video stream"); return r; }
		r.videoStream = v.index; r.width = (v.fmt && v.fmt.width) || hdr.avih.width; r.height = (v.fmt && v.fmt.height) || hdr.avih.height;
		r.fps = v.rate / v.scale; r.frameDur = v.scale / v.rate;
		r.duration = (v.length || hdr.avih.frames) * r.frameDur;
		var comp = ((v.fmt && v.fmt.compression) || v.handler || "").toUpperCase();
		r.vcodec = comp; r.h264 = C.H264_FOURCC.indexOf(comp) >= 0;
		if (!r.h264) r.reasons.push("video is " + (comp || "unknown") + ", not H.264");
		if (a && a.fmt) {
			r.audioStream = a.index; r.audioKind = C.AUDIO_TAGS[a.fmt.tag] || ("tag 0x" + a.fmt.tag.toString(16));
			r.audio = { kind: r.audioKind, channels: a.fmt.channels, sampleRate: a.fmt.sampleRate, bits: a.fmt.bits, blockAlign: a.fmt.blockAlign, extra: a.fmt.extra, scale: a.scale, rate: a.rate, start: a.start, sampleSize: a.sampleSize };
			if (["mp3", "pcm", "pcmf", "aac"].indexOf(r.audioKind) < 0) r.reasons.push("sound is " + r.audioKind);
			if (r.audioKind === "pcm" && [8, 16, 24, 32].indexOf(a.fmt.bits) < 0) r.reasons.push("unusual PCM sound");
		}
		r.extra = v.fmt && v.fmt.extra;
		return r;
	};

	/* ---------- H.264 ---------- */
	// split Annex B (00 00 01 / 00 00 00 01 start codes) into NAL units (views into b)
	C.isAnnexB = function (b) { return b.length > 4 && b[0] === 0 && b[1] === 0 && (b[2] === 1 || (b[2] === 0 && b[3] === 1)); };
	C.splitAnnexB = function (b) {
		var out = [], i = 0, n = b.length, start = -1;
		while (i + 2 < n) {
			if (b[i] === 0 && b[i + 1] === 0 && b[i + 2] === 1) {
				if (start >= 0) { var e = i; while (e > start && b[e - 1] === 0) e--; out.push(b.subarray(start, e)); }
				i += 3; start = i; continue;
			}
			i++;
		}
		if (start >= 0 && start < n) out.push(b.subarray(start, n));
		return out.filter(function (x) { return x.length > 0; });
	};
	// length-prefixed (AVCC) sample -> NAL units
	C.splitAvcc = function (b, lenSize) {
		lenSize = lenSize || 4; var out = [], o = 0;
		while (o + lenSize <= b.length) {
			var len = 0; for (var k = 0; k < lenSize; k++) len = len * 256 + b[o + k];
			o += lenSize; if (len <= 0 || o + len > b.length) break;
			out.push(b.subarray(o, o + len)); o += len;
		}
		return out;
	};
	C.toAvcc = function (nals) {
		var total = 0, j; for (j = 0; j < nals.length; j++) total += 4 + nals[j].length;
		var out = new Uint8Array(total), o = 0;
		for (j = 0; j < nals.length; j++) { var L = nals[j].length; out[o] = L >>> 24; out[o + 1] = (L >>> 16) & 255; out[o + 2] = (L >>> 8) & 255; out[o + 3] = L & 255; out.set(nals[j], o + 4); o += 4 + L; }
		return out;
	};
	C.avcC = function (spsList, ppsList) {
		var sps = spsList[0], len = 7 + 1, j;
		spsList.forEach(function (s) { len += 2 + s.length; }); ppsList.forEach(function (p) { len += 2 + p.length; });
		var out = new Uint8Array(len - 1), o = 0;
		out[o++] = 1; out[o++] = sps[1]; out[o++] = sps[2]; out[o++] = sps[3]; out[o++] = 0xff; out[o++] = 0xe0 | spsList.length;
		for (j = 0; j < spsList.length; j++) { out[o++] = spsList[j].length >> 8; out[o++] = spsList[j].length & 255; out.set(spsList[j], o); o += spsList[j].length; }
		out[o++] = ppsList.length;
		for (j = 0; j < ppsList.length; j++) { out[o++] = ppsList[j].length >> 8; out[o++] = ppsList[j].length & 255; out.set(ppsList[j], o); o += ppsList[j].length; }
		return out;
	};
	// read SPS / PPS out of an avcC box payload
	C.parseAvcC = function (b) {
		if (!b || b.length < 7 || b[0] !== 1) return null;
		var o = 6, sps = [], pps = [], n = b[5] & 31, j, L;
		for (j = 0; j < n && o + 2 <= b.length; j++) { L = (b[o] << 8) | b[o + 1]; sps.push(b.slice(o + 2, o + 2 + L)); o += 2 + L; }
		n = b[o++]; for (j = 0; j < n && o + 2 <= b.length; j++) { L = (b[o] << 8) | b[o + 1]; pps.push(b.slice(o + 2, o + 2 + L)); o += 2 + L; }
		return { lenSize: (b[4] & 3) + 1, sps: sps, pps: pps };
	};
	C.codecString = function (sps) { function h(x) { return (x < 16 ? "0" : "") + x.toString(16); } return "avc1." + h(sps[1]) + h(sps[2]) + h(sps[3]); };
	// remove emulation-prevention bytes (00 00 03 -> 00 00)
	C.unescape = function (b, max) {
		var n = Math.min(b.length, max || b.length), out = new Uint8Array(n), o = 0, z = 0;
		for (var i = 0; i < n; i++) { var x = b[i]; if (z >= 2 && x === 3) { z = 0; continue; } out[o++] = x; z = x === 0 ? z + 1 : 0; }
		return out.subarray(0, o);
	};
	function Bits(b) { this.b = b; this.p = 0; }
	Bits.prototype.u1 = function () { var v = (this.b[this.p >> 3] >> (7 - (this.p & 7))) & 1; this.p++; if (this.p > this.b.length * 8) throw new Error("bits"); return v; };
	Bits.prototype.u = function (n) { var v = 0; for (var i = 0; i < n; i++) v = v * 2 + this.u1(); return v; };
	Bits.prototype.ue = function () { var z = 0; while (this.u1() === 0) { z++; if (z > 31) throw new Error("ue"); } return (Math.pow(2, z) - 1) + this.u(z); };
	Bits.prototype.se = function () { var k = this.ue(); return k & 1 ? (k + 1) / 2 : -k / 2; };
	C.Bits = Bits;
	var HIGH = [100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135];
	function skipScaling(r, size) { var last = 8, next = 8; for (var j = 0; j < size; j++) { if (next !== 0) next = (last + r.se() + 256) % 256; last = next === 0 ? last : next; } }
	// SPS NAL (with its header byte) -> the fields we need
	C.parseSps = function (nal) {
		var r = new Bits(C.unescape(nal.subarray(1), 400)), s = { profile: r.u(8), constraints: r.u(8), level: r.u(8) };
		s.id = r.ue(); s.chroma = 1; s.sep = 0;
		if (HIGH.indexOf(s.profile) >= 0) {
			s.chroma = r.ue(); if (s.chroma === 3) s.sep = r.u1();
			s.bitDepth = r.ue() + 8; r.ue(); r.u1();
			if (r.u1()) for (var j = 0; j < (s.chroma !== 3 ? 8 : 12); j++) if (r.u1()) skipScaling(r, j < 6 ? 16 : 64);
		}
		s.log2MaxFrameNum = r.ue() + 4; s.pocType = r.ue();
		if (s.pocType === 0) s.log2MaxPocLsb = r.ue() + 4;
		else if (s.pocType === 1) { r.u1(); r.se(); r.se(); var nc = r.ue(); for (var k = 0; k < nc; k++) r.se(); }
		s.maxRefFrames = r.ue(); r.u1();
		var wmb = r.ue() + 1, hmu = r.ue() + 1; s.frameMbsOnly = r.u1();
		if (!s.frameMbsOnly) r.u1();
		r.u1();
		var cl = 0, cr = 0, ct = 0, cb = 0;
		if (r.u1()) { cl = r.ue(); cr = r.ue(); ct = r.ue(); cb = r.ue(); }
		var cux = s.chroma === 1 || s.chroma === 2 ? 2 : 1, cuy = (s.chroma === 1 ? 2 : 1) * (2 - s.frameMbsOnly);
		if (s.chroma === 0 || s.sep) { cux = 1; cuy = 2 - s.frameMbsOnly; }
		s.width = wmb * 16 - (cl + cr) * cux; s.height = hmu * 16 * (2 - s.frameMbsOnly) - (ct + cb) * cuy;
		return s;
	};
	// the start of a slice header: { type: 0..4 (P B I SP SI), idr, ref, frameNum, pocLsb }
	C.parseSlice = function (nal, sps) {
		var nt = nal[0] & 31, r = new Bits(C.unescape(nal.subarray(1), 64)), o = { idr: nt === 5, ref: (nal[0] >> 5) & 3 };
		r.ue(); o.type = r.ue() % 5; r.ue();
		if (sps) {
			if (sps.sep) r.u(2);
			o.frameNum = r.u(sps.log2MaxFrameNum);
			if (!sps.frameMbsOnly) { o.field = r.u1(); if (o.field) o.bottom = r.u1(); }
			if (o.idr) r.ue();
			if (sps.pocType === 0) o.pocLsb = r.u(sps.log2MaxPocLsb);
		}
		return o;
	};
	// picture order count for poc type 0 (8.2.1.1); state = {} kept between calls, frames in decode order
	C.pocType0 = function (state, sl, sps) {
		var max = Math.pow(2, sps.log2MaxPocLsb);
		if (sl.idr) { state.msb = 0; state.lsb = 0; }
		var pm = state.msb || 0, pl = state.lsb || 0, msb;
		if (sl.pocLsb < pl && pl - sl.pocLsb >= max / 2) msb = pm + max;
		else if (sl.pocLsb > pl && sl.pocLsb - pl > max / 2) msb = pm - max;
		else msb = pm;
		if (sl.ref) { state.msb = msb; state.lsb = sl.pocLsb; }
		return msb + sl.pocLsb;
	};
	// look at one access unit (array of NALs): { key, idr, vcl, sliceType, sps?, pps?, recovery }
	C.inspectAU = function (nals) {
		var r = { key: false, idr: false, vcl: null, sps: [], pps: [], recovery: false, aud: false };
		for (var j = 0; j < nals.length; j++) {
			var t = nals[j][0] & 31;
			if (t === 7) r.sps.push(nals[j]); else if (t === 8) r.pps.push(nals[j]);
			else if (t === 9) r.aud = true;
			else if (t === 6 && nals[j].length > 1 && nals[j][1] === 6) r.recovery = true;   // SEI payload type 6 = recovery point
			else if ((t === 5 || t === 1) && !r.vcl) { r.vcl = nals[j]; if (t === 5) r.idr = true; }
		}
		r.key = r.idr;
		return r;
	};
	// presentation order for frames in decode order. Feed {poc, idr} per frame (null for an empty/dropped slot);
	// returns display index (0-based over the whole stream) for frames once known, via out(decodeIndex, displayIndex).
	// lag = how many frames are held back (enough for any B-frame reordering).
	C.Reorder = function (out, lag) {
		this.out = out; this.lag = lag || 16; this.pend = []; this.seq = []; this.seqBase = 0; this.next = 0;
	};
	C.Reorder.prototype.push = function (dIdx, poc, idr) {
		if (idr && this.seq.length) this.flush();
		var f = { d: dIdx, poc: poc }; this.pend.push(f); this.seq.push(poc);
		while (this.pend.length > this.lag) this.emit();
	};
	C.Reorder.prototype.emit = function () {
		var f = this.pend.shift(), rank = 0;
		for (var j = 0; j < this.seq.length; j++) if (this.seq[j] < f.poc) rank++;
		this.out(f.d, this.seqBase + rank);
	};
	C.Reorder.prototype.flush = function () { while (this.pend.length) this.emit(); this.seqBase += this.seq.length; this.seq = []; };
	// largest (decode index - display index) over a list of pairs = how many frames video must start late so pts >= dts
	C.reorderDelay = function (pairs) { var d = 0; pairs.forEach(function (p) { d = Math.max(d, p[0] - p[1]); }); return d; };

	/* ---------- MP3 ---------- */
	var BR1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], BR2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
	var SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
	// MP3 (layer III) frame header at b[o] -> { len, samples, sampleRate, channels } or null
	C.mp3Header = function (b, o) {
		if (o + 4 > b.length || b[o] !== 0xff || (b[o + 1] & 0xe0) !== 0xe0) return null;
		var ver = (b[o + 1] >> 3) & 3, layer = (b[o + 1] >> 1) & 3, bri = b[o + 2] >> 4, sri = (b[o + 2] >> 2) & 3, pad = (b[o + 2] >> 1) & 1;
		if (ver === 1 || layer !== 1 || bri === 0 || bri === 15 || sri === 3) return null;
		var sr = SR[ver][sri], br = (ver === 3 ? BR1 : BR2)[bri] * 1000, mono = (b[o + 3] >> 6) === 3;
		var len = Math.floor((ver === 3 ? 144 : 72) * br / sr) + pad;
		return { len: len, samples: ver === 3 ? 1152 : 576, sampleRate: sr, channels: mono ? 1 : 2 };
	};
	// accumulates the bytes of an MP3 stream (cut into AVI chunks anywhere) and hands out whole frames
	C.Mp3Splitter = function () { this.buf = new Uint8Array(0); };
	C.Mp3Splitter.prototype.push = function (bytes) {
		var b = this.buf.length ? concat(this.buf, bytes) : bytes, o = 0, out = [];
		while (o + 4 <= b.length) {
			var h = C.mp3Header(b, o);
			if (!h) { o++; continue; }
			if (o + h.len > b.length) break;
			var nx = C.mp3Header(b, o + h.len);   // a real frame is followed by another (or the end of what we have)
			if (!nx && o + h.len + 4 <= b.length) { o++; continue; }
			out.push({ data: b.slice(o, o + h.len), h: h }); o += h.len;
		}
		this.buf = b.slice(o);
		return out;
	};
	function concat(a, b) { var c = new Uint8Array(a.length + b.length); c.set(a, 0); c.set(b, a.length); return c; }
	C.concat = concat;

	/* ---------- AAC ---------- */
	// one raw AAC access unit + its AudioSpecificConfig (2+ bytes) -> the same frame with a 7-byte ADTS header (so decodeAudioData can read a run of them)
	C.adtsFrame = function (au, asc) {
		var ot = Math.max(1, (asc && asc.length >= 2 ? asc[0] >> 3 : 2)), sri = asc && asc.length >= 2 ? ((asc[0] & 7) << 1) | (asc[1] >> 7) : 4, chc = asc && asc.length >= 2 ? (asc[1] >> 3) & 15 : 2;
		var len = au.length + 7, o = new Uint8Array(len);
		o[0] = 0xff; o[1] = 0xf1; o[2] = (((ot - 1) & 3) << 6) | ((sri & 15) << 2) | ((chc >> 2) & 1);
		o[3] = ((chc & 3) << 6) | ((len >> 11) & 3); o[4] = (len >> 3) & 0xff; o[5] = ((len & 7) << 5) | 0x1f; o[6] = 0xfc;
		o.set(au, 7); return o;
	};
	C.isAdts = function (d) { return d.length > 7 && d[0] === 0xff && (d[1] & 0xf6) === 0xf0; };
	// interleaved s16le of n channels -> planar Float32 (ffmpeg's -f s16le output)
	C.s16Planar = function (b, n) { return C.pcmToPlanar(b, n, 16, false); };

	/* ---------- PCM ---------- */
	// interleaved little-endian PCM bytes -> planar Float32 channels
	C.pcmToPlanar = function (b, channels, bits, float) {
		var bps = bits / 8, n = Math.floor(b.length / (bps * channels)), out = [], c, i;
		for (c = 0; c < channels; c++) out.push(new Float32Array(n));
		var dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
		for (i = 0; i < n; i++) for (c = 0; c < channels; c++) {
			var o = (i * channels + c) * bps, v;
			if (float) v = bits === 64 ? dv.getFloat64(o, true) : dv.getFloat32(o, true);
			else if (bits === 8) v = (b[o] - 128) / 128;
			else if (bits === 16) v = dv.getInt16(o, true) / 32768;
			else if (bits === 24) { var x = b[o] | (b[o + 1] << 8) | (b[o + 2] << 16); if (x & 0x800000) x -= 0x1000000; v = x / 8388608; }
			else v = dv.getInt32(o, true) / 2147483648;
			out[c][i] = v;
		}
		return out;
	};

	/* ---------- ffmpeg ---------- */
	// parse "ffmpeg -i file" log lines -> { duration, streams: [{ index, type, codec, width, height, fps, sampleRate, channels }] }
	C.parseFfmpegLog = function (log) {
		var r = { duration: 0, streams: [] }, lines = String(log || "").split(/\r?\n/);
		lines.forEach(function (ln) {
			var m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(ln);
			if (m) r.duration = (+m[1]) * 3600 + (+m[2]) * 60 + parseFloat(m[3]);
			m = /Stream #\d+:(\d+)[^:]*:\s*(Video|Audio|Subtitle|Data):\s*([a-z0-9_]+)(.*)$/i.exec(ln);
			if (!m) return;
			var s = { index: +m[1], type: m[2].toLowerCase(), codec: m[3].toLowerCase() }, rest = m[4];
			if (s.type === "video") {
				var d = /,\s*(\d{2,5})x(\d{2,5})/.exec(rest); if (d) { s.width = +d[1]; s.height = +d[2]; }
				var f = /([\d.]+)\s*fps/.exec(rest); if (f) s.fps = parseFloat(f[1]); else { f = /([\d.]+)\s*tbr/.exec(rest); if (f) s.fps = parseFloat(f[1]); }
				if (/attached pic/.test(rest)) s.cover = true;
				s.pix = (/,\s*(yuv[a-z0-9]+|nv12|rgb24|bgra|gray)\b/.exec(rest) || [])[1] || "";
			} else if (s.type === "audio") {
				var sr = /(\d{4,6})\s*Hz/.exec(rest); if (sr) s.sampleRate = +sr[1];
				s.channels = /\bmono\b/.test(rest) ? 1 : /\bstereo\b/.test(rest) ? 2 : (/(\d)\s*channels/.exec(rest) || [0, 2])[1] * 1;
			}
			r.streams.push(s);
		});
		return r;
	};
	// ffmpeg arguments that make an MP4 Camtasia (and phones) can read: copy H.264 when possible, otherwise x264;
	// AAC sound (copied when it already is AAC). opts: { quality: "high" | "balanced" | "small", speed: "fast" | "small" }
	C.ffmpegPlan = function (probe, inName, outName, opts) {
		opts = opts || {};
		var v = probe.streams.filter(function (s) { return s.type === "video" && !s.cover; })[0], a = probe.streams.filter(function (s) { return s.type === "audio"; })[0];
		if (!v) return { ok: false, error: "No video picture was found in this file." };
		var copyV = v.codec === "h264" && (!v.pix || /^(yuv420p|yuvj420p)$/.test(v.pix)) && !opts.reencode;
		var crf = { high: 18, balanced: 21, small: 25 }[opts.quality || "balanced"] || 21;
		var args = ["-hide_banner", "-i", inName, "-map", "0:" + v.index];
		if (a) args.push("-map", "0:" + a.index);
		if (copyV) args.push("-c:v", "copy");
		else args.push("-c:v", "libx264", "-preset", "veryfast", "-crf", String(crf), "-pix_fmt", "yuv420p", "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2");
		if (a) { if (a.codec === "aac" && copyV) args.push("-c:a", "copy"); else args.push("-c:a", "aac", "-b:a", "192k"); }
		args.push("-movflags", "+faststart", "-y", outName);
		return { ok: true, copyVideo: copyV, copyAudio: !!a && a.codec === "aac" && copyV, hasAudio: !!a, video: v, audio: a || null, args: args, duration: probe.duration };
	};
	// "time=00:01:02.50" in an ffmpeg progress line -> seconds
	C.ffmpegTime = function (line) { var m = /time=\s*(-?\d+):(\d+):(\d+(?:\.\d+)?)/.exec(line || ""); return m ? Math.max(0, (+m[1]) * 3600 + (+m[2]) * 60 + parseFloat(m[3])) : null; };

	/* ---------- which engine ---------- */
	// info = { container: "avi" | ..., avi?: describeAvi(), hasB?: bool, pocType? }
	// -> { engine: "native" | "ffmpeg", why }
	C.route = function (info) {
		if (info.container === "avi" && info.avi) {
			var a = info.avi;
			if (!a.h264) return { engine: "ffmpeg", why: a.reasons.join("; ") || "not H.264" };
			if (a.reasons.length) return { engine: "ffmpeg", why: a.reasons.join("; ") };
			if (info.hasB && info.pocType !== 0) return { engine: "ffmpeg", why: "B-frames this page cannot reorder" };
			return { engine: "native", why: "H.264 is copied as it is" + (a.audioKind === "aac" ? ", AAC sound copied" : a.audioKind === "none" ? "" : ", sound made AAC") };
		}
		return { engine: "ffmpeg", why: "read with ffmpeg" };
	};
	// ffmpeg.wasm keeps the result in memory (32-bit WebAssembly): warn past this
	C.FFMPEG_SAFE_BYTES = 1.6e9;

	if (typeof module !== "undefined" && module.exports) module.exports = C;
	root.MESConv = C;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Audio Editor: pure model + DSP (window.MESAudio; node: require('./lib.js')). No DOM here.
 * Times inside the model are whole samples at the project rate. A track = {id, name, nch, gain (dB), pan (-1..1), mute, solo, clips: [{id, start, ch: Float32Array[]}]}.
 * Clips and their arrays are never changed in place: every edit returns new objects and keeps untouched arrays shared, so undo snapshots are cheap. */
(function (root) {
	"use strict";
	var A = {}, seq = 1;
	A.uid = function (p) { return (p || "c") + (seq++).toString(36) + Math.random().toString(36).slice(2, 6); };

	/* ---------- time ---------- */
	A.fmtTime = function (sec, digits) {
		if (!isFinite(sec)) sec = 0; var neg = sec < 0; sec = Math.abs(sec); digits = digits == null ? 3 : digits;
		var h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec - Math.floor(sec / 60) * 60, ss = s.toFixed(digits);
		if (+ss >= 60) { ss = (0).toFixed(digits); m++; if (m === 60) { m = 0; h++; } }
		if (ss.indexOf(".") === 1 || (digits === 0 && ss.length === 1)) ss = "0" + ss;
		return (neg ? "-" : "") + (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + ss;
	};
	/* "1:02.5", "62.5", "1:00:02", "90s", "2m" -> seconds (NaN when unreadable) */
	A.parseTime = function (s) {
		s = String(s || "").trim().toLowerCase(); if (!s) return NaN;
		var m = s.match(/^(-?\d+(?:\.\d+)?)\s*(ms|s|sec|m|min|h)?$/);
		if (m) { var v = +m[1], u = m[2] || "s"; return u === "ms" ? v / 1000 : u === "m" || u === "min" ? v * 60 : u === "h" ? v * 3600 : v; }
		var p = s.split(":"); if (p.length < 2 || p.length > 3 || p.some(function (x) { return !/^\d+(\.\d+)?$/.test(x); })) return NaN;
		return p.reduce(function (acc, x) { return acc * 60 + +x; }, 0);
	};
	A.dbToGain = function (db) { return Math.pow(10, db / 20); };
	A.gainToDb = function (g) { return g > 0 ? 20 * Math.log10(g) : -Infinity; };

	/* ---------- channels ---------- */
	A.conform = function (ch, n) {
		if (ch.length === n) return ch;
		if (n === 1) { var a = ch[0], b = ch[1], m = new Float32Array(a.length), i; for (i = 0; i < a.length; i++) m[i] = (a[i] + b[i]) * 0.5; return [m]; }
		return [ch[0], ch[0]];
	};
	A.slice = function (ch, a, b) { return ch.map(function (c) { return c.slice(a, b); }); };
	A.concat = function (list) {
		var n = list.reduce(function (s, ch) { return s + ch[0].length; }, 0), nch = list[0].length, out = [], k;
		for (k = 0; k < nch; k++) { var o = new Float32Array(n), p = 0; list.forEach(function (ch) { o.set(ch[k], p); p += ch[k].length; }); out.push(o); }
		return out;
	};
	A.zeros = function (nch, n) { var o = [], k; for (k = 0; k < nch; k++) o.push(new Float32Array(n)); return o; };

	/* ---------- tracks / clips ---------- */
	A.track = function (o) {
		o = o || {};
		return { id: o.id || A.uid("t"), name: o.name || "Track", nch: o.nch || 1, gain: o.gain || 0, pan: o.pan || 0, mute: !!o.mute, solo: !!o.solo, clips: o.clips || [] };
	};
	A.clip = function (start, ch) { return { id: A.uid("c"), start: Math.round(start), ch: ch }; };
	A.clipLen = function (c) { return c.ch[0].length; };
	A.trackEnd = function (t) { return t.clips.reduce(function (m, c) { return Math.max(m, c.start + A.clipLen(c)); }, 0); };
	A.projectEnd = function (tracks) { return tracks.reduce(function (m, t) { return Math.max(m, A.trackEnd(t)); }, 0); };
	function withClips(t, clips) { var n = {}, k; for (k in t) n[k] = t[k]; n.clips = clips.filter(function (c) { return A.clipLen(c) > 0; }).sort(function (a, b) { return a.start - b.start; }); return n; }
	A.withClips = withClips;
	function piece(c, a, b, start) { return { id: A.uid("c"), start: start, ch: A.slice(c.ch, a, b) }; }

	/* split every clip that crosses `at` */
	A.split = function (t, at) {
		var out = [];
		t.clips.forEach(function (c) {
			var e = c.start + A.clipLen(c);
			if (at > c.start && at < e) { out.push(piece(c, 0, at - c.start, c.start)); out.push(piece(c, at - c.start, e - c.start, at)); }
			else out.push(c);
		});
		return withClips(t, out);
	};
	/* copy of [a, b) as clips whose starts are relative to a */
	A.copyRange = function (t, a, b) {
		var out = [];
		t.clips.forEach(function (c) {
			var s = c.start, e = s + A.clipLen(c), x = Math.max(a, s), y = Math.min(b, e);
			if (y > x) out.push(piece(c, x - s, y - s, x - a));
		});
		return { len: b - a, nch: t.nch, clips: out };
	};
	/* delete [a, b); ripple = later audio moves left */
	A.deleteRange = function (t, a, b, ripple) {
		var out = [], d = b - a;
		t.clips.forEach(function (c) {
			var s = c.start, e = s + A.clipLen(c);
			if (e <= a) { out.push(c); return; }
			if (s >= b) { out.push(ripple ? { id: c.id, start: s - d, ch: c.ch } : c); return; }
			if (s < a) out.push(piece(c, 0, a - s, s));
			if (e > b) out.push(piece(c, b - s, e - s, ripple ? a : b));
		});
		return withClips(t, out);
	};
	/* keep only [a, b) (positions unchanged) */
	A.trim = function (t, a, b) {
		var out = [];
		t.clips.forEach(function (c) { var s = c.start, e = s + A.clipLen(c), x = Math.max(a, s), y = Math.min(b, e); if (y > x) out.push(x === s && y === e ? c : piece(c, x - s, y - s, x)); });
		return withClips(t, out);
	};
	/* insert a copied block at `at` (later audio moves right) */
	A.insert = function (t, at, block) {
		var sp = A.split(t, at), out = sp.clips.map(function (c) { return c.start >= at ? { id: c.id, start: c.start + block.len, ch: c.ch } : c; });
		block.clips.forEach(function (c) { out.push({ id: A.uid("c"), start: at + c.start, ch: A.conform(c.ch, t.nch) }); });
		return withClips(t, out);
	};
	/* apply fn(segmentChannels, absStart) -> new channels (same length) to [a, b) */
	A.mapRange = function (t, a, b, fn) {
		var out = [];
		t.clips.forEach(function (c) {
			var s = c.start, e = s + A.clipLen(c), x = Math.max(a, s), y = Math.min(b, e);
			if (y <= x) { out.push(c); return; }
			var seg = fn(A.slice(c.ch, x - s, y - s), x), parts = [];
			if (x > s) parts.push(A.slice(c.ch, 0, x - s));
			parts.push(seg);
			if (y < e) parts.push(A.slice(c.ch, y - s, e - s));
			out.push({ id: A.uid("c"), start: s, ch: A.concat(parts) });
		});
		return withClips(t, out);
	};
	/* the audio of [a, b) of one track as one buffer (gaps = silence), no gain / pan */
	A.renderTrack = function (t, a, b) {
		var out = A.zeros(t.nch, Math.max(0, b - a));
		t.clips.forEach(function (c) {
			var s = c.start, e = s + A.clipLen(c), x = Math.max(a, s), y = Math.min(b, e), k;
			if (y > x) for (k = 0; k < t.nch; k++) out[k].set(c.ch[Math.min(k, c.ch.length - 1)].subarray(x - s, y - s), x - a);
		});
		return out;
	};
	/* write a full-range buffer back into the clips that cover [a, b) */
	A.writeRange = function (t, a, b, buf) { return A.mapRange(t, a, b, function (seg, x) { return seg.map(function (c, k) { return buf[k].slice(x - a, x - a + c.length); }); }); };
	A.pan = function (p) { var x = (p + 1) * Math.PI / 4; return [Math.cos(x) * Math.SQRT2, Math.sin(x) * Math.SQRT2]; }; // equal power, 0 = unity both sides
	/* mixdown of [a, b) to nchOut channels with track gain / pan / mute / solo */
	A.mix = function (tracks, a, b, nchOut) {
		var anySolo = tracks.some(function (t) { return t.solo; }), out = A.zeros(nchOut, Math.max(0, b - a));
		tracks.forEach(function (t) {
			if (t.mute || (anySolo && !t.solo)) return;
			var g = A.dbToGain(t.gain), pg = A.pan(Math.max(-1, Math.min(1, t.pan))), buf = A.renderTrack(t, a, b), i, k;
			for (k = 0; k < nchOut; k++) {
				var src = buf[Math.min(k, buf.length - 1)], o = out[k], gk = g * (nchOut === 2 ? (t.nch === 1 ? pg[k] : (k === 0 ? Math.min(1, pg[0]) : Math.min(1, pg[1]))) : 1);
				if (nchOut === 1 && buf.length === 2) { for (i = 0; i < o.length; i++) o[i] += g * 0.5 * (buf[0][i] + buf[1][i]); continue; }
				for (i = 0; i < o.length; i++) o[i] += gk * src[i];
			}
		});
		return out;
	};

	/* ---------- waveform peaks (min / max per block) ---------- */
	A.peaks = function (x, block) {
		var n = Math.ceil(x.length / block), mn = new Float32Array(n), mx = new Float32Array(n), i, j;
		for (i = 0; i < n; i++) { var lo = 1e9, hi = -1e9, e = Math.min(x.length, (i + 1) * block); for (j = i * block; j < e; j++) { var v = x[j]; if (v < lo) lo = v; if (v > hi) hi = v; } mn[i] = lo === 1e9 ? 0 : lo; mx[i] = hi === -1e9 ? 0 : hi; }
		return { block: block, min: mn, max: mx };
	};
	/* peak pyramid: block 64, 512, 4096 */
	A.peakSet = function (ch) { return ch.map(function (c) { var p1 = A.peaks(c, 64); return [p1, merge(p1, 8), merge(merge(p1, 8), 8)]; }); };
	function merge(p, f) { var n = Math.ceil(p.min.length / f), mn = new Float32Array(n), mx = new Float32Array(n), i, j; for (i = 0; i < n; i++) { var lo = 1e9, hi = -1e9; for (j = i * f; j < Math.min(p.min.length, (i + 1) * f); j++) { if (p.min[j] < lo) lo = p.min[j]; if (p.max[j] > hi) hi = p.max[j]; } mn[i] = lo; mx[i] = hi; } return { block: p.block * f, min: mn, max: mx }; }

	/* ---------- effects (each: Float32Array[] -> new Float32Array[]) ---------- */
	A.gain = function (ch, db) { var g = A.dbToGain(db); return ch.map(function (c) { var o = new Float32Array(c.length), i; for (i = 0; i < c.length; i++) o[i] = c[i] * g; return o; }); };
	A.reverse = function (ch) { return ch.map(function (c) { return c.slice().reverse(); }); };
	A.silence = function (ch) { return ch.map(function (c) { return new Float32Array(c.length); }); };
	/* curve: 'linear' | 'equal' (equal power: sin) | 'exp' (logarithmic-sounding, -60 dB start) | 's' (smooth step) */
	A.fadeShape = function (x, curve) {
		x = Math.max(0, Math.min(1, x));
		if (curve === "equal") return Math.sin(x * Math.PI / 2);
		if (curve === "exp") return x <= 0 ? 0 : Math.pow(10, -3 * (1 - x)) * (x < 0.02 ? x / 0.02 : 1);
		if (curve === "s") return x * x * (3 - 2 * x);
		return x;
	};
	/* fade over the whole buffer; total = full length of the faded range, off = where this piece starts inside it */
	A.fade = function (ch, dir, curve, total, off) {
		total = total || ch[0].length; off = off || 0;
		return ch.map(function (c) { var o = new Float32Array(c.length), i; for (i = 0; i < c.length; i++) { var p = (off + i + 0.5) / total; o[i] = c[i] * A.fadeShape(dir === "in" ? p : 1 - p, curve); } return o; });
	};
	A.peak = function (ch) { var m = 0; ch.forEach(function (c) { for (var i = 0; i < c.length; i++) { var v = Math.abs(c[i]); if (v > m) m = v; } }); return m; };
	/* background-noise level: the quietest 10% of 50 ms blocks (mono mix), as RMS in dBFS. Used to show what the noise removal did. */
	A.noiseFloor = function (ch, sr) {
		var n = ch[0] ? ch[0].length : 0, B = Math.max(64, Math.round((sr || 48000) * 0.05)), v = [], i, k;
		for (i = 0; i + B <= n; i += B) { var e = 0; for (var j = i; j < i + B; j++) { var x = 0; for (k = 0; k < ch.length; k++) x += ch[k][j]; x /= ch.length; e += x * x; } v.push(e / B); }
		if (!v.length) return -Infinity; v.sort(function (a, b) { return a - b; });
		var m = Math.max(1, Math.floor(v.length * 0.1)), s = 0; for (i = 0; i < m; i++) s += v[i];
		return s > 0 ? 10 * Math.log10(s / m) : -Infinity;
	};
	/* plain-English summary of a before / after noise floor */
	A.noiseReport = function (before, after) {
		if (!isFinite(before)) return { db: 0, b: before, a: after, text: "This part is silent: there is no noise to remove." };
		var aft = isFinite(after) ? after : -120, d = before - aft;
		if (d < 3) return { db: d, b: before, a: aft, text: "Background noise " + before.toFixed(0) + " dB → " + aft.toFixed(0) + " dB: almost no steady noise was found to remove." };
		return { db: d, b: before, a: aft, text: "Background noise " + before.toFixed(0) + " dB → " + aft.toFixed(0) + " dB (" + d.toFixed(0) + " dB quieter)." };
	};
	A.normalizePeakGain = function (ch, targetDb) { var p = A.peak(ch); return p > 0 ? targetDb - A.gainToDb(p) : 0; };

	/* biquad (RBJ cookbook) */
	A.biquad = function (type, f0, sr, q, gainDb) {
		var Ag = Math.pow(10, (gainDb || 0) / 40), w = 2 * Math.PI * Math.min(f0, sr * 0.49) / sr, cw = Math.cos(w), sw = Math.sin(w), al = sw / (2 * q), b0, b1, b2, a0, a1, a2;
		if (type === "highpass") { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; }
		else if (type === "lowpass") { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; }
		else if (type === "peak") { b0 = 1 + al * Ag; b1 = -2 * cw; b2 = 1 - al * Ag; a0 = 1 + al / Ag; a1 = -2 * cw; a2 = 1 - al / Ag; }
		else if (type === "notch") { b0 = 1; b1 = -2 * cw; b2 = 1; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; }
		else {
			var sa = 2 * Math.sqrt(Ag) * al;
			if (type === "highshelf") { b0 = Ag * ((Ag + 1) + (Ag - 1) * cw + sa); b1 = -2 * Ag * ((Ag - 1) + (Ag + 1) * cw); b2 = Ag * ((Ag + 1) + (Ag - 1) * cw - sa); a0 = (Ag + 1) - (Ag - 1) * cw + sa; a1 = 2 * ((Ag - 1) - (Ag + 1) * cw); a2 = (Ag + 1) - (Ag - 1) * cw - sa; }
			else { b0 = Ag * ((Ag + 1) - (Ag - 1) * cw + sa); b1 = 2 * Ag * ((Ag - 1) - (Ag + 1) * cw); b2 = Ag * ((Ag + 1) - (Ag - 1) * cw - sa); a0 = (Ag + 1) + (Ag - 1) * cw + sa; a1 = -2 * ((Ag - 1) + (Ag + 1) * cw); a2 = (Ag + 1) + (Ag - 1) * cw - sa; }
		}
		return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
	};
	A.filt = function (c, f) { var o = new Float32Array(c.length), x1 = 0, x2 = 0, y1 = 0, y2 = 0, i; for (i = 0; i < c.length; i++) { var v = c[i], y = f.b0 * v + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; o[i] = y; } return o; };
	/* biquad magnitude response in dB at frequency f */
	A.response = function (f, freq, sr) {
		var w = 2 * Math.PI * freq / sr, cr = Math.cos(w), ci = -Math.sin(w), c2r = Math.cos(2 * w), c2i = -Math.sin(2 * w);
		var nr = f.b0 + f.b1 * cr + f.b2 * c2r, ni = f.b1 * ci + f.b2 * c2i, dr = 1 + f.a1 * cr + f.a2 * c2r, di = f.a1 * ci + f.a2 * c2i;
		return 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di));
	};
	/* EQ: bands = [{type, f, q, db}] */
	A.EQ_PRESETS = {
		voice: { name: "Voice clarity", bands: [{ type: "highpass", f: 80, q: 0.707 }, { type: "peak", f: 250, q: 1, db: -3 }, { type: "peak", f: 3200, q: 1, db: 3 }, { type: "highshelf", f: 9000, q: 0.707, db: 2 }] },
		lowcut: { name: "Low cut (rumble, 80 Hz)", bands: [{ type: "highpass", f: 80, q: 0.707 }] },
		lowcut120: { name: "Low cut (wind / handling, 120 Hz)", bands: [{ type: "highpass", f: 120, q: 0.707 }, { type: "highpass", f: 120, q: 0.707 }] },
		podcast: { name: "Podcast warmth", bands: [{ type: "highpass", f: 70, q: 0.707 }, { type: "lowshelf", f: 150, q: 0.707, db: 2 }, { type: "peak", f: 400, q: 1.2, db: -2 }, { type: "peak", f: 4000, q: 1, db: 2 }] },
		demud: { name: "Remove muddiness", bands: [{ type: "peak", f: 300, q: 1.2, db: -5 }] },
		bright: { name: "Brighter", bands: [{ type: "highshelf", f: 6000, q: 0.707, db: 4 }] },
		telephone: { name: "Telephone", bands: [{ type: "highpass", f: 400, q: 0.707 }, { type: "highpass", f: 400, q: 0.707 }, { type: "lowpass", f: 3200, q: 0.707 }, { type: "lowpass", f: 3200, q: 0.707 }] },
		bass: { name: "Bass boost", bands: [{ type: "lowshelf", f: 120, q: 0.707, db: 5 }] }
	};
	A.eq = function (ch, sr, bands) {
		var fs = bands.map(function (b) { return A.biquad(b.type, b.f, sr, b.q || 0.707, b.db || 0); });
		return ch.map(function (c) { var o = c; fs.forEach(function (f) { o = A.filt(o, f); }); return o === c ? c.slice() : o; });
	};
	A.eqResponse = function (bands, sr, freq) { return bands.reduce(function (s, b) { return s + A.response(A.biquad(b.type, b.f, sr, b.q || 0.707, b.db || 0), freq, sr); }, 0); };

	/* ---------- loudness (ITU-R BS.1770-4 / EBU R128) ---------- */
	function kFilters(sr) {
		var G = 4.0, Q1 = 1 / Math.SQRT2, f1 = 1500, Ag = Math.pow(10, G / 40), w = 2 * Math.PI * f1 / sr, cw = Math.cos(w), al = Math.sin(w) / (2 * Q1), sa = 2 * Math.sqrt(Ag) * al;
		var a0 = (Ag + 1) - (Ag - 1) * cw + sa, s1 = { b0: Ag * ((Ag + 1) + (Ag - 1) * cw + sa) / a0, b1: -2 * Ag * ((Ag - 1) + (Ag + 1) * cw) / a0, b2: Ag * ((Ag + 1) + (Ag - 1) * cw - sa) / a0, a1: 2 * ((Ag - 1) - (Ag + 1) * cw) / a0, a2: ((Ag + 1) - (Ag - 1) * cw - sa) / a0 };
		var w2 = 2 * Math.PI * 38 / sr, c2 = Math.cos(w2), al2 = Math.sin(w2) / (2 * 0.5), b0 = 1 + al2, s2 = { b0: (1 + c2) / 2 / b0, b1: -(1 + c2) / b0, b2: (1 + c2) / 2 / b0, a1: -2 * c2 / b0, a2: (1 - al2) / b0 };
		return [s1, s2];
	}
	/* -> {integrated LUFS, momentaryMax, shortTermMax, range LU, blocks} */
	A.loudness = function (ch, sr) {
		var kf = kFilters(sr), w = ch.map(function (c) { return A.filt(A.filt(c, kf[0]), kf[1]); }), n = ch[0].length;
		var bl = Math.round(0.4 * sr), hop = Math.round(0.1 * sr), blocks = [], i, k;
		if (n < bl) { var s0 = 0; w.forEach(function (c) { for (i = 0; i < n; i++) s0 += c[i] * c[i]; }); var z = n ? s0 / n : 0; return { integrated: z > 0 ? -0.691 + 10 * Math.log10(z) : -Infinity, blocks: [] }; }
		/* running sums of squares per channel */
		var cs = w.map(function (c) { var s = new Float64Array(n + 1); for (i = 0; i < n; i++) s[i + 1] = s[i] + c[i] * c[i]; return s; });
		for (i = 0; i + bl <= n; i += hop) { var z2 = 0; for (k = 0; k < cs.length; k++) z2 += (cs[k][i + bl] - cs[k][i]) / bl; blocks.push(z2); }
		var L = function (z) { return -0.691 + 10 * Math.log10(z); };
		var abs = blocks.filter(function (z) { return z > 0 && L(z) > -70; });
		if (!abs.length) return { integrated: -Infinity, blocks: blocks, momentaryMax: -Infinity };
		var mean = abs.reduce(function (a, b) { return a + b; }, 0) / abs.length, rel = L(mean) - 10, gated = abs.filter(function (z) { return L(z) > rel; });
		var integ = L(gated.reduce(function (a, b) { return a + b; }, 0) / gated.length);
		var mom = blocks.reduce(function (m, z) { return Math.max(m, z > 0 ? L(z) : -Infinity); }, -Infinity);
		/* loudness range: short-term (3 s) blocks, -70 abs gate, -20 rel gate, 10th..95th percentile */
		var st = [], bl3 = 3 * sr; for (i = 0; i + bl3 <= n; i += hop) { var z3 = 0; for (k = 0; k < cs.length; k++) z3 += (cs[k][i + bl3] - cs[k][i]) / bl3; if (z3 > 0 && L(z3) > -70) st.push(z3); }
		var lra = 0, stMax = -Infinity;
		if (st.length > 1) { var sm = L(st.reduce(function (a, b) { return a + b; }, 0) / st.length) - 20, sg = st.filter(function (z) { return L(z) > sm; }).map(L).sort(function (a, b) { return a - b; }); if (sg.length > 1) lra = sg[Math.round(0.95 * (sg.length - 1))] - sg[Math.round(0.1 * (sg.length - 1))]; stMax = st.reduce(function (m, z) { return Math.max(m, L(z)); }, -Infinity); }
		return { integrated: integ, momentaryMax: mom, shortTermMax: stMax, range: lra, blocks: blocks };
	};
	/* true peak (dBTP) by 4x windowed-sinc oversampling */
	var tpTab = null;
	function tpTable() {
		if (tpTab) return tpTab; var H = 12, P = 4, t = [], ph, j;
		for (ph = 1; ph < P; ph++) { var row = [], fr = ph / P; for (j = -H + 1; j <= H; j++) { var d = j - fr, s = Math.sin(Math.PI * d) / (Math.PI * d), wv = 0.5 + 0.5 * Math.cos(Math.PI * d / H); row.push(s * wv); } t.push(row); }
		return tpTab = t;
	}
	A.truePeak = function (ch) {
		var t = tpTable(), H = 12, m = 0;
		ch.forEach(function (c) {
			var n = c.length, i, j, r;
			for (i = 0; i < n; i++) {
				var v = Math.abs(c[i]); if (v > m) m = v;
				if (i + 1 >= n) continue;
				/* only interpolate where neighbours are loud enough to matter */
				if (Math.max(Math.abs(c[i]), Math.abs(c[i + 1])) < m * 0.5) continue;
				for (r = 0; r < t.length; r++) { var acc = 0, row = t[r]; for (j = 0; j < row.length; j++) { var k = i + j - H + 1; if (k >= 0 && k < n) acc += c[k] * row[j]; } acc = Math.abs(acc); if (acc > m) m = acc; }
			}
		});
		return m > 0 ? A.gainToDb(m) : -Infinity;
	};

	/* ---------- dynamics ---------- */
	/* lookahead peak limiter (stereo linked): nothing goes above ceilingDb; attack = lookahead, release in ms */
	A.limiter = function (ch, sr, ceilingDb, releaseMs, lookMs) {
		var c = A.dbToGain(ceilingDb), n = ch[0].length, la = Math.max(1, Math.round((lookMs || 5) * sr / 1000)), rel = Math.exp(-1 / ((releaseMs || 80) * sr / 1000)), i, k;
		var need = new Float32Array(n);
		for (i = 0; i < n; i++) { var p = 0; for (k = 0; k < ch.length; k++) { var v = Math.abs(ch[k][i]); if (v > p) p = v; } need[i] = p > c ? c / p : 1; }
		/* h[o] = min(need[o .. o + la]); s = moving average of h over la + 1 samples (a linear ramp that still reaches every peak); exponential release */
		var h = new Float32Array(n), dq = new Int32Array(n), hd = 0, tl = 0, o2;
		for (i = 0; i < n; i++) { while (tl > hd && need[dq[tl - 1]] >= need[i]) tl--; dq[tl++] = i; o2 = i - la; if (o2 >= 0) { while (dq[hd] < o2) hd++; h[o2] = need[dq[hd]]; } }
		for (o2 = Math.max(0, n - la); o2 < n; o2++) { while (dq[hd] < o2) hd++; h[o2] = need[dq[hd]]; }
		var out = ch.map(function () { return new Float32Array(n); }), g = 1, sum = 0;
		for (i = 0; i < n; i++) {
			sum += h[i]; if (i > la) sum -= h[i - la - 1];
			var cnt = Math.min(i + 1, la + 1), sm = (sum + (la + 1 - cnt) * h[0]) / (la + 1);
			g = sm < g ? sm : sm + (g - sm) * rel;
			for (k = 0; k < ch.length; k++) out[k][i] = ch[k][i] * g;
		}
		return out;
	};
	/* feed-forward compressor, stereo linked, soft knee. o: {threshold dB, ratio, attack ms, release ms, knee dB, makeup dB | 'auto'} */
	A.compress = function (ch, sr, o) {
		var th = o.threshold, ra = Math.max(1, o.ratio), kn = o.knee == null ? 6 : o.knee, at = Math.exp(-1 / ((o.attack || 10) * sr / 1000)), rl = Math.exp(-1 / ((o.release || 120) * sr / 1000));
		var mk = o.makeup === "auto" ? -(th - th / ra) * 0.5 : (o.makeup || 0), n = ch[0].length, env = -120, i, k, out = ch.map(function () { return new Float32Array(n); });
		for (i = 0; i < n; i++) {
			var p = 0; for (k = 0; k < ch.length; k++) { var v = Math.abs(ch[k][i]); if (v > p) p = v; }
			var x = p > 1e-6 ? 20 * Math.log10(p) : -120;
			env = x > env ? x + (env - x) * at : x + (env - x) * rl;
			var over = env - th, red;
			if (2 * over < -kn) red = 0; else if (2 * Math.abs(over) <= kn) red = (1 / ra - 1) * Math.pow(over + kn / 2, 2) / (2 * kn); else red = (1 / ra - 1) * over;
			var g = Math.pow(10, (red + mk) / 20); for (k = 0; k < ch.length; k++) out[k][i] = ch[k][i] * g;
		}
		return out;
	};
	A.compRedDb = function (inDb, o) { var ra = Math.max(1, o.ratio), kn = o.knee == null ? 6 : o.knee, over = inDb - o.threshold; if (2 * over < -kn) return 0; if (2 * Math.abs(over) <= kn) return (1 / ra - 1) * Math.pow(over + kn / 2, 2) / (2 * kn); return (1 / ra - 1) * over; };
	/* loudness normalisation: gain to target LUFS, then true-peak limiting to the ceiling. -> {ch, before, after, gain, tp} */
	A.loudnessNormalize = function (ch, sr, targetLufs, tpCeilDb) {
		var m = A.loudness(ch, sr); if (!isFinite(m.integrated)) return { ch: ch.map(function (c) { return c.slice(); }), before: m.integrated, after: m.integrated, gain: 0, tp: A.truePeak(ch) };
		var g = targetLufs - m.integrated, y = A.gain(ch, g), tp = A.truePeak(y), ceil = tpCeilDb, it = 0;
		while (tp > tpCeilDb + 0.05 && it < 4) { y = A.limiter(A.gain(ch, g), sr, ceil - 0.1, 100, 5); tp = A.truePeak(y); ceil -= (tp - tpCeilDb) + 0.1; it++; }
		return { ch: y, before: m.integrated, after: A.loudness(y, sr).integrated, gain: g, tp: tp };
	};

	/* ---------- de-click: second-difference outliers -> cubic interpolation ---------- */
	A.declick = function (ch, sr, sensitivity) {
		var k = 30 - 22 * Math.max(0, Math.min(1, sensitivity == null ? 0.5 : sensitivity)), fixed = 0;
		var out = ch.map(function (c) {
			var n = c.length, y = c.slice(), d = new Float32Array(n), i, B = 2048;
			for (i = 1; i < n - 1; i++) d[i] = Math.abs(c[i - 1] - 2 * c[i] + c[i + 1]);
			var bad = new Uint8Array(n);
			for (var s = 0; s < n; s += B) {
				var e = Math.min(n, s + B), arr = Array.prototype.slice.call(d.subarray(s, e)).sort(function (a, b) { return a - b; }), med = arr[arr.length >> 1] || 0, thr = Math.max(1e-4, med * k);
				for (i = s; i < e; i++) if (d[i] > thr) { for (var j = Math.max(0, i - 3); j <= Math.min(n - 1, i + 3); j++) bad[j] = 1; }
			}
			i = 0;
			while (i < n) {
				if (!bad[i]) { i++; continue; }
				var a = i; while (i < n && bad[i]) i++; var b = i; // [a, b) bad
				if (b - a > Math.round(sr * 0.003) || a < 2 || b > n - 2) continue;
				var p0 = y[a - 2], p1 = y[a - 1], p2 = y[b], p3 = y[b + 1], m1 = p1 - p0, m2 = p3 - p2, L = b - a + 1;
				for (var q = a; q < b; q++) { var t = (q - a + 1) / L, t2 = t * t, t3 = t2 * t; y[q] = (2 * t3 - 3 * t2 + 1) * p1 + (t3 - 2 * t2 + t) * m1 * L + (-2 * t3 + 3 * t2) * p2 + (t3 - t2) * m2 * L; }
				fixed++;
			}
			return y;
		});
		out.fixed = fixed;
		return out;
	};

	/* ---------- export ---------- */
	/* interleaved WAV: bits 16 | 24 | 32 (float) */
	A.wav = function (ch, sr, bits) {
		bits = bits || 16; var nch = ch.length, n = ch[0].length, bps = bits / 8, size = n * nch * bps, buf = new ArrayBuffer(44 + size), v = new DataView(buf), p = 44, i, k;
		function s(o, t) { for (var j = 0; j < t.length; j++) v.setUint8(o + j, t.charCodeAt(j)); }
		s(0, "RIFF"); v.setUint32(4, 36 + size, true); s(8, "WAVE"); s(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, bits === 32 ? 3 : 1, true); v.setUint16(22, nch, true);
		v.setUint32(24, sr, true); v.setUint32(28, sr * nch * bps, true); v.setUint16(32, nch * bps, true); v.setUint16(34, bits, true); s(36, "data"); v.setUint32(40, size, true);
		for (i = 0; i < n; i++) for (k = 0; k < nch; k++) {
			var x = Math.max(-1, Math.min(1, ch[k][i]));
			if (bits === 32) { v.setFloat32(p, ch[k][i], true); p += 4; }
			else if (bits === 24) { var q = Math.round(x * 8388607); v.setUint8(p, q & 255); v.setUint8(p + 1, (q >> 8) & 255); v.setUint8(p + 2, (q >> 16) & 255); p += 3; }
			else { v.setInt16(p, Math.round(x < 0 ? x * 32768 : x * 32767), true); p += 2; }
		}
		return buf;
	};
	/* 16-bit PCM WAV reader (tests and project files) -> {sr, ch} */
	A.readWav = function (buf) {
		var v = new DataView(buf), p = 12, fmt = null, ch = null;
		while (p + 8 <= v.byteLength) {
			var id = String.fromCharCode(v.getUint8(p), v.getUint8(p + 1), v.getUint8(p + 2), v.getUint8(p + 3)), sz = v.getUint32(p + 4, true);
			if (id === "fmt ") fmt = { tag: v.getUint16(p + 8, true), nch: v.getUint16(p + 10, true), sr: v.getUint32(p + 12, true), bits: v.getUint16(p + 22, true) };
			if (id === "data" && fmt) {
				var bps = fmt.bits / 8, n = Math.floor(sz / bps / fmt.nch), i, k; ch = [];
				for (k = 0; k < fmt.nch; k++) ch.push(new Float32Array(n));
				for (i = 0; i < n; i++) for (k = 0; k < fmt.nch; k++) {
					var o = p + 8 + (i * fmt.nch + k) * bps;
					ch[k][i] = fmt.tag === 3 ? v.getFloat32(o, true) : fmt.bits === 24 ? (((v.getUint8(o + 2) << 24) | (v.getUint8(o + 1) << 16) | (v.getUint8(o) << 8)) >> 8) / 8388608 : v.getInt16(o, true) / 32768;
				}
			}
			p += 8 + sz + (sz & 1);
		}
		return fmt && ch ? { sr: fmt.sr, ch: ch } : null;
	};
	/* Float32 -> Int16 for the MP3 encoder */
	A.toInt16 = function (c, a, b) { var o = new Int16Array(b - a), i; for (i = a; i < b; i++) { var x = Math.max(-1, Math.min(1, c[i])); o[i - a] = x < 0 ? x * 32768 : x * 32767; } return o; };
	/* lamejs: MPEG-1 for 32 / 44.1 / 48 kHz allows 320 kbps */
	A.mp3Rate = function (sr) { return [48000, 44100, 32000].indexOf(sr) >= 0 ? sr : sr > 44100 ? 48000 : 44100; };
	A.fileName = function (name, ext) { var b = String(name || "audio").replace(/\.[a-z0-9]{1,5}$/i, "").replace(/[\\/:*?"<>|]+/g, "-").trim() || "audio"; return b + "." + ext; };

	/* ---------- history ---------- */
	/* a snapshot is the track list + markers; arrays are shared, so its cost = arrays not in the newer state */
	A.snapshot = function (st) { return { tracks: st.tracks.map(function (t) { var o = {}, k; for (k in t) o[k] = t[k]; o.clips = t.clips.slice(); return o; }), markers: st.markers.map(function (m) { return { t: m.t, name: m.name, id: m.id }; }) }; };
	A.bytesOf = function (snap, seen) { var b = 0; snap.tracks.forEach(function (t) { t.clips.forEach(function (c) { c.ch.forEach(function (a) { if (!seen.has(a)) { seen.add(a); b += a.byteLength; } }); }); }); return b; };
	A.History = function (budget) {
		this.stack = []; this.pos = -1; this.budget = budget || 1.5e9;
	};
	A.History.prototype.push = function (label, snap) {
		this.stack.length = this.pos + 1; this.stack.push({ label: label, snap: snap }); this.pos++;
		while (this.stack.length > 2) { var seen = new Set(), tot = 0, i; for (i = this.stack.length - 1; i >= 0; i--) tot += A.bytesOf(this.stack[i].snap, seen); if (tot <= this.budget && this.stack.length <= 100) break; this.stack.shift(); this.pos--; }
	};
	A.History.prototype.undo = function () { if (this.pos <= 0) return null; this.pos--; return this.stack[this.pos]; };
	A.History.prototype.redo = function () { if (this.pos >= this.stack.length - 1) return null; this.pos++; return this.stack[this.pos]; };
	A.History.prototype.canUndo = function () { return this.pos > 0; };
	A.History.prototype.canRedo = function () { return this.pos < this.stack.length - 1; };

	/* ---------- search over commands ---------- */
	A.norm = function (s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); };
	A.match = function (items, q) {
		q = A.norm(q).trim(); if (!q) return items.slice();
		var words = q.split(/\s+/);
		return items.map(function (it) { var h = A.norm(it.name + " " + (it.keys || "")), sc = 0; for (var i = 0; i < words.length; i++) { var p = h.indexOf(words[i]); if (p < 0) return null; sc += p === 0 || h[p - 1] === " " ? 2 : 1; } return { it: it, sc: sc }; })
			.filter(Boolean).sort(function (a, b) { return b.sc - a.sc; }).map(function (x) { return x.it; });
	};

	/* ---------- project file .mesaudio (2026-12-15): "MESAUDIO1" + uint32 LE header length + JSON header + padding to 4 + raw Float32 samples
	   (every clip channel, in order), so a project reopens fully editable. Float32 keeps the sound exactly (also above 0 dBFS). ---------- */
	var MAGIC = "MESAUDIO1";
	A.packProject = function (st) {
		var chans = [], off = 0;
		var head = { v: 1, sr: st.sr, name: st.name || "", markers: (st.markers || []).map(function (m) { return { id: m.id, t: m.t, name: m.name }; }),
			tracks: st.tracks.map(function (t) { return { id: t.id, name: t.name, nch: t.nch, gain: t.gain, pan: t.pan, mute: !!t.mute, solo: !!t.solo,
				clips: t.clips.map(function (c) { return { id: c.id, start: c.start, n: c.ch[0].length, ch: c.ch.map(function (a) { chans.push(a); var o = off; off += a.length * 4; return o; }) }; }) }; }) };
		var hj = new TextEncoder().encode(JSON.stringify(head)), pre = MAGIC.length + 4 + hj.length, pad = (4 - pre % 4) % 4, start = pre + pad;
		var out = new Uint8Array(start + off), i;
		for (i = 0; i < MAGIC.length; i++) out[i] = MAGIC.charCodeAt(i);
		new DataView(out.buffer).setUint32(MAGIC.length, hj.length, true);
		out.set(hj, MAGIC.length + 4);
		var f = new Float32Array(out.buffer, start, off / 4), at = 0;
		chans.forEach(function (a) { f.set(a, at); at += a.length; });
		return out;
	};
	A.isProject = function (u8) { if (!u8 || u8.length < MAGIC.length + 4) return false; for (var i = 0; i < MAGIC.length; i++) if (u8[i] !== MAGIC.charCodeAt(i)) return false; return true; };
	A.unpackProject = function (u8) {
		if (!A.isProject(u8)) throw new Error("This is not a MES Audio project file.");
		var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), hl = dv.getUint32(MAGIC.length, true), pre = MAGIC.length + 4 + hl, start = pre + (4 - pre % 4) % 4;
		var head = JSON.parse(new TextDecoder().decode(u8.subarray(MAGIC.length + 4, pre)));
		var data = u8.slice(start).buffer;   // a copy, aligned to 4
		return { sr: head.sr || 48000, name: head.name || "", markers: head.markers || [],
			tracks: head.tracks.map(function (t) { return A.track({ id: t.id, name: t.name, nch: t.nch, gain: t.gain, pan: t.pan, mute: t.mute, solo: t.solo,
				clips: t.clips.map(function (c) { return { id: c.id, start: c.start, ch: c.ch.map(function (o) { return new Float32Array(data, o, c.n); }) }; }) }); }) };
	};

	if (typeof module === "object" && module.exports) module.exports = A;
	else root.MESAudio = A;
})(typeof window !== "undefined" ? window : this);

/* MESConvEngine: turn any video file into an MP4 (H.264 + AAC). Shared by mes.fm/convert-video and the MES Video Editor (mes.fm/video).
 *  - "native": an AVI whose picture is already H.264 is re-packed (remuxed) without touching the picture: our own AVI reader (MESConv) walks the
 *    file once in big slices (OpenDML files over 1 GB too), H.264 is copied into MP4 (B-frames get their presentation order from the slice headers),
 *    MP3 / PCM sound is decoded and made AAC with WebCodecs, AAC is copied. mp4-muxer writes the MP4, straight to disk when given a file handle.
 *  - "ffmpeg": everything else (MKV, WMV, FLV, MPG, MOV, WebM, other AVIs) goes through ffmpeg.wasm (@ffmpeg/ffmpeg 0.12.15, self-hosted in
 *    /main_js/ffmpeg/ so its worker is same-origin; @ffmpeg/core 0.12.10 single-threaded from jsDelivr, ~31 MB, downloaded on first use).
 *    The input is mounted (WORKERFS: not copied into memory); H.264 is copied, anything else is encoded with x264; the result is held in memory.
 * Nothing is uploaded. */
(function () {
	"use strict";
	var C = window.MESConv; if (!C) return;
	var LIB = { mp4: "https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.js" };
	var FF_MOD = "/main_js/ffmpeg/0.12.15/index.js", FF_CORE = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm/";
	var scripts = {};
	function loadScript(u) { if (!scripts[u]) scripts[u] = new Promise(function (res, rej) { var s = document.createElement("script"); s.src = u; s.onload = res; s.onerror = function () { delete scripts[u]; rej(new Error("Could not load a converter library. Check your connection and try again.")); }; document.head.appendChild(s); }); return scripts[u]; }
	function signal() { var w = []; return { wait: function (ms) { return new Promise(function (r) { var t = setTimeout(done, ms || 250); function done() { clearTimeout(t); r(); } w.push(done); }); }, wake: function () { var a = w; w = []; for (var j = 0; j < a.length; j++) a[j](); } }; }

	/* ---------- a sequential reader over a File with a big window ---------- */
	function Reader(file, win) { this.f = file; this.win = win || 16777216; this.base = 0; this.buf = new Uint8Array(0); }
	Reader.prototype.read = async function (off, len) {
		if (off >= this.base && off + len <= this.base + this.buf.length) return this.buf.subarray(off - this.base, off - this.base + len);
		if (len > this.win / 2) return new Uint8Array(await this.f.slice(off, off + len).arrayBuffer());
		var end = Math.min(this.f.size, off + Math.max(this.win, len));
		this.buf = new Uint8Array(await this.f.slice(off, end).arrayBuffer()); this.base = off;
		return this.buf.subarray(0, Math.min(len, this.buf.length));
	};

	/* ---------- probe ---------- */
	// -> { container, route: {engine, why}, avi?, hdr?, h264?, size, name }
	async function probe(file) {
		var ext = C.extOf(file.name), head = new Uint8Array(await file.slice(0, 1048576).arrayBuffer()), r = { name: file.name, size: file.size, container: ext };
		if (head.length >= 12 && C.fourcc(head, 0) === "RIFF" && C.fourcc(head, 8) === "AVI ") {
			r.container = "avi";
			var hdr = C.parseAviHeader(head);
			if (!hdr.ok && hdr.needBytes) hdr = C.parseAviHeader(new Uint8Array(await file.slice(0, hdr.needBytes).arrayBuffer()));
			if (hdr.ok) {
				r.hdr = hdr; r.avi = C.describeAvi(hdr);
				if (r.avi.h264 && !r.avi.reasons.length) {
					try { var sc = await scanH264(file, hdr, r.avi, 400); Object.assign(r, sc); } catch (e) { r.avi.reasons.push("the H.264 picture could not be read (" + (e.message || e) + ")"); }
					if (r.avi.audioKind === "mp3" || r.avi.audioKind === "pcm" || r.avi.audioKind === "pcmf") {
						var ok = await audioPathOk(r.avi.audio);
						if (!ok) r.avi.reasons.push("this browser cannot convert the sound");
					}
					if (r.hasB && r.pocType !== 0) r.avi.reasons.push("B-frames of a kind this page cannot reorder");
				}
			}
		}
		r.route = C.route(r);
		return r;
	}
	async function audioPathOk(a) {
		if (!window.AudioEncoder) return false;
		var ch = Math.min(2, a.channels || 2), sr = a.sampleRate || 48000;
		try { var e = await AudioEncoder.isConfigSupported({ codec: "mp4a.40.2", sampleRate: sr, numberOfChannels: ch, bitrate: 192000 }); if (!e || !e.supported) return false; } catch (x) { return false; }
		if (a.kind === "mp3") { try { var d = await AudioDecoder.isConfigSupported({ codec: "mp3", sampleRate: sr, numberOfChannels: ch }); return !!(d && d.supported); } catch (x) { return false; } }
		return true;
	}
	// walk every chunk of the movi lists (and the AVIX parts of an OpenDML file); cb(id, stream, offset, size) -> false to stop
	async function walk(file, hdr, cb, onBytes) {
		var rd = new Reader(file), pos = 12, n = file.size, guard = 0;
		while (pos + 8 <= n) {
			var h = await rd.read(pos, 12), id = C.fourcc(h, 0), size = C.u32le(h, 4);
			if (!/^[\x20-\x7e]{4}$/.test(id)) { pos++; if (++guard > 65536) break; continue; }   // damaged: look for the next chunk
			guard = 0;
			if (id === "RIFF") { pos += 12; continue; }
			if (id === "LIST") { var lt = C.fourcc(h, 8); if (lt === "movi" || lt === "rec ") { pos += 12; continue; } pos += 8 + size + (size & 1); continue; }
			var st = C.streamOf(id);
			if (st >= 0) {
				if (pos + 8 + size > n) break;   // a cut-off file: stop at the last whole chunk
				var go = await cb(id, st, pos + 8, size, rd);
				if (go === false) return;
			}
			pos += 8 + size + (size & 1);
			if (onBytes) onBytes(pos);
		}
	}
	function nalsOf(data, lenSize) { return C.isAnnexB(data) ? C.splitAnnexB(data) : C.splitAvcc(data, lenSize || 4); }
	// read the first frames: parameter sets, B-frames, how far frames are reordered
	async function scanH264(file, hdr, avi, max) {
		var r = { sps: null, spsList: [], ppsList: [], lenSize: 4, hasB: false, pocType: -1, delay: 0, firstKey: -1 }, ex = avi.extra, info = null;
		if (ex && ex.length) {
			var ac = C.parseAvcC(ex);
			if (ac) { r.spsList = ac.sps; r.ppsList = ac.pps; r.lenSize = ac.lenSize; }
			else if (C.isAnnexB(ex)) C.splitAnnexB(ex).forEach(function (n) { var t = n[0] & 31; if (t === 7) r.spsList.push(n.slice()); if (t === 8) r.ppsList.push(n.slice()); });
		}
		var count = 0, pocState = {}, pairs = [], dIdx = 0, ro = new C.Reorder(function (d, p) { pairs.push([d, p]); }, 16);
		await walk(file, hdr, async function (id, st, off, size, rd) {
			if (st !== avi.videoStream || !size) return true;
			var data = await rd.read(off, size), nals = nalsOf(data, r.lenSize), au = C.inspectAU(nals);
			if (au.sps.length && !r.spsList.length) r.spsList = au.sps.map(function (x) { return x.slice(); });
			if (au.pps.length && !r.ppsList.length) r.ppsList = au.pps.map(function (x) { return x.slice(); });
			if (!info && r.spsList.length) { info = C.parseSps(r.spsList[0]); r.sps = info; r.pocType = info.pocType; }
			if (au.vcl && info) {
				var sl = C.parseSlice(au.vcl, info);
				if (r.firstKey < 0 && (au.idr || sl.type === 2)) r.firstKey = count;
				if (sl.type === 1) r.hasB = true;
				if (info.pocType === 0 && r.firstKey >= 0) ro.push(dIdx++, C.pocType0(pocState, sl, info), au.idr);
			}
			return ++count < max;
		});
		ro.flush();
		if (!r.spsList.length || !r.ppsList.length) throw new Error("no SPS / PPS");
		r.delay = r.hasB ? C.reorderDelay(pairs) : 0;
		r.codedWidth = info.width; r.codedHeight = info.height; r.codec = C.codecString(r.spsList[0]); r.bitDepth = info.bitDepth || 8;
		return r;
	}

	/* ---------- native AVI (H.264) -> MP4 remux ---------- */
	async function remuxAvi(file, p, opts) {
		await loadScript(LIB.mp4);
		var avi = p.avi, dur = avi.frameDur, us = function (s) { return Math.round(s * 1e6); }, failed = null, notes = [];
		var writable = null, target;
		if (opts.handle) { writable = await opts.handle.createWritable(); target = new Mp4Muxer.FileSystemWritableFileStreamTarget(writable); } else target = new Mp4Muxer.ArrayBufferTarget();
		var a = avi.audio, kind = avi.audioKind, hasAudio = kind === "mp3" || kind === "pcm" || kind === "pcmf" || kind === "aac";
		var ach = a ? Math.min(2, a.channels || 2) : 2, asr = a ? a.sampleRate : 48000;
		var w = p.codedWidth || avi.width, h = p.codedHeight || avi.height, fpsInt = Math.abs(avi.fps - Math.round(avi.fps)) < 1e-6 ? Math.round(avi.fps) : 0;
		var vOpts = { codec: "avc", width: w, height: h }; if (fpsInt && !p.hasB) vOpts.frameRate = fpsInt;
		var mOpts = { target: target, video: vOpts, fastStart: opts.handle ? false : "in-memory", firstTimestampBehavior: "offset" };
		var aacAsc = null;
		if (hasAudio) mOpts.audio = { codec: "aac", numberOfChannels: ach, sampleRate: asr };
		var muxer = new Mp4Muxer.Muxer(mOpts), sig = signal();
		function fail(e) { if (!failed) failed = e instanceof Error ? e : new Error(String(e && e.message || e)); sig.wake(); }
		// sound
		var adec = null, aenc = null, aIdx = 0, aSamples = 0, mp3 = null, aStart = a ? a.start * a.scale / a.rate : 0;
		if (hasAudio && kind !== "aac") {
			aenc = new AudioEncoder({ output: function (c, m) { try { muxer.addAudioChunk(c, m); } catch (e) { fail(e); } }, error: fail });
			aenc.configure({ codec: "mp4a.40.2", sampleRate: asr, numberOfChannels: ach, bitrate: ach > 1 ? 192000 : 128000 });
			aenc.addEventListener("dequeue", sig.wake);
			if (kind === "mp3") {
				mp3 = new C.Mp3Splitter();
				adec = new AudioDecoder({ output: function (ad) { try { if (!failed) aenc.encode(downmix(ad, ach)); } catch (e) { fail(e); } ad.close(); }, error: fail });
				adec.configure({ codec: "mp3", sampleRate: asr, numberOfChannels: a.channels || 2 });
				adec.addEventListener("dequeue", sig.wake);
			}
		} else if (kind === "aac" && a.extra && a.extra.length >= 2) aacAsc = a.extra;
		function downmix(ad, ch) {
			if (ad.numberOfChannels <= ch && ad.format === "f32-planar") return ad;
			var n = ad.numberOfFrames, out = new Float32Array(n * ch), tmp = new Float32Array(n);
			for (var c = 0; c < ch; c++) { ad.copyTo(tmp, { planeIndex: Math.min(c, ad.numberOfChannels - 1), format: "f32-planar" }); out.set(tmp, c * n); }
			return new AudioData({ format: "f32-planar", sampleRate: ad.sampleRate, numberOfFrames: n, numberOfChannels: ch, timestamp: ad.timestamp, data: out });
		}
		async function waitQueues() {
			while (!failed && ((aenc && aenc.encodeQueueSize > 24) || (adec && adec.decodeQueueSize > 24))) await sig.wait(500);
		}
		async function onAudio(data) {
			if (kind === "aac") {
				var d = data;
				if (d.length > 7 && d[0] === 0xff && (d[1] & 0xf0) === 0xf0) {   // ADTS: take the config from the header, strip it
					if (!aacAsc) { var prof = ((d[2] >> 6) & 3) + 1, sri = (d[2] >> 2) & 15, chc = ((d[2] & 1) << 2) | (d[3] >> 6); aacAsc = new Uint8Array([(prof << 3) | (sri >> 1), ((sri & 1) << 7) | (chc << 3)]); }
					d = d.subarray((d[1] & 1) ? 7 : 9);
				}
				if (!aacAsc) { aacAsc = new Uint8Array([0x12, 0x10]); notes.push("(the AAC sound had no setup data; assumed 44.1 kHz stereo)"); }
				var ts = aStart + aIdx * 1024 / asr, meta = aIdx === 0 ? { decoderConfig: { codec: "mp4a.40.2", sampleRate: asr, numberOfChannels: ach, description: aacAsc } } : undefined;
				muxer.addAudioChunkRaw(d.slice(), "key", us(ts), us(1024 / asr), meta); aIdx++;
				return;
			}
			if (kind === "mp3") {
				var frames = mp3.push(data);
				for (var j = 0; j < frames.length; j++) {
					var fr = frames[j];
					adec.decode(new EncodedAudioChunk({ type: "key", timestamp: us(aStart + aSamples / fr.h.sampleRate), duration: us(fr.h.samples / fr.h.sampleRate), data: fr.data }));
					aSamples += fr.h.samples;
				}
				await waitQueues(); return;
			}
			var bits = a.bits || 16, planar = C.pcmToPlanar(data, a.channels || 2, bits, kind === "pcmf");
			if (!planar[0].length) return;
			var n = planar[0].length, buf = new Float32Array(n * ach);
			for (var c = 0; c < ach; c++) buf.set(planar[Math.min(c, planar.length - 1)], c * n);
			aenc.encode(new AudioData({ format: "f32-planar", sampleRate: asr, numberOfFrames: n, numberOfChannels: ach, timestamp: us(aStart + aSamples / asr), data: buf }));
			aSamples += n; await waitQueues();
		}
		// picture
		var spsKey = p.spsList.map(function (x) { return x.join(","); }).join("|"), avcc = C.avcC(p.spsList, p.ppsList), first = true, slot = -1, dIdx = 0, seen = false, skipped = 0;
		var pend = [], ro = null, vStart = 0, D = p.delay || 0, info = p.sps, pocState = {};
		var vs = p.hdr.streams[avi.videoStream]; if (vs) vStart = vs.start * vs.scale / vs.rate;
		if (p.hasB) ro = new C.Reorder(function (d, disp) {
			var f = pend.shift();   // frames come out in decode order: the oldest pending one is d
			var pts = (disp + D) * dur, dts = d * dur; if (pts < dts) pts = dts;
			addVideo(f.data, f.key, pts, dts);
		}, 16);
		function addVideo(data, key, pts, dts) {
			var meta = first ? { decoderConfig: { codec: p.codec, codedWidth: w, codedHeight: h, description: avcc } } : undefined; first = false;
			try { muxer.addVideoChunkRaw(data, key ? "key" : "delta", us(vStart + pts), us(dur), meta, ro ? us(pts - dts) : undefined); } catch (e) { fail(e); }
		}
		function onVideo(data) {
			slot++;
			if (!data.length) return;   // a dropped / repeated frame: the previous one stays on screen longer
			var nals = nalsOf(data, p.lenSize), au = C.inspectAU(nals), sl = au.vcl && info ? C.parseSlice(au.vcl, info) : null;
			var key = au.idr || (!seen && sl && sl.type === 2) || (au.recovery && sl && sl.type === 2);
			if (!seen) { if (!key) { skipped++; return; } seen = true; }
			// parameter sets live in the MP4 header (avcC); keep them in the frame only when they change mid-stream
			var newPs = au.sps.length > 0 && au.sps.map(function (x) { return x.join(","); }).join("|") !== spsKey;
			var keep = nals.filter(function (n) { var t = n[0] & 31; if (t === 9 || t === 12) return false; if (t === 7 || t === 8) return newPs; return true; });
			var out = C.toAvcc(keep);
			if (ro) { pend.push({ data: out, key: key }); ro.push(dIdx++, C.pocType0(pocState, sl, info), au.idr); }
			else addVideo(out, key, (slot - firstSlot()) * dur, 0);
		}
		var fs = -1; function firstSlot() { if (fs < 0) fs = slot; return fs; }
		var lastPct = -1;
		await walk(file, p.hdr, async function (id, st, off, size, rd) {
			if (failed || (opts.cancelled && opts.cancelled())) return false;
			if (st === avi.videoStream) onVideo(size ? (await rd.read(off, size)).slice() : new Uint8Array(0));
			else if (hasAudio && st === avi.audioStream && size) await onAudio((await rd.read(off, size)).slice());
			return true;
		}, function (pos) { var pc = Math.floor(pos / file.size * 1000); if (pc !== lastPct) { lastPct = pc; opts.onProgress && opts.onProgress(pos / file.size); } });
		if (ro) ro.flush();
		if (opts.cancelled && opts.cancelled()) { try { if (writable) await writable.abort(); } catch (e) { /* ignore */ } throw new Error("Cancelled."); }
		if (adec) { if (mp3) { /* the last frame left in the splitter */ var tail = mp3.push(new Uint8Array(0)); tail.forEach(function (fr) { adec.decode(new EncodedAudioChunk({ type: "key", timestamp: us(aStart + aSamples / fr.h.sampleRate), data: fr.data })); aSamples += fr.h.samples; }); } await adec.flush(); }
		if (aenc) await aenc.flush();
		if (failed) { try { if (writable) await writable.abort(); } catch (e) { /* ignore */ } throw failed; }
		if (first) throw new Error("No picture frames were found in this AVI.");
		muxer.finalize();
		if (skipped) notes.push("(" + skipped + " frame" + (skipped > 1 ? "s" : "") + " before the first key frame could not be shown and were left out)");
		if (p.hasB) notes.push("(B-frames reordered)");
		if (writable) { await writable.close(); var fh = await opts.handle.getFile(); return { size: fh.size, handle: opts.handle, note: notes.join(" "), engine: "native" }; }
		var blob = new Blob([target.buffer], { type: "video/mp4" });
		return { blob: blob, size: blob.size, note: notes.join(" "), engine: "native" };
	}

	/* ---------- ffmpeg.wasm ---------- */
	var ff = null, ffLoading = null, ffLog = [], ffJob = 0;
	function ffmpeg(onStatus) {
		if (ff) return Promise.resolve(ff);
		if (!ffLoading) ffLoading = (async function () {
			var mod = await import(FF_MOD), inst = new mod.FFmpeg();
			inst.on("log", function (e) { ffLog.push(e.message); if (ffLog.length > 4000) ffLog.splice(0, 2000); if (ffmpeg.onLog) ffmpeg.onLog(e.message); });
			// the 31 MB core, with a progress bar (the browser keeps it in its cache for next time)
			var res = await fetch(FF_CORE + "ffmpeg-core.wasm"); if (!res.ok) throw new Error("Could not download the converter (" + res.status + ").");
			var total = +res.headers.get("content-length") || 32232419, got = 0, parts = [], rdr = res.body.getReader();
			while (true) { var x = await rdr.read(); if (x.done) break; parts.push(x.value); got += x.value.length; if (onStatus) onStatus("Downloading the converter, once: " + Math.min(99, Math.round(got / total * 100)) + "% of about 31 MB", got / total); }
			var wasmURL = URL.createObjectURL(new Blob(parts, { type: "application/wasm" }));
			if (onStatus) onStatus("Starting the converter...", 1);
			await inst.load({ coreURL: FF_CORE + "ffmpeg-core.js", wasmURL: wasmURL });
			ff = inst; return inst;
		})().catch(function (e) { ffLoading = null; throw e; });
		return ffLoading;
	}
	async function ffProbe(file, dir) {
		ffLog = []; await ff.exec(["-hide_banner", "-i", dir + "/" + file.name]);
		return C.parseFfmpegLog(ffLog.join("\n"));
	}
	async function convertFfmpeg(file, p, opts) {
		var inst = await ffmpeg(opts.onStatus), dir = "/in" + (++ffJob), out = "/out" + ffJob + ".mp4", cancelled = false, tick = null;
		await inst.createDir(dir); await inst.mount("WORKERFS", { files: [file] }, dir);
		try {
			var probe = await ffProbe(file, dir), plan = C.ffmpegPlan(probe, dir + "/" + file.name, out, { quality: opts.quality, reencode: opts.reencode });
			if (!plan.ok) throw new Error(plan.error);
			if (opts.onPlan) opts.onPlan(plan);
			ffmpeg.onLog = function (line) { var t = C.ffmpegTime(line); if (t != null && plan.duration && opts.onProgress) opts.onProgress(Math.min(0.99, t / plan.duration)); };
			if (opts.cancelled) tick = setInterval(function () { if (opts.cancelled() && !cancelled) { cancelled = true; try { inst.terminate(); } catch (e) { /* ignore */ } ff = null; ffLoading = null; } }, 300);
			ffLog = [];
			var code = await inst.exec(plan.args);
			if (cancelled) throw new Error("Cancelled.");
			if (code !== 0) { var errLine = ffLog.filter(function (l) { return /error|invalid|not supported|could not/i.test(l); }).slice(-2).join(" "); throw new Error("ffmpeg could not convert this file" + (errLine ? ": " + errLine : ".")); }
			var data = await inst.readFile(out); try { await inst.deleteFile(out); } catch (e) { /* ignore */ }
			var note = plan.copyVideo ? "(picture copied as it is" + (plan.hasAudio ? plan.copyAudio ? ", sound copied)" : ", sound made AAC)" : ")") : "(picture re-encoded with x264" + (plan.video ? " from " + plan.video.codec : "") + ")";
			if (C.isTrec(file.name)) note += " " + C.TREC_NOTE;
			var res = { size: data.length, note: note, engine: "ffmpeg", plan: plan };
			if (opts.handle) { var wr = await opts.handle.createWritable(); await wr.write(data); await wr.close(); res.handle = opts.handle; }
			else res.blob = new Blob([data], { type: "video/mp4" });
			return res;
		} catch (e) {
			if (cancelled) throw new Error("Cancelled.");
			if (/memory|OOM|Aborted/i.test(String(e && e.message))) { ff = null; ffLoading = null; throw new Error("The converter ran out of memory. ffmpeg in a web page can only hold about 1.5 GB: try a smaller file."); }
			throw e;
		} finally {
			clearInterval(tick); ffmpeg.onLog = null;
			if (ff) { try { await inst.unmount(dir); await inst.deleteDir(dir); } catch (e) { /* ignore */ } }
		}
	}

	/* ---------- sound only (for the Audio Editor and the Video Editor) ---------- */
	// -> { channels: Float32Array[], sampleRate } (PCM, ffmpeg) or { encoded: ArrayBuffer, kind } (MP3 / ADTS AAC bytes for decodeAudioData).
	// opts: { onStatus(text, f), onProgress(f) }. AVI with MP3 / PCM / AAC sound: our own reader, no download. Anything else: ffmpeg.wasm.
	async function extractAudio(file, opts) {
		opts = opts || {};
		var p = null;
		try { p = await probe(file); } catch (e) { p = null; }
		var avi = p && p.avi, kind = avi && avi.audioKind;
		if (p && p.container === "avi" && p.hdr) {
			if (kind === "none") throw new Error("this video has no sound track");
			if (["mp3", "pcm", "pcmf", "aac"].indexOf(kind) >= 0) {
				try { return await aviAudio(file, p, opts); }
				catch (e) { if (window.console) console.warn("[audio] AVI reader failed, trying ffmpeg", e); }
			}
		}
		return ffAudio(file, opts);
	}
	async function aviAudio(file, p, opts) {
		var avi = p.avi, a = avi.audio, kind = avi.audioKind, parts = [], total = 0, lastPct = -1;
		await walk(file, p.hdr, async function (id, st, off, size, rd) {
			if (st !== avi.audioStream || !size) return;
			var d = (await rd.read(off, size)).slice();
			if (kind === "aac" && !C.isAdts(d)) d = C.adtsFrame(d, a.extra && a.extra.length >= 2 ? a.extra : null);
			parts.push(d); total += d.length;
		}, function (pos) { var pc = Math.floor(pos / file.size * 100); if (pc !== lastPct) { lastPct = pc; if (opts.onProgress) opts.onProgress(pos / file.size); } });
		if (!total) throw new Error("this video has no sound track");
		var all = new Uint8Array(total), o = 0; parts.forEach(function (x) { all.set(x, o); o += x.length; });
		if (kind === "pcm" || kind === "pcmf") return { channels: C.pcmToPlanar(all, a.channels || 2, a.bits || 16, kind === "pcmf"), sampleRate: a.sampleRate, engine: "avi" };
		return { encoded: all.buffer, kind: kind, engine: "avi" };
	}
	async function ffAudio(file, opts) {
		var inst = await ffmpeg(opts.onStatus), dir = "/in" + (++ffJob), out = "/aud" + ffJob + ".raw";
		await inst.createDir(dir); await inst.mount("WORKERFS", { files: [file] }, dir);
		try {
			var info = await ffProbe(file, dir), dur = info.duration;
			if (!info.streams.some(function (s) { return s.type === "audio"; })) throw new Error("this file has no sound track");
			if (opts.onStatus) opts.onStatus("Reading the sound with ffmpeg", 0);
			ffmpeg.onLog = function (line) { var t = C.ffmpegTime(line); if (t != null && dur && opts.onProgress) opts.onProgress(Math.min(0.99, t / dur)); };
			ffLog = [];
			var code = await inst.exec(["-hide_banner", "-i", dir + "/" + file.name, "-vn", "-sn", "-dn", "-ac", "2", "-ar", "48000", "-f", "s16le", "-c:a", "pcm_s16le", out]);
			if (code !== 0) { var errLine = ffLog.filter(function (l) { return /error|invalid|not supported|could not/i.test(l); }).slice(-2).join(" "); throw new Error("ffmpeg could not read the sound" + (errLine ? ": " + errLine : ".")); }
			var data = await inst.readFile(out); try { await inst.deleteFile(out); } catch (e) { /* ignore */ }
			return { channels: C.s16Planar(data, 2), sampleRate: 48000, engine: "ffmpeg" };
		} catch (e) {
			if (/memory|OOM|Aborted/i.test(String(e && e.message))) { ff = null; ffLoading = null; throw new Error("the converter ran out of memory (ffmpeg in a web page holds about 1.5 GB)"); }
			throw e;
		} finally {
			ffmpeg.onLog = null;
			if (ff) { try { await inst.unmount(dir); await inst.deleteDir(dir); } catch (e) { /* ignore */ } }
		}
	}

	/* ---------- public ---------- */
	// opts: { handle (FileSystemFileHandle to write to), quality, reencode, onProgress(0..1), onStatus(text, pct), onPlan(plan), cancelled() }
	async function convert(file, opts) {
		opts = opts || {};
		var p = opts.probe || await probe(file);
		if (p.route.engine === "native" && !opts.reencode) {
			try { return await remuxAvi(file, p, opts); }
			catch (e) { if (/Cancelled/.test(e.message)) throw e; if (window.console) console.warn("[converter] native remux failed, trying ffmpeg", e); }
		}
		if (file.size > C.FFMPEG_SAFE_BYTES && opts.onStatus) opts.onStatus("This is a big file for ffmpeg in a web page (about 1.5 GB at most); it may run out of memory.", 0);
		return convertFfmpeg(file, p, opts);
	}
	window.MESConvEngine = { probe: probe, convert: convert, extractAudio: extractAudio, ffmpeg: ffmpeg, loadScript: loadScript, Reader: Reader };
})();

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

/* MES Audio Editor (mes.fm/audio): multi-track timeline, editing, effects, AI noise removal (window.MESDenoise, /main_js/denoise.js), A/B preview,
 * recording, export (WAV, MP3 via lamejs, M4A via WebCodecs + mp4-muxer), IndexedDB autosave. Pure model + DSP = lib.js (MESAudio). Nothing is uploaded. */
(function () {
	"use strict";
	var A = window.MESAudio, DN = window.MESDenoise, D = DN && DN.dsp, root = document.getElementById("au");
	if (!root || !A) return;
	var TOUCH = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);   /* phones / tablets: no keyboard hints */
	/* translations: language pages set window.AU_I18N = {code, name, locale, dir, s: {"English": "translation"}} before this script; English = the key itself */
	var L = window.AU_I18N || null;
	function T(s, v) { var t = L && L.s && L.s[s]; if (typeof t !== "string" || !t) t = s; return v ? t.replace(/\{(\w+)\}/g, function (m, k) { return v[k] != null ? v[k] : m; }) : t; }
	function shortName(fx) { var n = fx.name.replace(/ \(.*\)$/, ""); return L ? n : n.toLowerCase(); }
	/* the noise report of lib.js (A.noiseReport) in the page's language */
	function repText(r) { if (!r) return ""; if (!isFinite(r.b)) return T("This part is silent: there is no noise to remove."); var v = { before: r.b.toFixed(0), after: r.a.toFixed(0), d: r.db.toFixed(0) }; return r.db < 3 ? T("Background noise {before} dB → {after} dB: almost no steady noise was found to remove.", v) : T("Background noise {before} dB → {after} dB ({d} dB quieter).", v); }
	var LAME = "https://cdnjs.cloudflare.com/ajax/libs/lamejs/1.2.1/lame.min.js", MUXER = "https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.min.js";
	function $(id) { return document.getElementById(id); }
	function el(tag, attrs, html) { var e = document.createElement(tag); if (attrs) for (var k in attrs) { if (k === "class") e.className = attrs[k]; else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]); } if (html != null) e.innerHTML = html; return e; }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function store(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem("mes-audio:" + k)); localStorage.setItem("mes-audio:" + k, JSON.stringify(v)); } catch (e) { return null; } }
	function loadScript(u) { return new Promise(function (res, rej) { var s = document.createElement("script"); s.src = u; s.onload = res; s.onerror = function () { rej(new Error(T("Could not load {host}", { host: u.split("/")[2] }))); }; document.head.appendChild(s); }); }
	var isMac = /Mac|iPhone|iPad/.test(navigator.platform), MOD = isMac ? "⌘" : "Ctrl+";

	/* ---------------- state ---------------- */
	var S = { sr: 48000, tracks: [], markers: [], sel: null, selT: [], cursor: 0, start: 0, spp: 400, spec: false, name: "", laneH: 112 };
	var H = new A.History(1.5e9), clipboard = null, dirty = false;
	function snap() { return A.snapshot(S); }
	function commit(label) { if (cmp) endCompare(true); H.push(label, snap()); dirty = true; afterChange(); schedSave(); projChanged(); }
	function restore(e) { S.tracks = e.snap.tracks.map(function (t) { var o = {}, k; for (k in t) o[k] = t[k]; o.clips = t.clips.slice(); return o; }); S.markers = e.snap.markers.map(function (m) { return { id: m.id, t: m.t, name: m.name }; }); S.selT = S.selT.filter(function (id) { return trackById(id); }); afterChange(); schedSave(); projChanged(); }
	function undo() { stopAll(); endCompare(true); var e = H.undo(); if (e) { restore(e); toast(T("Undid {what}", { what: H.stack[H.pos + 1].label })); var r = $("au-result"); if (r && !r.hidden) { r.innerHTML = '<span class="au-ok">' + T("↶ Undone: the track is back to how it was.") + '</span>'; } } else toast(T("Nothing to undo")); }
	function redo() { stopAll(); endCompare(true); var e = H.redo(); if (e) { restore(e); toast(T("Redid {what}", { what: e.label })); } else toast(T("Nothing to redo")); }
	function trackById(id) { for (var i = 0; i < S.tracks.length; i++) if (S.tracks[i].id === id) return S.tracks[i]; return null; }
	function setTrack(t) { S.tracks = S.tracks.map(function (x) { return x.id === t.id ? t : x; }); }
	function projEnd() { return A.projectEnd(S.tracks); }
	function sec(n) { return n / S.sr; }
	function fmt(n, d) { return A.fmtTime(n / S.sr, d); }

	/* ---------------- compare after an effect: the track keeps the cleaned audio; playback / drawing can show the original ---------------- */
	var cmp = null;   // { label, before: tracks before, after: tracks after, ids, a, b, report, show: "after" | "before" | "noise", noise: tracks (made on first use) }
	/* "Noise only" (like the Video Editor's "Taken out"): original minus cleaned = what the effect removed. Hiss / hum there is good; words mean it is too strong.
	   Match levels plays it as loud as the original on average, so even quiet noise is easy to hear. */
	var cmpMatch = store("cmpMatch") !== false;
	function setMatch(on) { cmpMatch = !!on; store("cmpMatch", cmpMatch); if (cmp && cmp.show === "noise") { if (playing) playFrom(playPos(), playEnd); draw(); } if (preview && preview.gn) preview.gn.gain.setTargetAtTime(preview.which === "N" ? nGain() : 0, ctx.currentTime, 0.012); document.querySelectorAll("#au [data-act=match], #au-pmatch").forEach(function (b) { b.checked = cmpMatch; }); }
	function isClean(label) { return /noise|enhance|hum/i.test(label || ""); }
	function rmsOf(ch) { var e = 0, n = 0; ch.forEach(function (c) { for (var i = 0; i < c.length; i++) e += c[i] * c[i]; n += c.length; }); return n ? Math.sqrt(e / n) : 0; }
	function diffOf(orig, proc) { return orig.map(function (o, k) { var p = proc[k] || proc[0], d = new Float32Array(o.length); for (var i = 0; i < o.length; i++) d[i] = o[i] - p[i]; return d; }); }
	function matchDb(ref, x) { var a = rmsOf(ref), b = rmsOf(x); return a > 0 && b > 0 ? Math.max(-6, Math.min(40, A.gainToDb(a / b))) : 0; }
	function noiseTracks() {
		if (cmp.noise) return cmp.noise;
		var out = [];
		cmp.ids.forEach(function (id) {
			var bt = versionOf(cmp.before, id), at = versionOf(cmp.after, id); if (!bt || !at) return;
			var ob = A.renderTrack(bt, cmp.a, cmp.b), d = diffOf(ob, A.renderTrack(at, cmp.a, cmp.b)), t = A.withClips(bt, [A.clip(cmp.a, d)]);
			t.matchDb = matchDb(ob, d); out.push(t);
		});
		return (cmp.noise = out);
	}
	function vt() {
		if (!cmp || cmp.show === "after") return S.tracks; if (cmp.show === "before") return cmp.before;
		return noiseTracks().map(function (t) { var n = A.withClips(t, t.clips); n.gain = (t.gain || 0) + (cmpMatch ? t.matchDb : 0); n.mute = false; n.solo = false; return n; });
	}
	function versionOf(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
	function startCompare(c) { cmp = c; cmp.show = "after"; renderCmpBar(); draw(); }
	function endCompare(silent) { if (!cmp) return; var was = cmp.show; cmp = null; $("au-cmpbar").hidden = true; if (was !== "after" && playing) playFrom(playPos(), playEnd); if (!silent) toast(T("Keeping the result")); draw(); }
	function setCompare(w) {
		if (!cmp || cmp.show === w) return; if (w === "noise" && !isClean(cmp.fid)) return; var p = playing ? playPos() : null, end = playEnd; cmp.show = w;
		if (p != null) playFrom(p, end); renderCmpBar(); draw();
	}
	function renderCmpBar() {
		var bar = $("au-cmpbar"); if (!cmp) { bar.hidden = true; return; } bar.hidden = false;
		var nice = cmp.label.replace(/ \(.*\)$/, "");
		var cl = isClean(cmp.fid);
		bar.innerHTML = '<span class="au-cmp-t">' + T("Compare <b>{what}</b>:", { what: esc(nice) }) + '</span><div class="au-ab au-ab--bar" role="group" aria-label="' + esc(T("Hear the track before or after {what}", { what: nice })) + '"><button type="button" data-w="before" aria-pressed="' + (cmp.show === "before") + '">' + T("Original") + '</button><button type="button" data-w="after" aria-pressed="' + (cmp.show === "after") + '">' + (cl ? T("Cleaned") : T("After")) + '</button>' +
			(cl ? '<button type="button" data-w="noise" aria-pressed="' + (cmp.show === "noise") + '" title="' + esc(T("Only what was removed (key N)")) + '">' + T("Noise only") + '</button>' : "") + '</div>' +
			(cl ? '<label class="au-cmp-ck" title="' + esc(T("Play Noise only as loud as the original on average, so quiet noise is easy to hear")) + '"><input type="checkbox" data-act="match"' + (cmpMatch ? " checked" : "") + '> ' + T("Match levels") + '</label>' : "") +
			'<span class="au-cmp-n">' + (cmp.report ? esc(repText(cmp.report)) + " " : "") + '<span class="au-kbh">' + (cl ? T("Press Space to play, <kbd>B</kbd> to switch, <kbd>N</kbd> for noise only.") : T("Press Space to play, <kbd>B</kbd> to switch.")) + '</span>' + '</span><span class="au-cmp-r"><button type="button" class="au-btn au-btn--sm" data-act="undo" title="' + esc(T("Undo")) + ' (' + MOD + 'Z)">' + T("↶ Undo") + '</button><button type="button" class="au-btn au-btn--sm" data-act="keep">' + T("✓ Keep it") + '</button></span>';
		bar.querySelectorAll("[data-w]").forEach(function (b) { b.onclick = function () { setCompare(b.getAttribute("data-w")); }; });
		bar.querySelector("[data-act=undo]").onclick = undo; bar.querySelector("[data-act=keep]").onclick = function () { endCompare(); };
		var mk = bar.querySelector("[data-act=match]"); if (mk) mk.onchange = function () { setMatch(mk.checked); };
	}
	/* before (grey, behind) and after (bright, in front) waveforms, min / max per pixel of the mono mix */
	function drawCompare(c, before, after, num, noise) {
		if (!c) return; var wrap = c.parentNode; wrap.hidden = false;
		var w = Math.max(200, Math.round(c.clientWidth || 300)), h = 150, r = window.devicePixelRatio || 1; c.width = w * r; c.height = h * r;
		var g = c.getContext("2d"); g.setTransform(r, 0, 0, r, 0, 0); g.fillStyle = "#0b0d11"; g.fillRect(0, 0, w, h); g.fillStyle = "rgba(255,255,255,0.08)"; g.fillRect(0, h / 2, w, 1);
		function mono(ch) { if (ch.length === 1) return ch[0]; var m = new Float32Array(ch[0].length); for (var i = 0; i < m.length; i++) m[i] = 0.5 * (ch[0][i] + ch[1][i]); return m; }
		/* decibel scale (0 to -54 dB below the loudest peak) so quiet background noise is visible, like the spectral editors do */
		var pk = Math.max(1e-4, A.peak(before), A.peak(after)), half = h / 2 - 3, RANGE = 54;
		function yOf(v) { var a = Math.abs(v) / pk; if (a <= 0) return 0; var d = 20 * Math.log10(a); return Math.max(0, (d + RANGE) / RANGE) * half; }
		var layers = [[mono(before), "#6b7280"]]; if (noise) layers.push([mono(noise), "#f87171"]); layers.push([mono(after), "#5eead4"]);   // noise behind the cleaned wave: it shows in the pauses
		layers.forEach(function (L) {
			var d = L[0], n = d.length, step = n / w; g.fillStyle = L[1];
			for (var x = 0; x < w; x++) { var i0 = Math.floor(x * step), i1 = Math.max(i0 + 1, Math.floor((x + 1) * step)), m = 0; for (var i = i0; i < i1 && i < n; i++) { var v = Math.abs(d[i]); if (v > m) m = v; } var yy = yOf(m); g.fillRect(x, h / 2 - yy, 1, Math.max(1, 2 * yy)); }
		});
		g.fillStyle = "rgba(231,233,238,0.55)"; g.font = "10px system-ui,sans-serif"; g.fillText(T("dB scale: quiet noise shows"), 6, 12);
		var nb = $("au-cmpnum"); if (nb && num !== undefined) nb.textContent = num || "";
	}
	function showResult(fx, rep) {
		var r = $("au-result"); if (!r || !curFx || curFx.id !== fx.id) return; r.hidden = false;
		var low = rep && rep.db < 3 && fx.id === "noise";
		r.innerHTML = '<div class="au-ok">' + T("✓ Applied {what}.", { what: esc(shortName(fx)) }) + "</div>" + (rep ? '<div class="au-note"><b>' + esc(repText(rep)) + "</b></div>" : "") +
			(low ? '<div class="au-note au-warnnote">' + T("If you still hear noise, it is probably not steady background noise (another voice, music, echo of the room). Try the Spectral gate with a noise sample, or Hum removal for a buzz.") + '</div>' : "") +
			'<div class="au-row"><button type="button" class="au-btn au-btn--sm" data-act="undo">' + T("↶ Undo") + ' (' + MOD + 'Z)</button><span class="au-note">' + T("Use <b>Compare</b> above the tracks to hear Original and Cleaned, then export.") + '</span></div>' +
			'<div class="au-note">' + T("Using it in a video editor (Camtasia, Premiere, CapCut…)? Mute or delete the video's own sound there, or you will still hear the noisy original under the cleaned file.") + '</div>';
		r.querySelector("[data-act=undo]").onclick = undo;
		if (cmp && $("au-cmpcv")) { var keep = cmp, b0 = keep.before.filter(function (t) { return keep.ids.indexOf(t.id) >= 0; }), a0 = keep.after.filter(function (t) { return keep.ids.indexOf(t.id) >= 0; }); var mb = A.mix(b0, keep.a, keep.b, 1), ma = A.mix(a0, keep.a, keep.b, 1); drawCompare($("au-cmpcv"), mb, ma, T("Whole applied part"), isClean(keep.label) ? diffOf(mb, ma) : null); }
	}

	/* ---------------- toast / busy ---------------- */
	var toastT = null;
	function toast(msg, action) {
		var t = root.querySelector(".au-toast"); if (t) t.remove();
		t = el("div", { class: "au-toast", role: "status" }, esc(msg)); if (action) { var b = el("button", { type: "button", class: "au-btn au-btn--sm" }, esc(action.label)); b.onclick = function () { t.remove(); action.fn(); }; t.appendChild(b); }
		root.appendChild(t); clearTimeout(toastT); toastT = setTimeout(function () { t.remove(); }, action ? 7000 : 2600);
	}
	var busyAbort = null;
	function busy(title) {
		var o = el("div", { class: "au-busy" }, '<div class="au-busy-in"><div class="au-busy-t">' + esc(title) + '</div><div class="au-prog"><i></i></div><div class="au-busy-m">' + T("Starting…") + '</div><div><button type="button" class="au-btn au-btn--sm">' + T("Cancel") + '</button></div></div>');
		root.appendChild(o); var ac = window.AbortController ? new AbortController() : { signal: { aborted: false }, abort: function () { this.signal.aborted = true; } };
		busyAbort = ac; o.querySelector("button").onclick = function () { ac.abort(); o.querySelector(".au-busy-m").textContent = T("Stopping…"); };
		var tp = window.MESTabProgress ? window.MESTabProgress.task(title) : null;   // shows in the browser tab once the job has run a couple of seconds
		return { signal: ac.signal, set: function (f, m) { o.querySelector("i").style.width = Math.round(f * 100) + "%"; if (m) o.querySelector(".au-busy-m").textContent = T(m) + " · " + Math.round(f * 100) + "%"; if (tp) tp.set(f); }, done: function () { o.remove(); busyAbort = null; if (tp) { if (ac.signal.aborted) tp.fail(T("Cancelled")); else tp.done(); } } };
	}
	function tick() { return new Promise(function (r) { setTimeout(r, 0); }); }

	/* ---------------- audio context / decoding ---------------- */
	var ctx = null, master = null, analyser = null;
	function actx() {
		if (!ctx) { var C = window.AudioContext || window.webkitAudioContext; ctx = new C(); master = ctx.createGain(); analyser = ctx.createAnalyser(); analyser.fftSize = 2048; master.connect(analyser); analyser.connect(ctx.destination); master.gain.value = +$("au-vol").value; }
		if (ctx.state === "suspended") ctx.resume();
		return ctx;
	}
	function decode(buf) {
		var O = window.OfflineAudioContext || window.webkitOfflineAudioContext, oc = new O(2, 1, S.sr);
		return new Promise(function (res, rej) { var p = oc.decodeAudioData(buf, res, rej); if (p && p.then) p.then(res, rej); });
	}
	function abToCh(ab) { var o = [], k; for (k = 0; k < ab.numberOfChannels; k++) o.push(new Float32Array(ab.getChannelData(k))); if (o.length > 2) o = [o[0], o[1]]; if (o.length === 2 && D && D.sameChannels(o)) o = [o[0]]; return o; }
	function addTrackFrom(ch, name, at, top) {
		var t = A.track({ name: name, nch: ch.length, clips: [A.clip(at || 0, ch)] });
		if (top) S.tracks.unshift(t); else S.tracks.push(t); return t;
	}
	function openFiles(files) {
		files = Array.prototype.slice.call(files || []).filter(function (f) { return f && f.size; }); if (!files.length) return;
		stopAll(); var b = busy(files.length === 1 ? T("Opening {name}", { name: files[0].name }) : T("Opening {n} files", { n: files.length })), i = 0, added = 0, firstEmpty = !S.tracks.length;
		function next() {
			if (i >= files.length || b.signal.aborted) {
				b.done(); if (added) { if (firstEmpty) { S.name = files[0].name.replace(/\.[^.]+$/, ""); zoomFit(); } commit(added > 1 ? T("Open {n} files", { n: added }) : T("Open {name}", { name: files[0].name }));  if (firstEmpty && !(cloud && cloud.linked(adoc))) { aSaved = aRev; if (cloud) cloud.refresh(); }   /* a file that was only opened is not an unsaved change */ runTask(); }
				return;
			}
			var f = files[i++]; b.set((i - 1) / files.length, T("Decoding {name}", { name: f.name }));
			if (/\.mesaudio$/i.test(f.name)) { b.done(); i = files.length; return f.arrayBuffer().then(function (ab) { openProject(new Uint8Array(ab), f.name); }).catch(function (e) { toast(e.message || String(e)); }); }
			var viaConv = /\.(avi|mkv|wmv|asf|flv|mpg|mpeg|vob|ts|mts|m2ts|3gp|3g2|divx|xvid|rm|rmvb|ogv|dv)$/i.test(f.name);
			return (viaConv ? Promise.reject(new Error("container")) : f.arrayBuffer().then(decode).then(abToCh)).catch(function (e0) {
				/* the browser cannot read it (AVI, MKV, WMV, FLV ... or an odd codec): the Video Converter's engine pulls the sound out */
				var E = window.MESConvEngine; if (!E || !E.extractAudio) throw e0;
				b.set((i - 1) / files.length, T("Reading the sound of {name}", { name: f.name }));
				return E.extractAudio(f, { onStatus: function (m, x) { b.set(x || 0, m); }, onProgress: function (x) { b.set(x, T("Reading the sound of {name}", { name: f.name })); } }).then(function (r) {
					if (r.encoded) return decode(r.encoded).then(abToCh);
					var ch = r.channels.slice(0, 2); if (r.sampleRate !== S.sr && D) ch = ch.map(function (c) { return D.resample(c, r.sampleRate, S.sr); });
					if (ch.length === 2 && D && D.sameChannels(ch)) ch = [ch[0]];
					return ch;
				});
			}).then(function (ch) {
				if (!ch || !ch[0] || !ch[0].length) throw new Error(T("no sound found in it"));
				addTrackFrom(ch, f.name.replace(/\.[^.]+$/, ""), 0); added++;
			}).catch(function (e) { toast(T("Could not open {name}: {why}", { name: f.name, why: e && e.message ? T(e.message) : T("not an audio or video file") })); }).then(tick).then(next);
		}
		return Promise.resolve(next());
	}

	/* ---------------- sound effects made in the browser (/main_js/vfx.js = MESVfx: thunder, rain, wind ...) ---------------- */
	var sfxSrc = null;
	function sfxStop() { if (sfxSrc) { try { sfxSrc.stop(); } catch (e) {} sfxSrc = null; } }
	function openSfx() {
		var X = window.MESVfx; if (!X) { toast(T("The sound effects could not load: reload the page.")); return; }
		stopAll(); var box = el("div", { class: "au-sfx" }), seeds = {};
		var NAMES = { thunder: [T("Thunder"), T("Crack and long rumble")], rain: [T("Rain"), T("Steady rain with drops")], wind: [T("Wind"), T("Gusty wind")], whoosh: [T("Whoosh"), T("Something flying past")], impact: [T("Impact"), T("Deep hit / boom")], explosion: [T("Explosion"), T("Big blast that fades")], fire: [T("Fire"), T("Crackling fire")], sparkle: [T("Sparkle"), T("Magic twinkle")], riser: [T("Riser"), T("Tension that builds up")], heartbeat: [T("Heartbeat"), T("Slow heartbeat")] };
		function nmOf(q) { return (NAMES[q.k] || [q.name])[0]; }
		box.innerHTML = '<p class="au-note">' + esc(T("Made in your browser from scratch (nothing to download, free to use anywhere). Listen first, then add it as a new track at the cursor.")) + "</p>" +
			'<label class="au-sfx-len">' + esc(T("Length of rain, wind and fire")) + ' <select id="au-sfx-len"><option value="5">5 s</option><option value="10" selected>10 s</option><option value="30">30 s</option><option value="60">1 min</option><option value="300">5 min</option></select></label>' +
			X.SOUNDS.map(function (q) { return '<div class="au-sfx-row" data-k="' + q.k + '"><div><b>' + esc(nmOf(q)) + "</b><small>" + esc((NAMES[q.k] || [0, q.desc])[1]) + '</small></div><button type="button" class="au-btn au-btn--sm" data-a="play">' + esc(T("▶ Listen")) + '</button><button type="button" class="au-btn au-btn--sm" data-a="new" title="' + esc(T("Another version of this sound")) + '">🎲</button><button type="button" class="au-btn au-btn--sm au-btn--primary" data-a="add">' + esc(T("Add")) + "</button></div>"; }).join("") +
			'<p class="au-note">' + esc(T("More retro game sounds (lasers, jumps, coins):")) + ' <a href="/sfx" target="_blank" rel="noopener">' + esc(T("MES Sound Effect Maker")) + "</a></p>";
		openPanel(T("Add a sound effect"), box); panel = "sfx";
		function make(k) { var q = X.sound1(k), long = /^(rain|wind|fire)$/.test(k), dur = long ? +$("au-sfx-len").value : q.dur; return X.sound(k, { sr: S.sr, dur: dur, seed: seeds[k] || 1 }); }
		box.addEventListener("click", function (e) {
			var b = e.target.closest("button[data-a]"); if (!b) return; var k = b.closest("[data-k]").getAttribute("data-k"), a = b.getAttribute("data-a"), q = X.sound1(k);
			if (a === "new") { seeds[k] = (seeds[k] || 1) + 1; a = "play"; }
			if (a === "play") {
				sfxStop(); var ch = make(k), ac = actx(), buf = ac.createBuffer(2, ch[0].length, S.sr); buf.copyToChannel(ch[0], 0); buf.copyToChannel(ch[1], 1);
				var src = ac.createBufferSource(); src.buffer = buf; src.connect(master); src.start(); sfxSrc = src; return;
			}
			sfxStop(); var c2 = make(k), first = !S.tracks.length, nm = nmOf(q); addTrackFrom(c2, nm, first ? 0 : S.cursor || 0);
			if (first) { S.name = nm; zoomFit(); }
			commit(T("Add {name}", { name: nm })); tick(); toast(T("{name} added as a new track.", { name: nm }));
		});
	}

	/* ---------------- free sounds from Openverse (/main_js/openverse.js = MESOpenverse, loaded the first time) ---------------- */
	var ovLoad = null;
	function loadOv() {
		if (window.MESOpenverse) return Promise.resolve(window.MESOpenverse);
		if (!ovLoad) ovLoad = new Promise(function (ok, no) { var sc = document.createElement("script"); sc.src = "/main_js/openverse.js?v=1"; sc.onload = function () { ok(window.MESOpenverse); }; sc.onerror = function () { ovLoad = null; no(new Error("load")); }; document.head.appendChild(sc); });
		return ovLoad;
	}
	function openSounds() {
		var box = el("div", { class: "au-ov" }); openPanel(T("Free sounds (Openverse)"), box); panel = "sounds";
		loadOv().then(function (O) {
			var p = O.panel(box, { kinds: ["sound", "music"], T: T, key: "mes-audio:openverse", toast: toast, accent: "#0369a1", addLabel: T("Add as a track"),
				onAdd: function (file, it) {
					return file.arrayBuffer().then(decode).then(abToCh).then(function (ch) {
						if (!ch || !ch[0] || !ch[0].length) throw new Error("empty");
						stopAll(); var first = !S.tracks.length; addTrackFrom(ch, it.title, first ? 0 : S.cursor || 0);
						if (first) { S.name = it.title; zoomFit(); }
						commit(T("Add {name}", { name: it.title })); tick();
						toast(it.needsCredit ? T("Added as a new track. Copy its credit from the list below the results.") : T("Added as a new track. No credit needed."));
					});
				} });
			p.start();
		}).catch(function () { box.innerHTML = '<p class="au-note">' + esc(T("Openverse did not answer. Try again in a moment.")) + "</p>"; });
	}

	/* ---------------- view ---------------- */
	var cv = $("au-cv"), over = $("au-over"), ruler = $("au-ruler"), lanes = $("au-lanes"), heads = $("au-heads"), scrollBox = $("au-scroll"), W = 800, dpr = 1;
	function laneW() { /* the ruler is always shown; the lanes are hidden (display:none) while the editor is empty */ return Math.max(100, lanes.clientWidth || ruler.clientWidth); }
	function xOf(n) { return (n - S.start) / S.spp; }
	function nOf(x) { return Math.round(S.start + x * S.spp); }
	function clampView() { var end = Math.max(projEnd(), S.sr * 10), maxStart = Math.max(0, end - laneW() * S.spp * 0.5); S.spp = Math.max(1 / 16, Math.min(S.spp, end / 50 + S.sr)); S.start = Math.max(0, Math.min(S.start, maxStart)); }
	function zoomAt(f, x) { var n = S.start + x * S.spp; S.spp = Math.max(1 / 16, Math.min(S.sr * 60, S.spp / f)); S.start = n - x * S.spp; clampView(); draw(); }
	function zoomFit() { var end = projEnd() || S.sr * 10; S.spp = Math.max(1 / 16, end / (laneW() - 20)); S.start = 0; clampView(); draw(); }
	function zoomSel() { if (!S.sel) return zoomFit(); var len = S.sel.b - S.sel.a; S.spp = Math.max(1 / 16, len / (laneW() * 0.9)); S.start = S.sel.a - len * 0.05; clampView(); draw(); }

	var peaksCache = new WeakMap();
	function peaksOf(c) { var key = c.ch[0], p = peaksCache.get(key); if (!p) { p = A.peakSet(c.ch); peaksCache.set(key, p); } return p; }
	var COLORS = ["#2dd4bf", "#60a5fa", "#f472b6", "#fbbf24", "#a78bfa", "#4ade80", "#fb923c", "#38bdf8"];
	function trackColor(i) { return COLORS[i % COLORS.length]; }

	var raf = 0;
	function draw() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; drawNow(); }); }
	function sizeCanvas(c, w, h) { if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); } c.style.width = w + "px"; c.style.height = h + "px"; }
	/* where you were (cursor, zoom, scroll): localStorage mes-audio:pos, put back when the last session is restored */
	var POSKEY = "mes-audio:pos", posT = 0, posLast = "";
	function savePos() { if (!S.tracks.length) return; var v = JSON.stringify({ c: S.cursor, s: S.start, z: S.spp, sr: S.sr }); if (v === posLast) return; posLast = v; try { localStorage.setItem(POSKEY, v); } catch (e) { /* ignore */ } }
	function savePosSoon() { if (!posT) posT = setTimeout(function () { posT = 0; savePos(); }, 500); }
	window.addEventListener("pagehide", savePos);
	document.addEventListener("visibilitychange", function () { if (document.hidden) savePos(); });
	function restorePos() {
		var p = null; try { p = JSON.parse(localStorage.getItem(POSKEY) || "null"); } catch (e) { /* ignore */ }
		if (!p || p.sr !== S.sr || !(p.z > 0)) return false;
		var end = projEnd(); S.cursor = Math.max(0, Math.min(Math.round(p.c || 0), end)); S.spp = p.z; S.start = p.s || 0; clampView(); draw(); return true;
	}
	function drawNow() {
		savePosSoon();
		dpr = window.devicePixelRatio || 1; W = laneW(); clampView();
		var nT = S.tracks.length, h = Math.max(1, nT) * S.laneH;
		sizeCanvas(cv, W, h); sizeCanvas(over, W, h); sizeCanvas(ruler, W, 28);
		lanes.style.height = h + "px";
		var g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, h);
		S.tracks.forEach(function (t, ti) { drawLane(g, t, ti); });
		/* selection */
		if (S.sel) {
			var x0 = Math.max(-2, xOf(S.sel.a)), x1 = Math.min(W + 2, xOf(S.sel.b));
			S.tracks.forEach(function (t, ti) { if (S.selT.indexOf(t.id) < 0) return; g.fillStyle = "rgba(56,189,248,0.2)"; g.fillRect(x0, ti * S.laneH, Math.max(1, x1 - x0), S.laneH); g.fillStyle = "#7dd3fc"; g.fillRect(x0, ti * S.laneH, 1, S.laneH); g.fillRect(x1 - 1, ti * S.laneH, 1, S.laneH); });
		}
		/* markers */
		S.markers.forEach(function (m) { var x = xOf(m.t); if (x < -1 || x > W + 1) return; g.strokeStyle = "rgba(244,114,182,0.7)"; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); g.stroke(); g.setLineDash([]); });
		drawRuler(); drawOver(); syncUi();
	}
	function drawLane(g, t0, ti) {
		/* while comparing: draw the version that plays in colour, the other one in grey behind it */
		var inCmp = cmp && cmp.ids.indexOf(t0.id) >= 0, t = inCmp ? (versionOf(vt(), t0.id) || t0) : t0, ghost = inCmp ? versionOf(cmp.show === "before" ? cmp.after : cmp.show === "noise" ? cmp.after : cmp.before, t0.id) : null;
		var y0 = ti * S.laneH, lh = S.laneH, col = inCmp && cmp.show === "noise" ? "#f87171" : trackColor(ti), sel = S.selT.indexOf(t.id) >= 0;
		g.fillStyle = sel ? "#161d24" : "#14161b"; g.fillRect(0, y0, W, lh);
		g.fillStyle = "#333948"; g.fillRect(0, y0 + lh - 1, W, 1);
		t.clips.forEach(function (c) {
			var cs = c.start, ce = cs + A.clipLen(c), x0 = xOf(cs), x1 = xOf(ce); if (x1 < 0 || x0 > W) return;
			var cx0 = Math.max(0, x0), cx1 = Math.min(W, x1);
			g.fillStyle = t.mute ? "#1d2027" : "#1b2b31"; g.fillRect(cx0, y0 + 2, Math.max(1, cx1 - cx0), lh - 4);
			g.fillStyle = t.mute ? "#2b2f38" : "#264a52"; g.fillRect(cx0, y0 + 2, Math.max(1, cx1 - cx0), 13);
			g.strokeStyle = "#2d5560"; g.strokeRect(x0 + 0.5, y0 + 2.5, Math.max(1, x1 - x0 - 1), lh - 5);
			if (x1 - x0 > 50) { g.fillStyle = "#cfe9ee"; g.font = "11px system-ui,sans-serif"; g.fillText(fmt(A.clipLen(c), 1), Math.max(cx0, x0) + 5, y0 + 12); }
			var top = y0 + 16, avail = lh - 20, nch = c.ch.length, chH = avail / nch;
			if (S.spec) { drawSpec(g, t, c, cx0, cx1, top, avail); return; }
			if (ghost) ghost.clips.forEach(function (gc) {
				var gx0 = Math.max(cx0, xOf(gc.start)), gx1 = Math.min(cx1, xOf(gc.start + A.clipLen(gc))); if (gx1 <= gx0) return;
				for (var kk = 0; kk < Math.min(nch, gc.ch.length); kk++) drawWave(g, gc, kk, gx0, gx1, top + kk * chH, chH, "rgba(148,160,180,0.45)");
			});
			for (var k = 0; k < nch; k++) drawWave(g, c, k, cx0, cx1, top + k * chH, chH, t.mute ? "#5b6472" : col);
			/* stereo: name the two waveforms (top = left channel, bottom = right) at the visible start of the clip */
			if (nch === 2 && chH >= 18 && cx1 - cx0 > 30) {
				g.font = "bold 11px system-ui,sans-serif";
				["L", "R"].forEach(function (lb, k) { var bx = cx0 + 5, by = top + k * chH + 3; g.fillStyle = "rgba(10,14,18,0.75)"; g.fillRect(bx, by, 16, 15); g.fillStyle = "#cfe9ee"; g.fillText(lb, bx + 4, by + 11.5); });
			}
		});
		if (inCmp) { g.font = "bold 11px system-ui,sans-serif"; var lab = cmp.show === "before" ? T("ORIGINAL (playing)") : cmp.show === "noise" ? T("NOISE ONLY (playing) · grey = cleaned") + (cmpMatch ? " · " + T("levels matched") : "") : isClean(cmp.fid) ? T("CLEANED (playing) · grey = original") : T("AFTER (playing) · grey = original"); var tw = g.measureText(lab).width; g.fillStyle = "rgba(11,13,17,0.75)"; g.fillRect(W - tw - 16, y0 + lh - 20, tw + 12, 16); g.fillStyle = cmp.show === "before" ? "#fbbf24" : cmp.show === "noise" ? "#f87171" : "#5eead4"; g.fillText(lab, W - tw - 10, y0 + lh - 8); }
	}
	function drawWave(g, c, k, cx0, cx1, top, hh, col) {
		var mid = top + hh / 2, amp = hh / 2 - 1, data = c.ch[k], len = data.length;
		g.fillStyle = "rgba(255,255,255,0.06)"; g.fillRect(cx0, mid, cx1 - cx0, 1);
		g.fillStyle = col; g.strokeStyle = col;
		if (S.spp < 2) {
			g.beginPath(); var first = true;
			for (var x = Math.floor(cx0); x <= Math.ceil(cx1); x++) { var n = S.start + x * S.spp - c.start, i = Math.floor(n); if (i < 0 || i >= len) continue; var v = data[i]; if (first) { g.moveTo(x, mid - v * amp); first = false; } else g.lineTo(x, mid - v * amp); }
			g.stroke();
			if (S.spp < 0.25) for (x = Math.floor(cx0); x <= cx1; x++) { var n2 = S.start + x * S.spp - c.start; if (Math.abs(n2 - Math.round(n2)) < S.spp / 2) { var j = Math.round(n2); if (j >= 0 && j < len) g.fillRect(x - 1.5, mid - data[j] * amp - 1.5, 3, 3); } }
			return;
		}
		var P = peaksOf(c)[k], lvl = P[0];
		for (var L = 2; L >= 0; L--) if (P[L].block <= S.spp) { lvl = P[L]; break; }
		for (var xx = Math.floor(cx0); xx < cx1; xx++) {
			var a = S.start + xx * S.spp - c.start, b = a + S.spp; if (b <= 0 || a >= len) continue;
			var lo = 0, hi = 0, init = false;
			if (S.spp < 64) { var ia = Math.max(0, Math.floor(a)), ib = Math.min(len, Math.ceil(b)); for (var q = ia; q < ib; q++) { var vv = data[q]; if (!init) { lo = hi = vv; init = true; } else { if (vv < lo) lo = vv; if (vv > hi) hi = vv; } } }
			else { var pa = Math.max(0, Math.floor(a / lvl.block)), pb = Math.min(lvl.min.length, Math.ceil(b / lvl.block)); for (var p = pa; p < pb; p++) { if (!init) { lo = lvl.min[p]; hi = lvl.max[p]; init = true; } else { if (lvl.min[p] < lo) lo = lvl.min[p]; if (lvl.max[p] > hi) hi = lvl.max[p]; } } }
			if (!init) continue;
			var y1 = mid - Math.min(1, hi) * amp, y2 = mid - Math.max(-1, lo) * amp; g.fillRect(xx, y1, 1, Math.max(1, y2 - y1));
		}
	}
	/* spectrogram: 1024-point FFT per pixel column, log frequency 40 Hz .. Nyquist, -100 .. -20 dB */
	var specCache = new Map(), specPlan = null, specWin = null;
	function cmap(v) { v = Math.max(0, Math.min(1, v)); var r = Math.round(255 * Math.min(1, Math.max(0, 1.6 * v - 0.25))), gg = Math.round(255 * Math.max(0, Math.min(1, 2.2 * (v - 0.45)))), b = Math.round(255 * Math.max(0, Math.min(1, v < 0.5 ? 0.25 + v * 1.2 : 1.6 - 1.6 * v))); return [r, gg, b]; }
	function drawSpec(g, t, c, cx0, cx1, top, hh) {
		if (!D) return; var N = 1024; if (!specPlan) { specPlan = D.fftPlan(N); specWin = new Float64Array(N); for (var i = 0; i < N; i++) specWin[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N); }
		var w = Math.max(1, Math.round(cx1 - cx0)), h = Math.max(1, Math.round(hh)), key = c.ch[0].length + "|" + S.start + "|" + S.spp + "|" + Math.round(cx0) + "|" + w + "|" + h, cache = specCache.get(c.ch[0]);
		if (!cache || cache.key !== key) {
			var img = g.createImageData(w * 1, h), re = new Float64Array(N), im = new Float64Array(N), data = c.ch[0], d2 = c.ch[1], len = data.length, nyq = S.sr / 2, lmin = Math.log(40), lmax = Math.log(nyq), rows = new Int32Array(h);
			for (var y = 0; y < h; y++) { var fr = Math.exp(lmax - (y + 0.5) / h * (lmax - lmin)); rows[y] = Math.min(N / 2, Math.max(1, Math.round(fr / nyq * N / 2))); }
			for (var x = 0; x < w; x++) {
				var center = Math.round(S.start + (Math.round(cx0) + x + 0.5) * S.spp - c.start);
				for (var k = 0; k < N; k++) { var n = center - N / 2 + k, v = n >= 0 && n < len ? (d2 ? 0.5 * (data[n] + d2[n]) : data[n]) : 0; re[k] = v * specWin[k]; im[k] = 0; }
				specPlan.fwd(re, im);
				for (y = 0; y < h; y++) { var bin = rows[y], m = re[bin] * re[bin] + im[bin] * im[bin], db = 10 * Math.log10(m / (N * N / 16) + 1e-12), rgb = cmap((db + 100) / 80), o = (y * w + x) * 4; img.data[o] = rgb[0]; img.data[o + 1] = rgb[1]; img.data[o + 2] = rgb[2]; img.data[o + 3] = 255; }
			}
			cache = { key: key, img: img }; specCache.set(c.ch[0], cache);
		}
		g.putImageData(cache.img, Math.round(cx0) * dpr, Math.round(top) * dpr);
		if (dpr !== 1) { /* putImageData ignores the transform: redraw scaled */ var tmp = document.createElement("canvas"); tmp.width = w; tmp.height = h; tmp.getContext("2d").putImageData(cache.img, 0, 0); g.clearRect(Math.round(cx0), Math.round(top), w, h); g.drawImage(tmp, Math.round(cx0), Math.round(top), w, h); }
	}
	function niceStep(spp) { var secPerPx = spp / S.sr, target = secPerPx * 90, steps = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600]; for (var i = 0; i < steps.length; i++) if (steps[i] >= target) return steps[i]; return 7200; }
	function drawRuler() {
		var g = ruler.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = "#1c1f26"; g.fillRect(0, 0, W, 28);
		var st = niceStep(S.spp), t0 = Math.floor(sec(S.start) / st) * st, t1 = sec(S.start + W * S.spp), dg = st < 0.01 ? 3 : st < 0.1 ? 2 : st < 1 ? 1 : 0;
		g.fillStyle = "#a3aab8"; g.font = "11px system-ui,sans-serif"; g.strokeStyle = "#4b5263";
		for (var t = t0; t <= t1 + st; t += st) { var x = xOf(t * S.sr); if (x < -60) continue; g.beginPath(); g.moveTo(x + 0.5, 16); g.lineTo(x + 0.5, 28); g.stroke(); g.fillText(A.fmtTime(t, dg), x + 3, 13); for (var s = 1; s < 5; s++) { var xs = xOf((t + st * s / 5) * S.sr); g.beginPath(); g.moveTo(xs + 0.5, 23); g.lineTo(xs + 0.5, 28); g.stroke(); } }
		if (S.sel) { g.fillStyle = "rgba(56,189,248,0.35)"; g.fillRect(xOf(S.sel.a), 22, xOf(S.sel.b) - xOf(S.sel.a), 6); }
		S.markers.forEach(function (m) { var x = xOf(m.t); if (x < -80 || x > W) return; g.fillStyle = "#f472b6"; g.beginPath(); g.moveTo(x, 28); g.lineTo(x - 5, 18); g.lineTo(x + 5, 18); g.closePath(); g.fill(); g.font = "bold 10px system-ui,sans-serif"; g.fillText(m.name.slice(0, 24), x + 6, 25); });
	}
	function drawOver() {
		var g = over.getContext("2d"), h = over.height / dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, h);
		var p = playing ? playPos() : S.cursor, x = xOf(p);
		if (x >= -1 && x <= W + 1) { g.fillStyle = playing ? "#fbbf24" : "#e7e9ee"; g.fillRect(Math.round(x), 0, 1.5, h); }
		$("au-time").textContent = fmt(p);
	}

	/* ---------------- track headers ---------------- */
	function renderHeads() {
		heads.innerHTML = "";
		S.tracks.forEach(function (t, ti) {
			var h = el("div", { class: "au-head" + (S.selT.indexOf(t.id) >= 0 ? " is-sel" : ""), "data-id": t.id }); h.style.height = S.laneH + "px"; h.style.borderLeft = "3px solid " + trackColor(ti);
			h.innerHTML = '<input class="au-tname" type="text" aria-label="' + esc(T("Track name")) + '" spellcheck="false"><div class="au-head-r"><button type="button" class="au-ib au-ms" aria-pressed="' + t.mute + '" title="' + esc(T("Mute")) + '">M</button><button type="button" class="au-ib au-ms au-solo" aria-pressed="' + t.solo + '" title="' + esc(T("Solo")) + '">S</button><span style="flex:1"></span><button type="button" class="au-ib au-ms au-del" title="' + esc(T("Delete track")) + '" aria-label="' + esc(T("Delete track")) + '">🗑</button></div>' +
				'<label title="' + esc(T("Track volume")) + '">' + T("Vol") + '<input type="range" min="-30" max="12" step="0.5" aria-label="' + esc(T("Track volume")) + '"><span class="au-gv"></span></label><label class="au-pan" title="' + esc(T("Pan")) + '">' + T("Pan") + '<input type="range" min="-1" max="1" step="0.05" aria-label="' + esc(T("Pan")) + '"></label>';
			var nm = h.querySelector(".au-tname"); nm.value = t.name;
			nm.onchange = function () { var o = Object.assign({}, trackById(t.id), { name: nm.value || T("Track") }); setTrack(o); commit(T("Rename track")); };
			var bs = h.querySelectorAll("button");
			bs[0].onclick = function () { var o = Object.assign({}, trackById(t.id)); o.mute = !o.mute; setTrack(o); commit(o.mute ? T("Mute") : T("Unmute")); liveMix(); };
			bs[1].onclick = function () { var o = Object.assign({}, trackById(t.id)); o.solo = !o.solo; setTrack(o); commit(o.solo ? T("Solo") : T("Unsolo")); liveMix(); };
			bs[2].onclick = function () { deleteTrack(t.id); };
			var rs = h.querySelectorAll("input[type=range]"), gv = h.querySelector(".au-gv");
			rs[0].value = t.gain; gv.textContent = (t.gain > 0 ? "+" : "") + t.gain + " dB"; rs[1].value = t.pan;
			rs[0].oninput = function () { var o = Object.assign({}, trackById(t.id)); o.gain = +rs[0].value; setTrack(o); gv.textContent = (o.gain > 0 ? "+" : "") + o.gain + " dB"; liveMix(); };
			rs[0].onchange = function () { commit(T("Track volume")); };
			rs[1].oninput = function () { var o = Object.assign({}, trackById(t.id)); o.pan = +rs[1].value; setTrack(o); liveMix(); };
			rs[1].onchange = function () { commit(T("Pan")); };
			var hg = el("div", { class: "au-hgrip", role: "separator", "aria-orientation": "horizontal", tabindex: "0", title: T("Drag to make the tracks taller or shorter (double-click: back to normal)"), "aria-label": T("Track height: drag, or use the up and down arrow keys") }, "<span></span>"); h.appendChild(hg); gripLane(hg);
			h.addEventListener("pointerdown", function (e) { if (e.target.closest("input,button,.au-hgrip")) return; selectTracks(e.shiftKey || e.metaKey || e.ctrlKey ? toggle(S.selT, t.id) : [t.id]); });
			heads.appendChild(h);
		});
	}
	/* ---- resizing: track height (grip under each track header) and the whole track area (grip under the tracks) ---- */
	var LANE_MIN = 56, LANE_MAX = 420, LANE_DEF = window.innerWidth < 600 ? 92 : 112;
	function setLaneH(v, save) { S.laneH = Math.round(Math.max(LANE_MIN, Math.min(LANE_MAX, v))); if (save) store("laneH", S.laneH); Array.prototype.forEach.call(heads.children, function (h) { h.style.height = S.laneH + "px"; }); draw(); }
	function dragGrip(g, get, set, done, reset) {
		g.addEventListener("pointerdown", function (e) { e.preventDefault(); e.stopPropagation(); try { g.setPointerCapture(e.pointerId); } catch (x) { /* synthetic pointer */ } var y0 = e.clientY, v0 = get(); g.classList.add("is-drag");
			function mv(ev) { set(v0 + ev.clientY - y0); } function up() { g.classList.remove("is-drag"); g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up); done(); }
			g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up); });
		g.addEventListener("dblclick", function (e) { e.stopPropagation(); reset(); });
		g.addEventListener("keydown", function (e) { if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); e.stopPropagation(); set(get() + (e.key === "ArrowDown" ? 1 : -1) * (e.shiftKey ? 40 : 10)); done(); } });
	}
	function gripLane(g) { dragGrip(g, function () { return S.laneH; }, function (v) { setLaneH(v); }, function () { store("laneH", S.laneH); }, function () { setLaneH(LANE_DEF, true); }); }
	var areaH = store("areaH") || 0;
	function setAreaH(v, save) { var sb = scrollBox; if (v) { areaH = Math.round(Math.max(120, Math.min(Math.max(240, window.innerHeight - 120), v))); sb.style.maxHeight = areaH + "px"; sb.style.height = areaH + "px"; } else { areaH = 0; sb.style.maxHeight = ""; sb.style.height = ""; } if (save) store("areaH", areaH); draw(); }
	function toggle(arr, id) { var a = arr.slice(), i = a.indexOf(id); if (i >= 0) a.splice(i, 1); else a.push(id); return a; }
	function selectTracks(ids) { S.selT = ids; if (!S.sel && ids.length) { /* selecting a whole track */ } afterSel(); }
	function deleteTrack(id) { stopAll(); var t = trackById(id); S.tracks = S.tracks.filter(function (x) { return x.id !== id; }); S.selT = S.selT.filter(function (x) { return x !== id; }); commit(T("Delete track {name}", { name: t ? t.name : "" })); }

	/* ---------------- UI sync ---------------- */
	function afterChange() { renderHeads(); updateEmpty(); syncUi(); draw(); simpleSync(); qbarSync(); }
	function afterSel() { renderHeads(); draw(); simpleSync(); qbarSync(); }
	function updateEmpty() { $("au-empty").hidden = S.tracks.length > 0; }
	function syncUi() {
		$("au-undo").disabled = !H.canUndo(); $("au-redo").disabled = !H.canRedo();
		var end = projEnd(); $("au-st-len").textContent = S.tracks.length ? T(S.tracks.length > 1 ? "{n} tracks" : "{n} track", { n: S.tracks.length }) + " · " + fmt(end, 1) : T("No audio");
		$("au-st-rate").textContent = S.sr + " Hz";
		$("au-st-sel").textContent = S.sel ? T(S.selT.length === 1 ? "Selection {len} on {n} track" : "Selection {len} on {n} tracks", { len: fmt(S.sel.b - S.sel.a), n: S.selT.length }) : "";
		if (document.activeElement !== $("au-sa")) $("au-sa").value = S.sel ? fmt(S.sel.a) : "";
		if (document.activeElement !== $("au-sb")) $("au-sb").value = S.sel ? fmt(S.sel.b) : "";
		$("au-slen").textContent = S.sel ? "(" + fmt(S.sel.b - S.sel.a, 2) + ")" : "";
		var vis = W * S.spp; hsPaint();
		$("au-vrange").textContent = fmt(S.start, 1) + " – " + fmt(S.start + vis, 1);
		$("au-zoomlab").textContent = S.spp < 1 ? Math.round(1 / S.spp) + " px/sample" : (S.sr / S.spp).toFixed(S.sr / S.spp < 10 ? 1 : 0) + " px/s";
		$("au-spec").setAttribute("aria-pressed", S.spec); $("au-loop").setAttribute("aria-pressed", loop);
	}

	/* ---------------- pointer: select / move clips / seek ---------------- */
	var drag = null;
	function laneAt(y) { var i = Math.floor(y / S.laneH); return i >= 0 && i < S.tracks.length ? i : -1; }
	function clipAt(t, n) { for (var i = t.clips.length - 1; i >= 0; i--) { var c = t.clips[i]; if (n >= c.start && n < c.start + A.clipLen(c)) return c; } return null; }
	var pointers = new Map(), pinch = null;
	cv.addEventListener("pointerdown", function (e) {
		if (e.button === 1) { e.preventDefault(); cv.setPointerCapture(e.pointerId); drag = { kind: "pan", x0: e.offsetX, s0: S.start }; cv.classList.add("au-cv-pan"); return; }
		if (e.button === 2) return; cv.focus({ preventScroll: true }); actx();
		pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
		if (pointers.size === 2) { var ps = Array.from(pointers.values()); pinch = { d: Math.abs(ps[0].x - ps[1].x) || 1, spp: S.spp, x: (ps[0].x + ps[1].x) / 2, start: S.start }; drag = null; return; }
		var ti = laneAt(e.offsetY); if (ti < 0) { setCursor(nOf(e.offsetX)); S.sel = null; afterSel(); return; }
		var t = S.tracks[ti], n = nOf(e.offsetX), yIn = e.offsetY - ti * S.laneH, c = clipAt(t, n);
		cv.setPointerCapture(e.pointerId);
		if (c && yIn < 16) { drag = { kind: "move", t: t, c: c, n0: n, s0: c.start, ti: ti, moved: false }; return; }
		if (e.shiftKey && S.sel) { var a0 = Math.abs(n - S.sel.a) < Math.abs(n - S.sel.b) ? S.sel.b : S.sel.a; drag = { kind: "sel", anchor: a0, ti0: ti, ids: S.selT.length ? S.selT : [t.id] }; moveSel(n, ti); return; }
		drag = { kind: "sel", anchor: n, ti0: ti, x0: e.offsetX, ids: (e.ctrlKey || e.metaKey) ? toggle(S.selT, t.id) : [t.id], moved: false };
	});
	function moveSel(n, ti) {
		var a = Math.max(0, Math.min(drag.anchor, n)), b = Math.max(0, Math.max(drag.anchor, n)), lo = Math.min(drag.ti0, ti), hi = Math.max(drag.ti0, ti), ids = [];
		for (var i = Math.max(0, lo); i <= Math.min(S.tracks.length - 1, hi); i++) ids.push(S.tracks[i].id);
		if (drag.ids && drag.ids.length > 1 && lo === hi) ids = drag.ids;
		S.selT = ids; S.sel = b - a > 0 ? { a: a, b: b } : null; draw(); renderHeadsLight();
	}
	function renderHeadsLight() { Array.prototype.forEach.call(heads.children, function (h) { h.classList.toggle("is-sel", S.selT.indexOf(h.getAttribute("data-id")) >= 0); }); }
	cv.addEventListener("pointermove", function (e) {
		if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
		if (pinch && pointers.size === 2) { var ps = Array.from(pointers.values()), d = Math.abs(ps[0].x - ps[1].x) || 1, mx = (ps[0].x + ps[1].x) / 2; S.spp = Math.max(1 / 16, pinch.spp * pinch.d / d); S.start = pinch.start + pinch.x * pinch.spp - mx * S.spp; clampView(); draw(); return; }
		if (!drag) { var ti0 = laneAt(e.offsetY); cv.style.cursor = ti0 >= 0 && clipAt(S.tracks[ti0], nOf(e.offsetX)) && e.offsetY - ti0 * S.laneH < 16 ? "grab" : "text"; return; }
		if (drag.kind === "pan") { S.start = drag.s0 - (e.offsetX - drag.x0) * S.spp; clampView(); draw(); return; }
		var n = nOf(e.offsetX), ti = Math.max(0, Math.min(S.tracks.length - 1, laneAt(Math.max(0, e.offsetY))));
		if (drag.kind === "move") {
			var ns = Math.max(0, drag.s0 + n - drag.n0); if (Math.abs(n - drag.n0) > 2 * S.spp) drag.moved = true;
			/* snap to other clips' edges / the cursor within 8 px */
			var best = 8 * S.spp, len = A.clipLen(drag.c);
			S.tracks.forEach(function (tt) { tt.clips.forEach(function (o) { if (o === drag.c) return; [o.start, o.start + A.clipLen(o)].forEach(function (edge) { [edge - ns, edge - (ns + len)].forEach(function (dd, i2) { if (Math.abs(dd) < best) { best = Math.abs(dd); drag.snap = i2 === 0 ? edge : edge - len; } }); }); }); });
			var start = drag.snap != null && Math.abs(drag.snap - ns) <= 8 * S.spp ? drag.snap : ns; drag.snap = null;
			var tsrc = trackById(drag.t.id), moved = { id: drag.c.id, start: start, ch: drag.c.ch };
			var others = tsrc.clips.filter(function (o) { return o.id !== drag.c.id; }); others.push(moved); setTrack(A.withClips(tsrc, others)); drag.c = moved; drag.toTi = ti; draw(); return;
		}
		if (!drag.moved && Math.abs(e.offsetX - drag.x0) < 3) return;
		drag.moved = true; moveSel(n, ti); autoEdgeScroll(e.offsetX);
	});
	function autoEdgeScroll(x) { if (x > W - 20) { S.start += S.spp * 12; draw(); } else if (x < 20 && S.start > 0) { S.start -= S.spp * 12; draw(); } }
	function endPointer(e) {
		pointers.delete(e.pointerId); if (pointers.size < 2) pinch = null;
		if (!drag) return; var d = drag; drag = null;
		if (d.kind === "pan") { cv.classList.remove("au-cv-pan"); return; }
		if (d.kind === "move") {
			if (d.toTi != null && d.toTi !== d.ti) { var src = trackById(d.t.id), dst = S.tracks[d.toTi]; setTrack(A.withClips(src, src.clips.filter(function (o) { return o.id !== d.c.id; }))); dst = trackById(dst.id); setTrack(A.withClips(dst, dst.clips.concat([{ id: d.c.id, start: d.c.start, ch: A.conform(d.c.ch, dst.nch) }]))); }
			if (d.moved || d.toTi !== d.ti) commit("Move clip"); else { S.sel = { a: d.c.start, b: d.c.start + A.clipLen(d.c) }; S.selT = [d.t.id]; afterSel(); }
			return;
		}
		if (!d.moved) { setCursor(d.anchor); S.sel = null; S.selT = d.ids; afterSel(); if (playing) playFrom(d.anchor); }
		else afterSel();
	}
	cv.addEventListener("pointerup", endPointer); cv.addEventListener("pointercancel", endPointer);
	cv.addEventListener("dblclick", function (e) { var ti = laneAt(e.offsetY); if (ti < 0) return; var t = S.tracks[ti], c = clipAt(t, nOf(e.offsetX)); if (c) { S.sel = { a: c.start, b: c.start + A.clipLen(c) }; S.selT = [t.id]; afterSel(); } });
	/* sideways scrolling: Shift+wheel (macOS already turns it into deltaX, Windows / Linux keep deltaY: whichever moved is used),
	   a sideways trackpad swipe, plain wheel over the ruler / the scrollbar, the middle mouse button (drag), the scrollbar and its arrows, PageUp / PageDown */
	function viewMax() { var end = Math.max(projEnd(), S.sr * 10); return Math.max(0, end - laneW() * S.spp * 0.5); }
	function hScroll(px) { S.start += px * S.spp; clampView(); draw(); }
	function wheelPx(e, d) { return d * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? W : 1); }
	function onWheel(e, side, x) {
		var dx = wheelPx(e, e.deltaX), dy = wheelPx(e, e.deltaY);
		if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomAt(Math.exp(-dy * 0.0025), x == null ? e.offsetX : x); return; }
		if (e.shiftKey || side || Math.abs(dx) > Math.abs(dy)) { var d = Math.abs(dx) > Math.abs(dy) ? dx : dy; if (!d) return; e.preventDefault(); hScroll(d); }
	}
	cv.addEventListener("wheel", function (e) { onWheel(e, false); }, { passive: false });
	ruler.addEventListener("wheel", function (e) { onWheel(e, true); }, { passive: false });
	heads.addEventListener("wheel", function (e) { if (e.ctrlKey || e.metaKey) return; onWheel(e, false, W / 2); }, { passive: false });
	cv.addEventListener("mousedown", function (e) { if (e.button === 1) e.preventDefault(); });   /* no browser auto-scroll on middle click */
	/* ruler: click = seek, drag = select on all tracks */
	var rdrag = null;
	ruler.addEventListener("pointerdown", function (e) { actx(); ruler.setPointerCapture(e.pointerId); rdrag = { a: nOf(e.offsetX), x0: e.offsetX, moved: false }; });
	ruler.addEventListener("pointermove", function (e) { if (!rdrag) return; if (Math.abs(e.offsetX - rdrag.x0) > 3) rdrag.moved = true; if (!rdrag.moved) return; var n = nOf(e.offsetX), a = Math.max(0, Math.min(rdrag.a, n)), b = Math.max(rdrag.a, n); S.sel = b > a ? { a: a, b: b } : null; S.selT = S.tracks.map(function (t) { return t.id; }); draw(); });
	ruler.addEventListener("pointerup", function (e) { if (!rdrag) return; var d = rdrag; rdrag = null; if (!d.moved) { var n = Math.max(0, nOf(e.offsetX)), mk = S.markers.filter(function (m) { return Math.abs(xOf(m.t) - e.offsetX) < 6; })[0]; setCursor(mk ? mk.t : n); if (playing) playFrom(S.cursor); } afterSel(); });
	var hsb = $("au-hsb"), hst = $("au-hst"), hdrag = null;
	function hsGeom() { var tw = Math.max(1, hsb.clientWidth - 2), vis = W * S.spp, mx = viewMax(), w = Math.min(tw, Math.max(24, tw * vis / (mx + vis))); return { tw: tw, w: w, mx: mx }; }
	function hsPaint() { var g = hsGeom(); hsb.classList.toggle("is-off", g.mx <= 0); hst.style.width = (g.mx > 0 ? g.w : g.tw) + "px"; hst.style.left = (g.mx > 0 ? (g.tw - g.w) * Math.min(1, S.start / g.mx) : 0) + "px"; hsb.setAttribute("aria-valuenow", g.mx > 0 ? Math.round(S.start / g.mx * 100) : 0); }
	hsb.addEventListener("pointerdown", function (e) {
		var g = hsGeom(); if (g.mx <= 0 || e.button > 0) return; e.preventDefault(); hsb.focus({ preventScroll: true });
		hsb.setPointerCapture(e.pointerId); hsb.classList.add("is-drag");
		if (e.target !== hst) { var r = hst.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right) { var hr = hsb.getBoundingClientRect(); S.start = (e.clientX - hr.left - 1 - g.w / 2) / Math.max(1, g.tw - g.w) * g.mx; clampView(); draw(); } }
		hdrag = { x0: e.clientX, s0: S.start };   /* a click beside the thumb jumps there, then keeps dragging */
	});
	hsb.addEventListener("pointermove", function (e) { if (!hdrag) return; var g = hsGeom(); S.start = hdrag.s0 + (e.clientX - hdrag.x0) / Math.max(1, g.tw - g.w) * g.mx; clampView(); draw(); });
	function hsEnd() { hdrag = null; hsb.classList.remove("is-drag"); }
	hsb.addEventListener("pointerup", hsEnd); hsb.addEventListener("pointercancel", hsEnd);
	hsb.addEventListener("keydown", function (e) {
		var k = e.key, d = k === "ArrowLeft" ? -0.1 : k === "ArrowRight" ? 0.1 : k === "PageUp" ? -0.9 : k === "PageDown" ? 0.9 : 0;
		if (d) { e.preventDefault(); e.stopPropagation(); hScroll(d * W); } else if (k === "Home" || k === "End") { e.preventDefault(); e.stopPropagation(); S.start = k === "Home" ? 0 : viewMax(); clampView(); draw(); }
	});
	root.querySelector(".au-hbar").addEventListener("wheel", function (e) { onWheel(e, true, W / 2); }, { passive: false });
	function holdBtn(b, fn) {
		var t1 = 0, t2 = 0; function stop() { clearTimeout(t1); clearInterval(t2); t1 = t2 = 0; }
		b.addEventListener("pointerdown", function (e) { if (e.button > 0) return; e.preventDefault(); fn(); stop(); t1 = setTimeout(function () { t2 = setInterval(fn, 50); }, 350); });
		["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) { b.addEventListener(ev, stop); });
		b.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); fn(); } });
	}
	holdBtn($("au-hsl"), function () { hScroll(-W * 0.12); }); holdBtn($("au-hsr"), function () { hScroll(W * 0.12); });
	function setCursor(n) { S.cursor = Math.max(0, Math.round(n)); draw(); }
	function parseSelInputs() {
		var a = A.parseTime($("au-sa").value), b = A.parseTime($("au-sb").value);
		if (isFinite(a) && isFinite(b) && b > a) { S.sel = { a: Math.round(a * S.sr), b: Math.round(b * S.sr) }; if (!S.selT.length) S.selT = S.tracks.map(function (t) { return t.id; }); draw(); }
		else { toast(T("Type times like 1:02.5 or 75")); syncUi(); }
	}
	$("au-sa").addEventListener("change", parseSelInputs); $("au-sb").addEventListener("change", parseSelInputs);

	/* ---------------- playback ---------------- */
	var playing = false, loop = !!store("loop"), sources = [], tnodes = {}, playT0 = 0, playN0 = 0, playEnd = 0, playRaf = 0, abufCache = new WeakMap();
	function abufOf(c) { var b = abufCache.get(c.ch[0]); if (!b) { b = ctx.createBuffer(c.ch.length, A.clipLen(c), S.sr); c.ch.forEach(function (d, k) { b.copyToChannel ? b.copyToChannel(d, k) : b.getChannelData(k).set(d); }); abufCache.set(c.ch[0], b); } return b; }
	function playPos() { return playing ? playN0 + (ctx.currentTime - playT0) * S.sr : S.cursor; }
	function liveMix() {
		if (!playing) return; var anySolo = S.tracks.some(function (t) { return t.solo; });
		S.tracks.forEach(function (t) { var n = tnodes[t.id]; if (!n) return; var on = !t.mute && (!anySolo || t.solo); n.g.gain.setTargetAtTime(on ? A.dbToGain(t.gain) : 0, ctx.currentTime, 0.015); if (n.p) n.p.pan.setTargetAtTime(t.pan, ctx.currentTime, 0.015); });
	}
	function stopSources() { sources.forEach(function (s) { try { s.stop(); } catch (e) {} }); sources = []; Object.keys(tnodes).forEach(function (k) { try { tnodes[k].g.disconnect(); } catch (e) {} }); tnodes = {}; }
	function playFrom(n, end) {
		actx(); stopPreview(); stopSources(); if (!S.tracks.length) return;
		var from = Math.max(0, Math.round(n)), stop = end != null ? end : projEnd(); if (from >= stop) from = 0;
		var t0 = ctx.currentTime + 0.04, anySolo = S.tracks.some(function (t) { return t.solo; });
		vt().forEach(function (t) {
			var g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null, on = !t.mute && (!anySolo || t.solo);
			g.gain.value = on ? A.dbToGain(t.gain) : 0; if (p) { p.pan.value = t.pan; g.connect(p); p.connect(master); } else g.connect(master);
			tnodes[t.id] = { g: g, p: p };
			t.clips.forEach(function (c) {
				var cs = c.start, ce = cs + A.clipLen(c); if (ce <= from || cs >= stop) return;
				var s = ctx.createBufferSource(); s.buffer = abufOf(c); s.connect(g);
				var when = t0 + Math.max(0, cs - from) / S.sr, off = Math.max(0, from - cs) / S.sr, dur = (Math.min(ce, stop) - Math.max(cs, from)) / S.sr;
				s.start(when, off, dur); sources.push(s);
			});
		});
		playing = true; playT0 = t0; playN0 = from; playEnd = stop; $("au-play").textContent = "⏸"; $("au-play").setAttribute("aria-label", T("Pause"));
		cancelAnimationFrame(playRaf); playRaf = requestAnimationFrame(playLoop);
	}
	function playLoop() {
		if (!playing) return; var p = playPos();
		if (p >= playEnd) { if (loop && S.sel) { playFrom(S.sel.a, S.sel.b); return; } stopPlay(true); return; }
		var x = xOf(p); if (x > W - 10 || x < 0) { S.start = p - W * S.spp * 0.05; draw(); }
		drawOver(); meter(); playRaf = requestAnimationFrame(playLoop);
	}
	function stopPlay(keepCursor) { if (!playing) return; var p = playPos(); playing = false; stopSources(); cancelAnimationFrame(playRaf); $("au-play").textContent = "▶"; $("au-play").setAttribute("aria-label", T("Play")); setTimeout(simpleSync, 0); if (keepCursor === "here") S.cursor = Math.round(p); drawOver(); meterClear(); }
	function togglePlay() {
		if (preview && preview.playing) { stopPreview(); return; }
		if (playing) { stopPlay("here"); return; }
		if (S.sel && S.sel.b - S.sel.a > 0 && (S.cursor <= S.sel.a || S.cursor >= S.sel.b)) playFrom(S.sel.a, S.sel.b); else playFrom(S.cursor, S.sel && S.cursor < S.sel.b ? S.sel.b : null);
	}
	function stopAll() { stopPlay(); stopPreview(); }
	var mBuf = null;
	function meter() {
		var c = $("au-meter"), g = c.getContext("2d"); if (!analyser) return; mBuf = mBuf || new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(mBuf);
		var pk = 0; for (var i = 0; i < mBuf.length; i++) { var v = Math.abs(mBuf[i]); if (v > pk) pk = v; }
		var db = pk > 0 ? 20 * Math.log10(pk) : -90, f = Math.max(0, Math.min(1, (db + 60) / 60));
		meterClear(); g.fillStyle = db > -1 ? "#ef4444" : db > -9 ? "#fbbf24" : "#4ade80"; g.fillRect(0, 2, f * c.width, c.height - 4);
	}
	/* empty meter = a faint dB scale (-60 .. 0, coloured zones), so it reads as a meter while nothing plays */
	function meterClear() {
		var c = $("au-meter"), g = c.getContext("2d"), w = c.width, h = c.height;
		g.fillStyle = "#0b0d11"; g.fillRect(0, 0, w, h);
		g.fillStyle = "rgba(74,222,128,.16)"; g.fillRect(0, 2, w * 51 / 60, h - 4);
		g.fillStyle = "rgba(251,191,36,.2)"; g.fillRect(w * 51 / 60, 2, w * 8 / 60, h - 4);
		g.fillStyle = "rgba(239,68,68,.24)"; g.fillRect(w * 59 / 60, 2, w / 60 + 1, h - 4);
		g.fillStyle = "rgba(231,233,238,.35)"; for (var d = -48; d < 0; d += 12) g.fillRect(Math.round(w * (d + 60) / 60), h - 5, 1, 3);
	}

	/* ---------------- edit commands ---------------- */
	function targets() { var ids = S.selT.length ? S.selT : S.tracks.map(function (t) { return t.id; }); return S.tracks.filter(function (t) { return ids.indexOf(t.id) >= 0; }); }
	function needSel() { if (!S.sel) { toast(T("Select some audio first: drag across a track")); return false; } return true; }
	function doCopy() { if (!needSel()) return false; clipboard = targets().map(function (t) { return A.copyRange(t, S.sel.a, S.sel.b); }); toast(T("Copied {len}", { len: fmt(S.sel.b - S.sel.a, 2) })); return true; }
	function doDelete(label) { if (!needSel()) return; stopAll(); var a = S.sel.a, b = S.sel.b; targets().forEach(function (t) { setTrack(A.deleteRange(t, a, b, true)); }); S.sel = null; S.cursor = a; commit(label || T("Delete")); }
	function doCut() { if (doCopy()) doDelete(T("Cut")); }
	function doPaste() {
		if (!clipboard) { toast(T("Nothing copied yet")); return; } stopAll();
		var at = S.sel ? S.sel.a : S.cursor, tt = targets();
		if (S.sel) { var a = S.sel.a, b = S.sel.b; tt.forEach(function (t) { setTrack(A.deleteRange(t, a, b, true)); }); tt = targets(); }
		if (!tt.length) { clipboard.forEach(function (blk, i) { var t = A.track({ name: T("Pasted {n}", { n: i + 1 }), nch: blk.nch }); S.tracks.push(A.insert(t, at, blk)); }); }
		else tt.forEach(function (t, i) { setTrack(A.insert(t, at, clipboard[Math.min(i, clipboard.length - 1)])); });
		var len = clipboard[0].len; S.sel = { a: at, b: at + len }; S.selT = (tt.length ? tt : S.tracks.slice(-clipboard.length)).map(function (t) { return t.id; }); commit(T("Paste"));
	}
	function doSplit() { stopAll(); var at = S.sel ? [S.sel.a, S.sel.b] : [S.cursor], n = 0; targets().forEach(function (t) { var o = t; at.forEach(function (p) { o = A.split(o, p); }); if (o.clips.length !== t.clips.length) n++; setTrack(o); }); if (n) commit(T("Split")); else toast(T("Put the cursor inside a clip to split it")); }
	function doTrim() { if (!needSel()) return; stopAll(); var a = S.sel.a, b = S.sel.b; targets().forEach(function (t) { setTrack(A.trim(t, a, b)); }); commit(T("Trim")); }
	function doSilence() { if (!needSel()) return; stopAll(); var a = S.sel.a, b = S.sel.b; targets().forEach(function (t) { setTrack(A.mapRange(t, a, b, A.silence)); }); commit(T("Silence")); }
	function doInsertSilence() {
		var s = prompt(T("Insert how much silence at the cursor? (seconds, or like 1:30)"), "2"); if (s == null) return; var d = A.parseTime(s); if (!(d > 0)) return toast(T("Type a duration like 2 or 0:05"));
		stopAll(); var n = Math.round(d * S.sr), at = S.sel ? S.sel.a : S.cursor; targets().forEach(function (t) { setTrack(A.insert(t, at, { len: n, nch: t.nch, clips: [{ start: 0, ch: A.zeros(t.nch, n) }] })); }); commit(T("Insert silence"));
	}
	function doDuplicate() { if (!needSel()) return; var a = S.sel.a; targets().forEach(function (t) { var blk = A.copyRange(t, S.sel.a, S.sel.b); var nt = A.track({ name: T("{name} (copy)", { name: t.name }), nch: t.nch }); S.tracks.push(A.insert(nt, a, blk)); }); commit(T("Duplicate to new track")); }
	function selectAll() { S.sel = { a: 0, b: projEnd() }; S.selT = S.tracks.map(function (t) { return t.id; }); if (S.sel.b <= 0) S.sel = null; afterSel(); }
	function addTrack() { S.tracks.push(A.track({ name: T("Track {n}", { n: S.tracks.length + 1 }), nch: 1 })); commit(T("Add track")); }
	function addMarker() { var t = playing ? Math.round(playPos()) : S.cursor; S.markers.push({ id: A.uid("m"), t: t, name: T("Marker {n}", { n: S.markers.length + 1 }) }); S.markers.sort(function (a, b) { return a.t - b.t; }); commit(T("Add marker")); toast(T("Marker at {t}", { t: fmt(t, 2) })); if (panel === "markers") openMarkers(); }
	function jumpMarker(dir) { var p = playing ? playPos() : S.cursor, list = S.markers.map(function (m) { return m.t; }).concat([0, projEnd()]).sort(function (a, b) { return a - b; }), t = dir > 0 ? list.filter(function (x) { return x > p + 1; })[0] : list.filter(function (x) { return x < p - S.sr * 0.05; }).pop(); if (t == null) return; setCursor(t); if (playing) playFrom(t); }

	/* ---------------- effects ---------------- */
	var FX_LS = store("fx") || {};
	var EQ_KEYS = Object.keys(A.EQ_PRESETS);
	var EFFECTS = [
		{ id: "noise", name: T("Noise removal (AI)"), icon: "✨", keys: "denoise background hiss fan hum deepfilternet rnnoise clean voice", desc: T("Remove fans, hiss, traffic, room noise"),
			params: [
				{ k: "model", type: "select", label: T("Method"), def: "deepfilter", help: T("<b>Which tool cleans the sound.</b><br><b>DeepFilterNet 3</b> is an AI trained on thousands of hours of speech: it keeps the voice and removes almost everything else (fans, air conditioning, traffic, hiss, keyboard, room noise). Best choice for talking, podcasts and videos.<br><b>RNNoise</b> is a smaller AI: faster, a little gentler.<br><b>Spectral gate</b> is the classic method: it learns what the noise sounds like from a few seconds with no voice, then turns that sound down. Use it for music or for one steady sound (hiss, a hum, a fridge)."), opts: [["deepfilter", T("DeepFilterNet 3 (AI, best for speech)")], ["rnnoise", T("RNNoise (AI, faster, gentler)")], ["spectral", T("Spectral gate (classic, uses a noise sample)")]] },
				{ k: "strength", type: "range", label: T("Strength"), def: 100, min: 0, max: 100, step: 1, unit: "%", cheap: true, help: T("<b>How far the noise is pushed down.</b> 100% removes as much as the AI can (often 40 dB or more: the noise is gone). 50% turns it down by about 20 dB (a quarter of its loudness is a lot of difference, but some room sound stays, which can sound more natural). 0% changes nothing. Move it while the preview plays to hear the difference.") },
				{ k: "hum", type: "select", label: T("Mains hum (after the noise removal)"), def: "0", cheap: true, help: T("<b>Mains hum</b> is a low, steady buzz at the frequency of the electricity in the walls: <b>60 Hz</b> in North America and parts of South America, <b>50 Hz</b> in Europe, Asia, Africa and Australia. It comes from power cables near the microphone, cheap power adapters, lights, or a <b>ground loop</b> (two devices plugged into different sockets). It sounds like a deep \"hmmm\" that is there even when nobody talks.<br><b>Remove (detect)</b> finds which one it is and notches exactly that frequency and its overtones, leaving the voice alone. Choose <b>Leave</b> if you hear no buzz."), opts: [["0", T("Leave")], ["auto", T("Remove (detect 50 / 60 Hz)")], ["50", T("Remove 50 Hz")], ["60", T("Remove 60 Hz")]] }
			],
			note: function (v) { return v.model === "spectral" ? (noiseProfile ? T("Noise sample: <b>{len}</b> learned.", { len: fmt(noiseProfile[0].length, 1) }) : T("Select a few seconds of <b>noise only</b> (no voice) and press Learn; otherwise the quietest moments are used.")) + ' <button type="button" class="au-btn au-btn--sm" data-act="learn">' + T("Learn noise from selection") + '</button>' : (v.model === "deepfilter" ? T("Runs on this device. First use downloads the 8.6 MB model (kept by the browser). Speech models can remove music too: preview first.") : T("Runs on this device (4.8 MB download the first time).")); },
			run: function (buf, v, ctl) { return denoiseRun(buf, v, ctl); } },
		{ id: "enhance", name: T("Enhance speech (one click)"), icon: "🎙️", keys: "podcast voice clean chain improve auto", desc: T("Noise removal + low cut + voice EQ + compressor + loudness"),
			params: [{ k: "denoise", type: "check", label: T("AI noise removal"), def: true }, { k: "lowcut", type: "check", label: T("Low cut (80 Hz)"), def: true }, { k: "eq", type: "check", label: T("Voice clarity EQ"), def: true }, { k: "comp", type: "check", label: T("Gentle compressor"), def: true }, { k: "lufs", type: "select", label: T("Loudness"), def: "-16", opts: [["-14", T("−14 LUFS (YouTube, Spotify)")], ["-16", T("−16 LUFS (podcasts)")], ["-19", T("−19 LUFS (quieter)")], ["none", T("Leave")]] }],
			run: function (buf, v, ctl) {
				var p = v.denoise ? denoiseRun(buf, { model: "deepfilter", strength: 90, hum: "auto" }, ctl) : Promise.resolve(buf);
				return p.then(function (x) {
					if (v.lowcut) x = A.eq(x, S.sr, A.EQ_PRESETS.lowcut.bands); if (v.eq) x = A.eq(x, S.sr, A.EQ_PRESETS.voice.bands.slice(1));
					if (v.comp) x = A.compress(x, S.sr, { threshold: -24, ratio: 3, knee: 8, attack: 8, release: 150, makeup: 0 });
					if (v.lufs !== "none") x = A.loudnessNormalize(x, S.sr, +v.lufs, -1).ch; return x;
				});
			}, whole: true },
		{ id: "loud", name: T("Normalize / loudness"), icon: "📏", keys: "lufs loudness normalize normalise volume youtube podcast peak true peak ebu r128", desc: T("Set LUFS loudness or peak level"),
			params: [{ k: "mode", type: "select", label: T("Mode"), def: "lufs", opts: [["lufs", T("Loudness (LUFS)")], ["peak", T("Peak")]] }, { k: "lufs", type: "select", label: T("Target"), def: "-16", show: { mode: "lufs" }, opts: [["-14", T("−14 LUFS (YouTube, Spotify)")], ["-16", T("−16 LUFS (podcasts, Apple)")], ["-19", T("−19 LUFS (mono podcast)")], ["-23", T("−23 LUFS (EBU R128 broadcast)")], ["-24", T("−24 LUFS (US TV, ATSC)")]] }, { k: "tp", type: "select", label: T("True-peak ceiling"), def: "-1", show: { mode: "lufs" }, opts: [["-1", T("−1 dBTP")], ["-2", T("−2 dBTP")], ["-0.1", T("−0.1 dBTP")]] }, { k: "peak", type: "range", label: T("Peak level"), def: -1, min: -12, max: 0, step: 0.1, unit: " dBFS", show: { mode: "peak" } }],
			analyse: true, whole: true,
			run: function (buf, v) { if (v.mode === "peak") return A.gain(buf, A.normalizePeakGain(buf, v.peak)); return A.loudnessNormalize(buf, S.sr, +v.lufs, +v.tp).ch; } },
		{ id: "gain", name: T("Amplify / gain"), icon: "🔊", keys: "volume louder quieter amplify gain", desc: T("Make it louder or quieter"), params: [{ k: "db", type: "range", label: T("Gain"), def: 3, min: -24, max: 24, step: 0.5, unit: " dB" }], run: function (buf, v) { return A.gain(buf, v.db); } },
		{ id: "fadein", name: T("Fade in"), icon: "◢", keys: "fade in", desc: T("Over the selection"), params: [{ k: "curve", type: "select", label: T("Curve"), def: "equal", opts: [["linear", T("Linear")], ["equal", T("Equal power")], ["exp", T("Logarithmic (slow start)")], ["s", T("S-curve")]] }], run: function (buf, v) { return A.fade(buf, "in", v.curve); }, needSel: true },
		{ id: "fadeout", name: T("Fade out"), icon: "◣", keys: "fade out", desc: T("Over the selection"), params: [{ k: "curve", type: "select", label: T("Curve"), def: "equal", opts: [["linear", T("Linear")], ["equal", T("Equal power")], ["exp", T("Logarithmic")], ["s", T("S-curve")]] }], run: function (buf, v) { return A.fade(buf, "out", v.curve); }, needSel: true },
		{ id: "comp", name: T("Compressor"), icon: "🗜️", keys: "compressor dynamics even out level", desc: T("Even out loud and quiet parts"),
			params: [{ k: "preset", type: "select", label: T("Preset"), def: "voice", opts: [["voice", T("Gentle voice (3:1)")], ["podcast", T("Podcast (4:1)")], ["heavy", T("Heavy (8:1)")], ["custom", T("Custom")]], presets: { voice: { threshold: -24, ratio: 3, attack: 8, release: 150 }, podcast: { threshold: -20, ratio: 4, attack: 5, release: 120 }, heavy: { threshold: -28, ratio: 8, attack: 3, release: 80 } } },
				{ k: "threshold", type: "range", label: T("Threshold"), def: -24, min: -60, max: 0, step: 1, unit: " dB" }, { k: "ratio", type: "range", label: T("Ratio"), def: 3, min: 1, max: 20, step: 0.5, unit: ":1" }, { k: "attack", type: "range", label: T("Attack"), def: 8, min: 0.5, max: 100, step: 0.5, unit: " ms" }, { k: "release", type: "range", label: T("Release"), def: 150, min: 10, max: 1000, step: 10, unit: " ms" }, { k: "makeup", type: "range", label: T("Make-up gain"), def: 0, min: 0, max: 24, step: 0.5, unit: " dB" }],
			run: function (buf, v) { return A.compress(buf, S.sr, { threshold: v.threshold, ratio: v.ratio, knee: 6, attack: v.attack, release: v.release, makeup: v.makeup }); } },
		{ id: "limit", name: T("Limiter"), icon: "⛔", keys: "limiter peak ceiling clip", desc: T("Nothing goes above the ceiling"), params: [{ k: "ceil", type: "range", label: T("Ceiling"), def: -1, min: -12, max: 0, step: 0.1, unit: " dBFS" }, { k: "release", type: "range", label: T("Release"), def: 80, min: 10, max: 500, step: 10, unit: " ms" }], run: function (buf, v) { return A.limiter(buf, S.sr, v.ceil, v.release, 5); } },
		{ id: "eq", name: T("EQ"), icon: "🎚️", keys: "equalizer eq voice clarity low cut high pass bass treble muddy telephone", desc: T("Voice clarity, low cut, presets"),
			params: [{ k: "preset", type: "select", label: T("Preset"), def: "voice", opts: EQ_KEYS.map(function (k) { return [k, T(A.EQ_PRESETS[k].name)]; }) }], curve: true,
			run: function (buf, v) { return A.eq(buf, S.sr, A.EQ_PRESETS[v.preset].bands); } },
		{ id: "hum", name: T("Hum removal"), icon: "〰️", keys: "hum buzz mains 50 60 hz notch ground loop", desc: T("50 / 60 Hz mains hum and harmonics"), params: [{ k: "base", type: "select", label: T("Hum"), def: "auto", help: T("A low, steady buzz from the electricity: 60 Hz in North America, 50 Hz in Europe, Asia, Africa and Australia. Detect finds which one your recording has."), opts: [["auto", T("Detect 50 or 60 Hz")], ["50", T("50 Hz (Europe, Asia, Africa)")], ["60", T("60 Hz (Americas)")]] }, { k: "harm", type: "range", label: T("Harmonics"), def: 8, min: 1, max: 20, step: 1, unit: "" }],
			run: function (buf, v) { if (!D) return buf; var base = v.base === "auto" ? D.detectHum(buf, S.sr).base : +v.base; if (!base) { toast(T("No mains hum found")); return buf; } return D.humRemove(buf, S.sr, { base: base, harmonics: v.harm }); } },
		{ id: "declick", name: T("De-click"), icon: "✂", keys: "click pop crackle declick vinyl mouth", desc: T("Repair short clicks and pops"), params: [{ k: "sens", type: "range", label: T("Sensitivity"), def: 50, min: 0, max: 100, step: 1, unit: "%" }], run: function (buf, v) { var o = A.declick(buf, S.sr, v.sens / 100); toast(T(o.fixed === 1 ? "{n} click repaired" : "{n} clicks repaired", { n: o.fixed })); return o.slice(); } },
		{ id: "reverse", name: T("Reverse"), icon: "⇆", keys: "reverse backwards", desc: T("Play it backwards"), params: [], run: function (buf) { return A.reverse(buf); } }
	];
	function fxById(id) { for (var i = 0; i < EFFECTS.length; i++) if (EFFECTS[i].id === id) return EFFECTS[i]; return null; }
	/* window.MES_NO_AI (set by the iPhone app when its App Store country is China mainland): no AI models at all, only the
	   classic spectral gate. China requires AI filings Apple can't take from us, so the AI is switched off there instead. */
	var NOAI = !!window.MES_NO_AI;
	if (NOAI) (function () {
		var n = fxById("noise"), e = fxById("enhance");
		n.name = T("Noise removal"); n.keys = "denoise background hiss fan hum clean voice spectral";
		n.params[0] = { k: "model", type: "select", label: T("Method"), def: "spectral", opts: [["spectral", T("Spectral gate (classic, uses a noise sample)")]] };
		delete n.params[1].help;
		e.params[0].label = T("Noise removal");
	})();
	var noiseProfile = null, wetCache = null;
	function denoiseRun(buf, v, ctl) {
		if (!DN) return Promise.reject(new Error(T("Noise removal did not load")));
		if (NOAI && v.model !== "spectral") v = Object.assign({}, v, { model: "spectral" });
		var hum = v.hum && v.hum !== "0" ? v.hum : 0, s = (v.strength == null ? 100 : v.strength) / 100;
		function deHum(x) { return hum ? D.humRemove(x, S.sr, { base: hum === "auto" ? "auto" : +hum }) : x; }
		if (v.model === "spectral") return DN.process(buf, S.sr, { model: "spectral", strength: s, noise: noiseProfile, onProgress: ctl && ctl.prog, signal: ctl && ctl.signal }).then(deHum);
		var key = v.model + "|" + (ctl && ctl.key);
		if (ctl && ctl.key && wetCache && wetCache.key === key) return Promise.resolve(deHum(buf.map(function (c, k) { return D.mix(wetCache.wet[k], c, s); })));
		return DN.process(buf, S.sr, { model: v.model === "rnnoise" ? "rnnoise" : "auto", strength: 1, onProgress: ctl && ctl.prog, signal: ctl && ctl.signal }).then(function (wet) {
			if (DN.used && DN.used !== v.model && v.model === "deepfilter") toast(T("DeepFilterNet could not run here ({why}), used {model}", { why: DN.fallbackReason || "error", model: DN.used }));
			if (ctl && ctl.key) wetCache = { key: key, wet: wet };
			return deHum(buf.map(function (c, k) { return D.mix(wet[k], c, s); }));
		});
	}

	/* effect panel */
	var panel = null, curFx = null, vals = {};
	function openPanel(title, body) { $("au-side").hidden = false; $("au-ptitle").textContent = title; var pb = $("au-pbody"); pb.innerHTML = ""; if (typeof body === "string") pb.innerHTML = body; else pb.appendChild(body); draw(); return pb; }
	function closePanel() { sfxStop(); stopPreview(); $("au-side").hidden = true; panel = null; curFx = null; draw(); }
	$("au-pclose").onclick = closePanel;
	function rangeText() {
		var tt = targets(); if (!tt.length) return T("Nothing to apply to yet");
		var r = S.sel ? fmt(S.sel.a, 2) + " – " + fmt(S.sel.b, 2) + " (" + fmt(S.sel.b - S.sel.a, 2) + ")" : T("the whole project ({len})", { len: fmt(projEnd(), 1) });
		return T("Applies to <b>{range}</b> on {tracks}", { range: r, tracks: tt.length === S.tracks.length && S.tracks.length > 1 ? T("all tracks") : tt.map(function (t) { return esc(t.name); }).join(", ") });
	}
	function openFx(id) {
		var fx = fxById(id); if (!fx) return; panel = "fx"; curFx = fx; vals = Object.assign({}, defaultsOf(fx), FX_LS[id] || {});
		var box = el("div", { class: "au-pb" }); box.style.padding = "0";
		var tg = el("div", { class: "au-target" }, rangeText()); box.appendChild(tg);
		var form = el("div", { class: "au-pb" }); form.style.padding = "0"; box.appendChild(form);
		function build() {
			form.innerHTML = "";
			fx.params.forEach(function (p) {
				if (p.show) { var okShow = Object.keys(p.show).every(function (k) { return vals[k] === p.show[k]; }); if (!okShow) return; }
				var f;
				if (p.type === "check") { f = el("label", { class: "au-chk" }, '<input type="checkbox"><span>' + esc(p.label) + "</span>"); var cb = f.querySelector("input"); cb.checked = !!vals[p.k]; cb.onchange = function () { vals[p.k] = cb.checked; changed(p); }; }
				else if (p.type === "select") { f = el("label", { class: "au-f" }, "<span>" + esc(p.label) + "</span><select></select>"); var se = f.querySelector("select"); p.opts.forEach(function (o) { se.appendChild(el("option", { value: o[0] }, esc(o[1]))); }); se.value = vals[p.k]; se.onchange = function () { vals[p.k] = se.value; if (p.presets && p.presets[se.value]) Object.assign(vals, p.presets[se.value]); changed(p, true); }; }
				else { f = el("label", { class: "au-f" }, "<span>" + esc(p.label) + " <b></b></span><input type=range>"); var r = f.querySelector("input"), bv = f.querySelector("b"); r.min = p.min; r.max = p.max; r.step = p.step; r.value = vals[p.k]; bv.textContent = vals[p.k] + p.unit; r.oninput = function () { vals[p.k] = +r.value; bv.textContent = r.value + p.unit; if (fx.id === "comp" && p.k !== "preset") vals.preset = "custom"; changed(p); }; }
				form.appendChild(f);
				if (p.help) helpFor(f, p.label, p.help, "au-p-" + p.k);
			});
			if (fx.curve) { var cvs = el("canvas", { class: "au-eqcv", width: 600, height: 220, "aria-label": T("EQ curve") }); form.appendChild(cvs); drawEq(cvs); }
			if (fx.note) { var nt = el("div", { class: "au-note" }, fx.note(vals)); form.appendChild(nt); var lb = nt.querySelector("[data-act=learn]"); if (lb) lb.onclick = learnNoise; }
		}
		function changed(p, rebuild) { FX_LS[fx.id] = vals; store("fx", FX_LS); if (rebuild || p.type === "select") build(); if (preview) previewParams(p && p.cheap); }
		build();
		if (fx.analyse) { var an = el("div", { class: "au-stats" }); an.id = "au-anal"; box.appendChild(el("div", { class: "au-row" }, '<button type="button" class="au-btn au-btn--sm" id="au-measure">' + T("Measure loudness") + '</button>')); box.appendChild(an); }
		if (!fx.noPreview) {
			box.appendChild(el("div", { class: "au-step" }, T("<b>1. Try it first</b> (nothing changes yet)")));
			box.appendChild(el("div", { class: "au-row" }, '<button type="button" class="au-btn" id="au-pv">' + T("▶ Preview") + '</button><span class="au-note" id="au-pvn">' + (S.sel ? T("Plays up to 30 s of the selection on a loop") : T("Plays up to 30 s of your audio on a loop")) + '</span>'));
			var ab = el("div", { class: "au-listen" }, '<span class="au-listen-l">' + T("Listen:") + '</span><div class="au-ab" role="group" aria-label="' + esc(T("Listen to the sound before or after the effect")) + '"><button type="button" id="au-pa" aria-pressed="false" title="' + esc(T("Your original sound (key B switches)")) + '">' + T("Before") + '</button><button type="button" id="au-pb2" aria-pressed="true" title="' + esc(T("With the effect (key B switches)")) + '">' + T("After") + '</button>' + (isClean(fx.id) ? '<button type="button" id="au-pn" aria-pressed="false" title="' + esc(T("Only what the effect removes (key N)")) + '">' + T("Noise only") + '</button>' : "") + '</div>');
			box.appendChild(ab);
			if (isClean(fx.id)) box.appendChild(el("div", { class: "au-row au-matchrow" }, '<label class="au-cmp-ck" for="au-pmatch"><input type="checkbox" id="au-pmatch"' + (cmpMatch ? " checked" : "") + '> ' + T("Match levels") + '</label><span class="au-note">' + T("plays <b>Noise only</b> as loud as your original on average, so quiet noise is easy to hear") + '</span>'));
			box.appendChild(el("div", { class: "au-note" }, isClean(fx.id) ? T("Switch between <b>Before</b> (your original) and <b>After</b> (with {fx}) or <b>Noise only</b> (just what is taken out) while it plays; key <kbd>B</kbd> switches Before / After, <kbd>N</kbd> Noise only. They stay in sync, so you hear exactly what changes. In <b>Noise only</b>, hiss, hum and room noise is good; if you hear words, lower the strength until they are gone.", { fx: esc(shortName(fx)) }) : T("Switch between <b>Before</b> (your original) and <b>After</b> (with {fx}) while it plays; key <kbd>B</kbd> switches Before / After. They stay in sync, so you hear exactly what changes.", { fx: esc(shortName(fx)) })));
			var cmpWrap = el("div", { class: "au-cmpwrap" }, '<canvas class="au-cmpcv" id="au-cmpcv" width="640" height="150" aria-label="' + esc(T("Waveform before (grey, behind) and after (bright, in front)")) + '"></canvas><div class="au-cmpleg"><span class="au-lg au-lg--b">' + T("Before") + '</span><span class="au-lg au-lg--a">' + T("After") + '</span>' + (isClean(fx.id) ? '<span class="au-lg au-lg--n">' + T("Noise only") + '</span>' : "") + '<span id="au-cmpnum"></span></div>');
			cmpWrap.hidden = true; box.appendChild(cmpWrap);
			box.appendChild(el("div", { class: "au-step" }, S.sel ? T("<b>2. Apply it</b> to the selection") : targets().length > 1 ? T("<b>2. Apply it</b> to the whole project") : T("<b>2. Apply it</b> to the whole track")));
		}
		box.appendChild(el("div", { class: "au-row" }, '<button type="button" class="au-btn au-btn--primary" id="au-apply">' + T("Apply") + '</button><button type="button" class="au-btn" id="au-cancel">' + T("Close") + '</button>'));
		box.appendChild(el("div", { class: "au-result", id: "au-result", hidden: "" }));
		openPanel(fx.icon + " " + fx.name, box);
		$("au-apply").onclick = function () { applyFx(fx, Object.assign({}, vals)); };
		$("au-cancel").onclick = closePanel;
		if ($("au-pv")) { $("au-pv").onclick = function () { if (preview && preview.playing) stopPreview(); else startPreview(); }; $("au-pa").onclick = function () { setAB("A"); }; $("au-pb2").onclick = function () { setAB("B"); }; if ($("au-pn")) $("au-pn").onclick = function () { setAB("N"); }; if ($("au-pmatch")) $("au-pmatch").onchange = function () { setMatch(this.checked); }; }
		if ($("au-measure")) $("au-measure").onclick = measure;
		wetCache = null;
	}
	/* a small "?" next to an option's name; the explanation opens under it (plain-English help for beginners) */
	function helpFor(f, label, html, id) {
		var ctl = f.querySelector("input,select"); if (ctl && id) { ctl.id = id; f.setAttribute("for", id); }
		var sp = f.querySelector("span"), q = el("button", { type: "button", class: "au-q", "aria-expanded": "false", "aria-label": T("What is {what}?", { what: label }), title: T("What is this?") }, "?");
		var pop = el("div", { class: "au-qpop", role: "note" }, html); pop.hidden = true;
		if (sp) { var tn = sp.firstChild; if (tn && tn.nextSibling) sp.insertBefore(q, tn.nextSibling); else sp.appendChild(q); } else f.appendChild(q);
		f.parentNode.insertBefore(pop, f.nextSibling);
		q.onclick = function (e) { e.preventDefault(); e.stopPropagation(); pop.hidden = !pop.hidden; q.setAttribute("aria-expanded", !pop.hidden); };
		return q;
	}
	function defaultsOf(fx) { var o = {}; fx.params.forEach(function (p) { o[p.k] = p.def; }); return o; }
	function drawEq(c) {
		var g = c.getContext("2d"), w = c.width, h = c.height, bands = A.EQ_PRESETS[vals.preset].bands; g.fillStyle = "#14161b"; g.fillRect(0, 0, w, h);
		g.strokeStyle = "#333948"; g.fillStyle = "#a3aab8"; g.font = "18px system-ui"; [-12, -6, 0, 6, 12].forEach(function (db) { var y = h / 2 - db * h / 30; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.fillText(db + " dB", 4, y - 3); });
		[100, 1000, 10000].forEach(function (f) { var x = Math.log(f / 20) / Math.log(1000) * w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); g.fillText(f >= 1000 ? f / 1000 + "k" : f, x + 3, h - 6); });
		g.strokeStyle = "#38bdf8"; g.lineWidth = 3; g.beginPath(); for (var x = 0; x <= w; x += 2) { var f = 20 * Math.pow(1000, x / w), db = A.eqResponse(bands, S.sr, f), y = h / 2 - Math.max(-15, Math.min(15, db)) * h / 30; if (x) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); g.lineWidth = 1;
	}
	function learnNoise() {
		if (!S.sel) return toast(T("Select a few seconds where there is only noise, then press Learn"));
		var t = targets()[0]; noiseProfile = A.renderTrack(t, S.sel.a, S.sel.b); toast(T("Learned {len} of noise. Now select what to clean (or nothing = everything) and Apply.", { len: fmt(S.sel.b - S.sel.a, 1) })); if (curFx) openFx(curFx.id);
	}
	function measure() {
		var tt = targets(); if (!tt.length) return; var a = S.sel ? S.sel.a : 0, b = S.sel ? S.sel.b : projEnd(), mix = A.mix(tt, a, b, tt.some(function (t) { return t.nch === 2 || t.pan; }) ? 2 : 1);
		var m = A.loudness(mix, S.sr), tp = A.truePeak(mix), f = function (x, u) { return isFinite(x) ? x.toFixed(1) + u : "–"; };
		$("au-anal").innerHTML = "<span>" + T("Integrated") + "</span><span>" + f(m.integrated, " LUFS") + "</span><span>" + T("Loudness range") + "</span><span>" + f(m.range, " LU") + "</span><span>" + T("Max short-term") + "</span><span>" + f(m.shortTermMax, " LUFS") + "</span><span>" + T("True peak") + "</span><span>" + f(tp, " dBTP") + "</span><span>" + T("Sample peak") + "</span><span>" + f(A.gainToDb(A.peak(mix)), " dBFS") + "</span>";
	}
	/* apply: per target track, render [a, b), process, write back */
	function applyFx(fx, v, quiet) {
		var tt = targets(); if (!tt.length) return toast(T("Open some audio first"));
		if (fx.needSel && !S.sel) return toast(T("Select the part to {what} first", { what: shortName(fx) }));
		stopAll(); var a = S.sel ? S.sel.a : 0, b = S.sel ? S.sel.b : projEnd(); if (b <= a) return;
		var bz = busy(fx.name), i = 0, out = [], beforeTracks = S.tracks, measure = fx.id === "noise" || fx.id === "enhance" || fx.id === "hum", fl = null;
		function next() {
			if (i >= tt.length) {
				bz.done(); out.forEach(function (t) { setTrack(t); }); commit(fx.name);
				var rep = fl ? A.noiseReport(fl.b, fl.a) : null;
				startCompare({ label: fx.name, fid: fx.id, before: beforeTracks, after: S.tracks, a: a, b: b, ids: tt.map(function (t) { return t.id; }), report: rep });
				if (!quiet) toast(T("{what} applied.", { what: fx.name }) + (rep ? " " + repText(rep) : "") + (TOUCH ? "" : " " + T("Press B to compare.")), { label: T("Undo"), fn: undo });
				showResult(fx, rep);
				return;
			}
			var t = trackById(tt[i].id), buf = A.renderTrack(t, a, b), base = i / tt.length;
			bz.set(base, T("Processing {name}", { name: t.name }));
			return tick().then(function () { return fx.run(buf, v, { prog: function (f, m) { bz.set(base + f / tt.length, m || T("Processing {name}", { name: t.name })); }, signal: bz.signal }); }).then(function (res) {
				if (bz.signal.aborted) throw Object.assign(new Error("Cancelled"), { name: "AbortError" });
				if (!res || !res[0] || res[0].length !== buf[0].length) throw new Error(T("the effect returned the wrong length"));
				if (measure && i === 0) fl = { b: A.noiseFloor(buf, S.sr), a: A.noiseFloor(res, S.sr) };
				out.push(A.writeRange(t, a, b, res)); i++; return tick().then(next);
			});
		}
		Promise.resolve().then(next).catch(function (e) { bz.done(); toast(e.name === "AbortError" ? T("Cancelled: nothing changed") : T("Could not apply: {why}", { why: e.message || e })); });
	}

	/* A/B preview: mixdown of up to 30 s, original vs processed, both playing in sync */
	var preview = null, pvWant = null;
	function previewRange() { var a = S.sel ? S.sel.a : (playing ? Math.round(playPos()) : S.cursor), b = S.sel ? S.sel.b : projEnd(); if (b - a < S.sr * 0.5) { a = 0; b = projEnd(); } return { a: a, b: Math.min(b, a + S.sr * 30) }; }
	function startPreview() {
		var fx = curFx; if (!fx) return; var tt = targets(); if (!tt.length) return; stopPlay(); actx();
		var r = previewRange(), ids = tt.map(function (t) { return t.id; }), bz = busy(T("Preparing the preview")), proc = {}, i = 0;
		var nOut = S.tracks.some(function (t) { return t.nch === 2 || t.pan; }) ? 2 : 1;
		function next() {
			if (i >= tt.length) {
				bz.done(); var orig = A.mix(S.tracks, r.a, r.b, nOut), procTracks = S.tracks.map(function (t) { return proc[t.id] ? proc[t.id] : t; });
				preview = { a: r.a, b: r.b, ids: ids, raw: proc.__raw, fx: fx, which: (preview && preview.which) || pvWant || "B" };
				var procMix = A.mix(procTracks, r.a, r.b, nOut); setPvBufs(orig, procMix); playPreview(0); previewCompare(orig, procMix); return;
			}
			var t = tt[i], buf = A.renderTrack(t, r.a, r.b);
			return Promise.resolve(fx.run(buf, Object.assign({}, vals), { prog: function (f, m) { bz.set((i + f) / tt.length, m); }, signal: bz.signal, key: "pv" + t.id + r.a + "-" + r.b })).then(function (res) { proc[t.id] = A.writeRange(t, r.a, r.b, res); i++; return tick().then(next); });
		}
		wetCache = wetCache && wetCache.key.indexOf("pv" + tt[0].id + r.a + "-" + r.b) >= 0 ? wetCache : wetCache;
		Promise.resolve().then(next).catch(function (e) { bz.done(); toast(e.name === "AbortError" ? T("Preview cancelled") : T("Preview failed: {why}", { why: e.message || e })); });
	}
	function previewCompare(orig, proc) {
		var c = $("au-cmpcv"); if (!c) return; var nf = curFx && /noise|enhance|hum/.test(curFx.id) ? repText(A.noiseReport(A.noiseFloor(orig, S.sr), A.noiseFloor(proc, S.sr))) : "";
		drawCompare(c, orig, proc, T("Preview") + (nf ? ": " + nf : ""), nf ? diffOf(orig, proc) : null);
	}
	function setPvBufs(orig, proc) {
		preview.orig = toAbuf(orig); preview.proc = toAbuf(proc);
		if (isClean(preview.fx && preview.fx.id)) { var d = diffOf(orig, proc); preview.noise = toAbuf(d); preview.nDb = matchDb(orig, d); } else { preview.noise = null; if (preview.which === "N") preview.which = "B"; }
	}
	function nGain() { return preview && preview.nDb != null && cmpMatch ? A.dbToGain(preview.nDb) : 1; }
	function toAbuf(ch) { var b = ctx.createBuffer(ch.length, Math.max(1, ch[0].length), S.sr); ch.forEach(function (d, k) { b.getChannelData(k).set(d); }); return b; }
	function playPreview(offset) {
		stopPreviewSources(); var t0 = ctx.currentTime + 0.05;
		preview.ga = ctx.createGain(); preview.gb = ctx.createGain(); preview.ga.connect(master); preview.gb.connect(master);
		preview.ga.gain.value = preview.which === "A" ? 1 : 0; preview.gb.gain.value = preview.which === "B" ? 1 : 0;
		preview.sa = ctx.createBufferSource(); preview.sa.buffer = preview.orig; preview.sa.loop = true; preview.sa.connect(preview.ga);
		preview.sb = ctx.createBufferSource(); preview.sb.buffer = preview.proc; preview.sb.loop = true; preview.sb.connect(preview.gb);
		if (preview.noise) { preview.gn = ctx.createGain(); preview.gn.connect(master); preview.gn.gain.value = preview.which === "N" ? nGain() : 0; preview.sn = ctx.createBufferSource(); preview.sn.buffer = preview.noise; preview.sn.loop = true; preview.sn.connect(preview.gn); preview.sn.start(t0, offset || 0); } else preview.gn = preview.sn = null;
		preview.sa.start(t0, offset || 0); preview.sb.start(t0, offset || 0); preview.t0 = t0 - (offset || 0); preview.playing = true;
		if ($("au-pv")) $("au-pv").textContent = T("⏹ Stop preview"); syncAB(); cancelAnimationFrame(playRaf); playRaf = requestAnimationFrame(pvLoop);
	}
	function pvLoop() { if (!preview || !preview.playing) return; var dur = preview.orig.duration, p = preview.a + (((ctx.currentTime - preview.t0) % dur + dur) % dur) * S.sr; var x = xOf(p), g = over.getContext("2d"), h = over.height / dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, h); g.fillStyle = preview.which === "A" ? "#e7e9ee" : preview.which === "N" ? "#f87171" : "#a78bfa"; g.fillRect(Math.round(x), 0, 2, h); $("au-time").textContent = fmt(p) + " " + (preview.which === "N" ? T("noise") : preview.which); meter(); playRaf = requestAnimationFrame(pvLoop); }
	function stopPreviewSources() { if (!preview) return; ["sa", "sb", "sn"].forEach(function (k) { if (preview[k]) try { preview[k].stop(); } catch (e) {} }); ["ga", "gb", "gn"].forEach(function (k) { if (preview[k]) try { preview[k].disconnect(); } catch (e) {} }); }
	function stopPreview() { if (!preview) return; stopPreviewSources(); preview.playing = false; cancelAnimationFrame(playRaf); if ($("au-pv")) $("au-pv").textContent = T("▶ Preview"); drawOver(); meterClear(); }
	function abPressed(w) { if (!$("au-pa")) return; $("au-pa").setAttribute("aria-pressed", w === "A"); $("au-pb2").setAttribute("aria-pressed", w === "B"); if ($("au-pn")) $("au-pn").setAttribute("aria-pressed", w === "N"); }
	function setAB(w) {
		if (w === "N" && !$("au-pn")) return;
		if (!preview) { pvWant = w; abPressed(w); return; }
		if (w === "N" && !preview.noise) w = "B"; preview.which = w;
		if (preview.playing) { var t = ctx.currentTime; preview.ga.gain.setTargetAtTime(w === "A" ? 1 : 0, t, 0.012); preview.gb.gain.setTargetAtTime(w === "B" ? 1 : 0, t, 0.012); if (preview.gn) preview.gn.gain.setTargetAtTime(w === "N" ? nGain() : 0, t, 0.012); }
		syncAB();
	}
	function syncAB() { if (preview) abPressed(preview.which); }
	var pvT = null;
	function previewParams(cheap) {
		if (!preview || !preview.playing) return; clearTimeout(pvT);
		pvT = setTimeout(function () {
			var off = ((ctx.currentTime - preview.t0) % preview.orig.duration + preview.orig.duration) % preview.orig.duration, r = { a: preview.a, b: preview.b }, nOut = preview.orig.numberOfChannels, tt = targets(), proc = {}, i = 0;
			var bz = cheap ? null : busy(T("Updating the preview"));
			function next() {
				if (i >= tt.length) { if (bz) bz.done(); var pm = A.mix(S.tracks.map(function (t) { return proc[t.id] || t; }), r.a, r.b, nOut); setPvBufs(A.mix(S.tracks, r.a, r.b, nOut), pm); playPreview(off); previewCompare(A.mix(S.tracks, r.a, r.b, nOut), pm); return; }
				var t = tt[i], buf = A.renderTrack(t, r.a, r.b);
				return Promise.resolve(curFx.run(buf, Object.assign({}, vals), { key: "pv" + t.id + r.a + "-" + r.b, prog: function (f, m) { if (bz) bz.set(f, m); }, signal: bz ? bz.signal : null })).then(function (res) { proc[t.id] = A.writeRange(t, r.a, r.b, res); i++; return next(); });
			}
			Promise.resolve().then(next).catch(function (e) { if (bz) bz.done(); toast(T("Preview failed: {why}", { why: e.message })); });
		}, cheap ? 60 : 350);
	}

	/* effects list (searchable) */
	function openFxList() {
		panel = "fxlist"; var box = el("div", { class: "au-pb" }); box.style.padding = "0";
		box.innerHTML = '<input type="search" placeholder="' + esc(T("Filter effects…")) + '" aria-label="' + esc(T("Filter effects")) + '" id="au-fxq"><div class="au-fxlist" id="au-fxl"></div>';
		openPanel(T("Effects"), box); var q = $("au-fxq"), l = $("au-fxl");
		function list() { l.innerHTML = ""; A.match(EFFECTS, q.value).forEach(function (fx) { var b = el("button", { type: "button" }, "<span>" + fx.icon + "</span><span>" + esc(fx.name) + "<small>" + esc(fx.desc || "") + "</small></span>"); b.onclick = function () { openFx(fx.id); }; l.appendChild(b); }); }
		q.oninput = list; list(); q.focus();
	}
	function openMarkers() {
		panel = "markers"; var box = el("div", { class: "au-pb" }); box.style.padding = "0";
		box.innerHTML = '<div class="au-row"><button type="button" class="au-btn au-btn--sm" id="au-mkadd">' + T("+ Marker at cursor (M)") + '</button><button type="button" class="au-btn au-btn--sm" id="au-mkexp">' + T("Export as labels (.txt)") + '</button></div><div class="au-marks" id="au-mkl"></div><div class="au-note">' + T("[ and ] jump between markers. The text file imports into Audacity (File → Import → Labels).") + '</div>';
		openPanel(T("Markers"), box); $("au-mkadd").onclick = addMarker; $("au-mkexp").onclick = exportLabels;
		var l = $("au-mkl"); if (!S.markers.length) l.innerHTML = '<div class="au-note">' + T("No markers yet.") + '</div>';
		S.markers.forEach(function (m) {
			var r = el("div", { class: "au-mk" }, '<button type="button" class="au-mt" title="' + esc(T("Go there")) + '">' + fmt(m.t, 2) + '</button><input type="text" aria-label="' + esc(T("Marker name")) + '"><button type="button" class="au-btn au-btn--sm" title="' + esc(T("Delete marker")) + '" aria-label="' + esc(T("Delete marker")) + '">✕</button>');
			var inp = r.querySelector("input"); inp.value = m.name; inp.onchange = function () { m.name = inp.value; commit(T("Rename marker")); };
			r.querySelector(".au-mt").onclick = function () { setCursor(m.t); if (playing) playFrom(m.t); };
			r.querySelector(".au-btn").onclick = function () { S.markers = S.markers.filter(function (x) { return x !== m; }); commit(T("Delete marker")); openMarkers(); };
			l.appendChild(r);
		});
	}
	function exportLabels() { var txt = S.markers.map(function (m) { var s = (m.t / S.sr).toFixed(6); return s + "\t" + s + "\t" + m.name; }).join("\n") + "\n"; download(new Blob([txt], { type: "text/plain" }), A.fileName((S.name || "audio") + "-markers", "txt")); }
	/* ---------------- keyboard shortcuts: changeable, own keys in localStorage mes-audio:keys = {action id: [combo, ...]} ----------------
	   A combo is "Mod+Shift+Z" (Mod = Ctrl, or Cmd on a Mac), "Alt+K", "F", "Shift+F", "?" or a key name like "PageUp". Shift is part of letters and
	   named keys only (a "?" or "+" already says Shift). Space, the arrows, Delete, Backspace and Esc stay fixed (FIXED). */
	var KEYACTS = [
		{ id: "undo", name: T("Undo"), keys: ["Mod+Z"], fn: undo, any: 1 }, { id: "redo", name: T("Redo"), keys: ["Mod+Shift+Z", "Mod+Y"], fn: redo, any: 1 },
		{ id: "cut", name: T("Cut"), keys: ["Mod+X"], fn: doCut }, { id: "copy", name: T("Copy"), keys: ["Mod+C"], fn: doCopy }, { id: "paste", name: T("Paste"), keys: ["Mod+V"], fn: doPaste },
		{ id: "split", name: T("Split"), keys: ["Mod+I"], fn: doSplit }, { id: "trim", name: T("Trim to selection"), keys: ["Mod+T"], fn: doTrim },
		{ id: "silence", name: T("Silence selection"), keys: ["Mod+L"], fn: doSilence }, { id: "dup", name: T("Duplicate to new track"), keys: ["Mod+D"], fn: doDuplicate },
		{ id: "selall", name: T("Select all"), keys: ["Mod+A"], fn: selectAll }, { id: "saveproj", name: T("Save project"), keys: ["Mod+S"], fn: saveProjectNow, any: 1 },
		{ id: "home", name: T("Go to start"), keys: ["Home"], fn: function () { setCursor(0); S.start = 0; if (playing) playFrom(0); draw(); } },
		{ id: "end", name: T("Go to end"), keys: ["End"], fn: function () { setCursor(projEnd()); S.start = projEnd() - W * S.spp * 0.9; draw(); } },
		{ id: "scrolll", name: T("Scroll left"), keys: ["PageUp"], fn: function () { hScroll(-W * 0.8); } }, { id: "scrollr", name: T("Scroll right"), keys: ["PageDown"], fn: function () { hScroll(W * 0.8); } },
		{ id: "zoomin", name: T("Zoom in"), keys: ["+", "="], fn: function () { zoomAt(2, W / 2); } }, { id: "zoomout", name: T("Zoom out"), keys: ["-", "_"], fn: function () { zoomAt(0.5, W / 2); } },
		{ id: "fit", name: T("Fit project"), keys: ["0"], fn: zoomFit }, { id: "zoomsel", name: T("Zoom to selection"), keys: ["Mod+3"], fn: zoomSel },
		{ id: "marker", name: T("Add marker"), keys: ["M"], fn: addMarker }, { id: "prevmk", name: T("Previous marker"), keys: ["["], fn: function () { jumpMarker(-1); } }, { id: "nextmk", name: T("Next marker"), keys: ["]"], fn: function () { jumpMarker(1); } },
		{ id: "rec", name: T("Record"), keys: ["R"], fn: toggleRec },
		{ id: "loop", name: T("Loop on / off"), keys: ["L"], fn: function () { loop = !loop; store("loop", loop); syncUi(); toast(loop ? T("Loop on") : T("Loop off")); } },
		{ id: "spec", name: T("Spectrogram"), keys: ["S"], fn: function () { S.spec = !S.spec; store("spec", S.spec); draw(); } },
		{ id: "fx", name: T("Effects list"), keys: ["E"], fn: openFxList },
		{ id: "ab", name: T("A / B while previewing"), keys: ["B"], fn: function () { if (preview && preview.playing) setAB(preview.which === "B" ? "A" : "B"); else if (cmp) setCompare(cmp.show === "after" ? "before" : "after"); } },
		{ id: "noise", name: T("Noise removal"), keys: ["N"], fn: function () { if (preview && preview.playing && preview.noise) setAB(preview.which === "N" ? "B" : "N"); else if (cmp && isClean(cmp.fid)) setCompare(cmp.show === "noise" ? "after" : "noise"); else openFx("noise"); } },
		{ id: "open", name: T("Open audio or video…"), keys: ["Mod+O"], fn: function () { $("au-file").click(); } }, { id: "export", name: T("Export"), keys: ["Mod+E"], fn: openExport },
		{ id: "search", name: T("Search commands"), keys: ["Mod+K"], fn: function () { sq.focus(); sq.select(); } },
		{ id: "win", name: T("Fill window"), keys: ["F"], fn: toggleWin }, { id: "fs", name: T("Full screen"), keys: ["Shift+F"], fn: toggleFs },
		{ id: "help", name: T("Keyboard shortcuts"), keys: ["?"], fn: function () { showHelp(); } }
	];
	var FIXED = [["Space", T("Play / pause")], ["← / →", T("Move 1 s (Shift = extend selection)")], ["Delete", T("Delete selection")], ["Backspace", T("While recording: this section again")], ["F4", T("While recording: pause or go on")], ["F3", T("While recording: new section")], ["Esc", T("Clear selection / close")]];
	var FIXEDK = /^(Shift\+)?(Space|ArrowLeft|ArrowRight|Delete|Backspace|Escape|Tab)$/;
	var ownKeys = store("keys") || {}, KMAP = {}, capturing = null;
	function actById(id) { for (var i = 0; i < KEYACTS.length; i++) if (KEYACTS[i].id === id) return KEYACTS[i]; return null; }
	function keysOf(a) { return Array.isArray(ownKeys[a.id]) ? ownKeys[a.id] : a.keys; }
	function rebuildKeys() { KMAP = {}; KEYACTS.forEach(function (a) { keysOf(a).forEach(function (k) { if (!KMAP[k]) KMAP[k] = a; }); }); }
	rebuildKeys();
	function comboOf(e) {
		var k = e.key; if (!k || /^(Shift|Control|Meta|Alt|AltGraph|CapsLock|OS|Dead|Unidentified|Process)$/.test(k)) return null;
		var mod = e.ctrlKey || e.metaKey, p = (mod ? "Mod+" : "") + (e.altKey ? "Alt+" : "");
		if ((mod || e.altKey) && !/^[a-z0-9]$/i.test(k) && e.code) { var m = /^Key([A-Z])$/.exec(e.code) || /^Digit(\d)$/.exec(e.code); if (m) k = m[1]; }   /* Option+L gives "¬" on a Mac */
		if (k === " ") return p + "Space";
		if (k.length === 1) { if (/[a-z]/i.test(k)) return p + (e.shiftKey ? "Shift+" : "") + k.toUpperCase(); return p + k; }
		return p + (e.shiftKey ? "Shift+" : "") + k;
	}
	function keyLabel(k) {
		return String(k).replace("Mod+", MOD).replace("Alt+", isMac ? "⌥" : "Alt+").replace(/Arrow(Left|Right|Up|Down)$/, function (x, d) { return { Left: "←", Right: "→", Up: "↑", Down: "↓" }[d]; }).replace(/^-$/, "−").replace(/PageUp$/, "Page Up").replace(/PageDown$/, "Page Down");
	}
	function kbOf(id) { var a = actById(id), ks = a ? keysOf(a) : []; return ks.length ? keyLabel(ks[0]) : ""; }
	function sameKeys(x, y) { return x.length === y.length && x.every(function (v, i) { return v === y[i]; }); }
	function saveKeys() { KEYACTS.forEach(function (a) { if (ownKeys[a.id] && sameKeys(ownKeys[a.id], a.keys)) delete ownKeys[a.id]; }); store("keys", ownKeys); rebuildKeys(); buildMenus(); }
	function stopCapture() { if (!capturing) return; document.removeEventListener("keydown", onCapture, true); capturing = null; }
	function onCapture(e) {
		if (!capturing) return; if (!capturing.b.isConnected) { stopCapture(); return; }
		var k = e.key; if (/^(Shift|Control|Meta|Alt|AltGraph|CapsLock)$/.test(k)) return;
		e.preventDefault(); e.stopImmediatePropagation(); var id = capturing.id, a = actById(id);
		if (k === "Escape") { stopCapture(); helpRender(); return; }
		if ((k === "Backspace" || k === "Delete") && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) { ownKeys[id] = []; saveKeys(); stopCapture(); helpRender(); toast(T("No key for {what} now", { what: a.name })); return; }
		var c = comboOf(e); if (!c || FIXEDK.test(c) || c === "Mod+W" || c === "Mod+Q" || c === "Mod+Tab") { toast(T("That key is kept for something else. Pick another one.")); return; }
		var moved = [];
		KEYACTS.forEach(function (o) { if (o.id !== id && keysOf(o).indexOf(c) >= 0) { ownKeys[o.id] = keysOf(o).filter(function (x) { return x !== c; }); moved.push(o.name); } });
		ownKeys[id] = [c]; saveKeys(); stopCapture(); helpRender();
		toast(moved.length ? T("{key} now does {what} (it was {old}, which has no key now)", { key: keyLabel(c), what: a.name, old: moved.join(", ") }) : T("{key} now does {what}", { key: keyLabel(c), what: a.name }));
	}
	function helpRender() {
		var pb = $("au-pbody"); if (panel !== "help" || !pb) return;
		var own = Object.keys(ownKeys).length;
		pb.innerHTML = '<div class="au-help-tools"><span class="au-note">' + T("Click a key to change it, then press the new key (Delete = no key, Esc = cancel).") + '</span>' + (own ? '<button type="button" class="au-btn au-btn--sm" data-reset="all">' + T("Reset all keys") + '</button>' : "") + '</div>' + (window.MESKeys && /^en/i.test(document.documentElement.lang || "en") ? MESKeys.tick() : "") + '<div class="au-help">' +
			FIXED.map(function (x) { return '<div class="is-fixed"><span>' + esc(x[1]) + '</span><kbd title="' + esc(T("This key cannot be changed")) + '">' + esc(x[0]) + '</kbd></div>'; }).join("") +
			KEYACTS.map(function (a) {
				var mine = Array.isArray(ownKeys[a.id]), ks = keysOf(a), btns = (ks.length ? ks : [""]).map(function (k) { return '<button type="button" class="au-kbb' + (mine ? " is-own" : "") + '" data-id="' + a.id + '" title="' + esc(T("Change this key")) + '">' + esc(k ? keyLabel(k) : T("no key")) + '</button>'; }).join("");
				return '<div><span>' + esc(a.name) + '</span><span class="au-kb">' + btns + (mine ? '<button type="button" class="au-kbr" data-reset="' + a.id + '" title="' + esc(T("Back to the normal key")) + '" aria-label="' + esc(T("Back to the normal key")) + '">↺</button>' : "") + '</span></div>';
			}).join("") + '</div><div class="au-note">' + T("Scroll sideways with Shift+wheel, a sideways trackpad swipe, the bar under the tracks, the middle mouse button (drag) or Page Up / Page Down. Ctrl+wheel or pinch zooms. Drag a clip by its title bar to move it (also to another track).") + '</div>';
	}
	function showHelp() {
		if (panel === "help") { closePanel(); return; }
		var box = el("div"); openPanel(T("Keyboard shortcuts"), box); panel = "help"; helpRender();
	}
	$("au-pbody").addEventListener("click", function (ev) {
		if (panel !== "help") return;
		var r = ev.target.closest("[data-reset]"); if (r) { if (r.getAttribute("data-reset") === "all") ownKeys = {}; else delete ownKeys[r.getAttribute("data-reset")]; saveKeys(); helpRender(); return; }
		var b = ev.target.closest(".au-kbb"); if (!b) return;
		stopCapture(); root.querySelectorAll(".au-kbb.is-wait").forEach(function (x) { x.classList.remove("is-wait"); });
		b.classList.add("is-wait"); b.textContent = T("Press a key…"); capturing = { b: b, id: b.getAttribute("data-id") }; document.addEventListener("keydown", onCapture, true);
	});


	/* ---------------- recording ---------------- */
	var rec = null;
	// microphone pickers (toolbar, simple mode, recording bar): show which mic the device uses and let people change it (main_js/mic-pick.js)
	var micId = store("mic") || "", micPicks = [];
	function micAudio() { var a = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }; if (micId) a.deviceId = { exact: micId }; return a; }
	function micOpen() {
		return navigator.mediaDevices.getUserMedia({ audio: micAudio() }).catch(function (e) {
			if (micId && e && (e.name === "OverconstrainedError" || e.name === "NotFoundError")) { micSet(""); toast(T("That microphone is not connected: using the device's default one.")); return navigator.mediaDevices.getUserMedia({ audio: micAudio() }); }
			throw e;
		}).then(function (st) { micPicks.forEach(function (p) { p.refresh(); }); return st; });
	}
	function micSet(id) { micId = id || ""; store("mic", micId); micPicks.forEach(function (p) { if (p.value() !== micId) p.set(micId); }); }
	function micSwitch() {
		// switch the microphone in the middle of a recording: the take keeps going on the new mic
		if (!rec || rec.native || rec.ending) return;
		micOpen().then(function (st) { if (!rec || rec.ending) { st.getTracks().forEach(function (t) { t.stop(); }); return; } rec.c.swap(st); }, function (e) { toast(T("No microphone access: {why}", { why: e.message || e.name })); });
	}
	(function () {
		if (window.MESAudioNative && window.MESAudioNative.rec) {   // the phone app records with its own recorder: no picker (also when mic-pick.js is not in the app)
			["au-mic", "aus-mic", "au-recmic"].forEach(function (id) { var el = $(id); if (el) { el.hidden = true; el.style.display = "none"; if (el.parentNode.classList.contains("au-s-mic")) el.parentNode.hidden = true; } });
			return;
		}
		if (!window.MESMicPick) return;
		var words = { def: T("Default: {name}"), dev: T("Device default microphone"), ask: T("Show my microphones…"), mic: T("Microphone {n}"), from: T("Recording from: {name}") };
		["au-mic", "aus-mic", "au-recmic"].forEach(function (id) {
			var el = $(id); if (!el) return;
			micPicks.push(MESMicPick.attach(el, { value: micId, text: words, onChange: function (v) { micSet(v); if (id === "au-recmic") micSwitch(); } }));
		});
	})();
	function toggleRec() { if (rec) return stopRec(); startRec(); }
	/* Recording in sections (rec-sections/sections.js): pause, new section, one section again or deleted. The phone app records natively (keeps going
	   with the screen off); window.MESAudioNative.rec = { start(), stop() -> { buf: ArrayBuffer }, level() -> { db } }: one file per stretch there */
	var recWait = false;
	function startRec() {
		var NR = window.MESAudioNative && window.MESAudioNative.rec, at; if (recWait) return;
		if (!NR && (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)) return toast(T("Recording needs a secure (https) page and a microphone"));
		stopAll(); at = S.sel ? S.sel.a : S.cursor; recWait = true;
		(NR ? MESSections.pieces(NR, { rate: S.sr, decode: function (b) { return decode(b).then(function (ab) { return abToCh(ab)[0]; }); } }) : (actx(), micOpen().then(function (st) { return MESSections.mic(st, { ctx: ctx }); }))).then(function (c) {
			var was = false; $("au-recst").textContent = T("Recording"); recWait = false; rec = { c: c, native: !!NR, at: at };
			$("au-recbar").hidden = false; $("au-rec").setAttribute("aria-pressed", "true"); $("au-empty").hidden = true; simpleSync();
			MESSections.bar($("au-recsec"), c, { fail: function (e) { toast(T("Could not restart: {why}", { why: e.message || e })); }, text: { pause: T("❚❚ Pause"), resume: T("● Go on"), next: T("⚑ New section"), listen: T("▶ Listen"), listenTip: T("Plays what is recorded so far. The recording pauses meanwhile."), redo: T("↺ Section again"), undo: T("Undo"), again: T("Record section {n} again"), del: T("Delete section {n}"), tip: T("Made a mistake? Press ↺: only this section is recorded again."), keys: T("F4 pauses, F3 starts a new section"), list: T("Sections") } });
			(function loopRec() {
				if (!rec || rec.c !== c || c.over) return; $("au-rect").textContent = A.fmtTime(c.secs(), 0); if ($("au-recbar").classList.toggle("is-paused", c.paused) !== was) { was = c.paused; $("au-recst").textContent = was ? T("Paused") : T("Recording"); } if (NR) simpleSync();
				(NR ? (c.paused ? Promise.resolve(null) : NR.level()).then(function (l) { return l && isFinite(l.db) ? l.db : -90; }) : Promise.resolve(c.level() > 0 ? 20 * Math.log10(c.level()) : -90)).then(function (db) { if (!rec) return; var m = $("au-recmeter"), g = m.getContext("2d"), f = Math.max(0, Math.min(1, (db + 60) / 60)); g.fillStyle = "#0b0d11"; g.fillRect(0, 0, m.width, m.height); g.fillStyle = db > -1 ? "#ef4444" : db > -9 ? "#fbbf24" : "#4ade80"; g.fillRect(0, 2, f * m.width, m.height - 4); }).catch(function () {});
				setTimeout(loopRec, NR ? 150 : 60);
			})();
		}).catch(function (e) { recWait = false; toast(T("No microphone access: {why}", { why: e.message || e.name || e })); });
	}
	// Start over: throw away everything recorded so far and keep recording from the same spot. Backspace: only the section that is running
	function redoRec() { if (rec && !rec.ending) rec.c.clear().then(function (y) { if (y) toast(T("Take thrown away. Recording again from the start.")); }).catch(function (e) { toast(T("Could not restart: {why}", { why: e.message || e })); }); }
	function redoSec() { if (rec && !rec.ending) rec.c.redo().catch(function (e) { toast(T("Could not restart: {why}", { why: e.message || e })); }); }
	function stopRec() {
		if (!rec || rec.ending) return; var r = rec, bz = r.native ? busy(T("Saving the recording")) : null; r.ending = true;
		function off() { rec = null; if (bz) bz.done(); $("au-recbar").hidden = true; $("au-rec").setAttribute("aria-pressed", "false"); simpleSync(); }
		r.c.stop().then(function (o) {
			off(); if (!o.pcm.length) { updateEmpty(); return; }
			// every section becomes a clip of its own on one track, with a marker where it starts
			var x = o.pcm, k = S.sr / o.rate; if (k !== 1 && D) x = D.resample(x, o.rate, S.sr); else k = 1;
			var n = o.secs.length, cut = o.secs.map(function (q, i) { return [i ? Math.round(q.from * k) : 0, i === n - 1 ? x.length : Math.min(x.length, Math.round(q.to * k))]; }).filter(function (q) { return q[1] > q[0]; });
			var first = !S.tracks.length, name = T("Recording {time}", { time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) });
			S.tracks.unshift(A.track({ name: name, nch: 1, clips: cut.map(function (q) { return A.clip(r.at + q[0], [n > 1 ? x.slice(q[0], q[1]) : x]); }) }));
			if (n > 1) { cut.forEach(function (q, i) { S.markers.push({ id: A.uid("m"), t: r.at + q[0], name: T("Section {n}", { n: i + 1 }) }); }); S.markers.sort(function (a, b) { return a.t - b.t; }); }
			if (first) { S.name = T("Recording"); zoomFit(); }
			commit(T("Record")); toast(n > 1 ? T("Recorded {len} in {n} sections. Each one is a clip you can move or delete.", { len: fmt(x.length, 1), n: n }) : T("Recorded {len}. Tip: ✨ Remove noise cleans it up.", { len: fmt(x.length, 1) }));
		}).catch(function (e) { off(); updateEmpty(); toast(T("Could not read the recording: {why}", { why: e.message || e })); });
	}

	/* ---------------- simple mode (phones, <= 600px): record / open / trim / clean / compare / save, the full editor one tap away ---------------- */
	var simpleLen = -1, simpleMQ = window.matchMedia ? matchMedia("(max-width: 600px)") : null, simpleOn = false;
	function simpleWanted() { var p = store("simple"); if (window.MESAudioNative) return p !== false; return !!(simpleMQ && simpleMQ.matches) && p !== false; }
	function setSimple(on, save) {
		simpleOn = on; root.classList.toggle("au-simple-on", on); $("au-simple").hidden = !on;
		$("aus-back").hidden = on || !(window.MESAudioNative || (simpleMQ && simpleMQ.matches));
		if (save) store("simple", on); if (on) closePanel(); simpleSync(); setTimeout(draw, 30);
	}
	function simpleSync() {
		if (!simpleOn) return; var has = S.tracks.length > 0; root.classList.toggle("au-s-empty", !has && !rec); $("aus-tone").hidden = has; var pe = projEnd(); if (pe !== simpleLen) { simpleLen = pe; if (has) setTimeout(zoomFit, 40); }
		$("aus-tools").hidden = !has; $("aus-undo").disabled = !H.canUndo(); $("aus-trim").disabled = $("aus-del").disabled = !S.sel;
		var rb = $("aus-rec"); rb.setAttribute("aria-pressed", rec ? "true" : "false");
		$("aus-rect").textContent = rec ? T("Stop") + "  " + A.fmtTime(rec.c.secs(), 0) : (has ? T("Record more") : T("Record"));
		$("aus-play").textContent = playing ? "⏸" : "▶"; $("aus-play").setAttribute("aria-label", playing ? T("Pause") : T("Play"));
		$("aus-hint").textContent = S.sel ? T("Selected {len}. Effects apply to the selection; tap outside it to clear.", { len: fmt(S.sel.b - S.sel.a, 1) }) : T("Drag across the waveform to select a part, then keep it or delete it. Effects apply to everything.");
		var t = playing ? playPos() : S.cursor; $("aus-time").textContent = fmt(t, 1) + " / " + fmt(projEnd(), 1);
	}
	function simpleSave(mode) {
		if (!S.tracks.length) return toast(T("Record or open some audio first")); if (cmp) endCompare(true);
		var f = $("aus-fmt").value; store("sfmt", f); stopAll(); var bz = busy(mode === "share" ? T("Preparing to share") : T("Saving"));
		var o = { f: f, a: 0, b: projEnd(), kbps: f === "mp3" ? 192 : 160, name: S.name || "audio", lufs: "none" };
		makeExport(o, bz).catch(function (e) { if (f !== "m4a") throw e; o.f = "mp3"; o.kbps = 192; return makeExport(o, bz); }).then(function (r) { bz.done(); deliver(r.blob, r.name, mode); })
			.catch(function (e) { bz.done(); toast(T("Could not save: {why}", { why: e.message || e })); });
	}
	(function () {
		if (typeof window.AudioEncoder !== "function") { var mo = $("aus-fmt").querySelector('option[value="m4a"]'); if (mo) mo.remove(); }
		var sf = store("sfmt"); if (sf && $("aus-fmt").querySelector('option[value="' + sf + '"]')) $("aus-fmt").value = sf;
		$("aus-share").hidden = !(window.MESAudioNative || canShareFiles()); if (window.MESAudioNative) $("aus-save").textContent = window.MESAudioNative.saveLabel || T("⬇ Save to Files");
		$("aus-rec").onclick = toggleRec; $("aus-open").onclick = function () { $("au-file").click(); };
		$("aus-play").onclick = function () { togglePlay(); simpleSync(); };
		$("aus-undo").onclick = function () { undo(); simpleSync(); };
		$("aus-trim").onclick = doTrim; $("aus-del").onclick = function () { doDelete(); };
		$("aus-all").onclick = function () { selectAll(); simpleSync(); };
		$("aus-noise").onclick = function () { if (!S.tracks.length) return; applyFx(fxById("noise"), { model: "deepfilter", strength: 100, hum: "auto" }); };
		$("aus-enh").onclick = function () { var fx = fxById("enhance"); applyFx(fx, defaultsOf(fx)); };
		$("aus-loud").onclick = function () { quickFx("loud"); };
		$("aus-fin").onclick = function () { if (S.sel && S.sel.b > S.sel.a) quickFx("fadein"); else quickFade("in"); };
		$("aus-fout").onclick = function () { if (S.sel && S.sel.b > S.sel.a) quickFx("fadeout"); else quickFade("out"); };
		$("aus-save").onclick = function () { simpleSave("save"); }; $("aus-share").onclick = function () { simpleSave("share"); };
		$("aus-tone").onclick = testClip; $("aus-full").onclick = function () { setSimple(false, true); }; $("aus-back").onclick = function () { setSimple(true, true); };
		if (simpleMQ && simpleMQ.addEventListener) simpleMQ.addEventListener("change", function () { setSimple(simpleWanted(), false); });
		setInterval(function () { if (simpleOn && playing) simpleSync(); }, 200);
	})();

	/* ---------------- test clip ---------------- */
	function testClip() {
		var b = busy(T("Loading the test clip"));
		fetch("/audio/sample-speech.mp3").then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(decode).then(function (ab) {
			var x = abToCh(ab)[0], n = x.length, y = new Float32Array(n), s = 7, br = 0, p1 = 0, e = 0, en = 0, nz = new Float32Array(n), i;
			for (i = 0; i < n; i++) { s = (s * 16807) % 2147483647; var w = s / 2147483647 * 2 - 1; br = 0.995 * br + 0.05 * w; p1 = 0.9 * p1 + 0.1 * w; var hum = 0; for (var h = 1; h <= 5; h++) hum += Math.sin(2 * Math.PI * 60 * h * i / S.sr + h) / h; nz[i] = br + 0.3 * p1 + 0.25 * w + 0.4 * hum; e += x[i] * x[i]; en += nz[i] * nz[i]; }
			var g = Math.sqrt(e / en / Math.pow(10, 0.5)); for (i = 0; i < n; i++) y[i] = x[i] + g * nz[i];
			b.done(); addTrackFrom([y], T("Noisy test clip")); S.name = "noisy-test-clip"; zoomFit(); commit(T("Open test clip"));
			toast(T("Speech (LibriVox, public domain) + fan, hiss and 60 Hz hum. Press ✨ Remove noise, then Preview and switch A / B."));
		}).catch(function (e) { b.done(); toast(T("Could not load the test clip: {why}", { why: e.message })); });
	}

	/* ---------------- export ---------------- */
	function download(blob, name) { var a = document.createElement("a"), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 30000); }
	var EX_LS = store("export") || { fmt: "mp3", bits: "16", kbps: "192", rate: "same", ch: "auto", range: "all", lufs: "none" };
	function openExport() {
		if (!S.tracks.length) return toast(T("Open or record some audio first")); if (cmp) endCompare(true); panel = "export";
		var box = el("div", { class: "au-pb" }); box.style.padding = "0";
		var aac = typeof window.AudioEncoder === "function";
		box.innerHTML = '<label class="au-f"><span>' + T("Format") + '</span><select id="ex-fmt"><option value="mp3">MP3</option><option value="wav">WAV</option><option value="m4a"' + (aac ? "" : " disabled") + '>M4A (AAC)' + (aac ? "" : " – " + T("not in this browser")) + '</option></select></label>' +
			'<label class="au-f" id="ex-bitsw"><span>' + T("WAV depth") + '</span><select id="ex-bits"><option value="16">16-bit</option><option value="24">24-bit</option><option value="32">' + T("32-bit float") + '</option></select></label>' +
			'<label class="au-f" id="ex-kbpsw"><span>' + T("Bitrate") + '</span><select id="ex-kbps"><option value="64">' + T("64 kbps (speech, small)") + '</option><option value="96">96 kbps</option><option value="128">128 kbps</option><option value="192">192 kbps</option><option value="256">256 kbps</option><option value="320">' + T("320 kbps (MP3 best)") + '</option></select></label>' +
			'<label class="au-f"><span>' + T("Sample rate") + '</span><select id="ex-rate"><option value="same">' + T("Project ({rate} Hz)", { rate: S.sr }) + '</option><option value="44100">44,100 Hz</option><option value="48000">48,000 Hz</option><option value="22050">22,050 Hz</option></select></label>' +
			'<label class="au-f"><span>' + T("Channels") + '</span><select id="ex-ch"><option value="auto">' + T("Automatic") + '</option><option value="1">' + T("Mono") + '</option><option value="2">' + T("Stereo") + '</option></select></label>' +
			'<label class="au-f"><span>' + T("Range") + '</span><select id="ex-range"><option value="all">' + T("Whole project") + '</option><option value="sel"' + (S.sel ? "" : " disabled") + '>' + T("Selection only") + '</option></select></label>' +
			'<label class="au-f"><span>' + T("Loudness on export") + '</span><select id="ex-lufs"><option value="none">' + T("Leave as it is") + '</option><option value="-14">' + T("−14 LUFS, −1 dBTP (YouTube, Spotify)") + '</option><option value="-16">' + T("−16 LUFS, −1 dBTP (podcasts)") + '</option><option value="-23">' + T("−23 LUFS, −1 dBTP (broadcast)") + '</option></select></label>' +
			'<label class="au-f"><span>' + T("File name") + '</span><input type="text" id="ex-name" spellcheck="false"></label>' +
			'<div class="au-row"><button type="button" class="au-btn au-btn--primary" id="ex-go">' + T("⬇ Export") + '</button> ' + '<label class="mes-tp" title="' + esc(T("While this runs, the browser tab shows the percent done and the time left, so you can work in other tabs. Remembered for every MES tool.")) + '"><input type="checkbox" class="mes-tp-ck"' + (!window.MESTabProgress || window.MESTabProgress.enabled() ? " checked" : "") + '> ' + T("Show progress in the browser tab") + '</label>' + '</div><div class="au-note" id="ex-note">' + T("Muted tracks are left out; track volume and pan are applied. Encoding happens in this browser.") + '</div>';
		openPanel(T("Export"), box);
		["fmt", "bits", "kbps", "rate", "ch", "range", "lufs"].forEach(function (k) { var s = $("ex-" + k); if (EX_LS[k] && s.querySelector('option[value="' + EX_LS[k] + '"]:not([disabled])')) s.value = EX_LS[k]; s.onchange = function () { EX_LS[k] = s.value; store("export", EX_LS); vis(); }; });
		$("ex-name").value = S.name || "audio";
		function vis() { var f = $("ex-fmt").value; $("ex-bitsw").hidden = f !== "wav"; $("ex-kbpsw").hidden = f === "wav"; }
		vis(); $("ex-go").onclick = doExport;
	}
	function doExport() {
		var f = $("ex-fmt").value, a = $("ex-range").value === "sel" && S.sel ? S.sel.a : 0, b = $("ex-range").value === "sel" && S.sel ? S.sel.b : projEnd();
		var nch = $("ex-ch").value === "auto" ? null : +$("ex-ch").value;
		var rate = $("ex-rate").value === "same" ? S.sr : +$("ex-rate").value;
		stopAll(); var bz = busy(T("Exporting"));
		makeExport({ f: f, a: a, b: b, nch: nch, rate: rate, name: $("ex-name").value || "audio", lufs: $("ex-lufs").value, bits: +$("ex-bits").value, kbps: +$("ex-kbps").value }, bz).then(function (r) {
			bz.done(); deliver(r.blob, r.name, "save");
		}).catch(function (e) { bz.done(); toast(T("Export failed: {why}", { why: e.message || e })); });
	}
	/* mix + encode; o = { f: wav | mp3 | m4a, a, b, nch (null = automatic), rate, name, lufs ("none" or a target), bits, kbps } */
	function makeExport(o, bz) {
		var f = o.f, rate = o.rate || S.sr, nch = o.nch || (S.tracks.some(function (t) { return !t.mute && (t.nch === 2 || Math.abs(t.pan) > 0.01); }) ? 2 : 1);
		if (f === "mp3") rate = A.mp3Rate(rate);
		return tick().then(function () {
			var mix = A.mix(S.tracks, o.a || 0, o.b == null ? projEnd() : o.b, nch);
			if (o.lufs && o.lufs !== "none") { bz.set(0.1, "Setting loudness"); mix = A.loudnessNormalize(mix, S.sr, +o.lufs, -1).ch; }
			if (rate !== S.sr && D) mix = mix.map(function (c) { return D.resample(c, S.sr, rate); });
			if (f === "wav") return new Blob([A.wav(mix, rate, o.bits || 16)], { type: "audio/wav" });
			if (f === "mp3") return encMp3(mix, rate, o.kbps || 192, bz);
			return encM4a(mix, rate, o.kbps || 192, bz);
		}).then(function (blob) { return { blob: blob, name: A.fileName(o.name || "audio", f) }; });
	}
	/* hand a finished file to the person: the app's native save / share (window.MESAudioNative), the Web Share sheet, or a download */
	function canShareFiles() { try { return !!(navigator.canShare && navigator.canShare({ files: [new File([new Uint8Array(1)], "a.m4a", { type: "audio/mp4" })] })); } catch (e) { return false; } }
	function deliver(blob, name, mode) {
		var N = window.MESAudioNative, mb = (blob.size / 1048576).toFixed(1) + " MB";
		if (N && N.save) return N.save(blob, name, mode).then(function (r) { toast(r && r.msg ? r.msg : T("Saved {name} ({size})", { name: name, size: mb })); }).catch(function (e) { if (!/cancel/i.test(e && e.message || "")) toast(T("Could not save: {why}", { why: e.message || e })); });
		if (mode === "share" && canShareFiles()) {
			var file = new File([blob], name, { type: blob.type || "application/octet-stream" });
			return navigator.share({ files: [file], title: name }).catch(function (e) { if (e && e.name !== "AbortError") { download(blob, name); toast(T("Saved {name} ({size})", { name: name, size: mb })); } });
		}
		download(blob, name); toast(T("Saved {name} ({size})", { name: name, size: mb }));
	}
	function encMp3(ch, rate, kbps, bz) {
		return (window.lamejs ? Promise.resolve() : loadScript(LAME)).then(function () {
			var enc = new window.lamejs.Mp3Encoder(ch.length, rate, kbps), out = [], BLK = 1152 * 40, n = ch[0].length, i = 0;
			return new Promise(function (res, rej) {
				function step() {
					if (bz.signal.aborted) return rej(new Error("Cancelled"));
					var e = Math.min(n, i + BLK * 8);
					for (; i < e; i += BLK) { var j = Math.min(n, i + BLK), l = A.toInt16(ch[0], i, j), r = ch.length > 1 ? A.toInt16(ch[1], i, j) : null, m = r ? enc.encodeBuffer(l, r) : enc.encodeBuffer(l); if (m.length) out.push(new Uint8Array(m)); }
					bz.set(i / n, "Encoding MP3");
					if (i < n) return setTimeout(step, 0);
					var f = enc.flush(); if (f.length) out.push(new Uint8Array(f)); res(new Blob(out, { type: "audio/mpeg" }));
				}
				step();
			});
		});
	}
	function encM4a(ch, rate, kbps, bz) {
		return (window.Mp4Muxer ? Promise.resolve() : loadScript(MUXER)).then(function () {
			var cfg = { codec: "mp4a.40.2", sampleRate: rate, numberOfChannels: ch.length, bitrate: Math.min(320, Math.max(64, kbps)) * 1000 };
			return AudioEncoder.isConfigSupported(cfg).then(function (s) {
				if (!s.supported) throw new Error(T("this browser has no AAC encoder at {rate} Hz; try WAV or MP3", { rate: rate }));
				var M = window.Mp4Muxer, target = new M.ArrayBufferTarget(), mux = new M.Muxer({ target: target, audio: { codec: "aac", numberOfChannels: ch.length, sampleRate: rate }, fastStart: "in-memory" }), err = null;
				var enc = new AudioEncoder({ output: function (c, m) { mux.addAudioChunk(c, m); }, error: function (e) { err = e; } });
				enc.configure(cfg); var n = ch[0].length, B = 4096 * 4, i = 0;
				return new Promise(function (res, rej) {
					function step() {
						if (err) return rej(err); if (bz.signal.aborted) return rej(new Error("Cancelled"));
						var e2 = Math.min(n, i + B * 16);
						for (; i < e2; i += B) { var j = Math.min(n, i + B), len = j - i, buf = new Float32Array(len * ch.length); ch.forEach(function (c, k) { buf.set(c.subarray(i, j), k * len); }); var ad = new AudioData({ format: "f32-planar", sampleRate: rate, numberOfFrames: len, numberOfChannels: ch.length, timestamp: Math.round(i / rate * 1e6), data: buf }); enc.encode(ad); ad.close(); }
						bz.set(i / n, "Encoding AAC");
						if (i < n) return setTimeout(step, 0);
						enc.flush().then(function () { mux.finalize(); res(new Blob([target.buffer], { type: "audio/mp4" })); }, rej);
					}
					step();
				});
			});
		});
	}

	/* ---------------- autosave (IndexedDB) ---------------- */
	var DB = null, saveT = null;
	/* every tab (and every window of the desktop app) keeps its own session, so two open editors do not overwrite each other. The key holds the
	   time it began; a lock that lives as long as the tab tells which sessions are still in use. Older version: one key, "auto". */
	var SKEY = "auto", LK = navigator.locks, oldKeys = [];
	if (LK && LK.request) { SKEY = "auto:" + Date.now() + ":" + Math.random().toString(36).slice(2, 8); LK.request("mes-audio:" + SKEY, function () { return new Promise(function () { }); }).catch(function () { }); }
	function keyTime(k) { return +String(k).split(":")[1] || 0; }
	/* sessions nobody has open any more, newest first */
	function leftSessions() {
		return Promise.all([idb("readonly", function (s) { return s.getAllKeys(); }), LK && LK.query ? LK.query() : null]).then(function (r) {
			var held = r[1] ? (r[1].held || []).map(function (l) { return l.name; }) : [];
			return (r[0] || []).filter(function (k) { return /^auto(:|$)/.test(k) && k !== SKEY && held.indexOf("mes-audio:" + k) < 0; }).sort(function (a, b) { return keyTime(b) - keyTime(a); });
		});
	}
	function dropSession(k) { return idb("readwrite", function (s) { return s.delete(k); }).catch(function () { }); }
	function db() { return DB = DB || new Promise(function (res, rej) { if (!window.indexedDB) return rej(new Error("no IndexedDB")); var r = indexedDB.open("mes-audio", 1); r.onupgradeneeded = function () { r.result.createObjectStore("kv"); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
	function idb(mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var tx = d.transaction("kv", mode), st = tx.objectStore("kv"), q = fn(st); tx.oncomplete = function () { res(q && q.result); }; tx.onerror = function () { rej(tx.error); }; }); }); }
	function schedSave() { clearTimeout(saveT); saveT = setTimeout(save, 2500); }
	function save() {
		if (!S.tracks.length) return dropSession(SKEY);
		var data = { v: 1, t: Date.now(), link: linkInfo(), sr: S.sr, name: S.name, markers: S.markers, tracks: S.tracks.map(function (t) { return { id: t.id, name: t.name, nch: t.nch, gain: t.gain, pan: t.pan, mute: t.mute, solo: t.solo, clips: t.clips.map(function (c) { return { id: c.id, start: c.start, ch: c.ch }; }) }; }) };
		return idb("readwrite", function (s) { return s.put(data, SKEY); }).then(function () { dirty = false; oldKeys.splice(0).forEach(dropSession); return leftSessions().then(function (l) { l.slice(2).forEach(dropSession); }); }).catch(function (e) { toast(T("Could not autosave ({why})", { why: e && e.name || T("storage full?") })); });
	}
	function offerRestore() {
		var key = "auto";
		(SKEY === "auto" ? Promise.resolve([SKEY]) : leftSessions()).then(function (l) { key = l[0]; return key ? idb("readonly", function (s) { return s.get(key); }) : null; }).then(function (d) {
			if (!d || !d.tracks || !d.tracks.length || S.tracks.length) return;
			var len = d.tracks.reduce(function (m, t) { return Math.max(m, t.clips.reduce(function (mm, c) { return Math.max(mm, c.start + c.ch[0].length); }, 0)); }, 0), ago = Math.round((Date.now() - d.t) / 60000);
			var box = $("au-restore"); box.hidden = false; box.innerHTML = '<button type="button" class="au-btn">' + T("↺ Restore last session") + '</button> <span class="au-note">' + esc(d.name || T("Untitled")) + " · " + T(d.tracks.length > 1 ? "{n} tracks" : "{n} track", { n: d.tracks.length }) + " · " + A.fmtTime(len / d.sr, 0) + " · " + (ago < 1 ? T("saved just now") : ago < 120 ? T("saved {n} min ago", { n: ago }) : T("saved {n} h ago", { n: Math.round(ago / 60) })) + ' </span><button type="button" class="au-btn au-btn--sm" title="' + esc(T("Delete the saved session")) + '">' + T("Forget") + '</button>';
			var bs = box.querySelectorAll("button");
			bs[0].onclick = function () { S.sr = d.sr; S.name = d.name || ""; S.markers = d.markers || []; S.tracks = d.tracks.map(function (t) { return A.track(t); }); H = new A.History(1.5e9); H.push(T("Restore"), snap()); box.hidden = true; aSaved = -1; if (key !== SKEY) oldKeys.push(key); var lk = d.link; if (lk === undefined && key === "auto") { try { lk = JSON.parse(localStorage.getItem(ACKEY) || "null"); } catch (e) { /* ignore */ } } relink(lk); afterChange(); if (!restorePos()) zoomFit(); schedSave(); toast(T("Session restored")); };
			bs[1].onclick = function () { dropSession(key); box.hidden = true; };
		}).catch(function () {});
	}
	window.addEventListener("beforeunload", function () { if (dirty) save(); });

	/* ---------------- project file + AutoSave (2026-12-15) ----------------
	   File > Save project (.mesaudio) / Ctrl+S: the whole project (tracks, clips, markers, the sound itself as Float32) in one file that
	   reopens editable. Through cloud-files.js (MESCloud): the AutoSave switch keeps it saved to a file on this computer (e.g. in the
	   OneDrive folder) or a cloud account a few seconds after each change, with the same conflict check as /excel. The browser copy
	   (IndexedDB above) stays as it was. Big projects make big files: ~23 MB a minute of stereo. */
	var adoc = { name: "" }, aRev = 0, aSaved = 0, ACKEY = "mes-audio:cloud";
	function projChanged() { aRev++; if (cloud && cloud.linked(adoc)) cloud.changed(adoc); else if (cloud) cloud.refresh(); }
	function projName() { return ((S.name || "audio").replace(/[\\/:*?"<>|]+/g, "-").replace(/(\.mesaudio)+$/i, "")) + ".mesaudio"; }
	/* where this project is kept: saved with the session, so only a restored session gets its file back. (Until 2026-12-24 every start took over the
	   last file, and another sound opened then was saved over that project.) */
	function linkInfo() { var l = cloud && cloud.link(adoc); return l ? { p: l.p, ref: l.p === "file" ? null : l.ref, hid: l.hid || null, name: l.name, ver: l.ver, dir: l.dir } : null; }
	function aKeep() { try { localStorage.removeItem(ACKEY); } catch (e) { /* ignore */ } if (S.tracks.length) schedSave(); }
	function openProject(u8, name) {
		var o; try { o = A.unpackProject(u8); } catch (e) { toast(e.message); return null; }
		if (S.tracks.length && dirty && !(cloud && cloud.linked(adoc)) && !confirm(T("Replace the project that is open now? (Undo can bring it back)"))) return null;
		stopAll(); S.sr = o.sr; S.name = o.name || String(name || "").replace(/\.mesaudio$/i, ""); S.markers = o.markers; S.tracks = o.tracks; S.sel = null; S.selT = []; S.cursor = 0;
		H.push(T("Open {name}", { name: name }), snap()); afterChange(); zoomFit(); schedSave();
		adoc = { name: name }; aSaved = aRev;
		return adoc;
	}
	var cloud = window.MESCloud && $("au-export") ? window.MESCloud.attach({
		app: "audio", folder: "MES Apps/Audio", what: "audio project", title: "Audio", defExt: "mesaudio", btnClass: "au-ib", before: $("au-export"), replaces: true,
		toast: function (m) { toast(m); },
		exts: [".mesaudio"], accept: [{ description: "MES Audio project", accept: { "application/octet-stream": [".mesaudio"] } }],
		doc: function () { return S.tracks.length || adoc.__mcl ? adoc : null; },
		name: function (d) { return d.name || projName(); },
		writeName: function (n) { return /\.mesaudio$/i.test(n || "") ? n : String(n || "audio").replace(/\.[A-Za-z0-9]{1,8}$/, "") + ".mesaudio"; },
		bytes: function (d) { d.__try = aRev; return Promise.resolve(A.packProject(S)); },
		open: function (u8, name) { var d = openProject(u8, name); if (d) setTimeout(aKeep, 0); return d; },
		dirty: function () { return aRev !== aSaved; },
		markDirty: function () { aSaved = -1; },
		saved: function (d, name) { d.name = name; aSaved = d.__try != null ? d.__try : aRev; aKeep(); },
		busy: function () { return !!rec || !!document.querySelector(".au-busy"); }
	}) : null;
	function relink(k) {
		if (!k || !cloud) return;
		function put(ref) { adoc = { name: k.name, __mcl: { p: k.p, ref: ref, name: k.name, ver: k.ver, at: Date.now(), hid: k.hid || undefined, dir: k.dir } }; if (ref && ref.deskPath) adoc.deskPath = ref.deskPath; aSaved = -1; cloud.refresh(); }
		if (k.p !== "file") return put(k.ref);
		if (!k.hid || !window.indexedDB) return;
		var q = indexedDB.open("mes-cloud", 1); q.onupgradeneeded = function () { q.result.createObjectStore("h"); };
		q.onsuccess = function () { try { var r = q.result.transaction("h").objectStore("h").get(k.hid); r.onsuccess = function () { if (r.result) { r.result.__mclId = k.hid; put(r.result); } }; } catch (e) { /* ignore */ } };
	}
	function saveProjectNow() {
		if (!S.tracks.length) { toast(T("Nothing to save yet")); return; }
		if (cloud && cloud.save(adoc)) return;
		if (cloud && window.showSaveFilePicker) { cloud.keep(); return; }
		var b = new Blob([A.packProject(S)], { type: "application/octet-stream" }), a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = projName(); document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
		aSaved = aRev; toast(T("Project downloaded. This browser can't keep writing into a file, so each save is a new download."));
	}

	/* ---------------- menus + command search ---------------- */
	var CMDS = [
		{ m: "File", name: T("Open audio or video…"), kid: "open", fn: function () { $("au-file").click(); } },
		{ m: "File", name: T("Record from microphone"), kid: "rec", fn: toggleRec },
		{ m: "File", name: T("Export…"), kid: "export", fn: openExport },
		{ m: "File", name: T("Save project (.mesaudio)"), kid: "saveproj", keys: "save project file autosave", fn: saveProjectNow },
		{ m: "File", name: T("Open a project file…"), keys: "open project mesaudio", fn: function () { $("au-file").click(); } },
		{ m: "File", name: T("Export markers as labels (.txt)"), fn: exportLabels },
		{ m: "File", name: T("Add a sound effect (thunder, rain, whoosh …)…"), keys: "sound effect sfx thunder rain wind whoosh impact explosion fire sparkle riser heartbeat lightning storm", fn: openSfx },
		{ m: "File", name: T("Find free sounds and music (Openverse)…"), keys: "openverse sound effects music free library", fn: openSounds },
		{ m: "File", name: T("Load the noisy test clip"), fn: testClip },
		{ m: "File", name: T("Screen Recorder (record screen, camera, voice)…"), fn: function () { window.open("/record", "_blank", "noopener"); } },
		{ m: "File", name: T("New project (clear everything)"), fn: function () { if (S.tracks.length && !confirm(T("Clear the whole project? (Undo can bring it back)"))) return; stopAll(); S.tracks = []; S.markers = []; S.sel = null; S.selT = []; S.cursor = 0; S.name = ""; adoc = { name: "" }; commit(T("New project")); } },
		{ m: "Edit", name: T("Undo"), kid: "undo", fn: undo }, { m: "Edit", name: T("Redo"), kid: "redo", fn: redo }, { sep: "Edit" },
		{ m: "Edit", name: T("Cut"), kid: "cut", fn: doCut }, { m: "Edit", name: T("Copy"), kid: "copy", fn: doCopy }, { m: "Edit", name: T("Paste"), kid: "paste", fn: doPaste },
		{ m: "Edit", name: T("Delete"), kb: "Del", keys: "remove", fn: function () { doDelete(); } }, { m: "Edit", name: T("Silence selection"), kid: "silence", keys: "mute", fn: doSilence },
		{ m: "Edit", name: T("Trim to selection"), kid: "trim", keys: "crop keep", fn: doTrim }, { m: "Edit", name: T("Split at cursor / selection"), kid: "split", keys: "cut clip", fn: doSplit },
		{ m: "Edit", name: T("Insert silence…"), fn: doInsertSilence }, { m: "Edit", name: T("Duplicate selection to a new track"), kid: "dup", fn: doDuplicate }, { sep: "Edit" },
		{ m: "Edit", name: T("Select all"), kid: "selall", fn: selectAll }, { m: "Edit", name: T("Clear selection"), kb: "Esc", fn: function () { S.sel = null; afterSel(); } },
		{ m: "Edit", name: T("Add track"), fn: addTrack }, { m: "Edit", name: T("Add marker"), kid: "marker", fn: addMarker }, { m: "Edit", name: T("Markers…"), fn: openMarkers },
		{ m: "Effects", name: T("Effects list…"), kid: "fx", fn: openFxList }
	].concat(EFFECTS.map(function (fx) { return { m: "Effects", name: fx.icon + " " + fx.name, keys: fx.keys, kid: fx.id === "noise" ? "noise" : "", fn: function () { openFx(fx.id); } }; })).concat([
		{ m: "View", name: T("Zoom in"), kid: "zoomin", fn: function () { zoomAt(2, W / 2); } }, { m: "View", name: T("Zoom out"), kid: "zoomout", fn: function () { zoomAt(0.5, W / 2); } },
		{ m: "View", name: T("Fit project"), kid: "fit", fn: zoomFit }, { m: "View", name: T("Zoom to selection"), kid: "zoomsel", fn: zoomSel },
		{ m: "View", name: T("Spectrogram on / off"), kid: "spec", fn: function () { S.spec = !S.spec; store("spec", S.spec); draw(); } },
		{ m: "View", name: T("Taller tracks"), keys: "track height bigger resize", fn: function () { setLaneH(S.laneH + 30, true); } }, { m: "View", name: T("Shorter tracks"), keys: "track height smaller resize", fn: function () { setLaneH(S.laneH - 30, true); } },
		{ m: "View", name: T("Fill window"), kid: "win", fn: toggleWin }, { m: "View", name: T("Full screen"), kid: "fs", fn: toggleFs },
		{ m: "Help", name: T("Keyboard shortcuts"), kid: "help", fn: showHelp }, { m: "Help", name: T("About the noise removal"), fn: function () { openPanel(T("About the noise removal"), '<div class="au-note">' + DN.models.filter(function (m) { return !NOAI || m.id === "spectral"; }).map(function (m) { return "<p><b>" + esc(m.name) + "</b> · " + esc(m.licence) + " · " + esc(m.size) + "<br>" + esc(m.note) + "</p>"; }).join("") + (NOAI ? "" : "<p>" + T("Everything runs on this device; nothing is uploaded. DeepFilterNet runs on the processor with WebAssembly (one thread).") + "</p>") + "</div>"); panel = "about"; } }
	]);
	function buildMenus() {
		var bar = $("au-menus"); bar.innerHTML = "";
		["File", "Edit", "Effects", "View", "Help"].forEach(function (m) {
			var wrap = el("div", { class: "au-menu" }), b = el("button", { type: "button", "aria-haspopup": "true", "aria-expanded": "false" }, esc(T(m))), list = el("div", { class: "au-mlist", role: "menu" }); list.hidden = true;
			CMDS.forEach(function (c) { if (c.sep === m) { list.appendChild(el("hr")); return; } if (c.m !== m) return; var it = el("button", { type: "button", role: "menuitem" }, "<span>" + esc(c.name) + "</span><kbd>" + esc(c.kid ? kbOf(c.kid) : c.kb || "") + "</kbd>"); it.onclick = function () { closeMenus(); c.fn(); }; list.appendChild(it); });
			b.onclick = function (e) { e.stopPropagation(); var open = list.hidden; closeMenus(); list.hidden = !open; b.setAttribute("aria-expanded", open); if (open) { var f = list.querySelector("button"); if (f) f.focus(); } };
			list.addEventListener("keydown", function (e) { var items = Array.prototype.slice.call(list.querySelectorAll("button")), i = items.indexOf(document.activeElement); if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length].focus(); } if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); } if (e.key === "Escape") { closeMenus(); b.focus(); } });
			wrap.appendChild(b); wrap.appendChild(list); bar.appendChild(wrap);
		});
	}
	function closeMenus() { root.querySelectorAll(".au-mlist").forEach(function (l) { l.hidden = true; }); root.querySelectorAll(".au-menu > button").forEach(function (b) { b.setAttribute("aria-expanded", "false"); }); }
	document.addEventListener("click", function (e) { if (!e.target.closest(".au-menu")) closeMenus(); if (!e.target.closest(".au-search")) $("au-sres").hidden = true; });
	var sq = $("au-search"), sres = $("au-sres"), sIdx = 0, sList = [];
	function searchRender() {
		sList = A.match(CMDS.filter(function (c) { return c.name; }).map(function (c) { return { name: c.name.replace(/^\S+ (?=[A-Z])/, function (x) { return /[A-Za-z]/.test(x[0]) ? x : x; }), keys: (c.keys || "") + " " + c.m, c: c }; }), sq.value).slice(0, 12);
		sres.innerHTML = ""; sIdx = Math.min(sIdx, sList.length - 1);
		sList.forEach(function (it, i) { var b = el("button", { type: "button", role: "option", "aria-selected": i === sIdx }, "<span>" + esc(it.c.name) + ' <small style="opacity:.6">' + esc(T(it.c.m)) + "</small></span><kbd>" + esc(it.c.kid ? kbOf(it.c.kid) : it.c.kb || "") + "</kbd>"); b.onclick = function () { runSearch(i); }; sres.appendChild(b); });
		sres.hidden = !sList.length;
	}
	function runSearch(i) { var it = sList[i]; if (!it) return; sres.hidden = true; sq.value = ""; sq.blur(); it.c.fn(); }
	sq.addEventListener("input", function () { sIdx = 0; searchRender(); }); sq.addEventListener("focus", searchRender);
	sq.addEventListener("keydown", function (e) { if (e.key === "ArrowDown") { e.preventDefault(); sIdx = Math.min(sList.length - 1, sIdx + 1); searchRender(); } else if (e.key === "ArrowUp") { e.preventDefault(); sIdx = Math.max(0, sIdx - 1); searchRender(); } else if (e.key === "Enter") { e.preventDefault(); runSearch(sIdx); } else if (e.key === "Escape") { sres.hidden = true; sq.blur(); } });

	/* ---------------- fill window / full screen ---------------- */
	function toggleWin() { var on = !root.classList.contains("au-win"); if (document.fullscreenElement) document.exitFullscreen(); root.classList.toggle("au-win", on); document.body.classList.toggle("au-noscroll", on); var wb = $("au-winbtn"); wb.setAttribute("aria-pressed", on); wb.title = on ? T("Back to the normal page (F)") : T("Fill the browser window (F)"); wb.innerHTML = (on ? "✕" : "⤢") + ' <span class="au-txt">&nbsp;' + (on ? T("Exit window") : T("Fill window")) + "</span>"; setTimeout(draw, 30); }
	function toggleFs() { if (document.fullscreenElement) return document.exitFullscreen(); if (root.requestFullscreen) root.requestFullscreen().then(function () { setTimeout(draw, 60); }).catch(function () { toggleWin(); }); else toggleWin(); }
	document.addEventListener("fullscreenchange", function () { setTimeout(draw, 60); });

	/* ---------------- keyboard ---------------- */
	document.addEventListener("keydown", function (e) {
		if (!root.isConnected || capturing) return; var tg = e.target, typing = tg && (tg.tagName === "INPUT" && !/range|checkbox|button/.test(tg.type) || tg.tagName === "TEXTAREA" || tg.tagName === "SELECT" || tg.isContentEditable);
		var inEditor = root.contains(tg) || tg === document.body || root.classList.contains("au-win");
		var mod = e.ctrlKey || e.metaKey, k = e.key, combo = comboOf(e), a = combo ? KMAP[combo] : null;
		if (a && a.id === "search") { if (!inEditor && !root.contains(document.activeElement)) return; e.preventDefault(); a.fn(); return; }
		/* undo / redo work everywhere in the editor except while typing text (also right after choosing a menu option or moving a slider) */
		var textEntry = tg && ((tg.tagName === "INPUT" && /^(text|search|number|email|url|tel|password)$/i.test(tg.type || "text")) || tg.tagName === "TEXTAREA" || tg.isContentEditable);
		if (a && a.any) { if (textEntry || !inEditor) return; e.preventDefault(); a.fn(); return; }
		if (typing || !inEditor) return;
		if (k === " ") { e.preventDefault(); togglePlay(); return; }
		if (!mod && !e.altKey) {
			switch (k) {
				case "Delete": case "Backspace": e.preventDefault(); if (rec && k === "Backspace") redoSec(); else doDelete(); return;
				case "Escape": if (root.classList.contains("au-win") && !S.sel && !panel) toggleWin(); else if (panel) closePanel(); else { S.sel = null; afterSel(); } return;
				case "ArrowRight": case "ArrowLeft": e.preventDefault(); var d = (k === "ArrowRight" ? 1 : -1) * S.sr;
					if (e.shiftKey) { var a0 = S.sel ? S.sel.a : S.cursor, b0 = S.sel ? S.sel.b : S.cursor; b0 = Math.max(a0, b0 + d); S.sel = b0 > a0 ? { a: a0, b: b0 } : null; if (!S.selT.length) S.selT = S.tracks.map(function (t) { return t.id; }); afterSel(); }
					else { setCursor(Math.max(0, (playing ? playPos() : S.cursor) + d)); if (playing) playFrom(S.cursor); } return;
			}
		}
		if (a) { e.preventDefault(); a.fn(); }
	});

	/* ---------------- "What do you want to do?" tasks + the quick bar of common jobs (so nobody has to hunt in the menus) ---------------- */
	var task = null;
	function quickFx(id) { var fx = fxById(id); if (fx) applyFx(fx, defaultsOf(fx)); }
	/* fade the first / last few seconds in one click (2 s in, 3 s out, never more than a third of the audio) */
	function quickFade(dir) {
		var end = projEnd(); if (!end) return; var len = Math.min(Math.round((dir === "in" ? 2 : 3) * S.sr), Math.floor(end / 3)); if (len < 1) return;
		S.sel = dir === "in" ? { a: 0, b: len } : { a: end - len, b: end }; S.selT = S.tracks.map(function (t) { return t.id; });
		quickFx(dir === "in" ? "fadein" : "fadeout");
	}
	function runTask() {
		var t = task; task = null; if (!t || !S.tracks.length) return;
		if (t === "clean") openFx("enhance");
		else if (t === "loud") openFx("loud");
		else if (t === "mp3") { EX_LS.fmt = "mp3"; store("export", EX_LS); openExport(); }
		else if (t === "cut") toast(T("Drag across the waveform to pick a part, then press Delete or Keep only this in the bar above the tracks."));
	}
	Array.prototype.forEach.call(document.querySelectorAll("#au-tasks [data-task]"), function (b) {
		b.onclick = function () { var t = b.getAttribute("data-task"); if (t === "rec") { task = null; toggleRec(); return; } task = t; $("au-file").click(); };
	});
	function qbarSync() {
		var q = $("au-qbar"); if (!q) return; var has = S.tracks.length > 0 && !rec; q.hidden = !has; if (!has) return;
		var h, sel = S.sel && S.sel.b > S.sel.a;
		function b(act, label, cls, tip) { return '<button type="button" class="au-btn' + (cls ? " " + cls : "") + '" data-q="' + act + '"' + (tip ? ' title="' + esc(tip) + '"' : "") + ">" + esc(label) + "</button>"; }
		if (sel) {
			h = '<span class="au-q-l">' + T("<b>Selected</b> {len}:", { len: esc(fmt(S.sel.b - S.sel.a, 2)) }) + "</span>" +
				b("play", T("▶ Play it")) + b("del", T("🗑 Delete"), "", T("Delete the selection (Delete)")) + b("trim", T("✂ Keep only this"), "", T("Delete everything outside the selection")) +
				b("sil", T("🔇 Silence")) + b("fin", T("◢ Fade in")) + b("fout", T("◣ Fade out")) + b("gain", T("🔊 Louder / quieter")) + b("noise", T("✨ Clean this part"), "au-btn--magic") +
				b("clear", T("✕ Clear selection"), "au-q-x");
		} else {
			h = '<span class="au-q-l">' + esc(T("Tip: drag across the waveform to pick a part to delete, keep, fade or change.")) + "</span>" +
				b("noise", T("✨ Remove noise"), "au-btn--magic") + b("loud", T("📏 Make louder"), "", T("Set a normal loudness for the whole recording")) +
				b("fstart", T("◢ Fade in the start")) + b("fend", T("◣ Fade out the end")) + b("export", T("⬇ Save as MP3 / WAV"), "au-btn--primary au-q-x");
		}
		if (q.innerHTML !== h) q.innerHTML = h;
	}
	$("au-qbar").addEventListener("click", function (e) {
		var t = e.target.closest ? e.target.closest("[data-q]") : null; if (!t) return; var k = t.getAttribute("data-q");
		if (k === "play") { if (S.sel) playFrom(S.sel.a, S.sel.b); }
		else if (k === "del") doDelete(); else if (k === "trim") doTrim(); else if (k === "sil") doSilence();
		else if (k === "fin") quickFx("fadein"); else if (k === "fout") quickFx("fadeout");
		else if (k === "gain") openFx("gain"); else if (k === "noise") openFx("noise"); else if (k === "loud") openFx("loud");
		else if (k === "fstart") quickFade("in"); else if (k === "fend") quickFade("out");
		else if (k === "export") openExport();
		else if (k === "clear") { S.sel = null; afterSel(); }
	});

	/* ---------------- drop / buttons ---------------- */
	var dragDepth = 0, dropEl = null;
	root.addEventListener("dragenter", function (e) { if (!e.dataTransfer || Array.prototype.indexOf.call(e.dataTransfer.types, "Files") < 0) return; e.preventDefault(); dragDepth++; if (!dropEl) { dropEl = el("div", { class: "au-drop" }, esc(T("Drop audio or video to add it as a track"))); root.appendChild(dropEl); } });
	root.addEventListener("dragover", function (e) { if (dropEl) e.preventDefault(); });
	root.addEventListener("dragleave", function () { if (--dragDepth <= 0 && dropEl) { dropEl.remove(); dropEl = null; dragDepth = 0; } });
	root.addEventListener("drop", function (e) { if (!dropEl) return; e.preventDefault(); dropEl.remove(); dropEl = null; dragDepth = 0; openFiles(e.dataTransfer.files); });
	$("au-file").addEventListener("change", function () { openFiles(this.files); this.value = ""; });
	$("au-e-open").onclick = function () { $("au-file").click(); }; $("au-e-rec").onclick = toggleRec; $("au-e-tone").onclick = testClip; $("au-e-free").onclick = openSounds; if ($("au-e-sfx")) $("au-e-sfx").onclick = openSfx;
	$("au-keysbtn").onclick = showHelp; $("au-undo").onclick = undo; $("au-redo").onclick = redo; $("au-winbtn").onclick = toggleWin; $("au-fsbtn").onclick = toggleFs;
	$("au-noisebtn").onclick = function () { if (!S.tracks.length) { toast(T("Open, record or load the test clip first")); return; } openFx("noise"); };
	$("au-export").onclick = openExport;
	$("au-play").onclick = togglePlay; $("au-stop").onclick = function () { stopAll(); drawOver(); };
	$("au-home").onclick = function () { setCursor(0); S.start = 0; if (playing) playFrom(0); draw(); };
	$("au-end").onclick = function () { setCursor(projEnd()); draw(); };
	$("au-rec").onclick = toggleRec; $("au-recstop").onclick = stopRec; $("au-recredo").onclick = redoRec;
	$("au-loop").onclick = function () { loop = !loop; store("loop", loop); syncUi(); };
	$("au-zin").onclick = function () { zoomAt(2, W / 2); }; $("au-zout").onclick = function () { zoomAt(0.5, W / 2); }; $("au-zfit").onclick = zoomFit; $("au-zsel").onclick = zoomSel;
	$("au-spec").onclick = function () { S.spec = !S.spec; store("spec", S.spec); draw(); };
	$("au-addtrack").onclick = addTrack;
	$("au-vol").oninput = function () { if (master) master.gain.value = +this.value; };
	if (window.ResizeObserver) { var ro = new ResizeObserver(function () { draw(); }); ro.observe(lanes); ro.observe(ruler); } else window.addEventListener("resize", draw);

	/* ---------------- start ---------------- */
	S.spec = !!store("spec"); S.laneH = Math.max(LANE_MIN, Math.min(LANE_MAX, store("laneH") || LANE_DEF));
	dragGrip($("au-agrip"), function () { return areaH || scrollBox.clientHeight; }, function (v) { setAreaH(v); }, function () { store("areaH", areaH); }, function () { setAreaH(0, true); });
	if (areaH) setAreaH(areaH);
	buildMenus(); H.push(T("Start"), snap()); setSimple(simpleWanted(), false); afterChange(); meterClear(); offerRestore(); receiveHandoff();
	/* files handed over by another MES page (MES Screen Recorder's "Open in Audio Editor"): IndexedDB "mes-handoff", same format as MESImg.handoffSend */
	function receiveHandoff() {
		var m = /[?&]handoff=([\w-]+)/.exec(location.search); if (!m || !window.indexedDB) return;
		try { var u = new URL(location.href); u.searchParams.delete("handoff"); history.replaceState(history.state, "", u.pathname + (u.search || "") + u.hash); } catch (e) { /* ignore */ }
		var got = null, r = indexedDB.open("mes-handoff", 1);
		r.onupgradeneeded = function () { r.result.createObjectStore("h"); };
		r.onsuccess = function () {
			var db = r.result, t = db.transaction("h", "readwrite"), st = t.objectStore("h"), g = st.get(m[1]);
			g.onsuccess = function () { got = g.result || null; if (got) st.delete(m[1]); };
			t.oncomplete = function () { db.close(); if (!got || !got.files || !got.files.length) { toast(T("The handed-over file was not found (it is kept for an hour).")); return; } openFiles(got.files.filter(function (f) { return f.blob; }).map(function (f) { return new File([f.blob], f.name || "recording.webm", { type: f.type || f.blob.type || "" }); })); };
		};
	}
	window.MESAudioEditor = { state: S, openFiles: openFiles, applyFx: applyFx, effects: EFFECTS, commit: commit, testClip: testClip, makeExport: makeExport, setSimple: setSimple, stopRec: stopRec, isRecording: function () { return !!rec; },
		/* for the desktop app (desktop-shell/apps/audio) */
		doc: function () { return adoc; }, dirty: function () { return aRev !== aSaved; }, markSaved: function () { aSaved = aRev; if (cloud) cloud.refresh(); }, commands: CMDS, zoomFit: zoomFit, toast: toast, saveSession: save, dropSession: function () { clearTimeout(saveT); dirty = false; return dropSession(SKEY); } };
})();
