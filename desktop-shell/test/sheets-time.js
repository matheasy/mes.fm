/* node test/sheets-time.js : the real MES Spreadsheet program (hidden), with real keys and clicks: the cursor stays right of the sign after a cell is clicked into a
   formula, times and dates in formulas, the "Add or Subtract Time" window. Needs python3 build-www.py sheets first. SHOT=file.png keeps a picture. */
"use strict";
const { start, sleep, ok, done, tmp } = require("./drive.js"), fs = require("fs"), path = require("path");
(async () => {
	const dir = tmp("sheets-time"), file = path.join(dir, "times.csv"); fs.writeFileSync(file, "Name,B\n");
	const D = await start("sheets", { dir, files: [file] }), ev = D.ev, F = D.first;
	try {
		await D.until("window.MESExcelApp&&window.MESExcelDebug&&document.getElementById('xl-scroll')", "the sheet"); await sleep(900); await F.size(1300, 860, true);
		await D.until("MESExcelApp.wb", "the file");
		await ev("MESExcelDebug.setCells([{r:1,c:0,text:'4:20 PM'},{r:2,c:0,text:'12/31/2026'},{r:3,c:0,text:'11/1/2026'}],'t');return 1");
		const cellAt = (r, c) => ev(`const m=e=>{if(!e)return null;const b=e.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]};const a=m(document.querySelector('#xl-app .xl-ch[data-c="${c}"]')),b=m([...document.querySelectorAll('#xl-app .xl-rh')].find(e=>e.textContent.trim()==='${r + 1}'));return a&&b&&[a[0],b[1]]`);
		const click = async (r, c) => { const p = await cellAt(r, c); if (!p) throw new Error("no cell " + r + "," + c); for (const type of ["mousePressed", "mouseReleased"]) await D.cdp("Input.dispatchMouseEvent", { type, x: p[0], y: p[1], button: "left", clickCount: 1 }); await sleep(80); };
		const ch = async t => { for (const k of t) { await D.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: k, text: k, unmodifiedText: k }); await D.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: k }); } await sleep(60); };
		const enter = async () => { await D.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" }); await D.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 }); await sleep(150); };
		/* the coloured text lies over a see-through text box: the cursor is the box's, so both have to be as wide */
		const gap = () => ev("const e=document.getElementById('xl-ed'),h=document.querySelector('.xl-edhl'),r=document.createRange(),c=getComputedStyle(e),x=document.createElement('canvas').getContext('2d');r.selectNodeContents(h);x.font=c.fontStyle+' '+c.fontWeight+' '+c.fontSize+' '+c.fontFamily;x.fontKerning='none';return [e.value,e.selectionStart,r.getBoundingClientRect().width-x.measureText(e.value).width]");
		for (const op of ["-", "+", "*", "/", "^", "&", "=", "<", ">", ","]) {
			await click(6, 3); await ch("="); await click(1, 0); await ch(op); const g = await gap();
			ok(g[0] === "=A2" + op && g[1] === 4 && Math.abs(g[2]) < 0.6, "cursor right of " + op, g); if (op === "-" && process.env.SHOT) await D.shot(process.env.SHOT);
			await D.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await sleep(60);
		}
		await ev("const s=document.createElement('style');s.id='old';s.textContent='#xl .xl-edhl span{font-family:Helvetica,Arial !important}';document.head.appendChild(s);return 1"); await click(6, 3); await ch("="); await click(1, 0); await ch("-"); let g0 = await gap();
		ok(Math.abs(g0[2]) > 1, "the test sees the old fault (another font in the coloured text)", g0); await D.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await ev("document.getElementById('old').remove();return 1");
		await click(6, 3); await ev("document.getElementById('xl-fxin').focus();return 1"); await ch("="); await click(1, 0); await ch("-"); let r = await ev("const f=document.getElementById('xl-fxin');return [f.value,f.selectionStart]"); ok(r[0] === "=A2-" && r[1] === 4, "the formula bar too", r); await ch("TIME(1,0,0)"); await enter();
		const w = (r, c) => ev(`const d=MESExcelApp.wb.Sheets[MESExcelApp.wb.SheetNames[0]]['!data'];return d[${r}]&&d[${r}][${c}]&&d[${r}][${c}].w`);
		ok(await w(6, 3) === "3:20 PM", "4:20 PM less an hour", await w(6, 3));
		let row = 8; for (const [f, v] of [["=A2+1/24", "5:20 PM"], ['=A2-"1:00"', "3:20 PM"], ["=A3+30", "1/30/2027"], ["=A3-A4", "60"], ["=A3-TIME(1,0,0)", "12/30/2026 11:00 PM"]]) { await click(row, 3); await ch(f); await enter(); const g = await w(row, 3); ok(g === v, f, g); row++; }
		await click(1, 0); ok(await ev("return !!MESExcelApp.addTime"), "the window for times is there"); await ev("MESExcelApp.addTime();return 1"); await sleep(300); r = await ev("return document.querySelector('.xl-tm').innerText"); ok(/4:20 PM → 3:20 PM/.test(r) && /=MOD\(A2-TIME\(1,0,0\),1\)/.test(r), "it shows what comes out", r);
		await ev("document.querySelector('.xl-tm a').click();return 1"); await sleep(400); ok(D.outside().some(x => /mes\.fm\/days-between-dates-calculator/.test(x)), "the calculator link opens in the browser", D.outside()); await ev("document.querySelector('.xl-tm input').focus();return 1"); await enter(); await sleep(200); ok(await w(1, 1) === "3:20 PM", "OK puts it beside the cell", await w(1, 1));
		ok(!D.logs.length, "no errors in the page", D.logs.slice(0, 3));
	} catch (e) { ok(false, String(e && e.stack || e)); console.log(D.logs); } finally { await D.end(); } done();
})();
