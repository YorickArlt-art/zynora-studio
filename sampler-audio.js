// Keep the project's public factory-N IDs and the server's iOS audio lifecycle.
// This addition runs in the same scope as the unchanged server module.
export const audioBridge=`
soundNames[0]='Hardtekk Kick';
export const sampleEngine=engine;
export function useHardtekkPreset(arrange) {
  const starter=genreStarter;
  genreStarter=(style='hardtekk')=>{
    const draft=starter(style);
    return style==='hardtekk'?arrange(draft):draft;
  };
}`;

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
  useHardtekkPreset(arrangeDruckwelle);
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

// Druckwelle, 175 BPM. Four bars per pattern at every screen size.
// This only receives a freshly created Hardtekk preset, never a saved project.
function arrangeDruckwelle(project) {
  project.name='Hardtekk · Druckwelle 175';
  project.bpm=175;
  project.master=.85;
  project.activePattern=1;
  project.chain=[1,5,6];
  const set=(part,values)=>Object.assign(project.parts[part],values);
  // Let the whole 314 ms tail of the original Van Wiese recording through.
  set(0,{volume:.93,attack:.001,decay:.33,drive:.115,choke:2});
  set(2,{volume:.58,attack:.001,decay:.072,drive:.17,choke:2});
  set(3,{sound:'factory-20',name:'FM Screech',volume:.50,decay:.147,send:.31,pan:.14,choke:0});
  set(4,{volume:.64,decay:.145,drive:.06});
  set(5,{volume:.35,decay:.14,pan:.13});
  set(6,{volume:.49,decay:.068,pan:-.12});
  set(7,{volume:.51,decay:.149,pan:.10});
  set(8,{volume:.32,decay:.20,pan:-.24});
  set(9,{volume:.38,decay:.117,pitch:-1,send:.21,pan:-.28});
  set(10,{volume:.46,decay:.119,cutoff:5200,resonance:2.6,drive:.105,send:.16,choke:3});
  set(11,{volume:.40,decay:.226,cutoff:460});
  set(12,{volume:.43,decay:.142,send:.28,pan:-.12});
  set(13,{volume:.49,decay:.25,send:.39,pan:.18});
  set(14,{volume:.34,decay:1.04});
  set(15,{volume:.40,decay:.61});
  const names=['Intro','Groove','Build','Drop A','Break','Build-up','Drop','Outro'];
  for(const [section,name] of names.entries()){
    const rows=Array.from({length:16},()=>Array(64).fill(null));
    Object.assign(project.patterns[section],{name,length:64,rows});
    const hit=(part,step,v,n=0,roll=1)=>{rows[part][step]={v,n,prob:1,roll}};
    const kick=(s,v=.96)=>hit(0,s,v);
    const groove=section===1,drop=section===6,build=section===5||section===2;
    for(let i=0;i<4;i++){
      const b=16*i;
      if(build){
        // Half-time kick, rising snare roll, then a short cut before the drop.
        if(i<2){kick(b,.94);kick(b+8,.9)}
        if(i===2){kick(b,.91);hit(11,b+8,.93)}
        const inc=[4,2,1,1][i];
        for(let j=0;j<(i===3?12:16);j+=inc){
          hit(4,b+j,.48+(b+j)/130+(j%4===0 ? .06 : 0),Math.floor((b+j)/5)-4,i===3&&j>=6?2:1);
        }
        for(const j of [2,6,10,14]){
          if(i===3&&j>10)continue;
          hit(6,b+j,.64);
          hit(10,b+j,.61,[0,3,7,12][i]);
        }
        hit(13,b,.72,[0,3,7,12][i]);
        if(i<3)hit(12,b+10,.83,[0,3,7][i]);
        if(i===3){hit(14,b,.96,-9);hit(3,b+9,.7,3)}
        continue;
      }
      if(section===4){
        hit(11,b,.85);hit(12,b,.9,[0,0,3,-2][i]);hit(13,b+6,.65,[0,3,7,3][i]);
        if(i>=2){hit(6,b+10,.50);hit(4,b+12,.58)}
        continue;
      }
      for(const j of [0,4,8,12]){
        kick(b+j,section===0||section===7 ? .76 : (j===0 ? 1 : .95));
        if(section===0||section===7){
          if(section===0?i>0:i<3)hit(6,b+j+2,.65);
          continue;
        }
        // Open and closed offbeats alternate. Ghost hats sharpen the drop.
        hit(drop||j===4||j===12?7:6,b+j+2,drop ? .87 : .72);
        if(j===4||j===12)hit(4,b+j,drop ? .77 : .66);
        if(drop){
          hit(8,b+j,.71);hit(6,b+j+1,.43);
          if(j===12)hit(5,b+j,.57);
        }
      }
      if(section===0||section===7){
        if(i!==3)hit(12,b+2,.66,i===2?3:0);
        continue;
      }
      hit(9,b+3,.8);hit(9,b+11,.65,7);
      if(groove){
        // A short call and response. Avoid a wall of sustained overlapping acid.
        for(const [j,n] of [[2,0],[6,0],[10,i%2?7:3]])hit(10,b+j,.72,n);
        if(i%2===0)hit(3,b+14,.75,-5);
        else{hit(12,b+14,.84,i===1?3:0);hit(2,b+15,.86,5)}
        if(i===2)kick(b+7,.78);
      }else{
        const answer=i%2?[3,0,-2]:[0,0,3];
        for(const [j,n] of [[2,answer[0]],[6,answer[1]],[10,answer[2]]])hit(10,b+j,.88,n);
        hit(12,b+2,.77,answer[0]);
        hit(12,b+5,.67,answer[1]);
        hit(3,b+10,.82,i%2?-5:-2);
        hit(13,b+13,.76,i%2?-2:3);
        if(i===0)hit(15,b,.72);
        if(i===1||i===3)kick(b+6,.93);
        if(i===2){hit(2,b+3,.86,5);hit(4,b+14,.74,2,2)}
        if(i!==3)hit(2,b+15,.85,5);
        else{kick(b+14,.94);hit(15,b+14,.72)}
      }
    }
  }
  return project;
}
