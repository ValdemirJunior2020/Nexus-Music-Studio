import {randomBytes,scrypt,timingSafeEqual,createHash,createHmac} from 'node:crypto';
import {promisify} from 'node:util';
const derive=promisify(scrypt);
const COOKIE='__Host-nexus_public_session';
const ttl=21600;
const sha=x=>createHash('sha256').update(x).digest('hex');
const json=(body,status=200,headers={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...headers}});
const failure=(error,status)=>json({error},status);
const options={N:32768,r:8,p:3,maxmem:64*1024*1024};
async function passwordHash(password,salt){return (await derive(password,salt,32,options)).toString('hex');}
const validEmail=x=>typeof x==='string'&&x.length<=254&&/^[a-z0-9][a-z0-9._+%-]*@[a-z0-9.-]+\.[a-z]{2,}$/i.test(x);
export function normalizePhone(value){
  if(typeof value!=='string'||value.length>32||!/^\+[0-9 ()-]+$/.test(value.trim()))return null;
  const phone=value.trim().replace(/[ ()-]/g,'');
  return /^\+[1-9][0-9]{7,14}$/.test(phone)?phone:null;
}
function tokenCookie(token,age=ttl){return COOKIE+'='+token+'; Path=/; Max-Age='+age+'; HttpOnly; Secure; SameSite=Lax';}
function getToken(req){return (req.headers.get('cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||'';}
function env(key){return globalThis.Netlify?.env?.get(key)||process.env[key]||'';}
function settings(){
  const url=env('NEXUS_PUBLIC_APPS_SCRIPT_URL'),secret=env('NEXUS_PUBLIC_GATEWAY_SECRET');
  return {url,secret,enabled:env('NEXUS_PUBLIC_AUTH_ENABLED')==='true'&&/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)&&secret.length>=48};
}
async function call(conf,action,data={}){
  const res=await fetch(conf.url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,gateway:conf.secret,...data}),redirect:'follow',signal:AbortSignal.timeout(12000)});
  if(!res.ok)throw Error('upstream');
  let out;try{out=await res.json();}catch{throw Error('upstream');}
  if(!out||typeof out.ok!=='boolean')throw Error('upstream');
  return out;
}
export const config={path:'/auth/:route'};
export default async function handler(req,context={}){
  const route=new URL(req.url).pathname.split('/').at(-1),conf=settings();
  if(route==='config'&&req.method==='GET')return json({enabled:conf.enabled,googleEnabled:false});
  if(route==='session'&&req.method==='GET'&&!conf.enabled)return json({user:null});
  if(!conf.enabled)return failure('Contas online ainda não estão disponíveis.',503);
  if(route!=='session'&&req.method!=='POST')return failure('Método não permitido.',405);
  if(req.method==='POST'&&(req.headers.get('origin')!==new URL(req.url).origin||!(req.headers.get('content-type')||'').startsWith('application/json')))return failure('Solicitação inválida.',403);
  const token=getToken(req);
  try{
    if(route==='session'||route==='logout'){
      if(route==='session'&&req.method!=='GET')return failure('Método não permitido.',405);
      let result={ok:false};
      if(/^[a-f0-9]{64}$/.test(token))result=await call(conf,route==='session'?'session':'logout',{session:sha(token)});
      if(route==='logout')return json({success:true},200,{'Set-Cookie':tokenCookie('',0)});
      return json({user:result.ok?result.user:null});
    }
    if(!['signup','login'].includes(route))return failure('Rota indisponível.',404);
    const bytes=await req.arrayBuffer();if(bytes.byteLength>4096)return failure('Solicitação muito grande.',413);
    let b;try{b=JSON.parse(new TextDecoder().decode(bytes));}catch{return failure('Solicitação inválida.',400);}
    if(!b||typeof b!=='object')return failure('Solicitação inválida.',400);
    const email=typeof b.email==='string'?b.email.trim().toLowerCase():'',password=b.password;
    if(!validEmail(email)||typeof password!=='string'||password.length<12||password.length>128)return failure('E-mail ou senha inválidos. Use pelo menos 12 caracteres.',400);
    const ip=createHmac('sha256',conf.secret).update(context.ip||'unknown').digest('hex');
    const session=randomBytes(32).toString('hex'),sessionHash=sha(session);
    const permit=await call(conf,'permit',{email,ip,kind:route});
    if(!permit.ok)return failure('Muitas tentativas. Aguarde alguns minutos.',429);
    let result;
    if(route==='signup'){
      const name=typeof b.name==='string'?b.name.trim():'',phone=normalizePhone(b.phone);
      if(!phone)return failure('Informe o telefone com código do país, por exemplo +55 ou +1.',400);
      if(!name||name.length>180||/[\x00-\x1f]/.test(name)||b.accepted!==true)return failure('Informe o nome e aceite o cadastro.',400);
      const salt=randomBytes(32).toString('hex'),hash=await passwordHash(password,salt);
      result=await call(conf,'register',{name,email,phone,salt,hash,session:sessionHash});
      if(!result.ok)return failure('Não foi possível criar a conta com esses dados.',409);
    }else{
      const u=permit.user;
      const valid=u&&/^[a-f0-9]{64}$/.test(u.salt)&&/^[a-f0-9]{64}$/.test(u.hash);
      const calculated=await passwordHash(password,valid?u.salt:'0'.repeat(64));
      if(!valid||!timingSafeEqual(Buffer.from(calculated,'hex'),Buffer.from(u.hash,'hex')))return failure('E-mail ou senha incorretos.',401);
      result=await call(conf,'login',{id:u.id,session:sessionHash});
      if(!result.ok)return failure('E-mail ou senha incorretos.',401);
    }
    return json({user:result.user},200,{'Set-Cookie':tokenCookie(session)});
  }catch{return failure('Serviço de contas temporariamente indisponível.',503);}
}
