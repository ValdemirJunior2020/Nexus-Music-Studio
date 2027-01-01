import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {AudioWaveform, ArrowRight, BookOpen, Download, Music2, FileText} from 'lucide-react';
import {AccountPage,accountView} from '../../src/account';
import {OnlineStudio} from './studio';
import {BillingPage} from './billing';
import {authRequest,type User} from '../../src/auth';
import '../../src/style.css';
import '../../src/pearl.css';
import './public.css';

function Brand(){return <a className="public-brand" href="/"><span className="public-brand-symbol"><AudioWaveform size={26}/></span><span><b>NEXUS</b><small>MUSIC STUDIO</small></span></a>}
function App(){
  const [user,setUser]=useState<User|null|undefined>(undefined);
  useEffect(()=>{let active=true;authRequest<{user:User|null}>('session').then(s=>{if(active)setUser(s.user);}).catch(()=>{if(active)setUser(null);});return()=>{active=false;};},[]);
  return <div className="public-shell">
    <header className="public-header"><div className="public-header-inner"><Brand/><nav aria-label="Navegação"><a href="/criar">Estúdio</a>{user?<a className="public-primary small" href="/conta">Minha conta</a>:user===null?<><a href="/entrar">Entrar</a><a className="public-primary small" href="/cadastro">Criar conta</a></>:null}</nav></div></header>
    <main className="public-home">
      <section className="public-hero"><div className="public-copy"><div className="public-kicker"><span/> BETA ONLINE</div><h1>Seu próximo som <em>começa aqui.</em></h1><p>Transforme uma ideia em um projeto musical. Defina seu estilo, escreva sua letra e prepare a direção de produção no Nexus.</p><div className="public-hero-actions"><a className="public-primary" href="/criar">Preparar uma música <ArrowRight size={19}/></a>{user?<a className="public-secondary" href="/conta">Minha conta</a>:user===null?<a className="public-secondary" href="/cadastro">Criar conta</a>:null}</div><p className="public-subtle">A preparação de projetos já está disponível. A geração de áudio online ainda está em preparação.</p></div>
      <aside className="public-hero-art" aria-label="Ilustração do estúdio"><div className="art-heading"><span className="public-brand-symbol"><AudioWaveform size={28}/></span><div><b>Estúdio criativo</b><small>NEXUS MUSIC STUDIO</small></div><span className="art-chip">Prévia</span></div><div className="art-meter" aria-hidden="true">{Array.from({length:50},(_,i)=><i key={i}/>)}</div><div className="art-tracks"><div><Music2 size={19}/><span>Estilo musical</span><b>Personalizado</b></div><div><BookOpen size={19}/><span>Letra</span><b>Original</b></div><div><FileText size={19}/><span>Projeto</span><b>Rascunho</b></div></div></aside></section>
      <section className="public-features"><article><span><Music2/></span><h2>Direção musical</h2><p>Defina gênero, idioma, voz e a atmosfera da produção.</p></article><article><span><BookOpen/></span><h2>Letra original</h2><p>Organize versos, refrões e ideias em um editor dedicado.</p></article><article><span><Download/></span><h2>Seu rascunho</h2><p>Salve no navegador ou exporte seu projeto em texto.</p></article></section>
    </main><footer className="public-footer"><Brand/><span>Beta online · Sem geração de áudio nesta versão</span></footer></div>;
}
const view=accountView();
createRoot(document.getElementById('root')!).render(view?<AccountPage initialView={view} publicMode/>:location.pathname.replace(/\/$/,'')==='/criar'?<OnlineStudio/>:location.pathname.replace(/\/$/,'')==='/creditos'?<BillingPage/>:<App/>);
