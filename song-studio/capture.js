'use strict';
// Capture never starts on launch. Raw takes stay in memory until the dialog closes.
window.ZCapture=(()=>{
  let session;
  const valid=s=>s===session&&sheet.open&&modal==='capture';
  function release(s){
    clearTimeout(s.timer);cancelAnimationFrame(s.frame);
    if(s.rec?.state==='recording')s.rec.stop();
    s.stream?.getTracks().forEach(t=>t.stop());
    s.monitor?.close().catch(()=>{});
    s.monitor=null;
    s.preview?.pause();if(s.url)URL.revokeObjectURL(s.url);
  }
  function close(){
    const s=session;
    if(s){session=null;release(s)}
  }
  function open(){
    close();stop(start(sec));draw();
    const s=session={};
    const available=navigator.mediaDevices?.getUserMedia&&window.MediaRecorder;
    modalView('capture','Sample aufnehmen',
      '<p>Nimm bis zu 5 Sekunden für „'+esc(track().name)+'“ auf. Erst mit „Übernehmen“ ersetzt du den Sound dieser Spur in allen Teilen. Die Aufnahme bleibt auf deinem Gerät.</p>'+
      '<div id="recorder"></div><input id="takeFile" hidden type="file" accept=".wav,.mp3,audio/mpeg,audio/wav">'+
      '<button class="wide" id="readTake">'+icon('upload')+'WAV oder MP3 auswählen</button>');
    const box=$('#recorder');
    if(available){
      box.innerHTML='<button class="main" id="askMic">'+icon('mic')+'Aufnahme starten</button>';
      $('#askMic').onclick=()=>startTake(s).catch(e=>fail(s,e));
    }else box.innerHTML='<p>Das Mikrofon ist hier nicht verfügbar. Öffne das Studio über HTTPS oder wähle eine Datei.</p>';
    $('#readTake').onclick=()=>$('#takeFile').click();
    $('#takeFile').onchange=async e=>{
      const file=e.target.files[0];if(!file)return;
      if(file.size>12000000||!(/\.(wav|mp3)$/i.test(file.name)))return error(Error('Bitte WAV oder MP3 bis 12 MB wählen.'));
      $('#readTake').disabled=true;box.textContent='Audio wird gelesen …';
      try{await trim(s,file,file.name.slice(0,-4))}catch(e){fail(s,e)}
    };
  }
  function fail(s,e){
    if(!valid(s))return;
    open();
    error(Error(e.name==='NotAllowedError'?'Kein Zugriff auf das Mikrofon. Prüfe die Berechtigung im Browser.':e.name==='NotFoundError'?'Kein Mikrofon gefunden.':e.message||'Die Aufnahme konnte nicht geladen werden.'));
  }
  async function startTake(s){
    const box=$('#recorder');
    $('#readTake').disabled=true;box.textContent='Warte auf Mikrofonzugriff …';
    const C=window.AudioContext||window.webkitAudioContext;
    s.monitor=new C();
    await s.monitor.resume();if(!valid(s))return;
    const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,autoGainControl:false,noiseSuppression:false},video:false});
    if(!valid(s)){stream.getTracks().forEach(t=>t.stop());return}
    s.stream=stream;
    const rec=s.rec=new MediaRecorder(stream),chunks=[];
    const meter=s.monitor.createAnalyser();
    meter.fftSize=512;s.monitor.createMediaStreamSource(stream).connect(meter);
    const data=new Uint8Array(meter.fftSize);
    rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
    rec.onerror=e=>fail(s,e.error||Error('Aufnahme fehlgeschlagen.'));
    rec.onstop=()=>{
      if(!valid(s))return;
      release(s);
      box.textContent='Audio wird vorbereitet …';
      trim(s,new Blob(chunks,{type:rec.mimeType}),'Aufnahme '+(tr+1)).catch(e=>fail(s,e));
    };
    rec.start();
    box.innerHTML='<canvas aria-hidden="true" width="730" height="128"></canvas><button class="main" id="stopMic">Stopp <span></span></button>';
    const el=$('#stopMic'),stamp=el.querySelector('span'),canvas=box.querySelector('canvas'),ctx=canvas.getContext('2d');
    const startTime=performance.now();
    const finish=()=>{if(rec.state==='recording')rec.stop()};
    el.onclick=finish;s.timer=setTimeout(finish,5000);
    function frame(){
      if(!valid(s)||rec.state!=='recording')return;
      meter.getByteTimeDomainData(data);
      ctx.clearRect(0,0,730,128);ctx.strokeStyle='#ff7980';ctx.lineWidth=3;ctx.beginPath();
      data.forEach((v,i)=>ctx.lineTo(i*730/data.length,64+(v-128)*1.3));ctx.stroke();
      stamp.textContent=((performance.now()-startTime)/1000).toFixed(1)+' / 5 s';
      s.frame=requestAnimationFrame(frame);
    }
    frame();
  }
  function encode(samples,first,last){
    const len=last-first,data=new DataView(new ArrayBuffer(44+len*2));
    const mark=(at,v)=>[...v].forEach((c,i)=>data.setUint8(at+i,c.charCodeAt(0)));
    const u32=(at,n)=>data.setUint32(at,n,true),u16=(at,n)=>data.setUint16(at,n,true);
    mark(0,'RIFF');u32(4,36+len*2);mark(8,'WAVEfmt ');u32(16,16);u16(20,1);u16(22,1);u32(24,44100);
    u32(28,88200);u16(32,2);u16(34,16);mark(36,'data');u32(40,len*2);
    for(let i=0;i<len;i++){
      const ramp=Math.min(1,i/32,(len-1-i)/128);
      data.setInt16(44+2*i,Math.round(32767*Math.min(1,Math.max(-1,samples[first+i]*ramp))),true);
    }
    return new Blob([data.buffer],{type:'audio/wav'});
  }
  async function trim(s,file,name){
    const C=window.OfflineAudioContext||window.webkitOfflineAudioContext;
    const source=await new C(1,1,44100).decodeAudioData(await file.arrayBuffer());
    if(!valid(s))return;
    if(source.duration<.025||source.duration>60)throw Error('Bitte Audio zwischen 25 ms und einer Minute auswählen.');
    const data=source.getChannelData(0);
    if(source.numberOfChannels>1){
      const other=source.getChannelData(1);
      for(let j=0;j<data.length;j++)data[j]=(data[j]+other[j])*.5;
    }
    const box=$('#recorder');
    $('#readTake').hidden=true;
    box.innerHTML='<canvas aria-hidden="true" width="730" height="128"></canvas>'+
      '<div class="trimCells">'+['Start','Ende'].map((l,i)=>'<label>'+l+' <output></output><input type="range" min="0" max="'+data.length+'" step="1" value="'+(i?Math.min(data.length,220500):0)+'"></label>').join('')+'</div>'+
      field('captureName','Sample-Name',name.slice(0,40),40)+
      '<div class="row"><button id="review" class="grow">'+icon('play')+'Vorhören</button><button id="retake" class="grow">Neu</button></div><button id="take" class="main">Übernehmen</button>';
    const canvas=box.querySelector('canvas'),ctx=canvas.getContext('2d');
    const [a,b]=box.querySelectorAll('input[type=range]');
    const wave=Array.from({length:365},(_,i)=>{
      let peak=0;
      for(let k=Math.floor(i*data.length/365);k<(i+1)*data.length/365;k++)peak=Math.max(peak,Math.abs(data[k]));
      return Math.max(2,peak*126);
    });
    function update(e){
      if(e?.target===a){
        a.value=Math.min(data.length-900,+a.value);
        b.value=Math.min(+a.value+220500,Math.max(+b.value,+a.value+900));
      }else{
        b.value=Math.max(900,+b.value);
        a.value=Math.max(+b.value-220500,Math.min(+a.value,+b.value-900));
      }
      s.preview?.pause();
      for(const input of [a,b])input.previousElementSibling.textContent=(input.value/44100).toFixed(3)+' s';
      ctx.clearRect(0,0,730,128);
      wave.forEach((h,i)=>{
        const x=i*data.length/365;
        ctx.fillStyle=x>=a.value&&x<b.value?'#be9eff':'#474655';
        ctx.fillRect(i*2,64-h/2,1.6,h);
      });
      $('#take').textContent=((b.value-a.value)/44100).toFixed(2)+' s übernehmen';
    }
    a.oninput=b.oninput=update;update();
    const blob=()=>encode(data,+a.value,+b.value);
    $('#retake').onclick=open;
    $('#review').onclick=()=>{
      s.preview?.pause();if(s.url)URL.revokeObjectURL(s.url);
      s.url=URL.createObjectURL(blob());s.preview=new Audio(s.url);s.preview.play().catch(error);
    };
    $('#take').onclick=async()=>{
      try{
        const reader=new FileReader(),title=$('#captureName').value.trim()||'Aufnahme';
        const sample=await new Promise((ok,no)=>{reader.onload=()=>ok(reader.result);reader.onerror=no;reader.readAsDataURL(blob())});
        if(!valid(s))return;
        const v=state(),lane=v.song.tracks[tr];
        delete lane.sampleId;lane.sample=sample;lane.sampleName=title;
        await load(v);msg('Sample übernommen · Tippe auf einen Schritt');
      }catch(e){error(e)}
    };
  }
  sheet.addEventListener('close',()=>{if(!sheet.open||modal!=='capture')close()});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&session?.monitor){close();closeSheet()}
  });
  window.addEventListener('pagehide',()=>{if(session){close();closeSheet()}});
  return {open};
})();
