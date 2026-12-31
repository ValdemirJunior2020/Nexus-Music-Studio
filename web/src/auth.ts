import type {SupabaseClient} from '@supabase/supabase-js';
export type AuthConfig={enabled:boolean,url?:string,key?:string,termsUrl?:string,privacyUrl?:string,policyVersion?:string,googleEnabled?:boolean};
export async function getAuth():Promise<{config:AuthConfig,client:SupabaseClient|null}>{
  const r=await fetch('/auth/config',{cache:'no-store'});
  if(!r.ok)throw Error('Unavailable');
  const config:AuthConfig=await r.json();
  if(!config.enabled||!config.url||!config.key?.startsWith('sb_publishable_')||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config.url))return {config:{enabled:false},client:null};
  const {createClient}=await import("@supabase/supabase-js");
  return {config,client:createClient(config.url,config.key,{auth:{flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}})};
}
export const returnUrl=(pathname:string)=>window.location.origin+pathname;
export function authMessage(error:unknown){
  const msg=error instanceof Error?error.message:String(error);
  if(/invalid login credentials|invalid credentials/i.test(msg))return 'E-mail ou senha inválidos.';
  if(/email not confirmed/i.test(msg))return 'Confirme seu e-mail antes de entrar.';
  if(/rate limit|too many requests/i.test(msg))return 'Muitas tentativas. Aguarde alguns minutos.';
  if(/password.*weak|password.*at least/i.test(msg))return 'Escolha uma senha mais forte.';
  return 'Não foi possível concluir esta operação. Tente novamente mais tarde.';
}
export async function updateDirectory(token:string,acceptedVersion?:string):Promise<{registered:boolean,needsConsent:boolean}>{
  const r=await fetch('/auth/directory',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(acceptedVersion?{acceptedVersion}:{})});
  if(!r.ok)throw Error('Directory unavailable');return r.json();
}
