'use strict';
// Each editor session owns one persisted song. The overview keeps metadata only.
window.ZProjects=(()=>{
  const repo=ZProjectStore, home=$('#song-projects'), app=$('#app');
  const temporary='Nur in diesem Tab verfügbar. Sichere deinen Song vor dem Schließen als Projektdatei.';
  let active=null, items=[], selected, opening=false;

  function saveInfo(){
    return active?.failure?.message || (repo.available
      ? 'Änderungen werden in diesem Browser gespeichert. Für ein Backup oder ein anderes Gerät sichere das Projekt als Datei.'
      : temporary);
  }
  function showStorageState(){
    const badge=$('#app .betaBadge');
    badge.textContent=active.failure?'Ungesichert':repo.available?'Beta':'Nur im Tab';
    badge.classList.toggle('save-warning',!!active.failure||!repo.available);
    badge.title=saveInfo();
  }
  function save(snapshot){
    const target=active;
    if(!target||target.failure)return;
    // Coalesce rapid edits. Only a successful write advances the revision:
    // a stale tab must never guess the revision written by a different tab.
    target.next=snapshot;
    if(!target.pending)target.pending=commit(target);
  }
  async function commit(target){
    try{
      while(target.next){
        const next=target.next;
        target.next=null;
        target.revision=await repo.save(target.id,next,target.revision);
      }
    }catch(e){
      target.failure=e;
      target.next=null;
      if(target===active){showStorageState();msg(e.message)}
    }finally{target.pending=null}
  }
  async function finishEdits(){
    if(!active)return true;
    stop();
    flushPending();
    await active.pending;
    if(!active.failure)return true;
    draw();
    modalView('recover','Änderungen noch nicht gesichert',
      '<p>'+esc(active.failure.message)+'</p>'+mainBtn('recoverSong','Als neues Projekt sichern')+
      wide('json','save','Projektdatei herunterladen')+
      btn('discardSong','Änderungen verwerfen','','Änderungen verwerfen','danger wide'));
    return false;
  }
  function unique(base){
    const names=new Set(items.map(item=>item.name));
    if(active)names.add(song.name);
    let name=base.slice(0,44);
    for(let n=2;names.has(name);n++){
      const suffix=' '+n;
      name=base.slice(0,44-suffix.length)+suffix;
    }
    return name;
  }
  function copyName(name){return unique(name.slice(0,34)+' (Kopie)')}
  function fail(e){
    if(sheet.open||active)error(e);
    else ZProjectHome.status(e.message);
  }
  function busy(value){
    opening=value;
    home.inert=app.inert=value;
    home.setAttribute('aria-busy',String(value));
  }
  function leaveEditor(){
    $('#z-coach .z-end')?.click();
    closeSheet();
    ready=false;
    active=null;
    undo=[];redo=[];clipCopy=null;
    app.hidden=true;
  }
  async function overview(warning=''){
    const fromEditor=!!active;
    leaveEditor();
    try{items=await repo.list()}
    catch(e){items=[];warning=e.message}
    ZProjectHome.render(items);
    home.hidden=false;
    if(warning)ZProjectHome.status(warning);
    if(fromEditor)window.scrollTo(0,0);
  }
  function edit(data,record){
    $('#z-coach .z-end')?.click();
    closeSheet();
    clearTimeout(notice);$('#msg').textContent='';
    song=data;
    active=record;
    showStorageState();
    undo=[];redo=[];clipCopy=null;
    tr=0;sec=song.loop??0;held=start(sec);pitch=0;
    accent=melody=mixing=pan=focused=playing=bridge=clickOn=false;
    ZAudio.metronome(false);ZConsole.resetView();
    view='steps';
    home.hidden=true;
    app.hidden=false;
    ready=true;
    draw(true);
    window.scrollTo(0,0);
    if(!repo.available)msg(temporary);
  }

  // The URL stays shareable. Only this browser history entry remembers which
  // local song to reopen on reload or Forward. Back always returns to the list.
  async function enter({id,data,slot,restore=false}){
    if(opening||loading)return;
    busy(true);
    try{
      if(!await finishEdits())return;
      const saved=id?await repo.read(id):null;
      const next=validate(saved?saved.song:data);
      await ZAudio.init(next);
      const record=saved?{id,revision:saved.revision}:await repo.create(next,slot);
      if(!restore){
        const state={songProject:record.id};
        if(active)history.replaceState(state,'');
        else history.pushState(state,'');
      }
      edit(next,record);
    }catch(e){
      if(active){await ZAudio.init(song);draw()}
      if(restore){
        history.replaceState(null,'');
        await overview(e.message);
      }else throw e;
    }finally{busy(false)}
  }
  async function showProjects(){
    if(opening||loading)return;
    busy(true);
    try{
      if(!await finishEdits()){
        history.pushState({songProject:active.id},'');
        return;
      }
      await overview();
    }finally{busy(false)}
    $('#song-project-title')?.focus({preventScroll:true});
  }
  function back(){
    if(!active||opening||loading)return;
    if(history.state?.songProject)history.back();
    else showProjects().catch(fail);
  }
  function options(item){
    selected=item;
    modalView('options','Projekt verwalten',field('projectName','Songname',item.name,44)+
      mainBtn('renameProject','Namen speichern')+wide('duplicateProject','copy','Duplizieren')+
      wide('exportProject','save','Projektdatei herunterladen')+
      btn('removeProject','Projekt löschen','trash','Projekt löschen','danger wide'));
  }
  function nameFrom(selector){
    const name=$(selector).value.trim();
    if(!name)throw Error('Gib deinem Song einen Namen.');
    return name;
  }
  async function handle(action){
    if(opening)return;
    if(action==='new'||action==='saveCopy'){
      const owner=active;
      const latest=await repo.list();
      if(active!==owner||!sheet.open||modal!=='project')return;
      items=latest;
    }
    switch(action){
    case 'library':return back();
    case 'new':
      return modalView('new','Neues Projekt',field('newSongName','Songname',unique('Neuer Song'),44)+
        '<p>Dein bisheriges Projekt bleibt erhalten.</p>'+mainBtn('replace','Leeren Song starten'));
    case 'replace':return enter({data:{...emptySong(),name:nameFrom('#newSongName')}});
    case 'open':return enter({data:previous});
    case 'saveCopy':
      return modalView('saveCopy','Kopie erstellen',field('copyName','Name der Kopie',copyName(song.name),44)+
        '<p>Die Kopie enthält alle Spuren, Samples und Effekte. Du arbeitest danach im Original weiter.</p>'+mainBtn('pin','Kopie erstellen'));
    case 'discardSong':
      return modalView('discard','Änderungen verwerfen?',
        '<p>Alle nicht gespeicherten Änderungen gehen verloren.</p>'+mainBtn('confirmDiscard','Änderungen verwerfen'));
    case 'confirmDiscard':
      active.failure=null;
      return back();
    case 'removeProject':
      return modalView('removeProject','Projekt löschen?',
        '<p>„'+esc(selected.name)+'“ und alle zugehörigen Spuren dauerhaft aus diesem Browser löschen?</p>'+
        btn('deleteProject','Endgültig löschen','trash','Endgültig löschen','danger wide')+wide('close','x','Abbrechen'));
    }
    busy(true);
    try{
      if(action==='pin'||action==='recoverSong'){
        const data=state().song;
        data.name=action==='pin'?nameFrom('#copyName'):copyName(song.name);
        const copy=await repo.create(data);
        if(action==='recoverSong'){
          history.replaceState({songProject:copy.id},'');
          active=copy;song.name=data.name;showStorageState();paintHead();
        }
        closeSheet();
        msg(repo.available?'„'+data.name+'“ gespeichert.':temporary);
        return;
      }
      const {id,revision}=selected;
      if(action==='deleteProject')await repo.remove(id,revision);
      if(action==='renameProject')await repo.rename(id,nameFrom('#projectName'),revision);
      if(action==='duplicateProject'||action==='exportProject'){
        const {song:data}=await repo.read(id);
        if(action==='exportProject')return downloadProject(data);
        await repo.create({...data,name:copyName(data.name)});
      }
      await overview();
    }finally{busy(false)}
  }
  home.addEventListener('click',event=>{
    const button=event.target.closest('[data-project-action]');
    if(!button||opening)return;
    const {projectAction,id}=button.dataset;
    switch(projectAction){
    case 'back':{
      if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0)return;
      event.preventDefault();
      const nav=window.navigation;
      const prior=nav?.entries?.()[nav.currentEntry.index-1]?.url;
      if(prior&&new URL(prior).origin===location.origin&&new URL(prior).hash==='#studio')history.back();
      else location.replace(button.href);
      break;
    }
    case 'import':fileOpen('file');break;
    case 'new':{
      const slot=button.dataset.slot;
      const name=unique(slot?'Neuer Song '+z(slot):'Neuer Song');
      enter({data:{...emptySong(),name},slot:Number(slot)}).catch(fail);
      break;
    }
    case 'open':enter({id}).catch(fail);break;
    case 'options':options(items.find(item=>item.id===id));break;
    }
  });
  $('.backStudio').addEventListener('click',back);
  window.addEventListener('popstate',event=>{
    if(opening||loading){
      if(active&&!event.state?.songProject)history.pushState({songProject:active.id},'');
      return;
    }
    const id=event.state?.songProject;
    if(id)enter({id,restore:true}).catch(fail);
    else showProjects().catch(fail);
  });
  window.addEventListener('beforeunload',event=>{
    flushPending();
    if(active?.failure||(!repo.available&&(active||items.length))){
      event.preventDefault();event.returnValue=true;
    }
  });
  document.addEventListener('zynora-studio-ready',async()=>{
    try{
      await repo.init();
      const id=history.state?.songProject;
      if(id)await enter({id,restore:true});
      else await overview();
    }catch(e){await overview(e.message)}
    finally{$('#boot')?.remove()}
  },{once:true});
  return {current:()=>active,save,saveInfo,handle};
})();
