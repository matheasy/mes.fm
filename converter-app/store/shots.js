/* The raw pictures for make-shots.py: the built phone page (www/) in a hidden Electron window, with real files, really converted (demo/make.sh first).
   node converter-app/store/shots.js [ipad|iphone] */
"use strict";
const path = require("path"), fs = require("fs"), os = require("os"), { spawnSync } = require("child_process"), ROOT = path.join(__dirname, "..", "..");
if (!process.versions.electron) { const env = Object.assign({}, process.env); delete env.ELECTRON_RUN_AS_NODE; process.exit(spawnSync(require(path.join(ROOT, "desktop-shell", "node_modules", "electron")), [__filename, ...process.argv.slice(2)], { env, stdio: ["ignore", "inherit", "ignore"], timeout: 110000 }).status || 0); }
const { app, BrowserWindow, protocol } = require("electron"), WWW = path.join(__dirname, "..", "www"), RAW = path.join(__dirname, "raw"), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mesconv-shots-")), PLUGIN = eval(/const PLUGIN = (`[\s\S]*?`);/.exec(fs.readFileSync(path.join(__dirname, "..", "test.js"), "utf8"))[1]), T = { html: "text/html", js: "text/javascript", mjs: "text/javascript", png: "image/png", wasm: "application/wasm" };
const PICS = ["Lake at sunrise.heic", "Beach at sunset.heic", "Autumn road.tif", "Camping under the stars.png"], MIX = ["Lake at sunrise.heic", "Beach at sunset.heic", "Road trip.mov", "Old family film.wmv", "Guitar evening.wav", "Trip.7z"];
const GO = "MESConvert.options();MESConvert.run();await sleep(300);while(MESConvert.running())await sleep(100);await sleep(300);";
const VIEWS = [[MIX, "Object.assign(S.picture,{act:'convert',to:'jpg',q:90});Object.assign(S.video,{act:'convert',to:'mp4'});Object.assign(S.sound,{act:'convert',to:'mp3'});" + GO], [PICS, "Object.assign(S.picture,{act:'convert',to:'jpg'});MESConvert.options();MESConvert.tab('picture');document.getElementById('cv').classList.add('opt-open')"], [PICS, "document.getElementById('cv').classList.remove('opt-open');Object.assign(S.picture,{act:'shrink',level:'balanced',keepf:'jpg'});" + GO + "document.querySelector('[data-a=cmp]').click();await sleep(900)"], [["Road trip.mov", "Old family film.wmv"], "Object.assign(S.video,{act:'shrink',level:'balanced',mb:0});" + GO]];
const SIZES = { iphone: [440, 956, 3], ipad: [1032, 1376, 2] };
app.setPath("userData", path.join(tmp, "ud")); protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
app.whenReady().then(async () => {
	let code = 0;
	try {
		protocol.handle("app", r => { const p = decodeURIComponent(new URL(r.url).pathname), f = p.startsWith("/__demo/") ? path.join(__dirname, "demo", path.basename(p)) : path.join(WWW, p === "/" ? "index.html" : p); if (!fs.existsSync(f)) return new Response("", { status: 404 }); let b = fs.readFileSync(f); if (p === "/") b = b.toString().replace("<head>", "<head><script>" + PLUGIN + "</script>"); return new Response(b, { headers: { "content-type": T[f.split(".").pop()] || "application/octet-stream" } }); });
		fs.mkdirSync(RAW, { recursive: true }); const pause = t => new Promise(r => setTimeout(r, t)), want = process.argv.slice(2).filter(a => SIZES[a]);
		for (const dev of want.length ? want : Object.keys(SIZES)) {
			const [width, height, k] = SIZES[dev], w = new BrowserWindow({ show: false, width, height, useContentSize: true, webPreferences: { backgroundThrottling: false } }), d = w.webContents.debugger; d.attach("1.3"); await w.loadURL("app://localhost/none").catch(() => { });
			await d.sendCommand("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: k, mobile: true, screenWidth: width, screenHeight: height }); await w.loadURL("app://localhost/"); await pause(1500); const ev = x => w.webContents.executeJavaScript("(async()=>{const sleep=t=>new Promise(r=>setTimeout(r,t)),S=MESConvert.S;" + x + ";return 1})()");
			for (let i = 0; i < VIEWS.length; i++) {
				await d.sendCommand("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: i === 2 ? "dark" : "light" }] });
				await ev(`MESAppBack();MESConvert.clear();const l=[];for(const n of ${JSON.stringify(VIEWS[i][0])})l.push(new File([await(await fetch('/__demo/'+encodeURIComponent(n))).blob()],n));MESConvert.add(l);await sleep(200);while(MESConvert.busy())await sleep(100);` + VIEWS[i][1] + ";document.getElementById('cv-toast').hidden=true"); await pause(500);
				const s = await d.sendCommand("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(path.join(RAW, `${dev}-${i + 1}.png`), Buffer.from(s.data, "base64")); console.log(dev, i + 1);
			}
			w.destroy();
		}
	} catch (e) { console.log("FAIL", e.message); code = 1; }
	fs.rmSync(tmp, { recursive: true, force: true }); app.exit(code);
});
app.on("window-all-closed", () => { });
