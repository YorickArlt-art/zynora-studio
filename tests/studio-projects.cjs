// Run with node tests/studio-projects.cjs. All song data stays in isolated browser contexts.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..'),origin='https://www.zynora-studio.com';
const url=origin+'/song-studio/';

async function setup(browser){
  const context=await browser.newContext({viewport:{width:390,height:695},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  const p=await context.newPage();
  const errors=[];
  p.setDefaultTimeout(7500);
  p.on('pageerror',e=>errors.push(e.message));
  await context.route('**/*',route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin!==origin)return route.abort();
    if(req.method()==='HEAD')return route.fulfill({status:200,headers:{Date:'Sat, 26 Dec 2026 10:00:00 GMT'}});
    if(u.pathname==='/seed')return route.fulfill({contentType:'text/html',body:'<!doctype html><script src="/song-studio/engine.js"></script>'});
    const f=path.resolve(root,'.'+u.pathname+(u.pathname.endsWith('/')?'index.html':''));
    return f.startsWith(root+path.sep)&&fs.existsSync(f)?route.fulfill({path:f}):route.fulfill({status:404});
  });
  const projects=p.locator('#song-projects [data-project-action=open]');
  const row=name=>projects.filter({hasText:name});
  const action=a=>p.locator('[data-a="'+a+'"]').first().tap();
  async function home(count){
    await p.locator('#song-project-new').waitFor();
    await p.waitForFunction(count=>document.querySelectorAll('#song-projects [data-project-action=open]').length===count,count);
    assert.equal(await p.locator('#app').isVisible(),false);
  }
  async function editor(){
    await p.waitForSelector('.step:visible');
    assert.equal(await p.locator('#song-projects').isVisible(),false);
    assert.equal(await p.locator('[data-a=undo]').isDisabled(),true,'undo belongs to this editor session');
    assert.equal(await p.locator('[data-a=redo]').isDisabled(),true);
  }
  async function open(name){
    await row(name).tap();
    await editor();
    assert.equal(await p.evaluate(()=>song.name),name);
  }
  async function options(name){
    const id=await row(name).getAttribute('data-id');
    await p.locator('[data-project-action=options][data-id="'+id+'"]').tap();
    await p.locator('#projectName').waitFor();
  }
  const back=async count=>{await p.locator('.backStudio').tap();await home(count)};
  const finish=async()=>{assert.deepEqual(errors,[]);await context.close()};
  return {p,projects,row,home,editor,action,open,options,back,finish};
}

async function editAndSwitch(browser){
  const {p,projects,row,home,editor,action,open,options,back,finish}=await setup(browser);
  const a='Kick & Bass',b='Spur B';
  const step=i=>p.locator('.step[data-i="'+i+'"]').tap();
  const snapshot=()=>p.evaluate(()=>[song.name,song.bpm,part().patterns[0].flatMap((v,i)=>v?[i]:[])]);
  async function write(name,bpm,i){
    await editor();
    assert.ok(await p.evaluate(()=>song.sections.length===1 && !part().patterns.flat().some(Boolean)),'new songs start empty');
    await action('project');await p.fill('#title',name);await action('rename');
    await action('tempo');await p.fill('#bpm',String(bpm));await action('saveTempo');
    await step(i);
    assert.deepEqual(await snapshot(),[name,bpm,[i]]);
  }

  await p.goto(url);await home(0);
  const slots=p.locator('#song-projects [data-project-action=new]:not(#song-project-new)');
  assert.equal(await slots.count(),10);
  await p.locator('#song-project-new').tap();
  await write(a,182,0);await back(1);
  await slots.first().tap();
  await write(b,155,4);
  await p.reload();await editor();
  assert.deepEqual(await snapshot(),[b,155,[4]],'reload while editing restores this project');
  await p.goBack();await home(2);
  await p.goForward();await editor();
  assert.deepEqual(await snapshot(),[b,155,[4]]);
  await action('project');await action('library');await home(2);
  await p.reload();await home(2);
  assert.notEqual(await row(a).getAttribute('data-id'),await row(b).getAttribute('data-id'));
  await open(a);
  assert.deepEqual(await snapshot(),[a,182,[0]]);
  await step(8);await action('undo');
  assert.deepEqual(await snapshot(),[a,182,[0]]);
  await action('redo');await back(2);
  await open(b);assert.deepEqual(await snapshot(),[b,155,[4]]);
  await back(2);
  await open(a);assert.deepEqual(await snapshot(),[a,182,[0,8]]);
  await back(2);

  const renamed='Mein erster Hardtekk Beat';
  await options(b);await p.fill('#projectName',renamed);await action('renameProject');
  await row(renamed).waitFor();
  const ids=()=>projects.evaluateAll(rows=>rows.map(r=>r.dataset.id));
  const originals=await ids();
  await options(renamed);await action('duplicateProject');await home(3);
  const copy=(await ids()).find(id=>!originals.includes(id));
  assert.ok(copy,'duplicate gets a separate key');
  await p.locator('[data-project-action=open][data-id="'+copy+'"]').tap();await editor();
  assert.deepEqual((await snapshot()).slice(1),[155,[4]]);
  await step(7);await back(3);
  await p.locator('[data-project-action=options][data-id="'+copy+'"]').tap();
  await action('removeProject');
  await p.locator('[data-a=deleteProject]').waitFor();
  assert.equal(await projects.count(),3,'delete needs explicit confirmation');
  await action('deleteProject');await home(2);
  await p.reload();await home(2);
  assert.deepEqual((await ids()).sort(),originals.sort());
  await open(renamed);assert.deepEqual(await snapshot(),[renamed,155,[4]]);
  const data=await p.evaluate(()=>JSON.stringify({format:'zynora-song-1',song:{...song,name:'Datei'}}));
  await back(2);
  const [file]=await Promise.all([p.waitForEvent('filechooser'),p.locator('[data-project-action=import]').tap()]);
  await file.setFiles({name:'Datei.zynora.json',mimeType:'application/json',buffer:Buffer.from(data)});
  await action('open');await editor();
  assert.deepEqual(await snapshot(),['Datei',155,[4]]);
  await back(3);
  const imported=await ids();
  assert.ok(originals.every(id=>id && imported.includes(id)),'import preserved both existing songs');
  await finish();
}

