// Local Playwright with every request intercepted, no public-host traffic.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||undefined});
 const events=[],errors=[],origin='https://wenjilab.com',mirror='https://home.wenjilab.com';
 try{
  const page=await browser.newPage({serviceWorkers:'block'});
  let failOnce=false;
  page.setDefaultTimeout(16000);
  const src=fs.readFileSync('dist/index.html','utf8').replace('if(fromRelease)checkCatalog();',
   "window.localTest={go:goto,paint:draw,paste:pasteDialog,summary:()=>counts(eligible(analysis().rows)),hidden:x=>{Object.defineProperty(document,'hidden',{configurable:true,value:x});document.dispatchEvent(new Event('visibilitychange'))}};");
  await page.route('**/*',async r=>{
   const u=new URL(r.request().url()),p=u.pathname;
   if([origin,mirror].includes(u.origin)&&r.request().isNavigationRequest())return r.fulfill({contentType:'text/html;charset=utf-8',body:src});
   if(u.origin===origin&&/^\/_wenji\/admin\/(?:members\/)?status$/.test(p))return r.fulfill({json:{active:false}});
   if(u.origin===origin&&p==='/_wenji/admin/ai/interview/status'){
    assert.deepEqual(r.request().postDataJSON(),{});return r.fulfill({json:{configured:false,enabled:false}})
   }
   if(u.origin===origin&&p==='/_wenji/admin/metrics/ingest'){
    const data=r.request().postDataJSON();
    if(r.request().headers()['x-wenji']!=='admin-v1'||r.request().headers().referer)errors.push('header');
    events.push(data);
    if(failOnce&&data.event==='interview'){failOnce=false;return r.fulfill({status:429,json:{ok:false}})}
    return r.fulfill({json:{ok:true}})
   }
   errors.push(p);return r.abort()
  });
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  const click=x=>page.locator(x).first().click(),act=a=>click('#pop [data-a="'+a+'"]'),wait=async kind=>{
   for(let n=0;n<80;n++){if(events.some(e=>e.event===kind))return;await page.waitForTimeout(50)}
   throw Error(kind+JSON.stringify(events))
  };
  const openOptions=async()=>{
   assert.equal(await page.locator('#app #visitChoice').count(),0);
   await click('#nav [data-a="localData"]');await click('#pop #visitChoice')
  };
  const paste=async n=>{
   await page.evaluate(()=>window.localTest.paste());
   await page.fill('#recordName','机密标识'+n);
   await page.fill('#rawText','护士：您咳嗽多久了？\n患者：有十年了。\n护士：痰是什么颜色？\n患者：黄痰。');
   await act('addRecord');await page.waitForFunction(()=>!document.querySelector('#pop').open)
  };
  await page.goto(mirror+'/evaluate');await page.waitForSelector('.welcome');assert.equal(await page.locator('#visitChoice').count(),0);
  assert.equal(events.length,0);assert.equal(await page.evaluate(()=>localStorage.getItem('wenji-usage-v1')),null);
  await page.goto(origin+'/');await wait('start');
  assert.equal(events.length,1);assert.equal(events[0].route,'home');assert.equal(events[0].seconds,0);
  assert.equal(events[0].automatic,true);assert(!Object.hasOwn(events[0],'consent'));
  // No interaction: the welcome animation is already counted.
  await wait('beat');assert(events.find(x=>x.event==='beat').seconds>=2);
  await page.waitForSelector('#intro',{state:'hidden'});
  await openOptions();assert(await page.isChecked('#visitYes'));assert(!await page.isChecked('#visitNumbers'));
  await act('visitOff');await wait('forget');assert.deepEqual(events.at(-1),{event:'forget',visitor:events[0].visitor});
  events.splice(0);await page.goto(origin+'/evaluate');await page.waitForSelector('.welcome');
  await paste(1);assert.equal(events.length,0); // A stored withdrawal survives reload.
  await page.evaluate(()=>localTest.go('evalHome'));await openOptions();
  assert.equal(await page.isChecked('#visitYes'),false);assert(await page.isDisabled('#visitNumbers'));
  await page.check('#visitYes');await act('visitSave');await wait('start');
  await paste(2);await page.evaluate(()=>localTest.go('home'));await wait('view');
  assert.equal(events.some(e=>e.event==='interview'),false);
  await page.waitForSelector('#homeClock');await openOptions();
  await page.check('#visitNumbers');await act('visitSave');await paste(3);await wait('interview');
  const first=events.find(e=>e.event==='interview'),totals=await page.evaluate(()=>localTest.summary());
  assert.deepEqual(Object.keys(first.summary).sort(),['id','turns','total','ok','partial','review','miss','stage','revision','test','general','absent','unknown'].sort());
  assert.equal(first.summary.turns,2);for(const k of ['ok','partial','review','miss'])assert.equal(first.summary[k],totals[k]);
  assert.equal(first.summary.total,totals.ok+totals.partial+totals.review+totals.miss);
  await page.evaluate(()=>{localTest.paint();localTest.paint()});
  assert.equal(events.filter(e=>e.event==='interview').length,1);
  await page.waitForTimeout(1100);
  await page.evaluate(()=>localTest.hidden(true));await wait('end');
  const end=events.at(-1);assert(end.seconds>=1);
  await page.waitForTimeout(1200);await page.evaluate(()=>{localTest.hidden(false);localTest.go('evalHome');localTest.hidden(true)});
  await page.waitForTimeout(150);assert(events.at(-1).seconds-end.seconds<=1);
  await page.evaluate(()=>localTest.hidden(false));
  await page.reload();await page.waitForSelector('#nav [data-a="localData"]');
  const starts=events.filter(e=>e.event==='start');assert.equal(starts.length,2);
  assert.equal(starts[0].visitor,starts[1].visitor);assert.notEqual(starts[0].session,starts[1].session);
  await openOptions();await act('visitOff');await wait('forget');
  assert.deepEqual(events.at(-1),{event:'forget',visitor:starts[0].visitor});
  await page.evaluate(()=>localTest.go('cases'));await page.waitForTimeout(200);
  assert.equal(events.at(-1).event,'forget');assert.doesNotMatch(JSON.stringify(events),/机密|咳嗽|患者|十年|黄痰|copd|https:/);
  events.splice(0);await page.evaluate(()=>localTest.go('evalHome'));await openOptions();
  await page.check('#visitYes');await page.check('#visitNumbers');await page.check('#visitTest');
  await act('visitSave');await wait('start');assert.equal(events[0].test,true);
  failOnce=true;await paste(4);await wait('interview');
  await page.waitForFunction(()=>document.querySelector('#visitQueue')?.textContent.includes('待重试'));
  const firstTry=events.find(e=>e.event==='interview');
  assert(firstTry.summary.test);assert.equal(firstTry.summary.revision,1);
  await page.reload();await page.evaluate(()=>localTest.go('evalHome'));await page.waitForSelector('#nav [data-a="localData"]');
  for(let n=0;n<80&&events.filter(e=>e.event==='interview').length<2;n++)await page.waitForTimeout(40);
  const retries=events.filter(e=>e.event==='interview');
  assert.equal(retries.length,2);assert.deepEqual(retries[1].summary,firstTry.summary);
  assert.notEqual(retries[1].session,firstTry.session);
  await page.waitForSelector('#visitQueue',{state:'hidden'});
  await openOptions();await act('visitOff');await wait('forget');
  assert(!await page.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith('wenji-usage-v1:assessment:'))));
  assert.doesNotMatch(JSON.stringify(events),/机密|咳嗽|患者|十年|黄痰|copd|https:/);
  // Every timer and hide/restore sequence must stay in the same visit.
  events.splice(0);await page.evaluate(()=>localStorage.removeItem('wenji-usage-v1'));
  await page.goto(origin+'/cases');await wait('start');assert.equal(events[0].route,'cases');
  await page.evaluate(()=>{localTest.hidden(true);window.dispatchEvent(new Event('pagehide'))});await wait('end');
  assert.equal(events.filter(e=>e.event==='end').length,1);
  await page.evaluate(()=>{localTest.hidden(false);window.dispatchEvent(new Event('pageshow'))});
  await page.waitForTimeout(100);assert.equal(events.filter(e=>e.event==='start').length,1);
  assert.deepEqual(errors,[]);console.log('PASS idle visits from intro, mirror, evaluation, summary only, visibility, 429 retry, reload, withdrawal and privacy')
 }catch(e){console.error(errors,e);process.exitCode=1}finally{await browser.close()}
})();
