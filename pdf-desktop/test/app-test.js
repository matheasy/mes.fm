/* node test/app-test.js [path of the app's program] : drives the real app over CDP with its own data folder and a hidden window: opens PDFs
   at launch and while running, edits, saves into the same file, checks what is in it, the unsaved list and the tabs. ~20 s. */
"use strict";
const { spawn, spawnSync } = require("child_process"), fs = require("fs"), os = require("os"), path = require("path");
const L = require("../www/vendor/pdf-lib.min.js"), APP = path.resolve(__dirname, "..");
const bin = process.argv[2] || require("electron"), pre = process.argv[2] ? [] : [process.env.APP_DIR || APP], PORT = 9300 + (process.pid % 500);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mespdf-app-")), env = Object.assign({}, process.env, { MES_PDF_DATA: path.join(dir, "data"), MES_PDF_HIDDEN: "1", MES_PDF_DOWNLOADS: dir });
const sleep = ms => new Promise(r => setTimeout(r, ms)); let n = 0, bad = 0;
function ok(c, m, x) { n++; if (!c) bad++; console.log((c ? "ok   " : "FAIL ") + m + (c || x === undefined ? "" : "  " + JSON.stringify(x))); }
async function make(name, pages) {
	const d = await L.PDFDocument.create(); d.setTitle("Title of " + name); const f = await d.embedFont(L.StandardFonts.Helvetica);
	for (let i = 0; i < pages; i++) d.addPage([612, 792]).drawText("Page " + (i + 1), { x: 60, y: 700, size: 28, font: f });
	d.getForm().createTextField("full.name").addToPage(d.getPage(0), { x: 60, y: 600, width: 250, height: 24 });
	const p = path.join(dir, name); fs.writeFileSync(p, await d.save()); return p;
}
(async () => {
	const a = await make("Form one.pdf", 3), b = await make("två.pdf", 1), c = await make("three.pdf", 2), size0 = fs.statSync(a).size;
	const p = spawn(bin, [...pre, "--remote-debugging-port=" + PORT, a], { env, stdio: ["ignore", "ignore", "pipe"] }); let err = ""; p.stderr.on("data", d => { err += d; });
	let ws, id = 0; const wait = {}, logs = [];
	try {
		let t; for (let i = 0; i < 160 && !t; i++) { await sleep(250); try { t = (await (await fetch("http://127.0.0.1:" + PORT + "/json")).json()).find(x => x.type === "page" && /index\.html/.test(x.url)); } catch (e) {} }
		if (!t) throw new Error("the app did not start: " + err.slice(-600));
		ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
		ws.onmessage = m => { m = JSON.parse(m.data); if (wait[m.id]) wait[m.id](m); else if (m.method === "Runtime.exceptionThrown") logs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); else if (m.method === "Log.entryAdded" && m.params.entry.level === "error") logs.push(m.params.entry.text); };
		const cdp = (method, params = {}) => new Promise(r => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
		await cdp("Runtime.enable"); await cdp("Log.enable");
		const ev = async x => { const r = (await cdp("Runtime.evaluate", { expression: "(async()=>{" + x + "})()", awaitPromise: true, returnByValue: true, userGesture: true })).result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description); return r.result.value; };
		const until = async (x, m) => { for (let i = 0; i < 60; i++) { if (await ev("return !!(" + x + ")")) return true; await sleep(150); } ok(false, "waited for " + m); return false; };
		await until("window.PD && PD.doc && PD.doc.home", "the first PDF");
		ok(await ev("return PD.doc.name + PD.doc.pages.length + PD.doc.home.name") === "Form one.pdf3Form one.pdf", "PDF given at launch is open and knows its file");
		/* while it runs: a second start hands its files over */
		spawnSync(bin, [...pre, path.basename(b), c], { env, cwd: dir, timeout: 15000 });
		await until("PD.openDocs().length === 3", "three tabs");
		ok(JSON.stringify(await ev("return PD.openDocs().map(d => d.name)")) === JSON.stringify(["Form one.pdf", "två.pdf", "three.pdf"]), "two more PDFs from a second start: one tab each", await ev("return PD.openDocs().map(d => d.name)"));
		spawnSync(bin, [...pre, a], { env, cwd: dir, timeout: 15000 }); await until("PD.doc.name === 'Form one.pdf'", "the open tab");
		ok(await ev("return PD.openDocs().length") === 3, "a PDF that is already open is shown, not opened twice");
		/* mes.fm/pdf's "Open in app": the PDF arrives in Downloads a moment after the link; and the way back */
		const link = await make("from site.pdf", 1), bytes = fs.readFileSync(link); fs.rmSync(link);
		spawnSync(bin, [...pre, "mespdf://open?name=from%20site.pdf&size=" + bytes.length], { env, cwd: dir, timeout: 15000 }); await sleep(700); fs.writeFileSync(link, bytes);
		await until("PD.doc.name === 'from site.pdf'", "the PDF from the site"); ok(await ev("return PD.openDocs().length === 4 && !!PD.doc.home"), "a PDF sent by mes.fm/pdf opens and knows its file");
		ok(await ev("return document.getElementById('pd-openin').textContent") === "\u2197 Open on mes.fm", "the button says Open on mes.fm"); await ev("await PD.openOnWeb(); return 1");
		ok(fs.readFileSync(path.join(dir, "data", "outside.log"), "utf8").trim() === "https://mes.fm/pdf#open=from%20site.pdf", "Open on mes.fm opens the page with the file's name"); await ev("await PD.closeTab(); await PD.showDoc(PD.openDocs()[0]); return 1");
		/* edit and save into the same file */
		await ev("PD.addAnnot(PD.doc.pages[1], { t: 'rect', x: 100, y: 100, w: 200, h: 80, fill: '#ffd54f' }); PD.commit();");
		ok(await ev("return PD.dirty && PD.dirtyDocs().length === 1"), "an edit counts as unsaved"); ok(await ev("return PD.saveHome()") === true, "saved"); ok(!(await ev("return PD.dirty")), "nothing unsaved after it");
		const d = await L.PDFDocument.load(fs.readFileSync(a), { updateMetadata: false });
		ok(d.getPageCount() === 3 && fs.statSync(a).size !== size0, "the file on disk has the change"); ok(d.getTitle() === "Title of Form one.pdf", "its title is kept", d.getTitle()); ok(d.getForm().getFields().length === 1, "its fillable field is kept");
		await ev("PD.addAnnot(PD.doc.pages[1], { t: 'rect', x: 100, y: 300, w: 20, h: 20, fill: '#ff0000' }); PD.commit(); return PD.saveHome()"); ok(!(await ev("return PD.dirty")), "a second save works");
		/* changed by another program */
		await sleep(30); fs.appendFileSync(a, "\n"); await ev("PD.commit(); PD.dirty = true; window.__r = PD.saveHome(); return 1"); await until("!document.getElementById('pd-modal').hidden", "the question");
		ok(/changed by another program/.test(await ev("return document.getElementById('pd-dlg').textContent")), "asks when another program changed the file"); const before = fs.readFileSync(a); await ev("document.querySelector('[data-ask=no]').click(); return window.__r"); ok(before.equals(fs.readFileSync(a)), "Cancel writes nothing");
		/* deleting a page really takes it out */
		await ev("await PD.showDoc(PD.openDocs()[2]); PD.doc.pages.splice(0, 1); PD.commit(); PD.layout(); return PD.saveHome()"); ok((await L.PDFDocument.load(fs.readFileSync(c))).getPageCount() === 1, "a deleted page is gone from the file");
		/* closing a changed tab */
		await ev("await PD.showDoc(PD.openDocs()[1]); PD.addAnnot(PD.doc.pages[0], { t: 'rect', x: 1, y: 1, w: 50, h: 50, fill: '#00ff00' }); PD.commit(); window.__c = PD.closeTab(); return 1"); await until("!document.getElementById('pd-modal').hidden", "the close question");
		const b0 = fs.readFileSync(b); await ev("document.querySelector('[data-ask=save]').click(); return window.__c.then(() => 1)"); ok(!b0.equals(fs.readFileSync(b)) && await ev("return PD.openDocs().length") === 2, "closing a changed tab: Save saves and closes it");
		/* the page may not read other files */
		ok(/not opened here/.test(await ev("return MESPdfDesk.read('/etc/hosts').catch(e => e.message)")), "the page can't read files that were not opened");
		/* scanned PDFs: the text reader works without the internet */
		const words = await ev("await PD.ensureLibs(); const s = document.createElement('script'); s.src = 'vendor/tess/tesseract.min.js'; await new Promise(r => { s.onload = r; document.head.appendChild(s); }); const w = await Tesseract.createWorker('eng', 1, { workerPath: location.origin + '/vendor/tess/worker.min.js', corePath: location.origin + '/vendor/tess/tesseract-core-simd-lstm.wasm.js', langPath: location.origin + '/vendor/tess', workerBlobURL: false, cacheMethod: 'none' }); const c = document.createElement('canvas'); c.width = 500; c.height = 120; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 500, 120); x.fillStyle = '#000'; x.font = '60px Helvetica, Arial'; x.fillText('Hello reader', 40, 80); const r = await w.recognize(c); await w.terminate(); return r.data.text.trim()");
		ok(words === "Hello reader", "offline text reader (OCR)", words);
		if (process.env.SHOT) { await ev("await PD.showDoc(PD.openDocs()[0]); await new Promise(r => setTimeout(r, 1200)); return 1"); const s = await cdp("Page.captureScreenshot", { format: "png" }); if (s.result) fs.writeFileSync(process.env.SHOT, Buffer.from(s.result.data, "base64")); }
		ok(!logs.length, "no errors in the page", logs);
	} catch (e) { bad++; console.log("FAIL", e.message, logs); }
	p.kill("SIGKILL"); await sleep(400); fs.rmSync(dir, { recursive: true, force: true });
	console.log(n - bad + "/" + n + " passed"); process.exit(bad ? 1 : 0);
})();
