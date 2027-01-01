import {useEffect,useRef,useState} from 'react';
import {Activity,AudioLines,AudioWaveform,BookOpen,Disc3,Download,Headphones,Library,ListMusic,Music2,Pause,Play,Plus,RefreshCw,Save,SlidersHorizontal,Sparkles,Square,Trash2,Upload,Volume2,VolumeX,WandSparkles} from 'lucide-react';
import {authRequest,type User} from '../../src/auth';
import {formatTime} from '../../src/api';
import loadingGif from '../../src/assets/nexus-music-loading.gif';

const genres=['Gospel','Worship','Rock','Hard Rock','Rock Alternativo','Heavy Metal','Metal Alternativo','Nu Metal','Metalcore','Metal Progressivo','Metal Atmosférico','Shoegaze','Grunge','Rock Cristão','Pop','Jazz','Blues','Country','Clássica','Cinematográfica','Eletrônica','EDM','Hip-Hop','Trap','R&B','Lo-Fi','Reggae','Sertanejo','Samba','MPB','Bossa Nova','Forró','Infantil','Instrumental'];
const voices=['Masculina','Feminina','Dueto','Coral','Instrumental'];
type Draft={title:string;genre:string;language:string;voice:string;description:string;lyrics:string;bpm:string};
type OnlineJob={id:string;title:string;status:'queued'|'running'|'complete'|'failed';created:number;started:number|null;finished:number|null;locked?:boolean;previewReady?:boolean};
type LoadedProduction={jobId:string;file:File;play:boolean;preview:boolean};
type Production={online:boolean;jobs:OnlineJob[];estimate:number|null;paywall?:boolean;credits?:number};
const unavailable:Production={online:false,jobs:[],estimate:null};
async function productionRequest<T>(route:string,body?:unknown):Promise<T>{
 const res=await fetch('/production/'+route,{credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 if(!res.ok){const data=await res.json().catch(()=>({}));throw Error(data.error||'Produção temporariamente indisponível.');}return res.json();
}
type Project={id:string;updated:number;draft:Draft};
const initial:Draft={title:'',genre:'Gospel',language:'Português (BR)',voice:'Masculina',description:'',lyrics:'',bpm:''};
function validDraft(raw:unknown):Draft|null{
  if(!raw||typeof raw!=='object')return null;
  const d=raw as Record<string,unknown>,out={...initial};
  for(const k of Object.keys(initial) as (keyof Draft)[]){if(typeof d[k]==='string')out[k]=d[k] as string;}
  return out;
}
function readLibrary(key:string):Project[]{try{const data=JSON.parse(localStorage.getItem(key)||'[]');if(!Array.isArray(data))return [];return data.filter(p=>p&&typeof p.id==='string'&&Number.isFinite(p.updated)&&validDraft(p.draft)).map(p=>({...p,draft:validDraft(p.draft)!}));}catch{return [];}}
function readLegacy(){try{return validDraft(JSON.parse(localStorage.getItem('nexus-public-draft-v1')||'null'));}catch{return null;}}
function downloadDraft(draft:Draft){
  const text=['NEXUS MUSIC STUDIO — RASCUNHO','Título: '+(draft.title||'Sem título'),'Gênero: '+draft.genre,'Idioma: '+draft.language,'Voz: '+draft.voice,'BPM: '+(draft.bpm||'Automático'),'Descrição musical:',draft.description,'Letra original:',draft.lyrics].join('\n');
  const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=(draft.title.trim().replace(/[^\w\p{L} -]/gu,'').slice(0,60)||'nexus-rascunho')+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function OnlineStudio(){
  const [user,setUser]=useState<User|null|undefined>(undefined),[sessionChecked,setSessionChecked]=useState(false);
  useEffect(()=>{let mounted=true;authRequest<{user:User|null}>('session').then(r=>{if(mounted)setUser(r.user);}).catch(()=>{if(mounted)setUser(null);}).finally(()=>{if(mounted)setSessionChecked(true);});return()=>{mounted=false;};},[]);
  if(!sessionChecked)return <div className="shell online-studio"><header className="topbar"><StudioBrand/></header><section className="online-wait" role="status">Abrindo estúdio…</section></div>;
  return <Workspace key={user?.id||'guest'} user={user||null}/>;
}
function StudioBrand(){return <a className="brand" href="/" aria-label="Nexus Music Studio"><span className="brand-icon"><AudioWaveform size={26}/></span><span><strong>NEXUS</strong><small>MUSIC STUDIO</small></span></a>}
function Workspace({user}:{user:User|null}){
  const key='nexus-online-projects-v2:'+(user?.id||'guest');
  const [projects,setProjects]=useState(()=>readLibrary(key)),[selected,setSelected]=useState<string|null>(null),[draft,setDraft]=useState<Draft>(()=>user?{...initial}:(readLegacy()||{...initial}));
  const [mode,setMode]=useState<'quick'|'pro'>(()=>window.matchMedia('(max-width:760px)').matches?'quick':'pro'),[view,setView]=useState<'studio'|'library'>('studio');
  const [notice,setNotice]=useState(''),[error,setError]=useState(''),[legacy,setLegacy]=useState(()=>!!readLegacy());
  const [billingEnabled,setBillingEnabled]=useState(false);
  useEffect(()=>{if(!user)return;let current=true;fetch('/billing/status',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(d=>{if(current)setBillingEnabled(d?.enabled===true);}).catch(()=>{});return()=>{current=false;};},[user]);
  const dirty=useRef(false);
  const [production,setProduction]=useState<Production>(unavailable),[submitting,setSubmitting]=useState(false),[generated,setGenerated]=useState<LoadedProduction|null>(null),[loadingJob,setLoadingJob]=useState<string|null>(null),[now,setNow]=useState(Date.now());
  const active=production.jobs.find(j=>j.status==='queued'||j.status==='running');
  const latestReady=!active&&production.jobs[0]?.status==='complete'?production.jobs[0]:undefined;
  const audioRequest=useRef(0),autoLoaded=useRef<string|null>(null);
  const refresh=async()=>{if(!user)return;try{setProduction(await productionRequest<Production>('status'));}catch{setProduction(p=>({...p,online:false}));}};
  useEffect(()=>{if(!user)return;let cancelled=false;const poll=async()=>{try{const data=await productionRequest<Production>('status');if(!cancelled)setProduction(data);}catch{if(!cancelled)setProduction(p=>({...p,online:false}));}};void poll();const timer=setInterval(poll,15000);return()=>{cancelled=true;clearInterval(timer);};},[user]);
  useEffect(()=>{if(!active)return;const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t);},[active?.id]);
  async function generate(){if(!user||submitting||active)return;setError('');setNotice('');setSubmitting(true);try{const r=await productionRequest<{job:OnlineJob}>('submit',draft);setProduction(p=>({...p,jobs:[r.job,...p.jobs]}));setNow(Date.now());}catch(e){setError(e instanceof Error?e.message:'Não foi possível iniciar.');}finally{setSubmitting(false);}}
  async function loadAudio(job:OnlineJob,play=false,navigate=false){
    const request=++audioRequest.current;
    setError('');setLoadingJob(job.id);
    if(navigate)setView('studio');
    try{
      let file=generated?.jobId===job.id&&generated.preview===!!job.locked?generated.file:null;let preview=!!job.locked;
      if(!file){const r=await fetch('/production/audio?id='+encodeURIComponent(job.id),{credentials:'same-origin',cache:'no-store'});if(!r.ok)throw Error();preview=r.headers.get('X-Nexus-Preview')==='1';const blob=await r.blob();if(!blob.size)throw Error();file=new File([blob],job.title+(preview?' - prévia':'')+'.mp3',{type:'audio/mpeg'});}
      if(request===audioRequest.current)setGenerated({jobId:job.id,file,play,preview});
    }catch{if(request===audioRequest.current)setError('Não foi possível abrir esta música. Tente Play novamente.');}
    finally{if(request===audioRequest.current)setLoadingJob(null);}
  }
  useEffect(()=>{if(latestReady&&autoLoaded.current!==latestReady.id){autoLoaded.current=latestReady.id;void loadAudio(latestReady);}},[latestReady?.id]);
  function audioImported(){audioRequest.current++;setLoadingJob(null);setGenerated(null);}
  const [unlocking,setUnlocking]=useState<string|null>(null);
  async function unlock(job:OnlineJob){
   if(unlocking)return;
   if((production.credits||0)<1){location.href='/creditos?unlock='+encodeURIComponent(job.id);return;}
   setUnlocking(job.id);setError('');
   try{await productionRequest('unlock',{id:job.id});await refresh();await loadAudio({...job,locked:false},false,true);}
   catch(e){setError(e instanceof Error?e.message:'Não foi possível liberar.');}
   finally{setUnlocking(null);}
  }
  function songActions(job:OnlineJob,large=false){
    return <div className={large?'ready-song-actions':'song-actions ready-library-actions'}>
      <button type="button" className="song-play-action" aria-label={'Play '+job.title} disabled={loadingJob===job.id} onClick={()=>void loadAudio(job,true,true)}><Play size={large?18:14} fill="currentColor"/>{loadingJob===job.id?'Carregando…':job.locked?'Ouvir prévia':'Play'}</button>
      {job.locked?<button type="button" className="song-download-action" disabled={unlocking===job.id} onClick={()=>void unlock(job)}>{unlocking===job.id?'Liberando…':(production.credits||0)>0?'Liberar · 1 crédito':'Comprar créditos'}</button>:<a className="song-download-action" href={'/production/audio?id='+encodeURIComponent(job.id)+'&full=1'} download={job.title+'.mp3'} aria-label={'Download MP3 '+job.title}><Download size={large?18:14}/> Download MP3</a>}
    </div>;
  }

  function edit<K extends keyof Draft>(field:K,value:Draft[K]){dirty.current=true;setDraft(d=>({...d,[field]:value}));setNotice('');}
  function persist(next:Project[]){try{localStorage.setItem(key,JSON.stringify(next));setProjects(next);return true;}catch{setError('Não foi possível salvar. Exporte o rascunho antes de sair.');return false;}}
  function save(){setError('');if(!draft.title.trim()){setError('Informe o título da música para salvar.');return;}const id=selected||crypto.randomUUID(),next=[{id,updated:Date.now(),draft:{...draft}},...projects.filter(p=>p.id!==id)];if(persist(next)){setSelected(id);dirty.current=false;setNotice('Rascunho salvo.');}}
  function select(p:Project){if(dirty.current&&!confirm('Abrir outro rascunho sem salvar as alterações atuais?'))return;setDraft({...p.draft});setSelected(p.id);setView('studio');dirty.current=false;setNotice('Rascunho aberto.');setError('');}
  function fresh(){if(dirty.current&&!confirm('Iniciar um novo rascunho sem salvar as alterações atuais?'))return;setDraft({...initial});setSelected(null);dirty.current=false;setView('studio');setNotice('');setError('');}
  function remove(p:Project){if(!confirm('Excluir o rascunho “'+p.draft.title+'”?'))return;if(persist(projects.filter(x=>x.id!==p.id))){if(selected===p.id)setSelected(null);setNotice('Rascunho excluído.');}}
  function recover(){const previous=readLegacy();if(!previous)return;if(dirty.current&&!confirm('Substituir as alterações atuais pelo rascunho anterior?'))return;setDraft(previous);setSelected(null);dirty.current=true;setLegacy(false);setView('studio');setNotice('Rascunho anterior recuperado. Salve para mantê-lo nesta conta.');}
  return <div className="shell online-studio">
    <header className="topbar"><StudioBrand/><nav className="main-nav" aria-label="Navegação principal"><button className={view==='studio'?'nav-active':''} onClick={()=>setView('studio')}><SlidersHorizontal size={16}/> Estúdio</button><button className={view==='library'?'nav-active':''} onClick={()=>setView('library')}><Library size={16}/> Biblioteca</button></nav><div className="top-status"><span className={production.online?"connection online":"connection offline"}><i/>{production.online?"Produção disponível":"Produção indisponível"}</span><span className="local-badge">ONLINE</span><div className="studio-account-links">{user?<>{billingEnabled&&<a href="/creditos">Créditos (teste){production.paywall&&production.credits!==undefined?" · "+production.credits:""}</a>}<a href="/conta">Minha conta</a></>:<><a href="/entrar">Entrar</a><a href="/cadastro">Criar conta</a></>}</div></div></header>
    <div className="workspace-title"><div><h1>{view==='studio'?'Criar música':'Minha biblioteca'}</h1>{user&&<p className="online-greeting">Olá, {user.name.trim().split(/\s+/)[0]||'criador'}!</p>}</div><div className="mode-switch" role="group" aria-label="Modo de trabalho"><button className={mode==='quick'?'mode-active':''} onClick={()=>{setMode('quick');setView('studio')}}><Sparkles size={16}/> Rápido</button><button className={mode==='pro'?'mode-active':''} onClick={()=>{setMode('pro');setView('studio')}}><SlidersHorizontal size={16}/> Profissional</button></div></div>
    <main className={'workspace '+(view==='library'?'library-view':mode==='quick'?'quick-view':'pro-view')}>
      {view==='studio'&&<section className="panel generator"><div className="panel-heading"><span className="heading-icon"><WandSparkles size={18}/></span><div><h2>Gerador musical</h2><p>Configure sua próxima música</p></div></div>
      <form onSubmit={e=>{e.preventDefault();save();}}><fieldset>
        <label>Título da música<input value={draft.title} onChange={e=>edit('title',e.target.value)} placeholder="Minha próxima música" maxLength={120} required/></label>
        <div className="field-grid"><label>Gênero<input value={draft.genre} list="online-genres" onChange={e=>edit('genre',e.target.value)} maxLength={80}/><datalist id="online-genres">{genres.map(g=><option key={g} value={g}/>)}</datalist></label><label>Idioma<select value={draft.language} onChange={e=>edit('language',e.target.value)}>{['Português (BR)','English','Español'].map(x=><option key={x}>{x}</option>)}</select></label></div>
        <label>Descrição musical<span className="field-hint">Estilo, instrumentos e clima da música</span><textarea value={draft.description} onChange={e=>edit('description',e.target.value)} placeholder="Piano delicado, violão, bateria acústica..." rows={4} maxLength={1500}/></label>
        <div className="row-label"><span>Voz</span></div><div className="voice-options">{voices.map(v=><button type="button" key={v} className={draft.voice===v?'choice selected':'choice'} onClick={()=>edit('voice',v)} aria-pressed={draft.voice===v}>{v}</button>)}</div>
        {mode==='pro'&&<><div className="section-line"/><div className="field-grid"><label>BPM <span className="subtle">opcional</span><input type="number" min={40} max={220} value={draft.bpm} onChange={e=>edit('bpm',e.target.value)} placeholder="Automático"/></label><div className="label-box">Duração<div className="readonly">Automática</div></div></div></>}
        {draft.voice!=='Instrumental'&&<><div className="row-label">Modo de letra</div><div className="segment"><button type="button" className="selected" aria-pressed="true">Letra exata</button><button type="button" disabled title="Escreva sua letra original para produzir">Criar letra com IA</button></div>{mode==='quick'&&<label>Sua letra original<textarea value={draft.lyrics} onChange={e=>edit('lyrics',e.target.value)} rows={6} maxLength={3500}/></label>}</>}
      </fieldset><button className="generate" type="button" disabled={!user||!production.online||!!active||submitting} onClick={generate}><Sparkles size={19}/> {submitting?"Enviando…":production.paywall?"Gerar prévia grátis":"Gerar música"}</button><div className="generator-foot">{!user?<a href="/entrar">Entre para gerar músicas</a>:active?"Uma produção em andamento":production.paywall?"Prévia de até 1 minuto · 1 por dia por conta":"Beta · 1 música por dia por conta"}</div><button className="online-save" type="submit"><Save size={17}/> Salvar rascunho</button><button className="online-export" type="button" onClick={()=>downloadDraft(draft)}><Download size={16}/> Exportar rascunho</button></form></section>}
      <div className="center">
        <section className={'production-state'+(active?' production-active':latestReady?' production-ready':'')}>
          {active?<><div className="online-production-art"><img className="online-loading-gif" src={loadingGif} alt=""/></div><div className="state-body online-production-body"><strong role="status">{active.status==='queued'?'Sua música está na fila':'Criando sua música…'}</strong><p className="production-song-name">{active.title}</p><div className="production-timers" aria-live="off"><div><span>{active.status==='queued'?'Tempo na fila':'Tempo decorrido'}</span><b>{formatTime(Math.max(0,(now-(active.started||active.created))/1000))}</b></div><div><span>Tempo estimado de produção</span>{production.estimate?<b>{formatTime(production.estimate)}</b>:<b className="estimate-pending">Estimando…</b>}</div></div></div></>:latestReady?<><div className="state-icon ready-icon"><Music2 size={24}/></div><div className="state-body ready-song-info" role="status"><strong>{latestReady.locked?"Sua prévia está pronta!":"Sua música está pronta!"}</strong><p>{latestReady.title}{latestReady.locked?' · Ouça até 60 segundos. Libere a versão completa com 1 crédito.':''}{loadingJob===latestReady.id?' · Carregando áudio…':''}</p></div>{songActions(latestReady,true)}</>:<><div className="state-icon"><Activity size={21}/></div><div className="state-body" role="status"><strong>{notice||(!user?'Entre para produzir música':production.online?'Prepare sua próxima música':'Produção temporariamente indisponível')}</strong><p>{production.jobs[0]?.status==='failed'?'Não foi possível concluir a última produção.':'Organize seus projetos e escreva suas letras.'}</p></div></>}
        </section>
        {error&&<div className="alert" role="alert">{error}<button onClick={()=>setError('')} aria-label="Fechar aviso">×</button></div>}
        {view==='studio'&&mode==='pro'&&draft.voice!=='Instrumental'&&<section className="panel lyrics-panel"><div className="panel-heading"><span className="heading-icon"><BookOpen size={18}/></span><div><h2>Estúdio de letras</h2><p>Escreva ou cole a letra da sua música.</p></div><span className="counter">{draft.lyrics.length.toLocaleString('pt-BR')} caracteres</span></div><textarea className="lyric-editor" aria-label="Letra exata" value={draft.lyrics} onChange={e=>edit('lyrics',e.target.value)} placeholder={'Escreva ou cole sua letra aqui...\n\n[Verse 1]\n\n[Chorus]\n\n[Bridge]'} rows={7} maxLength={3500}/><div className="section-tags">{['Intro','Verse 1','Chorus','Bridge','Outro'].map(t=><button key={t} onClick={()=>edit('lyrics',draft.lyrics+(draft.lyrics?'\n':'')+'['+t+']\n')}>+ {t}</button>)}</div></section>}
        <OnlinePlayer generated={generated} onImport={audioImported}/>
        {view==='library'&&<section className="panel online-library-summary"><div className="panel-heading"><span className="heading-icon"><ListMusic size={18}/></span><div><h2>Meus projetos</h2><p>{projects.length} rascunho(s)</p></div></div><div className="online-library-info">Selecione um projeto para continuar editando ou importe um áudio para ouvir no player.</div></section>}
      </div>
      <aside className="panel library"><div className="panel-heading"><span className="heading-icon"><ListMusic size={18}/></span><div><h2>Minhas músicas</h2><p>Meus projetos</p></div><button className="icon-button" title="Atualizar biblioteca" aria-label="Atualizar biblioteca" onClick={()=>{setProjects(readLibrary(key));void refresh();}}><RefreshCw size={16}/></button></div>
        <div className="online-library-tools"><button onClick={fresh}><Plus size={17}/> Novo projeto</button>{legacy&&<button onClick={recover}>Recuperar rascunho anterior</button>}</div>
        {projects.length===0&&production.jobs.length===0&&<div className="empty-library"><Disc3 size={34}/><h3>Nenhuma música salva</h3><p>Seus rascunhos aparecerão aqui.</p></div>}
        <div className="song-list">{production.jobs.map(j=><article key={j.id} className="song"><button className="song-select" disabled={j.status!=='complete'} onClick={()=>void loadAudio(j,true,true)}><span className="song-icon"><Music2 size={20}/></span><span><strong>{j.title}</strong><small>{({queued:'Na fila',running:'Produzindo',complete:j.locked?'Prévia · bloqueada':'Pronta',failed:'Não concluída'})[j.status]}</small></span></button>{j.status==='complete'&&songActions(j)}</article>)}{projects.map(p=><article key={p.id} className={'song '+(selected===p.id?'song-selected':'')}><button className="song-select" onClick={()=>select(p)} aria-label={'Abrir '+p.draft.title}><span className="song-icon"><Music2 size={20}/></span><span><strong>{p.draft.title}</strong><small>{p.draft.genre} · Rascunho</small></span>{selected===p.id&&<span className="selected-dot"/>}</button><div className="song-actions"><button className="online-download" onClick={()=>downloadDraft(p.draft)}><Download size={12}/> TXT</button><button title="Excluir rascunho" aria-label={'Excluir '+p.draft.title} onClick={()=>remove(p)}><Trash2 size={15}/></button></div></article>)}</div>
        <div className="library-footer"><span><i className="privacy-dot"/> Rascunhos salvos neste navegador</span></div>
      </aside>
    </main><footer className="footer"><span>Nexus Music Studio</span><span><Headphones size={14}/> Saída de áudio do navegador</span><span>Online · Beta</span></footer>
  </div>;
}
function OnlinePlayer({generated,onImport}:{generated:LoadedProduction|null;onImport:()=>void}){
  const audio=useRef<HTMLAudioElement>(null),fileInput=useRef<HTMLInputElement>(null),canvas=useRef<HTMLCanvasElement>(null);
  const [file,setFile]=useState<File|null>(null),[source,setSource]=useState(''),[playing,setPlaying]=useState(false),[duration,setDuration]=useState(0),[time,setTime]=useState(0),[volume,setVolume]=useState(.85),[muted,setMuted]=useState(false),[peaks,setPeaks]=useState<number[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const pendingPlayback=useRef<File|null>(null);
  function startPlayback(a:HTMLAudioElement){pendingPlayback.current=null;void a.play().catch(()=>setError('Pressione Play no player para ouvir a música.'));}
  useEffect(()=>{if(!generated)return;pendingPlayback.current=generated.play?generated.file:null;if(file===generated.file&&source&&audio.current){if(generated.play)startPlayback(audio.current);}else setFile(generated.file);},[generated]);

  useEffect(()=>{if(!file){setSource('');return;}const object=URL.createObjectURL(file);setSource(object);setTime(0);setDuration(0);setPlaying(false);setPeaks(null);setError('');return()=>URL.revokeObjectURL(object);},[file]);
  useEffect(()=>{if(audio.current){audio.current.volume=volume;audio.current.muted=muted;}},[volume,muted,source]);
  useEffect(()=>{const c=canvas.current;if(!c||!peaks)return;const ctx=c.getContext('2d');if(!ctx)return;ctx.clearRect(0,0,c.width,c.height);ctx.fillStyle='#59e6dc';const w=c.width/peaks.length;peaks.forEach((v,i)=>{const h=Math.max(1,v*c.height*.92);ctx.fillRect(i*w,(c.height-h)/2,Math.max(1,w*.66),h);});},[peaks]);
  function importFile(f:File|undefined){if(!f)return;if(!f.type.startsWith('audio/')&&!/\.(wav|mp3|flac|ogg|m4a|aac|opus|webm)$/i.test(f.name)){setError('Selecione um arquivo de áudio.');return;}pendingPlayback.current=null;onImport();setFile(f);}
  async function play(){const a=audio.current;if(!a)return;try{if(a.paused)await a.play();else a.pause();}catch{setError('Não foi possível reproduzir este áudio.');}}
  async function analyze(){if(!file||busy)return;if(file.size>24*1024*1024){setError('Para análise da forma de onda, selecione um arquivo de até 24 MB.');return;}setBusy(true);setError('');let c:AudioContext|undefined;try{c=new AudioContext();const a=await c.decodeAudioData(await file.arrayBuffer()),sample=a.getChannelData(0),n=180,step=Math.max(1,Math.floor(sample.length/n));setPeaks(Array.from({length:n},(_,i)=>{let peak=0;for(let j=i*step;j<Math.min(sample.length,(i+1)*step);j++)peak=Math.max(peak,Math.abs(sample[j]));return peak;}));}catch{setError('Não foi possível analisar este áudio.');}finally{await c?.close().catch(()=>{});setBusy(false);}}
  return <section className="panel player"><div className="panel-heading"><span className="heading-icon"><AudioLines size={18}/></span><div className="online-player-title"><h2>Arranjo e reprodução</h2><p>{file?file.name:'Selecione um áudio para ouvir'}</p></div><span className="master-tag">MASTER</span></div>
    {source&&<audio key={source} ref={audio} src={source} preload="metadata" onLoadedMetadata={e=>{setDuration(Number.isFinite(e.currentTarget.duration)?e.currentTarget.duration:0);if(file&&pendingPlayback.current===file)startPlayback(e.currentTarget);}} onTimeUpdate={e=>setTime(e.currentTarget.currentTime)} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)} onError={()=>setError('Formato de áudio indisponível.')}/>}
    <div className="transport"><div className="transport-buttons"><button disabled={!source} aria-label="Parar" onClick={()=>{if(audio.current){audio.current.pause();audio.current.currentTime=0;setTime(0);}}}><Square size={15} fill="currentColor"/></button><button className="play-btn" disabled={!source} aria-label={playing?'Pausar':'Reproduzir'} onClick={play}>{playing?<Pause size={23} fill="currentColor"/>:<Play size={23} fill="currentColor"/>}</button><span className="transport-play-label">{playing?'Pausar':'Play'}</span></div><div className="time-display"><strong>{formatTime(time)}</strong><span> / {duration?formatTime(duration):'--:--'}</span></div><div className="transport-meta">Faixa master</div></div>
    <div className="track"><div className="track-title"><span><AudioWaveform size={17}/> Faixa master</span><span>{file?file.name.split('.').pop()?.toUpperCase():'Sem áudio'}</span></div><div className="timeline"><div className="ruler">{Array.from({length:5},(_,i)=><span key={i}>{duration?formatTime(duration*i/4):'–:–'}</span>)}</div><div className="wave-area">{peaks?<canvas className="online-wave" width={900} height={130} ref={canvas} aria-label="Forma de onda do áudio"/>:<div className="wave-empty"><AudioWaveform size={27}/>{file?<button className="secondary-btn" disabled={busy} onClick={analyze}>{busy?'Analisando…':'Analisar forma de onda'}</button>:<span>Nenhum áudio selecionado</span>}</div>}</div></div><input className="seek" type="range" min={0} max={duration||1} step={.1} value={Math.min(time,duration||1)} disabled={!source} aria-label="Posição de reprodução" onChange={e=>{if(audio.current)audio.current.currentTime=Number(e.target.value);}}/></div>
    {error&&<p className="player-error" role="status">{error}</p>}<div className="mixer"><div className="mixer-label"><SlidersHorizontal size={16}/><div><strong>Master</strong><small>Volume de reprodução</small></div></div><button className="icon-button" disabled={!source} onClick={()=>setMuted(m=>!m)} aria-label={muted?'Ativar som':'Silenciar'}>{muted?<VolumeX size={19}/>:<Volume2 size={19}/>}</button><input type="range" min={0} max={1} step={.01} value={volume} disabled={!source} aria-label="Volume da faixa master" onChange={e=>setVolume(Number(e.target.value))}/><span className="volume-value">{Math.round(volume*100)}%</span></div><div className="downloads"><input ref={fileInput} type="file" accept="audio/*,.flac,.wav,.mp3,.m4a,.ogg,.aac,.opus" hidden onChange={e=>{importFile(e.target.files?.[0]);e.currentTarget.value='';}}/><button className="online-upload" disabled={busy} onClick={()=>fileInput.current?.click()}><Upload size={16}/> Importar áudio</button>{source&&file&&!generated?.preview&&<a href={source} download={file.name}><Download size={15}/> {file.name.toLowerCase().endsWith('.mp3')?'Download MP3':'Download áudio'}</a>}<span className="online-player-note">{generated?.preview?"Prévia gratuita · versão completa bloqueada":"Áudios importados ficam neste dispositivo."}</span></div>
  </section>;
}
