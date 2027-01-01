/* node tool_apps_src/keys-tests.js : the MES Keys vault (made-up secrets only) */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), crypto = require("crypto");
vm.runInThisContext(fs.readFileSync(path.join(__dirname, "keys/bip39.js"), "utf8"));
const S = require("./keys/lib.js"), { argon2id } = require("../mes.fm/keys/js/vendor/argon2.js");
S.argon2 = argon2id;
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log("FAIL " + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + "\n   got  " + JSON.stringify(a) + "\n   want " + JSON.stringify(b));
const no = async (p, code, m) => { try { await (typeof p === "function" ? p() : p); ok(false, m + " (was accepted)"); } catch (e) { ok(e.code === code, m + ": code " + e.code + " " + e.message); } };
const clone = x => JSON.parse(JSON.stringify(x)), bytes = s => S.utf8(s);
const flip = b => { const u = S.unb64(b); u[u.length >> 1] ^= 1; return S.b64(u); };
const fresh = async f => { const g = clone(f); g.sum = await S.sum(g); return S.parse(S.stringify(g)); };
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const b58 = b => { let x = BigInt("0x" + S.hex(b)), s = ""; while (x) { s = B58[Number(x % 58n)] + s; x /= 58n; } for (const c of b) { if (c) break; s = "1" + s; } return s; };
const wif = seed => { const p = new Uint8Array(33); p[0] = 128; p.set(S.sha256(bytes(seed)), 1); const c = S.sha256(S.sha256(p)), o = new Uint8Array(37); o.set(p); o.set(c.subarray(0, 4), 33); return b58(o); };
(async () => {
	/* building blocks against published / other implementations */
	for (const t of ["", "abc", "x".repeat(55), "x".repeat(56), "x".repeat(64), "y".repeat(1000)]) eq(S.hex(S.sha256(bytes(t))), crypto.createHash("sha256").update(t).digest("hex"), "sha256 " + t.length);
	eq(await argon2id({ password: new Uint8Array(32).fill(1), salt: new Uint8Array(16).fill(2), secret: new Uint8Array(8).fill(3), memorySize: 32, iterations: 3, parallelism: 4, hashLength: 32, outputType: "hex" }).then(h => h.length), 64, "argon2 runs");
	if (crypto.argon2Sync) {
		const a = { message: bytes("made-up"), nonce: new Uint8Array(16).fill(7), parallelism: 4, tagLength: 32, memory: 65536, passes: 3 };
		eq(await argon2id({ password: "made-up", salt: a.nonce, memorySize: 65536, iterations: 3, parallelism: 4, hashLength: 32, outputType: "hex" }), crypto.argon2Sync("argon2id", a).toString("hex"), "argon2id equals node's own (OpenSSL)");
	} else console.log("(node has no argon2Sync: no cross-check)");
	for (let i = 0; i < 40; i++) { const b = S.random(i); eq([...S.unb45(S.b45(b))], [...b], "base45 " + i); eq([...S.unb64(S.b64(b))], [...b], "base64 " + i); }
	eq(S.b45(bytes("Hello!!")), "%69 VD92EX0", "base45 RFC 9285 example");

	/* life of a vault */
	let s = await S.create("correct horse one", { name: "Test vault" });
	const pdf = S.random(5000);
	const a = await S.putItem(s, { title: "Server SSH key", kind: "ssh", folder: "Server", tags: ["pixa"] }, { secret: "PRETEND-SECRET-TEXT" }, null, "");
	const b = await S.putItem(s, { title: "keys.pdf", kind: "file" }, { fname: "keys.pdf", mime: "application/pdf" }, pdf, "");
	const c = await S.putItem(s, { title: "Extra", kind: "password" }, { secret: "inner-secret" }, null, "item pass");
	await S.commit(s);
	await S.addLock(s, "correct horse one", "second pässword", "Spouse"); await S.commit(s);
	const str = S.stringify(s.file);
	for (const w of ["Server", "PRETEND", "keys.pdf", "Spouse", "Test vault", "pixa", "inner", "ssh-rsa", "Main password"]) ok(!str.includes(w) && !str.includes(Buffer.from(w).toString("base64").slice(0, 6)), "no plain '" + w + "' in the file");
	ok(!Object.isExtensible || s.vk.extractable === false, "vault key can't be read out");
	const f = await S.parse(str);
	for (const p of ["correct horse one", "second pässword", "second pa\u0308ssword"]) {
		const o = await S.open(f, p); eq(o.index.items.length, 3, "opens with " + p); eq((await S.getItem(o, a.id)).head.secret, "PRETEND-SECRET-TEXT", "text back"); ok(Buffer.compare(Buffer.from((await S.getItem(o, b.id)).data), Buffer.from(pdf)) === 0, "file back"); eq(o.warnings, [], "no warnings");
	}
	await no(S.open(f, "wrong"), "wrong", "wrong password"); await no(S.open(f, "correct horse one "), "wrong", "extra space"); await no(S.open(f, ""), "wrong", "empty password");
	let o = await S.open(f, "correct horse one");
	await no(S.getItem(o, c.id), "itempass", "item asks for its password"); await no(S.getItem(o, c.id, "nope"), "wrong", "wrong item password"); await no(S.getItem(o, c.id, "correct horse one"), "wrong", "vault password is not the item's"); eq((await S.getItem(o, c.id, "item pass")).head.secret, "inner-secret", "item password");

	/* tampering */
	const T = async (edit, code, m, pass) => { const g = clone(f); edit(g); await no(async () => { const h = await fresh(g); const v = await S.open(h, pass || "correct horse one"); await S.getItem(v, a.id); if (v.warnings.length) throw S.fail("warned", v.warnings[0].msg); }, code, m); };
	await no(() => { const g = clone(f); g.index.ct = flip(g.index.ct); return S.parse(S.stringify(g)); }, "damaged", "a changed byte is found before the password");
	await T(g => { g.index.ct = flip(g.index.ct); }, "tampered", "changed index"); await T(g => { g.index.iv = flip(g.index.iv); }, "tampered", "changed iv"); await T(g => { g.rev++; }, "tampered", "changed rev");
	await T(g => { g.blobs[a.blob].ct = flip(g.blobs[a.blob].ct); }, "tampered", "changed item"); await T(g => { const x = g.blobs[a.blob]; g.blobs[a.blob] = g.blobs[b.blob]; g.blobs[b.blob] = x; }, "tampered", "two items swapped");
	await T(g => { delete g.blobs[a.blob]; }, "lost", "item removed from the file"); await T(g => { g.locks[0].salt = flip(g.locks[0].salt); }, "wrong", "changed salt"); await T(g => { g.locks[0].t = 1; }, "wrong", "weakened settings"); await T(g => { g.id = S.b64(S.random(16)); }, "wrong", "changed vault id");
	await T(g => { g.locks.pop(); }, "warned", "a password taken out is reported"); await T(g => { g.locks[0].m = 1 << 24; }, "format", "absurd memory refused"); await T(g => { g.locks[0].kdf = "none"; }, "format", "unknown lock refused");
	{ const older = clone(s.file); const s2 = await S.open(await S.parse(str), "correct horse one"); await S.putItem(s2, { id: a.id, title: "Server SSH key" }, { secret: "NEW" }, null, ""); const nf = clone(await S.commit(s2)); const nb = S.find(s2, a.id).blob; ok(nb !== a.blob && !nf.blobs[a.blob], "old text leaves the file"); nf.blobs[nb] = older.blobs[a.blob]; const v = await S.open(await fresh(nf), "correct horse one"); await no(S.getItem(v, a.id), "tampered", "an older item can't be put back"); }
	for (const [t, code] of [["", "format"], ["hello", "format"], ["{}", "format"], ["[1]", "format"], ["null", "format"], [str.slice(0, 900), "format"], [str.replace('"v":1', '"v":3'), "newer"], [str.replace('"v":1', '"v":2'), "damaged"]]) await no(S.parse(t), code, "refuses " + t.slice(0, 12));
	eq((await S.parse('<!doctype html><script type="application/json" id="vault">' + str + "</script>")).id, f.id, "vault inside an offline reader");

	/* passwords in and out */
	o = await S.open(f, "second pässword"); await no(S.addLock(o, "wrong", "x"), "wrong", "adding needs a right password");
	S.removeLock(o, o.index.locks[0].id); const f2 = await S.parse(S.stringify(await S.commit(o))); await no(S.open(f2, "correct horse one"), "wrong", "removed password"); eq((await S.open(f2, "second pässword")).index.items.length, 3, "other one still opens"); eq(f2.blobs, f.blobs, "items were not sealed again");
	await no(async () => S.removeLock(o, o.index.locks[0].id), "last", "last password stays");
	const dev = S.random(32); await S.addLock(o, "second pässword", dev, "iPhone"); await no(async () => S.removeLock(o, o.index.locks[0].id), "last", "a phone key alone is not enough"); const f3 = await S.commit(o); eq((await S.open(f3, dev)).index.items.length, 3, "phone key opens"); await no(S.open(f3, S.random(32)), "wrong", "other phone key");
	const rk = await S.rekey(o, "second pässword"); eq(rk.file.locks.length, 1, "new vault key: one password"); await no(S.open(rk.file, dev), "wrong", "phone key gone"); const ro = await S.open(await S.parse(S.stringify(rk.file)), "second pässword"); eq((await S.getItem(ro, a.id)).head.secret, "PRETEND-SECRET-TEXT", "items after new vault key"); eq((await S.getItem(ro, c.id, "item pass")).head.secret, "inner-secret", "item password after new vault key"); ok(rk.file.blobs[Object.keys(f.blobs)[0]] === undefined, "all sealed again");

	/* key file */
	{
		if (crypto.argon2Sync) { const q = { message: bytes("made-up"), nonce: new Uint8Array(16).fill(7), parallelism: 4, tagLength: 32, memory: 65536, passes: 3, secret: new Uint8Array(32).fill(9) }; eq(await argon2id({ password: "made-up", salt: q.nonce, secret: q.secret, memorySize: 65536, iterations: 3, parallelism: 4, hashLength: 32, outputType: "hex" }), crypto.argon2Sync("argon2id", q).toString("hex"), "argon2id with a secret equals node's own (OpenSSL)"); }
		const kf = S.newKeyFile(), other = S.newKeyFile(), txt = S.keyFileText(kf);
		eq(S.hex(S.readKeyFile(bytes(txt)).key), S.hex(kf.key), "key file read back"); eq(S.readKeyFile("\uFEFF" + txt.replace(/\r/g, "")).id, kf.id, "key file after an editor changed the line ends");
		for (const [x, code] of [[txt.replace(/key ./, m => m.slice(0, 4) + (m[4] === "0" ? "1" : "0")), "keyfile"], [txt.slice(0, 60), "keyfile"], [txt.replace("FILE 1", "FILE 9"), "newer"]]) await no(async () => S.readKeyFile(x), code, "bad key file " + code);
		eq([S.readKeyFile("hello"), S.readKeyFile(S.random(500)), S.readKeyFile(new Uint8Array(9000))], [null, null, null], "other files are no key files");
		const q = await S.open(await S.parse(str), "correct horse one"), before = q.file.locks.length; eq(q.file.v, 1, "a vault without a key file stays version 1");
		const id = await S.addLock(q, "correct horse one", "correct horse one", "With file", { kf }); S.removeLock(q, q.lock); const kv = S.stringify(await S.commit(q)), kp = await S.parse(kv);
		eq([kp.v, kp.locks.length, S.keyFiles(kp), S.lockFile(kp, id), S.fileOnly(kp)], [2, before, [kf.id], kf.id, false], "version 2 with a key file"); ok(!kv.includes(S.hex(kf.key)) && !kv.includes(S.b64(kf.key).slice(0, 20)), "the key is not in the vault");
		await no(S.open(kp, "correct horse one"), "needfile", "password without its file"); await no(S.open(kp, "correct horse one", [other]), "needfile", "with another vault's file"); await no(S.open(kp, "nope", [kf]), "wrong", "right file, wrong password"); await no(S.open(kp, "correct horse one", [{ id: kf.id, key: other.key }]), "wrong", "a forged file with the right id");
		eq((await S.getItem(await S.open(kp, "correct horse one", [other, kf]), a.id)).head.secret, "PRETEND-SECRET-TEXT", "password and file open it"); eq((await S.open(kp, "second pässword")).index.items.length, 3, "the other password still opens it alone");
		const Q = async (edit, code, m) => { const g = clone(kp); edit(g); await no(async () => S.open(await fresh(g), "correct horse one", [kf]), code, m); };
		await Q(g => { g.locks.forEach(l => { if (l.file) { l.kdf = "argon2id"; delete l.file; } }); g.v = 1; }, "wrong", "the key file can't be struck out of the vault"); await Q(g => { g.v = 1; }, "format", "version turned back"); await Q(g => { g.locks.find(l => l.file).file = other.id; }, "needfile", "another file's name put in"); await Q(g => { g.locks.find(l => l.file).file = "x"; }, "format", "nonsense file id");
		await no(async () => { const g = clone(kp); g.locks.find(l => l.file).file = other.id; return S.parse(S.stringify(g)); }, "damaged", "the check covers the file id");
		const w = await S.open(kp, "correct horse one", [kf]); await no(S.addLock(w, "correct horse one", "third", "3"), "needfile", "adding a password needs the file too"); S.removeLock(w, w.index.locks.find(l => l.label === "Spouse").id); await S.commit(w); eq(S.fileOnly(w.file), true, "every password needs the file now");
		await no(S.open(w.file, "second pässword"), "needfile", "asks for the file at once"); const rk2 = await S.rekey(w, "correct horse one", [kf]); eq([rk2.file.v, S.fileOnly(rk2.file)], [2, true], "a new inner key keeps the key file"); await no(S.open(rk2.file, "correct horse one"), "needfile", "still needed");
		const pp = await S.extract(w, [a.id], "correct horse one", { kf }), pc = await S.toCodes(pp.file), pq = {}, pm = S.readCode(pc[0]); pc.forEach(x => { const c1 = S.readCode(x); pq[c1.i] = c1.d; }); const pb = await S.fromCodes(pm.set, pm.n, pq); await no(S.open(pb, "correct horse one"), "needfile", "paper needs the file too"); eq((await S.open(pb, "correct horse one", [kf])).index.items.length, 1, "paper with the file");
		const y = await S.open(await S.parse(str), "correct horse one"); y.index.locksAt = 1; await S.merge(y, await S.openWith(w.file, y)); await S.commit(y); eq([y.file.v, S.fileOnly(y.file)], [2, true], "joining takes the key file over"); eq((await S.open(await S.parse(S.stringify(y.file)), "correct horse one", [kf])).warnings, [], "joined vault opens");
		await S.addLock(w, "correct horse one", "plain again", "P", { kfs: [kf] }); S.removeLock(w, w.lock); eq((await S.commit(w)).v, 1, "turned off: version 1 again"); eq((await S.open(await S.parse(S.stringify(w.file)), "plain again")).index.items.length, 3, "opens with the password alone");
	}

	/* paper */
	const small = await S.extract(o, [a.id, c.id], "paper pass"), codes = await S.toCodes(small.file); ok(codes.length > 1 && codes.length < 14, "codes: " + codes.length); ok(codes.every(x => /^[0-9A-Z $%*+\-./:]+$/.test(x) && x.length < 600), "compact letters only");
	const parts = {}, meta = S.readCode(codes[0]); codes.slice().reverse().forEach(x => { const r = S.readCode(x); parts[r.i] = r.d; });
	const back = await S.fromCodes(meta.set, meta.n, parts), bo = await S.open(back, "paper pass"); eq(bo.index.items.map(x => x.title).sort(), ["Extra", "Server SSH key"], "back from paper"); eq((await S.getItem(bo, c.id, "item pass")).head.secret, "inner-secret", "item password from paper"); await no(S.open(back, "second pässword"), "wrong", "paper has its own password");
	{ const p2 = Object.assign({}, parts); delete p2[2]; await no(S.fromCodes(meta.set, meta.n, p2), "qr", "missing code"); const p3 = Object.assign({}, parts); p3[1] = (p3[1][0] === "A" ? "B" : "A") + p3[1].slice(1); await no(S.fromCodes(meta.set, meta.n, p3), "qr", "misread code"); } eq(S.readCode("https://mes.fm"), null, "other codes"); eq(S.readCode("MK1/ABCDEF01/9/3/AAA"), null, "impossible number");

	/* joining */
	{ const long = "made up line\n".repeat(300) + S.hex(S.random(900)), cs = await S.textCodes(long), q = {}; cs.forEach(x => { const c1 = S.readCode(x); ok(c1.plain, "text code"); q[c1.i] = c1.d; }); const m0 = S.readCode(cs[0]); eq(await S.fromCodes(m0.set, m0.n, q, true), long, "long text over several codes"); }
	const other = await S.create("x other", {}); eq(await S.merge(other, bo), { added: 1, newer: 0, same: 0, skipped: ["Extra"] }, "items into another vault; one with its own password can't move");
	{	/* two devices change the same vault */
		const base = S.stringify(s.file), x = await S.open(await S.parse(base), "correct horse one"), y = await S.open(await S.parse(base), "correct horse one"); y.vk = x.vk;
		await S.putItem(x, { title: "From X", kind: "note" }, { secret: "x" }, null, ""); S.removeItem(x, b.id); await S.commit(x); await new Promise(r => setTimeout(r, 5));
		await S.putItem(y, { title: "From Y", kind: "note" }, { secret: "y" }, null, ""); await S.addLock(y, "correct horse one", "third", "3"); await S.commit(y);
		const z = await S.openWith(y.file, x); await S.merge(x, z); await S.commit(x); const w = await S.open(await S.parse(S.stringify(x.file)), "third");
		eq(w.index.items.map(i => i.title).sort(), ["Extra", "From X", "From Y", "Server SSH key"], "both sides' items, deleted one stays gone"); eq(w.warnings, [], "joined file is whole");
		await no(S.openWith((await S.rekey(y, "third")).file, x), "tampered", "after a new vault key the old session can't read on");
	}

	/* finding keys (all made up from words) */
	const K1 = wif("made up owner"), K2 = wif("made up memo"), P = "P" + wif("made up master");
	let r = S.findSecrets(`Pixagram backup\nOwner key\n${K1}\nMemo key: ${K2.slice(0, 30)}\n${K2.slice(30)}\nMaster: ${P}\nPublic: PIX7abc\n`);
	eq(r.map(x => [x.title, x.secret, x.sure]), [["Owner key", K1, true], ["Memo key", K2, true], ["Master password", P, true]], "keys in a PDF's text");
	const mis = K1.replace(/[oD1iS5B8]/, x => ({ o: "0", D: "0", "1": "l", i: "l", S: "5", "5": "S", B: "8", "8": "B" })[x]); if (mis !== K1 && /^5[HJK]/.test(mis)) { r = S.findSecrets("owner " + mis); eq([r[0].secret, r[0].sure, r[0].fixed], [K1, true, 1], "a misread letter is put right"); }
	r = S.findSecrets("active " + K1.slice(0, 20) + "22222222" + K1.slice(28)); eq([r[0].sure, r[0].title], [false, "Active key"], "a badly read key is marked");
	const ph = "legal winner thank year wave sausage worth useful legal winner thank yellow"; ok(S.phraseOk(ph.split(" ")), "BIP39 test phrase"); r = S.findSecrets("Write these down.\n" + ph.split(" ").map((w, i) => (i + 1) + ". " + w).join("\n") + "\nThe end"); eq(r.map(x => [x.kind, x.secret, x.sure]), [["phrase", ph, true]], "numbered recovery phrase");
	r = S.findSecrets(ph.replace("yellow", "winner")); eq([r[0].kind, r[0].sure], ["phrase", false], "phrase with a wrong word");
	const pem = "-----BEGIN OPENSSH PRIVATE KEY-----\nbWFkZSB1cA==\n-----END OPENSSH PRIVATE KEY-----"; r = S.findSecrets("x\n" + pem + "\ny"); eq([r[0].kind, r[0].secret.trim()], ["ssh", pem], "SSH key block");
	r = S.findSecrets("XRP: snoPBrXtMeMyMHUVTgbuqAfg1SUTb\nWifi password: hunter-two-22"); eq(r.map(x => [x.title, x.sure]), [["XRP secret (family seed)", true], ["Wifi password", null]], "XRP seed + labelled password");
	eq(S.findSecrets("Just a normal letter about nothing. Keep the keys under the mat, and call me later on Friday evening when you are home."), [], "plain text has no keys");
	eq(S.classify(" " + K1 + " ").title, "Private key", "classify"); ok(S.tooPrecious({ kind: "key", title: "Owner key" }) && !S.tooPrecious({ kind: "note", title: "Wifi" }), "too precious for Hive"); ok(S.tooPrecious({ kind: "file", title: "scan.pdf", has: true }), "a file with keys found in it"); eq(S.safeName("../a/b\u202Efdp.exe"), "-a-b-fdp.exe", "file names");
	// real misreadings of two made-up keys from a slightly turned, soft photo
	eq((S.fuse(["SHrAP4HY2MTPQ32ViCN7YJIVbdnRBDt7VDrg89w772Tvan7g5Mavs","CHrAPAHYZHTPQ32VCN7YVbAnREDE7VDFBoWT72TVanTgSMAvS","SHrAPAHYZMTPQ32VSCN7Y3VbAnREDETVD rgow772Tvagn7g5Mavs","an VbdnRBDt7VDr89w772Tvan7g5Mavs","SHrAPAHYZHTPQ32YCN7Y3VEANRBDTD r89w772Tvgqn7g5M4vs","SHAPAHY2MTPQ32VACN7YVbAnREDETVD rg9w772Tvqn7g5Mavs","CHrAPAHYZNTPQ32VACN7Y3VbGNRBDE7VDFB9WTT2Tvan7gsMavs","SHrAPAHYZHTPQ32VACN7YVbAnREDETVD r89w772Tvgn7g5Mavs"], 8000) || {}).secret, "5HrAP4HY2MTPQ32ViCN7YJVbdnRBDt7VDr89w772Tvqn7g5M4vs", "camera readings joined 1");
	eq((S.fuse(["5JInqcpanV3refCpwakbym2zYgbPe8xU1TjtVTMQRFAUXDUaASIA","Ea refCpwgkbym2zYgbPe8xU1Tj tVTMQRFAUXDUaASJA","53nqcpdny3refCouakbyn22YgbPeBXULTEVTHRFAUKDUSASA","E refCpwgkbym2zYgbPe8xU1Tj tVTMQRFdUXDUaASJA","S3nqcpiny refCpwakbym22zYgbPe8xU1TjtVTMQRFAUXDUaASJA","enn refCpwgkbym2zYgbPe8xU1Tj tVTMQRFdUXDUaASJA","S3nqcpiny3 refCpwgkbym2zYgbPe8xU1Tj tVTMQRFAUXDUaASJA"], 8000) || {}).secret, "5Jnqcp4nV3refCpwqkbym2zYgbPe8xU1TjtVTMQRFdUXDUaASJA", "camera readings joined 2");
	eq(S.fuse(["5Jello this is not a key but a long line of words which goes on"], 2000), null, "no key made up out of a sentence");
	/* ---------- folders in folders ---------- */
	{
	const T = x => S.folderTree(x).map(f => f.path + ":" + f.own + "/" + f.all).join(" "), thr = f => { try { f(); return ""; } catch (e) { return e.message; } }, put = (x, t, folder) => S.putItem(x, { title: t, kind: "key", folder }, { secret: "made up " + t }, null, "");
	let f = await S.create("folders one", { name: "F" }); eq(T(f), "", "no folders"); eq(S.folderName(" Hive //  my   keys / "), "Hive/my keys", "a path is tidied");
	eq(S.addFolder(f, "Hive/mes"), "Hive/mes", "a folder in a folder"); eq(T(f), "Hive:0/0 Hive/mes:0/0", "empty folders stay, the outer one is made too"); eq(S.addFolder(f, "hive / MES"), "Hive/mes", "capitals make no second folder"); eq(S.folderFit(f, "HIVE/Other"), "Hive/Other", "the known part is taken over");
	const i1 = await put(f, "one", "Hive/mes"), i2 = await put(f, "two", "Hive"), i3 = await put(f, "three", "DTube"), i4 = await put(f, "four", ""); await put(f, "ten", "Hive/n10"); await put(f, "nine", "Hive/n9"); await put(f, "lookalike", "Hive2");
	eq(T(f), "DTube:1/1 Hive:1/4 Hive/mes:1/1 Hive/n9:1/1 Hive/n10:1/1 Hive2:1/1", "the tree: order and counts"); ok(S.inFolder(i1, "Hive") && !S.inFolder(S.folderTree(f) && { folder: "Hive2" }, "Hive"), "Hive2 is not in Hive");
	f = await S.open(S.parse ? await S.parse(S.stringify(await S.commit(f))) : f.file, "folders one"); eq(T(f), "DTube:1/1 Hive:1/4 Hive/mes:1/1 Hive/n9:1/1 Hive/n10:1/1 Hive2:1/1", "saved and opened again"); ok(!S.stringify(f.file).includes("DTube"), "no folder name can be read in the file");
	ok(/inside itself/.test(thr(() => S.moveFolder(f, "Hive", "Hive/mes/Hive"))), "not into itself"); ok(/already/.test(thr(() => S.moveFolder(f, "DTube", "hive"))), "not onto another one"); ok(/name/.test(thr(() => S.moveFolder(f, "DTube", " / "))), "not without a name");
	eq(S.moveFolder(f, "Hive", "Chains/Hive"), "Chains/Hive", "moved"); eq(T(f), "Chains:0/4 Chains/Hive:1/4 Chains/Hive/mes:1/1 Chains/Hive/n9:1/1 Chains/Hive/n10:1/1 DTube:1/1 Hive2:1/1", "everything in it came along"); eq((await S.getItem(f, i1.id)).head.secret, "made up one", "its items still open"); eq(S.moveFolder(f, "DTube", "dtube"), "dtube", "only the capitals change");
	eq(S.dropFolder(f, "Chains/Hive"), "Chains", "folder removed"); eq(T(f), "Chains:1/4 Chains/mes:1/1 Chains/n9:1/1 Chains/n10:1/1 dtube:1/1 Hive2:1/1", "what was in it moved one level up"); eq(f.index.items.length, 7, "no item is lost"); S.dropFolder(f, "Chains"); eq(T(f), "dtube:1/1 Hive2:1/1 mes:1/1 n9:1/1 n10:1/1", "at the top: the subfolders become top folders"); eq(S.find(f, i2.id).folder, "", "and its own items have no folder");
	S.find(f, i3.id).edited = Date.now() + 5000; eq(S.recentFolders(f, 2)[0], "dtube", "used last comes first"); eq(S.recentFolders(f, 2).length, 2, "as many as asked for");
	/* two copies of one vault: folders made, renamed and removed on one side */
	await S.commit(f); const g = await S.open(await S.parse(S.stringify(f.file)), "folders one"); await new Promise(r => setTimeout(r, 5)); S.addFolder(g, "Empty/inner"); S.moveFolder(g, "mes", "Hive/mes"); S.dropFolder(g, "n9"); S.addFolder(f, "Mine"); await S.commit(g); await S.merge(f, g);
	eq(T(f), "dtube:1/1 Empty:0/0 Empty/inner:0/0 Hive:0/1 Hive/mes:1/1 Hive2:1/1 Mine:0/0 n10:1/1", "joined: new, renamed and removed folders of both"); const x = await S.extract(f, [i1.id], "folders copy"); eq(T(x), "Hive:0/1 Hive/mes:1/1", "a small copy names no other folder");
	const old = await S.create("folders two", {}); delete old.index.folders; await S.putItem(old, { title: "a", kind: "key", folder: "Flat" }, { secret: "x" }, null, ""); eq(T(old), "Flat:1/1", "a vault made by 1.0"); await S.merge(old, f); ok(T(old).includes("Empty/inner:0/0") && !T(old).includes("n9"), "another vault's folders come along, its removed ones do not");
	}
	/* ---------- which key is this? ---------- */
	{
	globalThis.KVEcc = require("../mes.fm/keys/js/vendor/ecc.js"); const G = require("./keys/roles.js"), F = require("./keys/make-fixtures.js"), zlib = require("zlib"), inf = async d => new Uint8Array(zlib.inflateRawSync(d)), kinds = r => r.about.map(a => a && a.role + "/" + a.by).join(" ");
	for (const k of [F.A, F.B, F.HIVE]) for (const r of ["owner", "active", "posting", "memo"]) eq(G.pub(k[r], k.prefix), k[r + "Pub"], "public key like Node's own: " + r);
	eq(G.pub("5KQwrPbwdL6PhXujxW37FSSQZ1JiwsST4cqQzDeyXtP79zkvFD3", "STM"), "STM6MRyAjQq8ud7hVNYcfnVPJqcVpscN5So8BhtHuGYqET5GDW5CV", "the well-known public test key of these chains");
	const bare = k => S.findSecrets([k.words.map((w, i) => i + 1 + ". " + w).join("  "), k.posting, k.owner, k.master, k.active, k.memo].join("\n")), file = "KeysOf-maria.demo-7-Pixagram Dec 29 2026 (1).pdf";
	let fs1 = bare(F.A), nm = G.accounts(file, ""), z = G.solve(fs1, { accounts: nm.list, account: nm.likely, chain: G.fromName(file).chain });
	eq(nm.likely, "maria.demo-7", "account from the file name"); eq(kinds(z), " posting/math owner/math master/math active/math memo/math", "roles proven without any label"); eq(z.about[2].pub, F.A.ownerPub, "owner's public key"); eq(z.about[3].pub, "", "the master has none"); eq(G.title(z.about[4]), "maria.demo-7: Active key", "title"); eq(new Set(z.about.slice(1).map(a => a.set)).size, 1, "one set");
	z = G.solve(fs1, { accounts: ["maria.demo"], account: "maria.demo", chain: "PIX" }); eq(z.proven, 0, "wrong account: nothing proven"); eq(kinds(z), " / / / / /", "and nothing claimed");
	const spots = [["posting", 40, 540], ["owner", 330, 540], ["master", 195, 335], ["active", 40, 130], ["memo", 330, 130]].map(a => ({ p: 1, s: F.A[a[0]], x: a[1], y: a[2], w: 595, sw: 200 }));
	eq(kinds(G.solve(fs1, { account: "", spots })), " posting/place owner/place master/place active/place memo/place", "places on the page are only a guess"); eq(kinds(G.solve(fs1, { account: "maria.demo-7", spots })), " posting/math owner/math master/math active/math memo/math", "the maths beats the place");
	const mixed = S.findSecrets("Owner: " + F.A.posting + "\nmaster " + F.A.master); eq(kinds(G.solve(mixed, { account: "maria.demo-7" })), "posting/math master/math", "the maths beats a wrong label");
	let t = "Owner\npublic " + F.A.ownerPub + "\nprivate " + F.A.owner + "\nActive\npublic " + F.B.activePub + "\nprivate " + F.A.active + "\nspare " + F.B.memo, f2 = S.findSecrets(t); z = G.solve(f2, { text: t }); eq(kinds(z), "owner/pair active/label /", "heading + fitting public key; heading + foreign public key; no heading"); eq(z.chain, "PIX", "chain from the printed key"); eq(z.about[1].pub, F.A.activePub, "the calculated public key is shown, not the foreign one");
	z = G.solve(S.findSecrets(F.HIVE.master + "\n" + F.HIVE.owner), { account: "@Pretend-Hive", chain: "STM" }); eq(kinds(z), "master/math owner/math", "classic Hive master P5..., @ and capitals in the name"); z = G.solve(S.findSecrets(F.HIVE.owner), { account: "pretend-hive", masters: [F.HIVE.master] }); eq(kinds(z), "owner/math", "master from another item");
	let d = await G.office(new Uint8Array(F.docx(F.A)), inf); f2 = S.findSecrets(d); z = G.solve(f2, { text: d, account: G.accounts("witness.docx", d).likely }); eq(kinds(z), "signing/pair owner/pair active/pair", "Word: headings and a table"); eq(z.account, "maria.demo-7", "Word: account from the text"); eq(f2.map(x => x.secret), [F.signing, F.A.owner, F.A.active], "Word: the keys themselves");
	d = await G.office(new Uint8Array(F.xlsx(F.HIVE)), inf); f2 = S.findSecrets(d); eq(f2.map(x => x.role), ["master", "owner", "active", "posting", "memo"], "Excel: column headings"); eq(kinds(G.solve(f2, { text: d, account: G.accounts("x", d).likely })), "master/math owner/math active/math posting/math memo/math", "Excel: proven");
	d = G.grid(G.csv('kind,private key,remark\nposting,' + F.A.posting + ',"a, ""b"""\nmemo,' + F.A.memo + ",\n")); eq(S.findSecrets(d).map(x => x.role), ["posting", "memo"], "csv: the row's first cell"); ok(d.includes('remark: a, "b"'), "csv: quotes"); eq(await G.office(S.utf8("PK not a zip"), inf), null, "not a zip");
	eq([G.fromName("KeysOf-chainguard-Signing-Pixagram.pdf"), G.fromName("KeysOf-a.b1-Pixagram-NEW-2026-11-28.pdf"), G.fromName("KeysOf-abc.b1c-Pixagram 2.0.pdf"), G.fromName("news.pdf"), G.fromName("my old hive keys.txt")].map(x => [x.account, x.chain, x.era].join("|")), ["chainguard|PIX|", "|PIX|new", "abc.b1c|PIX|", "||", "|STM|old"], "file names: account, chain, new or old; a date alone says nothing");
	ok(!G.pubsIn(F.A.ownerPub.slice(0, -1) + (F.A.ownerPub.endsWith("2") ? "3" : "2")).length, "a public key with a typo is not trusted");
	const os = require("os"), cp = require("child_process"), dir = fs.mkdtempSync(path.join(os.tmpdir(), "keys-")); try { for (const a of [["-t", "ed25519"], ["-t", "ed25519", "-N", "made-up-pass"], ["-t", "rsa", "-b", "2048"], ["-t", "rsa", "-b", "2048", "-m", "PEM"], ["-t", "rsa", "-b", "2048", "-m", "PKCS8"], ["-t", "ecdsa"]]) { const q = path.join(dir, "k" + a.join("")); cp.execFileSync("ssh-keygen", ["-q", "-C", "x", ...(a.includes("-N") ? [] : ["-N", ""]), ...a, "-f", q]); const g = G.ssh(fs.readFileSync(q, "utf8")) || {}; eq([g.pub, g.fp], [fs.readFileSync(q + ".pub", "utf8").split(" ").slice(0, 2).join(" "), cp.execFileSync("ssh-keygen", ["-lf", q + ".pub"]).toString().split(" ")[1]], "SSH public half and fingerprint like ssh-keygen: " + a.join(" ")); } } finally { fs.rmSync(dir, { recursive: true }); }
	eq(G.ssh("-----BEGIN OPENSSH PRIVATE KEY-----\nAAAA\n-----END OPENSSH PRIVATE KEY-----"), null, "a damaged SSH key gives nothing"); ok(S.tooPrecious({ kind: "key", title: "x", role: "active" }) && !S.tooPrecious({ kind: "key", title: "x", role: "posting" }), "roles count for the public-chain warning");
	}
	/* ---------- a password read with the camera: which lines are offered ---------- */
	{
		const src = fs.readFileSync(path.join(__dirname, "keys", "import.js"), "utf8"), m = /I\.passLines = (function[\s\S]*?\n\t\});/.exec(src), P = new Function("return " + m[1])();
		eq(P("maple-Otter-71-violin-crater\n"), ["maple-Otter-71-violin-crater"], "dashes, digits and capitals stay"); eq(P("Helper: maple-Otter 71\n\n"), ["maple-Otter 71", "Helper: maple-Otter 71"], "what follows a label comes first");
		eq(P("| a\u2014b\u2019cde |"), ["a-b'cde"], "typographic dashes and quotes, lines of the sheet"); eq(P("~\n- -\nab\n"), [], "specks are no password"); eq(P("abcd\nabcd"), ["abcd"], "each reading once");
	}
	console.log((bad ? bad + " FAILED of " : "all ") + n + " checks" + (bad ? "" : " passed")); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
