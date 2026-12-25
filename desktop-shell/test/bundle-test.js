/* What every bundle app (docs: "bundle") must do in the real program; apps/<id>/test.js calls it with its own names.
   Every single tool is opened by app-bundles/check.mjs --desktop (same pages, same security rules); here: the shell around them. */
"use strict";
const { FAINT, start, ok, sleep, done } = require("./drive.js"), fs = require("fs"), path = require("path");
module.exports = async (id, tools, more) => {
	const D = await start(id), cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "out", id, "www", "app.json"), "utf8")), W = D.first;
	const go = async s => { await D.ev("location.href='/" + s + "/index.html';return 1").catch(() => {}); return D.until("window.MESBUNDLE&&MESBUNDLE.slug==='" + s + "'&&document.readyState==='complete'", s); };
	try {
		if (cfg.start) { await D.until("window.MESBUNDLE&&MESBUNDLE.slug==='" + cfg.start + "'&&document.readyState==='complete'", cfg.start); ok(true, "it opens on " + cfg.start); await D.ev("location.href='/index.html';return 1").catch(() => {}); }
		if (cfg.last) { await D.until("window.MESBUNDLE&&MESBUNDLE.kind==='home'&&document.readyState==='complete'&&document.getElementById('ba-main').children.length", "its own last page"); ok(true, "its own last page: " + cfg.last); }   /* bundle.json "last": no list of tools */
		else { await D.until("document.querySelectorAll('.ba-sec .ba-card').length>=" + cfg.tools.length, "the list"); ok(true, "the list shows " + cfg.tools.length + " tools"); }
		ok(await D.ev("return !!window.MESDeskBridge && !!window.MESDesktop"), "the page knows it is in the program");
		await W.size(1320, 880, true); await sleep(200); ok(await D.ev("return document.body.classList.contains('dark-mode')"), "follows the computer's dark mode"); const x = await D.ev(FAINT); ok(!x.length, "the list can be read in dark mode", x);
		for (const s of tools) {
			await go(s); await sleep(700); ok(await D.ev("return location.pathname") === "/" + s, s + ": opens, with its own address");
			ok(await D.ev("return [...document.querySelectorAll('#main-content canvas,#main-content svg')].some(e=>e.getBoundingClientRect().width>200)||document.querySelectorAll('#main-content button').length>4"), s + ": something to see and use");
			await D.ev("location.reload();return 1").catch(() => {}); await sleep(300); ok(await D.until("window.MESBUNDLE&&MESBUNDLE.slug==='" + s + "'&&document.readyState==='complete'", s + " again"), s + ": survives a reload");
		}
		await go(tools[0]); await sleep(500); ok(await D.ev("const b=[...document.querySelectorAll('#main-content button')].find(e=>e.offsetParent&&(/^full screen$/i.test(e.title)||/full screen$/i.test(e.textContent.trim())));if(!b)return 'no button';b.click();await new Promise(r=>setTimeout(r,900));const f=!!document.fullscreenElement;if(f)await document.exitFullscreen();return f") === true, tools[0] + ": real full screen");
		if (!cfg.last) {
		await D.ev("document.getElementById('ba-fav').click();document.getElementById('ba-home').click();return 1"); await D.until("document.querySelector('.ba-sec h2')", "back at the list");
		ok(await D.ev("return document.querySelector('.ba-sec h2').textContent==='Favourites'&&/Recently used|Play again/.test(document.body.textContent)"), "favourites and recently used");
		}
		await go(tools[0]); await D.ev("const a=document.createElement('a');a.href='https://example.com/x';document.getElementById('main-content').append(a);a.click();return 1"); await sleep(300); ok(D.outside().includes("https://example.com/x") && await D.ev("return location.pathname") === "/" + tools[0], "links open in the browser, not here");
		await D.ev("location.href='https://example.com/away';return 1").catch(() => {}); await sleep(300); ok(await D.ev("return location.protocol") === "mes-app:", "the window can't be led away");
		ok(await D.ev("return fetch('https://example.com').then(()=>1,()=>0)") === 0, "the page can't talk to the internet");
		await D.ev("return MESDeskBridge.window(false)"); const w = await D.windows(2); ok(w.length === 2, "a second window"); await w[1].until(cfg.start ? "window.MESBUNDLE&&MESBUNDLE.slug==='" + cfg.start + "'&&document.readyState==='complete'" : "document.querySelector('.ba-card')", "its first page"); ok(true, "it starts with " + (cfg.start || "the list")); await w[1].ev("window.close();return 1").catch(() => {}); ok((await D.windows(1)).length === 1, "it closes without a question");
		if (more) await more(D, { go, ok, sleep });   /* what only this app has */
		if (process.env.SHOTS) await D.shot(process.env.SHOTS + "/" + id + ".png");
		const errs = D.logs.filter(l => !/example\.com|frame-src|Content Security/.test(l)); ok(!errs.length, "no errors in the pages", errs);
	} catch (e) { ok(false, e.message, D.logs); }
	await D.end(); done();
};
