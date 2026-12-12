// node tool_apps_src/grade-board-tests.js   (class boards of the Grade Calculator: rules + mes.fm/api/grade-board.js with a fake Redis)
const fs = require("fs"), path = require("path");
const GB = require("./gradecalculator/board-lib.js");
const API = require("../mes.fm/api/grade-board.js");
let fails = 0, n = 0;
function ok(c, msg) { n++; if (!c) { fails++; console.log("FAIL", msg); } }
function eq(a, b, msg) { ok(JSON.stringify(a) === JSON.stringify(b), msg + " got " + JSON.stringify(a) + " want " + JSON.stringify(b)); }

ok(fs.readFileSync(path.join(__dirname, "gradecalculator/board-lib.js"), "utf8") === fs.readFileSync(path.join(__dirname, "../mes.fm/api/_grade-board-lib.js"), "utf8"), "api copy of board-lib.js is byte-identical (cp it)");

// rules
eq(GB.cleanBoard({ n: "  Math 101  sec 3 " }).board, { n: "Math 101 sec 3", d: "", names: "show" }, "clean board");
ok(GB.cleanBoard({ n: "" }).error, "board needs a name");
ok(GB.cleanBoard({ n: "x".repeat(61) }).error, "board name too long");
ok(GB.cleanBoard({ n: "r e t a r d s class" }).error, "slur spelled out refused");
ok(!GB.cleanBoard({ n: "Scunthorpe grammar" }).error, "no false positive");
eq(GB.cleanEntry({ nm: "Sam", g: "78,5", t: "80", fw: "40", nd: 83 }).entry, { nm: "Sam", g: 78.5, t: 80, fw: 40, nd: 83 }, "clean entry");
ok(GB.cleanEntry({ g: "200" }).error, "grade out of range");
ok(GB.cleanEntry({ nm: "Sam" }).error, "needs grade or target");
eq(GB.cleanEntry({ t: 90 }).entry.g, null, "target only is fine");
let line = GB.mergeEntry(null, { nm: "A", g: 70, t: 80, fw: 40, nd: 95 }, 1000);
line = GB.mergeEntry(line, { nm: "A", g: 70, t: 80, fw: 40, nd: 95 }, 2000);
eq(line.hs, [[2000, 70]], "same grade does not add a point");
line = GB.mergeEntry(line, { nm: "A", g: 74, t: 80, fw: 40, nd: 89 }, 3000);
eq(line.hs.length, 2, "new grade adds a point"); eq(line.c, 1000, "created kept");
for (let i = 0; i < 40; i++) line = GB.mergeEntry(line, { nm: "A", g: 50 + i, t: 80 }, 4000 + i);
eq(line.hs.length, GB.HIST, "history capped");
const S = GB.stats([{ g: 95, t: 90, nd: 80 }, { g: 85, t: 90, nd: 110 }, { g: 72 }, { g: 40 }, { t: 60 }]);
eq([S.n, S.graded, S.avg, S.median, S.lo, S.hi], [5, 4, 73, 78.5, 40, 95], "stats");
eq(S.spread, { A: 1, B: 1, C: 1, D: 0, F: 1 }, "spread"); eq([S.withNeeded, S.reachable], [2, 1], "reachable");
eq(GB.place([{ g: 95 }, { g: 85 }, { g: 72 }], 85), { rank: 2, of: 3, pctile: 67 }, "place");
ok(!("nm" in GB.publicEntry("x", { nm: "Sam", g: 1, hs: [] }, "hide", false)), "hidden names are left out");
eq(GB.publicEntry("x", { h: "mes", nm: "Sam", g: 1 }, "show", false).h, "mes", "hive account shown");
eq(GB.ordinal(1) + GB.ordinal(2) + GB.ordinal(3) + GB.ordinal(11) + GB.ordinal(22), "1st2nd3rd11th22nd", "ordinal");
ok(GB.validHive("mes") && GB.validHive("mes-truth") && !GB.validHive("Mes") && !GB.validHive("ab"), "validHive");

