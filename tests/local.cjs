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
  return page;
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
async function check(browser, url) {
  const ctx = await profile(browser, url);
  let page = await open(ctx, url, 'ready');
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
  await action(page, 'phase', 'cases');
  await action(page, 'create');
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
  await page.locator('#nav').getByText('旧版方案副本', {exact:true}).waitFor();
  await saved(page);
  await page.reload();
  await saved(page);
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
    await check(browser, new URL('http://127.0.0.1:' + server.address().port + '/'));
    assert.deepEqual(failures, []);
    console.log('Local storage passed: review, score, reload, multiple plans, demo isolation, legacy imports, deletion, tab conflicts, export fallback, static requests.');
  } finally {
    await browser?.close();
    server.close();
  }
})().catch(error => { console.error(error, failures); process.exitCode = 1; });
