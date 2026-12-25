'use strict';
const $=q=>document.querySelector(q), $$=q=>Array.from(document.querySelectorAll(q));
const paths={
undo:'M8 5 3 10l5 5M3 10h11a6 6 0 0 1 0 12h-2',redo:'M16 5l5 5-5 5m5-5H10a6 6 0 0 0 0 12h2',
share:'M12 16V3m-5 5 5-5 5 5M4 13v6q0 2 2 2h12q2 0 2-2v-6',
help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 5 2l-2 2v1m0 3v.2',
down:'M5 9l7 7 7-7',tempo:'M3 20 9 4h6l6 16zM12 16l7-10M9 16h6',
add:'M12 4v16M4 12h16',copy:'M9 9h12v12H9zM5 15H3V3h12v2',
kick:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
snare:'M3 9c0-4 18-4 18 0v8c-1 4-17 4-18 0zM3 9c1 4 17 4 18 0M7 11v8m10-8v8M10 8l7-6',
hat:'M12 3v18M4 10Q12 4 20 10ZM3 14h18M8 21h8',
bass:'M2 12h3l2-7 4 15 3-17 3 13 2-4h3',
lead:'M3 18V6h6v12h6V6h6v12',
fx:'M10 4l2 7 7 2-7 2-2 7-2-7-7-2 7-2zM19 2v6m-3-3h6',
sound:'M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8m3-11q7 7 0 14',
dots:'M5 12h.2M12 12h.2M19 12h.2',accent:'M4 14l8-8 8 8m-16 5 8-8 8 8',
note:'M9 17V5l12-3v14M9 17a3.5 3 0 1 1-7 0 3.5 3 0 0 1 7 0m12-1a3.5 3 0 1 1-7 0 3.5 3 0 0 1 7 0',
prev:'M5 5v14M19 5 8 12l11 7z',play:'M6 4Q6 2 8 3l13 8q2 1 0 2L8 21Q6 22 6 20z',pause:'M6 4h4v16H6zM14 4h4v16h-4z',
loop:'M18 2l4 4-4 4M2 11v-1q0-4 4-4h16M6 22l-4-4 4-4m16-1v1q0 4-4 4H2',
mix:'M5 3v11m0 4v3M2 14h6v4H2zM12 3v3m0 4v11M9 6h6v4H9zM19 3v8m0 4v6m-3-10h6v4h-6z',
steps:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
x:'M5 5l14 14M19 5 5 19',save:'M4 3h12l5 5v13H3V3zM7 3v6h9V3M7 21v-8h10v8',
folder:'M2 19V5h7l3 3h10v11z',arrow:'M3 12h18M15 6l6 6-6 6',
transition:'M2 6h5l10 12h5m-4-4 4 4-4 4M2 18h5l2-3m6-6 2-3h5m-4-4 4 4-4 4',
trash:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3m-5 4v6m4-6v6',clear:'M2 12l7-8h13v16H9zM11 9l6 6m0-6-6 6',
};
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'), icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="'+(['play','pause'].includes(k)?'currentColor':'none')+'" stroke="currentColor" stroke-width="'+(k==='dots'?3.5:1.75)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>';
function btn(a,label,k='',txt='',cl='',attr=''){return '<button data-a="'+a+'" aria-label="'+esc(label)+'" title="'+esc(label)+'" class="'+cl+'" '+attr+'>'+(k?icon(k):'')+txt+'</button>'}
const names=['Kick','Snare','Hi-Hat','Bass','Lead','FX'].map((fallback,i)=>
  window.ZLibrary?.find(x=>x.default===i)?.name||fallback);
