// Expose a narrow adapter in the same module as the server-delivered sampler.
// The original pad, loop, undo, backup and project handlers remain authoritative.
export const samplerBridge = `
export const samplerAPI = {
  showMenu:()=>showMenu(),
  get session(){return project},
  get target(){return view==='loops'&&currentLoop()?.kind==='steps'
    ?currentLoop().tracks[selectedLoopTrack]:part()},
  audio:()=>engine.init(true),
  get output(){return engine.graph.master},
  get history(){return undoStack},
  get buffers(){return engine.buffers},
  get reversed(){return engine.reverseBuffers},
  assign(id){assignSound(id);renderLibrary();renderSound();},
  encode:encodeWav,
  save:flush,
  status:uiStatus,
  onRender(after){
    const original=renderLibrary;
    renderLibrary=function(){original();after()};
    $('#ht-search').oninput=renderLibrary;
    $('#ht-category').onchange=renderLibrary;
  }
};`;

const byId=id=>document.getElementById(id);
const t=(de,en)=>document.documentElement.lang.startsWith('de')?de:en;
const element=(tag,text)=>{
  const el=document.createElement(tag);
  if(text)el.textContent=text;
  if(tag==='button')el.type='button';
  return el;
};
const names=['kick','snare','hat','bass','lead','fx'];
const categories=['Kick','Drums','Drums','Bass','Lead','FX'];
const translations={Becken:'Cymbals',Abwärts:'Downlifters',Atmosphäre:'Atmosphere',Rauschen:'Noise',Gitarre:'Guitar'};
const groupName=g=>t(g,translations[g]||g);
const pageSize=32;
async function getSound(item,ctx,signal,api){
  if(item.native){
    await import('./song-studio/sounds.js?v=05d12a9216');
    const raw=atob(window.ZSounds[names[item.default]]);
    const buffer=ctx.createBuffer(1,raw.length/2,44100);
    const channel=buffer.getChannelData(0);
    for(let i=0;i<channel.length;i++){
      const n=raw.charCodeAt(2*i) | (raw.charCodeAt(2*i+1)<<8);
      channel[i]=(n>=32768?n-65536:n)/32768;
    }
    return {buffer,bytes:api.encode(buffer),type:'audio/wav'};
  }
  if(!/^audio\/[0-9a-f]{14}\.mp3$/.test(item.url))throw Error();
  const response=await fetch('./song-studio/'+item.url+(item.rev?'?v='+encodeURIComponent(item.rev):''),{mode:'same-origin',cache:'force-cache',signal});
  if(!response.ok)throw Error();
  const bytes=await response.arrayBuffer();
  if(!bytes.byteLength||bytes.byteLength>1048576)throw Error();
  const buffer=await ctx.decodeAudioData(bytes.slice(0));
  return {buffer,bytes,type:'audio/mpeg'};
}

