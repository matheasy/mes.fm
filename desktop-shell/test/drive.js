/* Drives a real MES desktop app over the DevTools protocol, in a hidden window with its own data folder (used by apps/<id>/test.js).
   const D = await start("text", { files: [...], env }); await D.ev("return 1"); D.page(n) = another window; await D.end(); */
"use strict";
const { spawn, spawnSync } = require("child_process"), fs = require("fs"), os = require("os"), path = require("path");
const APP = path.resolve(__dirname, ".."), sleep = ms => new Promise(r => setTimeout(r, ms));
const T = { n: 0, bad: 0 }, started = new Set();   /* a test that runs out of time closes the programs it started: a leftover one blocks the next start with the same data folder */
setTimeout(() => { console.log("FAIL the test took too long"); for (const p of started) p.kill("SIGKILL"); process.exit(1); }, +process.env.MES_TEST_MS || 80000).unref();
function ok(c, m, x) { T.n++; if (!c) T.bad++; console.log((c ? "ok   " : "FAIL ") + m + (c || x === undefined ? "" : "  " + JSON.stringify(x))); return c; }
let runN = 0;
async function start(id, o) {
	o = o || {}; const bin = process.env.MES_BIN || require("electron"), pre = process.env.MES_BIN ? [] : [].concat(o.app || APP)   /* o.app, o.url: a program with a shell of its own */, port = 9200 + (process.pid * 7 + 31 * runN++) % 700;
	const dir = o.dir || fs.mkdtempSync(path.join(os.tmpdir(), "mesdesk-" + id + "-")), env = Object.assign({}, process.env, { MES_APP: id, MES_DESK_DATA: path.join(dir, "data"), MES_DESK_HIDDEN: "1" }, o.env);
	delete env.ELECTRON_RUN_AS_NODE;
	const args = f => [...pre, "--remote-debugging-port=" + port, ...(f || [])], p = spawn(bin, args(o.files), { env, cwd: dir, stdio: ["ignore", "ignore", "pipe"] }); started.add(p); let err = ""; p.stderr.on("data", d => { err += d; }); const gone = new Promise(r => p.on("exit", r));
	const logs = [], pages = new Map();
	async function targets() { try { return (await (await fetch("http://127.0.0.1:" + port + "/json")).json()).filter(x => x.type === "page" && (o.url || /^mes-app:/).test(x.url)); } catch (e) { return []; } }
	async function attach(t) {
		const ws = new WebSocket(t.webSocketDebuggerUrl), wait = {}; let i = 0; await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
		ws.onmessage = m => { m = JSON.parse(m.data); if (wait[m.id]) { wait[m.id](m); delete wait[m.id]; } else if (m.method === "Runtime.exceptionThrown") logs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); else if (m.method === "Log.entryAdded" && m.params.entry.level === "error") logs.push(m.params.entry.text + " " + (m.params.entry.url || "")); };
		ws.onclose = () => { for (const k of Object.keys(wait)) { wait[k]({ error: { message: "the window is gone" } }); delete wait[k]; } };
		const cdp = (method, params = {}) => new Promise(r => { if (ws.readyState !== 1) return r({ error: { message: "the window is gone" } }); wait[++i] = r; ws.send(JSON.stringify({ id: i, method, params })); }); await cdp("Runtime.enable"); await cdp("Log.enable");
		const ev = async x => { const m = await cdp("Runtime.evaluate", { expression: "(async()=>{" + x + "})()", awaitPromise: true, returnByValue: true, userGesture: true }), r = m.result; if (!r) throw new Error(JSON.stringify(m.error)); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
		const until = async (x, m, ms) => { const end = Date.now() + (ms || 9000); while (Date.now() < end) { try { if (await ev("return !!(" + x + ")")) return true; } catch (e) { if (Date.now() > end - 500) throw e; } await sleep(100); } ok(false, "waited for " + m); return false; };
		const shot = async f => { const s = await cdp("Page.captureScreenshot", { format: "png" }); if (s.result) fs.writeFileSync(f, Buffer.from(s.result.data, "base64")); };
		const key = async (k, code, mod) => { for (const type of ["rawKeyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", { type, key: k, code, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0), modifiers: mod || 0 }); };
		const click = async q => { const at = await ev("const r=document.querySelector(" + JSON.stringify(q) + ").getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]"); for (const type of ["mousePressed", "mouseReleased"]) await cdp("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "left", clickCount: 1 }); };   // a real click with the mouse
		return { id: t.id, ws, cdp, ev, until, shot, key, click, type: s => cdp("Input.insertText", { text: s }), size: (w, h, dark) => Promise.all([cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false }), cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] })]) };
	}
	async function windows(n, ms) {   /* waits until there are n windows, attached; order = as they were first seen */
		const end = Date.now() + (ms || 20000); let l;
		do { l = await targets(); if (n === undefined ? l.length : l.length === n) break; await sleep(120); } while (Date.now() < end);
		for (const t of l.reverse()) if (!pages.has(t.id)) pages.set(t.id, await attach(t)); for (const k of [...pages.keys()]) if (!l.some(t => t.id === k)) pages.delete(k); return [...pages.values()];
	}
	const first = (await windows())[0]; if (!first) { p.kill("SIGKILL"); throw new Error("the app did not start: " + err.slice(-800)); }
	return { dir, env, port, first, ev: first.ev, until: first.until, cdp: first.cdp, shot: first.shot, windows, logs, gone, proc: p,
		second: f => process.env.MES_OPEN ? spawnSync("open", ["-g", "-a", process.env.MES_OPEN, ...f], { cwd: dir, timeout: 15000 }) : spawnSync(bin, [...pre, ...f], { env, cwd: dir, timeout: 15000 }),   /* the program started again with files: hands them to the running one */
		answers: l => fs.writeFileSync(path.join(dir, "data", "answers.json"), JSON.stringify(l)), asked: () => { try { return fs.readFileSync(path.join(dir, "data", "asked.log"), "utf8").trim().split("\n").map(x => JSON.parse(x)); } catch (e) { return []; } },
		outside: () => { try { return fs.readFileSync(path.join(dir, "data", "outside.log"), "utf8").trim().split("\n"); } catch (e) { return []; } },
		end: async keep => { p.kill("SIGKILL"); await Promise.race([gone, sleep(1500)]); if (!keep) try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch (e) {} } };
}
function done() { console.log(T.n - T.bad + "/" + T.n + " passed"); process.exit(T.bad ? 1 : 0); }
/* words that can hardly be read: contrast under 3 between a text and what is painted behind it (dark mode slips) */
const FAINT = `const L=c=>{const m=(c.match(/[\\d.]+/g)||[0,0,0]).map(Number);if(/^color\\(/.test(c))for(let i=0;i<3;i++)m[i]*=255;return{r:m[0],g:m[1],b:m[2],a:m.length>3?m[3]:1}},lum=c=>{const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(c.r)+.7152*f(c.g)+.0722*f(c.b)},over=(a,b)=>({r:a.r*a.a+b.r*(1-a.a),g:a.g*a.a+b.g*(1-a.a),b:a.b*a.a+b.b*(1-a.a),a:1});
const out=[],w=document.createTreeWalker(document.body,4);let n;while(n=w.nextNode()){const t=n.nodeValue.trim(),e=n.parentElement;if(!t||!/[\\p{L}\\p{N}]/u.test(t)||!e||!e.offsetParent||e.closest('svg,script,style,[disabled],[aria-disabled=true],.sr-only'))continue;const r=e.getBoundingClientRect();if(r.width<3||r.height<3)continue;const s=getComputedStyle(e);if(s.visibility==='hidden')continue;
let bg=null,st=[],pic=false,op=1;for(let x=e;x;x=x.parentElement){const y=getComputedStyle(x);op*=+y.opacity;if(y.backgroundImage!=='none')pic=true;const c=L(y.backgroundColor);if(c.a>0){st.push(c);if(c.a>=1)break}}if(pic||op<.4)continue;bg=st.reverse().reduce((b,c)=>over(c,b),{r:22,g:25,b:29,a:1});const f=over(L(s.color),bg),a=lum(f),b=lum(bg),k=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);if(k<3)out.push(t.slice(0,40)+' '+k.toFixed(1))}return[...new Set(out)]`;
module.exports = { FAINT, start, ok, sleep, done, tmp: id => fs.mkdtempSync(path.join(os.tmpdir(), "mesdesk-" + id + "-")) };
