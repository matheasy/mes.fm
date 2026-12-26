/* node test/update.js : the "new version is ready" card (src/update.js) and a second Notes window, in the real program */
"use strict";
const { start, ok, sleep, done } = require("./drive.js"), http = require("http"), crypto = require("crypto"), U = require("../src/update.js");
ok(U.newer("1.0.10", "1.0.9") && !U.newer("1.0.1", "1.0.1") && !U.newer("1.0.0", "1.0.1"), "versions are compared as numbers");
ok(!U.pick({ notes: { v: "x" } }, "notes", "1.0.0") && !U.pick({}, "notes", "1.0.0") && !U.pick(null, "notes", "1.0.0"), "a broken file is ignored");
(async () => {
	const body = Buffer.alloc(300000, 7), good = crypto.createHash("sha256").update(body).digest("hex"); let sha = "0".repeat(64);
	const srv = http.createServer((q, r) => { if (q.url.startsWith("/latest")) r.end(JSON.stringify({ notes: { v: "9.0.0", what: "A test <b>version</b>", sha: { mac: sha, "mac-intel": sha, windows: sha } } })); else { r.setHeader("content-length", body.length); r.end(body); } });
	await new Promise(r => srv.listen(0, "127.0.0.1", r)); const base = "http://127.0.0.1:" + srv.address().port;
	const D = await start("notes", { env: { MES_DESK_UPDATE: base + "/latest", MES_DESK_DL: base + "/dl/" } });
	ok(await D.until("document.querySelector('.desk-upd')", "card", 12000), "the card shows");
	ok((await D.ev("return document.querySelector('.desk-upd').textContent")).includes("MES Notes 9.0.0 is ready"), "it names the version"); ok(await D.ev("return !document.querySelector('.desk-upd p b')"), "its words are text, not HTML");
	ok(await D.ev("const b=document.querySelector('#nt-bar > .desk-upb'),r=b&&b.getBoundingClientRect();return !!b&&r.width>60&&/Update to 9\\.0\\.0/.test(b.textContent)&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===b"), "the button is in the top bar and can be pressed");
	await D.ev("document.querySelector('.desk-upd .is-go').click()"); ok(await D.until("/not complete/.test(document.querySelector('.desk-upd p').textContent)", "refused"), "a file with another fingerprint is refused");
	sha = good; await D.ev("return MESDesk.call('update','look')"); await sleep(300); await D.ev("document.querySelector('.desk-upd .is-go').click()"); ok(await D.until("/Finder|installer/.test(document.querySelector('.desk-upd p').textContent)", "done"), "the right file is taken");
	await D.ev("[...document.querySelectorAll('.desk-upd button')].pop().click()"); ok(await D.ev("return !document.querySelector('.desk-upd')"), "Close takes it away");
	ok(await D.ev("return !!document.querySelector('.desk-upb')"), "the button stays after Close"); await D.ev("document.querySelector('.desk-upb').click()"); ok(await D.ev("return !!document.querySelector('.desk-upd')"), "the button opens the card again"); await D.ev("document.querySelector('.desk-upb').click()"); ok(await D.ev("return !document.querySelector('.desk-upd')"), "and closes it");
	await D.ev("return MESDesk.call('update','look')"); await sleep(300); ok(await D.ev("return document.querySelectorAll('.desk-upb').length===1&&document.querySelectorAll('.desk-upd').length===1"), "looking again does not double them"); await D.ev("[...document.querySelectorAll('.desk-upd button')].pop().click()");
	/* a page in a second window */
	await D.until("window.MESNotesApp && MESNotesApp.page()", "notes"); const id = await D.ev("const A=MESNotesApp,p=await A.newPage('Second one');await A.newPage('Third one');A.openIn(p.id,'win');return p.id");
	const w = await D.windows(2); ok(w.length === 2, "a second window opens"); const b = w.find(x => x !== D.first);
	ok(b && await b.until("MESNotesApp.page() && MESNotesApp.page().id==='" + id + "'", "page"), "it shows the page that was asked for"); ok(b && await b.until("document.querySelector('.desk-upb')", "button"), "the second window has the button too"); ok(await D.ev("return document.getElementById('nt-title').value") === "Third one", "the first window stays on its own page");
	if (b) { await b.ev("const A=MESNotesApp;A.addBlock({t:'text',x:60,y:140,w:300,html:'<div>hello from two</div>'});await A.flushAll()"); await D.ev("return MESNotesApp.openPage('" + id + "')"); ok(await D.until("/hello from two/.test(document.querySelector('#nt .nt-page').textContent)", "sync"), "what is written in one shows in the other"); }
	ok(await D.ev("const d=document.body.classList.contains('dark-mode');document.getElementById('nt-theme').click();for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,50));if(document.body.classList.contains('dark-mode')!==d)return true}return false"), "View > light / dark works"); 
	ok(!D.logs.length, "no errors", D.logs.slice(0, 3)); await D.end(); srv.close(); done();
})().catch(e => { console.log("FAIL", e.message); process.exit(1); });
