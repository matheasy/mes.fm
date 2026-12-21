/* node test/close-test.js : quitting with an unsaved PDF asks; Save all writes it, Don't save doesn't, Cancel keeps the app open. ~15 s */
"use strict";
const { spawn } = require("child_process"), fs = require("fs"), os = require("os"), path = require("path"), L = require("../www/vendor/pdf-lib.min.js");
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function run(answer, k) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mespdf-close-")), f = path.join(dir, "a.pdf"), log = path.join(dir, "log"), port = 9900 + k; fs.writeFileSync(log, "");
	const d = await L.PDFDocument.create(); d.addPage([300, 300]); fs.writeFileSync(f, await d.save()); const before = fs.readFileSync(f);
	const p = spawn(require("electron"), ["--remote-debugging-port=" + port, path.join(__dirname, "close-main.js"), f], { env: Object.assign({}, process.env, { MES_PDF_DATA: path.join(dir, "data"), MES_PDF_HIDDEN: "1", MES_PDF_ANSWER: String(answer), MES_PDF_LOG: log }), stdio: "ignore" });
	let code = null; p.on("exit", c => { code = c === null ? "signal" : c; }); let w = null;
	for (let i = 0; i < 100 && !w; i++) { await sleep(200); try { const t = (await (await fetch("http://127.0.0.1:" + port + "/json")).json()).find(x => /index\.html/.test(x.url)); if (t) { w = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => { w.onopen = r; }); } } catch (e) {} }
	const ev = x => new Promise(r => { w.onmessage = m => r(JSON.parse(m.data).result.result.value); w.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: x, awaitPromise: true, returnByValue: true } })); });
	for (let i = 0; i < 60 && !(await ev("!!(window.PD && PD.doc && PD.doc.home)")); i++) await sleep(200);
	await ev("PD.addAnnot(PD.doc.pages[0], { t: 'rect', x: 10, y: 10, w: 50, h: 50, fill: '#ff0000' }); PD.commit(); new Promise(r => setTimeout(r, 400))");
	p.kill("SIGTERM"); for (let i = 0; i < 25 && code === null; i++) await sleep(200);   /* a polite quit, like Cmd+Q */
	const out = { asked: fs.readFileSync(log, "utf8").trim(), quit: code !== null, written: !before.equals(fs.readFileSync(f)) }; if (code === null) p.kill("SIGKILL"); await sleep(300); fs.rmSync(dir, { recursive: true, force: true }); return out;
}
(async () => {
	const want = [["Save", 0, { quit: true, written: true }], ["Cancel", 1, { quit: false, written: false }], ["Don't save", 2, { quit: true, written: false }]]; let bad = 0;
	const got = await Promise.all(want.map((x, i) => run(x[1], i)));
	want.forEach((x, i) => { const g = got[i], ok = g.asked === "Save the changes to a.pdf?" && g.quit === x[2].quit && g.written === x[2].written; if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + x[0], JSON.stringify(g)); }); process.exit(bad ? 1 : 0);
})();
