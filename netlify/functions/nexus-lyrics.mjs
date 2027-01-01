import {createHash,timingSafeEqual} from 'node:crypto';
const env=k=>globalThis.Netlify?.env?.get(k)||process.env[k]||'';
const sha=s=>createHash('sha256').update(s).digest('hex');
const equal=(a,b)=>a.length===b.length&&timingSafeEqual(Buffer.from(sha(a),'hex'),Buffer.from(sha(b),'hex'));
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const idOK=x=>typeof x==='string'&&/^[0-9a-f-]{36}$/.test(x);
export function lyricSpec(d){
 const clean=(v,n)=>typeof v==='string'&&v.trim().length<=n?v.trim():null;
 const title=clean(d?.title,120),genre=clean(d?.genre,80),description=clean(d?.description,1500),idea=clean(d?.idea??'',1500),language=d?.language;
 return title&&genre&&description&&idea!==null&&['Português (BR)','English','Español'].includes(language)?{title,genre,description,idea,language}:null;
}
export const config={path:'/lyrics/:route'};
export default async function handler(req){
 const u=new URL(req.url),route=u.pathname.split('/').at(-1),gas=env('NEXUS_PUBLIC_APPS_SCRIPT_URL'),gateway=env('NEXUS_PUBLIC_GATEWAY_SECRET'),worker=env('NEXUS_WORKER_KEY');
 const enabled=env('NEXUS_SANDBOX_PAYWALL')==='true'&&env('NEXUS_PAYPAL_SANDBOX_ENABLED')==='true'&&env('NEXUS_PUBLIC_AUTH_ENABLED')==='true'&&env('NEXUS_PUBLIC_GENERATION_ENABLED')==='true'&&u.origin===env('NEXUS_PAYPAL_RETURN_ORIGIN')&&u.origin!=='https://nexus-music-studio.netlify.app'&&/^https:\/\/[a-z0-9-]+\.netlify\.app$/.test(u.origin)&&/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(gas)&&gateway.length>=48&&worker.length>=48;
 if(!enabled)return json({online:false,error:'Letras com IA indisponíveis.'},route==='status'?200:503);
 const send=async(action,data)=>{const r=await fetch(gas,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'queue_lyrics_'+action,gateway,paywall:true,...data}),signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('upstream');return r.json();};
 try{
  if(['claim','finish','fail'].includes(route)){
   if(req.method!=='POST'||!equal(req.headers.get('authorization')||'','Bearer '+worker))return json({ok:false},401);
   const raw=await req.text();if(raw.length>6500)return json({ok:false},413);const d=JSON.parse(raw);
   if(route!=='claim'&&(!idOK(d.id)||!idOK(d.lease)))return json({ok:false},400);
   if(route==='finish'&&(typeof d.lyrics!=='string'||d.lyrics.length>3500))return json({ok:false},400);
   const v=await send(route,route==='claim'?{ready:d.ready===true}:{id:d.id,lease:d.lease,...(route==='finish'?{lyrics:d.lyrics}:{})});return json(v,v.ok?200:503);
  }
  if(!['status','submit'].includes(route))return json({error:'Rota inválida.'},404);
  const token=(req.headers.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('__Host-nexus_public_session='))?.slice('__Host-nexus_public_session='.length)||'';
  if(!/^[a-f0-9]{64}$/.test(token))return json({online:false,error:'Entre na sua conta.'},401);
  const admission={session:sha(token),testEmail:env('NEXUS_PRODUCTION_TEST_EMAIL').trim().toLowerCase(),open:env('NEXUS_PUBLIC_GENERATION_OPEN')==='true'};
  if(route==='status'){
   if(req.method!=='GET')return json({error:'Método inválido.'},405);
   const id=u.searchParams.get('id');if(id&&!idOK(id))return json({error:'Pedido inválido.'},400);
   const v=await send(route,{...admission,id});return v.ok?json(v):json({online:false,error:'Letras com IA indisponíveis.'},503);
  }
  if(req.method!=='POST'||req.headers.get('origin')!==u.origin||!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'Solicitação inválida.'},403);
  const raw=await req.text();if(raw.length>6500)return json({error:'Texto muito longo.'},413);
  const job=lyricSpec(JSON.parse(raw));if(!job)return json({error:'Preencha título, gênero e descrição musical.'},400);
  const v=await send(route,{...admission,job});return v.ok?json(v,202):json({error:v.code==='limit'?'Limite diário de letras atingido.':v.code==='busy'?'Já há uma letra em andamento.':'Letras com IA temporariamente indisponíveis.'},409);
 }catch{return json({online:false,error:'Letras com IA temporariamente indisponíveis.'},503);}
}
