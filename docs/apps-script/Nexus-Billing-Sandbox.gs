// Sandbox only. Called by doPost under the existing ScriptLock and gateway check.
const BILLING_SHEET = "Nexus_Billing_Sandbox";
const BILLING_HEADERS = ["Reference","User_ID","Region","Order_ID","Capture_ID","Status","Created_MS","Updated_MS"];
function setupBillingSandbox(){
  ensureSheet(SpreadsheetApp.openById(PUBLIC_CONFIG.SPREADSHEET_ID),BILLING_SHEET,BILLING_HEADERS);
}
function billingAction_(db,users,sessions,d){
  const sheet=db.getSheetByName(BILLING_SHEET);
  if(!sheet)return {ok:false};
  const rows=s=>s.getLastRow()<2?[]:s.getRange(2,1,s.getLastRow()-1,s===sheet?8:s===users?9:3).getValues();
  const all=rows(sheet),now=Date.now(),orderOK=v=>typeof v==="string"&&/^[A-Z0-9]{10,32}$/.test(v);
  const change=(i,col,val)=>sheet.getRange(i+2,col).setValue(val);
  if(d.action==="billing_revoke"){
    if(!orderOK(d.capture)&&!orderOK(d.id))return {ok:false};
    const i=all.findIndex(r=>(orderOK(d.capture)&&r[4]===d.capture)||(orderOK(d.id)&&r[3]===d.id));
    // Unknown capture is retried by PayPal; never acknowledge a lost reversal.
    if(i<0)return {ok:false};
    change(i,6,"REVOKED");change(i,8,now);SpreadsheetApp.flush();return {ok:true};
  }
  if(typeof d.session!=="string"||!/^[a-f0-9]{64}$/.test(d.session))return {ok:false};
  const s=rows(sessions).find(r=>r[0]==="s:"+d.session&&Number(r[2])>now);
  const u=s&&rows(users).find(r=>r[0]===s[1]&&r[7]==="ACTIVE");
  if(!u)return {ok:false};
  const owner=u[0],mine=all.filter(r=>r[1]===owner);
  if(d.action==="billing_balance"&&typeof paywallState_==="function"){const state=paywallState_(db);if(state)return {ok:true,credits:state.credits(owner)};}
  if(d.action==="billing_balance")return {ok:true,credits:mine.filter(r=>r[5]==="PAID").reduce((n,r)=>n+(r[2]==="US"?3:2),0)};
  if(d.action==="billing_reserve"){
    if(!["US","BR"].includes(d.region)||typeof d.ref!=="string"||!/^[a-f0-9-]{36}$/.test(d.ref)||all.some(r=>r[0]===d.ref)||mine.filter(r=>Number(r[6])>now-3600000).length>=5||all.length>=5000)return {ok:false};
    sheet.appendRow([d.ref,owner,d.region,"","","RESERVED",now,now]);SpreadsheetApp.flush();return {ok:true};
  }
  if(d.action==="billing_attach"){
    const i=all.findIndex(r=>r[0]===d.ref&&r[1]===owner&&r[5]==="RESERVED");
    if(i<0||!orderOK(d.id)||all.some(r=>r[3]===d.id))return {ok:false};
    change(i,4,d.id);change(i,6,"PENDING");change(i,8,now);SpreadsheetApp.flush();return {ok:true};
  }
  if(!orderOK(d.id))return {ok:false};
  const i=all.findIndex(r=>r[3]===d.id&&r[1]===owner);
  if(i<0)return {ok:false};
  const row=all[i];
  if(d.action==="billing_lookup")return {ok:true,id:row[3],ref:row[0],region:row[2],status:row[5]};
  if(d.action==="billing_complete"){
    if(row[5]==="PAID")return {ok:row[4]===d.capture};
    const p=row[2]==="US"?["USD","9.99"]:["BRL","3.99"];
    if(row[5]!=="PENDING"||d.region!==row[2]||d.currency!==p[0]||d.amount!==p[1]||!orderOK(d.capture)||all.some(r=>r[4]===d.capture))return {ok:false};
    sheet.getRange(i+2,5,1,2).setValues([[d.capture,"PAID"]]);change(i,8,now);SpreadsheetApp.flush();return {ok:true};
  }
  return {ok:false};
}
