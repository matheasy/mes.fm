/* node apps/text/test.js : the real MES Text app in a hidden window */
"use strict";
const { FAINT, start, ok, sleep, done, tmp } = require("../../test/drive.js"), fs = require("fs"), path = require("path");
const ODD = p => { const n = path.basename(p); return path.join(path.dirname(p), n.normalize("NFD").replace(/^./, c => c.toLowerCase())); };   // the same file, its name written the other way
(async () => {
	const dir = tmp("text"), f = (n, b) => { const p = path.join(dir, n); fs.writeFileSync(p, b); return p; };
	const a = f("läs mig.md", "# Title\r\n\r\nSome **bold** text and $x^2$ and [a link](https://example.com/x).\r\n"), b = f("old.txt", Buffer.from([0x43, 0x61, 0x66, 0xe9, 0x0d, 0x0a, 0x32])), c = f("code.py", "def f(x):\n    return x + 1\n"), bin = f("x.dat", Buffer.from([1, 0, 2, 0, 3])), out = path.join(dir, "new one.txt"), pdfOut = path.join(dir, "print.pdf");
	const D = await start("text", { dir, files: [a], env: { MES_DESK_SAVE: out, MES_DESK_PDF: pdfOut } });
	try {
		const D1 = "MESTextDebug.doc";
		await D.until(D1 + " && document.querySelector('#tx-readv h1')", "the Markdown file");
		ok(await D.ev("return " + D1 + ".name + '|' + " + D1 + ".deskPath") === "läs mig.md|" + a, "file given at launch is open and knows where it is");
		await D.until("document.querySelector('#tx-readv .tx-tex.is-done svg')", "the formula"); ok(await D.ev("return document.querySelector('#tx-readv strong').textContent") === "bold", "Markdown is formatted, with the formula, offline");
		ok(await D.ev("const r=document.getElementById('tx').getBoundingClientRect();return r.width===innerWidth&&r.height===innerHeight"), "the page fills the window");
		ok(await D.ev("return ['tx-fill','tx-fs','tx-openlink','tx-dl','mcl-btn-text'].every(i=>!document.getElementById(i)||!document.getElementById(i).getClientRects().length)"), "no web-only buttons");
		/* typing and saving into the same file; line endings stay */
		await D.ev("MESTextDebug.startEdit(); const e=document.getElementById('tx-editor'); return 1"); await D.ev("return MESDesk.report().dirty") === false ? ok(true, "opening the editor changes nothing") : ok(false, "opening the editor changes nothing");
		await D.ev("const e=document.getElementById('tx-editor'); e.focus(); e.setSelectionRange(e.value.length,e.value.length); return 1"); await D.first.type("Last line\n"); await sleep(100);
		ok(await D.ev("return MESDesk.report().dirty"), "typing makes it unsaved"); ok(await D.ev("return MESDesk.save()") === true, "saved");
		ok(fs.readFileSync(a, "utf8") === "# Title\r\n\r\nSome **bold** text and $x^2$ and [a link](https://example.com/x).\r\nLast line\r\n", "the file has the new line and keeps its Windows line endings", fs.readFileSync(a, "utf8"));
		ok(!(await D.ev("return MESDesk.report().dirty")), "nothing unsaved after it");
		await D.ev("document.execCommand('undo'); return 1"); await sleep(80); ok(await D.ev("return MESDesk.report().dirty"), "Undo after a save"); await D.ev("return MESDesk.save()"); ok(!/Last line/.test(fs.readFileSync(a, "utf8")), "undone in the file too");
		await D.ev("MESTextDebug.finishEdit(); return 1"); await D.until("document.querySelector('#tx-readv a')", "reading view"); await D.ev("document.querySelector('#tx-readv a').click(); return 1"); await sleep(300); ok(D.outside().includes("https://example.com/x"), "links open in the normal browser", D.outside());
		/* a second file: a window of its own; the same file again: the window that has it */
		D.second([path.basename(b)]); let w = await D.windows(2); ok(w.length === 2, "another file gets its own window"); const W = w[1]; await W.until("MESTextDebug.doc", "the second file");
		ok(await W.ev("return MESTextDebug.doc.text + '|' + MESTextDebug.doc.enc") === "Café\r\n2|windows-1252", "old Windows characters are read");
		await W.ev("MESTextDebug.startEdit(); const e=document.getElementById('tx-editor'); e.focus(); e.setSelectionRange(5,5); return 1"); await W.type("é"); await sleep(80); await W.ev("return MESDesk.save()");
		ok(Buffer.compare(fs.readFileSync(b), Buffer.from([0x43, 0x61, 0x66, 0xe9, 0x0d, 0x0a, 0xe9, 0x32])) === 0, "saved in the same characters, not as UTF-8", [...fs.readFileSync(b)]);
		D.second([a]); await sleep(500); ok((await D.windows(2)).length === 2, "a file that is already open is shown, not opened twice");
		await W.ev("const e=document.getElementById('tx-editor'); e.focus(); e.setSelectionRange(0,0); return 1"); await W.type("zz"); D.second([ODD(b)]); await sleep(500); ok((await D.windows(2)).length === 2 && await W.ev("return document.getElementById('tx-editor').value.slice(0,2)") === "zz", "opening it again under another spelling keeps the unsaved words"); await W.ev("document.getElementById('tx-editor').focus(); document.execCommand('undo'); return 1"); await W.ev("const e=document.getElementById('tx-editor'); if(e.value.slice(0,2)==='zz'){e.setRangeText('',0,2);e.dispatchEvent(new Event('input',{bubbles:true}))} return 1"); await sleep(80); await W.ev("return MESDesk.save()");
		/* changed by another program */
		await sleep(20); fs.appendFileSync(b, "zz"); await W.type("x"); await sleep(80); ok(await W.ev("const o=MESDesk.call; return new Promise(async r=>{ const T=__mesAttach, d=MESTextDebug.doc, l=T.L(d); const s=await T.save(d,{ask:true}); r(s+l.code); })") === "falseconflict", "a change by another program is noticed, not overwritten"); ok(/zz$/.test(fs.readFileSync(b, "latin1")), "the other program's text is still there");
		await W.ev("MESTextDebug.doc.dirty=false; MESTextDebug.leave&&0; const e=document.getElementById('tx-editor'); MESTextDebug.doc.lf=e.value; return 1");
		/* code, binary */
		D.second([c]); w = await D.windows(3); const P = w[2]; await P.until("MESTextDebug.doc && document.querySelector('#tx-codev .tx-l span[class*=hljs]')", "coloured code"); ok(await P.ev("return MESTextDebug.doc.view") === "code", "code opens in the code view, coloured offline");
		/* new file, Save asks where */
		await P.ev("return MESDesk.call('window', true)"); w = await D.windows(4); const N = w[3]; await N.until("MESTextDebug.doc && MESTextDebug.doc.editing", "the new file"); await N.type("Hello new file"); await sleep(80);
		ok(await N.ev("return MESDesk.save()") === true && fs.readFileSync(out, "utf8") === "Hello new file", "a new file: Save asks where and writes it"); ok(await N.ev("return MESTextDebug.doc.name + MESDesk.report().path") === "new one.txt" + out, "and it is linked to that file");
		await N.type("!"); await sleep(80); await N.ev("return MESDesk.save()"); ok(fs.readFileSync(out, "utf8") === "Hello new file!", "the next Save goes into the same file");
		ok(/not opened here/.test(await N.ev("return MESDesk.call('read','/etc/hosts').then(()=>'read',e=>e.message)")), "the page can't read files that were not opened");
		ok(await N.ev("return fetch('https://example.com').then(()=>1,()=>0)") === 0, "the page can't talk to the internet");
		/* printing: the whole text, on white paper */
		const long = f("long.txt", Array.from({ length: 400 }, (_, i) => "Paragraph " + i).join("\n\n")); await D.ev("MESTextDebug.doc.dirty=false; return MESDesk.call('grant'," + JSON.stringify(long) + ").then(()=>0)"); D.second([long]); w = await D.windows(5); const R = w[4]; await R.until("MESTextDebug.doc && document.querySelectorAll('#tx-readv p').length>300", "the long text");
		await R.size(1100, 820, true); await sleep(150); await R.ev("return MESDesk.run('pdf')"); ok(await R.ev("return document.body.classList.contains('dark-mode')"), "back to dark after printing"); const pdf = fs.readFileSync(pdfOut); if (process.env.SHOTS) fs.writeFileSync(process.env.SHOTS + "/text-print.pdf", pdf); const pages = (pdf.toString("latin1").match(/\/Type \/Page\b/g) || []).length; ok(pages > 5, "prints every page, not only what is on the screen", pages); await R.ev("window.close(); return 1").catch(() => {}); await D.windows(4);
		/* dark mode */
		await D.first.size(1100, 820, true); await sleep(200); ok(await D.ev("return document.body.classList.contains('dark-mode')"), "follows the computer's dark mode"); { const x = await D.ev(FAINT); ok(!x.length, "every word can be read in dark mode", x); }
		if (process.env.SHOTS) { await D.shot(process.env.SHOTS + "/text-dark.png"); await P.size(1100, 820, false); await sleep(200); await P.shot(process.env.SHOTS + "/text-code.png"); await N.size(1100, 820, true); await sleep(200); await N.shot(process.env.SHOTS + "/text-new.png"); }
		/* closing: nothing unsaved -> closes; the program goes on */
		await N.ev("window.close(); return 1").catch(() => {}); ok((await D.windows(3)).length === 3, "a saved window closes without a question");
		/* unsaved work: Cancel keeps the window, Save saves, Don't Save leaves the file alone */
		await P.ev("MESTextDebug.startEdit(); const e=document.getElementById('tx-editor'); e.focus(); e.setSelectionRange(0,0); return 1"); await P.type("# hi\n"); await sleep(80); D.answers([1, 0]);
		await P.ev("window.close(); return 1"); await sleep(500); ok((await D.windows(3)).length === 3 && /code\.py/.test(D.asked().pop().message), "closing with changes asks; Cancel keeps it open", D.asked().pop());
		await P.ev("window.close(); return 1").catch(() => {}); ok((await D.windows(2)).length === 2 && fs.readFileSync(c, "utf8").startsWith("# hi\ndef f"), "Save on closing writes the file");
		const was = fs.readFileSync(a, "utf8"); await D.ev("MESTextDebug.startEdit(); const e=document.getElementById('tx-editor'); e.focus(); return 1"); await D.first.type("NO"); await sleep(80); D.answers([2]); await D.ev("window.close(); return 1").catch(() => {}); ok((await D.windows(1)).length === 1 && fs.readFileSync(a, "utf8") === was, "Don't Save leaves the file as it was");
		const errs = D.logs.filter(x => !/example\.com/.test(x)); ok(!errs.length, "no errors in the page", errs);
	} catch (e) { ok(false, e.message, D.logs); }
	await D.end(); done();
})();
