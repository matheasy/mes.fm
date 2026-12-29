/* started by test/sandbox.sh */
"use strict";
const { execFileSync, spawnSync } = require("child_process"), fs = require("fs"), path = require("path"), L = require("../www/vendor/pdf-lib.min.js"), [A, T] = process.argv.slice(2), PORT = 9700 + (process.pid % 100);
const sleep = ms => new Promise(r => setTimeout(r, ms)); let n = 0, bad = 0; const ok = (c, m, x) => { n++; if (!c) bad++; console.log((c ? "ok   " : "FAIL ") + m + (c || x === undefined ? "" : "  " + JSON.stringify(x))); };
const kill = async () => { spawnSync("pkill", ["-f", A + "/Contents/MacOS/"]); await sleep(1200); };
async function start(files) {
	execFileSync("open", ["-g", "-n", "-a", A, "--env", "MES_PDF_HIDDEN=1", ...files, "--args", "--remote-debugging-port=" + PORT]); let t, id = 0; const wait = {};
	for (let i = 0; i < 80 && !t; i++) { await sleep(200); try { t = (await (await fetch("http://127.0.0.1:" + PORT + "/json")).json()).find(x => /index\.html/.test(x.url)); } catch (e) {} } if (!t) throw new Error("did not start");
	const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; }); ws.onmessage = m => { m = JSON.parse(m.data); if (wait[m.id]) wait[m.id](m); };
	const ev = async x => { const r = (await new Promise(r => { wait[++id] = r; ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression: "(async()=>{" + x + "})()", awaitPromise: true, returnByValue: true, userGesture: true } })); })).result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description); return r.result.value; };
	const until = async x => { for (let i = 0; i < 50; i++) { if (await ev("return !!(" + x + ")")) return true; await sleep(100); } return false; }; await until("window.PD && PD.recentHost"); return { ev, until };
}
(async () => {
	try {
		const mk = async nm => { const d = await L.PDFDocument.create(); d.addPage(); const f = path.join(T, nm); fs.writeFileSync(f, await d.save()); return f; }, f = await mk("Boxed.pdf"), g = await mk("Other.pdf");
		let a = await start([f]); await a.ev("return MESPdfDesk.keepRecent(true)"); ok(await a.until("PD.doc && PD.doc.name === 'Boxed.pdf'"), "opened from Finder");
		ok((await a.ev("return MESPdfDesk.recent()")).some(x => x.path === f), "noted"); ok(typeof await a.ev("return MESPdfDesk.isDefault()") === "boolean", "macos.node works in the sandbox");
		const no = await a.ev("return MESPdfDesk.pathFor(new File([], 'x')).then(String)"); ok(no === "", "no path for a file that is not on the disk"); await kill();
		a = await start([]); const again = await a.ev("return MESPdfDesk.openRecent(" + JSON.stringify(f) + ").then(() => '', e => e.message)"); ok(!again && await a.until("PD.doc && PD.doc.name === 'Boxed.pdf'"), "opens again after a restart", again);
		ok(await a.ev("PD.addAnnot(PD.doc.pages[0], { t: 'rect', x: 1, y: 1, w: 50, h: 50, fill: '#00ff00' }); PD.commit(); return PD.saveHome()") === true, "and can be saved"); await kill();
		const m = path.join(T, "Moved.pdf"); fs.renameSync(f, m); a = await start([]); const mv = await a.ev("return MESPdfDesk.openRecent(" + JSON.stringify(f) + ").then(() => '', e => e.message)"); ok(!mv && await a.until("PD.doc && PD.doc.name === 'Moved.pdf'"), "a moved PDF too", mv);
		await a.ev("return MESPdfDesk.openRecent(" + JSON.stringify(g) + ")"); await sleep(400); ok(await a.ev("return PD.openDocs().length") === 1, "a PDF that is not in the list does not open");
		await a.ev("return MESPdfDesk.forgetRecent('')");
	} catch (e) { bad++; console.log("FAIL", e.message); } await kill(); console.log(n - bad + "/" + n + " passed"); process.exit(bad ? 1 : 0);
})();