// Discard only unused bank copies that cannot be reached by Undo.
// Keep user imports, recordings and samples used in other parts or loops.
function prune(api){
  const p=api.session;
  const used=new Set(p.parts.map(x=>x.sound));
  used.add(p.song?.sound);
  for(const loop of p.loops||[]){
    used.add(loop.sound);
    for(const track of loop.tracks||[])used.add(track.sound);
  }
  for(const [id,s] of Object.entries(p.samples)){
    if(!id.startsWith('import-bank-')||!s.bankId||used.has(id))continue;
    if(api.history.some(snap=>snap.includes('"'+id+'"')))continue;
    delete p.samples[id];
    api.buffers.delete(id);
    api.reversed.delete(id);
  }
}
export function installBank(api){
  const studio=byId('studio-dialog'),workspace=byId('sampler-workspace');
  const search=byId('ht-search'),category=byId('ht-category'),list=byId('ht-sound-list');
  const phone= document.querySelector('dialog.phone-library');
  function language(){
    const label=t('Sounds suchen …','Search sounds…');
    search.placeholder=label;search.ariaLabel=label;
    category.ariaLabel=t('Soundkategorie','Sound category');
    if(phone){
      phone.querySelector('h3').textContent=t('Soundbibliothek','Sound library');
      const close=phone.querySelector(':scope > button:last-child');
      if(close){close.ariaLabel=t('Schließen','Close');close.textContent='×'}
    }
  }
  language();
  window.addEventListener('zynora-language-change',language);
  // The phone layer ends at 599 px, while the desktop rail starts at 761.
  // Reuse the same library dialog in that interval, including after rotation.
  const rail=list.closest('.ht-library'),compact=matchMedia('(min-width:600px) and (max-width:760px)');
  const opener=element('button','Sounds ♫');opener.id='zb-compact';opener.hidden=true;
  const padHeader=workspace.querySelector('[data-panel=perform] .ht-sectionhead');
  padHeader.append(opener);
  const dock=()=>{
    opener.hidden=!compact.matches;
    if(!compact.matches&&phone?.open&&!matchMedia('(max-width:599px)').matches)phone.close();
    if(rail.closest('dialog.phone-library')&&!matchMedia('(max-width:599px)').matches)
      workspace.querySelector('.ht-body').prepend(rail);
  };
  function openCompact(){
    if(!compact.matches||!phone)return;
    phone.querySelector(':scope > button:last-child').before(rail);
    if(!phone.open)phone.showModal();
  }
  opener.onclick=openCompact;
  compact.addEventListener('change',dock);
  phone?.addEventListener('close',dock);
  dock();
  const toggle=element('button'),note=element('div');
  toggle.id='zb-bank';note.id='zb-note';note.setAttribute('role','status');
  search.before(toggle);category.after(note);
  let entries=[],loading,request,preview,last,activeButton,page=0;
  function cancel(){
    request?.abort();request=null;
    if(preview){preview.stop();preview=null}
    activeButton?.removeAttribute('aria-busy');activeButton=null;
    note.textContent='';
  }
  async function choose(item,button,listen){
    const repeat=preview&&activeButton===button;
    cancel();
    if(repeat)return;
    const project=api.session,target=api.target;
    const id='import-bank-'+item.id;
    const action=new AbortController();
    request=action;activeButton=button;
    button.setAttribute('aria-busy','true');
    const current=()=>request===action&&project===api.session&&target===api.target&&studio.open&&!workspace.hidden;
    const timeout=setTimeout(()=>action.abort(),16000);
    note.textContent=t('Lade … ','Loading … ')+item.name;
    try{
      const ctx=await api.audio();
      if(!current())return;
      const data=last?.item===item?last:await getSound(item,ctx,action.signal,api);
      if(!current())return;
      if(action.signal.aborted)throw Error();
      last={...data,item};
      if(listen){
        const src=ctx.createBufferSource();
        src.buffer=data.buffer;src.connect(api.output);
        src.onended=()=>{src.disconnect();if(preview===src){preview=null;cancel()}};
        preview=src;src.start();
        note.textContent='▶ '+item.name;
        return;
      }
      prune(api);
      const samples=Object.values(project.samples);
      if(!project.samples[id]&&(samples.length>=64||samples.reduce((n,x)=>n+x.bytes.byteLength,0)+data.bytes.byteLength>96*1024*1024)){
        note.textContent=t('Das Sample-Limit des Projekts ist erreicht.','Project sample limit reached.');
        return;
      }
      project.samples[id]={name:item.name,type:data.type,bytes:data.bytes,bankId:item.id};
      api.buffers.set(id,data.buffer);api.reversed.delete(id);
      api.assign(id);
      prune(api);
      note.textContent='';
      list.closest('dialog.phone-library[open]')?.close();
      try{await api.save()}catch{api.status(t('Speichern fehlgeschlagen. Bitte Backup sichern.','Could not save. Please back up your project.'),true)}
    }catch{
      if(current())note.textContent=t('Sound nicht geladen. Bitte erneut antippen.','Could not load sound. Tap to retry.');
    }finally{
      clearTimeout(timeout);
      if(request===action&&!preview){
        button.removeAttribute('aria-busy');activeButton=null;request=null;
        if(project!==api.session||target!==api.target)note.textContent='';
      }
    }
  }
  function showBank(){
    if(!entries.length){load();return}
    category.value=category.value.startsWith('bank')?'all':'bank';
    search.value='';filter();
  }
  function filter(){cancel();page=0;list.scrollTop=0;category.onchange()}
  function appendRows(){
    const cat=category.value,bank=cat.startsWith('bank');
    toggle.setAttribute('aria-pressed',String(bank));
    toggle.textContent=bank?t('‹ Alle Sounds','‹ All sounds'):'Song Studio · '+entries.length+' Sounds';
    const mobile=element('button','Song Studio · '+entries.length+' Sounds');
    mobile.onclick=()=>{
      openCompact();
      const dialog=list.closest('dialog.phone-library');
      if(!dialog)return;
      byId('ht-mobile-sound-list').hidden=true;
      byId('ht-mobile-sound-picker').setAttribute('aria-expanded','false');
      category.value='bank';search.value='';filter();
      if(!dialog.open)dialog.showModal();
    };
    if(phone)byId('ht-mobile-sound-list').prepend(mobile);
    if(!entries.length){toggle.textContent=t('Soundbibliothek laden','Load sound library');return}
    const q=search.value.toLowerCase().trim().split(/\s+/);
    const hits=entries.filter(item=>{
      if(!['all','bank','bank:'+item.group,categories[item.track]].includes(cat))return false;
      const words=[item.name,item.pack,item.group,groupName(item.group),categories[item.track]].join(' ').toLowerCase();
      return q.every(word=>words.includes(word));
    });
    if(!hits.length){
      if(!list.children.length)list.append(element('p',t('Keine passenden Sounds','No matching sounds')));
      return;
    }
    page=Math.min(page,Math.ceil(hits.length/pageSize)-1);
    const first=page*pageSize,end=Math.min(hits.length,first+pageSize);
    const nav=element('div');nav.className='zb-nav';
    const prev=element('button','‹'),next=element('button','›');
    prev.disabled=!page;next.disabled=end>=hits.length;
    prev.ariaLabel=t('Vorherige Sounds','Previous sounds');next.ariaLabel=t('Weitere Sounds','More sounds');
    function turn(delta){
      cancel();page+=delta;
      if(!bank)category.value=cat==='all'?'bank':cat;
      category.onchange();
      list.scrollTop=list.querySelector('.zb-nav').getBoundingClientRect().top-list.getBoundingClientRect().top+list.scrollTop;
    }
    prev.onclick=()=>turn(-1);next.onclick=()=>turn(1);
    nav.append(prev,element('span',(first+1)+'–'+end+' / '+hits.length),next);
    list.append(nav);
    for(const item of hits.slice(first,end)){
      const row=element('div'),listen=element('button','▶︎'),assign=element('button');
      row.className='ht-sound-row zb-row';row.dataset.sample=item.id;row.dataset.userContent='true';
      listen.ariaLabel=t('Vorhören ','Preview ')+item.name;
      assign.append(element('strong',item.name),element('small',groupName(item.group)+' · '+item.pack));
      listen.onclick=()=>choose(item,listen,true);
      assign.onclick=e=>{e.stopPropagation();choose(item,assign,false)};
      row.append(listen,assign);list.append(row);
    }
  }
  async function load(){
    if(loading||entries.length)return;
    loading=true;
    try{
      await import('./song-studio/library.js?v=3c02eefe23');
      entries=window.ZLibrary;
      category.add(new Option('Song Studio · '+entries.length,'bank'));
      const groups=element('optgroup');groups.label='Song Studio';
      for(const group of new Set(entries.map(x=>x.group)))groups.append(new Option(groupName(group),'bank:'+group));
      category.append(groups);
      note.textContent='';
      if(api.session)category.onchange();
    }catch{
      toggle.textContent=t('Soundbibliothek erneut laden','Reload sound library');
    }finally{loading=false}
  }
  function reset(){cancel();page=0;list.scrollTop=0}
  toggle.onclick=showBank;
  search.addEventListener('input',reset,true);
  category.addEventListener('change',reset,true);
  api.onRender(appendRows);
  studio.addEventListener('close',cancel);
  document.addEventListener('close',e=>{if(e.target.matches('dialog.phone-library'))cancel()},true);
  byId('ht-stop').addEventListener('click',cancel);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel()});
  new MutationObserver(()=>{if(workspace.hidden)cancel()}).observe(workspace,{attributes:true,attributeFilter:['hidden']});
  list.addEventListener('click',e=>{if(!e.target.closest('.zb-row,.zb-nav'))cancel()},true);
  byId('choose-sampler').addEventListener('click',load);
  toggle.textContent=t('Soundbibliothek laden','Load sound library');
}
