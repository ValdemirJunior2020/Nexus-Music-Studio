import {execFile} from 'node:child_process';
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
export async function fitOnlineMp3(source,{ffmpeg=process.env.FFMPEG_PATH||'ffmpeg',ffprobe=process.env.FFPROBE_PATH||'ffprobe',maxBytes=MAX_ONLINE_AUDIO}={}){
 if(!Buffer.isBuffer(source)||!source.length||source.length>MAX_SOURCE_AUDIO)throw Error('Invalid source audio size');
 if(source.length<=maxBytes)return {audio:source,bitrate:null};
 const folder=await mkdtemp(path.join(tmpdir(),'nexus-online-audio-'));
 const input=path.join(folder,'source.mp3'),output=path.join(folder,'online.mp3');
 const opts={timeout:120000,windowsHide:true,maxBuffer:128*1024};
 try{
  await writeFile(input,source);
  let duration=0;
  try{const r=await run(ffprobe,['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',input],opts);duration=Number(r.stdout.trim());}catch{}
  // Leave headroom for MP3 headers; never truncate the song or use a duration cap.
  const ceiling=duration>0?Math.floor(maxBytes*8*.96/duration/1000):Infinity;
  const selected=rates.filter(r=>r<=ceiling);
  if(!selected.length)throw Error('Audio is too long for the 3 MiB online beta at 64 kbps. Original was kept locally.');
  const encoders=await getMp3Encoders(ffmpeg);
  if(!encoders.length)throw Error('No supported MP3 encoder found in FFmpeg. Original was kept locally.');
  let encoded=false;
  for(const bitrate of selected){
   for(const encoder of encoders){
    try{
     await run(ffmpeg,['-hide_banner','-loglevel','error','-nostdin','-y','-i',input,'-map','0:a:0','-map_metadata','-1','-c:a',encoder,'-b:a',bitrate+'k',...(encoder==='mp3_mf'?['-ar','44100','-ac','2']:[]),'-threads','1',output],opts);
    }catch(e){if(e.code==='ENOENT'||e.killed)throw Error('FFmpeg unavailable or encoding timed out. Original was kept locally.');continue;}
    encoded=true;
    const size=(await stat(output)).size;
    if(size>0&&size<=maxBytes)return {audio:await readFile(output),bitrate,encoder};
   }
  }
  if(!encoded)throw Error('FFmpeg could not encode with the installed MP3 encoders. Original was kept locally.');
  throw Error('Audio is too long for the 3 MiB online beta at 64 kbps. Original was kept locally.');
 }finally{await rm(folder,{recursive:true,force:true});}
}
