/* node apps/upscale/same-picture.js : does the AI add anything that was not in the picture? Every test picture is made 4x bigger by the real program, shrunk back to its
   own size and compared with the original (PSNR in dB, SSIM 0..1, and the worst 16 x 16 field as mean difference of 255). For Apple's questions of 2026-12-28; writes out/upscale/same-picture.json */
process.env.MES_TEST_MS = "150000"; const { start, sleep, done, ok, tmp } = require("../../test/drive.js"), fs = require("fs"), path = require("path"), { execFileSync, spawnSync } = require("child_process");
const S = path.join(__dirname, "../../../mes.fm"), P = [...fs.readdirSync(path.join(__dirname, "store/demo")).filter(x => /jpg$/.test(x)).map(x => path.join(__dirname, "store/demo", x)), path.join(S, "upscale/img/sample.jpg"), path.join(S, "chess/img/bg-park.jpg"), ...fs.readdirSync(path.join(__dirname, "store/hard")).map(x => path.join(__dirname, "store/hard", x)), ...process.argv.slice(2)];   /* store/hard: blurred and tiny people (drawn), noise, plain skin tone */
(async () => {
	const dir = tmp("same"), src = path.join(dir, "in"), out = path.join(dir, "out"); fs.mkdirSync(src); fs.mkdirSync(out); const files = P.map((p, i) => { const f = path.join(src, "p" + i + ".png"); execFileSync("ffmpeg", ["-v", "error", "-y", "-i", p, "-vf", "scale='min(320,iw)':-2,format=rgb24", "-frames:v", "1", f]); return f; });
	const D = await start("upscale", { dir, files, env: { MES_DESK_SAVE: out, MES_DESK_DIR: out } }), A = "MESUpscaleApp", rows = [];
	try {
		await D.until(A + ".items().length===" + files.length + "&&" + A + ".items().every(x=>x.w>0)", "the pictures");
		for (const mode of ["photo", "art"]) {
			await D.ev(`document.querySelector('#up-mode [data-v=${mode}]').click();document.querySelector('#up-scale [data-v="4"]').click();return 1`); await D.ev("return MESDesk.run('go')"); await sleep(300); await D.until("!" + A + ".running()&&" + A + ".items().every(x=>x.status==='done')", "all done", 90000);
			for (const f of fs.readdirSync(out)) fs.unlinkSync(path.join(out, f)); await D.ev("return MESDesk.run('save-as')"); await sleep(500);
			for (let i = 0; i < files.length; i++) { const o = path.join(out, fs.readdirSync(out).find(x => x.startsWith("p" + i + "-")));
				if (process.env.KEEP) fs.copyFileSync(o, path.join(process.env.KEEP, mode + "-" + path.basename(P[i]).replace(/\.\w+$/, "") + ".png"));   /* to look at the results */
				const raw = (p, vf) => execFileSync("ffmpeg", ["-v", "error", "-i", p, "-vf", vf + "format=rgb24", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1e8 });
				const [w, h] = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", files[i]]).toString().trim().split(",").map(Number), back = `scale=${w}:${h}:flags=area,`, a = raw(o, back), b = raw(files[i], "");
				const t = spawnSync("ffmpeg", ["-i", o, "-i", files[i], "-lavfi", `[0]${back}format=rgb24,split[a][c];[1]format=rgb24,split[b][d];[a][b]psnr;[c][d]ssim`, "-f", "null", "-"]).stderr.toString(); let worst = 0; if (a.length !== b.length) throw new Error("sizes " + a.length + " " + b.length);
				for (let y = 0; y + 16 <= h; y += 16) for (let x = 0; x + 16 <= w; x += 16) { let s = 0; for (let v = 0; v < 16; v++) for (let u = 0; u < 48; u++) { const k = ((y + v) * w + x) * 3 + u; s += Math.abs(a[k] - b[k]); } worst = Math.max(worst, s / 768); }
				rows.push({ picture: path.basename(P[i]), mode, size: w + "x" + h, psnr: +/average:([\d.]+)/.exec(t)[1], ssim: +/SSIM.*All:([\d.]+)/.exec(t)[1], worst: +worst.toFixed(1) }); }
		}
	} catch (e) { ok(false, e.message, D.logs); }
	await D.ev("return 1").catch(() => {}); await D.end(); console.table(rows); fs.mkdirSync(path.join(__dirname, "../../out/upscale"), { recursive: true }); fs.writeFileSync(path.join(__dirname, "../../out/upscale/same-picture.json"), JSON.stringify(rows, null, 1)); done();
})();
