/* Render a captioned store screenshot set with the page's own drawing code, in headless Chrome.
   node tool_apps_src/app-screenshots/render-set.mjs <set.json> <out folder> [page url]
   set.json = {name, style: {...}, sizes: ["ios69", ...], slides: [{file, head, sub, layout, dark, frame}]}  (file paths relative to set.json)
   Needs a local server for mes.fm (python3 -m http.server 8457 --bind 127.0.0.1 in mes.fm/). */
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { tmpdir } from "node:os";
const [setPath, out, url = "http://127.0.0.1:8457/app-screenshots/"] = process.argv.slice(2);
if (!setPath || !out) { console.log("usage: render-set.mjs <set.json> <out folder> [page url]"); process.exit(1); }
const set = JSON.parse(readFileSync(setPath, "utf8")), base = dirname(resolve(setPath));
const port = 9300 + Math.floor(Math.random() * 400);
const p = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=" + port, "--user-data-dir=" + mkdtempSync(join(tmpdir(), "mesas-")), "--no-first-run", "about:blank"], { stdio: "ignore" });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let list; for (let i = 0; i < 80; i++) { try { list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (list.length) break; } catch (e) {} await sleep(250); }
const ws = new WebSocket(list.find(t => t.type === "page").webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = {};
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend[i] = d => d.error ? rej(new Error(d.error.message)) : res(d.result); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async e => { const r = await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 500)); return r.result.value; };
try {
	await send("Page.navigate", { url }); await sleep(2500);
	await ev(`indexedDB.deleteDatabase("mes-app-screenshots"); MESShotsDebug.set(function (P) { P.slides.length = 0; }); 1`);
	const imgs = set.slides.map(s => readFileSync(resolve(base, s.file)).toString("base64"));
	await ev(`(async function(){ var bl = ${JSON.stringify(imgs)}.map(function (b, i) { var u = Uint8Array.from(atob(b), function (c) { return c.charCodeAt(0); }); var x = new Blob([u], {type: "image/png"}); x.name = "s" + String(i).padStart(2, "0") + ".png"; return x; }); await MESShotsDebug.add(bl); return MESShotsDebug.count(); })()`);
	await ev(`MESShotsDebug.set(function (P) { var S = ${JSON.stringify(set)}; P.name = S.name || P.name; Object.keys(S.style || {}).forEach(function (k) { P.style[k] = S.style[k]; }); S.slides.forEach(function (s, i) { var d = P.slides[i]; ["head", "sub", "layout", "dark", "frame", "color"].forEach(function (k) { if (s[k] != null) d[k] = s[k]; }); }); }); 1`);
	await sleep(500);
	const sizes = set.sizes || ["ios69"];
	const meta = await ev(`(function(){ var M = MESShots, P = MESShotsDebug.project(); return ${JSON.stringify(sizes)}.map(function (id) { var z = M.sizeById(id); return { id: id, folder: M.folderName(z), wide: z.w > z.h, names: P.slides.map(function (s, i) { return M.fileName(i, s, z); }) }; }); })()`);
	for (const m of meta) {
		const dir = join(out, m.folder); mkdirSync(dir, { recursive: true });
		const n = m.wide ? 1 : m.names.length;
		for (let i = 0; i < n; i++) {
			const url64 = await ev(`MESShotsDebug.render(${i}, ${JSON.stringify(m.id)})`);
			const name = m.wide ? "feature-graphic-1024x500.png" : m.names[i];
			writeFileSync(join(dir, name), Buffer.from(url64.split(",")[1], "base64")); console.log("wrote", join(m.folder, name));
		}
	}
} finally { ws.close(); p.kill(); }
