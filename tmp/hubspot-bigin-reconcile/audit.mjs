import {source,bg,hs,save,norm} from './helpers.mjs';
const plan=[];
for(const deal of source.deals){
 const p=deal.properties;
 const detail=await hs('/crm/v3/objects/deals/'+deal.id+'?associations=contacts');
 const contacts=[];for(const c of detail.associations?.contacts?.results||[]){if(contacts.some(x=>x.id===c.id))continue;contacts.push(await hs('/crm/v3/objects/contacts/'+c.id+'?properties=firstname,lastname,email,phone,mobilephone'));}
 const res=await bg('/Pipelines/search?'+new URLSearchParams({word:p.dealname,per_page:'200'}));
 if(res.info?.more_records)throw Error('Search incomplete');
 const expected=p.pipeline==='693198644'?'New Leads':'Customer Service';
 const candidates=(res.data||[]).filter(d=>norm(d.Deal_Name)===norm(p.dealname)&&d.Pipeline===expected);
 const relevant=candidates.filter(d=>d.Paid_Date===p.paid_date_all_pipelines||String(d.Description||'').includes('HubSpot deal ID: '+deal.id));
 const matches=relevant.length?relevant:candidates;
 const owner=source.owners.results.find(o=>o.id===p.hubspot_owner_id);
 const bgOwner=source.users.filter(u=>u.email?.toLowerCase()===owner?.email?.toLowerCase());
 plan.push({hubspot:deal,contacts,expected,owner:bgOwner.length===1?bgOwner[0]:null,candidates,matches,status:matches.length>1?'ambiguous':matches.length===1?'update':'create'});
 if(plan.length%10===0)console.log('Audited',plan.length);
 save('plan',plan);
}
console.log(JSON.stringify({count:plan.length,total:plan.reduce((s,x)=>s+Number(x.hubspot.properties.amount),0),status:plan.reduce((s,x)=>(s[x.status]=(s[x.status]||0)+1,s),{}),missingOwners:plan.filter(x=>!x.owner).length,contacts:new Set(plan.flatMap(x=>x.contacts.map(c=>c.id))).size}));
