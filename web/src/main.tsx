import React, {useCallback,useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {
  Activity, AudioLines, AudioWaveform, BookOpen, CircleHelp,
  Disc3, Download, Headphones, Library, ListMusic, Music2, Pause, Play,
  RefreshCw, Settings2, SlidersHorizontal, Sparkles, Square, Trash2, Volume2, VolumeX, WandSparkles
} from 'lucide-react';
import {api, fileUrl, formatTime, isActive, message, stateLabel, type Job, type Health} from './api';
import './style.css';
import './pearl.css';
import loadingGif from './assets/nexus-music-loading.gif';
import {generationEstimate, timingLabel} from './generation-timing';
import {AccountPage,accountView} from './account';

const genres=['Gospel','Worship','Rock','Hard Rock','Rock Alternativo','Heavy Metal','Metal Alternativo','Nu Metal','Metalcore','Metal Progressivo','Metal Atmosférico','Shoegaze','Grunge','Rock Cristão','Pop','Jazz','Blues','Country','Clássica','Cinematográfica','Eletrônica','EDM','Hip-Hop','Trap','R&B','Lo-Fi','Reggae','Sertanejo','Samba','MPB','Bossa Nova','Forró','Infantil','Instrumental'];
const voices=[['Male vocal','Masculina'],['Female vocal','Feminina'],['Duet','Dueto'],['Choir','Coral'],['Instrumental','Instrumental']];
type Form={title:string;genre:string;language:string;voice:string;bpm:string;prompt:string;lyrics:string;mode:'idea'|'exact'};
const initial:Form={title:'',genre:'Gospel',language:'pt-BR',voice:'Male vocal',bpm:'',prompt:'',lyrics:'',mode:'exact'};
type Mode='quick'|'pro';

function App(){
  const [mode,setMode]=useState<Mode>(()=>window.matchMedia('(max-width: 760px)').matches?'quick':'pro');
  const [view,setView]=useState<'studio'|'library'>('studio');
  const [health,setHealth]=useState<Health|null>(null);
  const [songs,setSongs]=useState<Job[]>([]);
  const [active,setActive]=useState<Job|null>(null);
  const [selectedId,setSelectedId]=useState('');
  const [form,setForm]=useState<Form>(initial);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [preparingSince,setPreparingSince]=useState<number|null>(null);
  const [generatedLyrics,setGeneratedLyrics]=useState('');
  const [refreshing,setRefreshing]=useState(false);
  const gate=useRef(false);
  const activeRef=useRef<Job|null>(null);

  const setJob=(job:Job|null)=>{activeRef.current=job;setActive(job);};
  const refreshHealth=useCallback(async()=>{try{setHealth(await api<Health>('/health'));}catch{setHealth(null);}},[]);
  const refreshLibrary=useCallback(async()=>{
    setRefreshing(true);
    try{
      const rows=await api<Job[]>('/library');setSongs(rows);
      if(!isActive(activeRef.current)){
        const running=rows.find(isActive);
        if(running)setJob(running);
      }
      setSelectedId(id=>id&&rows.some(j=>j.id===id)?id:(rows.find(j=>j.status==='complete'&&j.formats?.length)?.id??''));
    }catch(e){setError(message(e));}finally{setRefreshing(false);}
  },[]);
  useEffect(()=>{
    void refreshHealth();void refreshLibrary();
    const timer=window.setInterval(refreshHealth,15000);
    return ()=>clearInterval(timer);
  },[refreshHealth,refreshLibrary]);
  const jobId=active?.id;const running=isActive(active);
  useEffect(()=>{
    if(!jobId||!running)return;
    let stopped=false;let timer:number|undefined;
    async function poll(){
      try{
        const job=await api<Job>('/jobs/'+encodeURIComponent(jobId!));
        if(stopped)return;
        setJob(job);
        if(job.status==='complete'){
          setNotice('Sua música está pronta!');setSelectedId(job.id);await refreshLibrary();
        }else if(job.status==='failed'){setError(message(job.error||'Falha'));await refreshLibrary();}
        else timer=window.setTimeout(poll,2000);
      }catch(e){if(!stopped){setError(message(e));timer=window.setTimeout(poll,5000);}}
    }
    timer=window.setTimeout(poll,1000);
    return ()=>{stopped=true;clearTimeout(timer);};
  },[jobId,running,refreshLibrary]);

  const update=<K extends keyof Form>(key:K,value:Form[K])=>setForm(f=>({...f,[key]:value}));
  async function produce(){
    if(gate.current||isActive(activeRef.current))return;
    setError('');setNotice('');
    if(!form.title.trim()||!form.genre.trim()||!form.prompt.trim()){setError('Preencha o título, o gênero e a descrição musical.');return;}
    if(form.bpm&&(Number(form.bpm)<40||Number(form.bpm)>220)){setError('Informe um BPM entre 40 e 220.');return;}
    if(form.voice!=='Instrumental'&&form.mode==='exact'&&!form.lyrics.trim()){setError('Insira a letra exata ou selecione o modo de criação de letras.');return;}
    if(!health?.engine){setError('Motor ACE Music indisponível. Verifique o servidor local antes de produzir.');return;}
    if(form.voice!=='Instrumental'&&form.mode==='idea'&&!health.ollama){setError('O assistente de letras está offline. Use uma letra exata ou o modo instrumental.');return;}
    gate.current=true;setPreparingSince(Date.now());setBusy(true);setGeneratedLyrics('');
    try {
      let config={...form};
      if(form.voice!=='Instrumental'&&form.mode==='idea'){
        setNotice('Preparando sua letra com inteligência artificial.');
        const result=await api<{lyrics:string}>('/lyrics',config);
        config={...config,lyrics:result.lyrics};
        setGeneratedLyrics(result.lyrics);
      }
      setNotice('Enviando solicitação ao motor local.');
      const job=await api<Job>('/generate',config);
      setNotice('');setJob(job);void refreshLibrary();
    }catch(e){setError(message(e));setNotice('');}finally{gate.current=false;setBusy(false);setPreparingSince(null);}
  }
  async function remove(job:Job){
    if(!window.confirm('Excluir permanentemente os arquivos exportados de “'+job.title+'” da sua biblioteca local?'))return;
    try{await api('/jobs/'+encodeURIComponent(job.id),{action:'delete'});await refreshLibrary();}
    catch(e){setError(message(e));}
  }
  const selected=songs.find(j=>j.id===selectedId&&j.status==='complete'&&j.formats?.length)??null;
  const ready=songs.filter(j=>j.status==='complete'&&j.formats?.length);
  const blocked=busy||running;
  return (
    <div className="shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Nexus Music Studio">
          <span className="brand-icon"><AudioWaveform size={26}/></span>
          <span><strong>NEXUS</strong><small>MUSIC STUDIO</small></span>
        </a>
        <nav className="main-nav" aria-label="Navegação principal">
          <button className={view==='studio'?'nav-active':''} onClick={()=>setView('studio')}><SlidersHorizontal size={16}/> Estúdio</button>
          <button className={view==='library'?'nav-active':''} onClick={()=>setView('library')}><Library size={16}/> Biblioteca</button>
        </nav>
        <div className="top-status">
          <span className={'connection '+(health?.engine?'online':'offline')}><i/>ACE Music {health?.engine?'conectado':'offline'}</span>
          <span className="local-badge">LOCAL</span>
          <button className="icon-button" title="Atualizar conexões" onClick={refreshHealth}><RefreshCw size={16}/></button><div className="studio-account-links"><a href="/entrar">Entrar</a><a href="/cadastro">Criar conta</a></div>
        </div>
      </header>
      <div className="workspace-title">
        <div><h1>{view==='studio'?'Criar música':'Minha biblioteca'}</h1></div>
        <div className="mode-switch" role="group" aria-label="Modo de trabalho">
          <button className={mode==='quick'?'mode-active':''} onClick={()=>{setMode('quick');setView('studio');}}><Sparkles size={16}/> Rápido</button>
          <button className={mode==='pro'?'mode-active':''} onClick={()=>{setMode('pro');setView('studio');}}><SlidersHorizontal size={16}/> Profissional</button>
        </div>
      </div>
      <main className={'workspace '+(view==='library'?'library-view':mode==='quick'?'quick-view':'pro-view')}>
        {view==='studio'&&<section className="panel generator">
          <div className="panel-heading"><div className="heading-icon"><WandSparkles size={18}/></div><div><h2>Gerador musical</h2><p>ACE Music · Geração local</p></div></div>
          <form onSubmit={e=>{e.preventDefault();void produce();}}>
            <fieldset disabled={blocked}>
              <label>Título da música<input value={form.title} placeholder="Minha próxima música" onChange={e=>update('title',e.target.value)} maxLength={80} required /></label>
              <div className="field-grid">
                <label>Gênero<input value={form.genre} list="genres" onChange={e=>update('genre',e.target.value)} required maxLength={80}/><datalist id="genres">{genres.map(g=><option key={g} value={g}/>)}</datalist></label>
                <label>Idioma<select value={form.language} onChange={e=>update('language',e.target.value)}><option value="pt-BR">Português (BR)</option><option value="en">Inglês</option><option value="es">Espanhol</option></select></label>
              </div>
              <label>Descrição musical<span className="field-hint">Estilo, instrumentos e clima da música</span><textarea value={form.prompt} onChange={e=>update('prompt',e.target.value)} placeholder="Piano delicado, violão, bateria acústica e refrão emocionante..." rows={4} maxLength={8000} required/></label>
              <div className="row-label"><span>Voz</span><span className="subtle">Influência na descrição</span></div>
              <div className="voice-options">{voices.map(([value,label])=><button type="button" key={value} className={form.voice===value?'choice selected':'choice'} onClick={()=>update('voice',value)} aria-pressed={form.voice===value}>{label}</button>)}</div>
              {mode==='pro'&&<>
                <div className="section-line"/>
                <div className="field-grid">
                  <label>BPM <span className="subtle">opcional</span><input type="number" min={40} max={220} value={form.bpm} placeholder="Automático" onChange={e=>update('bpm',e.target.value)}/></label>
                  <div className="label-box">Duração<div className="readonly">Automática</div></div>
                </div>
              </>}
              {form.voice!=='Instrumental'&&<div className="lyrics-settings">
                <div className="row-label"><span>Modo de letra</span><span className={'tiny-status '+(health?.ollama?'green':'')}>{health?.ollama?'Ollama online':'Ollama offline'}</span></div>
                <div className="segment"><button type="button" className={form.mode==='exact'?'selected':''} onClick={()=>update('mode','exact')}>Letra exata</button><button type="button" className={form.mode==='idea'?'selected':''} onClick={()=>update('mode','idea')}>Criar letra com IA</button></div>
                {mode==='quick'&&<label>{form.mode==='exact'?'Sua letra original':'Ideia da letra'}<textarea value={form.lyrics} onChange={e=>update('lyrics',e.target.value)} placeholder={form.mode==='exact'?'Cole sua letra completa...':'Conte o tema da música...'} rows={6} maxLength={28000}/></label>}
              </div>}
            </fieldset>
            <button className="generate" type="submit" disabled={blocked}><Sparkles size={19}/>{blocked?'Produção em andamento':'Gerar música'}</button>
            <div className="generator-foot"><Activity size={13}/> Uma produção por vez</div>
          </form>
        </section>}

        <div className="center">
          {view==='studio'&&<>
            {blocked?<GenerationLoading job={running?active:null} preparingSince={preparingSince} stage={busy?notice||'Preparando solicitação':stateLabel(active!.status)} songs={songs}/>:<section className="production-state" aria-live="polite">
              <div className="state-icon"><Activity size={21}/></div>
              <div className="state-body"><strong>{notice||(health?.engine?'Estúdio pronto para criar':'Motor ACE Music indisponível')}</strong>
              <p>{health?.engine?'As produções são executadas no seu computador.':'Conecte o ACE Music para iniciar uma produção.'}</p></div>
            </section>}
            {error&&<div className="alert" role="alert">{error}<button onClick={()=>setError('')} aria-label="Fechar aviso">×</button></div>}
            {mode==='pro'&&form.voice!=='Instrumental'&&<section className="panel lyrics-panel">
              <div className="panel-heading"><span className="heading-icon"><BookOpen size={18}/></span><div><h2>Estúdio de letras</h2><p>{form.mode==='exact'?'Escreva ou cole a letra da música. O texto enviado será preservado.':'O assistente escreverá uma letra original a partir da sua ideia.'}</p></div><span className="counter">{form.lyrics.length.toLocaleString('pt-BR')} caracteres</span></div>
              <textarea aria-label={form.mode==='exact'?'Letra exata':'Ideia para a letra'} className="lyric-editor" value={form.lyrics} disabled={blocked} onChange={e=>update('lyrics',e.target.value)} placeholder={form.mode==='exact'?'Escreva ou cole a sua letra aqui...\n\n[Verse 1]\n\n[Chorus]\n\n[Bridge]':'Descreva o tema, a mensagem e o sentimento da sua música.'} rows={7} maxLength={28000}/>
              {form.mode==='exact'&&<div className="section-tags">{['Intro','Verse 1','Chorus','Bridge','Outro'].map(tag=><button key={tag} disabled={blocked} onClick={()=>update('lyrics',form.lyrics+(form.lyrics?'\n':'')+'['+tag+']\n')}>+ {tag}</button>)}</div>}
            </section>}
            {generatedLyrics&&<section className="panel generated-lyrics"><div className="panel-heading"><BookOpen size={19}/><h2>Letra gerada</h2></div><pre>{generatedLyrics}</pre></section>}
          </>}
          <Player key={selected?.id??'empty'} job={selected}/>
          {view==='library'&&error&&<div className="alert" role="alert">{error}<button onClick={()=>setError('')} aria-label="Fechar aviso">×</button></div>}
          {view==='studio'&&mode==='pro'&&<section className="panel integrations"><div className="panel-heading"><Settings2 size={18}/><h2>Recursos do motor</h2></div><div className="capability-grid"><span><CheckDot/> Geração musical</span><span><CheckDot/> Letras exatas</span><span><CheckDot/> Exportação de áudio</span><span className="unavailable">Stems e faixas separadas · não verificados</span></div></section>}
        </div>

        <aside className="panel library">
          <div className="panel-heading"><span className="heading-icon"><ListMusic size={18}/></span><div><h2>Minhas músicas</h2><p>Biblioteca local</p></div><button className="icon-button" onClick={refreshLibrary} title="Atualizar biblioteca" disabled={refreshing}><RefreshCw size={16}/></button></div>
          {ready.length===0&&<div className="empty-library"><Disc3 size={34}/><h3>{refreshing?'Carregando biblioteca…':'Nenhuma música pronta'}</h3><p>Suas criações aparecerão aqui.</p></div>}
          <div className="song-list">
            {ready.map(j=><article key={j.id} className={'song '+(selected?.id===j.id?'song-selected':'')}>
              <button className="song-select" onClick={()=>setSelectedId(j.id)} aria-label={'Selecionar '+j.title}><span className="song-icon"><Music2 size={20}/></span><span><strong>{j.title}</strong><small>{j.genre}{j.resolvedDuration?' · '+formatTime(j.resolvedDuration):''}</small></span>{selected?.id===j.id&&<span className="selected-dot"/>}</button>
              <div className="song-actions">{j.formats.map(fmt=><a key={fmt} href={fileUrl(j.id,fmt)} download={j.title+'.'+fmt} title={'Baixar '+fmt.toUpperCase()}><Download size={12}/>{fmt.toUpperCase()}</a>)}<button onClick={()=>remove(j)} title={'Excluir '+j.title} aria-label={'Excluir '+j.title}><Trash2 size={15}/></button></div>
            </article>)}
          </div>
          <div className="library-footer"><span><i className="privacy-dot"/> Arquivos armazenados localmente</span><a href="/classico">Interface clássica</a></div>
        </aside>
      </main>
      <footer className="footer"><span>Nexus Music Studio <span className="version">0.2</span></span><span><Headphones size={14}/> Saída de áudio do navegador</span><span><a href="/classico"><CircleHelp size={14}/> Interface clássica</a></span></footer>
    </div>
  );
}
function GenerationLoading({job,preparingSince,stage,songs}:{job:Job|null;preparingSince:number|null;stage:string;songs:Job[]}){
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{setNow(Date.now());const t=window.setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t);},[]);
  const start=job?.startedAt??preparingSince;
  const elapsed=start?Math.max(0,Math.floor((now-start)/1000)):null;
  const estimate=job?generationEstimate(songs):null;
  const timing=timingLabel(estimate,elapsed,!!job);
  return <section className="production-state producing generation-loading" aria-label="Produção em andamento">
    <picture className="generation-animation"><img src={loadingGif} alt="Animação de criação musical" width={480} height={240}/></picture>
    <div className="state-body generation-details">
      <strong role="status">{stage}</strong>
      <p>{job?'Seu áudio está sendo produzido pelo motor local.':'Preparando o pedido para o motor local.'}</p>
      <div className="generation-times">
        <div><small>Tempo decorrido</small><b data-testid="generation-elapsed">{elapsed===null?'—':formatTime(elapsed)}</b></div>
        <div><small>Tempo restante estimado</small><b data-testid="generation-eta">{timing}</b></div>
      </div>
      <div className="indeterminate" role="progressbar" aria-label="Processamento em andamento"/>
      <p className="generation-note">{estimate?'Estimativa baseada nas últimas produções concluídas. Pode variar conforme o motor e a música.':'A previsão será calculada assim que houver histórico de produções concluídas.'}</p>
    </div>
  </section>;
}
function CheckDot(){return <span className="check-dot"/>;}

