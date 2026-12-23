// Keep the project's public factory-N IDs and the server's iOS audio lifecycle.
// This addition runs in the same scope as the unchanged server module.
export const audioBridge=`
soundNames[0]='Hardtekk Kick';
export const sampleEngine=engine;`;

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

export function installAudio(engine){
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