Object.assign(paths,{
  plusLens:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6M7 10h6m-3-3v6',
  minusLens:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6M7 10h6',
  piano:'M3 4h18v16H3zM9 4v16M15 4v16M8 4h2v9H8zM14 4h2v9h-2Z',
  rack:'M3 5h4v5H3zM11 5h10v5H11zM3 14h10v5H3zM17 14h4v5h-4z',
  expand:'M9 4H4v5M15 4h5v5M4 15v5h5m6 0h5v-5',
  shrink:'M4 9h5V4m6 0v5h5M9 20v-5H4m16 0h-5v5',
  mic:'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4m-3 0h6',
  cut:'M9 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0m0 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0M8 9l13 11M8 15 21 4',
  click:'M2 20 9 4h4l2 5m2 5 2 6H2zm9-4 9-12M6 16h6',
  tracks:'M3 5h18M3 12h18M3 19h18M7 3v4m9 3v4m-5 3v4'
});
const colors=['#bca1ff','#ff856e','#ffc65d','#4bd9b0','#69b9ff','#ff77ac','#92db70','#e9a874','#78dedf','#e49aff','#e9df74','#829aff'];
const roles=['kick','snare','hat','bass','lead','fx'];
const roleIndex=t=>roles.indexOf(t.sound);
const tonalTrack=t=>t.sound==='bass'||t.sound==='lead';
const sampleTitle=t=>t.sampleName||names[roleIndex(t)];
const keys=['Fis','Gis','A','H','Cis','D','E','Fis ↑'],notes=[0,2,3,5,7,8,10,12];
const clone=x=>structuredClone(x),z=x=>String(x).padStart(2,'0'), seq=()=>Array(16).fill(0),blank=(n=song.tracks.length)=>Array.from({length:n},seq);
function pitchLabel(t,n){
  if(t.sample||!tonalTrack(t))return (n>0?'+':'')+n;
  return ['Fis','G','Gis','A','Ais','H','C','Cis','D','Dis','E','F'][(n+12)%12]+(n<0?' ↓':n===12?' ↑':'');
}
function emptySong(){
  const {tracks}=ZAudio.demo();
  return {name:'Neuer Song',bpm:175,swing:0,loop:null,tracks,
    sections:[{name:'Teil 1',bars:4,patterns:blank(tracks.length),pitches:blank(tracks.length)}]};
}
var song=emptySong();
let sec=0,tr=0,accent=false,melody=false,pitch=0,mixing=false,pan=false,playing=false,bridge=false,held=0,undo=[],redo=[],clipCopy=null;
const part=()=>song.sections[sec],track=()=>song.tracks[tr],start=i=>song.sections.slice(0,i).reduce((a,p)=>a+p.bars,0),total=()=>start(song.sections.length),idx=b=>Math.max(0,song.sections.findIndex((s,i)=>b<start(i+1))),mute=t=>t.mute||(!t.solo&&song.tracks.some(s=>s.solo)),time=v=>Math.floor(v/60)+':'+z(Math.floor(v%60));
let notice;
function msg(t){clearTimeout(notice);$('#msg').textContent=t;notice=setTimeout(()=>$('#msg').textContent='',2900)}
let view='steps',focused=false,clickOn=false;
const consoleWide=matchMedia('(min-width:1000px) and (min-height:631px)');
function paintHead(){
  for(const b of $$('#app > header button[data-a]')){
    if(!paths[b.dataset.a])continue;
    if(!b.childElementCount)b.innerHTML=icon(b.dataset.a);
    b.title=b.getAttribute('aria-label');
  }
  $('[data-a=undo]').disabled=!undo.length;$('[data-a=redo]').disabled=!redo.length;
  $('#heading').innerHTML=btn('project',song.name+' · Projektmenü','','<span class="ell">'+esc(song.name)+'</span>'+icon('down'),'title')+
    '<div class="magnify">'+btn('zoomOut','Zeitleiste verkleinern','minusLens')+btn('zoomIn','Zeitleiste vergrößern','plusLens')+'</div>'+
    btn('tempo',song.bpm+' BPM · Tempo und Swing','tempo',song.bpm+' <small>BPM</small>','tempo');
}
function renderRoll(focus=false){
  const n=part().bars;
  $('#tools').innerHTML=btn('section','Abschnitt bearbeiten','','<span class="ell">'+esc(part().name)+'</span><small>'+n+' Takt'+(n===1?'':'e')+'</small>'+icon('down'),'info')+
    btn('bridge','Übergang zum nächsten Teil hören','transition','',bridge?'active':'',song.sections.length<2?'disabled':'')+
    btn('split','Abschnitt teilen','cut','','',n<2?'disabled':'')+
    btn('duplicate','Abschnitt duplizieren','copy')+
    btn('add','Abschnitt hinzufügen','add','<span>Teil</span>','plus');
  ZTimeline.render(focus);
}
function reveal(j){ZTimeline.reveal(j)}
function renderViews(){
  $('#app').classList.toggle('focused',focused);
  $('.desk').classList.toggle('mixing',mixing);
  const items=[['steps','Steps','rack'],['rack','Rack','tracks'],['piano','Piano Roll','piano'],['pads','Pads','steps'],['mix','Mixer','mix']];
  $('#views').innerHTML=items.map(([a,label,k])=>{
    const chosen=a===(mixing?'mix':view);
    return btn(a,label,k,label,chosen?'is-view':'','aria-pressed="'+chosen+'"');
  }).join('')+btn('focus',focused?'Zeitleiste einblenden':'Editor vergrößern',focused?'shrink':'expand','','focusEdit','aria-pressed="'+focused+'"');
}
function renderEditor(){
  const t=track(),s=part(),host=$('#edit');
  host.style.setProperty('--c',colors[tr]);
  host.dataset.mode=view;
  if(view==='rack'){ZRack.render(host);return}
  if(view==='pads'){ZPads.render(host);return}
  host.innerHTML='<div class="panelHead">'+btn('preview',sampleTitle(t)+' vorhören','sound','','audition')+
    btn('sound',sampleTitle(t)+' · Sound wechseln','','<b><span class="ell">'+esc(sampleTitle(t))+'</span>'+icon('down')+'</b><small>'+esc(t.name)+' · '+esc(s.name)+'</small>','voice')+
    btn('mic','Eigenes Sample aufnehmen','mic')+btn('sound','Soundbibliothek öffnen','musiclib','','openBank')+
    btn('pattern','Spur und Rhythmus bearbeiten','dots')+'</div>';
  if(view==='piano'){
    const roll=document.createElement('div');roll.className='rollEditor';host.append(roll);ZPiano.render(roll);return;
  }
  const canPitch=tonalTrack(t);
  const cells=s.patterns[tr].map((p,i)=>{
    const note=p&&(canPitch||s.pitches[tr][i])?pitchLabel(t,s.pitches[tr][i]):'';
    return btn('step',t.name+' · Schritt '+(i+1)+(p===2?' · Akzent':'')+(note?' · '+note:''),'',note||z(i+1),'step '+(p?'on ':'')+(p===2?'hot':''),'data-i="'+i+'" aria-pressed="'+!!p+'"');
  }).join('');
  host.insertAdjacentHTML('beforeend','<div class="stepgrid">'+cells+'</div><div class="controls">'+
    btn('accent','Akzente bearbeiten','accent','Akzent',accent?'active':'','aria-pressed="'+accent+'"')+
    (canPitch?btn('pitch','Note wählen','note',melody?pitchLabel(t,pitch):'Noten',melody?'active':'','aria-pressed="'+melody+'"'):btn('groove','Varianten ausprobieren','fx','Varianten'))+
    '<span class="grow"></span>'+btn('clear','Spur in diesem Teil leeren','clear')+'</div>');
}
function renderMixer(){ZConsole.render($('#mix'))}

