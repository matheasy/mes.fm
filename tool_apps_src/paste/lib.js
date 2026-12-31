/* MESPaste: the rules of mes.fm/paste, shared by the page and the server (mes.fm/api/_paste-lib.js is a byte-identical copy: cp after editing;
   tool_apps_src/paste-tests.js checks). Pure except encrypt / decrypt, which need Web Crypto (browser or node 18+).

   Two kinds of paste:
   - open     {x text, t title, l language}: readable by mes.fm, so it is checked (slurs, link spam) and can have a raw view.
   - private  {d ciphertext, iv, z, kc, s?, i?}: title, text and language are packed and encrypted in the browser with AES-256-GCM. The key is 32
              random bytes that only ever sit in the link after the "#" (browsers never send that part to a server); an optional password is mixed in
              (PBKDF2-SHA256, 600,000 rounds). kc = a hash made from the link key: the server hands the ciphertext out only to someone who has the
              link, so knowing the id alone can't burn a "burn after reading" paste.
   Every paste has an end date, at most a year away. */
(function (root) {
	"use strict";
	var P = {};
	P.MAX_TEXT = 500000;                 // bytes of UTF-8 text in one paste
	P.MAX_CIPHER = 700000;               // base64url characters of a private paste
	P.MAX_TITLE = 120;
	P.MAX_DAYS = 366;
	P.HIVE_MAX = 55000;                  // bytes of a public Hive post (a Hive transaction must stay under 64 KB)
	P.ROUNDS = 600000;
	P.ID_RE = /^[a-z0-9]{8}$/;
	P.HEX_RE = /^[a-f0-9]{32}$/;
	P.REASONS = [["spam", "Spam or scam"], ["malware", "Malware or phishing"], ["personal", "Someone's private information"], ["hate", "Hate or harassment"], ["sexual", "Sexual content"], ["violence", "Violence or threats"], ["copyright", "Copyright"], ["other", "Something else"]];
	P.EXPIRY = [["10m", "10 minutes", 600], ["1h", "1 hour", 3600], ["1d", "1 day", 86400], ["1w", "1 week", 604800], ["1mo", "1 month", 2592000], ["6mo", "6 months", 15768000], ["1y", "1 year", 31536000]];

	/* [id = highlight.js name, label, file ending, words the search box also finds] */
	P.LANGS = [["text", "Plain text", "txt", "none txt prose"], ["markdown", "Markdown", "md", "md readme"], ["apache", "Apache config", "conf", "htaccess"], ["bash", "Bash / shell", "sh", "zsh sh terminal"], ["c", "C", "c", ""], ["cpp", "C++", "cpp", "cxx"],
		["csharp", "C#", "cs", "dotnet"], ["clojure", "Clojure", "clj", ""], ["css", "CSS", "css", "style"], ["dart", "Dart", "dart", "flutter"], ["diff", "Diff / patch", "diff", "git"], ["dockerfile", "Dockerfile", "dockerfile", "docker"],
		["dos", "Batch (Windows)", "bat", "cmd"], ["elixir", "Elixir", "ex", ""], ["fortran", "Fortran", "f90", ""], ["go", "Go", "go", "golang"], ["graphql", "GraphQL", "graphql", ""], ["groovy", "Groovy", "groovy", "gradle"], ["haskell", "Haskell", "hs", ""],
		["http", "HTTP", "http", "headers"], ["ini", "INI / TOML", "ini", "toml conf"], ["java", "Java", "java", ""], ["javascript", "JavaScript", "js", "node jsx"], ["json", "JSON", "json", ""], ["julia", "Julia", "jl", ""], ["kotlin", "Kotlin", "kt", "android"],
		["latex", "LaTeX", "tex", "tex math"], ["less", "Less", "less", ""], ["lua", "Lua", "lua", ""], ["makefile", "Makefile", "mk", "make"], ["matlab", "MATLAB", "m", "octave"], ["nginx", "Nginx", "conf", ""], ["objectivec", "Objective-C", "m", ""],
		["perl", "Perl", "pl", ""], ["php", "PHP", "php", ""], ["pgsql", "PostgreSQL", "sql", "postgres"], ["powershell", "PowerShell", "ps1", "windows"], ["properties", "Properties", "properties", ""], ["python", "Python", "py", ""], ["r", "R", "r", ""], ["ruby", "Ruby", "rb", ""],
		["rust", "Rust", "rs", ""], ["scala", "Scala", "scala", ""], ["scss", "SCSS", "scss", "sass"], ["sql", "SQL", "sql", "mysql sqlite"], ["swift", "Swift", "swift", "ios"], ["typescript", "TypeScript", "ts", "tsx"], ["vbnet", "Visual Basic", "vb", ""], ["vim", "Vim script", "vim", ""],
		["wasm", "WebAssembly", "wat", ""], ["x86asm", "Assembly (x86)", "asm", "nasm"], ["xml", "HTML / XML", "html", "svg web"], ["yaml", "YAML", "yml", ""]];
	var BY = {}; P.LANGS.forEach(function (l) { BY[l[0]] = l; });
	P.okLang = function (l) { return Object.prototype.hasOwnProperty.call(BY, l); };
	P.langName = function (l) { return P.okLang(l) ? BY[l][1] : "Plain text"; };
	P.langExt = function (l) { return P.okLang(l) ? BY[l][2] : "txt"; };
	/** language from a file name, or "" */
	P.langOf = function (name) {
		var b = String(name || "").toLowerCase().split(/[\\/]/).pop(), m = /\.([a-z0-9]+)$/.exec(b), e = m ? m[1] : b;
		var also = { htm: "xml", html: "xml", xml: "xml", svg: "xml", vue: "xml", mjs: "javascript", cjs: "javascript", jsx: "javascript", tsx: "typescript", yaml: "yaml", h: "c", hpp: "cpp", cc: "cpp", toml: "ini", cfg: "ini", zsh: "bash", bash: "bash", markdown: "markdown", patch: "diff", makefile: "makefile", m: "", conf: "", sql: "sql", log: "text", txt: "text", cmd: "dos", psm1: "powershell", gradle: "groovy" };
		if (Object.prototype.hasOwnProperty.call(also, e)) return also[e];
		for (var i = 0; i < P.LANGS.length; i++) if (P.LANGS[i][2] === e) return P.LANGS[i][0];
		return "";
	};
	P.fileName = function (title, lang, ext) {
		var b = String(title || "").replace(/[\u0000-\u001f\u007f\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").replace(/^[.\s-]+|[.\s-]+$/g, "").slice(0, 80) || "paste", e = ext || P.langExt(lang);
		if (e === "dockerfile") return "Dockerfile";
		return new RegExp("\\." + e + "$", "i").test(b) ? b : (ext ? b.replace(/\.[a-z0-9]{1,8}$/i, "") || b : b) + "." + e;
	};

	P.bytes = function (s) { var n = 0, i, c; s = String(s); for (i = 0; i < s.length; i++) { c = s.charCodeAt(i); if (c < 128) n++; else if (c < 2048) n += 2; else if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) { n += 4; i++; } else n += 3; } return n; };
	P.kb = function (n) { return n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB" : (n / 1048576).toFixed(1) + " MB"; };
	P.title = function (s) { return String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim(); };
	/** line ends to \n, control characters out (tab kept). Right-to-left overrides go too: they can make code read differently from what it does */
	P.text = function (s) { return String(s == null ? "" : s).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ""); };
	P.left = function (ms) {
		if (ms <= 0) return "now";
		var m = Math.round(ms / 60000); if (m < 1) return "less than a minute"; if (m < 60) return m + (m === 1 ? " minute" : " minutes");
		var h = Math.round(ms / 3600000); if (h < 36) return h + (h === 1 ? " hour" : " hours");
		var d = Math.round(ms / 86400000); return d < 60 ? d + " days" : Math.round(d / 30.4) + " months";
	};

	/* ---------- checks on open pastes ---------- */
	// slurs only, not swear words (the list of api/poll.js minus "retard", an everyday French word, and the country Niger)
	var BLOCK = /(^|[^a-z])(n+i+gg+(?:e+r+|a+h?|u+h)s?|f+a+g+(?:o+t+)s?|k+i+k+e+s?|s+p+i+c+k?s|w+e+t+b+a+c+k+s?|t+r+a+n+n+(?:y|i+e)s?|g+o+o+k+s?)(?=$|[^a-z])/;
	var LEET = { "1": "i", "!": "i", "|": "i", "3": "e", "0": "o", "@": "a", "4": "a", "$": "s", "5": "s", "7": "t" };
	P.hasSlur = function (t) {
		var s = String(t || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/\S{60,}/g, " ");   // base64 and other long unbroken strings hold any word by chance
		if (BLOCK.test(s)) return true;
		// look-alike characters: only words that also hold real letters, so hex dumps and numbers are left alone
		s = s.replace(/[a-z0-9!|@$]*[a-z][a-z0-9!|@$]*/g, function (w) { return w.length > 12 ? " " : w.replace(/[1!|30@4$57]/g, function (c) { return LEET[c]; }); });
		return BLOCK.test(s);
	};
	var SPAMMY = /\b(casino|viagra|cialis|porn|xxx|escorts?|payday loans?|betting|slot online|judi|togel|sex cams?|onlyfans leak|crack(?:ed)? download|keygen|free (?:robux|v-?bucks|gift ?cards?)|double your (?:btc|bitcoin|crypto)|seo backlinks?|followers? cheap|buy (?:followers|likes))\b/gi;
	/** "" or why an open paste looks like link spam */
	P.linkSpam = function (title, text) {
		var links = String(text).match(/\bhttps?:\/\/[^\s<>"')\]]+/gi) || [];
		if (/https?:\/\/|\bwww\./i.test(title)) return "the title can't hold a link";
		if (!links.length) return "";
		var chars = links.reduce(function (a, l) { return a + l.length; }, 0), solid = String(text).replace(/\s+/g, "").length || 1;
		var words = (String(title) + " " + text).slice(0, 20000).match(SPAMMY) || [];
		if (words.length >= 2) return "it reads like an advert with links";
		if (links.length >= 5 && chars / solid > 0.6) return "it is almost only links";
		if (links.length > 300) return "it has more than 300 links";
		return "";
	};
	/** things people paste by accident: shown as a warning before an open paste is made */
	P.secrets = function (text) {
		var t = String(text), out = [];
		if (/-----BEGIN (?:[A-Z]+ )*PRIVATE KEY/.test(t)) out.push("a private key");
		if (/\bAKIA[0-9A-Z]{16}\b/.test(t)) out.push("an Amazon access key");
		if (/\b(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{30,}|xox[abprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35})/.test(t)) out.push("an API key");
		if (/\b5[HJK][1-9A-HJ-NP-Za-km-z]{49}\b/.test(t)) out.push("a Hive or Bitcoin private key");
		if (/\b(?:password|passwd|pwd|secret|api_?key|token)\b["']?\s*[:=]\s*["']?[^\s"']{6,}/i.test(t)) out.push("a password or token");
		if (/\b(?:4\d{3}|5[1-5]\d{2})[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}\b/.test(t)) out.push("a card number");
		return out;
	};

	/* ---------- what the server accepts ---------- */
	var B64 = /^[A-Za-z0-9_-]+$/;
	/** check a new / edited paste. b = the request, now = ms. returns {rec} or {error} */
	P.clean = function (b, now) {
		var known = { act: 1, id: 1, key: 1, x: 1, t: 1, l: 1, d: 1, iv: 1, z: 1, kc: 1, s: 1, i: 1, e: 1, b: 1, tm: 1, hp: 1 };
		for (var k in b) if (!known[k]) return { error: "unknown field " + String(k).slice(0, 20) };
		if (!Number.isInteger(b.e) || b.e < now + 60000 || b.e > now + P.MAX_DAYS * 86400000) return { error: "pick when it ends: between a minute and a year from now" };
		if (b.b !== undefined && typeof b.b !== "boolean") return { error: "bad burn setting" };
		var rec = { v: 1, e: b.e, b: b.b ? 1 : 0 };
		if (b.d !== undefined) {
			if (b.x !== undefined || b.t !== undefined || b.l !== undefined) return { error: "a private paste must not carry readable text" };
			if (typeof b.d !== "string" || !B64.test(b.d) || b.d.length < 20) return { error: "bad encrypted text" };
			if (b.d.length > P.MAX_CIPHER) return { error: "too big: " + P.kb(P.MAX_TEXT) + " at most" };
			if (typeof b.iv !== "string" || !B64.test(b.iv) || b.iv.length !== 16) return { error: "bad encryption header" };
			if (!P.HEX_RE.test(String(b.kc || ""))) return { error: "bad link check" };
			rec.d = b.d; rec.iv = b.iv; rec.kc = b.kc; rec.z = b.z ? 1 : 0;
			if (b.s !== undefined) {
				if (typeof b.s !== "string" || !B64.test(b.s) || b.s.length !== 22 || !Number.isInteger(b.i) || b.i < 100000 || b.i > 5000000) return { error: "bad password header" };
				rec.s = b.s; rec.i = b.i;
			}
			return { rec: rec };
		}
		if (typeof b.x !== "string") return { error: "nothing to save" };
		if (b.x.length > P.MAX_TEXT) return { error: "too big: " + P.kb(P.MAX_TEXT) + " at most" };
		var x = P.text(b.x), t = P.title(b.t);
		if (!x.trim()) return { error: "nothing to save" };
		if (P.bytes(x) > P.MAX_TEXT) return { error: "too big: " + P.kb(P.MAX_TEXT) + " at most" };
		if (t.length > P.MAX_TITLE) return { error: "the title is too long (" + P.MAX_TITLE + " characters at most)" };
		if (!P.okLang(b.l)) return { error: "unknown language" };
		if (P.hasSlur(t) || P.hasSlur(x)) return { error: "it contains a slur, which open pastes may not have" };
		var sp = P.linkSpam(t, x); if (sp) return { error: "it looks like spam: " + sp };
		rec.x = x; rec.t = t; rec.l = b.l;
		return { rec: rec };
	};

	/* ---------- encryption in the browser ---------- */
	function sub() { return root.crypto.subtle; }
	function u8(s) { return new TextEncoder().encode(s); }
	P.b64u = function (b) { var s = ""; for (var i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
	P.unb64u = function (s) { var t = atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), o = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) o[i] = t.charCodeAt(i); return o; };
	function rnd(n) { var a = new Uint8Array(n); root.crypto.getRandomValues(a); return a; }
	function pipe(bytes, st) { return new Response(new Blob([bytes]).stream().pipeThrough(st)).arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
	P.newLinkKey = function () { return P.b64u(rnd(32)); };
	P.okLinkKey = function (k) { return typeof k === "string" && /^[A-Za-z0-9_-]{43}$/.test(k); };
	P.linkCheck = function (lk) { return sub().digest("SHA-256", u8("mes-paste-open|" + lk)).then(function (d) { return Array.prototype.map.call(new Uint8Array(d), function (x) { return (x < 16 ? "0" : "") + x.toString(16); }).join("").slice(0, 32); }); };
	/** the first 32 hex characters of a SHA-256: a permanent link's header carries it of linkCheck(), so only a reader can report it */
	P.sha32 = function (s) { return sub().digest("SHA-256", u8(s)).then(function (d) { return Array.prototype.map.call(new Uint8Array(d), function (x) { return (x < 16 ? "0" : "") + x.toString(16); }).join("").slice(0, 32); }); };
	function keyFrom(lk, pass, salt, rounds, use) {
		var link = P.unb64u(lk);
		var pw = pass ? sub().importKey("raw", u8(String(pass).normalize("NFC")), "PBKDF2", false, ["deriveBits"]).then(function (k) { return sub().deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt, iterations: rounds }, k, 256); }) : Promise.resolve(new ArrayBuffer(0));
		return pw.then(function (bits) {
			var all = new Uint8Array(link.length + bits.byteLength); all.set(link); all.set(new Uint8Array(bits), link.length);
			return sub().importKey("raw", all, "HKDF", false, ["deriveKey"]);
		}).then(function (k) { return sub().deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: u8("mes-paste/1") }, k, { name: "AES-GCM", length: 256 }, false, use); });
	}
	var AAD = "mes-paste/1";
	/** {t, x, l} -> {d, iv, z, kc, s?, i?}: what is sent. o = {lk, pass, rounds} */
	P.encrypt = function (doc, o) {
		var raw = u8(JSON.stringify({ t: doc.t, x: doc.x, l: doc.l })), iv = rnd(12), salt = o.pass ? rnd(16) : null, rounds = o.rounds || P.ROUNDS, out = { iv: P.b64u(iv), z: 0 };
		return (typeof CompressionStream === "undefined" ? Promise.resolve(null) : pipe(raw, new CompressionStream("deflate-raw"))).then(function (z) {
			if (z && z.length < raw.length) { raw = z; out.z = 1; }
			return Promise.all([keyFrom(o.lk, o.pass, salt, rounds, ["encrypt"]), P.linkCheck(o.lk)]);
		}).then(function (r) {
			out.kc = r[1]; if (salt) { out.s = P.b64u(salt); out.i = rounds; }
			return sub().encrypt({ name: "AES-GCM", iv: iv, additionalData: u8(AAD) }, r[0], raw);
		}).then(function (c) { out.d = P.b64u(new Uint8Array(c)); return out; });
	};
	/** the reverse; rejects with code "key" when the link or password is wrong */
	P.decrypt = function (r, lk, pass) {
		return keyFrom(lk, r.s ? pass : "", r.s ? P.unb64u(r.s) : null, r.i, ["decrypt"]).then(function (k) {
			return sub().decrypt({ name: "AES-GCM", iv: P.unb64u(r.iv), additionalData: u8(AAD) }, k, P.unb64u(r.d));
		}).then(function (b) { b = new Uint8Array(b); return r.z ? pipe(b, new DecompressionStream("deflate-raw")) : b; }, function () { var e = new Error(r.s ? "That password doesn't open it." : "The key in this link doesn't open it. Is the whole link there?"); e.code = "key"; throw e; })
			.then(function (b) { var j = JSON.parse(new TextDecoder().decode(b)); return { t: P.title(j.t).slice(0, P.MAX_TITLE), x: P.text(j.x || ""), l: P.okLang(j.l) ? j.l : "text" }; });
	};

	/* ---------- permanent links: a paste kept on Hive, read at mes.fm/paste/<number> (2026-12-31) ----------
	   The text is one save of MESHiveStore (custom_json "mes_store", app "paste", name "forever"; main_js/hive-store.js writes and unpacks it):
	   header e:0 = public, e:3 = locked with the key in the link. Its address is the number mes.fm gave it, or the id of its last
	   transaction (40 hex characters), which needs no list of mes.fm. Everything here is pure; the server uses it too. */
	P.HV = { id: "mes_store", app: "paste", name: "forever" };
	P.NUM_RE = /^[1-9]\d{0,8}$/; P.TRX_RE = /^[0-9a-f]{40}$/;
	P.hiveLink = function (ref, lk) { return "https://mes.fm/paste/" + ref + (lk ? "#" + lk : ""); };
	/** {ref, lk} from /paste/123#key or /paste/<transaction>#key */
	P.parseHive = function (href) { var m = /\/paste\/([1-9]\d{0,8}|[0-9a-f]{40})\/?(?:\?[^#]*)?(?:#([A-Za-z0-9_-]{43}))?(?:#.*)?$/.exec(String(href)); return m ? { ref: m[1], lk: m[2] || "" } : null; };
	/** our records in a transaction as [account, json] */
	function records(tx) {
		var out = [];
		(tx && Array.isArray(tx.operations) ? tx.operations : []).forEach(function (op) {
			var b = op && op[0] === "custom_json" && op[1]; if (!b || b.id !== P.HV.id || (b.required_auths || []).length || (b.required_posting_auths || []).length !== 1) return;
			var j; try { j = JSON.parse(b.json); } catch (e) { return; }
			if (j && j.v === 1 && j.a === P.HV.app && j.n === P.HV.name) out.push([b.required_posting_auths[0], j]);
		});
		return out;
	}
	/** the start of a permanent paste in its last transaction: {a account, s save id, c pieces, h header, p earlier transactions} or null */
	P.hiveHead = function (tx) {
		var r = records(tx).filter(function (x) { var j = x[1]; return j.i === 0 && j.h && typeof j.h === "object" && /^[0-9a-f]{4,32}$/.test(j.s) && j.c >= 1 && j.c <= 20 && (j.h.e === 0 || j.h.e === 3); })[0]; if (!r) return null;
		var j = r[1], p = Array.isArray(j.h.p) ? j.h.p : []; if (p.length > 3 || !p.every(function (t) { return P.TRX_RE.test(t); })) return null;
		return { a: r[0], s: j.s, c: j.c, h: j.h, p: p };
	};
	/** all its transactions -> what MESHiveStore.unpack() reads */
	P.hiveEntry = function (head, txs) {
		var parts = {}; txs.forEach(function (tx) { records(tx).forEach(function (r) { var j = r[1]; if (r[0] === head.a && j.s === head.s && j.c === head.c && j.i >= 0 && j.i < head.c && typeof j.d === "string" && parts[j.i] === undefined) parts[j.i] = j.d; }); });
		var pay = "", n = 0; for (var i = 0; i < head.c; i++) if (parts[i] !== undefined) { pay += parts[i]; n++; }
		return { app: P.HV.app, name: P.HV.name, s: head.s, header: head.h, complete: n === head.c, payload: n === head.c ? pay : "" };
	};
	/** did the account that saved it sign a "take it down" in this transaction? */
	P.hiveGone = function (tx, account, s) { return records(tx).some(function (r) { return r[0] === account && r[1].x === s; }); };
	/** what was saved -> {t, x, l}, cleaned */
	P.hiveDoc = function (j) { j = j && typeof j === "object" ? j : {}; return { t: P.title(typeof j.t === "string" ? j.t : "").slice(0, P.MAX_TITLE), x: P.text(typeof j.x === "string" ? j.x : ""), l: P.okLang(j.l) ? j.l : "text" }; };
	/** why a public one gets no page here, or "" */
	P.hiveBad = function (d) {
		if (!d.x.trim()) return "there is no text in it";
		if (P.bytes(d.x) > P.MAX_TEXT) return "too big: " + P.kb(P.MAX_TEXT) + " at most";
		if (P.hasSlur(d.t) || P.hasSlur(d.x)) return "it contains a slur, which public pastes may not have";
		var sp = P.linkSpam(d.t, d.x); return sp ? "it looks like spam: " + sp : "";
	};

	/* ---------- a public Hive post whose rewards are burned ---------- */
	P.fence = function (x) { var m = x.match(/`{3,}/g) || [], n = 3; m.forEach(function (s) { n = Math.max(n, s.length + 1); }); return "`".repeat(n); };
	P.permlink = function (title, now, r) {
		var s = P.title(title).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
		return (s ? s + "-" : "paste-") + now.toString(36) + r;
	};
	P.hiveBody = function (doc) {
		var x = doc.x.replace(/\s+$/, ""), f;
		if (doc.l !== "markdown") { f = P.fence(x); x = doc.l === "text" && P.isProse(x) ? x : f + (doc.l === "text" ? "" : doc.l) + "\n" + x + "\n" + f; }
		return x + "\n\n---\nPosted with [MES Paste](https://mes.fm/paste). All rewards of this post are burned (sent to @null).";
	};
	/** the two operations: the post, and its options with 100% of the author reward going to @null */
	P.hiveOps = function (author, doc, permlink) {
		return [["comment", { parent_author: "", parent_permlink: "mespaste", author: author, permlink: permlink, title: P.title(doc.t) || "Untitled paste", body: P.hiveBody(doc),
			json_metadata: JSON.stringify({ app: "mes.fm/1", format: "markdown", tags: ["mespaste", "paste"].concat(doc.l === "text" || doc.l === "markdown" ? [] : ["code"]), mespaste: { v: 1, lang: doc.l } }) }],
		["comment_options", { author: author, permlink: permlink, max_accepted_payout: "1000000.000 HBD", percent_hbd: 10000, allow_votes: true, allow_curation_rewards: true, extensions: [[0, { beneficiaries: [{ account: "null", weight: 10000 }] }]] }]];
	};

	/** where a Hive post can be read: [site, address]; at = author/permlink */
	P.hiveSites = function (at) { return [["PeakD", "peakd.com"], ["InLeo", "inleo.io"], ["Ecency", "ecency.com"], ["Hive.blog", "hive.blog"]].map(function (s) { return [s[0], "https://" + s[1] + "/@" + at]; }); };

	/* ---------- small helpers ---------- */
	/** ordinary sentences rather than code or columns: exported and posted as paragraphs instead of fixed-width lines */
	P.isProse = function (x) {
		var ls = String(x).split("\n").filter(function (l) { return l.trim(); }).slice(0, 400); if (!ls.length) return true;
		var odd = ls.filter(function (l) { return /\t|\S {3,}\S|^ {2,}\S|[{};]\s*$|^\s*(?:#include|import |from |def |function |const |var |let |<\/?[a-z])/.test(l); }).length;
		return odd / ls.length < 0.12;
	};
	/** first and last line that differ between two arrays: only those are drawn again while typing. {from, oldTo, newTo} */
	P.lineDiff = function (a, b) {
		var i = 0, n = Math.min(a.length, b.length), x = a.length, y = b.length;
		while (i < n && a[i] === b[i]) i++;
		while (x > i && y > i && a[x - 1] === b[y - 1]) { x--; y--; }
		return { from: i, oldTo: x, newTo: y };
	};
	P.stats = function (x) { var w = x.match(/\S+/g); return { lines: x ? x.split("\n").length : 0, words: w ? w.length : 0, chars: x.length, bytes: P.bytes(x) }; };
	/** {id, lk} from an address such as /pb/abcd2345#key */
	P.parseLink = function (href) { var m = /\/pb\/([a-z0-9]{8})(?:[/?][^#]*)?(?:#([A-Za-z0-9_-]{43}))?/.exec(String(href)); return m ? { id: m[1], lk: m[2] || "" } : null; };
	P.link = function (id, lk) { return "https://mes.fm/pb/" + id + (lk ? "#" + lk : ""); };

	/* ---------- My pastes (tiles, folders, order): only in the visitor's browser ---------- */
	/** the first lines for a tile */
	P.snip = function (x) { return String(x || "").replace(/^\s*\n/, "").replace(/\t/g, "  ").split("\n").slice(0, 9).map(function (l) { return l.slice(0, 90); }).join("\n").slice(0, 420).replace(/\s+$/, ""); };
	P.firstLine = function (x) { return P.title((String(x || "").match(/[^\s#/*<>-][^\n]*/) || [""])[0]).slice(0, 60); };
	P.folderName = function (s) { return P.title(s).replace(/^[*+]+/, "").trim().slice(0, 40); };
	/** a colour per language that stays the same */
	P.hue = function (l) { if (!l || l === "text") return 14; var h = 7; for (var i = 0; i < l.length; i++) h = (h * 31 + l.charCodeAt(i)) >>> 0; return h % 24 * 15; };
	/** [[folder, how many]] A-Z */
	P.folders = function (list) { var c = {}; list.forEach(function (m) { if (m.g) c["$" + m.g] = (c["$" + m.g] || 0) + 1; }); return Object.keys(c).map(function (k) { return [k.slice(1), c[k]]; }).sort(function (a, b) { return a[0].localeCompare(b[0], undefined, { sensitivity: "base", numeric: true }); }); };
	/** what the shelf shows. o = {q words, g folder or "*pin", sort new|end|name|big|lang}; pinned ones first */
	P.shelf = function (list, o) {
		o = o || {}; var w = String(o.q || "").toLowerCase().split(/\s+/).filter(Boolean);
		var name = function (a, b) { return String(a.t || "Untitled").localeCompare(String(b.t || "Untitled"), undefined, { sensitivity: "base", numeric: true }); };
		var by = { end: function (a, b) { return (a.e || Infinity) - (b.e || Infinity) || 0; }, name: name, big: function (a, b) { return (b.n || 0) - (a.n || 0); }, lang: function (a, b) { return P.langName(a.l).localeCompare(P.langName(b.l)) || name(a, b); } }[o.sort];
		return list.filter(function (m) {
			if (o.g === "*pin" ? !m.pin : o.g && m.g !== o.g) return false;
			var hay = ((m.t || "untitled") + " " + P.langName(m.l) + " " + (m.g || "") + " " + (m.s || "")).toLowerCase(); return w.every(function (x) { return hay.indexOf(x) >= 0; });
		}).sort(function (a, b) { return (b.pin || 0) - (a.pin || 0) || (by ? by(a, b) : 0) || (b.c || 0) - (a.c || 0); });
	};
	/* [button, title, language, text]: tiles on an empty page */
	P.STARTERS = [
		["To-do list", "To do", "markdown", "- [ ] First thing\n- [ ] Second thing\n- [ ] \n"],
		["Meeting notes", "Meeting notes", "markdown", "# Meeting notes\n\n**Who:** \n**About:** \n\n## Decided\n- \n\n## Next steps\n- "],
		["Bug report", "Bug report", "markdown", "## What happened\n\n\n## What should happen\n\n\n## How to see it\n1. \n2. \n\n## Device and version\n"],
		["JSON", "", "json", "{\n  \"name\": \"example\",\n  \"items\": [1, 2, 3],\n  \"on\": true\n}\n"]
	];

	root.MESPaste = P;
	if (typeof module !== "undefined" && module.exports) module.exports = P;
})(typeof window !== "undefined" ? window : globalThis);
