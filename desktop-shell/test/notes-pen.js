/* node test/notes-pen.js : MES Notes with a pen, in the real program (hidden). Every way into the lasso x the tool before it x what is done with the
   selection: the next pen line beside it has to be written. And the eraser: what is erased is gone from the screen at once, also on a full page.
   Needs python3 build-www.py notes first. The events are made in the page, so pointer ids and buttons are those a Huion sends on a Mac. */
"use strict";
const { start, sleep, ok, done } = require("./drive.js");
const HELP = `window.T=(function(){const X=MESNotesApp,pg=document.getElementById('nt-page'),$=s=>document.querySelector(s),Z=()=>X.ui.z,z=ms=>new Promise(r=>setTimeout(r,ms));
 const ev=(t,x,y,o)=>{o=Object.assign({pt:'pen',id:9,b:0,bs:1},o);const r=pg.getBoundingClientRect();pg.dispatchEvent(new PointerEvent(t,{pointerType:o.pt,pointerId:o.id,isPrimary:true,bubbles:true,cancelable:true,button:t==='pointermove'?-1:o.b,buttons:t==='pointerup'?(o.up||0):o.bs,pressure:.5,clientX:r.left+x*Z(),clientY:r.top+y*Z()}))};
 const key=(t,k)=>(document.activeElement||document.body).dispatchEvent(new KeyboardEvent(t,{key:k,code:'Key'+k.toUpperCase(),bubbles:true,cancelable:true}));
 const path=(l,o,end)=>{ev('pointerdown',l[0][0],l[0][1],o);l.slice(1).forEach(p=>ev('pointermove',p[0],p[1],o));const q=l[l.length-1];if(end!==false)ev('pointerup',q[0],q[1],o)};
 const LOOP=[[170,220],[350,220],[350,300],[170,300],[170,222]],MISS=LOOP.map(p=>[p[0]+300,p[1]]),LINE=[[600,480],[620,490],[640,480],[670,500],[700,480]];
 const fresh=n=>{const p=X.page();p.ink.length=0;p.blocks.length=0;p.ink.push({id:'q'+n,k:'pen',c:'auto',s:3,p:[200,250,.5,250,255,.5,300,250,.5]});X.openPage&&0;};
 /* a right-click of the mouse with the path in pen moves: the Huion's side button */
 const huion=(l,up)=>{const m={pt:'mouse',id:1,b:2,bs:2},p={pt:'pen',id:9,b:2,bs:2};ev('pointerdown',l[0][0],l[0][1],m);l.slice(1).forEach(q=>ev('pointermove',q[0],q[1],p));const q=l[l.length-1];if(up==='mouse')ev('pointerup',q[0],q[1],m);else if(up==='pen')ev('pointerup',q[0],q[1],p);/* 'lost' = nothing */for(let i=0;i<6;i++)ev('pointermove',q[0]+i,q[1],{pt:'pen',id:9,bs:0})};
 const HOW={toolbar:async l=>{$('#nt [data-tool=lasso]').click();path(l)},
  held:async l=>{key('keydown','l');path(l);key('keyup','l')},
  heldEarly:async l=>{key('keydown','l');path(l,{},false);key('keyup','l');const q=l[l.length-1];ev('pointerup',q[0],q[1])},
  tapped:async l=>{ev('pointermove',l[0][0],l[0][1],{bs:0});key('keydown','l');key('keyup','l');path(l)},
  heldTwice:async l=>{key('keydown','l');path(LOOP);key('keyup','l');key('keydown','l');path(l);key('keyup','l')},
  heldLost:async l=>{key('keydown','l');path(l);window.dispatchEvent(new Event('blur'))},
  tappedTwice:async l=>{for(const q of [LOOP,l]){ev('pointermove',9,9,{bs:0});key('keydown','l');key('keyup','l');path(q)}},
  penButton:async l=>path(l,{b:2,bs:2}),penButtonDown:async l=>path(l,{b:0,bs:3}),
  huion:async l=>huion(l,'mouse'),huionUpPen:async l=>huion(l,'pen'),huionUpLost:async l=>huion(l,'lost'),huionTwice:async l=>{huion(LOOP,'mouse');huion(l,'mouse')},
  mouseRight:async l=>path(l,{pt:'mouse',id:1,b:2,bs:2}),
  midLine:async l=>{ev('pointerdown',500,400);ev('pointermove',510,405);huion(l,'mouse');ev('pointerup',510,405)},
  buttonOnToolbarLasso:async l=>{$('#nt [data-tool=lasso]').click();huion(l,'mouse')}};
 const bar=s=>()=>{const b=$('#nt-selbar [data-sel='+s+']');if(b)b.click()};
 const THEN={nothing:()=>{},del:bar('del'),copy:bar('copy'),dup:bar('dup'),turn:bar('right'),move:()=>path([[250,250],[260,255],[270,260]]),undo:()=>$('#nt-undo').click(),esc:()=>key('keydown','Escape'),tapOut:()=>path([[600,600]])};
 const FROM={pen:()=>$('#nt [data-pen="0"]').click(),type:()=>$('#nt [data-tool=type]').click(),hl:()=>{const i=X.ui.pens.findIndex(p=>p.k==='hl');$('#nt [data-pen="'+i+'"]').click()},hand:()=>$('#nt [data-tool=hand]').click(),
  eraserHeld:()=>{FROM.pen();key('keydown','e')},eraserTapped:()=>{FROM.pen();ev('pointermove',9,9,{bs:0});key('keydown','e');key('keyup','e')}};
 async function one(f,h,t,miss){key('keyup','e');key('keyup','l');FROM.pen();fresh(Math.random());FROM[f]();const pen0=X.ui.pen;await HOW[h](miss?MISS:LOOP);const got=!$('#nt-selbar').hidden;THEN[t]();if(f==='eraserHeld')key('keyup','e');const n=X.page().ink.length;path(LINE);const r=X.page().ink.length-n;const res={wrote:r,tool:X.ui.tool,got,kind:(X.page().ink[X.page().ink.length-1]||{}).k};ev('pointerup',0,0,{id:1,pt:'mouse'});$('#nt [data-pen="0"]').click();return res}
 return {X,ev,key,path,one,HOW,THEN,FROM,LINE,LOOP,z,fresh};})();return 1`;
