// After python3 build.py, run CHROMIUM_PATH=/path/to/chrome node tests/cms_browser.cjs.
// The browser sends its normal requests. All origins are intercepted before
// network access, the production Python handler runs over a pipe with a fresh DB.
'use strict';
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {randomBytes,createHash}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {createInterface}=require('node:readline');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),site=path.join(root,'dist');
const origin='https://wenjilab.com',mirror='https://home.wenjilab.com',prefix='/_wenji/admin/';
const prompt='仅留本机的问答'+randomBytes(12).toString('hex');
const title='模拟记录'+randomBytes(12).toString('hex');
const note='回归测试 '+randomBytes(5).toString('hex');
const credentials=Object.fromEntries(['10000','10001'].map(uid=>[uid,randomBytes(24).toString('hex')]));
const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':
 x&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const digest=x=>createHash('sha256').update(canonical(x)).digest('hex');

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

async function test(){
 const api=fixture(),issues=[],history=[];
 let browser,phase='fixture',page;
 const privacy=data=>{
  assert(!data.includes(prompt)&&!data.includes(title),'an interview was sent to the CMS');
  assert(!/"(?:sessions|caseSnapshot|rawText|judgeNote|ratings|feedback)"\s*:/.test(data),'non-teaching fields shared');
  for(const value of Object.values(credentials))assert(!data.includes(value),'unexpected credential in payload');
 };
 try{
  const {count}=await api.send({seed:credentials});
  assert.equal((await api.post('cms/drafts')).status,401);
  assert.equal((await api.post('cms/issue',{uid:'10000'})).status,401);
  browser=await chromium.launch({
   args:['--no-sandbox','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND'],
   executablePath:process.env.CHROMIUM_PATH||process.env.CHROME_BIN||undefined
  });
  const context=await browser.newContext({
   serviceWorkers:'block',viewport:{width:1366,height:890},acceptDownloads:true,reducedMotion:'reduce'
  });
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   try{
    assert([origin,mirror].includes(url.origin),'unexpected remote site');
    if(req.method()==='GET'){
     if(/^\/data\/(?:index|catalog\.[a-f0-9]{16})\.json$/.test(p)){
      return await route.fulfill({path:path.join(site,p),contentType:'application/json'})
     }
     assert(/^\/(?:[a-z]+\/)*[a-z]*$/.test(p),'unhandled static route');
     return await route.fulfill({path:path.join(site,p,'index.html'),contentType:'text/html;charset=utf-8'})
    }
    assert(url.origin===origin&&p.startsWith(prefix)&&req.method()==='POST'&&!url.search,'unexpected request');
    const endpoint=p.slice(prefix.length),raw=req.postDataBuffer()||Buffer.alloc(0);
    const headers=await req.allHeaders();
    assert.equal(headers.origin,origin);
    assert.equal(headers['x-wenji'],'admin-v1');
    if(endpoint!=='login')privacy(raw.toString());
    const reply=await api.send({path:p,headers,body:raw.toString('base64')});
    const body=Buffer.from(reply.body,'base64');
    privacy(body.toString());
    history.push({endpoint,status:reply.status});
    if(reply.status>=400)issues.push(endpoint+' '+reply.status+' '+JSON.parse(body).error);
    await route.fulfill({...reply,body})
   }catch(e){
    issues.push(req.method()+' '+p+' '+e.message);await route.abort().catch(()=>{})
   }
  });
  page=await context.newPage();page.setDefaultTimeout(35000);
  page.on('pageerror',e=>issues.push(e.message));
  page.on('dialog',dialog=>dialog.accept());
  const one=s=>page.locator(s).first();
  const show=s=>one(s).waitFor({state:'visible'});
  const ui=(name,v)=>one('[data-a="'+name+'"]'+(v==null?'':'[data-v="'+v+'"]')+':visible').click();
  const admin=(name,v)=>one('[data-wa="'+name+'"]'+(v==null?'':'[data-wval="'+v+'"]')+':visible').click();
  const list=(name,v)=>one('[data-wl="'+name+'"]'+(v==null?'':'[data-wv="'+v+'"]')+':visible').click();
  const login=async uid=>{
   await show('#waUid');
   assert.equal(await page.locator('#waCases,#waDrafts').count(),0);
   await one('#waUid').fill(uid);await one('#waPassword').fill(credentials[uid]);
   await admin('login');await show('#wdReport .wd-stat');await admin('tab','visits');
   await show('#wdReport .wd-table tbody');
   assert.match(await one('#wdReport').innerText(),/账号密码/);
   assert.equal(await page.locator('[data-wa=reveal]').count(),0);
   await admin('tab','cases');await show('#waCases article');
   assert.equal(await page.locator('#waCases article').count(),count);
   const cookie=(await context.cookies(origin)).find(x=>x.name==='__Host-wenjiadmin');
   assert(cookie&&cookie.httpOnly&&cookie.secure&&cookie.sameSite==='Strict');
   assert(!await page.evaluate(()=>document.cookie.includes('__Host-wenjiadmin')));
   const value=cookie.name+'='+cookie.value;
   const profile=await api.post('status',{},value);
   assert.equal(profile.data.uid,uid);
   assert.equal(profile.data.name,uid==='10000'?'管理员':'HF');
   assert.equal(profile.data.role,uid==='10000'?'super':'editor');
   return value
  };
  const logout=async cookie=>{
   await admin('out');await show('#waUid');
   assert.equal((await api.post('status',{},cookie)).data.active,false);
   assert.equal((await api.post('cms/drafts',{},cookie)).status,401);
   assert.equal(await page.locator('#waCases,#waDrafts').count(),0);
  };
  phase='public routes';
  await page.goto(origin+'/cases');
  await show('.publisher-credit');
  assert.equal(await page.locator('.maintenance-link').count(),0);
  const credits=await page.locator('#app .publisher-credit').allTextContents();
  assert.equal(credits.length,count);
  const marker=JSON.parse(fs.readFileSync(path.join(site,'data/index.json')));
  const catalog=JSON.parse(fs.readFileSync(path.join(site,'data/catalog.'+marker.revision+'.json')));
  assert.equal(credits.filter(x=>x.trim()==='发布者 管理员').length,catalog.cases.filter(x=>!x.publisher||x.publisher==='10000').length);
  await page.goto(origin+'/evaluate');await show('.welcome');
  assert.equal(await page.locator('.maintenance-link').count(),0);
  const prior=history.length;
  await page.goto(mirror+'/admin');await show('#wjAdmin a[href="'+origin+'/admin"]');
  await page.goto(mirror+'/');await show('.welcome');
  assert.equal(await page.locator('.maintenance-link').count(),0);
  assert.equal(history.length,prior);
  await page.goto(origin+'/');await show('#wjUser');
  assert.equal(await page.locator('.maintenance-link,.welcome-step').count(),0);
  await ui('userAccess');await ui('memberAdmin');await show('#waUid');
  assert.equal(new URL(page.url()).pathname,'/admin');
  phase='editor login';
  const editor=await login('10001');
  assert.equal((await api.post('remove',{id:'unused',version:'1.0.0'},editor)).status,403);
  assert.equal(await page.locator('[data-wa=shelve]').count(),0);
  phase='revise and isolate interview';
  await one('#waFind').fill('lgib');
  await admin('revise','lgib');await ui('confirmInformation');await show('#questions');
  assert.equal(await page.locator('.maintenance-link').count(),0);
  await ui('nav','record');await ui('nav','docs');await show('#documentText');
  await ui('nav','data');await ui('paste');
  await one('#recordName').fill(title);
  await one('#rawText').fill('护生：您今天哪里不舒服？\n患者：'+prompt+'。');
  await ui('addRecord');await show('#app .review-steps');
  await ui('area','build');await ui('resumeEditing');await show('#questions');
  phase='editor round trip through dashboard';
  await ui('files');await ui('manageDashboard');await show('#wdReport .wd-stat');
  await admin('back');await show('#questions');
  phase='cloud draft';
  await ui('files');await ui('manageSave');await show('#releaseId');
  assert.equal(await one('#releaseId').inputValue(),'lgib');
  assert.match(await one('.release-credit').innerText(),/本次署名\s*HF/);
  const version=await one('#releaseVersion').inputValue();
  assert.notEqual(version,catalog.cases.find(x=>x.id==='lgib').version);
  await one('#releaseChange').fill(note);
  const before=history.length;
  await ui('cloudSaveCase');
  assert.match(await one('#releaseError').innerText(),/确认/);
  assert.equal(history.length,before);
  await one('#releaseConfirm').check();
  await ui('cloudSaveCase');
  await page.locator('#msg').filter({hasText:'已保存云端草稿'}).waitFor({state:'visible'});
  const drafts=async()=>{await ui('files');await ui('manageDrafts');await show('#waDrafts [data-wa=openDraft]')};
  phase='read back draft';
  await drafts();
  assert.match(await one('#waDrafts').innerText(),/HF/);
  const actor='10001',snapshot=await api.post('cms/drafts',{actor},editor);
  assert.equal(snapshot.status,200);
  assert.equal(snapshot.data.length,1);
  const {seq,item,uid,base}=snapshot.data[0];
  assert.equal(uid,actor);assert.equal(item.id,'lgib');assert.equal(item.change,note);
  assert(!('publisher' in item)&&!('receipt' in item));
  const guard=async (change,code,action='issue')=>{
   const result=await api.post('cms/'+action,{actor,batch:[{item,seq,base}],reviewed:true,...change},editor);
   assert.equal(result.status,code,action+' expected '+code);
  };
  await guard({actor:'10000'},409);
  await guard({reviewed:false},400);
  await guard({batch:[{item,seq:0,base}]},409,'save');
  await guard({batch:[{item:{...item,retired:true},seq,base}]},403);
  await guard({batch:[{item:{...item,publisher:'10000'},seq,base}]},400);
  await guard({batch:[{item:{...item,sessions:[]},seq,base}]},400,'save');
  await admin('openDraft');await ui('confirmInformation');await show('#questions');
  await ui('files');await ui('manageSave');await show('#releaseId');
  assert.equal(await one('#releaseId').inputValue(),'lgib');
  assert.equal(await one('#releaseVersion').inputValue(),version);
  assert.equal(await one('#releaseChange').inputValue(),note);
  await ui('close');
  phase='issuer download';
  await drafts();
  const [result]=await Promise.all([page.waitForEvent('download'),admin('issueDraft')]);
  assert.equal(result.suggestedFilename(),'lgib--'+version+'.json');
  const raw=fs.readFileSync(await result.path(),'utf8');privacy(raw);
  const signed=JSON.parse(raw);
  assert.equal(signed.schema,'aisp-case/1');assert.equal(signed.id,'lgib');
  assert.equal(signed.publisher,'10001');assert.equal(signed.change,note);
  assert.match(signed.receipt,/^[0-9a-f]{64}$/);
  const verify=async value=>(await api.post('receipts',{pairs:[[signed.receipt,digest(value)]]})).data.valid;
  assert.equal(await verify(signed),true);
  assert.equal(await verify({...signed,publisher:'10000'}),false);
  assert.equal(await verify({...signed,change:'更改病例'}),false);
  await show('#waNotice.wa-ok');
  phase='new general list and two associated cases';
  await admin('tab','lists');await list('new');
  assert.equal(await one('[data-wm=level]').inputValue(),'通用');
  await one('[data-wm=name]').fill('入院情况核对（测试）');
  await list('master');await one('[data-wpick="C05.01"]').check();await list('use');
  await list('save');await show('.wl-list');
  const savedLists=await api.post('read',{},editor);
  assert.equal(savedLists.status,200);assert.equal(savedLists.data.length,1);
  const saved=savedLists.data[0];
  assert.equal(saved.dept,'通用');assert.equal(saved.version,'1.0.0');
  const ids=['asthma','acute-chest-pain'];
  const readDrafts=async (cookie,actor=cookie===editor?'10001':'10000')=>(await api.post('cms/drafts',{actor},cookie)).data;
  const findList=entry=>entry.item.config.lists.find(row=>row.id===saved.id);
  const picked=async cookie=>(await readDrafts(cookie)).filter(x=>ids.includes(x.item.id));
  await list('related');await show('#waMatch');
  for(const id of ids){
   await one('#waMatch').fill(id);
   await page.locator('[data-rel]:visible').filter({hasText:new RegExp('^.*'+id+'\\s')}).first().locator('[data-pick]').check()
  }
  assert.equal(await page.locator('[data-pick]:checked').count(),2);
  await admin('applyMany');await show('#waNotice.wa-ok');
  const initial=await picked(editor);
  assert.equal(initial.length,2);
  assert(initial.every(r=>findList(r).version==='1.0.0'&&r.uid===actor));
  assert.equal((await readDrafts(editor)).find(x=>x.item.id==='lgib').seq,seq);
  phase='update links and select related only';
  await admin('tab','lists');await list('edit');
  await one('[data-wm=name]').fill('入院情况核对（测试修订）');
  await one('[data-wi=ask]').fill('对哪些药物过敏？');
  await list('save');await show('.wl-list');
  assert((await picked(editor)).every(r=>findList(r).version==='1.0.0'));
  await list('related');await show('#waMatch');
  assert.match(await one('[data-wa=onlyLinks]').innerText(),/2 例/);
  await admin('onlyLinks');
  assert.equal(await page.locator('[data-rel]:visible').count(),2);
  await admin('allRelated');
  assert.equal(await page.locator('[data-pick]:checked').count(),2);
  await admin('applyMany');await show('#waNotice.wa-ok');
  const updated=await picked(editor);
  assert.equal(updated.length,2);
  for(const row of updated){
   const old=initial.find(x=>x.item.id===row.item.id),l=findList(row);
   assert(row.seq>old.seq);
   assert.equal(l.version,'1.0.1');assert.equal(l.items[0].ask,'对哪些药物过敏？');
   assert.equal(row.item.config.lists.filter(x=>x.id===saved.id).length,1)
  }
  phase='bulk signed download';
  for(const key of ids){
   await page.locator('#waDrafts article').filter({hasText:key}).locator('[data-draft]').check()
  }
  const [batch]=await Promise.all([page.waitForEvent('download'),admin('issueBatch')]);
  assert.match(batch.suggestedFilename(),/^teaching-[0-9a-f]+\.bundle\.json$/);
  const bytes=fs.readFileSync(await batch.path(),'utf8');privacy(bytes);
  const bundle=JSON.parse(bytes);
  assert.deepEqual(bundle.map(d=>d.id).sort(),ids.slice().sort());
  assert.equal(new Set(bundle.map(x=>x.receipt)).size,2);
  assert(bundle.every(x=>x.publisher===actor));
  const receiptCheck=await api.post('receipts',{pairs:bundle.map(x=>[x.receipt,digest(x)])});
  assert.equal(receiptCheck.data.valid,true);
  await show('#waNotice.wa-ok');
  await admin('tab','history');await show('#waAudit article');await show('#waLog article');
  assert.equal(await page.locator('#waAudit [data-wa=roll]').count(),0);
  assert.equal(await page.locator('#waAudit article').filter({hasText:'已导出署名版'}).count(),3);
  assert.equal(await page.locator('#waLog article').count(),2);
  phase='switch role';
  await logout(editor);
  const owner=await login('10000');
  await show('[data-wa=shelve]');
  phase='super administrator rollback';
  await admin('tab','history');await show('#waAudit [data-wa=roll]');
  const oldRow=initial[0];
  const timeline=(await api.post('cms/history',{actor:'10000'},owner)).data;
  const index=timeline.findIndex(r=>r.seq===oldRow.seq);
  assert(index>=0);
  await admin('roll',index);await show('#waNotice.wa-ok');
  const restored=(await picked(owner)).find(r=>r.item.id===oldRow.item.id);
  assert.equal(restored.uid,'10000');assert.equal(findList(restored).version,'1.0.0');
  assert.notEqual(restored.item.version,oldRow.item.version);
  assert(restored.seq>updated.find(x=>x.item.id===restored.item.id).seq);
  const other=(await picked(owner)).find(r=>r.item.id!==oldRow.item.id);
  assert.equal(findList(other).version,'1.0.1');
  const previous=await api.post('cms/version',{actor:'10000',seq:oldRow.seq},owner);
  assert.deepEqual(previous.data.item,oldRow.item);
  assert.equal((await api.post('receipts',{pairs:bundle.map(x=>[x.receipt,digest(x)])})).data.valid,true);
  phase='group administration';
  await require('./group_browser.cjs')({page,one,admin,show,login,logout,owner,readDrafts,catalog,ui});
  assert.deepEqual(issues,[]);
  console.log('CMS browser passed: real handler, roles, homepage, cookies, privacy, HF draft and signature, two-case list revisions, signed batch, super rollback and logout.');
 }catch(error){
  console.error('CMS phase:',phase,issues,history.slice(-10));
  if(page)console.error('UI:',await page.locator('#waNotice,#releaseError,#msg').allTextContents().catch(()=>[]));
  throw error
 }finally{api.stop();if(browser)await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1});
