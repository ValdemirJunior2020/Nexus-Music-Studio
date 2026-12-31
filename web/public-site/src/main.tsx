import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {AudioWaveform, ArrowRight, BookOpen, Download, Music2, Save, SlidersHorizontal, ShieldCheck, FileText} from 'lucide-react';
import {AccountPage,accountView} from '../../src/account';
import {authRequest,type User} from '../../src/auth';
import '../../src/style.css';
import '../../src/pearl.css';
import './public.css';

const initial={title:'',genre:'Gospel / Worship',language:'Português (BR)',voice:'Masculina',description:'',lyrics:''};
type Draft=typeof initial;
const storageKey='nexus-public-draft-v1';
function loadDraft():Draft{
  try{const data=JSON.parse(localStorage.getItem(storageKey)||'null');if(data&&Object.keys(initial).every(k=>typeof data[k]==='string'))return Object.fromEntries(Object.keys(initial).map(k=>[k,data[k]])) as Draft;}catch{}
  return initial;
}
function Brand(){return <a className="public-brand" href="/"><span className="public-brand-symbol"><AudioWaveform size={26}/></span><span><b>NEXUS</b><small>MUSIC STUDIO</small></span></a>}
function App(){
  const [draft,setDraft]=useState(loadDraft),[notice,setNotice]=useState('');
  const [user,setUser]=useState<User|null|undefined>(undefined);
  useEffect(()=>{let active=true;authRequest<{user:User|null}>('session').then(s=>{if(active)setUser(s.user);}).catch(()=>{if(active)setUser(null);});return()=>{active=false;};},[]);
  const composer=location.pathname==='/criar';
  function setField(key:keyof Draft,value:string){setDraft(d=>({...d,[key]:value}));setNotice('');}
  function save(){try{localStorage.setItem(storageKey,JSON.stringify(draft));setNotice('Rascunho salvo neste navegador.');}catch{setNotice('Não foi possível salvar neste navegador. Use a opção baixar.');}}
  function download(){
    const text=['NEXUS MUSIC STUDIO — RASCUNHO','Título: '+(draft.title||'Sem título'),'Gênero: '+draft.genre,'Idioma: '+draft.language,'Voz: '+draft.voice,'Descrição musical:',draft.description,'Letra original:',draft.lyrics].join('\n');
    const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=(draft.title.trim().replace(/[^\w\p{L} -]/gu,'').slice(0,60)||'nexus-rascunho')+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setNotice('Rascunho exportado como texto.');
  }
  return <div className="public-shell">
    <header className="public-header"><div className="public-header-inner"><Brand/><nav aria-label="Navegação"><a href="/criar">Estúdio</a>{user?<a className="public-primary small" href="/conta">Minha conta</a>:user===null?<><a href="/entrar">Entrar</a><a className="public-primary small" href="/cadastro">Criar conta</a></>:null}</nav></div></header>
    {composer?<main className="public-composer"><div className="public-page-title"><div><div className="public-kicker"><span/> BETA ONLINE</div><h1>{user?'Olá, '+(user.name.trim().split(/\s+/)[0]||'criador')+'!':'Prepare sua música'}</h1><p>Organize a direção musical e a letra antes da produção.</p></div><a href="/" className="public-back">Voltar ao início</a></div>
      <div className="draft-grid"><section className="draft-card"><h2><SlidersHorizontal size={22}/> Configuração musical</h2><label>Título<input value={draft.title} maxLength={120} placeholder="Nome da sua música" onChange={e=>setField('title',e.target.value)}/></label><div className="draft-columns"><label>Gênero<select value={draft.genre} onChange={e=>setField('genre',e.target.value)}>{['Gospel / Worship','Pop','Rock','Metal','Jazz','Hip-Hop','Eletrônica','Sertanejo','Bossa Nova','Instrumental','Outro'].map(v=><option key={v}>{v}</option>)}</select></label><label>Idioma<select value={draft.language} onChange={e=>setField('language',e.target.value)}>{['Português (BR)','English','Español'].map(v=><option key={v}>{v}</option>)}</select></label></div><label>Voz<select value={draft.voice} onChange={e=>setField('voice',e.target.value)}>{['Masculina','Feminina','Dueto','Coral','Instrumental'].map(v=><option key={v}>{v}</option>)}</select></label><label>Descrição musical<textarea value={draft.description} maxLength={3000} onChange={e=>setField('description',e.target.value)} placeholder="Ex.: piano suave, bateria acústica, refrão crescente..." rows={5}/></label></section>
      <section className="draft-card"><h2><BookOpen size={22}/> Letra original</h2><label>Escreva sua letra<textarea className="draft-lyrics" value={draft.lyrics} maxLength={15000} onChange={e=>setField('lyrics',e.target.value)} placeholder={'[Verso]\n\n[Refrão]\n\n[Ponte]'} rows={13}/></label><p className="public-count">{draft.lyrics.length} / 15000 caracteres</p></section></div>
      <div className="draft-actions"><button className="public-secondary" onClick={save}><Save size={18}/> Salvar no navegador</button><button className="public-primary" onClick={download}><Download size={18}/> Baixar rascunho</button></div><div className="public-notice"><ShieldCheck size={21}/><p>Seus rascunhos ficam apenas neste navegador ou no arquivo que você baixar. A geração de áudio online ainda está em preparação.</p></div>{notice&&<div role="status" className="public-toast">{notice}</div>}
    </main>:<main className="public-home">
      <section className="public-hero"><div className="public-copy"><div className="public-kicker"><span/> BETA ONLINE</div><h1>Seu próximo som <em>começa aqui.</em></h1><p>Transforme uma ideia em um projeto musical. Defina seu estilo, escreva sua letra e prepare a direção de produção no Nexus.</p><div className="public-hero-actions"><a className="public-primary" href="/criar">Preparar uma música <ArrowRight size={19}/></a>{user?<a className="public-secondary" href="/conta">Minha conta</a>:user===null?<a className="public-secondary" href="/cadastro">Criar conta</a>:null}</div><p className="public-subtle">A preparação de projetos já está disponível. A geração de áudio online ainda está em preparação.</p></div>
      <aside className="public-hero-art" aria-label="Ilustração do estúdio"><div className="art-heading"><span className="public-brand-symbol"><AudioWaveform size={28}/></span><div><b>Estúdio criativo</b><small>NEXUS MUSIC STUDIO</small></div><span className="art-chip">Prévia</span></div><div className="art-meter" aria-hidden="true">{Array.from({length:50},(_,i)=><i key={i}/>)}</div><div className="art-tracks"><div><Music2 size={19}/><span>Estilo musical</span><b>Personalizado</b></div><div><BookOpen size={19}/><span>Letra</span><b>Original</b></div><div><FileText size={19}/><span>Projeto</span><b>Rascunho</b></div></div></aside></section>
      <section className="public-features"><article><span><Music2/></span><h2>Direção musical</h2><p>Defina gênero, idioma, voz e a atmosfera da produção.</p></article><article><span><BookOpen/></span><h2>Letra original</h2><p>Organize versos, refrões e ideias em um editor dedicado.</p></article><article><span><Download/></span><h2>Seu rascunho</h2><p>Salve no navegador ou exporte seu projeto em texto.</p></article></section>
    </main>}<footer className="public-footer"><Brand/><span>Beta online · Sem geração de áudio nesta versão</span></footer></div>;
}
const view=accountView();
createRoot(document.getElementById('root')!).render(view?<AccountPage initialView={view} publicMode/>:<App/>);
