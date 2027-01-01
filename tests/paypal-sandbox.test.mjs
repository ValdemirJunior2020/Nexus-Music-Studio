import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {makeHandler,verifyOrder,plans} from '../netlify/functions/nexus-paypal.mjs';
const id='ORDER123456789',capture='CAPTURE123456789',ref='12345678-1234-1234-1234-123456789abc';
const record={id,ref,region:'BR',status:'PENDING'};
const approved={id,status:'APPROVED',payer:{address:{country_code:'BR'}},purchase_units:[{custom_id:ref,amount:{currency_code:'BRL',value:'3.99'}}]};
const completed={...approved,status:'COMPLETED',purchase_units:[{...approved.purchase_units[0],payments:{captures:[{id:capture,status:'COMPLETED',amount:{currency_code:'BRL',value:'3.99'}}]}}]};
test('prices, order ownership, currency, country and capture must match',()=>{
 assert.deepEqual(plans,{US:{currency_code:'USD',value:'9.99',credits:3},BR:{currency_code:'BRL',value:'3.99',credits:2}});
 assert.equal(verifyOrder(approved,record),true);assert.equal(verifyOrder(completed,record,true),true);
 assert.equal(verifyOrder(approved,{...record,region:'US'}),false);
 assert.equal(verifyOrder(approved,{...record,ref:'other'}),false);
 assert.equal(verifyOrder({...completed,payer:{}},record,true),false);
 assert.equal(verifyOrder(approved,record,true),false);
 const wrong=structuredClone(completed);wrong.purchase_units[0].payments.captures[0].amount.value='0.01';assert.equal(verifyOrder(wrong,record,true),false);
});
test('sandbox disabled or actual public site never accesses external services',async()=>{
 const handler=makeHandler({getEnv:()=>'',fetcher:()=>{throw Error('network called');}});
 assert.equal((await (await handler(new Request('https://nexus-music-studio.netlify.app/billing/status'))).json()).enabled,false);
});
test('server capture validates country before calling capture and does not trust browser amount',async()=>{
 const origin='https://nexus-billing-test.netlify.app',gas='https://script.google.com/macros/s/test/exec';
 const env={NEXUS_PAYPAL_RETURN_ORIGIN:origin,NEXUS_PAYPAL_SANDBOX_ENABLED:'true',PAYPAL_SANDBOX_CLIENT_ID:'test',PAYPAL_SANDBOX_CLIENT_SECRET:'secret',NEXUS_PUBLIC_APPS_SCRIPT_URL:gas,NEXUS_PUBLIC_GATEWAY_SECRET:'a'.repeat(64)};
 let captures=0,credits=0,order=structuredClone(approved),owned=true;
 const handler=makeHandler({getEnv:k=>env[k]||'',fetcher:async(url,init)=>{
  if(url===gas){const d=JSON.parse(init.body);if(d.action==='billing_lookup')return Response.json(owned?{ok:true,...record}:{ok:false});if(d.action==='billing_complete'){credits++;assert.equal(d.amount,'3.99');return Response.json({ok:true});}}
  if(url.endsWith('/v1/oauth2/token'))return Response.json({access_token:'test'});
  if(url.endsWith('/capture')){captures++;return Response.json(completed);}
  if(url.endsWith(id))return Response.json(order);
  throw Error('unexpected');
 }});
 const req=()=>new Request(origin+'/billing/capture',{method:'POST',headers:{origin,'content-type':'application/json',cookie:'__Host-nexus_public_session='+'1'.repeat(64)},body:JSON.stringify({id,amount:'0.01'})});
 owned=false;assert.equal((await handler(req())).status,404);owned=true;
 order.payer.address.country_code='US';assert.equal((await handler(req())).status,409);assert.equal(captures,0);
 order=structuredClone(approved);assert.equal((await handler(req())).status,200);assert.equal(captures,1);assert.equal(credits,1);
});
test('ledger records credits once, isolates accounts and revokes package',async()=>{
 const mk=rows=>({getLastRow:()=>rows.length,getRange:(r,c,n,w)=>({getValues:()=>rows.slice(r-1,r-1+n).map(x=>x.slice(c-1,c-1+w)),setValue:v=>rows[r-1][c-1]=v,setValues:v=>v.forEach((x,i)=>x.forEach((z,j)=>rows[r-1+i][c-1+j]=z))}),appendRow:r=>rows.push(r)});
 const sheet=mk([[]]),users=mk([[],['owner','','','','','','','ACTIVE'],['other','','','','','','','ACTIVE']]),sessions=mk([[],['s:'+'a'.repeat(64),'owner',Date.now()+60000],['s:'+'b'.repeat(64),'other',Date.now()+60000]]);
 const ctx=vm.createContext({SpreadsheetApp:{flush(){}}});
 vm.runInContext(await readFile(new URL('../docs/apps-script/Nexus-Billing-Sandbox.gs',import.meta.url),'utf8'),ctx);
 const call=(action,args={})=>ctx.billingAction_({getSheetByName:()=>sheet},users,sessions,{action:'billing_'+action,session:'a'.repeat(64),...args});
 assert.equal(call('reserve',{ref,region:'BR'}).ok,true);assert.equal(call('attach',{ref,id}).ok,true);
 assert.equal(call('lookup',{id,session:'b'.repeat(64)}).ok,false);
 const p={id,capture,region:'BR',currency:'BRL',amount:'3.99'};
 assert.equal(call('complete',{...p,amount:'0.01'}).ok,false);
 assert.equal(call('complete',p).ok,true);assert.equal(call('complete',p).ok,true);
 assert.equal(call('balance').credits,2);assert.equal(call('balance',{session:'b'.repeat(64)}).credits,0);
 assert.equal(call('revoke',{capture}).ok,true);assert.equal(call('balance').credits,0);
 assert.equal(call('complete',p).ok,false);
});