function overview(){
  // Sum the visible hits per subdivision. The width corresponds to real time.
  let d='',x=0;
  for(const s of song.sections){
    for(let b=0;b<s.bars;b++)for(let i=0;i<16;i++){
      const v=s.patterns.reduce((sum,row,k)=>sum+(mute(song.tracks[k])?0:row[i]*song.tracks[k].volume),0);
      const h=Math.min(13,1+v*2.7);
      d+='M'+(x+.5)+' '+(14-h).toFixed(2)+'v'+(h*2).toFixed(2);x++;
    }
  }
  const lines=song.sections.map((s,i)=>'<i style="left:'+(start(i)*100/total())+'%"></i>').join('');
  return '<button data-a="scrub" class="overview" aria-label="Songposition wählen"><svg viewBox="0 0 '+x+' 28" preserveAspectRatio="none"><path d="'+d+'" stroke="currentColor" stroke-width=".79" /></svg>'+lines+'<b id="progress"></b></button>';
}
let paintFrame=0;
function transport(){
  const armed=ZPads.armed();
  $('#transport').innerHTML=btn('seek','Takt wählen','','<span id="time"></span><small id="bar"></small>','time')+
    overview()+'<div class="deck">'+
    btn('reset',song.loop===null?'Stopp und zurück zum Anfang':'Stopp und zurück zum Loop-Anfang','prev')+
    btn('play',playing?'Pause':'Abspielen',playing?'pause':'play','','play')+
    btn('record',armed?'Pad-Aufnahme beenden':'Pads live einspielen','','<i></i>','rec'+(armed?' recording':''),'aria-pressed="'+armed+'"')+
    '</div><div class="switches">'+btn('loop','Aktuellen Teil wiederholen','loop','',song.loop!=null?'active':'','aria-pressed="'+(song.loop!=null)+'"')+
    btn('metronome','Metronom','click','',clickOn?'active':'','aria-pressed="'+clickOn+'"')+'</div>';
  update();
  if(playing&&!paintFrame)paintFrame=requestAnimationFrame(raf);
}
function update(){
  let b=playing?ZAudio.position():held;
  if(bridge)b=b<1?start(sec+1)-1+b:(start(sec+1)%total())+b-1;
  const j=idx(b),i=Math.floor((b%1)*16),step=playing&&j===sec?i:-1;
  const clock=$('#time'),meter=$('#bar'),marker=$('#progress');if(!clock)return;
  const stamp=time(b*240/song.bpm),count='Takt '+z(1+Math.floor(b))+' / '+total();
  if(clock.textContent!==stamp)clock.textContent=stamp;
  if(meter.textContent!==count)meter.textContent=count;
  marker.style.transform='translateX('+(b/total()*marker.parentElement.clientWidth)+'px)';
  ZTimeline.update(b,playing);
  if(!mixing){
    if(view==='piano')ZPiano.update(step);
    else if(view==='pads')ZPads.update(step);
    else if(view==='rack')ZRack.update(step);
    else{
      const current=step>=0?$('.stepgrid')?.children[step]:null;
      const last=$('.step.now');if(last!==current){last?.classList.remove('now');current?.classList.add('now')}
    }
  }
  if(mixing||consoleWide.matches)ZConsole.update();
}
function draw(focus=false){
  renderViews();paintHead();renderRoll(focus);renderEditor();renderMixer();transport();
}
window.addEventListener('resize',()=>{
  if(!$('#roll'))return;
  if(consoleWide.matches&&mixing){mixing=false;draw(true)}
  else{ZTimeline.resize();reveal(sec);update()}
});
function raf(){
  paintFrame=0;
  if(!playing)return;
  update();
  paintFrame=requestAnimationFrame(raf);
}
