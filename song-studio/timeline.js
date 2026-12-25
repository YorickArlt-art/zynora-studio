/* Each column is a section, each line a lane. One bar is always unit pixels,
   including in the seek ruler, the note previews and the playback cursor. */
(() => {
  'use strict';
  const root = document.querySelector('#arr');
  let port, grid, needle, marker, unit, width, bars, views = [], visible, preferred;
  let position = 0, followAfter = 0, drag, skipClick = 0;
  const pausedFollow = () => { followAfter = performance.now() + 1800; };

  function label(t, i) {
    const sound = sampleTitle(t);
    const subtitle = sound && sound !== t.name ? '<small class="ell">'+esc(sound)+'</small>' : '';
    const status = mute(t) ? 'M' : t.solo ? 'S' : '';
    return btn('track', t.name+' wählen und vorhören'+(status ? status==='M'?' · stumm':' · solo' : ''), t.sound,
      '<span><b class="ell">'+esc(t.name)+'</b>'+subtitle+'</span>'+(status?'<em>'+status+'</em>':''),
      'track'+(tr===i?' sel':'')+(mute(t)?' off':''),
      'data-i="'+i+'" aria-pressed="'+(tr===i)+'" style="--c:'+colors[i]+'"');
  }

  // Draw only the actual events, using one SVG definition for repeated bars.
  function notesIn(s, j, i) {
    const row = s.patterns[i], pitches = s.pitches[i];
    const lane = song.tracks[i];
    const melodic = tonalTrack(lane) || pitches.some((p,k)=>p && row[k]);
    let path = '';
    for (let k=0; k<16; k++) {
      if (!row[k]) continue;
      const x = 8*k+1, accent = row[k]===2;
      let end=k+1;
      while (end<16 && !row[end] && end-k<4) end++;
      const length = Math.min(8*(end-k)-1,lane.sound==='hat'?9:melodic?13:21);
      if (melodic) {
        const y = 18-pitches[k]*1.18;
        path += 'M'+x+' '+y+'h'+length+'v'+(accent?6:4)+'h-'+length+'z';
      } else {
        const peaks = [1,.68,.78,.56,.45,.5,.32,.26,.12];
        const n = Math.round(length/2.4);
        for(let l=0;l<n;l++) {
          const h = Math.round((accent?18:13)*peaks[Math.floor(l*peaks.length/n)]);
          path += 'M'+(x+Math.round(l*length/n))+' '+(20-h)+'h1.7v'+(2*h)+'h-1.7z';
        }
      }
    }
    const id = 'zt-notes-'+j+'-'+i;
    let repeats = '';
    for (let r=1;r<s.bars;r++) repeats+='<use href="#'+id+'" x="'+128*r+'"/>';
    return '<svg aria-hidden="true" viewBox="0 0 '+128*s.bars+' 40" preserveAspectRatio="none"><path id="'+id+'" d="'+path+'"/>'+repeats+'</svg>';
  }

  function cell(s, j, t, i) {
    const active = tr===i && sec===j, filled = s.patterns[i].some(Boolean);
    const hint = !filled && active && song.sections.length===1;
    const desc = filled ? ' · Auf ein leeres Feld ziehen zum Kopieren' : ' · leer';
    const contents = filled ? notesIn(s, j, i) : hint ?
      '<span class="clipHint">'+icon('steps')+'Schritte setzen</span>' : '';
    return btn('clip', s.name+' · '+t.name+desc, '', contents,
      'clip'+(filled?' filled':'')+(active?' sel':'')+(mute(t)?' off':''),
      'style="--c:'+colors[i]+'" data-i="'+i+'" data-j="'+j+'" aria-pressed="'+active+'"');
  }

  function render(focus=false) {
    cancelDrag();
    if (!port) {
      root.innerHTML = '<div id="roll"><div class="zt-grid"></div></div>';
      port = root.firstElementChild;
      grid = port.firstElementChild;
      if ('ResizeObserver' in window) new ResizeObserver(resize).observe(port);
    }
    bars = total();
    const corner = btn('addTrack', song.tracks.length>=12?'Maximal 12 Spuren':'Spur hinzufügen','add','Spur','zt-add',song.tracks.length>=12?'disabled':'');
    const sections = song.sections.map((s,j) => btn('part', s.name+' ab Takt '+(start(j)+1),'',
      '<span class="ell">'+esc(s.name)+'</span>', 'part'+(j===sec?' sel':'')+(song.loop===j?' looped':''),
      'style="flex:'+s.bars+'" data-j="'+j+'" aria-pressed="'+(j===sec)+'"')).join('');
    const ticks = Array.from({length:bars},(_,i)=>'<span>'+ (i+1) +'</span>').join('');
    const ruler = btn('scrub','Zum Takt springen','',ticks+'<i class="zt-marker"></i>','zt-beats');
    const clips = song.sections.map((s,j) =>
      '<div class="column" style="flex:'+s.bars+'">'+song.tracks.map((t,i)=>cell(s,j,t,i)).join('')+'</div>').join('');
    grid.innerHTML = '<div class="zt-corner">'+corner+'</div>'+
      '<div class="zt-top"><div class="zt-parts">'+sections+'</div>'+ruler+'</div>'+
      '<div class="zt-labels">'+song.tracks.map(label).join('')+'</div>'+
      '<div class="matrix">'+clips+'<i id="needle"></i></div>';
    needle = grid.querySelector('#needle');
    marker = grid.querySelector('.zt-marker');
    resize();
    if (focus) reveal(sec);
  }

  function resize() {
    if (!port || !port.clientWidth) return;
    const top = grid.querySelector('.zt-corner');
    const side = top.offsetWidth, count = song.tracks.length;
    width = Math.max(1,port.clientWidth-side);
    const max = Math.min(bars,Math.max(1,Math.floor(width/29)));
    views = [1,2,4,8,16,24,32,48,64].filter(n=>n<max).concat(max);
    const base = width>=890 ? 16 : width>=480 ? 8 : 4;
    visible = Math.min(max,preferred||base);
    unit = width/visible;
    // Fit all six initial lanes on short phones and laptops. Once scrolling
    // becomes necessary, leave a larger target for each row.
    const available = (port.clientHeight-top.offsetHeight)/count;
    const height = count===6 && available>=31.5 ? available : Math.max(36,available);
    grid.style.setProperty('--zt-unit',unit+'px');
    grid.style.setProperty('--zt-row',height+'px');
    grid.style.width = (side+bars*unit)+'px';
    grid.classList.toggle('zt-detailed',unit>=116);
    grid.classList.toggle('zt-tall',height>=47);
    grid.classList.toggle('zt-large',width>=370);
    for (const [name,n] of [['zoomIn',1],['zoomOut',-1]]) {
      const control = $('[data-a='+name+']');
      if (control) control.disabled = !canZoom(n);
    }
    update(position, false);
  }

  function reveal(j) {
    if (!port) return;
    const left = start(j)*unit, right = start(j+1)*unit;
    if (left<port.scrollLeft-1 || right>port.scrollLeft+width+1) {
      if (right-left<=width+1) port.scrollLeft = left<port.scrollLeft ? left : right-width;
      else if (right<=port.scrollLeft || left>=port.scrollLeft+width) port.scrollLeft = left;
    }
    const label = grid.querySelector('.track.sel');
    if (!label) return;
    const y = label.offsetTop, top = grid.querySelector('.zt-corner').offsetHeight;
    if (y<port.scrollTop) port.scrollTop=y;
    else if (top+y+label.offsetHeight>port.scrollTop+port.clientHeight)
      port.scrollTop = Math.ceil(top+y+label.offsetHeight-port.clientHeight);
  }

  function canZoom(n) {
    return n>0 ? visible>1 : visible<views.at(-1);
  }
  function zoom(n) {
    if (!port || (n && !canZoom(n))) return;
    const x = position*unit-port.scrollLeft;
    const center = playing || (x>=0 && x<width) ? position : (port.scrollLeft+width/2)/unit;
    preferred = n>0 ? views.filter(v=>v<visible).at(-1) : n<0 ? views.find(v=>v>visible) : undefined;
    resize();
    port.scrollLeft = center*unit-width/2;
    update(position, playing);
    msg(visible+(visible===1?' Takt':' Takte')+' im Blick');
  }

  function update(barPosition, running) {
    if (!needle) return;
    position = Math.min(bars,Math.max(0,barPosition));
    const x = position*unit;
    marker.style.transform = needle.style.transform = 'translateX('+x+'px)';
    grid.classList.toggle('zt-running',running);
    if (!running || drag || width>=unit*bars || performance.now()<followAfter) return;
    const relative = x-port.scrollLeft;
    if (relative<0 || relative>=width) port.scrollLeft = Math.floor(position/visible)*width;
  }

  document.querySelector('#app').addEventListener('click',e=>{
    const b = e.target.closest('[data-a=zoomIn],[data-a=zoomOut]');
    if (b) zoom(b.dataset.a==='zoomIn'?1:-1);
  });
  root.addEventListener('wheel',pausedFollow,{passive:true});
  root.addEventListener('keydown',e=>{
    if (e.key==='Escape') return cancelDrag();
    if (!e.target.matches('.clip')) return;
    let i = +e.target.dataset.i, j = +e.target.dataset.j;
    if (e.key==='ArrowRight') j++;
    else if (e.key==='ArrowLeft') j--;
    else if (e.key==='ArrowUp') i--;
    else if (e.key==='ArrowDown') i++;
    else return;
    e.preventDefault();
    grid.querySelector('.clip[data-i="'+i+'"][data-j="'+j+'"]')?.focus();
  });

  // Long-press on touch so a normal pan always scrolls. A drop copies the
  // pattern and its tuning, never replaces an occupied cell or its sound.
  function cancelDrag() {
    if (!drag) return;
    clearTimeout(drag.timer);
    drag.source.classList.remove('zt-source');
    drag.target?.classList.remove('zt-drop');
    drag.badge?.remove();
    drag = null;
  }
  function beginDrag() {
    const d = drag;
    if (!d || d.badge || !d.source.isConnected) return;
    d.source.setPointerCapture(d.id);
    d.source.classList.add('zt-source');
    d.badge = document.createElement('span');
    d.badge.className = 'zt-badge';
    d.badge.textContent = '+ Kopie';
    document.body.append(d.badge);
    point(d.x,d.y);
  }
  function point(x,y) {
    const el = document.elementFromPoint(x,y)?.closest('.clip:not(.filled)');
    drag.target?.classList.remove('zt-drop');
    drag.target = el && grid.contains(el) ? el : null;
    drag.target?.classList.add('zt-drop');
    drag.badge.style.transform = 'translate('+Math.max(0,Math.min(innerWidth-86,x-36))+'px,'+(y-55)+'px)';
    const r = port.getBoundingClientRect();
    if (x>r.left && x<r.right && y>r.top && y<r.bottom) {
      if (x>r.right-22) port.scrollLeft+=12;
      if (x<r.left+port.clientWidth-width+16) port.scrollLeft-=12;
      if (y>r.bottom-16) port.scrollTop+=8;
      if (y<r.top+45) port.scrollTop-=8;
    }
  }
  root.addEventListener('pointerdown', e=>{
    cancelDrag();
    skipClick=0;
    pausedFollow();
    const source = e.target.closest('.clip.filled');
    if (!source || !e.isPrimary || e.button!==0 || loading) return;
    drag = {source,id:e.pointerId,x:e.clientX,y:e.clientY,touch:e.pointerType==='touch'};
    if (drag.touch) drag.timer=setTimeout(beginDrag,380);
  });
  root.addEventListener('contextmenu', e=>{
    if (drag && drag.touch) e.preventDefault();
  });
  root.addEventListener('touchmove',e=>{
    if (drag?.badge && e.cancelable) e.preventDefault();
  },{passive:false});
  window.addEventListener('pointermove', e=>{
    if (!drag || drag.id!==e.pointerId) return;
    if (!drag.badge && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>6) {
      if (drag.touch) return cancelDrag();
      beginDrag();
    }
    if (drag?.badge) point(e.clientX,e.clientY);
  });
  window.addEventListener('blur',cancelDrag);
  window.addEventListener('pointercancel',cancelDrag);
  root.addEventListener('click',e=>{
    if (e.detail && performance.now()<skipClick) {
      e.preventDefault();
      e.stopPropagation();
      skipClick=0;
    }
  },true);
  window.addEventListener('pointerup', e=>{
    if (!drag || drag.id!==e.pointerId) return;
    const {badge,source} = drag;
    if (!badge) return cancelDrag();
    point(e.clientX,e.clientY);
    const target = drag.target;
    cancelDrag();
    skipClick = performance.now()+350;
    if (!target || loading) return msg('Ziehe den Clip auf ein leeres Feld.');
    const from = song.sections[+source.dataset.j], to = song.sections[+target.dataset.j];
    const i = +target.dataset.i, j = +target.dataset.j;
    remember();
    to.patterns[i] = from.patterns[+source.dataset.i].slice();
    to.pitches[i] = from.pitches[+source.dataset.i].slice();
    select(j,i);
    sync();
    store();
    msg('Takt kopiert · '+song.tracks[i].name+' · '+to.name);
  });

  window.ZTimeline = {render, resize, reveal, update, zoom, canZoom};
})();
