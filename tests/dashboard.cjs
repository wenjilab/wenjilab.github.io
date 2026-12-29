// Offline browser checks. All data below are artificial fixtures, never sent to an external host.
'use strict';
const {chromium}=require('playwright');
const path=require('node:path');
const assert=require('node:assert/strict');
const origin='https://wenjilab.com',dist=path.resolve(__dirname,'../dist');
const at=Date.parse('2026-12-28T03:15:01Z')/1000;
const verified={active:true,password:true,verified:true,uid:'10000',name:'管理员',role:'super'};
const fixture=({days,fullIp},blank)=>{
 const zero={visitors:0,visits:0,views:0,seconds:null,avgSeconds:null,timed:0,logins:0,interviews:0,turns:0,
  total:0,ok:0,partial:0,review:0,miss:0,aiCalls:0,aiPending:0,aiFailed:0,aiCost:0,aiInput:0,aiOutput:0};
 const daily=Array.from({length:days},(_,i)=>{
  const date=new Date((at-(days-i-1)*86400)*1000).toISOString().slice(0,10);
  if(blank)return {...zero,date};
  return {...zero,date,visitors:3+i%4,visits:4+i%5+i%4,views:10+i,seconds:377,timed:3,avgSeconds:125.7,
    logins:1,interviews:1,turns:25,total:21,ok:12,partial:4,review:3,miss:2,aiCalls:2,aiFailed:1,aiCost:0.001235,aiPending:1,aiInput:2500,aiOutput:300}
 });
 const summary={...zero};
 if(!blank){
  for(const key of Object.keys(zero))summary[key]=daily.reduce((sum,d)=>sum+d[key],0);
  summary.avgSeconds=125.7
 }
 const ip=fullIp?'192.0.2.58':'192.0.2.*';
 const model='测试模型<img src=/unused>';
 return {days,fullIp,generatedAt:at,daily,summary,
  visits:blank?[]:[{at,last:at+44,route:'evaluate',views:1,seconds:44,ip,method:'guest',uid:''},
   {at,last:at,route:'cases',views:2,seconds:null,ip:null,method:'password',uid:'10001'}],
  logins:blank?[]:[{at,uid:'10000',method:'github',ip},{at,uid:'10200',method:'password',ip}],
  interviews:blank?[]:[{at,turns:25,total:21,ok:12,partial:4,review:3,miss:2}],
  models:blank?[]:[{model,calls:summary.aiCalls,failed:summary.aiFailed,pending:summary.aiPending,cost:summary.aiCost,input:summary.aiInput,output:summary.aiOutput}],
  calls:blank?[]:[{at,model,uid:'10000',state:'done',input:2500,output:300,cost:0.001235},
   {at,model,uid:'10000',state:'failed',input:null,output:null,cost:0},
   {at,model,uid:'10000',state:'pending',input:null,output:null,cost:null}]}
};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||process.env.CHROME_BIN||undefined,args:['--no-sandbox']});
 const errors=[],reports=[];
 let user=verified,blank=false,failure=0,release=null;
 try{
  const context=await browser.newContext({viewport:{width:1366,height:870},timezoneId:'America/New_York',serviceWorkers:'block'});
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   if(url.origin===origin&&!url.search&&!url.hash){
    if(req.method()==='GET'){
     if(p==='/admin')return route.fulfill({path:path.join(dist,p,'index.html'),contentType:'text/html;charset=utf-8'});
     if(/^\/data\/(?:index|catalog\.[a-f0-9]{16})\.json$/.test(p))return route.fulfill({path:path.join(dist,p),contentType:'application/json'})
    }
    if(req.method()==='POST'&&req.headers()['x-wenji']==='admin-v1'){
     if(p==='/_wenji/admin/status'||p==='/_wenji/admin/members/status')return route.fulfill({json:user});
     if(p==='/_wenji/admin/metrics/ingest')return route.fulfill({json:{ok:true}});
     if(p==='/_wenji/admin/metrics/report'){
      const data=req.postDataJSON();
      assert.deepEqual(Object.keys(data).sort(),['days','fullIp']);
      assert([1,7,30].includes(data.days));assert.equal(typeof data.fullIp,'boolean');
      if(data.fullIp)assert(user.verified&&user.role==='super');
      reports.push(data);
      if(failure)return route.fulfill({status:failure,json:{error:'测试错误<img src=/unused>'}});
      if(release)await release;
      return route.fulfill({json:fixture(data,blank)})
     }
    }
   }
   errors.push('unexpected '+p);return route.abort()
  });
  const page=await context.newPage();
  page.setDefaultTimeout(7000);
  page.on('pageerror',e=>errors.push(e.message));
  const el=s=>page.locator(s).first(),wait=s=>el(s).waitFor({state:'visible'});
  const click=(name,v)=>el('[data-wa="'+name+'"]'+(v?'[data-wval="'+v+'"]':'')).click();
  const ready=()=>wait('#wdReport[aria-busy=false]');
  const go=async key=>{await click('tab',key);await ready()};
  const seen=async()=>el('#wdReport').innerText();
  const fits=async()=>assert(await el('#wjAdmin').evaluate(node=>node.scrollWidth<=node.clientWidth+1),'dashboard horizontal overflow');
  await page.goto(origin+'/admin');await ready();await fits();
  assert.deepEqual(reports,[{days:7,fullIp:false}]);
  assert.match(await el('.wd-date').innerText(),/11:15:01/);
  assert.equal(await page.locator('.wd-stat').count(),4);
  assert.equal(await page.locator('.wd-column').count(),7);
  assert.equal(await el('.wd-ring strong').innerText(),'147');
  assert.match(await seen(),/2分6秒/);
  await click('range','30');await ready();assert.equal(await page.locator('.wd-column').count(),30);
  await el('.wd-column').hover();assert.equal(await el('.wd-tip').evaluate(e=>getComputedStyle(e).opacity),'1');
  await click('range','1');await ready();
  await go('visits');assert.deepEqual(reports.at(-1),{days:1,fullIp:false});
  for(const field of ['问诊评价','访客','账号密码','GitHub 验证','192.0.2.*','44秒','前台停留','10200','成功登录','无需点击'])assert((await seen()).includes(field),field);
  await click('reveal');await ready();assert((await seen()).includes('192.0.2.58'));
  await click('mask');await ready();assert(!(await seen()).includes('192.0.2.58'));
  await click('reveal');await ready();
  await go('interviews');assert(!reports.at(-1).fullIp);assert.match(await seen(),/确认漏问/);
  await go('usage');assert.equal(await page.locator('#wdReport img').count(),0);
  assert.match(await seen(),/测试模型<img/);assert.match(await seen(),/¥0.001235/);
  for(const field of ['成功','失败','处理中'])assert((await seen()).includes(field));
  assert(!await page.evaluate(()=>[JSON.stringify(localStorage),JSON.stringify(sessionStorage),location.href].some(x=>x.includes('192.0.2.58'))));
  await page.setViewportSize({width:360,height:780});
  await click('range','30');await ready();
  for(const key of ['overview','visits','interviews','usage']){await go(key);await fits()}
  blank=true;
  await go('overview');assert.equal(await page.locator('.wd-empty').count(),2);assert.match(await seen(),/平均停留 —/);
  failure=404;
  await click('refresh');await ready();assert.match(await seen(),/测试错误<img/);
  await click('shortcut','cases');await wait('#waCases [data-wa=revise]');
  failure=0;blank=false;
  await go('overview');
  let resolve;
  release=new Promise(r=>{resolve=r});
  await click('refresh');await wait('#wdReport[aria-busy=true]');
  await click('tab','cases');await wait('#waCases article');resolve();release=null;
  await page.waitForLoadState('networkidle');assert.equal(await page.locator('#wdReport').count(),0);
  for(const who of [{...verified,verified:false},{...verified,role:'editor',name:'HF',uid:'10001'}]){
   user=who;await page.reload();await ready();await go('visits');assert.equal(await page.locator('[data-wa=reveal]').count(),0)
  }
  failure=401;await click('refresh');await wait('#waPassword');assert.equal(await page.locator('#wdReport').count(),0);
  assert.match(await el('.wa-login').innerText(),/成功登录时记录方式、时间及来源 IP/);
  assert.deepEqual(errors,[]);
  console.log('Dashboard UI OK: range and trend, Beijing time, no-data and pending states, IP privacy, roles, errors, stale requests and expiry, mobile, escaping. No network access.')
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