// fake Redis
function fakeRedis() {
  const kv = new Map();
  const H = (k) => { if (!kv.has(k)) kv.set(k, new Map()); return kv.get(k); };
  return { kv, run: async (cmds) => cmds.map((c) => {
    const [op, k, ...a] = c;
    switch (op) {
      case "GET": return kv.has(k) ? kv.get(k) : null;
      case "SET": if (a.includes("NX") && kv.has(k)) return null; kv.set(k, a[0]); return "OK";
      case "INCR": kv.set(k, String(Number(kv.get(k) || 0) + 1)); return Number(kv.get(k));
      case "EXPIRE": return 1;
      case "DEL": [k, ...a].forEach((x) => kv.delete(x)); return 1;
      case "HGETALL": { const m = kv.get(k); const r = []; if (m) m.forEach((v, f) => r.push(f, v)); return r; }
      case "HGET": { const m = kv.get(k); return m && m.has(a[0]) ? m.get(a[0]) : null; }
      case "HSET": H(k).set(a[0], a[1]); return 1;
      case "HSETNX": if (H(k).has(a[0])) return 0; H(k).set(a[0], a[1]); return 1;
      case "HLEN": return kv.has(k) ? kv.get(k).size : 0;
      case "HDEL": return kv.has(k) && kv.get(k).delete(a[0]) ? 1 : 0;
      case "HINCRBY": H(k).set(a[0], String(Number(H(k).get(a[0]) || 0) + a[1])); return Number(H(k).get(a[0]));
      case "ZINCRBY": H(k).set(a[1], String(Number(H(k).get(a[1]) || 0) + a[0])); return 1;
      case "ZREM": return kv.has(k) && kv.get(k).delete(a[0]) ? 1 : 0;
      case "ZREVRANGE": { const m = kv.get(k); const r = []; if (m) [...m].sort((x, y) => y[1] - x[1]).forEach(([f, v]) => r.push(f, v)); return r; }
      default: throw new Error("op " + op);
    }
  }) };
}
function call(h, method, body, ip, query) {
  return new Promise((resolve) => {
    const req = { method, headers: { "content-type": "application/json", "x-forwarded-for": ip || "1.2.3.4" }, body, query: query || {} };
    const res = { statusCode: 200, hdr: {}, setHeader(k, v) { this.hdr[k] = v; }, end(s) { resolve({ status: this.statusCode, body: JSON.parse(s) }); } };
    h(req, res);
  });
}
const VID = (i) => (i.toString(16) + "0".repeat(32)).slice(0, 32);
(async () => {
  const R = fakeRedis(); let t = 1e12;
  const accounts = { mes: { name: "mes", posting: { key_auths: [["STMgood", 1]] } } };
  const h = API.makeHandler({ env: { UPSTASH_REDIS_REST_URL: "x", UPSTASH_REDIS_REST_TOKEN: "y" }, redis: R.run, now: () => t,
    rpc: async (m, p) => [accounts[p[0][0]]].filter(Boolean), hiveVerify: (msg, sig, key) => key === "STMgood" && sig === "a".repeat(130) && msg === GB.hiveMessage(BID, "mes") });
  let r = await call(h, "POST", { act: "new", n: "Calc 101" });
  eq(r.status, 200, "new board"); var BID = r.body.id; const KEY = r.body.key;
  ok(GB.ID_RE.test(BID) && /^[0-9a-f]{32}$/.test(KEY), "id + key shape");
  ok(!JSON.stringify([...R.kv.values()].map(String)).includes(KEY), "key not stored in plain");
  r = await call(h, "POST", { act: "post", id: BID, vid: VID(1), nm: "Sam", g: 78, t: 80, fw: 40, nd: 83, ms: 500 });
  eq(r.status, 400, "too fast refused");
  r = await call(h, "POST", { act: "post", id: BID, vid: VID(1), nm: "Sam", g: 78, t: 80, fw: 40, nd: 83, ms: 5000 });
  eq(r.status, 200, "post"); const E1 = r.body.e;
  t += 86400e3;
  r = await call(h, "POST", { act: "post", id: BID, vid: VID(1), nm: "Sam", g: 81, t: 80, fw: 40, nd: 78.5, ms: 5000 });
  eq(r.body.e, E1, "same browser updates its line");
  r = await call(h, "POST", { act: "post", id: BID, vid: VID(2), nm: "Jo", g: 65, ms: 5000, hp: "" });
  eq(r.status, 200, "second line");
  r = await call(h, "POST", { act: "post", id: BID, vid: VID(3), nm: "spam", g: 65, ms: 5000, hp: "x" });
  eq(r.status, 400, "honeypot");
  r = await call(h, "POST", { act: "post", id: BID, vid: VID(4), g: 90, ms: 5000, hive: { acct: "mes", sig: "b".repeat(130) } });
  eq(r.status, 400, "bad hive signature refused");
  r = await call(h, "POST", { act: "post", id: BID, vid: VID(4), g: 90, ms: 5000, hive: { acct: "mes", sig: "a".repeat(130) } });
  eq([r.status, r.body.line.h], [200, "mes"], "hive line");
  r = await call(h, "GET", null, null, { id: BID });
  eq(r.body.entries.length, 3, "three lines"); eq(r.body.entries[0].h, "mes", "sorted by grade, hive name shown");
  const sam = r.body.entries.find((e) => e.nm === "Sam"); eq(sam.hs.map((x) => x[1]), [78, 81], "running tally");
  eq(r.body.stats.avg, (81 + 65 + 90) / 3 === 78.66666666666667 ? 78.67 : null, "avg");
  // hide names
  r = await call(h, "POST", { act: "manage", id: BID, key: "nope", do: "edit", names: "hide" }); eq(r.status, 403, "wrong key");
  r = await call(h, "POST", { act: "manage", id: BID, key: KEY, do: "edit", names: "hide" }); eq(r.status, 200, "edit");
  r = await call(h, "GET", null, null, { id: BID });
  ok(r.body.entries.every((e) => !e.nm && !e.h), "names hidden for everyone");
  // kick / leave / close
  r = await call(h, "POST", { act: "manage", id: BID, key: KEY, do: "kick", e: E1 });
  r = await call(h, "GET", null, null, { id: BID }); eq(r.body.entries.length, 2, "kicked");
  await call(h, "POST", { act: "leave", id: BID, vid: VID(2) });
  r = await call(h, "GET", null, null, { id: BID }); eq(r.body.entries.length, 1, "left");
  await call(h, "POST", { act: "manage", id: BID, key: KEY, do: "close" });
  r = await call(h, "POST", { act: "post", id: BID, vid: VID(5), g: 50, ms: 5000 }); eq(r.status, 409, "closed board");
  await call(h, "POST", { act: "manage", id: BID, key: KEY, do: "open" });
  // slur name
  r = await call(h, "POST", { act: "post", id: BID, vid: VID(6), nm: "n1gger", g: 50, ms: 5000 }); eq(r.status, 400, "slur name");
  // reports: same network twice counts once, three networks hide
  for (const [i, ip] of [[7, "9.9.9.1"], [8, "9.9.9.1"], [9, "9.9.9.2"], [10, "9.9.9.3"]]) r = await call(h, "POST", { act: "report", id: BID, vid: VID(i), r: "spam" }, ip);
  eq(r.body.hidden, true, "hidden after three networks");
  r = await call(h, "GET", null, null, { id: BID }); eq(r.status, 410, "hidden board answers 410");
  // per-network cap on one board
  r = await call(h, "POST", { act: "new", n: "Big class" }); const B2 = r.body.id;
  let last;
  for (let i = 0; i < 61; i++) last = await call(h, "POST", { act: "post", id: B2, vid: VID(100 + i), g: 50, ms: 5000 }, "5.5.5.5");
  eq(last.status, 429, "61st line from one network refused");
  r = await call(h, "POST", { act: "manage", id: B2, key: "x", do: "del" }); eq(r.status, 403, "delete needs key");
  r = await call(h, "GET", null, null, { id: "zzzzzz" }); eq(r.status, 404, "unknown board");
  console.log(fails ? fails + " of " + n + " checks FAILED" : "all " + n + " checks passed");
  process.exit(fails ? 1 : 0);
})();
