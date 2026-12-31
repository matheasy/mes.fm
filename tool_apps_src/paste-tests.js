// node tool_apps_src/paste-tests.js -- MES Paste: rules, encryption, Hive operations (paste/lib.js) and mes.fm/api/paste.js on a fake Redis
process.env.UPSTASH_REDIS_REST_URL = "http://redis.test"; process.env.UPSTASH_REDIS_REST_TOKEN = "t";
const fs = require("fs"), path = require("path");
const store = new Map(), exp = new Map();
let down = false, hiveDown = false, asked = 0; const chain = {};
global.fetch = async (url, opts) => {
  if (down) throw new Error("down");
  if (!/redis\.test/.test(url)) { const q = JSON.parse(opts.body); asked++; if (hiveDown) throw new Error("hive"); if (/get_block_header/.test(q.method)) return { json: async () => ({ result: { timestamp: "2026-12-31T00:00:00" } }) }; const t = chain[q.params[0]]; return { json: async () => t ? { result: t } : { error: { message: "Assert Exception:false: Unknown Transaction " + q.params[0] } } }; }
  const Z = (k) => { if (!store.has(k)) store.set(k, new Map()); return store.get(k); };
  const out = JSON.parse(opts.body).map((c) => {
    const [op, k, a, b] = c;
    switch (op) {
      case "SET": if (c.includes("NX") && store.has(k)) return { result: null }; if (c.includes("XX") && !store.has(k)) return { result: null }; store.set(k, a); if (c.includes("EXAT")) exp.set(k, c[c.indexOf("EXAT") + 1]); else exp.delete(k); return { result: "OK" };
      case "GET": return { result: store.has(k) ? store.get(k) : null };
      case "GETDEL": { const v = store.has(k) ? store.get(k) : null; store.delete(k); return { result: v }; }
      case "INCR": case "INCRBY": case "DECRBY": { const v = (Number(store.get(k)) || 0) + (op === "INCR" ? 1 : op === "INCRBY" ? Number(a) : -Number(a)); store.set(k, String(v)); return { result: v }; }
      case "EXPIRE": case "EXPIREAT": exp.set(k, a); return { result: store.has(k) ? 1 : 0 };
      case "HSETNX": { const h = Z(k); if (h.has(a)) return { result: 0 }; h.set(a, String(b)); return { result: 1 }; }
      case "HINCRBY": { const h = Z(k), v = (Number(h.get(a)) || 0) + Number(b); h.set(a, String(v)); return { result: v }; }
      case "HGETALL": { const r = []; if (store.get(k)) for (const [x, y] of store.get(k)) r.push(x, y); return { result: r }; }
      case "HLEN": return { result: store.get(k) ? store.get(k).size : 0 };
      case "ZADD": Z(k).set(b, Number(a)); return { result: 1 };
      case "ZINCRBY": { const z = Z(k), v = (z.get(b) || 0) + Number(a); z.set(b, v); return { result: String(v) }; }
      case "ZREM": return { result: store.get(k) && store.get(k).delete(a) ? 1 : 0 };
      case "ZRANGEBYSCORE": return { result: [...(store.get(k) || [])].filter((e) => e[1] >= a && e[1] <= b).map((e) => e[0]).slice(0, 200) };
      case "ZREVRANGE": { const r = []; [...(store.get(k) || [])].sort((x, y) => y[1] - x[1]).forEach((e) => r.push(e[0], String(e[1]))); return { result: r }; }
      case "DEL": { let n = 0; c.slice(1).forEach((x) => { if (store.delete(x)) n++; }); return { result: n }; }
      default: throw new Error("fake redis: " + op);
    }
  });
  return { json: async () => out };
};
const P = require("./paste/lib.js"), h = require("../mes.fm/api/paste.js");
let n = 0, f = 0;
function eq(a, b, m) { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { f++; console.log("FAIL", m, JSON.stringify(a), "!=", JSON.stringify(b)); } }
const ok = (v, m) => eq(!!v, true, m);
let ip = 1;
async function call(method, o) {
  const res = { code: 200, headers: {}, body: null, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(x) { this.body = x; return this; }, send(x) { this.body = x; return this; }, end() { return this; } };
  await h({ method, query: o.query || {}, body: o.body, headers: Object.assign({ "x-forwarded-for": "10." + (ip >> 8) + ".0." + (ip++ % 256), "content-type": "application/json" }, o.headers || {}) }, res); return res;
}
const post = (body, headers) => call("POST", { body, headers });
const DAY = 86400000, soon = () => Date.now() + 7 * DAY;
const NEW = (o) => Object.assign({ act: "new", tm: 5000, x: "print('hi')\n", t: "Hello", l: "python", e: soon(), b: false }, o);
const used = () => Number(store.get("paste:total") || 0);

