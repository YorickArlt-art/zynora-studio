// Keep the project's public factory-N IDs and the server's iOS audio lifecycle.
// This addition runs in the same scope as the unchanged server module.
export const audioBridge=`
soundNames[0]='Hardtekk Kick';
export const sampleEngine=engine;
export function useHardtekkPreset(arrange) {
  const starter=genreStarter;
  genreStarter=(style='hardtekk')=>{
    const draft=starter(style);
    return style==='hardtekk'?(arrange(draft)??draft):draft;
  };
  return {create:()=>genreStarter('hardtekk'),get project(){return project},
    get owner(){return owner},apply,flush,refreshProjects,uiStatus};
}`;

// Only the explicitly loaded preset needs these clips. Keep the same sample
// records used by the library so backups and saved projects work offline.
async function preparePreset(draft,context,signal,retry){
  const parts=new Map();
  for(const {sound,name} of draft.parts){
    if(sound.startsWith('import-bank-')&&!parts.has(sound))parts.set(sound,name);
  }
  await Promise.all([...parts].map(async([sound,name])=>{
    const bankId=sound.slice('import-bank-'.length);
    if(!/^[a-f0-9]{14}$/.test(bankId))throw Error('Invalid preset sound');
    const url=new URL('./song-studio/audio/'+bankId+'.mp3?v=druckwelle-2',import.meta.url);
    const response=await fetch(url,{signal,mode:'same-origin',cache:retry?'reload':'force-cache'});
    if(!response.ok)throw Error('Missing preset sound');
    const bytes=await response.arrayBuffer();
    if(!bytes.byteLength||bytes.byteLength>1048576)throw Error('Invalid preset file');
    // apply() normally recovers a broken import by substituting a factory
    // sound. Validate first, without changing the open project's buffers.
    const decoded=await context.decodeAudioData(bytes.slice(0));
    if(!decoded.length||decoded.duration>60)throw Error('Invalid preset audio');
    draft.samples[sound]={name,type:'audio/mpeg',bankId,bytes};
  }));
}

function installPreset(api,engine){
  const studio=document.getElementById('studio-dialog');
  const workspace=document.getElementById('sampler-workspace');
  const choice=document.getElementById('ht-starter');
  const button=document.getElementById('ht-load-starter');
  const original=button.onclick;
  const note=document.createElement('span');
  note.setAttribute('role','status');
  const text=(de,en)=>document.documentElement.lang==='de'?de:en;
  let busy=false,retry=false;
  choice.addEventListener('change',()=>note.remove());
  button.onclick=async function(event){
    if(busy)return;
    note.remove();
    if(choice.value!=='hardtekk')return original.call(this,event);
    const previous=api.project,owner=api.owner;
    const current=()=>api.owner===owner&&studio.open&&!workspace.hidden;
    if(!previous||!current())return;
    const request=new AbortController();
    const cancel=()=>request.abort();
    let prepared=false,failed=false,expired=false;
    const timeout=setTimeout(()=>{expired=true;cancel()},16000);
    const watch=new MutationObserver(()=>{if(workspace.hidden)cancel()});
    watch.observe(workspace,{attributes:true,attributeFilter:['hidden']});
    const options={signal:request.signal};
    studio.addEventListener('close',cancel,options);
    document.getElementById('ht-projects').addEventListener('change',cancel,options);
    document.getElementById('ht-new').addEventListener('click',cancel,options);
    busy=button.disabled=choice.disabled=true;
    note.textContent=text('Lade Druckwelle …','Loading Druckwelle …');
    choice.after(note);
    try{
      const draft=api.create();
      await preparePreset(draft,engine.ctx,request.signal,retry);
      clearTimeout(timeout);
      if(expired)throw Error('Preset load timeout');
      prepared=true;retry=false;
      if(!current()||api.project!==previous||request.signal.aborted)return;
      await api.flush();
      if(!current()||api.project!==previous||request.signal.aborted)return;
      await api.apply(draft);
      if(api.project!==draft||api.owner!==owner)return;
      await api.flush();
      if(!current()||api.project!==draft)return;
      await api.refreshProjects();
      api.uiStatus(text('Druckwelle als neues Projekt geladen.','Druckwelle loaded as a new project.'));
    }catch{
      if(!current()||(!prepared&&api.project!==previous)||(request.signal.aborted&&!expired))return;
      failed=true;
      retry=!prepared;
      note.textContent=prepared
        ?text('Speichern fehlgeschlagen. Bitte Backup sichern.','Could not save. Please back up your project.')
        :text('Sounds nicht geladen. Tippe erneut auf „Preset laden“.','Sounds unavailable. Tap “Load preset” to retry.');
      api.uiStatus(note.textContent,true);
    }finally{
      clearTimeout(timeout);cancel();
      watch.disconnect();
      busy=button.disabled=choice.disabled=false;
      if(!failed)note.remove();
    }
  };
}

