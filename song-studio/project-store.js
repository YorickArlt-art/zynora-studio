'use strict';
// Keep the existing DB version and copy:/meta: pairs. Listing songs never has
// to deserialize sample audio from IndexedDB.
window.ZProjectStore=(()=>{
  let db,local;
  const memory=new Map();
  const fallback=id=>id.startsWith('local:')||id.startsWith('memory:');
  const prefix='zs-song-project-v1:',legacyKey='zs-draft-v1',legacyId='local:draft';
  const uid=()=>crypto.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2);
  const unavailable=()=>Error('Lokaler Speicher nicht verfügbar. Sichere deinen Song als Projektdatei.');
  const failed=()=>Error('Speichern fehlgeschlagen. Prüfe den freien Speicher oder exportiere eine Projektdatei.');
  const conflict=message=>Object.assign(Error(message),{name:'ConflictError'});
  const missing=()=>conflict('Das Projekt ist nicht mehr verfügbar. Öffne die Projektübersicht erneut.');
  function check(meta,revision){
    if(!meta)throw missing();
    if(revision!==undefined&&(meta.revision??0)!==revision)
      throw conflict('Das Projekt wurde in einem anderen Tab geändert. Sichere deine Version als Kopie.');
  }
  function metadata(id,song,prior){
    const now=Date.now();
    return {id,name:song.name,bpm:song.bpm,tracks:song.tracks.length,
      slot:prior?.slot,created:prior?.created??now,updated:now,revision:prior?(prior.revision??0)+1:1};
  }
  function legacySong(song){
    if(!song)return false;
    // A malformed draft must not prevent opening the remaining projects.
    // Validate a copy because the editor normalizes labels during validation.
    try{
      if(song.name==='Nachtschicht'&&JSON.stringify(song)===JSON.stringify(ZAudio.demo()))return false;
      validate(structuredClone(song));
      return true;
    }catch{return false}
  }
  function connect(){
    return new Promise(resolve=>{
      let req,blocked=false;
      try{req=indexedDB.open('zynora-song-lab',1)}catch{return resolve()}
      req.onupgradeneeded=()=>req.result.createObjectStore('studio');
      req.onerror=()=>resolve();
      req.onblocked=()=>{blocked=true;resolve()};
      req.onsuccess=()=>{
        const conn=req.result;
        if(blocked||!conn.objectStoreNames.contains('studio')){conn.close();resolve();return}
        conn.onversionchange=conn.onclose=()=>{conn.close();if(db===conn)db=null};
        db=conn;resolve();
      };
    });
  }

  // Start writes synchronously at edit time, before navigation. A failed
  // revision check or a failed write rolls back both the song and its index.
  function transaction(mode,work){
    if(!db)throw unavailable();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('studio',mode),table=tx.objectStore('studio');
      let result,failure;
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(failure||failed());
      function run(fn){
        try{result=fn()}catch(e){failure=e;tx.abort()}
      }
      function get(key,fn){
        const request=table.get(key);
        request.onsuccess=()=>run(()=>fn(request.result));
      }
      run(()=>work(table,get));
    });
  }

  async function init(){
    try{local=window.localStorage;void local.length}catch{local=null}
    await connect();
    if(!db&&local){
      // A full store may still contain readable work. Only fall back to
      // volatile storage when an empty store refuses even a tiny write.
      if(!local.length)try{
        const probe=prefix+uid();
        local.setItem(probe,'1');
        local.removeItem(probe);
      }catch{local=null}
    }
    if(db){
      await transaction('readwrite',(table,get)=>get('draft',song=>{
        if(!legacySong(song))return;
        const id=uid();
        table.add(song,'copy:'+id);
        table.add(metadata(id,song),'meta:'+id);
        table.delete('draft');
      }));
    }
  }

  // A fallback song stays accessible even if IndexedDB returns on a later
  // visit. Each localStorage key owns a single atomic record, including the
  // old draft key, which is upgraded only when the user explicitly edits it.
  function localKey(id){return id===legacyId?legacyKey:prefix+id}
  function localRead(id){
    if(id.startsWith('memory:'))return structuredClone(memory.get(id));
    if(!local)throw unavailable();
    const text=local.getItem(localKey(id));
    if(!text)return;
    const record=JSON.parse(text);
    if(id===legacyId&&!record?.meta){
      if(!legacySong(record))return;
      return {song:record,meta:{...metadata(id,record),created:0,updated:0,revision:0}};
    }
    if(record?.meta?.id===id&&record.song)return record;
  }
  function localWrite(id,record){
    if(id.startsWith('memory:')){
      if(record)memory.set(id,structuredClone(record));
      else memory.delete(id);
      return;
    }
    if(!local)throw unavailable();
    try{
      if(record)local.setItem(localKey(id),JSON.stringify(record));
      else local.removeItem(localKey(id));
    }catch{throw failed()}
  }
  async function list(){
    const entries=Array.from(memory.values(),entry=>({...entry.meta}));
    if(db){
      const request=await transaction('readonly',table=>table.getAll(IDBKeyRange.bound('meta:','meta;')));
      for(const meta of request.result){
        if(meta&&typeof meta.id==='string'&&typeof meta.name==='string')
          entries.push({...meta,revision:meta.revision??0,updated:meta.updated??meta.created});
      }
    }
    if(local)for(let i=0;i<local.length;i++){
      const key=local.key(i);
      if(key!==legacyKey&&!key?.startsWith(prefix))continue;
      try{
        const entry=localRead(key===legacyKey?legacyId:key.slice(prefix.length));
        if(entry)entries.push(entry.meta);
      }catch{ /* Keep unreadable local records intact without blocking other projects. */ }
    }
    return entries.sort((a,b)=>b.updated-a.updated);
  }
  async function read(id){
    if(fallback(id)){
      const entry=localRead(id);
      if(!entry)throw missing();
      return {song:entry.song,revision:entry.meta.revision};
    }
    return transaction('readonly',(table,get)=>get('meta:'+id,meta=>{
      check(meta);
      get('copy:'+id,song=>{
        if(!song)throw missing();
        return {song,revision:meta.revision??0};
      });
    }));
  }
  async function create(song,slot){
    const id=(db?'':local?'local:':'memory:')+uid(),meta=metadata(id,song);
    if(Number.isInteger(slot)&&slot>=1&&slot<=10)meta.slot=slot;
    if(db){
      await transaction('readwrite',table=>{
        table.add(song,'copy:'+id);
        table.add(meta,'meta:'+id);
      });
    }else localWrite(id,{meta,song});
    return {id,revision:meta.revision};
  }
  async function update(id,revision,operation,data){
    const rename=operation==='rename';
    function next(meta,original){
      if(operation==='remove')return null;
      if(rename&&!original)throw missing();
      const song=rename?{...original,name:data}:data;
      return {song,meta:metadata(id,song,meta)};
    }
    if(fallback(id)){
      const current=localRead(id);
      check(current?.meta,revision);
      const record=next(current.meta,current.song);
      localWrite(id,record);
      return record?.meta.revision;
    }
    return transaction('readwrite',(table,get)=>get('meta:'+id,meta=>{
      check(meta,revision);
      function write(original){
        const record=next(meta,original);
        if(!record){
          table.delete('copy:'+id);
          table.delete('meta:'+id);
          return;
        }
        table.put(record.song,'copy:'+id);
        table.put(record.meta,'meta:'+id);
        return record.meta.revision;
      }
      if(rename)get('copy:'+id,write);
      else return write();
    }));
  }
  return {
    init,list,read,create,
    save:(id,song,revision)=>update(id,revision,'save',song),
    rename:async(id,name,revision)=>{await update(id,revision,'rename',name)},
    remove:(id,revision)=>update(id,revision,'remove'),
    get available(){return !!(db||local)},
    get mode(){return db?'indexedDB':local?'localStorage':'memory'}
  };
})();
