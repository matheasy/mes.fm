// asc-resend.mjs : a submission with "Unresolved Issues" goes back to App Review after the fix (used by asc-submit.mjs and app-bundles/asc-phone.mjs).
//   A reply to Apple alone does not send anything: each item has to be marked as resolved, then the submission is sent again.
import {api} from './asc.mjs';
export async function resend(sub){
  for(const x of await api('GET',`reviewSubmissions/${sub.id}/items`))if(!['APPROVED','ACCEPTED'].includes(x.attributes.state))await api('PATCH','reviewSubmissionItems/'+x.id,{type:'reviewSubmissionItems',id:x.id,attributes:{resolved:true}});
  console.log('SENT AGAIN:',sub.id,(await api('PATCH','reviewSubmissions/'+sub.id,{type:'reviewSubmissions',id:sub.id,attributes:{submitted:true}})).attributes.state);process.exit(0)}
