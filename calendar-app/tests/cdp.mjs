// node tests/cdp.mjs '<javascript>' : runs it in the app's web view on the emulator (debug build) and prints the result
// env ANDROID_SERIAL picks the emulator, PORT the local port (default 9484)
import { execFileSync as x } from "node:child_process"; import os from "node:os";
const adb = os.homedir() + "/Library/Android/sdk/platform-tools/adb", port = process.env.PORT || 9484;
const pid = x(adb, ["shell", "pidof", "fm.mes.calendar"]).toString().trim();
x(adb, ["forward", "tcp:" + port, "localabstract:webview_devtools_remote_" + pid]);
const l = await (await fetch(`http://127.0.0.1:${port}/json`)).json(), w = new WebSocket(l[0].webSocketDebuggerUrl);
await new Promise(r => w.onopen = r);
w.onmessage = m => { const d = JSON.parse(m.data); if (d.id !== 1) return; const r = d.result; console.log(r.exceptionDetails ? "ERROR " + JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails) : typeof r.result.value === "string" ? r.result.value : JSON.stringify(r.result.value)); w.close(); };
w.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: process.argv[2], awaitPromise: true, returnByValue: true, userGesture: true } }));
