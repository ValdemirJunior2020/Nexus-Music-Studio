import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAccountRouter,verifiedProfile,loadAccounts} from '../accounts.mjs';
import {createDirectory,HEADER,checkPermissions} from '../directory.mjs';
import {Readable} from 'node:stream';
const email='test@example.invalid',service='nexus-directory@example.iam.gserviceaccount.com';
const permissions=[{type:'user',role:'owner',emailAddress:'owner@example.invalid'},{type:'user',role:'writer',emailAddress:service}];
const user={id:'00000000-0000-4000-8000-000000000001',email,email_confirmed_at:'2026-01-01T00:00:00Z',identities:[{provider:'email'}],user_metadata:{full_name:'=HYPERLINK("test")',password:'NEVER WRITE THIS'},app_metadata:{provider:'email'}};
const profile=verifiedProfile(user);
function fixture(){
  let rows=[HEADER],writes=[],currentPermissions=permissions;
  let date='2026-12-31T00:00:00.000Z';
  const request=async opts=>{
    if(opts.url.includes('/permissions'))return {data:{permissions:currentPermissions}};
    if(!opts.url.includes('/values/'))return {data:{sheets:[{properties:{title:'Cadastros',gridProperties:{rowCount:1000,columnCount:10}}}]}};
    if(opts.method==='PUT'){
      assert.equal(opts.params.valueInputOption,'RAW');
      const index=Number(opts.data.range.match(/A(\d+):/)[1])-1;
      rows[index]=opts.data.values[0];writes.push(opts.data);return {data:{}};
    }
    return {data:{values:structuredClone(rows)}};
  };
  return {directory:createDirectory({request,sheetId:'fake-sheet',serviceEmail:service,now:()=>date}),writes,get rows(){return rows;},set rows(v){rows=v;},set permissions(v){currentPermissions=v;},get date(){return date;},set date(v){date=v;}};
}
async function call(router,{method='POST',url='/auth/directory',token='valid.synthetic.token.12345',body={}}={}){
  const q=Object.assign(Readable.from([JSON.stringify(body)]),{method,url,headers:{authorization:token?'Bearer '+token:undefined}});
  let status,result;const r={writeHead(s){status=s;},end(raw){result=JSON.parse(raw);}};
  await router(q,r);return {status,result};
}
test('only provider-verified identities and supported providers',()=>{
  assert.equal(profile.email,email);assert.equal(profile.method,'E-mail');assert.equal('password' in profile,false);
  assert.equal(verifiedProfile({...user,email_confirmed_at:null}),null);
  assert.equal(verifiedProfile({...user,is_anonymous:true}),null);
  assert.equal(verifiedProfile({...user,identities:[{provider:'github'}]}),null);
  assert.equal(verifiedProfile({...user,identities:[{provider:'email'},{provider:'google'}]}).method,'Google + E-mail');
});
test('permissions fail closed for broad access and unexpected editors',()=>{
  checkPermissions(permissions,service);
  for(const p of [{type:'anyone',role:'reader'},{type:'domain',role:'reader'},{type:'group',role:'writer'},{type:'user',role:'reader',emailAddress:'outsider@example.invalid'}])assert.throws(()=>checkPermissions([...permissions,p],service));
  assert.throws(()=>checkPermissions(permissions.slice(0,1),service));
});
test('new verified account requires consent; raw data only; same ID updates instead of duplicating',async()=>{
  const f=fixture();
  assert.deepEqual(await f.directory.sync(profile,'v1',false),{registered:false,needsConsent:true});
  assert.equal(f.writes.length,0);
  const r=await f.directory.sync(profile,'v1',true);assert.equal(r.registered,true);
  assert.equal(f.rows[1].length,10);assert.equal(f.rows[1][1],profile.name);
  assert.equal(JSON.stringify(f.rows).includes('NEVER WRITE THIS'),false);
  const first=f.rows[1][4],consent=f.rows[1][7];
  f.date='2027-01-01T01:00:00.000Z';
  await Promise.all([f.directory.sync(profile,'v1',false),f.directory.sync(profile,'v1',false)]);
  assert.equal(f.rows.length,2);assert.equal(f.rows[1][4],first);assert.equal(f.rows[1][7],consent);assert.equal(f.rows[1][5],f.date);
  assert.equal((await f.directory.sync(profile,'v2',false)).needsConsent,true);
  await f.directory.sync(profile,'v2',true);assert.equal(f.rows[1][7],f.date);
});
test('public sheet, wrong headers, duplicate IDs and full sheet block writes',async()=>{
  const f=fixture();f.permissions=[...permissions,{type:'anyone',role:'reader'}];
  await assert.rejects(f.directory.sync(profile,'v1',true));assert.equal(f.writes.length,0);
  f.permissions=permissions;f.rows=[['bad header']];await assert.rejects(f.directory.sync(profile,'v1',true));
  f.rows=[HEADER,[profile.id],[profile.id]];await assert.rejects(f.directory.sync(profile,'v1',true));
  f.rows=[HEADER,...Array.from({length:999},(_,i)=>['id-'+i])];await assert.rejects(f.directory.sync(profile,'v1',true));assert.equal(f.writes.length,0);
});
test('account router accepts only valid session, no client-supplied profile or password',async()=>{
  const f=fixture(),router=createAccountRouter({config:{enabled:true,policyVersion:'v1'},verify:async token=>token==='valid.synthetic.token.12345'?user:null,directory:f.directory});
  assert.equal((await call(router,{token:null})).status,401);
  assert.equal((await call(router,{token:'invalid.synthetic.token.12345'})).status,401);
  assert.equal((await call(router,{body:{email:'forged@example.invalid',acceptedVersion:'v1'}})).status,400);
  assert.equal((await call(router,{body:{acceptedVersion:'old'}})).status,400);
  assert.equal((await call(router)).result.needsConsent,true);
  assert.equal((await call(router,{body:{acceptedVersion:'v1'}})).result.registered,true);
  assert.equal(f.rows[1][2],email);
  assert.equal((await call(router,{method:'GET',url:'/auth/config'})).status,200);
});
test('default off and invalid auth config fails closed',async()=>{
  for(const env of [{},{NEXUS_AUTH_ENABLED:'true',NEXUS_SUPABASE_PUBLISHABLE_KEY:'sb_secret_never_public'}]){
    const router=await loadAccounts(env);
    assert.deepEqual((await call(router,{method:'GET',url:'/auth/config'})).result,{enabled:false});
    assert.equal((await call(router)).status,503);
  }
});
