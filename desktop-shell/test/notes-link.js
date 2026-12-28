/* node test/notes-link.js : MES Notes, the link button on words that hold an address. The address turned into a link while the window was open,
   the place of the words was lost and a second link stood at the start of the line. Needs python3 build-www.py notes first. */
"use strict";
const { start, sleep, ok, done } = require("./drive.js");
(async () => {
	const D = await start("notes"), ev = D.ev; await D.until("window.MESNotesApp&&MESNotesApp.page&&MESNotesApp.page()", "the notes"); await sleep(800); await D.first.size(1300, 900, false); await D.first.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });   // a hidden window gets no blur otherwise, and the blur is the point
	const U = "https://mes.fm/3d-graphing-calculator?s=eyJy%2Bab", T = "Here is a graph: https://mes.fm/3d...";
	async function go(html, sel, words, act) {
		await ev("MESNotesApp.newPage();return 1"); await sleep(250); await ev("MESNotesApp.addBlock({t:'text',x:60,y:140,w:600,html:''});document.querySelector('#nt [data-tool=type]').click();const t=document.querySelector('#nt .nt-tx');t.focus();t.innerHTML=" + JSON.stringify(html) + ";const r=document.createRange();" + sel + "const s=getSelection();s.removeAllRanges();s.addRange(r);return 1"); await sleep(120);
		await ev("document.querySelector('#nt-fmt [data-cmd=link]').click();return 1"); await sleep(150); const w = await ev("return (document.querySelector('#nt .nt-ask [data-w]')||{}).value");
		await ev("const d=document.querySelector('#nt .nt-ask'),w=d.querySelector('[data-w]');" + (words == null ? "" : "w.value=" + JSON.stringify(words) + ";") + "d.querySelector('[data-v]').value=" + JSON.stringify(U) + ";d.querySelector('" + (act || "[data-ok]") + "').click();return 1"); await sleep(150);
		await ev("document.querySelector('#nt .nt-tx').blur();return 1"); await sleep(150);
		return ev("const t=document.querySelector('#nt .nt-tx');return {w:" + JSON.stringify(w ?? null) + ",t:t.textContent.replace(/\\u00a0/g,' ').trimEnd(),l:[...t.querySelectorAll('a')].map(a=>[a.textContent,a.getAttribute('href')])}");
	}
	const one = (r, words, t) => r.t === (t || T) && r.l.length === 1 && r.l[0][0] === words && r.l[0][1] === U, node = "const n=t.querySelector('div').firstChild;", D1 = "<div>" + T + "</div>";
	let r = await go(D1, node + "r.setStart(n,17);r.setEnd(n,n.length);"); ok(r.w === "https://mes.fm/3d..." && one(r, "https://mes.fm/3d..."), "words that are an address: one link, where they were", r);
	r = await go(D1, node + "r.setStart(n,17);r.setEnd(n,n.length);", "the graph"); ok(one(r, "the graph", "Here is a graph: the graph"), "and with other words", r);
	r = await go("<div>Here is a graph: <a href=\"https://mes.fm/3d\" data-al=\"1\">https://mes.fm/3d</a>...</div>", "r.selectNodeContents(t.querySelector('div'));r.setStart(t.querySelector('div').firstChild,17);"); ok(one(r, "https://mes.fm/3d..."), "a part of the words was a link already", r);
	r = await go(D1, node + "r.setStart(n,10);r.setEnd(n,15);"); ok(r.t === T && r.l.length === 2 && r.l[0].join() === "graph," + U && r.l[1][0] === "https://mes.fm/3d", "words before an address", r);
	r = await go("<div>https://mes.fm/a and this</div>", node + "r.setStart(n,17);r.setEnd(n,25);"); ok(r.t === "https://mes.fm/a and this" && r.l.length === 2 && r.l[1].join() === "and this," + U, "words after an address", r);
	r = await go("<div>https://mes.fm/a and\u00a0</div>", node + "r.setStart(n,n.length);r.collapse(true);", "here"); ok(r.t === "https://mes.fm/a and here" && r.l.length === 2 && r.l[1].join() === "here," + U, "the cursor after an address", r);
	r = await go("<div>first https://mes.fm/a</div><div>second line</div>", "const n=t.querySelectorAll('div')[1].firstChild;r.setStart(n,0);r.setEnd(n,6);"); ok(r.l.length === 2 && r.l[1].join() === "second," + U, "words on the next line", r);
	r = await go("<div>plain words</div>", node + "r.setStart(n,6);r.setEnd(n,11);"); ok(r.t === "plain words" && r.l.length === 1 && r.l[0].join() === "words," + U, "plain words", r);
	r = await go(D1, node + "r.setStart(n,17);r.setEnd(n,n.length);", null, "[data-x]"); ok(r.t === T && r.l.length === 1 && r.l[0].join() === "https://mes.fm/3d,https://mes.fm/3d", "Cancel changes nothing", r);
	ok(!D.logs.length, "no errors in the page", D.logs.slice(0, 3)); await D.end(); done();
})().catch(e => { console.log("ERR", e.message); process.exit(1); });
