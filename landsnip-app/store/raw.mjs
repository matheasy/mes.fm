/* Raw store pictures of the app's own www/ in headless Chrome (the computer steers the player: g.auto). node store/raw.mjs [port]
   Needs `python3 -m http.server 8438 --bind 127.0.0.1` in landsnip-app/www. Writes store/raw/*.png (1320 x 2868).
   Then, with a server for mes.fm on 8437: node ../tool_apps_src/app-screenshots/render-set.mjs store/captioned-set.json <out> http://127.0.0.1:8437/app-screenshots/ */
import { spawn } from "node:child_process"; import { writeFileSync, mkdtempSync } from "node:fs"; import { join, dirname } from "node:path"; import { tmpdir } from "node:os"; import { fileURLToPath } from "node:url";
const dir = join(dirname(fileURLToPath(import.meta.url)), "raw"), url = "http://127.0.0.1:" + (process.argv[2] || 8438) + "/index.html", port = 9300 + Math.floor(Math.random() * 400), sleep = ms => new Promise(r => setTimeout(r, ms));
const p = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=" + port, "--user-data-dir=" + mkdtempSync(join(tmpdir(), "meslsn-")), "--no-first-run", "about:blank"], { stdio: "ignore" });
let list; for (let i = 0; i < 80; i++) { try { list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (list.length) break; } catch (e) {} await sleep(250); }
const ws = new WebSocket(list.find(t => t.type === "page").webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
const send = (method, params = {}) => new Promise(res => { const i = ++id; pend[i] = d => res(d.result || {}); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async e => { const r = await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600)); return r.result.value; };
/* play games until one looks good: at least `pct` % of the map, out on a trail, a rival near */
const scene = (map, mode, skin, trail, pct) => `(async function(){ var D = MESSnipDebug, S = D.S; Object.assign(S, {map:"${map}", mode:"${mode}", lv:2, skin:"${skin}", trail:"${trail}", fx:"confetti", two:false, tips:9, calm:false, coins:164}); S.own["skin:${skin}"] = 1; S.own["trail:${trail}"] = 1;
	for (var n = 0; n < 40; n++) { D.play(); var g = D.run().g, i, q; g.auto = true; for (i = 0; i < 900 && !g.over; i++) { D.step(160); q = g.p[0]; if (q.alive && g.cnt[1] / g.free * 100 > ${pct} && q.out && q.tr.length > 40 && g.p.some(function (e) { return e !== q && e.alive && Math.hypot(e.x - q.x, e.y - q.y) < 17; })) { document.getElementById("ls-tip").hidden = true; D.step(16); return n + ":" + (g.cnt[1] / g.free * 100).toFixed(1); } } } return "none"; })()`;
try {
	await send("Emulation.setDeviceMetricsOverride", { width: 440, height: 956, deviceScaleFactor: 3, mobile: true }); await send("Emulation.setTouchEmulationEnabled", { enabled: true });
	await send("Page.navigate", { url }); await sleep(2500);
	await ev(`(function(){ var s = document.createElement("style"); s.textContent = "#ls .ls-hud{top:66px !important}#ls .ls-ov{padding-top:70px !important}"; document.head.appendChild(s); requestAnimationFrame = function () { return 0; }; return 1; })()`);
	const shots = [["1-land", scene("meadow", "classic", "a-fox", "rainbow", 9)], ["2-candy", scene("candy", "classic", "a-unicorn", "plain", 9)], ["4-night", scene("night", "party", "f-pizza", "plain", 9)],
		["3-skins", `(function(){ MESSnipDebug.home(); MESSnipDebug.shop(); document.querySelector("[data-tab=Animals]").click(); return 1; })()`],
		["5-menu", `(function(){ MESSnipDebug.S.map = "random"; MESSnipDebug.S.skin = "a-panda"; MESSnipDebug.S.own["skin:a-panda"] = 1; MESSnipDebug.home(); MESSnipDebug.step(3000); return 1; })()`]];
	for (const [n, js] of shots) { console.log(n, await ev(js)); await sleep(400); const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(dir, n + ".png"), Buffer.from(r.data, "base64")); }
} finally { ws.close(); p.kill(); }
