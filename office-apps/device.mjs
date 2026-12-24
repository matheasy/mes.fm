/* Drives a MES app that runs on an Android emulator or a phone on a cable (debug build): JavaScript in the app's page over DevTools,
   real taps / swipes / Back and the system's own windows over adb. ANDROID_SERIAL picks the device.
     const D = await device("fm.mes.draw");  D.ev("return MESDrawApp.doc.w")  D.tap("Save to gallery")  D.shot("a.png")  D.ok(cond, "text")  D.end() */
import { execFileSync } from "node:child_process"; import { writeFileSync } from "node:fs"; import { homedir } from "node:os";
const ADB = homedir() + "/Library/Android/sdk/platform-tools/adb", SER = process.env.ANDROID_SERIAL; if (!SER) throw new Error("set ANDROID_SERIAL");
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const adb = (...a) => execFileSync(ADB, ["-s", SER, ...a], { maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] });
export const sh = c => adb("shell", c).toString().trim();
export async function device(pkg, port = 9471) {
	let ws, id = 0, good = 0, all = 0; const pend = {}, logs = [];
	const D = {
		logs, async start(fresh) { if (fresh) sh("pm clear " + pkg); else sh("am force-stop " + pkg); sh("logcat -c"); sh(`monkey -p ${pkg} -c android.intent.category.LAUNCHER 1`); await D.attach(); },
		async attach() {
			if (ws) try { ws.close(); } catch (e) { /* gone */ } let pid; for (let i = 0; i < 60 && !pid; i++) { try { pid = sh("pidof " + pkg); } catch (e) { await sleep(300); } }
			adb("forward", "tcp:" + port, "localabstract:webview_devtools_remote_" + pid); let l; for (let i = 0; i < 80; i++) { try { l = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter(t => t.type === "page"); if (l.length) break; } catch (e) { /* not yet */ } await sleep(300); }
			ws = new WebSocket(l[0].webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
			ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } else if (d.method === "Runtime.exceptionThrown") logs.push(((d.params.exceptionDetails.exception || {}).description || d.params.exceptionDetails.text).slice(0, 300)); };
			await D.send("Runtime.enable");
		},
		send: (method, params = {}) => new Promise((res, rej) => { const i = ++id; const t = setTimeout(() => rej(new Error("no answer: " + method)), 60000); pend[i] = d => { clearTimeout(t); d.error ? rej(new Error(d.error.message)) : res(d.result); }; ws.send(JSON.stringify({ id: i, method, params })); }),
		async ev(e) { const r = await D.send("Runtime.evaluate", { expression: "(async()=>{" + e + "\n})()", awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text); return r.result.value; },
		async until(e, what, ms = 25000) { const t = Date.now(); while (Date.now() - t < ms) { if (await D.ev("return !!(" + e + ")").catch(() => 0)) return true; await sleep(200); } throw new Error("waited for " + what); },
		/* the system's own windows and the page: a real tap on the thing with this text (or description) */
		async nodes() { for (let i = 0; i < 4; i++) { try { const x = (sh("uiautomator dump /sdcard/u.xml >/dev/null 2>&1; cat /sdcard/u.xml; rm -f /sdcard/u.xml")); if (x.includes("<node")) return [...x.matchAll(/<node [^>]*>/g)].map(m => { const g = k => (m[0].match(new RegExp(" " + k + '="([^"]*)"')) || [])[1] || "", b = g("bounds").match(/\d+/g).map(Number); return { text: g("text") || g("content-desc"), id: g("resource-id"), x: (b[0] + b[2]) / 2 | 0, y: (b[1] + b[3]) / 2 | 0 }; }); } catch (e) { /* busy */ } await sleep(500); } return []; },
		async tap(what, ms = 15000) { const t = Date.now(), re = what instanceof RegExp ? what : null; while (Date.now() - t < ms) { const n = (await D.nodes()).find(n => re ? re.test(n.text) || re.test(n.id) : n.text === what); if (n) { sh(`input tap ${n.x} ${n.y}`); await sleep(700); return n; } await sleep(400); } throw new Error("nothing to tap: " + what + " / " + (await D.nodes()).map(n => n.text).filter(Boolean).slice(0, 25).join(" | ")); },
		/* page coordinates (CSS pixels) to a real finger */
		/* the app fills the whole screen, so page pixels times the density are screen pixels */
		async at(x, y) { const k = D.k || (D.k = await D.ev("return devicePixelRatio")); return [x * k | 0, y * k | 0]; },
		async press(sel) { const p = await D.ev(`const all=[...document.querySelectorAll(${JSON.stringify(sel.css || sel)})],e=${sel.text ? `all.find(b=>b.getClientRects().length&&new RegExp(${JSON.stringify(sel.text)}).test(b.textContent))` : "all.find(b=>b.getClientRects().length)"};if(!e)return null;e.scrollIntoView({block:"nearest",inline:"nearest"});const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]`); if (!p) throw new Error("not on the page: " + JSON.stringify(sel)); const q = await D.at(p[0], p[1]); sh(`input tap ${q[0]} ${q[1]}`); await sleep(500); },
		async drag(x, y, x2, y2, ms = 400) { const a = await D.at(x, y), b = await D.at(x2, y2); sh(`input swipe ${a[0]} ${a[1]} ${b[0]} ${b[1]} ${ms}`); await sleep(400); },
		back: async () => { sh("input keyevent 4"); await sleep(500); }, shot: f => writeFileSync(f, adb("exec-out", "screencap", "-p")),
		alive: () => { try { return sh("pidof " + pkg); } catch (e) { return ""; } }, crash: () => sh("logcat -d -b crash | tail -30"),
		ok(c, what, x) { all++; if (c) good++; console.log((c ? "ok   " : "FAIL ") + what + (c ? "" : "  " + JSON.stringify(x === undefined ? null : x))); return !!c; },
		end() { try { ws.close(); } catch (e) { /* gone */ } try { adb("forward", "--remove", "tcp:" + port); } catch (e) { /* gone */ } console.log(good + "/" + all + " passed"); process.exit(good === all ? 0 : 1); }
	};
	return D;
}
