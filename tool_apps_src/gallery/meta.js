/* MES Gallery: details read out of the files themselves, for the search (pure, node-tested in gallery-tests.js). Exposed as MESGalleryMeta.
   mp4 / mov: the moov box -> date, length, picture size, GPS (Apple's com.apple.quicktime.location.ISO6709 or the older (c)xyz), camera.
   heic: the EXIF block (wrapped as a small JPEG so MESExif can read it) and the picture size. xmp: keywords and stars saved by other photo programs.
   Places: nearest town of a GPS position from data/places.json (GeoNames, offline). */
var MESGalleryMeta = (function () {
	'use strict';
	function asc(u8, a, b) { var s = ''; for (var i = a; i < b && i < u8.length; i++) s += String.fromCharCode(u8[i]); return s; }
	function u32(u8, p) { return ((u8[p] << 24) >>> 0) + (u8[p + 1] << 16) + (u8[p + 2] << 8) + u8[p + 3]; }
	function u16(u8, p) { return (u8[p] << 8) + u8[p + 1]; }
	/* one box header at p: {type, size, head} (size 0 = to the end of the file) */
	function box(u8, p) {
		if (p + 8 > u8.length) return null;
		var size = u32(u8, p), head = 8;
		if (size === 1) { if (p + 16 > u8.length) return null; size = u32(u8, p + 8) * 4294967296 + u32(u8, p + 12); head = 16; }
		return { type: asc(u8, p + 4, p + 8), size: size, head: head };
	}
	/* find the moov box by reading only the box headers: read(from, to) -> Promise<Uint8Array>. Resolves to its bytes (at most max) or null. */
	function findMoov(read, fileSize, max) {
		var p = 0, n = 0;
		function next() {
			if (p + 8 > fileSize || n++ > 60) return null;
			return read(p, Math.min(fileSize, p + 16)).then(function (u) {
				var b = box(u, 0); if (!b || !/^[\x20-\x7e\xa9]{4}$/.test(b.type)) return null;
				if (b.type === 'moov') return read(p, Math.min(fileSize, p + (b.size || fileSize - p), p + (max || 12e6)));
				if (!b.size || b.size < b.head) return null;
				p += b.size; return next();
			});
		}
		return Promise.resolve(next());
	}
	function parse6709(s) { var m = /([+-]\d{1,3}(?:\.\d+)?)([+-]\d{1,3}(?:\.\d+)?)/.exec(s || ''); if (!m) return null; var la = +m[1], lo = +m[2]; return Math.abs(la) <= 90 && Math.abs(lo) <= 180 && !(la === 0 && lo === 0) ? [la, lo] : null; }
	/* moov bytes -> {taken (ms, 0 = unknown), dur (s), w, h, gps: [lat, lon] | null, cam} */
	function mp4Meta(u8) {
		var out = { taken: 0, dur: 0, w: 0, h: 0, gps: null, cam: '' }, keys = [], CONT = { moov: 1, trak: 1, mdia: 1, udta: 1 };
		function walk(p, end) {
			var guard = 0;
			while (p + 8 <= end && guard++ < 4000) {
				var b = box(u8, p); if (!b) return;
				var size = b.size || end - p, q = p + b.head, e = Math.min(end, p + size); if (size < b.head) return;
				if (b.type === 'mvhd') {
					var v = u8[q], ct = v === 1 ? u32(u8, q + 4) * 4294967296 + u32(u8, q + 8) : u32(u8, q + 4), ts = v === 1 ? u32(u8, q + 20) : u32(u8, q + 12), d = v === 1 ? u32(u8, q + 24) * 4294967296 + u32(u8, q + 28) : u32(u8, q + 16);
					if (ct > 2082844800) { var t = (ct - 2082844800) * 1000; if (t > 0 && t < 4102444800000) out.taken = t; }
					if (ts) out.dur = d / ts;
				} else if (b.type === 'tkhd') {
					var o = q + (u8[q] === 1 ? 88 : 76), w = u32(u8, o) / 65536, h = u32(u8, o + 4) / 65536, mx = q + (u8[q] === 1 ? 52 : 40), rot = u32(u8, mx) === 0 && u32(u8, mx + 4) !== 0;
					if (w > 0 && h > 0 && w * h > out.w * out.h) { out.w = Math.round(rot ? h : w); out.h = Math.round(rot ? w : h); }
				} else if (b.type === '\xa9xyz') { if (!out.gps) out.gps = parse6709(asc(u8, q + 4, q + 4 + u16(u8, q))); }
				else if (b.type === 'loci') { var z = q + 6; while (z < e && u8[z]) z++; z += 2; if (z + 8 <= e) { var sg = function (n) { return n > 2147483647 ? (n - 4294967296) / 65536 : n / 65536; }, lo2 = sg(u32(u8, z)), la2 = sg(u32(u8, z + 4)); if (!out.gps && Math.abs(la2) <= 90 && Math.abs(lo2) <= 180 && (la2 || lo2)) out.gps = [la2, lo2]; } }
				else if (b.type === 'meta') { var full = asc(u8, q + 4, q + 8) === 'hdlr' ? 0 : 4; walk(q + full, e); }
				else if (b.type === 'keys') { var n = u32(u8, q + 4), k = q + 8; keys = [null]; for (var i = 0; i < n && k + 8 <= e; i++) { var ks = u32(u8, k); if (ks < 8) break; keys.push(asc(u8, k + 8, k + ks)); k += ks; } }
				else if (b.type === 'ilst') {
					var x = q; while (x + 8 <= e) {
						var is = u32(u8, x), id = u32(u8, x + 4); if (is < 8) break;
						var name = keys[id] || '', db = box(u8, x + 8);
						if (db && db.type === 'data') {
							var val = asc(u8, x + 24, Math.min(x + is, x + 24 + 300));
							if (/location\.ISO6709$/.test(name)) out.gps = parse6709(val) || out.gps;
							else if (/creationdate$/.test(name)) { var iso = Date.parse(val.replace(/([+-]\d\d)(\d\d)$/, '$1:$2')); if (iso) out.taken = iso; }
							else if (/\.model$/.test(name)) out.cam = (out.cam.replace(/ .*/, '') + ' ' + val).trim();
							else if (/\.make$/.test(name)) out.cam = (val + ' ' + out.cam).trim();
						}
						x += is;
					}
				} else if (CONT[b.type]) walk(q, e);
				p += size;
			}
		}
		walk(0, u8.length);
		return out;
	}
	/* HEIC / HEIF: EXIF TIFF block found by its header, returned as a tiny JPEG (ArrayBuffer) that MESExif.parse understands; null when there is none */
	function heicExif(u8) {
		for (var i = 0; i + 20 < u8.length; i++) {
			if (u8[i] !== 0x45 || u8[i + 1] !== 0x78 || u8[i + 2] !== 0x69 || u8[i + 3] !== 0x66 || u8[i + 4] || u8[i + 5]) continue;   // "Exif\0\0"
			var t = i + 6, le = u8[t] === 0x49 && u8[t + 1] === 0x49 && u8[t + 2] === 0x2A, be = u8[t] === 0x4D && u8[t + 1] === 0x4D && u8[t + 3] === 0x2A;
			if (!le && !be) continue;
			var body = u8.subarray(i, Math.min(u8.length, i + 65500)), out = new Uint8Array(body.length + 8), len = body.length + 2;
			out[0] = 0xFF; out[1] = 0xD8; out[2] = 0xFF; out[3] = 0xE1; out[4] = len >> 8; out[5] = len & 255; out.set(body, 6); out[body.length + 6] = 0xFF; out[body.length + 7] = 0xD9;
			return out.buffer;
		}
		return null;
	}
	/* the biggest ispe box = the whole picture (the others are its tiles and the thumbnail); irot turns it */
	function heicSize(u8) {
		var w = 0, h = 0, turn = false, lim = Math.min(u8.length, 200000);
		for (var i = 4; i + 16 < lim; i++) {
			if (u8[i] === 0x69 && u8[i + 1] === 0x73 && u8[i + 2] === 0x70 && u8[i + 3] === 0x65) { var a = u32(u8, i + 8), b = u32(u8, i + 12); if (a < 100000 && b < 100000 && a * b > w * h) { w = a; h = b; } }
			else if (u8[i] === 0x69 && u8[i + 1] === 0x72 && u8[i + 2] === 0x6F && u8[i + 3] === 0x74 && u32(u8, i - 4) === 9) turn = !!(u8[i + 4] & 1);
		}
		return w ? { w: turn ? h : w, h: turn ? w : h, o: 1 } : null;
	}
	function unx(s) { return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim(); }
	function utf8(u8, a, b) { try { return new TextDecoder('utf-8').decode(u8.subarray(a, b)); } catch (e) { return asc(u8, a, b); } }
	/* keywords (dc:subject, digiKam / Lightroom hierarchies' last part) and stars (xmp:Rating) that other programs saved in the file */
	function xmpInfo(u8) {
		var a = -1, i;
		for (i = 0; i + 10 < u8.length; i++) if (u8[i] === 0x3C && u8[i + 1] === 0x78 && u8[i + 2] === 0x3A && u8[i + 3] === 0x78 && u8[i + 4] === 0x6D && u8[i + 5] === 0x70) { a = i; break; }   // <x:xmp
		if (a < 0) return null;
		var s = utf8(u8, a, Math.min(u8.length, a + 262144)), end = s.indexOf('</x:xmpmeta>'), tags = [], m; if (end > 0) s = s.slice(0, end);
		var sub = /<dc:subject>([\s\S]*?)<\/dc:subject>/.exec(s); if (sub) { var re = /<rdf:li[^>]*>([\s\S]*?)<\/rdf:li>/g; while ((m = re.exec(sub[1])) && tags.length < 60) { var t = unx(m[1]); if (t && tags.indexOf(t) < 0) tags.push(t); } }
		var r = /xmp:Rating(?:="|>)(-?\d)/.exec(s), rating = r ? Math.max(0, Math.min(5, +r[1])) : 0;
		return tags.length || rating ? { tags: tags, r: rating } : null;
	}

	/* ---- places ---- */
	/* raw = data/places.json. Towns are put in 1-degree cells so a lookup looks at a handful, not 32,000. */
	function Places(raw) {
		this.raw = raw; this.names = raw.n.split('\n'); this.cells = {};
		for (var i = 0; i < this.names.length; i++) { var k = cell(raw.p[i * 4] / 100, raw.p[i * 4 + 1] / 100); (this.cells[k] = this.cells[k] || []).push(i); }
	}
	function cell(la, lo) { return Math.floor(la) + ',' + ((Math.floor(lo) + 540) % 360 - 180); }
	function km(a, b, c, d) { var r = Math.PI / 180, x = Math.sin((c - a) * r / 2), y = Math.sin((d - b) * r / 2), h = x * x + Math.cos(a * r) * Math.cos(c * r) * y * y; return 12742 * Math.asin(Math.min(1, Math.sqrt(h))); }
	/* {city, admin, country, cc, km}: the town within 60 km that pulls hardest (near and big: the Eiffel Tower is Paris, not its 16th district); farther out (up to about 300 km) only the region and country; null in the open sea */
	Places.prototype.at = function (la, lo) {
		var best = -1, bd = 1e9, bw = 1e9, near = 1e9, ring, x, y, R = Math.cos(la * Math.PI / 180) < 0.35 ? 6 : 3;
		for (ring = 0; ring <= R; ring++) {
			for (y = -ring; y <= ring; y++) for (x = -ring; x <= ring; x++) {
				if (Math.max(Math.abs(x), Math.abs(y)) !== ring) continue;
				var c = this.cells[cell(la + y, lo + x)] || [];
				for (var j = 0; j < c.length; j++) { var q = c[j] * 4, d = km(la, lo, this.raw.p[q] / 100, this.raw.p[q + 1] / 100), w = d / Math.sqrt(this.raw.p[q + 3]); if (d < near) near = d; if (w < bw && d <= 60 || best < 0 || (bd > 60 && d < bd)) { if (!(bd <= 60 && d > 60)) { bw = w; bd = d; best = c[j]; } } }
			}
			if (best >= 0 && ring >= 1 && near < ring * 60) break;
		}
		if (best < 0 || bd > 330) return null;
		var ad = this.raw.a[this.raw.p[best * 4 + 2]], co = this.raw.c[ad[1]];
		return { city: bd <= 60 ? this.names[best] : '', admin: ad[0], country: co[1], cc: co[0], km: Math.round(bd) };
	};
	/* a town by name (for "near Paris"): the biggest one, because the list is sorted by size */
	Places.prototype.find = function (name) {
		var f = fold(name); if (!this.idx) { this.idx = {}; for (var i = this.names.length - 1; i >= 0; i--) this.idx[fold(this.names[i])] = i; }
		var k = this.idx[f]; if (k == null) return null;
		var ad = this.raw.a[this.raw.p[k * 4 + 2]]; return { name: this.names[k], lat: this.raw.p[k * 4] / 100, lon: this.raw.p[k * 4 + 1] / 100, country: this.raw.c[ad[1]][1] };
	};
	function fold(s) { s = String(s || '').toLowerCase(); try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {} return s; }

	return { box: box, findMoov: findMoov, mp4Meta: mp4Meta, parse6709: parse6709, heicExif: heicExif, heicSize: heicSize, xmpInfo: xmpInfo, Places: Places, km: km };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = MESGalleryMeta;
