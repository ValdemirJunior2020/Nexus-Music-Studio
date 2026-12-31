import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const repo=fileURLToPath(new URL('../../',import.meta.url));
const url='http://127.0.0.1:8787';
const sampleId='12345678-aaaa-bbbb-cccc-123456789abc';
function silentWav(){
  // A two-second silent PCM file for transport tests; not generated music.
  const samples=16000,pcmBytes=samples*2,buf=Buffer.alloc(44+pcmBytes);
  buf.write('RIFF');buf.writeUInt32LE(buf.length-8,4);buf.write('WAVEfmt ',8);
  buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(1,22);
  buf.writeUInt32LE(8000,24);buf.writeUInt32LE(16000,28);buf.writeUInt16LE(2,32);
  buf.writeUInt16LE(16,34);buf.write('data',36);buf.writeUInt32LE(pcmBytes,40);
  return buf;
}
test('professional local UI, quick mode, real library, transport and mobile', {timeout:60000},async()=>{
  let root, fixture, child, browser;
  const probe=http.createServer();
  await new Promise((resolve,reject)=>{probe.once('error',reject);probe.listen(8787,'127.0.0.1',resolve);});
  await new Promise(resolve=>probe.close(resolve));
  try{
    root=await mkdtemp(path.join(tmpdir(),'nexus-ui-test-'));
    const folder=path.join(root,'Testes','Áudio de teste','fixture');
    await mkdir(folder,{recursive:true});
    await writeFile(path.join(folder,'Áudio de teste.wav'),silentWav());
    await writeFile(path.join(folder,'Song-settings.json'),JSON.stringify({
      id:sampleId,title:'Áudio de teste',genre:'Testes',status:'complete',formats:['wav'],filename:'Áudio de teste',folder,options:{lyrics:''},startedAt:Date.now()-300000,finishedAt:Date.now()-120000
    }));
    fixture=http.createServer((q,r)=>{
      r.setHeader('Content-Type','application/json');
      if(q.url==='/api/identity')return setTimeout(()=>r.end(JSON.stringify({service:'not-acemusic'})),3000);
      r.end(JSON.stringify(q.url==='/api/info'?{readiness:'fixture'}:{service:'not-acemusic'}));
    });
    await new Promise(resolve=>fixture.listen(0,'127.0.0.1',resolve));
    child=spawn(process.execPath,['studio.mjs'],{cwd:repo,env:{...process.env,NEXUS_AUTH_ENABLED:'false',MUSIC_LIBRARY:root,ACE_PORT:String(fixture.address().port)},stdio:['ignore','pipe','pipe']});
    let timer;
    try{await Promise.race([
      new Promise((resolve,reject)=>{child.stdout.on('data',d=>{if(String(d).includes(url))resolve();});child.once('error',reject);child.once('exit',c=>reject(new Error('Studio exited '+c)));}),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Startup timeout')),5000);})
    ]);}finally{clearTimeout(timer);}
    browser=await chromium.launch({headless:true, ...(process.env.NEXUS_CHROMIUM?{executablePath:process.env.NEXUS_CHROMIUM}:{})});
    const page=await browser.newPage({viewport:{width:1440,height:950}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(url);
    await page.getByRole('heading',{name:'Criar música',exact:true}).waitFor();
    await page.getByText('ACE Music conectado').waitFor();
    await page.getByRole('button',{name:'Selecionar Áudio de teste'}).waitFor();
    await page.getByRole('heading',{name:'Estúdio de letras'}).waitFor();
    await page.getByLabel('Título da música').fill('Teste de admissão');
    await page.getByLabel('Descrição musical').fill('Teste de formulário sem gerar música');
    await page.getByRole('button',{name:'Gerar música',exact:true}).click();
    await page.getByRole('alert').getByText('Insira a letra exata ou selecione o modo de criação de letras.').waitFor();
    await page.getByRole('button',{name:'Fechar aviso'}).click();
    await page.getByRole('button',{name:'Rápido',exact:true}).click();
    await page.getByLabel('Sua letra original').waitFor();
    await page.getByRole('button',{name:'Profissional',exact:true}).click();
    await page.getByRole('heading',{name:'Estúdio de letras'}).waitFor();
    await page.getByRole('button',{name:'Instrumental',exact:true}).click();
    assert.equal(await page.getByRole('heading',{name:'Estúdio de letras'}).count(),0);
    await page.getByRole('button',{name:'Gerar música',exact:true}).click();
    await page.getByAltText('Animação de criação musical').waitFor();
    await page.waitForFunction(()=>document.querySelector('.generation-animation img')?.naturalWidth===480);
    await page.waitForFunction(()=>document.querySelector('[data-testid="generation-eta"]')?.textContent?.startsWith('≈ '));
    await page.waitForFunction(()=>document.querySelector('[data-testid="generation-elapsed"]')?.textContent!=='00:00');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.setViewportSize({width:1440,height:950});
    await page.getByRole('alert').getByText('O motor conectado não foi reconhecido.').waitFor();
    assert.equal(await page.getByAltText('Animação de criação musical').count(),0);
    await page.getByRole('button',{name:'Fechar aviso'}).click();
    await page.getByRole('button',{name:'Biblioteca',exact:true}).click();
    await page.getByRole('heading',{name:'Minha biblioteca',exact:true}).waitFor();
    await page.getByRole('button',{name:'Selecionar Áudio de teste'}).click();
    await page.waitForFunction(()=>document.querySelector('audio')?.duration===2);
    await page.getByRole('button',{name:'Reproduzir',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('audio')?.paused);
    await page.getByRole('button',{name:'Parar',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('audio')?.currentTime===0);
    await page.getByRole('button',{name:'Silenciar',exact:true}).click();
    assert.equal(await page.locator('audio').evaluate(a=>a.muted),true);
    await page.getByRole('button',{name:'Analisar forma de onda',exact:true}).click();
    await page.getByLabel('Forma de onda real do áudio').waitFor();
    assert.equal(await page.locator('.waveform i').count(),180);
    assert.equal(await page.getByRole('link',{name:'Baixar WAV',exact:true}).getAttribute('href'),'/jobs/'+sampleId+'/wav');
    await page.getByRole('button',{name:'Estúdio',exact:true}).click();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    if(process.env.NEXUS_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.NEXUS_SCREENSHOT_DIR,'desktop.png'),fullPage:true});
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    if(process.env.NEXUS_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.NEXUS_SCREENSHOT_DIR,'mobile.png'),fullPage:true});
    const mobile=await browser.newPage({viewport:{width:390,height:844}});
    await mobile.goto(url);
    await mobile.getByLabel('Sua letra original').waitFor();
    assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await mobile.close();
    assert.deepEqual(errors,[]);
    // Account preview must not request or display the owner's private library.
    const accountRequests=[];
    const observe=req=>accountRequests.push(new URL(req.url()).pathname);
    page.on('request',observe);
    await page.getByRole('link',{name:'Criar conta',exact:true}).click();
    await page.getByRole('heading',{name:'Crie sua conta'}).waitFor();
    await page.getByText('Ativação de contas pendente').waitFor();
    assert.equal(await page.getByLabel('Nome completo').isDisabled(),true);
    assert.equal(await page.getByRole('button',{name:'Continuar com Google'}).count(),0);
    assert.equal(await page.getByLabel('E-mail',{exact:true}).isDisabled(),true);
    assert.equal(await page.getByRole('button',{name:'Criar conta grátis'}).isDisabled(),true);
    assert.equal(await page.getByText('Áudio de teste').count(),0);
    await page.getByRole('link',{name:'Entrar',exact:true}).first().click();
    await page.getByRole('heading',{name:'Entrar no Nexus'}).waitFor();
    await page.getByText('Ativação de contas pendente').waitFor();
    assert.equal(await page.getByRole('button',{name:'Entrar',exact:true}).isDisabled(),true);
    assert.equal(await page.getByRole('button',{name:'Continuar com Google'}).count(),0);
    await page.getByRole('link',{name:'Esqueci minha senha'}).click();
    await page.getByRole('heading',{name:'Recuperar senha'}).waitFor();
    await page.getByText('Ativação de contas pendente').waitFor();
    assert.equal(await page.getByText('Recuperação por e-mail ainda não está disponível.',{exact:false}).count(),1);
    assert.equal(accountRequests.includes('/library'),false);
    assert.equal(accountRequests.some(p=>p.startsWith('/jobs/')),false);
    // Exercise the enabled interface using synthetic API responses, not the owner's sheet.
    let fakeUser=null;
    await page.route('**/auth/**',async route=>{
      const p=new URL(route.request().url()).pathname;
      if(p==='/auth/config')return route.fulfill({json:{enabled:true,googleEnabled:false}});
      if(p==='/auth/session')return route.fulfill({json:{user:fakeUser}});
      if(p==='/auth/signup'){
        const input=route.request().postDataJSON();
        assert.equal(input.email,'beta@example.invalid');assert.equal(input.accepted,true);
        fakeUser={id:'fake',name:input.name,email:input.email,verified:false,method:'E-mail'};
        return route.fulfill({status:201,json:{user:fakeUser}});
      }
      if(p==='/auth/logout'){fakeUser=null;return route.fulfill({json:{ok:true}});}
      return route.fulfill({status:404,json:{error:'Unexpected'}});
    });
    await page.goto(url+'/cadastro');
    await page.getByLabel('Nome completo').fill('Teste Nexus');
    await page.getByLabel('E-mail',{exact:true}).fill('beta@example.invalid');
    await page.getByLabel('Senha',{exact:true}).fill('Synthetic-password-42!');
    await page.getByLabel('Confirmar senha',{exact:true}).fill('Synthetic-password-42!');
    await page.getByText('Concordo com o armazenamento dos meus dados de cadastro na planilha privada do Nexus.').click();
    await page.getByRole('button',{name:'Criar conta grátis'}).click();
    await page.getByRole('heading',{name:'Minha conta'}).waitFor();
    assert.equal(await page.getByText('beta@example.invalid').count(),1);
    await page.getByRole('button',{name:'Sair da conta'}).click();
    await page.getByRole('heading',{name:'Entrar no Nexus'}).waitFor();
    await page.unroute('**/auth/**');
    assert.equal(accountRequests.includes('/library'),false);
    page.off('request',observe);
    await page.goto(url+'/classico');
    await page.getByRole('heading',{name:'Create a song'}).waitFor();
  }finally{
    await browser?.close();
    if(child&&child.exitCode===null&&child.signalCode===null){const done=once(child,'exit');child.kill();await done;}
    if(fixture)await new Promise(resolve=>{fixture.close(resolve);fixture.closeAllConnections();});
    if(root)await rm(root,{recursive:true,force:true});
  }
});
