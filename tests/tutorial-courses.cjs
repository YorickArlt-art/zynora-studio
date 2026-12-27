// Run node tests/tutorial-courses.cjs. All requests are served from the checkout.
const {chromium} = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const origin = 'https://www.zynora-studio.com';
const launch = Date.parse('2026-12-26T00:00:00+01:00');
async function serve(route) {
  const request = route.request(), url = new URL(request.url());
  if (url.hostname.endsWith('.supabase.co')) return route.fulfill({json:{sampler:true}});
  if (url.origin !== origin) return route.abort();
  if (request.method() === 'HEAD') return route.fulfill({headers:{Date:new Date(launch+7200000).toUTCString()}});
  const file = path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
  if (!file.startsWith(root+path.sep) || !fs.existsSync(file)) return route.fulfill({status:404});
  const range = request.headers().range;
  if (!range || !file.endsWith('.mp4')) return route.fulfill({path:file});
  const [offset, limit] = range.slice(6).split('-').map(Number);
  const size = fs.statSync(file).size;
  const end = Math.min(offset+600000,limit||size-1,size-1);
  const body = Buffer.alloc(end-offset+1), fd = fs.openSync(file,'r');
  fs.readSync(fd,body,0,body.length,offset);
  fs.closeSync(fd);
  return route.fulfill({status:206,headers:{'accept-ranges':'bytes','content-range':`bytes ${offset}-${end}/${size}`,'content-type':'video/mp4'},body});
}

