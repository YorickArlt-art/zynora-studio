// Run with node tests/studio-takes.cjs. Chromium supplies a simulated microphone.
// No device is opened and the page cannot reach the internet.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),origin='https://www.zynora-studio.com';
(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  try{
    const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
    p.setDefaultTimeout(5800);
    const errors=[];
    p.on('pageerror',err=>{errors.push(err.message);console.error(err.message)});
    await p.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      const f=path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
      return f.startsWith(root+path.sep)&&fs.existsSync(f)?route.fulfill({path:f}):route.fulfill({status:404});
    });
    await p.addInitScript(()=>{
      window.testStreams=[];
      const mic=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia=async constraints=>{
        const result=await mic(constraints);testStreams.push(result);return result;
      };
    });
    const tap=sel=>p.locator(sel).first().tap();
    const act=(a,attrs='')=>tap('[data-a="'+a+'"]'+attrs);
    const until=test=>p.waitForFunction(test);
    const info=()=>p.evaluate(()=>[song.tracks.length,song.sections.map(s=>s.bars),tr,sec]);
    await p.clock.setFixedTime(new Date('2026-12-25T23:00:01Z'));
    await p.goto(origin+'/song-studio/');
    await p.locator('#song-project-new').click();
    await p.waitForSelector('.step:visible');
    await act('step','[data-i="0"]');
    await act('split');await act('applySplit');
    assert.deepEqual(await info(),[6,[2,2],0,1]);
    await act('addTrack');await act('makeLane','[data-i="4"]');
    assert.deepEqual(await info(),[7,[2,2],6,1]);
    await act('pattern');await act('lane');await p.fill('#laneTitle','Lead II');await act('saveLane');
    await act('sound');
    await until(()=>document.querySelector('.hit .description b')?.textContent.includes('Rave'));
    assert.equal(await p.locator('#matches').textContent(),await p.evaluate(()=>ZLibrary.filter(x=>x.track===4).length+' Sounds'));
    await tap('.hit:nth-child(2) .listen');await tap('#commitSound');
    await until(()=>!sheet.open&&!!track().sampleId);
    await act('record');
    await tap('.livePad[data-pad-key="6"]');await tap('.livePad[data-pad-key="4"]');
    await act('record');
    const hits=()=>p.evaluate(()=>[playing,song.loop,part().patterns[6].filter(Boolean).length,part().patterns[4].filter(Boolean).length]);
    assert.deepEqual(await hits(),[false,null,1,1]);
    await act('undo');assert.deepEqual(await hits(),[false,null,0,0]);
    await act('redo');assert.deepEqual(await hits(),[false,null,1,1]);
    await act('steps');await act('mic');
    assert.equal(await p.evaluate(()=>testStreams.length),0);
    await tap('#askMic');await p.waitForSelector('#stopMic');
    await p.waitForTimeout(740);await tap('#stopMic');
    await p.waitForSelector('#take');
    await until(()=>testStreams.every(x=>!x.active));
    await p.fill('#captureName','Mein Take');await tap('#review');await tap('#take');
    await until(()=>!sheet.open&&track().sampleName==='Mein Take');
    const snapshot=()=>p.evaluate(()=>[song.tracks.length,song.tracks[6]?.name,song.tracks[6]?.sampleName,song.sections[1]?.patterns[6]?.filter(Boolean).length]);
    const saved=[7,'Lead II','Mein Take',1];
    assert.deepEqual(await snapshot(),saved);
    await act('project');await act('saveCopy');await p.fill('#copyName','Aufnahme 01');await act('pin');
    await until(()=>!sheet.open);
    await act('pattern');await act('lane');await act('removeLane');await act('confirmLane');
    assert.deepEqual(await info(),[6,[2,2],5,1]);
    await act('undo');await until(()=>song.tracks.length===7);
    assert.deepEqual(await snapshot(),saved);
    await act('project');await act('new');await act('replace');await until(()=>!sheet.open);
    assert.deepEqual(await info(),[6,[4],0,0]);
    await p.reload();await act('project');await act('library');
    const copy=p.locator('[data-project-action=open]').filter({hasText:'Aufnahme 01'});
    await copy.tap();await p.waitForSelector('.step:visible');assert.deepEqual(await snapshot(),saved);
    // Deleting another project must not remove this song's embedded take.
    await tap('.backStudio');await p.waitForSelector('#song-project-new');
    const original=p.locator('[data-project-action=options][aria-label="Optionen für Neuer Song"]');
    await original.tap();await act('removeProject');await act('deleteProject');
    await original.waitFor({state:'detached'});
    await copy.tap();await p.waitForSelector('.step:visible');
    await p.reload();await p.waitForSelector('.step');assert.deepEqual(await snapshot(),saved);
    await act('mic');await tap('#askMic');await p.waitForSelector('#stopMic');await act('close');
    await until(()=>testStreams.every(x=>!x.active));
    await act('share');
    for(const [a,ext] of [['wav','.wav'],['midi','.mid'],['json','.zynora.json']]){
      if(!await p.locator('#sheet[open]').count())await act('share');
      const [d]=await Promise.all([p.waitForEvent('download',{timeout:16000}),act(a)]);
      assert.ok(d.suggestedFilename().endsWith(ext));
      assert.ok(fs.statSync(await d.path()).size>64);
    }
    await act('close');
    assert.deepEqual(errors,[]);
    console.log('Touch selection, added tracks, recording, local copies, save/restore, WAV/MIDI/JSON passed.');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
