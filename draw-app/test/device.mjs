/* ANDROID_SERIAL=emulator-5584 node draw-app/test/device.mjs : the real MES Draw on Android (debug build installed; add 1 or 2 for half of it; Pictures/p108.jpg = a 108 MP photo) */
import { device, sh, sleep } from "../../office-apps/device.mjs";
const D = await device("fm.mes.draw"), SHOTS = process.env.SHOTS, shot = n => SHOTS && D.shot(SHOTS + "/ad-" + n + ".png"), n = () => D.ev("return MESDrawApp.doc.objs.length"), ready = () => D.until("window.MESDrawApp&&MESDrawApp.doc&&window.MESAppBack", "the page"), sheet = t => D.press({ css: "#as-box button", text: t });
try {
	sh("rm -f '/sdcard/Download/MES Draw/'* /sdcard/Download/Untitled* '/sdcard/Pictures/MES Draw/'* /sdcard/Pictures/Untitled* 2>/dev/null; true");
	await D.start(true); await ready(); await sleep(900);
	D.ok(await D.ev("const s=document.getElementById('dr-stage').getBoundingClientRect(),d=MESDrawApp.doc;return Math.abs(s.width/s.height-d.w/d.h)<.12"), "a new page has the shape of the screen", await D.ev("const s=document.getElementById('dr-stage').getBoundingClientRect(),d=MESDrawApp.doc;return [s.width,s.height,d.w,d.h]"));
	D.ok(await D.ev("return !document.querySelector('.tu-seo,.mes-pbtns,.adsbygoogle')&&['MES Draw on the web','More MES apps'].every(t=>document.getElementById('menu').textContent.includes(t))"), "no web-only parts, the links are in the menu");
	const part = process.argv[2]; if (part !== "2") {
	/* a finger: draw, undo, redo, a shape, a colour */
	await D.drag(100, 250, 300, 450); D.ok(await n() === 1, "a finger draws a line"); await D.press("#pa-undo"); D.ok(await n() === 0, "Undo"); await D.press("#pa-redo"); D.ok(await n() === 1, "Redo");
	await D.press("#dr-pal button:nth-child(6)"); await D.press("[data-tool=shape]"); await D.until("document.getElementById('dr-side').getClientRects().length", "the list of shapes"); shot("shapes"); await D.press("#dr-side [data-k=heart]"); await D.drag(120, 480, 300, 640); D.ok(await n() === 2 && await D.ev("return !MESDrawApp.S.side"), "a shape from the list, the list closes");
	/* text with the phone's keyboard */
	await D.press("[data-tool=text]"); const p = await D.at(120, 180); sh(`input tap ${p[0]} ${p[1]}`); await D.until("MESDrawApp.editing()", "the text box"); await sleep(700); sh("input text Hello"); await sleep(500); shot("text"); await D.ev("MESDrawApp.finishText();document.activeElement.blur()"); await sleep(600); if (/mInputShown=true/.test(sh("dumpsys input_method | grep mInputShown"))) await D.back(); D.ok(await D.ev("return MESDrawApp.doc.objs.some(o=>o.t==='text'&&o.s==='Hello')"), "text typed on the keyboard");
	/* two fingers and Back */
	await D.press("#pa-full"); D.ok(await D.ev("return document.getElementById('dr-stage').getBoundingClientRect().height>innerHeight*.85"), "only the drawing"); shot("only"); await D.back(); D.ok(await D.ev("return !document.getElementById('dr').classList.contains('pa-clean')") && D.alive(), "Back brings the tools again");
	await D.press("#menu-btn"); await sleep(400); shot("menu"); await D.back(); D.ok(await D.ev("return !document.getElementById('menu').classList.contains('open')"), "Back closes the menu");
	/* save as a drawing, start a new one, open the file from the Files app */
	const N = await n(); await D.press("#pa-save"); await sheet("Drawing file"); await sheet("Downloads"); await sleep(1500); const ls = sh("find /sdcard/Download -name 'Untitled*'"); D.ok(/drawing\.mesdraw$/.test(ls), "saved to Downloads under its own name", ls);
	await D.press("#pa-more"); await sheet("New drawing"); D.ok(await n() === 0, "a new drawing"); sh("content call --uri content://media --method scan_volume --arg external_primary"); const row = sh("content query --uri content://media/external/file --projection _id:_display_name:mime_type --where \"_display_name like '%mesdraw'\""), id = (row.match(/_id=(\d+)/) || [])[1];
	sh(`am start -a android.intent.action.VIEW -t application/octet-stream -d content://media/external/file/${id} -f 1 -n fm.mes.draw/.MainActivity`); await D.until("MESDrawApp.doc.objs.length===" + N, "the saved drawing", 9000).catch(e => 0); D.ok(await n() === N && await D.ev("return MESDrawApp.doc.objs.some(o=>o.s==='Hello')"), "Open with: every part is there again", [row, await n()]);
	await D.press("#pa-more"); await sheet("Open a drawing file"); await sleep(1500); await D.tap('Show roots'); await D.tap(/^Downloads$/); await D.tap('MES Draw'); await D.tap(/Untitled drawing\.mesdraw/).catch(async e => { await D.back(); throw e; }); await D.until("MESDrawApp.doc.objs.length===" + N, "opened from the file window"); D.ok(true, "Open a drawing file");
	}
	if (part !== "1") {
	/* a 108 megapixel photo */
	const pid = (sh("content query --uri content://media/external/images/media --projection _id:_display_name --where \"_display_name='p108.jpg'\"").match(/_id=(\d+)/) || [])[1]; sh(`am start -a android.intent.action.VIEW -t image/jpeg -d content://media/external/images/media/${pid} -f 1 -n fm.mes.draw/.MainActivity`);
	await sheet("Draw on it").catch(async () => { await sleep(3000); await sheet("Draw on it"); }); await D.until("MESDrawApp.doc.objs.some(o=>o.t==='image')||MESDrawApp.doc.objs.length===1", "the photo", 60000); await sleep(1500); shot("photo"); const z = await D.ev("return [MESDrawApp.doc.w,MESDrawApp.doc.h,document.getElementById('dr-toast').textContent]"); D.ok(Math.max(z[0], z[1]) <= 3072 && Math.max(z[0], z[1]) > 2500 && /made smaller/.test(z[2]), "a 108 MP photo opened from another app: made smaller, with a message", z); D.ok(!!D.alive(), "the app is still running");
	await D.press("[data-tool=brush]"); await D.drag(100, 420, 300, 520); D.ok(await n() === 2, "draw on the photo");
	/* the picture into the gallery */
	await D.press("#pa-save"); await sheet("Picture"); await D.press("#dr-xdl"); await D.until("document.getElementById('as-box')", "the save sheet"); await sheet("gallery"); await sleep(3500); const pics = sh("find '/sdcard/Pictures/MES Draw' -name '*.png'"), big = pics.split("\n").pop(); D.ok(/p108.*\.png/.test(big), "the picture is in the gallery", pics);
	const hex = big && sh(`dd if='${big}' bs=1 skip=16 count=8 2>/dev/null | xxd -p`); D.ok(big && parseInt(hex.slice(0, 8), 16) === z[0] && parseInt(hex.slice(8), 16) === z[1], "with the size of the page", hex); await D.back();
	/* kept over a restart; dark; sideways */
	await D.ev("MESDrawApp.pop('dr-exppop','dr-expbtn',false);MESDrawApp.saveNow()"); await sleep(1200); await D.start(); await ready(); await D.until("MESDrawApp.doc.objs.length===2", "the drawing after a restart", 8000).catch(() => 0); D.ok(await n() === 2, "the drawing is there after a restart");
	sh("cmd uimode night yes"); await sleep(1500); D.ok(await D.ev("return document.body.classList.contains('dark-mode')"), "dark follows the phone"); shot("dark");
	sh("settings put system accelerometer_rotation 0; settings put system user_rotation 1"); await sleep(4000); const h = await D.ev("const s=document.getElementById('dr-stage').getBoundingClientRect();return [innerWidth,innerHeight,s.width,s.height,document.documentElement.scrollWidth]"); D.ok(h[0] > h[1] && h[3] > h[1] * .6 && h[2] > h[0] * .7 && h[4] <= h[0], "sideways: the drawing keeps most of the screen", h); shot("side"); await D.press("[data-tool=shape]"); await sleep(1500); shot("side-shapes"); await D.back();
	}
	D.ok(!D.logs.length, "no errors in the page", D.logs); const c = D.crash(); D.ok(!/fm\.mes\.draw/.test(c), "no crash", c);
} catch (e) { D.ok(false, e.message.slice(0, 900), D.logs); shot("fail"); }
try { sh("settings put system user_rotation 0; cmd uimode night no"); } catch (e) { /* gone */ }
D.end();