(async () => {
  eq(fs.readFileSync(path.join(__dirname, "paste/lib.js"), "utf8"), fs.readFileSync(path.join(__dirname, "../mes.fm/api/_paste-lib.js"), "utf8"), "the server's copy of lib.js is the same file");

  // ---- pure rules
  eq(P.text("a\r\nb\rc\u0000\u202Ed\te"), "a\nb\ncd\te", "line ends, control characters and direction overrides"); eq(P.title("  a\n b\u200b "), "a b", "title");
  eq(P.bytes("aé€😀"), Buffer.byteLength("aé€😀"), "utf-8 bytes");
  eq([P.langOf("a.py"), P.langOf("x/Dockerfile"), P.langOf("a.YML"), P.langOf("a.zzz"), P.langOf("a.html")], ["python", "dockerfile", "yaml", "", "xml"], "language from a file name");
  eq([P.fileName("a/b: c", "python"), P.fileName("", "text"), P.fileName("run.py", "python"), P.fileName("run.py", "python", "pdf"), P.fileName("v1.2 notes", "text", "docx")], ["a-b- c.py", "paste.txt", "run.py", "run.pdf", "v1.2 notes.docx"], "file names");
  const H = require("../mes.fm/paste/js/hljs.js"); eq(P.LANGS.filter((l) => l[0] !== "text" && !H.getLanguage(l[0])).map((l) => l[0]), [], "every language is in the highlighter");
  ok(P.hasSlur("you n1gger"), "slur with look-alikes"); ok(P.hasSlur("KIKES!"), "slur");
  eq(["en retard demain", "a spicy snack", "0x4a11 5p1c3", "Nigeria and Niger", "damn, this is shit", "f4660 1337 deadbeef", "raccoon"].filter(P.hasSlur), [], "ordinary words, swearing and hex pass");
  { let hit = 0; for (let i = 0; i < 40; i++) if (P.hasSlur("data:" + require("crypto").randomBytes(350000).toString("base64"))) hit++; eq(hit, 0, "random base64 is never a slur"); }
  ok(P.linkSpam("", "https://a.com/1 https://a.com/2 https://a.com/3 https://a.com/4 https://a.com/5"), "only links"); ok(P.linkSpam("", "Best casino betting https://x.co"), "advert"); ok(P.linkSpam("see https://x.co", "hi"), "link in the title");
  eq([P.linkSpam("", "Look at https://mes.fm/paste for the notes."), P.linkSpam("", "casino night photos"), P.linkSpam("", "a ".repeat(400) + "https://a.co https://b.co https://c.co https://d.co https://e.co")], ["", "", ""], "ordinary links pass");
  eq(P.secrets("-----BEGIN RSA PRIVATE KEY-----"), ["a private key"], "private key"); eq(P.secrets("password = hunter22"), ["a password or token"], "password"); eq(P.secrets("The password policy is long."), [], "talking about passwords");
  eq(P.lineDiff(["a", "b", "c"], ["a", "x", "y", "c"]), { from: 1, oldTo: 2, newTo: 3 }, "line diff"); eq(P.lineDiff(["a", "a"], ["a", "a", "a"]), { from: 2, oldTo: 2, newTo: 3 }, "line diff with repeats");
  ok(P.isProse("Dear Ann,\n\nthis is a letter.\nBye"), "prose"); ok(!P.isProse("for (;;) {\n    go();\n}"), "code is not prose");
  const lk = P.newLinkKey(); ok(P.okLinkKey(lk), "link key"); eq(P.parseLink(P.link("abcd2345", lk)), { id: "abcd2345", lk }, "link round trip"); eq(P.parseLink("https://mes.fm/pb/abcd2345/raw"), { id: "abcd2345", lk: "" }, "raw address"); eq(P.parseLink("https://mes.fm/p/abcd2345"), null, "a party link is not a paste");

  // ---- encryption
  const doc = { t: "Sécret 😀", x: "line 1\n" + "same words again ".repeat(300), l: "markdown" };
  let c = await P.encrypt(doc, { lk }); eq(await P.decrypt(c, lk), doc, "private round trip"); ok(c.z === 1 && c.d.length < doc.x.length, "packed first"); ok(!c.s, "no password header");
  ok(!JSON.stringify(c).includes(lk), "the link key is not sent");
  eq((await P.encrypt(doc, { lk })).d === c.d, false, "every save uses a fresh nonce");
  eq(await P.decrypt(c, P.newLinkKey()).catch((e) => e.code), "key", "wrong link key"); eq(await P.decrypt(Object.assign({}, c, { d: c.d.slice(0, -4) + "AAAA" }), lk).catch((e) => e.code), "key", "changed text is refused");
  const cp = await P.encrypt(doc, { lk, pass: "pä55", rounds: 100000 }); eq(await P.decrypt(cp, lk, "pä55"), doc, "password round trip"); eq(await P.decrypt(cp, lk, "nope").catch((e) => e.code), "key", "wrong password"); eq(await P.decrypt(cp, P.newLinkKey(), "pä55").catch((e) => e.code), "key", "password without the link");

  // ---- Hive post
  const ops = P.hiveOps("mes", { t: "My code", x: "a ``` b\n```js\n", l: "javascript" }, P.permlink("My code: é!", 1766275200000, "abc"));
  eq(ops.map((o) => o[0]), ["comment", "comment_options"], "two operations"); eq(ops[1][1].extensions, [[0, { beneficiaries: [{ account: "null", weight: 10000 }] }]], "all rewards burned"); eq(ops[0][1].permlink, ops[1][1].permlink, "same post"); ok(/^[a-z0-9-]+$/.test(ops[0][1].permlink), "permlink characters");
  ok(ops[0][1].body.startsWith("````javascript\n"), "fence longer than any inside"); ok(P.hiveBody({ x: "Just words.", l: "text" }).startsWith("Just words.\n"), "prose posted as prose");

  // ---- permanent links on Hive
  const HS = require("../mes.fm/main_js/hive-store.js"), T40 = () => require("crypto").randomBytes(20).toString("hex");
  let noId = false; const W = globalThis; W.MESHive = { user: () => ({ name: "ann" }), memoOk: () => false,
    keychain: async () => ({ requestBroadcast: (u, ops, k, cb) => { const t = T40(); chain[t] = { transaction_id: t, block_num: 7, operations: JSON.parse(JSON.stringify(ops)) }; last1 = t; cb({ success: true, result: noId ? {} : { id: t } }); } }),
    call: async () => Object.values(chain).flatMap((t) => t.operations.map((o, i) => [i, { op: o, trx_id: t.transaction_id, block: 7, timestamp: "2026-12-31T00:00:00" }])) };
  let last1 = "";
  const keep = async (d, k) => HS.save("paste", P.HV.name, Object.assign({ v: 1 }, d), { encrypt: !!k, linkKey: k, chain: true, head: k ? { kh: await P.sha32(await P.linkCheck(k)) } : {} });
  const readBack = async (trx, k) => { const h1 = P.hiveHead(chain[trx]); return P.hiveDoc(await HS.unpack(P.hiveEntry(h1, h1.p.map((t) => chain[t]).concat(chain[trx])), { linkKey: k })); };
  const pubDoc = { t: "Forever", x: "kept é😀 " + "again ".repeat(50), l: "text" }, big1 = { t: "", x: require("crypto").randomBytes(60000).toString("base64"), l: "text" };
  let s1 = await keep(pubDoc); eq(s1.trx, last1, "transaction id returned"); eq(await readBack(s1.trx), pubDoc, "public round trip"); ok(!("p" in P.hiveHead(chain[s1.trx]).h), "one transaction lists no others");
  let s2 = await keep(big1); eq([s2.txs > 1, P.hiveHead(chain[s2.trx]).p.length], [true, s2.txs - 1], "a big one lists its earlier transactions"); eq(await readBack(s2.trx), big1, "big round trip");
  Object.values(chain).forEach((t) => t.operations.forEach((o) => ok(Buffer.byteLength(o[1].json) <= 8192, "within Hive's limit")));
  noId = true; eq((await keep(pubDoc)).trx, last1, "a wallet that tells no id: found in the history"); noId = false;
  let s3 = await keep(doc, lk); eq(await readBack(s3.trx, lk), doc, "link only round trip"); ok(!JSON.stringify(chain[s3.trx]).includes(lk) && !JSON.stringify(chain[s3.trx]).includes(await P.linkCheck(lk)), "neither the key nor its check is on the chain");
  eq([await readBack(s3.trx, P.newLinkKey()).catch((e) => e.code), await readBack(s3.trx).catch((e) => e.code)], ["key", "nolink"], "wrong key, no key");
  eq([P.parseHive(P.hiveLink(123, lk)), P.parseHive("/paste/" + s1.trx), P.parseHive("/paste/0"), P.parseHive("/paste/js"), P.parseHive("/paste")], [{ ref: "123", lk }, { ref: s1.trx, lk: "" }, null, null, null], "addresses");
  let q1 = await post({ act: "hnew", trx: s1.trx }); eq([q1.code, q1.body.n, q1.body.a, q1.body.k, q1.body.c], [200, 1, "ann", 0, Date.UTC(2026, 11, 31)], "first number"); eq((await post({ act: "hnew", trx: s1.trx })).body.n, 1, "asking again gives the same number");
  eq((await Promise.all([1, 2, 3].map(() => post({ act: "hnew", trx: s2.trx })))).filter((x) => x.code === 200).every((x) => x.body.n === 2), true, "at once: one number"); q1 = await post({ act: "hnew", trx: s3.trx }); eq([q1.body.n, q1.body.k], [3, 1], "numbers count up without gaps");
  eq([(await post({ act: "hget", id: "3" })).body.trx, (await post({ act: "hget", id: s3.trx })).body.n, (await post({ act: "hget", id: "99" })).code, (await post({ act: "hget", id: "paste" })).code], [s3.trx, 3, 404, 404], "looked up by number or transaction");
  eq([(await post({ act: "hnew", trx: T40() })).code, (await post({ act: "hnew", trx: "x" })).code], [425, 400], "not on the chain yet, nonsense");
  const slur = await keep({ t: "", x: "kikes", l: "text" }); eq((await post({ act: "hnew", trx: slur.trx })).code, 400, "public slur gets no number");
  const bad1 = T40(); chain[bad1] = JSON.parse(JSON.stringify(chain[s2.trx])); chain[bad1].operations.forEach((o) => { const j = JSON.parse(o[1].json); if (j.h) { delete j.h.p; o[1].json = JSON.stringify(j); } }); eq((await post({ act: "hnew", trx: bad1 })).code, 400, "a part is missing");
  const oth = T40(); chain[oth] = { operations: [["custom_json", { id: "other", required_auths: [], required_posting_auths: ["ann"], json: "{}" }]] }; eq((await post({ act: "hnew", trx: oth })).code, 400, "some other transaction");
  const bomb = T40(), zb = require("zlib").deflateRawSync(Buffer.alloc(6 * 1048576, 32)).toString("base64"); chain[bomb] = { operations: [HS.customJson("ann", JSON.stringify({ v: 1, a: "paste", n: "forever", s: "abcdef", i: 0, c: 1, d: zb, h: { e: 0, z: "d" } }))] }; eq((await post({ act: "hnew", trx: bomb })).code, 400, "a packed bomb is refused");
  hiveDown = true; eq([(await post({ act: "hnew", trx: T40() })).code, (await post({ act: "hget", id: "1" })).code], [502, 200], "Hive down"); hiveDown = false;
  const rv = (i) => String(i).repeat(32).slice(0, 32); eq((await post({ act: "report", id: "h:3", vid: rv(1), r: "spam" })).code, 403, "a locked one is reported by its readers only");
  for (let i = 1; i < 4; i++) q1 = await post({ act: "report", id: "h:3", vid: rv(i), r: "spam", kc: await P.linkCheck(lk) }); eq([q1.body.hidden, (await post({ act: "hget", id: "3" })).code, (await post({ act: "hget", id: s3.trx })).code, (await post({ act: "hnew", trx: s3.trx })).code], [true, 410, 410, 410], "reports hide it under both addresses");
  process.env.PASTE_ADMIN_KEY = "k".repeat(40); const ad = process.env.PASTE_ADMIN_KEY; q1 = await post({ act: "reported", admin: ad }); eq([q1.body.pastes.length, q1.body.pastes[0].id, q1.body.pastes[0].link], [1, "h:3", true], "in the review list");
  await post({ act: "mod", id: "h:3", admin: ad, do: "ok" }); eq((await post({ act: "hget", id: "3" })).code, 200, "kept"); await post({ act: "mod", id: "h:3", admin: ad, do: "del" }); eq([(await post({ act: "hnew", trx: s3.trx })).code, (await post({ act: "reported", admin: ad })).body.pastes.length], [410, 0], "deleted = hidden for good, no new number"); delete process.env.PASTE_ADMIN_KEY;
  const gone = (who, s) => { const t = T40(); chain[t] = { operations: [HS.customJson(who, HS.tombstone("paste", "forever", s))] }; return t; };
  eq([(await post({ act: "hgone", id: s1.trx, trx: gone("eve", s1.saveId) })).code, (await post({ act: "hgone", id: "1", trx: gone("ann", "abcdef") })).code, (await post({ act: "hget", id: "1" })).code], [403, 403, 200], "only its owner, only that one");
  eq([(await post({ act: "hgone", id: s1.trx, trx: gone("ann", s1.saveId) })).code, (await post({ act: "hget", id: "1" })).code], [200, 410], "taken down by its owner"); eq([exp.get("paste:h:2"), exp.get("paste:hx:" + s2.trx)], [undefined, undefined], "no end date");

  eq(P.hiveSites("ann/my-post").map((s) => s[1]), ["https://peakd.com/@ann/my-post", "https://inleo.io/@ann/my-post", "https://ecency.com/@ann/my-post", "https://hive.blog/@ann/my-post"], "links to a post");

  // ---- the server: open pastes
  let r = await post(NEW()); eq(r.code, 200, "new"); const id = r.body.id, key = r.body.key;
  ok(P.ID_RE.test(id) && P.HEX_RE.test(key), "id and key"); ok(!store.get("paste:" + id).includes(key), "only a hash of the key is stored"); eq(exp.get("paste:" + id), Math.ceil(JSON.parse(store.get("paste:" + id)).e / 1000), "expiry set in the store");
  ok(used() > 0, "space counted"); eq(r.headers["Cache-Control"], "no-store", "never cached"); eq(r.headers["X-Robots-Tag"], "noindex, nofollow", "noindex");
  r = await post({ act: "get", id }); eq([r.body.p.x, r.body.p.t, r.body.p.l], ["print('hi')\n", "Hello", "python"], "read"); ok(!("h" in r.body.p) && !("n" in r.body.p), "no internals");
  r = await post({ act: "get", id, key }); eq([r.body.p.mine, r.body.p.views], [true, 1], "the maker sees the count and is not counted");
  eq((await post({ act: "save", id, key: "0".repeat(32), x: "z", t: "", l: "text", e: soon() })).code, 403, "edit with a wrong key"); eq((await post({ act: "del", id, key: "0".repeat(32) })).code, 403, "delete with a wrong key");
  r = await post({ act: "save", id, key, x: "new text " + "abc ".repeat(500), t: "T2", l: "text", e: soon(), b: false }); eq(r.code, 200, "edit"); r = await post({ act: "get", id }); eq(r.body.p.t, "T2", "edited"); ok(r.body.p.u, "edit time"); eq(r.body.p.x.length, 2009, "long text unpacked");
  const row = JSON.parse(store.get("paste:" + id)); ok(row.xz && !row.x, "stored deflated"); eq(used(), row.n, "space follows an edit"); eq([...store.get("paste:all").keys()], [id + "|" + row.n], "one entry in the space list");
  // refused
  for (const [o, m] of [[{ x: "" }, "empty"], [{ x: 5 }, "not text"], [{ e: Date.now() + 400 * DAY }, "over a year"], [{ e: undefined }, "no end date"], [{ e: 0 }, "past"], [{ l: "klingon" }, "language"], [{ t: "x".repeat(121) }, "long title"], [{ x: "é".repeat(300000) }, "too many bytes"], [{ zz: 1 }, "unknown field"], [{ x: "kikes" }, "slur"], [{ x: "casino porn https://x.co" }, "spam"], [{ tm: 10 }, "too fast"], [{ b: 1 }, "bad burn"], [{ d: "AAAA".repeat(9), iv: "A".repeat(16), kc: "a".repeat(32) }, "text and ciphertext together"]]) eq((await post(NEW(o))).code, 400, "refused: " + m);
  eq((await post(NEW({ hp: "bot" }))).body, { ok: true }, "honeypot"); eq((await call("POST", { body: NEW(), headers: { "content-type": "text/plain" } })).code, 415, "json only"); eq((await call("PUT", {})).code, 405, "method"); eq((await call("GET", { query: { id } })).code, 405, "no JSON over GET");
  process.env.VERCEL_ENV = "production"; eq((await post(NEW())).code, 403, "no origin"); eq((await post(NEW(), { origin: "https://evil.test" })).code, 403, "other site"); eq((await post({ act: "get", id }, { origin: "https://mes.fm" })).code, 200, "own origin"); delete process.env.VERCEL_ENV;
  // raw
  const R = (i, hd) => call("GET", { query: { raw: "1", id: i }, headers: hd || { "sec-fetch-dest": "document" } });
  r = await R(id); eq([r.code, r.headers["Content-Type"]], [200, "text/plain; charset=utf-8"], "raw"); ok(/sandbox/.test(r.headers["Content-Security-Policy"]) && r.headers["X-Content-Type-Options"] === "nosniff", "raw can't run");
  eq([(await R(id, { "sec-fetch-dest": "script" })).code, (await R(id, { accept: "*/*" })).code, (await R(id, { accept: "text/html,*/*" })).code, (await R("zzzzzzzz")).code], [403, 403, 200, 404], "raw only for a browser window");
  // delete gives the space back
  eq((await post({ act: "del", id, key })).code, 200, "delete"); eq([(await post({ act: "get", id })).code, used(), store.get("paste:all").size], [404, 0, 0], "gone, space back");

  // ---- burn after reading
  r = await post(NEW({ b: true })); const bid = r.body.id, bk = r.body.key;
  r = await post({ act: "get", id: bid }); eq([r.body.burn, r.body.p], [true, undefined], "asks first"); eq((await R(bid)).code, 403, "no raw"); ok((await post({ act: "get", id: bid, key: bk })).body.p.x, "the maker can look without burning");
  const two = await Promise.all([post({ act: "get", id: bid, open: true }), post({ act: "get", id: bid, open: true })]); eq(two.map((x) => x.code).sort(), [200, 404], "only one reader"); eq([(await post({ act: "get", id: bid })).code, used()], [404, 0], "gone");
  eq((await post({ act: "save", id: bid, key: bk, x: "z", t: "", l: "text", e: soon() })).code, 404, "an edit does not bring it back");

  // ---- private
  const enc = (o) => Object.assign({ act: "new", tm: 5000, e: soon(), b: false }, c, o);
  r = await post(enc({ b: true })); eq(r.code, 200, "private paste"); const pid = r.body.id, pk = r.body.key; ok(!store.get("paste:" + pid).includes("same words"), "no readable text stored");
  r = await post({ act: "get", id: pid }); eq([r.code, r.body.needKey], [403, true], "the id alone is not enough"); eq((await post({ act: "get", id: pid, open: true, kc: "0".repeat(32) })).code, 403, "a wrong key can't burn it"); eq((await post({ act: "report", id: pid, vid: "a".repeat(32), r: "spam" })).code, 403, "nor report it");
  r = await post({ act: "get", id: pid, open: true, kc: await P.linkCheck(lk) }); eq(await P.decrypt(r.body.p, lk), doc, "opened with the link");
  eq([enc({ iv: "x" }), enc({ kc: "" }), enc({ d: "%%%%%%%%%%%%%%%%%%%%%%%" }), enc({ d: "A".repeat(700001) }), enc({ s: "A".repeat(22), i: 5 })].length, 5, "cases");
  for (const o of [{ iv: "x" }, { kc: "" }, { d: "%".repeat(24) }, { d: "A".repeat(700001) }, { s: "A".repeat(22), i: 5 }]) eq((await post(enc(o))).code, 400, "bad private: " + Object.keys(o));
  r = await post(NEW()); eq((await post(Object.assign({ act: "save", id: r.body.id, key: r.body.key, e: soon(), b: false }, c))).code, 200, "open turned private"); ok(!JSON.parse(store.get("paste:" + r.body.id)).t, "old title gone"); await post({ act: "del", id: r.body.id, key: r.body.key });

  // ---- reports
  r = await post(NEW({ t: "Bad" })); const q = r.body.id, qk = r.body.key, vid = (i) => String(i).repeat(32).slice(0, 32);
  eq((await post({ act: "report", id: q, vid: vid(1), r: "nope" })).code, 400, "reason needed");
  const same = { "x-forwarded-for": "9.9.9.9" }; for (let i = 1; i < 5; i++) r = await post({ act: "report", id: q, vid: vid(i), r: "spam" }, same); eq(r.body.hidden, false, "one network can't hide a paste");
  eq((await post({ act: "report", id: q, vid: vid(1), r: "spam" })).body.again, true, "one report a browser");
  await post({ act: "report", id: q, vid: vid(6), r: "hate" }); r = await post({ act: "report", id: q, vid: vid(7), r: "malware" }); eq(r.body.hidden, true, "three networks hide it");
  eq([(await post({ act: "get", id: q })).code, (await R(q)).code, (await post({ act: "save", id: q, key: qk, x: "z", t: "", l: "text", e: soon() })).code, (await post({ act: "get", id: q, key: qk })).body.p.hidden], [410, 410, 410, true], "hidden for everyone but its maker");
  // review
  eq((await post({ act: "reported", admin: "" })).code, 403, "no key set: closed"); process.env.PASTE_ADMIN_KEY = "k".repeat(40); const admin = process.env.PASTE_ADMIN_KEY;
  eq((await post({ act: "reported", admin: "x".repeat(40) })).code, 403, "wrong review key"); r = await post({ act: "reported", admin }); eq([r.body.pastes.length, r.body.pastes[0].reports, r.body.pastes[0].why.spam, r.body.pastes[0].hidden], [1, 6, 4, true], "queue");
  eq((await post({ act: "mod", id: q, do: "ok" })).code, 403, "mod needs the key"); await post({ act: "mod", id: q, admin, do: "ok" }); eq([(await post({ act: "get", id: q })).code, (await post({ act: "reported", admin })).body.pastes.length], [200, 0], "kept");
  await post({ act: "mod", id: q, admin, do: "hide" }); eq((await post({ act: "get", id: q })).code, 410, "hidden by hand"); await post({ act: "mod", id: q, admin, do: "del" }); eq([(await post({ act: "get", id: q, key: qk })).code, used()], [404, 0], "deleted by the reviewer");

  // ---- limits
  const one = { "x-forwarded-for": "7.7.7.7" }; let last; for (let i = 0; i <= h._t.LIM.n; i++) last = await post(NEW(), one); eq(last.code, 429, "pastes per network and hour");
  const big = { "x-forwarded-for": "7.7.7.8" }, noise = () => require("crypto").randomBytes(360000).toString("base64"); let codes = []; for (let i = 0; i < 14; i++) codes.push((await post(NEW({ x: noise(), l: "text" }), big)).code); ok(codes[0] === 200 && codes[13] === 429, "bytes a day per network");
  process.env.PASTE_MAX_MB = "1"; eq((await post(NEW())).code, 507, "storage cap"); const all = store.get("paste:all"); for (const k of all.keys()) all.set(k, 1); eq((await post(NEW())).code, 200, "expired pastes give their space back"); eq(all.size, 1, "space list swept"); delete process.env.PASTE_MAX_MB;
  const keys = [...store.keys()].filter((k) => !k.startsWith("paste:")); eq(keys, [], "every key starts with paste:");
  ok(![...store.keys()].some((k) => /7\.7\.7/.test(k)), "no plain IP address in a key");
  down = true; r = await post(NEW()); eq(r.code, 502, "storage down"); down = false;

  // ---- the statistics script never sends an id
  const src = fs.readFileSync(path.join(__dirname, "../mes.fm/main_js/track.js"), "utf8");
  function sent(p, search, ref) {
    let got = ""; const w = { URLSearchParams, navigator: { sendBeacon: (u, d) => { got = String(d); }, webdriver: false }, location: { hostname: "mes.fm", pathname: p, search, hash: "#" + lk }, document: { referrer: ref }, history: {}, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, matchMedia: () => ({ matches: false }), addEventListener() {} };
    w.window = w; new Function(...Object.keys(w), src)(...Object.values(w)); return got;
  }
  for (const [p, s, rf] of [["/pb/abcd2345", "", "https://news.test/"], ["/pb/abcd2345/raw", "", "https://a.test/"], ["/paste-view", "?p=abcd2345", "https://a.test/"], ["/paste", "?x=abcd2345", "https://mes.fm/pb/abcd2345"], ["/paste/123", "", "https://mes.fm/paste/abcd2345"]]) { const g = sent(p, s, rf); ok(/path=%2Fpaste(&|$)/.test(g), "counted as /paste: " + p + " " + g); ok(!/abcd2345/.test(g) && !g.includes(lk), "no id: " + p); }

  // My pastes: order, folders, search
  const L = [{ id: "a", t: "Soup", l: "text", c: 1, e: 900, n: 5, g: "Recipes", s: "tomato" }, { id: "b", t: "parser", l: "python", c: 2, e: 100, n: 50, pin: 1 }, { id: "c", t: "", l: "json", c: 3, n: 9, g: "work" }, { id: "d", t: "Bread", l: "text", c: 4, e: 500, g: "Recipes" }], ids = (o) => P.shelf(L, o).map((m) => m.id).join("");
  ok(ids({}) === "bdca", "pinned first, then newest"); ok(ids({ sort: "end" }) === "bdac", "ends soonest, without an end last"); ok(ids({ sort: "name" }) === "bdac", "by name"); ok(ids({ sort: "big" }) === "bcad", "biggest");
  ok(ids({ g: "Recipes" }) === "da" && ids({ g: "*pin" }) === "b" && ids({ q: "TOMATO" }) === "a" && ids({ q: "python" }) === "b" && ids({ q: "recipes bread" }) === "d", "folder, pins, search");
  ok(JSON.stringify(P.folders(L)) === '[["Recipes",2],["work",1]]' && P.folders([{ g: "__proto__" }])[0][0] === "__proto__", "folders"); ok(P.folderName("  *pin\n x ") === "pin x", "folder name");
  ok(P.snip("\n\n\ta\n" + "b".repeat(200)).split("\n")[1].length === 90 && P.snip("x\n".repeat(50)).split("\n").length === 9 && P.firstLine("# Hello there\nx") === "Hello there", "first lines");
  P.STARTERS.forEach((s) => ok(P.okLang(s[2]) && s[3], "starter " + s[0]));

  console.log(f ? f + " FAILED of " + n : n + " checks passed"); process.exit(f ? 1 : 0);
})();
