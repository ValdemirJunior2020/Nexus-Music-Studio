// Add to the existing online auth project, not the local project. Run setupProduction once.
const PRODUCTION={SHEET:'Nexus_Online_Jobs',MAX_DAILY:3,MAX_TOTAL:90,MAX_AUDIO:3*1024*1024};
function setupProduction(){
 const lock=LockService.getScriptLock();lock.waitLock(10000);
 try{
  const db=SpreadsheetApp.openById(PUBLIC_CONFIG.SPREADSHEET_ID);
  ensureSheet(db,PRODUCTION.SHEET,['ID','Owner','Created','Started','Finished','Status','Spec','Lease','File']);
  const p=PropertiesService.getScriptProperties();
  if(!p.getProperty('NEXUS_AUDIO_FOLDER')){
   const f=DriveApp.createFolder('Nexus Online Audio - private');f.setSharing(DriveApp.Access.PRIVATE,DriveApp.Permission.NONE);p.setProperty('NEXUS_AUDIO_FOLDER',f.getId());
  }
  Logger.log('Online production storage ready. Keep the folder and spreadsheet private.');
 }finally{lock.releaseLock();}
}
// Called ONLY inside authenticated doPost with its script lock held.
function queueAction_(db,users,sessions,d){
 const p=PropertiesService.getScriptProperties(),sh=db.getSheetByName(PRODUCTION.SHEET),folder=p.getProperty('NEXUS_AUDIO_FOLDER'),now=Date.now();
 if(!sh||!folder)return {ok:false,code:'offline'};
 const all=sh.getLastRow()<2?[]:sh.getRange(2,1,sh.getLastRow()-1,9).getValues();
 const online=Number(p.getProperty('NEXUS_WORKER_SEEN')||0)>now-120000;
 const action=d.action.slice(6),active=['queued','running'];
 function update(i,status){all[i][5]=status;all[i][4]=now;sh.getRange(i+2,5,1,2).setValues([[now,status]]);}
 // Never automatically retry a GPU job with an uncertain outcome.
 all.forEach((r,i)=>{if(r[5]==='running'&&now-Number(r[3])>45*60000||r[5]==='queued'&&now-Number(r[2])>60*60000)update(i,'failed');});
 function publicJob(r){const s=JSON.parse(r[6]);return {id:r[0],title:s.title,status:r[5],created:Number(r[2]),started:Number(r[3])||null,finished:Number(r[4])||null};}
 if(action==='heartbeat'||action==='claim'){
  if(d.ready===true)p.setProperty('NEXUS_WORKER_SEEN',String(now));else p.deleteProperty('NEXUS_WORKER_SEEN');
  if(action==='heartbeat'||d.ready!==true||all.some(r=>r[5]==='running'))return {ok:true,job:null};
  const i=all.findIndex(r=>r[5]==='queued');if(i<0)return {ok:true,job:null};
  const lease=Utilities.getUuid();sh.getRange(i+2,4,1,5).setValues([[now,'','running',all[i][6],lease]]);SpreadsheetApp.flush();
  return {ok:true,job:{id:all[i][0],lease,spec:JSON.parse(all[i][6])}};
 }
 if(action==='finish'||action==='fail'){
  const i=all.findIndex(r=>r[0]===d.id&&r[7]===d.lease);if(i<0)return {ok:false};
  if(all[i][5]==='complete'&&action==='finish')return {ok:true};
  if(all[i][5]!=='running')return {ok:false};
  if(action==='fail'){update(i,'failed');return {ok:true};}
  if(typeof d.audio!=='string'||d.audio.length>4*1024*1024)return {ok:false};
  const bytes=Utilities.base64Decode(d.audio);if(!bytes.length||bytes.length>PRODUCTION.MAX_AUDIO)return {ok:false};
  const f=DriveApp.getFolderById(folder);if(f.getSharingAccess()!==DriveApp.Access.PRIVATE||f.getEditors().length||f.getViewers().length)return {ok:false};
  const file=f.createFile(Utilities.newBlob(bytes,'audio/mpeg',d.id+'.mp3'));
  file.setSharing(DriveApp.Access.PRIVATE,DriveApp.Permission.NONE);
  sh.getRange(i+2,9).setValue(file.getId());update(i,'complete');SpreadsheetApp.flush();return {ok:true};
 }
 // User ownership is resolved again inside the trusted script, never supplied by the browser.
 if(typeof d.session!=='string'||! /^[a-f0-9]{64}$/.test(d.session))return {ok:false,code:'auth'};
 const ss=sessions.getLastRow()<2?[]:sessions.getRange(2,1,sessions.getLastRow()-1,3).getValues();
 const session=ss.find(r=>r[0]==='s:'+d.session&&Number(r[2])>now);
 const us=users.getLastRow()<2?[]:users.getRange(2,1,users.getLastRow()-1,9).getValues();
 if(!session||!us.some(r=>r[0]===session[1]&&r[7]==='ACTIVE'))return {ok:false,code:'auth'};
 const owner=session[1],mine=all.filter(r=>r[1]===owner);
 const account=us.find(r=>r[0]===owner),admitted=d.open===true||(typeof d.testEmail==='string'&&d.testEmail!==''&&String(account[2]).toLowerCase()===d.testEmail);
 if(action==='status'){
  const times=all.filter(r=>r[5]==='complete'&&Number(r[4])>Number(r[3])).map(r=>Math.ceil((Number(r[4])-Number(r[3]))/1000)).sort((a,b)=>a-b);
  return {ok:true,online:online&&admitted,jobs:mine.map(publicJob).reverse(),estimate:times.length?times[Math.floor(times.length/2)]:null};
 }
 if(action==='submit'){
  if(!admitted)return {ok:false,code:'closed'};
  if(!online)return {ok:false,code:'offline'};
  const day=Math.floor(now/86400000),today=all.filter(r=>Math.floor(Number(r[2])/86400000)===day);
  if(today.length>=PRODUCTION.MAX_DAILY||today.some(r=>r[1]===owner)||all.length>=PRODUCTION.MAX_TOTAL)return {ok:false,code:'limit'};
  if(all.filter(r=>active.includes(r[5])).length>=3||mine.some(r=>active.includes(r[5])))return {ok:false,code:'busy'};
  const s=d.job;if(!s||typeof s.title!=='string'||JSON.stringify(s).length>8192)return {ok:false};
  const row=[Utilities.getUuid(),owner,now,'','','queued',JSON.stringify(s),'',''];sh.appendRow(row);SpreadsheetApp.flush();return {ok:true,job:publicJob(row)};
 }
 if(action==='audio'){
  const r=mine.find(x=>x[0]===d.id&&x[5]==='complete'&&x[8]);if(!r)return {ok:false};
  const file=DriveApp.getFileById(r[8]);if(file.getSize()>PRODUCTION.MAX_AUDIO||file.isTrashed())return {ok:false};
  return {ok:true,audio:Utilities.base64Encode(file.getBlob().getBytes())};
 }
 return {ok:false};
}
