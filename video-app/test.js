/* Tests the built phone page (www/) in a hidden Electron window of phone size, with a stand-in for the native plugin.
   node video-app/test.js   (needs desktop-shell/node_modules and ffmpeg; run build-www.py first) */
"use strict";
const path = require("path"), fs = require("fs"), os = require("os"), { execFileSync, spawnSync } = require("child_process");
if (!process.versions.electron) {
	const bin = require(path.join(__dirname, "..", "desktop-shell", "node_modules", "electron")), env = Object.assign({}, process.env); delete env.ELECTRON_RUN_AS_NODE;
	const r = spawnSync(bin, [__filename], { env, encoding: "utf8", timeout: 110000 }); process.stdout.write((r.stdout || "").split("\n").filter(l => /^(ok|FAIL|\d+\/)/.test(l)).join("\n") + "\n"); process.exit(r.status === 0 ? 0 : 1);
}
const { app, BrowserWindow, protocol } = require("electron"), WWW = path.join(__dirname, "www"), dir = fs.mkdtempSync(path.join(os.tmpdir(), "mesvideo-phone-"));
let n = 0, bad = 0; const ok = (c, m, x) => { n++; if (!c) bad++; console.log((c ? "ok   " : "FAIL ") + m + (c ? "" : "  " + JSON.stringify(x))); }, sleep = t => new Promise(r => setTimeout(r, t));
const end = () => { console.log(n - bad + "/" + n + " passed"); fs.rmSync(dir, { recursive: true, force: true }); app.exit(bad ? 1 : 0); };
setTimeout(() => { ok(false, "finished in time"); end(); }, 100000);
app.setPath("userData", path.join(dir, "ud")); app.on("window-all-closed", () => { });
protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
const T = { html: "text/html", js: "text/javascript", mjs: "text/javascript", css: "text/css", png: "image/png", wasm: "application/wasm" };
// the native side: files handed over are read from `dir`, saved ones land there
const PLUGIN = `(function(){var saved={},id=0;var ok=function(v){return Promise.resolve(v||{})};window.__native={saved:saved,awake:[],dropped:[]};
window.Capacitor={isNativePlatform:function(){return true},getPlatform:function(){return "ios"},convertFileSrc:function(p){return p},Plugins:{AppSave:{addListener:function(){return ok()},bars:function(){return ok()},takeOpened:function(){return ok({files:[]})},takeText:function(){return ok()},
awake:function(o){__native.awake.push(o.on);return ok()},dropFile:function(o){__native.dropped.push(o.path);return ok()},readPart:function(o){return fetch("/__part?p="+encodeURIComponent(o.path)+"&at="+o.at+"&len="+o.len).then(function(r){return r.text()}).then(function(t){return {data:t}})}}}};})();`;
app.whenReady().then(async () => {
	const clip = path.join(dir, "clip.mp4"), tone = path.join(dir, "tone.wav");
	execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=red:s=640x360:r=30:d=4", "-f", "lavfi", "-i", "sine=440:d=4", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", clip]); execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=1500:d=1", tone]);
	protocol.handle("app", r => {
		const u = new URL(r.url), p = decodeURIComponent(u.pathname);
		if (p === "/__f") return new Response(fs.readFileSync(path.join(dir, u.searchParams.get("f"))));
		if (p === "/__part") { const b = fs.readFileSync(path.join(dir, path.basename(u.searchParams.get("p")))), at = +u.searchParams.get("at"); return new Response(b.subarray(at, at + Math.min(+u.searchParams.get("len"), 20000)).toString("base64")); }
		const f = path.join(WWW, p === "/" ? "index.html" : p); if (!fs.existsSync(f)) return new Response("", { status: 404 });
		let b = fs.readFileSync(f); if (p === "/") b = b.toString().replace("<head>", "<head><script>" + PLUGIN + "</script>"); return new Response(b, { headers: { "content-type": T[f.split(".").pop()] || "application/octet-stream" } });
	});
	const w = new BrowserWindow({ show: false, width: 390, height: 844, useContentSize: true, webPreferences: { backgroundThrottling: false } }), errs = []; w.webContents.on("console-message", e => { if (e.level === "error" && !/404|Failed to load/.test(e.message)) errs.push(e.message); });
	const dbg = w.webContents.debugger; dbg.attach("1.3"); const size = (a, b) => dbg.sendCommand("Emulation.setDeviceMetricsOverride", { width: a, height: b, deviceScaleFactor: 2, mobile: true, screenWidth: a, screenHeight: b });
	const ev = x => w.webContents.executeJavaScript(`(async()=>{const E=window.MESVideoEditor,A=E&&E.app,M=window.MESVideoApp,H=window.MESVideoHost,$=i=>document.getElementById(i),sleep=t=>new Promise(r=>setTimeout(r,t)),until=async f=>{for(let i=0;i<200;i++){if(await f())return true;await sleep(100)}return false},opfs=async()=>{const l=[];for await(const k of (await navigator.storage.getDirectory()).keys())l.push(k);return l};${x}})()`, true);
	await w.loadURL("app://localhost/none").catch(() => { }); await size(390, 844); await w.loadURL("app://localhost/"); await sleep(1200);
	try {
		// ---- layout
		const wide = "const o=[];document.querySelectorAll('#vd *').forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&r.right>innerWidth+1&&!e.closest('.vd-tools,.vd-rail,.vd-tl,[hidden]'))o.push(e.id||e.className)});return [document.documentElement.scrollWidth<=innerWidth,o.slice(0,5)]";
		ok(await ev("return document.documentElement.classList.contains('ph')"), "a narrow screen gets the phone layout"); let r = await ev(wide); ok(r[0] && !r[1].length, "nothing is wider than the phone", r);
		r = await ev("const t=$('vd-app').innerHTML+$('menu').innerHTML;return [!document.querySelector('.compact-nav,.site-header,ins.adsbygoogle,.mes-aside'),/adsbygoogle|googletag|fastcomments/i.test(document.documentElement.innerHTML)]"); ok(r[0] && !r[1], "no site header, ads, tracking or comments", r);
		ok(await ev("return ['https://mes.fm/video','https://mes.fm/all'].every(h=>$('menu').querySelector('a[href=\"'+h+'\"]'))"), "the menu links to mes.fm and to the other apps");
		await size(844, 390); await sleep(500); ok(await ev("return document.documentElement.classList.contains('ph-l')"), "sideways layout"); r = await ev(wide); ok(r[0] && !r[1].length, "nothing is too wide sideways", r);
		r = await ev("const a=$('vd-stagewrap').getBoundingClientRect(),b=document.querySelector('.vd-tl').getBoundingClientRect();return [a.height,b.height,a.right<=b.left+1]"); ok(r[0] > 200 && r[1] > 200 && r[2], "sideways: preview and timeline side by side", r); await size(390, 844); await sleep(400);
		// ---- a file another app hands over
		r = await ev("const f=await H.fromPath('/in/clip.mp4','Beach day.mp4','video/mp4');window.__f=f;return [f.size,f.name,f.__opfs,__native.dropped]"); ok(r[0] === fs.statSync(clip).size && r[1] === "Beach day.mp4" && r[3].length === 1, "a handed-over file is read in pieces and its first copy removed", r);
		await ev("await M.bring([__f]);return 1"); ok(await ev("return until(()=>E.bin[0]&&E.bin[0].state==='ready'&&E.root.clips.length===1)"), "it is on the timeline at once"); ok(await ev("return E.bin[0].ref.opfs===__f.__opfs"), "and is not copied a second time");
		await sleep(500); await ev("const b=await(await fetch('/__f?f=tone.wav')).blob();await M.bring([new File([b],'tone.wav',{type:'audio/wav'})]);return 1"); ok(await ev("return until(()=>E.bin[1]&&E.bin[1].state==='ready'&&E.bin[1].ref&&E.bin[1].ref.opfs)"), "a picked sound is copied into the app");
		r = await ev("const a=[A.ui.noLeft];a.push(M.back(),A.ui.noLeft,A.ui.noRight,M.back());return a"); ok(r.join() === "false,true,true,true,false", "Back closes the library first, then leaves", r);
		// ---- export
		await ev("E.preview.seek(1);$('vd-split').click();E.sel=[E.root.clips[0].id];E.emit('select');$('vd-ripple').click();const m=E.bin[1];const el=[...document.querySelectorAll('.vd-mi')].find(x=>/tone/.test(x.textContent));el.querySelector('button').click();await sleep(300);const c=E.root.clips.find(c=>c.type==='audio');c.start=1;E.commit('t');return 1");
		await ev("window.MESAppSend=(b,n,m)=>{window.__sent=[b,n,m];return Promise.resolve()};A.openExport();await sleep(200);$('vd-x-go').click();return 1"); ok(await ev("return until(()=>$('ph-xrow'))"), "the export finishes"); ok(await ev("return !!H.encoderUsed"), "with an encoder that was tried first");
		r = await ev("return [__native.awake.join(),[...document.querySelectorAll('#ph-xrow button')].map(b=>b.textContent)]"); ok(/^true/.test(r[0]) && /false$/.test(r[0]), "the screen stays on during the export only", r); ok(r[1].join() === "Save to Photos,Share…,Save to Files", "Photos, share and Files are offered", r);
		const b64 = await ev("document.querySelector('#ph-xrow button').click();await until(()=>window.__sent);const u=new Uint8Array(await __sent[0].arrayBuffer());let s='';for(let i=0;i<u.length;i+=9000)s+=String.fromCharCode.apply(null,u.subarray(i,i+9000));return [__sent[2],btoa(s)]"); const out = path.join(dir, "out.mp4"); fs.writeFileSync(out, Buffer.from(b64[1], "base64")); ok(b64[0] === "save", "the first button saves to Photos");
		const pr = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,duration", "-of", "csv=p=0", out], { encoding: "utf8" }); ok(/h264,3\.0/.test(pr) && /aac/.test(pr), "3 s of H.264 with AAC sound", pr);
		const px = execFileSync("ffmpeg", ["-v", "error", "-ss", "1.5", "-i", out, "-vf", "scale=1:1", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]); ok(px[0] > 200 && px[1] < 50, "the picture is right", [...px]);
		const lvl = (a, b) => +/mean_volume: (\S+)/.exec(spawnSync("ffmpeg", ["-hide_banner", "-ss", a, "-to", b, "-i", out, "-af", "bandpass=f=1500:w=40,volumedetect", "-vn", "-f", "null", "-"], { encoding: "utf8" }).stderr)[1]; ok(lvl(1.2, 1.8) > -35 && lvl(0.1, 0.8) < -50, "the added sound is at its place only", [lvl(1.2, 1.8), lvl(0.1, 0.8)]);
		// the header as WebKit gives it (from a real iPhone export): the 2-byte AAC header has to come out; a plain one stays
		r = await ev("const u=new Uint8Array([3,128,128,128,34,0,0,0,4,128,128,128,20,64,20,0,24,0,0,0,0,0,0,0,0,0,5,128,128,128,2,17,144,6,1,2]);const f=d=>[...E.plainAac({decoderConfig:{description:d}}).decoderConfig.description].join();return [f(u),f(new Uint8Array([17,144]))]"); ok(r.join("|") === "17,144|17,144", "the sound header of an iPhone is unwrapped", r);
		// ---- projects
		await ev("A.closeDialog();await M.newProject();return 1"); r = await ev("return [E.root.clips.length,E.bin.length,M.list.length,M.list[0].n]"); ok(r.join() === "0,0,1,3" || r.join() === "0,0,1,2", "a new project keeps the last one", r);
		await ev("await M.tidy();return 1"); r = await ev("return opfs()"); ok(r.filter(k => /^in-/.test(k)).length === 2, "tidying keeps the files of closed projects", r);
		await ev("M.projects();await sleep(500);document.querySelector('[data-o]').click();return 1"); ok(await ev("return until(()=>E.root.clips.length>1&&E.bin.every(m=>m.state==='ready'))"), "an older project opens again with its files");
		w.webContents.reload(); for (let i = 0; i < 60; i++) { await sleep(300); if (await ev("return !!M&&!!E&&E.bin.length>0").catch(() => 0)) break; } ok(await ev("return until(()=>E.root.clips.length>1&&E.bin.length&&E.bin.every(m=>m.state==='ready'))"), "after a restart everything is still there", await ev("return [E.root.clips.map(c=>c.type),E.bin.map(m=>[m.name,m.state,m.status,m.ref]),await opfs(),M.cur,M.list.map(p=>[p.id,p.n,p.used])]"));
		await ev("M.projects();await sleep(500);document.querySelector('[data-d]').click();await sleep(200);document.querySelector('#as-box button').click();await sleep(1200);return 1"); r = await ev("return [M.list.length,E.root.clips.length,await opfs()]"); ok(!r[0] && !r[1] && !r[2].some(k => /^in-/.test(k)), "deleting a project frees its files", r);
		// ---- the clips start where the ruler says 0:00, on every size of screen (a tablet upright had them 60 px too far left)
		for (const [a, b, name] of [[390, 844, "phone"], [844, 390, "phone sideways"], [820, 1180, "tablet upright"], [1180, 820, "tablet sideways"], [500, 1180, "tablet, half the window"]]) {
			await dbg.sendCommand("Emulation.setDeviceMetricsOverride", { width: a, height: b, deviceScaleFactor: 2, mobile: true, screenWidth: a === 500 ? 820 : a, screenHeight: b }); w.webContents.reload(); await sleep(1500); await ev("return until(()=>window.MESVideoEditor&&MESVideoEditor.tl)");
			r = await ev("const m=await(await fetch('/__f?f=clip.mp4')).blob();if(!E.root.clips.length){await M.bring([new File([m],'c.mp4',{type:'video/mp4'})]);await until(()=>E.root.clips.length)}E.preview.seek(0);await sleep(300);const c=E.root.clips.find(x=>!x.start);const lane=document.querySelector('#vd .vd-lane').getBoundingClientRect(),h=document.querySelector('#vd .vd-playhead').getBoundingClientRect(),el=document.querySelector('#vd .vd-clip').getBoundingClientRect();return [lane.left,h.left+h.width/2,el.left]");
			ok(Math.abs(r[0] - r[1]) < 3 && r[2] >= r[0] - 1, name + ": the clips line up with the ruler", r);
		}
		ok(!errs.length, "no errors on the page", errs.slice(0, 3));
	} catch (e) { ok(false, "the test itself", e.message); }
	end();
});
