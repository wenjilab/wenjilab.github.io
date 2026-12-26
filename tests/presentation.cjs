// Build first. Run with CHROMIUM_PATH=/path/to/chromium node tests/presentation.cjs
const assert = require('node:assert/strict');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

async function check(browser, width, height) {
  const page = await browser.newPage({viewport:{width,height}, locale:'zh-CN', reducedMotion:'reduce'});
  page.setDefaultTimeout(4800);
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  const click = selector=>page.locator(selector+':visible').first().click();
  const fit = async name=>{
    const overflow = await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    assert.ok(overflow<=1, width+' '+name+' overflow '+overflow);
  };
  try {
    await page.goto(pathToFileURL(resolve(__dirname,'..','offline.html')).href);
    await page.waitForSelector('#welcomeSearch');
    await page.keyboard.press('/');
    assert.ok(await page.locator('#welcomeSearch').evaluate(el=>el===document.activeElement));
    await page.fill('#welcomeSearch','慢阻肺');
    if (width>1050) {
      await click('.fold-side');
      assert.ok(await page.isHidden('#nav'));
    }
    await click('.enter-lecture');
    assert.ok(await page.isHidden('#nav'));
    assert.equal(await page.inputValue('#welcomeSearch'),'慢阻肺');
    assert.equal(await page.textContent('#readScale'),width>1050?'113%':'100%');
    await page.fill('#welcomeSearch','');
    while(await page.isEnabled('#largerType'))await click('#largerType');
    assert.equal(await page.textContent('#readScale'),'140%');
    await fit('home');
    await click('#lectureStrip [data-v="evaluate"]');
    await click('[data-a="demo"]');
    await page.waitForSelector('#radar');
    await fit('charts');
    await click('[data-a="enlarge"][data-v="radar"]');
    await page.waitForSelector('#pop[open]');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#pop[open]',{state:'hidden'});
    assert.ok(await page.isVisible('#lectureStrip'));
    for(const view of ['detail','compare','review','draft','data']){
      await click('[data-a="phase"][data-v="'+view+'"]');
      await fit(view);
    }
    await click('#smallerType');
    assert.equal(await page.textContent('#readScale'),'125%');
    await page.keyboard.press('Escape');
    assert.ok(await page.isHidden('#lectureStrip'));
    if(width>1050) {
      assert.ok(await page.isHidden('#nav'));
      await click('.fold-side');
    }
    assert.ok(await page.isVisible('#nav'));
    assert.ok(await page.isVisible('.record-table'));
    assert.deepEqual(errors,[]);
    console.log('Presentation passed at '+width+' x '+height);
  } finally {await page.close()}
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {for (const [w,h] of [[1280,720],[1024,768],[390,844],[320,680]])await check(browser,w,h)}
  finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
