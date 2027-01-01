export type User={id:string,name:string,email:string,verified:boolean,method:string,phone?:string,phoneVerified?:boolean};
export type AuthConfig={enabled:boolean,googleEnabled?:boolean};
export async function authRequest<T>(route:string,body?:object):Promise<T>{
  const r=await fetch('/auth/'+route,{cache:'no-store',...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
  let data;try{data=await r.json();}catch{throw Error('Serviço de contas indisponível.');}
  if(!r.ok)throw Error(data.error||'Não foi possível concluir.');return data as T;
}
