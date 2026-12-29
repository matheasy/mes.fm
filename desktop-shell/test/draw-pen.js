/* node test/draw-pen.js : MES Draw with a pen, in the real program (hidden). The eraser that is only on while a pen button is held (as a key E, as the
   pen's own eraser end), events that never arrive, a hand on the screen, and a picture that must not move or flash. Needs python3 build-www.py draw first. */
"use strict";
const { start, sleep, ok, done } = require("./drive.js");
const HELP = `window.T=(()=>{const cv=document.getElementById('dr-cv'),A=MESDrawApp,z=ms=>new Promise(r=>setTimeout(r,ms)),PEN={pointerId:9,pointerType:'pen'},END={pointerId:9,pointerType:'pen',b:5,bs:32};
 const ev=(t,x,y,o)=>{o=Object.assign({pointerId:9,pointerType:'pen'},o);const r=cv.getBoundingClientRect();const b=o.b||0,bs=o.bs===undefined?1:o.bs;delete o.b;delete o.bs;cv.dispatchEvent(new PointerEvent('pointer'+t,Object.assign({bubbles:true,cancelable:true,isPrimary:true,button:t==='move'?-1:b,buttons:t==='up'||t==='cancel'||t==='leave'?0:bs,pressure:.5,clientX:r.left+x,clientY:r.top+y},o)))};
 const line=(a,b,o,end)=>{ev('down',a[0],a[1],o);for(let i=1;i<=12;i++)ev('move',a[0]+(b[0]-a[0])*i/12,a[1]+(b[1]-a[1])*i/12,o);if(end!==false)ev('up',b[0],b[1],o)};
 const hover=(x,y)=>ev('move',x,y,{bs:0}),key=(t,k,o)=>(document.activeElement||document.body).dispatchEvent(new KeyboardEvent('key'+t,Object.assign({key:k,code:'Key'+k.toUpperCase(),bubbles:true,cancelable:true},o)));
 const kinds=()=>A.doc.objs.map(o=>o.t==='path'?(o.brush==='erase'?'E':'L'):o.t[0]).join(''),view=()=>[A.view.ox,A.view.oy,A.view.s,cv.width,cv.height,Math.round(cv.getBoundingClientRect().top+scrollY)].join();
 const ink=(x,y)=>{MESDrawDebug.render();const d=devicePixelRatio>2.5?2.5:devicePixelRatio,p=cv.getContext('2d').getImageData(x*d-4,y*d-4,9,9).data;let n=0;for(let i=0;i<p.length;i+=4)if(p[i]<140)n++;return n};
 const fresh=t=>{key('up','e');A.newDoc('blank');document.querySelector('#dr-tools [data-tool='+(t||'brush')+']').click();A.S.w=12;A.S.ew=60;A.S.emode='rub';A.S.sym='off';A.S.c='#1e1e1e';hover(300,60)};
 const on=()=>document.querySelector('#dr-tools [aria-pressed=true]').dataset.tool;
 return{cv,A,ev,line,hover,key,kinds,view,ink,fresh,on,z,END}})();return 1`;
