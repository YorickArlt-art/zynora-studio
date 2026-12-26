'use strict';
// The offline build embeds MP3 data. On the web only the selected sound is
// fetched. Keep a small, bounded cache and save real audio in the project.
window.ZAssets=(()=>{
 const recent=new Map();
 async function get(x,signal){
   const url=x.url;
   if(/^data:audio\/mpeg;base64,/i.test(url))return url;
   if(!/^audio\/[0-9a-f]{14}\.mp3$/.test(url))throw Error('Ungültiger Soundpfad.');
   if(recent.has(url))return recent.get(url);
   if(signal?.aborted)throw new DOMException('Abgebrochen','AbortError');
   const request=new AbortController(),cancel=()=>request.abort();
   const timeout=setTimeout(cancel,18000);
   signal?.addEventListener('abort',cancel,{once:true});
   try{
     const res=await fetch(x.rev ? url+'?v='+encodeURIComponent(x.rev) : url,{signal:request.signal,mode:'same-origin',cache:'force-cache'});
     if(!res.ok||Number(res.headers.get('Content-Length'))>1048576)throw Error();
     const bytes=new Uint8Array(await res.arrayBuffer());
     if(bytes.length<4||bytes.length>1048576||!(bytes[0]===255&&(bytes[1]&224)===224||bytes[0]===73&&bytes[1]===68&&bytes[2]===51))throw Error();
     let raw='';
     for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
     const data='data:audio/mpeg;base64,'+btoa(raw);
     recent.set(url,data);
     if(recent.size>24)recent.delete(recent.keys().next().value);
     return data
   }catch(e){
     if(signal?.aborted)throw e;
     throw Error('„'+x.name+'“ konnte nicht geladen werden. Prüfe deine Verbindung oder wähle einen Originalsound.');
   }finally{
     clearTimeout(timeout);signal?.removeEventListener('abort',cancel);
   }
 }
 return {get};
})();

// Copy only the parts that a preview can modify. Audio strings stay shared.
const soundPreview=(()=>{
 let generation=0;
 function copy(){
   return {...song,tracks:song.tracks.map(t=>({...t})),sections:song.sections.map(s=>({...s,patterns:s.patterns.map(row=>row.slice())}))}
 }
 function begin(){
   const st={owner:ZProjects.current(),was:playing,bridge,pos:playing?ZAudio.position():held,held,gen:++generation};
   stop(bridge?start(sec):st.pos);draw();return st;
 }
 function next(st){
   st.request?.abort();st.request=new AbortController();return st.request.signal
 }
 async function restore(st){
   st.request?.abort();
   // A delayed close event must not restart a previous song in the library.
   if(!ready||st.owner!==ZProjects.current())return;
   ZAudio.stop();
   await ZAudio.init(song);
   if(!ready||st.owner!==ZProjects.current()||st.gen!==generation||sheet.open)return;
   held=st.bridge?st.held:st.pos;
   if(st.was&&!document.hidden){
     bridge=st.bridge;sync();ZAudio.play(st.pos);playing=true
   }
   draw()
 }
 return {copy,begin,next,restore}
})();

