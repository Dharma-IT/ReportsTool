import {readFileSync} from 'node:fs';
import {source,bg,hs,save,norm,dir} from './helpers.mjs';
const prior=JSON.parse(readFileSync(dir+'/plan.json'));const result=[];const contactCache=new Map();
for(const deal of source.deals){
 let entry=prior.find(x=>x.hubspot.id===deal.id);
 if(!entry){const detail=await hs('/crm/v3/objects/deals/'+deal.id+'?associations=contacts');const contacts=[];for(const c of detail.associations?.contacts?.results||[]){if(!contacts.some(x=>x.id===c.id))contacts.push(await hs('/crm/v3/objects/contacts/'+c.id+'?properties=firstname,lastname,email,phone,mobilephone'));}const o=source.owners.results.find(o=>o.id===deal.properties.hubspot_owner_id);entry={hubspot:deal,contacts,expected:deal.properties.pipeline==='693198644'?'New Leads':'Customer Service',owner:source.users.find(u=>u.email?.toLowerCase()===o?.email?.toLowerCase())};}
 const mapped=[];for(const c of entry.contacts){if(!contactCache.has(c.id)){const p=c.properties;let candidates=[];if(p.email)candidates=(await bg('/Contacts/search?'+new URLSearchParams({email:p.email}))).data||[];if(!candidates.length&&p.phone)candidates=(await bg('/Contacts/search?'+new URLSearchParams({phone:p.phone}))).data||[];const hits=candidates.filter(d=>(p.email&&d.Email?.toLowerCase()===p.email.toLowerCase())||(p.phone&&norm(d.Phone)===norm(p.phone)));contactCache.set(c.id,{hubspot:c,matches:hits});}mapped.push(contactCache.get(c.id));}
 entry.contactMapping=mapped;const candidates=new Map();
 for(const c of mapped){if(c.matches.length!==1)continue;for(let page=1;page<=10;page++){const r=await bg('/Contacts/'+c.matches[0].id+'/Pipelines?'+new URLSearchParams({fields:'Deal_Name,Amount,Installments,Paid_Date,Stage,Contact_Name,Pipeline,Description,Closing_Date,Owner',page:String(page),per_page:'200'}));for(const d of r.data||[])candidates.set(d.id,d);if(!r.info?.more_records)break;if(page===10)throw Error('Too many related deals');}}
 entry.related=[...candidates.values()];const p=deal.properties;
 const linked=entry.related.filter(d=>String(d.Description||'').includes('HubSpot deal ID: '+deal.id));
 const sameDate=entry.related.filter(d=>d.Pipeline===entry.expected&&d.Paid_Date===p.paid_date_all_pipelines);
 const exact=sameDate.filter(d=>norm(d.Deal_Name)===norm(p.dealname));
 entry.matches=linked.length?linked:exact.length?exact:sameDate;
 const suspicious=entry.related.filter(d=>d.Pipeline===entry.expected&&norm(d.Deal_Name)===norm(p.dealname)&&d.Stage==='PAID'&&d.Paid_Date==='2020-01-01'&&Math.abs(Number(d.Amount||0)+Number(d.Installments||0)-Number(p.amount))<0.02);
 entry.status=mapped.some(c=>c.matches.length>1)||!entry.owner||!mapped.length||entry.matches.length>1?'ambiguous':entry.matches.length===1?'update':suspicious.length?'ambiguous':'create';
 result.push(entry);save('final-plan',result);if(result.length%10===0)console.log('Checked',result.length);
}
console.log(JSON.stringify({count:result.length,status:result.reduce((s,x)=>(s[x.status]=(s[x.status]||0)+1,s),{}),contacts:[...contactCache.values()].reduce((s,x)=>(s[x.matches.length===1?'reuse':x.matches.length===0?'create':'ambiguous']++,s),{reuse:0,create:0,ambiguous:0}),ambiguous:result.filter(x=>x.status==='ambiguous').map(x=>({name:x.hubspot.properties.dealname,matches:x.matches.length,contactMatches:x.contactMapping.map(c=>c.matches.length)}))}));
