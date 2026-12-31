import {randomBytes,randomUUID,scrypt as scryptCallback,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
const scrypt=promisify(scryptCallback),opts={N:32768,r:8,p:1,maxmem:64*1024*1024};
const token=()=>randomBytes(32).toString('base64url');
const sha=s=>createHash('sha256').update(s).digest('base64url');
const validPassword=p=>typeof p==='string'&&p.length>=12&&p.length<=128;
export async function hashPassword(p){if(!validPassword(p))throw Error('Invalid password');const salt=randomBytes(16);const derived=await scrypt(p,salt,32,opts);return 'scrypt-v1$'+salt.toString('hex')+'$'+derived.toString('hex');}
const dummy='scrypt-v1$'+'0'.repeat(32)+'$'+'0'.repeat(64);
export async function verifyPassword(p,stored){const ok=typeof stored==='string'&&/^scrypt-v1\$[a-f0-9]{32}\$[a-f0-9]{64}$/.test(stored);const [,salt,key]=(ok?stored:dummy).split('$');const derived=await scrypt(typeof p==='string'&&p.length<=128?p:'invalid',Buffer.from(salt,'hex'),32,opts);return ok&&timingSafeEqual(derived,Buffer.from(key,'hex'));}
const emailOf=e=>typeof e==='string'&&e.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim())?e.trim().toLowerCase():null;
const profile=r=>({id:r[0],name:r[1],email:r[2],verified:r[3]===true,method:r[8]});
const cookie=(name,value,age)=>name+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age;
const cookies=q=>Object.fromEntries((q.headers.cookie||'').split(';').map(s=>s.trim().split('=')).filter(a=>a.length===2));
const json=(r,status,data,extra={})=>{r.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra});r.end(JSON.stringify(data));};
const redirect=(r,location,extra={})=>{r.writeHead(303,{'Location':location,'Cache-Control':'no-store','Referrer-Policy':'no-referrer',...extra});r.end();};
const stamp=()=>new Date().toISOString();
const POLICY='local-v1';
export function createAccountRouter({directory,oauth}={}){
  const sessions=new Map(),states=new Map(),limits=new Map();
  const enabled=Boolean(directory);
  const prune=()=>{const now=Date.now();for(const m of [sessions,states,limits])for(const [k,v] of m)if(v.exp<=now)m.delete(k);};
  const issue=(q,row)=>{const old=cookies(q).nexus_session;if(old)sessions.delete(sha(old));if(sessions.size>=256)sessions.delete(sessions.keys().next().value);const t=token();sessions.set(sha(t),{user:profile(row),exp:Date.now()+12*3600000});return cookie('nexus_session',t,43200);};
  const active=q=>{const t=cookies(q).nexus_session;return t?sessions.get(sha(t)):null;};
  const limited=q=>{const k=q.socket?.remoteAddress||'local',l=limits.get(k)||{n:0,exp:Date.now()+60000};l.n++;limits.set(k,l);return l.n>12;};
  return async(q,r)=>{
    prune();const url=new URL(q.url,'http://localhost'),p=url.pathname;
    if(q.method==='GET'&&p==='/auth/config')return json(r,200,{enabled,googleEnabled:Boolean(oauth)});
    if(q.method==='GET'&&p==='/auth/session')return json(r,200,{user:active(q)?.user||null});
    if(!enabled)return json(r,503,{error:'Ativação de contas pendente'});
    try{
      if(q.method==='GET'&&p==='/auth/google/callback'){
        const t=cookies(q).nexus_oauth,state=t?states.get(sha(t)):null;
        if(t)states.delete(sha(t));let clear=cookie('nexus_oauth','',0);
        if(!oauth||!state||url.searchParams.get('state')!==state.state||!url.searchParams.get('code'))return redirect(r,'/entrar?erro=google',{'Set-Cookie':clear});
        const identity=await oauth.exchange(url.searchParams.get('code'),state);
        const email=emailOf(identity?.email);
        if(!email||identity?.email_verified!==true||typeof identity.sub!=='string'||!identity.sub||identity.sub.length>128)return redirect(r,'/entrar?erro=google',{'Set-Cookie':clear});
        const row=await directory.transact(accounts=>{
          const existing=accounts.find(a=>a.r[11]===identity.sub),sameEmail=accounts.find(a=>String(a.r[2]).toLowerCase()===email);
          // No automatic account linking by email. It requires an authenticated password session.
          const linking=state.linkId&&active(q)?.user.id===state.linkId&&sameEmail?.r[0]===state.linkId&&sameEmail.r[10]&&!sameEmail.r[11];
          if(sameEmail&&sameEmail!==existing&&!linking)return {value:null};
          if(existing&&existing.r[9]!=='Concluído')return {value:null};
          if(!existing&&!state.accepted)return {value:null};
          const match=existing||(linking?sameEmail:null),now=stamp();
          const next=match?Array.from({length:12},(_,i)=>match.r[i]??''):[randomUUID(),String(identity.name||'').slice(0,180),email,true,now,now,POLICY,now,'Google','Concluído','',identity.sub];
          next[2]=email;next[3]=true;next[5]=now;next[11]=identity.sub;next[8]=next[10]?'Google + E-mail':'Google';
          return {row:next,index:match?.index,value:next};
        });
        if(!row)return redirect(r,'/entrar?erro=conta',{'Set-Cookie':clear});
        return redirect(r,'/conta',{'Set-Cookie':[clear,issue(q,row)]});
      }
      if(q.method!=='POST')return json(r,404,{error:'Not found'});
      if(p==='/auth/logout'){const old=cookies(q).nexus_session;if(old)sessions.delete(sha(old));return json(r,200,{ok:true},{'Set-Cookie':cookie('nexus_session','',0)});}
      if(limited(q))return json(r,429,{error:'Muitas tentativas. Aguarde um minuto.'});
      let raw='';for await(const c of q){raw+=c;if(raw.length>4096)return json(r,413,{error:'Dados inválidos'});}
      let body;try{body=JSON.parse(raw||'{}');}catch{return json(r,400,{error:'Dados inválidos'});}
      if(!body||typeof body!=='object'||Array.isArray(body))return json(r,400,{error:'Dados inválidos'});
      if(p==='/auth/google/start'){
        if(!oauth||body.accepted!==true)return json(r,400,{error:'Aceite o cadastro para continuar.'});
        if(states.size>=64)return json(r,429,{error:'Tente novamente.'});
        const t=token(),state={state:token(),nonce:token(),verifier:token(),accepted:true,linkId:active(q)?.user.id,exp:Date.now()+5*60000};
        states.set(sha(t),state);
        return json(r,200,{url:oauth.start(state)},{'Set-Cookie':cookie('nexus_oauth',t,300)});
      }
      const email=emailOf(body.email),password=body.password;
      if(!email||typeof password!=='string'||password.length>128)return json(r,400,{error:'E-mail ou senha inválidos.'});
      if(p==='/auth/signup'){
        if(!validPassword(password)||typeof body.name!=='string'||!body.name.trim()||body.name.length>180||body.accepted!==true)return json(r,400,{error:'Informe nome, senha de 12 caracteres e aceite o cadastro.'});
        const row=await directory.transact(async accounts=>{
          if(accounts.some(a=>String(a.r[2]).toLowerCase()===email))return {value:null};
          const now=stamp(),row=[randomUUID(),body.name.trim(),email,false,now,now,POLICY,now,'E-mail','Concluído',await hashPassword(password),''];
          return {row,value:row};
        });
        if(!row)return json(r,409,{error:'Conta existente. Entre com seu método de cadastro.'});
        return json(r,201,{user:profile(row)},{'Set-Cookie':issue(q,row)});
      }
      if(p==='/auth/login'){
        const row=await directory.transact(async accounts=>{
          const match=accounts.find(a=>String(a.r[2]).toLowerCase()===email),r=match?.r;
          if(!(await verifyPassword(password,r?.[10]))||r?.[9]!=='Concluído')return {value:null};
          const next=Array.from({length:12},(_,i)=>r[i]??'');next[5]=stamp();return {row:next,index:match.index,value:next};
        });
        if(!row)return json(r,401,{error:'E-mail ou senha inválidos.'});
        return json(r,200,{user:profile(row)},{'Set-Cookie':issue(q,row)});
      }
      return json(r,404,{error:'Not found'});
    }catch{
      if(p==='/auth/google/callback')return redirect(r,'/entrar?erro=google',{'Set-Cookie':cookie('nexus_oauth','',0)});
      return json(r,503,{error:'Planilha indisponível. Tente novamente.'});
    }
  };
}
export async function loadAccounts(env=process.env){
  if(env.NEXUS_AUTH_ENABLED!=='true')return createAccountRouter();
  const sheetId=(env.NEXUS_DIRECTORY_SHEET_ID||'').trim(),serviceEmail=(env.NEXUS_DIRECTORY_SERVICE_EMAIL||'').trim();
  if(!/^[\w-]{20,}$/.test(sheetId)||!/@[a-z0-9.-]+\.iam\.gserviceaccount\.com$/i.test(serviceEmail)||!env.GOOGLE_APPLICATION_CREDENTIALS)return createAccountRouter();
  try{
    const [{GoogleAuth,OAuth2Client},{createDirectory}]=await Promise.all([import('google-auth-library'),import('./directory.mjs')]);
    const google=new GoogleAuth({keyFilename:env.GOOGLE_APPLICATION_CREDENTIALS,scopes:['https://www.googleapis.com/auth/spreadsheets','https://www.googleapis.com/auth/drive.metadata.readonly']});
    const api=await google.getClient(),credentials=await google.getCredentials();
    if(credentials.client_email?.toLowerCase()!==serviceEmail.toLowerCase())throw Error('Wrong service identity');
    const directory=createDirectory({request:opts=>api.request({...opts,timeout:15000,retry:false}),sheetId,serviceEmail});
    let oauth;
    const clientId=env.NEXUS_GOOGLE_CLIENT_ID,secret=env.NEXUS_GOOGLE_CLIENT_SECRET,redirectUri='http://127.0.0.1:8787/auth/google/callback';
    if(clientId&&secret){
      const client=new OAuth2Client(clientId,secret,redirectUri);
      oauth={start:state=>client.generateAuthUrl({scope:['openid','email','profile'],access_type:'online',prompt:'select_account',state:state.state,nonce:state.nonce,code_challenge:sha(state.verifier),code_challenge_method:'S256'}),
        exchange:async(code,state)=>{const {tokens}=await client.getToken({code,codeVerifier:state.verifier,redirect_uri:redirectUri});if(!tokens.id_token)throw Error('Missing identity');const ticket=await client.verifyIdToken({idToken:tokens.id_token,audience:clientId});const payload=ticket.getPayload();if(payload?.nonce!==state.nonce)throw Error('Nonce mismatch');return payload;}};
    }
    return createAccountRouter({directory,oauth});
  }catch{console.warn('Nexus accounts disabled. Check Google service credential.');return createAccountRouter();}
}
