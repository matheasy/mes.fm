/* MESVault: the vault behind MES Keys (mes.fm/keys, its offline reader and the MES Keys apps). No page code in here; runs in the
   browser and in node (tests: node tool_apps_src/keys-tests.js). Needs Web Crypto and MESVault.argon2 = hash-wasm's argon2id().

   VAULT FILE, version 1 (a JSON text file, ending .meskeys):
     { "format": "mes-keys-vault", "v": 1, "id": <16 random bytes>, "rev": <counts up with every save>,
       "locks": [ {"id", "kdf": "argon2id", "m": KiB, "t": passes, "p": lanes, "salt": 16 bytes, "iv": 12 bytes, "key": <vault key, sealed>}
                  or {"id", "kdf": "hkdf-sha256", "salt", "iv", "key"}  (a device key: 32 random bytes kept by a phone's keychain) ],
       "index": {"iv", "ct"}, "blobs": { "<random id>": {"iv", "ct"} }, "sum": <SHA-256 of everything above> }
     Bytes are base64. Everything about the items (names, folders, tags, file names, dates, password labels) is inside "index";
     the secrets and files themselves are in "blobs", one each. What a stranger can see: that it is a MES Keys vault, how many
     passwords and items it has, and roughly how big each is.
   KEYS: one random 256-bit vault key per vault. AES-256-GCM (fresh random 96-bit iv every time) seals the index and the blobs with it.
     Each password goes through Argon2id (its own salt) to a 256-bit key that seals a copy of the vault key: a "lock". So several
     passwords open one vault, and one can be added or removed without touching the items.
   KEY FILE (since MES Keys 1.1): a lock may need a file as well as its password: {"kdf": "argon2id+file", "file": <id of the key file>, ...}.
     The file's 32 random bytes go into the same Argon2id as its "secret" input (RFC 9106, K), so without the file not one password can
     even be tried. A vault with such a lock says "v": 2, so MES Keys 1.0 answers "made by a newer MES Keys"; nothing else changes and
     the seals keep saying 1. The key file is a small text file (keyFileText below). A stranger can see that a vault wants a key file,
     and with the file in hand that the two belong together.
   NOTHING CAN BE SWAPPED: every seal is bound (GCM additional data) to its place: vault id, purpose, lock id + settings, blob id, rev.
     A blob gets a new id whenever it is saved and the index lists the ids, so an old blob cannot be put back unnoticed. Only a whole
     older copy of the file can stand in for a newer one; rev and the date inside show that.
   ITEM PASSWORD: the blob's content is sealed once more with a key from that password (its own Argon2id salt).
   PLAINTEXT FRAME: uint32 header length, uint32 data length, header JSON, data, zero padding (hides exact lengths a little).
   "sum" is no protection against a person (anyone can recompute it); it finds copying errors before a password is asked for. */
