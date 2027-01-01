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
 const wav=Buffer.alloc(44+16000*2);wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
 const server=http.createServer(async(req,res)=>{
  const p=new URL(req.url,'http://localhost').pathname;
  if(p==='/auth/session'||p==='/production/status'){
   res.setHeader('Content-Type','application/json');
   return res.end(JSON.stringify(p==='/auth/session'?{user}:{online:true,jobs:[{id:'test-job',title:'Teste de produção',status,created:Date.now()-35000,started:Date.now()-30000,finished:status==='complete'?Date.now():null}],estimate:100}));
  }
  if(p==='/production/audio'){res.setHeader('Content-Type','audio/wav');res.setHeader('Content-Disposition','attachment; filename="test.mp3"');return res.end(wav);}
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
  status='complete';await page.reload();await page.getByText('Sua música está pronta!',{exact:true}).waitFor();
  assert.equal(await gif.count(),0);
  await page.waitForFunction(()=>document.querySelector('audio')?.duration===2);
  assert.equal(await page.getByRole('button',{name:'Reproduzir',exact:true}).isDisabled(),false);
  assert.equal(await page.evaluate(()=>document.querySelector('audio').paused),true);
  await page.getByRole('button',{name:'Play Teste de produção',exact:true}).first().click();
  await page.waitForFunction(()=>!document.querySelector('audio')?.paused);
  const download=page.getByRole('link',{name:'Download MP3 Teste de produção',exact:true}).first();
  assert.match(await download.getAttribute('href'),/production\/audio\?id=test-job/);
  const next=page.waitForEvent('download');await download.click();assert.ok((await next).suggestedFilename().endsWith('.mp3'));
 }finally{await browser?.close();await new Promise(r=>{server.close(r);server.closeAllConnections();});}
});
