import {useEffect,useState} from 'react';
import {AudioWaveform,ArrowLeft,Check,ChevronRight,Eye,EyeOff,LockKeyhole,LogOut,Mail,ShieldCheck,UserRound,UserRoundPlus} from 'lucide-react';
import {authRequest,type User,type AuthConfig} from './auth';
import './account.css';
export type AccountView='login'|'signup'|'forgot'|'reset'|'account';
const paths:Record<string,AccountView>={'/entrar':'login','/cadastro':'signup','/esqueci-senha':'forgot','/redefinir-senha':'reset','/conta':'account'};
export const accountView=()=>paths[window.location.pathname.replace(/\/$/,'')]??null;
export function AccountPage({initialView}:{initialView:AccountView}){
  const [view,setView]=useState(initialView),[config,setConfig]=useState<AuthConfig>({enabled:false}),[user,setUser]=useState<User|null>(null),[checking,setChecking]=useState(true);
  const [email,setEmail]=useState(''),[name,setName]=useState(''),[password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[show,setShow]=useState(false),[accept,setAccept]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState(new URLSearchParams(location.search).has('erro')?'Não foi possível entrar com Google. Se já tem conta com senha, entre primeiro para vincular Google.':'');
  useEffect(()=>{let mounted=true;Promise.all([authRequest<AuthConfig>('config'),authRequest<{user:User|null}>('session')]).then(([c,s])=>{if(mounted){setConfig(c);setUser(s.user);}}).catch(()=>{if(mounted)setError('Serviço de contas indisponível.');}).finally(()=>{if(mounted)setChecking(false);});return()=>{mounted=false;};},[]);
  const signup=view==='signup',recovery=view==='forgot'||view==='reset',enabled=config.enabled&&!checking&&!busy;
  async function submit(e:React.FormEvent){e.preventDefault();setError('');if(!enabled)return;
    if(signup&&(password!==confirm||!accept)){setError('Confirme a senha e aceite o cadastro.');return;}
    setBusy(true);try{const data=await authRequest<{user:User}>(signup?'signup':'login',{email,password,...(signup?{name,accepted:accept}:{})});setUser(data.user);setPassword('');setConfirm('');setView('account');}
    catch(e){setError(e instanceof Error?e.message:'Não foi possível entrar.');}finally{setBusy(false);}
  }
  async function google(){if(!enabled||!config.googleEnabled||(!accept&&!user))return;setBusy(true);setError('');try{const d=await authRequest<{url:string}>('google/start',{accepted:true});location.assign(d.url);}catch(e){setError(e instanceof Error?e.message:'Google indisponível.');setBusy(false);}}
  async function logout(){setBusy(true);try{await authRequest('logout',{});setUser(null);setView('login');setAccept(false);}catch{setError('Não foi possível sair.');}finally{setBusy(false);}}
  const title=user?'Minha conta':signup?'Crie sua conta':recovery?'Recuperar senha':'Entrar no Nexus';
  return <div className="account-shell">
    <header className="account-header"><a className="brand" href="/" aria-label="Nexus Music Studio"><span className="brand-icon"><AudioWaveform size={26}/></span><span><strong>NEXUS</strong><small>MUSIC STUDIO</small></span></a><nav className="account-header-nav" aria-label="Acesso à conta"><a href="/entrar">Entrar</a><a className="header-signup" href="/cadastro">Criar conta</a></nav></header>
    <main className="account-main"><aside className="account-aside"><div className="account-art" aria-hidden="true"><AudioWaveform size={108} strokeWidth={1.25}/></div><h1>Seu próximo som começa aqui.</h1><p>Uma conta para organizar suas criações no Nexus Music Studio.</p><div className="account-privacy"><ShieldCheck size={25}/><div><strong>Cadastro Nexus</strong><p>Seus dados são mantidos na planilha privada do proprietário. A senha é armazenada como hash.</p></div></div><a className="back-link" href="/"><ArrowLeft size={17}/> Voltar ao estúdio local</a></aside>
    <section className="account-card" aria-labelledby="account-title"><div className="account-card-top"><span className="account-symbol">{user?<UserRound size={27}/>:signup?<UserRoundPlus size={27}/>:<LockKeyhole size={27}/>}</span><h2 id="account-title">{title}</h2><p>{user?'Gerencie seu acesso ao Nexus Music Studio.':signup?'Comece com seu e-mail ou Google.':'Acesse sua conta.'}</p></div>
    {!checking&&!config.enabled&&<div className="account-info" role="status"><LockKeyhole size={18}/><div><strong>Ativação de contas pendente</strong><p>Conecte a planilha Google para ativar os cadastros.</p></div></div>}
    {error&&<div className="account-alert account-error" role="alert">{error}</div>}
    {checking?<p>Verificando sessão…</p>:user?<div className="profile-content"><div className="profile-row"><UserRound size={20}/><div><small>Nome</small><strong>{user.name||'Minha conta'}</strong></div></div><div className="profile-row"><Mail size={20}/><div><small>{user.verified?'E-mail confirmado pelo Google':'E-mail não verificado'}</small><strong>{user.email}</strong></div></div><div className="account-alert account-success"><Check size={19}/> Cadastro concluído</div>{user.method==='E-mail'&&config.googleEnabled&&<button className="google-signin" onClick={google} disabled={!enabled}>Vincular conta Google</button>}<p className="policy-note">A conta não dá acesso à biblioteca privada do proprietário.</p><button className="google-signin" onClick={logout} disabled={busy}><LogOut size={18}/> Sair da conta</button></div>:recovery?<div className="profile-content"><p>Recuperação por e-mail ainda não está disponível. Se sua conta está vinculada ao Google, entre com Google.</p><a href="/entrar">Voltar ao acesso</a></div>:<>
    <div className="account-consents"><label><input type="checkbox" checked={accept} onChange={e=>setAccept(e.target.checked)} disabled={!enabled}/><span>Concordo com o armazenamento dos meus dados de cadastro na planilha privada do Nexus.</span></label></div>
    <button className="google-signin google-full" onClick={google} disabled={!enabled||!config.googleEnabled||!accept}><span className="google-letter" aria-hidden="true">G</span> Continuar com Google</button><div className="account-or"><span>ou use seu e-mail</span></div>
    <form onSubmit={submit}><fieldset disabled={!enabled}>
      {signup&&<label>Nome completo<input autoComplete="name" value={name} maxLength={180} onChange={e=>setName(e.target.value)} required placeholder="Seu nome"/></label>}
      <label>E-mail<input autoComplete="email" type="email" value={email} maxLength={254} onChange={e=>setEmail(e.target.value)} required placeholder="voce@email.com"/></label>
      <label>Senha<div className="password-field"><input type={show?'text':'password'} autoComplete={signup?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)} minLength={signup?12:undefined} maxLength={128} required placeholder={signup?'No mínimo 12 caracteres':'Digite sua senha'}/><button type="button" aria-label={show?'Ocultar senha':'Mostrar senha'} onClick={()=>setShow(!show)}>{show?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label>
      {signup&&<label>Confirmar senha<input type={show?'text':'password'} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} minLength={12} maxLength={128} required/></label>}
      {!signup&&<a className="forgot-link" href="/esqueci-senha">Esqueci minha senha</a>}
    </fieldset><button className="account-submit" type="submit" disabled={!enabled||(signup&&!accept)}>{busy?'Aguarde…':signup?'Criar conta grátis':'Entrar'}<ChevronRight size={19}/></button></form>
    <div className="account-footer-link">{signup?'Já tem uma conta?':'Ainda não tem uma conta?'} <a href={signup?'/entrar':'/cadastro'}>{signup?'Entrar':'Criar conta'}</a></div></>}
    </section></main></div>;
}
