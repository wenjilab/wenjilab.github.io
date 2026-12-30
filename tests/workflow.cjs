// Run after python3 build.py with Playwright installed.
// CHROMIUM_PATH=/usr/bin/chromium node tests/workflow.cjs
// A fresh browser profile and synthetic teaching data only. No server or file output.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function checkWorkflow() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || process.env.CHROME_BIN || undefined,
    args: ['--no-sandbox']
  });
  try {
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1366, height: 880 } });
    const failures = [];
    await context.route(/^https?:/i, route => {
      failures.push('External request: ' + route.request().url());
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', error => failures.push(error.message));
    page.on('websocket', socket => failures.push('WebSocket: ' + socket.url()));
    page.setDefaultTimeout(8000);
    const find = selector => page.locator(selector);
    const click = (root, action, value) =>
      find(root + ' [data-a="' + action + '"]' + (value ? '[data-v="' + value + '"]' : '') + ':visible').first().click();
    const dialog = (action, value) => click('#pop', action, value);
    const phase = tab => click('#app .phase', 'phase', tab);
    const privateFact = '仅作教师设定的未披露药物过敏信息';
    const answer = '我今年六十八岁。';
    const verifyEvidence = async (selector, reviewed) => {
      const text = await find(selector).innerText();
      assert(!text.includes(privateFact), 'Teacher-only fact appeared in ' + selector);
      assert(!text.includes('72岁') && !text.includes('青霉素'), 'Preset content leaked into ' + selector);
      assert(text.includes('六十八岁'));
      assert.equal(text.includes(answer), reviewed, 'Wrong evidence state in ' + selector);
    };

    await page.goto(pathToFileURL(path.resolve(__dirname, '../offline.html')).href);
    await click('#app', 'nav', 'cases');
    await click('#app', 'chartPaste');
    await dialog('chartExample');
    await dialog('chartAnalyze');
    await find('#chartTitle').fill('模拟病历 · 全流程');
    const item = code => '#chartRows [data-item="' + code + '"] ';
    assert.equal(await find(item('H01.03') + 'input').isChecked(), false, 'Uncertain sputum quantity must be reviewed');
    await find('#chartFilter').check();
    assert(await find(item('H01.03') + 'textarea').isVisible());
    assert(await find(item('A01.03') + 'textarea').isHidden());
    await find('#chartFilter').uncheck();
    await find(item('C05.01') + 'textarea').fill(privateFact);
    await find(item('D01.03') + 'input').uncheck();
    await dialog('chartApply');
    assert.equal(await page.evaluate(()=>S.validateImport(p()).importedChart),true);

    await find('[data-info-check="A01.03"]:checked').waitFor();
    await click('#app .site-head','confirmInformation');
    assert.equal(await find('#questions [data-exam="D01.03"]:checked').count(), 0);
    await click('#app .site-head', 'nav', 'record');
    assert((await find('#authoredRecord').innerText()).includes(privateFact));
    await click('#app .site-head', 'nav', 'docs');
    const prompt = await find('#documentText').innerText();
    assert(prompt.includes(privateFact) && prompt.includes('72岁'), 'Prompt must include the selected case facts');
    await click('#app .doc-heading', 'nav', 'data');
    assert((await find('.intake-side').innerText()).includes('咳嗽、气喘加重3天'), 'Review context must retain the imported complaint');
    await click('#app', 'paste');
    await find('#recordName').fill('脱敏教学问答');
    await find('#rawText').fill('护生：您今年多大了？\n患者：' + answer + '\n护生：您有药物过敏吗？\n患者：不清楚。');
    await find('#recordFull').check();
    await dialog('addRecord');
    await find('#app .phase [data-v="charts"][aria-current="step"]').waitFor();

    // A clear spoken age fills the draft without changing the manual score.
    // Only the reviewed version carries the verbatim answer.
    await phase('draft');
    await verifyEvidence('.draft-fields', false);
    await phase('paper');
    await verifyEvidence('.wp-report', false);

    await phase('detail');
    await click('#app table', 'detail', 'A01.03');
    await find('#judgement').selectOption('ok');
    await find('#judgeTurn').selectOption('1');
    await dialog('judge', 'A01.03');
    await phase('draft');
    await verifyEvidence('.draft-fields', true);
    await click('#app .eval-draft', 'phase', 'paper');
    await verifyEvidence('.wp-report', true);
    assert.equal(await find('.wp-sheet').count(), 3);
    assert.equal(await find('.wp-report tr[data-field]').count(), 53);
    assert((await find('.wp-report [data-field="2"]').innerText()).includes(answer));
    assert.equal(await find('.wp-report [data-field="13"] .wp-text').count(), 0);
    assert(await find('#app [data-a="paperPrint"]').isVisible());
    assert.deepEqual(failures, []);
    console.log('Offline workflow passed: catalog, import, review, checklist, prompt, interview, evidence, draft, 53 print fields, no network.');
  } finally {
    await browser.close();
  }
}
checkWorkflow().catch(error => { console.error(error); process.exitCode = 1; });
