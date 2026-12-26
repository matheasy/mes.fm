/* Raw store pictures of the app's own www/ in headless Chrome. node store/raw.mjs [port]
   Needs `python3 -m http.server 8439 --bind 127.0.0.1` in dyeburst-app/www. Writes store/raw/*.png (1320 x 2868).
   Then, with a server for mes.fm on 8451: node ../tool_apps_src/app-screenshots/render-set.mjs store/captioned-set.json <out> http://127.0.0.1:8451/app-screenshots/ */
import { spawn } from "node:child_process"; import { writeFileSync, mkdtempSync } from "node:fs"; import { join, dirname } from "node:path"; import { tmpdir } from "node:os"; import { fileURLToPath } from "node:url";
const dir = join(dirname(fileURLToPath(import.meta.url)), "raw"), url = "http://127.0.0.1:" + (process.argv[2] || 8439) + "/index.html", port = 9300 + Math.floor(Math.random() * 400), sleep = ms => new Promise(r => setTimeout(r, ms));
const p = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=" + port, "--user-data-dir=" + mkdtempSync(join(tmpdir(), "mesdy-")), "--no-first-run", "about:blank"], { stdio: "ignore" });
let list; for (let i = 0; i < 80; i++) { try { list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (list.length) break; } catch (e) {} await sleep(250); }
const ws = new WebSocket(list.find(t => t.type === "page").webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
const send = (method, params = {}) => new Promise(res => { const i = ++id; pend[i] = d => res(d.result || {}); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async e => { const r = await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600)); return r.result.value; };
try {
	await send("Emulation.setDeviceMetricsOverride", { width: 440, height: 956, deviceScaleFactor: 3, mobile: true }); await send("Emulation.setTouchEmulationEnabled", { enabled: true });
	await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] }); await send("Page.navigate", { url }); await sleep(2500);
	await ev(`(function(){ var s = document.createElement("style"); s.textContent = "#db .db-view.mes-pfill{padding-top:62px !important;padding-bottom:14px !important}"; document.head.appendChild(s); return 1; })()`); await sleep(300);
	const board = (lv, look, extra) => `(function(){ var D = MESDyeDebug; D.S.any = true; document.getElementById("db-hmenu").click(); document.querySelector('#db-ov [data-l="${lv}"]').click(); document.getElementById("db-tip").hidden = true; D.S.look = ${JSON.stringify(look)}; document.querySelector('[data-tool="aim"]'); D.run.g.coins = 148; D.run.g.sc = 2340; ${extra || ""}; return 1; })()`;
	const pick = th => `document.querySelector(".db-tool--look").click(); document.querySelector('#db-ov [data-o="th:${th}"]').click();`, shut = `document.querySelector("#db-ov .db-x").click();`, ink = { sh: "round", fi: "ink", bg: "paper" };
	const shots = [["1-ink", board(24, ink, pick("ink") + shut + "D.run.aim = 640")], ["2-dye", board(38, ink, pick("ink") + shut + `document.querySelector('[data-tool="dye"]').click()`)], ["3-look", board(30, ink, pick("ink"))], ["4-hearts", board(41, ink, pick("hearts") + shut + "D.run.aim = 960")], ["5-dark", `document.body.classList.add("dark-mode");` + board(57, ink, pick("ink") + shut + "D.run.aim = 700")]];
	for (const [n, js] of shots) { console.log(n, await ev(js)); await sleep(700); const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(dir, n + ".png"), Buffer.from(r.data, "base64")); }
} finally { ws.close(); p.kill(); }
