import {createHash,timingSafeEqual} from 'node:crypto';
const env=k=>globalThis.Netlify?.env?.get(k)||process.env[k]||'';
const sha=s=>createHash('sha256').update(s).digest('hex');
const json=(b,status=200)=>Response.json(b,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const equal=(a,b)=>a.length===b.length&&timingSafeEqual(Buffer.from(sha(a),'hex'),Buffer.from(sha(b),'hex'));
const idOK=s=>typeof s==='string'&&/^[0-9a-f-]{36}$/.test(s);
const MAX_AUDIO=3*1024*1024;
export function spec(d){
 const clean=(v,n)=>typeof v==='string'&&v.trim().length<=n?v.trim():'';
 const title=clean(d?.title,120),genre=clean(d?.genre,80),description=clean(d?.description,1500),lyrics=clean(d?.lyrics,3500),voice=d?.voice,language=d?.language,bpm=d?.bpm===''?null:Number(d?.bpm);
 if(!title||!genre||!description||!['Masculina','Feminina','Dueto','Coral','Instrumental'].includes(voice)||!['Português (BR)','English','Español'].includes(language)||(voice!=='Instrumental'&&!lyrics)||(bpm!==null&&(!Number.isInteger(bpm)||bpm<40||bpm>220)))return null;
 return {title,genre,description,lyrics:voice==='Instrumental'?'':lyrics,voice,language,bpm};
}
export const config={path:'/production/:route'};
export default async function handler(req){
 const route=new URL(req.url).pathname.split('/').at(-1),secret=env('NEXUS_PUBLIC_GATEWAY_SECRET'),url=env('NEXUS_PUBLIC_APPS_SCRIPT_URL'),worker=env('NEXUS_WORKER_KEY');
 const configured=env('NEXUS_PUBLIC_GENERATION_ENABLED')==='true'&&env('NEXUS_PUBLIC_AUTH_ENABLED')==='true'&&secret.length>=48&&worker.length>=48&&/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url);
 if(!configured)return route==='status'?json({online:false,jobs:[]}):json({error:'Produção temporariamente indisponível.'},503);
 const send=async(action,data={})=>{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,gateway:secret,...data}),signal:AbortSignal.timeout(20000),redirect:'follow'});if(!r.ok)throw Error('upstream');const v=await r.json();if(typeof v.ok!=='boolean')throw Error('upstream');return v;};
 try{
  if(['claim','heartbeat','finish','fail'].includes(route)){
   if(req.method!=='POST'||!equal(req.headers.get('authorization')||'',`Bearer ${worker}`))return json({error:'Não autorizado.'},401);
   const raw=await req.text();if(raw.length>4*1024*1024+2048)return json({error:'Arquivo grande demais.'},413);const d=JSON.parse(raw||'{}');
   if(route==='claim'||route==='heartbeat'){const v=await send('queue_'+route,{ready:d.ready===true});return json(v,v.ok?200:503);}
   if(!idOK(d.id)||!idOK(d.lease))return json({error:'Pedido inválido.'},400);
   if(route==='finish'&&(typeof d.audio!=='string'||d.audio.length>Math.ceil(MAX_AUDIO/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(d.audio)))return json({error:'Áudio inválido.'},400);
   const v=await send('queue_'+route,{id:d.id,lease:d.lease,...(route==='finish'?{audio:d.audio}:{})});return json({ok:v.ok},v.ok?200:409);
  }
  if(!['status','submit','audio'].includes(route))return json({error:'Rota inválida.'},404);
  if(route==='submit'&&(req.method!=='POST'||req.headers.get('origin')!==new URL(req.url).origin||!(req.headers.get('content-type')||'').startsWith('application/json')))return json({error:'Solicitação inválida.'},403);
  if(route!=='submit'&&req.method!=='GET')return json({error:'Método inválido.'},405);
  const token=(req.headers.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('__Host-nexus_public_session='))?.split('=')[1]||'';
  if(!/^[a-f0-9]{64}$/.test(token))return route==='status'?json({online:false,jobs:[]}):json({error:'Entre na sua conta.'},401);
  const session=sha(token),testEmail=env('NEXUS_PRODUCTION_TEST_EMAIL').trim().toLowerCase(),open=env('NEXUS_PUBLIC_GENERATION_OPEN')==='true';
  const admission={testEmail,open};
  if(route==='submit'){
   const raw=await req.text();if(raw.length>12000)return json({error:'Texto muito longo.'},413);
   const job=spec(JSON.parse(raw));if(!job)return json({error:'Revise os campos. Descrição até 1.500 caracteres e letra até 3.500.'},400);
   const v=await send('queue_submit',{session,job,...admission});return v.ok?json({job:v.job},202):json({error:v.code==='limit'?'Limite de produção atingido. Tente amanhã.':['offline','closed'].includes(v.code)?'Produção temporariamente indisponível.':v.code==='auth'?'Entre na sua conta.':'Fila ocupada. Tente novamente mais tarde.'},v.code==='auth'?401:409);
  }
  if(route==='status'){const v=await send('queue_status',{session,...admission});return v.ok?json({online:v.online,jobs:v.jobs,estimate:v.estimate}):json({online:false,jobs:[]},401);}
  const id=new URL(req.url).searchParams.get('id');if(!idOK(id))return json({error:'Música não encontrada.'},404);
  const v=await send('queue_audio',{session,id});if(!v.ok||typeof v.audio!=='string')return json({error:'Música não encontrada.'},404);
  const bytes=Buffer.from(v.audio,'base64');if(!bytes.length||bytes.length>MAX_AUDIO)return json({error:'Áudio indisponível.'},503);
  return new Response(bytes,{headers:{'Content-Type':'audio/mpeg','Cache-Control':'private, no-store','Content-Disposition':'attachment; filename="nexus-'+id+'.mp3"','X-Content-Type-Options':'nosniff'}});
 }catch{return json({error:'Produção temporariamente indisponível.'},503);}
}
