import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
test('sandbox setup never adopts production credentials or production tabs; phone is stored as text',async()=>{
 const props=new Map([['NEXUS_SPREADSHEET_ID','test-private-sheet-1234567890']]),created=[],sheetNames=new Set(['Nexus_Users_Online','Nexus_Sessions_Online','Nexus_Online_Jobs']);
 const db={getSheetByName(name){return sheetNames.has(name)?{getRange(){return {setNumberFormat(){},getValues(){return [created.find(x=>x.name===name)?.headers||[]]}}}}:null;},insertSheet(name){sheetNames.add(name);return {appendRow(headers){created.push({name,headers:Array.from(headers)})},setFrozenRows(){},getRange(){return {getValues(){return [created.find(x=>x.name===name)?.headers||[]]}}}};}};
 const ctx=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)})},DriveApp:{Access:{PRIVATE:'private'},getFileById:id=>({getSharingAccess:()=> 'private',getEditors:()=>[],getViewers:()=>[]})},SpreadsheetApp:{openById:id=>{assert.equal(id,props.get('NEXUS_SPREADSHEET_ID'));return db}},Utilities:{getUuid:()=> 'test-uuid'},Logger:{log(){}},setupProduction(){},setupBillingSandbox(){},setupPaywallSandbox(){}});
 vm.runInContext(await readFile(new URL('../docs/apps-script/Nexus-Public-Code.gs',import.meta.url),'utf8'),ctx);
 props.set('NEXUS_PUBLIC_GATEWAY_SECRET','existing-production-secret');assert.throws(()=>ctx.setupSandbox(),/NEW Apps Script/);assert.equal(created.length,0);
 props.delete('NEXUS_PUBLIC_GATEWAY_SECRET');ctx.setupSandbox();
 assert.deepEqual(created.map(x=>x.name),['Nexus_Users_Sandbox','Nexus_Sessions_Sandbox']);
 assert.equal(created[0].headers.at(-1),'Telefone');
 assert.equal(ctx.phoneOK('+5511999990000'),true);assert.equal(ctx.phoneOK('=1+1'),false);
 assert.equal(ctx.safe('+5511999990000'),"'+5511999990000");
 assert.equal(ctx.profile(['id','test','test@example.com','','','','','ACTIVE','EMAIL_V2',"'+5511999990000"]).phone,'+5511999990000');
});