const count=24;
async function loadFactory(context){
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),18000);
  try{
    const url=new URL('./assets/audio/sampler-factory-v1.bin',import.meta.url);
    const response=await fetch(url,{cache:'force-cache',mode:'same-origin',signal:controller.signal});
    if(!response.ok)throw Error('Soundpaket nicht verfügbar.');
    const bytes=await response.arrayBuffer();
    const view=new DataView(bytes);
    const clips=[];
    let offset=0;
    for(let i=0;i<count;i++){
      const length=view.getUint32(offset,true);
      offset+=4;
      if(!length||offset+length>bytes.byteLength)throw Error('Soundpaket unvollständig.');
      clips.push(bytes.slice(offset,offset+length));
      offset+=length;
    }
    if(offset!==bytes.byteLength)throw Error('Unbekanntes Soundpaket.');
    // Limit simultaneous decoders on mobile, then publish the whole kit at once.
    const decoded=[];
    let next=0;
    async function worker(){
      while(next<count){
        const index=next++;
        decoded[index]=await context.decodeAudioData(clips[index]);
      }
    }
    await Promise.all([worker(),worker(),worker(),worker()]);
    return decoded;
  }finally{clearTimeout(timeout)}
}

export function installAudio({sampleEngine:engine,useHardtekkPreset}){
  installPreset(useHardtekkPreset(arrangeDruckwelle),engine);
  const original=engine.init.bind(engine);
  const keys=Array.from({length:count},(_,i)=>'factory-'+i);
  // Mark the slots as reserved so init never runs the old procedural generator.
  // The project chooser waits for init before exposing any pad, even on retry.
  for(const key of keys)engine.buffers.set(key,null);
  let loading,ready=false;
  engine.init=async function(resume=false){
    // Synchronous before the first await: Safari unlock needs the initiating tap.
    const context=await original(resume);
    if(!ready){
      if(!loading){
        loading=loadFactory(context).then(clips=>{
          keys.forEach((key,i)=>engine.buffers.set(key,clips[i]));
          ready=true;
        }).finally(()=>{loading=null});
      }
      await loading;
    }
    return context;
  };
}

