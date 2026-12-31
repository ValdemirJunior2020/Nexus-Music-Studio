export const HEADER=['ID da conta','Nome','E-mail','E-mail verificado','Cadastro (UTC)','Último acesso (UTC)','Versão da política','Consentimento (UTC)','Método de acesso','Status do cadastro','Hash da senha','ID Google'];
export function checkPermissions(permissions,serviceEmail){
  if(!Array.isArray(permissions)||!permissions.some(p=>p.type==='user'&&p.role==='owner')||
    !permissions.some(p=>p.type==='user'&&p.role==='writer'&&p.emailAddress?.toLowerCase()===serviceEmail.toLowerCase())||
    permissions.some(p=>p.view==='published'||p.type!=='user'||(p.role!=='owner'&&p.emailAddress?.toLowerCase()!==serviceEmail.toLowerCase())))throw Error('Sheet unavailable');
}
export function createDirectory({request,sheetId,serviceEmail}){
  const base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(sheetId);
  const drive='https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(sheetId)+'/permissions';
  let queue=Promise.resolve(),waiting=0;
  async function restricted(){
    const permissions=[];let pageToken;
    do{const {data}=await request({url:drive,params:{fields:'nextPageToken,permissions(type,role,emailAddress,view,deleted)',pageSize:100,includePermissionsForView:'published',...(pageToken?{pageToken}:{})}});
      if(!Array.isArray(data.permissions))throw Error('Sheet unavailable');permissions.push(...data.permissions.filter(p=>!p.deleted));pageToken=data.nextPageToken;
      if(permissions.length>500)throw Error('Sheet unavailable');
    }while(pageToken);checkPermissions(permissions,serviceEmail);
  }
  async function transact(fn){
    await restricted();
    const {data:meta}=await request({url:base,params:{fields:'sheets(properties(title,gridProperties(rowCount,columnCount)))'}});
    const grid=meta.sheets?.find(s=>s.properties?.title==='Cadastros')?.properties?.gridProperties;
    if(!grid||grid.columnCount!==12||grid.rowCount<2||grid.rowCount>10000)throw Error('Sheet schema unavailable');
    const {data}=await request({url:base+'/values/'+encodeURIComponent('Cadastros!A1:L'+grid.rowCount),params:{valueRenderOption:'UNFORMATTED_VALUE'}});
    const rows=data.values||[];
    if(JSON.stringify(rows[0])!==JSON.stringify(HEADER))throw Error('Sheet header mismatch');
    const accounts=rows.slice(1).map((r,i)=>({r,index:i+2})).filter(a=>a.r.some(v=>v!==''&&v!=null));
    const ids=new Set(),emails=new Set(),subs=new Set();
    for(const {r} of accounts){if(!r[0]||!r[2]||ids.has(r[0])||emails.has(String(r[2]).toLowerCase())||(r[11]&&subs.has(r[11])))throw Error('Invalid directory record');ids.add(r[0]);emails.add(String(r[2]).toLowerCase());if(r[11])subs.add(r[11]);}
    const result=await fn(accounts);
    if(result?.row){
      const target=result.index??rows.length+1;
      if(target>grid.rowCount||result.row.length!==12)throw Error('Sheet full or invalid row');
      await restricted();
      const a1='Cadastros!A'+target+':L'+target;
      await request({url:base+'/values/'+encodeURIComponent(a1),method:'PUT',params:{valueInputOption:'RAW'},data:{range:a1,majorDimension:'ROWS',values:[result.row]}});
    }
    return result?.value;
  }
  return {transact(fn){
    if(waiting>=12)return Promise.reject(Error('Busy'));waiting++;
    const result=queue.then(()=>transact(fn));queue=result.catch(()=>{}).finally(()=>waiting--);return result;
  }};
}
