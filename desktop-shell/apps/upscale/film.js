/* node apps/upscale/film.js : the recording Apple asks for (guideline 1.2): the real program on this Mac, step by step, with a line of text under the window.
   The report at the end is REALLY sent (it lands in the owner's list "Bugs"), so run it only for a new recording. Writes out/upscale/review-recording.mp4 (not in Git) */
process.env.MES_TEST_MS = "150000"; const { start, sleep, done, ok, tmp } = require("../../test/drive.js"), fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const O = path.join(__dirname, "../../out/upscale"), F = path.join(O, "film"), S = path.join(__dirname, "store/demo"); fs.rmSync(F, { recursive: true, force: true }); fs.mkdirSync(F, { recursive: true });
(async () => {
	const dir = tmp("film"), out = path.join(dir, "out"); fs.mkdirSync(out); for (const x of ["Fox", "Peacock", "Park"]) fs.copyFileSync(path.join(S, x + ".jpg"), path.join(dir, x + ".jpg"));
	const D = await start("upscale", { dir, files: [], env: { MES_DESK_SAVE: out, MES_DESK_DIR: out } }), W = D.first, A = "MESUpscaleApp"; let run = true, n = 0, cap = ""; const list = []; await W.size(1280, 760, false);
	const film = (async () => { while (run) { const t = Date.now(), r = await W.cdp("Page.captureScreenshot", { format: "jpeg", quality: 88 }); if (r.result) { const f = "f" + String(n++).padStart(5, "0") + ".jpg"; fs.writeFileSync(path.join(F, f), Buffer.from(r.result.data, "base64")); list.push([f, t, cap]); } await sleep(Math.max(0, 70 - (Date.now() - t))); } })();
	const js = x => D.ev(x + ";return 1"), say = async (t, ms) => { cap = t; await sleep(ms); };
	try {
		await D.until("!!window." + A, "the program");
		await say("MES Upscale 1.0.2 on a Mac. This start page is the whole program: no templates, no prompt box, no account.", 5000);
		await say("The person adds their own pictures. These three are examples for this recording.", 1500);
		D.second(["Fox", "Peacock", "Park"].map(x => path.join(dir, x + ".jpg"))); await D.until(A + ".items().length===3&&" + A + ".items().every(x=>x.w>0)", "the pictures"); await sleep(3000);
		await say("The only choices: kind of picture, size, detail, letters, file type. There is no field for telling the AI what to make.", 1500);
		await js("document.querySelector('#up-mode [data-v=photo]').click()"); await sleep(1200); await js("document.querySelector('#up-scale [data-v=\"4\"]').click()"); await sleep(3500);
		await say("Upscale: runs on this Mac, nothing is uploaded.", 800); await D.ev("return MESDesk.run('go')"); await D.until("!" + A + ".running()&&" + A + ".items().every(x=>x.status==='done')", "done", 60000); await sleep(2500);
		await say("Compare: the result is the same picture, larger and sharper. What it shows does not change.", 500); await js("document.querySelector('#up-list [data-a=cmp]').click()"); await D.until(A + ".C.bm", "Compare"); await sleep(5000); await js(A + ".close()"); await sleep(800);
		await say("Reporting: every result has a Report button.", 600); await js("document.querySelector('[data-a=rep]').scrollIntoView({block:'center'});document.querySelector('[data-a=rep]').style.outline='3px solid #e03131'"); await sleep(3000);
		await js("const b=document.querySelector('[data-a=rep]');b.style.outline='';b.click()"); await say("The report form: a reason, an optional note, and the result can be removed.", 3500);
		await js("document.querySelector('#up-rep input[value=sexual]').click()"); await sleep(1500); await js("document.querySelector('#up-rep textarea').focus()"); for (const c of "Demo for App Review") { await W.type(c); await sleep(70); } await sleep(1500);
		await say("Send report.", 700); await js("document.querySelector('.up-rep-go').click()"); await D.until("!document.getElementById('up-rep')", "the report", 20000); cap = "Confirmation: the report was sent, and the result is removed from the list."; await sleep(4500);
		ok(await D.ev("return " + A + ".items().length") === 2, "the reported result is gone");
		await say("No accounts, no feed, no sharing between people: no one else can ever see a picture made here, so there is no one to block.", 6000);
	} catch (e) { ok(false, e.message, D.logs); }
	run = false; await film; ok(!D.logs.length, "no errors", D.logs); await D.end();
	fs.writeFileSync(path.join(F, "list.json"), JSON.stringify(list)); console.log(n, "frames"); 
	execFileSync("python3.14", [path.join(__dirname, "film.py"), F, path.join(O, "review-recording.mp4")], { stdio: "inherit" }); done();
})();
