import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
const dist=fileURLToPath(new URL('../public-dist/',import.meta.url));
test('online production loading art is enlarged, timed and responsive', {timeout:40000},async()=>{
 let browser, status='running';
 const user={id:'synthetic',name:'Teste Nexus',email:'test@example.invalid',verified:false,method:'EMAIL_V2'};
 const server=http.createServer(async(req,res)=>{
  const p=new URL(req.url,'http://localhost').pathname;
  if(p==='/auth/session'||p==='/production/status'){
   res.setHeader('Content-Type','application/json');
   return res.end(JSON.stringify(p==='/auth/session'?{user}:{online:true,jobs:[{id:'test-job',title:'Teste de produção',status,created:Date.now()-35000,started:Date.now()-30000,finished:status==='complete'?Date.now():null}],estimate:100}));
  }
  const f=p.startsWith('/assets/')?path.join(dist,p.slice(1)):path.join(dist,'index.html');
  try{res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':f.endsWith('.gif')?'image/gif':'text/html');res.end(await readFile(f));}catch{res.statusCode=404;res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  browser=await chromium.launch({headless:true,...(process.env.NEXUS_CHROMIUM?{executablePath:process.env.NEXUS_CHROMIUM}:{})});
  const page=await browser.newPage({viewport:{width:1440,height:950}});
  await page.goto('http://127.0.0.1:'+server.address().port+'/criar');
  await page.getByText('Criando sua música…',{exact:true}).waitFor();
  const gif=page.locator('.online-loading-gif');
  await gif.waitFor();
  await page.waitForFunction(()=>document.querySelector('.online-loading-gif')?.naturalWidth===480);
  assert.ok((await gif.boundingBox()).width>=210);
  assert.equal(await page.getByText('Tempo decorrido',{exact:true}).count(),1);
  assert.equal(await page.getByText('01:40',{exact:true}).count(),1);
  if(process.env.NEXUS_SCREENSHOT_DIR)await page.screenshot({path:process.env.NEXUS_SCREENSHOT_DIR+'/loading-desktop.png',fullPage:false});
  await page.setViewportSize({width:390,height:844});
  assert.ok((await gif.boundingBox()).width>=220);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  if(process.env.NEXUS_SCREENSHOT_DIR)await page.screenshot({path:process.env.NEXUS_SCREENSHOT_DIR+'/loading-mobile.png',fullPage:true});
  status='complete';await page.reload();await page.getByText('Sua música está pronta. Abra-a na biblioteca.',{exact:true}).waitFor();
  assert.equal(await gif.count(),0);
 }finally{await browser?.close();await new Promise(r=>{server.close(r);server.closeAllConnections();});}
});
