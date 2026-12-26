// Run with node tests/studio-piano.cjs. Use the actual studio and Web Audio in an isolated tab.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..'),origin='https://www.zynora-studio.com';
(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
  try{
    const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      const file=path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
      return file.startsWith(root+path.sep)&&fs.existsSync(file)?route.fulfill({path:file}):route.fulfill({status:404});
    });
    await p.addInitScript(()=>{
      window.rates=[];
      const start=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(...args){
        window.rates.push(this.playbackRate.value);
        return start.apply(this,args);
      };
    });
    const tap=q=>p.locator(q).tap();
    const cell=(i,n)=>'.zp-cell[data-step="'+i+'"][data-pitch="'+n+'"]';
    const bar=()=>p.evaluate(()=>[part().patterns[0].slice(0,3),part().pitches[0].slice(0,3)]);
    await p.clock.setFixedTime(new Date('2026-12-25T23:00:01Z'));
    await p.goto(origin+'/song-studio/');
    await p.locator('#song-project-new').click();
    await p.waitForSelector('.step:visible');
    await tap('[data-a=piano]');
    await tap(cell(0,0));await tap(cell(2,1));
    await tap('[data-zp=boost]');await tap(cell(2,1));
    assert.deepEqual(await bar(),[[1,0,2],[0,0,1]]);
    await tap('[data-zp=down]');
    assert.deepEqual(await bar(),[[1,0,2],[-1,0,0]]);
    await tap('[data-a=undo]');assert.deepEqual(await bar(),[[1,0,2],[0,0,1]]);
    await tap('[data-a=redo]');
    await tap('[data-a=steps]');assert.equal(await p.locator('.step.on').count(),2);
    await p.reload();await tap('[data-a=piano]');
    assert.deepEqual(await bar(),[[1,0,2],[-1,0,0]]);
    await p.waitForSelector(cell(0,-1)+'.zp-on');
    await tap('[data-a=play]');
    await p.waitForSelector('.zp-current');
    await p.waitForFunction(()=>window.rates.some(rate=>Math.abs(rate-2**(-1/12))<1e-5));
    await tap('[data-a=reset]');
    await tap('[data-zp=erase]');await tap(cell(0,-1));
    assert.deepEqual(await bar(),[[0,0,2],[0,0,0]]);
    assert.deepEqual(errors,[]);
    console.log('Piano Roll touch input, accents, transposition, undo, draft reload, playback and erase passed.');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
