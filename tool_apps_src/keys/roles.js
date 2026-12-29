/* MES Keys: which key is this? (window.KVRole, pure, runs in node: tests in tool_apps_src/keys-tests.js). Nothing here uses the network.
   Graphene chains (Hive, Pixagram): private key of a role = sha256(account + role + master key text), so with the master key and the account name a
   role is PROVEN by calculating it again. Without that: the words next to the key, or its place on the page, both only a guess.
   by: "math" proven | "pair" named in the file and the public key printed there belongs to it | "label" only a word near it | "place" only its place */
(function (root) {
	"use strict";
	var S = root.MESVault || (typeof require === "function" ? require("./lib.js") : null), R = {}, ROLES = ["owner", "active", "posting", "memo"], pubs = {};
	var ACC = /^[a-z][a-z0-9-]{2,}(\.[a-z][a-z0-9-]*)*$/;
	R.CHAINS = { PIX: "Pixagram", STM: "Hive" };
	R.isAccount = function (a) { return a.length <= 16 && ACC.test(a) && !/-$/.test(a); };
	function hex(b) { return Array.prototype.map.call(b, function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); }
	function sha(t) { return S.sha256(S.utf8(t)); }
	R.id = function (t) { return hex(sha(String(t).trim())).slice(0, 16); };
	/* private key text (5..., 51 letters) -> its 32 bytes, or null */
	R.raw = function (t) { t = String(t).trim(); if (!/^5[HJK][1-9A-Za-z]{49}$/.test(t)) return null; var p = S.unb58check(t); return p && p.length === 33 && p[0] === 128 ? p.subarray(1) : null; };
	R.b58 = function (b) {
		var A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz", d = [], i, j, c, s = ""; for (i = 0; i < b.length; i++) { c = b[i]; for (j = 0; j < d.length; j++) { c += d[j] << 8; d[j] = c % 58; c = c / 58 | 0; } while (c) { d.push(c % 58); c = c / 58 | 0; } }
		for (i = 0; i < b.length && b[i] === 0; i++) s += "1"; for (i = d.length - 1; i >= 0; i--) s += A[d[i]]; return s;
	};
	R.pubText = function (bytes, prefix) { var h = root.KVEcc.ripemd160(bytes), x = new Uint8Array(37); x.set(bytes); x.set(h.subarray(0, 4), 33); return prefix + R.b58(x); };
	/* private key text -> public key text; "" when the library is not there or no chain is known */
	R.pub = function (t, prefix) { var d = R.raw(t); if (!d || !prefix || !root.KVEcc) return ""; var k = R.id(t); if (!pubs[k]) pubs[k] = root.KVEcc.pub(d); return R.pubText(pubs[k], prefix); };
	R.forget = function () { pubs = {}; };
	/* public keys printed in a text, only those whose built-in check passes: [{text, prefix, body, at, end}] */
	R.pubsIn = function (src) {
		var out = [], re = /(^|[^A-Za-z0-9])((PIX|STM|TST|BLT)([1-9A-HJ-NP-Za-km-z]{49,51}))(?![A-Za-z0-9])/g, m, b, h; if (!root.KVEcc) return out;
		while ((m = re.exec(src))) { b = S.unb58(m[4]); if (!b || b.length !== 37) continue; h = root.KVEcc.ripemd160(b.subarray(0, 33)); if (h[0] === b[33] && h[1] === b[34] && h[2] === b[35] && h[3] === b[36]) { var at = m.index + m[1].length; out.push({ text: m[2], prefix: m[3], body: m[4], at: at, end: at + m[2].length }); } }
		return out;
	};
	/* file name -> {account, chain, era: "new" | "old" | ""}. A date in the name says when the file was saved, not whether the keys are in use: no guess from it. */
	R.fromName = function (n) {
		n = String(n || "").replace(/^From /, "").replace(/\.[a-z0-9]{2,5}$/i, ""); var m = /KeysOf-([a-z0-9.-]+?)-(?:signing-)?(?:pixa|hive)/i.exec(n) || /^([a-z0-9.-]+?)[-_ ]+(?:hive|pixa(?:gram)?|steem)?[-_ ]*keys?\b/i.exec(n), a = m ? m[1].toLowerCase() : "";
		return { account: R.isAccount(a) && !/^(my|new|old|the|all|private|public|owner|active|posting|memo|master|signing|witness|hive|pixagram|ssh)$/.test(a) ? a : "", chain: /pixa/i.test(n) ? "PIX" : /hive|steem/i.test(n) ? "STM" : "", era: /(^|[^a-z])new([^a-z]|$)/i.test(n) ? "new" : /(^|[^a-z])(old|previous|replaced)([^a-z]|$)/i.test(n) ? "old" : "" };
	};
	/* possible account names in a file name and a text, the likely one first. The others are only tried against the maths. */
	R.accounts = function (name, text) {
		var out = [], add = function (a) { a = String(a || "").toLowerCase().replace(/^@/, "").replace(/[.-]+$/, ""); if (R.isAccount(a) && out.indexOf(a) < 0) out.push(a); }, m, re = /\b(?:account|user)(?:[ _-]?name)?[ \t]*[:=\n][ \t]*@?([a-z][a-z0-9.-]{2,15})(?![a-z0-9])/gi, sure = 0;
		add(R.fromName(name).account); text = String(text || ""); while ((m = re.exec(text))) add(m[1]); sure = out.length;
		re = /@([a-z][a-z0-9.-]{2,15})(?![a-z0-9])/gi; while ((m = re.exec(text)) && out.length < 40) add(m[1]);
		String(name || "").replace(/\.[a-z0-9]{2,5}$/i, "").split(/[\s_()+]+/).forEach(function (p) { add(p); var q = p.split("-"); for (var i = 0; i < q.length && i < 8; i++) for (var j = i + 1; j <= q.length && j <= i + 4; j++) add(q.slice(i, j).join("-")); });
		return { list: out.slice(0, 120), likely: sure ? out[0] : "" };
	};
	/* where the keys of a Pixagram key page stand: the master in the middle, posting | owner above, active | memo below. spots = [{p, x, y, s, w}] from the PDF (y grows upwards) */
	R.places = function (keys, spots) {
		var at = keys.map(function (k) { return (spots || []).filter(function (s) { return s.s.replace(/\s/g, "").indexOf(k.slice(0, 14)) >= 0; })[0]; }), out = {}; if (keys.length !== 5 || at.some(function (a) { return !a || a.p !== at[0].p; })) return out;
		var o = at.map(function (a, i) { return { k: keys[i], x: a.x + (a.sw || 0) / 2, y: a.y, w: a.w }; }).sort(function (a, b) { return Math.abs(a.x - a.w / 2) - Math.abs(b.x - b.w / 2); }), mid = o.shift(), L = o.filter(function (a) { return a.x < mid.x; }).sort(function (a, b) { return b.y - a.y; }), Q = o.filter(function (a) { return a.x > mid.x; }).sort(function (a, b) { return b.y - a.y; });
		if (L.length !== 2 || Q.length !== 2 || L[0].y - L[1].y < 20 || Q[0].y - Q[1].y < 20) return out; out[mid.k] = "master"; out[L[0].k] = "posting"; out[Q[0].k] = "owner"; out[L[1].k] = "active"; out[Q[1].k] = "memo"; return out;
	};
	/* the heart of it. found = [{secret, kind, title, role (a word near it)}], o = {text, spots, accounts: [..], account (typed or likely), chain, masters: [..]}
	   -> {about: [per secret, or null], account, chain, proven: n, keys: n}. about = {role, by, account, chain, pub, set, of} */
	R.solve = function (found, o) {
		o = o || {}; var raws = found.map(function (x) { return R.raw(x.secret); }), byHex = {}, roles = {}, setOf = {}, out, accs = [], keys = 0, proven = 0, chain = o.chain || "", printed = R.pubsIn(o.text || ""), masters = [], good = "";
		raws.forEach(function (r, i) { if (r) { keys++; (byHex[hex(r)] = byHex[hex(r)] || []).push(i); } });
		found.forEach(function (x) { if (/^(key|phrase|password)$/.test(x.kind)) masters.push(x.secret.trim()); }); masters = masters.concat(o.masters || []);
		[o.account].concat(o.accounts || []).forEach(function (a) { a = String(a || "").trim().toLowerCase().replace(/^@/, ""); if (a && accs.indexOf(a) < 0) accs.push(a); });
		if (keys) masters.forEach(function (m) {
			if (m.length > 400) return; var forms = [m]; if (/^P5/.test(m)) forms.push(m.slice(1)); else if (/^5/.test(m)) forms.push("P" + m);
			accs.forEach(function (a) { forms.forEach(function (f) { ROLES.forEach(function (r) { (byHex[hex(sha(a + r + f))] || []).forEach(function (i) {
				if (roles[i]) return; roles[i] = { role: r, by: "math", account: a }; proven++; good = good || a; setOf[i] = R.id("set|" + m.replace(/^P5/, "5"));
				found.forEach(function (x, j) { if (x.secret.trim() === m && !roles[j]) { roles[j] = { role: "master", by: "math", account: a }; setOf[j] = setOf[i]; } });
			}); }); }); });
		});
		/* public keys printed next to them */
		var pair = {}; if (printed.length) raws.forEach(function (r, i) { if (!r) return; var p = R.pub(found[i].secret, "-").slice(1); printed.forEach(function (q) { if (q.body === p) pair[i] = q; }); });
		if (!chain) { var ps = Object.keys(pair).map(function (i) { return pair[i].prefix; }); if (ps.length && R.CHAINS[ps[0]] && ps.every(function (p) { return p === ps[0]; })) chain = ps[0]; }
		var place = o.spots ? R.places(found.filter(function (x, i) { return raws[i]; }).map(function (x) { return x.secret; }), o.spots) : {}, who = String(o.account || good || "").trim().toLowerCase().replace(/^@/, "");
		out = found.map(function (x, i) {
			var a = roles[i], lab = x.role || "", q = pair[i], w = q ? S.roleNear(o.text, q.at, prev(q)) : "";
			if (!a && (raws[i] || x.kind === "password" && lab === "master")) {
				if (q && (w || lab) && (!w || !lab || w === lab)) a = { role: w || lab, by: "pair" }; else if (w || lab) a = { role: lab || w, by: "label" }; else if (place[x.secret]) a = { role: place[x.secret], by: "place" }; else a = { role: "", by: "" }; a.account = who;
			}
			if (!a) return null; a.chain = chain; a.of = R.id(x.secret); a.set = setOf[i] || ""; a.pub = raws[i] && a.role !== "master" ? (q ? q.text : R.pub(x.secret, chain)) : ""; return a;
		});
		function prev(q) { var e = 0; printed.forEach(function (p) { if (p.end <= q.at && p.end > e) e = p.end; }); return e; }
		return { about: out, account: good || who, chain: chain, proven: proven, keys: keys };
	};
	R.title = function (a) { return (a.account ? a.account + ": " : "") + (a.role ? S.ROLE[a.role][0] : "Private key"); };
	/* a name nobody chose: may be replaced by a better one */
	R.plain = function (t) { return /^(?:[a-z0-9.-]{3,16}: )?(Private key( \(\d+\))?|Key|Text of a QR code|Master password|Master key|SSH private key|(Owner|Active|Posting|Memo|Block-signing|Witness) key)$/.test(String(t).trim()); };

	/* SSH private key -> {pub: "ssh-ed25519 AAAA...", fp: "SHA256:..."} or null. The public half stands in the file, readable even when the key has a password. */
	function b64(b) { var s = ""; for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); }
	R.ssh = function (t) {
		var m = /-----BEGIN ((?:OPENSSH|RSA) )?PRIVATE KEY-----([\s\S]*?)-----END/.exec(t), b, blob; if (!m || /Proc-Type|DEK-Info/.test(m[2])) return null;
		try { b = Uint8Array.from(atob(m[2].replace(/\s/g, "")), function (c) { return c.charCodeAt(0); }); } catch (e) { return null; }
		function u32(p) { if (p + 4 > b.length) throw 0; return (b[p] << 24 | b[p + 1] << 16 | b[p + 2] << 8 | b[p + 3]) >>> 0; }
		function der(p) { var l = b[p + 1], q = p + 2, n; if (l & 128) { n = l & 127; if (n > 3) throw 0; l = 0; while (n--) l = l << 8 | b[q++]; } if (q + l > b.length) throw 0; return { tag: b[p], a: q, z: q + l }; }
		try {
			if (m[1] === "OPENSSH ") { if (S.text(b.subarray(0, 14)) !== "openssh-key-v1") return null; var p = 15, i; for (i = 0; i < 3; i++) p += 4 + u32(p); p += 4; var n = u32(p); if (!n || p + 4 + n > b.length) return null; blob = b.slice(p + 4, p + 4 + n); }
			else {   // RSA: SEQUENCE {0, modulus, exponent, ...}, in PKCS#8 one level deeper
				var s = der(0), v = der(s.a), x = der(v.z); if (x.tag === 0x30) { if (hex(b.subarray(x.a, x.z)).indexOf("2a864886f70d010101") < 0) return null; var oct = der(x.z); s = der(oct.a); v = der(s.a); x = der(v.z); }
				var e = der(x.z), parts = [S.utf8("ssh-rsa"), b.subarray(e.a, e.z), b.subarray(x.a, x.z)], len = 0, at = 0; parts.forEach(function (q) { len += 4 + q.length; }); blob = new Uint8Array(len); parts.forEach(function (q) { blob.set([q.length >>> 24, q.length >>> 16 & 255, q.length >>> 8 & 255, q.length & 255], at); blob.set(q, at + 4); at += 4 + q.length; });
			}
			var tl = (blob[0] << 24 | blob[1] << 16 | blob[2] << 8 | blob[3]) >>> 0, type = S.text(blob.subarray(4, 4 + tl)); if (!/^[a-z0-9@.-]{5,60}$/.test(type)) return null;
			return { role: "ssh", by: "math", pub: type + " " + b64(blob), fp: "SHA256:" + b64(S.sha256(blob)).replace(/=+$/, ""), of: R.id(t) };
		} catch (err) { return null; }
	};

	/* ---------- Word and Excel files, tables ---------- */
	function u16(b, p) { return b[p] | b[p + 1] << 8; } function u32l(b, p) { return (b[p] | b[p + 1] << 8 | b[p + 2] << 16 | b[p + 3] << 24) >>> 0; }
	/* zip -> {names, read(name) -> Promise<text>} ; inflate = async raw deflate -> bytes, stops at max */
	R.zip = function (b, inflate) {
		var i, e = -1, n, p, f = {}; for (i = b.length - 22; i >= 0 && i > b.length - 66000; i--) if (u32l(b, i) === 0x06054b50) { e = i; break; } if (e < 0) return null; n = u16(b, e + 10); p = u32l(b, e + 16);
		for (i = 0; i < n && p + 46 <= b.length && u32l(b, p) === 0x02014b50; i++) { var nl = u16(b, p + 28), name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl)); f[name] = { m: u16(b, p + 10), c: u32l(b, p + 20), o: u32l(b, p + 42) }; p += 46 + nl + u16(b, p + 30) + u16(b, p + 32); }
		return { names: Object.keys(f), read: function (name) { var z = Object.prototype.hasOwnProperty.call(f, name) && f[name]; if (!z) return Promise.resolve(""); var a = z.o + 30 + u16(b, z.o + 26) + u16(b, z.o + 28), d = b.subarray(a, a + z.c); return Promise.resolve(z.m === 0 ? d : z.m === 8 ? inflate(d, 30e6) : new Uint8Array(0)).then(function (x) { return new TextDecoder().decode(x); }); } };
	};
	function unx(s) { return s.replace(/<[^>]*>/g, "").replace(/&(#x?[0-9a-f]+|lt|gt|quot|apos|amp);/gi, function (m, e) { e = e.toLowerCase(); if (e[0] === "#") { var c = e[1] === "x" ? parseInt(e.slice(2), 16) : +e.slice(1); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ""; } return { lt: "<", gt: ">", quot: "\"", apos: "'", amp: "&" }[e]; }); }
	/* rows of cells -> text the key finder understands: every cell on its own line behind its column's heading, the row's own first cell stays in front */
	R.grid = function (rows) {
		rows = rows.filter(function (r) { return r.some(function (c) { return c.trim(); }); }); if (!rows.length) return ""; var head = rows.length > 1 && rows[0].filter(function (c) { return c.trim(); }).length > 1 && rows[0].every(function (c) { return c.length < 40; }) && rows.slice(1).some(function (r) { return r.some(function (c) { return c.length >= 40; }); }) ? rows[0] : null;
		return (head ? rows.slice(1) : rows).map(function (r) { return r.map(function (c, i) { return c.trim() ? (head && head[i] && head[i].trim() ? head[i].trim() + ": " : "") + c.trim() : ""; }).filter(Boolean).join("\n"); }).join("\n\n");
	};
	R.csv = function (t) {
		var l1 = t.split("\n")[0], d = ["\t", ";", ","].map(function (c) { return [l1.split(c).length, c]; }).sort(function (a, b) { return b[0] - a[0]; })[0]; if (d[0] < 2) return null; var rows = [[]], c = "", q = false, i;
		for (i = 0; i < t.length; i++) { var x = t[i]; if (q) { if (x === "\"") { if (t[i + 1] === "\"") { c += x; i++; } else q = false; } else c += x; } else if (x === "\"" && !c) q = true; else if (x === d[1]) { rows[rows.length - 1].push(c); c = ""; } else if (x === "\n") { rows[rows.length - 1].push(c); c = ""; rows.push([]); } else if (x !== "\r") c += x; }
		rows[rows.length - 1].push(c); return rows;
	};
	function docText(x) {
		var para = function (s) { return unx(s.replace(/<w:instrText[\s\S]*?<\/w:instrText>|<w:delText[\s\S]*?<\/w:delText>/g, "").replace(/<w:tab\s*\/>/g, "\t").replace(/<w:(?:br|cr)\b[^>]*>/g, "\n").replace(/<\/w:p>/g, "\n")); };
		return x.split(/(<w:tbl>(?:(?!<w:tbl>)[\s\S])*?<\/w:tbl>)/).map(function (s) { return /^<w:tbl>/.test(s) ? "\n" + R.grid((s.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g) || []).map(function (r) { return (r.match(/<w:tc>[\s\S]*?<\/w:tc>/g) || []).map(function (c) { return para(c).trim(); }); })) + "\n\n" : para(s); }).join("");
	}
	/* .docx / .xlsx bytes -> Promise<text or null> */
	R.office = function (b, inflate) {
		var z = b[0] === 80 && b[1] === 75 && R.zip(b, inflate); if (!z) return Promise.resolve(null); var seq = function (l) { return l.reduce(function (p, n) { return p.then(function (a) { return z.read(n).then(function (t) { a.push(t); return a; }); }); }, Promise.resolve([])); };
		if (z.names.indexOf("word/document.xml") >= 0) return seq(["word/document.xml"].concat(z.names.filter(function (n) { return /^word\/(header|footer|footnotes|comments)\d*\.xml$/.test(n); }))).then(function (l) { return l.map(docText).join("\n\n"); });
		if (z.names.indexOf("xl/workbook.xml") < 0) return Promise.resolve(null);
		return z.read("xl/sharedStrings.xml").then(function (ss) {
			var str = (ss.match(/<si>[\s\S]*?<\/si>|<si\/>/g) || []).map(function (s) { return unx(s.replace(/<rPh[\s\S]*?<\/rPh>/g, "")); });
			return seq(z.names.filter(function (n) { return /^xl\/worksheets\/[^/]+\.xml$/.test(n); }).slice(0, 40)).then(function (l) { return l.map(function (x) {
				return R.grid((x.match(/<row[ >][\s\S]*?<\/row>/g) || []).slice(0, 20000).map(function (r) {
					var row = [], re = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, m; while ((m = re.exec(r))) { var ref = /\br="([A-Z]+)\d+"/.exec(m[1]), t = /\bt="(\w+)"/.exec(m[1]), k = row.length, v = /<v[^>]*>([\s\S]*?)<\/v>/.exec(m[2] || ""), i; if (ref) { k = 0; for (i = 0; i < ref[1].length; i++) k = k * 26 + ref[1].charCodeAt(i) - 64; k--; } if (k > 200) continue; while (row.length < k) row.push(""); row[k] = t && t[1] === "s" ? str[v ? +v[1] : -1] || "" : t && t[1] === "inlineStr" ? unx(m[2] || "") : v ? unx(v[1]) : ""; }
					return row;
				}));
			}).join("\n\n"); });
		});
	};
	root.KVRole = R; if (typeof module === "object" && module.exports) module.exports = R;
})(typeof globalThis !== "undefined" ? globalThis : this);
