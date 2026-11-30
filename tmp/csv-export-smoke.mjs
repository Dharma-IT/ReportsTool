import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 await page.addInitScript(()=>sessionStorage.setItem('dharma-campaign-unlocked','true'));
 await page.route('**/api/**',async route=>{
  const url=new URL(route.request().url());
  if(url.pathname.endsWith('/bigin-transactions')){
   const refunds=url.searchParams.get('report')==='refunds',count=url.searchParams.get('pipeline')==='New Leads'?(refunds?53:55):0;
   const date=url.searchParams.get('from');
   const rows=Array.from({length:count},(_,i)=>({id:(refunds?'r':'')+String(i+1),paidDate:date,owner:'Test agent',amount:refunds?-249:199,installmentFee:0,contact:'Hern�ndez, Ana',email:'test@example.com',phone:'+15551234567',pipeline:'New Leads',dealName:`Deal "${i+1}"`,stage:refunds?'Refund':'PAID'}));
   await route.fulfill({json:{rows,more:false}});
  }else if(url.pathname.endsWith('/bigin-items')){
   const ids=url.searchParams.get('ids').split(',');
   await route.fulfill({json:{items:ids.map(id=>({id:id+':1',dealId:id,paidDate:new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York'}).format(new Date()),name:'Item, "quoted"',unitPrice:null,quantity:1,discount:0,installmentFee:0,amount:199,dealName:'Deal '+id,owner:'Test agent',source:'Linked product'})),missingProducts:0}});
  }else await route.fulfill({status:200,json:{rows:[],totalRevenue:0,cogs:0,adsCostMeta:0,adsCostTiktok:0,revenueLoss:{cancelled:0,dispute:0,refund:0}}});
 });
 await page.goto('http://127.0.0.1:4179/under-construction');
 for(const name of ['transactions','items','refunds'])assert.equal(await page.getByRole('button',{name:`Export ${name} CSV`,exact:true}).isDisabled(),true);
 await page.getByRole('button',{name:'Apply dates',exact:true}).click();
 for(const [name,count] of [['transactions',55],['items',55],['refunds',53]]){
  const button=page.getByRole('button',{name:`Export ${name} CSV`,exact:true});
  await button.waitFor();
  await page.waitForFunction(label=>{const b=document.querySelector(`button[aria-label="${label}"]`);return b&&!b.disabled},`Export ${name} CSV`);
  const [download]=await Promise.all([page.waitForEvent('download'),button.click()]);
  assert.match(download.suggestedFilename(),new RegExp(`^bigin-${name}-\\d{4}-\\d{2}-\\d{2}-\\d{4}-\\d{2}-\\d{2}\\.csv$`));
  const contents=await readFile(await download.path(),'utf8');
  assert.equal(contents.charCodeAt(0),0xfeff);
  assert.equal(contents.split('\r\n').length-2,count);
  if(name==='items')assert.ok(contents.includes('"Item, ""quoted""","","1"'));
  if(name==='refunds')assert.ok(contents.includes('"-249"'));
  console.log(`${name}: downloaded ${count} rows with correct filename and CSV values`);
 }
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.getByRole('button',{name:'Export transactions CSV',exact:true}).isVisible(),true);
 console.log('All three exports disabled before loading; all rows downloaded beyond table pagination; mobile export visible.');
}finally{await browser.close();}

