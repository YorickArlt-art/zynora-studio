// Run with node tests/navigation.cjs. Use the local sampler bundle and an open release gate.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'), origin='https://www.zynora-studio.com';

async function run(browser){
  const p=await browser.newPage({viewport:{width:390,height:695},isMobile:true,hasTouch:true,locale:'de-DE'});
  p.setDefaultTimeout(10000);
  const errors=[];
  p.on('pageerror',err=>errors.push(err.message));
  const {source}=await import('../supabase/functions/zynora-beta/sampler-source.mjs');
  let holdBundle, offline=false;
  await p.route('**/*',async route=>{
    const req=route.request(), url=new URL(req.url());
    if(url.hostname.endsWith('.supabase.co')){
      if(offline)return route.abort();
      if(holdBundle&&url.pathname.endsWith('/bundle'))await holdBundle;
      const bundle=url.pathname.endsWith('/bundle')?'const FACTORY_LOOP_ASSETS=[];\n'+source:undefined;
      return route.fulfill({json:{sampler:true,song_studio:false,source:bundle}});
    }
    if(url.origin!==origin)return route.abort();
    if(req.method()==='HEAD')return route.fulfill({status:200,headers:{Date:'Sun, 27 Dec 2026 12:00:00 GMT'}});
    const file=path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
    return file.startsWith(root+path.sep)&&fs.existsSync(file)?route.fulfill({path:file}):route.fulfill({status:404});
  });
  await p.addInitScript(()=>{
    localStorage.setItem('zynora-language','de');
    localStorage.setItem('zynora-cookie-notice-v1','acknowledged');
    localStorage.setItem('zynora-storage-notice-v1','accepted');
    Element.prototype.requestFullscreen=()=>{sessionStorage.setItem('fullscreen-requested','yes');return Promise.resolve()};
  });

  const tap=selector=>p.locator(selector).tap();
  const visible=selector=>p.locator(selector).waitFor();
  async function picker(){
    await visible('#studio-dialog[open] #studio-menu #choose-sampler:enabled:not([aria-busy])');
    await visible('#choose-tutorial');
    assert.equal(new URL(p.url()).hash,'#studio');
    assert.equal(await p.locator('[data-view="open"]:visible, #zp-library:visible').count(),0);
  }
  async function sampler(){
    await visible('#zp-library');
    assert.equal(new URL(p.url()).hash,'#sampler');
    assert.equal(await p.locator('#studio-menu').isVisible(),false);
  }
  async function home(){
    await p.locator('#studio-dialog').waitFor({state:'hidden'});
    await visible('.intro-actions [href="#studio"]');
    assert.ok(['','#home'].includes(new URL(p.url()).hash));
  }

  let release;
  holdBundle=new Promise(resolve=>{release=resolve});
  await p.goto(origin+'/');
  await tap('#menu-toggle');
  const appLink='#main-nav [href="#studio"]';
  assert.match(await p.locator(appLink).innerText(),/App öffnen/i);
  await tap(appLink);
  await visible('#choose-sampler[aria-busy]');
  await tap('#choose-sampler');
  await visible('#studio-dialog[data-entering-sampler] #studio-menu-status');
  assert.equal(new URL(p.url()).hash,'#sampler');
  release();
  await sampler();
  await tap('#studio-choices');
  await picker();
  assert.equal(await p.locator('#menu-toggle').getAttribute('aria-expanded'),'false');
  await tap('#choose-sampler');
  await sampler();
  await tap('#studio-choices');
  await picker();
  await tap('#choose-sampler');
  await sampler();
  await p.goBack();
  await picker();
  await p.goForward();
  await sampler();
  await p.goBack();
  await picker();
  await tap('#studio-dialog > .studio-header .dialog-close');
  await home();

  await tap('.intro-actions [href="#studio"]');
  await picker();
  await tap('#choose-songstudio');
  await visible('#song-projects #song-project-new');
  assert.equal(new URL(p.url()).pathname,'/song-studio/');
  await tap('#song-projects [data-project-action="back"]');
  await picker();
  await p.goBack();
  await home();

  // A direct link also puts the picker one step behind the list.
  await p.addInitScript(()=>Object.defineProperty(window,'navigation',{value:undefined}));
  await tap('#studio-news a[href="song-studio/"]');
  await visible('#song-project-new');
  await p.goBack();
  await picker();
  await p.goBack();
  await home();

  await tap('#studio-news a[href="song-studio/"]');
  await visible('#song-project-new');
  await tap('#song-projects [data-project-action="back"]');
  await picker();
  await p.goBack();
  await home();

  await p.goto(origin+'/#open');
  await picker();
  await p.reload();
  await picker();
  await tap('#choose-tutorial');
  await visible('[data-view="tutorial"]');
  await tap('[data-for="sampler"] a[href="#sampler"]');
  await sampler();
  await tap('#zp-new');
  await visible('#zp-editor-back');
  const id=await p.evaluate(()=>history.state.samplerProject);
  assert.ok(id);
  const tools='[data-phone-nav="tools"]';
  const closed=async()=>{
    await p.locator('dialog[data-phone-ui][open]').waitFor({state:'hidden'});
    assert.ok(await p.locator('#sampler-workspace').isVisible());
    assert.equal(await p.evaluate(()=>history.state.samplerProject),id);
  };
  await tap(tools);
  await tap('.phone-sheet [aria-label="Schließen"]');
  await closed();
  await tap(tools);
  await visible('.phone-sheet[open]');
  await p.touchscreen.tap(22,25);
  await closed();
  await tap(tools);
  await p.keyboard.press('Escape');
  await closed();
  // Browser Back can skip the native dialog cancel event on a phone.
  await tap(tools);
  await visible('.phone-sheet[open]');
  await p.goBack();
  await closed();
  await p.goBack();
  await sampler();
  await p.goForward();
  await visible('#zp-editor-back');
  await tap(tools);
  await tap('.phone-sheet-footer [data-project-back]');
  await sampler();
  assert.equal(await p.locator('dialog[data-phone-ui][open]').count(),0);
  await p.goForward();
  await visible('#zp-editor-back');
  await p.reload();
  await visible('#zp-editor-back');
  assert.equal(await p.evaluate(()=>history.state.samplerProject),id);
  await tap('#zp-editor-back');
  await sampler();
  await p.goForward();
  await visible('#zp-editor-back');
  assert.equal(await p.evaluate(()=>history.state.samplerProject),id);
  await tap('#studio-dialog > .studio-header .dialog-close');
  await visible('[data-view="tutorial"]');
  assert.equal(new URL(p.url()).hash,'#tutorial');

  await p.goto(origin+'/#sampler');
  await sampler();
  await tap('#studio-choices');
  await picker();
  await tap('#choose-sampler');
  await visible('#zp-loading');
  await tap('#studio-choices');
  await picker();
  await p.waitForTimeout(600);
  await picker();

  // An unsuccessful status check on a mobile reconnect is not a sign-out.
  const refresh=async()=>{
    const check=p.waitForRequest(r=>r.url().endsWith('/status'));
    await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await (await check).response();
  };
  await refresh();
  await tap('#choose-sampler');
  await sampler();
  offline=true;
  await refresh();
  await sampler();
  offline=false;
  await tap('#studio-choices');
  await picker();
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('fullscreen-requested')),null);
  assert.deepEqual(errors,[]);
  console.log('PASS mobile app navigation, sampler, Song Studio, tutorials and legacy links');
}

(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  try{await run(browser)}finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
