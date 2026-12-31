import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, rm, readdir, readFile, mkdir, writeFile, truncate} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const base = 'http://127.0.0.1:8787';
let root, studio, fixture;
let allowGeneration=false;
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
    if(q.url==='/api/identity') return setTimeout(()=>r.end(JSON.stringify({service:allowGeneration?'acemusic':'test-only'})),300);
    if(allowGeneration&&q.url==='/api/sessions'&&q.method==='POST'){q.resume();return r.end(JSON.stringify({id:'timed-fixture'}));}
    if(allowGeneration&&q.url==='/api/sessions/timed-fixture')return r.end(JSON.stringify({status:'complete',options:{duration:1}}));
    if(allowGeneration&&q.url==='/api/sessions/timed-fixture/wav'){r.setHeader('Content-Type','audio/wav');return r.end(Buffer.alloc(44));}
    r.statusCode=503; r.end('{}');
  });
  await new Promise(resolve=>fixture.listen(0,'127.0.0.1',resolve));
  studio=spawn(process.execPath,['studio.mjs'],{
    cwd:repo,env:{...process.env, NEXUS_AUTH_ENABLED:"false", MUSIC_LIBRARY:root, ACE_PORT:String(fixture.address().port)},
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
test('classic interface remains accessible and built frontend assets are served',async()=>{
  const classic=await request('/classico');assert.equal(classic.status,200);
  assert.match(await classic.text(),/Create a song/);
  const home=await (await request('/')).text();
  const assets=[...home.matchAll(/(?:src|href)="(\/studio\/assets\/[^"]+)"/g)].map(m=>m[1]);
  if(assets.length){
    assert.match(home,/lang="pt-BR"/);
    for(const url of assets){const r=await request(url);assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/javascript|text\/css/);}
  }
  for(const route of ['/entrar','/cadastro','/conta','/esqueci-senha','/redefinir-senha']){const r=await request(route);assert.equal(r.status,200);}
  assert.equal((await request('/studio/assets/nonexistent.js')).status,404);
  assert.equal((await request('/studio/assets/invalid.json')).status,404);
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
  const body={title:'Smoke test',genre:'test',language:'en',voice:'Male vocal',prompt:'Admission test only',lyrics:'  Test text only\n\n'};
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
  assert.equal(meta.options.lyrics,body.lyrics);
  assert.equal(await readFile(path.join(job.folder,'Lyrics.txt'),'utf8'),body.lyrics);
});

test('accounts default disabled and origin guard applies',async()=>{
  assert.deepEqual(await (await request('/auth/config')).json(),{enabled:false,googleEnabled:false});
  assert.equal((await request('/auth/directory',{})).status,503);
  assert.equal((await request('/auth/directory',{}, {Origin:'https://example.invalid'})).status,403);
});


test('cancelled audio transfer does not terminate the studio',async()=>{
  const id='00000000-0000-4000-8000-000000000123',title='Stream test';
  const folder=path.join(root,'test',title,'synthetic');
  await mkdir(folder,{recursive:true});
  const audio=path.join(folder,title+'.wav');
  await writeFile(audio,Buffer.alloc(0));
  // Sparse zero-filled fixture, large enough that cancelling after the first chunk interrupts pipeline.
  await truncate(audio,32*1024*1024);
  await writeFile(path.join(folder,'Song-settings.json'),JSON.stringify({id,title,genre:'test',status:'complete',formats:['wav']}));
  await (await request('/library')).json();
  const url=base+'/jobs/'+id+'/wav';
  await new Promise((resolve,reject)=>{
    const q=http.get(url,r=>{
      assert.equal(r.statusCode,200);
      r.once('data',()=>{r.destroy();resolve();});
      r.once('error',e=>{if(e.code!=='ECONNRESET')reject(e);});
    });
    q.once('error',e=>{if(e.code!=='ECONNRESET')reject(e);});
  });
  await wait(250);
  assert.equal(studio.exitCode,null,'studio process must remain alive');
  const health=await request('/health');
  assert.equal(health.status,200);
  assert.equal((await health.json()).engine.readiness,'test-only');
  // A later completed transfer still works.
  await truncate(audio,1024);
  const response=await request('/jobs/'+id+'/wav');
  assert.equal(response.status,200);
  assert.equal((await response.arrayBuffer()).byteLength,1024);
});

test('loading GIF is served and successful jobs record real elapsed timestamps',async()=>{
  const assetNames=await readdir(path.join(repo,'web','dist','assets'));
  const gif=assetNames.find(n=>/^nexus-music-loading-.*\.gif$/.test(n));
  assert.ok(gif,'GIF included in studio build');
  const img=await request('/studio/assets/'+gif);
  assert.equal(img.status,200);assert.equal(img.headers.get('content-type'),'image/gif');
  assert.equal(Buffer.from(await img.arrayBuffer()).subarray(0,6).toString(),'GIF89a');
  allowGeneration=true;
  try{
    const created=await request('/generate',{title:'Timed generation fixture',genre:'test',language:'en',voice:'Instrumental',prompt:'Silence fixture only'});
    assert.equal(created.status,202);const job=await created.json();assert.ok(Number.isFinite(job.startedAt));
    let state;
    for(let n=0;n<100;n++){state=await (await request('/jobs/'+job.id)).json();if(state.status==='complete'&&state.finishedAt)break;await wait(50);}
    assert.equal(state.status,'complete');assert.ok(state.finishedAt>=state.startedAt);assert.deepEqual(state.formats,['wav']);
    let meta;for(let n=0;n<50;n++){try{meta=JSON.parse(await readFile(path.join(job.folder,'Song-settings.json'),'utf8'));if(meta.finishedAt)break;}catch{}await wait(50);}
    assert.equal(meta.finishedAt,state.finishedAt);assert.equal(meta.startedAt,state.startedAt);
  }finally{allowGeneration=false;}
});