async function staleTab(browser){
  const {p,home,editor,finish}=await setup(browser);
  await p.goto(url);await home(0);
  await p.locator('#song-project-new').tap();await editor();
  const id=await p.evaluate(()=>history.state.songProject);
  const old=await p.context().newPage();
  old.setDefaultTimeout(7500);
  await old.goto(url);
  await old.locator('[data-project-action=open]').tap();
  await old.waitForSelector('.step:visible');
  await p.locator('.step[data-i="7"]').tap();
  await p.waitForFunction(async id=>(await ZProjectStore.read(id)).song.sections[0].patterns[0][7],id);
  // Two edits in the same event loop turn queue two saves before IndexedDB
  // reports the stale revision. Neither save may overwrite the first tab.
  await old.evaluate(()=>{
    document.querySelector('.step[data-i="12"]').click();
    document.querySelector('.step[data-i="13"]').click();
  });
  await old.locator('.backStudio').tap();
  await old.locator('[data-a=recoverSong]').tap();
  await old.locator('#sheet').waitFor({state:'hidden'});
  const copy=await old.evaluate(()=>history.state.songProject);
  assert.notEqual(copy,id);
  const beats=key=>p.evaluate(async id=>{
    const {song}=await ZProjectStore.read(id);
    return song.sections[0].patterns[0].flatMap((value,i)=>value?[i]:[]);
  },key);
  assert.deepEqual(await beats(id),[7]);
  assert.deepEqual(await beats(copy),[12,13]);
  await finish();
}

async function migrate(browser,edited){
  const {p,home,open,back,finish}=await setup(browser);
  await p.goto(origin+'/seed');
  // Simulate the last single-draft release. One changed step must preserve the draft.
  await p.evaluate(edited=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('zynora-song-lab',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('studio');
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result,tx=db.transaction('studio','readwrite'),store=tx.objectStore('studio');
      const draft=ZAudio.demo();
      if(edited)draft.sections[0].patterns[0][1]=1;
      store.put(draft,'draft');
      const archived={...ZAudio.demo(),name:'Aufnahme 01',bpm:166};
      store.put(archived,'copy:old');
      store.put({id:'old',name:archived.name,bpm:166,tracks:6,created:1670000000000},'meta:old');
      tx.oncomplete=()=>{db.close();resolve()};
      tx.onabort=()=>reject(tx.error);
    };
  }),edited);
  const count=edited?2:1;
  await p.goto(url);await home(count);
  await p.reload();await home(count);
  await open('Aufnahme 01');
  assert.equal(await p.evaluate(()=>song.bpm),166);
  await back(count);
  if(edited){
    await open('Nachtschicht');
    assert.equal(await p.evaluate(()=>part().patterns[0][1]),1);
  }
  await finish();
}

(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--mute-audio']});
  try{
    await editAndSwitch(browser);
    await staleTab(browser);
    await migrate(browser,true);
    await migrate(browser,false);
    console.log('Song projects, history, independent edits, duplicate/delete, conflicts and legacy drafts passed.');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
