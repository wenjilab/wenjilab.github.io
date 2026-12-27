// Offline browser integration with a memory-backed checklist store. No admin credentials.
// Run after python3 build.py with Playwright/Chromium and openpyxl installed.
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
async function test(){
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||process.env.CHROME_BIN||undefined});
 try{
  const page=await browser.newPage({viewport:{width:1320,height:880}});
  page.setDefaultTimeout(3900);
  const failures=[];
  page.on('pageerror',err=>failures.push(err.message));
  page.on('dialog',d=>d.accept());
  await page.route(/^https?:/i,r=>{failures.push('network');return r.abort()});
  await page.exposeFunction('wlWorkbook',list=>{
   const data=execFileSync(process.env.PYTHON||'python3',['-c',
    'import sys,json,base64,admin_excel as x; print(base64.b64encode(x.to_xlsx(json.load(sys.stdin))).decode())'],
    {input:JSON.stringify(list),cwd:path.join(root,'work')});
   return data.toString().trim()
  });
  await page.exposeFunction('wlRead',s=>{
   const data=execFileSync(process.env.PYTHON||'python3',['-c',
    'import sys,json,base64,admin_excel as x; print(json.dumps(x.from_xlsx(base64.b64decode(sys.stdin.buffer.read()))))'],
    {input:s,cwd:path.join(root,'work')});
   return JSON.parse(data.toString())
  });
  await page.goto(pathToFileURL(path.join(root,'offline.html')).href);
  await page.evaluate(async()=>{
   const wrap=document.createElement('div');
   wrap.id='wl-test';wrap.style.cssText='position:fixed;inset:0;background:#f4f7fa;overflow:auto;padding:20px;z-index:9999';
   document.body.append(wrap);
   window.testLists={saved:[],archived:[],applied:[],related:[]};
   const {saved,archived,applied}=window.testLists;
   await WenjiLists.mount(wrap,{
    read:async()=>[],save:async l=>{saved.push(l);return l},
    remove:async l=>archived.push(l),apply:async l=>applied.push(l),
    related:async l=>window.testLists.related.push(l),
    excelOut:async l=>window.testLists.book=await window.wlWorkbook(l),
    excelIn:async f=>window.wlRead(btoa(Array.from(new Uint8Array(await f.arrayBuffer()),c=>String.fromCharCode(c)).join('')))
   });
  });
  const loc=s=>page.locator('#wl-test '+s);
  const action=(cmd,v)=>loc('[data-wl="'+cmd+'"]'+(v==null?'':'[data-wv="'+v+'"]')).first().click();
  const check=async s=>loc(s).first().waitFor({state:'visible'});
  const get=()=>page.evaluate(()=>window.testLists);
  const width=async()=>assert(await loc('.wl').evaluate(x=>x.scrollWidth<=x.clientWidth+1),'Horizontal overflow');
  await action('preset',0);
  assert.equal(await loc('.wl-items button').count(),11);
  await action('master');
  assert.equal(await loc('[data-wpick]').count(),395);
  await loc('[data-wpick="H01.03"]').check();
  await loc('[data-wgroup]').selectOption('C');await loc('[data-wfind=master]').fill('C05.01');
  await loc('[data-wpick="C05.01"]').check();await action('use');
  assert.equal(await loc('.wl-items button').count(),13);
  await action('custom');
  await loc('[data-wi=name]').fill('用药核对 <用药>');
  await loc('[data-wi=code]').fill('A01.01');await action('preview');
  await check('.wl-status');assert.match(await loc('.wl-status').innerText(),/自定义/);
  await loc('[data-wi=code]').fill('X01.MED_1');await loc('[data-wi=row]').selectOption('12');
  await loc('[data-wi=minimum]').fill('获得明确回答');
  await loc('[data-wi=ask]').fill('平时都用哪些药？');
  await loc('[data-wi=source]').selectOption('family');
  assert.equal(await loc('[data-wi=mode]').inputValue(),'family');
  await action('up');await action('preview');await check('.wl-preview');
  assert.equal(await loc('.wl-preview article').count(),14);
  assert((await loc('.wl-preview').innerText()).includes('用药核对 <用药>'));
  await action('save');await check('.wl-list');
  const first=(await get()).saved[0];
  assert.equal(first.items[12].code,'X01.MED_1');assert.equal(first.items[12].row,12);
  assert(first.items.every(x=>!('value' in x)&&!('note' in x)&&!('sessions' in x)));
  await width();
  await action('export');await page.waitForFunction(()=>window.testLists.book);
  const book=Buffer.from((await get()).book,'base64');assert.equal(book.subarray(0,2).toString(),'PK');
  await loc('[data-wfile]').setInputFiles({name:'list.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:book});
  await check('.wl-preview');
  await action('asVersion');await loc('[data-wm=name]').fill('教学修订');
  await action('save');await check('.wl-list');
  const revision=(await get()).saved[1];
  assert.deepEqual(revision,{...first,name:'教学修订',version:'1.0.1'});
  await action('apply');await action('confirmApply');await check('.wl-list');
  assert.deepEqual((await get()).applied,[revision]);
  await page.setViewportSize({width:375,height:800});
  await width();
  await action('clone');await width();await action('master');await width();await action('cancelPick');
  await action('save');await check('.wl-list');
  assert.notEqual((await get()).saved[2].id,first.id);
  await action('view');await width();await action('archive');await action('confirmArchive');
  assert.equal((await get()).archived.length,1);assert.equal(await loc('.wl-list').count(),1);
  await action('edit');await action('custom');await width();
  await loc('[data-wi=name]').fill('重复');await loc('[data-wi=code]').fill('X01.MED_1');
  await action('save');assert.match(await loc('.wl-status').innerText(),/重复/);
  assert.equal((await get()).saved.length,3);
  await action('back');assert.equal(await page.evaluate(()=>WenjiLists.dirty()),false);
  await action('preset',1);
  assert.equal(await loc('[data-wm=level]').inputValue(),'专科');
  await loc('[data-wm=level]').selectOption('疾病');
  assert.equal(await loc('[data-wm=dept]').inputValue(),'呼吸内科');
  await action('save');assert.match(await loc('.wl-status').innerText(),/适用疾病/);
  await loc('[data-wm=disease]').fill('慢阻肺 <示例>');
  await width();await action('save');await check('.wl-list');
  const scoped=(await get()).saved.at(-1);
  assert.equal(scoped.disease,'慢阻肺 <示例>');assert.equal(scoped.level,'疾病');
  await loc('[data-wlevel]').selectOption('疾病');
  assert.equal(await loc('.wl-list').count(),1);
  assert.match(await loc('.wl-list').innerText(),/慢阻肺 <示例>/);
  await action('related');assert.deepEqual((await get()).related,[scoped]);
  await action('edit');
  await loc('[data-wm=level]').selectOption('通用');
  assert.equal(await loc('[data-wm=disease]').count(),0);
  await action('save');await check('.wl-list');
  const general=(await get()).saved.at(-1);
  assert.equal(general.level,'通用');assert.equal(general.dept,'通用');assert(!('disease' in general));
  await page.evaluate(async()=>{
   const wrap=document.querySelector('#wl-test');
   await WenjiLists.mount(wrap,{read:async()=>[window.testLists.saved[0]],canArchive:false});
  });
  await action('view');assert.equal(await loc('[data-wl=archive]').count(),0);
  assert.equal(await loc('[data-wl=related]').count(),0);
  assert.deepEqual(failures,[]);
  console.log('Checklist editor OK: master entries, duplicates, versions, three scopes, related cases, Excel, merge, archive privilege, 375px and 1320px.');
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1});
