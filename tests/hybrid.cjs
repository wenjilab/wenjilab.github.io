// Local comparison against synthetic stubs. Never opens a network connection.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {makeHarness,readScripts}=require('./smoke.cjs');
const main='https://wenjilab.com',mirror='https://home.wenjilab.com';
const dir=path.join(__dirname,'../dist');
const {run}=makeHarness();
run(readScripts(path.join(__dirname,'../offline.html')));
const fixture=run('WenjiAI.copd()');
const models=run('WenjiAI.models');
assert.equal(fixture.rows.length,26);
assert.equal(fixture.rows.filter(r=>r.status==='ok').length,26);
for(const mode of ['omit','vague']){
 const variant=run('WenjiAI.copd("'+mode+'")');
 assert.equal(variant.turns.length,mode==='omit'?37:42);
 assert.deepEqual(Array.from(variant.rows.filter(r=>r.status!=='ok'),r=>r.id).sort(),['amount','ease','freq','hours','tech'])
}
const reply=(data,spoof=false)=>({model:data.model,version:'local-fixture',input:1200,output:1000,cost:0.004,
 items:data.items.map(({id})=>{
  const a=Array.from(fixture.rows.find(r=>r.id===id).evidence);
  return {id,ask:'direct',q:a,a,subject:'self',state:'ok',quote:spoof&&id==='color'?'伪造原话':data.turns[a[0]-1].a,
   value:'此处模型概括不得写入病历',why:'<img src=x onerror="alert(1)">'}
 })});
