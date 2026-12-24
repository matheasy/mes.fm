// node ios-submit.mjs [--apply] [--news "text"] : the App Store part of an iPhone / iPad release, safe to run again (the iPhone twin of desktop-shell/asc-submit.mjs).
//   Before: ./ios-release.sh. Texts from store/store-data.json (written by store/texts.py), pictures store/ios/{iphone,ipad}-N.png. Released by itself after approval.
import {api} from '../desktop-shell/asc.mjs';import fs from 'fs';import crypto from 'crypto';
const APPLY=process.argv.includes('--apply'),L=JSON.parse(fs.readFileSync('store/store-data.json')),APP=L.id,yml=fs.readFileSync('ios/App/project.yml','utf8'),pick=k=>yml.match(new RegExp(k+':\\s*["\']?([\\d.]+)'))[1],VER=pick('MARKETING_VERSION'),BUILD=pick('CURRENT_PROJECT_VERSION');
const ni=process.argv.indexOf('--news'),NEWS=ni>0?process.argv[ni+1]:'',st=v=>v.attributes.appStoreState,DONE=['READY_FOR_SALE','WAITING_FOR_REVIEW','IN_REVIEW','PENDING_APPLE_RELEASE','PROCESSING_FOR_APP_STORE'];
const all=await api('GET',`apps/${APP}/appStoreVersions?filter[platform]=IOS&limit=10`);console.log(L.name,all.map(v=>v.attributes.versionString+' '+st(v)).join(', '));
let v=all.find(x=>x.attributes.versionString===VER)||all.find(x=>['PREPARE_FOR_SUBMISSION','DEVELOPER_REJECTED','REJECTED','METADATA_REJECTED'].includes(st(x)));
if(v&&DONE.includes(st(v))){console.log(`DONE: ${VER} is submitted (${st(v)}).`);process.exit(0)}
const busy=all.find(x=>x!==v&&!['READY_FOR_SALE','REPLACED_WITH_NEW_VERSION'].includes(st(x)));if(busy){console.log(`WAIT: ${busy.attributes.versionString} is ${st(busy)}.`);process.exit(0)}
const build=(await api('GET',`builds?filter[app]=${APP}&filter[version]=${BUILD}&filter[preReleaseVersion.platform]=IOS&sort=-uploadedDate&limit=1`))[0];
console.log('build:',build?build.attributes.processingState:'not there yet');if(!APPLY)process.exit(0);
if(!v)v=await api('POST','appStoreVersions',{type:'appStoreVersions',attributes:{platform:'IOS',versionString:VER,releaseType:'AFTER_APPROVAL'},relationships:{app:{data:{type:'apps',id:APP}}}});
await api('PATCH','appStoreVersions/'+v.id,{type:'appStoreVersions',id:v.id,attributes:{versionString:VER,copyright:new Date().getFullYear()+' Math Easy Solutions',releaseType:'AFTER_APPROVAL'}});
const loc=(await api('GET',`appStoreVersions/${v.id}/appStoreVersionLocalizations`))[0],a={description:L.desc,keywords:L.keywords,supportUrl:'https://mes.fm/contact',marketingUrl:'https://mes.fm/'+L.web};
if(all.some(x=>st(x)==='READY_FOR_SALE'))a.whatsNew=NEWS||L.news;
await api('PATCH','appStoreVersionLocalizations/'+loc.id,{type:'appStoreVersionLocalizations',id:loc.id,attributes:a});
const sets=[];
/* pictures: only when the files changed */
for(const [TYPE,PRE] of [['APP_IPHONE_67','iphone'],['APP_IPAD_PRO_3GEN_129','ipad']]){
const files=fs.readdirSync('store/ios').filter(f=>f.startsWith(PRE+'-')).sort(),md5=f=>crypto.createHash('md5').update(fs.readFileSync(`store/ios/${f}`)).digest('hex');
let set=(await api('GET',`appStoreVersionLocalizations/${loc.id}/appScreenshotSets`)).find(s=>s.attributes.screenshotDisplayType===TYPE);
if(!set)set=await api('POST','appScreenshotSets',{type:'appScreenshotSets',attributes:{screenshotDisplayType:TYPE},relationships:{appStoreVersionLocalization:{data:{type:'appStoreVersionLocalizations',id:loc.id}}}});
const old=await api('GET',`appScreenshotSets/${set.id}/appScreenshots`);
if(old.map(o=>o.attributes.sourceFileChecksum).join()!==files.map(md5).join()){
  for(const o of old)await api('DELETE','appScreenshots/'+o.id);
  for(const f of files){const b=fs.readFileSync(`store/ios/${f}`);const s=await api('POST','appScreenshots',{type:'appScreenshots',attributes:{fileName:f,fileSize:b.length},relationships:{appScreenshotSet:{data:{type:'appScreenshotSets',id:set.id}}}});
    for(const o of s.attributes.uploadOperations){const r=await fetch(o.url,{method:o.method,headers:Object.fromEntries(o.requestHeaders.map(h=>[h.name,h.value])),body:b.subarray(o.offset,o.offset+o.length)});if(!r.ok)throw new Error('picture '+r.status)}
    await api('PATCH','appScreenshots/'+s.id,{type:'appScreenshots',id:s.id,attributes:{uploaded:true,sourceFileChecksum:md5(f)}});console.log('picture',f)}}
sets.push(set.id)}
/* contact person: the same as in MES PDF's review details */
const pdf=(await api('GET','apps/6850415378/appStoreVersions?limit=1'))[0],c=(await api('GET',`appStoreVersions/${pdf.id}/appStoreReviewDetail`)).attributes,ra={contactFirstName:c.contactFirstName,contactLastName:c.contactLastName,contactPhone:c.contactPhone,contactEmail:c.contactEmail,demoAccountRequired:false,notes:L.review};
const rd=await api('GET',`appStoreVersions/${v.id}/appStoreReviewDetail`,null,true);
if(rd&&rd.id)await api('PATCH','appStoreReviewDetails/'+rd.id,{type:'appStoreReviewDetails',id:rd.id,attributes:ra});else await api('POST','appStoreReviewDetails',{type:'appStoreReviewDetails',attributes:ra,relationships:{appStoreVersion:{data:{type:'appStoreVersions',id:v.id}}}});
if(!build||build.attributes.processingState!=='VALID'){console.log('page filled in; the build is not ready: run again later');process.exit(0)}
if(build.attributes.usesNonExemptEncryption===null)await api('PATCH','builds/'+build.id,{type:'builds',id:build.id,attributes:{usesNonExemptEncryption:false}});
await api('PATCH',`appStoreVersions/${v.id}/relationships/build`,{type:'builds',id:build.id});
for(const q of sets)for(let i=0;i<20;i++){const x=await api('GET',`appScreenshotSets/${q}/appScreenshots`);if(x.every(s=>s.attributes.assetDeliveryState.state==='COMPLETE'))break;await new Promise(r=>setTimeout(r,3000))}
let s=(await api('GET',`reviewSubmissions?filter[app]=${APP}&filter[platform]=IOS&filter[state]=READY_FOR_REVIEW`))[0];
if(!s)s=await api('POST','reviewSubmissions',{type:'reviewSubmissions',attributes:{platform:'IOS'},relationships:{app:{data:{type:'apps',id:APP}}}});
if(!(await api('GET',`reviewSubmissions/${s.id}/items`)).length)await api('POST','reviewSubmissionItems',{type:'reviewSubmissionItems',relationships:{reviewSubmission:{data:{type:'reviewSubmissions',id:s.id}},appStoreVersion:{data:{type:'appStoreVersions',id:v.id}}}});
console.log('SUBMITTED:',VER,(await api('PATCH','reviewSubmissions/'+s.id,{type:'reviewSubmissions',id:s.id,attributes:{submitted:true}})).attributes.state);
