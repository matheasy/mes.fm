/* node test/recent-test.js [path of the app's program]: recent PDFs in the real app (hidden window, own data folder): the list, opening again by place,
   a moved file, a deleted file, taking one off, Clear all, "Remember" off, kept after a restart; and the Mac part (macos.node). ~10 s. Never touches the real default app. */
"use strict";
const { spawn } = require("child_process"), fs = require("fs"), os = require("os"), path = require("path"), L = require("../www/vendor/pdf-lib.min.js");
const bin = process.argv[2] || require("electron"), pre = process.argv[2] ? [] : [path.resolve(__dirname, "..")], PORT = 9850 + (process.pid % 140), MAC = process.platform === "darwin";
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "mespdf-rec-"))), env = Object.assign({}, process.env, { MES_PDF_DATA: path.join(dir, "data"), MES_PDF_HIDDEN: "1" });
const sleep = ms => new Promise(r => setTimeout(r, ms)), saved = () => JSON.parse(fs.readFileSync(path.join(dir, "data", "recent.json"), "utf8")); let n = 0, bad = 0;
function ok(c, m, x) { n++; if (!c) bad++; console.log((c ? "ok   " : "FAIL ") + m + (c || x === undefined ? "" : "  " + JSON.stringify(x))); }
async function make(name) { const d = await L.PDFDocument.create(); d.addPage([300, 300]).drawText(name.replace(/[^ -~]/g, "?"), { x: 20, y: 150, size: 12 }); const p = path.join(dir, name); fs.writeFileSync(p, await d.save()); return p; }
async function start(files) {
	const p = spawn(bin, [...pre, "--remote-debugging-port=" + PORT, ...files], { env, stdio: "ignore" }); let t, id = 0; const wait = {};
	for (let i = 0; i < 160 && !t; i++) { await sleep(150); try { t = (await (await fetch("http://127.0.0.1:" + PORT + "/json")).json()).find(x => x.type === "page" && /index\.html/.test(x.url)); } catch (e) {} } if (!t) throw new Error("the app did not start");
	const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; }); ws.onmessage = m => { m = JSON.parse(m.data); if (wait[m.id]) wait[m.id](m); };
	const ev = async x => { const r = (await new Promise(r => { wait[++id] = r; ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression: "(async()=>{" + x + "})()", awaitPromise: true, returnByValue: true, userGesture: true } })); })).result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description); return r.result.value; };
	const until = async (x, m) => { for (let i = 0; i < 60; i++) { if (await ev("return !!(" + x + ")")) return true; await sleep(100); } ok(false, "waited for " + m); return false; };
	await until("window.PD && window.MESPdfDesk && PD.recentHost", "the page"); return { ev, until, stop: async () => { p.kill("SIGKILL"); await sleep(500); } };
}
(async () => {
	let a;
	try {
		const f = []; for (let i = 1; i <= 11; i++) f.push(await make(i === 3 ? "Résumé & co.pdf" : "File " + i + ".pdf"));
		a = await start(f); await a.until("PD.openDocs().length === 11 && document.querySelectorAll('#pd-recmenu .pd-rec').length === 11", "eleven PDFs");
		ok(saved().list.length === 11 && saved().list[0].path === f[10], "every opened PDF is noted, newest first");
		await a.ev("document.getElementById('pd-recbtn').click(); await new Promise(r => setTimeout(r, 200))"); ok(await a.ev("const q = document.querySelector('#pd-recmenu .pd-rec-q'); q.value = 'resume'; q.dispatchEvent(new Event('input', { bubbles: true })); return [...document.querySelectorAll('#pd-recmenu .pd-rec:not([hidden]) b')].map(b => b.textContent).join()") === "Résumé & co.pdf", "Recent menu: the search box finds it");
		while (await a.ev("return PD.openDocs().length")) await a.ev("await PD.closeTab(); await new Promise(r => setTimeout(r, 60))");
		await a.until("!document.getElementById('pd-recent').hidden", "the list on the start screen"); await a.stop();

		a = await start([]); await a.until("document.querySelectorAll('#pd-recent .pd-rec').length === 11", "the list after a restart"); ok(true, "the list is kept after a restart");
		ok(await a.ev("return MESPdfDesk.read(" + JSON.stringify(f[0]) + ").then(() => 'read', () => 'no')") === "no", "being in the list alone does not let the page read a file");
		fs.appendFileSync(f[1], "\n% newer\n"); const size = fs.statSync(f[1]).size;
		await a.ev("document.querySelector('#pd-recent [data-rk=\"" + f[1] + "\"]').click()"); await a.until("PD.doc && PD.doc.name === 'File 2.pdf'", "a PDF from the list");
		ok(await a.ev("return !!PD.doc.home && PD.doc.srcs[0].bytes.length") === size, "opened from its place on the disk: as it is now, and Save knows the file"); ok(saved().list[0].path === f[1], "and it is on top now");
		const sub = path.join(dir, "Moved here"); fs.mkdirSync(sub);
		if (MAC) {
			fs.renameSync(f[4], path.join(sub, "New name.pdf")); await a.ev("return MESPdfDesk.openRecent(" + JSON.stringify(f[4]) + ")"); await a.until("PD.doc.name === 'New name.pdf'", "the moved PDF"); ok(!saved().list.some(x => x.path === f[4]) && saved().list.length === 11, "a moved and renamed PDF is still found");
		}
		fs.rmSync(f[6]); ok(/File 7\.pdf is not there any more/.test(await a.ev("return MESPdfDesk.openRecent(" + JSON.stringify(f[6]) + ").then(() => '', e => e.message)")), "a deleted PDF: says so"); ok(saved().list.some(x => x.path === f[6]), "and stays until it is taken off");
		await a.ev("document.querySelector('#pd-recmenu [data-rx=\"" + f[6] + "\"]').click()"); await a.until("!document.querySelector('[data-rk=\"" + f[6] + "\"]')", "one taken off"); ok(saved().list.length === 10 && fs.existsSync(f[7]), "taken off the list");
		await a.ev("document.querySelector('#pd-recmenu [data-rclear]').click(); await new Promise(r => setTimeout(r, 100)); document.querySelector('[data-ask=yes]').click()"); await a.until("!document.querySelectorAll('.pd-rec').length", "Clear all"); ok(saved().list.length === 0 && fs.existsSync(f[0]), "Clear all empties the list, not the disk");
		await a.ev("const c = document.getElementById('pd-reckeep'); c.checked = false; c.dispatchEvent(new Event('change'))"); await sleep(300); await a.ev("return PD.saveHome()"); ok(saved().off && !saved().list.length, "Remember off: nothing is noted");
		// the page you were on: closed and opened again, and after a restart (before that "Remember" is switched on again)
		await a.ev("const c = document.getElementById('pd-reckeep'); c.checked = true; c.dispatchEvent(new Event('change'))"); await sleep(300);
		{
			const L2 = await L.PDFDocument.create(); for (let i = 0; i < 15; i++) L2.addPage([600, 800]); const long = path.join(dir, "Long.pdf"); fs.writeFileSync(long, await L2.save());
			await a.stop(); a = await start([long]); await a.until("PD.doc && PD.doc.name === 'Long.pdf' && PD.doc._placed", "the long PDF");
			await a.ev("const v = document.getElementById('pd-view'); v.scrollTop = document.getElementById('pd-pages').children[8].offsetTop + 40"); await sleep(900); ok(await a.ev("return PD.cur") === 8, "on page 9");
			await a.ev("await PD.closeTab()"); await a.until("/page 9 of 15/.test(document.getElementById('pd-recent').textContent)", "the page in the list"); ok(true, "the start screen lists it with its page");
			await a.ev("document.querySelector('#pd-recent .pd-rec-o').click()"); await a.until("PD.doc && PD.doc._placed", "opened again"); ok(await a.ev("return PD.cur") === 8, "opens on that page again");
			await sleep(6000); await a.stop(); a = await start([long]); await a.until("PD.doc && PD.doc._placed", "opened after a restart"); ok(await a.ev("return PD.cur") === 8, "and after a restart of the program", await a.ev("return [PD.cur, localStorage['mes-pdf-editor:places']]"));
		}
		await a.ev("return MESPdfDesk.help()"); ok(/make default/.test(fs.readFileSync(path.join(dir, "data", "outside.log"), "utf8")), "the default button reaches the program");
		ok(typeof (await a.ev("return MESPdfDesk.isDefault()")) === (MAC ? "boolean" : "object"), "it knows whether it is the default");
	} catch (e) { bad++; console.log("FAIL", e.message); }
	if (a) await a.stop(); fs.rmSync(dir, { recursive: true, force: true }); console.log(n - bad + "/" + n + " passed"); process.exit(bad ? 1 : 0);
})();
