import {config} from './config.js?v=20261107-music1';
export function createBetaAccess({onDenied}){
 let allowed=false,revision=0,accessEpoch=0;
 function reset(){accessEpoch++;revision++;allowed=false;onDenied();}
 // The sampler is public. Never send a user's access token, cookies, or credentials.
 // Supabase's publishable key identifies the web app but does not authenticate a person.
 async function request(part){
  const response=await fetch(`${config.url}/functions/v1/zynora-beta/${part}`,{
   method:'POST',mode:'cors',credentials:'omit',cache:'no-store',
   headers:{apikey:config.key,'Content-Type':'application/json'},body:'{}'
  });
  if(!response.ok)throw Error(`Sampler ${part} unavailable (${response.status})`);
  return response.json();
 }
 async function refresh(){
  const current=++revision;
  // A temporary mobile connection failure must not close an open project.
  let next;
  try{next=(await request('status'))?.sampler;}catch{return allowed;}
  if(typeof next!=='boolean')return allowed;
  if(current!==revision)return false;
  const lost=allowed&&!next;allowed=next;if(lost){accessEpoch++;onDenied();}return allowed;
 }
 async function bundle(){
  const current=accessEpoch;
  try{
   const result=await request('bundle');
   if(current!==accessEpoch||result?.sampler!==true||result.song_studio!==false||typeof result.source!=='string')throw Error('Public sampler bundle unavailable');
   return result.source;
  }catch(error){if(current===accessEpoch)reset();throw error;}
 }
 window.addEventListener('focus',()=>refresh());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
 setInterval(()=>{if(!document.hidden)refresh();},60000);
 return {refresh,reset,bundle,isAllowed:()=>allowed};
}

