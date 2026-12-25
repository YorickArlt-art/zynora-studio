/* Zynora Song Studio. Loads after sounds.js.
   Time is expressed in 4/4 bars. Events are scheduled against the audio clock.
   The same instrument graph, note interpreter and mix feed playback and WAV. */
(() => {
  'use strict';
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, Number(x) || 0));
  const names = ['kick','snare','hat','bass','lead','fx'];
  const catalog = window.ZSounds;
  const levels = {kick:1.28, snare:.88, hat:.58, bass:.92, lead:.66, fx:.58};
  const bank = new Map(), imports = new Map();
  let song, ctx, live, decoder, route, releaseTimer, timer, clock, playing = false, held = 0;
  let initId = 0, clickEnabled = false;

  // x = hit, X = accent. Each trigger corresponds to a real editable step.
  function demo() {
    const tracks = names.map((sound,i) => ({
      sound, name:['Kick','Snare','Hi-Hat','Bass','Lead','FX'][i],
      volume:[.91,.73,.60,.69,.66,.57][i], pan:[0,-.08,.16,0,-.10,.15][i],
      mute:false, solo:false
    }));
    const sections=[];
    function add(name,patterns,bass=[],lead=[]) {
      const pitches=names.map(()=>Array(16).fill(0));
      sections.push({name,bars:4,pitches,patterns:patterns.map((p,i)=>{
        let note=0;
        return Array.from({length:16},(_,s)=>{
          const step=p.replaceAll(' ','')[s];
          if (step!=='x' && step!=='X') return 0;
          pitches[i][s]=(i===3?bass:i===4?lead:[])[note++]||0;
          return step==='X'?2:1;
        });
      })});
    }
    add('Intro', [
      'X... .... x... ....', '.... .... .... X...', '..X. ..x. ..X. ..x.',
      '', 'X... ..x. .x.. ..x.', ''
    ],[],[0,7,10,7]);
    add('Aufbau', [
      'X... x... X... x...', '.... X... ...x X.x.', '..X. .xX. ..X. .xX.',
      '..X. ..x. ..X. ..x.', '', '.... .... x... ....'
    ],[0,0,3,2]);
    add('Drop', [
      'X... X... X... X...', '.... X... ...x X..x', '.xX. .xXx .xX. .xX.',
      '..X. ..xx ..X. ..x.', 'X..x ..X. .x.. x.x.', ''
    ],[0,0,0,3,2],[0,0,7,10,8,7]);
    add('Break', [
      '', '.... .... X... ....', '..x. .... ..x. ...x',
      'X... .... x... ....', 'X... ..x. .x.. ..X.', '.... .... X... ....'
    ],[8,7],[12,10,8,7]);
    add('Finale', [
      'X... X... X... X..x', '...x X... ..xx X.x.', '.xX. xxX. .xXx .xX.',
      '..X. ..X. ..x. ..x.', 'X.x. .x.. X..x ..x.', ''
    ],[0,0,3,2],[0,7,12,10,7,2]);
    return {name:'Nachtschicht', bpm:175, swing:8, loop:null, tracks, sections};
  }

  function bytes(s) {
    const decoded=atob(s);
    const raw=new Uint8Array(decoded.length);
    for(let i=0; i<decoded.length; i++) raw[i]=decoded.charCodeAt(i);
    return raw;
  }
  function sample(context,t) {
    if(t.sample && imports.has(t.sample)) return imports.get(t.sample);
    if(!bank.has(t.sound)) {
      const raw=bytes(catalog[t.sound]);
      const buf=context.createBuffer(1,raw.length/2,44100);
      const data=buf.getChannelData(0), v=new DataView(raw.buffer);
      for(let i=0;i<data.length;i++) data[i]=v.getInt16(i*2,true)/32768;
      bank.set(t.sound,buf);
    }
    return bank.get(t.sound);
  }
  async function init(next) {
    const id=++initId;
    const pending=new Map();
    for(const t of next.tracks) {
      if(!t.sample || imports.has(t.sample) || pending.has(t.sample)) continue;
      const msg='Bitte eine gültige WAV- oder MP3-Datei wählen.';
      if(!/^data:[^,]*;base64,/i.test(t.sample)) throw Error(msg);
      if(t.sample.length>1398400) throw Error('Die Datei darf maximal 1 MB groß sein.');
      let buf;
      try {
        const raw=bytes(t.sample.slice(t.sample.indexOf(',')+1));
        const C=window.OfflineAudioContext || window.webkitOfflineAudioContext;
        decoder ??= new C(2,1,44100);
        buf=await decoder.decodeAudioData(raw.buffer);
      } catch {throw Error(msg)}
      if(id!==initId) return;
      if(buf.duration>5.001) throw Error('Bitte ein Sample mit maximal 5 Sekunden Länge wählen.');
      if(buf.numberOfChannels>2 || !buf.length) throw Error('Bitte ein Mono- oder Stereo-Sample wählen.');
      pending.set(t.sample,buf);
    }
    for(const [key,val] of pending) imports.set(key,val);
    for(const key of imports.keys()) {
      if(imports.size<=12) break;
      if(!next.tracks.some(t=>t.sample===key)) imports.delete(key);
    }
    setSong(next);
  }
  // Support the same media session as the sampler, including older Safari.
  const apple=/iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Mac/.test(navigator.platform) && navigator.maxTouchPoints>1);
  function unlock() {
    clearTimeout(releaseTimer);
    if(apple){
      let ready=false;
      try {navigator.audioSession.type='playback';ready=navigator.audioSession.type==='playback'} catch {}
      if(!ready) {
        route ??= new Audio('data:audio/mpeg;base64,'+catalog.silence);
        route.loop=true; route.playsInline=true;
        if(route.paused) route.play().catch(()=>{});
      }
    }
    if(!ctx) {
      const C=window.AudioContext||window.webkitAudioContext;
      ctx=new C({latencyHint:'interactive'});
    }
    if(ctx.state!=='running') ctx.resume().catch(()=>{});
  }
  const limiter=Float32Array.from({length:4097},(_,i)=>.85*Math.tanh(2.85*(i/2048-1)));
  const driveCurve=Float32Array.from({length:4097},(_,i)=>.78*Math.tanh(5.5*(i/2048-1)));
  function analyser(context,source,channel=0){
    const node=context.createAnalyser();
    node.fftSize=2048;
    source.connect(node,channel);
    return node;
  }
  // Meter taps exist only in the realtime graph. Peak amplitudes are read on
  // demand at display rate, with a single shared buffer for every channel.
  const samples=new Float32Array(2048);
  function peak(node){
    if(!node)return 0;
    node.getFloatTimeDomainData(samples);
    let value=0;
    for(let i=0;i<samples.length;i++)value=Math.max(value,Math.abs(samples[i]));
    return value;
  }
  function readPeaks(out){
    for(let i=0;i<out.length-2;i++)out[i]=peak(live?.lanes[i]?.meter);
    out[out.length-2]=peak(live?.left);
    out[out.length-1]=peak(live?.right);
  }
  function metronome(enabled){
    clickEnabled=!!enabled;
    live?.click.gain.setTargetAtTime(clickEnabled?1:0,ctx.currentTime,.002);
  }
  function clickBeat(g,at,first){
    const src=g.context.createBufferSource(), gain=g.context.createGain();
    src.buffer=g.hat;
    src.playbackRate.value=first?1.62:.88;
    const end=at+(first ? .042 : .031);
    gain.gain.setValueAtTime(first ? .48 : .31,at);
    gain.gain.exponentialRampToValueAtTime(.0001,end);
    src.connect(gain).connect(g.click);
    src.start(at);src.stop(end);
    const item={src,at};
    g.voices.add(item);
    src.onended=()=>g.voices.delete(item);
  }
  function graph(context,s) {
    const sum=context.createGain(), sat=context.createWaveShaper(), output=context.createGain();
    sum.gain.value=.5;
    sat.curve=limiter; sat.oversample='2x';
    sum.connect(sat).connect(output).connect(context.destination);
    const lanes=s.tracks.map(()=>{
      const input=context.createGain(), vol=context.createGain();
      const pan=context.createStereoPanner();
      // Parallel paths keep the dry signal uncoloured and allow click-free
      // bypass while a note is ringing. The send follows the insert effects.
      const clean=context.createGain(), shape=context.createWaveShaper();
      const drive=context.createGain(), bus=context.createGain();
      shape.curve=driveCurve;
      input.connect(clean).connect(bus);
      input.connect(shape).connect(drive).connect(bus);
      const open=context.createGain(), filter=context.createBiquadFilter();
      filter.type='lowpass'; filter.Q.value=-3;
      const filtered=context.createGain(), out=context.createGain();
      bus.connect(open).connect(out);
      bus.connect(filter).connect(filtered).connect(out);
      const delay=context.createDelay(1), wet=context.createGain();
      out.connect(delay).connect(wet).connect(vol);
      out.connect(vol).connect(pan).connect(sum);
      const meter=context===ctx?analyser(context,pan):null;
      return {input,vol,pan,delay,clean,drive,open,filter,filtered,wet,meter};
    });
    const g={context,output,lanes,voices:new Set()};
    if(context===ctx){
      const stereo=context.createChannelSplitter(2);
      output.connect(stereo);
      g.left=analyser(context,stereo,0);
      g.right=analyser(context,stereo,1);
      g.click=context.createGain();
      g.click.gain.value=clickEnabled?1:0;
      g.click.connect(sum);
      g.hat=sample(context,{sound:'hat'});
    }
    mix(g,s,true);
    return g;
  }
  function mix(g,s,instant=false) {
    const solo=s.tracks.some(t=>t.solo);
    const p=(param,value)=>{
      if(instant) param.value=value;
      else param.setTargetAtTime(value,g.context.currentTime,.007);
    };
    s.tracks.forEach((t,i)=>{
      const lane=g.lanes[i];
      lane.playable=sample(g.context,t);
      lane.custom=!!t.sample && imports.has(t.sample);
      const active=!t.mute && (!solo||t.solo);
      p(lane.vol.gain,active ? clamp(t.volume,0,1)*Math.SQRT2 : 0);
      p(lane.pan.pan,clamp(t.pan,-1,1));
      const drive=t.fxBypass?0:clamp(t.drive,0,1);
      const cutoff=t.fxBypass?20000:clamp(t.cutoff??20000,60,20000);
      const delay=t.fxBypass?0:clamp(t.delay??(t.sound==='lead' ? .19 : 0),0,1);
      p(lane.clean.gain,1-drive);
      p(lane.drive.gain,drive);
      p(lane.filter.frequency,Math.min(g.context.sampleRate*.49,cutoff));
      p(lane.open.gain,cutoff===20000?1:0);
      p(lane.filtered.gain,cutoff===20000?0:1);
      p(lane.delay.delayTime,45/s.bpm);
      p(lane.wet.gain,delay);
    });
  }
  function trigger(g,i,t,at,velocity,offset,bpm,audition=false) {
    const c=g.context, lane=g.lanes[i];
    const src=c.createBufferSource(), gain=c.createGain();
    src.buffer=lane.playable;
    const key=t.sound;
    // The distributed bass and lead clips are already tuned to F sharp.
    let rate=2**(clamp(offset,-12,12)/12);
    if(!lane.custom && key==='fx') rate*=src.buffer.duration*bpm/120;
    src.playbackRate.value=rate;
    const peak=(lane.custom ? .75 : levels[key])*(velocity===2?1:.69);
    let dur=src.buffer.duration/rate;
    if(!lane.custom && (key==='kick'||key==='bass')) dur=Math.min(dur,(key==='kick'?59:30)/bpm);
    const end=at+dur;
    const fade=Math.min(dur*.25,key==='bass' ? .026 : .006);
    gain.gain.setValueAtTime(0,at);
    gain.gain.linearRampToValueAtTime(peak,at+Math.min(dur*.25,.00035));
    gain.gain.setValueAtTime(peak,end-fade);
    gain.gain.linearRampToValueAtTime(0,end);
    src.connect(gain).connect(lane.input);
    // Choke long imported hits just before the next trigger. Bound the number
    // of simultaneous voices even with a five-second file on every step.
    if(lane.custom) {
      const property=audition?'lastPreview':'lastNote';
      const prev=lane[property];
      if(prev && prev.end>at) {
        const release=Math.max(c.currentTime,at-.006);
        const current=prev.peak*clamp((prev.end-release)/prev.fade,0,1);
        prev.gain.cancelScheduledValues(release);
        prev.gain.setValueAtTime(current,release);
        prev.gain.linearRampToValueAtTime(0,at);
        prev.src.stop(at);
      }
      lane[property]={src,gain:gain.gain,peak,end,fade};
    }
    if(c===ctx) {
      const item={src,at,audition};
      g.voices.add(item);
      src.onended=()=>g.voices.delete(item);
    }
    src.start(at);
    src.stop(end);
    return dur;
  }
  function meter(s) {
    const start=[], lengths=[];
    let total=0;
    for(const part of s.sections) {
      start.push(total);
      lengths.push(part.bars);
      total+=part.bars;
    }
    const l=s.loop;
    const loop=Number.isInteger(l) && l>=0 && l<start.length;
    return {from:loop?start[l]:0,length:loop?lengths[l]:total,start,total,
      beat:60/s.bpm,swing:clamp(s.swing,0,40)/100};
  }
  const fit=(m,x)=>x>=m.from&&x<m.from+m.length?x:m.from;
  const wrap=(m,x)=>m.from+((x-m.from)%m.length+m.length)%m.length;
  function position(){
    if(!playing) return held;
    return wrap(clock,clock.bar+Math.max(0,ctx.currentTime-clock.time)/(clock.beat*4));
  }
  function step(g,s,m,index,at){
    const bar=Math.floor(index/16), cell=index%16;
    // Schedule into a separate monitor bus so a switch also affects beats
    // already in the look-ahead window and the click is never written to WAV.
    if(g.click&&cell%4===0)clickBeat(g,at,cell===0);
    let part=m.start.length-1;
    while(part && m.start[part]>bar) part--;
    const sec=s.sections[part];
    s.tracks.forEach((t,i)=>{
      const v=sec.patterns[i][cell];
      if(v) trigger(g,i,t,at,v,sec.pitches?.[i]?.[cell]||0,s.bpm);
    });
  }
  function tick() {
    if(!playing) return;
    const m=clock, now=ctx.currentTime, interval=m.beat/4;
    // A throttled tab should skip stale hits, never burst through a backlog.
    m.next=Math.max(m.next,Math.floor((now-m.time)/interval+m.bar*16));
    while(true) {
      const i=m.next;
      const at=m.time+(i+(i%2?m.swing:0)-m.bar*16)*interval;
      if(at>now+.125) break;
      if(at>=now-.004 && at>=m.time-.00001) {
        step(live,song,m,wrap(m,i/16)*16,Math.max(at,now));
      }
      m.next++;
    }
  }
  function play(startBar=0) {
    unlock();
    if(live) retire(live);
    live=graph(ctx,song);
    const m=meter(song);
    const bar=fit(m,startBar);
    clock={...m,bar,next:Math.floor(bar*16),time:ctx.currentTime+.018};
    playing=true;
    clearInterval(timer); timer=setInterval(tick,24); tick();
  }
  function retire(g) {
    const now=ctx.currentTime;
    g.output.gain.setTargetAtTime(0,now,.003);
    for(const v of g.voices) v.src.stop(now+.018);
    setTimeout(()=>g.output.disconnect(),50);
  }
  function stop() {
    if(playing) held=position();
    playing=false;
    clearInterval(timer);
    if(live) retire(live);
    live=null;
    clearTimeout(releaseTimer);
    route?.pause();
  }
  function setSong(next) {
    song=next;
    const m=meter(song);
    if(live&&live.lanes.length!==song.tracks.length){
      if(playing)return play(position());
      retire(live);live=null;
    }
    if(live) mix(live,song);
    if(!playing) {held=fit(m,held);return}
    const now=ctx.currentTime;
    // Keep scheduled notes intact while moving a fader or editing a step.
    // Step edits are heard at the next trigger outside the 125 ms lookahead.
    if(m.beat===clock.beat && m.swing===clock.swing && m.from===clock.from &&
      m.length===clock.length && m.total===clock.total && m.start.join()===clock.start.join()) return;
    const current=position(),bar=fit(m,current);
    // Drop future events on edits. Keep the current sound and exact beat phase.
    for(const v of live.voices) if(!v.audition && v.at>now) v.src.stop(now);
    for(const lane of live.lanes) lane.lastNote=null;
    const jumped=bar!==current;
    clock={...m,bar,next:Math.floor(bar*16),time:Math.max(now+(jumped ? .004 : 0),clock.time)};
    if(clock.time===now && Math.abs(bar*16-clock.next-((clock.next%2)?m.swing:0))<1e-6) clock.next++;
    tick();
  }
  function preview(trackIndex,pitch=0){
    unlock();
    live??=graph(ctx,song);
    const duration=trigger(live,trackIndex,song.tracks[trackIndex],ctx.currentTime+.004,2,pitch,song.bpm,true);
    if(!playing) window.ZConsole?.audition(duration);
    if(!playing) releaseTimer=setTimeout(()=>{if(!playing)route?.pause()},(duration+1)*1000);
  }
  async function wav() {
    const s=song, m=meter(s), rate=44100;
    const duration=m.total*4*m.beat;
    if(duration>240.001) throw Error('Für den WAV-Export bitte auf maximal 4 Minuten kürzen.');
    const C=window.OfflineAudioContext||window.webkitOfflineAudioContext;
    const context=new C(2,Math.round(duration*rate),rate);
    const g=graph(context,s);
    for(let i=0;i<m.total*16;i++) step(g,s,m,i,(i+(i%2?m.swing:0))*m.beat/4);
    g.output.gain.setValueAtTime(1,duration-.012);
    g.output.gain.linearRampToValueAtTime(0,duration);
    const audio=await context.startRendering();
    const l=audio.getChannelData(0), r=audio.getChannelData(1);
    const n=audio.length*4;
    const v=new DataView(new ArrayBuffer(n+44));
    const text=(at,val)=>[...val].forEach((ch,i)=>v.setUint8(at+i,ch.charCodeAt(0)));
    const four=(i,val)=>v.setUint32(i,val,true), two=(i,val)=>v.setUint16(i,val,true);
    text(0,'RIFF');four(4,36+n);text(8,'WAVEfmt ');four(16,16);two(20,1);
    two(22,2);four(24,rate);four(28,rate*4);two(32,4);two(34,16);text(36,'data');four(40,n);
    for(let i=0;i<audio.length;i++) {
      v.setInt16(44+4*i,Math.round(clamp(l[i],-1,1)*32767),true);
      v.setInt16(46+4*i,Math.round(clamp(r[i],-1,1)*32767),true);
    }
    return new Blob([v.buffer],{type:'audio/wav'});
  }
  window.ZAudio={unlock,demo,init,play,stop,setSong,position,preview,wav,metronome,readPeaks};
})();
