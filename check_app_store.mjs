// check_app_store.mjs -- where every MES app stands in App Store Connect (read only; /edits routine 62bdc07d4735).
// node check_app_store.mjs          = one line per app: newest versions with their state, open review submissions
// Key: ~/.appstoreconnect/private_keys/AuthKey_PAZX29S7Z3.p8 (never commit it)
import crypto from 'crypto';import fs from 'fs';import os from 'os';
const kid='PAZX29S7Z3', iss='48353edb-bcf4-474b-9942-58d13d645de4';
const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url'), now=Math.floor(Date.now()/1e3);
const h=b({alg:'ES256',kid,typ:'JWT'})+'.'+b({iss,iat:now,exp:now+900,aud:'appstoreconnect-v1'});
const jwt=h+'.'+crypto.sign('sha256',Buffer.from(h),{key:fs.readFileSync(os.homedir()+`/.appstoreconnect/private_keys/AuthKey_${kid}.p8`),dsaEncoding:'ieee-p1363'}).toString('base64url');
const get=async p=>{const r=await fetch('https://api.appstoreconnect.apple.com/v1/'+p,{headers:{authorization:'Bearer '+jwt}});if(!r.ok)throw new Error(p+' '+r.status+' '+(await r.text()).slice(0,300));return (await r.json()).data};
const apps=await get('apps?limit=200&fields[apps]=name,bundleId'), out=[];
const one=async a=>{const [v,s]=await Promise.all([get(`apps/${a.id}/appStoreVersions?limit=6`),get(`reviewSubmissions?filter[app]=${a.id}&filter[state]=WAITING_FOR_REVIEW,IN_REVIEW,UNRESOLVED_ISSUES,READY_FOR_REVIEW`)]);
  const seen=new Set(), vs=[];for(const x of v){const t=x.attributes, st=t.appStoreState;if(st==='REPLACED_WITH_NEW_VERSION')continue;const k=t.platform+st;if(seen.has(k))continue;seen.add(k);vs.push(`${t.platform==='MAC_OS'?'Mac ':''}${t.versionString} ${st}`)}
  out.push([a.attributes.name,a.id,a.attributes.bundleId,vs.join(' | '),s.map(x=>x.attributes.state+' since '+(x.attributes.submittedDate||'').slice(0,10)).join(', ')])};
for(let i=0;i<apps.length;i+=8)await Promise.all(apps.slice(i,i+8).map(one));
out.sort((x,y)=>x[0].localeCompare(y[0]));for(const o of out)console.log(o.join('  ·  '));
