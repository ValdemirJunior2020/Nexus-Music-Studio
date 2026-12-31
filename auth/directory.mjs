// A single-process administrative directory, never an identity/authorization database.
export const HEADER=['ID da conta','Nome','E-mail','E-mail verificado','Cadastro (UTC)','Último acesso (UTC)','Versão da política','Consentimento (UTC)','Método de acesso','Status do cadastro'];

export function checkPermissions(permissions,serviceEmail){
  if(!Array.isArray(permissions)||!permissions.some(p=>p.type==='user'&&p.role==='owner')||
    !permissions.some(p=>p.type==='user'&&p.role==='writer'&&p.emailAddress?.toLowerCase()===serviceEmail.toLowerCase())||
    permissions.some(p=>p.view==='published'||p.type!=='user'||(p.role!=='owner'&&p.emailAddress?.toLowerCase()!==serviceEmail.toLowerCase())))throw Error('Directory sharing is not restricted');
}

export function createDirectory({request,sheetId,serviceEmail,now=()=>new Date().toISOString()}){
  const base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(sheetId);
  const drive='https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(sheetId)+'/permissions';
  let queue=Promise.resolve(),waiting=0;
  async function restricted(){
    const permissions=[];let pageToken;
    do{
      const {data}=await request({url:drive,params:{fields:'nextPageToken,permissions(type,role,emailAddress,view,deleted)',pageSize:100,includePermissionsForView:'published',...(pageToken?{pageToken}:{})}});
      if(!Array.isArray(data.permissions))throw Error('Cannot check directory permissions');
      permissions.push(...data.permissions.filter(p=>!p.deleted));pageToken=data.nextPageToken;
      if(permissions.length>500)throw Error('Unexpected directory permissions');
    }while(pageToken);
    checkPermissions(permissions,serviceEmail);
  }
  async function sync(profile,version,accept){
    await restricted();
    const {data:meta}=await request({url:base,params:{fields:'sheets(properties(title,gridProperties(rowCount,columnCount)))'}});
    const grid=meta.sheets?.find(s=>s.properties?.title==='Cadastros')?.properties?.gridProperties;
    if(!grid||grid.columnCount!==HEADER.length||grid.rowCount<2||grid.rowCount>10000)throw Error('Unexpected registration grid');
    const range='Cadastros!A1:J'+grid.rowCount;
    const {data}=await request({url:base+'/values/'+encodeURIComponent(range),params:{valueRenderOption:'UNFORMATTED_VALUE'}});
    const rows=data.values||[];
    if(JSON.stringify(rows[0])!==JSON.stringify(HEADER))throw Error('Registration headers changed');
    const matches=rows.map((r,i)=>r[0]===profile.id?i:-1).filter(i=>i>0);
    if(matches.length>1)throw Error('Duplicate directory ID');
    const index=matches[0],old=index===undefined?null:rows[index];
    const accepted=old?.[6]===version&&Boolean(old?.[7]);
    if(!accepted&&!accept)return {registered:false,needsConsent:true};
    const stamp=now();
    const row=[profile.id,profile.name,profile.email,true,old?.[4]||stamp,stamp,version,accepted?old[7]:stamp,profile.method,'Concluído'];
    const target=index===undefined?rows.length+1:index+1;
    if(target>grid.rowCount)throw Error('Registration grid full');
    // Recheck sharing just before writing. Never use user-entered/formula evaluation.
    await restricted();
    const a1='Cadastros!A'+target+':J'+target;
    await request({url:base+'/values/'+encodeURIComponent(a1),method:'PUT',params:{valueInputOption:'RAW'},data:{range:a1,majorDimension:'ROWS',values:[row]}});
    return {registered:true,needsConsent:false};
  }
  return {sync(profile,version,accept){
    if(waiting>=20)return Promise.reject(Error('Directory busy'));
    waiting++;
    const result=queue.then(()=>sync(profile,version,accept));
    queue=result.catch(()=>{}).finally(()=>{waiting--;});
    return result;
  }};
}
