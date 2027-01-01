// Separate test project only. All operations run under the gateway's ScriptLock.
const PAYWALL={PREVIEWS:'Nexus_Previews_Sandbox',UNLOCKS:'Nexus_Unlocks_Sandbox'};
function setupPaywallSandbox(){
 const lock=LockService.getScriptLock();lock.waitLock(10000);
 try{
  const db=SpreadsheetApp.openById(PUBLIC_CONFIG.SPREADSHEET_ID);
  if(!db.getSheetByName(BILLING_SHEET)||!db.getSheetByName(PRODUCTION.SHEET))throw Error('Run setupBillingSandbox and setupProduction first.');
  ensureSheet(db,PAYWALL.PREVIEWS,['Job_ID','Preview_File']);
  ensureSheet(db,PAYWALL.UNLOCKS,['Job_ID','Owner','Payment_Ref','Unlocked_MS']);
  PropertiesService.getScriptProperties().setProperty('NEXUS_SANDBOX_PAYWALL','true');
 }finally{lock.releaseLock();}
}
function paywallRows_(sheet,n){return sheet.getLastRow()<2?[]:sheet.getRange(2,1,sheet.getLastRow()-1,n).getValues();}
function paywallState_(db){
 const previewSheet=db.getSheetByName(PAYWALL.PREVIEWS),unlockSheet=db.getSheetByName(PAYWALL.UNLOCKS),billing=db.getSheetByName(BILLING_SHEET);
 if(!previewSheet||!unlockSheet||!billing)return null;
 const previews=paywallRows_(previewSheet,2),unlocks=paywallRows_(unlockSheet,4),paid=paywallRows_(billing,8).filter(r=>r[5]==='PAID'&&['US','BR'].includes(r[2]));
 const packageSize=r=>r[2]==='US'?3:2;
 const remaining=r=>Math.max(0,packageSize(r)-unlocks.filter(u=>u[2]===r[0]&&u[1]===r[1]).length);
 const hasUnlock=(id,owner)=>unlocks.some(u=>u[0]===id&&u[1]===owner&&paid.some(p=>p[0]===u[2]&&p[1]===owner));
 return {previews,previewSheet,credits:owner=>paid.filter(r=>r[1]===owner).reduce((n,r)=>n+remaining(r),0),hasUnlock,
  unlock(id,owner){
   if(hasUnlock(id,owner))return {ok:true};
   const p=paid.find(r=>r[1]===owner&&remaining(r)>0);
   if(!p)return {ok:false,code:'credits'};
   // The debit and entitlement are the same append-only row: no two-step counter.
   unlockSheet.appendRow([id,owner,p[0],Date.now()]);SpreadsheetApp.flush();
   return {ok:true};
  }
 };
}
