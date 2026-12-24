/* Raw store pictures of MES Music: its own www/ in headless Chrome, with the sound off.   node music-app/shots.mjs [port of a server with www/ = 8474]
   Writes music-app/store/raw/{iphone,ipad}-N.png; then python3 music-app/make-shots.py puts them in phone frames with a caption */
import { spawn } from "node:child_process"; import { writeFileSync, mkdtempSync, mkdirSync } from "node:fs"; import { join, dirname } from "node:path"; import { tmpdir } from "node:os"; import { fileURLToPath } from "node:url"; import sc from "./scenes.js";
const here = dirname(fileURLToPath(import.meta.url)), out = join(here, "store", "raw"), site = "http://127.0.0.1:" + (process.argv[2] || 8474), sleep = ms => new Promise(r => setTimeout(r, ms)); mkdirSync(out, { recursive: true });
const ORDER = [["beat", "light"], ["chord", "light"], ["circle", "light"], ["tuner", "light"], ["map", "dark"], ["wheel", "dark"]];
async function one(dev, w, h, dpr, pad) {
	const port = 9300 + Math.floor(Math.random() * 600), p = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--remote-debugging-port=" + port, "--user-data-dir=" + mkdtempSync(join(tmpdir(), "mesmu-")), "--no-first-run", "about:blank"], { stdio: "ignore" });
	try {
		let list = []; for (let i = 0; i < 80 && !list.length; i++) { try { list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); } catch (e) { } await sleep(250); }
		const ws = new WebSocket(list.find(t => t.type === "page").webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
		ws.onmessage = m => { const d = JSON.parse(m.data); if (pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
		const send = (method, params = {}) => new Promise(res => { const i = ++id; pend[i] = d => { if (d.error) console.log(method, d.error.message); res(d.result || {}); }; ws.send(JSON.stringify({ id: i, method, params })); });
		const ev = async e => { const r = await send("Runtime.evaluate", { expression: `(async()=>{${e}})()`, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(dev + " " + r.exceptionDetails.exception.description); };
		await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dpr, mobile: true }); await send("Emulation.setTouchEmulationEnabled", { enabled: true });
		await send("Emulation.setSafeAreaInsetsOverride", { insets: { top: pad, bottom: 24, left: 0, right: 0 } }); await send("Page.navigate", { url: site + "/index.html" }); await sleep(2500);
		for (let i = 0; i < ORDER.length; i++) { const [k, mode] = ORDER[i]; await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: mode }] }); await ev(sc.S[k]); if (k === "beat") await ev(sc.swing);
			const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(out, `${dev}-${i + 1}.png`), Buffer.from(r.data, "base64")); }
		ws.close(); console.log(dev, ORDER.length);
	} finally { p.kill(); }
}
await Promise.all([one("iphone", 440, 956, 3, 58), one("ipad", 1032, 1376, 2, 26)]);
