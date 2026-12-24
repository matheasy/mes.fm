/* Opens every tool in the REAL Android app (debug build) on a running emulator or phone and reports errors, blank pages and tools that do not survive a restart of the web view.
     ANDROID_SERIAL=emulator-5586 node app-bundles/check-android.mjs <key> [--only=a,b] [--sideways]
   Install <key>-app's debug build first (./gradlew installDebug). Pictures: app-bundles/out/android-<key>/. About 3 s per tool. */
import fs from "node:fs"; import path from "node:path"; import { execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), A = process.argv.slice(2), key = A.find(x => !x.startsWith("--")), only = (A.find(x => x.startsWith("--only=")) || "").slice(7), side = A.includes("--sideways");
const cfg = JSON.parse(fs.readFileSync(path.join(here, key, "bundle.json"))), all = only ? only.split(",") : cfg.groups.flatMap(g => g.tools), out = path.join(here, "out", "android-" + key); fs.mkdirSync(out, { recursive: true });
const adb = (...a) => execFileSync(process.env.HOME + "/Library/Android/sdk/platform-tools/adb", a, { maxBuffer: 5e7 }), sleep = ms => new Promise(r => setTimeout(r, ms)), PORT = 9340 + Math.floor(Math.random() * 50);
adb("shell", "settings", "put", "system", "accelerometer_rotation", "0"); adb("shell", "settings", "put", "system", "user_rotation", side ? "1" : "0");
adb("shell", "am", "force-stop", cfg.id); adb("shell", "am", "start", "-n", cfg.id + "/.MainActivity"); await sleep(5000);
const pid = String(adb("shell", "pidof", cfg.id)).trim(); adb("forward", "tcp:" + PORT, "localabstract:webview_devtools_remote_" + pid);
const t = (await (await fetch("http://127.0.0.1:" + PORT + "/json")).json()).find(x => x.type === "page"), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let n = 0, bad = [], failed = 0; const wait = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { wait[d.id]?.(d); delete wait[d.id]; } else if (d.method === "Runtime.exceptionThrown") bad.push("error " + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 250)); else if (d.method === "Network.responseReceived" && d.params.response.status >= 400) bad.push("missing " + d.params.response.url); };
const cdp = (method, params = {}) => new Promise(r => { const id = ++n; wait[id] = r; ws.send(JSON.stringify({ id, method, params })); setTimeout(() => { if (wait[id]) { delete wait[id]; r({ late: true }); } }, 20000); });
const ev = async x => { const r = await cdp("Runtime.evaluate", { expression: "(async()=>{" + x + "})()", awaitPromise: true, returnByValue: true, userGesture: true }); return r.late ? "no answer" : r.result?.result?.value; };
await cdp("Runtime.enable"); await cdp("Network.enable"); await cdp("Page.enable"); const start = Date.now();
for (const s of all) {
	bad = []; await cdp("Page.navigate", { url: "https://localhost/" + s + "/index.html" });
	for (let i = 0; i < 40 && !(await ev(`return window.MESBUNDLE&&MESBUNDLE.slug==='${s}'&&document.readyState==='complete'`)); i++) await sleep(200); await sleep(side ? 1700 : 1100);
	const i = await ev(`const c=[...document.querySelectorAll('#main-content canvas,#main-content svg,.mes-fill canvas,.mes-pfill canvas,.ba-fs canvas')].filter(e=>e.checkVisibility()).map(e=>e.getBoundingClientRect()).filter(r=>r.width>100&&r.height>60);return{at:location.pathname,w:innerWidth,wide:document.documentElement.scrollWidth,pics:c.length,buttons:document.querySelectorAll('#main-content button').length,err:window.__baErr,fill:!!document.querySelector('.mes-fill,.mes-pfill,.ba-fs'),can:[...document.querySelectorAll('.mes-sbar [data-fill],.mes-pbtn')].some(e=>e.checkVisibility())}`);
	if (!i || i === "no answer") bad.push("the page does not answer"); else { if (i.at !== "/" + s) bad.push("address " + i.at); if (i.wide > i.w + 1) bad.push("wider than the screen " + i.wide + " > " + i.w); if (!i.pics && i.buttons < 4) bad.push("nothing to see"); (i.err || []).filter(e => !/^ResizeObserver loop/.test(e)).forEach(e => bad.push("page error " + e.slice(0, 200))); if (side && i.can && !i.fill) bad.push("sideways: not filled"); }
	const png = path.join(out, s + (side ? "-side" : "") + ".png"); fs.writeFileSync(png, adb("exec-out", "screencap", "-p")); if (fs.statSync(png).size < 30000) bad.push("the screen looks empty (" + fs.statSync(png).size + " bytes)");
	bad = [...new Set(bad)]; if (bad.length) failed++;   /* "ResizeObserver loop ..." is only a notice of the browser that it waits one picture longer */
	 console.log((bad.length ? "BAD  " : "ok   ") + s + bad.map(b => "\n       " + b).join(""));
}
adb("forward", "--remove", "tcp:" + PORT); console.log(all.length - failed + "/" + all.length + " fine in the app, " + Math.round((Date.now() - start) / 1000) + " s"); process.exit(failed ? 1 : 0);
