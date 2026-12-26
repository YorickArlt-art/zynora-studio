// Run with node tests/studio-release.cjs. All requests stay in this checkout.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const origin='https://www.zynora-studio.com';
// Midnight in Berlin on 26 December, independent of the visitor's time zone.
const launch=Date.parse('2026-12-25T23:00:00Z');

async function tab(browser,{touch=false,reduce=false,serverTime=null}={}){
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:touch,hasTouch:touch,
    reducedMotion:reduce?'reduce':'no-preference',timezoneId:'America/New_York'});
  p.setDefaultTimeout(7500);
  const errors=[],requested=[];
  p.on('pageerror',err=>errors.push(err.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await p.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.hostname.endsWith('.supabase.co')){
      const {source}=await import('../supabase/functions/zynora-beta/sampler-source.mjs');
      return route.fulfill({json:{sampler:true,song_studio:false,source:url.pathname.endsWith('/bundle')?'const FACTORY_LOOP_ASSETS=[];\n'+source:undefined}});
    }
    if(url.origin!==origin)return route.abort();
    if(req.method()==='HEAD')return route.fulfill({status:200,headers:serverTime===null?{}:{Date:new Date(serverTime).toUTCString()}});
    if(/^\/song-studio\/(audio\/|(?:sounds|engine|actions|ui)\.js$)/.test(url.pathname))requested.push(url.pathname);
    const file=path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
    return file.startsWith(root+path.sep)&&fs.existsSync(file)?route.fulfill({path:file}):route.fulfill({status:404});
  });
  if(touch)await p.addInitScript(()=>{
    localStorage.setItem('zynora-language','de');
    localStorage.setItem('zynora-cookie-notice-v1','acknowledged');
    localStorage.setItem('zynora-storage-notice-v1','accepted');
  });
  async function countdown(expected){
    await p.locator('#release').waitFor();
    const clock=await p.evaluate(()=>['hours','minutes','seconds'].map(k=>document.getElementById('release-'+k).innerText.trim()));
    assert.deepEqual(clock,expected.split(':'));
    assert.equal(await p.locator('#app,.step,#boot:visible').count(),0);
    assert.deepEqual(requested,[],'no studio code or audio during the countdown');
    assert.deepEqual(errors,[]);
  }
  async function editor(){
    await p.locator('#song-project-new').click();
    await p.waitForSelector('.step:visible');
    assert.equal(await p.locator('#release').count(),0);
    assert.equal(await p.locator('#z-song-launch').count(),1);
    assert.equal(requested.filter(f=>f.endsWith('/engine.js')).length,1);
    assert.deepEqual(errors,[]);
  }
  return {p,countdown,editor,errors};
}

(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
  try{
    // A wrong local clock must not skip the launch while the site has a Date header.
    const menu=await tab(browser,{touch:true,reduce:true,serverTime:launch-3_723_000});
    const p=menu.p;
    await p.clock.setFixedTime(new Date(launch+60_000));
    await p.goto(origin+'/#studio');
    // Check the picker after the sampler bundle has inserted its own toolbar and styles.
    await p.locator('#choose-sampler:enabled:not([aria-busy])').waitFor();
    await p.evaluate(()=>document.fonts.ready);
    for(const [width,height] of [[320,568],[390,665],[568,320],[844,390],[768,1024],[1440,900]]){
      await p.setViewportSize({width,height});
      assert.ok(await p.evaluate(()=>{
        const dialog=document.querySelector('#studio-dialog');
        return dialog.scrollWidth<=dialog.clientWidth && ['choose-sampler','choose-songstudio','choose-tutorial'].every(id=>{
          const el=document.getElementById(id);
          const {x,y,width,height,right,bottom}=el.getBoundingClientRect();
          return x>=0 && y>=0 && right<=innerWidth && bottom<=innerHeight && height>=44 &&
            el.contains(document.elementFromPoint(x+width/2,y+height/2));
        });
      }),'all studio choices in view and tappable at '+width+'×'+height);
    }
    await p.setViewportSize({width:390,height:844});
    await p.locator('#choose-songstudio').click();
    await menu.countdown('01:02:03');
    await p.keyboard.press('Space');
    assert.equal(await p.locator('#release').evaluate(el=>el.getAnimations({subtree:true}).some(a=>a.effect.getTiming().iterations===Infinity)),false);
    for(const [width,height] of [[320,568],[844,390],[768,1024],[1440,900]]){
      await p.setViewportSize({width,height});
      assert.ok(await p.evaluate(()=>{
        const bounds=['release-hours','release-minutes','release-seconds','release-back'].map(id=>document.getElementById(id).getBoundingClientRect());
        return document.documentElement.scrollWidth<=innerWidth&&bounds.every(b=>b.width>0&&b.left>=-1&&b.right<=innerWidth+1);
      }),'countdown fits at '+width+'×'+height);
    }
    await p.setViewportSize({width:390,height:844});
    await p.locator('#release-back').click();
    await p.locator('#studio-menu').waitFor();
    assert.equal(new URL(p.url()).hash,'#studio');
    await p.locator('#choose-sampler').click();
    await p.locator('#zp-library').waitFor();
    assert.deepEqual(menu.errors,[]);
    await p.close();

    // On a direct link without a Date header, use the device clock.
    const waiting=await tab(browser);
    await waiting.p.clock.install({time:new Date(launch-60_000)});
    await waiting.p.clock.pauseAt(new Date(launch-2_000));
    await waiting.p.goto(origin+'/song-studio/index.html');
    await waiting.countdown('00:00:02');
    assert.equal(await waiting.p.evaluate(()=>localStorage.length),0,'no saved state needed or written for first visit');
    await waiting.p.clock.runFor(1_000);
    await waiting.countdown('00:00:01');
    await waiting.p.clock.runFor(1_050);
    await waiting.p.clock.resume();
    await waiting.editor();
    await waiting.p.keyboard.press('Space');
    await waiting.p.waitForFunction(()=>playing);
    await waiting.p.keyboard.press('Space');
    await waiting.p.waitForFunction(()=>!playing);
    assert.deepEqual(waiting.errors,[]);
    await waiting.p.close();

    const opened=await tab(browser);
    await opened.p.clock.setFixedTime(new Date(launch));
    await opened.p.goto(origin+'/song-studio/');
    await opened.editor();
    console.log('Song Studio release time, layouts, sampler access, automatic opening and direct links passed.');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
