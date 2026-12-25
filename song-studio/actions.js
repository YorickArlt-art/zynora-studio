'use strict';
const sheet=$('#sheet'),wide=(a,k,title)=>btn(a,title,k,esc(title),'wide'),mainBtn=(a,title)=>btn(a,title,'',title,'main');
let db,writing,backup=false,loadMode,previous,importer,modal='',ready=false,loading=false;
const fallbackKey='zs-draft-v1';
function modalView(id,title,html){
  modal=id;sheet.innerHTML='<div class="row top"><h2 id="modalHeading">'+esc(title)+'</h2>'+btn('close','Schließen','x')+'</div>'+html+'<div role="alert" class="error"></div>';
  if(!sheet.open)sheet.showModal();sheet.scrollTop=0
}
function error(e){let text=e.message||String(e); if(sheet.open)$('#sheet .error').textContent=text;else msg(text)}
const closeSheet=()=>sheet.close();
sheet.addEventListener('close',()=>{
  if(!sheet.open){previous=importer=null;$('#sample').value='';$('#file').value=''}
});
function storageError(){
  if(!backup)msg('Entwurf nicht gespeichert. Bitte das Projekt als Datei sichern.');
  backup=true;
}
function store(){
  clearTimeout(writing);writing=null;
  if(!db){
    try{localStorage.setItem(fallbackKey,JSON.stringify(song));backup=false}catch{storageError()}
    return;
  }
  try{
    const tx=db.transaction('studio','readwrite');
    tx.onabort=storageError;
    tx.oncomplete=()=>{backup=false};
    tx.objectStore('studio').put(song,'draft');
  }catch{storageError()}
}
function restore(){
  return new Promise(resolve=>{
    let req;
    try{req=indexedDB.open('zynora-song-lab',1)}catch{return resolve()}
    req.onupgradeneeded=()=>req.result.createObjectStore('studio');
    let blocked=false;
    req.onerror=()=>resolve();
    req.onblocked=()=>{blocked=true;resolve()};
    req.onsuccess=()=>{
      const connection=req.result;
      if(blocked){connection.close();return}
      connection.onversionchange=()=>{connection.close();db=null};
      connection.onclose=()=>{db=null};
      try{
        const get=connection.transaction('studio').objectStore('studio').get('draft');
        get.onsuccess=()=>{db=connection;resolve(get.result)};
        get.onerror=()=>{connection.close();resolve()}
      }catch{connection.close();resolve()}
    }
  })
}
// Labels are plain text across the timeline, mixer, sound picker and exported songs.
function trackTitle(input){
  return typeof input==='string'?input.replace(/[<>&"'\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,20):'';
}
function validate(s){
  const fail=()=>{throw Error('Diese Song-Studio-Datei ist ungültig.')},range=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
  if(!s||typeof s.name!=='string'||!range(s.bpm,50,260)||!range(s.swing,0,40)||!Array.isArray(s.tracks)||!range(s.tracks.length,6,12)||!Array.isArray(s.sections)||!s.sections.length||s.sections.length>32)fail();
  const base=ZAudio.demo();
  let bars=0;
  for(let p of s.sections){
    if(!p||typeof p.name!=='string'||!Number.isInteger(p.bars)||!range(p.bars,1,16))fail();bars+=p.bars;
    for(let k of ['patterns','pitches'])if(!Array.isArray(p[k])||p[k].length!==s.tracks.length||p[k].some(r=>!Array.isArray(r)||r.length!==16||r.some(v=>!Number.isInteger(v)||!(k==='patterns'?range(v,0,2):range(v,-12,12)))))fail();
    p.name=p.name.slice(0,20);
  }
  if(bars>96||!(s.loop===null||Number.isInteger(s.loop)&&range(s.loop,0,s.sections.length-1)))fail();
  for(let [i,t] of s.tracks.entries()){
    if(!t||!range(t.volume,0,1)||!range(t.pan,-1,1)||(i<6?t.sound!==base.tracks[i].sound:!roles.includes(t.sound))||typeof t.solo!=='boolean'||typeof t.mute!=='boolean'||(t.sample!=null&&typeof t.sample!=='string'))fail();
    if(t.sampleName!=null&&typeof t.sampleName!=='string')fail();
    if(t.sampleName)t.sampleName=t.sampleName.slice(0,100);
    for(const [key,min,max] of [['cutoff',60,20000],['drive',0,1],['delay',0,1]]){
      if(t[key]!==undefined&&!range(t[key],min,max))fail();
    }
    if(t.fxBypass!==undefined&&typeof t.fxBypass!=='boolean')fail();
    t.name=trackTitle(t.name)||base.tracks[roleIndex(t)].name;
    if(t.sampleId && typeof t.sampleId!=='string')delete t.sampleId;
  }
  s.name=s.name.slice(0,44);return s;
}
// Strings containing audio are immutable. Reuse them across undo snapshots.
function state(){return {song:{...song,tracks:song.tracks.map(t=>({...t})),sections:clone(song.sections)},sec,tr}}
function remember(v=state()){undo.push(v);if(undo.length>48)undo.shift();redo=[]}
function sync(){ZAudio.setSong(bridge?pair():ZPads.armed()?{...song,loop:sec}:song)}
function pair(){return {...song,loop:null,sections:[{...part(),bars:1},{...song.sections[(sec+1)%song.sections.length],bars:1}]}}
function changed(focus=false){
  if(held>=total())held=0;
  if(song.loop!=null && idx(held)!==song.loop)held=start(song.loop);
  sync();draw(focus);store()
}
function stop(pos=0){ZPads.disarm();ZAudio.stop();playing=false;bridge=false;held=pos;sync()}
function select(j,i,seek=false){
  if(bridge||ZPads.armed())stop(start(sec));
  if(tr!==i){accent=melody=false;pitch=0}
  const moveLoop=song.loop!==null&&song.loop!==j;
  sec=j;tr=i;mixing=false;
  if(moveLoop){song.loop=sec;sync();store()}
  if(seek||moveLoop){held=start(sec);if(playing)ZAudio.play(held)}
  draw(true)
}
async function load(v,record=true){
  if(loading)return;
  const next=validate(v.song);
  loading=true;
  try{
    stop();transport();await ZAudio.init(next);
    if(record)remember();
    song=next;sec=next.loop??v.sec;tr=v.tr;held=start(sec);accent=melody=mixing=false;pitch=0;
    closeSheet();changed(true);
  }finally{loading=false}
}
async function historyStep(from,to){
  if(loading||!from.length)return;
  const last=from.pop(),prior=state();
  const same=last.song.tracks.length===song.tracks.length&&last.song.tracks.every((t,i)=>t.sample===song.tracks[i].sample&&t.sound===song.tracks[i].sound);
  to.push(prior);
  if(same){if(bridge)stop();song=last.song;if(last.tr!==tr){melody=false;accent=false;pitch=0}tr=last.tr;sec=last.sec;changed(true)}
  else try{await load(last,false)}catch(e){to.pop();from.push(last);paintHead();throw e}
}
function download(blob,ext){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=song.name.replace(/[^\p{L}\p{N} -]/gu,'_')+ext;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
function room(extra=0,n=0){
  if(total()+extra>96||song.sections.length+n>32)throw Error('Maximal 32 Teile und 96 Takte. Kürze zuerst einen Teil.')
}
function sectionChange(fn){
  stop();remember();fn();held=start(sec);if(song.loop!==null)song.loop=sec;
  closeSheet();changed(true)
}
function field(name,title,v,l=20){return '<label for="'+name+'">'+title+'</label><input id="'+name+'" type="text" value="'+esc(v)+'" maxlength="'+l+'">'}
function options(a,v){return a.map(([i,l])=>'<option value="'+i+'" '+(i===v?'selected':'')+'>'+esc(l)+'</option>').join('')}
function num(name,title,min,max,val){return '<label for="'+name+'">'+title+'</label><input type="number" id="'+name+'" inputmode="numeric" min="'+min+'" max="'+max+'" value="'+val+'">'}
function readNum(id){let el=$('#'+id);if(!el.value||!el.checkValidity())throw Error('Wähle eine ganze Zahl von '+el.min+' bis '+el.max+'.');return +el.value}
function fileOpen(mode){loadMode=mode;$('#file').value='';$('#file').click()}
function listBars(){
  const item=importer.list.find(v=>v.pattern===+$('#impPattern').value);
  $('#impBar').innerHTML=options(item.audible.map(v=>[v,'Takt '+v+' / '+item.bars]),item.audible[0])
}
$('#file').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  try{
    if(f.size>(loadMode==='sampler'?135:20)*1024*1024)throw Error('Diese Datei ist zu groß.');
    const text=await f.text();
    if(loadMode==='sampler'){
      importer=ZImport.open(text);
      const h=importer.initial;
      modalView('import','Takt übernehmen','<p>'+esc(h.name)+' · '+h.bpm+' BPM</p><label for="impPattern">Pattern</label><select id="impPattern">'+options(importer.list.filter(t=>t.audible.length).map(t=>[t.pattern,z(t.pattern)+' · '+t.name]),h.pattern)+'</select><label for="impBar">Takt</label><select id="impBar"></select><p>Ersetzt Rhythmus und Akzente der sechs Grundspuren in „'+esc(part().name)+'“. Die sechs Studio-Sounds und dein Tempo bleiben erhalten. Samples, Effekte und Tonhöhen des Backups werden ausgelassen.</p>'+mainBtn('import','Takt übernehmen'));
      listBars();$('#impPattern').onchange=listBars
    }else{
      const data=JSON.parse(text);if(data.format!=='zynora-song-1')throw Error('Bitte eine Song-Studio-Projektdatei wählen.');
      previous=validate(data.song);modalView('open','Projekt öffnen','<p>„'+esc(previous.name)+'“ statt des aktuellen Entwurfs öffnen? Sichere ihn vorher als Datei oder nutze danach Rückgängig.</p>'+wide('json','save','Aktuelles Projekt sichern')+mainBtn('open','Öffnen'))
    }
  }catch(e){error(e)}
};
$('#sample').onchange=async e=>{
  let f=e.target.files[0];if(!f)return;
  try{
    if(f.size>1048576||!/\.(wav|mp3)$/i.test(f.name))throw Error('Bitte WAV oder MP3 bis 1 MB wählen.');
    const url=await new Promise((ok,no)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=no;reader.readAsDataURL(f)});
    const v=state();delete v.song.tracks[tr].sampleId;v.song.tracks[tr].sample=url;v.song.tracks[tr].sampleName=f.name.slice(0,-4).slice(0,54);await load(v);msg('Sound übernommen')
  }catch(e){error(e)}
};
function project(){
  modalView('project','Projekt',field('title','Songname',song.name,44)+mainBtn('rename','Namen speichern')+
    wide('library','folder','Meine Songs')+wide('saveCopy','save','Kopie im Browser sichern')+wide('sets','musiclib','Sets für die sechs Grundspuren')+wide('sampler','steps','Takt aus Sampler importieren')+wide('json','save','Projekt als Datei sichern')+wide('file','folder','Projektdatei öffnen')+wide('new','add','Neues Projekt')+wide('help','help','Hilfe und Live-Tutorial')+
    '<p class="small">'+(backup?'Speicher nicht verfügbar. Sichere dein Projekt als Datei.':'Dein Entwurf wird automatisch gespeichert. Für eine eigene Version wähle „Kopie im Browser sichern“. Für andere Geräte exportiere die Projektdatei.')+'</p>');
}
function editSection(){
  modalView('section','Abschnitt',field('partName','Name',part().name)+num('bars','Wiederholungen des Takts',1,16,part().bars)+mainBtn('savePart','Übernehmen')+
  '<div class="row">'+btn('left','Nach links verschieben','','← Links','grow',sec?'':'disabled')+btn('right','Nach rechts verschieben','','Rechts →','grow',sec<song.sections.length-1?'':'disabled')+'</div>'+wide('bridge','transition','Übergang zum nächsten Teil hören')+(song.sections.length>1?btn('remove','Abschnitt löschen','trash','Abschnitt löschen','wide danger'):''))
}
function help(){
  modalView('help','Dein erster Beat',wide('tour','play','Live-Tutorial starten')+
    '<h3>1 · Kick setzen</h3><p>Wähle die Spur „Kick“. Tippe im Raster auf 01, 05, 09 und 13. Drücke unten auf Play. Tippe erneut auf eine Zahl, um diesen Schlag zu entfernen.</p>'+
    '<h3>2 · Snare und Hi-Hat ergänzen</h3><p>Setze die Snare auf 05 und 13. Für eine Hi-Hat zwischen den Kicks nimm 03, 07, 11 und 15. Ein Takt hat 16 Schritte. Mit „Akzent“ betonst du einzelne Schläge.</p>'+
    '<h3>3 · Klang auswählen</h3><p>Tippe auf den Soundnamen über den Schritten. Höre Sounds einzeln oder „Im Beat“ an. „Übernehmen“ wechselt den Klang der Spur in allen Teilen. Der Stern speichert Favoriten. Unter „Import“ kannst du WAV oder MP3 bis 1 MB und 5 Sekunden laden.</p>'+
    '<h3>4 · Bass und Melodie</h3><p>Tippe auf Bass oder Lead und öffne Piano Roll. Von links nach rechts läuft die Zeit. Je höher du einen Block setzt, desto höher klingt der Ton. Auf jeder Spur kannst du pro Schritt einen Ton setzen. Für Akkorde ergänze über „+ Spur“ weitere Lead-Spuren.</p>'+
    '<h3>5 · Teile anordnen</h3><p>Mit + fügst du einen leeren Teil hinzu. Die beiden Quadrate kopieren den aktuellen Teil. Tippe unter den Spuren auf den Namen, um die Länge oder Reihenfolge zu ändern. Mit den gekreuzten Pfeilen hörst du den Übergang zum nächsten Teil.</p>'+
    '<h3>6 · Im Rack spielen</h3><p>Unter Rack bearbeitest du die Spuren untereinander. Mit den vier Ecken oben rechts vergrößerst du den Editor. Im Reiter Pads spielst du die Klänge direkt. Der rote Punkt startet die Aufnahme im ausgewählten Teil. Tippe im Takt, dann stoppe mit derselben Taste. Jeder Treffer landet im 16er-Raster.</p>'+
    '<h3>7 · Eigene Samples und Clips</h3><p>Das Mikrofon im Steps-Editor nimmt bis zu fünf Sekunden auf. Du kannst auch eine Datei laden. Schneide deinen Ausschnitt zu und höre ihn vor. Die Schere unter der Zeitleiste teilt den Abschnitt. Ziehe einen Clip auf ein freies Feld, um ihn zu kopieren. Am Handy hältst du ihn dazu kurz gedrückt.</p>'+
    '<h3>8 · Abmischen und sichern</h3><p>Im Mixer schaltet M eine Spur stumm. S spielt sie solo. Über FX regelst du Drive, Tiefpass und Delay. Über den Songnamen öffnest du das Projektmenü. Der Pfeil oben sichert deinen Song als WAV, MIDI oder bearbeitbare Projektdatei mit Sounds.</p>'+mainBtn('close','Loslegen'))
}
async function action(b,event){
  if(loading)return;
  const a=b.dataset.a,i=Number(b.dataset.i),j=Number(b.dataset.j);
  if(ZPads.armed()&&!['record','play','reset','focus','metronome','zoomIn','zoomOut','pads'].includes(a)){
    stop(start(sec));
    if(a!=='scrub')draw();
  }
  switch(a){
  case 'close':closeSheet();break;
  case 'help':help();break;
  case 'undo':case 'redo':return a==='undo'?historyStep(undo,redo):historyStep(redo,undo);
  case 'project':project();break;
  case 'saveCopy':case 'library':case 'pin':case 'recall':case 'forget':case 'eraseCopy':case 'openCopy':
    return ZProjects.handle(a,i);
  case 'rename':remember();song.name=$('#title').value.trim()||song.name;closeSheet();changed();break;
  case 'tempo':modalView(a,'Groove',num('bpm','Beats pro Minute',50,260,song.bpm)+'<div class="row">'+[128,150,175,190].map(v=>btn('setBpm',v+' BPM','',v,'grow','data-i="'+v+'"')).join('')+'</div>'+num('swing','Swing in Prozent · 0 bis 40',0,40,song.swing)+'<p class="small">Swing verzögert jeden zweiten Schritt. Bei 0 % spielt das Raster gerade.</p>'+mainBtn('saveTempo','Übernehmen'));break;
  case 'setBpm':$('#bpm').value=i;break;
  case 'saveTempo':{const bpm=readNum('bpm'),swing=readNum('swing');remember();song.bpm=bpm;song.swing=swing;closeSheet();changed();break}
  case 'track':case 'clip':{
    const prev=view;
    if(view==='pads'||view==='rack'&&a==='clip')view='steps';
    select(a==='clip'?j:sec,i);
    if(a==='track')ZAudio.preview(i);
    if(prev==='pads')msg('Schritte für '+track().name);
    break
  }
  case 'part':select(j,tr,true);break;
  case 'step':{
    const p=part().patterns[tr],h=part().pitches[tr];remember();
    if(melody){p[i]=1;h[i]=pitch}
    else if(accent)p[i]=p[i]===2?1:2;
    else{p[i]=p[i]?0:1;h[i]=0}
    changed();if(p[i]&&!playing)ZAudio.preview(tr,h[i]);break}
  case 'accent':accent=!accent;melody=false;renderEditor();if(accent)msg('Tippe auf Schritte, um sie zu betonen.');break;
  case 'pitch':modalView(a,'Noten','<p>'+(track().sample?'Intervalle relativ zu deinem Sample':'Fis-Moll')+' · Ton vorhören und danach auf einen Schritt setzen.</p><div class="notes">'+notes.map((n,k)=>btn('note',track().sample?'+'+n:keys[k],'',track().sample?'+'+n:keys[k],pitch===n?'active':'','data-i="'+n+'"')).join('')+'</div>'+mainBtn('useNote','Note setzen')+wide('endNote','steps','Zurück zu normalen Schritten'));break;
  case 'note':pitch=i;ZAudio.preview(tr,i);for(let n of $$('.notes button'))n.classList.toggle('active',n===b);break;
  case 'useNote':case 'endNote':melody=a==='useNote';accent=false;closeSheet();renderEditor();break;
  case 'preview':ZAudio.preview(tr,melody?pitch:0);break;
  case 'sound':browserUI.open();break;
  case 'sets':soundSets.open();break;
  case 'trykit':await soundSets.listen(i);break;
  case 'takekit':await soundSets.take();break;
  case 'sample':$('#sample').value='';$('#sample').click();break;
  case 'original':{const v=state();delete v.song.tracks[tr].sample;delete v.song.tracks[tr].sampleName;delete v.song.tracks[tr].sampleId;await load(v);break}
  case 'pattern':modalView(a,track().name+' · '+part().name,wide('lane','tracks','Spur bearbeiten')+wide('groove','fx','Varianten')+wide('copy','copy','Takt kopieren')+(clipCopy?wide('paste','steps','Kopie hier einsetzen'):'')+wide('shift','arrow','Einen Schritt weiterschieben')+wide('clear','clear','Diese Spur im Teil leeren'));break;
  case 'copy':clipCopy=[part().patterns[tr].slice(),part().pitches[tr].slice()];closeSheet();msg('Takt kopiert');break;
  case 'paste':case 'shift':case 'clear':case 'variant':{
    remember();const s=part();
    if(a==='clear'){s.patterns[tr]=seq();s.pitches[tr]=seq()}
    if(a==='paste'){s.patterns[tr]=clipCopy[0].slice();s.pitches[tr]=clipCopy[1].slice()}
    if(a==='shift'){for(const k of ['patterns','pitches']){let row=s[k][tr];row.unshift(row.pop())}}
    if(a==='variant'){s.patterns[tr]=variants()[i][1];s.pitches[tr]=seq()}
    closeSheet();changed();if(a==='clear')msg('Spur in diesem Teil geleert · ↶ zum Widerrufen');break}
  case 'groove':modalView(a,'Varianten','<p>Ersetzt den Takt für '+esc(track().name)+' in „'+esc(part().name)+'“. Mit ↶ kannst du zurück.</p>'+variants().map(([n,row],k)=>btn('variant',n,'',n+'<span class="grow"></span><span style="font:12px monospace;color:'+colors[tr]+'">'+row.map(v=>v?'▮':'·').join('')+'</span>','wide','data-i="'+k+'"')).join(''));break;
  case 'mix':case 'steps':case 'rack':case 'piano':case 'pads':
    if(ZPads.armed()&&a!=='pads')stop(start(sec));
    mixing=a==='mix';if(!mixing)view=a;
    accent=melody=false;draw();break;
  case 'focus':focused=!focused;draw(true);break;
  case 'mic':ZCapture.open();break;
  case 'metronome':
    clickOn=!clickOn;ZAudio.metronome(clickOn);transport();msg('Metronom '+(clickOn?'an':'aus'));break;
  case 'record':ZPads.toggle();break;
  case 'addTrack':case 'lane':case 'makeLane':case 'saveLane':case 'removeLane':
  case 'confirmLane':case 'split':case 'applySplit':editArrangement(a,i);break;
  case 'pan':pan=!pan;renderMixer();break;
  case 'solo':case 'mute':remember();song.tracks[i][a]=!song.tracks[i][a];changed();break;
  case 'play':if(playing){stop(bridge?start(sec):ZAudio.position())}else{
    ZAudio.play(held);playing=true;
    const sections=song.loop===null?song.sections:[song.sections[song.loop]];
    const audible=sections.some(s=>s.patterns.some((row,k)=>!mute(song.tracks[k])&&song.tracks[k].volume&&row.some(Boolean)));
    if(!audible&&!clickOn)msg(sections.some(s=>s.patterns.some(row=>row.some(Boolean)))?'Prüfe Stumm, Solo und Pegel im Mixer.':'Noch keine Schläge. Tippe auf die Zahlen im Raster.');
  }draw();break;
  case 'reset':stop(song.loop===null?0:start(sec));draw();reveal(song.loop??0);break;
  case 'loop':if(bridge||ZPads.armed())stop();song.loop=song.loop===null?sec:null;if(song.loop!==null)held=start(sec);changed();msg(song.loop===null?'Song läuft in voller Länge':'Loop · '+part().name);break;
  case 'bridge':closeSheet();if(bridge){stop(start(sec))}else{stop();bridge=true;sync();ZAudio.play(0);playing=true;msg(part().name+' → '+song.sections[(sec+1)%song.sections.length].name+' · Übergang')}draw();break;
  case 'scrub':{
    if(event.detail===0)return action($('[data-a=seek]'),event);
    const r=b.getBoundingClientRect(),x=Math.max(0,Math.min(total()-1,Math.floor((event.clientX-r.left)/r.width*total())));
    const was=playing;stop(x);sec=idx(x);song.loop=null;sync();if(was){ZAudio.play(x);playing=true}closeSheet();draw(true);store();break
  }
  case 'seek':modalView(a,'Zu Takt springen',num('pos','Takt 1 bis '+total()+' · '+time(total()*240/song.bpm)+' Minuten',1,total(),Math.floor(playing&&!bridge?ZAudio.position():held)+1)+mainBtn('jump','Springen'));break;
  case 'jump':{const x=readNum('pos')-1,was=playing;stop(x);sec=idx(x);song.loop=null;sync();if(was){ZAudio.play(x);playing=true}closeSheet();draw(true);store();break}
  case 'section':editSection();break;
  case 'savePart':{const bars=readNum('bars');room(bars-part().bars);sectionChange(()=>{part().name=$('#partName').value.trim()||part().name;part().bars=bars});break}
  case 'left':case 'right':sectionChange(()=>{const s=song.sections.splice(sec,1)[0];sec+=a==='left'?-1:1;song.sections.splice(sec,0,s)});break;
  case 'remove':sectionChange(()=>{song.sections.splice(sec,1);sec=Math.min(sec,song.sections.length-1)});msg('Entfernt · ↶ zum Widerrufen');break;
  case 'add':modalView(a,'Neuer Abschnitt',field('partName','Name','Teil '+(song.sections.length+1))+num('bars','Takte',1,16,4)+mainBtn('create','Hinter „'+esc(part().name)+'“ einfügen'));break;
  case 'duplicate':case 'create':{
    const bars=a==='create'?readNum('bars'):part().bars;room(bars,1);
    sectionChange(()=>{const s=a==='create'?{bars,patterns:blank(),pitches:blank(),name:$('#partName').value.trim()||'Teil'}:clone(part());if(a==='duplicate')s.name=s.name.slice(0,17)+' II';song.sections.splice(++sec,0,s)});break}
  case 'new':modalView(a,'Leerer Song','<p>Der aktuelle Entwurf wird ersetzt. Sichere ihn vorher, wenn du ihn behalten möchtest.</p>'+wide('saveCopy','save','Kopie im Browser sichern')+wide('json','save','Aktuelles Projekt sichern')+mainBtn('replace','Leeren Song starten'));break;
  case 'replace':focused=false;view='steps';await load({song:emptySong(),sec:0,tr:0});break;
  case 'share':modalView(a,'Exportieren','<p>'+esc(song.name)+' · '+total()+' Takte · '+time(total()*240/song.bpm)+' min</p>'+wide('wav','bass','Ganzer Song als WAV')+wide('midi','piano','Spuren als MIDI · z. B. für FL Studio')+wide('json','save','Bearbeitbare Projektdatei')+'<p class="small">WAV enthält den Mix mit Effekten in Stereo (44,1 kHz, 16 Bit, bis 4 Minuten). MIDI überträgt Tempo und Noten. Weise den Spuren in deiner DAW eigene Sounds zu. Der Grundton ist MIDI 60 (C5 in FL Studio). Stumm und Solo gelten für beide Exporte.</p>');break;
  case 'midi':download(ZMidi.export(song),'.mid');break;
  case 'json':download(new Blob([JSON.stringify({format:'zynora-song-1',song})],{type:'application/json'}),'.zynora.json');break;
  case 'wav':{
    stop();draw();b.disabled=true;b.textContent='Audio wird berechnet …';
    try{let blob=await ZAudio.wav();download(blob,'.wav');closeSheet();msg('WAV erstellt')}finally{b.disabled=false;b.textContent='Ganzer Song als WAV'}break}
  case 'file':case 'sampler':fileOpen(a);break;
  case 'open':await load({song:previous,sec:previous.loop??0,tr:0});break;
  case 'import':{const v=importer.read({pattern:+$('#impPattern').value,bar:+$('#impBar').value});remember();part().patterns.splice(0,6,...v.patterns);part().pitches.splice(0,6,...blank(6));closeSheet();select(sec,0,true);changed(true);msg('Takt übernommen');break}
  }
}
function editArrangement(a,i){
  if(a==='addTrack'){
    if(song.tracks.length>=12)return msg('Maximal 12 Spuren pro Song');
    return modalView(a,'Neue Spur','<p>Wähle einen Startsound. Danach kannst du den Sound wechseln oder ein eigenes Sample aufnehmen.</p><div class="roleGrid">'+
      ZAudio.demo().tracks.map((t,k)=>btn('makeLane',t.name+' hinzufügen',t.sound,'<span>'+t.name+'<small>'+esc(names[k])+'</small></span>','','data-i="'+k+'" style="--c:'+colors[k]+'"')).join('')+'</div>');
  }
  if(a==='makeLane'){
    if(song.tracks.length>=12)return;
    const t=ZAudio.demo().tracks[i];
    let n=2;while(song.tracks.some(a=>a.name===t.name+' '+n))n++;
    t.name+=' '+n;
    stop(start(sec));remember();tr=song.tracks.push(t)-1;
    for(const section of song.sections){section.patterns.push(seq());section.pitches.push(seq())}
    view='steps';mixing=accent=melody=false;pitch=0;
    closeSheet();changed(true);msg(t.name+' hinzugefügt · Sound oben im Editor wählen');return;
  }
  if(a==='lane')return modalView(a,'Spur bearbeiten',field('laneTitle','Spurname',track().name)+mainBtn('saveLane','Namen speichern')+
    (tr>=6?btn('removeLane','Spur entfernen','trash','Spur entfernen','wide danger'):'<p class="small">Die sechs Grundspuren bleiben für Soundsets und Sampler-Import erhalten.</p>'));
  if(a==='saveLane'){
    const name=trackTitle($('#laneTitle').value);
    if(!name)throw Error('Bitte gib einen Spurnamen ein.');
    remember();track().name=name;closeSheet();changed();return;
  }
  if(a==='removeLane'&&tr>=6)return modalView(a,'Spur entfernen','<p>„'+esc(track().name)+'“ aus allen Abschnitten entfernen?</p>'+mainBtn('confirmLane','Spur entfernen'));
  if(a==='confirmLane'&&tr>=6){
    stop(start(sec));remember();song.tracks.splice(tr,1);
    for(const section of song.sections){section.patterns.splice(tr,1);section.pitches.splice(tr,1)}
    tr=Math.min(tr,song.tracks.length-1);accent=melody=false;pitch=0;closeSheet();changed(true);return;
  }
  if(a==='split'&&part().bars>1){
    const middle=Math.floor(part().bars/2);
    const head=Math.floor(!bridge&&playing?ZAudio.position():held)-start(sec);
    return modalView(a,'Abschnitt teilen',num('afterBar','Nach Takt',1,part().bars-1,head>0&&head<part().bars?head:middle)+
      '<p>Beide Teile behalten das Pattern. Bearbeite danach die zweite Hälfte für einen eigenen Break oder Drop.</p>'+mainBtn('applySplit','Teilen'));
  }
  if(a==='applySplit'){
    const bars=readNum('afterBar');room(0,1);
    sectionChange(()=>{
      const right=clone(part());right.bars-=bars;part().bars=bars;
      right.name=right.name.slice(0,17)+' II';song.sections.splice(++sec,0,right);
    });
  }
}
function variants(){
  const hit=(...a)=>seq().map((_,i)=>a.includes(i+1)?(i%4?1:2):0);
  return [['Gerade',hit(1,5,9,13)],['Offbeat',hit(3,7,11,15)],['Halbzeit',hit(5,13)],['Achtel',hit(1,3,5,7,9,11,13,15)],['Wirbel',hit(1,5,9,11,13,14,15,16)]]
}
// The editor redraws its controls after edits. Keep keyboard focus on the
// replacement control, without stealing focus from a dialog or a touch gesture.
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-a]');
  if(b&&ready){
    const ref=!e.detail&&b.closest('#app')&&document.activeElement===b;
    action(b,e).then(()=>{
      if(!ref||b.isConnected||sheet.open||document.activeElement!==document.body)return;
      const {a,i,j}=b.dataset;
      $$('#app button[data-a]').find(el=>el.dataset.a===a&&el.dataset.i===i&&el.dataset.j===j&&el.offsetWidth)?.focus({preventScroll:true});
    }).catch(error);
  }else if(e.target===sheet&&e.clientY<sheet.getBoundingClientRect().top)sheet.close()
});
document.addEventListener('keydown',e=>{if(!ready||e.defaultPrevented||sheet.open||e.target.matches('input,textarea,select')||e.target.closest('dialog'))return;
  if(e.key==='Escape'&&focused){focused=false;draw(true);return}
  if(e.target.matches('.step')&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
    const tiles=$$('.step'),i=tiles.indexOf(e.target),cols=getComputedStyle($('.stepgrid')).gridTemplateColumns.split(' ').length;
    const next={ArrowLeft:i-1,ArrowRight:i+1,ArrowDown:i+cols,ArrowUp:i-cols,Home:0,End:15}[e.key];
    if(next!==undefined){e.preventDefault();tiles[next]?.focus();return}
  }
  if(e.code==='Space'&&(!e.target.matches('button')||!e.target.matches(':focus-visible'))){e.preventDefault();if(!e.repeat)$('.play').click()}
  else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();$(e.shiftKey?'[data-a=redo]':'[data-a=undo]').click()}
});
// Never write an idle tab's old snapshot over edits from another tab on exit.
function flushPending(){if(ready&&writing)store()}
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushPending()});
window.addEventListener('pagehide',()=>{if(ready){if(browserUI.active())closeSheet();stop();flushPending();draw()}});
// A cached draft may resolve before the sound picker and sets are loaded.
document.addEventListener('zynora-studio-ready',async()=>{
  try{
    let v=await restore();
    if(!v)v=JSON.parse(localStorage.getItem(fallbackKey));
    // Only skip an untouched copy of the old starter. Even a single edit is a real draft.
    if(v && !(v.name==='Nachtschicht' && JSON.stringify(v)===JSON.stringify(ZAudio.demo()))){await ZAudio.init(validate(v));song=v;sec=v.loop??0;held=start(sec)}
  }
  catch{msg('Lokaler Entwurf nicht verfügbar. Ein leerer Song ist geöffnet.')}
  await ZAudio.init(song);ready=true;draw(true);$('#boot')?.remove()
},{once:true});

document.querySelector('.backStudio')?.addEventListener('click',e=>{
  if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;
  e.preventDefault();
  flushPending();
  const nav=window.navigation;
  const previous=nav?.entries?.()[nav.currentEntry.index-1]?.url;
  if(previous && new URL(previous).origin===location.origin && new URL(previous).hash==='#studio'){
    history.back();
  }else location.replace(e.currentTarget.href);
});
