// asc-submit.mjs -- sends MES Avatar 1.1 (iPhone) to App Review as soon as Apple has finished with 1.0 (no new version can be created before that).
// node avatar-app/store/asc-submit.mjs          = only say where it stands
// node avatar-app/store/asc-submit.mjs --apply  = create the version, attach the uploaded build, write "What's new", submit (safe to run again)
// Key: ~/.appstoreconnect/private_keys/AuthKey_PAZX29S7Z3.p8 (never commit it). For a later version change VER and NEWS, upload the .pkg first (claude-notes/avatar.md).
import crypto from 'crypto';import fs from 'fs';import os from 'os';
const APP='6851374973', VER='1.1', APPLY=process.argv.includes('--apply');
const NEWS=`• People, pets and cars look rounder, more like 3D figures
• Walk around the village: tap the ground, drag, or use the arrows
• A small map you can move, resize or hide
• Nothing covers the shoes you are trying on
• Better fit on small phones and phones held sideways`;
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
const build=(await api('GET',`builds?filter[app]=${APP}&filter[preReleaseVersion.version]=${VER}&filter[preReleaseVersion.platform]=IOS&filter[processingState]=VALID&sort=-uploadedDate&limit=1`))[0];
if(!build||build.attributes.processingState!=='VALID'){console.log('STOP: no usable build '+VER);process.exit(0)}
console.log('build '+build.attributes.version);
if(!APPLY){console.log('READY: run again with --apply');process.exit(0)}
if(!v)v=await api('POST','appStoreVersions',{type:'appStoreVersions',attributes:{platform:'IOS',versionString:VER,releaseType:'AFTER_APPROVAL'},relationships:{app:{data:{type:'apps',id:APP}}}});
const locs=await api('GET',`appStoreVersions/${v.id}/appStoreVersionLocalizations`);
for(const l of locs)await api('PATCH','appStoreVersionLocalizations/'+l.id,{type:'appStoreVersionLocalizations',id:l.id,attributes:{whatsNew:NEWS}});
// new pictures (the people look different since 1.1): replace the five of each size, in order
const DIR=new URL('./ios/',import.meta.url).pathname, SETS={APP_IPHONE_67:'iphone-',APP_IPHONE_61:'iphone63-'};
for(const l of locs)for(const q of await api('GET',`appStoreVersionLocalizations/${l.id}/appScreenshotSets`)){const pre=SETS[q.attributes.screenshotDisplayType];if(!pre)continue;
  for(const o of await api('GET',`appScreenshotSets/${q.id}/appScreenshots`))await api('DELETE','appScreenshots/'+o.id);
  for(let i=1;i<=5;i++){const f=pre+i+'.png',d=fs.readFileSync(DIR+f),x=await api('POST','appScreenshots',{type:'appScreenshots',attributes:{fileName:f,fileSize:d.length},relationships:{appScreenshotSet:{data:{type:'appScreenshotSets',id:q.id}}}});
    for(const u of x.attributes.uploadOperations){const r=await fetch(u.url,{method:u.method,headers:Object.fromEntries(u.requestHeaders.map(h=>[h.name,h.value])),body:d.subarray(u.offset,u.offset+u.length)});if(!r.ok){console.log('FAILED picture',f,r.status);process.exit(1)}}
    await api('PATCH','appScreenshots/'+x.id,{type:'appScreenshots',id:x.id,attributes:{uploaded:true,sourceFileChecksum:crypto.createHash('md5').update(d).digest('hex')}});}
  let left=60;while(left--){const st=(await api('GET',`appScreenshotSets/${q.id}/appScreenshots`)).map(o=>o.attributes.assetDeliveryState?.state);if(st.includes('FAILED')){console.log('STOP: Apple refused a picture');process.exit(1)}if(st.length===5&&st.every(k=>k==='COMPLETE'))break;await new Promise(r=>setTimeout(r,3000));}
  if(left<0){console.log('STOP: Apple is still working on the pictures, run again');process.exit(1)}console.log('pictures '+q.attributes.screenshotDisplayType);}
await api('PATCH',`appStoreVersions/${v.id}/relationships/build`,{type:'builds',id:build.id});
let s=(await api('GET',`reviewSubmissions?filter[app]=${APP}&filter[state]=READY_FOR_REVIEW`))[0];
if(!s)s=await api('POST','reviewSubmissions',{type:'reviewSubmissions',attributes:{platform:'IOS'},relationships:{app:{data:{type:'apps',id:APP}}}});
if(!(await api('GET',`reviewSubmissions/${s.id}/items`)).length)await api('POST','reviewSubmissionItems',{type:'reviewSubmissionItems',relationships:{reviewSubmission:{data:{type:'reviewSubmissions',id:s.id}},appStoreVersion:{data:{type:'appStoreVersions',id:v.id}}}});
const r=await api('PATCH','reviewSubmissions/'+s.id,{type:'reviewSubmissions',id:s.id,attributes:{submitted:true}});
console.log(`SUBMITTED: ${VER} ${r.attributes.state}`);
