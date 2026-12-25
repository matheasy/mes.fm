/* MES Converter, the pure part (no page, no files): what a dropped file is, what it can become, names and sizes, photo details (EXIF),
 * small file writers (TIFF, BMP, ICO, PDF from pictures) and ZIP. Browser and worker global MESConvCore; node: require(). Tests: node converter-app/tests/core.cjs */
(function (root) {
	"use strict";
	/* ---------- what is it ---------- */
	var EXT = {
		picture: "jpg jpeg jfif png webp gif bmp avif heic heif hif tif tiff svg ico psd tga dds jp2 j2k jpx jls pcx ppm pgm pbm pam pfm exr hdr qoi sgi ras xbm xpm",
		video: "mp4 m4v mov qt webm mkv avi wmv asf flv f4v mpg mpeg mpe m1v m2v vob ts mts m2ts 3gp 3g2 ogv rm rmvb dv mxf divx wtv gxf nsv amv mjpg mjpeg",
		sound: "mp3 m4a m4b aac wav wave ogg oga opus flac aif aiff aifc wma amr ac3 eac3 dts caf au snd ape wv tta mpc mka weba ra voc w64 mp2 tak",
		pdf: "pdf", archive: "zip 7z rar tar gz tgz bz2 tbz tbz2 xz txz lzma zst iso cab lzh lha cbz cbr cpio xar jar"
	}, KIND = {};
	Object.keys(EXT).forEach(function (k) { EXT[k].split(" ").forEach(function (e) { KIND[e] = k; }); });
	function extOf(n) { var m = /\.([A-Za-z0-9]{1,8})$/.exec(n || ""); return m ? m[1].toLowerCase() : ""; }
	function baseOf(n) { return String(n || "file").replace(/^.*[\\\/]/, "").replace(/\.(tar\.)?[A-Za-z0-9]{1,8}$/i, "") || "file"; }
	function at(u, i, s) { for (var k = 0; k < s.length; k++) if (u[i + k] !== s.charCodeAt(k)) return false; return true; }
	/* the first bytes say more than the name: {kind, ext} or null */
	function sniff(u) {
		if (!u || u.length < 4) return null; var h = function () { for (var i = 0; i < arguments.length; i++) if (u[i] !== arguments[i]) return false; return true; };
		if (h(255, 216, 255)) return { kind: "picture", ext: "jpg" }; if (h(137, 80, 78, 71)) return { kind: "picture", ext: "png" }; if (at(u, 0, "GIF8")) return { kind: "picture", ext: "gif" };
		if (at(u, 0, "RIFF") && at(u, 8, "WEBP")) return { kind: "picture", ext: "webp" }; if (at(u, 0, "RIFF") && at(u, 8, "AVI ")) return { kind: "video", ext: "avi" }; if ((at(u, 0, "RIFF") || at(u, 0, "RF64")) && at(u, 8, "WAVE")) return { kind: "sound", ext: "wav" };
		if (at(u, 4, "ftyp")) { var b = String.fromCharCode(u[8], u[9], u[10], u[11]); if (/^(heic|heix|heim|heis|hevc|hevx|mif1|msf1)$/.test(b)) { if (b === "mif1") for (var i = 16; i < 40; i += 4) if (at(u, i, "avif")) return { kind: "picture", ext: "avif" }; return { kind: "picture", ext: "heic" }; } if (/^avi[fs]$/.test(b)) return { kind: "picture", ext: "avif" }; if (/^M4[AB] $/.test(b)) return { kind: "sound", ext: "m4a" }; return { kind: "video", ext: b === "qt  " ? "mov" : "mp4" }; }
		if (at(u, 0, "%PDF")) return { kind: "pdf", ext: "pdf" }; if (h(80, 75, 3, 4) || h(80, 75, 5, 6)) return { kind: "archive", ext: "zip" }; if (at(u, 0, "Rar!")) return { kind: "archive", ext: "rar" }; if (h(55, 122, 188, 175)) return { kind: "archive", ext: "7z" }; if (h(31, 139)) return { kind: "archive", ext: "gz" }; if (at(u, 257, "ustar")) return { kind: "archive", ext: "tar" };
		if (at(u, 0, "ID3") || at(u, 0, "fLaC")) return { kind: "sound", ext: u[0] === 73 ? "mp3" : "flac" }; if (at(u, 0, "II*") || at(u, 0, "MM\0*")) return { kind: "picture", ext: "tif" }; if (at(u, 0, "BM") && u[14] === 40) return { kind: "picture", ext: "bmp" }; if (h(26, 69, 223, 163)) return { kind: "video", ext: "mkv" }; if (h(48, 38, 178, 117)) return { kind: "video", ext: "wmv" }; if (at(u, 0, "FLV")) return { kind: "video", ext: "flv" }; if (at(u, 0, "8BPS")) return { kind: "picture", ext: "psd" };
		return null;
	}
	/* office files are zips inside, but nobody wants to unpack them by accident; a sound in a video container keeps the name's word (wma, webm, mka) */
	var PACKED = /^(docx|xlsx|pptx|odt|ods|odp|epub|apk|ipa|jar|mesproj|xlsm|docm|pages|numbers|key)$/;
	function kindOf(name, head, type) {
		var e = extOf(name), s = sniff(head), k = KIND[e];
		if (PACKED.test(e) && e !== "jar") return { kind: "other", ext: e };
		if (s) { if (s.kind === "video" && k === "sound") return { kind: "sound", ext: e }; if (s.kind === "archive" && k !== "archive" && e) return { kind: s.ext === "gz" ? "archive" : "other", ext: e }; if (k === s.kind) return { kind: k, ext: e }; return s; }
		if (k) return { kind: k, ext: e }; if (/^image\//.test(type || "")) return { kind: "picture", ext: e }; if (/^video\//.test(type || "")) return { kind: "video", ext: e }; if (/^audio\//.test(type || "")) return { kind: "sound", ext: e };
		return { kind: "other", ext: e };
	}
	/* more than one picture in a GIF = a short film. Needs the first ~2 MB */
	function gifMoves(u) { if (!at(u, 0, "GIF8")) return false; var p = 13 + (u[10] & 128 ? 3 << ((u[10] & 7) + 1) : 0), n = 0; while (p < u.length) { var c = u[p++]; if (c === 0x3b) break; if (c === 0x21) { p++; while (p < u.length && u[p]) p += u[p] + 1; p++; } else if (c === 0x2c) { if (++n > 1) return true; var f = u[p + 8]; p += 9 + (f & 128 ? 3 << ((f & 7) + 1) : 0) + 1; while (p < u.length && u[p]) p += u[p] + 1; p++; } else break; } return false; }

	/* ---------- what it can become ---------- */
	var TO = {
		picture: [["jpg", "JPG", "Opens everywhere"], ["png", "PNG", "Exact, keeps transparency"], ["webp", "WebP", "Small, for the web"], ["avif", "AVIF", "Smallest, newer programs"], ["pdf", "PDF", "For printing and sending"], ["tif", "TIFF", "For print shops"], ["gif", "GIF", "256 colours"], ["bmp", "BMP", "Old Windows programs"], ["ico", "ICO", "Icons"]],
		video: [["mp4", "MP4", "Plays everywhere"], ["mov", "MOV", "For Apple programs"], ["mkv", "MKV", "Holds everything"], ["webm", "WebM", "For websites"], ["gif", "GIF", "Moving picture, no sound"], ["mp3", "MP3", "Only the sound"], ["m4a", "M4A", "Only the sound"], ["wav", "WAV", "Only the sound, exact"]],
		sound: [["mp3", "MP3", "Plays everywhere"], ["m4a", "M4A", "Better sound, same size"], ["wav", "WAV", "Exact, large"], ["flac", "FLAC", "Exact, half the size of WAV"], ["ogg", "OGG", "Opus, very small"]]
	};
	var MIME = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", avif: "image/avif", pdf: "application/pdf", tif: "image/tiff", gif: "image/gif", bmp: "image/bmp", ico: "image/x-icon", mp4: "video/mp4", mov: "video/quicktime", mkv: "video/x-matroska", webm: "video/webm", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", flac: "audio/flac", ogg: "audio/ogg", zip: "application/zip", txt: "text/plain" };
	function mimeOf(name) { return MIME[extOf(name)] || (KIND[extOf(name)] === "picture" ? "image/" + extOf(name) : "application/octet-stream"); }
	var SOUNDS = /^(mp3|m4a|wav|flac|ogg)$/;
	var DEF = {
		picture: { act: "convert", to: "jpg", q: 90, level: "balanced", keepf: "keep", kb: 0, side: 0, info: "noplace", bg: "#ffffff", one: false },
		video: { act: "convert", to: "mp4", codec: "avc", quality: "high", level: "balanced", mb: 0, height: 0, fps: 0, mute: false, gifw: 480, giffps: 12, kbps: 192 },
		sound: { act: "convert", to: "mp3", kbps: 192, level: "balanced", mono: false }, pdf: { level: "balanced" }, archive: {}, other: {}, zip: false
	};
	/* picture levels: quality, colours of a PNG, longest side */
	var PIC = { light: { q: 86, col: 256, side: 0 }, balanced: { q: 76, col: 256, side: 0 }, strong: { q: 60, col: 64, side: 2000 } };
	/* video levels: crf-like number for H.264, bits per pixel when the encoder only takes a bit rate, height */
	var VID = { best: { qp: 18, bpp: 0.17, h: 0, a: 256 }, high: { qp: 21, bpp: 0.12, h: 0, a: 192 }, normal: { qp: 25, bpp: 0.075, h: 0, a: 160 }, light: { qp: 23, bpp: 0.09, h: 0, a: 160 }, balanced: { qp: 26, bpp: 0.062, h: 1080, a: 128 }, strong: { qp: 29, bpp: 0.045, h: 720, a: 96 } };
	var SND = { light: { kbps: 128, mono: false }, balanced: { kbps: 96, mono: false }, strong: { kbps: 56, mono: true } };
	function smallExt(kind, ext, o) {
		if (kind === "picture") { if (o.keepf !== "keep") return o.keepf; return ext === "jpeg" || ext === "jfif" ? "jpg" : /^(jpg|png|webp|avif)$/.test(ext) ? ext : /^(gif|bmp|ico|tga|qoi|pcx|xpm|xbm)$/.test(ext) ? "png" : "jpg"; }
		if (kind === "video") return "mp4"; if (kind === "sound") return /^(m4a|m4b|aac)$/.test(ext) ? "m4a" : /^(ogg|oga|opus)$/.test(ext) ? "ogg" : "mp3"; return ext;
	}
	/* {ext, why, small, copy}: what will be made of a file of this kind with these options (copy = goes along as it is) */
	function plan(kind, ext, o) {
		if (kind === "other") return { copy: true, ext: ext }; if (kind === "archive") return { ext: "", unpack: true }; if (kind === "pdf") return { ext: "pdf", small: true };
		o = o[kind]; return o.act === "shrink" ? { ext: smallExt(kind, ext, o), small: true } : { ext: o.to, small: false };
	}
	function clean(s) { s = String(s).replace(/[\\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/\s+/g, " ").replace(/^[.\s]+/, "").slice(0, 150).replace(/[.\s]+$/, ""); if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s)) s = "_" + s; return s || "file"; }
	function unique(name, used) { var e = /(\.tar)?\.[A-Za-z0-9]{1,8}$/.exec(name), b = e ? name.slice(0, e.index) : name, x = e ? e[0] : "", n = name, i = 2; while (used[n.toLowerCase()]) n = b + " " + i++ + x; used[n.toLowerCase()] = 1; return n; }
	function outName(name, p, used) { return unique(clean(baseOf(name) + (p.small ? " small" : "")) + (p.ext ? "." + p.ext : ""), used || {}); }
	function bytes(b) { if (!(b >= 0)) return ""; if (b < 1000) return b + " B"; var u = ["KB", "MB", "GB", "TB"], k = -1; do { b /= 1000; k++; } while (b >= 999.5 && k < 3); return (b < 9.95 ? b.toFixed(1) : Math.round(b)) + " " + u[k]; }
	function change(a, b) { if (!(a > 0)) return ""; var p = Math.round((b - a) / a * 100); if (p > 150) return Math.round(b / a) + " times the size"; return p === 0 ? "same size" : p < 0 ? "−" + -p + " %" : "+" + p + " %"; }
	function time(s) { s = Math.max(0, Math.round(s || 0)); var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (x < 10 ? "0" : "") + x; }
	function fit(w, h, side) { var s = side > 0 ? Math.min(1, side / Math.max(w, h)) : 1; return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) }; }
	/* never larger than a device can draw: phones about 64 million pixels, computers 250 */
	function cap(w, h, mp, side) { var s = Math.min(1, Math.sqrt(mp * 1e6 / (w * h)), side / Math.max(w, h)); return s < 1 ? { w: Math.max(1, Math.floor(w * s)), h: Math.max(1, Math.floor(h * s)), cut: true } : { w: w, h: h, cut: false }; }
	/* size of a video: at most `max` for its SHORT side (1080 = 1080p, upright phones too), even numbers */
	function vsize(w, h, max) { var s = max > 0 ? Math.min(1, max / Math.min(w, h)) : 1; return { w: Math.max(2, Math.round(w * s / 2) * 2), h: Math.max(2, Math.round(h * s / 2) * 2) }; }
	/* numbers for the video encoder. i = {w, h, fps, dur, size, abps} */
	function videoPlan(i, o) {
		var small = o.act === "shrink", l = VID[small ? o.level : o.quality] || VID.high, lim = o.height > 0 ? o.height : small ? l.h : 0, d = vsize(i.w, i.h, lim), fps = o.fps > 0 && i.fps > o.fps + 0.5 ? o.fps : 0, f = Math.min(60, fps || i.fps || 30), px = d.w * d.h * f, eff = { hevc: 0.65, av1: 0.55, vp9: 0.7, avc: 1 }[o.codec] || 1;
		var room = small ? 1 : Math.min(2, Math.max(1, Math.pow(921600 / (d.w * d.h), 0.4)));   /* small pictures need more bits per point (used where the device can't hold a quality, only a bit rate) */
		var r = { w: d.w, h: d.h, scale: d.w !== i.w || d.h !== i.h, fps: fps, qp: l.qp, bps: Math.round(Math.max(200000, px * l.bpp * eff * room)), abps: l.a * 1000, target: 0, mono: false };
		if (small && o.mb > 0 && i.dur > 0) {
			var total = o.mb * 1e6 * 8 * 0.97 / i.dur, a = o.mute ? 0 : Math.min(r.abps, Math.max(32000, total * 0.12)); r.abps = a < 48000 ? 48000 : a < 80000 ? 64000 : a < 120000 ? 96000 : 128000; r.mono = r.abps < 64000; r.bps = Math.round(total - (o.mute ? 0 : r.abps)); r.target = o.mb * 1e6; r.qp = 0; r.tooSmall = r.bps < 60000; r.bps = Math.max(60000, r.bps);
			if (!(o.height > 0)) { var steps = [2160, 1440, 1080, 720, 540, 480, 360, 240], s0 = Math.min(i.w, i.h); for (var k = 0; k < steps.length; k++) { var c = vsize(i.w, i.h, Math.min(s0, steps[k])); r.w = c.w; r.h = c.h; if (r.bps / (c.w * c.h * f) >= 0.035 * eff) break; } r.scale = r.w !== i.w || r.h !== i.h; }
		} else if (small && i.size > 0 && i.dur > 0) { var src = i.size * 8 / i.dur - (i.abps || 128000); if (src > 100000) r.bps = Math.min(r.bps, Math.round(src * 0.8)); }
		return r;
	}
	/* AVC level for a size, so that players know what comes: "avc1.6400xx" is chosen by the encoder library; gif sizes */
	function gifSize(w, h, width) { var s = Math.min(1, width / w); return { w: Math.max(2, Math.round(w * s)), h: Math.max(2, Math.round(h * s)) }; }
	/* the best quality whose result is at most `target` bytes: enc(q) -> Promise of the size */
	async function search(enc, target, lo, hi, steps) {
		var a = lo, z = hi, best = 0, b = await enc(hi); if (b <= target) return { q: hi, ok: true }; b = await enc(lo); if (b > target) return { q: lo, ok: false }; best = lo;
		for (var i = 0; i < (steps || 6) && z - a > 1; i++) { var m = Math.round((a + z) / 2); if (await enc(m) <= target) best = a = m; else z = m; } return { q: best, ok: true };
	}

	/* ---------- photo details (EXIF): found in the source, put into the result, turned upright, without the place ---------- */
	function u16(d, p, le) { return d.getUint16(p, le); } function u32(d, p, le) { return d.getUint32(p, le); }
	function view(u) { return new DataView(u.buffer, u.byteOffset, u.byteLength); }
	/* the TIFF block of the details, or null. u = the first bytes of the file (a few MB are enough) */
	function readExif(u) {
		var d = view(u), p;
		if (u[0] === 255 && u[1] === 216) { p = 2; while (p + 4 < u.length && u[p] === 255) { var m = u[p + 1], n = u16(d, p + 2); if (m === 0xda) break; if (m === 0xe1 && at(u, p + 4, "Exif\0\0") && p + 2 + n <= u.length) return u.slice(p + 10, p + 2 + n); p += 2 + n; } return null; }
		if (at(u, 1, "PNG")) { p = 8; while (p + 12 <= u.length) { var l = u32(d, p); if (at(u, p + 4, "eXIf") && p + 8 + l <= u.length) return u.slice(p + 8, p + 8 + l); if (at(u, p + 4, "IEND")) break; p += 12 + l; } return null; }
		if (at(u, 8, "WEBP")) { p = 12; while (p + 8 <= u.length) { var s = u32(d, p + 4, true); if (at(u, p, "EXIF") && p + 8 + s <= u.length) { var x = u.slice(p + 8, p + 8 + s); return at(x, 0, "Exif\0\0") ? x.slice(6) : x; } p += 8 + s + (s & 1); } return null; }
		if (at(u, 4, "ftyp")) for (p = 16; p + 16 < u.length; p++) if (u[p] === 69 && at(u, p, "Exif\0\0") && (at(u, p + 6, "II*\0") || at(u, p + 6, "MM\0*"))) return u.slice(p + 6, Math.min(u.length, p + 6 + 60000));
		return null;
	}
	/* upright, and without the place when asked; also cuts the small preview off when the block is too long for a JPEG */
	function fixExif(x, noPlace) {
		if (!x || x.length < 14) return null; x = x.slice(); var d = view(x), le = x[0] === 73, sz = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 }; if (u16(d, 2, le) !== 42) return null;
		function wipe(o) { if (o + 2 > x.length) return; var n = u16(d, o, le); for (var i = 0; i < n; i++) { var e = o + 2 + i * 12; if (e + 12 > x.length) break; var len = (sz[u16(d, e + 2, le)] || 1) * u32(d, e + 4, le), v = u32(d, e + 8, le); if (len > 4 && v + len <= x.length) x.fill(0, v, v + len); x.fill(0, e, e + 12); } d.setUint16(o, 0, le); }
		var o = u32(d, 4, le); if (o + 2 > x.length) return null; var n = u16(d, o, le), end = o + 2 + n * 12;
		for (var i = 0; i < n; i++) { var e = o + 2 + i * 12; if (e + 12 > x.length) return null; var tag = u16(d, e, le); if (tag === 0x112) d.setUint16(e + 8, 1, le); if (tag === 0x8825 && noPlace) wipe(u32(d, e + 8, le)); }
		if (end + 4 <= x.length) d.setUint32(end, 0, le);   /* the old small preview shows the old picture */
		return x.length > 65000 ? null : x;
	}
	function join(list) { var n = 0; list.forEach(function (x) { n += x.length; }); var o = new Uint8Array(n), p = 0; list.forEach(function (x) { o.set(x, p); p += x.length; }); return o; }
	function text(s) { var o = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; }
	function addExif(u, x, ext) {
		if (!x) return u;
		if (ext === "jpg") { var h = new Uint8Array(10); h[0] = 255; h[1] = 0xe1; view(h).setUint16(2, x.length + 8); h.set(text("Exif\0\0"), 4); return join([u.subarray(0, 2), h, x, u.subarray(2)]); }
		if (ext === "png") { var c = new Uint8Array(12 + x.length); view(c).setUint32(0, x.length); c.set(text("eXIf"), 4); c.set(x, 8); view(c).setUint32(8 + x.length, crc(c.subarray(4, 8 + x.length))); return join([u.subarray(0, 33), c, u.subarray(33)]); }
		if (ext === "webp") {
			var d = view(u), body = u.subarray(12), v; if (at(u, 12, "VP8X")) { body = u.slice(12); body[8] |= 8; } else {
				var w, hh, al = 0; if (at(u, 12, "VP8L")) { var b = d.getUint32(21, true); w = (b & 16383) + 1; hh = (b >>> 14 & 16383) + 1; al = b >>> 28 & 1; } else { w = d.getUint16(26, true) & 16383; hh = d.getUint16(28, true) & 16383; }
				v = new Uint8Array(18); v.set(text("VP8X")); v[4] = 10; v[8] = 8 | (al ? 16 : 0); v[12] = w - 1; v[13] = w - 1 >> 8; v[14] = w - 1 >> 16; v[15] = hh - 1; v[16] = hh - 1 >> 8; v[17] = hh - 1 >> 16; body = join([v, body]);
			}
			var e = new Uint8Array(8); e.set(text("EXIF")); view(e).setUint32(4, x.length, true); var r = join([text("RIFF\0\0\0\0WEBP"), body, e, x, new Uint8Array(x.length & 1)]); view(r).setUint32(4, r.length - 8, true); return r;
		}
		return u;
	}

	/* ---------- small writers ---------- */
	var TAB = null;
	function crc(u, c) { if (!TAB) { TAB = new Uint32Array(256); for (var n = 0; n < 256; n++) { var k = n; for (var j = 0; j < 8; j++) k = k & 1 ? 0xEDB88320 ^ k >>> 1 : k >>> 1; TAB[n] = k; } } c = c === undefined ? -1 : ~c; for (var i = 0; i < u.length; i++) c = TAB[(c ^ u[i]) & 255] ^ c >>> 8; return ~c >>> 0; }
	/* TIFF, RGB or RGBA, one strip, zip-packed (zlib) when `packed` is given (packed = the deflated pixels) */
	function tiff(w, h, alpha, data, isPacked) {
		var ch = alpha ? 4 : 3, tags = [[256, 4, 1, w], [257, 4, 1, h], [258, 3, ch, 0], [259, 3, 1, isPacked ? 8 : 1], [262, 3, 1, 2], [273, 4, 1, 0], [277, 3, 1, ch], [278, 4, 1, h], [279, 4, 1, data.length], [282, 5, 1, 0], [283, 5, 1, 0], [296, 3, 1, 2]].concat(alpha ? [[338, 3, 1, 2]] : []);
		var ifd = 8, end = ifd + 2 + tags.length * 12 + 4, bits = end, res = bits + 8, px = res + 8, o = new Uint8Array(px + data.length), d = view(o); o.set(text("II*\0")); d.setUint32(4, ifd, true); d.setUint16(ifd, tags.length, true);
		tags.forEach(function (t, i) { var p = ifd + 2 + i * 12, v = t[0] === 258 ? bits : t[0] === 273 ? px : t[1] === 5 ? res : t[3]; d.setUint16(p, t[0], true); d.setUint16(p + 2, t[1], true); d.setUint32(p + 4, t[2], true); if (t[1] === 3 && t[2] === 1) d.setUint16(p + 8, v, true); else d.setUint32(p + 8, v, true); });
		for (var i = 0; i < 4; i++) d.setUint16(bits + i * 2, 8, true); d.setUint32(res, 72, true); d.setUint32(res + 4, 1, true); o.set(data, px); return o;
	}
	function rgb(px) { var n = px.length / 4, o = new Uint8Array(n * 3); for (var i = 0, j = 0, k = 0; i < n; i++, j += 4) { o[k++] = px[j]; o[k++] = px[j + 1]; o[k++] = px[j + 2]; } return o; }
	function bmp(w, h, px) { var row = w * 3 + 3 & ~3, o = new Uint8Array(54 + row * h), d = view(o); o[0] = 66; o[1] = 77; d.setUint32(2, o.length, true); d.setUint32(10, 54, true); d.setUint32(14, 40, true); d.setInt32(18, w, true); d.setInt32(22, h, true); d.setUint16(26, 1, true); d.setUint16(28, 24, true); d.setUint32(34, row * h, true); d.setInt32(38, 2835, true); d.setInt32(42, 2835, true); for (var y = 0; y < h; y++) { var p = 54 + (h - 1 - y) * row, s = y * w * 4; for (var x = 0; x < w; x++, s += 4) { o[p++] = px[s + 2]; o[p++] = px[s + 1]; o[p++] = px[s]; } } return o; }
	function ico(list) { /* [{s, png}] */ var o = new Uint8Array(6 + 16 * list.length), d = view(o), p = o.length; d.setUint16(2, 1, true); d.setUint16(4, list.length, true); list.forEach(function (x, i) { var q = 6 + i * 16; o[q] = o[q + 1] = x.s & 255; d.setUint16(q + 4, 1, true); d.setUint16(q + 6, 32, true); d.setUint32(q + 8, x.png.length, true); d.setUint32(q + 12, p, true); p += x.png.length; }); return join([o].concat(list.map(function (x) { return x.png; }))); }
	/* a PDF whose pages are JPEG pictures: [{w, h, jpg}] ; the longer side is at most an A4 page */
	function pdf(pages, parts) {   /* parts = give back the pieces (for a Blob): then the pictures may be Blobs, which can stay on the disk */
		var size = function (x) { return x.length === undefined ? x.size : x.length; }, out = [], pos = 0, off = [], put = function (x) { var u = typeof x === "string" ? text(x) : x; out.push(u); pos += size(u); }, obj = function (n, s, data) { off[n] = pos; put(n + " 0 obj\n" + s + "\n"); if (data) { put("stream\n"); put(data); put("\nendstream\n"); } put("endobj\n"); };
		put("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"); obj(1, "<< /Type /Catalog /Pages 2 0 R >>"); obj(2, "<< /Type /Pages /Count " + pages.length + " /Kids [" + pages.map(function (x, i) { return 3 + i * 3 + " 0 R"; }).join(" ") + "] >>");
		pages.forEach(function (p, i) { var s = Math.min(0.75, 842 / Math.max(p.w, p.h)), w = (p.w * s).toFixed(2), h = (p.h * s).toFixed(2), n = 3 + i * 3, c = text("q " + w + " 0 0 " + h + " 0 0 cm /I Do Q");
			obj(n, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + w + " " + h + "] /Resources << /XObject << /I " + (n + 2) + " 0 R >> >> /Contents " + (n + 1) + " 0 R >>"); obj(n + 1, "<< /Length " + c.length + " >>", c); obj(n + 2, "<< /Type /XObject /Subtype /Image /Width " + p.w + " /Height " + p.h + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + size(p.jpg) + " >>", p.jpg); });
		var x = pos, n = off.length; put("xref\n0 " + n + "\n0000000000 65535 f \n"); for (var i = 1; i < n; i++) put(String(off[i]).padStart(10, "0") + " 00000 n \n"); put("trailer\n<< /Size " + n + " /Root 1 0 R >>\nstartxref\n" + x + "\n%%EOF\n"); return parts ? out : join(out);
	}

	/* ---------- ZIP: written piece by piece (any size), read piece by piece ---------- */
	var STORED = /^(jpe?g|png|webp|avif|heic|gif|mp4|m4v|mov|mkv|webm|mp3|m4a|aac|ogg|opus|flac|wmv|zip|7z|rar|gz|bz2|xz|docx|xlsx|pptx|pdf)$/;
	/* files: [{name, blob, time?}] ; write(u8, position) -> Promise. Returns the length */
	async function zipWrite(files, write, onPart, stop) {
		var pos = 0, dir = [], total = files.reduce(function (a, f) { return a + f.blob.size; }, 0), seen = 0, enc = new TextEncoder();
		for (var i = 0; i < files.length; i++) {
			var f = files[i], nm = enc.encode(f.name), t = new Date(f.time || Date.now()), dos = Math.max(0, t.getFullYear() - 1980) << 25 | t.getMonth() + 1 << 21 | t.getDate() << 16 | t.getHours() << 11 | t.getMinutes() << 5 | t.getSeconds() >> 1, big = f.blob.size > 0xf0000000, method = STORED.test(extOf(f.name)) || !f.blob.size ? 0 : 8, start = pos, head = 30 + nm.length + (big ? 20 : 0), c = 0, raw = 0, packed = 0; pos += head;
			var src = f.blob.stream().pipeThrough(new TransformStream({ transform: function (b, ctl) { if (stop && stop()) throw new DOMException("Stopped", "AbortError"); c = crc(b, c); raw += b.length; seen += b.length; if (onPart) onPart(total ? seen / total : 1); ctl.enqueue(b); } }));
			if (method) src = src.pipeThrough(new CompressionStream("deflate-raw")); var rd = src.getReader(), r; while (!(r = await rd.read()).done) { await write(r.value, pos); pos += r.value.length; packed += r.value.length; }
			var h = new Uint8Array(head), d = view(h); d.setUint32(0, 0x04034b50, true); d.setUint16(4, big ? 45 : 20, true); d.setUint16(6, 0x800, true); d.setUint16(8, method, true); d.setUint32(10, dos >>> 0, true); d.setUint32(14, c, true); d.setUint32(18, big ? 0xffffffff : packed, true); d.setUint32(22, big ? 0xffffffff : raw, true); d.setUint16(26, nm.length, true); d.setUint16(28, big ? 20 : 0, true); h.set(nm, 30);
			if (big) { d.setUint16(30 + nm.length, 1, true); d.setUint16(32 + nm.length, 16, true); d.setBigUint64(34 + nm.length, BigInt(raw), true); d.setBigUint64(42 + nm.length, BigInt(packed), true); } await write(h, start);
			var z = big || start > 0xfffffff0, e = new Uint8Array(46 + nm.length + (z ? 28 : 0)), g = view(e); g.setUint32(0, 0x02014b50, true); g.setUint16(4, 45, true); g.setUint16(6, z ? 45 : 20, true); g.setUint16(8, 0x800, true); g.setUint16(10, method, true); g.setUint32(12, dos >>> 0, true); g.setUint32(16, c, true); g.setUint32(20, z ? 0xffffffff : packed, true); g.setUint32(24, z ? 0xffffffff : raw, true); g.setUint16(28, nm.length, true); g.setUint16(30, z ? 28 : 0, true); g.setUint32(42, z ? 0xffffffff : start, true); e.set(nm, 46);
			if (z) { var q = 46 + nm.length; g.setUint16(q, 1, true); g.setUint16(q + 2, 24, true); g.setBigUint64(q + 4, BigInt(raw), true); g.setBigUint64(q + 12, BigInt(packed), true); g.setBigUint64(q + 20, BigInt(start), true); } dir.push(e);
		}
		var cd = join(dir), cp = pos, n = files.length, z64 = cp > 0xfffffff0 || n > 65534; await write(cd, pos); pos += cd.length;
		if (z64) { var a = new Uint8Array(76), v = view(a); v.setUint32(0, 0x06064b50, true); v.setBigUint64(4, 44n, true); v.setUint16(12, 45, true); v.setUint16(14, 45, true); v.setBigUint64(24, BigInt(n), true); v.setBigUint64(32, BigInt(n), true); v.setBigUint64(40, BigInt(cd.length), true); v.setBigUint64(48, BigInt(cp), true); v.setUint32(56, 0x07064b50, true); v.setBigUint64(64, BigInt(pos), true); v.setUint32(72, 1, true); await write(a, pos); pos += 76; }
		var en = new Uint8Array(22), w = view(en); w.setUint32(0, 0x06054b50, true); w.setUint16(8, Math.min(n, 65535), true); w.setUint16(10, Math.min(n, 65535), true); w.setUint32(12, cd.length, true); w.setUint32(16, z64 ? 0xffffffff : cp, true); await write(en, pos); return pos + 22;
	}
	async function part(b, a, z) { return new Uint8Array(await b.slice(a, z).arrayBuffer()); }
	/* a path from an archive, made harmless: no "..", no drive, no leading slash */
	function safePath(p) { return String(p).replace(/\\/g, "/").split("/").filter(function (x) { return x && x !== "." && x !== ".."; }).map(clean).join("/"); }
	/* [{name, size, method, locked, open() -> ReadableStream}] or null when this is no ZIP this reader knows */
	async function zipRead(blob) {
		var n = blob.size, tail = await part(blob, Math.max(0, n - 66000), n), i = tail.length - 22, d = view(tail); while (i >= 0 && d.getUint32(i, true) !== 0x06054b50) i--; if (i < 0) return null;
		var count = d.getUint16(i + 10, true), size = d.getUint32(i + 12, true), off = d.getUint32(i + 16, true);
		if (off === 0xffffffff || count === 65535 || size === 0xffffffff) { if (i < 20 || d.getUint32(i - 20, true) !== 0x07064b50) return null; var o64 = Number(d.getBigUint64(i - 12, true)), e = view(await part(blob, o64, o64 + 56)); if (e.getUint32(0, true) !== 0x06064b50) return null; count = Number(e.getBigUint64(32, true)); size = Number(e.getBigUint64(40, true)); off = Number(e.getBigUint64(48, true)); }
		var c = await part(blob, off, off + size), v = view(c), p = 0, out = [], u8 = new TextDecoder("utf-8", { fatal: true }), old = new TextDecoder("windows-1252");
		for (var k = 0; k < count && p + 46 <= c.length; k++) {
			if (v.getUint32(p, true) !== 0x02014b50) return null; var flag = v.getUint16(p + 8, true), m = v.getUint16(p + 10, true), sum = v.getUint32(p + 16, true), cs = v.getUint32(p + 20, true), rs = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), el = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true), raw = c.subarray(p + 46, p + 46 + nl), name; try { name = u8.decode(raw); } catch (x) { name = old.decode(raw); }
			for (var q = p + 46 + nl, qe = q + el; q + 4 <= qe;) { var id = v.getUint16(q, true), sz = v.getUint16(q + 2, true), r = q + 4; if (id === 1) { if (rs === 0xffffffff) { rs = Number(v.getBigUint64(r, true)); r += 8; } if (cs === 0xffffffff) { cs = Number(v.getBigUint64(r, true)); r += 8; } if (lo === 0xffffffff) lo = Number(v.getBigUint64(r, true)); } q += 4 + sz; }
			var dos = v.getUint32(p + 12, true); if (!/[\/\\]$/.test(name)) out.push(entry(name, m, flag & 1, cs, rs, lo, sum, dos)); p += 46 + nl + el + cl;
		}
		function entry(name, m, locked, cs, rs, lo, sum, dos) {
			return { name: name, size: rs, method: m, locked: !!locked, can: !locked && (m === 0 || m === 8), time: new Date((dos >>> 25) + 1980, (dos >>> 21 & 15) - 1, dos >>> 16 & 31, dos >>> 11 & 31, dos >>> 5 & 63, (dos & 31) * 2).getTime(), open: async function () {
				var h = view(await part(blob, lo, lo + 30)); if (h.getUint32(0, true) !== 0x04034b50) throw new Error("This archive is damaged."); var a = lo + 30 + h.getUint16(26, true) + h.getUint16(28, true), s = blob.slice(a, a + cs).stream(), x = 0; if (m === 8) s = s.pipeThrough(new DecompressionStream("deflate-raw"));
				return s.pipeThrough(new TransformStream({ transform: function (b, ctl) { x = crc(b, x); ctl.enqueue(b); }, flush: function (ctl) { if (sum && x !== sum) ctl.error(new Error("A file in this archive is damaged.")); } }));
			} };
		}
		return out;
	}
	var api = { EXT: EXT, KIND: KIND, TO: TO, DEF: DEF, PIC: PIC, VID: VID, SND: SND, SOUNDS: SOUNDS, MIME: MIME, mimeOf: mimeOf, extOf: extOf, baseOf: baseOf, sniff: sniff, kindOf: kindOf, gifMoves: gifMoves, plan: plan, smallExt: smallExt, clean: clean, unique: unique, outName: outName, bytes: bytes, change: change, time: time, fit: fit, cap: cap, vsize: vsize, videoPlan: videoPlan, gifSize: gifSize, search: search,
		readExif: readExif, fixExif: fixExif, addExif: addExif, join: join, crc: crc, tiff: tiff, rgb: rgb, bmp: bmp, ico: ico, pdf: pdf, zipWrite: zipWrite, zipRead: zipRead, safePath: safePath };
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MESConvCore = api;
})(typeof self !== "undefined" ? self : this);
