/* Store pictures of a phone bundle: raw pictures of its own built pages in headless Chrome, then captions with the Screenshot Maker.
     python3.14 app-bundles/bundle.py <key> && node app-bundles/shots.mjs <key> [--raw | --captions]   (--captions: only the captions again, on the raw pictures that are there)
   <key>/shots.json = brand colour + list {slug ("" = home), dark, fill, sample, js, head, sub}. Writes <key>-app/store/{raw,ios,android}/. */
import fs from "node:fs"; import http from "node:http"; import os from "node:os"; import path from "node:path"; import { spawn, execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.dirname(here), key = process.argv[2], cfg = JSON.parse(fs.readFileSync(path.join(here, key, "bundle.json"))), S = JSON.parse(fs.readFileSync(path.join(here, key, "shots.json"))), st = path.join(root, key + "-app", "store"), sleep = ms => new Promise(r => setTimeout(r, ms));
["raw", "ios", "android"].forEach(d => fs.mkdirSync(path.join(st, d), { recursive: true }));
const TYPE = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".wasm": "application/wasm" };
const serve = dir => new Promise(ok => { const s = http.createServer((q, r) => { let p = path.join(dir, decodeURIComponent(q.url.split("?")[0])); if (!p.startsWith(dir)) { r.writeHead(403); return r.end(); } if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, "index.html"); if (!fs.existsSync(p)) p += ".html"; if (!fs.existsSync(p)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": TYPE[path.extname(p)] || "application/octet-stream" }); fs.createReadStream(p).pipe(r); }).listen(0, "127.0.0.1", () => ok(s)); });
const srv = await serve(path.join(here, "out", key)), base = "http://127.0.0.1:" + srv.address().port, tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mesbs-")), port = 9400 + Math.floor(Math.random() * 400);
const ch = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=" + port, "--user-data-dir=" + tmp, "--no-first-run", "--enable-unsafe-swiftshader", "about:blank"], { stdio: "ignore" });
/* however it ends: end Chrome and remove its profile (its helpers may still write for a moment, so try again) */
const nap = new Int32Array(new SharedArrayBuffer(4)); process.on("exit", () => { try { ch.kill("SIGKILL"); } catch (e) { } for (let i = 0; i < 25 && fs.existsSync(tmp); i++) { if (i) Atomics.wait(nap, 0, 0, 200); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { } } }); for (const g of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(g, () => process.exit(1));
let list = []; for (let i = 0; i < 80 && !list.length; i++) { try { list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); } catch (e) { } await sleep(250); }
const ws = new WebSocket(list.find(t => t.type === "page").webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { pend[d.id]?.(d.result || {}); delete pend[d.id]; } };
const cdp = (method, params = {}) => new Promise(r => { pend[++id] = r; ws.send(JSON.stringify({ id, method, params })); }), ev = async x => (await cdp("Runtime.evaluate", { expression: "(async()=>{" + x + "})()", awaitPromise: true, returnByValue: true, userGesture: true })).result?.value;
try {
	/* the captions tool draws the status bar into the empty strip at the top (pad) */
	if (!process.argv.includes("--captions")) for (const [dev, w, h, dpr, pad] of [["iphone", 440, 956, 3, 4], ["ipad", 1032, 1376, 2, 26]]) for (const [n, s] of S.shots.entries()) {
		await cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
		await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h - pad, deviceScaleFactor: dpr, mobile: true }); await cdp("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
		await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: s.dark ? "dark" : "light" }] });
		await cdp("Page.navigate", { url: base + (s.slug ? "/" + s.slug : "") + "/index.html" }); for (let i = 0; i < 60 && !(await ev(`return window.MESBUNDLE&&(MESBUNDLE.slug||'')==='${s.slug}'&&document.readyState==='complete'`)); i++) await sleep(150);
		await sleep(900); if (s.fill) await ev("[...document.querySelectorAll('.mes-sbar [data-fill],.mes-pbtn')].find(e=>e.checkVisibility())?.click()"); else if (s.slug) await ev("const c=[...document.querySelectorAll('#main-content canvas,#main-content svg')].filter(e=>e.checkVisibility()&&e.getBoundingClientRect().width>200&&e.getBoundingClientRect().height>150)[0];if(c)scrollTo(0,Math.max(0,c.getBoundingClientRect().top+scrollY-130))");
		if (s.sample) { await ev(fs.readFileSync(path.join(here, key, "sample.js"), "utf8")); await cdp("Page.reload"); await sleep(1500); }   /* a page that shows saved results: with the invented ones of <key>/sample.js */
		await ev("if(document.getElementById('ba-tabs')&&innerWidth<640){const t=document.createElement('style');t.textContent='#ba-tabs{height:82px!important;padding-bottom:26px!important}.ba-tabbed body{padding-bottom:82px!important}';document.head.append(t)}");   /* a tab bar: with the strip under the home line, or the round corners of the drawn phone cut its words */
		await sleep(500); if (s.js) await ev(s.js); await sleep(3500);
		const png = (await cdp("Page.captureScreenshot", { format: "png" })).data, f = path.join(st, "raw", `${dev}-${n + 1}.png`); fs.writeFileSync(f, Buffer.from(png, "base64"));
		/* put the strip above it, in the colour of the first line of the picture */
		const out = await ev(`const i=new Image();i.src=${JSON.stringify("data:image/png;base64,")}+${JSON.stringify(png)};await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height+${pad * dpr};const x=c.getContext('2d');x.drawImage(i,0,${pad * dpr});const p=x.getImageData(4,${pad * dpr + 1},1,1).data;x.fillStyle='rgb('+p[0]+','+p[1]+','+p[2]+')';x.fillRect(0,0,c.width,${pad * dpr});return c.toDataURL('image/png').split(',')[1]`);
		fs.writeFileSync(f, Buffer.from(out, "base64"));
	}
} finally { ch.kill(); srv.close(); }
if (!process.argv.includes("--raw")) {
	const web = await serve(path.join(root, "mes.fm")), url = "http://127.0.0.1:" + web.address().port + "/app-screenshots/", { execFile } = await import("node:child_process"), run = f => new Promise((r, j) => execFile("node", [path.join(root, "tool_apps_src/app-screenshots/render-set.mjs"), f, f + ".out", url], (e, o, x) => e ? j(new Error(x.slice(-400))) : r(f + ".out")));
	for (const [dev, sizes, frame, raw] of [["iphone", ["ios69"], "iphone", "iphone"], ["ipad", ["ipad13"], "tablet", "ipad"], ["play", ["play", "feature"], "android", "iphone"]]) {
		const f = path.join(st, `set-${dev}.json`); fs.writeFileSync(f, JSON.stringify({ name: cfg.name, sizes, style: { bg: "grad", frame, autoBrand: false, brand: S.brand, bold: 800, statusBar: dev !== "ipad" }, slides: S.shots.map((s, i) => ({ file: `raw/${raw}-${i + 1}.png`, head: s.head, sub: s.sub, layout: "top" })) }, null, 1));
		const o = await run(f), pics = fs.readdirSync(o, { recursive: true }).filter(x => x.endsWith(".png")).sort(); let n = 0;
		for (const p of pics) fs.copyFileSync(path.join(o, p), path.join(st, dev === "play" ? "android" : "ios", p.includes("feature") ? "feature-1024x500.png" : `${dev === "play" ? "phone" : dev}-${++n}.png`));
		fs.rmSync(o, { recursive: true }); console.log(dev, n);
	}
	web.close(); execFileSync("sips", ["-z", "512", "512", path.join(here, key, "icon.png"), "--out", path.join(st, "android", "icon-512.png")]);
}
process.exit(0);
