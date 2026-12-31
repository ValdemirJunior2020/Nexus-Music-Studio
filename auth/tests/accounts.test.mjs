import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAccountRouter,hashPassword,verifyPassword,loadAccounts} from '../accounts.mjs';
import {createDirectory,HEADER,checkPermissions} from '../directory.mjs';
import {Readable} from 'node:stream';
const service='nexus-directory@example.iam.gserviceaccount.com',permissions=[{type:'user',role:'owner'},{type:'user',role:'writer',emailAddress:service}];
function fixture(){
  const rows=[HEADER];let perms=permissions;
  const request=async o=>{if(o.url.includes('/permissions'))return {data:{permissions:perms}};
    if(!o.url.includes('/values/'))return {data:{sheets:[{properties:{title:'Cadastros',gridProperties:{rowCount:1000,columnCount:12}}}]}};
    if(o.method==='PUT'){assert.equal(o.params.valueInputOption,'RAW');const i=Number(o.data.range.match(/A(\d+):/)[1])-1;rows[i]=o.data.values[0];return {data:{}};}return {data:{values:structuredClone(rows)}};};
  return {rows,directory:createDirectory({request,sheetId:'fake',serviceEmail:service}),set perms(p){perms=p;}};
}
async function call(router,path,body,cookie=''){
  const q=Object.assign(Readable.from([JSON.stringify(body||{})]),{method:body===undefined?'GET':'POST',url:path,headers:{cookie},socket:{remoteAddress:'local'}});
  let status,data,headers;const r={writeHead(s,h){status=s;headers=h;},end(raw){data=raw?JSON.parse(raw):null;}};
  await router(q,r);return {status,data,headers};
}
const pw='Synthetic-test-123!',email='test@example.invalid',signup={name:'Test',email,password:pw,accepted:true};
const getCookie=r=>r.headers['Set-Cookie'].split(';')[0];
test('salted hashes verify without storing plaintext',async()=>{const a=await hashPassword(pw),b=await hashPassword(pw);assert.notEqual(a,b);assert.equal(a.includes(pw),false);assert.equal(await verifyPassword(pw,a),true);assert.equal(await verifyPassword('wrong',a),false);});
test('signup writes once, login checks password, logout revokes session',async()=>{const f=fixture(),router=createAccountRouter({directory:f.directory});
  const r=await call(router,'/auth/signup',signup);assert.equal(r.status,201);assert.equal(f.rows.length,2);assert.equal(f.rows[1][3],false);assert.equal(await verifyPassword(pw,f.rows[1][10]),true);assert.equal(JSON.stringify(r.data).includes('scrypt'),false);
  const c=getCookie(r);assert.equal((await call(router,'/auth/session',undefined,c)).data.user.email,email);
  assert.equal((await call(router,'/auth/signup',signup)).status,409);
  assert.equal((await call(router,'/auth/login',{email,password:'wrong'})).status,401);assert.equal((await call(router,'/auth/login',{email,password:pw})).status,200);assert.equal(f.rows.length,2);
  await call(router,'/auth/logout',{},c);assert.equal((await call(router,'/auth/session',undefined,c)).data.user,null);
});
test('Google first sign-in verifies identity, binds state and avoids duplicate rows',async()=>{const f=fixture();let state;const oauth={start:s=>{state=s;return 'https://accounts.google.com/test';},exchange:async()=>({sub:'google-test',email,email_verified:true,name:'Test'})};
  const router=createAccountRouter({directory:f.directory,oauth});const init=await call(router,'/auth/google/start',{accepted:true});const c=getCookie(init);
  const invalid=await call(router,'/auth/google/callback?state=wrong&code=test',undefined,c);assert.equal(invalid.status,303);assert.equal(f.rows.length,1);
  for(let i=0;i<2;i++){const start=await call(router,'/auth/google/start',{accepted:true});const result=await call(router,'/auth/google/callback?state='+state.state+'&code=test',undefined,getCookie(start));assert.equal(result.headers.Location,'/conta');}
  assert.equal(f.rows.length,2);assert.equal(f.rows[1][11],'google-test');assert.equal(f.rows[1][10],'');assert.equal(f.rows[1][3],true);
});
test('Google cannot take over password account by email without password session',async()=>{const f=fixture();let state;const oauth={start:s=>{state=s;return 'https://accounts.google.com/test';},exchange:async()=>({sub:'google-test',email,email_verified:true,name:'Test'})};const router=createAccountRouter({directory:f.directory,oauth});
  const signed=await call(router,'/auth/signup',signup),session=getCookie(signed);
  const start=await call(router,'/auth/google/start',{accepted:true});const refused=await call(router,'/auth/google/callback?state='+state.state+'&code=test',undefined,getCookie(start));assert.equal(refused.headers.Location,'/entrar?erro=conta');
  const link=await call(router,'/auth/google/start',{accepted:true},session);const linked=await call(router,'/auth/google/callback?state='+state.state+'&code=test',undefined,session+'; '+getCookie(link));assert.equal(linked.headers.Location,'/conta');assert.equal(f.rows.length,2);assert.equal(f.rows[1][8],'Google + E-mail');
});
test('sheet permissions fail closed; no credentials means disabled',async()=>{checkPermissions(permissions,service);assert.throws(()=>checkPermissions([...permissions,{type:'anyone',role:'reader'}],service));const f=fixture();f.perms=[...permissions,{type:'anyone',role:'reader'}];const r=createAccountRouter({directory:f.directory});assert.equal((await call(r,'/auth/signup',signup)).status,503);assert.equal(f.rows.length,1);assert.equal((await call(await loadAccounts({}),' /auth/config'.trim())).data.enabled,false);});
