// Run after python3 build.py, with Playwright and Chromium installed:
// CHROMIUM_PATH=/usr/bin/chromium node tests/local.cjs
// Only the local build is served. Each test profile uses a fresh browser context.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const read = name => fs.readFileSync(path.join(__dirname, '..', 'dist', name));
const marker = read('data/index.json');
const catalog = 'data/catalog.' + JSON.parse(marker).revision + '.json';
const files = new Map([['/', read('index.html')], ['/data/index.json', marker], ['/' + catalog, read(catalog)]]);
// Reproduce the directory redirects that Pages serves on a direct visit.
const directory = path.join(__dirname, '..', 'dist');
for (const file of fs.readdirSync(directory, {recursive:true})) {
  if (path.basename(file) !== 'index.html' || file === 'index.html') continue;
  const route = '/' + path.dirname(file).split(path.sep).join('/');
  files.set(route, null);
  files.set(route + '/', read(file));
}
const failures = [];
const server = http.createServer((req, res) => {
  if (req.method !== 'GET' || !files.has(req.url)) {
    failures.push('unexpected local request ' + req.method + ' ' + req.url);
    res.writeHead(404).end();
    return;
  }
  if (files.get(req.url) === null) return res.writeHead(301, {Location:req.url+'/'}).end();
  res.writeHead(200, { 'Content-Type': req.url.endsWith('/') ? 'text/html; charset=utf-8' : 'application/json',
    'Cache-Control': 'no-store' }).end(files.get(req.url));
});
const title = '回归练习 · 原方案';
const custom = '自建病例 · 第二个方案';
const raw = '护生：您这几天咳痰吗？\n患者：有，痰黄。\n护生：痰量有变化吗？\n患者：我说不好，不过最近纸巾费得快。';
const note = '模拟复核记录 <仅限本人> & 第二轮';
const state = (page, value) => page.locator('#localStatus[data-state="' + value + '"]').waitFor({state:'attached'});
const action = (page, name, value, scope = '') =>
  page.locator(scope + ' [data-a="' + name + '"]' + (value === undefined ? '' : '[data-v="' + value + '"]')).first().click();
const saved = page => state(page, 'saved');

