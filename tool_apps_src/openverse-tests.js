/* Tests for mes.fm/main_js/openverse.js (MESOpenverse): node tool_apps_src/openverse-tests.js
   Fixtures = real Openverse answers recorded 2026-11-28 in tool_apps_src/openverse-fixtures/ (no network needed). */
"use strict";
const fs = require("fs"), path = require("path"), assert = require("assert");
const O = require("../mes.fm/main_js/openverse.js");
const FIX = path.join(__dirname, "openverse-fixtures");
const fix = (n) => JSON.parse(fs.readFileSync(path.join(FIX, n + ".json"), "utf8"));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// URLs
let u = O.url("image", "red  tree", {});
ok(u.startsWith("https://api.openverse.org/v1/images/?"), "image endpoint");
ok(/q=red%20%20tree/.test(u) && /page_size=20/.test(u) && /mature=false/.test(u), "query, size, no mature");
ok(/license=cc0,pdm,by,by-sa/.test(u), "default licence = ok with ads and ok to change");
ok(/license_type=commercial/.test(O.url("audio", "x", { lic: "commercial" })), "commercial filter");
ok(!/licen/.test(O.url("audio", "x", { lic: "all" })), "any licence = no filter");
ok(/category=music/.test(O.url("music", "piano")) && /\/audio\//.test(O.url("music", "piano")), "music category on the audio endpoint");
ok(/source=freesound/.test(O.url("sound", "pop")), "sound effects = Freesound");
ok(/page_size=20/.test(O.url("image", "a", { size: 99 })) && /page=12/.test(O.url("image", "a", { page: 40 })), "anonymous caps: 20 a page, 12 pages");
ok(/length=short/.test(O.url("audio", "a", { len: "short" })) && !/length/.test(O.url("image", "a", { len: "short" })), "length only for audio");
ok(/q=nature/.test(O.url("image", "  ")), "empty search falls back to a word");

// items
const imgs = fix("images-tree").results, auds = fix("audio-rain").results;
const it = O.item(imgs[0], "image");
ok(it && it.kind === "image" && it.url.startsWith("https://") && it.thumb.startsWith("https://api.openverse.org/"), "image item");
ok(it.licName === "CC BY " + imgs[0].license_version, "licence name");
ok(it.needsCredit && it.canEdit, "CC BY needs credit and may be changed");
ok(it.credit.includes("“" + it.title + "”") && it.credit.includes(it.creator) && it.credit.includes(it.licenseUrl) && it.credit.includes(it.landing) && /via Openverse$/.test(it.credit), "credit line has title, creator, licence link, source page");
const a = O.item(auds[0], "sound");
ok(a.kind === "audio" && a.dur > 1 && a.source === "freesound", "audio item, seconds");
ok(O.item({ id: "x", url: "http://insecure.example/a.jpg", license: "by" }, "image") === null, "no plain http files");
ok(O.item({ id: "x", url: "https://x/a.jpg" }, "image") === null, "no licence = not shown");
const cc0 = O.item({ id: "y", title: "Bird", url: "https://x/b.jpg", license: "cc0", creator: "Ann" }, "image");
ok(!cc0.needsCredit && cc0.licName === "CC0", "CC0 needs no credit");
ok(O.licName("pdm") === "Public domain" && O.licName("by-nc-nd", "4.0") === "CC BY-NC-ND 4.0", "licence names");
ok(!O.item({ id: "z", url: "https://x/c.jpg", license: "by-nd" }, "image").canEdit, "ND = may not be changed");
ok(O.item({ id: "t", title: "a\u0000b".repeat(100), url: "https://x/c.jpg", license: "by" }, "image").title.length <= 120, "titles cleaned and cut");

// search with a recorded answer
function fake(json, status) { return (url) => Promise.resolve({ ok: (status || 200) < 300, status: status || 200, json: () => Promise.resolve(json), _url: url }); }
let seen = "";
const spy = (url, o) => { seen = url; return fake(fix("images-tree"))(url, o); };
const tests = [
  O.search("image", "tree", { fetch: spy }).then((r) => {
    ok(r.items.length === 3 && r.page === 1 && r.pages >= 1 && r.count === 240, "search parses results");
    ok(/images\/\?q=tree/.test(seen), "search calls the image endpoint");
  }),
  O.search("audio", "rain", { fetch: fake({}, 429) }).then(() => ok(false, "429 must fail"), (e) => ok(e.code === 429, "429 = rate limit")),
  O.search("audio", "rain", { fetch: fake({}, 503) }).then(() => ok(false, "503 must fail"), (e) => ok(e.code === 503, "server error")),
];
// fetchFile: picture falls back to /api/image-fetch, then the thumbnail
if (typeof File !== "undefined" && typeof Blob !== "undefined") {
  const calls = [];
  const ff = (url) => { calls.push(url); if (calls.length < 2) return Promise.resolve({ ok: false, status: 403 }); return Promise.resolve({ ok: true, status: 200, blob: () => Promise.resolve(new Blob([new Uint8Array([255, 216, 255])], { type: "image/jpeg" })) }); };
  tests.push(O.fetchFile(it, { fetch: ff }).then((f) => {
    ok(calls[0] === it.url && calls[1].startsWith("/api/image-fetch?url="), "falls back to the image proxy");
    ok(f.type === "image/jpeg" && /\.jpg$/.test(f.name) && f.name.includes(it.creator.slice(0, 5)), "file named after title and creator");
  }));
  const bad = (url) => Promise.resolve({ ok: true, status: 200, blob: () => Promise.resolve(new Blob(["<html>"], { type: "text/html" })) });
  tests.push(O.fetchFile(a, { fetch: bad }).then(() => ok(false, "html is not a sound"), () => ok(true, "a web page is not accepted as a sound")));
}
ok(O.STRINGS.length > 10 && O.STRINGS.every((s) => typeof s === "string" && !/—/.test(s)), "panel strings listed, no em dashes");
Promise.all(tests).then(() => console.log("openverse: " + n + " checks passed"), (e) => { console.error(e); process.exit(1); });
