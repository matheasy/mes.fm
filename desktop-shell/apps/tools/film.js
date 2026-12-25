/* node apps/tools/film.js : the recording Apple asks for with a new app. The real program, driven step by step; out/tools/review-recording.mp4 (not in Git) */
process.env.MES_TEST_MS = "150000"; const { start, sleep, done, ok } = require("../../test/drive.js"), fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const O = path.join(__dirname, "../../out/tools"), F = path.join(O, "film"); fs.rmSync(F, { recursive: true, force: true }); fs.mkdirSync(F, { recursive: true });
(async () => {
	const D = await start("tools"), W = D.first; let run = true, n = 0; const list = []; await W.size(1280, 800, false);
	const film = (async () => { while (run) { const t = Date.now(), r = await W.cdp("Page.captureScreenshot", { format: "jpeg", quality: 85 }); if (r.result) { const f = "f" + String(n++).padStart(5, "0") + ".jpg"; fs.writeFileSync(path.join(F, f), Buffer.from(r.result.data, "base64")); list.push([f, t]); } await sleep(60); } })();
	const js = x => D.ev(x + ";return 1").catch(() => {}), at = (s, m) => D.until("window.MESBUNDLE&&(MESBUNDLE.slug||'')==='" + s + "'&&document.readyState==='complete'", m || s);
	const type = async (sel, t) => { await js("const e=document.querySelector('" + sel + "');e.focus();e.value=''"); for (const c of t) { await W.type(c); await sleep(110); } };
	const home = async () => { await js("setTimeout(()=>document.querySelector('#ba-home').click(),0)"); await at("", "the list"); await sleep(1200); const c = await D.ev("const q=document.getElementById('ba-q');return !!q.value"); if (c) { await js("const q=document.getElementById('ba-q');q.value='';q.dispatchEvent(new Event('input'))"); await sleep(500); } };
	const pick = async (to, slug) => { await D.until("!!document.querySelector('[data-to=\"" + to + "\"]')", to); await sleep(1500); await js("setTimeout(()=>document.querySelector('[data-to=\"" + to + "\"]').click(),0)"); await at(slug); };
	try {
		await at("", "the list"); await sleep(2000); for (let i = 0; i < 12; i++) { await js("scrollBy(0,90)"); await sleep(90); } await sleep(800); await js("scrollTo(0,0)"); await sleep(600);
		await type("#ba-q", "serendipity"); await pick("define:", "define"); await D.until("/unplanned/i.test(document.querySelector('#main-content').innerText)", "the word", 20000); await sleep(3500);
		await home(); await type("#ba-q", "mes.fm"); await pick("domain-lookup:", "domain-lookup"); await D.until("/Registered/i.test(document.querySelector('#dl-out').innerText)", "the website", 30000); await sleep(3000);
		await home(); await js("const c=document.createElement('canvas');c.width=900;c.height=500;const x=c.getContext('2d');x.fillStyle='#f3ead8';x.fillRect(0,0,900,500);x.fillStyle='#7a2e12';x.font='bold 64px Georgia';x.fillText('Farmers market',60,130);x.font='46px Georgia';x.fillText('Every Saturday, 9 to 13:00',60,240);x.fillText('Main Square, by the old clock',60,330);const b=await new Promise(r=>c.toBlob(r));MESToolsShow({files:[new File([b],'poster.png',{type:'image/png'})]})");
		await pick("translate:pic", "translate"); await sleep(1500); await js("const d=[...document.querySelectorAll('button')].find(b=>/(Done|Use this picture)$/.test(b.textContent.trim())&&b.getClientRects().length);if(d)d.click()"); await D.until("/Saturday/.test(document.querySelector('#tr-in').value)", "the text in the picture", 30000); await sleep(3500);
		await home(); for (const s of ["plants", "timezone", "shaders"]) { await js("location.href='/" + s + "/index.html'"); await at(s); await sleep(3500); }
		await home(); await sleep(1500);
	} catch (e) { ok(false, e.message); }
	run = false; await film; ok(!D.logs.length, "no errors", D.logs); await D.end();
	fs.writeFileSync(path.join(F, "list.txt"), list.map(([f, t], i) => `file '${f}'\nduration ${(((list[i + 1] || [0, t + 1000])[1] - t) / 1000).toFixed(3)}`).join("\n"));
	execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-i", path.join(F, "list.txt"), "-vf", "fps=20,scale=1280:-2,format=yuv420p", "-c:v", "libx264", "-crf", "24", "-movflags", "+faststart", path.join(O, "review-recording.mp4")]); fs.rmSync(F, { recursive: true });
	console.log(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration,size", "-of", "csv=p=0", path.join(O, "review-recording.mp4")]) + "", n, "frames"); done();
})();
