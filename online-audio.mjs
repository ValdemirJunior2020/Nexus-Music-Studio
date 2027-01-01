import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,writeFile,readFile,stat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';

const run=promisify(execFile);
export const MAX_ONLINE_AUDIO=3*1024*1024;
export const MAX_SOURCE_AUDIO=64*1024*1024;
const rates=[160,128,112,96,80,64];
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
  for(const bitrate of selected){
   try{
    await run(ffmpeg,['-hide_banner','-loglevel','error','-nostdin','-y','-i',input,'-map','0:a:0','-map_metadata','-1','-c:a','libmp3lame','-b:a',bitrate+'k','-threads','1',output],opts);
   }catch(e){if(e.code==='ENOENT')throw Error('FFmpeg not found. Set FFMPEG_PATH or add ffmpeg.exe to PATH.');throw Error('FFmpeg could not encode the audio.');}
   const size=(await stat(output)).size;
   if(size>0&&size<=maxBytes)return {audio:await readFile(output),bitrate};
  }
  throw Error('Audio is too long for the 3 MiB online beta at 64 kbps. Original was kept locally.');
 }finally{await rm(folder,{recursive:true,force:true});}
}
