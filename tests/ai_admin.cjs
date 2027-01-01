// Browser integration with an in-memory mock service. No live calls or charges.
// Token counts, fees and model output below are UI test values only.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../dist'),site='https://wenjilab.com';
const models=['qwen3.8-flash','qwen3.7-plus-2026-05-26','deepseek-v4.1-flash-1214'];
const account={active:true,password:true,verified:true,uid:'10000',name:'管理员',role:'super'};
const state={configured:false,enabled:false,primary:models[0],secondary:models[1],review:false,
 daily:2,limit:50,today:0,spent:0,reserved:0,version:'ui-mock-1',usage:[]};
const requests=[],settings=[],jobs=new Map(),errors=[];
let blocked=0,expired=false,phase='launch',sessionWait=null,sessionRequests=0;
async function mock(route){
 const req=route.request(),url=new URL(req.url()),p=url.pathname;
 const reply=(json,status=200)=>route.fulfill({status,json});
 assert.equal(url.origin,site);
 if(req.method()==='GET'&&['/admin','/evaluate/charts'].includes(p))return route.fulfill({path:path.join(root,p,'index.html'),contentType:'text/html;charset=utf-8'});
 if(req.method()==='GET'&&/^\/data\/(?:index|catalog\.[a-f0-9]{16})\.json$/.test(p))return route.fulfill({path:path.join(root,p),contentType:'application/json'});
 assert.equal(req.method(),'POST');
 assert.equal(req.headers()['x-wenji'],'admin-v1');
 assert.equal(url.search,'');
 const data=req.postDataJSON();
 if(p==='/_wenji/admin/metrics/ingest')return reply({ok:true});
 if(p==='/_wenji/admin/members/status'){if(sessionWait)await sessionWait;return reply(account)}
 if(p==='/_wenji/admin/status'){sessionRequests++;if(sessionWait)await sessionWait;return reply(account)}
 if(p==='/_wenji/admin/metrics/report')return reply({error:'报表服务暂未上线'},404);
 assert(p.startsWith('/_wenji/admin/ai/'),p);
 if(expired)return reply({error:'模拟会话到期'},401);
 switch(p.split('/').at(-1)){
  case 'status':assert.deepEqual(data,{});return reply(state);
  case 'config':
   assert.equal(account.role,'super');
   assert.equal(Object.keys(data).sort().join(','),'daily,enabled,limit,primary,review,secondary');
   settings.push(data);Object.assign(state,data);return reply(state);
  case 'run':{
   assert.equal(Object.keys(data).sort().join(','),'items,model,requestId,turns');
   assert.match(data.requestId,/^[a-f\d]{32}$/);
   assert(!requests.some(r=>r.requestId===data.requestId));
   assert(models.includes(data.model));
   assert.equal(data.items.length,26);
   assert(data.items.every(t=>Object.keys(t).sort().join(',')==='id,minimum,name,source,when'));
   assert(data.turns.every(t=>Object.keys(t).sort().join(',')==='a,id,q,role'));
   assert([42,37].includes(data.turns.length));
   assert(state.configured&&state.enabled);
   requests.push(data);
   if(blocked)return reply({error:'模拟预算限制'},blocked);
   const job=requests.length.toString(16).padStart(64,'0');
   jobs.set(job,data);return reply({job})
  }
  case 'result':{
   const task=jobs.get(data.job);assert(task);
  if(jobs.size===1&&!task.polled){jobs.set(data.job,{...task,polled:true});return reply({pending:true})}
   const {model,items,turns}=task,quote=turns[1].a;
   const rows=items.map(({id})=>id==='name'?
    {id,ask:'direct',subject:'self',state:'ok',q:[2],a:[2],quote,value:'周建华',why:'=TEST_MARKER <img onerror="alert(9)"/>'}:
    {id,ask:'none',subject:'unknown',state:'absent',why:'仅供界面核验',q:[],a:[],quote:'',value:''});
   if(model===models[2])rows.find(r=>r.id==='name').quote='模型错误引文';
   state.usage.push({model,calls:1,failed:0,input:1000,output:100,cost:.01234});
   state.spent+=.01234;state.today+=.01234;
   return reply({model,items:rows,input:1000,output:100,cost:.01234,version:state.version})
  }
  default:throw Error('Unexpected route '+p)
 }
}
async function test(){
 const browser=await chromium.launch({args:['--no-sandbox','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND'],executablePath:process.env.CHROMIUM_PATH||process.env.CHROME_BIN||undefined});
 let page;
 try{
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1366,height:900},acceptDownloads:true,reducedMotion:'reduce'});
  await context.route('**/*',async route=>{try{await mock(route)}catch(e){errors.push(e.message);await route.abort()}});
  page=await context.newPage();page.setDefaultTimeout(9500);
  page.on('pageerror',e=>errors.push(e.message));
  const get=id=>page.locator('#wam-'+id),tab=id=>page.locator('[data-wa=tab][data-wval='+id+']').click();
  const modelsPage=async()=>{await page.goto(site+'/admin');await tab('models');await get('run').waitFor({state:'visible'})};
  const refresh=async()=>{await page.locator('[data-aim=refresh]').click();await page.waitForFunction(()=>!document.querySelector('[data-aim=refresh]')?.disabled)};
  const run=async()=>{assert(await get('run').isDisabled());await get('consent').check();await get('run').click()};
  const done=()=>page.waitForFunction(()=>!document.querySelector('#wam-scenario').disabled);
  const fits=async()=>assert(await page.locator('#wjAdmin').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'Horizontal overflow');
  phase='unconfigured';
  await modelsPage();await fits();
  assert(await get('enabled').isDisabled());assert(await get('consent').isDisabled());assert(await get('export').isDisabled());
  assert.equal(await page.locator('.wam-detail').count(),26);
  assert.equal(await page.locator('.wam-script li').count(),42);
  assert.equal(await page.locator('.wam [type=password]').count(),0);
  assert.match(await get('summary').innerText(),/未运行/);
  phase='verified settings';
  state.configured=true;await refresh();assert(await get('enabled').isEnabled());
  await get('primary').selectOption(models[1]);await get('save').click();
  assert.match(await get('saved').innerText(),/不同/);
  await get('primary').selectOption(models[0]);await get('limit').fill('1');await get('save').click();
  assert.match(await get('saved').innerText(),/不能超过/);
  assert.equal(settings.length,0);
  await get('limit').fill('40');await get('enabled').check();await get('review').check();
  await get('save').click();await page.getByText('已保存。',{exact:true}).waitFor();
  assert.equal(settings.length,1);assert(state.enabled&&state.review&&state.limit===40);
  await get('consent').check();await get('enabled').uncheck();
  assert(await get('run').isDisabled());assert(!await get('consent').isChecked());
  await get('enabled').check();assert(await get('consent').isEnabled());
  assert.equal(requests.length,0);
  phase='full fixture';
  await run();await done();
  assert.deepEqual(requests.map(r=>r.model),models);
  for(const r of requests){assert.deepEqual(r.turns,requests[0].turns);assert.deepEqual(r.items,requests[0].items)}
  assert.match(await get('status').innerText(),/3 \/ 3/);
  assert.match(await get('meter').innerText(),/0.01234/);
  assert(await get('run').isDisabled());assert(!await get('consent').isChecked());
  const proof=page.locator('.wam-detail').first();
  await proof.locator('summary').click();
  assert.match(await proof.innerText(),/周建华/);
  assert.match(await proof.innerText(),/未通过本地校验/);
  assert.equal(await proof.locator('img').count(),0);
  await get('diff').check();assert((await page.locator('.wam-detail').count())>0);
  await get('diff').uncheck();
  phase='CSV and privacy';
  const event=page.waitForEvent('download');await get('export').click();
  const file=await event,csv=fs.readFileSync(await file.path(),'utf8');
  assert.match(file.suggestedFilename(),/full\.csv$/);
  assert(csv.includes("'=TEST_MARKER"));assert(csv.includes('ui-mock-1'));
  assert(csv.split('\r\n').length>=105);assert(models.every(m=>csv.includes(m)));
  assert.equal((csv.match(/"0\.01234"/g)||[]).length,3);
  assert(!await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('TEST_MARKER')));
  phase='mobile';
  await page.setViewportSize({width:360,height:800});await fits();
  await get('scenario').selectOption('omit');assert.equal(await page.locator('.wam-script li').count(),37);
  assert(await get('export').isDisabled());await fits();
  phase='stop and retain scenarios in memory';
  await run();await get('stop').click();await done();
  assert.equal(requests.length,4);assert.equal(requests[3].turns.length,37);
  assert.match(await get('status').innerText(),/1 \/ 3/);
  await get('scenario').selectOption('full');assert.match(await get('status').innerText(),/3 \/ 3/);
  phase='budget response';
  blocked=429;
  await get('scenario').selectOption('vague');await run();await done();
  assert.equal(requests.length,5);assert.equal(requests[4].turns.filter(t=>t.a==='不知道。').length,5);
  assert.match(await get('summary').innerText(),/模拟预算限制/);assert(await get('export').isDisabled());
  blocked=0;state.reserved=state.daily;await refresh();assert(await get('consent').isDisabled());
  state.reserved=0;await page.setViewportSize({width:1366,height:900});
  phase='password-only super';
  account.verified=false;await modelsPage();assert(await get('primary').isDisabled());
  assert(await get('export').isDisabled());
  await get('limit').fill('41');await get('save').click();assert.match(await get('saved').innerText(),/GitHub/);
  await get('limit').fill('39');await get('enabled').uncheck();await get('save').click();await page.getByText('已保存。',{exact:true}).waitFor();
  assert.equal(settings.length,2);assert(!state.enabled);assert(await get('enabled').isDisabled());
  phase='late session restoration';
  await tab('cases');await page.locator('[data-wa=copyCase][data-wval=copd]').click();
  await page.locator('#nav [data-a=area][data-v=evaluate]').first().click();
  await page.locator('#app [data-a=nav][data-v=data]').first().click();
  await page.locator('[data-a=paste]:visible').first().click();
  await page.fill('#recordName','本地模拟');await page.fill('#rawText','护生：这几天咳痰吗？\n患者：有黄痰。');
  await page.locator('[data-a=addRecord]').click();
  const hybrid=page.locator('#app [data-a=hybrid]');
  await hybrid.waitFor();await page.locator('#localStatus[data-state=saved]').waitFor({state:'attached'});
  let unlock;
  sessionWait=new Promise(resolve=>{unlock=resolve});
  const before=sessionRequests;
  await page.reload();await page.locator('#app #radar').waitFor();
  assert.equal(await hybrid.count(),1);assert.equal(await page.locator('[data-a="managementReview"]').count(),0);
  unlock();await hybrid.waitFor();sessionWait=null;
  assert.equal(sessionRequests,before+1);assert.equal(requests.length,5);
  phase='editor and expiry';
  account.role='editor';await modelsPage();
  assert.equal(await get('save').count(),0);assert(await get('daily').isDisabled());assert(await get('primary').isDisabled());
  expired=true;await page.locator('[data-aim=refresh]').click();await page.locator('[data-wa=challenge]').waitFor();
  assert.equal(await get('panel').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Mock browser OK: 26 COPD items, 3 scenarios, consent, sequential polling, evidence checks, stop, roles, budgets, mobile, CSV and expiry. No live model calls.')
 }catch(e){
  console.error(phase,errors);
  if(page)console.error((await page.locator('body').innerText().catch(()=>'' )).slice(-1200));
  throw e
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1});
