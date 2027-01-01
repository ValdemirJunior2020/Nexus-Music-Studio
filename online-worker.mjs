import {pathToFileURL} from 'node:url';
import {mkdir,writeFile,unlink} from 'node:fs/promises';
import {MAX_SOURCE_AUDIO,fitOnlineMp3,makePreviewMp3} from './online-audio.mjs';
import {reserveEngine,lockPath} from './engine-lock.mjs';
const site=process.env.NEXUS_SANDBOX_WORKER_SITE||'https://nexus-music-studio.netlify.app';
const sandbox=!!process.env.NEXUS_SANDBOX_WORKER_SITE;
const ace='http://127.0.0.1:'+(process.env.ACE_PORT||23765);
const key=process.env.NEXUS_WORKER_KEY||'';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

async function request(url,options={},timeout=25000){const r=await fetch(url,{...options,signal:AbortSignal.timeout(timeout)});if(!r.ok)throw Error('HTTP '+r.status);return r;}
async function cloud(action,data){return (await request(site+'/production/'+action,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(data)})).json();}
async function local(p,data){return (await request(ace+p,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})).json();}
export function options(s){return {caption:[s.genre,s.voice,s.language==='Português (BR)'?'clear native Brazilian Portuguese singing':s.language==='Español'?'clear Spanish singing':'clear English singing',s.description].join(', '),lyrics:s.voice==='Instrumental'?'':s.lyrics,abc:true,language:({'Português (BR)':'pt',English:'en',Español:'es'})[s.language],...(s.bpm?{bpm:s.bpm}:{})};}
async function ready(){try{const [id,info,studio]=await Promise.all([local('/api/identity'),local('/api/info'),request('http://127.0.0.1:8787/health').then(r=>r.json())]);return studio.onlineWorkerCompatible===true&&id.service==='acemusic'&&info.readiness==='ready'&&Array.isArray(info.queued)&&info.queued.length===0;}catch{return false;}}
async function jobRun(job){
 let safeToRelease=false;
 try{
  if(sandbox!==!!job.previewRequired){safeToRelease=true;throw Error('Worker and job mode mismatch');}
  console.log('Produzindo pedido',job.id);const session=await local('/api/sessions',options(job.spec));
  if(!/^[a-zA-Z0-9_-]+$/.test(session.id||''))throw Error('Invalid session');
  console.log('Sessão ACE:',session.id);
  const start=Date.now();let beat=0;
  for(;;){
   const s=await local('/api/sessions/'+session.id);
   if(s.status==='complete'){safeToRelease=true;break;}
   if(['failed','stopped','paused'].includes(s.status)){safeToRelease=true;throw Error('Engine ended');}
   if(Date.now()-start>30*60000)throw Error('Generation timeout');
   if(Date.now()-beat>40000){await cloud('heartbeat',{ready:true}).catch(()=>{});beat=Date.now();}
   await sleep(3000);
  }
  const response=await request(ace+'/api/sessions/'+session.id+'/mp3',{},120000);
  const chunks=[];let size=0;for await(const part of response.body){size+=part.length;if(size>MAX_SOURCE_AUDIO)throw Error('Audio exceeds 64 MiB source limit');chunks.push(part);}
  if(!size)throw Error('Empty audio');
  if(!/^[0-9a-f-]{36}$/.test(job.id))throw Error('Invalid job ID');
  const source=Buffer.concat(chunks),folder=new URL('./private/online-audio/',import.meta.url),backup=new URL(job.id+'.mp3',folder);
  await mkdir(folder,{recursive:true});await writeFile(backup,source,{flag:'wx'});
  console.log('Áudio original:',(size/1048576).toFixed(2),'MiB. Preparando envio.');
  if(job.previewRequired){
   if(!sandbox)throw Error('Preview jobs require an isolated sandbox worker');
   const preview=await makePreviewMp3(source);
   const v=await cloud('finish_preview',{id:job.id,lease:job.lease,audio:preview.audio.toString('base64')});
   if(!v.ok)throw Error('Preview upload failed');
  }else if(sandbox)throw Error('Sandbox must require preview');
  const fitted=await fitOnlineMp3(source);
  console.log('MP3 para envio:',(fitted.audio.length/1048576).toFixed(2),'MiB',fitted.bitrate?fitted.bitrate+' kbps ('+fitted.encoder+')':'original');
  const payload={id:job.id,lease:job.lease,audio:fitted.audio.toString('base64')};
  let delivered=false;for(let i=0;i<3;i++){try{const v=await cloud('finish',payload);if(v.ok){delivered=true;break;}}catch{}await sleep(5000);}
  if(!delivered)throw Error('Upload unsuccessful; original saved in private/online-audio');await unlink(backup).catch(()=>{});console.log('Pedido concluído',job.id);
 }catch(e){console.error('Pedido não concluído:',e.message);await cloud('fail',{id:job.id,lease:job.lease}).catch(()=>{});}
 return safeToRelease;
}
async function main(){
 if(sandbox&&(!/^https:\/\/[a-z0-9-]+\.netlify\.app$/.test(site)||site==='https://nexus-music-studio.netlify.app'))throw Error('Use only a separate sandbox site.');
 if(key.length<48)throw Error('Configure NEXUS_WORKER_KEY em .env.worker.');
 console.log('Nexus Online Worker — conexão HTTPS de saída. Ctrl+C para parar.');
 while(true){
  let release=null,uncertain=false;
  try{
   if(await ready())release=await reserveEngine();
   if(!release){await cloud('heartbeat',{ready:false});}
   else{
    const v=await cloud('claim',{ready:true});
    if(v.job){uncertain=true;const done=await jobRun(v.job);if(!done){console.error('Estado do motor incerto. Worker parado; confira o ACE antes de liberar:',lockPath);return;}uncertain=false;}
   }
  }catch(e){console.error('Conexão indisponível:',e.message);}
  finally{if(release&&!uncertain)await release();}
  await sleep(30000);
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){main().catch(e=>{console.error(e.message);process.exitCode=1;});}
