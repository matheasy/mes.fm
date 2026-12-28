/* The "Update available" note of the phone apps (mes.fm/main_js/app-update.js) in every app's built www/, with a pretended newer version, as an iPhone and as Android.
   desktop-shell/node_modules/.bin/electron desktop-shell/test/phone-updates.js [app ..]      (from the repository; an app without www/: its build-www.py first)
   Checks: the bar shows on top of nothing, Update leads to this app's own store page (number against check_app_store / listing: the one Apple gives for the bundle id, --live), Later puts it away, nothing without a newer version. */
"use strict";
const { app, BrowserWindow, session } = require("electron"), fs = require("fs"), path = require("path"), os = require("os"), R = path.resolve(__dirname, "../..");
const pre = path.join(os.tmpdir(), "mes-upd-pre.js"), live = process.argv.includes("--live"), NONE = { "kids-app": "on purpose (children)", "avatar-app": "", "gallery-app": "" };
fs.writeFileSync(pre, `const f0=window.fetch.bind(window),n=new URLSearchParams(location.search).get("new")!=="0";window.__q=[];window.fetch=(u,o)=>{u=String(u&&u.url||u);if(/itunes\\.apple\\.com/.test(u)){__q.push(u);return Promise.resolve(new Response(JSON.stringify({results:n?[{version:"99.0",trackId:7777777777,releaseNotes:"x"}]:[]})))}if(/apps\\/latest\\.json/.test(u)){__q.push(u);return Promise.resolve(new Response(JSON.stringify(new Proxy({},{}),0)||"{}")).then(()=>({ok:true,json:async()=>new Proxy({},{get:(t,k)=>k==="then"?undefined:{android:n?9999:0,name:"99.0"}})}))}return f0(u,o)};`);
app.setPath("userData", fs.mkdtempSync(path.join(os.tmpdir(), "mes-phupd-")));
let bad = 0, n = 0; const ok = (c, m, x) => { n++; if (!c) bad++; console.log((c ? "ok   " : "FAIL ") + m + (c || x === undefined ? "" : "  " + JSON.stringify(x))); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
	/* every app at its own address, with the newest script whatever the app was built with */
	const T = { html: "text/html", js: "text/javascript", mjs: "text/javascript", css: "text/css", json: "application/json", svg: "image/svg+xml", png: "image/png", wasm: "application/wasm", webp: "image/webp", jpg: "image/jpeg" };
	const srv = require("http").createServer((q, r) => { const a = q.headers.host.split(".")[0], u = decodeURIComponent(q.url.split("?")[0]), f = /\/app-update\.js$/.test(u) ? R + "/mes.fm/main_js/app-update.js" : path.join(R, a, "www", u); fs.readFile(f, (e, b) => { r.statusCode = e ? 404 : 200; r.setHeader("content-type", T[f.split(".").pop()] || "application/octet-stream"); r.end(b); }); });
	await new Promise(r => srv.listen(0, "127.0.0.1", r)); const port = srv.address().port;
	const args = process.argv.slice(2).filter(a => /-app$/.test(a)), list = args.length ? args : fs.readdirSync(R).filter(d => /-app$/.test(d) && fs.existsSync(R + "/" + d + "/android")), q = list.slice();
	async function one(a) {
		const page = R + "/" + a + "/www/index.html"; if (!fs.existsSync(page)) return console.log("--   " + a + ": no www/ (native, or not built)");
		const html = fs.readFileSync(page, "utf8"), t = /<script src="js\/app-update\.js"([^>]*)>/.exec(html); if (!t) return console.log("--   " + a + ": has no notice " + (NONE[a] || ""));
		const D = Object.fromEntries([...t[1].matchAll(/data-([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]])), gradle = fs.readFileSync(R + "/" + a + "/android/app/build.gradle", "utf8"), id = /applicationId\s+["']([^"']+)/.exec(gradle)[1];
		let e = D.android === id ? "" : "package " + D.android + " is not " + id; if (!D.ios) e += " no App Store number";
		if (live && D.ios) { const r = await (await fetch("https://itunes.apple.com/lookup?bundleId=" + id)).json(); if (r.results[0] && String(r.results[0].trackId) !== D.ios) e += " Apple says " + r.results[0].trackId; }
		const w = new BrowserWindow({ width: 390, height: 800, show: false, webPreferences: { preload: pre, contextIsolation: false, sandbox: true, webSecurity: false, partition: "p" + a, backgroundThrottling: false } }), ev = x => w.webContents.executeJavaScript("(async()=>{" + x + "})()");
		const load = async (p, nw) => { await Promise.race([w.loadURL("http://" + a + ".localhost:" + port + "/index.html?updtest=" + p + "&new=" + nw).catch(() => { }), sleep(9000)]); await sleep(900); if (nw === "1" && !(await ev("const g=document.querySelector(\".mu-go\"),r=g&&g.getBoundingClientRect();return !g||document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===g"))) await sleep(2000); };   /* a second look for apps that fill the window a moment after the start */
		try {
			for (const p of ["ios", "android"]) {
				const want = p === "ios" ? "https://apps.apple.com/app/id" + D.ios : "https://play.google.com/store/apps/details?id=" + id;
				await load(p, "0"); await ev("localStorage.clear()"); await load(p, "0"); if (await ev("return !!document.querySelector('.mes-upd,.mu-menu')")) e += " " + p + ": shows without a newer version";
				await ev("localStorage.clear()"); await load(p, "1");
				const r = await ev("const b=document.querySelectorAll('.mes-upd'),g=b[0]&&b[0].querySelector('.mu-go'),l=b[0]&&b[0].querySelector('button'),m=document.querySelector('.mu-menu');if(!g)return null;const x=g.getBoundingClientRect(),y=l.getBoundingClientRect();const at=document.elementFromPoint(x.x+x.width/2,x.y+x.height/2);return{seen:at===g,over:at&&at!==g?(at.id||at.className||at.tagName):'',bars:b.length,href:g.href,menu:m&&m.href,wide:y.right<=innerWidth,big:x.height>=36&&y.height>=36,say:b[0].textContent}");
				if (!r) { e += " " + p + ": no bar"; continue; } if (!r.seen || r.bars !== 1 || r.href !== want || (r.menu && r.menu !== want) || !r.wide || !r.big) e += " " + p + ": " + JSON.stringify(r);
				if (process.env.MES_SHOTS && p === "ios") fs.writeFileSync(process.env.MES_SHOTS + "/ph-" + a + ".png", (await w.webContents.capturePage()).toPNG());
				await ev("document.querySelector('.mes-upd button').click()"); await load(p, "1"); if (await ev("return !!document.querySelector('.mes-upd')")) e += " " + p + ": Later does not keep it away";
			}
		} catch (x) { e += " " + x.message; } w.destroy(); ok(!e, a + ": iPhone and Android, right store page, Later" + (e ? ":" + e : ""));
	}
	await Promise.all([0, 1, 2, 3].map(async () => { while (q.length) await one(q.shift()); })); console.log(n - bad + "/" + n + " passed"); app.exit(bad ? 1 : 0);
});
app.on("window-all-closed", () => { });
