import {createHash,randomUUID} from 'node:crypto';
const API='https://api-m.sandbox.paypal.com';
const sha=v=>createHash('sha256').update(v).digest('hex');
export const plans=Object.freeze({US:{currency_code:'USD',value:'9.99',credits:3},BR:{currency_code:'BRL',value:'3.99',credits:2}});
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const orderOK=v=>typeof v==='string'&&/^[A-Z0-9]{10,32}$/.test(v);
const country=o=>o.payment_source?.paypal?.address?.country_code||o.payer?.address?.country_code;
const sameAmount=(a,b)=>a?.currency_code===b.currency_code&&a?.value===b.value;
export function verifyOrder(o,record,completed=false){
 const units=o.purchase_units;
 if(o.id!==record.id||!Array.isArray(units)||units.length!==1||!Object.hasOwn(plans,record.region))return false;
 const unit=units[0],p=plans[record.region];
 if(unit.custom_id!==record.ref||!sameAmount(unit.amount,p)||country(o)!==record.region)return false;
 if(!completed)return o.status==='APPROVED';
 const captures=unit.payments?.captures;
 return o.status==='COMPLETED'&&captures?.length===1&&captures[0].status==='COMPLETED'&&orderOK(captures[0].id)&&sameAmount(captures[0].amount,p);
}
export const config={path:'/billing/:route'};
export function makeHandler({getEnv=k=>globalThis.Netlify?.env?.get(k)||process.env[k]||'',fetcher=fetch}={}){
 return async req=>{
  const url=new URL(req.url),route=url.pathname.split('/').at(-1),origin=getEnv('NEXUS_PAYPAL_RETURN_ORIGIN'),client=getEnv('PAYPAL_SANDBOX_CLIENT_ID'),secret=getEnv('PAYPAL_SANDBOX_CLIENT_SECRET'),gas=getEnv('NEXUS_PUBLIC_APPS_SCRIPT_URL'),gateway=getEnv('NEXUS_PUBLIC_GATEWAY_SECRET');
  // Explicitly reject the existing public site; sandbox must use a separate host.
  const configured=getEnv('NEXUS_PAYPAL_SANDBOX_ENABLED')==='true'&&/^https:\/\/[a-z0-9-]+\.netlify\.app$/.test(origin)&&origin!=='https://nexus-music-studio.netlify.app'&&origin===url.origin&&client&&secret&&gateway.length>=48&&/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(gas);
  if(!configured)return json({enabled:false,error:'Checkout de teste indisponível.'},route==='status'?200:503);
  const sessionToken=(req.headers.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('__Host-nexus_public_session='))?.slice('__Host-nexus_public_session='.length)||'';
  const session=/^[a-f0-9]{64}$/.test(sessionToken)?sha(sessionToken):'';
  const send=async(action,data={})=>{const r=await fetcher(gas,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'billing_'+action,gateway,session,...data}),signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('ledger');return r.json();};
  let token;
  const paypal=async(path,method='GET',body,idempotency)=>{
   if(!token){const r=await fetcher(API+'/v1/oauth2/token',{method:'POST',headers:{Authorization:'Basic '+Buffer.from(client+':'+secret).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('oauth');token=(await r.json()).access_token;if(!token)throw Error('oauth');}
   const r=await fetcher(API+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Prefer:'return=representation',...(idempotency?{'PayPal-Request-Id':idempotency}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
   if(!r.ok)throw Error('paypal');return r.json();
  };
  try{
   if(route==='webhook'){
    if(req.method!=='POST'||!getEnv('PAYPAL_SANDBOX_WEBHOOK_ID'))return json({ok:false},403);
    const raw=await req.text();if(raw.length>64000)return json({ok:false},413);
    const event=JSON.parse(raw),headers={auth_algo:'paypal-auth-algo',cert_url:'paypal-cert-url',transmission_id:'paypal-transmission-id',transmission_sig:'paypal-transmission-sig',transmission_time:'paypal-transmission-time'};
    const fields=Object.fromEntries(Object.entries(headers).map(([k,h])=>[k,req.headers.get(h)]));
    if(Object.values(fields).some(v=>!v))return json({ok:false},403);
    const check=await paypal('/v1/notifications/verify-webhook-signature','POST',{...fields,webhook_id:getEnv('PAYPAL_SANDBOX_WEBHOOK_ID'),webhook_event:event});
    if(check.verification_status!=='SUCCESS')return json({ok:false},403);
    if(['PAYMENT.CAPTURE.REFUNDED','PAYMENT.CAPTURE.REVERSED'].includes(event.event_type)){
     const r=event.resource||{},capture=r.supplementary_data?.related_ids?.capture_id||(event.event_type==='PAYMENT.CAPTURE.REVERSED'?r.id:null),order=r.supplementary_data?.related_ids?.order_id;
     // Refund events may provide only the refund ID and an upstream capture link.
     const linked=(r.links||[]).find(l=>l.rel==='up'&&typeof l.href==='string'&&/^https:\/\/api-m\.sandbox\.paypal\.com\/v2\/payments\/captures\/[A-Z0-9]+$/.test(l.href))?.href.split('/').at(-1);
     if(!orderOK(capture||linked)&&!orderOK(order))return json({ok:false},503);
     const v=await send('revoke',{capture:capture||linked||'',id:order||''});if(!v.ok)return json({ok:false},503);
    }
    return json({ok:true});
   }
   if(!session)return json({enabled:true,error:'Entre na sua conta.'},401);
   if(route==='status'&&req.method==='GET'){const v=await send('balance');return v.ok?json({enabled:true,credits:v.credits,plans}):json({enabled:true,error:'Entre na sua conta.'},401);}
   if(!['create','capture'].includes(route)||req.method!=='POST'||req.headers.get('origin')!==origin||!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'Solicitação inválida.'},403);
   const raw=await req.text();if(raw.length>1024)return json({error:'Solicitação inválida.'},413);
   const d=JSON.parse(raw);
   if(route==='create'){
    if(!Object.hasOwn(plans,d.region))return json({error:'Escolha uma região.'},400);
    const ref=randomUUID(),reserved=await send('reserve',{ref,region:d.region});
    if(!reserved.ok)return json({error:'Não foi possível iniciar o checkout.'},409);
    const order=await paypal('/v2/checkout/orders','POST',{intent:'CAPTURE',purchase_units:[{custom_id:ref,description:'Nexus Music Studio - '+plans[d.region].credits+' créditos de teste',amount:{currency_code:plans[d.region].currency_code,value:plans[d.region].value}}],payment_source:{paypal:{experience_context:{shipping_preference:'NO_SHIPPING',user_action:'PAY_NOW',return_url:origin+'/creditos?paypal=return',cancel_url:origin+'/creditos?paypal=cancel'}}}},ref);
    const approval=order.links?.find(l=>['approve','payer-action'].includes(l.rel))?.href;
    if(!orderOK(order.id)||!approval||new URL(approval).origin!=='https://www.sandbox.paypal.com')throw Error('approval');
    if(!(await send('attach',{ref,id:order.id})).ok)throw Error('ledger');
    return json({approval});
   }
   if(!orderOK(d.id))return json({error:'Pedido inválido.'},400);
   const record=await send('lookup',{id:d.id});if(!record.ok)return json({error:'Pedido não encontrado.'},404);
   if(record.status==='PAID')return json({ok:true});
   if(record.status==='REVOKED')return json({error:'Pagamento em revisão.'},409);
   let order=await paypal('/v2/checkout/orders/'+d.id);
   if(order.status!=='COMPLETED'){
    if(!verifyOrder(order,record))return json({error:'A região da conta PayPal não corresponde ao preço selecionado, ou o pagamento não foi aprovado.'},409);
    try{order=await paypal('/v2/checkout/orders/'+d.id+'/capture','POST',{},record.ref+'-c');}
    catch{order=await paypal('/v2/checkout/orders/'+d.id);}
   }
   // Fetch full representation if capture response omitted order details.
   if(!verifyOrder(order,record,true))order=await paypal('/v2/checkout/orders/'+d.id);
   if(!verifyOrder(order,record,true))return json({error:'Pagamento ainda não confirmado.'},409);
   const cap=order.purchase_units[0].payments.captures[0];
   const result=await send('complete',{id:d.id,capture:cap.id,region:record.region,amount:cap.amount.value,currency:cap.amount.currency_code});
   return result.ok?json({ok:true}):json({error:'Pagamento em verificação. Tente confirmar novamente.'},503);
  }catch{return json({error:'Checkout temporariamente indisponível. Tente novamente.'},503);}
 };
}
export default makeHandler();
