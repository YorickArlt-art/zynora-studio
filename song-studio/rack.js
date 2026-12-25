/* All lanes of the current bar. Uses the same pattern data as Steps and Piano Roll. */
window.ZRack=(()=>{
  'use strict';
  const root=document.createElement('div');
  root.className='zr';
  const count=16;
  let compact=false,boost=false,screen,rows,head,now=-1,stroke;
  let left=0,top=0,selected=-1,previousPart=-1,tabStep=0;
  const selector=(i,k)=>'.zr-pad[data-lane="'+i+'"][data-col="'+k+'"]';
  function rememberView(){
    if(screen?.isConnected&&screen.clientHeight){left=screen.scrollLeft;top=screen.scrollTop}
  }
  function show(button){
    if(!screen.clientHeight)return;
    const r=button.getBoundingClientRect(),box=screen.getBoundingClientRect();
    const x=box.left+head.firstElementChild.offsetWidth,y=box.top+head.offsetHeight;
    screen.scrollLeft+=Math.min(0,r.left-x)+Math.max(0,r.right-box.left-screen.clientWidth);
    screen.scrollTop+=Math.min(0,r.top-y)+Math.max(0,r.bottom-box.top-screen.clientHeight);
    rememberView();
  }
  function label(i,k,v){
    return song.tracks[i].name+' · Schritt '+(k+1)+(v===2?' · Akzent':'')+
      (v&&part().pitches[i][k]?' · '+pitchLabel(song.tracks[i],part().pitches[i][k]):'');
  }
  function line(t,i){
    const audible=!mute(t)&&t.volume>0;
    const preview=t.name+' auswählen und vorhören'+(audible?'':' · stumm');
    return '<div class="zr-line'+(i===tr?' zr-chosen':'')+(audible?'':' zr-muted')+'" style="--lane-color:'+colors[i]+'">'+
      '<button class="zr-label" data-listen="'+i+'" title="'+esc(preview)+'" aria-label="'+esc(preview)+'" aria-pressed="'+(i===tr)+'">'+
      icon('sound')+'<span class="ell">'+esc(t.name)+'</span></button>'+
      part().patterns[i].map((v,k)=>
        '<button class="zr-pad" data-lane="'+i+'" data-col="'+k+'" data-hit="'+v+'" aria-pressed="'+!!v+'" '+
        'tabindex="'+(i===tr&&k===tabStep?0:-1)+'" aria-label="'+esc(label(i,k,v))+'"></button>').join('')+'</div>';
  }
  function render(host){
    rememberView();stroke=null;
    const switched=selected!==tr||previousPart!==sec;
    selected=tr;previousPart=sec;
    root.classList.toggle('zr-compact',compact);
    root.innerHTML='<div class="zr-screen" role="group" aria-label="Alle Spuren · '+esc(part().name)+'">'+
      '<div class="zr-matrix" style="--lanes:'+song.tracks.length+'">'+
      '<div class="zr-head"><button class="zr-fit" aria-pressed="'+compact+'" aria-label="Alle 16 Schritte einpassen" title="Alle 16 Schritte einpassen">'+
      icon(compact?'expand':'shrink')+(compact?'Groß':'Alle 16')+'</button>'+
      Array.from({length:count},(_,i)=>'<span aria-hidden="true">'+(i+1)+'</span>').join('')+'</div>'+
      song.tracks.map(line).join('')+'</div></div>'+
      '<div class="zr-tools">'+
      btn('sound',track().name+' · Sound wechseln','musiclib','<span class="ell">'+esc(sampleTitle(track()))+'</span>'+icon('down'),'zr-voice')+
      '<button class="zr-boost" aria-pressed="'+boost+'" title="Akzente bearbeiten" aria-label="Akzente bearbeiten">'+icon('accent')+'<span>Akzent</span></button>'+
      btn('groove',track().name+' · Rhythmus füllen','steps','<span>Füllen</span>')+
      btn('clear',track().name+' in diesem Teil leeren','clear','','zr-clear',part().patterns[tr].some(Boolean)?'':'disabled')+'</div>';
    if(root.parentElement!==host)host.replaceChildren(root);
    screen=root.querySelector('.zr-screen');
    rows=root.querySelectorAll('.zr-line');head=root.querySelector('.zr-head');
    screen.scrollTop=top;screen.scrollLeft=left;
    screen.addEventListener('scroll',rememberView,{passive:true});
    if(switched&&screen.clientHeight){
      const row=rows[tr].getBoundingClientRect(),r=screen.getBoundingClientRect();
      screen.scrollTop+=Math.min(0,row.top-r.top-head.offsetHeight)+Math.max(0,row.bottom-r.top-screen.clientHeight);
      rememberView();
    }
    now=-1;
  }
  function update(i){
    if(now===i||!root.isConnected)return;
    for(const row of [head,...rows]){
      if(now>=0)row.children[now+1].classList.remove('zr-now');
      if(i>=0)row.children[i+1].classList.add('zr-now');
    }
    now=i;
  }
  function audition(i,n){
    const t=song.tracks[i];
    if(mute(t)||!t.volume){msg('„'+t.name+'“ ist im Mixer stumm.');return}
    try{ZAudio.preview(i,n)}catch(e){error(e)}
  }
  function begin(button,accent,erase=false){
    const i=+button.dataset.lane,k=+button.dataset.col;
    const value=part().patterns[i][k];
    return {i,k,hits:new Map(),target:erase?0:accent?(value===2?1:2):value?0:1,accent};
  }
  function stage(d,i,k){
    const key=count*i+k;
    if(d.hits.has(key))return;
    const v=part().patterns[i][k];
    if(v===d.target||(!d.accent&&v&&d.target))return;
    d.hits.set(key,{i,k});
    rows[i].children[k+1].dataset.hit=d.target;
    if(!playing&&d.target)audition(i,part().pitches[i][k]);
  }
  function commit(d,focus=false){
    if(!d.hits.size)return;
    rememberView();remember();
    for(const {i,k} of d.hits.values()){
      part().patterns[i][k]=d.target;
      if(!d.target)part().pitches[i][k]=0;
    }
    tr=d.i;tabStep=d.k;
    changed();
    if(focus)root.querySelector(selector(tr,tabStep)).focus({preventScroll:true});
  }
  function tap(button,accent,erase=false){
    const d=begin(button,accent,erase);
    stage(d,d.i,d.k);
    commit(d,button.matches(':focus-visible'));
  }
  root.addEventListener('click',e=>{
    if(!ready||loading||sheet.open)return;
    const b=e.target.closest('button');
    if(!b||b.dataset.a)return;
    if(b.classList.contains('zr-pad'))return tap(b,boost||e.shiftKey);
    if(b.classList.contains('zr-label')){
      const i=+b.dataset.listen;
      if(i!==tr)select(sec,i);
      audition(i,0);
    }else if(b.classList.contains('zr-boost')){
      boost=!boost;b.setAttribute('aria-pressed',boost);
    }else if(b.classList.contains('zr-fit')){
      const step=now;
      compact=!compact;
      render(root.parentElement);update(step);
      show(root.querySelector(selector(tr,tabStep)));
      if(!e.detail)root.querySelector('.zr-fit').focus({preventScroll:true});
    }
  });
  // Touch gestures scroll natively on both axes. With a mouse, interpolate
  // skipped columns and apply the entire painted region in a single undo.
  root.addEventListener('pointerdown',e=>{
    if(!ready||loading||e.pointerType!=='mouse'||e.button!==0||!e.target.matches('.zr-pad'))return;
    stroke={...begin(e.target,boost||e.shiftKey),id:e.pointerId};
  });
  root.addEventListener('pointermove',e=>{
    if(stroke?.id!==e.pointerId||!(e.buttons&1))return;
    const b=document.elementFromPoint(e.clientX,e.clientY);
    if(!b?.matches('.zr-pad'))return;
    const i=+b.dataset.lane,k=+b.dataset.col;
    if(i===stroke.i&&k===stroke.k)return;
    if(!stroke.hits.size)root.setPointerCapture(e.pointerId);
    const di=i-stroke.i,dk=k-stroke.k,n=Math.max(Math.abs(di),Math.abs(dk));
    for(let s=0;s<=n;s++)stage(stroke,Math.round(stroke.i+di*s/n),Math.round(stroke.k+dk*s/n));
    stroke.i=i;stroke.k=k;
  });
  function finish(e){
    if(stroke?.id!==e.pointerId)return;
    const d=stroke;stroke=null;
    if(d.hits.size)commit(d);
  }
  root.addEventListener('pointerup',finish);
  root.addEventListener('lostpointercapture',finish);
  root.addEventListener('pointercancel',finish);
  root.addEventListener('pointerleave',()=>{if(!stroke?.hits.size)stroke=null});
  root.addEventListener('keydown',e=>{
    if(!ready||loading||!e.target.matches('.zr-pad')||e.ctrlKey||e.metaKey||e.altKey)return;
    const b=e.target;
    let i=+b.dataset.lane,k=+b.dataset.col;
    switch(e.key){
      case 'ArrowUp':i--;break;
      case 'ArrowDown':i++;break;
      case 'ArrowLeft':k--;break;
      case 'ArrowRight':k++;break;
      case 'Home':k=0;break;
      case 'End':k=count-1;break;
      case 'Backspace':case 'Delete':e.preventDefault();tap(b,false,true);return;
      case ' ':case 'Enter':e.preventDefault();if(!e.repeat)tap(b,boost||e.shiftKey);return;
      default:return;
    }
    e.preventDefault();
    const next=root.querySelector(selector(i,k));
    if(next){
      b.tabIndex=-1;next.tabIndex=0;
      next.focus({preventScroll:true});show(next);
    }
  });
  return Object.freeze({render,update});
})();
