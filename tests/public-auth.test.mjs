import {test} from 'node:test';
import assert from 'node:assert/strict';
import handler,{normalizePhone} from '../netlify/functions/nexus-public-auth.mjs';
test('public gateway: disabled, signup, login, session, logout, authorization and rate limit',async()=>{
  const oldFetch=globalThis.fetch;
  const env=process.env;
  const keys=['NEXUS_PUBLIC_AUTH_ENABLED','NEXUS_PUBLIC_APPS_SCRIPT_URL','NEXUS_PUBLIC_GATEWAY_SECRET'];
  const previous=Object.fromEntries(keys.map(k=>[k,env[k]]));
  const secret='test-only-secret-'.repeat(5), password='My Test Password 2026!', email='test@example.com';
  const users=new Map(),sessions=new Map();let limit=false;
  const site='https://nexus-music-studio.netlify.app';
  const user={id:'id-1',name:'Teste',email,phone:'+15550100123',phoneVerified:false,method:'EMAIL_V2',verified:false};
  globalThis.fetch=async(_url,init)=>{
    const d=JSON.parse(init.body);assert.equal(d.gateway,secret);assert.ok(!init.body.includes(password),'raw password sent upstream');
    let out={ok:false};
    switch(d.action){
      case 'permit':out={ok:!limit,user:d.kind==='login'?users.get(d.email):null};break;
      case 'register': if(!users.has(d.email)){assert.equal(d.phone,user.phone);assert.match(d.hash,/^[a-f0-9]{64}$/);assert.match(d.salt,/^[a-f0-9]{64}$/);users.set(d.email,{id:user.id,hash:d.hash,salt:d.salt});sessions.set(d.session,user);out={ok:true,user};}break;
      case 'login':sessions.set(d.session,user);out={ok:true,user};break;
      case 'session':out=sessions.has(d.session)?{ok:true,user:sessions.get(d.session)}:{ok:false};break;
      case 'logout':sessions.delete(d.session);out={ok:true};break;
    }
    return Response.json(out);
  };
  const request=(route,body,cookie,origin=site)=>handler(new Request(site+'/auth/'+route,{...(body===undefined?{}:{method:'POST',body:JSON.stringify(body),headers:{'content-type':'application/json',origin,...(cookie?{cookie}:{})}}),...(body===undefined&&cookie?{headers:{cookie}}:{})}),{ip:'192.0.2.1'});
  try{
    env.NEXUS_PUBLIC_AUTH_ENABLED='false';
    assert.equal((await (await request('config')).json()).enabled,false);
    assert.equal((await request('signup',{})).status,503);
    env.NEXUS_PUBLIC_AUTH_ENABLED='true';env.NEXUS_PUBLIC_APPS_SCRIPT_URL='https://script.google.com/macros/s/TEST/exec';env.NEXUS_PUBLIC_GATEWAY_SECRET=secret;
    assert.equal((await (await request('config')).json()).enabled,true);
    const reg={email,password,name:'Teste',phone:'+1 (555) 010-0123',accepted:true};
    assert.equal((await request('signup',reg,null,'https://evil.example')).status,403);
    assert.equal((await request('signup',{...reg,phone:''})).status,400);
    assert.equal((await request('signup',{...reg,phone:'=1+1'})).status,400);
    let r=await request('signup',reg);
    assert.equal(r.status,200);assert.deepEqual((await r.json()).user,user);
    const setCookie=r.headers.get('set-cookie');assert.match(setCookie,/HttpOnly; Secure; SameSite=Lax/);const cookie=setCookie.split(';')[0];
    assert.deepEqual((await (await request('session',undefined,cookie)).json()).user,user);
    assert.equal((await request('signup',reg)).status,409);
    assert.equal((await request('login',{email,password:'wrong-password-123'})).status,401);
    r=await request('login',{email,password});assert.equal(r.status,200);
    assert.equal((await request('logout',{},cookie)).status,200);
    assert.equal((await (await request('session',undefined,cookie)).json()).user,null);
    limit=true;assert.equal((await request('login',{email,password})).status,429);
  }finally{globalThis.fetch=oldFetch;for(const k of keys)if(previous[k]===undefined)delete env[k];else env[k]=previous[k];}
});

test('phone formatting supports Brazilian and US country codes without formula injection',()=>{assert.equal(normalizePhone('+55 (11) 99999-0000'),'+5511999990000');assert.equal(normalizePhone('+1 561 555-0123'),'+15615550123');for(const x of ['','12345','+0123456789','+1=SUM(1)','+1 234 567 890 123 456','+1 234\n5678'])assert.equal(normalizePhone(x),null);});