// Druckwelle, an original 175 BPM sampler set. Only called for new preset projects.
function arrangeDruckwelle(project) {
  project.name='Hardtekk · Druckwelle 175';
  project.bpm=175;
  project.master=.85;
  project.swing=0;
  project.activePattern=1;
  project.chain=[1,5,6];
  const set=(part,values)=>Object.assign(project.parts[part],values);
  const clip=(part,id,name,values)=>set(part,{sound:'import-bank-'+id,name,...values});
  // Keep the full Van Wiese tail on pad 01. Pad 02 is just the metallic attack.
  set(0,{volume:1,attack:.001,decay:.33,drive:.13,choke:2});
  clip(1,'ea90038387d26d','Tekk Tail 02',{volume:.69,decay:.099,pitch:2,drive:.05,choke:0,attack:.001,cutoff:12000});
  clip(2,'fedb2333765bad','Voxy Hit Bass',{volume:.68,attack:.001,decay:.122,drive:.31,cutoff:11500,choke:3});
  clip(3,'054a04b7d078de','Voxy Bass',{volume:.59,decay:.131,drive:.25,cutoff:5500,choke:4});
  clip(4,'60967e59cbe340','Factory Snare',{volume:.8,attack:.001,decay:.125,pitch:1,drive:.14,send:.13});
  set(5,{volume:.47,decay:.129,pan:.08,send:.11});
  set(6,{volume:.64,decay:.079,pan:-.28});
  set(7,{volume:.7,decay:.119,pan:.21});
  set(8,{volume:.36,decay:.167,pan:-.12});
  clip(9,'3e1bc3c0537945','Rave Lead 01',{volume:.73,decay:.1,cutoff:6900,drive:.16,send:.22,pan:-.075});
  clip(10,'3391e5fd2b114f','TX Clavi',{volume:.52,decay:.265,pitch:-12,send:.49,pan:.11,cutoff:6900});
  clip(11,'3e1bc3c0537945','Echo Lead',{volume:.65,decay:.185,cutoff:4300,drive:.095,send:.61,pan:.15});
  clip(12,'cba33d91f76970','Rave Lead 02',{volume:.64,decay:.223,attack:.007,drive:.09,cutoff:5100,send:.47,pan:-.18});
  set(13,{volume:.53,decay:.416,pitch:-12,send:.42,cutoff:2750,pan:-.09});
  set(14,{volume:.35,decay:1.55,send:.16});
  set(15,{volume:.44,decay:.61});
  // Each step is a sixteenth. Pitch offsets are in semitones.
  const part=(name,bars)=>({name,length:bars*16,rows:Array.from({length:16},()=>Array(bars*16).fill(null))});
  const groove=part('Groove',8),rise=part('Build-up',8),drop=part('Drop',16);
  function bar(pattern,i){
    return (pad,step,v=1,n=0,roll=1,chord=false)=>{
      pattern.rows[pad][16*i+step]={v,n,prob:1,roll,chord};
    };
  }
  // Two-bar question and reply, with a different turnaround on the fourth bar.
  const hook=[
    [[0,0],[3,7],[6,3],[10,0],[12,-2]],
    [[2,0],[6,3],[9,0],[14,7]],
    [[0,0],[3,7],[6,3],[9,0],[11,3],[14,5]],
    [[2,7],[6,3],[9,0],[12,-2]]
  ];
  function motif(put,i,pad,v,octave=0){
    for(const [s,n] of hook[i%4])put(pad,s,v*(s%4===0?1:.9),n+octave);
  }
  // Alternate a woody knock and a shorter, pitched reply.
  for(let i=0;i<8;i++){
    const put=bar(groove,i);
    for(let beat=0;beat<4;beat++){
      const s=beat*4;
      if(i===7&&beat>=2)break;
      put(0,s);
      if(beat%2||i===6)put(4,s,.97);
      if(i>=2)put(6,s+2,.85);
      if(i===0||i===4||i===6)put(1,s,.67,beat%2 ? 0 : -2);
      if(i!==3||beat!==2)put(2,s+2,.99,beat===3&&i%2?7:0);
      if(i===1||i===5||i===6)put(3,s+2,.74);
    }
    if(i===0||i===2)for(const [s,n] of [[2,0],[6,7],[9,3],[14,0]])put(9,s,.86,n);
    if(i===1||i===3)for(const [s,n] of [[2,0],[6,-2]])put(9,s,.73,n-5);
    if(i===3){put(0,13,.83);put(4,14,.91,3);put(4,15,.88,7)}
    if(i===4||i===5){motif(put,i,12,.87);motif(put,i,10,.64,-5)}
    if(i===5)put(0,7,.88);
    if(i===6){put(2,11,.83,7);put(4,15,.73,3)}
    if(i===7){
      for(const s of [8,9,10,11,12])put(9,s,.86,8-(s-8)*3,s===11?2:1);
      put(4,8,.95,0);put(4,10,.88,3);
    }
  }
  // Break: mute the kick, expose the hook, then bring the kit back in stages.
  for(let i=0;i<8;i++){
    const put=bar(rise,i);
    if(i===0)put(15,0,.84);
    if(i!==7){
      motif(put,i,11,.82);
      motif(put,i,12,.68,12);
      if(i<4)motif(put,i,10,.52,0);
    }
    if(i<4){
      const root=[0,0,-5,-2][i];
      put(13,0,.75,root,1,i<2);
      put(13,6,.64,root+7);
      put(13,12,.66,root);
      if(i>0){put(5,4,.83);put(5,12,.87)}
      if(i>=2){put(0,0,.89);put(0,8,.94)}
    }else if(i<7){
      for(const s of [0,4,8,12]){
        put(0,s,.97);put(2,s+2,.80);put(5,s,.75);
      }
      const inc=[4,2,1][i-4];
      for(let j=0;j<16;j+=inc)put(4,j,.54+(j%4===0 ? .23 : 0),(i-4)*3-2+Math.floor(j/6));
      if(i===6)put(14,0,.79,2);
    }else{
      for(let j=0;j<8;j++){
        put(4,j,.88,j+4,j<4?1:2);
        if(j%2===0)put(9,j,.79,12-j);
      }
      put(2,8,1,7);put(2,9,.85,5);put(2,10,.90,3);put(2,11,.94,0);
    }
  }
  // First eight bars: body and rim in unison. Second eight: melodic answer.
  for(let i=0;i<16;i++){
    const put=bar(drop,i);
    const peak=i>=8;
    for(let beat=0;beat<4;beat++){
      const s=4*beat;
      if((i===7||i===15)&&beat>=2)break;
      put(0,s);
      if(i!==3&&i!==10)put(1,s,.88,i===6 ? 3 : 0);
      if(i!==3||beat%2)put(4,s,beat%2 ? 1 : .73);
      if(i%4!==3||beat<2)put(2,s+2,.94,i===5 ? 7 : 0);
      if(i%4===2||(i%4===3&&beat<2))put(3,s+2,.89,beat%2?0:3);
      if(i>=2)put(7,s+2,.88);
      if((i>=4&&i<7)||i>=12)put(8,s,.74);
      if(peak)put(6,s+3,.57);
    }
    if(i===0||i===8)put(15,0,.8);
    if(i===4||i===12){put(0,2,.81);put(1,2,.72,5)}
    if(i===6||i===14){put(4,1,.62,5);put(4,9,.64,5)}
    if(!peak&&i!==7){
      const answer=[
        [[2,12],[6,0],[9,7],[10,3],[14,0]],
        [[2,12],[5,0],[10,0],[14,-2]],
        [[2,0],[6,3],[10,3],[13,7],[14,0]],
        [[2,0],[6,-2]]
      ];
      for(const [s,n] of answer[i%4])put(9,s,.98,n+(i===5?3:0));
      if(i===3){put(2,9,.78,-5);put(2,10,.88,0);put(2,11,.83,7)}
      if(i===4||i===5)put(9,3,.78,7);
    }
    if(i===1||i===5||i===13)put(0,7,.9);
    if(i===2||i===10){put(2,9,.81,12);put(2,11,.88,7)}
    if(i===3||i===11){
      put(4,11,.85,0);put(0,14,.93);put(4,14,.99,3);put(4,15,.8,7);
    }
    if(i===7){
      for(const s of [8,9,10,11,12])put(9,s,.94,8-(s-8)*3,s===11?2:1);
    }
    if(peak&&i!==15){
      motif(put,i,11,.97);
      motif(put,i,12,.69,12);
      if(i>=12)motif(put,i,10,.71,0);
    }
    if(i===15){
      put(9,2,.93,7);put(9,5,.88,3);put(9,6,.86,0);
      put(0,8);put(1,8,.93);put(15,8,.83);put(11,8,.84,0);
    }
  }
  // Shorter variations for a live set. The home audition uses only 02, 06, 07.
  function excerpt(name,pattern,from,count,muted=[]){
    const copy=part(name,count);
    pattern.rows.forEach((row,pad)=>{
      if(!muted.includes(pad))copy.rows[pad]=row.slice(from*16,(from+count)*16).map(c=>c&&{...c});
    });
    return copy;
  }
  const clips=[excerpt('Intro',groove,0,4,[1,4,9]),groove,excerpt('Climb',rise,4,4),
    excerpt('Drums',drop,0,4,[3,9]),excerpt('Break',rise,0,4),rise,drop,excerpt('Outro',drop,12,4,[9,10,11])];
  clips.forEach((clip,i)=>Object.assign(project.patterns[i],clip));
  return project;
}
