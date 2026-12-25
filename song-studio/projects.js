'use strict';
// A separate key for metadata avoids fetching every project's audio when listing.
// Two stores would require a schema upgrade and lock out other open studio tabs.
window.ZProjects=(()=>{
  let items=[];
  const id=i=>'copy:'+items[i].id;
  function storage(mode,run){
    if(!db)throw Error('Lokaler Speicher ist nicht verfügbar. Sichere deinen Song als Projektdatei.');
    return new Promise((ok,no)=>{
      const tx=db.transaction('studio',mode);
      const table=tx.objectStore('studio');
      let result;
      tx.oncomplete=()=>ok(result?.result);
      tx.onabort=()=>no(Error('Nicht genug Speicher oder Zugriff verweigert. Exportiere eine Projektdatei.'));
      result=run(table);
    });
  }
  async function list(){
    const entries=await storage('readonly',table=>table.getAll(IDBKeyRange.bound('meta:','meta;')));
    if(!sheet.open||!['pin','project','forget','library','recall'].includes(modal))return;
    items=entries.sort((a,b)=>b.created-a.created);
    modalView('library','Meine Songs',wide('saveCopy','save','Aktuellen Entwurf sichern')+
      '<p class="small">Gesicherte Kopien bleiben in diesem Browser, auch wenn du einen neuen Song beginnst.</p>'+
      (items.length?items.map((t,i)=>{
        const date=new Date(t.created).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'});
        return '<div class="row archive">'+btn('recall',t.name+' öffnen','play','<span class="ell">'+esc(t.name)+'<small>'+date+' · '+t.bpm+' BPM · '+t.tracks+' Spuren</small></span>','grow','data-i="'+i+'"')+
          btn('forget',t.name+' entfernen','trash','','','data-i="'+i+'"')+'</div>';
      }).join(''):'<p>Hier ist noch kein Song gespeichert.</p>')+wide('project','folder','Zum Projektmenü'));
  }
  async function handle(a,i){
    if(a==='library')return list();
    if(a==='saveCopy')return modalView('saveCopy','Kopie sichern',field('copyName','Name der Kopie',$('#title')?.value.trim()||song.name,44)+
      '<p>Alle Spuren, Samples und Effekte werden mitgesichert.</p>'+mainBtn('pin','Im Browser sichern'));
    if(a==='pin'){
      const name=$('#copyName').value.trim()||song.name;
      const key=crypto.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2);
      const metadata={name,id:key,bpm:song.bpm,tracks:song.tracks.length,created:Date.now()};
      modal='pin';$('[data-a=pin]').disabled=true;
      try{
        await storage('readwrite',table=>{
          table.add({...song,name},'copy:'+key);
          table.add(metadata,'meta:'+key);
        });
        if(modal==='pin')await list();
      }finally{if($('[data-a=pin]'))$('[data-a=pin]').disabled=false}
      return;
    }
    const t=items[i];if(!t)return;
    const label='„'+esc(t.name)+'“';
    if(a==='recall'||a==='forget'){
      const remove=a==='forget',action=remove?'eraseCopy':'openCopy';
      const text=remove?label+' dauerhaft aus „Meine Songs“ entfernen? Der aktuelle Entwurf bleibt erhalten.':label+' als Entwurf öffnen? Du kannst mit Rückgängig zum bisherigen Entwurf zurück.';
      return modalView(a,remove?'Kopie löschen':'Song öffnen','<p>'+text+'</p>'+
        btn(action,remove?'Löschen':'Öffnen','',remove?'Kopie löschen':'Öffnen',remove?'danger wide':'main','data-i="'+i+'"')+wide('library','prev','Zurück zu meinen Songs'));
    }
    if(a==='eraseCopy'){
      await storage('readwrite',table=>{table.delete(id(i));table.delete('meta:'+t.id)});
      if(modal==='forget')await list();
    }
    if(a==='openCopy'){
      const data=await storage('readonly',table=>table.get(id(i)));
      if(!sheet.open||modal!=='recall')return;
      if(!data)throw Error('Die Kopie wurde bereits entfernt.');
      await load({song:data,sec:data.loop??0,tr:0});
    }
  }
  return {handle};
})();
