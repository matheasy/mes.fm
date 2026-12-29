/* node test/pen-button.js [rounds] [notes|draw] : the pen's eraser button (key E) held while the pen arrives over MES Notes and another program is in front,
   with the timing recorded on the owner's Huion (E comes 4 to 14 ms after the pen). Mac only; shows two windows and moves the pointer for some seconds.
   Needs python3 build-www.py <program> first, and a terminal that may send keys (Accessibility). */
"use strict";
const ID = process.argv[3] || "notes", N = ID === "notes", TOOL = N ? "MESNotesApp.ui.tool" : "document.querySelector('#dr-tools [aria-pressed=true]').dataset.tool", PEN = N ? "pen" : "brush";
const { spawn, spawnSync } = require("child_process"), path = require("path"), os = require("os"), { start, sleep, ok, done } = require("./drive.js");
const BIN = path.join(os.tmpdir(), "mes-pen-play"), SRC = path.join(__dirname, "native/pen-play.m");
(async () => {
	const b = spawnSync("clang", ["-fobjc-arc", "-framework", "Cocoa", SRC, "-o", BIN]); if (b.status) throw new Error(String(b.stderr));
	const D = await start(ID, { env: { MES_DESK_HIDDEN: "", MES_DESK_FULL: "1" } }); await D.until(N ? "window.MESNotesApp&&MESNotesApp.page&&MESNotesApp.page()" : "window.MESDrawApp&&document.querySelector('#dr-tools [data-tool=brush]')", "the notes"); await sleep(1500);
	const at = await D.ev(`document.querySelector('${N ? '#nt [data-pen="0"]' : "#dr-tools [data-tool=brush]"}').click();window.K=[];for(const t of ['keydown','keyup'])document.addEventListener(t,e=>K.push([t,e.key,${TOOL}].join(' ')),true);const r=document.getElementById('${N ? "nt-stage" : "dr-cv"}').getBoundingClientRect();return [Math.round(screenX+r.left+r.width/2),Math.round(screenY+(outerHeight-innerHeight)+r.top+r.height/2)]`);
	const victim = async () => { const p = spawn(BIN, ["victim"]); p.got = ""; p.stdout.on("data", d => { p.got += d; }); await sleep(900); return p; };
	const play = (ms, hold) => new Promise(r => { const p = spawn(BIN, ["play", at[0], at[1], ms, hold].map(String)); let o = ""; p.stdout.on("data", d => { o += d; }); p.on("exit", c => r(c ? o || "ended " + c : "")); });
	for (let n = 0; n < (+process.argv[2] || 2); n++) for (const ms of [4, 8, 14, 60, 150]) {
		const v = await victim(); await D.ev("K.length=0;return 1"); const run = play(ms, 900); await sleep(650); const mid = await D.ev("return " + TOOL), e = await run; await sleep(250);
		const r = await D.ev("return {tool:" + TOOL + ",front:document.hasFocus(),K:K.slice()}"); v.kill();
		ok(!e && !/key/.test(v.got) && mid === "eraser" && r.tool === PEN && r.front, "button " + ms + " ms after the pen: no e in the other program, erases while held, then the pen again", { e, got: v.got, mid, r }); await sleep(200);
	}
	/* after it the E of the keyboard belongs to everybody again */
	const v = await victim(); spawnSync("osascript", ["-e", 'tell application "System Events" to keystroke "e"']); await sleep(300); ok(/key e/.test(v.got), "afterwards an e typed in the other program arrives there", v.got); v.kill();
	ok(!D.logs.length, "no errors in the page", D.logs.slice(0, 3)); await D.end(); done();
})().catch(e => { console.log("ERR", e.message); process.exit(1); });