const patient=JSON.parse(JSON.stringify(fixture));
const packet=reply({model:models[0].id,...patient},true);
const judge=run(`(first=>{
 const w=startPlan({...DEMO_TEMPLATE,profile:{min:70,max:75,unit:'岁',sex:'男'}}),s=initSession('u-pilot','独立样例',toText(WenjiAI.copd().turns));
 w.sessions.push(s);w.sid=s.id;
 const bind=WenjiAI.bind(w.p,s,WenjiAI.rubric(w.p,w.custom));
 s.hybrid={schema:'wenji-ai/1',first,at:'2026-12-28',bind};
 const result=()=>analyze(w.p,s,w.custom);
 const row=o=>o.rows.find(r=>r.id==='color');
 let o=result();assert.equal(o.hybrid.pending,1);assert.equal(row(o).status,'review');
 assert(!assessmentRows(o).some(x=>x.id==='color'||x.value.includes('此处模型概括')));
 const saved=decodePlan(JSON.parse(JSON.stringify(fullPlan(w))));
 assert.equal(analyze(saved.p,saved.sessions[0],saved.custom).hybrid.pending,1);
 s.manual.color={status:'ok',turn:11,note:'已核实'};
 o=result();assert.equal(o.hybrid.pending,0);assert(row(o).reviewed);assert.equal(row(o).status,'ok');
 assert.equal(assessmentRows(o).find(x=>x.id==='color').value,o.turns[10].a);
 delete s.manual.color;
 w.custom.color={name:'不同标准'};assert(!result().hybrid);delete w.custom.color;
 s.raw+=' ';assert(!result().hybrid);s.raw=s.raw.slice(0,-1);
 first.items[0].id=first.items[1].id;assert(!result().hybrid);
 return true
})`);
assert(judge(packet));
// Real quotation, wrong feature/time. Keep the checked model packet as it
// arrived. Quarantine invalid proof without keyword upgrades to valid partial replies.
function misattributed(data){
 const result=reply(data);
 const set=(id,n,value,fields={})=>Object.assign(result.items.find(r=>r.id===id),
   {q:[n],a:[n],quote:data.turns[n-1].a,value,...fields});
 set('color',14,'目前黄，既往白');
 set('texture',14,'黏稠');
 set('drug',23,'长效吸入药',{state:'partial',why:'未说清商品名'});
 return result
}
const verifyAudits=run(`(first=>{
 const w=startPlan({...DEMO_TEMPLATE,profile:{min:70,max:75,unit:'岁',sex:'男'}}),s=initSession('u-audit','证据核对',toText(WenjiAI.copd().turns));
 w.sessions.push(s);w.sid=s.id;
 const bind=WenjiAI.bind(w.p,s,WenjiAI.rubric(w.p,w.custom));
 const before=JSON.stringify(first);
 s.hybrid={schema:'wenji-ai/1',first,at:'2026-12-28',bind};
 const o=analyze(w.p,s,w.custom),row=id=>o.rows.find(x=>x.id===id),raw=id=>o.hybrid.first.items.find(x=>x.id===id);
 assert.equal(o.hybrid.pending,1);assert.equal(JSON.stringify(s.hybrid.first),before);
 assert.equal(raw('color').state,'ok');assert.equal(raw('color').q[0],14);
 assert.equal(row('color').ai.first.state,'conflict');assert.equal(row('color').ai.first.q[0],41);
 assert.equal(row('color').status,'review');assert.equal(row('color').value,'');
 assert(!assessmentRows(o).some(x=>x.id==='color'||x.value==='目前黄，既往白'));
 assert.equal(raw('texture').ask,'direct');assert.equal(row('texture').ai.first.ask,'direct');
 assert.equal(raw('drug').state,'partial');assert.equal(row('drug').ai.first.state,'partial');assert.equal(row('drug').status,'partial');
 assert.equal(row('drug').value,first.items.find(r=>r.id==='drug').quote);
 assert.match(WenjiAI.detail(row('color')),/本机核对/);
 const saved=decodePlan(JSON.parse(JSON.stringify(fullPlan(w))));
 assert.equal(JSON.stringify(saved.sessions[0].hybrid.first),before);
 return true
})`);
assert(verifyAudits(misattributed({model:models[0].id,...patient})));
console.log('PASS local COPD, evidence quarantine, clinician review, snapshots and invalidation');
if(process.argv.includes('--browser'))(async()=>{
 const {chromium}=require('playwright');
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||undefined});
 const failures=[],sent=[],requests=[];
 try{
  const page=await browser.newPage({serviceWorkers:'block'});
  page.setDefaultTimeout(5500);
  page.on('pageerror',e=>failures.push(e.message));
  page.on('dialog',d=>d.accept());
  await page.addInitScript(()=>sessionStorage.setItem('wenji-maintenance','1'));
  const source=fs.readFileSync(path.join(dir,'index.html'),'utf8').replace('if(fromRelease)checkCatalog();',`
    window.mockTest={admin:()=>adminUI.identity().active,seed:()=>{
      const w=startPlan({...DEMO_TEMPLATE,profile:{min:70,max:75,unit:'岁',sex:'男'}}),s=initSession('u-pilot','本地测试',toText(WenjiAI.copd().turns));
      w.sessions.push(s);w.sid=s.id;activeId='copd';spaces.set(activeId,w);goto('results');WenjiAI.offer()
    }, get:()=>analysis(),privacy:()=>WenjiAI.run(WenjiAI.models[0].id,WenjiAI.copd().items,[{q:'手机号',a:'13900000000',role:'患者',id:1}]).catch(e=>e.message)};
  `);
  await page.route('**/*',async r=>{
   const req=r.request(),url=new URL(req.url()),p=url.pathname;
   if([main,mirror].includes(url.origin)&&p==='/evaluate')return r.fulfill({contentType:'text/html;charset=utf-8',body:source});
   if(url.origin!==main||!p.startsWith('/_wenji/admin/')||req.method()!=='POST'){
    failures.push('Unexpected '+url.pathname);return r.abort()
   }
   const data=req.postDataJSON();
   requests.push([p,data]);
   if(p.endsWith('/ai/interview/status'))return r.fulfill({json:{enabled:true,configured:true,primary:models[2].id,guest:false,review:false}});
   if(p.endsWith('/ai/status'))return r.fulfill({json:{enabled:true,configured:true,primary:models[2].id,secondary:models[1].id,review:true}});
   if(p.endsWith('/metrics/ingest'))return r.fulfill({json:{ok:true}});
   if(p.endsWith('/admin/status')||p.endsWith('/members/status'))return r.fulfill({json:{active:true,uid:'10001',role:'editor',name:'沙盒'}});
   if(p.endsWith('/ai/run')){
    sent.push(data);
    return r.fulfill({json:sent.length===1?misattributed(data):reply(data)})
   }
   failures.push('Unknown endpoint '+p);return r.abort()
  });
  for(const base of [mirror,main]){
   await page.goto(base+'/evaluate');
   await page.waitForFunction(()=>window.mockTest);
   if(base===main)await page.waitForFunction(()=>window.mockTest.admin());
   await page.evaluate(()=>window.mockTest.seed());
   const btn=page.locator('[data-a="hybrid"]');
   if(base===mirror){assert.equal(await btn.count(),0);assert.equal(requests.length,0);continue}
   assert.match(await page.evaluate(()=>window.mockTest.privacy()),/联系方式/);
   await page.waitForSelector('#wjAIConsent');
   assert.equal(sent.length,0);assert(await page.locator('#wjAIRun').isDisabled());
   await page.click('[data-a="close"]:visible');assert.equal(sent.length,0);
   await page.click('[data-a="managementReview"]');await page.check('#wjAIConsent');await page.click('#wjAIRun');
   await page.waitForSelector('[data-a="aiClear"]');
   assert.equal(sent.length,2);
   assert.deepEqual(sent.map(x=>x.model),[models[2].id,models[1].id]);
   assert.deepEqual(sent[1].items.map(x=>x.id),['color']);
   assert.deepEqual(sent[0].turns,patient.turns);
   assert.deepEqual(sent[0].items,patient.items);
   for(const x of sent)assert.deepEqual(Object.keys(x).sort(),['items','model','requestId','turns']);
   assert.equal((await page.evaluate(()=>window.mockTest.get())).hybrid.pending,1);
   await page.click('[data-a="aiClear"]');
   assert.equal((await page.evaluate(()=>window.mockTest.get())).hybrid,undefined);
   assert.equal(sent.length,2)
  }
  assert.deepEqual(failures,[]);
  console.log('PASS local browser, public opt-in and separate admin review on main, opt-in, no mirror calls, payload, escalation, revert')
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
