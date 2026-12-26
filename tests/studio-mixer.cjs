// Run with node tests/studio-mixer.cjs. All requests use this checkout.
// Measure Web Audio output and the exported PCM, without a sound card or mic.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const origin='https://www.zynora-studio.com';
(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
  try{
    const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
    p.setDefaultTimeout(8500);
    const errors=[];
    p.on('pageerror',err=>errors.push(err.message));
    await p.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      const f=path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
      return f.startsWith(root+path.sep)&&fs.existsSync(f)?route.fulfill({path:f}):route.fulfill({status:404});
    });
    const click=selector=>p.locator(selector).first().click();
    const wav=()=>p.evaluate(async()=>{
      const values=new Int16Array(await (await ZAudio.wav()).arrayBuffer(),44);
      let energy=0;
      for(const sample of values)energy+=sample*sample;
      return energy;
    });
    await p.clock.setFixedTime(new Date('2026-12-25T23:00:01Z'));
    await p.goto(origin+'/song-studio/');
    await p.locator('#song-project-new').click();
    await p.waitForSelector('.step:visible');
    await p.waitForSelector('#boot',{state:'detached'});
    await p.evaluate(()=>{part().bars=1;part().patterns[0].fill(1);sync();draw()});
    await click('[data-a=mix]');
    assert.equal(await p.locator('#mix .mcStrip').count(),6);
    await click('[data-a=play]');
    await p.waitForFunction(()=>parseFloat(document.querySelector('[data-meter="0"]').style.transform.slice(7))>.4);
    await click('#mix [data-a=mute][data-i="0"]');
    await p.waitForFunction(()=>{
      const a=new Float32Array(8);
      ZAudio.readPeaks(a);
      return a.every(n=>n===0);
    });
    await click('[data-a=metronome]');
    await p.waitForFunction(()=>{
      const a=new Float32Array(8);
      ZAudio.readPeaks(a);
      return a[6]>.001 && a[0]===0;
    });
    await click('[data-a=play]');
    assert.equal(await wav(),0,'The metronome stays out of the WAV');
    await click('#mix [data-a=mute][data-i="0"]');
    await click('#mix [data-a=solo][data-i="0"]');
    const baseline=await wav();
    assert.ok(baseline>0);
    const fader=p.locator('#mix [data-track="0"]');
    const {height}=await fader.boundingBox();
    await fader.tap({position:{x:10,y:15}});
    assert.ok(await p.evaluate(()=>song.tracks[0].volume>.6));
    await fader.tap({position:{x:10,y:height-10}});
    assert.ok(await p.evaluate(()=>song.tracks[0].volume<.35));
    await click('[data-a=undo]');await click('[data-a=undo]');
    assert.equal(await p.evaluate(()=>song.tracks[0].volume),.91);
    await click('[data-a=pan]');
    await fader.press('ArrowUp');
    assert.equal(await p.evaluate(()=>song.tracks[0].pan),.01);
    await fader.press('ArrowDown');
    assert.equal(await p.evaluate(()=>song.tracks[0].pan),0);
    await click('[data-fx="0"]');
    const set=(key,n)=>p.locator('#mix [data-param="'+key+'"]').evaluate((el,n)=>{
      el.value=n;
      el.dispatchEvent(new Event('input',{bubbles:true}));
      el.dispatchEvent(new Event('change',{bubbles:true}));
    },n);
    // Allow very small differences in rounding on repeated offline renders.
    for(const [key,n] of [['drive',91],['cutoff',340],['delay',65]]){
      await set(key,n);
      assert.ok(Math.abs((await wav())/baseline-1)>.001,key+' modifies the WAV');
      await click('[data-console=bypass]');
      assert.ok(Math.abs((await wav())/baseline-1)<.00001,key+' bypass restores dry audio');
      await click('[data-console=reset]');
      assert.ok(Math.abs((await wav())/baseline-1)<.00001,key+' resets');
    }
    await set('drive',100);await set('delay',33);await set('cutoff',360);
    await p.reload();
    await p.waitForSelector('#boot',{state:'detached'});
    const track=await p.evaluate(()=>song.tracks[0]);
    assert.deepEqual([track.drive,track.delay,track.cutoff],[1,.33,486]);
    // The full-height mixer keeps the channel controls and inserts together.
    await p.setViewportSize({width:1366,height:768});
    await p.waitForSelector('#mix .mcStack');
    await click('[data-fx="1"]');
    await set('drive',35);
    assert.deepEqual(await p.evaluate(()=>song.tracks.slice(0,2).map(t=>t.drive)),[1,.35]);
    assert.ok(await p.locator('[data-fx="1"] i.lit').isVisible());
    await click('[data-console=bypass]');
    assert.equal(await p.locator('[data-fx="1"] i.lit').count(),0);
    await p.evaluate(async()=>{
      ZAudio.play();
      const draft=structuredClone(song);
      for(let i=0;i<6;i++){
        draft.tracks.push({...draft.tracks[i],name:'Spur '+(i+7)});
        for(const section of draft.sections){
          section.patterns.push(section.patterns[i].slice());
          section.pitches.push(section.pitches[i].slice());
        }
      }
      await ZAudio.init(validate(draft));ZAudio.preview(11);
      await ZAudio.init(song);ZAudio.stop();
    });
    assert.deepEqual(errors,[]);
    console.log('Mixer levels, click, WAV effects, bypass, faders, history, draft and 12-channel graph passed.');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
