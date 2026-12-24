// asc.mjs -- App Store Connect API helper of the desktop shell (key in ~/.appstoreconnect, never committed).
//   node asc.mjs GET "apps?limit=5"            any call (data as JSON in the 3rd argument for POST / PATCH)
import crypto from 'crypto';import fs from 'fs';import os from 'os';
const kid='PAZX29S7Z3',iss='48353edb-bcf4-474b-9942-58d13d645de4',b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
export function jwt(){const now=Math.floor(Date.now()/1e3),h=b({alg:'ES256',kid,typ:'JWT'})+'.'+b({iss,iat:now,exp:now+900,aud:'appstoreconnect-v1'});
  return h+'.'+crypto.sign('sha256',Buffer.from(h),{key:fs.readFileSync(os.homedir()+`/.appstoreconnect/private_keys/AuthKey_${kid}.p8`),dsaEncoding:'ieee-p1363'}).toString('base64url')}
export async function api(m,p,data,soft){const r=await fetch(p.startsWith('http')?p:'https://api.appstoreconnect.apple.com/'+(/^v\d\//.test(p)?'':'v1/')+p,{method:m,headers:{authorization:'Bearer '+jwt(),'content-type':'application/json'},body:data&&JSON.stringify({data})});
  const t=await r.text();if(!r.ok){if(soft)return{error:r.status,text:t};throw new Error(`${m} ${p} ${r.status} ${t.slice(0,1500)}`)}return t?JSON.parse(t).data:null}
if(process.argv[1]&&import.meta.url.endsWith(process.argv[1].split('/').pop()))console.log(JSON.stringify(await api(process.argv[2]||'GET',process.argv[3]||'apps',process.argv[4]&&JSON.parse(process.argv[4])),null,1));