(function (root) {
	"use strict";
	var S = {}, FORMAT = "mes-keys-vault", V = 1, KF = "argon2id+file";
	S.FORMAT = FORMAT; S.VERSION = 2; S.EXT = ".meskeys";
	S.KDF = { m: 65536, t: 3, p: 4 };                       // RFC 9106's second recommended setting: 64 MiB, 3 passes, 4 lanes
	S.LIMIT = { m: 1048576, t: 24, p: 16, locks: 12 };      // a file asking for more is refused, not tried (it could hang the computer)
	S.argon2 = null;                                        // set by the page: hashwasm.argon2id
	function fail(code, msg) { var e = new Error(msg); e.code = code; return e; }
	S.fail = fail;

	/* ---------- bytes ---------- */
	var te = new TextEncoder();
	function utf8(s) { return te.encode(s); }
	function text(b) { return new TextDecoder("utf-8", { fatal: true }).decode(b); }
	function rnd(n) { var b = new Uint8Array(n); root.crypto.getRandomValues(b); return b; }
	function b64(b) { var s = "", i; for (i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); }
	function unb64(s) {
		if (typeof s !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(s) || s.length % 4) throw fail("format", "Damaged data in the vault file.");
		var r = atob(s), b = new Uint8Array(r.length), i; for (i = 0; i < r.length; i++) b[i] = r.charCodeAt(i); return b;
	}
	function hex(b) { return Array.prototype.map.call(b, function (x) { return (x < 16 ? "0" : "") + x.toString(16); }).join(""); }
	function newId() { return hex(rnd(8)); }
	function wipe(b) { if (b && b.fill) b.fill(0); }
	S.utf8 = utf8; S.text = text; S.random = rnd; S.b64 = b64; S.unb64 = unb64; S.hex = hex; S.newId = newId; S.wipe = wipe;

	/* own small SHA-256: the key finder needs thousands of quick checks, which Web Crypto's promises are too slow for */
	var K = [], H0 = [];
	(function () { var n = 2, c = 0; function fr(x) { return ((x - Math.floor(x)) * 4294967296) | 0; } while (c < 64) { var ok = true; for (var f = 2; f * f <= n; f++) if (n % f === 0) { ok = false; break; } if (ok) { if (c < 8) H0.push(fr(Math.pow(n, 1 / 2))); K.push(fr(Math.pow(n, 1 / 3))); c++; } n++; } })();
	S.sha256 = function (m) {
		var l = m.length, n = ((l + 8 >> 6) + 1) * 64, b = new Uint8Array(n), h = H0.slice(), w = new Int32Array(64), i, j; b.set(m); b[l] = 128;
		var dv = new DataView(b.buffer); dv.setUint32(n - 4, l * 8 >>> 0); dv.setUint32(n - 8, Math.floor(l / 536870912));
		for (i = 0; i < n; i += 64) {
			for (j = 0; j < 16; j++) w[j] = dv.getInt32(i + j * 4);
			for (; j < 64; j++) { var x = w[j - 15], y = w[j - 2]; w[j] = (w[j - 16] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3) + w[j - 7] + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10)) | 0; }
			var a = h[0], c = h[1], d = h[2], e = h[3], f = h[4], g = h[5], o = h[6], q = h[7];
			for (j = 0; j < 64; j++) {
				var t1 = (q + ((f >>> 6 | f << 26) ^ (f >>> 11 | f << 21) ^ (f >>> 25 | f << 7)) + (f & g ^ ~f & o) + K[j] + w[j]) | 0;
				var t2 = (((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & c ^ a & d ^ c & d)) | 0;
				q = o; o = g; g = f; f = e + t1 | 0; e = d; d = c; c = a; a = t1 + t2 | 0;
			}
			h[0] = h[0] + a | 0; h[1] = h[1] + c | 0; h[2] = h[2] + d | 0; h[3] = h[3] + e | 0; h[4] = h[4] + f | 0; h[5] = h[5] + g | 0; h[6] = h[6] + o | 0; h[7] = h[7] + q | 0;
		}
		var out = new Uint8Array(32), od = new DataView(out.buffer); for (i = 0; i < 8; i++) od.setInt32(i * 4, h[i]); return out;
	};

	/* ---------- keys ---------- */
	S.normPass = function (p) { return String(p).normalize("NFKC"); };
	function aesKey(raw) { return root.crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]); }
	function seal(key, plain, aad) { var iv = rnd(12); return root.crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: utf8(aad) }, key, plain).then(function (ct) { return { iv: b64(iv), ct: b64(new Uint8Array(ct)) }; }); }
	function unseal(key, box, aad) { return Promise.resolve().then(function () { return root.crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(box.iv), additionalData: utf8(aad) }, key, unb64(box.ct)); }).then(function (b) { return new Uint8Array(b); }, function () { throw fail("seal", "This part of the vault does not match its seal."); }); }
	/* ---------- the key file: 32 random bytes in a text file that can be checked by itself ---------- */
	function keyFileId(key) { return hex(S.sha256(utf8("mes-keys key file id|" + hex(key)))).slice(0, 16); }
	S.newKeyFile = function () { var k = rnd(32); return { id: keyFileId(k), key: k }; };
	S.keyFileText = function (kf) { return "MES-KEYS-KEY-FILE 1\r\nid " + kf.id + "\r\nkey " + hex(kf.key) + "\r\n\r\nThis file and a password together open a MES Keys vault. Do not change it.\r\nKeep it away from the vault and from the password, and keep a second copy.\r\n"; };
	/* bytes or text -> {id, key}; null = something else; throws if it is a key file but a damaged one (the id is also its check) */
	S.readKeyFile = function (b) {
		if (b instanceof Uint8Array) { if (b.length > 4096) return null; try { b = text(b); } catch (e) { return null; } }
		b = String(b).replace(/^\uFEFF/, ""); if (b.indexOf("MES-KEYS-KEY-FILE") !== 0) return null;
		if (!/^MES-KEYS-KEY-FILE 1\s/.test(b)) throw fail("newer", "This key file was made by a newer MES Keys. Reload the page or update the app.");
		var i = /^id ([0-9a-f]{16})\s*$/m.exec(b), k = /^key ([0-9a-f]{64})\s*$/m.exec(b), key = k && Uint8Array.from(k[1].match(/../g), function (x) { return parseInt(x, 16); });
		if (!i || !k || keyFileId(key) !== i[1]) throw fail("keyfile", "This key file is damaged. Use its second copy."); return { id: i[1], key: key };
	};
	/* which key files a vault asks for, and whether some password opens it alone */
	S.keyFiles = function (f) { return f.locks.filter(function (l) { return l.kdf === KF; }).map(function (l) { return l.file; }).filter(function (x, i, a) { return a.indexOf(x) === i; }); };
	S.lockFile = function (f, id) { var l = f.locks.filter(function (x) { return x.id === id; })[0]; return (l && l.kdf === KF && l.file) || ""; };
	S.fileOnly = function (f) { return f.locks.every(function (l) { return l.kdf !== "argon2id"; }); };

	function isPass(l) { return l.kdf === "argon2id" || l.kdf === KF; }
	function kdfOk(l) { if (l.kdf === KF && !/^[0-9a-f]{16}$/.test(l.file)) return false; return isPass(l) ? [["m", 8192], ["t", 1], ["p", 1]].every(function (x) { return Number.isInteger(l[x[0]]) && l[x[0]] >= x[1] && l[x[0]] <= S.LIMIT[x[0]]; }) : l.kdf === "hkdf-sha256"; }
	function passKey(l, secret, kf) {
		if (l.kdf === "hkdf-sha256") {
			return root.crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]).then(function (k) { return root.crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: unb64(l.salt), info: utf8("mes-keys device lock") }, k, 256); }).then(function (b) { return aesKey(b); });
		}
		if (!S.argon2) return Promise.reject(fail("noargon", "This browser can't run the password lock (Argon2). It needs WebAssembly, which may be switched off here."));
		var a = { password: utf8(S.normPass(secret)), salt: unb64(l.salt), memorySize: l.m, iterations: l.t, parallelism: l.p, hashLength: 32, outputType: "binary" };
		if (l.kdf === KF) { if (!kf || kf.key.length !== 32) return Promise.reject(fail("needfile", "The key file is missing.")); a.secret = kf.key; }
		return Promise.resolve(S.argon2(a)).then(function (raw) { return aesKey(raw).then(function (k) { wipe(raw); return k; }); });
	}
	function lockAad(vid, l) { return [FORMAT, V, vid, "lock", l.id, l.kdf, l.m || 0, l.t || 0, l.p || 0, l.salt].concat(l.kdf === KF ? [l.file] : []).join("|"); }
	function makeLock(vid, raw, secret, kdf, kf) {
		var l = secret instanceof Uint8Array ? { id: newId(), kdf: "hkdf-sha256", salt: b64(rnd(16)) } : { id: newId(), kdf: "argon2id", m: (kdf || S.KDF).m, t: (kdf || S.KDF).t, p: (kdf || S.KDF).p, salt: b64(rnd(16)) };
		if (kf && !(secret instanceof Uint8Array)) { l.kdf = KF; l.file = kf.id; }
		return passKey(l, secret, kf).then(function (k) { return seal(k, raw, lockAad(vid, l)); }).then(function (x) { l.iv = x.iv; l.key = x.ct; return l; });
	}
	/* the vault key itself, from one password (or device key). Tried on every lock of that kind, one after the other. kfs = the key files at
	   hand: a lock that wants one is tried only with its own file. */
	function findKey(file, secret, kfs) {
		var dev = secret instanceof Uint8Array, all = file.locks.filter(function (l) { return isPass(l) !== dev; }), i = 0; kfs = kfs || [];
		function kfOf(l) { return kfs.filter(function (k) { return k.id === l.file; })[0]; }
		var ls = all.filter(function (l) { return l.kdf !== KF || kfOf(l); }), missing = ls.length < all.length;
		if (!dev && (typeof secret !== "string" || !secret)) return Promise.reject(fail("wrong", "Type the password first."));
		function next() {
			if (i >= ls.length) return Promise.reject(!missing ? fail("wrong", "That password does not open this vault.") : !ls.length ? fail("needfile", kfs.length ? "That key file belongs to another vault. Choose the right one." : "This vault also needs its key file. Choose the file first.") : fail("needfile", "That password does not open this vault by itself. If it goes with a key file, choose that file too."));
			var l = ls[i++], kf = l.kdf === KF ? kfOf(l) : null;
			return passKey(l, secret, kf).then(function (k) { return unseal(k, { iv: l.iv, ct: l.key }, lockAad(file.id, l)); }).then(function (raw) {
				if (raw.length !== 32) throw fail("tampered", "This vault file has been changed or damaged."); return { raw: raw, lock: l.id, kf: kf };
			}, function (e) { if (e.code !== "seal") throw e; return next(); });
		}
		return next();
	}

	/* ---------- plaintext frame ---------- */
	function frame(head, data, pad) {
		var h = utf8(JSON.stringify(head)), d = data || new Uint8Array(0), n = 8 + h.length + d.length, total = pad ? Math.ceil(n / pad) * pad : n, b = new Uint8Array(total), v = new DataView(b.buffer);
		v.setUint32(0, h.length); v.setUint32(4, d.length); b.set(h, 8); b.set(d, 8 + h.length); return b;
	}
	function unframe(b) {
		if (b.length < 8) throw fail("tampered", "This vault file has been changed or damaged.");
		var v = new DataView(b.buffer, b.byteOffset, b.length), hl = v.getUint32(0), dl = v.getUint32(4);
		if (8 + hl + dl > b.length) throw fail("tampered", "This vault file has been changed or damaged.");
		return { head: JSON.parse(text(b.subarray(8, 8 + hl))), data: b.slice(8 + hl, 8 + hl + dl) };
	}

	/* ---------- the file ---------- */
	function canon(f) { return JSON.stringify([f.format, f.v, f.id, f.rev, f.locks.map(function (l) { return [l.id, l.kdf, l.m || 0, l.t || 0, l.p || 0, l.salt, l.iv, l.key].concat(l.kdf === KF ? [l.file] : []); }), f.index.iv, f.index.ct, Object.keys(f.blobs).sort().map(function (k) { return [k, f.blobs[k].iv, f.blobs[k].ct]; })]); }
	function sum(f) { return root.crypto.subtle.digest("SHA-256", utf8(canon(f))).then(function (d) { return hex(new Uint8Array(d)); }); }
	S.sum = sum;
	S.stringify = function (f) { return JSON.stringify(f); };
	/* text -> file object; everything is checked, because the file may come from anywhere */
	S.parse = function (s) {
		return Promise.resolve().then(function () {
			var f; if (s instanceof Uint8Array) { try { s = text(s); } catch (e) { throw fail("format", "This is not a MES Keys vault file."); } }
			s = String(s).replace(/^\uFEFF/, "").trim();
			var emb = s.charAt(0) === "<" && /<script type="application\/json" id="vault">([^<]*)<\/script>/.exec(s);       // an offline reader with the vault inside
			if (emb) s = emb[1].trim();
			try { f = JSON.parse(s); } catch (e) { throw fail("format", s.indexOf(FORMAT) >= 0 ? "This vault file is cut off or damaged. Try another copy." : "This is not a MES Keys vault file."); }
			if (!f || f.format !== FORMAT) throw fail("format", "This is not a MES Keys vault file.");
			if (f.v !== 1 && f.v !== 2) throw fail("newer", "This vault was made by a newer MES Keys. Reload the page or update the app, then open it again.");
			var str = function (x) { return typeof x === "string"; }, bad = function () { throw fail("format", "This vault file is damaged. Try another copy."); };
			if (!str(f.id) || !Number.isInteger(f.rev) || !Array.isArray(f.locks) || !f.locks.length || f.locks.length > S.LIMIT.locks || !f.index || !str(f.index.iv) || !str(f.index.ct) || !f.blobs || typeof f.blobs !== "object") bad();
			f.locks.forEach(function (l) { if (!l || !str(l.id) || !str(l.salt) || !str(l.iv) || !str(l.key)) bad(); if (!kdfOk(l)) throw fail("format", "This vault asks for password settings MES Keys does not accept."); if (l.kdf === KF && f.v !== 2) bad(); });
			Object.keys(f.blobs).forEach(function (k) { if (!/^[0-9a-f]{16}$/.test(k) || !f.blobs[k] || !str(f.blobs[k].iv) || !str(f.blobs[k].ct)) bad(); });
			return sum(f).then(function (x) { if (x !== f.sum) throw fail("damaged", "This vault file is damaged or was changed: its check does not match. Try another copy."); return f; });
		});
	};
	function idxAad(f) { return [FORMAT, V, f.id, "index", f.rev].join("|"); }
	function blobAad(vid, bid) { return [FORMAT, V, vid, "blob", bid].join("|"); }
	function itemAad(vid, iid, l) { return [FORMAT, V, vid, "item", iid, l.m, l.t, l.p, l.salt].join("|"); }

	/* a session = {file, vk (cannot be read out), index, lock}. index = {name, made, saved, locks: [{id, label, made, kind}], items: [...], backups: [...], set: {}} */
	/* seals the index again and returns a new file object; the old file object stays valid until then */
	function commit(s) {
		var f = Object.assign({}, s.file, { rev: s.file.rev + 1, locks: s.file.locks.slice(), blobs: {} }), used = {};
		f.v = f.locks.some(function (l) { return l.kdf === KF; }) ? 2 : 1;
		s.index.saved = Date.now();
		s.index.items.forEach(function (it) { if (it.blob && s.file.blobs[it.blob]) used[it.blob] = 1; });
		Object.keys(used).forEach(function (k) { f.blobs[k] = s.file.blobs[k]; });
		return seal(s.vk, frame(s.index, null, 512), idxAad(f)).then(function (x) { f.index = x; delete f.sum; return sum(f); }).then(function (x) { f.sum = x; s.file = f; return f; });
	}
	S.commit = commit;
	S.create = function (pass, o) {
		o = o || {}; var raw = rnd(32), id = b64(rnd(16)), s = { index: { name: o.name || "My vault", made: Date.now(), saved: 0, locks: [], items: [], backups: [], set: {} } };
		return makeLock(id, raw, pass, o.kdf).then(function (l) {
			s.index.locks.push({ id: l.id, label: o.label || "Main password", made: Date.now(), kind: "pass" }); s.lock = l.id;
			s.file = { format: FORMAT, v: V, id: id, rev: 0, locks: [l], index: null, blobs: {} };
			return aesKey(raw);
		}).then(function (k) { wipe(raw); s.vk = k; return commit(s); }).then(function () { return s; });
	};
	S.open = function (file, secret, kfs) {
		var s = { file: file, warnings: [] };
		return findKey(file, secret, kfs).then(function (r) { s.lock = r.lock; return aesKey(r.raw).then(function (k) { wipe(r.raw); s.vk = k; }); }).then(function () { return readIndex(s); });
	};
	/* another copy of a vault that is open already (saved by another tab or another device): the same vault key opens it */
	S.openWith = function (file, session) { return readIndex({ file: file, warnings: [], vk: session.vk, lock: session.lock }); };
	function readIndex(s) {
		var file = s.file;
		return unseal(s.vk, file.index, idxAad(file)).catch(function () { throw fail("tampered", "The password is right, but this vault file has been changed or damaged since it was saved, so it was not opened. Use another copy."); })
			.then(function (b) {
				s.index = unframe(b).head; var ix = s.index; ix.items = ix.items || []; ix.locks = ix.locks || []; ix.backups = ix.backups || []; ix.set = ix.set || {}; ix.gone = ix.gone || {}; ix.folders = ix.folders || {};
				var a = ix.locks.map(function (l) { return l.id; }).sort().join(), c = file.locks.map(function (l) { return l.id; }).sort().join();
				if (a !== c) s.warnings.push({ code: "locks", msg: "The list of passwords in this file is not the one that was saved: somebody or something changed the file." });
				ix.items.forEach(function (it) { if (it.blob && !file.blobs[it.blob]) { it.lost = true; s.warnings.push({ code: "blob", msg: "\"" + it.title + "\" is missing from this file." }); } });
				return s;
			});
	}
	S.check = function (file, pass, kfs) { return findKey(file, pass, kfs).then(function (r) { wipe(r.raw); return r.lock; }); };

	/* ---------- items: body = {head: {secret, user, url, notes, fname, mime}, data: bytes} ---------- */
	S.getItem = function (s, id, pass) {
		var it = S.find(s, id), box = it && s.file.blobs[it.blob]; if (!box) return Promise.reject(fail("lost", "This item is missing from the vault file."));
		return unseal(s.vk, box, blobAad(s.file.id, it.blob)).catch(function () { throw fail("tampered", "\"" + it.title + "\" has been changed or damaged in this file, so it was not opened. Use another copy of the vault."); }).then(unframe).then(function (x) {
			var l = x.head.lock; if (!l) return x;
			if (pass == null) throw fail("itempass", "This item has its own password.");
			if (l.kdf !== "argon2id" || !kdfOk(l)) throw fail("format", "This item asks for password settings MES Keys does not accept.");
			return passKey(l, pass).then(function (k) { return root.crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(l.iv), additionalData: utf8(itemAad(s.file.id, it.id, l)) }, k, x.data).then(function (b) { return unframe(new Uint8Array(b)); }, function () { throw fail("wrong", "That is not this item's password."); }); });
		});
	};
	S.find = function (s, id) { return s.index.items.filter(function (x) { return x.id === id; })[0]; };
	/* meta = {id?, title, kind, folder, tags, ...}; pass = the item's own password ("" = none). Call commit() afterwards. */
	S.putItem = function (s, meta, head, data, pass) {
		var old = meta.id && S.find(s, meta.id), it = Object.assign({}, old || { made: Date.now() }, meta, { edited: Date.now() }); it.id = it.id || newId(); it.own = !!pass; it.blob = newId(); delete it.lost;
		it.size = (data && data.length) || utf8(head.secret || "").length;
		var inner = frame(head, data, data && data.length ? 1024 : 256), p;
		if (pass) {
			var l = { kdf: "argon2id", m: S.KDF.m, t: S.KDF.t, p: S.KDF.p, salt: b64(rnd(16)) }, iv = rnd(12); l.iv = b64(iv);
			p = passKey(l, pass).then(function (k) { return root.crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: utf8(itemAad(s.file.id, it.id, l)) }, k, inner); }).then(function (ct) { return frame({ lock: l }, new Uint8Array(ct)); });
		} else p = Promise.resolve(inner);
		return p.then(function (b) { return seal(s.vk, b, blobAad(s.file.id, it.blob)); }).then(function (x) {
			s.file.blobs[it.blob] = x; var i = s.index.items.indexOf(old); if (i >= 0) s.index.items[i] = it; else s.index.items.unshift(it); return it;
		});
	};
	S.removeItem = function (s, id) { (s.index.gone = s.index.gone || {})[id] = Date.now(); s.index.items = s.index.items.filter(function (x) { return x.id !== id; }); };

	/* ---------- folders ----------
	   An item's folder is a path: "Hive/mes" = the folder mes inside Hive. Folders exist because an item is in them or because they are in
	   index.folders = {path: {at, off}} (so that an empty one stays; off = taken away at that time, for copies that are joined later).
	   MES Keys 1.0 shows the path as one name and keeps index.folders as it is. */
	function parts(p) { return String(p || "").split("/").map(function (x) { return x.replace(/\s+/g, " ").trim().slice(0, 60).trim(); }).filter(Boolean).slice(0, 10); }
	function within(p, top) { return p === top || p.indexOf(top + "/") === 0; }
	function low(s) { return s.toLowerCase(); }
	S.folderName = function (p) { return parts(p).join("/"); };
	S.inFolder = function (it, top) { return within(S.folderName(it.folder), top); };
	/* every folder in the order of the tree: [{path, name, depth, own: items right in it, all: with its subfolders}] */
	S.folderTree = function (s) {
		var o = Object.create(null), add = function (p, n) { var a = parts(p), i; for (i = 1; i <= a.length; i++) { var k = a.slice(0, i).join("/"), f = o[k] = o[k] || { path: k, name: a[i - 1], depth: i - 1, own: 0, all: 0, a: a.slice(0, i) }; f.all += n; if (i === a.length) f.own += n; } }, m = s.index.folders || {};
		Object.keys(m).forEach(function (k) { if (!m[k].off) add(k, 0); }); s.index.items.forEach(function (i) { add(i.folder, 1); });
		return Object.keys(o).map(function (k) { return o[k]; }).sort(function (x, y) { for (var i = 0; i < x.a.length && i < y.a.length; i++) { var c = x.a[i].localeCompare(y.a[i], undefined, { numeric: true }) || (x.a[i] < y.a[i] ? -1 : x.a[i] > y.a[i] ? 1 : 0); if (c) return c; } return x.a.length - y.a.length; });
	};
	/* "hive / Mes" when there is a folder "Hive": "Hive/Mes", so that capitals never make a second one */
	S.folderFit = function (s, p) {
		var t = S.folderTree(s), out = ""; parts(p).forEach(function (x) { var w = out ? out + "/" + x : x, f = t.filter(function (y) { return y.path === w; })[0] || t.filter(function (y) { return low(y.path) === low(w); })[0]; out = f ? f.path : w; }); return out;
	};
	S.addFolder = function (s, p) { p = S.folderFit(s, p); var m = s.index.folders = s.index.folders || {}, a = parts(p), i, k; for (i = 1; i <= a.length; i++) { k = a.slice(0, i).join("/"); if (!m[k] || m[k].off) m[k] = { at: Date.now() }; } return p; };
	function shift(s, from, to) {      // to = where a path under "from" goes; items only get another path, they are not sealed again
		var m = s.index.folders = s.index.folders || {}, now = Date.now(), all = S.folderTree(s).filter(function (f) { return within(f.path, from); }).map(function (f) { return f.path; });
		s.index.items.forEach(function (i) { var p = S.folderName(i.folder); if (within(p, from)) { i.folder = to(p); i.edited = Math.max(now, i.edited + 1); } });
		all.forEach(function (k) { m[k] = { at: now, off: 1 }; }); all.forEach(function (k) { if (to(k)) m[to(k)] = { at: now }; });
	}
	/* another name and / or another place; its subfolders come along */
	S.moveFolder = function (s, from, to) {
		from = S.folderName(from); var a = parts(to), name = a.pop(), up = S.folderFit(s, a.join("/")); if (!name) throw fail("folder", "Give the folder a name."); to = up ? up + "/" + name : name; if (to === from) return to;
		if (up && within(up, from)) throw fail("folder", "A folder can't go inside itself."); if (low(to) !== low(from) && S.folderTree(s).some(function (f) { return low(f.path) === low(to); })) throw fail("folder", "There is already a folder with this name here.");
		if (up) S.addFolder(s, up); shift(s, from, function (p) { return to + p.slice(from.length); }); return to;
	};
	/* the folder goes, what is in it moves one level up: nothing is ever deleted with a folder */
	S.dropFolder = function (s, path) {
		var a = parts(path), from = a.join("/"), up = (a.pop(), a.join("/")), map = {}; S.folderTree(s).forEach(function (f) { if (within(f.path, from)) { var rest = f.path.slice(from.length + 1); map[f.path] = rest ? S.folderFit(s, up ? up + "/" + rest : rest) : up; } });
		if (map[from] !== undefined) shift(s, from, function (p) { return map[p]; }); return up;
	};
	/* the folders used last, newest first */
	S.recentFolders = function (s, n) {
		var o = Object.create(null), m = s.index.folders || {}; s.index.items.forEach(function (i) { var p = S.folderName(i.folder); if (p) o[p] = Math.max(o[p] || 0, i.edited || 0); }); Object.keys(m).forEach(function (k) { if (!m[k].off) o[k] = Math.max(o[k] || 0, m[k].at || 0); });
		return Object.keys(o).sort(function (a, b) { return o[b] - o[a] || b.length - a.length || a.localeCompare(b); }).slice(0, n || 5);
	};

	/* ---------- passwords ---------- */
	/* o.kfs = key files at hand (for the current password), o.kf = the new password needs this key file too */
	S.addLock = function (s, current, secret, label, o) {
		o = o || {};
		if (s.file.locks.length >= S.LIMIT.locks) return Promise.reject(fail("many", "A vault can have up to " + S.LIMIT.locks + " passwords."));
		return findKey(s.file, current, o.kfs).then(function (r) { return makeLock(s.file.id, r.raw, secret, null, o.kf).then(function (l) { wipe(r.raw); return l; }); }).then(function (l) {
			s.file = Object.assign({}, s.file, { locks: s.file.locks.concat([l]) });
			s.index.locks.push({ id: l.id, label: label || "Password", made: Date.now(), kind: secret instanceof Uint8Array ? "device" : "pass" }); s.index.locksAt = Date.now(); return l.id;
		});
	};
	S.removeLock = function (s, id) {
		var left = s.file.locks.filter(function (l) { return l.id !== id; });
		if (!left.some(isPass)) throw fail("last", "The last password can't be removed: nothing would open the vault any more.");
		s.index.locksAt = Date.now(); s.file = Object.assign({}, s.file, { locks: left }); s.index.locks = s.index.locks.filter(function (l) { return l.id !== id; });
	};
	/* a new vault key: every item is sealed again and only this one password is left. For when a removed password may be known to
	   somebody who also has an older copy of the file (they could have taken the old vault key out of it). */
	S.rekey = function (s, pass, kfs) {
		return S.check(s.file, pass, kfs).then(function (lid) {
			var kf = (kfs || []).filter(function (k) { return k.id === S.lockFile(s.file, lid); })[0], raw = rnd(32), n = { file: { format: FORMAT, v: V, id: s.file.id, rev: s.file.rev, locks: [], index: null, blobs: {} }, index: JSON.parse(JSON.stringify(s.index)), warnings: [] }, old = s.index.locks.filter(function (l) { return l.id === lid; })[0];
			return makeLock(n.file.id, raw, pass, null, kf).then(function (l) { n.file.locks = [l]; n.lock = l.id; n.index.locks = [{ id: l.id, label: (old && old.label) || "Main password", made: Date.now(), kind: "pass" }]; return aesKey(raw); }).then(function (k) {
				wipe(raw); n.vk = k;
				return n.index.items.reduce(function (p, it) { return p.then(function () { return move(s, n, it, it.id); }); }, Promise.resolve());
			}).then(function () { return commit(n); }).then(function () { return n; });
		});
	};
	/* one item from vault a to vault b (its own password, if any, is kept: that seal is bound to the vault id and item id) */
	function move(a, b, it, id) {
		var bid = newId();
		return unseal(a.vk, a.file.blobs[it.blob] || {}, blobAad(a.file.id, it.blob)).then(function (x) { return seal(b.vk, x, blobAad(b.file.id, bid)); }).then(function (x) { b.file.blobs[bid] = x; it.blob = bid; it.id = id; });
	}
	/* a small vault with only some items, for paper or Hive (o.kf: this copy needs the key file too). Same vault id, so items with their own password still open. */
	S.extract = function (s, ids, pass, o) {
		o = o || {};
		return S.create(pass, { name: o.name || s.index.name, label: "Password of this copy" }).then(function (n) {
			n.file = Object.assign({}, n.file, { id: s.file.id, blobs: {} }); var raw = rnd(32);
			return makeLock(n.file.id, raw, pass, null, o.kf).then(function (l) { n.file.locks = [l]; n.lock = l.id; n.index.locks[0].id = l.id; return aesKey(raw); }).then(function (k) {
				wipe(raw); n.vk = k; n.index.items = s.index.items.filter(function (x) { return ids.indexOf(x.id) >= 0; }).map(function (x) { return JSON.parse(JSON.stringify(x)); });
				return n.index.items.reduce(function (p, it) { return p.then(function () { return move(s, n, it, it.id); }); }, Promise.resolve());
			}).then(function () { return commit(n); }).then(function () { return n; });
		});
	};
	/* items of vault a into vault b. Same item (same vault and id): the newer one wins; items with their own password can only come
	   from a copy of the same vault. For a copy of the same vault (sync) items deleted on one side stay deleted, and the newer list of
	   passwords is taken over. -> {added, newer, same, skipped: [titles]} */
	S.merge = function (b, a) {
		var out = { added: 0, newer: 0, same: 0, skipped: [] }, twin = a.file.id === b.file.id, bg = b.index.gone = b.index.gone || {}, ag = a.index.gone || {};
		return a.index.items.reduce(function (p, src) {
			return p.then(function () {
				var it = JSON.parse(JSON.stringify(src)), same = twin, mine = same && S.find(b, it.id);
				if (!a.file.blobs[it.blob] || (it.own && !same)) { out.skipped.push(it.title); return; }
				if (mine && mine.edited >= it.edited || (same && bg[it.id] >= it.edited)) { out.same++; return; }
				return move(a, b, it, same ? it.id : newId()).then(function () { if (mine) { b.index.items[b.index.items.indexOf(mine)] = it; out.newer++; } else { b.index.items.push(it); out.added++; } }, function () { out.skipped.push(it.title); });
			});
		}, Promise.resolve()).then(function () {
			if (twin) {
				b.index.items = b.index.items.filter(function (x) { return !(ag[x.id] >= x.edited); }); Object.keys(ag).forEach(function (k) { bg[k] = Math.max(bg[k] || 0, ag[k]); });
				if (a.vk === b.vk) { b.file = Object.assign({}, b.file, { rev: Math.max(a.file.rev, b.file.rev) }); if ((a.index.locksAt || 0) > (b.index.locksAt || 0)) { b.file.locks = a.file.locks; b.index.locks = a.index.locks; b.index.locksAt = a.index.locksAt; } }
				(a.index.backups || []).forEach(function (x) { if (!b.index.backups.some(function (y) { return y.t === x.t; })) b.index.backups.push(x); });
			}
			var bf = b.index.folders = b.index.folders || {}, af = a.index.folders || {}; Object.keys(af).forEach(function (k) { var x = af[k], y = bf[k]; if (twin ? !y || x.at > y.at : !x.off && (!y || y.off)) bf[k] = twin && x.off ? { at: x.at, off: 1 } : { at: x.at }; });
			return out;
		});
	};

	/* ---------- paper: a vault as QR codes ----------
	   "MK1/<first 8 hex of the SHA-256>/<number>/<how many>/<base45 piece>", all in QR's compact capital-letters mode.
	   The same with "MT1/" = plain text that was too long for one code (an SSH key), not encrypted. */
	var B45 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
	S.b45 = function (b) { var s = "", i, n; for (i = 0; i + 1 < b.length; i += 2) { n = b[i] * 256 + b[i + 1]; s += B45[n % 45] + B45[Math.floor(n / 45) % 45] + B45[Math.floor(n / 2025)]; } if (i < b.length) s += B45[b[i] % 45] + B45[Math.floor(b[i] / 45)]; return s; };
	S.unb45 = function (s) {
		var o = [], i, a, n; for (i = 0; i < s.length; i += 3) {
			a = s.slice(i, i + 3).split("").map(function (c) { return B45.indexOf(c); }); if (a.length === 1 || a.indexOf(-1) >= 0) throw fail("qr", "Unreadable code.");
			n = a[0] + a[1] * 45 + (a[2] || 0) * 2025; if (a.length === 3) { if (n > 65535) throw fail("qr", "Unreadable code."); o.push(n >> 8, n & 255); } else { if (n > 255) throw fail("qr", "Unreadable code."); o.push(n); }
		} return new Uint8Array(o);
	};
	function stream(b, st) { return new Response(new Blob([b]).stream().pipeThrough(st)).arrayBuffer().then(function (x) { return new Uint8Array(x); }); }
	function codes(tag, bytes, size) {
		return stream(bytes, new CompressionStream("deflate-raw")).then(function (z) {
			var id = hex(S.sha256(z)).slice(0, 8).toUpperCase(), per = Math.floor((size || 540) / 3) * 2, n = Math.ceil(z.length / per), out = [], i;
			for (i = 0; i < n; i++) out.push(tag + "/" + id + "/" + (i + 1) + "/" + n + "/" + S.b45(z.subarray(i * per, (i + 1) * per))); return out;
		});
	}
	S.toCodes = function (file, size) { return codes("MK1", utf8(S.stringify(file)), size); };
	S.textCodes = function (t, size) { return codes("MT1", utf8(t), size); };
	S.readCode = function (t) { var m = /^(MK|MT)1\/([0-9A-F]{8})\/(\d{1,3})\/(\d{1,3})\/([0-9A-Z $%*+\-./:]+)$/.exec(String(t)); if (!m || +m[3] < 1 || +m[3] > +m[4]) return null; return { set: m[2], i: +m[3], n: +m[4], d: m[5], plain: m[1] === "MT" }; };
	/* parts = {number: piece}; -> file object (or the text, for MT1 codes) */
	S.fromCodes = function (set, n, parts, plain) {
		return Promise.resolve().then(function () {
			var a = [], len = 0, i; for (i = 1; i <= n; i++) { if (!parts[i]) throw fail("qr", "Code " + i + " of " + n + " is missing."); a.push(S.unb45(parts[i])); len += a[i - 1].length; }
			var z = new Uint8Array(len), o = 0; a.forEach(function (x) { z.set(x, o); o += x.length; });
			if (hex(S.sha256(z)).slice(0, 8).toUpperCase() !== set) throw fail("qr", "The codes do not fit together: one was misread. Scan them again.");
			return stream(z, new DecompressionStream("deflate-raw"));
		}).then(function (b) { return plain ? text(b) : S.parse(b); });
	};

	/* ---------- finding keys in text (from a PDF, a picture, a pasted page) ---------- */
	var B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz", XRP = "rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz";
	S.unb58 = function (s, abc) {
		abc = abc || B58; var b = [], i, j, c; for (i = 0; i < s.length; i++) { c = abc.indexOf(s[i]); if (c < 0) return null; for (j = 0; j < b.length; j++) { c += b[j] * 58; b[j] = c & 255; c >>= 8; } while (c) { b.push(c & 255); c >>= 8; } }
		for (i = 0; i < s.length && s[i] === abc[0]; i++) b.push(0); return new Uint8Array(b.reverse());
	};
	/* base58 with a built-in check (first 4 bytes of SHA-256 twice): the payload, or null when a letter is wrong */
	S.unb58check = function (s, abc) { var b = S.unb58(s, abc); if (!b || b.length < 5) return null; var h = S.sha256(S.sha256(b.subarray(0, b.length - 4))), i; for (i = 0; i < 4; i++) if (h[i] !== b[b.length - 4 + i]) return null; return b.subarray(0, b.length - 4); };
	var KINDS = {   // how each one starts, its length, what the payload must look like
		wif: { re: /5[HJK]/g, len: 51, ok: function (s) { var p = S.unb58check(s); return !!p && p.length === 33 && p[0] === 128; } },
		wifc: { re: /[KL]/g, len: 52, ok: function (s) { var p = S.unb58check(s); return !!p && p.length === 34 && p[0] === 128 && p[33] === 1; } },
		master: { re: /P5[HJK]/g, len: 52, ok: function (s) { return KINDS.wif.ok(s.slice(1)); } },
		xprv: { re: /[xyz]prv/g, len: 111, ok: function (s) { var p = S.unb58check(s); return !!p && p.length === 78; } }
	};
	/* letters a camera mixes up. Digits 0 and capital O, I and small l never occur in these keys, so they can only be misreadings. */
	var MIX = { "0": "oDQ", O: "oQDC", I: "1iLJT", l: "1iLt", "1": "iLjt7", i: "1jt", "5": "S", S: "5s", s: "S5", "8": "B", B: "8R", "6": "bG", b: "6h", G: "6C", "2": "Zz", Z: "2z", z: "Z2", c: "Ce", C: "cGo", e: "c", o: "a", a: "q4od", u: "vU", U: "uV", v: "uVyY", V: "vU", w: "Wv", W: "w", x: "X", X: "x", k: "K", K: "k", p: "P", P: "p", y: "Yv", Y: "yV", "9": "gq", g: "9q", q: "ga9", h: "bn", n: "h", J: "j", j: "J", "4": "A", A: "4", D: "o", Q: "o", f: "tF", t: "f", F: "fE", "7": "T1", T: "7", m: "M", M: "m", r: "n", H: "N", N: "H", L: "1", R: "B", E: "F", "3": "8B" };
	/* up to two misread letters put right with the help of the built-in check; null = no luck */
	S.repair = function (s, ok) {
		var a = s.split(""), must = [], i, j, k, m;
		a.forEach(function (c, x) { if (B58.indexOf(c) < 0) must.push(x); }); if (must.length > 3) return null;
		function opts(c) { return (MIX[c] || "").split("").filter(function (x) { return x && B58.indexOf(x) >= 0; }); }
		function sub(list, n, fn) { if (n === list.length) return fn(); var c = a[list[n]], o = opts(c), x; for (x = 0; x < o.length; x++) { a[list[n]] = o[x]; var r = sub(list, n + 1, fn); if (r) { a[list[n]] = c; return r; } } a[list[n]] = c; return null; }
		return sub(must, 0, function () {
			var t = a.join(""); if (ok(t)) return t;
			for (i = 0; i < a.length; i++) { k = a[i]; for (m of opts(k)) { a[i] = m; t = a.join(""); if (ok(t)) { a[i] = k; return t; } } a[i] = k; }
			if (must.length > 1) return null;
			for (i = 0; i < a.length; i++) { k = a[i]; for (m of opts(k)) { a[i] = m; for (j = i + 1; j < a.length; j++) { var kj = a[j]; for (var q of opts(kj)) { a[j] = q; t = a.join(""); if (ok(t)) { a[i] = k; a[j] = kj; return t; } } a[j] = kj; } } a[i] = k; }
			return null;
		});
	};
	/* several camera readings of the same line -> the one key they are all trying to be, or null. The readings are lined up letter by letter;
	   every place gets its possible letters with a cost (often read = cheap, only a known mix-up = dearer), and the cheapest mixes are tried first.
	   The key's own check decides. At most 400,000 tries against a check of 1 in 4 billion, so a wrong key passing is about 1 in 10,000 at worst:
	   the page still asks the person to compare it. */
	S.fuse = function (reads, ms) {
		var stop = Date.now() + (ms || 1500), found = null, tries = 0;
		reads = reads.map(function (r) { return r.replace(/[^A-Za-z0-9]/g, ""); }).filter(function (r) { return r.length > 20; });
		function lineUp(a, b) {        // b against a: for each letter of a what b has there ("" = nothing), and what b has extra after it
			var n = a.length, m = b.length, d = [], x, y; for (x = 0; x <= n; x++) { d[x] = [x]; for (y = 1; y <= m; y++) d[x][y] = x ? Math.min(d[x - 1][y] + 1, d[x][y - 1] + 1, d[x - 1][y - 1] + (a[x - 1] === b[y - 1] ? 0 : 1)) : y; }
			var at = [], extra = []; x = n; y = m;
			while (x || y) { if (x && y && d[x][y] === d[x - 1][y - 1] + (a[x - 1] === b[y - 1] ? 0 : 1)) { at[x - 1] = b[y - 1]; x--; y--; } else if (x && d[x][y] === d[x - 1][y] + 1) { at[x - 1] = ""; x--; } else { extra[x] = b[y - 1] + (extra[x] || ""); y--; } }
			return { far: d[n][m], at: at, extra: extra };
		}
		["master", "wif", "wifc", "xprv"].some(function (k) {
			var L = KINDS[k].len, ok = KINDS[k].ok, head = { master: /^[Pp][5Ss][HJK]/, wif: /^[5Ss][HJK]/, wifc: /^[KL]/, xprv: /^[xyz]prv/ }[k], fix = { master: "P5", wif: "5", wifc: "", xprv: "" }[k];
			var bases = reads.filter(function (r) { return head.test(r) && Math.abs(r.length - L) <= 3; }).slice(0, 3);
			return bases.some(function (base) {
				base = fix + base.slice(fix.length); var cols = [], used = 1, votes = [], ins = [];
				reads.forEach(function (r) { var u = lineUp(base, r); if (u.far > base.length * 0.45) return; used++; for (var i = 0; i < base.length; i++) { votes[i] = votes[i] || {}; votes[i][u.at[i]] = (votes[i][u.at[i]] || 0) + 1; } for (i = 1; i < base.length; i++) if (u.extra[i] && u.extra[i].length === 1) { ins[i] = ins[i] || {}; ins[i][u.extra[i]] = (ins[i][u.extra[i]] || 0) + 1; } });
				for (var i = 0; i < base.length; i++) {
					if (ins[i]) { var e = [["", 0]]; Object.keys(ins[i]).forEach(function (c) { if (B58.indexOf(c) >= 0) e.push([c, ins[i][c] > 1 ? 14 : 20]); }); if (e.length > 1) cols.push(e); }
					var c0 = base[i], o = {}, good = B58.indexOf(c0) >= 0; if (i < fix.length) { cols.push([[c0, 0]]); continue; }
					if (good) o[c0] = 0; else o[""] = 6;
					Object.keys(votes[i] || {}).forEach(function (c) { if (c === c0 || c && B58.indexOf(c) < 0) return; var v = votes[i][c]; o[c] = good ? (v > used / 2 ? 4 : v > 1 ? 8 : 12) : 2; if (c === "" && good) o[c] += 3; });
					(MIX[c0] || "").split("").forEach(function (c) { if (B58.indexOf(c) >= 0 && !(o[c] < 13)) o[c] = good ? 13 : 5; });
					cols.push(Object.keys(o).map(function (c) { return [c, o[c]]; }).sort(function (a, b) { return a[1] - b[1]; }));
				}
				var N = cols.length, min = [], max = [], low = []; min[N] = max[N] = low[N] = 0;
				for (i = N - 1; i >= 0; i--) { min[i] = min[i + 1] + (cols[i].some(function (x) { return !x[0]; }) ? 0 : 1); max[i] = max[i + 1] + (cols[i].some(function (x) { return x[0]; }) ? 1 : 0); low[i] = low[i + 1] + cols[i][0][1]; }
				function go(n, str, left, from) {     // spends between from and left
					if (str.length + min[n] > L || str.length + max[n] < L || left < low[n]) return false;
					if (n === N) { if (left > from) return false; if (++tries > 400000 || (tries & 255) === 0 && Date.now() > stop) { tries = 1e9; return true; } if (ok(str)) { found = { kind: k === "master" ? "password" : "key", secret: str }; return true; } return false; }
					return cols[n].some(function (x) { return x[1] <= left && go(n + 1, str + x[0], left - x[1], from); });
				}
				for (var cap = low[0], prev = -1; cap <= low[0] + 90; prev = cap, cap += 5) if (go(0, "", cap, cap - prev - 1)) break;
				return !!found || tries >= 1e9;
			});
		});
		return found;
	};
	S.phraseOk = function (words) {
		var L = root.MESBip39 || S.words; if (!L || [12, 15, 18, 21, 24].indexOf(words.length) < 0) return false;
		var bits = ""; for (var i = 0; i < words.length; i++) { var n = L.indexOf(words[i]); if (n < 0) return false; bits += ("0000000000" + n.toString(2)).slice(-11); }
		var cs = bits.length / 33, ent = bits.slice(0, bits.length - cs), b = new Uint8Array(ent.length / 8); for (i = 0; i < b.length; i++) b[i] = parseInt(ent.substr(i * 8, 8), 2);
		var h = S.sha256(b), hb = ("0000000" + h[0].toString(2)).slice(-8); return hb.slice(0, cs) === bits.slice(-cs);
	};
	var ROLES = [["owner", "Owner key"], ["active", "Active key"], ["posting", "Posting key"], ["memo", "Memo key"], ["signing", "Block-signing key"], ["witness", "Witness key"], ["master", "Master password"]];
	/* role -> [name, what it can do] */
	S.ROLE = { owner: ["Owner key", "Can change all the other keys. The most important one: keep it offline."], active: ["Active key", "Moves funds."], posting: ["Posting key", "Posts and votes. Can't move funds."], memo: ["Memo key", "Reads and writes private messages."], master: ["Master password", "All the other keys are made from it: whoever has it has everything."], signing: ["Block-signing key", "Signs blocks on a witness server. Can't move funds."], witness: ["Witness key", "Belongs to a witness server."], ssh: ["SSH private key", "Opens servers that know its public key."] };
	S.BY = { math: "✓ Proven: calculated again and it fits", pair: "✓ Named in the file, and the public key printed there belongs to it", label: "Only a guess, from a word next to it in the file", place: "Only a guess, from its place on the page" };
	/* the closest key word before a place in a text: "owner", "active"... or "". Long keys are skipped: their letters mean nothing. */
	S.roleNear = function (src, at, from) { var before = src.slice(Math.max(from || 0, at - 220), at).replace(/[A-Za-z0-9]{40,}/g, " ").toLowerCase(), best = -1, name = ""; ROLES.forEach(function (r) { var re = new RegExp("(^|[^a-z])" + r[0] + "(?![a-z])", "g"), m; while ((m = re.exec(before))) if (m.index > best) { best = m.index; name = r[0]; } }); return name; };
	/* text -> [{kind: key | phrase | password | ssh, title, secret, sure: true (built-in check passed) | false (failed) | null (has none), fixed: n letters, note}] */
	S.findSecrets = function (src, o) {
		o = o || {}; var out = [], seen = {}, taken = [];
		src = String(src).replace(/[\u200B-\u200D\u2060\u00AD\uFEFF]/g, "").replace(/\r\n?/g, "\n");
		function free(a, b) { return !taken.some(function (t) { return a < t[1] && b > t[0]; }); }
		function near(at) { var from = 0; taken.forEach(function (t) { if (t[1] <= at && t[1] > from) from = t[1]; }); return S.roleNear(src, at, from); }      // not further back than the key before it
		function add(x, a, b) { taken.push([a, b]); if (seen[x.secret]) return; seen[x.secret] = 1; x.at = a; out.push(x); }
		var m, re = /-----BEGIN ([A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?)-----[\s\S]*?-----END \1-----/g;
		while ((m = re.exec(src))) add({ kind: "ssh", title: /OPENSSH/.test(m[1]) ? "SSH private key" : /PGP/.test(m[1]) ? "PGP private key" : "Private key (" + m[1].replace(/ ?PRIVATE KEY.*/, "").toLowerCase().replace(/^$/, "PEM") + ")", secret: m[0] + "\n", sure: null }, m.index, m.index + m[0].length);
		/* a run of non-space characters starting at i, going over line breaks a PDF or a picture put inside a long key */
		function run(i, len) { var s = "", j = i; while (j < src.length && s.length < len) { var c = src[j]; if (/\s/.test(c)) { if (j - i > len + 12) break; } else if (/[A-Za-z0-9]/.test(c)) s += c; else break; j++; } return s.length === len ? { s: s, end: j } : null; }
		["master", "xprv", "wif", "wifc"].forEach(function (k) {
			var K1 = KINDS[k]; K1.re.lastIndex = 0;
			while ((m = K1.re.exec(src))) {
				var i = m.index; if (/[A-Za-z0-9]/.test(src[i - 1] || "") || !free(i, i + 4)) continue;
				var r = run(i, K1.len); if (!r) continue; var after = src[r.end] || "";
				var ro = k === "master" ? "master" : k === "wif" ? near(i) : "", title = k === "master" ? "Master password" : k === "xprv" ? "Extended private key" : ro && S.ROLE[ro][0] || (k === "wif" ? "Private key" : "Private key (Bitcoin)");
				if (K1.ok(r.s)) add({ kind: k === "master" ? "password" : "key", title: title, role: ro, secret: r.s, sure: true }, i, r.end);
				else if (!/[A-Za-z0-9]/.test(after) && (k !== "wifc" || !/\s/.test(src.slice(i, r.end)))) {
					var fx = o.repair !== false && S.repair(r.s, K1.ok), n = 0; if (fx) for (var z = 0; z < fx.length; z++) if (fx[z] !== r.s[z]) n++;
					if (fx) add({ kind: k === "master" ? "password" : "key", title: title, role: ro, secret: fx, sure: true, fixed: n }, i, r.end);
					else if (k !== "wifc" || /[0-9]/.test(r.s)) add({ kind: "key", title: title, role: ro, secret: r.s, sure: false }, i, r.end);
				}
			}
		});
		re = /(^|[^A-Za-z0-9])(s[1-9A-HJ-NP-Za-km-z]{27,30})(?![A-Za-z0-9])/g;
		while ((m = re.exec(src))) { var at = m.index + m[1].length; if (free(at, at + 5) && S.unb58check(m[2], XRP)) add({ kind: "key", title: "XRP secret (family seed)", secret: m[2], sure: true }, at, at + m[2].length); }
		re = /(^|[^A-Za-z0-9])(nsec1[02-9ac-hj-np-z]{58})(?![A-Za-z0-9])/g;
		while ((m = re.exec(src))) { at = m.index + m[1].length; add({ kind: "key", title: "Nostr private key", secret: m[2], sure: null }, at, at + m[2].length); }
		re = /(^|[^A-Za-z0-9])((?:0x)?[0-9a-fA-F]{64})(?![A-Za-z0-9])/g;
		while ((m = re.exec(src))) { at = m.index + m[1].length; if (free(at, at + 5) && /priv|secret|key|seed/i.test(src.slice(Math.max(0, at - 80), at))) add({ kind: "key", title: (S.ROLE[near(at)] || ["Private key (hex)"])[0], secret: m[2], sure: null }, at, at + m[2].length); }
		/* recovery phrases: words from the BIP39 list in a row, numbers and dots between them allowed */
		var L = root.MESBip39 || S.words;
		if (L) {
			var set = {}; L.forEach(function (w) { set[w] = 1; }); var ws = [], rw = /[A-Za-z]+/g;
			while ((m = rw.exec(src))) ws.push({ w: m[0].toLowerCase(), a: m.index, b: m.index + m[0].length, cap: /^[A-Z][a-z]/.test(m[0]) });
			for (var i0 = 0; i0 < ws.length;) {
				if (!set[ws[i0].w]) { i0++; continue; }
				var e0 = i0; while (e0 + 1 < ws.length && set[ws[e0 + 1].w] && /^[\s\d.,:;)|\-]*$/.test(src.slice(ws[e0].b, ws[e0 + 1].a))) e0++;
				var cnt = e0 - i0 + 1, hit = null; [24, 21, 18, 15, 12].some(function (n) { for (var q = i0; q + n - 1 <= e0; q++) if (S.phraseOk(ws.slice(q, q + n).map(function (x) { return x.w; }))) { hit = [q, n, true]; return true; } return false; });
				if (!hit && [12, 15, 18, 21, 24].indexOf(cnt) >= 0) hit = [i0, cnt, false];
				if (hit && free(ws[hit[0]].a, ws[hit[0] + hit[1] - 1].b)) add({ kind: "phrase", title: "Recovery phrase (" + hit[1] + " words)", secret: ws.slice(hit[0], hit[0] + hit[1]).map(function (x) { return x.w; }).join(" "), sure: hit[2] }, ws[hit[0]].a, ws[hit[0] + hit[1] - 1].b);
				i0 = e0 + 1;
			}
		}
		re = /(^|\n)[ \t]*([^\n:=]{0,40}?(?:password|passphrase|passcode|pin code|pin|secret|token|api key))[ \t]*[:=][ \t]*(\S[^\n]{3,199})/gi;
		while ((m = re.exec(src))) { var val = m[3].trim(); at = m.index + m[0].length - m[3].length; if (free(at, at + val.length) && !/^(\S+\s+){5,}/.test(val)) add({ kind: "password", title: m[2].trim().replace(/^./, function (c) { return c.toUpperCase(); }), secret: val, sure: null }, at, at + val.length); }
		return out.sort(function (a, b) { return a.at - b.at; }).map(function (x) { delete x.at; return x; });
	};
	/* one secret -> what it is ({kind, title, sure}), for the Add form */
	S.classify = function (t) { var f = S.findSecrets(t, { repair: false }), c = String(t).replace(/\s+/g, " ").trim(); if (f.length === 1 && f[0].secret.replace(/\s+/g, " ").trim().toLowerCase() === c.toLowerCase()) return f[0]; return null; };
	/* must this never go on a public chain? owner / active keys, master passwords, recovery phrases, SSH keys */
	S.tooPrecious = function (it) { return !!it.has || /^(phrase|ssh)$/.test(it.kind) || /^(owner|active|master|signing|witness)$/.test(it.role || "") || /\b(owner|active|master|recovery|seed|signing|witness|private|ssh)\b/i.test(it.title + " " + (it.tags || []).join(" ") + " " + (it.fname || "")); };
	S.safeName = function (n) { return String(n || "file").replace(/[\u0000-\u001f\u007f\\/:*?"<>|\u202a-\u202e\u2066-\u2069]+/g, "-").replace(/^\.+/, "").slice(0, 150) || "file"; };

	root.MESVault = S;
	if (typeof module === "object" && module.exports) module.exports = S;
})(typeof globalThis !== "undefined" ? globalThis : this);