(async () => {
	const D = await start("notes"), ev = D.ev; await D.until("window.MESNotesApp&&MESNotesApp.page&&MESNotesApp.page()", "the notes"); await sleep(800);
	await ev("MESNotesApp.newPage();return 1"); await sleep(400); await D.first.size(1300, 900, false); await sleep(300); await ev(HELP);
	const res = await ev(`const bad=[];let n=0;for(const f in T.FROM)for(const h in T.HOW)for(const t in T.THEN)for(const miss of [false,true]){if(miss&&(t!=='nothing'||h==='toolbar'))continue;n++;const r=await T.one(f,h,t,miss);if(r.wrote!==1||(f==='hl'?r.kind!=='hl':r.kind!=='pen')||(!miss&&!r.got))bad.push([f,h,t,miss?'miss':'',r.wrote,r.tool,r.kind,r.got].join(' '))}return {n,bad}`);
	ok(!res.bad.length, res.n + " ways through the lasso: the next pen line is written", res.bad.length);
	const by = {}; res.bad.forEach(b => { const [f, h, t, m] = b.split(" "); (by[h + (m ? " (nothing picked)" : "")] = by[h + (m ? " (nothing picked)" : "")] || { from: new Set(), then: new Set(), n: 0, eg: b }).n++; const o = by[h + (m ? " (nothing picked)" : "")]; o.from.add(f); o.then.add(t); }); for (const h in by) console.log("   ", h, by[h].n, "from", [...by[h].from].join(), "| then", [...by[h].then].join(), "| e.g.", by[h].eg);
	ok(await ev("document.querySelector('#nt [data-tool=lasso]').click();T.fresh(1);T.path([[400,500],[450,500],[450,550],[400,550]]);const t=MESNotesApp.ui.tool;document.querySelector('#nt [data-pen=\"0\"]').click();return t") === "lasso", "the toolbar's lasso that picked nothing can be tried again");
	const more = await ev(`const X=MESNotesApp,pen=()=>document.querySelector('#nt [data-pen="0"]').click(),lasso=()=>document.querySelector('#nt [data-tool=lasso]').click(),o={};
	 pen();T.fresh(2);lasso();T.path(T.LOOP);const x0=X.page().ink[0].p[0];T.path([[250,250],[270,260],[290,270]]);o.moves=X.page().ink.length===1&&X.page().ink[0].p[0]>x0+30;
	 pen();T.fresh(3);T.ev('pointermove',9,9,{bs:0});T.key('keydown','l');T.key('keyup','l');const t1=X.ui.tool;await T.z(4300);o.tapForgotten=t1==='lasso'&&X.ui.tool==='pen';
	 pen();T.key('keydown','e');window.dispatchEvent(new Event('blur'));o.eraserLeft=X.ui.tool==='pen';
	 document.querySelector('#nt [data-tool=eraser]').click();T.path([[700,700],[710,700]],{});o.toolbarEraserStays=X.ui.tool==='eraser';pen();
	 T.fresh(4);T.path(T.LINE,{},false);T.HOW.huion([[170,220],[350,220],[350,300],[170,300],[170,222]]);o.lineKept=X.page().ink.length===2;pen();return o`);
	ok(Object.values(more).every(Boolean), "a selection still moves; a lasso key pressed by accident is forgotten; the eraser ends when the window is left; the toolbar's eraser stays; a line cut short is kept", more);
	const turn = await ev(`const X=MESNotesApp,p=X.page(),out={};document.querySelector('#nt [data-pen="0"]').click();T.fresh(5);document.querySelector('#nt [data-tool=lasso]').click();T.path(T.LOOP);
	 const k=p.ink[0],a0=k.p.slice(),deg=()=>Math.round(Math.atan2(k.p[7]-k.p[1],k.p[6]-k.p[0])*1800/Math.PI)/10;let best=null;for(let y=250;y<330&&!best;y++){T.ev('pointermove',258,y,{bs:0});if(document.getElementById('nt-page').style.cursor==='grab')best=y}
	 const cx=250,cy=252.5,hy=best||290,R=Math.hypot(8,hy+4-cy),A=Math.atan2(hy+4-cy,8);out.found=best;
	 T.ev('pointerdown',cx+8,hy+4);T.ev('pointermove',cx+9,hy+4);out.tap=deg();const at=d=>T.ev('pointermove',cx+R*5*Math.cos(A+d*Math.PI/180),cy+R*5*Math.sin(A+d*Math.PI/180));out.steps=[0,1,2,3,4,43,44,45,46,47,-1,-2].map(d=>{at(d);return deg()});at(2);T.ev('pointerup',cx,cy);out.end=deg();document.querySelector('#nt [data-pen="0"]').click();return out`);
	ok(turn.tap === 0 && JSON.stringify(turn.steps) === "[0,1,2,3,4,43,44,45,46,47,-1,-2]" && turn.end === 2, "the turn handle goes by single degrees, without a jump when it is taken beside its middle", turn);
	/* what the two canvases show around a point of the page */
	const seen = "const seen=(x,y)=>[...document.querySelectorAll('#nt-stage canvas')].map(c=>{const r=c.getBoundingClientRect(),p=document.getElementById('nt-page').getBoundingClientRect(),k=c.width/r.width,z=MESNotesApp.ui.z,d=c.getContext('2d').getImageData((p.left+x*z-r.left)*k-6,(p.top+y*z-r.top)*k-6,12,12).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i])n++;return n}).reduce((a,b)=>a+b,0);const L=[[500,300],[520,300],[560,300],[600,300]],E=[[550,270],[550,290],[550,310],[550,330]],T0=T;";
	const er = await ev(seen + `const out={};const pen=()=>document.querySelector('#nt [data-pen="0"]').click();
	 const ways={end:()=>T.path(E,{b:5,bs:32}),held:()=>{T.key('keydown','e');T.path(E);T.key('keyup','e')},tapped:()=>{T.key('keydown','e');T.key('keyup','e');T.path(E)},slow:async()=>{T.ev('pointerdown',550,270,{b:5,bs:32});await T.z(90);E.slice(1).forEach(p=>T.ev('pointermove',p[0],p[1],{b:5,bs:32}));T.ev('pointerup',550,330,{b:5})},late:()=>{T.ev('pointerdown',550,270);T.key('keydown','e');E.slice(1).forEach(p=>T.ev('pointermove',p[0],p[1]));T.key('keyup','e');T.ev('pointerup',550,330)}};
	 for(const w in ways)for(const wait of [0,20,300]){pen();T.fresh(1);T.path(L);const drawn=seen(550,300);if(wait)await T.z(wait);const n=MESNotesApp.page().ink.length;await ways[w]();await T.z(120);out[w+' '+wait]=[drawn>0,MESNotesApp.page().ink.length-n,seen(550,300)].join()}
	 /* the pen's line was still open (its end never came) when the eraser starts */
	 pen();T.fresh(1);T.path(L,{},false);T.path(E,{id:10,b:5,bs:32});await T.z(120);out.open='true,-1,'+seen(550,300);pen();return out`);
	ok(Object.values(er).every(v => v === "true,-1,0"), "what is erased is gone from the screen at once", er);
	const heavy = await ev(seen + `document.querySelector('#nt [data-pen="0"]').click();const p=MESNotesApp.page();p.ink.length=0;for(let i=0;i<4000;i++){const a=[],x=60+(i%50)*22,y=120+Math.floor(i/50)*24;for(let k=0;k<40;k++)a.push(x+k*.4,y+8*Math.sin(k/3),.5);p.ink.push({id:'h'+i,k:'pen',c:'auto',s:2,p:a})}T.path([[900,800],[910,800]]);await T.z(300);
	 const ts=[];T.ev('pointerdown',60,250,{b:5,bs:32});for(let i=1;i<=30;i++){const t=performance.now();T.ev('pointermove',60+i*30,250+(i%2)*60,{b:5,bs:32});ts.push(performance.now()-t);if(i%5===0)await new Promise(r=>setTimeout(r,16))}const t=performance.now();T.ev('pointerup',960,250,{b:5,bs:32});const n=p.ink.length;await T.z(100);return {move:+(ts.reduce((a,b)=>a+b)/ts.length).toFixed(1),max:+Math.max(...ts).toFixed(1),left:n}`);
	/* only a part of the picture is drawn again: it must look like a full redraw */
	const same = await ev(`const c=document.getElementById('nt-ink'),g=()=>c.getContext('2d').getImageData(0,0,c.width,c.height).data;const p=MESNotesApp.page(),hi=MESNotesApp.ui.pens.find(q=>q.k==='hl');p.ink.length=0;for(let i=0;i<60;i++)p.ink.push({id:'m'+i,k:i%4?'pen':'hl',c:i%4?'auto':'#ffd400',s:i%4?3:16,p:[100+i*12,200,.5,160+i*9,330,.5,300+i*5,260,.5]});MESNotesApp.zoomTo(1.1);await T.z(150);T.path([[380,190],[400,260]],{b:5,bs:32});const a=g(),n=p.ink.length;MESNotesApp.zoomTo(1.3);MESNotesApp.zoomTo(1.1);await T.z(150);const b=g();let d=0,ink=0;for(let i=3;i<a.length;i+=4){if(b[i])ink++;if(Math.abs(a[i]-b[i])>40)d++}return {n,d,ink}`);
	ok(same.n > 0 && same.n < 60 && same.ink > 1000 && same.d < same.ink / 500, "the part drawn again looks like the whole page drawn again", same);
	console.log("    a page of 4,000 strokes:", JSON.stringify(heavy)); ok(heavy.left < 3990 && heavy.move < 16, "erasing keeps up on a full page (under 16 ms a move)", heavy);
	ok(!D.logs.length, "no errors in the page", D.logs.slice(0, 3)); await D.end(); done();
})().catch(e => { console.log("ERR", e.message); process.exit(1); });
