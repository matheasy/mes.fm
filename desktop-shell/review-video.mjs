// review-video.mjs : attaches a screen recording to a version's review details (Apple asks for one with every new app since 2026-12-24).
//   Used by asc-submit.mjs (out/<app>/review-recording.mp4) and app-bundles/asc-phone.mjs (<key>-app/store/review-recording.mp4). Neither file is in Git.
import {api} from './asc.mjs';import fs from 'fs';import crypto from 'crypto';
export async function video(versionId,file){
  if(!fs.existsSync(file)){console.log('NO RECORDING:',file);return false}
  const rd=await api('GET',`appStoreVersions/${versionId}/appStoreReviewDetail`),b=fs.readFileSync(file),sum=crypto.createHash('md5').update(b).digest('hex'),old=await api('GET',`appStoreReviewDetails/${rd.id}/appStoreReviewAttachments`);
  if(old.some(o=>o.attributes.sourceFileChecksum===sum)){console.log('recording: already there');return true}
  for(const o of old)await api('DELETE','appStoreReviewAttachments/'+o.id);
  const a=await api('POST','appStoreReviewAttachments',{type:'appStoreReviewAttachments',attributes:{fileName:'review-recording.mp4',fileSize:b.length},relationships:{appStoreReviewDetail:{data:{type:'appStoreReviewDetails',id:rd.id}}}});
  for(const o of a.attributes.uploadOperations){const r=await fetch(o.url,{method:o.method,headers:Object.fromEntries(o.requestHeaders.map(h=>[h.name,h.value])),body:b.subarray(o.offset,o.offset+o.length)});if(!r.ok)throw new Error('recording '+r.status)}
  await api('PATCH','appStoreReviewAttachments/'+a.id,{type:'appStoreReviewAttachments',id:a.id,attributes:{uploaded:true,sourceFileChecksum:sum}});
  for(let i=0;i<30;i++){const x=(await api('GET','appStoreReviewAttachments/'+a.id)).attributes.assetDeliveryState;if(x.state==='COMPLETE'){console.log('recording attached');return true}if(x.state==='FAILED')throw new Error(JSON.stringify(x));await new Promise(r=>setTimeout(r,3000))}
  console.log('recording sent, Apple is still working on it');return false}
