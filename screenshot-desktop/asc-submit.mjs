// asc-submit.mjs -- sends MES Screenshot for Mac 1.1.0 to App Review as soon as Apple has finished with 1.0 (no new version can be created before that).
// node screenshot-desktop/asc-submit.mjs          = only say where it stands
// node screenshot-desktop/asc-submit.mjs --apply  = create the version, attach the uploaded build, write "What's new", submit (safe to run again)
// Key: ~/.appstoreconnect/private_keys/AuthKey_PAZX29S7Z3.p8 (never commit it). For a later version change VER and NEWS, upload the .pkg first (README of pdf-desktop / CLAUDE.md).
import crypto from 'crypto';import fs from 'fs';import os from 'os';
const APP='6847989439', VER='1.1.0', APPLY=process.argv.includes('--apply');
const NEWS=`• Save asks where to put the picture, or always uses a folder you choose (beside Save, or in Settings)
• Pen, line, highlighter, text and blur sizes: presets, a slider and a box to type any size, from hair-thin to several hundred pixels
• Change the size of text while you type it, or of a mark you already made
• No black flash when you press Copy
• Shift+Command+S captures an area, and the shortcut labels follow your settings`;
const kid='PAZX29S7Z3', iss='48353edb-bcf4-474b-9942-58d13d645de4';
const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url'), now=Math.floor(Date.now()/1e3);
const h=b({alg:'ES256',kid,typ:'JWT'})+'.'+b({iss,iat:now,exp:now+900,aud:'appstoreconnect-v1'});
const jwt=h+'.'+crypto.sign('sha256',Buffer.from(h),{key:fs.readFileSync(os.homedir()+`/.appstoreconnect/private_keys/AuthKey_${kid}.p8`),dsaEncoding:'ieee-p1363'}).toString('base64url');
async function api(m,p,data){const r=await fetch('https://api.appstoreconnect.apple.com/v1/'+p,{method:m,headers:{authorization:'Bearer '+jwt,'content-type':'application/json'},body:data&&JSON.stringify({data})});
  const t=await r.text();if(!r.ok){console.log('FAILED',m,p,r.status,t.slice(0,1500));process.exit(1)}return t?JSON.parse(t).data:null}
const all=await api('GET',`apps/${APP}/appStoreVersions?limit=10`), st=v=>v.attributes.appStoreState;
console.log(all.map(v=>v.attributes.versionString+' '+st(v)).join(', '));
let v=all.find(x=>x.attributes.versionString===VER);
const DONE=['READY_FOR_SALE','WAITING_FOR_REVIEW','IN_REVIEW','PENDING_APPLE_RELEASE','PROCESSING_FOR_APP_STORE','REPLACED_WITH_NEW_VERSION'];
if(v&&DONE.includes(st(v))){console.log(`DONE: ${VER} is already submitted.`);process.exit(0)}
if(v&&st(v)!=='PREPARE_FOR_SUBMISSION'){console.log(`STOP: ${VER} is ${st(v)}: read Apple's message in App Store Connect.`);process.exit(0)}
const other=all.find(x=>x!==v&&!['READY_FOR_SALE','REPLACED_WITH_NEW_VERSION'].includes(st(x)));
if(other){console.log(/REJECTED/.test(st(other))?`STOP: ${other.attributes.versionString} was rejected: read Apple's message.`:`WAIT: Apple has not finished with ${other.attributes.versionString}.`);process.exit(0)}
const build=(await api('GET',`builds?filter[app]=${APP}&filter[version]=${VER}&sort=-uploadedDate&limit=1`))[0];
if(!build||build.attributes.processingState!=='VALID'){console.log('STOP: no usable build '+VER);process.exit(0)}
if(!APPLY){console.log('READY: run again with --apply');process.exit(0)}
if(!v)v=await api('POST','appStoreVersions',{type:'appStoreVersions',attributes:{platform:'MAC_OS',versionString:VER,releaseType:'AFTER_APPROVAL'},relationships:{app:{data:{type:'apps',id:APP}}}});
for(const l of await api('GET',`appStoreVersions/${v.id}/appStoreVersionLocalizations`))await api('PATCH','appStoreVersionLocalizations/'+l.id,{type:'appStoreVersionLocalizations',id:l.id,attributes:{whatsNew:NEWS}});
await api('PATCH',`appStoreVersions/${v.id}/relationships/build`,{type:'builds',id:build.id});
let s=(await api('GET',`reviewSubmissions?filter[app]=${APP}&filter[state]=READY_FOR_REVIEW`))[0];
if(!s)s=await api('POST','reviewSubmissions',{type:'reviewSubmissions',attributes:{platform:'MAC_OS'},relationships:{app:{data:{type:'apps',id:APP}}}});
if(!(await api('GET',`reviewSubmissions/${s.id}/items`)).length)await api('POST','reviewSubmissionItems',{type:'reviewSubmissionItems',relationships:{reviewSubmission:{data:{type:'reviewSubmissions',id:s.id}},appStoreVersion:{data:{type:'appStoreVersions',id:v.id}}}});
const r=await api('PATCH','reviewSubmissions/'+s.id,{type:'reviewSubmissions',id:s.id,attributes:{submitted:true}});
console.log(`SUBMITTED: ${VER} ${r.attributes.state}`);