function Player({job}:{job:Job|null}){
  const audio=useRef<HTMLAudioElement>(null);
  const [playing,setPlaying]=useState(false),[time,setTime]=useState(0),[duration,setDuration]=useState(0),[volume,setVolume]=useState(0.85),[muted,setMuted]=useState(false);
  const [peaks,setPeaks]=useState<number[]|null>(null),[loading,setLoading]=useState(false),[waveError,setWaveError]=useState('');
  const [playerError,setPlayerError]=useState('');
  const waveformAbort=useRef<AbortController|null>(null);
  const fmt=job?.formats.includes('mp3')?'mp3':job?.formats[0];
  const source=job&&fmt?fileUrl(job.id,fmt):'';
  useEffect(()=>()=>waveformAbort.current?.abort(),[]);
  useEffect(()=>{if(audio.current){audio.current.volume=volume;audio.current.muted=muted;}},[volume,muted]);
  const progress=duration>0?100*time/duration:0;
  async function play(){
    if(!audio.current)return;
    if(!audio.current.paused) {audio.current.pause();return;}
    try{await audio.current.play();setPlayerError('');}catch{setPlayerError('Não foi possível reproduzir este formato de áudio. Tente baixar o arquivo.');}
  }
  function stop(){if(audio.current){audio.current.pause();audio.current.currentTime=0;setTime(0);}}
  function seek(value:number){if(audio.current&&Number.isFinite(audio.current.duration)){audio.current.currentTime=Math.max(0,Math.min(value,duration));setTime(audio.current.currentTime);}}
  async function waveform(){
    if(!source||loading)return;
    setLoading(true);setWaveError('');
    const controller=new AbortController();waveformAbort.current=controller;
    let context:AudioContext|undefined;
    try{
      const response=await fetch(source,{signal:controller.signal,cache:'no-store'});
      if(!response.ok||!response.body)throw new Error('indisponível');
      const limit=24*1024*1024;
      const reader=response.body.getReader();const chunks:Uint8Array[]=[];let length=0;
      try{while(true){const {value,done}=await reader.read();if(done)break;if(value){length+=value.byteLength;if(length>limit){await reader.cancel();throw new Error('limite');}chunks.push(value);}}}finally{reader.releaseLock();}
      const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
      if(controller.signal.aborted)return;
      context=new AudioContext();
      const data=await context.decodeAudioData(bytes.buffer);
      if(controller.signal.aborted)return;
      const bins=180;const sample=data.getChannelData(0);const step=Math.max(1,Math.floor(sample.length/bins));const values=[];
      for(let i=0;i<bins;i++){let peak=0;const end=Math.min(sample.length,(i+1)*step);for(let n=i*step;n<end;n++)peak=Math.max(peak,Math.abs(sample[n]));values.push(peak);}
      setPeaks(values);
    }catch{if(!controller.signal.aborted)setWaveError('Não foi possível analisar esta forma de onda. Arquivos maiores que 24 MB não são analisados.');}
    finally{if(context)await context.close().catch(()=>{});if(!controller.signal.aborted)setLoading(false);}
  }
  return <section className="panel player">
    <div className="panel-heading"><span className="heading-icon"><AudioLines size={18}/></span><div><h2>Arranjo e reprodução</h2><p>{job?job.title:'Selecione uma música da biblioteca'}</p></div><span className="master-tag">MASTER</span></div>
    {job&&<audio ref={audio} src={source} preload="metadata" onLoadedMetadata={e=>{setDuration(Number.isFinite(e.currentTarget.duration)?e.currentTarget.duration:0);e.currentTarget.volume=volume;e.currentTarget.muted=muted;}} onDurationChange={e=>setDuration(Number.isFinite(e.currentTarget.duration)?e.currentTarget.duration:0)} onTimeUpdate={e=>setTime(e.currentTarget.currentTime)} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)} onError={()=>setPlayerError('Não foi possível carregar o áudio selecionado.')}/>}
    <div className="transport"><div className="transport-buttons"><button disabled={!job} aria-label="Parar" title="Parar" onClick={stop}><Square size={15} fill="currentColor"/></button><button className="play-btn" disabled={!job} onClick={play} title={playing?'Pausar':'Reproduzir'} aria-label={playing?'Pausar':'Reproduzir'}>{playing?<Pause size={23} fill="currentColor"/>:<Play size={23} fill="currentColor"/>}</button></div><div className="time-display"><strong>{formatTime(time)}</strong><span> / {duration?formatTime(duration):'--:--'}</span></div><div className="transport-meta">{job?.options?.bpm?job.options.bpm+' BPM':'BPM automático'}</div></div>
    <div className="track">
      <div className="track-title"><span><AudioWaveform size={17}/> Faixa master</span><span>{job?fmt?.toUpperCase():'Sem áudio'}</span></div>
      <div className="timeline">
        <div className="ruler">{Array.from({length:5},(_,i)=><span key={i}>{duration?formatTime(duration*i/4):'–:–'}</span>)}</div>
        <div className="wave-area">
          {peaks?<div className="waveform" aria-label="Forma de onda real do áudio">{peaks.map((peak,i)=><i key={i} style={{height:Math.max(1,peak*96)+'%'}}/>)}</div>:<div className="wave-empty">{job?<><AudioWaveform size={24}/><button className="secondary-btn" onClick={waveform} disabled={loading}>{loading?'Analisando áudio…':'Analisar forma de onda'}</button></>:<><AudioWaveform size={30}/><span>Nenhum áudio selecionado</span></>}</div>}
          {job&&duration>0&&<div className="playhead" style={{left:progress+'%'}}/>}
        </div>
      </div>
      <input type="range" className="seek" aria-label="Posição de reprodução" min={0} max={duration||1} step={0.1} value={Math.min(time,duration||1)} disabled={!duration} onChange={e=>seek(Number(e.target.value))}/>
    </div>
    {(waveError||playerError)&&<p className="player-error" role="status">{waveError||playerError}</p>}
    <div className="mixer"><div className="mixer-label"><SlidersHorizontal size={16}/><div><strong>Master</strong><small>Volume de reprodução</small></div></div><button className="icon-button" disabled={!job} onClick={()=>setMuted(m=>!m)} aria-label={muted?'Ativar som':'Silenciar'}>{muted?<VolumeX size={19}/>:<Volume2 size={19}/>}</button><input type="range" min="0" max="1" step=".01" value={volume} disabled={!job} onChange={e=>setVolume(Number(e.target.value))} aria-label="Volume da faixa master"/><span className="volume-value">{Math.round(volume*100)}%</span></div>
    {job&&<div className="downloads">{job.formats.map(f=><a key={f} href={fileUrl(job.id,f)} download={job.title+'.'+f}><Download size={15}/> Baixar {f.toUpperCase()}</a>)}</div>}
  </section>;
}
const initialAccount=accountView();
createRoot(document.getElementById('root')!).render(<React.StrictMode>{initialAccount?<AccountPage initialView={initialAccount}/>:<App/>}</React.StrictMode>);