const browserUI=(()=>{
 const starPath='M12 2l3.1 6.4 7 1-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-1z';
 Object.assign(paths,{star:starPath,search:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0m-2 6 6 6',check:'M4 13l5 5L21 6',upload:'M12 3v13M6 9l6-6 6 6M4 15v6h16v-6',musiclib:'M3 5v14M8 5v14M13 5v14M17 6l4 12'});
 const src=window.ZLibrary,byId=new Map(src.map(x=>[x.id,x]));
 const favoriteKey='zs-library-fav-1';
 let starred=new Set();try{starred=new Set(JSON.parse(localStorage.getItem(favoriteKey)||'[]'))}catch{}
 const clean=s=>String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
 const tags=['kick bassdrum bass drum bd','snare clap drums','hat cymbal drums','bass','lead instrument','fx effekt'];
 const genre=/hardtekk|tekk|hardstyle|rawstyle|distort|techno|reese|acid|rave|hoover|warehouse|hard bass|screech|siren|supersaw|rumble/i;
 const score=x=>x.default!=null?0:((x.track===1&&!['Claps','Snares'].includes(x.group))||(x.track===2&&x.group!=='Hi-Hats')?4:0)+(genre.test(x.name)?1:x.native?2:3);
 for(const x of src)x.terms=clean([x.name,x.group,x.pack,x.author,x.originalName||'',tags[x.track],x.native?'zynora werk':'',genre.test(x.name)?'tekno hardtekk techno':''].join(' '));
 const list=src.slice().sort((x,y)=>score(x)-score(y)||x.track-y.track||x.name.localeCompare(y.name,'de',{numeric:true}));
 let status=null,stamp=0,timer=null;
 const active=()=>!!status&&sheet.open&&modal==='picker';
 const q=k=>sheet.querySelector(k);
 function current(t=tr){return track().sample?track().sampleId:'base-'+song.tracks[t].sound}
 function tpl(label,key){return '<button class="scope" data-filter="'+key+'">'+label+'</button>'}
 function open(){
  const item=byId.get(current());
  status={...soundPreview.begin(),filter:'track',pick:item,mode:false};
  const base=src.find(x=>x.default===roleIndex(track()));

  modalView('picker','Sounds','<div class="pickerTop"><label class="find">'+icon('search')+'<input type="search" id="soundQuery" autocomplete="off" placeholder="Sound oder Paket suchen" aria-label="Alle Sounds durchsuchen"></label>'+btn('sample','Eigene WAV oder MP3 laden','upload','Import','loadSample')+'</div>'+
    '<div class="filters">'+tpl(esc(ZAudio.demo().tracks[roleIndex(track())].name),'track')+tpl('Alle','all')+tpl('ZYNORA','native')+tpl(icon('star')+' Favoriten','star')+'</div>'+
    '<div class="order"><select aria-label="Kategorie" id="groups"></select><span id="matches"></span></div>'+
    '<div id="results"></div><div class="bottomAudio"><div class="auditor"><button id="listenMode">'+icon('loop')+' Im Beat</button><button id="commitSound"></button></div><div class="picked" id="picked"></div></div>');
  sheet.classList.add('soundSheet');sheet.style.setProperty('--tone',colors[tr]);sheet.setAttribute('aria-label','Klang für '+track().name);
  q('#modalHeading').innerHTML='Sounds <small>'+src.length+'</small>';
  q('#soundQuery').oninput=e=>{if(e.target.value.trim()&&status.filter==='track')status.filter='all';refresh(true)};
  q('#groups').onchange=()=>refresh();
  q('.filters').onclick=e=>{const b=e.target.closest('button');if(!b)return;status.filter=b.dataset.filter;q('#soundQuery').value='';refresh(true)};
  q('#results').onclick=e=>{
   const b=e.target.closest('button');if(!b)return;const x=byId.get(b.closest('.hit').dataset.id);if(!x)return;
   if(b.classList.contains('fav')){
     if(starred.has(x.id))starred.delete(x.id);else starred.add(x.id);
     try{localStorage.setItem(favoriteKey,JSON.stringify([...starred]))}catch{q('.error').textContent='Favoriten bleiben nur in dieser Sitzung.'}
     if(status.filter==='star')refresh(false,true);else updateStar(b,x);return;
   }
   status.pick=x;pickSound().catch(error)
  };
  q('#listenMode').onclick=()=>{
    if(status.mode){
      stamp++;status.request?.abort();ZAudio.stop();status.running=status.mode=false;buttons();return;
    }
    status.mode=true;if(!status.pick)status.pick=base;pickSound().catch(error)
  };
  q('#commitSound').onclick=()=>{if(active()&&status.pick)pickSound(true).catch(error)};
  refresh(true);buttons();
 }
 function refresh(groups=false,keep=false){
  const area=q('#results'),menu=q('#groups'),st=status;
  const search=clean(q('#soundQuery').value).split(/\s+/).filter(Boolean);
  for(const b of sheet.querySelectorAll('.scope')){const on=st.filter===b.dataset.filter;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on))}
  let filtered=list.filter(x=>(st.filter==='all'||st.filter==='star'&&starred.has(x.id)||st.filter==='native'&&x.native||st.filter==='track'&&x.track===roleIndex(track()))&&search.every(w=>x.terms.includes(w)));
  if(groups){
   const cats=[...new Set(filtered.map(x=>x.group))].sort((a,b)=>a.localeCompare(b,'de'));
   menu.innerHTML='<option value="">Alle Kategorien</option>'+cats.map(g=>'<option>'+esc(g)+'</option>').join('');
  }
  if(menu.value)filtered=filtered.filter(x=>x.group===menu.value);
  const old=area.scrollTop;
  q('#matches').textContent=filtered.length+(filtered.length===1?' Sound':' Sounds');
  area.innerHTML='';if(!filtered.length){area.innerHTML='<p class="empty">'+(st.filter==='star'&&!search.length?'Mit dem Stern speicherst du deine Lieblingssounds.':'Kein Treffer. Probiere einen anderen Begriff oder wähle „Alle“.')+'</p>';return}
  let idx=0;
  function extend(){
    const sub=filtered.slice(idx,idx+36);idx+=sub.length;
    area.insertAdjacentHTML('beforeend',sub.map(rowUI).join(''));
  }
  extend();
  while(keep&&idx<filtered.length&&area.scrollHeight<old+area.clientHeight+150)extend();
  area.onscroll=()=>{if(idx<filtered.length&&area.scrollHeight-area.scrollTop-area.clientHeight<220)extend()};
  area.scrollTop=keep?old:0;
 }
 function rowUI(x){
   const isFav=starred.has(x.id),isCurrent=current()===x.id,selected=status.pick===x;
   const wave=x.curve.map((v,i)=>'M'+(i*2+1)+' '+(25-v)+'v'+(v*2)).join('');
   const label=x.default!=null?'Original · '+x.author:x.pack;
   return '<div class="hit '+(selected?'chosenSound':'')+'" data-id="'+x.id+'" style="--row:'+colors[x.track]+'"><button class="listen" aria-label="'+esc(x.name)+' vorhören" aria-pressed="'+selected+'"><span class="listenBtn">'+icon('play')+'</span><span class="description"><b class="ell">'+esc(x.name)+(isCurrent?' '+icon('check'):'')+'</b><small class="ell">'+esc(label)+'</small></span><svg class="wave" viewBox="0 0 105 50" preserveAspectRatio="none" stroke="currentColor" stroke-width="1.6"><path d="'+wave+'"/></svg></button><button class="fav" aria-label="'+esc(x.name)+' als Favorit" aria-pressed="'+isFav+'">'+icon('star')+'</button></div>';
 }
 function updateStar(btn,x){btn.setAttribute('aria-pressed',String(starred.has(x.id)))}
 function buttons(){
  const st=status,x=st.pick,b=q('#listenMode'),ok=q('#commitSound');
  b.classList.toggle('on',st.mode);b.setAttribute('aria-pressed',String(st.mode));b.innerHTML=icon(st.mode?'pause':'loop')+(st.mode?'Beat aus':'Im Beat');
  ok.innerHTML=icon('check')+' Übernehmen';ok.disabled=!x||x.id===current();
  q('#picked').textContent=x?x.name+' · '+x.duration.toLocaleString('de-DE',{maximumFractionDigits:2})+' s → '+track().name+' · alle Teile':'Tippe auf einen Sound zum Vorhören';
  for(let el of sheet.querySelectorAll('.hit.chosenSound,.hit.sounding')){el.classList.remove('chosenSound','sounding');el.querySelector('.listen').setAttribute('aria-pressed','false')}
  const el=x&&q('[data-id="'+x.id+'"]');if(el){el.classList.add('chosenSound');el.querySelector('.listen').setAttribute('aria-pressed','true')}
 }
 // For cross-lane assignment only, wrap the existing raw PCM in a tiny WAV.
 function wrapBase(x){
  const raw=atob(ZSounds[x.id.slice(5)]),header=new ArrayBuffer(44),d=new DataView(header);
  const tag=(i,s)=>[...s].forEach((a,j)=>d.setUint8(i+j,a.charCodeAt(0)));
  const u=(i,n)=>d.setUint32(i,n,true),v=(i,n)=>d.setUint16(i,n,true);
  tag(0,'RIFF');u(4,36+raw.length);tag(8,'WAVEfmt ');u(16,16);v(20,1);v(22,1);u(24,44100);u(28,88200);v(32,2);v(34,16);tag(36,'data');u(40,raw.length);
  return 'data:audio/wav;base64,'+btoa(String.fromCharCode(...new Uint8Array(header))+raw)
 }
 async function updateTrack(t,x,signal){
   delete t.sample;delete t.sampleName;delete t.sampleId;
   if(x.default!==roleIndex(t)){
     t.sample=x.default!=null?wrapBase(x):await ZAssets.get(x,signal);
     t.sampleName=x.name;t.sampleId=x.id;
   }
 }
 async function pickSound(commit=false){
   const st=status,x=st.pick,n=++stamp,signal=soundPreview.next(st);
   clearTimeout(timer);q('.error').textContent='';
   const latest=()=>n===stamp&&active();
   try{
     if(!st.mode){ZAudio.stop();st.running=false}
     // iOS requires the fallback media element to start in this click,
     // before the network fetch and decode. Do not pause it after unlock.
     if(!commit||st.was)ZAudio.unlock();
     buttons();q('#picked').textContent=x.name+' wird geladen …';
     const tmp=soundPreview.copy();
     await updateTrack(tmp.tracks[tr],x,signal);
     if(!latest())return;
     if(commit){
       await ZAudio.init(tmp);
       if(!latest())return;
       remember();song=tmp;store();closeSheet();await finish();msg(track().name+' · '+x.name);
       return
     }
     let hint='';
     if(st.mode){
       tmp.loop=sec;
       if(!part().patterns[tr].some(Boolean)){
         tmp.sections[sec].patterns[tr][0]=2;hint='Leere Spur · Vorschau mit einem Schlag pro Takt';
       }
       if(mute(track())||!track().volume)hint='Spur im Mix stumm · nur beim Vorhören aktiv';
     }
     tmp.tracks[tr].mute=false;tmp.tracks[tr].volume=st.mode?(track().volume||.75):.78;
     if(tmp.tracks.some(t=>t.solo))tmp.tracks[tr].solo=true;
     await ZAudio.init(tmp);
     if(!latest())return;
     buttons();if(hint)q('#picked').textContent=hint;
     const item=q('[data-id="'+x.id+'"]');item?.classList.add('sounding');
     if(st.mode){if(!st.running)ZAudio.play(start(sec));st.running=true}
     else{ZAudio.preview(tr);timer=setTimeout(()=>item?.classList.remove('sounding'),Math.max(240,x.duration*1000))}
   }catch(e){
     if(!latest())return;
     ZAudio.stop();st.mode=st.running=false;buttons();error(e)
   }
 }
 async function finish(){
   if(!status)return;
   const st=status;status=null;stamp++;clearTimeout(timer);
   sheet.classList.remove('soundSheet');sheet.removeAttribute('aria-label');
   await soundPreview.restore(st)
 }
 window.addEventListener('pagehide',()=>{if(status){status.was=false;closeSheet();finish().catch(error)}},{capture:true});
 sheet.addEventListener('close',()=>{if(!sheet.open)finish().catch(error)});
 return {open,finish,active};
})();
