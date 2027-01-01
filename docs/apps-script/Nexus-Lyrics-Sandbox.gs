// Sandbox only. Called under doPost's authenticated ScriptLock.
const LYRICS_SANDBOX={SHEET:'Nexus_Lyrics_Sandbox',HEADERS:['ID','Owner','Created','Started','Finished','Status','Spec','Lease','Result'],MAX_TOTAL:150};
function lyricsAction_(db,users,sessions,d){
 const p=PropertiesService.getScriptProperties(),now=Date.now(),action=d.action.slice('queue_lyrics_'.length);
 if(p.getProperty('NEXUS_SCRIPT_MODE')!=='sandbox'||p.getProperty('NEXUS_SANDBOX_PAYWALL')!=='true'||d.paywall!==true)return {ok:false};
 let sh=db.getSheetByName(LYRICS_SANDBOX.SHEET);
 if(!sh&&action==='claim'){ensureSheet(db,LYRICS_SANDBOX.SHEET,LYRICS_SANDBOX.HEADERS);sh=db.getSheetByName(LYRICS_SANDBOX.SHEET);}
 if(!sh)return action==='status'?{ok:true,online:false,job:null}:{ok:false,code:'offline'};
 const all=sh.getLastRow()<2?[]:sh.getRange(2,1,sh.getLastRow()-1,9).getValues();
 const active=r=>['queued','running'].includes(r[5]);
 const change=(i,status)=>{all[i][5]=status;all[i][4]=now;sh.getRange(i+2,5,1,2).setValues([[now,status]]);};
 all.forEach((r,i)=>{if((r[5]==='running'&&now-Number(r[3])>10*60000)||(r[5]==='queued'&&now-Number(r[2])>10*60000))change(i,'failed');});
 const idOK=x=>typeof x==='string'&&/^[0-9a-f-]{36}$/.test(x);
 if(action==='claim'){
  if(d.ready===true)p.setProperty('NEXUS_LYRICS_SEEN',String(now));else p.deleteProperty('NEXUS_LYRICS_SEEN');
  if(d.ready!==true||all.some(r=>r[5]==='running'))return {ok:true,job:null};
  const i=all.findIndex(r=>r[5]==='queued');if(i<0)return {ok:true,job:null};
  const lease=Utilities.getUuid();sh.getRange(i+2,4,1,5).setValues([[now,'','running',all[i][6],lease]]);SpreadsheetApp.flush();
  return {ok:true,job:{id:all[i][0],lease,spec:JSON.parse(all[i][6])}};
 }
 if(action==='finish'||action==='fail'){
  const i=all.findIndex(r=>idOK(d.id)&&idOK(d.lease)&&r[0]===d.id&&r[7]===d.lease);if(i<0)return {ok:false};
  if(all[i][5]==='complete'&&action==='finish')return {ok:true};
  if(all[i][5]!=='running')return {ok:false};
  if(action==='fail'){change(i,'failed');SpreadsheetApp.flush();return {ok:true};}
  if(typeof d.lyrics!=='string'||d.lyrics.length>3500||d.lyrics.trim().split(/\s+/).length<8)return {ok:false};
  sh.getRange(i+2,9).setValue(JSON.stringify({lyrics:d.lyrics.trim()}));change(i,'complete');SpreadsheetApp.flush();return {ok:true};
 }
 if(typeof d.session!=='string'||!/^[a-f0-9]{64}$/.test(d.session))return {ok:false,code:'auth'};
 const ss=sessions.getLastRow()<2?[]:sessions.getRange(2,1,sessions.getLastRow()-1,3).getValues();
 const session=ss.find(r=>r[0]==='s:'+d.session&&Number(r[2])>now);
 const us=users.getLastRow()<2?[]:users.getRange(2,1,users.getLastRow()-1,9).getValues();
 const owner=session&&us.find(r=>r[0]===session[1]&&r[7]==='ACTIVE');if(!owner)return {ok:false,code:'auth'};
 const mine=all.filter(r=>r[1]===owner[0]),admitted=d.open===true||(typeof d.testEmail==='string'&&d.testEmail!==''&&String(owner[2]).toLowerCase()===d.testEmail);
 const online=admitted&&Number(p.getProperty('NEXUS_LYRICS_SEEN')||0)>now-120000;
 const publicJob=r=>r?{id:r[0],status:r[5],...(r[5]==='complete'?{lyrics:JSON.parse(r[8]).lyrics}:{})}:null;
 if(action==='status')return {ok:true,online,job:publicJob(d.id?mine.find(r=>r[0]===d.id):mine[mine.length-1])};
 if(action!=='submit')return {ok:false};
 if(!online)return {ok:false,code:'offline'};
 const day=Math.floor(now/86400000),today=all.filter(r=>Math.floor(Number(r[2])/86400000)===day);
 if(today.length>=6||today.filter(r=>r[1]===owner[0]).length>=3||all.length>=LYRICS_SANDBOX.MAX_TOTAL)return {ok:false,code:'limit'};
 if(mine.some(active)||all.filter(active).length>=3)return {ok:false,code:'busy'};
 const s=d.job;if(!s||typeof s.title!=='string'||!s.title||s.title.length>120||typeof s.genre!=='string'||s.genre.length>80||typeof s.description!=='string'||!s.description||s.description.length>1500||typeof s.idea!=='string'||s.idea.length>1500||!['Português (BR)','English','Español'].includes(s.language)||JSON.stringify(s).length>6500)return {ok:false};
 const row=[Utilities.getUuid(),owner[0],now,'','','queued',JSON.stringify(s),'',''];sh.appendRow(row);SpreadsheetApp.flush();return {ok:true,job:publicJob(row)};
}
