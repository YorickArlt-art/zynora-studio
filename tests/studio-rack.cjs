// Run with node tests/studio-rack.cjs. No requests leave the local checkout.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..'),origin='https://www.zynora-studio.com';
(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
  try{
    for(const [width,height,touch] of [[390,844,true],[1280,790,false]]){
      const p=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch,reducedMotion:'reduce'});
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin!==origin)return route.abort();
        const file=path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
        return file.startsWith(root+path.sep)&&fs.existsSync(file)?route.fulfill({path:file}):route.fulfill({status:404});
      });
      const hit=q=>touch?p.locator(q).tap():p.locator(q).click();
      const cell=(i,k)=>'.zr-pad[data-lane="'+i+'"][data-col="'+k+'"]';
      const row=i=>p.evaluate(i=>part().patterns[i],i);
      await p.clock.setFixedTime(new Date('2026-12-25T23:00:01Z'));
      await p.goto(origin+'/song-studio/');
      await p.locator('#song-project-new').click();
      await p.waitForSelector('.step:visible');
      await hit('[data-a=rack]');
      assert.equal(await p.locator('.zr-pad').count(),96);
      await hit(cell(0,0));await hit(cell(1,2));
      await hit('.zr-boost');await hit(cell(1,2));await hit('.zr-boost');
      assert.equal((await row(1))[2],2);
      await hit('.zr-fit');
      assert.ok(await p.locator('.zr-screen').evaluate(el=>el.clientWidth===el.scrollWidth));
      await hit(cell(2,15));
      await hit('[data-a=play]');
      await p.waitForSelector('.zr-pad.zr-now');
      await hit('[data-a=reset]');
      assert.equal((await row(0))[0],1);assert.equal((await row(2))[15],1);
      await hit('.zr-clear');assert.ok((await row(2)).every(v=>v===0));
      await hit('[data-a=undo]');assert.equal((await row(2))[15],1);
      if(!touch){
        const a=await p.locator(cell(0,1)).boundingBox(),b=await p.locator(cell(0,7)).boundingBox();
        await p.mouse.move(a.x+5,a.y+5);await p.mouse.down();
        await p.mouse.move(b.x+5,b.y+5,{steps:4});await p.mouse.up();
        assert.deepEqual((await row(0)).slice(0,8),Array(8).fill(1));
        await hit('[data-a=undo]');
        assert.deepEqual((await row(0)).slice(0,8),[1,0,0,0,0,0,0,0]);
      }
      await hit('.zr-label[data-listen="1"]');await hit('[data-a=steps]');
      assert.equal(await p.locator('.step.hot[data-i="2"]').count(),1);
      assert.deepEqual(errors,[]);
      console.log('Rack input, accents, playback, fit, clear and undo passed at '+width+'px');
      await p.close();
    }
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
