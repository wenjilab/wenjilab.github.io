// Exercise the web build with a private local browser. All requests intercepted.
const {chromium}=require('playwright');
const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try{
 const page=await b.newPage({viewport:{width:1400,height:855}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(18000);
 const get=s=>page.locator(s),act=(a,v)=>get('[data-a="'+a+'"]'+(v?'[data-v="'+v+'"]':'')).first().click();
 const snap=async key=>{if(process.env.SC_SHOTS)await page.screenshot({path:path.join(process.env.SC_SHOTS,key+'.png')})};
 await page.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!=='https://wenjilab.com'||u.pathname.startsWith('/_wenji'))return r.abort();
  if(u.pathname.startsWith('/data/'))return r.fulfill({path:path.resolve(__dirname,'../dist/data',path.basename(u.pathname))});
  return r.fulfill({path:path.resolve(__dirname,'../dist/index.html')})
 });
 await page.goto('https://wenjilab.com/cases');
 await act('setup','copd');await act('adopt','copd');
 await get('.sc-mode').waitFor();await snap('form');
 await act('hxOpen');
 await get('#hx-publicNote').fill('请说明排序依据。');
 const exam=await get('#hx-exam').inputValue(),hx=await get('#hx-onset').inputValue();
 assert(exam.length>8&&hx.length>8);
 await act('hxSave');await act('nav','docs');
 const text=()=>get('#documentText').innerText();
 assert.match(await text(),/九、护理诊断及优先顺序/);
 assert((await text()).includes(hx));
 await act('doc','summary');
 const excerpt=await text();
 assert.match(excerpt,/请说明排序依据/);assert.match(excerpt,/病案号\s+WJ-/);
 assert(!excerpt.includes(hx)&&!excerpt.includes(exam.split('；')[0]));
 await page.reload();await get('#documentText').waitFor();
 assert.equal(await text(),excerpt);
 await act('doc','patient');await act('phase','form');
 await act('difficulty');await act('scLevel','advanced');await act('scMode','practice');
 assert.match(await get('#scSummary').innerText(),/您好，我准备好了/);
 await get('[data-disclose="amount"]').selectOption('direct');
 assert.match(await get('#scSummary').innerText(),/自定义/);
 await act('scReset');await act('scLevel','basic');await act('scMode','practice');await snap('stage');
 await act('scApply');
 await act('nav','docs');await get('#documentText').waitFor();
 assert.match(await get('#documentText').innerText(),/问诊练习.*基础/);
 await act('lessonMode','exam');
 assert.match(await get('#documentText').innerText(),/考试全程不引导/);
 assert.doesNotMatch(await get('#documentText').innerText(),/要不要我从刚开始/);
 await page.reload();await get('#documentText').waitFor();
 assert.match(await get('#documentText').innerText(),/考试模式.*基础/);
 await act('difficulty');await act('scMode','practice');await act('scLevel','advanced');
 await page.setViewportSize({width:375,height:812});await snap('mobile');
 assert(await get('#pop .modalbody').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await get('#pop [data-a=close]').last().click();
 assert.match(await get('#documentText').innerText(),/考试模式.*基础/);
 await act('phase','form');await snap('small');
 assert(await get('body').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 assert.deepEqual(errors,[]);console.log('Mode switches, staging, custom settings, prompt, refresh and mobile checks passed.');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