(async()=>{
  const browser = await chromium.launch({executablePath:'/usr/bin/chromium', args:['--no-sandbox','--mute-audio']});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', e=>errors.push(e.message));
    page.on('response', r=>{if(r.status()>=400) errors.push(r.url())});
    await page.route('**/*',serve);
    await page.addInitScript(()=>{
      localStorage.setItem('zynora-storage-notice-v1','accepted');
      localStorage.setItem('zynora-cookie-notice-v1','acknowledged');
      localStorage.setItem('zynora-language','de');
    });
    const video = page.locator('#lesson-film');
    await page.clock.setFixedTime(new Date(launch+7200000));
    await page.goto(origin);
    assert.equal(await page.locator('#studio-news time').getAttribute('datetime'),'2026-12-26T00:00:00+01:00');
    await page.locator('#studio-news').getByText('Song Studio öffnen',{exact:true}).waitFor();
    await page.locator('#studio-bulletin').click();
    await page.locator('.sn-links a[href="#tutorial/studio"]').click();
    await page.locator('.course-picker [data-course=studio][aria-current]').waitFor();
    assert.equal(await page.locator('#course-title').innerText(),'Dein erster Song');
    const guide = page.locator('#lesson-guide');
    await guide.locator('summary').click();
    await guide.locator('button strong').first().waitFor();
    assert.ok(await video.evaluate(v=>v.paused));
    assert.equal(await guide.locator('button strong').first().innerText(),'Ein Blick auf den Song');
    await guide.locator('button').nth(2).click();
    await page.waitForFunction(()=>{
      const v=document.querySelector('#lesson-film');
      return !v.paused && v.currentTime >= 13 && v.currentTime < 18;
    });
    await page.locator('[data-course=sampler]').click();
    await page.locator('[data-course=sampler][aria-current]').waitFor();
    assert.ok(await guide.isHidden());
    await page.locator('[data-course=studio]').click();
    for (const key of ['studio','sampler']) {
      const count = key === 'studio' ? 20 : 11;
      if (key === 'sampler') await page.locator('[data-course=sampler]').click();
      await page.locator(`[data-course=${key}][aria-current]`).waitFor();
      assert.equal(await page.locator('#lessons button').count(),count);
      assert.equal(await page.locator('.course-files:visible').getAttribute('data-for'),key);
      for (const link of await page.locator('.course-files:visible a[download]').all()) {
        assert.ok(fs.existsSync(path.join(root,await link.getAttribute('href'))));
      }
      for (const lang of ['en','de']) {
        await page.locator('#language-select').selectOption(lang);
        assert.equal(await page.locator('#lessons time').count(),count);
        if (key==='studio') {
          assert.equal(await page.locator('#lessons button span').last().innerText(),lang==='en'?'Tips and FAQs':'Tipps und häufige Fragen');
        }
        assert.match(await page.locator('#course-meta').innerText(),lang==='en'?/No narration/:/Ohne Sprecherstimme/);
        for (const width of [320,390,768,1440]) {
          await page.setViewportSize({width,height:844});
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+width);
          if(process.env.SHOTS && lang==='de' && key==='studio'){
            await page.evaluate(()=>document.fonts.ready);
            await page.screenshot({path:path.join(process.env.SHOTS,key+width+'.png')});
          }
        }
      }
      await page.setViewportSize({width:390,height:844});
      for(let i=1;i<=count;i++){
        const num=String(i).padStart(2,'0');
        const stem=key==='studio'?'studio/ZYNORA-Studio-':'ZYNORA-';
        const base=origin+'/tutorial/'+stem+num+'.';
        const chapter = page.locator('#lessons button').nth(i-1);
        await (i===1?page.locator('#lesson-play'):i===2?page.locator('#lesson-next'):chapter).click();
        await page.waitForFunction(url=>{
          const v=document.querySelector('#lesson-film');
          return v.currentSrc.startsWith(url)&&v.currentTime>.08&&!v.paused&&v.videoWidth===1080&&v.videoHeight===1920
        },base);
        const info=await video.evaluate(v=>{
          v.pause();
          const t=v.querySelector('track');
          t.track.mode='hidden';
          return [v.currentSrc,v.poster,t.src,v.duration];
        });
        assert.ok(info[1].startsWith(base+'jpg'));
        assert.ok(info[2].startsWith(base+'vtt'));
        assert.equal(await page.locator('#lesson-file').evaluate(a=>a.href),info[0]);
        assert.equal(await page.locator('#lessons button[aria-current]+a').evaluate(a=>a.href),info[0]);
        await page.waitForFunction(()=>document.querySelector('#lesson-film track').track.cues?.length>5);
        assert.equal(new URL(page.url()).hash,(key==='studio'?'#tutorial/studio/':'#tutorial/')+i);
        assert.equal(await page.locator('#lesson-next').isDisabled(),i===count);
        assert.equal(await page.locator('#lesson-prev').isDisabled(),i===1);
        if (key==='studio') {
          await guide.locator('summary').click();
          await guide.locator('button strong').first().waitFor();
          assert.equal(await guide.locator('button').count(),await video.evaluate(v=>v.querySelector('track').track.cues.length-2));
          assert.ok(await guide.locator('button strong').evaluateAll(nodes=>nodes.every(node=>node.textContent)));
          await guide.locator('summary').click();
        }
        const stamp=await chapter.locator('time').textContent();
        assert.ok(Math.abs(stamp.split(':').reduce((a,v)=>60*a+Number(v),0)-info[3])<1.01,stamp+' vs '+info[3]);
        console.log(key,num,stamp,'passed');
      }
    }
    await page.goto(origin+'/#tutorial/studio/7');
    await page.locator('#lessons button[aria-current]').getByText('07').waitFor();
    await page.locator('#lesson-prev').click();
    await page.waitForURL(/#tutorial\/studio\/6$/);
    await page.goto(origin+'/#tutorial/3');
    await page.locator('[data-course=sampler][aria-current]').waitFor();
    assert.equal(await page.locator('#lessons button[aria-current] small').innerText(),'03');
    assert.ok(await video.evaluate(v=>v.paused));
    const releaseTab = await browser.newPage({reducedMotion:'reduce'});
    await releaseTab.route('**/*',async r=>{
      if(r.request().method()==='HEAD')return r.fulfill({headers:{Date:new Date(launch-1000).toUTCString()}});
      return serve(r);
    });
    await releaseTab.clock.install({time:new Date(launch-60000)});
    await releaseTab.clock.pauseAt(new Date(launch-5000));
    await releaseTab.goto(origin);
    await releaseTab.getByText('View countdown',{exact:true}).waitFor({timeout:5000});
    await releaseTab.clock.fastForward(1100);
    await releaseTab.getByText('Song Studio is here',{exact:true}).waitFor({timeout:5000});
    assert.equal(await releaseTab.locator('.sn-links a:first-child').getAttribute('href'),'song-studio/');
    assert.equal(await releaseTab.locator('[data-news=action]').textContent(),'Open Song Studio');
    await releaseTab.close();
    assert.deepEqual(errors,[]);
  } finally {await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