(async () => {
	const D = await start("draw"), ev = D.ev; await D.until("window.MESDrawApp&&MESDrawApp.doc&&window.__mesAttach", "a drawing"); await D.first.size(1100, 800); await sleep(400); await ev(HELP);
	const A = [200, 250], B = [500, 250], X = [350, 200], Y = [350, 300], N = [200, 350], M = [500, 350];
	const run = body => ev("const {cv,A,ev,line,hover,key,kinds,view,ink,fresh,on,z,END}=T,a=[200,250],b=[500,250],x=[350,200],y=[350,300],n=[200,350],m=[500,350];fresh();line(a,b);const v0=view();await z(60);" + body);
	/* every way the pen can say "erase": the line is rubbed out in the middle, gone at once, and the next line is a line again */
	const after = "const gone=ink(350,250),part=ink(230,250);line(n,m);return [kinds(),gone,part>0,ink(350,350)>0,on(),v0===view()].join()", want = "LEL,0,true,true,brush,true";
	for (const [m, b] of [
		["the E key held while rubbing", "key('down','e');key('down','e',{repeat:true});line(x,y);key('up','e');"],
		["the key comes up before the pen", "key('down','e');line(x,y,{},false);key('up','e');ev('up',350,300);"],
		["the key comes just after the pen has touched", "ev('down',350,200);ev('move',350,203);key('down','e');for(let i=4;i<=100;i+=6)ev('move',350,200+i);ev('up',350,300);key('up','e');"],
		["down and up at once, then rubbing", "key('down','e');key('up','e');line(x,y);await z(900);"],
		["the pen's eraser end", "line(x,y,END);"],
		["the eraser end is only told once the pen moves", "ev('down',350,200);for(let i=2;i<=100;i+=6)ev('move',350,200+i,END);ev('up',350,300,END);"],
		["pointerType eraser", "line(x,y,{pointerType:'eraser'});"],
		["the window is left with the key held", "key('down','e');line(x,y);window.dispatchEvent(new Event('blur'));"],
		["the pen's up never arrives", "key('down','e');line(x,y,{},false);key('up','e');hover(350,310);hover(420,250);hover(480,250);"],
		["pointercancel", "key('down','e');line(x,y,{},false);ev('cancel',350,300);key('up','e');"],
		["the keyboard is in the name box", "document.getElementById('dr-name').focus();hover(300,60);key('down','e');line(x,y);key('up','e');"],
		["the slider was used last", "document.getElementById('dr-o').focus();hover(300,60);key('down','e');line(x,y);key('up','e');"],
	]) { const r = await run(b + after); ok(r === want, m + ": erases, then the brush is back and nothing moved", r); }
	const r1 = await run("line([0,0].map((_,i)=>a[i]),b);key('down','e');await z(60);key('up','e');line(n,m);return [kinds(),on()].join()"); ok(r1 === "LLL,brush", "the button pressed without rubbing changes nothing", r1);
	const r2 = await run("A.S.emode='obj';key('down','e');ev('down',350,150);ev('move',350,400);const k=kinds();ev('up',350,400);key('up','e');line(n,m);return [k,kinds(),on()].join()"); ok(r2 === ",L,brush", "whole strokes: a quick swipe removes the line at once", r2);
	const r3 = await run("line(n,m,{},false);key('down','e');for(let i=0;i<=20;i++)ev('move',500,350-i*5);ev('up',500,250);key('up','e');return kinds()"); ok(/^LL?E$/.test(r3), "the button in the middle of a line starts erasing", r3);
	/* the keyboard and the toolbar */
	const r4 = await ev("const {fresh,key,line,on,z,kinds}=T;fresh();await z(1300);T.ev('leave',0,0);const o={pointerId:1,pointerType:'mouse'};line([200,250],[500,250],o);await z(1300);key('down','e');await z(90);key('up','e');const keep=on();line([350,200],[350,300],o);const still=on();document.querySelector('#dr-tools [data-tool=brush]').click();key('down','e');line([300,200],[300,300],o);key('up','e');const held=on();document.querySelector('#dr-tools [data-tool=eraser]').click();line([300,200],[300,300],o);return [keep,still,held,on(),kinds()].join()");
	ok(r4 === "eraser,eraser,brush,eraser,LEEE", "without a pen: a short E picks the eraser, a held one is for a moment, the toolbar's eraser stays", r4);
	const r5 = await run("A.S.tool='brush';document.querySelector('#dr-tools [data-tool=text]').click();ev('down',300,120);ev('up',300,120);await z(50);const t=document.getElementById('dr-ted'),e=new KeyboardEvent('keydown',{key:'e',code:'KeyE',bubbles:true,cancelable:true});t.dispatchEvent(e);return [e.defaultPrevented,t.hidden,on()].join()"); ok(r5 === "false,false,text", "an e typed into words on the picture stays an e", r5);
	/* the picture under the pen stays where it is */
	const r6 = await run("ev('down',200,350);ev('move',250,350);ev('down',255,350,{pointerId:1,pointerType:'mouse',b:2,bs:2});ev('move',300,350,{bs:3});ev('move',420,380,{pointerId:1,pointerType:'mouse',bs:2});ev('move',500,350);ev('up',420,380,{pointerId:1,pointerType:'mouse',b:2});ev('up',500,350);return [kinds(),v0===view()].join()"); ok(r6 === "LL,true", "the pen's other button, sent as a right-click in the middle of a line, does not zoom or cut the line", r6);
	const r7 = await run("const o={pointerId:7,pointerType:'touch'};ev('down',600,500,o);ev('move',660,560,o);ev('up',660,560,o);const s=v0===view();await z(800);ev('down',600,500,o);ev('move',660,560,o);ev('up',660,560,o);return [s,v0!==view(),kinds()].join()"); ok(r7 === "true,true,L", "a hand laid down just after a line does not move the page, a finger later does", r7);
	const r8 = await run("const seen=[];for(const t of ['eraser','select','shape','text','fill','brush']){document.querySelector('#dr-tools [data-tool='+t+']').click();await z(60);seen.push(view()===v0)}A.all();await z(60);seen.push(view()===v0);A.none();await z(60);seen.push(view()===v0);return seen.join()"); ok(!/false/.test(r8), "other tools and a selection don't move the picture", r8);
	const r9 = await run("const o={pointerId:1,pointerType:'mouse',b:1,bs:4};ev('down',600,400,o);ev('move',600,480,o);const s=[ink(350,330)>0,ink(350,250)].join();ev('up',600,480,o);return s"); ok(r9 === "true,0", "moving the page takes the drawing along", r9);
	const r10 = await run("A.S.side=!A.S.side;A.uiSide();A.resize();const d=cv.getContext('2d').getImageData(4,4,1,1).data;return d[3]"); ok(r10 === 255, "a new size does not leave the picture blank for a moment", r10);
	const r11 = await run("document.querySelector('#dr-tools [data-tool=text]').click();ev('down',350,250);ev('up',350,250);const t=document.getElementById('dr-ted');t.value='Hi';A.finishText();document.querySelector('#dr-tools [data-tool=brush]').click();const o=A.doc.objs.find(q=>q.t==='text'),r=cv.getBoundingClientRect();cv.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,clientX:r.left+356,clientY:r.top+250}));return [!!o,A.editing()].join()"); ok(r11 === "true,false", "two quick dabs of the brush on a word don't open it", r11);
	/* a full page keeps up */
	const h = await ev("const {fresh,line,A,ink}=T;fresh();const L=[];for(let i=0;i<1500;i++){const p=[],x0=40+(i%50)*20,y0=60+Math.floor(i/50)*18;for(let k=0;k<40;k++)p.push(x0+k*.4,y0+7*Math.sin(k/3),.5);L.push({t:'path',brush:'pen',c:'#222222',w:3,o:1,sd:i,pts:p,m:[1,0,0,1,0,0],id:'h'+i})}A.doc.objs=L;MESDrawDebug.sel=[];A.resize();A.zoomAt(1);MESDrawDebug.render();const t=performance.now();for(let i=0;i<8;i++){line([200,200+i*10],[400,200+i*10]);ink(300,300)}return Math.round((performance.now()-t)/8)"); console.log("    a line on a page of 1,500 others: " + h + " ms"); ok(h < 40, "a new line on a full page does not draw all the others again", h);
	ok(!D.logs.length, "no errors in the page", D.logs.slice(0, 3)); await D.end(); done();
})().catch(e => { console.log("ERR", e.message); process.exit(1); });
