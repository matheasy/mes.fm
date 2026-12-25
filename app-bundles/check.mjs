/* Opens every tool of a built bundle in headless Chrome the way the app shows it, uses it, and says what is wrong.
     node app-bundles/check.mjs <key> [--desktop | --tablet] [--only=slug,slug] [--jobs=8] [--part=1/9]
   Phone build: upright (light), upright (dark), sideways (dark, the picture must fill the app by itself). Desktop build: 1440x900 light and dark, with its security rules.
   In each: no error, no file missing, nothing asked from the internet, nothing wider than the screen, no text that can hardly be read, a picture that is not empty;
   then (dark) every tab, button, list and slider of the tool is used once and the errors are read again. Sound: a tool that has it must start it.
   Pictures and report.json: app-bundles/out/check-<key>[-desktop]/. Ends with 1 when something is wrong. Known and accepted: app-bundles/<key>/check-ok.json {slug: ["part of the message"]}. */
import { spawn } from "node:child_process"; import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import { fileURLToPath } from "node:url"; import { createRequire } from "node:module";
const here = path.dirname(fileURLToPath(import.meta.url)), A = process.argv.slice(2), key = A.find(x => !x.startsWith("--")), desk = A.includes("--desktop"), opt = n => { const a = A.find(x => x.startsWith("--" + n + "=")); return a ? a.slice(n.length + 3) : ""; };
/* --desktop has the browser's real full screen, which needs a fresh click each time; the check presses dozens of controls after one. Real full screen: desktop-shell/test/bundle-test.js */
const FSNO = /^TypeError: (not granted|Permissions check failed)$/;
const cfg = JSON.parse(fs.readFileSync(path.join(here, key, "bundle.json"))), www = path.join(here, "out", key + (desk ? "-desktop" : "")), out = path.join(here, "out", "check-" + key + (desk ? "-desktop" : "") + (A.includes("--tablet") ? "-tablet" : "")), sleep = ms => new Promise(r => setTimeout(r, ms));
const okFile = path.join(here, key, "check-ok.json"), OK = fs.existsSync(okFile) ? JSON.parse(fs.readFileSync(okFile)) : {}, { FAINT } = createRequire(import.meta.url)("../desktop-shell/test/drive.js");
const listed = cfg.groups.flatMap(g => g.tools).filter(s => !(desk && (cfg.phones || []).includes(s))), all = listed.concat(Object.values(cfg.subs || {}).flat()), [pn, pk] = (opt("part") || "1/1").split("/").map(Number), slugs = opt("only") ? opt("only").split(",") : all.filter((s, i) => i % pk === pn - 1); fs.mkdirSync(out, { recursive: true });
const TYPE = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };
/* bundle.json "net": the addresses a tool may ask ("https:" = any); /api/ of the app is answered by mes.fm itself, as in the app */
const may = (slug, u) => (cfg.net?.[slug] || []).some(h => h === "https:" ? u.startsWith("https:") : new RegExp("^" + h.replace(/[.\/]/g, "\\$&").replace("*", "[^/]+") + "(/|$)").test(u));
const srv = http.createServer((q, r) => { if (q.url.startsWith("/api/") && cfg.api?.some(a => q.url.slice(5).startsWith(a))) return fetch("https://mes.fm" + q.url).then(async x => { r.writeHead(x.status, { "Content-Type": x.headers.get("content-type") || "" }); r.end(Buffer.from(await x.arrayBuffer())); }, () => { r.writeHead(502); r.end(); }); let p = decodeURIComponent(q.url.split("?")[0]); if (!path.extname(p)) p = "/index.html"; const f = path.join(www, p); if (!f.startsWith(www) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": TYPE[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r); }).listen(0, "127.0.0.1"); await new Promise(r => srv.once("listening", r));
const at = s => "http://" + s + ".localhost:" + srv.address().port, port = 9200 + Math.floor(Math.random() * 700), prof = fs.mkdtempSync(path.join(os.tmpdir(), "bacheck-"));
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=" + port, "--user-data-dir=" + prof, "--no-first-run", "--mute-audio", "--use-angle=metal", "--enable-gpu", "--autoplay-policy=user-gesture-required", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "about:blank"], { stdio: "ignore" });
/* however the run ends (finished, stopped, an error): end Chrome and remove its profile, about 200 MB. Its helpers may still write for a moment, so try again. */
const nap = new Int32Array(new SharedArrayBuffer(4)), tidy = () => { try { chrome.kill("SIGKILL"); } catch (e) { } for (let i = 0; i < 25 && fs.existsSync(prof); i++) { if (i) Atomics.wait(nap, 0, 0, 200); try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { } } };
const bye = c => process.exit(c); process.on("exit", tidy); for (const g of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(g, () => bye(1));
for (let i = 0; i < 80; i++) { try { await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch (e) { await sleep(200); } }

async function tab() {
	const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json(), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let id = 0; const wait = {}, on = [];
	ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { wait[d.id]?.(d); delete wait[d.id]; } else on.forEach(f => f(d)); };
	const send = (method, params = {}) => new Promise(r => { const i = ++id; const to = setTimeout(() => { delete wait[i]; r({ timeout: true }); }, 45000); wait[i] = d => { clearTimeout(to); r(d.result || { error: d.error }); }; ws.send(JSON.stringify({ id: i, method, params })); });
	const ev = async x => { const r = await send("Runtime.evaluate", { expression: "(async()=>{" + x + "})()", awaitPromise: true, returnByValue: true, userGesture: true }); if (r.timeout) throw new Error("the page does not answer (45 s)"); if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description || r.exceptionDetails.text).slice(0, 300)); return r.result?.value; };
	for (const d of ["Page", "Runtime", "Log", "Network"]) await send(d + ".enable"); return { send, ev, on, close: () => send("Page.close") };
}
const faint = x => +x.split(" ").pop() < 2.5;   /* white words on a coloured chosen button (2.5 to 3) are the site's own design */
/* everything a finger can use, once: tabs first, then what each of them shows */
const USE = `const R=document.getElementById('main-content'),vis=e=>e.isConnected&&!e.disabled&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden',done=new WeakSet(),w=t=>new Promise(r=>setTimeout(r,t)),t0=Date.now();let n=0;if(navigator.clipboard)navigator.clipboard.writeText=()=>Promise.resolve();
window.alert=window.confirm=()=>true;window.prompt=()=>null;HTMLInputElement.prototype.showPicker=()=>{};HTMLAnchorElement.prototype.click=function(){};const fc=HTMLInputElement.prototype.click;HTMLInputElement.prototype.click=function(){if(this.type!=='file')fc.call(this)};
async function sweep(){for(const e of [...R.querySelectorAll('button,select,input,summary')]){if(done.has(e)||!vis(e)||e.type==='file'||e.closest('[role=tablist]')||e.matches('[data-fill],.mes-pbtn,[data-away]'))continue;if(Date.now()-t0>11000)return;done.add(e);n++;const tq=Date.now();
if(e.tagName==='SELECT'){for(const o of [...e.options].slice(0,12)){e.value=o.value;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));await w(12)}}
else if(e.type==='range'){for(const v of [e.min||0,e.max||100,((+e.min||0)+(+(e.max||100)))/2]){e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));await w(12)}}
else if(e.tagName==='INPUT'&&!/checkbox|radio|button|color/.test(e.type)){e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}
else{e.click();await w(25)}
if(document.fullscreenElement)await document.exitFullscreen();if(Date.now()-tq>1500)console.warn('SLOW '+(Date.now()-tq)+' ms '+(e.id||e.textContent.slice(0,30)))}}
const tabs=[...R.querySelectorAll('[role=tab]')].filter(vis);if(!tabs.length)await sweep();for(const t of tabs){if(vis(t))t.click();await w(250);await sweep()}
return n`;
/* a drawing whose pixels have another shape than its place on the screen is stretched (or squeezed) */
const STRETCH = `return[...document.querySelectorAll('canvas')].filter(c=>c.checkVisibility()&&c.width>60&&c.height>60).map(c=>{const r=c.getBoundingClientRect(),s=getComputedStyle(c);return[c.id||c.className,r.width/r.height/(c.width/c.height),r.width*r.height,s.objectFit]}).filter(x=>x[2]>8000&&x[3]==='fill'&&(x[1]>1.04||x[1]<.96)).map(x=>'stretched '+x[1].toFixed(2)+' times: '+x[0])`;
/* bundle.json "dashboard" (calculators): fill in the empty boxes with the page's own examples, press what works it out: numbers must appear, and no NaN */
const RESULT = `const R=document.getElementById('main-content'),w=t=>new Promise(r=>setTimeout(r,t)),vis=e=>!e.disabled&&e.getClientRects().length,txt=()=>R.innerText.replace(/\\s+/g,' ');const a=txt();let n=0,m=0,first=null;
for(const e of[...R.querySelectorAll('input,textarea')].filter(vis)){if(e.type&&!/^(text|number|tel|search|date|time|month|textarea)$/.test(e.type))continue;let v=e.value;if(!v){const p=(e.placeholder||'').replace(/^e\\.?g\\.?,? */i,'');v=!(+p)&&/^[0.,]+$/.test(p)?'12':/date|month/.test(e.type)?(e.type==='date'?(/birth|born|dob/i.test(e.id)?'2016-05-02':'2026-11-02'):'2026-11'):e.type==='time'?'07:30':(!/\\d/.test(p)&&/decimal|numeric/.test(e.inputMode)?'40':p)||(e.type==='number'||/decimal|numeric/.test(e.inputMode)?'12':'')}else if(m<3&&/^[\\d.,]+(e-?\\d+)?$/.test(v)&&+v.replace(/,/g,'')){m++;const x=+v.replace(/,/g,'');v=String(x>=20?Math.round(x*1.1):x<1?+(x*1.1).toPrecision(3):Math.round(x)+1)}if(!v)continue;first=first||e;e.focus();e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));n++;if(n>14)break}
const g=[...R.querySelectorAll('button')].find(e=>vis(e)&&/^(male|man|boy)$/i.test(e.textContent.trim()));if(g)g.click();await w(500);const b=[...R.querySelectorAll('.tu-btn--primary,.pc-ask__go,.cas-go')].find(e=>vis(e)&&!/copy|link|share|save|print|board/i.test(e.textContent));if(b){b.click();await w(900)}for(let i=0;i<100&&/(Starting|Loading|Working)[^.]{0,30}…/i.test(R.innerText);i++)await w(300);
for(const e of[...R.querySelectorAll('select')].filter(vis))if(!e.value||/^-+$/.test(e.options[e.selectedIndex]?.text||'')){e.selectedIndex=Math.min(e.options.length-1,8);e.dispatchEvent(new Event('change',{bubbles:true}))}await w(200);if(txt()===a){const x=[...R.querySelectorAll('.tu-chip')].filter(vis);if(x.length){x[Math.min(1,x.length-1)].click();await w(500)}}const cutoff=[...R.querySelectorAll('input')].filter(e=>vis(e)&&/^[\\d.,]{1,7}$/.test(e.value)&&e.scrollWidth>e.clientWidth+1).map(e=>(e.id||e.className)+' '+e.value).slice(0,4);const c=txt(),bad=(c.replace(/zero or undefined/g,'').match(/.{0,25}\\b(NaN|undefined|\\[object|null)\\b.{0,15}/)||[])[0];if(document.activeElement)document.activeElement.blur();return{n,cutoff,changed:a!==c,numbers:(c.match(/\\d/g)||[]).length,bad}`;
const LOOK = `const W=innerWidth,out=[];if(document.documentElement.scrollWidth>W+1){const l=[...document.querySelectorAll('#ba-main *')].filter(e=>{const r=e.getBoundingClientRect();if(r.right<=W+1||!r.width||!e.checkVisibility())return false;for(let p=e.parentElement;p&&p.id!=='ba-main';p=p.parentElement)if(/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX))return false;return true}).slice(0,3).map(e=>e.tagName+'.'+e.className);out.push('wider than the screen: '+document.documentElement.scrollWidth+' '+l.join(' '))}return out`;
const BOX = `const l=[...document.querySelectorAll('#main-content canvas,#main-content svg')].map(e=>[e,e.getBoundingClientRect()]).filter(x=>x[1].width>120&&x[1].height>80&&x[0].checkVisibility()).sort((a,b)=>b[1].width*b[1].height-a[1].width*a[1].height);if(!l.length)return null;l[0][0].scrollIntoView({block:'center'});const r=l[0][0].getBoundingClientRect(),x=Math.max(0,r.x),y=Math.max(0,r.y);return{x:x+scrollX,y:y+scrollY,width:Math.min(innerWidth-x,r.right-x),height:Math.min(innerHeight-y,r.bottom-y)}`;
const HOOK = `(()=>{document.addEventListener('securitypolicyviolation',e=>console.error('refused by the security rule: '+e.violatedDirective+' '+e.blockedURI+' '+e.sourceFile+':'+e.lineNumber));const L=window.__baAudio=[];for(const k of['AudioContext','webkitAudioContext']){const C=window[k];if(!C)continue;window[k]=class extends C{constructor(...a){super(...a);L.push(this)}}}})()`;
const tabs_ = A.includes("--tablet");   /* tablets held upright and sideways, a small phone, and half a computer window: only the layout, before and after a result */
const MODES = tabs_ ? [["tablet", 820, 1180, false], ["tablet-side", 1180, 820, true], ["small-phone", 320, 568, false], ["half-window", 700, 900, true]] : desk ? [["light", 1440, 900, false], ["dark", 1440, 900, true]] : [["upright", 390, 844, false], ["upright-dark", 390, 844, true], ["sideways", 844, 390, true]];

async function check(slug) {
	const base = at(slug), T = await tab(), bad = [], info = {}; let mode = ""; const say = m => { m = String(m).replaceAll(base, "").slice(0, 330); if ((OK[slug] || []).concat(OK["*"] || []).some(o => m.includes(o))) return; if (!bad.some(b => b.endsWith(m))) bad.push(mode + ": " + m); };
	T.on.push(d => {
		if (d.method === "Page.javascriptDialogOpening") T.send("Page.handleJavaScriptDialog", { accept: true, promptText: d.params.defaultPrompt || "" });   /* prompt() and confirm(): answered with what is already filled in, else the page waits for ever */
		if (d.method === "Runtime.exceptionThrown") { const m = d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text; if (!(desk && FSNO.test(m))) say("error " + m); }
		if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") say("console " + d.params.args.map(a => a.value || a.description || "").join(" "));
		if (d.method === "Runtime.consoleAPICalled" && String(d.params.args[0]?.value).startsWith("SLOW ")) console.log("     " + slug + " " + d.params.args[0].value);   /* a control that blocks the page for a while */
		if (d.method === "Log.entryAdded" && d.params.entry.level === "error") say("log " + d.params.entry.text + " " + (d.params.entry.url || ""));
		if (d.method === "Network.requestWillBeSent" && !d.params.request.url.startsWith(base) && !/^(data|blob|chrome|about):/.test(d.params.request.url) && !may(slug, d.params.request.url) && !(cfg.online?.[slug] || []).some(o => d.params.request.url.startsWith(o))) say("asks the internet: " + d.params.request.url);
	});
	await T.send("Page.addScriptToEvaluateOnNewDocument", { source: HOOK });
	for (const [name, w, h, dark] of MODES) {
		mode = name;
		try {
			await T.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: desk ? 1 : 2, mobile: !desk }); if (!desk) await T.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
			await T.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] });
			await T.send("Storage.clearDataForOrigin", { origin: base, storageTypes: "all" });
			await T.send("Page.navigate", { url: base + "/" + slug + "/index.html" }); await sleep(700);
			for (let i = 0; i < 40 && !(await T.ev("return document.readyState==='complete'")); i++) await sleep(250); await sleep(600);
			if (await T.ev("return location.pathname") !== "/" + slug) say("the address is not /" + slug);
			await T.send("Page.captureScreenshot", { format: "jpeg", quality: 10 }); await sleep(250);   /* makes a tab behind the others draw (requestAnimationFrame) */
			if (name === "sideways") {   /* "dashboard" in bundle.json: numbers beside inputs, no picture to be large. .qx-circ: the picture of Quantum Computing is its circuit, made of page elements */
				const s = await T.ev(`const f=!!(document.fullscreenElement||document.documentElement.matches('.mes-fill-on,.mes-pfill-on'));const l=[...document.querySelectorAll('.mes-fill [class$="-stage"],.mes-fstage,[data-mes-stage],.mes-fill canvas,.mes-fill svg,.mes-pfill canvas,.mes-pfill svg,.mes-pfill .qx-circ,.ba-fs canvas')].map(e=>e.getBoundingClientRect()).map(r=>Math.max(0,Math.min(innerWidth,r.right)-Math.max(0,r.x))*Math.max(0,Math.min(innerHeight,r.bottom)-Math.max(0,r.y)));return{f,part:Math.round(100*Math.max(0,...l)/innerWidth/innerHeight),btn:[...document.querySelectorAll('.mes-sbar [data-fill],.mes-pbtn')].some(e=>e.offsetParent)}`);
				info.side = s.f ? s.part + "%" : s.btn && !cfg.no_side?.includes(slug) ? "not filled" : "page"; if (!s.f && s.btn && !cfg.no_side?.includes(slug)) say("turned sideways: the picture does not fill the app"); if (s.f && s.part < 28 && !cfg.dashboard) say("sideways the picture gets only " + s.part + "% of the screen");
			}
			if (opt("probe")) console.log(slug, name, JSON.stringify(await T.ev(opt("probe"))));   /* --probe="return ..." : look at something in the page */
			(await T.ev(LOOK)).forEach(say); (await T.ev(STRETCH)).forEach(say); (await T.ev(FAINT)).filter(faint).slice(0, 6).forEach(x => say("hard to read: " + x));
			const shot = await T.send("Page.captureScreenshot", { format: "jpeg", quality: 70 }); fs.writeFileSync(path.join(out, slug + "-" + name + ".jpg"), Buffer.from(shot.data, "base64"));
			const box = await T.ev(BOX); if (box && box.width > 40 && box.height > 40) {
				const pic = async () => (await T.send("Page.captureScreenshot", { format: "png", clip: { ...box, scale: 1 } })).data; const a = await pic(); await sleep(700); const b = await pic(); info.moves = info.moves || a !== b;
				if (Buffer.from(a, "base64").length < box.width * box.height * .012) say("the picture looks empty (" + Buffer.from(a, "base64").length + " bytes for " + Math.round(box.width) + "x" + Math.round(box.height) + ")");
			} else if (!box) info.pic = "none";
			if (name === "sideways") { if (info.side !== "page") { const l = await T.ev("window.MESBundleBack();await new Promise(r=>setTimeout(r,400));return !document.fullscreenElement&&!document.documentElement.matches('.mes-fill-on,.mes-pfill-on')&&location.pathname"); if (l !== "/" + slug) say("Back does not leave the big picture"); } continue; }
			if ((tabs_ || !dark) && cfg.dashboard && !desk) {
				const q = await T.ev(RESULT); info.result = q.n; if (!q.changed) say("filling in the boxes changes nothing (" + q.n + " boxes)"); if (q.cutoff.length) say("number cut off in its box: " + q.cutoff.join(", ")); if (q.bad) say("the result says: " + q.bad); if (q.numbers < 3) say("no numbers in the result"); (await T.ev(LOOK)).forEach(x => say("with a result, " + x)); (await T.ev(FAINT)).filter(faint).slice(0, 6).forEach(x => say("with a result, hard to read: " + x));
				fs.writeFileSync(path.join(out, slug + (tabs_ ? "-" + name : "") + "-result.jpg"), Buffer.from((await T.send("Page.captureScreenshot", { format: "jpeg", quality: 70 })).data, "base64"));
			}
			if (!dark || tabs_) continue; const n = await T.ev(USE); info.used = Math.max(info.used || 0, n); await sleep(500); (await T.ev(LOOK)).forEach(x => say("after use, " + x)); (await T.ev(FAINT)).filter(faint).slice(0, 6).forEach(x => say("after use, hard to read: " + x));
			const au = await T.ev("return window.__baAudio.map(c=>c.state)"); if (au.length) { info.sound = au.join(); if (!au.includes("running") && !au.every(x => x === "closed")) say("sound did not start: " + au); }
		} catch (e) { say("test " + e.message); }
	}
	await T.close(); return { slug, bad, info };
}
/* the home page: every card, search, favourites, and opening a tool and coming back */
async function home() {
	const base = at("home"), T = await tab(), bad = []; T.on.push(d => { if (d.method === "Runtime.exceptionThrown") bad.push("error " + d.params.exceptionDetails.exception?.description); });
	if (cfg.start) {   /* an app that opens on a tool: the first page of a window is that tool; after that the list is the list */
		await T.send("Page.navigate", { url: base + "/" }); await sleep(1800); const p = await T.ev("return location.pathname"); if (p !== "/" + cfg.start) bad.push("opens on " + p + " and not on /" + cfg.start);
		await T.send("Page.addScriptToEvaluateOnNewDocument", { source: "try{sessionStorage.setItem('ba:up','1')}catch(e){}" });
	}
	for (const [name, w, h, dark] of MODES) {
		await T.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: !desk }); await T.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] }); await T.send("Page.navigate", { url: base + "/" }); await sleep(900); for (let i = 0; i < 60 && !(await T.ev("return document.readyState==='complete'&&(!!MESBUNDLE.last||!!document.querySelector('.ba-sec .ba-card'))")); i++) await sleep(250);
		if (cfg.last) {   /* a page of its own instead of the list: with nothing in it and with <key>/sample.js */
			for (const full of [0, 1]) {
				if (full) { await T.ev(fs.readFileSync(path.join(here, key, "sample.js"), "utf8")); await T.ev("location.reload()"); await sleep(900); }
				(await T.ev(LOOK)).concat((await T.ev(FAINT)).filter(faint).map(x => "hard to read " + x)).forEach(x => bad.push(name + (full ? ": " : " (empty): ") + x));
				const m = full && !desk ? await T.send("Page.getLayoutMetrics") : null, s = await T.send("Page.captureScreenshot", { format: "jpeg", quality: 80, ...(m ? { captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: Math.min(4000, m.cssContentSize.height), scale: 0.6 } } : {}) }); fs.writeFileSync(path.join(out, "home-" + name + (full ? "" : "-empty") + ".jpg"), Buffer.from(s.data, "base64"));
			}
			await T.ev("localStorage.clear()"); continue;
		}
		const r = await T.ev(`const $=i=>document.getElementById(i),q=$('ba-q');localStorage.removeItem('ba:fav');sessionStorage.clear();q.value='';q.dispatchEvent(new Event('input'));const o={cards:document.querySelectorAll('.ba-sec .ba-card:not(.ba-card--out)').length,first:document.querySelector('.ba-card a').getAttribute('href').slice(1)};document.querySelector('[data-fav]').click();o.fav=document.querySelector('.ba-sec h2').textContent;q.value=document.querySelector('.ba-t b').textContent;q.dispatchEvent(new Event('input'));o.hit=document.querySelectorAll('.ba-card').length;q.value='zzzz';q.dispatchEvent(new Event('input'));o.none=!!document.querySelector('.ba-none')||!!(window.MESBundleAnswer&&window.MESBundleAnswer('zzzz'));q.value='';q.dispatchEvent(new Event('input'));$('menu-btn').click();o.menu=$('menu').classList.contains('open');$('menu-scrim').click();return o`);
		if (r.cards < listed.length) bad.push(name + ": only " + r.cards + " cards"); if (r.fav !== "Favourites" || !r.hit || !r.none || !r.menu) bad.push(name + ": " + JSON.stringify(r)); (await T.ev(LOOK)).forEach(x => bad.push(name + ": " + x)); (await T.ev(FAINT)).filter(faint).forEach(x => bad.push(name + ": hard to read " + x));
		const s = await T.send("Page.captureScreenshot", { format: "jpeg", quality: 80 }); fs.writeFileSync(path.join(out, "home-" + name + ".jpg"), Buffer.from(s.data, "base64"));
		await T.ev("document.querySelector('.ba-card a').click()"); await sleep(1500); const p = await T.ev("return location.pathname"); if (p !== "/" + r.first) bad.push(name + ": the first card opened " + p); await T.ev("document.getElementById('ba-home').click()"); await sleep(900); if (await T.ev("return !document.getElementById('ba-q')||!document.body.textContent.includes(window.MESBUNDLE.recent||'Recently used')")) bad.push(name + ": back at the list, nothing under Recently used");
	}
	await T.close(); return { slug: "home", bad, info: {} };
}
const res = opt("only") || pn > 1 ? [] : [await home()], todo = slugs.slice(), again = []; if (res[0]) console.log((res[0].bad.length ? "BAD  " : "ok   ") + "home" + res[0].bad.map(b => "\n       " + b).join(""));
await Promise.all(Array.from({ length: +opt("jobs") || 8 }, async () => { let s; while ((s = todo.shift())) { const r = await check(s); if (r.bad.length) { again.push(s); continue; } show(r); } }));
/* a tool that failed while eight others were drawing gets a second try on its own: only what fails again counts */
for (const s of again) show(await check(s));
function show(r) { res.push(r); console.log((r.bad.length ? "BAD  " : "ok   ") + r.slug + "  " + JSON.stringify(r.info) + r.bad.map(b => "\n       " + b).join("")); }
fs.writeFileSync(path.join(out, "report" + (pk > 1 ? "-" + pn : "") + ".json"), JSON.stringify(res, null, 1)); const nb = res.filter(r => r.bad.length).length; console.log(res.length - nb + "/" + res.length + " fine"); bye(nb ? 1 : 0);
