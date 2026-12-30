// Complete published browser surface. Simulated administrator responses only.
// No credentials, outbound connections or production modifications.
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../dist');
const source='https://wenjilab.com';
const access='synthetic test only 123';
const code='X01.CHECK01',answer='仅供本地核验的模拟患者陈述',transcript='仅供本地模拟的评估文本';
async function test(){
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||process.env.CHROME_BIN||undefined});
 const failures=[],paths=[],saved=[],names=[];
 let active=false,approved=false,password=false,verified=false,phase='start',page;
 const check=(ok,text)=>{if(!ok)failures.push(text)};
 try{
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1366,height:890},acceptDownloads:true});
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   const reply=(json,status=200)=>route.fulfill({json,status});
   if(![source,'https://home.wenjilab.com'].includes(url.origin)){
    failures.push('external URL '+url.origin);return route.abort()
   }
   if(req.method()==='GET'&&['/','/admin','/admin/','/cases','/build/checklist','/build/information','/build/record','/evaluate','/evaluate/records'].includes(p)){
    const file=path.join(root,p,'index.html');return route.fulfill({path:file,contentType:'text/html;charset=utf-8'})
   }
   if(req.method()==='GET'&&/^\/data\/(?:index|catalog\.[a-f0-9]{16})\.json$/.test(p))return route.fulfill({path:path.join(root,p),contentType:'application/json'});
   if(url.origin!==source||!p.startsWith('/_wenji/admin/')){failures.push('Unexpected '+p);return route.abort()}
   const endpoint=p.split('/').at(-1),body=req.postData()||'{}',data=JSON.parse(body);
   check(req.method()==='POST'&&req.headers()['x-wenji']==='admin-v1','admin request header');
   check(!url.search&&!url.hash&&!body.includes(answer)&&!body.includes(transcript)&&!/(?:sessions|caseSnapshot|rawText|judgeNote)/.test(body),'private material in API request to '+endpoint);
   if(p==='/_wenji/admin/metrics/ingest')return reply({ok:true});
   paths.push(endpoint);
   if(p==='/_wenji/admin/members/status')return reply(active?{active,verified,uid:'10000',name:'管理员',role:'super',todayLogins:1}:{active:false});
   if(endpoint==='status'){
    if(approved){approved=false;verified=active=true}
    return reply({active,password,verified,...(active?{uid:'10000',name:'管理员',role:'super'}:{})})
   }
   if(endpoint==='challenge')return reply({challenge:'a'.repeat(32)});
   if(endpoint==='login'){
    if(password&&data.password===access){active=true;verified=false;return reply({active})}
    return reply({error:'模拟登录失败。'},401)
   }
   if(endpoint==='logout'){active=verified=false;return reply({active})}
   if(!active)return reply({error:'请重新登录。'},401);
   if(endpoint==='report')return reply({error:'报表服务暂未上线'},404);
   if(endpoint==='password'&&verified){password=data.password===access;verified=false;return reply({active})}
   if(endpoint==='read')return reply(saved.filter(x=>!x.archived).map(x=>x.list));
   if(endpoint==='save'){
    check(Object.keys(data).sort().join(',')==='dept,id,items,name,schema,version','unexpected checklist fields');
    for(const row of data.items)check(Object.keys(row).sort().join(',')==='ask,code,cue,minimum,mode,name,row,source,when','extra private field');
    for(const v of saved)if(v.list.id===data.id)v.archived=true;
    saved.unshift({list:data,archived:false});return reply(data)
   }
   if(p.endsWith('/cms/history'))return reply([]);
   if(endpoint==='history')return reply(saved.map(({list:{id,name,version},archived})=>({id,name,version,at:1,archived})));
   if(endpoint==='get')return reply(saved.find(x=>x.list.id===data.id&&x.list.version===data.version).list);
   if(endpoint==='remove'){
    saved.find(x=>x.list.id===data.id&&x.list.version===data.version).archived=true;return reply({archived:true})
   }
   failures.push('Unexpected API '+endpoint);return reply({error:'unexpected'},404)
  });
  page=await context.newPage();page.setDefaultTimeout(5500);
  page.on('pageerror',e=>failures.push(e.message));
  page.on('dialog',d=>d.accept());
  const one=s=>page.locator(s).first(),show=s=>one(s).waitFor({state:'visible'}),gone=s=>one(s).waitFor({state:'hidden'});
  const button=(field,target,key,value)=>one('[data-'+field+'="'+target+'"]'+(value==null?'':'[data-'+key+'="'+value+'"]')).click();
  const admin=(id,val)=>button('wa',id,'wval',val),lists=(id,val)=>button('wl',id,'wv',val);
  const ui=(a,v)=>one('[data-a="'+a+'"]'+(v==null?'':'[data-v="'+v+'"]')+':visible').click();
  const address=()=>new URL(page.url()).pathname.replace(/\/$/,'');
  const intoAdmin=async()=>{await ui('files');await ui('adminPanel');await show('#wjAdmin');check(address()==='/admin','from editor URL '+address())};
  const download=async action=>{
   const event=page.waitForEvent('download');await action();
   const file=await event;names.push(file.suggestedFilename());return JSON.parse(fs.readFileSync(await file.path(),'utf8'))
  };
  phase='first use';
  await page.goto(source+'/admin');await show('[data-wa=challenge]');
  check(address()==='/admin','initial URL '+address());
  check(await one('#app').evaluate(x=>x.inert),'foreground editor not inert');
  check(await page.locator('#waCases').count()===0,'admin UI available before login');
  await one('#waUid').fill('10000');await admin('challenge');assert.equal(await one('.wa-ticket code').innerText(),'a'.repeat(32));
  approved=true;await admin('status');
  await one('#waNew').fill(access);await one('#waAgain').fill(access);await admin('set');
  await show('#waNotice.wa-ok');
  phase='case selection';
  await admin('tab','cases');await show('#waCases article');
  const marker=JSON.parse(fs.readFileSync(path.join(root,'data/index.json')));
  assert.equal(await page.locator('#waCases article').count(),marker.count);
  await one('#waFind').fill('lgib');await admin('use','lgib');
  phase='create checklist';
  await lists('new');await one('[data-wm=name]').fill('健康史补充核对');
  await lists('master');await one('[data-wpick="C05.01"]').check();await lists('use');await lists('custom');
  await one('[data-wi=code]').fill(code);await one('[data-wi=name]').fill('其他过敏情况核实');
  await one('[data-wi=ask]').fill('过敏后采取过哪些措施？');await one('[data-wi=row]').selectOption('12');
  await lists('save');await show('.wl-list');assert.equal(saved.length,1);
  phase='apply custom';
  await lists('apply');await lists('confirmApply');await gone('#wjAdmin');
  await ui('confirmInformation');await show('#questions');assert.equal(address(),'/build/checklist');
  await one('#formSearch').fill(code);await show('[data-exam="'+code+'"]');
  assert(await one('[data-exam="'+code+'"]').isChecked());
  await ui('edit',code);await one('#e_value').fill(answer);await ui('saveField');
  phase='personal data';
  await ui('nav','record');await ui('nav','docs');await show('#documentText');
  assert((await one('#documentText').innerText()).includes(answer));
  await ui('nav','data');await ui('paste');
  await one('#recordName').fill('本机记录');await one('#rawText').fill('护生：您这次哪里不舒服？\n患者：'+transcript+'。');
  await ui('addRecord');await show('#app .review-steps');
  await intoAdmin();await show('.wl-list');
  await lists('edit');await one('[data-wm=name]').fill('健康史修订');await lists('save');await show('.wl-list');
  assert.equal(saved[0].list.version,'1.0.1');
  phase='versions';
  await admin('tab','history');await show('#waLog article');assert.equal(await page.locator('#waLog article').count(),2);
  await admin('restore');await show('#waNotice.wa-ok');assert.equal(saved[0].list.version,'1.0.2');
  await admin('tab','cases');await admin('export');await show('#releaseId');
  await one('#releaseConfirm').check();const entry=await download(()=>ui('downloadCase'));
  assert.equal(entry.schema,'aisp-case/1');assert.equal(entry.config.lists[0].version,'1.0.0');
  assert.equal(entry.config.entries[code].value,answer);assert(!JSON.stringify(entry).includes(transcript));
  await ui('close');
  phase='reimport';
  await intoAdmin();await admin('tab','cases');
  const chooser=page.waitForEvent('filechooser');await admin('import');
  await (await chooser).setFiles({name:names.at(-1),mimeType:'application/json',buffer:Buffer.from(JSON.stringify(entry))});
  await ui('acceptLocalCases');await ui('adopt',entry.id);await ui('confirmInformation');await one('#formSearch').fill(code);await ui('edit',code);
  assert.equal(await one('#e_value').inputValue(),answer);await ui('close');
  phase='login/logout';
  await intoAdmin();await show('.wl-list');await admin('out');await show('[data-wa=challenge]');
  assert.equal(await page.locator('.wl').count(),0);assert.equal(active,false);
  if(!await page.locator('#waPassword').count()){failures.push('password input missing after logout');await page.goto(source+'/admin')}
  await one('#waUid').fill('10000');await one('#waPassword').fill('wrong test password');await admin('login');await show('#waNotice');
  assert.equal(active,false);await one('#waPassword').fill(access);await one('#waPassword').press('Enter');
  await show('#wdReport');await admin('tab','cases');await show('#waCases article');assert(active);
  await admin('back');await gone('#wjAdmin');assert.notEqual(address(),'/admin');
  phase='browser history';
  await page.goto(source+'/cases');await page.goto(source+'/admin');await show('#wdReport');await admin('tab','cases');await show('#waCases article');await page.goBack();
  check(address()==='/cases','history URL '+address());check(!await page.locator('#wjAdmin').count(),'history failed to close admin');
  await page.goForward();await show('#wjAdmin');check(address()==='/admin','forward URL '+address());
  phase='mobile navigation';
  await page.setViewportSize({width:375,height:800});
  await show('#wdReport');await admin('tab','cases');await show('#waCases article');
  const fits=async()=>check(await one('#wjAdmin').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'mobile overflow');
  await fits();await admin('tab','lists');await show('.wl-list');await fits();
  await lists('edit');await fits();await lists('back');
  phase='session expired';
  active=false;await admin('tab','history');await show('[data-wa=challenge]');
  check(!await page.locator('.wl,#waLog').count(),'private content after expiry');
  check(await page.locator('#waPassword').count()===1,'password input missing after expiry');
  phase='GitHub mirror';
  const count=paths.length;await page.goto('https://home.wenjilab.com/admin/');await show('#wjAdmin a[href="https://wenjilab.com/admin"]');
  assert.equal(paths.length,count);assert.deepEqual(failures,[]);
  console.log('Administrator UI OK: challenge, login/logout, session expiry, mobile, git mirror, master/custom, revision/restore, transcript privacy, case export and reimport, browser navigation.')
 }catch(error){
  console.error('phase:',phase,failures);
  if(page)console.error('page:',page.url(),(await page.locator('body').innerText()).slice(-520));
  throw error
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1});
