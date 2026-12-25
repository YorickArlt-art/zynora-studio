import {translate} from './i18n.js?v=studio-course1';
import {config} from './config.js?v=20261107-music1';
export function createBetaAccess({getClient,getUser,onDenied}){
 let allowed=false,revision=0,accessEpoch=0;
 const button=document.querySelector('#open-studio');
 const note=document.querySelector('#studio-unavailable');
 const badge=document.querySelector('#beta-version');
 const render=()=>{
   button.disabled=false;
  button.textContent=translate('Open Zynora Studio');
  note.textContent=translate('The studio opens without an account.');
  badge.hidden=false;badge.textContent='Version 1.2';
 };
 function reset(){accessEpoch++;revision++;allowed=false;render();onDenied();}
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
  let next=false;try{next=(await request('status'))?.sampler===true;}catch{}
  if(current!==revision)return false;
  const lost=allowed&&!next;allowed=next;render();if(lost){accessEpoch++;onDenied();}return allowed;
 }
 async function bundle(){
  const current=accessEpoch;
  try{
   const result=await request('bundle');
   if(current!==accessEpoch||result?.sampler!==true||result.song_studio!==false||typeof result.source!=='string')throw Error('Public sampler bundle unavailable');
   return result.source;
  }catch(error){if(current===accessEpoch)reset();throw error;}
 }
 window.addEventListener('zynora-language-change',render);
 window.addEventListener('focus',()=>refresh());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
 setInterval(()=>{if(!document.hidden)refresh();},60000);
 render();return {refresh,reset,bundle,isAllowed:()=>allowed};
}

