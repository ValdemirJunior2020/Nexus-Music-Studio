import {mkdir,open,unlink} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const directory=new URL('./private/',import.meta.url);
const lock=new URL('ace-generation.lock',directory);
export async function reserveEngine(){
  await mkdir(directory,{recursive:true});
  let fd;try{fd=await open(lock,'wx');}catch(e){if(e.code==='EEXIST')return null;throw e;}
  try{await fd.writeFile(JSON.stringify({pid:process.pid,startedAt:new Date().toISOString()}));}finally{await fd.close();}
  let released=false;return async()=>{if(!released){await unlink(lock);released=true;}};
}
export const lockPath=fileURLToPath(lock);
