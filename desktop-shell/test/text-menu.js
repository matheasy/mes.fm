/* node test/text-menu.js : the right-click menu of a text in the real MES Notes (hidden): suggestions for an underlined word, copy and paste, none for the pen's side button.
   Needs python3 build-www.py notes first. */
"use strict";
const { start, sleep, ok, done } = require("./drive.js"), fs = require("fs"), path = require("path");
(async () => {
	const D = await start("notes"), ev = D.ev, U = path.join(D.dir, "data"), log = () => { try { return fs.readFileSync(path.join(U, "menu.log"), "utf8").trim().split("\n").map(x => JSON.parse(x)); } catch (e) { return []; } };
	try {
		await D.until("window.MESNotesApp&&MESNotesApp.page&&MESNotesApp.page()", "the notes"); await sleep(900); await D.first.size(1240, 860, false);
		await ev("const t=document.querySelector('.nt-tx[contenteditable],.nt-tx');t.innerHTML='<p>zzqxkw recieve plain word</p>';t.focus();return 1");
		const spot = w => ev(`const t=document.querySelector('.nt-tx'),n=document.createTreeWalker(t,4).nextNode(),r=document.createRange(),i=n.data.indexOf(${JSON.stringify(w)});r.setStart(n,i);r.setEnd(n,i+${w.length});const b=r.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]`);
		const click = async (w, btn) => { const [x, y] = await spot(w), n = log().length; for (const type of ["mousePressed", "mouseReleased"]) await D.cdp("Input.dispatchMouseEvent", { type, x, y, button: btn || "right", buttons: type === "mousePressed" ? (btn ? 1 : 2) : 0, clickCount: 1 }); await sleep(500); const l = log(); return l.length > n ? l[l.length - 1] : null; };
		await click("word", "left"); await D.first.type(" "); await sleep(1200);
		let m = null; for (let i = 0; i < 6 && !(m && m.includes("receive")); i++) { m = await click("recieve"); await sleep(500); }
		ok(m && m.includes("receive"), "an underlined word gets suggestions", m); ok(m && m.some(x => /^Add “recieve” to the Dictionary/.test(x)) && m.includes("Underline Unknown Words") && m.includes("Paste"), "and Add to the Dictionary, Paste and the switch", m);
		fs.writeFileSync(path.join(U, "menu-pick"), "receive"); await click("recieve"); await sleep(400); ok(/zzqxkw receive/.test(await ev("return document.querySelector('.nt-tx').innerText")), "picking one replaces the word", await ev("return document.querySelector('.nt-tx').innerText")); ok(/receive/.test(await ev("await new Promise(r=>setTimeout(r,700));return JSON.stringify(MESNotesApp.page())")), "and the note is saved with it");
		m = await click("plain"); ok(m && !m.some(x => /Dictionary/.test(x)) && m.includes("Select All"), "a known word: only cut, copy, paste", m);
		fs.writeFileSync(path.join(U, "menu-pick"), "Underline Unknown Words"); await click("plain"); await sleep(700); ok(JSON.parse(fs.readFileSync(path.join(U, fs.readdirSync(U).find(f => /^(settings|desk).*\.json$/.test(f)) || "settings.json"), "utf8")).spellOff === true, "the switch is remembered", fs.readdirSync(U));
		await ev("const s=document.getElementById('nt-stage'),r=document.querySelector('.nt-tx').getBoundingClientRect();for(let i=0;i<4;i++)document.getElementById('nt-page').dispatchEvent(new PointerEvent('pointermove',{pointerType:'pen',pointerId:9,bubbles:true,buttons:0,clientX:r.left+20+i,clientY:r.top+8}));return 1"); m = await click("plain"); ok(m === null, "the pen's side button gets no menu: it is the lasso", m);
		ok(!D.logs.length, "no errors in the page", D.logs.slice(0, 3));
	} catch (e) { ok(false, String(e && e.stack || e)); console.log(D.logs); } finally { await D.end(); } done();
})();
