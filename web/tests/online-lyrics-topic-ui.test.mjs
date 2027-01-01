import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
const dist=fileURLToPath(new URL('../public-dist/',import.meta.url));
test('AI lyrics uses a separate theme, preserves existing lyrics until Apply, and saves theme', {timeout:45000},async()=>{
 let browser, submitted;
 const output='[Verse 1]\nUma letra nova de fé e esperança.';
 const user={id:'synthetic-theme',name:'Teste Nexus',email:'test@example.invalid',verified:false,method:'EMAIL_V2'};
 const server=http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://localhost'),p=u.pathname;
  const json=v=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(v));};
  if(p==='/auth/session')return json({user});
  if(p==='/production/status')return json({online:true,jobs:[],estimate:null,paywall:true,credits:0});
  if(p==='/lyrics/status')return json({online:true,job:u.searchParams.get('id')?{id:'theme-job',status:'complete',lyrics:output}:null});
  if(p==='/lyrics/submit'){let data='';for await(const b of req)data+=b;submitted=JSON.parse(data);return json({job:{id:'theme-job'}});}
  const f=p.startsWith('/assets/')?path.join(dist,p.slice(1)):path.join(dist,'index.html');
  try{res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':f.endsWith('.gif')?'image/gif':'text/html');res.end(await readFile(f));}catch{res.statusCode=404;res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  browser=await chromium.launch({headless:true,...(process.env.NEXUS_CHROMIUM?{executablePath:process.env.NEXUS_CHROMIUM}:{})});
  const page=await browser.newPage({viewport:{width:1440,height:950}});
  await page.goto('http://127.0.0.1:'+server.address().port+'/criar');
  await page.getByPlaceholder('Minha próxima música').fill('Esperança');
  await page.getByPlaceholder('Piano delicado, violão, bateria acústica...').fill('Piano suave');
  const editor=page.getByRole('textbox',{name:'Letra exata',exact:true});await editor.fill('Letra antiga');
  await page.getByRole('button',{name:'Criar letra com IA',exact:true}).click();
  const theme=page.locator('.lyric-idea-field textarea'),generate=page.getByRole('button',{name:'Gerar letra grátis',exact:true});
  assert.equal(await generate.isDisabled(),true);
  await theme.fill('Superar dificuldades com fé');await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Gerar letra grátis')).disabled);
  await generate.click();await page.getByRole('button',{name:'Aplicar letra',exact:true}).waitFor();
  assert.equal(submitted.idea,'Superar dificuldades com fé');assert.equal(submitted.description,'Piano suave');assert.equal(await editor.inputValue(),'Letra antiga');
  await page.getByRole('button',{name:'Aplicar letra',exact:true}).click();assert.equal(await editor.inputValue(),output);
  await page.getByRole('button',{name:'Salvar rascunho',exact:true}).click();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('nexus-online-projects-v2:synthetic-theme'))[0].draft.lyricIdea),'Superar dificuldades com fé');
  await page.getByRole('button',{name:'Criar letra com IA',exact:true}).click();await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 }finally{await browser?.close();await new Promise(r=>{server.close(r);server.closeAllConnections();});}
});
