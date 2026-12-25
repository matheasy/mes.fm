/* MES_BIN=<built program> node apps/games/record.js <file.mp4> : the review recording for the Mac App Store, about 70 s: the program opens, games are played with real clicks (a ring marks each click). */
const { start, sleep } = require("../../test/drive.js"), fs = require("fs"), path = require("path"), os = require("os"), { execFileSync } = require("child_process"), out = process.argv[2];
(async () => {
	const D = await start("games"), W = D.first, T = fs.mkdtempSync(path.join(os.tmpdir(), "mesrec-")), list = []; await W.size(1280, 800, false); let on = true;
	const rec = (async () => { while (on) { const t = Date.now(), s = await D.cdp("Page.captureScreenshot", { format: "jpeg", quality: 85 }); if (s.result) { const f = path.join(T, list.length + ".jpg"); fs.writeFileSync(f, Buffer.from(s.result.data, "base64")); list.push([f, t]); } await sleep(Math.max(5, 100 - (Date.now() - t))); } })();
	const ring = (x, y) => D.ev(`const r=document.createElement("div");r.style.cssText="position:fixed;z-index:2147483647;pointer-events:none;left:${x - 18}px;top:${y - 18}px;width:36px;height:36px;border:4px solid #ff3b6b;border-radius:50%;box-sizing:border-box";(document.fullscreenElement||document.body).append(r);setTimeout(()=>r.remove(),450);return 1`).catch(() => {});
	const click = async (x, y) => { await ring(x, y); await sleep(150); for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await D.cdp("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: 1 }); await sleep(300); };
	const at = async (x, fx, fy) => { const r = await D.ev(`const e=${x};if(!e)return null;e.scrollIntoView({block:"nearest"});const r=e.getBoundingClientRect();return [r.left+r.width*${fx ?? 0.5},r.top+r.height*${fy ?? 0.5}]`); if (!r) return console.log("not there:", x); await click(r[0], r[1]); };
	const btn = re => `[...document.querySelectorAll("#main-content button")].find(b=>${re}.test(b.textContent.trim())&&b.offsetParent&&!b.disabled)`;
	const open = async s => { await at(`[...document.querySelectorAll('a[href*="${s}"]')].find(a=>a.offsetParent&&a.getBoundingClientRect().height>60)`); await D.until("window.MESBUNDLE&&MESBUNDLE.slug==='" + s + "'&&document.readyState==='complete'", s); await sleep(1500); };
	const home = async () => { await D.ev("location.href='/index.html';return 1").catch(() => {}); await sleep(300); await D.until("window.MESBUNDLE&&!MESBUNDLE.slug&&document.readyState==='complete'", "list"); await sleep(1300); };
	const sq = (f, r) => at('document.querySelector("#ch-board")', (f + 0.5) / 8, (7.5 - r) / 8);
	await sleep(2500);
	await open("chess"); await sq(4, 1); await sq(4, 3); await sleep(3000); await sq(6, 0); await sq(5, 2); await sleep(3000); await home();
	await open("solitaire"); for (let i = 0; i < 2; i++) { const p = await D.ev("const r=document.querySelector('.sl-card').getBoundingClientRect(),g=document.querySelector('#sl-stage').getBoundingClientRect();return [g.left+r.width/2+8,g.top+r.height/2+6]"); await click(p[0], p[1]); await sleep(700); } await sleep(700); await home();
	await open("poker"); await at(btn("/^Deal me in/")); for (let i = 0; i < 4; i++) { await sleep(1400); if (await D.ev("return !!" + btn("/^(Check|Call)/"))) await at(btn("/^(Check|Call)/")); } await home();
	await open("billiards"); await sleep(3000); await home();
	await open("dice-roller"); await at('document.querySelector("#rn-roll")'); await sleep(1500); await at('document.querySelector("#rn-t-cards")'); await sleep(600); await at(btn("/^Deal hands/")); await sleep(1500); await home();
	await open("hover-racer"); await sleep(5000); await home();
	await open("chess"); await sleep(2500); await home(); await sleep(1000); on = false; await rec;
	fs.writeFileSync(path.join(T, "l.txt"), list.map(([f, t], i) => `file '${f}'\nduration ${(((list[i + 1] || [0, t + 500])[1] - t) / 1000).toFixed(3)}`).join("\n") + "\n"); fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
	execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(T, "l.txt"), "-r", "15", "-c:v", "libx264", "-preset", "fast", "-crf", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out]);
	fs.rmSync(T, { recursive: true }); console.log(list.length, "pictures,", Math.round((list[list.length - 1][1] - list[0][1]) / 1000), "s,", Math.round(fs.statSync(out).size / 1e6 * 10) / 10, "MB", D.logs.length ? D.logs : ""); await D.end(); process.exit(0);
})().catch(e => { console.log(e); process.exit(1); });
