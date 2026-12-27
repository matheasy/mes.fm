/* node apps/notes/test.js : the real MES Notes app in a hidden window */
"use strict";
const { FAINT, start, ok, sleep, done, tmp } = require("../../test/drive.js"), fs = require("fs"), path = require("path"), make = require("../../test/make-docx.js");
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
(async () => {
	const dir = tmp("notes"), f = (n, b) => { const p = path.join(dir, n); fs.writeFileSync(p, b); return p; }, out = path.join(dir, "MES Notes.mesnotes"), pdfOut = path.join(dir, "page.pdf"), N = "MESNotesApp";
	let D = await start("notes", { dir, env: { MES_DESK_SAVE: out, MES_DESK_PDF: pdfOut } });
	const pages = () => D.ev("return " + N + ".lib().pages.map(p=>p.title)"), text = () => D.ev("await " + N + ".flushAll(); return (await " + N + ".pageGet(" + N + ".page().id)).blocks.map(b=>b.html||b.t).join('|')");
	try {
		await D.until("window." + N + " && " + N + ".page() && window.NTImportFiles && MESDesk.report", "the notebook"); await sleep(300);
		ok(await D.ev("const r=document.getElementById('nt').getBoundingClientRect();return r.width===innerWidth&&r.height===innerHeight"), "the notebook fills the window");
		ok(await D.ev("return ['nt-cloudrow','nt-recpip','nt-rall'].every(i=>!document.getElementById(i)||!document.getElementById(i).offsetParent)"), "website-only parts are not shown");
		ok(!(await D.ev("return [...document.querySelectorAll('#nt *')].filter(e=>e.children.length===0&&!e.closest('section[hidden]')&&/your browser|this browser|Dropbox account/i.test(e.textContent)).map(e=>e.textContent)")).length, "no words about a browser");
		/* typing */
		await D.ev("return MESDesk.run('new-page')"); await sleep(300); await D.ev("document.getElementById('nt-title').focus(); return 1"); await D.first.type("Physics"); await sleep(100);
		await D.ev(N + ".addBlock({t:'text',x:60,y:140,w:400,html:'<b>Force</b> is mass times acceleration'}); return 1"); await sleep(400); ok((await pages()).includes("Physics") && /Force/.test(await text()), "a new page with a title and text", await pages());
		await D.ev("document.activeElement.blur(); return MESDesk.run('undo')"); await sleep(200); const u = await text(); await D.ev("return MESDesk.run('redo')"); await sleep(200); ok(!/Force/.test(u) && /Force/.test(await text()), "Undo and Redo from the menu", u);
		/* Tab moves one line, also inside a pasted <div> that holds everything; Undo takes back typing and Tab in the order they were done */
		await D.ev("return MESDesk.run('new-page')"); await sleep(300);
		await D.ev(N + ".addBlock({t:'text',x:60,y:140,w:500,html:'<div><font color=\"#333333\">one</font><br>two<br><img src=\"data:image/png;base64," + PNG + "\" width=\"300\" height=\"40\"><br>three<p>four</p></div>'}); const t=document.querySelector('#nt .nt-tx'); t.focus(); return 1"); await sleep(300);
		const put = w => D.ev("const t=document.querySelector('#nt .nt-tx'),k=document.createTreeWalker(t,4);let n;while((n=k.nextNode())&&n.nodeValue.trim()!=='" + w + "');t.focus();getSelection().collapse(n,n.nodeValue.length);return 1");
		const now = () => D.ev("return document.querySelector('#nt .nt-tx').innerHTML.replace(/<img[^>]*>/g,'[I]')"), M = '<div style="margin-left: 30px;">', step = async c => { await D.ev("return MESDesk.run('" + c + "')"); await sleep(120); return now(); };
		const h0 = await now(); ok(!/333333/.test(h0), "a text colour the browser wrote by itself is gone", h0);
		await put("two"); await D.first.type("A"); const h1 = await now(); await D.first.key("Tab", "Tab"); const h2 = await now(); ok(h2.includes("one<br>" + M + "twoA</div>[I]<br>three<p>four</p>"), "Tab moves only its own line", h2);
		await D.first.type("B"); const h3 = await now(); ok(/twoAB/.test(h3), "typing goes on in that line", h3);
		const back = [await step("undo"), await step("undo"), await step("undo")]; ok(back[0] === h2 && back[1] === h1 && back[2] === h0, "Undo: the letter, the Tab, the first letter", [h0, h1, h2, back]);
		await D.ev("const i=document.querySelector('#nt .nt-tx img');i.click();document.querySelector('#nt [data-cmd=ntIndent]').click();return 1"); const h4 = await now(); ok(h4.includes("two<br>" + M + "[I]</div>three"), "with a picture clicked, only the picture moves", h4); ok(await step("undo") === h0, "and Undo puts it back", await now());
		/* the light / dark button is in sight, also in the small toolbar */
		const lk = "const b=document.getElementById('nt-themeb').getBoundingClientRect();return b.width>0&&b.right<=innerWidth&&b.left>=0", dk = () => D.ev("return document.body.classList.contains('dark-mode')"); ok(await D.ev(lk), "the light / dark button is in sight");
		await D.ev("return MESDesk.run('less')"); await sleep(300); ok(await D.ev(lk), "in the small toolbar too"); ok(await D.ev(lk.replace('nt-themeb','nt-fullb')), "the full screen button too");
		ok(await D.ev("const r=i=>document.getElementById(i).getBoundingClientRect(),l=['nt-recbtn','nt-themeb','nt-fullb'].map(r);return l.every((a,i)=>l.every((b,j)=>i>=j||a.right<=b.left+1||b.right<=a.left+1))"), "and lies over nothing"); await D.ev("return MESDesk.run('less')"); await sleep(300);
		const over = await D.ev("const b=[...document.querySelectorAll('#nt-bar button')].filter(e=>e.offsetWidth&&!e.closest('.nt-menu,.nt-penopt')).map(e=>[e.id||e.title.slice(0,20),e.getBoundingClientRect()]),o=[];b.forEach((x,i)=>b.slice(i+1).forEach(y=>{const p=x[1],q=y[1];if(Math.min(p.right,q.right)-Math.max(p.left,q.left)>1&&Math.min(p.bottom,q.bottom)-Math.max(p.top,q.top)>1)o.push(x[0]+' / '+y[0])}));return o"); ok(!over.length, "back in the whole toolbar no button lies over another", over);
		const d0 = await dk(); await D.ev("document.getElementById('nt-themeb').click();return 1"); await sleep(400); ok(await dk() !== d0, "it changes the look"); ok(await D.ev(lk.replace('nt-themeb','nt-fullb')), "the full screen button is in sight"); ok(await D.ev("return await MESDesk.call('full')") === "on", "and the program answers it");
		/* the pen near the page asks for the keyboard (its eraser button is the E key); the mouse does not */
		const near = (type, ev, k) => D.ev("const c=document.getElementById('nt-page'),o=MESDesk.call;let n=0;MESDesk.call=function(w){if(w==='penHere')n++;return o.apply(this,arguments)};for(let i=0;i<" + k + ";i++)c.dispatchEvent(new PointerEvent('" + ev + "',{pointerType:'" + type + "',pointerId:7,bubbles:true,clientX:600+i,clientY:500}));MESDesk.call=o;return n");
		const pn = [await near("mouse", "pointermove", 9), await near("pen", "pointermove", 2)]; await sleep(700); pn.push(await near("pen", "pointermove", 9)); await sleep(700); pn.push(await near("pen", "pointerdown", 1)); await near("pen", "pointerup", 1);
		ok(pn.join() === "0,0,1,1", "the pen near the page or on it asks for the keyboard; the mouse, or a pen brushing past, does not", pn);
		ok(await D.ev("return await MESDesk.call('penHere')") === "takes it", "a window without the keyboard takes it for the pen"); await D.ev("document.getElementById('nt-themeb').click();return 1"); await sleep(300);
		ok(await D.ev("return MESDesk.run('save').then(()=>1)") === 1 && !fs.existsSync(out) && !(await D.ev("return MESDesk.report().unsaved")).length, "Save keeps them in the app and asks nothing");
		/* files brought in */
		D.second([f("Lesson.docx", await make({ title: "Newton's laws" }))]); await D.until(N + ".lib().pages.some(p=>p.title==='Lesson')", "a Word file as a page"); for (let i = 0; i < 30 && !/Newton/.test(await text()); i++) await sleep(100); ok(/Newton/.test(await text()), "with its text");
		D.second([f("pic.png", Buffer.from(PNG, "base64"))]); await D.until(N + ".lib().pages.some(p=>p.title==='pic')", "a picture as a page"); await D.until(N + ".page().blocks.some(b=>b.t==='img')", "with the picture on it");
		/* print and PDF: the page on paper, then PDF pages to write on */
		await D.ev(N + ".openPage(" + N + ".lib().pages.find(p=>p.title==='Physics').id); return 1"); await sleep(400); await D.ev("return MESDesk.run('pdf')"); const pdf = fs.readFileSync(pdfOut); ok(/^%PDF/.test(pdf.toString("latin1")) && pdf.length > 5000, "a PDF of the page", pdf.length); ok(!(await D.ev("return !!document.getElementById('nt-print')||document.body.classList.contains('nt-printing')")), "the paper copy is put away again");
		if (process.env.SHOTS) fs.writeFileSync(process.env.SHOTS + "/notes.pdf", pdf);
		D.second([f("Slides.pdf", pdf)]); await D.until(N + ".lib().pages.some(p=>p.title==='Slides') && " + N + ".page().blocks.some(b=>b.t==='img')", "a PDF to write on", 15000);
		/* equation and words of a picture work without the internet */
		await D.ev("const d=document.createElement('div');d.id='eqt';document.body.appendChild(d);" + N + ".typeset(d,'E=mc^2');return 1"); ok(await D.until("document.querySelector('#eqt svg path')", "an equation drawn"), "equations are drawn from the app's own files"); await D.ev("document.getElementById('eqt').remove();return 1");
		/* a notes file */
		await D.ev("return MESDesk.run('keep')"); await D.until("(" + N + ".cloud.link(" + N + ".cloudDoc())||{}).p==='file'", "kept in a file"); await sleep(400); ok(fs.existsSync(out) && fs.readFileSync(out).subarray(0, 2).toString() === "PK", "the file is written");
		const size = fs.statSync(out).size; await D.ev("return MESDesk.run('new-page')"); await sleep(200); await D.ev(N + ".addBlock({t:'text',x:60,y:140,w:400,html:'typed just before closing'}); return 1"); await D.ev("window.close(); return 1").catch(() => { }); await Promise.race([D.gone, sleep(12000)]);
		ok(fs.readFileSync(out).includes("typed just before closing"), "closing writes the last words into the file first", [size, fs.statSync(out).size]); await D.end(true);
		/* started again: everything is there, the file is still linked */
		D = await start("notes", { dir, env: { MES_DESK_SAVE: out } }); await D.until("window." + N + " && " + N + ".page() && window.NTImportFiles", "started again"); ok(["Physics", "Lesson", "pic", "Slides"].every(async t => (await pages()).includes(t)) && (await pages()).includes("Physics"), "the notes are still there", await pages());
		await D.until("(" + N + ".cloud.link(" + N + ".cloudDoc())||{}).p==='file'", "still kept in the file"); await sleep(1200);
		await D.ev(N + ".newPage(); return 1"); await sleep(200); await D.ev(N + ".addBlock({t:'text',x:60,y:140,w:400,html:'second run'}); return 1"); await D.ev("return MESDesk.run('save')"); let saw = false; for (let i = 0; i < 40 && !saw; i++) { await sleep(200); saw = fs.readFileSync(out).includes("second run"); } ok(saw, "Save writes into the same file without asking for permission");
		/* links go to the browser, a website video may load, other sites may not use the microphone */
		await D.ev("const a=document.createElement('a');a.href='https://mes.fm/notes';a.target='_blank';document.body.appendChild(a);a.click();return 1"); await sleep(300); ok(D.outside().includes("https://mes.fm/notes"), "links open in the normal browser");
		await D.first.size(1320, 860, true); await sleep(300); ok(await D.ev("return document.body.classList.contains('dark-mode')"), "dark mode");
		let faint = await D.ev(FAINT); for (const x of ["nt-filebtn", "nt-insbtn", "nt-viewbtn", "nt-helpbtn", "nt-keysbtn", "nt-recbtn"]) { await D.ev("const b=document.getElementById('" + x + "');b&&b.click();return 1"); await sleep(150); faint = faint.concat(await D.ev(FAINT)); } for (const x of ["nt-impp", "nt-mathp"]) { await D.ev(N + ".openPop('" + x + "');return 1"); await sleep(120); faint = faint.concat(await D.ev(FAINT)); } ok(!faint.length, "every word can be read in dark mode", [...new Set(faint)]);
		/* recording this page needs no question: the page's own picture, stopped, and kept */
		await D.ev("navigator.storage.estimate=()=>Promise.resolve({quota:17339583194,usage:0}); return 1");   // 17 GB free: hours of video, once shown as "Room for 11 min"
		await D.ev("document.querySelectorAll('.nt-pop').forEach(p=>p.hidden=true); document.getElementById('nt-recbtn').click(); return 1"); await sleep(300); await D.ev("[['nt-rkeep',1]].forEach(a=>{const c=document.getElementById(a[0]);if(!c.checked)c.click()}); document.getElementById('nt-rgo').click(); return 1");
		if (await D.until("document.documentElement.dataset.mesRec==='rec'", "a recording runs", 12000)) { await sleep(2500); await D.ev("return MESDesk.run('rec-pause')"); await sleep(200); ok(await D.ev("return document.documentElement.dataset.mesRec") === "paused", "pause from the menu"); const rw = await D.ev("const w=document.getElementById('nt-recwarn');return w.hidden?'':w.textContent"); ok(!rw, "no warning about room with 17 GB free", rw);
			/* the recording keys from another program: which ones are asked for, and what a press does */
			ok((await D.ev("return (await MESDesk.call('recKeys',[{k:'F4',c:'pause'},{k:'P',c:'shot'},{k:'Ctrl+Shift+S',c:'stop'},{k:'F5',c:'other'}])).join()")) === "F4,Control+Shift+S", "keys for other programs: function keys and combinations, never a plain letter");
			await D.ev("return MESDesk.run('reckey-pause')"); await sleep(200); const k1 = await D.ev("return document.documentElement.dataset.mesRec"); await D.ev("return MESDesk.run('reckey-pause')"); await sleep(200); ok(k1 === "rec" && await D.ev("return document.documentElement.dataset.mesRec") === "paused", "F4 from another program goes on and pauses", k1);
			await D.ev("return MESDesk.run('reckey-section')"); await sleep(200); ok(/Section 2/.test(await D.ev("return document.getElementById('nt-recsecn').textContent")), "F3 from another program starts a section"); await D.ev("return MESDesk.run('rec-pause')"); await sleep(500); await D.ev("document.getElementById('nt-recstop').click();return 1"); await D.until("!document.documentElement.dataset.mesRec && document.getElementById('nt-rvideo').duration>1.5", "the recording plays", 10000); console.log("     " + await D.ev("const v=document.getElementById('nt-rvideo');return v.videoWidth+'x'+v.videoHeight+' '+v.duration+' '+document.getElementById('nt-rinfo').textContent")); await D.ev(N + ".closePop('nt-recp');return 1"); }
		if (process.env.SHOTS) { await D.ev(N + ".openPage(" + N + ".lib().pages.find(p=>/Welcome/.test(p.title)).id); return 1"); await sleep(500); await D.shot(process.env.SHOTS + "/notes-dark.png"); await D.ev("document.getElementById('nt-filebtn').click(); return 1"); await sleep(200); await D.shot(process.env.SHOTS + "/notes-menu.png"); await D.ev("document.getElementById('nt-recbtn').click(); return 1"); await sleep(400); await D.shot(process.env.SHOTS + "/notes-rec.png"); }
		/* a second notebook file: asked, then added */
		D.answers([1]); D.second([f("Old notes.mesnotes", fs.readFileSync(out))]); await sleep(900); ok(D.asked().some(q => /Old notes/.test(q.message)), "a notes file from elsewhere is asked about first", D.asked());
		ok(!D.logs.length, "no errors in the page", D.logs);
	} catch (e) { ok(false, e.message, D.logs); }
	await D.end(); done();
})();
