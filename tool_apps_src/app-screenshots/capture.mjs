/* Take raw phone screenshots of an app page in headless Chrome (1320x2868 = 440x956 at 3x by default).
   node tool_apps_src/app-screenshots/capture.mjs <capture.json> <out folder>
   capture.json = {url, width?, height?, dpr?, seed? (JS run before every load), prep? (JS run after load),
                   shots: [{name, sel? (scroll so it sits near the top; "" = page top), dark?, offset?, prep?}]} */
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
const [cfgPath, out] = process.argv.slice(2);
if (!cfgPath || !out) { console.log("usage: capture.mjs <capture.json> <out folder>"); process.exit(1); }
const C = JSON.parse(readFileSync(cfgPath, "utf8")); mkdirSync(out, { recursive: true });
const port = 9300 + Math.floor(Math.random() * 400), sleep = ms => new Promise(r => setTimeout(r, ms));
const p = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=" + port, "--user-data-dir=" + mkdtempSync(join(tmpdir(), "mescap-")), "--no-first-run", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
let list; for (let i = 0; i < 80; i++) { try { list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (list.length) break; } catch (e) {} await sleep(250); }
const ws = new WebSocket(list.find(t => t.type === "page").webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = {};
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend[i] = d => d.error ? rej(new Error(d.error.message)) : res(d.result); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async e => { const r = await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 500)); return r.result.value; };
try {
	await send("Page.enable");
	await send("Emulation.setDeviceMetricsOverride", { width: C.width || 440, height: C.height || 956, deviceScaleFactor: C.dpr || 3, mobile: true });
	if (C.seed) await send("Page.addScriptToEvaluateOnNewDocument", { source: C.seed });
	for (const s of C.shots) {
		await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: s.dark ? "dark" : "light" }] });
		await send("Page.navigate", { url: C.url }); await sleep(2500);
		if (C.prep) { await ev(`(async function(){ ${C.prep} })()`); await sleep(900); }
		if (s.prep) { await ev(`(async function(){ ${s.prep} })()`); await sleep(700); }
		await ev(`(function(){ var e = ${JSON.stringify(s.sel || "")} && document.querySelector(${JSON.stringify(s.sel || "")}); scrollTo(0, e ? e.getBoundingClientRect().top + scrollY - ${s.offset == null ? 70 : s.offset} : 0); return 1; })()`);
		await sleep(800);
		const r = await send("Page.captureScreenshot", { format: "png" });
		writeFileSync(join(out, s.name + ".png"), Buffer.from(r.data, "base64")); console.log("wrote", s.name);
	}
} finally { ws.close(); p.kill(); }
