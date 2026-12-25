// node ios-profile.mjs <bundle id> : makes (or fetches) the App Store profile "<bundle id> App Store" and installs it on this Mac; needed once a year, before ios-release.sh
import {api} from '../desktop-shell/asc.mjs';import fs from 'fs';import os from 'os';import {execSync} from 'child_process';import crypto from 'crypto';
const id=process.argv[2]||'fm.mes.converter',name=id+' App Store',sha=b=>crypto.createHash('sha1').update(b).digest('hex');
const have=new Set([...execSync('security find-certificate -a -p',{maxBuffer:1e8}).toString().matchAll(/-----BEGIN[^-]+-----([^-]+)-----END/g)].map(m=>sha(Buffer.from(m[1],'base64'))));
const certs=(await api('GET','certificates?limit=200')).filter(c=>c.attributes.certificateType==='DISTRIBUTION'&&have.has(sha(Buffer.from(c.attributes.certificateContent,'base64'))));
let p=(await api('GET','profiles?limit=200&filter[profileType]=IOS_APP_STORE')).find(x=>x.attributes.name===name&&x.attributes.profileState==='ACTIVE');
if(!p)p=await api('POST','profiles',{type:'profiles',attributes:{name,profileType:'IOS_APP_STORE'},relationships:{bundleId:{data:{type:'bundleIds',id:(await api('GET','bundleIds?limit=200')).find(x=>x.attributes.identifier===id).id}},certificates:{data:certs.map(c=>({type:'certificates',id:c.id}))}}});
const d=os.homedir()+'/Library/Developer/Xcode/UserData/Provisioning Profiles';fs.mkdirSync(d,{recursive:true});fs.writeFileSync(`${d}/${p.attributes.uuid}.mobileprovision`,Buffer.from(p.attributes.profileContent,'base64'));console.log(name,p.attributes.uuid,p.attributes.expirationDate);
