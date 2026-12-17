/* MESXLCrypt: opens password-protected Office files (.xlsx / .xlsm / .docx ...) in the browser.
   An encrypted Office file is an OLE "compound file" (CFB) holding EncryptionInfo + EncryptedPackage; inside is the normal zip.
   Agile encryption (Excel 2010 and later): SHA-512 (or the hash the file names), spin count 100,000, AES-CBC per 4096-byte segment.
   Standard encryption (Excel 2007): SHA-1, 50,000 spins, AES-ECB.
   Web Crypto only: AES-CBC always strips padding, so rawCbc() adds one extra block that decrypts to valid padding,
   and ECB is CBC with IV 0, then each block XORed back with the ciphertext block before it.
   Works in the page and in node (globalThis.crypto). Tests: node tool_apps_src/excel-tests.js */
(function (root, factory) {
	if (typeof module === "object" && module.exports) module.exports = factory();
	else root.MESXLCrypt = factory();
}(typeof self !== "undefined" ? self : this, function () {
	"use strict";
	var C = typeof crypto !== "undefined" ? crypto : (typeof globalThis !== "undefined" && globalThis.crypto) || null;
	var SIG = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];

	function isCfb(u8) { for (var i = 0; i < 8; i++) if (u8[i] !== SIG[i]) return false; return u8.length >= 512; }

	/* ---------- compound file (CFB) reader: just enough to get streams by name ---------- */
	function readCfb(u8) {
		if (!isCfb(u8)) throw new Error("not a compound file");
		var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
		var u16 = function (o) { return dv.getUint16(o, true); }, u32 = function (o) { return dv.getUint32(o, true); };
		var ss = 1 << u16(30), mss = 1 << u16(32), nFat = u32(44), dir0 = u32(48), cutoff = u32(56) || 4096, mfat0 = u32(60), difat0 = u32(68);
		var sec = function (n) { return 512 + n * ss; };   // v3 (512) and v4 (4096): header occupies sector -1
		if (ss === 4096) sec = function (n) { return (n + 1) * ss; };
		var END = 0xFFFFFFFE, FREE = 0xFFFFFFFF;
		// FAT sector list from the header DIFAT and its chain
		var fatSecs = [];
		for (var i = 0; i < 109 && fatSecs.length < nFat; i++) { var s = u32(76 + i * 4); if (s !== FREE) fatSecs.push(s); }
		var d = difat0, guard = 0;
		while (d !== END && d !== FREE && fatSecs.length < nFat && guard++ < 100000) {
			var per = ss / 4 - 1;
			for (var j = 0; j < per && fatSecs.length < nFat; j++) { var v = u32(sec(d) + j * 4); if (v !== FREE) fatSecs.push(v); }
			d = u32(sec(d) + per * 4);
		}
		var fat = [];
		fatSecs.forEach(function (fs) { var o = sec(fs); for (var k = 0; k < ss / 4 && o + k * 4 + 4 <= u8.length; k++) fat.push(u32(o + k * 4)); });
		function chain(start, table) {
			var out = [], n = start, g = 0;
			while (n !== END && n !== FREE && n < table.length + 1 && g++ < 10000000) { out.push(n); n = table[n]; if (n === undefined) break; }
			return out;
		}
		function readChain(start, size) {
			var ids = chain(start, fat), buf = new Uint8Array(ids.length * ss), p = 0;
			ids.forEach(function (id) { var o = sec(id); buf.set(u8.subarray(o, Math.min(o + ss, u8.length)), p); p += ss; });
			return size == null ? buf : buf.subarray(0, size);
		}
		// directory
		var dir = readChain(dir0), ents = [];
		var ddv = new DataView(dir.buffer, dir.byteOffset, dir.byteLength);
		for (var e = 0; e + 128 <= dir.length; e += 128) {
			var nl = ddv.getUint16(e + 64, true), type = dir[e + 66];
			if (!type || nl < 2) { ents.push(null); continue; }
			var name = ""; for (var c = 0; c < nl / 2 - 1; c++) name += String.fromCharCode(ddv.getUint16(e + c * 2, true));
			ents.push({ name: name, type: type, start: ddv.getUint32(e + 116, true), size: ddv.getUint32(e + 120, true) });
		}
		var rootEnt = ents[0], mini = null, mfat = null;
		function miniStream() {
			if (mini) return;
			mini = readChain(rootEnt.start, rootEnt.size);
			mfat = []; var mb = readChain(mfat0), md = new DataView(mb.buffer, mb.byteOffset, mb.byteLength);
			for (var q = 0; q + 4 <= mb.length; q += 4) mfat.push(md.getUint32(q, true));
		}
		return {
			names: ents.filter(Boolean).map(function (x) { return x.name; }),
			get: function (nm) {
				var en = ents.find(function (x) { return x && x.type === 2 && x.name === nm; });
				if (!en) return null;
				if (en.size < cutoff) {
					miniStream();
					var ids = chain(en.start, mfat), out = new Uint8Array(ids.length * mss);
					ids.forEach(function (id, k) { out.set(mini.subarray(id * mss, id * mss + mss), k * mss); });
					return out.subarray(0, en.size);
				}
				return readChain(en.start, en.size);
			}
		};
	}

	/* what kind of file: "agile" / "standard" / "xls" (old binary workbook, password not supported) / null */
	function kind(u8) {
		if (!u8 || !isCfb(u8)) return null;
		var cf; try { cf = readCfb(u8); } catch (e) { return null; }
		var info = cf.get("EncryptionInfo");
		if (info && cf.get("EncryptedPackage")) {
			var maj = info[0] | info[1] << 8, min = info[2] | info[3] << 8;
			if (maj === 4 && min === 4) return "agile";
			if (min === 2 && (maj === 2 || maj === 3 || maj === 4)) return "standard";
			return "unknown";
		}
		var wbk = cf.get("Workbook") || cf.get("Book");
		if (wbk && xlsHasPassword(wbk)) return "xls";
		return null;
	}
	// BIFF8: a FILEPASS record (0x002F) in the globals before the first BOUNDSHEET / EOF
	function xlsHasPassword(b) {
		for (var p = 0, n = 0; p + 4 <= b.length && n < 400; n++) {
			var t = b[p] | b[p + 1] << 8, l = b[p + 2] | b[p + 3] << 8;
			if (t === 0x2F) return true;
			if (t === 0x0A || t === 0x85) return false;
			p += 4 + l;
		}
		return false;
	}

	/* ---------- helpers ---------- */
	function cat() { var n = 0, a = arguments, i; for (i = 0; i < a.length; i++) n += a[i].length; var o = new Uint8Array(n), p = 0; for (i = 0; i < a.length; i++) { o.set(a[i], p); p += a[i].length; } return o; }
	function le32(n) { return new Uint8Array([n & 255, n >>> 8 & 255, n >>> 16 & 255, n >>> 24 & 255]); }
	function utf16(s) { var o = new Uint8Array(s.length * 2); for (var i = 0; i < s.length; i++) { o[i * 2] = s.charCodeAt(i) & 255; o[i * 2 + 1] = s.charCodeAt(i) >> 8; } return o; }
	function b64(s) {
		if (typeof atob === "function") { var bin = atob(s), o = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i); return o; }
		return new Uint8Array(Buffer.from(s, "base64"));
	}
	function fit(h, n, padByte) { if (h.length >= n) return h.subarray(0, n); var o = new Uint8Array(n).fill(padByte); o.set(h); return o; }
	function same(a, b) { if (a.length !== b.length) return false; for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }
	var HASH = { SHA1: "SHA-1", "SHA-1": "SHA-1", SHA256: "SHA-256", "SHA-256": "SHA-256", SHA384: "SHA-384", "SHA-384": "SHA-384", SHA512: "SHA-512", "SHA-512": "SHA-512" };
	function digest(alg, data) { return C.subtle.digest(alg, data).then(function (b) { return new Uint8Array(b); }); }
	function spin(alg, h, count, onTick) {
		// H(i || H) count times; resolved in batches so the page stays responsive and can show progress
		var buf = new Uint8Array(4 + h.length), i = 0;
		return new Promise(function (resolve, reject) {
			function step() {
				var stop = Math.min(count, i + 2000), p = Promise.resolve(h);
				function one() {
					if (i >= stop) return p;
					var k = i++;
					p = p.then(function (cur) { if (buf.length !== 4 + cur.length) buf = new Uint8Array(4 + cur.length); buf[0] = k & 255; buf[1] = k >>> 8 & 255; buf[2] = k >>> 16 & 255; buf[3] = k >>> 24 & 255; buf.set(cur, 4); return digest(alg, buf); });
					return one();
				}
				one().then(function (cur) { h = cur; if (onTick) onTick(i / count); if (i >= count) resolve(h); else setTimeout(step, 0); }, reject);
			}
			step();
		});
	}
	function aesKey(raw) { return C.subtle.importKey("raw", raw, { name: "AES-CBC" }, false, ["encrypt", "decrypt"]); }
	// AES-CBC without padding
	function rawCbc(key, iv, data) {
		var n = data.length - data.length % 16;
		if (!n) return Promise.resolve(new Uint8Array(0));
		data = data.subarray(0, n);
		var last = data.subarray(n - 16, n), pad = new Uint8Array(16).fill(16);
		return C.subtle.encrypt({ name: "AES-CBC", iv: last }, key, pad).then(function (x) {
			return C.subtle.decrypt({ name: "AES-CBC", iv: iv }, key, cat(data, new Uint8Array(x).subarray(0, 16)));
		}).then(function (b) { return new Uint8Array(b); });
	}
	function rawEcb(key, data) {
		return rawCbc(key, new Uint8Array(16), data).then(function (p) {
			for (var i = 16; i < p.length; i++) p[i] ^= data[i - 16];
			return p;
		});
	}
	function wrong() { var e = new Error("wrong password"); e.code = "password"; return e; }
	function pkgSize(pkg) { return pkg[0] + pkg[1] * 256 + pkg[2] * 65536 + pkg[3] * 16777216 + (pkg[4] + pkg[5] * 256) * 4294967296; }

	/* ---------- Agile ---------- */
	function attrs(xml, tag) {
		var m = new RegExp("<(?:[\\w]+:)?" + tag + "\\b([^>]*)>").exec(xml); if (!m) return null;
		var o = {}, re = /([\w:]+)\s*=\s*"([^"]*)"/g, a;
		while ((a = re.exec(m[1]))) o[a[1].replace(/^\w+:/, "")] = a[2];
		return o;
	}
	function agileInfo(info) {
		var xml = new TextDecoder("utf-8").decode(info.subarray(8)).replace(/^﻿/, "");
		var kd = attrs(xml, "keyData"), ek = attrs(xml, "encryptedKey");
		if (!kd || !ek) throw new Error("this file's encryption is not supported.");
		if (!/^AES$/i.test(ek.cipherAlgorithm || "AES") || !/CBC/i.test(ek.cipherChaining || "ChainingModeCBC")) throw new Error("this file's encryption (" + ek.cipherAlgorithm + ") is not supported.");
		return {
			kd: { salt: b64(kd.saltValue), hash: HASH[kd.hashAlgorithm] || "SHA-512", bs: +kd.blockSize || 16, bits: +kd.keyBits || 256 },
			ek: { salt: b64(ek.saltValue), hash: HASH[ek.hashAlgorithm] || "SHA-512", bs: +ek.blockSize || 16, bits: +ek.keyBits || 256, spin: +ek.spinCount || 100000,
				vin: b64(ek.encryptedVerifierHashInput), vhash: b64(ek.encryptedVerifierHashValue), key: b64(ek.encryptedKeyValue) }
		};
	}
	var BK_VIN = new Uint8Array([0xfe, 0xa7, 0xd2, 0x76, 0x3b, 0x4b, 0x9e, 0x79]), BK_VHASH = new Uint8Array([0xd7, 0xaa, 0x0f, 0x6d, 0x30, 0x61, 0x34, 0x4e]), BK_KEY = new Uint8Array([0x14, 0x6e, 0x0b, 0xe7, 0xab, 0xac, 0xd0, 0xd6]);
	function agile(cf, info, password, onProgress) {
		var I = agileInfo(info), ek = I.ek, kd = I.kd, nk = ek.bits / 8, H;
		return digest(ek.hash, cat(ek.salt, utf16(password))).then(function (h0) {
			return spin(ek.hash, h0, ek.spin, function (f) { if (onProgress) onProgress(f * 0.85); });
		}).then(function (h) {
			H = h;
			return Promise.all([BK_VIN, BK_VHASH, BK_KEY].map(function (bk) { return digest(ek.hash, cat(H, bk)).then(function (x) { return aesKey(fit(x, nk, 0x36)); }); }));
		}).then(function (keys) {
			var iv = fit(ek.salt, ek.bs, 0x36);
			return Promise.all([rawCbc(keys[0], iv, ek.vin), rawCbc(keys[1], iv, ek.vhash), rawCbc(keys[2], iv, ek.key)]);
		}).then(function (r) {
			var vin = r[0].subarray(0, ek.salt.length);
			return digest(ek.hash, vin).then(function (hv) {
				if (!same(hv, r[1].subarray(0, hv.length))) throw wrong();
				return aesKey(r[2].subarray(0, kd.bits / 8));
			});
		}).then(function (key) {
			var pkg = cf.get("EncryptedPackage"), size = pkgSize(pkg), data = pkg.subarray(8), SEG = 4096, segs = Math.ceil(data.length / SEG);
			var out = new Uint8Array(segs * SEG), done = 0;
			function seg(i) {
				var part = data.subarray(i * SEG, Math.min((i + 1) * SEG, data.length));
				return digest(kd.hash, cat(kd.salt, le32(i))).then(function (h) { return rawCbc(key, fit(h, kd.bs, 0x36), part); })
					.then(function (p) { out.set(p, i * SEG); done++; if (onProgress && done % 64 === 0) onProgress(0.85 + 0.15 * done / segs); });
			}
			// a few segments at a time
			var next = 0;
			function worker() { if (next >= segs) return Promise.resolve(); var i = next++; return seg(i).then(worker); }
			var ws = []; for (var w = 0; w < 8; w++) ws.push(worker());
			return Promise.all(ws).then(function () { return out.subarray(0, Math.min(size, out.length)); });
		});
	}

	/* ---------- Standard ---------- */
	function standard(cf, info, password, onProgress) {
		var dv = new DataView(info.buffer, info.byteOffset, info.byteLength);
		var hsz = dv.getUint32(8, true), h = 12, alg = dv.getUint32(h + 8, true), bits = dv.getUint32(h + 16, true);
		if (alg && alg !== 0x660E && alg !== 0x660F && alg !== 0x6610) throw new Error("this file uses RC4 encryption, which is not supported. In Excel, save it again with a password (AES).");
		if (!bits) bits = 128;
		var v = h + hsz, saltSize = dv.getUint32(v, true), salt = info.subarray(v + 4, v + 4 + saltSize);
		var ever = info.subarray(v + 4 + saltSize, v + 20 + saltSize), evhash = info.subarray(v + 24 + saltSize, v + 56 + saltSize);
		var key;
		return digest("SHA-1", cat(salt, utf16(password))).then(function (h0) {
			return spin("SHA-1", h0, 50000, function (f) { if (onProgress) onProgress(f * 0.85); });
		}).then(function (hh) { return digest("SHA-1", cat(hh, le32(0))); }).then(function (hf) {
			var b1 = new Uint8Array(64).fill(0x36), b2 = new Uint8Array(64).fill(0x5c);
			for (var i = 0; i < hf.length; i++) { b1[i] ^= hf[i]; b2[i] ^= hf[i]; }
			return Promise.all([digest("SHA-1", b1), digest("SHA-1", b2)]);
		}).then(function (x) { return aesKey(cat(x[0], x[1]).subarray(0, bits / 8)); }).then(function (k) {
			key = k;
			return Promise.all([rawEcb(key, ever), rawEcb(key, evhash)]);
		}).then(function (r) {
			return digest("SHA-1", r[0]).then(function (hv) { if (!same(hv, r[1].subarray(0, 20))) throw wrong(); });
		}).then(function () {
			var pkg = cf.get("EncryptedPackage"), size = pkgSize(pkg);
			return rawEcb(key, pkg.subarray(8)).then(function (p) { if (onProgress) onProgress(1); return p.subarray(0, Math.min(size, p.length)); });
		});
	}

	/* decrypt(bytes, password, onProgress(0..1)) -> Promise<zip bytes>; a wrong password rejects with err.code === "password" */
	function decrypt(u8, password, onProgress) {
		return Promise.resolve().then(function () {
			if (!C || !C.subtle) throw new Error("this browser cannot decrypt files (no Web Crypto; the page must be opened over https).");
			var cf = readCfb(u8), info = cf.get("EncryptionInfo");
			if (!info || !cf.get("EncryptedPackage")) throw new Error("this file is not password-protected.");
			var k = kind(u8);
			if (k === "agile") return agile(cf, info, String(password), onProgress);
			if (k === "standard") return standard(cf, info, String(password), onProgress);
			throw new Error("this file's encryption is not supported.");
		});
	}

	/* sheet / workbook protection (no password needed to open): which sheets, read from the plain zip's XML text */
	function protectionNote(xmlBySheet, workbookXml) {
		var locked = [];
		Object.keys(xmlBySheet || {}).forEach(function (n) { if (/<sheetProtection\b[^>]*\bsheet="(1|true)"/.test(xmlBySheet[n])) locked.push(n); });
		return { sheets: locked, structure: !!(workbookXml && /<workbookProtection\b[^>]*\block(Structure|Windows)="(1|true)"/.test(workbookXml)) };
	}

	return { isCfb: isCfb, readCfb: readCfb, kind: kind, decrypt: decrypt, protectionNote: protectionNote, _rawCbc: rawCbc, _rawEcb: rawEcb };
}));