async function profile(browser, url, denyStorage = false) {
  const ctx = await browser.newContext({acceptDownloads:true, reducedMotion:'reduce', serviceWorkers:'block', viewport:{width:1440,height:960}});
  ctx.setDefaultTimeout(8000);
  ctx.on('page', page => page.on('pageerror', error => failures.push(error.message)));
  await ctx.route('**/*', route => {
    const req = route.request(), target = new URL(req.url());
    if (target.origin === url.origin && files.has(target.pathname) && !target.search &&
        req.method() === 'GET' && !req.postDataBuffer()) return route.continue();
    failures.push('blocked network request ' + req.method() + ' ' + req.url());
    return route.abort();
  });
  if (denyStorage) await ctx.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {value:{
      open() { throw new DOMException('Storage disabled for test', 'SecurityError'); }
    }});
  });
  return ctx;
}
async function open(ctx, url, expected) {
  const page = await ctx.newPage();
  await page.goto(url.href);
  await state(page, expected);
  await welcome(page);
  return page;
}
async function welcome(page) {
  await page.locator('#app [data-a="nav"][data-v="cases"]').first().waitFor();
  await checkBrand(page, 'build');
  assert(await page.locator('#app [data-a="create"]').count());
  assert.equal(await page.locator('#app .current-banner,#app #caselist,#app [data-a="setup"],#app .formtable,#app .stats').count(), 0,
    'Opening the workspace should never expose a patient chart or a list of cases');
}
async function checkBrand(page, area) {
  const text = (await page.innerText('#app .wordmark')).replace(/\s/g, '');
  assert.match(text, /问迹/);
  assert.match(text, /WENJI/i);
  assert(await page.locator('#app .wordmark svg').isVisible());
  assert.equal(await page.locator('#app .welcome-step').count(), area==='build'?0:3);
  assert.equal(await page.locator('#nav nav [aria-current="page"]').getAttribute('data-v'), area);
  assert.equal(await page.locator('#nav .sidecase').count(), 0);
}
async function evaluationHome(page) {
  await action(page, 'area', 'evaluate', '#nav');
  await checkBrand(page, 'evaluate');
  assert(await page.locator('#app [data-a="nav"][data-v="data"]').count());
  assert(await page.locator('#app [data-a="demo"]').count());
  assert.equal(await page.locator('#app #session,#app .stats,#app #dataList,#app #dropzone,#nav [data-a="resumeEditing"]').count(), 0,
    'Evaluation home should not reveal a transcript, uploader, score or case details');
}
async function intake(page) {
  await evaluationHome(page);
  await action(page, 'nav', 'data', '#app');
}
async function openCOPD(page) {
  await action(page, 'nav', 'cases', '#app');
  await action(page, 'setup', 'copd', '#app');
  await action(page, 'adopt', 'copd', '#pop');
  await action(page, 'confirmInformation');
}
async function continueRecent(page) {
  await welcome(page);
  await action(page,'localData');
  await page.locator('[data-a=resumeLocal]').first().click();
}
async function bundle(page) {
  await action(page, 'files', undefined, '#nav');
  const [download] = await Promise.all([
    page.waitForEvent('download'), action(page, 'bundle', undefined, '#pop')
  ]);
  assert.match(download.suggestedFilename(), /\.json$/);
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  assert.equal(data.schema, 'nursing-lab/1');
  return data;
}
async function paste(page) {
  await intake(page);
  await action(page, 'paste');
  await page.fill('#recordName', '模拟记录 01');
  await page.fill('#rawText', raw);
  await page.check('#recordFull');
  await action(page, 'addRecord');
  await page.locator('#app .stat.ok .snum').waitFor();
}
async function verifyReview(page) {
  if (!await page.locator('[data-a="phase"][data-v="charts"]').count()) await intake(page);
  await action(page, 'phase', 'charts');
  assert.match(await page.innerText('#app .stat.ok .snum'), /43%/);
  assert.equal(await page.locator('#session option').count(), 1);
  await action(page, 'phase', 'detail');
  await action(page, 'detail', 'amount', '#app table');
  assert.equal(await page.inputValue('#judgement'), 'ok');
  assert.equal(await page.inputValue('#judgeTurn'), '2');
  assert.equal(await page.inputValue('#judgeNote'), note);
  await action(page, 'transcript', undefined, '#pop');
  assert.equal(await page.locator('#turns .quote').count(), 2);
  assert.match(await page.innerText('#turns'), /最近纸巾费得快/);
  await action(page, 'close', undefined, '#pop');
}
async function history(page) {
  await saved(page);
  await action(page, 'localData');
  const entries = page.locator('[data-a="resumeLocal"]');
  await entries.first().waitFor();
  return entries.evaluateAll(nodes => nodes.map(n => n.dataset.v));
}
const editing = page => page.locator('#nav [data-a="resumeEditing"]').evaluateAll(nodes => nodes.map(n => n.dataset.v));
async function checkSidebar(browser, url) {
  const ctx = await profile(browser, url);
  const page = await open(ctx, url, 'ready');
  assert.deepEqual(await editing(page), []);
  const ids = [];
  for (const label of ['左栏练习一','左栏练习二','左栏练习三']) {
    await action(page, 'create', undefined, '#app');
    await page.fill('#planTitle', label);
    await action(page, 'commitSettings');
    await saved(page);
    const current = page.locator('#nav [data-a="resumeEditing"]').filter({hasText:label});
    assert.equal(await current.count(), 1);
    ids.push(await current.getAttribute('data-v'));
    await action(page, 'area', 'build');
    await welcome(page);
  }
  assert.equal(new Set(ids).size, 3);
  assert.deepEqual((await editing(page)).sort(), [...ids].sort());
  await action(page, 'resumeEditing', ids[1], '#nav');
  assert.equal((await bundle(page)).p.title, '左栏练习二');
  assert.equal((await editing(page)).length, 3, 'Resuming an existing case must not duplicate it');
  await action(page, 'area', 'build');
  const boxes = page.locator('#nav input[data-editing]');
  assert.equal(await boxes.count(), 3);
  await boxes.first().check();
  const checkedID = await boxes.first().getAttribute('data-editing');
  assert(ids.includes(checkedID));
  page.once('dialog', dialog=>dialog.dismiss());
  await action(page, 'clearEditing', undefined, '#nav');
  assert.equal((await editing(page)).length,3, 'Cancelling should retain all entries');
  if (!await boxes.first().isChecked()) await boxes.first().check();
  page.once('dialog', dialog=>dialog.accept());
  await action(page, 'clearEditing', undefined, '#nav');
  assert.deepEqual((await editing(page)).sort(), ids.filter(id=>id!==checkedID).sort());
  assert.equal(await page.locator('#nav input[data-editing]:checked').count(),0);
  page.once('dialog', dialog=>dialog.accept());
  await action(page, 'clearEditing', undefined, '#nav');
  assert.deepEqual(await editing(page), []);
  await page.reload();
  await welcome(page);
  assert.deepEqual(await editing(page), []);
  assert.deepEqual((await history(page)).sort(), [...ids].sort(), 'Clearing the sidebar must preserve saved work');
  await page.locator('#archiveCards input[data-delete-local]').nth(0).check();
  await page.locator('#archiveCards input[data-delete-local]').nth(1).check();
  const keepID = await page.locator('#archiveCards input[data-delete-local]').nth(2).getAttribute('data-delete-local');
  page.once('dialog', dialog=>dialog.accept());
  await action(page, 'deleteSelectedLocal', undefined, '#pop');
  await page.locator('#pop').waitFor({state:'hidden'});
  await saved(page);
  await page.reload();
  assert.deepEqual(await history(page), [keepID], 'Only selected local archives may be deleted');
  await ctx.close();
}
async function readArchive(page, key) {
  return page.evaluate(rowKey => new Promise((resolve,reject) => {
    const db=indexedDB.open('wenji-workspace');
    db.onerror=()=>reject(db.error);
    db.onsuccess=()=>{
      const request=db.result.transaction('archive').objectStore('archive').get(rowKey);
      request.onsuccess=()=>{db.result.close();resolve(request.result || null)};
      request.onerror=()=>{db.result.close();reject(request.error)};
    };
  }),key);
}
async function checkRatings(browser, url) {
  const ctx = await profile(browser, url);
  const page = await open(ctx, url, 'ready');
  // Seven triggered items and six remaining interview profile items.
  // Eight provided registration fields stay out of this denominator.
  // Original and reviewed shares are 2/13 and 3/13 respectively.
  const keys = () => page.locator('#nav [data-a="resumeRating"]').evaluateAll(rows => rows.map(row => row.dataset.v));
  const clear = async (accept=true) => {
    page.once('dialog', dialog => accept ? dialog.accept() : dialog.dismiss());
    await action(page, 'clearRatings', undefined, '#nav');
  };
  const show = async (key, name, rate) => {
    await action(page, 'resumeRating', key, '#nav');
    assert((await page.innerText('#app .caseName')).includes(name));
    assert((await page.innerText('#app .stat.ok .snum')).includes(rate));
    assert.equal(await page.locator('#radar,#network,#timeline').count(), 3);
    assert.equal(await page.locator('#nav [data-a="resumeRating"][aria-current]').getAttribute('data-v'), key);
  };
  await evaluationHome(page);
  assert.deepEqual(await keys(), []);
  await action(page, 'area', 'build');
  await page.fill('#welcomeSearch','慢阻肺');
  await page.locator('#welcomeResults [role=option][data-a=setup][data-v=copd]').click();
  await action(page, 'adopt', 'copd', '#pop');
  await action(page, 'confirmInformation');
  await action(page, 'settings', undefined, '#nav');
  await page.fill('#planTitle', title);
  await action(page, 'commitSettings');
  const editingIds = await editing(page);
  await paste(page);
  await saved(page);
  const [first] = await keys();
  assert(first);

  // Identical record IDs and labels in different cases must resolve to their own reviews.
  const copy = await bundle(page);
  copy.p.title = '回归练习 · 复核副本';
  copy.sessions[0].manual.amount = {status:'ok',turn:2,note};
  await action(page, 'files', undefined, '#nav');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), action(page, 'load', undefined, '#pop')]);
  await chooser.setFiles({name:'review-copy.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(copy))});
  await page.locator('#app .caseName').filter({hasText:copy.p.title}).waitFor();
  await saved(page);
  const second = (await keys()).find(k=>k!==first);
  assert(second);
  await show(first, title, '29%');
  await action(page, 'phase', 'detail');
  await show(second, copy.p.title, '43%');
  assert.equal(await page.inputValue('#session'), copy.sid);
  await evaluationHome(page);
  await action(page, 'continueRating', undefined, '#app');
  assert.match(await page.innerText('#app .stat.ok .snum'), /43%\s*3 \/ 7 项/);
  assert.equal((await keys()).length, 2, 'Returning to a record must not create another shortcut');

  await action(page, 'phase', 'data');
  await page.setInputFiles('#textFile', ['批量练习一', '批量练习二'].map(label=>({
    name:label+'.txt',mimeType:'text/plain',buffer:Buffer.from(raw)
  })));
  await page.check('#allFull');
  await action(page, 'acceptFiles', undefined, '#pop');
  await saved(page);
  const personal = (await keys()).sort();
  assert.equal(new Set(personal).size, 4);
  const batch = page.locator('#nav [data-a="resumeRating"]').filter({hasText:'批量练习一'});
  await batch.click();
  assert.match(await page.innerText('#session option:checked'), /批量练习一/);
  assert.match(await page.innerText('#app .stat.ok .snum'), /29%\s*2 \/ 7 项/);
  assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(sessionStorage)), /模拟记录|纸巾|复核副本|批量练习/);
  await evaluationHome(page);
  await action(page, 'demo', undefined, '#app');
  assert.match(await page.innerText('#nav .editing-list'), /示例/);
  await page.selectOption('#session','D');
  await evaluationHome(page);
  await page.reload();
  await checkBrand(page,'evaluate');
  await action(page,'home');
  await welcome(page);
  assert.deepEqual(await editing(page), editingIds, 'Changing evaluations must not change the list of cases');
  await page.fill('#welcomeSearch', title);
  await page.locator('#welcomeResults [role=option][data-a=resumeEditing]').filter({hasText:title}).waitFor();
  await page.press('#welcomeSearch','ArrowDown');
  assert.equal(await page.locator('#welcomeResults [aria-selected=true]').count(), 1);
  await page.press('#welcomeSearch','Escape');
  assert(!await page.locator('#welcomeResults').isVisible());
  await evaluationHome(page);
  assert.deepEqual((await keys()).sort(), personal, 'Demo shortcuts must not survive a reload');
  await page.fill('#welcomeSearch','纸巾费得快');
  assert.equal(await page.locator('#welcomeResults [role=option]').count(), 0, 'Search must not match private transcripts');
  await page.fill('#welcomeSearch', '批量练习二');
  await page.locator('#welcomeResults [role=option][data-a=resumeRating]').filter({hasText:'批量练习二'}).click();
  assert.match(await page.innerText('#session option:checked'), /批量练习二/);
  const current=await page.inputValue('#session');
  await saved(page);
  await page.reload();
  await page.waitForURL(url.href+'evaluate/charts');
  assert.equal(await page.inputValue('#session'),current);
  assert.match(await page.innerText('#session option:checked'), /批量练习二/);
  assert.equal(await page.locator('#radar,#network,#timeline').count(), 3);
  await evaluationHome(page);
  await page.setViewportSize({width:390,height:844});
  await action(page, 'toggleRatings', undefined, '#nav');
  await action(page, 'selectRatings', undefined, '#nav');
  assert.equal(await page.locator('#nav input[data-rating]:checked').count(), 4);
  await action(page, 'selectRatings', undefined, '#nav');
  assert.equal(await page.locator('#nav input[data-rating]:checked').count(), 0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.setViewportSize({width:1440,height:960});
  await show(first, title, '29%');
  await page.locator('#nav input[data-rating="'+first+'"]').check();
  await page.locator('#nav input[data-rating="'+second+'"]').check();
  await clear(false);
  assert.deepEqual((await keys()).sort(), personal);
  await clear();
  assert.deepEqual((await keys()).sort(), personal.filter(k=>k!==first&&k!==second));
  assert.equal(await page.locator('#app #session').count(), 0);
  assert.equal(await page.locator('#nav input[data-rating]:checked').count(), 0);
  await clear();
  await page.reload();
  await checkBrand(page,'evaluate');
  assert.deepEqual(await keys(), []);
  assert.equal((await history(page)).length, 2, 'Clearing shortcuts must not clear the archive');
  await page.locator('#archiveCards .archive-card').filter({hasText:copy.p.title}).locator('[data-a="resumeLocal"]').click();
  await action(page, 'phase', 'data');
  assert.equal(await page.locator('#dataList input[data-incl]:checked').count(), 3);
  await action(page, 'viewResult', copy.sid);
  assert.match(await page.innerText('#app .stat.ok .snum'), /43%\s*3 \/ 7 项/);
  assert.equal((await bundle(page)).sessions[0].manual.amount.note, note);
  await action(page, 'phase', 'data');
  const include = page.locator('#dataList input[data-incl="'+copy.sid+'"]');
  await include.uncheck();
  assert(!(await keys()).includes(second));
  await include.check();
  assert((await keys()).includes(second));
  page.once('dialog', dialog=>dialog.accept());
  await action(page, 'remove', copy.sid);
  await saved(page);
  assert(!(await keys()).includes(second));
  await ctx.close();
}
async function checkIntro(browser,url) {
  const ctx=await profile(browser,url),page=await ctx.newPage();
  try{
    await page.emulateMedia({reducedMotion:'no-preference'});
    const intro=page.locator('#intro');
    // A cached child page or a flag set by v2.9.3 must never suppress the root animation.
    await page.addInitScript(()=>{
      sessionStorage.setItem('wenji-welcome-1','1');
      window.introStarted=false;
      document.addEventListener('animationstart',e=>{
        if(e.animationName==='wj-draw')window.introStarted=true
      });
    });
    for(const slug of ['evaluate','cases','demo/detail','#/cases']){
      await page.goto(url.href+slug);
      for(let i=0;i<2;i++){
        if(i)await page.reload();
        await page.locator('#nav .version-link').waitFor({timeout:3500});
        assert(!await intro.isVisible());
        assert(!await page.evaluate(()=>window.introStarted));
      }
    }
    await action(page,'versions',undefined,'#nav');
    assert.equal(await page.locator('[data-a="playIntro"]').count(),0);
    await action(page,'close',undefined,'#pop');
    await page.goto(url.href);
    await page.locator('#introSkip').waitFor();
    assert.equal(await page.locator('#nav').isVisible(),false);
    assert(await intro.evaluate(el=>el.offsetWidth===innerWidth&&el.offsetHeight===innerHeight));
    await page.waitForFunction(()=>window.introStarted&&document.querySelector('#welcomeSearch')&&document.querySelector('#app').inert);
    await intro.waitFor({state:'hidden'});
    assert(await page.evaluate(()=>performance.now()>=4900));
    await checkBrand(page,'build');
    await page.reload();
    await page.waitForFunction(()=>window.introStarted);
    await page.keyboard.press('Escape');
    await page.locator('#welcomeSearch').waitFor({timeout:3500});
    await action(page,'versions');
    await action(page,'playIntro');
    await page.locator('#introSkip').waitFor();
    await page.keyboard.press('Escape');
    assert(!await intro.isVisible());
    assert.equal(page.url(),url.href);
    await action(page,'area','evaluate','#nav');
    await checkBrand(page,'evaluate');
    await action(page,'home');
    assert(!await intro.isVisible(),'logo navigation never replays the intro');
    await checkBrand(page,'build');
    await action(page,'area','evaluate','#nav');
    await action(page,'area','build','#nav');
    assert(!await intro.isVisible(),'sidebar navigation never replays the intro');
    await checkBrand(page,'build');
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.reload();
    await page.locator('#welcomeSearch').waitFor({timeout:3500});
    assert(!await page.evaluate(()=>window.introStarted));
    await action(page,'versions');
    await action(page,'playIntro');
    await page.waitForFunction(()=>window.introStarted);
    await page.keyboard.press('Escape');
    const mobile=await ctx.newPage();
    await mobile.setViewportSize({width:375,height:812});
    await mobile.emulateMedia({reducedMotion:'no-preference'});
    await mobile.goto(url.href);
    await mobile.locator('#introSkip').click();
    await mobile.locator('#welcomeSearch').waitFor({timeout:3500});
    await welcome(mobile);
  }finally{await ctx.close()}
}
async function checkStartup(browser,url) {
  const ctx=await profile(browser,url),page=await ctx.newPage();
  let release;
  const blocked=new Promise(resolve=>{release=resolve});
  try{
    await page.emulateMedia({reducedMotion:'no-preference'});
    // The live catalog marker cannot delay first paint, even in a fresh profile.
    let requested=false;
    await page.route('**/data/index.json',async route=>{
      requested=true;await blocked;
      await route.abort().catch(()=>{})
    });
    await page.goto(url.href);
    const intro=page.locator('#intro');
    await page.waitForFunction(()=>!document.querySelector('#intro').hidden&&document.querySelector('#welcomeSearch')&&document.querySelector('#app').inert);
    assert(requested);
    await intro.waitFor({state:'hidden'});
    assert(!await page.isVisible('#bootNotice'));
    assert(await page.isVisible('#welcomeSearch'));
    assert(!await page.locator('#app').evaluate(el=>el.inert));
    await action(page,'nav','cases','#app');
    assert(await page.isVisible('.case-item'));
    release();
    await action(page,'area','build','#nav');
    await action(page,'area','evaluate','#nav');
    await action(page,'demo',undefined,'#app');
    await page.locator('#radar').waitFor();
    await action(page,'area','build','#nav');
    assert(!await intro.isVisible());
    assert(await page.isVisible('#welcomeSearch'));
    await page.locator('.enter-lecture:visible').first().click();
    await action(page,'area','evaluate','#lectureStrip');
    await action(page,'area','build','#lectureStrip');
    assert(!await intro.isVisible());
    assert(await page.isVisible('#welcomeSearch'));
    assert(await page.isVisible('#lectureStrip'));
    await page.goBack();
    assert(await page.isVisible('.welcome-evaluation'));
    await page.goForward();
    assert(!await intro.isVisible());
    assert(await page.isVisible('.welcome-author'));
  } finally {release();await ctx.close()}
}
async function checkShare(page,url,area) {
  // window.open inherits the opener's session storage. Neither that copy nor
  // an ordinary pasted link should open a private view, even after reloading.
  const link=page.url(),ctx=page.context();
  const direct=await ctx.newPage();
  await direct.goto(link);
  const popup=page.waitForEvent('popup');
  await page.evaluate(()=>{window.open(location.href,'_blank')});
  for(const other of [direct,await popup]){
    const expected=url.href+(area==='evaluate'?'evaluate':'');
    for(let i=0;i<2;i++){
      await other.waitForURL(expected);
      await other.locator('#welcomeSearch').waitFor();
      await checkBrand(other,area);
      assert.equal(await other.locator('#session,.stats,#info-sheet,#authoredRecord,#documentText,[data-a=resumeRating],[data-a=resumeEditing]').count(),0);
      if(!i)await other.reload()
    }
    await other.close()
  }
  assert.equal(page.url(),link)
}
async function checkNavigation(browser,url){
  const ctx=await profile(browser,url);
  const page=await ctx.newPage();
  const at=async(slug,selector)=>{
    await page.waitForURL(url.href+slug);
    await page.locator(selector).first().waitFor();
  };
  for (const [slug,selector] of [['cases','#caselist'],['evaluate','#welcomeSearch'],['demo/detail','[data-a=detail]']]) {
    await page.goto(url.href+slug);
    await at(slug,selector);
    await page.reload();
    await at(slug,selector);
  }
  // Check both sets of guide cards, including text inside nested elements.
  for(const slug of ['', 'evaluate']){
    await page.goto(url.href+slug);
    await at(slug,'#welcomeSearch');
    const cards=page.locator('.welcome-step');
    assert.equal(await cards.count(),slug?3:0);
    for(const card of await cards.all()){
      await card.hover();
      assert(await card.evaluate(el=>[el,...el.querySelectorAll('*')].every(x=>!getComputedStyle(x).textDecorationLine.includes('underline'))));
    }
  }
  await page.goto(url.href+'#/cases');
  await at('cases','#caselist');
  assert.equal(await page.locator('#nav .site-credit a').getAttribute('href'),'mailto:24984@qq.com');
  assert.match(await page.innerText('#nav .site-credit'),/HF FENG/);
  const logo=page.locator('#nav a.brand img');
  await logo.hover();
  assert.equal(await page.locator('#nav a.brand').getAttribute('href'),'/');
  assert(await logo.evaluate(img=>img.naturalWidth>0&&getComputedStyle(img.closest('a')).textDecorationLine==='none'));
  await action(page,'versions',undefined,'#nav');
  const releases=page.locator('#pop .release-entry');
  assert(await releases.count()>=10);
  assert.equal(await releases.locator('time[datetime]').count(),await releases.count());
  assert.equal(await page.innerText('#pop .release-entry[aria-current=true] strong'),await page.innerText('#nav .version-link'));
  await action(page,'close',undefined,'#pop');
  await page.setViewportSize({width:375,height:812});
  await action(page,'versions',undefined,'#app');
  await releases.last().scrollIntoViewIfNeeded();
  assert(await page.locator('#pop').evaluate(d=>d.scrollWidth<=d.clientWidth));
  await action(page,'close',undefined,'#pop');
  await page.setViewportSize({width:1440,height:960});
  await page.fill('#caseSearch','慢阻肺');
  assert.equal(page.url(),url.href+'cases');
  await action(page,'setup','copd','#app');
  await action(page,'adopt','copd','#pop');
  await at('build/information','#info-sheet');
  await saved(page);
  const patient=await page.inputValue('#infoField-A01-01');
  await checkShare(page,url,'build');
  await action(page,'confirmInformation');
  await at('build/checklist','#questions');
  await checkShare(page,url,'build');
  await page.fill('#formSearch','痰量');
  await action(page,'edit','amount');
  await page.fill('#e_value','短时输入的清单草稿');
  await saved(page);
  await page.reload();
  await at('build/checklist','#questions');
  assert.equal(await page.inputValue('#e_value'),'短时输入的清单草稿');
  assert.match(await page.innerText('#nav .editing-panel'),/有待确认的草稿/);
  await action(page,'close',undefined,'#pop');
  await saved(page);
  await action(page,'phase','docs');
  await at('build/documents/patient','#documentText');
  await page.goBack();
  await at('build/checklist','#questions');
  await page.goForward();
  await at('build/documents/patient','#documentText');
  await saved(page);
  const text=await page.innerText('#documentText');
  assert(text.includes(patient));
  await page.reload();
  await at('build/documents/patient','#documentText');
  assert.equal(await page.innerText('#documentText'),text);
  // The redirect during a reload creates a fresh document in Chromium.
  // Exercise navigation and open-dialog guards inside that document too.
  await action(page,'phase','form');
  await at('build/checklist','#questions');
  await action(page,'phase','docs');
  await at('build/documents/patient','#documentText');
  await action(page,'settings',undefined,'#nav');
  await page.fill('#planTitle','窗口内容保留');
  await page.goBack();
  assert.equal(await page.inputValue('#planTitle'),'窗口内容保留');
  await action(page,'close',undefined,'#pop');
  await action(page,'home');
  await at('','#welcomeSearch');
  await evaluationHome(page);
  await at('evaluate','#welcomeSearch');
  await action(page,'demo');
  await at('demo','#radar');
  await action(page,'phase','detail');
  await at('demo/detail','[data-a=detail]');
  await page.reload();
  await at('demo/detail','[data-a=detail]');
  assert.ok(await page.locator('.demo-warning').isVisible());
  await action(page,'home');
  await welcome(page);
  await page.goto(url.href+'#/not-a-page');
  await at('','#welcomeSearch');
  await ctx.close();
  const denied=await profile(browser,url,true);
  const guest=await denied.newPage();
  await guest.goto(url.href+'#/evaluate');
  await state(guest,'error');
  await checkBrand(guest,'evaluate');
  await denied.close();
}
async function checkTimer(browser, url) {
  const ctx = await profile(browser, url);
  const page = await ctx.newPage();
  await page.clock.install({time:new Date('2026-12-26T02:17:20.000Z')});
  await page.goto(url.href);
  await state(page,'ready');
  await openCOPD(page);
  await action(page,'settings',undefined,'#nav');
  await page.fill('#planTitle',title);
  await action(page,'commitSettings');
  await saved(page);
  const id = (await editing(page))[0];
  assert(id);
  const key = 'plan:'+id;
  const first = await readArchive(page,key);
  assert.equal(first.plan.p.title,title);
  const toast = page.locator('#saveToast');
  const savedToast = async (caseTitle=title, planKey=key) => {
    await toast.waitFor({state:'visible'});
    const text = await toast.innerText();
    assert(text.includes(caseTitle), 'The completed write must identify its case');
    const stored = await readArchive(page,planKey);
    const localTime = await page.evaluate(ms=>{
      const t = new Date(ms);
      return [t.getHours(),t.getMinutes(),t.getSeconds()].map(v=>String(v).padStart(2,'0')).join(':');
    },stored.at);
    assert(text.includes(localTime), 'The message must include the local time of this actual write');
    return stored;
  };
  await page.clock.fastForward(290000);
  assert(!await toast.isVisible(), 'A prior immediate-save notice must not mask the periodic notification');
  assert.equal((await readArchive(page,key)).at, first.at, 'Timer must not fire early');
  await page.clock.fastForward(10000);
  const second = await savedToast();
  assert(second.at>first.at);
  await page.clock.fastForward(20000);
  await page.fill('#formSearch','痰量');
  await action(page,'edit','amount');
  const originalValue = await page.inputValue('#e_value');
  const draft='本地草稿，待核实';
  await page.fill('#e_value',draft);
  await page.clock.fastForward(300000);
  const third = await savedToast();
  assert(third.at>second.at, 'Periodic saves must recur');
  assert.deepEqual(third.plan.p.entries,first.plan.p.entries,'An unconfirmed field cannot affect the case or score');
  assert(await readArchive(page,'draft:'+id));
  // The virtual clock replaces PerformanceNavigationTiming. Without proof
  // of a reload the draft must still be recoverable explicitly.
  await page.reload();
  await saved(page);
  if(!await page.locator('#e_value').isVisible()){
    await welcome(page);
    await history(page);
    await action(page,'resumeDraft',id,'#pop')
  }
  assert.equal(await page.inputValue('#e_value'),draft);
  await action(page,'close',undefined,'#pop');
  await saved(page);
  assert.equal(await readArchive(page,'draft:'+id),null,'Closing a restored draft cancels it');
  await page.fill('#formSearch','痰量');
  await action(page,'edit','amount');
  assert.equal(await page.inputValue('#e_value'),originalValue);
  await action(page,'close',undefined,'#pop');
  await action(page,'area','build');
  await welcome(page);
  await saved(page);
  const left = await readArchive(page,key);
  await page.clock.fastForward(310000);
  assert(!await toast.isVisible());
  assert.equal((await readArchive(page,key)).at,left.at,'No new writes while idle on the welcome page');

  // Switching after two minutes must not carry the old deadline into the other case.
  await action(page,'resumeEditing',id,'#nav');
  await saved(page);
  await page.clock.fastForward(120000);
  await action(page,'area','build');
  await action(page,'create',undefined,'#app');
  await page.fill('#planTitle',custom);
  await action(page,'commitSettings');
  await saved(page);
  const other = (await editing(page)).find(k=>k!==id);
  assert(other);
  const otherKey = 'plan:'+other;
  const initial = await readArchive(page,otherKey);
  await page.clock.fastForward(185000);
  assert(!await toast.isVisible());
  assert.equal((await readArchive(page,otherKey)).at,initial.at);
  await page.clock.fastForward(115000);
  const later = await savedToast(custom,otherKey);
  assert(later.at>initial.at);
  assert.equal((await readArchive(page,key)).at,left.at);
  await ctx.close();
}
async function check(browser, url) {
  const ctx = await profile(browser, url);
  let page = await open(ctx, url, 'ready');
  await openCOPD(page);
  // Explicitly switching to the historic trial should keep its scoring scope.
  assert.equal(await page.locator('.summary-measures b').first().innerText(),'17');
  await action(page,'preset');
  page.once('dialog',dialog=>dialog.accept());
  await action(page,'restore','trial','#pop');
  assert.equal(await page.locator('.summary-measures b').first().innerText(),'17');
  await action(page, 'settings', undefined, '#nav');
  await page.fill('#planTitle', title);
  await action(page, 'commitSettings');
  await paste(page);
  // Seven eligible items stay in the denominator even when one reply is unparsed.
  assert.match(await page.innerText('#app .stat.ok .snum'), /29%\s*2 \/ 7 项/);
  await action(page, 'phase', 'detail');
  await action(page, 'detail', 'amount', '#app table');
  await page.selectOption('#judgement', 'ok');
  await page.selectOption('#judgeTurn', '2');
  await page.fill('#judgeNote', note);
  await action(page, 'judge', 'amount');
  await saved(page);
  // No prior click on the download button. A reload must retain the manually adjusted score.
  await page.reload();
  await saved(page);
  assert.equal(page.url(),url.href+'evaluate/detail');
  assert(await page.locator('#app .checks').isVisible());
  await checkShare(page,url,'evaluate');
  await verifyReview(page);
  const original = await bundle(page);
  assert.equal(original.p.title, title);
  assert.equal(original.sessions.length, 1);
  assert.equal(original.sessions[0].raw, raw);
  assert.equal(original.sessions[0].manual.amount.note, note);
  const ids = await history(page);
  assert.equal(ids.length, 1);
  assert.match(await page.innerText('#archiveCards .archive-score'), /模拟记录 01.*43%/);
  await action(page, 'close', undefined, '#pop');

  await action(page, 'area', 'build');
  await welcome(page);
  await action(page, 'create', undefined, '#app');
  await page.fill('#planTitle', custom);
  await page.fill('#planDept', '模拟专科');
  await action(page, 'commitSettings');
  await page.fill('#infoField-A01-01','模拟对象甲');
  await action(page,'confirmInformation');
  await saved(page);
  await action(page, 'files', undefined, '#nav');
  await action(page, 'demo', undefined, '#pop');
  assert.equal(await page.locator('#session option').count(), 4);
  await page.close();
  page = await open(ctx, url, 'saved');
  await continueRecent(page);
  const next = await bundle(page);
  assert.equal(next.p.title, custom);
  assert.equal(next.p.department, '模拟专科');
  assert.equal(next.p.entries['A01.01'].value, '模拟对象甲');
  assert.equal(next.sessions.length, 0);
  const reopened = await history(page);
  assert.equal(new Set(reopened).size, 2);
  assert(reopened.includes(ids[0]));
  assert(!reopened.includes('example'));
  await action(page, 'resumeLocal', ids[0]);
  await verifyReview(page);

  // Legacy complete files lack any new local storage IDs or derived score caches.
  const legacy = {schema:'nursing-lab/1', versions:{...original.versions,app:'2.3.1'},
    p:{...original.p,title:'旧版方案副本'}, sid:original.sid, custom:original.custom, trial:original.trial, demo:false,
    sessions:original.sessions.map(({id,title,raw,complete,manual,included}) => ({id,title,raw,complete,manual,included}))};
  await page.setInputFiles('#projectFile', {name:'legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(legacy))});
  await page.locator('#nav').getByText('旧版方案副本', {exact:true}).first().waitFor();
  await saved(page);
  await page.reload();
  await saved(page);
  assert.equal(page.url(),url.href+'build/information');
  assert.match(await page.innerText('#app .caseName'),/旧版方案副本/);
  await verifyReview(page);
  const imported = await bundle(page);
  assert.equal(imported.p.title, legacy.p.title);
  assert.equal(imported.sessions[0].raw, raw);
  assert.equal(imported.sessions[0].manual.amount.note, note);
  assert.equal(new Set(await history(page)).size, 3, 'Import must preserve existing plans, even with a matching p.id');
  await page.fill('#localSearch', '自建病例');
  assert.equal(await page.locator('#archiveCards [data-a="resumeLocal"]').count(), 1);
  page.once('dialog', dialog => dialog.accept());
  await action(page, 'deleteLocal', undefined, '#archiveCards');
  await page.locator('#pop').waitFor({state:'hidden'});
  await saved(page);
  await page.reload();
  assert.equal(new Set(await history(page)).size, 2);
  assert(!await page.locator('#archiveCards').getByText(custom).count());

  // A stale tab must not restore deleted data to the database.
  const stale = await open(ctx, url, 'saved');
  await continueRecent(stale);
  await saved(stale);
  page.once('dialog', dialog => dialog.accept());
  await action(page, 'clearLocal', undefined, '#pop');
  await state(page, 'ready');
  await state(stale, 'error');
  await action(stale, 'settings', undefined, '#nav');
  await stale.fill('#planTitle', '旧标签页的独立变更');
  await action(stale, 'commitSettings');
  await state(stale, 'error');
  await page.reload();
  await state(page, 'ready');
  await action(page, 'localData');
  assert.equal(await page.locator('#archiveCards [data-a="resumeLocal"]').count(), 0);
  await ctx.close();

  const denied = await profile(browser, url, true);
  page = await open(denied, url, 'error');
  await openCOPD(page);
  await paste(page);
  await state(page, 'error');
  assert.equal((await bundle(page)).sessions[0].raw, raw);
  await denied.close();
}
(async () => {
  await new Promise((resolve,reject) => server.once('error',reject).listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    const executablePath = process.env.CHROMIUM_PATH || process.env.CHROME_BIN ||
      (fs.existsSync(chromium.executablePath()) ? chromium.executablePath() : '/usr/bin/chromium');
    browser = await chromium.launch({executablePath, headless:true});
    const url = new URL('http://127.0.0.1:' + server.address().port + '/');
    await checkIntro(browser, url);
    await checkStartup(browser, url);
    await checkNavigation(browser, url);
    await check(browser, url);
    await checkSidebar(browser, url);
    await checkRatings(browser, url);
    await checkTimer(browser, url);
    assert.deepEqual(failures, []);
    console.log('Local storage passed: both welcome pages, editing and evaluation lists, batch import, cross-plan ratings, periodic saves, time and name, drafts, review, score, reload, multiple plans, demo isolation, legacy imports, deletion, tab conflicts, export fallback, static requests.');
  } finally {
    await browser?.close();
    server.close();
  }
})().catch(error => { console.error(error, failures); process.exitCode = 1; });
