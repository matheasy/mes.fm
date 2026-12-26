/* A whole update with real, signed programs (Mac): an old copy in a folder gets the new disk image from a local server, replaces itself and opens again with the same files.
   node test/real-update.js <work folder> <folder to install in> [name.app]
   <work>/uold = electron-builder --mac dir with -c.extraMetadata.version=<older> ; <work>/unew = --mac dmg (both --arm64 -c.mac.notarize=false -c.directories.output=...) ; <work>/one.xlsx, <work>/two.xlsx = any two workbooks */
const R=__dirname+"/../",fs=require("fs"),http=require("http"),path=require("path"),cp=require("child_process"),crypto=require("crypto");
const S=require("path").resolve(process.argv[2]),DEST=process.argv[3],APP=path.join(DEST,process.argv[4]||"MES Sheets.app"),dmg=S+"/unew/"+fs.readdirSync(S+"/unew").find(x=>/\.dmg$/.test(x));
process.env.MES_BIN=APP+"/Contents/MacOS/MES Sheets";process.env.MES_TEST_MS="100000";
if(fs.existsSync(APP))throw new Error("exists");fs.mkdirSync(DEST,{recursive:true});cp.execFileSync("/usr/bin/ditto",[S+"/uold/mac-arm64/MES Sheets.app",APP]);
const ver=()=>cp.execFileSync("/usr/bin/plutil",["-extract","CFBundleShortVersionString","raw",APP+"/Contents/Info.plist"]).toString().trim();
const {start,sleep}=require(R+"test/drive.js"),b=fs.readFileSync(dmg),sha=crypto.createHash("sha256").update(b).digest("hex");
(async()=>{const srv=http.createServer((q,r)=>{if(q.url.startsWith("/latest"))r.end(JSON.stringify({sheets:{v:/-(\d+\.\d+\.\d+)-/.exec(path.basename(dmg))[1],what:"x",sha:{mac:sha,"mac-intel":sha}}}));else{r.setHeader("content-length",b.length);r.end(b)}});await new Promise(r=>srv.listen(0,"127.0.0.1",r));const u="http://127.0.0.1:"+srv.address().port;
const f1=S+"/one.xlsx",f2=S+"/two.xlsx";console.log("before",ver());let left=null;
const D=await start("sheets",{files:[f1,f2],env:{MES_DESK_UPDATE:u+"/latest",MES_DESK_DL:u+"/dl/",MES_DESK_ARGS:"--remote-debugging-port=9377"}});
try{await D.until("window.MESExcelApp&&MESExcelApp.tabs.length===2","two files",30000);await D.until("document.querySelector('.desk-upb')","button",12000);if(!await D.ev("return !!document.querySelector('.desk-upd')"))await D.ev("document.querySelector('.desk-upb').click();return 1");
const t0=Date.now();await D.ev("document.querySelector('.desk-upd .is-go').click();return 1");let l="";
for(let i=0;i<300;i++){await sleep(100);let t;try{t=await Promise.race([D.ev("return (document.querySelector('.desk-upd p')||{}).textContent"),sleep(1500).then(()=>"(no answer)")])}catch(e){break}if(t!==l&&!/\d%/.test(t)){l=t;console.log(((Date.now()-t0)/1000).toFixed(1),t)}if(t==="(no answer)"||/closes now/.test(t))break}
let tabs=null;for(let i=0;i<60&&!tabs;i++){await sleep(500);try{tabs=await(await fetch("http://127.0.0.1:9377/json")).json();if(!tabs.length)tabs=null}catch(e){}}
console.log(((Date.now()-t0)/1000).toFixed(1)+" s, now",ver(),"running again:",!!tabs);
if(tabs){await sleep(2500);const w=new WebSocket(tabs[0].webSocketDebuggerUrl);await new Promise(r=>w.onopen=r);const ask=x=>new Promise(r=>{w.onmessage=m=>r(JSON.parse(m.data).result.result.value);w.send(JSON.stringify({id:1,method:"Runtime.evaluate",params:{expression:x,returnByValue:true}}))});
console.log("open files",await ask("JSON.stringify(MESExcelApp.tabs.map(t=>{var f=MESExcelApp.fileOf(t);return [f.name,!!f.__mcl]}))"),"button left:",await ask("!!document.querySelector('.desk-upb')"));}
}catch(e){console.log(e)}
const pids=cp.spawnSync("pgrep",["-f",APP+"/Contents/MacOS/MES Sheets"]).stdout.toString().trim().split("\n").filter(Boolean);pids.forEach(p=>{try{process.kill(+p)}catch(e){}});await sleep(1500);
console.log(cp.spawnSync("/usr/bin/codesign",["--verify","--deep","--strict",APP]).status===0?"signature ok":"BAD SIGNATURE");fs.rmSync(APP,{recursive:true,force:true});process.exit()})();
