import {randomBytes,createHash} from 'node:crypto';
const sha=value=>createHash('sha256').update(value).digest('base64url');
const random=()=>randomBytes(32).toString('base64url');
const cookie=(value,age)=>'nexus_session='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age;
const cookies=q=>Object.fromEntries((q.headers.cookie||'').split(';').map(s=>s.trim().split('=')).filter(a=>a.length===2));
const json=(r,status,data,extra={})=>{r.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra});r.end(JSON.stringify(data));};
const emailOf=e=>typeof e==='string'&&e.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim())&&!/^[=+\-@]/.test(e.trim())?e.trim().toLowerCase():null;
const validEndpoint=s=>{try{const u=new URL(s);return u.origin==='https://script.google.com'&&/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u.pathname)&&!u.search&&!u.hash&&!u.username&&!u.password;}catch{return false;}};
const validToken=t=>typeof t==='string'&&/^(?:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}){2}$/i.test(t);
const profile=u=>u&&typeof u.id==='string'&&u.id.length>0&&u.id.length<=128&&typeof u.name==='string'&&u.name.length<=180&&emailOf(u.email)&&(!u.status||u.status==='ACTIVE')?{id:u.id,name:u.name,email:emailOf(u.email),verified:false,method:'E-mail'}:null;

export function createAppsScriptClient(endpoint,{fetchImpl=fetch}={}){
  if(!validEndpoint(endpoint))throw Error('Invalid Apps Script deployment URL');
  async function readResponse(response){
    if(!response.ok||!response.headers.get('content-type')?.toLowerCase().includes('application/json'))throw Error('Apps Script unavailable');
    const reader=response.body?.getReader();if(!reader)throw Error('Empty response');
    const chunks=[];let total=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>32768){await reader.cancel();throw Error('Response too large');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
    const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!data||typeof data.success!=='boolean')throw Error('Invalid response');return data;
  }
  return async(action,fields={})=>{
    const signal=AbortSignal.timeout(20000);
    let response=await fetchImpl(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({action,...fields}),redirect:'manual',signal});
    // ContentService redirects the reply to Googleusercontent. Never resend credentials to the redirect.
    if([302,303].includes(response.status)){
      const target=new URL(response.headers.get('location')||'',endpoint);
      if(target.origin!=='https://script.googleusercontent.com'||target.pathname!=='/macros/echo'||target.username||target.password)throw Error('Unexpected Apps Script redirect');
      await response.body?.cancel();
      response=await fetchImpl(target.href,{method:'GET',headers:{'Accept':'application/json'},redirect:'error',signal});
    }
    return readResponse(response);
  };
}
export function createAccountRouter({api}={}){
  const sessions=new Map(),limits=new Map();
  const enabled=Boolean(api);
  let inFlight=0;
  const prune=()=>{const now=Date.now();for(const m of [sessions,limits])for(const [k,v] of m)if(v.exp<=now)m.delete(k);};
  const active=q=>{const value=cookies(q).nexus_session;return value?sessions.get(sha(value)):null;};
  const drop=q=>{const value=cookies(q).nexus_session;if(value)sessions.delete(sha(value));};
  const issue=(q,user,remoteToken)=>{drop(q);if(sessions.size>=256)sessions.delete(sessions.keys().next().value);const t=random();sessions.set(sha(t),{user,remoteToken,exp:Date.now()+21600000});return cookie(t,21600);};
  const limited=q=>{const k=q.socket?.remoteAddress||'local',l=limits.get(k)||{n:0,exp:Date.now()+60000};l.n++;limits.set(k,l);return l.n>12;};
  const invoke=async(action,fields)=>{if(inFlight>=4)throw Error('Busy');inFlight++;try{return await api(action,fields);}finally{inFlight--;}};
  return async(q,r)=>{
    prune();const p=new URL(q.url,'http://localhost').pathname;
    if(q.method==='GET'&&p==='/auth/config')return json(r,200,{enabled,googleEnabled:false});
    if(q.method==='GET'&&p==='/auth/session'){
      const session=active(q);if(!session)return json(r,200,{user:null});
      try{const result=await invoke('validate',{token:session.remoteToken});const user=result.success?profile(result.user):null;
        if(!user||user.id!==session.user.id){drop(q);return json(r,200,{user:null},{'Set-Cookie':cookie('',0)});}
        return json(r,200,{user});
      }catch{return json(r,503,{error:'Serviço de contas indisponível. Tente novamente.'});}
    }
    if(!enabled)return json(r,503,{error:'Ativação de contas pendente'});
    if(q.method!=='POST')return json(r,404,{error:'Não encontrado.'});
    if(p==='/auth/logout'){
      const session=active(q);drop(q);
      if(session){try{await invoke('logout',{token:session.remoteToken});}catch{/* local session remains revoked */}}
      return json(r,200,{ok:true},{'Set-Cookie':cookie('',0)});
    }
    if(!['/auth/signup','/auth/login'].includes(p))return json(r,404,{error:'Não encontrado.'});
    if(limited(q))return json(r,429,{error:'Muitas tentativas. Aguarde um minuto.'});
    try{
      let raw='';for await(const c of q){raw+=c;if(raw.length>4096)return json(r,413,{error:'Dados inválidos.'});}
      let body;try{body=JSON.parse(raw||'{}');}catch{return json(r,400,{error:'Dados inválidos.'});}
      const email=emailOf(body?.email),password=body?.password,signup=p==='/auth/signup';
      if(!email||typeof password!=='string'||!password||password.length>128)return json(r,400,{error:'E-mail ou senha inválidos.'});
      if(signup&&(password.length<12||typeof body.name!=='string'||!body.name.trim()||body.name.length>180||body.accepted!==true))return json(r,400,{error:'Informe nome, senha de pelo menos 12 caracteres e aceite o cadastro.'});
      const result=await invoke(signup?'register':'login',{email,password,...(signup?{name:body.name.trim(),accepted:true}:{})});
      if(!result.success){
        if(/too many attempts/i.test(String(result.message)))return json(r,429,{error:'Muitas tentativas. Aguarde 15 minutos.'});
        if(/unable to process/i.test(String(result.message)))return json(r,503,{error:'Serviço de contas indisponível. Tente novamente.'});
        return json(r,signup?409:401,{error:signup?'Não foi possível criar esta conta. Verifique os dados ou tente entrar.':'E-mail ou senha inválidos.'});
      }
      const user=profile(result.user);
      if(!user||user.email!==email||!validToken(result.token))return json(r,502,{error:'Resposta de cadastro inválida. Tente entrar novamente.'});
      return json(r,signup?201:200,{user},{'Set-Cookie':issue(q,user,result.token)});
    }catch{return json(r,503,{error:'Serviço de contas indisponível. Tente novamente.'});}
  };
}
export async function loadAccounts(env=process.env){
  if(env.NEXUS_AUTH_ENABLED!=='true'||!validEndpoint(env.NEXUS_APPS_SCRIPT_URL||''))return createAccountRouter();
  return createAccountRouter({api:createAppsScriptClient(env.NEXUS_APPS_SCRIPT_URL)});
}
