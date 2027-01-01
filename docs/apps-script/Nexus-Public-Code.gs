// Nexus Music Studio — SANDBOX account directory on the owner’s existing spreadsheet.
// Create a NEW Apps Script project. Leave the original local Code.gs unchanged.
const PUBLIC_CONFIG = {
  get SPREADSHEET_ID() { const id=PropertiesService.getScriptProperties().getProperty("NEXUS_SPREADSHEET_ID"); if(!id||!/^[-_a-zA-Z0-9]{20,}$/.test(id))throw Error("Configure NEXUS_SPREADSHEET_ID in the new sandbox script."); return id; },
  USERS: "Nexus_Users_Sandbox",
  SESSIONS: "Nexus_Sessions_Sandbox",
  MAX_USERS: 1000,
  SESSION_MS: 21600000
};
function setupSandbox(){
  const props=PropertiesService.getScriptProperties();
  // An existing production script already has these properties. Never adopt it.
  if(props.getProperty("NEXUS_SCRIPT_MODE")!=="sandbox"&&(props.getProperty("NEXUS_PUBLIC_GATEWAY_SECRET")||props.getProperty("NEXUS_AUDIO_FOLDER")))throw Error("Use a NEW Apps Script project, not production.");
  const id=PUBLIC_CONFIG.SPREADSHEET_ID;
  const file=DriveApp.getFileById(id);
  if(file.getSharingAccess()!==DriveApp.Access.PRIVATE||file.getEditors().length||file.getViewers().length)throw Error("Spreadsheet must be private before collecting personal information.");
  props.setProperty("NEXUS_SCRIPT_MODE","sandbox");
  setup();setupProduction();setupBillingSandbox();setupPaywallSandbox();
}
function setup() {
  if(PropertiesService.getScriptProperties().getProperty("NEXUS_SCRIPT_MODE")!=="sandbox")throw Error("Run setupSandbox first.");
  const ss = SpreadsheetApp.openById(PUBLIC_CONFIG.SPREADSHEET_ID);
  ensureSheet(ss, PUBLIC_CONFIG.USERS, ["ID","Nome","Email","Password_Hash","Salt","Data_Cadastro","Ultimo_Login","Status","Metodo","Telefone"]);
  ss.getSheetByName(PUBLIC_CONFIG.USERS).getRange("J:J").setNumberFormat("@");
  ensureSheet(ss, PUBLIC_CONFIG.SESSIONS, ["Session_Hash","User_ID","Expires_MS"]);
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty("NEXUS_PUBLIC_GATEWAY_SECRET")) {
    props.setProperty("NEXUS_PUBLIC_GATEWAY_SECRET", Utilities.getUuid() + Utilities.getUuid());
  }
  Logger.log("Nexus Online configurado. Copie a propriedade NEXUS_PUBLIC_GATEWAY_SECRET diretamente para o Netlify, nunca para o código.");
}
function ensureSheet(ss, name, headers) {
  let s = ss.getSheetByName(name);
  if (!s) { s = ss.insertSheet(name); s.appendRow(headers); s.setFrozenRows(1); }
  if (s.getRange(1,1,1,headers.length).getValues()[0].join("|") !== headers.join("|")) throw Error("Cabeçalhos inválidos: " + name);
}
function doGet() { return output({ok:true,service:"Nexus Public Auth",version:2}); }
function doPost(e) {
  let lock;
  try {
    if (!e || !e.postData || e.postData.contents.length > 4*1024*1024+4096) return output({ok:false});
    const d = JSON.parse(e.postData.contents);
    const props=PropertiesService.getScriptProperties();
    if(props.getProperty("NEXUS_SCRIPT_MODE")!=="sandbox")return output({ok:false});
    const secret = props.getProperty("NEXUS_PUBLIC_GATEWAY_SECRET");
    if (!secret || !equal(d.gateway,secret)) return output({ok:false});
    lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) return output({ok:false});
    const db = SpreadsheetApp.openById(PUBLIC_CONFIG.SPREADSHEET_ID);
    const users = db.getSheetByName(PUBLIC_CONFIG.USERS), sessions = db.getSheetByName(PUBLIC_CONFIG.SESSIONS);
    if (!users || !sessions) return output({ok:false});
    if (typeof d.action==="string" && d.action.startsWith("queue_")) return output(queueAction_(db, users, sessions, d));
    if(e.postData.contents.length>8192)return output({ok:false});
    if (typeof d.action==="string" && d.action.startsWith("billing_")) return output(billingAction_(db, users, sessions, d));
    const rows = () => users.getLastRow()<2?[]:users.getRange(2,1,users.getLastRow()-1,10).getValues();
    const find = (field,value) => { const all=rows(), i=all.findIndex(r=>String(r[field])===value); return i<0?null:{row:i+2,data:all[i]}; };
    const hex = s => typeof s==="string" && /^[a-f0-9]{64}$/.test(s);
    const emailOK = s => typeof s==="string" && s.length<=254 && /^[a-z0-9][a-z0-9._+%-]*@[a-z0-9.-]+\.[a-z]{2,}$/i.test(s);
    if (d.action==="permit") {
      if (!emailOK(d.email)||!hex(d.ip)||!["signup","login"].includes(d.kind)||!allow(d)) return output({ok:false});
      const u=d.kind==="login"?find(2,d.email):null;
      return output({ok:true,user:u&&u.data[7]==="ACTIVE"?{id:u.data[0],hash:String(u.data[3]).slice(2),salt:String(u.data[4]).slice(2)}:null});
    }
    if (d.action==="register") {
      if (!phoneOK(d.phone)||!emailOK(d.email)||typeof d.name!=="string"||!d.name.trim()||d.name.length>180||!hex(d.hash)||!hex(d.salt)||!hex(d.session)||find(2,d.email)||users.getLastRow()-1>=PUBLIC_CONFIG.MAX_USERS) return output({ok:false});
      const id=Utilities.getUuid(),now=new Date().toISOString();
      const row=[id,safe(d.name),d.email,"h:"+d.hash,"s:"+d.salt,now,now,"ACTIVE","EMAIL_V2",safe(d.phone)];
      if (!newSession(sessions,d.session,id)) return output({ok:false});
      users.appendRow(row); SpreadsheetApp.flush();
      return output({ok:true,user:profile(row)});
    }
    if (d.action==="login") {
      const u=find(0,String(d.id||""));
      if (!u||u.data[7]!=="ACTIVE"||!hex(d.session)||!newSession(sessions,d.session,u.data[0])) return output({ok:false});
      users.getRange(u.row,7).setValue(new Date().toISOString());
      SpreadsheetApp.flush(); return output({ok:true,user:profile(u.data)});
    }
    if (d.action==="session"||d.action==="logout") {
      if (!hex(d.session)) return output({ok:false});
      const entries=sessions.getLastRow()<2?[]:sessions.getRange(2,1,sessions.getLastRow()-1,3).getValues();
      const index=entries.findIndex(r=>r[0]==="s:"+d.session);
      if (index<0) return output({ok:false});
      if (d.action==="logout") {sessions.deleteRow(index+2); return output({ok:true});}
      if (Number(entries[index][2])<=Date.now()) {sessions.deleteRow(index+2); return output({ok:false});}
      const u=find(0,String(entries[index][1])); return output(u&&u.data[7]==="ACTIVE"?{ok:true,user:profile(u.data)}:{ok:false});
    }
    return output({ok:false});
  } catch (_) { return output({ok:false}); }
  finally { if (lock&&lock.hasLock()) lock.releaseLock(); }
}
function allow(d) {
  // Persistent fixed-window limits, under the script lock. Old keys are discarded.
  const props=PropertiesService.getScriptProperties(), bucket=Math.floor(Date.now()/900000),prefix="RATE:"+bucket+":";
  if (props.getProperty("RATE_BUCKET")!==String(bucket)) {
    Object.keys(props.getProperties()).filter(k=>k.startsWith("RATE:")&&!k.startsWith(prefix)).forEach(k=>props.deleteProperty(k));
    props.setProperty("RATE_BUCKET",String(bucket));
  }
  const digest=Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,d.email));
  const limits=[[prefix+"GLOBAL",90],[prefix+"IP:"+d.ip,12],[prefix+"EMAIL:"+digest,5]];
  const updates={};
  for (const [key,max] of limits) {const n=Number(props.getProperty(key)||0);if(n>=max)return false;updates[key]=String(n+1);}
  props.setProperties(updates);return true;
}
function newSession(sheet,hash,id) {
  const all=sheet.getLastRow()<2?[]:sheet.getRange(2,1,sheet.getLastRow()-1,3).getValues();
  for(let i=all.length-1;i>=0;i--)if(Number(all[i][2])<=Date.now())sheet.deleteRow(i+2);
  if(sheet.getLastRow()>3000)return false;
  sheet.appendRow(["s:"+hash,id,Date.now()+PUBLIC_CONFIG.SESSION_MS]);return true;
}
function phoneOK(s){return typeof s==="string"&&/^\+[1-9][0-9]{7,14}$/.test(s);}
function profile(r){const phone=String(r[9]||"").replace(/^'/,"");return {id:String(r[0]),name:String(r[1]),email:String(r[2]),phone:phoneOK(phone)?phone:"",phoneVerified:false,verified:false,method:"EMAIL_V2"};}
function safe(s){return /^[=+\-@\t\r]/.test(s)?"'"+s:s;}
function equal(a,b){if(typeof a!=="string"||a.length!==b.length)return false;let v=0;for(let i=0;i<a.length;i++)v|=a.charCodeAt(i)^b.charCodeAt(i);return v===0;}
function output(x){return ContentService.createTextOutput(JSON.stringify(x)).setMimeType(ContentService.MimeType.JSON);}
