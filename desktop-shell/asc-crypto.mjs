// asc-crypto.mjs : the encryption answer for an app that brings its own standard encryption (MES Keys, "crypto" in its store texts).
//   Apple's questions, answered on the site for the first build on 2026-12-29: "standard encryption algorithms in addition to Apple's" + "available in France: no" = no papers needed,
//   and Apple then stores usesNonExemptEncryption = false for that build. Later builds get the same value here, but only while France is really switched off:
//   France wants a form of its own first (App Store Connect > App Information > App Encryption Documentation). Anything not standard would change the answer, too.
import {api} from './asc.mjs';
export async function crypto(app,build){
  const t=(await api('GET',`v2/appAvailabilities/${app}/territoryAvailabilities?limit=200&include=territory`)).find(x=>x.relationships.territory.data.id==='FRA');
  if(!t||t.attributes.available)throw new Error('France is switched on: the encryption questions need new answers (and a French form)');
  if(build.attributes.usesNonExemptEncryption===null)await api('PATCH','builds/'+build.id,{type:'builds',id:build.id,attributes:{usesNonExemptEncryption:false}});
  console.log('encryption: standard algorithms, not in France, no papers needed');
}
