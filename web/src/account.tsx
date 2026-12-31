import {useEffect,useState} from 'react';
import {AudioWaveform,ArrowLeft,Check,ChevronRight,Eye,EyeOff,KeyRound,LockKeyhole,LogOut,Mail,ShieldCheck,UserRound,UserRoundPlus} from 'lucide-react';
import type {Session,SupabaseClient} from '@supabase/supabase-js';
import {getAuth,updateDirectory,returnUrl,authMessage,type AuthConfig} from './auth';
import './account.css';

export type AccountView='login'|'signup'|'forgot'|'reset'|'account';
const paths:Record<string,AccountView>={'/entrar':'login','/cadastro':'signup','/esqueci-senha':'forgot','/redefinir-senha':'reset','/conta':'account'};
export const accountView=()=>paths[window.location.pathname.replace(/\/$/,'')]??null;
let authPromise:ReturnType<typeof getAuth>|undefined;

export function AccountPage({initialView}:{initialView:AccountView}){
  const [view,setView]=useState(initialView),[config,setConfig]=useState<AuthConfig>({enabled:false}),[auth,setAuth]=useState<SupabaseClient|null>(null);
  const [session,setSession]=useState<Session|null>(null),[checking,setChecking]=useState(true);
  const [email,setEmail]=useState(''),[name,setName]=useState(''),[password,setPassword]=useState(''),[confirmPassword,setConfirmPassword]=useState(''),[showPassword,setShowPassword]=useState(false);
  const [terms,setTerms]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [directory,setDirectory]=useState<'idle'|'checking'|'consent'|'registered'|'unavailable'>('idle');
  useEffect(()=>{
    let mounted=true;let unsubscribe:(()=>void)|undefined;
    (authPromise??=getAuth()).then(({config,client})=>{
      if(!mounted)return;
      setConfig(config);setAuth(client);
      if(!client){setChecking(false);return;}
      const {data:{subscription}}=client.auth.onAuthStateChange((event,data)=>{
        if(!mounted)return;
        setSession(data);setChecking(false);
        if(event==='PASSWORD_RECOVERY')setView('reset');
      });
      unsubscribe=()=>subscription.unsubscribe();
    }).catch(()=>{if(mounted){setChecking(false);setError('Serviço de contas indisponível.');}});
    return()=>{mounted=false;unsubscribe?.();};
  },[]);
  const signedIn=Boolean(session?.user.email_confirmed_at),isSignup=view==='signup',isForgot=view==='forgot',isReset=view==='reset',enabled=Boolean(auth&&config.enabled);
  const token=session?.access_token;
  useEffect(()=>{
    if(!signedIn||!token||isReset){setDirectory('idle');return;}
    let mounted=true;setDirectory('checking');setTerms(false);
    updateDirectory(token).then(data=>{if(mounted)setDirectory(data.registered?'registered':'consent');}).catch(()=>{if(mounted)setDirectory('unavailable');});
    return()=>{mounted=false;};
  },[signedIn,token,isReset]);
  const title=signedIn&&!isReset?(directory==='consent'?'Conclua seu cadastro':'Minha conta'):isSignup?'Crie sua conta':isForgot?'Recuperar senha':isReset?'Nova senha':'Entrar no Nexus';
  const subtitle=signedIn&&!isReset?'Gerencie seu acesso ao Nexus Music Studio.':isSignup?'Comece com seu e-mail ou sua conta Google.':isForgot?'Solicite um link para redefinir sua senha.':isReset?'Escolha uma nova senha.':'Entre com seu e-mail e senha ou com o Google.';
  const allowSubmit=enabled&&!checking&&!busy&&(!isReset||signedIn);
  async function submit(event:React.FormEvent){
    event.preventDefault();setError('');setNotice('');
    if(!auth||!allowSubmit)return;
    if((isSignup||isReset)&&password!==confirmPassword){setError('As senhas não coincidem.');return;}
    if((isSignup||isReset)&&password.length<12){setError('Use pelo menos 12 caracteres na senha.');return;}
    if(isSignup&&!name.trim()){setError('Informe seu nome.');return;}
    setBusy(true);
    try{
      if(isSignup){
        const {error:e}=await auth.auth.signUp({email:email.trim(),password,options:{emailRedirectTo:returnUrl('/conta'),data:{full_name:name.trim()}}});
        if(e)throw e;setNotice('Se o cadastro foi aceito, você receberá um e-mail de confirmação. Verifique também o spam.');
      }else if(isForgot){
        const {error:e}=await auth.auth.resetPasswordForEmail(email.trim(),{redirectTo:returnUrl('/redefinir-senha')});
        if(e)throw e;setNotice('Se houver uma conta com este e-mail, você receberá um link de recuperação.');
      }else if(isReset){
        const {error:e}=await auth.auth.updateUser({password});if(e)throw e;
        setNotice('Senha atualizada.');setView('account');
      }else{
        const {error:e}=await auth.auth.signInWithPassword({email:email.trim(),password});if(e)throw e;setView('account');
      }
      setPassword('');setConfirmPassword('');
    }catch(e){setError(authMessage(e));}finally{setBusy(false);}
  }
  async function googleLogin(){
    if(!auth||!config.googleEnabled||busy)return;setBusy(true);setError('');
    try{const {error:e}=await auth.auth.signInWithOAuth({provider:'google',options:{redirectTo:returnUrl('/conta'),queryParams:{prompt:'select_account'}}});if(e)throw e;}
    catch(e){setError(authMessage(e));setBusy(false);}
  }
  async function finish(accept:boolean){
    if(!token||busy||(accept&&!terms))return;setBusy(true);setError('');
    try{const result=await updateDirectory(token,accept?config.policyVersion:undefined);setDirectory(result.registered?'registered':'consent');}
    catch{setDirectory('unavailable');setError('Não foi possível sincronizar o cadastro. Tente novamente.');}
    finally{setBusy(false);}
  }
  async function signOut(){
    if(!auth)return;setBusy(true);setError('');
    try{const {error:e}=await auth.auth.signOut({scope:'local'});if(e)throw e;setSession(null);setView('login');setNotice('Você saiu da sua conta.');}
    catch(e){setError(authMessage(e));}finally{setBusy(false);}
  }
  return <div className="account-shell">
    <header className="account-header">
      <a className="brand" href="/" aria-label="Nexus Music Studio"><span className="brand-icon"><AudioWaveform size={26}/></span><span><strong>NEXUS</strong><small>MUSIC STUDIO</small></span></a>
      <nav className="account-header-nav" aria-label="Acesso à conta"><a href="/entrar">Entrar</a><a className="header-signup" href="/cadastro">Criar conta</a></nav>
    </header>
    <main className="account-main">
      <aside className="account-aside">
        <div className="account-art" aria-hidden="true"><AudioWaveform size={108} strokeWidth={1.25}/></div>
        <h1>Seu próximo som começa aqui.</h1>
        <p>Uma conta para organizar suas criações no Nexus Music Studio.</p>
        <div className="account-privacy"><ShieldCheck size={25}/><div><strong>Seus dados protegidos</strong><p>O diretório de cadastro é separado da autenticação. Sua senha não é salva na planilha.</p></div></div>
        <a className="back-link" href="/"><ArrowLeft size={17}/> Voltar ao estúdio local</a>
      </aside>
      <section className="account-card" aria-labelledby="account-title">
        <div className="account-card-top"><span className="account-symbol">{signedIn&&!isReset?<UserRound size={27}/>:isSignup?<UserRoundPlus size={27}/>:isForgot||isReset?<KeyRound size={27}/>:<LockKeyhole size={27}/>}</span><h2 id="account-title">{title}</h2><p>{subtitle}</p></div>
        {!checking&&!enabled&&<div className="account-info" role="status"><LockKeyhole size={18}/><div><strong>Ativação de contas pendente</strong><p>O serviço ainda não está configurado. Nenhum cadastro ou senha é coletado nesta prévia.</p></div></div>}
        {error&&<div className="account-alert account-error" role="alert">{error}</div>}
        {notice&&<div className="account-alert account-success" role="status"><Check size={18}/>{notice}</div>}
        {checking?<p className="account-status">Verificando sessão…</p>:signedIn&&!isReset?<div className="profile-content">
          <div className="profile-row"><UserRound size={20}/><div><small>Nome</small><strong>{String(session?.user.user_metadata?.full_name||session?.user.user_metadata?.name||'Minha conta')}</strong></div></div>
          <div className="profile-row"><Mail size={20}/><div><small>E-mail confirmado</small><strong>{session?.user.email}</strong></div></div>
          {directory==='checking'||directory==='idle'?<p role="status">Verificando cadastro…</p>:directory==='consent'?<>
            <div className="account-consents"><label><input type="checkbox" checked={terms} onChange={e=>setTerms(e.target.checked)}/><span>Li e aceito os <a href={config.termsUrl} target="_blank" rel="noreferrer">Termos de Uso</a> e a <a href={config.privacyUrl} target="_blank" rel="noreferrer">Política de Privacidade</a>.</span></label></div>
            <button className="account-submit" disabled={!terms||busy} onClick={()=>finish(true)}>Concluir cadastro <ChevronRight size={18}/></button>
          </>:directory==='unavailable'?<><div className="account-info" role="status">Identidade confirmada, mas o cadastro ainda não foi sincronizado.</div><button className="account-submit" disabled={busy} onClick={()=>finish(false)}>Tentar novamente</button></>:<div className="account-alert account-success" role="status"><Check size={19}/> Cadastro concluído</div>}
          <p className="policy-note">Esta conta não concede acesso à biblioteca local do proprietário. A criação pública ainda não está disponível.</p>
          <button className="google-signin" onClick={signOut} disabled={busy}><LogOut size={18}/> Sair da conta</button>
        </div>:<>
          {!isForgot&&!isReset&&<><button className="google-signin google-full" onClick={googleLogin} disabled={!allowSubmit||!config.googleEnabled}><span className="google-letter" aria-hidden="true">G</span> Continuar com Google</button><div className="account-or"><span>ou use seu e-mail</span></div></>}
          <form onSubmit={submit}>
            <fieldset disabled={!allowSubmit}>
              {isSignup&&<label>Nome completo<input autoComplete="name" value={name} maxLength={180} onChange={e=>setName(e.target.value)} required placeholder="Seu nome"/></label>}
              {!isReset&&<label>E-mail<input autoComplete="email" type="email" value={email} maxLength={320} onChange={e=>setEmail(e.target.value)} required placeholder="voce@email.com"/></label>}
              {!isForgot&&<label>{isReset?'Nova senha':'Senha'}<div className="password-field"><input autoComplete={isSignup||isReset?'new-password':'current-password'} type={showPassword?'text':'password'} value={password} onChange={e=>setPassword(e.target.value)} minLength={isSignup||isReset?12:undefined} maxLength={128} required placeholder={isSignup||isReset?'No mínimo 12 caracteres':'Digite sua senha'}/><button type="button" aria-label={showPassword?'Ocultar senha':'Mostrar senha'} onClick={()=>setShowPassword(!showPassword)}>{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label>}
              {(isSignup||isReset)&&<label>Confirmar senha<input autoComplete="new-password" type={showPassword?'text':'password'} value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} required minLength={12} maxLength={128}/></label>}
              {!isSignup&&!isForgot&&!isReset&&<a className="forgot-link" href="/esqueci-senha">Esqueci minha senha</a>}
            </fieldset>
            {isSignup&&enabled&&<p className="policy-note">Antes de concluir o cadastro, confirme o e-mail e aceite os documentos de cadastro. <a href={config.privacyUrl} target="_blank" rel="noreferrer">Privacidade</a></p>}
            <button className="account-submit" type="submit" disabled={!allowSubmit}>{busy?'Aguarde…':isSignup?'Criar conta grátis':isForgot?'Enviar link':isReset?'Salvar nova senha':'Entrar'}<ChevronRight size={19}/></button>
          </form>
          <div className="account-footer-link">{isSignup?'Já tem uma conta?':isForgot||isReset?'Voltar ao acesso.':'Ainda não tem uma conta?'} <a href={isSignup||isForgot||isReset?'/entrar':'/cadastro'}>{isSignup||isForgot||isReset?'Entrar':'Criar conta'}</a></div>
        </>}
      </section>
    </main>
  </div>;
}
