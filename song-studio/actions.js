'use strict';
const sheet=$('#sheet'),wide=(a,k,title)=>btn(a,title,k,esc(title),'wide'),mainBtn=(a,title)=>btn(a,title,'',title,'main');
let db,writing,backup=false,loadMode,previous,importer,gesture,modal='',ready=false,loading=false;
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
function validate(s){
  const fail=()=>{throw Error('Diese Song-Studio-Datei ist ungültig.')},range=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
  if(!s||typeof s.name!=='string'||!range(s.bpm,50,260)||!range(s.swing,0,40)||!Array.isArray(s.tracks)||s.tracks.length!==6||!Array.isArray(s.sections)||!s.sections.length||s.sections.length>32)fail();
  const base=ZAudio.demo();
  let bars=0;
  for(let p of s.sections){
    if(!p||typeof p.name!=='string'||!Number.isInteger(p.bars)||!range(p.bars,1,16))fail();bars+=p.bars;
    for(let k of ['patterns','pitches'])if(!Array.isArray(p[k])||p[k].length!==6||p[k].some(r=>!Array.isArray(r)||r.length!==16||r.some(v=>!(k==='patterns'?[0,1,2]:notes).includes(v))))fail();
    p.name=p.name.slice(0,20);
  }
  if(bars>96||!(s.loop===null||Number.isInteger(s.loop)&&range(s.loop,0,s.sections.length-1)))fail();
  for(let [i,t] of s.tracks.entries()){
    if(!t||!range(t.volume,0,1)||!range(t.pan,-1,1)||t.sound!==base.tracks[i].sound||typeof t.solo!=='boolean'||typeof t.mute!=='boolean'||(t.sample!=null&&typeof t.sample!=='string'))fail();
    if(t.sampleName!=null&&typeof t.sampleName!=='string')fail();
    if(t.sampleName)t.sampleName=t.sampleName.slice(0,100);
    t.name=base.tracks[i].name;if(t.sampleId && typeof t.sampleId!=='string')delete t.sampleId;
  }
  s.name=s.name.slice(0,44);return s;
}
// Strings containing audio are immutable. Reuse them across undo snapshots.
function state(){return {song:{...song,tracks:song.tracks.map(t=>({...t})),sections:clone(song.sections)},sec,tr}}
function remember(v=state()){undo.push(v);if(undo.length>48)undo.shift();redo=[]}
function sync(){ZAudio.setSong(bridge?pair():song)}
function pair(){return {...song,loop:null,sections:[{...part(),bars:1},{...song.sections[(sec+1)%song.sections.length],bars:1}]}}
function changed(focus=false){
  if(held>=total())held=0;
  if(song.loop!=null && idx(held)!==song.loop)held=start(song.loop);
  sync();draw(focus);store()
}
function stop(pos=0){ZAudio.stop();playing=false;bridge=false;held=pos;sync()}
function select(j,i,seek=false){
  if(bridge)stop();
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
    if(record)remember();song=next;sec=next.loop??v.sec;tr=v.tr;accent=melody=mixing=false;pitch=0;
    closeSheet();changed(true);
  }finally{loading=false}
}
async function historyStep(from,to){
  if(loading||!from.length)return;
  const last=from.pop(),prior=state();
  const same=last.song.tracks.every((t,i)=>t.sample===song.tracks[i].sample);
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
    if(f.size>(loadMode==='sampler'?135:12)*1024*1024)throw Error('Diese Datei ist zu groß.');
    const text=await f.text();
    if(loadMode==='sampler'){
      importer=ZImport.open(text);
      const h=importer.initial;
      modalView('import','Takt übernehmen','<p>'+esc(h.name)+' · '+h.bpm+' BPM</p><label for="impPattern">Pattern</label><select id="impPattern">'+options(importer.list.filter(t=>t.audible.length).map(t=>[t.pattern,z(t.pattern)+' · '+t.name]),h.pattern)+'</select><label for="impBar">Takt</label><select id="impBar"></select><p>Ersetzt Rhythmus und Akzente in „'+esc(part().name)+'“. Die sechs Studio-Sounds und dein Tempo bleiben erhalten. Samples, Effekte und Tonhöhen des Backups werden ausgelassen.</p>'+mainBtn('import','Takt übernehmen'));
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
    wide('sets','musiclib','Soundsets für alle Spuren')+wide('sampler','steps','Takt aus Sampler importieren')+wide('json','save','Projekt als Datei sichern')+wide('file','folder','Projektdatei öffnen')+wide('new','add','Neues Projekt')+wide('help','help','Hilfe und Live-Tutorial')+
    '<p class="small">'+(backup?'Speicher nicht verfügbar. Sichere dein Projekt als Datei.':'Ein Entwurf wird lokal im Browser gespeichert. Für weitere Songs und vor einem Gerätewechsel bitte die Projektdatei sichern.')+'</p>');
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
    '<h3>4 · Bass und Melodie</h3><p>Wähle Bass oder Lead und öffne „Noten“. Wähle einen Ton, bestätige mit „Note setzen“ und tippe auf einen Schritt. Im Notenmenü kannst du zum normalen Raster zurückkehren.</p>'+
    '<h3>5 · Teile anordnen</h3><p>Mit + fügst du einen leeren Teil hinzu. Die beiden Quadrate kopieren den aktuellen Teil. Tippe unter den Spuren auf den Namen, um die Länge oder Reihenfolge zu ändern. Mit den gekreuzten Pfeilen hörst du den Übergang zum nächsten Teil.</p>'+
    '<h3>6 · Abmischen und sichern</h3><p>Im Mixer schaltet M eine Spur stumm. S spielt sie solo. Über den Songnamen öffnest du das Projektmenü. Der Pfeil oben sichert deinen Song als WAV oder als bearbeitbare Projektdatei mit Sounds.</p>'+mainBtn('close','Loslegen'))
}
async function action(b,event){
  if(loading)return;
  const a=b.dataset.a,i=Number(b.dataset.i),j=Number(b.dataset.j);
  switch(a){
  case 'close':closeSheet();break;
  case 'help':help();break;
  case 'undo':case 'redo':return a==='undo'?historyStep(undo,redo):historyStep(redo,undo);
  case 'project':project();break;
  case 'rename':remember();song.name=$('#title').value.trim()||song.name;closeSheet();changed();break;
  case 'tempo':modalView(a,'Groove',num('bpm','Beats pro Minute',50,260,song.bpm)+'<div class="row">'+[128,150,175,190].map(v=>btn('setBpm',v+' BPM','',v,'grow','data-i="'+v+'"')).join('')+'</div>'+num('swing','Swing in Prozent · 0 bis 40',0,40,song.swing)+'<p class="small">Swing verzögert jeden zweiten Schritt. Bei 0 % spielt das Raster gerade.</p>'+mainBtn('saveTempo','Übernehmen'));break;
  case 'setBpm':$('#bpm').value=i;break;
  case 'saveTempo':{const bpm=readNum('bpm'),swing=readNum('swing');remember();song.bpm=bpm;song.swing=swing;closeSheet();changed();break}
  case 'track':select(sec,i);ZAudio.preview(i);break;
  case 'clip':select(j,i);
    if($('#edit').getBoundingClientRect().bottom>$('#transport').getBoundingClientRect().top)
      $('#edit').scrollIntoView({block:'nearest'});
    break;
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
  case 'pattern':modalView(a,track().name+' · '+part().name,wide('groove','fx','Varianten')+wide('copy','copy','Takt kopieren')+(clipCopy?wide('paste','steps','Kopie hier einsetzen'):'')+wide('shift','arrow','Einen Schritt weiterschieben')+wide('clear','clear','Diese Spur im Teil leeren'));break;
  case 'copy':clipCopy=[part().patterns[tr].slice(),part().pitches[tr].slice()];closeSheet();msg('Takt kopiert');break;
  case 'paste':case 'shift':case 'clear':case 'variant':{
    remember();const s=part();
    if(a==='clear'){s.patterns[tr]=seq();s.pitches[tr]=seq()}
    if(a==='paste'){s.patterns[tr]=clipCopy[0].slice();s.pitches[tr]=tr===3||tr===4?clipCopy[1].slice():seq()}
    if(a==='shift'){for(const k of ['patterns','pitches']){let row=s[k][tr];row.unshift(row.pop())}}
    if(a==='variant'){s.patterns[tr]=variants()[i][1];s.pitches[tr]=seq()}
    closeSheet();changed();if(a==='clear')msg('Spur in diesem Teil geleert · ↶ zum Widerrufen');break}
  case 'groove':modalView(a,'Varianten','<p>Ersetzt den Takt für '+track().name+' in „'+esc(part().name)+'“. Mit ↶ kannst du zurück.</p>'+variants().map(([n,row],k)=>btn('variant',n,'',n+'<span class="grow"></span><span style="font:12px monospace;color:'+colors[tr]+'">'+row.map(v=>v?'▮':'·').join('')+'</span>','wide','data-i="'+k+'"')).join(''));break;
  case 'mix':mixing=!mixing;draw();if(mixing&&$('#mix').getBoundingClientRect().bottom>$('#transport').getBoundingClientRect().top)window.scrollTo(0,document.documentElement.scrollHeight);break;
  case 'pan':pan=!pan;renderMixer();break;
  case 'solo':case 'mute':remember();song.tracks[i][a]=!song.tracks[i][a];changed();break;
  case 'play':if(playing){stop(bridge?start(sec):ZAudio.position())}else{
    ZAudio.play(held);playing=true;
    const sections=song.loop===null?song.sections:[song.sections[song.loop]];
    const audible=sections.some(s=>s.patterns.some((row,k)=>!mute(song.tracks[k])&&song.tracks[k].volume&&row.some(Boolean)));
    if(!audible)msg(sections.some(s=>s.patterns.some(row=>row.some(Boolean)))?'Prüfe Stumm, Solo und Pegel im Mixer.':'Noch keine Schläge. Tippe auf die Zahlen im Raster.');
  }draw();break;
  case 'reset':stop(song.loop===null?0:start(sec));draw();reveal(song.loop??0);break;
  case 'loop':if(bridge)stop();song.loop=song.loop===null?sec:null;if(song.loop!==null)held=start(sec);changed();msg(song.loop===null?'Song läuft in voller Länge':'Loop · '+part().name);break;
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
  case 'new':modalView(a,'Leerer Song','<p>Der aktuelle Entwurf wird ersetzt. Du kannst ihn jetzt als Datei sichern.</p>'+wide('json','save','Aktuelles Projekt sichern')+mainBtn('replace','Leeren Song starten'));break;
  case 'replace':await load({song:emptySong(),sec:0,tr:0});break;
  case 'share':modalView(a,'Exportieren','<p>'+esc(song.name)+' · '+total()+' Takte · '+time(total()*240/song.bpm)+' min</p>'+wide('wav','bass','Ganzer Song als WAV')+wide('json','save','Bearbeitbare Projektdatei')+'<p class="small">Stereo · 44,1 kHz · 16 Bit · bis 4 Minuten. Stumm und Solo gelten auch im Export. Die Schleifenwahl wird ignoriert.</p>');break;
  case 'json':download(new Blob([JSON.stringify({format:'zynora-song-1',song})],{type:'application/json'}),'.zynora.json');break;
  case 'wav':{
    stop();draw();b.disabled=true;b.textContent='Audio wird berechnet …';
    try{let blob=await ZAudio.wav();download(blob,'.wav');closeSheet();msg('WAV erstellt')}finally{b.disabled=false;b.textContent='Ganzer Song als WAV'}break}
  case 'file':case 'sampler':fileOpen(a);break;
  case 'open':await load({song:previous,sec:previous.loop??0,tr:0});break;
  case 'import':{const v=importer.read({pattern:+$('#impPattern').value,bar:+$('#impBar').value});remember();part().patterns=v.patterns;part().pitches=blank();closeSheet();select(sec,0,true);changed(true);msg('Takt übernommen');break}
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
document.addEventListener('input',e=>{const b=e.target;if(!b.matches('[data-track]'))return;
  if(gesture!==b){remember();gesture=b;paintHead()}
  const t=song.tracks[+b.dataset.track];t[pan?'pan':'volume']=+b.value/100;b.nextElementSibling.textContent=level(t);b.setAttribute('aria-valuetext',level(t));sync();clearTimeout(writing);writing=setTimeout(store,140)
});
document.addEventListener('change',e=>{if(e.target.matches('[data-track]')){gesture=null;store();transport()}});
document.addEventListener('keydown',e=>{if(e.defaultPrevented||sheet.open||e.target.matches('input,textarea,select')||e.target.closest('dialog'))return;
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
document.addEventListener('DOMContentLoaded',async()=>{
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
