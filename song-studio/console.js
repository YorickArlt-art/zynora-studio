/* The mixer is one edit surface for both playback and offline rendering.
   Channels share the Song Studio draft and undo stack with the sequencer. */
(() => {
  'use strict';
  let host, editing=-1, scroll=0, moving, meters=[], actual, displayed;
  let stacked=false, selected=-1, reveal=false;
  const rackLane=()=>editing<0?tr:editing;
  const roomy=el=>el.clientHeight>=510;
  const sizeObserver='ResizeObserver' in window&&new ResizeObserver(()=>{
    if(host&&roomy(host)!==stacked)render(host);
  });
  let latest=0, previewFrame=0;
  const color=i=>colors[i%colors.length];
  const fxValue=(t,key)=>t[key]??(key==='cutoff'?20000:key==='delay'&&t.sound==='lead' ? .19 : 0);
  const filtered=t=>!t.fxBypass&&(fxValue(t,'cutoff')<20000||fxValue(t,'delay')||fxValue(t,'drive'));
  const controls=[
    ['drive','Drive','M3 15h3l3-10 5 14 3-10 2 6h2'],
    ['cutoff','Tiefpass','M3 7h8c6 0 5 11 10 11'],
    ['delay','Delay · ⅛ punktiert','M4 3v18m5-15v12m5-10v8m5-6v4']
  ];
  const svg=path=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
  const power=svg('M12 2v10m5-7a9 9 0 1 1-10 0');
  function label(key,n){
    if(key==='pan')return n?(n>0?'R ':'L ')+Math.round(Math.abs(n)*100):'Mitte';
    if(key==='cutoff')return n>=20000?'Offen':n<1000?Math.round(n)+' Hz':(n/1000).toFixed(1).replace('.',',')+' kHz';
    return Math.round(n*100)+' %';
  }
  // The cutoff travels logarithmically so the lower octaves remain editable.
  const fromSlider=(key,v)=>key==='cutoff'?Math.round(60*(20000/60)**(v/1000)):v/100;
  const toSlider=(key,n)=>Math.round(key==='cutoff'?1000*Math.log(n/60)/Math.log(20000/60):100*n);
  const position=(key,n)=>key==='pan'?50+50*n:key==='cutoff'?toSlider(key,n)/10:100*n;
  const meter=i=>'<span class="mcMeter" aria-hidden="true"><i data-meter="'+i+'"></i></span>';
  function slider(t,i,key,name){
    const value=fxValue(t,key);
    const lane=key==='volume'||key==='pan'?' data-track="'+i+'"':'';
    return '<input type="range" min="'+(key==='pan'?-100:0)+'" max="'+(key==='cutoff'?1000:100)+'" step="1" value="'+toSlider(key,value)+'" data-param="'+key+'"'+lane+' aria-valuetext="'+label(key,value)+'" aria-label="'+esc(t.name+' · '+name)+'">';
  }
  function strip(t,i){
    const key=pan?'pan':'volume', name=esc(t.name);
    const buttons=['mute','solo'].map((a,j)=>btn(a,t.name+(j?' solo':' stumm'),'',j?'S':'M','mcButton','aria-pressed="'+t[a]+'" data-i="'+i+'"')).join('');
    return '<div class="mixer mcStrip'+(mute(t)?' mcMuted':'')+'" role="group" aria-label="'+name+'" style="--mc:'+color(i)+'">'+
      '<button data-listen="'+i+'" aria-label="'+name+' vorhören" title="'+name+' vorhören" class="mcName"><span class="ell">'+name+'</span></button>'+
      '<div class="mcThrow" style="--mc-value:'+position(key,t[key])+'%">'+
        '<div class="mcSlot"><b></b><i></i></div>'+meter(i)+slider(t,i,key,pan?'Panorama':'Pegel')+'</div>'+
      '<span class="mcValue">'+label(key,t[key])+'</span>'+buttons+
      '<button class="mcButton mcFxKey" data-fx="'+i+'" '+(stacked?'aria-pressed="'+(i===rackLane())+'"':'')+' aria-label="'+name+' · Effekte" title="'+name+' · Effekte"><i class="'+(filtered(t)?'lit':'')+'"></i>FX</button></div>';
  }
  function desk(){
    const n=song.tracks.length;
    return '<div class="mcConsole'+(pan?' mcPan':'')+'">'+
      '<div class="mcTop"><h3>Mixer</h3><div class="mcMain" title="Stereo-Ausgang">'+meter(n)+meter(n+1)+'</div>'+
      '<div class="mcModes" role="group" aria-label="Faderbelegung">'+['Pegel','Panorama'].map((v,i)=>
        '<button aria-pressed="'+(+pan===i)+'" '+(+pan===i?'':'data-a="pan"')+'>'+v+'</button>').join('')+'</div></div>'+
      '<div class="mcStrips">'+song.tracks.map(strip).join('')+'</div></div>';
  }
  function inspector(i){
    const t=song.tracks[i], name=esc(t.name);
    const caption=stacked
      ?'<span class="mcStamp">FX</span><span class="ell"><b>'+name+'</b><small class="ell">'+esc(sampleTitle(t))+'</small></span>'
      :'<button data-console="back" aria-label="Zurück zum Mixer">'+svg('M15 5l-7 7 7 7')+'Mixer</button><b class="ell">'+name+'</b>';
    return '<div class="mcRack" style="--mc:'+color(i)+'">'+
      '<div class="mcTop">'+caption+'<button class="mcPower" data-console="bypass" aria-label="'+name+' · Effekte eingeschaltet" aria-pressed="'+!t.fxBypass+'">'+power+(t.fxBypass?'FX aus':'FX an')+'</button></div>'+
      controls.map(([key,title,path])=>'<label class="mcEffect" style="--mc-value:'+position(key,fxValue(t,key))+'%">'+
        svg(path)+'<span>'+title+'</span><span class="mcValue">'+label(key,fxValue(t,key))+'</span>'+
        slider(t,i,key,title)+'</label>').join('')+
      '<div class="mcBottom"><button data-listen="'+i+'">'+icon('sound')+'Vorhören</button>'+
      '<div class="mcMain">'+meter(i)+'</div><button data-console="reset">Zurücksetzen</button></div></div>';
  }
  function render(el){
    if(host!==el){
      host=el;
      if(sizeObserver)sizeObserver.observe(host);
    }
    moving=null;
    const bank=el.querySelector('.mcStrips');
    if(bank?.clientWidth)scroll=bank.scrollLeft;
    if(selected!==tr){
      selected=tr;editing=-1;reveal=true;
    }
    if(!song.tracks[editing])editing=-1;
    stacked=roomy(el);
    el.innerHTML=stacked?'<div class="mcStack">'+desk()+inspector(rackLane())+'</div>':editing<0?desk():inspector(editing);
    const strips=el.querySelector('.mcStrips');
    if(strips?.clientWidth){
      strips.scrollLeft=scroll;
      if(reveal){
        const lane=strips.children[tr], x=lane.offsetLeft;
        if(x<scroll||x+lane.offsetWidth>scroll+strips.clientWidth)strips.scrollLeft=x;
        reveal=false;
      }
    }
    meters=Array.from(el.querySelectorAll('[data-meter]'));
    if(!actual||actual.length!==song.tracks.length+2){
      actual=new Float32Array(song.tracks.length+2);
      displayed=new Float32Array(actual.length);
    }
    if(!playing)displayed.fill(0);
    el.oninput=adjust;
    el.onchange=commit;
    el.onclick=command;
    latest=0;
    update();
  }
  function adjust(event){
    const f=event.target;
    if(!f.matches('input[data-param]')||loading)return;
    event.stopPropagation();
    if(moving!==f){remember();moving=f;paintHead()}
    const t=song.tracks[+(f.dataset.track??rackLane())], key=f.dataset.param;
    const n=fromSlider(key,+f.value), value=label(key,n);
    t[key]=n;
    f.parentNode.style.setProperty('--mc-value',position(key,n)+'%');
    f.closest('.mcStrip,.mcEffect').querySelector('.mcValue').textContent=value;
    f.setAttribute('aria-valuetext',value);
    if(stacked&&f.closest('.mcEffect')){
      host.querySelector('[data-fx="'+rackLane()+'"] i').classList.toggle('lit',!!filtered(t));
    }
    sync();
    clearTimeout(writing);
    writing=setTimeout(store,140);
  }
  function commit(event){
    if(!event.target.matches('input[data-param]')||loading)return;
    event.stopPropagation();
    moving=null;
    store();
    if(event.target.dataset.param==='volume')transport();
  }
  function command(event){
    const b=event.target.closest('button');
    if(!b||loading||b.hasAttribute('data-a'))return;
    if(b.hasAttribute('data-listen')){
      const index=+b.dataset.listen;
      if(mute(song.tracks[index])||!song.tracks[index].volume){
        msg('Prüfe Stumm, Solo und Pegel dieser Spur.');return;
      }
      ZAudio.preview(index);
      return;
    }
    let focus;
    if(b.hasAttribute('data-fx')){
      editing=+b.dataset.fx;
      focus=stacked?'[data-fx="'+editing+'"]':'[data-console="back"]';
    }else if(b.dataset.console==='back'){
      focus='[data-fx="'+editing+'"]';
      editing=-1;
    }else if(['reset','bypass'].includes(b.dataset.console)){
      const t=song.tracks[rackLane()];
      remember();
      if(b.dataset.console==='reset'){
        for(const key of ['drive','cutoff','delay','fxBypass'])delete t[key];
      }else t.fxBypass=!t.fxBypass;
      focus='[data-console="'+b.dataset.console+'"]';
      sync();paintHead();store();
    }else return;
    render(host);
    if(!event.detail)host.querySelector(focus)?.focus({preventScroll:true});
  }
  function update(){
    if(!host)return;
    const now=performance.now();
    if(now-latest<32)return;
    const decay=(now-latest)/460;
    latest=now;
    if(!host.offsetWidth)return;
    ZAudio.readPeaks(actual);
    for(let i=0;i<actual.length;i++){
      const peak=actual[i];
      const db=peak>0?20*Math.log10(peak):-48;
      const target=Math.min(1,Math.max(0,1+db/48));
      displayed[i]=Math.max(target,displayed[i]-decay);
    }
    for(const led of meters){
      const i=+led.dataset.meter;
      led.style.transform=(led.closest('.mcMain')?'scaleX(':'scaleY(')+displayed[i].toFixed(3)+')';
    }
  }
  // The transport's own animation clock runs only while the song is playing.
  function audition(seconds){
    if(playing||!host?.offsetWidth)return;
    cancelAnimationFrame(previewFrame);
    const until=performance.now()+seconds*1000+1600;
    function frame(){
      if(playing)return;
      update();
      if(performance.now()<until)previewFrame=requestAnimationFrame(frame);
    }
    frame();
  }
  function resetView(){
    editing=selected=-1;moving=null;scroll=0;actual=displayed=null;
    cancelAnimationFrame(previewFrame);
  }
  window.ZConsole={render,update,audition,resetView};
})();
