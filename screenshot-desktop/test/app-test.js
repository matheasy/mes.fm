/* node test/app-test.js [program] : drives the real app over CDP with its own data folder: where Save puts a screenshot (ask / folder), the choice
   beside Save and the one in Settings. The system's save and folder windows are answered by test/app-main.js. ~10 s. */
"use strict";
const { spawn } = require("child_process"), fs = require("fs"), os = require("os"), path = require("path"), PORT = 9850 + (process.pid % 100);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "messhot-app-")), sleep = ms => new Promise(r => setTimeout(r, ms)); let n = 0, bad = 0;
function ok(c, m, x) { n++; if (!c) bad++; console.log((c ? "ok   " : "FAIL ") + m + (c ? "" : "  " + JSON.stringify(x))); }
(async () => {
	const srv = require("http").createServer((q, r) => r.end(JSON.stringify({ screenshot: { v: "99.0.0", what: "Test", sha: {} } }))); await new Promise(r => srv.listen(0, "127.0.0.1", r));
	const p = spawn(require("electron"), [path.join(__dirname, "app-main.js"), "--remote-debugging-port=" + PORT, "--hidden"], { env: Object.assign({}, process.env, { MES_TEST_DIR: dir, MES_DESK_UPDATE: "http://127.0.0.1:" + srv.address().port + "/" }), stdio: ["ignore", "ignore", "pipe"] }); let err = ""; p.stderr.on("data", d => { err += d; });
	try {
		let t; for (let i = 0; i < 80 && !t; i++) { await sleep(250); try { t = (await (await fetch("http://127.0.0.1:" + PORT + "/json")).json()).find(x => x.type === "page" && /index\.html/.test(x.url)); } catch (e) {} }
		if (!t) throw new Error("the app did not start: " + err.slice(-600));
		const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; }); let id = 0; const wait = {}; ws.onmessage = m => { m = JSON.parse(m.data); if (wait[m.id]) wait[m.id](m); };
		const ev = async x => { const r = (await new Promise(q => { wait[++id] = q; ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression: "(async()=>{const $=i=>document.getElementById(i),w=ms=>new Promise(r=>setTimeout(r,ms));" + x + "})()", awaitPromise: true, returnByValue: true, userGesture: true } })); })).result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description); return r.result.value; };
		const asked = () => { try { return fs.readFileSync(path.join(dir, "asked.log"), "utf8").trim().split("\n"); } catch (e) { return []; } }, ls = d => { try { return fs.readdirSync(path.join(dir, d)).sort(); } catch (e) { return []; } };
		await sleep(700); await ev("const c=document.createElement('canvas');c.width=300;c.height=200;c.getContext('2d').fillRect(0,0,99,99);await MESScreenshot.add(c,'My shot');await w(300)");
		const opt = await ev("return [$('ss-save').textContent,$('ss-saveto').value,$('ss-saveto').hidden,[...$('ss-saveto').options].map(o=>o.textContent)]"); ok(/Save/.test(opt[0]) && opt[1] === "ask" && !opt[2] && /MES Screenshots/.test(opt[3][1]), "asks by default, the folder is the other choice", opt);
		await ev("$('ss-save').click();await w(700)"); ok(asked().length === 1 && /My shot\.png$/.test(asked()[0]) && ls("asked").join() === "My shot.png", "Save opens the save window and writes there", [asked(), ls("asked")]);
		await ev("MESScreenshot.save();await w(700)"); ok(asked().length === 2 && asked()[1].startsWith("save " + path.join(dir, "asked")), "so does Ctrl+S, in the folder used last", asked());
		await ev("$('ss-saveto').value='folder';$('ss-saveto').dispatchEvent(new Event('change'));await w(300);$('ss-save').click();await w(500);$('ss-save').click();await w(500)"); ok(asked().length === 2 && ls("pictures/MES Screenshots").join() === "My shot (2).png,My shot.png", "always to the folder: no window, a free name", [asked(), ls("pictures/MES Screenshots")]);
		await ev("$('ss-saveto').value='pick';$('ss-saveto').dispatchEvent(new Event('change'));await w(500);$('ss-save').click();await w(500)"); ok(ls("picked").join() === "My shot.png" && /picked/.test(await ev("return $('ss-saveto').selectedOptions[0].textContent")), "another folder", ls("picked"));
		await ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'S',code:'KeyS',ctrlKey:true,altKey:true,shiftKey:true,bubbles:true}));await w(600)"); ok(asked().filter(x => /^save/.test(x)).length === 3, "Save as still asks", asked());
		const st = JSON.parse(fs.readFileSync(path.join(dir, "data", "settings.json"), "utf8")); ok(st.askSave === false && /picked$/.test(st.saveDir), "the choice is kept", st);
		let up = null; for (let i = 0; i < 40 && !up; i++) { await sleep(250); up = await ev("const c=document.querySelector('.desk-upd');return c&&c.textContent"); } ok(/99\.0\.0/.test(up), "a newer version is told on a card", up);
	} catch (e) { bad++; console.log("FAIL", e.message); }
	p.kill("SIGKILL"); await sleep(400); fs.rmSync(dir, { recursive: true, force: true }); console.log(n - bad + "/" + n + " passed"); process.exit(bad ? 1 : 0);
})();
