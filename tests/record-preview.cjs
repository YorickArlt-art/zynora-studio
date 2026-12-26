// Local regression checks. All requests are intercepted. No external server or credentials.
const {chromium}=require('playwright');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'), origin='https://www.zynora-studio.com';
const assets=fs.readdirSync(root+'/assets/factory-loops').filter(f=>f.endsWith('.mp3')).map(f=>({id:f.slice(0,-4),name:f,category:'Loops',url:origin+'/assets/factory-loops/'+f}));
const widths=process.argv.slice(2).map(Number);
(async()=>{
 const {source}=await import(root+'/supabase/functions/zynora-beta/sampler-source.mjs');
 const bundle='const FACTORY_LOOP_ASSETS='+JSON.stringify(assets)+';\n'+source;
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 try{
 for(const width of (widths.length?widths:[390,1366])){
  const phone=width<1024,errors=[],loaded=[];
  const p=await browser.newPage({viewport:{width,height:844},hasTouch:phone,isMobile:phone,reducedMotion:'reduce'});
  p.setDefaultTimeout(35000);
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  await p.addInitScript(()=>{localStorage.setItem('zynora-storage-notice-v1','accepted');localStorage.setItem('zynora-cookie-notice-v1','acknowledged');});
  await p.addInitScript(()=>{
   const start=AudioBufferSourceNode.prototype.start;
   window.padOffsets=[];
   window.previewOffsets=[];
   AudioBufferSourceNode.prototype.start=function(...args){
    const events = this.buffer.duration > 10 ? window.previewOffsets : window.padOffsets;
    events.push(args[1]);
    return start.apply(this,args);
   };
  });
  await p.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.hostname.endsWith('.supabase.co'))return r.fulfill({json:{sampler:true,song_studio:false,...(u.pathname.endsWith('/bundle')?{source:bundle}:{})}});
   if(u.origin!==origin)return r.abort();
   const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
   if(!f.startsWith(root+'/')||!fs.existsSync(f))return r.fulfill({status:404});
   if(/\.(mp4|wav|mp3)$/.test(f))loaded.push(f);
   return r.fulfill({path:f});
  });
  const loc=s=>p.locator(s).first(),click=s=>loc(s).click();
  async function checkLayout(name) {
   await p.evaluate(()=>document.fonts.ready);
   const failures=await p.evaluate(()=>{
    const problems=[];
    if(document.documentElement.scrollWidth>innerWidth+1)problems.push('overflow '+document.documentElement.scrollWidth+' / '+innerWidth);
    const rects=[];
    const picker=document.querySelector('#studio-dialog[open]');
    const controls=picker?['.studio-header h2','#zs-settings-opener','.studio-header .dialog-close']:['.wordmark','#menu-toggle','.locale','#site-appearance',...['home','studio','tutorial','profile'].map(x=>'[data-page="'+x+'"]')];
    for(const s of controls){
     const e=picker?picker.querySelector(s):document.querySelector('.header '+s);if(!e)continue;
     const b=e.getBoundingClientRect();if(!b.width||!b.height)continue;
     if(b.left< -1||b.right>innerWidth+1||b.top< -1||b.bottom>innerHeight+1)problems.push(s+' outside header');
     for(const [j,c] of rects)if(Math.min(b.right,c.right)-Math.max(b.left,c.left)>2&&Math.min(b.bottom,c.bottom)-Math.max(b.top,c.top)>2)problems.push(s+' overlaps '+j);
     rects.push([s,b]);
    }
    return problems;
   });
   if(!process.env.FAST)await p.screenshot({path:'/tmp/ux-'+width+'-'+name+'.png'});
   assert.deepEqual(failures,[],name+' '+width+': '+failures.join(', '));
  }
  async function nav(route){
   if(phone)await click('#menu-toggle');
   await click('#main-nav [data-page="'+route+'"]');
   await loc('main > [data-view="'+route+'"]').waitFor();
   assert.equal(await loc('#main-nav [data-page="'+route+'"]').getAttribute('aria-current'),'page');
   if(phone)assert.equal(await loc('#menu-toggle').getAttribute('aria-expanded'),'false');
  }
  await p.goto(origin+'/',{waitUntil:'domcontentloaded'});await checkLayout('en');
  await p.selectOption('#language-select','de');assert.equal(await loc('html').getAttribute('lang'),'de');
  await checkLayout('de');assert.deepEqual(loaded,[],'no media requests until play');
  if(phone){
   await click('#menu-toggle');await loc('#main-nav').waitFor();
   await checkLayout('menu');await p.keyboard.press('Escape');
   assert.equal(await loc('#menu-toggle').getAttribute('aria-expanded'),'false');
   assert.equal(await p.evaluate(()=>document.activeElement.id),'menu-toggle');
  }
  assert(await loc('#preview-toggle').isVisible());
  {
   await click('[data-pattern="07"]');
   await loc('#record-preview.is-playing').waitFor();
   assert.equal(await p.evaluate(()=>window.previewOffsets[0]),64*60/175,'cold start at Drop');
   await click('#preview-toggle');
   await click('[data-pattern="02"]');
   await p.waitForFunction(()=>window.previewOffsets.length===2);
   assert.equal(await p.evaluate(()=>window.previewOffsets[1]),0);
   assert.equal(await loc('#preview-toggle').getAttribute('aria-pressed'),'true');
   await click('[data-pattern="06"]');
   await p.waitForFunction(()=>window.previewOffsets.length===3);
   assert.equal(await p.evaluate(()=>window.previewOffsets[2]),32*60/175,'build-up starts on bar nine');
  }
  await nav('tutorial');await checkLayout('tutorial');
  assert.equal(await loc('#preview-toggle').getAttribute('aria-pressed'),'false');
  assert.equal(await p.locator('#lessons a[download]').count(),11);
  assert.match(await loc('#course-title').textContent(),/Mein erster Hardtekk-Beat/);
  const practice = 'tutorial/Mein-erster-Hardtekk-Beat';
  const links = await p.locator('.course-files:visible a[download]').evaluateAll(items => items.map(a => a.getAttribute('href')));
  assert.deepEqual(links, ['.json','.pdf','.wav'].map(ext => practice + ext));
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, links[0]), 'utf8')).project.name, 'Mein erster Hardtekk-Beat');
  assert.equal(await loc('#lesson-file').getAttribute('download'), 'Mein-erster-Hardtekk-Beat-01.mp4');
  await nav('home');
  await click('.studio-path a[href="#tutorial/3"]');
  await p.waitForFunction(()=>new URL(document.querySelector('#lesson-film').src).pathname.endsWith('ZYNORA-03.mp4'));
  await nav('home');await click('#site-appearance');
  await loc('#zs-settings[open]').waitFor();await loc('#zs-style-2').check();await click('#zs-settings-close');
  await p.waitForFunction(()=>document.body.dataset.zsStyle==='2');
  await p.reload({waitUntil:'domcontentloaded'});assert.equal(await loc('html').getAttribute('lang'),'de');
  assert.equal(await loc('body').getAttribute('data-zs-style'),'2');await checkLayout('style2');
  const stage=()=>p.evaluate(()=>{
   const light=getComputedStyle(document.querySelector('.stage-light'),'::before');
   const title=getComputedStyle(document.querySelector('#intro h1 span'));
   return [title.animationName,light.animationName,light.getPropertyValue('--zs-stage-light').trim()];
  });
  assert.deepEqual(await stage(),['none','none','#226c63']);
  const matrix=await loc('#sleeve-ink').getAttribute('values');
  assert.equal(matrix.split(' ').length,20);
  assert.ok(matrix.split(' ').every(n=>Math.abs(Number(n))<=1.4),'sleeve coefficients use normalized RGB');
  await p.emulateMedia({reducedMotion:'no-preference'});
  assert.deepEqual(await stage(),['sampler-shine','light-rise','#226c63']);
  await p.emulateMedia({reducedMotion:'reduce'});
  await nav('profile');await loc('#profile-guest').waitFor();await nav('home');await checkLayout('kit');
  assert.equal(await p.locator('.kit-pads button').count(),8);
  assert.equal((await loc('.kit-pads button').textContent()).trim(),'Hardtekk Kick');
  const pad=loc('.kit-pads button');
  if(phone)await pad.tap();else await pad.click();
  await p.waitForFunction(()=>window.padOffsets.length>0);
  assert.deepEqual(await p.evaluate(()=>window.padOffsets),[0]);
  if(phone)await click('#menu-toggle');
  await click('#main-nav [data-page="studio"]');await loc('#choose-sampler:enabled:not([aria-busy])').waitFor();
  assert.equal(new URL(p.url()).hash,'#studio');
  if(phone)assert.equal(await loc('#menu-toggle').getAttribute('aria-expanded'),'false');
  await checkLayout('studio');
  await click('#choose-sampler');await loc('.zp-open').waitFor();
  await click('#zp-new');await loc('#ht-pads:visible').waitFor();
  if(phone){
   await click('[data-phone-nav="tools"]');
   await p.locator('.phone-tool-items button').filter({hasText:'Projekte'}).click();
  }
  await loc('#ht-starter').selectOption('hardtekk');
  await click(phone?'[data-phone-proxy="ht-load-starter"]':'#ht-load-starter');
  await p.waitForFunction(()=>!document.querySelector('#ht-load-starter').disabled);
  const saved=await p.evaluate(async()=>{
   const link=document.querySelector('#ht-download');
   link.addEventListener('click',e=>e.preventDefault(),{once:true});
   await document.querySelector('#ht-backup').onclick();
   const {project}=await (await fetch(link.href)).json();
   return {bpm:project.bpm,first:project.parts[0].sound,
    bars:project.chain.map(i=>project.patterns[i].length/16),
    clips:project.parts.filter(part=>part.sound.startsWith('import-bank-'))
     .map(part=>!!project.samples[part.sound]?.base64)};
  });
  assert.equal(saved.bpm,175);
  assert.equal(saved.first,'factory-0');
  assert.deepEqual(saved.bars,[8,8,16]);
  assert.ok(saved.clips.length>0&&saved.clips.every(Boolean),'Bank sounds travel with the preset');
  assert.deepEqual(errors,[]);await p.close();console.log(width+'px passed');
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1;});
