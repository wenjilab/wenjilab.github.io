// Playwright intercepts every URL. All cases, results and costs below are fixtures.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const dist=path.resolve(__dirname,'../dist');
const site='https://wenjilab.com',mirror='https://home.wenjilab.com';
const raw='主诉：活动后气短3天。现病史：胸闷，夜里加重。否认胸痛。既往史：曾患肺炎。家族史：父亲有高血压。体格检查：体温37℃。一段未被勾选的模拟资料。';
const reqs=[],errors=[],account={active:true,uid:'10001',role:'editor',name:'HF',verified:false,password:true};
const cfg={enabled:true,configured:true,chartVersion:'wenji-chart-1'};
const line=(code,quote,status='present',source='patient')=>({code,quote,status,source});
const packet={version:'wenji-chart-1',model:'deepseek-v4.1-flash-1214',input:100,output:30,cost:.01,discarded:0,
 items:[line('B01.01','活动后气短3天'),line('B03.06','夜里加重'),line('B04.04','否认胸痛','denied'),
 line('B04.01','胸痛'),line('D04.01','父亲有高血压','family'),line('C01.02','曾患肺炎','past'),
 line('P02.01','体温37℃'),line('H01.01','胸闷'),line('H01.01','活动后气短3天'),
 line('A01.01','主诉'),line('H01.03','未出现的病历内容'),line('bad','胸闷')]};
