import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,writeFile,readFile,stat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';

const run=promisify(execFile);
export const MAX_ONLINE_AUDIO=3*1024*1024;
export const MAX_SOURCE_AUDIO=64*1024*1024;
const rates=[160,128,112,96,80,64];
export function availableMp3Encoders(list){
 const names=new Set(String(list).split(/\r?\n/).map(line=>line.match(/^\s*A\S*\s+(\S+)\s/)?.[1]).filter(Boolean));
 return ['libmp3lame','mp3_mf','libshine'].filter(name=>names.has(name));
}
export async function getMp3Encoders(ffmpeg=process.env.FFMPEG_PATH||'ffmpeg'){
 try{const r=await run(ffmpeg,['-hide_banner','-encoders'],{timeout:15000,windowsHide:true,maxBuffer:256*1024});return availableMp3Encoders(r.stdout+'\n'+r.stderr);}
 catch(e){if(e.code==='ENOENT')throw Error('FFmpeg not found. Set FFMPEG_PATH or add ffmpeg.exe to PATH.');throw Error('Unable to inspect FFmpeg audio encoders.');}
}
// Decode to low-rate mono PCM, counting samples without writing another audio file.
// Native MP3 encoders can produce misleading header-based duration estimates.
export async function decodedAudioSeconds(input,ffmpeg=process.env.FFMPEG_PATH||'ffmpeg'){
 return new Promise((resolve,reject)=>{
  const child=spawn(ffmpeg,['-hide_banner','-loglevel','error','-nostdin','-i',input,'-map','0:a:0','-c:a','pcm_s16le','-ac','1','-ar','8000','-f','s16le','pipe:1'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
  let bytes=0,err='',timedOut=false;
  const timer=setTimeout(()=>{timedOut=true;child.kill();},120000);
  child.stdout.on('data',chunk=>{bytes+=chunk.length;});
  child.stderr.on('data',chunk=>{if(err.length<500)err+=chunk.toString().slice(0,500);});
  child.on('error',e=>{clearTimeout(timer);reject(e);});
  child.on('close',code=>{clearTimeout(timer);if(code===0&&bytes>0&&!timedOut)resolve(bytes/16000);else reject(Error('Audio duration decode failed: '+(timedOut?'timeout':err||code)));});
 });
}
export async function fitOnlineMp3(source,{ffmpeg=process.env.FFMPEG_PATH||'ffmpeg',maxBytes=MAX_ONLINE_AUDIO}={}){
 if(!Buffer.isBuffer(source)||!source.length||source.length>MAX_SOURCE_AUDIO)throw Error('Invalid source audio size');
 if(source.length<=maxBytes)return {audio:source,bitrate:null};
 const folder=await mkdtemp(path.join(tmpdir(),'nexus-online-audio-'));
 const input=path.join(folder,'source.mp3'),output=path.join(folder,'online.mp3');
 const opts={timeout:120000,windowsHide:true,maxBuffer:128*1024};
 try{
  await writeFile(input,source);
  const duration=await decodedAudioSeconds(input,ffmpeg);
  // Leave headroom for MP3 headers; never truncate the song or use a duration cap.
  const ceiling=duration>0?Math.floor(maxBytes*8*.96/duration/1000):Infinity;
  const selected=rates.filter(r=>r<=ceiling);
  if(!selected.length)throw Error('Audio is too long for the 3 MiB online beta at 64 kbps. Original was kept locally.');
  const encoders=await getMp3Encoders(ffmpeg);
  if(!encoders.length)throw Error('No supported MP3 encoder found in FFmpeg. Original was kept locally.');
  let encoded=false,durationMismatch=null;
  for(const bitrate of selected){
   for(const encoder of encoders){
    try{
     await run(ffmpeg,['-hide_banner','-loglevel','error','-nostdin','-y','-i',input,'-map','0:a:0','-map_metadata','-1','-c:a',encoder,'-b:a',bitrate+'k',...(encoder==='mp3_mf'?['-ar','44100','-ac','2']:[]),'-threads','1',output],opts);
    }catch(e){if(e.code==='ENOENT'||e.killed)throw Error('FFmpeg unavailable or encoding timed out. Original was kept locally.');continue;}
    encoded=true;
    const size=(await stat(output)).size;
    if(size>0&&size<=maxBytes){
     const measured=await decodedAudioSeconds(output,ffmpeg);
     if(Math.abs(measured-duration)>.25){durationMismatch=measured;continue;}
     return {audio:await readFile(output),bitrate,encoder};
    }
   }
  }
  if(durationMismatch!==null)throw Error('Encoded audio duration mismatch ('+duration.toFixed(3)+'s -> '+durationMismatch.toFixed(3)+'s). Original was kept locally.');
  if(!encoded)throw Error('FFmpeg could not encode with the installed MP3 encoders. Original was kept locally.');
  throw Error('Audio is too long for the 3 MiB online beta at 64 kbps. Original was kept locally.');
 }finally{await rm(folder,{recursive:true,force:true});}
}

// Encode a separate preview; NEVER send the full MP3 as a preview.
// Short songs expose at most half so there is still something to unlock.
export async function makePreviewMp3(source,{ffmpeg=process.env.FFMPEG_PATH||'ffmpeg'}={}){
 if(!Buffer.isBuffer(source)||!source.length||source.length>MAX_SOURCE_AUDIO)throw Error('Invalid preview source');
 const dir=await mkdtemp(path.join(tmpdir(),'nexus-preview-')),input=path.join(dir,'source.mp3'),output=path.join(dir,'preview.mp3');
 try{
  await writeFile(input,source);
  const duration=await decodedAudioSeconds(input,ffmpeg),seconds=Math.min(59.7,duration<=60?duration/2:duration-.5);
  if(seconds<1)throw Error('Song too short for preview');
  for(const encoder of await getMp3Encoders(ffmpeg)){
   try{
    await run(ffmpeg,['-hide_banner','-loglevel','error','-nostdin','-y','-i',input,'-map','0:a:0','-map_metadata','-1','-t',seconds.toFixed(3),'-c:a',encoder,'-b:a','96k','-ar','44100','-ac','2',output],{timeout:120000,windowsHide:true,maxBuffer:128*1024});
    const measured=await decodedAudioSeconds(output,ffmpeg),data=await readFile(output);
    if(measured<=60&&measured<duration&&Math.abs(measured-seconds)<.3&&data.length>0&&data.length<=1024*1024)return {audio:data,seconds:measured};
   }catch{}
  }
  throw Error('Unable to produce verified 60-second preview');
 }finally{await rm(dir,{recursive:true,force:true});}
}
