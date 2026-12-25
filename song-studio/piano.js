/* One monophonic bar. Edits share the step sequencer's notes, undo and audio. */
(() => {
  'use strict';
  const low = -12, high = 12, size = 16;
  const semitones = ['F♯','G','G♯','A','A♯','H','C','C♯','D','D♯','E','F'];
  const name = n => semitones[(n+12)%12];
  const signed = n => n>0 ? '+'+n : String(n).replace('-','−');
  const pitched = () => !track().sample && ['lead','bass'].includes(track().sound);
  const label = n => (pitched() ? name(n)+' · ' : '') + signed(n) + (Math.abs(n)===1?' Halbton':' Halbtöne');
  const glyphs = {
    draw:'M4 16 16 4q2-2 4 0t0 4L8 20l-5 1zM14 6l4 4',
    boost:'M5 18l7-7 7 7M5 11l7-7 7 7',
    erase:'M3 13 13 3q1-1 2 0l6 6q1 1 0 2l-9 9H8l-5-5q-1-1 0-2zM8 8l8 8m-6 4h11',
    down:'M12 3v17m-7-7 7 7 7-7',
    up:'M12 21V4m-7 7 7-7 7 7',
    zoom:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0m-2 6 6 6M6 10h8m-4-4v8',
    out:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0m-2 6 6 6M6 10h8'
  };
  const svg = key => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="'+glyphs[key]+'"/></svg>';
  const tool = (id,title,caption='') => '<button type="button" data-zp="'+id+'" aria-label="'+title+'" title="'+title+'">'+svg(id)+(caption?'<span>'+caption+'</span>':'')+'</button>';
  const root = document.createElement('div');
  root.className='zpiano';
  const tones = [], cells = [], heads = [];
  let mode='draw', zoom=false, step=-1, cursor, scroll={x:0,y:0};
  let activeTrack, activeSection, stroke, highlighted, flashTimer;
  function build() {
    let grid='<div class="zp-head"><span>1/16</span>';
    for(let i=0;i<size;i++)grid+='<button type="button" tabindex="-1" data-jump="'+i+'" title="Schritt '+(i+1)+' anzeigen">'+(i+1)+'</button>';
    grid+='</div>';
    for(let n=high;n>=low;n--){
      grid+='<div class="zp-line '+(name(n).includes('♯')?'zp-black ':'')+(n===0?'zp-zero':'')+'">'+
        '<button type="button" tabindex="-1" class="zp-key" data-key="'+n+'"></button>';
      for(let i=0;i<size;i++)grid+='<button type="button" class="zp-cell" tabindex="-1" aria-pressed="false" data-step="'+i+'" data-pitch="'+n+'"></button>';
      grid+='</div>';
    }
    root.innerHTML='<div class="zp-screen" role="group" aria-label="Piano Roll · 16 Schritte. Links vorhören, im Raster Noten setzen. Mit Pfeiltasten bewegen, mit Eingabe bearbeiten.">'+
      '<div class="zp-board">'+grid+'<div class="zp-play" aria-hidden="true"><i hidden></i></div></div></div>'+
      '<div class="zp-tools">'+
      '<div role="group" aria-label="Werkzeug">'+tool('draw','Noten setzen oder entfernen','Stift')+tool('boost','Noten betonen','Akzent')+tool('erase','Noten löschen','Radierer')+'</div>'+
      '<div role="group" aria-label="Alle Noten der Spur in diesem Teil verschieben">'+tool('down','Alle Noten einen Halbton tiefer','1')+tool('up','Alle Noten einen Halbton höher','1')+'</div>'+
      tool('zoom','Raster vergrößern')+'</div>';
    root.querySelectorAll('.zp-key').forEach(el=>tones[+el.dataset.key-low]=el);
    root.querySelectorAll('[data-jump]').forEach(el=>heads.push(el));
    root.querySelectorAll('.zp-cell').forEach(el=>(cells[+el.dataset.step]??=[])[+el.dataset.pitch-low]=el);
    cursor=cells[0][-low]; cursor.tabIndex=0;
  }
  build();
  const screen=root.querySelector('.zp-screen'), marker=root.querySelector('.zp-play i');
  const controls=Object.fromEntries(Array.from(root.querySelectorAll('[data-zp]'),b=>[b.dataset.zp,b]));
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  // Keep the last edited key visible when returning from the expanded editor
  // or rotating the phone. Ignore detachments during ordinary UI redraws.
  if('ResizeObserver' in window){
    let height;
    new ResizeObserver(()=>{
      if(!root.isConnected||!screen.clientHeight||height===screen.clientHeight)return;
      height=screen.clientHeight;
      reveal(cursor,true);
    }).observe(screen);
  }
  function focusCell(i,n,focus=false){
    cursor.tabIndex=-1;
    cursor=cells[clamp(i,0,size-1)][clamp(n,low,high)-low];
    cursor.tabIndex=0;
    if(focus)cursor.focus({preventScroll:true});
  }
  function rememberView(){
    if(root.isConnected && screen.clientHeight)scroll={x:screen.scrollLeft,y:screen.scrollTop};
  }
  screen.addEventListener('scroll',rememberView,{passive:true});
  // Sticky keyboard and step numbers occupy part of the scrollable area.
  function reveal(target,center=false){
    if(!screen.clientHeight)return;
    const r=target.getBoundingClientRect(), box=screen.getBoundingClientRect();
    const top=box.top+heads[0].offsetHeight, left=box.left+tones[0].offsetWidth;
    if(center){
      // Start on a whole row, leaving some room for higher notes.
      const visible=Math.floor((screen.clientHeight-heads[0].offsetHeight)/r.height);
      screen.scrollTop=(high-Number(target.dataset.pitch)-Math.floor(visible/2))*r.height;
    }else screen.scrollTop+=Math.min(0,r.top-top)+Math.max(0,r.bottom-box.bottom);
    screen.scrollLeft+=Math.min(0,r.left-left)+Math.max(0,r.right-box.right);
    rememberView();
  }
  function keyboard(){
    const tonal=pitched();
    root.classList.toggle('zp-tonal',tonal);
    tones.forEach((key,k)=>{
      const n=k+low;
      key.innerHTML=(tonal?'<b>'+name(n)+'</b>':'')+'<span>'+signed(n)+'</span>';
      key.setAttribute('aria-label',label(n)+' vorhören');
      key.title=label(n)+' vorhören';
      cells.forEach((row,i)=>row[k].setAttribute('aria-label','Schritt '+(i+1)+' · '+label(n)));
    });
  }
  function paint(i,v,n){
    const head=heads[i],old=cells[i][+head.dataset.note-low];
    if(old){
      old.classList.remove('zp-on','zp-hot');
      old.setAttribute('aria-pressed','false');
      old.removeAttribute('aria-description');
    }
    head.classList.toggle('zp-used',!!v);
    if(!v){delete head.dataset.note;return}
    const cell=cells[i][n-low];
    head.dataset.note=n;
    cell.classList.add('zp-on');
    cell.classList.toggle('zp-hot',v===2);
    cell.setAttribute('aria-pressed','true');
    if(v===2)cell.setAttribute('aria-description','Akzent');
  }
  function setMode(next){
    mode=next;
    for(const id of ['draw','boost','erase'])controls[id].setAttribute('aria-pressed',mode===id);
    root.dataset.mode=mode;
  }
  function render(host){
    const p=part().patterns[tr], h=part().pitches[tr];
    const moved=activeTrack!==tr||activeSection!==sec;
    const focused=root.contains(document.activeElement)?document.activeElement:null;
    stroke=null;
    rememberView();
    if(moved||pitched()!==root.classList.contains('zp-tonal')){
      activeTrack=tr;activeSection=sec;
      if(moved)setMode('draw');
      keyboard();
    }
    for(let i=0;i<size;i++)paint(i,p[i],h[i]);
    const used=h.filter((_,i)=>p[i]);
    controls.up.disabled=!used.length||used.includes(high);
    controls.down.disabled=!used.length||used.includes(low);
    if(root.parentElement!==host)host.append(root);
    screen.scrollTop=scroll.y;screen.scrollLeft=scroll.x;
    if(moved){
      const first=Math.max(0,p.findIndex(Boolean));
      focusCell(first,p[first]?h[first]:0);
      reveal(cursor,true);
    }
    if(focused)focused.focus({preventScroll:true});
  }
  function update(i){
    if(i===step || !root.isConnected)return;
    if(step>=0)heads[step].classList.remove('zp-current');
    step=i;marker.hidden=step<0;
    if(step>=0){
      heads[i].classList.add('zp-current');
      marker.style.transform='translateX('+(100*i)+'%)';
    }
  }
  function audition(n){
    clearTimeout(flashTimer);
    highlighted?.classList.remove('zp-heard');
    highlighted=tones[n-low];
    highlighted.classList.add('zp-heard');
    flashTimer=setTimeout(()=>highlighted.classList.remove('zp-heard'),155);
    try{ZAudio.preview(tr,n)}catch(e){error(e)}
  }
  function transpose(delta){
    const p=part().patterns[tr], h=part().pitches[tr];
    const first=p.findIndex(Boolean);
    if(first<0||h.some((n,i)=>p[i]&&(n+delta>high||n+delta<low)))return;
    remember();
    for(let i=0;i<size;i++)if(p[i])h[i]+=delta;
    const k=+cursor.dataset.step, i=p[k]?k:first;
    focusCell(i,h[i]);
    changed();
    reveal(cursor);
    if(!playing)audition(h[i]);
  }
  function magnify(){
    zoom=!zoom;
    root.classList.toggle('zp-zoom',zoom);
    controls.zoom.innerHTML=svg(zoom?'out':'zoom');
    controls.zoom.title=zoom?'Raster verkleinern':'Raster vergrößern';
    controls.zoom.setAttribute('aria-label',controls.zoom.title);
    reveal(cursor,true);
  }
  // Stage a mouse stroke locally, then commit it as one undoable edit.
  // Touch input uses native two-axis scrolling and individual taps.
  function draft(cell,tool){
    return {p:part().patterns[tr].slice(),h:part().pitches[tr].slice(),tool,cell};
  }
  function place(d,cell,drag=false){
    const {p,h,tool}=d,i=+cell.dataset.step,n=+cell.dataset.pitch;
    const exists=p[i]&&h[i]===n;
    if(tool==='erase'){
      if(!exists)return;
      p[i]=0;
    }else if(tool==='boost'){
      p[i]=!drag&&exists&&p[i]===2 ? 1 : 2;
    }else p[i]=!drag&&exists ? 0 : p[i]||1;
    h[i]=p[i]?n:0;
    paint(i,p[i],h[i]);
    if(p[i]&&!playing)audition(n);
  }
  function commit({p,h}){
    if(p.every((v,i)=>part().patterns[tr][i]===v&&part().pitches[tr][i]===h[i]))return;
    const focused=root.contains(document.activeElement)&&document.activeElement.matches('.zp-cell:focus-visible');
    rememberView();remember();
    part().patterns[tr]=p;
    part().pitches[tr]=h;
    changed();
    if(focused)cursor.focus({preventScroll:true});
  }
  function edit(cell,tool){
    focusCell(+cell.dataset.step,+cell.dataset.pitch);
    const d=draft(cell,tool);
    place(d,cell);commit(d);
  }
  screen.addEventListener('pointerdown',e=>{
    if(loading||!ready||e.pointerType!=='mouse'||e.button!==0||!e.target.matches('.zp-cell'))return;
    stroke={...draft(e.target,e.shiftKey?'boost':mode),id:e.pointerId};
  });
  screen.addEventListener('pointermove',e=>{
    if(stroke?.id!==e.pointerId||!(e.buttons&1))return;
    const cell=document.elementFromPoint(e.clientX,e.clientY);
    if(!cell?.matches('.zp-cell')||cell===stroke.cell)return;
    if(!stroke.drag){
      screen.setPointerCapture(e.pointerId);
      stroke.drag=true;
      place(stroke,stroke.cell,true);
    }
    stroke.cell=cell;
    focusCell(+cell.dataset.step,+cell.dataset.pitch);
    place(stroke,cell,true);
  });
  screen.addEventListener('pointerup',e=>{
    if(stroke?.id!==e.pointerId)return;
    const d=stroke;stroke=null;
    if(d.drag)commit(d);
  });
  function cancel(){
    if(stroke?.drag)render(root.parentElement);
    stroke=null;
  }
  screen.addEventListener('pointercancel',cancel);
  screen.addEventListener('lostpointercapture',cancel);
  screen.addEventListener('pointerleave',()=>{if(!stroke?.drag)stroke=null});
  root.addEventListener('click',e=>{
    if(!ready||loading)return;
    const b=e.target.closest('button');
    if(!b)return;
    if(b.dataset.step!=null)return edit(b,e.shiftKey?'boost':mode);
    if(b.dataset.key!=null)return audition(+b.dataset.key);
    if(b.dataset.jump!=null){
      const i=+b.dataset.jump;
      focusCell(i,part().patterns[tr][i]?part().pitches[tr][i]:0);
      reveal(cursor,true);return;
    }
    const a=b.dataset.zp;
    if(a==='up'||a==='down')return transpose(a==='up'?1:-1);
    if(a==='zoom')return magnify();
    if(a)setMode(a);
  });
  screen.addEventListener('keydown',e=>{
    const b=e.target;
    if(!ready||loading||!b.matches('.zp-cell')||e.ctrlKey||e.metaKey||e.altKey)return;
    let i=+b.dataset.step,n=+b.dataset.pitch;
    switch(e.key){
      case 'ArrowLeft':i--;break;
      case 'ArrowRight':i++;break;
      case 'ArrowDown':n--;break;
      case 'ArrowUp':n++;break;
      case 'Home':i=0;break;
      case 'End':i=size-1;break;
      case 'Backspace':case 'Delete':e.preventDefault();edit(b,'erase');return;
      case ' ':case 'Enter':e.preventDefault();if(!e.repeat)edit(b,e.shiftKey?'boost':mode);return;
      default:return;
    }
    e.preventDefault();focusCell(i,n,true);reveal(cursor);
  });
  window.ZPiano=Object.freeze({render,update});
})();
