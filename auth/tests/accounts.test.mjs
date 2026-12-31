import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAccountRouter,createAppsScriptClient,loadAccounts} from '../accounts.mjs';
import {Readable} from 'node:stream';
const email='beta@example.invalid',pw='Synthetic-password-42!',user={id:'synthetic-id',email,name:'Tester',verified:false,status:'ACTIVE'},remote='11111111-1111-1111-1111-111111111111'.repeat(2);
const endpoint='https://script.google.com/macros/s/FAKE_DEPLOYMENT/exec';
function mock(){let created=false,valid=false;const calls=[];return {calls,expire(){valid=false},api:async(a,f)=>{calls.push([a,f]);if(a==='register'){if(created)return {success:false,message:'Unable to register this email.'};created=true;valid=true;return {success:true,user,token:remote};}if(a==='login'){if(!created||f.password!==pw)return {success:false,message:'Invalid credentials.'};valid=true;return {success:true,user,token:remote};}if(a==='validate')return valid&&f.token===remote?{success:true,user}:{success:false,message:'Session expired.'};if(a==='logout'){valid=false;return {success:true}};throw Error('Unknown action')}};}
async function call(router,path,body,cookie=''){
  const q=Object.assign(Readable.from([JSON.stringify(body||{})]),{method:body===undefined?'GET':'POST',url:path,headers:{cookie},socket:{remoteAddress:'local'}});
  let status,data,headers;const r={writeHead(s,h){status=s;headers=h},end(raw){data=raw?JSON.parse(raw):null}};
  await router(q,r);return {status,data,headers};
}
const creds={email,password:pw},signup={...creds,name:'Tester',accepted:true};
const getCookie=r=>r.headers['Set-Cookie'].split(';')[0];
test('registration, login, validation, logout with server-only upstream token',async()=>{const f=mock(),router=createAccountRouter({api:f.api});
  const r=await call(router,'/auth/signup',signup);assert.equal(r.status,201);assert.equal(r.data.user.email,email);assert.equal(JSON.stringify(r).includes(remote),false);assert.match(r.headers['Set-Cookie'],/HttpOnly; SameSite=Lax/);
  const c=getCookie(r);assert.equal((await call(router,'/auth/session',undefined,c)).data.user.id,user.id);assert.deepEqual(f.calls[1],['validate',{token:remote}]);
  assert.equal((await call(router,'/auth/signup',signup)).status,409);
  await call(router,'/auth/logout',{},c);assert.equal((await call(router,'/auth/session',undefined,c)).data.user,null);
  assert.equal((await call(router,'/auth/login',{email,password:'wrong'})).status,401);
  const login=await call(router,'/auth/login',creds);assert.equal(login.status,200);f.expire();assert.equal((await call(router,'/auth/session',undefined,getCookie(login))).data.user,null);
});
test('local validation, consent and remote errors',async()=>{const f=mock(),router=createAccountRouter({api:f.api});assert.equal((await call(router,'/auth/signup',{...signup,accepted:false})).status,400);assert.equal((await call(router,'/auth/login',{email:'invalid',password:pw})).status,400);assert.equal(f.calls.length,0);
  assert.equal((await call(createAccountRouter({api:async()=>({success:false,message:'Too many attempts. Try again in 15 minutes.'})}),' /auth/login'.trim(),creds)).status,429);
  assert.equal((await call(createAccountRouter({api:async()=>{throw Error('Network')}}),'/auth/login',creds)).status,503);
  assert.equal((await call(createAccountRouter({api:async()=>({success:true,user,token:'invalid'})}),'/auth/login',creds)).status,502);
});
test('redirect fetch never forwards password or token to redirected response URL',async()=>{const calls=[];const api=createAppsScriptClient(endpoint,{fetchImpl:async(url,opts)=>{calls.push([url,opts]);if(calls.length===1)return new Response(null,{status:302,headers:{location:'https://script.googleusercontent.com/macros/echo?user_content_key=fake'}});return new Response(JSON.stringify({success:true,user,token:remote}),{headers:{'content-type':'application/json'}});}});assert.equal((await api('login',creds)).success,true);assert.equal(calls[0][1].method,'POST');assert.equal(calls[1][1].method,'GET');assert.equal(calls[1][1].body,undefined);assert.equal(calls[1][1].redirect,'error');});
test('wrong redirect, HTML, invalid configured URL fail closed',async()=>{assert.throws(()=>createAppsScriptClient('http://example.invalid/'));
  const api=createAppsScriptClient(endpoint,{fetchImpl:async()=>new Response(null,{status:302,headers:{location:'https://example.invalid'}})});await assert.rejects(api('login',creds));
  const html=createAppsScriptClient(endpoint,{fetchImpl:async()=>new Response('<html>',{headers:{'content-type':'text/html'}})});await assert.rejects(html('login',creds));
  const disabled=await loadAccounts({NEXUS_AUTH_ENABLED:'true',NEXUS_APPS_SCRIPT_URL:'https://example.invalid'});assert.deepEqual((await call(disabled,'/auth/config')).data,{enabled:false,googleEnabled:false});
});
