import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, rm, readdir, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const base = 'http://127.0.0.1:8787';
let root, studio, fixture;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function request(route, body, headers = {}) {
  return fetch(base + route, body === undefined ? {headers} : {
    method:'POST', headers:{'Content-Type':'application/json', Origin:base, ...headers},
    body:JSON.stringify(body)
  });
}
before(async () => {
  // Never target a running personal studio or real music engine.
  const probe=http.createServer();
  await new Promise((resolve,reject) => {
    probe.once('error', reject);
    probe.listen(8787,'127.0.0.1',resolve);
  });
  await new Promise(resolve=>probe.close(resolve));
  root = await mkdtemp(path.join(tmpdir(),'nexus-smoke-'));
  fixture = http.createServer((q,r) => {
    // Deliberately refuses generation: verifies admission, not AI/audio quality.
    r.setHeader('Content-Type','application/json');
    if(q.url==='/api/info') return r.end(JSON.stringify({readiness:'test-only'}));
    if(q.url==='/api/identity') return setTimeout(()=>r.end(JSON.stringify({service:'test-only'})),300);
    r.statusCode=503; r.end('{}');
  });
  await new Promise(resolve=>fixture.listen(0,'127.0.0.1',resolve));
  studio=spawn(process.execPath,['studio.mjs'],{
    cwd:repo,env:{...process.env, MUSIC_LIBRARY:root, ACE_PORT:String(fixture.address().port)},
    stdio:['ignore','pipe','pipe']
  });
  const ready = new Promise((resolve,reject) => {
    studio.stdout.on('data', d=>{if(String(d).includes('http://127.0.0.1:8787'))resolve();});
    studio.once('error',reject);
    studio.once('exit',code=>reject(new Error('Studio exited before ready: '+code)));
  });
  let timeout;
  try {
    await Promise.race([ready,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error('Studio startup timeout')),5000);})]);
  } finally { clearTimeout(timeout); }
});
after(async()=>{
  try {
    if(studio && studio.exitCode===null && studio.signalCode===null){
      const done=once(studio,'exit');studio.kill();await done;
    }
  } finally {
    if(fixture) await new Promise(resolve=>{fixture.close(resolve);fixture.closeAllConnections();});
    if(root) await rm(root,{recursive:true,force:true});
  }
});
test('existing local UI loads',async()=>{
  const r=await request('/');assert.equal(r.status,200);assert.match(await r.text(),/NEXUS MUSIC STUDIO/);
});
test('foreign host is denied',async()=>{
  const status=await new Promise((resolve,reject)=>{const q=http.get(base+'/',{headers:{Host:'example.invalid'}},r=>{r.resume();resolve(r.statusCode);});q.once('error',reject);});assert.equal(status,403);
});
test('foreign origin cannot submit jobs',async()=>{
  const r=await request('/generate',{}, {Origin:'https://example.invalid'});assert.equal(r.status,403);
});
test('isolated library starts empty',async()=>{
  const r=await request('/library');assert.equal(r.status,200);assert.deepEqual(await r.json(),[]);
});
test('empty prompt and missing vocals lyrics are rejected without files',async()=>{
  const a=await request('/generate',{voice:'Instrumental',prompt:''});assert.equal(a.status,500);
  const b=await request('/generate',{voice:'Male vocal',prompt:'test',lyrics:''});assert.equal(b.status,500);
  assert.deepEqual(await readdir(root),[]);
});
test('concurrent submissions admit exactly one job; invalid engine fails safely',async()=>{
  const body={title:'Smoke test',genre:'test',language:'en',voice:'Instrumental',prompt:'Admission test only'};
  const responses=await Promise.all(Array.from({length:12},()=>request('/generate',body)));
  assert.deepEqual(responses.map(r=>r.status).sort((a,b)=>a-b),[202,...Array(11).fill(409)]);
  const job=await responses.find(r=>r.status===202).json();
  let state;
  for(let n=0;n<60;n++){
    state=await (await request('/jobs/'+job.id)).json();
    if(state.status==='failed')break;
    await wait(50);
  }
  assert.equal(state.status,'failed');
  assert.match(state.error,/Wrong service/);
  let meta;
  for(let n=0;n<60;n++){
    try { meta=JSON.parse(await readFile(path.join(job.folder,'Song-settings.json'),'utf8')); } catch {}
    if(meta?.status==='failed')break;
    await wait(50);
  }
  assert.equal(meta.status,'failed');
  assert.equal(meta.id,job.id);
  assert.deepEqual(meta.formats,[]);
});
