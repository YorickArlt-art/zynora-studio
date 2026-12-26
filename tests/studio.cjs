// Run with node tests/studio.cjs. All requests are intercepted in an isolated browser.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const origin='https://www.zynora-studio.com';
(async()=>{
 const {source}=await import('../supabase/functions/zynora-beta/sampler-source.mjs');
 const loops=fs.readdirSync(path.join(root,'assets/factory-loops')).filter(f=>f.endsWith('.mp3'))
   .map(f=>({name:f,id:f.slice(0,-4),category:'Loops',url:origin+'/assets/factory-loops/'+f}));
 const bundle='const FACTORY_LOOP_ASSETS='+JSON.stringify(loops)+';\n'+source;
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  const errors=[];
  let downloads=0;
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.hostname.endsWith('.supabase.co')){
      return route.fulfill({json:{sampler:true,song_studio:false,source:url.pathname.endsWith('/bundle')?bundle:undefined}});
    }
    if(url.origin!==origin)return route.abort();
    if(url.pathname.startsWith('/song-studio/audio/'))downloads++;
    const file=path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
    return file.startsWith(root+path.sep)&&fs.existsSync(file)?route.fulfill({path:file}):route.fulfill({status:404});
  });
  await p.addInitScript(()=>{
    localStorage.setItem('zynora-language','de');
    localStorage.setItem('zynora-cookie-notice-v1','acknowledged');
    localStorage.setItem('zynora-storage-notice-v1','accepted');
    Element.prototype.requestFullscreen=()=>{throw Error('Automatic fullscreen')};
  });
  const click=sel=>p.locator(sel).first().click();
  const menu=()=>p.waitForSelector('#studio-menu:visible');
  await p.clock.setFixedTime(new Date('2026-12-25T23:00:01Z'));
  await p.goto(origin+'/#open');
  await menu();assert.equal(new URL(p.url()).hash,'#studio');
  await click('#choose-sampler');await p.waitForSelector('#zp-library:visible');
  await click('#studio-choices');await menu();
  await click('#choose-sampler');await click('#zp-new');
  await click('#z-pad-launch');
  await p.waitForSelector('[data-pad="0"][data-z-focus]');
  await click('#z-coach .z-end');
  await p.locator('[data-pad="0"]').click({delay:650});
  await click('#zb-bank');
  await p.waitForSelector('.zb-row:visible');
  assert.equal(downloads,0);
  const seen=new Set();
  for(let i=0;i<21;i++){
    for(const id of await p.locator('.zb-row').evaluateAll(rows=>rows.map(r=>r.dataset.sample)))seen.add(id);
    if(i<20)await p.locator('.zb-nav button').last().click();
  }
  assert.equal(seen.size,670);
  await p.locator('#ht-search').fill('Haze');
  await click('.zb-row button:first-child');
  await p.waitForFunction(()=>document.querySelector('#zb-note').textContent.includes('▶'));
  await click('.zb-row button:last-child');
  await p.waitForFunction(()=>document.querySelector('[data-pad="0"] strong').textContent==='Haze');
  assert.equal(downloads,1);
  await p.goBack();await p.waitForSelector('#zp-library:visible');
  await p.goBack();await menu();
  await click('#choose-sampler');await click('.zp-open');await p.waitForSelector('#ht-pads:visible');
  assert.equal(await p.locator('[data-pad="0"] strong').innerText(),'Haze');
  await p.goBack();await p.waitForSelector('#zp-library:visible');
  await p.goBack();await menu();
  await click('#choose-songstudio');await click('#song-project-new');await p.waitForSelector('.step');
  const empty=()=>p.evaluate(()=>song.sections.length===1&&song.sections[0].patterns.flat().every(s=>!s));
  assert.ok(await empty());
  await click('#z-song-launch');await click('#z-coach .z-forward');
  await p.waitForSelector('.step[data-z-focus]');
  assert.equal(await p.locator('.step[data-z-focus]').count(),4);
  for(let i=1;i<17;i++){
    await p.waitForSelector('#z-coach .z-which');
    assert.equal(await p.locator('#z-coach .z-which').textContent(),'LIVE · '+(i+1)+' / 17');
    assert.ok(await p.locator('[data-z-focus]:visible').count()>=1,'guide target '+i);
    await click('#z-coach .z-forward');
  }
  assert.ok(await empty());
  assert.equal(await p.locator('#z-coach').count(),0);
  await p.evaluate(()=>{song=ZAudio.demo();store()});
  // The legacy starter filter only applies to 'draft', not explicit projects.
  await p.reload();await p.waitForSelector('.step');
  assert.equal(await p.evaluate(()=>song.name),'Nachtschicht');
  await p.evaluate(()=>{song=ZAudio.demo();song.sections[0].patterns[0][1]=1;store()});
  await p.reload();await p.waitForSelector('.step');
  assert.equal(await p.evaluate(()=>song.sections[0].patterns[0][1]),1);
  await click('[data-a=project]');await click('[data-a=new]');await click('[data-a=replace]');
  await p.waitForSelector('#sheet[open]',{state:'hidden'});assert.ok(await empty());
  await click('.backStudio');await click('[data-project-action=back]');await menu();
  assert.deepEqual(errors,[]);
  console.log('Studio navigation, bank pagination, preview, project persistence and draft migration passed.');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
