'use strict';
// A take overdubs the selected bar. Only the preview transport loops the section.
// The saved loop choice and any notes the user has left alone are preserved.
window.ZPads=(()=>{
  let armed=false,touched=false,lastStep=-1;
  const host=document.getElementById('edit');
  const letters='ASDFGHJKLÖÄ#';
  function disarm(){
    if(!armed)return;
    armed=false;
    if(touched)store();
    touched=false;
  }
  function toggle(){
    if(armed){stop(start(sec));draw();return}
    stop(start(sec));
    view='pads';mixing=accent=melody=false;armed=true;
    try{
      ZAudio.setSong({...song,loop:sec});
      ZAudio.play(start(sec));playing=true;
    }catch(e){stop(start(sec));draw();throw e}
    draw(true);
  }
  function paintNotes(){
    const rack=host.querySelector('.padBar');
    for(let i=0;i<16;i++){
      const n=song.tracks.filter((_,k)=>part().patterns[k][i]).length;
      rack.children[i].style.setProperty('--level',n?Math.min(1,.34+n*.19):0);
    }
  }
  function render(el){
    const num=song.tracks.length;
    el.innerHTML='<div class="padHint">'+(armed?'<b>REC</b> Tippe im Takt · Raster 1/16':'<b>Live-Pads</b> Mit <i></i> einspielen')+
      '<span class="ell">'+esc(part().name)+'</span></div>'+
      '<div class="padBar" aria-hidden="true">'+'<i></i>'.repeat(16)+'</div>'+
      '<div class="padRack" style="--cols:'+(num>6?4:3)+'">'+song.tracks.map((t,i)=>
        '<button data-pad-key="'+i+'" style="--c:'+colors[i]+'" aria-label="'+esc(t.name)+' spielen" class="livePad '+(mute(t)||!t.volume?'muted':'')+'">'+
        '<small>'+z(i+1)+'<kbd>'+letters[i]+'</kbd></small>'+icon(t.sound)+'<strong class="ell">'+esc(t.name)+'</strong></button>').join('')+'</div>';
    lastStep=-2;paintNotes();
  }
  function update(i){
    if(i===lastStep)return;
    lastStep=i;
    const bar=host.querySelector('.padBar');if(!bar)return;
    bar.querySelector('.now')?.classList.remove('now');
    if(i>=0)bar.children[i].classList.add('now');
    host.querySelectorAll('.livePad').forEach((el,k)=>el.classList.toggle('pulse',!!part().patterns[k][i]));
  }
  function hit(el){
    if(!el||!ready||loading||sheet.open)return;
    const k=+el.dataset.padKey,t=song.tracks[k];
    if(mute(t)||!t.volume){msg('„'+t.name+'“ ist im Mixer stumm.');return}
    ZAudio.preview(k);
    clearTimeout(el.flash);el.classList.add('hitPad');
    el.flash=setTimeout(()=>el.classList.remove('hitPad'),105);
    if(!armed||!playing)return;
    const pos=ZAudio.position()*16,whole=Math.floor(pos);
    // Snap to the closest audible boundary including the current swing.
    const i=(whole+Number(pos-whole>=(1+song.swing/100)/2))%16;
    if(part().patterns[k][i])return;
    if(!touched){remember();touched=true;paintHead()}
    part().patterns[k][i]=1;part().pitches[k][i]=0;
    paintNotes();renderRoll();
    clearTimeout(writing);writing=setTimeout(store,200);
  }
  host.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    const pad=e.target.closest('.livePad');if(!pad)return;
    e.preventDefault();hit(pad);
  });
  host.addEventListener('click',e=>{if(!e.detail)hit(e.target.closest('.livePad'))});
  document.addEventListener('keydown',e=>{
    if(view!=='pads'||mixing||e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.defaultPrevented||e.target.matches('input,textarea,select')||sheet.open)return;
    const i=letters.indexOf(e.key.toUpperCase());if(i<0)return;
    hit(host.querySelector('[data-pad-key="'+i+'"]'));
  });
  document.addEventListener('visibilitychange',()=>{
    if(armed&&document.hidden){stop(start(sec));draw()}
  });
  return {armed:()=>armed,disarm,render,toggle,update};
})();

// One swipe is one undo operation, even when it paints many steps.
(()=>{
  const host=document.getElementById('edit');
  let stroke=null,ignore=false;
  function paint(i,listen=true){
    if(stroke.seen.has(i))return;
    stroke.seen.add(i);
    const p=part().patterns[tr],h=part().pitches[tr];
    if(!melody&&!accent&&stroke.target&&p[i])return;
    if(!stroke.edited){remember();stroke.edited=true}
    p[i]=stroke.target;
    if(melody||!accent)h[i]=melody?pitch:0;
    const el=host.querySelector('.step[data-i="'+i+'"]');
    el.classList.toggle('on',!!p[i]);el.classList.toggle('hot',p[i]===2);
    el.setAttribute('aria-pressed',String(!!p[i]));
    el.textContent=p[i]&&(tonalTrack(track())||h[i])?pitchLabel(track(),h[i]):z(i+1);
    if(listen&&!playing&&p[i])ZAudio.preview(tr,h[i]);
  }
  host.addEventListener('pointerdown',e=>{
    const b=e.target.closest('.step');if(!b||!ready||loading||e.button!==0||!e.isPrimary)return;
    const i=+b.dataset.i,p=part().patterns[tr][i];
    ignore=false;
    stroke={id:e.pointerId,first:i,last:i,seen:new Set(),target:melody?1:accent?(p===2?1:2):p?0:1};
    b.setPointerCapture(e.pointerId);
  });
  host.addEventListener('pointermove',e=>{
    if(stroke?.id!==e.pointerId)return;
    const b=document.elementFromPoint(e.clientX,e.clientY)?.closest('.step');
    if(!b||(!stroke.edited&&+b.dataset.i===stroke.first))return;
    const n=+b.dataset.i,from=stroke.last;
    if(!stroke.edited)paint(stroke.first,false);
    // Interpolate across rapid swipes without playing all missed notes at once.
    if(n!==from&&(n>>3)===(from>>3)){
      const step=Math.sign(n-from);
      for(let j=from+step;j!==n;j+=step)paint(j,false);
    }
    paint(n);stroke.last=n;
  });
  function finish(e){
    if(!stroke||stroke.id!==e.pointerId)return;
    const edited=stroke.edited;stroke=null;
    if(edited){ignore=true;changed()}
  }
  host.addEventListener('pointerup',finish);
  host.addEventListener('pointercancel',finish);
  host.addEventListener('lostpointercapture',finish);
  host.addEventListener('click',e=>{if(ignore&&e.detail&&e.target.closest('.step')){ignore=false;e.stopPropagation()}},true);
})();