let blocked=false,polls=0,signedIn=false;
async function route(r){
 const req=r.request(),url=new URL(req.url()),p=url.pathname;
 const reply=(json,status=200)=>r.fulfill({status,json});
 assert([site,mirror].includes(url.origin));
 if(req.method()==='GET'&&url.origin===site&&p==='/admin')signedIn=true;
 if(req.method()==='GET'&&['/admin','/cases'].includes(p))return r.fulfill({path:path.join(dist,p,'index.html'),contentType:'text/html;charset=utf-8'});
 if(req.method()==='GET'&&/^\/data\/(?:index|catalog\.[0-9a-f]{16})\.json$/.test(p))return r.fulfill({path:path.join(dist,p),contentType:'application/json'});
 assert.equal(url.origin,site);
 assert.equal(req.method(),'POST');assert.equal(req.headers()['x-wenji'],'admin-v1');assert.equal(url.search,'');
 const data=req.postDataJSON();
 switch(p){
  case '/_wenji/admin/metrics/ingest':return reply({ok:true});
  case '/_wenji/admin/members/status':return reply(signedIn?account:{active:false});
  case '/_wenji/admin/status':return reply(account);
  case '/_wenji/admin/metrics/report':return reply({error:'模型测试'},404);
  case '/_wenji/admin/ai/status':assert.deepEqual(data,{});return reply(cfg);
  case '/_wenji/admin/ai/chart':
   assert.equal(Object.keys(data).sort().join(','),'consent,raw,requestId');
   assert.equal(data.raw,raw);assert.equal(data.consent,true);
   assert.match(data.requestId,/^[0-9a-f]{32}$/);assert(!reqs.includes(data.requestId));reqs.push(data.requestId);
   if(blocked)return reply({error:'已达测试限额'},429);
   return reply({job:'f'.repeat(64)});
  case '/_wenji/admin/ai/result':
   assert.deepEqual(data,{job:'f'.repeat(64)});
   return reply(polls++?packet:{pending:true});
  default:throw Error('Unexpected request '+p)
 }
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||process.env.CHROME_BIN||undefined,
  args:['--no-sandbox','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
 try{
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:820},reducedMotion:'reduce'});
  await ctx.route('**/*',async r=>{try{await route(r)}catch(e){errors.push(String(e));await r.abort()}});
  const page=await ctx.newPage();page.setDefaultTimeout(11000);
  page.on('pageerror',e=>errors.push(e.message));
  const get=s=>page.locator(s),action=k=>get('#pop [data-a="'+k+'"]:visible').first().click();
  const enter=async()=>{await page.goto(site+'/admin');await get('[data-wa=tab][data-wval=cases]').click();await get('[data-wa=chartPaste]').click()};
  const fits=async()=>assert(await get('#pop .modalbody').evaluate(n=>n.scrollWidth<=n.clientWidth+1),'dialog overflow');
  const submit=async()=>{await get('#chartConsent').check();await action('chartAnalyze')};
  const item=k=>'#chartRows [data-item="'+k+'"] ';
  for(const host of [site,mirror]){
   await page.goto(host+'/cases');await get('#app [data-a=chartPaste]').first().click();
   assert(await get('#chartAI').isDisabled());assert(await get('#chartOffline').isChecked());
  }
  await enter();await fits();
  assert(await get('#chartAI').isChecked());assert(await get('[data-a=chartAnalyze]').isDisabled());
  await get('#chartRaw').fill('姓名：测试用模拟患者。'+raw);await submit();
  assert.match(await get('#chartError').innerText(),/身份资料/);
  await get('#chartRaw').fill(raw);assert(!await get('#chartConsent').isChecked());
  cfg.chartVersion='old';await submit();await get('#chartError').getByText(/暂未就绪/).waitFor();
  assert.equal(reqs.length,0);
  cfg.chartVersion='wenji-chart-1';await submit();await get('#chartReview').waitFor();await fits();
  assert.equal(reqs.length,1);assert.equal(polls,2);
  assert.equal(await get('#chartRows [data-item]').count(),8);
  assert.match(await get('#chartSummary').innerText(),/过滤 3 条/);
  assert(await get(item('B01.01')+'input').isChecked());
  for(const k of ['B04.01','B04.04','D04.01','C01.02','H01.01'])assert(!await get(item(k)+'input').isChecked(),k);
  assert.equal(await get(item('B04.01')+'textarea').inputValue(),'否认胸痛');
  assert(await get(item('P02.01')+'select').isDisabled());assert.equal(await get(item('P02.01')+'select').inputValue(),'document');
  await get(item('H01.01')+'textarea').focus();assert.equal(await get('#chartOriginal mark').count(),2);
  await get('#chartSymptoms').check();assert(await get(item('H01.01')+'textarea').isVisible());
  assert(await get(item('D04.01')+'textarea').isHidden());
  await get('#chartFilter').check();assert(!await get('#chartSymptoms').isChecked());assert(await get(item('B01.01')+'textarea').isHidden());
  await get('#chartFilter').uncheck();
  await get(item('B03.06')+'input').uncheck();
  await get(item('B01.01')+'textarea').fill('活动后气促三天');
  await action('chartBack');await action('chartAnalyze');assert.equal(reqs.length,1);
  assert.equal(await get(item('B01.01')+'textarea').inputValue(),'活动后气促三天');
  await page.setViewportSize({width:360,height:780});await fits();
  await action('chartApply');await get('#app [data-a=confirmInformation]:visible').first().click();
  await get('#questions [data-exam="B01.01"]:checked').waitFor();
  assert.equal(await get('#questions [data-exam]:checked').count(),2);
  await get('#localStatus[data-state=saved]').waitFor({state:'attached'});
  const saved=await page.evaluate(()=>new Promise((resolve,reject)=>{
   const request=indexedDB.open('wenji-workspace');
   request.onerror=()=>reject(request.error);
   request.onsuccess=()=>{
    const all=request.result.transaction('archive').objectStore('archive').getAll();
    all.onsuccess=()=>resolve(JSON.stringify(all.result));
    all.onerror=()=>reject(all.error)
   }
  }));
  assert(saved.includes('活动后气促三天'));assert(!saved.includes('未被勾选的模拟资料'));
  account.uid='10000';account.name='管理员';account.role='super';blocked=true;
  await enter();await fits();await get('#chartRaw').fill(raw);await submit();
  await get('#chartError').getByText(/测试限额/).waitFor();assert.equal(reqs.length,2);assert.equal(await get('#chartRaw').inputValue(),raw);
  assert(!await get('#chartConsent').isChecked());await get('#chartOffline').check();await action('chartAnalyze');
  await get('#chartReview').waitFor();assert.match(await get('#chartSummary').innerText(),/本机匹配/);
  assert.equal(reqs.length,2);assert.deepEqual(errors,[]);
  console.log('Model chart import: two operator roles, private local fallback, explicit consent, quote checks, protected history, selective edits, mobile fit. Mock requests only.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e,errors);process.exitCode=1});
