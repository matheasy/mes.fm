// node tool_apps_src/bug-report-tests.js  -- runs mes.fm/api/bug-report.js against a fake Redis
process.env.UPSTASH_REDIS_REST_URL = "http://redis.test"; process.env.UPSTASH_REDIS_REST_TOKEN = "t";
const kv = new Map(), hashes = new Map();
function cmd(c) {
  const [op, k] = c;
  switch (op) {
    case "GET": return kv.has(k) ? kv.get(k) : null;
    case "SET": kv.set(k, String(c[2])); return "OK";
    case "INCR": kv.set(k, String((Number(kv.get(k)) || 0) + 1)); return Number(kv.get(k));
    case "EXPIRE": return 1;
    case "HLEN": return hashes.has(k) ? Object.keys(hashes.get(k)).length : 0;
    case "HSET": { const h = hashes.get(k) || {}; h[c[2]] = c[3]; hashes.set(k, h); return 1; }
    default: throw new Error("fake redis: unknown " + op);
  }
}
global.fetch = async (url, opts) => { const out = JSON.parse(opts.body).map((c) => ({ result: cmd(c) })); return { json: async () => out }; };
const h = require("../mes.fm/api/bug-report.js");
const T = h._test;
const E = require("../mes.fm/api/_edits-lib.js");
let f = 0, n = 0; function eq(a, b, m) { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { f++; console.log("FAIL", m, JSON.stringify(a), "!=", JSON.stringify(b)); } }
function mk(method, o) {
  const res = { code: 200, headers: {}, body: null, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  const req = Object.assign({ method, query: {}, body: null }, o);
  req.headers = Object.assign({ "x-forwarded-for": "1.1.1.1", "content-type": "application/json", origin: "https://mes.fm", "user-agent": "TestBrowser/1" }, o && o.headers);
  return { req, res };
}
let ipN = 1;
async function send(body, headers) {
  const { req, res } = mk("POST", { body: Object.assign({ what: "The Calculate button does nothing on my phone", url: "https://mes.fm/percentagecalculator", t: 6000, hp: "" }, body), headers: Object.assign({ "x-forwarded-for": "9.9.9." + (ipN++) }, headers) });
  await h(req, res); return res;
}
const items = () => Object.values(hashes.get("edits:items") || {}).map((s) => JSON.parse(s));

(async () => {
  // pure checks
  eq(T.check({ what: "short", url: "https://mes.fm/x" }).error ? 1 : 0, 1, "too short refused");
  eq(T.check({ what: "This page is broken badly", url: "https://evil.com/x" }).error, "bad page address", "other sites refused");
  eq(T.check({ what: "This page is broken badly", url: "https://mes.fm/x", email: "nope" }).error ? 1 : 0, 1, "bad email refused");
  eq(T.check({ what: "This page is broken badly", url: "https://mes.fm/x", shot: "javascript:alert(1)" }).error ? 1 : 0, 1, "non-http screenshot refused");
  eq(T.check({ what: "This page is broken badly", url: "https://www.mes.fm/x?y=1", email: "a@b.co", shot: "https://snipboard.io/abc.jpg" }).what, "This page is broken badly", "good report passes");
  eq(T.hasSlur("you r e t a r d s"), true, "spelled-out slur caught");
  eq(T.hasSlur("the retardation of the cart"), false, "normal word left alone");
  eq(T.linkCount("see http://a.com and www.b.com"), 2, "links counted");
  const it = T.makeItem({ what: "Broken thing here", url: "https://mes.fm/a", email: "a@b.co", shot: "https://x.io/1.png" }, "UA/1", 1000, "abc123abc123");
  eq([it.k, it.st, it.src, it.t], ["bugs", "todo", "bug-report", "Broken thing here"], "item shape");
  eq(/Page: https:\/\/mes\.fm\/a\nScreenshot: .*\nEmail: a@b\.co\nBrowser: UA\/1/.test(it.note), true, "note lists page, screenshot, email, browser");
  eq(E.okKind("bugs"), true, "bugs is a valid /edits list");

  // handler
  let r = await send({});
  eq([r.code, r.body.ok], [200, true], "report stored");
  eq(items().length, 1, "one item in edits:items");
  eq(items()[0].note.includes("Browser: TestBrowser/1"), true, "user agent in note");
  r = await send({});
  eq([r.code, r.body.dup, items().length], [200, true, 1], "same text again = not stored twice");
  r = await send({ what: "Something else entirely broken", hp: "x" });
  eq([r.code, items().length], [200, 1], "honeypot pretends, stores nothing");
  r = await send({ what: "Something else entirely broken", t: 1000 });
  eq(r.code, 400, "too fast");
  r = await send({ what: "Something else entirely broken" }, { "content-type": "text/plain" });
  eq(r.code, 415, "json only");
  process.env.VERCEL_ENV = "production";
  r = await send({ what: "Something else entirely broken" }, { origin: "https://evil.com" });
  eq(r.code, 403, "wrong origin in production");
  delete process.env.VERCEL_ENV;
  r = await send({ what: "x".repeat(5000) });
  eq(r.code, 400, "too large");
  // rate limit per IP: 5 an hour
  let codes = [];
  for (let i = 0; i < 7; i++) { const x = await send({ what: "Bug number " + i + " on this page" }, { "x-forwarded-for": "7.7.7.7" }); codes.push(x.code); }
  eq(codes, [200, 200, 200, 200, 200, 429, 429], "5 reports an hour per network");
  const { req, res } = mk("GET", {}); await h(req, res);
  eq(res.code, 405, "GET not allowed");
  console.log(f ? f + " of " + n + " FAILED" : "all " + n + " passed");
  process.exit(f ? 1 : 0);
})();

// content reports (⚑ Report on an AI result, 2026-12-04)
{
  const C = require("../mes.fm/api/bug-report.js")._test;
  const ok = (c, m) => { if (!c) { console.error("FAIL " + m); process.exitCode = 1; } else console.log("ok " + m); };
  ok(C.checkContent({ app: "upscale-app", reason: "sexual" }).reason === "sexual", "content report without a note passes");
  ok(!!C.checkContent({ app: "evil", reason: "sexual" }).error, "unknown app refused");
  ok(!!C.checkContent({ app: "upscale", reason: "nope" }).error, "unknown reason refused");
  const it = C.makeContentItem({ app: "upscale-app", reason: "offensive", what: "bad face" }, "UA", 1e12, "abc123abc123");
  ok(it.k === "bugs" && /Content report/.test(it.t) && /Note: bad face/.test(it.note), "content item shape");
}
