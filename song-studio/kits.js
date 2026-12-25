'use strict';
const kits=[
 ['Hardtekk 175','Hardtekk Kick','Dry Snare','Closed Hat','Acid Pulse','Rave Stab','Riser'],
 ['Stahlwerk','Rawstyle Kick','Distort Snare','Distort Closed Hat','Deep Reese','Hoover','Impact'],
 ['Acid Tunnel','Distort Kick','Rave Clap','Techno Closed Hat','Acid Dirt','Rave Lead 01','Noise Rise'],
 ['Neon 909','909 Kick','909 Clap','909 Closed Hat','Deep Pluck','80s Supersaw','Air Lift'],
 ['Subkeller','Warehouse Kick','Techno Snare','Octal Closed Hat 01','G-Funk Deep','DX10 Pluck','Subquake'],
 ['Rave Alarm','Tekk Crunch','Distort Clap','808 Closed Hat · Kringel','Acid Bass 01','Rave Lead 02','Low Hey']
];
const soundSets=(()=>{
 let session=null;
 async function build(index,signal){
   const next=soundPreview.copy();
   await Promise.all(next.tracks.slice(0,6).map(async(t,i)=>{
     const x=ZLibrary.find(x=>x.name===kits[index][i+1]&&x.track===i);
     if(!x)throw Error('Sound nicht gefunden: '+kits[index][i+1]);
     delete t.sample;delete t.sampleName;delete t.sampleId;
     if(x.default!==i){t.sample=await ZAssets.get(x,signal);t.sampleName=x.name;t.sampleId=x.id}
   }));
   return next;
 }
 function open(){
   session={...soundPreview.begin(),index:-1};
   modalView('sets','Soundsets','<p>Hör dir die Sets im Demo-Drop an. „Übernehmen“ tauscht die Sounds der sechs Grundspuren. Deine Schritte, Noten und der Mix bleiben erhalten.</p><div id="kitlist">'+kits.map((k,i)=>btn('trykit',k[0]+' vorhören','play','<span><b>'+k[0]+'</b><small>'+k.slice(1).map(esc).join(' · ')+'</small></span>','wide kit','data-i="'+i+'"')).join('')+'</div><div class="applyKit">'+mainBtn('takekit','Set übernehmen')+'</div>');
   $('[data-a=takekit]').disabled=true;
 }
 function paint(index,sounding){
   for(const [j,b] of $$('.kit').entries()){
     b.classList.toggle('pickedKit',j===index);
     b.querySelector('svg').outerHTML=icon(j===index&&sounding?'pause':'play');
   }
 }
 async function listen(index,commit=false){
   const prev=session,signal=soundPreview.next(prev);
   const latest=()=>session===prev&&!signal.aborted&&sheet.open;
   const ok=$('[data-a=takekit]'),running=prev.sounding===index;
   $('#sheet .error').textContent='';
   try{
     if(!commit){
       ZAudio.stop();prev.index=index;prev.sounding=running?-1:index;
       paint(index,!running);
       if(running){ok.disabled=false;ok.textContent=kits[index][0]+' übernehmen';return}
       ZAudio.unlock();
     }
     ok.disabled=true;ok.textContent=kits[index][0]+' wird geladen …';
     const updated=await build(index,signal);
     if(!latest())return;
     if(commit){
       await ZAudio.init(updated);
       if(!latest())return;
       remember();song=updated;store();closeSheet();await finish();msg(kits[index][0]+' · sechs Sounds geladen');return
     }
     const tmp=ZAudio.demo();
     tmp.tracks=updated.tracks.slice(0,6).map((t,i)=>({...t,mute:false,solo:false,volume:tmp.tracks[i].volume,pan:0}));
     const s=tmp.sections[2];s.patterns[5][0]=1;s.bars=1;tmp.sections=[s];tmp.loop=0;
     await ZAudio.init(tmp);
     if(!latest())return;
     ZAudio.play(0);ok.disabled=false;ok.textContent=kits[index][0]+' übernehmen';
   }catch(e){
     if(!latest())return;
     prev.request.abort();ZAudio.stop();prev.sounding=-1;paint(index,false);ok.disabled=true;ok.textContent='Set übernehmen';error(e)
   }
 }
 async function finish(){
   if(!session)return;
   const st=session;session=null;await soundPreview.restore(st)
 }
 async function take(){if(session?.index>=0)await listen(session.index,true)}
 window.addEventListener('pagehide',()=>{if(session){session.was=false;closeSheet();finish().catch(error)}},{capture:true});
 sheet.addEventListener('close',()=>{if(!sheet.open)finish().catch(error)});
 return {open,listen,take,build};
})();
