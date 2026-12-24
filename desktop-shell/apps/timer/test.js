/* node apps/timer/test.js : the real MES Timer in a hidden window: nothing is heard or shown, notifications are written down instead (src/tray.js, HIDDEN).
   Two programs run side by side, so it takes about 25 seconds. */
"use strict";
const { FAINT, start, ok, sleep, done } = require("../../test/drive.js"), S = process.env.SHOTS;
async function begin(o) { const D = await start("timer", o || {}); await D.until("window.MESTimerHook && document.querySelector('.dt-links') && document.querySelector('[data-opt=keep]').checked", "the page"); await D.ev("MESTimerHook.state().sound='off'; return 1"); D.t = act => D.ev(`return MESDesk.call('trayTest'${act ? "," + JSON.stringify(act) : ""})`); D.run = c => D.ev(`await MESDesk.run('${c}'); return 1`); return D; }
const flat = m => m.filter(x => x !== "-").map(x => x.label);
/* the small window is a page of its own */
async function mini(D) {
	let t; for (let i = 0; i < 60 && !t; i++) { t = (await (await fetch("http://127.0.0.1:" + D.port + "/json")).json()).find(x => /mini\.html/.test(x.url)); if (!t) await sleep(100); } if (!t) return null;
	const ws = new WebSocket(t.webSocketDebuggerUrl), w = {}; let i = 0; await new Promise(r => { ws.onopen = r; }); ws.onmessage = m => { m = JSON.parse(m.data); if (w[m.id]) w[m.id](m.result); };
	const cdp = (method, params) => new Promise(r => { w[++i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
	return { ev: async x => (await cdp("Runtime.evaluate", { expression: "(()=>{" + x + "})()", returnByValue: true, awaitPromise: true })).result.value, dark: v => cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: v ? "dark" : "light" }] }), shot: async f => require("fs").writeFileSync(f, Buffer.from((await cdp("Page.captureScreenshot", { format: "png" })).data, "base64")) };
}
async function look() {
	const D = await begin(); try {
		ok(!(await D.ev("return document.body.innerText.match(/browser|web page|address bar|this page|this tab/i)")), "no talk of a browser", await D.ev("return document.body.innerText.match(/.{30}(browser|web page|address bar|this page|this tab).{20}/i)"));
		for (const v of ["po", "iv", "ev"]) await D.run("go-" + v); ok(await D.ev("return document.querySelectorAll('.tm-sec').length") === 6, "all six panels");
		await D.ev("MESTimerHook.start(272000,'Tea'); return 1");
		for (const dark of [false, true]) for (const [w, h] of [[1240, 820], [560, 700]]) for (const set of [false, true]) {
			await D.first.size(w, h, dark); if (set) await D.run("settings"); await sleep(250); const bad = await D.ev(FAINT), n = (set ? "settings " : "panels ") + w + (dark ? " dark" : " light"); ok(!bad.length, "every word can be read: " + n, bad);
			ok(await D.ev("const t=document.getElementById('tm'); return document.documentElement.scrollWidth<=innerWidth && t.scrollWidth<=t.clientWidth+1"), "nothing is cut off at the side: " + n); if (S) await D.shot(S + "/" + n.replace(/ /g, "-") + ".png"); if (set) await D.run("settings");
		}
		await D.first.size(1240, 820, false); ok(await D.ev("const b=document.getElementById('tm').getBoundingClientRect(); return b.width===innerWidth&&b.height===innerHeight"), "the page fills the window");
		await D.run("display"); await sleep(300); ok(await D.ev("const b=document.getElementById('tm-dp').getBoundingClientRect(); return b.width===innerWidth&&b.height===innerHeight&&document.getElementById('tm-dp').innerText.includes('Tea')"), "Display fills the window with the times"); if (S) await D.shot(S + "/display.png");
		await D.ev("document.querySelector('#tm-dp [data-d=fs]').click(); return 1"); ok(await D.until("document.fullscreenElement", "full screen"), "and the whole screen"); await D.ev("document.exitFullscreen(); return 1"); await D.run("display");
		for (const v of ["sw", "al", "po", "iv", "ev"]) await D.run("go-" + v); await D.ev("document.querySelector('.dt-links a').click(); return 1"); await sleep(300); await D.ev("document.querySelectorAll('.dt-links a')[1].click(); document.querySelector('.tm-sec__l')?.click(); return 1"); await sleep(400);
		ok(D.outside().join() === "https://mes.fm/countdown-timer,https://mes.fm/all,https://mes.fm/countdown-timer", "Open on mes.fm goes to the tool's own page, and More apps", D.outside());
		ok(!D.logs.length, "no errors in the program", D.logs);
	} catch (e) { ok(false, String(e && e.stack || e)); console.log(D.logs); } finally { await D.end().catch(() => {}); }
}
async function ring() {
	let D = await begin(); try {
		/* menu bar */
		ok((await D.t()).title === "" && !(await D.t()).awake, "nothing runs: only the icon"); await D.t("new:5"); await sleep(500); let t = await D.t(); ok(/^0[45]:\d\d$/.test(t.title) && t.awake, "a timer from the menu shows its time in the menu bar and keeps the computer awake", t.title);
		await D.t(t.menu[0].items[0].act); await sleep(400); t = await D.t(); ok(/paused/.test(t.menu[0].label) && !t.awake, "Pause in the menu", t.menu[0]); await D.t(t.menu[0].items[0].act); await D.t("stopwatch"); await D.t("pomodoro"); await sleep(500); t = await D.t(); ok(flat(t.menu).filter(x => /\d:\d\d/.test(x)).length === 3, "timer, stopwatch and Pomodoro are listed", flat(t.menu));
		await D.ev("await MESDesk.call('tray',{opts:{bar:'all'}}); return 1"); await sleep(300); ok((await D.t()).title.split("·").length === 3, "all running times in the menu bar", (await D.t()).title);
		/* small window */
		await D.run("mini"); const M = await mini(D); ok(!!M, "the small window opens"); await sleep(500); ok(await M.ev("return document.querySelectorAll('.r').length") === 3, "with three lines"); for (const [w, d] of [["light", false], ["dark", true]]) { await M.dark(d); await sleep(150); if (S) await M.shot(S + "/mini-" + w + ".png"); }
		const fits = await M.ev("return [].every.call(document.querySelectorAll('.t'),e=>e.scrollWidth<=e.parentNode.clientWidth+1)&&document.documentElement.scrollHeight<=innerHeight"); ok(fits, "the times fit"); await M.ev("document.querySelector('.r button').click()"); await sleep(500); ok(await D.ev("return MESTimerHook.state().timers[0].st") === "pause", "its Pause button works"); const a = await M.ev("return document.querySelectorAll('.t')[1].textContent"); await sleep(1300); ok(a !== await M.ev("return document.querySelectorAll('.t')[1].textContent"), "its times run"); await M.ev("document.getElementById('close').click()"); await sleep(300); ok(!(await D.t()).mini, "and it closes");
		for (const k of ["po"]) await D.t("item:reset:" + k); await D.ev("const S=MESTimerHook.state(); MESTimerHook.act('s:'+S.sws[0].id,'reset'); MESTimerHook.act('t:'+S.timers[0].id,'reset'); return 1");
		/* window closed: it goes on, and rings on time */
		await D.ev("window.close(); return 1"); await sleep(300); t = await D.t(); ok(!t.shown && t.notes.some(n => n.told), "closing the window hides it and says so once"); await D.ev("window.__ticks=[]; window.__iv=setInterval(()=>__ticks.push(Date.now()),100); MESTimerHook.start(3000,'Tea'); window.__due=Date.now()+3000; return 1");
		await D.until("MESTimerHook.ringing().length", "the ring"); const late = await D.ev("return Date.now()-__due"); ok(late < 450, "it rings on time with the window closed", late); const gap = await D.ev("clearInterval(__iv); return Math.max(...__ticks.slice(1).map((x,i)=>x-__ticks[i]))"); ok(gap < 700, "nothing is slowed down in the background", gap); await sleep(500);
		t = await D.t(); ok(t.notes.some(n => n.title === "Tea is done" && n.body), "a notification", t.notes); ok(t.auto && /Tea is done/.test(t.title) && t.menu[1].act === "ring:stop", "the small window opens by itself, the menu bar and its menu say it rings", t.title); const R = await mini(D); for (let i = 0; i < 40 && !(await R.ev("return document.body.classList.contains('ring')")); i++) await sleep(100); ok(await R.ev("return document.body.classList.contains('ring')") && await R.ev("return document.getElementById('ring').innerText.includes('+5 min')"), "with Stop and more minutes"); if (S) await R.shot(S + "/mini-ring.png");
		await R.ev("document.querySelector('#ring button').click()"); await sleep(600); t = await D.t(); ok(!t.mini && !(await D.ev("return MESTimerHook.ringing().length")), "Stop ends it and the small window goes");
		/* an alarm: snooze */
		await D.ev("MESTimerHook.apply(S=>{const a=S.alarms[0]; a.label='Meeting'; a.time='07:00'; a.on=true; a.at=Date.now()+1200}); return 1"); await sleep(400); ok((await D.t()).awake === false, "an alarm alone does not keep the computer awake"); await D.ev("await MESDesk.call('tray',{opts:{awakeAlarm:true}}); return 1"); ok((await D.t()).awake, "unless that is switched on"); await D.until("MESTimerHook.ringing().length", "the alarm"); await sleep(400); t = await D.t(); ok(t.notes.some(n => /^Meeting/.test(n.title)) && t.menu.some(x => x.act === "ring:snooze5"), "the alarm rings with Snooze"); await D.t("ring:snooze5"); await sleep(400); ok(await D.ev("const a=MESTimerHook.state().alarms[0]; return a.on && a.snooze>Date.now()+290000") && /^Meeting/.test(flat((await D.t()).menu)[0]), "snoozed for five minutes", flat((await D.t()).menu));
		await D.ev("MESTimerHook.apply(S=>{S.ev.push({id:'x',name:'Party',at:Date.now()+700})}); return 1"); await sleep(1500); ok((await D.t()).notes.some(n => n.title === "Party"), "a date that is reached is told");
		/* quitting asks, and a restart goes on */
		await D.ev("MESTimerHook.start(60000,'Long'); MESTimerHook.start(1500,'Short'); return 1"); await sleep(400); await D.t("quit"); await sleep(500); ok(D.asked().length === 1 && /Quit anyway/.test(D.asked()[0].message) && await D.ev("return 1") === 1, "quitting asks while something runs", D.asked()); D.answers([1]); await D.t("quit").catch(() => {}); ok((await Promise.race([D.gone.then(() => "gone"), sleep(20000)])) === "gone", "and then quits");
		await sleep(900); const dir = D.dir; D = await begin({ dir }); ok(await D.ev("const S=MESTimerHook.state(), l=S.timers.find(t=>t.label==='Long'); return l.st==='run' && l.end>Date.now()+40000 && S.timers.find(t=>t.label==='Short').st==='done' && S.alarms[0].on"), "after a restart the running timer goes on and the alarm is still set"); ok(await D.ev("return /was not running: Short finished/.test(document.getElementById('tm-ring-msg').textContent)"), "and what ended meanwhile is listed", await D.ev("return document.getElementById('tm-ring-msg').textContent"));
		await D.ev("MESTimerHook.apply(S=>{S.timers.forEach(t=>{t.st='idle';t.rem=t.total});S.alarms[0].on=false}); await MESDesk.call('tray',{opts:{keep:false}}); return 1"); await sleep(400); await D.ev("setTimeout(()=>window.close(),50); return 1"); ok((await Promise.race([D.gone.then(() => "gone"), sleep(20000)])) === "gone", "with “keep running” switched off, closing the window quits"); ok(!D.logs.length, "no errors", D.logs);
	} catch (e) { ok(false, String(e && e.stack || e)); console.log(D.logs); } finally { await D.end().catch(() => {}); }
}
Promise.all([look(), sleep(400).then(ring)]).then(done);
