/* The raw pictures for make-shots.py: the built phone page (www/) with the demo project, in a hidden Electron window.
   node video-app/store/shots.js [ipad|iphone]     (needs desktop-shell/node_modules; the clips: desktop-shell/apps/video/store/demo, made by demo/make.sh) */
"use strict";
const path = require("path"), fs = require("fs"), os = require("os"), { spawnSync } = require("child_process"), ROOT = path.join(__dirname, "..", "..");
if (!process.versions.electron) {
	const env = Object.assign({}, process.env); delete env.ELECTRON_RUN_AS_NODE;
	process.exit(spawnSync(require(path.join(ROOT, "desktop-shell", "node_modules", "electron")), [__filename, ...process.argv.slice(2)], { env, stdio: ["ignore", "inherit", "ignore"], timeout: 110000 }).status || 0);
}
const { app, BrowserWindow, protocol } = require("electron"), WWW = path.join(__dirname, "..", "www"), DEMO = path.join(ROOT, "desktop-shell", "apps", "video", "store", "demo"), RAW = path.join(__dirname, "raw"), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mesvideo-shots-"));
const test = fs.readFileSync(path.join(__dirname, "..", "test.js"), "utf8"), PLUGIN = eval(/const PLUGIN = (`[\s\S]*?`);/.exec(test)[1]);   // the same stand-in for the phone as in the test
const FILES = ["Lake sunrise.mp4", "Autumn road.mp4", "Beach at sunset.mp4", "Camping under the stars.mp4", "Acoustic morning.wav"], T = { html: "text/html", js: "text/javascript", mjs: "text/javascript", css: "text/css", png: "image/png", wasm: "application/wasm" };
const SHUT = "document.querySelectorAll('.ph-x').forEach(b=>b.offsetParent&&b.click());await sleep(300);";
const VIEWS = ["await demoAt(3);" + SHUT, "await demoAt(9,'Day 2');" + SHUT, "await demoAt(19,'Goodnight');" + SHUT, "await demoAt(13);document.querySelector('#vd-rail [data-cat=trans]').click();await sleep(700);"];
const SIZES = { iphone: [440, 956, 3], ipad: [1032, 1376, 2] };
app.setPath("userData", path.join(tmp, "ud")); protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
app.whenReady().then(async () => {
	let code = 0;
	try {
		protocol.handle("app", r => {
			const p = decodeURIComponent(new URL(r.url).pathname), f = p.startsWith("/__demo/") ? path.join(DEMO, path.basename(p)) : path.join(WWW, p === "/" ? "index.html" : p); if (!fs.existsSync(f)) return new Response("", { status: 404 });
			let b = fs.readFileSync(f); if (p === "/") b = b.toString().replace("<head>", "<head><script>" + PLUGIN + "</script>"); return new Response(b, { headers: { "content-type": T[f.split(".").pop()] || "application/octet-stream" } });
		});
		fs.mkdirSync(RAW, { recursive: true }); const pause = t => new Promise(r => setTimeout(r, t));
		for (const dev of process.argv.slice(2).filter(a => SIZES[a]).length ? process.argv.slice(2).filter(a => SIZES[a]) : Object.keys(SIZES)) {
			const [width, height, k] = SIZES[dev], w = new BrowserWindow({ show: false, width, height, useContentSize: true, webPreferences: { backgroundThrottling: false } }), d = w.webContents.debugger; d.attach("1.3");
			await w.loadURL("app://localhost/none").catch(() => { }); await d.sendCommand("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: k, mobile: true, screenWidth: width, screenHeight: height }); await w.loadURL("app://localhost/"); await pause(1500);
			const ev = x => w.webContents.executeJavaScript("(async()=>{const sleep=t=>new Promise(r=>setTimeout(r,t));" + x + ";return 1})()");
			await ev(`for(const n of ${JSON.stringify(FILES)})await MESVideoApp.bring([new File([await(await fetch('/__demo/'+encodeURIComponent(n))).blob()],n,{type:/wav/.test(n)?'audio/wav':'video/mp4'})]);` + fs.readFileSync(path.join(__dirname, "demo", "project.js"), "utf8") + ";await demoProject()");
			for (let i = 0; i < VIEWS.length; i++) { await ev(VIEWS[i]); await pause(400); const s = await d.sendCommand("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(path.join(RAW, `${dev}-${i + 1}.png`), Buffer.from(s.data, "base64")); console.log(dev, i + 1); }
			w.destroy();
		}
	} catch (e) { console.log("FAIL", e.message); code = 1; }
	fs.rmSync(tmp, { recursive: true, force: true }); app.exit(code);
});
app.on("window-all-closed", () => { });
