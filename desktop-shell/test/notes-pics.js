/* node test/notes-pics.js : dark mode, the automatic pen over pictures in the real MES Notes (hidden): black on a light picture, white beside it, while
   writing and after it; the notes keep "auto"; light mode and the printed page as before. Needs python3 build-www.py notes first. SHOT=file.png keeps a picture. */
"use strict";
const { start, sleep, ok, done } = require("./drive.js");
const HELP = `const X=MESNotesApp,z=ms=>new Promise(r=>setTimeout(r,ms)),pg=()=>document.getElementById('nt-page').getBoundingClientRect();
window.T={z,at:(x,y)=>{const r=pg();return[r.left+x*X.ui.z,r.top+y*X.ui.z]},
 px:(X0,Y0)=>{const[a,b]=T.at(X0,Y0);let best='none';document.querySelectorAll('canvas.nt-ink').forEach(c=>{const r=c.getBoundingClientRect(),k=c.width/r.width,x=Math.round((a-r.left)*k),y=Math.round((b-r.top)*k);if(x<4||y<4||x>c.width-5||y>c.height-5)return;const d=c.getContext('2d').getImageData(x-4,y-4,9,9).data;let m=0,v='';for(let i=0;i<d.length;i+=4)if(d[i+3]>m){m=d[i+3];v=d[i]>200?'white':d[i]<60?'black':'other'}if(m>200)best=v});return best},
 pic:(bg)=>new Promise(r=>{const c=document.createElement('canvas');c.width=300;c.height=160;const x=c.getContext('2d');x.fillStyle=bg;x.fillRect(0,0,300,160);c.toBlob(r)})};return 1`;
(async () => {
	const D = await start("notes"), ev = D.ev;
	try {
		await D.until("window.MESNotesApp&&MESNotesApp.page&&MESNotesApp.page()", "the notes"); await sleep(900); await D.first.size(1400, 900, true); await ev(HELP);
		await ev("const X=MESNotesApp;X.newPage('pics');await T.z(500);const a=await X.addBlob(await T.pic('#fff')),b=await X.addBlob(await T.pic('#123'));X.addBlock({t:'img',key:a,x:80,y:130,w:200,h:107,name:'light'});X.addBlock({t:'img',key:b,x:320,y:130,w:200,h:107,name:'dark'});X.addBlock({t:'img',key:a,x:80,y:290,w:200,h:107,r:30,name:'turned'});document.querySelector('#nt [data-pen=\"0\"]').click();await T.z(500);return 1");
		const mouse = async (type, x, y, b) => { const [a, c] = await ev(`return T.at(${x},${y})`); await D.cdp("Input.dispatchMouseEvent", { type, x: a, y: c, button: "left", buttons: b, clickCount: 1, pointerType: "pen", force: 0.5 }); };
		const line = async (y, up) => { await mouse("mouseMoved", 40, y, 0); await mouse("mousePressed", 40, y, 1); for (let x = 50; x <= 560; x += 10) await mouse("mouseMoved", x, y, 1); await sleep(80); const r = await look(y); if (up !== false) await mouse("mouseReleased", 560, y, 0); return r; };
		const look = y => ev(`return [60,180,300,420,540].map(x=>T.px(x,${y})).join()`), WANT = "white,black,white,white,white";
		let r = await line(180); ok(r === WANT, "while writing: black on the light picture only", r); await sleep(1800); r = await look(180); ok(r === WANT, "after writing", r);
		r = await line(343); await sleep(1800); r = await ev("return [60,180,300].map(x=>T.px(x,343)).join()"); ok(r === "white,black,white", "a turned picture", r);
		r = await ev("return T.px(90,300)+','+MESNotesApp.page().ink.map(s=>s.c).join()"); ok(r === "none,auto,auto", "the notes keep the automatic colour", r);
		if (process.env.SHOT) await D.shot(process.env.SHOT);
		await ev("document.querySelectorAll('.nt-blk')[0].style.top='600px';await T.z(500);return 1"); r = await look(180); ok(r === "white,white,white,white,white", "picture moved away: white again", r); await ev("document.querySelectorAll('.nt-blk')[0].style.top='130px';await T.z(500);return 1");
		const printed = () => ev("let h='';const p=window.print;window.print=()=>{h=document.getElementById('nt-print').innerHTML};MESNotesApp.printPage();await T.z(700);window.print=p;const i=[...new DOMParser().parseFromString(h,'text/html').querySelectorAll('svg,img')].filter(x=>!x.closest('.nt-blk')||x.closest('svg'));return i.map(x=>x.outerHTML).join().replace(/blob:[^\"]+/g,'')");
		const inDark = await printed(); await D.first.size(1400, 900, false); await sleep(900); r = await look(180); ok(r === "black,black,black,black,black", "light mode: black everywhere", r);
		const inLight = await printed(); ok(inDark.length > 100 && inDark === inLight && !/#f2f2f2/i.test(inDark), "the printed writing is the same from dark and light mode", [inDark.length, inLight.length, inDark.slice(0, 120)]);
		ok(!D.logs.length, "no errors in the page", D.logs.slice(0, 3));
	} catch (e) { ok(false, String(e && e.stack || e)); console.log(D.logs); } finally { await D.end(); } done();
})();
