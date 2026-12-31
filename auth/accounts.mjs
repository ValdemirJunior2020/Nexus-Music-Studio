const json=(r,s,d)=>{r.writeHead(s,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});r.end(JSON.stringify(d));};
const validHttps=s=>{try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}};
export function verifiedProfile(user){
  if(!user||user.is_anonymous||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user.id)||!user.email_confirmed_at||typeof user.email!=='string'||!user.email.includes('@')||user.email.length>320)return null;
  const providers=(user.identities||[]).map(i=>i.provider);
  if(!providers.some(p=>p==='email'||p==='google'))return null;
  const method=providers.includes('google')?(providers.includes('email')?'Google + E-mail':'Google'):'E-mail';
  const name=String(user.user_metadata?.full_name||user.user_metadata?.name||'').trim().slice(0,180);
  return {id:user.id,name,email:user.email,method};
}
export function createAccountRouter({config={enabled:false},verify,directory}={}){
  return async(q,r)=>{
    const p=new URL(q.url,'http://localhost').pathname;
    if(q.method==='GET'&&p==='/auth/config')return json(r,200,config);
    if(q.method!=='POST'||p!=='/auth/directory')return json(r,404,{error:'Not found'});
    if(!config.enabled||!verify||!directory)return json(r,503,{error:'Account service not configured'});
    const auth=q.headers.authorization||'';
    if(!/^Bearer [A-Za-z0-9._~-]{20,8192}$/.test(auth))return json(r,401,{error:'Authentication required'});
    try{
      let raw='';for await(const c of q){raw+=c;if(raw.length>1024)return json(r,413,{error:'Request too large'});}
      let body;try{body=JSON.parse(raw||'{}');}catch{return json(r,400,{error:'Invalid request'});}
      if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>k!=='acceptedVersion')||(body.acceptedVersion!==undefined&&body.acceptedVersion!==config.policyVersion))return json(r,400,{error:'Invalid policy acceptance'});
      const user=verifiedProfile(await verify(auth.slice(7)));
      if(!user)return json(r,401,{error:'Verified email required'});
      const result=await directory.sync(user,config.policyVersion,body.acceptedVersion===config.policyVersion);
      return json(r,200,result);
    }catch{return json(r,503,{error:'Registration directory unavailable'});}
  };
}
export async function loadAccounts(env=process.env){
  const url=(env.NEXUS_SUPABASE_URL||'').trim().replace(/\/$/,'');
  const key=(env.NEXUS_SUPABASE_PUBLISHABLE_KEY||'').trim();
  const termsUrl=(env.NEXUS_TERMS_URL||'').trim(),privacyUrl=(env.NEXUS_PRIVACY_URL||'').trim(),policyVersion=(env.NEXUS_POLICY_VERSION||'').trim();
  const sheetId=(env.NEXUS_DIRECTORY_SHEET_ID||'').trim(),serviceEmail=(env.NEXUS_DIRECTORY_SERVICE_EMAIL||'').trim();
  if(env.NEXUS_AUTH_ENABLED!=='true')return createAccountRouter();
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)||
    !validHttps(termsUrl)||!validHttps(privacyUrl)||!policyVersion||policyVersion.length>100||
    !/^[\w-]{20,}$/.test(sheetId)||!/@[a-z0-9.-]+\.iam\.gserviceaccount\.com$/i.test(serviceEmail)||!env.GOOGLE_APPLICATION_CREDENTIALS){
    console.warn('Nexus accounts disabled: missing or invalid configuration.');return createAccountRouter();
  }
  try{
    const [{createClient},{GoogleAuth},{createDirectory}]=await Promise.all([import('@supabase/supabase-js'),import('google-auth-library'),import('./directory.mjs')]);
    const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
    const google=new GoogleAuth({keyFilename:env.GOOGLE_APPLICATION_CREDENTIALS,scopes:['https://www.googleapis.com/auth/spreadsheets','https://www.googleapis.com/auth/drive.metadata.readonly']});
    const api=await google.getClient();
    const credentials=await google.getCredentials();
    if(credentials.client_email?.toLowerCase()!==serviceEmail.toLowerCase())throw Error('Wrong service identity');
    const directory=createDirectory({request:opts=>api.request({...opts,timeout:15000,retry:false}),sheetId,serviceEmail});
    const verify=async token=>{const {data,error}=await client.auth.getUser(token);return error?null:data.user;};
    return createAccountRouter({config:{enabled:true,url,key,termsUrl,privacyUrl,policyVersion,googleEnabled:env.NEXUS_GOOGLE_LOGIN==='true'},verify,directory});
  }catch{console.warn('Nexus accounts disabled: authentication dependencies or credentials unavailable.');return createAccountRouter();}
}
