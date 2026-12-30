// All requests use the local build.
const {chromium}=require("playwright");
const path=require("path");
(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
try{
const page=await b.newPage({viewport:{width:1440,height:920}});page.setDefaultTimeout(24000)
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='https://wenjilab.com'||u.pathname.startsWith('/_wenji'))return r.abort();if(u.pathname.startsWith('/data/'))return r.fulfill({path:path.resolve(__dirname,'../dist/data',path.basename(u.pathname))});return r.fulfill({path:path.resolve(__dirname,'../dist/index.html')})});
await page.goto('https://wenjilab.com/cases');const g=s=>page.locator(s).first(),a=(act,val)=>g('[data-a="'+act+'"]'+(val?'[data-v="'+val+'"]':'')).click();await a('setup','copd');await a('adopt','copd');await g('#hx-t').waitFor();
const assert=require('node:assert/strict');
await a('phase','form');
assert(await g('#info-sheet').isVisible());
await g('#hx-bp').fill('72/122');
await a('confirmInformation');
assert.equal(await g('#hx-bp').getAttribute('aria-invalid'),'true');
await g('#infoField-A01-01').fill('李模拟');await g('#infoField-A02-03').fill('北17床');await g('#infoField-A03-01').fill('模拟职业');
await g('[data-info-check="A02.03"]').uncheck();await g('.info-policy summary').click();await g('[data-info-mode="A03.01"]').selectOption('ask');
await g('#hx-t').fill('37.8');await g('#hx-p').fill('86');await g('#hx-r').fill('21');await g('#hx-bp').fill('122/72');await g('#hx-spo').fill('96');await g('#hx-condition').fill('模拟室内条件');await g('#hx-onset').fill('起病设定甲');await g('#hx-exam').fill('肺部听诊｜双肺呼吸音清。');await g('#hx-t').focus();
await g('#localStatus[data-state=saved]').waitFor({state:'attached'});
await page.reload();await g('#infoField-A01-01').waitFor();assert.equal(await g('#infoField-A01-01').inputValue(),'李模拟');assert.equal(await g('#hx-r').inputValue(),'21');
await a('confirmInformation');
await a('preset');page.once('dialog',dlg=>dlg.accept());await a('restore','template');
await a('nav','record');
await g('#localStatus[data-state=saved]').waitFor({state:'attached'});
await page.reload();await g('#authoredRecord').waitFor();
assert.match(page.url(),/build\/record/);
const record=await g('#authoredRecord').innerText();
for (const x of ['李模拟','模拟职业','起病设定甲','双肺呼吸音清','122/72'])assert(record.includes(x),x);
assert(!record.includes('北17床'));assert.doesNotMatch(record,/提示词|护士您好|表演标签|披露规则/);
await a('nav','docs');
const text=()=>g('#documentText').innerText();
assert.match(await text(),/心情 · 平静/);
for(const id of ['language-slow','expression-reserved','mood-anxious']){
 await g('#persona-'+id+' + span').click();
}
await g('#localStatus[data-state=saved]').waitFor({state:'attached'});
await page.reload(); await g('#documentText').waitFor();
const words=await g('#documentText').innerText();
assert(words.includes('李模拟')&&words.includes('模拟职业')&&words.includes('起病设定甲')&&!words.includes('北17床')&&words.includes('双肺呼吸音清')&&!words.includes('散在哮鸣音')&&words.includes('122/72'));
for(const token of ['语言 · 语速偏慢','神态 · 拘谨','心情 · 焦虑'])assert(words.includes(token));
assert.doesNotMatch(words,/心情 · 平静|心情 · 低落|R 22 次/);
await a('doc','summary');const summary=await g('#documentText').innerText();
assert(summary.includes('李模拟')&&!summary.includes('模拟职业')&&!summary.includes('北17床')&&!summary.includes('122/72'));
assert.doesNotMatch(summary,/心情 ·|语速偏慢|模拟室内条件/);
await a('phase','record');assert.equal(await g('#authoredRecord').innerText(),record);
await a('phase','info');await g('#hx-p').fill('88');await a('phase','docs');
assert(await g('#info-sheet').isVisible());
assert.deepEqual(errors,[]);
console.log('Five-step clinical authoring passed: validation, restore, reload, disclosure, persona and output isolation.')
}finally{await b.close()}
})()
