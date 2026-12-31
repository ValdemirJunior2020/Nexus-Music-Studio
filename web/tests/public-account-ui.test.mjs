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
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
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
    await page.waitForURL('**/criar');await page.getByText('Olá, Teste!',{exact:true}).waitFor();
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
    await page.getByText('Olá, Teste!',{exact:true}).waitFor();
    await page.getByRole('heading',{name:'Gerador musical'}).waitFor();
    await page.getByRole('heading',{name:'Estúdio de letras'}).waitFor();
    await page.getByRole('heading',{name:'Arranjo e reprodução'}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Gerar música',exact:true}).isDisabled(),true);
    await page.getByLabel('Título da música').fill('Projeto de teste');
    await page.getByLabel('Descrição musical').fill('Descrição original de teste');
    await page.getByRole('button',{name:'+ Chorus',exact:true}).click();assert.match(await page.getByLabel('Letra exata').inputValue(),/\[Chorus\]/);
    await page.getByRole('button',{name:'Salvar rascunho',exact:true}).click();
    await page.getByRole('button',{name:'Abrir Projeto de teste'}).waitFor();
    await page.reload();await page.getByRole('button',{name:'Abrir Projeto de teste'}).click();
    assert.equal(await page.getByLabel('Título da música').inputValue(),'Projeto de teste');
    const downloadWait=page.waitForEvent('download');await page.getByRole('button',{name:'Exportar rascunho'}).click();assert.equal((await downloadWait).suggestedFilename(),'Projeto de teste.txt');
    await page.getByRole('button',{name:'Biblioteca',exact:true}).click();
    await page.getByRole('heading',{name:'Minha biblioteca'}).waitFor();
    await page.getByRole('button',{name:'Abrir Projeto de teste'}).click();
    await page.getByRole('heading',{name:'Criar música'}).waitFor();
    const wav=Buffer.alloc(44+32000);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(32000,40);
    await page.locator('input[type=file]').setInputFiles({name:'silent-test.wav',mimeType:'audio/wav',buffer:wav});
    await page.waitForFunction(()=>document.querySelector('audio')?.duration===2);
    await page.getByRole('button',{name:'Reproduzir',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('audio')?.paused);
    await page.getByRole('button',{name:'Parar',exact:true}).click();
    await page.getByRole('button',{name:'Analisar forma de onda'}).click();await page.getByLabel('Forma de onda do áudio').waitFor();
    if(process.env.NEXUS_SCREENSHOT_DIR)await page.screenshot({path:process.env.NEXUS_SCREENSHOT_DIR+'/online-studio.png',fullPage:true});
    await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }finally{await browser?.close();await new Promise(r=>{server.close(r);server.closeAllConnections();});}
});
