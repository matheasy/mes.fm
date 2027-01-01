/* node apps/docx/test.js : the real MES Docx app in a hidden window */
"use strict";
const { FAINT, start, ok, sleep, done, tmp } = require("../../test/drive.js"), fs = require("fs"), path = require("path"), make = require("../../test/make-docx.js");
const ODD = p => { const n = path.basename(p); return path.join(path.dirname(p), n.normalize("NFD").replace(/^./, c => c.toLowerCase())); };   // the same file, its name written the other way
(async () => {
	const dir = tmp("docx"), f = (n, b) => { const p = path.join(dir, n); fs.writeFileSync(p, b); return p; }, orig = await make(), a = f("Brief.docx", orig), b = f("Two.docx", await make({ title: "Second one" })), bad = f("broken.docx", "not a zip"), out = path.join(dir, "copy.docx"), pdfOut = path.join(dir, "p.pdf");
	const D = await start("docx", { dir, files: [a], env: { MES_DESK_SAVE: out, MES_DESK_PDF: pdfOut } }), X = "MESDocxApp";
	try {
		await D.until(X + ".current() && document.querySelector('.dx-host').shadowRoot.querySelectorAll('section').length===2", "the document, two pages");
		ok(await D.ev("return " + X + ".current().name+'|'+" + X + ".current().deskPath") === "Brief.docx|" + a, "file given at launch is open"); ok(/The header/.test(await D.ev("return document.querySelector('.dx-host').shadowRoot.textContent")), "header is shown, offline");
		ok(await D.ev("const r=document.getElementById('dx-app').getBoundingClientRect();return r.width===innerWidth&&r.height===innerHeight"), "the page fills the window");
		ok(await D.ev("return ['dx-fill','dx-fs','dx-openlink','dx-recent'].every(i=>!document.getElementById(i).getClientRects().length) && !document.querySelector('.tu-seo') && !document.querySelector('[role=switch]:not([hidden])')"), "no web-only buttons, no AutoSave switch");
		await D.ev("return MESDesk.run('pdf')"); const pdf = fs.readFileSync(pdfOut), pages = (pdf.toString("latin1").match(/\/Type \/Page\b/g) || []).length; ok(pages === 2, "PDF has the document's two pages", pages); if (process.env.SHOTS) fs.writeFileSync(process.env.SHOTS + "/docx.pdf", pdf); ok(await D.ev("return !document.getElementById('desk-paper')"), "nothing left of the printer's copy");
		/* tabs */
		D.second([b]); await D.until(X + ".docs.length===2 && " + X + ".current().name==='Two.docx'", "the second tab"); ok((await D.windows()).length === 1, "another file opens as a tab"); D.second([a]); await D.until(X + ".current().name==='Brief.docx'", "back to the first"); ok(await D.ev("return " + X + ".docs.length") === 2, "an open file is shown, not opened twice"); D.second([ODD(b)]); await D.until(X + ".current().name==='Two.docx'", "the second again"); ok(await D.ev("return " + X + ".docs.length") === 2, "nor when its name is written with other capitals"); D.second([a]); await D.until(X + ".current().name==='Brief.docx'", "the first again");
		await D.ev("return MESDesk.run('next-tab')"); ok(await D.ev("return " + X + ".current().name") === "Two.docx", "Next Tab"); await D.ev("return MESDesk.run('prev-tab')");
		/* editing: the original is not written over without a question */
		await D.ev("return MESDesk.run('edit')"); await D.until(X + ".current().editEl", "the editor"); await D.ev("const e=" + X + ".current().editEl; e.focus(); const s=getSelection(); s.selectAllChildren(e.querySelector('p')); s.collapseToEnd(); return 1"); await D.first.type(" ADDED"); await sleep(100);
		ok(await D.ev("return MESDesk.report().dirty"), "typing makes it unsaved"); D.answers([2, 0]); ok(await D.ev("return MESDesk.save()") === false && Buffer.compare(fs.readFileSync(a), orig) === 0, "Save asks before replacing a designed original; Cancel changes nothing"); ok(/Save over the original/.test(D.asked().pop().message), "and says what it is about");
		ok(await D.ev("return MESDesk.save()") === true && / ADDED/.test(await make.text(out)) && Buffer.compare(fs.readFileSync(a), orig) === 0, "Save a Copy writes the edits to another file"); ok(await D.ev("const r=MESDesk.report(); return r.name+r.path+r.dirty") === "copy.docx" + out + "false", "the tab now belongs to the copy", await D.ev("return MESDesk.report()"));
		await D.first.type(" MORE"); await sleep(100); const n = D.asked().length; ok(await D.ev("return MESDesk.save()") === true && / ADDED MORE/.test(await make.text(out)) && D.asked().length === n, "the next Save goes into the copy without a question"); 
		await D.ev("return MESDesk.run('pdf')"); ok(/\/Type \/Page\b/.test(fs.readFileSync(pdfOut, "latin1")), "the edited text prints too"); if (process.env.SHOTS) fs.copyFileSync(pdfOut, process.env.SHOTS + "/docx-edit.pdf");
		/* closing tabs */
		await D.first.type(" X"); await sleep(100); D.answers([1]); await D.ev("return MESDesk.run('close-tab')"); ok(await D.ev("return " + X + ".docs.length") === 2, "closing a changed tab asks; Cancel keeps it"); D.answers([2]); await D.ev("document.querySelector('.dx-tab.is-on [data-x]').click(); return 1"); await sleep(200); ok(await D.ev("return " + X + ".docs.length") === 1 && !/ MORE X/.test(await make.text(out)), "Don't Save closes it and leaves the file");
		await D.ev("return MESDesk.run('close-tab')"); ok(await D.ev("return MESDesk.report().empty"), "no document left: the start screen");
		D.second([bad]); await D.until("/broken/.test(document.getElementById('dx-note').textContent)", "a message about a broken file"); ok(await D.ev("return " + X + ".docs.length") === 0, "a broken file opens nothing");
		/* the start card: "New blank document" opens no file window; the rest of the card still does */
		fs.writeFileSync(path.join(D.dir, "data", "pick.json"), JSON.stringify([b])); for (const [q, want] of [["#dx-e-new", false], ["#dx-e-open", true], [".dx-drop-t", true]]) {
			await D.first.click(q); await sleep(900); const l = await D.ev("return " + X + ".docs.map(d=>d.name)"); ok(l.length === 1 && l.includes("Two.docx") === want, q + " on the start card " + (want ? "opens a file" : "makes a document, no file window"), l); D.answers([2]); await D.ev("return MESDesk.run('close-tab')"); await D.until("MESDesk.report().empty", "the start screen again"); }
		/* new document */
		await D.ev("return MESDesk.run('new')"); await D.until(X + ".current() && " + X + ".current().editEl", "a new document"); await sleep(80); await D.first.type("Hello"); await sleep(100); fs.rmSync(out); ok(await D.ev("return MESDesk.save()") === true && /Hello/.test(await make.text(out)), "a new document: Save asks where and writes it");
		await D.first.size(1240, 900, true); await sleep(200); ok(await D.ev("return document.body.classList.contains('dark-mode')"), "dark mode"); { const x = await D.ev(FAINT); ok(!x.length, "every word can be read in dark mode", x); } if (process.env.SHOTS) { await D.shot(process.env.SHOTS + "/docx-new.png"); D.second([b]); await D.until(X + ".docs.length===2 && document.querySelector('.dx-host')", "b"); await sleep(500); await D.shot(process.env.SHOTS + "/docx-view.png"); }
		await D.first.type("Z"); await D.ev("return MESDesk.closeTab?1:0"); ok(!D.logs.length, "no errors in the page", D.logs);
	} catch (e) { ok(false, e.message, D.logs); }
	await D.end(); done();
})();
