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
const failures = [];
const server = http.createServer((req, res) => {
  if (req.method !== 'GET' || !files.has(req.url)) {
    failures.push('unexpected local request ' + req.method + ' ' + req.url);
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'Content-Type': req.url === '/' ? 'text/html; charset=utf-8' : 'application/json',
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
  const ctx = await browser.newContext({acceptDownloads:true, serviceWorkers:'block', viewport:{width:1440,height:960}});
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
  assert.match((await page.innerText('#app')).replace(/\s/g, ''), /欢迎使用问迹/);
  assert(await page.locator('#app [data-a="create"]').count());
  assert.equal(await page.locator('#app .current-banner,#app #caselist,#app [data-a="setup"],#app .formtable,#app .stats').count(), 0,
    'Opening the workspace should never expose a patient chart or a list of cases');
}
async function openCOPD(page) {
  await action(page, 'nav', 'cases', '#app');
  await action(page, 'setup', 'copd', '#app');
  await action(page, 'adopt', 'copd', '#pop');
}
async function continueRecent(page) {
  await welcome(page);
  await action(page, 'continueRecent', undefined, '#app');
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
  await action(page, 'area', 'evaluate');
  await action(page, 'paste');
  await page.fill('#recordName', '模拟记录 01');
  await page.fill('#rawText', raw);
  await page.check('#recordFull');
  await action(page, 'addRecord');
  await page.locator('#app .stat.ok .snum').waitFor();
}
async function verifyReview(page) {
  if (!await page.locator('[data-a="phase"][data-v="charts"]').count()) await action(page, 'area', 'evaluate');
  await action(page, 'phase', 'charts');
  assert.match(await page.innerText('#app .stat.ok .snum'), /100%/);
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
  await action(page,'edit','amount');
  const originalValue = await page.inputValue('#e_value');
  const draft='本地草稿，待核实';
  await page.fill('#e_value',draft);
  await page.clock.fastForward(300000);
  const third = await savedToast();
  assert(third.at>second.at, 'Periodic saves must recur');
  assert.deepEqual(third.plan.p.entries,first.plan.p.entries,'An unconfirmed field cannot affect the case or score');
  assert(await readArchive(page,'draft:'+id));
  await page.reload();
  await welcome(page);
  await history(page);
  await action(page,'resumeDraft',id,'#pop');
  assert.equal(await page.inputValue('#e_value'),draft);
  await action(page,'close',undefined,'#pop');
  await saved(page);
  assert.equal(await readArchive(page,'draft:'+id),null,'Closing a restored draft cancels it');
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
  await action(page, 'settings', undefined, '#nav');
  await page.fill('#planTitle', title);
  await action(page, 'commitSettings');
  await paste(page);
  assert.match(await page.innerText('#app .stat.ok .snum'), /67%/);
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
  await continueRecent(page);
  await verifyReview(page);
  const original = await bundle(page);
  assert.equal(original.p.title, title);
  assert.equal(original.sessions.length, 1);
  assert.equal(original.sessions[0].raw, raw);
  assert.equal(original.sessions[0].manual.amount.note, note);
  const ids = await history(page);
  assert.equal(ids.length, 1);
  assert.match(await page.innerText('#archiveCards .archive-score'), /模拟记录 01.*100%/);
  await action(page, 'close', undefined, '#pop');

  await action(page, 'area', 'build');
  await welcome(page);
  await action(page, 'create', undefined, '#app');
  await page.fill('#planTitle', custom);
  await page.fill('#planDept', '模拟专科');
  await action(page, 'commitSettings');
  await action(page, 'edit', 'A01.01');
  await page.fill('#e_value', '模拟对象甲');
  await page.check('#e_exam');
  await page.selectOption('#e_mode', 'direct');
  await action(page, 'saveField', 'A01.01');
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
  await continueRecent(page);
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
    await check(browser, url);
    await checkSidebar(browser, url);
    await checkTimer(browser, url);
    assert.deepEqual(failures, []);
    console.log('Local storage passed: welcome, editing list, periodic saves, time and name, drafts, review, score, reload, multiple plans, demo isolation, legacy imports, deletion, tab conflicts, export fallback, static requests.');
  } finally {
    await browser?.close();
    server.close();
  }
})().catch(error => { console.error(error, failures); process.exitCode = 1; });
