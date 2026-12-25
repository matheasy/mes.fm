/* node apps/weather/test.js : the real MES Weather in hidden windows (src/tray.js writes down what it would show). The forecast is the page's recorded one (mes.fm/weather/data/sample.json)
   moved to now; one program asks the real server. Three programs side by side, about 25 s. */
"use strict";
const fs = require("fs"), path = require("path"), { FAINT, start, ok, sleep, done } = require("../../test/drive.js"), S = process.env.SHOTS, SAMPLE = fs.readFileSync(path.join(__dirname, "../../../mes.fm/weather/data/sample.json"), "utf8");
/* the answers of the server, played by the test: __down = no connection, __asked = what was asked for */
const FAKE = `window.__asked=[];window.__down=false;const real=window.fetch.bind(window);window.fetch=(u,o)=>{const m=/api\\/weather\\?lat=([-\\d.]+)&lon=([-\\d.]+)/.exec(String(u));if(!m)return real(u,o);window.__asked.push(m[1]+','+m[2]);if(window.__down)return Promise.reject(new TypeError('Failed to fetch'));
const b=JSON.parse(window.__sample),d=Math.floor((Date.now()/36e5-b.d.rows[0][0])/24)*24;b.d.rows.forEach(r=>{r[0]+=d;r[1]+=(+m[1]>45?0:9)});b.t=Date.now();b.next=b.t+18e5;b.lat=+m[1];b.lon=+m[2];return Promise.resolve(new Response(JSON.stringify(b),{status:200}))};`;
const V = "{lat:49.25,lon:-123.12,n:'Vancouver',r:'British Columbia, Canada'}", T = "{lat:43.71,lon:-79.4,n:'Toronto',r:'Ontario, Canada'}";
async function begin(o, live) {
	const D = await start("weather", o || {}); await D.until("window.MESWeatherDebug && window.MESGlance && document.getElementById('dk-keep')", "the page");
	D.t = act => D.ev(`return MESDesk.call('trayTest'${act ? "," + JSON.stringify(act) : ""})`); D.run = async c => { await D.ev(`await MESDesk.run('${c}'); return 1`); await sleep(200); };
	if (!live) { await D.ev("window.__sample=" + JSON.stringify(SAMPLE) + ";" + FAKE + "return 1"); await D.ev(`MESWeatherDebug.open(${V}); return 1`); await D.until("MESWeatherDebug.cur().n==='Vancouver'&&MESWeatherDebug.model()&&!document.getElementById('wx-chartcard').hidden&&MESGlance.now&&MESGlance.now.n==='Vancouver'", "the forecast"); }
	return D;
}
async function look() {
	const D = await begin(); try {
		await D.run("star"); await D.ev(`MESWeatherDebug.open(${T}); return 1`); await D.until("MESGlance.now.n==='Toronto'", "Toronto"); await D.run("star"); await sleep(300);
		ok(await D.ev("return document.querySelectorAll('#wx-saved .wx-pl').length") === 2, "two saved places");
		const talk = await D.ev("return document.getElementById('wx').innerText.match(/.{0,30}(browser|web page|address bar|this page|this site|your phone|Where I am).{0,20}/i)"); ok(!talk, "no talk of a browser or a phone", talk);
		ok(await D.ev("return /not an official warning service/i.test(document.querySelector('.wx-credit').textContent) && /MET Norway/.test(document.querySelector('.wx-credit').textContent)"), "source and “no official warning service” are on the page");
		for (const dark of [false, true]) for (const [w, h] of [[1240, 860], [620, 700]]) {
			await D.first.size(w, h, dark); await sleep(350); for (const t of ["page", "units", "table", "bottom"]) {
				if (t === "units" || t === "table") await D.run(t); if (t === "bottom") await D.ev("document.getElementById('wx').scrollTo(0,1e6); return 1"); await sleep(150); const n = t + " " + w + (dark ? " dark" : " light"), bad = await D.ev(FAINT); ok(!bad.length, "every word can be read: " + n, bad);
				ok(await D.ev("const e=document.getElementById('wx'); return document.documentElement.scrollWidth<=innerWidth && e.scrollWidth<=e.clientWidth+1"), "nothing is cut off at the side: " + n); if (S) await D.shot(S + "/" + n.replace(/ /g, "-") + ".png");
			}
			await D.run("table"); await D.first.key("Escape", "Escape"); await sleep(100); ok(await D.ev("return document.getElementById('wx-set').hidden"), "Esc closes the units"); await D.ev("document.getElementById('wx').scrollTo(0,0); return 1");
		}
		await D.first.size(1240, 860, false); await D.run("chart"); ok(await D.ev("const r=document.getElementById('wx-chartcard').getBoundingClientRect(); return r.width===innerWidth&&r.height===innerHeight"), "the chart fills the window"); if (S) await D.shot(S + "/chart.png"); await D.run("chart"); ok(await D.ev("return document.getElementById('wx-chartcard').getBoundingClientRect().width<innerWidth"), "and goes back");
		await D.run("r-all"); ok(await D.ev("return document.querySelector('#wx-ranges [data-r=all]').getAttribute('aria-pressed')") === "true", "All days"); await D.run("r-24");
		await D.run("find"); ok(await D.ev("return document.activeElement.id") === "wx-q", "Find a Place goes to the box"); await D.first.type("vienna"); await D.until("document.querySelectorAll('#wx-list [data-i]').length", "towns"); await D.ev("document.querySelector('#wx-list [data-i]').click(); return 1"); await D.until("MESGlance.now.n==='Vienna'", "Vienna"); ok(/Austria/.test(await D.ev("return document.getElementById('wx-region').textContent")), "a searched town opens");
		await D.ev("document.querySelector('.wx-credit a').click(); return 1"); await sleep(300); ok(D.outside().join() === "https://api.met.no/", "links open in the browser", D.outside());
		ok(!D.logs.length, "no errors in the program", D.logs);
	} catch (e) { ok(false, String(e && e.stack || e)); console.log(D.logs); } finally { await D.end().catch(() => {}); }
}
async function bar() {
	let D = await begin(); try {
		let t = await D.t(); const page = await D.ev("return document.querySelector('.wx-t').textContent"); ok(/^−?\d+°$/.test(t.title) && page.startsWith(t.title), "the temperature beside the clock is the one on the page", [t.title, page]); ok(t.menu[0].label.startsWith("Vancouver   " + t.title) && t.menu.some(x => x.label === "Refresh") && !t.menu.some(x => /Timer|Small Window/.test(x.label || "")), "the menu under it", t.menu);
		await D.run("star"); await D.ev(`MESWeatherDebug.open(${T}); return 1`); await D.until("MESGlance.now.n==='Toronto'", "Toronto"); await D.run("star"); t = await D.t(); ok(t.menu[0].label.startsWith("Toronto") && t.menu[1].label.startsWith("Vancouver"), "it follows the page, the saved places are below", t.menu.slice(0, 3)); const tor = t.title;
		await D.t("item:bar:49.25,-123.12"); await sleep(300); t = await D.t(); ok(t.menu[0].label.startsWith("Vancouver") && t.title !== tor && await D.ev("return MESWeatherDebug.cur().n") === "Toronto", "a place can be fixed there while the page shows another", t.menu.slice(0, 2)); ok(await D.ev("return document.getElementById('wx-glance').selectedOptions[0].textContent") === "Vancouver", "and Units says so");
		await D.run("f"); const f = (await D.t()).title; ok(Math.abs(parseInt(f.replace("−", "-"), 10) - (parseInt(t.title.replace("−", "-"), 10) * 9 / 5 + 32)) <= 1.5, "in Fahrenheit", [t.title, f]); await D.run("c"); await D.ev("document.getElementById('dk-temp').click(); return 1"); await sleep(200); ok((await D.t()).title === "", "the temperature can be switched off there"); await D.ev("document.getElementById('dk-temp').click(); return 1"); await sleep(200);
		await D.t("item:show:49.25,-123.12"); await D.until("MESWeatherDebug.cur().n==='Vancouver'", "Open"); ok(true, "Open in the menu shows that place");
		/* closed window: it goes on, asks again only when a new forecast is due, and keeps the last one without a connection */
		await D.ev("window.close(); return 1"); await sleep(400); t = await D.t(); ok(!t.shown && t.notes.some(n => n.told), "closing the window hides it and says so once"); ok(await D.ev("return document.hidden") === false, "the hidden page still counts as visible, so it keeps the temperature up to date");
		await D.ev("window.__asked.length=0; return 1"); await D.t("refresh"); await sleep(500); ok((await D.ev("return window.__asked.length")) === 0, "Refresh does not ask again while the newest forecast is here");
		await D.ev("window.__asked.length=0; const now=Date.now.bind(Date); Date.now=()=>now()+31*60e3; return 1"); await D.t("refresh"); await sleep(700); ok((await D.ev("return window.__asked.length")) === 1, "when a new one is due it asks once", await D.ev("return window.__asked"));
		await D.ev("window.__down=true; const now=Date.now.bind(Date); Date.now=()=>now()+3*36e5; return 1"); await D.t("refresh"); await sleep(900); await D.ev("MESGlance.tell(true); return 1"); ok(/^−?\d+°$/.test((await D.t()).title) && await D.ev("return !document.getElementById('wx-chartcard').hidden && /ago|made|from/i.test(document.getElementById('wx-ago').textContent)"), "without a connection the last forecast stays, with its age", await D.ev("return document.getElementById('wx-ago').textContent+' | '+document.getElementById('wx-msg').textContent"));
		await D.ev("const now=Date.now.bind(Date); Date.now=()=>now()+30*864e5; MESGlance.tell(true); return 1"); await sleep(200); ok((await D.t()).title === "", "a forecast that has run out shows no number");
		await D.t("quit").catch(() => {}); ok((await Promise.race([D.gone.then(() => "gone"), sleep(15000)])) === "gone", "Quit ends it without a question"); await sleep(600); const dir = D.dir; D = await start("weather", { dir }); await D.until("window.MESWeatherDebug&&document.querySelectorAll('#wx-saved .wx-pl').length===2", "the saved places after a restart"); ok(await D.ev("return document.getElementById('wx-glance') ? document.getElementById('wx-glance').value !== '' : true"), "and the fixed place");
		await D.ev("document.getElementById('dk-keep').click(); return 1"); await sleep(400); await D.ev("setTimeout(()=>window.close(),50); return 1"); ok((await Promise.race([D.gone.then(() => "gone"), sleep(15000)])) === "gone", "with “stay” switched off, closing the window quits");
	} catch (e) { ok(false, String(e && e.stack || e)); console.log(D.logs); } finally { await D.end().catch(() => {}); }
}
async function live() {
	const D = await begin({}, true); try {
		ok(await D.until("MESWeatherDebug.model() && !document.getElementById('wx-chartcard').hidden", "a real forecast for the place of the time zone", 20000), "the real server answers the program: " + await D.ev("return MESWeatherDebug.cur().n+' '+document.querySelector('.wx-t').textContent"));
		await D.ev(`MESWeatherDebug.open({lat:59.91,lon:10.75,n:'Oslo',r:'Norway'}); return 1`); await D.until("MESGlance.now && MESGlance.now.n==='Oslo'", "Oslo", 15000); ok((await D.t()).menu[0].label.startsWith("Oslo"), "another place too", (await D.t()).menu[0]); if (S) await D.shot(S + "/live.png"); ok(!D.logs.length, "no errors", D.logs);
	} catch (e) { ok(false, String(e && e.stack || e)); console.log(D.logs); } finally { await D.end().catch(() => {}); }
}
Promise.all([look(), sleep(500).then(bar), sleep(1000).then(live)]).then(done);
