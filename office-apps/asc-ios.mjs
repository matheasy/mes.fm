// asc-ios.mjs <key> [--apply] [--submit]  -- the iPhone / iPad side of an App Store record, safe to run again. Without --apply it only says where things stand.
//   Before: the record exists (New App in App Store Connect), its id is in store.py, the build is uploaded (xcrun altool -t ios). Texts from store-data.json, pictures from <key>-app/store/ios/.
//   --apply: shared part (subtitle, privacy address, categories, free, countries as in MES Sheets) and the 1.0 iOS version (texts, pictures, review notes, build).
//   --submit: also the declarations (age rating, content rights, encryption) and Submit. The owner has to agree to those first.
//   App Privacy ("Data Not Collected") has no API: set it on the site.
import {api} from '../desktop-shell/asc.mjs';import fs from 'fs';import crypto from 'crypto';
const key=process.argv[2],APPLY=process.argv.includes('--apply'),SUBMIT=process.argv.includes('--submit'),here=new URL('.',import.meta.url).pathname,L=JSON.parse(fs.readFileSync(here+'store-data.json'))[key],APP=L.id,LIKE='6851542807',THIRD={draw:'USES_THIRD_PARTY_CONTENT'};
const DIR=here+`../${key}-app/store/ios/`,md5=b=>crypto.createHash('md5').update(b).digest('hex'),up=(type,id,attributes,relationships)=>api('PATCH',type+'/'+id,{type,id,...(attributes&&{attributes}),...(relationships&&{relationships})}),rel=(type,id)=>({data:{type,id}});
const v=(await api('GET',`apps/${APP}/appStoreVersions?filter[platform]=IOS&limit=5`))[0],st=v.attributes.appStoreState,build=(await api('GET',`builds?filter[app]=${APP}&filter[preReleaseVersion.platform]=IOS&sort=-uploadedDate&limit=1`))[0];
console.log(L.name,v.attributes.versionString,st,'build',build?build.attributes.version+' '+build.attributes.processingState:'none');if(!APPLY&&!SUBMIT)process.exit(0);
if(!/PREPARE_FOR_SUBMISSION|REJECTED/.test(st)){console.log('already sent');process.exit(0)}
const info=(await api('GET',`apps/${APP}/appInfos`)).find(i=>!/READY/.test(i.attributes.state))||(await api('GET',`apps/${APP}/appInfos`))[0],il=(await api('GET',`appInfos/${info.id}/appInfoLocalizations`))[0];
await up('appInfoLocalizations',il.id,{subtitle:L.subtitle,privacyPolicyUrl:'https://mes.fm/privacy-policy'});
await up('appInfos',info.id,null,{primaryCategory:rel('appCategories',L.cat[0]),secondaryCategory:rel('appCategories',L.cat[1])});
if((await api('GET',`apps/${APP}/appPriceSchedule/manualPrices`,null,true))?.error||!(await api('GET',`apps/${APP}/appPriceSchedule/manualPrices`,null,true)).length){
  const free=(await api('GET',`apps/${APP}/appPricePoints?filter[territory]=USA&limit=5`)).find(p=>+p.attributes.customerPrice===0);
  const r=await fetch('https://api.appstoreconnect.apple.com/v1/appPriceSchedules',{method:'POST',headers:{authorization:'Bearer '+(await import('../desktop-shell/asc.mjs')).jwt(),'content-type':'application/json'},body:JSON.stringify({data:{type:'appPriceSchedules',relationships:{app:rel('apps',APP),baseTerritory:rel('territories','USA'),manualPrices:{data:[{type:'appPrices',id:'${p}'}]}}},included:[{type:'appPrices',id:'${p}',attributes:{startDate:null},relationships:{appPricePoint:rel('appPricePoints',free.id)}}]})});console.log('free',r.status,r.ok?'':(await r.text()).slice(0,400))}
if((await api('GET',`apps/${APP}/appAvailabilityV2`,null,true))?.error){
  const get=async u=>{const r=await fetch(u,{headers:{authorization:'Bearer '+(await import('../desktop-shell/asc.mjs')).jwt()}});return r.json()};
  const all=(await get(`https://api.appstoreconnect.apple.com/v2/appAvailabilities/${LIKE}/territoryAvailabilities?include=territory&limit=200`)).data,inc=all.map((t,i)=>({type:'territoryAvailabilities',id:'${t'+i+'}',attributes:{available:t.attributes.available&&!(L.crypto&&t.relationships.territory.data.id==='FRA')},relationships:{territory:rel('territories',t.relationships.territory.data.id)}}));
  const r=await fetch('https://api.appstoreconnect.apple.com/v2/appAvailabilities',{method:'POST',headers:{authorization:'Bearer '+(await import('../desktop-shell/asc.mjs')).jwt(),'content-type':'application/json'},body:JSON.stringify({data:{type:'appAvailabilities',attributes:{availableInNewTerritories:true},relationships:{app:rel('apps',APP),territoryAvailabilities:{data:inc.map(t=>({type:t.type,id:t.id}))}}},included:inc})});console.log('countries',all.filter(t=>t.attributes.available).length-(L.crypto?1:0),r.status,r.ok?'':(await r.text()).slice(0,400))}
