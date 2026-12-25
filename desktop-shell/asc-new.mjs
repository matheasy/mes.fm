// asc-new.mjs <app> [--answers]  -- the first time only, for an app that is on the Mac alone: subtitle, categories, privacy link, free, countries (as MES Text: all but China mainland).
//   apps/<app>/store/listing.json needs "asc", "subtitle", "categories". --answers also sets age rating and content rights as in MES Text: only after the owner said yes for this app.
//   An app that is also on phones: app-bundles/asc-phone.mjs does this. App Privacy can only be answered on the website. Then asc-submit.mjs.
import {api,jwt} from './asc.mjs';import fs from 'fs';
const L=JSON.parse(fs.readFileSync(`apps/${process.argv[2]}/store/listing.json`)),APP=L.asc,LIKE='6851542766',rel=(type,id)=>({data:{type,id}});
if(L.subtitle.length>30)throw new Error('subtitle too long');
const post=async(p,b)=>{const r=await fetch('https://api.appstoreconnect.apple.com/'+p,{method:'POST',headers:{authorization:'Bearer '+jwt(),'content-type':'application/json'},body:JSON.stringify(b)});return r.status+(r.ok?'':' '+(await r.text()).slice(0,300))};
const info=(await api('GET',`apps/${APP}/appInfos`)).find(x=>x.attributes.state==='PREPARE_FOR_SUBMISSION');if(!info)throw new Error('not a new app any more');
await api('PATCH','appInfos/'+info.id,{type:'appInfos',id:info.id,relationships:{primaryCategory:rel('appCategories',L.categories[0]),secondaryCategory:rel('appCategories',L.categories[1])}});
const il=(await api('GET',`appInfos/${info.id}/appInfoLocalizations`))[0];await api('PATCH','appInfoLocalizations/'+il.id,{type:'appInfoLocalizations',id:il.id,attributes:{subtitle:L.subtitle,privacyPolicyUrl:'https://mes.fm/privacy-policy'}});console.log('subtitle, categories: set');
if(process.argv.includes('--answers')){const li=(await api('GET',`apps/${LIKE}/appInfos`))[0],a=(await api('GET',`appInfos/${li.id}/ageRatingDeclaration`)).attributes,m=await api('GET',`appInfos/${info.id}/ageRatingDeclaration`);
  await api('PATCH','ageRatingDeclarations/'+m.id,{type:'ageRatingDeclarations',id:m.id,attributes:Object.fromEntries(Object.entries(a).filter(([k,x])=>x!==null&&k!=='ageRatingOverride'))});
  await api('PATCH','apps/'+APP,{type:'apps',id:APP,attributes:{contentRightsDeclaration:'DOES_NOT_USE_THIRD_PARTY_CONTENT'}});console.log('age rating, content rights: set')}
if(!(await api('GET',`appPriceSchedules/${APP}/manualPrices`,null,true))?.length){const f=(await api('GET',`apps/${APP}/appPricePoints?filter[territory]=USA&limit=5`)).find(p=>+p.attributes.customerPrice===0);
  console.log('price free:',await post('v1/appPriceSchedules',{data:{type:'appPriceSchedules',relationships:{app:rel('apps',APP),baseTerritory:rel('territories','USA'),manualPrices:{data:[{type:'appPrices',id:'${p}'}]}}},included:[{type:'appPrices',id:'${p}',attributes:{startDate:null},relationships:{appPricePoint:rel('appPricePoints',f.id)}}]}))}
const av=await api('GET',`apps/${APP}/appAvailabilityV2`,null,true);
if(!av||av.error||av.errors){const t=(await api('GET',`v2/appAvailabilities/${LIKE}/territoryAvailabilities?limit=200&include=territory`)).map(t=>({on:t.attributes.available,id:t.relationships.territory.data.id}));
  console.log('countries:',t.filter(x=>x.on).length,'of',t.length,await post('v2/appAvailabilities',{data:{type:'appAvailabilities',attributes:{availableInNewTerritories:true},relationships:{app:rel('apps',APP),territoryAvailabilities:{data:t.map(x=>({type:'territoryAvailabilities',id:'${'+x.id+'}'}))}}},included:t.map(x=>({type:'territoryAvailabilities',id:'${'+x.id+'}',attributes:{available:x.on},relationships:{territory:rel('territories',x.id)}}))}))}
