// After python3 build.py, run CHROMIUM_PATH=/path/to/chrome node tests/members_browser.cjs.
// The browser sends its normal requests. All origins are intercepted before
// network access, the production Python handler runs over a pipe with a fresh DB.
'use strict';
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {randomBytes}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {createInterface}=require('node:readline');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),site=path.join(root,'dist');
const origin='https://wenjilab.com',mirror='https://home.wenjilab.com',prefix='/_wenji/admin/';
const credentials=Object.fromEntries(['10000','10001'].map(uid=>[uid,randomBytes(24).toString('hex')]));
function fixture(){
 const proc=spawn(process.env.PYTHON||'python3',['-B',path.join(__dirname,'cms_fixture.py')],{
  cwd:root,stdio:['pipe','pipe','inherit']
 });
 const pending=[];
 let ended=false;
 const finish=error=>{
  ended=true;
  for(const item of pending.splice(0))item.reject(error);
 };
 proc.on('error',finish);
 proc.on('exit',code=>finish(Error('Fixture exited '+code)));
 createInterface({input:proc.stdout}).on('line',line=>{
  const item=pending.shift();
  try{item.resolve(JSON.parse(line))}catch(err){item.reject(err)}
 });
 function send(payload){
  if(ended)return Promise.reject(Error('Fixture is not running.'));
  return new Promise((resolve,reject)=>{
   pending.push({resolve,reject});
   proc.stdin.write(JSON.stringify(payload)+'\n');
  });
 }
 async function post(endpoint,input={},cookie=''){
  const res=await send({path:prefix+endpoint,headers:{
   'x-wenji':'admin-v1','content-type':'application/json',origin,cookie
  },body:Buffer.from(JSON.stringify(input)).toString('base64')});
  return {status:res.status,data:JSON.parse(Buffer.from(res.body,'base64'))};
 }
 return {send,post,stop(){proc.stdin.end()}};
}