await up('appStoreVersions',v.id,{copyright:new Date().getFullYear()+' Math Easy Solutions',releaseType:'AFTER_APPROVAL'});
const loc=(await api('GET',`appStoreVersions/${v.id}/appStoreVersionLocalizations`))[0];await up('appStoreVersionLocalizations',loc.id,{description:L.desc,keywords:L.keywords,supportUrl:'https://mes.fm/contact',marketingUrl:'https://mes.fm/'+L.web});
for(const [type,pre] of [['APP_IPHONE_67','iphone-'],['APP_IPAD_PRO_3GEN_129','ipad-']]){const files=fs.readdirSync(DIR).filter(f=>f.startsWith(pre)).sort();
  let set=(await api('GET',`appStoreVersionLocalizations/${loc.id}/appScreenshotSets`)).find(s=>s.attributes.screenshotDisplayType===type);
  if(!set)set=await api('POST','appScreenshotSets',{type:'appScreenshotSets',attributes:{screenshotDisplayType:type},relationships:{appStoreVersionLocalization:rel('appStoreVersionLocalizations',loc.id)}});
  const old=await api('GET',`appScreenshotSets/${set.id}/appScreenshots`);if(old.map(o=>o.attributes.sourceFileChecksum).join()===files.map(f=>md5(fs.readFileSync(DIR+f))).join())continue;
  for(const o of old)await api('DELETE','appScreenshots/'+o.id);
  for(const f of files){const b=fs.readFileSync(DIR+f),s=await api('POST','appScreenshots',{type:'appScreenshots',attributes:{fileName:f,fileSize:b.length},relationships:{appScreenshotSet:rel('appScreenshotSets',set.id)}});
    for(const o of s.attributes.uploadOperations){const r=await fetch(o.url,{method:o.method,headers:Object.fromEntries(o.requestHeaders.map(h=>[h.name,h.value])),body:b.subarray(o.offset,o.offset+o.length)});if(!r.ok)throw new Error('picture '+r.status)}
    await up('appScreenshots',s.id,{uploaded:true,sourceFileChecksum:md5(b)})}console.log('pictures',type,files.length)}
/* the contact person is the one of MES PDF */
const pv=(await api('GET','apps/6850415378/appStoreVersions?limit=1'))[0],c=(await api('GET',`appStoreVersions/${pv.id}/appStoreReviewDetail`)).attributes,ra={contactFirstName:c.contactFirstName,contactLastName:c.contactLastName,contactPhone:c.contactPhone,contactEmail:c.contactEmail,demoAccountRequired:false,notes:L.review},rd=await api('GET',`appStoreVersions/${v.id}/appStoreReviewDetail`,null,true);
if(rd&&rd.id)await up('appStoreReviewDetails',rd.id,ra);else await api('POST','appStoreReviewDetails',{type:'appStoreReviewDetails',attributes:ra,relationships:{appStoreVersion:rel('appStoreVersions',v.id)}});
if(!build||build.attributes.processingState!=='VALID'){console.log('page filled in; the build is not ready: run again later');process.exit(0)}
await api('PATCH',`appStoreVersions/${v.id}/relationships/build`,{type:'builds',id:build.id});console.log('build attached');
if(!SUBMIT)process.exit(0);
if(L.crypto&&!await(await import('../desktop-shell/review-video.mjs')).video(v.id,DIR+'../review-recording.mp4'))process.exit(1);
const like=(await api('GET',`apps/${LIKE}/appInfos`))[0],age=(await api('GET',`appInfos/${like.id}/ageRatingDeclaration`)).attributes,mine=await api('GET',`appInfos/${info.id}/ageRatingDeclaration`);await up('ageRatingDeclarations',mine.id,Object.fromEntries(Object.entries(age).filter(([k,x])=>x!==null&&!/Override$/.test(k))));
await up('apps',APP,{contentRightsDeclaration:THIRD[key]||'DOES_NOT_USE_THIRD_PARTY_CONTENT'});if(L.crypto)await(await import('../desktop-shell/asc-crypto.mjs')).crypto(APP,build,L.crypto);else if(build.attributes.usesNonExemptEncryption===null)await up('builds',build.id,{usesNonExemptEncryption:false});
let s=(await api('GET',`reviewSubmissions?filter[app]=${APP}&filter[platform]=IOS&filter[state]=READY_FOR_REVIEW`))[0];if(!s)s=await api('POST','reviewSubmissions',{type:'reviewSubmissions',attributes:{platform:'IOS'},relationships:{app:rel('apps',APP)}});
if(!(await api('GET',`reviewSubmissions/${s.id}/items`)).length)await api('POST','reviewSubmissionItems',{type:'reviewSubmissionItems',relationships:{reviewSubmission:rel('reviewSubmissions',s.id),appStoreVersion:rel('appStoreVersions',v.id)}});
console.log('SUBMITTED',(await up('reviewSubmissions',s.id,{submitted:true})).attributes.state);
