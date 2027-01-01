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

/* MESVed: pure maths of the MES Video Editor (mes.fm/video). The project model, clip timing (trim, split, speed, cross-fades),
 * placing clips on tracks without overlaps, snapping, ripple deletes, what is visible / audible at a time, audio envelopes and mixing with
 * resampling, EBU R128 loudness (for "Normalize loudness"), picture placement, time codes and undo history. No DOM: node-tested by
 * tool_apps_src/video-tests.js. */
(function (root) {
	"use strict";
	var V = {}, EPS = 1e-6;
	var n = 0; V.uid = function (p) { return (p || "x") + Date.now().toString(36) + (++n).toString(36) + Math.floor(Math.random() * 1296).toString(36); };
	V.clamp = function (x, a, b) { return x < a ? a : x > b ? b : x; };

	/* ---------- project ---------- */
	// shapes / annotations (clip type "shape"): a box centred at (x, y), w x h as fractions of the frame width / height (times scale).
	// k: arrow (tail at the box's left middle, head at the right; turn it with the turn handle), line, rect, ellipse, highlight
	// (see-through fill), spotlight (darkens everything outside the shape), pixelate (hides what is under it), badge (numbered circle).
	// lw = line width and px = pixel size, both fractions of the frame height
	V.SHAPE_DEFAULT = { k: "arrow", w: 0.25, h: 0.12, color: "#e11d48", lw: 0.008, fillOn: false, fill: "#e11d48", fillOp: 0.3, heads: "end", head: 1, dash: false, shadow: true, round: 0.12, oval: false, dark: 0.6, px: 0.025, n: 1, ncolor: "#ffffff" };
	V.SHAPE_KINDS = [["arrow", "Arrow"], ["line", "Line"], ["rect", "Box"], ["ellipse", "Circle / oval"], ["highlight", "Highlight"], ["spotlight", "Spotlight"], ["pixelate", "Hide (pixelate)"], ["badge", "Number badge"]];
	// a shape clip's name; k "fx" = an effect clip (lightning, rain ...: /main_js/vfx.js), shape.fx = which, shape.p = its settings, shape.seed
	// k "bg" = an animated background (/main_js/shader-art.js, shared with mes.fm/shaders): shape.look = the picture + its settings, shape.off = seconds
	// into the loop at the clip's start (set by a split, so the second half carries on where the first one stops)
	function shaders() { return (typeof window !== "undefined" ? window : globalThis).MESShaders || null; }
	V.isBg = function (c) { return !!c && c.type === "shape" && !!c.shape && c.shape.k === "bg"; };
	// the time (seconds) the animated background of clip c shows at timeline time t: only the timeline decides, so the export draws what the preview shows
	V.bgTime = function (c, t) { return (c.shape && +c.shape.off || 0) + V.srcAt(c, t); };
	V.shapeName = function (c) { var S = c && c.shape || {}; if (S.k === "bg") { var A = shaders(), B = A && S.look && A.get(S.look.id); return B ? B.name : "Animated background"; } if (S.k === "fx") { var X = typeof window !== "undefined" && window.MESVfx, K = X && X.kind(S.fx); return K ? K.name : "Effect"; } return (V.SHAPE_KINDS.filter(function (q) { return q[0] === S.k; })[0] || [0, "Shape"])[1]; };
	V.isGfx = function (c) { return !!c && (c.type === "text" || c.type === "shape"); };   // made in the editor: no media file
	V.TEXT_DEFAULT = { s: "Your title", font: "Arial, Helvetica, sans-serif", size: 0.09, color: "#ffffff", bgOn: true, bg: "#000000", bgOp: 0.55, bold: true, italic: false, align: "center", shadow: true, outline: 0, ocolor: "#000000", wrap: 0.8, ls: 0, lh: 1.22, boxH: 0, valign: "middle" };
	// timers: a title whose text is a running clock. mode up = counts up from "from"; down = counts down (fit: from the clip length, so it reaches 0
	// at the clip end); fmt auto | s | ms (m:ss) | mmss | hmmss | hhmmss; dec = digits after the point (0-3); rate = clock speed (2 = twice as fast);
	// pre / suf = text before / after the time; end = text shown once a countdown reaches 0 (empty = keep showing 0)
	V.TIMER_DEFAULT = { mode: "up", from: 0, fit: false, fmt: "auto", dec: 0, rate: 1, pre: "", suf: "", end: "" };
	V.TIMER_FMTS = [["auto", "Automatic (m:ss, h:mm:ss over an hour)"], ["ms", "m:ss"], ["mmss", "mm:ss"], ["hmmss", "h:mm:ss"], ["hhmmss", "hh:mm:ss"], ["s", "Seconds only"]];
	function pad2(n) { return n < 10 ? "0" + n : String(n); }
	// a number of seconds as a timer shows it; down = round the hidden part up (a countdown shows 1 until it really reaches 0); big = use hours in "auto"
	V.fmtTimer = function (v, fmt, dec, down, big) {
		dec = Math.max(0, Math.min(3, Math.round(dec || 0))); var u = Math.pow(10, dec), neg = v < 0, a = Math.abs(v);
		var n = down ? Math.ceil(a * u - 1e-6) : Math.floor(a * u + 1e-6), whole = Math.floor(n / u), frac = n - whole * u;
		var h = Math.floor(whole / 3600), m = Math.floor((whole % 3600) / 60), sec = whole % 60, out;
		fmt = fmt === "auto" || !fmt ? (big || h > 0 ? "hmmss" : "ms") : fmt;
		if (fmt === "s") out = String(whole);
		else if (fmt === "ms") out = Math.floor(whole / 60) + ":" + pad2(sec);
		else if (fmt === "mmss") out = pad2(Math.floor(whole / 60)) + ":" + pad2(sec);
		else out = (fmt === "hhmmss" ? pad2(h) : String(h)) + ":" + pad2(m) + ":" + pad2(sec);
		if (dec) out += "." + String(frac + u).slice(1);
		return (neg && n > 0 ? "-" : "") + out;
	};
	// the timer's value (seconds) at project time t, or null for a plain title
	V.timerStart = function (c) { var tm = c.text && c.text.tm; if (!tm) return 0; return tm.mode === "down" && tm.fit ? V.dur(c) * (tm.rate || 1) : (+tm.from || 0); };
	V.timerValue = function (c, t) {
		var tm = c.text && c.text.tm; if (!tm) return null;
		var lt = Math.max(0, Math.min(V.dur(c), t - c.start)) * (tm.rate || 1), f = V.timerStart(c);
		return tm.mode === "down" ? Math.max(0, f - lt) : f + lt;
	};
	// a piece cut out of a timer (split, cut range) keeps counting where the whole clip was at the piece's start time t0
	V.timerCut = function (c, piece, t0) { var tm = piece && piece.text && piece.text.tm; if (!tm) return; tm.from = V.timerValue(c, t0); tm.fit = false; };
	/* ---------- captions: a title with text.cap.w = [[word, start, end], ...] (seconds from the clip start) ---------- */
	// style: hl = the spoken word in another colour, box = a coloured box behind it, reveal = words appear as spoken, word = one word at a time, plain
	V.CAP_DEFAULT = { style: "hl", hl: "#facc15", w: [] };
	V.CAP_STYLES = [["hl", "Spoken word in colour"], ["box", "Box behind the spoken word"], ["reveal", "Words appear as they are spoken"], ["word", "One word at a time"], ["plain", "Plain (whole line)"]];
	V.CAP_LANGS = [["", "Detect automatically"], ["english", "English"], ["spanish", "Spanish"], ["french", "French"], ["german", "German"], ["portuguese", "Portuguese"], ["italian", "Italian"], ["dutch", "Dutch"], ["russian", "Russian"], ["polish", "Polish"], ["turkish", "Turkish"], ["arabic", "Arabic"], ["hindi", "Hindi"], ["vietnamese", "Vietnamese"], ["indonesian", "Indonesian"], ["chinese", "Chinese"], ["japanese", "Japanese"], ["korean", "Korean"], ["tagalog", "Tagalog"]];
	V.CAP_MODELS = { tiny: { id: "onnx-community/whisper-tiny_timestamped", name: "Fast (tiny, ~40-120 MB)" }, base: { id: "onnx-community/whisper-base_timestamped", name: "Better (base, ~80-200 MB)" }, small: { id: "onnx-community/whisper-small_timestamped", name: "Best (small, ~250-600 MB, slow)" } };
	// long sound is listened to in blocks with an overlap; a word belongs to the block whose middle-of-overlap rule claims its start
	V.capBlocks = function (total, size, overlap) {
		var out = [], s = 0; size = size || 120; overlap = overlap || 5;
		while (s < total) { var e = Math.min(total, s + size); out.push({ s: Math.max(0, s - (out.length ? overlap : 0)), e: e, keepFrom: out.length ? s - overlap / 2 : 0, keepTo: e >= total ? Infinity : e - overlap / 2 }); s = e; }
		return out;
	};
	// Whisper word chunks ({text, timestamp: [a, b]}) of one block -> [{w, a, b}] on the timeline (offset = where the block starts)
	V.capWordsFrom = function (chunks, offset, keepFrom, keepTo) {
		var out = [];
		(chunks || []).forEach(function (c) {
			var ts = c.timestamp || [0, null], a = (ts[0] || 0) + offset, b = ts[1] != null ? ts[1] + offset : a + 0.3, w = String(c.text || "").trim();
			if (!w || /^[\[(].*[\])]$/.test(w) || a < (keepFrom || 0) || a >= (keepTo == null ? Infinity : keepTo)) return;
			out.push({ w: w, a: Math.round(a * 1000) / 1000, b: Math.round(Math.max(a + 0.05, b) * 1000) / 1000 });
		});
		return out;
	};
	/* ---------- jump history: Back / Forward to where the playhead was before a big jump ----------
	   Seeks close together (a drag, a held frame-step button) count as one move; a move is remembered when it had one jump of more than
	   1.5 s and ended more than 1.5 s from where it began. */
	V.jumpHist = function () { return { back: [], fwd: [], burst: null }; };
	V.jumpSettle = function (h, now, force) {
		var b = h.burst; if (!b || (!force && now - b.last <= 700)) return false;
		h.burst = null;
		if (b.max > 1.5 && Math.abs(b.to - b.pre) > 1.5) { h.back.push(b.pre); if (h.back.length > 50) h.back.shift(); h.fwd = []; return true; }
		return false;
	};
	V.jumpNote = function (h, from, to, now) {
		V.jumpSettle(h, now);
		if (!h.burst) h.burst = { pre: from, max: 0 };
		h.burst.max = Math.max(h.burst.max, Math.abs(to - from)); h.burst.last = now; h.burst.to = to;
	};
	// where Back / Forward goes from cur (null = nowhere); places within 0.3 s of cur are skipped
	V.jumpGo = function (h, cur, dir, now) {
		V.jumpSettle(h, now || 0, true);
		var from = dir < 0 ? h.back : h.fwd, to = dir < 0 ? h.fwd : h.back;
		while (from.length && Math.abs(from[from.length - 1] - cur) < 0.3) from.pop();
		if (!from.length) return null;
		var t = from.pop(); to.push(cur); return t;
	};
	// loudness of 16 kHz mono sound in 20 ms frames (dB)
	V.capFrames = function (a16) { var n = Math.floor(a16.length / 320), out = new Float32Array(n); for (var f = 0; f < n; f++) { var e = 0, o = f * 320; for (var i = 0; i < 320; i++) e += a16[o + i] * a16[o + i]; out[f] = 10 * Math.log10(e / 320 + 1e-12); } return out; };
	// the level that counts as speech: well above the quiet parts, at least -55 dB
	V.capThreshold = function (db) {
		var v = Array.prototype.slice.call(db).filter(function (x) { return isFinite(x); }).sort(function (x, y) { return x - y; }); if (!v.length) return -45;
		var lo = v[Math.floor(v.length * 0.15)], hi = v[Math.min(v.length - 1, Math.floor(v.length * 0.98))];
		return Math.max(-55, lo + Math.max(10, 0.3 * (hi - lo)));
	};
	// Whisper sometimes stretches a word over the silence before (or after) it: trim every word to where the sound is really loud,
	// and never let one word last much longer than it takes to say (db = V.capFrames of the sound that starts at timeline time t0)
	V.capWordMax = function (w) { return Math.max(1.2, 0.6 + 0.13 * String(w).length); };
	V.capTrimWords = function (words, db, t0, thr) {
		if (thr == null) thr = V.capThreshold(db);
		var prevA = -Infinity;
		return words.map(function (x) {
			var a = x.a, b = x.b, fa = Math.max(0, Math.floor((a - t0) * 50)), fb = Math.min(db.length, Math.ceil((b - t0) * 50)), f1 = -1, f2 = -1;
			for (var f = fa; f < fb; f++) if (db[f] >= thr) { if (f1 < 0) f1 = f; f2 = f; }
			if (f1 >= 0) { a = Math.max(a, t0 + f1 / 50 - 0.04); b = Math.min(b, t0 + (f2 + 1) / 50 + 0.06); }
			else if (db.length && fb > fa) { var est = Math.min(V.capWordMax(x.w), 0.2 + 0.06 * x.w.length); a = Math.max(a, b - est); }   // never loud: keep only its end
			var mx = V.capWordMax(x.w); if (b - a > mx) a = b - mx;
			a = Math.max(a, prevA); if (b < a + 0.05) b = a + 0.05; prevA = a;
			return { w: x.w, a: Math.round(a * 1000) / 1000, b: Math.round(b * 1000) / 1000 };
		});
	};
	// group words into caption lines: at most maxChars x lines letters, a new caption after a pause, after a sentence end, or past 6 s
	V.capChunks = function (words, o) {
		o = o || {}; var max = (o.maxChars || 42) * (o.lines || 2), gap = o.gap || 0.7, out = [], cur = null;
		words.forEach(function (x, i) {
			var len = cur ? cur.txt.length + 1 + x.w.length : x.w.length, prev = i ? words[i - 1] : null;
			var brk = !cur || len > max || (prev && x.a - prev.b > gap) || x.b - cur.a > 6 || (cur.words.length >= 3 && /[.?!…]["')\]]*$/.test(prev.w));
			if (brk) { cur = { a: x.a, b: x.b, words: [], txt: "" }; out.push(cur); }
			cur.words.push(x); cur.txt = cur.txt ? cur.txt + " " + x.w : x.w; cur.b = x.b;
		});
		out.forEach(function (c, i) { var nx = out[i + 1]; c.b = Math.min(nx ? nx.a : Infinity, c.b + (o.hold == null ? 0.6 : o.hold)); c.w = c.words.map(function (x) { return [x.w, Math.round((x.a - c.a) * 1000) / 1000, Math.round((x.b - c.a) * 1000) / 1000]; }); delete c.words; });
		return out;
	};
	// which word is being spoken lt seconds into the clip (-1 before the first); a word stays lit until the next one starts
	V.capActive = function (w, lt) { var k = -1; for (var i = 0; i < w.length; i++) { if (w[i][1] <= lt + 1e-6) k = i; else break; } return k; };
	// new text typed for a caption: same number of words keeps their times, otherwise they are spread over the same span by length
	V.capRetime = function (cap, text, dur) {
		var ws = String(text || "").split(/\s+/).filter(Boolean), old = cap.w || [];
		if (ws.length === old.length) { cap.w = old.map(function (x, i) { return [ws[i], x[1], x[2]]; }); return cap; }
		var a = old.length ? old[0][1] : 0, b = old.length ? old[old.length - 1][2] : dur || ws.length * 0.35, tot = 0;
		ws.forEach(function (w) { tot += w.length + 1; });
		var t = a; cap.w = ws.map(function (w) { var d = (b - a) * (w.length + 1) / (tot || 1), r = [w, Math.round(t * 1000) / 1000, Math.round((t + d) * 1000) / 1000]; t += d; return r; });
		return cap;
	};
	// a piece of a caption cut at piece-start t0 keeps only its own words, shifted to the piece
	V.capCut = function (c, piece, t0) {
		var cap = piece && piece.text && piece.text.cap; if (!cap) return;
		var off = t0 - c.start, d = V.dur(piece);
		cap.w = (c.text.cap.w || []).filter(function (x) { return x[1] >= off - 1e-6 && x[1] < off + d - 1e-6; }).map(function (x) { return [x[0], Math.round((x[1] - off) * 1000) / 1000, Math.round((x[2] - off) * 1000) / 1000]; });
		piece.text.s = cap.w.map(function (x) { return x[0]; }).join(" ") || piece.text.s;
	};
	// dark or white letters, whichever reads better on colour hex
	V.capInk = function (hex) { var m = /^#?([0-9a-f]{6})$/i.exec(hex || ""); if (!m) return "#000"; var n = parseInt(m[1], 16), r = n >> 16 & 255, g = n >> 8 & 255, bl = n & 255; return 0.299 * r + 0.587 * g + 0.114 * bl > 150 ? "#111111" : "#ffffff"; };
	/* ---------- free music and sound effects (Openverse: music = its 'music' category (Jamendo), sound effects = Freesound, which has no category there) ---------- */
	// only licences that allow using it in a video, also one with ads: CC0, public domain, CC BY, CC BY-SA (BY = give credit)
	V.MUSIC_LIC = "cc0,pdm,by,by-sa";
	V.MUSIC_CATS = {
		music: [["background", "Background"], ["calm ambient", "Calm"], ["happy upbeat", "Happy"], ["cinematic epic", "Cinematic"], ["piano", "Piano"], ["acoustic guitar", "Acoustic"], ["lofi chill", "Lo-fi"], ["electronic", "Electronic"], ["hip hop beat", "Hip hop"], ["rock", "Rock"], ["jazz", "Jazz"], ["classical", "Classical"], ["corporate", "Corporate"], ["sad emotional", "Sad"], ["suspense dark", "Suspense"], ["funny comedy", "Funny"], ["kids children", "Kids"], ["christmas", "Christmas"]],
		sound_effect: [["whoosh", "Whoosh"], ["click", "Click"], ["pop", "Pop"], ["ding notification", "Ding"], ["applause", "Applause"], ["laugh", "Laugh"], ["typing keyboard", "Typing"], ["camera shutter", "Camera"], ["swoosh transition", "Transition"], ["drum roll", "Drum roll"], ["explosion", "Boom"], ["footsteps", "Footsteps"], ["door", "Door"], ["rain", "Rain"], ["birds nature", "Nature"], ["crowd", "Crowd"], ["bell", "Bell"], ["error buzzer", "Buzzer"]]
	};
	V.MUSIC_CATS.image = [["background", "Backgrounds"], ["nature landscape", "Nature"], ["city", "City"], ["sky clouds", "Sky"], ["space stars", "Space"], ["ocean sea", "Sea"], ["mountain", "Mountains"], ["forest", "Forest"], ["animal", "Animals"], ["food", "Food"], ["computer technology", "Tech"], ["science", "Science"], ["book", "Books"], ["texture", "Textures"], ["vintage", "Vintage"], ["map", "Maps"]];
	V.MUSIC_LENS = [["", "Any length"], ["shortest", "Under 30 s"], ["short", "30 s to 2 min"], ["medium", "2 to 10 min"], ["long", "Over 10 min"]];
	V.musicUrl = function (o) {
		var q = ["q=" + encodeURIComponent(String(o.q || "").trim().slice(0, 200) || "background"), "license=" + V.MUSIC_LIC, o.kind === "sound_effect" ? "source=freesound" : "category=music", "page_size=" + (o.size || 20), "page=" + (o.page || 1)];
		if (o.len) q.push("length=" + encodeURIComponent(o.len));
		return "https://api.openverse.org/v1/audio/?" + q.join("&");
	};
	// one Openverse result -> what the list shows (null when it can't be used: no file, or a licence we don't offer)
	V.musicItem = function (r) {
		if (!r || !r.url || !/^https:\/\//.test(r.url) || ["cc0", "pdm", "by", "by-sa"].indexOf(String(r.license || "").toLowerCase()) < 0) return null;
		var lic = String(r.license).toLowerCase(), name = lic === "cc0" ? "CC0" : lic === "pdm" ? "Public domain" : "CC " + lic.toUpperCase() + (r.license_version ? " " + r.license_version : "");
		var by = r.creator ? String(r.creator) : "", title = String(r.title || "Untitled").slice(0, 120);
		return { id: String(r.id), title: title, by: by, dur: r.duration ? r.duration / 1000 : 0, url: r.url, page: r.foreign_landing_url || "", src: r.source || r.provider || "", lic: lic, licName: name, needsCredit: lic === "by" || lic === "by-sa", genres: (r.genres || []).slice(0, 3),
			credit: "\u201C" + title + "\u201D" + (by ? " by " + by : "") + " (" + name + (r.license_url ? ", " + r.license_url : "") + ")" + (r.foreign_landing_url ? " " + r.foreign_landing_url : "") };
	};
	V.creditsText = function (p) {
		var all = (p.credits || []), films = all.filter(function (x) { return x.k === "film"; }), c = all.filter(function (x) { return x.k !== "film"; });
		var ft = films.length ? "Old footage:\n" + films.map(function (x) { return x.text; }).join("\n") : ""; if (!c.length) return ft;
		var pics = c.filter(function (x) { return x.k === "image"; }).length, head = !pics ? "Music and sounds:" : pics === c.length ? "Pictures:" : "Music, sounds and pictures:";
		return head + "\n" + c.map(function (x) { return x.text; }).join("\n") + (ft ? "\n\n" + ft : "");
	};
	/* ---------- ASCII art look (drawn by /main_js/ascii-art.js = MESAscii in the compositor, so preview = export) ---------- */
	V.ASCII_SETS = [["standard", "Standard"], ["detailed", "Detailed"], ["blocks", "Blocks"], ["simple", "Simple"], ["dots", "Dots"], ["binary", "Binary 0 1"]];
	V.ASCII_COLORS = [["mono", "White"], ["color", "Colour"], ["green", "Green"], ["amber", "Amber"]];
	V.asciiOf = function (c) {
		var a = c && c.ascii; if (!a || !a.on) return null;
		var set = V.ASCII_SETS.some(function (q) { return q[0] === a.set; }) ? a.set : "standard", col = V.ASCII_COLORS.some(function (q) { return q[0] === a.color; }) ? a.color : "mono";
		return { on: true, cols: V.clamp(Math.round(+a.cols || 100), 20, 300), set: set, color: col, invert: !!a.invert, scan: !!a.scan };
	};
	// the options MESAscii.render takes for a w x h picture (rows from the picture's shape: letters are about twice as tall as wide)
	V.asciiOpt = function (a, w, h) { return { cols: a.cols, rows: Math.max(2, Math.round(a.cols * (h / Math.max(1, w)) / 2)), set: a.set, color: a.color, invert: a.invert, scanlines: a.scan }; };
	/* ---------- 3D parallax look of a picture clip (fake 3D: AI depth cards + a camera move over the clip's length), drawn by
	   /parallax/js/parallax-engine.js (MESParallax) in the compositor, so preview = export ---------- */
	V.PX_PRESETS = [["push", "Push in"], ["pull", "Pull out"], ["slide", "Slide sideways"], ["rise", "Rise up"], ["orbit", "Swing round"], ["sway", "Gentle sway"], ["vertigo", "Vertigo zoom"], ["diag", "Drift across"]];
	V.pxOf = function (c) {
		var a = c && c.px; if (!a || !a.on) return null;
		var pre = V.PX_PRESETS.some(function (q) { return q[0] === a.preset; }) ? a.preset : "push";
		var o = { on: true, preset: pre, amt: V.clamp(isFinite(+a.amt) ? +a.amt : 1, 0.1, 3), dir: a.dir < 0 ? -1 : 1, loop: !!a.loop, mode: a.mode === "bend" ? "bend" : "split", n: V.clamp(Math.round(+a.n || 4), 2, 6), ratio: V.clamp(+a.ratio || 5, 1.5, 20) };
		var k = a.own ? V.pxKeys(a.keys) : null; if (k) { o.own = true; o.keys = k; }
		return o;
	};
	/* the look's own camera keyframes (c.px.own + c.px.keys): u = 0..1 through the clip, x / y / z in the engine's scene (farthest card 20 away,
	   down -Z), yaw / pitch / fov in degrees. Cleaned + sorted; fewer than two different times = null (the preset is used). */
	V.PX_EASE = ["smooth", "linear", "in", "out"];
	V.pxKeys = function (L) {
		if (!Array.isArray(L)) return null;
		var num = function (v, d, lo, hi) { v = +v; return V.clamp(isFinite(v) ? v : d, lo, hi); };
		var o = L.filter(function (k) { return k && typeof k === "object"; }).slice(0, 50).map(function (k) {
			return { u: num(k.u, 0, 0, 1), x: num(k.x, 0, -1e3, 1e3), y: num(k.y, 0, -1e3, 1e3), z: num(k.z, 0, -1e3, 1e3), yaw: num(k.yaw, 0, -360, 360), pitch: num(k.pitch, 0, -89, 89), fov: num(k.fov, 50, 10, 120), ease: V.PX_EASE.indexOf(k.ease) >= 0 ? k.ease : "smooth" };
		}).sort(function (a, b) { return a.u - b.u; });
		return o.length >= 2 && o[o.length - 1].u > o[0].u ? o : null;
	};
	// the key a prepared picture is kept under (changing cards / depth / mode prepares it again; the camera move does not)
	V.pxKey = function (mediaId, a) { return mediaId + "|" + a.mode + "|" + (a.mode === "bend" ? 0 : a.n) + "|" + a.ratio; };
	// search the captions' words (case and accents ignored); empty = every caption. -> [{id, t (jump here), s, hl: [[from, to], ...] in s}]
	function fold(s) { var out = "", map = []; for (var i = 0; i < s.length; i++) { var f = s[i].normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); for (var k = 0; k < f.length; k++) { out += f[k]; map.push(i); } } return { s: out, map: map }; }
	V.capSearch = function (p, q) {
		var L = V.capList(p), qq = fold(String(q || "").trim().replace(/\s+/g, " ")).s, out = [];
		L.forEach(function (c) {
			var s = c.text.s || "", w = c.text.cap.w || [];
			if (!qq) { out.push({ id: c.id, t: c.start, s: s, hl: [] }); return; }
			var F = fold(s), at = 0, hits = [];
			while ((at = F.s.indexOf(qq, at)) >= 0) { hits.push([F.map[at], F.map[at + qq.length - 1] + 1]); at += qq.length; }
			var same = w.length === s.split(/\s+/).filter(Boolean).length;
			hits.forEach(function (h) {   // one result per place it is said, each with that word's own time
				var pre = s.slice(0, h[0]), k = pre.split(/\s+/).filter(Boolean).length - (/\S$/.test(pre) ? 1 : 0);
				out.push({ id: c.id, t: c.start + (same && w[k] ? w[k][1] : V.dur(c) * h[0] / Math.max(1, s.length)), s: s, hl: [h] });
			});
		});
		return out;
	};
	V.isCap = function (c) { return !!(c && c.type === "text" && c.text && c.text.cap); };
	// subtitle files
	function srtTime(t, dot) { t = Math.max(0, t); var ms = Math.round(t * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60, f = ms % 1000; return pad2(h) + ":" + pad2(m) + ":" + pad2(s) + (dot ? "." : ",") + String(1000 + f).slice(1); }
	V.capList = function (p) { return p.clips.filter(V.isCap).sort(function (a, b) { return a.start - b.start; }); };
	// every caption as it plays on the timeline: the ones inside groups too, at their timeline time and cut to where their group shows
	V.capCues = function (p) {
		return V.flat(p).clips.filter(V.isCap).map(function (c) {
			var a = c._w1 != null ? Math.max(c.start, c._w0) : c.start, b = c._w1 != null ? Math.min(V.end(c), c._w1) : V.end(c);
			return { s: a, e: b, text: c.text.s };
		}).filter(function (q) { return q.e > q.s + 1e-3; }).sort(function (x, y) { return x.s - y.s; });
	};
	V.toSRT = function (p) { return V.capCues(p).map(function (q, i) { return (i + 1) + "\n" + srtTime(q.s) + " --> " + srtTime(q.e) + "\n" + q.text + "\n"; }).join("\n"); };
	V.toVTT = function (p) { return "WEBVTT\n\n" + V.capCues(p).map(function (q) { return srtTime(q.s, true) + " --> " + srtTime(q.e, true) + "\n" + q.text + "\n"; }).join("\n"); };
	// SRT / VTT text -> [{a, b, s}]
	V.parseSubs = function (txt) {
		var out = [], re = /(\d+:)?(\d{1,2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d+:)?(\d{1,2}):(\d{2})[,.](\d{1,3})[^\n]*\n([\s\S]*?)(?=\n\s*\n|$)/g, m;
		function sec(h, mi, s, f) { return (h ? parseInt(h, 10) : 0) * 3600 + (+mi) * 60 + (+s) + (+(f + "00").slice(0, 3)) / 1000; }
		var t = String(txt || "").replace(/\r/g, "");
		while ((m = re.exec(t))) { var s = m[9].replace(/<[^>]+>/g, "").replace(/\{[^}]*\}/g, "").trim(); if (s) out.push({ a: sec(m[1], m[2], m[3], m[4]), b: sec(m[5], m[6], m[7], m[8]), s: s }); }
		return out;
	};
	// the text a title shows at time t (its own text, or the timer's time)
	V.titleStr = function (c, t) {
		var T = c.text || V.TEXT_DEFAULT, tm = T.tm, cap = T.cap;
		if (cap && cap.w && cap.w.length && (cap.style === "reveal" || cap.style === "word")) {
			var k = V.capActive(cap.w, t - c.start); if (k < 0) return "";
			return cap.style === "word" ? cap.w[k][0] : cap.w.slice(0, k + 1).map(function (x) { return x[0]; }).join(" ");
		}
		if (!tm) return T.s;
		var v = V.timerValue(c, t), down = tm.mode === "down";
		if (down && v <= 1e-9 && tm.end) return tm.end;
		var top = down ? V.timerStart(c) : V.timerStart(c) + V.dur(c) * (tm.rate || 1);
		return (tm.pre || "") + V.fmtTimer(v, tm.fmt, tm.dec, down, top >= 3600) + (tm.suf || "");
	};
	// wrap: box width for automatic line breaks as a share of the frame width at scale 1 (0 = only your own line breaks); ls = letter spacing in em; lh = line height (x the text size)
	V.newProject = function (o) {
		o = o || {};
		return { v: 1, name: o.name || "Untitled video", w: o.w || 1920, h: o.h || 1080, fps: o.fps || 30, bg: "#000000",
			tracks: [{ id: "v1", kind: "v", name: "Layer 3" }, { id: "v2", kind: "v", name: "Layer 2" }, { id: "a1", kind: "v", name: "Layer 1" }], clips: [], marks: { in: null, out: null } };
	};
	V.clipDefaults = function (c) {
		var d = { speed: 1, vol: 1, mute: false, fin: 0, fout: 0, xin: 0, x: 0.5, y: 0.5, scale: 1, op: 1, crop: { l: 0, t: 0, r: 0, b: 0 }, rot: 0, anims: null, clean: null, lufs: null, link: null, noAudio: false, afx: null };
		for (var k in d) if (c[k] == null) c[k] = typeof d[k] === "object" && d[k] ? JSON.parse(JSON.stringify(d[k])) : d[k];
		if (c.type === "text") { c.text = Object.assign({}, V.TEXT_DEFAULT, c.text || {}); if (c.text.tm) c.text.tm = Object.assign({}, V.TIMER_DEFAULT, c.text.tm); if (c.text.cap) c.text.cap = Object.assign({}, V.CAP_DEFAULT, c.text.cap); }
		if (c.type === "shape") { c.shape = Object.assign({}, V.SHAPE_DEFAULT, c.shape || {}); if (c.shape.k === "bg") { if (shaders()) c.shape.look = shaders().clean(c.shape.look); c.shape.off = isFinite(+c.shape.off) ? +c.shape.off : 0; } }
		if (c.type === "group") { c.speed = 1; c.name = String(c.name || "Group").slice(0, 60); c.noAudio = false; c.clean = null; c.afx = null; c.link = null; }
		c.anims = V.cleanAnims(c.anims); c.rot = isFinite(+c.rot) ? +c.rot : 0;
		return c;
	};
	// how video clips show on the timeline: the pictures with the sound drawn over their lower part (default), the old thin sound strip
	// under the pictures, pictures only, or the sound big over faint pictures (like Camtasia). Global default + per-layer override (track.vw)
	V.VLOOKS = { ov: "Pictures with the sound over them", strip: "Pictures + thin sound strip", pics: "Pictures only", snd: "Sound only (big waveform)" };
	function normTracks(list, fallback) {
		if (!Array.isArray(list) || !list.length) return fallback;
		var out = list.filter(function (t) { return t && t.id && (t.kind === "v" || t.kind === "a"); }).map(function (t) { var o = { id: String(t.id), kind: "v", name: String(t.name || "Layer").slice(0, 40), mute: !!t.mute, hide: !!t.hide, lock: !!t.lock, mag: !!t.mag }; if (isFinite(t.h) && t.h > 0) o.h = V.clamp(Math.round(t.h), V.ROW_MIN, V.ROW_MAX); if (V.VLOOKS[t.vw]) o.vw = t.vw; if (isFinite(t.wh) && t.wh >= 10 && t.wh <= 100) o.wh = Math.round(t.wh); return o; });
		if (!out.length) return fallback;
		var nT = out.length; out.forEach(function (t, i) { if (/^(Video|Audio|Track) \d+$/.test(t.name)) t.name = "Layer " + (nT - i); });
		return out;
	}
	function normClips(list, tracks, depth) {
		var ids = {}; tracks.forEach(function (t) { ids[t.id] = t; });
		return (Array.isArray(list) ? list : []).filter(function (c) { return c && c.id && ids[c.track] && isFinite(c.start) && isFinite(c.in) && isFinite(c.out) && c.out > c.in && (c.type !== "group" || (c.sub && typeof c.sub === "object" && depth < 8)); }).map(function (c) {
			var d = V.clipDefaults(JSON.parse(JSON.stringify(c)));
			if (d.type === "group") d.sub = normSub(d.sub, depth + 1);
			return d;
		});
	}
	function normSub(s, depth) {
		var tracks = normTracks(s.tracks, [{ id: "v1", kind: "v", name: "Layer 1" }]);
		return { tracks: tracks, clips: normClips(s.clips, tracks, depth), marks: { in: s.marks && isFinite(s.marks.in) ? s.marks.in : null, out: s.marks && isFinite(s.marks.out) ? s.marks.out : null } };
	}
	// a project read from a file / storage: fill in defaults, drop clips whose track is gone, keep numbers sane
	V.normalize = function (p) {
		if (!p || typeof p !== "object") throw new Error("Not a project.");
		var q = V.newProject(p);
		q.name = String(p.name || q.name).slice(0, 120); q.bg = /^#[0-9a-f]{6}$/i.test(p.bg || "") ? p.bg : "#000000";
		q.w = V.clamp(Math.round(+p.w || 1920), 16, 7680) & ~1; q.h = V.clamp(Math.round(+p.h || 1080), 16, 4320) & ~1; q.fps = V.clamp(+p.fps || 30, 1, 120);
		// every track is a "layer" that can hold anything (video, pictures, titles, sound); old video / audio tracks keep their order,
		// and their default names ("Video 2", "Audio 1") become "Layer N", counted from the bottom like Camtasia
		q.tracks = normTracks(p.tracks, q.tracks);
		q.clips = normClips(p.clips, q.tracks, 0);
		q.marks = { in: p.marks && isFinite(p.marks.in) ? p.marks.in : null, out: p.marks && isFinite(p.marks.out) ? p.marks.out : null };
		var secs = V.cleanSecMap(p.sc); if (secs) q.sc = secs;
		q.credits = (Array.isArray(p.credits) ? p.credits : []).filter(function (c) { return c && c.id && c.text; }).slice(0, 500).map(function (c) { return { id: String(c.id).slice(0, 80), text: String(c.text).slice(0, 600), lic: String(c.lic || "").slice(0, 20), k: c.k === "image" ? "image" : "audio" }; });
		// groups of the older kind (clips tagged c.grp that stayed on their own layers) become real groups: one clip on one layer
		var old = {}; q.clips.forEach(function (c) { if (c.grp) (old[c.grp] = old[c.grp] || []).push(c.id); });
		Object.keys(old).forEach(function (k) { if (old[k].length > 1) V.makeGroup(q, old[k], V.uid("g"), V.groupName(q)); });
		V.allClips(q).forEach(function (c) { if (c.grp) c.grp = null; });
		return q;
	};
	V.ROW_MIN = 28; V.ROW_MAX = 420; V.ROW_DEFAULT = { v: 62, a: 84 };
	// default height: taller when the layer holds only sound (room for the waveform); p optional
	V.soundOnly = function (p, tr) { if (!p || !tr) return false; var any = false; for (var i = 0; i < p.clips.length; i++) { var c = p.clips[i]; if (c.track !== tr.id) continue; if (c.type !== "audio") return false; any = true; } return any; };
	V.rowH = function (tr, p) { return tr && tr.h ? V.clamp(tr.h, V.ROW_MIN, V.ROW_MAX) : V.ROW_DEFAULT[tr && (tr.kind === "a" || V.soundOnly(p, tr)) ? "a" : "v"]; };
	V.track = function (p, id) { for (var j = 0; j < p.tracks.length; j++) if (p.tracks[j].id === id) return p.tracks[j]; return null; };
	V.clip = function (p, id) { for (var j = 0; j < p.clips.length; j++) if (p.clips[j].id === id) return p.clips[j]; return null; };
	V.kindFor = function () { return "v"; };   // layers hold anything: one kind for every clip

	/* ---------- clip timing ---------- */
	V.dur = function (c) { return (c.out - c.in) / (c.speed || 1); };
	V.end = function (c) { return c.start + V.dur(c); };
	V.srcAt = function (c, t) { return c.in + (t - c.start) * (c.speed || 1); };   // source time shown at timeline time t (before start = cross-fade pre-roll)
	V.timeAtSrc = function (c, s) { return c.start + (s - c.in) / (c.speed || 1); };
	// where in its file a clip begins and ends (the "source times"), e.g. after splitting a long recording into parts
	V.hasSource = function (c) { return !!c && (c.type === "video" || c.type === "audio"); };
	V.srcText = function (c, fps) { return V.tc(c.in, fps) + " \u2013 " + V.tc(c.out, fps); };
	// media folder (a folder inside OneDrive / Dropbox / Google Drive / iCloud that its desktop app syncs): which media files are in it
	V.MEDIA_EXT = /\.(mp4|m4v|mov|webm|mkv|avi|wmv|flv|mpg|mpeg|ts|mts|m2ts|3gp|ogv|trec|mp3|wav|m4a|aac|ogg|oga|opus|flac|wma|aif|aiff|png|jpe?g|gif|webp|bmp|avif|heic)$/i;
	V.folderIndex = function (files) {   // [{name, size, path}] -> {n: count, by: {lower-case name: [entries]}}
		var by = {}; (files || []).forEach(function (f) { var k = String(f.name || "").toLowerCase(); (by[k] = by[k] || []).push(f); });
		return { n: (files || []).length, by: by };
	};
	// "in" = the same file is in the folder (same name and size, or the original of a converted file); "differs" = a file of that
	// name with another size; "out" = not in the folder; "found" = missing here but in the folder (can be relinked)
	V.mediaPlace = function (m, idx) {
		if (!idx || !m || m.kind === "text") return { s: "none" };
		var a = idx.by[String(m.name || "").toLowerCase()] || [], o = m.origName ? idx.by[String(m.origName).toLowerCase()] || [] : [];
		if (m.state === "missing") { var hit = a.concat(o).filter(function (e) { return !m.size || e.size === m.size; })[0] || o[0] || a[0]; return hit ? { s: "found", e: hit } : { s: "out" }; }
		var same = a.filter(function (e) { return e.size === m.size; })[0] || o[0];
		if (same) return { s: "in", e: same };
		if (a.length) return { s: "differs", e: a[0] };
		return { s: "out" };
	};
	V.mediaSyncSummary = function (bin, idx) {
		var r = { in: 0, out: [], differs: [], found: [], total: 0 };
		(bin || []).forEach(function (m) { var pl = V.mediaPlace(m, idx); if (pl.s === "none") return; r.total++; if (pl.s === "in") r.in++; else r[pl.s].push(m); });
		return r;
	};
	V.sourceList = function (p, nameOf) {   // one line per video / sound clip, in timeline order: "name: 1:23;10 - 4:56;00 (length 3:33;00)"
		return p.clips.filter(V.hasSource).slice().sort(function (a, b) { return a.start - b.start || String(a.track).localeCompare(String(b.track)); }).map(function (c) {
			return (nameOf ? nameOf(c) + ": " : "") + V.srcText(c, p.fps) + " (at " + V.tc(c.start, p.fps) + " on the timeline, length " + V.tc(c.out - c.in, p.fps) + ")";
		});
	};
	// layers with no clips on them; at least one layer of each kind (picture "v" / sound "a") is always kept
	V.emptyTracks = function (p) {
		var used = {}; p.clips.forEach(function (c) { used[c.track] = 1; });
		var out = [];
		["v", "a"].forEach(function (k) {
			var all = p.tracks.filter(function (t) { return t.kind === k; }), empty = all.filter(function (t) { return !used[t.id]; });
			if (empty.length && empty.length === all.length) empty = empty.slice(1);
			out = out.concat(empty);
		});
		return out;
	};
	V.removeEmptyTracks = function (p) {
		var gone = V.emptyTracks(p), ids = {}; gone.forEach(function (t) { ids[t.id] = 1; });
		if (gone.length) p.tracks = p.tracks.filter(function (t) { return !ids[t.id]; });
		return gone.length;
	};
	V.onTrack = function (p, trackId, ignore) {
		return p.clips.filter(function (c) { return c.track === trackId && !(ignore && ignore[c.id]); }).sort(function (a, b) { return a.start - b.start; });
	};
	V.duration = function (p) { var d = 0; p.clips.forEach(function (c) { d = Math.max(d, V.end(c)); }); return d; };
	// can [start, start + dur) go on the track without touching another clip?
	V.canPlace = function (p, trackId, start, dur, ignore) {
		if (start < -EPS) return false;
		var cs = V.onTrack(p, trackId, ignore);
		for (var j = 0; j < cs.length; j++) if (start < V.end(cs[j]) - 1e-4 && start + dur > cs[j].start + 1e-4) return false;
		return true;
	};
	// the free start nearest to "want" where a clip of this length fits (null when the track has no such gap... it always has one after the last clip)
	V.fitOnTrack = function (p, trackId, want, dur, ignore) {
		var cs = V.onTrack(p, trackId, ignore), gaps = [], prev = 0, best = null, bd = Infinity;
		cs.forEach(function (c) { gaps.push([prev, c.start]); prev = Math.max(prev, V.end(c)); });
		gaps.push([prev, Infinity]);
		gaps.forEach(function (g) {
			if (g[1] - g[0] < dur - 1e-4) return;
			var s = V.clamp(want, g[0], g[1] - dur), d = Math.abs(s - want);
			if (d < bd) { bd = d; best = s; }
		});
		return best;
	};
	// snap t to the nearest point within tol; -> { t, snapped, point }
	V.snap = function (t, points, tol) {
		var best = null, bd = tol;
		for (var j = 0; j < points.length; j++) { var d = Math.abs(points[j] - t); if (d <= bd) { bd = d; best = points[j]; } }
		return best == null ? { t: t, snapped: false } : { t: best, snapped: true, point: best };
	};
	V.snapPoints = function (p, ignore, extra) {
		var pts = [0];
		p.clips.forEach(function (c) { if (ignore && ignore[c.id]) return; pts.push(c.start, V.end(c)); });
		if (p.marks) { if (p.marks.in != null) pts.push(p.marks.in); if (p.marks.out != null) pts.push(p.marks.out); }
		return pts.concat(extra || []);
	};
	// cut a clip in two at timeline time t: -> [left, right] (new objects, right gets newId) or null when t is not inside (min 1 frame each side)
	V.split = function (c, t, newId, minDur) {
		minDur = minDur || 1 / 60;
		if (t <= c.start + minDur || t >= V.end(c) - minDur) return null;
		var s = V.srcAt(c, t), L = JSON.parse(JSON.stringify(c)), R = JSON.parse(JSON.stringify(c));
		L.out = s; R.id = newId; R.in = s; R.start = t;
		if (V.isGfx(c) || c.type === "image") { L.in = 0; L.out = s - c.in; R.in = 0; R.out = c.out - s; }
		L.fout = 0; L.fin = Math.min(c.fin || 0, V.dur(L)); R.fin = 0; R.xin = 0; R.fout = Math.min(c.fout || 0, V.dur(R));
		if (c.anims && c.anims.length) { var sa = V.splitAnims(c, t - c.start); L.anims = sa.left; V.setBase(R, sa.base); R.anims = sa.right; }
		if (V.isBg(c)) R.shape.off = V.bgTime(c, t);
		V.timerCut(c, L, c.start); V.timerCut(c, R, t); V.capCut(c, L, c.start); V.capCut(c, R, t);
		return [L, R];
	};
	// drag an edge: edge "l" moves the start (and the in point), "r" the end. t = wanted timeline time of that edge.
	// lim = { mediaDur (Infinity for stills / titles), lo, hi (neighbours on the track), minDur }
	V.trim = function (c, edge, t, lim) {
		var sp = c.speed || 1, min = lim.minDur || 1 / 30, still = !(lim.mediaDur < Infinity), o = { start: c.start, in: c.in, out: c.out };
		if (edge === "l" && lim.mag) {
			// magnetic track (Camtasia): the clip keeps its place and its left edge brings back (or hides) the start of its media; the
			// track is packed afterwards, so the clips after it move along. t = where the pointer asks the edge to be.
			var grow = c.start - t;
			if (still) o.out = Math.max(min * sp, c.out + grow * sp);
			else o.in = V.clamp(c.in - grow * sp, 0, c.out - min * sp);
			if (c.anims && c.anims.length) o.anims = V.shiftAnims(c.anims, still ? (o.out - c.out) / sp : (c.in - o.in) / sp);
			return o;
		}
		if (edge === "l") {
			var endT = V.end(c), lo = Math.max(lim.lo != null ? lim.lo : 0, still ? -Infinity : c.start - c.in / sp, 0);
			var s = V.clamp(t, lo, endT - min);
			if (still) { o.start = s; o.in = 0; o.out = (endT - s) * sp; }
			else { o.in = c.in + (s - c.start) * sp; o.start = s; }
		} else {
			var hi = Math.min(lim.hi != null ? lim.hi : Infinity, still ? Infinity : c.start + (lim.mediaDur - c.in) / sp);
			var e = V.clamp(t, c.start + min, hi);
			o.out = c.in + (e - c.start) * sp;
		}
		// animations keep their place on the timeline (they belong to the picture), so a left trim shifts them inside the clip
		if (c.anims && c.anims.length) o.anims = V.shiftAnims(c.anims, c.start - o.start);
		return o;
	};
	// remove clips; ripple = move the later clips of the same track left by the removed length
	V.removeClips = function (p, ids, ripple) {
		var del = {}; ids.forEach(function (i) { del[i] = 1; });
		var gone = p.clips.filter(function (c) { return del[c.id]; });
		p.clips = p.clips.filter(function (c) { return !del[c.id]; });
		if (ripple) gone.sort(function (a, b) { return b.start - a.start; }).forEach(function (g) {
			var d = V.dur(g), e = g.start + d;
			p.clips.forEach(function (c) { if (c.track === g.track && c.start >= e - 1e-4) c.start = Math.max(0, c.start - d); });
		});
		return p;
	};
	// cut the range [a, b) out of every unlocked track and close the gap (Camtasia's "ripple delete selection")
	V.removeRange = function (p, a, b, newId) {
		if (!(b > a)) return p;
		var locked = {}; p.tracks.forEach(function (t) { if (t.lock) locked[t.id] = 1; });
		var out = [];
		p.clips.forEach(function (c) {
			if (locked[c.track]) { out.push(c); return; }
			var s = c.start, e = V.end(c);
			if (e <= a + 1e-6) { out.push(c); return; }
			if (s >= b - 1e-6) { c.start = s - (b - a); out.push(c); return; }
			if (s < a) { var L = JSON.parse(JSON.stringify(c)); L.out = V.srcAt(c, a); L.fout = 0; if (V.isGfx(c) || c.type === "image") { L.in = 0; L.out = (a - s) * (c.speed || 1); } if (c.anims && c.anims.length) L.anims = V.splitAnims(c, a - s).left; V.timerCut(c, L, s); V.capCut(c, L, s); out.push(L); }
			if (e > b) { var R = JSON.parse(JSON.stringify(c)); R.id = newId ? newId() : c.id + "r"; R.in = V.srcAt(c, b); R.start = a; R.fin = 0; R.xin = 0; if (V.isBg(c) && s < a) R.shape.off = V.bgTime(c, a); if (V.isGfx(c) || c.type === "image") { R.in = 0; R.out = (e - b) * (c.speed || 1); } if (s >= a) R.id = c.id; if (c.anims && c.anims.length) { var sr = V.splitAnims(c, b - s); V.setBase(R, sr.base); R.anims = sr.right; } V.timerCut(c, R, b); V.capCut(c, R, b); out.push(R); }
		});
		p.clips = out;
		return p;
	};
	// the clip right after c on its track when they touch (for cross-fades)
	V.nextTouching = function (p, c) {
		var e = V.end(c), cs = V.onTrack(p, c.track);
		for (var j = 0; j < cs.length; j++) if (cs[j] !== c && Math.abs(cs[j].start - e) < 2e-3) return cs[j];
		return null;
	};
	V.prevTouching = function (p, c) {
		var cs = V.onTrack(p, c.track);
		for (var j = 0; j < cs.length; j++) if (cs[j] !== c && Math.abs(V.end(cs[j]) - c.start) < 2e-3) return cs[j];
		return null;
	};

	/* ---------- what shows and what sounds at time t ---------- */
	// fade-in / fade-out / cross-fade envelope of a clip at timeline time t (0..1). Cross-fade: the clip starts showing xin seconds early
	// (its pre-roll) over the clip before it, fading in; the clip before keeps going to its end underneath.
	V.envelope = function (c, t) {
		if (c._w1 != null && (t < c._w0 - EPS || t >= c._w1 - EPS)) return 0;   // a clip inside a group shows only where the group does
		var s = c.start, e = V.end(c), g = 1;
		if (c.xin > 0 && t < s) g *= V.clamp((t - (s - c.xin)) / c.xin, 0, 1);
		else if (t < s) return 0;
		if (t >= e) return 0;
		if (c.fin > 0 && t >= s) g *= V.clamp((t - s) / c.fin, 0, 1);
		if (c.fout > 0) g *= V.clamp((e - t) / c.fout, 0, 1);
		return g;
	};
	V.active = function (c, t) { return t >= c.start - (c.xin || 0) - EPS && t < V.end(c) - EPS && (c._w1 == null || (t >= c._w0 - EPS && t < c._w1 - EPS)); };
	// visible layers at t, bottom first: [{ clip, src, alpha }]. tracks[0] is the top track.
	V.layersAt = function (p, t) {
		var out = [];
		for (var j = p.tracks.length - 1; j >= 0; j--) {
			var tr = p.tracks[j]; if (tr.hide) continue;
			var cs = V.onTrack(p, tr.id);
			for (var k = 0; k < cs.length; k++) {
				var c = cs[k]; if (c.type === "audio" || !V.active(c, t)) continue;
				var pos = V.posAt(c, t), a = V.envelope(c, t) * pos.op; if (a <= 0.001) continue;
				out.push({ clip: c, src: Math.max(0, V.srcAt(c, t)), alpha: Math.min(1, a), pos: pos });
			}
		}
		return out;
	};
	// gain of a clip's sound at t (volume x fades x cross-fades in and out); 0 when silent
	V.gainAt = function (p, c, t) {
		var tr = V.track(p, c.track); if (!tr || tr.mute || c.mute) return 0;
		if ((c.type !== "audio" && c.type !== "video") || c.noAudio) return 0;
		var g = V.envelope(c, t) * (c.vol == null ? 1 : c.vol);
		var nx = V.nextTouching(p, c);
		if (nx && nx.xin > 0) { var e = V.end(c); if (t > e - nx.xin) g *= V.clamp((e - t) / nx.xin, 0, 1); }
		if (c._g) for (var i = 0; i < c._g.length && g > 0; i++) { var q = c._g[i]; g *= V.envelope(q, t) * (q.vol == null ? 1 : q.vol); }   // the groups it is in: their fades and volume
		return g;
	};
	V.audibleAt = function (p, t, hasAudio) {
		return p.clips.filter(function (c) { return (c.type === "audio" || c.type === "video") && (!hasAudio || hasAudio(c)) && V.active(c, t) && V.gainAt(p, c, t) > 0; });
	};
	// gain for n output samples at rate starting at t0 (one value per sample)
	// extra(t) (optional) = a further gain at timeline time t (the clip's audio effects: leveler, compressor, ducking)
	V.gainCurve = function (p, c, t0, n, rate, extra) {
		var g = new Float32Array(n), step = Math.max(1, Math.floor(rate / 400));   // envelope sampled every 2.5 ms and held: smooth enough, cheap
		for (var i = 0; i < n; i += step) { var tt = t0 + i / rate, v = V.gainAt(p, c, tt); if (v > 0 && extra) v *= extra(tt); for (var k = i; k < Math.min(n, i + step); k++) g[k] = v; }
		return g;
	};

	/* ---------- audio maths ---------- */
	// add a clip's sound into out channels. buf = { start (source seconds of sample 0), rate, ch: [Float32Array] }; s0 = source time at out[i0];
	// ds = source seconds per output sample (speed / out rate); gain per output sample. Catmull-Rom interpolation.
	V.mixInto = function (out, i0, n, buf, s0, ds, gain) {
		var chs = buf.ch, len = chs[0].length;
		for (var c = 0; c < out.length; c++) {
			var src = chs[Math.min(c, chs.length - 1)], dst = out[c];
			for (var i = 0; i < n; i++) {
				var g = gain ? gain[i] : 1; if (g === 0) continue;
				var x = (s0 + i * ds - buf.start) * buf.rate, k = Math.floor(x), f = x - k;
				if (k < 0 || k >= len) continue;
				var y0 = src[k > 0 ? k - 1 : 0], y1 = src[k], y2 = src[k + 1 < len ? k + 1 : k], y3 = src[k + 2 < len ? k + 2 : len - 1];
				var v = y1 + 0.5 * f * (y2 - y0 + f * (2 * y0 - 5 * y1 + 4 * y2 - y3 + f * (3 * (y1 - y2) + y3 - y0)));
				dst[i0 + i] += v * g;
			}
		}
	};
	V.resample = function (chs, from, to) {
		if (from === to) return chs.map(function (x) { return x.slice(); });
		var n = Math.floor(chs[0].length * to / from), out = chs.map(function () { return new Float32Array(n); });
		V.mixInto(out, 0, n, { start: 0, rate: from, ch: chs }, 0, 1 / to, null);
		return out;
	};
	V.peak = function (chs) { var m = 0; chs.forEach(function (c) { for (var i = 0; i < c.length; i++) { var a = Math.abs(c[i]); if (a > m) m = a; } }); return m; };
	// soft limiter so a mix never clips: |x| <= 1
	V.limit = function (chs) { chs.forEach(function (c) { for (var i = 0; i < c.length; i++) { var x = c[i]; if (x > 0.95) c[i] = 0.95 + 0.05 * Math.tanh((x - 0.95) / 0.05); else if (x < -0.95) c[i] = -0.95 - 0.05 * Math.tanh((-x - 0.95) / 0.05); } }); };
	// biquad coefficients of ITU-R BS.1770 K-weighting at any sample rate (Brecht De Man's bilinear design: equals the standard's 48 kHz table)
	function biquad(type, fs, f0, G, Q) {
		var K = Math.tan(Math.PI * f0 / fs), a0 = 1 + K / Q + K * K;
		if (type === "shelf") {
			var Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416);
			return { b: [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0], a: [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0] };
		}
		return { b: [1, -2, 1], a: [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0] };
	}
	// biquad over x; st (optional) carries the filter state between calls at st[o..o+3]
	function filt(x, f, st, o) {
		o = o || 0; var y = new Float32Array(x.length), x1 = st ? st[o] : 0, x2 = st ? st[o + 1] : 0, y1 = st ? st[o + 2] : 0, y2 = st ? st[o + 3] : 0, b = f.b, a = f.a;
		for (var i = 0; i < x.length; i++) { var v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
		if (st) { st[o] = x1; st[o + 1] = x2; st[o + 2] = y1; st[o + 3] = y2; }
		return y;
	}
	// integrated loudness in LUFS (EBU R128: 400 ms blocks, 75% overlap, -70 LUFS absolute and -10 LU relative gates). -Infinity for silence.
	// A meter so long clips can be measured window by window: push(channels) as often as needed, then result().
	V.LufsMeter = function (rate) {
		this.rate = rate; this.sh = biquad("shelf", rate, 1681.974450955533, 3.999843853973347, 0.7071752369554196); this.hp = biquad("hp", rate, 38.13547087602444, 0, 0.5003270373238773);
		this.st = []; this.q = Math.round(0.1 * rate); this.acc = 0; this.cnt = 0; this.sub = []; this.peak = 0;
	};
	V.LufsMeter.prototype.push = function (chs) {
		var n = chs[0].length, self = this;
		while (this.st.length < chs.length) this.st.push([0, 0, 0, 0, 0, 0, 0, 0]);
		var w = chs.map(function (x, c) { var s = self.st[c]; return filt(filt(x, self.sh, s, 0), self.hp, s, 4); });
		for (var c = 0; c < chs.length; c++) { var x = chs[c]; for (var k = 0; k < n; k++) { var a = x[k] < 0 ? -x[k] : x[k]; if (a > this.peak) this.peak = a; } }
		for (var i = 0; i < n; i++) {
			var e = 0; for (var c2 = 0; c2 < w.length; c2++) e += w[c2][i] * w[c2][i];
			this.acc += e; if (++this.cnt === this.q) { this.sub.push(this.acc / this.q); this.acc = 0; this.cnt = 0; }
		}
	};
	V.LufsMeter.prototype.result = function () {
		var z = [], s = this.sub; for (var j = 0; j + 4 <= s.length; j++) z.push((s[j] + s[j + 1] + s[j + 2] + s[j + 3]) / 4);
		var L = function (v) { return -0.691 + 10 * Math.log10(v); };
		var g1 = z.filter(function (v) { return L(v) > -70; }); if (!g1.length) return -Infinity;
		var m1 = g1.reduce(function (a, b) { return a + b; }, 0) / g1.length, rel = L(m1) - 10;
		var g2 = g1.filter(function (v) { return L(v) > rel; }); if (!g2.length) return -Infinity;
		return L(g2.reduce(function (a, b) { return a + b; }, 0) / g2.length);
	};
	V.lufs = function (chs, rate) { var m = new V.LufsMeter(rate); m.push(chs); return m.result(); };
	// volume (linear) that brings a clip to the target loudness without its peak going over ceilingDb
	V.normalizeGain = function (lufs, peak, target, ceilingDb) {
		if (!isFinite(lufs) || !(peak > 0)) return 1;
		var g = Math.pow(10, (target - lufs) / 20), cap = Math.pow(10, (ceilingDb == null ? -1 : ceilingDb) / 20) / peak;
		return V.clamp(Math.min(g, cap), 0.01, 16);
	};
	V.db = function (g) { return g > 0 ? 20 * Math.log10(g) : -Infinity; };
	V.fromDb = function (d) { return Math.pow(10, d / 20); };
	// planar Float32 channels -> 16-bit PCM WAV (ArrayBuffer); the preview plays noise-removed sound from it at other speeds with the pitch kept
	V.wav16 = function (ch, rate) {
		var n = ch[0].length, k = ch.length, buf = new ArrayBuffer(44 + n * k * 2), dv = new DataView(buf), i, c, o = 44;
		function str(p, s) { for (var j = 0; j < s.length; j++) dv.setUint8(p + j, s.charCodeAt(j)); }
		str(0, "RIFF"); dv.setUint32(4, 36 + n * k * 2, true); str(8, "WAVE"); str(12, "fmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, k, true);
		dv.setUint32(24, rate, true); dv.setUint32(28, rate * k * 2, true); dv.setUint16(32, k * 2, true); dv.setUint16(34, 16, true); str(36, "data"); dv.setUint32(40, n * k * 2, true);
		for (i = 0; i < n; i++) for (c = 0; c < k; c++) { var v = Math.max(-1, Math.min(1, ch[c][i])); dv.setInt16(o, v < 0 ? Math.round(v * 32768) : Math.round(v * 32767), true); o += 2; }
		return buf;
	};
	// long sounds are noise-removed piece by piece: [{r0, r1 (samples read), i0, i1 (samples kept)}]; each piece starts `pre` seconds early
	// so the AI model has warmed up by the part that is kept (the same warm-up the noise remover uses between its own 10 s chunks)
	V.dnPieces = function (n, rate, pieceSec, preSec) {
		var len = Math.max(1, Math.round(pieceSec * rate)), pre = Math.max(0, Math.round((preSec || 0) * rate)), out = [];
		for (var i0 = 0; i0 < n; i0 += len) { var i1 = Math.min(n, i0 + len); out.push({ r0: Math.max(0, i0 - pre), r1: i1, i0: i0, i1: i1 }); }
		if (!out.length) out.push({ r0: 0, r1: n, i0: 0, i1: n });
		return out;
	};
	// noise-removed sound is stored as 16-bit numbers (half the space of 32-bit floats, still far below hearing)
	V.toI16 = function (x) { var y = new Int16Array(x.length); for (var i = 0; i < x.length; i++) { var v = x[i]; y[i] = v >= 1 ? 32767 : v <= -1 ? -32768 : v < 0 ? Math.round(v * 32768) : Math.round(v * 32767); } return y; };
	V.fromI16 = function (y, out, off) { off = off || 0; for (var i = 0; i < y.length; i++) { var v = y[i]; out[off + i] = v < 0 ? v / 32768 : v / 32767; } return out; };
	// waveform: max |x| per bin -> Uint8Array (0..255)
	V.peaks = function (chs, rate, perSec) {
		var bin = Math.max(1, Math.round(rate / perSec)), n = Math.ceil(chs[0].length / bin), out = new Uint8Array(n);
		for (var b = 0; b < n; b++) { var m = 0; for (var c = 0; c < chs.length; c++) { var x = chs[c]; for (var i = b * bin, e = Math.min(x.length, i + bin); i < e; i++) { var a = x[i] < 0 ? -x[i] : x[i]; if (a > m) m = a; } } out[b] = Math.min(255, Math.round(Math.sqrt(m) * 255)); }
		return out;
	};

	/* ---------- picture ---------- */
	// where a source picture lands on the W x H frame: fitted inside (contain), scaled about its centre, centred at (x, y) as fractions; crop as fractions
	V.place = function (sw, sh, c, W, H) {
		var cr = c.crop || { l: 0, t: 0, r: 0, b: 0 }, sx = sw * cr.l, sy = sh * cr.t, cw = sw * Math.max(0.01, 1 - cr.l - cr.r), ch = sh * Math.max(0.01, 1 - cr.t - cr.b);
		var k = Math.min(W / sw, H / sh) * (c.scale == null ? 1 : c.scale), dw = cw * k, dh = ch * k;
		// the crop keeps the remaining part where it was in the uncropped picture
		var fullW = sw * k, fullH = sh * k, left = (c.x == null ? 0.5 : c.x) * W - fullW / 2 + sx * k, top = (c.y == null ? 0.5 : c.y) * H - fullH / 2 + sy * k;
		return { sx: sx, sy: sy, sw: cw, sh: ch, dx: left, dy: top, dw: dw, dh: dh };
	};
	V.hit = function (r, x, y, pad) { pad = pad || 0; return x >= r.dx - pad && x <= r.dx + r.dw + pad && y >= r.dy - pad && y <= r.dy + r.dh + pad; };
	V.EXPORT_SIZES = [["project", "Same as the project"], ["2160", "4K (2160p)"], ["1440", "1440p"], ["1080", "1080p (Full HD)"], ["720", "720p"], ["480", "480p"]];
	// export size for a preset: the short side becomes the preset, aspect kept, even numbers
	V.exportSize = function (p, preset) {
		var w = p.w, h = p.h;
		if (preset && preset !== "project") { var k = (+preset) / Math.min(w, h); w = w * k; h = h * k; }
		return { w: Math.max(2, Math.round(w / 2) * 2), h: Math.max(2, Math.round(h / 2) * 2) };
	};
	V.QUALITY = { high: 0.14, balanced: 0.09, small: 0.055 };   // bits per pixel per frame
	V.bitrate = function (w, h, fps, q) { var bpp = V.QUALITY[q] || V.QUALITY.balanced; return Math.round(V.clamp(w * h * Math.min(fps, 60) * bpp * (fps > 30 ? 0.75 : 1), 400e3, 80e6)); };
	V.avcCodec = function (w, h, fps) {
		var mbs = Math.ceil(w / 16) * Math.ceil(h / 16), rate = mbs * fps, lv = [[11880, 396, "15"], [40500, 1620, "1e"], [108000, 3600, "1f"], [216000, 5120, "20"], [245760, 8192, "28"], [522240, 8704, "2a"], [589824, 22080, "32"], [983040, 36864, "33"], [2073600, 36864, "34"], [4177920, 139264, "3c"], [8355840, 139264, "3d"], [16711680, 139264, "3e"]];
		for (var j = 0; j < lv.length; j++) if (rate <= lv[j][0] && mbs <= lv[j][1]) return "avc1.6400" + lv[j][2];
		return "avc1.64003e";
	};


	/* ---------- animations (Camtasia-style: each one moves the clip from where it is to new values over a stretch of time) ---------- */
	// an animation: { id, t (start, seconds after the clip's start), d (length), ease, to: {props at its end}, from: {props at its start, optional},
	// kind (the preset it came from, for its name) }. Props: x, y (centre as a share of the frame), scale, rot (degrees), op (0..1), cl ct cr cb (crop).
	// The state before the first animation is the clip's own values; after an animation its "to" values hold. "from" values only apply while it
	// runs (a slide in starts off the frame and ends where the clip is). Preview and export both draw through posAt, so they always agree.
	V.ANIM_PROPS = ["x", "y", "scale", "rot", "op", "cl", "ct", "cr", "cb"];
	V.EASES = [["inout", "Smooth (ease in and out)"], ["linear", "Linear (steady)"], ["out", "Ease out (slows down at the end)"], ["in", "Ease in (speeds up)"], ["back", "Overshoot (bounces past, then settles)"]];
	V.ease = function (name, u) {
		u = V.clamp(u, 0, 1);
		switch (name) {
			case "linear": return u;
			case "in": return u * u * u;
			case "out": return 1 - Math.pow(1 - u, 3);
			case "back": var k = 1.70158, v = u - 1; return 1 + (k + 1) * v * v * v + k * v * v;
			default: return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
		}
	};
	function num(x, d) { x = +x; return isFinite(x) ? x : d; }
	function cleanProps(o) {
		if (!o || typeof o !== "object") return null;
		var r = {}, any = false;
		V.ANIM_PROPS.forEach(function (k) {
			if (o[k] == null || !isFinite(+o[k])) return;
			var v = +o[k];
			if (k === "scale") v = V.clamp(v, 0.01, 40); else if (k === "op") v = V.clamp(v, 0, 1); else if (k.length === 2 && k[0] === "c") v = V.clamp(v, 0, 0.95); else if (k === "rot") v = V.clamp(v, -36000, 36000); else v = V.clamp(v, -20, 20);
			r[k] = v; any = true;
		});
		return any ? r : null;
	}
	// animations read from a file / storage: keep only sane ones, sorted by start
	V.cleanAnims = function (arr) {
		if (!Array.isArray(arr) || !arr.length) return null;
		var out = arr.filter(function (a) { return a && typeof a === "object"; }).map(function (a) {
			var o = { id: String(a.id || V.uid("a")).slice(0, 40), t: num(a.t, 0), d: V.clamp(num(a.d, 1), 0.02, 3600), ease: V.EASES.some(function (e) { return e[0] === a.ease; }) ? a.ease : "inout", kind: String(a.kind || "custom").slice(0, 20) };
			var to = cleanProps(a.to), from = cleanProps(a.from); if (to) o.to = to; if (from) o.from = from;
			return o;
		}).filter(function (a) { return a.to || a.from; });
		out.sort(function (x, y) { return x.t - y.t; });
		return out.length ? out : null;
	};
	// the clip's own (un-animated) values
	V.baseState = function (c) {
		var cr = c.crop || {};
		return { x: c.x == null ? 0.5 : c.x, y: c.y == null ? 0.5 : c.y, scale: c.scale == null ? 1 : c.scale, rot: c.rot || 0, op: c.op == null ? 1 : c.op, cl: cr.l || 0, ct: cr.t || 0, cr: cr.r || 0, cb: cr.b || 0 };
	};
	V.setBase = function (c, s) { c.x = s.x; c.y = s.y; c.scale = s.scale; c.rot = s.rot; c.op = s.op; c.crop = { l: s.cl, t: s.ct, r: s.cr, b: s.cb }; return c; };
	function sortedAnims(c) { return (c.anims || []).slice().sort(function (a, b) { return a.t - b.t; }); }
	function lerpState(s, a, u) {
		var f = Object.assign({}, s, a.from || {}), g = Object.assign({}, s, a.to || {}), o = {};
		V.ANIM_PROPS.forEach(function (k) { o[k] = f[k] + (g[k] - f[k]) * u; });
		return o;
	}
	// state at rel seconds after the clip's start (flat props)
	V.stateAt = function (c, rel) {
		var s = V.baseState(c), L = sortedAnims(c);
		for (var j = 0; j < L.length; j++) {
			var a = L[j];
			if (rel >= a.t + a.d - EPS) { if (a.to) s = Object.assign(s, a.to); continue; }
			if (rel < a.t) break;
			s = lerpState(s, a, V.ease(a.ease, (rel - a.t) / a.d));
		}
		return s;
	};
	// what the compositor needs at timeline time t: { x, y, scale, rot, op, crop }
	V.posAt = function (c, t) {
		var s = c.anims && c.anims.length ? V.stateAt(c, t - c.start) : V.baseState(c);
		return { x: s.x, y: s.y, scale: s.scale, rot: s.rot, op: s.op, crop: { l: s.cl, t: s.ct, r: s.cr, b: s.cb } };
	};
	// the animation running at rel (strictly inside it, more than tol from both ends), or null
	V.animRunning = function (c, rel, tol) {
		tol = tol == null ? 1e-3 : tol; var L = c.anims || [];
		for (var j = 0; j < L.length; j++) if (rel > L[j].t + tol && rel < L[j].t + L[j].d - tol) return L[j];
		return null;
	};
	// who decides prop k at rel: the last animation that has ended by then and sets k in its "to" (edit that one's end value), else the clip itself
	V.propOwner = function (c, rel, k, tol) {
		tol = tol == null ? 1e-3 : tol; var L = sortedAnims(c), own = null;
		L.forEach(function (a) { if (a.t + a.d <= rel + tol && a.to && a.to[k] != null) { if (!own || a.t + a.d >= own.t + own.d) own = a; } });
		return own;
	};
	// set prop k to v as seen at rel: on the animation that decides it there, else on the clip (moving text at an animation's end moves that keyframe)
	// the animation that ends at rel (within tol), the latest-starting one when several do
	V.animEndingAt = function (c, rel, tol) {
		tol = tol == null ? 1e-3 : tol; var best = null;
		(c.anims || []).forEach(function (a) { if (Math.abs(a.t + a.d - rel) <= tol && (!best || a.t > best.t)) best = a; });
		return best;
	};
	// with the playhead at an animation's end, a change goes into that animation's end values (adding the prop if it had none: Camtasia's
	// "move it at the end of the arrow"); elsewhere it goes to whoever decides the value there
	V.setPropAt = function (c, rel, k, v, tol) {
		var e = V.animEndingAt(c, rel, tol); if (e) { e.to = e.to || {}; e.to[k] = v; return e; }
		var a = V.propOwner(c, rel, k, tol);
		if (a) { a.to[k] = v; return a; }
		var b = V.baseState(c); b[k] = v; V.setBase(c, b); return null;
	};
	/* corner resize: the opposite corner stays where it is (centre = true: grows from the middle, both ways).
	   r = the clip's box before the drag ({dx, dy, dw, dh, rot}, turned about its own centre), ci = the corner held (0 TL, 1 TR, 2 BR, 3 BL)
	   or the middle of a side (4 left, 5 right, 6 top, 7 bottom) */
	V.CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, 0], [1, 0], [0, -1], [0, 1]];
	V.cornerOpp = function (ci) { return ci < 4 ? (ci + 2) % 4 : ci ^ 1; };
	V.boxCorner = function (r, ci) { var q = V.CORNERS[ci], cx = r.dx + r.dw / 2, cy = r.dy + r.dh / 2; return V.rotPt(cx + q[0] * r.dw / 2, cy + q[1] * r.dh / 2, cx, cy, r.rot || 0); };
	// the new scale for the held corner at pt (frame px). snap = { tx, ty, th }: the corner sticks to those lines (only when the box's
	// edges are level). gx / gy = the lines it ended on
	V.cornerScale = function (r, s0, ci, pt, centre, snap) {
		var A = centre ? { x: r.dx + r.dw / 2, y: r.dy + r.dh / 2 } : V.boxCorner(r, V.cornerOpp(ci)), K = V.boxCorner(r, ci), D = { x: K.x - A.x, y: K.y - A.y };
		var f = ((pt.x - A.x) * D.x + (pt.y - A.y) * D.y) / Math.max(1e-6, D.x * D.x + D.y * D.y), out = { gx: null, gy: null };
		var lo = Math.min(s0, 0.02) / s0, hi = Math.max(s0, 40) / s0; f = V.clamp(f, lo, hi);
		var q = Math.abs((r.rot || 0) % 90);
		if (snap && (q < 0.01 || q > 89.99)) {
			var best = null, tryAx = function (k, list) {
				if (Math.abs(D[k]) < 1) return;
				(list || []).forEach(function (L) { var g = (L - A[k]) / D[k], d = Math.abs(L - (A[k] + f * D[k])); if (d <= snap.th && g >= lo && g <= hi && (!best || d < best.d)) best = { d: d, f: g }; });
			};
			tryAx("x", snap.tx); tryAx("y", snap.ty);
			if (best) {
				f = best.f;
				(snap.tx || []).forEach(function (L) { if (Math.abs(L - (A.x + f * D.x)) < 0.5) out.gx = L; }); (snap.ty || []).forEach(function (L) { if (Math.abs(L - (A.y + f * D.y)) < 0.5) out.gy = L; });
			}
		}
		out.scale = Math.round(s0 * f * 1e5) / 1e5; out.f = f; return out;
	};
	// where the clip goes so the fixed point does not move: r1 = its box at the new scale, still at position p (x, y shares of the frame)
	V.cornerPlace = function (r, r1, p, ci, centre, W, H) {
		var A, B;
		if (centre) { A = { x: r.dx + r.dw / 2, y: r.dy + r.dh / 2 }; B = { x: r1.dx + r1.dw / 2, y: r1.dy + r1.dh / 2 }; }
		else { A = V.boxCorner(r, V.cornerOpp(ci)); B = V.boxCorner(r1, V.cornerOpp(ci)); }
		return { x: Math.round((p.x + (A.x - B.x) / W) * 1e6) / 1e6, y: Math.round((p.y + (A.y - B.y) / H) * 1e6) / 1e6 };
	};
	// set size and position together: the position goes to the animation that decides the size there (unless a later one decides the
	// position), so resizing after a zoom does not move the clip before the zoom
	V.setPlaceAt = function (c, rel, v, tol) {
		var a = V.setPropAt(c, rel, "scale", v.scale, tol);
		["x", "y"].forEach(function (k) {
			var o = V.propOwner(c, rel, k, tol);
			if (a && (!o || o.t + o.d < a.t + a.d)) a.to[k] = v[k]; else V.setPropAt(c, rel, k, v[k], tol);
		});
		return a;
	};
	// shift all animations by dt (seconds inside the clip)
	V.shiftAnims = function (anims, dt) { return (anims || []).map(function (a) { var o = JSON.parse(JSON.stringify(a)); o.t = Math.round((o.t + dt) * 1e6) / 1e6; return o; }); };
	// cut a clip's animations at rel: left = those starting before it, right = those still going (times from the cut; a running one keeps a
	// negative start so it carries on exactly), base = the right half's own values (everything that had ended by then)
	V.splitAnims = function (c, rel) {
		var L = sortedAnims(c), b = V.baseState(c), left = [], right = [];
		L.forEach(function (a) {
			if (a.t < rel - EPS) left.push(JSON.parse(JSON.stringify(a)));
			if (a.t + a.d <= rel + EPS) { if (a.to) Object.assign(b, a.to); }
			else { var o = JSON.parse(JSON.stringify(a)); o.t = Math.round((a.t - rel) * 1e6) / 1e6; right.push(o); }
		});
		return { left: left.length ? left : null, right: right.length ? right : null, base: b };
	};
	// zoom-n-pan: the values that make the frame show rect (frame pixels, as it looks with state s) filling the W x H frame
	V.zoomToRect = function (s, rect, W, H) {
		var z = Math.min(W / Math.max(1, rect.w), H / Math.max(1, rect.h)), rx = rect.x + rect.w / 2, ry = rect.y + rect.h / 2;
		return { x: (W / 2 + (s.x * W - rx) * z) / W, y: (H / 2 + (s.y * H - ry) * z) / H, scale: V.clamp(s.scale * z, 0.01, 40) };
	};
	// a rectangle of the frame's shape centred at (cx, cy), w wide, kept inside the frame where it fits
	V.frameRect = function (cx, cy, w, W, H) { w = V.clamp(w, 8, W); var h = w * H / W, x = V.clamp(cx - w / 2, 0, W - w), y = V.clamp(cy - h / 2, 0, H - h); return { x: x, y: y, w: w, h: h }; };
	V.ANIM_PRESETS = [
		{ id: "custom", name: "Custom", desc: "Then move it in the preview", at: "here" },
		{ id: "zoomin", name: "Zoom in", desc: "1.5× bigger", at: "here" }, { id: "zoomout", name: "Zoom out", desc: "Back to the full frame", at: "here" },
		{ id: "zoompan", name: "Zoom-n-pan", desc: "Draw a box on the preview", at: "here", rect: true },
		{ id: "autozoom", name: "Auto zoom on clicks", desc: "Zooms to each click of a screen recording", at: "here" },
		{ id: "slidein-l", name: "Slide in", desc: "From the left", at: "start" }, { id: "slidein-r", name: "Slide in", desc: "From the right", at: "start" },
		{ id: "slidein-b", name: "Slide in", desc: "From below", at: "start" }, { id: "slideout-l", name: "Slide out", desc: "To the left", at: "end" },
		{ id: "slideout-r", name: "Slide out", desc: "To the right", at: "end" }, { id: "fadein", name: "Fade in", desc: "From see-through", at: "start" },
		{ id: "fadeout", name: "Fade out", desc: "To see-through", at: "end" }, { id: "scaleup", name: "Scale up", desc: "1.25× bigger", at: "here" },
		{ id: "scaledown", name: "Scale down", desc: "0.8× smaller", at: "here" }, { id: "popin", name: "Pop in", desc: "Grows from nothing", at: "start" },
		{ id: "spin", name: "Spin", desc: "One full turn", at: "here" }, { id: "tilt", name: "Tilt", desc: "Turn 10°", at: "here" }
	];
	V.animPreset = function (id) { for (var j = 0; j < V.ANIM_PRESETS.length; j++) if (V.ANIM_PRESETS[j].id === id) return V.ANIM_PRESETS[j]; return null; };
	// make the animation for a preset: s = the clip's state where it starts, box = { w, h } of the clip on the frame (frame pixels), W x H frame,
	// o = { rect (zoom-n-pan) }. -> { to, from } (either may be missing)
	V.animValues = function (id, s, box, W, H, o) {
		o = o || {}; var bw = box ? box.w : W, bh = box ? box.h : H;
		switch (id) {
			case "zoomin": return { to: { scale: s.scale * 1.5 } };
			case "zoomout": return { to: { x: 0.5, y: 0.5, scale: 1, rot: 0 } };
			case "zoompan": return o.rect ? { to: V.zoomToRect(s, o.rect, W, H) } : null;
			case "scaleup": return { to: { scale: s.scale * 1.25 } };
			case "scaledown": return { to: { scale: s.scale * 0.8 } };
			case "slidein-l": return { from: { x: -(bw / 2) / W - 0.01 } };
			case "slidein-r": return { from: { x: 1 + (bw / 2) / W + 0.01 } };
			case "slidein-b": return { from: { y: 1 + (bh / 2) / H + 0.01 } };
			case "slideout-l": return { to: { x: -(bw / 2) / W - 0.01 } };
			case "slideout-r": return { to: { x: 1 + (bw / 2) / W + 0.01 } };
			case "fadein": return { from: { op: 0 } };
			case "fadeout": return { to: { op: 0 } };
			case "popin": return { from: { scale: Math.max(0.01, s.scale * 0.02), op: 0 } };
			case "spin": return { to: { rot: s.rot + 360 } };
			case "tilt": return { to: { rot: s.rot + 10 } };
			default: return { to: { x: s.x, y: s.y, scale: s.scale, rot: s.rot, op: s.op } };
		}
	};
	// where a new animation of length d goes inside a clip of length len: "start", "end", or at rel ("here"), kept inside the clip
	V.animSlot = function (at, rel, d, len) { d = Math.min(d, Math.max(0.05, len)); var t = at === "start" ? 0 : at === "end" ? len - d : V.clamp(rel, 0, Math.max(0, len - d)); return { t: Math.round(t * 1e6) / 1e6, d: d }; };
	// Custom animation: it ends at the playhead (play = seconds into the clip) when the playhead is inside the clip. Dropped on the clip
	// (drop = seconds into the clip) before the playhead it runs from the drop point to the playhead, however short that makes it;
	// otherwise it takes its normal length d up to the playhead (cut short at the clip's start). null = playhead not in the clip.
	V.customSlot = function (drop, play, d, len) {
		var MIN = 0.04; if (play == null || play < MIN || play > len + 1e-6) return null;
		var end = Math.min(play, len), t = drop != null && drop < end - 1e-6 ? Math.max(0, drop) : Math.max(0, end - d);
		if (end - t < MIN) t = Math.max(0, end - MIN);
		return { t: Math.round(t * 1e6) / 1e6, d: Math.round((end - t) * 1e6) / 1e6 };
	};
	V.animName = function (a) { var p = V.animPreset(a.kind); return p ? p.name + (/^slide/.test(p.id) ? " " + p.desc.toLowerCase() : "") : "Animation"; };

	/* ---------- copy and paste animations ---------- */
	// ids = only these (null = all of the clip's). Each keeps the state it started from; pre = still exactly what its card makes (only its
	// time was changed), so it is made anew for the clip it is pasted on (a slide in comes from outside the frame whatever the clip's size)
	V.copyAnims = function (c, ids) {
		var L = sortedAnims(c).filter(function (a) { return !ids || ids.indexOf(a.id) >= 0; }); if (!L.length) return null;
		return { v: 1, clip: c.id, media: c.media || "", dur: V.dur(c), base: V.baseState(c), items: L.map(function (a) {
			var pre = false, w = /^(custom|zoompan|autozoom)$/.test(a.kind) || !V.animPreset(a.kind) ? null : V.animValues(a.kind, V.stateAt(c, a.t), null, 1, 1);
			if (w) pre = ["to", "from"].every(function (k) {
				var x = a[k] || {}, y = w[k] || {}, kx = Object.keys(x);
				return kx.length === Object.keys(y).length && kx.every(function (q) { return y[q] != null && (Math.abs(x[q] - y[q]) < 1e-4 || (/^slide/.test(a.kind) && (x[q] < 0 ? y[q] < 0 : x[q] > 1 && y[q] > 1))); });
			});
			return { a: JSON.parse(JSON.stringify(a)), z: !!(a.to && a.to.scale != null && Math.abs(a.to.scale - V.stateAt(c, a.t).scale) > 1e-6), pre: pre };
		}) };
	};
	// the values of a copied animation for clip c. The same clip, or another part of the same file: exactly the same framing. Another clip:
	// the same change from where that clip sits (2x bigger, 10% to the right). s = its state there, box = its size on the frame
	V.pasteValues = function (cb, it, c, s, box, W, H) {
		var a = it.a, sb = cb.base, tb = V.baseState(c), same = c.id === cb.clip || (cb.media && c.media === cb.media), z = same ? 1 : tb.scale / Math.max(1e-6, sb.scale);
		if (it.pre) return V.animValues(a.kind, s, box, W, H);
		function map(o) {
			if (!o) return null; var r = Object.assign({}, o); if (same) return r; var f = it.z ? z : 1;
			if (r.scale != null) r.scale *= z; if (r.x != null) r.x = tb.x + (r.x - sb.x) * f; if (r.y != null) r.y = tb.y + (r.y - sb.y) * f;
			if (r.rot != null) r.rot = tb.rot + r.rot - sb.rot; if (r.op != null) r.op = V.clamp(r.op * tb.op / Math.max(1e-6, sb.op), 0, 1);
			return r;
		}
		var out = {}, to = map(a.to), from = map(a.from); if (to) out.to = to; if (from) out.from = from; return out;
	};
	// a free stretch for one animation of length d from rel on, among the others (it moves behind the ones in the way, and gets shorter
	// when the room ends sooner). null = no room
	V.pasteSlot = function (anims, rel, d, len) {
		var L = sortedAnims({ anims: anims }), MIN = Math.min(0.1, d), t = V.clamp(rel, 0, Math.max(0, len - MIN));
		L.forEach(function (a) { if (t < a.t + a.d - 1e-6 && t + MIN > a.t + 1e-6) t = Math.max(t, a.t + a.d); });
		var end = len; L.forEach(function (a) { if (a.t >= t - 1e-6) end = Math.min(end, a.t); });
		return end - t >= MIN - 1e-6 ? { t: r6(t), d: r6(Math.min(d, end - t)) } : null;
	};
	function r6(v) { return Math.round(v * 1e6) / 1e6; }
	// when the copied animations play on a clip of length len. at = seconds into the clip (they start there), null = the same times as in
	// the copied clip: those that ended with that clip end with this one too, and a shorter clip gets them closer together
	V.pasteTimes = function (cb, at, len) {
		var L = cb.items.map(function (q) { return { t: q.a.t, d: q.a.d }; }), t0 = L[0].t, end = 0, k = 1; L.forEach(function (q) { end = Math.max(end, q.t + q.d); });
		if (at != null) {
			var span = end - t0, room = len - at; if (span > room) { if (room < span * 0.25) { at = Math.max(0, len - span); room = len - at; } k = Math.min(1, room / span); }
			return L.map(function (q) { return { t: r6(at + (q.t - t0) * k), d: r6(Math.max(0.02, q.d * k)) }; });
		}
		var tail = L.map(function (q) { return q.t > 0.25 && cb.dur - q.t - q.d < 0.25; });
		if (L.length === 1) { var d1 = Math.min(L[0].d, len); return [{ t: r6(tail[0] ? len - d1 : V.clamp(L[0].t, Math.min(0, L[0].t), len - d1)), d: r6(d1) }]; }
		if (len < cb.dur && (end > len + 1e-6 || tail.some(Boolean))) return L.map(function (q) { return { t: r6(q.t * len / cb.dur), d: r6(Math.max(0.02, q.d * len / cb.dur)) }; });
		return L.map(function (q, i) { return { t: r6(q.t + (tail[i] ? len - cb.dur : 0)), d: q.d }; });
	};
	// paste on clip c. at as above; boxOf(state) -> { w, h } of the clip on the frame. One animation never removes another one; several
	// take the place of the ones they meet (same times: of all). -> the new ids, null = no room
	V.pasteAnims = function (c, cb, at, boxOf, W, H) {
		var len = V.dur(c), many = cb.items.length > 1, T = V.pasteTimes(cb, at, len), keep = c.anims || [], ids = [];
		if (many) keep = at == null ? [] : keep.filter(function (a) { return !T.some(function (q) { return q.t < a.t + a.d - 1e-6 && a.t < q.t + q.d - 1e-6; }); });
		else { var sl = V.pasteSlot(keep, T[0].t, T[0].d, len); if (!sl) return null; T = [sl]; }
		var now = Object.assign({}, c, { anims: keep.slice() });
		cb.items.forEach(function (it, i) {
			var s = V.stateAt(now, T[i].t), v = V.pasteValues(cb, it, c, s, boxOf ? boxOf(s) : null, W, H); if (!v) return;
			var a = { id: V.uid("a"), t: T[i].t, d: T[i].d, ease: it.a.ease, kind: it.a.kind }; if (v.to) a.to = v.to; if (v.from) a.from = v.from;
			now.anims.push(a); ids.push(a.id);
		});
		c.anims = V.cleanAnims(now.anims); return ids;
	};

	/* ---------- preview view: zoom and pan of the canvas inside the stage ---------- */
	// fit the W x H frame into a cw x ch stage with margin pixels around it -> { k (stage px per frame px), ox, oy (frame origin) }
	V.viewFit = function (cw, ch, W, H, margin) {
		margin = margin == null ? 12 : margin; var k = Math.max(1e-4, Math.min((cw - 2 * margin) / W, (ch - 2 * margin) / H));
		return { k: k, ox: (cw - W * k) / 2, oy: (ch - H * k) / 2 };
	};
	// zoom to k2 keeping the stage point (px, py) over the same frame point
	V.viewZoomAt = function (v, k2, px, py) { var fx = (px - v.ox) / v.k, fy = (py - v.oy) / v.k; return { k: k2, ox: px - fx * k2, oy: py - fy * k2 }; };
	V.ZOOM_STEPS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];
	// typed preview zoom: "82", "82%", "1.5x" / "1.5×" -> percent (2..4000) or null
	V.parseZoom = function (txt) {
		var t = String(txt == null ? "" : txt).trim().toLowerCase().replace(/\s+/g, "").replace(",", ".");
		var m = /^(\d+(?:\.\d+)?|\.\d+)(%|x|×)?$/.exec(t); if (!m) return null;
		var v = +m[1]; if (m[2] === "x" || m[2] === "×") v *= 100;
		return isFinite(v) && v >= 2 && v <= 4000 ? Math.round(v * 10) / 10 : null;
	};
	// - / + on the zoom: 1% steps, landing on whole percents
	V.zoomNudge = function (pct, dir, step) { step = step || 1; var r = dir > 0 ? Math.floor(pct / step + 1e-6) * step + step : Math.ceil(pct / step - 1e-6) * step - step; return V.clamp(r, 2, 4000); };
	// automatic line breaks: lines of text no wider than maxW (measure(str) -> width); your own line breaks are kept; 0 / no maxW = none
	V.wrapText = function (measure, s, maxW) {
		var out = [];
		String(s == null ? "" : s).split("\n").forEach(function (para) {
			if (!(maxW > 0) || measure(para) <= maxW) { out.push(para); return; }
			var words = para.split(/( +)/), line = "";
			for (var i = 0; i < words.length; i++) {
				var w = words[i]; if (!w) continue;
				var tryL = line + w;
				if (measure(tryL.replace(/ +$/, "")) <= maxW || !line.trim()) {
					if (!line.trim() && measure(w) > maxW && w.trim()) {   // one word wider than the box: break it by letters
						var part = line;
						for (var j = 0; j < w.length; j++) { if (part && measure(part + w[j]) > maxW) { out.push(part); part = ""; } part += w[j]; }
						line = part;
					} else line = tryL;
				} else { out.push(line.replace(/ +$/, "")); line = /^ +$/.test(w) ? "" : w; }
			}
			out.push(line.replace(/ +$/, ""));
		});
		return out;
	};
	// noise-removal strength 0..1 -> how much of the original is mixed back (same rule as MESDenoise.mix): 1 = none, 0 = all of it
	V.dnLim = function (s) { s = V.clamp(s == null ? 1 : +s, 0, 1); return s >= 0.995 ? 0 : Math.pow(10, -2 * s); };
	// sound at strength s from the original (dry) and the fully cleaned sound (wet)
	// "Keep a quiet voice": while someone speaks, part of the original sound is mixed back (db = how far below the cleaned sound, 0 = off),
	// so a quiet or distant voice the AI thinned out comes back; the pauses stay as clean as before. Speech = 10 ms frames of the cleaned
	// sound more than 10 dB over its own quiet level (10th percentile), held 60 ms before and 300 ms after, with 30 ms ramps.
	V.KEEP_VOICE = [[0, "No (fully cleaned)"], [20, "A little"], [12, "Some"], [6, "A lot"]];
	V.dnSpeech = function (wet, rate) {
		var F = Math.max(1, Math.round(rate / 100)), nf = Math.ceil(wet.length / F), e = new Float32Array(nf), f, i;
		for (f = 0; f < nf; f++) { var a = f * F, b = Math.min(wet.length, a + F), q = 0; for (i = a; i < b; i++) q += wet[i] * wet[i]; e[f] = 10 * Math.log10(q / Math.max(1, b - a) + 1e-12); }
		var live = Array.prototype.filter.call(e, function (x) { return x > -100; }).sort(function (x, y) { return x - y; });
		var on = new Float32Array(nf); if (!live.length) return { F: F, env: on };
		var thr = Math.max(live[Math.floor(live.length * 0.1)] + 10, -72);
		for (f = 0; f < nf; f++) if (e[f] > thr) for (i = Math.max(0, f - 6); i <= Math.min(nf - 1, f + 30); i++) on[i] = 1;
		var env = new Float32Array(nf), v = 0;   // ramps: up / down by 1/3 per frame
		for (f = 0; f < nf; f++) { v = on[f] > v ? Math.min(on[f], v + 1 / 3) : Math.max(on[f], v - 1 / 3); env[f] = v; }
		return { F: F, env: env };
	};
	V.dnKeepVoice = function (wet, dry, db, rate) {
		if (!db || !(db > 0)) return wet;
		var g = Math.pow(10, -db / 20), sp = V.dnSpeech(wet, rate), F = sp.F, env = sp.env, n = Math.min(wet.length, dry.length), y = new Float32Array(wet), i;
		for (i = 0; i < n; i++) { var f = i / F, k = f | 0, t = f - k, a = env[k], b = k + 1 < env.length ? env[k + 1] : a, w = g * (a + (b - a) * t); if (w > 0) y[i] = wet[i] + w * (dry[i] - wet[i]); }
		return y;
	};
	V.dnBlend = function (wet, dry, s) { var lim = V.dnLim(s), n = Math.min(wet.length, dry.length), y = new Float32Array(wet.length); for (var i = 0; i < n; i++) y[i] = s <= 0 ? dry[i] : wet[i] * (1 - lim) + dry[i] * lim; return y; };
	// rotate point (x, y) by deg degrees about (cx, cy)
	V.rotPt = function (x, y, cx, cy, deg) { var a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), dx = x - cx, dy = y - cy; return { x: cx + dx * c - dy * s, y: cy + dx * s + dy * c }; };

	/* ---------- magnetic tracks (clips close up to the left, no gaps) ---------- */
	// lay the clips of one track end to end from 0, in their current order (by start; ties keep array order)
	V.pack = function (p, trackId) {
		var t = 0; V.onTrack(p, trackId).forEach(function (c) { c.start = t; t = V.end(c); });
		return p;
	};
	// pack a magnetic track, but a clip linked to clips on non-magnetic layers (a video and its separated sound) moves together with them:
	// it slides left only as far as its partners can too (they move by the same amount and never land on another clip of their layer)
	V.packLinked = function (p, trackId) {
		var t = 0;
		V.onTrack(p, trackId).forEach(function (c) {
			var ps = V.partners(p, c).filter(function (x) { var q = V.track(p, x.track); return x.track !== trackId && !(q && q.mag); });
			var s = t;
			for (var k = 0; k < 60 && ps.length; k++) {
				var s0 = s;
				ps.forEach(function (x) {
					var off = x.start - c.start, a = s + off, d = V.dur(x), ign = {}; ign[x.id] = 1;
					if (a < 0) s = Math.max(s, -off);
					V.onTrack(p, x.track, ign).forEach(function (o) { if (a < V.end(o) - 1e-4 && a + d > o.start + 1e-4) s = Math.max(s, V.end(o) - off); });
				});
				if (Math.abs(s - s0) < 1e-9) break;
			}
			var dl = s - c.start; c.start = s; t = V.end(c);
			if (Math.abs(dl) > 1e-9) ps.forEach(function (x) { x.start = Math.max(0, x.start + dl); });
		});
		return p;
	};
	// put clip id on a magnetic track at the place nearest "want": the others are packed as if it were not there, it goes before the first
	// clip whose middle is after its own middle, then the track is packed again
	V.magnetInsert = function (p, trackId, id, want) {
		var c = V.clip(p, id); if (!c) return p;
		c.track = trackId;
		var ign = {}; ign[id] = 1;
		var others = V.onTrack(p, trackId, ign), t = 0, d = V.dur(c), mid = want + d / 2, k = others.length;
		others.forEach(function (o) { o.start = t; t = V.end(o); });
		for (var j = 0; j < others.length; j++) if (others[j].start + V.dur(others[j]) / 2 >= mid) { k = j; break; }
		var order = others.slice(0, k).concat([c], others.slice(k)); t = 0;
		order.forEach(function (o) { o.start = t; t = V.end(o); });
		return p;
	};
	// pack every magnetic track, then let linked partners follow (called on every edit)
	V.applyMagnets = function (p) {
		var was = {}; p.clips.forEach(function (c) { was[c.id] = c.start; });
		p.tracks.forEach(function (tr) { if (tr.mag) V.packLinked(p, tr.id); });
		// a group moves together: when packing shifts a grouped clip, its group members on non-magnetic tracks shift by the same amount
		// (the leftmost member on a magnetic track sets the amount)
		var lead = {};
		p.clips.forEach(function (c) {
			if (!c.grp || !(V.track(p, c.track) || {}).mag) return;
			var l = lead[c.grp]; if (!l || was[c.id] < was[l.id]) lead[c.grp] = c;
		});
		Object.keys(lead).forEach(function (g) {
			var l = lead[g], d = l.start - was[l.id]; if (Math.abs(d) < 1e-9) return;
			p.clips.forEach(function (c) { if (c.grp === g && !(V.track(p, c.track) || {}).mag) c.start = Math.max(0, was[c.id] + d); });
		});
		V.syncLinks(p); V.cleanGroups(p);
		return p;
	};

	/* ---------- groups: any clips that select, move and delete together (c.grp); unlike links they keep their own timing ---------- */
	V.withGroup = function (p, ids) {
		var set = {}, g = {}; ids.forEach(function (i) { set[i] = 1; var c = V.clip(p, i); if (c && c.grp) g[c.grp] = 1; });
		p.clips.forEach(function (c) { if (c.grp && g[c.grp]) set[c.id] = 1; });
		return p.clips.filter(function (c) { return set[c.id]; }).map(function (c) { return c.id; });
	};
	V.groupOf = function (p, c) { return c && c.grp ? p.clips.filter(function (x) { return x.grp === c.grp; }) : []; };
	V.group = function (p, ids, gid) { var cs = ids.map(function (i) { return V.clip(p, i); }).filter(Boolean); if (cs.length < 2) return null; cs.forEach(function (c) { c.grp = gid; }); V.cleanGroups(p); return gid; };
	V.ungroup = function (p, ids) { var g = {}; ids.forEach(function (i) { var c = V.clip(p, i); if (c && c.grp) g[c.grp] = 1; }); p.clips.forEach(function (c) { if (c.grp && g[c.grp]) c.grp = null; }); return p; };
	// a group left with one clip (the others deleted) is no group
	V.cleanGroups = function (p) { var n = {}; p.clips.forEach(function (c) { if (c.grp) n[c.grp] = (n[c.grp] || 0) + 1; }); p.clips.forEach(function (c) { if (c.grp && n[c.grp] < 2) c.grp = null; }); return p; };

	/* ---------- groups (Camtasia): one clip on one layer that holds its own layers of clips (c.type "group", c.sub = { tracks, clips, marks }).
	   c.in / c.out = the part of the group's own timeline that shows (inner seconds); a group never changes speed. ---------- */
	V.isGroup = function (c) { return !!c && c.type === "group"; };
	V.groupLen = function (c) { return c && c.sub ? V.duration(c.sub) : 0; };
	// every clip of the project, the ones inside groups too (for "which files are used" and the like)
	V.allClips = function (p) { var out = []; (function walk(cs) { cs.forEach(function (c) { out.push(c); if (V.isGroup(c) && c.sub) walk(c.sub.clips); }); })(p.clips); return out; };
	V.groupName = function (p) { var n = 0; V.allClips(p).forEach(function (c) { var m = V.isGroup(c) && /^Group (\d+)$/.exec(c.name || ""); if (m) n = Math.max(n, +m[1]); }); return "Group " + (n + 1); };
	// put clips (ids) in a new group: one clip on the topmost layer they used (or a new layer above when that is taken there); the layers
	// they came from close up when nothing else is on them. A video's linked sound left outside the group is unlinked. -> the group clip
	V.makeGroup = function (p, ids, gid, name, newTrackId) {
		var set = {}; ids.forEach(function (i) { set[i] = 1; });
		var cs = p.clips.filter(function (c) { return set[c.id]; }); if (!cs.length) return null;
		var lk = {}; cs.forEach(function (c) { if (c.link) lk[c.link] = 1; });
		p.clips.forEach(function (c) { if (!set[c.id] && c.link && lk[c.link]) { var k = c.link; V.allClips(p).forEach(function (x) { if (x.link === k) x.link = null; }); } });
		var t0 = Infinity, t1 = 0; cs.forEach(function (c) { t0 = Math.min(t0, Math.max(0, c.start - (c.xin || 0))); t1 = Math.max(t1, V.end(c)); });
		var used = p.tracks.filter(function (t) { return cs.some(function (c) { return c.track === t.id; }); });
		var sub = { tracks: used.map(function (t) { var o = { id: t.id, kind: "v", name: t.name, mute: !!t.mute, hide: !!t.hide, lock: false, mag: !!t.mag }; if (t.h) o.h = t.h; if (t.vw) o.vw = t.vw; if (t.wh) o.wh = t.wh; return o; }),
			clips: cs.map(function (c) { var d = JSON.parse(JSON.stringify(c)); d.start = Math.round((d.start - t0) * 1e6) / 1e6; d.grp = null; return d; }), marks: { in: null, out: null } };
		p.clips = p.clips.filter(function (c) { return !set[c.id]; });
		// the group goes on the bottommost layer the clips used (else a new layer right below them)
		var trk = null; for (var j = used.length - 1; j >= 0; j--) if (V.canPlace(p, used[j].id, t0, t1 - t0)) { trk = used[j]; break; }
		if (!trk) { trk = { id: newTrackId || V.uid("t"), kind: "v", name: "Layer " + (p.tracks.length + 1) }; p.tracks.splice(p.tracks.indexOf(used[used.length - 1]) + 1, 0, trk); }
		var g = V.clipDefaults({ id: gid, type: "group", track: trk.id, start: t0, in: 0, out: Math.max(1e-3, t1 - t0), name: name || "Group", sub: sub, cl: t1 - t0 });
		p.clips.push(g);
		used.forEach(function (t) { if (t !== trk && p.tracks.length > 1 && !p.clips.some(function (c) { return c.track === t.id; })) p.tracks.splice(p.tracks.indexOf(t), 1); });
		return g;
	};
	// take the clips out of a group again, at the same times, cut to the part the group showed; the group's layers come back where the
	// group's layer is. The group's volume is kept (multiplied in); its position, size and animations are not. -> the clips put back
	V.ungroupClip = function (p, gid) {
		var g = V.clip(p, gid); if (!V.isGroup(g)) return null;
		var off = g.start - g.in, a = g.in, b = g.out, kids = [], idm = {}, lm = {};
		g.sub.clips.forEach(function (c) {
			var s = c.start - (c.xin || 0), e = V.end(c); if (e <= a + 1e-6 || s >= b - 1e-6) return;
			var d = JSON.parse(JSON.stringify(c));
			if (d.start < a - 1e-6) { var sp = V.split(d, a, d.id, 1e-4); if (sp) d = sp[1]; d.xin = 0; }
			if (V.end(d) > b + 1e-6) { var sp2 = V.split(d, b, d.id, 1e-4); if (sp2) d = sp2[0]; }
			d.start = Math.round((d.start + off) * 1e6) / 1e6; d.vol = (d.vol == null ? 1 : d.vol) * (g.vol == null ? 1 : g.vol);
			d.id = idm[c.id] = V.uid(V.isGroup(d) ? "g" : "c"); if (d.link) d.link = lm[d.link] || (lm[d.link] = V.uid("L"));
			kids.push(d);
		});
		var gi = p.tracks.indexOf(V.track(p, g.track));
		p.clips = p.clips.filter(function (c) { return c !== g; });
		var map = {}, add = g.sub.tracks.filter(function (t) { return kids.some(function (k) { return k.track === t.id; }); }).map(function (t) { var o = JSON.parse(JSON.stringify(t)); o.id = map[t.id] = V.uid("t"); return o; });
		var empty = !p.clips.some(function (c) { return c.track === g.track; });
		if (add.length) Array.prototype.splice.apply(p.tracks, [Math.max(0, gi), empty ? 1 : 0].concat(add));
		kids.forEach(function (k) { k.track = map[k.track]; p.clips.push(k); });
		return kids;
	};
	// the project as plain clips for playing and exporting sound and reading video frames: every clip inside a group becomes a copy at its
	// timeline time (id "<group id>/<clip id>", its layer likewise) that only plays where its groups show (_w0 / _w1) and carries the groups
	// (_g, timeline-time copies) whose fades and volume multiply its sound. A project with no groups comes back as it is.
	V.flat = function (p) {
		if (!p.clips.some(V.isGroup)) return p;
		var tracks = [], clips = [];
		function walk(sub, pre, chain, flags, w0, w1) {
			sub.tracks.forEach(function (t) { if (!pre) { tracks.push(t); return; } var o = Object.assign({}, t); o.id = pre + t.id; o.mute = !!(t.mute || flags.mute); o.hide = !!(t.hide || flags.hide); tracks.push(o); });
			sub.clips.forEach(function (c) {
				var off = chain.length ? chain[chain.length - 1]._off : 0;
				if (V.isGroup(c)) {
					var tr = V.track(sub, c.track) || {}, ga = Object.assign({}, c); ga.start = c.start + off; ga._off = ga.start - c.in;
					walk(c.sub, pre + c.id + "/", chain.concat([ga]), { mute: !!(flags.mute || tr.mute || c.mute), hide: !!(flags.hide || tr.hide) }, Math.max(w0, ga.start - (c.xin || 0)), Math.min(w1, V.end(ga)));
					return;
				}
				if (!chain.length) { clips.push(c); return; }
				var L = Object.assign({}, c); L.id = pre + c.id; L.track = pre + c.track; L.start = c.start + off; L._o = c; L._g = chain; L._w0 = w0; L._w1 = w1;
				if (L.link) L.link = pre + L.link;
				clips.push(L);
			});
		}
		walk(p, "", [], { mute: false, hide: false }, -Infinity, Infinity);
		return { v: p.v, name: p.name, w: p.w, h: p.h, fps: p.fps, bg: p.bg, tracks: tracks, clips: clips, marks: p.marks, _flat: true };
	};

	/* ---------- linked clips (a video and its separated sound) ---------- */
	V.partners = function (p, c) { return c && c.link ? p.clips.filter(function (x) { return x !== c && x.link === c.link; }) : []; };
	// ids plus the ids of every clip linked to them
	V.withLinks = function (p, ids) {
		var set = {}, links = {}; ids.forEach(function (i) { set[i] = 1; var c = V.clip(p, i); if (c && c.link) links[c.link] = 1; });
		p.clips.forEach(function (c) { if (c.link && links[c.link]) set[c.id] = 1; });
		return Object.keys(set);
	};
	// partners keep the leader's timing: the leader is the video clip (else the first); a partner on a magnetic track is left where the track put it
	V.syncLinks = function (p) {
		var groups = {};
		p.clips.forEach(function (c) { if (c.link) (groups[c.link] = groups[c.link] || []).push(c); });
		Object.keys(groups).forEach(function (k) {
			var g = groups[k]; if (g.length < 2) { g[0].link = null; return; }
			var lead = g.filter(function (c) { return c.type === "video"; })[0] || g[0];
			g.forEach(function (c) {
				if (c === lead) return; var tr = V.track(p, c.track); if (tr && tr.mag && !(V.track(p, lead.track) || {}).mag) return;
				c.start = lead.start; c.in = lead.in; c.out = lead.out; c.speed = lead.speed; c.xin = lead.xin || 0;
			});
		});
		return p;
	};
	// "Separate video and audio": the video's sound becomes its own clip on an audio track (one where it fits, else makeTrack()), linked to it
	V.separateAudio = function (p, id, newId, linkId, makeTrack) {
		var c = V.clip(p, id); if (!c || c.type !== "video" || c.noAudio) return null;
		// the sound goes on the first free layer above the video, nearest first (else makeTrack(c) makes one above it)
		var d = V.dur(c), tr = null, at = p.tracks.indexOf(V.track(p, c.track)), as = p.tracks.slice(0, Math.max(0, at)).reverse().filter(function (t) { return !t.lock; });
		for (var j = 0; j < as.length; j++) if (as[j].mag ? !V.onTrack(p, as[j].id).length : V.canPlace(p, as[j].id, c.start, d)) { tr = as[j]; break; }
		if (!tr) tr = makeTrack ? makeTrack(c) : null; if (!tr) return null;
		var a = V.clipDefaults({ id: newId, type: "audio", media: c.media, track: tr.id, start: c.start, in: c.in, out: c.out, speed: c.speed, vol: c.vol, mute: c.mute, fin: c.fin, fout: c.fout, xin: c.xin,
			clean: c.clean ? JSON.parse(JSON.stringify(c.clean)) : null, lufs: c.lufs, afx: c.afx ? JSON.parse(JSON.stringify(c.afx)) : null, ch: c.ch || null, link: linkId });
		c.link = linkId; c.noAudio = true; c.clean = null; c.afx = null; c.lufs = null; c.ch = null;
		p.clips.push(a);
		return a;
	};
	// put the sound back into the video clip (the separated audio clips of the group are removed)
	V.joinAudio = function (p, id) {
		var c = V.clip(p, id); if (!c) return null;
		var g = [c].concat(V.partners(p, c)), v = g.filter(function (x) { return x.type === "video"; })[0], a = g.filter(function (x) { return x.type === "audio" && x.media === (v && v.media); })[0];
		if (!v) return null;
		if (a) { v.vol = a.vol; v.mute = a.mute; v.clean = a.clean; v.afx = a.afx; v.lufs = a.lufs; v.ch = a.ch || null; p.clips = p.clips.filter(function (x) { return x !== a; }); }
		v.noAudio = false; if (!V.partners(p, v).length) v.link = null;
		return v;
	};
	// "Link video and sound" again after an unlink: the video and the sound clip of the same media. clips = the selected clips; with only one
	// selected, its counterpart is the unlinked clip of the other kind from the same file whose source lines up best. -> {v, a} or null
	V.linkCandidate = function (p, clips) {
		clips = (clips || []).filter(Boolean); if (!clips.length || clips.length > 2 || clips.some(function (c) { return c.link; })) return null;
		var v = clips.filter(function (c) { return c.type === "video"; })[0], a = clips.filter(function (c) { return c.type === "audio"; })[0];
		if (clips.length === 2) return v && a && v.media === a.media ? { v: v, a: a } : null;
		var c = clips[0]; if (c.type !== "video" && c.type !== "audio") return null;
		var zero = function (x) { return x.start - x.in / (x.speed || 1); }, want = c.type === "video" ? "audio" : "video", best = null, bd = Infinity;
		p.clips.forEach(function (x) { if (x === c || x.link || x.type !== want || x.media !== c.media) return; var d = Math.abs(zero(x) - zero(c)) + Math.abs(x.start - c.start) * 0.01; if (d < bd) { bd = d; best = x; } });
		if (!best) return null;
		return c.type === "video" ? { v: c, a: best } : { v: best, a: c };
	};
	// link them: the sound takes the video's timing (start, trim, speed) and the video stays silent so the sound is not heard twice
	V.linkPair = function (p, pair, linkId) {
		if (!pair) return null; pair.v.link = pair.a.link = linkId; pair.v.noAudio = true; V.syncLinks(p); return pair;
	};
	V.unlink = function (p, id) { var c = V.clip(p, id); if (!c || !c.link) return p; var k = c.link; p.clips.forEach(function (x) { if (x.link === k) x.link = null; }); return p; };
	// split clips ids (and their partners) at t; a split pair gets a new link for its right halves. -> ids of the right halves
	V.splitAt = function (p, ids, t, newId, minDur) {
		var all = V.withLinks(p, ids), right = [], relink = {};
		all.forEach(function (id) {
			var c = V.clip(p, id); if (!c) return;
			var r = V.split(c, t, newId(), minDur); if (!r) return;
			if (c.link) { relink[c.link] = relink[c.link] || newId(); r[1].link = relink[c.link]; }
			p.clips.splice(p.clips.indexOf(c), 1, r[0], r[1]); right.push(r[1].id);
		});
		return right;
	};

	/* ---------- audio effects (non-destructive: a gain envelope worked out from the clip's own sound) ---------- */
	// which ears a clip's sound plays in: "" = as recorded; "left" / "right" = that channel in both ears (fixes sound stuck in one ear);
	// "mono" = both channels mixed; "swap" = left and right swapped
	V.CHANNELS = [["", "As recorded (stereo)"], ["left", "Left channel in both ears"], ["right", "Right channel in both ears"], ["mono", "Mix to mono (both ears the same)"], ["swap", "Swap left and right"]];
	V.chanFix = function (buf, mode) {
		if (!buf || !mode || !buf.ch || !buf.ch.length) return buf;
		var L = buf.ch[0], R = buf.ch[1] || L, n = L.length, o;
		if (mode === "left") o = [L, L];
		else if (mode === "right") o = [R, R];
		else if (mode === "swap") o = [R, L];
		else if (mode === "mono") { var m = new Float32Array(n); for (var i = 0; i < n; i++) m[i] = (L[i] + R[i]) * 0.5; o = [m, m]; }
		else return buf;
		return Object.assign({}, buf, { ch: o });
	};
	// one-ear check from the energy of each channel: -> "left" / "right" when one side is over 12 dB louder than the other, else ""
	V.oneEar = function (buf) {
		if (!buf || !buf.ch || buf.ch.length < 2) return "";
		var L = buf.ch[0], R = buf.ch[1], el = 0, er = 0; for (var i = 0; i < L.length; i += 2) { el += L[i] * L[i]; er += R[i] * R[i]; }
		if (el + er < 1e-9) return ""; var db = 10 * Math.log10((el + 1e-12) / (er + 1e-12));
		return db > 12 ? "left" : db < -12 ? "right" : "";
	};
	V.AFX_DEFAULT = {
		level: { on: false, target: -20, maxUp: 12, maxDown: 12, win: 3, gate: -50, lim: true, ceil: -1 },   // lim = limiter: no peak goes above ceil dBFS   // leveler: brings the loudness over a few seconds to the target (dBFS RMS)
		comp: { on: false, thr: -24, ratio: 3, knee: 6, att: 0.01, rel: 0.2, makeup: null },   // compressor (makeup null = automatic)
		duck: { on: false, amt: 12, gate: -45 }   // ducking: this clip is lowered while other clips have sound (music under a voice)
	};
	V.afxOf = function (c) {
		var a = (c && c.afx) || {}, o = {};
		Object.keys(V.AFX_DEFAULT).forEach(function (k) { o[k] = Object.assign({}, V.AFX_DEFAULT[k], a[k] || {}); });
		return o;
	};
	V.afxOn = function (c) { var a = c && c.afx; return !!(a && ((a.level && a.level.on) || (a.comp && a.comp.on) || (a.duck && a.duck.on))); };
	// streaming level meter: RMS and peak (dBFS) of every hop-second block of the (summed) channels
	V.LevelMeter = function (rate, hop) { this.rate = rate; this.hop = hop || 0.01; this.n = Math.max(1, Math.round(rate * this.hop)); this.acc = 0; this.pk = 0; this.cnt = 0; this.rms = []; this.peak = []; };
	V.LevelMeter.prototype.push = function (chs) {
		var nc = chs.length, len = chs[0].length;
		for (var i = 0; i < len; i++) {
			var e = 0, m = 0; for (var c = 0; c < nc; c++) { var x = chs[c][i]; e += x * x; if (x > m) m = x; else if (-x > m) m = -x; }
			this.acc += e / nc; if (m > this.pk) this.pk = m;
			if (++this.cnt === this.n) { this.rms.push(V.db(Math.sqrt(this.acc / this.n))); this.peak.push(V.db(this.pk)); this.acc = 0; this.pk = 0; this.cnt = 0; }
		}
	};
	V.LevelMeter.prototype.result = function (start) {
		var f = function (a) { var o = new Float32Array(a.length); for (var i = 0; i < a.length; i++) o[i] = isFinite(a[i]) ? Math.max(-120, a[i]) : -120; return o; };
		return { start: start || 0, hop: this.hop, rms: f(this.rms), peak: f(this.peak) };
	};
	V.levels = function (chs, rate, hop, start) { var m = new V.LevelMeter(rate, hop); m.push(chs); return m.result(start); };
	// compressor gain change (dB, <= 0) for an input level x (dB): threshold T, ratio R, soft knee W dB
	V.compStatic = function (x, T, R, W) {
		var s = 1 / R - 1, d = x - T; W = W || 0;
		if (2 * d < -W) return 0;
		if (W > 0 && 2 * Math.abs(d) <= W) return s * (d + W / 2) * (d + W / 2) / (2 * W);
		return s * d;
	};
	// automatic make-up gain: what the compressor takes off a sound at the reference level (the leveler's target, else -18 dBFS, a usual
	// speech level), so the average loudness stays about where it was and only the peaks come down
	V.compMakeup = function (o, ref) { return o.makeup != null && isFinite(o.makeup) ? o.makeup : -V.compStatic(ref == null ? -18 : ref, o.thr, o.ratio, o.knee); };
	// gain (dB) per block: static curve on the block level, smoothed with attack (gain going down) and release (gain coming back)
	V.compGain = function (lv, o, hop) {
		var n = lv.length, out = new Float32Array(n), aA = Math.exp(-hop / Math.max(1e-4, o.att)), aR = Math.exp(-hop / Math.max(1e-4, o.rel)), g = 0;
		for (var i = 0; i < n; i++) { var want = V.compStatic(lv[i], o.thr, o.ratio, o.knee), a = want < g ? aA : aR; g = a * g + (1 - a) * want; out[i] = g; }
		return out;
	};
	// leveler gain (dB) per block: target minus the loudness of the blocks above the gate within +-win/2 s (centred, so it looks ahead);
	// in silence the gain is held; then smoothed both ways (no lag) and limited to -maxDown..+maxUp
	V.levelGain = function (rms, o, hop) {
		var n = rms.length, E = new Float64Array(n + 1), N = new Float64Array(n + 1), w = Math.max(1, Math.round(o.win / 2 / hop)), raw = new Float32Array(n), last = 0, i;
		for (i = 0; i < n; i++) { var on = rms[i] > o.gate; E[i + 1] = E[i] + (on ? Math.pow(10, rms[i] / 10) : 0); N[i + 1] = N[i] + (on ? 1 : 0); }
		var have = false;
		for (i = 0; i < n; i++) {
			var a = Math.max(0, i - w), b = Math.min(n, i + w + 1), cnt = N[b] - N[a];
			if (cnt >= Math.max(1, 0.1 * (b - a))) { var L = 10 * Math.log10((E[b] - E[a]) / cnt); last = V.clamp(o.target - L, -o.maxDown, o.maxUp); if (!have) { for (var k = 0; k < i; k++) raw[k] = last; have = true; } }
			raw[i] = last;
		}
		var al = Math.exp(-hop / 0.25), y = 0;
		for (i = 0; i < n; i++) { y = i ? al * y + (1 - al) * raw[i] : raw[i]; raw[i] = y; }
		for (i = n - 1; i >= 0; i--) { y = i < n - 1 ? al * y + (1 - al) * raw[i] : raw[i]; raw[i] = y; }
		return raw;
	};
	// the whole envelope of a clip: { start, hop, g: linear gain per block } (leveler first, then the compressor on the levelled sound)
	V.fxEnvelope = function (lev, afx) {
		var n = lev.rms.length, tot = new Float32Array(n), A = afx, i;
		var lg = A.level && A.level.on ? V.levelGain(lev.rms, A.level, lev.hop) : null;
		if (A.comp && A.comp.on) {
			var x = new Float32Array(n); for (i = 0; i < n; i++) x[i] = lev.rms[i] + (lg ? lg[i] : 0);
			var cg = V.compGain(x, A.comp, lev.hop), mk = V.compMakeup(A.comp, A.level && A.level.on ? A.level.target : -18);
			for (i = 0; i < n; i++) tot[i] = (lg ? lg[i] : 0) + cg[i] + mk;
		} else if (lg) tot.set(lg);
		if (A.level && A.level.on && A.level.lim !== false && lev.peak) V.limitGain(tot, lev.peak, A.level.ceil == null ? -1 : A.level.ceil, lev.hop);
		var g = new Float32Array(n); for (i = 0; i < n; i++) g[i] = Math.pow(10, Math.min(24, tot[i]) / 20);
		return { start: lev.start, hop: lev.hop, g: g };
	};
	// limiter on a gain curve (dB per block, changed in place): no block's peak + gain may pass the ceiling. It looks 3 blocks (30 ms)
	// ahead and back, because the gain is drawn as a straight line between blocks, and lets go again at about 40 dB a second
	V.limitGain = function (tot, peak, ceil, hop) {
		var n = tot.length, w = 3, cap = new Float32Array(n), i, j, up = 40 * hop, prev = Infinity;
		for (i = 0; i < n; i++) cap[i] = ceil - (peak[i] > -120 ? peak[i] : -120);
		for (i = 0; i < n; i++) {
			var m = tot[i]; for (j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) if (cap[j] < m) m = cap[j];
			if (m > prev + up) m = prev + up; tot[i] = m; prev = m;
		}
		return tot;
	};
	// before / after picture of a clip's levels between source times s0 and s1, in n columns: b / a = loudness (dB, RMS power average),
	// pb / pa = loudest peak in the column (dB). env = V.fxEnvelope result (null = no change)
	V.levelColumns = function (lev, env, s0, s1, n) {
		var b = new Float32Array(n), a = new Float32Array(n), pb = new Float32Array(n), pa = new Float32Array(n), N = lev.rms.length;
		for (var c = 0; c < n; c++) {
			var i0 = Math.max(0, Math.floor((s0 + (s1 - s0) * c / n - lev.start) / lev.hop)), i1 = Math.min(N, Math.max(i0 + 1, Math.ceil((s0 + (s1 - s0) * (c + 1) / n - lev.start) / lev.hop)));
			var eb = 0, ea = 0, k = 0, mb = -120, ma = -120;
			for (var i = i0; i < i1; i++) { var gd = env ? 20 * Math.log10(Math.max(1e-6, env.g[i] || 1)) : 0, r = lev.rms[i], q = lev.peak ? lev.peak[i] : r; eb += Math.pow(10, r / 10); ea += Math.pow(10, (r + gd) / 10); k++; if (q > mb) mb = q; if (q + gd > ma) ma = q + gd; }
			b[c] = k ? Math.max(-120, 10 * Math.log10(eb / k)) : -120; a[c] = k ? Math.max(-120, 10 * Math.log10(ea / k)) : -120; pb[c] = mb; pa[c] = ma;
		}
		return { b: b, a: a, pb: pb, pa: pa };
	};
	// how even the sound is: loudness of 0.4 s pieces with sound in them (above gate), quiet parts = 10th percentile, loud = 90th,
	// plus the loudest peak; before and after the effects
	V.levelStats = function (lev, env, s0, s1, gate) {
		gate = gate == null ? -50 : gate;
		var N = lev.rms.length, i0 = Math.max(0, Math.floor((s0 - lev.start) / lev.hop)), i1 = Math.min(N, Math.ceil((s1 - lev.start) / lev.hop)), W = Math.max(1, Math.round(0.4 / lev.hop));
		var B = [], A = [], pkB = -120, pkA = -120;
		for (var s = i0; s < i1; s += W) {
			var eb = 0, ea = 0, k = 0, e = Math.min(i1, s + W);
			for (var i = s; i < e; i++) {
				var gd = env ? 20 * Math.log10(Math.max(1e-6, env.g[i] || 1)) : 0, q = lev.peak ? lev.peak[i] : lev.rms[i];
				if (q > pkB) pkB = q; if (q + gd > pkA) pkA = q + gd;
				if (lev.rms[i] > gate) { eb += Math.pow(10, lev.rms[i] / 10); ea += Math.pow(10, (lev.rms[i] + gd) / 10); k++; }
			}
			if (k >= 0.3 * (e - s)) { B.push(10 * Math.log10(eb / k)); A.push(10 * Math.log10(ea / k)); }
		}
		function pc(arr, p) { if (!arr.length) return null; var x = arr.slice().sort(function (u, v) { return u - v; }); return x[Math.min(x.length - 1, Math.max(0, Math.round(p * (x.length - 1))))]; }
		return { n: B.length, before: { lo: pc(B, 0.1), hi: pc(B, 0.9), peak: pkB }, after: { lo: pc(A, 0.1), hi: pc(A, 0.9), peak: pkA } };
	};
	// envelope value at source time s (linear between blocks; outside it the nearest end)
	V.envAt = function (env, s) {
		var g = env.g, n = g.length; if (!n) return 1;
		var x = (s - env.start) / env.hop - 0.5, k = Math.floor(x);
		if (k < 0) return g[0]; if (k >= n - 1) return g[n - 1];
		var f = x - k; return g[k] + (g[k + 1] - g[k]) * f;
	};
	// share (0..1) of the blocks within +-hw seconds of s that are above gate, doubled and capped: a smooth "is someone talking" signal
	V.activePrefix = function (lev, gate) { var r = lev.rms, a = new Uint32Array(r.length + 1); for (var i = 0; i < r.length; i++) a[i + 1] = a[i] + (r[i] > gate ? 1 : 0); return a; };
	V.presenceAt = function (lev, pre, s, hw) {
		var n = lev.rms.length, a = Math.max(0, Math.floor((s - hw - lev.start) / lev.hop)), b = Math.min(n, Math.ceil((s + hw - lev.start) / lev.hop));
		if (b <= a) return 0;
		return Math.min(1, 2 * (pre[b] - pre[a]) / (b - a));
	};

	/* ---------- waveform data ---------- */
	// levels stored as bytes: 0 = -96 dBFS or less, 255 = 0 dBFS (0.38 dB steps)
	V.encDb = function (a) { var d = V.db(a); return !isFinite(d) || d <= -96 ? 0 : Math.min(255, Math.round((d + 96) / 96 * 255)); };
	V.decDb = function (b) { return b <= 0 ? -Infinity : b / 255 * 96 - 96; };
	// peak and RMS per bin (perSec bins a second) -> { pk, rms, r } byte arrays (encDb). Bin edges are worked out from the exact sample
	// rate, so 44.1 kHz at 200 a second (220.5 samples) never drifts when 10 s windows are joined end to end
	V.WAVE_RATE = 200;
	V.wave = function (chs, rate, perSec) {
		perSec = perSec || V.WAVE_RATE;
		var len = chs[0].length, n = Math.max(1, Math.round(len * perSec / rate)), pk = new Uint8Array(n), rm = new Uint8Array(n), step = rate / perSec;
		for (var b = 0; b < n; b++) {
			var m = 0, e = 0, cnt = 0, i0 = Math.floor(b * step), i1 = Math.min(len, Math.max(i0 + 1, Math.floor((b + 1) * step)));
			for (var c = 0; c < chs.length; c++) { var x = chs[c]; for (var i = i0; i < i1; i++) { var v = x[i]; e += v * v; cnt++; if (v > m) m = v; else if (-v > m) m = -v; } }
			pk[b] = V.encDb(m); rm[b] = V.encDb(cnt ? Math.sqrt(e / cnt) : 0);
		}
		return { pk: pk, rms: rm, r: perSec };
	};
	// height (0..1) a level (dB) is drawn at: "db" = a -54..0 dB scale (quiet parts visible), "lin" = amplitude
	V.waveY = function (db, mode) {
		if (!isFinite(db)) return 0;
		if (mode === "lin") return V.clamp(Math.pow(10, db / 20), 0, 1);
		return V.clamp((db + 54) / 54, 0, 1);
	};

	/* ---------- canvas size ---------- */
	// [value, name, group]: the canvas size menu groups them
	V.CANVAS_PRESETS = [["854x480", "480p (854×480)", "16:9"], ["1280x720", "720p (1280×720)", "16:9"], ["1920x1080", "1080p Full HD (1920×1080)", "16:9"], ["2560x1440", "1440p (2560×1440)", "16:9"], ["3840x2160", "4K (3840×2160)", "16:9"],
		["1080x1920", "Vertical 9:16, 1080×1920 (Shorts, Reels, TikTok)", "Vertical and square"], ["720x1280", "Vertical 9:16, 720×1280", "Vertical and square"], ["1080x1080", "Square 1080×1080", "Vertical and square"], ["1080x1350", "Portrait 4:5, 1080×1350", "Vertical and square"],
		["640x480", "4:3, 640×480", "4:3"], ["1440x1080", "4:3, 1440×1080", "4:3"]];
	V.presetOf = function (w, h) { var k = w + "x" + h; for (var j = 0; j < V.CANVAS_PRESETS.length; j++) if (V.CANVAS_PRESETS[j][0] === k) return k; return "custom"; };
	// "1280x720", "1280 × 720", "1280,720" -> { w, h } (even, 16..7680 x 16..4320) or null
	V.parseSize = function (s) {
		var m = /^\s*(\d{2,5})\s*[x×*,: ]\s*(\d{2,5})\s*$/i.exec(String(s || "")); if (!m) return null;
		var w = +m[1], h = +m[2]; if (w < 16 || h < 16 || w > 7680 || h > 4320) return null;
		return { w: Math.round(w / 2) * 2, h: Math.round(h / 2) * 2 };
	};

	/* ---------- time ---------- */
	V.tc = function (t, fps) {   // 1:02:03;15 style (frames after the semicolon)
		if (!(t >= 0)) t = 0; fps = fps || 30;
		var f = Math.floor(t * fps + 1e-6), fr = f % Math.round(fps), s = Math.floor(f / Math.round(fps)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
		return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (x < 10 ? "0" : "") + x + ";" + (fr < 10 ? "0" : "") + fr;
	};
	/* preview playback speed (preview only, never the export): from 1 source frame per second (1 / fps) up to 45x */
	V.SPEED_MAX = 45;
	V.speedMin = function (fps) { return 1 / (fps || 30); };
	V.clampSpeed = function (s, fps) { s = +s; if (!isFinite(s) || s <= 0) return 1; return Math.max(V.speedMin(fps), Math.min(V.SPEED_MAX, s)); };
	// one press of - / +: steps of inc (0.05 by default) on a 0.05 grid; below 0.05 the next step down is 1 frame per second
	V.stepSpeed = function (s, dir, fps, inc) {
		inc = inc || 0.05; var min = V.speedMin(fps), n;
		if (dir > 0 && s < 0.05 - 1e-9) n = 0.05;
		else n = dir > 0 ? Math.floor(s / inc + 1e-9) * inc + inc : Math.ceil(s / inc - 1e-9) * inc - inc;   // the next grid value up / down
		if (dir < 0 && n < 0.05 - 1e-9) n = min;
		return V.clampSpeed(Math.round(n * 1e6) / 1e6, fps);
	};
	// typed speeds: 3, 3x, 3×, 2.5, 300%, 1/2, 1 fps, 12fps (frames per second of the source)
	V.parseSpeed = function (txt, fps) {
		var t = String(txt || "").trim().toLowerCase().replace(/,/g, ".").replace(/\s+/g, ""), m;
		if (!t) return null;
		if ((m = /^(\d+(?:\.\d+)?)(?:fps|f\/s|frames?(?:\/s|persecond)?)$/.exec(t))) return V.clampSpeed(+m[1] / (fps || 30), fps);
		if ((m = /^(\d+(?:\.\d+)?)%$/.exec(t))) return +m[1] > 0 ? V.clampSpeed(+m[1] / 100, fps) : null;
		if ((m = /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)[x×]?$/.exec(t))) return +m[2] > 0 && +m[1] > 0 ? V.clampSpeed(+m[1] / +m[2], fps) : null;
		if ((m = /^[x×]?(\d+(?:\.\d+)?)[x×]?$/.exec(t))) return +m[1] > 0 ? V.clampSpeed(+m[1], fps) : null;
		return null;
	};
	V.speedLabel = function (s, fps) {
		fps = fps || 30; var f = s * fps;
		if (s < 0.05 - 1e-9) return (Math.round(f * 100) / 100) + " fps";
		return s.toFixed(2) + "×";   // always 2 decimals so the box doesn't jump: 11.30×
	};
	V.SPEED_PRESETS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3, 4, 6, 8, 12, 16, 24, 32, 45];
	// real time left to watch from t to the end at a preview speed -> "24:15" or "1:02:03" (whole seconds, rounded up)
	V.watchLeft = function (t, dur, speed) {
		var r = Math.max(0, (dur || 0) - (t || 0)) / (speed > 0 ? speed : 1), n = Math.ceil(r - 1e-6), h = Math.floor(n / 3600), m = Math.floor(n / 60) % 60, sec = n % 60;
		return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (sec < 10 ? "0" : "") + sec;
	};
	V.short = function (t) { if (!(t >= 0)) t = 0; var m = Math.floor(t / 60), s = t - m * 60; return m + ":" + (s < 10 ? "0" : "") + s.toFixed(1); };
	V.parseTime = function (s, fps) {
		s = String(s || "").trim(); if (!s) return null;
		var fr = 0, m = /;(\d+)$/.exec(s); if (m) { fr = +m[1] / (fps || 30); s = s.slice(0, m.index); }
		var parts = s.split(":").map(Number); if (parts.some(function (x) { return !isFinite(x); })) return null;
		var t = 0; parts.forEach(function (x) { t = t * 60 + x; });
		return t + fr;
	};
	// the "go to" box: 4:23;13, 1:02:03.5, 263, 90s, 2m30s, 1h, ;15 (frames), +10 / -1:00 (from now). Returns seconds or null.
	V.parseGoto = function (s, fps, now) {
		s = String(s || "").trim().replace(/\s+/g, "").replace(/,/g, "."); if (!s) return null;
		fps = fps || 30;
		var rel = 0; if (/^[+-]/.test(s)) { rel = s[0] === "+" ? 1 : -1; s = s.slice(1); if (!s) return null; }
		var t = null, m;
		if ((m = /^(?:(\d+(?:\.\d+)?)h)?(?:(\d+(?:\.\d+)?)m(?!s))?(?:(\d+(?:\.\d+)?)s)?(?:(\d+)f)?$/i.exec(s)) && /[hmsf]/i.test(s)) t = (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) + (+m[4] || 0) / fps;
		else if (/^;\d+$/.test(s)) t = +s.slice(1) / fps;
		else if (/^\d+(?:\.\d+)?(?::\d+(?:\.\d+)?){0,2}(?:;\d+)?$/.test(s)) t = V.parseTime(s, fps);
		if (t == null || !isFinite(t)) return null;
		return rel ? (now || 0) + rel * t : t;
	};
	// every place something starts or ends (clips on shown tracks: hidden layers are skipped, the I / O marks, 0), sorted: for "previous / next clip"
	/* where a MES recording was paused (seconds into its file, written by /notes and /record; m.pz) -> the timeline times inside clip c */
	V.cleanPauses = function (a) {
		if (!Array.isArray(a)) return null; var o = a.map(Number).filter(function (x) { return isFinite(x) && x > 0; }).sort(function (x, y) { return x - y; }).slice(0, 2000);
		return o.length ? o.filter(function (x, i) { return i === 0 || x - o[i - 1] > 1e-3; }) : null;
	};
	V.pauseTimes = function (c, pz) {
		if (!pz || !pz.length || !V.hasSource(c)) return [];
		var e = V.end(c), out = [];
		pz.forEach(function (s) { var t = V.timeAtSrc(c, s); if (t > c.start + 0.02 && t < e - 0.02) out.push(t); });
		return out;
	};
	/* sections of a MES recording (m.sc): [{t: seconds into the file, n: name}], one per section start after the first. "" = no name of its own */
	V.cleanSections = function (a) {
		if (!Array.isArray(a)) return null;
		var o = a.map(function (x) { return x && typeof x === "object" ? { t: +x.t, n: String(x.n || "").slice(0, 80) } : null; }).filter(function (x) { return x && isFinite(x.t) && x.t > 0; })
			.sort(function (x, y) { return x.t - y.t; }).filter(function (x, i, l) { return i === 0 || x.t - l[i - 1].t > 1e-3; }).slice(0, 2000);
		return o.length ? o : null;
	};
	/* where the sections start inside clip c: [{t (timeline), k (section number, 2 = the first mark), n (name shown)}] */
	V.sectionTimes = function (c, sc) {
		var out = []; (sc || []).forEach(function (s, i) { var t = V.pauseTimes(c, [s.t])[0]; if (t != null) out.push({ t: t, k: i + 2, n: s.n || "Section " + (i + 2) }); });
		return out;
	};
	/* the section of the recording that source time s falls in: {k, n} */
	V.sectionAt = function (sc, s1, s) { var k = 0; (sc || []).forEach(function (x, i) { if (s >= x.t - 1e-3) k = i + 1; }); return { k: k + 1, n: (k ? sc[k - 1].n : s1) || "Section " + (k + 1) }; };
	/* every section on the shown layers in time order, for the "Sections" list: [{t, k, n, m (media id), clip}]. A clip gives the section it opens
	 * in and the ones that start inside it; the same section carrying on in the next piece of the same recording is listed once. media(id) -> bin item */
	// what "Play only this part" highlights: the marked part (I to O), else the section at t, else the selected clips, else 10 s from t
	V.pickRange = function (p, media, sel, t) {
		var d = V.duration(p), m = p.marks || {}; if (d < 0.1) return null;
		if (m.in != null && m.out != null && Math.min(m.out, d) - m.in > 0.05) return { a: m.in, b: Math.min(m.out, d), why: "marks" };
		var s = V.sectionList(p, media).filter(function (x) { return x.t < d - 0.05; });
		if (s.length) { var i = -1; s.forEach(function (x, k) { if (x.t <= t + 1e-3) i = k; }); var a = i < 0 ? 0 : s[i].t, b = i + 1 < s.length ? s[i + 1].t : d; if (b - a > 0.05) return { a: a, b: b, why: "section" }; }
		var c = p.clips.filter(function (x) { return (sel || []).indexOf(x.id) >= 0; });
		if (c.length) { var lo = Math.min.apply(null, c.map(function (x) { return x.start; })), hi = Math.max.apply(null, c.map(V.end)); if (hi - lo > 0.05) return { a: lo, b: Math.min(hi, d), why: "clips" }; }
		var st = Math.max(0, Math.min(t, d - 10)); if (d - t > 1) st = t; return { a: st, b: Math.min(d, st + 10), why: "near" };
	};
	V.sectionList = function (p, media) {
		var out = [];
		p.clips.forEach(function (c) {
			var m = media(c.media), tr = V.track(p, c.track); if (!m || !m.sc || !tr || tr.hide || !V.hasSource(c)) return;
			var a = V.sectionAt(m.sc, m.s1, V.srcAt(c, c.start) + 0.03); out.push({ t: c.start, k: a.k, n: a.n, m: c.media, clip: c.id });
			V.sectionTimes(c, m.sc).forEach(function (s) { if (s.k !== a.k) out.push({ t: s.t, k: s.k, n: s.n, m: c.media, clip: c.id }); });
		});
		out.sort(function (x, y) { return x.t - y.t || x.k - y.k; });
		var last = {};
		return out.filter(function (x) { var same = last[x.m] === x.k; last[x.m] = x.k; return !same; });
	};
	/* sections you add yourself: kept in the project as p.sc = { mediaId: { sc, s1 } } (so they undo), over the ones the recording came with */
	V.cleanSecMap = function (o) {
		if (!o || typeof o !== "object" || Array.isArray(o)) return null; var r = {}, any = false;
		Object.keys(o).slice(0, 2000).forEach(function (k) { var x = o[k]; if (!x || typeof x !== "object" || k === "__proto__") return; r[k] = { sc: V.cleanSections(x.sc) || [], s1: String(x.s1 || "").slice(0, 80) }; any = true; });
		return any ? r : null;
	};
	// a new section start at source time s -> the new list, or null when a section starts there already (or at the start of the file)
	V.addSection = function (sc, s, name) {
		s = Math.round(s * 1000) / 1000; if (!(s > 0.05) || (sc || []).some(function (x) { return Math.abs(x.t - s) < 0.05; })) return null;
		return V.cleanSections((sc || []).concat([{ t: s, n: name || "" }]));
	};
	// the section start before / after t in a V.sectionList. back = how far into a section "previous" still goes to that section's own start
	V.sectionStep = function (list, t, dir, back) {
		var j; if (dir > 0) { for (j = 0; j < list.length; j++) if (list[j].t > t + 0.02) return list[j]; return null; }
		for (j = list.length - 1; j >= 0; j--) if (list[j].t < t - (back || 0.02)) return list[j]; return null;
	};
	V.editPoints = function (p, extra) {
		var pts = [0].concat(extra || []);
		p.clips.forEach(function (c) { var tr = V.track(p, c.track); if (!tr || tr.hide) return; pts.push(c.start, V.end(c)); });
		if (p.marks) { if (p.marks.in != null) pts.push(p.marks.in); if (p.marks.out != null) pts.push(p.marks.out); }
		pts.sort(function (a, b) { return a - b; });
		return pts.filter(function (x, i) { return i === 0 || x - pts[i - 1] > 1e-6; });
	};
	V.nextEdit = function (p, t, dir, tol, extra) {
		var pts = V.editPoints(p, extra), e = tol == null ? 1e-3 : tol;
		if (dir > 0) { for (var i = 0; i < pts.length; i++) if (pts[i] > t + e) return pts[i]; return null; }
		for (var j = pts.length - 1; j >= 0; j--) if (pts[j] < t - e) return pts[j]; return null;
	};
	// ruler: a tick every "step" seconds so labels are at least minPx apart
	V.tickStep = function (pps, minPx) {
		var steps = [1 / 30, 1 / 10, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200];
		for (var j = 0; j < steps.length; j++) if (steps[j] * pps >= (minPx || 70)) return steps[j];
		return 86400;
	};
	V.frameSnap = function (t, fps) { return Math.round(t * fps) / fps; };

	/* ---------- AAC settings of a QuickTime (.mov) sound track ----------
	   OBS / QuickTime write a version-1 sound description with the esds box inside a "wave" box, which mp4box.js does not read
	   (codec comes back as plain "mp4a" with no description). bytes = the raw stsd entry (or any bytes holding an esds box).
	   -> { codec: "mp4a.40.2", desc: Uint8Array AudioSpecificConfig } or null. */
	V.esdsAac = function (bytes) {
		var b = bytes, n = b.length, i, p = -1;
		for (i = 4; i + 4 <= n; i++) if (b[i] === 0x65 && b[i + 1] === 0x73 && b[i + 2] === 0x64 && b[i + 3] === 0x73) { p = i + 8; break; } // "esds" + version/flags
		if (p < 0) return null;
		function len() { var l = 0, k = 0, c; do { c = b[p++]; l = (l << 7) | (c & 0x7f); k++; } while ((c & 0x80) && k < 4 && p < n); return l; }
		if (b[p++] !== 0x03) return null;
		len(); p += 2; var fl = b[p++];
		if (fl & 0x80) p += 2; if (fl & 0x40) p += 1 + b[p]; if (fl & 0x20) p += 2;
		if (b[p++] !== 0x04) return null;
		len(); var oti = b[p]; p += 13;
		if (b[p++] !== 0x05) return null;
		var l = len(); if (!l || p + l > n) return null;
		var desc = b.slice(p, p + l), aot = desc[0] >> 3;
		if (aot === 31 && l > 1) aot = 32 + (((desc[0] & 7) << 3) | (desc[1] >> 5));
		return { codec: "mp4a." + (oti || 0x40).toString(16) + "." + aot, desc: desc };
	};
	// no esds at all: an AAC-LC AudioSpecificConfig made from the rate and channel count
	V.aacConfig = function (rate, chs) {
		var R = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350], fi = R.indexOf(rate);
		if (fi < 0) return null;
		return { codec: "mp4a.40.2", desc: new Uint8Array([(2 << 3) | (fi >> 1), ((fi & 1) << 7) | (Math.min(7, chs || 2) << 3)]) };
	};

	/* ---------- undo ---------- */
	V.History = function (max) { this.max = max || 200; this.stack = []; this.labels = []; this.i = -1; };
	V.History.prototype.push = function (s, label) { if (this.i >= 0 && this.stack[this.i] === s) return; this.stack = this.stack.slice(0, this.i + 1); this.labels = this.labels.slice(0, this.i + 1); this.stack.push(s); this.labels.push(label || ""); if (this.stack.length > this.max) { this.stack.shift(); this.labels.shift(); } this.i = this.stack.length - 1; };
	// name of the step Undo would take back / Redo would bring back ("" when unknown)
	V.History.prototype.undoLabel = function () { return this.i > 0 ? this.labels[this.i] || "" : ""; };
	V.History.prototype.redoLabel = function () { return this.i < this.stack.length - 1 ? this.labels[this.i + 1] || "" : ""; };
	V.History.prototype.undo = function () { if (this.i <= 0) return null; this.i--; return this.stack[this.i]; };
	V.History.prototype.redo = function () { if (this.i >= this.stack.length - 1) return null; this.i++; return this.stack[this.i]; };
	V.History.prototype.canUndo = function () { return this.i > 0; };
	V.History.prototype.canRedo = function () { return this.i < this.stack.length - 1; };


	/* ---------- cursor effects for screen recordings (like OpenScreen): highlight, click ripples, a drawn cursor, auto zoom on clicks ----------
	   Recorded cursor data belongs to the media file (m.cur, written by the recorder that made it: MES Notes "This notes page"); clicks marked by
	   hand in the editor belong to the clip (c.mk, undoable). Data: { v:1, p:[ms,x,y, ...] moves, k:[ms,x,y,button, ...] clicks, hid } with x, y
	   in 0..10000 over the whole picture of the file and ms = time in the file. Drawn by the compositor, so preview = export. */
	V.CUR_K = 10000;
	function rows(a, n, max) {
		var out = []; if (!Array.isArray(a)) return out;
		for (var i = 0; i + n <= a.length && out.length < max; i += n) {
			var r = [], bad = false;
			for (var j = 0; j < n; j++) { var x = +a[i + j]; if (!isFinite(x)) { bad = true; break; } r.push(Math.round(x)); }
			if (bad || r[0] < 0) continue;
			r[1] = V.clamp(r[1], -2000, 12000); r[2] = V.clamp(r[2], -2000, 12000); if (n === 4) r[3] = V.clamp(r[3], 0, 2);
			out.push(r);
		}
		out.sort(function (x, y) { return x[0] - y[0]; });
		return out;
	}
	function flatten(r) { var o = []; r.forEach(function (q) { o.push.apply(o, q); }); return o; }
	// cursor data read from a recorder / storage: sane numbers, sorted by time; null when there is nothing
	V.cursorClean = function (d) {
		if (!d || typeof d !== "object") return null;
		var p = flatten(rows(d.p, 3, 400000)), k = flatten(rows(d.k, 4, 20000));
		if (!p.length && !k.length) return null;
		return { v: 1, p: p, k: k, hid: !!d.hid, src: String(d.src || "").slice(0, 20) };
	};
	// the data a clip draws with: the file's recording plus the clicks marked by hand on the clip (c.mk = [[ms, x, y], ...])
	V.curData = function (cur, mk) {
		var hand = Array.isArray(mk) ? mk.filter(function (q) { return Array.isArray(q) && q.length >= 3; }).map(function (q) { return [q[0], q[1], q[2], 0]; }) : [];
		if (!cur && !hand.length) return null;
		if (!hand.length) return cur;
		var k = rows((cur ? cur.k : []).concat(flatten(hand)), 4, 20000);
		return { v: 1, p: cur ? cur.p : [], k: flatten(k), hid: cur ? cur.hid : false, src: cur ? cur.src : "hand" };
	};
	// index of the last row (stride n) with time <= ms, or -1
	function lastAt(a, n, ms) {
		var lo = 0, hi = a.length / n - 1, r = -1;
		while (lo <= hi) { var m = (lo + hi) >> 1; if (a[m * n] <= ms) { r = m; lo = m + 1; } else hi = m - 1; }
		return r;
	}
	// raw position at ms (0..10000): the pointer stays where it was during a long gap and moves only in the last 60 ms before the next sample
	function rawAt(p, ms) {
		var n = p.length / 3, i = lastAt(p, 3, ms);
		if (i < 0) return [p[1], p[2]];
		if (i >= n - 1) return [p[i * 3 + 1], p[i * 3 + 2]];
		var t0 = p[i * 3], t1 = p[i * 3 + 3], a = Math.max(t0, t1 - 60), u = t1 > a ? V.clamp((ms - a) / (t1 - a), 0, 1) : 1;
		return [p[i * 3 + 1] + (p[i * 3 + 4] - p[i * 3 + 1]) * u, p[i * 3 + 2] + (p[i * 3 + 5] - p[i * 3 + 2]) * u];
	}
	// where the cursor is at ms in the file: { x, y (0..1 of the picture), idle (ms since it last moved or clicked) }, or null.
	// smooth = window in ms (0 = none): a weighted average of the positions around ms, so a jittery hand looks like a glide
	V.cursorAt = function (d, ms, smooth) {
		if (!d) return null;
		var ki = d.k.length ? lastAt(d.k, 4, ms) : -1, lastClick = ki >= 0 ? d.k[ki * 4] : -Infinity;
		if (!d.p.length) { if (ki < 0) return null; return { x: d.k[ki * 4 + 1] / V.CUR_K, y: d.k[ki * 4 + 2] / V.CUR_K, idle: ms - lastClick, click: true }; }
		var x = 0, y = 0;
		if (smooth > 0) {
			var wsum = 0, N = 9;
			for (var j = 0; j < N; j++) { var off = (j / (N - 1) - 0.5) * smooth, w = 1 - Math.abs(off) / (smooth * 0.5 + 1e-9) * 0.75, q = rawAt(d.p, ms + off); x += q[0] * w; y += q[1] * w; wsum += w; }
			x /= wsum; y /= wsum;
		} else { var r = rawAt(d.p, ms); x = r[0]; y = r[1]; }
		var pi = lastAt(d.p, 3, ms), moved = pi >= 0 ? d.p[pi * 3] : -Infinity;
		// a sample is written only when the pointer moves, so the time since the last one (or the last click) is how long it has been still
		return { x: x / V.CUR_K, y: y / V.CUR_K, idle: ms - Math.max(moved, lastClick) };
	};
	// clicks that happened in the last dur ms before ms: [{ x, y, age (ms), b }]
	V.clicksAt = function (d, ms, dur) {
		var out = []; if (!d || !d.k.length) return out;
		for (var i = lastAt(d.k, 4, ms); i >= 0; i--) { var age = ms - d.k[i * 4]; if (age > dur) break; out.push({ x: d.k[i * 4 + 1] / V.CUR_K, y: d.k[i * 4 + 2] / V.CUR_K, age: age, b: d.k[i * 4 + 3] }); }
		return out;
	};
	// picture point (0..1 of a mw x mh file) -> frame pixels for a clip placed as r = V.place(...); k = frame px per file px
	V.mediaToFrame = function (r, mx, my, mw, mh) { var kx = r.dw / Math.max(1e-9, r.sw), ky = r.dh / Math.max(1e-9, r.sh); return { x: r.dx + (mx * mw - r.sx) * kx, y: r.dy + (my * mh - r.sy) * ky, k: kx }; };
	// frame pixels -> picture point (0..1); rot = the clip's turn in degrees (about the middle of r)
	V.frameToMedia = function (r, fx, fy, mw, mh, rot) {
		if (rot) { var q = V.rotPt(fx, fy, r.dx + r.dw / 2, r.dy + r.dh / 2, -rot); fx = q.x; fy = q.y; }
		return { x: (r.sx + (fx - r.dx) * r.sw / Math.max(1e-9, r.dw)) / mw, y: (r.sy + (fy - r.dy) * r.sh / Math.max(1e-9, r.dh)) / mh };
	};
	// a clip's cursor-effect settings (c.cfx), defaults filled in; cursor = draw our own (bigger) cursor, on by default when the recording hid the real one
	V.CFX_COLORS = ["#facc15", "#ef4444", "#22c55e", "#3b82f6", "#ffffff", "#a855f7"];
	V.cfxOf = function (c, d) {
		var o = Object.assign({ on: true, hl: true, ripple: true, cursor: !!(d && d.hid), size: 1, color: "#facc15", smooth: true, idle: true }, c && c.cfx || {});
		o.on = o.on !== false; o.size = V.clamp(isFinite(+o.size) ? +o.size : 1, 0.3, 4); if (!/^#[0-9a-f]{6}$/i.test(o.color)) o.color = "#facc15";
		return o;
	};
	V.RIPPLE_MS = 650; V.IDLE_MS = 2500;
	// what to draw at ms for settings o: { pos: {x,y} or null, a (0..1: fades out when the cursor rests), ripples: [{x,y,u (0..1 grown)}] }
	V.cfxFrame = function (d, ms, o) {
		if (!d || !o || !o.on) return null;
		var cur = V.cursorAt(d, ms, o.smooth ? 110 : 0), a = 1;
		if (cur && o.idle && !cur.click) a = 1 - V.clamp((cur.idle - V.IDLE_MS) / 500, 0, 1);
		if (cur && cur.click) a = 1 - V.clamp((cur.idle - 900) / 400, 0, 1);   // no movement recorded: show the spot only around each click
		var rip = o.ripple ? V.clicksAt(d, ms, V.RIPPLE_MS).map(function (q) { return { x: q.x, y: q.y, u: q.age / V.RIPPLE_MS }; }) : [];
		return { pos: cur && a > 0 ? { x: cur.x, y: cur.y } : null, a: a, ripples: rip };
	};

	/* auto zoom on clicks: clicks close together in time are one "session" (zoom in a little before the first, hold, pan to each new spot,
	   zoom out after the last); returns plain animations (kind "autozoom") that are edited like any other afterwards */
	V.AUTOZOOM = { zoom: 2, lead: 0.4, hold: 1.4, tin: 0.7, tout: 0.7, gap: 2.5, ease: "inout" };
	// sessions in clip seconds: [{ a, b, stops: [{ t, x, y }] }] (x, y = 0..1 of the file's picture)
	V.autoZoomPlan = function (d, c, o) {
		o = Object.assign({}, V.AUTOZOOM, o || {});
		if (!d || !d.k.length) return [];
		var sp = c.speed || 1, len = V.dur(c), pts = [];
		for (var i = 0; i < d.k.length; i += 4) { var s = d.k[i] / 1000; if (s < c.in - 1e-6 || s > c.out + 1e-6) continue; pts.push({ t: (s - c.in) / sp, x: d.k[i + 1] / V.CUR_K, y: d.k[i + 2] / V.CUR_K }); }
		var out = [], cur = null, near = 0.3 / o.zoom;   // a click this far from the stop's centre (share of the picture) gets its own stop (a pan)
		pts.forEach(function (p) {
			var a = Math.max(0, p.t - o.lead - o.tin);
			if (cur && (p.t - cur.last <= o.gap || a < cur.last + o.hold + o.tout)) {
				var st = cur.stops[cur.stops.length - 1];
				if (Math.hypot(p.x - st.x, p.y - st.y) <= near) { st.n++; st.x += (p.x - st.x) / st.n; st.y += (p.y - st.y) / st.n; }
				else cur.stops.push({ t: p.t, x: p.x, y: p.y, n: 1 });
				cur.last = p.t; return;
			}
			if (cur) out.push(cur);
			cur = { a: a, last: p.t, stops: [{ t: p.t, x: p.x, y: p.y, n: 1 }] };
		});
		if (cur) out.push(cur);
		return out.map(function (s) { return { a: s.a, b: Math.min(len, s.last + o.hold + o.tout), stops: s.stops.map(function (q) { return { t: q.t, x: q.x, y: q.y }; }) }; });
	};
	// the animations for a plan: s = the clip's own state, mw x mh the file, W x H the frame
	V.autoZoomAnims = function (plan, c, mw, mh, W, H, o) {
		o = Object.assign({}, V.AUTOZOOM, o || {});
		var s = V.baseState(c), pos = { x: s.x, y: s.y, scale: s.scale, crop: { l: s.cl, t: s.ct, r: s.cr, b: s.cb } }, r = V.place(mw, mh, pos, W, H), len = V.dur(c), out = [];
		function rectAt(q) { var f = V.mediaToFrame(r, q.x, q.y, mw, mh); return V.frameRect(f.x, f.y, W / o.zoom, W, H); }
		plan.forEach(function (ses) {
			var end = -1;
			ses.stops.forEach(function (q, i) {
				var d = o.tin, t = Math.max(0, q.t - o.lead - d);
				if (i > 0) t = Math.max(t, end + 0.05);
				if (t + d > len) d = Math.max(0.1, len - t);
				if (t >= len - 0.05) return;
				out.push({ id: V.uid("a"), t: Math.round(t * 1000) / 1000, d: Math.round(d * 1000) / 1000, ease: o.ease, kind: "autozoom", to: V.zoomToRect(s, rectAt(q), W, H) });
				end = t + d;
			});
			if (end < 0) return;
			var last = ses.stops[ses.stops.length - 1].t, ot = Math.max(end + 0.05, last + o.hold), od = o.tout;
			if (ot + od > len) { ot = Math.max(end + 0.02, len - od); od = Math.max(0.1, len - ot); }
			if (ot < len - 0.05) out.push({ id: V.uid("a"), t: Math.round(ot * 1000) / 1000, d: Math.round(od * 1000) / 1000, ease: o.ease, kind: "autozoom", to: { x: s.x, y: s.y, scale: s.scale } });
		});
		return out;
	};
	// a clip's animations with the auto zooms replaced (other animations kept when they don't overlap a new zoom)
	V.withAutoZoom = function (c, auto) {
		var keep = (c.anims || []).filter(function (a) { return a.kind !== "autozoom" && !auto.some(function (z) { return a.t < z.t + z.d && z.t < a.t + a.d; }); });
		var all = keep.concat(auto).sort(function (x, y) { return x.t - y.t; });
		return all.length ? all : null;
	};

	if (typeof module !== "undefined" && module.exports) module.exports = V;
	root.MESVed = V;
})(typeof window !== "undefined" ? window : globalThis);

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

/* MES Notes recordings (window.MESNotesRecs): one shared store for /notes (its recorder), /notes-record (the library page), /video (takes
 * recordings by id) and, for the section rules, /record. IndexedDB "mes-notes": kv "recs" = the list, blobs "rec<id>" (one piece, older
 * recordings) or "rec<id>.00000", ".00001"... (pieces written WHILE recording, `parts` of them), "rect<id>" = a small picture.
 *  - The list is only ever changed by apply(op) inside one IndexedDB transaction, so two open tabs never overwrite each other's list.
 *  - take() writes every few seconds of video to disk as it arrives, with a journal in kv "rectake:<id>". A refresh, crash or full disk loses
 *    at most the last few seconds: recover() turns what was written into a normal recording. A Web Lock says whether a take is still running.
 *  - A video is never read into memory: blob() glues the stored pieces together by reference.
 *  - Deleted = marked (r.del) and gone from the lists; the video itself is removed a day later or by empty().
 * Recording r = {id, name, file, size, ms, type, at, page, sec, book, pt, parts, pz: [ms...], sc: [{t: ms, n}], s1: name of section 1, del}.
 * Sections: section 1 starts at 0; every mark in sc starts the next one. An empty name shows as "Section <number>".
 * Pure parts in .pure (node: require('./tool_apps_src/notes/recs.js'); tests tool_apps_src/notes-recs-tests.js). */
var MESNotesRecs = (function () {
	"use strict";
	var P = {}, DAY = 86400e3;

	/* ---------- sections ---------- */
	var NEAR = 400;   // two marks closer than this are one
	P.secClean = function (a, ms) {
		var out = [];
		(Array.isArray(a) ? a : []).map(function (x) { return x && typeof x === "object" ? { t: Math.round(+x.t), n: String(x.n || "").trim().slice(0, 80) } : { t: Math.round(+x), n: "" }; })
			.filter(function (x) { return isFinite(x.t) && x.t >= NEAR && !(ms > 0 && x.t > ms); }).sort(function (x, y) { return x.t - y.t; })
			.forEach(function (x) { var l = out[out.length - 1]; if (l && x.t - l.t < NEAR) { if (!l.n) l.n = x.n; return; } out.push(x); });
		return out.slice(0, 2000);
	};
	/* a new section starting at t ms: {list, i} (i = its place in list, 0 = section 2), or null when a section already starts there */
	P.secAdd = function (list, t, name) {
		t = Math.round(t); if (!(t >= NEAR) || (list || []).some(function (x) { return Math.abs(x.t - t) < NEAR; })) return null;
		var l = P.secClean((list || []).concat([{ t: t, n: name || "" }]));
		return { list: l, i: l.map(function (x) { return x.t; }).indexOf(t) };
	};
	P.secName = function (n, i) { return n || "Section " + (i + 1); };
	/* every section of a recording, first one included: [{i, t, end, ms, n (name shown), own (has its own name)}] */
	P.spans = function (r) {
		var sc = P.secClean(r.sc, r.ms), ms = Math.max(r.ms || 0, sc.length ? sc[sc.length - 1].t : 0);
		return [{ t: 0, n: r.s1 || "" }].concat(sc).map(function (x, i, all) { var e = i + 1 < all.length ? all[i + 1].t : ms; return { i: i, t: x.t, end: e, ms: e - x.t, n: P.secName(x.n, i), own: !!x.n }; });
	};
	/* the section playing at t ms (index into spans) */
	P.spanAt = function (sp, t) { var k = 0; sp.forEach(function (s, i) { if (t >= s.t - 1) k = i; }); return k; };
	/* what the Video Editor gets, by file size: {pz: [ms], sc: [{t, n}], s1} or null when there is nothing to tell */
	P.info = function (r) {
		var sc = P.secClean(r.sc, r.ms), pz = (r.pz || []).filter(function (x) { return x > 0; }).slice(0, 2000);
		return sc.length || pz.length ? { pz: pz, sc: sc, s1: r.s1 || "" } : null;
	};

	/* ---------- the sections inside the video file itself, so they go wherever the file goes ----------
	 * One last box that players skip: MP4 a "uuid" box, WebM a Void element. It holds MARKID, JSON {v, z: size of the video before it, ms, pz, sc, s1},
	 * its own whole length (4 bytes) and "MESm", so it is found from the file's end without reading the video. */
	var MARKID = "MES-recording-v1", MAGIC = "MESm";
	P.markBox = function (r, size, ext) {
		var i = P.info(r); if (!i || !/^(mp4|m4v|mov|webm)$/.test(ext)) return null;
		var enc = new TextEncoder(), web = ext === "webm", js = enc.encode(JSON.stringify({ v: 1, z: size, ms: Math.round(r.ms || 0), pz: i.pz.map(Math.round), sc: i.sc, s1: i.s1 }));
		var head = web ? 9 : 8, len = head + 16 + js.length + 8, u = new Uint8Array(len), d = new DataView(u.buffer);
		if (web) { u[0] = 0xEC; u[1] = 1; d.setUint32(5, len - head); } else { d.setUint32(0, len); u.set(enc.encode("uuid"), 4); }
		u.set(enc.encode(MARKID), head); u.set(js, head + 16); d.setUint32(len - 8, len); u.set(enc.encode(MAGIC), len - 4); return u;
	};
	/* the length of that box from the last 8 bytes of a file (0 = none), and what the box says: {z, ms, pz, sc, s1} or null */
	P.markLen = function (u) { if (!u || u.length < 8) return 0; u = u.slice(u.length - 8); return String.fromCharCode(u[4], u[5], u[6], u[7]) === MAGIC ? new DataView(u.buffer).getUint32(0) : 0; };
	P.markRead = function (u) {
		try {
			var dec = new TextDecoder(), head = [8, 9].filter(function (h) { return dec.decode(u.slice(h, h + 16)) === MARKID; })[0]; if (!head || P.markLen(u) !== u.length) return null;
			var j = JSON.parse(dec.decode(u.slice(head + 16, u.length - 8))), i = P.info({ sc: j.sc, pz: Array.isArray(j.pz) ? j.pz : [], ms: +j.ms || 0, s1: String(j.s1 || "").slice(0, 80) }); return i ? Object.assign({ z: +j.z || 0, ms: +j.ms || 0 }, i) : null;
		} catch (e) { return null; }
	};

	/* ---------- the list ---------- */
	P.alive = function (list) { return (Array.isArray(list) ? list : []).filter(function (r) { return r && r.id && !r.del; }); };
	/* op -> a new list. add {rec} (top; a known id is replaced in place) · patch {id, set} · order {ids} (these take the places they already hold,
	 * in this order) · trash {ids, at} · restore {ids} · drop {ids} */
	P.apply = function (list, op) {
		list = (Array.isArray(list) ? list : []).filter(function (r) { return r && r.id; });
		var has = function (r) { return op.ids.indexOf(r.id) >= 0; };
		if (op.k === "add") { var i = list.map(function (r) { return r.id; }).indexOf(op.rec.id); if (i >= 0) return list.map(function (r, j) { return j === i ? op.rec : r; }); return [op.rec].concat(list); }
		if (op.k === "patch") return list.map(function (r) { if (r.id !== op.id) return r; var q = Object.assign({}, r, op.set); Object.keys(q).forEach(function (k) { if (q[k] === undefined) delete q[k]; }); return q; });
		if (op.k === "trash") return list.map(function (r) { return has(r) ? Object.assign({}, r, { del: op.at }) : r; });
		if (op.k === "restore") return list.map(function (r) { if (!has(r)) return r; r = Object.assign({}, r); delete r.del; return r; });
		if (op.k === "drop") return list.filter(function (r) { return !has(r); });
		if (op.k === "order") {
			var by = {}; list.forEach(function (r) { by[r.id] = r; });
			var ids = op.ids.filter(function (id, i) { return by[id] && op.ids.indexOf(id) === i; }), k = 0;
			return list.map(function (r) { return ids.indexOf(r.id) >= 0 ? by[ids[k++]] : r; });
		}
		return list;
	};
	/* ids after moving some of them (kept in their order) to just before / after `to` */
	P.moveIds = function (ids, some, to, after) {
		if (some.indexOf(to) >= 0) return ids.slice();
		var mv = ids.filter(function (x) { return some.indexOf(x) >= 0; }), rest = ids.filter(function (x) { return some.indexOf(x) < 0; }), i = rest.indexOf(to);
		if (i < 0) return ids.slice();
		return rest.slice(0, i + (after ? 1 : 0)).concat(mv, rest.slice(i + (after ? 1 : 0)));
	};
	P.total = function (list) { return list.reduce(function (s, r) { return { n: s.n + 1, ms: s.ms + (r.ms || 0), size: s.size + (r.size || 0) }; }, { n: 0, ms: 0, size: 0 }); };
	/* names of where a recording belongs, from the notes library (may be gone: page title kept in r.pt) */
	P.place = function (r, L) {
		function f(a, id) { return id && (a || []).filter(function (x) { return x.id === id; })[0]; }
		L = L || {}; var pg = f(L.pages, r.page), sec = f(L.secs, pg ? pg.sec : r.sec), book = f(L.books, sec ? sec.book : r.book);
		var t = function (p) { return p.title && p.title.trim() ? p.title.trim() : "Untitled page"; };
		return { page: pg ? t(pg) : r.pt ? r.pt + " (page deleted)" : "No page", sec: sec ? sec.name : "No section", book: book ? book.name : "No notebook",
			pageId: pg ? pg.id : r.page || "", secId: sec ? sec.id : r.sec || "", bookId: book ? book.id : r.book || "", live: !!pg };
	};
	/* the library page's view. o = {q, book, sec, page (ids, "" = all), sort: mine|new|old|long|short|big|name, group: none|book|sec|page}.
	 * -> {items: [r...] in the order shown, groups: [{key, name, items}]}. Every word of q must be in the name, a section name or the place; -word leaves out. */
	P.view = function (list, L, o) {
		o = o || {};
		var words = String(o.q || "").toLowerCase().split(/\s+/).filter(Boolean), pl = {};
		var items = P.alive(list).filter(function (r) {
			var p = pl[r.id] = P.place(r, L);
			if (o.book && p.bookId !== o.book || o.sec && p.secId !== o.sec || o.page && p.pageId !== o.page) return false;
			var hay = [r.name, r.s1 || "", p.page, p.sec, p.book].concat((r.sc || []).map(function (s) { return s.n; })).join(" ").toLowerCase();
			return words.every(function (w) { return w.length > 1 && w[0] === "-" ? hay.indexOf(w.slice(1)) < 0 : hay.indexOf(w) >= 0; });
		});
		var C = { "new": function (a, b) { return b.at - a.at; }, old: function (a, b) { return a.at - b.at; }, "long": function (a, b) { return (b.ms || 0) - (a.ms || 0); }, "short": function (a, b) { return (a.ms || 0) - (b.ms || 0); }, big: function (a, b) { return (b.size || 0) - (a.size || 0); }, name: function (a, b) { return String(a.name).localeCompare(String(b.name), undefined, { numeric: true, sensitivity: "base" }); } }[o.sort];
		if (C) items = items.map(function (r, i) { return [r, i]; }).sort(function (a, b) { return C(a[0], b[0]) || a[1] - b[1]; }).map(function (x) { return x[0]; });
		if (!o.group || o.group === "none") return { items: items, groups: [{ key: "", name: "", items: items }] };
		var gs = [], by = {};
		items.forEach(function (r) {
			var p = pl[r.id], key = (o.group === "book" ? p.bookId : o.group === "sec" ? p.secId : p.pageId) || "-", name = o.group === "book" ? p.book : o.group === "sec" ? p.book + " › " + p.sec : p.sec + " › " + p.page;
			if (!by[key]) gs.push(by[key] = { key: key, name: name, items: [] });
			by[key].items.push(r);
		});
		return { items: [].concat.apply([], gs.map(function (g) { return g.items; })), groups: gs };
	};

	/* ---------- files, room ---------- */
	P.ext = function (r) { var m = /\.([a-z0-9]{2,5})$/i.exec(r.file || ""); return m ? m[1].toLowerCase() : /mp4/.test(r.type || "") ? "mp4" : "webm"; };
	P.fileName = function (r) { return (String(r.name || "").replace(/[\\/:*?"<>|\x00-\x1f]+/g, "-").replace(/^[.\s]+|[.\s]+$/g, "").slice(0, 120) || "Notes recording") + "." + P.ext(r); };
	/* a name not in `taken` (compared without case, as Windows and macOS do): "a.mp4" -> "a (2).mp4" */
	P.freeName = function (name, taken) {
		var low = taken.map(function (x) { return x.toLowerCase(); }), d = name.lastIndexOf("."), b = name.slice(0, d), e = name.slice(d), n = name, i = 2;
		while (low.indexOf(n.toLowerCase()) >= 0) n = b + " (" + i++ + ")" + e;
		return n;
	};
	/* how much more fits. est = navigator.storage.estimate(), bps = bytes a second. level: "" fine | "low" under 30 min or 2 GB | "bad" under 5 min or 300 MB */
	P.room = function (est, bps) {
		if (!est || !(est.quota > 0) || est.usage > est.quota) return null;   // more kept than allowed: the browser's number is made up
		var left = Math.max(0, est.quota - (est.usage || 0)), min = bps > 0 ? left / bps / 60 : null, G = 1073741824;
		return { left: left, min: min, level: left < 0.3 * G || min != null && min < 5 ? "bad" : left < 2 * G && min != null && min < 60 || min != null && min < 30 ? "low" : "" };
	};
	P.bytes = function (b) { return b >= 1073741824 ? (b / 1073741824).toFixed(b >= 1.0737e10 ? 0 : 1) + " GB" : b >= 1048576 ? (b / 1048576).toFixed(b >= 1.048e8 ? 0 : 1) + " MB" : Math.max(b > 0 ? 1 : 0, Math.round(b / 1024)) + " KB"; };
	P.mins = function (m) { if (m == null) return ""; m = Math.floor(m); return m < 1 ? "under a minute" : m < 90 ? m + " min" : Math.floor(m / 60) + " h" + (m % 60 >= 1 && m < 600 ? " " + m % 60 + " min" : ""); };
	/* the bytes a second of earlier recordings (for "room for about ..."), else a guess for 1080p */
	P.rate = function (list) { var t = P.total(P.alive(list).filter(function (r) { return r.ms > 20000 && r.size > 0; }).slice(0, 10)); return t.ms > 0 ? t.size / t.ms * 1000 : 8e5; };

	var A = { pure: P };
	if (typeof module !== "undefined" && module.exports) module.exports = A;
	if (typeof window === "undefined" || !window.indexedDB) return A;

	/* ---------- IndexedDB ---------- */
	var dbp = null, chan = null, subs = [];
	try { chan = new BroadcastChannel("mes-notes-recs"); chan.onmessage = function () { fire(); }; } catch (e) { /* one tab only */ }
	function fire() { subs.forEach(function (f) { try { f(); } catch (e) { /* ignore */ } }); }
	function tell() { fire(); if (chan) chan.postMessage(1); }
	A.onChange = function (f) { subs.push(f); };
	function db() {
		if (!dbp) dbp = new Promise(function (res, rej) {
			var r = indexedDB.open("mes-notes", 1);
			r.onupgradeneeded = function () { ["kv", "pages", "blobs"].forEach(function (n) { if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); }); };
			r.onsuccess = function () { r.result.onclose = r.result.onversionchange = function () { try { r.result.close(); } catch (e) { /* ignore */ } dbp = null; }; res(r.result); };
			r.onerror = function () { dbp = null; rej(r.error); };
		});
		return dbp;
	}
	/* fn(tx, set): set(x) = what the promise gives when the transaction has really been written */
	function tx(stores, mode, fn) {
		return db().then(function (d) {
			return new Promise(function (res, rej) {
				var t = d.transaction(stores, mode), out; t.oncomplete = function () { res(out); }; t.onerror = t.onabort = function () { rej(t.error || new Error("the browser stopped the write")); };
				fn(t, function (x) { out = x; });
			});
		});
	}
	function pieces(id) { return IDBKeyRange.bound("rec" + id + ".", "rec" + id + "/", false, true); }
	function pkey(id, n) { return "rec" + id + "." + ("0000" + n).slice(-5); }
	A.get = function (k) { return tx(["kv"], "readonly", function (t, set) { var g = t.objectStore("kv").get(k); g.onsuccess = function () { set(g.result); }; }); };
	A.setKv = function (k, v) { return tx(["kv"], "readwrite", function (t) { t.objectStore("kv").put(v, k); }); };
	A.all = function () { return A.get("recs").then(function (l) { return Array.isArray(l) ? l.filter(function (r) { return r && r.id; }) : []; }); };
	A.list = function () { return A.all().then(P.alive); };
	/* change the stored list; gives back the new list */
	A.apply = function (op) {
		return tx(["kv"], "readwrite", function (t, set) { var s = t.objectStore("kv"), g = s.get("recs"); g.onsuccess = function () { var l = P.apply(g.result, op); s.put(l, "recs"); set(l); }; }).then(function (l) { tell(); return l; });
	};
	/* the video, glued together from its pieces (still on disk) */
	A.blob = function (r) {
		return tx(["blobs"], "readonly", function (t, set) {
			var s = t.objectStore("blobs");
			if (r.parts) { var g = s.getAll(pieces(r.id)); g.onsuccess = function () { set(g.result); }; }
			else { var o = s.get("rec" + r.id); o.onsuccess = function () { set(o.result ? [o.result] : []); }; }
		}).then(function (a) {
			if (!a.length) throw new Error("The video of “" + r.name + "” is no longer in this browser.");
			return r.parts ? new Blob(a, { type: r.type || a[0].type }) : a[0];
		});
	};
	function wipe(ids) {
		return tx(["kv", "blobs"], "readwrite", function (t) {
			var s = t.objectStore("kv"), b = t.objectStore("blobs"), g = s.get("recs");
			g.onsuccess = function () { s.put(P.apply(g.result, { k: "drop", ids: ids }), "recs"); };
			ids.forEach(function (id) { b.delete("rec" + id); b.delete("rect" + id); b.delete(pieces(id)); });
		}).then(tell);
	}
	A.trash = function (ids) { return A.apply({ k: "trash", ids: ids, at: Date.now() }); };
	A.restore = function (ids) { return A.apply({ k: "restore", ids: ids }); };
	/* really remove deleted recordings: older than a day, or all of them now */
	A.empty = function (all) { return A.all().then(function (l) { var ids = l.filter(function (r) { return r.del && (all || Date.now() - r.del > DAY); }).map(function (r) { return r.id; }); return ids.length ? wipe(ids).then(function () { return ids.length; }) : 0; }); };
	A.thumb = function (id) { return tx(["blobs"], "readonly", function (t, set) { var g = t.objectStore("blobs").get("rect" + id); g.onsuccess = function () { set(g.result || null); }; }); };
	A.setThumb = function (id, b) { return tx(["blobs"], "readwrite", function (t) { t.objectStore("blobs").put(b, "rect" + id); }); };
	/* Brave tells every site "2 GB", whatever the real limit is (against tracking), so with 2 GB kept on mes.fm it looked full. null = not known */
	A.estimate = function () { if (navigator.brave) return Promise.resolve(null); return navigator.storage && navigator.storage.estimate ? navigator.storage.estimate().catch(function () { return null; }) : Promise.resolve(null); };
	/* ask the browser not to clear this site's storage by itself when the disk runs low */
	A.persist = function () { try { if (navigator.storage && navigator.storage.persist) return navigator.storage.persist().catch(function () { return false; }); } catch (e) { /* ignore */ } return Promise.resolve(false); };

	/* ---------- a take being recorded ---------- */
	function lockName(id) { return "mes-notes-take:" + id; }
	/* meta = {name, file, type, at, page, sec, book, pt}. keep false = memory only.
	 * push(data) as it arrives · note({sc, pz, ms}) after a mark · peek() -> Promise of the file so far · finish({ms, ...}) -> {rec, blob} · drop() = throw it away. onFail(e) once, when the disk refuses. */
	A.take = function (id, meta, keep, onFail) {
		var pend = [], bytes = 0, last = Date.now(), n = 0, size = 0, mem = [], failed = false, over = false, chain = Promise.resolve(), info = {}, free = null;
		if (keep && navigator.locks) navigator.locks.request(lockName(id), function () { return new Promise(function (r) { if (over) r(); else free = r; }); }).catch(function () { /* ignore */ });
		function release() { over = true; if (free) free(); }
		function journal() { return Object.assign({}, meta, info, { id: id, parts: n, size: size, beat: Date.now() }); }
		function store(part) {
			return tx(["kv", "blobs"], "readwrite", function (t) {
				t.objectStore("blobs").put(part, pkey(id, n)); n++; size += part.size; t.objectStore("kv").put(journal(), "rectake:" + id);
			}).catch(function (e) { n--; size -= part.size; throw e; });
		}
		function flush() {
			if (!pend.length) return chain; var part = new Blob(pend, { type: meta.type }); pend = []; bytes = 0; last = Date.now();
			if (!keep) { mem.push(part); return chain; }
			// after a refused write everything stays in memory, in order, until finish() tries again
			chain = chain.then(function () { if (failed) { mem.push(part); return; } return store(part).catch(function (e) { failed = true; mem.push(part); if (onFail) onFail(e); }); });
			return chain;
		}
		return {
			id: id,
			push: function (b) { if (over) return; pend.push(b); bytes += b.size; if (bytes > 8388608 || Date.now() - last > 4000) flush(); },
			set: function (x) { info = x; },   // how far it is, for the journal's next write
			note: function (x) { info = x; if (keep && !over) flush(); },
			bytes: function () { return size + mem.reduce(function (s, b) { return s + b.size; }, 0) + bytes; },
			failed: function () { return failed; },
			/* the file as far as it is written, while it goes on (rec-check/check.js) */
			peek: function () { flush(); return chain.then(function () { return n ? A.blob({ id: id, parts: n, name: meta.name, type: meta.type }) : null; }).then(function (b) { return new Blob((b ? [b] : []).concat(mem), { type: meta.type }); }); },
			finish: function (x) {
				info = x; flush();
				return chain.then(function () {
					if (!keep || !failed) return;
					var again = mem; mem = [];   // the disk refused earlier: maybe there is room now
					return again.reduce(function (p, part) { return p.then(function () { if (mem.length) { mem.push(part); return; } return store(part).catch(function () { mem.push(part); }); }); }, Promise.resolve());
				}).then(function () {
					var whole = keep && !mem.length, rec = Object.assign({}, meta, info, { id: id }); delete rec.beat;
					if (whole) {
						rec.parts = n; rec.size = size;
						return tx(["kv"], "readwrite", function (t) { var s = t.objectStore("kv"), g = s.get("recs"); g.onsuccess = function () { s.put(P.apply(g.result, { k: "add", rec: rec }), "recs"); s.delete("rectake:" + id); }; })
							.then(function () { release(); tell(); return A.blob(rec); }).then(function (b) { return { rec: rec, blob: b }; });
					}
					// memory only, or the disk is full: the pieces that were written stay as they are (recover() can still use them)
					return (n ? A.blob({ id: id, parts: n, name: meta.name, type: meta.type }) : Promise.resolve(null)).then(function (b) { var bl = new Blob((b ? [b] : []).concat(mem), { type: meta.type }); rec.size = bl.size; rec.mem = true; if (!n) release(); return { rec: rec, blob: bl }; });
				});
			},
			drop: function () { over = true; pend = []; mem = []; return chain.then(function () { release(); if (!keep) return; return tx(["kv", "blobs"], "readwrite", function (t) { t.objectStore("kv").delete("rectake:" + id); t.objectStore("blobs").delete(pieces(id)); }); }); }
		};
	};
	/* a whole video put into the store (a "this visit only" recording kept after all) */
	A.put = function (rec, blob) {
		rec = Object.assign({}, rec, { parts: 1, size: blob.size }); delete rec.mem;
		return tx(["kv", "blobs"], "readwrite", function (t) { var s = t.objectStore("kv"), g = s.get("recs"); t.objectStore("blobs").delete(pieces(rec.id)); t.objectStore("blobs").put(blob, pkey(rec.id, 0)); g.onsuccess = function () { s.put(P.apply(g.result, { k: "add", rec: rec }), "recs"); s.delete("rectake:" + rec.id); }; }).then(function () { tell(); return rec; });
	};
	/* takes cut short by a refresh, a crash or a closed tab become normal recordings; gives them back */
	A.recover = function () {
		return tx(["kv"], "readonly", function (t, set) { var g = t.objectStore("kv").getAll(IDBKeyRange.bound("rectake:", "rectake;")); g.onsuccess = function () { set(g.result); }; }).then(function (js) {
			return Promise.all(js.map(function (j) {
				function go() {
					return tx(["kv", "blobs"], "readwrite", function (t, set) {
						var s = t.objectStore("kv"), jg = s.get("rectake:" + j.id);
						jg.onsuccess = function () {
							var x = jg.result; if (!x) return;   // another tab was first
							var c = t.objectStore("blobs").count(pieces(x.id));
							c.onsuccess = function () {
								s.delete("rectake:" + x.id); if (!c.result) return;
								var r = Object.assign({}, x, { parts: c.result, name: x.name + " (recovered)", cut: true }); delete r.beat;
								var g = s.get("recs"); g.onsuccess = function () { s.put(P.apply(g.result, { k: "add", rec: r }), "recs"); set(r); };
							};
						};
					});
				}
				if (navigator.locks) return navigator.locks.request(lockName(j.id), { ifAvailable: true }, function (l) { return l ? go() : null; });
				return Date.now() - (j.beat || 0) > 60000 ? go() : null;
			}));
		}).then(function (rs) { rs = rs.filter(Boolean); if (rs.length) tell(); return rs; });
	};

	/* ---------- marks for the Video Editor: IndexedDB "mes-recinfo", under the video file's size in bytes ---------- */
	function idb2(mode, fn) {
		return new Promise(function (res, rej) {
			var o = indexedDB.open("mes-recinfo", 1); o.onupgradeneeded = function () { o.result.createObjectStore("r"); }; o.onerror = function () { rej(o.error); };
			o.onsuccess = function () { var d = o.result, out, t = d.transaction("r", mode); t.oncomplete = function () { d.close(); res(out); }; t.onerror = t.onabort = function () { d.close(); rej(t.error); }; fn(t.objectStore("r"), function (x) { out = x; }); };
		});
	}
	/* r without pz / sc (made before 2026-12-21) keeps what was stored for its size */
	A.saveInfo = function (size, r, src) {
		if (!size) return Promise.resolve();
		return idb2("readwrite", function (s) {
			var now = Date.now(), key = String(size), c = s.openCursor(), old = null;
			c.onsuccess = function () {
				var q = c.result;
				if (q) { if (q.key === key) old = q.value; else if (!q.value || now - q.value.at > 180 * DAY) q.delete(); q.continue(); return; }
				var i = P.info(Object.assign({ pz: old && old.pz }, r)); if (!i) return;
				s.put({ v: 2, at: now, src: src || "notes", pz: i.pz, sc: i.sc, s1: i.s1 }, key);
			};
		}).catch(function () { /* only a help */ });
	};
	/* throw away a take whose pieces are on disk but which never made the list (a full disk) */
	A.forget = function (id) { return tx(["kv", "blobs"], "readwrite", function (t) { t.objectStore("kv").delete("rectake:" + id); t.objectStore("blobs").delete(pieces(id)); }); };
	A.readInfo = function (size) { return idb2("readonly", function (s, set) { var g = s.get(String(size)); g.onsuccess = function () { set(g.result || null); }; }).catch(function () { return null; }); };
	/* the marks a video file carries (see P.markBox), or null; reads only its last bytes */
	function bytes(b) { return new Response(b).arrayBuffer().then(function (a) { return new Uint8Array(a); }); }
	A.readMarks = function (f) {
		if (!f || f.size < 64) return Promise.resolve(null);
		return bytes(f.slice(f.size - 8)).then(function (u) { var n = P.markLen(u); return n < 32 || n > 4194304 || n > f.size ? null : bytes(f.slice(f.size - n)).then(P.markRead); }).catch(function () { return null; });
	};
	/* the video with its sections in it, for a copy that leaves this browser (nothing is read, the box is only put behind it) */
	A.marked = function (b, r) { var x = P.markBox(r, b.size, P.ext(r)); return x ? new Blob([b, x], { type: b.type || r.type }) : b; };
	/* put them into a file that is on the disk already: true when done, false when the file is not that very video (its size tells) */
	A.markFile = function (h, r, size) {
		var x = P.markBox(r, size, P.ext(r)); if (!x) return Promise.resolve(false);
		if (window.MESDesk && h.deskPath) return MESDesk.call("append", h.deskPath, size, x);
		return h.getFile().then(function (f) {
			if (f.size !== size) return false;
			return h.createWritable({ keepExistingData: true }).then(function (w) { return w.write({ type: "write", position: size, data: x }).then(function () { return w.close(); }, function (e) { return w.abort().catch(function () { /* ignore */ }).then(function () { throw e; }); }); }).then(function () { return true; });
		});
	};
	/* open recordings in the Video Editor, in this order: only their ids travel, /video takes the videos from here one at a time.
	 * Call it inside the click. onBlocked(url) when the browser refuses the new tab. */
	A.openInVideo = function (list, onBlocked) {
		var url = "/video?notesrec=" + list.map(function (r) { return encodeURIComponent(r.id); }).join(","), w = null;
		try { w = window.open(url, "_blank"); } catch (e) { /* ignore */ }
		if (!w && onBlocked) onBlocked(url);
		return !!w;
	};
	return A;
})();
if (typeof window !== "undefined") window.MESNotesRecs = MESNotesRecs;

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

/* MES Video Editor, "Old footage": the parts without a page (tests: node tool_apps_src/video-footage-tests.js).
 * Searching the Internet Archive (query, rights, length, which file to use) and cutting a part out of an MP4 while it streams in:
 * archive.org/cors/<id>/<file> answers other sites but only with the whole file from its first byte, so cutPart() reads the file's index
 * (it sits at the front), drops everything before the chosen part and stops the download right after it. No proxy, nothing re-encoded. */
(function (root) {
	"use strict";
	var F = {};
	F.HOST = "https://archive.org";
	F.PER = 24;

	/* ---------- choices ---------- */
	F.TOPICS = [["", "Most watched"], ["atomic bomb", "Atomic tests"], ["apollo moon", "Moon & Apollo"], ["civil defense", "Civil defense"], ["factory", "Factories"], ["steel", "Steel"], ["electricity", "Electricity"], ["science", "Science"], ["airplane", "Airplanes"], ["train railroad", "Trains"], ["new york city", "New York"], ["hurricane", "Storms"], ["fire", "Fire"], ["world war", "World war"], ["television", "Television"], ["school", "School"], ["kitchen", "Kitchens"], ["farm", "Farms"], ["automobile", "Cars"], ["advertising", "Adverts"]];
	// offered while typing
	F.SUGGEST = ["atomic bomb", "radiation", "civil defense", "nuclear power", "rocket launch", "apollo moon", "space", "satellite", "astronaut", "airplane", "helicopter", "airport", "train railroad", "ship", "submarine", "automobile", "highway", "traffic", "bridge", "dam", "skyscraper", "construction", "demolition", "steel", "factory", "coal mine", "oil", "electricity", "telephone", "radio", "television", "computer", "science", "laboratory", "microscope", "chemistry", "physics", "mathematics", "school", "teenagers", "family", "kitchen", "housewife", "supermarket", "money", "bank", "election", "president", "propaganda", "communism", "cold war", "world war", "pearl harbor", "hiroshima", "army training", "police", "crime", "fire", "firefighters", "hurricane", "tornado", "flood", "earthquake", "volcano", "weather", "ocean", "farm", "forest", "animals", "health", "hospital", "vaccine", "smoking", "safety", "advertising", "cartoon", "dance", "sports", "new york city", "san francisco", "chicago", "japan", "germany", "russia", "vietnam"];
	F.YEARS = [["", "Old (before 1980)"], ["any", "Any time"], ["-1929", "Before 1930"], ["1930-1939", "1930s"], ["1940-1949", "1940s"], ["1950-1959", "1950s"], ["1960-1969", "1960s"], ["1970-1979", "1970s"], ["1980-", "1980 and later"]];
	F.LENS = [["", "Any length"], ["0-120", "Under 2 min"], ["120-600", "2 to 10 min"], ["600-1800", "10 to 30 min"], ["1800-", "Over 30 min"]];
	F.COLORS = [["", "Colour or not"], ["color", "Colour"], ["bw", "Black and white"]];
	F.COLLS = [["", "All collections"], ["prelinger", "Prelinger Archives"], ["gov", "US government films"], ["nara", "US National Archives"], ["news", "Universal newsreels"], ["nasa", "NASA"]];
	// house hearings and C-SPAN sit in the government collection: hours of meetings, not old film
	var GOV = "collection:(FedFlix OR usgovfilms) AND NOT identifier:(gov.house* OR org.c-span*)", NARA = '(identifier:gov.archives* OR creator:"National Archives and Records Administration")';
	var COLLQ = { prelinger: "collection:prelinger", gov: GOV, nara: "collection:(FedFlix OR usgovfilms) AND " + NARA, news: "collection:universal_newsreels", nasa: "collection:nasa",
		"": "collection:(prelinger OR FedFlix OR usgovfilms OR universal_newsreels OR nasa) AND NOT identifier:(gov.house* OR org.c-span*)" };
	// licences that let anyone use the film in any video, also one with ads: public domain, CC0, CC BY, CC BY-SA
	var FREEQ = '(licenseurl:(*publicdomain* OR *licenses\\/by\\/* OR *licenses\\/by-sa\\/*) OR rights:"public domain")';

	/* ---------- the query ---------- */
	// the words of a search: "quoted phrases" stay together, everything the search engine would read as a command is taken out
	F.words = function (q) {
		var out = [], s = String(q || "").slice(0, 200).replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
		s = s.replace(/"([^"]*)"/g, function (_, p) { p = clean(p); if (p) out.push(p.indexOf(" ") >= 0 ? '"' + p + '"' : p); return " "; });
		clean(s).split(" ").forEach(function (w) { if (w) out.push(/-/.test(w) ? '"' + w + '"' : w); });
		return out.slice(0, 8);
		function clean(x) { return x.replace(/[^\p{L}\p{N}\s'-]+/gu, " ").replace(/(^|\s)['-]+|['-]+(?=\s|$)/g, " ").replace(/\s+/g, " ").trim().toLowerCase(); }
	};
	// o = {q, years, color, coll, all (also without a clear licence)} -> the search text
	F.query = function (o) {
		o = o || {};
		var p = ["mediatype:movies", COLLQ[o.coll] || COLLQ[""]];
		// every word in the title, the topics or the description; the reviews people wrote are not searched (they matched everything)
		F.words(o.q).forEach(function (w) { p.push("(title:" + w + " OR subject:" + w + " OR description:" + w + ")"); });
		var y = /^(\d*)-(\d*)$/.exec(o.years || ""); if (y && (y[1] || y[2])) p.push("year:[" + (y[1] || "1880") + " TO " + (y[2] || "2030") + "]"); else if (o.years !== "any") p.push("NOT year:[1980 TO 2030]");   // films without a year stay in: many old ones have none
		if (o.color === "color") p.push("color:(color OR colour OR C)"); else if (o.color === "bw") p.push('color:("B&W" OR bw OR "black and white")');
		if (!o.all) p.push(FREEQ);
		return p.join(" AND ");
	};
	F.searchUrl = function (o) {
		var u = ["q=" + encodeURIComponent(F.query(o))];
		["identifier", "title", "creator", "year", "date", "runtime", "color", "licenseurl", "rights", "collection"].forEach(function (f) { u.push("fl%5B%5D=" + f); });
		u.push("sort%5B%5D=" + encodeURIComponent("downloads desc"));   // most watched first: the archive's own order put news items with one passing word on top
		u.push("rows=" + F.PER, "page=" + (o.page || 1), "output=json");
		return F.HOST + "/advancedsearch.php?" + u.join("&");
	};

	/* ---------- reading a record ---------- */
	function one(v) { return v == null ? "" : String(Array.isArray(v) ? v[0] : v); }
	function many(v) { return (v == null ? [] : Array.isArray(v) ? v : [v]).map(String); }
	F.plain = function (h) { return String(h || "").replace(/<(br|\/p|\/div|\/li)[^>]*>/gi, " ").replace(/<[^>]*>/g, "").replace(/&nbsp;|&#160;/g, " ").replace(/&quot;|&#34;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim(); };
	// "9:15", "0:09:56", "1h 21' 03\"", "28' 02\"", "ca. 12 min", "45 seconds" -> seconds (0 = not known)
	F.seconds = function (s) {
		s = one(s).trim(); var m;
		if (!s) return 0;
		if ((m = /(\d+):(\d{1,2})(?::(\d{1,2}))?/.exec(s))) return m[3] != null ? +m[1] * 3600 + +m[2] * 60 + +m[3] : +m[1] * 60 + +m[2];
		var h = /(\d+)\s*h/i.exec(s), mi = /(\d+(?:\.\d+)?)\s*(?:'(?!')|′|m(?!s))/i.exec(s), se = /(\d+(?:\.\d+)?)\s*(?:"|″|''|s)/i.exec(s);
		var t = (h ? +h[1] * 3600 : 0) + (mi ? +mi[1] * 60 : 0) + (se ? +se[1] : 0);
		return t || (/^\d+(\.\d+)?$/.test(s) ? +s : 0);
	};
	F.year = function (d) { var m = /\b(1[89]\d\d|20\d\d)\b/.exec(one(d.year) || one(d.date)); return m ? +m[1] : 0; };
	F.colour = function (c) { c = one(c); var bw = /b\s*(&|\/|and)?\s*w|black/i.test(c), co = /colou?r|\bc\b/i.test(c); return bw && co ? "Colour and B&W" : bw ? "B&W" : co ? "Colour" : ""; };
	F.clock = function (s, tenths) { s = Math.max(0, s || 0); var t = tenths ? Math.round(s * 10) / 10 : Math.round(s), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, x = t % 60, xs = tenths ? x.toFixed(1) : String(x); if (x < 10) xs = "0" + xs; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + xs; };
	// what someone types in a time box -> seconds, or null
	F.parseClock = function (s) { var p = String(s).trim().replace(",", ".").split(":"); if (!p.length || p.length > 3 || p.some(function (x) { return !/^\d+(\.\d+)?$/.test(x); })) return null; return p.reduce(function (a, x) { return a * 60 + +x; }, 0); };

	// rights, only from the film's own record -> {ok, id, name, credit (must be given), says (the record's words), url}
	F.rights = function (d) {
		var url = one(d.licenseurl).trim(), txt = F.plain(many(d.rights).join(" ")), r = { ok: false, id: "none", name: "No licence stated", credit: false, says: txt, url: /^https?:\/\//.test(url) ? url : "" }, m;
		function set(id, name, ok, credit) { r.id = id; r.name = name; r.ok = ok; r.credit = !!credit; return r; }
		// a sentence that claims or limits rights beats a licence button someone pressed while uploading
		var held = /\(c\)|©|copyright(ed)? (by|held|owned)|all rights reserved|rights owned|permission|non-?commercial|not (in the |in )?public domain|may (still )?be|unknown|undetermined/i.test(txt);
		if (/creativecommons\.org\/(publicdomain\/zero|licenses\/publicdomain\/zero)/i.test(url)) return held ? set("held", "Check the rights", false) : set("cc0", "CC0", true);
		if (/creativecommons\.org\/(licenses\/publicdomain|publicdomain\/mark|licenses\/mark)/i.test(url)) return held ? set("held", "Check the rights", false) : set("pd", "Public domain", true);
		if ((m = /creativecommons\.org\/licenses\/(by(?:-(?:nc|nd|sa))*)\/(\d\.\d)?/i.exec(url))) {
			var k = m[1].toLowerCase(), free = k === "by" || k === "by-sa";
			return set(k, "CC " + k.toUpperCase() + (m[2] ? " " + m[2] : ""), free && !held, free);
		}
		if (held) return set("held", "Check the rights", false);
		if (/\bpublic domain\b/i.test(txt)) return set("pd", "Public domain", true);
		return r;
	};
	F.rightsText = function (r) {
		if (r.ok && r.credit) return "Free to use in any video, also one with ads, if you give credit (the line below)" + (r.id === "by-sa" ? ". Share-alike: a video that uses it should carry the same licence." : ".");
		if (r.ok) return "Its record says it is free to use in any video, also one with ads. No credit is required; naming the source is good manners.";
		if (/^by-/.test(r.id)) return "This licence does not allow every use (" + (/nc/.test(r.id) ? "no commercial use, so not in a video with ads" : "") + (/nc/.test(r.id) && /nd/.test(r.id) ? "; " : "") + (/nd/.test(r.id) ? "no changed versions, so no cutting" : "") + ").";
		if (r.id === "held") return "Its record names an owner or a limit. Ask the owner, or pick another film.";
		return "Its record does not say it is free to use. Find out who owns it before you publish a video with it.";
	};
	var CNAME = [["prelinger", "Prelinger Archives"], ["universal_newsreels", "Universal Newsreels"], ["nasa", "NASA"], ["fedflix", "FedFlix"], ["usgovfilms", "US government films"]];
	F.collection = function (d) {
		var id = one(d.identifier), cr = many(d.creator).join(" "), cs = many(d.collection).map(function (x) { return x.toLowerCase(); });
		if (/^gov\.archives/i.test(id) || /National Archives and Records Administration/i.test(cr)) return "US National Archives";
		for (var i = 0; i < CNAME.length; i++) if (cs.indexOf(CNAME[i][0]) >= 0) return CNAME[i][1];
		return "Internet Archive";
	};
	// a search result or a full record -> what the list shows; null when it has no usable name
	F.item = function (d) {
		var id = one(d && d.identifier); if (!/^[A-Za-z0-9._-]{1,150}$/.test(id)) return null;
		var it = { id: id, title: F.plain(one(d.title)).slice(0, 160) || id, by: F.plain(many(d.creator).join(", ")).slice(0, 120), year: F.year(d), dur: F.seconds(d.runtime), color: F.colour(d.color), coll: F.collection(d), rights: F.rights(d), page: F.HOST + "/details/" + id, thumb: F.HOST + "/services/img/" + id };
		it.credit = F.credit(it); return it;
	};
	F.credit = function (it) {
		var r = it.rights, by = it.by && it.by.toLowerCase() !== "unknown" && it.by.toLowerCase().indexOf(it.coll.toLowerCase().replace(/^us /, "")) < 0 ? it.by.replace(/\.$/, "") : "";
		return "“" + it.title + "”" + (it.year ? " (" + it.year + ")" : "") + (by ? ", " + by : "") + ". " + (r.ok ? r.name + (r.credit && r.url ? " (" + r.url + ")" : "") : "Rights not confirmed") + ". " + (it.coll === "Internet Archive" ? "" : it.coll + ", ") + "Internet Archive: " + it.page;
	};
	// films with all the words in the title go first, otherwise the order stays
	F.rank = function (its, q) {
		var ws = F.words(q).map(function (w) { return w.replace(/"/g, ""); }); if (!ws.length) return its;
		function hit(it) { var t = " " + it.title.toLowerCase().replace(/[^\p{L}\p{N}'-]+/gu, " "); return ws.every(function (w) { return t.indexOf(" " + w) >= 0; }) ? 0 : 1; }
		return its.map(function (it, i) { return [hit(it), i, it]; }).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).map(function (x) { return x[2]; });
	};
	F.lenOk = function (sec, want) { var m = /^(\d*)-(\d*)$/.exec(want || ""); return !m || (sec > 0 && sec >= +(m[1] || 0) && sec < +(m[2] || Infinity)); };

	/* ---------- which file ---------- */
	// the record's file list -> films [{name, dur, files: [{name, size, w, h, dur, small}]}], best copy first; one record can hold many films
	F.films = function (files) {
		var by = {}, order = [];
		(files || []).forEach(function (f) {
			var n = String(f.name || ""), fmt = String(f.format || "");
			if (!/\.(mp4|m4v)$/i.test(n) || f.private === "true" || f.private === true) return;
			if (/HiRes/i.test(fmt) || (/^MPEG4$/i.test(fmt) && +f.mtime > 0 && +f.mtime < 1167609600)) return;   // before 2007 these were MPEG-4 part 2, which browsers cannot show
			var size = +f.size || 0, dur = F.seconds(f.length); if (!size) return;
			var key = n.replace(/\.(mp4|m4v)$/i, "").replace(/(\.ia|_512kb|_h264|_hd|_edit|_archive)+$/i, "").toLowerCase(), g = by[key];
			if (!g) { g = by[key] = { name: n.replace(/^.*\//, "").replace(/\.(mp4|m4v)$/i, "").replace(/(\.ia|_512kb|_edit)+$/i, "").replace(/_/g, " "), dur: 0, files: [] }; order.push(g); }
			g.dur = Math.max(g.dur, dur);
			g.files.push({ name: n, size: size, w: +f.width || 0, h: +f.height || 0, dur: dur, small: /512kb/i.test(fmt + n) });
		});
		order.forEach(function (g) { g.files.sort(function (a, b) { return (b.h - a.h) || (a.size - b.size); }); });
		return order;
	};
	// the copy to start with: the sharpest one up to 720 lines that does not weigh more than about 5 Mbit/s, else the lightest
	F.pick = function (film) {
		var fs = film.files, dur = film.dur || 600;
		return fs.filter(function (f) { return f.h > 0 && f.h <= 720 && f.size / dur <= 650000; })[0] || fs.slice().sort(function (a, b) { return a.size - b.size; })[0] || null;
	};
	function path(id, name) { return encodeURIComponent(id) + "/" + String(name).split("/").map(encodeURIComponent).join("/"); }
	F.playUrl = function (id, name) { return F.HOST + "/download/" + path(id, name); };
	F.readUrl = function (id, name) { return F.HOST + "/cors/" + path(id, name); };
	// the archive cuts by itself too, but that answer is not open to other sites: only good as a link the person opens
	F.partUrl = function (id, name, a, b) { return F.playUrl(id, name) + "?start=" + (Math.round(a * 10) / 10) + "&end=" + (Math.round(b * 10) / 10); };
	// bytes that must come in to get a..b, and about how many of them are kept
	F.cost = function (f, dur, a, b) { dur = f.dur || dur || 1; return { read: Math.min(f.size, f.size * Math.min(1, b / dur) * 1.02 + 1e6), keep: Math.min(f.size, f.size * Math.min(1, Math.max(0, b - a) / dur) * 1.05) }; };
	F.mb = function (n) { return n >= 1e9 ? (n / 1e9).toFixed(1) + " GB" : n >= 9.95e6 ? Math.round(n / 1e6) + " MB" : Math.max(0.1, n / 1e6).toFixed(1) + " MB"; };
	F.MAX_READ = 2e9; F.MAX_KEEP = 400e6; F.WARN_READ = 200e6;
	F.checkCost = function (c) {
		if (c.keep > F.MAX_KEEP) return "This part is too big (" + F.mb(c.keep) + "; the limit is " + F.mb(F.MAX_KEEP) + "). Choose a shorter part or the smaller copy.";
		if (c.read > F.MAX_READ) return "The archive sends a film from its beginning, and up to this part that is " + F.mb(c.read) + ". Choose the smaller copy or an earlier part, or use the link “Open just this part at the archive”.";
		return "";
	};
	F.fileName = function (it, a, b) { return (it.title + (it.year ? " (" + it.year + ")" : "")).replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").slice(0, 80).trim() + " " + F.clock(a).replace(/:/g, ".") + "-" + F.clock(b).replace(/:/g, ".") + ".mp4"; };
	// old copies squeezed to a narrow picture (368 x 480): these films are 4:3
	F.shape = function (w, h) { return w > 0 && h > 0 && w / h < 1.25 ? [Math.round(h * 4 / 3 / 2) * 2, h] : [w, h]; };

	/* ---------- MP4: read the index, choose the samples, write a new small file ---------- */
	function u32(b, o) { return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0; }
	function u64(b, o) { return u32(b, o) * 4294967296 + u32(b, o + 4); }
	function s32(b, o) { return (b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]; }
	function cc(b, o) { return String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]); }
	// the boxes in b[from, to) -> [{t, o (start), d (data start), e (end)}]; e may lie past the bytes read so far
	F.boxes = function (b, from, to) {
		var out = [], o = from || 0; to = to == null ? b.length : to;
		while (o + 8 <= to) {
			var n = u32(b, o), d = o + 8; if (n === 1) { if (o + 16 > to) break; n = u64(b, o + 8); d = o + 16; } else if (n === 0) n = Infinity;
			if (n < 8) break;
			out.push({ t: cc(b, o + 4), o: o, d: d, e: o + n }); o += n;
		}
		return out;
	};
	function kid(b, p, t) { return p && F.boxes(b, p.d, p.e).filter(function (x) { return x.t === t; })[0]; }
	function err(code, msg) { var e = new Error(msg); e.code = code; return e; }
	F.err = err;
	var CODECS = { avc1: 1, avc3: 1, hvc1: 1, hev1: 1, av01: 1, vp09: 1 };
	// b holds the moov box m -> {ftyp?, v, a}: per track the sample tables (dts / cts in track time, off, size, key) and the boxes to copy
	F.parseMoov = function (b, m) {
		var out = { v: null, a: null }, mvhd = kid(b, m, "mvhd"), mts = mvhd ? u32(b, mvhd.d + (b[mvhd.d] ? 20 : 12)) : 1000, other = "";
		F.boxes(b, m.d, m.e).forEach(function (tr) {
			if (tr.t !== "trak") return;
			var mdia = kid(b, tr, "mdia"), hd = kid(b, mdia, "hdlr"), minf = kid(b, mdia, "minf"), st = kid(b, minf, "stbl"), sd = kid(b, st, "stsd"); if (!hd || !sd) return;
			var type = cc(b, hd.d + 8), k = type === "vide" ? "v" : type === "soun" ? "a" : ""; if (!k || out[k]) return;
			var codec = cc(b, sd.d + 12); if (k === "v" ? !CODECS[codec] : codec !== "mp4a") { other = codec; return; }
			var mh = kid(b, mdia, "mdhd"), T = { codec: codec, ts: u32(b, mh.d + (b[mh.d] ? 20 : 12)), shift: 0 }, i, j, n, o;
			// edit list: how much of the track's start is skipped (sound: the encoder's run-up), or an empty lead-in
			var el = kid(b, kid(b, tr, "edts"), "elst");
			if (el) for (n = u32(b, el.d + 4), o = el.d + 8, i = 0; i < n; i++) {
				var v1 = b[el.d], sdur = v1 ? u64(b, o) : u32(b, o), mt = v1 ? s32(b, o + 8) * 4294967296 + u32(b, o + 12) : s32(b, o + 4); o += v1 ? 20 : 12;
				if (mt < 0) T.shift += sdur / mts; else { T.shift -= mt / T.ts; break; }
			}
			var sz = kid(b, st, "stsz"), N = u32(b, sz.d + 8), fix = u32(b, sz.d + 4); T.n = N;
			T.size = new Uint32Array(N); for (i = 0; i < N; i++) T.size[i] = fix || u32(b, sz.d + 12 + 4 * i);
			T.dts = new Float64Array(N); T.dur = new Uint32Array(N); T.co = new Int32Array(N);
			var tt = kid(b, st, "stts"), t = 0, s = 0; for (n = u32(b, tt.d + 4), i = 0; i < n; i++) for (var c = u32(b, tt.d + 8 + 8 * i), dl = u32(b, tt.d + 12 + 8 * i); c-- > 0 && s < N; s++) { T.dts[s] = t; T.dur[s] = dl; t += dl; }
			var ct = kid(b, st, "ctts"); if (ct) { T.ctv = b[ct.d]; for (s = 0, n = u32(b, ct.d + 4), i = 0; i < n; i++) for (c = u32(b, ct.d + 8 + 8 * i), dl = s32(b, ct.d + 12 + 8 * i); c-- > 0 && s < N; s++) T.co[s] = dl; T.hasCo = true; }
			var ss = kid(b, st, "stss"); T.key = new Uint8Array(N); if (ss) for (n = u32(b, ss.d + 4), i = 0; i < n; i++) T.key[u32(b, ss.d + 8 + 4 * i) - 1] = 1; else T.key.fill(1); T.hasSync = !!ss;
			var co = kid(b, st, "stco"), big = !co; co = co || kid(b, st, "co64"); var sc = kid(b, st, "stsc"), chunks = u32(b, co.d + 4), runs = u32(b, sc.d + 4);
			T.off = new Float64Array(N); s = 0;
			for (i = 0; i < runs; i++) {
				var first = u32(b, sc.d + 8 + 12 * i), per = u32(b, sc.d + 12 + 12 * i), last = i + 1 < runs ? u32(b, sc.d + 8 + 12 * (i + 1)) : chunks + 1;
				for (j = first; j < last && j <= chunks; j++) { o = big ? u64(b, co.d + 8 + 8 * (j - 1)) : u32(b, co.d + 8 + 4 * (j - 1)); for (c = 0; c < per && s < N; c++, s++) { T.off[s] = o; o += T.size[s]; } }
			}
			function copy(x) { return x ? b.slice(x.o, x.e) : null; }
			T.tkhd = copy(kid(b, tr, "tkhd")); T.mdhd = copy(mh); T.hdlr = copy(hd); T.mh = copy(kid(b, minf, k === "v" ? "vmhd" : "smhd")); T.dinf = copy(kid(b, minf, "dinf")); T.stsd = copy(sd);
			if (k === "v") { T.w = (T.stsd[48] << 8) | T.stsd[49]; T.h = (T.stsd[50] << 8) | T.stsd[51]; }
			out[k] = T;
		});
		if (!out.v || !out.v.n) throw err("codec", other ? "This copy is in an old format the browser cannot show (" + other + ")." : "This file has no picture.");
		return out;
	};
	function pres(T, i) { return (T.dts[i] + T.co[i]) / T.ts + T.shift; }
	// the samples for start..end (seconds as the player shows them) -> {lo, hi (bytes to keep), v: [i, j), a: [i, j), lead (where the part begins in the new file), len}
	F.plan = function (mv, a, b) {
		var v = mv.v, k = 0, j, end = 0, lo = Infinity, hi = 0;
		for (j = 0; j < v.n; j++) if (v.key[j]) { if (pres(v, j) <= a + 1e-3) k = j; else break; }
		for (j = k; j < v.n; j++) { if (pres(v, j) < b - 1e-4) end = j + 1; else if (v.dts[j] / v.ts + v.shift > b + 1) break; }
		if (end <= k || a >= pres(v, v.n - 1) + v.dur[v.n - 1] / v.ts) throw err("range", "That part is outside the film.");
		// a file starts at its first sample, so the sound starts where the picture's own first moment (c0) is counted from
		var c0 = v.co[k] / v.ts, from = pres(v, k) - c0, P = { v: [k, end], a: null, lead: Math.max(c0, a - from), len: 0 };
		P.len = Math.min(b, pres(v, end - 1) + v.dur[end - 1] / v.ts) - Math.max(a, pres(v, k));
		if (mv.a && mv.a.n) {
			var s = mv.a, i = 0; while (i + 1 < s.n && Math.abs(pres(s, i + 1) - from) <= Math.abs(pres(s, i) - from)) i++;
			for (j = i; j < s.n && pres(s, j) < b + 0.05; j++);
			if (j > i) P.a = [i, j];
		}
		[[v, P.v], [mv.a, P.a]].forEach(function (q) { if (q[1]) for (var x = q[1][0]; x < q[1][1]; x++) { lo = Math.min(lo, q[0].off[x]); hi = Math.max(hi, q[0].off[x] + q[0].size[x]); } });
		P.lo = lo; P.hi = hi; return P;
	};
	function num(v) { return [v >>> 24 & 255, v >>> 16 & 255, v >>> 8 & 255, v & 255]; }
	function cat(list) { var n = 0, o = 0; list.forEach(function (x) { n += x.length; }); var r = new Uint8Array(n); list.forEach(function (x) { r.set(x, o); o += x.length; }); return r; }
	function box(t, parts) { var d = cat(parts); return cat([num(d.length + 8), [t.charCodeAt(0), t.charCodeAt(1), t.charCodeAt(2), t.charCodeAt(3)], d]); }
	function table(t, ver, rows, extra) { var n = 0; rows.forEach(function (r) { n += r.length; }); var d = new Uint8Array(8 + (extra ? extra.length : 0) + 4 * n), dv = new DataView(d.buffer), o = 4; d[0] = ver; if (extra) { d.set(extra, 4); o += extra.length; } dv.setUint32(o, rows.length); o += 4; rows.forEach(function (r) { r.forEach(function (x) { dv.setUint32(o, x >>> 0); o += 4; }); }); return box(t, [d]); }
	function runs(T, r, f) { var out = []; for (var i = r[0]; i < r[1]; i++) { var x = f(T, i), l = out[out.length - 1]; if (l && l[1] === x) l[0]++; else out.push([1, x]); } return out; }
	function put32(b, o, v) { b[o] = v >>> 24 & 255; b[o + 1] = v >>> 16 & 255; b[o + 2] = v >>> 8 & 255; b[o + 3] = v & 255; }
	// everything before the kept bytes: ftyp + moov + the head of mdat. The kept bytes [lo, hi) follow as they came
	F.header = function (mv, P) {
		var shape = F.shape(mv.v.w, mv.v.h), MS = 1000;
		function secs(T, r) { return (T.dts[r[1] - 1] + T.dur[r[1] - 1] - T.dts[r[0]]) / T.ts; }
		function trak(T, r, id, base) {
			var tk = T.tkhd.slice(), md = T.mdhd.slice(), sd = T.stsd.slice(), d = secs(T, r);
			if (tk[8]) { put32(tk, 28, id); put32(tk, 36, 0); put32(tk, 40, Math.round(d * MS)); } else { put32(tk, 20, id); put32(tk, 28, Math.round(d * MS)); }
			if (md[8]) { put32(md, 32, 0); put32(md, 36, Math.round(d * T.ts)); } else put32(md, 24, Math.round(d * T.ts));
			if (T === mv.v && shape[0] !== mv.v.w) { sd[48] = shape[0] >> 8; sd[49] = shape[0] & 255; put32(tk, tk.length - 8, shape[0] * 65536); }
			var sizes = [], offs = [], keys = [], i;
			for (i = r[0]; i < r[1]; i++) { sizes.push([T.size[i]]); offs.push([T.off[i] - P.lo + base]); if (T.key[i]) keys.push([i - r[0] + 1]); }
			var st = [sd, table("stts", 0, runs(T, r, function (t, x) { return t.dur[x]; }))];
			if (T.hasCo) st.push(table("ctts", T.ctv || 0, runs(T, r, function (t, x) { return t.co[x]; })));
			if (T.hasSync) st.push(table("stss", 0, keys));
			st.push(table("stsc", 0, [[1, 1, 1]]), table("stsz", 0, sizes, num(0)), table("stco", 0, offs));
			return box("trak", [tk, box("mdia", [md, T.hdlr, box("minf", [T.mh || [], T.dinf || [], box("stbl", st)])])]);
		}
		function build(base) {
			var ts = [trak(mv.v, P.v, 1, base)], d = secs(mv.v, P.v); if (P.a) { ts.push(trak(mv.a, P.a, 2, base)); d = Math.max(d, secs(mv.a, P.a)); }
			var mvhd = box("mvhd", [num(0), num(0), num(0), num(MS), num(Math.round(d * MS)), num(65536), [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], num(65536), num(0), num(0), num(0), num(65536), num(0), num(0), num(0), num(0x40000000), new Uint8Array(24), num(3)]);
			return cat([box("ftyp", [[105, 115, 111, 109], num(512), [105, 115, 111, 109, 105, 115, 111, 50, 97, 118, 99, 49, 109, 112, 52, 49]]), box("moov", [mvhd].concat(ts)), num(P.hi - P.lo + 8), [109, 100, 97, 116]]);
		}
		return build(build(0).length);   // the tables have the same size whatever the offsets are
	};

	/* ---------- streaming the part in ---------- */
	/* o = {url, a, b, signal, fetch, onProgress({read, total, need, keep, bps}), onSlow(bool), slowMs, dead Ms} -> {blob, lead, len, read, w, h}
	 * errors have a code: cancel, slow, busy, gone, net, codec, range, big */
	F.cutPart = async function (o) {
		var ac = new AbortController(), why = "", slowT = 0, deadT = 0, fetcher = o.fetch || function (u, x) { return fetch(u, x); };
		function stop() { why = why || "cancel"; ac.abort(); }
		if (o.signal) { if (o.signal.aborted) throw err("cancel", "Stopped."); o.signal.addEventListener("abort", stop); }
		function alive() { clearTimeout(slowT); clearTimeout(deadT); if (o.onSlow) o.onSlow(false); slowT = setTimeout(function () { if (o.onSlow) o.onSlow(true); }, o.slowMs || 8000); deadT = setTimeout(function () { why = "slow"; ac.abort(); }, o.deadMs || 60000); }
		try {
			alive();
			var r = await fetcher(o.url, { signal: ac.signal, credentials: "omit" });
			if (!r.ok) throw r.status === 429 || r.status >= 500 ? err("busy", "The archive is too busy right now (" + r.status + "). Try again in a minute.") : err("gone", "The archive does not give out this copy (" + r.status + "). Try another copy or film.");
			var rd = r.body.getReader(), total = +(r.headers.get("content-length") || 0), pos = 0, t0 = Date.now(), head = [], hn = 0, mv = null, P = null, keep = [], next = 0, all = false, done = false;
			var take = function (chunk, at) { var x = Math.max(0, P.lo - at), y = Math.min(chunk.length, P.hi - at); if (y > x) keep.push(chunk.slice(x, y)); };
			while (!done) {
				var q = await rd.read(); if (q.done) break;
				alive(); var ch = q.value, at = pos; pos += ch.length;
				if (!mv) {
					head.push(ch); hn += ch.length;
					if (hn < next) { tell(); continue; }
					var b = cat(head); head = [b];
					var bs = F.boxes(b, 0, b.length), m = bs.filter(function (x) { return x.t === "moov"; })[0], md = bs.filter(function (x) { return x.t === "mdat"; })[0];
					if (!m) {
						// the index is at the end: the whole film has to come in first
						if (md && total > 250e6) throw err("big", "This copy can only be read as a whole, and it is too big for that (" + F.mb(total) + "). Try another copy.");
						if (!bs.length || (b.length >= 16 && bs[0].t !== "ftyp" && !md)) throw err("codec", "This file is not an MP4 the browser can read.");
						all = !!md; next = Math.max(hn + 65536, bs[bs.length - 1].e + 16); if (total) next = Math.min(next, total);
						tell(); continue;
					}
					if (m.e > b.length) { next = m.e; tell(); continue; }
					ready(b, m); at = 0; ch = b; head = [];
				}
				take(ch, at); tell();
				if (pos >= P.hi) done = true;
			}
			if (!mv && all && head.length) { var w = cat(head), wm = F.boxes(w, 0, w.length).filter(function (x) { return x.t === "moov"; })[0]; if (wm && wm.e <= w.length) { ready(w, wm); take(w, 0); done = true; } }
			if (!done) throw err("net", "The archive stopped sending before the part was complete. Try again.");
			why = "done"; try { ac.abort(); } catch (e) { /* the rest of the film is not needed */ }
			return { blob: new Blob([F.header(mv, P)].concat(keep), { type: "video/mp4" }), lead: P.lead, len: P.len, read: pos, w: mv.v.w, h: mv.v.h };
		} catch (e) {
			if (why === "cancel") throw err("cancel", "Stopped.");
			if (why === "slow") throw err("slow", "The archive stopped answering. It is often slow at busy times: try again in a few minutes, or pick the smaller copy.");
			if (e && e.code && typeof e.code === "string") { try { ac.abort(); } catch (x) { /* already over */ } throw e; }
			throw err("net", "The film could not be read from the archive. Check the connection and try again.");
		} finally { clearTimeout(slowT); clearTimeout(deadT); if (o.signal) o.signal.removeEventListener("abort", stop); }
		function ready(b, m) {
			mv = F.parseMoov(b, m); P = F.plan(mv, o.a, o.b);
			if (P.hi - P.lo > F.MAX_KEEP) throw err("big", F.checkCost({ keep: P.hi - P.lo, read: 0 }));
			if (P.hi > F.MAX_READ) throw err("big", F.checkCost({ keep: 0, read: P.hi }));
		}
		function tell() { if (o.onProgress) o.onProgress({ read: pos, total: total, need: P ? P.hi : 0, keep: P ? P.hi - P.lo : 0, bps: pos / Math.max(0.3, (Date.now() - t0) / 1000) }); }
	};

	/* ---------- made-up results for a local preview (?mock=1): the film is a short test clip on this site ---------- */
	F.MOCK_FILE = "/video/img/footage-sample.mp4";
	F.MOCK = [
		{ identifier: "sample-atom-town", title: "Sample: The Atom Comes to Town", creator: "Sample Pictures, Inc.", year: 1953, runtime: "0:20", color: "B&W", licenseurl: "http://creativecommons.org/licenses/publicdomain/", collection: ["prelinger"], description: "A made-up record for trying the search without the internet." },
		{ identifier: "gov.archives.sample.1", title: "Sample: Building the Dam", creator: "National Archives and Records Administration", year: 1937, color: "B&W", licenseurl: "http://creativecommons.org/publicdomain/zero/1.0/", collection: ["FedFlix"] },
		{ identifier: "sample-kitchen", title: "Sample: Kitchen of Tomorrow, with a rather long title that needs two lines", year: 1957, runtime: "0:20", color: "color", rights: "Public Domain", collection: ["nasa"] },
		{ identifier: "sample-credit", title: "Sample: Harbour, needs a credit", creator: "Ann Example", year: 1968, runtime: "0:20", color: "color", licenseurl: "https://creativecommons.org/licenses/by/4.0/", collection: ["prelinger"] },
		{ identifier: "sample-unclear", title: "Sample: Family Trip, no licence stated", year: 1949, runtime: "0:20", color: "b&w", collection: ["prelinger"] },
		{ identifier: "sample-held", title: "Sample: City Lights, owned by someone", year: 1962, runtime: "0:20", color: "color", rights: "Copyright by Example Films. Shown here by permission.", collection: ["prelinger"] }
	];
	F.mockSearch = function (o) {
		var ws = F.words(o.q).map(function (w) { return w.replace(/"/g, ""); }), docs = F.MOCK.filter(function (d) {
			var it = F.item(d), y = /^(\d*)-(\d*)$/.exec(o.years || "");
			return (o.all || it.rights.ok) && (!ws.length || ws.every(function (w) { return it.title.toLowerCase().indexOf(w) >= 0; })) && (!y || (it.year >= +(y[1] || 0) && it.year <= +(y[2] || 9999))) && (!o.color || (o.color === "bw" ? it.color === "B&W" : it.color === "Colour"));
		});
		return { response: { numFound: docs.length, docs: (o.page || 1) > 1 ? [] : docs } };
	};
	F.mockRecord = function (id) {
		var d = F.MOCK.filter(function (x) { return x.identifier === id; })[0];
		return { metadata: d, files: [{ name: "sample.mp4", format: "h.264", size: "200732", length: "20.0", width: "640", height: "480" }, { name: "sample_512kb.mp4", format: "512Kb MPEG4", size: "150000", length: "20.0", width: "320", height: "240" }] };
	};

	if (typeof module !== "undefined" && module.exports) module.exports = F;
	root.MESFoot = F;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Video Editor core: state, storage (IndexedDB), importing media (anything the converter reads), MP4 sample tables (mp4box.js),
 * thumbnails, waveforms, sound access by time range (WebCodecs AudioDecoder, cached in 10 s windows) and the compositor that draws a frame
 * (used by the preview and by the export). Shares window.VE with preview.js / timeline.js / export.js / app.js. */
(function () {
	"use strict";
	var V = window.MESVed, C = window.MESConv, E = window.MESConvEngine; if (!V || !document.getElementById("vd")) return;
	var VE = window.VE = { V: V };
	VE.LIB = { box: "https://cdn.jsdelivr.net/npm/mp4box@0.5.2/dist/mp4box.all.min.js", mp4: "https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.js" };
	VE.loadScript = E.loadScript;
	/* ---------- the project and the group being edited ----------
	   VE.root = the whole project (saved, undone, exported). VE.path = ids of the groups opened (Camtasia's group tabs), outermost first.
	   VE.P = what the timeline shows and edits: the root, or a view of the open group whose tracks / clips / marks are the group's own
	   (writing VE.P.clips writes the group's), with the size, frame rate and background of the root. */
	var root = V.newProject(), gpath = [], viewC = null;
	function groupAt(ids) { var cur = root, g = null, par = null; for (var j = 0; j < ids.length; j++) { var x = V.clip(cur, ids[j]); if (!V.isGroup(x)) return null; par = cur; g = x; cur = x.sub; } return g ? { g: g, par: par } : null; }
	function makeView(g) {
		var o = {};
		["v", "name", "w", "h", "fps", "bg", "credits"].forEach(function (k) { Object.defineProperty(o, k, { get: function () { return root[k]; }, set: function (v) { root[k] = v; }, enumerable: false }); });
		["tracks", "clips", "marks"].forEach(function (k) { Object.defineProperty(o, k, { get: function () { return g.sub[k]; }, set: function (v) { g.sub[k] = v; }, enumerable: true }); });
		Object.defineProperty(o, "_group", { value: g });
		return o;
	}
	function view() {
		if (!gpath.length) return root;
		if (viewC && viewC.root === root && viewC.par.clips.indexOf(viewC.g) >= 0) return viewC.v;
		var f = groupAt(gpath); if (!f) { gpath = []; viewC = null; return root; }
		viewC = { root: root, g: f.g, par: f.par, v: makeView(f.g) }; return viewC.v;
	}
	Object.defineProperty(VE, "root", { get: function () { return root; }, set: function (v) { root = v; viewC = null; if (gpath.length && !groupAt(gpath)) gpath = []; }, configurable: true });
	Object.defineProperty(VE, "P", { get: view, set: function (v) {
		var cur = view(); if (cur === root) { root = v; viewC = null; return; }
		cur.tracks = v.tracks; cur.clips = v.clips; cur.marks = v.marks || { in: null, out: null };
	}, configurable: true });
	VE.path = function () { return gpath.slice(); };
	VE.openGroup = function () { return gpath.length ? view()._group : null; };
	// the groups on the way in: [{ g, name }] outermost first (for the tabs over the timeline)
	VE.groupTrail = function () { var out = [], cur = root; for (var j = 0; j < gpath.length; j++) { var g = V.clip(cur, gpath[j]); if (!g) break; out.push(g); cur = g.sub; } return out; };
	// timeline time inside the open group <-> one level up
	function upTime(g, t) { return V.clamp(g.start + t - g.in, g.start, V.end(g)); }
	VE.enterGroup = function (id) {
		var g = V.clip(view(), id); if (!V.isGroup(g)) return false;
		if (VE.preview && VE.preview.pause) VE.preview.pause();
		VE.t = V.clamp(V.srcAt(g, VE.t), 0, Math.max(0, V.groupLen(g)));
		gpath.push(id); viewC = null; VE.sel = []; VE.animSel = null;
		VE.emit("scope"); VE.emit("change", "scope"); return true;
	};
	// level = how many groups stay open (0 = back to the main timeline)
	VE.leaveGroup = function (level) {
		level = level == null ? gpath.length - 1 : Math.max(0, level); if (level >= gpath.length) return;
		if (VE.preview && VE.preview.pause) VE.preview.pause();
		var trail = VE.groupTrail(), t = VE.t;
		for (var j = trail.length - 1; j >= level; j--) t = upTime(trail[j], t);
		var last = gpath[level]; gpath = gpath.slice(0, level); viewC = null;
		VE.t = t; VE.sel = last ? [last] : []; VE.animSel = null;
		VE.emit("scope"); VE.emit("change", "scope");
	};
	VE.flat = function (p) { return V.flat(p || VE.P); };
	// after an edit inside a group: a group that showed its contents to the end grows / shrinks with them (it never runs over the next
	// clip on its layer); groups one level up likewise
	function fitGroups() {
		var trail = VE.groupTrail(), pars = [root]; for (var j = 0; j < trail.length; j++) pars.push(trail[j].sub);
		for (var i = trail.length - 1; i >= 0; i--) {
			var g = trail[i], len = V.groupLen(g), par = pars[i];
			if (g.cl != null && Math.abs(g.out - g.cl) < 1e-3 && Math.abs(len - g.cl) > 1e-6 && len > g.in + 1e-3) {
				var nx = V.onTrack(par, g.track).filter(function (c) { return c !== g && c.start >= g.start + 1e-4; })[0];
				g.out = nx ? Math.min(len, g.in + (nx.start - g.start)) : len;
			}
			g.cl = len;
		}
	}
	VE.P = V.newProject(); VE.bin = []; VE.sel = []; VE.t = 0; VE.pps = 60; VE.PPS_MIN = 0.01; VE.hist = new V.History(200);
	VE.esc = function (s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
	VE.media = function (id) { for (var j = 0; j < VE.bin.length; j++) if (VE.bin[j].id === id) return VE.bin[j]; return null; };
	VE.signal = function () { var w = []; return { wait: function (ms) { return new Promise(function (r) { var t = setTimeout(done, ms || 250); function done() { clearTimeout(t); r(); } w.push(done); }); }, wake: function () { var a = w; w = []; for (var j = 0; j < a.length; j++) a[j](); } }; };
	var listeners = {};
	VE.on = function (ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); };
	VE.emit = function (ev, a) { (listeners[ev] || []).forEach(function (fn) { try { fn(a); } catch (e) { if (window.console) console.error(e); } }); };

	/* sections changed by hand (root.sc, see V.cleanSecMap) are put on the media (m.sc / m.s1, what everything reads); the ones the file came
	   with stay in m.sc0 / m.s10 and come back when the change is undone. First listener on purpose: the others already see the result */
	VE.syncSections = function () {
		VE.bin.forEach(function (m) {
			var o = root.sc && root.sc[m.id];
			if (o) { if (!m.scOv) { m.sc0 = m.sc || null; m.s10 = m.s1 || ""; m.scOv = true; } m.sc = o.sc && o.sc.length ? o.sc : null; m.s1 = o.s1 || ""; }
			else if (m.scOv) { m.sc = m.sc0; m.s1 = m.s10; m.scOv = false; }
		});
	};
	["change", "bin", "recmarks"].forEach(function (k) { VE.on(k, VE.syncSections); });

	/* ---------- edits + undo ---------- */
	// every change to the project goes through commit(): it records an undo step, saves (debounced) and redraws
	VE.commit = function (label) {
		V.applyMagnets(VE.P); if (gpath.length) { fitGroups(); V.applyMagnets(root); }
		VE.hist.push(JSON.stringify(root), label); VE.dirty = true; VE.lastLabel = label || "";
		VE.save(); VE.emit("change", label);
	};
	VE.undo = function () { if (VE.flushPending) VE.flushPending(); var lab = VE.hist.undoLabel(), s = VE.hist.undo(); if (s && lab) VE.emit("notice", "Undid: " + lab); if (s) { var n0 = gpath.length; VE.root = JSON.parse(s); if (gpath.length !== n0) VE.emit("scope"); VE.sel = VE.sel.filter(function (id) { return V.clip(VE.P, id); }); VE.save(); VE.emit("change", "undo"); } };
	VE.redo = function () { var lab = VE.hist.redoLabel(), s = VE.hist.redo(); if (s && lab) VE.emit("notice", "Redid: " + lab); if (s) { var n0 = gpath.length; VE.root = JSON.parse(s); if (gpath.length !== n0) VE.emit("scope"); VE.sel = VE.sel.filter(function (id) { return V.clip(VE.P, id); }); VE.save(); VE.emit("change", "redo"); } };
	VE.selected = function () { return VE.sel.map(function (id) { return V.clip(VE.P, id); }).filter(Boolean); };

	/* ---------- IndexedDB ---------- */
	var dbp = null;
	function db() {
		if (!dbp) dbp = new Promise(function (res, rej) {
			if (!window.indexedDB) return rej(new Error("no IndexedDB"));
			var r = indexedDB.open("mes-video-editor", 1);
			r.onupgradeneeded = function () { var d = r.result; if (!d.objectStoreNames.contains("kv")) d.createObjectStore("kv"); if (!d.objectStoreNames.contains("blobs")) d.createObjectStore("blobs"); };
			r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
		});
		return dbp;
	}
	function tx(store, mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction(store, mode), s = t.objectStore(store), out = fn(s); t.oncomplete = function () { res(out && out.result !== undefined ? out.result : out); }; t.onerror = t.onabort = function () { rej(t.error); }; }); }); }
	VE.idbGet = function (store, k) { return db().then(function (d) { return new Promise(function (res, rej) { var r = d.transaction(store).objectStore(store).get(k); r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }); };
	VE.idbPut = function (store, k, v) { return tx(store, "readwrite", function (s) { s.put(v, k); }); };
	VE.idbDel = function (store, k) { return tx(store, "readwrite", function (s) { s.delete(k); }); };
	/* The apps (desktop-shell/apps/video, video-app) can keep a reference to a file on the disk instead of a second copy of it:
	   window.MESVideoHost = { refOf(file) -> something small to store, or null (then the file itself is stored); fileOf(ref, media) -> Promise<File> } */
	function host() { return window.MESVideoHost || null; }
	VE.mediaKeep = function (m) { return Promise.resolve(host() && host().refOf ? host().refOf(m.file) : null).catch(function () { return null; }).then(function (ref) { m.ref = ref || null; return VE.idbPut("blobs", "m:" + m.id, ref || m.file); }); };
	// the stored file of a media item, or null; ref0 = where a project file says it is, tried when nothing is stored
	VE.mediaStored = async function (id, ref0) {
		var v = await VE.idbGet("blobs", "m:" + id).catch(function () { return null; });
		if (v instanceof Blob) return { file: v, ref: null };
		if (!host() || !host().fileOf) return null;
		for (var i = 0, l = [v, ref0]; i < 2; i++) if (l[i]) { try { var f = await host().fileOf(l[i]); if (f) { if (!v || i) VE.idbPut("blobs", "m:" + id, l[i]).catch(function () { }); return { file: f, ref: l[i] }; } } catch (e) { /* not there any more */ } }
		return null;
	};
	function binMeta() {
		return VE.bin.filter(function (m) { return m.state === "ready" || m.state === "working" || m.state === "missing"; }).map(function (m) {   // missing ones too: their names are what relinks them after a reload
			return { id: m.id, name: m.name, origName: m.origName || "", size: m.size, kind: m.kind, dur: m.dur, w: m.w, h: m.h, fps: m.fps, rot: m.rot || 0, hasAudio: !!m.hasAudio, converted: !!m.converted, note: m.note || "", peaks: m.peaks || null, wave: m.wave || null, thumbTimes: m.thumbTimes || null, thumbW: m.thumbW || 0, thumbH: m.thumbH || 0, origName: m.origName || "", only: !!m.only, use: m.use || null, cur: m.cur || null, pz: m.pz || null, sc: (m.scOv ? m.sc0 : m.sc) || null, s1: (m.scOv ? m.s10 : m.s1) || "" };
		});
	}
	var saveTimer = null;
	VE.save = function () {
		clearTimeout(saveTimer);
		saveTimer = setTimeout(function () {
			VE.idbPut("kv", "project", JSON.stringify(root)).then(function () { return VE.idbPut("kv", "bin", binMeta()); }).then(function () { VE.savedAt = Date.now(); VE.emit("saved"); }).catch(function (e) { VE.emit("saveError", e); });
		}, 900);
	};

	/* ---------- importing ---------- */
	var uidN = 0;
	VE.addFiles = function (files) {
		var out = [];
		files.forEach(function (f) {
			var kind = /^image\//.test(f.type) || /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i.test(f.name) ? "image" : C.isAudio(f.name, f.type) && !/\.(mp4|m4v|webm|mov)$/i.test(f.name) ? "audio" : C.isVideo(f.name, f.type) ? "video" : null;
			if (!kind) { VE.emit("notice", f.name + " was skipped: not a video, sound or picture."); return; }
			var m = { id: V.uid("m"), name: f.name, size: f.size, kind: kind, state: "working", pct: 0, status: "Reading...", file: f };
			VE.bin.push(m); out.push(m);
		});
		VE.emit("bin");
		var chain = Promise.resolve();
		out.forEach(function (m) { chain = chain.then(function () { return VE.prepare(m, true); }); });
		return chain.then(function () { return out; });
	};
	function status(m, s, pct) { m.status = s; if (pct != null) m.pct = pct; VE.emit("binItem", m); }
	// make a media item usable: decode / analyse / convert. fresh = it came from the user just now (store its file)
	VE.prepare = async function (m, fresh) {
		var file0 = m.file, size0 = m.file && m.file.size;   // before a conversion: the recorder kept the cursor data under the size of the file it made
		try {
			if (m.kind === "image") {
				var bmp = await createImageBitmap(m.file); m.bitmap = bmp; m.w = bmp.width; m.h = bmp.height; m.dur = Infinity;
			} else if (m.kind === "audio") {
				status(m, "Decoding the sound...");
				var buf = await m.file.arrayBuffer(), ctx = new OfflineAudioContext(2, 1, 48000), ab = await ctx.decodeAudioData(buf);
				m.pcm = { start: 0, rate: ab.sampleRate, ch: [] }; for (var c = 0; c < Math.min(2, ab.numberOfChannels); c++) m.pcm.ch.push(ab.getChannelData(c));
				m.dur = ab.duration; m.hasAudio = true; m.peaks = V.peaks(m.pcm.ch, m.pcm.rate, 50); m.wave = V.wave(m.pcm.ch, m.pcm.rate, V.WAVE_RATE);
			} else {
				await VE.loadScript(VE.LIB.box);
				var info = /\.(mp4|m4v|mov|3gp)$/i.test(m.file.name) || /mp4|quicktime/.test(m.file.type) || m.converted ? await VE.analyzeMp4(m.file).catch(function () { return null; }) : null;
				if (!info || !info.ok) {
					var why = info && info.why ? info.why : "";
					var trec = C.isTrec(m.file.name);
					if (trec) why = "Camtasia recording, this can take a few minutes";
					status(m, "Converting to MP4" + (why ? " (" + why + ")" : "") + "...", 0);
					var res = await E.convert(m.file, { onProgress: function (x) { status(m, "Converting to MP4... " + Math.round(x * 100) + "%", x); }, onStatus: function (s, x) { status(m, s, x); } });
					m.origName = m.file.name; m.file = new File([res.blob], C.outName(m.file.name), { type: "video/mp4" }); m.converted = true; m.note = res.note || "";
					if (trec) VE.emit("notice", m.origName + ": " + C.TREC_NOTE);
					info = await VE.analyzeMp4(m.file);
					if (!info.ok) throw new Error(info.why || "The converted file could not be read.");
				}
				Object.assign(m, { dur: info.dur, w: info.w, h: info.h, fps: info.fps, rot: info.rot, hasAudio: !!info.at, vt: info.vt, at: info.at });
			}
			if (fresh) { m.size = m.file.size; VE.mediaKeep(m).catch(function (e) { VE.emit("notice", "This browser could not keep " + m.name + " for next time (" + (e && e.message || e) + "). It works until you close the tab."); }); }
			m.url = m.url || URL.createObjectURL(m.file);
			m.state = "ready"; m.status = ""; delete m.err;
			VE.emit("binItem", m); VE.emit("mediaReady", m); VE.save();
			if ((m.kind === "video" || m.kind === "audio") && !m.pz && !m.sc && size0) VE.marksIn(file0).then(function (d) { return d || VE.marksFor(size0); }).then(function (d) {
				if (!d) { var tw = VE.bin.filter(function (x) { return x !== m && x.size === size0 && x.kind === m.kind && x.name === m.name && (x.sc || x.pz); })[0]; if (tw) d = { pz: tw.pz, sc: tw.sc, s1: tw.s1 || "" }; }   // the same file added again: what the project knows about it
				if (!d || m.pz || m.sc) return; var same = d.z ? VE.bin.filter(function (x) { return x !== m && !x.sc && x.size === d.z; }) : [];   // the same recording, brought in before its file carried the sections
				same.forEach(function (x) { x.pz = x.pz || d.pz; x.sc = d.sc; x.s1 = d.s1; x.scOv = false; }); m.pz = d.pz; m.sc = d.sc; m.s1 = d.s1; m.scOv = false; VE.syncSections(); VE.emit("binItem", m); VE.emit("recmarks", m); VE.save(); try { VE.tl.render(); } catch (e) { /* not ready */ }
				VE.emit("notice", (m.origName || m.name) + ": " + (m.sc ? (m.sc.length + 1) + " sections. The violet flags on its clips are where they start: ↑ / ↓ jump to them, right-click a clip > Split at the sections." + (m.pz ? " Its pauses are hidden (❚❚ Pauses above the timeline shows them)." : "")
					: "no sections marked, only " + m.pz.length + (m.pz.length === 1 ? " pause" : " pauses") + ". ❚❚ Pauses above the timeline shows them, and right-click a clip > Split at the pauses still works."));
			});
			if (m.kind === "video" && !m.cur && size0) VE.marksIn(file0).then(function (d) { return VE.cursorFor(d && d.z || size0); }).then(function (d) { if (!d || m.cur) return; m.cur = d; VE.emit("binItem", m); VE.emit("cursor", m); VE.save(); try { VE.preview.draw(); } catch (e) { /* not ready */ } });
			if (m.kind === "video" && !m.thumbTimes) VE.makeThumbs(m).catch(function () { /* thumbnails are optional */ });
			else if (m.kind === "video" && m.thumbTimes) VE.loadThumbs(m);
			if (m.kind === "video" && m.hasAudio && (!m.peaks || !m.wave || m.wave.r !== V.WAVE_RATE)) VE.makePeaks(m).catch(function () { /* optional */ });
		} catch (e) {
			m.state = "error"; m.status = (e && e.message) || "This file could not be used."; if (window.console) console.error("[video editor]", e);
			VE.emit("binItem", m);
		}
	};
	// cursor data a MES recorder kept for a file of this many bytes (IndexedDB "mes-cursor", written by MES Notes' recorder) -> cleaned data or null
	// what a MES recorder (/notes, /record) kept for a file of this many bytes (IndexedDB "mes-recinfo"): section marks and pauses, in seconds, or null
	function marksOf(v) { var pz = V.cleanPauses((v.pz || []).map(function (x) { return x / 1000; })), sc = V.cleanSections((v.sc || []).map(function (x) { return { t: x.t / 1000, n: x.n }; })); return pz || sc ? { pz: pz, sc: sc, s1: String(v.s1 || ""), z: v.z || 0 } : null; }
	// the same, out of the file itself (recs.js markBox): this works on any computer and in every program
	VE.marksIn = function (f) { return window.MESNotesRecs && f ? window.MESNotesRecs.readMarks(f).then(function (d) { return d && marksOf(d); }) : Promise.resolve(null); };
	VE.marksFor = function (size) {
		return new Promise(function (res) {
			if (!window.indexedDB) return res(null);
			var r = indexedDB.open("mes-recinfo", 1); r.onupgradeneeded = function () { r.result.createObjectStore("r"); };
			r.onerror = function () { res(null); };
			r.onsuccess = function () { var db = r.result; try { var g = db.transaction("r").objectStore("r").get(String(size)); g.onsuccess = function () { db.close(); res(marksOf(g.result || {})); }; g.onerror = function () { db.close(); res(null); }; } catch (e) { db.close(); res(null); } };
		});
	};
	VE.cursorFor = function (size) {
		return new Promise(function (res) {
			if (!window.indexedDB) return res(null);
			var r = indexedDB.open("mes-cursor", 1); r.onupgradeneeded = function () { r.result.createObjectStore("c"); };
			r.onerror = function () { res(null); };
			r.onsuccess = function () { var db = r.result; try { var g = db.transaction("c").objectStore("c").get(String(size)); g.onsuccess = function () { db.close(); res(V.cursorClean(g.result)); }; g.onerror = function () { db.close(); res(null); }; } catch (e) { db.close(); res(null); } };
		});
	};
	/* mp4box adds up the lengths of the pictures and reads only the first piece's own start time. Chrome gives the last picture of each piece a
	   length of 1/30 s, however long it stayed on the screen, so on a still screen the picture ran ahead of the sound, more with every piece. Put
	   every piece where the file says it starts (tfdt). */
	VE.pieceTimes = function (mp4, trak) {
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
	// mp4box: sample tables of the first video and audio tracks -> { ok, dur, w, h, fps, rot, vt, at } (vt / at hold codec, description, and per-sample arrays in decode order)
	VE.analyzeMp4 = function (file) {
		return new Promise(function (resolve, reject) {
			var mp4 = MP4Box.createFile(), off = 0, CH = 4194304, done = false;
			mp4.onError = function (e) { if (!done) { done = true; resolve({ ok: false, why: "not an MP4" }); } };
			var frag = null, readAll = false;
			mp4.onReady = function (i) {
				if (done || frag) return;
				// fragmented MP4 (MediaRecorder, the screen recorder, OBS fragmented output): the header has no length and the
				// samples live in moof boxes after it, so read the whole file before building the tables
				if (i.isFragmented || !((i.videoTracks[0] || {}).nb_samples > 0)) { frag = i; mp4.discardMdatData = true; if (readAll) build(i); return; }
				build(i);
			};
			async function build(i) {
				if (done) return; done = true;
				try {
					var vt = i.videoTracks[0], at = i.audioTracks[0]; if (!vt) return resolve({ ok: false, why: "no picture" });
					// a sound track of a kind mp4box does not know (PCM in a .mov): convert, or the video would come in silent without a word
					if (!at && (mp4.moov.traks || []).some(function (t) { return t.mdia && t.mdia.hdlr && t.mdia.hdlr.handler === "soun"; })) return resolve({ ok: false, why: "the sound format cannot be decoded here" });
					var vtr = mp4.getTrackById(vt.id), desc = descOf(vtr), sup = null;
					try { sup = await VideoDecoder.isConfigSupported({ codec: vt.codec, codedWidth: vt.video.width, codedHeight: vt.video.height, description: desc }); } catch (e) { /* ignore */ }
					if (!sup || !sup.supported) return resolve({ ok: false, why: "the picture format cannot be decoded here" });
					var dur = (i.duration || vt.movie_duration) / (i.timescale || vt.movie_timescale || 1);
					if (frag) VE.pieceTimes(mp4, vtr);
					var V1 = tableOf(vtr.samples || []);
					var send = 0, aend = 0; for (var q = 0; q < V1.n; q++) send = Math.max(send, V1.cts[q] + V1.dur[q]);
					V1.codec = vt.codec; V1.desc = desc; V1.cw = vt.video.width; V1.ch = vt.video.height;
					var ds = Array.prototype.slice.call(V1.dur, 0, Math.min(V1.n, 600)).filter(function (x) { return x > 0; }).sort(function (a, b) { return a - b; }), md = ds.length ? ds[ds.length >> 1] : 1 / 30;
					if (md > 0.15) md = 1 / 30;   // a still screen, a picture now and then: not a film of 1 picture a second
					var fps = Math.round(1000 / md) / 1000; if (Math.abs(fps - Math.round(fps)) < 0.02) fps = Math.round(fps);
					var A = null;
					if (at && window.AudioDecoder) {
						var atr = mp4.getTrackById(at.id); if (frag) VE.pieceTimes(mp4, atr); var ad = audioDescOf(atr), as = null;
						if (!ad && /^mp4a/.test(at.codec)) { // .mov: the AAC settings hide in a QuickTime "wave" box mp4box skips
							var ent = atr.mdia.minf.stbl.stsd.entries[0], qa = null;
							try { if (ent && ent.start >= 0 && ent.size > 0 && ent.size < 65536) qa = V.esdsAac(new Uint8Array(await file.slice(ent.start, ent.start + ent.size).arrayBuffer())); } catch (e) { /* ignore */ }
							qa = qa || V.aacConfig(at.audio.sample_rate, at.audio.channel_count);
							if (qa) { ad = qa.desc; at.codec = qa.codec; }
						}
						try { as = await AudioDecoder.isConfigSupported({ codec: at.codec, sampleRate: at.audio.sample_rate, numberOfChannels: at.audio.channel_count, description: ad }); } catch (e) { /* ignore */ }
						if (as && as.supported) { A = tableOf(atr.samples || []); A.codec = at.codec; A.desc = ad; A.rate = at.audio.sample_rate; A.chs = at.audio.channel_count; }
					}
					if (at && !A) return resolve({ ok: false, why: "the sound format cannot be decoded here" });
					// the samples are the truth when the header has no (or a wrong) length. The sound counts too: a recording of a still screen has a
					// picture only about once a second, and its last words come after the last one (they were cut off before 2026-12-28)
					if (A) for (var q2 = Math.max(0, A.n - 3); q2 < A.n; q2++) aend = Math.max(aend, A.cts[q2] + A.dur[q2]);
					if (frag || !(dur > 0) || send > dur + 0.5) dur = Math.max(send, aend) || dur;
					var rot = rotOf(vt.matrix), w = vt.video.width, h = vt.video.height;
					if (rot === 90 || rot === 270) { var tmp = w; w = h; h = tmp; }
					resolve({ ok: true, dur: dur, w: Math.round(w), h: Math.round(h), fps: Math.min(120, Math.max(1, fps)), rot: rot, vt: V1, at: A });
				} catch (e) { resolve({ ok: false, why: e.message }); }
			}
			(async function () {
				try {
					while (!done && off < file.size) {
						var end = Math.min(file.size, off + CH), buf = await file.slice(off, end).arrayBuffer(); buf.fileStart = off;
						var next = mp4.appendBuffer(buf, end >= file.size); off = typeof next === "number" && next > off ? next : end;
					}
					readAll = true;
					if (frag && !done) { mp4.flush(); return build(frag); }
					if (!done) { mp4.flush(); setTimeout(function () { if (!done) { done = true; resolve({ ok: false, why: "not an MP4" }); } }, 600); }
				} catch (e) { if (!done) { done = true; reject(e); } }
			})();
		});
	};
	function rotOf(m) { if (!m) return 0; var a = m[0] / 65536, b = m[1] / 65536; var deg = Math.round(Math.atan2(b, a) * 180 / Math.PI); return ((deg % 360) + 360) % 360; }
	function tableOf(ss) {
		var n = ss.length, t = { n: n, cts: new Float64Array(n), dts: new Float64Array(n), dur: new Float64Array(n), off: new Float64Array(n), size: new Uint32Array(n), key: new Uint8Array(n) };
		for (var j = 0; j < n; j++) { var s = ss[j], ts = s.timescale; t.cts[j] = s.cts / ts; t.dts[j] = s.dts / ts; t.dur[j] = s.duration / ts; t.off[j] = s.offset; t.size[j] = s.size; t.key[j] = s.is_sync ? 1 : 0; }
		return t;
	}
	function descOf(trak) {
		var es = trak.mdia.minf.stbl.stsd.entries;
		for (var j = 0; j < es.length; j++) { var b = es[j].avcC || es[j].hvcC || es[j].vpcC || es[j].av1C; if (b) { var ds = new DataStream(undefined, 0, DataStream.BIG_ENDIAN); b.write(ds); return new Uint8Array(ds.buffer, 8); } }
		return undefined;
	}
	function audioDescOf(trak) { var e = trak.mdia.minf.stbl.stsd.entries[0]; try { return new Uint8Array(e.esds.esd.descs[0].descs[0].data); } catch (x) { return undefined; } }
	// index of the last key frame (decode order) whose presentation time is <= t
	VE.keyBefore = function (vt, t) { var best = 0; for (var j = 0; j < vt.n; j++) { if (vt.key[j] && vt.cts[j] <= t + 1e-4) best = j; else if (vt.key[j] && vt.cts[j] > t + 1e-4) break; } return best; };
	// read sample bytes [i, j) with as few file reads as possible
	VE.readSamples = async function (file, tb, i, j) {
		var lo = Infinity, hi = 0, k; for (k = i; k < j; k++) { lo = Math.min(lo, tb.off[k]); hi = Math.max(hi, tb.off[k] + tb.size[k]); }
		var out = [];
		if (hi - lo < 64 * 1048576) { var big = new Uint8Array(await file.slice(lo, hi).arrayBuffer()); for (k = i; k < j; k++) out.push(big.subarray(tb.off[k] - lo, tb.off[k] - lo + tb.size[k])); }
		else for (k = i; k < j; k++) out.push(new Uint8Array(await file.slice(tb.off[k], tb.off[k] + tb.size[k]).arrayBuffer()));
		return out;
	};

	/* ---------- thumbnails ---------- */
	VE.THUMB_H = 72;
	VE.makeThumbs = async function (m) {
		var vt = m.vt, count = Math.max(2, Math.min(80, Math.ceil(m.dur / 2))), want = [], seen = {}, j;
		for (j = 0; j < count; j++) { var k = VE.keyBefore(vt, (j + 0.5) * m.dur / count); if (!seen[k]) { seen[k] = 1; want.push(k); } }
		var th = VE.THUMB_H, tw = Math.max(16, Math.round(th * m.w / m.h)), sprite = document.createElement("canvas"); sprite.width = tw * want.length; sprite.height = th;
		var sx = sprite.getContext("2d"), times = [], got = 0, err = null;
		var dec = new VideoDecoder({ output: function (fr) { try { drawFrame(sx, fr, m.rot || 0, got * tw, 0, tw, th); times.push(fr.timestamp / 1e6); got++; } finally { fr.close(); } }, error: function (e) { err = e; } });
		dec.configure({ codec: vt.codec, codedWidth: vt.cw, codedHeight: vt.ch, description: vt.desc, optimizeForLatency: true });
		for (j = 0; j < want.length && !err; j++) {
			var data = (await VE.readSamples(m.file, vt, want[j], want[j] + 1))[0];
			dec.decode(new EncodedVideoChunk({ type: "key", timestamp: Math.round(vt.cts[want[j]] * 1e6), data: data }));
			if (dec.decodeQueueSize > 4) await dec.flush();
		}
		await dec.flush(); dec.close();
		if (!got) return;
		var c2 = document.createElement("canvas"); c2.width = tw * got; c2.height = th; c2.getContext("2d").drawImage(sprite, 0, 0);
		var blob = await new Promise(function (r) { c2.toBlob(r, "image/jpeg", 0.72); });
		m.thumbTimes = times; m.thumbW = tw; m.thumbH = th; m.thumbImg = await createImageBitmap(blob);
		VE.idbPut("blobs", "t:" + m.id, blob).catch(function () { /* fine */ }); VE.save();
		VE.emit("thumbs", m);
	};
	VE.loadThumbs = function (m) { VE.idbGet("blobs", "t:" + m.id).then(function (b) { if (b) return createImageBitmap(b).then(function (bmp) { m.thumbImg = bmp; VE.emit("thumbs", m); }); }).catch(function () { }); };
	// draw a decoded frame (unrotated) into a box, turned by rot degrees
	function drawFrame(ctx, fr, rot, x, y, w, h) {
		if (!rot) { ctx.drawImage(fr, x, y, w, h); return; }
		ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(rot * Math.PI / 180);
		var sw = rot % 180 ? h : w, sh = rot % 180 ? w : h; ctx.drawImage(fr, -sw / 2, -sh / 2, sw, sh); ctx.restore();
	}
	VE.drawFrame = drawFrame;

	/* ---------- sound by time range ---------- */
	var WIN = 10;
	// -> { start, rate, ch } covering at least [s0, s1] of the media's sound (source seconds); null when it has none
	VE.pcm = async function (m, s0, s1) {
		if (m.pcm) return m.pcm;
		if (!m.at) return null;
		var w0 = Math.floor(Math.max(0, s0) / WIN), w1 = Math.floor(Math.max(0, s1) / WIN);
		if (w0 === w1) return win(m, w0);
		var parts = []; for (var w = w0; w <= w1; w++) parts.push(await win(m, w));
		var rate = parts[0].rate, step = Math.round(WIN * rate), out = { start: w0 * WIN, rate: rate, ch: [] };
		for (var c = 0; c < parts[0].ch.length; c++) { var a = new Float32Array(step * parts.length); parts.forEach(function (p, k) { a.set(p.ch[c].subarray(0, step), k * step); }); out.ch.push(a); }
		return out;
	};
	// one 10 s window of decoded sound, cached (a few per media)
	function win(m, w) {
		m.wins = m.wins || {}; m.winOrder = m.winOrder || [];
		if (m.wins[w]) { m.winOrder = m.winOrder.filter(function (x) { return x !== w; }).concat([w]); return m.wins[w]; }
		var p = decodeWin(m, w); m.wins[w] = p; m.winOrder.push(w); m.winData = m.winData || {};
		while (m.winOrder.length > 8) { var old = m.winOrder.shift(); delete m.wins[old]; delete m.winData[old]; }
		p.then(function (d) { if (m.wins[w] === p) m.winData[w] = d; }, function () { delete m.wins[w]; });
		return p;
	}
	// decoded sound around source time s right now (no waiting), or null and it starts decoding (then fires "pcmReady" with the media)
	VE.pcmNow = function (m, s) {
		if (m.pcm) return m.pcm;
		if (!m.at || s < 0 || s > m.dur + 0.05) return null;
		var w = Math.floor(s / WIN); if (m.winData && m.winData[w]) return m.winData[w];
		if (!m.wins || !m.wins[w]) win(m, w).then(function () { VE.emit("pcmReady", m); }, function (e) { if (!m.pcmErr && window.console) console.warn("[video editor] sound of " + m.name + " could not be decoded for the zoomed waveform", e); m.pcmErr = 1; });
		return null;
	};
	async function decodeWin(m, w) {
		var at = m.at, t0 = w * WIN, t1 = t0 + WIN, i = 0, j = at.n;
		while (i < at.n && at.cts[i] + at.dur[i] < t0 - 0.05) i++;
		j = i; while (j < at.n && at.cts[j] < t1 + 0.05) j++;
		var rate = at.rate, nch = Math.min(2, at.chs || 2), len = Math.round(WIN * rate), out = { start: t0, rate: rate, ch: [] };
		for (var c = 0; c < nch; c++) out.ch.push(new Float32Array(len));
		if (j <= i) return out;
		var data = await VE.readSamples(m.file, at, i, j), err = null, tmp = null;
		var dec = new AudioDecoder({ output: function (ad) {
			try {
				var n = ad.numberOfFrames, pos = Math.round((ad.timestamp / 1e6 - t0) * rate);
				if (!tmp || tmp.length < n) tmp = new Float32Array(n);
				for (var c = 0; c < nch; c++) {
					ad.copyTo(tmp, { planeIndex: Math.min(c, ad.numberOfChannels - 1), format: "f32-planar" });
					var a = Math.max(0, -pos), b = Math.min(n, len - pos); if (b > a) out.ch[c].set(tmp.subarray(a, b), pos + a);
				}
			} catch (e) { err = e; } finally { ad.close(); }
		}, error: function (e) { err = e; } });
		dec.configure({ codec: at.codec, sampleRate: at.rate, numberOfChannels: at.chs, description: at.desc });
		for (var k = 0; k < data.length; k++) dec.decode(new EncodedAudioChunk({ type: "key", timestamp: Math.round(at.cts[i + k] * 1e6), duration: Math.round(at.dur[i + k] * 1e6), data: data[k] }));
		await dec.flush(); dec.close();
		if (err) throw err;
		return out;
	}
	// a whole source range at 48 kHz (for noise removal / loudness): -> [Float32Array per channel]
	VE.pcmRange = async function (m, s0, s1, onProgress) {
		var rate = 48000, n = Math.max(1, Math.round((s1 - s0) * rate)), nch = m.pcm ? m.pcm.ch.length : Math.min(2, (m.at && m.at.chs) || 2), out = [];
		for (var c = 0; c < nch; c++) out.push(new Float32Array(n));
		for (var s = s0; s < s1; s += WIN) {
			var e = Math.min(s1, s + WIN), buf = await VE.pcm(m, s, e), i0 = Math.round((s - s0) * rate), cnt = Math.min(n - i0, Math.round((e - s) * rate));
			if (buf && cnt > 0) V.mixInto(out, i0, cnt, buf, s, 1 / rate, null);
			if (onProgress) onProgress((e - s0) / (s1 - s0));
		}
		return out;
	};
	VE.makePeaks = async function (m) {
		var parts = [], wp = [], total = 0, wt = 0;
		for (var w = 0; w * WIN < m.dur; w++) { var p = await win(m, w); var pk = V.peaks(p.ch, p.rate, 50); parts.push(pk); wp.push(V.wave(p.ch, p.rate, V.WAVE_RATE)); total += pk.length; wt += wp[wp.length - 1].pk.length; }
		var out = new Uint8Array(total), wpk = new Uint8Array(wt), wrm = new Uint8Array(wt), o = 0, o2 = 0;
		parts.forEach(function (p, k) { out.set(p, o); o += p.length; wpk.set(wp[k].pk, o2); wrm.set(wp[k].rms, o2); o2 += wp[k].pk.length; });
		m.peaks = out; m.wave = { pk: wpk, rms: wrm, r: V.WAVE_RATE }; VE.save(); VE.emit("thumbs", m);
	};

	/* ---------- noise-removed sound ---------- */
	VE.cleanCache = {};
	// Stored in pieces: "c:<key>" = {a, rate, n, nch, same, parts, part} and "c:<key>:<i>" = {ch: [Int16 buffer per stored channel]}.
	// One IndexedDB value may be at most ~133 MB in Chrome / Brave, so a 59-minute sound (1.4 GB as floats) can never be one record.
	// same = the channels are identical (most voice recordings): one channel is kept and both play it. Old projects: {a, rate, ch: [Float32]}.
	VE.CLEAN_PART = 300;   // seconds per stored piece (5 min x 48 kHz x 2 bytes = 29 MB per channel)
	var cleanLoads = {};
	VE.cleanPcm = function (key) {
		if (VE.cleanCache[key]) return Promise.resolve(VE.cleanCache[key]);
		if (cleanLoads[key]) return cleanLoads[key];
		var job = cleanLoads[key] = (async function () {
			var v = await VE.idbGet("blobs", "c:" + key).catch(function () { return null; }); if (!v) return null;
			var r;
			if (v.ch) r = { start: v.a, rate: v.rate, ch: v.ch.map(function (b) { return new Float32Array(b); }) };
			else {
				var k0 = v.same ? 1 : v.nch, arr = [], k, i;
				for (k = 0; k < k0; k++) arr.push(new Float32Array(v.n));
				for (i = 0; i < v.parts; i++) {
					var p = await VE.idbGet("blobs", "c:" + key + ":" + i); if (!p) return null;   // a piece is missing: play the original sound
					for (k = 0; k < k0; k++) V.fromI16(new Int16Array(p.ch[k]), arr[k], i * v.part);
				}
				var ch = []; for (k = 0; k < v.nch; k++) ch.push(arr[v.same ? 0 : k]);
				r = { start: v.a, rate: v.rate, ch: ch };
			}
			VE.cleanCache[key] = r; return r;
		})();
		job.then(function () { delete cleanLoads[key]; }, function () { delete cleanLoads[key]; });
		return job;
	};
	// keep a noise-removed sound for next time; throws (after removing what it wrote) when the browser refuses (private window, disk full)
	VE.cleanStore = async function (key, start, rate, ch) {
		var n = ch[0].length, same = ch.length > 1 && ch.every(function (x) { return x === ch[0]; }), keep = same ? [ch[0]] : ch, part = VE.CLEAN_PART * rate, parts = Math.max(1, Math.ceil(n / part)), i;
		try {
			for (i = 0; i < parts; i++) await VE.idbPut("blobs", "c:" + key + ":" + i, { ch: keep.map(function (x) { return V.toI16(x.subarray(i * part, Math.min(n, (i + 1) * part))).buffer; }) });
			await VE.idbPut("blobs", "c:" + key, { a: start, rate: rate, n: n, nch: ch.length, same: same, parts: parts, part: part });
		} catch (e) {
			for (i = 0; i < parts; i++) await VE.idbDel("blobs", "c:" + key + ":" + i).catch(function () { });
			throw e;
		}
	};
	// the sound buffer a clip plays at source time s: noise-removed when it has one covering s
	VE.clipPcm = async function (c, s0, s1) {
		var m = VE.media(c.media); if (!m) return null;
		if (c.clean && c.clean.key) { var cp = await VE.cleanPcm(c.clean.key); if (cp && s0 >= cp.start - 0.01 && s1 <= cp.start + cp.ch[0].length / cp.rate + 0.35) return c.ch ? V.chanFix(cp, c.ch) : cp; }   // a little past the end = silence (the decoded sound can be a few frames shorter than the clip)
		var pb = await VE.pcm(m, s0, s1); return c.ch ? V.chanFix(pb, c.ch) : pb;
	};


	/* ---------- audio effects: sound levels (10 ms blocks) per media / noise-removed version, and the gain envelopes made from them ---------- */
	VE.levelCache = {}; var levelJobs = {}, envCache = {}, preCache = {};
	function lkey(c) { return c.media + "|" + (c.clean && c.clean.key ? c.clean.key : "o"); }
	VE.levelsFor = function (c) { return VE.levelCache[lkey(c)] || null; };
	// work out (once, then from IndexedDB) the levels of the sound a clip plays; resolves to them (null when there is no sound)
	VE.ensureLevels = function (c, onProgress) {
		var k = lkey(c); if (VE.levelCache[k]) return Promise.resolve(VE.levelCache[k]);
		if (levelJobs[k]) return levelJobs[k];
		var job = levelJobs[k] = (async function () {
			var saved = await VE.idbGet("blobs", "l:" + k).catch(function () { return null; });
			var lev = null;
			if (saved && saved.rms) lev = { start: saved.start, hop: saved.hop, rms: new Float32Array(saved.rms), peak: new Float32Array(saved.peak) };
			else {
				var m = VE.media(c.media); if (!m || !m.hasAudio) return null;
				var meter = new V.LevelMeter(48000, 0.01), start = 0, cp = c.clean && c.clean.key ? await VE.cleanPcm(c.clean.key) : null;
				if (cp) {
					start = cp.start; var n = cp.ch[0].length, step = 480000;
					for (var i = 0; i < n; i += step) { meter.push(cp.ch.map(function (x) { return x.subarray(i, Math.min(n, i + step)); })); if (onProgress) onProgress(i / n); await new Promise(function (r) { setTimeout(r, 0); }); }
				} else {
					for (var s = 0; s < m.dur; s += 10) { meter.push(await VE.pcmRange(m, s, Math.min(m.dur, s + 10))); if (onProgress) onProgress(s / m.dur); }
				}
				lev = meter.result(start);
				VE.idbPut("blobs", "l:" + k, { start: lev.start, hop: lev.hop, rms: lev.rms.buffer, peak: lev.peak.buffer }).catch(function () { /* kept in memory only */ });
			}
			VE.levelCache[k] = lev; VE.emit("levels", k);
			return lev;
		})();
		job.then(function () { delete levelJobs[k]; }, function () { delete levelJobs[k]; });
		return job;
	};
	// make sure every clip that needs levels has them (clips with effects on, and the clips a ducked clip listens to)
	VE.ensureAllFx = async function (onProgress) {
		var p = VE.flat(VE.root), need = [], duck = p.clips.some(function (c) { return VE.hasSound(c) && c.afx && c.afx.duck && c.afx.duck.on; });
		p.clips.forEach(function (c) { if (VE.hasSound(c) && (V.afxOn(c) || duck)) need.push(c); });
		for (var j = 0; j < need.length; j++) { try { await VE.ensureLevels(need[j], onProgress ? function (x) { onProgress((j + x) / need.length); } : null); } catch (e) { if (window.console) console.warn("[video editor] levels", e); } }
	};
	VE.fxBusy = function () { return Object.keys(levelJobs).length > 0; };
	VE.fxEnv = function (c) {
		var lev = VE.levelsFor(c); if (!lev) return null;
		var A = V.afxOf(c), key = lkey(c) + JSON.stringify([A.level.on ? A.level : 0, A.comp.on ? A.comp : 0]);
		if (envCache[key]) return envCache[key];
		var ks = Object.keys(envCache); if (ks.length > 60) envCache = {};
		return (envCache[key] = V.fxEnvelope(lev, A));
	};
	function prefixFor(o, lev, gate) { var k = lkey(o) + "@" + gate; return preCache[k] || (preCache[k] = V.activePrefix(lev, gate)); }
	// the effects' gain for clip c at timeline time t (1 when it has none, or its levels are not ready yet)
	// p = the (flat) project c plays in (default: the open timeline)
	VE.fxGainAt = function (c, t, p) {
		if (!V.afxOn(c)) return 1;
		var A = V.afxOf(c), g = 1; p = p || VE.flat(VE.P);
		if (A.level.on || A.comp.on) { var env = VE.fxEnv(c); if (env) g *= V.envAt(env, V.srcAt(c, t)); }
		if (A.duck.on) {
			var pres = 0;
			for (var j = 0; j < p.clips.length; j++) {
				var o = p.clips[j]; if (o === c || o.id === c.id || !VE.hasSound(o) || (o.afx && o.afx.duck && o.afx.duck.on) || !V.active(o, t)) continue;
				var lv = VE.levelsFor(o); if (!lv || V.gainAt(p, o, t) <= 0) continue;
				pres = Math.max(pres, V.presenceAt(lv, prefixFor(o, lv, A.duck.gate), V.srcAt(o, t), 0.25));
			}
			if (pres > 0) g *= V.fromDb(-A.duck.amt * pres);
		}
		return g;
	};
	VE.fxFn = function (c, p) { return V.afxOn(c) ? function (t) { return VE.fxGainAt(c, t, p); } : null; };

	/* ---------- the compositor ---------- */
	// draw the frame at t onto ctx (W x H). src(clip) -> { img, w, h, rot } for video / image clips (rot only for raw decoded frames)
	VE.draw = function (ctx, W, H, t, src, opt) {
		opt = opt || {};
		var P = opt.project || VE.P;
		ctx.save(); ctx.globalAlpha = 1; ctx.fillStyle = P.bg || "#000"; ctx.fillRect(0, 0, W, H);
		if (opt.clip) { ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip(); }
		var L = drawLayers(ctx, P, W, H, t, src, opt, "", 0);
		ctx.restore();
		return L;
	};
	// the layers of p at t (bottom first); a group is drawn as its own frame (transparent, W x H) first, then placed like a picture.
	// pre = the ids of the groups we are in ("g1/"): video clips inside groups ask src() for their frame under that id
	function drawLayers(ctx, p, W, H, t, src, opt, pre, depth) {
		var L = V.layersAt(p, t);
		for (var j = 0; j < L.length; j++) {
			var c = L[j].clip, pos = L[j].pos || V.posAt(c, t); ctx.globalAlpha = L[j].alpha;
			if (c.type === "text") { if ((VE.editingTextId !== c.id || pre) || opt.export) drawText(ctx, c, W, H, pos, t); continue; }
			if (c.type === "shape") { drawShape(ctx, c, W, H, pos, t, opt); continue; }
			var s;
			if (V.isGroup(c)) {
				if (depth > 7) continue;
				var gc = VE.tmpCanvas("grp" + depth, W, H); gc.ctx.setTransform(1, 0, 0, 1, 0, 0); gc.ctx.globalAlpha = 1; gc.ctx.clearRect(0, 0, W, H);
				drawLayers(gc.ctx, c.sub, W, H, V.srcAt(c, t), src, opt, pre + c.id + "/", depth + 1);
				s = { img: gc.canvas, w: W, h: H };
			} else s = src(pre ? Object.assign({}, c, { id: pre + c.id }) : c, L[j].src);
			if (!s || !s.img) continue;
			if (!s.rot && c.type === "video") {   // a file whose real pixels have another shape than its picture (old films squeezed to 368 x 480): stretch it first
				var nw = s.img.videoWidth || s.img.displayWidth || s.img.width, nh = s.img.videoHeight || s.img.displayHeight || s.img.height;
				if (nw && nh && Math.abs(nw / nh / (s.w / s.h) - 1) > 0.03) { var wd = VE.tmpCanvas("wide", s.w, s.h); wd.ctx.setTransform(1, 0, 0, 1, 0, 0); wd.ctx.globalAlpha = 1; wd.ctx.clearRect(0, 0, s.w, s.h); wd.ctx.drawImage(s.img, 0, 0, s.w, s.h); s = { img: wd.canvas, w: s.w, h: s.h }; }
			}
			if (c.px && c.px.on) s = pxSrc(c, s, t, opt);
			if (c.ascii && c.ascii.on) s = asciiSrc(c, s, pre + c.id);
			var r = V.place(s.w, s.h, pos, W, H), turned = !!pos.rot;
			if (turned) { ctx.save(); ctx.translate(r.dx + r.dw / 2, r.dy + r.dh / 2); ctx.rotate(pos.rot * Math.PI / 180); ctx.translate(-(r.dx + r.dw / 2), -(r.dy + r.dh / 2)); }
			try {
				if (s.rot) {   // a raw decoded frame of a turned phone video: crop in the turned picture, then draw
					var tmp = VE.tmpCanvas("rot", s.w, s.h); tmp.ctx.setTransform(1, 0, 0, 1, 0, 0); tmp.ctx.clearRect(0, 0, s.w, s.h); drawFrame(tmp.ctx, s.img, s.rot, 0, 0, s.w, s.h);
					ctx.drawImage(tmp.canvas, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
				} else ctx.drawImage(s.img, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
			} catch (e) { /* a frame that is not ready yet */ }
			if (!V.isGroup(c) && (c.mk || (VE.media(c.media) || {}).cur)) drawCfx(ctx, c, r, s, L[j].src);
			if (turned) ctx.restore();
		}
		return L;
	}
	/* cursor effects of a screen recording (V.cfxFrame): a soft highlight where the cursor is, rings where it clicked, optionally our own
	   bigger cursor (for recordings that hid the real one). Drawn over the clip's picture, inside its box, scaled with it (so a zoom makes them
	   bigger too, like the cursor in the video) */
	function rgba(hex, a) { var n = parseInt(hex.slice(1), 16); return "rgba(" + (n >> 16 & 255) + "," + (n >> 8 & 255) + "," + (n & 255) + "," + a + ")"; }
	var ARROW = [[0, 0], [0, 17], [4.2, 13.2], [7, 19.6], [9.8, 18.4], [7.2, 12.2], [12.4, 12.2]];
	function drawCfx(ctx, c, r, s, src) {
		var m = VE.media(c.media), d = V.curData(m && m.cur, c.mk); if (!d) return;
		var o = V.cfxOf(c, d); if (!o.on) return;
		var f = V.cfxFrame(d, src * 1000, o); if (!f || (!f.pos && !f.ripples.length)) return;
		var ga = ctx.globalAlpha, base = 0.018 * s.w * o.size;
		ctx.save(); ctx.beginPath(); ctx.rect(r.dx, r.dy, r.dw, r.dh); ctx.clip();
		f.ripples.forEach(function (q) {
			var p = V.mediaToFrame(r, q.x, q.y, s.w, s.h), e = 1 - Math.pow(1 - q.u, 3), rad = base * p.k * (0.5 + 1.9 * e), a = Math.pow(1 - q.u, 1.4);
			ctx.globalAlpha = ga * a; ctx.fillStyle = rgba(o.color, 0.22); ctx.beginPath(); ctx.arc(p.x, p.y, rad, 0, Math.PI * 2); ctx.fill();
			ctx.lineWidth = Math.max(1, base * p.k * 0.2 * (1 - 0.5 * q.u)); ctx.strokeStyle = o.color; ctx.stroke();
		});
		if (f.pos) {
			var p = V.mediaToFrame(r, f.pos.x, f.pos.y, s.w, s.h), rad2 = base * p.k * 1.35;
			if (o.hl) {
				ctx.globalAlpha = ga * f.a; var g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad2);
				g.addColorStop(0, rgba(o.color, 0.5)); g.addColorStop(0.65, rgba(o.color, 0.32)); g.addColorStop(1, rgba(o.color, 0));
				ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, rad2, 0, Math.PI * 2); ctx.fill();
			}
			if (o.cursor) {
				var u = base * p.k / 9;
				ctx.globalAlpha = ga * f.a; ctx.beginPath(); ARROW.forEach(function (q, i) { var x = p.x + q[0] * u, y = p.y + q[1] * u; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.closePath();
				ctx.shadowColor = "rgba(0,0,0,0.35)"; ctx.shadowBlur = 3 * u; ctx.shadowOffsetY = u;
				ctx.fillStyle = "#ffffff"; ctx.fill(); ctx.shadowColor = "transparent"; ctx.lineWidth = Math.max(1, 1.1 * u); ctx.lineJoin = "round"; ctx.strokeStyle = "#111111"; ctx.stroke();
			}
		}
		ctx.restore(); ctx.globalAlpha = ga;
	}
	// a picture clip with the 3D parallax look: its depth cards seen by a camera moving over the clip's length (window.MESParallax,
	// /parallax/js/parallax-engine.js). Until the picture is prepared (AI depth, first time ~27-50 MB model) the flat picture shows.
	function pxSrc(c, s, t, opt) {
		var E = window.MESParallax, a = V.pxOf(c), m = VE.media(c.media); if (!a || !m || m.kind !== "image" || s.rot) return s;
		if (!E) { if (VE.loadPx) VE.loadPx(); return s; }
		var key = V.pxKey(m.id, a), pr = E.get(key);
		if (!pr) { VE.pxPrepare(c); return s; }
		var len = Math.max(1e-3, V.end(c) - c.start), u = (t - c.start) / len, cap = opt && opt.export ? 2048 : 1280, k = Math.min(1, cap / Math.max(s.w, s.h));
		try { return { img: E.frame(pr, a, u, s.w * k, s.h * k), w: s.w, h: s.h }; } catch (e) { return s; }
	}
	var pxNote = {};
	// prepare clip c's picture for its parallax look (once per picture + settings); the preview redraws when it is ready
	VE.pxPrepare = function (c, onProgress) {
		var E = window.MESParallax, a = V.pxOf(c), m = VE.media(c.media); if (!E || !a || !m || m.kind !== "image" || !m.bitmap) return Promise.resolve(null);
		var key = V.pxKey(m.id, a), st = E.status(key);
		if (st === "error" && !onProgress) return Promise.resolve(null);
		var job = E.prepare(key, m.bitmap, { mode: a.mode, n: a.n, ratio: a.ratio, depthKey: m.id }, function (pg) {
			var txt = pg && pg.status === "depth" ? "Working out the depth of " + m.name + "…" : pg && pg.file && pg.total ? "Downloading the AI depth model (only the first time)…" : null;
			if (txt && pxNote[key] !== txt) { pxNote[key] = txt; VE.emit("pxstatus", { key: key, text: txt }); }
			if (onProgress && pg && pg.total) onProgress(pg.loaded / pg.total);
		});
		if (st !== "busy") job.then(function () { delete pxNote[key]; VE.emit("pxstatus", { key: key, text: "" }); try { VE.preview.draw(); } catch (e) { /* not ready */ } },
			function (e) { VE.emit("pxstatus", { key: key, text: "", error: (e && e.message) || String(e) }); VE.emit("notice", "The 3D parallax look could not be made for " + m.name + ": " + ((e && e.message) || e)); });
		return job;
	};
	// before an export: every picture with the look prepared
	VE.pxAll = async function (onProgress) {
		var cl = VE.flat(VE.root).clips.filter(function (c) { return c.px && c.px.on; }); if (!cl.length) return;
		if (VE.loadPx) await VE.loadPx();
		for (var j = 0; j < cl.length; j++) { try { await VE.pxPrepare(cl[j], onProgress ? function (x) { onProgress((j + x) / cl.length); } : null); } catch (e) { /* the flat picture is used */ } }
	};
	// a clip with the ASCII look: its frame turned into letters on a canvas of the same size (window.MESAscii, loaded by the page)
	function asciiSrc(c, s, key) {
		var A = window.MESAscii, a = V.asciiOf(c); if (!A || !a) return s;
		var w = Math.max(2, Math.round(s.w)), h = Math.max(2, Math.round(s.h)), img = s.img;
		try {
			if (s.rot) { var tr = VE.tmpCanvas("arot", w, h); tr.ctx.setTransform(1, 0, 0, 1, 0, 0); tr.ctx.clearRect(0, 0, w, h); drawFrame(tr.ctx, s.img, s.rot, 0, 0, w, h); img = tr.canvas; }
			var t = VE.tmpCanvas("ascii:" + key, w, h); t.ctx.setTransform(1, 0, 0, 1, 0, 0); t.ctx.globalAlpha = 1;
			A.render(img, t.ctx, V.asciiOpt(a, w, h));
			return { img: t.canvas, w: s.w, h: s.h };
		} catch (e) { return s; }
	}
	var tmps = {};
	VE.tmpCanvas = function (k, w, h) {
		var t = tmps[k]; if (!t) { var cv = document.createElement("canvas"); t = tmps[k] = { canvas: cv, ctx: cv.getContext("2d") }; }
		if (t.canvas.width !== w || t.canvas.height !== h) { t.canvas.width = w; t.canvas.height = h; }
		return t;
	};
	// a title: lines of text in a rounded box, centred at (x, y); returns its rectangle on the frame.
	// Long lines wrap at the box width (T.wrap x frame width x size); T.ls = letter spacing (em), T.lh = line height (x the text size)
	VE.textFont = function (T, px) { return (T.italic ? "italic " : "") + (T.bold ? "700 " : "400 ") + px + "px " + (T.font || "Arial, sans-serif"); };
	function setFont(ctx, T, px) { ctx.font = VE.textFont(T, px); if ("letterSpacing" in ctx) ctx.letterSpacing = ((T.ls || 0) * px).toFixed(2) + "px"; }
	function unsetFont(ctx) { if ("letterSpacing" in ctx) ctx.letterSpacing = "0px"; }
	function textBox(ctx, c, W, H, pos, str) {
		pos = pos || c;
		var T = c.text || V.TEXT_DEFAULT, sc = pos.scale || 1, px = Math.max(4, T.size * H * sc);
		setFont(ctx, T, px);
		var pad = px * 0.4, wrapW = T.wrap > 0 ? T.wrap * W * sc : 0, inner = wrapW ? Math.max(px, wrapW - pad * 2) : 0;
		var meas = function (l) { return ctx.measureText(l).width; }, lines = V.wrapText(meas, str != null ? str : T.s, inner);
		var wmax = 0; lines.forEach(function (l) { wmax = Math.max(wmax, meas(l)); });
		unsetFont(ctx);
		// T.boxH (a share of the frame height, 0 = fit the text) makes the box taller than the text; T.valign places the lines in it
		var lh = px * (T.lh > 0 ? T.lh : 1.22), bw = Math.max(wmax, px * 0.6) + pad * 2, th = lines.length * lh + pad * 1.2, bh = Math.max(th, T.boxH > 0 ? T.boxH * H * sc : 0);
		var ty = T.valign === "top" ? 0 : T.valign === "bottom" ? bh - th : (bh - th) / 2;
		return { px: px, lines: lines, lh: lh, pad: pad, wrapW: wrapW, dx: pos.x * W - bw / 2, dy: pos.y * H - bh / 2, dw: bw, dh: bh, th: th, ty: ty, T: T };
	}
	function drawText(ctx, c, W, H, pos, t) {
		var str = V.titleStr(c, t == null ? VE.t : t); if (str === "" && c.text && c.text.cap) return null;   // a word-by-word caption before its first word
		var b = textBox(ctx, c, W, H, pos, str), T = b.T, rot = pos && pos.rot;
		if (rot) { ctx.save(); ctx.translate(b.dx + b.dw / 2, b.dy + b.dh / 2); ctx.rotate(rot * Math.PI / 180); ctx.translate(-(b.dx + b.dw / 2), -(b.dy + b.dh / 2)); }
		if (T.bgOn) { ctx.save(); ctx.globalAlpha *= T.bgOp == null ? 0.55 : T.bgOp; ctx.fillStyle = T.bg || "#000"; roundRect(ctx, b.dx, b.dy, b.dw, b.dh, b.px * 0.25); ctx.fill(); ctx.restore(); }
		setFont(ctx, T, b.px); ctx.textBaseline = "middle"; ctx.textAlign = T.align || "center";
		// letter spacing adds space after the last letter too: shift so centred / right-aligned lines stay put
		var lsx = "letterSpacing" in ctx ? (T.ls || 0) * b.px : 0;
		var x = T.align === "left" ? b.dx + b.pad : T.align === "right" ? b.dx + b.dw - b.pad + lsx : b.dx + b.dw / 2 + lsx / 2;
		// captions: the word being spoken in its own colour (hl) or with a box behind it (box)
		var cap = T.cap, act = -1, wi = 0, mark = null;
		if (cap && cap.w && cap.w.length && (cap.style === "hl" || cap.style === "box")) {
			act = V.capActive(cap.w, (t == null ? VE.t : t) - c.start);
			var nw = 0; b.lines.forEach(function (l) { nw += l.split(/ +/).filter(Boolean).length; }); if (nw !== cap.w.length) act = -1;
		}
		function lineMark(l, x, y) {   // where the active word of this line sits, or null
			var ws = l.split(/ +/).filter(Boolean), at = act - wi; wi += ws.length;
			if (act < 0 || at < 0 || at >= ws.length) return null;
			var lw = ctx.measureText(l).width, x0 = T.align === "left" ? x : T.align === "right" ? x - lw : x - lw / 2, before = ws.slice(0, at).join(" ");
			return { x: x0 + (before ? ctx.measureText(before + " ").width : 0), w: ctx.measureText(ws[at]).width, y: y, word: ws[at] };
		}
		b.lines.forEach(function (l, k) {
			var y = b.dy + (b.ty || 0) + b.pad * 0.6 + b.lh * (k + 0.5);
			mark = lineMark(l, x, y);
			if (mark && cap.style === "box") { ctx.save(); ctx.fillStyle = cap.hl || "#facc15"; roundRect(ctx, mark.x - b.px * 0.12, y - b.px * 0.62, mark.w + b.px * 0.24, b.px * 1.22, b.px * 0.18); ctx.fill(); ctx.restore(); }
			if (T.shadow) { ctx.save(); ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = b.px * 0.12; ctx.shadowOffsetY = b.px * 0.05; ctx.fillStyle = T.color; ctx.fillText(l, x, y); ctx.restore(); }
			if (T.outline > 0) { ctx.lineWidth = T.outline * b.px * 0.08; ctx.strokeStyle = T.ocolor || "#000"; ctx.lineJoin = "round"; ctx.strokeText(l, x, y); }
			ctx.fillStyle = T.color || "#fff"; ctx.fillText(l, x, y);
			if (mark) { ctx.save(); ctx.textAlign = "left"; ctx.fillStyle = cap.style === "box" ? V.capInk(cap.hl) : (cap.hl || "#facc15"); ctx.fillText(mark.word, mark.x, y); ctx.restore(); }
		});
		unsetFont(ctx);
		if (rot) ctx.restore();
		return b;
	}
	VE.editingTextId = null;
	/* ---------- shapes / annotations ---------- */
	VE.shapeBox = function (c, W, H, pos) {
		pos = pos || c;
		var S = c.shape || V.SHAPE_DEFAULT, sc = pos.scale || 1, lw = Math.max(1, S.lw * H * sc), bw, bh;
		if (S.k === "arrow" || S.k === "line") { bw = Math.max(8, S.w * W * sc); bh = Math.max(lw * (S.k === "arrow" ? 4.2 * (S.head || 1) : 1) + lw, 14); }
		else if (S.k === "badge") { bw = bh = Math.max(12, S.h * H * sc); }
		else { bw = Math.max(4, S.w * W * sc); bh = Math.max(4, S.h * H * sc); }
		return { dx: pos.x * W - bw / 2, dy: pos.y * H - bh / 2, dw: bw, dh: bh, lw: lw, S: S, px: lw };
	};
	function shapePath(ctx, S, b) {
		ctx.beginPath();
		if (S.k === "ellipse" || S.k === "badge" || ((S.k === "spotlight" || S.k === "pixelate" || S.k === "highlight") && S.oval)) ctx.ellipse(b.dx + b.dw / 2, b.dy + b.dh / 2, b.dw / 2, b.dh / 2, 0, 0, Math.PI * 2);
		else { var r = Math.min(b.dw, b.dh) / 2 * Math.max(0, Math.min(1, S.round || 0)); if (r > 0.5) roundRect(ctx, b.dx, b.dy, b.dw, b.dh, r); else ctx.rect(b.dx, b.dy, b.dw, b.dh); }
	}
	function arrowHead(ctx, x, y, dir, len, wid) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - dir * len, y - wid / 2); ctx.lineTo(x - dir * len * 0.82, y); ctx.lineTo(x - dir * len, y + wid / 2); ctx.closePath(); ctx.fill(); }
	/* an animated background (window.MESShaders): drawn by the graphics chip at the size it is seen, then copied into its box. Until its little
	   program is ready the preview shows its colours and draws again; an export has everything ready first (VE.bgAll) and stops with a message
	   when the graphics chip cannot do it, so a film never has a wrong background */
	var bgWait = {};
	function drawBg(ctx, c, b, t, opt) {
		var A = window.MESShaders, look = c.shape.look, R = A && look && A.shared(), ex = !!(opt && opt.export), img = null;
		if (R && R.ok() && (ex || R.ready(look.id))) {
			var m = ctx.getTransform ? ctx.getTransform() : { a: 1, b: 0 }, k = ex ? 1 : Math.hypot(m.a, m.b), hv = A.get(look.id).heavy;
			var z = A.capSize(b.dw * k, b.dh * k, ex ? (hv ? 1920 : 3840) : (hv > 1 ? 800 : hv ? 1100 : 1400));
			img = R.draw(look, V.bgTime(c, t), z.w, z.h);
		} else if (R && R.ok() && !bgWait[look.id]) { bgWait[look.id] = 1; R.prepare(look.id).then(function () { delete bgWait[look.id]; try { VE.preview.draw(); } catch (e) { /* not ready */ } }); }
		if (img) { ctx.drawImage(img, b.dx, b.dy, b.dw, b.dh); return; }
		if (ex) throw new Error("The animated background \u201c" + V.shapeName(c) + "\u201d could not be drawn: this browser's graphics (WebGL 2) are off or stopped. Reload the page and try again, or delete that clip.");
		var g = ctx.createLinearGradient(b.dx, b.dy, b.dx + b.dw, b.dy + b.dh), cs = look && look.c || ["#111827", "#334155"];
		cs.forEach(function (q, i) { g.addColorStop(cs.length > 1 ? i / (cs.length - 1) : 0, q); }); ctx.fillStyle = g; ctx.fillRect(b.dx, b.dy, b.dw, b.dh);
	}
	// before an export: every animated background compiled
	VE.bgAll = async function () {
		var A = window.MESShaders, done = {}, cl = VE.flat(VE.root).clips.filter(V.isBg); if (!cl.length) return;
		if (!A) throw new Error("The animated backgrounds could not load: reload the page.");
		A.shared().onrestore = function () { try { VE.preview.draw(); } catch (e) { /* not ready */ } };
		for (var j = 0; j < cl.length; j++) { var id = cl[j].shape.look.id; if (!done[id]) { done[id] = 1; await A.shared().prepare(id); } }
	};
	function drawShape(ctx, c, W, H, pos, t, opt) {
		var b = VE.shapeBox(c, W, H, pos), S = b.S, rot = pos && pos.rot, cx = b.dx + b.dw / 2, cy = b.dy + b.dh / 2;
		ctx.save();
		if (S.k === "bg") { if (rot) { ctx.translate(cx, cy); ctx.rotate(rot * Math.PI / 180); ctx.translate(-cx, -cy); } drawBg(ctx, c, b, t == null ? c.start : t, opt); ctx.restore(); return b; }
		if (S.k === "fx") {   // an effect clip: drawn by MESVfx inside its box, animated by the time since the clip started
			if (window.MESVfx) { if (rot) { ctx.translate(cx, cy); ctx.rotate(rot * Math.PI / 180); ctx.translate(-cx, -cy); } ctx.translate(b.dx, b.dy); window.MESVfx.draw(ctx, S.fx, S.p, b.dw, b.dh, Math.max(0, (t || 0) - c.start + (c.in || 0)), S.seed || 1); }
			ctx.restore(); return b;
		}
		function turn() { if (rot) { ctx.translate(cx, cy); ctx.rotate(rot * Math.PI / 180); ctx.translate(-cx, -cy); } }
		if (S.k === "spotlight") {   // darken the whole frame except the shape
			ctx.beginPath(); ctx.rect(-W, -H, W * 3, H * 3); turn(); shapePath2();
			ctx.fillStyle = "rgba(0,0,0," + Math.max(0, Math.min(1, S.dark)) + ")"; ctx.fill("evenodd");
			if (S.lw > 0 && S.color) { ctx.beginPath(); shapePath2(); ctx.lineWidth = b.lw; ctx.strokeStyle = S.color; if (S.dash) ctx.setLineDash([b.lw * 3, b.lw * 2]); ctx.stroke(); }
			ctx.restore(); return b;
		}
		function shapePath2() { if (S.oval) ctx.ellipse(cx, cy, b.dw / 2, b.dh / 2, 0, 0, Math.PI * 2); else { var r = Math.min(b.dw, b.dh) / 2 * Math.max(0, Math.min(1, S.round || 0)); if (r > 0.5) { ctx.moveTo(b.dx + r, b.dy); ctx.arcTo(b.dx + b.dw, b.dy, b.dx + b.dw, b.dy + b.dh, r); ctx.arcTo(b.dx + b.dw, b.dy + b.dh, b.dx, b.dy + b.dh, r); ctx.arcTo(b.dx, b.dy + b.dh, b.dx, b.dy, r); ctx.arcTo(b.dx, b.dy, b.dx + b.dw, b.dy, r); ctx.closePath(); } else ctx.rect(b.dx, b.dy, b.dw, b.dh); } }
		if (S.k === "pixelate") {   // read back what is already drawn under the box (device pixels), shrink it, draw it back blocky
			try {
				var m = ctx.getTransform(), pts = [[b.dx, b.dy], [b.dx + b.dw, b.dy], [b.dx, b.dy + b.dh], [b.dx + b.dw, b.dy + b.dh]].map(function (q) { var p = rot ? V.rotPt(q[0], q[1], cx, cy, rot) : { x: q[0], y: q[1] }; return { x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f }; });
				var cw = ctx.canvas.width, chh = ctx.canvas.height, x0 = Math.max(0, Math.floor(Math.min.apply(null, pts.map(function (p) { return p.x; })))), y0 = Math.max(0, Math.floor(Math.min.apply(null, pts.map(function (p) { return p.y; }))));
				var x1 = Math.min(cw, Math.ceil(Math.max.apply(null, pts.map(function (p) { return p.x; })))), y1 = Math.min(chh, Math.ceil(Math.max.apply(null, pts.map(function (p) { return p.y; }))));
				var block = Math.max(2, S.px * H * Math.hypot(m.a, m.b)), ww = x1 - x0, hh = y1 - y0;
				if (ww > 1 && hh > 1) {
					var sw = Math.max(1, Math.round(ww / block)), sh = Math.max(1, Math.round(hh / block)), t = VE.tmpCanvas("pix", sw, sh);
					t.ctx.setTransform(1, 0, 0, 1, 0, 0); t.ctx.imageSmoothingEnabled = true; t.ctx.clearRect(0, 0, sw, sh); t.ctx.drawImage(ctx.canvas, x0, y0, ww, hh, 0, 0, sw, sh);
					turn(); ctx.beginPath(); shapePath2(); ctx.clip();
					ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false; ctx.drawImage(t.canvas, 0, 0, sw, sh, x0, y0, ww, hh);
				}
			} catch (e) { /* the canvas could not be read */ }
			ctx.restore(); return b;
		}
		turn();
		if (S.shadow && S.k !== "highlight") { ctx.shadowColor = "rgba(0,0,0,0.45)"; ctx.shadowBlur = b.lw * 1.6; ctx.shadowOffsetY = b.lw * 0.5; }
		ctx.strokeStyle = S.color || "#e11d48"; ctx.fillStyle = S.color || "#e11d48"; ctx.lineWidth = b.lw; ctx.lineCap = "round"; ctx.lineJoin = "round";
		if (S.dash) ctx.setLineDash([b.lw * 3, b.lw * 2]);
		if (S.k === "arrow" || S.k === "line") {
			var hl = S.k === "arrow" ? b.lw * 4.2 * (S.head || 1) : 0, hw = hl * 0.95, xa = b.dx, xb = b.dx + b.dw, two = S.heads === "both";
			ctx.beginPath(); ctx.moveTo(xa + (two ? hl * 0.7 : 0), cy); ctx.lineTo(xb - hl * 0.7, cy); ctx.stroke(); ctx.setLineDash([]);
			if (hl) { arrowHead(ctx, xb, cy, 1, hl, hw); if (two) arrowHead(ctx, xa, cy, -1, hl, hw); }
		} else if (S.k === "highlight") {
			ctx.globalAlpha *= Math.max(0, Math.min(1, S.fillOp)); ctx.fillStyle = S.fill || "#fde047"; shapePath(ctx, S, b); ctx.fill();
		} else if (S.k === "badge") {
			ctx.fillStyle = S.fill || S.color; shapePath(ctx, S, b); ctx.fill(); ctx.shadowColor = "transparent";
			if (S.lw > 0) { ctx.lineWidth = Math.max(1, b.lw * 0.6); ctx.strokeStyle = S.ncolor || "#fff"; ctx.stroke(); }
			var txt = String(S.n == null ? "1" : S.n).slice(0, 4), fpx = b.dh * (txt.length > 2 ? 0.42 : txt.length > 1 ? 0.52 : 0.62);
			ctx.fillStyle = S.ncolor || "#fff"; ctx.font = "700 " + fpx + "px Arial, Helvetica, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(txt, cx, cy + fpx * 0.04);
		} else {
			if (S.fillOn) { ctx.save(); ctx.globalAlpha *= Math.max(0, Math.min(1, S.fillOp)); ctx.fillStyle = S.fill || S.color; shapePath(ctx, S, b); ctx.fill(); ctx.restore(); }
			if (S.lw > 0) { shapePath(ctx, S, b); ctx.stroke(); }
		}
		ctx.restore();
		return b;
	}
	/* ---------- fonts for titles: ones every computer has, plus Google Fonts (loaded when picked; the export waits for them) ---------- */
	VE.FONTS = [
		["Arial", "Arial, Helvetica, sans-serif", null, "Sans-serif"], ["Helvetica", "Helvetica, Arial, sans-serif", null, "Sans-serif"], ["Verdana", "Verdana, sans-serif", null, "Sans-serif"],
		["Tahoma", "Tahoma, Verdana, sans-serif", null, "Sans-serif"], ["Trebuchet", "'Trebuchet MS', sans-serif", null, "Sans-serif"], ["System", "system-ui, sans-serif", null, "Sans-serif"],
		["Roboto", "'Roboto', sans-serif", "Roboto", "Sans-serif"], ["Open Sans", "'Open Sans', sans-serif", "Open Sans", "Sans-serif"], ["Montserrat", "'Montserrat', sans-serif", "Montserrat", "Sans-serif"],
		["Lato", "'Lato', sans-serif", "Lato", "Sans-serif"], ["Poppins", "'Poppins', sans-serif", "Poppins", "Sans-serif"], ["Inter", "'Inter', sans-serif", "Inter", "Sans-serif"],
		["Nunito", "'Nunito', sans-serif", "Nunito", "Sans-serif"], ["Raleway", "'Raleway', sans-serif", "Raleway", "Sans-serif"], ["Source Sans 3", "'Source Sans 3', sans-serif", "Source Sans 3", "Sans-serif"],
		["Georgia", "Georgia, serif", null, "Serif"], ["Times", "'Times New Roman', Times, serif", null, "Serif"], ["Palatino", "Palatino, 'Palatino Linotype', 'Book Antiqua', serif", null, "Serif"],
		["Merriweather", "'Merriweather', serif", "Merriweather", "Serif"], ["Playfair Display", "'Playfair Display', serif", "Playfair Display", "Serif"], ["Lora", "'Lora', serif", "Lora", "Serif"], ["Roboto Slab", "'Roboto Slab', serif", "Roboto Slab", "Serif"],
		["Impact", "Impact, 'Arial Black', sans-serif", null, "Bold display"], ["Oswald", "'Oswald', sans-serif", "Oswald", "Bold display"], ["Bebas Neue", "'Bebas Neue', sans-serif", "Bebas Neue", "Bold display"],
		["Anton", "'Anton', sans-serif", "Anton", "Bold display"], ["Archivo Black", "'Archivo Black', sans-serif", "Archivo Black", "Bold display"], ["Bangers", "'Bangers', cursive", "Bangers", "Bold display"],
		["Comic Sans", "'Comic Sans MS', 'Comic Sans', cursive", null, "Handwriting"], ["Caveat", "'Caveat', cursive", "Caveat", "Handwriting"], ["Kalam", "'Kalam', cursive", "Kalam", "Handwriting"],
		["Permanent Marker", "'Permanent Marker', cursive", "Permanent Marker", "Handwriting"], ["Dancing Script", "'Dancing Script', cursive", "Dancing Script", "Handwriting"], ["Pacifico", "'Pacifico', cursive", "Pacifico", "Handwriting"], ["Lobster", "'Lobster', cursive", "Lobster", "Handwriting"],
		["Courier", "'Courier New', Courier, monospace", null, "Monospace"], ["Source Code Pro", "'Source Code Pro', monospace", "Source Code Pro", "Monospace"], ["JetBrains Mono", "'JetBrains Mono', monospace", "JetBrains Mono", "Monospace"]
	];
	VE.fontInfo = function (stack) { stack = String(stack || ""); for (var i = 0; i < VE.FONTS.length; i++) if (VE.FONTS[i][1] === stack) return VE.FONTS[i]; var g = /^'([^']+)'/.exec(stack); return [g ? g[1] : stack.split(",")[0].replace(/['"]/g, ""), stack, null, ""]; };
	var gLinked = {};
	function googleLink(fam) {
		if (gLinked[fam]) return; gLinked[fam] = true;
		var l = document.createElement("link"); l.rel = "stylesheet";
		l.href = "https://fonts.googleapis.com/css2?family=" + encodeURIComponent(fam).replace(/%20/g, "+") + ":ital,wght@0,400;0,700;1,400;1,700&display=swap";
		l.onerror = function () { l.href = "https://fonts.googleapis.com/css2?family=" + encodeURIComponent(fam).replace(/%20/g, "+") + "&display=swap"; l.onerror = null; };
		document.head.appendChild(l);
	}
	VE.linkFont = function (stack) { var f = VE.fontInfo(stack); if (f[2]) googleLink(f[2]); return f; };
	// load the faces a title uses (bold / italic as set); resolves when ready or after 5 s
	VE.ensureFont = function (T) {
		var f = VE.linkFont(T.font); if (!f[2] || !document.fonts || !document.fonts.load) return Promise.resolve();
		var spec = (T.italic ? "italic " : "") + (T.bold ? "700 " : "400 ") + "40px '" + f[2] + "'";
		return Promise.race([document.fonts.load(spec, (T.s || "Aa").slice(0, 200)).catch(function () {}), new Promise(function (r) { setTimeout(r, 5000); })]);
	};
	VE.ensureFonts = function () { return Promise.all(V.allClips(root).filter(function (c) { return c.type === "text" && c.text; }).map(function (c) { return VE.ensureFont(c.text); })); };
	if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", function () { if (VE.preview && VE.preview.draw) VE.preview.draw(); if (VE.tl && VE.tl.render) { /* timeline text uses page fonts */ } });
   // the title being typed in the preview: drawn by the text box instead
	function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
	// rectangle of a clip on a W x H frame (for selecting / dragging in the preview)
	// pos = the animated position to use (default: the one at the playhead); the result carries .rot (degrees, about its centre)
	VE.rectOf = function (ctx, c, W, H, pos) {
		pos = pos || V.posAt(c, VE.t);
		var r;
		if (c.type === "text") r = textBox(ctx, c, W, H, pos, V.titleStr(c, VE.t));
		else if (c.type === "shape") r = VE.shapeBox(c, W, H, pos);
		else if (V.isGroup(c)) r = V.place(W, H, pos, W, H);
		else { var m = VE.media(c.media); if (!m || !m.w) return null; r = V.place(m.w, m.h, pos, W, H); }
		r.rot = pos.rot || 0; r.pos = pos;
		return r;
	};
	VE.mediaDur = function (c) { if (V.isGroup(c)) return Math.max(V.groupLen(c), c.out); if (V.isGfx(c)) return Infinity; var m = VE.media(c.media); return !m ? Infinity : m.kind === "image" ? Infinity : m.dur; };
	VE.hasSound = function (c) { if ((c.type !== "video" && c.type !== "audio") || c.noAudio) return false; var m = VE.media(c.media); return !!(m && m.hasAudio); };

	/* ---------- restore the last session ---------- */
	VE.restore = async function () {
		try {
			var pj = await VE.idbGet("kv", "project"), meta = await VE.idbGet("kv", "bin");
			if (!pj) return false;
			gpath = []; VE.root = V.normalize(JSON.parse(pj));
			VE.bin = (meta || []).map(function (x) { return Object.assign({}, x, { state: "working", status: "Opening..." }); });
			VE.hist = new V.History(200); VE.hist.push(JSON.stringify(root));
			VE.emit("scope"); VE.emit("change", "restore"); VE.emit("bin");
			for (var j = 0; j < VE.bin.length; j++) {
				var m = VE.bin[j], st = await VE.mediaStored(m.id), f = st && st.file; m.ref = st && st.ref || null;
				if (!f) { m.state = "missing"; m.status = "Missing: add " + (m.origName || m.name) + " again to relink it."; VE.emit("binItem", m); continue; }
				m.file = f instanceof File ? f : new File([f], m.name, { type: f.type });
				VE.prepare(m, false);
			}
			return true;
		} catch (e) { if (window.console) console.warn("[video editor] restore", e); return false; }
	};
	// a dropped file that matches a missing media item (same name + size) fills it in
	VE.relink = function (file) {
		var m = VE.bin.filter(function (x) { return x.state === "missing" && (x.name === file.name || x.origName === file.name); })[0];
		if (!m) return false;
		m.file = file; m.state = "working"; m.status = "Opening..."; m.size = file.size; if (m.origName === file.name) { m.converted = false; m.thumbTimes = null; }
		VE.prepare(m, true); return true;
	};
	// point every clip that uses media `from` at media `to` (a missing file replaced by one already in the bin)
	VE.repoint = function (from, to) {
		var n = 0;
		V.allClips(root).forEach(function (c) { if (c.media === from) { c.media = to; n++; } });
		var old = VE.media(from); if (old && old.state === "missing") { VE.bin = VE.bin.filter(function (x) { return x !== old; }); VE.idbDel("blobs", "m:" + from).catch(function () { }); }
		if (n) VE.commit("Connect media"); VE.emit("bin");
		return n;
	};
	VE.clearAll = async function () {
		VE.bin.forEach(function (m) { if (m.url) try { URL.revokeObjectURL(m.url); } catch (e) { /* ignore */ } });
		VE.bin = []; gpath = []; VE.root = V.newProject(); VE.sel = []; VE.t = 0; VE.hist = new V.History(200); VE.hist.push(JSON.stringify(root)); VE.cleanCache = {}; VE.levelCache = {}; envCache = {}; preCache = {};
		try { await tx("blobs", "readwrite", function (s) { s.clear(); }); await tx("kv", "readwrite", function (s) { s.clear(); }); } catch (e) { /* ignore */ }
		VE.emit("bin"); VE.emit("scope"); VE.emit("change", "new");
	};
})();

/* MES Video Editor preview: one <video> / <audio> element per clip near the playhead (kept in step with the timeline clock), drawn through
 * the shared compositor onto a canvas; their sound goes through Web Audio gain nodes (volume, fades, cross-fades, mute). Noise-removed sound
 * plays from AudioBuffers. Drag a picture or title in the preview to move it, its corner to resize it (the opposite corner stays put). */
(function () {
	"use strict";
	var VE = window.VE; if (!VE) return;
	var V = VE.V, $ = function (id) { return document.getElementById(id); };
	var P = VE.preview = { playing: false, rate: 1, rev: false, t0: 0, p0: 0, speed: 1 };   // speed = the "Playback speed" menu (preview only)
	var cv = $("vd-canvas"), ctx = cv.getContext("2d"), wrap = $("vd-stagewrap"), els = {}, ac = null, cleanNodes = [], cleanBufs = {}, raf = 0, needDraw = true;

	function audio() {
		if (!ac) {
			try { ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "playback" }); } catch (e) { return null; }
			Object.keys(els).forEach(function (k) { connect(els[k]); });
		}
		if (ac.state === "suspended") ac.resume();
		return ac;
	}
	// the input to send a clip's sound into so it plays in the right ears (c.ch; see V.CHANNELS); one shared splitter/merger per mode
	var chanNodes = {};
	function chanIn(a, mode) {
		if (!mode || !a.createChannelSplitter) return a.destination;
		var k = mode, cn = chanNodes[k]; if (cn && cn.ctx === a) return cn.input;
		var sp = a.createChannelSplitter(2), mg = a.createChannelMerger(2), inp = a.createGain(); inp.channelCount = 2; inp.channelCountMode = "explicit"; inp.channelInterpretation = "speakers";
		inp.connect(sp);
		if (mode === "left") { sp.connect(mg, 0, 0); sp.connect(mg, 0, 1); }
		else if (mode === "right") { sp.connect(mg, 1, 0); sp.connect(mg, 1, 1); }
		else if (mode === "swap") { sp.connect(mg, 1, 0); sp.connect(mg, 0, 1); }
		else { var h = a.createGain(); h.gain.value = 0.5; sp.connect(h, 0); sp.connect(h, 1); h.connect(mg, 0, 0); h.connect(mg, 0, 1); }
		mg.connect(a.destination);
		chanNodes[k] = { ctx: a, input: inp }; return inp;
	}
	// Safari and every iPhone browser read only the description of a file until load() is asked for: the preview stayed black
	var WEBKIT = /AppleWebKit/.test(navigator.userAgent) && !/Chrom(e|ium)|Android/.test(navigator.userAgent);
	function fetchNow(el) { if (WEBKIT) try { el.load(); } catch (e) { /* ignore */ } }
	function connect(e) { if (!ac || e.gain) return; try { e.node = ac.createMediaElementSource(e.el); e.gain = ac.createGain(); e.gain.gain.value = 0; e.node.connect(e.gain).connect(ac.destination); } catch (x) { /* already connected */ } }
	function elFor(c) {
		var e = els[c.id], m = VE.media(c.media), now = performance.now();
		// a decode error kills the element for good (Brave / Chrome sometimes fail on one packet, and the picture then froze while the clock
		// went on): drop it and make a fresh one, which seeks past the bad spot; a file that keeps failing gets one notice
		if (e && e.el.error && e.media === c.media) {
			var er = errs[c.media] = errs[c.media] || { n: 0, at: 0, told: false };
			if (now - er.at > 30000) er.n = 0; er.n++; er.at = now;
			if (er.n > 4) { if (!er.told) { er.told = true; VE.emit("notice", "The browser keeps failing to decode " + ((m && (m.origName || m.name)) || "this video") + " here. Converting it with the Video Converter (mes.fm/convert-video) usually fixes it."); } if (er.n > 12) return e; }
			if (window.console) console.warn("[video editor] decode error, new player for", c.id, e.el.error.message);
			release(c.id); e = null;
		}
		if (e && e.media === c.media) { e.used = now; return e; }
		if (e) release(c.id);
		if (!m || !m.url) return null;
		var el = document.createElement(c.type === "audio" ? "audio" : "video");
		el.preload = "auto"; el.playsInline = true; el.muted = false; el.preservesPitch = false; el.src = m.url;
		el.addEventListener("seeked", draw); el.addEventListener("loadeddata", draw); el.addEventListener("error", function () { setTimeout(function () { if (els[c.id] && els[c.id].el === el) { sync(); draw(); } }, 50); });
		e = els[c.id] = { el: el, media: c.media, used: performance.now() }; fetchNow(el);
		connect(e);
		return e;
	}
	// a video element that was just told to go somewhere has no picture of that place yet (drawing it then can give a black frame):
	// until the browser shows the new frame, the preview uses the last frame it gave
	function setTime(e, t) {
		e.el.currentTime = t; e.fresh = false;
		var done = function () { e.fresh = true; draw(); };
		if (e.el.requestVideoFrameCallback) { var n = e.vfc = (e.vfc || 0) + 1; e.el.requestVideoFrameCallback(function () { if (e.vfc === n) done(); }); setTimeout(function () { if (e.vfc === n && !e.el.seeking) done(); }, 400); }
		else e.el.addEventListener("seeked", done, { once: true });
	}
	var errs = {};   // per media id: decode errors in the last 30 s
	function release(id) { var e = els[id]; delete frames[id]; if (!e) return; try { e.el.pause(); e.el.removeAttribute("src"); e.el.load(); if (e.node) e.node.disconnect(); if (e.gain) e.gain.disconnect(); } catch (x) { /* ignore */ } delete els[id]; }

	/* ---------- clock ---------- */
	P.time = function () { return P.playing ? P.t0 + (performance.now() - P.p0) / 1000 * P.rate * (P.rev ? -1 : 1) : VE.t; };
	/* P.range = {a, b} (only for looking, never saved or exported): Play starts at a and stops at b. free = play on whatever is highlighted (narration) */
	P.play = function (rate, free) {
		if (ed) P.endEdit();
		var d = V.duration(VE.P); if (!d) return;
		if (VE.t >= d - 1e-3) VE.t = 0;
		audio(); P.rate = rate || 1; P.rev = false; P.t0 = VE.t; P.p0 = performance.now(); P.playing = true; P.free = !!free; P.stopAt = P.range && !free && VE.t < P.range.b - 1e-3 ? P.range.b : null;
		scheduleClean(); VE.emit("play"); loop();
	};
	P.reverse = function (rate) { P.pause(); P.rate = rate || 1; P.rev = true; P.t0 = VE.t; P.p0 = performance.now(); P.playing = true; muteAll(); VE.emit("play"); loop(); };
	P.pause = function () {
		if (!P.playing) return;
		VE.t = Math.max(0, P.time()); P.playing = false; P.rev = false;
		Object.keys(els).forEach(function (k) { var e = els[k]; e.el.pause(); if (e.gain && ac) e.gain.gain.setTargetAtTime(0, ac.currentTime, 0.01); });
		stopClean(); VE.emit("pause"); sync(); draw();
	};
	P.toggle = function () {
		if (P.playing && !P.rev) return P.pause();
		if (P.range) { P.pause(); if (ed) P.endEdit(); VE.t = Math.min(P.range.a, Math.max(0, V.duration(VE.P) - 1e-3)); VE.emit("time", VE.t); if (VE.tl) VE.tl.reveal(VE.t); }
		P.play(P.speed);
	};
	P.setRange = function (r) {
		var d = V.duration(VE.P); if (r) { r = { a: Math.max(0, Math.min(r.a, r.b)), b: Math.min(d, Math.max(r.a, r.b)) }; if (r.b - r.a < 0.05) r = null; }
		P.range = r; P.stopAt = r && P.playing && !P.rev && !P.free && P.time() < r.b - 1e-3 ? r.b : null; VE.emit("range", r); return r;
	};
	// preview playback speed (1 frame / s up to 45x): the edit and the export are not changed; video / audio elements keep their pitch at this
	// speed. Browsers only play media at 1/16x-16x, so outside that the clips are shown by seeking frame after frame, without sound ("jump" mode).
	P.setSpeed = function (s) {
		s = V.clampSpeed(s, VE.P.fps); var was = P.speed; P.speed = s;
		if (P.playing && !P.rev) {
			var old = P.rate;
			if (!jumpRate(old) && !jumpRate(s)) {   // no pause: carry on from the same spot at the new rate, the elements just change their playbackRate
				P.t0 = P.time(); P.p0 = performance.now(); P.rate = s;
				var oldEl = Math.abs(old - 1) > 1e-3 && Math.abs(old - was) < 1e-3, newEl = Math.abs(s - 1) > 1e-3;
				if (cleanNodes.length && oldEl && newEl) cleanNodes.forEach(function (n) { var r = Math.max(0.0625, Math.min(16, (n.cs || 1) * s)); if (n.el) n.el.playbackRate = r; if (n.setRate) n.setRate(r); });
				else if (cleanNodes.length || V.allClips(VE.P).some(function (c) { return c.clean && c.clean.key; })) scheduleClean();
				sync();
			} else { P.pause(); P.play(s, P.free); }
		}
		VE.emit("speed", s);
	};
	P.stepSpeed = function (dir) { var L = V.SPEED_PRESETS, i = 0; while (i < L.length - 1 && L[i] < P.speed - 1e-9) i++; var n = dir > 0 ? (L[i] > P.speed + 1e-9 ? L[i] : L[Math.min(L.length - 1, i + 1)]) : (i > 0 ? L[i - 1] : V.speedMin(VE.P.fps)); P.setSpeed(n); };
	P.nudgeSpeed = function (dir, inc) { P.setSpeed(V.stepSpeed(P.speed, dir, VE.P.fps, inc)); };
	function jumpRate(pr) { return pr > 16 + 1e-9 || pr < 0.0625 - 1e-9; }
	P.jumping = function () { return P.playing && jumpRate(P.rate); };
	// Back / Forward to where the playhead was before a big jump (VE.jump(-1 | 1))
	P.hist = V.jumpHist(); var histT = 0, noHist = false;
	function histBtns() { var bk = document.getElementById("vd-jback"), fw = document.getElementById("vd-jfwd"); if (bk) bk.disabled = !P.hist.back.length && !P.hist.burst; if (fw) fw.hidden = !P.hist.fwd.length; }
	VE.jump = function (dir) {
		var t = V.jumpGo(P.hist, VE.t, dir, performance.now()); histBtns();
		if (t == null) { VE.emit("notice", dir < 0 ? "No earlier place to go back to yet: Back returns to where you were before a big jump (a click on the timeline, start / end, Home / End)." : "Nothing to go forward to."); return; }
		noHist = true; P.seek(t); noHist = false; VE.tl.reveal(t); histBtns();
	};
	P.seek = function (t) {
		if (!noHist) { V.jumpNote(P.hist, VE.t, Math.max(0, Math.min(t, Math.max(V.duration(VE.P), 0))), performance.now()); clearTimeout(histT); histT = setTimeout(function () { V.jumpSettle(P.hist, performance.now()); histBtns(); }, 750); }
		var was = P.playing && !P.rev; if (P.playing) P.pause();
		VE.t = Math.max(0, Math.min(t, Math.max(V.duration(VE.P), 0)));
		VE.emit("time", VE.t); sync(); draw();
		if (was) P.play(P.rate, P.free);
	};
	P.restart = function () { if (P.playing && !P.rev) { var r = P.rate; P.pause(); P.play(r, P.free); } else { sync(); draw(); } };
	function muteAll() { Object.keys(els).forEach(function (k) { var e = els[k]; e.el.pause(); if (e.gain && ac) e.gain.gain.setTargetAtTime(0, ac.currentTime, 0.01); }); stopClean(); }
	function loop() {
		cancelAnimationFrame(raf);
		raf = requestAnimationFrame(function step() {
			if (!P.playing) return;
			var t = P.time(), d = V.duration(VE.P); if (!P.rev && P.stopAt != null && P.stopAt < d) d = P.stopAt;
			if ((!P.rev && t >= d) || (P.rev && t <= 0)) { P.t0 = P.rev ? 0 : d; P.p0 = performance.now(); P.pause(); VE.emit("time", VE.t); return; }
			VE.t = t; sync(); draw(); VE.emit("time", t);
			raf = requestAnimationFrame(step);
		});
	}

	/* ---------- keeping the elements in step ---------- */
	function sync() {
		var t = VE.t, p = VE.flat(VE.P), playing = P.playing && !P.rev, want = {}, now = performance.now();
		if (playing && ac && ac.state !== "running" && ac.state !== "closed" && now - (P.resumeAt || 0) > 1000) { P.resumeAt = now; ac.resume().catch(function () { }); }
		p.clips.forEach(function (c) {
			if (c.type !== "video" && c.type !== "audio") return;
			var tr = V.track(p, c.track); if (!tr) return;
			var visible = c.type === "video" && !tr.hide, audible = VE.hasSound(c) && !tr.mute && !c.mute;
			if (!visible && !audible) return;
			var s0 = c.start - (c.xin || 0), e1 = V.end(c), near = t >= s0 - (playing ? 2.5 : 0.05) && t < e1 + 0.05;
			if (!near) return;
			var e = elFor(c); if (!e) return; want[c.id] = 1;
			var m = VE.media(c.media), active = V.active(c, t), src = V.srcAt(c, Math.max(t, s0));
			if (src < 0) src = 0; if (m && m.dur && src > m.dur - 0.01) src = m.dur - 0.01;
			var jump = playing && active && jumpRate((c.speed || 1) * P.rate);
			if (jump) {   // faster than 16x or slower than 1/16x: no sound, the frame at the playhead is sought again as soon as the last seek is done
				if (!e.el.paused) e.el.pause();
				var jf = (m && m.fps) || 30;
				if (!e.el.seeking && Math.abs(e.el.currentTime - src) > 0.5 / jf) setTime(e, src);
			} else if (playing && active) {
				var pr = Math.max(0.0625, Math.min(16, (c.speed || 1) * P.rate));
				// the speed menu keeps the voice's pitch (J / L shuttle and clip speed do not); 1x counts too, so crossing 1x never flips it mid-play
				var keep = Math.abs(P.rate - P.speed) < 1e-3;
				if (e.el.preservesPitch !== keep) e.el.preservesPitch = keep;
				if (e.el.paused) { e.corr = 0; if (Math.abs(e.el.currentTime - src) > 0.02) setTime(e, src); var pp = e.el.play(); if (pp && pp.catch) pp.catch(function () { }); }
				else {
					// small drift between the element and the timeline clock is evened out by playing 2.5% faster / slower for a moment;
					// only a big gap is fixed with a seek (a seek mid-play gives a visible jump and a gap in the sound)
					var diff = e.el.currentTime - src, ad = Math.abs(diff);
					if (ad > Math.max(1, 0.6 * pr)) { e.corr = 0; setTime(e, src); }
					else if (e.corr ? ad < 0.015 : ad < 0.06) e.corr = 0;
					else e.corr = diff > 0 ? -1 : 1;
					pr = Math.max(0.0625, Math.min(16, pr * (1 + 0.025 * (e.corr || 0))));
				}
				if (Math.abs(e.el.playbackRate - pr) > 1e-3) e.el.playbackRate = pr;
			} else {
				if (!e.el.paused) e.el.pause();
				var fps = (m && m.fps) || 30;
				if (Math.abs(e.el.currentTime - src) > 0.5 / fps && !e.el.seeking) setTime(e, src);
			}
			if (e.gain && ac && (e.ch || "") !== (c.ch || "")) { try { e.gain.disconnect(); } catch (x) { /* ignore */ } e.gain.connect(chanIn(ac, c.ch)); e.ch = c.ch || ""; }
			if (e.gain && ac) { var g = playing && active && !jump && !cleanCovers(c, t) ? V.gainAt(p, c, t) * VE.fxGainAt(c, t + 0.015, p) : 0; if (P.muted) g = 0; e.gain.gain.setTargetAtTime(g, ac.currentTime, 0.012); }
		});
		Object.keys(els).forEach(function (k) { if (!want[k] && now - els[k].used > 4000) release(k); else if (!want[k]) { els[k].el.pause(); if (els[k].gain && ac) els[k].gain.gain.setTargetAtTime(0, ac.currentTime, 0.01); } });
		cleanNodes.forEach(function (n) { var c = V.clip(p, n.id); if (!c || !ac) return; n.gain.gain.setTargetAtTime(P.muted ? 0 : V.gainAt(p, c, t) * VE.fxGainAt(c, t + 0.015, p), ac.currentTime, 0.012); });
	}
	P.sync = sync;
	P.seeking = function () { return Object.keys(els).some(function (k) { return els[k].el.seeking; }); };
	// the noise-removed copy plays instead of the clip's own sound only where it exists (a clip trimmed wider than the cleaned part plays the
	// original outside it) and only once its source is really scheduled (while it is being restarted the original keeps playing: never silence)
	function cleanCovers(c, t) {
		if (!c.clean || !c.clean.key) return false;
		var cp = VE.cleanCache[c.clean.key]; if (!cp) return false;
		if (!cleanNodes.some(function (n) { return n.id === c.id; })) return false;
		var s = V.srcAt(c, t); return s >= cp.start - 0.01 && s < cp.start + cp.ch[0].length / cp.rate - 0.03;
	}
	// noise-removed sound: AudioBuffer sources scheduled from the playhead
	var cleanGen = 0;
	async function scheduleClean() {
		stopClean();
		var gen = ++cleanGen, p = VE.flat(VE.P), t = VE.t, a = audio(); if (!a) return;
		var list = p.clips.filter(function (c) { return c.clean && c.clean.key && VE.hasSound(c) && V.end(c) > t; });
		for (var j = 0; j < list.length; j++) {
			var c = list[j], cp = await VE.cleanPcm(c.clean.key); if (gen !== cleanGen || !P.playing || P.rev) return; if (!cp) continue;
			if (jumpRate((c.speed || 1) * P.rate)) continue;   // jump mode plays no sound
			var dur = cp.ch[0].length / cp.rate, long = dur > LONG;
			var now = P.time(), from = Math.max(now, c.start - (c.xin || 0)), src = V.srcAt(c, from), off = src - cp.start;
			if (off < 0) { from += -off / (c.speed || 1); off = 0; }
			var len = (V.end(c) - from) * (c.speed || 1); if (len <= 0 || off >= dur) continue;
			var keepPitch = Math.abs(P.rate - 1) > 1e-3 && Math.abs(P.rate - P.speed) < 1e-3 && window.HTMLMediaElement;
			if (long) { if (keepPitch) cleanElChain(a, c, cp, from, now, off, len); else cleanChain(a, c, cp, from, now, off, len); continue; }
			var buf = cleanBufs[c.clean.key];
			if (!buf) { buf = a.createBuffer(cp.ch.length, cp.ch[0].length, cp.rate); cp.ch.forEach(function (x, k) { buf.copyToChannel(x, k); }); cleanBufs[c.clean.key] = buf; }
			if (keepPitch) { cleanEl(a, c, cp, from, now, off, len); continue; }
			var node = a.createBufferSource(), gain = a.createGain(); node.buffer = buf; node.playbackRate.value = (c.speed || 1) * P.rate; gain.gain.value = 0;
			node.connect(gain).connect(chanIn(a, c.ch));
			node.start(a.currentTime + Math.max(0, (from - now) / P.rate), off, Math.min(len, buf.duration - off));
			cleanNodes.push({ id: c.id, node: node, gain: gain });
		}
		sync();
	}
	// a long noise-removed sound (an hour is 700 MB+ as floats) is never copied into one AudioBuffer: 2-minute buffers are made and queued
	// back to back a little ahead of the playhead (at menu speeds other than 1x its pitch follows the speed: no WAV of an hour either)
	var LONG = 600, SEG = 120;
	function cleanChain(a, c, cp, from, now, off, len) {
		var rate = (c.speed || 1) * P.rate, end = Math.min(off + len, cp.ch[0].length / cp.rate), t0 = a.currentTime + Math.max(0, (from - now) / P.rate), pos = off;
		var gain = a.createGain(); gain.gain.value = 0; gain.connect(chanIn(a, c.ch));
		var e = { id: c.id, gain: gain, nodes: [], timer: 0, dead: false };
		function more() {
			if (e.dead) return;
			while (pos < end - 1e-4 && t0 + (pos - off) / rate < a.currentTime + 2 * SEG / rate) {
				var i0 = Math.round(pos * cp.rate), i1 = Math.min(cp.ch[0].length, Math.round(Math.min(end, pos + SEG) * cp.rate)); if (i1 <= i0) break;
				var b = a.createBuffer(cp.ch.length, i1 - i0, cp.rate); cp.ch.forEach(function (x, k) { b.copyToChannel(x.subarray(i0, i1), k); });
				var nd = a.createBufferSource(); nd.buffer = b; nd.playbackRate.value = rate; nd.connect(gain);
				var when = t0 + (pos - off) / rate; nd.start(Math.max(a.currentTime, when), Math.max(0, a.currentTime - when) * rate);
				nd.onended = (function (x) { return function () { var j = e.nodes.indexOf(x); if (j >= 0) e.nodes.splice(j, 1); }; })(nd);
				e.nodes.push(nd); pos = i1 / cp.rate;
			}
			if (pos < end - 1e-4) e.timer = setTimeout(more, SEG / rate * 400);
		}
		e.node = { stop: function () { e.dead = true; clearTimeout(e.timer); e.nodes.forEach(function (x) { try { x.stop(); } catch (er) { /* ignore */ } }); }, disconnect: function () { e.nodes.forEach(function (x) { try { x.disconnect(); } catch (er) { /* ignore */ } }); e.nodes = []; } };
		more(); cleanNodes.push(e);
	}
	// at a menu speed other than 1x the noise-removed sound plays from an <audio> element (a WAV of it) so the voice keeps its pitch
	var cleanUrls = {};
	function cleanEl(a, c, cp, from, now, off, len) {
		var url = cleanUrls[c.clean.key] || (cleanUrls[c.clean.key] = URL.createObjectURL(new Blob([V.wav16(cp.ch, cp.rate)], { type: "audio/wav" })));
		var el = new Audio(); el.preload = "auto"; el.src = url; fetchNow(el); el.preservesPitch = true; el.playbackRate = Math.max(0.0625, Math.min(16, (c.speed || 1) * P.rate));
		var sn = a.createMediaElementSource(el), gain = a.createGain(); gain.gain.value = 0; sn.connect(gain).connect(chanIn(a, c.ch));
		var timer = setTimeout(function () { el.currentTime = off; var pp = el.play(); if (pp && pp.catch) pp.catch(function () { }); }, Math.max(0, (from - now) / P.rate * 1000));
		cleanNodes.push({ id: c.id, gain: gain, el: el, cs: c.speed || 1, node: { stop: function () { clearTimeout(timer); el.pause(); el.removeAttribute("src"); }, disconnect: function () { sn.disconnect(); } } });
		void len;
	}
	// a long noise-removed sound at a menu speed other than 1x: <audio> elements (they keep the pitch) on 3-minute WAV pieces made as they
	// are needed, one after the other (an AudioBufferSource would play it as a chipmunk at 2x). The next piece is ready before the current ends.
	var ELSEG = 180;
	function cleanElChain(a, c, cp, from, now, off, len) {
		var cs = c.speed || 1, rate = Math.max(0.0625, Math.min(16, cs * P.rate)), dur = cp.ch[0].length / cp.rate, end = Math.min(off + len, dur);
		var gain = a.createGain(); gain.gain.value = 0; gain.connect(chanIn(a, c.ch));
		var e = { id: c.id, gain: gain, cs: cs, segs: [], dead: false, timer: 0 };
		function make(k) {
			var s0 = k * ELSEG, s1 = Math.min(dur, s0 + ELSEG), i0 = Math.round(s0 * cp.rate), i1 = Math.round(s1 * cp.rate);
			var url = URL.createObjectURL(new Blob([V.wav16(cp.ch.map(function (x) { return x.subarray(i0, i1); }), cp.rate)], { type: "audio/wav" }));
			var el = new Audio(); el.preload = "auto"; el.src = url; fetchNow(el); el.preservesPitch = true; el.mozPreservesPitch = true; el.webkitPreservesPitch = true; el.playbackRate = rate;
			var sn = a.createMediaElementSource(el); sn.connect(gain);
			var sg = { k: k, s0: s0, s1: s1, el: el, sn: sn, url: url };
			el.addEventListener("ended", function () { if (e.dead) return; var nx = e.segs.filter(function (q) { return q.k === k + 1; })[0]; if (nx && nx.s0 < end - 1e-3) { nx.el.currentTime = 0; play(nx); } drop(sg); });
			e.segs.push(sg); return sg;
		}
		function play(sg) { var pp = sg.el.play(); if (pp && pp.catch) pp.catch(function () { }); }
		function drop(sg) { try { sg.el.pause(); sg.sn.disconnect(); } catch (x) { /* ignore */ } sg.el.removeAttribute("src"); URL.revokeObjectURL(sg.url); e.segs = e.segs.filter(function (q) { return q !== sg; }); }
		// keep the following piece made and loaded while the current one plays
		function ahead() {
			if (e.dead) return;
			var cur = e.segs[0]; if (cur && !e.segs.some(function (q) { return q.k === cur.k + 1; }) && cur.s1 < end - 1e-3 && cur.el.currentTime > (cur.s1 - cur.s0) - 60 * rate) make(cur.k + 1);
			e.timer = setTimeout(ahead, 1000);
		}
		var first = make(Math.floor(off / ELSEG));
		var startT = setTimeout(function () { if (e.dead) return; first.el.currentTime = off - first.s0; play(first); ahead(); }, Math.max(0, (from - now) / P.rate * 1000));
		e.setRate = function (r) { rate = r; e.segs.forEach(function (q) { q.el.playbackRate = r; }); };
		e.node = { stop: function () { e.dead = true; clearTimeout(startT); clearTimeout(e.timer); e.segs.slice().forEach(drop); }, disconnect: function () { } };
		cleanNodes.push(e);
		void len;
	}
	function stopClean() { cleanGen++; cleanNodes.forEach(function (n) { try { n.node.stop(); n.node.disconnect(); n.gain.disconnect(); } catch (e) { /* ignore */ } }); cleanNodes = []; }
	P.forgetClean = function (key) { delete cleanBufs[key]; if (cleanUrls[key]) { URL.revokeObjectURL(cleanUrls[key]); delete cleanUrls[key]; } };

	/* ---------- drawing: the frame on a zoomable, movable pasteboard ---------- */
	// The canvas covers the whole stage. view = { k (canvas px per frame px), ox, oy (frame origin in canvas px) }; fit = keep the frame
	// fitted with a margin. Parts of clips that hang outside the frame are drawn on the pasteboard, dimmed, so it is obvious what is cut off.
	function source(c) {
		var m = VE.media(c.media); if (!m) return null;
		if (m.kind === "image") return m.bitmap ? { img: m.bitmap, w: m.w, h: m.h } : null;
		var e = els[c.id], fc = frames[c.id];
		// while a video element seeks (frame steps, a jump, the start of playback) it has no picture for a moment: show the last
		// frame it gave instead of a black flash
		if (!e || e.el.readyState < 2 || e.el.seeking || e.fresh === false) return fc && fc.media === c.media ? { img: fc.cv, w: m.w, h: m.h } : P.lastFrame(c);
		keepFrame(c, e.el);
		return { img: e.el, w: m.w, h: m.h };
	}
	var frames = {};
	function keepFrame(c, el) {
		var fc = frames[c.id], now = performance.now(), w = el.videoWidth, h = el.videoHeight; if (!w || !h) return;
		if (fc && fc.media === c.media && fc.at === el.currentTime) return;
		if (fc && P.playing && now - fc.t < 300) return;   // while playing a copy now and then is enough (a seek during playback is rare)
		if (!fc || fc.media !== c.media) { fc = frames[c.id] = { cv: document.createElement("canvas"), media: c.media }; }
		if (fc.cv.width !== w || fc.cv.height !== h) { fc.cv.width = w; fc.cv.height = h; }
		try { fc.cv.getContext("2d").drawImage(el, 0, 0, w, h); fc.at = el.currentTime; fc.t = now; } catch (x) { /* not ready */ }
	}
	P.lastFrame = function () { return null; };
	var VKEY = "mes-video-editor:view", VS = { guides: false, dim: true, bar: true };
	try { Object.assign(VS, JSON.parse(localStorage.getItem(VKEY)) || {}); } catch (e) { /* ignore */ }
	function saveVS() { try { localStorage.setItem(VKEY, JSON.stringify({ guides: VS.guides, dim: VS.dim, bar: VS.bar })); } catch (e) { /* ignore */ } }
	var guides = null, view = { k: 1, ox: 0, oy: 0 }, isFit = true, fitClear = false, dpr = 1, pattern = null, pick = null;
	P.view = function () { return { k: view.k, ox: view.ox, oy: view.oy, fit: isFit && !fitClear, fitClear: isFit && fitClear, dpr: dpr, pct: Math.round(view.k / dpr * 1000) / 10 }; };
	function draw() { needDraw = true; if (!P.playing) requestAnimationFrame(paint); else paint(); }
	P.draw = draw;
	function pasteboard() {
		if (pattern && pattern.d === dpr) return pattern.p;
		var s = Math.round(10 * dpr), t = document.createElement("canvas"); t.width = t.height = s * 2; var g = t.getContext("2d");
		g.fillStyle = "#14181f"; g.fillRect(0, 0, s * 2, s * 2); g.fillStyle = "#1b2029"; g.fillRect(0, 0, s, s); g.fillRect(s, s, s, s);
		pattern = { d: dpr, p: ctx.createPattern(t, "repeat") }; return pattern.p;
	}
	// the 4 corners of a clip's rectangle (frame px), turned by its rotation, in canvas px
	function corners(r) {
		var cx = r.dx + r.dw / 2, cy = r.dy + r.dh / 2;
		return [[r.dx, r.dy], [r.dx + r.dw, r.dy], [r.dx + r.dw, r.dy + r.dh], [r.dx, r.dy + r.dh]].map(function (q) { var p = V.rotPt(q[0], q[1], cx, cy, r.rot || 0); return { x: view.ox + p.x * view.k, y: view.oy + p.y * view.k }; });
	}
	// middle of the left and right edges of a title: drag to set the width where its lines wrap
	// white pill handles: titles = left / right (where lines wrap); shapes = left / right (width or length) and top / bottom (height)
	function sideHandles(r, c) {
		var cx = r.dx + r.dw / 2, cy = r.dy + r.dh / 2, k = c && c.type === "shape" ? c.shape.k : null, q = [];
		if (k !== "badge") q.push([r.dx, cy, "w", 4], [r.dx + r.dw, cy, "w", 5]);
		if (c && c.type === "text") q.push([cx, r.dy, "h", 6], [cx, r.dy + r.dh, "h", 7]);   // titles: top / bottom = box height
		if (k && k !== "arrow" && k !== "line" && k !== "badge") q.push([cx, r.dy, "h", 6], [cx, r.dy + r.dh, "h", 7]);
		return q.map(function (s) { var p = V.rotPt(s[0], s[1], cx, cy, r.rot || 0); return { x: view.ox + p.x * view.k, y: view.oy + p.y * view.k, ax: s[2], ci: s[3] }; });
	}
	function hasSides(c) { return c && (c.type === "text" || c.type === "shape"); }
	function rotHandle(r) { var cx = r.dx + r.dw / 2, cy = r.dy + r.dh / 2, p = V.rotPt(cx, r.dy - 28 * dpr / view.k, cx, cy, r.rot || 0); return { x: view.ox + p.x * view.k, y: view.oy + p.y * view.k }; }
	function paint() {
		if (!needDraw) return; needDraw = false;
		var CW = cv.width, CH = cv.height, PW = VE.P.w, PH = VE.P.h, k = view.k, fx = view.ox, fy = view.oy, fw = PW * k, fh = PH * k;
		ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = pasteboard(); ctx.fillRect(0, 0, CW, CH);
		ctx.setTransform(k, 0, 0, k, fx, fy); ctx.imageSmoothingQuality = k < 0.6 ? "medium" : "high";
		VE.draw(ctx, PW, PH, VE.t, source);
		if (ed) place();
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		// dim everything outside the frame: what hangs over the edge is still visible, but clearly not in the video
		ctx.save(); ctx.beginPath(); ctx.rect(0, 0, CW, CH); ctx.rect(fx, fy, fw, fh); ctx.fillStyle = VS.dim ? "rgba(6,8,12,0.66)" : "rgba(6,8,12,0.25)"; ctx.fill("evenodd");
		// frame edge: a thin light line with a dark line outside it, so it shows on any picture
		ctx.lineWidth = Math.max(1, dpr); ctx.strokeStyle = "rgba(0,0,0,0.85)"; ctx.strokeRect(Math.round(fx) - 1.5 * dpr, Math.round(fy) - 1.5 * dpr, Math.round(fw) + 3 * dpr, Math.round(fh) + 3 * dpr);
		ctx.strokeStyle = "rgba(226,232,240,0.85)"; ctx.strokeRect(Math.round(fx) - 0.5 * dpr, Math.round(fy) - 0.5 * dpr, Math.round(fw) + dpr, Math.round(fh) + dpr);
		if (VS.guides) {
			// every guide line is drawn twice: a wide dark line under a thinner bright one, so it shows on white slides and dark video alike
			var gl = function (draw, col, w) { ctx.lineWidth = (w + 2) * dpr; ctx.strokeStyle = "rgba(0,0,0,0.7)"; ctx.beginPath(); draw(); ctx.stroke(); ctx.lineWidth = w * dpr; ctx.strokeStyle = col; ctx.beginPath(); draw(); ctx.stroke(); };
			ctx.setLineDash([8 * dpr, 5 * dpr]);
			[[0.05, "#facc15"], [0.1, "#38bdf8"]].forEach(function (q) { gl(function () { ctx.rect(fx + fw * q[0], fy + fh * q[0], fw * (1 - 2 * q[0]), fh * (1 - 2 * q[0])); }, q[1], 1.5); });
			ctx.setLineDash([]);
			var mx = fx + fw / 2, my = fy + fh / 2, a = 14 * dpr;
			gl(function () { for (var g = 1; g < 3; g++) { ctx.moveTo(fx + fw * g / 3, fy); ctx.lineTo(fx + fw * g / 3, fy + fh); ctx.moveTo(fx, fy + fh * g / 3); ctx.lineTo(fx + fw, fy + fh * g / 3); } }, "rgba(255,255,255,0.55)", 1);
			gl(function () { ctx.moveTo(mx - a, my); ctx.lineTo(mx + a, my); ctx.moveTo(mx, my - a); ctx.lineTo(mx, my + a); }, "#ffffff", 1.5);
			ctx.font = "700 " + Math.round(11 * dpr) + "px Arial, sans-serif"; ctx.textBaseline = "top";
			[["action safe 90%", "#facc15", 0.05], ["title safe 80%", "#38bdf8", 0.1]].forEach(function (q) { var tx = fx + fw * q[2] + 4 * dpr, ty = fy + fh * q[2] + 4 * dpr, tw = ctx.measureText(q[0]).width; ctx.fillStyle = "rgba(2,6,23,0.8)"; ctx.fillRect(tx - 3 * dpr, ty - 2 * dpr, tw + 6 * dpr, 15 * dpr); ctx.fillStyle = q[1]; ctx.fillText(q[0], tx, ty); });
		}
		ctx.restore();
		if (guides && drag && drag.mode !== "turn") {   // snap guide lines across the whole stage
			ctx.save(); ctx.strokeStyle = "#f472b6"; ctx.lineWidth = Math.max(1, dpr); ctx.setLineDash([]); ctx.beginPath();
			if (guides.x != null) { var gxp = Math.round(fx + guides.x * k) + 0.5; ctx.moveTo(gxp, 0); ctx.lineTo(gxp, CH); }
			if (guides.y != null) { var gyp = Math.round(fy + guides.y * k) + 0.5; ctx.moveTo(0, gyp); ctx.lineTo(CW, gyp); }
			ctx.stroke(); ctx.restore();
		}
		// selection frame (turned with the clip), corner handles and the turn handle
		var sel = VE.selected().filter(function (c) { return c.type !== "audio" && V.active(c, VE.t); });
		if (sel.length && !P.playing && !pick) {
			var c = sel[0], r = VE.rectOf(ctx, c, PW, PH);
			if (r) {
				var cs = corners(r), rh = rotHandle(r), top = { x: (cs[0].x + cs[1].x) / 2, y: (cs[0].y + cs[1].y) / 2 }, hs = 6 * dpr;
				ctx.save(); ctx.lineWidth = 2 * dpr; ctx.strokeStyle = "#38bdf8"; ctx.setLineDash([6 * dpr, 4 * dpr]);
				ctx.beginPath(); cs.forEach(function (q, i) { if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
				ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(rh.x, rh.y); ctx.stroke();
				ctx.fillStyle = "#38bdf8"; cs.forEach(function (q) { ctx.fillRect(q.x - hs, q.y - hs, hs * 2, hs * 2); });
				ctx.beginPath(); ctx.arc(rh.x, rh.y, hs, 0, Math.PI * 2); ctx.fillStyle = "#0c4a6e"; ctx.fill(); ctx.stroke();
				if (hasSides(c)) sideHandles(r, c).forEach(function (q) { ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(((r.rot || 0) + (q.ax === "h" ? 90 : 0)) * Math.PI / 180); ctx.fillStyle = "#f8fafc"; ctx.strokeStyle = "#0284c7"; ctx.lineWidth = 1.5 * dpr; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(-3.5 * dpr, -11 * dpr, 7 * dpr, 22 * dpr, 3.5 * dpr); else ctx.rect(-3.5 * dpr, -11 * dpr, 7 * dpr, 22 * dpr); ctx.fill(); ctx.stroke(); ctx.restore(); });
				if (drag && drag.mode === "wrap" && drag.c === c && c.type === "text") { var T0 = c.text, lab = drag.ax === "h" ? (T0.boxH > 0 ? "Box height " + Math.round(T0.boxH * 100) + "%" : "Box fits the text") : T0.wrap > 0 ? "Box width " + Math.round(T0.wrap * 100) + "% · lines wrap" : "No wrapping"; ctx.font = "700 " + Math.round(11 * dpr) + "px Arial, sans-serif"; ctx.textBaseline = "bottom"; var lw2 = ctx.measureText(lab).width, lx = (cs[0].x + cs[1].x) / 2 - lw2 / 2, ly = Math.min(cs[0].y, cs[1].y) - 34 * dpr; ctx.fillStyle = "rgba(2,6,23,0.85)"; ctx.fillRect(lx - 5 * dpr, ly - 15 * dpr, lw2 + 10 * dpr, 18 * dpr); ctx.fillStyle = "#e0f2fe"; ctx.fillText(lab, lx, ly); }
				var rel = VE.t - c.start, run = c.anims && V.animRunning(c, rel, 0.5 / VE.P.fps), own = c.anims && !run && V.animEndingAt(c, rel, 0.5 / VE.P.fps);
				if (run || own) { ctx.font = "700 " + Math.round(11 * dpr) + "px Arial, sans-serif"; ctx.textBaseline = "bottom"; var tx = run ? "Inside an animation: move the playhead to its start or end to change it" : "At the end of \u201c" + V.animName(own) + "\u201d: moving it sets where the animation ends"; var tw = ctx.measureText(tx).width; var bx = 10 * dpr, by = CH - 8 * dpr; /* bottom left of the stage, clear of the zoom bar */ ctx.fillStyle = "rgba(2,6,23,0.85)"; ctx.fillRect(bx - 4 * dpr, by - 15 * dpr, tw + 8 * dpr, 17 * dpr); ctx.fillStyle = run ? "#fca5a5" : "#fde68a"; ctx.fillText(tx, bx, by); }
				ctx.restore();
			}
		}
		if (pick) {
			ctx.save(); ctx.fillStyle = "rgba(2,6,23,0.35)"; ctx.fillRect(fx, fy, fw, fh);
			if (pick.r) { var R = pick.r; ctx.clearRect(0, 0, 0, 0); ctx.strokeStyle = "#facc15"; ctx.lineWidth = 2 * dpr; ctx.setLineDash([8 * dpr, 5 * dpr]); ctx.strokeRect(fx + R.x * k, fy + R.y * k, R.w * k, R.h * k); }
			ctx.font = "700 " + Math.round(13 * dpr) + "px Arial, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "top"; var msg = "Drag a box over the part to zoom to · Esc cancels", mw = ctx.measureText(msg).width;
			ctx.fillStyle = "rgba(2,6,23,0.85)"; ctx.fillRect(CW / 2 - mw / 2 - 8 * dpr, 8 * dpr, mw + 16 * dpr, 22 * dpr); ctx.fillStyle = "#fde68a"; ctx.fillText(msg, CW / 2, 12 * dpr); ctx.restore();
		}
		if (P.marking && !pick) {
			ctx.save(); ctx.font = "700 " + Math.round(13 * dpr) + "px Arial, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "top";
			var mmsg = "Marking clicks: click where the cursor clicks (play and click along) · Esc stops", mmw = ctx.measureText(mmsg).width;
			ctx.fillStyle = "rgba(2,6,23,0.85)"; ctx.fillRect(CW / 2 - mmw / 2 - 8 * dpr, 8 * dpr, mmw + 16 * dpr, 22 * dpr); ctx.fillStyle = "#fde68a"; ctx.fillText(mmsg, CW / 2, 12 * dpr); ctx.restore();
		}
		if (!VE.P.clips.length) {
			ctx.save(); ctx.fillStyle = "#94a3b8"; ctx.font = Math.round(Math.min(fh / 18, 22 * dpr)) + "px Arial, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
			ctx.fillText("Add videos, sound or pictures, then drag them onto the timeline", fx + fw / 2, fy + fh / 2); ctx.restore();
		}
		VE.emit("view");
	}
	// the canvas covers the stage; the frame is fitted (with a margin) or kept where it was, zoomed
	function fit() {
		var bw = Math.max(2, wrap.clientWidth || 640), bh = Math.max(2, wrap.clientHeight || 360), d = Math.min(2, window.devicePixelRatio || 1);
		var pw = Math.round(bw * d), ph = Math.round(bh * d), ow = cv.width, oh = cv.height;
		var cxF = ow ? (ow / 2 - view.ox) / view.k : 0, cyF = oh ? (oh / 2 - view.oy) / view.k : 0;
		cv.style.width = bw + "px"; cv.style.height = bh + "px";
		if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
		if (isFit || !ow) {
			// "Fit clear" keeps the frame below the zoom bar; both fits keep it above the transport bar docked at the bottom of the stage (Fill window); a moved bar may cover it
			var m = Math.round(14 * d), top = Math.max(m, fitClear ? clearTop() * d : 0), bot = Math.max(m, clearBottom() * d);
			view = V.viewFit(pw, Math.max(2 * m + 2, ph - top - bot + 2 * m), VE.P.w, VE.P.h, m); view.oy += top - m;
		}
		else { view.k = view.k / dpr * d; view.ox = pw / 2 - cxF * view.k; view.oy = ph / 2 - cyF * view.k; }
		dpr = d; draw();
	}
	P.fit = fit;
	P.rect = function () { return { x: view.ox, y: view.oy, w: VE.P.w * view.k, h: VE.P.h * view.k }; };   // where the frame is on the preview's canvas
	if (window.ResizeObserver) { var ro = new ResizeObserver(function () { fit(); }); ro.observe(wrap); var tb = wrap.parentNode && wrap.parentNode.querySelector(".vd-transport"); if (tb) ro.observe(tb); } else window.addEventListener("resize", fit);
	// how far down the zoom bar reaches inside the stage (CSS px)
	function clearTop() { var bar = document.getElementById("vd-vz"); if (!bar || bar.offsetParent === null) return 0; var a = bar.getBoundingClientRect(), b = wrap.getBoundingClientRect(); return Math.max(0, a.bottom - b.top + 6); }
	// how far a bar floating over the bottom of the stage (the Fill window transport) reaches up into it (CSS px)
	// a bar the person has moved (.is-float) may sit on top of the picture: only the bar docked at the bottom keeps the frame clear of it
	function clearBottom() { var bar = wrap.parentNode && wrap.parentNode.querySelector(".vd-transport"); if (!bar || bar.offsetParent === null || bar.classList.contains("is-float") || getComputedStyle(bar).position !== "absolute") return 0; var a = bar.getBoundingClientRect(), b = wrap.getBoundingClientRect(); return Math.max(0, b.bottom - a.top + 6); }
	P.zoomFit = function (clear) { isFit = true; fitClear = !!clear; fit(); };
	P.barShown = function (on) { if (on != null) { VS.bar = !!on; saveVS(); if (isFit && fitClear) requestAnimationFrame(fit); } return VS.bar !== false; };
	// zoom to pct (100 = one frame pixel per screen pixel) around a stage point (canvas px; default the middle)
	P.zoomTo = function (pct, px, py) {
		var k2 = V.clamp(pct / 100 * dpr, 0.02, 40); isFit = false;
		view = V.viewZoomAt(view, k2, px == null ? cv.width / 2 : px, py == null ? cv.height / 2 : py); draw();
	};
	P.zoomStep = function (dir, px, py) {
		var cur = view.k / dpr, L = V.ZOOM_STEPS, n = dir > 0 ? L.filter(function (z) { return z > cur * 1.01; })[0] : L.filter(function (z) { return z < cur / 1.01; }).pop();
		if (n) P.zoomTo(n * 100, px, py);
	};
	P.guides = function (on) { if (on != null) { VS.guides = !!on; saveVS(); draw(); } return VS.guides; };
	P.dimOutside = function (on) { if (on != null) { VS.dim = !!on; saveVS(); draw(); } return VS.dim; };
	// zoom-n-pan: let the person draw a box of the frame's shape on the preview; cb(rect in frame px) or cb(null) when cancelled
	P.pickRect = function (cb) { if (P.playing) P.pause(); pick = { cb: cb, r: null }; cv.style.cursor = "crosshair"; draw(); };
	P.picking = function () { return !!pick; };
	/* "mark clicks": while on, a click on the preview over the clip adds a click (for its ripple and the auto zoom) at the playhead, at that
	   spot of its picture. Works while playing too, so a person can click along with the video. P.marking = the clip id */
	P.marking = null;
	P.setMarking = function (id) { P.marking = id || null; cv.style.cursor = P.marking ? "crosshair" : ""; draw(); VE.emit("marking"); };
	function markAt(pt) {
		var c = V.clip(VE.P, P.marking); if (!c || !V.active(c, VE.t)) { VE.emit("notice", c ? "Move the playhead onto the clip to mark its clicks." : "That clip is gone."); if (!c) P.setMarking(null); return true; }
		var m = VE.media(c.media), r = m && VE.rectOf(ctx, c, VE.P.w, VE.P.h); if (!r) return true;
		var q = V.frameToMedia(r, pt.x, pt.y, m.w, m.h, r.rot);
		if (q.x < 0 || q.y < 0 || q.x > 1 || q.y > 1) { VE.emit("notice", "Click on the clip's picture."); return true; }
		c.mk = (c.mk || []).concat([[Math.round(V.srcAt(c, VE.t) * 1000), Math.round(q.x * V.CUR_K), Math.round(q.y * V.CUR_K)]]).sort(function (a, b) { return a[0] - b[0]; });
		VE.commit("Mark a click"); draw();
		return true;
	}
	P.cancelPick = function () { if (!pick) return; var cb = pick.cb; pick = null; cv.style.cursor = ""; draw(); cb(null); };

	/* ---------- pointer: move / resize / turn clips, pan (middle button, Space, empty pasteboard, two fingers), pinch and Ctrl+wheel zoom ---------- */
	var drag = null, touches = {}, pinch = null;
	function canvasPt(e) { var b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) * cv.width / Math.max(1, b.width), y: (e.clientY - b.top) * cv.height / Math.max(1, b.height) }; }
	function toFrame(e) { var q = canvasPt(e); return { x: (q.x - view.ox) / view.k, y: (q.y - view.oy) / view.k, cx: q.x, cy: q.y }; }
	// is frame point pt inside clip rect r (turned about its centre)?
	function inside(r, pt) { var p = V.rotPt(pt.x, pt.y, r.dx + r.dw / 2, r.dy + r.dh / 2, -(r.rot || 0)); return V.hit(r, p.x, p.y); }
	P.hover = false; P.space = null;
	wrap.addEventListener("pointerenter", function () { P.hover = true; }); wrap.addEventListener("pointerleave", function () { P.hover = false; });
	P.spaceDown = function () { if (!P.space) { P.space = { used: false }; cv.style.cursor = "grab"; } };
	// Space is watched here too (capture phase, whatever has the keyboard focus, except while typing), so Space + drag always pans,
	// even over a clip, while playing, or with a button / time box focused
	var spaceHeld = false;
	function typing(t) { return t && (/^(TEXTAREA|SELECT)$/.test(t.tagName) || (t.tagName === "INPUT" && !/^(checkbox|radio|range|button)$/i.test(t.type)) || t.isContentEditable); }
	window.addEventListener("keydown", function (e) { if (e.key === " " && !typing(e.target)) spaceHeld = true; }, true);
	window.addEventListener("keyup", function (e) { if (e.key === " ") spaceHeld = false; }, true);
	window.addEventListener("blur", function () { spaceHeld = false; });
	// hand tool: every drag in the preview moves the view (the zoom bar's ✋ button, key H)
	P.hand = false;
	P.setHand = function (on) { P.hand = !!on; cv.style.cursor = P.hand ? "grab" : ""; VE.emit("view"); };
	document.addEventListener("keyup", function (e) { if (e.key !== " " || !P.space) return; var used = P.space.used; P.space = null; cv.style.cursor = ""; if (!used) P.toggle(); });
	function startPan(e) { drag = { pan: true, x: e.clientX, y: e.clientY, ox: view.ox, oy: view.oy }; isFit = false; fitClear = false; cv.style.cursor = "grabbing"; cv.setPointerCapture(e.pointerId); e.preventDefault(); }
	cv.addEventListener("pointerdown", function (e) {
		if (e.pointerType === "touch") { touches[e.pointerId] = canvasPt(e); var ids = Object.keys(touches); if (ids.length === 2) { if (drag && drag.c && drag.moved) VE.commit(drag.mode === "corner" ? "Resize" : "Move"); drag = null; var a = touches[ids[0]], b = touches[ids[1]]; pinch = { d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, v: Object.assign({}, view) }; isFit = false; cv.setPointerCapture(e.pointerId); e.preventDefault(); return; } }
		if (e.button === 1 || ((P.space || spaceHeld || P.hand) && e.button === 0)) { if (P.space) P.space.used = true; startPan(e); return; }
		if (e.button > 0) return;
		var pt = toFrame(e);
		if (pick) { pick.p0 = pt; pick.r = null; cv.setPointerCapture(e.pointerId); e.preventDefault(); return; }
		if (P.marking && markAt(pt)) { e.preventDefault(); return; }
		if (P.playing) P.pause();
		var PW = VE.P.w, PH = VE.P.h, L = V.layersAt(VE.P, VE.t), hitC = null, mode = "move", ci = 0, sel = VE.selected()[0], tol = 9 * dpr;
		if (sel && sel.type !== "audio" && V.active(sel, VE.t)) {
			var r0 = VE.rectOf(ctx, sel, PW, PH);
			if (r0) {
				var rh = rotHandle(r0); if (Math.hypot(pt.cx - rh.x, pt.cy - rh.y) < tol * 1.4) { hitC = sel; mode = "turn"; }
				if (!hitC) corners(r0).forEach(function (q, i) { if (Math.abs(pt.cx - q.x) < tol && Math.abs(pt.cy - q.y) < tol) { hitC = sel; mode = "corner"; ci = i; } });
				var sideAx = null; if (!hitC && hasSides(sel)) sideHandles(r0, sel).forEach(function (q) { if (!hitC && Math.abs(pt.cx - q.x) < tol * 1.8 && Math.abs(pt.cy - q.y) < tol * 1.8) { hitC = sel; mode = "wrap"; sideAx = q.ax; ci = q.ci; } });
			}
		}
		if (!hitC) for (var j = L.length - 1; j >= 0; j--) { var c = L[j].clip, tr = V.track(VE.P, c.track); if (tr && tr.lock) continue; var r = VE.rectOf(ctx, c, PW, PH, L[j].pos); if (r && inside(r, pt)) { hitC = c; break; } }
		if (!hitC) {
			VE.sel = []; VE.emit("select"); draw();
			if (pt.x < 0 || pt.y < 0 || pt.x > PW || pt.y > PH || !isFit) startPan(e);   // drag the empty pasteboard (or a zoomed view) to move it
			return;
		}
		if (VE.sel.indexOf(hitC.id) < 0) { VE.sel = e.altKey ? [hitC.id] : V.withGroup(VE.P, [hitC.id]); VE.emit("select"); }
		var rel = VE.t - hitC.start, fpsTol = 0.5 / VE.P.fps;
		if (hitC.anims && V.animRunning(hitC, rel, fpsTol)) { VE.emit("notice", "The playhead is inside an animation. Move it to the animation's start or end (double-click its arrow on the timeline) to move the clip there."); draw(); return; }
		var pos = V.posAt(hitC, VE.t), cxp = pos.x * PW, cyp = pos.y * PH;
		drag = { c: hitC, mode: mode, rel: rel, tol: fpsTol, x0: pos.x, y0: pos.y, s0: pos.scale, r0: pos.rot, p0: pt, a0: Math.atan2(pt.y - cyp, pt.x - cxp), cx: cxp, cy: cyp, moved: false, ax: typeof sideAx === "undefined" ? null : sideAx, th0: r0 && r0.th, dh0: r0 && r0.dh, p0l: r0 ? V.rotPt(pt.x, pt.y, cxp, cyp, -(pos.rot || 0)).y : 0 };
		if (mode === "corner" || mode === "wrap") { var k0 = V.boxCorner(r0, ci); drag.ci = ci; drag.r = r0; drag.gx = k0.x - pt.x; drag.gy = k0.y - pt.y; }   // gx, gy: from the pointer to the exact corner / side
		if (mode !== "turn") {   // snap targets: the frame's edges and middle, and the edges / middles of the other pictures showing now
			var rb = VE.rectOf(ctx, hitC, PW, PH, pos);
			if (rb) { drag.bw = rb.dw; drag.bh = rb.dh; drag.bx = rb.dx + rb.dw / 2 - cxp; drag.by = rb.dy + rb.dh / 2 - cyp; }
			drag.tx = [0, PW / 2, PW]; drag.ty = [0, PH / 2, PH];
			// the rest of its group showing now moves by the same amount (Alt: just this clip)
			drag.mates = e.altKey || mode !== "move" ? [] : V.groupOf(VE.P, hitC).filter(function (m) { var tr = V.track(VE.P, m.track); return m !== hitC && V.active(m, VE.t) && !(tr && tr.lock) && !(m.anims && V.animRunning(m, VE.t - m.start, fpsTol)); }).map(function (m) { var pm = V.posAt(m, VE.t); return { c: m, x0: pm.x, y0: pm.y, rel: VE.t - m.start }; });
			L.forEach(function (l) { if (l.clip === hitC || drag.mates.some(function (q) { return q.c === l.clip; })) return; var ro = VE.rectOf(ctx, l.clip, PW, PH, l.pos); if (!ro || ro.rot) return; drag.tx.push(ro.dx, ro.dx + ro.dw / 2, ro.dx + ro.dw); drag.ty.push(ro.dy, ro.dy + ro.dh / 2, ro.dy + ro.dh); });
		}
		cv.setPointerCapture(e.pointerId); e.preventDefault(); draw();
	});
	// after a side was dragged: move the clip so the side opposite the held one (or the centre) is where it was
	function holdSide(c, rel, tol, ctr) {
		var r1 = VE.rectOf(ctx, c, VE.P.w, VE.P.h, drag.r.pos), at = V.cornerPlace(drag.r, r1, { x: drag.x0, y: drag.y0 }, drag.ci, ctr, VE.P.w, VE.P.h);
		V.setPropAt(c, rel, "x", at.x, tol); V.setPropAt(c, rel, "y", at.y, tol);
	}
	cv.addEventListener("pointermove", function (e) {
		if (e.pointerType === "touch" && touches[e.pointerId]) touches[e.pointerId] = canvasPt(e);
		if (pinch) {
			var ids = Object.keys(touches); if (ids.length < 2) return; var a = touches[ids[0]], b = touches[ids[1]], d = Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
			view = V.viewZoomAt(pinch.v, V.clamp(pinch.v.k * d / pinch.d, 0.02, 40), pinch.m.x, pinch.m.y); view.ox += m.x - pinch.m.x; view.oy += m.y - pinch.m.y; draw(); return;
		}
		if (pick && pick.p0) {
			var q = toFrame(e), W = VE.P.w, H = VE.P.h, w = Math.max(Math.abs(q.x - pick.p0.x), Math.abs(q.y - pick.p0.y) * W / H);
			pick.r = V.frameRect(Math.min(q.x, pick.p0.x) + Math.abs(q.x - pick.p0.x) / 2, Math.min(q.y, pick.p0.y) + Math.abs(q.y - pick.p0.y) / 2, Math.max(8, w), W, H); draw(); return;
		}
		if (!drag) { if (!pick) cv.style.cursor = P.space || spaceHeld || P.hand ? "grab" : ""; return; }
		if (drag.pan) { var b2 = cv.getBoundingClientRect(), sx = cv.width / Math.max(1, b2.width); view.ox = drag.ox + (e.clientX - drag.x) * sx; view.oy = drag.oy + (e.clientY - drag.y) * sx; draw(); return; }
		var pt = toFrame(e), c = drag.c, rel = drag.rel, tol = drag.tol; drag.moved = true;
		if (drag.mode === "wrap" && c.type === "shape") {
			// the opposite side stays put (Shift: both sides move); the held side snaps like a corner does
			var S = c.shape, scs = Math.max(0.01, drag.s0 || 1), snapS = (VE.tl.snap !== false) !== !!e.altKey;
			var rs1 = V.cornerScale(drag.r, 1, drag.ci, { x: pt.x + drag.gx, y: pt.y + drag.gy }, !!e.shiftKey, snapS ? { tx: drag.tx, ty: drag.ty, th: 7 * dpr / view.k } : null);
			if (drag.ax === "h") S.h = V.clamp(Math.round(drag.r.dh * rs1.f / (VE.P.h * scs) * 1e5) / 1e5, 0.005, 4);
			else S.w = V.clamp(Math.round(drag.r.dw * rs1.f / (VE.P.w * scs) * 1e5) / 1e5, 0.005, 4);
			guides = rs1.gx != null || rs1.gy != null ? { x: rs1.gx, y: rs1.gy } : null;
			holdSide(c, rel, tol, !!e.shiftKey);
			VE.emit("live"); draw(); return;
		}
		if (drag.mode === "wrap") {
			var T = c.text, pp = V.rotPt(pt.x, pt.y, drag.cx, drag.cy, -(drag.r0 || 0)), sc = Math.max(0.01, drag.s0 || 1);
			if (drag.ax === "h") {
				// box height: dragging back inside the text makes it fit the text again (boxH 0)
				// the opposite edge stays where it is (the box's centre moves by half the change); Shift: both edges move, the centre stays
				var top = drag.p0l < drag.cy, opp = drag.cy + (top ? 1 : -1) * drag.dh0 / 2, edge = top ? Math.min(pp.y, opp - 4) : Math.max(pp.y, opp + 4);
				var bothH = !!e.shiftKey, hh = (bothH ? 2 * Math.abs(pp.y - drag.cy) : Math.abs(edge - opp)) / (VE.P.h * sc), need = (drag.th0 || 0) / (VE.P.h * sc);
				T.boxH = hh <= need + 0.01 ? 0 : V.clamp(Math.round(hh * 1000) / 1000, 0.02, 4);
				var realH = Math.max(drag.th0 || 0, T.boxH * VE.P.h * sc), mid = opp + (top ? -1 : 1) * realH / 2, d = bothH ? 0 : mid - drag.cy, rr = (drag.r0 || 0) * Math.PI / 180;
				V.setPropAt(c, rel, "x", Math.round((drag.x0 - d * Math.sin(rr) / VE.P.w) * 10000) / 10000, tol); V.setPropAt(c, rel, "y", Math.round((drag.y0 + d * Math.cos(rr) / VE.P.h) * 10000) / 10000, tol);
				VE.emit("live"); draw(); return;
			}
			// width: the opposite side stays put (Shift: both sides move). Rounded up, so a title that just fits does not wrap; no snapping,
			// because the box closes up to its longest line
			var fw = V.cornerScale(drag.r, 1, drag.ci, { x: pt.x + drag.gx, y: pt.y + drag.gy }, !!e.shiftKey, null).f;
			T.wrap = V.clamp(Math.ceil(drag.r.dw * fw / (VE.P.w * sc) * 1e4) / 1e4, 0.05, 4); holdSide(c, rel, tol, !!e.shiftKey); VE.emit("live"); draw(); return;
		}
		else if (drag.mode === "corner") {
			// the opposite corner stays put (Shift: resize from the centre); the held corner snaps like a move does (Alt = the opposite)
			var snapC = (VE.tl.snap !== false) !== !!e.altKey, ctr = !!e.shiftKey;
			var rs = V.cornerScale(drag.r, drag.s0, drag.ci, { x: pt.x + drag.gx, y: pt.y + drag.gy }, ctr, snapC ? { tx: drag.tx, ty: drag.ty, th: 7 * dpr / view.k } : null);
			var r1 = VE.rectOf(ctx, c, VE.P.w, VE.P.h, Object.assign({}, drag.r.pos, { scale: rs.scale })), at = V.cornerPlace(drag.r, r1, { x: drag.x0, y: drag.y0 }, drag.ci, ctr, VE.P.w, VE.P.h);
			guides = rs.gx != null || rs.gy != null ? { x: rs.gx, y: rs.gy } : null;
			V.setPlaceAt(c, rel, { scale: rs.scale, x: at.x, y: at.y }, tol);
		}
		else if (drag.mode === "turn") { var ang = drag.r0 + (Math.atan2(pt.y - drag.cy, pt.x - drag.cx) - drag.a0) * 180 / Math.PI; if (!e.shiftKey) ang = Math.round(ang / 5) * 5; if (!e.shiftKey && Math.abs(ang % 90) < 3) ang = Math.round(ang / 90) * 90; V.setPropAt(c, rel, "rot", Math.round(ang * 100) / 100, tol); }
		else {
			var nx = drag.x0 + (pt.x - drag.p0.x) / VE.P.w, ny = drag.y0 + (pt.y - drag.p0.y) / VE.P.h;
			// Snap (the timeline's Snap box; Alt = the opposite while dragging): the box's left / middle / right and top / middle / bottom
			// stick to the frame and the other pictures within ~7 screen pixels, with a pink guide line
			var snapOn = (VE.tl.snap !== false) !== !!e.altKey; guides = null;
			if (snapOn && drag.bw) {
				var th = 7 * dpr / view.k, gx = null, gy = null;
				function best(c0, half, list) { var b = null; [-half, 0, half].forEach(function (o) { list.forEach(function (L0) { var d = L0 - (c0 + o); if (Math.abs(d) <= th && (!b || Math.abs(d) < Math.abs(b.d))) b = { d: d, at: L0 }; }); }); return b; }
				var bxs = best(nx * VE.P.w + drag.bx, drag.bw / 2, drag.tx), bys = best(ny * VE.P.h + drag.by, drag.bh / 2, drag.ty);
				if (bxs) { nx += bxs.d / VE.P.w; gx = bxs.at; } if (bys) { ny += bys.d / VE.P.h; gy = bys.at; }
				if (gx != null || gy != null) guides = { x: gx, y: gy };
			}
			V.setPropAt(c, rel, "x", Math.round(nx * 10000) / 10000, tol); V.setPropAt(c, rel, "y", Math.round(ny * 10000) / 10000, tol);
			(drag.mates || []).forEach(function (q) { V.setPropAt(q.c, q.rel, "x", Math.round((q.x0 + nx - drag.x0) * 10000) / 10000, tol); V.setPropAt(q.c, q.rel, "y", Math.round((q.y0 + ny - drag.y0) * 10000) / 10000, tol); });
		}
		VE.emit("live"); draw();
	});
	function end(e) {
		if (e && e.pointerType === "touch") { delete touches[e.pointerId]; if (pinch && Object.keys(touches).length < 2) pinch = null; }
		if (pick && pick.p0) { var r = pick.r, cb = pick.cb; pick = null; cv.style.cursor = ""; draw(); cb(r && r.w > 8 ? r : null); return; }
		if (drag && drag.pan) { drag = null; cv.style.cursor = P.space || spaceHeld || P.hand ? "grab" : ""; return; }
		guides = null; if (drag && drag.moved) { var a = V.animEndingAt(drag.c, drag.rel, drag.tol) || V.propOwner(drag.c, drag.rel, drag.mode === "corner" ? "scale" : drag.mode === "turn" ? "rot" : "x", drag.tol); if (drag.mode === "wrap") VE.commit(drag.c.type === "shape" ? "Shape size" : drag.ax === "h" ? "Title box height" : "Title box width"); else VE.commit((drag.mode === "corner" ? "Resize" : drag.mode === "turn" ? "Turn" : "Move") + (a ? " (animation end)" : "")); }
		drag = null;
	}
	cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
	cv.addEventListener("dblclick", function (e) { var c = VE.selected()[0]; if (c && c.type === "text" && V.active(c, VE.t)) P.editText(c, e); else if (V.isGroup(c) && V.active(c, VE.t)) VE.enterGroup(c.id); });

	/* ---------- type a title straight into the picture ---------- */
	// a text box laid over the title (same font, size, spacing, colours, turned with it); the canvas leaves that title out while you type
	var ed = null;
	P.editing = function () { return ed ? ed.c : null; };
	P.editText = function (c, ev) {
		if (!c || c.type !== "text") return; if (ed) P.endEdit();
		if (c.text && c.text.tm) { VE.emit("editText", c); return; }   // a timer: its settings are in the properties panel
		if (!V.active(c, VE.t)) { VE.emit("notice", "Move the playhead over the title to type in it."); return; }
		if (P.playing) P.pause();
		var ta = document.createElement("textarea"); ta.className = "vd-tedit"; ta.spellcheck = true; ta.setAttribute("aria-label", "Title text: Esc or click outside when done");
		ta.value = c.text.s || ""; wrap.appendChild(ta);
		ed = { c: c, ta: ta, before: ta.value }; VE.editingTextId = c.id; VE.sel = [c.id]; VE.emit("select");
		ta.addEventListener("input", function () { c.text.s = ta.value; place(); VE.emit("live"); draw(); });
		ta.addEventListener("keydown", function (e) {
			e.stopPropagation();
			if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) { e.preventDefault(); P.endEdit(); }
		});
		["pointerdown", "dblclick", "wheel"].forEach(function (k) { ta.addEventListener(k, function (e) { e.stopPropagation(); }); });
		ta.addEventListener("blur", function () { setTimeout(function () { if (ed && ed.ta === ta && document.activeElement !== ta) P.endEdit(); }, 0); });
		place(); draw(); ta.focus();
		if (ev && ev.type === "dblclick") { ta.select(); } else ta.select();
		if (VE.ensureFont) VE.ensureFont(c.text).then(function () { if (ed && ed.c === c) place(); });
	};
	P.endEdit = function () {
		if (!ed) return; var e0 = ed; ed = null; VE.editingTextId = null;
		if (e0.ta.parentNode) e0.ta.parentNode.removeChild(e0.ta);
		if (e0.c.text.s !== e0.before) { if (e0.c.text.cap) V.capRetime(e0.c.text.cap, e0.c.text.s, V.dur(e0.c)); VE.commit("Title text"); } else draw();
	};
	function place() {
		if (!ed) return; var c = ed.c, ta = ed.ta, T = c.text;
		if (!V.active(c, VE.t) || VE.P.clips.indexOf(c) < 0) { P.endEdit(); return; }
		var r = VE.rectOf(ctx, c, VE.P.w, VE.P.h); if (!r) return;
		var cb = cv.getBoundingClientRect(), wb = wrap.getBoundingClientRect(), s = cb.width / Math.max(1, cv.width), k = view.k * s;
		var bw = (r.wrapW > 0 ? Math.max(r.wrapW, r.dw) : r.dw + r.px) * k, bh = r.dh * k, cx = cb.left - wb.left + (view.ox + (r.dx + r.dw / 2) * view.k) * s, cy = cb.top - wb.top + (view.oy + (r.dy + r.dh / 2) * view.k) * s;
		var st = ta.style, bgA = T.bgOn ? (T.bgOp == null ? 0.55 : T.bgOp) : 0, hex = (T.bg || "#000000").replace("#", ""), rgb = [0, 2, 4].map(function (i) { return parseInt(hex.substr(i, 2), 16) || 0; });
		st.width = bw + "px"; st.minHeight = bh + "px"; st.height = bh + "px";
		st.left = (cx - bw / 2) + "px"; st.top = (cy - bh / 2) + "px";
		st.font = VE.textFont(T, r.px * k); st.lineHeight = (r.lh * k) + "px"; st.letterSpacing = ((T.ls || 0) * r.px * k) + "px";
		st.padding = ((r.pad * 0.6 + (r.ty || 0)) * k) + "px " + (r.pad * k) + "px " + (r.pad * 0.6 * k) + "px"; st.boxSizing = "border-box"; st.textAlign = T.align || "center"; st.color = T.color || "#fff"; st.caretColor = T.color || "#fff";
		st.whiteSpace = r.wrapW > 0 ? "pre-wrap" : "pre"; st.background = "rgba(" + rgb.join(",") + "," + bgA + ")"; st.borderRadius = (r.px * 0.25 * k) + "px";
		st.textShadow = T.outline > 0 ? "0 0 " + Math.max(1, T.outline * r.px * k * 0.05) + "px " + (T.ocolor || "#000") : T.shadow ? "0 " + (r.px * k * 0.05) + "px " + (r.px * k * 0.12) + "px rgba(0,0,0,0.6)" : "none";
		st.transform = r.rot ? "rotate(" + r.rot + "deg)" : "";
		if (ta.scrollHeight > ta.clientHeight + 1) { st.height = ta.scrollHeight + "px"; st.top = (cy - ta.scrollHeight / 2) + "px"; }
	}
	P.placeEditor = place;
	cv.addEventListener("wheel", function (e) {
		var q = canvasPt(e);
		if (e.ctrlKey || e.metaKey) { e.preventDefault(); isFit = false; view = V.viewZoomAt(view, V.clamp(view.k * Math.pow(1.0018, -e.deltaY), 0.02, 40), q.x, q.y); draw(); return; }   // trackpad pinch arrives as Ctrl + wheel
		if (isFit) return;   // fitted: the page scrolls as usual
		e.preventDefault(); var s = cv.width / Math.max(1, cv.getBoundingClientRect().width); view.ox -= e.deltaX * s; view.oy -= e.deltaY * s; draw();
	}, { passive: false });
	cv.addEventListener("auxclick", function (e) { if (e.button === 1) e.preventDefault(); });

	VE.on("change", function () { if (P.playing && !P.rev) { stopClean(); scheduleClean(); } fit(); sync(); draw(); });
	VE.on("select", draw); VE.on("mediaReady", function () { sync(); draw(); }); VE.on("thumbs", function () { });
	document.addEventListener("visibilitychange", function () { if (document.hidden && P.playing) P.pause(); });
})();

/* MES Video Editor timeline: tracks (video above, audio below), clips with thumbnails / waveforms, drag to move (snapping, no overlaps),
 * drag an edge to trim, click / drag the ruler to move the playhead, Ctrl + wheel or the slider to zoom, I / O marks, drop media from the bin. */
(function () {
	"use strict";
	// layer eye: an open eye when the layer shows; a dimmed eye with a red line across it when hidden
	var EYE_PATH = '<path d="M1.5 8C3.2 4.9 5.4 3.4 8 3.4s4.8 1.5 6.5 4.6C12.8 11.1 10.6 12.6 8 12.6S3.2 11.1 1.5 8z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><circle cx="8" cy="8" r="2.3" fill="currentColor"/>';
	var EYE_ON = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">' + EYE_PATH + "</svg>";
	var EYE_OFF = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><g opacity=".45">' + EYE_PATH + '</g><path d="M2.5 13.5 13.5 2.5" stroke="#ef4444" stroke-width="2" stroke-linecap="round"/></svg>';
	var VE = window.VE; if (!VE) return;
	var V = VE.V, $ = function (id) { return document.getElementById(id); };
	var HEAD = 150, RULER = 26;
	var sc = $("vd-tlscroll"), inner = $("vd-tlinner"), rulerC = $("vd-ruler"), rows = $("vd-rows"), ph = $("vd-playhead"), markEl = $("vd-markzone");
	var T = VE.tl = { snap: true, wave: "db", vlook: "ov" };
	function x2t(clientX) { var b = sc.getBoundingClientRect(); return Math.max(0, (clientX - b.left + sc.scrollLeft - HEAD) / VE.pps); }
	function t2x(t) { return HEAD + t * VE.pps; }
	T.x2t = x2t;

	/* ---------- render ---------- */
	/* ---------- group tabs (Camtasia): Main timeline > Group 1 > ... over the layers while a group is open ---------- */
	var tlBox = $("vd-tl"), gtabs = document.createElement("div"); gtabs.className = "vd-gtabs"; gtabs.id = "vd-gtabs"; gtabs.hidden = true; tlBox.insertBefore(gtabs, tlBox.firstChild);
	function renderTabs() {
		var trail = VE.groupTrail ? VE.groupTrail() : [];
		tlBox.classList.toggle("has-gtabs", trail.length > 0); gtabs.hidden = !trail.length; if (!trail.length) { gtabs.innerHTML = ""; return; }
		var h = '<button type="button" class="vd-gtab" data-glevel="0" title="Back to the main timeline (Esc)">&#9664; Main timeline</button>';
		trail.forEach(function (g, i) { var last = i === trail.length - 1; h += '<span class="vd-gsep" aria-hidden="true">&#8250;</span>' + (last ? '<span class="vd-gtab is-on" title="You are editing what is inside this group. The preview shows only the group.">&#9635; ' + VE.esc(g.name || "Group") + '</span>' : '<button type="button" class="vd-gtab" data-glevel="' + (i + 1) + '">&#9635; ' + VE.esc(g.name || "Group") + "</button>"); });
		h += '<span class="vd-gnote">Editing inside the group: the preview shows only the group.</span><button type="button" class="vd-gtab vd-gclose" data-glevel="' + (trail.length - 1) + '" title="Close this group (Esc)">Close group &times;</button>';
		gtabs.innerHTML = h;
	}
	gtabs.addEventListener("click", function (e) { var b = e.target.closest("[data-glevel]"); if (b) VE.leaveGroup(+b.getAttribute("data-glevel")); });
	VE.on("scope", function () { renderTabs(); setTimeout(function () { if (T.reveal) T.reveal(VE.t); }, 0); });
	// a layer with video clips that have sound and show the sound over their pictures: gets the sound-height slider in its header
	function hasVsnd(p, tr) { var look = V.VLOOKS[tr.vw] ? tr.vw : T.vlook; return look === "ov" && p.clips.some(function (c) { return c.track === tr.id && c.type === "video" && VE.hasSound(c); }); }
	T.render = function () {
		renderTabs();
		var p = VE.P, dur = V.duration(p), total = Math.max(dur + 20, (sc.clientWidth - HEAD) / VE.pps + 5);
		inner.style.width = (HEAD + total * VE.pps) + "px";
		var html = "", sel = {}; VE.sel.forEach(function (i) { sel[i] = 1; });
		p.tracks.forEach(function (tr) {
			var h = V.rowH(tr, p), canDel = p.tracks.length > 1 && !p.clips.some(function (c) { return c.track === tr.id; }), snd = V.soundOnly(p, tr), hasSnd = p.clips.some(function (c) { return c.track === tr.id && (c.type === "audio" || (c.type === "video" && VE.hasSound(c))); });
			html += '<div class="vd-trow vd-trow--' + (snd ? "a" : "v") + (tr.hide || tr.mute ? " is-off" : "") + (tr.lock ? " is-lock" : "") + (tr.mag ? " is-mag" : "") + '" data-track="' + tr.id + '" style="height:' + h + 'px">' +
				'<div class="vd-thead"><span class="vd-tgrip" title="Drag to move this layer up or down" aria-hidden="true"></span><span class="vd-tname" title="Double-click to rename. Drag the empty part of this header up or down to move the layer; right-click for more">' + VE.esc(tr.name) + "</span><span class=\"vd-tbtns\">" +
				(snd ? "" : '<button type="button" data-tact="hide" aria-pressed="' + !!tr.hide + '" title="' + (tr.hide ? "Show" : "Hide") + ' the pictures on this layer">' + (tr.hide ? EYE_OFF : EYE_ON) + "</button>") +
				'<button type="button" data-tact="mute" aria-pressed="' + !!tr.mute + '" title="' + (tr.mute ? "Unmute" : "Mute") + ' this layer">' + (tr.mute ? "&#128263;" : "&#128266;") + "</button>" +
				'<button type="button" data-tact="lock" aria-pressed="' + !!tr.lock + '" title="' + (tr.lock ? "Unlock" : "Lock") + ' this layer">' + (tr.lock ? "&#128274;" : "&#128275;") + "</button>" +
				'<button type="button" data-tact="mag" aria-pressed="' + !!tr.mag + '" title="' + (tr.mag ? "Magnetic layer: clips close up with no gaps (click to turn off)" : "Make this layer magnetic: clips close up to the left with no gaps") + '"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 2h3v6a2 2 0 0 0 4 0V2h3v6a5 5 0 0 1-10 0z" fill="currentColor"/><path d="M3 2h3v2H3zM10 2h3v2h-3z" fill="#f87171"/></svg></button>' +
				(canDel ? '<button type="button" data-tact="del" title="Delete this empty layer">&times;</button>' : "") + "</span>" + (h >= 70 && hasSnd ? '<span class="vd-tsub">' + (T.wave === "db" ? "dB scale" : "linear scale") + "</span>" : "") +
				(h >= 52 && hasVsnd(p, tr) ? '<label class="vd-twh" title="How much of the video clips the sound covers: drag left for a thinner band (see the pictures better), right to cover the whole clip. Double-click: back to normal."><span aria-hidden="true">&#8597;</span><input type="range" min="15" max="100" step="5" value="' + (tr.wh || 60) + '" data-twh="' + tr.id + '" aria-label="Sound height over the video clips on ' + VE.esc(tr.name) + '"></label>' : "") + "</div><div class=\"vd-lane\">";
			V.onTrack(p, tr.id).forEach(function (c) {
				var m = VE.media(c.media), x = c.start * VE.pps, w = Math.max(4, V.dur(c) * VE.pps), label = c.type === "text" ? (c.text && c.text.cap ? "CC  " + (c.text.s || "") : c.text && c.text.tm ? "\u23F1  " + V.titleStr(c, c.start) + (c.text.tm.mode === "down" ? " \u2192 0" : " \u2192") : "T  " + (c.text && c.text.s || "").split("\n")[0]) : V.isGroup(c) ? "\u25A3  " + (c.name || "Group") + " \u00B7 " + c.sub.clips.length + " clip" + (c.sub.clips.length === 1 ? "" : "s") : c.type === "shape" ? (c.shape && c.shape.k === "fx" ? "\u26A1  " : V.isBg(c) ? "\u2728  " : "\u25B2  ") + V.shapeName(c) + (c.shape && c.shape.k === "badge" ? " " + c.shape.n : "") : m && m.state !== "missing" ? (m.sc ? "\u2691 " + V.sectionAt(m.sc, m.s1, c.in + 0.03).n + " \u00B7 " : "") + m.name : "⚠ missing file (fix it in Media)";
				var badges = (c.link ? "🔗 " : "") + (c.grp ? "📎 " : "") + (c.speed && c.speed !== 1 ? c.speed + "×  " : "") + (c.clean && c.clean.key ? "✓ clean  " : "") + (V.afxOn(c) ? "fx  " : "") + (c.mute ? "muted  " : "") + (c.type === "video" && c.noAudio ? "no sound  " : "");
				html += '<div class="vd-clip vd-clip--' + c.type + (sel[c.id] ? " is-sel" : "") + (m && m.state === "missing" ? " is-missing" : "") + (c.grp ? " is-grp" : "") + '" data-id="' + c.id + '" style="left:' + x + "px;width:" + w + 'px" title="' + VE.esc(label) + " · " + V.short(V.dur(c)) + (V.isGroup(c) ? " · double-click to open it" : "") + (V.hasSource(c) ? " · from " + VE.esc(V.srcText(c, p.fps)) + " of the file" : "") + '">' +
					(c.xin > 0 ? '<i class="vd-xf" style="width:' + c.xin * VE.pps + 'px"></i>' : "") +
					'<canvas class="vd-cc" data-h="' + (h - 4) + '"></canvas><span class="vd-cl">' + VE.esc(badges + label) + "</span>" + (V.hasSource(c) && w >= 150 && h >= 40 ? '<span class="vd-cst">' + VE.esc(V.srcText(c, p.fps)) + "</span>" : "") +
					(V.isGroup(c) && w >= 46 ? '<button type="button" class="vd-gopen" data-gopen="' + c.id + '" title="Open this group to edit what is inside (or double-click it)">Open &#9656;</button>' : "") + (c.fin > 0 ? '<i class="vd-fade vd-fade--in" style="width:' + c.fin * VE.pps + 'px"></i>' : "") + (c.fout > 0 ? '<i class="vd-fade vd-fade--out" style="width:' + c.fout * VE.pps + 'px"></i>' : "") + animMarks(c, w) + busyMark(c) + "</div>";
			});
			html += '</div><i class="vd-rgrip" data-rgrip="' + tr.id + '" title="Drag the top edge to make this layer taller or shorter (double-click: normal height)"></i></div>';
		});
		rows.innerHTML = html;
		rows.querySelectorAll(".vd-clip").forEach(function (el) { paintClip(el, true); });
		var mk = p.marks || {};
		if (mk.in != null && mk.out != null && mk.out > mk.in) { markEl.hidden = false; markEl.style.left = t2x(mk.in) + "px"; markEl.style.width = (mk.out - mk.in) * VE.pps + "px"; }
		else markEl.hidden = true;
		drawRuler(); T.playhead(); T.range();
	};
	var prEl = $("vd-prange"), prZ = $("vd-przone");
	T.range = function () {
		var r = VE.preview && VE.preview.range; prEl.hidden = prZ.hidden = !r; if (!r) return;
		[prEl, prZ].forEach(function (x) { x.style.left = t2x(r.a) + "px"; x.style.width = (r.b - r.a) * VE.pps + "px"; });
	};
	VE.on("range", T.range);
	// a clip whose sound is being cleaned right now: striped overlay + how far it is (VE.cleanBusy[id] = 0..1, kept up to date by app.js)
	function busyMark(c) { var f = VE.cleanBusy && VE.cleanBusy[c.id]; if (f == null) return ""; var pc = Math.round(f * 100); return '<i class="vd-busy" style="--p:' + pc + '%" title="Removing background noise from this clip"><s></s><b>Removing noise ' + pc + '%</b></i>'; }
	// each animation is an arrow across the middle of its clip: a dot at its start, an arrowhead at its end
	function animMarks(c, w) {
		if (!c.anims || c.type === "audio") return "";
		return c.anims.map(function (a, i) {
			var x = a.t * VE.pps, aw = Math.max(22, a.d * VE.pps), n = c.anims.length > 1 ? 2 : 1, dy = n > 1 ? (i % 2 ? 13 : -13) : 0; if (x + aw < 0 || x > w) return "";
			return '<i class="vd-an-mk' + (VE.animSel === a.id ? " is-sel" : "") + '" data-aid="' + VE.esc(a.id) + '" style="left:' + x + "px;width:" + aw + "px;top:calc(50% - 11px + " + dy + 'px)" title="' + VE.esc(V.animName(a)) + " · " + (Math.round(a.d * 100) / 100) + ' s. Drag to move, drag an end to change its length, click to jump to its end (and select it: Delete removes just this animation)."><u></u><s></s><b></b></i>';
		}).join("");
	}
	// the canvas only covers the part of the clip that is on screen (plus a screen on each side), drawn at real size: a long clip zoomed
	// in is never one huge stretched picture. Scrolling repaints a clip when the view leaves the part it has painted.
	function view() { var m = sc.clientWidth || 800; return { v0: sc.scrollLeft - HEAD - m, v1: sc.scrollLeft - HEAD + 2 * m }; }
	function paintClip(el, force) {
		var c = V.clip(VE.P, el.getAttribute("data-id")); if (!c) return;
		var cv = el.querySelector("canvas"), m = VE.media(c.media), x0 = c.start * VE.pps, w = Math.max(4, V.dur(c) * VE.pps), vw = view();
		var a = Math.max(0, Math.floor(vw.v0 - x0)), b = Math.min(Math.ceil(w), Math.ceil(vw.v1 - x0));
		if (!force && cv._a != null && cv._a <= Math.max(0, sc.scrollLeft - HEAD - x0) && cv._b >= Math.min(w, sc.scrollLeft - HEAD + sc.clientWidth - x0)) return;
		if (b <= a) { cv.style.display = "none"; cv._a = cv._b = null; return; }
		var dpr = Math.min(2, window.devicePixelRatio || 1), H = +cv.getAttribute("data-h") || el.clientHeight, W = b - a;
		cv.style.display = ""; cv.style.left = a + "px"; cv.style.width = W + "px"; cv.style.right = "auto";
		cv.width = Math.min(16384, Math.round(W * dpr)); cv.height = Math.round(H * dpr); cv._a = a; cv._b = b;
		var g = cv.getContext("2d"); g.setTransform(cv.width / W, 0, 0, dpr, -a * cv.width / W, 0); g.clearRect(a, 0, W, H);
		var tiny = w < 26;   // squeezed far out: plain coloured block (pictures / waveform come back when zoomed in)
		if (tiny) return;
		if (V.isGroup(c)) { paintGroup(g, c, a, b, H); return; }
		var tk = V.track(VE.P, c.track), look = (tk && V.VLOOKS[tk.vw] ? tk.vw : T.vlook) || "ov", snd = VE.hasSound(c) && m && (m.wave || m.peaks);
		if (c.type !== "video") look = "ov";
		if (c.type === "video" && m && m.thumbImg && m.thumbTimes) {
			var th = look === "strip" && snd ? H - 18 : H, tw = Math.max(8, th * m.thumbW / m.thumbH);
			if (look === "snd" && snd) g.globalAlpha = 0.28;
			for (var x = Math.floor(a / tw) * tw; x < b; x += tw) {
				var s = V.srcAt(c, c.start + (x + tw / 2) / VE.pps), idx = nearest(m.thumbTimes, s);
				g.drawImage(m.thumbImg, idx * m.thumbW, 0, m.thumbW, m.thumbH, x, 0, tw, th);
			}
			g.globalAlpha = 1;
		} else if (c.type === "image" && m && m.bitmap) {
			var ih = H, iw = ih * m.w / m.h; for (var x2 = Math.floor(a / (iw + 6)) * (iw + 6); x2 < b; x2 += iw + 6) g.drawImage(m.bitmap, x2, 0, iw, ih);
		}
		if (snd && look !== "pics") {
			if (c.type === "audio" || look === "snd") paintWave(g, c, m, a, b, 0, H, true);
			else if (look === "strip" || H < 30) { g.fillStyle = "rgba(2,6,23,0.6)"; g.fillRect(a, H - 18, W, 18); paintWave(g, c, m, a, b, H - 18, 18, false); }
			else {
				// over the pictures: a dark fade from the middle down so the waveform reads on any picture, the sound in the lower ~60%
				var share = tk && tk.wh ? tk.wh / 100 : (H >= 90 ? 0.58 : 0.66), hh = Math.max(12, Math.min(H, Math.round(H * share))), top = H - hh, gr = g.createLinearGradient(0, top - hh * 0.25, 0, H);
				gr.addColorStop(0, "rgba(2,6,23,0)"); gr.addColorStop(0.35, "rgba(2,6,23,0.5)"); gr.addColorStop(1, "rgba(2,6,23,0.72)");
				g.fillStyle = gr; g.fillRect(a, top - hh * 0.25, W, hh * 1.25);
				paintWave(g, c, m, a, b, top, hh, "ov");
			}
		}
		if (m && m.pz && VE.showPauses) paintPauses(g, c, m, a, b, H);
		if (m && m.sc) paintSections(g, c, m, a, b, H);
	}
	// where a section of the recording starts (MES recorders): a solid violet line with a flag, the section's number and name when there is room
	function paintSections(g, c, m, A, B, H) {
		var l = V.sectionTimes(c, m.sc), y = H >= 44 ? 16 : 0; if (!l.length) return;   // under the name of the clip when there is room
		g.save(); g.font = "bold 10px system-ui,sans-serif"; g.textBaseline = "middle";
		l.forEach(function (s, i) {
			var x = Math.round((s.t - c.start) * VE.pps) + 0.5, next = i + 1 < l.length ? (l[i + 1].t - c.start) * VE.pps : B; if (x < A - 160 || x > B + 12) return;
			var full = s.k + (s.n === "Section " + s.k ? "" : " · " + s.n), room = Math.min(150, next - x - 4), txt = g.measureText(full).width + 9 <= room ? full : String(s.k), w = g.measureText(txt).width + 9;
			if (txt !== full && room > 60) { var cut = full; while (cut.length > 4 && g.measureText(cut + "…").width + 9 > room) cut = cut.slice(0, -1); txt = cut + "…"; w = g.measureText(txt).width + 9; }
			g.fillStyle = "#7c3aed"; g.fillRect(x - 1, 0, 2, H); g.fillStyle = "rgba(255,255,255,0.85)"; g.fillRect(x - 2, 0, 1, H); g.fillStyle = "#7c3aed"; g.fillRect(x - 1, y, w, 14);
			g.fillStyle = "#fff"; g.fillText(txt, x + 4, y + 7.5);
		});
		g.restore();
	}
	// where the recording was paused (MES recorders): an amber dashed line with a small ❚❚ tag at the top
	function paintPauses(g, c, m, A, B, H) {
		V.pauseTimes(c, m.pz).forEach(function (t) {
			var x = Math.round((t - c.start) * VE.pps) + 0.5; if (x < A - 12 || x > B + 12) return;
			g.save(); g.strokeStyle = "rgba(251,191,36,0.95)"; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); g.setLineDash([]);
			g.fillStyle = "#fbbf24"; g.fillRect(x - 7, 1, 14, 11); g.fillStyle = "#1f2937"; g.fillRect(x - 3.5, 3, 2.2, 7); g.fillRect(x + 1.3, 3, 2.2, 7); g.restore();
		});
	}
	// a group: a small bar per clip inside it, one row per layer inside, coloured by kind (what you would see opening it)
	var GCOL = { video: "#60a5fa", audio: "#6ee7b7", image: "#c4b5fd", text: "#fbbf24", shape: "#fb7185", group: "#e2e8f0" };
	function paintGroup(g, c, A, B, H) {
		var sub = c.sub, tr = sub.tracks, n = Math.max(1, tr.length), top = 16, rh = Math.max(3, Math.min(14, (H - top - 2) / n));
		tr.forEach(function (t, i) {
			var y = top + i * rh;
			g.fillStyle = "rgba(2,6,23,0.35)"; g.fillRect(A, y, B - A, rh - 1);
			sub.clips.forEach(function (q) {
				if (q.track !== t.id) return;
				var x0 = (q.start - c.in) * VE.pps, x1 = (V.end(q) - c.in) * VE.pps; if (x1 < A || x0 > B) return;
				g.fillStyle = GCOL[q.type] || "#cbd5e1"; g.globalAlpha = t.hide && q.type !== "audio" ? 0.35 : 0.85;
				g.fillRect(Math.max(A, x0), y + 1, Math.max(1, Math.min(B, x1) - Math.max(A, x0) - 1), rh - 3);
			});
			g.globalAlpha = 1;
		});
	}
	var scrollRaf = 0;
	function repaintVisible() { scrollRaf = 0; rows.querySelectorAll(".vd-clip").forEach(function (el) { paintClip(el); }); }
	// peak (light) and RMS (solid) of the clip's sound, mirrored; dB scale by default so quiet parts show too. With audio effects on, the
	// original is drawn faint and the processed sound over it; red ticks where it would clip
	function paintWave(g, c, m, A, B, top, hh, big) {
		var ov = big === "ov"; if (ov) big = false;
		var mode = T.wave, mid = top + hh / 2, half = hh / 2 - 1, vdb = V.db(c.vol == null ? 1 : c.vol), env = V.afxOn(c) ? VE.fxEnv(c) : null, w = m.wave, wr = (m.wave && m.wave.r) || 50, dim = c.mute ? 0.35 : 1;
		if (!isFinite(vdb)) vdb = -120;
		if (big && hh >= 56) {
			g.save(); g.font = "9px Arial, sans-serif"; g.textBaseline = "middle";
			(mode === "db" ? [0, -6, -12, -24, -48] : [0, -6, -12]).forEach(function (d) {
				var y = V.waveY(d, mode) * half; g.fillStyle = d === 0 ? "rgba(248,113,113,0.35)" : "rgba(255,255,255,0.10)";
				g.fillRect(A, Math.round(mid - y), B - A, 1); g.fillRect(A, Math.round(mid + y), B - A, 1);
				if (d < 0 && y > 9 && y < half - 4) { g.fillStyle = "rgba(255,255,255,0.5)"; g.fillText(String(d), Math.max(3, sc.scrollLeft - HEAD - c.start * VE.pps + 3), mid - y + 6); }
			});
			g.restore();
		}
		g.fillStyle = "rgba(255,255,255,0.14)"; g.fillRect(A, Math.round(mid), B - A, 1);
		var cols = env ? ["rgba(255,255,255,0.16)", "rgba(110,231,183,0.75)", "#d1fae5"] : ov ? [null, "rgba(186,230,253,0.55)", "rgba(240,249,255,0.88)"] : big ? [null, "rgba(110,231,183,0.62)", "#a7f3d0"] : [null, "rgba(125,211,252,0.55)", "#7dd3fc"];
		// zoomed in past the stored 200-a-second levels: work each pixel out from the decoded sound itself, so it stays sharp
		var fine = Math.abs(V.srcAt(c, c.start + (A + 1) / VE.pps) - V.srcAt(c, c.start + A / VE.pps)) < 1 / 160;
		for (var px = A; px < B; px++) {
			var s0 = V.srcAt(c, c.start + px / VE.pps), s1 = V.srcAt(c, c.start + (px + 1) / VE.pps), i0 = Math.max(0, Math.floor(s0 * (w ? wr : 50))), i1 = Math.max(i0 + 1, Math.floor(s1 * (w ? wr : 50))), pk = -Infinity, rm = -Infinity;
			var buf = fine ? VE.pcmNow(m, s0) : null;
			if (buf) {
				var j0 = Math.max(0, Math.floor((s0 - buf.start) * buf.rate)), j1 = Math.max(j0 + 1, Math.ceil((s1 - buf.start) * buf.rate)), mx = 0, e = 0, cnt = 0;
				for (var ch = 0; ch < buf.ch.length; ch++) { var xs = buf.ch[ch]; for (var j = j0, je = Math.min(xs.length, j1); j < je; j++) { var v = xs[j]; e += v * v; cnt++; if (v > mx) mx = v; else if (-v > mx) mx = -v; } }
				if (!cnt) continue;
				pk = V.db(mx); rm = V.db(Math.sqrt(e / cnt));
			} else if (w) { for (var i = i0; i < i1 && i < w.pk.length; i++) { var a = V.decDb(w.pk[i]), b = V.decDb(w.rms[i]); if (a > pk) pk = a; if (b > rm) rm = b; } }
			else { var mx = 0; for (var i2 = i0; i2 < i1 && i2 < m.peaks.length; i2++) if (m.peaks[i2] > mx) mx = m.peaks[i2]; pk = V.db(Math.pow(mx / 255, 2)); rm = pk - 9; }
			if (!isFinite(pk)) continue;
			pk += vdb; rm += vdb;
			var eg = env ? V.db(V.envAt(env, (s0 + s1) / 2)) : 0, ph = V.waveY(pk + eg, mode) * half * dim, rh = V.waveY(rm + eg, mode) * half * dim;
			if (env) { var oh = V.waveY(pk, mode) * half * dim; g.fillStyle = cols[0]; g.fillRect(px, mid - oh, 1, oh * 2); }
			if (ph > 0.3) { g.fillStyle = cols[1]; g.fillRect(px, mid - ph, 1, ph * 2); }
			if (rh > 0.3) { g.fillStyle = cols[2]; g.fillRect(px, mid - rh, 1, rh * 2); }
			if ((big || ov) && pk + eg > -0.5) { g.fillStyle = "#ef4444"; g.fillRect(px, top, 1, 3); g.fillRect(px, top + hh - 3, 1, 3); }
		}
	}
	function nearest(arr, v) { var lo = 0, hi = arr.length - 1; while (lo < hi) { var mid = (lo + hi) >> 1; if (arr[mid] < v) lo = mid + 1; else hi = mid; } if (lo > 0 && Math.abs(arr[lo - 1] - v) < Math.abs(arr[lo] - v)) lo--; return lo; }
	function drawRuler() {
		var w = sc.clientWidth, dpr = Math.min(2, window.devicePixelRatio || 1);
		rulerC.width = Math.round(w * dpr); rulerC.height = Math.round(RULER * dpr); rulerC.style.width = w + "px"; rulerC.style.left = sc.scrollLeft + "px";
		var g = rulerC.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, RULER);
		var step = V.tickStep(VE.pps, 80), t0 = Math.max(0, (sc.scrollLeft - HEAD) / VE.pps), t1 = t0 + w / VE.pps, sub = step / 5;
		g.fillStyle = getComputedStyle(rulerC).color || "#cbd5e1"; g.font = "11px Arial, sans-serif"; g.textBaseline = "top";
		for (var t = Math.floor(t0 / sub) * sub; t <= t1 + step; t += sub) {
			var x = t2x(t) - sc.scrollLeft; if (x < HEAD - 1) continue;
			var major = Math.abs(t / step - Math.round(t / step)) < 1e-6;
			g.fillRect(Math.round(x), major ? 12 : 19, 1, major ? 14 : 7);
			if (major) g.fillText(step < 1 ? V.tc(t, VE.P.fps) : V.short(t).replace(/\.0$/, ""), x + 3, 1);
		}
		var mk = VE.P.marks || {};
		[["in", "I"], ["out", "O"]].forEach(function (q) { var v = mk[q[0]]; if (v == null) return; var x = t2x(v) - sc.scrollLeft; if (x < HEAD) return; g.fillStyle = "#facc15"; g.fillRect(x - 1, 0, 2, RULER); g.fillText(q[1], x + 3, 13); });
	}
	T.playhead = function () {
		var x = t2x(VE.t); ph.style.left = x + "px";
		if (VE.preview && VE.preview.playing) { var v0 = sc.scrollLeft + HEAD, v1 = sc.scrollLeft + sc.clientWidth; if (x > v1 - 40 || x < v0) sc.scrollLeft = Math.max(0, x - HEAD - 60); }
	};
	// scroll the timeline so time t is on screen (keyboard / button jumps)
	T.reveal = function (t) { var x = t2x(t), v0 = sc.scrollLeft + HEAD, v1 = sc.scrollLeft + sc.clientWidth; if (x < v0 + 20 || x > v1 - 20) sc.scrollLeft = Math.max(0, x - HEAD - (sc.clientWidth - HEAD) / 3); };
	sc.addEventListener("scroll", function () { drawRuler(); if (!scrollRaf) scrollRaf = requestAnimationFrame(repaintVisible); });
	T.zoom = function (pps, aroundClientX) {
		var old = VE.pps, b = sc.getBoundingClientRect(), ax = aroundClientX == null ? b.left + HEAD + (sc.clientWidth - HEAD) / 2 : aroundClientX, at = x2t(ax);
		VE.pps = V.clamp(pps, VE.PPS_MIN || 0.01, 600); T.render();
		sc.scrollLeft = Math.max(0, HEAD + at * VE.pps - (ax - b.left));
		VE.emit("zoom", VE.pps); if (old !== VE.pps) { /* slider follows */ }
	};
	T.fit = function () { var d = V.duration(VE.P) || 10; T.zoom((sc.clientWidth - HEAD - 30) / d); sc.scrollLeft = 0; };   // works for any length: the zoom goes down to ~10 hours across the screen
	sc.addEventListener("wheel", function (e) {
		if (!(e.ctrlKey || e.metaKey)) return;
		e.preventDefault(); T.zoom(VE.pps * Math.pow(1.0015, -e.deltaY), e.clientX);
	}, { passive: false });

	/* ---------- pointer: playhead, select, move, trim, track height ---------- */
	var drag = null;
	// growing a layer from its top edge scrolls the timeline down by the same amount; when there is nothing below to scroll into,
	// a little extra room is added under the layers, and it is taken away again as soon as it is no longer on screen
	T.pad = 0;   // extra min-height of the inner box, in px (0 = none)
	function setPad(px) { T.pad = Math.max(0, Math.round(px)); inner.style.minHeight = T.pad ? T.pad + "px" : ""; }
	function trimPad() { if (!T.pad || (drag && drag.mode === "rowh")) return; var real = rows.offsetTop + rows.offsetHeight, want = sc.scrollTop + sc.clientHeight; setPad(want > real + 1 ? want : 0); }
	sc.addEventListener("scroll", trimPad, { passive: true });
	function snapPts(ignore) { return V.snapPoints(VE.P, ignore, [VE.t]); }
	function unlocked(c) { var q = V.track(VE.P, c.track); return !(q && q.lock); }
	// sound-height slider in a layer header: repaints that layer's clips while dragging, one undo step when let go
	inner.addEventListener("input", function (e) {
		var r = e.target.closest && e.target.closest("[data-twh]"); if (!r) return;
		var tr = V.track(VE.P, r.getAttribute("data-twh")); if (!tr) return; tr.wh = +r.value;
		var row = r.closest(".vd-trow"); if (row) row.querySelectorAll(".vd-clip").forEach(function (el) { paintClip(el, true); });
	});
	inner.addEventListener("change", function (e) { var r = e.target.closest && e.target.closest("[data-twh]"); if (r) VE.commit("Sound height"); });
	inner.addEventListener("dblclick", function (e) { var r = e.target.closest && e.target.closest("[data-twh]"); if (!r) return; var tr = V.track(VE.P, r.getAttribute("data-twh")); if (tr && tr.wh) { delete tr.wh; VE.commit("Sound height"); } });
	inner.addEventListener("pointerdown", function (e) {
		// preventDefault below keeps focus where it was (e.g. the speed box), which would swallow Delete / S / arrows: let go of it
		var ae = document.activeElement; if (ae && ae !== document.body && !inner.contains(ae) && ae.blur) ae.blur();
		if (e.button > 0) return;
		var tb = e.target.closest("[data-tact]"); if (tb) return trackAction(tb);
		var gob = e.target.closest("[data-gopen]"); if (gob) { e.preventDefault(); VE.enterGroup(gob.getAttribute("data-gopen")); return; }
		var rg = e.target.closest("[data-rgrip]");
		if (rg) { var rtr = V.track(VE.P, rg.getAttribute("data-rgrip")); drag = { mode: "rowh", tr: rtr, y0: e.clientY, h0: V.rowH(rtr, VE.P), moved: false }; inner.setPointerCapture(e.pointerId); e.preventDefault(); return; }
		var th = e.target.closest(".vd-thead");
		if (th) {   // drag a layer's header up / down to reorder the layers
			if (e.target.closest("button, .vd-tname, .vd-twh") && !e.target.closest(".vd-tgrip")) return;
			var hrow = th.closest(".vd-trow"), all = [].slice.call(rows.querySelectorAll(".vd-trow"));
			drag = { mode: "track", tr: V.track(VE.P, hrow.getAttribute("data-track")), y0: e.clientY, moved: false, row: hrow, all: all, from: all.indexOf(hrow), to: all.indexOf(hrow),
				rects: all.map(function (r) { var b = r.getBoundingClientRect(); return { top: b.top, h: b.height, kind: V.track(VE.P, r.getAttribute("data-track")).kind }; }) };
			inner.setPointerCapture(e.pointerId); e.preventDefault(); return;
		}
		var mk = e.target.closest(".vd-an-mk");
		if (mk) {
			var mc = V.clip(VE.P, mk.closest(".vd-clip").getAttribute("data-id")), ma = mc && (mc.anims || []).filter(function (x) { return x.id === mk.getAttribute("data-aid"); })[0];
			if (ma) {
				VE.sel = [mc.id]; VE.animSel = ma.id; VE.emit("select");
				var mr = mk.getBoundingClientRect(), medge = mr.width >= 34 && e.clientX - mr.left < 12 ? "l" : mr.width >= 34 && mr.right - e.clientX < 13 ? "r" : null, mtr = V.track(VE.P, mc.track);
				drag = { mode: "anim", c: mc, a: ma, edge: medge, x0: e.clientX, t0: ma.t, d0: ma.d, moved: false, locked: !!(mtr && mtr.lock) };
				inner.setPointerCapture(e.pointerId); e.preventDefault(); return;
			}
		}
		var clipEl = e.target.closest(".vd-clip"), t = x2t(e.clientX);
		if (e.target.closest("#vd-prx")) { e.preventDefault(); return; }
		var prh = e.target.closest("[data-pr]");
		if (prh || (e.shiftKey && e.target.closest("#vd-rulerwrap"))) {   // highlight the part Play plays: an edge, or Shift + drag for a new one
			var r0 = VE.preview.range; t = V.clamp(t, 0, V.duration(VE.P)); drag = { mode: "range", from: prh ? (prh.getAttribute("data-pr") === "a" ? r0.b : r0.a) : t, x0: e.clientX, old: r0 };
			inner.setPointerCapture(e.pointerId); e.preventDefault(); return;
		}
		if (e.target.closest("#vd-rulerwrap")) { drag = { mode: "scrub" }; VE.preview.seek(t); inner.setPointerCapture(e.pointerId); e.preventDefault(); return; }
		if (!clipEl) {   // empty space: a click moves the playhead there, a drag draws a box that selects every clip it touches (Camtasia); Shift / Ctrl adds to the selection
			var ir0 = inner.getBoundingClientRect(), add = e.shiftKey || e.ctrlKey || e.metaKey;
			drag = { mode: "pick", x0: e.clientX - ir0.left, y0: e.clientY - ir0.top, lx: e.clientX, ly: e.clientY, t: t, add: add, base: add ? VE.sel.slice() : [], moved: false };
			inner.setPointerCapture(e.pointerId); e.preventDefault(); return;
		}
		var c = V.clip(VE.P, clipEl.getAttribute("data-id")); if (!c) return;
		// a second press on the same group within a moment opens it (the timeline redraws between the clicks, so the browser's own
		// double-click never arrives on the same element)
		var nowD = performance.now(), ld = T.lastDown;
		T.lastDown = { id: c.id, at: nowD, x: e.clientX, y: e.clientY };
		if (V.isGroup(c) && ld && ld.id === c.id && nowD - ld.at < 450 && Math.abs(ld.x - e.clientX) < 6 && Math.abs(ld.y - e.clientY) < 6 && !e.shiftKey && !e.ctrlKey && !e.metaKey) { T.lastDown = null; e.preventDefault(); VE.enterGroup(c.id); return; }
		var tr = V.track(VE.P, c.track);
		if (e.shiftKey || e.ctrlKey || e.metaKey) { var i = VE.sel.indexOf(c.id); if (i >= 0) VE.sel.splice(i, 1); else VE.sel.push(c.id); }
		else if (VE.sel.indexOf(c.id) < 0) VE.sel = e.altKey ? [c.id] : V.withGroup(VE.P, [c.id]);   // a click selects the whole group (Alt: just this clip)
		VE.animSel = null; VE.emit("select"); markSel();
		if (tr && tr.lock) return;
		var r = clipEl.getBoundingClientRect(), edge = e.clientX - r.left < 7 ? "l" : r.right - e.clientX < 7 ? "r" : null;
		if (r.width < 22) edge = null;
		// Alt + drag a video clip's end (or start): hold that frame as a still for as long as you drag (Camtasia's extend frame)
		if (edge && e.altKey && c.type === "video") {
			var gh = document.createElement("div"); gh.className = "vd-holdghost"; clipEl.parentNode.appendChild(gh);
			drag = { mode: "hold", edge: edge, c: c, x0: e.clientX, el: clipEl, gh: gh, secs: 0, moved: false };
			holdDraw(); inner.setPointerCapture(e.pointerId); e.preventDefault(); return;
		}
		var prim = VE.selected().filter(unlocked), ids = e.altKey ? prim.map(function (x) { return x.id; }) : V.withLinks(VE.P, prim.map(function (x) { return x.id; }));   // linked partners move along (Alt: just this clip)
		var group = ids.map(function (id) { return V.clip(VE.P, id); }).filter(function (x) { return x && unlocked(x); });
		drag = { mode: edge ? "trim" : "move", edge: edge, c: c, x0: e.clientX, t0: t, snap: JSON.stringify(VE.P), prim: prim.length, orig: group.map(function (x) { return { c: x, start: x.start, in: x.in, out: x.out, track: x.track, anims: x.anims ? JSON.stringify(x.anims) : null }; }), moved: false, el: clipEl };
		inner.setPointerCapture(e.pointerId); e.preventDefault();
	});
	function holdDraw() {
		var d = drag, r = d.el.getBoundingClientRect(), pr = (d.gh.offsetParent || d.gh.parentNode).getBoundingClientRect(), w = d.secs * VE.pps;
		var left = (d.edge === "r" ? r.right : r.left - w) - pr.left;
		Object.assign(d.gh.style, { left: left + "px", top: (r.top - pr.top) + "px", width: Math.max(2, w) + "px", height: r.height + "px" });
		d.gh.textContent = d.secs > 0 ? "Hold " + (+d.secs.toFixed(2)) + " s" : "";
	}
	// selection box: drawn in the timeline's own coordinates (it scrolls with it); near an edge the timeline scrolls on by itself
	function pickUpdate() {
		var d = drag; if (!d || d.mode !== "pick" || !d.box) return;
		var ir = inner.getBoundingClientRect(), x1 = d.lx - ir.left, y1 = d.ly - ir.top;
		var l = Math.max(HEAD, Math.min(d.x0, x1)), r = Math.max(HEAD, Math.max(d.x0, x1)), tp = Math.max(0, Math.min(d.y0, y1)), bt = Math.max(d.y0, y1);
		Object.assign(d.box.style, { left: l + "px", top: tp + "px", width: Math.max(0, r - l) + "px", height: (bt - tp) + "px" });
		var L = ir.left + l, R = ir.left + r, Tp = ir.top + tp, B = ir.top + bt, seen = {}, sel = d.base.slice();
		sel.forEach(function (id) { seen[id] = 1; });
		rows.querySelectorAll(".vd-clip").forEach(function (el) {
			var b = el.getBoundingClientRect(), id = el.getAttribute("data-id");
			if (b.right > L && b.left < R && b.bottom > Tp && b.top < B && !seen[id]) { seen[id] = 1; sel.push(id); }
		});
		if (sel.join() !== VE.sel.join()) { VE.sel = sel; VE.emit("select"); markSel(); }
	}
	function pickScroll() {
		var d = drag; if (!d || d.mode !== "pick") return;
		var b = sc.getBoundingClientRect(), E = 40, dx = 0, dy = 0;
		if (d.lx > b.right - E) dx = Math.ceil((d.lx - (b.right - E)) / 2); else if (d.lx < b.left + HEAD + E) dx = -Math.ceil((b.left + HEAD + E - d.lx) / 2);
		if (d.ly > b.bottom - E) dy = Math.ceil((d.ly - (b.bottom - E)) / 2); else if (d.ly < b.top + RULER + E) dy = -Math.ceil((b.top + RULER + E - d.ly) / 2);
		if (!dx && !dy) return;
		var x0 = sc.scrollLeft, y0 = sc.scrollTop; sc.scrollLeft += V.clamp(dx, -40, 40); sc.scrollTop += V.clamp(dy, -40, 40);
		if (sc.scrollLeft !== x0 || sc.scrollTop !== y0) pickUpdate();
	}
	function mag(id) { var q = V.track(VE.P, id); return !!(q && q.mag); }
	inner.addEventListener("pointermove", function (e) {
		if (!drag) { var ce = e.target.closest && e.target.closest(".vd-clip"); if (ce) { var r = ce.getBoundingClientRect(); ce.style.cursor = (r.width >= 22 && (e.clientX - r.left < 7 || r.right - e.clientX < 7)) ? "ew-resize" : "grab"; } return; }
		if (drag.mode === "scrub") { VE.preview.seek(x2t(e.clientX)); return; }
		if (drag.mode === "range") {
			if (Math.abs(e.clientX - drag.x0) < 3) return; var rt = V.clamp(x2t(e.clientX), 0, V.duration(VE.P));
			if (!e.altKey) snapPts([]).forEach(function (q) { if (Math.abs(q - x2t(e.clientX)) * VE.pps < 7) rt = q; });
			if (Math.abs(rt - drag.from) >= 0.05) VE.preview.setRange({ a: drag.from, b: rt }); return;
		}
		if (drag.mode === "pick") {
			drag.lx = e.clientX; drag.ly = e.clientY;
			if (!drag.moved && Math.abs(e.clientX - drag.x0 - inner.getBoundingClientRect().left) < 4 && Math.abs(e.clientY - drag.y0 - inner.getBoundingClientRect().top) < 4) return;
			if (!drag.moved) { drag.moved = true; drag.box = document.createElement("div"); drag.box.className = "vd-marquee"; inner.appendChild(drag.box); drag.timer = setInterval(pickScroll, 16); }
			pickUpdate(); return;
		}
		if (drag.mode === "anim") {
			var ddx = e.clientX - drag.x0; if (drag.locked || (!drag.moved && Math.abs(ddx) < 3)) return; drag.moved = true;
			var ac = drag.c, aa = drag.a, len = V.dur(ac), dta = ddx / VE.pps, lo = Math.min(0, drag.t0), sn = T.snap && !e.altKey ? 8 / VE.pps : 0;
			function snapRel(r) { if (!sn) return r; var pts = [VE.t - ac.start, 0, len]; (ac.anims || []).forEach(function (o) { if (o !== aa) pts.push(o.t, o.t + o.d); }); return V.snap(r, pts, sn).t; }
			if (drag.edge === "l") { var end = drag.t0 + drag.d0, nt = V.clamp(snapRel(drag.t0 + dta), lo, end - 0.05); aa.t = nt; aa.d = end - nt; }
			else if (drag.edge === "r") { var ne = V.clamp(snapRel(drag.t0 + drag.d0 + dta), drag.t0 + 0.05, Math.max(len, drag.t0 + drag.d0)); aa.d = ne - drag.t0; }
			else { var st = drag.t0 + dta, s1 = snapRel(st), s2 = snapRel(st + drag.d0) - drag.d0; st = Math.abs(s1 - st) <= Math.abs(s2 - st) ? s1 : s2; aa.t = V.clamp(st, lo, Math.max(lo, len - drag.d0)); }
			aa.t = Math.round(aa.t * 1e4) / 1e4; aa.d = Math.round(aa.d * 1e4) / 1e4;
			T.render(); VE.preview.draw(); VE.emit("live"); return;
		}
		if (drag.mode === "track") {
			// the grabbed row follows the pointer; the rows it passes slide out of its way; the order changes on release
			var dy0 = e.clientY - drag.y0; if (!drag.moved && Math.abs(dy0) < 4) return;
			if (!drag.moved) { drag.moved = true; rows.classList.add("is-tdragging"); drag.row.classList.add("is-tdrag"); }
			var R = drag.rects, f = drag.from, me = R[f], kind = drag.tr.kind, lo = f, hi = f;
			while (lo > 0 && R[lo - 1].kind === kind) lo--; while (hi < R.length - 1 && R[hi + 1].kind === kind) hi++;
			var minDy = R[lo].top - me.top, maxDy = R[hi].top + R[hi].h - (me.top + me.h), dy = V.clamp(dy0, minDy, maxDy), to = f;
			var topY = me.top + dy, botY = topY + me.h;   // passing half of a neighbour (with the grabbed row's top going up, its bottom going down) swaps them
			for (var i = lo; i <= hi; i++) { if (i < f && topY < R[i].top + R[i].h / 2) { to = i; break; } }
			for (var j = hi; j >= lo; j--) { if (j > f && botY > R[j].top + R[j].h / 2) { to = j; break; } }
			drag.to = to; drag.row.style.transform = "translateY(" + dy + "px)";
			drag.all.forEach(function (r, k) { if (k === f) return; var sh = (to < f && k >= to && k < f) ? me.h : (to > f && k > f && k <= to) ? -me.h : 0; r.style.transform = sh ? "translateY(" + sh + "px)" : ""; });
			return;
		}
		if (drag.mode === "rowh") {   // the grip is the layer's top edge: it follows the pointer and the layer's bottom (and the layers below) stay put
			drag.moved = true; var oldH = V.rowH(drag.tr, VE.P);
			drag.tr.h = V.clamp(Math.round(drag.h0 - (e.clientY - drag.y0)), V.ROW_MIN, V.ROW_MAX);
			var dh = V.rowH(drag.tr, VE.P) - oldH; T.render();
			if (dh) { var need = sc.scrollTop + dh - (sc.scrollHeight - sc.clientHeight); if (need > 0) setPad(sc.scrollHeight + need); sc.scrollTop += dh; }
			return;
		}
		if (drag.mode === "hold") {
			var hx = (e.clientX - drag.x0) * (drag.edge === "r" ? 1 : -1), fr = 1 / VE.P.fps; drag.moved = drag.moved || Math.abs(hx) > 3;
			drag.secs = Math.max(0, Math.round(hx / VE.pps / fr) * fr); holdDraw(); return;
		}
		var dx = e.clientX - drag.x0; if (!drag.moved && Math.abs(dx) < 3 && drag.mode === "move" && !rowAt(e.clientY, drag.c)) return;
		drag.moved = true; var dt = dx / VE.pps, ign = {}; drag.orig.forEach(function (o) { ign[o.c.id] = 1; });
		if (drag.mode === "trim") {
			var c = drag.c, o = drag.orig.filter(function (q) { return q.c === c; })[0] || { start: c.start, in: c.in, out: c.out, anims: c.anims ? JSON.stringify(c.anims) : null };
			Object.assign(c, { start: o.start, in: o.in, out: o.out, anims: o.anims ? JSON.parse(o.anims) : null });
			var want = (drag.edge === "l" ? o.start : V.end(c)) + dt, isMag = mag(c.track);
			if (T.snap && !e.altKey) want = V.snap(want, snapPts(ign), 8 / VE.pps).t;
			var nb = V.onTrack(VE.P, c.track).filter(function (x) { return x !== c; }), lo = 0, hi = Infinity;
			if (!isMag) nb.forEach(function (x) { if (V.end(x) <= o.start + 1e-4) lo = Math.max(lo, V.end(x)); if (x.start >= V.end(c) - 1e-4) hi = Math.min(hi, x.start); });
			if (isMag && drag.edge === "l") want = o.start + dt;   // magnetic: the edge follows the pointer, no snapping
			Object.assign(c, V.trim(c, drag.edge, want, { mediaDur: VE.mediaDur(c), lo: lo, hi: hi, minDur: 1 / VE.P.fps, mag: isMag }));
			// linked partners get the same trim
			var grow = V.dur(c) - (o.out - o.in) / (c.speed || 1);
			if (isMag) {   // put the other clips back where they were, then let the partners' (non-magnetic) tracks ripple by the same amount
				var keep0 = JSON.parse(drag.snap), was = {}; keep0.clips.forEach(function (x) { was[x.id] = x; });
				VE.P.clips.forEach(function (x) { if (!ign[x.id] && was[x.id]) x.start = was[x.id].start; });
			}
			// the other selected clips get the same edge moved by the same amount (Camtasia); each stops at its own neighbours / file length
			var dEdge = drag.edge === "l" ? c.start - o.start : V.end(c) - (o.start + (o.out - o.in) / (c.speed || 1));
			drag.orig.forEach(function (q) {
				if (q.c === c || (c.link && q.c.link === c.link) || drag.prim < 2) return;
				Object.assign(q.c, { start: q.start, in: q.in, out: q.out, anims: q.anims ? JSON.parse(q.anims) : null });
				var qm = mag(q.c.track), qe = q.start + (q.out - q.in) / (q.c.speed || 1), qlo = 0, qhi = Infinity;
				if (!qm) V.onTrack(VE.P, q.c.track).forEach(function (x) { if (ign[x.id]) return; if (V.end(x) <= q.start + 1e-4) qlo = Math.max(qlo, V.end(x)); if (x.start >= qe - 1e-4) qhi = Math.min(qhi, x.start); });
				Object.assign(q.c, V.trim(q.c, drag.edge, (drag.edge === "l" ? q.start : qe) + dEdge, { mediaDur: VE.mediaDur(q.c), lo: qlo, hi: qhi, minDur: 1 / VE.P.fps, mag: qm }));
				if (qm) V.pack(VE.P, q.c.track);
			});
			drag.orig.forEach(function (q) {
				if (q.c === c || !c.link || q.c.link !== c.link) return;
				q.c.start = c.start; q.c.in = c.in; q.c.out = c.out;
				if (isMag && !mag(q.c.track)) V.onTrack(VE.P, q.c.track).forEach(function (x) { if (!ign[x.id] && x.start >= q.start + (q.out - q.in) / (q.c.speed || 1) - 1e-4) x.start = Math.max(0, x.start + grow); });
			});
			drag.bad = drag.orig.some(function (q) { return q.c !== c && !mag(q.c.track) && !V.canPlace(VE.P, q.c.track, q.c.start, V.dur(q.c), ign); });
			if (isMag) V.pack(VE.P, c.track);
			V.syncLinks(VE.P);
		} else {
			// move: the clip under the pointer snaps, the others keep their distance; the clip under the pointer may change track
			var p0 = drag.orig.filter(function (q) { return q.c === drag.c; })[0], ns = Math.max(0, p0.start + dt);
			if (T.snap && !e.altKey) { var d = V.dur(drag.c), pts = snapPts(ign), a = V.snap(ns, pts, 8 / VE.pps), b = V.snap(ns + d, pts, 8 / VE.pps); if (a.snapped) ns = a.t; else if (b.snapped) ns = b.t - d; }
			var shift = ns - p0.start; drag.orig.forEach(function (o) { if (o.start + shift < 0) shift = -o.start; });
			// up / down: the clip under the pointer goes to the row under the pointer; the other clips of the same kind (video or sound) move the same number of rows, linked partners of the other kind stay on their track
			var newTrack = rowAt(e.clientY, drag.c), tmap = trackShift(drag, newTrack);
			// magnetic tracks: start from the state before the drag so their clips do not drift while the pointer moves
			var keep = JSON.parse(drag.snap), byId = {}; keep.clips.forEach(function (x) { byId[x.id] = x; });
			VE.P.clips.forEach(function (x) { if (!ign[x.id] && byId[x.id] && mag(x.track)) x.start = byId[x.id].start; });
			drag.orig.forEach(function (o) { o.c.start = o.start + shift; o.c.track = tmap && tmap[o.c.id] ? tmap[o.c.id] : o.track; });
			var touched = {};
			drag.orig.forEach(function (o) { touched[o.track] = 1; touched[o.c.track] = 1; });
			Object.keys(touched).forEach(function (tid) { if (!mag(tid)) return; var ms = drag.orig.filter(function (o) { return o.c.track === tid; }); if (ms.length === 1) V.magnetInsert(VE.P, tid, ms[0].c.id, ms[0].c.start); else V.pack(VE.P, tid); });
			if (drag.orig.some(function (o) { return mag(o.c.track); })) V.syncLinks(VE.P);
			drag.bad = drag.orig.some(function (o) { return !mag(o.c.track) && !V.canPlace(VE.P, o.c.track, o.c.start, V.dur(o.c), ign); });
			if (drag.bad && drag.orig.length === 1) { var f = V.fitOnTrack(VE.P, drag.c.track, drag.c.start, V.dur(drag.c), ign); if (f != null && Math.abs(f - drag.c.start) < 2.5 * Math.max(1, V.dur(drag.c))) { drag.c.start = f; drag.bad = false; } }
		}
		T.render(); var el = rows.querySelector('.vd-clip[data-id="' + drag.c.id + '"]'); if (el && drag.bad) el.classList.add("is-bad");
		VE.emit("live");
	});
	// new track per clip id when the dragged clip goes to row newTrack, or null (no vertical move / a clip would land outside or on a locked track)
	function trackShift(d, newTrack) {
		var p0 = d.orig.filter(function (q) { return q.c === d.c; })[0]; if (!newTrack || !p0 || newTrack === p0.track) return null;
		var kind = V.kindFor(d.c.type), list = VE.P.tracks.filter(function (t) { return t.kind === kind; }).map(function (t) { return t.id; });
		var delta = list.indexOf(newTrack) - list.indexOf(p0.track), out = {};
		for (var i = 0; i < d.orig.length; i++) {
			var o = d.orig[i]; if (V.kindFor(o.c.type) !== kind) continue;
			var j = list.indexOf(o.track) + delta, tr = V.track(VE.P, list[j]); if (j < 0 || j >= list.length || !tr || tr.lock) return null;
			out[o.c.id] = list[j];
		}
		return out;
	}
	function rowAt(clientY, c) {
		var row = null; rows.querySelectorAll(".vd-trow").forEach(function (r) { var b = r.getBoundingClientRect(); if (clientY >= b.top && clientY < b.bottom) row = r; });
		if (!row) return null; var tr = V.track(VE.P, row.getAttribute("data-track"));
		return tr && !tr.lock && tr.kind === V.kindFor(c.type) ? tr.id : null;
	}
	function finish() {
		if (!drag) return;
		var d = drag; drag = null;
		if (d.mode === "pick") {
			clearInterval(d.timer); if (d.box) d.box.remove();
			if (!d.moved) { if (!d.add && (VE.sel.length || VE.animSel)) { VE.sel = []; VE.animSel = null; VE.emit("select"); markSel(); } VE.preview.seek(d.t); }
			return;
		}
		if (d.mode === "rowh") { trimPad(); if (d.moved) VE.commit("Layer height"); return; }
		if (d.mode === "hold") { d.gh.remove(); if (d.secs > 0) VE.holdFrame(d.c, d.secs, d.edge === "r" ? "end" : "start"); else VE.emit("notice", "Alt + drag a video clip's end (or start) outwards to hold that frame."); return; }
		if (d.mode === "track") {
			rows.classList.remove("is-tdragging"); d.all.forEach(function (r) { r.style.transform = ""; });
			if (d.moved && d.to !== d.from) { var tg = V.track(VE.P, d.all[d.to].getAttribute("data-track")), L = VE.P.tracks; L.splice(L.indexOf(d.tr), 1); L.splice(L.indexOf(tg) + (d.to > d.from ? 1 : 0), 0, d.tr); VE.commit("Move layer"); }
			else T.render();
			return;
		}
		if (d.mode === "anim") {
			if (d.moved) { d.c.anims = V.cleanAnims(d.c.anims); VE.commit(d.edge ? "Animation length" : "Move animation"); }
			else VE.preview.seek(Math.min(V.end(d.c) - 1e-3, d.c.start + d.a.t + d.a.d));   // a click jumps to its end, ready to drag the clip there in the preview
			return;
		}
		if (d.mode === "scrub" || d.mode === "range" || !d.moved) { T.render(); return; }
		if (d.bad) { VE.P = JSON.parse(d.snap); T.render(); VE.emit("live"); VE.emit("notice", "There is no room there: clips on one layer cannot overlap (turn on the magnet of a layer to have clips close up instead)."); return; }
		VE.commit(d.mode === "trim" ? "Trim" : "Move");
	}
	// right-click: a menu for the clip / empty spot / track header (built in app.js)
	inner.addEventListener("contextmenu", function (e) {
		var row = e.target.closest(".vd-trow"), ce = e.target.closest(".vd-clip"), head = e.target.closest(".vd-thead");
		if (!row && !e.target.closest("#vd-rulerwrap")) return;
		e.preventDefault(); drag = null;
		var c = ce ? V.clip(VE.P, ce.getAttribute("data-id")) : null;
		var mk = c && e.target.closest(".vd-an-mk"), aid = mk ? mk.getAttribute("data-aid") : null;   // on an animation's arrow: that one
		if (c && (VE.sel.indexOf(c.id) < 0 || aid !== VE.animSel)) { if (aid || VE.sel.indexOf(c.id) < 0) VE.sel = [c.id]; VE.animSel = aid; VE.emit("select"); markSel(); }
		if (VE.ctxMenu) VE.ctxMenu(e.clientX, e.clientY, { clip: c, anim: aid, track: row ? V.track(VE.P, row.getAttribute("data-track")) : null, head: !!head, t: head ? VE.t : Math.max(0, x2t(e.clientX)) });
	});
	inner.addEventListener("pointerup", finish); inner.addEventListener("pointercancel", finish);
	function markSel() { var s = {}; VE.sel.forEach(function (i) { s[i] = 1; }); rows.querySelectorAll(".vd-clip").forEach(function (el) { el.classList.toggle("is-sel", !!s[el.getAttribute("data-id")]); }); rows.querySelectorAll(".vd-an-mk").forEach(function (el) { el.classList.toggle("is-sel", el.getAttribute("data-aid") === VE.animSel); }); }
	T.markSel = markSel;
	function trackAction(b) {
		var row = b.closest(".vd-trow"), tr = V.track(VE.P, row.getAttribute("data-track")), a = b.getAttribute("data-tact");
		if (a === "del") { VE.P.tracks = VE.P.tracks.filter(function (x) { return x !== tr; }); VE.commit("Delete layer"); return; }
		tr[a] = !tr[a];
		if (a === "mag" && tr.mag) VE.emit("notice", tr.name + " is magnetic: its clips close up to the left with no gaps.");
		VE.commit(a === "hide" ? "Hide track" : a === "mute" ? "Mute track" : a === "mag" ? (tr.mag ? "Magnetic track on" : "Magnetic track off") : "Lock track");
	}
	rows.addEventListener("dblclick", function (e) {
		var rg = e.target.closest("[data-rgrip]"); if (rg) { var gt = V.track(VE.P, rg.getAttribute("data-rgrip")); delete gt.h; VE.commit("Layer height"); return; }
		var n = e.target.closest(".vd-tname"); if (n) { var tr = V.track(VE.P, n.closest(".vd-trow").getAttribute("data-track")), nm = window.prompt("Track name", tr.name); if (nm) { tr.name = nm.slice(0, 40); VE.commit("Rename layer"); } return; }
		var ce = e.target.closest(".vd-clip"); if (ce) { var c = V.clip(VE.P, ce.getAttribute("data-id")); if (c && c.type === "text") VE.emit("editText", c); else if (V.isGroup(c)) VE.enterGroup(c.id); }
	});

	/* ---------- dropping media from the bin ---------- */
	// place media m at the time under clientX on the row under clientY (or the first fitting track); returns the new clip
	T.placeMedia = function (m, clientX, clientY, atTime, top) {
		var type = m.kind === "image" ? "image" : m.kind === "audio" ? "audio" : "video", kind = V.kindFor(type);
		var t = atTime != null ? atTime : clientX != null ? x2t(clientX) : VE.t, tr = null, isSnd = type === "audio";
		if (clientY != null) { var row = null; rows.querySelectorAll(".vd-trow").forEach(function (r) { var b = r.getBoundingClientRect(); if (clientY >= b.top && clientY < b.bottom) row = r; }); if (row) { var q = V.track(VE.P, row.getAttribute("data-track")); if (q && q.kind === kind && !q.lock) tr = q; } }
		var use = type === "image" ? [0, 5] : m.use || [0, m.dur], dur = use[1] - use[0];   // m.use = the chosen part of old footage (its file starts a little earlier)
		// no layer under the pointer: the lowest free layer that already holds the same sort of clip (sound with sound, pictures with pictures) or nothing
		// top = a narration: the top layer if it is free there and holds only sound (or nothing), else a new layer above all the others
		if (!tr && top) { var t0 = VE.P.tracks[0], cs0 = t0 && V.onTrack(VE.P, t0.id); tr = t0 && !t0.lock && !t0.mag && cs0.every(function (q) { return q.type === "audio"; }) && V.fitOnTrack(VE.P, t0.id, Math.max(0, t), dur) === Math.max(0, t) ? t0 : VE.addTrack("v"); }
		var tracks = tr ? [tr] : VE.P.tracks.filter(function (x) { if (x.lock) return false; var cs = V.onTrack(VE.P, x.id); return !cs.length || cs.every(function (q) { return (q.type === "audio") === isSnd; }); }).reverse();
		var c = V.clipDefaults({ id: V.uid("c"), type: type, media: m.id, track: null, start: 0, in: use[0], out: use[1] });
		for (var j = 0; j < tracks.length; j++) {
			if (tracks[j].mag) { c.track = tracks[j].id; c.start = Math.max(0, t); break; }
			var s = V.fitOnTrack(VE.P, tracks[j].id, Math.max(0, t), dur); if (s != null && (tr || Math.abs(s - t) < 1e-6)) { c.track = tracks[j].id; c.start = s; break; }
		}
		if (!c.track) { var nt = VE.addTrack(isSnd ? "a" : "v"); c.track = nt.id; c.start = Math.max(0, t); }
		if (type === "image" && m.w && m.h) c.scale = Math.min(1, 1 / Math.min(VE.P.w / m.w, VE.P.h / m.h));   // a picture comes in at its own pixel size (at most the frame)
		VE.P.clips.push(c); VE.sel = [c.id];
		if (V.track(VE.P, c.track).mag) V.magnetInsert(VE.P, c.track, c.id, c.start);
		if (VE.P.clips.length === 1 && type === "video" && m.w && !m.use) setProjectFromMedia(m);   // a small old film does not make the project small
		VE.commit("Add " + m.name);
		return c;
	};
	// append clips one after another at the end of a track (merging many videos in order)
	T.appendAll = function (list) {
		var vid = list.filter(function (m) { return m.kind !== "audio"; }), aud = list.filter(function (m) { return m.kind === "audio"; });
		function pick(snd) { return VE.P.tracks.filter(function (x) { if (x.lock) return false; var cs = V.onTrack(VE.P, x.id); return cs.length ? cs.every(function (q) { return (q.type === "audio") === snd; }) : true; }).slice(-1)[0]; }
		var vtr = pick(false), atr = pick(true); if (atr === vtr) atr = null;
		[[vid, vtr], [aud, atr]].forEach(function (q) {
			if (!q[0].length) return; var tr = q[1] || VE.addTrack(q[0][0].kind === "audio" ? "a" : "v");
			var at = V.onTrack(VE.P, tr.id).reduce(function (a, c) { return Math.max(a, V.end(c)); }, 0);
			q[0].forEach(function (m) {
				var type = m.kind === "image" ? "image" : m.kind === "audio" ? "audio" : "video", use = type === "image" ? [0, 5] : m.use || [0, m.dur], dur = use[1] - use[0];
				var c = V.clipDefaults({ id: V.uid("c"), type: type, media: m.id, track: tr.id, start: at, in: use[0], out: use[1] }); VE.P.clips.push(c); at += dur;
				if (VE.P.clips.length === 1 && type === "video" && m.w && !m.use) setProjectFromMedia(m);
			});
		});
		VE.commit("Add " + list.length + " clips");
	};
	function setProjectFromMedia(m) { VE.P.w = Math.max(2, Math.round(m.w / 2) * 2); VE.P.h = Math.max(2, Math.round(m.h / 2) * 2); VE.P.fps = Math.round((m.fps || 30) * 100) / 100 > 59 ? 60 : Math.abs(m.fps - 29.97) < 0.005 ? 29.97 : Math.max(10, Math.round(m.fps || 30)); VE.emit("notice", "The project took the size of the first video: " + VE.P.w + "×" + VE.P.h + ", " + VE.P.fps + " fps (change it under Project)."); }
	// a new layer named "Layer N" (the next free number); kind "a" = meant for sound: it goes at the bottom (or below nextTo), else at the top (or above nextTo)
	VE.addTrack = function (kind, nextTo, where) {
		var used = {}; VE.P.tracks.forEach(function (t) { used[t.name] = 1; });
		var n = VE.P.tracks.length + 1; while (used["Layer " + n]) n++;
		var tr = { id: V.uid("L"), kind: "v", name: "Layer " + n }, at = nextTo ? VE.P.tracks.indexOf(nextTo) : -1;
		if (at >= 0) VE.P.tracks.splice((where || (kind === "v" ? "above" : "below")) === "above" ? at : at + 1, 0, tr);
		else if (kind === "v") VE.P.tracks.splice(0, 0, tr); else VE.P.tracks.push(tr);
		return tr;
	};
	T.dragHint = function (clientX, clientY, on) {
		inner.classList.toggle("is-drop", !!on);
		if (on && clientX != null) { var t = x2t(clientX); $("vd-dropline").hidden = false; $("vd-dropline").style.left = t2x(t) + "px"; } else $("vd-dropline").hidden = true;
	};
	T.inside = function (clientX, clientY) { var b = sc.getBoundingClientRect(); return clientX >= b.left && clientX <= b.right && clientY >= b.top && clientY <= b.bottom; };

	VE.on("change", function () { T.render(); });
	var pcmRaf = {};
	VE.on("pcmReady", function (m) { if (pcmRaf[m.id]) return; pcmRaf[m.id] = requestAnimationFrame(function () { pcmRaf[m.id] = 0; rows.querySelectorAll(".vd-clip").forEach(function (el) { var c = V.clip(VE.P, el.getAttribute("data-id")); if (c && c.media === m.id) paintClip(el, true); }); }); });
	VE.on("thumbs", function (m) { rows.querySelectorAll(".vd-clip").forEach(function (el) { var c = V.clip(VE.P, el.getAttribute("data-id")); if (c && c.media === m.id) paintClip(el, true); }); });
	VE.on("time", function () { T.playhead(); });
	VE.on("select", markSel);
	if (window.ResizeObserver) new ResizeObserver(function () { drawRuler(); rows.querySelectorAll(".vd-clip").forEach(function (el) { paintClip(el, true); }); }).observe(sc);
})();

/* MES Video Editor export: every frame is drawn by the compositor from frames decoded with WebCodecs (one VideoDecoder per visible clip,
 * read straight from the file's sample table), encoded to H.264 with VideoEncoder; the sound is mixed in 48 kHz blocks (volume, fades,
 * cross-fades, speed, noise-removed versions) and encoded to AAC; mp4-muxer writes the MP4, straight to disk when a file was chosen. */
(function () {
	"use strict";
	var VE = window.VE; if (!VE) return;
	var V = VE.V;

	/* ---------- frames of one clip, in order ---------- */
	// Safari / iPhone: the AAC header comes wrapped in an MPEG-4 "ES descriptor"; written into the file like that, no player finds the sound. This takes the real
	// header (tag 5) out of it.
	function plainAac(meta) {
		var d = meta && meta.decoderConfig && meta.decoderConfig.description; if (!d) return meta;
		var u = d instanceof ArrayBuffer ? new Uint8Array(d) : new Uint8Array(d.buffer, d.byteOffset, d.byteLength), p = 0; if (u[0] !== 3) return meta;
		function len() { var n = 0, b; do { b = u[p++]; n = n * 128 + (b & 127); } while (b & 128 && p < u.length); return n; }
		p = 1; len(); var fl = u[p + 2]; p += 3; if (fl & 128) p += 2; if (fl & 64) p += 1 + u[p]; if (fl & 32) p += 2;
		if (u[p] !== 4) return meta; p++; len(); p += 13; if (u[p] !== 5) return meta; p++; var n = len();
		return Object.assign({}, meta, { decoderConfig: Object.assign({}, meta.decoderConfig, { description: u.slice(p, p + n) }) });
	}
	VE.plainAac = plainAac;
	// Safari / iPhone write the whole memory block behind a part of an array (15 MB of zeros after a short video, damage in a long one): give it exact copies
	function exact(w) {
		return Object.create(w, { write: { value: function (x) { var d = x && x.data; return w.write(d && ArrayBuffer.isView(d) && d.byteLength !== d.buffer.byteLength ? { type: x.type, position: x.position, data: d.slice() } : x); } } });   // the stream itself stays as it is (the desktop app's is locked)
	}
	// Android's browser engine loses a decoded frame on a canvas as soon as a filled path (a title's box) is drawn over it: the clip was black behind the title
	// in the exported file, though right in the preview. A copy of the frame in an ordinary canvas in memory stays. keep = where the canvas is kept (the reader).
	var ANDROID = /Android/i.test(navigator.userAgent);
	function steady(f, keep) {
		if (!ANDROID || !f || typeof VideoFrame === "undefined" || !(f instanceof VideoFrame)) return f;
		if (keep.cv && keep.cvOf === f) return keep.cv;
		var w = f.displayWidth, h = f.displayHeight, c = keep.cv; if (!c || c.width !== w || c.height !== h) { c = keep.cv = document.createElement("canvas"); c.width = w; c.height = h; keep.cx = c.getContext("2d", { willReadFrequently: true }); }
		keep.cx.clearRect(0, 0, w, h); keep.cx.drawImage(f, 0, 0, w, h); keep.cvOf = f; return c;
	}
	function VReader(m) { this.m = m; this.vt = m.vt; this.frames = []; this.sig = VE.signal(); this.dec = null; this.lastReq = -1; }
	VReader.prototype.start = function (s) {
		this.close(); var self = this, vt = this.vt;
		this.next = VE.keyBefore(vt, s); this.done = false; this.flushing = false; this.err = null;
		this.dec = new VideoDecoder({ output: function (f) { self.frames.push(f); self.sig.wake(); }, error: function (e) { self.err = e; self.sig.wake(); } });
		this.dec.configure({ codec: vt.codec, codedWidth: vt.cw, codedHeight: vt.ch, description: vt.desc });
		this.dec.addEventListener("dequeue", this.sig.wake);
	};
	VReader.prototype.feed = async function () {
		var vt = this.vt, i = this.next, j = Math.min(vt.n, i + 8), data = await VE.readSamples(this.m.file, vt, i, j);
		for (var k = 0; k < data.length; k++) this.dec.decode(new EncodedVideoChunk({ type: vt.key[i + k] ? "key" : "delta", timestamp: Math.round(vt.cts[i + k] * 1e6), duration: Math.round(vt.dur[i + k] * 1e6), data: data[k] }));
		this.next = j;
	};
	VReader.prototype.frameAt = async function (s) {
		var eps = 1e-4, vt = this.vt;
		if (!this.dec || s < this.lastReq - 1e-3) this.start(s);
		else { var kb = VE.keyBefore(vt, s); if (kb > this.next + 2 && this.frames.length && s > this.frames[this.frames.length - 1].timestamp / 1e6 + 1) this.start(s); }
		this.lastReq = s;
		while (true) {
			while (this.frames.length >= 2 && this.frames[1].timestamp / 1e6 <= s + eps) this.frames.shift().close();
			var last = this.frames.length ? this.frames[this.frames.length - 1].timestamp / 1e6 : -Infinity;
			if (last > s + eps || this.done) break;
			if (this.err) throw this.err;
			if (this.next < vt.n && this.dec.decodeQueueSize < 10) { await this.feed(); continue; }
			if (this.next >= vt.n && !this.flushing) { var self = this; this.flushing = true; this.dec.flush().then(function () { self.done = true; self.sig.wake(); }, function (e) { self.err = self.err || e; self.sig.wake(); }); continue; }
			await this.sig.wait(250);
		}
		return this.frames[0] || null;
	};
	VReader.prototype.close = function () { this.frames.forEach(function (f) { try { f.close(); } catch (e) { /* ignore */ } }); this.frames = []; if (this.dec) { try { this.dec.close(); } catch (e) { /* ignore */ } } this.dec = null; };

	/* ---------- sound ---------- */
	var RATE = 48000;
	async function mix(t0, n) {
		var out = [new Float32Array(n), new Float32Array(n)], p = VE.flat(VE.root), t1 = t0 + n / RATE;
		for (var j = 0; j < p.clips.length; j++) {
			var c = p.clips[j]; if (!VE.hasSound(c)) continue;
			if (t1 <= c.start - (c.xin || 0) || t0 >= V.end(c)) continue;
			var g = V.gainCurve(p, c, t0, n, RATE, VE.fxFn(c, p)), any = false; for (var k = 0; k < n; k += 64) if (g[k] > 0) { any = true; break; }
			if (!any) continue;
			var sp = c.speed || 1, s0 = V.srcAt(c, t0), s1 = V.srcAt(c, t1), buf = await VE.clipPcm(c, Math.max(0, s0 - 0.02), Math.max(0, s1) + 0.02);
			if (buf) V.mixInto(out, 0, n, buf, s0, sp / RATE, g);
		}
		V.limit(out);
		return out;
	}
	VE.mixAudio = mix;

	/* ---------- export ---------- */
	// o: { w, h, fps, quality, a, b (timeline range), handle (FileSystemFileHandle), onProgress(frac, text), cancelled() }
	VE.exportVideo = async function (o) {
		await VE.loadScript(VE.LIB.mp4);
		var p = VE.root, F = VE.flat(p), W = o.w, H = o.h, fps = o.fps, a = o.a || 0, b = o.b || V.duration(p), N = Math.max(1, Math.round((b - a) * fps)), failed = null, t00 = performance.now();
		if (!(b > a)) throw new Error("There is nothing to export: the timeline is empty.");
		if (o.onProgress) o.onProgress(0, "Loading fonts and analysing the sound for the audio effects..."); await VE.ensureFonts(); await VE.ensureAllFx(); if (VE.pxAll) { if (o.onProgress) o.onProgress(0, "Preparing the 3D parallax pictures..."); await VE.pxAll(); } if (VE.bgAll) await VE.bgAll();
		var missing = F.clips.filter(function (c) { if (V.isGfx(c)) return false; var m = VE.media(c.media); return !m || m.state !== "ready"; });
		if (missing.length) throw new Error("Some clips' media is missing or still being prepared (" + missing.map(function (c) { var m = VE.media(c.media); return m ? m.name : "?"; }).filter(function (x, i, s) { return s.indexOf(x) === i; }).slice(0, 3).join(", ") + "). Wait for it, or add the file again.");
		var cfg = { codec: V.avcCodec(W, H, fps), width: W, height: H, bitrate: V.bitrate(W, H, fps, o.quality), bitrateMode: "variable", framerate: fps, latencyMode: "quality", avc: { format: "avc" } }, sup = null;
		var hws = ["prefer-hardware", "no-preference", "prefer-software"];
		for (var q = 0; q < hws.length; q++) { cfg.hardwareAcceleration = hws[q]; try { sup = await VideoEncoder.isConfigSupported(cfg); } catch (e) { sup = null; } if (sup && sup.supported) break; }
		if (window.MESVideoHost && MESVideoHost.encoder) { var tried = await MESVideoHost.encoder(cfg); sup = tried ? { supported: true, config: tried } : null; }   // the phone app tries the encoder first
		if (!sup || !sup.supported) throw new Error("This browser cannot make H.264 video at " + W + "×" + H + ". Choose a smaller size.");
		var hasSound = F.clips.some(function (c) { return VE.hasSound(c); }), aOk = false;
		if (hasSound && window.AudioEncoder) { try { var as = await AudioEncoder.isConfigSupported({ codec: "mp4a.40.2", sampleRate: RATE, numberOfChannels: 2, bitrate: 192000 }); aOk = !!(as && as.supported); } catch (e) { aOk = false; } }
		var writable = null, target;
		if (o.handle) { writable = await o.handle.createWritable(); target = new Mp4Muxer.FileSystemWritableFileStreamTarget(exact(writable)); } else target = new Mp4Muxer.ArrayBufferTarget();
		var mopt = { target: target, video: { codec: "avc", width: W, height: H }, fastStart: o.handle ? false : "in-memory", firstTimestampBehavior: "offset" };
		if (Math.abs(fps - Math.round(fps)) < 1e-6) mopt.video.frameRate = Math.round(fps);
		if (aOk) mopt.audio = { codec: "aac", numberOfChannels: 2, sampleRate: RATE };
		var muxer = new Mp4Muxer.Muxer(mopt), sig = VE.signal();
		function fail(e) { if (!failed) failed = e instanceof Error ? e : new Error(String(e && e.message || e)); sig.wake(); }
		var venc = new VideoEncoder({ output: function (ch, meta) { try { muxer.addVideoChunk(ch, meta); } catch (e) { fail(e); } }, error: fail });
		venc.configure(sup.config || cfg); venc.addEventListener("dequeue", sig.wake);
		var aenc = null;
		if (aOk) { aenc = new AudioEncoder({ output: function (ch, meta) { try { muxer.addAudioChunk(ch, plainAac(meta)); } catch (e) { fail(e); } }, error: fail }); aenc.configure({ codec: "mp4a.40.2", sampleRate: RATE, numberOfChannels: 2, bitrate: 192000 }); }
		var canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(W, H) : Object.assign(document.createElement("canvas"), { width: W, height: H });
		// Android: a canvas in normal memory (see steady) also exports faster there
		var ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: ANDROID }); ctx.imageSmoothingQuality = "high";
		var readers = {}, audioPos = 0, total = b - a, keyEvery = Math.max(1, Math.round(fps * 2));
		async function audioUpTo(tt) {
			if (!aenc) return;
			while (!failed && audioPos < Math.min(tt, total) - 1e-9) {
				var n = Math.min(RATE, Math.round((Math.min(tt + 1, total) - audioPos) * RATE)); if (n <= 0) break;
				var L = await mix(a + audioPos, n), buf = new Float32Array(n * 2); buf.set(L[0], 0); buf.set(L[1], n);
				aenc.encode(new AudioData({ format: "f32-planar", sampleRate: RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(audioPos * 1e6), data: buf }));
				audioPos += n / RATE;
				while (!failed && aenc.encodeQueueSize > 8) await sig.wait(200);
			}
		}
		try {
			for (var i = 0; i < N; i++) {
				if (failed) throw failed;
				if (o.cancelled && o.cancelled()) throw new Error("Cancelled.");
				var t = a + i / fps, layers = V.layersAt(F, t), frames = {};
				for (var j = 0; j < layers.length; j++) {
					var c = layers[j].clip; if (c.type !== "video") continue;
					var m = VE.media(c.media), rd = readers[c.id] || (readers[c.id] = new VReader(m));
					frames[c.id] = steady(await rd.frameAt(Math.min(layers[j].src, Math.max(0, m.dur - 1e-3))), rd);
				}
				VE.draw(ctx, W, H, t, function (cl) {
					var m2 = VE.media(cl.media); if (!m2) return null;
					if (m2.kind === "image") return { img: m2.bitmap, w: m2.w, h: m2.h };
					var f = frames[cl.id]; return f ? { img: f, w: m2.w, h: m2.h, rot: m2.rot || 0 } : null;
				}, { export: true, project: p });
				var vf = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
				venc.encode(vf, { keyFrame: i % keyEvery === 0 }); vf.close();
				while (!failed && venc.encodeQueueSize > 4) await sig.wait(200);
				// readers of clips that are over
				Object.keys(readers).forEach(function (id) { var cc = V.clip(F, id); if (!cc || !(V.end(cc) >= t - 0.2) || (cc._w1 != null && cc._w1 < t - 0.2)) { readers[id].close(); delete readers[id]; } });
				await audioUpTo((i + 1) / fps);
				if (o.onProgress && (i % 3 === 0 || i === N - 1)) {
					var el = (performance.now() - t00) / 1000, fr = (i + 1) / N;
					o.onProgress(fr, "Frame " + (i + 1) + " of " + N + (fr > 0.02 ? " · about " + V.short(el / fr - el).replace(/\.\d$/, "") + " left" : "") + " · " + (el > 0.5 ? ((i + 1) / el).toFixed(1) + " fps" : ""));
				}
			}
			await audioUpTo(total);
			await venc.flush(); if (aenc) await aenc.flush();
			if (failed) throw failed;
			muxer.finalize();
		} catch (e) {
			try { if (writable) await writable.abort(); } catch (x) { /* ignore */ }
			throw e;
		} finally {
			Object.keys(readers).forEach(function (id) { readers[id].close(); });
			try { venc.close(); } catch (e) { /* ignore */ } try { if (aenc) aenc.close(); } catch (e) { /* ignore */ }
		}
		var secs = (performance.now() - t00) / 1000;
		if (writable) { await writable.close(); var f = await o.handle.getFile(); return { size: f.size, handle: o.handle, secs: secs, sound: aOk }; }
		var blob = new Blob([target.buffer], { type: "video/mp4" });
		return { blob: blob, size: blob.size, secs: secs, sound: aOk };
	};
	// one video clip's own picture at time t, at the file's size (for "Hold this frame")
	VE.clipFrame = async function (c, t) {
		var m = VE.media(c.media); if (!m || !m.vt) throw new Error("This clip's picture is not ready yet.");
		var L = V.layersAt(VE.P, t).filter(function (l) { return l.clip.id === c.id; })[0];
		var src = L ? L.src : c.in + (t - c.start) * (c.speed || 1);
		var rd = new VReader(m), cv = document.createElement("canvas"); cv.width = m.w; cv.height = m.h;
		try { var fr = await rd.frameAt(src); if (!fr) throw new Error("The frame could not be read."); VE.drawFrame(cv.getContext("2d"), fr, m.rot || 0, 0, 0, m.w, m.h); } finally { rd.close(); }
		return new Promise(function (r) { cv.toBlob(r, "image/png"); });
	};
	// a video file's picture at source time src as a PNG (held frames are remade from their video this way)
	VE.mediaFrame = async function (m, src) {
		if (!m || !m.vt) throw new Error("The video is not ready yet.");
		var rd = new VReader(m), cv = document.createElement("canvas"); cv.width = m.w; cv.height = m.h;
		try { var fr = await rd.frameAt(Math.max(0, src)); if (!fr) throw new Error("The frame could not be read."); VE.drawFrame(cv.getContext("2d"), fr, m.rot || 0, 0, 0, m.w, m.h); } finally { rd.close(); }
		return new Promise(function (r) { cv.toBlob(r, "image/png"); });
	};
	// one frame at project size from the preview's current state ("snapshot"); type = image/png (default), image/jpeg or image/webp
	VE.snapshot = async function (type, quality) {
		await VE.ensureFonts(); var p = VE.P, c = document.createElement("canvas"); c.width = p.w; c.height = p.h;
		var layers = V.layersAt(VE.flat(p), VE.t), frames = {}, readers = [];
		for (var j = 0; j < layers.length; j++) { var cl = layers[j].clip; if (cl.type !== "video") continue; var m = VE.media(cl.media); if (!m || !m.vt) continue; var rd = new VReader(m); readers.push(rd); frames[cl.id] = steady(await rd.frameAt(layers[j].src), rd); }
		VE.draw(c.getContext("2d", { willReadFrequently: ANDROID }), p.w, p.h, VE.t, function (cl) { var m = VE.media(cl.media); if (!m) return null; if (m.kind === "image") return { img: m.bitmap, w: m.w, h: m.h }; var f = frames[cl.id]; return f ? { img: f, w: m.w, h: m.h, rot: m.rot || 0 } : null; }, { export: true });
		readers.forEach(function (r) { r.close(); });
		type = type || "image/png";
		if (type === "image/jpeg") { var o = document.createElement("canvas"); o.width = c.width; o.height = c.height; var ox = o.getContext("2d"); ox.fillStyle = "#000"; ox.fillRect(0, 0, o.width, o.height); ox.drawImage(c, 0, 0); c = o; }
		return new Promise(function (r) { c.toBlob(r, type, type === "image/png" ? undefined : quality || 0.9); });
	};
})();

/* MES Video Editor: "Old footage" next to the free music, sounds and pictures: search the public film collections of the Internet Archive, look at
 * a film in place, choose a part, bring only that part in. The parts without a page are in footage-lib.js (MESFoot). app.js calls VE.initFootage(). */
(function () {
	"use strict";
	var VE = window.VE, F = window.MESFoot; if (!VE || !F) return;
	VE.initFootage = function (H) {
		var $ = function (id) { return document.getElementById(id); }, esc = VE.esc, V = VE.V, box = $("vd-ft"), list = $("vd-ft-list"), stat = $("vd-ft-stat"), KEY = "mes-video-editor:footage";
		var S = { q: "", years: "", len: "", color: "", coll: "", all: false }, page = 0, tok = 0, items = {}, recs = {}, D = null, started = false, busy = null;
		var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname), mock = /[?&]mock=1\b/.test(location.search);
		try { var sv = JSON.parse(localStorage.getItem(KEY) || "{}"); Object.keys(S).forEach(function (k) { if (typeof sv[k] === typeof S[k]) S[k] = sv[k]; }); } catch (e) { /* ignore */ }
		function keep() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } }
		[["years", F.YEARS], ["len", F.LENS], ["color", F.COLORS], ["coll", F.COLLS]].forEach(function (q) {
			var s = $("vd-ft-" + q[0]); s.innerHTML = q[1].map(function (x) { return '<option value="' + esc(x[0]) + '">' + esc(x[1]) + "</option>"; }).join("");
			s.value = S[q[0]]; if (s.selectedIndex < 0) { S[q[0]] = ""; s.value = ""; }
			s.onchange = function () { S[q[0]] = s.value; keep(); search(); };
		});
		$("vd-ft-sug").innerHTML = F.SUGGEST.map(function (x) { return '<option value="' + esc(x) + '">'; }).join("");
		$("vd-ft-all").checked = S.all; $("vd-ft-all").onchange = function () { S.all = this.checked; keep(); search(); };
		function chips() {
			$("vd-ft-chips").innerHTML = F.TOPICS.map(function (t) { return '<button type="button" data-q="' + esc(t[0]) + '" aria-pressed="' + (t[0] === S.q) + '">' + esc(t[1]) + "</button>"; }).join("");
			$("vd-ft-nara").href = "https://catalog.archives.gov/search?q=" + encodeURIComponent(S.q || "film") + "&typeOfMaterials=Moving%20Images";
		}
		$("vd-ft-chips").addEventListener("click", function (e) { var b = e.target.closest("[data-q]"); if (!b) return; S.q = b.getAttribute("data-q"); $("vd-ft-q").value = S.q; keep(); search(); });
		$("vd-ft-form").addEventListener("submit", function (e) { e.preventDefault(); S.q = $("vd-ft-q").value.trim(); keep(); search(); });
		$("vd-ft-more").onclick = function () { search(true); };

		/* ---------- the archive ---------- */
		async function getJson(url, ms) {
			var ac = new AbortController(), t = setTimeout(function () { ac.abort(); }, ms || 30000), r;
			try { r = await fetch(url, { signal: ac.signal, credentials: "omit" }); if (!r.ok) throw F.err("busy", "The archive did not answer (" + r.status + "). Try again in a minute."); return await r.json(); }
			catch (e) { if (e.code === "busy") throw e; throw F.err("net", navigator.onLine === false ? "No internet connection. The old films come from the Internet Archive; everything else in the editor works without it." : ac.signal.aborted ? "The archive is very slow right now. Try again in a few minutes." : "The archive could not be reached. Check the connection and try again."); }
			finally { clearTimeout(t); }
		}
		async function find(o) {
			if (mock) return F.mockSearch(o);
			try {   // now and then the archive's search answers "OK" with only an error in it: ask once more
				var j = await getJson(F.searchUrl(o)); if (j && j.response) return j;
				await new Promise(function (r) { setTimeout(r, 1200); }); j = await getJson(F.searchUrl(o)); if (j && j.response) return j;
				throw F.err("busy", "The archive's search has a hiccup right now. Try again in a minute, or use other words.");
			}
			catch (e) { if (!local || e.code !== "net") throw e; mock = true; return F.mockSearch(o); }   // a local preview without internet
		}
		// the full record (files, lengths), kept for the session
		function record(id) {
			if (!recs[id]) { recs[id] = mock ? Promise.resolve(F.mockRecord(id)) : getJson(F.HOST + "/metadata/" + encodeURIComponent(id)); recs[id].catch(function () { delete recs[id]; }); }
			return recs[id];
		}
		function longest(rec) { return F.films(rec.files).reduce(function (a, f) { return Math.max(a, f.dur); }, 0); }
		// some work on every item, a few at a time
		async function pool(arr, n, fn) { var i = 0; await Promise.all(Array.from({ length: n }, async function () { while (i < arr.length) { var x = arr[i++]; try { await fn(x); } catch (e) { /* that one stays without a length */ } } })); }

		/* ---------- results ---------- */
		function lic(r) { return '<span class="vd-mulic' + (r.ok ? r.credit ? " is-by" : "" : " is-no") + '" title="' + esc(F.rightsText(r)) + '">' + esc(r.name) + "</span>"; }
		function facts(it) { return [it.year || "no year", it.color].filter(Boolean).join(" · "); }
		function card(it) {
			return '<div class="vd-mupic vd-ftc" data-ft="' + esc(it.id) + '"><button type="button" class="vd-ftth" aria-label="Preview ' + esc(it.title) + '"><img loading="lazy" alt="" src="' + esc(mock ? "/video/img/logo.png" : it.thumb) + '"><i aria-hidden="true">&#9654;</i><span class="vd-ftlen"' + (it.dur ? "" : " hidden") + ">" + F.clock(it.dur) + "</span></button>" +
				'<b title="' + esc(it.title) + '">' + esc(it.title) + "</b><small>" + esc(facts(it)) + '</small><small title="' + esc(it.by) + '">' + esc(it.coll) + '</small><span class="vd-murow">' + lic(it.rights) + '<button type="button" class="vd-btn vd-sm vd-ftopen">Preview</button></span></div>';
		}
		async function search(more) {
			var my = ++tok; if (!more) { page = 0; items = {}; closeDetail(); list.innerHTML = ""; }
			started = true; chips(); $("vd-ft-more").hidden = true; stat.textContent = "Searching the archive…";
			var shown = 0, total = 0, pages = 1, looked = 0;
			try {
				do {
					page++; looked++;
					var j = await find(Object.assign({ page: page }, S)); if (my !== tok) return;
					total = j.response.numFound; pages = Math.ceil(total / F.PER);
					var its = (j.response.docs || []).map(F.item).filter(function (it) { return it && !items[it.id] && (S.all || it.rights.ok); });
					if (S.len) {   // the archive cannot filter by length, and many records do not state one: look it up in their file lists
						await pool(its.filter(function (it) { return !it.dur; }), 6, async function (it) { it.dur = longest(await record(it.id)); }); if (my !== tok) return;
						its = its.filter(function (it) { return F.lenOk(it.dur, S.len); });
					}
					its = F.rank(its, S.q);
					its.forEach(function (it) { items[it.id] = it; }); shown += its.length;
					list.insertAdjacentHTML("beforeend", its.map(card).join("")); lengths(its);
				} while (shown < 8 && page < pages && looked < 5);
				var n = Object.keys(items).length;
				stat.textContent = (mock ? "Sample results (no internet search here). " : "") + (n ? S.len ? n + " shown from the first " + Math.min(total, page * F.PER) + " of " + total.toLocaleString() + " films" : n + " of " + total.toLocaleString() + (total === 1 ? " film" : " films") : "Nothing found" + (S.years && S.years !== "any" ? ". Many films have no year in their record: try “Old” or “Any time”." : S.all ? ". Try fewer or other words." : ". Try fewer or other words, or tick the box to see films without a clear licence too."));
				$("vd-ft-more").hidden = page >= pages;
			} catch (e) { if (my !== tok) return; page = Math.max(0, page - 1); stat.textContent = e.message || String(e); $("vd-ft-more").hidden = !Object.keys(items).length; }
		}
		// lengths missing in the search result are looked up only for the cards that come into view
		var io = window.IntersectionObserver ? new IntersectionObserver(function (es) {
			es.forEach(function (e) {
				if (!e.isIntersecting) return; io.unobserve(e.target); var it = items[e.target.getAttribute("data-ft")]; if (!it || it.dur) return;
				record(it.id).then(function (r) { setLen(it, longest(r)); }, function () { /* no length then */ });
			});
		}) : null;
		function cardOf(id) { return list.querySelector('.vd-ftc[data-ft="' + id + '"]'); }
		function lengths(its) { if (io && !mock) its.forEach(function (it) { if (!it.dur) { var c = cardOf(it.id); if (c) io.observe(c); } }); }
		function setLen(it, s) { if (!s) return; it.dur = s; var c = cardOf(it.id), l = c && c.querySelector(".vd-ftlen"); if (l) { l.textContent = F.clock(s); l.hidden = false; } }
		list.addEventListener("click", function (e) { var c = e.target.closest(".vd-ftc"); if (!c || !e.target.closest("button")) return; var id = c.getAttribute("data-ft"); if (D && D.it.id === id) closeDetail(); else open(items[id], c); });

		/* ---------- one film: look, choose the part, add ---------- */
		function closeDetail() { if (!D) return; if (busy) busy.abort(); var d = D; D = null; d.vid.pause(); d.vid.removeAttribute("src"); d.vid.load(); d.el.remove(); var c = cardOf(d.it.id); if (c) c.classList.remove("is-open"); }
		async function open(it, c) {
			closeDetail(); c.classList.add("is-open");
			var el = document.createElement("div"); el.className = "vd-ftd"; el.setAttribute("role", "group"); el.setAttribute("aria-label", it.title);
			el.innerHTML = '<div class="vd-ftdh"><b>' + esc(it.title) + '</b><button type="button" class="vd-btn vd-ico vd-sm" data-x aria-label="Close this film">&#10005;</button></div>' +
				'<video controls playsinline preload="metadata" class="vd-ftv"' + (mock ? "" : ' poster="' + esc(it.thumb) + '"') + "></video>" +
				'<label class="vd-f" data-filmf hidden><span>Film</span><select data-film></select></label>' +
				'<div class="vd-ftbar" data-bar><i class="vd-ftsel" data-sel></i><i class="vd-ftnow" data-now></i><button type="button" role="slider" class="vd-fth" data-h="a" aria-label="Start of the part" aria-valuemin="0"></button><button type="button" role="slider" class="vd-fth is-b" data-h="b" aria-label="End of the part" aria-valuemin="0"></button></div>' +
				'<div class="vd-ftio"><button type="button" class="vd-btn vd-sm" data-seta title="The part starts at the picture you see">Start here</button><input data-ta aria-label="Start time" inputmode="decimal" autocomplete="off"><span>to</span><input data-tb aria-label="End time" inputmode="decimal" autocomplete="off"><button type="button" class="vd-btn vd-sm" data-setb title="The part ends at the picture you see">End here</button></div>' +
				'<div class="vd-ftio"><button type="button" class="vd-btn vd-sm" data-play>&#9654; Play the part</button><span data-len></span></div>' +
				'<label class="vd-f" data-copyf><span>Copy</span><select data-copy></select></label><p class="vd-sub" data-cost>Reading the record…</p>' +
				'<div class="vd-ftio"><button type="button" class="vd-btn vd-primary" data-add disabled title="Put this part on the timeline at the playhead">+ Add this part</button><button type="button" class="vd-btn" data-bin disabled title="Add this part to your media only">Bin only</button></div>' +
				'<div class="vd-ftprog" data-prog hidden><progress max="1" aria-label="Reading the film"></progress><span data-ptext aria-live="polite"></span><button type="button" class="vd-btn vd-sm" data-stop>Cancel</button></div><p class="vd-ftbad" data-err role="alert" hidden></p>' +
				'<div class="vd-ftr" data-rights></div>';
			// under the row its card is in
			var after = c, top = c.offsetTop, n = c.nextElementSibling; while (n && n.classList.contains("vd-ftc") && Math.abs(n.offsetTop - top) < 8) { after = n; n = n.nextElementSibling; }
			after.after(el);
			var q = function (s) { return el.querySelector(s); }, d = D = { it: it, el: el, q: q, vid: q("video"), a: 0, b: 0, dur: 0, film: null, file: null, played: false, tried: {} };
			q("[data-x]").onclick = function () { closeDetail(); var b = c.querySelector("button"); if (b) b.focus(); };
			rights(d, it, ""); wire(d); el.scrollIntoView({ block: "nearest" });
			try {
				var rec = await record(it.id); if (D !== d) return;
				var full = F.item(Object.assign({ identifier: it.id }, rec.metadata)) || it; if (full.title === it.id) full.title = it.title; full.credit = F.credit(full); full.dur = it.dur; d.it = full;
				rights(d, full, F.plain([].concat((rec.metadata || {}).description || "").join(" ")));
				d.films = F.films(rec.files); if (!d.films.length) throw F.err("codec", "The archive has no copy of this film that a browser can play. Its source page may offer other formats.");
				if (d.films.length > 1) {
					var fs = q("[data-film]"); q("[data-filmf]").hidden = false;
					fs.innerHTML = d.films.map(function (f, i) { return '<option value="' + i + '">' + esc(f.name) + (f.dur ? " (" + F.clock(f.dur) + ")" : "") + "</option>"; }).join("");
					fs.onchange = function () { useFilm(d, d.films[+fs.value]); }; if (d.films.length >= 10 && window.MESSelect) window.MESSelect.enhance(fs, { placeholder: "Search films…", noun: "films" });
				}
				useFilm(d, d.films[0]);
			} catch (e) { if (D === d) { q("[data-cost]").textContent = ""; fail(d, e.message || String(e)); } }
		}
		function rights(d, it, about) {
			var r = it.rights, bx = d.q("[data-rights]");
			bx.innerHTML = '<p>' + lic(r) + " " + esc(F.rightsText(r)) + "</p>" + (r.says ? '<p>The record says: “' + esc(r.says.slice(0, 400)) + "”</p>" : "") + (r.url ? '<p><a href="' + esc(r.url) + '" target="_blank" rel="noopener">The licence</a></p>' : "") +
				'<p><a href="' + esc(it.page) + '" target="_blank" rel="noopener">Source page at the archive</a>' + (it.by ? " · " + esc(it.by) : "") + (it.year ? " · " + it.year : "") + "</p>" +
				"<p>What the record says comes from whoever put the film there; nobody guarantees it. Even a government film can contain music, scenes, logos or people that belong to someone else, so take care with those, above all with the sound.</p>" +
				(about ? "<details><summary>About this film</summary><p>" + esc(about.slice(0, 1200)) + (about.length > 1200 ? "…" : "") + "</p></details>" : "") +
				'<label class="vd-ftcr"><span>Credit line</span><textarea rows="3" readonly>' + esc(it.credit) + '</textarea></label><button type="button" class="vd-btn vd-sm" data-ccopy>Copy the credit</button>';
			bx.querySelector("[data-ccopy]").onclick = function () { var ta = bx.querySelector("textarea"); navigator.clipboard.writeText(it.credit).then(function () { H.toast("Credit copied."); }, function () { ta.select(); H.toast("Press Ctrl+C (Cmd+C on a Mac) to copy it."); }); };
		}
		function useFilm(d, film) {
			d.film = film; d.tried = {}; d.dur = film.dur; if (film.dur) setLen(items[d.it.id] || d.it, film.dur);
			var a = Math.min(5, film.dur * 0.1); d.a = Math.round(a * 10) / 10; d.b = Math.min(film.dur || 15, d.a + 10); if (d.b - d.a < 1) { d.a = 0; d.b = film.dur || 10; }
			var cs = d.q("[data-copy]"); cs.innerHTML = film.files.map(function (f, i) { return '<option value="' + i + '">' + (f.w ? f.w + "×" + f.h : "copy " + (i + 1)) + ", whole film " + F.mb(f.size) + "</option>"; }).join("");
			cs.onchange = function () { useFile(d, film.files[+cs.value], true); }; d.q("[data-copyf]").hidden = film.files.length < 2;
			useFile(d, F.pick(film));
		}
		function useFile(d, f, keepTime) {
			var t = keepTime ? d.vid.currentTime : 0; d.file = f; d.q("[data-copy]").value = String(d.film.files.indexOf(f)); fail(d, "");
			var sh = F.shape(f.w, f.h), sq = sh[0] !== f.w; d.vid.style.aspectRatio = f.w ? sh[0] + " / " + sh[1] : ""; d.vid.style.objectFit = sq ? "fill" : "";
			d.vid.src = mock ? F.MOCK_FILE : F.playUrl(d.it.id, f.name); if (t) d.vid.currentTime = t;
			paint(d);
		}
		function fail(d, msg) { var p = d.q("[data-err]"); p.textContent = msg; p.hidden = !msg; }
		function paint(d) {
			var D0 = d.dur || 1, q = d.q, c = F.cost(d.file, d.dur, d.a, d.b), why = F.checkCost(c), len = d.b - d.a, smaller = d.film.files.filter(function (f) { return f.size < d.file.size * 0.75; }).length;
			q("[data-sel]").style.left = d.a / D0 * 100 + "%"; q("[data-sel]").style.right = 100 - d.b / D0 * 100 + "%";
			["a", "b"].forEach(function (k) { var h = q('[data-h="' + k + '"]'), i = q("[data-t" + k + "]"); h.style.left = d[k] / D0 * 100 + "%"; h.setAttribute("aria-valuemax", Math.round(D0)); h.setAttribute("aria-valuenow", d[k].toFixed(1)); h.setAttribute("aria-valuetext", F.clock(d[k], true)); if (document.activeElement !== i) i.value = F.clock(d[k], true); });
			q("[data-len]").textContent = F.clock(len, true) + " long, film " + F.clock(d.dur);
			var cp = q("[data-cost]"); cp.innerHTML = why ? "" : esc("Reads about " + F.mb(c.read) + ", keeps about " + F.mb(c.keep) + (c.read > F.WARN_READ ? ". The archive sends a film from its beginning, so a late part takes longer" + (smaller ? "; the smaller copy is quicker" : "") : "") + ".") + (mock ? "" : ' <a href="' + esc(F.partUrl(d.it.id, d.file.name, d.a, d.b)) + '" target="_blank" rel="noopener" title="Opens the cut film in a new tab: save it there and drop it into the editor">Open just this part at the archive</a>');
			if (why) { cp.textContent = why; } cp.classList.toggle("is-bad", !!why);
			q("[data-add]").disabled = q("[data-bin]").disabled = !!why || !!busy || !(len >= 0.1);
		}
		function setAB(d, k, t) {
			var max = d.dur || Infinity; t = Math.round(t * 10) / 10;
			if (k === "a") { d.a = V.clamp(t, 0, Math.max(0, max - 0.2)); if (d.b < d.a + 0.2) d.b = Math.min(max, d.a + 10); } else { d.b = V.clamp(t, 0.2, max); if (d.a > d.b - 0.2) d.a = Math.max(0, d.b - 10); }
			d.played = false; paint(d);
		}
		function wire(d) {
			var q = d.q, vid = d.vid, bar = q("[data-bar]"), drag = null;
			vid.addEventListener("loadedmetadata", function () { if (!d.dur && isFinite(vid.duration)) { d.dur = vid.duration; d.b = Math.min(d.dur, d.a + 10); } if (d.film) paint(d); });
			vid.addEventListener("timeupdate", function () { if (!d.dur) return; q("[data-now]").style.left = Math.min(100, vid.currentTime / d.dur * 100) + "%"; if (d.played && vid.currentTime >= d.b) { vid.pause(); d.played = false; } });
			vid.addEventListener("pause", function () { q("[data-play]").innerHTML = "&#9654; Play the part"; }); vid.addEventListener("seeking", function () { if (d.played && (vid.currentTime < d.a - 0.5 || vid.currentTime > d.b + 0.5)) d.played = false; });
			vid.addEventListener("error", function () {   // a copy this browser cannot play: try the next one by itself
				if (D !== d || !d.film || !vid.getAttribute("src")) return; d.tried[d.file.name] = 1; var nx = d.film.files.filter(function (f) { return !d.tried[f.name]; })[0];
				if (nx) useFile(d, nx); else fail(d, "This film does not play here right now. The archive may be busy: try again in a minute, or open its source page.");
			});
			vid.addEventListener("play", function () { if (VE.preview && VE.preview.playing) VE.preview.pause(); });
			function play() { if (!vid.paused && d.played) { vid.pause(); return; } vid.currentTime = d.a; d.played = true; q("[data-play]").innerHTML = "&#10074;&#10074; Stop"; var p = vid.play(); if (p) p.catch(function () { d.played = false; q("[data-play]").innerHTML = "&#9654; Play the part"; }); }
			q("[data-play]").onclick = play;
			q("[data-seta]").onclick = function () { setAB(d, "a", vid.currentTime); }; q("[data-setb]").onclick = function () { setAB(d, "b", vid.currentTime); };
			["a", "b"].forEach(function (k) {
				var i = q("[data-t" + k + "]"); i.onchange = function () { var t = F.parseClock(i.value); if (t == null) { H.toast("Type a time like 1:25 or 85.5."); i.value = F.clock(d[k], true); return; } setAB(d, k, t); i.value = F.clock(d[k], true); vid.currentTime = d[k]; };
				var h = q('[data-h="' + k + '"]');
				h.addEventListener("keydown", function (e) { var s = e.shiftKey ? 10 : 1, x = { ArrowLeft: -s, ArrowDown: -s, ArrowRight: s, ArrowUp: s, PageDown: -30, PageUp: 30 }[e.key]; if (x == null) return; e.preventDefault(); e.stopPropagation(); setAB(d, k, d[k] + x); vid.currentTime = d[k]; });
			});
			function at(e) { var r = bar.getBoundingClientRect(); return V.clamp((e.clientX - r.left) / r.width, 0, 1) * d.dur; }
			bar.addEventListener("pointerdown", function (e) {
				if (e.button > 0 || !d.dur) return; var h = e.target.closest("[data-h]"); drag = h ? h.getAttribute("data-h") : "now"; bar.setPointerCapture(e.pointerId); if (h) h.focus(); if (drag === "now") vid.currentTime = at(e); e.preventDefault();
			});
			bar.addEventListener("pointermove", function (e) { if (!drag) return; var t = at(e); if (drag === "now") { vid.currentTime = t; return; } if (drag === "a") t = Math.min(t, d.b - 0.5); else t = Math.max(t, d.a + 0.5); setAB(d, drag, t); vid.currentTime = d[drag]; });
			["pointerup", "pointercancel"].forEach(function (n) { bar.addEventListener(n, function () { drag = null; }); });
			d.el.addEventListener("keydown", function (e) { if (e.key === "Escape") return; e.stopPropagation(); });   // the editor's own keys (space, I, O, arrows) stay out of the film's controls
			q("[data-add]").onclick = function () { add(d, false); }; q("[data-bin]").onclick = function () { add(d, true); }; q("[data-stop]").onclick = function () { if (busy) busy.abort(); };
		}
		async function add(d, binOnly) {
			if (busy) return; var it = d.it, a = d.a, b = d.b, ac = busy = new AbortController(), q = d.q, pr = q("[data-prog]"), bar = pr.querySelector("progress"), tx = q("[data-ptext]"), slow = false, est = F.cost(d.file, d.dur, a, b).read;
			var tl = VE.t; fail(d, ""); pr.hidden = false; bar.removeAttribute("value"); tx.textContent = "Asking the archive…"; paint(d); d.vid.pause();
			try {
				var r = await F.cutPart({ url: mock ? F.MOCK_FILE : F.readUrl(it.id, d.file.name), a: a, b: b, signal: ac.signal, onSlow: function (x) { slow = x; if (x) tx.textContent = "The archive is slow right now, still waiting…"; },
					onProgress: function (p) { var need = p.need || est, left = (need - p.read) / Math.max(1, p.bps); bar.value = Math.min(1, p.read / need); if (!slow) tx.textContent = F.mb(p.read) + " of " + F.mb(need) + (left > 3 && p.read > 2e6 ? ", about " + (left > 90 ? Math.round(left / 60) + " min" : Math.round(left) + " s") + " left" : ""); } });
				bar.removeAttribute("value"); tx.textContent = "Opening it…"; q("[data-stop]").disabled = true;
				var m = (await VE.addFiles([new File([r.blob], F.fileName(it, a, b), { type: "video/mp4" })]))[0];
				if (!m || m.state !== "ready") throw new Error((m && m.status) || "That part could not be opened.");
				m.use = [r.lead, Math.min(m.dur, r.lead + r.len)]; m.attribution = it.credit;   // the file begins at a key frame a little earlier: the clip shows only the chosen part
				var cr = VE.P.credits = VE.P.credits || []; if (!cr.some(function (c) { return c.id === "ia:" + it.id; })) cr.push({ id: "ia:" + it.id, text: it.credit, lic: it.rights.id, k: "film" });
				if (binOnly) VE.commit("Add old footage"); else VE.tl.placeMedia(m, null, null, tl);
				H.credits();
				H.toast("“" + it.title + "” " + (binOnly ? "added to your media" : "added to the timeline") + ". " + (it.rights.ok ? it.rights.credit ? "Its credit is in “Credits for your video description”." : "Its source is in “Credits for your video description”." : "Its record gives no clear licence: check the rights before you publish."), 6000);
			} catch (e) { if (e.code !== "cancel") fail(d, e.message || String(e)); else H.toast("Stopped."); }
			finally { busy = null; pr.hidden = true; q("[data-stop]").disabled = false; if (D === d) paint(d); }
		}

		$("vd-ft-q").value = S.q; chips();
		VE.footage = { search: function (o) { Object.assign(S, o || {}); return search(); }, state: function () { return { S: S, items: items, D: D, mock: mock }; } };   // for testing
		return { show: function (on) { box.hidden = !on; if (on && !started) search(); if (!on && D) D.vid.pause(); } };
	};
})();

/* MES Video Editor (mes.fm/video): the media bin, the inspector, menus, keyboard shortcuts, sound clean-up (noise removal through
 * window.MESDenoise from /main_js/denoise.js, loudness normalising with MESVed's R128 meter), project files and the export dialog.
 * The model / timeline maths are in lib.js (MESVed), the engine in core.js / preview.js / timeline.js / export.js. Nothing is uploaded. */
(function () {
	"use strict";
	var VE = window.VE; if (!VE) return;
	var V = VE.V, C = window.MESConv, $ = function (id) { return document.getElementById(id); }, app = $("vd-app"), esc = VE.esc;
	var KEY = "mes-video-editor:v1", UI = { win: false };
	try { var sv = JSON.parse(localStorage.getItem(KEY)); if (sv) Object.assign(UI, sv); } catch (e) { /* ignore */ }
	function saveUI() { try { localStorage.setItem(KEY, JSON.stringify(UI)); } catch (e) { /* ignore */ } }
	function download(blob, name) { var a = document.createElement("a"), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); }
	var toastT = 0;
	function toast(msg, ms) { var t = $("vd-toast"); t.textContent = msg; t.hidden = !msg; clearTimeout(toastT); if (msg) toastT = setTimeout(function () { t.hidden = true; }, ms || 4200); }
	VE.on("notice", function (m) { toast(m, 6000); });
	var support = { webcodecs: !!(window.VideoEncoder && window.VideoDecoder && window.AudioDecoder) };
	if (!support.webcodecs) toast("This browser cannot edit video here (no WebCodecs). Use Chrome, Edge or Brave on a computer.", 15000);

	/* ---------- media bin ---------- */
	var binSel = {};
	function binRow(m) {
		var meta = m.kind === "image" ? (m.w ? m.w + "×" + m.h : "picture") : (m.dur ? V.short(m.dur).replace(/\.\d$/, "") : "") + (m.w ? " · " + m.w + "×" + m.h : "") + (m.kind === "audio" ? " · sound" : "");
		var st = m.state === "ready" ? (m.converted ? "converted from " + esc(m.origName || "") : "") : m.state === "error" ? '<span class="vd-bad">' + esc(m.status) + "</span>" : m.state === "missing" ? '<span class="vd-bad">' + esc(m.status) + "</span>" : esc(m.status || "") + (m.pct ? '<i class="vd-mbar"><i style="width:' + Math.round(m.pct * 100) + '%"></i></i>' : "");
		var used = V.allClips(VE.root).filter(function (c) { return c.media === m.id; }).length;
		return '<div class="vd-mi' + (binSel[m.id] ? " is-sel" : "") + (m.state !== "ready" ? " is-wait" : "") + '" role="option" aria-selected="' + !!binSel[m.id] + '" data-mid="' + m.id + '" tabindex="0">' +
			'<canvas class="vd-mth" width="96" height="54" data-th="' + m.id + '"></canvas><div class="vd-mt"><div class="vd-mn" title="' + esc(m.name) + '">' + esc(m.name) + "</div><div class=\"vd-mm\">" + esc(meta) + (used ? " · on timeline" + (used > 1 ? " ×" + used : "") : "") + "</div><div class=\"vd-mm\">" + st + syncBadge(m) + (m.only && m.file ? ' <button type="button" class="vd-msync is-warn vd-monly" data-mdl="' + m.id + '" title="Never saved on your computer: starting a new project would lose it">⚠ only in this browser · Download</button>' : "") + "</div></div>" +
			'<span class="vd-mact"><button type="button" class="vd-btn vd-ico vd-sm" data-madd="' + m.id + '" title="Put it at the playhead" aria-label="Add ' + esc(m.name) + ' at the playhead"' + (m.state !== "ready" ? " disabled" : "") + '>+</button><button type="button" class="vd-btn vd-ico vd-sm" data-mrm="' + m.id + '" title="Remove from the project" aria-label="Remove ' + esc(m.name) + '">&times;</button></span></div>';
	}
	function renderBin() {
		var q = ($("vd-binsearch").value || "").toLowerCase().trim(), list = VE.bin.filter(function (m) { return !q || m.name.toLowerCase().indexOf(q) >= 0; });
		$("vd-binlist").innerHTML = list.length ? list.map(binRow).join("") : '<p class="vd-empty">' + (VE.bin.length ? "Nothing matches." : "No media yet.") + "</p>";
		list.forEach(paintThumb);
		$("vd-addsel").disabled = !Object.keys(binSel).some(function (id) { var m = VE.media(id); return m && m.state === "ready"; });
		$("vd-binhint").hidden = VE.bin.length > 2;
		var nu = unusedMedia().length, rb = $("vd-rmunused"); rb.hidden = !nu; rb.textContent = "Remove unused (" + nu + ")";
	}
	function unusedMedia() { var all = V.allClips(VE.root); return VE.bin.filter(function (m) { return m.state !== "working" && !all.some(function (c) { return c.media === m.id; }); }); }
	function paintThumb(m) {
		var cv = $("vd-binlist").querySelector('canvas[data-th="' + m.id + '"]'); if (!cv) return;
		var g = cv.getContext("2d"); g.fillStyle = "#1e293b"; g.fillRect(0, 0, 96, 54);
		var img = m.kind === "image" ? m.bitmap : m.thumbImg, iw = m.kind === "image" ? m.w : m.thumbW, ih = m.kind === "image" ? m.h : m.thumbH;
		if (img && iw) { var k = Math.min(96 / iw, 54 / ih); g.drawImage(img, 0, 0, iw, ih, (96 - iw * k) / 2, (54 - ih * k) / 2, iw * k, ih * k); }
		else if (m.kind === "audio" && m.peaks) { g.fillStyle = "#7dd3fc"; for (var x = 0; x < 96; x++) { var v = m.peaks[Math.floor(x / 96 * m.peaks.length)] / 255 * 24; g.fillRect(x, 27 - v, 1, v * 2 + 1); } }
		else { g.fillStyle = "#94a3b8"; g.font = "bold 12px Arial"; g.textAlign = "center"; g.fillText(m.kind === "audio" ? "SOUND" : (C.extOf(m.name) || "").toUpperCase(), 48, 31); }
	}
	/* clips whose file is missing: pick a file from the bin (or your computer) and every one of them uses it */
	function missGroups() {
		var g = {}, out = [];
		V.allClips(VE.root).forEach(function (c) {
			if (V.isGfx(c) || V.isGroup(c) || !c.media) return; var m = VE.media(c.media); if (m && m.state !== "missing") return;
			var x = g[c.media]; if (!x) { x = g[c.media] = { id: c.media, m: m, n: 0, end: 0, img: c.type === "image" }; out.push(x); }
			x.n++; x.end = Math.max(x.end, c.out || 0);
		});
		return out;
	}
	function missCands(gr) { return VE.bin.filter(function (m) { return m.state === "ready" && (gr.img ? m.kind === "image" : m.kind !== "image"); }); }
	function missGuess(gr, cands) {
		var best = null, bs = -1, nm = gr.m && (gr.m.origName || gr.m.name);
		cands.forEach(function (m) { var sc = (nm && (m.name === nm || m.origName === nm) ? 100 : 0) + (m.dur && m.dur >= gr.end - 0.2 ? 10 : 0) + (gr.m && gr.m.dur && m.dur && Math.abs(m.dur - gr.m.dur) < 1 ? 20 : 0); if (sc > bs) { bs = sc; best = m; } });
		return best;
	}
	var missEl = document.createElement("div"); missEl.id = "vd-miss"; missEl.className = "vd-miss"; var bh = app.querySelector(".vd-binhead"); bh.parentNode.insertBefore(missEl, bh.nextSibling);   // first, so it is seen even in a short panel
	var missFile = document.createElement("input"); missFile.type = "file"; missFile.hidden = true; missFile.accept = "video/*,audio/*,image/*,.avi,.mkv,.wmv,.flv,.mts,.m2ts,.trec"; document.body.appendChild(missFile);
	var missAll = document.createElement("input"); missAll.type = "file"; missAll.multiple = true; missAll.hidden = true; missAll.accept = missFile.accept; document.body.appendChild(missAll);
	missAll.onchange = function () { var fs = [].slice.call(missAll.files || []); missAll.value = ""; if (fs.length) importFiles(fs); };
	var missOpen = null;   // null = automatic: the list starts open for up to 3 missing files
	function renderMiss() {
		var gs = missGroups();
		missEl.hidden = !gs.length; if (!gs.length) { missEl.innerHTML = ""; return; }
		var nc = gs.reduce(function (a, g) { return a + g.n; }, 0), open = missOpen == null ? gs.length <= 3 : missOpen;
		var head = '<div class="vd-missh"><b>⚠ ' + (gs.length > 1 ? gs.length + " files are missing" : "1 file is missing") + " (" + nc + " clip" + (nc > 1 ? "s" : "") + ")</b>" +
			'<span class="vd-misst">' + (mdir.h ? "They are not in " + esc(mdir.h.name) + ". Link the folder they are in, or choose the files (same names relink by themselves)." : "Link the folder they are in and they come back by themselves (same file names), or choose the files.") + "</span>" +
			'<div class="vd-missr"><button type="button" class="vd-btn vd-sm vd-primary" data-mx="link">&#128193; ' + (mdir.h ? "Link another folder" : "Link the folder they are in") + "</button>" +
			'<button type="button" class="vd-btn vd-sm" data-mx="files">Choose the files…</button>' +
			(gs.length > 1 ? '<button type="button" class="vd-btn vd-sm" data-mx="tog" aria-expanded="' + open + '">' + (open ? "Hide the list ▴" : "Show the list (" + gs.length + ") ▾") + "</button>" : "") + "</div></div>";
		missEl.innerHTML = head + (open || gs.length === 1 ? '<div class="vd-missl">' + gs.map(function (gr) {
			var cands = missCands(gr), g = missGuess(gr, cands);
			return '<div class="vd-missg"><b>' + gr.n + " clip" + (gr.n > 1 ? "s" : "") + ": " + esc(gr.m ? gr.m.origName || gr.m.name : gr.n > 1 ? "their file" : "its file") + "</b>" +
				'<div class="vd-missr">' + (cands.length ? '<select data-ms="' + gr.id + '" aria-label="Use this file">' + cands.map(function (m) { return '<option value="' + m.id + '"' + (m === g ? " selected" : "") + ">" + esc(m.name) + "</option>"; }).join("") + '</select><button type="button" class="vd-btn vd-sm vd-primary" data-mc="' + gr.id + '">Use it</button>' : "") +
				'<button type="button" class="vd-btn vd-sm" data-mf="' + gr.id + '">' + (cands.length ? "Other file…" : "Choose the file…") + "</button></div></div>";
		}).join("") + "</div>" : "");
	}
	missEl.addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return; var id, x = b.getAttribute("data-mx");
		if (x === "link") { linkFolder(); return; } if (x === "files") { missAll.click(); return; }
		if (x === "tog") { missOpen = b.getAttribute("aria-expanded") !== "true"; renderMiss(); return; }
		if ((id = b.getAttribute("data-mc"))) { var sel = missEl.querySelector('select[data-ms="' + id + '"]'), to = sel && VE.media(sel.value); if (to) { var n = VE.repoint(id, to.id); toast(n + " clip" + (n > 1 ? "s" : "") + " now use " + to.name + "."); } }
		else if ((id = b.getAttribute("data-mf"))) { missFile.dataset.id = id; missFile.click(); }
	});
	missFile.onchange = function () {
		var f = missFile.files && missFile.files[0], id = missFile.dataset.id; missFile.value = ""; if (!f || !id) return;
		VE.addFiles([f]).then(function (out) { var m = out[0]; if (m && m.state === "ready") { var n = VE.repoint(id, m.id); toast(n + " clip" + (n > 1 ? "s" : "") + " now use " + m.name + "."); } });
	};
	VE.on("bin", renderMiss); VE.on("change", renderMiss); VE.on("mediaReady", renderMiss);
	VE.on("bin", renderBin);
	// keep "on timeline ×N" and the Remove unused count right when clips are added / deleted
	var useKey = "";
	VE.on("change", function () { var k = V.allClips(VE.root).map(function (c) { return c.media || ""; }).sort().join(","); if (k !== useKey) { useKey = k; renderBin(); } });
	VE.on("binItem", function (m) { var el = $("vd-binlist").querySelector('[data-mid="' + m.id + '"]'); if (!el) return renderBin(); var tmp = document.createElement("div"); tmp.innerHTML = binRow(m); el.replaceWith(tmp.firstChild); paintThumb(m); $("vd-addsel").disabled = !Object.keys(binSel).length; });
	VE.on("thumbs", function (m) { paintThumb(m); });
	$("vd-binsearch").addEventListener("input", renderBin);
	$("vd-binlist").addEventListener("click", function (e) {
		var b = e.target.closest("button"), id;
		if (b && (id = b.getAttribute("data-madd"))) { var m = VE.media(id); if (m && m.state === "ready") VE.tl.placeMedia(m, null, null, VE.t); return; }
		if (b && (id = b.getAttribute("data-mrm"))) { removeMedia(id); return; } if (b && (id = b.getAttribute("data-mdl"))) { var md = VE.media(id); if (md) { downloadMedia([md]); renderBin(); toast("Downloading " + md.name + "…"); } return; }
		var it = e.target.closest(".vd-mi"); if (!it) return; id = it.getAttribute("data-mid");
		if (!(e.ctrlKey || e.metaKey || e.shiftKey)) binSel = {};
		if (binSel[id]) delete binSel[id]; else binSel[id] = 1;
		renderBin();
	});
	$("vd-binlist").addEventListener("dblclick", function (e) { var it = e.target.closest(".vd-mi"); if (!it || e.target.closest("button")) return; var m = VE.media(it.getAttribute("data-mid")); if (m && m.state === "ready") VE.tl.placeMedia(m, null, null, VE.t); });
	$("vd-binlist").addEventListener("keydown", function (e) { var it = e.target.closest(".vd-mi"); if (!it) return; if (e.key === "Enter") { var m = VE.media(it.getAttribute("data-mid")); if (m && m.state === "ready") VE.tl.placeMedia(m, null, null, VE.t); e.preventDefault(); } });
	$("vd-rmunused").onclick = function () {
		var list = unusedMedia(); if (!list.length) return;
		var names = list.slice(0, 12).map(function (m) { return "• " + m.name; }).join("\n") + (list.length > 12 ? "\n… and " + (list.length - 12) + " more" : "");
		if (!window.confirm("Remove " + list.length + " file" + (list.length > 1 ? "s" : "") + " that no clip on the timeline uses?\n\n" + names + "\n\nThey are taken out of this project only: the files on your computer (and in your media / Narrations folder) stay where they are. This can't be undone.")) return;
		guardOnly(list, "Removing unused media", function () {
			list.forEach(function (m) { forget(m); });
			VE.commit("Remove unused media"); renderBin(); toast("Removed " + list.length + " unused file" + (list.length > 1 ? "s" : "") + " from the project.");
		});
	};
	/* media made in this browser (recordings, typed narrations) that were never written to the computer: m.only.
	   Anything that deletes stored media asks first and offers to download them, so a recording can't silently vanish. */
	function onlyHere(list) { return (list || VE.bin).filter(function (m) { return m.only && m.file && m.state !== "missing"; }); }
	function downloadMedia(list) {
		list.forEach(function (m, i) { setTimeout(function () { var a = document.createElement("a"); a.href = URL.createObjectURL(m.file); a.download = m.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000); }, i * 500); m.only = false; });
		if (list.length) VE.save();
	}
	function guardOnly(list, what, go) {
		var o = onlyHere(list); if (!o.length) return go();
		var names = o.slice(0, 8).map(function (m) { return "<li>" + esc(m.name) + "</li>"; }).join("") + (o.length > 8 ? "<li>… and " + (o.length - 8) + " more</li>" : "");
		dialog("<h3>" + o.length + " recording" + (o.length > 1 ? "s exist" : " exists") + " only in this browser</h3><p class=\"vd-dtxt\">" + esc(what) + " removes " + (o.length > 1 ? "them" : "it") + " for good: " + (o.length > 1 ? "they were" : "it was") + " never saved on your computer.</p><ul class=\"vd-dtxt\">" + names + "</ul>" +
			"<div class=\"vd-dlgact\"><button type=\"button\" class=\"vd-btn vd-primary\" id=\"vd-og-dl\">Download " + (o.length > 1 ? "them" : "it") + " first</button> <button type=\"button\" class=\"vd-btn\" id=\"vd-og-go\">Remove anyway</button> <button type=\"button\" class=\"vd-btn\" id=\"vd-og-no\">Cancel</button></div>");
		$("vd-og-dl").onclick = function () { closeDialog(); downloadMedia(o); toast("Downloading " + o.length + " file" + (o.length > 1 ? "s" : "") + " to your Downloads folder…", 6000); setTimeout(go, o.length * 500 + 1500); };
		$("vd-og-go").onclick = function () { closeDialog(); go(); };
		$("vd-og-no").onclick = closeDialog;
	}
	VE.guardOnly = guardOnly;
	function forget(m) {
		VE.bin = VE.bin.filter(function (x) { return x !== m; }); delete binSel[m.id];
		VE.idbDel("blobs", "m:" + m.id).catch(function () { }); VE.idbDel("blobs", "t:" + m.id).catch(function () { });
		if (m.url) try { URL.revokeObjectURL(m.url); } catch (x) { /* ignore */ }
	}
	function removeMedia(id) {
		var m = VE.media(id); if (!m) return; var n = V.allClips(VE.root).filter(function (c) { return c.media === id; }).length;
		if (n && !window.confirm(m.name + " is used by " + n + " clip" + (n > 1 ? "s" : "") + " on the timeline. Remove it and those clips?")) return;
		guardOnly([m], "Removing " + m.name, function () {
			(function strip(p) { p.clips = p.clips.filter(function (c) { return c.media !== id; }); p.clips.forEach(function (c) { if (V.isGroup(c)) strip(c.sub); }); })(VE.root); forget(m);
			VE.commit("Remove media"); renderBin();
		});
	}
	$("vd-addsel").onclick = function () { var list = VE.bin.filter(function (m) { return binSel[m.id] && m.state === "ready"; }); if (list.length) VE.tl.appendAll(list); binSel = {}; renderBin(); };
	// drag a bin item onto the timeline (pointer events: works with mouse, touch and pen)
	var bdrag = null;
	$("vd-binlist").addEventListener("pointerdown", function (e) {
		var it = e.target.closest(".vd-mi"); if (!it || e.target.closest("button") || e.button > 0) return;
		var m = VE.media(it.getAttribute("data-mid")); if (!m || m.state !== "ready") return;
		bdrag = { m: m, x: e.clientX, y: e.clientY, on: false, id: e.pointerId };
	});
	document.addEventListener("pointermove", function (e) {
		if (!bdrag || e.pointerId !== bdrag.id) return;
		if (!bdrag.on && Math.hypot(e.clientX - bdrag.x, e.clientY - bdrag.y) < 6) return;
		if (!bdrag.on) { bdrag.on = true; var g = bdrag.ghost = document.createElement("div"); g.className = "vd-ghost"; g.textContent = bdrag.m.name; app.appendChild(g); }
		bdrag.ghost.style.left = e.clientX + 12 + "px"; bdrag.ghost.style.top = e.clientY + 8 + "px";
		var over = VE.tl.inside(e.clientX, e.clientY); VE.tl.dragHint(e.clientX, e.clientY, over);
	});
	document.addEventListener("pointerup", function (e) {
		if (!bdrag || e.pointerId !== bdrag.id) return;
		var d = bdrag; bdrag = null; if (d.ghost) d.ghost.remove(); VE.tl.dragHint(null, null, false);
		if (d.on && VE.tl.inside(e.clientX, e.clientY)) VE.tl.placeMedia(d.m, e.clientX, e.clientY);
	});

	/* ---------- importing ---------- */
	function importFiles(list) {
		list = [].slice.call(list || []); if (!list.length) return Promise.resolve([]);
		var rest = list.filter(function (f) { return !VE.relink(f); });
		if (rest.length < list.length) toast("Relinked " + (list.length - rest.length) + " missing file" + (list.length - rest.length > 1 ? "s" : "") + ".");
		return rest.length ? VE.addFiles(rest) : Promise.resolve([]);
	}
	$("vd-import").onclick = function () { $("vd-file").click(); };
	$("vd-file").onchange = function () { importFiles(this.files); this.value = ""; };
	app.addEventListener("dragover", function (e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], "Files") >= 0) { e.preventDefault(); app.classList.add("is-over"); VE.tl.dragHint(e.clientX, e.clientY, VE.tl.inside(e.clientX, e.clientY)); } });
	app.addEventListener("dragleave", function (e) { if (!e.relatedTarget || !app.contains(e.relatedTarget)) { app.classList.remove("is-over"); VE.tl.dragHint(null, null, false); } });
	app.addEventListener("drop", function (e) {
		if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
		e.preventDefault(); app.classList.remove("is-over"); VE.tl.dragHint(null, null, false);
		var all = [].slice.call(e.dataTransfer.files), proj = all.filter(isProjectFile), media = all.filter(function (f) { return !isProjectFile(f); }), projH = null;
		// the file handle has to be asked for during the drop event itself: it lets Save write back into the dropped project file
		if (proj.length) [].some.call(e.dataTransfer.items || [], function (it) { if (it.kind === "file" && it.getAsFileSystemHandle && /\.mesvideo$/i.test((it.getAsFile() || {}).name || "")) { try { projH = it.getAsFileSystemHandle(); } catch (er) { projH = null; } return true; } return false; });
		if (proj.length) {
			if (proj.length > 1) toast("Only one project can be open: opening " + proj[0].name + ".");
			if (media.length) toast("Opening the project first; drop the media files again afterwards to relink or add them.", 7000);
			askOpenProject(proj[0], projH); return;
		}
		var x = e.clientX, y = e.clientY, onTl = VE.tl.inside(x, y), t = onTl ? VE.tl.x2t(x) : null;
		importFiles(media).then(function (ms) {
			if (!onTl) return; var at = t;
			ms.forEach(function (m) { if (m.state === "ready") { var c = VE.tl.placeMedia(m, null, y, at); at = V.end(c); } });
		});
	});
	document.addEventListener("paste", function (e) {
		if (/input|textarea|select/i.test((document.activeElement || {}).tagName || "")) return;
		var ae = document.activeElement; if (ae && ae !== document.body && !app.contains(ae)) return;
		clearTimeout(pasteT); pasteT = 0;
		var txt = ""; try { txt = (e.clipboardData && e.clipboardData.getData("text/plain")) || ""; } catch (x) { /* ignore */ }
		// our own Ctrl+C put a marker on the system clipboard: paste the clips, not whatever picture / file was copied before
		if (txt.indexOf(CLIPMARK) === 0 && readClip()) { e.preventDefault(); VE.paste(); return; }
		if (txt.indexOf(ANMARK) === 0 && readAnim()) { e.preventDefault(); VE.pasteAnim(); return; }
		var fs = [].slice.call((e.clipboardData && e.clipboardData.files) || []); if (fs.length) { e.preventDefault(); pasteFiles(fs); return; }
		// copied text (not our own clips marker): a title at the playhead with that text
		var tt = txt.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
		if (tt) { e.preventDefault(); pasteTitle(tt); return; }
		if (readClip() || readAnim()) { e.preventDefault(); VE.pasteAny(); }   // Ctrl+V with copied clips or animations
	});

	/* ---------- pasted pictures (screenshots, an image copied in a browser / Photo Editor): they arrive with no file on disk and
	   all called "image.png", so each gets its own dated name, goes on the timeline at the playhead and is saved: into the media folder
	   (sub-folder "Pasted pictures") when one is linked, else the person is asked once where to keep it. Files copied in Finder /
	   Explorer already exist on disk, so they are only imported. */
	var PASTEKEY = "mes-video-editor:pastesave", PASTEDIR = "Pasted pictures";
	function pastePref() { try { return localStorage.getItem(PASTEKEY) || ""; } catch (e) { return ""; } }
	function setPastePref(v) { try { if (v) localStorage.setItem(PASTEKEY, v); else localStorage.removeItem(PASTEKEY); } catch (e) { /* ignore */ } }
	function pastedName(f, i) {
		var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; };
		var ext = ((f.type || "").split("/")[1] || "png").replace("jpeg", "jpg").replace(/\+.*$/, "");
		return "Pasted " + d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + "." + p(d.getMinutes()) + "." + p(d.getSeconds()) + (i ? " (" + (i + 1) + ")" : "") + "." + ext;
	}
	function pasteFiles(list) {
		var fresh = [], n = 0;
		var files = list.map(function (f) {
			// a clipboard picture (not a file copied from a folder): generic name, no real modification history
			if (/^image\//.test(f.type) && (!f.name || /^image\.\w+$/i.test(f.name))) { var nf = new File([f], pastedName(f, n++), { type: f.type, lastModified: Date.now() }); fresh.push(nf); return nf; }
			return f;
		});
		// ask for write access now, while the Ctrl+V still counts as a click (browsers only show the prompt then)
		var perm = fresh.length && mdir.h && pastePref() !== "browser" ? folderPerm(true, true) : Promise.resolve(false);
		var at = VE.t;
		return importFiles(files).then(function (ms) {
			ms.forEach(function (m) { if (m.state === "ready") { var c = VE.tl.placeMedia(m, null, null, at); at = V.end(c); } });
			var pm = ms.filter(function (m) { return fresh.indexOf(m.file) >= 0; });
			if (!pm.length) return;
			return perm.then(function (ok) {
				if (mdir.h && pastePref() !== "browser") return ok ? writePasted(pm) : askPasteSave(pm, "The browser did not allow saving into " + mdir.h.name + ".");
				if (pastePref() === "browser") return toast("Pasted " + (pm.length > 1 ? pm.length + " pictures" : "the picture") + " at the playhead (kept in this browser).");
				askPasteSave(pm);
			});
		});
	}
	async function writePasted(pm) {
		if (!(await folderPerm(true, true))) return askPasteSave(pm, "The browser did not allow saving into " + mdir.h.name + ".");
		var done = 0, dir;
		try { dir = await mdir.h.getDirectoryHandle(PASTEDIR, { create: true }); } catch (e) { return toast("Could not make the " + PASTEDIR + " folder: " + (e && e.message || e)); }
		for (var i = 0; i < pm.length; i++) {
			var m = pm[i], nm = m.name, k = 1;
			for (;;) { try { await dir.getFileHandle(nm); nm = m.name.replace(/(\.[^.]+)?$/, " (" + (++k) + ")$1"); } catch (e) { break; } }
			try { var fh = await dir.getFileHandle(nm, { create: true }), w = await fh.createWritable(); await w.write(m.file); await w.close(); if (nm !== m.name) m.name = nm; done++; }
			catch (e) { toast("Could not save " + m.name + ": " + (e && e.message || e)); break; }
		}
		if (done) { VE.save(); renderBin(); rescan(false); toast("Pasted at the playhead and saved into " + mdir.h.name + "/" + PASTEDIR + (done > 1 ? " (" + done + " pictures)" : "") + ".", 6000); }
	}
	function downloadPasted(pm) {
		pm.forEach(function (m) { var a = document.createElement("a"), u = URL.createObjectURL(m.file); a.href = u; a.download = m.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 30000); });
	}
	var pbar = null;
	function askPasteSave(pm, why) {
		if (!pbar) { pbar = document.createElement("div"); pbar.className = "vd-pastebar"; pbar.setAttribute("role", "dialog"); pbar.setAttribute("aria-label", "Where to save the pasted picture"); $("vd-toast").parentNode.appendChild(pbar); }
		var one = pm.length === 1, what = one ? "the picture" : "the " + pm.length + " pictures";
		pbar.innerHTML = '<div class="vd-pb-t"><b>Pasted ' + what + ' at the playhead.</b> ' + (why ? esc(why) + " " : "") + "Right now " + (one ? "it is" : "they are") + " only kept in this browser. Where should pasted pictures be saved?</div>" +
			'<div class="vd-pb-b">' + (FSD ? '<button type="button" class="vd-btn vd-sm vd-primary" data-pb="folder">&#128193; ' + (mdir.h ? "Save into " + esc(mdir.h.name) : "Choose a folder…") + "</button>" : "") +
			'<button type="button" class="vd-btn vd-sm" data-pb="dl">&#11015; Download ' + (one ? "it" : "them") + '</button><button type="button" class="vd-btn vd-sm" data-pb="keep">Keep in this browser</button>' +
			'<button type="button" class="vd-btn vd-sm vd-ico" data-pb="x" title="Decide later" aria-label="Close">&times;</button></div>' +
			'<label class="vd-pb-r"><input type="checkbox" data-pb="rem" checked> Remember this choice</label>' +
			(FSD ? "" : '<div class="vd-pb-n">' + (navigator.brave ? "Brave can save straight into a folder after you turn on brave://flags/#file-system-access-api." : "Saving straight into a folder needs Chrome, Edge or Opera on a computer.") + "</div>");
		pbar.hidden = false;
		pbar.onclick = async function (e) {
			var b = e.target.closest("button[data-pb]"); if (!b) return;
			var a = b.getAttribute("data-pb"), rem = pbar.querySelector('[data-pb="rem"]').checked; pbar.hidden = true;
			if (a === "folder") {
				if (!mdir.h) {
					var h; try { h = await window.showDirectoryPicker({ id: "mes-video-media", mode: "readwrite" }); } catch (er) { pbar.hidden = false; return; }
					mdir.h = h; mdir.idx = null; mdir.perm = "granted"; VE.idbPut("kv", "mediadir", h).catch(function () { }); renderSync();
				}
				setPastePref(rem ? "folder" : ""); await writePasted(pm);
				if (!rem) setPastePref("");
			} else if (a === "dl") { downloadPasted(pm); toast("Downloaded " + what + ". Move " + (one ? "it" : "them") + " next to your videos so the project finds " + (one ? "it" : "them") + " on another computer.", 7000); }
			else if (a === "keep") { if (rem) setPastePref("browser"); toast("Kept in this browser." + (rem ? " The Media panel's folder button (or Ctrl+V after linking a folder) saves pasted pictures again." : ""), 6000); }
		};
		var f = pbar.querySelector("button"); if (f) f.focus();
	}

	/* ---------- clip clipboard: cut / copy / paste (kept in this browser, so it also works between tabs and projects that share the media) ---------- */
	var CLIPKEY = "mes-video-editor:clipboard", CLIPMARK = "MES Video Editor clips ", clipMem = null, pasteT = 0;
	// Ctrl+V with nothing editable focused: some browsers (Safari) send no paste event then, so paste the copied clips ourselves if none arrives
	VE.pasteKey = function () { clearTimeout(pasteT); pasteT = setTimeout(function () { pasteT = 0; if (readClip() || readAnim()) VE.pasteAny(); }, 120); };
	function readClipAny() { return readClip(); }
	function readClip() { if (clipMem) return clipMem; try { var c = JSON.parse(localStorage.getItem(CLIPKEY)); if (c && c.clips && c.clips.length) return (clipMem = c); } catch (e) { /* ignore */ } return null; }
	window.addEventListener("storage", function (e) { if (e.key === CLIPKEY) clipMem = null; });
	VE.copy = function (quiet) {
		var list = V.withLinks(VE.P, targets().map(function (c) { return c.id; })).map(function (id) { return V.clip(VE.P, id); }).filter(Boolean);
		if (!list.length) { toast("Select a clip first (click it; Shift- or Ctrl/Cmd-click adds more)."); return false; }
		var t0 = Math.min.apply(null, list.map(function (c) { return c.start; }));
		clipMem = { t0: t0, at: Date.now(), clips: list.map(function (c) {
			var tr = V.track(VE.P, c.track), kind = V.kindFor(c.type), same = VE.P.tracks.filter(function (t) { return t.kind === kind; });
			return { c: JSON.parse(JSON.stringify(c)), row: same.indexOf(tr) };
		}) };
		try { localStorage.setItem(CLIPKEY, JSON.stringify(clipMem)); } catch (e) { /* too big: kept in this tab only */ }
		// replace the system clipboard too, so Ctrl+V pastes these clips instead of an older screenshot / file
		try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(CLIPMARK + clipMem.at).catch(function () { /* ignore */ }); } catch (e) { /* ignore */ }
		if (!quiet) toast("Copied " + list.length + " clip" + (list.length === 1 ? "" : "s") + ". Ctrl+V pastes at the playhead (right-click a track: Paste here).");
		return true;
	};
	VE.cut = function () { if (!VE.copy(true)) return; var n = clipMem.clips.length; VE.del(false); toast("Cut " + n + " clip" + (n === 1 ? "" : "s") + ". Ctrl+V pastes them at the playhead."); };
	/* copied animations (V.copyAnims in lib.js), kept like the clips. With an arrow selected Ctrl+C / Ctrl+X take that animation, as Delete does;
	   Ctrl+V pastes what was copied last */
	var ANKEY = "mes-video-editor:anims", ANMARK = "MES Video Editor animation ", anMem = null;
	function readAnim() { if (anMem) return anMem; try { var c = JSON.parse(localStorage.getItem(ANKEY)); if (c && c.items && c.items.length && c.base) return (anMem = c); } catch (e) { /* ignore */ } return null; }
	window.addEventListener("storage", function (e) { if (e.key === ANKEY) anMem = null; });
	function animClip() { return VE.animSel ? VE.selected().filter(function (c) { return (c.anims || []).some(function (a) { return a.id === VE.animSel; }); })[0] : null; }
	function anWords(cb) { return cb.items.length === 1 ? "“" + V.animName(cb.items[0].a) + "”" : cb.items.length + " animations"; }
	VE.animCopied = function () { return !!readAnim(); };
	// one = an animation's id; without it the selected arrow, else everything on the selected clip
	VE.copyAnim = function (one, quiet) {
		var c = one ? VE.P.clips.filter(function (q) { return (q.anims || []).some(function (a) { return a.id === one; }); })[0] : animClip(), id = one || (c && VE.animSel) || null;
		if (!c) c = VE.selected().filter(function (q) { return q.anims && q.anims.length; })[0];
		if (!c) { toast(VE.selected().length ? "This clip has no animations yet." : "Select an animation (its arrow on the clip) or a clip that has animations first."); return false; }
		var cb = V.copyAnims(c, id ? [id] : null); if (!cb) return false;
		cb.at = Date.now(); anMem = cb; try { localStorage.setItem(ANKEY, JSON.stringify(cb)); } catch (e) { /* this tab only */ }
		try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ANMARK + cb.at).catch(function () { /* ignore */ }); } catch (e) { /* ignore */ }
		renderAnBtns();
		if (!quiet) toast("Copied " + anWords(cb) + ". Move the playhead or select other clips, then " + MK + "V pastes it there.", 5000);
		return true;
	};
	VE.copyAllAnims = function () { var a = VE.animSel; VE.animSel = null; VE.copyAnim(); VE.animSel = a; };
	// where: "head" = starts at the playhead, "same" = the times it had in its own clip, nothing = the playhead for the clips it is in, else the same times
	VE.pasteAnim = function (where) {
		var cb = readAnim(); if (!cb) { toast("No animation copied yet: click an animation's arrow on a clip and press " + MK + "C."); return; }
		function usable(c) { var tr = V.track(VE.P, c.track); return c.type !== "audio" && !(tr && tr.lock); }
		var sel = VE.selected(), list = sel.filter(usable), done = 0, none = 0, away = 0, last = null, short = 0;
		if (!list.length && sel.length) { toast(sel.some(function (c) { return c.type !== "audio"; }) ? "That layer is locked." : "Sound has nothing to animate: select a video, a picture or a title."); return; }
		if (!list.length) {   // nothing selected: the copied clip if the playhead is in it, else the top one there
			var here = VE.P.clips.filter(function (c) { var tr = V.track(VE.P, c.track); return usable(c) && !(tr && tr.hide) && V.active(c, VE.t); });
			here.sort(function (a, b) { return (b.id === cb.clip) - (a.id === cb.clip) || VE.P.tracks.indexOf(V.track(VE.P, a.track)) - VE.P.tracks.indexOf(V.track(VE.P, b.track)); });
			list = here.slice(0, 1); if (!list.length) { toast("Select the clips that should get the animation, or put the playhead on one."); return; }
		}
		list.forEach(function (c) {
			var rel = VE.t - c.start, at = where !== "same" && rel > -1e-6 && rel < V.dur(c) - 1e-6 ? Math.max(0, rel) : null; if (where === "head" && at == null) { away++; return; }
			var ids = V.pasteAnims(c, cb, at, function (s) { var r = VE.rectOf(measure, c, VE.P.w, VE.P.h, posOf(s)); return r ? { w: r.dw, h: r.dh } : null; }, VE.P.w, VE.P.h);
			if (!ids || !ids.length) { none++; return; } done++; last = ids; if (ids.length === 1 && c.anims.some(function (a) { return a.id === ids[0] && a.d < cb.items[0].a.d - 1e-3; })) short++;
		});
		if (!done) { toast(away ? "The playhead is not on " + (list.length > 1 ? "any of the selected clips." : "the selected clip.") : "No room there: other animations fill the rest of the clip."); return; }
		VE.sel = list.map(function (c) { return c.id; }); VE.animSel = done === 1 && last.length === 1 ? last[0] : null;
		VE.commit("Paste animation"); VE.emit("select"); VE.tl.markSel();
		toast("Pasted " + anWords(cb) + (done > 1 ? " on " + done + " clips" : "") + (short ? " (shorter: there was less room)" : "") + (none ? ". No room on " + none + "." : away ? ". " + away + " skipped: the playhead is not on " + (away > 1 ? "them." : "it.") : "."));
	};
	VE.copyAny = function () { return animClip() ? VE.copyAnim() : VE.copy(); };
	VE.cutAny = function () { if (!animClip()) return VE.cut(); if (VE.copyAnim(null, true)) { VE.del(false); toast("Cut " + anWords(anMem) + ". " + MK + "V pastes it."); } };
	VE.pasteAny = function () { var c = readClip(), a = readAnim(); if (a && (!c || (a.at || 0) > (c.at || 0))) VE.pasteAnim(); else VE.paste(); };
	function renderAnBtns() { var b = $("vd-an-paste"), cb = readAnim(); if (b) { b.disabled = !cb; b.title = cb ? "Paste " + anWords(cb) + " on the selected clips (" + MK + "V)" : "Copy an animation first"; } }
	// paste at time at (default the playhead); onTrack = the track that was right-clicked (the copied clips move there, keeping their rows relative to each other)
	VE.paste = function (at, onTrack) {
		var cb = readClip(); if (!cb) { toast("Nothing copied yet: select clips and press Ctrl+C (or right-click → Copy)."); return; }
		var items = cb.clips.filter(function (q) { return V.isGfx(q.c) || VE.media(q.c.media); });
		if (!items.length) { toast("The copied clips use media that is not in this project's Media bin. Import the same files first."); return; }
		var t = at != null ? at : VE.t, links = {}, made = [], added = 0, kinds = { v: VE.P.tracks.filter(function (x) { return x.kind === "v"; }), a: VE.P.tracks.filter(function (x) { return x.kind === "a"; }) };
		// row offset per kind: the right-clicked track takes the top copied row of its kind
		var off = { v: 0, a: 0 };
		if (onTrack) { var k0 = onTrack.kind, rows0 = items.filter(function (q) { return V.kindFor(q.c.type) === k0; }).map(function (q) { return Math.max(0, q.row); }); if (rows0.length) off[k0] = kinds[k0].indexOf(onTrack) - Math.min.apply(null, rows0); }
		// Ctrl+V at the playhead: the copied clips go as LOW as they fit (keeping their rows relative to each other when possible)
		var low = !onTrack;
		if (low) ["v", "a"].forEach(function (k) {
			var mine = items.filter(function (q) { return V.kindFor(q.c.type) === k; }), list = kinds[k]; if (!mine.length || !list.length) return;
			var rws = mine.map(function (q) { return Math.max(0, q.row); }), lo = Math.min.apply(null, rws), hi = Math.max.apply(null, rws);
			for (var o = list.length - 1 - hi; o >= -lo; o--) {
				if (mine.every(function (q) { var x = list[Math.max(0, q.row) + o], st = Math.max(0, t + (q.c.start - cb.t0)); return x && !x.lock && (x.mag || V.canPlace(VE.P, x.id, st, V.dur(q.c))); })) { off[k] = o; return; }
			}
			off[k] = null;   // no shift fits them all: each clip finds its own lowest free layer
		});
		var placed = [];
		items.forEach(function (q) {
			var d = JSON.parse(JSON.stringify(q.c)), kind = V.kindFor(d.type), list = kinds[kind];
			d.id = V.uid("c"); d.start = Math.max(0, t + (q.c.start - cb.t0));
			if (d.link) d.link = links[d.link] || (links[d.link] = V.uid("L"));
			if (d.grp) d.grp = links["g" + d.grp] || (links["g" + d.grp] = V.uid("G"));
			var want = list[V.clamp((q.row < 0 ? 0 : q.row) + (off[kind] || 0), 0, list.length - 1)], dur = V.dur(d), tr = null;
			function free(x) { return x && !x.lock && (x.mag || (V.canPlace(VE.P, x.id, d.start, dur) && !placed.some(function (o) { return o.track === x.id && o.start < d.start + dur - 1e-6 && d.start < o.start + V.dur(o) - 1e-6; }))); }
			if (low && off[kind] == null) { for (var b = list.length - 1; b >= 0 && !tr; b--) if (free(list[b])) tr = list[b]; }
			else if (free(want)) tr = want; else for (var j = list.length - 1; j >= 0 && !tr; j--) if (free(list[j])) tr = list[j];
			if (!tr) { var bot = list[list.length - 1]; tr = low ? VE.addTrack(kind, bot, "below") : VE.addTrack(kind, want); if (low) list.push(tr); else list.splice(list.indexOf(want) + (kind === "v" ? 0 : 1), 0, tr); added++; }
			d.track = tr.id; placed.push(d);
		});
		placed.forEach(function (d) { VE.P.clips.push(d); made.push(d.id); var tr = V.track(VE.P, d.track); if (tr.mag) V.magnetInsert(VE.P, tr.id, d.id, d.start); });
		V.syncLinks(VE.P); VE.sel = made; VE.commit("Paste");
		var skipped = cb.clips.length - items.length;
		toast("Pasted " + made.length + " clip" + (made.length === 1 ? "" : "s") + (added ? " (" + added + " new track" + (added === 1 ? "" : "s") + ": there was no room on the others)" : "") + (skipped ? ". " + skipped + " skipped: their media is not in this project." : "."));
	};
	// move the selected clips one track up (-1) or down (1); a new track is made past the top video / bottom sound track. Linked partners of the other kind stay.
	VE.moveRow = function (dir) {
		var sel = targets().filter(function (c) { var tr = V.track(VE.P, c.track); return tr && !tr.lock; });
		if (!sel.length) { toast("Select a clip first."); return; }
		var snap = JSON.stringify(VE.P), ids = {}; sel.forEach(function (c) { ids[c.id] = 1; });
		var plan = [];
		["v", "a"].forEach(function (kind) {
			var mine = sel.filter(function (c) { return V.kindFor(c.type) === kind; }); if (!mine.length) return;
			var list = VE.P.tracks.filter(function (x) { return x.kind === kind; });
			var idx = mine.map(function (c) { return list.indexOf(V.track(VE.P, c.track)); }), lo = Math.min.apply(null, idx), hi = Math.max.apply(null, idx);
			if (lo + dir < 0) { var nt = VE.addTrack(kind, list[0], "above"); list.unshift(nt); idx = idx.map(function (i) { return i + 1; }); }
			else if (hi + dir >= list.length) { var nb = VE.addTrack(kind, list[list.length - 1], "below"); list.push(nb); }
			mine.forEach(function (c, i) { plan.push([c, list[idx[i] + dir]]); });
		});
		var bad = plan.some(function (q) { return q[1].lock; });
		plan.forEach(function (q) { q[0].track = q[1].id; });
		if (!bad) bad = plan.some(function (q) { return !q[1].mag && !V.canPlace(VE.P, q[1].id, q[0].start, V.dur(q[0]), ids); });
		if (bad) { VE.P = JSON.parse(snap); VE.tl.render(); toast("There is no room on that layer (clips on one layer cannot overlap): move the clips sideways first, or make that layer magnetic."); return; }
		plan.forEach(function (q) { if (q[1].mag) V.magnetInsert(VE.P, q[1].id, q[0].id, q[0].start); });
		VE.commit(dir < 0 ? "Move up a layer" : "Move down a layer");
	};
	VE.deleteEmptyTracks = function () {
		var n = V.removeEmptyTracks(VE.P);
		if (!n) { VE.emit("notice", "There are no empty layers to delete."); return; }
		VE.commit(n === 1 ? "Delete empty layer" : "Delete " + n + " empty layers");
		VE.emit("notice", n === 1 ? "Deleted 1 empty layer." : "Deleted " + n + " empty layers.");
	};
	VE.moveTrack = function (tr, dir) {
		var list = VE.P.tracks, i = list.indexOf(tr), j = i + dir; if (i < 0 || j < 0 || j >= list.length || list[j].kind !== tr.kind) return;
		list.splice(i, 1); list.splice(j, 0, tr); VE.commit("Move layer");
	};

	/* ---------- right-click menu on the timeline ---------- */
	var ctxEl = null;
	function ctxClose() { if (ctxEl) { ctxEl.remove(); ctxEl = null; } }
	// Hold this frame (like Camtasia's extend frame): the video stops on the playhead's picture for a while, everything after it on
	// that layer (and the clip's linked sound) moves later by that time, and the still is a normal picture clip you can lengthen
	// where: "end" = the clip's last frame, added after it; "start" = its first frame, added before it; else the playhead's frame
	// (a playhead sitting on the clip's end, or a frame either side of it, counts as "end")
	VE.holdFrame = function (c, secs, where) {
		secs = Math.max(1 / VE.P.fps, secs || 1); var fr1 = 1 / VE.P.fps;
		if (!c || c.type !== "video") { toast("Pick a video clip first."); return; }
		if (!where && Math.abs(VE.t - V.end(c)) <= fr1 + 1e-6) where = "end";
		if (!where && !V.active(c, VE.t)) { toast("Put the playhead over a video clip first."); return; }
		var t = where === "end" ? V.end(c) : where === "start" ? c.start : VE.t, grab = where === "end" ? Math.max(c.start, V.end(c) - fr1) : t;
		var tr = V.track(VE.P, c.track); if (tr && tr.lock) { toast("That layer is locked."); return; }
		var L0 = V.layersAt(VE.P, grab).filter(function (l) { return l.clip.id === c.id; })[0], fsrc = L0 ? L0.src : c.in + (grab - c.start) * (c.speed || 1), fmedia = c.media;
		if (P.playing) P.pause();
		toast("Making a still of this frame…", 2500);
		VE.clipFrame(c, grab).then(function (blob) {
			var f = new File([blob], (V.short(grab) + " still of " + ((VE.media(c.media) || {}).name || "video")).replace(/[\/:*?"<>|.]+/g, "-") + ".png", { type: "image/png" });
			return importFiles([f]).then(function (ms) {
				var m = ms && ms[0]; if (!m) throw new Error("The still could not be added.");
				return new Promise(function (res) { (function wait(n) { if (m.state === "ready" || n > 200) res(m); else setTimeout(function () { wait(n + 1); }, 100); })(0); });
			});
		}).then(function (m) {
			var cc = V.clip(VE.P, c.id); if (!cc) return;
			var eps = 0.5 / VE.P.fps, ids = V.withLinks(VE.P, [cc.id]);
			if (!where && t > cc.start + eps && t < V.end(cc) - eps) V.splitAt(VE.P, ids, t, function () { return V.uid("c"); }, 1 / VE.P.fps);
			var tracks = {}; ids.forEach(function (id) { var q = V.clip(VE.P, id); if (q) tracks[q.track] = 1; });
			VE.P.clips.forEach(function (q) { if (tracks[q.track] && q.start >= t - eps) q.start += secs; });
			var still = V.clipDefaults({ id: V.uid("c"), type: "image", media: m.id, track: cc.track, start: t, in: 0, out: secs });
			["x", "y", "scale", "rot", "op"].forEach(function (k) { still[k] = cc[k]; }); still.crop = JSON.parse(JSON.stringify(cc.crop || { l: 0, t: 0, r: 0, b: 0 })); still.frame = { media: fmedia, src: fsrc };
			VE.P.clips.push(still); VE.sel = [still.id]; VE.commit("Hold frame");
			toast("Held the frame for " + (+secs.toFixed(2)) + " s. Drag the still's edge to change it (Alt+drag a video's end or start does this in one move).", 6000);
		}).catch(function (e) { toast("Could not hold the frame: " + e.message, 7000); });
	};
	/* a held frame is a picture clip whose PNG lives only in this browser; it remembers its video (c.frame = {media, src}).
	   When the PNG is missing it is made again from that video, so a held frame is tied to the video file, not to the browser.
	   Older stills without c.frame: the video clip right after it (held first frame) or right before it (held last frame)
	   on the same layer tells where the frame came from. */
	var stillBusy = {}, stillTimer = null;
	function stillSource(c) {
		if (c.frame && c.frame.media && isFinite(c.frame.src)) return c.frame;
		var fr = 1 / VE.P.fps, a = c.start, b = V.end(c), nm = ((VE.media(c.media) || {}).name || "");
		var vids = VE.P.clips.filter(function (q) { var m = VE.media(q.media); return q.type === "video" && q.track === c.track && m && (!/ still of /.test(nm) || nm.indexOf(m.name.replace(/[\/:*?"<>|.]+/g, "-").slice(0, 30)) >= 0); });
		var nx = vids.filter(function (q) { return Math.abs(q.start - b) <= fr * 1.5; })[0]; if (nx) return { media: nx.media, src: nx.in };
		var pv = vids.filter(function (q) { return Math.abs(V.end(q) - a) <= fr * 1.5; })[0]; if (pv) return { media: pv.media, src: Math.max(pv.in, pv.out - fr * (pv.speed || 1)) };
		return null;
	}
	function repairStills() {
		clearTimeout(stillTimer);
		stillTimer = setTimeout(async function () {
			var todo = {};
			VE.P.clips.forEach(function (c) {
				if (c.type !== "image" || !c.media || stillBusy[c.media]) return; var m = VE.media(c.media); if (m && m.state !== "missing") return;
				var f = stillSource(c); if (!f) return; var vm = VE.media(f.media); if (!vm || vm.state !== "ready") return;
				if (!todo[c.media]) todo[c.media] = { f: f, vm: vm, name: m ? m.name : "still.png" };
			});
			for (var id in todo) {
				stillBusy[id] = 1; var t = todo[id];
				try {
					var blob = await VE.mediaFrame(t.vm, t.f.src), out = await VE.addFiles([new File([blob], t.name.replace(/\.[^.]+$/, "") + ".png", { type: "image/png" })]), nm = out && out[0];
					if (!nm) throw new Error("not added");
					await new Promise(function (res) { (function w(n) { if (nm.state === "ready" || n > 200) res(); else setTimeout(function () { w(n + 1); }, 100); })(0); });
					VE.P.clips.forEach(function (c) { if (c.media === id && !c.frame) c.frame = { media: t.f.media, src: t.f.src }; });
					VE.repoint(id, nm.id); toast("Remade a held frame from " + t.vm.name + ".", 5000);
				} catch (e) { if (window.console) console.warn("[video editor] held frame", e); }
			}
		}, 600);
	}
	VE.on("mediaReady", repairStills); VE.on("bin", repairStills);
	// show a clip's file in the Media panel
	VE.showInMedia = function (c) {
		var m = VE.media(c.media); if (!m) return toast("This clip has no file in the Media list.");
		UI.cat = "media"; UI.noLeft = false; relayout(); var q = $("vd-binsearch"); if (q && q.value) { q.value = ""; renderBin(); }
		binSel = {}; binSel[m.id] = 1; renderBin();
		setTimeout(function () { var el = $("vd-binlist").querySelector('[data-mid="' + m.id + '"]'); if (el) { el.scrollIntoView({ block: "center" }); el.classList.add("is-flash"); el.focus({ preventScroll: true }); setTimeout(function () { el.classList.remove("is-flash"); }, 1600); } }, 80);
	};
	// swap the file a clip (and its linked partner) uses, keeping its place, trim and settings
	var swapIds = null, swapIn = document.createElement("input"); swapIn.type = "file"; swapIn.accept = "video/*,audio/*,image/*"; swapIn.hidden = true; document.body.appendChild(swapIn);
	function swapTo(ids, m) {
		var n = 0; ids.forEach(function (id) { var q = V.clip(VE.P, id); if (!q || V.isGfx(q)) return; q.media = m.id; if (q.type === "image") q.frame = null; n++; });
		if (n) { VE.commit("Change media file"); toast((n > 1 ? "These clips" : "This clip") + " now use" + (n > 1 ? "" : "s") + " " + m.name + ".", 5000); }
	}
	swapIn.onchange = function () {
		var f = swapIn.files && swapIn.files[0], ids = swapIds; swapIn.value = ""; if (!f || !ids) return;
		VE.addFiles([f]).then(function (out) { var m = out && out[0]; if (!m) return; (function w(n) { if (m.state === "ready") swapTo(ids, m); else if (m.state === "error" || n > 600) toast("Could not read " + f.name + "."); else setTimeout(function () { w(n + 1); }, 100); })(0); });
	};
	VE.changeMedia = function (c) {
		var ids = V.withLinks(VE.P, [c.id]), cur = VE.media(c.media), kind = c.type === "image" ? "image" : c.type === "audio" ? null : "video";
		var list = VE.bin.filter(function (m) { return m.state === "ready" && m.id !== c.media && (!kind || m.kind === kind) && (kind || m.kind !== "image"); });
		dialog("<h3>Change the file this clip uses</h3><p class=\"vd-dtxt\">Now: <b>" + esc(cur ? cur.name : "missing file") + "</b>. The clip keeps its place, length, trim and settings" + (ids.length > 1 ? " (its linked sound changes too)" : "") + ".</p>" +
			(list.length ? '<p class="vd-dtxt"><select id="vd-swsel" style="width:100%">' + list.map(function (m) { return '<option value="' + m.id + '">' + esc(m.name) + "</option>"; }).join("") + "</select></p>" : "") +
			'<div class="vd-dlgact">' + (list.length ? '<button type="button" class="vd-btn vd-primary" id="vd-sw-use">Use this one</button> ' : "") + '<button type="button" class="vd-btn' + (list.length ? "" : " vd-primary") + '" id="vd-sw-file">Choose a file…</button> <button type="button" class="vd-btn" id="vd-sw-no">Cancel</button></div>');
		if (list.length && window.MESSelect && list.length >= 10) MESSelect.enhance($("vd-swsel"), { placeholder: "Search media…", noun: "files" });
		if ($("vd-sw-use")) $("vd-sw-use").onclick = function () { var m = VE.media($("vd-swsel").value); closeDialog(); if (m) swapTo(ids, m); };
		$("vd-sw-file").onclick = function () { closeDialog(); swapIds = ids; swapIn.click(); };
		$("vd-sw-no").onclick = closeDialog;
	};
	VE.ctxMenu = function (x, y, info) {
		ctxClose();
		var c = info.clip, tr = info.track || (c && V.track(VE.P, c.track)), sel = targets(), cb = readClip(), mac = /Mac|iP/.test(navigator.platform || ""), K = mac ? "⌘" : "Ctrl+", items = [];
		function it(label, key, fn, off) { items.push({ l: label, k: key || "", f: fn, off: !!off }); }
		function sep() { if (items.length && items[items.length - 1] !== "-") items.push("-"); }
		var tname = tr ? tr.name : "";
		if (c) {
			var an = info.anim, ab = readAnim(), newer = ab && (!cb || (ab.at || 0) > (cb.at || 0)), nan = (c.anims || []).length;
			if (an) { it("Copy this animation", K + "C", function () { VE.copyAnim(an); }); it("Delete this animation", "Del", function () { VE.animSel = an; VE.del(false); }); }
			if (c.type !== "audio") {
				if (nan && !(an && nan === 1)) it("Copy all animations of this clip (" + nan + ")", "", VE.copyAllAnims);
				if (ab) { it("Paste " + (ab.items.length > 1 ? ab.items.length + " animations" : "the animation") + " at the playhead", newer ? K + "V" : "", function () { VE.pasteAnim("head"); }, !sel.some(function (q) { return V.active(q, VE.t); }));
					if (sel.length > 1 || ab.clip !== c.id) it("Paste " + (ab.items.length > 1 ? "them" : "it") + " at the same time as in " + (ab.items.length > 1 ? "their" : "its") + " own clip" + (sel.length > 1 ? " (" + sel.length + " clips)" : ""), "", function () { VE.pasteAnim("same"); }); }
			}
			sep();
			it(an ? "Cut the clip" : "Cut", an ? "" : K + "X", VE.cut); it(an ? "Copy the clip" : "Copy", an ? "" : K + "C", function () { VE.copy(); });
			it(newer ? "Paste the copied clip at the playhead" : "Paste at the playhead", newer ? "" : K + "V", function () { VE.paste(); }, !cb);
			it("Duplicate", K + "D", VE.duplicate);
			sep();
			it("Split at the playhead", keyOf("split"), VE.split, !(V.active(c, VE.t) && VE.t > c.start));
			it("Split all layers at the playhead", keyOf("splitAll"), VE.splitAll);
			if (V.hasSource(c)) it("Start a section at the playhead", "M", function () { VE.sel = [c.id]; VE.emit("select"); VE.addSectionHere(); }, !V.active(c, VE.t));
			if (VE.media(c.media) && VE.media(c.media).sc) it("Name or delete sections…", "", function () { VE.editSections(); });
			var scn = VE.media(c.media) && VE.media(c.media).sc ? V.sectionTimes(c, VE.media(c.media).sc).length : 0;
			if (scn) it("Split at the sections (" + scn + ")", "", function () { VE.splitAtSections([c]); });
			var pzm = VE.media(c.media), pzn = pzm && pzm.pz ? V.pauseTimes(c, pzm.pz).length : 0;
			if (pzn) it("Split at the pauses (" + pzn + ")", "", function () { VE.splitAtPauses(c); });
			if (pzn) it(VE.showPauses ? "Hide the pauses" : "Show the pauses", "", function () { VE.setPauses(!VE.showPauses); });
			if (c.type === "video") {
				var atEnd = Math.abs(VE.t - V.end(c)) <= 1 / VE.P.fps + 1e-6;
				if (!atEnd) it("Hold this frame (1 s still)", "", function () { VE.holdFrame(c, 1); }, !V.active(c, VE.t));
				it("Hold the last frame (1 s still)", "Alt+drag end", function () { VE.holdFrame(c, 1, "end"); });
				it("Hold the first frame (1 s still)", "Alt+drag start", function () { VE.holdFrame(c, 1, "start"); });
			}
			it(an ? "Delete the clip" : "Delete", an ? "" : "Del", function () { VE.animSel = null; VE.del(false); }); it("Ripple delete (close the gap)", an ? "" : "Shift+Del", function () { VE.animSel = null; VE.del(true); });
			sep();
			it("Move up a layer", "Alt+↑", function () { VE.moveRow(-1); }); it("Move down a layer", "Alt+↓", function () { VE.moveRow(1); });
			sep();
			if (V.isGroup(c)) it("Open the group", "double-click", function () { VE.enterGroup(c.id); });
			if (!(sel.length === 1 && V.isGroup(c))) it(sel.length > 1 ? "Group these " + sel.length + " clips" : "Make a group of this clip", K + "G", function () { VE.groupSel(); });
			if (sel.some(V.isGroup)) it("Ungroup", K + "Shift+G", function () { VE.ungroupSel(); });
			if (V.isGroup(c)) it("Rename the group…", "", function () { var nm = window.prompt("Group name", c.name || "Group"); if (nm && nm.trim()) { c.name = nm.trim().slice(0, 60); VE.commit("Rename group"); } });
			var csel = sel.length > 1 ? sel : [c], canC = VE.canCombine(csel), avPair = sel.length === 2 && sel.some(function (q) { return q.type === "video"; }) && sel.some(function (q) { return q.type === "audio"; });
			if (canC || avPair) it("Combine video and sound into one clip", K + "Shift+A", function () { VE.combine(csel); });
			if (c.link) it("Unlink (move them apart)", "", function () { V.unlink(VE.P, c.id); VE.commit("Unlink"); });
			else { var lp = V.linkCandidate(VE.P, csel); if (lp) it("Link video and sound", "", function () { VE.linkBack(lp); }); }
			if (!c.link && c.type === "video" && VE.hasSound(c)) it("Separate video and audio", K + "Shift+A", function () { VE.separate(sel); });
			var pm = c.media && VE.media(c.media);
			if (pm && pm.kind === "image") { sep(); it("Make a 3D parallax move from this picture…", "", function () { sendToParallax(pm); }); }
			if (c.media && !V.isGfx(c)) { sep(); it("Show in Media", "", function () { VE.showInMedia(c); }, !VE.media(c.media)); it("Change media file…", "", function () { VE.changeMedia(c); }); }
			sep();
			it("Select everything on " + tname, "", function () { VE.sel = V.onTrack(VE.P, tr.id).map(function (q) { return q.id; }); VE.emit("select"); });
		} else if (tr) {
			it("Paste here (" + V.short(info.t) + ", " + tname + ")", "", function () { VE.paste(info.t, tr); }, !cb || tr.lock);
			it("Paste at the playhead", K + "V", function () { VE.paste(); }, !cb);
			if (!info.head && tr.kind === "v") it("Add a title here", "", function () { VE.addTitle(null, info.t, tr.id); }, tr.lock);
			it("Select everything on " + tname, "", function () { VE.sel = V.onTrack(VE.P, tr.id).map(function (q) { return q.id; }); VE.emit("select"); }, !V.onTrack(VE.P, tr.id).length);
			sep();
			it("Rename layer…", "", function () { var nm = window.prompt("Track name", tr.name); if (nm) { tr.name = nm.slice(0, 40); VE.commit("Rename layer"); } });
			it("Add a layer above", "", function () { VE.addTrack("v", tr, "above"); VE.commit("Add layer"); });
			it("Add a layer below", "", function () { VE.addTrack("v", tr, "below"); VE.commit("Add layer"); });
			var li = VE.P.tracks.indexOf(tr), up = VE.P.tracks[li - 1], dn = VE.P.tracks[li + 1];
			it("Move this layer up", "", function () { VE.moveTrack(tr, -1); }, !up);
			it("Move this layer down", "", function () { VE.moveTrack(tr, 1); }, !dn);
			var same = VE.P.tracks.filter(function (q) { return q.kind === tr.kind; }).length;
			it("Delete this layer", "", function () { VE.P.tracks = VE.P.tracks.filter(function (q) { return q !== tr; }); VE.commit("Delete layer"); }, same < 2 || V.onTrack(VE.P, tr.id).length > 0);
			var ne = V.emptyTracks(VE.P).length;
			it("Delete empty layers" + (ne ? " (" + ne + ")" : ""), "", VE.deleteEmptyTracks, !ne);
			if (V.onTrack(VE.P, tr.id).some(function (q) { return q.type === "video"; })) {
				sep(); var cur = tr.vw || "";
				it((cur ? "" : "✓ ") + "Video clips: same as the other layers (" + V.VLOOKS[VE.tl.vlook].toLowerCase() + ")", "", function () { delete tr.vw; VE.commit("Layer look"); }, !cur);
				Object.keys(V.VLOOKS).forEach(function (k) { it((cur === k ? "✓ " : "") + "This layer: " + V.VLOOKS[k].toLowerCase(), "", function () { tr.vw = k; VE.commit("Layer look"); }, cur === k); });
			}
		} else {
			it("Paste at the playhead", K + "V", function () { VE.paste(); }, !cb);
			var ne2 = V.emptyTracks(VE.P).length;
			if (ne2) { sep(); it("Delete empty layers (" + ne2 + ")", "", VE.deleteEmptyTracks); }
		}
		if (items[items.length - 1] === "-") items.pop();
		var el = document.createElement("div"); el.className = "vd-ctx"; el.setAttribute("role", "menu");
		el.innerHTML = items.map(function (q, i) { return q === "-" ? '<hr role="separator">' : '<button type="button" role="menuitem" data-i="' + i + '"' + (q.off ? " disabled" : "") + "><span>" + esc(q.l) + "</span><kbd>" + esc(q.k) + "</kbd></button>"; }).join("");
		app.appendChild(el); ctxEl = el;
		var r = el.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
		el.style.left = Math.max(4, Math.min(x, W - r.width - 4)) + "px"; el.style.top = Math.max(4, y + r.height > H - 4 ? y - r.height : y) + "px";
		el.addEventListener("click", function (e) { var b = e.target.closest("button[data-i]"); if (!b || b.disabled) return; var q = items[+b.getAttribute("data-i")]; ctxClose(); q.f(); });
		el.addEventListener("keydown", function (e) {
			var bs = [].slice.call(el.querySelectorAll("button:not([disabled])")), i = bs.indexOf(document.activeElement);
			if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); (bs[(i + (e.key === "ArrowDown" ? 1 : bs.length - 1)) % bs.length] || bs[0]).focus(); }
			else if (e.key === "Escape") { e.preventDefault(); ctxClose(); }
			e.stopPropagation();
		});
		var first = el.querySelector("button:not([disabled])"); if (first) first.focus({ preventScroll: true });
	};
	document.addEventListener("pointerdown", function (e) { if (ctxEl && !ctxEl.contains(e.target)) ctxClose(); }, true);
	window.addEventListener("blur", ctxClose); window.addEventListener("resize", ctxClose);
	document.addEventListener("scroll", function (e) { if (ctxEl && !ctxEl.contains(e.target)) ctxClose(); }, true);

	/* ---------- clip operations ---------- */
	function targets() { var s = VE.selected(); return s; }
	/* pauses of MES recordings (m.pz): timeline times of every visible clip's pauses, and splitting a clip (and its linked sound) at them */
	VE.pauseList = function () {
		var out = []; VE.P.clips.forEach(function (c) { var m = VE.media(c.media), tr = V.track(VE.P, c.track); if (!m || !tr || tr.hide) return; if (m.sc) out = out.concat(V.sectionTimes(c, m.sc).map(function (s) { return s.t; })); if (m.pz && VE.showPauses) out = out.concat(V.pauseTimes(c, m.pz)); });
		return out;
	};
	/* sections of MES recordings (m.sc): the marks shown by default. Pauses (m.pz) are kept but only drawn / jumped to when switched on */
	VE.showPauses = !!UI.pauses;
	VE.setPauses = function (on) { VE.showPauses = UI.pauses = !!on; saveUI(); paintMarksBar(); VE.tl.render(); };
	VE.splitAtSections = function (list) {
		var eps = 1 / VE.P.fps, n = 0, locked = 0, ids = list.map(function (c) { return c.id; }), made = ids.slice();
		ids.forEach(function (id) {
			var c = V.clip(VE.P, id), m = c && VE.media(c.media), tr = c && V.track(VE.P, c.track); if (!m || !m.sc) return;
			if (tr && tr.lock) { locked++; return; }
			V.sectionTimes(c, m.sc).reverse().forEach(function (s) { var cur = V.clip(VE.P, id); if (cur && s.t > cur.start + eps && s.t < V.end(cur) - eps) { var r = V.splitAt(VE.P, [id], s.t, function () { return V.uid("c"); }, eps); if (r.length) { n++; made = made.concat(r); } } });
		});
		if (!n) { toast(locked ? "That track is locked." : "Nothing to split: no section starts inside " + (list.length === 1 ? "this clip." : "these clips.")); return; }
		VE.sel = made.filter(function (id) { return V.clip(VE.P, id); });
		VE.commit("Split at the sections"); toast("Split at " + n + (n === 1 ? " section start." : " section starts."));
	};
	/* above the timeline, only when a clip comes from a MES recording: a list of the sections (pick one = go there) and the pauses switch */
	var secSig = "";
	function paintMarksBar() {
		var box = $("vd-recmarks"), sel = $("vd-seclist"), pb = $("vd-pauses"); if (!box) return;
		var list = V.sectionList(VE.P, VE.media), pz = VE.P.clips.some(function (c) { var m = VE.media(c.media); return m && m.pz; }), many = {};
		list.forEach(function (s) { many[s.m] = 1; }); many = Object.keys(many).length > 1;
		["vd-secprev", "vd-secnext"].forEach(function (id) { $(id).hidden = !list.length; }); pb.hidden = !pz; pb.setAttribute("aria-pressed", VE.showPauses ? "true" : "false"); pb.classList.toggle("vd-on", VE.showPauses);
		$("vd-secwrap").hidden = !list.length;
		var html = '<option value="">⚑ Sections (' + list.length + ')</option><optgroup label="Go to">' + list.map(function (s) { var m = VE.media(s.m); return '<option value="' + s.t + "|" + esc(s.clip) + '">' + esc(V.tc(s.t + 0.04, VE.P.fps).replace(/;\d+$/, "") + "  " + (s.n === "Section " + s.k ? s.n : s.k + " · " + s.n) + (many ? "  (" + (m.origName || m.name) + ")" : "")) + "</option>"; }).join("") + '</optgroup><optgroup label="Change"><option value="edit">✎ Name or delete sections…</option></optgroup><optgroup label="Split"><option value="split">✂ Split the selected clips (or all) at their sections</option></optgroup>';
		if (html !== secSig) { secSig = html; sel.innerHTML = html; sel.value = ""; }
		if (window.MESSelect && !sel.__ss) window.MESSelect.enhance(sel, { placeholder: "Find a section…", noun: "sections" });
	}
	$("vd-seclist").addEventListener("change", function () {
		var v = this.value; this.value = ""; if (!v) return;
		if (v === "edit") { VE.editSections(); return; }
		if (v === "split") { var s = VE.selected().filter(function (c) { var m = VE.media(c.media); return m && m.sc; }); VE.splitAtSections(s.length ? s : VE.P.clips.filter(function (c) { var m = VE.media(c.media); return m && m.sc; })); return; }
		var t = +v.split("|")[0]; if (P.playing) P.pause(); P.seek(t); VE.tl.reveal(t); VE.sel = [v.split("|")[1]]; VE.emit("select");
	});
	/* sections of your own (key M): a section start on the video or sound at the playhead, in its file's time, so it stays with the picture
	   when the clip is moved, trimmed or split */
	function secClip() {
		var ok = function (c) { var tr = V.track(VE.P, c.track); return V.hasSource(c) && VE.media(c.media) && V.active(c, VE.t) && tr && !tr.hide; };
		var s = VE.selected().filter(ok)[0]; if (s) return s;
		var L = VE.P.clips.filter(ok), at = function (c) { return VE.P.tracks.indexOf(V.track(VE.P, c.track)) + (c.type === "video" ? 0 : 1e4); };
		return L.sort(function (a, b) { return at(a) - at(b); })[0] || null;
	}
	function secSave(id, sc, s1, label) { var r = VE.root; r.sc = r.sc || {}; r.sc[id] = { sc: sc || [], s1: s1 || "" }; VE.commit(label); }
	function secTime(t) { return V.tc(t + 0.04, VE.P.fps).replace(/;\d+$/, ""); }
	VE.addSectionHere = function () {
		var c = secClip(); if (!c) { toast(VE.P.clips.length ? "Put the playhead on a video or sound clip first: a section starts there." + (VE.P.clips.some(function (q) { return V.isGroup(q) && V.active(q, VE.t); }) ? " Open the group (double-click it) to add one inside it." : "") : "Add a video or sound to the timeline first."); return; }
		var m = VE.media(c.media), s = V.srcAt(c, VE.t), n = V.addSection(m.sc, s);
		if (!n) { toast("A section starts here already."); return; }
		var t = VE.t; secSave(m.id, n, m.s1, "Add section");
		toast("Section " + V.sectionAt(n, m.s1, s + 0.01).k + " starts at " + secTime(t) + ". Name it in the Sections list > Name or delete sections.", 5000);
	};
	VE.goSection = function (dir) {
		var list = V.sectionList(VE.P, VE.media); if (!list.length) { toast("No sections yet: press M (or + Section) where one should start."); return; }
		var x = V.sectionStep(list, VE.t, dir, P.playing ? 1 : 0); if (!x) { if (dir > 0) { toast("This is the last section.", 2500); return; } P.seek(0); VE.tl.reveal(0); return; }
		P.seek(x.t); VE.tl.reveal(x.t);
	};
	$("vd-secadd").onclick = VE.addSectionHere; $("vd-secprev").onclick = function () { VE.goSection(-1); }; $("vd-secnext").onclick = function () { VE.goSection(1); };
	VE.editSections = function () {
		var q = "";
		function rows() { var seen = {}; return V.sectionList(VE.P, VE.media).filter(function (s) { var k = s.m + "|" + s.k; if (seen[k]) return false; seen[k] = 1; return true; }); }
		function own(s) { var m = VE.media(s.m); return s.k > 1 ? m.sc[s.k - 2].n : m.s1 || ""; }
		function paint() {
			var box = $("vd-secrows"); if (!box) return; var all = rows(), many = all.some(function (s) { return s.m !== all[0].m; }), lq = q.toLowerCase();
			$("vd-secfind").hidden = all.length < 10;
			box.innerHTML = all.filter(function (s) { return !lq || (s.k + " " + s.n).toLowerCase().indexOf(lq) >= 0; }).map(function (s) {
				var m = VE.media(s.m);
				return '<div class="vd-secrow" data-m="' + esc(s.m) + '" data-k="' + s.k + '"><button type="button" class="vd-btn vd-sm" data-t="' + s.t + '" title="Go there">' + esc(secTime(s.t)) + '</button><input type="text" maxlength="80" value="' + esc(own(s)) + '" placeholder="Section ' + s.k + '" aria-label="Name of section ' + s.k + '">' +
					(s.k > 1 ? '<button type="button" class="vd-btn vd-sm" data-del="1" title="Delete this section start (the video is not changed)" aria-label="Delete section ' + s.k + '">&times;</button>' : "<span></span>") + (many ? "<small>" + esc(m.origName || m.name) + "</small>" : "") + "</div>";
			}).join("") || '<p class="vd-dtxt">' + (all.length ? "No section matches." : "No sections yet. Close this and press M where one should start.") + "</p>";
		}
		dialog('<h3>Sections</h3><p class="vd-dtxt">Type a name, or press &times; to delete a section start. The video itself is not changed, and Undo works.</p><input type="search" id="vd-secfind" class="vd-secfind" placeholder="Find a section…" aria-label="Find a section" hidden><div id="vd-secrows"></div><div class="vd-dlgact"><button type="button" class="vd-btn vd-primary" id="vd-secdone">Done</button></div>');
		paint();
		$("vd-secfind").oninput = function () { q = this.value; paint(); };
		$("vd-secdone").onclick = closeDialog;
		function put(inp) {
			var r = inp.closest(".vd-secrow"), m = VE.media(r.getAttribute("data-m")), k = +r.getAttribute("data-k"), v = inp.value.trim(), sc = JSON.parse(JSON.stringify(m.sc || [])), s1 = m.s1;
			if (k > 1) { if (!sc[k - 2] || sc[k - 2].n === v) return; sc[k - 2].n = v; } else { if ((s1 || "") === v) return; s1 = v; }
			secSave(m.id, sc, s1, "Name section");
		}
		var box = $("vd-secrows");
		box.addEventListener("change", function (e) { if (e.target.tagName === "INPUT") put(e.target); });
		box.addEventListener("keydown", function (e) { if (e.key !== "Enter" || e.target.tagName !== "INPUT") return; e.preventDefault(); put(e.target); var L = [].slice.call(box.querySelectorAll("input")), n = L[L.indexOf(e.target) + 1]; if (n) { n.focus(); n.select(); } else $("vd-secdone").focus(); });
		box.addEventListener("click", function (e) {
			var b = e.target.closest("button"); if (!b) return; var r = b.closest(".vd-secrow");
			if (b.hasAttribute("data-t")) { P.seek(+b.getAttribute("data-t")); VE.tl.reveal(VE.t); return; }
			var m = VE.media(r.getAttribute("data-m")), k = +r.getAttribute("data-k"); secSave(m.id, (m.sc || []).filter(function (x, i) { return i !== k - 2; }), m.s1, "Delete section"); paint();
		});
	};
	$("vd-pauses").onclick = function () { VE.setPauses(!VE.showPauses); };
	VE.on("change", paintMarksBar); VE.on("recmarks", paintMarksBar); VE.on("bin", paintMarksBar);
	VE.splitAtPauses = function (c) {
		var m = VE.media(c.media), ts = m ? V.pauseTimes(c, m.pz) : [];
		var tr = V.track(VE.P, c.track); if (tr && tr.lock) { toast("That track is locked."); return; }
		if (!ts.length) { toast("This clip has no pauses inside it."); return; }
		var made = [c.id];
		ts.sort(function (a, b) { return b - a; }).forEach(function (t) { var cur = V.clip(VE.P, c.id); if (cur && t > cur.start + 1 / VE.P.fps && t < V.end(cur) - 1 / VE.P.fps) made = made.concat(V.splitAt(VE.P, [c.id], t, function () { return V.uid("c"); }, 1 / VE.P.fps)); });
		VE.sel = made.filter(function (id) { var x = V.clip(VE.P, id); return x && x.track === c.track; });
		VE.commit("Split at the pauses"); toast("Split into " + (ts.length + 1) + " parts at the pauses.");
	};
	VE.split = function () {
		var t = VE.t, list = targets().filter(function (c) { return V.active(c, t) && t > c.start; });
		if (!list.length) list = VE.P.clips.filter(function (c) { var tr = V.track(VE.P, c.track); return tr && !tr.lock && t > c.start && t < V.end(c); });
		var selTr = VE.selected().map(function (c) { return c.track; }), newSel = V.splitAt(VE.P, list.map(function (c) { return c.id; }), t, function () { return V.uid("c"); }, 1 / VE.P.fps);
		if (!newSel.length) { toast("Put the playhead inside a clip to split it."); return; }
		VE.sel = newSel.filter(function (id) { var c = V.clip(VE.P, id); return c && selTr.indexOf(c.track) >= 0; });
		if (!VE.sel.length) VE.sel = newSel.slice();
		VE.commit("Split");
	};
	// every layer at the playhead, whatever is selected (Camtasia's "Split All"); locked layers stay whole
	VE.splitAll = function () {
		var t = VE.t, selTr = VE.selected().map(function (c) { return c.track; }), list = VE.P.clips.filter(function (c) { var tr = V.track(VE.P, c.track); return tr && !tr.lock && t > c.start && t < V.end(c); });
		var made = V.splitAt(VE.P, list.map(function (c) { return c.id; }), t, function () { return V.uid("c"); }, 1 / VE.P.fps);
		if (!made.length) { toast("Put the playhead inside a clip to split it."); return; }
		VE.sel = made.filter(function (id) { var c = V.clip(VE.P, id); return c && selTr.indexOf(c.track) >= 0; });   // nothing selected before = nothing now, so Delete can't take every layer
		VE.commit("Split all layers"); toast("Split " + made.length + (made.length === 1 ? " clip" : " clips") + " at the playhead.");
	};
	VE.del = function (ripple) {
		if (VE.animSel) {   // an animation arrow is selected: Delete removes just that animation, not the clip
			var ac = VE.selected().filter(function (c) { return (c.anims || []).some(function (a) { return a.id === VE.animSel; }); })[0];
			if (ac) {
				var atr = V.track(VE.P, ac.track); if (atr && atr.lock) { toast("That track is locked."); return; }
				ac.anims = V.cleanAnims(ac.anims.filter(function (a) { return a.id !== VE.animSel; })); if (ac.anims && !ac.anims.length) ac.anims = null;
				VE.animSel = null; VE.commit("Delete animation"); return;
			}
			VE.animSel = null;
		}
		var ids = V.withLinks(VE.P, targets().map(function (c) { return c.id; })).filter(function (id) { var c = V.clip(VE.P, id), tr = c && V.track(VE.P, c.track); return c && !(tr && tr.lock); });
		if (!ids.length) { toast("Select a clip first."); return; }
		V.removeClips(VE.P, ids, ripple); VE.sel = []; VE.commit(ripple ? "Ripple delete" : "Delete");
	};
	// group (Camtasia): the selected clips (and the sound linked to them) become one clip on one layer; double-click it to edit inside
	VE.groupSel = function () {
		var ids = V.withLinks(VE.P, targets().map(function (c) { return c.id; })).filter(function (id) { var c = V.clip(VE.P, id), tr = c && V.track(VE.P, c.track); return c && !(tr && tr.lock); });
		if (!ids.length) { toast("Select the clips to group first (Shift- or Ctrl-click them, or drag a box round them), then group them."); return; }
		var g = V.makeGroup(VE.P, ids, V.uid("g"), V.groupName(VE.root)); if (!g) return;
		VE.sel = [g.id]; VE.commit("Group");
		toast("Grouped " + ids.length + " clip" + (ids.length === 1 ? "" : "s") + " into " + g.name + ": one clip on one layer. Double-click it (or press Open) to edit what is inside. " + (/Mac|iP/.test(navigator.platform || "") ? "⌘" : "Ctrl+") + "Shift+G takes them out again.", 7000);
	};
	VE.ungroupSel = function (list) {
		var gs = (list || targets()).filter(V.isGroup); if (!gs.length) { toast("Select a group first."); return; }
		var ids = [], lost = false;
		gs.forEach(function (g) {
			var cr = g.crop || {};
			if (Math.abs(g.x - 0.5) > 1e-6 || Math.abs(g.y - 0.5) > 1e-6 || Math.abs(g.scale - 1) > 1e-6 || g.rot || g.op < 1 || (g.anims && g.anims.length) || g.fin || g.fout || g.xin || cr.l || cr.t || cr.r || cr.b) lost = true;
			(V.ungroupClip(VE.P, g.id) || []).forEach(function (k) { ids.push(k.id); });
		});
		VE.sel = ids; VE.commit("Ungroup");
		toast(lost ? "Ungrouped. The group's position, size, fades and animations were not carried over to the clips (its volume was)." : "Ungrouped: the clips are back on their own layers.", lost ? 7000 : 3500);
	};
	VE.duplicate = function () {
		var list = V.withLinks(VE.P, targets().map(function (c) { return c.id; })).map(function (id) { return V.clip(VE.P, id); }).filter(Boolean); if (!list.length) return; var ns = [], links = {};
		var a0 = Math.min.apply(null, list.map(function (c) { return c.start; })), shift = Math.max.apply(null, list.map(V.end)) - a0;
		list.forEach(function (c) { var d = JSON.parse(JSON.stringify(c)); d.id = V.uid("c"); if (d.link) d.link = links[d.link] || (links[d.link] = V.uid("L")); if (d.grp) d.grp = links["g" + d.grp] || (links["g" + d.grp] = V.uid("G")); var st = V.canPlace(VE.P, c.track, c.start + shift, V.dur(c)) ? c.start + shift : V.fitOnTrack(VE.P, c.track, V.end(c), V.dur(c)); d.start = st == null ? V.end(c) : st; VE.P.clips.push(d); ns.push(d.id); });
		VE.sel = ns; VE.commit("Duplicate");
	};
	// pasted text becomes a title: long text gets smaller letters and more time on screen (about 3 words a second, 4-15 s)
	function pasteTitle(s) {
		if (s.length > 1000) { s = s.slice(0, 1000).replace(/\s+\S*$/, "") + "…"; toast("That was long: the title keeps the first 1,000 characters."); }
		var words = s.split(/\s+/).length, lines = s.split("\n").length, n = s.length;
		var size = n > 300 || lines > 8 ? 0.04 : n > 120 || lines > 4 ? 0.05 : n > 50 || lines > 2 ? 0.065 : 0.09;
		var big = size < 0.065;
		VE.addTitle({ y: big ? 0.5 : 0.82, dur: Math.round(Math.min(15, Math.max(4, words / 3))), text: { s: s, size: size, align: lines > 1 && big ? "left" : "center", wrap: big ? 0.86 : 0.8 } });
	}
	VE.addTitle = function (preset, at, trackId) {
		var pr = preset || {}, t0 = at != null ? at : VE.t, vt = VE.P.tracks.filter(function (t) { return t.kind === "v" && !t.lock && !t.mag; }), tr = trackId ? V.track(VE.P, trackId) : null, dur = pr.dur || 4;
		if (tr && (tr.lock || tr.kind !== "v" || (!tr.mag && !V.canPlace(VE.P, tr.id, t0, dur)))) tr = null;
		for (var j = 0; !tr && j < vt.length; j++) if (V.canPlace(VE.P, vt[j].id, t0, dur)) tr = vt[j];
		if (!tr) tr = VE.addTrack("v");
		var c = V.clipDefaults({ id: V.uid("c"), type: "text", track: tr.id, start: t0, in: 0, out: dur, fin: 0.3, fout: 0.3, x: pr.x != null ? pr.x : 0.5, y: pr.y != null ? pr.y : 0.82, text: Object.assign({}, pr.text || {}) });
		if (tr.mag) { VE.P.clips.push(c); V.magnetInsert(VE.P, tr.id, c.id, t0); VE.sel = [c.id]; VE.commit("Add title"); return; }
		VE.P.clips.push(c); VE.sel = [c.id]; VE.commit("Add title");
		if (c.text.tm) return;   // timers: nothing to type
		setTimeout(function () { if (V.active(c, VE.t)) VE.preview.editText(c); else { var ta = $("vd-ttext"); if (ta) { ta.focus(); ta.select(); } } }, 60);
	};
	// a shape / annotation clip at the playhead (or where it was dropped), on the first unlocked layer with room; a number badge
	// counts up from the last badge in the project
	VE.addShape = function (preset, at, trackId) {
		var pr = preset || {}, t0 = at != null ? at : VE.t, dur = pr.dur || 4, vt = VE.P.tracks.filter(function (t) { return t.kind === "v" && !t.lock && !t.mag; }), tr = trackId ? V.track(VE.P, trackId) : null;
		if (tr && (tr.lock || tr.kind !== "v" || (!tr.mag && !V.canPlace(VE.P, tr.id, t0, dur)))) tr = null;
		for (var j = 0; !tr && j < vt.length; j++) if (V.canPlace(VE.P, vt[j].id, t0, dur)) tr = vt[j];
		if (!tr) tr = VE.addTrack("v");
		var S = JSON.parse(JSON.stringify(pr.shape || {}));
		if (S.k === "badge") { var ns = VE.P.clips.filter(function (q) { return q.type === "shape" && q.shape && q.shape.k === "badge"; }).map(function (q) { return parseInt(q.shape.n, 10) || 0; }); S.n = ns.length ? Math.max.apply(null, ns) + 1 : 1; }
		var c = V.clipDefaults({ id: V.uid("c"), type: "shape", track: tr.id, start: t0, in: 0, out: dur, fin: pr.fin != null ? pr.fin : 0.2, fout: pr.fout != null ? pr.fout : 0.2, x: pr.x != null ? pr.x : 0.5, y: pr.y != null ? pr.y : 0.5, rot: pr.rot || 0, shape: S });
		VE.P.clips.push(c); if (tr.mag) V.magnetInsert(VE.P, tr.id, c.id, t0);
		VE.sel = [c.id]; VE.commit("Add " + (pr.name || "shape").toLowerCase());
	};
	// an animated background (MESShaders look) behind everything: on the lowest layer, below what is there at that time (a new layer when there is no
	// room). With a title or another clip selected and nothing said about the time, it starts with it and is as long as it.
	VE.addBackground = function (look, at, trackId) {
		var A = window.MESShaders; if (!A) { toast("The animated backgrounds could not load: reload the page."); return; }
		if (!A.shared().ok()) { toast("Animated backgrounds need WebGL 2, which is off in this browser."); return; }
		look = A.clean(look); var s = VE.selected()[0], tr = null, t0 = at != null ? at : VE.t, dur = 8;
		if (at == null && s && !V.isBg(s) && s.type !== "audio") { t0 = s.start; dur = V.dur(s); }
		if (trackId) { tr = V.track(VE.P, trackId); if (tr && (tr.lock || !V.canPlace(VE.P, tr.id, t0, dur))) tr = null; }
		var T = VE.P.tracks, low = -1, over = false;
		if (!tr) {
			VE.P.clips.forEach(function (c) { if (c.type === "audio" || c.start >= t0 + dur - 1e-6 || V.end(c) <= t0 + 1e-6) return; low = Math.max(low, T.indexOf(V.track(VE.P, c.track))); if (c.type === "video" || c.type === "image") over = true; });
			for (var j = T.length - 1; !tr && j > low; j--) if (T[j].kind === "v" && !T[j].lock && !T[j].mag && V.canPlace(VE.P, T[j].id, t0, dur)) tr = T[j];
			if (!tr) tr = VE.addTrack("v", T[T.length - 1], "below");
		}
		var c = V.clipDefaults({ id: V.uid("c"), type: "shape", track: tr.id, start: t0, in: 0, out: dur, x: 0.5, y: 0.5, shape: { k: "bg", look: look, w: 1, h: 1, shadow: false } });
		VE.P.clips.push(c); if (tr.mag) V.magnetInsert(VE.P, tr.id, c.id, t0);
		VE.sel = [c.id]; VE.commit("Add animated background"); if (VE.t < t0 || VE.t > t0 + dur) VE.preview.seek(t0);
		if (over && !trackId) toast("The background is behind your video there, so you may not see it. Make the video smaller, or drag the background to a free place on the timeline.", 7000);
		return c;
	};
	// an effect clip (lightning, rain, snow ...) over the whole frame at the playhead; with "Add the matching sound" ticked its sound comes too
	VE.addEffect = function (kind, at, trackId) {
		var X = window.MESVfx, K = X && X.kind(kind); if (!K) { toast("The effects could not load: reload the page."); return; }
		var dur = kind === "flash" ? 1 : kind === "lightning" ? 6 : 8;
		VE.addShape({ name: K.name, dur: dur, x: 0.5, y: 0.5, fin: kind === "flash" || kind === "lightning" ? 0 : 0.4, fout: kind === "flash" ? 0 : 0.4, shape: { k: "fx", fx: kind, p: X.norm(kind), seed: 1 + Math.floor(Math.random() * 1e6), w: 1, h: 1, shadow: false } }, at, trackId);
		var c = VE.selected()[0]; if (!c) return;
		if (K.snd && UI.fxSnd !== false) VE.addFxSound(c);
	};
	// the sound that goes with an effect clip, made in the browser (thunder at the same moments as the bolts), as a WAV in Media and a sound clip
	VE.addFxSound = function (c) {
		var X = window.MESVfx, S = c && c.shape; if (!X || !S || S.k !== "fx") return;
		var snd = X.soundFor(S.fx, S.p, V.dur(c), S.seed || 1, 48000); if (!snd) { toast("This effect has no sound."); return; }
		var nm = X.sound1(snd.kind).name, f = new File([X.wav(snd.ch, snd.sr)], nm + ".wav", { type: "audio/wav" }), t0 = c.start;
		VE.addFiles([f]).then(function (out) { var m = out && out[0]; if (!m) return; (function w(n) { if (m.state === "ready") { VE.tl.placeMedia(m, null, null, t0); toast(nm + " sound added under the effect."); } else if (m.state === "error" || n > 600) toast("Could not make the sound."); else setTimeout(function () { w(n + 1); }, 100); })(0); });
	};
	function mark(which) {
		VE.P.marks = VE.P.marks || {}; VE.P.marks[which] = VE.t;
		if (VE.P.marks.in != null && VE.P.marks.out != null && VE.P.marks.out < VE.P.marks.in) { var x = VE.P.marks.in; VE.P.marks.in = VE.P.marks.out; VE.P.marks.out = x; }
		VE.commit("Mark " + which);
	}
	function marksOk() { var m = VE.P.marks || {}; return m.in != null && m.out != null && m.out - m.in > 1e-3; }
	$("vd-split").onclick = VE.split; $("vd-split2").onclick = VE.split; $("vd-splitall").onclick = $("vd-splitall2").onclick = VE.splitAll; $("vd-del").onclick = function () { VE.del(false); }; $("vd-ripple").onclick = function () { VE.del(true); };
	$("vd-in").onclick = function () { mark("in"); }; $("vd-out").onclick = function () { mark("out"); };
	$("vd-clearmarks").onclick = function () { VE.P.marks = { in: null, out: null }; VE.commit("Clear marks"); };
	/* "Play only a part": a highlight for looking at one part again and again. Not in the project, not in the undo steps, not in the export */
	var prScope = "";
	VE.playOnly = function (off) {
		if (P.range || off === true) { if (P.range) { P.setRange(null); toast("Playing everything again."); } return; }
		var r = V.pickRange(VE.P, VE.media, VE.sel, VE.t); if (!r) return toast("Add a clip to the timeline first.");
		prScope = VE.path().join(); P.setRange(r); VE.tl.reveal(r.a);
		toast({ marks: "The marked part (In to Out)", section: "This section", clips: VE.sel.length > 1 ? "The selected clips" : "The selected clip", near: "10 seconds from here" }[r.why] + ": Play now always starts at its beginning and stops at its end. Drag its blue edges to change it, or Shift + drag on the time ruler for another part. Q or Esc ends it.", 8000);
	};
	$("vd-only").onclick = function () { VE.playOnly(); }; $("vd-prx").onclick = function () { VE.playOnly(true); };
	var ONLYT = "Highlight a part, so Play always starts at its beginning and stops at its end (Q): the part marked with In and Out, else this section, else the selected clips. Or Shift + drag on the time ruler. The export stays the whole video.";
	function paintOnly() {
		var r = VE.preview.range, b = $("vd-only"); b.classList.toggle("is-on", !!r); b.setAttribute("aria-pressed", r ? "true" : "false"); $("vd-play").classList.toggle("is-part", !!r);
		b.innerHTML = r ? "&#9654; Only " + V.short(r.a) + " &ndash; " + V.short(r.b) + " &nbsp;&times;" : "&#9654; Play only a part";
		b.title = r ? "Play everything again (Q or Esc)" : ONLYT;
	}
	VE.on("range", function (r) { if (r) prScope = VE.path().join(); paintOnly(); });
	$("vd-only").title = ONLYT;
	VE.on("change", function () { var r = P.range; if (!r) return; var d = V.duration(VE.P); if (prScope !== VE.path().join() || r.a > d - 0.05) P.setRange(null); else if (r.b > d) P.setRange(r); });
	$("vd-cutrange").onclick = function () { if (!marksOk()) return; var m = VE.P.marks; V.removeRange(VE.P, m.in, m.out, function () { return V.uid("c"); }); VE.P.marks = { in: null, out: null }; VE.preview.seek(m.in); VE.commit("Cut out marked part"); };
	$("vd-addv").onclick = function () { VE.addTrack("v"); VE.commit("Add layer"); };
	$("vd-addtitle").onclick = function () { VE.addTitle(); };
	$("vd-undo").onclick = VE.undo; $("vd-redo").onclick = VE.redo; $("vd-undo2").onclick = VE.undo; $("vd-redo2").onclick = VE.redo;
	// one Snap setting for the timeline and the preview (remembered); Alt while dragging does the opposite
	VE.tl.snap = UI.snap !== false; $("vd-snapchk").checked = VE.tl.snap;
	$("vd-snapchk").onchange = function () { VE.tl.snap = this.checked; UI.snap = this.checked; saveUI(); };

	/* ---------- zoom ---------- */
	var zr = $("vd-zoom");
	// log scale from VE.PPS_MIN (about 10 hours across a screen) to 600 px a second
	var ZL0 = Math.log10(VE.PPS_MIN), ZL1 = Math.log10(600);
	function z2s(v) { return Math.pow(10, ZL0 + v / 1000 * (ZL1 - ZL0)); }
	function s2z(p) { return Math.round((Math.log10(Math.max(VE.PPS_MIN, p)) - ZL0) / (ZL1 - ZL0) * 1000); }
	zr.value = s2z(VE.pps);
	zr.addEventListener("input", function () { VE.tl.zoom(z2s(+zr.value)); });
	VE.on("zoom", function (p) { zr.value = s2z(p); });
	$("vd-zin").onclick = function () { VE.tl.zoom(VE.pps * 1.5); }; $("vd-zout").onclick = function () { VE.tl.zoom(VE.pps / 1.5); }; $("vd-zfit").onclick = function () { VE.tl.fit(); };

	/* ---------- transport ---------- */
	var P = VE.preview;
	$("vd-play").onclick = function () { P.toggle(); };
	// speed: - / + in 0.05 steps (hold = keeps going and speeds up), a preset list, "Type a speed..." for any value from 1 frame / s to 45x
	var spSel = $("vd-speed"), spIn = $("vd-spin");
	function fillSpeed() {
		var s = P.speed, fps = VE.P.fps, L = V.SPEED_PRESETS.slice(), min = V.speedMin(fps), h = "";
		if (L.indexOf(min) < 0) L.unshift(min);
		if (!L.some(function (x) { return Math.abs(x - s) < 1e-9; })) { L.push(s); L.sort(function (a, b) { return a - b; }); }
		L.forEach(function (x) { h += '<option value="' + x + '"' + (Math.abs(x - s) < 1e-9 ? " selected" : "") + ">" + V.speedLabel(x, fps) + "</option>"; });
		spSel.innerHTML = h + '<option value="type" title="Type any speed: 2.35, 300%, 1/2 or 5 fps">Type…</option>';
		spSel.classList.toggle("is-on", Math.abs(s - 1) > 1e-9);
		$("vd-spdn").disabled = s <= min + 1e-9; $("vd-spup").disabled = s >= V.SPEED_MAX - 1e-9;
	}
	P.speed = V.clampSpeed(UI.speed || 1, VE.P.fps); fillSpeed();
	spSel.onchange = function () {
		if (spSel.value !== "type") return P.setSpeed(+spSel.value);
		spSel.value = String(P.speed); spSel.hidden = true; spIn.hidden = false; spIn.value = V.speedLabel(P.speed, VE.P.fps).replace("×", ""); spIn.focus(); spIn.select();
	};
	function closeIn() { spIn.hidden = true; spSel.hidden = false; }
	spIn.addEventListener("keydown", function (e) {
		e.stopPropagation();
		if (e.key === "Escape") { e.preventDefault(); closeIn(); spSel.focus(); return; }
		if (e.key !== "Enter") return;
		e.preventDefault(); var v = V.parseSpeed(spIn.value, VE.P.fps);
		if (v == null) { toast("Type a speed like 2.35, 300%, 1/2 or 5 fps (from 1 frame per second up to 45×)."); return; }
		closeIn(); P.setSpeed(v); spSel.focus();
	});
	spIn.addEventListener("blur", function () { setTimeout(closeIn, 120); });
	// hold - / +: one step at once, then repeats after 0.4 s; 0.05 steps for the first second, then 0.25, then 1
	[["vd-spdn", -1], ["vd-spup", 1]].forEach(function (b) {
		var el = $(b[0]), t0 = 0, tm = 0, held = false;
		function stop() { clearTimeout(tm); tm = 0; }
		function rep() { var dt = performance.now() - t0; P.nudgeSpeed(b[1], dt > 2600 ? 1 : dt > 1400 ? 0.25 : 0.05); tm = setTimeout(rep, 90); }
		el.addEventListener("pointerdown", function (e) { if (e.button !== 0 || el.disabled) return; e.preventDefault(); held = true; t0 = performance.now(); P.nudgeSpeed(b[1]); tm = setTimeout(rep, 420); });
		["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) { el.addEventListener(ev, stop); });
		el.addEventListener("click", function (e) { if (held) { held = false; return; } P.nudgeSpeed(b[1]); });   // keyboard Enter / Space
	});
	// keys like the Video Speed Controller: [ ] = 0.05 slower / faster, Y (or U) = 1x, P = 2x; pressing Y or P again goes back to the speed you had.
	// "Before" = the last speed that stayed put for 0.6 s, so holding - / + (many small steps) counts as one change.
	var spSettled = P.speed, spPrev = Math.abs(P.speed - 1) > 1e-9 ? 1 : 2, spSetT = 0;
	function spSettle() { clearTimeout(spSetT); spSetT = 0; if (Math.abs(P.speed - spSettled) > 1e-9) { spPrev = spSettled; spSettled = P.speed; } }
	VE.goSpeed = function (to) {
		spSettle(); to = V.clampSpeed(to, VE.P.fps);
		if (Math.abs(to - spSettled) < 1e-9) return false;
		spPrev = spSettled; spSettled = to; P.setSpeed(to); return true;
	};
	VE.speedKey = function (to) {   // Y = 1x, P = 2x: pressing it again goes back to the speed before
		spSettle(); if (Math.abs(P.speed - to) < 1e-9) VE.goSpeed(spPrev); else VE.goSpeed(to);
	};
	VE.prevSpeed = function () { VE.goSpeed(spPrev); };

	var spToastT = 0;
	VE.on("speed", function (s) {
		UI.speed = s; saveUI(); fillSpeed();
		if (Math.abs(s - spSettled) > 1e-9) { clearTimeout(spSetT); spSetT = setTimeout(spSettle, 600); }
		leftText();
		clearTimeout(spToastT);
		spToastT = setTimeout(function () { if (Math.abs(s - 1) > 1e-9) toast("Preview speed " + V.speedLabel(s, VE.P.fps) + (s > 16 + 1e-9 || s < 0.0625 - 1e-9 ? ": the browser can't play this fast or slow, so frames are skipped and there is no sound" : "") + " (the exported video is not changed)", 3500); }, 250);
	});
	VE.on("change", function () { if (P.speed < V.speedMin(VE.P.fps) - 1e-9) P.setSpeed(P.speed); else fillSpeed(); });
	// previous / next clip edge (Camtasia: Ctrl+Alt+Left / Right)
	VE.goEdit = function (dir) { if (P.playing) P.pause(); var t = V.nextEdit(VE.P, VE.t, dir, 0.5 / VE.P.fps, VE.pauseList()); if (t == null) t = dir > 0 ? V.duration(VE.P) : 0; P.seek(t); VE.tl.reveal(t); };
	// one frame back / forward; pressing and holding keeps stepping, waiting for each frame to show so it never runs ahead of the picture
	VE.stepFrame = function (dir, big) { if (P.playing) P.pause(); P.seek(VE.t + dir * (big ? 1 : 1 / VE.P.fps)); VE.tl.reveal(VE.t); };
	// C / the CC button: hide or show the layers that hold captions (a hidden layer is also left out of the exported video)
	function capTracks() { var ids = {}; V.capList(VE.P).forEach(function (c) { ids[c.track] = 1; }); return VE.P.tracks.filter(function (t) { return ids[t.id]; }); }
	function ccBtn() { var b = $("vd-cc"), T = capTracks(); b.hidden = !T.length; var on = T.some(function (t) { return !t.hide; }); b.setAttribute("aria-pressed", String(on)); b.title = (on ? "Hide" : "Show") + " the captions (C)"; }
	VE.toggleCaps = function () {
		var T = capTracks(); if (!T.length) { toast("No captions yet: make them in the Captions tab on the left."); return; }
		var show = T.every(function (t) { return t.hide; }); T.forEach(function (t) { t.hide = !show; });
		VE.commit(show ? "Show captions" : "Hide captions");
		toast(show ? "Captions shown (C hides them)." : "Captions hidden (C shows them again). Hidden captions are not in the exported video.", 2600);
	};
	$("vd-cc").onclick = function () { VE.toggleCaps(); };
	VE.on("change", ccBtn); ccBtn();
	$("vd-jback").onclick = function () { VE.jump(-1); }; $("vd-jfwd").onclick = function () { VE.jump(1); };
	var hold = null;
	function stopHold() { if (hold) { clearTimeout(hold.timer); hold = null; } }
	document.querySelectorAll("[data-tp]").forEach(function (b) {
		var a = b.getAttribute("data-tp");
		if (a === "back" || a === "fwd" || a === "back1s" || a === "fwd1s") {
			var dir = a === "fwd" || a === "fwd1s" ? 1 : -1, sec = a.length > 4;
			b.addEventListener("pointerdown", function (e) {
				if (e.button > 0) return; e.preventDefault(); stopHold(); VE.stepFrame(dir, sec || e.shiftKey);
				var big = sec || e.shiftKey, h = hold = { last: performance.now() };
				(function next(delay) { h.timer = setTimeout(function () { if (hold !== h) return; if (P.seeking() && performance.now() - h.last < 400) return next(15); h.last = performance.now(); VE.stepFrame(dir, big); next(big ? 120 : 1000 / Math.min(30, VE.P.fps)); }, delay); })(380);
				try { b.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
			});
			["pointerup", "pointercancel", "lostpointercapture"].forEach(function (ev) { b.addEventListener(ev, stopHold); });
			b.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); VE.stepFrame(dir, sec || e.shiftKey); } });
			return;
		}
		if (a === "prevclip" || a === "nextclip") {   // hold to keep jumping: one jump at once, then every 0.3 s, getting faster
			var edir = a === "nextclip" ? 1 : -1;
			b.addEventListener("pointerdown", function (e) {
				if (e.button > 0) return; e.preventDefault(); stopHold(); VE.goEdit(edir);
				var h = hold = { n: 0 };
				(function next(delay) { h.timer = setTimeout(function () { if (hold !== h) return; h.n++; VE.goEdit(edir); next(Math.max(110, 300 - h.n * 20)); }, delay); })(450);
				try { b.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
			});
			["pointerup", "pointercancel", "lostpointercapture"].forEach(function (ev) { b.addEventListener(ev, stopHold); });
			b.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); VE.goEdit(edir); } });
			b.title += " Hold to keep jumping.";
			return;
		}
		b.onclick = function () { if (a === "start") { P.seek(0); VE.tl.reveal(0); } else if (a === "end") { P.seek(V.duration(VE.P)); VE.tl.reveal(VE.t); } else if (a === "prevclip") VE.goEdit(-1); else if (a === "nextclip") VE.goEdit(1); };
	});
	// the time under the preview is a box: type a time (4:23;13, 1:02:03, 263, 2m30s, +10, -5) and press Enter to go there
	var tin = $("vd-tin");
	function timeText() { if (document.activeElement !== tin) tin.value = V.tc(VE.t, VE.P.fps); tin.style.width = Math.max(7, tin.value.length + 1) + "ch"; $("vd-tdur").textContent = V.tc(V.duration(VE.P), VE.P.fps); leftText(); }
	function leftText() { var d = V.duration(VE.P), sp = P.speed || 1, el = $("vd-tleft"); if (!(d > 0) || VE.t >= d - 1e-6) { el.textContent = ""; return; } el.textContent = V.watchLeft(VE.t, d, sp) + " left" + (Math.abs(sp - 1) > 1e-9 ? " at " + V.speedLabel(sp, VE.P.fps) : ""); }
	tin.addEventListener("focus", function () { if (P.playing) P.pause(); tin.value = V.tc(VE.t, VE.P.fps); tin.select(); });
	// the first click selects the whole time (so typing replaces it); a click while it has focus places the caret as usual
	tin.addEventListener("mousedown", function (e) { if (document.activeElement !== tin) { e.preventDefault(); tin.focus(); } });
	tin.addEventListener("input", function () { tin.style.width = Math.max(7, tin.value.length + 1) + "ch"; tin.classList.toggle("is-bad", tin.value.trim() !== "" && V.parseGoto(tin.value, VE.P.fps, VE.t) == null); });
	tin.addEventListener("keydown", function (e) {
		if (e.key === "Enter") {
			e.preventDefault(); var t = V.parseGoto(tin.value, VE.P.fps, VE.t);
			if (t == null) { tin.classList.add("is-bad"); toast("Type a time like 4:23;13, 1:02:03, 263 (seconds), 2m30s, or +10 / -5 to move from here."); return; }
			var d = V.duration(VE.P); if (t > d) toast("That is after the end (" + V.tc(d, VE.P.fps) + "): went to the end.");
			tin.classList.remove("is-bad"); P.seek(Math.max(0, Math.min(t, d))); VE.tl.reveal(VE.t); tin.blur();
		} else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); tin.classList.remove("is-bad"); tin.blur(); }
		e.stopPropagation();
	});
	tin.addEventListener("blur", function () { tin.classList.remove("is-bad"); timeText(); });
	VE.on("time", timeText); VE.on("change", timeText);
	/* ---------- seek bar (Camtasia-style scrubber above the play buttons; also in Fill window / Full screen) ---------- */
	(function () {
		var bar = $("vd-seek"), fill = $("vd-seek-fill"), th = $("vd-seek-th"), tip = $("vd-seek-tip"), mk = $("vd-seek-mk"), ticks = $("vd-seek-ticks"), drag = false, wasPlay = false, tickKey = "";
		if (!bar) return;
		function dur() { return Math.max(0, V.duration(VE.P)); }
		function tAt(x) { var r = bar.getBoundingClientRect(); return Math.max(0, Math.min(1, (x - r.left) / Math.max(1, r.width))) * dur(); }
		function pct(t) { var d = dur(); return d > 0 ? Math.max(0, Math.min(100, t / d * 100)) : 0; }
		function show() {
			var p = pct(VE.t) + "%"; fill.style.width = p; th.style.left = p;
			bar.setAttribute("aria-valuemax", String(Math.round(dur() * 100) / 100)); bar.setAttribute("aria-valuenow", String(Math.round(VE.t * 100) / 100)); bar.setAttribute("aria-valuetext", V.tc(VE.t, VE.P.fps));
		}
		var prb = $("vd-seek-pr"); VE.on("range", marks);
		function marks() {
			var m = VE.P.marks || {}, pr = P.range; prb.style.display = pr ? "block" : "none"; if (pr) { prb.style.left = pct(pr.a) + "%"; prb.style.width = (pct(pr.b) - pct(pr.a)) + "%"; }
			if (m.in != null && m.out != null && m.out > m.in) { mk.style.display = "block"; mk.style.left = pct(m.in) + "%"; mk.style.width = (pct(m.out) - pct(m.in)) + "%"; } else mk.style.display = "none";
			// thin ticks at clip edges, so you can see where the cuts are
			var d = dur(), ts = {}; VE.P.clips.forEach(function (c) { var a = c.start, b = c.start + V.dur(c); if (a > 0.01 && a < d - 0.01) ts[a.toFixed(3)] = 1; if (b > 0.01 && b < d - 0.01) ts[b.toFixed(3)] = 1; });
			var keys = Object.keys(ts).slice(0, 400), key = d.toFixed(3) + "|" + keys.join(",");
			if (key !== tickKey) { tickKey = key; ticks.innerHTML = keys.map(function (k) { return '<i style="left:' + pct(+k) + '%"></i>'; }).join(""); }
		}
		function tipAt(x) { var r = bar.getBoundingClientRect(), t = tAt(x); tip.hidden = false; tip.textContent = V.tc(t, VE.P.fps); tip.style.left = Math.max(30, Math.min(r.width - 30, x - r.left)) + "px"; }
		bar.addEventListener("pointerdown", function (e) {
			if (e.button !== 0 || !dur()) return; e.preventDefault(); bar.focus({ preventScroll: true });
			drag = true; wasPlay = P.playing && !P.rev; if (P.playing) P.pause(); bar.classList.add("is-drag");
			try { bar.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
			P.seek(tAt(e.clientX)); tipAt(e.clientX);
		});
		bar.addEventListener("pointermove", function (e) { if (!dur()) return; tipAt(e.clientX); if (drag) P.seek(tAt(e.clientX)); });
		function end(e) { if (!drag) return; drag = false; bar.classList.remove("is-drag"); VE.tl.reveal(VE.t); if (wasPlay) P.play(P.rate, P.free); if (e.pointerType !== "mouse") tip.hidden = true; }
		bar.addEventListener("pointerup", end); bar.addEventListener("pointercancel", end);
		bar.addEventListener("pointerleave", function () { if (!drag) tip.hidden = true; });
		bar.addEventListener("keydown", function (e) {
			var f = 1 / VE.P.fps, st = e.shiftKey ? 1 : f, t = null;
			if (e.key === "ArrowLeft" || e.key === "ArrowDown") t = VE.t - st; else if (e.key === "ArrowRight" || e.key === "ArrowUp") t = VE.t + st;
			else if (e.key === "PageUp") t = VE.t - 10; else if (e.key === "PageDown") t = VE.t + 10; else if (e.key === "Home") t = 0; else if (e.key === "End") t = dur();
			if (t == null) return; e.preventDefault(); e.stopPropagation(); if (P.playing) P.pause(); P.seek(t); VE.tl.reveal(VE.t);
		});
		VE.on("time", show); VE.on("change", function () { show(); marks(); }); show(); marks();
	})();
	VE.on("play", function () { $("vd-play").innerHTML = '<svg class="vd-ti" viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="2.5" width="3.2" height="11" rx="0.6"/><rect x="9.3" y="2.5" width="3.2" height="11" rx="0.6"/></svg>'; $("vd-play").setAttribute("aria-label", "Pause"); });
	VE.on("pause", function () { $("vd-play").innerHTML = '<svg class="vd-ti" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11L13.5 8z"/></svg>'; $("vd-play").setAttribute("aria-label", "Play"); timeText(); });
	$("vd-fs").onclick = function () { var w = $("vd-stagewrap"); if (document.fullscreenElement) document.exitFullscreen(); else if (w.requestFullscreen) w.requestFullscreen().catch(function () { toast("Full screen is not allowed here."); }); };
	/* frame snapshots: PNG / JPEG / WebP + quality, remembered in UI.snapFmt / UI.snapQ */
	var SNAP = { png: ["image/png", "PNG", "png"], jpg: ["image/jpeg", "JPEG", "jpg"], webp: ["image/webp", "WebP", "webp"] };
	function snapFmt() { return SNAP[UI.snapFmt] ? UI.snapFmt : "png"; }
	function snapQ() { var q = +UI.snapQ; return q >= 50 && q <= 100 ? q : 90; }
	function snapShow() {
		var f = snapFmt(), n = SNAP[f][1];
		$("vd-snaplbl").textContent = f === "jpg" ? "JPG" : n; $("vd-snap").title = "Save this frame as a " + n + " picture (change the type with the arrow next to it)";
		if ($("vd-snapmi")) $("vd-snapmi").textContent = "Save this frame as " + n;
		document.querySelectorAll('input[name="vd-snapfmt"]').forEach(function (r) { r.checked = r.value === f; });
		$("vd-snapq").value = snapQ(); $("vd-snapqv").textContent = snapQ(); $("vd-snapqrow").hidden = f === "png";
		$("vd-snapnote").textContent = f === "png" ? "Every pixel kept exactly. Good for text on screen, but big." : f === "jpg" ? "Opens everywhere. 90 looks the same as PNG for video frames." : "Smaller than JPEG at the same look. Older apps may not open it.";
	}
	function snapshot() {
		var f = snapFmt(), s = SNAP[f];
		VE.snapshot(s[0], snapQ() / 100).then(function (b) {
			if (!b) throw new Error("this browser cannot make " + s[1] + " pictures");
			download(b, (VE.P.name || "frame").replace(/[\\/:*?"<>|]+/g, "-") + " " + V.tc(VE.t, VE.P.fps).replace(/[:;]/g, "-") + "." + (b.type === s[0] ? s[2] : "png"));
		}).catch(function (e) { toast("Could not save the frame: " + e.message); });
	}
	$("vd-snap").onclick = snapshot;
	(function () {
		var pop = $("vd-snappop"), dd = $("vd-snapdd");
		function close() { pop.hidden = true; dd.setAttribute("aria-expanded", "false"); }
		dd.onclick = function (e) { e.stopPropagation(); pop.hidden = !pop.hidden; dd.setAttribute("aria-expanded", String(!pop.hidden)); };
		pop.addEventListener("click", function (e) { e.stopPropagation(); });
		document.addEventListener("click", function () { if (!pop.hidden) close(); });
		pop.addEventListener("keydown", function (e) { if (e.key === "Escape") { close(); dd.focus(); e.stopPropagation(); } });
		document.querySelectorAll('input[name="vd-snapfmt"]').forEach(function (r) { r.onchange = function () { UI.snapFmt = this.value; saveUI(); snapShow(); }; });
		$("vd-snapq").oninput = function () { UI.snapQ = +this.value; $("vd-snapqv").textContent = this.value; };
		$("vd-snapq").onchange = function () { UI.snapQ = +this.value; saveUI(); };
		snapShow();
	})();

	/* ---------- fill window ---------- */
	function setWin(on) { UI.win = on; saveUI(); app.classList.toggle("vd-winmode", on); document.documentElement.classList.toggle("vd-noscroll", on); $("vd-win").setAttribute("aria-pressed", on); $("vd-win").innerHTML = on ? "&#10006; Leave window" : "&#10530; Fill window"; setTimeout(function () { P.fit(); VE.tl.render(); }, 30); }
	$("vd-win").onclick = function () { setWin(!UI.win); };
	if (UI.win) setWin(true);
	// Keys list: the top-bar button, the playback bar's button (shown in Fill window, where the top bar is hidden) or the ? key
	VE.toggleKeys = function (show) {
		var k = $("vd-keys"); if (show == null) show = k.hidden; k.hidden = !show;
		["vd-help", "vd-help2"].forEach(function (id) { var b = $(id); if (b) b.setAttribute("aria-expanded", String(show)); });
	};
	$("vd-help").onclick = function () { VE.toggleKeys(); };
	$("vd-help2").onclick = function () { VE.toggleKeys(); };
	$("vd-keysx").onclick = function () { VE.toggleKeys(false); };

	/* ---------- file menu ---------- */
	var fm = $("vd-filemenu");
	$("vd-filebtn").onclick = function (e) { e.stopPropagation(); fm.hidden = !fm.hidden; this.setAttribute("aria-expanded", !fm.hidden); };
	document.addEventListener("click", function (e) { if (!fm.hidden && !e.target.closest(".vd-menu")) { fm.hidden = true; $("vd-filebtn").setAttribute("aria-expanded", "false"); } });
	fm.addEventListener("click", function (e) {
		var b = e.target.closest("[data-act]"); if (!b) return; fm.hidden = true; var a = b.getAttribute("data-act");
		if (a === "import") $("vd-file").click(); else if (a === "title") VE.addTitle(); else if (a === "saveproj") saveProject(); else if (a === "saveprojas") saveProject(true); else if (a === "openproj") pickProject();
		else if (a === "new") { if (window.confirm("Start a new, empty project? The current one and its media are removed from this browser (save a project file first if you want it).")) guardOnly(null, "Starting a new project", function () { P.pause(); VE.clearAll().then(function () { if (mdir.h) VE.idbPut("kv", "mediadir", mdir.h).catch(function () { }); }); linkProject(null); cloudUnlink(); }); }
		else if (a === "snapshot") snapshot(); else if (a === "export") openExport(); else if (a === "narrate") openNarrate();
	});

	/* ---------- Edit menu: every common edit in one place, with the shortcut and what Undo / Redo would do ---------- */
	var em = $("vd-editmenu"), mac = /Mac|iP/.test(navigator.platform || ""), MK = mac ? "⌘" : "Ctrl+";
	function editItems() {
		var sel = VE.selected(), has = sel.length > 0, cb = (function () { try { return !!readClipAny(); } catch (e) { return false; } })(), c0 = sel[0], tr0 = c0 && V.track(VE.P, c0.track), ac = animClip(), ab = readAnim();
		var ul = VE.hist.undoLabel(), rl = VE.hist.redoLabel(), inClip = VE.P.clips.some(function (c) { return VE.t > c.start && VE.t < V.end(c); });
		return [
			["undo", "Undo" + (ul ? " " + ul.toLowerCase() : ""), MK + "Z", !VE.hist.canUndo()], ["redo", "Redo" + (rl ? " " + rl.toLowerCase() : ""), MK + (mac ? "⇧Z" : "Y"), !VE.hist.canRedo()], "-",
			["cut", ac ? "Cut the animation" : "Cut", MK + "X", !has], ["copy", ac ? "Copy the animation" : "Copy", MK + "C", !has], ["paste", ab && (!cb || (ab.at || 0) > (readClip().at || 0)) ? "Paste the animation" : "Paste at the playhead", MK + "V", !cb && !ab], ["dup", "Duplicate", MK + "D", !has], "-",
			["ancopy", "Copy all animations of the clip", "", !sel.some(function (c) { return c.anims && c.anims.length; })], ["anhead", "Paste animations at the playhead", "", !ab], ["ansame", "Paste animations at the same times", "", !ab || !has], "-",
			["del", "Delete", "Del", !has], ["ripple", "Ripple delete (close the gap)", "Shift+Del", !has], ["split", "Split at the playhead", keyOf("split"), !inClip], ["splitall", "Split all layers at the playhead", keyOf("splitAll"), !inClip], ["cutrange", "Cut out the marked part (I to O)", "", !marksOk()], "-",
			["all", "Select all", MK + "A", !VE.P.clips.length], ["track", "Select everything on " + (tr0 ? tr0.name : "this layer"), "", !tr0], ["after", "Select everything after the playhead", "", !VE.P.clips.length], ["none", "Select nothing", "Esc", !has], "-",
			["up", "Move up a layer", "Alt+↑", !has], ["down", "Move down a layer", "Alt+↓", !has], ["addlayer", "Add a layer", "", false], ["noempty", "Delete empty layers", "", !V.emptyTracks(VE.P).length], ["sep", c0 && VE.canCombine(sel.length > 1 ? sel : [c0]) ? "Combine video and sound into one clip" : "Separate video and audio", MK + "⇧A", !(c0 && (VE.canCombine(sel.length > 1 ? sel : [c0]) || (c0.type === "video" && VE.hasSound(c0))))], ["link", "Link video and sound", "", !V.linkCandidate(VE.P, sel.length > 1 ? sel : [c0])], "-",
			["narrate", "Narration (type or record)…", "N", false], ["title", "Add a title", "T", false], ["markin", "Mark in here", "I", false], ["markout", "Mark out here", "O", false], ["playonly", P.range ? "Play everything again" : "Play only a part", "Q", false], ["secadd", "Start a section here", "M", false], ["secedit", "Name or delete sections…", "", !V.sectionList(VE.P, VE.media).length], ["goto", "Go to a time…", MK + "G", false],
		];
	}
	function renderEdit() {
		em.innerHTML = editItems().map(function (q) { return q === "-" ? "<hr>" : '<button type="button" role="menuitem" data-ea="' + q[0] + '"' + (q[3] ? " disabled" : "") + ">" + esc(q[1]) + (q[2] ? " <kbd>" + esc(q[2]) + "</kbd>" : "") + "</button>"; }).join("");
	}
	$("vd-editbtn").onclick = function (e) { e.stopPropagation(); fm.hidden = true; if (em.hidden) renderEdit(); em.hidden = !em.hidden; this.setAttribute("aria-expanded", !em.hidden); var f = em.querySelector("button:not([disabled])"); if (!em.hidden && f) f.focus({ preventScroll: true }); };
	document.addEventListener("click", function (e) { if (!em.hidden && !e.target.closest(".vd-menu")) { em.hidden = true; $("vd-editbtn").setAttribute("aria-expanded", "false"); } });
	em.addEventListener("keydown", function (e) { var bs = [].slice.call(em.querySelectorAll("button:not([disabled])")), i = bs.indexOf(document.activeElement); if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); (bs[(i + (e.key === "ArrowDown" ? 1 : bs.length - 1)) % bs.length] || bs[0]).focus(); } else if (e.key === "Escape") { e.stopPropagation(); em.hidden = true; $("vd-editbtn").focus(); } });
	em.addEventListener("click", function (e) {
		var b = e.target.closest("[data-ea]"); if (!b || b.disabled) return; em.hidden = true; $("vd-editbtn").setAttribute("aria-expanded", "false");
		var a = b.getAttribute("data-ea"), sel = VE.selected(), c0 = sel[0];
		({
			undo: VE.undo, redo: VE.redo, cut: VE.cutAny, copy: VE.copyAny, paste: VE.pasteAny, dup: VE.duplicate, ancopy: VE.copyAllAnims, anhead: function () { VE.pasteAnim("head"); }, ansame: function () { VE.pasteAnim("same"); },
			del: function () { VE.del(false); }, ripple: function () { VE.del(true); }, split: VE.split, splitall: VE.splitAll, cutrange: function () { $("vd-cutrange").click(); },
			all: function () { VE.sel = VE.P.clips.map(function (c) { return c.id; }); VE.emit("select"); },
			track: function () { VE.sel = V.onTrack(VE.P, c0.track).map(function (c) { return c.id; }); VE.emit("select"); },
			after: function () { VE.sel = VE.P.clips.filter(function (c) { return V.end(c) > VE.t + 1e-6; }).map(function (c) { return c.id; }); VE.emit("select"); },
			none: function () { VE.sel = []; VE.emit("select"); },
			up: function () { VE.moveRow(-1); }, down: function () { VE.moveRow(1); }, addlayer: function () { VE.addTrack("v", c0 ? V.track(VE.P, c0.track) : null, "above"); VE.commit("Add layer"); }, noempty: VE.deleteEmptyTracks,
			link: function () { VE.linkBack(V.linkCandidate(VE.P, sel.length > 1 ? sel : [c0])); },
			sep: function () { var cs = sel.length > 1 ? sel : [c0]; if (VE.canCombine(cs)) VE.combine(cs); else VE.separate(sel); },
			narrate: function () { openNarrate(); }, title: function () { VE.addTitle(); }, markin: function () { mark("in"); }, markout: function () { mark("out"); }, playonly: function () { VE.playOnly(); }, secadd: VE.addSectionHere, secedit: VE.editSections, goto: function () { tin.focus(); },
		})[a]();
	});
	/* ---------- project file: like the Photo Editor, a project opened from or saved to a file stays linked to it, so Ctrl+S writes
	   that same file again (no new name each time). Needs the File System Access API (Chrome, Edge, Opera on a computer; Brave behind
	   brave://flags/#file-system-access-api); elsewhere every save is a download. The link survives a reload (handle in IndexedDB). */
	var proj = { h: null, name: "", lm: 0, savedRev: -1 }, FSA = !!window.showSaveFilePicker, rev = 0;
	VE.on("change", function (label) { rev++; if (label === "restore") { proj.savedRev = rev; cloudRev = rev; proj.restored = true; } projState(); if (cloud) cloud.changed(vdoc); projAuto(); renderSync(); });
	/* AutoSave to the linked project file (2026-12-15, like /excel): the AutoSave switch next to ☁ Cloud (cloud-files.js, one setting with
	   the cloud link) writes the .mesvideo 3 s after changes stop; never during a drag, a dialog or an export; a file changed somewhere
	   else is never overwritten by itself (Ctrl+S asks Keep mine / Open theirs) */
	var paT = 0;
	function projAuto(ms) {
		clearTimeout(paT);
		if (!proj.h || !cloud || !cloud.auto() || cloud.linked(vdoc) || proj.conflict || proj.needPerm) return;
		paT = setTimeout(function () {
			if (!proj.h || proj.savedRev === rev) return;
			if (cloud.busy() || exporting) { projAuto(2000); return; }
			saveProject(false, true);
		}, ms || 3000);
	}   // the autosave coming back is not a new change
	function projData() { return { format: "mes-video", v: 1, saved: new Date().toISOString(), project: VE.root, media: VE.bin.map(function (m) { return { id: m.id, name: m.name, origName: m.origName || "", size: m.size, kind: m.kind, dur: m.dur, ref: m.ref || undefined, only: !!m.only || undefined, cur: m.cur || undefined, pz: m.pz || undefined, sc: (m.scOv ? m.sc0 : m.sc) || undefined, s1: (m.scOv ? m.s10 : m.s1) || undefined }; }) }; }
	function projBlob() { return new Blob([JSON.stringify(projData(), null, 1)], { type: "application/json" }); }
	function projFileName() { return (VE.P.name || "video").replace(/[\\/:*?"<>|]+/g, "-").replace(/(\.mesvideo)+$/i, "") + ".mesvideo"; }
	function linkProject(h, lm) {
		proj.h = h || null; proj.name = h ? h.name : ""; proj.lm = lm || 0; proj.savedRev = h ? rev : -1; proj.at = h ? Date.now() : 0; proj.conflict = proj.needPerm = false;
		if (h) cloudUnlink();   // one place to save to at a time
		(h ? VE.idbPut("kv", "projfile", { h: h, lm: proj.lm }) : VE.idbDel("kv", "projfile")).catch(function () { /* the link just won't survive a reload */ });
		projState();
	}
	VE.idbGet("kv", "projfile").then(function (v) { if (v && v.h && v.h.kind === "file") { proj.h = v.h; proj.name = v.h.name; proj.lm = v.lm || 0; proj.savedRev = rev; projState(); } }).catch(function () { });
	function projState() {
		var b = fm.querySelector('[data-act="saveproj"]'), st = $("vd-projst");
		if ((proj.h || (cloud && cloud.linked(vdoc))) && $("vd-saved")) $("vd-saved").textContent = "";
		if (cloud && cloud.linked(vdoc)) { var cl = cloud.link(vdoc); if (b) b.innerHTML = "Save to " + esc(cl.name) + " (" + esc(cl.p === "file" ? "file" : (cloud.providers[cl.p] || {}).name || cl.p) + ") <kbd>Ctrl+S</kbd>"; if (st) st.hidden = true; return; }
		if (b) b.innerHTML = (proj.h ? "Save to " + esc(proj.name) : "Save project file (.mesvideo)") + " <kbd>Ctrl+S</kbd>";
		if (cloud) cloud.refresh();   // the AutoSave switch follows the linked file
		if (st) {
			var dirty = proj.h && proj.savedRev !== rev, auto = !!(cloud && cloud.auto()), H = window.MESCloud && window.MESCloud.H;
			st.hidden = !proj.h;
			st.textContent = !proj.h ? "" : proj.conflict ? "⚠ " + proj.name + " changed elsewhere: Ctrl+S" : proj.needPerm ? "⚠ Ctrl+S to allow saving to " + proj.name : dirty ? "● Unsaved · " + proj.name : "✓ Saved · " + (proj.at && H ? H.ago(proj.at) : proj.name);
			st.title = proj.h ? (dirty ? "Changes not saved to " + proj.name + " yet (" + (auto ? "AutoSave writes them in a few seconds; " : "") + "Ctrl+S saves them)" : "Saved to " + proj.name + (auto ? ". AutoSave is on: changes are written there by themselves." : ": Ctrl+S saves to it")) : "";
			st.classList.toggle("is-dirty", !!dirty || !!proj.conflict);
		}
	}
	async function permOk(h) {
		try { var o = { mode: "readwrite" }; if (await h.queryPermission(o) === "granted") return true; return await h.requestPermission(o) === "granted"; } catch (e) { return false; }
	}
	async function writeTo(h) { var w = await h.createWritable(); await w.write(projBlob()); await w.close(); var f = await h.getFile(); return f.lastModified; }
	var dlNoted = false;
	async function saveProject(asNew, quiet) {
		if (!asNew && cloud && cloud.linked(vdoc)) { cloud.save(vdoc); return true; }
		if (!FSA) {
			download(projBlob(), projFileName());
			toast(dlNoted ? "Project file downloaded." : "Project file downloaded. This browser can't write back into a file, so each save is a new download" + (navigator.brave ? " (Brave can: turn on brave://flags/#file-system-access-api)" : "") + ". It holds the edit, not the media: keep the video files.", 9000);
			dlNoted = true; proj.savedRev = rev; return true;
		}
		var h = asNew ? null : proj.h;
		if (h) {
			if (quiet) { var pm = "denied"; try { pm = await h.queryPermission({ mode: "readwrite" }); } catch (e) { /* ignore */ } if (pm !== "granted") { proj.needPerm = true; projState(); return false; } }
			else if (!(await permOk(h))) { toast("The browser did not allow writing to " + proj.name + ". Use File → Save project as… to pick a file."); return false; }
			proj.needPerm = false;
			try {
				var cur = await h.getFile();
				if (proj.lm && cur.lastModified > proj.lm + 1000) {   // changed somewhere else (another computer through OneDrive / Dropbox, another tab)
					if (quiet) { proj.conflict = true; projState(); return false; }
					var pick = await askConflict(cur); if (pick === "cancel") return false;
					if (pick === "theirs") { openProject(cur, h); return false; }
				}
				var r0 = rev, lm = await writeTo(h); proj.lm = lm; proj.savedRev = r0; proj.at = Date.now(); proj.conflict = false; VE.idbPut("kv", "projfile", { h: h, lm: lm }).catch(function () { }); projState();
				if (!quiet) toast("Saved to " + proj.name + "." + mediaWarnText()); else if (proj.savedRev !== rev) projAuto();
				return true;
			} catch (e) { if (quiet) { projState(); return false; } if (e && e.name === "NotFoundError") { toast(proj.name + " is gone (moved or deleted): choose where to save it."); return saveProject(true); } toast("Could not save: " + (e && e.message || e)); return false; }
		}
		try { h = await window.showSaveFilePicker({ suggestedName: proj.name || projFileName(), types: [{ description: "MES Video Editor project", accept: { "application/json": [".mesvideo"] } }] }); }
		catch (e) { return false; }   // cancelled
		try { var lm2 = await writeTo(h); linkProject(h, lm2); toast("Saved to " + h.name + ". From now on Ctrl+S saves to this file. It holds the edit, not the media: keep the video files" + (mdir.h ? "." + mediaWarnText() : " (Media → Link my media folder keeps track of them)."), 9000); return true; }
		catch (e) { toast("Could not save: " + (e && e.message || e)); return false; }
	}
	function askConflict(f) {
		return new Promise(function (res) {
			dialog("<h3>" + esc(proj.name) + " was changed somewhere else</h3><p class=\"vd-dtxt\">The file was saved at " + esc(new Date(f.lastModified).toLocaleString()) + ", after you last opened or saved it here (another computer through OneDrive / Dropbox, or another tab).</p>" +
				"<div class=\"vd-dlgact\"><button type=\"button\" class=\"vd-btn vd-primary\" id=\"vd-cf-mine\">Keep mine (overwrite it)</button> <button type=\"button\" class=\"vd-btn\" id=\"vd-cf-theirs\">Open theirs</button> <button type=\"button\" class=\"vd-btn\" id=\"vd-cf-no\">Cancel</button></div>");
			$("vd-cf-mine").onclick = function () { closeDialog(); res("mine"); };
			$("vd-cf-theirs").onclick = function () { closeDialog(); res("theirs"); };
			$("vd-cf-no").onclick = function () { closeDialog(); res("cancel"); };
		});
	}
	async function pickProject() {
		if (!window.showOpenFilePicker) return $("vd-projfile").click();
		var hs; try { hs = await window.showOpenFilePicker({ types: [{ description: "MES Video Editor project", accept: { "application/json": [".mesvideo"] } }] }); } catch (e) { return; }
		var f = await hs[0].getFile(); askOpenProject(f, hs[0]);
	}
	$("vd-projfile").onchange = function () { var f = this.files[0]; this.value = ""; if (f) askOpenProject(f); };
	function isProjectFile(f) { return /\.mesvideo$/i.test(f.name || ""); }
	// another project is open (clips or media in it): say so before replacing it
	// the text is read before the question: a File snapshot goes stale if the file changes meanwhile (OneDrive / Dropbox touching it),
	// and the browser then refuses to read it ("could not be read") after the person clicks Open without saving
	async function readProjectFile(f, h) {
		try { return { txt: await f.text(), f: f }; }
		catch (e) {
			var hh = h && typeof h.then === "function" ? await h.catch(function () { return null; }) : h;
			if (hh && hh.getFile) { var f2 = await hh.getFile(); return { txt: await f2.text(), f: f2 }; }
			throw e;
		}
	}
	async function askOpenProject(f0, h) {
		var rd; try { rd = await readProjectFile(f0, h); } catch (e) { toast("Could not read " + (f0.name || "the project file") + ": " + (e && e.message || e) + " Try opening it again.", 9000); return; }
		var f = rd.f, txt = rd.txt;
		function go() { return guardOnly(null, "Opening " + f.name, function () { openProjectText(txt, f.name, h, f.lastModified, false); }); }
		var n = VE.P.clips.length, nm = VE.bin.length;
		if (!n && !nm) return go();
		dialog("<h3>Open " + esc(f.name) + "?</h3><p class=\"vd-dtxt\">A project is already open: <b>" + esc(VE.P.name || "Untitled video") + "</b> (" + n + " clip" + (n === 1 ? "" : "s") + ", " + nm + " media file" + (nm === 1 ? "" : "s") + "). Opening the new one replaces it in this browser. Its media files stay in the library only if the new project uses them.</p>" +
			"<p class=\"vd-dtxt\">Save a project file of the current one first if you want to come back to it.</p>" +
			"<div class=\"vd-dlgact\"><button type=\"button\" class=\"vd-btn vd-primary\" id=\"vd-op-save\">Save current, then open</button> <button type=\"button\" class=\"vd-btn\" id=\"vd-op-go\">Open without saving</button> <button type=\"button\" class=\"vd-btn\" id=\"vd-op-no\">Cancel</button></div>");
		$("vd-op-save").onclick = async function () { closeDialog(); if (await saveProject()) go(); };
		$("vd-op-go").onclick = function () { closeDialog(); go(); };
		$("vd-op-no").onclick = closeDialog;
	}
	function openProject(f, h) { return f.text().then(function (txt) { return openProjectText(txt, f.name, h, f.lastModified, false); }); }
	// opens a project's text; h = the local file it came from (linked for Ctrl+S), cloud = it came through the ☁ Cloud button
	function openProjectText(txt, name, h, lm, cloud) {
		toast("Opening " + (name || "the project") + "…", 60000);
		return Promise.resolve().then(async function () {
			var d = JSON.parse(txt); if (!d || d.format !== "mes-video") throw new Error("This is not a MES Video Editor project file.");
			P.pause(); var p = V.normalize(d.project), keep = {};
			VE.bin.forEach(function (m) { keep[m.id] = m; });
			var bin = [];
			for (var j = 0; j < (d.media || []).length; j++) {
				var x = d.media[j]; if (keep[x.id]) { bin.push(keep[x.id]); continue; }
				var st = await VE.mediaStored(x.id, x.ref), blob = st && st.file;
				var m = Object.assign({}, x, { state: blob ? "working" : "missing", status: blob ? "Opening..." : "Missing: add " + (x.origName || x.name) + " to relink it." });
				m.ref = st && st.ref || null; if (blob) m.file = blob instanceof File ? blob : new File([blob], x.name);
				m.cur = V.cursorClean(x.cur); m.pz = V.cleanPauses(x.pz); m.sc = V.cleanSections(x.sc); m.s1 = String(x.s1 || "").slice(0, 80);
				bin.push(m);
			}
			VE.bin = bin; VE.leaveGroup(0); VE.root = p; VE.sel = []; VE.hist = new V.History(200); VE.hist.push(JSON.stringify(p));
			VE.bin.forEach(function (m) { if (m.state === "working" && m.file && !m.url) VE.prepare(m, false); });
			VE.emit("bin"); VE.commit("Open project");
			var hh = h && typeof h.then === "function" ? await h.catch(function () { return null; }) : h;   // a dropped file's handle arrives as a promise
			if (hh && hh.kind === "file") linkProject(hh, lm); else linkProject(null);
			if (!cloud) cloudUnlink();
			if (mdir.h && VE.bin.some(function (m) { return m.state === "missing"; })) toast("Project opened. Looking for its media files in " + mdir.h.name + "… (a big folder can take a while)", 120000);
			var got = await relinkFromFolder(false);
			var miss = VE.bin.filter(function (m) { return m.state === "missing"; }).length;
			toast((got ? "Found " + got + " media file" + (got > 1 ? "s" : "") + " in your media folder. " : "") + (miss ? miss + " media file" + (miss > 1 ? "s are" : " is") + " missing: " + (mdir.h ? "they are not in " + mdir.h.name + ". " : "") + "drop them in (same names) to relink" + (mdir.h ? "." : ", or link the folder they are in (Media → Link my media folder).") : "Project opened."), 9000);
			return true;
		}).catch(function (e) { toast("Could not open it: " + e.message); return false; });
	}
	/* ---------- media folder: the videos stay in a folder that OneDrive / Dropbox / Google Drive / iCloud syncs (their desktop app
	   uploads them, which is far better at multi-GB files than a web page). The editor remembers that folder (handle in IndexedDB),
	   checks which media files are in it, relinks missing ones from it by name when a project opens, and warns about media that is
	   only in this browser (with a button that copies them into the folder). Nothing is uploaded by mes.fm. */
	var mdir = { h: null, idx: null, perm: "", busy: false, err: "" }, FSD = !!window.showDirectoryPicker;
	async function scanDir(h) {
		var out = [], n = 0;
		async function walk(d, path, depth) {
			for await (var e of d.values()) {
				if (++n > 40000) return;
				if (e.kind === "file") { if (V.MEDIA_EXT.test(e.name)) { var f = await e.getFile(); out.push({ name: e.name, size: f.size, path: path + e.name, h: e }); } }
				else if (depth < 5 && !/^\.|^(node_modules|\$RECYCLE\.BIN)$/i.test(e.name)) await walk(e, path + e.name + "/", depth + 1);
			}
		}
		await walk(h, "", 0); return V.folderIndex(out);
	}
	async function folderPerm(ask, write) {
		if (!mdir.h) return false;
		var o = { mode: write ? "readwrite" : "read" };
		try { var st = await mdir.h.queryPermission(o); if (st !== "granted" && ask) st = await mdir.h.requestPermission(o); mdir.perm = st; return st === "granted"; } catch (e) { mdir.perm = "denied"; return false; }
	}
	async function rescan(ask) {
		if (!mdir.h || mdir.busy) return false;
		if (!(await folderPerm(ask))) { renderSync(); return false; }
		mdir.busy = true; mdir.err = ""; renderSync();
		try { mdir.idx = await scanDir(mdir.h); } catch (e) { mdir.err = e && e.name === "NotFoundError" ? mdir.h.name + " is gone (moved or deleted)." : String(e && e.message || e); mdir.idx = null; }
		mdir.busy = false; renderSync(); renderBin(); return !!mdir.idx;
	}
	// missing media that is in the folder: open it from there
	async function relinkFromFolder(ask) {
		if (!mdir.h) return 0;
		if (!mdir.idx && !(await rescan(ask))) return 0;
		var n = 0;
		for (var i = 0; i < VE.bin.length; i++) {
			var m = VE.bin[i], pl = V.mediaPlace(m, mdir.idx); if (pl.s !== "found") continue;
			try { var f = await pl.e.h.getFile(); if (VE.relink(f)) n++; } catch (e) { /* skip */ }
		}
		if (n) renderBin();
		return n;
	}
	async function linkFolder() {
		if (!FSD) return toast("This browser can't link a folder" + (navigator.brave ? " (Brave can: turn on brave://flags/#file-system-access-api)" : ": use Chrome, Edge or Opera on a computer") + ". You can still drop the files in to relink them.", 9000);
		var h; try { h = await window.showDirectoryPicker({ id: "mes-video-media", mode: "read" }); } catch (e) { return; }
		mdir.h = h; mdir.idx = null; mdir.perm = "granted"; if (pastePref() === "browser") setPastePref("");
		VE.idbPut("kv", "mediadir", h).catch(function () { });
		await rescan(false);
		var got = await relinkFromFolder(false);
		var sm = V.mediaSyncSummary(VE.bin, mdir.idx);
		toast("Linked " + h.name + (mdir.idx ? " (" + mdir.idx.n + " media files)" : "") + "." + (got ? " Relinked " + got + " missing file" + (got > 1 ? "s" : "") + "." : "") + (sm.out.length ? " " + sm.out.length + " of your media file" + (sm.out.length > 1 ? "s are" : " is") + " not in it yet." : ""), 8000);
	}
	function unlinkFolder() { mdir.h = null; mdir.idx = null; mdir.perm = ""; VE.idbDel("kv", "mediadir").catch(function () { }); renderSync(); renderBin(); }
	// copy media that is only in this browser into the folder, so the other computer gets it through the sync app
	async function copyIntoFolder() {
		var sm = V.mediaSyncSummary(VE.bin, mdir.idx), list = sm.out.filter(function (m) { return m.file && m.state !== "missing"; });
		if (!list.length) return toast("Nothing to copy: every media file here is in the folder (or missing).");
		if (!(await folderPerm(true, true))) return toast("The browser did not allow writing into " + mdir.h.name + ".");
		mdir.busy = true; renderSync(); var done = 0;
		for (var i = 0; i < list.length; i++) {
			var m = list[i]; $("vd-sync-st") && ($("vd-sync-st").textContent = "Copying " + m.name + " (" + (i + 1) + " of " + list.length + ")…");
			try {
				var nm = m.name; try { await mdir.h.getFileHandle(nm); nm = nm.replace(/(\.[^.]+)?$/, " (from MES)$1"); } catch (e) { /* free name */ }
				var fh = await mdir.h.getFileHandle(nm, { create: true }), w = await fh.createWritable(); await w.write(m.file); await w.close();
				if (nm !== m.name) m.name = nm; m.only = false; VE.save();
				done++;
			} catch (e) { toast("Could not copy " + m.name + ": " + (e && e.message || e)); break; }
		}
		mdir.busy = false; await rescan(false);
		toast("Copied " + done + " file" + (done === 1 ? "" : "s") + " into " + mdir.h.name + ". Your sync app uploads " + (done === 1 ? "it" : "them") + " from there.", 8000);
	}
	function mediaWarnText() {
		if (!mdir.h || !mdir.idx) return "";
		var sm = V.mediaSyncSummary(VE.bin, mdir.idx), k = sm.out.length + sm.differs.length;
		return k ? " ⚠ " + k + " media file" + (k > 1 ? "s are" : " is") + " not in " + mdir.h.name + ", so another computer won't find " + (k > 1 ? "them" : "it") + " (Media panel: Copy into the folder)." : "";
	}
	function syncBadge(m) {
		if (!mdir.idx) return "";
		var pl = V.mediaPlace(m, mdir.idx);
		if (pl.s === "in") return '<span class="vd-msync is-in" title="In your media folder: ' + esc(pl.e.path) + '">✓ in folder</span>';
		if (pl.s === "differs") return '<span class="vd-msync is-warn" title="The folder has a file called ' + esc(pl.e.path) + ' but of another size: not the same file">⚠ different file in folder</span>';
		if (pl.s === "out") return '<span class="vd-msync is-warn" title="Only in this browser: another computer can\'t find it. Use Copy into the folder.">⚠ not in folder</span>';
		return "";
	}
	function renderSync() {
		var el = $("vd-sync"); if (!el || !mdir) return;
		var h;
		if (!mdir.h) {
			var k = VE.bin.filter(function (m) { return m.kind !== "text"; }).length;
			h = '<button type="button" class="vd-btn vd-sm" data-sy="link" title="Choose the folder your videos are in, ideally inside OneDrive / Dropbox / Google Drive / iCloud">&#128193; Link my media folder</button>' + (k ? '<span class="vd-sync-t">Keep your videos in a synced folder so the project opens on any computer.</span>' : "");
		} else {
			var sm = mdir.idx ? V.mediaSyncSummary(VE.bin, mdir.idx) : null, warn = sm ? sm.out.length + sm.differs.length : 0;
			h = '<span class="vd-sync-f" title="Your media folder">&#128193; ' + esc(mdir.h.name) + "</span>";
			if (mdir.busy) h += '<span class="vd-sync-t" id="vd-sync-st">Looking through the folder…</span>';
			else if (mdir.err) h += '<span class="vd-sync-t vd-bad">' + esc(mdir.err) + "</span>";
			else if (!mdir.idx) h += '<button type="button" class="vd-btn vd-sm" data-sy="allow">Allow access</button><span class="vd-sync-t">The browser asks again after a restart.</span>';
			else {
				h += '<span class="vd-sync-t' + (warn ? " is-warn" : "") + '">' + (sm.total ? sm.in + " of " + sm.total + " media files in the folder" : mdir.idx.n + " media files in the folder") + (warn ? " · ⚠ " + warn + " only in this browser" : sm.total ? " ✓" : "") + (sm.found.length ? " · " + sm.found.length + " can be relinked" : "") + "</span>";
				if (sm.out.length) h += '<button type="button" class="vd-btn vd-sm vd-primary" data-sy="copy" title="Copy the media files that are only in this browser into the folder">Copy into the folder</button>';
				if (sm.found.length) h += '<button type="button" class="vd-btn vd-sm" data-sy="relink">Relink from the folder</button>';
			}
			h += '<span class="vd-sp"></span><button type="button" class="vd-btn vd-sm vd-ico" data-sy="rescan" title="Look through the folder again" aria-label="Look through the folder again">&#8635;</button><button type="button" class="vd-btn vd-sm vd-ico" data-sy="unlink" title="Stop using this folder" aria-label="Stop using this folder">&times;</button>';
		}
		el.innerHTML = h; if (cloud && !document.getElementById("mcl-dlg").hidden) cloud.refresh();
	}
	$("vd-sync").addEventListener("click", function (e) {
		var b = e.target.closest("[data-sy]"); if (!b) return; var a = b.getAttribute("data-sy");
		if (a === "link") linkFolder(); else if (a === "unlink") unlinkFolder(); else if (a === "copy") copyIntoFolder();
		else if (a === "rescan" || a === "allow") rescan(true).then(function (ok) { if (ok) relinkFromFolder(false); });
		else if (a === "relink") relinkFromFolder(true).then(function (n) { toast(n ? "Relinked " + n + " file" + (n > 1 ? "s" : "") + "." : "Nothing to relink."); });
	});
	VE.on("bin", renderSync);
	VE.idbGet("kv", "mediadir").then(function (h) { if (h && h.kind === "directory") { mdir.h = h; renderSync(); rescan(false).then(function (ok) { if (ok) relinkFromFolder(false); }); } }).catch(function () { });
	renderSync();

	/* ---------- ☁ Cloud: the project file in the person's own OneDrive / Dropbox / Google Drive (or a synced folder), the same
	   MESCloud button and sign-in as /excel, /docx, /pdf and Copy Text. Saves 3 s after changes, notices a newer version saved on
	   another computer. Only the small project file goes this way; the videos sync through the media folder above. */
	var vdoc = { name: "" }, cloudRev = -1, CKEY = "mes-video-editor:cloud";
	function cloudKeep() {
		var l = cloud && cloud.link(vdoc);
		try { if (!l) localStorage.removeItem(CKEY); else localStorage.setItem(CKEY, JSON.stringify({ p: l.p, ref: l.p === "file" ? null : l.ref, hid: l.hid || null, name: l.name, ver: l.ver, dir: l.dir })); } catch (e) { /* ignore */ }
	}
	function cloudUnlink() { if (vdoc.__mcl) { vdoc = { name: "" }; cloudRev = -1; cloudKeep(); if (cloud) cloud.refresh(); } }
	var cloud = window.MESCloud ? window.MESCloud.attach({
		app: "video", folder: "MES Apps/Video", what: "video project", defExt: "mesvideo", btnClass: "vd-btn", before: $("vd-projst"), replaces: true, toast: toast,
		exts: [".mesvideo"], accept: [{ description: "MES Video Editor project", accept: { "application/json": [".mesvideo"] } }],
		doc: function () { return vdoc; },
		name: function (d) { return d.name || projFileName(); },
		bytes: function () { return projBlob().arrayBuffer().then(function (b) { return new Uint8Array(b); }); },
		open: function (u8, name) {
			return openProjectText(new TextDecoder().decode(u8), name, null, 0, true).then(function (ok) { if (!ok) return null; vdoc = { name: name }; cloudRev = rev; setTimeout(function () { cloudKeep(); projState(); }, 0); return vdoc; });
		},
		dirty: function () { return cloudRev !== rev; },
		// the AutoSave switch also covers the project's own linked .mesvideo file (Save project), see projAuto()
		otherLink: function () { return proj.h ? { name: proj.name, state: proj.conflict ? "changed elsewhere" : proj.needPerm ? "Ctrl+S to allow saving" : proj.savedRev !== rev ? "not saved yet" : "saved" } : null; },
		keep: function () { saveProject(true); },
		autoChanged: function (on) { projState(); if (on) projAuto(800); },
		busy: function () { return !!exporting || !$("vd-modal").hidden; },
		saved: function (d, name) { d.name = name; cloudRev = rev; if (proj.h) linkProject(null); cloudKeep(); projState(); var w = mediaWarnText(); if (w) toast("Saved." + w, 9000); },
		// under the tabs: where the videos themselves are (they never go into the project file)
		extra: function () {
			var k = VE.bin.filter(function (m) { return m.kind !== "text"; }).length; if (!k) return "";
			if (!mdir.h) return '<p><b>Your videos</b> stay in their own files and are never uploaded; what you save here is the project (your edits). <button type="button" class="mcl-b" data-a="x" data-x="link">&#128193; Link the folder they are in</button></p><p class="mcl-note">Use a folder OneDrive syncs: on another computer, link the same folder and everything is found.</p>';
			var sm = mdir.idx ? V.mediaSyncSummary(VE.bin, mdir.idx) : null, miss = sm ? sm.out.length + sm.differs.length : 0;
			return '<p class="mcl-note">Above: the project file (your edits). The videos stay in their own files and are never uploaded.</p><p><b>Videos:</b> &#128193; ' + esc(mdir.h.name) + " · " + (!sm ? '<button type="button" class="mcl-b" data-a="x" data-x="allow">Allow access</button>' : miss ? "⚠ " + miss + " not in this folder " + '<button type="button" class="mcl-b mcl-b--p" data-a="x" data-x="copy">Copy them in</button>' : "✓ all " + sm.total + " found") + ' <button type="button" class="mcl-b mcl-b--g" data-a="x" data-x="link">Change</button></p>';
		},
		onExtra: function (a) {
			var done = function () { if (cloud) cloud.refresh(); };
			if (a === "link") linkFolder().then(done); else if (a === "copy") copyIntoFolder().then(done); else if (a === "allow") rescan(true).then(function (ok) { if (ok) return relinkFromFolder(false); }).then(done);
		}
	}) : null;
	// a cloud link survives a reload (the autosaved project here is the same one)
	(function () {
		var k = null; try { k = JSON.parse(localStorage.getItem(CKEY) || "null"); } catch (e) { /* ignore */ }
		if (!k || !cloud) return;
		function put(ref) { vdoc = { name: k.name, __mcl: { p: k.p, ref: ref, name: k.name, ver: k.ver, at: Date.now(), hid: k.hid || undefined, dir: k.dir } }; cloudRev = rev; cloud.refresh(); projState(); }
		if (k.p !== "file") return put(k.ref);
		if (!k.hid || !window.indexedDB) return;
		var q = indexedDB.open("mes-cloud", 1);
		q.onupgradeneeded = function () { q.result.createObjectStore("h"); };
		q.onsuccess = function () { try { var r = q.result.transaction("h").objectStore("h").get(k.hid); r.onsuccess = function () { if (r.result) { r.result.__mclId = k.hid; put(r.result); } }; } catch (e) { /* ignore */ } };
	})();

	/* ---------- inspector ---------- */
	var insp = $("vd-insp");
	// searchable font list, each name drawn in its own font (Google ones load when the list opens)
	function fontPicker(btn, cur, onPick) {
		var old = document.querySelector(".vd-fontpop"); if (old) { old.remove(); if (old.__btn === btn) { btn.setAttribute("aria-expanded", "false"); return; } }
		var pop = document.createElement("div"); pop.className = "vd-fontpop"; pop.__btn = btn;
		pop.innerHTML = '<input type="search" placeholder="Search fonts" aria-label="Search fonts" spellcheck="false" autocomplete="off"><div class="vd-fontlist" role="listbox" aria-label="Fonts"></div>';
		btn.parentNode.appendChild(pop); btn.setAttribute("aria-expanded", "true");
		VE.FONTS.forEach(function (f) { if (f[2]) VE.linkFont(f[1]); });
		var q = pop.querySelector("input"), list = pop.querySelector(".vd-fontlist"), act = -1;
		function items() { return Array.prototype.slice.call(list.querySelectorAll("button")); }
		function render() {
			var t = q.value.trim().toLowerCase(), h = "", grp = "";
			VE.FONTS.forEach(function (f, i) {
				if (t && (f[0] + " " + f[3]).toLowerCase().indexOf(t) < 0) return;
				if (f[3] !== grp) { grp = f[3]; h += "<h5>" + esc(grp) + "</h5>"; }
				h += '<button type="button" role="option" data-i="' + i + '" aria-selected="' + (f[1] === cur) + '" style="font-family:' + esc(f[1]) + '">' + esc(f[0]) + (f[2] ? '<span class="vd-fg">Google</span>' : "") + "</button>";
			});
			list.innerHTML = h || '<p class="vd-sub">No font matches.</p>'; act = -1;
		}
		function close() { pop.remove(); btn.setAttribute("aria-expanded", "false"); document.removeEventListener("pointerdown", outside, true); }
		function outside(e) { if (!pop.contains(e.target) && e.target !== btn && !btn.contains(e.target)) close(); }
		function pick(i) { var f = VE.FONTS[i]; close(); if (f) onPick(f[1]); }
		list.addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) pick(+b.getAttribute("data-i")); });
		q.addEventListener("input", render);
		pop.addEventListener("keydown", function (e) {
			e.stopPropagation(); var L = items();
			if (e.key === "Escape") { e.preventDefault(); close(); btn.focus(); }
			else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!L.length) return; act = (act + (e.key === "ArrowDown" ? 1 : -1) + L.length) % L.length; L.forEach(function (b, k) { b.classList.toggle("is-act", k === act); }); L[act].scrollIntoView({ block: "nearest" }); }
			else if (e.key === "Enter") { e.preventDefault(); var b = L[act >= 0 ? act : 0]; if (b) pick(+b.getAttribute("data-i")); }
		});
		document.addEventListener("pointerdown", outside, true);
		render(); q.focus();
		var sel = list.querySelector('[aria-selected="true"]'); if (sel) sel.scrollIntoView({ block: "center" });
	}
	function num(id, label, val, step, min, max, unit, title) { return '<label class="vd-f" title="' + esc(title || "") + '"><span>' + label + '</span><input type="number" id="' + id + '" value="' + val + '" step="' + step + '"' + (min != null ? ' min="' + min + '"' : "") + (max != null ? ' max="' + max + '"' : "") + ">" + (unit ? "<em>" + unit + "</em>" : "") + "</label>"; }
	function r1(x) { return Math.round(x * 100) / 100; }
	// slider + number box together: drag for a quick change, type for an exact one (the number box keeps the id, so setNum() works the same)
	function sld(id, label, val, step, min, max, unit, title, rmin, rmax) {
		rmin = rmin == null ? min : rmin; rmax = rmax == null ? max : rmax; var v = val === "" ? rmin : Math.min(rmax, Math.max(rmin, +val || 0));
		return '<div class="vd-f vd-sl" title="' + esc(title || "") + '"><span>' + label + '</span><div class="vd-slrow"><input type="range" class="vd-rng" data-for="' + id + '" aria-label="' + esc(label) + '" min="' + rmin + '" max="' + rmax + '" step="' + step + '" value="' + v + '"><span class="vd-slnum"><input type="number" id="' + id + '" value="' + val + '" step="' + step + '"' + (min != null ? ' min="' + min + '"' : "") + (max != null ? ' max="' + max + '"' : "") + ' aria-label="' + esc(label) + '">' + (unit ? "<em>" + unit + "</em>" : "") + "</span></div></div>";
	}
	// an effect clip's settings (lightning, rain, snow ...: MESVfx.PARAMS); the dots of the bolt / light as % sliders
	function vfxSection(c) {
		var X = window.MESVfx, S = c.shape, K = X && X.kind(S.fx); if (!K) return "";
		var p = X.norm(S.fx, S.p), h = '<div class="vd-sec"><b>Effect: ' + esc(K.name) + '</b><p class="vd-sub">Drawn fresh for every frame (nothing to download). Drag its box in the preview to move or size it: the box is the area it covers.</p><div class="vd-grid">';
		(X.PARAMS[S.fx] || []).forEach(function (q) {
			var id = "vd-fx-" + q[0], lab = q[1].replace(" (video)", "");
			if (q[2] === "color") h += '<label class="vd-f"><span>' + esc(lab) + '</span><input type="color" id="' + id + '" value="' + esc(p[q[0]]) + '"></label>';
			else if (q[2] === "check") h += '<label class="vd-chk"><input type="checkbox" id="' + id + '"' + (p[q[0]] ? " checked" : "") + "> " + esc(lab) + "</label>";
			else h += sld(id, esc(lab), p[q[0]], q[5], q[3], q[4], "", "", q[3], q[4]);
		});
		(K.pts || []).forEach(function (q) { h += sld("vd-fx-" + q[0], esc(q[2]) + ": left / right", Math.round(p[q[0]] * 100), 1, -50, 150, "%", "", 0, 100) + sld("vd-fx-" + q[1], esc(q[2]) + ": up / down", Math.round(p[q[1]] * 100), 1, -50, 150, "%", "", 0, 100); });
		h += '</div><div class="vd-row"><button type="button" class="vd-btn vd-sm" id="vd-fx-seed" title="Another random bolt / pattern with the same settings">&#127922; New shape</button>' + (K.snd ? '<button type="button" class="vd-btn vd-sm" id="vd-fx-snd" title="Makes the sound (' + esc(K.snd) + ') as a sound clip under this effect, as long as it">&#128266; Add the matching sound</button>' : "") + "</div></div>";
		return h;
	}
	function bindVfx(c, setNum, on) {
		var X = window.MESVfx, S = c.shape; if (!X || !X.kind(S.fx)) return;
		S.p = X.norm(S.fx, S.p); var K = X.kind(S.fx);
		(X.PARAMS[S.fx] || []).forEach(function (q) {
			var id = "vd-fx-" + q[0];
			if (q[2] === "color") { on(id, "input", function () { S.p[q[0]] = this.value; VE.preview.draw(); }); on(id, "change", function () { VE.commit("Effect colour"); }); }
			else if (q[2] === "check") on(id, "change", function () { S.p[q[0]] = this.checked; VE.commit("Effect"); });
			else setNum(id, function (v) { S.p[q[0]] = V.clamp(v, q[3], q[4]); }, K.name);
		});
		(K.pts || []).forEach(function (q) { [q[0], q[1]].forEach(function (k) { setNum("vd-fx-" + k, function (v) { S.p[k] = V.clamp(v / 100, -0.5, 1.5); }, K.name); }); });
		on("vd-fx-seed", "click", function () { S.seed = 1 + Math.floor(Math.random() * 1e6); VE.commit("New effect shape"); });
		on("vd-fx-snd", "click", function () { VE.addFxSound(c); });
	}
	// an animated background's settings: the same pictures, colours and sliders as mes.fm/shaders
	function bgSection(c) {
		var A = window.MESShaders, L = c.shape.look, s = A && L && A.get(L.id); if (!s) return '<div class="vd-sec"><p class="vd-sub">The animated backgrounds could not load: reload the page.</p></div>';
		var h = '<div class="vd-sec"><b>Animated background</b><label class="vd-f"><span>Picture</span><select id="vd-bg-id">' + A.CATS.slice(1).map(function (k) { return '<optgroup label="' + esc(k) + '">' + A.LIST.filter(function (q) { return q.cat === k; }).map(function (q) { return '<option value="' + q.id + '"' + (q.id === L.id ? " selected" : "") + ">" + esc(q.name) + "</option>"; }).join("") + "</optgroup>"; }).join("") + "</select></label>";
		h += '<div class="vd-bgcols">' + s.c.map(function (q, i) { return '<label><input type="color" id="vd-bg-c' + i + '" value="' + L.c[i] + '"> <span>' + esc(q.name) + "</span></label>"; }).join("") + "</div>";
		h += '<div class="vd-bgpals" role="group" aria-label="Ready colour sets">' + A.PALETTES.map(function (p, i) { return '<button type="button" data-bgpal="' + i + '" title="' + esc(p[0]) + '" aria-label="Colours: ' + esc(p[0]) + '">' + p.slice(1).map(function (q) { return '<i style="background:' + q + '"></i>'; }).join("") + "</button>"; }).join("") + "</div>";
		h += '<div class="vd-grid">'; s.p.forEach(function (q) { h += sld("vd-bg-" + q.k, esc(q.name), L.p[q.k], q.step, q.min, q.max, "", "", q.min, q.max); });
		A.COMMON.forEach(function (q) { h += sld("vd-bg-" + q.k, esc(q.name), L[q.k], q.step, q.min, q.max, q.k === "sp" ? "×" : q.k === "hue" ? "°" : "", "", q.min, q.max); });
		h += '</div><p class="vd-sub">One loop takes ' + Math.round(A.loopLen(L) * 10) / 10 + ' s. It repeats without a jump.' + (s.by ? ' Picture by ' + esc(s.by) + ', <a href="' + esc(s.src) + '" target="_blank" rel="noopener">GLSL Studies</a> (MIT).' : "") + "</p>";
		h += '<div class="vd-row"><button type="button" class="vd-btn vd-sm" id="vd-bg-loop" title="Sets the speed so that a whole number of loops fits this clip: the end meets the start">&#128257; Loop with the clip</button><button type="button" class="vd-btn vd-sm" id="vd-bg-full" title="Cover the whole frame again">Fill the frame</button><button type="button" class="vd-btn vd-sm" id="vd-bg-reset" title="Back to this picture\'s own colours and sliders">&#8634; Reset</button></div></div>';
		return h;
	}
	function bindBg(c, setNum, on) {
		var A = window.MESShaders, S = c.shape; if (!A || !S.look) return;
		var L = S.look, s = A.get(L.id), sel = $("vd-bg-id");
		if (sel && window.MESSelect) MESSelect.enhance(sel, { placeholder: "Search pictures…", noun: "pictures" });
		on("vd-bg-id", "change", function () { var n = A.fromId(this.value); ["sp", "zoom", "br", "dim"].forEach(function (k) { n[k] = L[k]; }); S.look = A.clean(n); VE.commit("Change background"); });
		s.c.forEach(function (q, i) { on("vd-bg-c" + i, "input", function () { L.c[i] = this.value; VE.preview.draw(); }); on("vd-bg-c" + i, "change", function () { VE.commit("Background colour"); }); });
		s.p.forEach(function (q) { setNum("vd-bg-" + q.k, function (v) { L.p[q.k] = V.clamp(v, q.min, q.max); }, q.name); });
		A.COMMON.forEach(function (q) { setNum("vd-bg-" + q.k, function (v) { L[q.k] = V.clamp(v, q.min, q.max); }, q.name); });
		insp.querySelectorAll("[data-bgpal]").forEach(function (b) { b.onclick = function () { S.look = A.applyPalette(L, A.PALETTES[+b.getAttribute("data-bgpal")]); VE.commit("Background colours"); }; });
		on("vd-bg-loop", "click", function () { var r = A.loopSpeed(L, V.dur(c)); if (!r.ok) { toast("This clip is too short for a whole loop of this picture. Make it at least " + Math.ceil(s.loop / 3 * 10) / 10 + " s long."); return; } L.sp = r.speed; VE.commit("Loop with the clip"); toast(r.loops + (r.loops === 1 ? " loop fits" : " loops fit") + " this clip exactly now."); });
		on("vd-bg-full", "click", function () { S.w = 1; S.h = 1; c.x = 0.5; c.y = 0.5; c.scale = 1; c.rot = 0; c.anims = null; VE.commit("Fill the frame"); });
		on("vd-bg-reset", "click", function () { S.look = A.fromId(L.id); VE.commit("Reset background"); });
	}
	// 3D parallax look of a picture clip (fake 3D: AI depth cards + a camera move over the clip, drawn by MESParallax in the compositor)
	function isPic(c) { var m = c && c.media && VE.media(c.media); return !!(m && m.kind === "image" && !V.isGroup(c)); }
	function pxSection(c) {
		var a = V.pxOf(c) || Object.assign({ on: false, preset: "push", amt: 1, mode: "split", n: 4, ratio: 5 }, c.px || {}, { on: false });
		var h = '<div class="vd-sec"><b>3D parallax look</b><label class="vd-chk"><input type="checkbox" id="vd-x-on"' + (a.on ? " checked" : "") + '> Fake 3D: the camera moves past the picture</label>';
		if (!a.on) return h + '<p class="vd-sub">AI cuts the picture into layers by depth; near ones slide past far ones while the camera moves over the clip\'s length. It shows in the preview and the exported video.</p></div>';
		h += '<label class="vd-f"><span>Camera move</span><select id="vd-x-pre">' + V.PX_PRESETS.map(function (q) { return '<option value="' + q[0] + '"' + (q[0] === a.preset ? " selected" : "") + ">" + esc(q[1]) + "</option>"; }).join("") + "</select></label>";
		h += sld("vd-x-amt", "Strength", Math.round(a.amt * 100), 5, 10, 300, "%", "How far the camera moves", 10, 300);
		h += '<div class="vd-row">' + tog("vd-x-loop", "Go and come back", a.loop, "The camera returns to the start by the end of the clip") + tog("vd-x-dir", "Other direction", a.dir < 0, "Move the other way") + "</div>";
		h += '<div class="vd-f"><span>3D from</span>' + seg("vd-x-mode", [["split", "Cards", "Cut into flat layers by depth"], ["bend", "Bent", "One surface shaped by the depth"]], a.mode, "How the 3D is made") + "</div>";
		if (a.mode === "split") h += sld("vd-x-n", "Cards", a.n, 1, 2, 6, "", "How many layers", 2, 6);
		h += sld("vd-x-ratio", "Depth", a.ratio, 0.5, 1.5, 20, "x", "How much farther the back is than the front: more = stronger 3D", 1.5, 20);
		var raw = c.px || {}, own = !!(raw.own && V.pxKeys(raw.keys));
		h += '<label class="vd-chk" title="Your own camera path instead of the camera move above"><input type="checkbox" id="vd-x-own"' + (own ? " checked" : "") + "> Use my own camera keyframes</label>";
		if (own) {
			var len = Math.max(1e-3, V.end(c) - c.start), ks = V.pxKeys(raw.keys), at = VE.t - c.start;
			h += '<div class="vd-pxkw"><table class="vd-pxk"><thead><tr><th title="Time from the start of the clip">Time</th><th title="Left / right">↔</th><th title="Up / down">↕</th><th title="Forward (into the picture)">Fwd</th><th title="Turn left / right (degrees)">Turn</th><th title="Tilt up / down (degrees)">Tilt</th><th title="Lens: field of view (degrees)">Lens</th><th></th></tr></thead><tbody>';
			ks.forEach(function (k, i) {
				var cur = Math.abs(k.u * len - at) < 0.02;
				var cell = function (f, v, st) { return '<td><input type="number" data-k="' + i + '" data-f="' + f + '" value="' + v + '" step="' + st + '" aria-label="' + f + '"></td>'; };
				h += '<tr' + (cur ? ' class="is-cur"' : "") + '><td><button type="button" class="vd-pxkt" data-go="' + i + '" title="Move the playhead here">' + (k.u * len).toFixed(2) + ' s</button></td>' + cell("x", +k.x.toFixed(2), 0.1) + cell("y", +k.y.toFixed(2), 0.1) + cell("fwd", +(-k.z).toFixed(2), 0.1) + cell("yaw", +k.yaw.toFixed(1), 1) + cell("pitch", +k.pitch.toFixed(1), 1) + cell("fov", Math.round(k.fov), 1) + '<td><button type="button" class="vd-pxkd" data-del="' + i + '" title="Delete this keyframe"' + (ks.length <= 2 ? " disabled" : "") + ">✕</button></td></tr>";
			});
			h += '</tbody></table></div><div class="vd-row"><button type="button" class="vd-btn" id="vd-x-kadd" title="A new keyframe where the playhead is, from the camera there">＋ Keyframe at the playhead</button><button type="button" class="vd-btn" id="vd-x-kreset" title="Start again from the camera move above">↺ From the move above</button></div>';
			h += '<p class="vd-sub">The farthest card is 20 away. Fwd = towards the picture, Turn / Tilt in degrees, Lens = field of view. Change a number and the preview follows.</p>';
		}
		var E = window.MESParallax, m = VE.media(c.media), key = m ? V.pxKey(m.id, a) : "", st = E && key ? E.status(key) : "";
		h += '<p class="vd-sub" id="vd-x-st">' + (!E ? "Loading the 3D engine…" : st === "ready" ? "Ready. Play to see it." : st === "error" ? "Could not make it: " + esc(E.error(key)) : "Preparing (the first time downloads a small AI model, about 27-50 MB)…") + "</p>";
		h += '<div class="vd-row"><button type="button" class="vd-btn" id="vd-x-open" title="More control: your own cut-outs, keyframes, card distances">Open in 3D Photo &amp; Parallax…</button></div>';
		return h + "</div>";
	}
	function bindPx(c) {
		var A = function () { c.px = Object.assign({ on: true, preset: "push", amt: 1, mode: "split", n: 4, ratio: 5 }, c.px || {}); return c.px; };
		var ck = insp.querySelector("#vd-x-on"); if (!ck) return;
		ck.onchange = function () { A().on = ck.checked; if (ck.checked) loadPx(); VE.commit(ck.checked ? "3D parallax look" : "No 3D parallax"); renderInsp(); };
		var pre = insp.querySelector("#vd-x-pre"); if (pre) pre.onchange = function () { A().preset = pre.value; VE.commit("3D parallax move"); };
		[["vd-x-amt", "amt", 0.01, 0.1, 3, "3D parallax strength"], ["vd-x-n", "n", 1, 2, 6, "3D parallax cards"], ["vd-x-ratio", "ratio", 1, 1.5, 20, "3D parallax depth"]].forEach(function (q) {
			var el = insp.querySelector("#" + q[0]); if (!el) return;
			var set = function (v) { A()[q[1]] = V.clamp(v * q[2], q[3], q[4]); };
			if (q[1] === "amt") INSP_LIVE[q[0]] = [set, q[5]];
			el.onchange = function () { var v = parseFloat(el.value); if (!isFinite(v)) return renderInsp(); set(v); VE.commit(q[5]); renderInsp(); };
		});
		[["vd-x-loop", "loop"]].forEach(function (q) { var b = insp.querySelector("#" + q[0]); if (b) b.onclick = function () { A()[q[1]] = !A()[q[1]]; VE.commit("3D parallax"); renderInsp(); }; });
		var dr = insp.querySelector("#vd-x-dir"); if (dr) dr.onclick = function () { A().dir = A().dir < 0 ? 1 : -1; VE.commit("3D parallax direction"); renderInsp(); };
		insp.querySelectorAll("#vd-x-mode [data-v]").forEach(function (b) { b.onclick = function () { A().mode = b.getAttribute("data-v"); VE.commit("3D parallax mode"); renderInsp(); }; });
		var op = insp.querySelector("#vd-x-open"); if (op) op.onclick = function () { var m = VE.media(c.media); if (m) sendToParallax(m); };
		// own camera keyframes: u 0..1 through the clip, seeded from the preset move (MESPar.lookKeys, loaded with the engine)
		var seed = function () { var a = V.pxOf(c) || A(); return window.MESPar ? MESPar.lookKeys({ preset: a.preset, amt: a.amt, dir: a.dir, loop: a.loop }, a.ratio).map(function (k) { return { u: k.t, x: k.x, y: k.y, z: k.z, yaw: k.yaw, pitch: k.pitch, fov: k.fov, ease: k.ease }; }) : null; };
		var own = insp.querySelector("#vd-x-own");
		if (own) own.onchange = function () {
			if (!own.checked) { A().own = false; VE.commit("3D parallax: preset move"); renderInsp(); return; }
			loadPx().then(function () {
				var a = A(); if (!V.pxKeys(a.keys)) { var k = seed(); if (!k) { VE.emit("notice", "The 3D engine did not load. Try again."); renderInsp(); return; } a.keys = k; }
				a.own = true; VE.commit("3D parallax: my own keyframes"); renderInsp();
			});
		};
		var setKeys = function (k, label) { A().keys = k; VE.commit(label); renderInsp(); };
		insp.querySelectorAll(".vd-pxk input[data-k]").forEach(function (el) {
			el.onchange = function () {
				var k = V.pxKeys(A().keys), i = +el.getAttribute("data-k"), f = el.getAttribute("data-f"), v = parseFloat(el.value); if (!k || !k[i] || !isFinite(v)) return renderInsp();
				if (f === "fwd") k[i].z = -v; else k[i][f] = v;
				setKeys(k, "3D parallax keyframe");
			};
		});
		insp.querySelectorAll(".vd-pxk [data-go]").forEach(function (b) { b.onclick = function () { var k = V.pxKeys(A().keys), i = +b.getAttribute("data-go"); if (k && k[i]) { VE.preview.seek(c.start + k[i].u * (V.end(c) - c.start)); renderInsp(); } }; });
		insp.querySelectorAll(".vd-pxk [data-del]").forEach(function (b) { b.onclick = function () { var k = V.pxKeys(A().keys); if (!k || k.length <= 2) return; k.splice(+b.getAttribute("data-del"), 1); setKeys(k, "Delete 3D parallax keyframe"); }; });
		var kadd = insp.querySelector("#vd-x-kadd");
		if (kadd) kadd.onclick = function () {
			var len = Math.max(1e-3, V.end(c) - c.start), u = (VE.t - c.start) / len, k = V.pxKeys(A().keys);
			if (!k || u < 0 || u > 1) { VE.emit("notice", "Put the playhead on this clip first."); return; }
			if (k.some(function (q) { return Math.abs(q.u - u) * len < 0.02; })) { VE.emit("notice", "There is already a keyframe here: change its numbers."); return; }
			loadPx().then(function () {
				var p = window.MESPar ? MESPar.camAt(k.map(function (q) { return Object.assign({ t: q.u, roll: 0 }, q); }), u) : k[0];
				k.push({ u: u, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, fov: p.fov, ease: "smooth" }); setKeys(V.pxKeys(k), "Add 3D parallax keyframe");
			});
		};
		var kre = insp.querySelector("#vd-x-kreset"); if (kre) kre.onclick = function () { loadPx().then(function () { var k = seed(); if (k) setKeys(k, "3D parallax keyframes from the move"); }); };
		if (V.pxOf(c)) loadPx().then(function () { VE.pxPrepare(c); });
	}
	var pxLoading = null;
	function loadPx() {
		if (window.MESParallax) return Promise.resolve();
		if (!pxLoading) pxLoading = new Promise(function (ok) { var sc = document.createElement("script"); sc.src = "/parallax/js/parallax-engine.js?v=3"; sc.onload = function () { ok(); try { VE.preview.draw(); } catch (e) { /* not ready */ } if (VE.selected().length) renderInsp(); }; sc.onerror = function () { pxLoading = null; ok(); }; document.head.appendChild(sc); });
		return pxLoading;
	}
	VE.loadPx = loadPx;
	VE.on("pxstatus", function (x) { var el = $("vd-x-st"); if (el) el.textContent = x.error ? "Could not make it: " + x.error : x.text || "Ready. Play to see it."; });
	// ASCII art look of a video / picture / group clip (drawn by MESAscii in the compositor)
	function asciiSection(c) {
		var a = V.asciiOf(c) || { on: false, cols: (c.ascii && c.ascii.cols) || 100, set: (c.ascii && c.ascii.set) || "standard", color: (c.ascii && c.ascii.color) || "mono", invert: false, scan: false };
		var h = '<div class="vd-sec"><b>ASCII art look</b><label class="vd-chk"><input type="checkbox" id="vd-a-on"' + (a.on ? " checked" : "") + '> Turn the picture into letters</label>';
		if (!a.on) return h + '<p class="vd-sub">Like an old text screen. It shows in the preview and the exported video.</p></div>';
		h += sld("vd-a-cols", "Letters across", a.cols, 1, 20, 300, "", "More letters = more detail", 20, 300);
		h += '<label class="vd-f"><span>Letters</span><select id="vd-a-set">' + V.ASCII_SETS.map(function (q) { return '<option value="' + q[0] + '"' + (q[0] === a.set ? " selected" : "") + ">" + esc(q[1]) + "</option>"; }).join("") + "</select></label>";
		h += '<div class="vd-f"><span>Colours</span>' + seg("vd-a-color", V.ASCII_COLORS, a.color, "Letter colours") + "</div>";
		h += '<div class="vd-row">' + tog("vd-a-inv", "Swap light and dark", a.invert, "Dark letters for light parts") + tog("vd-a-scan", "Scan lines", a.scan, "Thin dark lines like an old screen") + "</div>";
		return h + (window.MESAscii ? "" : '<p class="vd-sub">Loading the letters…</p>') + "</div>";
	}
	function seg(id, items, cur, label) { return '<div class="vd-seg" role="group" aria-label="' + esc(label) + '" id="' + id + '">' + items.map(function (q) { return '<button type="button" data-v="' + q[0] + '" aria-pressed="' + (q[0] === cur) + '" title="' + esc(q[2] || q[1]) + '">' + q[1] + "</button>"; }).join("") + "</div>"; }
	// the timer part of a title's properties (opens the text section; the font / size / colour controls follow in it)
	function timerSec(c, tm) {
		var down = tm.mode === "down", a = V.titleStr(c, c.start), b = V.titleStr(c, V.end(c) - 1e-6), fr = V.fmtTimer(+tm.from || 0, tm.fmt === "s" ? "s" : "auto", tm.dec, false, (+tm.from || 0) >= 3600);
		var h = '<div class="vd-sec vd-txt" id="vd-tmsec"><b>Timer</b><p class="vd-sub">Shows <b>' + esc(a) + "</b> at the start of the clip and <b>" + esc(b) + "</b> at its end. Make the clip longer or shorter on the timeline to change how long it runs.</p>";
		h += '<div class="vd-f"><span>Counts</span>' + seg("vd-tm-mode", [["up", "Up"], ["down", "Down"]], down ? "down" : "up", "Count up or count down") + "</div>";
		if (down) h += '<label class="vd-chk"><input type="checkbox" id="vd-tm-fit"' + (tm.fit ? " checked" : "") + "> Count down from the clip length (reaches 0 at the end)</label>";
		if (!down || !tm.fit) h += '<label class="vd-f" title="Type 90, 1:30, 1:02:03 or 2m30s"><span>' + (down ? "Count down from" : "Start at") + '</span><input type="text" id="vd-tm-from" value="' + esc(fr) + '" spellcheck="false" autocomplete="off"></label>';
		h += '<label class="vd-f"><span>Shown as</span><select id="vd-tm-fmt">' + V.TIMER_FMTS.map(function (q) { return '<option value="' + q[0] + '"' + (q[0] === (tm.fmt || "auto") ? " selected" : "") + ">" + esc(q[1]) + "</option>"; }).join("") + "</select></label>";
		h += '<div class="vd-f"><span>Fractions</span>' + seg("vd-tm-dec", [["0", "None"], ["1", ".0", "Tenths of a second"], ["2", ".00", "Hundredths of a second"], ["3", ".000", "Milliseconds"]], String(tm.dec || 0), "Digits after the seconds") + "</div>";
		h += '<label class="vd-f" title="How fast the timer runs: 2 = twice as fast as the video (handy for a sped-up part), 0.5 = half as fast"><span>Clock speed</span><input type="number" id="vd-tm-rate" min="0.01" max="1000" step="0.25" value="' + (tm.rate || 1) + '"> &times;</label>';
		h += '<label class="vd-f"><span>Text before</span><input type="text" id="vd-tm-pre" maxlength="60" value="' + esc(tm.pre || "") + '" placeholder="e.g. Time left: "></label>';
		h += '<label class="vd-f"><span>Text after</span><input type="text" id="vd-tm-suf" maxlength="60" value="' + esc(tm.suf || "") + '" placeholder="e.g.  s"></label>';
		if (down) h += '<label class="vd-f"><span>At 0, show</span><input type="text" id="vd-tm-end" maxlength="80" value="' + esc(tm.end || "") + '" placeholder="Nothing: keep showing 0"></label>';
		return h;
	}
	function tog(id, html, on, title) { return '<button type="button" class="vd-tog" id="' + id + '" aria-pressed="' + !!on + '" title="' + esc(title || "") + '">' + html + "</button>"; }
	var SWATCH = ["#ffffff", "#000000", "#facc15", "#ef4444", "#22c55e", "#3b82f6", "#a855f7", "#f97316"];
	function swatches(id, cur, label) { cur = String(cur || "").toLowerCase(); return '<div class="vd-swr" role="group" aria-label="' + esc(label) + '" data-sw="' + id + '">' + SWATCH.map(function (c) { return '<button type="button" data-c="' + c + '" style="background:' + c + '" aria-label="' + c + '" aria-pressed="' + (cur === c) + '"></button>'; }).join("") + '<label class="vd-swc" title="Any colour"><input type="color" id="' + id + '" value="' + esc(cur || "#ffffff") + '" aria-label="' + esc(label) + ': any colour"></label></div>'; }
	function tcBox(id, label, t, title) { return '<label class="vd-f" title="' + esc(title || "") + '"><span>' + label + '</span><input type="text" class="vd-tcin" id="' + id + '" value="' + esc(V.tc(t, VE.P.fps)) + '" spellcheck="false" autocomplete="off"></label>'; }
	function copyText(txt, msg) {
		var done = function () { toast(msg); };
		if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, fallback); else fallback();
		function fallback() { var ta = document.createElement("textarea"); ta.value = txt; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); done(); } catch (e) { toast("Could not copy: select the text and copy it yourself."); } ta.remove(); }
	}
	function clipName(c) { var m = VE.media(c.media); return m ? m.name : "(missing file)"; }
	function copyAllSources() {
		var lines = V.sourceList(VE.P, clipName);
		if (!lines.length) return toast("There are no video or sound clips on the timeline.");
		copyText(lines.join("\n"), "Copied the source times of " + lines.length + " clip" + (lines.length === 1 ? "" : "s") + ".");
	}
	function renderInsp() {
		var sel = VE.selected();
		if (!sel.length) return renderProject();
		if (sel.length > 1) return renderMulti(sel);
		var c = sel[0], m = VE.media(c.media), skind = c.type === "shape" ? V.shapeName(c) : "", h = '<h3>' + esc(c.type === "text" ? "Title" : c.type === "shape" ? skind : V.isGroup(c) ? c.name || "Group" : m ? m.name : "Clip") + '</h3><p class="vd-sub">' + ({ video: "Video clip", audio: "Sound clip", image: "Picture", text: "Title", shape: c.shape && c.shape.k === "fx" ? "Effect" : V.isBg(c) ? "Animated background" : "Shape / annotation", group: "Group of " + (c.sub ? c.sub.clips.length : 0) + " clip" + (c.sub && c.sub.clips.length === 1 ? "" : "s") })[c.type] + " · " + V.short(V.dur(c)) + "</p>";
		if (V.isGroup(c)) h += groupSection(c);
		h += '<div class="vd-sec"><b>Time</b><div class="vd-grid">' + num("vd-i-start", "Starts at", r1(c.start), 0.01, 0, null, "s") + num("vd-i-dur", "Length", r1(V.dur(c)), 0.01, 0.05, null, "s") + "</div>";
		if (V.hasSource(c)) h += '<div class="vd-src"><b class="vd-srch">Source times <small>(where this clip is in its file)</small></b><div class="vd-grid">' + tcBox("vd-i-sin", "Begins at", c.in, "Where the clip begins in " + (m ? m.name : "its file") + ". Type a time (1:02:03;15, 263, 4m23s) and press Enter to trim the start.") + tcBox("vd-i-sout", "Ends at", c.out, "Where the clip ends in its file. Type a time and press Enter to trim the end.") + '</div><div class="vd-row"><button type="button" class="vd-btn vd-sm" id="vd-i-scopy" title="Copy the begin and end times in the file">Copy source times</button>' + (VE.P.clips.filter(V.hasSource).length > 1 ? '<button type="button" class="vd-btn vd-sm" id="vd-i-scopyall" title="Copy the source times of every video and sound clip, in timeline order">Copy for all clips</button>' : "") + "</div></div>";
		var fmax = Math.max(0.5, Math.min(5, Math.floor(V.dur(c) / 2 * 10) / 10));
		h += sld("vd-i-fin", "Fade in", r1(c.fin || 0), 0.1, 0, 30, "s", "Fades in from black / silence over this many seconds", 0, fmax) + sld("vd-i-fout", "Fade out", r1(c.fout || 0), 0.1, 0, 30, "s", "Fades out to black / silence over this many seconds", 0, fmax);
		var prev = V.prevTouching(VE.P, c);
		h += sld("vd-i-xin", "Cross-fade from the clip before", r1(c.xin || 0), 0.1, 0, 10, "s", prev ? "The clip starts showing this long before its start, fading in over the clip before it" : "Put this clip right after another one on the same track to cross-fade", 0, prev ? Math.max(0.5, Math.min(3, Math.floor(Math.min(V.dur(prev), V.dur(c)) * 10) / 10)) : 3);
		if (!prev) h += '<p class="vd-sub">Cross-fades work when this clip starts exactly where another clip on its track ends.</p>';
		if (c.type === "video" || c.type === "audio") h += '<label class="vd-f"><span>Speed</span><select id="vd-i-speed">' + [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4].map(function (s) { return '<option value="' + s + '"' + (Math.abs((c.speed || 1) - s) < 1e-6 ? " selected" : "") + ">" + s + "×</option>"; }).join("") + "</select></label>";
		h += "</div>";
		if (c.type === "text") {
			var T = c.text;
			if (T.tm) h += timerSec(c, T.tm);
			else h += '<div class="vd-sec vd-txt"><b>Text</b><textarea id="vd-ttext" rows="4" aria-label="Title text">' + esc(T.s) + '</textarea><p class="vd-sub">Or double-click the title in the preview and type there. The white handles on its sides set the box width (where lines wrap), the top / bottom ones its height.</p>';
			if (T.cap) h += '<label class="vd-f"><span>Caption look</span><select id="vd-ci-style">' + V.CAP_STYLES.map(function (q) { return '<option value="' + q[0] + '"' + (q[0] === T.cap.style ? " selected" : "") + ">" + esc(q[1]) + "</option>"; }).join("") + '</select></label>' +
				((T.cap.style === "hl" || T.cap.style === "box") ? '<label class="vd-f"><span>Spoken word colour</span><input type="color" id="vd-ci-hl" value="' + esc(T.cap.hl || "#facc15") + '"></label>' : "") +
				'<p class="vd-sub">A caption made from the speech: each word keeps its own time. Fixing spelling keeps the times; adding or removing words spreads them evenly. The Captions tab on the left changes all captions at once.</p>';
			var fInfo = VE.fontInfo(T.font);
			h += '<div class="vd-f vd-fontpick"><span>Font</span><button type="button" class="vd-btn vd-fontbtn" id="vd-t-fontbtn" aria-haspopup="listbox" aria-expanded="false" style="font-family:' + esc(T.font) + '"><span>' + esc(fInfo[0]) + '</span><span aria-hidden="true">&#9662;</span></button></div>';
			h += sld("vd-t-size", "Size", Math.round(T.size * 1000) / 10, 0.5, 1, 60, "%", "Height of the letters as a share of the picture height", 2, 30);
			h += '<div class="vd-tbar">' + tog("vd-t-bold", "<b>B</b>", T.bold, "Bold") + tog("vd-t-italic", "<i>I</i>", T.italic, "Italic") + '<span class="vd-tsep"></span>' +
				seg("vd-t-align", [["left", '<svg viewBox="0 0 16 16" class="vd-ti" aria-hidden="true"><path d="M2 3h12v1.6H2zM2 6.4h8v1.6H2zM2 9.8h12v1.6H2zM2 13.2h8v1.6H2z"/></svg>', "Align left"], ["center", '<svg viewBox="0 0 16 16" class="vd-ti" aria-hidden="true"><path d="M2 3h12v1.6H2zM4 6.4h8v1.6H4zM2 9.8h12v1.6H2zM4 13.2h8v1.6H4z"/></svg>', "Centre"], ["right", '<svg viewBox="0 0 16 16" class="vd-ti" aria-hidden="true"><path d="M2 3h12v1.6H2zM6 6.4h8v1.6H6zM2 9.8h12v1.6H2zM6 13.2h8v1.6H6z"/></svg>', "Align right"]], T.align || "center", "Alignment") +
				'<span class="vd-tsep"></span>' + tog("vd-t-shadow", "Shadow", T.shadow, "Soft shadow behind the letters") + tog("vd-t-bgon", "Box", T.bgOn, "A box behind the text") + "</div>";
			h += '<div class="vd-f"><span>Text colour</span>' + swatches("vd-t-color", T.color, "Text colour") + "</div>";
			if (T.bgOn) h += '<div class="vd-subsec"><div class="vd-f"><span>Box colour</span>' + swatches("vd-t-bg", T.bg, "Box colour") + "</div>" + sld("vd-t-bgop", "Box opacity", Math.round((T.bgOp == null ? 0.55 : T.bgOp) * 100), 5, 0, 100, "%") + "</div>";
			h += '<div class="vd-subsec">' + sld("vd-t-outline", "Outline", T.outline || 0, 0.5, 0, 10, "", "Outline around the letters (0 = none)") + ((T.outline || 0) > 0 ? '<div class="vd-f"><span>Outline colour</span>' + swatches("vd-t-ocolor", T.ocolor || "#000000", "Outline colour") + "</div>" : "") + "</div>";
			h += '<details class="vd-more"' + (UI.txtMore ? " open" : "") + ' id="vd-t-more"><summary>Spacing, box size and line wrap</summary>' +
				sld("vd-t-ls", "Letter spacing", Math.round((T.ls || 0) * 1000) / 10, 1, -20, 100, "%", "Space between letters, as a share of the text size (0 = the font's own)", -10, 50) +
				sld("vd-t-lh", "Line spacing", Math.round((T.lh || 1.22) * 100), 5, 60, 400, "%", "Distance from one line to the next, as a share of the text size (122% is normal)", 80, 250) +
				sld("vd-t-boxh", "Box height", T.boxH > 0 ? Math.round(T.boxH * 1000) / 10 : 0, 1, 0, 400, "%", "How tall the box is, as a share of the picture height (0 = fits the text). You can also drag the white top / bottom handles in the preview.", 0, 100) +
				'<div class="vd-f"><span>Text in the box</span>' + seg("vd-t-valign", [["top", "Top"], ["middle", "Middle"], ["bottom", "Bottom"]], T.valign || "middle", "Where the lines sit in a taller box") + "</div>" +
				'<label class="vd-chk"><input type="checkbox" id="vd-t-wrapon"' + (T.wrap > 0 ? " checked" : "") + '> Wrap long lines</label>' +
				(T.wrap > 0 ? sld("vd-t-wrap", "Box width", Math.round(T.wrap * 1000) / 10, 1, 5, 400, "%", "Lines wrap at this width (a share of the picture width). You can also drag the white side handles in the preview.", 10, 100) : "") + "</details></div>";
		}
		if (V.isBg(c)) h += bgSection(c);
		else if (c.type === "shape" && c.shape.k === "fx") h += vfxSection(c);
		else if (c.type === "shape") {
			var S = c.shape, k = S.k, isLine = k === "arrow" || k === "line", col = function (id, label, v) { return '<label class="vd-f"><span>' + label + '</span><input type="color" id="' + id + '" value="' + esc(v) + '"></label>'; };
			h += '<div class="vd-sec"><b>Shape</b><p class="vd-sub">Drag it in the preview: the white side handles change ' + (isLine ? "its length" : "its width and height") + ', a corner makes it bigger (the opposite side or corner stays put; hold Shift to grow from the centre), the round handle turns it' + (isLine ? " (to point the arrow)" : "") + '.</p><div class="vd-grid"><label class="vd-f"><span>Kind</span><select id="vd-s-k">' + V.SHAPE_KINDS.map(function (q) { return '<option value="' + q[0] + '"' + (q[0] === k ? " selected" : "") + ">" + q[1] + "</option>"; }).join("") + "</select></label>";
			if (k === "badge") h += '<label class="vd-f"><span>Number or text</span><input type="text" id="vd-s-n" maxlength="4" value="' + esc(String(S.n)) + '"></label>' + sld("vd-s-h", "Size", Math.round(S.h * 1000) / 10, 0.5, 2, 80, "%", "Diameter as a share of the picture height", 2, 150) + col("vd-s-fill", "Circle colour", S.fill || S.color) + col("vd-s-ncolor", "Number colour", S.ncolor || "#ffffff");
			else {
				h += sld("vd-s-w", isLine ? "Length" : "Width", Math.round(S.w * 1000) / 10, 0.5, 1, 400, "%", "A share of the picture width", 2, 150) + (isLine ? "" : sld("vd-s-h", "Height", Math.round(S.h * 1000) / 10, 0.5, 1, 400, "%", "A share of the picture height", 2, 150));
				if (k !== "highlight" && k !== "pixelate") h += col("vd-s-color", k === "spotlight" ? "Edge colour" : "Colour", S.color) + sld("vd-s-lw", k === "spotlight" ? "Edge width" : "Line width", Math.round(S.lw * 10000) / 100, 0.05, 0, 10, "%", "A share of the picture height" + (k === "spotlight" ? " (0 = no edge)" : ""), 0, 3);
				if (k === "arrow") h += sld("vd-s-head", "Arrow head", Math.round((S.head || 1) * 100), 10, 30, 400, "%", "", 30, 300) + '<label class="vd-f"><span>Heads</span><select id="vd-s-heads"><option value="end"' + (S.heads !== "both" ? " selected" : "") + ">One end</option><option value=\"both\"" + (S.heads === "both" ? " selected" : "") + ">Both ends</option></select></label>";
				if (k === "rect" || k === "ellipse" || k === "highlight") h += col("vd-s-fill", k === "highlight" ? "Highlight colour" : "Fill colour", S.fill || S.color) + sld("vd-s-fillop", k === "highlight" ? "See-through" : "Fill opacity", Math.round(S.fillOp * 100), 5, 0, 100, "%");
				if (k === "spotlight") h += sld("vd-s-dark", "Darken the rest", Math.round(S.dark * 100), 5, 0, 100, "%");
				if (k === "pixelate") h += sld("vd-s-px", "Block size", Math.round(S.px * 1000) / 10, 0.1, 0.3, 20, "%", "Size of the blocks as a share of the picture height: bigger hides more", 0.3, 8);
				if (k === "rect" || k === "highlight" || ((k === "spotlight" || k === "pixelate") && !S.oval)) h += sld("vd-s-round", "Rounded corners", Math.round((S.round || 0) * 100), 5, 0, 100, "%");
			}
			h += "</div><div class=\"vd-checks\">";
			if (k === "spotlight" || k === "pixelate" || k === "highlight") h += '<label><input type="checkbox" id="vd-s-oval"' + (S.oval ? " checked" : "") + "> Oval</label>";
			if (k === "rect" || k === "ellipse") h += '<label><input type="checkbox" id="vd-s-fillon"' + (S.fillOn ? " checked" : "") + "> Fill inside</label>";
			if (k !== "highlight" && k !== "pixelate" && k !== "badge") h += '<label><input type="checkbox" id="vd-s-dash"' + (S.dash ? " checked" : "") + "> Dashed</label>";
			if (k !== "highlight" && k !== "pixelate" && k !== "spotlight") h += '<label><input type="checkbox" id="vd-s-shadow"' + (S.shadow ? " checked" : "") + "> Shadow</label>";
			h += "</div></div>";
		}
		if (c.type !== "audio") {
			var rel = VE.t - c.start, ptol = 0.5 / VE.P.fps, run = c.anims && V.active(c, VE.t) ? V.animRunning(c, rel, ptol) : null, st = V.active(c, VE.t) ? V.stateAt(c, rel) : V.baseState(c);
			var ownA = !run && c.anims && V.active(c, VE.t) ? V.animEndingAt(c, rel, ptol) || ["x", "y", "scale", "rot", "op"].map(function (k) { return V.propOwner(c, rel, k, ptol); }).filter(Boolean)[0] : null;
			h += '<div class="vd-sec"><b>Position</b><p class="vd-sub">' + (run ? "The playhead is inside the animation &ldquo;" + esc(V.animName(run)) + "&rdquo;: move it to the animation's start or end to change these." : ownA ? "At the playhead: the end of &ldquo;" + esc(V.animName(ownA)) + "&rdquo;. Changes here (or dragging in the preview) move where that animation ends." : "Or drag it in the preview: a corner resizes while the opposite corner stays put (hold Shift to resize from the centre), the round handle turns it.") + '</p><fieldset class="vd-fs"' + (run ? " disabled" : "") + '>' + sld("vd-i-x", "Left / right", Math.round(st.x * 1000) / 10, 0.5, -500, 500, "%", "", -50, 150) + sld("vd-i-y", "Up / down", Math.round(st.y * 1000) / 10, 0.5, -500, 500, "%", "", -50, 150) + sld("vd-i-scale", "Size", Math.round(st.scale * 1000) / 10, 1, 1, 4000, "%", "", 5, 300) + sld("vd-i-rot", "Turn", Math.round(st.rot * 10) / 10, 1, -3600, 3600, "°", "", -180, 180) + sld("vd-i-op", "Opacity", Math.round(st.op * 100), 5, 0, 100, "%");
			if (!V.isGfx(c)) h += '<div class="vd-grid">' + num("vd-i-cl", "Crop left", Math.round(st.cl * 1000) / 10, 0.5, 0, 95, "%") + num("vd-i-cr", "Crop right", Math.round(st.cr * 1000) / 10, 0.5, 0, 95, "%") + num("vd-i-ct", "Crop top", Math.round(st.ct * 1000) / 10, 0.5, 0, 95, "%") + num("vd-i-cb", "Crop bottom", Math.round(st.cb * 1000) / 10, 0.5, 0, 95, "%") + "</div>";
			h += "</fieldset>";
			h += '<div class="vd-row"><button type="button" class="vd-btn vd-sm" data-pos="center">Centre</button><button type="button" class="vd-btn vd-sm" data-pos="fit">Fit the frame</button>' + (!V.isGfx(c) ? '<button type="button" class="vd-btn vd-sm" data-pos="fill">Fill the frame</button><button type="button" class="vd-btn vd-sm" data-pos="pip">Corner (picture in picture)</button>' : "") + "</div></div>";
		}
		if (isPic(c)) h += pxSection(c);
		if (c.type !== "audio" && c.type !== "text" && c.type !== "shape") h += asciiSection(c);
		if ((c.type === "video" || isPic(c)) && !V.isGroup(c)) h += cursorSection(c);
		if (c.type !== "audio") h += animSection(c);
		if (V.isGroup(c)) { h += groupSound(c); var gsnd = soundsIn([c]); if (gsnd.length) h += soundSection(gsnd, c); }
		h += linkSection(c);
		if (VE.hasSound(c)) h += soundSection([c]);
		h += '<div class="vd-row vd-acts"><button type="button" class="vd-btn vd-sm" data-ca="split">Split at playhead</button><button type="button" class="vd-btn vd-sm" data-ca="dup">Duplicate</button><button type="button" class="vd-btn vd-sm" data-ca="del">Delete</button></div>';
		insp.innerHTML = h; INSP_LIVE = {}; bindInsp(c); bindLink(c); bindAnims(c); if (V.isGroup(c)) { bindGroup(c); var gs2 = soundsIn([c]); if (gs2.length) bindSound(gs2); } wireRanges();
	}
	// a group: its name, open / ungroup, and its volume (it multiplies the sound of everything inside)
	function groupSection(c) {
		return '<div class="vd-sec vd-gsec"><b>Group</b><label class="vd-f vd-wide"><span>Name</span><input type="text" id="vd-g-name" maxlength="60" value="' + esc(c.name || "Group") + '"></label>' +
			'<p class="vd-sub">One clip on one layer that holds its own layers. Move, trim, split, fade and animate it like any clip: what is inside goes along. Trimming hides part of it, nothing inside is deleted.</p>' +
			'<div class="vd-row"><button type="button" class="vd-btn vd-sm vd-primary" id="vd-g-open">&#9635; Open the group</button><button type="button" class="vd-btn vd-sm" id="vd-g-ungrp">Ungroup</button></div></div>';
	}
	function groupSound(c) {
		var db = Math.round(V.db(c.vol == null ? 1 : c.vol) * 10) / 10;
		return '<div class="vd-sec"><b>Sound of the group</b><label class="vd-f vd-wide"><span>Volume <output id="vd-g-volout">' + (isFinite(db) ? (db > 0 ? "+" : "") + db + " dB" : "off") + '</output></span><input type="range" id="vd-g-vol" min="-40" max="20" step="0.5" value="' + (isFinite(db) ? db : -40) + '"></label><div class="vd-checks"><label><input type="checkbox" id="vd-g-mute"' + (c.mute ? " checked" : "") + '> Mute the whole group</label></div><p class="vd-sub">Changes the sound of every clip inside. To change one of them, open the group.</p></div>';
	}
	function bindGroup(c) {
		var nm = $("vd-g-name"); if (nm) nm.addEventListener("change", function () { c.name = nm.value.trim().slice(0, 60) || "Group"; VE.commit("Rename group"); });
		var op = $("vd-g-open"); if (op) op.onclick = function () { VE.enterGroup(c.id); };
		var ug = $("vd-g-ungrp"); if (ug) ug.onclick = function () { VE.ungroupSel([c]); };
		var vol = $("vd-g-vol"), out = $("vd-g-volout");
		if (vol) {
			vol.addEventListener("input", function () { var d = +vol.value; c.vol = d <= -40 ? 0 : V.fromDb(d); if (out) out.textContent = d <= -40 ? "off" : (d > 0 ? "+" : "") + d + " dB"; if (VE.preview.sync) VE.preview.sync(); });
			vol.addEventListener("change", function () { VE.commit("Group volume"); });
			vol.addEventListener("dblclick", function () { c.vol = 1; VE.commit("Group volume"); });
		}
		var mu = $("vd-g-mute"); if (mu) mu.onchange = function () { c.mute = mu.checked; VE.commit(c.mute ? "Mute group" : "Unmute group"); };
	}
	// the clips with sound in a selection, the ones inside selected groups too (a group's own Clean up works on them)
	function soundsIn(sel) { var out = []; sel.forEach(function (c) { if (V.isGroup(c)) V.allClips(c.sub).forEach(function (q) { if (VE.hasSound(q) && out.indexOf(q) < 0) out.push(q); }); else if (VE.hasSound(c) && out.indexOf(c) < 0) out.push(c); }); return out; }
	// grp = the group these clips are in: only the Clean up part (noise removal, loudness), worded for the group
	function soundSection(list, grp) {
		var c = list[0], db = Math.round(V.db(c.vol == null ? 1 : c.vol) * 10) / 10;
		if (grp) return groupClean(list, grp);
		var h = '<div class="vd-sec"><b>Sound</b>';
		if (list.length === 1) h += '<label class="vd-f vd-wide"><span>Volume <output id="vd-volout">' + (isFinite(db) ? (db > 0 ? "+" : "") + db + " dB" : "off") + '</output></span><input type="range" id="vd-i-vol" min="-40" max="20" step="0.5" value="' + (isFinite(db) ? db : -40) + '"></label><div class="vd-checks"><label><input type="checkbox" id="vd-i-mute"' + (c.mute ? " checked" : "") + "> Mute this clip</label></div>";
		var chv = list.every(function (x) { return (x.ch || "") === (c.ch || ""); }) ? (c.ch || "") : null;
		h += '<label class="vd-f vd-wide"><span>Plays in</span><select id="vd-i-ch">' + (chv == null ? '<option value="*" selected>(mixed)</option>' : "") + V.CHANNELS.map(function (q) { return '<option value="' + q[0] + '"' + (chv === q[0] ? " selected" : "") + ">" + esc(q[1]) + "</option>"; }).join("") + '</select></label>' +
			'<div class="vd-row"><button type="button" class="vd-btn vd-sm" id="vd-i-ear" title="Finds clips whose sound is only in the left or right ear and plays that side in both">Fix sound in one ear</button></div>';
		h += "</div>" + fxSection(list) + '<div class="vd-sec"><b>Clean up</b>';
		var cleaned = list.filter(function (x) { return x.clean && x.clean.key; }).length;
		h += '<div class="vd-clean"><div class="vd-grid"><label class="vd-f"><span>Noise removal</span><select id="vd-dn-model"><option value="auto">Automatic (best available)</option><option value="deepfilter">DeepFilterNet (AI, best)</option><option value="rnnoise">RNNoise (AI, fast)</option><option value="spectral">Spectral (no download)</option></select></label>' + "</div>" + sld("vd-dn-str", "Strength", Math.round((UI.dnStr == null ? 1 : UI.dnStr) * 100), 5, 0, 100, "%") + "<label class=\"vd-f\" title=\"Voice sounds thin or muffled after cleaning? (Common when the person is far from the microphone.) This mixes some of the original sound back in, only while someone is talking. The quiet gaps between words stay clean.\"><span>Mix the original voice back in</span><select id=\"vd-dn-keep\">" + V.KEEP_VOICE.map(function (q) { return "<option value=\"" + q[0] + "\"" + ((UI.dnKeep || 0) === q[0] ? " selected" : "") + ">" + q[1] + "</option>"; }).join("") + "</select></label>" +
			'<div class="vd-row"><button type="button" class="vd-btn vd-sm' + (cleaning ? "" : " vd-primary") + '" id="vd-dn-go" data-label="Remove noise' + (list.length > 1 ? " (" + list.length + " clips)" : "") + '">' + (cleaning ? "Cancel" : "Remove noise" + (list.length > 1 ? " (" + list.length + " clips)" : "")) + "</button>" + (cleaned ? '<button type="button" class="vd-btn vd-sm" id="vd-dn-off">Use the original sound</button>' : "") + '</div><p class="vd-sub" id="vd-dn-st">' + (cleaning && dnLastSt ? esc(dnLastSt) : cleaned ? (list.length > 1 ? cleaned + " of " + list.length + " clips have" : "This clip has") + " noise removed (" + esc((c.clean && c.clean.model) || "") + ")." : "Takes out hum, hiss and room noise. The first time, the AI model downloads (a few MB).") + "</p></div>";
		h += '<div class="vd-clean"><div class="vd-grid"><label class="vd-f"><span>Normalize loudness to</span><select id="vd-ln-tgt">' + [[-14, "-14 LUFS (YouTube, loud)"], [-16, "-16 LUFS (videos, podcasts)"], [-19, "-19 LUFS (quieter)"], [-23, "-23 LUFS (TV, EBU R128)"]].map(function (q) { return '<option value="' + q[0] + '"' + ((UI.lnTgt || -16) === q[0] ? " selected" : "") + ">" + q[1] + "</option>"; }).join("") + '</select></label></div><div class="vd-row"><button type="button" class="vd-btn vd-sm" id="vd-ln-go">Normalize loudness' + (list.length > 1 ? " (" + list.length + " clips)" : "") + '</button></div><p class="vd-sub" id="vd-ln-st">' + (c.lufs != null ? "Set to " + c.lufs + " LUFS." : "Sets the volume so the clip is as loud as the target, never clipping.") + "</p></div>" + (list.length === 1 ? '<div class="vd-row"><button type="button" class="vd-btn vd-sm" id="vd-cmp-go" title="See and hear the original and the edited sound one above the other">&#8645; Compare before / after</button></div>' : "") + "</div>";
		return h;
	}
	function groupClean(list, g) {
		var cleaned = list.filter(function (x) { return x.clean && x.clean.key; }).length, n = list.length, what = n + " sound clip" + (n === 1 ? "" : "s") + " inside";
		var h = fxSection(list).replace("<b>Audio effects</b>", "<b>Audio effects for the group&rsquo;s sound</b>").replace("your files are not changed.</p>", "your files are not changed. Set here, they go on each of the " + what + " " + esc(g.name || "the group") + ", so each voice is evened out on its own.</p>") + '<div class="vd-sec"><b>Clean up the group&rsquo;s sound</b><p class="vd-sub">Works on the ' + what + " " + esc(g.name || "the group") + ". Each one is cleaned on its own, so every voice and room gets its own noise profile.</p>";
		h += '<div class="vd-clean"><div class="vd-grid"><label class="vd-f"><span>Noise removal</span><select id="vd-dn-model"><option value="auto">Automatic (best available)</option><option value="deepfilter">DeepFilterNet (AI, best)</option><option value="rnnoise">RNNoise (AI, fast)</option><option value="spectral">Spectral (no download)</option></select></label></div>' + sld("vd-dn-str", "Strength", Math.round((UI.dnStr == null ? 1 : UI.dnStr) * 100), 5, 0, 100, "%") + "<label class=\"vd-f\" title=\"Voice sounds thin or muffled after cleaning? (Common when the person is far from the microphone.) This mixes some of the original sound back in, only while someone is talking. The quiet gaps between words stay clean.\"><span>Mix the original voice back in</span><select id=\"vd-dn-keep\">" + V.KEEP_VOICE.map(function (q) { return "<option value=\"" + q[0] + "\"" + ((UI.dnKeep || 0) === q[0] ? " selected" : "") + ">" + q[1] + "</option>"; }).join("") + "</select></label>" +
			'<div class="vd-row"><button type="button" class="vd-btn vd-sm' + (cleaning ? "" : " vd-primary") + '" id="vd-dn-go" data-label="Remove noise (' + what + ')">' + (cleaning ? "Cancel" : "Remove noise (" + what + ")") + "</button>" + (cleaned ? '<button type="button" class="vd-btn vd-sm" id="vd-dn-off">Use the original sound</button>' : "") + '</div><p class="vd-sub" id="vd-dn-st">' + (cleaning && dnLastSt ? esc(dnLastSt) : cleaned ? cleaned + " of " + n + " have noise removed." : "Takes out hum, hiss and room noise. The first time, the AI model downloads (a few MB).") + "</p></div>";
		h += '<div class="vd-clean"><div class="vd-grid"><label class="vd-f"><span>Normalize loudness to</span><select id="vd-ln-tgt">' + [[-14, "-14 LUFS (YouTube, loud)"], [-16, "-16 LUFS (videos, podcasts)"], [-19, "-19 LUFS (quieter)"], [-23, "-23 LUFS (TV, EBU R128)"]].map(function (q) { return '<option value="' + q[0] + '"' + ((UI.lnTgt || -16) === q[0] ? " selected" : "") + ">" + q[1] + "</option>"; }).join("") + '</select></label></div><div class="vd-row"><button type="button" class="vd-btn vd-sm" id="vd-ln-go">Normalize loudness (' + what + ')</button></div><p class="vd-sub" id="vd-ln-st">Sets each clip inside to the target loudness, never clipping. The group&rsquo;s own volume still applies on top.</p></div></div>';
		return h;
	}
	function renderMulti(sel) {
		var snd = soundsIn(sel);
		var h = "<h3>" + sel.length + ' clips selected</h3><p class="vd-sub">Shift- or Ctrl-click clips to add or remove them.</p>';
		if (snd.length) h += soundSection(snd);
		if (readAnim() && sel.some(function (c) { return c.type !== "audio"; })) h += '<div class="vd-sec"><b>Animations</b><p class="vd-sub">Copied: ' + esc(anWords(readAnim())) + '. Paste on all of these clips:</p><div class="vd-row">' + anPasteBtns() + "</div></div>";
		h += '<div class="vd-row vd-acts"><button type="button" class="vd-btn vd-sm vd-primary" id="vd-grpbtn">&#9635; Group them</button><button type="button" class="vd-btn vd-sm" data-ca="split">Split at playhead</button><button type="button" class="vd-btn vd-sm" data-ca="dup">Duplicate</button><button type="button" class="vd-btn vd-sm" data-ca="del">Delete</button></div>';
		insp.innerHTML = h; INSP_LIVE = {}; bindAnPaste(); var gb = $("vd-grpbtn"); if (gb) { if (sel.every(V.isGroup)) { gb.innerHTML = "Ungroup"; gb.classList.remove("vd-primary"); gb.onclick = function () { VE.ungroupSel(); }; } else gb.onclick = function () { VE.groupSel(); }; } bindSound(snd); bindActs(); wireRanges();
	}
	function renderProject() {
		var p = VE.P, d = V.duration(p);
		var h = '<h3>Project</h3><p class="vd-sub">' + p.clips.length + " clip" + (p.clips.length === 1 ? "" : "s") + " · " + V.tc(d, p.fps) + "</p>";
		h += '<div class="vd-sec"><b>Picture size</b><div class="vd-grid">' + num("vd-p-w", "Width", p.w, 2, 16, 7680, "px") + num("vd-p-h", "Height", p.h, 2, 16, 4320, "px") + "</div>";
		var bin0 = VE.bin.filter(function (m) { return m.kind === "video" && m.w; })[0];
		h += '<div class="vd-row vd-wrap">' + V.CANVAS_PRESETS.map(function (s) { return '<button type="button" class="vd-btn vd-sm" data-size="' + s[0] + '"' + (p.w + "x" + p.h === s[0] ? ' aria-pressed="true"' : "") + ">" + s[1] + "</button>"; }).join("") + (bin0 ? '<button type="button" class="vd-btn vd-sm" data-size="' + (Math.round(bin0.w / 2) * 2) + "x" + (Math.round(bin0.h / 2) * 2) + '">Like ' + esc(bin0.name.slice(0, 18)) + " (" + bin0.w + "×" + bin0.h + ")</button>" : "") + "</div>";
		h += '<div class="vd-grid"><label class="vd-f"><span>Frame rate</span><select id="vd-p-fps">' + [24, 25, 29.97, 30, 50, 60].map(function (f) { return '<option value="' + f + '"' + (Math.abs(p.fps - f) < 0.01 ? " selected" : "") + ">" + f + " fps</option>"; }).join("") + (([24, 25, 29.97, 30, 50, 60].some(function (f) { return Math.abs(p.fps - f) < 0.01; })) ? "" : '<option selected value="' + p.fps + '">' + p.fps + " fps</option>") + '</select></label><label class="vd-f"><span>Canvas colour</span><input type="color" id="vd-p-bg" value="' + esc(p.bg) + '"></label></div></div>';
		var nsrc = p.clips.filter(V.hasSource).length;
		if (nsrc) h += '<div class="vd-sec"><b>Source times</b><p class="vd-sub">Where each video and sound clip begins and ends in its file (handy after splitting a long recording into parts).</p><ol class="vd-srclist">' + V.sourceList(p, clipName).slice(0, 40).map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") + "</ol>" + (nsrc > 40 ? '<p class="vd-sub">… and ' + (nsrc - 40) + " more (all of them are copied).</p>" : "") + '<div class="vd-row"><button type="button" class="vd-btn vd-sm" id="vd-p-scopy">Copy the list</button></div></div>';
		h += '<div class="vd-sec"><b>Start here</b><ol class="vd-steps"><li>Import videos, sound and pictures (or drop them in).</li><li>Drag them onto the timeline, or select several and press <i>Add selected in order</i> to join them.</li><li>Click a clip to trim, split (S), fade, move or clean up its sound here.</li><li>Press <i>Export MP4</i>.</li></ol><p class="vd-sub">Your work is saved in this browser as you go.</p></div>';
		insp.innerHTML = h;
		function setSize(w, hh) { VE.setCanvas(w, hh); }
		$("vd-p-w").onchange = function () { setSize(+this.value || p.w, p.h); }; $("vd-p-h").onchange = function () { setSize(p.w, +this.value || p.h); };
		insp.querySelectorAll("[data-size]").forEach(function (b) { b.onclick = function () { var s = b.getAttribute("data-size").split("x"); setSize(+s[0], +s[1]); }; });
		$("vd-p-fps").onchange = function () { p.fps = +this.value; VE.commit("Frame rate"); };
		$("vd-p-bg").onchange = function () { p.bg = this.value; VE.commit("Canvas colour"); };
		if ($("vd-p-scopy")) $("vd-p-scopy").onclick = copyAllSources;
	}
	var INSP_LIVE = {};
	// every slider drives its number box: live while dragging (preview redrawn, no undo step), one undo step on release
	function bindAscii(c) {
		var A = function () { c.ascii = Object.assign({ on: true, cols: 100, set: "standard", color: "mono" }, c.ascii || {}); return c.ascii; };
		var ck = insp.querySelector("#vd-a-on"); if (!ck) return;
		ck.onchange = function () { A().on = ck.checked; if (ck.checked) loadAscii(); VE.commit(ck.checked ? "ASCII art look" : "No ASCII look"); renderInsp(); };
		var cols = insp.querySelector("#vd-a-cols");
		if (cols) { INSP_LIVE["vd-a-cols"] = [function (v) { A().cols = V.clamp(Math.round(v), 20, 300); }, "Letters across"]; cols.onchange = function () { var v = parseFloat(cols.value); if (!isFinite(v)) return renderInsp(); A().cols = V.clamp(Math.round(v), 20, 300); VE.commit("Letters across"); }; }
		var st = insp.querySelector("#vd-a-set"); if (st) st.onchange = function () { A().set = st.value; VE.commit("ASCII letters"); };
		insp.querySelectorAll("#vd-a-color [data-v]").forEach(function (b) { b.onclick = function () { A().color = b.getAttribute("data-v"); VE.commit("ASCII colours"); renderInsp(); }; });
		[["vd-a-inv", "invert"], ["vd-a-scan", "scan"]].forEach(function (q) { var b = insp.querySelector("#" + q[0]); if (b) b.onclick = function () { A()[q[1]] = !A()[q[1]]; VE.commit("ASCII look"); renderInsp(); }; });
	}
	/* cursor effects of a screen recording + auto zoom on clicks (V.cfxOf / V.autoZoomPlan in lib.js, drawn by the compositor) */
	function cursorSection(c) {
		var m = VE.media(c.media), rec = m && m.cur, d = V.curData(rec, c.mk), o = V.cfxOf(c, d), nk = d ? d.k.length / 4 : 0, nm = (c.mk || []).length, marking = P.marking === c.id;
		var h = '<div class="vd-sec" id="vd-cfxsec"><b>Cursor &amp; clicks</b>';
		h += '<p class="vd-sub">' + (rec ? "Recorded with the cursor: " + (rec.p.length / 3) + " positions, " + (rec.k.length / 4) + " click" + (rec.k.length === 4 ? "" : "s") + "." : "No cursor data in this file (MES Notes records it with &ldquo;This notes page&rdquo;). Mark the clicks yourself: play the video and click where the cursor clicks.") + (nm ? " Marked by hand: " + nm + "." : "") + "</p>";
		h += '<div class="vd-row"><button type="button" class="vd-btn vd-sm' + (marking ? " vd-primary" : "") + '" id="vd-cf-mark" aria-pressed="' + marking + '">' + (marking ? "&#10003; Marking clicks (Esc stops)" : "&#9673; Mark clicks on the preview") + "</button>" + (nm ? '<button type="button" class="vd-btn vd-sm" id="vd-cf-undo">Remove the last marked</button><button type="button" class="vd-btn vd-sm" id="vd-cf-clear">Remove all marked</button>' : "") + "</div>";
		if (!d) return h + "</div>";
		h += '<label class="vd-chk"><input type="checkbox" id="vd-cf-on"' + (o.on ? " checked" : "") + "> Show cursor effects</label>";
		if (o.on) {
			h += '<div class="vd-row">' + (d.p.length ? tog("vd-cf-hl", "Highlight", o.hl, "A soft circle where the cursor is") : "") + tog("vd-cf-rip", "Click rings", o.ripple, "A ring grows where it clicks") + (d.p.length ? tog("vd-cf-cur", "Big cursor", o.cursor, "Draw our own bigger cursor (best when the recording hid the real one)") + tog("vd-cf-sm", "Smooth", o.smooth, "Glide instead of following every shake of the hand") + tog("vd-cf-idle", "Hide when still", o.idle, "Fade the highlight out when the cursor rests") : "") + "</div>";
			h += sld("vd-cf-size", "Size", Math.round(o.size * 100), 5, 30, 400, "%", "", 30, 300);
			h += '<div class="vd-f"><span>Colour</span><div class="vd-swr" role="group" aria-label="Effect colour">' + V.CFX_COLORS.map(function (q) { return '<button type="button" data-cfc="' + q + '" style="background:' + q + '" aria-label="' + q + '" aria-pressed="' + (o.color === q) + '"></button>'; }).join("") + '<label class="vd-swc" title="Any colour"><input type="color" id="vd-cf-col" value="' + o.color + '" aria-label="Any colour"></label></div></div>';
		}
		if (nk) {
			var az = UI.az || 2, nz = (c.anims || []).filter(function (a) { return a.kind === "autozoom"; }).length;
			h += '<p class="vd-sub"><b>Auto zoom on clicks</b>: zooms in a little before each click, pans to the next one, zooms out after. Makes ordinary animations you can change or delete afterwards.</p>';
			h += '<div class="vd-f"><span>Zoom</span>' + seg("vd-cf-az", [["1.5", "1.5×"], ["2", "2×"], ["2.5", "2.5×"], ["3", "3×"]], String(az), "How far to zoom in") + "</div>";
			h += '<div class="vd-row"><button type="button" class="vd-btn vd-sm vd-primary" id="vd-cf-zoom">' + (nz ? "Make the auto zooms again" : "&#8853; Auto zoom on clicks") + "</button>" + (nz ? '<button type="button" class="vd-btn vd-sm" id="vd-cf-unzoom">Remove auto zooms (' + nz + ")</button>" : "") + "</div>";
		}
		return h + "</div>";
	}
	function bindCursor(c) {
		var sec = insp.querySelector("#vd-cfxsec"); if (!sec) return;
		var F = function () { var m = VE.media(c.media), d = V.curData(m && m.cur, c.mk); c.cfx = Object.assign({}, V.cfxOf(c, d), c.cfx || {}); return c.cfx; };
		function on(id, fn) { var el = sec.querySelector("#" + id); if (el) el.onclick = fn; }
		on("vd-cf-mark", function () { if (P.marking === c.id) P.setMarking(null); else { P.setMarking(c.id); if (!V.active(c, VE.t)) P.seek(c.start); toast("Click on the preview where the cursor clicks. Play the video and click along, or move the playhead and click. Esc stops.", 6000); } renderInsp(); });
		on("vd-cf-undo", function () { if (!c.mk || !c.mk.length) return; var near = c.mk.slice().sort(function (a, b) { return Math.abs(a[0] / 1000 - V.srcAt(c, VE.t)) - Math.abs(b[0] / 1000 - V.srcAt(c, VE.t)); })[0]; c.mk = c.mk.filter(function (q) { return q !== near; }); if (!c.mk.length) c.mk = null; VE.commit("Remove a marked click"); });
		on("vd-cf-clear", function () { c.mk = null; VE.commit("Remove marked clicks"); });
		var ck = sec.querySelector("#vd-cf-on"); if (ck) ck.onchange = function () { F().on = ck.checked; VE.commit(ck.checked ? "Cursor effects" : "No cursor effects"); };
		[["vd-cf-hl", "hl"], ["vd-cf-rip", "ripple"], ["vd-cf-cur", "cursor"], ["vd-cf-sm", "smooth"], ["vd-cf-idle", "idle"]].forEach(function (q) { on(q[0], function () { var f = F(); f[q[1]] = !f[q[1]]; VE.commit("Cursor effects"); }); });
		var sz = sec.querySelector("#vd-cf-size");
		if (sz) { INSP_LIVE["vd-cf-size"] = [function (v) { F().size = V.clamp(v / 100, 0.3, 4); }, "Cursor effect size"]; sz.onchange = function () { var v = parseFloat(sz.value); if (!isFinite(v)) return renderInsp(); F().size = V.clamp(v / 100, 0.3, 4); VE.commit("Cursor effect size"); }; }
		sec.querySelectorAll("[data-cfc]").forEach(function (b) { b.onclick = function () { F().color = b.getAttribute("data-cfc"); VE.commit("Cursor effect colour"); }; });
		var col = sec.querySelector("#vd-cf-col"); if (col) col.onchange = function () { F().color = col.value; VE.commit("Cursor effect colour"); };
		sec.querySelectorAll("#vd-cf-az [data-v]").forEach(function (b) { b.onclick = function () { UI.az = +b.getAttribute("data-v"); saveUI(); renderInsp(); }; });
		on("vd-cf-zoom", function () { VE.autoZoom(c); });
		on("vd-cf-unzoom", function () { var L = (c.anims || []).filter(function (a) { return a.kind !== "autozoom"; }); c.anims = L.length ? L : null; VE.commit("Remove auto zooms"); });
	}
	// make the auto zoom animations of clip c from its clicks (recorded + marked); replaces earlier auto zooms
	VE.autoZoom = function (c, quiet) {
		var m = VE.media(c.media), d = V.curData(m && m.cur, c.mk);
		if (!m || !m.w || !d || !d.k.length) { if (!quiet) toast("This clip has no clicks yet: mark them first (properties on the right: Cursor & clicks)."); return 0; }
		var o = { zoom: UI.az || 2 }, plan = V.autoZoomPlan(d, c, o), an = V.autoZoomAnims(plan, c, m.w, m.h, VE.P.w, VE.P.h, o);
		if (!an.length) { if (!quiet) toast("None of the clicks are inside the part of the file this clip shows."); return 0; }
		c.anims = V.withAutoZoom(c, an); VE.commit("Auto zoom on clicks");
		if (!quiet) toast("Auto zoom: " + plan.length + " zoom" + (plan.length === 1 ? "" : "s") + " on " + (d.k.length / 4) + " click" + (d.k.length === 4 ? "" : "s") + ". They are animations on the clip now: drag their arrows on the timeline or move the clip at their ends to change them.", 7000);
		return an.length;
	};
	// /main_js/ascii-art.js (window.MESAscii) loads after the page; the preview redraws once it is there
	var asciiLoading = null;
	function loadAscii() {
		if (window.MESAscii) return Promise.resolve();
		if (!asciiLoading) asciiLoading = new Promise(function (ok) { var sc = document.createElement("script"); sc.src = "/main_js/ascii-art.js?v=1"; sc.onload = function () { ok(); try { VE.preview.draw(); } catch (e) { /* not ready */ } if (VE.selected().length) renderInsp(); }; sc.onerror = function () { asciiLoading = null; ok(); }; document.head.appendChild(sc); });
		return asciiLoading;
	}
	VE.loadAscii = loadAscii;
	VE.on("cursor", function (m) { if (VE.selected().length) renderInsp(); toast(m.name + " was recorded with the cursor: its clips get a highlight and click rings. Select a clip for Auto zoom on clicks (Cursor & clicks, on the right).", 7000); });
	VE.on("marking", function () { if (VE.selected().length) renderInsp(); });
	setTimeout(loadAscii, 1200);
	function wireRanges() {
		insp.querySelectorAll(".vd-rng[data-for]").forEach(function (r) {
			var id = r.getAttribute("data-for"), n = $(id); if (!n) return;
			n.addEventListener("input", function () { var v = parseFloat(n.value); if (isFinite(v)) r.value = v; });
			r.addEventListener("input", function () {
				n.value = r.value; var f = INSP_LIVE[id];
				if (f) { f[0](parseFloat(r.value)); VE.preview.draw(); }
			});
			r.addEventListener("change", function () { var f = INSP_LIVE[id]; if (f) VE.commit(f[1]); else n.dispatchEvent(new Event("change", { bubbles: true })); });
		});
	}
	function bindInsp(c) {
		function on(id, ev, fn) { var el = $(id); if (el) el.addEventListener(ev, fn); }
		on("vd-cmp-go", "click", function () { VE.compareSound(c); });
		// source times: typing a new begin / end trims the clip in place (its start on the timeline stays put)
		function setSrc(id, which) {
			var el = $(id); if (!el) return;
			el.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); el.blur(); } else if (e.key === "Escape") { el.value = V.tc(which === "in" ? c.in : c.out, VE.P.fps); el.blur(); } e.stopPropagation(); });
			el.addEventListener("change", function () {
				var cur = which === "in" ? c.in : c.out, v = V.parseGoto(el.value, VE.P.fps, cur);
				if (v == null) { toast("Type a time like 1:02:03;15, 263 (seconds) or 4m23s."); return renderInsp(); }
				var sp = c.speed || 1, min = sp / VE.P.fps, md = VE.mediaDur(c), nIn = c.in, nOut = c.out;
				if (which === "in" ? v >= c.out - min : v <= c.in + min) { toast(which === "in" ? "The begin has to be before the end (" + V.tc(c.out, VE.P.fps) + ")." : "The end has to be after the begin (" + V.tc(c.in, VE.P.fps) + ")."); return renderInsp(); }
				if (which === "in") nIn = V.clamp(v, 0, c.out - min); else nOut = V.clamp(v, c.in + min, md < Infinity ? md : Infinity);
				var ign = {}; ign[c.id] = 1;
				if (!V.canPlace(VE.P, c.track, c.start, (nOut - nIn) / sp, ign)) { toast("That makes the clip run into the next clip on its track. Move that clip first."); return renderInsp(); }
				if (Math.abs(nIn - v) > 1e-6 && which === "in" || Math.abs(nOut - v) > 1e-6 && which === "out") toast("The file only goes from 0:00;00 to " + V.tc(md, VE.P.fps) + ": used the nearest time.");
				c.in = nIn; c.out = nOut; c.fin = Math.min(c.fin || 0, V.dur(c)); c.fout = Math.min(c.fout || 0, V.dur(c));
				VE.commit(which === "in" ? "Source begin" : "Source end");
			});
		}
		setSrc("vd-i-sin", "in"); setSrc("vd-i-sout", "out");
		on("vd-i-scopy", "click", function () { copyText(clipName(c) + ": " + V.srcText(c, VE.P.fps), "Copied: " + V.srcText(c, VE.P.fps)); });
		on("vd-i-scopyall", "click", copyAllSources);
		var liveFn = INSP_LIVE = {};
		function setNum(id, fn, label) { liveFn[id] = [fn, label]; on(id, "change", function () { var v = parseFloat(this.value); if (!isFinite(v)) return renderInsp(); fn(v); VE.commit(label); }); }
		setNum("vd-i-start", function (v) { var s = Math.max(0, v); if (V.canPlace(VE.P, c.track, s, V.dur(c), (function () { var o = {}; o[c.id] = 1; return o; })())) c.start = s; else toast("There is no room there on this layer."); }, "Move");
		setNum("vd-i-dur", function (v) { var r = V.trim(c, "r", c.start + Math.max(0.05, v), { mediaDur: VE.mediaDur(c), hi: nextStart(c), minDur: 1 / VE.P.fps }); Object.assign(c, r); }, "Length");
		setNum("vd-i-fin", function (v) { c.fin = V.clamp(v, 0, V.dur(c)); }, "Fade in"); setNum("vd-i-fout", function (v) { c.fout = V.clamp(v, 0, V.dur(c)); }, "Fade out");
		setNum("vd-i-xin", function (v) { var prev = V.prevTouching(VE.P, c); c.xin = prev ? V.clamp(v, 0, Math.min(V.dur(prev), V.dur(c))) : 0; if (!prev && v > 0) toast("Put this clip right after another clip on the same track first."); }, "Cross-fade");
		on("vd-i-speed", "change", function () { var s = +this.value, d = V.dur(c), endS = c.in + d * s; c.speed = s; var md = VE.mediaDur(c); c.out = Math.min(md, endS); var ign = {}; ign[c.id] = 1; if (!V.canPlace(VE.P, c.track, c.start, V.dur(c), ign)) { var hi = nextStart(c); if (hi < Infinity) c.out = c.in + (hi - c.start) * s; } VE.commit("Speed"); });
		// position values are the ones seen at the playhead: at an animation's end they change that animation, else the clip itself
		function setP(k, v) { if (V.active(c, VE.t)) V.setPropAt(c, VE.t - c.start, k, v, 0.5 / VE.P.fps); else { var b = V.baseState(c); b[k] = v; V.setBase(c, b); } }
		setNum("vd-i-x", function (v) { setP("x", v / 100); }, "Position"); setNum("vd-i-y", function (v) { setP("y", v / 100); }, "Position"); setNum("vd-i-scale", function (v) { setP("scale", V.clamp(v / 100, 0.01, 40)); }, "Size"); setNum("vd-i-op", function (v) { setP("op", V.clamp(v / 100, 0, 1)); }, "Opacity");
		setNum("vd-i-rot", function (v) { setP("rot", V.clamp(v, -3600, 3600)); }, "Turn");
		["l", "r", "t", "b"].forEach(function (k) { setNum("vd-i-c" + k, function (v) { setP("c" + k, V.clamp(v / 100, 0, 0.95)); }, "Crop"); });
		bindAscii(c); bindPx(c); bindCursor(c);
		insp.querySelectorAll("[data-pos]").forEach(function (b) { b.onclick = function () { var a = b.getAttribute("data-pos"), m = VE.media(c.media); c.x = 0.5; c.y = 0.5; if (a === "fit") c.scale = 1; if (a === "fill" && m && m.w) c.scale = Math.max(VE.P.w / m.w, VE.P.h / m.h) / Math.min(VE.P.w / m.w, VE.P.h / m.h); if (a === "pip") { c.scale = 0.3; c.x = 0.82; c.y = 0.8; } if (a === "center" && c.type === "text") c.y = 0.5; VE.commit("Position"); }; });
		if (V.isBg(c)) bindBg(c, setNum, on);
		else if (c.type === "shape" && c.shape.k === "fx") bindVfx(c, setNum, on);
		else if (c.type === "shape") {
			var S = c.shape, sl = function () { VE.preview.draw(); };
			on("vd-s-k", "change", function () { S.k = this.value; if (S.k === "badge" && !S.fill) S.fill = S.color; VE.commit("Shape kind"); });
			setNum("vd-s-w", function (v) { S.w = V.clamp(v / 100, 0.005, 4); }, "Shape size"); setNum("vd-s-h", function (v) { S.h = V.clamp(v / 100, 0.005, 4); }, "Shape size");
			setNum("vd-s-lw", function (v) { S.lw = V.clamp(v / 100, 0, 0.1); }, "Line width"); setNum("vd-s-head", function (v) { S.head = V.clamp(v / 100, 0.3, 4); }, "Arrow head");
			setNum("vd-s-fillop", function (v) { S.fillOp = V.clamp(v / 100, 0, 1); }, "Fill opacity"); setNum("vd-s-dark", function (v) { S.dark = V.clamp(v / 100, 0, 1); }, "Spotlight");
			setNum("vd-s-px", function (v) { S.px = V.clamp(v / 100, 0.003, 0.2); }, "Block size"); setNum("vd-s-round", function (v) { S.round = V.clamp(v / 100, 0, 1); }, "Rounded corners");
			on("vd-s-heads", "change", function () { S.heads = this.value; VE.commit("Arrow heads"); });
			on("vd-s-n", "input", function () { S.n = this.value; sl(); }); on("vd-s-n", "change", function () { VE.commit("Badge number"); });
			["color", "fill", "ncolor"].forEach(function (kk) { on("vd-s-" + kk, "input", function () { S[kk] = this.value; sl(); }); on("vd-s-" + kk, "change", function () { VE.commit("Shape colour"); }); });
			["oval", "fillon", "dash", "shadow"].forEach(function (kk) { on("vd-s-" + kk, "change", function () { S[kk === "fillon" ? "fillOn" : kk] = this.checked; VE.commit("Shape style"); }); });
		}
		if (c.type === "text") {
			var T = c.text, live = function () { VE.preview.draw(); };
			if (T.tm) {
				var tm = T.tm;
				insp.querySelectorAll("#vd-tm-mode [data-v]").forEach(function (b) { b.onclick = function () { var v = b.getAttribute("data-v"); if (v === tm.mode) return; tm.mode = v; if (v === "down" && !(+tm.from > 0)) tm.fit = true; VE.commit(v === "down" ? "Count down" : "Count up"); renderInsp(); }; });
				insp.querySelectorAll("#vd-tm-dec [data-v]").forEach(function (b) { b.onclick = function () { tm.dec = +b.getAttribute("data-v"); VE.commit("Timer fractions"); renderInsp(); }; });
				on("vd-tm-fit", "change", function () { if (!this.checked && !(+tm.from > 0)) tm.from = Math.round(V.dur(c) * (tm.rate || 1)); tm.fit = this.checked; VE.commit("Timer start"); renderInsp(); });
				on("vd-tm-from", "change", function () { var v = V.parseGoto(this.value.replace(/^-/, ""), VE.P.fps); if (v == null) { toast("Type a time like 90, 1:30, 1:02:03 or 2m30s."); renderInsp(); return; } tm.from = Math.max(0, v); VE.commit("Timer start"); renderInsp(); });
				on("vd-tm-fmt", "change", function () { tm.fmt = this.value; VE.commit("Timer format"); renderInsp(); });
				on("vd-tm-rate", "change", function () { var v = parseFloat(this.value); tm.rate = isFinite(v) && v > 0 ? V.clamp(v, 0.01, 1000) : 1; VE.commit("Timer speed"); renderInsp(); });
				[["pre", "Text before the time"], ["suf", "Text after the time"], ["end", "Text at 0"]].forEach(function (q) { on("vd-tm-" + q[0], "input", function () { tm[q[0]] = this.value; live(); }); on("vd-tm-" + q[0], "change", function () { VE.commit(q[1]); }); });
			}
			if (T.cap) {
				on("vd-ci-style", "change", function () { T.cap.style = this.value; VE.commit("Caption look"); renderInsp(); });
				on("vd-ci-hl", "input", function () { T.cap.hl = this.value; live(); }); on("vd-ci-hl", "change", function () { T.cap.hl = this.value; VE.commit("Caption colour"); });
				on("vd-ttext", "change", function () { V.capRetime(T.cap, T.s, V.dur(c)); });
			}
			on("vd-ttext", "input", function () { T.s = this.value; live(); }); on("vd-ttext", "change", function () { VE.commit("Title text"); });
			setNum("vd-t-size", function (v) { T.size = V.clamp(v / 100, 0.01, 0.6); }, "Text size");
			on("vd-t-fontbtn", "click", function () { fontPicker(this, T.font, function (stack) { T.font = stack; VE.ensureFont(T).then(function () { VE.preview.draw(); }); VE.commit("Font"); }); });
			setNum("vd-t-ls", function (v) { T.ls = V.clamp(v / 100, -0.2, 1); }, "Letter spacing"); setNum("vd-t-lh", function (v) { T.lh = V.clamp(v / 100, 0.6, 4); }, "Line spacing");
			on("vd-t-wrap", "change", function () { var v = parseFloat(this.value); T.wrap = isFinite(v) && v > 0 ? V.clamp(v / 100, 0.05, 4) : 0; VE.commit("Title box width"); });
			on("vd-t-wrapon", "change", function () { if (this.checked) T.wrap = T.lastWrap || 0.8; else { T.lastWrap = T.wrap; T.wrap = 0; } VE.commit(this.checked ? "Wrap lines" : "No line wrap"); renderInsp(); });
			function colour(id, key, label) { on(id, "input", function () { T[key] = this.value; live(); }); on(id, "change", function () { T[key] = this.value; VE.commit(label); renderInsp(); }); insp.querySelectorAll('[data-sw="' + id + '"] [data-c]').forEach(function (b) { b.onclick = function () { T[key] = b.getAttribute("data-c"); VE.commit(label); renderInsp(); }; }); }
			colour("vd-t-color", "color", "Text colour"); colour("vd-t-bg", "bg", "Box colour"); colour("vd-t-ocolor", "ocolor", "Outline colour");
			insp.querySelectorAll("#vd-t-align [data-v]").forEach(function (b) { b.onclick = function () { T.align = b.getAttribute("data-v"); VE.commit("Align"); renderInsp(); }; });
			[["bold", "bold", "Bold"], ["italic", "italic", "Italic"], ["shadow", "shadow", "Shadow"], ["bgon", "bgOn", "Text box"]].forEach(function (q) { on("vd-t-" + q[0], "click", function () { T[q[1]] = !T[q[1]]; VE.commit(q[2]); renderInsp(); }); });
			setNum("vd-t-boxh", function (v) { T.boxH = v > 0 ? V.clamp(v / 100, 0.02, 4) : 0; }, "Title box height");
			insp.querySelectorAll("#vd-t-valign [data-v]").forEach(function (b) { b.onclick = function () { T.valign = b.getAttribute("data-v"); VE.commit("Text placement"); renderInsp(); }; });
			on("vd-t-more", "toggle", function () { UI.txtMore = this.open; saveUI(); });
			setNum("vd-t-bgop", function (v) { T.bgOp = V.clamp(v / 100, 0, 1); }, "Box opacity"); setNum("vd-t-outline", function (v) { var had = (T.outline || 0) > 0; T.outline = V.clamp(v, 0, 10); if (had !== T.outline > 0) setTimeout(renderInsp, 0); }, "Outline");
		}
		if (VE.hasSound(c)) {
			on("vd-i-vol", "input", function () { var d = +this.value; c.vol = d <= -40 ? 0 : V.fromDb(d); c.lufs = null; $("vd-volout").textContent = d <= -40 ? "off" : (d > 0 ? "+" : "") + d + " dB"; VE.preview.sync(); });
			on("vd-i-vol", "change", function () { VE.commit("Volume"); });
			on("vd-i-mute", "change", function () { c.mute = this.checked; VE.commit(c.mute ? "Mute" : "Unmute"); });
			bindSound([c]);
		}
		bindActs();
	}
	function bindActs() { insp.querySelectorAll("[data-ca]").forEach(function (b) { b.onclick = function () { var a = b.getAttribute("data-ca"); if (a === "split") VE.split(); else if (a === "dup") VE.duplicate(); else VE.del(false); }; }); }
	function nextStart(c) { var hi = Infinity; V.onTrack(VE.P, c.track).forEach(function (x) { if (x !== c && x.start >= c.start + 1e-4) hi = Math.min(hi, x.start); }); return hi; }
	function bindSound(list) {
		var m = $("vd-dn-model"); if (m) m.value = UI.dnModel || "auto";
		if (m) m.onchange = function () { UI.dnModel = m.value; saveUI(); };
		var st = $("vd-dn-str"); if (st) st.onchange = function () { UI.dnStr = V.clamp((st.value === "" ? 100 : +st.value) / 100, 0, 1); saveUI(); };
		var kp = $("vd-dn-keep"); if (kp) kp.onchange = function () { UI.dnKeep = +kp.value || 0; saveUI(); };
		var go = $("vd-dn-go"); if (go) go.onclick = function () { denoise(list); };
		var off = $("vd-dn-off"); if (off) off.onclick = function () { list.forEach(function (c) { c.clean = null; }); VE.commit("Original sound"); };
		var chs = $("vd-i-ch"); if (chs) chs.onchange = function () { if (chs.value === "*") return; list.forEach(function (x) { x.ch = chs.value || null; }); VE.commit(chs.value ? "Sound: " + chs.options[chs.selectedIndex].text : "Sound as recorded"); };
		var ear = $("vd-i-ear"); if (ear) ear.onclick = function () { VE.fixEar(list); };
		var lt = $("vd-ln-tgt"); if (lt) lt.onchange = function () { UI.lnTgt = +lt.value; saveUI(); };
		var lg = $("vd-ln-go"); if (lg) lg.onclick = function () { normalize(list); };
		bindFx(list);
	}
	var inspTimer = 0;
	VE.on("select", function () { renderInsp(); VE.tl.markSel(); });
	VE.on("change", function () { if (!insp.contains(document.activeElement) || document.activeElement.type === "button") renderInsp(); updateButtons(); timeText(); });
	VE.on("live", function () { clearTimeout(inspTimer); inspTimer = setTimeout(function () { if (!insp.contains(document.activeElement)) renderInsp(); }, 120); });
	var tInsp = 0;
	VE.on("time", function () { if (VE.preview.playing) return; var c = VE.selected()[0]; if (!c || c.type === "audio" || !c.anims) return; clearTimeout(tInsp); tInsp = setTimeout(function () { if (!insp.contains(document.activeElement) || document.activeElement.type === "button") renderInsp(); }, 90); });
	var fontT = 0; VE.on("change", function () { clearTimeout(fontT); fontT = setTimeout(function () { VE.ensureFonts().then(function () { VE.preview.draw(); }); }, 200); });
	VE.on("editText", function (c) { VE.sel = [c.id]; renderInsp(); var ta = $("vd-ttext"); if (ta) { ta.focus(); ta.select(); } else { var tf = $("vd-tm-from") || $("vd-tm-pre"); if (tf) { tf.scrollIntoView({ block: "nearest" }); tf.focus(); } } });
	function updateButtons() {
		$("vd-undo").disabled = $("vd-undo2").disabled = !VE.hist.canUndo(); $("vd-redo").disabled = $("vd-redo2").disabled = !VE.hist.canRedo();
		var ul = VE.hist.undoLabel(), rl = VE.hist.redoLabel();
		["vd-undo", "vd-undo2"].forEach(function (id) { $(id).title = (ul ? "Undo " + ul.toLowerCase() : "Undo") + " (Ctrl+Z)"; });
		["vd-redo", "vd-redo2"].forEach(function (id) { $(id).title = (rl ? "Redo " + rl.toLowerCase() : "Redo") + " (Ctrl+Shift+Z)"; });
		$("vd-cutrange").disabled = !marksOk(); $("vd-clearmarks").disabled = !(VE.P.marks && (VE.P.marks.in != null || VE.P.marks.out != null));
		var nm = $("vd-name"); if (document.activeElement !== nm) nm.value = VE.P.name;
		$("vd-sep").disabled = !VE.selected().some(function (c) { return c.type === "video" && VE.hasSound(c); });
		$("vd-status").textContent = VE.P.clips.length + " clip" + (VE.P.clips.length === 1 ? "" : "s") + " · " + VE.P.w + "×" + VE.P.h + " · " + VE.P.fps + " fps" + (VE.lastLabel ? " · " + VE.lastLabel : "");
	}
	$("vd-name").addEventListener("change", function () { VE.P.name = this.value.trim() || "Untitled video"; VE.commit("Rename"); });
	VE.on("saved", function () { $("vd-saved").textContent = proj.h || (cloud && cloud.linked(vdoc)) ? "" : "Saved in this browser"; });   // kept in a file: the status next to AutoSave says so
	VE.on("saveError", function () { $("vd-saved").textContent = "Could not save in this browser"; });

	/* ---------- sound clean-up ---------- */
	function loadDenoise() {
		if (window.MESDenoise) return Promise.resolve(window.MESDenoise);
		return new Promise(function (res) {
			var s = document.createElement("script"); s.src = "/main_js/denoise.js?v=2"; s.onload = function () { res(window.MESDenoise || null); }; s.onerror = function () { res(null); }; document.head.appendChild(s);
		});
	}
	var cleaning = false, dnAbort = null, dnStoreErr = null;
	// one clip: the fully cleaned sound is kept (c.clean.full) so a new strength later is instant; the sound the export plays =
	// cleaned + a little of the original mixed back (V.dnBlend: 100% = none, 50% = the noise 20 dB down, 0% = the original).
	// Long clips go through in 5-minute pieces (V.dnPieces): only one piece of the original is in memory at a time, the AI model never sees
	// an hour at once, and the result is stored in pieces too (VE.cleanStore). Identical channels are kept once.
	function blockMs(x, i0, i1, out) { var blk = 2400; for (var i = i0; i < i1; i += blk) { var e = 0, je = Math.min(i1, i + blk); for (var j = i; j < je; j++) e += x[j] * x[j]; if (je > i) out.push(e / (je - i)); } }
	function floorDb(arr) { if (!arr.length) return NaN; var s2 = arr.slice().sort(function (a, b) { return a - b; }); var v = s2[Math.floor(s2.length * 0.1)]; return v > 0 ? 10 * Math.log10(v) : -120; }
	async function cleanClip(c, strength, D, stEl, onFrac, signal, meas) {
		var m = VE.media(c.media); if (!m) return false;
		var a = c.clean && c.clean.full ? c.clean.a : Math.max(0, c.in - (c.xin || 0) * (c.speed || 1) - 0.25), b = c.clean && c.clean.full ? c.clean.b : Math.min(m.dur, c.out + 0.25);
		if (c.clean && c.clean.full && (a > c.in - (c.xin || 0) * (c.speed || 1) + 0.01 || b < c.out - 0.01)) { a = Math.max(0, c.in - (c.xin || 0) * (c.speed || 1) - 0.25); b = Math.min(m.dur, c.out + 0.25); }
		var wetKey = c.clean && c.clean.full && c.clean.a === a && c.clean.b === b ? c.clean.full : null, wet = wetKey ? await VE.cleanPcm(wetKey) : null;
		var RATE = 48000, n = Math.max(1, Math.round((b - a) * RATE)), keep = UI.dnKeep || 0, mixing = strength < 0.995 || keep > 0;
		if (wet && !mixing) { c.clean = { key: wetKey, full: wetKey, a: a, b: b, model: c.clean.model, strength: strength }; return true; }   // keep 0
		var pieces = V.dnPieces(n, RATE, VE.CLEAN_PART, 3), np = pieces.length, wetOut = wet ? wet.ch : null, mixOut = null, newWet = !wet;
		function alloc(src, same) { var o = [], k; if (same) { var x = new Float32Array(n); for (k = 0; k < src.length; k++) o.push(x); } else for (k = 0; k < src.length; k++) o.push(new Float32Array(n)); return o; }
		function put(out, k, part, p) { var x = part.subarray(p.i0 - p.r0, p.i1 - p.r0); out[k].set(x.length > p.i1 - p.i0 ? x.subarray(0, p.i1 - p.i0) : x, p.i0); }
		function unshare(out) { if (out && out.length > 1 && out[1] === out[0]) for (var k = 1; k < out.length; k++) out[k] = out[0].slice(); }
		for (var j = 0; j < np; j++) {
			if (signal && signal.aborted) throw new DOMException("Cancelled", "AbortError");
			var p = pieces[j], tag = np > 1 ? " (part " + (j + 1) + " of " + np + ")" : "", base = j / np;
			stEl((newWet ? "removing noise... " : "mixing... ") + Math.round(base * 100) + "%" + tag);
			var dry = await VE.pcmRange(m, a + p.r0 / RATE, a + p.r1 / RATE, function (x) { if (onFrac) onFrac(base + 0.1 * x / np); });
			if (signal && signal.aborted) throw new DOMException("Cancelled", "AbortError");
			var wp = null;
			if (newWet) {
				var out = await D.process(dry, RATE, { model: UI.dnModel || "auto", strength: 1, signal: signal, onProgress: function (x) { var fx = x && x.progress != null ? x.progress : x, f = base + (0.1 + 0.9 * fx) / np; if (onFrac) onFrac(f); stEl("removing noise... " + Math.round(f * 100) + "%" + tag); } });
				if (!out || !out.length) throw new Error("the noise remover returned no sound");
				var same = out.length > 1 && out.every(function (x) { return x === out[0]; });
				if (!wetOut) wetOut = alloc(out, same); else if (!same) unshare(wetOut);
				for (var k = 0; k < wetOut.length; k++) if (k === 0 || wetOut[k] !== wetOut[0]) put(wetOut, k, out[k] || out[0], p);
				wp = out;
			} else wp = wetOut.map(function (w) { return w.subarray(p.r0, p.r1); });
			if (meas) blockMs(dry[0], p.i0 - p.r0, p.i1 - p.r0, meas.b);
			if (mixing) {
				if (!mixOut) mixOut = alloc(wetOut, wetOut.length > 1 && wetOut[1] === wetOut[0]); else if (wetOut.length > 1 && wetOut[1] !== wetOut[0]) unshare(mixOut);
				for (var k2 = 0; k2 < mixOut.length; k2++) if (k2 === 0 || mixOut[k2] !== mixOut[0]) { var res = V.dnKeepVoice(V.dnBlend(wp[k2] || wp[0], dry[k2] || dry[0], strength), dry[k2] || dry[0], keep, RATE); if (k2 === 0 && meas) blockMs(res, p.i0 - p.r0, p.i1 - p.r0, meas.a); put(mixOut, k2, res, p); }
			} else if (meas) blockMs(wp[0], p.i0 - p.r0, p.i1 - p.r0, meas.a);
			dry = null; wp = null;
			if (onFrac) onFrac((j + 1) / np);
		}
		async function storeCh(key, ch) {
			VE.cleanCache[key] = { start: a, rate: RATE, ch: ch };
			try { await VE.cleanStore(key, a, RATE, ch); } catch (e) { dnStoreErr = e; }   // still works until the tab is closed
		}
		if (newWet) { wetKey = V.uid("k"); stEl("saving..."); await storeCh(wetKey, wetOut); }
		var key = wetKey;
		if (mixing) { key = V.uid("k"); stEl("saving..."); await storeCh(key, mixOut); }
		c.clean = { key: key, full: wetKey, a: a, b: b, model: (newWet ? (D.lastModel || D.used || UI.dnModel || "auto") : c.clean.model), strength: strength, keep: keep || undefined };
		return true;
	}
	// what to tell people when the browser would not keep the cleaned sound
	function storeNote(e) {
		var msg = e && (e.name === "QuotaExceededError" || /quota|space|too large/i.test(e.message || "")) ? "it ran out of the storage this window allows" : (e && e.message || String(e));
		return " This browser would not keep the cleaned sound for next time (" + msg + "): it plays and exports until you close this tab. Private windows only let a page keep a little; open mes.fm/video in a normal window to have it remembered.";
	}
	// While a clean-up runs it shows everywhere: a banner over the preview (percent + Cancel + Show), a striped bar with the percent on each
	// clip being cleaned (VE.cleanBusy, drawn by timeline.js), a pill in the top bar, a badge on the Audio effects tab, the browser tab
	// (MESTabProgress), and the properties section is scrolled into view and flashes. At the end: a toast with how much quieter the
	// background got, plus Compare and Undo.
	VE.cleanBusy = {};
	var dnLastSt = "";
	function jobEls() {
		var j = $("vd-job");
		if (!j) {
			j = document.createElement("div"); j.className = "vd-job"; j.id = "vd-job"; j.setAttribute("role", "status"); j.setAttribute("aria-live", "polite"); j.hidden = true;
			j.innerHTML = '<span class="vd-job-ic" aria-hidden="true">&#128266;</span><div class="vd-job-m"><b id="vd-job-t"></b><span class="vd-job-s" id="vd-job-s"></span><div class="vd-bar"><i id="vd-job-bar"></i></div></div><button type="button" class="vd-btn vd-sm" id="vd-job-show" title="Show the clip and its Clean up settings">Show</button><button type="button" class="vd-btn vd-sm" id="vd-job-x">Cancel</button>';
			$("vd-toast").parentNode.appendChild(j);
			$("vd-job-x").onclick = function () { if (dnAbort) dnAbort.abort(); };
			$("vd-job-show").onclick = function () { var ids = Object.keys(VE.cleanBusy); if (ids.length) { VE.sel = ids; VE.emit("select"); var c = V.clip(VE.P, ids[0]); if (c && VE.tl.reveal) VE.tl.reveal(c.start); } setTimeout(flashClean, 60); };
		}
		var pill = $("vd-busyp");
		if (!pill) {
			pill = document.createElement("button"); pill.type = "button"; pill.className = "vd-busyp"; pill.id = "vd-busyp"; pill.hidden = true; pill.title = "Noise removal is running: click to see it";
			var sv = $("vd-saved"); sv.parentNode.insertBefore(pill, sv.nextSibling);
			pill.onclick = function () { $("vd-job-show").click(); };
		}
		return j;
	}
	function flashClean() {
		var tg = $("vd-tgl-right"); if (tg && tg.getAttribute("aria-pressed") === "false") tg.click();
		var st = $("vd-dn-st"), box = st && st.closest(".vd-clean"); if (!box) return;
		box.scrollIntoView({ block: "nearest", behavior: "smooth" });
		box.classList.remove("vd-flash"); void box.offsetWidth; box.classList.add("vd-flash");
	}
	function jobSet(title, sub, frac) {
		var j = jobEls(); j.hidden = false; j.classList.add("is-on");
		$("vd-job-t").textContent = title; $("vd-job-s").textContent = sub || "";
		var pc = frac == null ? null : Math.max(0, Math.min(100, Math.round(frac * 100)));
		$("vd-job-bar").style.width = (pc == null ? 0 : pc) + "%"; j.classList.toggle("is-ind", pc == null);
		var pill = $("vd-busyp"); pill.hidden = false; pill.textContent = "\u27F3 Removing noise" + (pc == null ? "" : " " + pc + "%");
		var tab = document.querySelector('#vd-rail [data-cat="afx"]'); if (tab) { tab.classList.add("is-busy"); tab.setAttribute("data-busy", pc == null ? "\u2026" : pc + "%"); }
	}
	function jobEnd() {
		var j = $("vd-job"); if (j) { j.hidden = true; j.classList.remove("is-on"); }
		var pill = $("vd-busyp"); if (pill) pill.hidden = true;
		var tab = document.querySelector('#vd-rail [data-cat="afx"]'); if (tab) { tab.classList.remove("is-busy"); tab.removeAttribute("data-busy"); }
		VE.cleanBusy = {}; document.querySelectorAll("#vd .vd-busy").forEach(function (e) { e.remove(); });
	}
	function busyClip(id, f) {
		VE.cleanBusy[id] = f; var pc = Math.round(f * 100);
		document.querySelectorAll('#vd .vd-clip[data-id="' + id + '"]').forEach(function (el) {
			var b = el.querySelector(".vd-busy");
			if (!b) { b = document.createElement("i"); b.className = "vd-busy"; b.title = "Removing background noise from this clip"; b.innerHTML = "<s></s><b></b>"; el.appendChild(b); }
			b.style.setProperty("--p", pc + "%"); b.querySelector("b").textContent = "Removing noise " + pc + "%";
		});
	}
	function clipName(c) { var m = VE.media(c.media); return m ? m.name : "this clip"; }
	function toastActs(msg, acts, ms) {
		var t = $("vd-toast"); clearTimeout(toastT); t.textContent = ""; t.hidden = false;
		var sp = document.createElement("span"); sp.textContent = msg; t.appendChild(sp);
		if (acts && acts.length) { var row = document.createElement("span"); row.className = "vd-toast-acts"; acts.forEach(function (a) { var b = document.createElement("button"); b.type = "button"; b.className = "vd-btn vd-sm" + (a.primary ? " vd-primary" : ""); b.textContent = a.label; b.onclick = function () { t.hidden = true; a.fn(); }; row.appendChild(b); }); t.appendChild(row); }
		var x = document.createElement("button"); x.type = "button"; x.className = "vd-toast-x"; x.setAttribute("aria-label", "Close"); x.innerHTML = "&times;"; x.onclick = function () { t.hidden = true; }; t.appendChild(x);
		var hold = false; t.onmouseenter = function () { hold = true; }; t.onmouseleave = function () { hold = false; };
		(function wait(left) { toastT = setTimeout(function () { if (hold) wait(1500); else t.hidden = true; }, left); })(ms || 14000);
	}
	async function denoise(list) {
		if (cleaning) { if (dnAbort) dnAbort.abort(); return; }
		var stEl = function (t) { dnLastSt = t; var e = $("vd-dn-st"); if (e) e.textContent = t; };
		var first = list[0], what = list.length > 1 ? list.length + " clips" : "\u201C" + clipName(first) + "\u201D";
		jobSet("Removing background noise from " + what, "Getting ready\u2026", null); list.forEach(function (c) { busyClip(c.id, 0); });
		setTimeout(flashClean, 80);
		var D = await loadDenoise();
		if (!D || typeof D.process !== "function") { jobEnd(); stEl("Noise removal could not load. Check your connection and try again."); toast("Noise removal could not load. Check your connection and try again.", 7000); return; }
		cleaning = true; dnAbort = new AbortController(); dnStoreErr = null; dnGoLabel();
		var strength = UI.dnStr == null ? 1 : UI.dnStr, done = 0, meas = { b: [], a: [] }, curJ = 0; var tp = tabTask("Removing noise" + (list.length > 1 ? " from " + list.length + " clips" : ""));
		var lastPaint = 0;
		function prog(frac, sub) {
			var now = Date.now(); if (now - lastPaint < 150 && frac < 1) return; lastPaint = now;
			jobSet("Removing background noise from " + what + "\u2026 " + Math.round(frac * 100) + "%", sub, frac);
		}
		try {
			if (D.load) { stEl("Loading the noise-removal model..."); jobSet("Removing background noise from " + what, "Loading the noise-removal model (first time only)\u2026", null); await D.load({ model: UI.dnModel || "auto", onProgress: function (x) { var f = x && x.progress != null ? x.progress : x; stEl("Loading the noise-removal model... " + Math.round(f * 100) + "%"); jobSet("Removing background noise from " + what, "Loading the noise-removal model\u2026 " + Math.round(f * 100) + "%", f); } }); }
			for (var j = 0; j < list.length; j++) {
				curJ = j;
				var tag = list.length > 1 ? "Clip " + (j + 1) + " of " + list.length + ": " : "";
				if (await cleanClip(list[j], strength, D, function (t) { stEl(tag + t); }, function (fx) { var f = (curJ + fx) / list.length; tp.set(f); busyClip(list[curJ].id, fx); prog(f, (list.length > 1 ? tag + clipName(list[curJ]) + " \u00B7 " : "") + "You can keep editing while it works."); }, dnAbort.signal, meas)) done++;
				busyClip(list[j].id, 1);
			}
			tp.done(); cleaning = false; dnAbort = null; jobEnd(); VE.commit("Remove noise");
			var note = dnStoreErr ? storeNote(dnStoreErr) : "";
			var fb = floorDb(meas.b), fa = floorDb(meas.a), drop = isFinite(fb) && isFinite(fa) ? fb - fa : NaN;
			var msg = "Done: noise removed from " + (list.length > 1 ? done + " clip" + (done > 1 ? "s" : "") : what) + (isFinite(drop) && drop > 0.5 ? " (background \u2212" + drop.toFixed(1) + " dB quieter)" : "") + "." + (note || "");
			stEl("Done: noise removed" + (isFinite(drop) && drop > 0.5 ? ", background " + drop.toFixed(1) + " dB quieter" : "") + "." + note);
			var acts = [{ label: "Compare before / after", primary: true, fn: function () { var c = V.clip(VE.P, first.id); if (c) VE.compareSound(c); } }, { label: "Undo", fn: function () { if (/noise/i.test(VE.hist.undoLabel() || "")) VE.undo(); } }];
			toastActs(msg, acts, note ? 20000 : 14000);
		} catch (e) {
			var aborted = e && e.name === "AbortError";
			tp.fail(aborted ? "Cancelled" : "Failed"); jobEnd();
			if (aborted) { if (done) VE.commit("Remove noise"); stEl("Cancelled." + (done ? " " + done + " clip" + (done > 1 ? "s were" : " was") + " already done." : " Nothing was changed.")); toast("Noise removal cancelled." + (done ? " " + done + " clip" + (done > 1 ? "s were" : " was") + " already done." : " Nothing was changed."), 5000); }
			else { var em = "Noise removal failed: " + (e && e.message || e) + (/memory|allocation|array buffer/i.test(e && e.message || "") ? ". The browser ran out of memory: close other tabs, or split the clip (S) and clean the parts one at a time." : ""); stEl(em); toast(em, 12000); if (window.console) console.error(e); }
		}
		cleaning = false; dnAbort = null; jobEnd(); dnGoLabel();
	}
	function dnGoLabel() { var go = $("vd-dn-go"); if (go) { go.textContent = cleaning ? "Cancel" : go.getAttribute("data-label") || go.textContent; go.classList.toggle("vd-primary", !cleaning); } }
	async function normalize(list) {
		var target = UI.lnTgt || -16, stEl = function (t) { var e = $("vd-ln-st"); if (e) e.textContent = t; }, n = 0;
		try {
			for (var j = 0; j < list.length; j++) {
				var c = list[j], m = VE.media(c.media); if (!m) continue;
				var meter = new V.LufsMeter(48000), tag = list.length > 1 ? "Clip " + (j + 1) + " of " + list.length + ": " : "";
				for (var s = c.in; s < c.out; s += 10) {
					var e2 = Math.min(c.out, s + 10), buf = await VE.clipPcm(c, s, e2), cnt = Math.round((e2 - s) * 48000);
					if (!buf || cnt <= 0) continue;
					var part = buf.ch.slice(0, 2).map(function () { return new Float32Array(cnt); }); V.mixInto(part, 0, cnt, buf, s, 1 / 48000, null); meter.push(part);
					stEl(tag + "measuring... " + Math.round((e2 - c.in) / (c.out - c.in) * 100) + "%");
				}
				var L = meter.result(); if (!isFinite(L)) { stEl(tag + "this clip is silent."); continue; }
				c.vol = V.normalizeGain(L, meter.peak, target, -1); c.lufs = target; n++;
				stEl(tag + "was " + L.toFixed(1) + " LUFS, volume now " + (V.db(c.vol) >= 0 ? "+" : "") + V.db(c.vol).toFixed(1) + " dB.");
			}
			if (n) { VE.commit("Normalize loudness"); toast(n + " clip" + (n > 1 ? "s" : "") + " set to " + target + " LUFS."); }
		} catch (e) { stEl("Could not measure: " + (e && e.message || e)); }
	}

	/* ---------- compare a clip's sound before / after its edits ---------- */
	// Original (the media's own sound) above Edited (noise removed, volume, fades, audio effects: what the export plays), on the same time and
	// level scale, plus "What was taken out" when noise is removed. Play keeps going when you switch Before / After / Taken out (B / N), so you
	// hear the exact same moment each way. The Noise removal slider tries another strength on this part only (instant: the fully cleaned sound
	// is mixed with the original), and "Apply to the whole clip" makes it the clip's sound.
	VE.compareSound = function (c) {
		var m = VE.media(c.media); if (!m || !VE.hasSound(c)) { toast("This clip has no sound to compare."); return; }
		var RATE = 48000, cl = { len: UI.cmpLen || 10, t0: 0, mode: "b", match: !!UI.cmpMatch, loop: UI.cmpLoop !== false, pos: 0, data: null, tok: 0, str: c.clean ? c.clean.strength : 0, keep: c.clean ? (c.clean.keep || 0) : (UI.dnKeep || 0), wetTok: 0 };
		var ac = null, srcs = [], gB = null, gA = null, gR = null, playAt = 0, playFrom = 0, raf = 0, help = false;
		function cs() { return c.start; } function ce() { return V.end(c); }
		function place(t) { var L = Math.min(cl.len, ce() - cs()); cl.t0 = Math.max(cs(), Math.min(ce() - L, t)); cl.t1 = cl.t0 + L; }
		function curStr() { return c.clean ? c.clean.strength : 0; }
		function curKeep() { return c.clean ? (c.clean.keep || 0) : 0; }
		place(VE.t - cl.len / 2);
		dialog('<h3>Compare the sound: before and after</h3>' +
			'<div class="vd-cmp-bar"><button type="button" class="vd-btn vd-primary" id="vd-cmp-play" title="Play / pause (Space)">&#9654; Play</button>' +
			'<span class="vd-cmp-ab" role="radiogroup" aria-label="Listen to"><button type="button" class="vd-btn" data-ab="b" role="radio" title="The clip\'s own sound, untouched">Before (original)</button><button type="button" class="vd-btn" data-ab="a" role="radio" title="What the exported video plays">After (edited)</button><button type="button" class="vd-btn vd-cmp-rbtn" data-ab="r" role="radio" title="Only what the noise removal took out (N)">Taken out</button></span>' +
			'<span class="vd-sub">B / N switch without stopping</span><span class="vd-sp"></span>' +
			'<label class="vd-cmp-ck"><input type="checkbox" id="vd-cmp-match"' + (cl.match ? " checked" : "") + '> Match levels</label><button type="button" class="vd-q" id="vd-cmp-q" aria-expanded="false" title="What do these do?">?</button><label class="vd-cmp-ck"><input type="checkbox" id="vd-cmp-loop"' + (cl.loop ? " checked" : "") + '> Loop</label>' +
			'<label class="vd-cmp-ck">Show <select id="vd-cmp-len">' + [5, 10, 30, 60].map(function (x) { return '<option value="' + x + '"' + (x === cl.len ? " selected" : "") + ">" + x + " s</option>"; }).join("") + '</select></label>' +
			'<button type="button" class="vd-btn vd-sm" id="vd-cmp-prev" title="Earlier part of the clip">&#8249; Earlier</button><button type="button" class="vd-btn vd-sm" id="vd-cmp-next" title="Later part of the clip">Later &#8250;</button></div>' +
			'<div class="vd-cmp-help" id="vd-cmp-help" hidden><p><b>Match levels</b> turns the <i>After</i> sound up or down so its average loudness equals the original\'s, both in what you hear and in the waveform. Use it to judge only the noise clean-up, without the volume change fooling your ears (louder usually sounds &ldquo;better&rdquo;). It also raises <i>Taken out</i> to the same level so you can hear it clearly. It never changes your video: unticked, you hear exactly what the export will play.</p><p><b>Taken out</b> plays only what the noise removal removed. Hiss, hum and room noise there is good. If you hear words in it, the removal is too strong: lower the strength until the words are gone.</p></div>' +
			'<div class="vd-cmp-dn" id="vd-cmp-dn"><label for="vd-cmp-str"><b>Noise removal</b></label><input type="range" id="vd-cmp-str" min="0" max="100" step="1" value="' + Math.round(cl.str * 100) + '" aria-describedby="vd-cmp-dnst"><output id="vd-cmp-strout">' + Math.round(cl.str * 100) + '%</output>' +
			'<label class="vd-cmp-ck" title="Voice sounds thin or muffled after cleaning? (Common when the person is far from the microphone.) This mixes some of the original sound back in, only while someone is talking. The quiet gaps between words stay clean.">Mix the original voice back in <select id="vd-cmp-keep">' + V.KEEP_VOICE.map(function (q) { return '<option value="' + q[0] + '"' + (cl.keep === q[0] ? " selected" : "") + ">" + q[1] + "</option>"; }).join("") + "</select></label>" +
			'<button type="button" class="vd-btn vd-sm" id="vd-cmp-strdn" title="1% less removal" aria-label="1% less removal">&minus;</button><button type="button" class="vd-btn vd-sm" id="vd-cmp-strup" title="1% more removal" aria-label="1% more removal">+</button>' +
			'<button type="button" class="vd-btn vd-sm vd-primary" id="vd-cmp-apply" disabled>Apply to the whole clip</button><button type="button" class="vd-btn vd-sm" id="vd-cmp-reset" disabled title="Back to the clip\'s current strength">Reset</button>' +
			'<span class="vd-sub" id="vd-cmp-dnst" aria-live="polite"></span></div>' +
			'<div class="vd-cmp-rows" id="vd-cmp-rows"><p class="vd-sub">Reading the sound...</p></div>' +
			'<p class="vd-sub" id="vd-cmp-note">Click or drag on a waveform to move. All waveforms use the same scale (' + (VE.tl.wave === "db" ? "dB" : "linear") + '), so a quieter background shows as a thinner band between the words. The slider tries a strength on this part only; nothing changes until you press Apply.</p>' +
			'<div class="vd-dlgact"><button type="button" class="vd-btn" id="vd-cmp-close">Close</button></div>');
		$("vd-dlg").classList.add("vd-dlg--cmp");
		dlgClose = function () { stop(); cl.tok++; cl.wetTok++; if (ac) { try { ac.close(); } catch (e) { /* ignore */ } ac = null; } UI.cmpLen = cl.len; UI.cmpMatch = cl.match; UI.cmpLoop = cl.loop; saveUI(); };
		function abBtns() { $("vd-dlg").querySelectorAll("[data-ab]").forEach(function (b) { var on = b.getAttribute("data-ab") === cl.mode; b.classList.toggle("vd-primary", on); b.setAttribute("aria-checked", on ? "true" : "false"); }); var rb = $("vd-dlg").querySelector('[data-ab="r"]'); if (rb) rb.disabled = !(cl.data && cl.data.removed); }
		abBtns();
		function dnSt(t) { var e = $("vd-cmp-dnst"); if (e) e.textContent = t; }
		function stats(ch) {
			var n = ch[0].length, blk = Math.round(RATE * 0.05), rms = [], pk = 0, e = 0;
			for (var i = 0; i < n; i += blk) { var be = 0, cnt = 0; for (var k = 0; k < ch.length; k++) { var x = ch[k]; for (var j = i, je = Math.min(n, i + blk); j < je; j++) { var v = x[j]; be += v * v; cnt++; if (v > pk) pk = v; else if (-v > pk) pk = -v; } } e += be; if (cnt) rms.push(be / cnt); }
			var sorted = rms.slice().sort(function (a, b) { return a - b; }), fl = sorted.length ? sorted[Math.floor(sorted.length * 0.1)] : 0;
			return { peak: V.db(pk), rms: V.db(Math.sqrt(e / Math.max(1, n * ch.length))), floor: V.db(Math.sqrt(fl)) };
		}
		function f1(d) { return isFinite(d) ? d.toFixed(1) + " dB" : "silent"; }
		function slice48(cp, sa, n, nch) { var out = []; for (var k = 0; k < nch; k++) out.push(new Float32Array(n)); V.mixInto(out, 0, n, cp, sa, 1 / RATE, null); return out; }
		async function load() {
			var tok = ++cl.tok; cl.wetTok++; stop(); $("vd-cmp-rows").innerHTML = '<p class="vd-sub">Reading the sound...</p>';
			try {
				var sp = c.speed || 1, sa = V.srcAt(c, cl.t0), sb = V.srcAt(c, cl.t1), n = Math.max(1, Math.round((sb - sa) * RATE));
				var orig = await VE.pcmRange(m, Math.max(0, sa), sb); if (tok !== cl.tok) return;
				var nch = orig.length, cleaned = null, wet = null;
				if (c.clean && c.clean.key) { var cp = await VE.cleanPcm(c.clean.key); if (cp) cleaned = slice48(cp, sa, n, nch); }
				if (c.clean && c.clean.full) { var wp = c.clean.full === c.clean.key ? null : await VE.cleanPcm(c.clean.full); wet = wp ? slice48(wp, sa, n, nch) : c.clean.strength >= 0.995 ? cleaned : null; }
				else if (c.clean && c.clean.strength >= 0.995) wet = cleaned;
				if (tok !== cl.tok) return;
				var gains = new Float32Array(Math.ceil(n / 480));
				for (var i = 0; i < gains.length; i++) { var t = cl.t0 + (i * 480 + 240) / RATE / sp; gains[i] = V.gainAt(VE.P, c, t) * VE.fxGainAt(c, t); }
				cl.data = { n: n, sp: sp, sa: sa, sb: sb, nch: nch, orig: orig, cleaned: cleaned, wet: wet, gains: gains };
				cl.pos = Math.max(0, Math.min(n / RATE / sp, VE.t - cl.t0));
				derive(); build(); dnButtons();
				if (cl.str > 0 && !needsOnlyStored() && !wet) makeWet();
			} catch (e) { if (tok === cl.tok) $("vd-cmp-rows").innerHTML = '<p class="vd-sub">Could not read the sound: ' + esc(e && e.message || String(e)) + "</p>"; }
		}
		// the slider is still at the clip's own strength: show exactly the stored sound (what the export plays)
		function needsOnlyStored() { return c.clean && Math.abs(cl.str - c.clean.strength) < 0.0051 && cl.keep === curKeep() && cl.data && cl.data.cleaned; }
		// the fully cleaned sound of this part (strength 100%), for trying strengths; 2 s of sound before it so the model has settled
		async function makeWet() {
			var D0 = cl.data; if (!D0 || D0.wet || D0.making) return;
			var wt = ++cl.wetTok; D0.making = true; dnSt("Loading the noise-removal model...");
			try {
				var D = await loadDenoise(); if (!D || typeof D.process !== "function") throw new Error("noise removal could not load");
				if (D.load) await D.load({ model: UI.dnModel || "auto", onProgress: function (x) { if (wt === cl.wetTok) dnSt("Loading the noise-removal model... " + Math.round((x && x.progress != null ? x.progress : x) * 100) + "%"); } });
				if (wt !== cl.wetTok) return;
				var pad = Math.min(2, D0.sa), dry = await VE.pcmRange(m, D0.sa - pad, D0.sb); if (wt !== cl.wetTok) return;
				dnSt("Removing noise from this part...");
				var out = await D.process(dry, RATE, { model: UI.dnModel || "auto", strength: 1 }); if (wt !== cl.wetTok) return;
				var off = Math.round(pad * RATE), w = [];
				for (var k = 0; k < D0.nch; k++) { var src = out[k] || out[0], a = new Float32Array(D0.n); a.set(src.subarray(off, Math.min(src.length, off + D0.n))); w.push(a); }
				D0.wet = w; D0.making = false; dnButtons(); derive(); build(); restart();
			} catch (e) { if (wt === cl.wetTok) dnSt("Could not remove noise: " + (e && e.message || e)); }
			D0.making = false;
		}
		// Before / After / Taken out from the original, the cleaned sound and the slider
		function derive() {
			var D = cl.data, n = D.n, nch = D.nch, base = D.orig, s = cl.str;
			if (needsOnlyStored()) base = D.cleaned;
			else if (s > 0 && D.wet) base = D.wet.map(function (w, k) { var o = D.orig[k] || D.orig[0]; return V.dnKeepVoice(V.dnBlend(w, o, s), o, cl.keep, RATE); });
			else if (s > 0 && D.cleaned && !c.clean) base = D.cleaned;
			var after = [];
			for (var k = 0; k < nch; k++) { var src = base[k] || base[0], dst = new Float32Array(n); for (var i = 0; i < n; i++) dst[i] = src[i] * D.gains[i / 480 | 0]; after.push(dst); }
			var removed = null;
			if (base !== D.orig) { removed = []; for (var k4 = 0; k4 < nch; k4++) { var r = new Float32Array(n), o = D.orig[k4], cc = base[k4] || base[0]; for (var j2 = 0; j2 < n; j2++) r[j2] = o[j2] - cc[j2]; removed.push(r); } }
			D.after = after; D.removed = removed; D.sB = stats(D.orig); D.sA = stats(after); D.sR = removed ? stats(removed) : null;
			var lv = function (x) { return isFinite(D.sB.rms) && isFinite(x) ? V.fromDb(Math.max(-30, Math.min(30, D.sB.rms - x))) : 1; };
			D.match = lv(D.sA.rms); D.matchR = D.sR ? lv(D.sR.rms) : 1;
			bufs = null; if (!removed && cl.mode === "r") cl.mode = "a"; abBtns();
		}
		function row(id, label, info) { return '<div class="vd-cmp-row"><div class="vd-cmp-lab"><b>' + label + '</b><span>' + info + '</span></div><div class="vd-cmp-cv"><canvas id="' + id + '"></canvas><i class="vd-cmp-ph"></i></div></div>'; }
		function build() {
			var D = cl.data; if (!D) return; var eg = D.match !== 1 && cl.match ? " (shown " + (V.db(D.match) > 0 ? "+" : "") + V.db(D.match).toFixed(1) + " dB to match)" : "";
			var trial = Math.abs(cl.str - curStr()) > 0.0051 || (cl.str > 0 && cl.keep !== curKeep());
			var h = '<div class="vd-cmp-time" id="vd-cmp-time"></div>' +
				row("vd-cmp-b", "Before: the original", "Peak " + f1(D.sB.peak) + " · average " + f1(D.sB.rms) + " · background " + f1(D.sB.floor)) +
				row("vd-cmp-a", trial ? "After: with " + Math.round(cl.str * 100) + "% removal (not applied yet)" : "After: what the export plays", "Peak " + f1(D.sA.peak) + " · average " + f1(D.sA.rms) + " · background " + f1(D.sA.floor) + eg);
			if (D.removed) h += row("vd-cmp-r", "What was taken out", "Average " + f1(D.sR.rms) + (cl.match && D.matchR !== 1 ? " (shown and played " + (V.db(D.matchR) > 0 ? "+" : "") + V.db(D.matchR).toFixed(1) + " dB louder)" : "") + ". Mostly noise is good; words here mean the clean-up is too strong.");
			var diff = D.sA.floor - D.sB.floor;
			h += '<p class="vd-cmp-sum">' + (isFinite(diff) ? "Background between the words: " + f1(D.sB.floor) + " &rarr; " + f1(D.sA.floor) + " (" + (diff <= 0 ? diff.toFixed(1) : "+" + diff.toFixed(1)) + " dB" + (cl.match ? "" : ", volume change included") + ")." : "") + "</p>";
			$("vd-cmp-rows").innerHTML = h; draw();
			$("vd-cmp-rows").querySelectorAll(".vd-cmp-cv").forEach(function (box) {
				function at(e) { var r = box.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * D.n / RATE / D.sp; }
				var down = false;
				box.addEventListener("pointerdown", function (e) { down = true; try { box.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } seekTo(at(e)); });
				box.addEventListener("pointermove", function (e) { if (down) seekTo(at(e)); });
				box.addEventListener("pointerup", function () { down = false; }); box.addEventListener("pointercancel", function () { down = false; });
			});
			marker();
		}
		function paint(cv, ch, color, color2, gain) {
			if (!cv) return;
			var box = cv.parentNode, W = Math.max(50, box.clientWidth), H = box.clientHeight || 90, dpr = Math.min(2, window.devicePixelRatio || 1);
			cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + "px"; cv.style.height = H + "px";
			var g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
			var mode = VE.tl.wave, mid = H / 2, half = H / 2 - 2, n = ch[0].length, gdb = V.db(gain || 1);
			g.font = "9px Arial, sans-serif"; g.textBaseline = "middle";
			(mode === "db" ? [0, -12, -24, -48] : [0, -6, -12]).forEach(function (d) { var y = V.waveY(d, mode) * half; g.fillStyle = d === 0 ? "rgba(248,113,113,0.3)" : "rgba(255,255,255,0.09)"; g.fillRect(0, Math.round(mid - y), W, 1); g.fillRect(0, Math.round(mid + y), W, 1); if (d < 0 && y > 8) { g.fillStyle = "rgba(255,255,255,0.45)"; g.fillText(String(d), 3, mid - y + 6); } });
			g.fillStyle = "rgba(255,255,255,0.14)"; g.fillRect(0, Math.round(mid), W, 1);
			for (var x = 0; x < W; x++) {
				var a = Math.floor(x * n / W), b = Math.max(a + 1, Math.floor((x + 1) * n / W)), mx = 0, e = 0, cnt = 0;
				for (var k = 0; k < ch.length; k++) { var xs = ch[k]; for (var j = a; j < b && j < n; j++) { var v = xs[j]; e += v * v; cnt++; if (v > mx) mx = v; else if (-v > mx) mx = -v; } }
				if (!cnt) continue;
				var ph = V.waveY(V.db(mx) + gdb, mode) * half, rh = V.waveY(V.db(Math.sqrt(e / cnt)) + gdb, mode) * half;
				if (ph > 0.3) { g.fillStyle = color; g.fillRect(x, mid - ph, 1, ph * 2); }
				if (rh > 0.3) { g.fillStyle = color2; g.fillRect(x, mid - rh, 1, rh * 2); }
			}
		}
		function draw() {
			var D = cl.data; if (!D || !D.after) return;
			paint($("vd-cmp-b"), D.orig, "rgba(147,197,253,0.6)", "#bfdbfe", 1);
			paint($("vd-cmp-a"), D.after, "rgba(110,231,183,0.62)", "#a7f3d0", cl.match ? D.match : 1);
			if (D.removed) paint($("vd-cmp-r"), D.removed, "rgba(251,191,36,0.55)", "#fde68a", cl.match ? D.matchR : 1);
		}
		function dur() { var D = cl.data; return D ? D.n / RATE / D.sp : 0; }
		function marker() {
			var D = cl.data; if (!D) return; var p = dur() ? cl.pos / dur() * 100 : 0;
			$("vd-cmp-rows").querySelectorAll(".vd-cmp-ph").forEach(function (el) { el.style.left = p + "%"; });
			var tm = $("vd-cmp-time"); if (tm) tm.textContent = V.tc(cl.t0 + cl.pos, VE.P.fps) + "   (" + V.tc(cl.t0, VE.P.fps) + " to " + V.tc(cl.t1, VE.P.fps) + ")";
		}
		var bufs = null;
		function mkBuf(ch, gain) { var b = ac.createBuffer(Math.max(1, ch.length), ch[0].length, RATE); for (var k = 0; k < ch.length; k++) { var d = b.getChannelData(k), s = ch[k]; if (gain === 1) d.set(s); else for (var j = 0; j < s.length; j++) d[j] = s[j] * gain; } return b; }
		function lvl(md) { return cl.mode === md ? 1 : 0; }
		function play() {
			var D = cl.data; if (!D || !D.after) return;
			if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { toast("This browser cannot play sound here."); return; } }
			if (ac.state === "suspended") ac.resume();
			if (!bufs || bufs.match !== cl.match) bufs = { b: mkBuf(D.orig, 1), a: mkBuf(D.after, cl.match ? D.match : 1), r: D.removed ? mkBuf(D.removed, cl.match ? D.matchR : 1) : null, match: cl.match };
			stop(true); if (cl.pos >= dur() - 0.02) cl.pos = 0;
			gB = ac.createGain(); gA = ac.createGain(); gR = ac.createGain(); gB.gain.value = lvl("b"); gA.gain.value = lvl("a"); gR.gain.value = lvl("r");
			[gB, gA, gR].forEach(function (g) { g.connect(ac.destination); });
			var when = ac.currentTime + 0.03, off = cl.pos * D.sp;
			[[bufs.b, gB], [bufs.a, gA], [bufs.r, gR]].forEach(function (q) { if (!q[0]) return; var s = ac.createBufferSource(); s.buffer = q[0]; s.playbackRate.value = D.sp; s.connect(q[1]); s.start(when, off); srcs.push(s); });
			srcs[0].onended = function () { if (!srcs.length) return; if (cl.loop) { cl.pos = 0; play(); } else { stop(); cl.pos = dur(); marker(); } };
			playAt = when; playFrom = cl.pos; $("vd-cmp-play").innerHTML = "&#10074;&#10074; Pause";
			cancelAnimationFrame(raf); (function tick() { if (!srcs.length) return; cl.pos = Math.max(0, Math.min(dur(), playFrom + (ac.currentTime - playAt))); marker(); raf = requestAnimationFrame(tick); })();
		}
		function stop(keep) {
			cancelAnimationFrame(raf); var list = srcs; srcs = [];
			list.forEach(function (s) { s.onended = null; try { s.stop(); } catch (e) { /* ignore */ } });
			if (!keep) { var b = $("vd-cmp-play"); if (b) b.innerHTML = "&#9654; Play"; }
		}
		function restart() { if (srcs.length) play(); }
		function seekTo(t) { cl.pos = t; marker(); if (srcs.length) play(); }
		function setMode(md) {
			if (md === "r" && !(cl.data && cl.data.removed)) return;
			cl.mode = md; abBtns(); if (gB && ac) { var now = ac.currentTime; gB.gain.setTargetAtTime(lvl("b"), now, 0.01); gA.gain.setTargetAtTime(lvl("a"), now, 0.01); gR.gain.setTargetAtTime(lvl("r"), now, 0.01); }
		}
		// strength slider: tries a strength on this part right away; Apply makes it the whole clip's sound
		var strT = 0;
		function dnButtons() {
			var trial = Math.abs(cl.str - curStr()) > 0.0051 || (cl.str > 0 && cl.keep !== curKeep()), ap = $("vd-cmp-apply");
			$("vd-cmp-strout").textContent = Math.round(cl.str * 100) + "%"; $("vd-cmp-str").value = Math.round(cl.str * 100);
			ap.disabled = !trial || applying; $("vd-cmp-reset").disabled = !trial || applying;
			ap.textContent = cl.str <= 0 && c.clean ? "Use the original sound for the whole clip" : "Apply " + Math.round(cl.str * 100) + "% to the whole clip";
			if (!applying && !(cl.data && cl.data.making)) dnSt(!c.clean && cl.str <= 0 ? "No noise removal on this clip yet: move the slider to try it on this part." : trial ? "Trying " + Math.round(cl.str * 100) + "% on this part (the clip has " + Math.round(curStr() * 100) + "%)." : "The clip has " + Math.round(curStr() * 100) + "% noise removal.");
		}
		function setStr(v) {
			cl.str = V.clamp(Math.round(v) / 100, 0, 1); dnButtons();
			clearTimeout(strT); strT = setTimeout(function () {
				var D = cl.data; if (!D) return;
				if (cl.str > 0 && !D.wet && !needsOnlyStored()) { makeWet(); return; }
				derive(); build(); restart();
			}, 60);
		}
		var applying = false;
		async function applyStr() {
			if (applying) return; applying = true; dnButtons(); var s = cl.str, tp = tabTask("Removing noise"); UI.dnKeep = cl.keep; saveUI();
			try {
				if (s <= 0) { c.clean = null; VE.commit("Use the original sound"); toast("This clip plays its original sound again."); }
				else {
					var D = await loadDenoise(); if (!D || typeof D.process !== "function") throw new Error("noise removal could not load");
					if (D.load) await D.load({ model: UI.dnModel || "auto", onProgress: function (x) { dnSt("Loading the noise-removal model... " + Math.round((x && x.progress != null ? x.progress : x) * 100) + "%"); } });
					dnStoreErr = null; await cleanClip(c, s, D, function (t) { dnSt("Whole clip: " + t); }, function (fx) { tp.set(fx); });
					tp.done(); VE.commit("Noise removal " + Math.round(s * 100) + "%"); toast(Math.round(s * 100) + "% noise removal applied to the whole clip." + (dnStoreErr ? storeNote(dnStoreErr) : ""));
				}
				applying = false; var keepPos = cl.pos; await load(); cl.pos = keepPos; marker();
			} catch (e) { tp.fail("Failed"); dnSt("Could not apply: " + (e && e.message || e)); applying = false; dnButtons(); }
		}
		$("vd-cmp-str").addEventListener("input", function () { setStr(+this.value); });
		$("vd-cmp-keep").addEventListener("change", function () { cl.keep = +this.value || 0; setStr(Math.round(cl.str * 100)); });
		$("vd-cmp-strdn").onclick = function () { setStr(Math.round(cl.str * 100) - 1); };
		$("vd-cmp-strup").onclick = function () { setStr(Math.round(cl.str * 100) + 1); };
		$("vd-cmp-reset").onclick = function () { setStr(Math.round(curStr() * 100)); };
		$("vd-cmp-apply").onclick = applyStr;
		$("vd-cmp-q").onclick = function () { help = !help; $("vd-cmp-help").hidden = !help; this.setAttribute("aria-expanded", help ? "true" : "false"); };
		$("vd-cmp-play").onclick = function () { if (srcs.length) stop(); else play(); };
		$("vd-dlg").querySelectorAll("[data-ab]").forEach(function (b) { b.onclick = function () { setMode(b.getAttribute("data-ab")); }; });
		$("vd-cmp-match").onchange = function () { cl.match = this.checked; if (cl.data) { bufs = null; build(); restart(); } };
		$("vd-cmp-loop").onchange = function () { cl.loop = this.checked; };
		$("vd-cmp-len").onchange = function () { cl.len = +this.value; place(cl.t0 + cl.pos - cl.len / 2); load(); };
		$("vd-cmp-prev").onclick = function () { place(cl.t0 - (cl.t1 - cl.t0)); load(); };
		$("vd-cmp-next").onclick = function () { place(cl.t1); load(); };
		$("vd-cmp-close").onclick = closeDialog;
		$("vd-dlg").addEventListener("keydown", function (e) {
			if (e.target.tagName === "SELECT" || (e.target.tagName === "INPUT" && e.target.type !== "range" && e.target.type !== "checkbox")) return;
			if (e.key === " ") { e.preventDefault(); e.stopPropagation(); $("vd-cmp-play").click(); }
			else if (e.key === "b" || e.key === "B") { e.preventDefault(); e.stopPropagation(); setMode(cl.mode === "b" ? "a" : "b"); }
			else if (e.key === "n" || e.key === "N") { e.preventDefault(); e.stopPropagation(); setMode(cl.mode === "r" ? "a" : "r"); }
		});
		var ro = window.ResizeObserver ? new ResizeObserver(function () { draw(); }) : null; if (ro) ro.observe($("vd-cmp-rows"));
		var prevClose = dlgClose; dlgClose = function () { if (ro) ro.disconnect(); prevClose(); };
		dnButtons(); load();
	};

	/* ---------- export dialog ---------- */
	function tabTask(label) { return window.MESTabProgress ? window.MESTabProgress.task(label) : { set: function () {}, label: function () {}, done: function () {}, fail: function () {}, stop: function () {} }; }
	var exporting = null;
	/* ---------- hand the finished MP4 to the Video Compressor (same IndexedDB "mes-handoff" as the photo tools) ----------
	 * A file written to disk is passed as its file handle (nothing is copied, even for a 6 GB video); a file made in memory is passed as the blob.
	 * The tab is opened inside the Export click (pop-up blockers allow that) and waits until the export is done. */
	function waitTab(name) {
		var w = null; try { w = window.open("about:blank", "_blank"); } catch (e) { /* blocked */ }
		if (!w) return null;
		try { w.document.title = "Waiting for the export..."; w.document.body.style.cssText = "font:16px Arial,sans-serif;background:#11151c;color:#e2e8f0;padding:2em;line-height:1.5"; w.document.body.innerHTML = "<h2>MES Video Compressor</h2><p>Waiting for the MES Video Editor to finish exporting <b></b>.</p><p>Keep this tab open: the video opens here by itself when it is done.</p>"; w.document.querySelector("b").textContent = name; } catch (e) { /* ignore */ }
		return w;
	}
	// a picture clip's file to MES 3D Photo & Parallax (/parallax): it opens there as a card; its MP4 comes back with "Send to Video Editor"
	async function sendToParallax(m) {
		var tab = null; try { tab = window.open("about:blank", "_blank"); } catch (e) { tab = null; }
		try {
			var blob = m.file || (await VE.mediaStored(m.id) || {}).file; if (!blob) throw new Error("the picture is not in this browser any more");
			var id = Date.now().toString(36) + Math.random().toString(36).slice(2, 10), db = await handoffDb();
			await new Promise(function (res, rej) { var t = db.transaction("h", "readwrite"); t.objectStore("h").put({ t: Date.now(), files: [{ name: m.name || "picture.png", type: blob.type || "image/png", blob: blob }] }, id); t.oncomplete = res; t.onerror = function () { rej(t.error); }; });
			db.close();
			var url = "/parallax?handoff=" + encodeURIComponent(id);
			if (tab && !tab.closed) tab.location.href = url; else location.href = url;
		} catch (e) { if (tab) { try { tab.close(); } catch (x) { /* ignore */ } } toast("Could not open the picture in 3D Photo & Parallax: " + (e && e.message || e)); }
	}
	function handoffDb() { return new Promise(function (res, rej) { var r = indexedDB.open("mes-handoff", 1); r.onupgradeneeded = function () { r.result.createObjectStore("h"); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
	async function sendToCompressor(handle, blob, name, tab) {
		if (!tab) { try { tab = window.open("about:blank", "_blank"); } catch (e) { tab = null; } }
		try {
			var id = Date.now().toString(36) + Math.random().toString(36).slice(2, 10), item = handle ? { name: name, type: "video/mp4", handle: handle } : { name: name, type: "video/mp4", blob: blob };
			var db = await handoffDb();
			await new Promise(function (res, rej) { var t = db.transaction("h", "readwrite"), st = t.objectStore("h"), cur = st.openCursor(); cur.onsuccess = function () { var c = cur.result; if (!c) return; if (!c.value || Date.now() - c.value.t > 3600e3) c.delete(); c.continue(); }; st.put({ t: Date.now(), files: [item] }, id); t.oncomplete = res; t.onerror = function () { rej(t.error); }; });
			db.close();
			var url = "/compress-video?handoff=" + encodeURIComponent(id);
			if (tab && !tab.closed) tab.location.href = url;
			else toast("Your browser blocked the new tab: press “Make it smaller in the Video Compressor” to open it.", 7000);
		} catch (e) { if (tab) { try { tab.close(); } catch (x) { /* ignore */ } } toast("Could not hand the video over: " + (e && e.message || e)); }
	}
	function openExport() {
		var p = VE.P, d = V.duration(p);
		if (!d) { toast("The timeline is empty: add a clip first."); return; }
		if (!window.VideoEncoder) { toast("This browser cannot export video. Use Chrome, Edge or Brave on a computer."); return; }
		P.pause();
		var mk = p.marks || {}, hasMarks = marksOk();
		var sizes = V.EXPORT_SIZES.map(function (s) { var z = V.exportSize(p, s[0]); return '<option value="' + s[0] + '"' + ((UI.exSize || "project") === s[0] ? " selected" : "") + ">" + s[1] + " · " + z.w + "×" + z.h + "</option>"; }).join("");
		var h = '<h3>Export MP4</h3><div class="vd-grid"><label class="vd-f"><span>Size</span><select id="vd-x-size">' + sizes + '</select></label><label class="vd-f"><span>Frame rate</span><select id="vd-x-fps">' + [p.fps].concat([24, 25, 30, 60].filter(function (f) { return Math.abs(f - p.fps) > 0.01; })).map(function (f, k) { return '<option value="' + f + '">' + f + " fps" + (k ? "" : " (project)") + "</option>"; }).join("") + '</select></label>' +
			'<label class="vd-f"><span>Quality</span><select id="vd-x-q"><option value="high">High (bigger file)</option><option value="balanced">Balanced</option><option value="small">Smaller file</option></select></label>' +
			'<label class="vd-f"><span>What</span><select id="vd-x-range"><option value="all">The whole video (' + V.tc(d, p.fps) + ')</option>' + (hasMarks ? '<option value="marks">Only the marked part (' + V.tc(mk.out - mk.in, p.fps) + ")</option>" : "") + "</select></label></div>" +
			'<label class="vd-f vd-wide"><span>File name</span><input type="text" id="vd-x-name" value="' + esc((p.name || "video").replace(/[\\/:*?"<>|]+/g, "-")) + '.mp4"></label>' +
			(window.showSaveFilePicker ? '<div class="vd-checks"><label><input type="checkbox" id="vd-x-disk"' + (UI.exDisk !== false ? " checked" : "") + "> Write it straight to a file I choose (best for long videos)</label></div>" : '<p class="vd-sub">The MP4 is made in memory and downloaded at the end.' + (navigator.brave ? " Brave can write straight to disk if you turn on brave://flags/#file-system-access-api." : "") + "</p>") +
			'<div class="vd-checks"><label title="A tab opens now and waits; when the export is done the MP4 opens in the MES Video Compressor (constant quality, usually much smaller). Nothing is uploaded."><input type="checkbox" id="vd-x-cmp"' + (UI.exCmp ? " checked" : "") + '> Then make it smaller in the Video Compressor</label><label title="While it exports, the browser tab shows the percent done and the time left. Remembered for every MES tool."><input type="checkbox" class="mes-tp-ck"' + (!window.MESTabProgress || window.MESTabProgress.enabled() ? " checked" : "") + '> Show progress in the browser tab</label></div>' + '<p class="vd-sub" id="vd-x-est"></p><div class="vd-xprog" id="vd-x-prog" hidden><div class="vd-bar"><i id="vd-x-bar"></i></div><p id="vd-x-txt" aria-live="polite"></p></div>' +
			'<div class="vd-row vd-end"><button type="button" class="vd-btn" id="vd-x-cancel">Close</button><button type="button" class="vd-btn vd-primary" id="vd-x-go">Export</button></div>';
		dialog(h);
		$("vd-x-q").value = UI.exQ || "balanced";
		function est() { var z = V.exportSize(p, $("vd-x-size").value), f = +$("vd-x-fps").value, len = $("vd-x-range").value === "marks" ? mk.out - mk.in : d, br = V.bitrate(z.w, z.h, f, $("vd-x-q").value) + 192000; $("vd-x-est").textContent = "About " + C.formatBytes(br * len / 8) + " (" + (br / 1e6).toFixed(1) + " Mbit/s)."; }
		["vd-x-size", "vd-x-fps", "vd-x-q", "vd-x-range"].forEach(function (id) { $(id).onchange = est; }); est();
		$("vd-x-cancel").onclick = function () { if (exporting) { exporting.cancel = true; return; } closeDialog(); };
		$("vd-x-go").onclick = async function () {
			var size = $("vd-x-size").value, z = V.exportSize(p, size), fps = +$("vd-x-fps").value, q = $("vd-x-q").value, range = $("vd-x-range").value, name = ($("vd-x-name").value || "video.mp4").replace(/[\\/:*?"<>|]+/g, "-"); if (!/\.mp4$/i.test(name)) name += ".mp4";
			var disk = $("vd-x-disk") && $("vd-x-disk").checked, wantCmp = $("vd-x-cmp").checked; UI.exSize = size; UI.exQ = q; UI.exDisk = disk; UI.exCmp = wantCmp; saveUI();
			var handle = null;
			if (disk) { try { handle = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: "MP4 video", accept: { "video/mp4": [".mp4"] } }] }); } catch (e) { return; } }
			var cmpTab = wantCmp ? waitTab(name) : null;
			var go = $("vd-x-go"); go.disabled = true; $("vd-x-cancel").textContent = "Cancel"; $("vd-x-prog").hidden = false;
			exporting = { cancel: false }; var tp = tabTask("Exporting " + name);
			try {
				var res = await VE.exportVideo({ w: z.w, h: z.h, fps: fps, quality: q, a: range === "marks" ? mk.in : 0, b: range === "marks" ? mk.out : d, handle: handle,
					cancelled: function () { return exporting && exporting.cancel; },
					onProgress: function (f, txt) { tp.set(f); $("vd-x-bar").style.width = Math.round(f * 100) + "%"; $("vd-x-txt").textContent = Math.round(f * 100) + "% · " + txt; } });
				var url = res.blob ? URL.createObjectURL(res.blob) : null;
				$("vd-x-txt").innerHTML = "<b>Done</b>: " + esc(name) + ", " + C.formatBytes(res.size) + " in " + V.short(res.secs).replace(/\.\d$/, "") + (res.sound ? "" : " (without sound)") + "." + (url ? ' <a class="vd-btn vd-primary" href="' + url + '" download="' + esc(name) + '">Download</a>' : " Saved where you chose.");
				$("vd-x-bar").style.width = "100%"; tp.done(C.formatBytes(res.size));
				var cb = document.createElement("button"); cb.type = "button"; cb.className = "vd-btn vd-sm"; cb.textContent = "Make it smaller in the Video Compressor \u2197"; cb.title = "Opens the MES Video Compressor in a new tab with this MP4 already added";
				cb.onclick = function () { sendToCompressor(handle, res.blob, name, null); }; $("vd-x-txt").appendChild(document.createTextNode(" ")); $("vd-x-txt").appendChild(cb);
				if (cmpTab) { sendToCompressor(handle, res.blob, name, cmpTab); cmpTab = null; } else if (wantCmp) toast("Your browser blocked the Video Compressor tab: press \u201cMake it smaller in the Video Compressor\u201d.", 8000);
				if (url) { var v = document.createElement("video"); v.controls = true; v.src = url; v.className = "vd-xvid"; $("vd-x-prog").appendChild(v); }
			} catch (e) { tp.fail(/Cancelled/.test(e.message) ? "Cancelled" : "Failed"); $("vd-x-txt").textContent = /Cancelled/.test(e.message) ? "Export cancelled." : "Export failed: " + e.message; if (window.console) console.error(e); if (cmpTab) { try { cmpTab.close(); } catch (x) { /* ignore */ } } }
			exporting = null; go.disabled = false; $("vd-x-cancel").textContent = "Close";
		};
	}
	var dlgClose = null;
	function dialog(h) { if (dlgClose) { var f0 = dlgClose; dlgClose = null; f0(); } $("vd-dlg").className = "vd-dlg"; $("vd-dlg").innerHTML = h; $("vd-modal").hidden = false; setTimeout(function () { var f = $("vd-dlg").querySelector(matchMedia("(pointer: coarse)").matches ? "button" : "select, input, button"); if (f) f.focus(); }, 30); }
	function closeDialog() { if (exporting) return; $("vd-modal").hidden = true; if (dlgClose) { var f0 = dlgClose; dlgClose = null; f0(); } }
	$("vd-modal").addEventListener("click", function (e) { if (e.target === this) closeDialog(); });
	$("vd-export").onclick = openExport;

	/* ---------- arrow keys after clicking the preview: move the selected picture / title (1 video pixel, Shift = 10) ---------- */
	VE.kbFocus = "tl";
	// a click on the preview or the timeline takes the keyboard away from a text box (else Ctrl+Z / arrows went to that box)
	document.addEventListener("pointerdown", function (e) {
		if (!app.contains(e.target)) return; var pv = !!e.target.closest("#vd-canvas"); VE.kbFocus = pv ? "pv" : "tl";
		var ae = document.activeElement; if ((pv || e.target.closest("#vd-tlscroll")) && ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && ae !== e.target) ae.blur();
	}, true);
	var nudgeT = 0;
	VE.flushPending = function () { if (nudgeT) { clearTimeout(nudgeT); nudgeT = 0; VE.commit("Nudge"); } };
	function nudgeTargets() { return VE.selected().filter(function (c) { var tr = V.track(VE.P, c.track); return c.type !== "audio" && !(tr && tr.lock) && V.active(c, VE.t); }); }
	VE.nudge = function (dx, dy) {
		var list = nudgeTargets(); if (!list.length) return false;
		var tol = 0.5 / VE.P.fps, blocked = false;
		list.forEach(function (c) {
			var rel = VE.t - c.start; if (c.anims && V.animRunning && V.animRunning(c, rel, tol)) { blocked = true; return; }
			var pos = V.posAt(c, VE.t);
			if (dx) V.setPropAt(c, rel, "x", Math.round((pos.x + dx / VE.P.w) * 10000) / 10000, tol);
			if (dy) V.setPropAt(c, rel, "y", Math.round((pos.y + dy / VE.P.h) * 10000) / 10000, tol);
		});
		if (blocked) toast("The playhead is inside an animation: move it to the animation's start or end to move the clip there.");
		VE.emit("live"); VE.preview.draw();
		clearTimeout(nudgeT); nudgeT = setTimeout(function () { nudgeT = 0; VE.commit("Nudge"); }, 450);   // one undo step for a burst of presses
		return true;
	};

	/* ---------- your own keyboard shortcuts (Keys > Change keys); saved in localStorage mes-video-editor:keys ---------- */
	var KACT = [
		["play", "Play / pause", "Playback", ["Space"]], ["pause", "Stop", "Playback", ["K"]],
		["fwd", "Play forward (again: 2×, 4×)", "Playback", ["L"]], ["rev", "Play backwards (again: 2×, 4×)", "Playback", ["J"]],
		["secBack", "One second back", "Playback", ["Z"]], ["secFwd", "One second forward", "Playback", ["X"]],
		["frameBack", "One frame back", "Playback", [","]], ["frameFwd", "One frame forward", "Playback", ["V", "."]],
		["slower", "Speed 0.05× slower", "Preview speed", ["["]], ["faster", "Speed 0.05× faster", "Preview speed", ["]"]],
		["speed1", "Speed 1× (press again: back)", "Preview speed", ["Y", "U"]], ["speed2", "Speed 2× (press again: back)", "Preview speed", ["P"]],
		["secPrev", "Previous section", "Playback", ["{"]], ["secNext", "Next section", "Playback", ["}"]],
		["prevSpeed", "Back to the previous speed", "Preview speed", []], ["captions", "Show / hide the captions (like YouTube)", "View", ["C"]], ["keys", "Show / hide this list of keys", "View", ["?"]],
		["presetDown", "Previous speed in the list", "Preview speed", ["<"]], ["presetUp", "Next speed in the list", "Preview speed", [">"]],
		["split", "Split the selected clips at the playhead (nothing selected: every layer)", "Editing", ["S", "Shift+T"]], ["splitAll", "Split all layers at the playhead", "Editing", ["Shift+S"]], ["markIn", "Mark in", "Editing", ["I"]], ["markOut", "Mark out", "Editing", ["O"]], ["secAdd", "Start a section at the playhead", "Editing", ["M"]], ["playOnly", "Play only a part (again: everything)", "Playback", ["Q"]],
		["title", "Add a title", "Editing", ["T"]], ["narrate", "Narration pane", "Editing", ["N"]], ["record", "Record narration (again: stop)", "Editing", ["R"]],
		["fill", "Preview fills the window", "View", ["F"]], ["fullscreen", "Preview full screen", "View", ["Shift+F"]], ["win", "Whole editor fills the window", "View", ["W"]],
		["guides", "Safe-area guides", "View", ["G"]], ["hand", "Hand tool (move the preview)", "View", ["H"]], ["bar", "Size of the bars", "View", ["B"]],
		["zoomIn", "Zoom the timeline in", "View", ["=", "+"]], ["zoomOut", "Zoom the timeline out", "View", ["-", "_"]]
	];
	var KRUN = {
		play: function (e) { if (e.repeat) return; if (e.key === " " && P.hover && !P.playing) P.spaceDown(); else P.toggle(); },
		pause: function () { P.pause(); },
		fwd: function () { if (P.playing && !P.rev) P.play(Math.min(8, P.rate * 2)); else P.play(1); },
		rev: function () { if (P.playing && P.rev) P.reverse(Math.min(8, P.rate * 2)); else P.reverse(1); },
		secBack: function () { VE.stepFrame(-1, true); }, secFwd: function () { VE.stepFrame(1, true); },
		frameBack: function () { VE.stepFrame(-1); }, frameFwd: function () { VE.stepFrame(1); },
		slower: function () { P.nudgeSpeed(-1); }, faster: function () { P.nudgeSpeed(1); },
		speed1: function () { VE.speedKey(1); }, speed2: function () { VE.speedKey(2); }, prevSpeed: function () { VE.prevSpeed(); }, captions: function () { VE.toggleCaps(); }, keys: function () { VE.toggleKeys(); },
		presetDown: function () { P.stepSpeed(-1); }, presetUp: function () { P.stepSpeed(1); },
		split: function (e) { if (!e.repeat) VE.split(); }, splitAll: function (e) { if (!e.repeat) VE.splitAll(); }, markIn: function () { mark("in"); }, markOut: function () { mark("out"); }, secAdd: function (e) { if (!e.repeat) VE.addSectionHere(); }, playOnly: function (e) { if (!e.repeat) VE.playOnly(); }, secPrev: function () { VE.goSection(-1); }, secNext: function () { VE.goSection(1); },
		title: function () { VE.addTitle(); }, narrate: function () { openNarrate(); }, record: function () { VE.recToggle(); },
		fill: function () { setPv(!app.classList.contains("vd-pvfill")); }, fullscreen: function () { $("vd-fs").click(); }, win: function () { setWin(!UI.win); },
		guides: function () { $("vd-vzguide").click(); }, hand: function () { P.setHand(!P.hand); }, bar: function () { VE.cycleBar(); },
		zoomIn: function () { VE.tl.zoom(VE.pps * 1.5); }, zoomOut: function () { VE.tl.zoom(VE.pps / 1.5); }
	};
	var KFIXED = /^(Escape|Tab|Enter|Backspace|Delete|Home|End|PageUp|PageDown|ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Shift|Control|Alt|Meta|CapsLock|ContextMenu|Dead|Unidentified|Process)$/;
	var kCustom = {}; try { kCustom = JSON.parse(localStorage.getItem("mes-video-editor:keys") || "{}") || {}; } catch (x) { kCustom = {}; }
	function kSave() { try { if (Object.keys(kCustom).length) localStorage.setItem("mes-video-editor:keys", JSON.stringify(kCustom)); else localStorage.removeItem("mes-video-editor:keys"); } catch (x) { /* ignore */ } }
	function kDef(a) { for (var i = 0; i < KACT.length; i++) if (KACT[i][0] === a) return KACT[i]; return null; }
	function kKeys(a) { return kCustom[a] ? kCustom[a].slice() : kDef(a)[3].slice(); }
	function kChanged(a) { return !!kCustom[a] && kCustom[a].join("|") !== kDef(a)[3].join("|"); }
	function kSet(a, list) { if (list.join("|") === kDef(a)[3].join("|")) delete kCustom[a]; else kCustom[a] = list; }
	// a key the visitor chose wins over the same key as a default (new defaults may come later)
	function kMap() { var m = {}; [false, true].forEach(function (own) { KACT.forEach(function (d) { if (!!kCustom[d[0]] === own) kKeys(d[0]).forEach(function (k) { m[k] = d[0]; }); }); }); return m; }
	function keyOf(a) { return kKeys(a).filter(function (k) { return kMap()[k] === a; }).map(function (k) { return k.replace("Shift+", "\u21e7"); })[0] || ""; }
	// the Split buttons show the keys they really have (also after Change keys)
	function kButtons() {
		var app2 = !!window.MESDesk, T = { split: "Split the selected clips at the playhead; with nothing selected, every layer", splitAll: "Split all layers at the playhead" };
		[["vd-split", "split"], ["vd-split2", "split"], ["vd-splitall", "splitAll"], ["vd-splitall2", "splitAll"]].forEach(function (x) {
			var b = $(x[0]), ks = kKeys(x[1]).filter(function (k) { return kMap()[k] === x[1]; }).map(kLabel); if (!b) return;
			if (app2) ks.push((mac ? "Cmd" : "Ctrl") + (x[1] === "split" ? " + T" : " + Shift + T"));
			b.title = T[x[1]] + (ks.length ? " (" + ks.join(" or ") + ")" : ""); b.querySelector("kbd").textContent = keyOf(x[1]);
		});
	}
	var kDefaults = {}; KACT.forEach(function (d) { d[3].forEach(function (k) { kDefaults[k] = 1; }); });
	// a pressed key as a name: letters upper case with "Shift+" when Shift is held, "Space", other keys as the browser names them
	function kName(e) { var k = e.key; if (k === " " || k === "Spacebar") return "Space"; if (/^[a-z]$/i.test(k)) return (e.shiftKey ? "Shift+" : "") + k.toUpperCase(); return k; }
	function kLabel(k) { return k === "Space" ? "Space" : k.replace("Shift+", "Shift + "); }
	// called by the keyboard handler: true when the key belonged to a shortcut (done, or a default key you moved elsewhere)
	VE.runShortcut = function (e) {
		var n = kName(e), m = kMap(), plain = /^Shift\+/.test(n) ? n.slice(6) : null, a = m[n] || (plain && m[plain]);   // Shift + a letter does what the letter does unless it has its own shortcut
		if (a) { e.preventDefault(); KRUN[a](e); return true; }
		return !!(kDefaults[n] || (plain && kDefaults[plain]));
	};
	function kHelpRows() {
		kButtons();
		var el = $("vd-keysdyn"); if (!el) return;
		el.innerHTML = KACT.map(function (d) { var ks = kKeys(d[0]); return "<dt>" + (ks.length ? ks.map(function (k) { return esc(kLabel(k)); }).join(" or ") : "<i>none</i>") + "</dt><dd>" + esc(d[1]) + "</dd>"; }).join("");
	}
	kHelpRows();
	function openKeys() {
		var wait = null, note = "", q = "";
		function row(d) {
			var a = d[0], ks = kKeys(a);
			return '<div class="vd-krow' + (kChanged(a) ? " is-chg" : "") + '" data-a="' + a + '"><span class="vd-kname">' + esc(d[1]) + '</span><span class="vd-kkeys">' +
				ks.map(function (k, i) { var w = wait && wait.a === a && wait.i === i; return '<span class="vd-kchip' + (w ? " is-wait" : "") + '"><button type="button" class="vd-kset" data-i="' + i + '" title="Click, then press the new key">' + (w ? "Press a key…" : "<kbd>" + esc(kLabel(k)) + "</kbd>") + '</button><button type="button" class="vd-kdel" data-i="' + i + '" title="Remove this key" aria-label="Remove ' + esc(kLabel(k)) + '">&times;</button></span>'; }).join("") +
				(wait && wait.a === a && wait.i === -1 ? '<span class="vd-kchip is-wait"><button type="button" class="vd-kset">Press a key…</button></span>' : "") +
				'<button type="button" class="vd-kadd" title="Add another key for this" aria-label="Add a key for ' + esc(d[1]) + '">+ key</button></span>' +
				'<button type="button" class="vd-krst" title="Back to ' + esc(d[3].map(kLabel).join(" or ")) + '"' + (kChanged(a) ? "" : " hidden") + '>&#8634;</button></div>';
		}
		function paint() {
			var box = $("vd-klist"); if (!box) return; var h = "", grp = "", lq = q.toLowerCase();
			KACT.forEach(function (d) {
				if (lq && (d[1] + " " + kKeys(d[0]).join(" ")).toLowerCase().indexOf(lq) < 0) return;
				if (d[2] !== grp) { grp = d[2]; h += "<h4>" + esc(grp) + "</h4>"; }
				h += row(d);
			});
			box.innerHTML = h || '<p class="vd-sub">Nothing matches.</p>';
			$("vd-knote").textContent = note; $("vd-knote").hidden = !note;
			$("vd-kreset").disabled = !Object.keys(kCustom).length;
		}
		dialog('<h3>Keyboard shortcuts</h3><p class="vd-dtxt">Click a key, then press the new one. <b>+ key</b> gives an action a second key, &times; removes one. A key can only do one thing, so taking one that is already used moves it here.</p>' + (window.MESKeys ? MESKeys.tick() : "") +
			'<input type="search" class="vd-ksearch" id="vd-ksearch" placeholder="Find an action or a key…" aria-label="Find an action or a key">' +
			'<p class="vd-knote" id="vd-knote" role="status" hidden></p><div class="vd-klist" id="vd-klist"></div>' +
			'<p class="vd-sub">Always the same: arrows, Home / End, Page Up / Down, Delete, Esc, and the Ctrl / Alt keys (Ctrl+Z, Ctrl+S…).</p>' +
			'<div class="vd-row"><button type="button" class="vd-btn" id="vd-kreset">Reset all</button><span class="vd-sp"></span><button type="button" class="vd-btn vd-primary" id="vd-kdone">Done</button></div>');
		$("vd-dlg").classList.add("vd-kdlg");
		function onKey(e) {
			if (!wait) return;
			e.preventDefault(); e.stopImmediatePropagation();
			if (e.key === "Escape") { wait = null; note = ""; paint(); return; }
			if (e.ctrlKey || e.metaKey || e.altKey) { note = "Ctrl, Cmd and Alt keys are kept for the built-in shortcuts: press a key on its own (Shift is fine)."; paint(); return; }
			if (KFIXED.test(e.key)) { if (/^(Shift|Control|Alt|Meta|CapsLock)$/.test(e.key)) return; note = kLabel(e.key) + " always does the same thing here, so it can't be changed. Pick another key."; paint(); return; }
			var n = kName(e), a = wait.a, list = kKeys(a), m = kMap(), other = m[n];
			note = "";
			if (other && other !== a) { kSet(other, kKeys(other).filter(function (k) { return k !== n; })); note = kLabel(n) + " was on “" + kDef(other)[1] + "”; that one has " + (kKeys(other).length ? "only " + kKeys(other).map(kLabel).join(" or ") : "no key") + " now."; }
			list = list.filter(function (k) { return k !== n; });
			if (wait.i >= 0 && wait.i < kKeys(a).length) { var old = kKeys(a)[wait.i]; var at = list.indexOf(old); if (at >= 0) list[at] = n; else list.push(n); } else list.push(n);
			kSet(a, list); kSave(); kHelpRows(); wait = null; paint();
		}
		window.addEventListener("keydown", onKey, true);
		var prev = dlgClose; dlgClose = function () { window.removeEventListener("keydown", onKey, true); if (prev) prev(); };
		$("vd-klist").addEventListener("click", function (e) {
			var r = e.target.closest(".vd-krow"); if (!r) return; var a = r.getAttribute("data-a"), b = e.target.closest("button"); if (!b) return;
			if (b.classList.contains("vd-kset")) { var i = b.hasAttribute("data-i") ? +b.getAttribute("data-i") : -1; wait = wait && wait.a === a && wait.i === i ? null : { a: a, i: i }; }
			else if (b.classList.contains("vd-kadd")) wait = { a: a, i: -1 };
			else if (b.classList.contains("vd-kdel")) { var l = kKeys(a); l.splice(+b.getAttribute("data-i"), 1); kSet(a, l); kSave(); kHelpRows(); wait = null; note = l.length ? "" : "“" + kDef(a)[1] + "” has no key now (the button still works)."; }
			else if (b.classList.contains("vd-krst")) { delete kCustom[a]; var m = kMap(); kDef(a)[3].forEach(function (k) { var o = m[k]; if (o && o !== a) kSet(o, kKeys(o).filter(function (x) { return x !== k; })); }); kSave(); kHelpRows(); wait = null; note = ""; }
			paint();
			var w = $("vd-klist").querySelector(".is-wait .vd-kset"); if (w) w.focus();
		});
		$("vd-ksearch").addEventListener("input", function () { q = this.value.trim(); wait = null; paint(); });
		$("vd-ksearch").addEventListener("keydown", function (e) { e.stopPropagation(); });
		$("vd-kreset").onclick = function () { if (!confirm("Put every shortcut back to how it was?")) return; kCustom = {}; kSave(); kHelpRows(); wait = null; note = "Every key is back to normal."; paint(); };
		$("vd-kdone").onclick = closeDialog;
		paint();
	}
	VE.openKeys = openKeys;
	$("vd-keyedit").onclick = function () { $("vd-keys").hidden = true; $("vd-help").setAttribute("aria-expanded", "false"); openKeys(); };

	/* ---------- keyboard ---------- */
	document.addEventListener("keydown", function (e) {
		var tg = e.target, tn = (tg && tg.tagName) || "";
		if (/^(INPUT|TEXTAREA|SELECT)$/.test(tn) && !(e.key === "Escape")) { if (!((e.ctrlKey || e.metaKey) && /^[sez]$/i.test(e.key) && tn !== "TEXTAREA" && tn !== "INPUT")) return; }
		if (!app.contains(tg) && tg !== document.body && !UI.win && !app.classList.contains("vd-pvfill")) return;
		var k = e.key, mod = e.ctrlKey || e.metaKey, f = 1 / VE.P.fps;
		if (!$("vd-modal").hidden) { if (k === "Escape") closeDialog(); return; }
		if (mod && (k === "z" || k === "Z")) { e.preventDefault(); if (e.shiftKey) VE.redo(); else VE.undo(); return; }
		if (mod && (k === "y" || k === "Y")) { e.preventDefault(); VE.redo(); return; }
		if (mod && (k === "s" || k === "S" || e.code === "KeyS")) { if (e.shiftKey !== e.altKey) return; e.preventDefault(); saveProject(e.shiftKey); return; }   // Save as = Ctrl+Alt+Shift+S; with only Shift or only Alt the keys are MES Screenshot's
		if (mod && (k === "e" || k === "E")) { e.preventDefault(); openExport(); return; }
		if (mod && (k === "i" || k === "I")) { e.preventDefault(); $("vd-file").click(); return; }
		if (mod && !e.altKey && (k === "t" || k === "T")) { e.preventDefault(); if (e.repeat) return; if (e.shiftKey) VE.splitAll(); else VE.split(); return; }   // Camtasia's own keys on a Mac; a browser keeps them for its tabs, the programs don't
		if (mod && (k === "d" || k === "D")) { e.preventDefault(); VE.duplicate(); return; }
		if (mod && (k === "g" || k === "G")) { e.preventDefault(); if (e.shiftKey) VE.ungroupSel(); else VE.groupSel(); return; }
		if (mod && !e.shiftKey && !e.altKey && /^[cx]$/i.test(k) && !String(window.getSelection && window.getSelection() || "")) { if (VE.selected().length) { e.preventDefault(); if (/x/i.test(k)) VE.cutAny(); else VE.copyAny(); } return; }
		if (mod && !e.shiftKey && !e.altKey && (k === "v" || k === "V")) { VE.pasteKey(); return; }   // the paste event (if the browser sends one) cancels this and decides
		if (e.altKey && !mod && (k === "ArrowUp" || k === "ArrowDown")) { e.preventDefault(); VE.moveRow(k === "ArrowUp" ? -1 : 1); return; }
		if (mod && e.shiftKey && (k === "a" || k === "A")) { e.preventDefault(); var ss = VE.selected(); if (VE.canCombine(ss)) VE.combine(ss); else VE.separate(ss); return; }
		if (mod && (k === "a" || k === "A")) { e.preventDefault(); VE.sel = VE.P.clips.map(function (c) { return c.id; }); VE.emit("select"); return; }
		if ((mod || e.ctrlKey) && e.altKey && (k === "ArrowLeft" || k === "ArrowRight")) { e.preventDefault(); VE.goEdit(k === "ArrowRight" ? 1 : -1); return; }
		if (mod && (k === "g" || k === "G")) { e.preventDefault(); tin.focus(); return; }
		if (mod && (k === "Home" || k === "End")) { e.preventDefault(); P.seek(k === "Home" ? 0 : V.duration(VE.P)); VE.tl.reveal(VE.t); return; }
		if (e.altKey && !mod && (k === "ArrowLeft" || k === "ArrowRight")) { e.preventDefault(); VE.jump(k === "ArrowLeft" ? -1 : 1); return; }
		if (mod || e.altKey) return;
		if (VE.kbFocus === "pv" && /^Arrow(Left|Right|Up|Down)$/.test(k)) {
			var st = e.shiftKey ? 10 : 1;
			if (VE.nudge(k === "ArrowLeft" ? -st : k === "ArrowRight" ? st : 0, k === "ArrowUp" ? -st : k === "ArrowDown" ? st : 0)) { e.preventDefault(); return; }
		}
		if (VE.runShortcut(e)) return;
		var h = true;
		switch (k) {
			case " ": if (e.repeat) break; if (P.hover && !P.playing) P.spaceDown(); else P.toggle(); break;   // over the preview: hold Space and drag to move the view
			case "g": case "G": if (mod) { if (e.shiftKey) VE.ungroupSel(); else VE.groupSel(); } else $("vd-vzguide").click(); break;
			case "h": case "H": P.setHand(!P.hand); break;
			case "k": case "K": P.pause(); break;
			case "[": P.nudgeSpeed(-1); break;
			case "]": P.nudgeSpeed(1); break;
			case "y": case "Y": case "u": case "U": VE.speedKey(1); break;
			case "p": case "P": VE.speedKey(2); break;
			case "<": case ",": if (k === "<" || e.shiftKey) P.stepSpeed(-1); else VE.stepFrame(-1); break;
			case ">": case ".": if (k === ">" || e.shiftKey) P.stepSpeed(1); else VE.stepFrame(1); break;
			case "ArrowUp": VE.goEdit(-1); break; case "ArrowDown": VE.goEdit(1); break;
			case "l": case "L": if (P.playing && !P.rev) P.play(Math.min(8, P.rate * 2)); else P.play(1); break;
			case "j": case "J": if (P.playing && P.rev) P.reverse(Math.min(8, P.rate * 2)); else P.reverse(1); break;
			case "ArrowLeft": VE.stepFrame(-1, e.shiftKey); break;
			case "ArrowRight": VE.stepFrame(1, e.shiftKey); break;
			case "Home": P.seek(0); VE.tl.reveal(0); break; case "End": P.seek(V.duration(VE.P)); VE.tl.reveal(VE.t); break;
			case "s": case "S": VE.split(); break;
			case "Delete": case "Backspace": VE.del(e.shiftKey); break;
			case "i": case "I": mark("in"); break; case "o": case "O": mark("out"); break;
			case "t": case "T": VE.addTitle(); break;
			case "n": case "N": openNarrate(); break;
			case "r": case "R": if (!e.ctrlKey && !e.metaKey && !e.altKey) VE.recToggle(); break;
			case "b": case "B": VE.cycleBar(); break;
			case "f": case "F": if (e.shiftKey) $("vd-fs").click(); else setPv(!app.classList.contains("vd-pvfill")); break;
			case "+": case "=": VE.tl.zoom(VE.pps * 1.5); break; case "-": case "_": VE.tl.zoom(VE.pps / 1.5); break;
			case "w": case "W": setWin(!UI.win); break;
			case "Escape": if (P.picking()) P.cancelPick(); else if (P.marking) P.setMarking(null); else if (app.classList.contains("vd-pvfill")) setPv(false); else if (P.range) VE.playOnly(true); else if (UI.win) setWin(false); else if (VE.sel.length || !VE.path().length) { VE.sel = []; VE.emit("select"); } else VE.leaveGroup(); break;
			default: h = false;
		}
		if (h) e.preventDefault();
	});
	window.addEventListener("beforeunload", function (e) { if (exporting || VE.bin.some(function (m) { return m.state === "working" && m.status && /Convert/.test(m.status); })) { e.preventDefault(); e.returnValue = ""; } });

	/* ---------- separate video and audio ---------- */
	VE.separate = function (list) {
		var vids = (list || []).filter(function (c) { return c.type === "video" && VE.hasSound(c) && !(V.track(VE.P, c.track) || {}).lock; });
		if (!vids.length) { toast("Select a video clip that has sound first."); return; }
		var made = [];
		vids.forEach(function (c) { var a = V.separateAudio(VE.P, c.id, V.uid("c"), V.uid("L"), function (vc) { return VE.addTrack("a", V.track(VE.P, vc.track), "above"); }); if (a) made.push(a.id); });
		VE.sel = made; VE.commit("Separate video and audio");
		toast("The sound is now its own clip on the layer below, linked to the video: moving, trimming, splitting or deleting one does the other too (Alt + drag moves just one). Drag the bottom edge of the track to make the waveform taller.", 9000);
	};
	$("vd-sep").onclick = function () { VE.separate(VE.selected()); };
	// "Fix sound in one ear": each clip's sound is sampled in a few places; a clip whose one channel is over 12 dB louder plays that side in both ears
	VE.fixEar = async function (list) {
		list = (list || []).filter(VE.hasSound); if (!list.length) { toast("Select a clip with sound first."); return; }
		var fixed = 0, ok = 0;
		for (var i = 0; i < list.length; i++) {
			var c = list[i], m = VE.media(c.media), d = c.out - c.in, votes = { left: 0, right: 0, "": 0 };
			for (var k = 0; k < 5; k++) { var s = c.in + d * (k + 0.5) / 5 - 1; try { var b = await VE.pcm(m, Math.max(c.in, s), Math.min(c.out, Math.max(c.in, s) + 2)); votes[V.oneEar(b)]++; } catch (e) { /* ignore */ } }
			var side = votes.left >= 3 ? "left" : votes.right >= 3 ? "right" : "";
			if (side && c.ch !== side) { c.ch = side; fixed++; } else if (!side) ok++;
		}
		if (fixed) { VE.commit("Fix sound in one ear"); toast(fixed + " clip" + (fixed > 1 ? "s" : "") + " now play" + (fixed > 1 ? "" : "s") + " the " + (list.length === 1 ? (list[0].ch === "left" ? "left" : "right") + " channel" : "louder side") + " in both ears.", 6000); }
		else toast(ok === list.length ? "The sound is in both ears already." : "Nothing to change.", 5000);
	};
	// "Combine into one clip": a video and its own sound (linked, or the same file side by side) become one clip again on the video's layer;
	// the sound's now-empty layer is removed. A video can only carry its own file's sound, so other pairs are explained (and offered a group).
	VE.canCombine = function (list) {
		list = (list || []).filter(Boolean); if (!list.length) return false;
		if (list.some(function (c) { return c.link && V.partners(VE.P, c).some(function (o) { return o.type !== c.type; }); })) return true;
		return !!V.linkCandidate(VE.P, list.length > 1 ? list : [list[0]]);
	};
	VE.combine = function (list) {
		list = (list || []).filter(Boolean);
		var v = list.filter(function (c) { return c.type === "video"; }), a = list.filter(function (c) { return c.type === "audio"; });
		if (!VE.canCombine(list)) {
			if (v.length && a.length && a.some(function (x) { return !v.some(function (y) { return y.media === x.media; }); }))
				toast("A video clip can only carry the sound from its own file, so a different sound (music, narration) stays on its own layer. Use Group (" + MK + "G) to keep them together: they then select, move and delete as one.", 9000);
			else toast("Select a video clip and its own sound (one that was separated) to combine them.", 6000);
			return;
		}
		var keys = {}, done = [], emptied = {};
		list.forEach(function (c) {
			if (!c.link) { var pr = V.linkCandidate(VE.P, list.length > 1 ? list : [c]); if (pr && !pr.v.link && !pr.a.link) V.linkPair(VE.P, pr, V.uid("L")); }
			if (!c.link || keys[c.link]) return; keys[c.link] = 1;
			V.partners(VE.P, c).concat([c]).forEach(function (x) { if (x.type === "audio") emptied[x.track] = 1; });
			var vv = V.joinAudio(VE.P, c.id); if (vv) done.push(vv.id);
		});
		if (!done.length) { toast("Those clips could not be combined."); return; }
		Object.keys(emptied).forEach(function (tid) { var t = V.track(VE.P, tid); if (t && !t.lock && !V.onTrack(VE.P, tid).length && VE.P.tracks.length > 1) VE.P.tracks = VE.P.tracks.filter(function (x) { return x !== t; }); });
		VE.sel = done; VE.commit("Combine into one clip");
		toast(done.length === 1 ? "Combined: the video plays its own sound again, on one layer." : done.length + " clips combined with their sound.", 5000);
	};
	VE.linkBack = function (pair) {
		if (!V.linkPair(VE.P, pair, V.uid("L"))) return;
		VE.sel = [pair.v.id, pair.a.id]; VE.commit("Link video and sound");
		toast("Linked again: the sound follows the video (same start and trim), and moving, trimming, splitting or deleting one does the other too.", 7000);
	};
	function linkSection(c) {
		var h = "", parts = V.partners(VE.P, c), gm = V.groupOf(VE.P, c);
		if (gm.length > 1) h += '<div class="vd-linkrow">&#128206; In a group of ' + gm.length + ' clips: clicking one selects them all, and they move and delete together (Alt + click picks just this one).<div class="vd-row"><button type="button" class="vd-btn vd-sm" id="vd-ungrp">Ungroup</button></div></div>';
		if (c.link && parts.length) {
			var o = parts[0], ot = V.track(VE.P, o.track);
			h += '<div class="vd-linkrow">&#128279; Linked to its ' + (o.type === "audio" ? "sound" : "video") + " on " + esc(ot ? ot.name : "another track") + '. Moving, trimming, splitting and deleting one does the other too (Alt + drag moves just this one).<div class="vd-row"><button type="button" class="vd-btn vd-sm" data-lk="unlink">Unlink</button>' +
				(c.type === "video" || o.type === "video" ? '<button type="button" class="vd-btn vd-sm" data-lk="join" title="Ctrl+Shift+A">Combine into one clip</button>' : "") + "</div></div>";
		} else if (c.type === "video" && c.noAudio) {
			h += '<div class="vd-linkrow">This clip plays no sound (it was separated).<div class="vd-row">' + (V.linkCandidate(VE.P, [c]) ? '<button type="button" class="vd-btn vd-sm" data-lk="join" title="Ctrl+Shift+A">Combine with its sound</button><button type="button" class="vd-btn vd-sm" data-lk="relink">&#128279; Link to its sound again</button>' : "") + '<button type="button" class="vd-btn vd-sm" data-lk="sndon">Play its own sound again</button></div></div>';
		} else if (c.type === "video" && VE.hasSound(c)) {
			h += '<div class="vd-row"><button type="button" class="vd-btn vd-sm" data-lk="sep" title="Ctrl+Shift+A">Separate video and audio</button></div>';
		} else if (c.type === "audio" && !c.link && V.linkCandidate(VE.P, [c])) {
			h += '<div class="vd-row"><button type="button" class="vd-btn vd-sm" data-lk="join" title="Ctrl+Shift+A">Combine with its video</button><button type="button" class="vd-btn vd-sm" data-lk="relink">&#128279; Link to its video again</button></div>';
		}
		return h;
	}
	function bindLink(c) {
		var ug = $("vd-ungrp"); if (ug) ug.onclick = function () { V.ungroup(VE.P, [c.id]); VE.commit("Ungroup"); };
		insp.querySelectorAll("[data-lk]").forEach(function (b) {
			b.onclick = function () {
				var a = b.getAttribute("data-lk");
				if (a === "sep") VE.separate([c]);
				else if (a === "unlink") { V.unlink(VE.P, c.id); VE.commit("Unlink"); }
				else if (a === "join") VE.combine([c]);
				else if (a === "relink") VE.linkBack(V.linkCandidate(VE.P, [c]));
				else if (a === "sndon") { c.noAudio = false; VE.commit("Sound on"); }
			};
		});
	}

	/* ---------- audio effects (properties) ---------- */
	var WINS = [[1, "Quick (1 s)"], [3, "Normal (3 s)"], [6, "Slow (6 s)"]], RATIOS = [1.5, 2, 3, 4, 6, 10];
	function fxSection(list) {
		var A = V.afxOf(list[0]), L = A.level, Cm = A.comp, D = A.duck;
		function chk(id, on, label) { return '<label><input type="checkbox" id="' + id + '"' + (on ? " checked" : "") + "> " + label + "</label>"; }
		var h = '<div class="vd-sec"><b>Audio effects</b><p class="vd-sub">Worked out from the sound as you play and export; your files are not changed.</p>';
		var LP = [[-23, "Quiet"], [-20, "Normal"], [-16, "Louder"], [-13, "Loudest"]], lt = Math.round(L.target * 10) / 10, lr = Math.max(L.maxUp, L.maxDown);
		h += '<div class="vd-fx' + (L.on ? " is-on" : "") + '">' + chk("vd-fx-lev", L.on, "Leveler (auto-level)") + '<p class="vd-sub">Like someone riding the volume knob for you: it turns quiet parts up and loud parts down, so the whole clip sits at one loudness.</p>' +
			(L.on ? '<canvas class="vd-lvpic" id="vd-fx-pic" height="96" aria-label="Sound level before (grey) and after (green) the leveler"></canvas>' +
				'<div class="vd-lvkey"><span class="vd-lvk-b">Before</span><span class="vd-lvk-a">After</span><span class="vd-lvk-t">Loudness it aims for</span>' + (L.lim !== false ? '<span class="vd-lvk-c">Never above</span>' : "") + "</div>" +
				'<p class="vd-sub vd-lvinfo" id="vd-fx-lvinfo"></p>' +
				'<div class="vd-f"><span>Make it louder or quieter</span>' + seg("vd-fx-lp", LP.map(function (q) { return [String(q[0]), q[1], q[1] + " (" + q[0] + " dB)"]; }), String(lt), "Loudness presets") + "</div>" +
				sld("vd-fx-lt", "Loudness", lt, 0.5, -40, -6, "dB", "How loud the leveler makes the sound (average level). Right = louder. -20 dB is a normal speaking level; -16 is louder, like most YouTube videos", -32, -10) +
				sld("vd-fx-lr", "How far it may turn up or down", lr, 1, 0, 30, "dB", "Small = gentle (keeps some of the natural ups and downs); big = very even. 12 dB suits most voices", 0, 30) +
				'<div class="vd-f"><span>How fast it reacts</span>' + seg("vd-fx-lw", WINS.map(function (w) { return [String(w[0]), w[1]]; }), String(WINS.filter(function (w) { return Math.abs(L.win - w[0]) < 1e-6; }).map(function (w) { return w[0]; })[0] || ""), "How fast the leveler reacts") + "</div>" +
				'<div class="vd-checks"><label><input type="checkbox" id="vd-fx-llim"' + (L.lim !== false ? " checked" : "") + "> Never clip (limiter)</label></div>" +
				'<p class="vd-sub">The limiter catches the loudest peaks just before they reach ' + (L.ceil == null ? -1 : L.ceil) + ' dB, so you can turn the loudness up without crackling or distortion.</p>' +
				'<details class="vd-more" id="vd-fx-lmore"' + (UI.lvMore ? " open" : "") + '><summary>More settings</summary><div class="vd-grid">' + num("vd-fx-lu", "Most boost", L.maxUp, 1, 0, 30, "dB", "The most it turns a quiet part up") + num("vd-fx-ld", "Most cut", L.maxDown, 1, 0, 30, "dB", "The most it turns a loud part down") +
				num("vd-fx-lc", "Never above", L.ceil == null ? -1 : L.ceil, 0.5, -12, 0, "dB", "The limiter's ceiling: no peak goes above this (-1 dB is safe for YouTube)") + num("vd-fx-lg", "Ignore sound below", L.gate, 1, -80, -20, "dB", "Quieter than this counts as silence: it is not turned up (so background hiss between sentences stays quiet)") + "</div></details>" +
				'<p class="vd-sub vd-lvhow"><b>To make it louder:</b> press <i>Louder</i> or move <i>Loudness</i> to the right. Everything comes up to that level together, and the limiter keeps the peaks from clipping, so it stays even and clean.</p>' : "") + "</div>";
		h += '<div class="vd-fx' + (Cm.on ? " is-on" : "") + '">' + chk("vd-fx-cmp", Cm.on, "Compressor") + '<p class="vd-sub">Turns down the loudest moments (above the threshold) so peaks and shouts sit closer to the rest.</p>' +
			(Cm.on ? '<div class="vd-grid">' + num("vd-fx-ct", "Threshold", Cm.thr, 1, -60, 0, "dB") + '<label class="vd-f"><span>Ratio</span><select id="vd-fx-cr">' + RATIOS.map(function (r) { return '<option value="' + r + '"' + (Math.abs(Cm.ratio - r) < 1e-6 ? " selected" : "") + ">" + r + ":1</option>"; }).join("") + "</select></label>" +
				num("vd-fx-ca", "Attack", Math.round(Cm.att * 1000), 5, 10, 500, "ms") + num("vd-fx-cl", "Release", Math.round(Cm.rel * 1000), 10, 20, 3000, "ms") +
				'<label class="vd-f" title="Empty = automatic (' + V.compMakeup(Object.assign({}, Cm, { makeup: null }), L.on ? L.target : -18).toFixed(1) + ' dB)"><span>Make-up gain</span><input type="number" id="vd-fx-cm" step="0.5" min="-12" max="24" placeholder="auto ' + V.compMakeup(Object.assign({}, Cm, { makeup: null }), L.on ? L.target : -18).toFixed(1) + '" value="' + (Cm.makeup == null ? "" : Cm.makeup) + '"><em>dB</em></label></div>' : "") + "</div>";
		h += '<div class="vd-fx' + (D.on ? " is-on" : "") + '">' + chk("vd-fx-dk", D.on, "Ducking (lower it under other sound)") + '<p class="vd-sub">For music: it goes quieter by itself while another clip (a voice) is speaking.</p>' +
			(D.on ? '<div class="vd-grid">' + num("vd-fx-da", "Lower by", D.amt, 1, 1, 40, "dB") + num("vd-fx-dg", "Voice above", D.gate, 1, -70, -10, "dB", "Sound on other clips louder than this counts as speaking") + "</div>" : "") + "</div>";
		h += '<p class="vd-sub" id="vd-fx-st">' + fxStatus(list) + "</p></div>";
		return h;
	}
	function fxStatus(list) {
		if (!list.some(V.afxOn)) return "";
		var wait = list.some(function (c) { return V.afxOn(c) && !VE.levelsFor(c); });
		return wait ? "Analysing the sound..." : "Effects on: they play in the preview and go into the export. The waveform shows the result (bright) over the original (faint).";
	}
	function bindFx(list) {
		function set(group, patch, label) {
			list.forEach(function (c) { var A = V.afxOf(c); c.afx = c.afx || {}; c.afx[group] = Object.assign(A[group], patch); });
			VE.commit(label);
		}
		function on(id, fn) { var el = $(id); if (el) el.addEventListener("change", function () { fn(el); }); }
		function n(el) { return parseFloat(el.value); }
		// sliders: live while dragging (picture and sound follow), one undo step on release (wireRanges)
		function live(group, fn) { return function (v) { if (!isFinite(v)) return; list.forEach(function (c) { var A = V.afxOf(c); c.afx = c.afx || {}; c.afx[group] = Object.assign(A[group], fn(v)); }); drawLv(list[0]); }; }
		INSP_LIVE["vd-fx-lt"] = [live("level", function (v) { return { target: V.clamp(v, -40, -6) }; }), "Leveler loudness"];
		INSP_LIVE["vd-fx-lr"] = [live("level", function (v) { v = V.clamp(v, 0, 30); return { maxUp: v, maxDown: v }; }), "Leveler range"];
		on("vd-fx-lev", function (el) { set("level", { on: el.checked }, el.checked ? "Leveler on" : "Leveler off"); });
		on("vd-fx-lt", function (el) { if (isFinite(n(el))) set("level", { target: V.clamp(n(el), -40, -6) }, "Leveler loudness"); });
		on("vd-fx-lr", function (el) { if (isFinite(n(el))) { var v = V.clamp(n(el), 0, 30); set("level", { maxUp: v, maxDown: v }, "Leveler range"); } });
		on("vd-fx-lu", function (el) { if (isFinite(n(el))) set("level", { maxUp: V.clamp(n(el), 0, 30) }, "Leveler boost"); });
		on("vd-fx-ld", function (el) { if (isFinite(n(el))) set("level", { maxDown: V.clamp(n(el), 0, 30) }, "Leveler cut"); });
		on("vd-fx-lc", function (el) { if (isFinite(n(el))) set("level", { ceil: V.clamp(n(el), -12, 0) }, "Limiter ceiling"); });
		on("vd-fx-lg", function (el) { if (isFinite(n(el))) set("level", { gate: V.clamp(n(el), -80, -20) }, "Leveler silence level"); });
		on("vd-fx-llim", function (el) { set("level", { lim: el.checked }, el.checked ? "Limiter on" : "Limiter off"); });
		var lp = $("vd-fx-lp"); if (lp) lp.onclick = function (e) { var b = e.target.closest("[data-v]"); if (b) set("level", { target: +b.getAttribute("data-v") }, "Leveler loudness"); };
		var lw = $("vd-fx-lw"); if (lw) lw.onclick = function (e) { var b = e.target.closest("[data-v]"); if (b) set("level", { win: +b.getAttribute("data-v") }, "Leveler speed"); };
		var lm = $("vd-fx-lmore"); if (lm) lm.addEventListener("toggle", function () { UI.lvMore = lm.open; saveUI(); });
		drawLv(list[0]);
		on("vd-fx-cmp", function (el) { set("comp", { on: el.checked }, el.checked ? "Compressor on" : "Compressor off"); });
		on("vd-fx-ct", function (el) { if (isFinite(n(el))) set("comp", { thr: V.clamp(n(el), -60, 0) }, "Compressor threshold"); });
		on("vd-fx-cr", function (el) { set("comp", { ratio: +el.value }, "Compressor ratio"); });
		on("vd-fx-ca", function (el) { if (isFinite(n(el))) set("comp", { att: V.clamp(n(el), 10, 500) / 1000 }, "Compressor attack"); });
		on("vd-fx-cl", function (el) { if (isFinite(n(el))) set("comp", { rel: V.clamp(n(el), 20, 3000) / 1000 }, "Compressor release"); });
		on("vd-fx-cm", function (el) { set("comp", { makeup: el.value === "" || !isFinite(n(el)) ? null : V.clamp(n(el), -12, 24) }, "Make-up gain"); });
		on("vd-fx-dk", function (el) { set("duck", { on: el.checked }, el.checked ? "Ducking on" : "Ducking off"); });
		on("vd-fx-da", function (el) { if (isFinite(n(el))) set("duck", { amt: V.clamp(n(el), 1, 40) }, "Ducking amount"); });
		on("vd-fx-dg", function (el) { if (isFinite(n(el))) set("duck", { gate: V.clamp(n(el), -70, -10) }, "Ducking voice level"); });
	}
	// leveler picture: the clip's loudness over time before (grey) and after (green), the target (white dashes) and the limiter's
	// ceiling (red dashes), with the quiet / loud parts in numbers underneath
	function drawLv(c) {
		var cv = $("vd-fx-pic"), info = $("vd-fx-lvinfo"); if (!cv || !c) return;
		var d = Math.min(2, window.devicePixelRatio || 1), w = Math.max(120, cv.clientWidth || 260), h = 96;
		if (cv.width !== Math.round(w * d)) cv.width = Math.round(w * d); cv.height = Math.round(h * d);
		var g = cv.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = "#0b0f15"; g.fillRect(0, 0, w, h);
		var L = V.afxOf(c).level, lev = VE.levelsFor(c), lpb = document.querySelectorAll("#vd-fx-lp [data-v]"), y = function (db) { return h - 4 - (V.clamp(db, -60, 0) + 60) / 60 * (h - 8); };
		for (var b = 0; b < lpb.length; b++) lpb[b].setAttribute("aria-pressed", Math.abs(+lpb[b].getAttribute("data-v") - L.target) < 0.05);   // presets follow the Loudness slider
		g.font = "10px Arial, sans-serif"; g.textBaseline = "middle";
		[-12, -24, -36, -48].forEach(function (db) { g.fillStyle = "rgba(148,163,184,0.18)"; g.fillRect(0, Math.round(y(db)), w, 1); g.fillStyle = "rgba(148,163,184,0.6)"; g.fillText(db + " dB", 3, y(db) - 6); });
		if (!lev) { g.fillStyle = "#cbd5e1"; g.textAlign = "center"; g.fillText("Analysing the sound...", w / 2, h / 2); g.textAlign = "start"; if (info) info.textContent = ""; return; }
		var env = VE.fxEnv(c), s0 = c.in || 0, s1 = c.out > s0 ? c.out : s0 + 1, n = Math.max(40, Math.round(w)), col = V.levelColumns(lev, env, s0, s1, n), dx = w / n, i;
		g.fillStyle = "rgba(100,116,139,0.55)"; for (i = 0; i < n; i++) { var yb = y(col.b[i]); g.fillRect(i * dx, yb, dx + 0.6, h - yb); }
		g.fillStyle = "rgba(34,197,94,0.22)"; g.beginPath(); g.moveTo(0, h); for (i = 0; i < n; i++) g.lineTo(i * dx + dx / 2, y(col.a[i])); g.lineTo(w, h); g.closePath(); g.fill();
		g.strokeStyle = "#4ade80"; g.lineWidth = 1.6; g.beginPath(); for (i = 0; i < n; i++) { if (i) g.lineTo(i * dx + dx / 2, y(col.a[i])); else g.moveTo(dx / 2, y(col.a[i])); } g.stroke();
		g.setLineDash([5, 4]); g.lineWidth = 1.2; g.strokeStyle = "rgba(255,255,255,0.85)"; g.beginPath(); g.moveTo(0, y(L.target) + 0.5); g.lineTo(w, y(L.target) + 0.5); g.stroke();
		if (L.lim !== false) { var cl = L.ceil == null ? -1 : L.ceil; g.strokeStyle = "#f87171"; g.beginPath(); g.moveTo(0, y(cl) + 0.5); g.lineTo(w, y(cl) + 0.5); g.stroke(); }
		g.setLineDash([]);
		if (!info) return;
		var st = V.levelStats(lev, env, s0, s1, L.gate), B = st.before, A = st.after, f = function (x) { return (x > 0 ? "+" : "") + (Math.round(x * 10) / 10) + " dB"; };
		if (!st.n || B.lo == null) { info.textContent = "This clip is nearly silent: there is nothing to level."; return; }
		info.innerHTML = "<b>Before:</b> quiet parts " + f(B.lo) + ", loud parts " + f(B.hi) + " (" + Math.round(B.hi - B.lo) + " dB apart). <b>After:</b> " + f(A.lo) + " / " + f(A.hi) + " (" + Math.round(Math.max(0, A.hi - A.lo)) + " dB apart). " +
			(A.peak > 0 ? '<span class="vd-lvbad">The loudest peak reaches ' + f(A.peak) + ": it will clip (crackle). Tick Never clip or lower the loudness.</span>" : "Loudest peak " + f(A.peak) + ", so it never clips.");
	}
	VE.on("levels", function () { var c = VE.selected()[0]; if (c) setTimeout(function () { drawLv(c); }, 200); });
	// work out the sound levels the effects need, then redraw the waveforms and update the preview
	var fxRun = null, fxAgain = false;
	function fxKick() {
		var need = VE.P.clips.some(function (c) { return VE.hasSound(c) && V.afxOn(c) && !VE.levelsFor(c); }) || (VE.P.clips.some(function (c) { return VE.hasSound(c) && c.afx && c.afx.duck && c.afx.duck.on; }) && VE.P.clips.some(function (c) { return VE.hasSound(c) && !VE.levelsFor(c); }));
		if (!need) return;
		if (fxRun) { fxAgain = true; return; }
		fxRun = VE.ensureAllFx(function (x) { var e = $("vd-fx-st"); if (e) e.textContent = "Analysing the sound... " + Math.round(x * 100) + "%"; }).then(function () {
			fxRun = null; var e = $("vd-fx-st"); if (e) e.textContent = fxStatus(VE.selected());
			if (fxAgain) { fxAgain = false; fxKick(); }
		});
	}
	var lvT = 0;
	VE.on("levels", function () { clearTimeout(lvT); lvT = setTimeout(function () { VE.tl.render(); VE.preview.sync(); }, 150); });
	VE.on("change", fxKick); VE.on("mediaReady", fxKick);

	/* ---------- canvas size ---------- */
	// size of the first video or picture on the timeline (else in the media list), even numbers
	function firstClipSize() {
		var cs = VE.P.clips.filter(function (c) { return c.type === "video" || c.type === "image"; }).sort(function (a, b) { return a.start - b.start; }), m = null;
		for (var j = 0; j < cs.length && !m; j++) { var q = VE.media(cs[j].media); if (q && q.w) m = q; }
		if (!m) m = VE.bin.filter(function (q) { return (q.kind === "video" || q.kind === "image") && q.w; })[0];
		return m ? { w: V.clamp(Math.round(m.w / 2) * 2, 16, 7680), h: V.clamp(Math.round(m.h / 2) * 2, 16, 4320), name: m.name } : null;
	}
	VE.on("mediaReady", function () { renderCvs(); });
	VE.setCanvas = function (w, h) { VE.P.w = V.clamp(Math.round(w / 2) * 2, 16, 7680); VE.P.h = V.clamp(Math.round(h / 2) * 2, 16, 4320); VE.commit("Canvas size"); };
	function renderCvs() {
		var sel = $("vd-cvsize"), pre = V.presetOf(VE.P.w, VE.P.h);
		var groups = [], first = firstClipSize();
		V.CANVAS_PRESETS.forEach(function (o) { var g = groups.filter(function (x) { return x.n === o[2]; })[0]; if (!g) groups.push(g = { n: o[2], o: [] }); g.o.push(o); });
		sel.innerHTML = groups.map(function (g) { return '<optgroup label="' + esc(g.n) + '">' + g.o.map(function (o) { return '<option value="' + o[0] + '">' + o[1] + "</option>"; }).join("") + "</optgroup>"; }).join("") +
			'<optgroup label="Other">' + (pre === "custom" ? '<option value="cur">' + VE.P.w + "×" + VE.P.h + " (custom)</option>" : "") + (first ? '<option value="match">Match first clip (' + first.w + "×" + first.h + ")</option>" : '<option value="match" disabled>Match first clip (add a video or picture first)</option>') + '<option value="custom">Custom size&hellip;</option></optgroup>';
		sel.value = pre === "custom" ? "cur" : pre;
	}
	renderCvs();   // a new, empty project showed an empty box until the first change
	$("vd-cvsize").onchange = function () {
		var v = this.value;
		if (v === "cur") return;
		if (v === "match") { var f = firstClipSize(); if (f) { VE.setCanvas(f.w, f.h); toast("The canvas is now " + f.w + "×" + f.h + ", like " + f.name + "."); } renderCvs(); return; }
		if (v === "custom") { var r = V.parseSize(window.prompt("Canvas size in pixels, width × height (for example 1280x720):", VE.P.w + "x" + VE.P.h)); if (r) VE.setCanvas(r.w, r.h); else { toast("Type it as width x height, for example 1280x720 (16 to 7680 by 16 to 4320)."); } renderCvs(); return; }
		var q = V.parseSize(v); if (q) VE.setCanvas(q.w, q.h);
	};
	VE.on("change", renderCvs);
	/* ---------- canvas colour (VE.P.bg): drawn by VE.draw under every clip, so preview and export match ---------- */
	var BG_SW = [["#000000", "Black"], ["#ffffff", "White"], ["#808080", "Grey"], ["#1e1e1e", "Dark grey"], ["#f2f2f2", "Light grey"], ["#0b1f3a", "Navy"], ["#1a5fb4", "Blue"], ["#00b140", "Green screen"], ["#0047bb", "Blue screen"], ["#7a1f1f", "Dark red"], ["#f5e6c8", "Cream"], ["#3b2a1a", "Brown"]];
	function renderBg() {
		var bg = (VE.P.bg || "#000000").toLowerCase();
		$("vd-bgsw").style.background = bg; $("vd-bgcol").value = bg;
		$("vd-bgsws").innerHTML = BG_SW.map(function (s) { return '<button type="button" class="vd-bgs' + (s[0] === bg ? " is-on" : "") + '" data-bg="' + s[0] + '" title="' + s[1] + '" aria-label="' + s[1] + '" aria-pressed="' + (s[0] === bg) + '" style="background:' + s[0] + '"></button>'; }).join("");
		var pb = document.getElementById("vd-p-bg"); if (pb) pb.value = bg;
	}
	function setBg(v, commit) { VE.P.bg = v; renderBg(); VE.preview.draw(); if (commit) VE.commit("Canvas colour"); }
	$("vd-bgbtn").onclick = function (e) { e.stopPropagation(); var pop = $("vd-bgpop"); pop.hidden = !pop.hidden; this.setAttribute("aria-expanded", !pop.hidden); if (!pop.hidden) { renderBg(); var on = pop.querySelector(".is-on") || pop.querySelector("button"); if (on) on.focus({ preventScroll: true }); } };
	$("vd-bgsws").onclick = function (e) { var b = e.target.closest("[data-bg]"); if (b) setBg(b.getAttribute("data-bg"), true); };
	$("vd-bgcol").oninput = function () { setBg(this.value, false); };
	$("vd-bgcol").onchange = function () { setBg(this.value, true); };
	document.addEventListener("click", function (e) { var pop = $("vd-bgpop"); if (!pop.hidden && e.target.isConnected && !e.target.closest(".vd-bgc")) { pop.hidden = true; $("vd-bgbtn").setAttribute("aria-expanded", "false"); } });
	$("vd-bgpop").addEventListener("keydown", function (e) { if (e.key === "Escape") { e.stopPropagation(); this.hidden = true; $("vd-bgbtn").setAttribute("aria-expanded", "false"); $("vd-bgbtn").focus(); } });
	VE.on("change", renderBg); renderBg();

	/* ---------- preview filling the window ---------- */
	var pvT = 0;
	function setPv(on) {
		app.classList.toggle("vd-pvfill", on); document.documentElement.classList.toggle("vd-noscroll", on || UI.win);
		$("vd-pvwin").setAttribute("aria-pressed", on); $("vd-pvwin").innerHTML = on ? "&#10006; <span class=\"vd-lbl\">Leave</span>" : "&#10530; <span class=\"vd-lbl\">Fill window</span>";
		if (VE.placeBar) VE.placeBar(); setTimeout(function () { P.fit(); if (VE.placeBar) VE.placeBar(); }, 30);
		if (on) toast("The preview fills the window. Space plays, Esc leaves. Drag the playback bar by its \u283f grip to move it.", 3500);
	}
	$("vd-pvwin").onclick = function () { setPv(!app.classList.contains("vd-pvfill")); };
	// Fill window: drag the playback bar by its grip (or an empty part of it) anywhere on the screen, so the time and speed sit
	// where you are looking. Saved as fractions of the free space (UI.tpPos = {x, y}), so it stays in place when the window resizes.
	(function () {
		var bar = app.querySelector(".vd-transport"), grip = $("vd-tpgrip"), rst = $("vd-tpreset"), box = app.querySelector(".vd-center");
		// size grip in the bottom-right corner (like the Read Aloud player): drag = bigger / smaller, so the small text is easy to read
		var sz = document.createElement("span"); sz.className = "vd-tpsize"; sz.id = "vd-tpsize"; sz.tabIndex = 0; sz.setAttribute("role", "slider");
		sz.setAttribute("aria-label", "Size of the playback bar"); sz.setAttribute("aria-valuemin", "60"); sz.setAttribute("aria-valuemax", "250");
		sz.title = "Drag to make this bar bigger or smaller (arrow keys too; double-click: normal size)"; bar.appendChild(sz);
		function scl() { return Math.max(0.6, Math.min(2.5, +UI.tpScale || 1)); }
		var wasFloat = null;
		function place() {
			var on = app.classList.contains("vd-pvfill") && UI.tpPos, s = scl();
			bar.classList.toggle("is-float", !!on); rst.hidden = !on;
			if (!!on !== wasFloat) { var first = wasFloat === null; wasFloat = !!on; if (!first) requestAnimationFrame(function () { P.fit(); }); }   // a moved bar may cover the picture: re-fit without reserving room for it
			sz.setAttribute("aria-valuenow", Math.round(s * 100)); sz.setAttribute("aria-valuetext", Math.round(s * 100) + "%");
			if (!on) { bar.style.left = bar.style.top = ""; bar.style.removeProperty("--vd-tps"); return; }
			bar.style.setProperty("--vd-tps", s);
			var W = box.clientWidth, H = box.clientHeight, w = bar.offsetWidth * s, h = bar.offsetHeight * s;
			bar.style.left = Math.round(Math.max(0, W - w) * UI.tpPos.x) + "px"; bar.style.top = Math.round(Math.max(0, H - h) * UI.tpPos.y) + "px";
		}
		VE.placeBar = place;
		// change the size keeping the bar's top-left corner where it is
		function setScale(s) {
			if (!UI.tpPos) UI.tpPos = { x: 0.5, y: 1 };
			var r = bar.getBoundingClientRect(), b = box.getBoundingClientRect(), left = r.left - b.left, top = r.top - b.top;
			UI.tpScale = Math.round(Math.max(0.6, Math.min(2.5, s)) * 100) / 100; place();
			var w = bar.offsetWidth * scl(), h = bar.offsetHeight * scl(), W = Math.max(1, b.width - w), H = Math.max(1, b.height - h);
			UI.tpPos = { x: Math.max(0, Math.min(1, left / W)), y: Math.max(0, Math.min(1, top / H)) }; place();
		}
		sz.addEventListener("pointerdown", function (e) {
			if (e.button !== 0) return; e.preventDefault(); e.stopPropagation();
			if (!UI.tpPos) { UI.tpPos = { x: 0.5, y: 1 }; place(); }
			var x0 = e.clientX, y0 = e.clientY, s0 = scl(), w0 = Math.max(80, bar.getBoundingClientRect().width);
			bar.classList.add("is-move"); try { sz.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
			function mv(ev) { setScale(s0 * (w0 + (ev.clientX - x0) + (ev.clientY - y0)) / w0); }
			function up() { bar.classList.remove("is-move"); sz.removeEventListener("pointermove", mv); sz.removeEventListener("pointerup", up); sz.removeEventListener("pointercancel", up); saveUI(); toast("Playback bar size: " + Math.round(scl() * 100) + "%", 1400); }
			sz.addEventListener("pointermove", mv); sz.addEventListener("pointerup", up); sz.addEventListener("pointercancel", up);
		});
		sz.addEventListener("dblclick", function (e) { e.stopPropagation(); setScale(1); saveUI(); });
		sz.addEventListener("keydown", function (e) {
			var d = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -1 : 0;
			if (e.key === "Enter" || e.key === "Home") { e.preventDefault(); e.stopPropagation(); setScale(1); saveUI(); return; }
			if (!d) return; e.preventDefault(); e.stopPropagation(); setScale(scl() + d * (e.shiftKey ? 0.25 : 0.05)); saveUI();
		});
		function reset() { UI.tpPos = null; saveUI(); place(); }
		function empty(t) { return t === grip || t === bar || (t.classList && (t.classList.contains("vd-sp") || t.classList.contains("vd-div"))); }
		bar.addEventListener("pointerdown", function (e) {
			if (!app.classList.contains("vd-pvfill") || e.button !== 0 || !empty(e.target)) return;
			e.preventDefault();
			if (!UI.tpPos) { UI.tpPos = { x: 0.5, y: 1 }; place(); }
			var r = bar.getBoundingClientRect(), b = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top, moved = false;
			bar.classList.add("is-move");
			function mv(ev) {
				moved = true; var W = Math.max(1, b.width - r.width), H = Math.max(1, b.height - r.height);
				UI.tpPos = { x: Math.max(0, Math.min(1, (ev.clientX - b.left - dx) / W)), y: Math.max(0, Math.min(1, (ev.clientY - b.top - dy) / H)) }; place();
			}
			function up() { bar.classList.remove("is-move"); window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); saveUI(); }
			window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
		});
		grip.addEventListener("dblclick", reset);
		grip.addEventListener("keydown", function (e) {   // arrow keys move it too (Shift = bigger steps), Home / End = top / bottom
			if (!/^(Arrow(Up|Down|Left|Right)|Home|End)$/.test(e.key)) return; e.preventDefault(); e.stopPropagation();
			var p = UI.tpPos || { x: 0.5, y: 1 }, st = e.shiftKey ? 0.1 : 0.02;
			if (e.key === "ArrowUp") p.y -= st; if (e.key === "ArrowDown") p.y += st; if (e.key === "ArrowLeft") p.x -= st; if (e.key === "ArrowRight") p.x += st;
			if (e.key === "Home") p.y = 0; if (e.key === "End") p.y = 1;
			UI.tpPos = { x: Math.max(0, Math.min(1, p.x)), y: Math.max(0, Math.min(1, p.y)) }; saveUI(); place();
		});
		rst.onclick = reset;
		window.addEventListener("resize", function () { setTimeout(place, 40); });
		if (window.ResizeObserver) new ResizeObserver(function () { place(); }).observe(bar);
	})();

	/* ---------- bar size: the playback bar + timeline tools take a lot of height when you only want to watch and cut.
	   0 Normal, 1 Compact (one thin row each, seek bar beside the time, icons only), 2 Minimal (timeline tools hidden, keys
	   still work). Button / key B, double-click an empty part of a bar, or drag an empty part down (thinner) / up (taller). */
	var BAR_NAMES = ["Normal", "Compact", "Minimal"];
	function setBar(n, quiet) {
		n = Math.max(0, Math.min(2, n | 0)); UI.bar = n; saveUI();
		app.classList.toggle("vd-bar1", n >= 1); app.classList.toggle("vd-bar2", n === 2);
		$("vd-barlbl").textContent = BAR_NAMES[n]; $("vd-barbtn").setAttribute("aria-label", "Bar size: " + BAR_NAMES[n]);
		fitBars(); setTimeout(function () { fitBars(); P.fit(); if (VE.tl && VE.tl.render) VE.tl.render(); }, 30);
		if (!quiet) toast(n === 0 ? "Bars: normal size." : n === 1 ? "Bars: compact (B or a drag on an empty part of a bar changes it)." : "Bars: minimal. The timeline tools are hidden; S, Delete, I, O, + and - still work. Press B for normal.", 3500);
	}
	// Compact keeps the bars one row high but still shows the words (and the extra timeline buttons) when the row has room;
	// they are dropped only when they would make the play row wrap or the tools row scroll
	function fitBars() {
		app.classList.remove("vd-lblon", "vd-lblmid", "vd-xton", "vd-bzslim");
		if (!app.classList.contains("vd-bar1")) return;
		var tr = app.querySelector(".vd-transport"), tools = app.querySelector(".vd-tools"), play = $("vd-play");
		function wraps() { var top = play.offsetTop; return [].some.call(tr.children, function (c) { return c.offsetParent && Math.abs(c.offsetTop - top) > 6; }); }
		if (wraps()) app.classList.add("vd-bzslim");   // no room: the zoom − / + go first (the % list and Fit stay)
		// all words, else only Fill window / Full screen, else icons only
		if (!wraps()) { app.classList.add("vd-lblon"); if (wraps()) { app.classList.remove("vd-lblon"); app.classList.add("vd-lblmid"); if (wraps()) app.classList.remove("vd-lblmid"); } }
		if (tools && !app.classList.contains("vd-bar2")) { app.classList.add("vd-xton"); if (tools.scrollWidth > tools.clientWidth + 1) app.classList.remove("vd-xton"); }
	}
	var fitT = 0, lastW = "";
	if (window.ResizeObserver) new ResizeObserver(function () {
		var w = app.querySelector(".vd-transport").clientWidth + "x" + app.querySelector(".vd-tools").clientWidth;
		if (w === lastW) return; lastW = w; clearTimeout(fitT); fitT = setTimeout(fitBars, 60);
	}).observe(app.querySelector(".vd-center"));
	window.addEventListener("resize", function () { clearTimeout(fitT); fitT = setTimeout(fitBars, 60); });
	$("vd-barbtn").onclick = function () { setBar(((UI.bar | 0) + 1) % 3); };
	// 2026-12-01: Compact by default (Normal wrapped the play bar into 3 lines). Every earlier visit saved Normal by itself, so switch once (barv)
	if (UI.barv !== 1) { if (!UI.bar) UI.bar = 1; UI.barv = 1; }
	setBar(UI.bar | 0, true);
	VE.cycleBar = function () { setBar(((UI.bar | 0) + 1) % 3); };
	[app.querySelector(".vd-transport"), app.querySelector(".vd-tools")].forEach(function (bar) {
		if (!bar) return;
		function empty(t) { return t === bar || (t.classList && (t.classList.contains("vd-sp") || t.classList.contains("vd-div"))); }
		bar.addEventListener("dblclick", function (e) { if (empty(e.target)) setBar((UI.bar | 0) ? 0 : 1); });
		bar.addEventListener("pointerdown", function (e) {
			if (!empty(e.target) || e.button !== 0 || app.classList.contains("vd-pvfill")) return;
			var y0 = e.clientY, start = UI.bar | 0, done = false;
			bar.classList.add("is-drag");
			function mv(ev) { if (done) return; var dy = ev.clientY - y0; if (Math.abs(dy) >= 22) { done = true; setBar(start + (dy > 0 ? 1 : -1)); } }
			function up() { bar.classList.remove("is-drag"); window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); }
			window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
		});
	});
	app.querySelector(".vd-center").addEventListener("pointermove", function () { if (!app.classList.contains("vd-pvfill")) return; app.classList.add("vd-pvshow"); clearTimeout(pvT); pvT = setTimeout(function () { app.classList.remove("vd-pvshow"); }, 2200); });

	/* ---------- layout: library rail, panel widths, timeline height ---------- */
	function applyLayout() {
		app.style.setProperty("--vd-lw", V.clamp(UI.lw || 250, 170, 560) + "px"); app.style.setProperty("--vd-rw", V.clamp(UI.rw || 290, 200, 600) + "px");
		if (UI.tlh) app.style.setProperty("--vd-tlh", UI.tlh + "px"); else app.style.removeProperty("--vd-tlh");
		app.classList.toggle("vd-noleft", !!UI.noLeft); app.classList.toggle("vd-noright", !!UI.noRight);
		$("vd-tgl-left").setAttribute("aria-pressed", !UI.noLeft); $("vd-tgl-right").setAttribute("aria-pressed", !UI.noRight);
		[["vd-ltab", !UI.noLeft, "library"], ["vd-rtab", !UI.noRight, "properties"]].forEach(function (q) { var b = $(q[0]); b.setAttribute("aria-expanded", q[1]); b.title = (q[1] ? "Hide the " : "Show the ") + q[2] + (q[1] ? " (or drag its edge)" : " (click, or drag it open)"); });
		var cat = UI.cat || "media";
		app.querySelectorAll("#vd-rail [data-cat]").forEach(function (b) { b.setAttribute("aria-selected", b.getAttribute("data-cat") === cat && !UI.noLeft); });
		app.querySelectorAll("#vd-left [data-pane]").forEach(function (s) { s.hidden = s.getAttribute("data-pane") !== cat; });
	}
	function relayout() { applyLayout(); saveUI(); setTimeout(function () { P.fit(); VE.tl.render(); }, 20); }
	$("vd-rail").addEventListener("click", function (e) {
		var b = e.target.closest("[data-cat]"); if (!b) return; var c = b.getAttribute("data-cat");
		if (c === (UI.cat || "media") && !UI.noLeft) UI.noLeft = true; else { UI.cat = c; UI.noLeft = false; }
		relayout();
	});
	$("vd-rail").addEventListener("keydown", function (e) {
		if (!/^(ArrowUp|ArrowDown|ArrowLeft|ArrowRight)$/.test(e.key)) return;
		var bs = [].slice.call(this.querySelectorAll("[data-cat]")), i = bs.indexOf(document.activeElement); if (i < 0) return;
		var j = (i + (/Down|Right/.test(e.key) ? 1 : -1) + bs.length) % bs.length; bs[j].focus(); UI.cat = bs[j].getAttribute("data-cat"); UI.noLeft = false; relayout(); e.preventDefault(); e.stopPropagation();
	});
	$("vd-tgl-left").onclick = function () { UI.noLeft = !UI.noLeft; relayout(); };
	$("vd-tgl-right").onclick = function () { UI.noRight = !UI.noRight; relayout(); };
	// a draggable divider: get() = size now, set(v) = new size (px), step for the arrow keys, reset on double-click
	function grip(el, axis, get, set, reset) {
		var d = null;
		el.addEventListener("pointerdown", function (e) { if (e.button > 0) return; d = { p: axis === "x" ? e.clientX : e.clientY, v: get() }; el.setPointerCapture(e.pointerId); el.classList.add("is-on"); e.preventDefault(); });
		el.addEventListener("pointermove", function (e) { if (!d) return; set(d.v, (axis === "x" ? e.clientX : e.clientY) - d.p); applyLayout(); });
		function up() { if (!d) return; d = null; el.classList.remove("is-on"); relayout(); }
		el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
		el.addEventListener("dblclick", function () { reset(); relayout(); });
		el.addEventListener("keydown", function (e) { var k = e.key, s = e.shiftKey ? 64 : 16, dd = { ArrowLeft: -s, ArrowRight: s, ArrowUp: -s, ArrowDown: s }[k]; if (dd == null) return; set(get(), dd); relayout(); e.preventDefault(); e.stopPropagation(); });
	}
	/* the side panes: dragging an edge very narrow hides the pane (its width before that is kept), and the tab on the edge (vd-ltab / vd-rtab)
	   hides it with a click; the tab stays at the edge of the screen and brings the pane back with a click or by dragging it open */
	function pane(gripId, tabId, no, w, norm, lo, hi, dir) {
		function get() { return UI[no] ? 0 : UI[w] || norm; }
		function set(v, dx) { var x = Math.round(v + dx * dir); if (x < lo * 0.6) { UI[no] = true; if (v) UI[w] = v; } else { UI[no] = false; UI[w] = V.clamp(x, lo, hi); } }
		grip($(gripId), "x", get, set, function () { delete UI[w]; });
		var tab = $(tabId), d = null, moved = false;
		tab.addEventListener("pointerdown", function (e) { if (e.button > 0 || !tab.offsetWidth) return; moved = false; d = { x: e.clientX, v: get() }; tab.setPointerCapture(e.pointerId); });
		tab.addEventListener("pointermove", function (e) { if (!d) return; var dx = e.clientX - d.x; if (!moved && Math.abs(dx) < 5) return; if (window.matchMedia("(max-width:900px)").matches) return; moved = true; set(d.v, dx); applyLayout(); });
		function up() { if (d && moved) relayout(); d = null; }
		tab.addEventListener("pointerup", up); tab.addEventListener("pointercancel", up);
		tab.addEventListener("click", function () { if (moved) { moved = false; return; } UI[no] = !UI[no]; relayout(); });
	}
	pane("vd-lgrip", "vd-ltab", "noLeft", "lw", 250, 170, 560, 1);
	pane("vd-rgrip", "vd-rtab", "noRight", "rw", 290, 200, 600, -1);
	grip($("vd-tlgrip"), "y", function () { return UI.tlh || Math.round($("vd-tl").getBoundingClientRect().height); }, function (v, dy) {
		var max = Math.max(160, (app.clientHeight || 800) - 240); if (window.matchMedia("(max-width:900px)").matches && !UI.win) max = 1200;
		UI.tlh = V.clamp(Math.round(v - dy), 80, max);
	}, function () { delete UI.tlh; });

	/* ---------- waveform scale ---------- */
	VE.tl.wave = UI.wave || "db";
	function waveBtn() { $("vd-wavemode").textContent = "Waveform: " + (VE.tl.wave === "db" ? "dB" : "linear"); }
	VE.tl.vlook = V.VLOOKS[UI.vlook] ? UI.vlook : "ov"; $("vd-vlook").value = VE.tl.vlook;
	// one choice for every layer: also drops the per-layer choices (right-click a layer for one layer only)
	$("vd-vlook").onchange = function () {
		VE.tl.vlook = UI.vlook = this.value; saveUI(); var any = false;
		(function clear(tracks) { tracks.forEach(function (t) { if (t.vw) { delete t.vw; any = true; } }); })(VE.P.tracks);
		if (any) VE.commit("Video clip look"); else VE.tl.render();
	};
	$("vd-wavemode").onclick = function () { VE.tl.wave = UI.wave = VE.tl.wave === "db" ? "lin" : "db"; saveUI(); waveBtn(); VE.tl.render(); };
	waveBtn();

	/* ---------- free music and sound effects: Openverse search, listen, add to the timeline ---------- */
	var MKEY = "mes-video-editor:music", MS = { kind: "music", q: "background", len: "" }, muPage = 1, muTok = 0, muAudio = null, muItems = {};
	try { Object.assign(MS, JSON.parse(localStorage.getItem(MKEY) || "{}")); } catch (x) { /* ignore */ }
	function mKeep() { try { localStorage.setItem(MKEY, JSON.stringify(MS)); } catch (x) { /* ignore */ } }
	$("vd-mu-len").innerHTML = V.MUSIC_LENS.map(function (q) { return '<option value="' + q[0] + '"' + (q[0] === MS.len ? " selected" : "") + ">" + esc(q[1]) + "</option>"; }).join("");
	// pictures come from the shared Openverse client (/main_js/openverse.js = MESOpenverse), loaded the first time
	var ovLoad = null;
	function loadOv() {
		if (window.MESOpenverse) return Promise.resolve(window.MESOpenverse);
		if (!ovLoad) ovLoad = new Promise(function (ok, no) { var sc = document.createElement("script"); sc.src = "/main_js/openverse.js?v=1"; sc.onload = function () { ok(window.MESOpenverse); }; sc.onerror = function () { ovLoad = null; no(new Error("Could not load the picture search. Check the connection.")); }; document.head.appendChild(sc); });
		return ovLoad;
	}
	function picRow(it) {
		return '<div class="vd-mupic" data-mu="' + esc(it.id) + '"><img loading="lazy" alt="' + esc(it.title) + '" src="' + esc(it.thumb || it.url) + '"><b title="' + esc(it.title) + '">' + esc(it.title) + '</b><small title="' + esc(it.creator) + '">' + esc([it.creator, it.source].filter(Boolean).join(" · ")) + '</small><span class="vd-murow"><span class="vd-mulic' + (it.needsCredit ? " is-by" : "") + '" title="' + (it.needsCredit ? "Free to use; give credit (added to the credits below)" : "Free to use, no credit needed") + '">' + esc(it.licName) + '</span><button type="button" class="vd-btn vd-sm vd-mubin" title="Add it to your media only">Bin</button><button type="button" class="vd-btn vd-sm vd-primary vd-muadd" title="Put it on the timeline at the playhead">+ Add</button></span></div>';
	}
	var foot = VE.initFootage ? VE.initFootage({ toast: toast, credits: function () { muCredits(); } }) : null;   // the fourth kind, "Old footage", has its own box (footage.js)
	if (!V.MUSIC_CATS[MS.kind] && !(foot && MS.kind === "footage")) MS.kind = "music";
	function muChips() {
		var ft = MS.kind === "footage"; $("vd-mu-std").hidden = ft; $("vd-mu-note").hidden = ft; $("vd-ft-note").hidden = !ft;
		$("vd-mu-chips").innerHTML = (V.MUSIC_CATS[MS.kind] || []).map(function (q) { return '<button type="button" data-q="' + esc(q[0]) + '" aria-pressed="' + (q[0] === MS.q) + '">' + esc(q[1]) + "</button>"; }).join("");
		app.querySelectorAll("#vd-mu-kind [data-v]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === MS.kind)); });
	}
	function muStop() { if (muAudio) { muAudio.pause(); muAudio = null; } app.querySelectorAll(".vd-muplay").forEach(function (b) { b.innerHTML = "&#9654;"; b.setAttribute("aria-label", "Listen"); }); }
	function muRow(it) {
		var sec = Math.round(it.dur || 0), d = !it.dur ? "" : it.dur < 10 ? (Math.round(it.dur * 10) / 10) + " s" : Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
		return '<div class="vd-mur" data-mu="' + esc(it.id) + '"><button type="button" class="vd-btn vd-ico vd-muplay" aria-label="Listen" title="Listen">&#9654;</button><span class="vd-murt"><b title="' + esc(it.title) + '">' + esc(it.title) + "</b><small>" + esc([it.by, d, it.genres.join(", "), it.src].filter(Boolean).join(" · ")) + '</small></span><span class="vd-mulic' + (it.needsCredit ? " is-by" : "") + '" title="' + (it.needsCredit ? "Free to use; give credit (added to the credits below)" : "Free to use, no credit needed") + '">' + esc(it.licName) + '</span><button type="button" class="vd-btn vd-sm vd-primary vd-muadd" title="Put it on the timeline at the playhead">+ Add</button></div>';
	}
	// a browser says only "Failed to fetch" / "Load failed" when there is no connection
	function netMsg(e, what) { return navigator.onLine === false ? "No internet connection. The free library (music, sounds, pictures, old films) is online; everything else in the editor works without it." : e instanceof TypeError ? what + " could not be reached. Check the connection and try again." : e && e.message || String(e); }
	async function muSearch(more) {
		var list = $("vd-mu-list"), tok = ++muTok; muPage = more ? muPage + 1 : 1;
		if (foot) foot.show(MS.kind === "footage"); if (MS.kind === "footage") { muStop(); return; }
		if (!more) { muStop(); muItems = {}; list.innerHTML = '<p class="vd-sub">Searching…</p>'; }
		$("vd-mu-more").hidden = true; $("vd-mu-lenf").hidden = MS.kind === "image"; list.classList.toggle("is-pics", MS.kind === "image");
		if (MS.kind === "image") {
			try {
				var O = await loadOv(), res = await O.search("image", MS.q, { page: muPage }); if (tok !== muTok) return;
				res.items.forEach(function (it) { muItems[it.id] = it; });
				if (!more) list.innerHTML = res.items.length ? "" : '<p class="vd-sub">Nothing found. Try another word or a category.</p>';
				list.insertAdjacentHTML("beforeend", res.items.map(picRow).join(""));
				$("vd-mu-more").hidden = !(res.pages > muPage);
			} catch (e) { if (tok !== muTok) return; if (!more) list.innerHTML = ""; list.insertAdjacentHTML("beforeend", '<p class="vd-sub">' + esc(e && e.code === 429 ? "Too many searches for now (Openverse allows about 100 a minute). Try again in a minute." : e && e.code ? "The picture library did not answer (" + e.code + "). Try again in a moment." : netMsg(e, "The free pictures")) + "</p>"); }
			return;
		}
		try {
			var r = await fetch(V.musicUrl({ q: MS.q, kind: MS.kind, len: MS.len, page: muPage }));
			if (r.status === 429) throw new Error("Too many searches for now (the free music library allows about 100 a minute). Try again in a minute.");
			if (!r.ok) throw new Error("The music library did not answer (" + r.status + "). Try again in a moment.");
			var j = await r.json(), its = (j.results || []).map(V.musicItem).filter(Boolean); if (tok !== muTok) return;   // an older search answering late
			its.forEach(function (it) { muItems[it.id] = it; });
			if (!more) list.innerHTML = "";
			if (!its.length && !more) list.innerHTML = '<p class="vd-sub">Nothing found. Try another word or a category.</p>';
			list.insertAdjacentHTML("beforeend", its.map(muRow).join(""));
			$("vd-mu-more").hidden = !(j.page_count > muPage);
		} catch (e) { if (tok !== muTok) return; if (!more) list.innerHTML = ""; list.insertAdjacentHTML("beforeend", '<p class="vd-sub">' + esc(netMsg(e, MS.kind === "sound_effect" ? "The free sound effects" : "The free music")) + "</p>"); }
	}
	function muCredits() {
		var c = VE.P.credits || [], t = V.creditsText(VE.P);
		$("vd-mu-ctext").value = t || "Nothing that needs a credit yet."; $("vd-mu-ccount").textContent = c.length ? "(" + c.length + ")" : "";
	}
	async function muAdd(it, btn, binOnly) {
		var label = btn.textContent; btn.disabled = true; btn.textContent = "Adding…";
		try {
			var file;
			if (it.kind === "image") { var O = await loadOv(); try { file = await O.fetchFile(it); } catch (x) { throw new Error("Could not download this picture. Open its source page instead."); } }
			else {
				var r = await fetch(it.url); if (!r.ok) throw new Error("Could not download it (" + r.status + ").");
				var blob = await r.blob(), ext = /ogg/.test(blob.type) ? "ogg" : /wav/.test(blob.type) ? "wav" : /flac/.test(blob.type) ? "flac" : "mp3";
				var name = (it.title + (it.by ? " - " + it.by : "")).replace(/[\\/:*?"<>|]+/g, "-").slice(0, 90) + "." + ext;
				file = new File([blob], name, { type: blob.type || "audio/mpeg" });
			}
			var m = (await VE.addFiles([file]))[0];
			for (var i = 0; i < 120 && m && m.state !== "ready" && m.state !== "error"; i++) await new Promise(function (res) { setTimeout(res, 250); });
			if (!m || m.state !== "ready") throw new Error("That file could not be opened.");
			VE.P.credits = VE.P.credits || [];
			if (it.needsCredit && !VE.P.credits.some(function (c) { return c.id === it.id; })) VE.P.credits.push({ id: it.id, text: it.credit, lic: it.lic || it.license, k: it.kind === "image" ? "image" : "audio" });
			m.attribution = it.credit;
			if (!binOnly) VE.tl.placeMedia(m, null, null, VE.t); else VE.commit("Add a picture");
			muCredits(); btn.textContent = "✓ Added";
			toast("“" + it.title + "” " + (binOnly ? "added to your media" : "added at the playhead") + (it.needsCredit ? ". Its credit is in “Credits for your video description”." : " (no credit needed)."), 4500);
		} catch (e) { btn.disabled = false; btn.textContent = label; toast(netMsg(e, "The free music, sounds and pictures"), 5000); }
	}
	$("vd-mu-list").addEventListener("click", function (e) {
		var row = e.target.closest(".vd-mur,.vd-mupic"); if (!row) return; var it = muItems[row.getAttribute("data-mu")]; if (!it) return;
		var pb = e.target.closest(".vd-muplay");
		if (pb) {
			if (muAudio && muAudio.__id === it.id) { muStop(); return; }
			muStop(); muAudio = new Audio(it.url); muAudio.__id = it.id; muAudio.volume = 0.8;
			muAudio.play().catch(function () { toast("This one could not be played here."); muStop(); });
			muAudio.onended = muStop; pb.innerHTML = "&#10074;&#10074;"; pb.setAttribute("aria-label", "Stop"); return;
		}
		var ab = e.target.closest(".vd-muadd"); if (ab && !ab.disabled) muAdd(it, ab);
		var bb = e.target.closest(".vd-mubin"); if (bb && !bb.disabled) muAdd(it, bb, true);
	});
	$("vd-mu-chips").addEventListener("click", function (e) { var b = e.target.closest("[data-q]"); if (!b) return; MS.q = b.getAttribute("data-q"); $("vd-mu-q").value = ""; mKeep(); muChips(); muSearch(); });
	$("vd-mu-kind").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (!b || b.getAttribute("data-v") === MS.kind) return; MS.kind = b.getAttribute("data-v"); MS.q = (V.MUSIC_CATS[MS.kind] || [[""]])[0][0]; $("vd-mu-q").value = ""; mKeep(); muChips(); muSearch(); });
	$("vd-mu-form").addEventListener("submit", function (e) { e.preventDefault(); var q = $("vd-mu-q").value.trim(); if (!q) return; MS.q = q; mKeep(); muChips(); muSearch(); });
	$("vd-mu-len").onchange = function () { MS.len = this.value; mKeep(); muSearch(); };
	$("vd-mu-more").onclick = function () { muSearch(true); };
	$("vd-mu-ccopy").onclick = function () { var t = V.creditsText(VE.P); if (!t) { toast("Nothing that needs a credit yet."); return; } navigator.clipboard.writeText(t).then(function () { toast("Credits copied: paste them into your video description."); }, function () { $("vd-mu-ctext").select(); }); };
	muChips(); muCredits();
	var muStarted = false;
	app.querySelector("#vd-rail").addEventListener("click", function (e) { var b = e.target.closest('[data-cat="music"]'); if (b && !muStarted) { muStarted = true; muSearch(); } });
	if (UI.cat === "music") { muStarted = true; muSearch(); }   // the page opens on this panel again: do not leave it empty
	VE.freeMedia = function (kind) { UI.cat = "music"; UI.noLeft = false; muStarted = true; relayout(); if (MS.kind !== kind) app.querySelector('#vd-mu-kind [data-v="' + kind + '"]').click(); else muSearch(); };
	$("vd-ft-go").onclick = function () { VE.freeMedia("footage"); };
	VE.on("change", function () { if (!$("vd-mu-cred").hidden) muCredits(); });

	/* ---------- captions: Whisper (transformers.js, word times) listens to the timeline's sound in this browser ---------- */
	var CKEY = "mes-video-editor:caps", CS = { src: "all", lang: "", model: "base", style: "hl", hl: "#facc15", chars: 32, lines: 2, pos: "0.88", size: "0.055" };
	try { Object.assign(CS, JSON.parse(localStorage.getItem(CKEY) || "{}")); } catch (x) { /* ignore */ }
	function cKeep() { try { localStorage.setItem(CKEY, JSON.stringify(CS)); } catch (x) { /* ignore */ } }
	(function () {
		var opt = function (q, cur) { return '<option value="' + q[0] + '"' + (String(q[0]) === String(cur) ? " selected" : "") + ">" + esc(q[1]) + "</option>"; };
		$("vd-cap-lang").innerHTML = V.CAP_LANGS.map(function (q) { return opt(q, CS.lang); }).join("");
		$("vd-cap-model").innerHTML = Object.keys(V.CAP_MODELS).map(function (k) { return opt([k, V.CAP_MODELS[k].name], CS.model); }).join("");
		$("vd-cap-style").innerHTML = V.CAP_STYLES.map(function (q) { return opt(q, CS.style); }).join("");
		$("vd-cap-src").value = CS.src; $("vd-cap-hl").value = CS.hl; $("vd-cap-chars").value = CS.chars; $("vd-cap-lines").value = String(CS.lines); $("vd-cap-pos").value = CS.pos; $("vd-cap-size").value = CS.size;
		function hlRow() { $("vd-cap-hlrow").hidden = !(CS.style === "hl" || CS.style === "box"); }
		hlRow();
		[["src", "vd-cap-src"], ["lang", "vd-cap-lang"], ["model", "vd-cap-model"], ["style", "vd-cap-style"], ["hl", "vd-cap-hl"], ["chars", "vd-cap-chars"], ["lines", "vd-cap-lines"], ["pos", "vd-cap-pos"], ["size", "vd-cap-size"]].forEach(function (q) {
			$(q[1]).addEventListener("change", function () { var v = this.value; CS[q[0]] = q[0] === "chars" ? V.clamp(parseInt(v, 10) || 32, 12, 80) : q[0] === "lines" ? +v : v; cKeep(); hlRow(); });
		});
	})();
	var capJob = null, asr = null, asrKey = "";
	function capProg(msg, f) { $("vd-cap-prog").hidden = false; $("vd-cap-msg").textContent = msg; $("vd-cap-bar").value = f == null ? 0 : Math.max(0, Math.min(1, f)); }
	async function loadAsr(job) {
		var M = V.CAP_MODELS[CS.model] || V.CAP_MODELS.base, gpu = false;
		try { gpu = !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch (e) { gpu = false; }
		var key = M.id + (gpu ? "|gpu" : "|cpu"); if (asr && asrKey === key) return asr;
		capProg("Loading speech recognition…", 0);
		var imp = new Function("u", "return import(u)"), T = await imp("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js").catch(function () { return imp("https://unpkg.com/@huggingface/transformers@3.7.6/dist/transformers.min.js"); });
		var files = {}, cb = function (p) {
			if (job.cancel || p.status !== "progress" || !p.file) return; files[p.file] = [p.loaded || 0, p.total || 0]; var a = 0, b = 0; for (var k in files) { a += files[k][0]; b += files[k][1]; }
			capProg("Downloading the speech model (once; your browser keeps it)… " + (a / 1e6).toFixed(0) + (b ? " of " + (b / 1e6).toFixed(0) : "") + " MB", b ? a / b : 0);
		};
		try { asr = await T.pipeline("automatic-speech-recognition", M.id, gpu ? { device: "webgpu", dtype: { encoder_model: "fp32", decoder_model_merged: "q4" }, progress_callback: cb } : { device: "wasm", dtype: "q8", progress_callback: cb }); }
		catch (e) { if (!gpu) throw e; asr = await T.pipeline("automatic-speech-recognition", M.id, { device: "wasm", dtype: "q8", progress_callback: cb }); key = M.id + "|cpu"; }
		asrKey = key; asr.__gpu = /gpu/.test(key); return asr;
	}
	// the stretch of the timeline to listen to
	function capRange() {
		var d = V.duration(VE.P), m = VE.P.marks || {};
		if (CS.src === "marks") { if (!(m.in != null && m.out != null && m.out > m.in)) throw new Error("Set an In mark (I) and an Out mark (O) first, or choose “The whole video”."); return [m.in, m.out]; }
		if (CS.src === "sel") { var sel = VE.selected(); if (!sel.length) throw new Error("Select the clips to caption first, or choose “The whole video”."); return [Math.min.apply(null, sel.map(function (c) { return c.start; })), Math.max.apply(null, sel.map(V.end))]; }
		return [0, d];
	}
	// the mixed sound of [a, b] as 16 kHz mono (what Whisper wants), in 20 s pieces
	async function capAudio(a, b, job) {
		var out = new Float32Array(Math.ceil((b - a) * 16000)), step = 20;
		for (var t = a; t < b - 1e-6; t += step) {
			if (job.cancel) throw new Error("Cancelled");
			capProg("Getting the sound… " + V.tc(t - a, VE.P.fps).split(";")[0] + " of " + V.tc(b - a, VE.P.fps).split(";")[0], (t - a) / (b - a) * 0.15);
			var n = Math.round(Math.min(step, b - t) * 48000), mx = await VE.mixAudio(t, n), L = mx[0], R = mx[1], o = Math.round((t - a) * 16000), k = n / 3 | 0;
			for (var i = 0; i < k && o + i < out.length; i++) { var j = i * 3; out[o + i] = (L[j] + L[j + 1] + L[j + 2] + R[j] + R[j + 1] + R[j + 2]) / 6; }
		}
		return out;
	}
	function capTrack() {
		var tr = VE.P.tracks.filter(function (x) { return x.name === "Captions" && !x.lock; })[0];
		if (!tr) { tr = VE.addTrack("v"); tr.name = "Captions"; }
		return tr;
	}
	function capClip(tr, a, b, s, w) {
		return V.clipDefaults({ id: V.uid("c"), type: "text", track: tr.id, start: a, in: 0, out: Math.max(0.2, b - a), fin: 0, fout: 0, x: 0.5, y: +CS.pos,
			text: { s: s, size: +CS.size, bgOn: true, bgOp: 0.6, wrap: 0.9, shadow: true, cap: { style: CS.style, hl: CS.hl, w: w } } });
	}
	// put new caption clips on the Captions layer, replacing captions already there in [a, b]
	function placeCaps(list, a, b) {
		var tr = capTrack();
		VE.P.clips = VE.P.clips.filter(function (c) { return !(c.track === tr.id && V.isCap(c) && c.start < b - 1e-6 && V.end(c) > a + 1e-6); });
		var n = 0; list.forEach(function (c) { if (V.canPlace(VE.P, tr.id, c.start, V.dur(c))) { c.track = tr.id; VE.P.clips.push(c); n++; } });
		return n;
	}
	$("vd-cap-go").onclick = async function () {
		if (capJob) return;
		var job = capJob = { cancel: false }; $("vd-cap-go").disabled = true; $("vd-cap-stop").hidden = false;
		try {
			var r = capRange(), a = r[0], b = r[1]; if (!(b - a > 0.5)) throw new Error("There is nothing to listen to: add a video or sound first.");
			if (!VE.P.clips.some(function (c) { return VE.hasSound(c); })) throw new Error("No clip on the timeline has sound.");
			var audio = await capAudio(a, b, job), p = await loadAsr(job); if (job.cancel) throw new Error("Cancelled");
			var total = audio.length / 16000, blocks = V.capBlocks(total, 120, 5), words = [], t0 = Date.now();
			for (var i = 0; i < blocks.length; i++) {
				if (job.cancel) throw new Error("Cancelled");
				var bl = blocks[i], el = (Date.now() - t0) / 1000, done = bl.s / total, left = i && done > 0 ? el / done * (1 - done) : 0;
				capProg("Listening (" + (p.__gpu ? "graphics card" : "processor") + ")… " + V.tc(bl.s, VE.P.fps).split(";")[0] + " of " + V.tc(total, VE.P.fps).split(";")[0] + (left ? " · about " + Math.ceil(left / 60) + " min left" : ""), 0.15 + 0.85 * done);
				await new Promise(function (res) { setTimeout(res, 0); });
				var o = { return_timestamps: "word", chunk_length_s: 30, stride_length_s: 5 }; if (CS.lang) { o.language = CS.lang; o.task = "transcribe"; }
				var res = await p(audio.subarray(Math.floor(bl.s * 16000), Math.floor(bl.e * 16000)), o);
				words = words.concat(V.capWordsFrom(res.chunks, a + bl.s, a + bl.keepFrom, a + bl.keepTo));
			}
			if (!words.length) throw new Error("No speech was found in that part.");
			words = V.capTrimWords(words, V.capFrames(audio), a);   // no word shown over silence
			var tr = capTrack(), list = V.capChunks(words, { maxChars: CS.chars, lines: CS.lines }).map(function (ch) { return capClip(tr, ch.a, ch.b, ch.txt, ch.w); });
			var n = placeCaps(list, a, b); VE.commit("Make captions");
			toast(n + " captions made (" + words.length + " words). Click one to fix a word or change its look.", 5000);
			$("vd-cap-prog").hidden = true;
		} catch (e) {
			if (/Cancelled/.test(e.message)) $("vd-cap-prog").hidden = true; else capProg((e && e.message) || String(e), 0);
		} finally { capJob = null; $("vd-cap-go").disabled = false; $("vd-cap-stop").hidden = true; }
	};
	$("vd-cap-stop").onclick = function () { if (capJob) { capJob.cancel = true; capProg("Stopping after this part…", +$("vd-cap-bar").value); } };
	$("vd-cap-apply").onclick = function () {
		var L = V.capList(VE.P); if (!L.length) { toast("There are no captions yet."); return; }
		L.forEach(function (c) { c.text.cap.style = CS.style; c.text.cap.hl = CS.hl; c.text.size = +CS.size; c.y = +CS.pos; });
		VE.commit("Caption look"); toast("Changed " + L.length + " captions.");
	};
	function capSave(kind) {
		// the whole project, also while a group is open, with the captions inside groups at their timeline times
		if (!V.capCues(VE.root).length) { toast("There are no captions yet."); return; }
		var txt = kind === "srt" ? V.toSRT(VE.root) : V.toVTT(VE.root);
		download(new Blob([txt], { type: kind === "srt" ? "application/x-subrip" : "text/vtt" }), (VE.root.name || "video").replace(/[\\/:*?"<>|]+/g, "-") + "." + kind);
	}
	$("vd-cap-srt").onclick = function () { capSave("srt"); }; $("vd-cap-vtt").onclick = function () { capSave("vtt"); };
	$("vd-cap-imp").onclick = function () { $("vd-cap-file").click(); };
	$("vd-cap-file").onchange = function () {
		var f = this.files && this.files[0]; this.value = ""; if (!f) return;
		f.text().then(function (t) {
			var subs = V.parseSubs(t); if (!subs.length) { toast("No captions found in that file."); return; }
			var tr = capTrack(), list = subs.map(function (q) { var cap = V.capRetime({ w: [] }, q.s.replace(/\n/g, " "), q.b - q.a); return capClip(tr, q.a, q.b, q.s.replace(/\n/g, " "), cap.w); });
			var n = placeCaps(list, subs[0].a, subs[subs.length - 1].b); VE.commit("Open captions");
			toast(n + " captions added from " + f.name + ". Words light up evenly spread, since the file has no word times.", 5000);
		});
	};
	// search the captions: every hit with its time; click = jump there (empty box = the whole transcript, the line being spoken is marked)
	var capQT = 0, capNowId = null;
	function capFind() {
		var q = $("vd-cap-q").value, R = V.capSearch(VE.P, q), box = $("vd-cap-res"), all = V.capList(VE.P).length;
		$("vd-cap-qn").textContent = !all ? "No captions yet: make them above." : q.trim() ? (R.length ? R.length + " place" + (R.length > 1 ? "s" : "") + " · click one to jump there" : "Not found") : all + " captions · click a line to jump there";
		box.innerHTML = R.slice(0, 400).map(function (r) {
			var h = "", at = 0; r.hl.forEach(function (x) { h += esc(r.s.slice(at, x[0])) + "<mark>" + esc(r.s.slice(x[0], x[1])) + "</mark>"; at = x[1]; }); h += esc(r.s.slice(at));
			return '<button type="button" role="listitem" data-id="' + r.id + '" data-t="' + r.t + '"><span class="vd-crt">' + esc(V.tc(r.t, VE.P.fps).split(";")[0] + "." + Math.floor((r.t % 1) * 10 + 1e-6)) + "</span><span>" + h + "</span></button>";
		}).join("") + (R.length > 400 ? '<p class="vd-sub">… and ' + (R.length - 400) + " more: type more words.</p>" : "");
		capNowId = null; capNow();
	}
	function capNow() {
		var c = V.capList(VE.P).filter(function (x) { return V.active(x, VE.t); })[0], id = c ? c.id : null; if (id === capNowId) return; capNowId = id;
		$("vd-cap-res").querySelectorAll("button").forEach(function (b) { b.classList.toggle("is-now", b.getAttribute("data-id") === id); });
	}
	$("vd-cap-q").addEventListener("input", function () { clearTimeout(capQT); capQT = setTimeout(capFind, 120); });
	$("vd-cap-q").addEventListener("keydown", function (e) { if (e.key === "Enter") { var b = $("vd-cap-res").querySelector("button"); if (b) b.click(); e.preventDefault(); } if (e.key === "Escape" && this.value) { this.value = ""; capFind(); e.stopPropagation(); } });
	$("vd-cap-res").addEventListener("click", function (e) {
		var b = e.target.closest("button[data-t]"); if (!b) return; var t = +b.getAttribute("data-t");
		if (P.playing) P.pause(); P.seek(t); VE.tl.reveal(t); VE.sel = [b.getAttribute("data-id")]; VE.emit("select");
	});
	VE.on("change", function () { clearTimeout(capQT); capQT = setTimeout(capFind, 200); });
	VE.on("time", capNow);
	capFind();
	// existing captions: listen to their sound again (no speech model needed), trim each word to where it is really said, and re-split the lines
	$("vd-cap-fix").onclick = async function () {
		var L = V.capList(VE.P); if (!L.length) { toast("There are no captions yet."); return; }
		if (capJob) return; var job = capJob = { cancel: false }, btn = this; btn.disabled = true;
		try {
			var a = L[0].start, b = V.end(L[L.length - 1]), words = [];
			L.forEach(function (c) { (c.text.cap.w || []).forEach(function (x) { words.push({ w: x[0], a: c.start + x[1], b: c.start + x[2] }); }); });
			var audio = await capAudio(a, b, job); words = V.capTrimWords(words, V.capFrames(audio), a);
			var keep = JSON.parse(JSON.stringify(L[0])), tr = V.track(VE.P, L[0].track);
			var list = V.capChunks(words, { maxChars: CS.chars, lines: CS.lines }).map(function (ch) {
				var c = V.clipDefaults(Object.assign(JSON.parse(JSON.stringify(keep)), { id: V.uid("c"), start: ch.a, in: 0, out: Math.max(0.2, ch.b - ch.a) }));
				c.text.s = ch.txt; c.text.cap.w = ch.w; return c;
			});
			var ids = {}; L.forEach(function (c) { ids[c.id] = 1; }); VE.P.clips = VE.P.clips.filter(function (c) { return !ids[c.id]; });
			var n = 0; list.forEach(function (c) { if (V.canPlace(VE.P, tr.id, c.start, V.dur(c))) { c.track = tr.id; VE.P.clips.push(c); n++; } });
			VE.commit("Fix caption timing"); $("vd-cap-prog").hidden = true;
			toast("Caption timing fixed: " + n + " captions, none shown over silence (Ctrl+Z undoes it).", 5000);
		} catch (e) { if (/Cancelled/.test(e.message)) $("vd-cap-prog").hidden = true; else capProg(e.message || String(e), 0); }
		finally { capJob = null; btn.disabled = false; }
	};
	$("vd-cap-del").onclick = function () {
		var L = V.capList(VE.P); if (!L.length) { toast("There are no captions yet."); return; }
		VE.P.clips = VE.P.clips.filter(function (c) { return !V.isCap(c); }); VE.commit("Delete captions"); toast(L.length + " captions deleted (Ctrl+Z brings them back).");
	};

	/* ---------- library cards: titles, transitions, audio and visual effects ---------- */
	var TITLES = [
		{ id: "title", name: "Title", desc: "Text in a box", y: 0.82, text: {} },
		{ id: "headline", name: "Big headline", desc: "Large, outlined, no box", y: 0.45, text: { s: "Big headline", size: 0.14, bgOn: false, outline: 1.5 } },
		{ id: "lower", name: "Lower third", desc: "Name and role", x: 0.24, y: 0.84, text: { s: "Your Name\nWhat you do", size: 0.05, align: "left", bg: "#0f172a", bgOp: 0.82 } },
		{ id: "caption", name: "Caption", desc: "A subtitle line", y: 0.9, text: { s: "Caption text", size: 0.048, bold: false, bgOp: 0.6 } },
		{ id: "callout", name: "Callout", desc: "Coloured note", x: 0.76, y: 0.2, text: { s: "Look here!", size: 0.06, bg: "#e11d48", bgOp: 0.95 } },
		{ id: "step", name: "Step label", desc: "Top left corner", x: 0.14, y: 0.1, text: { s: "Step 1", size: 0.055, bg: "#1d4ed8", bgOp: 0.95 } },
		{ id: "end", name: "End card", desc: "Centred, 5 s", y: 0.5, dur: 5, text: { s: "Thanks for watching!\nmes.fm", size: 0.08, bgOp: 0.7 } }
	];
	// timers: titles whose text is a running clock (count up, countdown, stopwatch). TM = settings, sample = what the card shows
	var TB = { font: "Arial, Helvetica, sans-serif", wrap: 0 };
	var TIMERS = [
		{ id: "up", name: "Count up", desc: "0:00, 0:01, 0:02 ...", sample: "0:07", y: 0.12, dur: 10, text: Object.assign({ s: "Count up", size: 0.08, tm: { mode: "up" } }, TB) },
		{ id: "down", name: "Countdown", desc: "Reaches 0 when the clip ends", sample: "0:10", y: 0.12, dur: 10, text: Object.assign({ s: "Countdown", size: 0.08, tm: { mode: "down", fit: true } }, TB) },
		{ id: "stop", name: "Stopwatch", desc: "With hundredths: 00:07.42", sample: "00:07.42", y: 0.12, dur: 10, text: Object.assign({ s: "Stopwatch", size: 0.08, tm: { mode: "up", fmt: "mmss", dec: 2 } }, TB) },
		{ id: "ms", name: "Milliseconds", desc: "0:07.425", sample: "0:07.425", y: 0.12, dur: 10, text: Object.assign({ s: "Milliseconds", size: 0.07, tm: { mode: "up", dec: 3 } }, TB) },
		{ id: "msg", name: "Countdown + message", desc: "5, 4, 3, 2, 1, Time's up!", sample: "5", y: 0.5, dur: 7, text: Object.assign({ s: "Countdown", size: 0.16, bgOn: false, outline: 1.5, tm: { mode: "down", from: 5, fmt: "s", end: "Time's up!" } }, TB) },
		{ id: "big", name: "Big centred timer", desc: "Large, outlined, no box", sample: "1:23", y: 0.5, dur: 10, text: Object.assign({ s: "Timer", size: 0.22, bgOn: false, outline: 1.5, tm: { mode: "up" } }, TB) },
		{ id: "corner", name: "Corner timer", desc: "Small, top right", sample: "0:42", x: 0.92, y: 0.07, dur: 10, text: Object.assign({ s: "Timer", size: 0.045, bgOp: 0.65, tm: { mode: "up" } }, TB) },
		{ id: "hours", name: "Hours", desc: "h:mm:ss, for long videos", sample: "1:02:03", y: 0.12, dur: 10, text: Object.assign({ s: "Hours", size: 0.07, tm: { mode: "up", fmt: "hmmss" } }, TB) },
		{ id: "label", name: "Time with a label", desc: "Time left: 2:00", sample: "Left 2:00", y: 0.12, dur: 10, text: Object.assign({ s: "Time left", size: 0.07, tm: { mode: "down", fit: true, pre: "Time left: " } }, TB) }
	];
	var SHAPES = [
		{ id: "arrow", name: "Arrow", desc: "Point at something", x: 0.42, y: 0.42, rot: 30, shape: { k: "arrow" }, svg: '<path d="M6 30 L34 10" stroke="#e11d48" stroke-width="4" stroke-linecap="round"/><path d="M38 7 L26 9 L33 17 Z" fill="#e11d48"/>' },
		{ id: "arrow2", name: "Double arrow", desc: "Both ends", shape: { k: "arrow", heads: "both", color: "#f59e0b" }, svg: '<path d="M9 20 H35" stroke="#f59e0b" stroke-width="4"/><path d="M41 20 L31 14 V26 Z M3 20 L13 14 V26 Z" fill="#f59e0b"/>' },
		{ id: "line", name: "Line", desc: "Underline or connect", y: 0.6, shape: { k: "line", color: "#facc15" }, svg: '<path d="M5 28 H39" stroke="#facc15" stroke-width="4" stroke-linecap="round"/>' },
		{ id: "rect", name: "Box", desc: "Outline round something", shape: { k: "rect", w: 0.3, h: 0.25, round: 0.08 }, svg: '<rect x="6" y="9" width="32" height="22" rx="3" fill="none" stroke="#e11d48" stroke-width="3.5"/>' },
		{ id: "bar", name: "Bar", desc: "Solid rectangle, any size", y: 0.8, shape: { k: "rect", w: 0.5, h: 0.07, round: 0.15, fillOn: true, fill: "#e11d48", fillOp: 1, lw: 0, shadow: false }, svg: '<rect x="3" y="15" width="38" height="10" rx="2" fill="#e11d48"/>' },
		{ id: "ellipse", name: "Circle", desc: "Ring round something", shape: { k: "ellipse", w: 0.18, h: 0.28 }, svg: '<ellipse cx="22" cy="20" rx="15" ry="12" fill="none" stroke="#e11d48" stroke-width="3.5"/>' },
		{ id: "highlight", name: "Highlight", desc: "See-through marker", shape: { k: "highlight", w: 0.35, h: 0.08, fill: "#fde047", fillOp: 0.38, round: 0.2 }, svg: '<rect x="4" y="14" width="36" height="12" rx="3" fill="#fde047" opacity="0.6"/><path d="M8 20 H36" stroke="#e5e7eb" stroke-width="2"/>' },
		{ id: "spotlight", name: "Spotlight", desc: "Darken the rest", dur: 3, shape: { k: "spotlight", w: 0.32, h: 0.3, oval: true, lw: 0, dark: 0.62 }, svg: '<rect x="2" y="4" width="40" height="32" rx="3" fill="#000" opacity="0.7"/><ellipse cx="22" cy="20" rx="11" ry="9" fill="#e5e7eb"/>' },
		{ id: "pixelate", name: "Hide (pixelate)", desc: "Blur out a name or face", shape: { k: "pixelate", w: 0.2, h: 0.12, round: 0, px: 0.025 }, svg: '<g fill="#94a3b8"><rect x="8" y="10" width="7" height="7"/><rect x="22" y="10" width="7" height="7" fill="#64748b"/><rect x="15" y="17" width="7" height="7" fill="#cbd5e1"/><rect x="29" y="17" width="7" height="7"/><rect x="8" y="24" width="7" height="7" fill="#64748b"/><rect x="22" y="24" width="7" height="7" fill="#cbd5e1"/><rect x="15" y="10" width="7" height="7" fill="#475569"/><rect x="29" y="10" width="7" height="7" fill="#cbd5e1"/><rect x="15" y="24" width="7" height="7" fill="#94a3b8"/><rect x="29" y="24" width="7" height="7" fill="#475569"/><rect x="8" y="17" width="7" height="7" fill="#475569"/><rect x="22" y="17" width="7" height="7" fill="#94a3b8"/></g>' },
		{ id: "badge", name: "Number badge", desc: "Step 1, 2, 3 ...", x: 0.2, y: 0.25, shape: { k: "badge", h: 0.1, fill: "#1d4ed8", color: "#1d4ed8", n: 1 }, svg: '<circle cx="22" cy="20" r="14" fill="#1d4ed8" stroke="#fff" stroke-width="2"/><text x="22" y="26" text-anchor="middle" font-family="Arial" font-weight="700" font-size="17" fill="#fff">1</text>' }
	];
	var ANIM_ICO = { autozoom: "&#9673;", zoomin: "&#8853;", zoomout: "&#8854;", zoompan: "&#11034;", "slidein-l": "&#8680;", "slidein-r": "&#8678;", "slidein-b": "&#8679;", "slideout-l": "&#8678;", "slideout-r": "&#8680;", fadein: "&#9680;", fadeout: "&#9681;", scaleup: "&#10530;", scaledown: "&#10529;", popin: "&#10040;", spin: "&#10227;", tilt: "&#8635;", custom: "&#10148;" };
	var CARDS = {
		titles: TITLES.map(function (t) { return { id: t.id, name: t.name, desc: t.desc, title: t }; }),
		timers: TIMERS.map(function (t) { return { id: t.id, name: t.name, desc: t.desc, title: t }; }),
		shapes: SHAPES.map(function (s) { return { id: s.id, name: s.name, desc: s.desc, preset: s, svg: s.svg }; }),
		trans: [
			{ id: "fin", ico: "&#9698;", name: "Fade in", desc: "From black / silence" }, { id: "fout", ico: "&#9699;", name: "Fade out", desc: "To black / silence" },
			{ id: "fboth", ico: "&#9670;", name: "Fade in and out", desc: "Both ends" }, { id: "xfade", ico: "&#10697;", name: "Cross-fade", desc: "From the clip right before" },
			{ id: "nofade", ico: "&#9634;", name: "No fades", desc: "Remove fades and cross-fades" }
		],
		afx: [
			{ id: "voice", ico: "&#127897;", name: "Even out a voice", desc: "Leveler + compressor", snd: 1 }, { id: "level", ico: "&#8660;", name: "Leveler", desc: "Auto-level over time", snd: 1 },
			{ id: "comp", ico: "&#9636;", name: "Compressor", desc: "Tames the loud peaks", snd: 1 }, { id: "noise", ico: "&#10024;", name: "Remove noise", desc: "Hum, hiss, room noise (AI)", snd: 1 },
			{ id: "duck", ico: "&#127925;", name: "Ducking", desc: "Music dips under a voice", snd: 1 }, { id: "norm", ico: "&#128266;", name: "Normalize loudness", desc: "To -16 LUFS (or your choice)", snd: 1 },
			{ id: "afin", ico: "&#9698;", name: "Fade in", desc: "Sound and picture", snd: 1 }, { id: "afout", ico: "&#9699;", name: "Fade out", desc: "Sound and picture", snd: 1 },
			{ id: "ear", ico: "&#127911;", name: "Fix sound in one ear", desc: "Plays it in both ears", snd: 1 }, { id: "sep", ico: "&#9986;", name: "Separate video and audio", desc: "Sound on its own track" }, { id: "off", ico: "&#10006;", name: "Remove audio effects", desc: "Leveler, compressor, ducking", snd: 1 }
		],
		vfx: [
			{ id: "fit", ico: "&#9634;", name: "Fit the frame", desc: "Whole picture, bars if needed" }, { id: "fill", ico: "&#9635;", name: "Fill the frame", desc: "No bars, edges cut" },
			{ id: "pip", ico: "&#9703;", name: "Picture in picture", desc: "Small, bottom right" }, { id: "pipl", ico: "&#9702;", name: "Picture in picture", desc: "Small, bottom left" },
			{ id: "centre", ico: "&#10753;", name: "Centre", desc: "Back to the middle" }, { id: "half", ico: "&#9681;", name: "Half see-through", desc: "Opacity 50%" },
			{ id: "solid", ico: "&#9679;", name: "Solid", desc: "Opacity 100%" }, { id: "nocrop", ico: "&#8862;", name: "Reset crop", desc: "Show it all again" },
			{ id: "px3d", ico: "&#9636;", name: "3D parallax", desc: "Fake 3D camera move through a picture (AI depth)" }, { id: "nopx3d", ico: "&#9634;", name: "No 3D parallax", desc: "Back to the flat picture" }, { id: "ascii", ico: "&#9618;", name: "ASCII art", desc: "The picture made of letters" }, { id: "noascii", ico: "&#9634;", name: "No ASCII look", desc: "Back to the normal picture" }
		],
		fx: (window.MESVfx ? window.MESVfx.KINDS : []).map(function (K) { return { id: K.k, name: K.name, desc: K.desc + (K.snd ? " + " + K.snd + " sound" : ""), ico: K.ico, fx: K }; }),
		bg: (window.MESShaders ? window.MESShaders.LIST : []).map(function (q) { return { id: q.id, name: q.name, desc: q.cat, tags: q.tags, ico: "" }; }),
		anim: V.ANIM_PRESETS.map(function (q) { return { id: q.id, name: q.name, desc: q.desc, ico: ANIM_ICO[q.id] || "&#10148;" }; })
	};
	function cardHtml(cat, c) {
		var vis = cat === "bg" ? '<canvas width="208" height="117" data-bgth="' + c.id + '"></canvas>' : cat === "timers" ? '<span class="vd-cvtm">' + esc(c.title.sample) + "</span>" : cat === "shapes" ? '<svg viewBox="0 0 44 40" width="44" height="40">' + c.svg + "</svg>" : cat === "titles" ? '<span style="font:' + (c.title.text.bold === false ? "400" : "700") + " " + Math.round(10 + (c.title.text.size || 0.09) * 70) + "px Arial,sans-serif;color:#fff;padding:0 0.3em;border-radius:3px;" + (c.title.text.bgOn === false ? "text-shadow:0 0 3px #000,0 0 1px #000;" : "background:" + (c.title.text.bg || "#000") + ";") + '">' + esc(c.name.split(" ")[0]) + "</span>" : c.ico;
		return '<button type="button" class="vd-card" data-card="' + cat + ":" + c.id + '" title="' + esc(c.desc) + '"><span class="vd-cv" aria-hidden="true">' + vis + "</span><b>" + esc(c.name) + "</b><small>" + esc(c.desc) + "</small></button>";
	}
	app.querySelectorAll("[data-cards]").forEach(function (box) { var cat = box.getAttribute("data-cards"); box.innerHTML = CARDS[cat].map(function (c) { return cardHtml(cat, c); }).join(""); });
	// the background cards: a picture of each, drawn a few at a time when the panel is first seen; the one under the pointer moves
	(function () {
		var A = window.MESShaders, pane = app.querySelector('[data-pane="bg"]'), q = $("vd-bg-q"); if (!A || !pane) return;
		var cvs = [].slice.call(pane.querySelectorAll("[data-bgth]")), looks = {}, hot = null, t0 = 0, busy = false; A.LIST.forEach(function (s) { looks[s.id] = A.fromId(s.id); });
		function paint(cv, t) { var id = cv.getAttribute("data-bgth"), im = A.shared().drawPhase(looks[id], A.phaseAt(looks[id], t + 0.12 * A.loopLen(looks[id])), cv.width, cv.height + 1); if (im) cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height); return !!im; }
		function seen(cv) { var r = cv.getBoundingClientRect(); return r.width > 0 && r.bottom > -100 && r.top < window.innerHeight + 100; }
		function step() {
			busy = false; if (pane.hidden || !A.shared().ok()) return;
			var left = cvs.filter(function (cv) { return !cv.__ok && seen(cv); }), n = 0, more = left.length > 0;
			for (var i = 0; i < left.length && n < 2; i++) { var id = left[i].getAttribute("data-bgth"); if (!A.shared().ready(id)) continue; if (A.shared().failed(id) || paint(left[i], 0)) { left[i].__ok = 1; n++; } }
			if (hot && hot.__ok && !P.playing) { paint(hot, (performance.now() - t0) / 1000); more = true; }
			if (more) go();
		}
		function go() { if (busy) return; busy = true; if (hot) requestAnimationFrame(step); else setTimeout(step, 30); }
		function filter() { var ok = {}; A.search(q.value).forEach(function (s) { ok[s.id] = 1; }); var n = 0; cvs.forEach(function (cv) { var c = cv.closest(".vd-card"); c.hidden = !ok[cv.getAttribute("data-bgth")]; if (!c.hidden) n++; }); $("vd-bg-none").hidden = n > 0; go(); }
		q.addEventListener("input", filter); pane.addEventListener("scroll", go, { passive: true }); pane.parentNode.addEventListener("scroll", go, { passive: true });
		pane.addEventListener("pointerover", function (e) { var c = e.target.closest(".vd-card"), cv = c && c.querySelector("[data-bgth]"); if (cv === hot || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return; hot = cv; t0 = performance.now(); if (cv) go(); });
		pane.addEventListener("pointerleave", function () { hot = null; });
		new MutationObserver(function () { if (!pane.hidden) go(); }).observe(pane, { attributes: true, attributeFilter: ["hidden"] }); if (!pane.hidden) go();
	})();
	var fxs = $("vd-fxsnd"); if (fxs) { fxs.checked = UI.fxSnd !== false; fxs.onchange = function () { UI.fxSnd = fxs.checked; saveUI(); }; }
	var trd = $("vd-trdur"); trd.value = String(UI.trDur || 1); trd.onchange = function () { UI.trDur = +trd.value; saveUI(); };
	function cardOf(key) { var k = key.split(":"); return { cat: k[0], c: CARDS[k[0]].filter(function (x) { return x.id === k[1]; })[0] }; }
	// use a card on clips (the selected ones, or the clip it was dropped on); a title card makes a title (at the drop place)
	function applyCard(key, clips, drop) {
		var q = cardOf(key), cat = q.cat, cd = q.c; if (!cd) return;
		if (cat === "titles" || cat === "timers") { VE.addTitle(cd.title, drop ? drop.t : null, drop ? drop.track : null); return; }
		if (cat === "shapes") { VE.addShape(cd.preset, drop ? drop.t : null, drop ? drop.track : null); return; }
		if (cat === "bg") { VE.addBackground(window.MESShaders.fromId(cd.id), drop ? drop.t : null, drop ? drop.track : null); return; }
		if (cat === "fx") { VE.addEffect(cd.id, drop ? drop.t : null, drop ? drop.track : null); return; }
		if (cat === "anim") {
			var tgt = (clips || VE.selected()).filter(function (c) { var tr = V.track(VE.P, c.track); return c.type !== "audio" && !(tr && tr.lock); })[0];
			if (!tgt) { toast("Select a video, picture or title first (or drag the animation onto one)."); return; }
			if (cd.id === "autozoom") { VE.sel = [tgt.id]; VE.emit("select"); VE.autoZoom(tgt); return; }
			VE.addAnim(cd.id, tgt, drop && drop.t != null ? drop.t : null); return;
		}
		var list = (clips || VE.selected()).filter(function (c) { var tr = V.track(VE.P, c.track); return !(tr && tr.lock); });
		if (cd.snd) list = list.filter(VE.hasSound);
		if (cat === "vfx") list = list.filter(function (c) { return c.type !== "audio"; });
		if (cd.id === "sep") { VE.separate(list); return; }
		if (!list.length) { toast(cd.snd ? "Select a clip with sound first (or drag the card onto one)." : cat === "vfx" ? "Select a video, picture or title first (or drag the card onto one)." : "Select a clip first (or drag the card onto one)."); return; }
		VE.sel = list.map(function (c) { return c.id; }); VE.emit("select");
		var d = UI.trDur || 1;
		function fx(c, g, patch) { var A = V.afxOf(c); c.afx = c.afx || {}; c.afx[g] = Object.assign(A[g], patch); }
		if (cd.id === "noise") { denoise(list); return; }
		if (cd.id === "norm") { normalize(list); return; }
		if (cd.id === "ear") { VE.fixEar(list); return; }
		list.forEach(function (c) {
			var len = V.dur(c), m = VE.media(c.media);
			switch (cd.id) {
				case "fin": case "afin": c.fin = Math.min(d, len); break;
				case "fout": case "afout": c.fout = Math.min(d, len); break;
				case "fboth": c.fin = Math.min(d, len / 2); c.fout = Math.min(d, len / 2); break;
				case "xfade": var pv = V.prevTouching(VE.P, c); if (pv) c.xin = Math.min(d, V.dur(pv), len); break;
				case "nofade": c.fin = 0; c.fout = 0; c.xin = 0; break;
				case "voice": fx(c, "level", { on: true, target: -20 }); fx(c, "comp", { on: true, thr: -26, ratio: 3 }); break;
				case "level": fx(c, "level", { on: true }); break;
				case "comp": fx(c, "comp", { on: true }); break;
				case "duck": fx(c, "duck", { on: true }); break;
				case "off": c.afx = null; break;
				case "fit": c.scale = 1; c.x = 0.5; c.y = 0.5; break;
				case "fill": if (m && m.w) { c.scale = Math.max(VE.P.w / m.w, VE.P.h / m.h) / Math.min(VE.P.w / m.w, VE.P.h / m.h); c.x = 0.5; c.y = 0.5; } break;
				case "pip": c.scale = 0.3; c.x = 0.82; c.y = 0.8; break;
				case "pipl": c.scale = 0.3; c.x = 0.18; c.y = 0.8; break;
				case "centre": c.x = 0.5; c.y = 0.5; break;
				case "half": c.op = 0.5; break; case "solid": c.op = 1; break;
				case "nocrop": c.crop = { l: 0, t: 0, r: 0, b: 0 }; break;
				case "ascii": if (c.type !== "text" && c.type !== "shape") { c.ascii = Object.assign({ cols: 100, set: "standard", color: "mono" }, c.ascii || {}, { on: true }); loadAscii(); } break;
				case "noascii": if (c.ascii) c.ascii.on = false; break;
				case "px3d": if (isPic(c)) { c.px = Object.assign({ preset: "push", amt: 1, mode: "split", n: 4, ratio: 5 }, c.px || {}, { on: true }); loadPx(); } break;
				case "nopx3d": if (c.px) c.px.on = false; break;
			}
		});
		if (cd.id === "xfade" && !list.some(function (c) { return c.xin > 0; })) toast("A cross-fade needs the clip to start right where another clip on its track ends.");
		VE.commit(cd.name);
		if (cd.snd && cd.id !== "off" && !/^af/.test(cd.id)) { if (UI.noRight) { UI.noRight = false; relayout(); } toast(cd.name + " is on for " + list.length + " clip" + (list.length > 1 ? "s" : "") + ". Change its settings in the properties on the right.", 5000); }
	}
	var cdrag = null;
	app.addEventListener("pointerdown", function (e) {
		var cb = e.target.closest(".vd-card"); if (!cb || e.button > 0) return;
		cdrag = { key: cb.getAttribute("data-card"), x: e.clientX, y: e.clientY, on: false, id: e.pointerId }; e.preventDefault(); cb.focus();
	});
	document.addEventListener("pointermove", function (e) {
		if (!cdrag || e.pointerId !== cdrag.id) return;
		if (!cdrag.on && Math.hypot(e.clientX - cdrag.x, e.clientY - cdrag.y) < 6) return;
		if (!cdrag.on) { cdrag.on = true; var g = cdrag.ghost = document.createElement("div"); g.className = "vd-ghost"; g.textContent = cardOf(cdrag.key).c.name; app.appendChild(g); }
		cdrag.ghost.style.left = e.clientX + 12 + "px"; cdrag.ghost.style.top = e.clientY + 8 + "px";
		var el = document.elementFromPoint(e.clientX, e.clientY), ce = el && el.closest && el.closest(".vd-clip");
		app.querySelectorAll(".vd-clip.is-target").forEach(function (x) { if (x !== ce) x.classList.remove("is-target"); }); if (ce) ce.classList.add("is-target");
		VE.tl.dragHint(e.clientX, e.clientY, /^(titles|timers|shapes|bg):/.test(cdrag.key) && VE.tl.inside(e.clientX, e.clientY));
	});
	document.addEventListener("pointerup", function (e) {
		if (!cdrag || e.pointerId !== cdrag.id) return;
		var d = cdrag; cdrag = null; if (d.ghost) d.ghost.remove(); VE.tl.dragHint(null, null, false);
		app.querySelectorAll(".vd-clip.is-target").forEach(function (x) { x.classList.remove("is-target"); });
		if (!d.on) { applyCard(d.key); return; }
		var el = document.elementFromPoint(e.clientX, e.clientY), ce = el && el.closest && el.closest(".vd-clip");
		if (/^(titles|timers|shapes|bg):/.test(d.key)) { if (VE.tl.inside(e.clientX, e.clientY)) { var row = el && el.closest && el.closest(".vd-trow"); applyCard(d.key, null, { t: VE.tl.x2t(e.clientX), track: row ? row.getAttribute("data-track") : null }); } return; }
		if (ce) { var c = V.clip(VE.P, ce.getAttribute("data-id")); if (c) applyCard(d.key, [c], d.key.indexOf("anim:") === 0 ? { t: VE.tl.x2t(e.clientX) } : null); }
	});
	app.addEventListener("keydown", function (e) { var cb = e.target.closest && e.target.closest(".vd-card"); if (cb && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopPropagation(); applyCard(cb.getAttribute("data-card")); } }, true);
	applyLayout();

	/* ---------- animations ---------- */
	var ad = $("vd-andur"), ae = $("vd-anease");
	ae.innerHTML = V.EASES.map(function (q) { return '<option value="' + q[0] + '">' + q[1] + "</option>"; }).join("");
	ad.value = String(UI.anDur || 1); ae.value = UI.anEase || "inout";
	ad.onchange = function () { UI.anDur = +ad.value; saveUI(); }; ae.onchange = function () { UI.anEase = ae.value; saveUI(); };
	var measure = document.createElement("canvas").getContext("2d"), anStop = null;
	VE.on("time", function () { if (anStop != null && P.playing && VE.t >= anStop) { anStop = null; P.pause(); } });
	VE.on("pause", function () { anStop = null; });
	function posOf(s) { return { x: s.x, y: s.y, scale: s.scale, rot: s.rot, op: s.op, crop: { l: s.cl, t: s.ct, r: s.cr, b: s.cb } }; }
	// add preset id to clip c (at timeline time "at", else the playhead); zoom-n-pan first asks for a box on the preview. Then it plays the new
	// animation once (custom / zoom-n-pan leave the playhead at its end instead, ready to drag the clip there)
	VE.addAnim = function (id, c, at) {
		var pre = V.animPreset(id); if (!pre || !c) return;
		var len = V.dur(c), d = UI.anDur || 1, here = (at != null ? at : VE.t) - c.start, slot = V.animSlot(pre.at, here, d, len);
		if (id === "custom") { var cs = V.customSlot(at != null ? at - c.start : null, VE.t - c.start, d, len); if (cs) slot = cs; }   // ends at the playhead
		VE.sel = [c.id]; VE.emit("select");
		function make(rect) {
			var s = V.stateAt(c, slot.t), r = VE.rectOf(measure, c, VE.P.w, VE.P.h, posOf(s)), vals = V.animValues(id, s, r ? { w: r.dw, h: r.dh } : null, VE.P.w, VE.P.h, { rect: rect });
			if (!vals) return;
			var a = { id: V.uid("a"), t: slot.t, d: slot.d, ease: UI.anEase || "inout", kind: id }; if (vals.to) a.to = vals.to; if (vals.from) a.from = vals.from;
			c.anims = V.cleanAnims((c.anims || []).concat([a])); VE.animSel = a.id;
			VE.commit("Animation: " + V.animName(a));
			if (id === "custom" || id === "zoompan") { P.seek(Math.min(V.end(c) - 1e-3, c.start + slot.t + slot.d)); toast(id === "custom" ? "The playhead is at the end of the new animation: drag the clip in the preview (a corner resizes, the round handle turns it) to where it should end up." : "Zoom-n-pan added. The playhead is at its end: drag or resize the clip in the preview to fine-tune the framing.", 7000); }
			else { P.seek(c.start + slot.t); anStop = c.start + slot.t + slot.d + 0.3; P.play(1); }
		}
		if (pre.rect) {
			if (P.picking()) return;
			P.seek(c.start + slot.t); toast("Drag a box on the preview over the part to zoom to. Esc cancels.", 6000);
			P.pickRect(function (r) { if (r) make(r); });
		} else make(null);
	};
	function anPasteBtns() { var cb = readAnim(); return cb ? '<button type="button" class="vd-btn vd-sm" data-an-paste="head" title="The copied animation starts at the playhead">Paste at playhead</button><button type="button" class="vd-btn vd-sm" data-an-paste="same" title="The copied animation plays at the same time after the clip starts (or before it ends) as in the clip it came from">Paste, same time</button>' : ""; }
	function bindAnPaste() { insp.querySelectorAll("[data-an-paste]").forEach(function (b) { b.onclick = function () { VE.pasteAnim(b.getAttribute("data-an-paste")); }; }); insp.querySelectorAll("[data-an-copyall]").forEach(function (b) { b.onclick = function () { VE.copyAllAnims(); renderInsp(); }; }); }
	$("vd-an-copy").onclick = function () { if (VE.copyAnim()) renderInsp(); }; $("vd-an-paste").onclick = function () { VE.pasteAnim(); }; renderAnBtns();
	function animSection(c) {
		var L = (c.anims || []).slice().sort(function (a, b) { return a.t - b.t; }), rel = VE.t - c.start, tol = 0.5 / VE.P.fps;
		var h = '<div class="vd-sec"><b>Animations</b>';
		if (!L.length) return h + '<p class="vd-sub">None yet. Open <i>Animations</i> in the library on the left: zoom in, zoom-n-pan, slide in, fade, spin&hellip;</p><div class="vd-row"><button type="button" class="vd-btn vd-sm" data-an-open>Show the animations</button>' + anPasteBtns() + "</div></div>";
		var NAMES = { x: "left/right", y: "up/down", scale: "size", rot: "turn", op: "opacity", cl: "crop left", ct: "crop top", cr: "crop right", cb: "crop bottom" };
		L.forEach(function (a) {
			var at = Math.abs(rel - (a.t + a.d)) <= tol ? "end" : Math.abs(rel - a.t) <= tol ? "start" : rel > a.t && rel < a.t + a.d ? "in" : "", keys = Object.keys(a.to || {});
			h += '<div class="vd-an' + (VE.animSel === a.id ? " is-sel" : "") + '" data-aid="' + esc(a.id) + '"><div class="vd-anh"><b>' + esc(V.animName(a)) + '</b><small>' + (at === "end" ? "playhead at its end" : at === "start" ? "playhead at its start" : at === "in" ? "playhead inside it" : "") + '</small><span class="vd-sp"></span><button type="button" class="vd-btn vd-sm vd-ico" data-anact="start" title="Playhead to its start" aria-label="Playhead to its start">&#8676;</button><button type="button" class="vd-btn vd-sm vd-ico" data-anact="end" title="Playhead to its end (then drag the clip in the preview to change where it ends up)" aria-label="Playhead to its end">&#8677;</button><button type="button" class="vd-btn vd-sm vd-ico" data-anact="copy" title="Copy this animation (then paste it somewhere else on this clip or on other clips)" aria-label="Copy this animation">&#10697;</button><button type="button" class="vd-btn vd-sm vd-ico" data-anact="del" title="Delete this animation" aria-label="Delete this animation">&times;</button></div>' +
				'<div class="vd-grid">' + num("vd-an-t-" + a.id, "Starts", Math.round(a.t * 100) / 100, 0.05, null, null, "s", "Seconds after the clip starts") + num("vd-an-d-" + a.id, "Takes", Math.round(a.d * 100) / 100, 0.05, 0.05, 600, "s") +
				'<label class="vd-f vd-wide"><span>Easing</span><select data-anease aria-label="Easing">' + V.EASES.map(function (q) { return '<option value="' + q[0] + '"' + (a.ease === q[0] ? " selected" : "") + ">" + q[1] + "</option>"; }).join("") + "</select></label></div>" +
				(keys.length ? '<p class="vd-sub">Ends with ' + keys.map(function (k) { var v = a.to[k]; return NAMES[k] + " " + (k === "rot" ? Math.round(v * 10) / 10 + "°" : Math.round(v * 1000) / 10 + "%"); }).join(", ") + ".</p>" : "") +
				(a.from ? '<p class="vd-sub">Starts from ' + Object.keys(a.from).map(function (k) { var v = a.from[k]; return k === "op" ? "opacity " + Math.round(v * 100) + "%" : k === "x" ? (v < 0.5 ? "off the left" : "off the right") : k === "y" ? (v > 0.5 ? "below the frame" : "above the frame") : k === "scale" ? "tiny" : NAMES[k]; }).join(", ") + ".</p>" : "") + "</div>";
		});
		return h + '<div class="vd-row"><button type="button" class="vd-btn vd-sm" data-an-open>+ Add an animation</button><button type="button" class="vd-btn vd-sm" data-an-copyall title="Copy all animations of this clip, to paste them on other clips">Copy all</button>' + anPasteBtns() + '<button type="button" class="vd-btn vd-sm" data-an-clear>Remove all</button></div></div>';
	}
	function bindAnims(c) {
		bindAnPaste();
		insp.querySelectorAll("[data-an-open]").forEach(function (b) { b.onclick = function () { UI.cat = "anim"; UI.noLeft = false; relayout(); }; });
		var cl = insp.querySelector("[data-an-clear]"); if (cl) cl.onclick = function () { c.anims = null; VE.animSel = null; VE.commit("Remove animations"); };
		insp.querySelectorAll(".vd-an").forEach(function (box) {
			var id = box.getAttribute("data-aid"), a = (c.anims || []).filter(function (x) { return x.id === id; })[0]; if (!a) return;
			box.addEventListener("focusin", function () { if (VE.animSel !== id) { VE.animSel = id; insp.querySelectorAll(".vd-an").forEach(function (x) { x.classList.toggle("is-sel", x === box); }); VE.tl.markSel(); } });
			box.querySelectorAll("[data-anact]").forEach(function (b) { b.onclick = function () { var k = b.getAttribute("data-anact"); VE.animSel = id; if (k === "copy") { VE.copyAnim(id); renderInsp(); } else if (k === "del") { c.anims = V.cleanAnims(c.anims.filter(function (x) { return x !== a; })); VE.animSel = null; VE.commit("Delete animation"); } else { P.seek(Math.min(V.end(c) - 1e-3, Math.max(c.start, c.start + a.t + (k === "end" ? a.d : 0)))); renderInsp(); VE.tl.markSel(); } }; });
			var ti = $("vd-an-t-" + id), di = $("vd-an-d-" + id), es = box.querySelector("[data-anease]");
			if (ti) ti.onchange = function () { var v = parseFloat(ti.value); if (!isFinite(v)) return renderInsp(); a.t = V.clamp(v, -a.d + 0.02, V.dur(c)); c.anims = V.cleanAnims(c.anims); VE.commit("Animation timing"); };
			if (di) di.onchange = function () { var v = parseFloat(di.value); if (!isFinite(v)) return renderInsp(); a.d = V.clamp(v, 0.05, 600); VE.commit("Animation length"); };
			if (es) es.onchange = function () { a.ease = es.value; VE.commit("Easing"); };
		});
	}

	/* ---------- preview zoom ---------- */
	// the same controls twice: floating over the preview (vd-vz*) and in the bar under it (vd-bz*)
	var vzSels = [$("vd-vzsel"), $("vd-bzsel")], vzIns = [$("vd-vzpct"), $("vd-bzpct")];
	function vzRender() {
		var v = P.view(), opts = V.ZOOM_STEPS.map(function (z) { return z * 100; });
		var html = '<option value="" hidden>' + "</option>" + '<option value="fit">Fit</option>' + opts.map(function (z) { return '<option value="' + z + '">' + Math.round(z) + "%</option>"; }).join("");
		vzSels.forEach(function (vzs) { if (vzs.getAttribute("data-h") !== html) { vzs.innerHTML = html; vzs.setAttribute("data-h", html); } vzs.value = ""; });
		vzIns.forEach(function (vzIn) { if (document.activeElement !== vzIn) vzIn.value = (Math.round(v.pct * 10) / 10) + "%"; });
		vzIns[0].title = vzIns[1].title = (v.fit ? "Fitted to the preview. " : "") + "Type a zoom and press Enter: 82, 150% or 1.5x. 100% = one video pixel per screen pixel. Up / Down arrows = 1% (Shift = 10%).";
		$("vd-vzfit").setAttribute("aria-pressed", v.fit); $("vd-bzfit").setAttribute("aria-pressed", v.fit); $("vd-vzfit2").setAttribute("aria-pressed", v.fitClear); $("vd-vzguide").setAttribute("aria-pressed", P.guides()); $("vd-vzdim").setAttribute("aria-pressed", P.dimOutside());
	}
	var vzLast = "";
	VE.on("view", function () { var v = P.view(), k = v.fit + "|" + v.fitClear + "|" + v.pct; if (k !== vzLast) { vzLast = k; vzRender(); } });
	vzSels.forEach(function (vzs) { vzs.onchange = function () { if (vzs.value === "fit") P.zoomFit(); else if (vzs.value) P.zoomTo(+vzs.value); vzs.value = ""; }; });
	vzIns.forEach(function (vzIn) {
	vzIn.addEventListener("focus", function () { vzIn.select(); });
	vzIn.addEventListener("keydown", function (e) {
		e.stopPropagation();
		if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); P.zoomTo(V.zoomNudge(P.view().pct, e.key === "ArrowUp" ? 1 : -1, e.shiftKey ? 10 : 1)); vzIn.value = P.view().pct + "%"; vzIn.select(); return; }
		if (e.key === "Escape") { e.preventDefault(); vzIn.blur(); return; }
		if (e.key !== "Enter") return;
		e.preventDefault(); var v = V.parseZoom(vzIn.value);
		if (v == null) { toast("Type a zoom like 82, 150% or 1.5x (from 2% to 4000%)."); vzIn.select(); return; }
		P.zoomTo(v); vzIn.blur();
	});
	vzIn.addEventListener("blur", function () { vzRender(); });
	});
	$("vd-vzfit").onclick = $("vd-bzfit").onclick = function () { P.zoomFit(); };
	$("vd-vzfit2").onclick = function () { P.zoomFit(true); };
	// › hides the zoom bar down to this one button, ‹ brings it back (remembered)
	function vzBar(on) { var b = $("vd-vz"), t = $("vd-vzhide"); b.classList.toggle("is-min", !on); t.innerHTML = on ? "&#8250;" : "&#8249;"; t.setAttribute("aria-expanded", on); t.title = on ? "Hide these buttons" : "Show the zoom buttons (Fit, zoom, Guides)"; t.setAttribute("aria-label", t.title); }
	$("vd-vzhide").onclick = function () { var on = !P.barShown(); P.barShown(on); vzBar(on); };
	vzBar(P.barShown());
	// - / +: 1% a click; hold = keeps going, 1% steps for the first second, then 5%, then 25%
	[["vd-vzout", -1], ["vd-vzin", 1], ["vd-bzout", -1], ["vd-bzin", 1]].forEach(function (q) {
		var el = $(q[0]), t0 = 0, tm = 0, held = false;
		function nudge(step) { P.zoomTo(V.zoomNudge(P.view().pct, q[1], step || 1)); }
		function stop() { clearTimeout(tm); tm = 0; }
		function rep() { var dt = performance.now() - t0; nudge(dt > 2600 ? 25 : dt > 1200 ? 5 : 1); tm = setTimeout(rep, 70); }
		el.onclick = null;
		el.addEventListener("pointerdown", function (e) { if (e.button !== 0) return; e.preventDefault(); held = true; t0 = performance.now(); nudge(1); tm = setTimeout(rep, 400); });
		["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) { el.addEventListener(ev, stop); });
		el.addEventListener("click", function () { if (held) { held = false; return; } nudge(1); });   // keyboard Enter / Space
	});
	$("vd-vzguide").onclick = function () { var on = !P.guides(); P.guides(on); vzRender(); toast(on ? "Guides on: yellow = action safe (90%), blue = title safe (80%), white lines = thirds and the centre. Press G or Guides again to hide them." : "Guides off.", on ? 4500 : 1400); };
	$("vd-vzhand").onclick = function () { P.setHand(!P.hand); };
	VE.on("view", function () { $("vd-vzhand").setAttribute("aria-pressed", !!P.hand); });
	$("vd-vzdim").onclick = function () { P.dimOutside(!P.dimOutside()); vzRender(); };
	vzRender();

	/* ---------- Narration pane (left rail): type a script (MES Narration engine /main_js/narrate.js, loaded on first use: Kokoro voices or the
	   visitor's own voice made on mes.fm/narration) or record a voice-over with the microphone while the timeline plays (like Camtasia).
	   Every narration becomes a WAV / MP3 / M4A file, is written into the folder the visitor chose (handle in IndexedDB kv "narrdir"),
	   optionally downloaded too, and added at the playhead as a sound clip. Settings in localStorage mes-video-editor:narrate. ---------- */
	var NKEY = "mes-video-editor:narrate", NS = { eng: "kokoro", voice: "af_heart", cvoice: "", speed: 1, exag: 0.5, gap: 0.25, pgap: 0.7, text: "", mode: "type", mic: "", play: true, mute: false, count: true, clean: false, boost: 0, auto: true, fmt: "wav", dl: false, dl2: true };
	try { Object.assign(NS, JSON.parse(localStorage.getItem(NKEY)) || {}); } catch (e) { /* ignore */ }
	function nkeep() { try { localStorage.setItem(NKEY, JSON.stringify(NS)); } catch (e) { /* ignore */ } }
	function loadNarrate() { if (window.MESNarrate) return Promise.resolve(window.MESNarrate); return new Promise(function (res, rej) { var sc = document.createElement("script"); sc.src = "/main_js/narrate.js?v=1"; sc.onload = function () { res(window.MESNarrate); }; sc.onerror = function () { rej(new Error("Could not load the narration engine.")); }; document.head.appendChild(sc); }); }
	function addAudioFile(file, at) {
		return importFiles([file]).then(function (ms) {
			var m = ms && ms[0]; if (!m) throw new Error("The sound could not be added.");
			return new Promise(function (res) { (function wait(n) { if (m.state === "ready" || n > 200) res(m); else setTimeout(function () { wait(n + 1); }, 100); })(0); });
		}).then(function (m) { if (m.state !== "ready") throw new Error("The sound could not be read."); return VE.tl.placeMedia(m, null, null, at, true); });
	}
	function openNarrate(mode) {
		UI.cat = "narr"; UI.noLeft = false; relayout();
		if (mode === "type" || mode === "rec") setNMode(mode);
		setTimeout(function () { var f = mode === "rec" ? $("vd-nrec") : $("vd-nt"); if (f) f.focus(); }, 60);
	}
	$("vd-narr") && ($("vd-narr").onclick = function () { openNarrate(); });
	// both ways are always shown now (record first, it is the main one); mode only says which field gets the focus
	function setNMode(m) { NS.mode = m === "type" ? "type" : "rec"; nkeep(); }
	$("vd-nr-rec").closest("details") || listMics(false);
	// keys typed in the pane are for the pane, not the editor's shortcuts
	$("vd-nt").addEventListener("keydown", function (e) { e.stopPropagation(); if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); $("vd-ngo").click(); } });

	/* where narrations are saved */
	var ndir = { h: null };
	function ndirText() {
		var el = $("vd-ndir"); if (!el) return;
		if (!FSD) { el.innerHTML = "This browser can't save straight into a folder" + (navigator.brave ? " (Brave can: turn on <code>brave://flags/#file-system-access-api</code>)" : " (Chrome, Edge or Opera on a computer can)") + ". Narrations are kept in this browser with the project; tick <b>Download each one as a file</b> to get them in your Downloads folder too."; $("vd-ndirpick").hidden = true; $("vd-ndiroff").hidden = true; return; }
		el.innerHTML = ndir.h ? "Saved into <b>📁 " + esc(ndir.h.name) + "</b> on your computer, and added to the project." : "Not saved to a folder yet: they are kept in this browser with the project. Choose a folder to get each one as a file" + (mdir.h ? " (a folder inside <b>" + esc(mdir.h.name) + "</b>, your media folder, lets the other computer get them too)" : "") + ".";
		$("vd-ndirpick").textContent = ndir.h ? "Change folder…" : "Choose a folder…"; $("vd-ndiroff").hidden = !ndir.h;
		$("vd-ndlrow").hidden = !!ndir.h; // with a folder the file is already on the computer: no second copy
	}
	VE.idbGet("kv", "narrdir").then(function (h) { if (h && h.kind === "directory") ndir.h = h; ndirText(); }).catch(function () { ndirText(); });
	$("vd-ndirpick").onclick = async function () {
		var o = { id: "mes-video-narr", mode: "readwrite" }; if (ndir.h || mdir.h) o.startIn = ndir.h || mdir.h;
		var h; try { h = await window.showDirectoryPicker(o); } catch (e) { if (e && e.name !== "AbortError" && o.startIn) { try { delete o.startIn; h = await window.showDirectoryPicker(o); } catch (e2) { return; } } else return; }
		ndir.h = h; VE.idbPut("kv", "narrdir", h).catch(function () { }); ndirText(); toast("New narrations will be saved in " + h.name + ".");
	};
	$("vd-ndiroff").onclick = function () { ndir.h = null; VE.idbDel("kv", "narrdir").catch(function () { }); ndirText(); };
	// asked inside the click (the browser only shows its permission question after a click)
	function ndirReady() { return ndir.h ? permOk(ndir.h).then(function (ok) { if (!ok) toast("No permission to save into " + ndir.h.name + ": the narration is kept in this browser only.", 7000); return ok; }) : Promise.resolve(false); }
	function stamp() { var d = new Date(), z = function (n) { return (n < 10 ? "0" : "") + n; }; return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()) + " " + z(d.getHours()) + "-" + z(d.getMinutes()) + "-" + z(d.getSeconds()); }
	async function uniqueIn(dir, name) {
		var dot = name.lastIndexOf("."), base = name.slice(0, dot), ext = name.slice(dot);
		for (var i = 1; i < 200; i++) { var nm = i === 1 ? name : base + " (" + i + ")" + ext; try { await dir.getFileHandle(nm); } catch (e) { return nm; } }
		return base + " " + Date.now() + ext;
	}
	// audio (mono Float32) -> file in the chosen format -> folder / download -> added at `at`
	function finishNarration(N, audio, sr, base, at, canWrite) {
		var fmt = NS.fmt, ext = fmt === "mp3" ? ".mp3" : fmt === "m4a" ? ".m4a" : ".wav";
		return N.encode(audio, sr, fmt, 160).then(async function (blob) {
			var name = (base + ext).replace(/[\\/:*?"<>|]+/g, ""), where = "", wrote = false;
			if (canWrite && ndir.h) {
				try { name = await uniqueIn(ndir.h, name); var fh = await ndir.h.getFileHandle(name, { create: true }), w = await fh.createWritable(); await w.write(blob); await w.close(); wrote = true; where = " Saved as " + ndir.h.name + "/" + name + "."; if (mdir.h) rescan(false); }
				catch (e) { where = " Could not write it into " + ndir.h.name + " (" + (e && e.message || e) + "): it is kept in this browser."; }
			}
			var dled = false;
			if (NS.dl2 && !wrote) { dled = true; where += " A copy was downloaded to your Downloads folder."; var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 30000); }
			var c = await addAudioFile(new File([blob], name, { type: blob.type || "audio/wav" }), at);
			if (c && !wrote && !dled) { var mm = VE.media(c.media); if (mm) { mm.only = true; VE.save && VE.save(); } where += " It is kept only in this browser: choose a Narrations folder so it is also saved on your computer.";  }
			if (c) { VE.sel = [c.id]; VE.emit("select"); }
			toast("Narration added at " + V.tc(at, VE.P.fps) + " on " + (c && (V.track(VE.P, c.track) || {}).name || "a sound track") + "." + where, 8000);
			return c;
		});
	}
	var nfmt = $("vd-nfmt"); nfmt.value = NS.fmt; nfmt.onchange = function () { NS.fmt = nfmt.value; nkeep(); };
	var ndl = $("vd-ndl"); ndl.checked = !!NS.dl2; ndl.onchange = function () { NS.dl2 = ndl.checked; nkeep(); };

	/* typed script -> speech */
	var nta = $("vd-nt"), nsel = $("vd-nv"), nsp = $("vd-nsp"), nVoicesDone = false;
	nta.value = NS.text || ""; nsp.value = NS.speed;
	function nspText() { $("vd-nspv").textContent = (+nsp.value).toFixed(2) + "×"; $("vd-nspw").hidden = NS.eng === "clone"; }
	function fillVoices() {
		return loadNarrate().then(function (N) {
			return N.listVoices().catch(function () { return []; }).then(function (mine) {
				var h = '<optgroup label="Ready-made voices">' + N.VOICES.map(function (v) { return '<option value="k:' + v[0] + '" data-search="' + esc(v[2]) + '">' + esc(v[1]) + " (" + esc(v[2]) + ")</option>"; }).join("") + "</optgroup>";
				if (mine.length) h += '<optgroup label="My voices (copied from my recordings)">' + mine.map(function (v) { return '<option value="c:' + v.id + '">' + esc(v.name) + " (my voice)</option>"; }).join("") + "</optgroup>";
				nsel.innerHTML = h; nsel.value = NS.eng === "clone" && NS.cvoice ? "c:" + NS.cvoice : "k:" + NS.voice; if (!nsel.value) nsel.value = "k:af_heart";
				$("vd-nown").innerHTML = (mine.length ? "Your own voices are in the list (the first use downloads a 1.5 GB model and needs a computer with WebGPU). " : "Want it in <b>your own voice</b>? ") + '<a href="/narration#own" target="_blank" rel="noopener">' + (mine.length ? "Add or change my voices" : "Set up my voice on MES Narration") + "</a>" + (mine.length ? "" : " (record 15 seconds once)") + ', then <button type="button" class="vd-link" id="vd-nrefresh">refresh the voice list</button>.';
				$("vd-nrefresh").onclick = function () { fillVoices().then(function () { toast("Voice list refreshed."); }); };
				if (!nVoicesDone && window.MESSelect) MESSelect.enhance(nsel, { placeholder: "Search voices…", noun: "voices" });
				nVoicesDone = true; nkeepVoice(); return N;
			});
		});
	}
	function nkeepVoice() { var v = nsel.value || "k:af_heart"; if (v[0] === "c") { NS.eng = "clone"; NS.cvoice = v.slice(2); } else { NS.eng = "kokoro"; NS.voice = v.slice(2); } NS.speed = +nsp.value; NS.text = nta.value; nspText(); nkeep(); }
	nta.oninput = nsel.onchange = nkeepVoice; nsp.oninput = nkeepVoice;
	// fill the voice list the first time the pane is shown
	new MutationObserver(function () { if (!$("vd-nr-type").closest("[data-pane]").hidden && !nVoicesDone) fillVoices().catch(function (e) { toast(e.message); }); }).observe($("vd-nr-type").closest("[data-pane]"), { attributes: true, attributeFilter: ["hidden"] });
	nspText();
	var nBusy = false, nHearEl = null;
	function nprog(f, t) { $("vd-nprog").hidden = false; $("vd-nbf").style.width = Math.round(f * 100) + "%"; $("vd-npt").textContent = t; }
	function nSpeak(N, text) {
		return N.speak(text, { engine: NS.eng, voice: NS.eng === "clone" ? NS.cvoice : NS.voice, speed: NS.speed, exaggeration: NS.exag, gap: NS.gap, paraGap: NS.pgap,
			onProgress: function (f, L, T) { nprog(f, "Downloading the voice model, one time only: " + (T ? Math.round(L / 1048576) + " of " + Math.round(T / 1048576) + " MB" : Math.round(f * 100) + "%")); },
			onPiece: function (i, n) { nprog(n ? i / n : 0, i < n ? "Speaking line " + (i + 1) + " of " + n + "…" : "Done."); } });
	}
	$("vd-nhear").onclick = function () {
		if (nHearEl) { nHearEl.pause(); nHearEl = null; this.textContent = "▶ Listen first"; return; }
		var text = nta.value.trim(), b = this; if (!text) { nta.focus(); return; } if (nBusy) return;
		nBusy = true; b.disabled = true;
		fillVoices().then(function (N) { return nSpeak(N, text).then(function (r) {
			nHearEl = new Audio(URL.createObjectURL(new Blob([N.wav(r.audio, r.sr)], { type: "audio/wav" })));
			nHearEl.onended = function () { nHearEl = null; b.textContent = "▶ Listen first"; };
			b.textContent = "■ Stop listening"; nprog(1, "Playing it (" + (r.audio.length / r.sr).toFixed(1) + " s). Add with this voice uses the same take."); return nHearEl.play();
		}); }).catch(function (e) { nprog(0, "Could not make it: " + e.message); }).then(function () { nBusy = false; b.disabled = false; });
	};
	$("vd-ngo").onclick = function () {
		var text = nta.value.trim(), b = this; if (!text) { nta.focus(); return; } if (nBusy) return;
		nkeepVoice(); var at = VE.t; nBusy = true; b.disabled = true;
		var canW = ndirReady();
		Promise.all([fillVoices(), canW]).then(function (x) {
			var N = x[0];
			return nSpeak(N, text).then(function (r) { nprog(1, "Saving and adding it…"); return finishNarration(N, r.audio, r.sr, "Narration " + stamp() + " - " + text.replace(/\s+/g, " ").slice(0, 32).trim(), at, x[1]); });
		}).then(function () { nprog(1, "Added. It is also in Media, so you can drag it again."); }, function (e) { nprog(0, "Could not make it: " + e.message); })
			.then(function () { nBusy = false; b.disabled = false; });
	};

	/* recording a voice-over with the microphone */
	var REC = { stream: null, ac: null, an: null, raf: 0, mr: null, at: 0, timer: 0, counting: 0, wasPlay: false };
	["count", "clean", "auto"].forEach(function (k) { var el = $("vd-n" + k); el.checked = !!NS[k]; el.onchange = function () { NS[k] = el.checked; nkeep(); if (k === "clean" && REC.stream && !REC.mr) openMic(); }; });
	// "While I record, the video: Plays | Plays muted | Stays still" (also switches live during a recording)
	function nvidMode() { return !NS.play ? "still" : NS.mute ? "mute" : "play"; }
	function paintNvid() { var m = nvidMode(); [].forEach.call($("vd-nvid").children, function (b) { b.setAttribute("aria-checked", b.dataset.v === m ? "true" : "false"); b.setAttribute("aria-selected", b.dataset.v === m ? "true" : "false"); }); }
	[].forEach.call($("vd-nvid").children, function (b) { b.onclick = function () {
		var v = b.dataset.v; NS.play = v !== "still"; NS.mute = v === "mute"; nkeep(); paintNvid();
		if (REC.mr) { P.muted = !!NS.mute; if (!NS.play || REC.mr.paused) { if (P.playing) P.pause(); } else if (!(P.playing && !P.rev)) P.play(1, true); P.sync && P.sync(); }
	}; });
	paintNvid();
	var nbo = $("vd-nboost");
	function boostText() { $("vd-nboostv").textContent = "+" + (+NS.boost || 0) + " dB"; }
	nbo.value = NS.boost || 0; boostText();
	nbo.oninput = function () { NS.boost = +nbo.value; boostText(); if (REC.gain) REC.gain.gain.setTargetAtTime(V.fromDb(NS.boost), REC.ac.currentTime, 0.02); };
	nbo.onchange = function () { nkeep(); };
	var nmic = $("vd-nmic"), micPick = null;
	// shared picker (main_js/mic-pick.js): names the device's default mic ("Default: MacBook Pro Microphone") and lists the others
	function listMics() {
		if (!micPick && window.MESMicPick) micPick = MESMicPick.attach($("vd-nmic"), { value: NS.mic, onChange: function (id) { NS.mic = id; nkeep(); if (REC.stream && !REC.mr) openMic(); } });
		else if (micPick) micPick.refresh();
	}
	listMics();
	function closeMic() {
		cancelAnimationFrame(REC.raf); if (REC.stream) REC.stream.getTracks().forEach(function (t) { t.stop(); }); REC.stream = null;
		if (REC.ac) REC.ac.close().catch(function () { }); REC.ac = null; REC.an = null; REC.gain = null; $("vd-nmf").style.width = "0"; $("vd-ntest").textContent = "Test my mic";
	}
	function openMic() {
		if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error("This browser can't record from a microphone here."));
		closeMic();
		var c = !!NS.clean, a = { echoCancellation: c, noiseSuppression: c, autoGainControl: c, channelCount: 1 }; if (NS.mic) a.deviceId = { exact: NS.mic };
		return navigator.mediaDevices.getUserMedia({ audio: a }).catch(function (e) {
			// the saved mic is unplugged: fall back to the device's default and say so
			if (NS.mic && e && (e.name === "OverconstrainedError" || e.name === "NotFoundError")) { NS.mic = ""; nkeep(); if (micPick) micPick.set(""); delete a.deviceId; toast("That microphone is not connected: using the device's default one."); return navigator.mediaDevices.getUserMedia({ audio: a }); }
			throw e;
		}).then(function (st) {
			REC.stream = st; listMics(); var AC = window.AudioContext || window.webkitAudioContext; REC.ac = new AC(); REC.an = REC.ac.createAnalyser(); REC.an.fftSize = 1024;
			// mic -> boost -> (meter, recorder): the meter shows what is recorded
			REC.gain = REC.ac.createGain(); REC.gain.gain.value = V.fromDb(+NS.boost || 0);
			REC.ac.createMediaStreamSource(st).connect(REC.gain); REC.gain.connect(REC.an);
			var buf = new Float32Array(REC.an.fftSize), peak = 0, clipAt = 0;
			(function meter() {
				if (!REC.an) return; REC.an.getFloatTimeDomainData(buf); var m = 0; for (var i = 0; i < buf.length; i++) { var v = Math.abs(buf[i]); if (v > m) m = v; }
				peak = Math.max(m, peak * 0.93); if (m > 0.98) clipAt = performance.now();
				var db = peak > 0 ? 20 * Math.log10(peak) : -90, w = V.clamp((db + 60) / 60, 0, 1), el = $("vd-nmf");
				el.style.width = Math.round(w * 100) + "%"; el.style.background = db > -3 ? "#ef4444" : db > -12 ? "#f59e0b" : "#22c55e";
				if (!REC.mr) $("vd-nmicst").textContent = performance.now() - clipAt < 1500 ? "Too loud: turn the microphone down or move back a little." : db < -45 ? "Very quiet: speak up, or come closer to the microphone." : "Level " + Math.round(db) + " dB: aim for the yellow on your loudest words.";
				REC.raf = requestAnimationFrame(meter);
			})();
			var tr = st.getAudioTracks()[0]; $("vd-ntest").textContent = "Stop the test";
			if (tr && tr.label && !REC.mr) $("vd-nmicst").textContent = "Listening to " + tr.label + "…";
			return st;
		}, function (e) { throw new Error(e && e.name === "NotAllowedError" ? "The browser was not allowed to use the microphone (check the 🔒 / camera icon in the address bar)." : e && e.name === "NotFoundError" ? "No microphone was found." : "The microphone could not be opened: " + (e && e.message || e)); });
	}
	$("vd-ntest").onclick = function () { if (REC.mr || REC.counting) return; if (REC.stream) { closeMic(); $("vd-nmicst").textContent = "Mic test stopped."; return; } openMic().catch(function (e) { $("vd-nmicst").textContent = e.message; }); };
	function recTime() { if (!REC.mr) return; var s = REC.mr.secs(); $("vd-nrt").textContent = (REC.mr.paused ? "❚❚ " : "● ") + Math.floor(s / 60) + ":" + ("0" + Math.floor(s % 60)).slice(-2) + (REC.mr.paused ? " paused" : " recording"); }
	// the timeline goes along with the voice: it stands still in a pause and jumps to where the running section belongs after a redo or a delete
	function recSync() {
		var c = REC.mr; if (!c || c.over || !NS.play) return; var T = c.take, at = REC.at + (T.before(T.at) + T.secs[T.at].n) / T.rate, end = V.duration(VE.P) - 0.05;
		if (c.paused && P.playing) P.pause(); if (Math.abs(VE.t - Math.min(at, end)) > 0.12) { P.seek(at); VE.tl && VE.tl.reveal && VE.tl.reveal(at); }
		if (!c.paused && at < end && !(P.playing && !P.rev)) P.play(1, true);
	}
	function recKey(e) { if (e.key === "Backspace" && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || "")) { e.preventDefault(); e.stopPropagation(); if (REC.mr && REC.mr.take.secs.length > 1) REC.mr.redo(); else recRedo(); return; } if (e.key === "Escape" || e.key === " " || ((e.key === "r" || e.key === "R") && !e.ctrlKey && !e.metaKey && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || ""))) { e.preventDefault(); e.stopPropagation(); stopRec(); } }
	function startRec() {
		var canW = ndirReady(), b = $("vd-nrec");
		Promise.all([REC.stream ? Promise.resolve(REC.stream) : openMic(), canW]).then(function (x) {
			REC.canWrite = x[1];
			var go = function () {
				REC.counting = 0;
				// in sections (rec-sections/sections.js): pause, new section, one section again or deleted
				window.MESSections.mic(REC.gain, { ctx: REC.ac }).then(function (c) {
					REC.mr = c; REC.at = VE.t; P.muted = !!NS.mute;
					if (NS.play && !(P.playing && !P.rev)) P.play(1, true);
					c.on(function (w) { if (w !== "stop" && w !== "cancel") { recTime(); recSync(); } });
					window.MESSections.bar($("vd-nsec"), c, { fail: function (e) { toast(e.message, 6000); } });
					var pane = $("vd-nsec").closest(".vd-pane"); if (pane) { var low = $("vd-nsec").getBoundingClientRect().bottom - pane.getBoundingClientRect().bottom + 48; if (low > 0) pane.scrollTop += low; }   // the buttons stay in view on a low window
					REC.timer = setInterval(recTime, 250); recTime();
					$("vd-nredo").hidden = false; b.textContent = "■ Stop"; b.classList.add("is-on"); $("vd-trrec").classList.add("is-on"); $("vd-trrec").setAttribute("aria-label", "Stop recording"); document.addEventListener("keydown", recKey, true);
				}, function (e) { $("vd-nmicst").textContent = "This browser can't record here: " + e.message; b.textContent = "● Record my voice"; });
			};
			if (NS.count) {
				var n = 3; REC.counting = 1; $("vd-nredo").hidden = false; b.textContent = "■ Cancel"; $("vd-nrt").textContent = "Starting in 3…";
				REC.cd = setInterval(function () { if (!REC.counting) { clearInterval(REC.cd); return; } n--; if (n > 0) $("vd-nrt").textContent = "Starting in " + n + "…"; else { clearInterval(REC.cd); go(); } }, 1000);
			} else go();
		}).catch(function (e) { $("vd-nmicst").textContent = e.message; toast(e.message, 7000); });
	}
	var recTail = 0;
	function stopRec() {
		if (REC.counting) { REC.counting = 0; clearInterval(REC.cd); $("vd-nrt").textContent = ""; $("vd-nrec").textContent = "● Record my voice"; $("vd-nredo").hidden = !REC.last; return; }
		if (!REC.mr || recTail) return;
		if (REC.redo) { REC.mr.cancel(); recDone(null); return; }
		recTail = 1; REC.mr.stop().then(function (r) { recTail = 0; recDone(r); }, function (e) { recTail = 0; recDone(null, e); });   // stop() waits a moment: the last word is still on its way from the microphone (0.1 to 0.2 s)
	}
	function recDone(r, err) {
		var at = REC.at, dur = r ? r.pcm.length / r.rate : 0; REC.mr = null; clearInterval(REC.timer); document.removeEventListener("keydown", recKey, true);
		if (P.playing) P.pause(); P.muted = false; P.sync && P.sync();
		var b = $("vd-nrec"); b.textContent = "● Record my voice"; b.classList.remove("is-on"); $("vd-trrec").classList.remove("is-on"); $("vd-trrec").setAttribute("aria-label", "Record narration"); b.disabled = true; $("vd-nrt").textContent = "Saving " + dur.toFixed(1) + " s…";
		if (REC.redo) {   // Start over: throw this take away, go back to where it began and record again
			REC.redo = false; b.disabled = false; $("vd-nrt").textContent = "Take thrown away. Starting again…";
			P.seek(at); VE.tl && VE.tl.reveal && VE.tl.reveal(at); setTimeout(startRec, 150); return;
		}
		(err || dur < 0.05 ? Promise.reject(err || new Error("nothing was recorded.")) : loadNarrate()).then(function (N) {
			var m = r.pcm, n = m.length;
			if (NS.auto) { var L = V.lufs([m], r.rate), pk = 0; for (var j = 0; j < n; j++) { var a = m[j] < 0 ? -m[j] : m[j]; if (a > pk) pk = a; } var g = V.normalizeGain(L, pk, -16, -1); if (g !== 1) for (var k = 0; k < n; k++) m[k] *= g; }
			return finishNarration(N, m, r.rate, "Voice recording " + stamp(), at, REC.canWrite).then(function (c) {
				REC.last = c ? { id: c.id, at: at } : null; var md = c && VE.media(c.media);
				if (md) {   // its sections and pauses, like those of a MES recording: flags on the clip, the Sections list, Split at the sections
					md.sc = V.cleanSections(r.secs.slice(1).map(function (x) { return { t: x.from / r.rate, n: "" }; })); md.pz = V.cleanPauses(r.pz.map(function (x) { return x / r.rate; })); md.scOv = false;
					VE.syncSections(); VE.emit("binItem", md); VE.emit("recmarks", md); VE.save && VE.save(); try { VE.tl.render(); } catch (e) { /* not ready */ }
				}
				return r.secs.length;
			});
		}).then(function (n) { $("vd-nrt").textContent = "Added (" + dur.toFixed(1) + " s" + (n > 1 ? ", " + n + " sections" : "") + "). Record again to add another take, or Start over to replace it."; }, function (e) { $("vd-nrt").textContent = "Could not add it: " + e.message; })
			.then(function () { b.disabled = false; $("vd-nredo").hidden = !REC.last; });
	}
	function recToggle() { if (REC.mr || REC.counting) stopRec(); else startRec(); }
	// Start over: while recording = throw the take away and restart at the same spot; after a take = remove the clip just added and record it again
	function recRedo() {
		if (REC.counting) { stopRec(); startRec(); return; }
		if (REC.mr) { REC.redo = true; stopRec(); return; }
		var L = REC.last; if (!L) return; REC.last = null;
		var c = V.clip(VE.P, L.id), tr = c && V.track(VE.P, c.track);
		if (c && !(tr && tr.lock)) { V.removeClips(VE.P, V.withLinks(VE.P, [c.id]), false); VE.sel = []; VE.commit("Remove take"); }
		if (P.playing) P.pause(); P.seek(L.at); VE.tl && VE.tl.reveal && VE.tl.reveal(L.at); startRec();
	}
	$("vd-nredo").onclick = recRedo;
	$("vd-nrec").onclick = recToggle;
	// the red ● next to Play: opens the Narration panel (meter + status) and starts recording right away (it is the click the browser needs)
	$("vd-trrec").onclick = function () { if (!(REC.mr || REC.counting) && (UI.cat !== "narr" || UI.noLeft)) { UI.cat = "narr"; UI.noLeft = false; relayout(); } recToggle(); };
	VE.recToggle = function () { $("vd-trrec").click(); };
	setNMode(NS.mode);
	setTimeout(function () { if (!$("vd-nr-type").closest("[data-pane]").hidden && !nVoicesDone) fillVoices().catch(function () { }); }, 300);

	/* ---------- start ---------- */
	VE.hist.push(JSON.stringify(VE.P));
	/* where you were: playhead, timeline zoom and scroll, kept in localStorage so a reload comes back to the same spot */
	var POSKEY = "mes-video-editor:pos", posTimer = 0, posReady = false;
	function savePos() {
		if (!posReady) return;
		var sc = $("vd-tlscroll");
		try { localStorage.setItem(POSKEY, JSON.stringify({ t: VE.t, pps: VE.pps, sl: sc ? sc.scrollLeft : 0, st: sc ? sc.scrollTop : 0 })); } catch (e) { /* ignore */ }
	}
	function savePosSoon() { clearTimeout(posTimer); posTimer = setTimeout(savePos, 400); }
	VE.on("time", savePosSoon); VE.on("zoom", savePosSoon);
	if ($("vd-tlscroll")) $("vd-tlscroll").addEventListener("scroll", savePosSoon, { passive: true });
	window.addEventListener("pagehide", savePos);
	document.addEventListener("visibilitychange", function () { if (document.hidden) savePos(); });
	function restorePos() {
		var p = null; try { p = JSON.parse(localStorage.getItem(POSKEY) || "null"); } catch (e) { /* ignore */ }
		var d = V.duration(VE.P);
		if (!p || !d || !(p.t >= 0)) { if (d) VE.tl.fit(); return; }
		if (p.pps > 0) VE.tl.zoom(p.pps); else VE.tl.fit();
		var sc = $("vd-tlscroll");
		if (sc) { sc.scrollLeft = p.sl || 0; sc.scrollTop = p.st || 0; }
		VE.preview.seek(Math.min(p.t, d));
		VE.tl.render(); timeText();
	}
	VE.restore().then(function (had) {
		renderBin(); renderInsp(); updateButtons(); VE.tl.render(); VE.preview.fit(); timeText();
		if (had) { toast("Your last project is back."); setTimeout(function () { restorePos(); posReady = true; }, 400); }
		else posReady = true;
		receiveHandoff();
	});
	// sound handed over by another MES page (MES Narration's "Add to the Video Editor"): added at the playhead
	function receiveHandoff() {
		var nr = /[?&]notesrec=([^&#]+)/.exec(location.search); if (nr) return receiveNotes(nr[1].split(",").map(decodeURIComponent));
		var sh = /[?&]shader=([^&#]+)/.exec(location.search);   // "Use in Video Editor" on mes.fm/shaders
		if (sh) {
			try { var u2 = new URL(location.href); u2.searchParams.delete("shader"); history.replaceState(history.state, "", u2.pathname + (u2.search || "") + u2.hash); } catch (e) { /* ignore */ }
			var lk = null; try { lk = window.MESShaders && MESShaders.decode(decodeURIComponent(sh[1])); } catch (e) { lk = null; }
			if (!lk) { toast("That background could not be read."); return; }
			setTimeout(function () { VE.sel = []; if (VE.addBackground(lk)) { UI.cat = "titles"; relayout(); toast("Your background is on the timeline. Now add a title on top, or change its colours in the properties.", 7000); } }, 600);
			return;
		}
		var m = /[?&]handoff=([\w-]+)/.exec(location.search); if (!m) return;
		try { var u = new URL(location.href); u.searchParams.delete("handoff"); history.replaceState(history.state, "", u.pathname + (u.search || "") + u.hash); } catch (e) { /* ignore */ }
		var got = null;
		handoffDb().then(function (db) { return new Promise(function (res, rej) { var t = db.transaction("h", "readwrite"), st = t.objectStore("h"), g = st.get(m[1]); g.onsuccess = function () { got = g.result || null; if (got) st.delete(m[1]); }; t.oncomplete = function () { db.close(); res(); }; t.onerror = function () { rej(t.error); }; }); })
			.then(function () {
				if (!got || !got.files || !got.files.length) return;
				var chain = Promise.resolve();
				var media = [];   // videos and pictures (MES Screen Recorder) are imported and put at the end of the timeline; sound goes in at the playhead
				got.files.forEach(function (f) { if (!f.blob) return; var file = new File([f.blob], f.name || "narration.wav", { type: f.type || f.blob.type || "audio/wav" }); if (/^(video|image)\//.test(file.type)) media.push(file); else chain = chain.then(function () { return addAudioFile(file, VE.t); }); });
				if (media.length) chain = chain.then(function () { return importFiles(media); }).then(function (out) { var ok = (out || []).filter(function (m) { return m && m.state === "ready"; }); if (ok.length && VE.tl && VE.tl.appendAll) { VE.tl.appendAll(ok); setTimeout(function () { VE.tl.fit(); }, 300); } });
				return chain.then(function () { toast("Added " + got.files.length + " handed-over file" + (got.files.length === 1 ? "" : "s") + "."); });
			}).catch(function (e) { toast("Could not take the handed-over file: " + (e && e.message || e)); });
	}
	/* recordings of mes.fm/notes by id, read straight from its storage (recs.js) one at a time, so many long ones never sit in memory or get an extra copy */
	async function receiveNotes(ids) {
		try { var u = new URL(location.href); u.searchParams.delete("notesrec"); history.replaceState(history.state, "", u.pathname + (u.search || "") + u.hash); } catch (e) { /* ignore */ }
		var RL = window.MESNotesRecs, done = [], bad = [];
		try {
			var all = await RL.list(), list = ids.map(function (id) { return all.filter(function (r) { return r.id === id; })[0]; }).filter(Boolean), tot = RL.pure.total(list), est = await RL.estimate();
			if (!list.length) { toast("Those recordings are no longer in this browser."); return; }
			if (est && est.quota - est.usage < tot.size * 1.05 && !window.confirm("These recordings are " + RL.pure.bytes(tot.size) + " and this browser has about " + RL.pure.bytes(Math.max(0, est.quota - est.usage)) + " of room left. The editor keeps its own copy, so the last ones may be missing after a refresh. Go on?")) return;
			for (var i = 0; i < list.length; i++) {
				var r = list[i]; toast("Adding recording " + (i + 1) + " of " + list.length + ": " + r.name + "…", 600000);
				try {
					var b = await RL.blob(r); await RL.saveInfo(b.size, r, "notes");
					var had = VE.bin.map(function (m) { return m.name; }), nm = RL.pure.freeName(RL.pure.fileName(r), had);
					var out = await importFiles([new File([b], nm, { type: r.type || b.type })]), m = out && out[0];
					if (!m || m.state !== "ready") { bad.push(r.name); continue; }
					if (r.sc || r.pz) { var f = RL.pure.info(r) || { pz: [], sc: [], s1: "" }; m.sc = V.cleanSections(f.sc.map(function (x) { return { t: x.t / 1000, n: x.n }; })); m.pz = V.cleanPauses(f.pz.map(function (x) { return x / 1000; })); m.s1 = f.s1; }
					VE.tl.appendAll([m]); done.push(m);
				} catch (e) { bad.push(r.name); }
			}
		} catch (e) { toast("Could not open the recordings: " + (e && e.message || e)); return; }
		if (done.length) { paintMarksBar(); setTimeout(function () { VE.tl.fit(); }, 300); }
		var ns = done.reduce(function (a, m) { return a + (m.sc ? m.sc.length + 1 : 0); }, 0);
		toast((done.length ? "Added " + done.length + " recording" + (done.length === 1 ? "" : "s") + " in order." + (ns ? " " + ns + " sections: see ⚑ Sections above the timeline." : "") : "") + (bad.length ? " Could not add: " + bad.join(", ") + "." : ""), 9000);
	}
	/* ---------- search (Ctrl+K), like the Photo Editor's: menu commands, panels, cards (titles, shapes, effects, animations),
	   files in Media, clips on the timeline and the words of titles / captions. Picking one runs it (a clip: select it, go to it) ---------- */
	(function () {
		var inp = $("vd-search"), box = $("vd-sres"), items = [], sel = 0, toks = [];
		var CATN = { titles: "Title", timers: "Timer", shapes: "Shape", bg: "Background", fx: "Effect", trans: "Transition", afx: "Audio effect", vfx: "Visual effect", anim: "Animation" };
		function openCat(c) { UI.cat = c; UI.noLeft = false; relayout(); }
		function goClip(c) { VE.sel = [c.id]; VE.emit("select"); if (P.playing) P.pause(); P.seek(c.start); VE.tl.reveal(c.start); }
		function build() {
			var list = [];
			fm.querySelectorAll("[data-act]").forEach(function (b) { var t = b.cloneNode(true), k = t.querySelector("kbd"); if (k) k.remove(); var l = t.textContent.trim().replace(/…$/, ""); list.push({ k: "File", l: l, sub: k ? k.textContent : "", hay: l, run: function () { b.click(); } }); });
			editItems().forEach(function (q) { if (q === "-" || q[3]) return; list.push({ k: "Edit", l: q[1].replace(/…$/, ""), sub: q[2] || "", hay: q[1], run: function () { renderEdit(); var b = em.querySelector('[data-ea="' + q[0] + '"]'); if (b) b.click(); } }); });
			app.querySelectorAll("#vd-rail [data-cat]").forEach(function (b) { var c = b.getAttribute("data-cat"), sp = b.querySelector("span"), l = (sp || b).textContent.trim(); list.push({ k: "Panel", l: l, sub: "", hay: l + " panel library", run: function () { openCat(c); } }); });
			Object.keys(CATN).forEach(function (cat) { (CARDS[cat] || []).forEach(function (c) { list.push({ k: CATN[cat], l: c.name, sub: c.desc || "", hay: c.name + " " + (c.desc || "") + " " + (c.tags || "") + " " + CATN[cat], run: function () { openCat(cat); applyCard(cat + ":" + c.id); } }); }); });
			[["music", "Free music", "songs background"], ["sound_effect", "Free sound effects", "sounds whoosh"], ["image", "Free pictures", "photos images"], ["footage", "Free old footage", "archive films stock video public domain 1950s prelinger government nasa newsreel vintage"]].forEach(function (q) { list.push({ k: "Panel", l: q[1], sub: "", hay: q[1] + " " + q[2], run: function () { VE.freeMedia(q[0]); } }); });
			[["vd-win", "Fill window", "W"], ["vd-help", "Keyboard shortcuts", ""], ["vd-wavemode", "Waveform scale (dB / linear)", ""], ["vd-addv", "Add a layer", ""], ["vd-snapchk", "Snap on / off", ""], ["vd-zfit", "Show the whole timeline", ""], ["vd-in", "Mark in", "I"], ["vd-out", "Mark out", "O"]].forEach(function (q) { var b = $(q[0]); if (b) list.push({ k: "View", l: q[1], sub: q[2], hay: q[1] + " " + (b.title || ""), run: function () { b.click(); } }); });
			Object.keys(V.VLOOKS).forEach(function (k) { list.push({ k: "View", l: "Video clips: " + V.VLOOKS[k].toLowerCase(), sub: "", hay: "waveform sound pictures thumbnails timeline look " + V.VLOOKS[k], run: function () { var s = $("vd-vlook"); s.value = k; s.onchange(); } }); });
			VE.bin.forEach(function (m) { if (m.state !== "ready") return; list.push({ k: m.kind === "audio" ? "Sound file" : m.kind === "image" ? "Picture" : "Video file", l: m.name, sub: "add at playhead", hay: m.name + " " + (m.origName || "") + " media file", run: function () { var c = VE.tl.placeMedia(m, null, null, VE.t); if (c) { VE.sel = [c.id]; VE.emit("select"); } } }); });
			VE.P.clips.forEach(function (c) {
				var m = VE.media(c.media), txt = c.text ? String(c.text.s || "") : "", kind = c.type === "text" ? (c.text && c.text.cap ? "Caption" : "Title") : V.isGroup(c) ? "Group" : V.isBg(c) ? V.shapeName(c) + " (background)" : c.type === "shape" ? "Shape clip" : c.type === "audio" ? "Sound clip" : c.type === "image" ? "Picture clip" : "Video clip";
				var l = txt ? txt.replace(/\s+/g, " ") : V.isGroup(c) ? (c.name || "Group") : m ? m.name : kind;
				list.push({ k: kind, l: l, sub: V.short(c.start), hay: l + " " + kind + " clip " + (c.name || ""), clip: 1, run: function () { goClip(c); } });
			});
			var seen = {};   // "Add a title" is in File and Edit: list it once
			return list.filter(function (x) { if (x.k !== "File" && x.k !== "Edit") return true; var key = x.l.toLowerCase().replace(/…$/, ""); if (seen[key]) return false; seen[key] = 1; return true; });
		}
		function norm(x) { return String(x).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }
		function run() {
			var q = norm(inp.value.trim()); if (!q) { box.hidden = true; return; } toks = q.split(/\s+/);
			items = build().map(function (x) {
				var l = norm(x.l), h = norm(x.hay + " " + x.l), inT = toks.every(function (t) { return l.indexOf(t) >= 0; }), inH = inT || toks.every(function (t) { return h.indexOf(t) >= 0; });
				return inH ? { x: x, s: (inT ? (l.indexOf(toks[0]) === 0 ? 4 : 3) : 1) - (x.clip ? 0.5 : 0) } : null;
			}).filter(Boolean).sort(function (a, b) { return b.s - a.s; }).slice(0, 18).map(function (o) { return o.x; });
			sel = 0; draw();
		}
		function hi(text) {
			var t = String(text), n = norm(t), marks = [];
			toks.forEach(function (k) { if (!k) return; var i = n.indexOf(k); if (i >= 0) marks.push([i, i + k.length]); });
			if (!marks.length || n.length !== t.length) return esc(t);
			marks.sort(function (a, b) { return a[0] - b[0]; }); var out = "", p = 0;
			marks.forEach(function (m) { if (m[0] < p) return; out += esc(t.slice(p, m[0])) + "<mark>" + esc(t.slice(m[0], m[1])) + "</mark>"; p = m[1]; });
			return out + esc(t.slice(p));
		}
		function draw() {
			box.hidden = false;
			box.innerHTML = items.length ? items.map(function (x, i) { return '<button type="button" class="vd-sres-i" role="option" data-si="' + i + '" aria-selected="' + (i === sel) + '"><span class="vd-sres-k">' + esc(x.k) + '</span><span class="vd-sres-l">' + hi(x.l) + "</span>" + (x.sub ? "<kbd>" + esc(x.sub) + "</kbd>" : "") + "</button>"; }).join("")
				: '<div class="vd-sres-none">Nothing matches. Try “noise”, “fade”, “title”, “export”, a file name or words from a caption.</div>';
			var cur = box.querySelector('[aria-selected="true"]'); if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: "nearest" });
		}
		function pick(i) { var x = items[i]; if (!x) return; box.hidden = true; inp.value = ""; inp.blur(); x.run(); }
		box.addEventListener("mousedown", function (e) { var b = e.target.closest("[data-si]"); if (!b) return; e.preventDefault(); pick(+b.getAttribute("data-si")); });
		inp.addEventListener("input", run); inp.addEventListener("focus", run);
		inp.addEventListener("keydown", function (e) {
			e.stopPropagation();
			if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); draw(); }
			else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); }
			else if (e.key === "Enter") { e.preventDefault(); pick(sel); }
			else if (e.key === "Escape") { e.preventDefault(); inp.value = ""; box.hidden = true; inp.blur(); }
		});
		document.addEventListener("click", function (e) { if (!e.target.closest || !e.target.closest("#vd-searchw")) box.hidden = true; });
		document.addEventListener("keydown", function (e) { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === "k" || e.key === "K") && app.getClientRects().length) { e.preventDefault(); e.stopPropagation(); inp.focus(); inp.select(); } }, true);
		VE.search = { build: build, open: function (q) { inp.value = q || ""; inp.focus(); run(); } };
	})();
	// what the apps need of this page's own functions
	VE.app = {
		proj: proj, ui: UI, toast: toast, saveProject: saveProject, askOpenProject: askOpenProject, openProject: openProject, importFiles: importFiles, openExport: openExport, exporting: function () { return exporting; }, cancelExport: function () { if (exporting) exporting.cancel = true; },
		dirty: function () { return !!proj.h && proj.savedRev !== rev; }, link: linkProject, projText: function () { return JSON.stringify(projData()); }, openText: openProjectText, setWin: setWin, relayout: relayout, menu: function (a) { var b = fm.querySelector('[data-act="' + a + '"]'); if (b) b.click(); }, edit: function (a) { renderEdit(); var b = em.querySelector('[data-ea="' + a + '"]'); if (b) b.click(); }, closeDialog: closeDialog, dialog: dialog
	};
	window.MESVideoEditor = VE;   // for testing from the console
})();
