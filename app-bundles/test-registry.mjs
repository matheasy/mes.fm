/* node app-bundles/test-registry.mjs : the app list agrees with its sources, and main_js/app-links.js picks the right app. */
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import { spawnSync } from "node:child_process"; import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."); let bad = 0, n = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log("FAIL " + m); } };
const r = spawnSync("python3", ["build_app_registry.py", "--check"], { cwd: root, encoding: "utf8" }); ok(r.status === 0, "registry: " + r.stdout + r.stderr);
const apps = JSON.parse(fs.readFileSync(path.join(root, "mes.fm/apps/apps.json"), "utf8")).apps, js = fs.readFileSync(path.join(root, "mes.fm/main_js/app-links.js"), "utf8");
function page(ua, slug, more) { const w = Object.assign({ location: { pathname: "/" + slug }, navigator: { userAgent: ua, maxTouchPoints: 0 }, document: {}, fetch: () => new Promise(() => {}) }, more); w.window = w; vm.runInNewContext(js, w); return w.MESAppLinks; }
const X = page("Windows", "orbit-simulator"), pick = (s, os, a = apps) => { const p = X.pick(a, s, os); return p && p.app.key; };
ok(X.words({ name: "MES Draw", kind: "single", pages: ["draw"] }, "mac").join(" ") === "MES Draw: Get it for Mac" && X.words({ name: "MES Simulators", kind: "bundle", pages: ["a", "b"] }, "win").join(" ") === "One of 2 tools in MES Simulators: Get it for Windows", "the words of the computer row");
ok(X, "loads on a website page"); ok(!page("iPhone", "orbit-simulator", { Capacitor: {} }), "nothing inside a phone app"); ok(!page("Windows", "orbit-simulator", { MESDesktop: {} }), "nothing inside a computer app"); ok(!page("Windows", "a/b"), "nothing on pages inside a folder");
ok(pick("pdf", "ios") === "pdf" && pick("pdf", "win") === "pdf", "PDF has its own app"); ok(pick("scan", "win") === null, "no link for a computer the app is not made for"); ok(pick("about", "ios") === null, "a page without an app");
const T = { one: { kind: "single", pages: ["x"], links: { ios: "i1" } }, many: { kind: "bundle", pages: ["x", "y"], links: { ios: "i2", win: "w2" } } };
ok(pick("x", "ios", T) === "one", "its own app before the bundle"); ok(pick("x", "win", T) === "many", "the bundle where the own app has no link"); ok(pick("y", "android", T) === null, "no link, no line");
for (const [k, a] of Object.entries(apps)) { ok(/^MES /.test(a.name) && /^fm\.mes\.[a-z]+$/.test(a.id), k + ": name and id"); for (const u of Object.values(a.links)) ok(/^(https:\/\/(apps\.apple\.com|apps\.microsoft\.com)|\/download\/|\/mobile-apps#android-)/.test(u), k + ": link " + u); }
console.log(n - bad + "/" + n + " passed"); process.exit(bad ? 1 : 0);
