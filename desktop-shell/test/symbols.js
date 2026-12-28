/* node test/symbols.js notes|docx|text|sheets : the symbol window (mes.fm/main_js/symbol-picker.js) in the real program, hidden, with real clicks and typing.
   Pictures of it: SHOTS=<folder>. Needs python3 build-www.py <app> first. */
"use strict";
const {start,sleep,ok,done}=require("./drive.js"),fs=require("fs");const id=process.argv[2],S=(process.env.SHOTS||require("os").tmpdir())+"/";
(async()=>{const D=await start(id),w=D.first,ev=D.ev;
 const at=async s=>ev("const e=document.querySelector("+JSON.stringify(s)+");e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]");
 const click=async s=>{const [x,y]=Array.isArray(s)?s:await at(s);for(const type of ["mousePressed","mouseReleased"])await w.cdp("Input.dispatchMouseEvent",{type,x,y,button:"left",clickCount:1});await sleep(120)};
 const sym=c=>click('.mes-sy [data-sy="'+c+'"]');
 await D.until("window.MESSymbols","script");await sleep(1200);await w.cdp("Emulation.setFocusEmulationEnabled",{enabled:true});await ev("localStorage.removeItem('mes-symbols-recent-v1')");
 let btn,val;
 if(id==="notes"){btn="#nt-symbtn";await ev("const X=MESNotesApp;X.newPage();return 1");await sleep(500);
  await click("#nt-insbtn");await click('[data-ins="text"]');val=()=>ev("return [...document.querySelectorAll('.nt-tx')].map(t=>t.textContent.replace(/\\u200b/g,'')).join('|')")}
 if(id==="docx"){btn="#dx-symbtn";await ev("document.getElementById('dx-new').click()");await sleep(700);await ev("if(document.getElementById('dx-edbar').hidden)document.getElementById('dx-medit').click()");await sleep(500);await click(".dx-ed");val=()=>ev("return document.querySelector('.dx-ed').textContent.trim()")}
 if(id==="text"){btn="#tx-symbtn";await ev("document.getElementById('tx-new').click()");await sleep(600);await ev("if(document.getElementById('tx-editor').hidden)document.getElementById('tx-edit').click()");await sleep(300);await click("#tx-editor");val=()=>ev("return document.getElementById('tx-editor').value")}
 if(id==="sheets"){btn="#xl-insbtn";await D.until("document.getElementById('xl-ed')","sheet");await ev("const b=document.querySelector('#xl-new,#xl-e-new');b&&b.click()");await sleep(900);val=()=>ev("const e=document.getElementById('xl-ed');return e.hidden?'bar:'+document.getElementById('xl-fxin').value:e.value")}
 const open=async()=>{await click(btn);if(id==="sheets")await click('#xl-insmenu [data-ins="symbol"]')};
 if(id==="sheets")await open();else{await w.type("x ");await open()}
 ok(await ev("return !document.querySelector('.mes-sy').hidden"),"opens");
 await sym("≥");await w.type(" 5");await sleep(150);let v=await val();ok(/^(x )?≥ 5$/.test(v.trim()),"goes in at the cursor, typing goes on",v);
 if(id!=="sheets"){await w.key("ArrowLeft","ArrowLeft");}
 await click(".mes-sy-q");await w.type("infin");await sleep(150);const n=await ev("return document.querySelectorAll('.mes-sy [data-sy]').length+' '+document.querySelector('.mes-sy-b').textContent.slice(0,60)");
 await w.cdp("Input.dispatchKeyEvent",{type:"rawKeyDown",key:"Enter",code:"Enter",windowsVirtualKeyCode:13});await w.cdp("Input.dispatchKeyEvent",{type:"keyUp",key:"Enter",code:"Enter",windowsVirtualKeyCode:13});await sleep(300);
 v=await val();ok(/∞/.test(v),"search + Enter puts it in",[n,v]);console.log("text now:",v);
 ok((await ev("return MESSymbols.recent().join('')"))==="∞≥","recently used",await ev("return MESSymbols.recent()"));
 ok(await ev("const p=document.querySelector('.mes-sy').getBoundingClientRect();return p.left>=0&&p.top>=0&&p.right<=innerWidth&&p.bottom<=innerHeight"),"inside the window");
 for(const dark of [false,true]){await w.size(1200,760,dark);await ev("document.body.classList.toggle('dark-mode',"+dark+")");await sleep(300);const c=await ev("return [...document.querySelectorAll('.mes-sy,.mes-sy *')].filter(e=>e.firstChild&&e.firstChild.nodeType===3).map(e=>{const g=x=>x.match(/[\\d.]+/g).map(Number),L=x=>{const f=v=>{v/=255;return v<.04?v/12.92:((v+.055)/1.055)**2.4};return .2126*f(x[0])+.7152*f(x[1])+.0722*f(x[2])};let b=e;while(b&&(g(getComputedStyle(b).backgroundColor)[3]===0))b=b.parentElement;const p=L(g(getComputedStyle(e).color)),q=L(g(getComputedStyle(b).backgroundColor));return (Math.max(p,q)+.05)/(Math.min(p,q)+.05)}).reduce((a,b)=>Math.min(a,b),99)");ok(c>4.5,"readable, dark="+dark,c);await w.shot(S+"sy-"+id+(dark?"-dark":"")+".png")}
 await w.cdp("Emulation.setDeviceMetricsOverride",{width:375,height:740,deviceScaleFactor:1,mobile:true});await sleep(400);ok(await ev("const p=document.querySelector('.mes-sy'),r=p.getBoundingClientRect();return p.classList.contains('is-sheet')&&r.left===0&&Math.abs(r.bottom-innerHeight)<2&&r.width<=innerWidth"),"phone: at the bottom",await ev("const r=document.querySelector('.mes-sy').getBoundingClientRect();return [r.left,r.bottom,r.width,innerWidth,innerHeight]"));await w.shot(S+"sy-"+id+"-phone.png");
 await w.cdp("Emulation.setDeviceMetricsOverride",{width:740,height:360,deviceScaleFactor:1,mobile:true});await sleep(400);ok(await ev("const r=document.querySelector('.mes-sy').getBoundingClientRect(),b=document.querySelector('.mes-sy-b').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&b.height>90"),"phone sideways");
 await w.size(1200,760,false);await w.cdp("Input.dispatchKeyEvent",{type:"rawKeyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});await sleep(200);const v2=await val();ok(await ev("return document.querySelector('.mes-sy').hidden")&&v2===v,"Esc closes only the symbols",[v,v2]);
 if(id==="notes"){await ev("document.activeElement.blur()");await sleep(300);const b0=(await val()).split("|").length;await click("#nt-insbtn");await click('[data-ins="symbol"]');
  await ev("const s=document.getElementById('nt-stage').getBoundingClientRect();window.__s=[s.right-60,s.bottom-60]");await ev("document.getElementById('nt-stage').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))");await sleep(300);await sym("π");await sleep(200);const a=(await val()).split("|");ok(a.length===b0+1&&a.includes("π"),"no text box: a new one",a);
  await ev("await MESNotesApp.flushAll();return 1");}
 ok(!D.logs.length,"no errors",D.logs.slice(0,3));await D.end();done();
})().catch(e=>{console.log("ERR",e.message);process.exit(1)});