(async()=>{
 const api=fixture(),errors=[],events=[];
 const browser=await chromium.launch({args:['--no-sandbox','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND'],executablePath:process.env.CHROMIUM_PATH});
 const capture=async(page,n)=>{if(process.env.WM_SHOTS)await page.screenshot({path:path.join(process.env.WM_SHOTS,n+'.png')})};
 try{
  await api.send({seed:credentials});
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:900},reducedMotion:'reduce'});
  await ctx.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   try{
    if(req.method()==='GET'&&[origin,mirror].includes(url.origin)){
     const name=p.startsWith('/data/')?p:path.join(p,'index.html');
     return await route.fulfill({path:path.join(site,name),contentType:name.endsWith('.json')?'application/json':'text/html;charset=utf-8'})
    }
    assert.equal(url.origin,origin);assert(p.startsWith(prefix));
    const raw=req.postDataBuffer(),headers=await req.allHeaders();
    assert.equal(headers['x-wenji'],'admin-v1');
    if(!p.includes('/members/'))assert(!/password|phone/i.test(raw.toString()));
    const rep=await api.send({path:p,headers,body:raw.toString('base64')});
    const body=Buffer.from(rep.body,'base64');
    events.push([p,rep.status]);
    if(rep.status>=400)console.log(p,rep.status,JSON.parse(body).error);
    await route.fulfill({...rep,body})
   }catch(e){errors.push(e.message);await route.abort().catch(()=>{})}
  });
  const page=await ctx.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));
  const by=s=>page.locator(s).first(),click=async(a,v)=>by('[data-a="'+a+'"]'+(v?'[data-v="'+v+'"]':'')+':visible').click();
  const wait=s=>by(s).waitFor({state:'visible'}),fill=(id,v)=>by('#wm'+id).fill(v);
  const check=async name=>{await page.getByText(name,{exact:true}).first().waitFor({state:'visible'})};
  const closeIntro=async()=>{await wait('#welcomeSearch');if(await by('#introSkip').isVisible())await by('#introSkip').click().catch(()=>{})};
  const firstName='护理教学A';
  const last=async(n,user=firstName)=>check(user+'欢迎您，这是您今天第'+n+'次登录，请开启病历编制吧！');
  const readNumber=async expected=>{
   await wait('.wj-uid');
   const id=await by('.wj-uid').innerText();
   assert.equal(id,expected);
   return id
  };
  const identity=async(id,name=firstName)=>{
   assert.equal(await by('#wjUser .wj-handle').innerText(),name);
   assert.equal(await by('#wjUser small').innerText(),id)
  };
  const logout=async()=>{await click('userAccess');await click('memberExit');await wait('#wjUser:has-text("用户登录")')};
  const signIn=async(account,pass)=>{await click('userAccess');await fill('Uid',account);await fill('Password',pass);await click('memberSubmit')};
  const phone='13900000000',password='Q'+randomBytes(10).toString('hex')+'7',newpass=password+'y';
  await page.goto(origin+'/');await closeIntro();
  assert.equal(await page.locator('.welcome-step,.maintenance-link,.welcome [data-a=visitOptions],.welcome [data-a=continueRecent]').count(),0);
  assert.doesNotMatch(await page.locator('body').innerText(),/主站记录访问\s*IP/);
  assert.deepEqual((await page.locator('.site-head .controls button:visible').allTextContents()).map(x=>x.trim()),['导入方案','课堂演示','用户登录']);
  await capture(page,'home');
  await click('userAccess');await click('memberMode','register');await capture(page,'register');
  assert(await by('#wmName').evaluate(input=>input.required));
  assert.doesNotMatch(await by('#wmForm').innerText(),/选填|随机/);
  await fill('Phone',phone);await fill('Password',password);await fill('Again',password);await by('#wmAgree').check();
  for(const blank of ['', ' 　']){
   await fill('Name',blank);await click('memberSubmit');
   assert.match(await by('#wmError').innerText(),/用户名/);
   assert(!events.some(([p])=>p.endsWith('/members/register')))
  }
  await fill('Name',firstName);await fill('Password','example2');await fill('Again','example2');await click('memberSubmit');
  assert.match(await by('#wmError').innerText(),/9 位/);
  await fill('Password',password);await fill('Again',password);await click('memberSubmit');
  const firstId=await readNumber('10200');
  await click('close');await last(1);await identity(firstId);await capture(page,'welcome');
  await page.reload();await closeIntro();await last(1);await identity(firstId);
  await logout();await signIn(firstName,password);await last(2);await identity(firstId);
  for(const w of [390,320]){
   await page.setViewportSize({width:w,height:800});await capture(page,'mobile'+w);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await logout();await click('userAccess');await click('memberMode','reset');await fill('Phone',phone);await fill('Password',newpass);await fill('Again',newpass);
  await click('memberSubmit');await wait('#wmError.wj-good');await fill('Uid',firstId);await fill('Password',newpass);await click('memberSubmit');await last(3);await identity(firstId);
  await logout();await page.setViewportSize({width:1440,height:900});await signIn('10001',credentials['10001']);await wait('#wdReport .wd-stat');
  await by('[data-wa=back]').click();await last(1,'HF');assert.match(await by('#wjUser').innerText(),/10001/);
  await logout();await click('userAccess');await click('memberMode','register');await fill('Phone',phone);await fill('Password',newpass);await fill('Again',newpass);
  await by('#wmAgree').check();await fill('Name',' 护理教学ａ ');await click('memberSubmit');
  await wait('#wmError:not(:empty)');assert.match(await by('#wmError').innerText(),/用户名/);
  assert(events.some(([p,s])=>p.endsWith('/members/register')&&s===409));
  const secondName='护理教学B';
  // A rejected duplicate must not consume the next account number.
  await fill('Name',secondName);await click('memberSubmit');const secondId=await readNumber('10201');
  assert.notEqual(firstId,secondId);await click('close');await last(1,secondName);await identity(secondId,secondName);
  await logout();await signIn(secondId,newpass);await last(2,secondName);await identity(secondId,secondName);
  await logout();await signIn('护理教学a',newpass);await last(4);await identity(firstId);
  await page.goto(mirror+'/');await closeIntro();assert.equal(await by('.wj-user').getAttribute('href'),origin+'/?signin=1');
  assert.deepEqual(errors,[]);console.log('Passed real browser + handler: required and unique usernames, sequential 10200/10201 despite duplicate, name/number sign-in, phone recovery, login counts, refresh, administrator back, mobile, footer, mirror');
 }catch(e){console.error(errors,events.slice(-9));throw e}finally{api.stop();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
