// Run from the repo with node tests/studio-timeline.cjs. No production requests.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const origin='https://www.zynora-studio.com';

async function exercise(browser,width,mobile) {
  const page=await browser.newPage({viewport:{width,height:844},isMobile:mobile,hasTouch:mobile});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    const file=path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
    if(url.origin!==origin||!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.abort();
    return route.fulfill({path:file});
  });
  await page.clock.setFixedTime(new Date('2026-12-25T23:00:01Z'));
  await page.goto(origin+'/song-studio/index.html');
  await page.locator('#song-project-new').click();
  await page.waitForSelector('.step:visible');
  const el=sel=>page.locator(sel);
  const click=sel=>el(sel).click();
  const clip=(i,j)=>el('.clip[data-i="'+i+'"][data-j="'+j+'"]');
  const zoomIn='[data-a=zoomIn]', zoomOut='[data-a=zoomOut]';
  await el('.track.sel').waitFor();
  assert.equal(await el('.clip.filled').count(),0);
  assert.equal(await el('.zt-beats span').count(),4);
  const startWidth=(await clip(0,0).boundingBox()).width;
  await click(zoomIn);
  assert.ok((await clip(0,0).boundingBox()).width>startWidth*1.9);
  await click(zoomOut);
  assert.equal((await clip(0,0).boundingBox()).width,startWidth);

  await click('.step[data-i="0"]');
  await click('.step[data-i="4"]');
  assert.equal(await clip(0,0).locator('use').count(),3,'one initial bar and three repeats');
  // Give one note a chromatic offset. Check that the gesture retains it, and
  // that two differently sized sections line up with the time ruler.
  await page.evaluate(()=>{part().pitches[0][0]=-3;changed()});
  await click('#tools [data-a=add]');
  await el('#bars').fill('2');
  await click('[data-a=create]');
  if(await el(zoomOut).isEnabled())await click(zoomOut);
  const from=await clip(0,0).boundingBox(),to=await clip(1,1).boundingBox();
  assert.ok(Math.abs(from.width-to.width*2)<1);
  const fifth=el('.zt-beats span').nth(4);
  assert.ok(Math.abs((await fifth.boundingBox()).x-to.x)<1);
  const x=from.x+from.width/2,y=from.y+from.height/2;
  const u=to.x+to.width/2,v=to.y+to.height/2;
  if(mobile){
    const cdp=await page.context().newCDPSession(page);
    const touch=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
    await touch('touchStart',x,y);
    await el('.zt-badge').waitFor({timeout:3000});
    await touch('touchMove',u,v);
    await touch('touchEnd');
  }else{
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(u,v,{steps:5});
    await page.mouse.up();
  }
  assert.deepEqual(await page.evaluate(()=>[
    tr,sec,part().pitches[1][0],part().patterns[1][4],
    song.sections[0].patterns[0][4],part().patterns[1]!==song.sections[0].patterns[0]
  ]),[1,1,-3,1,1,true]);
  await click('[data-a=undo]');
  assert.equal(await page.evaluate(()=>song.sections[1].patterns[1].some(Boolean)),false);
  await click('[data-a=redo]');
  assert.equal(await page.evaluate(()=>song.sections[1].pitches[1][0]),-3);
  await el('.zt-beats span').nth(5).click();
  assert.equal(await page.evaluate(()=>held),5);

  await click('[data-a=addTrack]');
  await click('[data-a=makeLane][data-i="4"]');
  assert.equal(await el('.track').count(),7);
  assert.equal(await el('.clip').count(),14);
  const bottom=await el('.track.sel').boundingBox(),port=await el('#roll').boundingBox();
  assert.ok(bottom.y+bottom.height<=port.y+port.height+1);
  await click(zoomIn);
  await page.evaluate(()=>ZTimeline.reveal(1));
  assert.equal(await page.evaluate(()=>document.querySelector('#roll').scrollLeft>0),true);
  assert.ok(Math.abs((await el('.track.sel').boundingBox()).x-port.x)<1);
  assert.deepEqual(errors,[]);
  await page.close();
  console.log(width+'px timeline, bar scaling, zoom, drag copy, history, ruler and added track passed');
}

(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
  try{await exercise(browser,390,true);await exercise(browser,1280,false)}
  finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
