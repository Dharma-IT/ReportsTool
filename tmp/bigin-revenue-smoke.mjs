import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const snapshot=JSON.parse(await readFile('tmp/hubspot-bigin-november/bigin-month-after.json','utf8'));
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>console.log('pageerror',e.message));let failRefund=false;
 await page.addInitScript(()=>sessionStorage.setItem('dharma-campaign-unlocked','true'));
 await page.route('**/api/**',async route=>{
  const url=new URL(route.request().url());
  if(url.pathname.endsWith('/bigin-transactions')){
   const stage=url.searchParams.get('report')==='refunds'?'Refund':'PAID';
   if(failRefund&&stage==='Refund')return route.fulfill({status:502,json:{message:'Refund fixture unavailable'}});
   const rows=snapshot.filter(d=>d.Stage===stage&&(d.Pipeline?.name||d.Pipeline||d.Layout?.name)===url.searchParams.get('pipeline')&&d.Paid_Date>=url.searchParams.get('from')&&d.Paid_Date<=url.searchParams.get('to')).map(d=>({id:d.id,paidDate:d.Paid_Date,owner:d.Owner?.name||'',amount:Number(d.Amount||0),installmentFee:d.Installments,contact:d.Contact_Name?.name||'',email:'',phone:'',pipeline:d.Pipeline?.name||d.Pipeline||d.Layout?.name,dealName:d.Deal_Name,stage:d.Stage}));
   await route.fulfill({json:{rows,more:false}});
  }else if(url.pathname.endsWith('/bigin-items'))await route.fulfill({json:{items:[],missingProducts:0}});
  else await route.fulfill({json:{rows:[],totalRevenue:0,cogs:0,adsCostMeta:0,adsCostTiktok:0,revenueLoss:{cancelled:0,dispute:0,refund:0}}});
 });
 await page.goto('http://127.0.0.1:4179/under-construction');
 await page.getByRole('button',{name:'Open paid date from calendar'}).click();
 await page.getByRole('textbox',{name:'Paid date from',exact:true}).fill('2026-11-01');
 await page.getByRole('textbox',{name:'Paid date to',exact:true}).fill('2026-11-29');
 await page.getByRole('dialog',{name:'Paid date range picker'}).getByRole('button',{name:'Apply',exact:true}).click();
 await page.waitForTimeout(1000);console.log('summary',await page.locator('.bigin-summary').innerText());await page.waitForFunction(()=>document.querySelector('.bigin-summary article strong')?.textContent==='$177,907.94',null,{timeout:15000});
 assert.equal(await page.locator('.bigin-summary article').nth(1).locator('strong').innerText(),'252');
 assert.equal(await page.locator('.bigin-agent-row').count(),9);
 for(const [name,total]of [['Alice Strelow','$62,455.05'],['Brayam Zuluaga','$62,176.82'],['Denis','$13,601.02']]){
  assert.ok((await page.locator('.bigin-agent-row').filter({has:page.locator('strong').filter({hasText:new RegExp('^'+name+'$')})}).innerText()).includes(total));
 }
 for(const [name,count]of [['transactions',252],['refunds',1]]){
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:`Export ${name} CSV`,exact:true}).click()]);
  const csv=await readFile(await download.path(),'utf8');assert.equal(csv.split('\r\n').length-2,count);
  if(name==='transactions')assert.ok(csv.includes('Paid amount (incl. installments)'));
 }
 console.log('November browser reconciliation: $177,907.94; 252 paid deals; 9 matching agents; CSV exports match.');
 failRefund=true;
 await page.getByRole('button',{name:'Apply dates',exact:true}).click();
 await page.getByRole('alert').filter({hasText:'Refund fixture unavailable'}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Export transactions CSV',exact:true}).isDisabled(),true);
 assert.equal(await page.locator('.bigin-summary article strong').first().innerText(),'');
 console.log('Refund failure does not display stale or partial revenue.');
}finally{await browser.close();}

