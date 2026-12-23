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
const colors=['#bea1ff','#ff997e','#ffd171','#60ddbd','#83bfff','#ff89bc'],keys=['Fis','Gis','A','H','Cis','D','E','Fis ↑'],notes=[0,2,3,5,7,8,10,12];
const clone=x=>structuredClone(x),z=x=>String(x).padStart(2,'0'), seq=()=>Array(16).fill(0),blank=()=>Array.from({length:6},seq);
function emptySong(){
  const {tracks}=ZAudio.demo();
  return {name:'Neuer Song',bpm:175,swing:0,loop:null,tracks,
    sections:[{name:'Teil 1',bars:4,patterns:blank(),pitches:blank()}]};
}
var song=emptySong();
let sec=0,tr=0,accent=false,melody=false,pitch=0,mixing=false,pan=false,playing=false,bridge=false,held=0,undo=[],redo=[],clipCopy=null;
const part=()=>song.sections[sec],track=()=>song.tracks[tr],start=i=>song.sections.slice(0,i).reduce((a,p)=>a+p.bars,0),total=()=>start(song.sections.length),idx=b=>Math.max(0,song.sections.findIndex((s,i)=>b<start(i+1))),mute=t=>t.mute||(!t.solo&&song.tracks.some(s=>s.solo)),time=v=>Math.floor(v/60)+':'+z(Math.floor(v%60));
let notice;
function msg(t){clearTimeout(notice);$('#msg').textContent=t;notice=setTimeout(()=>$('#msg').textContent='',2900)}
function paintHead(){
  for(let b of $$('#app > header button[data-a]')){if(!paths[b.dataset.a])continue;if(!b.childElementCount)b.innerHTML=icon(b.dataset.a);b.title=b.ariaLabel}
  $('[data-a=undo]').disabled=!undo.length;$('[data-a=redo]').disabled=!redo.length;
  $('#heading').innerHTML=btn('project',song.name+' · Projektmenü','','<span class="ell">'+esc(song.name)+'</span>'+icon('down'),'title')+btn('tempo',song.bpm+' BPM · Tempo und Swing','tempo',song.bpm+' <small>BPM</small>','tempo');
}
function viz(s,i){
  const a=s.patterns[i],h=s.pitches[i];
  let d='';
  for(let j=0;j<16;j++)if(a[j]){
    const x=6+j*6,ht=a[j]===2?14:10;
    if(i===3||i===4)d+='M'+x+' '+(28-h[j]*1.6)+'h7v4h-7z';
    else for(let b=0;b<(i===0?5:i===2?2:4);b++){
      const n=(ht*(1-b*.18)*(i===2?.62:1))|0;
      d+='M'+(x+b*2)+' '+(20-n)+'h1.53v'+(n*2)+'h-1.53z';
    }
  }
  return d?'<svg viewBox="0 0 108 40" preserveAspectRatio="none" fill="currentColor"><path d="'+d+'"/></svg>':'';
}
function renderRoll(focus=false){
  const before=$('#roll')?.scrollLeft||0;
  let labels='<div class="ruler">Spuren</div>';
  for(const [i,t] of song.tracks.entries())labels+=btn('track',t.name+' wählen',t.sound,t.name,'track '+(tr===i?'sel ':'')+(mute(t)?'off':''),'data-i="'+i+'" aria-pressed="'+(tr===i)+'" style="--c:'+colors[i]+'"');
  let grid=song.sections.map((s,j)=>{
    let head=btn('part',s.name+' ab Takt '+(start(j)+1),'','<span class="ell">'+esc(s.name)+'</span>','part '+(j===sec?'sel':''),'data-j="'+j+'"');
    return '<div class="column '+(sec===j?'chosen':'')+'">'+head+song.tracks.map((t,i)=>{
      const v=viz(s,i),active=tr===i&&j===sec;
      const hint=!v&&active&&song.sections.length===1
        ?'<span aria-hidden="true" class="clipHint">'+icon('steps')+'Schritte im Raster setzen</span>':'';
      return btn('clip',s.name+' · '+t.name+(v?'':' · leer')+(hint?' · Schritte im Raster setzen':''),'',v||hint,'clip '+(v?'filled ':'')+(tr===i&&j===sec?'sel ':'')+(mute(t)?'off':''),'style="--c:'+colors[i]+'" data-i="'+i+'" data-j="'+j+'" aria-pressed="'+(sec===j&&tr===i)+'"')
    }).join('')+'</div>';
  }).join('');
  $('#arr').innerHTML='<div class="labels">'+labels+'</div><div id="roll"><div class="matrix">'+grid+'<i id="needle" hidden></i></div></div>';
  resizeRoll();$('#roll').scrollLeft=before;if(focus)reveal(sec);
  $('#tools').innerHTML=btn('section','Abschnitt bearbeiten','','<span class="ell">'+esc(part().name)+'</span><small>'+part().bars+' Takt'+(part().bars===1?'':'e')+'</small>'+icon('down'),'info')+btn('bridge','Übergang hören','transition','',bridge?'active':'')+btn('duplicate','Abschnitt duplizieren','copy')+btn('add','Abschnitt hinzufügen','add','','plus');
}
function resizeRoll(){
  const w=$('#roll').clientWidth,n=song.sections.length;
  const cw=Math.max(w/Math.max(1,Math.min(n,7)),w>500?104:w>=270?54:51);
  $('.matrix').style.width=cw*n+'px';for(let c of $$('.column'))c.style.width=cw+'px';
}
function reveal(j){const box=$('#roll'),col=$$('.column')[j];if(!col)return;
  if(col.offsetLeft<box.scrollLeft)box.scrollLeft=col.offsetLeft;
  if(col.offsetLeft+col.offsetWidth>box.scrollLeft+box.clientWidth)box.scrollLeft=col.offsetLeft+col.offsetWidth-box.clientWidth;
}
function renderEditor(){
  const t=track(),s=part(),tonal=tr===3||tr===4;
  $('#edit').style.setProperty('--c',colors[tr]);
  $('#edit').innerHTML='<div class="panelHead">'+btn('preview',(t.sampleName||names[tr])+' vorhören','sound','','audition')+btn('sound',(t.sampleName||names[tr])+' · Sound wechseln','','<b><span class="ell">'+esc(t.sampleName||names[tr])+'</span>'+icon('down')+'</b><small>'+esc(s.name)+' · 16 Schritte</small>','voice')+btn('sound','Soundbibliothek öffnen','musiclib','','openBank')+btn('pattern','Rhythmus bearbeiten','dots')+'</div><div class="stepgrid">'+s.patterns[tr].map((p,i)=>{
    const note=t.sample?'+'+s.pitches[tr][i]:keys[notes.indexOf(s.pitches[tr][i])];
    return btn('step',t.name+' · Schritt '+(i+1)+(p===2?' · Akzent':'')+(tonal&&p?' · '+note:''),'',tonal&&p?note:z(i+1),'step '+(p?'on ':'')+(p===2?'hot':''),'data-i="'+i+'" aria-pressed="'+!!p+'"');
  }).join('')+'</div><div class="controls">'+btn('accent','Akzente bearbeiten','accent','Akzent',accent?'active':'','aria-pressed="'+accent+'"')+(tonal?btn('pitch','Note wählen','note',melody?(t.sample?'+'+pitch:keys[notes.indexOf(pitch)]):'Noten',melody?'active':'','aria-pressed="'+melody+'"'):btn('groove','Varianten ausprobieren','fx','Varianten'))+'<span class="grow"></span>'+btn('clear','Spur in diesem Teil leeren','clear')+'</div>';
}
function renderMixer(){
  $('#mix').innerHTML='<div class="row"><h3 class="grow">Mixer</h3>'+btn('pan','Mixeransicht wechseln','mix',pan?'Panorama':'Pegel','active')+'</div>'+song.tracks.map((t,i)=>'<div class="mixer" style="--c:'+colors[i]+'"><b>'+t.name+'</b><input type="range" min="'+(pan?-100:0)+'" max="100" step="1" value="'+Math.round((pan?t.pan:t.volume)*100)+'" data-track="'+i+'" aria-valuetext="'+level(t)+'" aria-label="'+t.name+' '+(pan?'Panorama':'Pegel')+'"><small>'+level(t)+'</small>'+['mute','solo'].map((a,j)=>btn(a,t.name+(j?' solo':' stumm'),'',j?'S':'M',t[a]?'active':'','data-i="'+i+'" aria-pressed="'+t[a]+'"')).join('')+'</div>').join('');
}
function level(t){return pan?(t.pan?(t.pan<0?'L':'R')+Math.round(Math.abs(t.pan)*100):'Mitte'):Math.round(t.volume*100)+'%'}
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
  $('#transport').innerHTML=overview()+btn('seek','Takt wählen','','<span id="time"></span><small id="bar"></small>','time')+btn('reset',song.loop===null?'Stopp und zurück zum Anfang':'Stopp und zurück zum Loop-Anfang','prev')+btn('play',playing?'Pause':'Abspielen',playing?'pause':'play','','play')+btn('loop','Aktuellen Teil wiederholen','loop','',song.loop!=null?'active':'','aria-pressed="'+(song.loop!=null)+'"')+btn('mix',mixing?'Schritte':'Mixer',mixing?'steps':'mix',mixing?'Schritte':'Mixer','mode');
  update();
  if(playing&&!paintFrame)paintFrame=requestAnimationFrame(raf);
}
function update(){
  let b=playing?ZAudio.position():held;
  if(bridge)b=b<1?start(sec+1)-1+b:(start(sec+1)%total())+b-1;
  let j=idx(b),i=Math.floor((b%1)*16),col=$$('.column')[j];
  const clock=$('#time'),meter=$('#bar'),n=$('#needle');if(!col||!clock)return;
  const stamp=time(b*240/song.bpm),count='Takt '+z(1+Math.floor(b))+' / '+total();
  if(clock.textContent!==stamp)clock.textContent=stamp;
  if(meter.textContent!==count)meter.textContent=count;
  const position=col.offsetLeft+(b-start(j))/song.sections[j].bars*(col.offsetWidth-2);
  const marker=$('#progress');
  marker.style.transform='translateX('+(b/total()*marker.parentElement.clientWidth)+'px)';
  n.hidden=!playing&&!held;if(!n.hidden)n.style.transform='translateX('+position+'px)';
  let current=playing&&j===sec?$$('.step')[i]:null;
  const last=$('.step.now');if(last!==current){last?.classList.remove('now');current?.classList.add('now')}
}
function draw(focus=false){paintHead();renderRoll(focus);renderEditor();renderMixer();$('.desk').classList.toggle('mixing',mixing);transport()}
window.addEventListener('resize',()=>{if(!$('#roll'))return;resizeRoll();reveal(sec);update()});
function raf(){
  paintFrame=0;
  if(!playing)return;
  update();
  paintFrame=requestAnimationFrame(raf);
}
