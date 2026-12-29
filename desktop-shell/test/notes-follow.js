/* node test/notes-follow.js : handwriting and pictures stay with the text below which they were written, however the text gets shorter or longer
   (real MES Notes, hidden). A line of ink sits under the second paragraph's last line: after every change it must still be as far from the third.
   Needs python3 build-www.py notes first. */
"use strict";
const { start, sleep, ok, done } = require("./drive.js");
const URL1 = "https://www.example.com/a/very/long/address/that/goes/on?with=many&parts=in&it=so&that=the&line=wraps&around=for&sure=1234567890";
(async () => {
	const D = await start("notes"), ev = D.ev, F = D.first; await D.until("window.MESNotesApp&&MESNotesApp.page&&MESNotesApp.page()", "the notes"); await sleep(700); await F.size(1300, 900, false);
	await ev("MESNotesApp.newPage();return 1"); await sleep(400);
	const PUT = `const pg=document.getElementById('nt-page').getBoundingClientRect(),z=X.ui.z,yy=q=>{const w=document.createTreeWalker(document.querySelector('.nt-tx'),4);let n;while(n=w.nextNode())if(q.test(n.data)){const r=document.createRange();r.selectNodeContents(n);return (r.getBoundingClientRect().top-pg.top)/z}},b=yy(/Third/),a=b-22,f=yy(/^First/);p.ink.push({id:'gap',k:'pen',c:'auto',s:2,p:[100,a+3,.5,200,a+11,.5]},{id:'third',k:'pen',c:'auto',s:2,p:[300,b+8,.5,360,b+12,.5]},{id:'first',k:'pen',c:'auto',s:2,p:[300,f+8,.5,360,f+12,.5]});`;
	/* the box: three paragraphs, the second wraps; ink between the second and the third (over the empty line) and beside the third */
	const setup = html => ev(`const X=MESNotesApp,p=X.page();document.activeElement&&document.activeElement.blur();p.ink.length=0;p.blocks.length=0;p.blocks.push({id:'b'+Math.random().toString(36).slice(2),t:'text',x:60,y:120,w:560,html:${JSON.stringify(html || `<div>First line</div><div id="q">See <a href="${URL1}">${URL1}</a> for more</div><div><br></div><div>Third line</div><div>Last</div>`)}});
	 X.renderPage();await new Promise(r=>setTimeout(r,80));${PUT}return 1`); setup.fix = () => ev(`const X=MESNotesApp,p=X.page();p.ink.length=0;${PUT}return 1`);
	const look = () => ev(`await new Promise(r=>setTimeout(r,60));const X=MESNotesApp,p=X.page(),pg=document.getElementById('nt-page').getBoundingClientRect(),tx=document.querySelector('.nt-tx'),w=document.createTreeWalker(tx,4);let n,T=0,A=0;while(n=w.nextNode()){const r=document.createRange();r.selectNodeContents(n);const y=(r.getBoundingClientRect().top-pg.top)/X.ui.z;if(/Third/.test(n.data))T=y;if(/^First/.test(n.data))A=y}const i=k=>p.ink.find(s=>s.id===k);return {h:tx.offsetHeight,third:Math.round(i('third').p[1]-T),gap:Math.round(i('gap').p[1]-T),first:Math.round(i('first').p[1]-A)}`);
	const sel = (find, len) => ev(`const tx=document.querySelector('.nt-tx');tx.focus();const w=document.createTreeWalker(tx,4);let n;while(n=w.nextNode()){const i=n.data.indexOf(${JSON.stringify(find)});if(i>=0){const r=document.createRange();r.setStart(n,i);r.setEnd(n,i+${len});const s=getSelection();s.removeAllRanges();s.addRange(r);return 1}}return 0`);
	const press = async (k, vk, mod, cmds) => { for (const type of ["rawKeyDown", "keyUp"]) await D.cdp("Input.dispatchKeyEvent", { type, key: k, code: k, windowsVirtualKeyCode: vk, modifiers: mod || 0, commands: type === "rawKeyDown" ? cmds : undefined }); };
	const back = () => press("Backspace", 8), link = `document.querySelector('.nt-tx a')`;
	const menu = async (words, url) => { await ev(`const a=${link},r=a.getClientRects()[0];a.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+20,clientY:r.top+5}));await new Promise(r=>setTimeout(r,80));[...document.querySelectorAll('button')].find(b=>/^Change the words/.test(b.textContent.trim())).click();return 1`); await sleep(120);
		await ev(`const d=[...document.querySelectorAll('input,textarea')].filter(x=>x.offsetParent&&/https?:|example/.test(x.value));window.__d=d.map(x=>x.id);const set=(x,v)=>{x.value=v;x.dispatchEvent(new Event('input',{bubbles:true}))};d.forEach((x,i)=>set(x,d.length>1&&i===0?${JSON.stringify(words)}:${JSON.stringify(url)}));[...document.querySelectorAll('button')].find(b=>b.offsetParent&&b.textContent.trim()==='Change').click();return 1`); await sleep(120); };
	const W = {
		"part of the address deleted": async () => { await sel("/very/long", 90); await back(); },
		"deleted a letter at a time": async () => { await sel("234567890", 0); for (let i = 0; i < 75; i++) await back(); },
		"deleted from its end": async () => { await sel(" for more", 0); for (let i = 0; i < 75; i++) await back(); },
		"typed over": async () => { await sel("https://", URL1.length); await F.type("short"); },
		"deleted by a menu, no key pressed": async () => { await sel("/very/long", 90); await sleep(80); await ev("document.execCommand('delete');return 1"); },
		"other text put in by a menu, no key pressed": async () => { await sel("https://", URL1.length); await sleep(80); await ev("document.execCommand('insertText',false,'https://a.co');return 1"); },
		"the words after it deleted": async () => { await sel("https://", URL1.length + 0); await press("Delete", 46); },
		"changed in the link's menu": async () => menu("example", "https://a.co"),
		"made longer in the link's menu": async () => { await menu(URL1 + "&again=" + URL1.slice(8), "https://a.co"); },
		"shortened in the link's menu, one text with line ends only": async () => menu("example", "https://a.co"),
		"shortened in the link's menu, in a list": async () => menu("example", "https://a.co"),
		"an equation made taller": async () => { await ev(`document.querySelector('.nt-eq').dispatchEvent(new MouseEvent('dblclick',{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,150));const t=document.getElementById('nt-mtex');t.value='\\\\frac{\\\\frac{a}{b}}{\\\\frac{c}{d}}';t.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('nt-mok').click();await new Promise(r=>setTimeout(r,1200));return 1`); }
	};
	const L = `<a href="${URL1}">${URL1}</a>`, H = { "shortened in the link's menu, one text with line ends only": `First line<br>See ${L} for more<br><br>Third line<br>Last`, "shortened in the link's menu, in a list": `<ul><li>First line</li><li>See ${L} for more</li></ul><div><br></div><ul><li>Third line</li></ul>`, "an equation made taller": '<div>First line</div><div>So <span class="nt-eq" data-tex="x" contenteditable="false">x</span> is it</div><div><br></div><div>Third line</div>' };
	for (const k in W) { if (!W[k]) continue; await setup(H[k]); if (/equation/.test(k)) { await sleep(1500); await setup.fix(); } const a = await look(); let e = ""; try { await W[k](); } catch (x) { e = String(x).slice(0, 200); } const b = await look(); ok(!e && a.h !== b.h && a.third === b.third && a.gap === b.gap && a.first === b.first, k, { a, b, e }); }
	await setup(); const u0 = await look(); await menu("example", "https://a.co"); await ev("document.getElementById('nt-undo').click();return 1"); const u1 = await look(); ok(JSON.stringify(u0) === JSON.stringify(u1), "one step back brings the text and the writing back", { u0, u1 });
	await setup(); await ev(`const a=${link},r=a.getClientRects()[0];MESNotesApp.ui.follow=false;return 1`); const f0 = await look(); await menu("example", "https://a.co"); const f1 = await look(); ok(f0.h !== f1.h && f0.third !== f1.third, "switched off in the View menu: the writing stays put", { f0, f1 }); await ev("MESNotesApp.ui.follow=true;return 1");
	ok(!D.logs.length, "no errors in the page", D.logs.slice(0, 3)); await D.end(); done();
})().catch(e => { console.log("FAIL", e.stack); process.exit(1); });
