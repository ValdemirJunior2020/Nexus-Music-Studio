import {test} from 'node:test';
import assert from 'node:assert/strict';
import handler,{spec} from '../netlify/functions/nexus-production.mjs';
import {options} from '../online-worker.mjs';
import {reserveEngine} from '../engine-lock.mjs';
const draft={title:'Original',genre:'Gospel',description:'Piano',lyrics:'Original test words',voice:'Masculina',language:'Português (BR)',bpm:'65'};
test('input validation and ACE contract',()=>{assert.equal(spec(draft).bpm,65);assert.equal(spec({...draft,voice:'Instrumental'}).lyrics,'');assert.equal(spec({...draft,lyrics:''}),null);assert.equal(spec({...draft,bpm:'500'}),null);assert.equal(options(spec(draft)).language,'pt');});
test('production API rejects unauthenticated requests, forwards session hash, worker key and bounded audio',async()=>{
 const saved={...process.env},old=globalThis.fetch,worker='w'.repeat(64),gateway='g'.repeat(64),site='https://nexus-music-studio.netlify.app',id='4b770267-436a-4407-8fd8-c3c0782e0123';
 let calls=[];globalThis.fetch=async(_,init)=>{const v=JSON.parse(init.body);calls.push(v);assert.equal(v.gateway,gateway);return Response.json({ok:true,online:true,jobs:[],job:{id},audio:'AAECAw=='});};
 const req=(route,body,headers={})=>handler(new Request(site+'/production/'+route,{method:body===undefined?'GET':'POST',headers:{origin:site,'content-type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})}));
 const cookie={cookie:'__Host-nexus_public_session='+'a'.repeat(64)};
 try{
  Object.assign(process.env,{NEXUS_PUBLIC_AUTH_ENABLED:'true',NEXUS_PUBLIC_GENERATION_ENABLED:'false',NEXUS_PUBLIC_APPS_SCRIPT_URL:'https://script.google.com/macros/s/TEST/exec',NEXUS_PUBLIC_GATEWAY_SECRET:gateway,NEXUS_WORKER_KEY:worker});
  assert.equal((await (await req('status')).json()).online,false);
  process.env.NEXUS_PUBLIC_GENERATION_ENABLED='true';
  assert.equal((await req('submit',draft)).status,401);
  assert.equal((await req('submit',draft,{...cookie,origin:'https://evil.test'})).status,403);
  assert.equal((await req('claim',{ready:true})).status,401);
  assert.equal(calls.length,0);
  assert.equal((await req('submit',{...draft,owner:'evil'},cookie)).status,202);assert.equal(calls.at(-1).job.owner,undefined);assert.match(calls.at(-1).session,/^[0-9a-f]{64}$/);assert.notEqual(calls.at(-1).session,'a'.repeat(64));
  const auth={authorization:'Bearer '+worker};assert.equal((await req('claim',{ready:true},auth)).status,200);
  assert.equal((await req('finish',{id,lease:id,audio:'AAECAw=='},auth)).status,200);
  assert.equal((await req('audio?id='+id,undefined,cookie)).status,200);
  assert.equal((await req('audio?id='+id)).status,401);
 }finally{globalThis.fetch=old;for(const k of Object.keys(process.env))if(!(k in saved))delete process.env[k];Object.assign(process.env,saved);}
});
test('exclusive engine lock',async()=>{const release=await reserveEngine();assert.ok(release);try{assert.equal(await reserveEngine(),null);}finally{await release();}const again=await reserveEngine();assert.ok(again);await again();});
