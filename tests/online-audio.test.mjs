import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fitOnlineMp3,MAX_ONLINE_AUDIO,availableMp3Encoders,getMp3Encoders} from '../online-audio.mjs';
const run=promisify(execFile);
test('small audio is passed through unchanged',async()=>{const audio=Buffer.from([1,2,3]);const r=await fitOnlineMp3(audio);assert.equal(r.audio,audio);assert.equal(r.bitrate,null);});
test('recognizes native Windows and portable encoders',()=>{assert.deepEqual(availableMp3Encoders(' A....D mp3_mf  MP3 via MediaFoundation (codec mp3)\n A....D libmp3lame  MP3 encoder'),['libmp3lame','mp3_mf']);assert.deepEqual(availableMp3Encoders(' A..... aac  AAC'),[]);});
test('large silent MP3 is compressed within limit, without trimming duration',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'nexus-online-test-'));
 try{
  const source=path.join(dir,'source.mp3'),result=path.join(dir,'result.mp3');
  const [encoder]=await getMp3Encoders();assert.ok(encoder,'No MP3 encoder available');
  await run('ffmpeg',['-v','error','-f','lavfi','-i','anullsrc=r=44100:cl=stereo','-t','220','-c:a',encoder,'-b:a','192k','-ar','44100','-ac','2','-y',source],{timeout:120000});
  const original=await readFile(source);assert.ok(original.length>MAX_ONLINE_AUDIO);
  const fitted=await fitOnlineMp3(original);assert.ok(fitted.audio.length<=MAX_ONLINE_AUDIO);assert.ok(fitted.bitrate>=64);
  await writeFile(result,fitted.audio);
  const probe=async p=>Number((await run('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',p])).stdout.trim());
  assert.ok(Math.abs(await probe(source)-await probe(result))<.2);
 }finally{await rm(dir,{recursive:true,force:true});}
});
