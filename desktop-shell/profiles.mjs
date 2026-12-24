// profiles.mjs <app>...  -- the Mac App Store profile of each app at apps/<app>/store.provisionprofile (git-ignored; made or fetched through App Store Connect)
import {api} from './asc.mjs';import fs from 'fs';import {execSync} from 'child_process';import crypto from 'crypto';
const have=new Set([...execSync('security find-certificate -a -p',{maxBuffer:1e8}).toString().matchAll(/-----BEGIN[^-]+-----([^-]+)-----END/g)].map(m=>crypto.createHash('sha1').update(Buffer.from(m[1],'base64')).digest('hex')));
const certs=(await api('GET','certificates?limit=200')).filter(c=>['DISTRIBUTION','MAC_APP_DISTRIBUTION'].includes(c.attributes.certificateType)&&have.has(crypto.createHash('sha1').update(Buffer.from(c.attributes.certificateContent,'base64')).digest('hex')));
console.log(certs.map(c=>c.attributes.certificateType+' '+c.attributes.expirationDate.slice(0,10)).join(', '));
const ids=await api('GET','bundleIds?limit=200'),all=await api('GET','profiles?limit=200&filter[profileType]=MAC_APP_STORE');
for(const a of process.argv.slice(2)){const bid=JSON.parse(fs.readFileSync(`apps/${a}/app.json`)).appId,b=ids.find(x=>x.attributes.identifier===bid),name=`MES ${a} Mac App Store`;
  let p=all.find(x=>x.attributes.name===name&&x.attributes.profileState==='ACTIVE');
  if(!p)p=await api('POST','profiles',{type:'profiles',attributes:{name,profileType:'MAC_APP_STORE'},relationships:{bundleId:{data:{type:'bundleIds',id:b.id}},certificates:{data:certs.map(c=>({type:'certificates',id:c.id}))}}});
  fs.writeFileSync(`apps/${a}/store.provisionprofile`,Buffer.from(p.attributes.profileContent,'base64'));console.log(a,p.attributes.name,p.attributes.expirationDate)}
