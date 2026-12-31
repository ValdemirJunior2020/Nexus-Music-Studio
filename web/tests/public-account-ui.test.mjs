import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
const dist=fileURLToPath(new URL('../public-dist/',import.meta.url));
test('public auth enters studio and hides implementation details', {timeout:40000},async()=>{
  let user=null,browser;
  const mock={id:'synthetic',name:'Teste Nexus',email:'teste@example.invalid',verified:false,method:'email'};
  const server=http.createServer(async(req,res)=>{
    const url=new URL(req.url,'http://localhost'),p=url.pathname;
    if(p.startsWith('/auth/')){
      let data={};
      if(p==='/auth/config')data={enabled:true,googleEnabled:false};
      if(p==='/auth/session')data={user};
      if(p==='/auth/login'||p==='/auth/signup'){user=mock;data={user};}
      if(p==='/auth/logout'){user=null;data={success:true};}
      res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(data));
    }
    const file=p.startsWith('/assets/')?path.join(dist,p.slice(1)):path.join(dist,'index.html');
    try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(await readFile(file));}catch{res.statusCode=404;res.end();}
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  try{
    browser=await chromium.launch({headless:true,...(process.env.NEXUS_CHROMIUM?{executablePath:process.env.NEXUS_CHROMIUM}:{})});
    const page=await browser.newPage({viewport:{width:1280,height:900}});
    const noBackend=async()=>assert.doesNotMatch(await page.locator('body').innerText(),/planilha|\bhash\b|biblioteca privada|Apps Script/i);
    const email='teste@example.invalid',password='Test-password-12345';
    await page.goto(base+'/entrar');await page.getByLabel('E-mail',{exact:true}).fill(email);await page.getByLabel('Senha',{exact:true}).fill(password);await noBackend();
    await page.getByRole('button',{name:'Entrar',exact:true}).click();
    await page.waitForURL('**/criar');await page.getByRole('heading',{name:'Olá, Teste!'}).waitFor();
    await page.getByRole('link',{name:'Minha conta'}).click();await page.waitForURL('**/conta');
    await page.getByRole('heading',{name:'Minha conta'}).waitFor();await noBackend();
    await page.getByRole('link',{name:'Abrir estúdio'}).click();await page.waitForURL('**/criar');
    await page.goto(base+'/cadastro');await page.waitForURL('**/criar');
    await page.goto(base+'/conta');await page.getByRole('button',{name:'Sair da conta'}).click();await page.waitForURL('**/entrar');
    await page.getByRole('link',{name:'Criar conta',exact:true}).first().click();
    await page.getByLabel('Nome completo').fill('Teste Nexus');await page.getByLabel('E-mail',{exact:true}).fill(email);
    await page.getByLabel('Senha',{exact:true}).fill(password);await page.getByLabel('Confirmar senha',{exact:true}).fill(password);
    await page.getByText('Concordo com o uso dos meus dados',{exact:false}).click();await noBackend();
    await page.getByRole('button',{name:'Criar conta grátis'}).click();await page.waitForURL('**/criar');
    await page.getByRole('heading',{name:'Olá, Teste!'}).waitFor();
    await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }finally{await browser?.close();await new Promise(r=>{server.close(r);server.closeAllConnections();});}
});
