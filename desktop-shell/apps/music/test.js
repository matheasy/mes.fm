/* node apps/music/test.js : the real MES Music app in a hidden window. The microphone is a generated tone (a stream made in the page), nothing is heard */
"use strict";
const { FAINT, start, ok, sleep, done } = require("../../test/drive.js");
(async () => {
	const D = await start("music", {}), run = c => D.ev("await MESDesk.run('" + c + "'); return 1"), vis = s => D.ev(`const e=document.querySelector('${s}'); return !!e && !!e.getClientRects().length`);
	try {
		await D.until("window.MESTabs && window.MESMetroApp && window.MESTunerDebug", "the three tools"); await D.ev("document.querySelectorAll('.mu-vol,input[type=range][aria-label^=Volume]').forEach(e=>{e.value=e.min||0;e.dispatchEvent(new Event('input',{bubbles:true}))}); return 1");
		ok(await D.ev("const r=document.getElementById('mu-tabs-root').getBoundingClientRect(); return r.width===innerWidth&&r.height===innerHeight"), "the app fills the window");
		ok(!(await D.ev("return document.body.innerText.match(/browser|web page|address bar|this page/i)")), "no talk of a browser", await D.ev("return document.body.innerText.match(/.{30}(browser|web page|address bar|this page).{20}/i)"));
		/* tabs keep their state */
		await run("tab-ch"); ok(await vis("#ch-app") && !(await vis("#mm-app")) && !(await vis("#tn-app")), "Chords is a tab"); ok((await D.ev("return document.getElementById('mu-web').href")) === "https://mes.fm/chords", "its page on mes.fm");
		await D.ev("document.querySelectorAll('#ch-roots button')[7].click(); return 1"); const G = "return document.getElementById('ch-stage').innerText"; ok(/G major/.test(await D.ev(G)), "G is picked");
		await run("tab-tn"); ok(await vis("#tn-app") && (await D.ev("return document.getElementById('mu-web').href")) === "https://mes.fm/tuner", "Tuner is a tab"); await run("tab-ch"); ok(/G major/.test(await D.ev(G)), "Chords still shows G after another tab");
		/* the metronome goes on in the other tabs, and is even */
		await run("beat"); ok(await D.ev("return MESTabs.cur()") === "mm" && await D.ev("return MESMetroApp.on()"), "Start or Stop opens the metronome and starts it"); await D.ev("document.getElementById('mm-bpm').value=120; document.getElementById('mm-bpm').dispatchEvent(new Event('input',{bubbles:true})); return 1"); await sleep(600);
		await run("tab-ch"); await sleep(300); const t = await D.ev("const m=new Set(), e=Date.now()+6000; while(Date.now()<e){MESMetroDebug.seen().forEach(x=>m.add(x.t)); await new Promise(r=>setTimeout(r,60))} return [...m].sort((a,b)=>a-b)"); ok(await D.ev("return document.body.classList.contains('beat-on') && MESMetroApp.on()"), "it goes on behind the chords"); const gap = t.slice(1).map((x, i) => x - t[i]); ok(gap.length > 5 && gap.every(x => Math.abs(x - 0.5) < 0.0005), "120 beats per minute = exactly every half second", gap);
		await run("faster"); ok(await D.ev("return +document.getElementById('mm-bpm').value") === 121, "Faster"); await run("slower"); ok(await D.ev("return +document.getElementById('mm-bpm').value") === 120, "Slower"); await run("beat"); ok(!(await D.ev("return MESMetroApp.on()")), "Stop");
		/* the tuner hears a tone: A2 a bit sharp, then E4 */
		await run("tab-tn"); ok(!(await D.ev("return !!window.__asked")), "no microphone before the press");
		await D.ev(`navigator.mediaDevices.getUserMedia=async c=>{window.__asked=c; const a=new AudioContext(), o=a.createOscillator(), g=a.createGain(), d=a.createMediaStreamDestination(); o.type='sawtooth'; g.gain.value=.25; o.connect(g); g.connect(d); o.frequency.value=110*Math.pow(2,12/1200); o.start(); window.__osc=o; return d.stream}; document.getElementById('tn-mic').click(); return 1`); await D.until("window.__asked", "the microphone request");
		ok(await D.ev("const a=window.__asked.audio; return a.echoCancellation===false&&a.noiseSuppression===false&&a.autoGainControl===false"), "echo cancelling, noise suppression and gain control are off", await D.ev("return window.__asked")); await sleep(1800);
		const read = () => D.ev("const s=document.getElementById('tn-live'); return (s?s.textContent:'')+' | '+document.getElementById('tn-say').textContent+' | '+JSON.stringify(MESTunerDebug.now?MESTunerDebug.now():null)"); let r = await read(); ok(/A2?/.test(r), "the tone is read as A", r); console.log("     " + r);
		await D.ev("window.__osc.frequency.value=329.63; return 1"); await sleep(1500); r = await read(); ok(/E/.test(r), "then E", r); console.log("     " + r);
		await run("tab-ch"); await sleep(300); ok(await D.ev("return !/Turn off|off$/i.test(document.getElementById('tn-mic').textContent)"), "leaving the tuner turns the microphone off", await D.ev("return document.getElementById('tn-mic').textContent"));
		ok((await D.ev("try{const a=await Promise.race([navigator.requestMIDIAccess(),new Promise(r=>setTimeout(()=>r(0),8000))]);return a?'yes':'no answer'}catch(e){return e.name}")) === "yes", "a MIDI keyboard may be connected");
		/* options, help, links, look */
		await run("options"); const a = await D.ev("return document.getElementById('ch-app').className"); await run("options"); ok(a !== await D.ev("return document.getElementById('ch-app').className"), "options open and close"); await run("help"); ok(await vis("#ch-hsheet"), "help opens"); await D.first.key("Escape", "Escape"); ok(!(await vis("#ch-hsheet")), "Esc closes it");
		await D.ev("document.querySelectorAll('#mu-tabs a')[1].click(); return 1"); await sleep(400); ok(D.outside().join() === "https://mes.fm/all", "More MES apps opens the browser", D.outside());
		for (const dark of [false, true]) for (const [w, h] of [[1180, 800], [620, 760]]) { await D.first.size(w, h, dark); await sleep(250); for (const id of ["ch", "mm", "tn"]) { await run("tab-" + id); await sleep(150); const bad = await D.ev(FAINT); ok(!bad.length, "every word can be read: " + id + " " + w + (dark ? " dark" : " light"), bad); ok(await D.ev(`return document.documentElement.scrollWidth<=innerWidth && document.querySelector('#${id}-stage').scrollWidth<=document.querySelector('#${id}-stage').clientWidth+1`), "nothing is cut off at the side: " + id + " " + w); if (process.env.SHOTS) await D.shot(process.env.SHOTS + "/" + id + "-" + w + (dark ? "-dark" : "") + ".png"); } }
		ok(!D.logs.length, "no errors in the program", D.logs);
		await run("beat"); await D.ev("setTimeout(()=>window.close(),50); return 1"); const c0 = Date.now(); ok((await Promise.race([D.gone.then(() => "gone"), sleep(20000)])) === "gone" && !D.asked().length, "closing the window ends the program without a question"); console.log("     it took " + (Date.now() - c0) + " ms"); /* a busy Mac needs a few seconds */
	} catch (e) { ok(false, String(e && e.stack || e)); console.log(D.logs); } finally { await D.end().catch(() => {}); }
	done();
})();
